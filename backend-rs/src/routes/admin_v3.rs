//! MetaLearn AI v3.0 Ultra — Comprehensive Admin Center (Pillar 1, Pillar 3 & Pillar 4):
//! - Chat & Community Moderation (single/bulk delete with reason, timed Mute, room lock/disband, Reports Queue, filter config)
//! - User Security & Recovery (Force Logout All Devices, Wallet/Ledger Inspector, 1-Click Profile Snapshot Restore)
//! - Economy Health Dashboard (MLC/MLG total supply, 14-day Faucet vs Sink chart, Top Wealthy, Inflation Alerts) & Super Admin Rebase
//! - Global Broadcast Banners, Maintenance Mode & Quick Content Moderation.

use crate::auth::{AuthUser, OptionalAuthUser};
use crate::economy_tx::{
    build_wallet_ws_patch, capture_profile_snapshot, run_mlc_transaction, MlcTxSpec,
};
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::models::{now_iso, Exam, Role, SharedLabItem, User};
use crate::models_v3::{
    ChatChannelDoc, ChatMessageDoc, ChatMuteDoc, ChatReportDoc, MailDoc, PrivateGroupDoc,
    ProfileSnapshotDoc, RewardBundle, RewardLedgerDoc, SystemBroadcastDoc,
    SystemRuntimeConfigDoc, UserWalletDoc,
};
use crate::realtime::RealtimeEvent;
use crate::routes::admin_v2::{record_admin_audit, record_admin_audit_diff};
use crate::routes::economy::{get_or_init_wallet, utc7_date_from_ms};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, to_bson, Document};
use serde::Deserialize;
use serde_json::json;
use std::collections::{BTreeMap, HashMap};
use uuid::Uuid;

// =========================================================================
// PURE HELPERS (UNIT-TESTED!)
// =========================================================================

/// Parses mute duration presets (`15m`, `1h`, `24h`, `7d`, `permanent`, `unmute`) into `(muted_until_ms, is_permanent)`.
pub fn resolve_mute_duration_ms(preset: &str, now_ms: i64) -> AppResult<(i64, bool)> {
    match preset.trim().to_ascii_lowercase().as_str() {
        "15m" | "15min" => Ok((now_ms + 15 * 60 * 1000, false)),
        "1h" | "60m" => Ok((now_ms + 60 * 60 * 1000, false)),
        "24h" | "1d" => Ok((now_ms + 24 * 60 * 60 * 1000, false)),
        "7d" => Ok((now_ms + 7 * 24 * 60 * 60 * 1000, false)),
        "permanent" | "perm" | "forever" => Ok((now_ms + 100 * 365 * 24 * 60 * 60 * 1000, true)),
        "unmute" | "0" | "clear" => Ok((0, false)),
        _ => Err(AppError::validation(
            "INVALID_MUTE_DURATION",
            "Thời hạn cấm chat phải là: 15m, 1h, 24h, 7d, permanent hoặc unmute.",
        )),
    }
}

/// Computes new MLC balance during an Economy Rebase while preserving balances at or below threshold.
pub fn compute_rebased_balance(
    current_balance: i64,
    threshold_mlc: i64,
    scale_ratio: f64,
    floor_after_rebase: i64,
    hard_cap_mlc: Option<i64>,
) -> i64 {
    if current_balance <= threshold_mlc {
        return current_balance;
    }
    let ratio = scale_ratio.clamp(0.0001, 1.0);
    let excess = (current_balance - threshold_mlc) as f64;
    let scaled = threshold_mlc + (excess * ratio).round() as i64;
    let mut next = scaled.max(floor_after_rebase).min(current_balance);
    if let Some(cap) = hard_cap_mlc {
        if cap >= 0 {
            next = next.min(cap);
        }
    }
    next.max(0)
}

/// Verifies whether actor can run Super Admin operations (SuperAdmin always; Admin allowed ONLY when no SuperAdmin exists yet).
async fn ensure_super_admin_or_sole_admin(db: &mongodb::Database, user: &User) -> AppResult<()> {
    if user.role.is_super_admin() {
        return Ok(());
    }
    if user.role == Role::Admin {
        let super_count = db
            .collection::<User>("users")
            .count_documents(doc! { "role": "SUPER_ADMIN", "is_active": true })
            .await
            .unwrap_or(0);
        if super_count == 0 {
            return Ok(());
        }
    }
    Err(AppError::forbidden(
        "SUPER_ADMIN_REQUIRED",
        "Chỉ Quản trị viên cấp cao mới có quyền thực hiện thao tác Tái cân bằng Kinh tế.",
    ))
}

pub async fn load_runtime_config(
    state: &AppState,
    db: &mongodb::Database,
) -> SystemRuntimeConfigDoc {
    if let Some(cached) = state.cache.system_config.get("runtime").await {
        if let Ok(cfg) = serde_json::from_value::<SystemRuntimeConfigDoc>(cached) {
            return cfg;
        }
    }
    let cfg = db
        .collection::<SystemRuntimeConfigDoc>("system_runtime_config")
        .find_one(doc! { "id": "global" })
        .await
        .ok()
        .flatten()
        .unwrap_or_default();
    if let Ok(v) = serde_json::to_value(&cfg) {
        state
            .cache
            .system_config
            .insert("runtime".to_string(), v)
            .await;
    }
    cfg
}

// =========================================================================
// 1. CHAT & COMMUNITY MODERATION
// =========================================================================

