//! User Inbox Center (personal + classroom + scalable 1-doc global broadcast mails)
//! and Anti-Brute-Force ACID Giftcode Redemption (`POST /api/giftcodes/redeem`).

use crate::auth::AuthUser;
use crate::economy_tx::{build_wallet_ws_patch, run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::models::now_iso;
use crate::models_v3::{
    GiftcodeDoc, GiftcodeRedemptionDoc, MailDoc, RewardBundle, UserMailClaimDoc,
};
use crate::realtime::RealtimeEvent;
use crate::routes::admin_v2::normalize_giftcode;
use crate::routes::economy::get_or_init_wallet;
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use dashmap::DashMap;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use mongodb::options::ReturnDocument;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use uuid::Uuid;

// Sliding-window giftcode anti-brute-force limiter: max 6 attempts / 60s per user
static GIFTCODE_ATTEMPTS: OnceLock<DashMap<String, Vec<Instant>>> = OnceLock::new();

fn giftcode_limiter() -> &'static DashMap<String, Vec<Instant>> {
    GIFTCODE_ATTEMPTS.get_or_init(DashMap::new)
}

pub fn check_giftcode_rate_limit(user_id: &str) -> AppResult<()> {
    let now = Instant::now();
    let window = Duration::from_secs(60);
    let map = giftcode_limiter();
    if map.len() > 4096 {
        map.clear();
    }
    let mut entry = map.entry(user_id.to_string()).or_default();
    entry.retain(|t| now.duration_since(*t) < window);
    if entry.len() >= 6 {
        return Err(AppError::rate_limited(
            "Bạn nhập mã quà tặng quá nhanh. Vui lòng chờ 1 phút rồi thử lại.",
        ));
    }
    entry.push(now);
    Ok(())
}

// =========================================================================
// 1. USER INBOX CENTER
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct UserMailView {
    pub id: String,
    pub scope: String,
    pub sender_name: String,
    pub title: String,
    pub body: String,
    pub rewards: RewardBundle,
    pub has_rewards: bool,
    pub is_read: bool,
    pub is_claimed: bool,
    pub read_at: Option<String>,
    pub claimed_at: Option<String>,
    pub expires_at_ms: Option<i64>,
    pub created_at: String,
    pub created_at_ms: i64,
}

async fn load_active_global_mails_cached(
    state: &AppState,
    db: &mongodb::Database,
) -> AppResult<Vec<MailDoc>> {
    let key = "active_global".to_string();
    if let Some(cached) = state.cache.active_global_mails.get(&key).await {
        state.cache.record_hit();
        return Ok(cached);
    }
    state.cache.record_miss();

    let now_ms = chrono::Utc::now().timestamp_millis();
    let mails = db
        .collection::<MailDoc>("mails")
        .find(doc! {
            "scope": "global",
            "$or": [
                { "expires_at_ms": null },
                { "expires_at_ms": { "$gt": now_ms } }
            ]
        })
        .sort(doc! { "created_at_ms": -1 })
        .limit(50)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    state
        .cache
        .active_global_mails
        .insert(key, mails.clone())
        .await;
    Ok(mails)
}

