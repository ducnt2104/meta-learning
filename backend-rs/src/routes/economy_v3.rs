//! Deep MetaLearn Coin Economy v3.0:
//! - Mystery Box with server-side Pity guarantee (`POST /api/economy/mystery-box`)
//! - MLC Utilities (`POST /api/economy/utility`: streak_freeze, double_mlc_24h, ai_pro_pack, extra_playlist_slots)
//! - Peer Gift / Lì xì with daily cap & anti-clone checks (`POST /api/economy/gift-mlc`)
//! - Study Pet switching & feeding (`PUT /api/economy/pet`, `POST /api/economy/pet/feed`)
//! - Personal Audio & Custom URI Playlist preferences (`PUT /api/economy/audio-prefs`)

use crate::auth::AuthUser;
use crate::catalog_registry::{self, CatalogItem};
use crate::economy_tx::{build_wallet_ws_patch, run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, User};
use crate::models_v3::{AudioPlaylistPref, AudioPrefsDoc, AudioTrackPref, UserWalletDoc};
use crate::realtime::RealtimeEvent;
use crate::routes::economy::{get_or_init_wallet, today_utc7};
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use mongodb::bson::{doc, to_bson};
use mongodb::options::ReturnDocument;
use rand::Rng;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

// =========================================================================
// 1. MYSTERY BOX WITH SERVER-SIDE PITY GUARANTEE
// =========================================================================

#[derive(Debug, Clone, Copy)]
pub struct MysteryTierConfig {
    pub id: &'static str,
    pub price: i64,
    pub pity_threshold: u32,
    pub guaranteed_rarity: &'static str,
    pub duplicate_refund_ratio: f64,
}

pub fn lookup_mystery_tier(raw: &str) -> Option<MysteryTierConfig> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "standard" => Some(MysteryTierConfig {
            id: "standard",
            price: 150,
            pity_threshold: 10,
            guaranteed_rarity: "epic",
            duplicate_refund_ratio: 0.4,
        }),
        "epic" => Some(MysteryTierConfig {
            id: "epic",
            price: 380,
            pity_threshold: 8,
            guaranteed_rarity: "legendary",
            duplicate_refund_ratio: 0.4,
        }),
        "mythic" => Some(MysteryTierConfig {
            id: "mythic",
            price: 780,
            pity_threshold: 5,
            guaranteed_rarity: "mythic",
            duplicate_refund_ratio: 0.4,
        }),
        _ => None,
    }
}

/// Pure deterministic pity + weighted rarity resolver (unit-tested!).
pub fn resolve_mystery_rarity(tier: &MysteryTierConfig, current_pity: u32, roll_0_to_99: u32) -> (&'static str, u32) {
    let next_attempt = current_pity.saturating_add(1);
    if next_attempt >= tier.pity_threshold {
        return (tier.guaranteed_rarity, 0);
    }
    let rarity = match tier.id {
        "standard" => {
            if roll_0_to_99 < 3 {
                "legendary"
            } else if roll_0_to_99 < 15 {
                "epic"
            } else if roll_0_to_99 < 45 {
                "rare"
            } else {
                "common"
            }
        }
        "epic" => {
            if roll_0_to_99 < 4 {
                "mythic"
            } else if roll_0_to_99 < 18 {
                "legendary"
            } else if roll_0_to_99 < 52 {
                "epic"
            } else {
                "rare"
            }
        }
        _ => {
            if roll_0_to_99 < 17 {
                "mythic"
            } else if roll_0_to_99 < 55 {
                "legendary"
            } else {
                "epic"
            }
        }
    };

    let hit_guarantee = rarity == tier.guaranteed_rarity
        || rarity == "mythic"
        || (tier.guaranteed_rarity == "epic" && rarity == "legendary");
    let next_pity = if hit_guarantee { 0 } else { next_attempt };
    (rarity, next_pity)
}

