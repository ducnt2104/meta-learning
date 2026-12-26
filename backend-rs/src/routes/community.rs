//! Phase 3 Community Hub & Two-Way Consent State Machine:
//! - Public Classrooms Discovery (`GET /api/public/classes`)
//! - Owner Classroom Disband with exact-name confirmation (`POST /api/classes/{id}/disband`)
//! - Two-Way Consent State Machine (`membership_requests`):
//!   `PENDING_INVITEE | PENDING_APPROVAL | ACCEPTED | DECLINED | EXPIRED | REVOKED`
//!   - `POST /api/community/invites`
//!   - `POST /api/community/join-requests`
//!   - `GET  /api/community/requests`
//!   - `POST /api/community/requests/{id}/respond`

use crate::auth::{normalize_email, normalize_username, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::matching::normalize_vn;
use crate::models::{now_iso, ClassJoinMode, Classroom, NotificationKind, Role, User};
use crate::models_v3::{ChatChannelDoc, MembershipRequestDoc, RoomAuditLogDoc};
use crate::pagination::compute_total_pages;
use crate::realtime::RealtimeEvent;
use crate::routes::classroom::{can_manage_class, push_notifications};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use mongodb::Database;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

pub const REQUEST_TTL_MS: i64 = 7 * 24 * 60 * 60 * 1000; // 7 days

// =========================================================================
// PURE TWO-WAY CONSENT STATE MACHINE & HELPERS (UNIT-TESTED)
// =========================================================================

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConsentTransitionError {
    Expired,
    AlreadyDecided,
    InvalidAction,
    Forbidden(&'static str),
}

/// Evaluates an action (`ACCEPT` | `DECLINE` | `REVOKE`) against a membership request.
/// Strictly enforces two-way consent:
/// - `PENDING_INVITEE`: ONLY `user_id` (invitee) may `ACCEPT` or `DECLINE`;
///   ONLY `inviter_id`, target OWNER/MODERATOR, or `ADMIN` may `REVOKE`.
/// - `PENDING_APPROVAL`: ONLY target OWNER/MODERATOR or `ADMIN` may `ACCEPT` or `DECLINE`;
///   ONLY `user_id` (requester) or `ADMIN` may `REVOKE`.
#[allow(clippy::too_many_arguments)]
pub fn evaluate_consent_transition(
    current_status: &str,
    expires_at_ms: i64,
    now_ms: i64,
    raw_action: &str,
    is_target_user: bool,
    is_inviter: bool,
    is_target_manager: bool,
    is_admin: bool,
) -> Result<&'static str, ConsentTransitionError> {
    let status = current_status.trim().to_ascii_uppercase();
    if status == "EXPIRED" {
        return Err(ConsentTransitionError::Expired);
    }
    if status != "PENDING_INVITEE" && status != "PENDING_APPROVAL" {
        return Err(ConsentTransitionError::AlreadyDecided);
    }
    if now_ms > expires_at_ms {
        return Err(ConsentTransitionError::Expired);
    }

    let action = raw_action.trim().to_ascii_uppercase();
    match (status.as_str(), action.as_str()) {
        ("PENDING_INVITEE", "ACCEPT") => {
            if is_target_user {
                Ok("ACCEPTED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ người được mời mới có quyền chấp nhận lời mời này.",
                ))
            }
        }
        ("PENDING_INVITEE", "DECLINE") => {
            if is_target_user {
                Ok("DECLINED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ người được mời mới có quyền từ chối lời mời này.",
                ))
            }
        }
        ("PENDING_INVITEE", "REVOKE") => {
            if is_inviter || is_target_manager || is_admin {
                Ok("REVOKED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ người gửi lời mời hoặc quản trị lớp/phòng mới có quyền thu hồi lời mời.",
                ))
            }
        }
        ("PENDING_APPROVAL", "ACCEPT") => {
            if is_target_manager || is_admin {
                Ok("ACCEPTED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ chủ phòng/giáo viên hoặc quản trị viên mới có quyền duyệt yêu cầu tham gia.",
                ))
            }
        }
        ("PENDING_APPROVAL", "DECLINE") => {
            if is_target_manager || is_admin {
                Ok("DECLINED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ chủ phòng/giáo viên hoặc quản trị viên mới có quyền từ chối yêu cầu tham gia.",
                ))
            }
        }
        ("PENDING_APPROVAL", "REVOKE") => {
            if is_target_user || is_admin {
                Ok("REVOKED")
            } else {
                Err(ConsentTransitionError::Forbidden(
                    "Chỉ người gửi yêu cầu mới có quyền hủy yêu cầu tham gia.",
                ))
            }
        }
        _ => Err(ConsentTransitionError::InvalidAction),
    }
}

pub fn normalize_target_kind(raw: &str) -> AppResult<&'static str> {
    match raw.trim().to_ascii_uppercase().as_str() {
        "CLASS" | "CLASSROOM" => Ok("CLASS"),
        "CHAT_ROOM" | "ROOM" | "GROUP" | "STUDY_ROOM" => Ok("CHAT_ROOM"),
        _ => Err(AppError::validation(
            "INVALID_TARGET_KIND",
            "Loại mục tiêu không hợp lệ (chỉ hỗ trợ CLASS hoặc CHAT_ROOM).",
        )),
    }
}

pub fn normalize_room_join_mode(raw: &str) -> Option<&'static str> {
    match raw.trim().to_ascii_uppercase().as_str() {
        "OPEN" | "AUTO_JOIN" => Some("OPEN"),
        "APPROVAL" | "APPROVAL_REQUIRED" => Some("APPROVAL"),
        "INVITE_ONLY" | "INVITE" => Some("INVITE_ONLY"),
        _ => None,
    }
}

/// Validates exact trimmed name match before disbanding a class or chat room.
pub fn validate_disband_confirm_name(actual_name: &str, confirm_name: &str) -> AppResult<()> {
    let expected = actual_name.trim();
    let provided = confirm_name.trim();
    if expected.is_empty() || provided != expected {
        return Err(AppError::validation(
            "CONFIRM_NAME_MISMATCH",
            "Tên xác nhận không khớp chính xác. Vui lòng nhập đúng tên để giải tán.",
        ));
    }
    Ok(())
}

