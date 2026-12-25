//! Admin Panel v2: Giftcode Engine (single + batch), User Resource Adjustment (ACID MLC/items/role/mute/lock),
//! Admin Mail & Global Broadcast Composer, and persistent MongoDB `admin_audit_logs`.

use crate::auth::{generate_share_code_8_12, AuthUser};
use crate::economy_tx::{
    build_wallet_ws_patch, capture_profile_snapshot, run_mlc_transaction, MlcTxSpec,
};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, Classroom, Role, User};
use crate::models_v3::{
    AdminAuditLogDoc, GiftcodeDoc, GiftcodeRedemptionDoc, MailDoc, RewardBundle, UserWalletDoc,
};
use crate::realtime::RealtimeEvent;
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, Document};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashSet;
use uuid::Uuid;

// =========================================================================
// PERSISTENT AUDIT LOG HELPER
// =========================================================================

pub async fn record_admin_audit(
    db: &mongodb::Database,
    actor: &User,
    action: &str,
    target_type: &str,
    target_id: Option<String>,
    reason: &str,
    details: serde_json::Value,
) {
    record_admin_audit_diff(db, actor, action, target_type, target_id, reason, None, None, details).await;
}

#[allow(clippy::too_many_arguments)]
pub async fn record_admin_audit_diff(
    db: &mongodb::Database,
    actor: &User,
    action: &str,
    target_type: &str,
    target_id: Option<String>,
    reason: &str,
    before: Option<serde_json::Value>,
    after: Option<serde_json::Value>,
    details: serde_json::Value,
) {
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let doc_item = AdminAuditLogDoc {
        id: Uuid::new_v4().to_string(),
        actor_id: actor.id.clone(),
        actor_name: actor.full_name.clone(),
        action: action.to_string(),
        target_type: target_type.to_string(),
        target_id,
        reason: reason.trim().chars().take(300).collect(),
        before,
        after,
        details,
        created_at: now,
        created_at_ms: now_ms,
    };
    let db_bg = db.clone();
    tokio::spawn(async move {
        let _ = db_bg
            .collection::<AdminAuditLogDoc>("admin_audit_logs")
            .insert_one(doc_item)
            .await;
    });
}

pub fn normalize_giftcode(raw: &str) -> AppResult<String> {
    let cleaned: String = raw
        .trim()
        .to_ascii_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if cleaned.len() < 3 || cleaned.len() > 32 {
        return Err(AppError::validation(
            "INVALID_GIFTCODE",
            "Mã Giftcode phải dài từ 3 đến 32 ký tự chữ/số.",
        ));
    }
    Ok(cleaned)
}

pub fn sanitize_reward_bundle(mut bundle: RewardBundle) -> AppResult<RewardBundle> {
    if bundle.mlc < 0 || bundle.mlc > 1_000_000 {
        return Err(AppError::validation(
            "INVALID_REWARD_MLC",
            "Số MLC thưởng phải từ 0 đến 1.000.000.",
        ));
    }
    if bundle.mlg < 0 || bundle.mlg > 10_000 {
        return Err(AppError::validation(
            "INVALID_REWARD_MLG",
            "Số Ngọc Tri Thức (MLG) thưởng phải từ 0 đến 10.000.",
        ));
    }
    if bundle.exp > 1_000_000 {
        return Err(AppError::validation(
            "INVALID_REWARD_EXP",
            "Số EXP thưởng tối đa là 1.000.000.",
        ));
    }
    if bundle.ai_boost > 500 {
        return Err(AppError::validation(
            "INVALID_REWARD_AI_BOOST",
            "Số lượt AI Boost tối đa là 500.",
        ));
    }
    let mut clean_items = Vec::new();
    let mut seen = HashSet::new();
    for raw in bundle.items.into_iter().take(20) {
        let t = raw.trim().to_string();
        if !t.is_empty() && t.len() <= 128 && seen.insert(t.clone()) {
            clean_items.push(t);
        }
    }
    bundle.items = clean_items;
    bundle.title = bundle
        .title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() <= 128);
    Ok(bundle)
}