async fn load_user_visible_mails(
    state: &AppState,
    db: &mongodb::Database,
    user_id: &str,
) -> AppResult<Vec<UserMailView>> {
    let now_ms = chrono::Utc::now().timestamp_millis();
    let mails_col = db.collection::<MailDoc>("mails");

    let (global_mails, direct_mails, claims) = tokio::try_join!(
        load_active_global_mails_cached(state, db),
        async {
            let cur = mails_col
                .find(doc! {
                    "scope": { "$in": ["users", "classroom"] },
                    "target_user_ids": user_id,
                    "$or": [
                        { "expires_at_ms": null },
                        { "expires_at_ms": { "$gt": now_ms } }
                    ]
                })
                .sort(doc! { "created_at_ms": -1 })
                .limit(100)
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<UserMailClaimDoc>("user_mail_claims")
                .find(doc! { "user_id": user_id })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        }
    )?;

    let claim_map: HashMap<String, UserMailClaimDoc> =
        claims.into_iter().map(|c| (c.mail_id.clone(), c)).collect();

    let mut combined: Vec<MailDoc> = Vec::with_capacity(global_mails.len() + direct_mails.len());
    combined.extend(global_mails);
    combined.extend(direct_mails);
    combined.sort_by_key(|a| std::cmp::Reverse(a.created_at_ms));

    let mut out = Vec::new();
    for m in combined {
        let claim = claim_map.get(&m.id);
        if claim.and_then(|c| c.deleted_at.as_ref()).is_some() {
            continue;
        }
        let read_at = claim.and_then(|c| c.read_at.clone());
        let claimed_at = claim.and_then(|c| c.claimed_at.clone());
        let has_rewards = m.rewards.has_any();
        out.push(UserMailView {
            id: m.id,
            scope: m.scope,
            sender_name: m.sender_name,
            title: m.title,
            body: m.body,
            rewards: m.rewards,
            has_rewards,
            is_read: read_at.is_some(),
            is_claimed: !has_rewards || claimed_at.is_some(),
            read_at,
            claimed_at,
            expires_at_ms: m.expires_at_ms,
            created_at: m.created_at,
            created_at_ms: m.created_at_ms,
        });
    }
    Ok(out)
}

async fn verify_mail_accessible(
    db: &mongodb::Database,
    mail_id: &str,
    user_id: &str,
) -> AppResult<MailDoc> {
    let mail = db
        .collection::<MailDoc>("mails")
        .find_one(doc! { "id": mail_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy thư trong hòm thư."))?;

    if mail.scope != "global" && !mail.target_user_ids.iter().any(|u| u == user_id) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền truy cập thư này.",
        ));
    }
    if let Some(exp) = mail.expires_at_ms {
        if chrono::Utc::now().timestamp_millis() > exp {
            return Err(AppError::validation(
                "MAIL_EXPIRED",
                "Thư quà tặng này đã hết hạn nhận.",
            ));
        }
    }
    Ok(mail)
}

/// `GET /api/inbox`
pub async fn list_inbox(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let items = load_user_visible_mails(&state, &db, &auth.user.id).await?;
    let unread_count = items.iter().filter(|m| !m.is_read).count();
    let unclaimed_count = items
        .iter()
        .filter(|m| m.has_rewards && !m.is_claimed)
        .count();
    Ok(Json(json!({
        "items": items,
        "unread_count": unread_count,
        "unclaimed_count": unclaimed_count,
    })))
}

