//! Unified Real-time WebSocket (`GET /api/ws/realtime` & `/ws/chat`) and Real-time Chat REST API.
//! Features Aho-Corasick O(N) profanity/spam filter, sliding-window anti-spam rate limiter,
//! auto-seeded Community + 9 Subject Q&A channels, Classroom sync channels, and 1-1 DM channels.

use crate::auth::{verify_jwt, AuthUser};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, Classroom, Role, User};
use crate::models_v3::{
    ChatAttachment, ChatChannelDoc, ChatMessageDoc, ChatMuteDoc, ChatReportDoc,
    ChatSenderCosmetics, UserWalletDoc,
};
use crate::realtime::{RealtimeEvent, RealtimeHub};
use crate::state::AppState;
use aho_corasick::{AhoCorasick, AhoCorasickBuilder};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::Json;
use dashmap::DashMap;
use futures_util::{SinkExt, StreamExt, TryStreamExt};
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;
use uuid::Uuid;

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

async fn check_channel_access(
    db: &mongodb::Database,
    channel_id: &str,
    user: &User,
) -> AppResult<ChatChannelDoc> {
    let col = db.collection::<ChatChannelDoc>("chat_channels");
    if let Some(ch) = col.find_one(doc! { "id": channel_id }).await? {
        match ch.kind.as_str() {
            "community" | "subject" => return Ok(ch),
            "dm" => {
                if user.role == Role::Admin || ch.member_ids.iter().any(|m| m == &user.id) {
                    return Ok(ch);
                }
                return Err(AppError::forbidden(
                    "CHAT_FORBIDDEN",
                    "Bạn không phải thành viên của hội thoại này.",
                ));
            }
            "classroom" => {
                if let Some(ref cid) = ch.classroom_id {
                    if let Some(c) = db
                        .collection::<Classroom>("classes")
                        .find_one(doc! { "id": cid })
                        .await?
                    {
                        if crate::routes::classroom::is_class_member(&c, user) {
                            return Ok(ch);
                        }
                    }
                }
                return Err(AppError::forbidden(
                    "CHAT_FORBIDDEN",
                    "Chỉ thành viên lớp học mới có thể truy cập kênh lớp này.",
                ));
            }
            _ => return Ok(ch),
        }
    }

    // Auto-create classroom channel lazily when channel_id is `class:<class_id>`
    if let Some(class_id) = channel_id.strip_prefix("class:") {
        let c = db
            .collection::<Classroom>("classes")
            .find_one(doc! { "id": class_id })
            .await?
            .ok_or_else(|| AppError::not_found("Không tìm thấy kênh lớp học."))?;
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
            subject: Some(c.subject),
            classroom_id: Some(c.id),
            member_ids: members,
            last_message_preview: None,
            last_message_at_ms: 0,
            created_at: now_iso(),
        };
        let _ = col.insert_one(&ch).await;
        return Ok(ch);
    }

    Err(AppError::not_found("Không tìm thấy kênh trò chuyện."))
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
    let db = state.db.get().await?;
    let user = db
        .collection::<User>("users")
        .find_one(doc! { "id": &claims.sub })
        .await?
        .ok_or_else(|| AppError::unauthorized("Tài khoản không tồn tại."))?;

    if !user.is_active || user.token_version != claims.tv {
        return Err(AppError::unauthorized("Phiên đăng nhập đã hết hạn."));
    }

    let hub = state.realtime.clone();
    Ok(ws.on_upgrade(move |socket| handle_realtime_ws(socket, hub, user)))
}

