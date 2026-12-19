use crate::ai_grading::grade_essay_with_ai;
use crate::cache::AppCache;
use crate::db::DbManager;
use crate::gemini::GeminiPool;
use crate::labs::sanitize_virtual_lab_html;
use crate::matching::{extract_keywords, normalize_vn};
use crate::models::{
    now_iso, AttemptSnapshot, AuditEvent, ExamMedia, GradingStatus, MistakeNotebookEntry,
    Question, SharedLabItem, Submission,
};
use crate::scoring::{centi_to_points, recompute_submission_totals};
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
    GradeEssay {
        submission_id: String,
        attempt_id: String,
        question_id: String,
    },
    RecordMistakes {
        submission_id: String,
        attempt_id: String,
    },
}

#[derive(Clone)]
pub struct BgWorkerHandle {
    tx: mpsc::Sender<BgJob>,
    recent_events: Arc<Mutex<VecDeque<AuditEvent>>>,
}

impl BgWorkerHandle {
    pub fn spawn(
        db: DbManager,
        cache: Arc<AppCache>,
        gemini: Arc<GeminiPool>,
    ) -> (Self, JoinHandle<()>) {
        let (tx, rx) = mpsc::channel::<BgJob>(QUEUE_CAPACITY);
        let recent_events = Arc::new(Mutex::new(VecDeque::with_capacity(AUDIT_RING_CAPACITY)));
        let handle = Self {
            tx,
            recent_events: recent_events.clone(),
        };
        let join = tokio::spawn(run_worker(rx, db, cache, gemini, recent_events));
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
    gemini: Arc<GeminiPool>,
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
            BgJob::GradeEssay {
                submission_id,
                attempt_id,
                question_id,
            } => {
                if let Ok(database) = db.get().await {
                    let subs_col = database.collection::<Submission>("submissions");
                    let snaps_col = database.collection::<AttemptSnapshot>("attempt_snapshots");
                    let media_col = database.collection::<ExamMedia>("exam_media");

                    let Ok(Some(mut sub)) = subs_col.find_one(doc! { "id": &submission_id }).await else {
                        continue;
                    };
                    let Ok(Some(snap)) = snaps_col.find_one(doc! { "attempt_id": &attempt_id }).await else {
                        continue;
                    };
                    let Some(q_snap) = snap.questions.iter().find(|q| q.id == question_id) else {
                        continue;
                    };
                    let Some(detail_idx) = sub.question_results.iter().position(|d| d.question_id == question_id) else {
                        continue;
                    };
                    let student_text = sub.question_results[detail_idx]
                        .essay_text
                        .clone()
                        .unwrap_or_default();
                    let media_ids = sub.question_results[detail_idx].essay_media_ids.clone();

                    // Load uploaded handwritten essay images
                    let mut images: Vec<(String, String)> = Vec::new();
                    for mid in media_ids.iter().take(6) {
                        if let Ok(Some(m)) = media_col.find_one(doc! { "id": mid }).await {
                            images.push((m.mime_type, m.data_base64));
                        }
                    }

                    let graded = grade_essay_with_ai(&gemini, q_snap, &student_text, &images).await;
                    let awarded = graded
                        .manual_override_score_centi
                        .or(graded.awarded_score_centi)
                        .unwrap_or(0)
                        .clamp(0, q_snap.points_centi.max(0));
                    sub.question_results[detail_idx].awarded_points_centi = awarded;
                    sub.question_results[detail_idx].is_correct =
                        q_snap.points_centi > 0 && awarded == q_snap.points_centi;
                    sub.question_results[detail_idx].essay_grading = Some(graded.clone());

                    let (total_centi, max_centi, correct_count, section_scores, status, graded_by) =
                        recompute_submission_totals(&sub.question_results);

                    if let (Ok(bson_results), Ok(bson_secs), Ok(bson_status), Ok(bson_gb)) = (
                        mongodb::bson::to_bson(&sub.question_results),
                        mongodb::bson::to_bson(&section_scores),
                        mongodb::bson::to_bson(&status),
                        mongodb::bson::to_bson(&graded_by),
                    ) {
                        let _ = subs_col
                            .update_one(
                                doc! { "id": &submission_id },
                                doc! {
                                    "$set": {
                                        "question_results": bson_results,
                                        "section_scores": bson_secs,
                                        "total_score_centi": total_centi,
                                        "max_score_centi": max_centi,
                                        "score": centi_to_points(total_centi),
                                        "correct_count": correct_count as i64,
                                        "status": bson_status,
                                        "graded_by": bson_gb,
                                    }
                                },
                            )
                            .await;
                        cache.invalidate_leaderboard(&sub.exam_id).await;
                        push_audit_event(
                            &recent_events,
                            AuditEvent {
                                kind: "ESSAY_GRADED".to_string(),
                                message: format!(
                                    "Chấm tự luận câu {} ({:?}) cho {}",
                                    question_id, graded.status, sub.student_name
                                ),
                                actor: Some("AI Grader".to_string()),
                                timestamp: now_iso(),
                            },
                        );
                        if matches!(graded.status, GradingStatus::Graded) {
                            let _ = tx_mistake_record(&database, &sub, &snap).await;
                        }
                    }
                }
            }
            BgJob::RecordMistakes {
                submission_id,
                attempt_id,
            } => {
                if let Ok(database) = db.get().await {
                    let Ok(Some(sub)) = database
                        .collection::<Submission>("submissions")
                        .find_one(doc! { "id": &submission_id })
                        .await
                    else {
                        continue;
                    };
                    let Ok(Some(snap)) = database
                        .collection::<AttemptSnapshot>("attempt_snapshots")
                        .find_one(doc! { "attempt_id": &attempt_id })
                        .await
                    else {
                        continue;
                    };
                    let _ = tx_mistake_record(&database, &sub, &snap).await;
                }
            }
        }
    }
    tracing::info!("Background worker drained and exited cleanly");
}

