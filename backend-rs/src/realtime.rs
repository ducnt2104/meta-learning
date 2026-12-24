//! Unified Real-time WebSocket Hub (`GET /api/ws/realtime?token=...` & `/ws/chat?token=...`).
//! Manages per-user push channels, chat room subscriptions, typing indicators, and online presence.

use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::sync::broadcast;

const USER_CHANNEL_CAPACITY: usize = 128;
const ROOM_CHANNEL_CAPACITY: usize = 256;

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
    global_tx: broadcast::Sender<RealtimeEvent>,
}

impl RealtimeHub {
    pub fn new() -> Self {
        let (global_tx, _) = broadcast::channel(ROOM_CHANNEL_CAPACITY);
        Self {
            users: DashMap::new(),
            rooms: DashMap::new(),
            presence_counts: DashMap::new(),
            global_tx,
        }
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
