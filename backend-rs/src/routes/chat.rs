//! Unified Real-time WebSocket (`GET /api/ws/realtime` & `/ws/chat`) and Real-time Chat REST API.
//! Features Aho-Corasick O(N) profanity/spam filter, sliding-window anti-spam rate limiter,
//! auto-seeded Community + 9 Subject Q&A channels, Classroom sync channels, and 1-1 DM channels.

use crate::auth::{load_user_cached, verify_jwt, AuthUser, OptionalAuthUser};
use crate::catalog_registry;
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::matching::normalize_vn;
use crate::models::{now_iso, Classroom, Role, User};
use crate::models_v3::{
    ChatAttachment, ChatChannelDoc, ChatMessageDoc, ChatMuteDoc, ChatReportDoc,
    ChatSenderCosmetics, MembershipRequestDoc, RoomAuditLogDoc, RoomBanEntry, UserWalletDoc,
};
use crate::pagination::{compute_total_pages, CursorQuery};
use crate::realtime::{ChatPersistJob, RealtimeEvent, RealtimeHub};
use crate::routes::community::{
    create_invite_inner, normalize_room_join_mode, record_room_audit_log,
    resolve_user_by_identifier, validate_disband_confirm_name,
};
use crate::state::AppState;
use aho_corasick::{AhoCorasick, AhoCorasickBuilder};
use axum::body::Bytes;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use dashmap::DashMap;
use futures_util::{SinkExt, StreamExt, TryStreamExt};
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::sync::mpsc;
use uuid::Uuid;

const WS_HEARTBEAT_INTERVAL_SECS: u64 = 25;
const WS_HEARTBEAT_TIMEOUT_SECS: u64 = 60;

// =========================================================================
// AHO-CORASICK O(N) PROFANITY / SPAM FILTER & SLIDING WINDOW RATE LIMITER
// =========================================================================

const BLOCKED_CHAT_TERMS: &[&str] = &[
    "dit me",
    "địt mẹ",
    "du ma",
    "đụ má",
    "vcl",
    "vl ",
    "dm ",
    "đm ",
    "cc ",
    "cặc",
    "lồn",
    "buồi",
    "đéo",
    "fuck",
    "shit",
    "bitch",
    "ngu vl",
    "cút mẹ",
    "http://bit.ly",
    "casino",
    "cá độ",
    "nhà cái",
    "hack acc",
    "lừa đảo",
];

static CHAT_AUTOMATON: OnceLock<AhoCorasick> = OnceLock::new();
static CHAT_RATE_MAP: OnceLock<DashMap<String, Vec<Instant>>> = OnceLock::new();

fn chat_automaton() -> &'static AhoCorasick {
    CHAT_AUTOMATON.get_or_init(|| {
        AhoCorasickBuilder::new()
            .ascii_case_insensitive(true)
            .build(BLOCKED_CHAT_TERMS)
            .expect("valid aho-corasick profanity table")
    })
}

/// Filters profanity/spam in O(N) time using `aho-corasick` and masks matched spans with `***`.
/// Returns `(filtered_text, hit_count)`.
pub fn filter_chat_content(raw: &str) -> (String, usize) {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return (String::new(), 0);
    }
    let ac = chat_automaton();
    let lower = trimmed.to_lowercase();
    let matches: Vec<(usize, usize)> = ac
        .find_iter(&lower)
        .map(|m| (m.start(), m.end()))
        .collect();
    if matches.is_empty() {
        return (trimmed.to_string(), 0);
    }
    // Since lowercasing might alter byte indices for some Unicode, do safe replacement on `lower`
    // if byte length changed; otherwise preserve original casing outside matched ranges.
    if lower.len() == trimmed.len() {
        let mut out = String::with_capacity(trimmed.len());
        let mut last = 0usize;
        for (start, end) in &matches {
            if *start >= last && *end <= trimmed.len() {
                if trimmed.is_char_boundary(last) && trimmed.is_char_boundary(*start) {
                    out.push_str(&trimmed[last..*start]);
                }
                out.push_str("***");
                last = *end;
            }
        }
        if last <= trimmed.len() && trimmed.is_char_boundary(last) {
            out.push_str(&trimmed[last..]);
        }
        (out, matches.len())
    } else {
        let mut out = String::with_capacity(lower.len());
        let mut last = 0usize;
        for (start, end) in &matches {
            if *start >= last && *end <= lower.len() {
                out.push_str(&lower[last..*start]);
                out.push_str("***");
                last = *end;
            }
        }
        if last <= lower.len() {
            out.push_str(&lower[last..]);
        }
        (out, matches.len())
    }
}

/// Sliding-window anti-spam rate limiter: max 8 messages per 10 seconds per user.
pub fn check_chat_rate_limit(user_id: &str) -> AppResult<()> {
    let now = Instant::now();
    let window = Duration::from_secs(10);
    let map = CHAT_RATE_MAP.get_or_init(DashMap::new);
    if map.len() > 8192 {
        map.clear();
    }
    let mut hits = map.entry(user_id.to_string()).or_default();
    hits.retain(|t| now.duration_since(*t) < window);
    if hits.len() >= 8 {
        return Err(AppError::rate_limited(
            "Bạn gửi tin nhắn quá nhanh (tối đa 8 tin mỗi 10 giây). Vui lòng chờ giây lát.",
        ));
    }
    hits.push(now);
    Ok(())
}

// =========================================================================
// DEFAULT COMMUNITY & 9 SUBJECT Q&A CHANNELS
// =========================================================================

const DEFAULT_CHANNELS: &[(&str, &str, &str, &str, Option<&str>)] = &[
    (
        "ch_community_general",
        "community",
        "Sảnh Chung MetaLearn",
        "Giao lưu, chia sẻ kinh nghiệm học tập và cổ vũ nhau mỗi ngày.",
        None,
    ),
    (
        "ch_subj_toan",
        "subject",
        "Hỏi đáp Toán học",
        "Giải tích, hình học không gian, xác suất thống kê và mẹo giải nhanh.",
        Some("Toán học"),
    ),
    (
        "ch_subj_vat_li",
        "subject",
        "Hỏi đáp Vật lí",
        "Cơ học, điện xoay chiều, quang học, sóng và thí nghiệm mô phỏng.",
        Some("Vật lí"),
    ),
    (
        "ch_subj_hoa_hoc",
        "subject",
        "Hỏi đáp Hóa học",
        "Hóa vô cơ, hữu cơ, cân bằng pH, điện hóa và bài tập thực nghiệm.",
        Some("Hóa học"),
    ),
    (
        "ch_subj_sinh_hoc",
        "subject",
        "Hỏi đáp Sinh học",
        "Di truyền học, tiến hóa, tế bào học và sinh thái học.",
        Some("Sinh học"),
    ),
    (
        "ch_subj_tin_hoc",
        "subject",
        "Hỏi đáp Tin học",
        "Thuật toán, cấu trúc dữ liệu, C++/Python và tư duy lập trình.",
        Some("Tin học"),
    ),
    (
        "ch_subj_lich_su",
        "subject",
        "Hỏi đáp Lịch sử",
        "Dòng thời gian lịch sử Việt Nam, thế giới và phân tích sự kiện.",
        Some("Lịch sử"),
    ),
    (
        "ch_subj_dia_li",
        "subject",
        "Hỏi đáp Địa lí",
        "Khí hậu, địa hình, kiến tạo mảng và bản đồ kinh tế - xã hội.",
        Some("Địa lí"),
    ),
    (
        "ch_subj_ngu_van",
        "subject",
        "Hỏi đáp Ngữ văn",
        "Phân tích tác phẩm, nghị luận xã hội và nghệ thuật tu từ.",
        Some("Ngữ văn"),
    ),
    (
        "ch_subj_tieng_anh",
        "subject",
        "Hỏi đáp Tiếng Anh",
        "Phát âm IPA, ngữ pháp, đọc hiểu và luyện viết học thuật.",
        Some("Tiếng Anh"),
    ),
];