#[derive(Deserialize)]
pub struct MysteryBoxRequest {
    #[serde(default)]
    pub tier: Option<String>,
    #[serde(default)]
    pub box_id: Option<String>,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

/// `POST /api/economy/mystery-box`
pub async fn open_mystery_box(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<MysteryBoxRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let raw_tier = req
        .tier
        .as_deref()
        .or(req.box_id.as_deref())
        .unwrap_or("standard");
    let tier = lookup_mystery_tier(raw_tier).ok_or_else(|| {
        AppError::validation(
            "INVALID_MYSTERY_TIER",
            "Loại rương không hợp lệ (chỉ hỗ trợ standard, epic, mythic).",
        )
    })?;

    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    if wallet.balance < tier.price {
        return Err(AppError::validation(
            "INSUFFICIENT_COINS",
            format!(
                "Số dư MLC không đủ để mở rương (cần {} MLC, hiện có {} MLC).",
                tier.price, wallet.balance
            ),
        ));
    }

    let current_pity = wallet.mystery_pity.get(tier.id).copied().unwrap_or(0);
    let roll: u32 = rand::thread_rng().gen_range(0..100);
    let (rolled_rarity, next_pity) = resolve_mystery_rarity(&tier, current_pity, roll);

    // Filter paid catalog items of rolled_rarity; prefer unowned items first!
    let paid_in_rarity: Vec<&CatalogItem> = catalog_registry::all_items()
        .iter()
        .filter(|it| !it.free && it.rarity == rolled_rarity)
        .collect();
    let unowned_in_rarity: Vec<&CatalogItem> = paid_in_rarity
        .iter()
        .copied()
        .filter(|it| !catalog_registry::is_item_owned(&wallet.owned_items, it.id))
        .collect();

    let pool = if !unowned_in_rarity.is_empty() {
        &unowned_in_rarity
    } else if !paid_in_rarity.is_empty() {
        &paid_in_rarity
    } else {
        return Err(AppError::internal("Danh mục rương kho báu trống."));
    };
    let chosen = pool[rand::thread_rng().gen_range(0..pool.len())];
    let is_duplicate = catalog_registry::is_item_owned(&wallet.owned_items, chosen.id);
    let duplicate_refund = if is_duplicate {
        ((tier.price as f64) * tier.duplicate_refund_ratio).round() as i64
    } else {
        0
    };
    let net_delta = -tier.price + duplicate_refund;
    let grant_items = if is_duplicate {
        Vec::new()
    } else {
        vec![chosen.id.to_string()]
    };

    let idemp = req
        .idempotency_key
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("mbox:{}:{}:{}", auth.user.id, tier.id, Uuid::new_v4()));

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: idemp,
            kind: "mystery_box".to_string(),
            delta_mlc: net_delta,
            grant_items,
            metadata: json!({
                "tier": tier.id,
                "item_id": chosen.id,
                "rarity": chosen.rarity,
                "duplicate": is_duplicate,
                "duplicate_refund_mlc": duplicate_refund,
                "pity_after": next_pity,
            }),
            ..Default::default()
        },
    )
    .await?;

    // Persist updated pity counter on wallet
    let _ = db
        .collection::<UserWalletDoc>("user_wallets")
        .update_one(
            doc! { "user_id": &auth.user.id },
            doc! { "$set": { format!("mystery_pity.{}", tier.id): next_pity as i64 } },
        )
        .await;

    let granted_for_ws = if is_duplicate {
        Vec::new()
    } else {
        vec![chosen.id.to_string()]
    };
    state.realtime.push_user(
        &auth.user.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&outcome.wallet, "mystery_box", &granted_for_ws),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "tier": tier.id,
        "item_id": chosen.id,
        "item_name": chosen.name,
        "category": chosen.category,
        "rarity": chosen.rarity,
        "is_duplicate": is_duplicate,
        "duplicate_refund_mlc": duplicate_refund,
        "pity_count": next_pity,
        "pity_threshold": tier.pity_threshold,
        "balance": outcome.wallet.balance,
        "wallet": outcome.wallet,
    })))
}

// =========================================================================
// 2. MLC UTILITIES (`POST /api/economy/utility`)
// =========================================================================

