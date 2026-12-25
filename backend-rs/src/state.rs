use crate::cache::AppCache;
use crate::config::AppConfig;
use crate::db::DbManager;
use crate::email::EmailService;
use crate::gemini::GeminiPool;
use crate::models::{LiveParticipant, ProctorEvent};
use crate::rate_limit::OtpRateLimiter;
use crate::realtime::{ChatPersistHandle, RealtimeHub};
use crate::singleflight::Singleflight;
use crate::worker::BgWorkerHandle;
use dashmap::DashMap;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::broadcast;

const PROCTOR_CHANNEL_CAPACITY: usize = 256;

pub struct ProctorRoom {
    pub tx: broadcast::Sender<ProctorEvent>,
    pub participants: DashMap<String, LiveParticipant>,
}

/// Real-time Live Proctor Hub managing per-exam WebSocket rooms & active student roster.
pub struct ProctorHub {
    rooms: DashMap<String, Arc<ProctorRoom>>,
}

#[allow(dead_code)]
impl ProctorHub {
    pub fn new() -> Self {
        Self {
            rooms: DashMap::new(),
        }
    }

    pub fn get_or_create_room(&self, exam_id: &str) -> Arc<ProctorRoom> {
        self.rooms
            .entry(exam_id.to_string())
            .or_insert_with(|| {
                let (tx, _) = broadcast::channel(PROCTOR_CHANNEL_CAPACITY);
                Arc::new(ProctorRoom {
                    tx,
                    participants: DashMap::new(),
                })
            })
            .clone()
    }

    pub fn subscribe(&self, exam_id: &str) -> broadcast::Receiver<ProctorEvent> {
        self.get_or_create_room(exam_id).tx.subscribe()
    }

    pub fn publish(&self, exam_id: &str, event: ProctorEvent) {
        if let Some(room) = self.rooms.get(exam_id) {
            let _ = room.tx.send(event);
        }
    }

    pub fn upsert_participant(&self, exam_id: &str, participant: LiveParticipant) {
        let room = self.get_or_create_room(exam_id);
        room.participants
            .insert(participant.attempt_id.clone(), participant);
    }

    pub fn remove_participant(&self, exam_id: &str, attempt_id: &str) {
        if let Some(room) = self.rooms.get(exam_id) {
            room.participants.remove(attempt_id);
        }
        self.cleanup_if_empty(exam_id);
    }

    pub fn list_participants(&self, exam_id: &str) -> Vec<LiveParticipant> {
        let Some(room) = self.rooms.get(exam_id) else {
            return Vec::new();
        };
        room.participants
            .iter()
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub fn cleanup_if_empty(&self, exam_id: &str) {
        let should_remove = self
            .rooms
            .get(exam_id)
            .map(|r| r.tx.receiver_count() == 0 && r.participants.is_empty())
            .unwrap_or(false);
        if should_remove {
            self.rooms.remove(exam_id);
        }
    }
}

impl Default for ProctorHub {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub db: DbManager,
    pub gemini: Arc<GeminiPool>,
    pub email: Arc<EmailService>,
    pub cache: Arc<AppCache>,
    #[allow(dead_code)]
    pub proctor_hub: Arc<ProctorHub>,
    pub realtime: Arc<RealtimeHub>,
    pub chat_persist: ChatPersistHandle,
    pub otp_limiter: Arc<OtpRateLimiter>,
    pub singleflight_text: Arc<Singleflight<String>>,
    pub singleflight_lab: Arc<Singleflight<(String, String)>>,
    pub worker: BgWorkerHandle,
    pub started_at: Instant,
}

impl AppState {
    pub fn uptime_seconds(&self) -> u64 {
        self.started_at.elapsed().as_secs()
    }
}