#[derive(Deserialize)]
pub struct DeleteChatMsgModRequest {
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/admin/moderation/messages/{id}/delete` — Soft-deletes a single message with reason + realtime push.
pub async fn mod_delete_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(msg_id): Path<String>,
    Json(req): Json<DeleteChatMsgModRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    let reason = if req.reason.trim().is_empty() {
        "Vi phạm quy tắc cộng đồng".to_string()
    } else {
        req.reason.trim().chars().take(240).collect()
    };

    let col = db.collection::<ChatMessageDoc>("chat_messages");
    let msg = col
        .find_one(doc! { "id": msg_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tin nhắn."))?;

    let tombstone = format!("Tin nhắn đã bị quản trị viên gỡ bỏ ({reason})");
    col.update_one(
        doc! { "id": &msg.id },
        doc! {
            "$set": {
                "deleted": true,
                "content": &tombstone,
                "deleted_reason": &reason,
                "deleted_by": &auth.user.id,
            }
        },
    )
    .await?;

    state.realtime.publish_room(
        &msg.channel_id,
        RealtimeEvent::new(
            "chat:message_deleted",
            Some(msg.channel_id.clone()),
            json!({
                "message_id": msg.id,
                "channel_id": msg.channel_id,
                "reason": reason,
                "tombstone": tombstone,
            }),
        ),
    );

    record_admin_audit_diff(
        &db,
        &auth.user,
        "MOD_MESSAGE_DELETE",
        "chat_message",
        Some(msg.id.clone()),
        &reason,
        Some(json!({ "content": msg.content, "sender_id": msg.sender_id })),
        Some(json!({ "deleted": true, "deleted_reason": reason })),
        json!({ "channel_id": msg.channel_id, "sender_name": msg.sender_name }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "message_id": msg.id,
        "tombstone": tombstone,
    })))
}

#[derive(Deserialize)]
pub struct BulkDeleteMessagesRequest {
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub channel_id: Option<String>,
    #[serde(default)]
    pub since_ms: Option<i64>,
    #[serde(default)]
    pub until_ms: Option<i64>,
    pub reason: String,
}

/// `POST /api/admin/moderation/messages/bulk-delete` — Deletes messages matching user/channel/time range.
pub async fn mod_bulk_delete_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<BulkDeleteMessagesRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::validation(
            "REASON_REQUIRED",
            "Vui lòng nhập lý do xóa hàng loạt tin nhắn.",
        ));
    }
    if req.user_id.is_none() && req.channel_id.is_none() && req.since_ms.is_none() {
        return Err(AppError::validation(
            "FILTER_REQUIRED",
            "Cần chọn ít nhất một bộ lọc (người dùng, phòng chat hoặc khoảng thời gian).",
        ));
    }

    let mut filter = doc! { "deleted": { "$ne": true } };
    if let Some(ref uid) = req.user_id {
        if !uid.trim().is_empty() {
            filter.insert("sender_id", uid.trim());
        }
    }
    if let Some(ref cid) = req.channel_id {
        if !cid.trim().is_empty() {
            filter.insert("channel_id", cid.trim());
        }
    }
    if req.since_ms.is_some() || req.until_ms.is_some() {
        let mut range = doc! {};
        if let Some(s) = req.since_ms {
            range.insert("$gte", s);
        }
        if let Some(u) = req.until_ms {
            range.insert("$lte", u);
        }
        filter.insert("created_at_ms", range);
    }

    let db = state.db.get().await?;
    let col = db.collection::<ChatMessageDoc>("chat_messages");
    let tombstone = format!("Tin nhắn đã bị quản trị viên gỡ bỏ ({reason})");
    let upd = col
        .update_many(
            filter,
            doc! {
                "$set": {
                    "deleted": true,
                    "content": &tombstone,
                    "deleted_reason": reason,
                    "deleted_by": &auth.user.id,
                }
            },
        )
        .await?;

    if let Some(ref cid) = req.channel_id {
        state.realtime.publish_room(
            cid.trim(),
            RealtimeEvent::new(
                "chat:bulk_deleted",
                Some(cid.trim().to_string()),
                json!({ "user_id": req.user_id, "count": upd.modified_count, "reason": reason }),
            ),
        );
    } else {
        state.realtime.broadcast_global(RealtimeEvent::new(
            "chat:bulk_deleted",
            None,
            json!({ "user_id": req.user_id, "count": upd.modified_count, "reason": reason }),
        ));
    }

    record_admin_audit(
        &db,
        &auth.user,
        "MOD_MESSAGE_BULK_DELETE",
        "chat_message",
        req.user_id.clone().or_else(|| req.channel_id.clone()),
        reason,
        json!({
            "user_id": req.user_id,
            "channel_id": req.channel_id,
            "since_ms": req.since_ms,
            "until_ms": req.until_ms,
            "deleted_count": upd.modified_count,
        }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "deleted_count": upd.modified_count,
    })))
}

#[derive(Deserialize)]
pub struct ModMuteUserRequest {
    pub user_id: String,
    /// "15m" | "1h" | "24h" | "7d" | "permanent" | "unmute"
    pub duration: String,
    #[serde(default)]
    pub channel_id: Option<String>,
    pub reason: String,
}

/// `POST /api/admin/moderation/mute` — Timed mute (`15m/1h/24h/7d/permanent/unmute`), enforced immediately on WS + REST.
pub async fn mod_mute_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ModMuteUserRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::validation(
            "REASON_REQUIRED",
            "Vui lòng nhập lý do cấm chat.",
        ));
    }
    let db = state.db.get().await?;
    let target = db
        .collection::<User>("users")
        .find_one(doc! { "id": req.user_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    if target.role.rank() >= auth.user.role.rank() && target.id != auth.user.id {
        return Err(AppError::forbidden(
            "ROLE_HIERARCHY_BLOCKED",
            "Không thể cấm chat tài khoản có cấp quản trị cao hơn hoặc ngang cấp.",
        ));
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let (muted_until_ms, is_permanent) = resolve_mute_duration_ms(&req.duration, now_ms)?;
    let before_muted = target.muted_until_ms;

    if muted_until_ms == 0 {
        // Unmute
        db.collection::<User>("users")
            .update_one(
                doc! { "id": &target.id },
                doc! { "$set": { "muted_until_ms": mongodb::bson::Bson::Null, "updated_at": now_iso() } },
            )
            .await?;
        let _ = db
            .collection::<ChatMuteDoc>("chat_mutes")
            .delete_many(doc! { "user_id": &target.id })
            .await;
    } else {
        let mute_doc = ChatMuteDoc {
            id: Uuid::new_v4().to_string(),
            user_id: target.id.clone(),
            channel_id: req
                .channel_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string),
            muted_until_ms,
            mute_chat: true,
            ban_images: false,
            ban_links: false,
            ban_exam_share: false,
            is_permanent,
            duration_preset: Some(req.duration.trim().to_ascii_lowercase()),
            reason: reason.chars().take(240).collect(),
            muted_by: auth.user.id.clone(),
            created_at: now_iso(),
        };
        db.collection::<ChatMuteDoc>("chat_mutes")
            .insert_one(&mute_doc)
            .await?;
        if mute_doc.channel_id.is_none() {
            db.collection::<User>("users")
                .update_one(
                    doc! { "id": &target.id },
                    doc! { "$set": { "muted_until_ms": muted_until_ms, "updated_at": now_iso() } },
                )
                .await?;
        }
    }

    state.cache.invalidate_user(&target.id).await;
    state.realtime.push_user(
        &target.id,
        RealtimeEvent::new(
            "chat:muted",
            req.channel_id.clone(),
            json!({
                "muted_until_ms": if muted_until_ms == 0 { serde_json::Value::Null } else { json!(muted_until_ms) },
                "is_permanent": is_permanent,
                "duration": req.duration,
                "reason": reason,
            }),
        ),
    );

    record_admin_audit_diff(
        &db,
        &auth.user,
        if muted_until_ms == 0 {
            "MOD_USER_UNMUTE"
        } else {
            "MOD_USER_MUTE"
        },
        "user",
        Some(target.id.clone()),
        reason,
        Some(json!({ "muted_until_ms": before_muted })),
        Some(json!({ "muted_until_ms": muted_until_ms, "is_permanent": is_permanent })),
        json!({ "username": target.username, "duration": req.duration, "channel_id": req.channel_id }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "user_id": target.id,
        "muted_until_ms": if muted_until_ms == 0 { None } else { Some(muted_until_ms) },
        "is_permanent": is_permanent,
    })))
}

#[derive(Deserialize)]
pub struct ModRoomActionRequest {
    /// "chat_channel" | "private_group"
    #[serde(default = "default_chat_channel_kind")]
    pub kind: String,
    /// "lock" | "unlock" | "disband"
    pub action: String,
    pub reason: String,
}

fn default_chat_channel_kind() -> String {
    "chat_channel".to_string()
}

/// `POST /api/admin/moderation/rooms/{id}/action` — Lock/Unlock/Disband chat room or private group.
pub async fn mod_room_action(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<String>,
    Json(req): Json<ModRoomActionRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::validation("REASON_REQUIRED", "Vui lòng nhập lý do xử lý phòng."));
    }
    let act = req.action.trim().to_ascii_lowercase();
    if !matches!(act.as_str(), "lock" | "unlock" | "disband") {
        return Err(AppError::validation(
            "INVALID_ACTION",
            "Hành động phải là lock, unlock hoặc disband.",
        ));
    }

    let db = state.db.get().await?;
    let set_doc = match act.as_str() {
        "lock" => doc! { "is_locked": true },
        "unlock" => doc! { "is_locked": false },
        _ => doc! { "is_disbanded": true, "is_locked": true, "disbanded_at": now_iso() },
    };

    if req.kind.eq_ignore_ascii_case("private_group") {
        let res = db
            .collection::<PrivateGroupDoc>("private_groups")
            .update_one(doc! { "id": room_id.trim() }, doc! { "$set": set_doc })
            .await?;
        if res.matched_count == 0 {
            return Err(AppError::not_found("Không tìm thấy nhóm kín."));
        }
    } else {
        let res = db
            .collection::<ChatChannelDoc>("chat_channels")
            .update_one(doc! { "id": room_id.trim() }, doc! { "$set": set_doc })
            .await?;
        if res.matched_count == 0 {
            return Err(AppError::not_found("Không tìm thấy phòng trò chuyện."));
        }
    }

    record_admin_audit(
        &db,
        &auth.user,
        &format!("MOD_ROOM_{}", act.to_ascii_uppercase()),
        &req.kind,
        Some(room_id.trim().to_string()),
        reason,
        json!({ "action": act }),
    )
    .await;

    Ok(Json(json!({ "ok": true, "room_id": room_id, "action": act })))
}

#[derive(Deserialize, Default)]
pub struct ReportsListQuery {
    pub status: Option<String>,
    pub limit: Option<u64>,
}

/// `GET /api/admin/moderation/reports` — Violations Reports Queue.
pub async fn list_moderation_reports(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ReportsListQuery>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    let mut filter = doc! {};
    if let Some(st) = q.status.as_deref().map(str::trim).filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all")) {
        filter.insert("status", st.to_ascii_lowercase());
    }
    let limit = q.limit.unwrap_or(50).clamp(1, 200) as i64;
    let items = db
        .collection::<ChatReportDoc>("chat_reports")
        .find(filter)
        .sort(doc! { "created_at_ms": -1, "created_at": -1 })
        .limit(limit)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let open_count = db
        .collection::<ChatReportDoc>("chat_reports")
        .count_documents(doc! { "status": "open" })
        .await
        .unwrap_or(0);
    Ok(Json(json!({ "items": items, "open_count": open_count })))
}

#[derive(Deserialize)]
pub struct ResolveReportRequest {
    /// "dismiss" | "delete_message" | "mute_15m" | "mute_24h" | "lock_room"
    pub action: String,
    #[serde(default)]
    pub note: String,
}

/// `POST /api/admin/moderation/reports/{id}/resolve`
pub async fn resolve_moderation_report(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(report_id): Path<String>,
    Json(req): Json<ResolveReportRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    let reports_col = db.collection::<ChatReportDoc>("chat_reports");
    let report = reports_col
        .find_one(doc! { "id": report_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy báo cáo vi phạm."))?;

    let act = req.action.trim().to_ascii_lowercase();
    let note = if req.note.trim().is_empty() {
        format!("Xử lý báo cáo: {act}")
    } else {
        req.note.trim().chars().take(240).collect()
    };

    if act == "delete_message" || act == "mute_15m" || act == "mute_24h" {
        let tombstone = format!("Tin nhắn đã bị quản trị viên gỡ bỏ ({note})");
        let _ = db
            .collection::<ChatMessageDoc>("chat_messages")
            .update_one(
                doc! { "id": &report.message_id },
                doc! { "$set": { "deleted": true, "content": &tombstone, "deleted_reason": &note, "deleted_by": &auth.user.id } },
            )
            .await;
        state.realtime.publish_room(
            &report.channel_id,
            RealtimeEvent::new(
                "chat:message_deleted",
                Some(report.channel_id.clone()),
                json!({ "message_id": report.message_id, "channel_id": report.channel_id, "reason": note, "tombstone": tombstone }),
            ),
        );
    }

    if (act == "mute_15m" || act == "mute_24h") && report.sender_id.is_some() {
        let uid = report.sender_id.clone().unwrap_or_default();
        let dur = if act == "mute_15m" { "15m" } else { "24h" };
        let now_ms = chrono::Utc::now().timestamp_millis();
        if let Ok((until_ms, _)) = resolve_mute_duration_ms(dur, now_ms) {
            let _ = db
                .collection::<User>("users")
                .update_one(
                    doc! { "id": &uid },
                    doc! { "$set": { "muted_until_ms": until_ms, "updated_at": now_iso() } },
                )
                .await;
            state.cache.invalidate_user(&uid).await;
        }
    } else if act == "lock_room" {
        let _ = db
            .collection::<ChatChannelDoc>("chat_channels")
            .update_one(doc! { "id": &report.channel_id }, doc! { "$set": { "is_locked": true } })
            .await;
    }

    let next_status = if act == "dismiss" { "dismissed" } else { "resolved" };
    reports_col
        .update_one(
            doc! { "id": &report.id },
            doc! {
                "$set": {
                    "status": next_status,
                    "resolved_by": &auth.user.id,
                    "resolution_action": &act,
                    "resolution_note": &note,
                    "resolved_at": now_iso(),
                }
            },
        )
        .await?;

    record_admin_audit(
        &db,
        &auth.user,
        "MOD_REPORT_RESOLVE",
        "chat_report",
        Some(report.id.clone()),
        &note,
        json!({ "action": act, "message_id": report.message_id, "channel_id": report.channel_id }),
    )
    .await;

    Ok(Json(json!({ "ok": true, "status": next_status, "action": act })))
}

/// `GET /api/admin/moderation/filter-config`
pub async fn get_moderation_filter_config(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<SystemRuntimeConfigDoc>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    Ok(Json(load_runtime_config(&state, &db).await))
}

#[derive(Deserialize)]
pub struct UpdateFilterConfigRequest {
    pub custom_banned_words: Vec<String>,
    pub block_spam_links: bool,
}

/// `PUT /api/admin/moderation/filter-config`
pub async fn update_moderation_filter_config(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateFilterConfigRequest>,
) -> AppResult<Json<SystemRuntimeConfigDoc>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let mut cfg = load_runtime_config(&state, &db).await;
    cfg.custom_banned_words = req
        .custom_banned_words
        .into_iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && s.len() <= 64)
        .take(200)
        .collect();
    cfg.block_spam_links = req.block_spam_links;
    cfg.updated_at = now_iso();
    cfg.updated_at_ms = chrono::Utc::now().timestamp_millis();

    db.collection::<SystemRuntimeConfigDoc>("system_runtime_config")
        .update_one(
            doc! { "id": "global" },
            doc! {
                "$set": {
                    "custom_banned_words": &cfg.custom_banned_words,
                    "block_spam_links": cfg.block_spam_links,
                    "updated_at": &cfg.updated_at,
                    "updated_at_ms": cfg.updated_at_ms,
                },
                "$setOnInsert": {
                    "id": "global",
                    "maintenance_mode": cfg.maintenance_mode,
                    "maintenance_message": &cfg.maintenance_message,
                    "daily_repeatable_mlc_cap": cfg.daily_repeatable_mlc_cap,
                    "giftcode_max_mlc_admin": cfg.giftcode_max_mlc_admin,
                    "giftcode_max_mlc_super_admin": cfg.giftcode_max_mlc_super_admin,
                    "inflation_alert_threshold_mlc": cfg.inflation_alert_threshold_mlc,
                }
            },
        )
        .upsert(true)
        .await?;
    state.cache.invalidate_system_ops().await;

    record_admin_audit(
        &db,
        &auth.user,
        "MOD_FILTER_CONFIG_UPDATE",
        "system_config",
        Some("global".into()),
        "Cập nhật bộ lọc từ cấm & chống spam liên kết",
        json!({ "banned_words_count": cfg.custom_banned_words.len(), "block_spam_links": cfg.block_spam_links }),
    )
    .await;

    Ok(Json(cfg))
}

// =========================================================================
// 2. USER SECURITY, WALLET/LEDGER INSPECTOR & 1-CLICK SNAPSHOT RESTORE
// =========================================================================

#[derive(Deserialize, Default)]
pub struct RevokeSessionRequest {
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/admin/users/{id}/revoke-sessions` — Forces logout on all active devices via `token_version` bump.
pub async fn revoke_user_sessions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(target_id): Path<String>,
    Json(req): Json<RevokeSessionRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let target = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    db.collection::<User>("users")
        .update_one(
            doc! { "id": &target.id },
            doc! {
                "$inc": { "token_version": 1_i32 },
                "$set": { "updated_at": now_iso() },
            },
        )
        .await?;
    state.cache.invalidate_user(&target.id).await;
    state.realtime.push_user(
        &target.id,
        RealtimeEvent::new(
            "auth:session_revoked",
            None,
            json!({ "message": "Quản trị viên đã yêu cầu đăng xuất khỏi mọi thiết bị." }),
        ),
    );

