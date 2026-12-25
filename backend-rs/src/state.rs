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

    /// Updates participant violation state and broadcasts a `violation` `ProctorEvent`
    /// when a cheat event arrives over REST (`POST /api/attempts/{id}/cheat-log`),
    /// ensuring live teacher monitors receive offline-flushed or WS-dropped violations.
    #[allow(clippy::too_many_arguments)]
    pub fn record_rest_violation(
        &self,
        exam_id: &str,
        attempt_id: &str,
        student_id: Option<String>,
        student_name: String,
        class_name: String,
        violation_count: u32,
        event_type: &str,
        detail: &str,
        timestamp_ms: i64,
    ) {
        let Some(room) = self.rooms.get(exam_id) else {
            return;
        };
        let mut participant = room
            .participants
            .get(attempt_id)
            .map(|p| p.value().clone())
            .unwrap_or_else(|| LiveParticipant {
                attempt_id: attempt_id.to_string(),
                exam_id: exam_id.to_string(),
                student_id: student_id.clone(),
                student_name: student_name.clone(),
                class_name,
                status: "away".to_string(),
                answered_count: 0,
                total_questions: 0,
                violation_count,
                last_event: Some(event_type.to_string()),
                joined_at_ms: timestamp_ms,
                last_seen_ms: timestamp_ms,
            });
        participant.violation_count = participant.violation_count.max(violation_count);
        participant.last_event = Some(event_type.to_string());
        participant.last_seen_ms = timestamp_ms;
        if matches!(event_type, "visibility_hidden" | "window_blur" | "fullscreen_exit") {
            participant.status = "away".to_string();
        }
        room.participants
            .insert(attempt_id.to_string(), participant.clone());

        let detail_summary = if detail.trim().is_empty() {
            event_type.to_string()
        } else {
            format!("{event_type}: {}", detail.trim())
        };
        let _ = room.tx.send(ProctorEvent {
            event_type: "violation".to_string(),
            exam_id: exam_id.to_string(),
            attempt_id: Some(attempt_id.to_string()),
            student_name: Some(participant.student_name.clone()),
            detail: Some(detail_summary),
            participant: Some(participant),
            participants: None,
            timestamp_ms,
        });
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

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn proctor_hub_broadcasts_rest_violation_to_live_teacher_monitor() {
        let hub = ProctorHub::new();
        let mut rx = hub.subscribe("exam-proctor-1");

        hub.record_rest_violation(
            "exam-proctor-1",
            "att-1",
            Some("stu-1".into()),
            "Nguyễn Văn A".into(),
            "12A1".into(),
            3,
            "visibility_hidden",
            "Chuyển sang tab khác",
            1_700_000_000_000,
        );

        let ev = rx.recv().await.expect("live teacher must receive REST violation");
        assert_eq!(ev.event_type, "violation");
        assert_eq!(ev.exam_id, "exam-proctor-1");
        assert_eq!(ev.attempt_id.as_deref(), Some("att-1"));
        assert_eq!(ev.student_name.as_deref(), Some("Nguyễn Văn A"));
        assert!(ev.detail.as_deref().unwrap_or("").contains("visibility_hidden"));
        let p = ev.participant.expect("participant snapshot attached");
        assert_eq!(p.violation_count, 3);
        assert_eq!(p.status, "away");
    }
}

impl AppState {
    pub fn uptime_seconds(&self) -> u64 {
        self.started_at.elapsed().as_secs()
    }
}