// =========================================================================
// 1. ADMIN GIFTCODE ENGINE (SINGLE + BATCH GENERATOR)
// =========================================================================

#[derive(Deserialize)]
pub struct CreateGiftcodeRequest {
    #[serde(default)]
    pub code: Option<String>,
    #[serde(default)]
    pub prefix: Option<String>,
    #[serde(default)]
    pub batch_count: Option<usize>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub rewards: RewardBundle,
    #[serde(default)]
    pub max_uses: Option<u32>,
    #[serde(default)]
    pub max_per_user: Option<u32>,
    #[serde(default)]
    pub starts_at_ms: Option<i64>,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
    #[serde(default)]
    pub is_active: Option<bool>,
}

#[derive(Deserialize)]
pub struct UpdateGiftcodeRequest {
    pub description: Option<String>,
    pub rewards: Option<RewardBundle>,
    pub max_uses: Option<u32>,
    pub max_per_user: Option<u32>,
    pub starts_at_ms: Option<i64>,
    pub expires_at_ms: Option<i64>,
    pub is_active: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct GiftcodeListQuery {
    pub search: Option<String>,
    pub is_active: Option<bool>,
    pub page: Option<u64>,
    pub limit: Option<u64>,
}

/// `GET /api/admin/giftcodes`
pub async fn list_giftcodes(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<GiftcodeListQuery>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<GiftcodeDoc>("giftcodes");

    let mut filter = doc! {};
    if let Some(active) = q.is_active {
        filter.insert("is_active", active);
    }
    if let Some(s) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let esc = regex::escape(s);
        filter.insert(
            "$or",
            vec![
                doc! { "code": { "$regex": &esc, "$options": "i" } },
                doc! { "description": { "$regex": &esc, "$options": "i" } },
            ],
        );
    }

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(50).clamp(1, 200);
    let skip = (page - 1) * limit;

    let total = col.count_documents(filter.clone()).await.unwrap_or(0);
    let items = col
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    Ok(Json(json!({
        "items": items,
        "giftcodes": items,
        "total": total,
        "page": page,
        "limit": limit,
    })))
}