    let reason = if req.reason.trim().is_empty() {
        "Buộc đăng xuất toàn bộ thiết bị".to_string()
    } else {
        req.reason.trim().to_string()
    };
    record_admin_audit(
        &db,
        &auth.user,
        "USER_REVOKE_SESSIONS",
        "user",
        Some(target.id.clone()),
        &reason,
        json!({ "username": target.username }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "message": format!("Đã buộc đăng xuất mọi phiên của tài khoản {}.", target.username),
    })))
}

/// `GET /api/admin/users/{id}/wallet-ledger` — Inspects any user's wallet & dual-currency ledger.
pub async fn get_user_wallet_and_ledger(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(target_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let wallet = get_or_init_wallet(&db, target_id.trim()).await?;
    let ledger = db
        .collection::<RewardLedgerDoc>("reward_ledger")
        .find(doc! { "user_id": target_id.trim() })
        .sort(doc! { "created_at_ms": -1 })
        .limit(80)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(json!({
        "wallet": wallet,
        "ledger": ledger,
    })))
}

/// `GET /api/admin/users/{id}/snapshots` — Lists backup Profile Snapshots for 1-click recovery.
pub async fn list_user_snapshots(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(target_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let items = db
        .collection::<ProfileSnapshotDoc>("profile_snapshots")
        .find(doc! { "user_id": target_id.trim() })
        .sort(doc! { "created_at_ms": -1 })
        .limit(30)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(json!({ "items": items })))
}