#[derive(Deserialize)]
pub struct BuyUtilityRequest {
    #[serde(alias = "id")]
    pub utility_id: String,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

/// `POST /api/economy/utility`
pub async fn buy_utility(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<BuyUtilityRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let raw_id = req.utility_id.trim().to_ascii_lowercase();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let (canonical_id, price, mut spec) = match raw_id.as_str() {
        "streak_freeze" => (
            "streak_freeze",
            180_i64,
            MlcTxSpec {
                delta_streak_freezes: 1,
                ..Default::default()
            },
        ),
        "double_mlc_24h" | "xp_mlc_2x_24h" => (
            "double_mlc_24h",
            320_i64,
            MlcTxSpec {
                set_double_mlc_until_ms: Some(now_ms + 24 * 60 * 60 * 1000),
                ..Default::default()
            },
        ),
        "ai_pro_pack" => (
            "ai_pro_pack",
            250_i64,
            MlcTxSpec {
                delta_ai_credits: 20,
                ..Default::default()
            },
        ),
        "extra_playlist_slots" | "extra_playlist_slot" => (
            "extra_playlist_slots",
            200_i64,
            MlcTxSpec {
                delta_extra_playlist_slots: 3,
                ..Default::default()
            },
        ),
        "arena_ticket" | "weekly_arena_ticket" => (
            "arena_ticket",
            150_i64,
            MlcTxSpec {
                delta_arena_tickets: 1,
                ..Default::default()
            },
        ),
        _ => {
            return Err(AppError::validation(
                "UNKNOWN_UTILITY",
                "Gói tiện ích MLC không hợp lệ.",
            ));
        }
    };

    spec.user_id = auth.user.id.clone();
    spec.idempotency_key = req
        .idempotency_key
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("util:{}:{}:{}", auth.user.id, canonical_id, Uuid::new_v4()));
    spec.kind = format!("utility:{canonical_id}");
    spec.delta_mlc = -price;
    spec.metadata = json!({ "utility_id": canonical_id, "price": price });

    let db = state.db.get().await?;
    let outcome = run_mlc_transaction(&db, spec).await?;

    state.realtime.push_user(
        &auth.user.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&outcome.wallet, "utility", &[]),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "utility_id": canonical_id,
        "price": price,
        "wallet": outcome.wallet,
    })))
}

// =========================================================================
// 3. PEER MLC GIFT / LÌ XÌ (`POST /api/economy/gift-mlc`)
// =========================================================================

const DAILY_GIFT_CAP_MLC: i64 = 500;

#[derive(Deserialize)]
pub struct GiftMlcRequest {
    pub recipient_id: String,
    pub amount: i64,
    #[serde(default, alias = "note")]
    pub message: String,
    #[serde(default)]
    pub channel_id: Option<String>,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

/// `POST /api/economy/gift-mlc` (and alias `/api/economy/gift`) — Peer Lì xì with anti-self-gift & 500 MLC/day cap.
pub async fn gift_mlc(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<GiftMlcRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let recipient_id = req.recipient_id.trim();
    if recipient_id.is_empty() || recipient_id == auth.user.id {
        return Err(AppError::validation(
            "INVALID_RECIPIENT",
            "Không thể tự tặng Lì xì MLC cho chính mình.",
        ));
    }
    if !(10..=DAILY_GIFT_CAP_MLC).contains(&req.amount) {
        return Err(AppError::validation(
            "INVALID_GIFT_AMOUNT",
            format!("Số MLC tặng mỗi lần phải từ 10 đến {DAILY_GIFT_CAP_MLC} MLC."),
        ));
    }

    let db = state.db.get().await?;
    let recipient = db
        .collection::<User>("users")
        .find_one(doc! { "id": recipient_id, "is_active": true })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người nhận."))?;

    let sender_wallet = get_or_init_wallet(&db, &auth.user.id).await?;
    let today = today_utc7();
    let sent_today = if sender_wallet.daily_gift_sent_date == today {
        sender_wallet.daily_gift_sent_mlc
    } else {
        0
    };
    if sent_today + req.amount > DAILY_GIFT_CAP_MLC {
        return Err(AppError::validation(
            "DAILY_GIFT_CAP_REACHED",
            format!(
                "Bạn đã chạm giới hạn tặng tối đa {DAILY_GIFT_CAP_MLC} MLC/ngày (đã tặng {sent_today} MLC hôm nay)."
            ),
        ));
    }

    let note: String = req.message.trim().chars().take(160).collect();
    let base_key = req
        .idempotency_key
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| Uuid::new_v4().to_string());