/// `POST /api/admin/giftcodes` — Creates a single custom giftcode OR a batch (`batch_count` 2..=100).
/// Anti-inflation role ceiling: Admin <= 2,000 MLC / 50 MLG; Super Admin <= 50,000 MLC / 500 MLG.
pub async fn create_giftcodes(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateGiftcodeRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let rewards = sanitize_reward_bundle(req.rewards)?;
    if !rewards.has_any() {
        return Err(AppError::validation(
            "EMPTY_REWARDS",
            "Giftcode phải có ít nhất một phần thưởng (MLC, MLG, vật phẩm, danh hiệu, EXP hoặc AI Boost).",
        ));
    }
    let (max_mlc_allowed, max_mlg_allowed) = if auth.user.role.is_super_admin() {
        (50_000_i64, 500_i64)
    } else {
        (2_000_i64, 50_i64)
    };
    if rewards.mlc > max_mlc_allowed {
        return Err(AppError::validation(
            "GIFTCODE_MLC_CEILING_EXCEEDED",
            format!(
                "Trần chống lạm phát: cấp quản trị hiện tại chỉ được tạo Giftcode tối đa {} MLC/mã.",
                max_mlc_allowed
            ),
        ));
    }
    if rewards.mlg > max_mlg_allowed {
        return Err(AppError::validation(
            "GIFTCODE_MLG_CEILING_EXCEEDED",
            format!(
                "Trần chống lạm phát: cấp quản trị hiện tại chỉ được tạo Giftcode tối đa {} MLG/mã.",
                max_mlg_allowed
            ),
        ));
    }
    let max_uses = req.max_uses.unwrap_or(100).clamp(1, 1_000_000);
    let max_per_user = req.max_per_user.unwrap_or(1).clamp(1, 50);
    let is_active = req.is_active.unwrap_or(true);
    let description: String = req.description.trim().chars().take(240).collect();
    let batch_count = req.batch_count.unwrap_or(1).clamp(1, 100);

    let db = state.db.get().await?;
    let col = db.collection::<GiftcodeDoc>("giftcodes");
    let now = now_iso();

    let mut created = Vec::with_capacity(batch_count);
    if batch_count == 1 && req.code.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
        let code = normalize_giftcode(req.code.as_deref().unwrap_or_default())?;
        let item = GiftcodeDoc {
            id: Uuid::new_v4().to_string(),
            code: code.clone(),
            description,
            rewards: rewards.clone(),
            max_uses,
            max_per_user,
            used_count: 0,
            starts_at_ms: req.starts_at_ms,
            expires_at_ms: req.expires_at_ms,
            is_active,
            created_by: auth.user.id.clone(),
            created_at: now.clone(),
            updated_at: now,
        };
        col.insert_one(&item).await.map_err(|e| {
            if e.to_string().contains("E11000") {
                AppError::conflict(format!("Mã Giftcode '{code}' đã tồn tại."))
            } else {
                AppError::from(e)
            }
        })?;
        created.push(item);
    } else {
        let raw_prefix = req
            .prefix
            .as_deref()
            .or(req.code.as_deref())
            .unwrap_or("ML")
            .trim()
            .to_ascii_uppercase();
        let clean_prefix: String = raw_prefix
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(12)
            .collect();
        let prefix = if clean_prefix.is_empty() {
            "ML".to_string()
        } else {
            clean_prefix
        };

        let mut seen_codes = HashSet::new();
        for _ in 0..batch_count {
            let mut inserted = None;
            for _attempt in 0..8 {
                let code = format!("{prefix}-{}", generate_share_code_8_12(8));
                if !seen_codes.insert(code.clone()) {
                    continue;
                }
                let item = GiftcodeDoc {
                    id: Uuid::new_v4().to_string(),
                    code: code.clone(),
                    description: description.clone(),
                    rewards: rewards.clone(),
                    max_uses,
                    max_per_user,
                    used_count: 0,
                    starts_at_ms: req.starts_at_ms,
                    expires_at_ms: req.expires_at_ms,
                    is_active,
                    created_by: auth.user.id.clone(),
                    created_at: now.clone(),
                    updated_at: now.clone(),
                };
                match col.insert_one(&item).await {
                    Ok(_) => {
                        inserted = Some(item);
                        break;
                    }
                    Err(e) if e.to_string().contains("E11000") => continue,
                    Err(e) => return Err(AppError::from(e)),
                }
            }
            if let Some(item) = inserted {
                created.push(item);
            }
        }
    }

    let codes: Vec<String> = created.iter().map(|c| c.code.clone()).collect();
    record_admin_audit(
        &db,
        &auth.user,
        "GIFTCODE_CREATE",
        "giftcode",
        created.first().map(|c| c.id.clone()),
        &format!("Tạo {} mã Giftcode", created.len()),
        json!({ "count": created.len(), "codes": codes, "rewards": rewards }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "created_count": created.len(),
        "giftcode": created.first(),
        "items": created,
    })))
}