/// `POST /api/admin/users/{id}/snapshots/{snap_id}/restore` — 1-click profile & loadout restore from Snapshot.
pub async fn restore_user_snapshot(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((target_id, snap_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let snap = db
        .collection::<ProfileSnapshotDoc>("profile_snapshots")
        .find_one(doc! { "id": snap_id.trim(), "user_id": target_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bản sao dự phòng hồ sơ này."))?;

    // Save a pre-restore safety backup first!
    let _ = capture_profile_snapshot(&db, target_id.trim(), "pre_restore", Some(auth.user.id.clone())).await;

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let bson_eq = to_bson(&snap.equipped)
        .map_err(|_| AppError::internal("Không thể mã hóa trang bị từ bản sao."))?;
    let bson_presets = to_bson(&snap.presets)
        .map_err(|_| AppError::internal("Không thể mã hóa bộ phối từ bản sao."))?;

    // Atomic targeted `$set` on users & user_wallets — NEVER `replace_one`!
    let _ = db
        .collection::<User>("users")
        .update_one(
            doc! { "id": target_id.trim() },
            doc! {
                "$set": {
                    "full_name": &snap.full_name,
                    "education_level": &snap.education_level,
                    "grade_level": &snap.grade_level,
                    "school_name": &snap.school_name,
                    "updated_at": &now,
                }
            },
        )
        .await?;

    let _ = db
        .collection::<UserWalletDoc>("user_wallets")
        .update_one(
            doc! { "user_id": target_id.trim() },
            doc! {
                "$set": {
                    "balance": snap.wallet_balance_mlc,
                    "mlg_balance": snap.wallet_balance_mlg,
                    "exp": snap.wallet_exp as i64,
                    "daily_streak": snap.daily_streak as i64,
                    "owned_items": &snap.owned_items,
                    "equipped": bson_eq,
                    "presets": bson_presets,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                },
                "$inc": { "version": 1_i64 }
            },
        )
        .await?;

    state.cache.invalidate_user(target_id.trim()).await;
    let restored_wallet = get_or_init_wallet(&db, target_id.trim()).await?;
    state.realtime.push_user(
        target_id.trim(),
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&restored_wallet, "snapshot_restore", &[]),
        ),
    );

    record_admin_audit(
        &db,
        &auth.user,
        "USER_SNAPSHOT_RESTORE",
        "user",
        Some(target_id.clone()),
        &format!("Khôi phục hồ sơ từ bản sao {}", snap.created_at),
        json!({ "snapshot_id": snap.id, "trigger": snap.trigger }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "wallet": restored_wallet,
        "message": "Đã khôi phục hồ sơ & trang bị từ bản sao dự phòng thành công!",
    })))
}