/// `POST /api/inbox/{id}/read`
pub async fn mark_mail_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(mail_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let mail = verify_mail_accessible(&db, &mail_id, &auth.user.id).await?;
    let now = now_iso();
    let claims = db.collection::<UserMailClaimDoc>("user_mail_claims");
    claims
        .update_one(
            doc! { "user_id": &auth.user.id, "mail_id": &mail.id },
            doc! {
                "$set": { "read_at": &now, "updated_at": &now },
                "$setOnInsert": {
                    "id": Uuid::new_v4().to_string(),
                    "user_id": &auth.user.id,
                    "mail_id": &mail.id,
                    "claimed_at": mongodb::bson::Bson::Null,
                    "deleted_at": mongodb::bson::Bson::Null,
                }
            },
        )
        .upsert(true)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn claim_single_mail_inner(
    state: &AppState,
    db: &mongodb::Database,
    user_id: &str,
    mail: &MailDoc,
) -> AppResult<(bool, Option<crate::models_v3::UserWalletDoc>)> {
    if !mail.rewards.has_any() {
        return Ok((false, None));
    }
    let claims = db.collection::<UserMailClaimDoc>("user_mail_claims");
    let now = now_iso();

    // Ensure claim state doc exists, then atomically transition claimed_at: null -> now
    let _ = claims
        .update_one(
            doc! { "user_id": user_id, "mail_id": &mail.id },
            doc! {
                "$setOnInsert": {
                    "id": Uuid::new_v4().to_string(),
                    "user_id": user_id,
                    "mail_id": &mail.id,
                    "read_at": &now,
                    "claimed_at": mongodb::bson::Bson::Null,
                    "deleted_at": mongodb::bson::Bson::Null,
                    "updated_at": &now,
                }
            },
        )
        .upsert(true)
        .await;

    let locked = claims
        .find_one_and_update(
            doc! {
                "user_id": user_id,
                "mail_id": &mail.id,
                "claimed_at": null,
            },
            doc! {
                "$set": {
                    "read_at": &now,
                    "claimed_at": &now,
                    "updated_at": &now,
                }
            },
        )
        .return_document(ReturnDocument::After)
        .await?;

    if locked.is_none() {
        return Ok((false, None));
    }

    let grant_items = mail.rewards.all_grant_items();
    let outcome = run_mlc_transaction(
        db,
        MlcTxSpec {
            user_id: user_id.to_string(),
            idempotency_key: format!("mail_claim:{}:{}", user_id, mail.id),
            kind: "mail_reward".to_string(),
            delta_mlc: mail.rewards.mlc,
            delta_mlg: mail.rewards.mlg,
            delta_exp: mail.rewards.exp,
            delta_ai_credits: mail.rewards.ai_boost,
            grant_items: grant_items.clone(),
            metadata: json!({
                "mail_id": mail.id,
                "title": mail.title,
            }),
            ..Default::default()
        },
    )
    .await?;

    let _ = db
        .collection::<MailDoc>("mails")
        .update_one(
            doc! { "id": &mail.id },
            doc! { "$inc": { "claim_count": 1_i64 } },
        )
        .await;

    state.realtime.push_user(
        user_id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&outcome.wallet, "mail_reward", &grant_items),
        ),
    );

    Ok((true, Some(outcome.wallet)))
}

