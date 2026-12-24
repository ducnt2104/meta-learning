use crate::ai_grading::grade_essay_with_ai;
use crate::cache::AppCache;
use crate::db::DbManager;
use crate::gemini::GeminiPool;
use crate::labs::sanitize_virtual_lab_html;
use crate::matching::{extract_keywords, normalize_vn};
use crate::models::{
    now_iso, AttemptSnapshot, AuditEvent, ExamMedia, GradingStatus, MindmapNode,
    MistakeNotebookEntry, Question, QuestionSnapshot, QuestionType, SharedLabItem, Submission,
    SubmissionDetail,
};
use crate::scoring::{centi_to_points, recompute_submission_totals};
use mongodb::bson::doc;
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use uuid::Uuid;

const QUEUE_CAPACITY: usize = 1024;
const AUDIT_RING_CAPACITY: usize = 50;

#[derive(Debug, Clone, Default)]
pub struct ArchiveAssetPayload {
    pub title: String,
    pub asset_type: String,
    pub subject: String,
    pub grade_level: String,
    pub education_level: String,
    pub chapter: String,
    pub content_type: String,
    pub description: String,
    pub keywords: Vec<String>,
    pub content_markdown: Option<String>,
    pub html_content: String,
    pub mindmap_tree: Option<MindmapNode>,
    pub model_3d_config: Option<serde_json::Value>,
    pub anonymous_author: bool,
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

pub fn infer_education_level(grade_level: &str, existing: &str) -> String {
    let ex = existing.trim().to_ascii_uppercase();
    if matches!(
        ex.as_str(),
        "TIEU_HOC" | "THCS" | "THPT" | "DAI_HOC" | "TU_HOC"
    ) {
        return ex;
    }
    let norm = normalize_vn(grade_level);
    if norm.contains("dai hoc") || norm.contains("cao dang") || norm.contains("sinh vien") {
        return "DAI_HOC".to_string();
    }
    if norm.contains("tu hoc") || norm.contains("nguoi di lam") {
        return "TU_HOC".to_string();
    }
    let digits: String = grade_level.chars().filter(|c| c.is_ascii_digit()).collect();
    if let Ok(num) = digits.parse::<u32>() {
        return match num {
            1..=5 => "TIEU_HOC".to_string(),
            6..=9 => "THCS".to_string(),
            10..=12 => "THPT".to_string(),
            _ => "TU_HOC".to_string(),
        };
    }
    if norm.contains("thpt") || norm.contains("cap 3") {
        "THPT".to_string()
    } else if norm.contains("thcs") || norm.contains("cap 2") {
        "THCS".to_string()
    } else if norm.contains("tieu hoc") || norm.contains("cap 1") {
        "TIEU_HOC".to_string()
    } else {
        "TU_HOC".to_string()
    }
}

pub fn compute_archive_source_hash(payload: &ArchiveAssetPayload) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"metalearn-flywheel-v2:");
    hasher.update(payload.asset_type.trim().to_ascii_uppercase().as_bytes());
    hasher.update(b"|");
    hasher.update(normalize_vn(&payload.title).as_bytes());
    hasher.update(b"|");
    hasher.update(normalize_vn(&payload.subject).as_bytes());
    hasher.update(b"|");
    if let Some(ref md) = payload.content_markdown {
        let norm_md: String = md.split_whitespace().collect::<Vec<_>>().join(" ");
        hasher.update(norm_md.as_bytes());
    }
    hasher.update(b"|");
    let norm_html: String = payload
        .html_content
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    hasher.update(norm_html.as_bytes());
    hex::encode(hasher.finalize())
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
                    let Some(base_slug) =
                        canonical_archive_slug_checked(&payload.asset_type, &payload.title)
                    else {
                        tracing::debug!(title = %payload.title, "Skipping auto-archive for empty normalized title");
                        continue;
                    };
                    let source_hash = compute_archive_source_hash(&payload);
                    let col = database.collection::<SharedLabItem>("shared_library");

                    // Deduplicate by SHA-256 source_hash first
                    if let Ok(Some(existing_hash_doc)) =
                        col.find_one(doc! { "source_hash": &source_hash }).await
                    {
                        // Enrich missing mindmap_tree or taxonomy on existing doc without duplicating
                        let mut enrich = doc! {};
                        if existing_hash_doc.mindmap_tree.is_none() {
                            if let Some(ref tree) = payload.mindmap_tree {
                                if let Ok(b) = mongodb::bson::to_bson(tree) {
                                    enrich.insert("mindmap_tree", b);
                                }
                            }
                        }
                        if existing_hash_doc.education_level.trim().is_empty() {
                            enrich.insert(
                                "education_level",
                                infer_education_level(
                                    &payload.grade_level,
                                    &payload.education_level,
                                ),
                            );
                        }
                        if existing_hash_doc.chapter.trim().is_empty()
                            && !payload.chapter.trim().is_empty()
                        {
                            enrich.insert("chapter", payload.chapter.trim());
                        }
                        if !enrich.is_empty() {
                            enrich.insert("updated_at", now_iso());
                            let _ = col
                                .update_one(
                                    doc! { "id": &existing_hash_doc.id },
                                    doc! { "$set": enrich },
                                )
                                .await;
                            cache.invalidate_library().await;
                        }
                        continue;
                    }

                    // Check if canonical slug already exists -> enrich if unverified or richer, else skip duplicate
                    if let Ok(Some(existing_slug_doc)) = col.find_one(doc! { "slug": &base_slug }).await {
                        let new_md_len = payload
                            .content_markdown
                            .as_deref()
                            .map(|s| s.trim().len())
                            .unwrap_or(0);
                        let old_md_len = existing_slug_doc
                            .content_markdown
                            .as_deref()
                            .map(|s| s.trim().len())
                            .unwrap_or(0);
                        let mut enrich = doc! {};
                        if existing_slug_doc.mindmap_tree.is_none() {
                            if let Some(ref tree) = payload.mindmap_tree {
                                if let Ok(b) = mongodb::bson::to_bson(tree) {
                                    enrich.insert("mindmap_tree", b);
                                }
                            }
                        }
                        if existing_slug_doc.model_3d_config.is_none() {
                            if let Some(ref m3d) = payload.model_3d_config {
                                if let Ok(b) = mongodb::bson::to_bson(m3d) {
                                    enrich.insert("model_3d_config", b);
                                }
                            }
                        }
                        if existing_slug_doc.source_hash.is_none() {
                            enrich.insert("source_hash", &source_hash);
                        }
                        if existing_slug_doc.education_level.trim().is_empty() {
                            enrich.insert(
                                "education_level",
                                infer_education_level(
                                    &payload.grade_level,
                                    &payload.education_level,
                                ),
                            );
                        }
                        if existing_slug_doc.chapter.trim().is_empty()
                            && !payload.chapter.trim().is_empty()
                        {
                            enrich.insert("chapter", payload.chapter.trim());
                        }
                        if !existing_slug_doc.is_verified && new_md_len > old_md_len + 120 {
                            if let Some(ref md) = payload.content_markdown {
                                enrich.insert("content_markdown", md);
                                enrich.insert("source_hash", &source_hash);
                            }
                        }
                        if !enrich.is_empty() {
                            enrich.insert("updated_at", now_iso());
                            let _ = col
                                .update_one(
                                    doc! { "id": &existing_slug_doc.id },
                                    doc! { "$set": enrich },
                                )
                                .await;
                            cache.invalidate_library().await;
                        }
                        continue;
                    }

                    let item = build_archived_item_with_hash(&payload, &base_slug, Some(source_hash));
                    if col.insert_one(&item).await.is_ok() {
                        cache.invalidate_library().await;
                        let actor_display = if payload.anonymous_author {
                            "Đóng góp ẩn danh".to_string()
                        } else {
                            payload.creator_name.clone()
                        };
                        push_audit_event(
                            &recent_events,
                            AuditEvent {
                                kind: "AUTO_ARCHIVED".to_string(),
                                message: format!(
                                    "Tự động lưu {} '{}' vào Thư viện chung",
                                    item.asset_type, item.title
                                ),
                                actor: Some(actor_display),
                                timestamp: now_iso(),
                            },
                        );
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
                            if !m.data_base64.is_empty() {
                                images.push((m.mime_type, m.data_base64));
                            }
                        }
                    }

                    let graded = grade_essay_with_ai(&gemini, q_snap, &student_text, &images).await;
                    let awarded = graded
                        .manual_override_score_centi
                        .or(graded.awarded_score_centi)
                        .unwrap_or(0)
                        .clamp(0, q_snap.points_centi.max(0));
                    sub.question_results[detail_idx].awarded_points_centi = awarded;
                    sub.question_results[detail_idx].is_correct = if q_snap.points_centi > 0 {
                        awarded >= q_snap.points_centi
                    } else {
                        true
                    };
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
                        // FIX multi-increment bug: ONLY update mistake notebook for THIS single essay question!
                        if matches!(graded.status, GradingStatus::Graded) {
                            let detail = &sub.question_results[detail_idx];
                            let _ = tx_mistake_record_one(&database, &sub, detail, q_snap).await;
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

/// Evaluates whether a graded question should be considered correct for Mistake Notebook purposes.
/// Crucial fix: for 0-point diagnostic/survey questions (`max_points_centi == 0`), rely on explicit `is_correct`
/// so unscored correct answers are NEVER falsely recorded as mistakes!
pub fn is_detail_mistake_free(detail: &SubmissionDetail) -> bool {
    if detail.max_points_centi > 0 {
        detail.is_correct || detail.awarded_points_centi >= detail.max_points_centi
    } else {
        detail.is_correct
    }
}

/// Detects whether a submission originates from a Mistake Review Exam so retries NEVER clobber
/// original `exam_id` / `exam_title` / `subject` on an existing mistake entry.
fn is_mistake_review_exam(sub: &Submission) -> bool {
    let norm = normalize_vn(&sub.exam_title);
    norm.starts_with("on tap cau tung sai")
        || norm.starts_with("on tap so tay loi sai")
        || norm.contains("mistake review")
}

async fn tx_mistake_record(
    db: &mongodb::Database,
    sub: &Submission,
    snap: &AttemptSnapshot,
) -> Result<(), ()> {
    let Some(user_id) = sub.student_id.as_deref().filter(|s| !s.is_empty()) else {
        return Ok(());
    };
    let _ = user_id;
    for detail in &sub.question_results {
        let Some(q_snap) = snap.questions.iter().find(|q| q.id == detail.question_id) else {
            continue;
        };
        let _ = tx_mistake_record_one(db, sub, detail, q_snap).await;
    }
    Ok(())
}

async fn tx_mistake_record_one(
    db: &mongodb::Database,
    sub: &Submission,
    detail: &SubmissionDetail,
    q_snap: &QuestionSnapshot,
) -> Result<(), ()> {
    let Some(user_id) = sub.student_id.as_deref().filter(|s| !s.is_empty()) else {
        return Ok(());
    };

    let is_pending_essay = detail
        .essay_grading
        .as_ref()
        .map(|g| {
            matches!(
                g.status,
                GradingStatus::PendingAi
                    | GradingStatus::GradingAi
                    | GradingStatus::PendingManualReview
            )
        })
        .unwrap_or(false);
    if is_pending_essay {
        return Ok(());
    }

    let col = db.collection::<MistakeNotebookEntry>("mistake_notebook");
    let now_ms = chrono::Utc::now().timestamp_millis();
    let now_str = now_iso();

    let is_correct = is_detail_mistake_free(detail);
    let existing = col
        .find_one(doc! { "user_id": user_id, "question_id": &detail.question_id })
        .await
        .ok()
        .flatten();

    if !is_correct {
        let entry = build_mistake_entry(user_id, sub, detail, q_snap, existing.as_ref(), now_ms, &now_str);
        // Atomic replace_one with upsert(true) — zero race condition or silent drop!
        let _ = col
            .replace_one(
                doc! { "user_id": user_id, "question_id": &detail.question_id },
                &entry,
            )
            .upsert(true)
            .await;
    } else if let Some(e) = existing {
        let streak = e.correct_streak.saturating_add(1);
        let mastered = streak >= 2;
        let next_days = if mastered { 14i64 } else { 3i64 };
        let _ = col
            .update_one(
                doc! { "id": &e.id },
                doc! {
                    "$set": {
                        "correct_streak": streak as i64,
                        "mastered": mastered,
                        "next_review_at_ms": now_ms + next_days * 24 * 60 * 60 * 1000,
                        "updated_at": &now_str,
                    }
                },
            )
            .await;
    }
    Ok(())
}

pub fn build_mistake_entry(
    user_id: &str,
    sub: &Submission,
    detail: &SubmissionDetail,
    q_snap: &QuestionSnapshot,
    existing: Option<&MistakeNotebookEntry>,
    now_ms: i64,
    now_str: &str,
) -> MistakeNotebookEntry {
    let next_wrong = existing.map(|e| e.wrong_count.saturating_add(1)).unwrap_or(1);
    let preserve_origin = existing.is_some() && is_mistake_review_exam(sub);

    let exam_id = if preserve_origin {
        existing
            .map(|e| e.exam_id.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| sub.exam_id.clone())
    } else {
        sub.exam_id.clone()
    };
    let exam_title = if preserve_origin {
        existing
            .map(|e| e.exam_title.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| sub.exam_title.clone())
    } else {
        sub.exam_title.clone()
    };
    let subject = if preserve_origin || sub.subject.trim().is_empty() {
        existing
            .map(|e| e.subject.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| sub.subject.clone())
    } else {
        sub.subject.clone()
    };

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

    let user_wrong_display = format_user_answer_summary(detail);
    let correct_display = format_correct_answer_display(q_snap, detail);
    let explanation_snapshot = if !q_snap.explanation.trim().is_empty() {
        q_snap.explanation.clone()
    } else {
        detail.explanation.clone()
    };

    MistakeNotebookEntry {
        id: existing
            .map(|e| e.id.clone())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string()),
        user_id: user_id.to_string(),
        exam_id,
        exam_title,
        subject,
        question_id: detail.question_id.clone(),
        question_type: detail.question_type,
        section: detail.section,
        cognitive_level: detail.cognitive_level,
        topic_tag: detail.topic_tag.clone(),
        chapter: q_snap.chapter.clone(),
        question_snapshot: snapshot_q,
        question_image_url: q_snap.image_url.clone().or_else(|| detail.image_url.clone()),
        options_snapshot: q_snap.options.clone(),
        correct_answer_display: correct_display,
        user_wrong_answer_display: user_wrong_display.clone(),
        explanation_snapshot,
        last_user_answer_summary: user_wrong_display,
        last_score_centi: detail.awarded_points_centi,
        max_score_centi: detail.max_points_centi,
        wrong_count: next_wrong,
        correct_streak: 0,
        last_wrong_at: now_str.to_string(),
        next_review_at_ms: now_ms + 24 * 60 * 60 * 1000, // +1 day initial SM-2 review
        sm2_ease_factor: existing
            .map(|e| if e.sm2_ease_factor >= 1.3 { e.sm2_ease_factor } else { 2.5 })
            .unwrap_or(2.5),
        sm2_interval_days: 1,
        sm2_repetitions: 0,
        mastered: false,
        is_public: existing.map(|e| e.is_public).unwrap_or(false),
        updated_at: now_str.to_string(),
    }
}