// =========================================================================
// 3. ECONOMY HEALTH DASHBOARD & SUPER ADMIN REBASE TOOL (PILLAR 3 + 4)
// =========================================================================

/// `GET /api/admin/economy/health` — Total supply MLC/MLG, 14-day Faucet vs Sink series, Top rich & inflation alerts.
pub async fn get_economy_health(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let cfg = load_runtime_config(&state, &db).await;
    let wallets_col = db.collection::<UserWalletDoc>("user_wallets");
    let ledger_col = db.collection::<RewardLedgerDoc>("reward_ledger");

    let all_wallets = wallets_col
        .find(doc! {})
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let mut total_mlc_supply: i64 = 0;
    let mut total_mlg_supply: i64 = 0;
    let mut alert_wallets: Vec<&UserWalletDoc> = Vec::new();
    for w in &all_wallets {
        total_mlc_supply = total_mlc_supply.saturating_add(w.balance);
        total_mlg_supply = total_mlg_supply.saturating_add(w.mlg_balance);
        if w.balance >= cfg.inflation_alert_threshold_mlc {
            alert_wallets.push(w);
        }
    }

    let mut sorted = all_wallets.clone();
    sorted.sort_by_key(|w| std::cmp::Reverse(w.balance));
    let top_wallets: Vec<UserWalletDoc> = sorted.into_iter().take(15).collect();

    let mut uid_set: Vec<String> = top_wallets.iter().map(|w| w.user_id.clone()).collect();
    for aw in &alert_wallets {
        if !uid_set.contains(&aw.user_id) {
            uid_set.push(aw.user_id.clone());
        }
    }
    let user_map: HashMap<String, User> = if uid_set.is_empty() {
        HashMap::new()
    } else {
        db.collection::<User>("users")
            .find(doc! { "id": { "$in": &uid_set } })
            .await?
            .try_collect::<Vec<_>>()
            .await?
            .into_iter()
            .map(|u| (u.id.clone(), u))
            .collect()
    };

    let top_accounts: Vec<serde_json::Value> = top_wallets
        .iter()
        .map(|w| {
            let u = user_map.get(&w.user_id);
            json!({
                "user_id": w.user_id,
                "username": u.map(|x| x.username.as_str()).unwrap_or("unknown"),
                "full_name": u.map(|x| x.full_name.as_str()).unwrap_or("Người dùng"),
                "role": u.map(|x| x.role.as_str()).unwrap_or("STUDENT"),
                "mlc_balance": w.balance,
                "mlg_balance": w.mlg_balance,
                "total_earned": w.total_earned,
                "is_anomaly": w.balance >= cfg.inflation_alert_threshold_mlc,
            })
        })
        .collect();

    // 14-day Faucet vs Sink series from `reward_ledger`
    let now_ms = chrono::Utc::now().timestamp_millis();
    let fourteen_days_ago = now_ms - 14 * 24 * 60 * 60 * 1000;
    let recent_rows = ledger_col
        .find(doc! { "created_at_ms": { "$gte": fourteen_days_ago } })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let mut daily_map: BTreeMap<String, (i64, i64, i64)> = BTreeMap::new();
    for day_offset in (0..14).rev() {
        let day_key = utc7_date_from_ms(now_ms - day_offset * 24 * 60 * 60 * 1000);
        daily_map.entry(day_key).or_insert((0, 0, 0));
    }
    let mut total_faucet_14d: i64 = 0;
    let mut total_sink_14d: i64 = 0;
    for row in recent_rows {
        let day_key = utc7_date_from_ms(row.created_at_ms);
        let entry = daily_map.entry(day_key).or_insert((0, 0, 0));
        if row.delta_mlc > 0 {
            entry.0 += row.delta_mlc;
            total_faucet_14d += row.delta_mlc;
        } else if row.delta_mlc < 0 {
            entry.1 += row.delta_mlc.abs();
            total_sink_14d += row.delta_mlc.abs();
        }
        if row.delta_mlg > 0 {
            entry.2 += row.delta_mlg;
        }
    }

    let daily_series: Vec<serde_json::Value> = daily_map
        .into_iter()
        .map(|(date, (faucet, sink, mlg_minted))| {
            json!({
                "date": date,
                "faucet_mlc": faucet,
                "sink_mlc": sink,
                "net_mlc": faucet - sink,
                "mlg_minted": mlg_minted,
            })
        })
        .collect();

    Ok(Json(json!({
        "wallet_count": all_wallets.len(),
        "total_mlc_supply": total_mlc_supply,
        "total_mlg_supply": total_mlg_supply,
        "total_faucet_14d": total_faucet_14d,
        "total_sink_14d": total_sink_14d,
        "sink_to_faucet_ratio": if total_faucet_14d > 0 {
            ((total_sink_14d as f64 / total_faucet_14d as f64) * 100.0).round() / 100.0
        } else {
            0.0
        },
        "inflation_threshold_mlc": cfg.inflation_alert_threshold_mlc,
        "anomaly_count": alert_wallets.len(),
        "top_accounts": top_accounts,
        "daily_series": daily_series,
    })))
}

