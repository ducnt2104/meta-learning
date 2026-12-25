//! Unified Real-time WebSocket Hub (`GET /api/ws/realtime?token=...` & `/ws/chat?token=...`).
//! Manages per-user push channels, chat room subscriptions, typing indicators, online presence,
//! and a bounded non-blocking async MongoDB persistence channel for chat messages.

use crate::db::DbManager;
use crate::models_v3::{ChatChannelDoc, ChatMessageDoc};
use dashmap::DashMap;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tokio::sync::{broadcast, mpsc};
use tokio::task::JoinHandle;

const USER_CHANNEL_CAPACITY: usize = 128;
const ROOM_CHANNEL_CAPACITY: usize = 256;
pub const CHAT_PERSIST_QUEUE_CAPACITY: usize = 2048;

#[derive(Debug, Clone)]
pub enum ChatPersistJob {
    SaveMessage {
        msg: ChatMessageDoc,
        preview: String,
        quest_user_id: String,
    },
}

/// Bounded async MongoDB persistence handle so WS/REST chat broadcasts never block on Atlas latency.
#[derive(Clone)]
pub struct ChatPersistHandle {
    tx: mpsc::Sender<ChatPersistJob>,
}

impl ChatPersistHandle {
    pub fn spawn(db: DbManager, realtime: Arc<RealtimeHub>) -> (Self, JoinHandle<()>) {
        let (tx, mut rx) = mpsc::channel::<ChatPersistJob>(CHAT_PERSIST_QUEUE_CAPACITY);
        let join = tokio::spawn(async move {
            while let Some(job) = rx.recv().await {
                match job {
                    ChatPersistJob::SaveMessage {
                        msg,
                        preview,
                        quest_user_id,
                    } => {
                        persist_chat_message(&db, &realtime, msg, preview, quest_user_id).await;
                    }
                }
            }
        });
        (Self { tx }, join)
    }

    /// Enqueues a chat message for non-blocking persistence; falls back to spawning a task if queue is saturated
    /// so broadcast never blocks and messages are never silently dropped.
    pub fn enqueue(&self, job: ChatPersistJob, db: DbManager, realtime: Arc<RealtimeHub>) {
        if let Err(err) = self.tx.try_send(job) {
            tracing::warn!("Chat persist queue saturated; spilling to fallback async task");
            let spilled = err.into_inner();
            tokio::spawn(async move {
                match spilled {
                    ChatPersistJob::SaveMessage {
                        msg,
                        preview,
                        quest_user_id,
                    } => {
                        persist_chat_message(&db, &realtime, msg, preview, quest_user_id).await;
                    }
                }
            });
        }
    }
}