    // 1. Atomic debit from sender
    let debit = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("gift_out:{base_key}"),
            kind: "gift_mlc_sent".to_string(),
            delta_mlc: -req.amount,
            metadata: json!({
                "recipient_id": recipient.id,
                "recipient_name": recipient.full_name,
                "message": note,
            }),
            ..Default::default()
        },
    )
    .await?;

    // 2. Atomic credit to recipient
    let credit = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: recipient.id.clone(),
            idempotency_key: format!("gift_in:{base_key}"),
            kind: "gift_mlc_received".to_string(),
            delta_mlc: req.amount,
            metadata: json!({
                "sender_id": auth.user.id,
                "sender_name": auth.user.full_name,
                "message": note,
            }),
            ..Default::default()
        },
    )
    .await?;

    let _ = db
        .collection::<UserWalletDoc>("user_wallets")
        .update_one(
            doc! { "user_id": &auth.user.id },
            doc! {
                "$set": {
                    "daily_gift_sent_date": &today,
                    "daily_gift_sent_mlc": sent_today + req.amount,
                }
            },
        )
        .await;

    state.realtime.push_user(
        &recipient.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&credit.wallet, "gift_mlc_received", &[]),
        ),
    );

    if let Some(cid) = req
        .channel_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let _ = crate::routes::chat::post_lucky_mlc_announcement(
            &state,
            &db,
            &auth.user,
            cid,
            &recipient.id,
            &recipient.full_name,
            req.amount,
            &note,
        )
        .await;
    }

    Ok(Json(json!({
        "ok": true,
        "amount": req.amount,
        "recipient_id": recipient.id,
        "recipient_name": recipient.full_name,
        "message": format!("Đã gửi lì xì {} MLC tới {}!", req.amount, recipient.full_name),
        "wallet": debit.wallet,
    })))
}

// =========================================================================
// 4. STUDY PET & AUDIO PREFERENCES PERSISTENCE
// =========================================================================

const PET_FEED_COST_MLC: i64 = 20;
const PET_FEED_XP_GAIN: u64 = 40;

fn pet_stage_from_xp(xp: u64) -> u8 {
    match xp {
        0..=99 => 1,
        100..=349 => 2,
        350..=799 => 3,
        _ => 4,
    }
}

#[derive(Deserialize)]
pub struct UpdatePetRequest {
    pub pet_id: String,
    #[serde(default)]
    pub custom_name: Option<String>,
}