/// `POST /api/inbox/{id}/claim`
pub async fn claim_mail(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(mail_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let mail = verify_mail_accessible(&db, &mail_id, &auth.user.id).await?;
    let (claimed, wallet_opt) = claim_single_mail_inner(&state, &db, &auth.user.id, &mail).await?;
    if !claimed {
        return Err(AppError::conflict(
            "Quà tặng của thư này đã được nhận trước đó hoặc không có quà đính kèm.",
        ));
    }
    Ok(Json(json!({
        "ok": true,
        "claimed": true,
        "rewards": mail.rewards,
        "wallet": wallet_opt,
    })))
}

/// `POST /api/inbox/claim-all`
pub async fn claim_all_mails(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let visible = load_user_visible_mails(&state, &db, &auth.user.id).await?;
    let unclaimed_ids: Vec<String> = visible
        .into_iter()
        .filter(|m| m.has_rewards && !m.is_claimed)
        .map(|m| m.id)
        .collect();

    let mut claimed_count = 0usize;
    let mut total_mlc = 0i64;
    let mut total_items = Vec::new();
    let mut latest_wallet = None;

    if !unclaimed_ids.is_empty() {
        let mails = db
            .collection::<MailDoc>("mails")
            .find(doc! { "id": { "$in": &unclaimed_ids } })
            .await?
            .try_collect::<Vec<_>>()
            .await?;

        for mail in mails {
            if let Ok((true, w)) = claim_single_mail_inner(&state, &db, &auth.user.id, &mail).await
            {
                claimed_count += 1;
                total_mlc += mail.rewards.mlc;
                total_items.extend(mail.rewards.all_grant_items());
                if w.is_some() {
                    latest_wallet = w;
                }
            }
        }
    }

    let wallet = match latest_wallet {
        Some(w) => w,
        None => get_or_init_wallet(&db, &auth.user.id).await?,
    };

    Ok(Json(json!({
        "ok": true,
        "claimed_count": claimed_count,
        "total_mlc": total_mlc,
        "items_awarded": total_items,
        "rewards": {
            "mlc": total_mlc,
            "items": total_items,
        },
        "wallet": wallet,
    })))
}

/// `DELETE /api/inbox/{id}` — Deletes mail from user's inbox ONLY if no unclaimed gifts remain.
pub async fn delete_mail(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(mail_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let mail = db
        .collection::<MailDoc>("mails")
        .find_one(doc! { "id": mail_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy thư."))?;

    if mail.scope != "global" && !mail.target_user_ids.iter().any(|u| u == &auth.user.id) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không có quyền xóa thư này."));
    }

    let claims = db.collection::<UserMailClaimDoc>("user_mail_claims");
    let existing = claims
        .find_one(doc! { "user_id": &auth.user.id, "mail_id": &mail.id })
        .await?;

    if mail.rewards.has_any() && existing.as_ref().and_then(|c| c.claimed_at.as_ref()).is_none() {
        return Err(AppError::validation(
            "UNCLAIMED_REWARDS",
            "Vui lòng nhận quà đính kèm trước khi xóa thư này.",
        ));
    }

    let now = now_iso();
    claims
        .update_one(
            doc! { "user_id": &auth.user.id, "mail_id": &mail.id },
            doc! {
                "$set": {
                    "read_at": existing
                        .and_then(|c| c.read_at)
                        .unwrap_or_else(|| now.clone()),
                    "deleted_at": &now,
                    "updated_at": &now,
                },
                "$setOnInsert": {
                    "id": Uuid::new_v4().to_string(),
                    "user_id": &auth.user.id,
                    "mail_id": &mail.id,
                    "claimed_at": mongodb::bson::Bson::Null,
                }
            },
        )
        .upsert(true)
        .await?;

    Ok(Json(json!({ "ok": true })))
}

// =========================================================================
// 2. GIFTCODE REDEMPTION (`POST /api/giftcodes/redeem`)
// =========================================================================

#[derive(Deserialize)]
pub struct RedeemGiftcodeRequest {
    pub code: String,
}

/// Validates time window, active status, and total usage limit on a giftcode.
pub fn validate_giftcode_window(gc: &GiftcodeDoc, now_ms: i64) -> AppResult<()> {
    if !gc.is_active {
        return Err(AppError::validation(
            "GIFTCODE_INACTIVE",
            "Mã quà tặng này hiện đã tạm ngưng.",
        ));
    }
    if let Some(start) = gc.starts_at_ms {
        if now_ms < start {
            return Err(AppError::validation(
                "GIFTCODE_NOT_STARTED",
                "Mã quà tặng này chưa đến thời gian sử dụng.",
            ));
        }
    }
    if let Some(exp) = gc.expires_at_ms {
        if now_ms > exp {
            return Err(AppError::validation(
                "GIFTCODE_EXPIRED",
                "Mã quà tặng này đã hết hạn sử dụng.",
            ));
        }
    }
    if gc.used_count >= gc.max_uses {
        return Err(AppError::validation(
            "GIFTCODE_EXHAUSTED",
            "Mã quà tặng này đã hết lượt sử dụng.",
        ));
    }
    Ok(())
}

/// `POST /api/giftcodes/redeem` — Anti-brute-force rate-limited + atomic race-safe redemption.
pub async fn redeem_giftcode(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<RedeemGiftcodeRequest>,
) -> AppResult<Json<serde_json::Value>> {
    check_giftcode_rate_limit(&auth.user.id)?;
    let code = normalize_giftcode(&req.code)?;
    let db = state.db.get().await?;
    let gc_col = db.collection::<GiftcodeDoc>("giftcodes");
    let red_col = db.collection::<GiftcodeRedemptionDoc>("giftcode_redemptions");

    let gc = gc_col
        .find_one(doc! { "code": &code })
        .await?
        .ok_or_else(|| {
            AppError::not_found("Mã quà tặng không tồn tại. Vui lòng kiểm tra lại.")
        })?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    validate_giftcode_window(&gc, now_ms)?;

    let user_uses = red_col
        .count_documents(doc! { "giftcode_id": &gc.id, "user_id": &auth.user.id })
        .await? as u32;
    if user_uses >= gc.max_per_user {
        return Err(AppError::conflict(
            "Bạn đã sử dụng mã quà tặng này trước đó rồi.",
        ));
    }

    // 1. Atomically reserve global slot (`used_count < max_uses`)
    let reserved = gc_col
        .find_one_and_update(
            doc! {
                "id": &gc.id,
                "is_active": true,
                "used_count": { "$lt": gc.max_uses as i64 },
            },
            doc! {
                "$inc": { "used_count": 1_i64 },
                "$set": { "updated_at": now_iso() },
            },
        )
        .return_document(ReturnDocument::After)
        .await?;

    if reserved.is_none() {
        return Err(AppError::validation(
            "GIFTCODE_EXHAUSTED",
            "Mã quà tặng này vừa hết lượt sử dụng.",
        ));
    }

    // 2. Insert unique `(giftcode_id, user_id)` redemption record (blocks parallel double-redeem)
    let redemption = GiftcodeRedemptionDoc {
        id: Uuid::new_v4().to_string(),
        giftcode_id: gc.id.clone(),
        code: gc.code.clone(),
        user_id: auth.user.id.clone(),
        user_name: auth.user.full_name.clone(),
        rewards: gc.rewards.clone(),
        redeemed_at: now_iso(),
        redeemed_at_ms: now_ms,
    };

    if let Err(err) = red_col.insert_one(&redemption).await {
        // Compensate global slot
        let _ = gc_col
            .update_one(
                doc! { "id": &gc.id },
                doc! { "$inc": { "used_count": -1_i64 } },
            )
            .await;
        if err.to_string().contains("E11000") {
            return Err(AppError::conflict(
                "Bạn đã sử dụng mã quà tặng này trước đó rồi.",
            ));
        }
        return Err(AppError::from(err));
    }

    // 3. Apply ACID MLC + MLG + items + exp + ai_boost credit
    let grant_items = gc.rewards.all_grant_items();
    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("giftcode:{}:{}", gc.code, auth.user.id),
            kind: "giftcode_redeem".to_string(),
            delta_mlc: gc.rewards.mlc,
            delta_mlg: gc.rewards.mlg,
            delta_exp: gc.rewards.exp,
            delta_ai_credits: gc.rewards.ai_boost,
            grant_items: grant_items.clone(),
            metadata: json!({
                "giftcode_id": gc.id,
                "code": gc.code,
            }),
            ..Default::default()
        },
    )
    .await?;

    state.realtime.push_user(
        &auth.user.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&outcome.wallet, "giftcode_redeem", &grant_items),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "code": gc.code,
        "rewards": gc.rewards,
        "coins_awarded": gc.rewards.mlc,
        "mlg_awarded": gc.rewards.mlg,
        "items_awarded": grant_items,
        "wallet": outcome.wallet,
        "message": format!("Đổi mã {} thành công!", gc.code),
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn giftcode_window_validation_catches_expired_inactive_and_exhausted() {
        let base = GiftcodeDoc {
            id: "g1".into(),
            code: "METALEARN2026".into(),
            description: String::new(),
            rewards: RewardBundle {
                mlc: 200,
                ..Default::default()
            },
            max_uses: 5,
            max_per_user: 1,
            used_count: 2,
            starts_at_ms: Some(1_000),
            expires_at_ms: Some(5_000),
            is_active: true,
            created_by: "admin".into(),
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        assert!(validate_giftcode_window(&base, 2_000).is_ok());
        assert!(validate_giftcode_window(&base, 500).is_err());
        assert!(validate_giftcode_window(&base, 6_000).is_err());

        let mut inactive = base.clone();
        inactive.is_active = false;
        assert!(validate_giftcode_window(&inactive, 2_000).is_err());

        let mut full = base;
        full.used_count = 5;
        assert!(validate_giftcode_window(&full, 2_000).is_err());
    }
}