/// `PATCH /api/admin/giftcodes/{id}`
pub async fn update_giftcode(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateGiftcodeRequest>,
) -> AppResult<Json<GiftcodeDoc>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<GiftcodeDoc>("giftcodes");
    let key = id.trim();
    let existing = col
        .find_one(doc! {
            "$or": [
                { "id": key },
                { "code": key.to_ascii_uppercase() },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mã Giftcode."))?;

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(desc) = req.description {
        set_doc.insert("description", desc.trim().chars().take(240).collect::<String>());
    }
    if let Some(rewards) = req.rewards {
        let clean = sanitize_reward_bundle(rewards)?;
        if let Ok(b) = mongodb::bson::to_bson(&clean) {
            set_doc.insert("rewards", b);
        }
    }
    if let Some(mu) = req.max_uses {
        set_doc.insert("max_uses", mu.clamp(1, 1_000_000) as i64);
    }
    if let Some(mpu) = req.max_per_user {
        set_doc.insert("max_per_user", mpu.clamp(1, 50) as i64);
    }
    if let Some(s) = req.starts_at_ms {
        set_doc.insert("starts_at_ms", s);
    }
    if let Some(e) = req.expires_at_ms {
        set_doc.insert("expires_at_ms", e);
    }
    if let Some(active) = req.is_active {
        set_doc.insert("is_active", active);
    }

    col.update_one(doc! { "id": &existing.id }, doc! { "$set": set_doc })
        .await?;
    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mã Giftcode."))?;

    record_admin_audit(
        &db,
        &auth.user,
        "GIFTCODE_UPDATE",
        "giftcode",
        Some(updated.id.clone()),
        &format!("Cập nhật Giftcode {}", updated.code),
        json!({ "code": updated.code, "is_active": updated.is_active }),
    )
    .await;

    Ok(Json(updated))
}

/// `DELETE /api/admin/giftcodes/{id}`
pub async fn delete_giftcode(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<GiftcodeDoc>("giftcodes");
    let key = id.trim();
    let existing = col
        .find_one(doc! {
            "$or": [
                { "id": key },
                { "code": key.to_ascii_uppercase() },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mã Giftcode."))?;
    col.delete_one(doc! { "id": &existing.id }).await?;

    record_admin_audit(
        &db,
        &auth.user,
        "GIFTCODE_DELETE",
        "giftcode",
        Some(existing.id.clone()),
        &format!("Xóa Giftcode {}", existing.code),
        json!({ "code": existing.code }),
    )
    .await;

    Ok(Json(json!({ "ok": true })))
}

/// `GET /api/admin/giftcodes/{id}/redemptions` (accepts either giftcode `id` or `code`)
pub async fn list_giftcode_redemptions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let key = id.trim();
    let raw_items = db
        .collection::<GiftcodeRedemptionDoc>("giftcode_redemptions")
        .find(doc! {
            "$or": [
                { "giftcode_id": key },
                { "code": key.to_ascii_uppercase() },
            ]
        })
        .sort(doc! { "redeemed_at_ms": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let uids: Vec<String> = raw_items.iter().map(|r| r.user_id.clone()).collect();
    let user_map: std::collections::HashMap<String, User> = if uids.is_empty() {
        std::collections::HashMap::new()
    } else {
        db.collection::<User>("users")
            .find(doc! { "id": { "$in": &uids } })
            .await?
            .try_collect::<Vec<_>>()
            .await?
            .into_iter()
            .map(|u| (u.id.clone(), u))
            .collect()
    };

    let items: Vec<serde_json::Value> = raw_items
        .into_iter()
        .map(|r| {
            let u = user_map.get(&r.user_id);
            json!({
                "id": r.id,
                "giftcode_id": r.giftcode_id,
                "code": r.code,
                "user_id": r.user_id,
                "user_name": r.user_name,
                "full_name": u.map(|x| x.full_name.as_str()).unwrap_or(&r.user_name),
                "username": u.map(|x| x.username.as_str()),
                "email": u.map(|x| x.email.as_str()),
                "rewards": r.rewards,
                "redeemed_at": r.redeemed_at,
                "redeemed_at_ms": r.redeemed_at_ms,
            })
        })
        .collect();

    Ok(Json(json!({
        "items": items,
        "total": items.len(),
    })))
}

// =========================================================================
// 2. ADMIN USER RESOURCE MANAGEMENT (MLC, ITEMS, ROLE, LOCK, MUTE)
// =========================================================================

#[derive(Deserialize)]
pub struct AdminUserResourcesRequest {
    #[serde(default)]
    pub mlc_mode: Option<String>, // "add" | "sub" | "set"
    #[serde(default)]
    pub mlc_amount: Option<i64>,
    #[serde(default)]
    pub mlg_mode: Option<String>, // "add" | "sub" | "set"
    #[serde(default)]
    pub mlg_amount: Option<i64>,
    #[serde(default)]
    pub grant_items: Vec<String>,
    #[serde(default)]
    pub revoke_items: Vec<String>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub locked: Option<bool>,
    #[serde(default)]
    pub muted_until_ms: Option<i64>,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/admin/users/{id}/resources`
pub async fn adjust_user_resources(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(target_id): Path<String>,
    Json(req): Json<AdminUserResourcesRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::validation(
            "REASON_REQUIRED",
            "Vui lòng nhập lý do điều chỉnh tài nguyên tài khoản để lưu nhật ký quản trị.",
        ));
    }

    let db = state.db.get().await?;
    let users_col = db.collection::<User>("users");
    let target = users_col
        .find_one(doc! { "id": target_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    // Save automatic backup Profile Snapshot before applying any admin mutation!
    let _ = capture_profile_snapshot(&db, &target.id, "admin_adjust", Some(auth.user.id.clone())).await;

    let before_state = json!({
        "role": target.role.as_str(),
        "is_active": target.is_active,
        "muted_until_ms": target.muted_until_ms,
    });

    // 1. Apply user account flags (role, locked, muted_until_ms)
    let mut user_set = doc! {};
    let mut bump_token_version = false;

    if let Some(ref role_raw) = req.role {
        let role = Role::from_str_flex(role_raw)
            .ok_or_else(|| AppError::bad_request("Vai trò không hợp lệ."))?;
        if role.is_super_admin() && !auth.user.role.is_super_admin() {
            return Err(AppError::forbidden(
                "SUPER_ADMIN_REQUIRED",
                "Chỉ Quản trị viên cấp cao mới có quyền gán vai trò Quản trị cấp cao.",
            ));
        }
        if target.id == auth.user.id && !role.is_admin() {
            return Err(AppError::bad_request(
                "Không thể tự hạ quyền tài khoản Quản trị đang đăng nhập.",
            ));
        }
        user_set.insert("role", role.as_str());
    }
    if let Some(locked) = req.locked {
        if target.id == auth.user.id && locked {
            return Err(AppError::bad_request(
                "Không thể tự khóa tài khoản Admin đang đăng nhập.",
            ));
        }
        user_set.insert("is_active", !locked);
        if locked {
            bump_token_version = true;
        }
    }
    if let Some(muted_ms) = req.muted_until_ms {
        if muted_ms <= 0 {
            user_set.insert("muted_until_ms", mongodb::bson::Bson::Null);
        } else {
            user_set.insert("muted_until_ms", muted_ms);
        }
    }

    if !user_set.is_empty() {
        user_set.insert("updated_at", now_iso());
        let mut update = doc! { "$set": user_set };
        if bump_token_version {
            update.insert("$inc", doc! { "token_version": 1_i32 });
        }
        users_col
            .update_one(doc! { "id": &target.id }, update)
            .await?;
        state.cache.invalidate_user(&target.id).await;
    }

    // 2. Apply ACID wallet MLC / MLG / item grants / revocations if requested
    let has_wallet_change = req.mlc_mode.is_some()
        || req.mlg_mode.is_some()
        || !req.grant_items.is_empty()
        || !req.revoke_items.is_empty();

    let updated_wallet: Option<UserWalletDoc> = if has_wallet_change {
        let mut spec = MlcTxSpec {
            user_id: target.id.clone(),
            idempotency_key: format!("admin_res:{}:{}", target.id, Uuid::new_v4()),
            kind: "admin_adjustment".to_string(),
            flow_type: Some("admin".to_string()),
            grant_items: req.grant_items.clone(),
            revoke_items: req.revoke_items.clone(),
            metadata: json!({
                "actor_id": auth.user.id,
                "actor_name": auth.user.full_name,
                "reason": reason,
            }),
            ..Default::default()
        };

        if let Some(ref mode) = req.mlc_mode {
            let amt = req.mlc_amount.unwrap_or(0);
            if !(0..=10_000_000).contains(&amt) {
                return Err(AppError::validation(
                    "INVALID_AMOUNT",
                    "Số MLC điều chỉnh phải trong khoảng 0..10.000.000.",
                ));
            }
            match mode.trim().to_ascii_lowercase().as_str() {
                "add" => spec.delta_mlc = amt,
                "sub" | "subtract" => spec.delta_mlc = -amt,
                "set" => spec.set_exact_balance = Some(amt),
                _ => {
                    return Err(AppError::validation(
                        "INVALID_MLC_MODE",
                        "Chế độ điều chỉnh MLC phải là add, sub hoặc set.",
                    ));
                }
            }
        }

        if let Some(ref mode) = req.mlg_mode {
            let amt = req.mlg_amount.unwrap_or(0);
            if !(0..=100_000).contains(&amt) {
                return Err(AppError::validation(
                    "INVALID_AMOUNT",
                    "Số Ngọc Tri Thức (MLG) điều chỉnh phải trong khoảng 0..100.000.",
                ));
            }
            match mode.trim().to_ascii_lowercase().as_str() {
                "add" => spec.delta_mlg = amt,
                "sub" | "subtract" => spec.delta_mlg = -amt,
                "set" => spec.set_exact_mlg_balance = Some(amt),
                _ => {
                    return Err(AppError::validation(
                        "INVALID_MLG_MODE",
                        "Chế độ điều chỉnh MLG phải là add, sub hoặc set.",
                    ));
                }
            }
        }

        let outcome = run_mlc_transaction(&db, spec).await?;
        state.realtime.push_user(
            &target.id,
            RealtimeEvent::new(
                "wallet:updated",
                None,
                build_wallet_ws_patch(&outcome.wallet, "admin_adjustment", &req.grant_items),
            ),
        );
        Some(outcome.wallet)
    } else {
        None
    };

    let refreshed_user = users_col
        .find_one(doc! { "id": &target.id })
        .await?
        .map(crate::models::UserPublic::from);

    let after_state = json!({
        "role": refreshed_user.as_ref().map(|u| u.role.as_str()),
        "is_active": refreshed_user.as_ref().map(|u| u.is_active),
        "muted_until_ms": refreshed_user.as_ref().and_then(|u| u.muted_until_ms),
        "mlc_balance": updated_wallet.as_ref().map(|w| w.balance),
        "mlg_balance": updated_wallet.as_ref().map(|w| w.mlg_balance),
    });

    record_admin_audit_diff(
        &db,
        &auth.user,
        "USER_RESOURCES_ADJUST",
        "user",
        Some(target.id.clone()),
        reason,
        Some(before_state),
        Some(after_state),
        json!({
            "target_username": target.username,
            "mlc_mode": req.mlc_mode,
            "mlc_amount": req.mlc_amount,
            "mlg_mode": req.mlg_mode,
            "mlg_amount": req.mlg_amount,
            "grant_items": req.grant_items,
            "revoke_items": req.revoke_items,
            "role": req.role,
            "locked": req.locked,
            "muted_until_ms": req.muted_until_ms,
        }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "user": refreshed_user,
        "wallet": updated_wallet,
    })))
}

// =========================================================================
// 3. ADMIN MAIL & GLOBAL BROADCAST COMPOSER
// =========================================================================

#[derive(Deserialize)]
pub struct SendAdminMailRequest {
    /// "users" | "classroom" | "global"
    pub scope: String,
    #[serde(default)]
    pub target_user_ids: Vec<String>,
    #[serde(default)]
    pub classroom_id: Option<String>,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub rewards: RewardBundle,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
}

/// `POST /api/admin/mail/send`
pub async fn send_admin_mail(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SendAdminMailRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let scope = req.scope.trim().to_ascii_lowercase();
    if !matches!(scope.as_str(), "users" | "classroom" | "global") {
        return Err(AppError::validation(
            "INVALID_MAIL_SCOPE",
            "Phạm vi gửi thư phải là users, classroom hoặc global.",
        ));
    }

    let title = req.title.trim().to_string();
    let body = req.body.trim().to_string();
    if title.is_empty() || title.chars().count() > 160 {
        return Err(AppError::validation(
            "INVALID_TITLE",
            "Tiêu đề thư phải từ 1 đến 160 ký tự.",
        ));
    }
    if body.is_empty() || body.chars().count() > 4000 {
        return Err(AppError::validation(
            "INVALID_BODY",
            "Nội dung thư phải từ 1 đến 4000 ký tự.",
        ));
    }

    let rewards = sanitize_reward_bundle(req.rewards)?;
    let db = state.db.get().await?;

    let mut target_user_ids: Vec<String> = Vec::new();
    let mut classroom_id: Option<String> = None;

    match scope.as_str() {
        "users" => {
            let mut seen = HashSet::new();
            for uid in req.target_user_ids {
                let t = uid.trim().to_string();
                if !t.is_empty() && seen.insert(t.clone()) {
                    target_user_ids.push(t);
                }
            }
            if target_user_ids.is_empty() {
                return Err(AppError::validation(
                    "EMPTY_TARGETS",
                    "Vui lòng chọn ít nhất một người nhận thư.",
                ));
            }
        }
        "classroom" => {
            let cid = req
                .classroom_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::validation("MISSING_CLASSROOM_ID", "Vui lòng chọn lớp học nhận thư.")
                })?;
            let class_doc = db
                .collection::<Classroom>("classes")
                .find_one(doc! { "id": cid })
                .await?
                .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
            classroom_id = Some(class_doc.id.clone());
            let mut members = class_doc.student_ids;
            if !members.contains(&class_doc.teacher_id) {
                members.push(class_doc.teacher_id);
            }
            for co in class_doc.co_teacher_ids {
                if !members.contains(&co) {
                    members.push(co);
                }
            }
            target_user_ids = members;
        }
        _ => {}
    }

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let mail = MailDoc {
        id: Uuid::new_v4().to_string(),
        scope: scope.clone(),
        target_user_ids: target_user_ids.clone(),
        classroom_id: classroom_id.clone(),
        sender_id: auth.user.id.clone(),
        sender_name: auth.user.full_name.clone(),
        title: title.clone(),
        body,
        rewards: rewards.clone(),
        expires_at_ms: req.expires_at_ms,
        claim_count: 0,
        created_at: now,
        created_at_ms: now_ms,
    };

    db.collection::<MailDoc>("mails").insert_one(&mail).await?;

    // Invalidate cached active global mails & push real-time `mail:new` event!
    let ev = RealtimeEvent::new(
        "mail:new",
        None,
        json!({
            "mail_id": mail.id,
            "title": mail.title,
            "scope": mail.scope,
            "has_rewards": mail.rewards.has_any(),
        }),
    );
    if scope == "global" {
        state.cache.invalidate_global_mails().await;
        state.realtime.broadcast_global(ev);
    } else {
        state.realtime.push_users(&target_user_ids, ev);
    }

    record_admin_audit(
        &db,
        &auth.user,
        "MAIL_SEND",
        "mail",
        Some(mail.id.clone()),
        &format!("Gửi thư ({scope}): {title}"),
        json!({
            "scope": scope,
            "target_count": target_user_ids.len(),
            "classroom_id": classroom_id,
            "rewards": rewards,
        }),
    )
    .await;

    let sent_count = if scope == "global" {
        db.collection::<User>("users")
            .count_documents(doc! { "is_active": true })
            .await
            .unwrap_or(1)
    } else {
        target_user_ids.len() as u64
    };
    let mail_view = serialize_sent_mail_view(&mail);

    Ok(Json(json!({
        "ok": true,
        "sent_count": sent_count,
        "mail": mail_view,
        "id": mail.id,
        "scope": mail.scope,
        "title": mail.title,
        "body": mail.body,
        "rewards": mail.rewards,
        "created_at": mail.created_at,
    })))
}

fn serialize_sent_mail_view(m: &MailDoc) -> serde_json::Value {
    let target_summary = match m.scope.as_str() {
        "global" => "Toàn hệ thống".to_string(),
        "classroom" => "Lớp học".to_string(),
        _ => format!("{} người dùng", m.target_user_ids.len()),
    };
    json!({
        "id": m.id,
        "scope": m.scope,
        "target_user_ids": m.target_user_ids,
        "target_count": m.target_user_ids.len(),
        "target_summary": target_summary,
        "classroom_id": m.classroom_id,
        "sender_id": m.sender_id,
        "sender_name": m.sender_name,
        "created_by_name": m.sender_name,
        "title": m.title,
        "body": m.body,
        "rewards": m.rewards,
        "expires_at_ms": m.expires_at_ms,
        "claim_count": m.claim_count,
        "claimed_count": m.claim_count,
        "created_at": m.created_at,
        "created_at_ms": m.created_at_ms,
    })
}

/// `GET /api/admin/mail/sent`
pub async fn list_sent_mails(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let raw = db
        .collection::<MailDoc>("mails")
        .find(doc! {})
        .sort(doc! { "created_at_ms": -1 })
        .limit(100)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let items: Vec<serde_json::Value> = raw.iter().map(serialize_sent_mail_view).collect();
    Ok(Json(json!({
        "items": items,
        "mails": items,
        "total": items.len(),
    })))
}

// =========================================================================
// 4. ADMIN AUDIT LOGS VIEWER
// =========================================================================

#[derive(Deserialize, Default)]
pub struct AuditLogsQuery {
    pub page: Option<u64>,
    pub limit: Option<u64>,
    pub action: Option<String>,
    pub target_id: Option<String>,
}

/// `GET /api/admin/audit-logs?page=&limit=&action=`
pub async fn list_audit_logs(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<AuditLogsQuery>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<AdminAuditLogDoc>("admin_audit_logs");

    let mut filter: Document = doc! {};
    if let Some(act) = q.action.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let up = act.to_ascii_uppercase();
        if up == "USER_RESOURCES" || up == "USER_RESOURCES_ADJUST" {
            filter.insert(
                "action",
                doc! { "$in": ["USER_RESOURCES", "USER_RESOURCES_ADJUST"] },
            );
        } else {
            filter.insert("action", up);
        }
    }
    if let Some(tid) = q.target_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("target_id", tid);
    }

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(30).clamp(1, 100);
    let skip = (page - 1) * limit;

    let total = col.count_documents(filter.clone()).await.unwrap_or(0);
    let raw_items = col
        .find(filter)
        .sort(doc! { "created_at_ms": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let items: Vec<serde_json::Value> = raw_items
        .into_iter()
        .map(|entry| {
            json!({
                "id": entry.id,
                "actor_id": entry.actor_id,
                "actor_name": entry.actor_name,
                "action": entry.action,
                "target_type": entry.target_type,
                "target_id": entry.target_id,
                "target_label": entry.target_id,
                "reason": entry.reason,
                "before": entry.before,
                "after": entry.after,
                "details": entry.details,
                "metadata": entry.details,
                "created_at": entry.created_at,
                "created_at_ms": entry.created_at_ms,
            })
        })
        .collect();

    Ok(Json(json!({
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_validates_giftcode_and_rewards() {
        assert_eq!(normalize_giftcode("  meta-2026! ").unwrap(), "META-2026");
        assert!(normalize_giftcode("ab").is_err());

        let clean = sanitize_reward_bundle(RewardBundle {
            mlc: 500,
            mlg: 5,
            items: vec![
                " title_hoc_gia_tre ".into(),
                "title_hoc_gia_tre".into(),
                "".into(),
            ],
            exp: 200,
            ai_boost: 5,
            title: Some("  title_hiep_si_neon  ".into()),
        })
        .unwrap();
        assert_eq!(clean.items, vec!["title_hoc_gia_tre"]);
        assert_eq!(
            clean.all_grant_items(),
            vec!["title_hoc_gia_tre", "title_hiep_si_neon"]
        );

        assert!(sanitize_reward_bundle(RewardBundle {
            mlc: -10,
            ..Default::default()
        })
        .is_err());
    }
}
