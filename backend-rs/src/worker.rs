use crate::cache::AppCache;
use crate::db::DbManager;
use crate::models::{now_iso, AuditEvent};
use mongodb::bson::doc;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;

const QUEUE_CAPACITY: usize = 1024;
const AUDIT_RING_CAPACITY: usize = 50;

#[derive(Debug, Clone)]
pub enum BgJob {
    IncrementLibraryUsage {
        id: String,
    },
    InvalidateLeaderboard {
        exam_id: String,
    },
    RecomputeExamStats {
        exam_id: String,
    },
    RecordAuditEvent {
        kind: String,
        message: String,
        actor: Option<String>,
    },
}

#[derive(Clone)]
pub struct BgWorkerHandle {
    tx: mpsc::Sender<BgJob>,
    recent_events: Arc<Mutex<VecDeque<AuditEvent>>>,
}

impl BgWorkerHandle {
    pub fn spawn(db: DbManager, cache: Arc<AppCache>) -> (Self, JoinHandle<()>) {
        let (tx, rx) = mpsc::channel::<BgJob>(QUEUE_CAPACITY);
        let recent_events = Arc::new(Mutex::new(VecDeque::with_capacity(AUDIT_RING_CAPACITY)));
        let handle = Self {
            tx,
            recent_events: recent_events.clone(),
        };
        let join = tokio::spawn(run_worker(rx, db, cache, recent_events));
        (handle, join)
    }

    pub fn try_send(&self, job: BgJob) {
        if let Err(err) = self.tx.try_send(job) {
            tracing::warn!(error = %err, "Background worker queue full or closed; dropping job");
        }
    }

    pub fn recent_events(&self) -> Vec<AuditEvent> {
        let guard = match self.recent_events.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.iter().cloned().collect()
    }
}

fn push_audit_event(ring: &Arc<Mutex<VecDeque<AuditEvent>>>, event: AuditEvent) {
    let mut guard = match ring.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    if guard.len() >= AUDIT_RING_CAPACITY {
        guard.pop_back();
    }
    guard.push_front(event);
}

async fn run_worker(
    mut rx: mpsc::Receiver<BgJob>,
    db: DbManager,
    cache: Arc<AppCache>,
    recent_events: Arc<Mutex<VecDeque<AuditEvent>>>,
) {
    while let Some(job) = rx.recv().await {
        match job {
            BgJob::IncrementLibraryUsage { id } => {
                if let Ok(database) = db.get().await {
                    let _ = database
                        .collection::<mongodb::bson::Document>("shared_library")
                        .update_one(
                            doc! { "$or": [{ "id": &id }, { "slug": &id }] },
                            doc! { "$inc": { "usage_count": 1 } },
                        )
                        .await;
                }
            }
            BgJob::InvalidateLeaderboard { exam_id } => {
                cache.invalidate_leaderboard(&exam_id).await;
            }
            BgJob::RecomputeExamStats { exam_id } => {
                if let Ok(database) = db.get().await {
                    let count = database
                        .collection::<mongodb::bson::Document>("submissions")
                        .count_documents(doc! { "exam_id": &exam_id })
                        .await
                        .unwrap_or(0);
                    tracing::debug!(exam_id = %exam_id, submission_count = count, "Recomputed exam stats");
                }
                cache.invalidate_leaderboard(&exam_id).await;
            }
            BgJob::RecordAuditEvent {
                kind,
                message,
                actor,
            } => {
                push_audit_event(
                    &recent_events,
                    AuditEvent {
                        kind,
                        message,
                        actor,
                        timestamp: now_iso(),
                    },
                );
            }
        }
    }
    tracing::info!("Background worker drained and exited cleanly");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audit_ring_buffer_caps_at_50_newest_first() {
        let ring = Arc::new(Mutex::new(VecDeque::with_capacity(AUDIT_RING_CAPACITY)));
        for i in 0..65 {
            push_audit_event(
                &ring,
                AuditEvent {
                    kind: "TEST".to_string(),
                    message: format!("event-{i}"),
                    actor: None,
                    timestamp: now_iso(),
                },
            );
        }
        let guard = ring.lock().expect("lock");
        assert_eq!(guard.len(), 50);
        assert_eq!(guard.front().expect("front").message, "event-64");
        assert_eq!(guard.back().expect("back").message, "event-15");
    }
}
