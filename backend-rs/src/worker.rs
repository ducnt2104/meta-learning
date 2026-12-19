use crate::cache::AppCache;
use crate::db::DbManager;
use crate::labs::sanitize_virtual_lab_html;
use crate::matching::{extract_keywords, normalize_vn};
use crate::models::{now_iso, AuditEvent, SharedLabItem};
use mongodb::bson::doc;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use uuid::Uuid;

const QUEUE_CAPACITY: usize = 1024;
const AUDIT_RING_CAPACITY: usize = 50;

#[derive(Debug, Clone)]
pub struct ArchiveAssetPayload {
    pub title: String,
    pub asset_type: String,
    pub subject: String,
    pub grade_level: String,
    pub description: String,
    pub keywords: Vec<String>,
    pub content_markdown: Option<String>,
    pub html_content: String,
    pub creator_id: Option<String>,
    pub creator_name: String,
}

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
    ArchiveLibraryAsset(ArchiveAssetPayload),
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
            BgJob::ArchiveLibraryAsset(payload) => {
                if let Ok(database) = db.get().await {
                    let Some(slug) = canonical_archive_slug_checked(&payload.asset_type, &payload.title) else {
                        tracing::debug!(title = %payload.title, "Skipping auto-archive for empty normalized title");
                        continue;
                    };
                    let col = database.collection::<SharedLabItem>("shared_library");
                    let exists = col
                        .find_one(doc! { "slug": &slug })
                        .await
                        .ok()
                        .flatten()
                        .is_some();
                    if !exists {
                        let item = build_archived_item(&payload, &slug);
                        if col.insert_one(item).await.is_ok() {
                            cache.invalidate_library().await;
                            push_audit_event(
                                &recent_events,
                                AuditEvent {
                                    kind: "AUTO_ARCHIVED".to_string(),
                                    message: format!(
                                        "Tự động lưu {} '{}' vào Thư viện chung",
                                        payload.asset_type, payload.title
                                    ),
                                    actor: Some(payload.creator_name),
                                    timestamp: now_iso(),
                                },
                            );
                        }
                    }
                }
            }
        }
    }
    tracing::info!("Background worker drained and exited cleanly");
}

pub fn canonical_archive_slug_checked(asset_type: &str, title: &str) -> Option<String> {
    let prefix = if asset_type.eq_ignore_ascii_case("LESSON") {
        "lesson"
    } else {
        "lab"
    };
    let core = normalize_vn(title).replace(' ', "-");
    let trimmed = core.trim_matches('-');
    if trimmed.is_empty() {
        return None;
    }
    let short: String = trimmed.chars().take(72).collect();
    let short = short.trim_end_matches('-');
    if short.is_empty() {
        return None;
    }
    Some(format!("{prefix}-{short}"))
}

#[cfg(test)]
pub fn canonical_archive_slug(asset_type: &str, title: &str) -> String {
    canonical_archive_slug_checked(asset_type, title)
        .unwrap_or_else(|| format!("asset-{}", &Uuid::new_v4().to_string()[..8]))
}

pub fn build_archived_item(payload: &ArchiveAssetPayload, slug: &str) -> SharedLabItem {
    let now = now_iso();
    let is_lesson = payload.asset_type.eq_ignore_ascii_case("LESSON");
    let asset_type = if is_lesson {
        "LESSON".to_string()
    } else {
        "INTERACTIVE_LAB".to_string()
    };
    let html_content = if is_lesson {
        String::new()
    } else {
        sanitize_virtual_lab_html(&payload.html_content)
    };
    let lab_html_code = if is_lesson {
        None
    } else {
        Some(html_content.clone())
    };
    let mut kws = payload.keywords.clone();
    if kws.is_empty() {
        kws = extract_keywords(&format!("{} {} {}", payload.title, payload.subject, payload.description));
    }
    let normalized_keywords = extract_keywords(&format!(
        "{} {} {} {} {}",
        payload.title,
        payload.subject,
        payload.grade_level,
        payload.description,
        kws.join(" ")
    ));

    SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug: slug.to_string(),
        asset_type,
        title: payload.title.trim().to_string(),
        subject: payload.subject.trim().to_string(),
        grade: payload.grade_level.trim().to_string(),
        grade_level: payload.grade_level.trim().to_string(),
        description: payload.description.trim().to_string(),
        keywords: kws,
        normalized_keywords,
        content_markdown: payload.content_markdown.clone(),
        html_content,
        lab_html_code,
        creator_id: payload.creator_id.clone(),
        creator_name: if payload.creator_name.trim().is_empty() {
            "MetaLearn AI".to_string()
        } else {
            payload.creator_name.clone()
        },
        is_verified: false,
        verified_by: None,
        is_hidden: false,
        usage_count: 0,
        upvotes: 0,
        upvoted_by: vec![],
        flag_count: 0,
        flags: vec![],
        created_at: now.clone(),
        updated_at: now,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn archive_slug_deduplicates_vn_titles_and_sanitizes_html() {
        let s1 = canonical_archive_slug("INTERACTIVE_LAB", "Định luật Ôm & mạch điện");
        let s2 = canonical_archive_slug("INTERACTIVE_LAB", "dinh luat om mach dien");
        assert_eq!(s1, s2);
        assert_ne!(
            canonical_archive_slug("LESSON", "Định luật Ôm"),
            canonical_archive_slug("INTERACTIVE_LAB", "Định luật Ôm")
        );

        let payload = ArchiveAssetPayload {
            title: "Mô phỏng thử".to_string(),
            asset_type: "INTERACTIVE_LAB".to_string(),
            subject: "Vật lí".to_string(),
            grade_level: "11".to_string(),
            description: "Test".to_string(),
            keywords: vec![],
            content_markdown: None,
            html_content: r#"<div>OK</div><script src="https://evil.example/x.js"></script>"#.to_string(),
            creator_id: None,
            creator_name: "AI".to_string(),
        };
        let item = build_archived_item(&payload, &s1);
        assert!(!item.is_verified);
        assert!(!item.html_content.contains("evil.example"));
        assert_eq!(item.lab_html_code.as_deref(), Some(item.html_content.as_str()));
        assert!(!item.keywords.is_empty());
        assert!(!item.normalized_keywords.is_empty());
        assert!(item.normalized_keywords.iter().all(|k| !k.trim().is_empty()));
        assert_eq!(item.usage_count, 0);
        assert!(canonical_archive_slug_checked("LESSON", "!!! ???").is_none());
    }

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