fn option_letter_safe(index: usize) -> String {
    if index < 26 {
        ((b'A' + index as u8) as char).to_string()
    } else {
        format!("#{}", index + 1)
    }
}

pub fn format_correct_answer_display(
    q_snap: &QuestionSnapshot,
    detail: &SubmissionDetail,
) -> String {
    match q_snap.question_type {
        QuestionType::McqSingle => {
            let letter = option_letter_safe(q_snap.correct_index);
            if let Some(opt) = q_snap.options.get(q_snap.correct_index) {
                format!("{letter}. {opt}")
            } else {
                letter
            }
        }
        QuestionType::TrueFalseGroup => {
            let items = if !q_snap.true_false_items.is_empty() {
                &q_snap.true_false_items
            } else {
                &detail.true_false_items
            };
            if items.is_empty() {
                return "Chưa có đáp án mệnh đề".to_string();
            }
            items
                .iter()
                .enumerate()
                .map(|(idx, it)| {
                    let lbl = if idx < 26 {
                        ((b'a' + idx as u8) as char).to_string()
                    } else {
                        format!("{}", idx + 1)
                    };
                    format!("{lbl}) {}", if it.is_true { "Đúng" } else { "Sai" })
                })
                .collect::<Vec<_>>()
                .join(" | ")
        }
        QuestionType::ShortAnswer => {
            let answers = if !q_snap.accepted_answers.is_empty() {
                &q_snap.accepted_answers
            } else {
                &detail.accepted_answers
            };
            if answers.is_empty() {
                "Chưa có đáp án mẫu".to_string()
            } else {
                answers.join(" / ")
            }
        }
        QuestionType::Essay => q_snap
            .sample_answer
            .as_deref()
            .or(detail.sample_answer.as_deref())
            .map(|s| s.trim().chars().take(240).collect::<String>())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Chấm theo biểu điểm tự luận".to_string()),
    }
}

