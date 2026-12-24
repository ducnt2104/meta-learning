use crate::auth::AuthUser;
use crate::error::{AppError, AppResult};
use crate::models::now_iso;
use crate::models_v3::{
    CoinLedgerEntry, EquippedLoadout, LoadoutPreset, SyncOutboxMutation, UserWalletDoc,
};
use crate::state::AppState;
use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::Json;
use dashmap::DashMap;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, to_bson};
use mongodb::options::ReturnDocument;
use mongodb::Database;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use uuid::Uuid;

// =========================================================================
// CONSTANTS & ANTI-ABUSE GUARDRAILS
// =========================================================================

pub const EARN_COOLDOWN_MS: i64 = 2_000;
pub const MAX_IDEMPOTENCY_KEY_LEN: usize = 128;
pub const MAX_ITEM_ID_LEN: usize = 128;
pub const MAX_PURCHASE_PRICE: i64 = 10_000;
pub const MAX_PRESETS: usize = 12;
pub const MAX_HANDBOOK_CHAPTERS: usize = 64;
pub const MAX_CUSTOM_AVATAR_BYTES: usize = 256 * 1024; // 256 KB
pub const MAX_METADATA_BYTES: usize = 4_096;
pub const MAX_OUTBOX_BATCH: usize = 50;
pub const DAILY_CHECKIN_BASE_MLC: f64 = 20.0;

const FREE_STARTER_THEMES: &[&str] = &[
    "theme:light",
    "theme:dark",
    "theme:paper",
    "theme:high-contrast",
    "theme:cattien",
    "theme:ocean",
];

const VALID_SHOP_CATEGORIES: &[&str] = &[
    "titles",
    "badges",
    "ui_effects",
    "sound_packs",
    "backgrounds",
    "task_effects",
    "cursor_trails",
    "click_effects",
    "avatars",
    "avatar_frames",
    "theme",
    "themes",
];

const ALLOWED_AVATAR_DATA_PREFIXES: &[&str] = &[
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/jpg;base64,",
    "data:image/webp;base64,",
    "data:image/gif;base64,",
];

static EARN_COOLDOWN_MAP: OnceLock<DashMap<(String, String), i64>> = OnceLock::new();

fn cooldown_map() -> &'static DashMap<(String, String), i64> {
    EARN_COOLDOWN_MAP.get_or_init(DashMap::new)
}

// =========================================================================
// PURE AUTHORITATIVE ECONOMY & ANTI-ABUSE HELPERS
// =========================================================================

/// Daily streak multiplier curve:
/// - `1..=2` -> `1.0`
/// - `3..=4` -> `1.2`
/// - `5..=6` -> `1.5`
/// - `7..=13` -> `2.0`
/// - `14+` -> `2.5`
pub fn compute_streak_multiplier(streak: u32) -> f64 {
    match streak {
        0..=2 => 1.0,
        3..=4 => 1.2,
        5..=6 => 1.5,
        7..=13 => 2.0,
        _ => 2.5,
    }
}

/// Authoritative reward rule table matching all 12 canonical reasons in Contract v3.0.
/// Returns `Some((base_amount, max_per_day_or_lifetime, is_lifetime_cap))`.
pub fn reward_rule(reason: &str) -> Option<(i64, u32, bool)> {
    match reason.trim() {
        "onboarding_complete" => Some((100, 1, true)),
        "handbook_chapter_first" => Some((40, 1, true)),
        "handbook_chapter_read" => Some((15, 5, true)),
        "daily_checkin" => Some((20, 1, false)),
        "complete_module" => Some((50, 10, false)),
        "exam_submit" => Some((30, 10, false)),
        "exam_high_score" => Some((40, 10, false)),
        "practice_combo" => Some((15, 15, false)),
        "mistake_review" => Some((15, 20, false)),
        "pomodoro_complete" => Some((25, 12, false)),
        "create_content" => Some((35, 6, false)),
        "milestone_claim" => Some((50, 50, true)),
        _ => None,
    }
}

/// Canonical fixed milestone tiers for well-known milestones; custom milestone IDs must fall within 50..=300 MLC.
pub fn canonical_milestone_amount(milestone_id: &str) -> Option<i64> {
    match milestone_id.trim() {
        "streak_3" | "first_purchase" | "earned_500" | "first_exam" | "first_module" => Some(50),
        "modules_5" | "exams_5" | "focus_5" | "mistakes_5" => Some(75),
        "streak_7" | "collector_5" | "mistakes_10" | "earned_1000" => Some(100),
        "modules_10" | "exams_10" | "focus_20" | "handbook_all" | "earned_2000" => Some(150),
        "streak_14" | "collector_15" | "mistakes_25" => Some(200),
        "modules_25" | "exams_25" | "focus_50" => Some(250),
        "streak_30" | "collector_30" | "earned_5000" => Some(300),
        _ => None,
    }
}