#[derive(Deserialize)]
pub struct EconomyRebaseRequest {
    /// Only accounts with balance strictly above this threshold are rebased (default: 50,000 MLC).
    #[serde(default = "default_rebase_threshold")]
    pub threshold_mlc: i64,
    /// Scale factor applied to excess above threshold (e.g., 0.01 turns 9.9M excess into 99k).
    #[serde(default = "default_rebase_ratio")]
    pub scale_ratio: f64,
    /// Optional absolute ceiling after rebase (e.g., 25,000 MLC).
    #[serde(default)]
    pub hard_cap_mlc: Option<i64>,
    #[serde(default = "default_dry_run_true")]
    pub dry_run: bool,
    pub reason: String,
}

fn default_rebase_threshold() -> i64 {
    50_000
}
fn default_rebase_ratio() -> f64 {
    0.01
}
fn default_dry_run_true() -> bool {
    true
}

/// `POST /api/admin/economy/rebase` — Super Admin transparent anti-inflation currency rebase.
pub async fn rebase_economy(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<EconomyRebaseRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    ensure_super_admin_or_sole_admin(&db, &auth.user).await?;
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::validation(
            "REASON_REQUIRED",
            "Vui lòng nhập lý do tái cân bằng kinh tế để thông báo minh bạch tới người dùng.",
        ));
    }

    let threshold = req.threshold_mlc.max(1_000);
    let affected = db
        .collection::<UserWalletDoc>("user_wallets")
        .find(doc! { "balance": { "$gt": threshold } })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let mut preview_rows = Vec::new();
    let mut total_removed_mlc: i64 = 0;
    let mut affected_user_ids = Vec::new();
    let batch_id = Uuid::new_v4().to_string();

    for w in affected {
        let next_bal = compute_rebased_balance(
            w.balance,
            threshold,
            req.scale_ratio,
            threshold,
            req.hard_cap_mlc,
        );
        if next_bal >= w.balance {
            continue;
        }
        let delta = w.balance - next_bal;
        total_removed_mlc += delta;
        affected_user_ids.push(w.user_id.clone());

        if !req.dry_run {
            let _ = capture_profile_snapshot(
                &db,
                &w.user_id,
                "economy_rebase",
                Some(auth.user.id.clone()),
            )
            .await;

            let outcome = run_mlc_transaction(
                &db,
                MlcTxSpec {
                    user_id: w.user_id.clone(),
                    idempotency_key: format!("rebase:{batch_id}:{}", w.user_id),
                    kind: "economy_rebase".to_string(),
                    set_exact_balance: Some(next_bal),
                    flow_type: Some("rebase".to_string()),
                    metadata: json!({
                        "batch_id": batch_id,
                        "before_mlc": w.balance,
                        "after_mlc": next_bal,
                        "reason": reason,
                    }),
                    ..Default::default()
                },
            )
            .await?;

            state.realtime.push_user(
                &w.user_id,
                RealtimeEvent::new(
                    "wallet:updated",
                    None,
                    build_wallet_ws_patch(&outcome.wallet, "economy_rebase", &[]),
                ),
            );
        }

        preview_rows.push(json!({
            "user_id": w.user_id,
            "before_mlc": w.balance,
            "after_mlc": next_bal,
            "delta_mlc": -delta,
        }));
    }

    if !req.dry_run && !affected_user_ids.is_empty() {
        // Send transparent inbox notice to all affected users
        let now = now_iso();
        let now_ms = chrono::Utc::now().timestamp_millis();
        let notice_mail = MailDoc {
            id: Uuid::new_v4().to_string(),
            scope: "users".to_string(),
            target_user_ids: affected_user_ids.clone(),
            classroom_id: None,
            sender_id: auth.user.id.clone(),
            sender_name: "Ban Quản trị MetaLearn AI".to_string(),
            title: "Thông báo chuẩn hóa mặt bằng giá trị Xu Học tập (MLC)".to_string(),
            body: format!(
                "Hệ thống đã thực hiện tái cân bằng giá trị Xu Học tập về chuẩn mới (100 MLC ≈ 1 bài thi đạt chuẩn hoặc 1 phiên tập trung 25 phút). Lý do: {reason}. Toàn bộ vật phẩm, danh hiệu, khung đại diện và lịch sử học tập của bạn được bảo toàn nguyên vẹn 100%."
            ),
            rewards: RewardBundle::default(),
            expires_at_ms: None,
            claim_count: 0,
            created_at: now,
            created_at_ms: now_ms,
        };
        let _ = db.collection::<MailDoc>("mails").insert_one(&notice_mail).await;

        record_admin_audit(
            &db,
            &auth.user,
            "ECONOMY_REBASE",
            "economy",
            Some(batch_id.clone()),
            reason,
            json!({
                "affected_count": affected_user_ids.len(),
                "total_removed_mlc": total_removed_mlc,
                "threshold_mlc": threshold,
                "scale_ratio": req.scale_ratio,
                "hard_cap_mlc": req.hard_cap_mlc,
            }),
        )
        .await;
    }

    Ok(Json(json!({
        "ok": true,
        "dry_run": req.dry_run,
        "affected_count": preview_rows.len(),
        "total_removed_mlc": total_removed_mlc,
        "preview": preview_rows,
    })))
}

// =========================================================================
// 4. GLOBAL BROADCAST BANNER, MAINTENANCE MODE & CONTENT MODERATION
// =========================================================================