async fn tx_mistake_record(
    db: &mongodb::Database,
    sub: &Submission,
    snap: &AttemptSnapshot,
) -> Result<(), ()> {
    let Some(user_id) = sub.student_id.as_deref().filter(|s| !s.is_empty()) else {
        return Ok(());
    };
    let col = db.collection::<MistakeNotebookEntry>("mistake_notebook");
    let now_ms = chrono::Utc::now().timestamp_millis();
    let now_str = now_iso();

    for detail in &sub.question_results {
        let Some(q_snap) = snap.questions.iter().find(|q| q.id == detail.question_id) else {
            continue;
        };
        let is_pending_essay = detail
            .essay_grading
            .as_ref()
            .map(|g| matches!(g.status, GradingStatus::PendingAi | GradingStatus::GradingAi | GradingStatus::PendingManualReview))
            .unwrap_or(false);
        if is_pending_essay {
            continue;
        }
        let is_perfect = detail.max_points_centi > 0 && detail.awarded_points_centi >= detail.max_points_centi;
        let existing = col
            .find_one(doc! { "user_id": user_id, "question_id": &detail.question_id })
            .await
            .ok()
            .flatten();

        if !is_perfect {
            let next_wrong = existing.as_ref().map(|e| e.wrong_count + 1).unwrap_or(1);
            let snapshot_q = Question {
                id: q_snap.id.clone(),
                content: q_snap.content.clone(),
                options: q_snap.options.clone(),
                correct_index: q_snap.correct_index,
                explanation: q_snap.explanation.clone(),
                topic_tag: q_snap.topic_tag.clone(),
                difficulty: q_snap.difficulty.clone(),
                image_url: q_snap.image_url.clone(),
                question_type: q_snap.question_type,
                section: q_snap.section,
                points_centi: Some(q_snap.points_centi),
                scoring_rule: Some(q_snap.scoring_rule.clone()),
                pinned_option_indices: q_snap.pinned_option_indices.clone(),
                true_false_items: q_snap.true_false_items.clone(),
                accepted_answers: q_snap.accepted_answers.clone(),
                numeric_tolerance: q_snap.numeric_tolerance,
                unit: q_snap.unit.clone(),
                sample_answer: q_snap.sample_answer.clone(),
                rubric_criteria: q_snap.rubric_criteria.clone(),
                rounding_step_centi: q_snap.rounding_step_centi,
                allow_essay_images: q_snap.allow_essay_images,
                cognitive_level: q_snap.cognitive_level,
                chapter: q_snap.chapter.clone(),
                tags: Vec::new(),
                hint: q_snap.hint.clone(),
                mermaid_diagram: q_snap.mermaid_diagram.clone(),
                interactive_graph: q_snap.interactive_graph.clone(),
            };
            let entry = MistakeNotebookEntry {
                id: existing.map(|e| e.id).unwrap_or_else(|| Uuid::new_v4().to_string()),
                user_id: user_id.to_string(),
                exam_id: sub.exam_id.clone(),
                exam_title: sub.exam_title.clone(),
                subject: sub.subject.clone(),
                question_id: detail.question_id.clone(),
                question_type: detail.question_type,
                section: detail.section,
                cognitive_level: detail.cognitive_level,
                topic_tag: detail.topic_tag.clone(),
                chapter: q_snap.chapter.clone(),
                question_snapshot: snapshot_q,
                last_user_answer_summary: format_user_answer_summary(detail),
                last_score_centi: detail.awarded_points_centi,
                max_score_centi: detail.max_points_centi,
                wrong_count: next_wrong,
                correct_streak: 0,
                last_wrong_at: now_str.clone(),
                next_review_at_ms: now_ms + 24 * 60 * 60 * 1000, // +1 day spaced repetition
                mastered: false,
            };
            let _ = col
                .delete_one(doc! { "user_id": user_id, "question_id": &detail.question_id })
                .await;
            let _ = col.insert_one(entry).await;
        } else if let Some(e) = existing {
            let streak = e.correct_streak + 1;
            let mastered = streak >= 2;
            let next_days = if mastered { 14 } else { 3 };
            let _ = col
                .update_one(
                    doc! { "id": &e.id },
                    doc! {
                        "$set": {
                            "correct_streak": streak as i64,
                            "mastered": mastered,
                            "next_review_at_ms": now_ms + next_days * 24 * 60 * 60 * 1000,
                        }
                    },
                )
                .await;
        }
    }
    Ok(())
}

fn format_user_answer_summary(detail: &crate::models::SubmissionDetail) -> String {
    match detail.question_type {
        crate::models::QuestionType::McqSingle => detail
            .selected_index
            .map(|i| format!("{}", (b'A' + (i as u8)) as char))
            .unwrap_or_else(|| "Bỏ trống".to_string()),
        crate::models::QuestionType::TrueFalseGroup => {
            format!("Đúng {}/{} ý", detail.tf_correct_count.unwrap_or(0), detail.true_false_items.len())
        }
        crate::models::QuestionType::ShortAnswer => detail
            .short_answer
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Bỏ trống".to_string()),
        crate::models::QuestionType::Essay => detail
            .essay_text
            .as_deref()
            .map(|t| t.chars().take(80).collect::<String>())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Ảnh chụp / Bỏ trống".to_string()),
    }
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