/// Computes authoritative server-side reward amount and multiplier, rejecting unknown reasons,
/// negative amounts, low scores on `exam_high_score`, or forged out-of-range milestone amounts.
/// Always ignores forged excessive client amounts on standard reasons.
pub fn compute_authoritative_reward(
    reason: &str,
    requested_amount: Option<i64>,
    streak: u32,
    metadata: &serde_json::Value,
) -> AppResult<(i64, f64, Option<String>)> {
    let trimmed_reason = reason.trim();
    let (base_amount, _, _) = reward_rule(trimmed_reason).ok_or_else(|| {
        AppError::validation(
            "UNKNOWN_REWARD_REASON",
            "Lý do nhận MetaLearn Coin không hợp lệ.",
        )
    })?;

    if let Some(req_amt) = requested_amount {
        if req_amt < 0 {
            return Err(AppError::validation(
                "INVALID_AMOUNT",
                "Số lượng MetaLearn Coin yêu cầu không hợp lệ.",
            ));
        }
    }

    if trimmed_reason == "daily_checkin" {
        let mult = compute_streak_multiplier(streak.max(1));
        let awarded = (DAILY_CHECKIN_BASE_MLC * mult).round() as i64;
        return Ok((awarded, mult, None));
    }

    if trimmed_reason == "exam_high_score" {
        if let Some(pct) = metadata.get("score_percent").and_then(|v| v.as_f64()) {
            if pct < 80.0 {
                return Err(AppError::validation(
                    "SCORE_TOO_LOW",
                    "Cần đạt từ 80% điểm trở lên để nhận thưởng điểm cao.",
                ));
            }
        } else if let (Some(score), Some(max_score)) = (
            metadata.get("score").and_then(|v| v.as_f64()),
            metadata.get("max_score").and_then(|v| v.as_f64()),
        ) {
            if max_score > 0.0 && (score / max_score) * 100.0 < 80.0 {
                return Err(AppError::validation(
                    "SCORE_TOO_LOW",
                    "Cần đạt từ 80% điểm trở lên để nhận thưởng điểm cao.",
                ));
            }
        }
        return Ok((base_amount, 1.0, None));
    }

    if trimmed_reason == "milestone_claim" {
        let milestone_id = metadata
            .get("milestone_id")
            .or_else(|| metadata.get("id"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty() && s.len() <= 64 && !s.chars().any(char::is_control))
            .map(str::to_string)
            .ok_or_else(|| {
                AppError::validation(
                    "MISSING_MILESTONE_ID",
                    "Thiếu mã mốc thành tích (milestone_id) hợp lệ.",
                )
            })?;

        let amount = if let Some(canonical) = canonical_milestone_amount(&milestone_id) {
            canonical
        } else if let Some(req_amt) = requested_amount {
            if !(50..=300).contains(&req_amt) {
                return Err(AppError::validation(
                    "FORGED_AMOUNT",
                    "Giá trị mốc thành tích phải nằm trong khung cố định 50–300 MLC.",
                ));
            }
            // Snap to fixed 25 MLC milestone tiers in [50, 300]
            ((req_amt / 25) * 25).clamp(50, 300)
        } else {
            50
        };
        return Ok((amount, 1.0, Some(milestone_id)));
    }

    // All standard reasons: strictly award server base_amount, ignoring any forged client amount.
    Ok((base_amount, 1.0, None))
}

/// Converts a UTC millisecond timestamp into a Vietnam Standard Time (UTC+7) `YYYY-MM-DD` date string.
pub fn utc7_date_from_ms(ts_ms: i64) -> String {
    let offset = chrono::FixedOffset::east_opt(7 * 3600).expect("valid UTC+7 offset");
    let dt = chrono::DateTime::from_timestamp_millis(ts_ms)
        .unwrap_or_else(chrono::Utc::now)
        .with_timezone(&offset);
    dt.format("%Y-%m-%d").to_string()
}

pub fn today_utc7() -> String {
    utc7_date_from_ms(chrono::Utc::now().timestamp_millis())
}

/// Computes `(next_streak, already_checked_in)` from `last_checkin_date` and UTC+7 `today`.
pub fn compute_next_streak(
    last_checkin_date: Option<&str>,
    current_streak: u32,
    today: &str,
) -> (u32, bool) {
    let Ok(today_date) = chrono::NaiveDate::parse_from_str(today.trim(), "%Y-%m-%d") else {
        return (1, false);
    };
    let Some(last_str) = last_checkin_date.map(str::trim).filter(|s| !s.is_empty()) else {
        return (1, false);
    };
    let Ok(last_date) = chrono::NaiveDate::parse_from_str(last_str, "%Y-%m-%d") else {
        return (1, false);
    };

    let diff_days = (today_date - last_date).num_days();
    if diff_days == 0 {
        (current_streak.max(1), true)
    } else if diff_days == 1 {
        (current_streak.saturating_add(1).max(1), false)
    } else if diff_days < 0 {
        // Guard against clock skew / future stored date
        (current_streak.max(1), true)
    } else {
        (1, false)
    }
}

/// Pure cooldown check helper: ensures at least `cooldown_ms` elapsed between awards for the same reason.
pub fn check_cooldown_ms(last_award_ms: Option<i64>, event_ms: i64, cooldown_ms: i64) -> bool {
    match last_award_ms {
        None => true,
        Some(prev) => (event_ms - prev).abs() >= cooldown_ms,
    }
}

/// Resets `daily_caps_used` cleanly when UTC+7 date changes. Returns `true` if reset occurred.
pub fn reset_daily_caps_if_new_day(wallet: &mut UserWalletDoc, today: &str) -> bool {
    if wallet.daily_caps_date != today {
        wallet.daily_caps_date = today.to_string();
        wallet.daily_caps_used.clear();
        true
    } else {
        false
    }
}

pub fn starter_owned_items() -> Vec<String> {
    FREE_STARTER_THEMES.iter().map(|s| (*s).to_string()).collect()
}

pub fn validate_idempotency_key(raw: &str) -> AppResult<String> {
    let key = raw.trim();
    if key.is_empty()
        || key.len() > MAX_IDEMPOTENCY_KEY_LEN
        || key.chars().any(char::is_control)
    {
        return Err(AppError::validation(
            "INVALID_IDEMPOTENCY_KEY",
            "Khóa chống trùng lặp (idempotency_key) không hợp lệ (1–128 ký tự).",
        ));
    }
    Ok(key.to_string())
}

pub fn validate_metadata(metadata: &serde_json::Value) -> AppResult<()> {
    let serialized = serde_json::to_vec(metadata).map_err(|_| {
        AppError::validation("INVALID_METADATA", "Dữ liệu metadata không hợp lệ.")
    })?;
    if serialized.len() > MAX_METADATA_BYTES {
        return Err(AppError::validation(
            "INVALID_METADATA",
            "Dữ liệu metadata vượt quá giới hạn kích thước cho phép.",
        ));
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PurchaseValidation {
    Proceed { item_keys: Vec<String> },
    AlreadyOwned,
    InsufficientCoins { balance: i64, price: i64 },
}

/// Validates purchase category, item ID, price bounds (`0..=10000`), duplicate ownership, and balance.
pub fn validate_purchase(
    wallet: &UserWalletDoc,
    item_id: &str,
    category: &str,
    price: i64,
) -> AppResult<PurchaseValidation> {
    let clean_item = item_id.trim();
    if clean_item.is_empty()
        || clean_item.len() > MAX_ITEM_ID_LEN
        || clean_item.chars().any(char::is_control)
    {
        return Err(AppError::validation(
            "INVALID_ITEM_ID",
            "Mã vật phẩm không hợp lệ.",
        ));
    }

    let clean_cat = category.trim().to_ascii_lowercase();
    if !VALID_SHOP_CATEGORIES.contains(&clean_cat.as_str()) {
        return Err(AppError::validation(
            "INVALID_CATEGORY",
            "Danh mục vật phẩm không hợp lệ.",
        ));
    }

    if !(0..=MAX_PURCHASE_PRICE).contains(&price) {
        return Err(AppError::validation(
            "INVALID_PRICE",
            "Giá vật phẩm không hợp lệ (chỉ chấp nhận 0–10.000 MLC).",
        ));
    }

    let is_theme = clean_cat == "theme" || clean_cat == "themes";
    let mut item_keys = Vec::with_capacity(2);
    item_keys.push(clean_item.to_string());
    if is_theme {
        if let Some(bare) = clean_item.strip_prefix("theme:") {
            if !bare.is_empty() && !item_keys.iter().any(|k| k == bare) {
                item_keys.push(bare.to_string());
            }
        } else {
            item_keys.push(format!("theme:{clean_item}"));
        }
    }

    let already_owned = item_keys
        .iter()
        .any(|k| wallet.owned_items.iter().any(|owned| owned == k));
    if already_owned {
        return Ok(PurchaseValidation::AlreadyOwned);
    }

    if wallet.balance < price {
        return Ok(PurchaseValidation::InsufficientCoins {
            balance: wallet.balance,
            price,
        });
    }

    Ok(PurchaseValidation::Proceed { item_keys })
}

/// Conflict-safe Last-Write-Wins check for `PUT /api/economy/equip` and outbox `equip` mutations.
/// Returns `true` if the incoming update should overwrite `equipped`/`presets`, `false` if stale.
pub fn should_apply_equip_update(
    server_updated_at_ms: i64,
    client_updated_at_ms: Option<i64>,
) -> bool {
    match client_updated_at_ms {
        None => true,
        Some(client_ms) => client_ms >= server_updated_at_ms,
    }
}

/// Validates `custom_avatar_url`: accepts empty (clears avatar), safe `/api/media/...` paths,
/// or raster base64 data URLs (`png`, `jpeg`, `jpg`, `webp`, `gif`) up to 256 KB.
/// Blocks SVG data URLs, path traversal, and external/script schemes.
pub fn validate_custom_avatar_url(raw: &str) -> AppResult<Option<String>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.chars().any(char::is_control) {
        return Err(AppError::validation(
            "INVALID_AVATAR_URL",
            "URL ảnh đại diện chứa ký tự không hợp lệ.",
        ));
    }
    if trimmed.starts_with("/api/media/") {
        if trimmed.len() > 512
            || trimmed.contains("..")
            || trimmed.contains('\\')
            || trimmed.chars().any(char::is_whitespace)
        {
            return Err(AppError::validation(
                "INVALID_AVATAR_URL",
                "Đường dẫn ảnh đại diện không hợp lệ.",
            ));
        }
        return Ok(Some(trimmed.to_string()));
    }

    let lower_prefix: String = trimmed.chars().take(32).collect::<String>().to_ascii_lowercase();
    if let Some(prefix) = ALLOWED_AVATAR_DATA_PREFIXES
        .iter()
        .find(|p| lower_prefix.starts_with(**p))
    {
        if trimmed.len() > MAX_CUSTOM_AVATAR_BYTES {
            return Err(AppError::validation(
                "AVATAR_TOO_LARGE",
                "Ảnh đại diện vượt quá giới hạn tối đa 256KB.",
            ));
        }
        let b64_part = &trimmed[prefix.len()..];
        if b64_part.is_empty()
            || !b64_part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
        {
            return Err(AppError::validation(
                "INVALID_AVATAR_URL",
                "Dữ liệu ảnh base64 không hợp lệ.",
            ));
        }
        return Ok(Some(trimmed.to_string()));
    }

    Err(AppError::validation(
        "INVALID_AVATAR_URL",
        "Ảnh đại diện chỉ hỗ trợ đường dẫn /api/media/... hoặc dữ liệu ảnh PNG/JPG/WebP/GIF tối đa 256KB.",
    ))
}

fn clean_id_field(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_ITEM_ID_LEN)
        .collect()
}

pub fn sanitize_equipped_loadout(input: &EquippedLoadout) -> AppResult<EquippedLoadout> {
    let custom_avatar_url = match input.custom_avatar_url.as_deref() {
        Some(url) => validate_custom_avatar_url(url)?,
        None => None,
    };
    Ok(EquippedLoadout {
        title: clean_id_field(&input.title),
        badge: clean_id_field(&input.badge),
        ui_effect: clean_id_field(&input.ui_effect),
        sound_pack: clean_id_field(&input.sound_pack),
        background: clean_id_field(&input.background),
        task_effect: clean_id_field(&input.task_effect),
        cursor_trail: clean_id_field(&input.cursor_trail),
        click_effect: clean_id_field(&input.click_effect),
        avatar: clean_id_field(&input.avatar),
        avatar_frame: clean_id_field(&input.avatar_frame),
        theme: clean_id_field(&input.theme),
        custom_avatar_url,
    })
}

pub fn sanitize_presets(presets: Vec<LoadoutPreset>) -> AppResult<Vec<LoadoutPreset>> {
    let mut out = Vec::with_capacity(presets.len().min(MAX_PRESETS));
    let mut seen_ids = HashSet::new();
    let fallback_now = now_iso();

    for preset in presets.into_iter().take(MAX_PRESETS) {
        let id_clean = clean_id_field(&preset.id);
        let id = if id_clean.is_empty() || !seen_ids.insert(id_clean.clone()) {
            let gen = Uuid::new_v4().to_string();
            seen_ids.insert(gen.clone());
            gen
        } else {
            id_clean
        };
        let name: String = preset
            .name
            .trim()
            .chars()
            .filter(|c| !c.is_control())
            .take(80)
            .collect();
        let final_name = if name.is_empty() {
            format!("Bộ phối #{}", out.len() + 1)
        } else {
            name
        };
        let equipped = sanitize_equipped_loadout(&preset.equipped)?;
        let created_at = if preset.created_at.trim().is_empty() {
            fallback_now.clone()
        } else {
            preset.created_at.trim().chars().take(64).collect()
        };
        out.push(LoadoutPreset {
            id,
            name: final_name,
            equipped,
            created_at,
        });
    }
    Ok(out)
}

pub fn merge_handbook_chapters(existing: &[String], incoming: &[String]) -> Vec<String> {
    let mut merged = Vec::with_capacity(existing.len().saturating_add(incoming.len()).min(MAX_HANDBOOK_CHAPTERS));
    let mut seen = HashSet::new();
    for raw in existing.iter().chain(incoming.iter()) {
        let clean = clean_id_field(raw);
        if !clean.is_empty() && seen.insert(clean.clone()) {
            merged.push(clean);
            if merged.len() >= MAX_HANDBOOK_CHAPTERS {
                break;
            }
        }
    }
    merged
}

fn is_duplicate_key_error(err: &mongodb::error::Error) -> bool {
    let msg = err.to_string();
    msg.contains("E11000") || msg.contains("duplicate key")
}

fn app_error_parts(err: &AppError) -> (&'static str, String) {
    match err {
        AppError::BadRequest { code, message }
        | AppError::Unauthorized { code, message }
        | AppError::Forbidden { code, message }
        | AppError::NotFound { code, message }
        | AppError::Conflict { code, message }
        | AppError::TooManyRequests { code, message }
        | AppError::ServiceUnavailable { code, message }
        | AppError::Internal { code, message } => (*code, message.clone()),
    }
}

// =========================================================================
// REQUEST / RESPONSE DTOs
// =========================================================================

#[derive(Debug, Clone, Deserialize)]
pub struct EarnRequest {
    #[serde(default)]
    pub idempotency_key: String,
    pub reason: String,
    #[serde(default)]
    pub amount: Option<i64>,
    #[serde(default)]
    pub metadata: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct EarnResponse {
    pub awarded: i64,
    pub balance: i64,
    pub total_earned: i64,
    pub duplicate: bool,
    pub streak_multiplier: f64,
    pub ledger_entry: Option<CoinLedgerEntry>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct CheckinRequest {
    #[serde(default)]
    #[allow(dead_code)]
    pub idempotency_key: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CheckinResponse {
    pub awarded: i64,
    pub balance: i64,
    pub daily_streak: u32,
    pub streak_multiplier: f64,
    pub already_checked_in: bool,
    pub checkin_date: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PurchaseRequest {
    #[serde(default)]
    pub idempotency_key: String,
    pub item_id: String,
    pub category: String,
    pub price: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PurchaseResponse {
    pub purchased: bool,
    pub balance: i64,
    pub owned_items: Vec<String>,
    pub duplicate: bool,
    pub already_owned: bool,
    pub ledger_entry: Option<CoinLedgerEntry>,
}

fn deserialize_double_option<'de, D>(deserializer: D) -> Result<Option<Option<String>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Ok(Some(Option::deserialize(deserializer)?))
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct EquipRequest {
    #[serde(default)]
    pub equipped: Option<EquippedLoadout>,
    #[serde(default)]
    pub presets: Option<Vec<LoadoutPreset>>,
    #[serde(default)]
    pub onboarding_completed_v1: Option<bool>,
    #[serde(default)]
    pub read_handbook_chapters: Option<Vec<String>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub custom_avatar_url: Option<Option<String>>,
    #[serde(default)]
    pub updated_at_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct EquipResponse {
    pub ok: bool,
    pub applied: bool,
    pub conflict_resolved: bool,
    pub wallet: UserWalletDoc,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LedgerQuery {
    pub page: Option<u64>,
    pub limit: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct LedgerListResponse {
    pub items: Vec<CoinLedgerEntry>,
    pub total: u64,
    pub page: u64,
    pub limit: u64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SyncOutboxRequest {
    #[serde(default)]
    pub mutations: Vec<SyncOutboxMutation>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OutboxMutationError {
    pub id: String,
    pub kind: String,
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncOutboxResponse {
    pub applied_ids: Vec<String>,
    pub skipped_ids: Vec<String>,
    pub errors: Vec<OutboxMutationError>,
    pub wallet: UserWalletDoc,
}

// =========================================================================
// WALLET INITIALIZATION & DAILY CAP ROLLOVER
// =========================================================================

async fn get_or_init_wallet(db: &Database, user_id: &str) -> AppResult<UserWalletDoc> {
    let col = db.collection::<UserWalletDoc>("user_wallets");
    let today = today_utc7();
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut wallet = if let Some(existing) = col.find_one(doc! { "user_id": user_id }).await? {
        existing
    } else {
        let fresh = UserWalletDoc {
            id: Uuid::new_v4().to_string(),
            user_id: user_id.to_string(),
            balance: 0,
            total_earned: 0,
            daily_streak: 0,
            last_checkin_date: None,
            owned_items: starter_owned_items(),
            equipped: EquippedLoadout::default(),
            presets: Vec::new(),
            onboarding_completed_v1: false,
            read_handbook_chapters: Vec::new(),
            claimed_milestones: Vec::new(),
            daily_caps_date: today.clone(),
            daily_caps_used: HashMap::new(),
            version: 1,
            updated_at_ms: now_ms,
            created_at: now.clone(),
            updated_at: now.clone(),
        };

        match col.insert_one(&fresh).await {
            Ok(_) => fresh,
            Err(e) if is_duplicate_key_error(&e) => col
                .find_one(doc! { "user_id": user_id })
                .await?
                .ok_or_else(|| AppError::internal("Không thể khởi tạo ví MetaLearn Coin."))?,
            Err(e) => return Err(AppError::from(e)),
        }
    };

    if reset_daily_caps_if_new_day(&mut wallet, &today) {
        // Guarded update so concurrent post-midnight requests never overwrite a peer's increment
        let _ = col
            .update_one(
                doc! {
                    "user_id": user_id,
                    "daily_caps_date": { "$ne": &today },
                },
                doc! {
                    "$set": {
                        "daily_caps_date": &today,
                        "daily_caps_used": doc! {},
                        "updated_at": &now,
                        "updated_at_ms": now_ms,
                    }
                },
            )
            .await;

        if let Some(refreshed) = col.find_one(doc! { "user_id": user_id }).await? {
            wallet = refreshed;
        }
    }

    Ok(wallet)
}

// =========================================================================
// CORE INTERNAL OPERATIONS (SHARED BY DIRECT ROUTES & OUTBOX SYNC)
// =========================================================================

async fn process_earn(
    db: &Database,
    user_id: &str,
    req: &EarnRequest,
    event_ms_override: Option<i64>,
) -> AppResult<EarnResponse> {
    let idempotency_key = validate_idempotency_key(&req.idempotency_key)?;
    let reason = req.reason.trim().to_string();
    let (_, max_cap, is_lifetime_cap) = reward_rule(&reason).ok_or_else(|| {
        AppError::validation(
            "UNKNOWN_REWARD_REASON",
            "Lý do nhận MetaLearn Coin không hợp lệ.",
        )
    })?;
    validate_metadata(&req.metadata)?;

    // Route daily_checkin through canonical checkin logic so users cannot double-claim via /earn
    if reason == "daily_checkin" {
        let checkin = process_checkin(db, user_id).await?;
        let wallet = get_or_init_wallet(db, user_id).await?;
        let ledger_entry = db
            .collection::<CoinLedgerEntry>("coin_ledger")
            .find_one(doc! {
                "user_id": user_id,
                "idempotency_key": format!("checkin:{}", checkin.checkin_date),
            })
            .await?;
        return Ok(EarnResponse {
            awarded: checkin.awarded,
            balance: wallet.balance,
            total_earned: wallet.total_earned,
            duplicate: checkin.already_checked_in,
            streak_multiplier: checkin.streak_multiplier,
            ledger_entry,
        });
    }

    let wallet = get_or_init_wallet(db, user_id).await?;
    let ledger_col = db.collection::<CoinLedgerEntry>("coin_ledger");
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");

    // 1. Idempotency check
    if let Some(existing) = ledger_col
        .find_one(doc! {
            "user_id": user_id,
            "idempotency_key": &idempotency_key,
        })
        .await?
    {
        return Ok(EarnResponse {
            awarded: 0,
            balance: wallet.balance,
            total_earned: wallet.total_earned,
            duplicate: true,
            streak_multiplier: 1.0,
            ledger_entry: Some(existing),
        });
    }

    // 2. Authoritative amount & rule validation
    let (awarded, streak_multiplier, milestone_id) =
        compute_authoritative_reward(&reason, req.amount, wallet.daily_streak, &req.metadata)?;

    // 3. Anti-spam cooldown check (2s between identical reason awards)
    let now_ms = chrono::Utc::now().timestamp_millis();
    let event_ms = match event_ms_override {
        Some(ts) if ts > 0 && ts <= now_ms + 60_000 => ts,
        _ => now_ms,
    };
    let cooldown_key = (user_id.to_string(), reason.clone());
    let prev_ms = cooldown_map().get(&cooldown_key).map(|v| *v);
    if !check_cooldown_ms(prev_ms, event_ms, EARN_COOLDOWN_MS) {
        return Err(AppError::rate_limited(
            "Bạn nhận thưởng quá nhanh. Vui lòng chờ vài giây rồi thử lại.",
        ));
    }

    // 4. Cap checks (lifetime vs daily)
    let today = wallet.daily_caps_date.clone();
    let chapter_id = req
        .metadata
        .get("chapter_id")
        .and_then(|v| v.as_str())
        .map(clean_id_field)
        .filter(|s| !s.is_empty());

    if is_lifetime_cap {
        if let Some(ref mid) = milestone_id {
            if wallet.claimed_milestones.iter().any(|m| m == mid) {
                return Ok(EarnResponse {
                    awarded: 0,
                    balance: wallet.balance,
                    total_earned: wallet.total_earned,
                    duplicate: true,
                    streak_multiplier: 1.0,
                    ledger_entry: None,
                });
            }
            if wallet.claimed_milestones.len() >= max_cap as usize {
                return Err(AppError::validation(
                    "CAP_REACHED",
                    "Bạn đã đạt giới hạn tối đa mốc thành tích.",
                ));
            }
        } else {
            if reason == "handbook_chapter_read" {
                if let Some(ref ch_id) = chapter_id {
                    let already_rewarded_chapter = ledger_col
                        .find_one(doc! {
                            "user_id": user_id,
                            "reason": "handbook_chapter_read",
                            "metadata.chapter_id": ch_id,
                            "amount": { "$gt": 0_i64 },
                        })
                        .await?
                        .is_some();
                    if already_rewarded_chapter {
                        return Ok(EarnResponse {
                            awarded: 0,
                            balance: wallet.balance,
                            total_earned: wallet.total_earned,
                            duplicate: true,
                            streak_multiplier: 1.0,
                            ledger_entry: None,
                        });
                    }
                }
            }

            let prior_count = ledger_col
                .count_documents(doc! {
                    "user_id": user_id,
                    "reason": &reason,
                    "amount": { "$gt": 0_i64 },
                })
                .await?;
            if prior_count >= max_cap as u64 {
                return Err(AppError::validation(
                    "CAP_REACHED",
                    "Bạn đã đạt giới hạn nhận thưởng cho mục này.",
                ));
            }
        }
    } else {
        let used_today = wallet.daily_caps_used.get(&reason).copied().unwrap_or(0);
        if used_today >= max_cap {
            return Err(AppError::validation(
                "DAILY_CAP_REACHED",
                "Bạn đã đạt giới hạn nhận MetaLearn Coin hôm nay cho hoạt động này.",
            ));
        }
    }

    // 5. Insert ledger entry first — unique index (user_id, idempotency_key) acts as atomic lock!
    let now = now_iso();
    let mut entry = CoinLedgerEntry {
        id: Uuid::new_v4().to_string(),
        user_id: user_id.to_string(),
        idempotency_key: idempotency_key.clone(),
        reason: reason.clone(),
        amount: awarded,
        balance_after: wallet.balance.saturating_add(awarded),
        metadata: req.metadata.clone(),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };

    if let Err(err) = ledger_col.insert_one(&entry).await {
        if is_duplicate_key_error(&err) {
            let existing = ledger_col
                .find_one(doc! {
                    "user_id": user_id,
                    "idempotency_key": &idempotency_key,
                })
                .await?;
            let current = get_or_init_wallet(db, user_id).await?;
            return Ok(EarnResponse {
                awarded: 0,
                balance: current.balance,
                total_earned: current.total_earned,
                duplicate: true,
                streak_multiplier: 1.0,
                ledger_entry: existing,
            });
        }
        return Err(AppError::from(err));
    }

    // Race-safe post-insert verification for lifetime caps (prevents concurrent multi-key bypass)
    if is_lifetime_cap && milestone_id.is_none() {
        let after_count = ledger_col
            .count_documents(doc! {
                "user_id": user_id,
                "reason": &reason,
                "amount": { "$gt": 0_i64 },
            })
            .await?;
        if after_count > max_cap as u64 {
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            return Err(AppError::validation(
                "CAP_REACHED",
                "Bạn đã đạt giới hạn nhận thưởng cho mục này.",
            ));
        }
    }

    // 6. Atomic conditional wallet update
    let cap_field = format!("daily_caps_used.{reason}");
    let mut filter = doc! { "user_id": user_id };
    if !is_lifetime_cap {
        filter.insert("daily_caps_date", &today);
        filter.insert(
            "$or",
            vec![
                doc! { &cap_field: { "$exists": false } },
                doc! { &cap_field: { "$lt": max_cap as i64 } },
            ],
        );
    }
    if let Some(ref mid) = milestone_id {
        filter.insert("claimed_milestones", doc! { "$ne": mid });
    }

    let mut inc_doc = doc! {
        "balance": awarded,
        "total_earned": awarded,
        "version": 1_i64,
    };
    if !is_lifetime_cap {
        inc_doc.insert(&cap_field, 1_i32);
    }

    let mut set_doc = doc! {
        "updated_at": &now,
        "updated_at_ms": now_ms,
    };
    if reason == "onboarding_complete" {
        set_doc.insert("onboarding_completed_v1", true);
    }

    let mut add_to_set = doc! {};
    if let Some(ref mid) = milestone_id {
        add_to_set.insert("claimed_milestones", mid);
    }
    if matches!(
        reason.as_str(),
        "handbook_chapter_first" | "handbook_chapter_read"
    ) {
        if let Some(ref ch_id) = chapter_id {
            add_to_set.insert("read_handbook_chapters", ch_id);
        }
    }

    let mut update_doc = doc! {
        "$inc": inc_doc,
        "$set": set_doc,
    };
    if !add_to_set.is_empty() {
        update_doc.insert("$addToSet", add_to_set);
    }

    let updated = wallets_col
        .find_one_and_update(filter, update_doc)
        .return_document(ReturnDocument::After)
        .await;

    let updated_wallet = match updated {
        Ok(Some(w)) => w,
        Ok(None) => {
            // Compensation: remove uncommitted ledger entry
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            if milestone_id.is_some() {
                let current = get_or_init_wallet(db, user_id).await?;
                return Ok(EarnResponse {
                    awarded: 0,
                    balance: current.balance,
                    total_earned: current.total_earned,
                    duplicate: true,
                    streak_multiplier: 1.0,
                    ledger_entry: None,
                });
            }
            return Err(AppError::validation(
                "DAILY_CAP_REACHED",
                "Bạn đã đạt giới hạn nhận MetaLearn Coin hôm nay cho hoạt động này.",
            ));
        }
        Err(e) => {
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            return Err(AppError::from(e));
        }
    };

    if updated_wallet.balance != entry.balance_after {
        entry.balance_after = updated_wallet.balance;
        let _ = ledger_col
            .update_one(
                doc! { "id": &entry.id },
                doc! { "$set": { "balance_after": updated_wallet.balance } },
            )
            .await;
    }

    // Record successful award timestamp for anti-spam cooldown (keep map bounded)
    let map = cooldown_map();
    if map.len() > 8192 {
        map.clear();
    }
    map.insert(cooldown_key, event_ms);

    Ok(EarnResponse {
        awarded,
        balance: updated_wallet.balance,
        total_earned: updated_wallet.total_earned,
        duplicate: false,
        streak_multiplier,
        ledger_entry: Some(entry),
    })
}

async fn process_checkin(db: &Database, user_id: &str) -> AppResult<CheckinResponse> {
    let wallet = get_or_init_wallet(db, user_id).await?;
    let today = today_utc7();
    let (next_streak, already_checked_in) =
        compute_next_streak(wallet.last_checkin_date.as_deref(), wallet.daily_streak, &today);

    if already_checked_in {
        return Ok(CheckinResponse {
            awarded: 0,
            balance: wallet.balance,
            daily_streak: wallet.daily_streak.max(1),
            streak_multiplier: compute_streak_multiplier(wallet.daily_streak.max(1)),
            already_checked_in: true,
            checkin_date: today,
        });
    }

    let mult = compute_streak_multiplier(next_streak);
    let awarded = (DAILY_CHECKIN_BASE_MLC * mult).round() as i64;
    let idempotency_key = format!("checkin:{today}");
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let ledger_col = db.collection::<CoinLedgerEntry>("coin_ledger");
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");

    let mut entry = CoinLedgerEntry {
        id: Uuid::new_v4().to_string(),
        user_id: user_id.to_string(),
        idempotency_key: idempotency_key.clone(),
        reason: "daily_checkin".to_string(),
        amount: awarded,
        balance_after: wallet.balance.saturating_add(awarded),
        metadata: json!({
            "checkin_date": &today,
            "daily_streak": next_streak,
            "streak_multiplier": mult,
        }),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };

    if let Err(err) = ledger_col.insert_one(&entry).await {
        if is_duplicate_key_error(&err) {
            let current = get_or_init_wallet(db, user_id).await?;
            return Ok(CheckinResponse {
                awarded: 0,
                balance: current.balance,
                daily_streak: current.daily_streak.max(1),
                streak_multiplier: compute_streak_multiplier(current.daily_streak.max(1)),
                already_checked_in: true,
                checkin_date: today,
            });
        }
        return Err(AppError::from(err));
    }

    let updated = wallets_col
        .find_one_and_update(
            doc! {
                "user_id": user_id,
                "last_checkin_date": { "$ne": &today },
            },
            doc! {
                "$inc": {
                    "balance": awarded,
                    "total_earned": awarded,
                    "version": 1_i64,
                    "daily_caps_used.daily_checkin": 1_i32,
                },
                "$set": {
                    "daily_streak": next_streak as i64,
                    "last_checkin_date": &today,
                    "daily_caps_date": &today,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await;

    let updated_wallet = match updated {
        Ok(Some(w)) => w,
        Ok(None) => {
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            let current = get_or_init_wallet(db, user_id).await?;
            return Ok(CheckinResponse {
                awarded: 0,
                balance: current.balance,
                daily_streak: current.daily_streak.max(1),
                streak_multiplier: compute_streak_multiplier(current.daily_streak.max(1)),
                already_checked_in: true,
                checkin_date: today,
            });
        }
        Err(e) => {
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            return Err(AppError::from(e));
        }
    };

    if updated_wallet.balance != entry.balance_after {
        entry.balance_after = updated_wallet.balance;
        let _ = ledger_col
            .update_one(
                doc! { "id": &entry.id },
                doc! { "$set": { "balance_after": updated_wallet.balance } },
            )
            .await;
    }

    Ok(CheckinResponse {
        awarded,
        balance: updated_wallet.balance,
        daily_streak: next_streak,
        streak_multiplier: mult,
        already_checked_in: false,
        checkin_date: today,
    })
}

async fn process_purchase(
    db: &Database,
    user_id: &str,
    req: &PurchaseRequest,
) -> AppResult<PurchaseResponse> {
    let idempotency_key = validate_idempotency_key(&req.idempotency_key)?;
    let wallet = get_or_init_wallet(db, user_id).await?;
    let ledger_col = db.collection::<CoinLedgerEntry>("coin_ledger");
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");

    // 1. Idempotency check
    if let Some(existing) = ledger_col
        .find_one(doc! {
            "user_id": user_id,
            "idempotency_key": &idempotency_key,
        })
        .await?
    {
        return Ok(PurchaseResponse {
            purchased: false,
            balance: wallet.balance,
            owned_items: wallet.owned_items,
            duplicate: true,
            already_owned: true,
            ledger_entry: Some(existing),
        });
    }

    // 2. Validate item, category, price, ownership, and balance
    let item_keys = match validate_purchase(&wallet, &req.item_id, &req.category, req.price)? {
        PurchaseValidation::AlreadyOwned => {
            return Ok(PurchaseResponse {
                purchased: false,
                balance: wallet.balance,
                owned_items: wallet.owned_items,
                duplicate: true,
                already_owned: true,
                ledger_entry: None,
            });
        }
        PurchaseValidation::InsufficientCoins { balance, price } => {
            return Err(AppError::validation(
                "INSUFFICIENT_COINS",
                format!("Số dư MetaLearn Coin không đủ (cần {price} MLC, hiện có {balance} MLC)."),
            ));
        }
        PurchaseValidation::Proceed { item_keys } => item_keys,
    };

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let clean_item = req.item_id.trim().to_string();
    let clean_cat = req.category.trim().to_ascii_lowercase();

    // 3. Reserve idempotency_key in ledger first
    let mut entry = CoinLedgerEntry {
        id: Uuid::new_v4().to_string(),
        user_id: user_id.to_string(),
        idempotency_key: idempotency_key.clone(),
        reason: "shop_purchase".to_string(),
        amount: -req.price,
        balance_after: wallet.balance.saturating_sub(req.price),
        metadata: json!({
            "item_id": &clean_item,
            "category": &clean_cat,
            "price": req.price,
            "item_keys": &item_keys,
        }),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };

    if let Err(err) = ledger_col.insert_one(&entry).await {
        if is_duplicate_key_error(&err) {
            let existing = ledger_col
                .find_one(doc! {
                    "user_id": user_id,
                    "idempotency_key": &idempotency_key,
                })
                .await?;
            let current = get_or_init_wallet(db, user_id).await?;
            return Ok(PurchaseResponse {
                purchased: false,
                balance: current.balance,
                owned_items: current.owned_items,
                duplicate: true,
                already_owned: true,
                ledger_entry: existing,
            });
        }
        return Err(AppError::from(err));
    }

    // 4. Atomic conditional deduction + ownership add (guarantees balance never goes negative!)
    let updated = wallets_col
        .find_one_and_update(
            doc! {
                "user_id": user_id,
                "balance": { "$gte": req.price },
                "owned_items": { "$nin": &item_keys },
            },
            doc! {
                "$inc": {
                    "balance": -req.price,
                    "version": 1_i64,
                },
                "$addToSet": {
                    "owned_items": { "$each": &item_keys },
                },
                "$set": {
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await;

    let updated_wallet = match updated {
        Ok(Some(w)) => w,
        Ok(None) => {
            // Compensate ledger reservation
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            let current = get_or_init_wallet(db, user_id).await?;
            let now_owned = item_keys
                .iter()
                .any(|k| current.owned_items.iter().any(|o| o == k));
            if now_owned {
                return Ok(PurchaseResponse {
                    purchased: false,
                    balance: current.balance,
                    owned_items: current.owned_items,
                    duplicate: true,
                    already_owned: true,
                    ledger_entry: None,
                });
            }
            return Err(AppError::validation(
                "INSUFFICIENT_COINS",
                format!(
                    "Số dư MetaLearn Coin không đủ (cần {} MLC, hiện có {} MLC).",
                    req.price, current.balance
                ),
            ));
        }
        Err(e) => {
            let _ = ledger_col.delete_one(doc! { "id": &entry.id }).await;
            return Err(AppError::from(e));
        }
    };

    if updated_wallet.balance != entry.balance_after {
        entry.balance_after = updated_wallet.balance;
        let _ = ledger_col
            .update_one(
                doc! { "id": &entry.id },
                doc! { "$set": { "balance_after": updated_wallet.balance } },
            )
            .await;
    }

    Ok(PurchaseResponse {
        purchased: true,
        balance: updated_wallet.balance,
        owned_items: updated_wallet.owned_items,
        duplicate: false,
        already_owned: false,
        ledger_entry: Some(entry),
    })
}

async fn process_equip(
    db: &Database,
    user_id: &str,
    req: EquipRequest,
) -> AppResult<EquipResponse> {
    let wallet = get_or_init_wallet(db, user_id).await?;
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");

    // Validate custom_avatar_url override up front so bad payloads are always rejected
    let custom_avatar_override = match req.custom_avatar_url {
        Some(Some(ref url)) => Some(validate_custom_avatar_url(url)?),
        Some(None) => Some(None),
        None => None,
    };

    let sanitized_equipped = match req.equipped {
        Some(ref eq) => {
            let mut clean = sanitize_equipped_loadout(eq)?;
            if let Some(ref avatar_opt) = custom_avatar_override {
                clean.custom_avatar_url = avatar_opt.clone();
            }
            Some(clean)
        }
        None => custom_avatar_override.map(|avatar_opt| {
            let mut clean = wallet.equipped.clone();
            clean.custom_avatar_url = avatar_opt;
            clean
        }),
    };

    let sanitized_presets = match req.presets {
        Some(presets) => Some(sanitize_presets(presets)?),
        None => None,
    };

    let apply_lww = should_apply_equip_update(wallet.updated_at_ms, req.updated_at_ms);

    // Monotonic progress fields always merge safely (never regress onboarding or lose read chapters)
    let next_onboarding =
        wallet.onboarding_completed_v1 || req.onboarding_completed_v1.unwrap_or(false);
    let onboarding_changed = next_onboarding != wallet.onboarding_completed_v1;

    let merged_chapters = req
        .read_handbook_chapters
        .as_deref()
        .map(|inc| merge_handbook_chapters(&wallet.read_handbook_chapters, inc));
    let chapters_changed = merged_chapters
        .as_ref()
        .map(|m| m != &wallet.read_handbook_chapters)
        .unwrap_or(false);

    if !apply_lww && !onboarding_changed && !chapters_changed {
        return Ok(EquipResponse {
            ok: true,
            applied: false,
            conflict_resolved: true,
            wallet,
        });
    }

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let stored_updated_ms = now_ms.max(wallet.updated_at_ms);

    let mut set_doc = doc! {
        "updated_at": &now,
        "updated_at_ms": stored_updated_ms,
    };

    if apply_lww {
        if let Some(eq) = sanitized_equipped {
            set_doc.insert(
                "equipped",
                to_bson(&eq)
                    .map_err(|_| AppError::internal("Không thể mã hóa cấu hình trang bị."))?,
            );
        }
        if let Some(presets) = sanitized_presets {
            set_doc.insert(
                "presets",
                to_bson(&presets)
                    .map_err(|_| AppError::internal("Không thể mã hóa danh sách bộ phối."))?,
            );
        }
    }

    if onboarding_changed {
        set_doc.insert("onboarding_completed_v1", true);
    }
    if let Some(chapters) = merged_chapters {
        if chapters_changed {
            set_doc.insert("read_handbook_chapters", chapters);
        }
    }

    let updated_wallet = wallets_col
        .find_one_and_update(
            doc! { "user_id": user_id },
            doc! {
                "$set": set_doc,
                "$inc": { "version": 1_i64 },
            },
        )
        .return_document(ReturnDocument::After)
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ví MetaLearn Coin."))?;

    Ok(EquipResponse {
        ok: true,
        applied: apply_lww,
        conflict_resolved: !apply_lww,
        wallet: updated_wallet,
    })
}

// =========================================================================
// HTTP ROUTE HANDLERS (7 CANONICAL /api/economy/* ENDPOINTS)
// =========================================================================

/// `GET /api/economy/wallet`
pub async fn get_wallet(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<UserWalletDoc>> {
    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    Ok(Json(wallet))
}

/// `POST /api/economy/earn`
pub async fn earn_coins(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<EarnRequest>,
) -> AppResult<Json<EarnResponse>> {
    let db = state.db.get().await?;
    let resp = process_earn(&db, &auth.user.id, &req, None).await?;
    Ok(Json(resp))
}

/// `POST /api/economy/checkin`
pub async fn daily_checkin(
    State(state): State<AppState>,
    auth: AuthUser,
    body: Bytes,
) -> AppResult<Json<CheckinResponse>> {
    if !body.is_empty() {
        let _req: CheckinRequest = serde_json::from_slice(&body).map_err(|_| {
            AppError::validation("INVALID_PAYLOAD", "Dữ liệu điểm danh không hợp lệ.")
        })?;
    }
    let db = state.db.get().await?;
    let resp = process_checkin(&db, &auth.user.id).await?;
    Ok(Json(resp))
}

/// `POST /api/economy/purchase`
pub async fn purchase_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<PurchaseRequest>,
) -> AppResult<Json<PurchaseResponse>> {
    let db = state.db.get().await?;
    let resp = process_purchase(&db, &auth.user.id, &req).await?;
    Ok(Json(resp))
}

/// `PUT /api/economy/equip`
pub async fn equip_loadout(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<EquipRequest>,
) -> AppResult<Json<EquipResponse>> {
    let db = state.db.get().await?;
    let resp = process_equip(&db, &auth.user.id, req).await?;
    Ok(Json(resp))
}

/// `GET /api/economy/ledger?page=1&limit=25`
pub async fn list_ledger(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<LedgerQuery>,
) -> AppResult<Json<LedgerListResponse>> {
    let db = state.db.get().await?;
    let col = db.collection::<CoinLedgerEntry>("coin_ledger");

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(25).clamp(1, 100);
    let skip = (page - 1) * limit;
    let filter = doc! { "user_id": &auth.user.id };

    let (total_res, cursor_res) = tokio::join!(
        col.count_documents(filter.clone()),
        col.find(filter)
            .sort(doc! { "created_at_ms": -1 })
            .skip(skip)
            .limit(limit as i64)
    );

    let items = cursor_res?.try_collect::<Vec<CoinLedgerEntry>>().await?;
    Ok(Json(LedgerListResponse {
        items,
        total: total_res?,
        page,
        limit,
    }))
}

/// `POST /api/economy/sync-outbox`
pub async fn sync_outbox(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SyncOutboxRequest>,
) -> AppResult<Json<SyncOutboxResponse>> {
    let db = state.db.get().await?;
    let user_id = &auth.user.id;

    let mut applied_ids = Vec::new();
    let mut skipped_ids = Vec::new();
    let mut errors = Vec::new();

    for mutation in req.mutations.into_iter().take(MAX_OUTBOX_BATCH) {
        let mut_id = mutation.id.trim().to_string();
        let kind = mutation.kind.trim().to_ascii_lowercase();

        if mut_id.is_empty() || mut_id.len() > MAX_IDEMPOTENCY_KEY_LEN {
            errors.push(OutboxMutationError {
                id: mut_id,
                kind,
                code: "INVALID_MUTATION_ID".to_string(),
                message: "Mã đồng bộ outbox không hợp lệ.".to_string(),
            });
            continue;
        }

        match kind.as_str() {
            "earn" => match serde_json::from_value::<EarnRequest>(mutation.payload) {
                Ok(mut earn_req) => {
                    if earn_req.idempotency_key.trim().is_empty() {
                        earn_req.idempotency_key = mut_id.clone();
                    }
                    let ev_ms = (mutation.created_at_ms > 0).then_some(mutation.created_at_ms);
                    match process_earn(&db, user_id, &earn_req, ev_ms).await {
                        Ok(res) => {
                            if res.duplicate || res.awarded == 0 {
                                skipped_ids.push(mut_id);
                            } else {
                                applied_ids.push(mut_id);
                            }
                        }
                        Err(err) => {
                            let (code, message) = app_error_parts(&err);
                            if matches!(code, "CAP_REACHED" | "DAILY_CAP_REACHED") {
                                skipped_ids.push(mut_id);
                            } else {
                                errors.push(OutboxMutationError {
                                    id: mut_id,
                                    kind,
                                    code: code.to_string(),
                                    message,
                                });
                            }
                        }
                    }
                }
                Err(_) => {
                    errors.push(OutboxMutationError {
                        id: mut_id,
                        kind,
                        code: "INVALID_PAYLOAD".to_string(),
                        message: "Payload earn trong outbox không đúng định dạng.".to_string(),
                    });
                }
            },
            "checkin" => match process_checkin(&db, user_id).await {
                Ok(res) => {
                    if res.already_checked_in {
                        skipped_ids.push(mut_id);
                    } else {
                        applied_ids.push(mut_id);
                    }
                }
                Err(err) => {
                    let (code, message) = app_error_parts(&err);
                    errors.push(OutboxMutationError {
                        id: mut_id,
                        kind,
                        code: code.to_string(),
                        message,
                    });
                }
            },
            "purchase" => match serde_json::from_value::<PurchaseRequest>(mutation.payload) {
                Ok(mut purchase_req) => {
                    if purchase_req.idempotency_key.trim().is_empty() {
                        purchase_req.idempotency_key = mut_id.clone();
                    }
                    match process_purchase(&db, user_id, &purchase_req).await {
                        Ok(res) => {
                            if res.purchased {
                                applied_ids.push(mut_id);
                            } else {
                                skipped_ids.push(mut_id);
                            }
                        }
                        Err(err) => {
                            let (code, message) = app_error_parts(&err);
                            errors.push(OutboxMutationError {
                                id: mut_id,
                                kind,
                                code: code.to_string(),
                                message,
                            });
                        }
                    }
                }
                Err(_) => {
                    errors.push(OutboxMutationError {
                        id: mut_id,
                        kind,
                        code: "INVALID_PAYLOAD".to_string(),
                        message: "Payload purchase trong outbox không đúng định dạng.".to_string(),
                    });
                }
            },
            "equip" => match serde_json::from_value::<EquipRequest>(mutation.payload) {
                Ok(mut equip_req) => {
                    if equip_req.updated_at_ms.is_none() && mutation.created_at_ms > 0 {
                        equip_req.updated_at_ms = Some(mutation.created_at_ms);
                    }
                    match process_equip(&db, user_id, equip_req).await {
                        Ok(res) => {
                            if res.applied {
                                applied_ids.push(mut_id);
                            } else {
                                skipped_ids.push(mut_id);
                            }
                        }
                        Err(err) => {
                            let (code, message) = app_error_parts(&err);
                            errors.push(OutboxMutationError {
                                id: mut_id,
                                kind,
                                code: code.to_string(),
                                message,
                            });
                        }
                    }
                }
                Err(_) => {
                    errors.push(OutboxMutationError {
                        id: mut_id,
                        kind,
                        code: "INVALID_PAYLOAD".to_string(),
                        message: "Payload equip trong outbox không đúng định dạng.".to_string(),
                    });
                }
            },
            _ => {
                errors.push(OutboxMutationError {
                    id: mut_id,
                    kind,
                    code: "UNKNOWN_MUTATION_KIND".to_string(),
                    message: "Loại thao tác outbox không được hỗ trợ.".to_string(),
                });
            }
        }
    }

    let wallet = get_or_init_wallet(&db, user_id).await?;
    Ok(Json(SyncOutboxResponse {
        applied_ids,
        skipped_ids,
        errors,
        wallet,
    }))
}

// =========================================================================
// COMPREHENSIVE UNIT TESTS
// =========================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use mongodb::bson::{from_document, to_document};

    fn sample_wallet(balance: i64, owned: Vec<&str>) -> UserWalletDoc {
        UserWalletDoc {
            id: "w-1".to_string(),
            user_id: "u-1".to_string(),
            balance,
            total_earned: balance,
            daily_streak: 2,
            last_checkin_date: Some("2026-12-23".to_string()),
            owned_items: owned.into_iter().map(str::to_string).collect(),
            equipped: EquippedLoadout::default(),
            presets: Vec::new(),
            onboarding_completed_v1: false,
            read_handbook_chapters: vec!["ch_intro".to_string()],
            claimed_milestones: Vec::new(),
            daily_caps_date: "2026-12-23".to_string(),
            daily_caps_used: HashMap::new(),
            version: 3,
            updated_at_ms: 1_700_000_000_000,
            created_at: "2026-12-20T00:00:00Z".to_string(),
            updated_at: "2026-12-23T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn streak_multiplier_curve_matches_contract() {
        assert_eq!(compute_streak_multiplier(0), 1.0);
        assert_eq!(compute_streak_multiplier(1), 1.0);
        assert_eq!(compute_streak_multiplier(2), 1.0);
        assert_eq!(compute_streak_multiplier(3), 1.2);
        assert_eq!(compute_streak_multiplier(4), 1.2);
        assert_eq!(compute_streak_multiplier(5), 1.5);
        assert_eq!(compute_streak_multiplier(6), 1.5);
        assert_eq!(compute_streak_multiplier(7), 2.0);
        assert_eq!(compute_streak_multiplier(13), 2.0);
        assert_eq!(compute_streak_multiplier(14), 2.5);
        assert_eq!(compute_streak_multiplier(99), 2.5);

        // Verify exact MLC payout per tier: 20, 24, 30, 40, 50
        let payouts: Vec<i64> = [1, 3, 5, 7, 14]
            .into_iter()
            .map(|s| (DAILY_CHECKIN_BASE_MLC * compute_streak_multiplier(s)).round() as i64)
            .collect();
        assert_eq!(payouts, vec![20, 24, 30, 40, 50]);
    }

    #[test]
    fn reward_rules_cover_all_12_reasons_and_reject_unknown() {
        let expected = [
            ("onboarding_complete", (100, 1, true)),
            ("handbook_chapter_first", (40, 1, true)),
            ("handbook_chapter_read", (15, 5, true)),
            ("daily_checkin", (20, 1, false)),
            ("complete_module", (50, 10, false)),
            ("exam_submit", (30, 10, false)),
            ("exam_high_score", (40, 10, false)),
            ("practice_combo", (15, 15, false)),
            ("mistake_review", (15, 20, false)),
            ("pomodoro_complete", (25, 12, false)),
            ("create_content", (35, 6, false)),
            ("milestone_claim", (50, 50, true)),
        ];
        assert_eq!(expected.len(), 12);
        for (reason, rule) in expected {
            assert_eq!(reward_rule(reason), Some(rule), "mismatch for {reason}");
        }
        assert_eq!(reward_rule("unknown_cheat"), None);
        assert_eq!(reward_rule(""), None);
        assert_eq!(reward_rule("admin_infinite_coins"), None);
    }

    #[test]
    fn anti_abuse_amount_clamping_and_milestone_tiers() {
        // Forged huge client amount on standard reason MUST be ignored -> exact server base_amount
        let (awarded, mult, mid) =
            compute_authoritative_reward("complete_module", Some(999_999), 10, &json!({}))
                .expect("standard reward");
        assert_eq!(awarded, 50);
        assert_eq!(mult, 1.0);
        assert!(mid.is_none());

        // Negative client amount rejected
        assert!(compute_authoritative_reward("exam_submit", Some(-10), 1, &json!({})).is_err());

        // Unknown reason rejected
        assert!(compute_authoritative_reward("hack_coins", Some(100), 1, &json!({})).is_err());

        // exam_high_score enforces >= 80% when score_percent is supplied
        assert!(compute_authoritative_reward(
            "exam_high_score",
            Some(500),
            1,
            &json!({ "score_percent": 79.5 })
        )
        .is_err());
        let (high_amt, _, _) = compute_authoritative_reward(
            "exam_high_score",
            Some(500),
            1,
            &json!({ "score_percent": 85.0 }),
        )
        .expect("high score >= 80%");
        assert_eq!(high_amt, 40);

        // milestone_claim requires milestone_id, rejects forged >300 or <50, enforces canonical tiers
        assert!(compute_authoritative_reward("milestone_claim", Some(100), 1, &json!({})).is_err());
        assert!(compute_authoritative_reward(
            "milestone_claim",
            Some(9999),
            1,
            &json!({ "milestone_id": "custom_ms" })
        )
        .is_err());
        assert!(compute_authoritative_reward(
            "milestone_claim",
            Some(25),
            1,
            &json!({ "milestone_id": "custom_ms" })
        )
        .is_err());

        // Canonical milestone ignores forged client amount
        let (ms_amt, _, ms_id) = compute_authoritative_reward(
            "milestone_claim",
            Some(300),
            1,
            &json!({ "milestone_id": "streak_7" }),
        )
        .expect("canonical streak_7");
        assert_eq!(ms_amt, 100);
        assert_eq!(ms_id.as_deref(), Some("streak_7"));

        // Custom milestone within 50..=300 snaps cleanly to fixed 25-MLC tiers
        let (custom_amt, _, _) = compute_authoritative_reward(
            "milestone_claim",
            Some(160),
            1,
            &json!({ "milestone_id": "custom_badge_master" }),
        )
        .expect("custom tier");
        assert_eq!(custom_amt, 150);
    }

    #[test]
    fn utc7_date_and_streak_continuity_and_reset_logic() {
        // 2026-12-23T16:59:59Z is 23:59:59 UTC+7 -> 2026-12-23
        let before_vn_midnight = chrono::DateTime::parse_from_rfc3339("2026-12-23T16:59:59Z")
            .unwrap()
            .timestamp_millis();
        // 2026-12-23T17:00:00Z is 00:00:00 UTC+7 -> 2026-12-24
        let at_vn_midnight = chrono::DateTime::parse_from_rfc3339("2026-12-23T17:00:00Z")
            .unwrap()
            .timestamp_millis();
        assert_eq!(utc7_date_from_ms(before_vn_midnight), "2026-12-23");
        assert_eq!(utc7_date_from_ms(at_vn_midnight), "2026-12-24");

        // First-ever check-in
        assert_eq!(compute_next_streak(None, 0, "2026-12-24"), (1, false));
        // Same day -> already checked in, streak preserved
        assert_eq!(
            compute_next_streak(Some("2026-12-24"), 6, "2026-12-24"),
            (6, true)
        );
        // Consecutive day across year boundary -> increments streak
        assert_eq!(
            compute_next_streak(Some("2026-12-31"), 13, "2027-01-01"),
            (14, false)
        );
        // Consecutive day across leap-year Feb 29 -> increments streak
        assert_eq!(
            compute_next_streak(Some("2024-02-28"), 4, "2024-02-29"),
            (5, false)
        );
        // Missed 1 day -> resets streak to 1
        assert_eq!(
            compute_next_streak(Some("2026-12-22"), 12, "2026-12-24"),
            (1, false)
        );
        // Future clock skew -> guarded as already checked in
        assert_eq!(
            compute_next_streak(Some("2026-12-25"), 5, "2026-12-24"),
            (5, true)
        );
    }

    #[test]
    fn purchase_validation_insufficient_coins_duplicate_and_theme_keys() {
        let wallet = sample_wallet(120, vec!["theme:light", "title_hoc_gia"]);

        // Insufficient coins
        assert_eq!(
            validate_purchase(&wallet, "title_huyen_thoai", "titles", 500).unwrap(),
            PurchaseValidation::InsufficientCoins {
                balance: 120,
                price: 500
            }
        );

        // Duplicate item purchase
        assert_eq!(
            validate_purchase(&wallet, "title_hoc_gia", "titles", 100).unwrap(),
            PurchaseValidation::AlreadyOwned
        );

        // Duplicate theme detected whether passed as "light" or "theme:light"
        assert_eq!(
            validate_purchase(&wallet, "light", "theme", 0).unwrap(),
            PurchaseValidation::AlreadyOwned
        );

        // Valid theme purchase adds both item_id and theme:<id>
        assert_eq!(
            validate_purchase(&wallet, "cyberpunk", "theme", 120).unwrap(),
            PurchaseValidation::Proceed {
                item_keys: vec!["cyberpunk".to_string(), "theme:cyberpunk".to_string()]
            }
        );

        // Invalid price bounds & category rejected
        assert!(validate_purchase(&wallet, "badge_1", "badges", -5).is_err());
        assert!(validate_purchase(&wallet, "badge_1", "badges", 10_001).is_err());
        assert!(validate_purchase(&wallet, "x", "nonexistent_cat", 50).is_err());
    }

    #[test]
    fn outbox_conflict_resolution_presets_and_avatar_validation() {
        let server_ts = 1_700_000_005_000_i64;
        // Stale offline equip MUST NOT overwrite newer server state
        assert!(!should_apply_equip_update(server_ts, Some(server_ts - 1)));
        // Equal or newer timestamp applies
        assert!(should_apply_equip_update(server_ts, Some(server_ts)));
        assert!(should_apply_equip_update(server_ts, Some(server_ts + 500)));
        // Live update without client timestamp applies
        assert!(should_apply_equip_update(server_ts, None));

        // Preset cap strictly enforced at 12
        let raw_presets: Vec<LoadoutPreset> = (0..18)
            .map(|i| LoadoutPreset {
                id: format!("p-{i}"),
                name: format!("Preset {i}"),
                equipped: EquippedLoadout::default(),
                created_at: String::new(),
            })
            .collect();
        let clean_presets = sanitize_presets(raw_presets).expect("presets");
        assert_eq!(clean_presets.len(), MAX_PRESETS);

        // Monotonic handbook chapter union deduplicates without losing existing chapters
        let merged = merge_handbook_chapters(
            &["ch1".to_string(), "ch2".to_string()],
            &["ch2".to_string(), "ch3".to_string()],
        );
        assert_eq!(merged, vec!["ch1", "ch2", "ch3"]);

        // Avatar URL security validation
        assert_eq!(
            validate_custom_avatar_url("/api/media/abc-123").unwrap(),
            Some("/api/media/abc-123".to_string())
        );
        assert_eq!(
            validate_custom_avatar_url("data:image/png;base64,iVBORw0KGgo=").unwrap(),
            Some("data:image/png;base64,iVBORw0KGgo=".to_string())
        );
        assert_eq!(validate_custom_avatar_url("   ").unwrap(), None);
        // Reject SVG XSS, external URLs, path traversal, and >256KB payloads
        assert!(validate_custom_avatar_url("data:image/svg+xml;base64,PHN2Zz4=").is_err());
        assert!(validate_custom_avatar_url("javascript:alert(1)").is_err());
        assert!(validate_custom_avatar_url("https://evil.example/a.png").is_err());
        assert!(validate_custom_avatar_url("/api/media/../../etc/passwd").is_err());
        let oversized = format!("data:image/png;base64,{}", "A".repeat(MAX_CUSTOM_AVATAR_BYTES));
        assert!(validate_custom_avatar_url(&oversized).is_err());
    }

    #[test]
    fn earn_cooldown_and_daily_cap_rollover_work_accurately() {
        // Spam click 500ms after previous award blocked; >= 2000ms allowed
        assert!(check_cooldown_ms(None, 10_000, EARN_COOLDOWN_MS));
        assert!(!check_cooldown_ms(Some(10_000), 10_500, EARN_COOLDOWN_MS));
        assert!(!check_cooldown_ms(Some(10_000), 11_999, EARN_COOLDOWN_MS));
        assert!(check_cooldown_ms(Some(10_000), 12_000, EARN_COOLDOWN_MS));

        // Daily cap reset on UTC+7 date rollover
        let mut wallet = sample_wallet(100, vec!["theme:light"]);
        wallet.daily_caps_used.insert("complete_module".to_string(), 10);
        assert!(!reset_daily_caps_if_new_day(&mut wallet, "2026-12-23"));
        assert_eq!(wallet.daily_caps_used.get("complete_module"), Some(&10));

        assert!(reset_daily_caps_if_new_day(&mut wallet, "2026-12-24"));
        assert_eq!(wallet.daily_caps_date, "2026-12-24");
        assert!(wallet.daily_caps_used.is_empty());
    }

    #[test]
    fn models_v3_json_null_defaults_and_bson_roundtrip() {
        // EquippedLoadout tolerates null and missing JSON fields cleanly
        let eq: EquippedLoadout = serde_json::from_value(json!({
            "title": "title_hoc_gia",
            "badge": null,
            "theme": "cyberpunk"
        }))
        .expect("deserialize EquippedLoadout with null");
        assert_eq!(eq.title, "title_hoc_gia");
        assert_eq!(eq.badge, "");
        assert_eq!(eq.theme, "cyberpunk");
        assert_eq!(eq.custom_avatar_url, None);

        // UserWalletDoc & CoinLedgerEntry BSON roundtrip
        let wallet = sample_wallet(250, vec!["theme:light", "theme:cyberpunk"]);
        let w_doc = to_document(&wallet).expect("wallet to bson");
        let w_back: UserWalletDoc = from_document(w_doc).expect("wallet from bson");
        assert_eq!(w_back.balance, 250);
        assert_eq!(w_back.owned_items.len(), 2);

        let entry = CoinLedgerEntry {
            id: "led-1".to_string(),
            user_id: "u-1".to_string(),
            idempotency_key: "checkin:2026-12-24".to_string(),
            reason: "daily_checkin".to_string(),
            amount: 40,
            balance_after: 290,
            metadata: json!({ "daily_streak": 7, "streak_multiplier": 2.0 }),
            created_at: "2026-12-24T00:00:00Z".to_string(),
            created_at_ms: 1_700_000_000_000,
        };
        let e_doc = to_document(&entry).expect("ledger to bson");
        let e_back: CoinLedgerEntry = from_document(e_doc).expect("ledger from bson");
        assert_eq!(e_back.amount, 40);
        assert_eq!(e_back.metadata["daily_streak"], 7);
    }
}