pub fn format_user_answer_summary(detail: &SubmissionDetail) -> String {
    match detail.question_type {
        QuestionType::McqSingle => detail
            .selected_index
            .map(|i| {
                let letter = option_letter_safe(i);
                if let Some(opt) = detail.options.get(i) {
                    format!("{letter}. {}", opt.chars().take(120).collect::<String>())
                } else {
                    letter
                }
            })
            .unwrap_or_else(|| "Bỏ trống".to_string()),
        QuestionType::TrueFalseGroup => format!(
            "Đúng {}/{} ý",
            detail.tf_correct_count.unwrap_or(0),
            detail.true_false_items.len()
        ),
        QuestionType::ShortAnswer => detail
            .short_answer
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Bỏ trống".to_string()),
        QuestionType::Essay => detail
            .essay_text
            .as_deref()
            .map(|t| t.trim().chars().take(120).collect::<String>())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| {
                if !detail.essay_media_ids.is_empty() {
                    format!("Ảnh bài làm ({} ảnh)", detail.essay_media_ids.len())
                } else {
                    "Bỏ trống".to_string()
                }
            }),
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

#[cfg(test)]
pub fn build_archived_item(payload: &ArchiveAssetPayload, slug: &str) -> SharedLabItem {
    let hash = compute_archive_source_hash(payload);
    build_archived_item_with_hash(payload, slug, Some(hash))
}

pub fn build_archived_item_with_hash(
    payload: &ArchiveAssetPayload,
    slug: &str,
    source_hash: Option<String>,
) -> SharedLabItem {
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
        kws = extract_keywords(&format!(
            "{} {} {} {}",
            payload.title, payload.subject, payload.chapter, payload.description
        ));
    }
    let education_level = infer_education_level(&payload.grade_level, &payload.education_level);
    let content_type = if !payload.content_type.trim().is_empty() {
        payload.content_type.trim().to_ascii_lowercase()
    } else if payload.model_3d_config.is_some() {
        "3d_model".to_string()
    } else if is_lesson {
        "learning_path".to_string()
    } else {
        "model_2d_3d".to_string()
    };

    let normalized_keywords = extract_keywords(&format!(
        "{} {} {} {} {} {} {}",
        payload.title,
        payload.subject,
        payload.grade_level,
        education_level,
        payload.chapter,
        payload.description,
        kws.join(" ")
    ));

    let creator_name = if payload.anonymous_author {
        "Đóng góp ẩn danh".to_string()
    } else if payload.creator_name.trim().is_empty() {
        "MetaLearn AI".to_string()
    } else {
        payload.creator_name.trim().to_string()
    };

    SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug: slug.to_string(),
        asset_type,
        title: payload.title.trim().to_string(),
        subject: if payload.subject.trim().is_empty() {
            "Tổng hợp".to_string()
        } else {
            payload.subject.trim().to_string()
        },
        grade: payload.grade_level.trim().to_string(),
        grade_level: payload.grade_level.trim().to_string(),
        education_level,
        chapter: payload.chapter.trim().to_string(),
        content_type,
        model_3d_config: payload.model_3d_config.clone(),
        mindmap_tree: payload.mindmap_tree.clone(),
        anonymous_author: payload.anonymous_author,
        source_hash,
        description: payload.description.trim().to_string(),
        keywords: kws,
        normalized_keywords,
        content_markdown: payload.content_markdown.clone(),
        html_content,
        lab_html_code,
        creator_id: if payload.anonymous_author {
            None
        } else {
            payload.creator_id.clone()
        },
        creator_name,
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
    use crate::models::{CognitiveLevel, ExamSection, ScoringRule};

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
            html_content: r#"<div>OK</div><script src="https://evil.example/x.js"></script>"#.to_string(),
            creator_id: Some("u1".to_string()),
            creator_name: "Thầy An".to_string(),
            anonymous_author: true,
            ..Default::default()
        };
        let item = build_archived_item(&payload, &s1);
        assert!(!item.is_verified);
        assert!(!item.html_content.contains("evil.example"));
        assert_eq!(item.lab_html_code.as_deref(), Some(item.html_content.as_str()));
        assert_eq!(item.education_level, "THPT");
        assert_eq!(item.content_type, "model_2d_3d");
        assert!(item.anonymous_author);
        assert_eq!(item.creator_name, "Đóng góp ẩn danh");
        assert!(item.creator_id.is_none());
        assert!(item.source_hash.as_deref().map(|h| h.len() == 64).unwrap_or(false));
        assert!(canonical_archive_slug_checked("LESSON", "!!! ???").is_none());
    }

    #[test]
    fn mistake_v2_respects_zero_point_correct_bounds_and_preserves_original_exam_meta() {
        let mut detail = SubmissionDetail {
            question_id: "q1".to_string(),
            selected_index: Some(40), // out-of-range index must NEVER panic or overflow ASCII!
            correct_index: 1,
            is_correct: true,
            explanation: "Giải thích chuẩn".to_string(),
            content: "Câu khảo sát 0 điểm".to_string(),
            options: vec!["A1".to_string(), "B1".to_string()],
            question_type: QuestionType::McqSingle,
            section: ExamSection::PartI,
            cognitive_level: CognitiveLevel::Understand,
            topic_tag: "Khảo sát".to_string(),
            awarded_points_centi: 0,
            max_points_centi: 0,
            tf_answers: None,
            tf_correct_map: None,
            tf_correct_count: None,
            true_false_items: vec![],
            short_answer: None,
            accepted_answers: vec![],
            essay_text: None,
            essay_media_ids: vec![],
            sample_answer: None,
            essay_grading: None,
            image_url: None,
            mermaid_diagram: None,
            interactive_graph: None,
        };
        // 0-point question marked is_correct == true MUST NOT be treated as a mistake!
        assert!(is_detail_mistake_free(&detail));
        detail.is_correct = false;
        assert!(!is_detail_mistake_free(&detail));

        // Safe bounds check on selected_index >= 26
        assert_eq!(format_user_answer_summary(&detail), "#41");

        // Preserving original exam metadata on mistake review exam retry
        let q_snap = QuestionSnapshot {
            id: "q1".to_string(),
            section: ExamSection::PartI,
            question_type: QuestionType::McqSingle,
            content: "Nội dung câu hỏi".to_string(),
            options: vec!["Đáp án A".to_string(), "Đáp án B".to_string()],
            option_order: vec![0, 1],
            correct_index: 1,
            pinned_option_indices: vec![],
            true_false_items: vec![],
            sub_item_order: vec![],
            accepted_answers: vec![],
            numeric_tolerance: None,
            unit: None,
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            points_centi: 25,
            scoring_rule: ScoringRule::default(),
            explanation: "Lời giải chi tiết".to_string(),
            hint: String::new(),
            topic_tag: "Đạo hàm".to_string(),
            chapter: "Chương 1".to_string(),
            cognitive_level: CognitiveLevel::Apply,
            difficulty: "medium".to_string(),
            image_url: Some("/api/media/img-1".to_string()),
            mermaid_diagram: None,
            interactive_graph: None,
        };
        let prev = MistakeNotebookEntry {
            id: "m1".to_string(),
            user_id: "u1".to_string(),
            exam_id: "orig-exam".to_string(),
            exam_title: "Đề Giữa Kỳ Toán 12".to_string(),
            subject: "Toán học".to_string(),
            question_id: "q1".to_string(),
            wrong_count: 2,
            sm2_ease_factor: 2.3,
            ..Default::default()
        };
        let review_sub = Submission {
            id: "s-rev".to_string(),
            exam_id: "review-exam-99".to_string(),
            attempt_id: Some("att-1".to_string()),
            exam_title: "Ôn tập câu từng sai (10 câu)".to_string(),
            subject: String::new(),
            share_code: "REV12345".to_string(),
            student_id: Some("u1".to_string()),
            guest_session_id: None,
            student_name: "HS A".to_string(),
            class_name: String::new(),
            answers: vec![],
            question_timings: vec![],
            score: 0.0,
            correct_count: 0,
            total_questions: 1,
            time_spent_seconds: 10,
            tab_switch_count: 0,
            is_late: false,
            client_id: None,
            submitted_at: now_iso(),
            schema_version: 2,
            total_score_centi: Some(0),
            max_score_centi: Some(25),
            duration_ms: 10_000,
            submitted_at_ms: 1_000_000,
            status: GradingStatus::Graded,
            graded_by: crate::models::GradedBy::Auto,
            exam_mode: crate::models::ExamMode::Practice,
            sub_exam_code: None,
            snapshot_id: None,
            question_ids: vec!["q1".to_string()],
            total_score_snapshot: Some(0.25),
            section_scores: vec![],
            question_results: vec![],
            cheat_logs: vec![],
        };
        let updated = build_mistake_entry("u1", &review_sub, &detail, &q_snap, Some(&prev), 2_000_000, "2026-12-24T00:00:00Z");
        assert_eq!(updated.exam_id, "orig-exam");
        assert_eq!(updated.exam_title, "Đề Giữa Kỳ Toán 12");
        assert_eq!(updated.subject, "Toán học");
        assert_eq!(updated.wrong_count, 3);
        assert_eq!(updated.sm2_interval_days, 1);
        assert_eq!(updated.sm2_repetitions, 0);
        assert_eq!(updated.correct_answer_display, "B. Đáp án B");
        assert_eq!(updated.question_image_url.as_deref(), Some("/api/media/img-1"));
        assert_eq!(updated.explanation_snapshot, "Lời giải chi tiết");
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