async fn persist_chat_message(
    db_mgr: &DbManager,
    realtime: &Arc<RealtimeHub>,
    msg: ChatMessageDoc,
    preview: String,
    quest_user_id: String,
) {
    let Ok(database) = db_mgr.get().await else {
        tracing::warn!(msg_id = %msg.id, "Skipping chat persist: MongoDB unavailable");
        return;
    };
    if let Err(err) = database
        .collection::<ChatMessageDoc>("chat_messages")
        .insert_one(&msg)
        .await
    {
        tracing::error!(error = %err, msg_id = %msg.id, "Failed to persist chat message");
        return;
    }
    let _ = database
        .collection::<ChatChannelDoc>("chat_channels")
        .update_one(
            doc! { "id": &msg.channel_id },
            doc! {
                "$set": {
                    "last_message_preview": &preview,
                    "last_message_at_ms": msg.created_at_ms,
                }
            },
        )
        .await;
    let _ = crate::routes::quests::record_quest_action(
        &database,
        realtime,
        &quest_user_id,
        "social_interact",
        1,
    )
    .await;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealtimeEvent {
    #[serde(rename = "type")]
    pub event_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel_id: Option<String>,
    pub payload: Value,
    pub ts_ms: i64,
}

impl RealtimeEvent {
    pub fn new(event_type: impl Into<String>, channel_id: Option<String>, payload: Value) -> Self {
        Self {
            event_type: event_type.into(),
            channel_id,
            payload,
            ts_ms: chrono::Utc::now().timestamp_millis(),
        }
    }
}

pub struct RealtimeHub {
    users: DashMap<String, broadcast::Sender<RealtimeEvent>>,
    rooms: DashMap<String, broadcast::Sender<RealtimeEvent>>,
    presence_counts: DashMap<String, AtomicUsize>,
    slow_mode_last_sent: DashMap<(String, String), i64>,
    global_tx: broadcast::Sender<RealtimeEvent>,
}

impl RealtimeHub {
    pub fn new() -> Self {
        let (global_tx, _) = broadcast::channel(ROOM_CHANNEL_CAPACITY);
        Self {
            users: DashMap::new(),
            rooms: DashMap::new(),
            presence_counts: DashMap::new(),
            slow_mode_last_sent: DashMap::new(),
            global_tx,
        }
    }

    /// Checks whether `(channel_id, user_id)` is still within the room's slow-mode window.
    /// Returns `Err(retry_after_sec)` if blocked.
    pub fn check_slow_mode(
        &self,
        channel_id: &str,
        user_id: &str,
        slow_mode_sec: u32,
        now_ms: i64,
    ) -> Result<(), u64> {
        if slow_mode_sec == 0 {
            return Ok(());
        }
        let window_ms = (slow_mode_sec as i64) * 1000;
        let key = (channel_id.to_string(), user_id.to_string());
        if let Some(last_ms) = self.slow_mode_last_sent.get(&key).map(|v| *v) {
            let elapsed = now_ms.saturating_sub(last_ms);
            if elapsed < window_ms {
                let remaining_ms = window_ms - elapsed;
                let retry_after = ((remaining_ms + 999) / 1000).max(1) as u64;
                return Err(retry_after);
            }
        }
        Ok(())
    }

    /// Records the timestamp of an accepted message for per-room slow-mode throttling.
    pub fn record_slow_mode(&self, channel_id: &str, user_id: &str, now_ms: i64) {
        if self.slow_mode_last_sent.len() > 16_384 {
            let cutoff = now_ms - 5 * 60 * 1000;
            self.slow_mode_last_sent.retain(|_, ts| *ts >= cutoff);
            if self.slow_mode_last_sent.len() > 16_384 {
                self.slow_mode_last_sent.clear();
            }
        }
        self.slow_mode_last_sent
            .insert((channel_id.to_string(), user_id.to_string()), now_ms);
    }

    pub fn subscribe_global(&self) -> broadcast::Receiver<RealtimeEvent> {
        self.global_tx.subscribe()
    }

    pub fn broadcast_global(&self, event: RealtimeEvent) {
        let _ = self.global_tx.send(event);
    }

    pub fn subscribe_user(&self, user_id: &str) -> broadcast::Receiver<RealtimeEvent> {
        let entry = self
            .users
            .entry(user_id.to_string())
            .or_insert_with(|| broadcast::channel(USER_CHANNEL_CAPACITY).0);
        entry.subscribe()
    }

    pub fn push_user(&self, user_id: &str, event: RealtimeEvent) {
        if let Some(tx) = self.users.get(user_id) {
            let _ = tx.send(event);
        }
    }

    pub fn push_users(&self, user_ids: &[String], event: RealtimeEvent) {
        let mut seen = HashSet::new();
        for uid in user_ids {
            if seen.insert(uid.as_str()) {
                self.push_user(uid, event.clone());
            }
        }
    }

    pub fn subscribe_room(&self, channel_id: &str) -> broadcast::Receiver<RealtimeEvent> {
        let entry = self
            .rooms
            .entry(channel_id.to_string())
            .or_insert_with(|| broadcast::channel(ROOM_CHANNEL_CAPACITY).0);
        entry.subscribe()
    }

    pub fn publish_room(&self, channel_id: &str, event: RealtimeEvent) {
        if let Some(tx) = self.rooms.get(channel_id) {
            let _ = tx.send(event);
        }
    }

    pub fn mark_online(&self, user_id: &str) -> usize {
        let prev = self
            .presence_counts
            .entry(user_id.to_string())
            .or_insert_with(|| AtomicUsize::new(0))
            .fetch_add(1, Ordering::Relaxed);
        let online_total = self.online_user_ids().len();
        if prev == 0 {
            self.broadcast_global(RealtimeEvent::new(
                "presence:update",
                None,
                serde_json::json!({
                    "user_id": user_id,
                    "online": true,
                    "online_count": online_total,
                }),
            ));
        }
        online_total
    }

    pub fn mark_offline(&self, user_id: &str) {
        let mut went_offline = false;
        if let Some(cnt) = self.presence_counts.get(user_id) {
            let prev = cnt.fetch_sub(1, Ordering::Relaxed);
            if prev <= 1 {
                went_offline = true;
            }
        }
        if went_offline {
            self.presence_counts.remove(user_id);
            let online_total = self.online_user_ids().len();
            self.broadcast_global(RealtimeEvent::new(
                "presence:update",
                None,
                serde_json::json!({
                    "user_id": user_id,
                    "online": false,
                    "online_count": online_total,
                }),
            ));
            // Cleanup empty user broadcast channel
            let should_clean = self
                .users
                .get(user_id)
                .map(|tx| tx.receiver_count() == 0)
                .unwrap_or(false);
            if should_clean {
                self.users.remove(user_id);
            }
        }
    }

    pub fn online_user_ids(&self) -> Vec<String> {
        self.presence_counts
            .iter()
            .filter(|e| e.value().load(Ordering::Relaxed) > 0)
            .map(|e| e.key().clone())
            .collect()
    }

    pub fn is_online(&self, user_id: &str) -> bool {
        self.presence_counts
            .get(user_id)
            .map(|e| e.value().load(Ordering::Relaxed) > 0)
            .unwrap_or(false)
    }

    pub fn cleanup_room_if_empty(&self, channel_id: &str) {
        let empty = self
            .rooms
            .get(channel_id)
            .map(|tx| tx.receiver_count() == 0)
            .unwrap_or(false);
        if empty {
            self.rooms.remove(channel_id);
        }
    }
}

impl Default for RealtimeHub {
    fn default() -> Self {
        Self::new()
    }
}