/// `GET /api/system/status` — Public cached active broadcasts & maintenance status.
pub async fn get_public_system_status(
    State(state): State<AppState>,
    _opt_auth: OptionalAuthUser,
    headers: HeaderMap,
) -> AppResult<Response> {
    if let Some(cached) = state.cache.active_broadcasts.get("status").await {
        state.cache.record_hit();
        return Ok(json_response_with_etag(
            &headers,
            &cached,
            CachePolicy::PUBLIC_DISCOVERY,
            Some("HIT"),
        ));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let cfg = load_runtime_config(&state, &db).await;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let broadcasts = db
        .collection::<SystemBroadcastDoc>("system_broadcasts")
        .find(doc! {
            "is_active": true,
            "$or": [
                { "expires_at_ms": null },
                { "expires_at_ms": { "$gt": now_ms } }
            ]
        })
        .sort(doc! { "created_at_ms": -1 })
        .limit(5)
        .await?
        .try_collect::<Vec<_>>()
        .await
        .unwrap_or_default();

    let payload = json!({
        "maintenance_mode": cfg.maintenance_mode,
        "maintenance_message": cfg.maintenance_message,
        "broadcasts": broadcasts,
    });
    state
        .cache
        .active_broadcasts
        .insert("status".to_string(), payload.clone())
        .await;

    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PUBLIC_DISCOVERY,
        Some("MISS"),
    ))
}

/// `GET /api/admin/broadcasts`
pub async fn list_admin_broadcasts(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let items = db
        .collection::<SystemBroadcastDoc>("system_broadcasts")
        .find(doc! {})
        .sort(doc! { "created_at_ms": -1 })
        .limit(50)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let cfg = load_runtime_config(&state, &db).await;
    Ok(Json(json!({
        "items": items,
        "maintenance_mode": cfg.maintenance_mode,
        "maintenance_message": cfg.maintenance_message,
    })))
}

#[derive(Deserialize)]
pub struct CreateBroadcastRequest {
    /// "info" | "maintenance" | "event"
    #[serde(default = "default_broadcast_level")]
    pub level: String,
    pub title: String,
    pub message: String,
    #[serde(default)]
    pub link_url: Option<String>,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
}

fn default_broadcast_level() -> String {
    "info".to_string()
}

/// `POST /api/admin/broadcasts`
pub async fn create_broadcast(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateBroadcastRequest>,
) -> AppResult<Json<SystemBroadcastDoc>> {
    auth.require_admin()?;
    let level = req.level.trim().to_ascii_lowercase();
    if !matches!(level.as_str(), "info" | "maintenance" | "event") {
        return Err(AppError::validation(
            "INVALID_LEVEL",
            "Mức độ thông báo phải là info, maintenance hoặc event.",
        ));
    }
    let title = req.title.trim().to_string();
    let message = req.message.trim().to_string();
    if title.is_empty() || message.is_empty() {
        return Err(AppError::validation(
            "INVALID_BROADCAST",
            "Tiêu đề và nội dung thông báo không được để trống.",
        ));
    }

    let db = state.db.get().await?;
    let doc_item = SystemBroadcastDoc {
        id: Uuid::new_v4().to_string(),
        level,
        title: title.chars().take(120).collect(),
        message: message.chars().take(400).collect(),
        link_url: req
            .link_url
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty() && s.len() <= 300),
        is_active: true,
        expires_at_ms: req.expires_at_ms,
        created_by: auth.user.id.clone(),
        created_by_name: auth.user.full_name.clone(),
        created_at: now_iso(),
        created_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    db.collection::<SystemBroadcastDoc>("system_broadcasts")
        .insert_one(&doc_item)
        .await?;
    state.cache.invalidate_system_ops().await;
    state.realtime.broadcast_global(RealtimeEvent::new(
        "system:broadcast",
        None,
        json!({ "broadcast": doc_item }),
    ));

    record_admin_audit(
        &db,
        &auth.user,
        "BROADCAST_CREATE",
        "system_broadcast",
        Some(doc_item.id.clone()),
        &doc_item.title,
        json!({ "level": doc_item.level }),
    )
    .await;

    Ok(Json(doc_item))
}

/// `DELETE /api/admin/broadcasts/{id}`
pub async fn delete_broadcast(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    db.collection::<SystemBroadcastDoc>("system_broadcasts")
        .update_one(doc! { "id": id.trim() }, doc! { "$set": { "is_active": false } })
        .await?;
    state.cache.invalidate_system_ops().await;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct ToggleMaintenanceRequest {
    pub enabled: bool,
    #[serde(default)]
    pub message: Option<String>,
}

/// `PUT /api/admin/maintenance`
pub async fn set_maintenance_mode(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ToggleMaintenanceRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let mut cfg = load_runtime_config(&state, &db).await;
    let before = cfg.maintenance_mode;
    cfg.maintenance_mode = req.enabled;
    if let Some(m) = req.message.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        cfg.maintenance_message = m.chars().take(300).collect();
    }
    cfg.updated_at = now_iso();
    cfg.updated_at_ms = chrono::Utc::now().timestamp_millis();

    db.collection::<SystemRuntimeConfigDoc>("system_runtime_config")
        .update_one(
            doc! { "id": "global" },
            doc! {
                "$set": {
                    "maintenance_mode": cfg.maintenance_mode,
                    "maintenance_message": &cfg.maintenance_message,
                    "updated_at": &cfg.updated_at,
                    "updated_at_ms": cfg.updated_at_ms,
                },
                "$setOnInsert": {
                    "id": "global",
                    "custom_banned_words": &cfg.custom_banned_words,
                    "block_spam_links": cfg.block_spam_links,
                    "daily_repeatable_mlc_cap": cfg.daily_repeatable_mlc_cap,
                    "giftcode_max_mlc_admin": cfg.giftcode_max_mlc_admin,
                    "giftcode_max_mlc_super_admin": cfg.giftcode_max_mlc_super_admin,
                    "inflation_alert_threshold_mlc": cfg.inflation_alert_threshold_mlc,
                }
            },
        )
        .upsert(true)
        .await?;
    state.cache.invalidate_system_ops().await;
    state.realtime.broadcast_global(RealtimeEvent::new(
        "system:maintenance",
        None,
        json!({ "maintenance_mode": cfg.maintenance_mode, "message": cfg.maintenance_message }),
    ));

    record_admin_audit_diff(
        &db,
        &auth.user,
        "SYSTEM_MAINTENANCE_TOGGLE",
        "system_config",
        Some("global".into()),
        if cfg.maintenance_mode {
            "Bật chế độ bảo trì hệ thống"
        } else {
            "Tắt chế độ bảo trì hệ thống"
        },
        Some(json!({ "maintenance_mode": before })),
        Some(json!({ "maintenance_mode": cfg.maintenance_mode })),
        json!({ "message": cfg.maintenance_message }),
    )
    .await;

    Ok(Json(json!({
        "ok": true,
        "maintenance_mode": cfg.maintenance_mode,
        "maintenance_message": cfg.maintenance_message,
    })))
}