/// Persists a room/class moderation audit log entry into `room_audit_logs`.
#[allow(clippy::too_many_arguments)]
pub async fn record_room_audit_log(
    db: &Database,
    channel_id: &str,
    target_kind: &str,
    actor: &User,
    action: &str,
    target_user_id: Option<String>,
    target_user_name: Option<String>,
    reason: &str,
    details: serde_json::Value,
) {
    let entry = RoomAuditLogDoc {
        id: Uuid::new_v4().to_string(),
        channel_id: channel_id.to_string(),
        target_kind: target_kind.to_string(),
        actor_id: actor.id.clone(),
        actor_name: actor.full_name.clone(),
        action: action.to_string(),
        target_user_id,
        target_user_name,
        reason: reason.trim().chars().take(400).collect(),
        details,
        created_at: now_iso(),
        created_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    let _ = db
        .collection::<RoomAuditLogDoc>("room_audit_logs")
        .insert_one(entry)
        .await;
}

/// Resolves a user by `id`, normalized `username`, or normalized `email`.
pub async fn resolve_user_by_identifier(db: &Database, identifier: &str) -> AppResult<User> {
    let raw = identifier.trim();
    if raw.is_empty() {
        return Err(AppError::bad_request(
            "Vui lòng nhập tên đăng nhập, email hoặc ID người dùng.",
        ));
    }
    let uname = normalize_username(raw);
    let email = normalize_email(raw);
    db.collection::<User>("users")
        .find_one(doc! {
            "$or": [
                { "id": raw },
                { "username": &uname },
                { "email": &email },
            ]
        })
        .await?
        .ok_or_else(|| {
            AppError::not_found(
                "Không tìm thấy tài khoản khớp với tên đăng nhập/email/ID đã nhập.",
            )
        })
}

fn subject_filter_regex(subject: &str) -> String {
    let norm = normalize_vn(subject);
    if norm == "vat li" || norm == "vat ly" {
        r"v[aăâàáạảãằắặẳẵầấậẩẫ]t\s*l[iíìỉĩịyýỳỷỹỵ]".to_string()
    } else {
        regex::escape(subject.trim())
    }
}

fn is_chat_room_manager(ch: &ChatChannelDoc, user: &User) -> bool {
    user.role == Role::Admin
        || ch.owner_id.as_deref() == Some(user.id.as_str())
        || ch.moderator_ids.iter().any(|m| m == &user.id)
}

fn is_chat_room_member(ch: &ChatChannelDoc, user_id: &str) -> bool {
    ch.owner_id.as_deref() == Some(user_id)
        || ch.moderator_ids.iter().any(|m| m == user_id)
        || ch.member_ids.iter().any(|m| m == user_id)
}

// =========================================================================
// 1. PUBLIC CLASSROOMS DISCOVERY (`GET /api/public/classes`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct PublicClassesQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default, alias = "joinMode")]
    pub join_mode: Option<String>,
    #[serde(default)]
    pub sort: Option<String>,
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicClassItem {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub grade: String,
    pub description: String,
    pub teacher_id: String,
    pub teacher_name: String,
    pub member_count: usize,
    pub join_mode: String,
    pub is_public: bool,
    pub created_at: String,
    pub my_membership_status: String,
}

/// `GET /api/public/classes?q=&subject=&grade=&joinMode=&sort=popular|newest&page=1&limit=12`
pub async fn list_public_classes(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: HeaderMap,
    Query(q): Query<PublicClassesQuery>,
) -> AppResult<Response> {
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(12).clamp(1, 50);
    let skip = (page - 1).saturating_mul(limit);

    let q_str = q.q.as_deref().unwrap_or("").trim().to_string();
    let subj_str = q.subject.as_deref().unwrap_or("").trim().to_string();
    let grade_str = q.grade.as_deref().unwrap_or("").trim().to_string();
    let jm_opt = q
        .join_mode
        .as_deref()
        .and_then(ClassJoinMode::from_str_flex);
    let sort_mode = q
        .sort
        .as_deref()
        .unwrap_or("popular")
        .trim()
        .to_ascii_lowercase();

    let is_anon = opt_auth.0.is_none();
    let cache_key = format!(
        "pc|q={}|s={}|g={}|jm={:?}|sort={sort_mode}|p={page}|l={limit}",
        normalize_vn(&q_str),
        normalize_vn(&subj_str),
        grade_str.to_ascii_lowercase(),
        jm_opt
    );

    if is_anon {
        if let Some(cached) = state.cache.public_classes_list.get(&cache_key).await {
            state.cache.record_hit();
            return Ok(json_response_with_etag(
                &headers,
                &cached,
                CachePolicy::PUBLIC_DISCOVERY,
                Some("HIT"),
            ));
        }
        state.cache.record_miss();
    }

    let db = state.db.get().await?;
    let mut filter = doc! {
        "is_public": true,
        "is_disbanded": { "$ne": true },
    };
    if !subj_str.is_empty() && !subj_str.eq_ignore_ascii_case("all") {
        let pattern = subject_filter_regex(&subj_str);
        filter.insert("subject", doc! { "$regex": pattern, "$options": "i" });
    }
    if !grade_str.is_empty() && !grade_str.eq_ignore_ascii_case("all") {
        filter.insert(
            "grade",
            doc! { "$regex": regex::escape(&grade_str), "$options": "i" },
        );
    }
    if let Some(jm) = jm_opt {
        let jm_vals = match jm {
            ClassJoinMode::AutoJoin => vec!["AUTO_JOIN", "OPEN"],
            ClassJoinMode::ApprovalRequired => vec!["APPROVAL_REQUIRED", "APPROVAL"],
            ClassJoinMode::InviteOnly => vec!["INVITE_ONLY"],
        };
        filter.insert("join_mode", doc! { "$in": jm_vals });
    }
    if !q_str.is_empty() {
        let re = doc! { "$regex": regex::escape(&q_str), "$options": "i" };
        filter.insert(
            "$or",
            vec![
                doc! { "name": re.clone() },
                doc! { "description": re.clone() },
                doc! { "subject": re.clone() },
                doc! { "teacher_name": re.clone() },
                doc! { "join_code": re },
            ],
        );
    }

    let col = db.collection::<mongodb::bson::Document>("classes");
    let total = col.count_documents(filter.clone()).await?;

    let sort_stage = if sort_mode == "newest" {
        doc! { "created_at": -1, "id": -1 }
    } else {
        doc! { "computed_member_count": -1, "created_at": -1 }
    };

    let pipeline = vec![
        doc! { "$match": filter },
        doc! {
            "$addFields": {
                "computed_member_count": {
                    "$add": [
                        1_i32,
                        { "$size": { "$ifNull": ["$student_ids", []] } },
                        { "$size": { "$ifNull": ["$co_teacher_ids", []] } }
                    ]
                }
            }
        },
        doc! { "$sort": sort_stage },
        doc! { "$skip": skip as i64 },
        doc! { "$limit": limit as i64 },
    ];

    let raw_docs = col
        .aggregate(pipeline)
        .await?
        .try_collect::<Vec<mongodb::bson::Document>>()
        .await?;

    let mut classes: Vec<Classroom> = Vec::with_capacity(raw_docs.len());
    for d in raw_docs {
        if let Ok(c) = mongodb::bson::from_document::<Classroom>(d) {
            classes.push(c);
        }
    }

    // Batch-load caller's pending invites/requests in ONE query (zero N+1!)
    let mut pending_status_map: HashMap<String, String> = HashMap::new();
    if let Some(ref user) = opt_auth.0 {
        if !classes.is_empty() {
            let class_ids: Vec<String> = classes.iter().map(|c| c.id.clone()).collect();
            let now_ms = chrono::Utc::now().timestamp_millis();
            if let Ok(cur) = db
                .collection::<MembershipRequestDoc>("membership_requests")
                .find(doc! {
                    "target_kind": "CLASS",
                    "target_id": { "$in": &class_ids },
                    "user_id": &user.id,
                    "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                    "expires_at_ms": { "$gt": now_ms },
                })
                .await
            {
                if let Ok(reqs) = cur.try_collect::<Vec<_>>().await {
                    for r in reqs {
                        // Prefer PENDING_INVITEE over PENDING_APPROVAL if both somehow existed
                        pending_status_map
                            .entry(r.target_id)
                            .and_modify(|existing| {
                                if r.status == "PENDING_INVITEE" {
                                    *existing = r.status.clone();
                                }
                            })
                            .or_insert(r.status);
                    }
                }
            }
        }
    }

    let items: Vec<PublicClassItem> = classes
        .into_iter()
        .map(|c| {
            let my_status = match opt_auth.0.as_ref() {
                None => "NONE".to_string(),
                Some(u) => {
                    if c.teacher_id == u.id {
                        "OWNER".to_string()
                    } else if c.co_teacher_ids.iter().any(|id| id == &u.id) {
                        "MODERATOR".to_string()
                    } else if c.banned_student_ids.iter().any(|id| id == &u.id) {
                        "BANNED".to_string()
                    } else if c.student_ids.iter().any(|id| id == &u.id) {
                        "MEMBER".to_string()
                    } else if let Some(st) = pending_status_map.get(&c.id) {
                        st.clone()
                    } else if c.pending_student_ids.iter().any(|id| id == &u.id) {
                        "PENDING_APPROVAL".to_string()
                    } else {
                        "NONE".to_string()
                    }
                }
            };
            let member_count = 1 + c.student_ids.len() + c.co_teacher_ids.len();
            PublicClassItem {
                id: c.id,
                name: c.name,
                subject: c.subject,
                grade: c.grade,
                description: c.description,
                teacher_id: c.teacher_id,
                teacher_name: c.teacher_name,
                member_count,
                join_mode: c.join_mode.as_community_str().to_string(),
                is_public: c.is_public,
                created_at: c.created_at,
                my_membership_status: my_status,
            }
        })
        .collect();

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;
    let payload = json!({
        "items": items,
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    });

    if is_anon {
        state
            .cache
            .public_classes_list
            .insert(cache_key, payload.clone())
            .await;
        Ok(json_response_with_etag(
            &headers,
            &payload,
            CachePolicy::PUBLIC_DISCOVERY,
            Some("MISS"),
        ))
    } else {
        Ok(json_response_with_etag(
            &headers,
            &payload,
            CachePolicy::PRIVATE_REVALIDATE,
            Some("BYPASS"),
        ))
    }
}

// =========================================================================
// 2. OWNER CLASSROOM DISBAND (`POST /api/classes/{id}/disband`)
// =========================================================================

#[derive(Deserialize)]
pub struct DisbandRequest {
    pub confirm_name: String,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/classes/{id}/disband` — OWNER or ADMIN only, requires exact trimmed class name confirmation.
pub async fn disband_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<DisbandRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let c = col
        .find_one(doc! { "id": class_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;

    if c.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "OWNER_REQUIRED",
            "Chỉ giáo viên chủ nhiệm (OWNER) hoặc quản trị viên mới có quyền giải tán lớp học.",
        ));
    }
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã được giải tán trước đó.",
        ));
    }
    validate_disband_confirm_name(&c.name, &req.confirm_name)?;

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    col.update_one(
        doc! { "id": &c.id },
        doc! {
            "$set": {
                "is_disbanded": true,
                "is_public": false,
                "disbanded_at": &now,
                "updated_at": &now,
            }
        },
    )
    .await?;

    // Also mark linked classroom chat channel as disbanded if present
    let class_ch_id = format!("class:{}", c.id);
    let _ = db
        .collection::<ChatChannelDoc>("chat_channels")
        .update_one(
            doc! { "id": &class_ch_id },
            doc! {
                "$set": {
                    "is_disbanded": true,
                    "is_public": false,
                    "disbanded_at": &now,
                }
            },
        )
        .await;

    // Revoke any open invites/join requests targeting this class
    let _ = db
        .collection::<MembershipRequestDoc>("membership_requests")
        .update_many(
            doc! {
                "target_kind": "CLASS",
                "target_id": &c.id,
                "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
            },
            doc! {
                "$set": {
                    "status": "REVOKED",
                    "decided_by": &auth.user.id,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;

    record_room_audit_log(
        &db,
        &class_ch_id,
        "CLASS",
        &auth.user,
        "DISBAND",
        None,
        None,
        &req.reason,
        json!({ "class_id": c.id, "class_name": c.name }),
    )
    .await;

    let mut recipients: Vec<String> = c.student_ids.clone();
    recipients.extend(c.co_teacher_ids.clone());
    recipients.retain(|uid| uid != &auth.user.id);

    push_notifications(
        &db,
        &recipients,
        NotificationKind::CommunityDisbanded,
        &format!("Lớp học {} đã giải tán", c.name),
        &format!(
            "Giáo viên {} đã giải tán lớp học {}.",
            auth.user.full_name, c.name
        ),
        Some("/community?tab=classes".to_string()),
    )
    .await;

    let ev = RealtimeEvent::new(
        "community:disbanded",
        Some(class_ch_id.clone()),
        json!({
            "target_kind": "CLASS",
            "target_id": c.id,
            "class_id": c.id,
            "channel_id": class_ch_id,
            "name": c.name,
            "disbanded_at": now,
            "actor_id": auth.user.id,
        }),
    );
    state.realtime.publish_room(&class_ch_id, ev.clone());
    state.realtime.push_users(&recipients, ev);
    state.cache.invalidate_public_classes().await;

    Ok(Json(json!({
        "ok": true,
        "disbanded": true,
        "class_id": c.id,
        "disbanded_at": now,
    })))
}

// =========================================================================
// 3. TWO-WAY CONSENT INVITE CREATION (SHARED HELPER + REST ENDPOINT)
// =========================================================================

#[derive(Deserialize)]
pub struct CreateInviteRequest {
    pub target_kind: String,
    pub target_id: String,
    pub identifier: String,
    #[serde(default)]
    pub message: Option<String>,
}

/// Core Two-Way Consent invite creation reused by:
/// - `POST /api/community/invites`
/// - `POST /api/classes/{id}/add-student` & `POST /api/classes/{id}/students`
/// - `POST /api/chat/rooms` (`invite_identifiers`)
pub async fn create_invite_inner(
    state: &AppState,
    db: &Database,
    inviter: &User,
    target_kind_raw: &str,
    target_id_raw: &str,
    identifier: &str,
    message: Option<String>,
) -> AppResult<(MembershipRequestDoc, User)> {
    let target_kind = normalize_target_kind(target_kind_raw)?;
    let target_id = target_id_raw.trim();
    if target_id.is_empty() {
        return Err(AppError::bad_request("Thiếu mã lớp học hoặc phòng trò chuyện."));
    }

    let invitee = resolve_user_by_identifier(db, identifier).await?;
    if !invitee.is_active {
        return Err(AppError::bad_request(
            "Tài khoản người được mời hiện đang bị khóa.",
        ));
    }
    if invitee.id == inviter.id {
        return Err(AppError::bad_request("Không thể tự gửi lời mời cho chính mình."));
    }

    let target_name = match target_kind {
        "CLASS" => {
            let c = db
                .collection::<Classroom>("classes")
                .find_one(doc! { "id": target_id })
                .await?
                .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
            if c.is_disbanded {
                return Err(AppError::gone(
                    "CLASS_DISBANDED",
                    "Lớp học này đã giải tán.",
                ));
            }
            if !can_manage_class(&c, inviter) {
                return Err(AppError::forbidden(
                    "FORBIDDEN",
                    "Chỉ giáo viên phụ trách, đồng giáo viên hoặc quản trị viên mới có quyền gửi lời mời vào lớp.",
                ));
            }
            if c.banned_student_ids.iter().any(|id| id == &invitee.id) {
                return Err(AppError::forbidden(
                    "BANNED",
                    "Người dùng này đang bị chặn khỏi lớp học. Vui lòng gỡ chặn trước khi mời.",
                ));
            }
            if c.teacher_id == invitee.id
                || c.co_teacher_ids.iter().any(|id| id == &invitee.id)
                || c.student_ids.iter().any(|id| id == &invitee.id)
            {
                return Err(AppError::conflict_code(
                    "ALREADY_MEMBER",
                    "Người dùng này đã là thành viên của lớp học.",
                ));
            }
            c.name
        }
        "CHAT_ROOM" => {
            let ch = db
                .collection::<ChatChannelDoc>("chat_channels")
                .find_one(doc! { "id": target_id })
                .await?
                .ok_or_else(|| AppError::not_found("Không tìm thấy phòng trò chuyện."))?;
            if ch.is_disbanded {
                return Err(AppError::gone(
                    "ROOM_DISBANDED",
                    "Phòng trò chuyện này đã giải tán.",
                ));
            }
            // Note: Managers/owners CAN invite users into private (`is_public == false`) rooms/classes!
            // Privacy guard (`validate_public_join_target`) applies ONLY to public self-join (`create_join_request`).
            if !matches!(ch.kind.as_str(), "group" | "study_room") {
                return Err(AppError::bad_request(
                    "Chỉ có thể gửi lời mời vào nhóm chat tự tạo hoặc phòng học tập trung.",
                ));
            }
            if !is_chat_room_manager(&ch, inviter) {
                return Err(AppError::forbidden(
                    "FORBIDDEN",
                    "Chỉ chủ phòng hoặc phó quản trị mới có quyền mời thành viên.",
                ));
            }
            if ch.banned_users.iter().any(|b| b.user_id == invitee.id) {
                return Err(AppError::forbidden(
                    "BANNED",
                    "Người dùng này đang bị chặn khỏi phòng trò chuyện. Vui lòng gỡ chặn trước.",
                ));
            }
            if is_chat_room_member(&ch, &invitee.id) {
                return Err(AppError::conflict_code(
                    "ALREADY_MEMBER",
                    "Người dùng này đã là thành viên của phòng.",
                ));
            }
            ch.name
        }
        _ => unreachable!(),
    };

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let req_col = db.collection::<MembershipRequestDoc>("membership_requests");

    // Auto-expire any stale pending invite/request for this (target, user) pair before duplicate check
    let _ = req_col
        .update_many(
            doc! {
                "target_kind": target_kind,
                "target_id": target_id,
                "user_id": &invitee.id,
                "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                "expires_at_ms": { "$lte": now_ms },
            },
            doc! {
                "$set": {
                    "status": "EXPIRED",
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;

    let dup = req_col
        .find_one(doc! {
            "target_kind": target_kind,
            "target_id": target_id,
            "user_id": &invitee.id,
            "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
            "expires_at_ms": { "$gt": now_ms },
        })
        .await?;
    if let Some(existing) = dup {
        if existing.status == "PENDING_INVITEE" {
            return Err(AppError::conflict_code(
                "DUPLICATE_PENDING_INVITE",
                "Đã có một lời mời đang chờ người dùng này xác nhận.",
            ));
        }
        return Err(AppError::conflict_code(
            "PENDING_REQUEST_EXISTS",
            "Người dùng này đã gửi yêu cầu tham gia trước đó. Bạn có thể duyệt ngay trong mục Yêu cầu chờ duyệt.",
        ));
    }

    let clean_msg = message
        .map(|m| m.trim().chars().take(300).collect::<String>())
        .filter(|s| !s.is_empty());

    let doc_item = MembershipRequestDoc {
        id: Uuid::new_v4().to_string(),
        target_kind: target_kind.to_string(),
        target_id: target_id.to_string(),
        target_name: target_name.clone(),
        inviter_id: inviter.id.clone(),
        inviter_name: inviter.full_name.clone(),
        user_id: invitee.id.clone(),
        user_name: invitee.full_name.clone(),
        direction: "INVITE".to_string(),
        status: "PENDING_INVITEE".to_string(),
        message: clean_msg,
        decided_by: None,
        created_at: now.clone(),
        updated_at: now,
        created_at_ms: now_ms,
        updated_at_ms: now_ms,
        expires_at_ms: now_ms + REQUEST_TTL_MS,
    };

    req_col.insert_one(&doc_item).await?;

    let target_label = if target_kind == "CLASS" {
        "lớp học"
    } else {
        "phòng trò chuyện"
    };
    push_notifications(
        db,
        std::slice::from_ref(&invitee.id),
        NotificationKind::CommunityInvite,
        &format!("Lời mời tham gia {target_label} {target_name}"),
        &format!(
            "{} đã mời bạn tham gia {target_label} {target_name}. Hãy xác nhận trong mục Lời mời & Yêu cầu.",
            inviter.full_name
        ),
        Some("/community?tab=requests".to_string()),
    )
    .await;

    state.realtime.push_user(
        &invitee.id,
        RealtimeEvent::new(
            "community:request_created",
            None,
            json!({ "request": &doc_item }),
        ),
    );

    Ok((doc_item, invitee))
}

/// `POST /api/community/invites`
pub async fn create_invite(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateInviteRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (created, invitee) = create_invite_inner(
        &state,
        &db,
        &auth.user,
        &req.target_kind,
        &req.target_id,
        &req.identifier,
        req.message,
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "invited": true,
        "request": created,
        "invitee": {
            "id": invitee.id,
            "username": invitee.username,
            "full_name": invitee.full_name,
        }
    })))
}

// =========================================================================
// 4. JOIN REQUESTS (`POST /api/community/join-requests`)
// =========================================================================

#[derive(Deserialize)]
pub struct CreateJoinRequestBody {
    pub target_kind: String,
    pub target_id: String,
    #[serde(default)]
    pub message: Option<String>,
}

/// Ensures private (`is_public == false`) classrooms and chat rooms cannot be joined via public
/// `POST /api/community/join-requests` (prevents bypassing `join_code` or invite-only privacy).
pub fn validate_public_join_target(is_public: bool, target_kind: &str) -> AppResult<()> {
    if !is_public {
        let label = if target_kind == "CLASS" {
            "Lớp học"
        } else {
            "Phòng trò chuyện"
        };
        return Err(AppError::forbidden(
            "PRIVATE_TARGET",
            format!("{label} này ở chế độ riêng tư và không thể tự tham gia công khai."),
        ));
    }
    Ok(())
}

/// `POST /api/community/join-requests`
pub async fn create_join_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateJoinRequestBody>,
) -> AppResult<Json<serde_json::Value>> {
    let target_kind = normalize_target_kind(&req.target_kind)?;
    let target_id = req.target_id.trim();
    if target_id.is_empty() {
        return Err(AppError::bad_request("Thiếu mã lớp học hoặc phòng trò chuyện."));
    }

    let db = state.db.get().await?;
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let (target_name, join_mode_str, manager_ids) = match target_kind {
        "CLASS" => {
            let c = db
                .collection::<Classroom>("classes")
                .find_one(doc! { "id": target_id })
                .await?
                .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
            if c.is_disbanded {
                return Err(AppError::gone(
                    "CLASS_DISBANDED",
                    "Lớp học này đã giải tán.",
                ));
            }
            validate_public_join_target(c.is_public, "CLASS")?;
            if c.banned_student_ids.iter().any(|id| id == &auth.user.id) {
                return Err(AppError::forbidden(
                    "BANNED",
                    "Bạn đã bị chặn tham gia lớp học này.",
                ));
            }
            if c.teacher_id == auth.user.id
                || c.co_teacher_ids.iter().any(|id| id == &auth.user.id)
                || c.student_ids.iter().any(|id| id == &auth.user.id)
            {
                return Err(AppError::conflict_code(
                    "ALREADY_MEMBER",
                    "Bạn đã là thành viên của lớp học này.",
                ));
            }
            let mut mgrs = vec![c.teacher_id.clone()];
            mgrs.extend(c.co_teacher_ids.clone());
            (
                c.name,
                c.join_mode.as_community_str().to_string(),
                mgrs,
            )
        }
        "CHAT_ROOM" => {
            let ch = db
                .collection::<ChatChannelDoc>("chat_channels")
                .find_one(doc! { "id": target_id })
                .await?
                .ok_or_else(|| AppError::not_found("Không tìm thấy phòng trò chuyện."))?;
            if ch.is_disbanded {
                return Err(AppError::gone(
                    "ROOM_DISBANDED",
                    "Phòng trò chuyện này đã giải tán.",
                ));
            }
            validate_public_join_target(ch.is_public, "CHAT_ROOM")?;
            if !matches!(ch.kind.as_str(), "group" | "study_room") {
                return Err(AppError::bad_request(
                    "Loại kênh này không hỗ trợ yêu cầu tham gia.",
                ));
            }
            if ch.banned_users.iter().any(|b| b.user_id == auth.user.id) {
                return Err(AppError::forbidden(
                    "BANNED",
                    "Bạn đã bị chặn khỏi phòng trò chuyện này.",
                ));
            }
            if is_chat_room_member(&ch, &auth.user.id) {
                return Err(AppError::conflict_code(
                    "ALREADY_MEMBER",
                    "Bạn đã là thành viên của phòng này.",
                ));
            }
            let mut mgrs = Vec::new();
            if let Some(ref oid) = ch.owner_id {
                mgrs.push(oid.clone());
            }
            mgrs.extend(ch.moderator_ids.clone());
            let jm = normalize_room_join_mode(&ch.join_mode)
                .unwrap_or("OPEN")
                .to_string();
            (ch.name, jm, mgrs)
        }
        _ => unreachable!(),
    };

    match join_mode_str.as_str() {
        "OPEN" => {
            if target_kind == "CLASS" {
                db.collection::<Classroom>("classes")
                    .update_one(
                        doc! { "id": target_id },
                        doc! {
                            "$addToSet": { "student_ids": &auth.user.id },
                            "$pull": { "pending_student_ids": &auth.user.id },
                            "$set": { "updated_at": &now },
                        },
                    )
                    .await?;
                state.cache.invalidate_public_classes().await;
            } else {
                db.collection::<ChatChannelDoc>("chat_channels")
                    .update_one(
                        doc! { "id": target_id },
                        doc! {
                            "$addToSet": { "member_ids": &auth.user.id },
                        },
                    )
                    .await?;
                state.realtime.publish_room(
                    target_id,
                    RealtimeEvent::new(
                        "chat:room_updated",
                        Some(target_id.to_string()),
                        json!({
                            "channel_id": target_id,
                            "joined_user_id": auth.user.id,
                        }),
                    ),
                );
            }
            Ok(Json(json!({
                "ok": true,
                "joined": true,
                "status": "ACCEPTED",
                "target_kind": target_kind,
                "target_id": target_id,
            })))
        }
        "INVITE_ONLY" => Err(AppError::forbidden(
            "INVITE_ONLY",
            "Lớp/phòng này chỉ cho phép tham gia qua lời mời trực tiếp. Nếu đã có lời mời, hãy chấp nhận trong mục Lời mời & Yêu cầu.",
        )),
        _ => {
            // APPROVAL mode
            let req_col = db.collection::<MembershipRequestDoc>("membership_requests");
            // Expire any stale pending docs for this pair first
            let _ = req_col
                .update_many(
                    doc! {
                        "target_kind": target_kind,
                        "target_id": target_id,
                        "user_id": &auth.user.id,
                        "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                        "expires_at_ms": { "$lte": now_ms },
                    },
                    doc! {
                        "$set": {
                            "status": "EXPIRED",
                            "updated_at": &now,
                            "updated_at_ms": now_ms,
                        }
                    },
                )
                .await;

            let existing = req_col
                .find_one(doc! {
                    "target_kind": target_kind,
                    "target_id": target_id,
                    "user_id": &auth.user.id,
                    "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                    "expires_at_ms": { "$gt": now_ms },
                })
                .await?;
            if let Some(ex) = existing {
                if ex.status == "PENDING_INVITEE" {
                    return Err(AppError::conflict_code(
                        "INVITE_ALREADY_PENDING",
                        "Bạn đã có lời mời tham gia lớp/phòng này. Hãy vào mục Lời mời & Yêu cầu để chấp nhận ngay.",
                    ));
                }
                return Err(AppError::conflict_code(
                    "DUPLICATE_PENDING_REQUEST",
                    "Bạn đã gửi yêu cầu tham gia trước đó và đang chờ duyệt.",
                ));
            }

            let clean_msg = req
                .message
                .map(|m| m.trim().chars().take(300).collect::<String>())
                .filter(|s| !s.is_empty());

            let doc_item = MembershipRequestDoc {
                id: Uuid::new_v4().to_string(),
                target_kind: target_kind.to_string(),
                target_id: target_id.to_string(),
                target_name: target_name.clone(),
                inviter_id: auth.user.id.clone(),
                inviter_name: auth.user.full_name.clone(),
                user_id: auth.user.id.clone(),
                user_name: auth.user.full_name.clone(),
                direction: "REQUEST".to_string(),
                status: "PENDING_APPROVAL".to_string(),
                message: clean_msg,
                decided_by: None,
                created_at: now.clone(),
                updated_at: now.clone(),
                created_at_ms: now_ms,
                updated_at_ms: now_ms,
                expires_at_ms: now_ms + REQUEST_TTL_MS,
            };

            req_col.insert_one(&doc_item).await?;

            if target_kind == "CLASS" {
                let _ = db
                    .collection::<Classroom>("classes")
                    .update_one(
                        doc! { "id": target_id },
                        doc! {
                            "$addToSet": { "pending_student_ids": &auth.user.id },
                            "$set": { "updated_at": &now },
                        },
                    )
                    .await;
            }

            push_notifications(
                &db,
                &manager_ids,
                NotificationKind::ClassJoinRequest,
                &format!("Yêu cầu tham gia {target_name}"),
                &format!(
                    "{} đã gửi yêu cầu tham gia {target_name}.",
                    auth.user.full_name
                ),
                Some("/community?tab=requests".to_string()),
            )
            .await;

            state.realtime.push_users(
                &manager_ids,
                RealtimeEvent::new(
                    "community:request_created",
                    None,
                    json!({ "request": &doc_item }),
                ),
            );

            Ok(Json(json!({
                "ok": true,
                "joined": false,
                "status": "PENDING_APPROVAL",
                "request": doc_item,
            })))
        }
    }
}

// =========================================================================
// 5. LIST REQUESTS & RESPOND (`GET /api/community/requests`, `POST .../respond`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct ListRequestsQuery {
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub target_kind: Option<String>,
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

async fn load_managed_target_ids(db: &Database, user: &User) -> AppResult<(Vec<String>, Vec<String>)> {
    let (class_docs, room_docs) = tokio::try_join!(
        async {
            let cur = db
                .collection::<mongodb::bson::Document>("classes")
                .find(doc! {
                    "$or": [
                        { "teacher_id": &user.id },
                        { "co_teacher_ids": &user.id },
                    ]
                })
                .projection(doc! { "id": 1 })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<mongodb::bson::Document>("chat_channels")
                .find(doc! {
                    "$or": [
                        { "owner_id": &user.id },
                        { "moderator_ids": &user.id },
                    ]
                })
                .projection(doc! { "id": 1 })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        }
    )?;

    let class_ids = class_docs
        .into_iter()
        .filter_map(|d| d.get_str("id").ok().map(str::to_string))
        .collect();
    let room_ids = room_docs
        .into_iter()
        .filter_map(|d| d.get_str("id").ok().map(str::to_string))
        .collect();
    Ok((class_ids, room_ids))
}

/// `GET /api/community/requests?scope=all|incoming|outgoing|managed&status=&target_kind=&page=1&limit=20`
pub async fn list_requests(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListRequestsQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<MembershipRequestDoc>("membership_requests");
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    // Auto-transition expired pending requests on read
    let _ = col
        .update_many(
            doc! {
                "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                "expires_at_ms": { "$lte": now_ms },
            },
            doc! {
                "$set": {
                    "status": "EXPIRED",
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;

    let (managed_class_ids, managed_room_ids) = load_managed_target_ids(&db, &auth.user).await?;

    let mut managed_clauses: Vec<mongodb::bson::Document> = Vec::new();
    if auth.user.role == Role::Admin {
        managed_clauses.push(doc! { "direction": "REQUEST" });
    } else {
        if !managed_class_ids.is_empty() {
            managed_clauses.push(doc! {
                "target_kind": "CLASS",
                "target_id": { "$in": &managed_class_ids },
                "direction": "REQUEST",
            });
        }
        if !managed_room_ids.is_empty() {
            managed_clauses.push(doc! {
                "target_kind": "CHAT_ROOM",
                "target_id": { "$in": &managed_room_ids },
                "direction": "REQUEST",
            });
        }
    }

    let incoming_cond = doc! { "user_id": &auth.user.id, "direction": "INVITE" };
    let outgoing_cond = doc! {
        "$or": [
            { "inviter_id": &auth.user.id, "direction": "INVITE" },
            { "user_id": &auth.user.id, "direction": "REQUEST" },
        ]
    };

    let scope = q
        .scope
        .as_deref()
        .unwrap_or("all")
        .trim()
        .to_ascii_lowercase();

    let scope_filter = match scope.as_str() {
        "incoming" => incoming_cond.clone(),
        "outgoing" => outgoing_cond.clone(),
        "managed" => {
            if managed_clauses.is_empty() {
                doc! { "id": "__none__" }
            } else {
                doc! { "$or": managed_clauses.clone() }
            }
        }
        _ => {
            let mut all_or = vec![incoming_cond.clone(), outgoing_cond.clone()];
            all_or.extend(managed_clauses.clone());
            doc! { "$or": all_or }
        }
    };

    let mut and_clauses = vec![scope_filter];
    if let Some(raw_st) = q.status.as_deref().map(str::trim).filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all")) {
        let statuses: Vec<String> = raw_st
            .split(',')
            .map(|s| s.trim().to_ascii_uppercase())
            .filter(|s| !s.is_empty())
            .collect();
        if statuses.len() == 1 {
            and_clauses.push(doc! { "status": &statuses[0] });
        } else if !statuses.is_empty() {
            and_clauses.push(doc! { "status": { "$in": statuses } });
        }
    }
    if let Some(tk) = q
        .target_kind
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        if let Ok(norm_tk) = normalize_target_kind(tk) {
            and_clauses.push(doc! { "target_kind": norm_tk });
        }
    }

    let filter = if and_clauses.len() == 1 {
        and_clauses.into_iter().next().unwrap_or_default()
    } else {
        doc! { "$and": and_clauses }
    };

    // Count actionable pending items for caller's live badge:
    // incoming PENDING_INVITEE + managed PENDING_APPROVAL
    let mut pending_or = vec![doc! {
        "user_id": &auth.user.id,
        "status": "PENDING_INVITEE",
    }];
    for mut clause in managed_clauses {
        clause.insert("status", "PENDING_APPROVAL");
        pending_or.push(clause);
    }
    let pending_filter = doc! { "$or": pending_or };

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(20).clamp(1, 100);
    let skip = (page - 1).saturating_mul(limit);

    let (total_res, pending_res, items_res) = tokio::join!(
        col.count_documents(filter.clone()),
        col.count_documents(pending_filter),
        async {
            let cur = col
                .find(filter)
                .sort(doc! { "created_at_ms": -1 })
                .skip(skip)
                .limit(limit as i64)
                .await?;
            cur.try_collect::<Vec<_>>().await
        }
    );

    let total = total_res?;
    let pending_count = pending_res?;
    let items = items_res?;
    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;

    Ok(Json(json!({
        "items": items,
        "requests": items,
        "pending_count": pending_count,
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    })))
}

#[derive(Deserialize)]
pub struct RespondRequestBody {
    pub action: String, // "ACCEPT" | "DECLINE" | "REVOKE"
}

/// `POST /api/community/requests/{id}/respond`
pub async fn respond_request(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(request_id): Path<String>,
    Json(req): Json<RespondRequestBody>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<MembershipRequestDoc>("membership_requests");
    let mut item = col
        .find_one(doc! { "id": request_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lời mời hoặc yêu cầu này."))?;

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    // Load target metadata for manager RBAC & ban/disband checks
    let (is_target_manager, target_disbanded, target_banned, manager_ids) =
        match item.target_kind.as_str() {
            "CLASS" => {
                let c_opt = db
                    .collection::<Classroom>("classes")
                    .find_one(doc! { "id": &item.target_id })
                    .await?;
                match c_opt {
                    Some(c) => {
                        let is_mgr = can_manage_class(&c, &auth.user);
                        let is_banned = c.banned_student_ids.iter().any(|id| id == &item.user_id);
                        let mut mgrs = vec![c.teacher_id.clone()];
                        mgrs.extend(c.co_teacher_ids.clone());
                        (is_mgr, c.is_disbanded, is_banned, mgrs)
                    }
                    None => (false, true, false, vec![]),
                }
            }
            "CHAT_ROOM" => {
                let ch_opt = db
                    .collection::<ChatChannelDoc>("chat_channels")
                    .find_one(doc! { "id": &item.target_id })
                    .await?;
                match ch_opt {
                    Some(ch) => {
                        let is_mgr = is_chat_room_manager(&ch, &auth.user);
                        let is_banned = ch.banned_users.iter().any(|b| b.user_id == item.user_id);
                        let mut mgrs = Vec::new();
                        if let Some(ref oid) = ch.owner_id {
                            mgrs.push(oid.clone());
                        }
                        mgrs.extend(ch.moderator_ids.clone());
                        (is_mgr, ch.is_disbanded, is_banned, mgrs)
                    }
                    None => (false, true, false, vec![]),
                }
            }
            _ => (false, true, false, vec![]),
        };

    let is_target_user = item.user_id == auth.user.id;
    let is_inviter = item.inviter_id == auth.user.id;
    let is_admin = auth.user.role == Role::Admin;

    let next_status = match evaluate_consent_transition(
        &item.status,
        item.expires_at_ms,
        now_ms,
        &req.action,
        is_target_user,
        is_inviter,
        is_target_manager,
        is_admin,
    ) {
        Ok(st) => st,
        Err(ConsentTransitionError::Expired) => {
            if item.status == "PENDING_INVITEE" || item.status == "PENDING_APPROVAL" {
                let _ = col
                    .update_one(
                        doc! { "id": &item.id, "status": &item.status },
                        doc! {
                            "$set": {
                                "status": "EXPIRED",
                                "updated_at": &now,
                                "updated_at_ms": now_ms,
                            }
                        },
                    )
                    .await;
            }
            return Err(AppError::gone(
                "REQUEST_EXPIRED",
                "Lời mời hoặc yêu cầu này đã hết hạn.",
            ));
        }
        Err(ConsentTransitionError::AlreadyDecided) => {
            return Err(AppError::conflict_code(
                "REQUEST_ALREADY_DECIDED",
                "Lời mời hoặc yêu cầu này đã được xử lý trước đó.",
            ));
        }
        Err(ConsentTransitionError::InvalidAction) => {
            return Err(AppError::validation(
                "INVALID_ACTION",
                "Hành động không hợp lệ (chỉ hỗ trợ ACCEPT, DECLINE hoặc REVOKE).",
            ));
        }
        Err(ConsentTransitionError::Forbidden(msg)) => {
            return Err(AppError::forbidden("CONSENT_FORBIDDEN", msg));
        }
    };

    if next_status == "ACCEPTED" {
        if target_disbanded {
            return Err(AppError::gone(
                "TARGET_DISBANDED",
                "Lớp học hoặc phòng trò chuyện này đã giải tán hoặc không còn tồn tại.",
            ));
        }
        if target_banned {
            return Err(AppError::forbidden(
                "BANNED",
                "Người dùng này hiện đang bị chặn khỏi lớp học/phòng trò chuyện.",
            ));
        }
    }

    // Atomic compare-and-set on previous status prevents race double-accept
    let prev_status = item.status.clone();
    let res = col
        .update_one(
            doc! { "id": &item.id, "status": &prev_status },
            doc! {
                "$set": {
                    "status": next_status,
                    "decided_by": &auth.user.id,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await?;
    if res.modified_count == 0 {
        return Err(AppError::conflict_code(
            "REQUEST_ALREADY_DECIDED",
            "Lời mời hoặc yêu cầu này vừa được xử lý ở một phiên khác.",
        ));
    }

    item.status = next_status.to_string();
    item.decided_by = Some(auth.user.id.clone());
    item.updated_at = now.clone();
    item.updated_at_ms = now_ms;

    // Apply membership side-effects
    if next_status == "ACCEPTED" {
        if item.target_kind == "CLASS" {
            db.collection::<Classroom>("classes")
                .update_one(
                    doc! { "id": &item.target_id },
                    doc! {
                        "$addToSet": { "student_ids": &item.user_id },
                        "$pull": { "pending_student_ids": &item.user_id },
                        "$set": { "updated_at": &now },
                    },
                )
                .await?;
            state.cache.invalidate_public_classes().await;
        } else {
            db.collection::<ChatChannelDoc>("chat_channels")
                .update_one(
                    doc! { "id": &item.target_id },
                    doc! {
                        "$addToSet": { "member_ids": &item.user_id },
                    },
                )
                .await?;
            state.realtime.publish_room(
                &item.target_id,
                RealtimeEvent::new(
                    "chat:room_updated",
                    Some(item.target_id.clone()),
                    json!({
                        "channel_id": item.target_id,
                        "joined_user_id": item.user_id,
                    }),
                ),
            );
        }

        let dest_link = if item.target_kind == "CLASS" {
            format!("/classes/{}", item.target_id)
        } else {
            format!("/chat?channel={}", item.target_id)
        };
        let mut notify_ids = vec![item.user_id.clone(), item.inviter_id.clone()];
        notify_ids.retain(|uid| uid != &auth.user.id);
        push_notifications(
            &db,
            &notify_ids,
            NotificationKind::ClassJoinApproved,
            &format!("Đã tham gia {}", item.target_name),
            &format!(
                "{} đã trở thành thành viên của {}.",
                item.user_name, item.target_name
            ),
            Some(dest_link),
        )
        .await;
    } else if item.target_kind == "CLASS" && prev_status == "PENDING_APPROVAL" {
        let _ = db
            .collection::<Classroom>("classes")
            .update_one(
                doc! { "id": &item.target_id },
                doc! {
                    "$pull": { "pending_student_ids": &item.user_id },
                    "$set": { "updated_at": &now },
                },
            )
            .await;
    }

    // Push real-time update to invitee, inviter, and managers so pending_count badges update live
    let mut ws_targets = vec![item.user_id.clone(), item.inviter_id.clone()];
    ws_targets.extend(manager_ids);
    let mut seen = HashSet::new();
    ws_targets.retain(|id| seen.insert(id.clone()));

    state.realtime.push_users(
        &ws_targets,
        RealtimeEvent::new(
            "community:request_updated",
            None,
            json!({
                "request": &item,
                "status": next_status,
            }),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "status": next_status,
        "request": item,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_way_consent_state_machine_enforces_strict_rbac_expiry_and_idempotency() {
        let now = 1_700_000_000_000_i64;
        let future = now + REQUEST_TTL_MS;
        let past = now - 1;

        // 1. PENDING_INVITEE: ONLY invitee can ACCEPT/DECLINE (even owner/admin cannot force-accept!)
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "ACCEPT", true, false, false, false),
            Ok("ACCEPTED")
        );
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "DECLINE", true, false, false, false),
            Ok("DECLINED")
        );
        assert!(matches!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "ACCEPT", false, true, true, true),
            Err(ConsentTransitionError::Forbidden(_))
        ));
        assert!(matches!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "DECLINE", false, true, true, true),
            Err(ConsentTransitionError::Forbidden(_))
        ));
        // Inviter / Manager / Admin can REVOKE PENDING_INVITEE, invitee cannot REVOKE
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "REVOKE", false, true, false, false),
            Ok("REVOKED")
        );
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "REVOKE", false, false, true, false),
            Ok("REVOKED")
        );
        assert!(matches!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "REVOKE", true, false, false, false),
            Err(ConsentTransitionError::Forbidden(_))
        ));

        // 2. PENDING_APPROVAL: ONLY Owner/Moderator/Admin can ACCEPT/DECLINE; requester cannot self-approve!
        assert_eq!(
            evaluate_consent_transition("PENDING_APPROVAL", future, now, "ACCEPT", false, false, true, false),
            Ok("ACCEPTED")
        );
        assert_eq!(
            evaluate_consent_transition("PENDING_APPROVAL", future, now, "DECLINE", false, false, true, false),
            Ok("DECLINED")
        );
        assert!(matches!(
            evaluate_consent_transition("PENDING_APPROVAL", future, now, "ACCEPT", true, true, false, false),
            Err(ConsentTransitionError::Forbidden(_))
        ));
        // Requester can REVOKE their own PENDING_APPROVAL
        assert_eq!(
            evaluate_consent_transition("PENDING_APPROVAL", future, now, "REVOKE", true, true, false, false),
            Ok("REVOKED")
        );
        assert!(matches!(
            evaluate_consent_transition("PENDING_APPROVAL", future, now, "REVOKE", false, false, true, false),
            Err(ConsentTransitionError::Forbidden(_))
        ));

        // 3. Expiry and double-accept / already-decided guards
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", past, now, "ACCEPT", true, false, false, false),
            Err(ConsentTransitionError::Expired)
        );
        assert_eq!(
            evaluate_consent_transition("EXPIRED", future, now, "ACCEPT", true, false, false, false),
            Err(ConsentTransitionError::Expired)
        );
        assert_eq!(
            evaluate_consent_transition("ACCEPTED", future, now, "ACCEPT", true, false, false, false),
            Err(ConsentTransitionError::AlreadyDecided)
        );
        assert_eq!(
            evaluate_consent_transition("DECLINED", future, now, "ACCEPT", true, false, false, false),
            Err(ConsentTransitionError::AlreadyDecided)
        );
        assert_eq!(
            evaluate_consent_transition("REVOKED", future, now, "ACCEPT", true, false, false, false),
            Err(ConsentTransitionError::AlreadyDecided)
        );
        assert_eq!(
            evaluate_consent_transition("PENDING_INVITEE", future, now, "INVALID", true, false, false, false),
            Err(ConsentTransitionError::InvalidAction)
        );
    }

    #[test]
    fn disband_confirm_name_requires_exact_trimmed_match() {
        assert!(validate_disband_confirm_name("Lớp 12A1 Toán", "  Lớp 12A1 Toán  ").is_ok());
        assert!(validate_disband_confirm_name("Lớp 12A1 Toán", "lớp 12a1 toán").is_err());
        assert!(validate_disband_confirm_name("Lớp 12A1 Toán", "").is_err());
        assert!(validate_disband_confirm_name("Lớp 12A1 Toán", "Lớp 12A1").is_err());
    }

    #[test]
    fn private_class_and_room_join_requests_are_rejected_with_private_target() {
        // Public self-join (`create_join_request`) requires `is_public == true`
        assert!(validate_public_join_target(true, "CLASS").is_ok());
        assert!(validate_public_join_target(true, "CHAT_ROOM").is_ok());

        let class_err = validate_public_join_target(false, "CLASS").unwrap_err();
        assert_eq!(class_err.code_str(), "PRIVATE_TARGET");

        let room_err = validate_public_join_target(false, "CHAT_ROOM").unwrap_err();
        assert_eq!(room_err.code_str(), "PRIVATE_TARGET");

        // Regression check: manager invites (`create_invite_inner`) into private (`is_public == false`)
        // rooms/classes rely on `is_chat_room_manager` / `can_manage_class` and MUST stay allowed.
        let mut private_room = ChatChannelDoc {
            id: "group:priv1".to_string(),
            kind: "group".to_string(),
            name: "Nhóm kín".to_string(),
            description: String::new(),
            subject: None,
            grade: None,
            classroom_id: None,
            owner_id: Some("owner1".to_string()),
            moderator_ids: vec!["mod1".to_string()],
            member_ids: vec!["owner1".to_string(), "mod1".to_string()],
            banned_users: Vec::new(),
            is_public: false,
            join_mode: "INVITE_ONLY".to_string(),
            is_locked: false,
            slow_mode_sec: 0,
            is_disbanded: false,
            disbanded_at: None,
            last_message_preview: None,
            last_message_at_ms: 0,
            created_at: String::new(),
        };
        let owner_user = User {
            id: "owner1".to_string(),
            username: "owner1".to_string(),
            email: "o@test.local".to_string(),
            full_name: "Owner".to_string(),
            role: Role::Student,
            password_hash: String::new(),
            is_active: true,
            email_verified: true,
            education_level: String::new(),
            grade_level: String::new(),
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: Vec::new(),
            default_graphics_tier: None,
            token_version: 0,
            created_at: String::new(),
            updated_at: String::new(),
        };
        assert!(!private_room.is_public);
        assert!(is_chat_room_manager(&private_room, &owner_user));
        private_room.is_public = false;
        assert!(!is_chat_room_member(&private_room, "invitee1"));
    }
}