async fn ensure_default_channels(db: &mongodb::Database) {
    let col = db.collection::<ChatChannelDoc>("chat_channels");
    let now = now_iso();
    for &(id, kind, name, desc, subject) in DEFAULT_CHANNELS {
        let _ = col
            .update_one(
                doc! { "id": id },
                doc! {
                    "$setOnInsert": {
                        "id": id,
                        "kind": kind,
                        "name": name,
                        "description": desc,
                        "subject": subject,
                        "classroom_id": mongodb::bson::Bson::Null,
                        "member_ids": Vec::<String>::new(),
                        "last_message_preview": mongodb::bson::Bson::Null,
                        "last_message_at_ms": 0_i64,
                        "created_at": &now,
                    }
                },
            )
            .upsert(true)
            .await;
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RoomRole {
    Owner,
    Moderator,
    Member,
    None,
}

impl RoomRole {
    pub fn as_str(self) -> &'static str {
        match self {
            RoomRole::Owner => "OWNER",
            RoomRole::Moderator => "MODERATOR",
            RoomRole::Member => "MEMBER",
            RoomRole::None => "NONE",
        }
    }
}

pub fn resolve_room_role(
    ch: &ChatChannelDoc,
    user_id: &str,
    classroom: Option<&Classroom>,
) -> RoomRole {
    if ch.kind == "classroom" {
        if let Some(c) = classroom {
            if c.teacher_id == user_id {
                return RoomRole::Owner;
            }
            if c.co_teacher_ids.iter().any(|id| id == user_id) {
                return RoomRole::Moderator;
            }
            if c.student_ids.iter().any(|id| id == user_id) {
                return RoomRole::Member;
            }
            return RoomRole::None;
        }
    }
    if ch.owner_id.as_deref() == Some(user_id) {
        RoomRole::Owner
    } else if ch.moderator_ids.iter().any(|id| id == user_id) {
        RoomRole::Moderator
    } else if ch.member_ids.iter().any(|id| id == user_id) {
        RoomRole::Member
    } else {
        RoomRole::None
    }
}

pub fn is_room_moderator_or_above(
    ch: &ChatChannelDoc,
    user: &User,
    classroom: Option<&Classroom>,
) -> bool {
    if user.role == Role::Admin {
        return true;
    }
    matches!(
        resolve_room_role(ch, &user.id, classroom),
        RoomRole::Owner | RoomRole::Moderator
    )
}

pub fn is_room_owner_or_admin(
    ch: &ChatChannelDoc,
    user: &User,
    classroom: Option<&Classroom>,
) -> bool {
    user.role == Role::Admin || resolve_room_role(ch, &user.id, classroom) == RoomRole::Owner
}

pub fn is_user_banned_in_channel(
    ch: &ChatChannelDoc,
    user: &User,
    classroom: Option<&Classroom>,
) -> bool {
    if user.role == Role::Admin {
        return false;
    }
    if ch.banned_users.iter().any(|b| b.user_id == user.id) {
        return true;
    }
    if ch.kind == "classroom" {
        if let Some(c) = classroom {
            if c.banned_student_ids.iter().any(|id| id == &user.id) {
                return true;
            }
        }
    }
    false
}

/// Pure Creator/Moderator RBAC hierarchy check (unit-tested):
/// - Cannot moderate self.
/// - Nobody can restrict/kick/ban the room `Owner`.
/// - `Moderator` can ONLY moderate `Member` (cannot touch `Owner`, sibling `Moderator`, or global `Admin`).
/// - `Owner` can moderate `Moderator` or `Member` (not global `Admin`).
/// - Global `Admin` can moderate `Moderator` or `Member` (still respects `Owner` protection).
pub fn can_moderate_target_member(
    actor_role: RoomRole,
    actor_is_admin: bool,
    target_role: RoomRole,
    target_is_admin: bool,
    actor_id: &str,
    target_id: &str,
) -> bool {
    if actor_id == target_id {
        return false;
    }
    if target_role == RoomRole::Owner {
        return false;
    }
    if target_is_admin && !actor_is_admin {
        return false;
    }
    if actor_is_admin || actor_role == RoomRole::Owner {
        return true;
    }
    actor_role == RoomRole::Moderator && matches!(target_role, RoomRole::Member | RoomRole::None)
}

/// Returns `true` when a room broadcast event indicates the subscribed user was kicked/banned
/// from the channel and the live WS room forwarder MUST immediately terminate.
pub fn is_ws_self_removed_event(ev: &RealtimeEvent, subscriber_uid: &str) -> bool {
    ev.event_type == "chat:member_removed"
        && ev
            .payload
            .get("user_id")
            .and_then(|v| v.as_str())
            .is_some_and(|uid| uid == subscriber_uid)
}

/// Shared RBAC + disbanded guard for legacy `POST /api/chat/mute`, enforcing full
/// `can_moderate_target_member` hierarchy (so a co-teacher MODERATOR cannot mute the class OWNER,
/// a sibling co-teacher, or a global Admin) and rejecting disbanded classrooms/rooms.
pub fn validate_legacy_mute_target(
    actor: &User,
    target: &User,
    channel: Option<&ChatChannelDoc>,
    classroom: Option<&Classroom>,
) -> AppResult<()> {
    if classroom.is_some_and(|c| c.is_disbanded) {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
    if channel.is_some_and(|ch| ch.is_disbanded) {
        return Err(AppError::gone(
            "ROOM_DISBANDED",
            "Phòng trò chuyện này đã giải tán.",
        ));
    }
    let resolve_role = |uid: &str| -> RoomRole {
        if let Some(ch) = channel {
            resolve_room_role(ch, uid, classroom)
        } else if let Some(c) = classroom {
            if c.teacher_id == uid {
                RoomRole::Owner
            } else if c.co_teacher_ids.iter().any(|id| id == uid) {
                RoomRole::Moderator
            } else if c.student_ids.iter().any(|id| id == uid) {
                RoomRole::Member
            } else {
                RoomRole::None
            }
        } else {
            RoomRole::None
        }
    };
    let actor_role = resolve_role(&actor.id);
    let target_role = resolve_role(&target.id);
    if !can_moderate_target_member(
        actor_role,
        actor.role == Role::Admin,
        target_role,
        target.role == Role::Admin,
        &actor.id,
        &target.id,
    ) {
        return Err(AppError::forbidden(
            "MOD_HIERARCHY_FORBIDDEN",
            "Bạn không có quyền tắt chat người dùng có vai trò bằng hoặc cao hơn (hoặc chính mình).",
        ));
    }
    Ok(())
}

pub fn validate_slow_mode_sec(sec: u32) -> AppResult<u32> {
    if matches!(sec, 0 | 5 | 15 | 60) {
        Ok(sec)
    } else {
        Err(AppError::validation(
            "INVALID_SLOW_MODE",
            "Chế độ chậm chỉ hỗ trợ các mức 0, 5, 15 hoặc 60 giây.",
        ))
    }
}

/// Parses restriction duration preset: `"10m" | "1h" | "24h" | "permanent" | "clear"`.
/// Returns `Ok(None)` for `"clear"`, or `Ok(Some((muted_until_ms, is_permanent, canonical_preset)))`.
pub fn parse_restriction_duration(
    raw: &str,
    now_ms: i64,
) -> AppResult<Option<(i64, bool, &'static str)>> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "clear" | "none" | "unmute" => Ok(None),
        "10m" => Ok(Some((now_ms + 10 * 60 * 1000, false, "10m"))),
        "1h" => Ok(Some((now_ms + 60 * 60 * 1000, false, "1h"))),
        "24h" => Ok(Some((now_ms + 24 * 60 * 60 * 1000, false, "24h"))),
        "permanent" | "perm" => Ok(Some((i64::MAX / 2, true, "permanent"))),
        _ => Err(AppError::validation(
            "INVALID_DURATION",
            "Thời hạn hạn chế chỉ hỗ trợ: 10m, 1h, 24h, permanent hoặc clear.",
        )),
    }
}

pub fn content_contains_link(content: &str) -> bool {
    let low = content.to_ascii_lowercase();
    low.contains("http://") || low.contains("https://") || low.contains("www.")
}

pub fn has_image_attachment(attachments: &[ChatAttachment]) -> bool {
    attachments.iter().any(|a| {
        let k = a.kind.trim().to_ascii_lowercase();
        k == "image" || k == "img" || k == "photo"
    })
}

pub fn has_exam_share_card(share_card: Option<&serde_json::Value>, attachments: &[ChatAttachment]) -> bool {
    if let Some(sc) = share_card {
        if let Some(kind) = sc.get("kind").or_else(|| sc.get("type")).and_then(|v| v.as_str()) {
            let low = kind.trim().to_ascii_lowercase();
            if low == "exam" || low == "public_exam" || low == "quiz" {
                return true;
            }
        }
    }
    attachments.iter().any(|a| {
        let k = a.kind.trim().to_ascii_lowercase();
        if k == "exam" {
            return true;
        }
        if k == "share_card" {
            if let Some(dk) = a.data.get("kind").and_then(|v| v.as_str()) {
                return dk.eq_ignore_ascii_case("exam");
            }
        }
        false
    })
}

pub fn is_sticker_allowed(owned_items: &[String], sticker_id: &str) -> bool {
    let trimmed = sticker_id.trim();
    if trimmed.is_empty() || trimmed.starts_with("starter_") || trimmed.starts_with("free_") {
        return true;
    }
    let pack_id = trimmed
        .split([':', '#', '/'])
        .next()
        .unwrap_or(trimmed)
        .split("__")
        .next()
        .unwrap_or(trimmed);
    catalog_registry::is_item_owned(owned_items, trimmed)
        || catalog_registry::is_item_owned(owned_items, pack_id)
}

/// Pure enforcement pipeline shared by BOTH REST `post_message` AND WS `chat:send` (unit-tested).
#[allow(clippy::too_many_arguments)]
pub fn check_message_enforcement(
    ch: &ChatChannelDoc,
    user: &User,
    classroom: Option<&Classroom>,
    active_mutes: &[ChatMuteDoc],
    content: &str,
    share_card: Option<&serde_json::Value>,
    attachments: &[ChatAttachment],
    now_ms: i64,
) -> AppResult<()> {
    if ch.is_disbanded {
        return Err(AppError::gone(
            "ROOM_DISBANDED",
            "Phòng trò chuyện này đã giải tán và không thể gửi tin nhắn mới.",
        ));
    }
    if is_user_banned_in_channel(ch, user, classroom) {
        return Err(AppError::forbidden(
            "BANNED",
            "Bạn đã bị chặn khỏi phòng trò chuyện này.",
        ));
    }
    let is_mod = is_room_moderator_or_above(ch, user, classroom);
    if ch.is_locked && !is_mod {
        return Err(AppError::forbidden(
            "ROOM_LOCKED",
            "Phòng đang được khóa ở chế độ chỉ đọc.",
        ));
    }
    if let Some(until) = user.muted_until_ms {
        if until > now_ms {
            return Err(AppError::forbidden(
                "RESTRICTED",
                "Tài khoản của bạn đang bị tạm khóa quyền trò chuyện.",
            ));
        }
    }
    let has_img = has_image_attachment(attachments);
    let has_lnk = content_contains_link(content);
    let has_exam = has_exam_share_card(share_card, attachments);
    for mute in active_mutes {
        if !mute.is_permanent && mute.muted_until_ms <= now_ms {
            continue;
        }
        if mute.mute_chat {
            return Err(AppError::forbidden(
                "RESTRICTED",
                "Bạn đang bị tạm tắt quyền gửi tin nhắn trong phòng này.",
            ));
        }
        if mute.ban_images && has_img {
            return Err(AppError::forbidden(
                "RESTRICTED",
                "Bạn đang bị hạn chế gửi hình ảnh trong phòng này.",
            ));
        }
        if mute.ban_links && has_lnk {
            return Err(AppError::forbidden(
                "RESTRICTED",
                "Bạn đang bị hạn chế gửi đường dẫn (link) trong phòng này.",
            ));
        }
        if mute.ban_exam_share && has_exam {
            return Err(AppError::forbidden(
                "RESTRICTED",
                "Bạn đang bị hạn chế chia sẻ đề thi trong phòng này.",
            ));
        }
    }
    Ok(())
}

/// Pure RBAC check for channel subscription & message read/write access (unit-tested).
pub fn can_access_chat_channel(
    ch: &ChatChannelDoc,
    user: &User,
    classroom: Option<&Classroom>,
) -> bool {
    if is_user_banned_in_channel(ch, user, classroom) {
        return false;
    }
    match ch.kind.as_str() {
        "community" | "subject" => true,
        "study_room" => {
            user.role == Role::Admin
                || resolve_room_role(ch, &user.id, None) != RoomRole::None
                || (ch.is_public && normalize_room_join_mode(&ch.join_mode) == Some("OPEN"))
        }
        "dm" | "group" => {
            user.role == Role::Admin || resolve_room_role(ch, &user.id, None) != RoomRole::None
        }
        "classroom" => classroom
            .map(|c| crate::routes::classroom::is_class_member(c, user))
            .unwrap_or(user.role == Role::Admin),
        _ => user.role == Role::Admin || ch.member_ids.iter().any(|m| m == &user.id),
    }
}

/// Pure RBAC check for deleting a chat message (unit-tested).
/// Owners/Moderators may delete messages in their own rooms/classes; Teachers may ONLY delete in classes they manage.
#[allow(dead_code)]
pub fn can_delete_chat_message(
    msg: &ChatMessageDoc,
    user: &User,
    classroom: Option<&Classroom>,
) -> bool {
    can_delete_chat_message_in_channel(msg, user, None, classroom)
}

pub fn can_delete_chat_message_in_channel(
    msg: &ChatMessageDoc,
    user: &User,
    channel: Option<&ChatChannelDoc>,
    classroom: Option<&Classroom>,
) -> bool {
    if msg.sender_id == user.id || user.role == Role::Admin {
        return true;
    }
    if msg.channel_id.starts_with("class:") {
        return classroom
            .map(|c| crate::routes::classroom::can_manage_class(c, user))
            .unwrap_or(false);
    }
    if let Some(ch) = channel {
        return is_room_moderator_or_above(ch, user, classroom);
    }
    false
}

/// Pure RBAC check for muting a user in chat (unit-tested).
/// Admins can mute globally or per-channel; Teachers can ONLY mute inside a `class:<id>` channel they manage.
pub fn can_mute_in_channel(
    user: &User,
    channel_id: Option<&str>,
    classroom: Option<&Classroom>,
) -> bool {
    match user.role {
        Role::SuperAdmin | Role::Admin | Role::Moderator => true,
        Role::Teacher => {
            let Some(_cid) = channel_id.map(str::trim).filter(|s| s.starts_with("class:")) else {
                return false;
            };
            classroom
                .map(|c| crate::routes::classroom::can_manage_class(c, user))
                .unwrap_or(false)
        }
        Role::Student => false,
    }
}

async fn load_classroom_for_channel(
    db: &mongodb::Database,
    ch: &ChatChannelDoc,
) -> AppResult<Option<Classroom>> {
    if ch.kind != "classroom" {
        return Ok(None);
    }
    let cid = ch
        .classroom_id
        .as_deref()
        .or_else(|| ch.id.strip_prefix("class:"));
    if let Some(cid) = cid {
        Ok(db
            .collection::<Classroom>("classes")
            .find_one(doc! { "id": cid })
            .await?)
    } else {
        Ok(None)
    }
}

async fn check_channel_access_with_class(
    db: &mongodb::Database,
    channel_id: &str,
    user: &User,
) -> AppResult<(ChatChannelDoc, Option<Classroom>)> {
    let col = db.collection::<ChatChannelDoc>("chat_channels");
    if let Some(ch) = col.find_one(doc! { "id": channel_id }).await? {
        let classroom = load_classroom_for_channel(db, &ch).await?;
        if is_user_banned_in_channel(&ch, user, classroom.as_ref()) {
            return Err(AppError::forbidden(
                "BANNED",
                "Bạn đã bị chặn khỏi phòng trò chuyện này.",
            ));
        }
        if can_access_chat_channel(&ch, user, classroom.as_ref()) {
            return Ok((ch, classroom));
        }
        return Err(AppError::forbidden(
            "CHAT_FORBIDDEN",
            if ch.kind == "classroom" {
                "Chỉ thành viên lớp học mới có thể truy cập kênh lớp này."
            } else {
                "Bạn không phải thành viên của hội thoại này."
            },
        ));
    }

    // Auto-create classroom channel lazily when channel_id is `class:<class_id>`
    if let Some(class_id) = channel_id.strip_prefix("class:") {
        let c = db
            .collection::<Classroom>("classes")
            .find_one(doc! { "id": class_id })
            .await?
            .ok_or_else(|| AppError::not_found("Không tìm thấy kênh lớp học."))?;
        if c.banned_student_ids.iter().any(|id| id == &user.id) && user.role != Role::Admin {
            return Err(AppError::forbidden(
                "BANNED",
                "Bạn đã bị chặn khỏi lớp học này.",
            ));
        }
        if !crate::routes::classroom::is_class_member(&c, user) {
            return Err(AppError::forbidden(
                "CHAT_FORBIDDEN",
                "Bạn không phải thành viên lớp học này.",
            ));
        }
        let mut members = c.student_ids.clone();
        if !members.contains(&c.teacher_id) {
            members.push(c.teacher_id.clone());
        }
        for co in &c.co_teacher_ids {
            if !members.contains(co) {
                members.push(co.clone());
            }
        }
        let ch = ChatChannelDoc {
            id: channel_id.to_string(),
            kind: "classroom".to_string(),
            name: format!("Lớp {}", c.name),
            description: format!("Kênh thảo luận chung của lớp {}", c.name),
            subject: Some(c.subject.clone()),
            grade: if c.grade.is_empty() { None } else { Some(c.grade.clone()) },
            classroom_id: Some(c.id.clone()),
            owner_id: Some(c.teacher_id.clone()),
            moderator_ids: c.co_teacher_ids.clone(),
            member_ids: members,
            banned_users: Vec::new(),
            is_public: false,
            join_mode: c.join_mode.as_community_str().to_string(),
            is_locked: false,
            slow_mode_sec: 0,
            is_disbanded: c.is_disbanded,
            disbanded_at: c.disbanded_at.clone(),
            last_message_preview: None,
            last_message_at_ms: 0,
            created_at: now_iso(),
        };
        let _ = col.insert_one(&ch).await;
        return Ok((ch, Some(c)));
    }

    Err(AppError::not_found("Không tìm thấy kênh trò chuyện."))
}

async fn check_channel_access(
    db: &mongodb::Database,
    channel_id: &str,
    user: &User,
) -> AppResult<ChatChannelDoc> {
    let (ch, _) = check_channel_access_with_class(db, channel_id, user).await?;
    Ok(ch)
}

// =========================================================================
// 1. UNIFIED WEBSOCKET HANDLER (`GET /api/ws/realtime` & `GET /ws/chat`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct RealtimeWsQuery {
    pub token: Option<String>,
}

#[derive(Deserialize)]
struct WsClientCommand {
    #[serde(rename = "type")]
    pub cmd_type: String,
    #[serde(default)]
    pub channel_id: Option<String>,
    #[serde(default)]
    pub is_typing: Option<bool>,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default, alias = "clientMsgId")]
    pub client_msg_id: Option<String>,
    #[serde(default)]
    pub sticker_id: Option<String>,
    #[serde(default)]
    pub share_card: Option<serde_json::Value>,
    #[serde(default)]
    pub lucky_mlc: Option<serde_json::Value>,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
}

enum WsOutbound {
    Text(String),
    Ping,
    Pong(Bytes),
}

fn sanitize_client_msg_id(raw: Option<&str>) -> Option<String> {
    raw.map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 128 && !s.chars().any(char::is_control))
        .map(str::to_string)
}

/// `GET /api/ws/realtime?token=<jwt>` (and alias `GET /ws/chat?token=<jwt>`)
pub async fn realtime_ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(q): Query<RealtimeWsQuery>,
) -> AppResult<Response> {
    let token = q
        .token
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::unauthorized("Cần JWT token để kết nối Realtime WebSocket."))?;

    let claims = verify_jwt(token, &state.config.jwt_secret)?;
    let user = load_user_cached(&state, &claims.sub)
        .await?
        .ok_or_else(|| AppError::unauthorized("Tài khoản không tồn tại."))?;

    if !user.is_active || user.token_version != claims.tv {
        return Err(AppError::unauthorized("Phiên đăng nhập đã hết hạn."));
    }

    Ok(ws.on_upgrade(move |socket| handle_realtime_ws(socket, state, user)))
}

/// Pure WS session validity check (unit-tested): disconnects socket immediately if user was
/// deleted, disabled (`is_active == false`), or had `token_version` bumped (lock / password reset).
pub fn is_ws_session_valid(fresh: Option<&User>, initial_token_version: u32) -> bool {
    match fresh {
        Some(u) => u.is_active && u.token_version == initial_token_version,
        None => false,
    }
}

async fn refresh_ws_user(state: &AppState, user_id: &str, initial_tv: u32) -> Option<User> {
    let fresh = load_user_cached(state, user_id).await.ok().flatten();
    if is_ws_session_valid(fresh.as_ref(), initial_tv) {
        fresh
    } else {
        None
    }
}