/// `PUT /api/economy/pet` — Equips an owned/free Study Pet and optionally renames it.
pub async fn update_pet(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdatePetRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let pet_id = req.pet_id.trim();
    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;

    if !catalog_registry::is_item_owned(&wallet.owned_items, pet_id) {
        return Err(AppError::item_not_owned(
            pet_id.to_string(),
            format!("Bạn chưa sở hữu thú cưng '{pet_id}'."),
        ));
    }

    let mut pet = wallet.pet_state.unwrap_or_default();
    pet.pet_id = pet_id.to_string();
    if let Some(name) = req.custom_name {
        pet.custom_name = name.trim().chars().take(40).collect();
    }
    pet.stage = pet_stage_from_xp(pet.xp);
    if pet.mood.is_empty() {
        pet.mood = "happy".to_string();
    }

    let bson_pet = to_bson(&pet).map_err(|_| AppError::internal("Không thể mã hóa thú cưng."))?;
    let updated = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one_and_update(
            doc! { "user_id": &auth.user.id },
            doc! {
                "$set": {
                    "equipped.pet_id": pet_id,
                    "pet_state": bson_pet,
                    "updated_at": now_iso(),
                    "updated_at_ms": chrono::Utc::now().timestamp_millis(),
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ví."))?;

    Ok(Json(json!({
        "ok": true,
        "pet_state": pet,
        "wallet": updated,
    })))
}

#[derive(Deserialize, Default)]
pub struct FeedPetRequest {
    #[serde(default)]
    pub pet_id: Option<String>,
}

/// `POST /api/economy/pet/feed` — Deducts 20 MLC atomically and adds +40 XP to Study Pet.
pub async fn feed_pet(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<FeedPetRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;

    let active_pet_id = req
        .pet_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or(if !wallet.equipped.pet_id.is_empty() {
            Some(wallet.equipped.pet_id.as_str())
        } else {
            None
        })
        .unwrap_or("pet_cu_tri_thuc")
        .to_string();

    if !catalog_registry::is_item_owned(&wallet.owned_items, &active_pet_id) {
        return Err(AppError::item_not_owned(
            active_pet_id,
            "Bạn chưa sở hữu thú cưng này.",
        ));
    }

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("pet_feed:{}:{}", auth.user.id, Uuid::new_v4()),
            kind: "pet_feed".to_string(),
            delta_mlc: -PET_FEED_COST_MLC,
            delta_exp: 15,
            metadata: json!({ "pet_id": active_pet_id }),
            ..Default::default()
        },
    )
    .await?;

    let mut pet = outcome.wallet.pet_state.clone().unwrap_or_default();
    pet.pet_id = active_pet_id;
    pet.xp = pet.xp.saturating_add(PET_FEED_XP_GAIN);
    pet.stage = pet_stage_from_xp(pet.xp);
    pet.last_fed_ms = chrono::Utc::now().timestamp_millis();
    pet.mood = "celebrating".to_string();

    let bson_pet = to_bson(&pet).map_err(|_| AppError::internal("Không thể mã hóa thú cưng."))?;
    let updated = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one_and_update(
            doc! { "user_id": &auth.user.id },
            doc! {
                "$set": {
                    "pet_state": bson_pet,
                    "updated_at": now_iso(),
                    "updated_at_ms": chrono::Utc::now().timestamp_millis(),
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?
        .unwrap_or(outcome.wallet);

    Ok(Json(json!({
        "ok": true,
        "xp": pet.xp,
        "stage": pet.stage,
        "pet_state": pet,
        "wallet": updated,
    })))
}

/// `PUT /api/economy/audio-prefs` — Saves 3-channel volumes, active BGM pack, and validated personal playlists.
pub async fn save_audio_prefs(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<AudioPrefsDoc>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, &auth.user.id).await?;

    let active_bgm = req.active_bgm_pack.trim().to_string();
    if !active_bgm.is_empty() && !catalog_registry::is_item_owned(&wallet.owned_items, &active_bgm)
    {
        return Err(AppError::item_not_owned(
            active_bgm,
            "Bạn chưa sở hữu gói nhạc nền này.",
        ));
    }

    let max_allowed = (3 + wallet.extra_playlist_slots).min(24) as usize;
    let clean_playlists: Vec<AudioPlaylistPref> = req
        .playlists
        .into_iter()
        .take(max_allowed)
        .map(|pl| AudioPlaylistPref {
            id: pl.id.trim().chars().take(64).collect(),
            name: pl.name.trim().chars().take(80).collect(),
            tracks: pl
                .tracks
                .into_iter()
                .take(40)
                .filter_map(|tr| {
                    let url = tr.url.trim().to_string();
                    if url.is_empty()
                        || url.len() > 1024
                        || (!url.starts_with("https://") && !url.starts_with("http://"))
                    {
                        return None;
                    }
                    Some(AudioTrackPref {
                        id: tr.id.trim().chars().take(64).collect(),
                        title: tr.title.trim().chars().take(120).collect(),
                        artist: tr.artist.trim().chars().take(80).collect(),
                        url,
                        source_kind: tr.source_kind.trim().chars().take(24).collect(),
                    })
                })
                .collect(),
        })
        .collect();

    let clean = AudioPrefsDoc {
        bgm_volume: req.bgm_volume.clamp(0.0, 1.0),
        sfx_volume: req.sfx_volume.clamp(0.0, 1.0),
        voice_volume: req.voice_volume.clamp(0.0, 1.0),
        bgm_muted: req.bgm_muted,
        sfx_muted: req.sfx_muted,
        voice_muted: req.voice_muted,
        active_bgm_pack: active_bgm,
        max_playlists: max_allowed as u32,
        playlists: clean_playlists,
    };

    let bson_prefs =
        to_bson(&clean).map_err(|_| AppError::internal("Không thể mã hóa cấu hình âm thanh."))?;
    db.collection::<UserWalletDoc>("user_wallets")
        .update_one(
            doc! { "user_id": &auth.user.id },
            doc! {
                "$set": {
                    "audio_prefs": bson_prefs,
                    "updated_at": now_iso(),
                    "updated_at_ms": chrono::Utc::now().timestamp_millis(),
                }
            },
        )
        .await?;

    Ok(Json(json!({ "ok": true, "audio_prefs": clean })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mystery_box_pity_guarantees_tier_rarity_and_resets_counter() {
        let epic_tier = lookup_mystery_tier("epic").unwrap();
        // Below pity threshold with high roll -> rare, pity increments 0 -> 1
        let (r1, p1) = resolve_mystery_rarity(&epic_tier, 0, 80);
        assert_eq!(r1, "rare");
        assert_eq!(p1, 1);

        // At pity threshold (7 + 1 == 8) -> MUST guarantee legendary and reset pity to 0!
        let (r_pity, p_reset) = resolve_mystery_rarity(&epic_tier, 7, 99);
        assert_eq!(r_pity, "legendary");
        assert_eq!(p_reset, 0);

        // Mythic box pity at 5
        let mythic_tier = lookup_mystery_tier("mythic").unwrap();
        let (rm, pm) = resolve_mystery_rarity(&mythic_tier, 4, 99);
        assert_eq!(rm, "mythic");
        assert_eq!(pm, 0);
    }
}