async fn handle_realtime_ws(socket: WebSocket, hub: Arc<RealtimeHub>, user: User) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let online_count = hub.mark_online(&user.id);

    let (out_tx, mut out_rx) = mpsc::channel::<String>(128);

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
        let _ = out_tx.try_send(text);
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
        let _ = out_tx.try_send(text);
    }

    // Spawn writer task
    let writer = tokio::spawn(async move {
        while let Some(msg) = out_rx.recv().await {
            if ws_tx.send(Message::Text(msg.into())).await.is_err() {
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
                if out_user.send(txt).await.is_err() {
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
                if out_global.send(txt).await.is_err() {
                    break;
                }
            }
        }
    });

    // Track per-channel room forwarding tasks
    let mut room_tasks: HashMap<String, tokio::task::JoinHandle<()>> = HashMap::new();

    while let Some(Ok(frame)) = ws_rx.next().await {
        match frame {
            Message::Text(txt) => {
                if let Ok(cmd) = serde_json::from_str::<WsClientCommand>(&txt) {
                    match cmd.cmd_type.as_str() {
                        "ping" => {
                            let pong = RealtimeEvent::new("pong", None, json!({ "ok": true }));
                            if let Ok(s) = serde_json::to_string(&pong) {
                                let _ = out_tx.try_send(s);
                            }
                        }
                        "subscribe" | "join" | "join_channel" | "chat:join" => {
                            if let Some(cid) = cmd
                                .channel_id
                                .as_deref()
                                .map(str::trim)
                                .filter(|s| !s.is_empty() && s.len() <= 128)
                            {
                                if !room_tasks.contains_key(cid) && room_tasks.len() < 32 {
                                    let mut rrx = hub.subscribe_room(cid);
                                    let otx = out_tx.clone();
                                    let task = tokio::spawn(async move {
                                        while let Ok(ev) = rrx.recv().await {
                                            if let Ok(s) = serde_json::to_string(&ev) {
                                                if otx.send(s).await.is_err() {
                                                    break;
                                                }
                                            }
                                        }
                                    });
                                    room_tasks.insert(cid.to_string(), task);
                                }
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
                            if let Some(cid) = cmd
                                .channel_id
                                .as_deref()
                                .map(str::trim)
                                .filter(|s| !s.is_empty())
                            {
                                hub.publish_room(
                                    cid,
                                    RealtimeEvent::new(
                                        "chat:typing",
                                        Some(cid.to_string()),
                                        json!({
                                            "channel_id": cid,
                                            "user_id": user.id,
                                            "user_name": user.full_name,
                                            "is_typing": cmd.is_typing.unwrap_or(true),
                                        }),
                                    ),
                                );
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

    for (cid, handle) in room_tasks {
        handle.abort();
        hub.cleanup_room_if_empty(&cid);
    }
    user_fwd.abort();
    global_fwd.abort();
    drop(out_tx);
    writer.abort();
    hub.mark_offline(&user.id);
}

fn opt_non_empty(s: &str) -> Option<&str> {
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

fn chat_message_to_view(msg: &ChatMessageDoc) -> serde_json::Value {
    let c = &msg.sender_cosmetics;
    json!({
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
        "share_card": msg.share_card,
        "lucky_mlc": msg.lucky_mlc,
        "attachments": msg.attachments,
        "reactions": msg.reactions,
        "created_at": msg.created_at,
        "created_at_ms": msg.created_at_ms,
    })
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
                json!({
                    "id": ch.id,
                    "kind": ch.kind,
                    "name": ch.name,
                    "description": ch.description,
                    "subject": ch.subject,
                    "classroom_id": ch.classroom_id,
                    "member_ids": ch.member_ids,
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

    // 1. Community + Subject + user's DM channels
    let mut channels = col
        .find(doc! {
            "$or": [
                { "kind": { "$in": ["community", "subject"] } },
                { "kind": "dm", "member_ids": &auth.user.id },
            ]
        })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    // 2. User's Classroom channels (auto-synthesized from `classes`)
    let classes_filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! {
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
        let ch_id = format!("class:{}", c.id);
        if seen_ids.contains(&ch_id) {
            continue;
        }
        let existing = col.find_one(doc! { "id": &ch_id }).await?;
        let ch = match existing {
            Some(found) => found,
            None => ChatChannelDoc {
                id: ch_id.clone(),
                kind: "classroom".to_string(),
                name: format!("Lớp {}", c.name),
                description: format!("Kênh thảo luận lớp {}", c.name),
                subject: Some(c.subject),
                classroom_id: Some(c.id),
                member_ids: c.student_ids,
                last_message_preview: None,
                last_message_at_ms: 0,
                created_at: c.created_at,
            },
        };
        seen_ids.insert(ch.id.clone());
        channels.push(ch);
    }

    // Order cleanly: community -> subject -> classroom -> dm
    channels.sort_by(|a, b| {
        let rank = |k: &str| match k {
            "community" => 0,
            "subject" => 1,
            "classroom" => 2,
            _ => 3,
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

#[derive(Deserialize, Default)]
pub struct MessagesQuery {
    pub before: Option<String>,
    pub limit: Option<i64>,
}

/// `GET /api/chat/channels/{id}/messages?before=&limit=`
pub async fn list_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Query(q): Query<MessagesQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let ch = check_channel_access(&db, channel_id.trim(), &auth.user).await?;

    let mut filter = doc! { "channel_id": &ch.id, "deleted": { "$ne": true } };
    if let Some(before_ms) = q
        .before
        .as_deref()
        .and_then(|s| s.trim().parse::<i64>().ok())
        .filter(|&v| v > 0)
    {
        filter.insert("created_at_ms", doc! { "$lt": before_ms });
    }
    let limit = q.limit.unwrap_or(50).clamp(1, 100);
    let mut msgs = db
        .collection::<ChatMessageDoc>("chat_messages")
        .find(filter)
        .sort(doc! { "created_at_ms": -1 })
        .limit(limit)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    msgs.reverse();
    let has_more = msgs.len() as i64 >= limit;
    let next_cursor = if has_more {
        msgs.first().map(|m| m.created_at_ms.to_string())
    } else {
        None
    };
    let views: Vec<serde_json::Value> = msgs.iter().map(chat_message_to_view).collect();

    Ok(Json(json!({
        "channel_id": ch.id,
        "messages": views,
        "items": views,
        "has_more": has_more,
        "next_cursor": next_cursor,
    })))
}

#[derive(Deserialize)]
pub struct PostChatMessageRequest {
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub share_card: Option<serde_json::Value>,
    #[serde(default)]
    pub lucky_mlc: Option<serde_json::Value>,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
}

/// `POST /api/chat/channels/{id}/messages`
pub async fn post_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(channel_id): Path<String>,
    Json(req): Json<PostChatMessageRequest>,
) -> AppResult<Json<serde_json::Value>> {
    check_chat_rate_limit(&auth.user.id)?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    if let Some(until) = auth.user.muted_until_ms {
        if until > now_ms {
            return Err(AppError::forbidden(
                "USER_MUTED",
                "Tài khoản của bạn đang bị tạm khóa quyền trò chuyện.",
            ));
        }
    }

    let db = state.db.get().await?;
    let ch = check_channel_access(&db, channel_id.trim(), &auth.user).await?;

    // Check channel/global chat_mutes collection
    let active_mute = db
        .collection::<ChatMuteDoc>("chat_mutes")
        .find_one(doc! {
            "user_id": &auth.user.id,
            "muted_until_ms": { "$gt": now_ms },
            "$or": [
                { "channel_id": null },
                { "channel_id": &ch.id },
            ]
        })
        .await?;
    if active_mute.is_some() {
        return Err(AppError::forbidden(
            "USER_MUTED",
            "Bạn đang bị tạm tắt quyền chat trong kênh này.",
        ));
    }

    let (filtered_content, _hits) = filter_chat_content(&req.content);
    let attachments: Vec<ChatAttachment> = req.attachments.into_iter().take(4).collect();
    if filtered_content.is_empty()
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

    // Embed sender's equipped avatar frame, title, badge & chat bubble
    let cosmetics = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &auth.user.id })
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

    let msg = ChatMessageDoc {
        id: Uuid::new_v4().to_string(),
        channel_id: ch.id.clone(),
        sender_id: auth.user.id.clone(),
        sender_username: auth.user.username.clone(),
        sender_name: auth.user.full_name.clone(),
        sender_role: auth.user.role.as_str().to_string(),
        sender_cosmetics: cosmetics,
        content: filtered_content.clone(),
        share_card: req.share_card,
        lucky_mlc: req.lucky_mlc,
        attachments,
        reactions: HashMap::new(),
        deleted: false,
        created_at: now_iso(),
        created_at_ms: now_ms,
    };

    db.collection::<ChatMessageDoc>("chat_messages")
        .insert_one(&msg)
        .await?;

    let preview: String = if filtered_content.is_empty() {
        "[Thẻ chia sẻ]".to_string()
    } else {
        filtered_content.chars().take(80).collect()
    };
    let _ = db
        .collection::<ChatChannelDoc>("chat_channels")
        .update_one(
            doc! { "id": &ch.id },
            doc! {
                "$set": {
                    "last_message_preview": &preview,
                    "last_message_at_ms": now_ms,
                }
            },
        )
        .await;

    let view = chat_message_to_view(&msg);
    let ev = RealtimeEvent::new("chat:message", Some(ch.id.clone()), view.clone());
    state.realtime.publish_room(&ch.id, ev.clone());
    if ch.kind == "dm" {
        state.realtime.push_users(&ch.member_ids, ev);
    }

    let _ = crate::routes::quests::record_quest_action(
        &db,
        &state.realtime,
        &auth.user.id,
        "social_interact",
        1,
    )
    .await;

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

    let can_delete = msg.sender_id == auth.user.id
        || auth.user.role == Role::Admin
        || (auth.user.role == Role::Teacher && msg.channel_id.starts_with("class:"));
    if !can_delete {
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
            classroom_id: None,
            member_ids: pair.to_vec(),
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
        created_at: now_iso(),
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

/// `POST /api/chat/mute` (Admin or Teacher for classroom channel)
pub async fn mute_chat_user(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<MuteChatUserRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if !matches!(auth.user.role, Role::Admin | Role::Teacher) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Chỉ quản trị viên hoặc giáo viên mới có quyền tắt chat thành viên.",
        ));
    }
    let db = state.db.get().await?;
    let mins = req.duration_minutes.clamp(1, 43_200);
    let until_ms = chrono::Utc::now().timestamp_millis() + (mins as i64) * 60_000;
    let mute = ChatMuteDoc {
        id: Uuid::new_v4().to_string(),
        user_id: req.user_id.trim().to_string(),
        channel_id: req.channel_id.filter(|s| !s.trim().is_empty()),
        muted_until_ms: until_ms,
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

#[cfg(test)]
mod tests {
    use super::*;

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
    }
}