async fn handle_realtime_ws(socket: WebSocket, state: AppState, user: User) {
    let user_id = user.id.clone();
    let initial_tv = user.token_version;
    let hub = state.realtime.clone();
    let (mut ws_tx, mut ws_rx) = socket.split();
    let online_count = hub.mark_online(&user_id);

    let (out_tx, mut out_rx) = mpsc::channel::<WsOutbound>(128);

    // Send initial connected + presence snapshot (including presence:update so ChatPage populates online dots immediately)
    let online_ids = hub.online_user_ids();
    let welcome = RealtimeEvent::new(
        "connected",
        None,
        json!({
            "user_id": user.id,
            "online_count": online_count,
            "online_user_ids": &online_ids,
        }),
    );
    if let Ok(text) = serde_json::to_string(&welcome) {
        let _ = out_tx.try_send(WsOutbound::Text(text));
    }
    let presence_snapshot = RealtimeEvent::new(
        "presence:update",
        None,
        json!({
            "user_id": user.id,
            "online": true,
            "online_count": online_count,
            "online_user_ids": online_ids,
        }),
    );
    if let Ok(text) = serde_json::to_string(&presence_snapshot) {
        let _ = out_tx.try_send(WsOutbound::Text(text));
    }

    // Spawn writer task handling Text, protocol Ping, and protocol Pong frames
    let writer = tokio::spawn(async move {
        while let Some(msg) = out_rx.recv().await {
            let frame = match msg {
                WsOutbound::Text(s) => Message::Text(s.into()),
                WsOutbound::Ping => Message::Ping(Bytes::new()),
                WsOutbound::Pong(b) => Message::Pong(b),
            };
            if ws_tx.send(frame).await.is_err() {
                break;
            }
        }
    });

    // Forward personal user push events
    let mut user_rx = hub.subscribe_user(&user.id);
    let out_user = out_tx.clone();
    let user_fwd = tokio::spawn(async move {
        while let Ok(ev) = user_rx.recv().await {
            if let Ok(txt) = serde_json::to_string(&ev) {
                if out_user.send(WsOutbound::Text(txt)).await.is_err() {
                    break;
                }
            }
        }
    });

    // Forward global events (global mail broadcasts & presence updates)
    let mut global_rx = hub.subscribe_global();
    let out_global = out_tx.clone();
    let global_fwd = tokio::spawn(async move {
        while let Ok(ev) = global_rx.recv().await {
            if let Ok(txt) = serde_json::to_string(&ev) {
                if out_global.send(WsOutbound::Text(txt)).await.is_err() {
                    break;
                }
            }
        }
    });

    // Track per-channel room forwarding tasks (ONLY for channels verified by `check_channel_access`)
    let mut room_tasks: HashMap<String, tokio::task::JoinHandle<()>> = HashMap::new();

    // Server-side 25s Ping / 60s Pong heartbeat timer
    let mut heartbeat = tokio::time::interval(Duration::from_secs(WS_HEARTBEAT_INTERVAL_SECS));
    heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    heartbeat.tick().await; // consume immediate first tick
    let mut last_activity = Instant::now();

    loop {
        tokio::select! {
            _ = heartbeat.tick() => {
                if last_activity.elapsed() > Duration::from_secs(WS_HEARTBEAT_TIMEOUT_SECS) {
                    tracing::debug!(user_id = %user.id, "Closing stale Realtime WebSocket (heartbeat timeout)");
                    break;
                }
                if out_tx.try_send(WsOutbound::Ping).is_err() {
                    break;
                }
            }
            incoming = ws_rx.next() => {
                let Some(Ok(frame)) = incoming else {
                    break;
                };
                last_activity = Instant::now();
                match frame {
                    Message::Ping(payload) => {
                        let _ = out_tx.try_send(WsOutbound::Pong(payload));
                    }
                    Message::Pong(_) => {}
                    Message::Text(txt) => {
                        if let Ok(cmd) = serde_json::from_str::<WsClientCommand>(&txt) {
                            match cmd.cmd_type.as_str() {
                                "ping" => {
                                    let pong = RealtimeEvent::new("pong", None, json!({ "ok": true }));
                                    if let Ok(s) = serde_json::to_string(&pong) {
                                        let _ = out_tx.try_send(WsOutbound::Text(s));
                                    }
                                }
                                "subscribe" | "join" | "join_channel" | "chat:join" => {
                                    // Prune finished forwarders (e.g. terminated on kick/ban/disband)
                                    room_tasks.retain(|_, h| !h.is_finished());
                                    if let Some(cid) = cmd
                                        .channel_id
                                        .as_deref()
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty() && s.len() <= 128)
                                    {
                                        if room_tasks.contains_key(cid) {
                                            continue;
                                        }
                                        if room_tasks.len() >= 32 {
                                            continue;
                                        }
                                        // Refresh user through invalidated Moka cache so ban/demote/lock takes effect immediately
                                        let Some(fresh_user) = refresh_ws_user(&state, &user_id, initial_tv).await else {
                                            let err_ev = RealtimeEvent::new(
                                                "chat:error",
                                                Some(cid.to_string()),
                                                json!({
                                                    "code": "UNAUTHORIZED",
                                                    "channel_id": cid,
                                                    "message": "Phiên đăng nhập đã hết hiệu lực hoặc tài khoản bị khóa.",
                                                }),
                                            );
                                            if let Ok(s) = serde_json::to_string(&err_ev) {
                                                let _ = out_tx.send(WsOutbound::Text(s)).await;
                                            }
                                            break;
                                        };
                                        // RBAC enforcement: NEVER allow subscribing to private DM/classroom channels without access!
                                        let authorized = match state.db.get().await {
                                            Ok(db) => check_channel_access(&db, cid, &fresh_user).await.is_ok(),
                                            Err(_) => false,
                                        };
                                        if !authorized {
                                            let err_ev = RealtimeEvent::new(
                                                "chat:error",
                                                Some(cid.to_string()),
                                                json!({
                                                    "code": "CHAT_FORBIDDEN",
                                                    "channel_id": cid,
                                                    "message": "Bạn không có quyền truy cập kênh trò chuyện này.",
                                                }),
                                            );
                                            if let Ok(s) = serde_json::to_string(&err_ev) {
                                                let _ = out_tx.try_send(WsOutbound::Text(s));
                                            }
                                            continue;
                                        }
                                        let mut rrx = hub.subscribe_room(cid);
                                        let otx = out_tx.clone();
                                        let task_uid = user_id.clone();
                                        let task = tokio::spawn(async move {
                                            while let Ok(ev) = rrx.recv().await {
                                                // Immediately terminate live subscription if this user was kicked or banned!
                                                if is_ws_self_removed_event(&ev, &task_uid) {
                                                    break;
                                                }
                                                let terminate_after = matches!(
                                                    ev.event_type.as_str(),
                                                    "chat:room_disbanded" | "community:disbanded"
                                                );
                                                if let Ok(s) = serde_json::to_string(&ev) {
                                                    if otx.send(WsOutbound::Text(s)).await.is_err() {
                                                        break;
                                                    }
                                                }
                                                if terminate_after {
                                                    break;
                                                }
                                            }
                                        });
                                        room_tasks.insert(cid.to_string(), task);
                                    }
                                }
                                "unsubscribe" | "leave" | "leave_channel" | "chat:leave" => {
                                    if let Some(cid) = cmd.channel_id.as_deref().map(str::trim) {
                                        if let Some(h) = room_tasks.remove(cid) {
                                            h.abort();
                                            hub.cleanup_room_if_empty(cid);
                                        }
                                    }
                                }
                                "typing" | "chat:typing" => {
                                    // Prune finished forwarders so kicked/banned users cannot keep emitting typing events
                                    room_tasks.retain(|_, h| !h.is_finished());
                                    if let Some(cid) = cmd
                                        .channel_id
                                        .as_deref()
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty())
                                    {
                                        // Only emit typing inside channels with an active, non-finished subscription
                                        if room_tasks.get(cid).is_some_and(|h| !h.is_finished()) {
                                            let Some(fresh_user) = refresh_ws_user(&state, &user_id, initial_tv).await else {
                                                break;
                                            };
                                            hub.publish_room(
                                                cid,
                                                RealtimeEvent::new(
                                                    "chat:typing",
                                                    Some(cid.to_string()),
                                                    json!({
                                                        "channel_id": cid,
                                                        "user_id": fresh_user.id,
                                                        "user_name": fresh_user.full_name,
                                                        "is_typing": cmd.is_typing.unwrap_or(true),
                                                    }),
                                                ),
                                            );
                                        }
                                    }
                                }
                                "chat:send" | "send" | "message" => {
                                    let client_msg_id = sanitize_client_msg_id(cmd.client_msg_id.as_deref());
                                    let Some(cid) = cmd
                                        .channel_id
                                        .as_deref()
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty() && s.len() <= 128)
                                    else {
                                        continue;
                                    };
                                    let req = PostChatMessageRequest {
                                        content: cmd.content.unwrap_or_default(),
                                        client_msg_id: client_msg_id.clone(),
                                        sticker_id: cmd.sticker_id,
                                        share_card: cmd.share_card,
                                        lucky_mlc: cmd.lucky_mlc,
                                        attachments: cmd.attachments,
                                    };
                                    // Refresh live user flags (is_active, token_version, role, muted_until_ms) before dispatch
                                    let Some(fresh_user) = refresh_ws_user(&state, &user_id, initial_tv).await else {
                                        let err_ev = RealtimeEvent::new(
                                            "chat:error",
                                            Some(cid.to_string()),
                                            json!({
                                                "code": "UNAUTHORIZED",
                                                "channel_id": cid,
                                                "clientMsgId": client_msg_id,
                                                "client_msg_id": client_msg_id,
                                                "message": "Phiên đăng nhập đã hết hiệu lực hoặc tài khoản bị khóa.",
                                            }),
                                        );
                                        if let Ok(s) = serde_json::to_string(&err_ev) {
                                            let _ = out_tx.send(WsOutbound::Text(s)).await;
                                        }
                                        break;
                                    };
                                    match dispatch_chat_message(&state, &fresh_user, cid, req).await {
                                        Ok((msg_id, created_at_ms, _view)) => {
                                            let ack = RealtimeEvent::new(
                                                "chat:ack",
                                                Some(cid.to_string()),
                                                json!({
                                                    "ok": true,
                                                    "id": msg_id,
                                                    "channel_id": cid,
                                                    "clientMsgId": client_msg_id,
                                                    "client_msg_id": client_msg_id,
                                                    "created_at_ms": created_at_ms,
                                                }),
                                            );
                                            if let Ok(s) = serde_json::to_string(&ack) {
                                                let _ = out_tx.try_send(WsOutbound::Text(s));
                                            }
                                        }
                                        Err(app_err) => {
                                            let mut err_payload = json!({
                                                "code": app_err.code_str(),
                                                "channel_id": cid,
                                                "clientMsgId": client_msg_id,
                                                "client_msg_id": client_msg_id,
                                                "message": app_err.to_string(),
                                            });
                                            if let (Some(sec), Some(obj)) =
                                                (app_err.retry_after_sec(), err_payload.as_object_mut())
                                            {
                                                obj.insert("retry_after_sec".to_string(), json!(sec));
                                            }
                                            let err_ev = RealtimeEvent::new(
                                                "chat:error",
                                                Some(cid.to_string()),
                                                err_payload,
                                            );
                                            if let Ok(s) = serde_json::to_string(&err_ev) {
                                                let _ = out_tx.try_send(WsOutbound::Text(s));
                                            }
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                    Message::Close(_) => break,
                    _ => {}
                }
            }
        }
    }

    for (cid, handle) in room_tasks {
        handle.abort();
        hub.cleanup_room_if_empty(&cid);
    }
    user_fwd.abort();
    global_fwd.abort();
    drop(out_tx);
    let _ = tokio::time::timeout(Duration::from_millis(250), writer).await;
    hub.mark_offline(&user_id);
}

fn opt_non_empty(s: &str) -> Option<&str> {
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

fn chat_message_to_view(msg: &ChatMessageDoc) -> serde_json::Value {
    chat_message_to_view_with_client_id(msg, None)
}

fn chat_message_to_view_with_client_id(
    msg: &ChatMessageDoc,
    client_msg_id: Option<&str>,
) -> serde_json::Value {
    let c = &msg.sender_cosmetics;
    let mut val = json!({
        "id": msg.id,
        "channel_id": msg.channel_id,
        "sender_id": msg.sender_id,
        "sender_name": msg.sender_name,
        "sender_role": msg.sender_role,
        "sender_avatar": opt_non_empty(&c.avatar),
        "sender_avatar_frame": opt_non_empty(&c.avatar_frame),
        "sender_title": opt_non_empty(&c.title),
        "sender_chat_bubble": opt_non_empty(&c.chat_bubble),
        "sender_cosmetics": c,
        "sender": {
            "id": msg.sender_id,
            "username": if msg.sender_username.is_empty() { &msg.sender_name } else { &msg.sender_username },
            "full_name": msg.sender_name,
            "role": msg.sender_role,
            "avatar": opt_non_empty(&c.avatar),
            "avatar_frame": opt_non_empty(&c.avatar_frame),
            "custom_avatar_url": c.custom_avatar_url,
            "title": opt_non_empty(&c.title),
            "badge": opt_non_empty(&c.badge),
            "chat_bubble": opt_non_empty(&c.chat_bubble),
        },
        "content": msg.content,
        "sticker_id": msg.sticker_id,
        "share_card": msg.share_card,
        "lucky_mlc": msg.lucky_mlc,
        "attachments": msg.attachments,
        "reactions": msg.reactions,
        "created_at": msg.created_at,
        "created_at_ms": msg.created_at_ms,
    });
    if let (Some(cid), Some(obj)) = (client_msg_id, val.as_object_mut()) {
        obj.insert("clientMsgId".to_string(), json!(cid));
        obj.insert("client_msg_id".to_string(), json!(cid));
    }
    val
}

async fn enrich_channels_for_viewer(
    db: &mongodb::Database,
    realtime: &RealtimeHub,
    viewer_id: &str,
    channels: Vec<ChatChannelDoc>,
) -> Vec<serde_json::Value> {
    let peer_ids: Vec<String> = channels
        .iter()
        .filter(|c| c.kind == "dm")
        .filter_map(|c| c.member_ids.iter().find(|m| m.as_str() != viewer_id).cloned())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();

    let mut user_map: HashMap<String, User> = HashMap::new();
    let mut wallet_map: HashMap<String, UserWalletDoc> = HashMap::new();
    if !peer_ids.is_empty() {
        if let Ok(cur) = db
            .collection::<User>("users")
            .find(doc! { "id": { "$in": &peer_ids } })
            .await
        {
            if let Ok(list) = cur.try_collect::<Vec<_>>().await {
                for u in list {
                    user_map.insert(u.id.clone(), u);
                }
            }
        }
        if let Ok(cur) = db
            .collection::<UserWalletDoc>("user_wallets")
            .find(doc! { "user_id": { "$in": &peer_ids } })
            .await
        {
            if let Ok(list) = cur.try_collect::<Vec<_>>().await {
                for w in list {
                    wallet_map.insert(w.user_id.clone(), w);
                }
            }
        }
    }

    channels
        .into_iter()
        .map(|ch| {
            let last_at = if ch.last_message_at_ms > 0 {
                chrono::DateTime::from_timestamp_millis(ch.last_message_at_ms)
                    .map(|dt| dt.to_rfc3339())
            } else {
                None
            };
            if ch.kind == "dm" {
                let peer_id = ch
                    .member_ids
                    .iter()
                    .find(|m| m.as_str() != viewer_id)
                    .cloned();
                let peer_user = peer_id.as_deref().and_then(|pid| user_map.get(pid));
                let peer_wallet = peer_id.as_deref().and_then(|pid| wallet_map.get(pid));
                let peer_name = peer_user
                    .map(|u| u.full_name.clone())
                    .unwrap_or_else(|| ch.name.clone());
                let peer_online = peer_id
                    .as_deref()
                    .map(|pid| realtime.is_online(pid))
                    .unwrap_or(false);
                json!({
                    "id": ch.id,
                    "kind": ch.kind,
                    "name": peer_name,
                    "description": ch.description,
                    "subject": ch.subject,
                    "classroom_id": ch.classroom_id,
                    "member_ids": ch.member_ids,
                    "peer_user_id": peer_id,
                    "peer_name": peer_name,
                    "peer_avatar": peer_wallet.map(|w| &w.equipped.avatar).filter(|s| !s.is_empty()),
                    "peer_avatar_frame": peer_wallet.map(|w| &w.equipped.avatar_frame).filter(|s| !s.is_empty()),
                    "peer_online": peer_online,
                    "unread_count": 0,
                    "last_message_preview": ch.last_message_preview,
                    "last_message_at": last_at,
                    "last_message_at_ms": ch.last_message_at_ms,
                    "created_at": ch.created_at,
                })
            } else {
                let my_role = if ch.owner_id.as_deref() == Some(viewer_id) {
                    "OWNER"
                } else if ch.moderator_ids.iter().any(|m| m == viewer_id) {
                    "MODERATOR"
                } else if ch.member_ids.iter().any(|m| m == viewer_id) {
                    "MEMBER"
                } else {
                    "NONE"
                };
                json!({
                    "id": ch.id,
                    "kind": ch.kind,
                    "name": ch.name,
                    "description": ch.description,
                    "subject": ch.subject,
                    "grade": ch.grade,
                    "classroom_id": ch.classroom_id,
                    "owner_id": ch.owner_id,
                    "moderator_ids": ch.moderator_ids,
                    "member_ids": ch.member_ids,
                    "member_count": ch.member_ids.len(),
                    "is_public": ch.is_public,
                    "join_mode": ch.join_mode,
                    "is_locked": ch.is_locked,
                    "slow_mode_sec": ch.slow_mode_sec,
                    "is_disbanded": ch.is_disbanded,
                    "my_role": my_role,
                    "unread_count": 0,
                    "last_message_preview": ch.last_message_preview,
                    "last_message_at": last_at,
                    "last_message_at_ms": ch.last_message_at_ms,
                    "created_at": ch.created_at,
                })
            }
        })
        .collect()
}

/// Posts a system/user lucky MLC gift announcement card into a chat channel after a peer gift.
#[allow(clippy::too_many_arguments)]
pub async fn post_lucky_mlc_announcement(
    state: &AppState,
    db: &mongodb::Database,
    sender: &User,
    channel_id: &str,
    recipient_id: &str,
    recipient_name: &str,
    amount: i64,
    note: &str,
) -> AppResult<()> {
    let ch = check_channel_access(db, channel_id, sender).await?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let cosmetics = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &sender.id })
        .await
        .ok()
        .flatten()
        .map(|w| ChatSenderCosmetics {
            avatar: w.equipped.avatar,
            avatar_frame: w.equipped.avatar_frame,
            title: w.equipped.title,
            badge: w.equipped.badge,
            chat_bubble: w.equipped.chat_bubble,
            custom_avatar_url: w.equipped.custom_avatar_url,
        })
        .unwrap_or_default();
    let content = if note.trim().is_empty() {
        format!("Đã gửi lì xì {amount} MLC tới {recipient_name}!")
    } else {
        note.trim().to_string()
    };
    let msg = ChatMessageDoc {
        id: Uuid::new_v4().to_string(),
        channel_id: ch.id.clone(),
        sender_id: sender.id.clone(),
        sender_username: sender.username.clone(),
        sender_name: sender.full_name.clone(),
        sender_role: sender.role.as_str().to_string(),
        sender_cosmetics: cosmetics,
        content: content.clone(),
        sticker_id: None,
        share_card: None,
        lucky_mlc: Some(json!({
            "amount": amount,
            "recipient_id": recipient_id,
            "recipient_name": recipient_name,
            "note": note,
        })),
        attachments: Vec::new(),
        reactions: HashMap::new(),
        deleted: false,
        deleted_reason: None,
        deleted_by: None,
        created_at: now_iso(),
        created_at_ms: now_ms,
    };
    db.collection::<ChatMessageDoc>("chat_messages")
        .insert_one(&msg)
        .await?;
    let view = chat_message_to_view(&msg);
    let ev = RealtimeEvent::new("chat:message", Some(ch.id.clone()), view);
    state.realtime.publish_room(&ch.id, ev.clone());
    if ch.kind == "dm" {
        state.realtime.push_users(&ch.member_ids, ev);
    }
    Ok(())
}

// =========================================================================
// 2. CHAT REST ENDPOINTS
// =========================================================================

/// `GET /api/chat/channels` — Lists Community + 9 Subject channels + user's Classrooms + DMs.
pub async fn list_channels(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    ensure_default_channels(&db).await;

    let col = db.collection::<ChatChannelDoc>("chat_channels");

    // 1. Community + Subject + user's DMs + user's Groups + user's Study Rooms (non-disbanded, non-banned)
    let mut channels = col
        .find(doc! {
            "is_disbanded": { "$ne": true },
            "banned_users.user_id": { "$ne": &auth.user.id },
            "$or": [
                { "kind": { "$in": ["community", "subject"] } },
                { "kind": { "$in": ["dm", "group", "study_room"] }, "member_ids": &auth.user.id },
                { "kind": { "$in": ["group", "study_room"] }, "owner_id": &auth.user.id },
                { "kind": { "$in": ["group", "study_room"] }, "moderator_ids": &auth.user.id },
            ]
        })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    // 2. User's Classroom channels (auto-synthesized from active `classes`)
    let classes_filter = if auth.user.role == Role::Admin {
        doc! { "is_disbanded": { "$ne": true } }
    } else {
        doc! {
            "is_disbanded": { "$ne": true },
            "$or": [
                { "teacher_id": &auth.user.id },
                { "co_teacher_ids": &auth.user.id },
                { "student_ids": &auth.user.id },
            ]
        }
    };
    let my_classes = db
        .collection::<Classroom>("classes")
        .find(classes_filter)
        .limit(50)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let mut seen_ids: HashSet<String> = channels.iter().map(|c| c.id.clone()).collect();
    for c in my_classes {
        if c.is_disbanded {
            continue;
        }
        let ch_id = format!("class:{}", c.id);
        if seen_ids.contains(&ch_id) {
            continue;
        }
        let existing = col.find_one(doc! { "id": &ch_id }).await?;
        let ch = match existing {
            Some(mut found) => {
                if found.is_disbanded {
                    continue;
                }
                // Sync live Classroom roles/roster so legacy `class:<id>` docs never report stale `my_role: "NONE"`
                found.owner_id = Some(c.teacher_id);
                found.moderator_ids = c.co_teacher_ids;
                found.member_ids = c.student_ids;
                found.join_mode = c.join_mode.as_community_str().to_string();
                found
            }
            None => ChatChannelDoc {
                id: ch_id.clone(),
                kind: "classroom".to_string(),
                name: format!("Lớp {}", c.name),
                description: format!("Kênh thảo luận lớp {}", c.name),
                subject: Some(c.subject),
                grade: if c.grade.is_empty() { None } else { Some(c.grade) },
                classroom_id: Some(c.id),
                owner_id: Some(c.teacher_id),
                moderator_ids: c.co_teacher_ids,
                member_ids: c.student_ids,
                banned_users: Vec::new(),
                is_public: false,
                join_mode: c.join_mode.as_community_str().to_string(),
                is_locked: false,
                slow_mode_sec: 0,
                is_disbanded: false,
                disbanded_at: None,
                last_message_preview: None,
                last_message_at_ms: 0,
                created_at: c.created_at,
            },
        };
        seen_ids.insert(ch.id.clone());
        channels.push(ch);
    }

    // Order cleanly: community -> subject -> study_room -> classroom -> group -> dm
    channels.sort_by(|a, b| {
        let rank = |k: &str| match k {
            "community" => 0,
            "subject" => 1,
            "study_room" => 2,
            "classroom" => 3,
            "group" => 4,
            _ => 5,
        };
        rank(&a.kind)
            .cmp(&rank(&b.kind))
            .then_with(|| b.last_message_at_ms.cmp(&a.last_message_at_ms))
            .then_with(|| a.name.cmp(&b.name))
    });

    let enriched =
        enrich_channels_for_viewer(&db, &state.realtime, &auth.user.id, channels).await;
    Ok(Json(json!({
        "channels": enriched,
        "items": enriched,
        "online_user_ids": state.realtime.online_user_ids(),
    })))
}

/// `GET /api/chat/channels/{id}/messages?beforeId=&limit=30` (legacy `?before=<epoch_ms>` also supported)
pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Query(q): Query<CursorQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let ch = check_channel_access(&db, channel_id.trim(), &auth.user).await?;

    let mut filter = doc! { "channel_id": &ch.id, "deleted": { "$ne": true } };
    let msg_col = db.collection::<ChatMessageDoc>("chat_messages");

    if let Some(before_id) = q.clean_before_id() {
        if let Some(anchor) = db
            .collection::<mongodb::bson::Document>("chat_messages")
            .find_one(doc! { "channel_id": &ch.id, "id": before_id })
            .projection(doc! { "created_at_ms": 1, "id": 1 })
            .await?
        {
            if let Ok(anchor_ms) = anchor.get_i64("created_at_ms") {
                filter.insert(
                    "$or",
                    vec![
                        doc! { "created_at_ms": { "$lt": anchor_ms } },
                        doc! { "created_at_ms": anchor_ms, "id": { "$lt": before_id } },
                    ],
                );
            }
        }
    } else if let Some(before_ms) = q.legacy_before_ms() {
        filter.insert("created_at_ms", doc! { "$lt": before_ms });
    }

    let limit = q.resolve_limit(30, 100);
    let mut fetched = msg_col
        .find(filter)
        .sort(doc! { "created_at_ms": -1, "id": -1 })
        .limit(limit + 1)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let has_more = fetched.len() as i64 > limit;
    fetched.truncate(limit as usize);
    fetched.reverse();

    let next_before_id = if has_more {
        fetched.first().map(|m| m.id.clone())
    } else {
        None
    };
    let next_cursor = if has_more {
        fetched.first().map(|m| m.created_at_ms.to_string())
    } else {
        None
    };
    let views: Vec<serde_json::Value> = fetched.iter().map(chat_message_to_view).collect();

    Ok(Json(json!({
        "channel_id": ch.id,
        "messages": views,
        "items": views,
        "limit": limit,
        "hasMore": has_more,
        "has_more": has_more,
        "nextBeforeId": next_before_id,
        "next_before_id": next_before_id,
        "next_cursor": next_cursor,
    })))
}

#[derive(Deserialize)]
pub struct PostChatMessageRequest {
    #[serde(default)]
    pub content: String,
    #[serde(default, alias = "clientMsgId")]
    pub client_msg_id: Option<String>,
    #[serde(default)]
    pub sticker_id: Option<String>,
    #[serde(default)]
    pub share_card: Option<serde_json::Value>,
    #[serde(default)]
    pub lucky_mlc: Option<serde_json::Value>,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
}

/// Shared non-blocking chat dispatcher used by BOTH WS `chat:send` and REST `POST /api/chat/channels/{id}/messages`.
/// Enforces disbanded, banned, room lock, slow-mode, granular restrictions, and sticker ownership.
/// Broadcasts immediately on `RealtimeHub` and enqueues MongoDB insert on `state.chat_persist` so broadcast never blocks.
async fn dispatch_chat_message(
    state: &AppState,
    user: &User,
    channel_id: &str,
    req: PostChatMessageRequest,
) -> AppResult<(String, i64, serde_json::Value)> {
    check_chat_rate_limit(&user.id)?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), user).await?;

    // Load active global + channel restrictions/mutes
    let active_mutes: Vec<ChatMuteDoc> = db
        .collection::<ChatMuteDoc>("chat_mutes")
        .find(doc! {
            "user_id": &user.id,
            "$and": [
                {
                    "$or": [
                        { "is_permanent": true },
                        { "muted_until_ms": { "$gt": now_ms } },
                    ]
                },
                {
                    "$or": [
                        { "channel_id": null },
                        { "channel_id": &ch.id },
                    ]
                }
            ]
        })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let (mut filtered_content, _hits) = filter_chat_content(&req.content);
    let runtime_cfg = crate::routes::admin_v3::load_runtime_config(&state, &db).await;
    if !runtime_cfg.custom_banned_words.is_empty() && !filtered_content.is_empty() {
        let mut lower_buf = filtered_content.to_lowercase();
        for bad in &runtime_cfg.custom_banned_words {
            if !bad.is_empty() && lower_buf.contains(bad.as_str()) {
                filtered_content = filtered_content.replace(bad.as_str(), "***");
                lower_buf = filtered_content.to_lowercase();
            }
        }
    }
    if runtime_cfg.block_spam_links && !user.role.is_moderator() {
        let low = filtered_content.to_lowercase();
        if (low.contains("http://") || low.contains("https://") || low.contains("t.me/") || low.contains("bit.ly/"))
            && !low.contains("metalearn")
        {
            return Err(AppError::validation(
                "SPAM_LINK_BLOCKED",
                "Liên kết ngoài hiện đang bị hạn chế để chống spam trong phòng trò chuyện.",
            ));
        }
    }
    let attachments: Vec<ChatAttachment> = req.attachments.into_iter().take(4).collect();
    let clean_sticker = req
        .sticker_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 128 && !s.chars().any(char::is_control))
        .map(str::to_string);

    check_message_enforcement(
        &ch,
        user,
        classroom.as_ref(),
        &active_mutes,
        &filtered_content,
        req.share_card.as_ref(),
        &attachments,
        now_ms,
    )?;

    if filtered_content.is_empty()
        && clean_sticker.is_none()
        && attachments.is_empty()
        && req.share_card.is_none()
        && req.lucky_mlc.is_none()
    {
        return Err(AppError::bad_request(
            "Tin nhắn không được để trống.",
        ));
    }
    if filtered_content.chars().count() > 2000 {
        return Err(AppError::validation(
            "MESSAGE_TOO_LONG",
            "Tin nhắn tối đa 2000 ký tự.",
        ));
    }

    // Slow-mode enforcement (bypassed for OWNER / MODERATOR / ADMIN)
    let is_mod = is_room_moderator_or_above(&ch, user, classroom.as_ref());
    if ch.slow_mode_sec > 0 && !is_mod {
        if let Err(retry_after) =
            state
                .realtime
                .check_slow_mode(&ch.id, &user.id, ch.slow_mode_sec, now_ms)
        {
            return Err(AppError::slow_mode(
                retry_after,
                format!("Chế độ chậm đang bật ({}s). Vui lòng chờ {} giây.", ch.slow_mode_sec, retry_after),
            ));
        }
    }

    // Load sender wallet once for both sticker ownership check and equipped cosmetics
    let wallet_opt = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &user.id })
        .await
        .ok()
        .flatten();

    if let Some(ref sid) = clean_sticker {
        let owned = wallet_opt
            .as_ref()
            .map(|w| w.owned_items.as_slice())
            .unwrap_or(&[]);
        if !is_sticker_allowed(owned, sid) {
            return Err(AppError::item_not_owned(
                sid.clone(),
                "Bạn chưa sở hữu bộ nhãn dán này.",
            ));
        }
    }

    let cosmetics = wallet_opt
        .map(|w| ChatSenderCosmetics {
            avatar: w.equipped.avatar,
            avatar_frame: w.equipped.avatar_frame,
            title: w.equipped.title,
            badge: w.equipped.badge,
            chat_bubble: w.equipped.chat_bubble,
            custom_avatar_url: w.equipped.custom_avatar_url,
        })
        .unwrap_or_default();

    let client_msg_id = sanitize_client_msg_id(req.client_msg_id.as_deref());
    let msg = ChatMessageDoc {
        id: Uuid::new_v4().to_string(),
        channel_id: ch.id.clone(),
        sender_id: user.id.clone(),
        sender_username: user.username.clone(),
        sender_name: user.full_name.clone(),
        sender_role: user.role.as_str().to_string(),
        sender_cosmetics: cosmetics,
        content: filtered_content.clone(),
        sticker_id: clean_sticker.clone(),
        share_card: req.share_card,
        lucky_mlc: req.lucky_mlc,
        attachments,
        reactions: HashMap::new(),
        deleted: false,
        deleted_reason: None,
        deleted_by: None,
        created_at: now_iso(),
        created_at_ms: now_ms,
    };

    if ch.slow_mode_sec > 0 && !is_mod {
        state.realtime.record_slow_mode(&ch.id, &user.id, now_ms);
    }

    let preview: String = if !filtered_content.is_empty() {
        filtered_content.chars().take(80).collect()
    } else if clean_sticker.is_some() {
        "[Nhãn dán]".to_string()
    } else {
        "[Thẻ chia sẻ]".to_string()
    };

    let msg_id = msg.id.clone();
    let view = chat_message_to_view_with_client_id(&msg, client_msg_id.as_deref());
    let ev = RealtimeEvent::new("chat:message", Some(ch.id.clone()), view.clone());
    state.realtime.publish_room(&ch.id, ev.clone());
    if ch.kind == "dm" {
        state.realtime.push_users(&ch.member_ids, ev);
    }

    // Non-blocking async MongoDB persistence + channel preview + quest tracking
    state.chat_persist.enqueue(
        ChatPersistJob::SaveMessage {
            msg,
            preview,
            quest_user_id: user.id.clone(),
        },
        state.db.clone(),
        state.realtime.clone(),
    );

    Ok((msg_id, now_ms, view))
}