#[derive(Deserialize, Default)]
pub struct AdminContentQuery {
    pub kind: Option<String>, // "exams" | "library"
    pub q: Option<String>,
    pub limit: Option<u64>,
}

/// `GET /api/admin/content` — Quick content governance overview for exams & simulations.
pub async fn list_admin_content(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<AdminContentQuery>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    let limit = q.limit.unwrap_or(40).clamp(1, 100) as i64;
    let kind = q.kind.as_deref().unwrap_or("exams").trim().to_ascii_lowercase();

    let mut filter = doc! {};
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("title", doc! { "$regex": regex::escape(search), "$options": "i" });
    }

    if kind == "library" {
        let items = db
            .collection::<SharedLabItem>("shared_library")
            .find(filter)
            .sort(doc! { "created_at": -1 })
            .limit(limit)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        let mapped: Vec<serde_json::Value> = items
            .into_iter()
            .map(|it| {
                json!({
                    "id": it.id,
                    "title": it.title,
                    "subject": it.subject,
                    "is_verified": it.is_verified,
                    "is_hidden": it.is_hidden,
                    "usage_count": it.usage_count,
                    "created_at": it.created_at,
                })
            })
            .collect();
        return Ok(Json(json!({ "kind": "library", "items": mapped })));
    }

    let raw_exams = db
        .collection::<Document>("exams")
        .find(filter)
        .projection(doc! { "questions": 0, "access_password_hash": 0 })
        .sort(doc! { "created_at": -1 })
        .limit(limit)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let mapped: Vec<serde_json::Value> = raw_exams
        .into_iter()
        .map(|d| {
            json!({
                "id": d.get_str("id").unwrap_or_default(),
                "title": d.get_str("title").unwrap_or_default(),
                "subject": d.get_str("subject").unwrap_or_default(),
                "share_code": d.get_str("share_code").unwrap_or_default(),
                "creator_name": d.get_str("creator_name").unwrap_or_default(),
                "visibility": d.get_str("visibility").unwrap_or("LINK_ONLY"),
                "is_published": d.get_bool("is_published").unwrap_or(true),
                "created_at": d.get_str("created_at").unwrap_or_default(),
            })
        })
        .collect();
    Ok(Json(json!({ "kind": "exams", "items": mapped })))
}

#[derive(Deserialize)]
pub struct AdminContentPatchRequest {
    #[serde(default)]
    pub is_published: Option<bool>,
    #[serde(default)]
    pub is_verified: Option<bool>,
    #[serde(default)]
    pub is_hidden: Option<bool>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub reason: String,
}

/// `PATCH /api/admin/content/{kind}/{id}`
pub async fn patch_admin_content(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((kind, id)): Path<(String, String)>,
    Json(req): Json<AdminContentPatchRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_moderator()?;
    let db = state.db.get().await?;
    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(t) = req.title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        set_doc.insert("title", t.chars().take(180).collect::<String>());
    }
    if kind.eq_ignore_ascii_case("library") {
        if let Some(v) = req.is_verified {
            set_doc.insert("is_verified", v);
        }
        if let Some(h) = req.is_hidden {
            set_doc.insert("is_hidden", h);
        }
        db.collection::<SharedLabItem>("shared_library")
            .update_one(doc! { "id": id.trim() }, doc! { "$set": set_doc })
            .await?;
        state.cache.invalidate_library().await;
    } else {
        if let Some(pub_flag) = req.is_published {
            set_doc.insert("is_published", pub_flag);
        }
        db.collection::<Exam>("exams")
            .update_one(doc! { "id": id.trim() }, doc! { "$set": set_doc })
            .await?;
        state.cache.invalidate_public_exams().await;
    }

    record_admin_audit(
        &db,
        &auth.user,
        "ADMIN_CONTENT_UPDATE",
        &kind,
        Some(id.clone()),
        if req.reason.trim().is_empty() {
            "Cập nhật kiểm duyệt nội dung"
        } else {
            req.reason.trim()
        },
        json!({ "is_published": req.is_published, "is_verified": req.is_verified, "is_hidden": req.is_hidden }),
    )
    .await;

    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mute_duration_presets_and_rbac_hierarchy() {
        let now = 1_700_000_000_000_i64;
        let (u15, perm15) = resolve_mute_duration_ms("15m", now).unwrap();
        assert_eq!(u15, now + 15 * 60 * 1000);
        assert!(!perm15);

        let (u24, _) = resolve_mute_duration_ms("24h", now).unwrap();
        assert_eq!(u24, now + 24 * 3600 * 1000);

        let (up, is_perm) = resolve_mute_duration_ms("permanent", now).unwrap();
        assert!(up > now);
        assert!(is_perm);

        assert_eq!(resolve_mute_duration_ms("unmute", now).unwrap(), (0, false));
        assert!(resolve_mute_duration_ms("invalid_preset", now).is_err());

        // Strict 5-tier RBAC ordering
        assert!(Role::SuperAdmin.rank() > Role::Admin.rank());
        assert!(Role::Admin.rank() > Role::Moderator.rank());
        assert!(Role::Moderator.rank() > Role::Teacher.rank());
        assert!(Role::Teacher.rank() > Role::Student.rank());
    }

    #[test]
    fn economy_rebase_scales_inflated_accounts_without_touching_normal_learners() {
        // Normal learner with 2,500 MLC -> untouched!
        assert_eq!(
            compute_rebased_balance(2_500, 50_000, 0.01, 50_000, Some(100_000)),
            2_500
        );
        // Inflated account with 9,918,109 MLC -> scaled transparently & capped cleanly
        let rebased = compute_rebased_balance(9_918_109, 50_000, 0.005, 50_000, Some(100_000));
        assert_eq!(rebased, 99_341);
        assert!(rebased <= 100_000 && rebased >= 50_000);
    }
}