/// `POST /api/chat/channels/{id}/messages`
pub async fn post_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<PostChatMessageRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let (_msg_id, _ts, view) = dispatch_chat_message(&state, &auth.user, &channel_id, req).await?;
    Ok(Json(view))
}

#[derive(Deserialize)]
pub struct ReactMessageRequest {
    pub emoji: String,
}

/// `POST /api/chat/messages/{id}/react`
pub async fn react_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(msg_id): Path<String>,
    Json(req): Json<ReactMessageRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let emoji: String = req.emoji.trim().chars().take(12).collect();
    if emoji.is_empty() {
        return Err(AppError::bad_request("Biểu cảm không hợp lệ."));
    }
    let db = state.db.get().await?;
    let col = db.collection::<ChatMessageDoc>("chat_messages");
    let mut msg = col
        .find_one(doc! { "id": msg_id.trim(), "deleted": { "$ne": true } })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tin nhắn."))?;

    check_channel_access(&db, &msg.channel_id, &auth.user).await?;

    let list = msg.reactions.entry(emoji.clone()).or_default();
    if let Some(pos) = list.iter().position(|u| u == &auth.user.id) {
        list.remove(pos);
        if list.is_empty() {
            msg.reactions.remove(&emoji);
        }
    } else {
        list.push(auth.user.id.clone());
    }

    let bson_reactions = mongodb::bson::to_bson(&msg.reactions)
        .map_err(|_| AppError::internal("Không thể mã hóa biểu cảm."))?;
    col.update_one(
        doc! { "id": &msg.id },
        doc! { "$set": { "reactions": bson_reactions } },
    )
    .await?;

    state.realtime.publish_room(
        &msg.channel_id,
        RealtimeEvent::new(
            "chat:reaction",
            Some(msg.channel_id.clone()),
            json!({
                "message_id": msg.id,
                "channel_id": msg.channel_id,
                "reactions": msg.reactions,
            }),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "message_id": msg.id,
        "reactions": msg.reactions,
    })))
}

/// `DELETE /api/chat/messages/{id}`
pub async fn delete_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(msg_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<ChatMessageDoc>("chat_messages");
    let msg = col
        .find_one(doc! { "id": msg_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tin nhắn."))?;

    let channel = db
        .collection::<ChatChannelDoc>("chat_channels")
        .find_one(doc! { "id": &msg.channel_id })
        .await?;
    let classroom = if let Some(class_id) = msg.channel_id.strip_prefix("class:") {
        db.collection::<Classroom>("classes")
            .find_one(doc! { "id": class_id })
            .await?
    } else {
        None
    };

    if !can_delete_chat_message_in_channel(&msg, &auth.user, channel.as_ref(), classroom.as_ref()) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền xóa tin nhắn này.",
        ));
    }

    col.update_one(
        doc! { "id": &msg.id },
        doc! { "$set": { "deleted": true, "content": "[Tin nhắn đã thu hồi]" } },
    )
    .await?;

    state.realtime.publish_room(
        &msg.channel_id,
        RealtimeEvent::new(
            "chat:message_deleted",
            Some(msg.channel_id.clone()),
            json!({ "message_id": msg.id, "channel_id": msg.channel_id }),
        ),
    );

    Ok(Json(json!({ "ok": true })))
}

/// `POST /api/chat/dm/{user_id}` — Opens or creates a deterministic 1-1 Direct Message channel.
pub async fn open_dm_channel(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(peer_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let peer_id = peer_id.trim();
    if peer_id.is_empty() || peer_id == auth.user.id {
        return Err(AppError::bad_request(
            "Không thể tạo hội thoại trực tiếp với chính mình.",
        ));
    }
    let db = state.db.get().await?;
    let peer = db
        .collection::<User>("users")
        .find_one(doc! { "id": peer_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    let mut pair = [auth.user.id.clone(), peer.id.clone()];
    pair.sort();
    let dm_id = format!("dm:{}:{}", pair[0], pair[1]);

    let col = db.collection::<ChatChannelDoc>("chat_channels");
    let ch = if let Some(existing) = col.find_one(doc! { "id": &dm_id }).await? {
        existing
    } else {
        let fresh = ChatChannelDoc {
            id: dm_id,
            kind: "dm".to_string(),
            name: peer.full_name,
            description: "Tin nhắn trực tiếp 1-1".to_string(),
            subject: None,
            grade: None,
            classroom_id: None,
            owner_id: None,
            moderator_ids: Vec::new(),
            member_ids: pair.to_vec(),
            banned_users: Vec::new(),
            is_public: false,
            join_mode: "INVITE_ONLY".to_string(),
            is_locked: false,
            slow_mode_sec: 0,
            is_disbanded: false,
            disbanded_at: None,
            last_message_preview: None,
            last_message_at_ms: chrono::Utc::now().timestamp_millis(),
            created_at: now_iso(),
        };
        let _ = col.insert_one(&fresh).await;
        fresh
    };
    let mut enriched =
        enrich_channels_for_viewer(&db, &state.realtime, &auth.user.id, vec![ch]).await;
    Ok(Json(enriched.pop().unwrap_or_else(|| json!({}))))
}

#[derive(Deserialize, Default)]
pub struct SearchChatUsersQuery {
    pub q: Option<String>,
}

/// `GET /api/chat/users/search?q=`
pub async fn search_chat_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SearchChatUsersQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let q = query.q.as_deref().unwrap_or("").trim();
    let db = state.db.get().await?;
    let mut filter = doc! { "id": { "$ne": &auth.user.id }, "is_active": true };
    if !q.is_empty() {
        let esc = regex::escape(q);
        filter.insert(
            "$or",
            vec![
                doc! { "full_name": { "$regex": &esc, "$options": "i" } },
                doc! { "username": { "$regex": &esc, "$options": "i" } },
            ],
        );
    }
    let users = db
        .collection::<User>("users")
        .find(filter)
        .limit(20)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let uids: Vec<String> = users.iter().map(|u| u.id.clone()).collect();
    let wallet_map: HashMap<String, UserWalletDoc> = if uids.is_empty() {
        HashMap::new()
    } else {
        db.collection::<UserWalletDoc>("user_wallets")
            .find(doc! { "user_id": { "$in": &uids } })
            .await?
            .try_collect::<Vec<_>>()
            .await?
            .into_iter()
            .map(|w| (w.user_id.clone(), w))
            .collect()
    };
    let items: Vec<serde_json::Value> = users
        .into_iter()
        .map(|u| {
            let w = wallet_map.get(&u.id);
            json!({
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "role": u.role,
                "grade_level": u.grade_level,
                "avatar": w.map(|x| &x.equipped.avatar).filter(|s| !s.is_empty()),
                "avatar_frame": w.map(|x| &x.equipped.avatar_frame).filter(|s| !s.is_empty()),
                "online": state.realtime.is_online(&u.id),
            })
        })
        .collect();
    Ok(Json(json!({ "users": items, "items": items })))
}

#[derive(Deserialize)]
pub struct ReportChatRequest {
    pub message_id: String,
    pub reason: String,
}

/// `POST /api/chat/report`
pub async fn report_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ReportChatRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let reason = req.reason.trim();
    if reason.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập lý do báo cáo."));
    }
    let db = state.db.get().await?;
    let msg = db
        .collection::<ChatMessageDoc>("chat_messages")
        .find_one(doc! { "id": req.message_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tin nhắn."))?;

    let report = ChatReportDoc {
        id: Uuid::new_v4().to_string(),
        message_id: msg.id,
        channel_id: msg.channel_id,
        reporter_id: auth.user.id,
        reporter_name: auth.user.full_name,
        reason: reason.chars().take(400).collect(),
        status: "open".to_string(),
        message_preview: Some(msg.content.chars().take(180).collect()),
        sender_id: Some(msg.sender_id),
        sender_name: Some(msg.sender_name),
        resolved_by: None,
        resolution_action: None,
        resolution_note: None,
        resolved_at: None,
        created_at: now_iso(),
        created_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    db.collection::<ChatReportDoc>("chat_reports")
        .insert_one(report)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct MuteChatUserRequest {
    pub user_id: String,
    #[serde(default)]
    pub channel_id: Option<String>,
    pub duration_minutes: u64,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/chat/mute` (Admin globally/per-channel; Teacher strictly for own managed `class:<id>` channel)
pub async fn mute_chat_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<MuteChatUserRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let clean_channel_id = req
        .channel_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let classroom = if let Some(class_id) = clean_channel_id
        .as_deref()
        .and_then(|cid| cid.strip_prefix("class:"))
    {
        db.collection::<Classroom>("classes")
            .find_one(doc! { "id": class_id })
            .await?
    } else {
        None
    };

    if !can_mute_in_channel(&auth.user, clean_channel_id.as_deref(), classroom.as_ref()) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            if auth.user.role == Role::Teacher {
                "Giáo viên chỉ có quyền tắt chat thành viên trong kênh lớp học mà mình quản lý."
            } else {
                "Chỉ quản trị viên hoặc giáo viên quản lý lớp mới có quyền tắt chat thành viên."
            },
        ));
    }

    let target_uid = req.user_id.trim();
    if target_uid.is_empty() {
        return Err(AppError::bad_request("Thiếu mã người dùng cần tắt chat."));
    }
    let target_user = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_uid })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng cần tắt chat."))?;
    let channel_doc = if let Some(ref cid) = clean_channel_id {
        db.collection::<ChatChannelDoc>("chat_channels")
            .find_one(doc! { "id": cid })
            .await?
    } else {
        None
    };
    validate_legacy_mute_target(
        &auth.user,
        &target_user,
        channel_doc.as_ref(),
        classroom.as_ref(),
    )?;

    let mins = req.duration_minutes.clamp(1, 43_200);
    let until_ms = chrono::Utc::now().timestamp_millis() + (mins as i64) * 60_000;
    let mute = ChatMuteDoc {
        id: Uuid::new_v4().to_string(),
        user_id: target_uid.to_string(),
        channel_id: clean_channel_id,
        muted_until_ms: until_ms,
        mute_chat: true,
        ban_images: false,
        ban_links: false,
        ban_exam_share: false,
        is_permanent: false,
        duration_preset: None,
        reason: req.reason.trim().chars().take(300).collect(),
        muted_by: auth.user.id.clone(),
        created_at: now_iso(),
    };
    db.collection::<ChatMuteDoc>("chat_mutes")
        .insert_one(&mute)
        .await?;

    if auth.user.role == Role::Admin {
        crate::routes::admin_v2::record_admin_audit(
            &db,
            &auth.user,
            "CHAT_MUTE",
            "user",
            Some(mute.user_id.clone()),
            &mute.reason,
            json!({ "duration_minutes": mins, "channel_id": mute.channel_id }),
        )
        .await;
    }

    Ok(Json(json!({ "ok": true, "mute": mute })))
}

// =========================================================================
// 3. PHASE 3 CUSTOM ROOMS, PUBLIC STUDY ROOMS & FULL CREATOR/MOD RBAC
// =========================================================================

#[derive(Deserialize)]
pub struct CreateChatRoomRequest {
    /// "group" | "study_room" | "dm"
    pub kind: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default)]
    pub is_public: Option<bool>,
    #[serde(default)]
    pub join_mode: Option<String>,
    #[serde(default)]
    pub invite_identifiers: Vec<String>,
    #[serde(default, alias = "user_id")]
    pub peer_id: Option<String>,
}

/// `POST /api/chat/rooms` — Creates custom group, public study room, or reuses/creates 1-1 DM.
/// Invited users receive Two-Way Consent `PENDING_INVITEE` invites (NEVER force-added!).
pub async fn create_room(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateChatRoomRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let kind = req.kind.trim().to_ascii_lowercase();
    let db = state.db.get().await?;
    let col = db.collection::<ChatChannelDoc>("chat_channels");

    if kind == "dm" {
        let ident = req
            .peer_id
            .as_deref()
            .or_else(|| req.invite_identifiers.first().map(String::as_str))
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::bad_request("Vui lòng cung cấp người nhận cho hội thoại trực tiếp (DM).")
            })?;
        let peer = resolve_user_by_identifier(&db, ident).await?;
        if !peer.is_active {
            return Err(AppError::forbidden(
                "ACCOUNT_INACTIVE",
                "Tài khoản người nhận hiện đang bị khóa.",
            ));
        }
        if peer.id == auth.user.id {
            return Err(AppError::bad_request(
                "Không thể tạo hội thoại trực tiếp với chính mình.",
            ));
        }
        let mut pair = [auth.user.id.clone(), peer.id.clone()];
        pair.sort();
        let dm_id = format!("dm:{}:{}", pair[0], pair[1]);
        let ch = if let Some(existing) = col.find_one(doc! { "id": &dm_id }).await? {
            existing
        } else {
            let fresh = ChatChannelDoc {
                id: dm_id,
                kind: "dm".to_string(),
                name: peer.full_name,
                description: "Tin nhắn trực tiếp 1-1".to_string(),
                subject: None,
                grade: None,
                classroom_id: None,
                owner_id: None,
                moderator_ids: Vec::new(),
                member_ids: pair.to_vec(),
                banned_users: Vec::new(),
                is_public: false,
                join_mode: "INVITE_ONLY".to_string(),
                is_locked: false,
                slow_mode_sec: 0,
                is_disbanded: false,
                disbanded_at: None,
                last_message_preview: None,
                last_message_at_ms: chrono::Utc::now().timestamp_millis(),
                created_at: now_iso(),
            };
            let _ = col.insert_one(&fresh).await;
            fresh
        };
        let mut enriched =
            enrich_channels_for_viewer(&db, &state.realtime, &auth.user.id, vec![ch]).await;
        let view = enriched.pop().unwrap_or_else(|| json!({}));
        return Ok(Json(json!({
            "ok": true,
            "channel": view,
            "invited_count": 0,
            "invites": [],
            "invite_errors": [],
        })));
    }

    if !matches!(kind.as_str(), "group" | "study_room") {
        return Err(AppError::validation(
            "INVALID_ROOM_KIND",
            "Loại phòng không hợp lệ (chỉ hỗ trợ group, study_room hoặc dm).",
        ));
    }

    let name: String = req.name.trim().chars().take(80).collect();
    if name.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tên phòng/nhóm."));
    }
    let is_public = req.is_public.unwrap_or(kind == "study_room");
    let default_jm = if kind == "study_room" {
        "OPEN"
    } else if is_public {
        "APPROVAL"
    } else {
        "INVITE_ONLY"
    };
    let join_mode = match req.join_mode.as_deref() {
        Some(raw) if !raw.trim().is_empty() => normalize_room_join_mode(raw).ok_or_else(|| {
            AppError::validation(
                "INVALID_JOIN_MODE",
                "Chế độ tham gia chỉ hỗ trợ OPEN, APPROVAL hoặc INVITE_ONLY.",
            )
        })?,
        _ => default_jm,
    };

    let ch = ChatChannelDoc {
        id: format!("{kind}:{}", Uuid::new_v4()),
        kind: kind.clone(),
        name,
        description: req
            .description
            .unwrap_or_default()
            .trim()
            .chars()
            .take(400)
            .collect(),
        subject: req
            .subject
            .map(|s| s.trim().chars().take(64).collect::<String>())
            .filter(|s| !s.is_empty()),
        grade: req
            .grade
            .map(|s| s.trim().chars().take(32).collect::<String>())
            .filter(|s| !s.is_empty()),
        classroom_id: None,
        owner_id: Some(auth.user.id.clone()),
        moderator_ids: Vec::new(),
        member_ids: vec![auth.user.id.clone()],
        banned_users: Vec::new(),
        is_public,
        join_mode: join_mode.to_string(),
        is_locked: false,
        slow_mode_sec: 0,
        is_disbanded: false,
        disbanded_at: None,
        last_message_preview: None,
        last_message_at_ms: chrono::Utc::now().timestamp_millis(),
        created_at: now_iso(),
    };
    col.insert_one(&ch).await?;

    // Send Two-Way Consent invites for any provided identifiers (NEVER force-add!)
    let mut invites = Vec::new();
    let mut invite_errors = Vec::new();
    for raw_ident in req.invite_identifiers.into_iter().take(25) {
        let trimmed = raw_ident.trim();
        if trimmed.is_empty() {
            continue;
        }
        match create_invite_inner(&state, &db, &auth.user, "CHAT_ROOM", &ch.id, trimmed, None).await
        {
            Ok((mreq, _u)) => invites.push(mreq),
            Err(e) => invite_errors.push(json!({
                "identifier": trimmed,
                "code": e.code_str(),
                "error": e.to_string(),
            })),
        }
    }

    let mut enriched =
        enrich_channels_for_viewer(&db, &state.realtime, &auth.user.id, vec![ch]).await;
    let view = enriched.pop().unwrap_or_else(|| json!({}));

    Ok(Json(json!({
        "ok": true,
        "channel": view,
        "invited_count": invites.len(),
        "invites": invites,
        "invite_errors": invite_errors,
    })))
}

#[derive(Deserialize, Default)]
pub struct PublicStudyRoomsQuery {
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

/// `GET /api/public/study-rooms?q=&subject=&grade=&page=1&limit=12`
pub async fn list_public_study_rooms(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: HeaderMap,
    Query(q): Query<PublicStudyRoomsQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(12).clamp(1, 50);
    let skip = (page - 1).saturating_mul(limit);

    let mut filter = doc! {
        "kind": { "$in": ["study_room", "group"] },
        "is_public": true,
        "is_disbanded": { "$ne": true },
    };
    if let Some(sub) = q
        .subject
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        let norm = normalize_vn(sub);
        let pattern = if norm == "vat li" || norm == "vat ly" {
            r"v[aăâàáạảãằắặẳẵầấậẩẫ]t\s*l[iíìỉĩịyýỳỷỹỵ]".to_string()
        } else {
            regex::escape(sub)
        };
        filter.insert("subject", doc! { "$regex": pattern, "$options": "i" });
    }
    if let Some(gr) = q
        .grade
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        filter.insert("grade", doc! { "$regex": regex::escape(gr), "$options": "i" });
    }
    if let Some(jm) = q.join_mode.as_deref().and_then(normalize_room_join_mode) {
        filter.insert("join_mode", jm);
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(search), "$options": "i" };
        filter.insert(
            "$or",
            vec![
                doc! { "name": re.clone() },
                doc! { "description": re.clone() },
                doc! { "subject": re },
            ],
        );
    }

    let col = db.collection::<mongodb::bson::Document>("chat_channels");
    let total = col.count_documents(filter.clone()).await?;
    let sort_mode = q
        .sort
        .as_deref()
        .unwrap_or("popular")
        .trim()
        .to_ascii_lowercase();
    let sort_stage = if sort_mode == "newest" {
        doc! { "created_at": -1 }
    } else {
        doc! { "computed_member_count": -1, "last_message_at_ms": -1 }
    };

    let pipeline = vec![
        doc! { "$match": filter },
        doc! {
            "$addFields": {
                "computed_member_count": { "$size": { "$ifNull": ["$member_ids", []] } }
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
    let mut rooms: Vec<ChatChannelDoc> = Vec::with_capacity(raw_docs.len());
    for d in raw_docs {
        if let Ok(ch) = mongodb::bson::from_document::<ChatChannelDoc>(d) {
            rooms.push(ch);
        }
    }

    let mut pending_map: HashMap<String, String> = HashMap::new();
    if let Some(ref user) = opt_auth.0 {
        if !rooms.is_empty() {
            let room_ids: Vec<String> = rooms.iter().map(|r| r.id.clone()).collect();
            let now_ms = chrono::Utc::now().timestamp_millis();
            if let Ok(cur) = db
                .collection::<MembershipRequestDoc>("membership_requests")
                .find(doc! {
                    "target_kind": "CHAT_ROOM",
                    "target_id": { "$in": &room_ids },
                    "user_id": &user.id,
                    "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
                    "expires_at_ms": { "$gt": now_ms },
                })
                .await
            {
                if let Ok(list) = cur.try_collect::<Vec<_>>().await {
                    for r in list {
                        pending_map
                            .entry(r.target_id)
                            .and_modify(|e| {
                                if r.status == "PENDING_INVITEE" {
                                    *e = r.status.clone();
                                }
                            })
                            .or_insert(r.status);
                    }
                }
            }
        }
    }

    let owner_ids: Vec<String> = rooms
        .iter()
        .filter_map(|r| r.owner_id.clone())
        .filter(|s| !s.is_empty())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    let mut owner_names: HashMap<String, String> = HashMap::new();
    if !owner_ids.is_empty() {
        if let Ok(cur) = db
            .collection::<User>("users")
            .find(doc! { "id": { "$in": &owner_ids } })
            .await
        {
            if let Ok(users) = cur.try_collect::<Vec<_>>().await {
                for u in users {
                    owner_names.insert(u.id, u.full_name);
                }
            }
        }
    }

    let items: Vec<serde_json::Value> = rooms
        .into_iter()
        .map(|ch| {
            let my_status = match opt_auth.0.as_ref() {
                None => "NONE".to_string(),
                Some(u) => {
                    if ch.banned_users.iter().any(|b| b.user_id == u.id) {
                        "BANNED".to_string()
                    } else {
                        match resolve_room_role(&ch, &u.id, None) {
                            RoomRole::Owner => "OWNER".to_string(),
                            RoomRole::Moderator => "MODERATOR".to_string(),
                            RoomRole::Member => "MEMBER".to_string(),
                            RoomRole::None => pending_map
                                .get(&ch.id)
                                .cloned()
                                .unwrap_or_else(|| "NONE".to_string()),
                        }
                    }
                }
            };
            let owner_name = ch
                .owner_id
                .as_deref()
                .and_then(|oid| owner_names.get(oid))
                .cloned();
            json!({
                "id": ch.id,
                "kind": ch.kind,
                "name": ch.name,
                "description": ch.description,
                "subject": ch.subject.unwrap_or_default(),
                "grade": ch.grade.unwrap_or_default(),
                "owner_id": ch.owner_id,
                "owner_name": owner_name,
                "member_count": ch.member_ids.len(),
                "join_mode": ch.join_mode,
                "is_public": ch.is_public,
                "is_locked": ch.is_locked,
                "slow_mode_sec": ch.slow_mode_sec,
                "created_at": ch.created_at,
                "my_membership_status": my_status,
            })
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
    let policy = if opt_auth.0.is_some() {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_DISCOVERY
    };
    Ok(json_response_with_etag(&headers, &payload, policy, None))
}

#[derive(Deserialize)]
pub struct UpdateRoomSettingsRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub is_public: Option<bool>,
    pub join_mode: Option<String>,
    pub is_locked: Option<bool>,
    pub slow_mode_sec: Option<u32>,
}

/// `PATCH /api/chat/channels/{id}/settings` — OWNER / MODERATOR / ADMIN.
pub async fn update_room_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<UpdateRoomSettingsRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán."));
    }
    if !is_room_moderator_or_above(&ch, &auth.user, classroom.as_ref()) {
        return Err(AppError::forbidden(
            "MOD_REQUIRED",
            "Chỉ chủ phòng, phó quản trị hoặc quản trị viên mới có quyền đổi cài đặt phòng.",
        ));
    }

    let mut set_doc = doc! {};
    let mut changes = serde_json::Map::new();
    if let Some(name) = req.name {
        let trimmed: String = name.trim().chars().take(80).collect();
        if !trimmed.is_empty() {
            set_doc.insert("name", &trimmed);
            changes.insert("name".into(), json!(trimmed));
        }
    }
    if let Some(desc) = req.description {
        let trimmed: String = desc.trim().chars().take(400).collect();
        set_doc.insert("description", &trimmed);
        changes.insert("description".into(), json!(trimmed));
    }
    if let Some(sub) = req.subject {
        let trimmed: String = sub.trim().chars().take(64).collect();
        if trimmed.is_empty() {
            set_doc.insert("subject", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("subject", &trimmed);
        }
        changes.insert("subject".into(), json!(trimmed));
    }
    if let Some(gr) = req.grade {
        let trimmed: String = gr.trim().chars().take(32).collect();
        if trimmed.is_empty() {
            set_doc.insert("grade", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("grade", &trimmed);
        }
        changes.insert("grade".into(), json!(trimmed));
    }
    if let Some(is_pub) = req.is_public {
        set_doc.insert("is_public", is_pub);
        changes.insert("is_public".into(), json!(is_pub));
    }
    if let Some(raw_jm) = req.join_mode {
        let jm = normalize_room_join_mode(&raw_jm).ok_or_else(|| {
            AppError::validation(
                "INVALID_JOIN_MODE",
                "Chế độ tham gia chỉ hỗ trợ OPEN, APPROVAL hoặc INVITE_ONLY.",
            )
        })?;
        set_doc.insert("join_mode", jm);
        changes.insert("join_mode".into(), json!(jm));
    }
    if let Some(locked) = req.is_locked {
        set_doc.insert("is_locked", locked);
        changes.insert("is_locked".into(), json!(locked));
    }
    if let Some(sm) = req.slow_mode_sec {
        let valid_sm = validate_slow_mode_sec(sm)?;
        set_doc.insert("slow_mode_sec", valid_sm as i32);
        changes.insert("slow_mode_sec".into(), json!(valid_sm));
    }

    let col = db.collection::<ChatChannelDoc>("chat_channels");
    if !set_doc.is_empty() {
        col.update_one(doc! { "id": &ch.id }, doc! { "$set": set_doc })
            .await?;
    }
    let updated = col
        .find_one(doc! { "id": &ch.id })
        .await?
        .unwrap_or(ch);

    record_room_audit_log(
        &db,
        &updated.id,
        "CHAT_ROOM",
        &auth.user,
        "SETTINGS_UPDATE",
        None,
        None,
        "",
        serde_json::Value::Object(changes),
    )
    .await;

    let mut enriched =
        enrich_channels_for_viewer(&db, &state.realtime, &auth.user.id, vec![updated.clone()]).await;
    let view = enriched.pop().unwrap_or_else(|| json!({}));

    state.realtime.publish_room(
        &updated.id,
        RealtimeEvent::new(
            "chat:room_updated",
            Some(updated.id.clone()),
            json!({
                "channel_id": updated.id,
                "name": updated.name,
                "description": updated.description,
                "is_public": updated.is_public,
                "join_mode": updated.join_mode,
                "is_locked": updated.is_locked,
                "slow_mode_sec": updated.slow_mode_sec,
                "owner_id": updated.owner_id,
                "moderator_ids": updated.moderator_ids,
            }),
        ),
    );

    Ok(Json(json!({ "ok": true, "channel": view })))
}

/// `GET /api/chat/channels/{id}/members` — Lists members + roles + active restrictions; `banned_users` only for OWNER/MOD/ADMIN.
pub async fn list_room_members(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    let is_mod = is_room_moderator_or_above(&ch, &auth.user, classroom.as_ref());

    let mut member_ids: Vec<String> = Vec::new();
    if let Some(ref c) = classroom {
        member_ids.push(c.teacher_id.clone());
        member_ids.extend(c.co_teacher_ids.clone());
        member_ids.extend(c.student_ids.clone());
    } else {
        if let Some(ref oid) = ch.owner_id {
            member_ids.push(oid.clone());
        }
        member_ids.extend(ch.moderator_ids.clone());
        member_ids.extend(ch.member_ids.clone());
    }
    member_ids.sort();
    member_ids.dedup();

    let mut lookup_ids = member_ids.clone();
    if is_mod {
        for b in &ch.banned_users {
            lookup_ids.push(b.user_id.clone());
        }
        lookup_ids.sort();
        lookup_ids.dedup();
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let (users_list, wallets_list, mutes_list) = tokio::try_join!(
        async {
            if lookup_ids.is_empty() {
                return Ok(Vec::new());
            }
            let cur = db
                .collection::<User>("users")
                .find(doc! { "id": { "$in": &lookup_ids } })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            if member_ids.is_empty() {
                return Ok(Vec::new());
            }
            let cur = db
                .collection::<UserWalletDoc>("user_wallets")
                .find(doc! { "user_id": { "$in": &member_ids } })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        },
        async {
            let cur = db
                .collection::<ChatMuteDoc>("chat_mutes")
                .find(doc! {
                    "channel_id": &ch.id,
                    "$or": [
                        { "is_permanent": true },
                        { "muted_until_ms": { "$gt": now_ms } },
                    ]
                })
                .await?;
            cur.try_collect::<Vec<_>>().await.map_err(AppError::from)
        }
    )?;

    let user_map: HashMap<String, User> = users_list.into_iter().map(|u| (u.id.clone(), u)).collect();
    let wallet_map: HashMap<String, UserWalletDoc> = wallets_list
        .into_iter()
        .map(|w| (w.user_id.clone(), w))
        .collect();
    let mut mute_map: HashMap<String, ChatMuteDoc> = HashMap::new();
    for m in mutes_list {
        mute_map.insert(m.user_id.clone(), m);
    }

    let mut members: Vec<serde_json::Value> = member_ids
        .iter()
        .filter_map(|uid| {
            let u = user_map.get(uid)?;
            let role = resolve_room_role(&ch, uid, classroom.as_ref());
            let w = wallet_map.get(uid);
            let restriction = mute_map.get(uid).map(|m| {
                json!({
                    "muted_until_ms": m.muted_until_ms,
                    "is_permanent": m.is_permanent,
                    "duration_preset": m.duration_preset,
                    "mute_chat": m.mute_chat,
                    "ban_images": m.ban_images,
                    "ban_links": m.ban_links,
                    "ban_exam_share": m.ban_exam_share,
                    "reason": m.reason,
                })
            });
            Some(json!({
                "id": u.id,
                "user_id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "user_role": u.role,
                "role": role.as_str(),
                "online": state.realtime.is_online(&u.id),
                "avatar": w.map(|x| &x.equipped.avatar).filter(|s| !s.is_empty()),
                "avatar_frame": w.map(|x| &x.equipped.avatar_frame).filter(|s| !s.is_empty()),
                "restriction": restriction,
            }))
        })
        .collect();

    members.sort_by_key(|m| match m["role"].as_str().unwrap_or("MEMBER") {
        "OWNER" => 0,
        "MODERATOR" => 1,
        _ => 2,
    });

    let banned_users: Vec<serde_json::Value> = if is_mod {
        ch.banned_users
            .iter()
            .map(|b| {
                let u = user_map.get(&b.user_id);
                json!({
                    "user_id": b.user_id,
                    "username": u.map(|x| x.username.as_str()).unwrap_or(""),
                    "full_name": u.map(|x| x.full_name.as_str()).unwrap_or("Người dùng"),
                    "reason": b.reason,
                    "banned_by": b.banned_by,
                    "banned_at_ms": b.banned_at_ms,
                })
            })
            .collect()
    } else {
        Vec::new()
    };

    Ok(Json(json!({
        "channel_id": ch.id,
        "my_role": resolve_room_role(&ch, &auth.user.id, classroom.as_ref()).as_str(),
        "can_moderate": is_mod,
        "members": members,
        "banned_users": banned_users,
    })))
}

#[derive(Deserialize)]
pub struct UpdateMemberRoleRequest {
    pub user_id: String,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub action: Option<String>,
}

/// `POST /api/chat/channels/{id}/members/role` — OWNER/ADMIN promote/demote MODERATOR, or OWNER-only TRANSFER_OWNERSHIP.
pub async fn update_room_member_role(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<UpdateMemberRoleRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán."));
    }
    if !matches!(ch.kind.as_str(), "group" | "study_room") {
        return Err(AppError::bad_request(
            "Chỉ có thể đổi vai trò trong nhóm tự tạo hoặc phòng học tập trung.",
        ));
    }

    let target_id = req.user_id.trim();
    if target_id.is_empty() || target_id == auth.user.id {
        return Err(AppError::bad_request("Không thể thay đổi vai trò của chính mình."));
    }
    if resolve_room_role(&ch, target_id, classroom.as_ref()) == RoomRole::None {
        return Err(AppError::not_found("Người dùng này không phải thành viên của phòng."));
    }
    let target_user = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_id })
        .await?;
    let target_name = target_user.as_ref().map(|u| u.full_name.clone());
    let col = db.collection::<ChatChannelDoc>("chat_channels");

    if req
        .action
        .as_deref()
        .map(|s| s.trim().eq_ignore_ascii_case("TRANSFER_OWNERSHIP"))
        .unwrap_or(false)
    {
        // Strictly OWNER-only!
        if ch.owner_id.as_deref() != Some(auth.user.id.as_str()) {
            return Err(AppError::forbidden(
                "OWNER_REQUIRED",
                "Chỉ chủ phòng hiện tại mới có quyền chuyển giao quyền chủ phòng.",
            ));
        }
        col.update_one(
            doc! { "id": &ch.id },
            doc! {
                "$set": { "owner_id": target_id },
                "$pull": { "moderator_ids": target_id },
                "$addToSet": { "member_ids": target_id },
            },
        )
        .await?;
        let _ = col
            .update_one(
                doc! { "id": &ch.id },
                doc! { "$addToSet": { "moderator_ids": &auth.user.id, "member_ids": &auth.user.id } },
            )
            .await;

        record_room_audit_log(
            &db,
            &ch.id,
            "CHAT_ROOM",
            &auth.user,
            "TRANSFER_OWNERSHIP",
            Some(target_id.to_string()),
            target_name,
            "",
            json!({ "from_owner_id": auth.user.id, "to_owner_id": target_id }),
        )
        .await;

        let updated = col.find_one(doc! { "id": &ch.id }).await?.unwrap_or(ch);
        state.realtime.publish_room(
            &updated.id,
            RealtimeEvent::new(
                "chat:room_updated",
                Some(updated.id.clone()),
                json!({
                    "channel_id": updated.id,
                    "owner_id": updated.owner_id,
                    "moderator_ids": updated.moderator_ids,
                    "is_locked": updated.is_locked,
                    "slow_mode_sec": updated.slow_mode_sec,
                }),
            ),
        );
        return Ok(Json(json!({ "ok": true, "owner_id": target_id })));
    }

    if !is_room_owner_or_admin(&ch, &auth.user, classroom.as_ref()) {
        return Err(AppError::forbidden(
            "OWNER_REQUIRED",
            "Chỉ chủ phòng hoặc quản trị viên mới có quyền bổ nhiệm/gỡ phó quản trị.",
        ));
    }
    if ch.owner_id.as_deref() == Some(target_id) {
        return Err(AppError::forbidden(
            "CANNOT_MODIFY_OWNER",
            "Không thể hạ quyền chủ phòng. Vui lòng dùng tính năng Chuyển quyền chủ phòng.",
        ));
    }

    let role_str = req
        .role
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    match role_str.as_str() {
        "MODERATOR" => {
            col.update_one(
                doc! { "id": &ch.id },
                doc! { "$addToSet": { "moderator_ids": target_id } },
            )
            .await?;
        }
        "MEMBER" => {
            col.update_one(
                doc! { "id": &ch.id },
                doc! { "$pull": { "moderator_ids": target_id } },
            )
            .await?;
        }
        _ => {
            return Err(AppError::validation(
                "INVALID_ROLE",
                "Vai trò chỉ hỗ trợ MODERATOR hoặc MEMBER.",
            ));
        }
    }

    record_room_audit_log(
        &db,
        &ch.id,
        "CHAT_ROOM",
        &auth.user,
        "ROLE_CHANGE",
        Some(target_id.to_string()),
        target_name,
        "",
        json!({ "role": role_str }),
    )
    .await;

    let updated = col.find_one(doc! { "id": &ch.id }).await?.unwrap_or(ch);
    state.realtime.publish_room(
        &updated.id,
        RealtimeEvent::new(
            "chat:room_updated",
            Some(updated.id.clone()),
            json!({
                "channel_id": updated.id,
                "owner_id": updated.owner_id,
                "moderator_ids": updated.moderator_ids,
                "is_locked": updated.is_locked,
                "slow_mode_sec": updated.slow_mode_sec,
            }),
        ),
    );

    Ok(Json(json!({ "ok": true, "user_id": target_id, "role": role_str })))
}

#[derive(Deserialize)]
pub struct RestrictMemberRequest {
    pub user_id: String,
    /// "10m" | "1h" | "24h" | "permanent" | "clear"
    pub duration: String,
    #[serde(default)]
    pub mute_chat: Option<bool>,
    #[serde(default)]
    pub ban_images: Option<bool>,
    #[serde(default)]
    pub ban_links: Option<bool>,
    #[serde(default)]
    pub ban_exam_share: Option<bool>,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/chat/channels/{id}/members/restrict` — Granular mute/restrictions with RBAC hierarchy.
pub async fn restrict_room_member(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<RestrictMemberRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán."));
    }
    let target_id = req.user_id.trim();
    if target_id.is_empty() {
        return Err(AppError::bad_request("Thiếu user_id thành viên."));
    }
    let target_user = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    let actor_role = resolve_room_role(&ch, &auth.user.id, classroom.as_ref());
    let target_role = resolve_room_role(&ch, target_id, classroom.as_ref());
    if !can_moderate_target_member(
        actor_role,
        auth.user.role == Role::Admin,
        target_role,
        target_user.role == Role::Admin,
        &auth.user.id,
        target_id,
    ) {
        return Err(AppError::forbidden(
            "MOD_HIERARCHY_FORBIDDEN",
            "Bạn không có quyền hạn chế thành viên này (không thể hạn chế chủ phòng hoặc quản trị viên cùng cấp).",
        ));
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let parsed_dur = parse_restriction_duration(&req.duration, now_ms)?;
    let mutes_col = db.collection::<ChatMuteDoc>("chat_mutes");

    // Clear existing per-channel restriction first so new state replaces cleanly
    let _ = mutes_col
        .delete_many(doc! { "user_id": target_id, "channel_id": &ch.id })
        .await;

    let clean_reason: String = req.reason.trim().chars().take(300).collect();
    let created_mute = if let Some((until_ms, is_perm, preset)) = parsed_dur {
        let ban_images = req.ban_images.unwrap_or(false);
        let ban_links = req.ban_links.unwrap_or(false);
        let ban_exam_share = req.ban_exam_share.unwrap_or(false);
        let mute_chat = req
            .mute_chat
            .unwrap_or(!(ban_images || ban_links || ban_exam_share));
        if !(mute_chat || ban_images || ban_links || ban_exam_share) {
            return Err(AppError::validation(
                "EMPTY_RESTRICTION",
                "Vui lòng chọn ít nhất một quyền hạn chế (tắt chat, cấm ảnh, cấm link hoặc cấm chia sẻ đề).",
            ));
        }
        let doc_item = ChatMuteDoc {
            id: Uuid::new_v4().to_string(),
            user_id: target_id.to_string(),
            channel_id: Some(ch.id.clone()),
            muted_until_ms: until_ms,
            mute_chat,
            ban_images,
            ban_links,
            ban_exam_share,
            is_permanent: is_perm,
            duration_preset: Some(preset.to_string()),
            reason: clean_reason.clone(),
            muted_by: auth.user.id.clone(),
            created_at: now_iso(),
        };
        mutes_col.insert_one(&doc_item).await?;
        Some(doc_item)
    } else {
        None
    };

    record_room_audit_log(
        &db,
        &ch.id,
        "CHAT_ROOM",
        &auth.user,
        "MEMBER_RESTRICT",
        Some(target_id.to_string()),
        Some(target_user.full_name.clone()),
        &clean_reason,
        json!({
            "duration": req.duration,
            "restriction": &created_mute,
        }),
    )
    .await;

    let ev = RealtimeEvent::new(
        "chat:member_restricted",
        Some(ch.id.clone()),
        json!({
            "channel_id": ch.id,
            "user_id": target_id,
            "cleared": created_mute.is_none(),
            "restriction": created_mute,
        }),
    );
    state.realtime.publish_room(&ch.id, ev.clone());
    state.realtime.push_user(target_id, ev);

    Ok(Json(json!({ "ok": true, "user_id": target_id })))
}

#[derive(Deserialize)]
pub struct KickMemberRequest {
    pub user_id: String,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/chat/channels/{id}/members/kick`
pub async fn kick_room_member(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<KickMemberRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán."));
    }
    let target_id = req.user_id.trim();
    let target_user = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    let actor_role = resolve_room_role(&ch, &auth.user.id, classroom.as_ref());
    let target_role = resolve_room_role(&ch, target_id, classroom.as_ref());
    if !can_moderate_target_member(
        actor_role,
        auth.user.role == Role::Admin,
        target_role,
        target_user.role == Role::Admin,
        &auth.user.id,
        target_id,
    ) {
        return Err(AppError::forbidden(
            "MOD_HIERARCHY_FORBIDDEN",
            "Bạn không có quyền mời thành viên này ra khỏi phòng.",
        ));
    }

    db.collection::<ChatChannelDoc>("chat_channels")
        .update_one(
            doc! { "id": &ch.id },
            doc! {
                "$pull": { "member_ids": target_id, "moderator_ids": target_id }
            },
        )
        .await?;

    if let Some(ref c) = classroom {
        let _ = db
            .collection::<Classroom>("classes")
            .update_one(
                doc! { "id": &c.id },
                doc! { "$pull": { "student_ids": target_id }, "$set": { "updated_at": now_iso() } },
            )
            .await;
        state.cache.invalidate_public_classes().await;
    }

    let clean_reason: String = req.reason.trim().chars().take(300).collect();
    record_room_audit_log(
        &db,
        &ch.id,
        "CHAT_ROOM",
        &auth.user,
        "MEMBER_KICK",
        Some(target_id.to_string()),
        Some(target_user.full_name.clone()),
        &clean_reason,
        json!({}),
    )
    .await;

    let ev = RealtimeEvent::new(
        "chat:member_removed",
        Some(ch.id.clone()),
        json!({
            "channel_id": ch.id,
            "user_id": target_id,
            "banned": false,
            "reason": clean_reason,
        }),
    );
    state.realtime.publish_room(&ch.id, ev.clone());
    state.realtime.push_user(target_id, ev);

    Ok(Json(json!({ "ok": true, "kicked": true, "user_id": target_id })))
}

#[derive(Deserialize)]
pub struct BanMemberRequest {
    pub user_id: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub unban: bool,
}

/// `POST /api/chat/channels/{id}/members/ban`
pub async fn ban_room_member(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<BanMemberRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán."));
    }
    let target_id = req.user_id.trim();
    let target_user = db
        .collection::<User>("users")
        .find_one(doc! { "id": target_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy người dùng."))?;

    let actor_role = resolve_room_role(&ch, &auth.user.id, classroom.as_ref());
    let target_role = resolve_room_role(&ch, target_id, classroom.as_ref());
    if !can_moderate_target_member(
        actor_role,
        auth.user.role == Role::Admin,
        target_role,
        target_user.role == Role::Admin,
        &auth.user.id,
        target_id,
    ) {
        return Err(AppError::forbidden(
            "MOD_HIERARCHY_FORBIDDEN",
            "Bạn không có quyền chặn/gỡ chặn thành viên này.",
        ));
    }

    let col = db.collection::<ChatChannelDoc>("chat_channels");
    let clean_reason: String = req.reason.trim().chars().take(300).collect();

    if req.unban {
        col.update_one(
            doc! { "id": &ch.id },
            doc! { "$pull": { "banned_users": { "user_id": target_id } } },
        )
        .await?;
        if let Some(ref c) = classroom {
            let _ = db
                .collection::<Classroom>("classes")
                .update_one(
                    doc! { "id": &c.id },
                    doc! { "$pull": { "banned_student_ids": target_id }, "$set": { "updated_at": now_iso() } },
                )
                .await;
            state.cache.invalidate_public_classes().await;
        }
        record_room_audit_log(
            &db,
            &ch.id,
            "CHAT_ROOM",
            &auth.user,
            "MEMBER_UNBAN",
            Some(target_id.to_string()),
            Some(target_user.full_name.clone()),
            &clean_reason,
            json!({}),
        )
        .await;
        return Ok(Json(json!({ "ok": true, "unbanned": true, "user_id": target_id })));
    }

    if clean_reason.is_empty() {
        return Err(AppError::validation(
            "REASON_REQUIRED",
            "Vui lòng nhập lý do chặn thành viên.",
        ));
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let entry = RoomBanEntry {
        user_id: target_id.to_string(),
        reason: clean_reason.clone(),
        banned_by: auth.user.id.clone(),
        banned_at_ms: now_ms,
    };
    let bson_entry =
        mongodb::bson::to_bson(&entry).map_err(|_| AppError::internal("Không thể mã hóa bản ghi chặn."))?;

    // Pull any prior ban entry first, then push fresh ban entry and kick from members/mods
    let _ = col
        .update_one(
            doc! { "id": &ch.id },
            doc! {
                "$pull": {
                    "member_ids": target_id,
                    "moderator_ids": target_id,
                    "banned_users": { "user_id": target_id },
                }
            },
        )
        .await;
    col.update_one(
        doc! { "id": &ch.id },
        doc! { "$push": { "banned_users": bson_entry } },
    )
    .await?;

    if let Some(ref c) = classroom {
        let _ = db
            .collection::<Classroom>("classes")
            .update_one(
                doc! { "id": &c.id },
                doc! {
                    "$pull": { "student_ids": target_id, "pending_student_ids": target_id },
                    "$addToSet": { "banned_student_ids": target_id },
                    "$set": { "updated_at": now_iso() },
                },
            )
            .await;
        state.cache.invalidate_public_classes().await;
    }

    // Revoke any open invites/requests for this banned user in this room
    let _ = db
        .collection::<MembershipRequestDoc>("membership_requests")
        .update_many(
            doc! {
                "target_kind": "CHAT_ROOM",
                "target_id": &ch.id,
                "user_id": target_id,
                "status": { "$in": ["PENDING_INVITEE", "PENDING_APPROVAL"] },
            },
            doc! {
                "$set": {
                    "status": "REVOKED",
                    "decided_by": &auth.user.id,
                    "updated_at": now_iso(),
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;

    record_room_audit_log(
        &db,
        &ch.id,
        "CHAT_ROOM",
        &auth.user,
        "MEMBER_BAN",
        Some(target_id.to_string()),
        Some(target_user.full_name.clone()),
        &clean_reason,
        json!({}),
    )
    .await;

    let ev = RealtimeEvent::new(
        "chat:member_removed",
        Some(ch.id.clone()),
        json!({
            "channel_id": ch.id,
            "user_id": target_id,
            "banned": true,
            "reason": clean_reason,
        }),
    );
    state.realtime.publish_room(&ch.id, ev.clone());
    state.realtime.push_user(target_id, ev);

    Ok(Json(json!({ "ok": true, "banned": true, "user_id": target_id })))
}

#[derive(Deserialize)]
pub struct DisbandRoomRequest {
    pub confirm_name: String,
    #[serde(default)]
    pub reason: String,
}

/// `POST /api/chat/channels/{id}/disband` — OWNER or ADMIN ONLY, requires exact trimmed room name.
pub async fn disband_room(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<DisbandRoomRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if !matches!(ch.kind.as_str(), "group" | "study_room") {
        return Err(AppError::bad_request(
            "Không thể giải tán kênh hệ thống hoặc kênh lớp tại đây.",
        ));
    }
    if !is_room_owner_or_admin(&ch, &auth.user, classroom.as_ref()) {
        return Err(AppError::forbidden(
            "OWNER_REQUIRED",
            "Chỉ chủ phòng hoặc quản trị viên mới có quyền giải tán phòng trò chuyện.",
        ));
    }
    if ch.is_disbanded {
        return Err(AppError::gone("ROOM_DISBANDED", "Phòng trò chuyện đã giải tán trước đó."));
    }
    validate_disband_confirm_name(&ch.name, &req.confirm_name)?;

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    db.collection::<ChatChannelDoc>("chat_channels")
        .update_one(
            doc! { "id": &ch.id },
            doc! {
                "$set": {
                    "is_disbanded": true,
                    "is_public": false,
                    "is_locked": true,
                    "disbanded_at": &now,
                }
            },
        )
        .await?;

    let _ = db
        .collection::<MembershipRequestDoc>("membership_requests")
        .update_many(
            doc! {
                "target_kind": "CHAT_ROOM",
                "target_id": &ch.id,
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
        &ch.id,
        "CHAT_ROOM",
        &auth.user,
        "DISBAND",
        None,
        None,
        &req.reason,
        json!({ "room_name": ch.name }),
    )
    .await;

    let ev = RealtimeEvent::new(
        "chat:room_disbanded",
        Some(ch.id.clone()),
        json!({
            "channel_id": ch.id,
            "name": ch.name,
            "disbanded_at": now,
            "actor_id": auth.user.id,
        }),
    );
    state.realtime.publish_room(&ch.id, ev.clone());
    state.realtime.push_users(&ch.member_ids, ev);

    Ok(Json(json!({
        "ok": true,
        "disbanded": true,
        "channel_id": ch.id,
        "disbanded_at": now,
    })))
}

#[derive(Deserialize, Default)]
pub struct AuditLogsQuery {
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

/// `GET /api/chat/channels/{id}/audit-logs?page=1&limit=20` — OWNER / MODERATOR / ADMIN only.
pub async fn list_room_audit_logs(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Query(q): Query<AuditLogsQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (ch, classroom) = check_channel_access_with_class(&db, channel_id.trim(), &auth.user).await?;
    if !is_room_moderator_or_above(&ch, &auth.user, classroom.as_ref()) {
        return Err(AppError::forbidden(
            "MOD_REQUIRED",
            "Chỉ chủ phòng, phó quản trị hoặc quản trị viên mới được xem nhật ký kiểm duyệt.",
        ));
    }

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(20).clamp(1, 100);
    let skip = (page - 1).saturating_mul(limit);

    let col = db.collection::<RoomAuditLogDoc>("room_audit_logs");
    let filter = doc! { "channel_id": &ch.id };
    let (total_res, items_res) = tokio::join!(
        col.count_documents(filter.clone()),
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
    let items = items_res?;
    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;

    Ok(Json(json!({
        "channel_id": ch.id,
        "items": items,
        "logs": items,
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_user(id: &str, role: Role) -> User {
        User {
            id: id.to_string(),
            username: id.to_string(),
            email: format!("{id}@example.com"),
            full_name: id.to_string(),
            role,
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
        }
    }

    fn mk_class(id: &str, teacher_id: &str, co_teachers: &[&str], students: &[&str]) -> Classroom {
        Classroom {
            id: id.to_string(),
            name: "10A1".to_string(),
            subject: "Toán học".to_string(),
            grade: "10".to_string(),
            description: String::new(),
            teacher_id: teacher_id.to_string(),
            teacher_name: teacher_id.to_string(),
            join_code: "CODE10A1".to_string(),
            join_code_normalized: Some("code10a1".to_string()),
            custom_slug: None,
            cover_image: None,
            theme_color: None,
            show_leaderboard: true,
            student_ids: students.iter().map(|s| s.to_string()).collect(),
            school_year: String::new(),
            join_mode: crate::models::ClassJoinMode::AutoJoin,
            co_teacher_ids: co_teachers.iter().map(|s| s.to_string()).collect(),
            pending_student_ids: Vec::new(),
            banned_student_ids: Vec::new(),
            is_public: false,
            is_disbanded: false,
            disbanded_at: None,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }

    fn mk_msg(channel_id: &str, sender_id: &str) -> ChatMessageDoc {
        ChatMessageDoc {
            id: "m1".to_string(),
            channel_id: channel_id.to_string(),
            sender_id: sender_id.to_string(),
            sender_username: sender_id.to_string(),
            sender_name: sender_id.to_string(),
            sender_role: "STUDENT".to_string(),
            sender_cosmetics: ChatSenderCosmetics::default(),
            content: "hello".to_string(),
            sticker_id: None,
            share_card: None,
            lucky_mlc: None,
            attachments: Vec::new(),
            reactions: HashMap::new(),
            deleted: false,
            deleted_reason: None,
            deleted_by: None,
            created_at: String::new(),
            created_at_ms: 1,
        }
    }

    fn mk_channel(id: &str, kind: &str) -> ChatChannelDoc {
        ChatChannelDoc {
            id: id.to_string(),
            kind: kind.to_string(),
            name: "Room".to_string(),
            description: String::new(),
            subject: None,
            grade: None,
            classroom_id: None,
            owner_id: None,
            moderator_ids: Vec::new(),
            member_ids: Vec::new(),
            banned_users: Vec::new(),
            is_public: false,
            join_mode: "OPEN".to_string(),
            is_locked: false,
            slow_mode_sec: 0,
            is_disbanded: false,
            disbanded_at: None,
            last_message_preview: None,
            last_message_at_ms: 0,
            created_at: String::new(),
        }
    }

    #[test]
    fn chat_rbac_blocks_unauthorized_ws_subscribe_delete_and_mute() {
        let admin = mk_user("admin1", Role::Admin);
        let teacher_owner = mk_user("t1", Role::Teacher);
        let teacher_other = mk_user("t2", Role::Teacher);
        let co_teacher = mk_user("t3", Role::Teacher);
        let student_in = mk_user("s1", Role::Student);
        let student_out = mk_user("s2", Role::Student);
        let cls = mk_class("c1", "t1", &["t3"], &["s1"]);

        // 1. Channel access RBAC (fixes WS subscribe eavesdropping bug)
        let mut dm_ch = mk_channel("dm:s1:t1", "dm");
        dm_ch.member_ids = vec!["s1".to_string(), "t1".to_string()];
        assert!(can_access_chat_channel(&dm_ch, &student_in, None));
        assert!(can_access_chat_channel(&dm_ch, &admin, None));
        assert!(!can_access_chat_channel(&dm_ch, &student_out, None));
        assert!(!can_access_chat_channel(&dm_ch, &teacher_other, None));

        let mut class_ch = mk_channel("class:c1", "classroom");
        class_ch.classroom_id = Some("c1".to_string());
        assert!(can_access_chat_channel(&class_ch, &student_in, Some(&cls)));
        assert!(can_access_chat_channel(&class_ch, &teacher_owner, Some(&cls)));
        assert!(!can_access_chat_channel(&class_ch, &student_out, Some(&cls)));
        assert!(!can_access_chat_channel(&class_ch, &teacher_other, Some(&cls)));

        // 2. Delete message RBAC (fixes cross-class Teacher delete bug)
        let msg = mk_msg("class:c1", "s1");
        assert!(can_delete_chat_message(&msg, &student_in, Some(&cls)));
        assert!(can_delete_chat_message(&msg, &teacher_owner, Some(&cls)));
        assert!(can_delete_chat_message(&msg, &co_teacher, Some(&cls)));
        assert!(can_delete_chat_message(&msg, &admin, Some(&cls)));
        assert!(!can_delete_chat_message(&msg, &teacher_other, Some(&cls)));
        assert!(!can_delete_chat_message(&msg, &student_out, Some(&cls)));

        // 3. Mute user RBAC (fixes Teacher global mute & cross-class mute bug)
        assert!(can_mute_in_channel(&admin, None, None));
        assert!(can_mute_in_channel(&admin, Some("ch_community_general"), None));
        assert!(can_mute_in_channel(&teacher_owner, Some("class:c1"), Some(&cls)));
        assert!(can_mute_in_channel(&co_teacher, Some("class:c1"), Some(&cls)));
        assert!(!can_mute_in_channel(&teacher_owner, None, None));
        assert!(!can_mute_in_channel(&teacher_owner, Some("ch_community_general"), None));
        assert!(!can_mute_in_channel(&teacher_other, Some("class:c1"), Some(&cls)));
        assert!(!can_mute_in_channel(&student_in, Some("class:c1"), Some(&cls)));

        // 4. WS session validity check (disconnects banned/locked/token_version-bumped/deleted users)
        let active_v0 = mk_user("s1", Role::Student);
        let mut inactive_v0 = mk_user("s1", Role::Student);
        inactive_v0.is_active = false;
        let mut bumped_v1 = mk_user("s1", Role::Student);
        bumped_v1.token_version = 1;
        assert!(is_ws_session_valid(Some(&active_v0), 0));
        assert!(!is_ws_session_valid(Some(&inactive_v0), 0));
        assert!(!is_ws_session_valid(Some(&bumped_v1), 0));
        assert!(!is_ws_session_valid(None, 0));
    }

    #[test]
    fn aho_corasick_profanity_filter_masks_vn_en_and_spam() {
        let (clean_ok, hits_ok) = filter_chat_content("Hôm nay học tích phân vui quá!");
        assert_eq!(hits_ok, 0);
        assert_eq!(clean_ok, "Hôm nay học tích phân vui quá!");

        let (masked, hits) = filter_chat_content("Thằng này hack acc và quảng cáo casino!");
        assert_eq!(hits, 2);
        assert!(masked.contains("***"));
        assert!(!masked.to_lowercase().contains("casino"));
        assert!(!masked.to_lowercase().contains("hack acc"));

        let (masked_vn, hits_vn) = filter_chat_content("Chửi bậy đéo hay đâu vcl");
        assert!(hits_vn >= 2);
        assert!(masked_vn.contains("***"));

        let cmd_join: WsClientCommand =
            serde_json::from_str(r#"{"type":"chat:join","channel_id":"ch_subj_toan"}"#).unwrap();
        assert_eq!(cmd_join.cmd_type, "chat:join");
        assert_eq!(cmd_join.channel_id.as_deref(), Some("ch_subj_toan"));

        let cmd_send: WsClientCommand = serde_json::from_str(
            r#"{"type":"chat:send","channel_id":"ch_subj_toan","content":"Hi","clientMsgId":"tmp-1"}"#,
        )
        .unwrap();
        assert_eq!(cmd_send.cmd_type, "chat:send");
        assert_eq!(cmd_send.client_msg_id.as_deref(), Some("tmp-1"));
    }

    #[test]
    fn phase3_room_rbac_hierarchy_slow_mode_and_granular_enforcement() {
        let owner = mk_user("owner1", Role::Student);
        let mod1 = mk_user("mod1", Role::Student);
        let _mod2 = mk_user("mod2", Role::Student);
        let member = mk_user("mem1", Role::Student);
        let banned_u = mk_user("ban1", Role::Student);
        let admin = mk_user("adm1", Role::Admin);

        let mut room = mk_channel("group:r1", "group");
        room.name = "Nhóm Ôn Toán 12".to_string();
        room.owner_id = Some("owner1".to_string());
        room.moderator_ids = vec!["mod1".to_string(), "mod2".to_string()];
        room.member_ids = vec![
            "owner1".to_string(),
            "mod1".to_string(),
            "mod2".to_string(),
            "mem1".to_string(),
        ];
        room.banned_users = vec![RoomBanEntry {
            user_id: "ban1".to_string(),
            reason: "Spam".to_string(),
            banned_by: "owner1".to_string(),
            banned_at_ms: 1000,
        }];

        // 1. RBAC Hierarchy: Mod cannot touch Owner or sibling Mod; Owner can touch Mod & Member; nobody touches Owner or self
        assert!(can_moderate_target_member(RoomRole::Owner, false, RoomRole::Moderator, false, "owner1", "mod1"));
        assert!(can_moderate_target_member(RoomRole::Owner, false, RoomRole::Member, false, "owner1", "mem1"));
        assert!(can_moderate_target_member(RoomRole::Moderator, false, RoomRole::Member, false, "mod1", "mem1"));
        assert!(!can_moderate_target_member(RoomRole::Moderator, false, RoomRole::Owner, false, "mod1", "owner1"));
        assert!(!can_moderate_target_member(RoomRole::Moderator, false, RoomRole::Moderator, false, "mod1", "mod2"));
        assert!(!can_moderate_target_member(RoomRole::Owner, false, RoomRole::Owner, false, "owner1", "owner1"));
        assert!(!can_moderate_target_member(RoomRole::None, true, RoomRole::Owner, false, "adm1", "owner1"));
        assert!(can_moderate_target_member(RoomRole::None, true, RoomRole::Moderator, false, "adm1", "mod1"));
        assert!(!can_moderate_target_member(RoomRole::Member, false, RoomRole::Member, false, "mem1", "mem2"));

        // 2. Banned user blocked from channel access AND message enforcement
        assert!(!can_access_chat_channel(&room, &banned_u, None));
        let ban_err = check_message_enforcement(&room, &banned_u, None, &[], "hi", None, &[], 5000).unwrap_err();
        assert_eq!(ban_err.code_str(), "BANNED");

        // 3. Locked room blocks normal members, bypassed by Owner/Mod/Admin
        room.is_locked = true;
        let lock_err = check_message_enforcement(&room, &member, None, &[], "hi", None, &[], 5000).unwrap_err();
        assert_eq!(lock_err.code_str(), "ROOM_LOCKED");
        assert!(check_message_enforcement(&room, &owner, None, &[], "hi", None, &[], 5000).is_ok());
        assert!(check_message_enforcement(&room, &mod1, None, &[], "hi", None, &[], 5000).is_ok());
        assert!(check_message_enforcement(&room, &admin, None, &[], "hi", None, &[], 5000).is_ok());
        room.is_locked = false;

        // 4. Granular restrictions (ban_images, ban_links, ban_exam_share) without full mute_chat
        let granular_mute = ChatMuteDoc {
            id: "r1".to_string(),
            user_id: "mem1".to_string(),
            channel_id: Some("group:r1".to_string()),
            muted_until_ms: 99_999,
            mute_chat: false,
            ban_images: true,
            ban_links: true,
            ban_exam_share: true,
            is_permanent: false,
            duration_preset: Some("1h".to_string()),
            reason: "No spam links".to_string(),
            muted_by: "mod1".to_string(),
            created_at: String::new(),
        };
        // Plain text allowed!
        assert!(check_message_enforcement(&room, &member, None, std::slice::from_ref(&granular_mute), "xin chào", None, &[], 5000).is_ok());
        // Link blocked!
        let link_err = check_message_enforcement(&room, &member, None, std::slice::from_ref(&granular_mute), "xem https://evil.test", None, &[], 5000).unwrap_err();
        assert_eq!(link_err.code_str(), "RESTRICTED");
        // Image attachment blocked!
        let img_att = vec![ChatAttachment {
            kind: "image".to_string(),
            title: String::new(),
            subtitle: String::new(),
            url: Some("/api/media/1".to_string()),
            ref_id: None,
            data: json!({}),
        }];
        let img_err = check_message_enforcement(&room, &member, None, std::slice::from_ref(&granular_mute), "", None, &img_att, 5000).unwrap_err();
        assert_eq!(img_err.code_str(), "RESTRICTED");
        // Exam share card blocked!
        let exam_sc = json!({ "kind": "exam", "id": "ex1" });
        let exam_err = check_message_enforcement(&room, &member, None, std::slice::from_ref(&granular_mute), "", Some(&exam_sc), &[], 5000).unwrap_err();
        assert_eq!(exam_err.code_str(), "RESTRICTED");

        // 5. Disbanded room blocks everyone (including owner) with ROOM_DISBANDED (410)
        room.is_disbanded = true;
        let disband_err = check_message_enforcement(&room, &owner, None, &[], "hi", None, &[], 5000).unwrap_err();
        assert_eq!(disband_err.code_str(), "ROOM_DISBANDED");

        // 6. Slow mode validation & RealtimeHub throttle
        assert!(validate_slow_mode_sec(0).is_ok());
        assert!(validate_slow_mode_sec(5).is_ok());
        assert!(validate_slow_mode_sec(15).is_ok());
        assert!(validate_slow_mode_sec(60).is_ok());
        assert!(validate_slow_mode_sec(10).is_err());

        let hub = RealtimeHub::new();
        assert!(hub.check_slow_mode("group:r1", "mem1", 15, 10_000).is_ok());
        hub.record_slow_mode("group:r1", "mem1", 10_000);
        assert_eq!(hub.check_slow_mode("group:r1", "mem1", 15, 14_500), Err(11));
        assert!(hub.check_slow_mode("group:r1", "mem1", 15, 25_000).is_ok());

        // 7. Sticker ownership check (free packs + starter allowed; paid packs require ownership)
        assert!(is_sticker_allowed(&[], "starter_thumbs_up"));
        assert!(is_sticker_allowed(&[], "sticker_hoc_tap_co_ban:smile"));
        assert!(!is_sticker_allowed(&[], "sticker_vu_tru_sieu_viet:rocket"));
        assert!(is_sticker_allowed(&["sticker_vu_tru_sieu_viet".to_string()], "sticker_vu_tru_sieu_viet:rocket"));
        assert!(!is_sticker_allowed(&[], "stk_p2_ngan_ha_01:star"));
        assert!(is_sticker_allowed(&["stk_p2_ngan_ha_01".to_string()], "stk_p2_ngan_ha_01:star"));
    }

    #[test]
    fn ws_self_removed_event_and_legacy_mute_rbac_guard() {
        // 1. Live WS forwarder termination check on kick/ban
        let kick_u1 = RealtimeEvent::new(
            "chat:member_removed",
            Some("group:r1".to_string()),
            json!({ "channel_id": "group:r1", "user_id": "u1", "banned": true }),
        );
        assert!(is_ws_self_removed_event(&kick_u1, "u1"));
        assert!(!is_ws_self_removed_event(&kick_u1, "u2"));
        let msg_ev = RealtimeEvent::new(
            "chat:message",
            Some("group:r1".to_string()),
            json!({ "user_id": "u1", "content": "hi" }),
        );
        assert!(!is_ws_self_removed_event(&msg_ev, "u1"));

        // 2. Legacy `/api/chat/mute` RBAC hierarchy + disbanded guard
        let owner = mk_user("t_owner", Role::Teacher);
        let co1 = mk_user("t_co1", Role::Teacher);
        let co2 = mk_user("t_co2", Role::Teacher);
        let student = mk_user("s1", Role::Student);
        let admin = mk_user("adm1", Role::Admin);
        let mut cls = mk_class("c1", "t_owner", &["t_co1", "t_co2"], &["s1"]);
        let class_ch = mk_channel("class:c1", "classroom");

        // Co-teacher (MODERATOR) CANNOT mute class OWNER, sibling co-teacher, global Admin, or self
        assert_eq!(
            validate_legacy_mute_target(&co1, &owner, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        assert_eq!(
            validate_legacy_mute_target(&co1, &co2, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        assert_eq!(
            validate_legacy_mute_target(&co1, &admin, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        assert_eq!(
            validate_legacy_mute_target(&co1, &co1, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        // Co-teacher CAN mute student; class OWNER CAN mute co-teacher & student; OWNER CANNOT mute Admin
        assert!(validate_legacy_mute_target(&co1, &student, Some(&class_ch), Some(&cls)).is_ok());
        assert!(validate_legacy_mute_target(&owner, &co1, Some(&class_ch), Some(&cls)).is_ok());
        assert!(validate_legacy_mute_target(&owner, &student, None, Some(&cls)).is_ok());
        assert_eq!(
            validate_legacy_mute_target(&owner, &admin, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        // Global Admin can mute globally (channel=None, classroom=None) except self
        assert!(validate_legacy_mute_target(&admin, &student, None, None).is_ok());
        assert_eq!(
            validate_legacy_mute_target(&admin, &admin, None, None)
                .unwrap_err()
                .code_str(),
            "MOD_HIERARCHY_FORBIDDEN"
        );
        // Disbanded class blocks legacy mute with 410 CLASS_DISBANDED
        cls.is_disbanded = true;
        assert_eq!(
            validate_legacy_mute_target(&owner, &student, Some(&class_ch), Some(&cls))
                .unwrap_err()
                .code_str(),
            "CLASS_DISBANDED"
        );
    }
}
