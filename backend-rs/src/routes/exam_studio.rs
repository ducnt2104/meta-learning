use crate::access::{
    can_manage_exam, evaluate_review_access, is_duplicate_key_error, parse_iso_ms,
    ReviewAccessLevel,
};
use crate::analytics::round2;
use crate::auth::{normalize_custom_code, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::models::{
    hydrate_mistake_entry, now_iso, AttemptSnapshot, ClassAssignment, Classroom, Exam,
    MistakeNotebookEntry, PublicTrueFalseSubItem, Question, QuestionSnapshot, QuestionType,
    ReadingPassage, ReviewPolicy, Role, ScoringRule, Sm2ReviewItem, Submission, SubmissionDetail,
    Visibility,
};
use crate::pagination::{compute_total_pages, PageResponse};
use crate::routes::classroom::can_manage_class;
use crate::routes::exams::find_owned_exam;
use crate::state::AppState;
use crate::worker::build_mistake_entry;
use axum::body::to_bytes;
use axum::extract::{Path, Query, Request, State};
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, Bson, Document};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

// =========================================================================
// SHARED PURE HELPERS & DTOs
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamBookmarkDoc {
    pub user_id: String,
    pub exam_id: String,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamRatingDoc {
    pub user_id: String,
    pub exam_id: String,
    pub rating: u8,
    pub created_at: String,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicExamCard {
    pub id: String,
    pub code: String,
    pub share_code: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub chapter: String,
    pub difficulty: String,
    pub duration_minutes: u32,
    pub question_count: usize,
    pub creator_id: String,
    pub creator_name: String,
    pub attempts_count: u64,
    pub rating_avg: f64,
    pub rating_count: u64,
    pub bookmark_count: u64,
    pub is_bookmarked: bool,
    pub has_password: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bounty_pool: Option<crate::models::ExamBountyPool>,
    pub created_at: String,
    pub visibility: Visibility,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ExamPartCounts {
    pub mcq: usize,
    pub true_false: usize,
    pub short_answer: usize,
    pub essay: usize,
}

/// Strictly answer-free preview question (ZERO correct_index, is_true, is_correct, explanation,
/// answer_key, accepted_answers, sample_answer, rubric_criteria, or hint!).
#[derive(Debug, Clone, Serialize)]
pub struct SamplePreviewQuestion {
    pub index: usize,
    pub question_type: QuestionType,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub statements: Option<Vec<PublicTrueFalseSubItem>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PublicExamPreview {
    pub id: String,
    pub code: String,
    pub share_code: String,
    pub title: String,
    pub description: String,
    pub subject: String,
    pub grade: String,
    pub chapter: String,
    pub difficulty: String,
    pub organization: String,
    pub school_year: String,
    pub original_code: String,
    pub duration_minutes: u32,
    pub question_count: usize,
    pub creator_id: String,
    pub creator_name: String,
    pub attempts_count: u64,
    pub rating_avg: f64,
    pub rating_count: u64,
    pub bookmark_count: u64,
    pub is_bookmarked: bool,
    pub my_rating: Option<u8>,
    pub has_password: bool,
    pub visibility: Visibility,
    pub part_counts: ExamPartCounts,
    pub passages: Vec<ReadingPassage>,
    pub sample_questions: Vec<SamplePreviewQuestion>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MyExamStudioItem {
    pub id: String,
    pub code: String,
    pub share_code: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub chapter: String,
    pub difficulty: String,
    pub duration_minutes: u32,
    pub question_count: usize,
    pub visibility: Visibility,
    pub class_ids: Vec<String>,
    pub is_published: bool,
    pub attempts_count: u64,
    pub avg_score: Option<f64>,
    pub rating_avg: f64,
    pub rating_count: u64,
    pub bookmark_count: u64,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AssignedExamItem {
    pub exam_id: String,
    pub code: String,
    pub share_code: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub duration_minutes: u32,
    pub question_count: usize,
    pub class_id: String,
    pub class_name: String,
    pub due_at: Option<String>,
    pub attempted: bool,
    pub best_score: Option<f64>,
}

pub fn compute_rating_avg(rating_sum: u64, rating_count: u64) -> f64 {
    if rating_count == 0 {
        0.0
    } else {
        round2(rating_sum as f64 / rating_count as f64)
    }
}

/// Pure safe exam preview builder — guaranteed NEVER to expose answers, explanations, rubrics,
/// hints, or `sub_questions[].is_correct` / `is_true`!
pub fn build_safe_exam_preview(
    exam: &Exam,
    attempts_count: u64,
    is_bookmarked: bool,
    my_rating: Option<u8>,
    hide_samples: bool,
) -> PublicExamPreview {
    let mut part_counts = ExamPartCounts {
        mcq: 0,
        true_false: 0,
        short_answer: 0,
        essay: 0,
    };
    for q in &exam.questions {
        match q.question_type {
            QuestionType::McqSingle => part_counts.mcq += 1,
            QuestionType::TrueFalseGroup => part_counts.true_false += 1,
            QuestionType::ShortAnswer => part_counts.short_answer += 1,
            QuestionType::Essay => part_counts.essay += 1,
        }
    }

    let sample_questions = if hide_samples {
        Vec::new()
    } else {
        exam.questions
            .iter()
            .take(3)
            .enumerate()
            .map(|(idx, q)| {
                let options = if q.question_type == QuestionType::McqSingle && !q.options.is_empty()
                {
                    Some(q.options.clone())
                } else {
                    None
                };
                let statements = if q.question_type == QuestionType::TrueFalseGroup
                    && !q.true_false_items.is_empty()
                {
                    Some(
                        q.true_false_items
                            .iter()
                            .map(|it| PublicTrueFalseSubItem {
                                id: it.id.clone(),
                                content: it.content.clone(),
                            })
                            .collect(),
                    )
                } else {
                    None
                };
                SamplePreviewQuestion {
                    index: idx,
                    question_type: q.question_type,
                    content: q.content.clone(),
                    options,
                    statements,
                }
            })
            .collect()
    };

    let has_password = exam
        .access_password_hash
        .as_deref()
        .is_some_and(|s| !s.is_empty());
    let grade = if !exam.grade.trim().is_empty() {
        exam.grade.clone()
    } else {
        exam.grade_level.clone()
    };

    PublicExamPreview {
        id: exam.id.clone(),
        code: exam.share_code.clone(),
        share_code: exam.share_code.clone(),
        title: exam.title.clone(),
        description: exam.description.clone(),
        subject: exam.subject.clone(),
        grade,
        chapter: exam.chapter.clone(),
        difficulty: exam.difficulty.clone(),
        organization: exam.organization.clone(),
        school_year: exam.school_year.clone(),
        original_code: exam.original_code.clone(),
        duration_minutes: exam.duration_minutes,
        question_count: exam.questions.len(),
        creator_id: exam.creator_id.clone(),
        creator_name: exam.creator_name.clone(),
        attempts_count,
        rating_avg: exam.rating_avg,
        rating_count: exam.rating_count,
        bookmark_count: exam.bookmark_count,
        is_bookmarked,
        my_rating,
        has_password,
        visibility: exam.visibility,
        part_counts,
        passages: if hide_samples {
            Vec::new()
        } else {
            exam.passages.clone()
        },
        sample_questions,
    }
}

fn option_letter(index: usize) -> String {
    if index < 26 {
        ((b'A' + index as u8) as char).to_string()
    } else {
        format!("#{}", index + 1)
    }
}

/// Formats human-readable `(user_answer, correct_answer)` for all 4 question types on review cards.
pub fn format_detail_answer_pair(d: &SubmissionDetail) -> (String, String) {
    match d.question_type {
        QuestionType::McqSingle => {
            let user_ans = match d.selected_index {
                Some(idx) => {
                    let letter = option_letter(idx);
                    if let Some(opt) = d.options.get(idx) {
                        format!("{letter}. {opt}")
                    } else {
                        letter
                    }
                }
                None => "Chưa trả lời".to_string(),
            };
            let c_letter = option_letter(d.correct_index);
            let correct_ans = if let Some(opt) = d.options.get(d.correct_index) {
                format!("{c_letter}. {opt}")
            } else {
                c_letter
            };
            (user_ans, correct_ans)
        }
        QuestionType::TrueFalseGroup => {
            let user_ans = if let Some(ref map) = d.tf_answers {
                if d.true_false_items.is_empty() {
                    if map.is_empty() {
                        "Chưa trả lời".to_string()
                    } else {
                        let mut entries: Vec<(&String, &bool)> = map.iter().collect();
                        entries.sort_by(|a, b| a.0.cmp(b.0));
                        entries
                            .into_iter()
                            .map(|(k, v)| format!("{k}) {}", if *v { "Đúng" } else { "Sai" }))
                            .collect::<Vec<_>>()
                            .join(" | ")
                    }
                } else {
                    d.true_false_items
                        .iter()
                        .enumerate()
                        .map(|(i, it)| {
                            let lbl = ((b'a' + (i as u8 % 26)) as char).to_string();
                            let choice = match map.get(&it.id) {
                                Some(true) => "Đúng",
                                Some(false) => "Sai",
                                None => "Bỏ trống",
                            };
                            format!("{lbl}) {choice}")
                        })
                        .collect::<Vec<_>>()
                        .join(" | ")
                }
            } else {
                "Chưa trả lời".to_string()
            };
            let correct_ans = if !d.true_false_items.is_empty() {
                d.true_false_items
                    .iter()
                    .enumerate()
                    .map(|(i, it)| {
                        let lbl = ((b'a' + (i as u8 % 26)) as char).to_string();
                        format!("{lbl}) {}", if it.is_true { "Đúng" } else { "Sai" })
                    })
                    .collect::<Vec<_>>()
                    .join(" | ")
            } else if let Some(ref cmap) = d.tf_correct_map {
                let mut entries: Vec<(&String, &bool)> = cmap.iter().collect();
                entries.sort_by(|a, b| a.0.cmp(b.0));
                entries
                    .into_iter()
                    .map(|(k, v)| format!("{k}) {}", if *v { "Đúng" } else { "Sai" }))
                    .collect::<Vec<_>>()
                    .join(" | ")
            } else {
                "Chưa có đáp án mệnh đề".to_string()
            };
            (user_ans, correct_ans)
        }
        QuestionType::ShortAnswer => {
            let user_ans = d
                .short_answer
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("Chưa trả lời")
                .to_string();
            let correct_ans = if d.accepted_answers.is_empty() {
                "Chưa có đáp án mẫu".to_string()
            } else {
                d.accepted_answers.join(" / ")
            };
            (user_ans, correct_ans)
        }
        QuestionType::Essay => {
            let user_ans = d
                .essay_text
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|s| s.chars().take(400).collect::<String>())
                .unwrap_or_else(|| {
                    if !d.essay_media_ids.is_empty() {
                        format!("Đã nộp {} ảnh bài làm", d.essay_media_ids.len())
                    } else {
                        "Chưa trả lời".to_string()
                    }
                });
            let correct_ans = d
                .sample_answer
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("Xem phần giải thích / đáp án mẫu của giáo viên")
                .to_string();
            (user_ans, correct_ans)
        }
    }
}

/// Verifies every class ID in `class_ids` exists, is NOT disbanded, and can be managed by `user`
/// (class owner, co-teacher, or Admin). Prevents unauthorized exam injection into other classrooms.
pub async fn validate_managed_class_ids(
    db: &mongodb::Database,
    user: &crate::models::User,
    class_ids: &[String],
) -> AppResult<()> {
    if class_ids.is_empty() {
        return Ok(());
    }
    let unique_ids: Vec<String> = class_ids
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();
    if unique_ids.is_empty() {
        return Ok(());
    }
    let classes = db
        .collection::<Classroom>("classes")
        .find(doc! { "id": { "$in": &unique_ids } })
        .await?
        .try_collect::<Vec<Classroom>>()
        .await?;
    let by_id: HashMap<&str, &Classroom> = classes.iter().map(|c| (c.id.as_str(), c)).collect();
    for cid in &unique_ids {
        let Some(cls) = by_id.get(cid.as_str()) else {
            return Err(AppError::not_found(format!(
                "Không tìm thấy lớp học '{cid}'."
            )));
        };
        if cls.is_disbanded {
            return Err(AppError::gone(
                "CLASS_DISBANDED",
                format!("Lớp học '{}' đã giải tán.", cls.name),
            ));
        }
        if !can_manage_class(cls, user) {
            return Err(AppError::forbidden(
                "CLASS_FORBIDDEN",
                format!(
                    "Bạn không có quyền quản lý lớp '{}' để gán đề thi.",
                    cls.name
                ),
            ));
        }
    }
    Ok(())
}

/// Strips any leading Vietnamese grade prefix (`"Lớp "`, `"lop "`, `"Khối "`, `"khoi "`) and builds
/// an anchored case-insensitive regex so `"Lớp 12"` matches both `"12"` and `"Lớp 12"` (and `"Lớp 1"`
/// never falsely matches `"12"`).
pub fn build_grade_filter_regex(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_lowercase();
    let stripped = lower
        .strip_prefix("lớp")
        .or_else(|| lower.strip_prefix("lop"))
        .or_else(|| lower.strip_prefix("khối"))
        .or_else(|| lower.strip_prefix("khoi"))
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(trimmed);
    let escaped = regex::escape(stripped);
    format!(r"^(?:(?:lớp|lop|khối|khoi)\s*)?{escaped}$")
}

/// Builds a case-insensitive regex normalizing Vietnamese subject variants between FE dropdown labels
/// and stored DB values (e.g. `"Toán học"` <-> `"Toán"`, `"Vật lí"` <-> `"Vật lý"`, `"Địa lí"` <-> `"Địa lý"`,
/// `"Hóa học"` <-> `"Hoá học"` <-> `"Hóa"`, `"Sinh học"` <-> `"Sinh"`, `"Tin học"` <-> `"Tin"`).
pub fn build_subject_filter_regex(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_lowercase();
    match lower.as_str() {
        "toán" | "toán học" => r"^toán(?:\s+học)?$".to_string(),
        "vật lí" | "vật lý" => r"^vật\s+l[íý]$".to_string(),
        "hóa" | "hoá" | "hóa học" | "hoá học" => r"^h[óo][aá](?:\s+học)?$".to_string(),
        "sinh" | "sinh học" => r"^sinh(?:\s+học)?$".to_string(),
        "tin" | "tin học" => r"^tin(?:\s+học)?$".to_string(),
        "địa" | "địa lí" | "địa lý" => r"^địa(?:\s+l[íý])?$".to_string(),
        "sử" | "lịch sử" => r"^(?:lịch\s+)?sử$".to_string(),
        "văn" | "ngữ văn" => r"^(?:ngữ\s+)?văn$".to_string(),
        "anh" | "anh văn" | "tiếng anh" => r"^(?:tiếng\s+anh|anh(?:\s+văn)?)$".to_string(),
        _ => {
            if let Some(stem) = lower.strip_suffix(" học").map(str::trim).filter(|s| !s.is_empty()) {
                format!(r"^{}(?:\s+học)?$", regex::escape(stem))
            } else {
                regex::escape(trimmed)
            }
        }
    }
}

fn doc_str(d: &Document, key: &str) -> String {
    d.get_str(key).unwrap_or_default().to_string()
}

fn doc_u64(d: &Document, key: &str) -> u64 {
    match d.get(key) {
        Some(Bson::Int64(v)) => (*v).max(0) as u64,
        Some(Bson::Int32(v)) => (*v).max(0) as u64,
        Some(Bson::Double(v)) => (*v).max(0.0) as u64,
        _ => 0,
    }
}

fn doc_f64(d: &Document, key: &str) -> f64 {
    match d.get(key) {
        Some(Bson::Double(v)) if v.is_finite() => *v,
        Some(Bson::Int64(v)) => *v as f64,
        Some(Bson::Int32(v)) => *v as f64,
        _ => 0.0,
    }
}

fn doc_bool(d: &Document, key: &str, default_val: bool) -> bool {
    d.get_bool(key).unwrap_or(default_val)
}

fn doc_visibility(d: &Document) -> Visibility {
    d.get_str("visibility")
        .ok()
        .and_then(Visibility::parse_str)
        .unwrap_or(Visibility::LinkOnly)
}

fn doc_merged_class_ids(d: &Document) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    if let Ok(arr) = d.get_array("class_ids") {
        for item in arr {
            if let Some(s) = item.as_str().map(str::trim).filter(|s| !s.is_empty()) {
                if !out.iter().any(|x| x == s) {
                    out.push(s.to_string());
                }
            }
        }
    }
    if let Ok(cid) = d.get_str("class_id") {
        let trimmed = cid.trim();
        if !trimmed.is_empty() && !out.iter().any(|x| x == trimmed) {
            out.insert(0, trimmed.to_string());
        }
    }
    out
}

async fn find_exam_by_id_or_code(db: &mongodb::Database, raw: &str) -> AppResult<Exam> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::not_found("Không tìm thấy đề thi."));
    }
    let norm = normalize_custom_code(trimmed).unwrap_or_else(|_| trimmed.to_ascii_lowercase());
    let upper = trimmed.to_ascii_uppercase();
    db.collection::<Exam>("exams")
        .find_one(doc! {
            "$or": [
                { "id": trimmed },
                { "share_code": trimmed },
                { "share_code": &upper },
                { "share_code_normalized": &norm },
                { "custom_slug": &norm },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))
}

async fn can_interact_with_exam(
    db: &mongodb::Database,
    exam: &Exam,
    user: &crate::models::User,
) -> bool {
    if can_manage_exam(exam, user) {
        return true;
    }
    if !exam.is_published || exam.deleted_at.is_some() {
        return false;
    }
    match exam.visibility {
        Visibility::PublicCommunity | Visibility::LinkOnly => true,
        Visibility::Private => false,
        Visibility::ClassAssigned => {
            let mut cids = exam.class_ids.clone();
            if let Some(ref cid) = exam.class_id {
                if !cid.trim().is_empty() && !cids.contains(cid) {
                    cids.push(cid.clone());
                }
            }
            if cids.is_empty() {
                return false;
            }
            db.collection::<Document>("classes")
                .find_one(doc! {
                    "id": { "$in": &cids },
                    "is_disbanded": { "$ne": true },
                    "$or": [
                        { "teacher_id": &user.id },
                        { "co_teacher_ids": &user.id },
                        { "student_ids": &user.id },
                    ]
                })
                .await
                .ok()
                .flatten()
                .is_some()
        }
    }
}

// =========================================================================
// 1. PUBLIC EXAM LIBRARY (`GET /api/public/exams`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct PublicExamsQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default)]
    pub chapter: Option<String>,
    #[serde(default)]
    pub difficulty: Option<String>,
    #[serde(default, alias = "durationMin")]
    pub duration_min: Option<u32>,
    #[serde(default, alias = "durationMax")]
    pub duration_max: Option<u32>,
    #[serde(default, alias = "bookmarkedOnly")]
    pub bookmarked_only: Option<bool>,
    #[serde(default)]
    pub sort: Option<String>,
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

/// `GET /api/public/exams` — Paginated Public Exam Library with multi-facet filtering,
/// projected aggregation (NEVER transfers `questions[]`), ETag + Moka cache for anon requests.
pub async fn list_public_exams(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: HeaderMap,
    Query(q): Query<PublicExamsQuery>,
) -> AppResult<Response> {
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(12).clamp(1, 50);
    let skip = (page - 1) * limit;
    let bookmarked_only = q.bookmarked_only.unwrap_or(false);
    let sort_mode = q
        .sort
        .as_deref()
        .unwrap_or("popular")
        .trim()
        .to_ascii_lowercase();

    let norm_q = q.q.as_deref().map(str::trim).unwrap_or("");
    let norm_sub = q.subject.as_deref().map(str::trim).unwrap_or("");
    let norm_grade = q.grade.as_deref().map(str::trim).unwrap_or("");
    let norm_chapter = q.chapter.as_deref().map(str::trim).unwrap_or("");
    let norm_diff = q
        .difficulty
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default();

    let cursor_str = q.cursor.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let cache_key = format!(
        "q={norm_q}|s={norm_sub}|g={norm_grade}|ch={norm_chapter}|d={norm_diff}|dmin={:?}|dmax={:?}|sort={sort_mode}|c={:?}|p={page}|l={limit}",
        q.duration_min, q.duration_max, cursor_str
    );

    if opt_auth.0.is_none() && !bookmarked_only {
        if let Some(cached) = state.cache.public_exams_list.get(&cache_key).await {
            state.cache.record_hit();
            return Ok(json_response_with_etag(
                &headers,
                &cached,
                CachePolicy::PUBLIC_FAST,
                Some("HIT"),
            ));
        }
        state.cache.record_miss();
    }

    let db = state.db.get().await?;
    let mut filter = doc! {
        "visibility": "PUBLIC_COMMUNITY",
        "is_published": true,
        "deleted_at": null,
    };

    if bookmarked_only {
        let Some(ref user) = opt_auth.0 else {
            let empty: PageResponse<PublicExamCard> = PageResponse::new(vec![], page, limit, 0);
            return Ok(json_response_with_etag(
                &headers,
                &empty,
                CachePolicy::PRIVATE_REVALIDATE,
                Some("BYPASS"),
            ));
        };
        let bdocs = db
            .collection::<Document>("exam_bookmarks")
            .find(doc! { "user_id": &user.id })
            .projection(doc! { "exam_id": 1, "_id": 0 })
            .await?
            .try_collect::<Vec<Document>>()
            .await?;
        let bookmarked_ids: Vec<String> = bdocs
            .into_iter()
            .filter_map(|d| d.get_str("exam_id").ok().map(str::to_string))
            .collect();
        if bookmarked_ids.is_empty() {
            let empty: PageResponse<PublicExamCard> = PageResponse::new(vec![], page, limit, 0);
            return Ok(json_response_with_etag(
                &headers,
                &empty,
                CachePolicy::PRIVATE_REVALIDATE,
                Some("BYPASS"),
            ));
        }
        filter.insert("id", doc! { "$in": bookmarked_ids });
    }

    if !norm_sub.is_empty() {
        filter.insert(
            "subject",
            doc! { "$regex": build_subject_filter_regex(norm_sub), "$options": "i" },
        );
    }
    if !norm_grade.is_empty() {
        let anchored = build_grade_filter_regex(norm_grade);
        filter.insert(
            "$and",
            vec![doc! {
                "$or": [
                    { "grade": { "$regex": &anchored, "$options": "i" } },
                    { "grade_level": { "$regex": &anchored, "$options": "i" } },
                ]
            }],
        );
    }
    if !norm_chapter.is_empty() {
        filter.insert(
            "chapter",
            doc! { "$regex": regex::escape(norm_chapter), "$options": "i" },
        );
    }
    if !norm_diff.is_empty() && norm_diff != "all" {
        filter.insert(
            "difficulty",
            doc! { "$regex": format!("^{}$", regex::escape(&norm_diff)), "$options": "i" },
        );
    }
    if q.duration_min.is_some() || q.duration_max.is_some() {
        let mut dur_cond = Document::new();
        if let Some(dmin) = q.duration_min {
            dur_cond.insert("$gte", dmin as i64);
        } else if q.duration_max.is_some_and(|m| m > 0) {
            // Exclude 0 (unlimited time) when filtering e.g. `< 15 phút`
            dur_cond.insert("$gt", 0_i64);
        }
        if let Some(dmax) = q.duration_max {
            dur_cond.insert("$lte", dmax as i64);
        }
        filter.insert("duration_minutes", dur_cond);
    }
    if !norm_q.is_empty() {
        let re = doc! { "$regex": regex::escape(norm_q), "$options": "i" };
        let q_or = doc! {
            "$or": [
                { "title": re.clone() },
                { "description": re.clone() },
                { "subject": re.clone() },
                { "chapter": re.clone() },
                { "share_code": re.clone() },
                { "creator_name": re },
            ]
        };
        if let Ok(existing_and) = filter.get_array_mut("$and") {
            existing_and.push(Bson::Document(q_or));
        } else {
            filter.insert("$and", vec![q_or]);
        }
    }

    let exams_col = db.collection::<Document>("exams");
    let total = exams_col.count_documents(filter.clone()).await?;

    // Optional cursor-based pagination (created_at|id) for newest/default feed
    let mut use_cursor = false;
    if let Some((cursor_ts, cursor_id)) = cursor_str.and_then(|c| {
        let (ts, id) = c.split_once('|')?;
        if ts.trim().is_empty() || id.trim().is_empty() {
            None
        } else {
            Some((ts.trim().to_string(), id.trim().to_string()))
        }
    }) {
        if sort_mode == "newest" || sort_mode.is_empty() {
            use_cursor = true;
            let cursor_cond = doc! {
                "$or": [
                    { "created_at": { "$lt": &cursor_ts } },
                    { "created_at": &cursor_ts, "id": { "$lt": &cursor_id } },
                ]
            };
            if let Ok(existing_and) = filter.get_array_mut("$and") {
                existing_and.push(Bson::Document(cursor_cond));
            } else {
                filter.insert("$and", vec![cursor_cond]);
            }
        }
    }

    let mut pipeline = vec![
        doc! { "$match": filter },
        doc! {
            "$addFields": {
                "question_count": { "$size": { "$ifNull": ["$questions", []] } },
                "has_password": {
                    "$gt": [
                        { "$strLenCP": { "$ifNull": ["$access_password_hash", ""] } },
                        0
                    ]
                }
            }
        },
        doc! { "$project": { "questions": 0, "access_password_hash": 0 } },
    ];

    if sort_mode == "popular" {
        pipeline.push(doc! {
            "$lookup": {
                "from": "submissions",
                "let": { "eid": "$id" },
                "pipeline": [
                    { "$match": { "$expr": { "$eq": ["$exam_id", "$$eid"] } } },
                    { "$count": "c" }
                ],
                "as": "_sub_stats"
            }
        });
        pipeline.push(doc! {
            "$addFields": {
                "attempts_count": {
                    "$ifNull": [{ "$arrayElemAt": ["$_sub_stats.c", 0] }, 0]
                }
            }
        });
        pipeline.push(doc! { "$project": { "_sub_stats": 0 } });
        pipeline.push(doc! {
            "$sort": {
                "attempts_count": -1,
                "bookmark_count": -1,
                "rating_avg": -1,
                "created_at": -1,
            }
        });
    } else {
        let sort_doc = match sort_mode.as_str() {
            "newest" => doc! { "created_at": -1, "id": -1 },
            "rating" => doc! { "rating_avg": -1, "rating_count": -1, "created_at": -1 },
            "duration_asc" => doc! { "duration_minutes": 1, "created_at": -1 },
            "duration_desc" => doc! { "duration_minutes": -1, "created_at": -1 },
            _ => doc! { "created_at": -1, "id": -1 },
        };
        pipeline.push(doc! { "$sort": sort_doc });
    }

    if !use_cursor {
        pipeline.push(doc! { "$skip": skip as i64 });
    }
    pipeline.push(doc! { "$limit": (limit + 1) as i64 });

    let mut raw_docs = exams_col
        .aggregate(pipeline)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;
    let has_more_cursor = raw_docs.len() > limit as usize;
    if has_more_cursor {
        raw_docs.truncate(limit as usize);
    }

    let page_exam_ids: Vec<String> = raw_docs
        .iter()
        .map(|d| doc_str(d, "id"))
        .filter(|s| !s.is_empty())
        .collect();

    // Batch-aggregate live submission counts if not already computed in `popular` sort (1 query!)
    let mut attempts_map: HashMap<String, u64> = HashMap::new();
    if sort_mode != "popular" && !page_exam_ids.is_empty() {
        let sub_pipe = vec![
            doc! { "$match": { "exam_id": { "$in": &page_exam_ids } } },
            doc! { "$group": { "_id": "$exam_id", "cnt": { "$sum": 1 } } },
        ];
        if let Ok(cur) = db.collection::<Document>("submissions").aggregate(sub_pipe).await {
            if let Ok(rows) = cur.try_collect::<Vec<Document>>().await {
                for r in rows {
                    if let Ok(eid) = r.get_str("_id") {
                        attempts_map.insert(eid.to_string(), doc_u64(&r, "cnt"));
                    }
                }
            }
        }
    }

    // Batch-fetch viewer's bookmarks (1 query!)
    let mut viewer_bookmarked: HashSet<String> = HashSet::new();
    if let Some(ref user) = opt_auth.0 {
        if !page_exam_ids.is_empty() {
            if let Ok(cur) = db
                .collection::<Document>("exam_bookmarks")
                .find(doc! {
                    "user_id": &user.id,
                    "exam_id": { "$in": &page_exam_ids },
                })
                .projection(doc! { "exam_id": 1, "_id": 0 })
                .await
            {
                if let Ok(rows) = cur.try_collect::<Vec<Document>>().await {
                    for r in rows {
                        if let Ok(eid) = r.get_str("exam_id") {
                            viewer_bookmarked.insert(eid.to_string());
                        }
                    }
                }
            }
        }
    }

    let items: Vec<PublicExamCard> = raw_docs
        .into_iter()
        .map(|d| {
            let id = doc_str(&d, "id");
            let share_code = doc_str(&d, "share_code");
            let grade = {
                let g = doc_str(&d, "grade");
                if g.is_empty() {
                    doc_str(&d, "grade_level")
                } else {
                    g
                }
            };
            let attempts_count = if sort_mode == "popular" {
                doc_u64(&d, "attempts_count")
            } else {
                attempts_map.get(&id).copied().unwrap_or(0)
            };
            let bounty_pool = d
                .get_document("bounty_pool")
                .ok()
                .and_then(|bp_doc| mongodb::bson::from_document::<crate::models::ExamBountyPool>(bp_doc.clone()).ok())
                .filter(|bp| bp.enabled || bp.total_funded > 0);
            PublicExamCard {
                is_bookmarked: viewer_bookmarked.contains(&id),
                id,
                code: share_code.clone(),
                share_code,
                title: doc_str(&d, "title"),
                subject: doc_str(&d, "subject"),
                grade,
                chapter: doc_str(&d, "chapter"),
                difficulty: doc_str(&d, "difficulty"),
                duration_minutes: doc_u64(&d, "duration_minutes") as u32,
                question_count: doc_u64(&d, "question_count") as usize,
                creator_id: doc_str(&d, "creator_id"),
                creator_name: doc_str(&d, "creator_name"),
                attempts_count,
                rating_avg: round2(doc_f64(&d, "rating_avg")),
                rating_count: doc_u64(&d, "rating_count"),
                bookmark_count: doc_u64(&d, "bookmark_count"),
                has_password: doc_bool(&d, "has_password", false),
                bounty_pool,
                created_at: doc_str(&d, "created_at"),
                visibility: doc_visibility(&d),
            }
        })
        .collect();

    let next_cursor = if has_more_cursor {
        items
            .last()
            .map(|last| format!("{}|{}", last.created_at, last.id))
    } else {
        None
    };
    let resp = PageResponse::new(items, page, limit, total);
    let mut resp_json = serde_json::to_value(&resp).unwrap_or_else(|_| json!({}));
    if let Some(map) = resp_json.as_object_mut() {
        map.insert("next_cursor".to_string(), json!(next_cursor));
        map.insert("has_more".to_string(), json!(has_more_cursor));
    }

    if opt_auth.0.is_none() && !bookmarked_only {
        state
            .cache
            .public_exams_list
            .insert(cache_key, resp_json.clone())
            .await;
        Ok(json_response_with_etag(
            &headers,
            &resp_json,
            CachePolicy::PUBLIC_FAST,
            Some("MISS"),
        ))
    } else {
        Ok(json_response_with_etag(
            &headers,
            &resp_json,
            CachePolicy::PRIVATE_REVALIDATE,
            Some("BYPASS"),
        ))
    }
}

// =========================================================================
// 2. SAFE EXAM PREVIEW (`GET /api/public/exams/{id}/preview`)
// =========================================================================

pub async fn get_public_exam_preview(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: HeaderMap,
    Path(id_or_code): Path<String>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = find_exam_by_id_or_code(&db, &id_or_code).await?;

    let is_owner_or_admin = opt_auth
        .0
        .as_ref()
        .is_some_and(|u| can_manage_exam(&exam, u));

    if !is_owner_or_admin {
        if exam.deleted_at.is_some() {
            return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
        }
        if !exam.is_published {
            return Err(AppError::forbidden(
                "EXAM_CLOSED",
                "Đề thi hiện đang tạm đóng.",
            ));
        }
        if !matches!(
            exam.visibility,
            Visibility::PublicCommunity | Visibility::LinkOnly
        ) {
            return Err(AppError::forbidden(
                "EXAM_FORBIDDEN",
                "Đề thi này không hỗ trợ xem trước công khai.",
            ));
        }
    }

    let attempts_count = db
        .collection::<Document>("submissions")
        .count_documents(doc! { "exam_id": &exam.id })
        .await
        .unwrap_or(0);

    let mut is_bookmarked = false;
    let mut my_rating: Option<u8> = None;
    if let Some(ref user) = opt_auth.0 {
        let bm_col = db.collection::<Document>("exam_bookmarks");
        let rt_col = db.collection::<ExamRatingDoc>("exam_ratings");
        let (bm, rt) = tokio::join!(
            bm_col.find_one(doc! { "user_id": &user.id, "exam_id": &exam.id }),
            rt_col.find_one(doc! { "user_id": &user.id, "exam_id": &exam.id })
        );
        is_bookmarked = bm.ok().flatten().is_some();
        my_rating = rt.ok().flatten().map(|r| r.rating);
    }

    // Security: NEVER leak question stems when exam is password-protected for non-owners
    let has_password = exam
        .access_password_hash
        .as_deref()
        .is_some_and(|s| !s.is_empty());
    let hide_samples = has_password && !is_owner_or_admin;

    let preview =
        build_safe_exam_preview(&exam, attempts_count, is_bookmarked, my_rating, hide_samples);
    let policy = if opt_auth.0.is_some() || is_owner_or_admin {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_DISCOVERY
    };
    Ok(json_response_with_etag(&headers, &preview, policy, None))
}

// =========================================================================
// 3. BOOKMARK & RATING (`POST /api/exams/{id}/bookmark`, `/rate`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct ToggleBookmarkRequest {
    #[serde(default)]
    pub bookmarked: Option<bool>,
}

/// `POST /api/exams/{id}/bookmark` — Accepts optional or empty JSON body.
pub async fn toggle_exam_bookmark(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id): Path<String>,
    req: Request,
) -> AppResult<Json<serde_json::Value>> {
    let body_bytes = to_bytes(req.into_body(), 16 * 1024)
        .await
        .map_err(|_| AppError::bad_request("Không thể đọc nội dung yêu cầu."))?;
    let payload: ToggleBookmarkRequest = if body_bytes.is_empty() {
        ToggleBookmarkRequest::default()
    } else {
        serde_json::from_slice(&body_bytes).unwrap_or_default()
    };

    let db = state.db.get().await?;
    let exam = find_exam_by_id_or_code(&db, &exam_id).await?;
    if exam.deleted_at.is_some() {
        return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
    }
    if !can_interact_with_exam(&db, &exam, &auth.user).await {
        return Err(AppError::forbidden(
            "EXAM_FORBIDDEN",
            "Bạn không có quyền lưu đề thi này.",
        ));
    }

    let bm_col = db.collection::<ExamBookmarkDoc>("exam_bookmarks");
    let currently_bookmarked = bm_col
        .find_one(doc! { "user_id": &auth.user.id, "exam_id": &exam.id })
        .await?
        .is_some();
    let target_state = payload.bookmarked.unwrap_or(!currently_bookmarked);

    if target_state && !currently_bookmarked {
        let now_ms = chrono::Utc::now().timestamp_millis();
        let doc_item = ExamBookmarkDoc {
            user_id: auth.user.id.clone(),
            exam_id: exam.id.clone(),
            created_at: now_iso(),
            created_at_ms: now_ms,
        };
        if let Err(e) = bm_col.insert_one(&doc_item).await {
            if !is_duplicate_key_error(&e) {
                return Err(AppError::from(e));
            }
        }
    } else if !target_state && currently_bookmarked {
        bm_col
            .delete_one(doc! { "user_id": &auth.user.id, "exam_id": &exam.id })
            .await?;
    }

    let exact_count = bm_col
        .count_documents(doc! { "exam_id": &exam.id })
        .await
        .unwrap_or(0);
    let _ = db
        .collection::<Document>("exams")
        .update_one(
            doc! { "id": &exam.id },
            doc! { "$set": { "bookmark_count": exact_count as i64 } },
        )
        .await;
    state.cache.invalidate_public_exams().await;

    Ok(Json(json!({
        "ok": true,
        "is_bookmarked": target_state,
        "bookmark_count": exact_count,
    })))
}

#[derive(Deserialize)]
pub struct RateExamRequest {
    pub rating: u8,
}

/// `POST /api/exams/{id}/rate` — Upserts 1..=5 star rating and recalculates exact rating stats.
pub async fn rate_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id): Path<String>,
    Json(req): Json<RateExamRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if !(1..=5).contains(&req.rating) {
        return Err(AppError::validation(
            "INVALID_RATING",
            "Đánh giá sao phải nằm trong khoảng từ 1 đến 5.",
        ));
    }

    let db = state.db.get().await?;
    let exam = find_exam_by_id_or_code(&db, &exam_id).await?;
    if exam.deleted_at.is_some() {
        return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
    }
    if !can_interact_with_exam(&db, &exam, &auth.user).await {
        return Err(AppError::forbidden(
            "EXAM_FORBIDDEN",
            "Bạn không có quyền đánh giá đề thi này.",
        ));
    }

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let rt_col = db.collection::<Document>("exam_ratings");
    rt_col
        .update_one(
            doc! { "user_id": &auth.user.id, "exam_id": &exam.id },
            doc! {
                "$set": {
                    "rating": req.rating as i32,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                },
                "$setOnInsert": {
                    "user_id": &auth.user.id,
                    "exam_id": &exam.id,
                    "created_at": &now,
                }
            },
        )
        .upsert(true)
        .await?;

    let stats_pipe = vec![
        doc! { "$match": { "exam_id": &exam.id } },
        doc! {
            "$group": {
                "_id": "$exam_id",
                "sum": { "$sum": "$rating" },
                "cnt": { "$sum": 1 }
            }
        },
    ];
    let rows = rt_col
        .aggregate(stats_pipe)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;
    let (rating_sum, rating_count) = rows
        .first()
        .map(|r| (doc_u64(r, "sum"), doc_u64(r, "cnt")))
        .unwrap_or((req.rating as u64, 1));
    let rating_avg = compute_rating_avg(rating_sum, rating_count);

    db.collection::<Document>("exams")
        .update_one(
            doc! { "id": &exam.id },
            doc! {
                "$set": {
                    "rating_sum": rating_sum as i64,
                    "rating_count": rating_count as i64,
                    "rating_avg": rating_avg,
                }
            },
        )
        .await?;
    state.cache.invalidate_public_exams().await;

    Ok(Json(json!({
        "ok": true,
        "my_rating": req.rating,
        "rating_avg": rating_avg,
        "rating_count": rating_count,
    })))
}

// =========================================================================
// 4. MY EXAM STUDIO (`GET /api/exams/mine`, `PATCH /visibility`, `POST /restore`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct MyExamsStudioQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default)]
    pub visibility: Option<String>,
    #[serde(default)]
    pub status: Option<String>, // "active" | "trash"
    #[serde(default)]
    pub sort: Option<String>, // "updated_desc" | "created_desc" | "attempts_desc" | "title_asc"
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

/// `GET /api/exams/mine` — Paginated My Exam Studio for ANY role who created exams.
/// Excludes heavy `questions[]` array and batch-aggregates `attempts_count` + `avg_score` (ZERO N+1!).
pub async fn list_my_exams_studio(
    State(state): State<AppState>,
    auth: AuthUser,
    headers: HeaderMap,
    Query(q): Query<MyExamsStudioQuery>,
) -> AppResult<Response> {
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(12).clamp(1, 50);
    let skip = (page - 1) * limit;
    let status_mode = q
        .status
        .as_deref()
        .unwrap_or("active")
        .trim()
        .to_ascii_lowercase();
    let sort_mode = q
        .sort
        .as_deref()
        .unwrap_or("updated_desc")
        .trim()
        .to_ascii_lowercase();

    let db = state.db.get().await?;
    let mut filter = doc! { "creator_id": &auth.user.id };
    if status_mode == "trash" {
        filter.insert("deleted_at", doc! { "$ne": null });
    } else {
        filter.insert("deleted_at", Bson::Null);
    }

    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert(
            "subject",
            doc! { "$regex": build_subject_filter_regex(sub), "$options": "i" },
        );
    }
    if let Some(gr) = q.grade.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let anchored = build_grade_filter_regex(gr);
        filter.insert(
            "$and",
            vec![doc! {
                "$or": [
                    { "grade": { "$regex": &anchored, "$options": "i" } },
                    { "grade_level": { "$regex": &anchored, "$options": "i" } },
                ]
            }],
        );
    }
    if let Some(vis_raw) = q
        .visibility
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        if let Some(vis) = Visibility::parse_str(vis_raw) {
            filter.insert("visibility", vis.as_db_str());
        }
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(search), "$options": "i" };
        let q_or = doc! {
            "$or": [
                { "title": re.clone() },
                { "subject": re.clone() },
                { "chapter": re.clone() },
                { "share_code": re },
            ]
        };
        if let Ok(existing_and) = filter.get_array_mut("$and") {
            existing_and.push(Bson::Document(q_or));
        } else {
            filter.insert("$and", vec![q_or]);
        }
    }

    let exams_col = db.collection::<Document>("exams");
    let total = exams_col.count_documents(filter.clone()).await?;

    let mut pipeline = vec![
        doc! { "$match": filter },
        doc! {
            "$addFields": {
                "question_count": { "$size": { "$ifNull": ["$questions", []] } }
            }
        },
        doc! { "$project": { "questions": 0, "access_password_hash": 0 } },
    ];

    if sort_mode == "attempts_desc" {
        pipeline.push(doc! {
            "$lookup": {
                "from": "submissions",
                "let": { "eid": "$id" },
                "pipeline": [
                    { "$match": { "$expr": { "$eq": ["$exam_id", "$$eid"] } } },
                    {
                        "$group": {
                            "_id": null,
                            "cnt": { "$sum": 1 },
                            "avg_score": { "$avg": "$score" }
                        }
                    }
                ],
                "as": "_sub_stats"
            }
        });
        pipeline.push(doc! {
            "$addFields": {
                "attempts_count": {
                    "$ifNull": [{ "$arrayElemAt": ["$_sub_stats.cnt", 0] }, 0]
                },
                "avg_score": {
                    "$ifNull": [{ "$arrayElemAt": ["$_sub_stats.avg_score", 0] }, 0.0]
                }
            }
        });
        pipeline.push(doc! { "$project": { "_sub_stats": 0 } });
        pipeline.push(doc! { "$sort": { "attempts_count": -1, "updated_at": -1 } });
    } else {
        let sort_doc = match sort_mode.as_str() {
            "created_desc" => doc! { "created_at": -1, "id": -1 },
            "title_asc" => doc! { "title": 1, "created_at": -1 },
            _ => doc! { "updated_at": -1, "created_at": -1 },
        };
        pipeline.push(doc! { "$sort": sort_doc });
    }

    pipeline.push(doc! { "$skip": skip as i64 });
    pipeline.push(doc! { "$limit": limit as i64 });

    let raw_docs = exams_col
        .aggregate(pipeline)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    // Single batch `$group` aggregation over `submissions` when not already joined in pipeline (ZERO N+1!)
    let mut stats_map: HashMap<String, (u64, f64)> = HashMap::new();
    if sort_mode != "attempts_desc" && !raw_docs.is_empty() {
        let exam_ids: Vec<String> = raw_docs
            .iter()
            .map(|d| doc_str(d, "id"))
            .filter(|s| !s.is_empty())
            .collect();
        let sub_pipe = vec![
            doc! { "$match": { "exam_id": { "$in": &exam_ids } } },
            doc! {
                "$group": {
                    "_id": "$exam_id",
                    "cnt": { "$sum": 1 },
                    "avg_score": { "$avg": "$score" }
                }
            },
        ];
        if let Ok(cur) = db.collection::<Document>("submissions").aggregate(sub_pipe).await {
            if let Ok(rows) = cur.try_collect::<Vec<Document>>().await {
                for r in rows {
                    if let Ok(eid) = r.get_str("_id") {
                        stats_map.insert(
                            eid.to_string(),
                            (doc_u64(&r, "cnt"), round2(doc_f64(&r, "avg_score"))),
                        );
                    }
                }
            }
        }
    }

    let items: Vec<MyExamStudioItem> = raw_docs
        .into_iter()
        .map(|d| {
            let id = doc_str(&d, "id");
            let share_code = doc_str(&d, "share_code");
            let grade = {
                let g = doc_str(&d, "grade");
                if g.is_empty() {
                    doc_str(&d, "grade_level")
                } else {
                    g
                }
            };
            let (attempts_count, avg_score) = if sort_mode == "attempts_desc" {
                let cnt = doc_u64(&d, "attempts_count");
                (
                    cnt,
                    if cnt > 0 {
                        Some(round2(doc_f64(&d, "avg_score")))
                    } else {
                        None
                    },
                )
            } else {
                match stats_map.get(&id).copied() {
                    Some((cnt, avg)) if cnt > 0 => (cnt, Some(avg)),
                    _ => (0, None),
                }
            };
            let deleted_at = d.get_str("deleted_at").ok().map(str::to_string);
            MyExamStudioItem {
                id,
                code: share_code.clone(),
                share_code,
                title: doc_str(&d, "title"),
                subject: doc_str(&d, "subject"),
                grade,
                chapter: doc_str(&d, "chapter"),
                difficulty: doc_str(&d, "difficulty"),
                duration_minutes: doc_u64(&d, "duration_minutes") as u32,
                question_count: doc_u64(&d, "question_count") as usize,
                visibility: doc_visibility(&d),
                class_ids: doc_merged_class_ids(&d),
                is_published: doc_bool(&d, "is_published", true),
                attempts_count,
                avg_score,
                rating_avg: round2(doc_f64(&d, "rating_avg")),
                rating_count: doc_u64(&d, "rating_count"),
                bookmark_count: doc_u64(&d, "bookmark_count"),
                created_at: doc_str(&d, "created_at"),
                updated_at: doc_str(&d, "updated_at"),
                deleted_at,
            }
        })
        .collect();

    let resp = PageResponse::new(items, page, limit, total);
    Ok(json_response_with_etag(
        &headers,
        &resp,
        CachePolicy::PRIVATE_REVALIDATE,
        None,
    ))
}

#[derive(Deserialize)]
pub struct UpdateExamVisibilityRequest {
    pub visibility: String,
    #[serde(default)]
    pub class_ids: Option<Vec<String>>,
    #[serde(default)]
    pub is_published: Option<bool>,
}

/// `PATCH /api/exams/{id}/visibility` — Owner or Admin ONLY.
/// Accepts canonical & alias visibility strings (`PUBLIC`/`UNLISTED`/`PRIVATE`/`CLASSROOM`).
pub async fn update_exam_visibility(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id): Path<String>,
    Json(req): Json<UpdateExamVisibilityRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let vis = Visibility::parse_str(&req.visibility).ok_or_else(|| {
        AppError::validation(
            "INVALID_VISIBILITY",
            "Chế độ hiển thị chỉ hỗ trợ PUBLIC, UNLISTED (LINK_ONLY), PRIVATE hoặc CLASSROOM (CLASS_ASSIGNED).",
        )
    })?;

    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &exam_id, &auth).await?;
    if existing.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Không thể đổi chế độ chia sẻ của đề thi đang ở trong Thùng rác.",
        ));
    }

    let cleaned_class_ids: Option<Vec<String>> = req.class_ids.map(|raw_list| {
        let mut out = Vec::new();
        for item in raw_list {
            let trimmed = item.trim();
            if !trimmed.is_empty() && !out.iter().any(|x| x == trimmed) {
                out.push(trimmed.to_string());
            }
        }
        out
    });

    if let Some(ref cids) = cleaned_class_ids {
        validate_managed_class_ids(&db, &auth.user, cids).await?;
    }

    let now = now_iso();
    let mut set_doc = doc! {
        "visibility": vis.as_db_str(),
        "updated_at": &now,
    };

    let next_class_ids = match cleaned_class_ids {
        Some(cids) => {
            set_doc.insert("class_ids", &cids);
            match cids.first() {
                Some(first) => {
                    set_doc.insert("class_id", first);
                }
                None => {
                    set_doc.insert("class_id", Bson::Null);
                }
            }
            cids
        }
        None => {
            let mut merged = existing.class_ids.clone();
            if let Some(ref cid) = existing.class_id {
                if !cid.trim().is_empty() && !merged.contains(cid) {
                    merged.insert(0, cid.clone());
                }
            }
            merged
        }
    };

    let next_published = req.is_published.unwrap_or(existing.is_published);
    if let Some(pub_flag) = req.is_published {
        set_doc.insert("is_published", pub_flag);
    }

    db.collection::<Document>("exams")
        .update_one(doc! { "id": &existing.id }, doc! { "$set": set_doc })
        .await?;

    state
        .cache
        .invalidate_exam(&existing.share_code, &existing.id)
        .await;

    Ok(Json(json!({
        "ok": true,
        "id": existing.id,
        "visibility": vis,
        "class_ids": next_class_ids,
        "is_published": next_published,
    })))
}

/// `POST /api/exams/{id}/restore` — Owner or Admin ONLY. Restores a soft-deleted exam from Trash.
pub async fn restore_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &exam_id, &auth).await?;

    if existing.deleted_at.is_none() {
        return Ok(Json(json!({
            "ok": true,
            "restored": false,
            "id": existing.id,
        })));
    }

    let now = now_iso();
    db.collection::<Document>("exams")
        .update_one(
            doc! { "id": &existing.id },
            doc! {
                "$set": {
                    "deleted_at": Bson::Null,
                    "deleted_by": Bson::Null,
                    "updated_at": &now,
                }
            },
        )
        .await?;

    state
        .cache
        .invalidate_exam(&existing.share_code, &existing.id)
        .await;

    Ok(Json(json!({
        "ok": true,
        "restored": true,
        "id": existing.id,
    })))
}

// =========================================================================
// 5. ASSIGNED EXAMS FROM CLASSROOMS (`GET /api/exams/assigned`)
// =========================================================================

#[derive(Deserialize, Default)]
pub struct AssignedExamsQuery {
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

/// `GET /api/exams/assigned` — Lists active non-deleted exams assigned to any non-disbanded
/// classroom the user is a member/student of (both direct `class_id`/`class_ids` AND `class_assignments`).
pub async fn list_assigned_exams(
    State(state): State<AppState>,
    auth: AuthUser,
    headers: HeaderMap,
    Query(q): Query<AssignedExamsQuery>,
) -> AppResult<Response> {
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(12).clamp(1, 50);

    let db = state.db.get().await?;
    let uid = &auth.user.id;

    let my_classes = db
        .collection::<Classroom>("classes")
        .find(doc! {
            "is_disbanded": { "$ne": true },
            "$or": [
                { "student_ids": uid },
                { "co_teacher_ids": uid },
                { "teacher_id": uid },
            ]
        })
        .await?
        .try_collect::<Vec<Classroom>>()
        .await?;

    if my_classes.is_empty() {
        let empty: PageResponse<AssignedExamItem> = PageResponse::new(vec![], page, limit, 0);
        return Ok(json_response_with_etag(
            &headers,
            &empty,
            CachePolicy::PRIVATE_REVALIDATE,
            None,
        ));
    }

    let class_ids: Vec<String> = my_classes.iter().map(|c| c.id.clone()).collect();
    let class_name_map: HashMap<String, String> = my_classes
        .into_iter()
        .map(|c| (c.id, c.name))
        .collect();

    // 1. Fetch classroom exam assignments targeting this user (empty target_student_ids = whole class)
    let raw_assignments = db
        .collection::<ClassAssignment>("class_assignments")
        .find(doc! {
            "class_id": { "$in": &class_ids },
            "exam_id": { "$ne": null },
        })
        .await?
        .try_collect::<Vec<ClassAssignment>>()
        .await
        .unwrap_or_default();

    // Map (exam_id, class_id) -> earliest due_at from assignments
    let mut assignment_due_map: HashMap<(String, String), Option<String>> = HashMap::new();
    let mut assigned_exam_ids_from_asg: Vec<String> = Vec::new();
    for asg in raw_assignments {
        if !asg.target_student_ids.is_empty() && !asg.target_student_ids.iter().any(|s| s == uid) {
            continue;
        }
        if let Some(eid) = asg.exam_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let key = (eid.to_string(), asg.class_id.clone());
            assignment_due_map
                .entry(key)
                .and_modify(|existing_due| {
                    if existing_due.is_none() {
                        *existing_due = asg.due_at.clone();
                    }
                })
                .or_insert_with(|| asg.due_at.clone());
            if !assigned_exam_ids_from_asg.iter().any(|x| x == eid) {
                assigned_exam_ids_from_asg.push(eid.to_string());
            }
        }
    }

    // 2. Fetch all active non-deleted exams linked either directly (`class_id`/`class_ids`) or via `class_assignments`
    let mut or_conds = vec![
        doc! { "class_id": { "$in": &class_ids } },
        doc! { "class_ids": { "$in": &class_ids } },
    ];
    if !assigned_exam_ids_from_asg.is_empty() {
        or_conds.push(doc! { "id": { "$in": &assigned_exam_ids_from_asg } });
    }

    let exam_pipe = vec![
        doc! {
            "$match": {
                "deleted_at": null,
                "is_published": true,
                "visibility": { "$ne": "PRIVATE" },
                "$or": or_conds,
            }
        },
        doc! {
            "$addFields": {
                "question_count": { "$size": { "$ifNull": ["$questions", []] } }
            }
        },
        doc! { "$project": { "questions": 0, "access_password_hash": 0 } },
    ];
    let exam_docs = db
        .collection::<Document>("exams")
        .aggregate(exam_pipe)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    if exam_docs.is_empty() {
        let empty: PageResponse<AssignedExamItem> = PageResponse::new(vec![], page, limit, 0);
        return Ok(json_response_with_etag(
            &headers,
            &empty,
            CachePolicy::PRIVATE_REVALIDATE,
            None,
        ));
    }

    let all_exam_ids: Vec<String> = exam_docs
        .iter()
        .map(|d| doc_str(d, "id"))
        .filter(|s| !s.is_empty())
        .collect();

    // 3. Batch-aggregate user's own submissions for these exams (1 query -> ZERO N+1!)
    let mut best_score_map: HashMap<String, f64> = HashMap::new();
    let sub_pipe = vec![
        doc! {
            "$match": {
                "student_id": uid,
                "exam_id": { "$in": &all_exam_ids },
            }
        },
        doc! {
            "$group": {
                "_id": "$exam_id",
                "best_score": { "$max": "$score" },
            }
        },
    ];
    if let Ok(cur) = db.collection::<Document>("submissions").aggregate(sub_pipe).await {
        if let Ok(rows) = cur.try_collect::<Vec<Document>>().await {
            for r in rows {
                if let Ok(eid) = r.get_str("_id") {
                    best_score_map.insert(eid.to_string(), round2(doc_f64(&r, "best_score")));
                }
            }
        }
    }

    // 4. Build deduplicated (exam_id, class_id) entries
    let my_class_set: HashSet<&str> = class_ids.iter().map(String::as_str).collect();
    let mut rows: Vec<(AssignedExamItem, String)> = Vec::new();
    let mut seen_pairs: HashSet<(String, String)> = HashSet::new();

    for d in &exam_docs {
        let eid = doc_str(d, "id");
        let share_code = doc_str(d, "share_code");
        let title = doc_str(d, "title");
        let subject = doc_str(d, "subject");
        let grade = {
            let g = doc_str(d, "grade");
            if g.is_empty() {
                doc_str(d, "grade_level")
            } else {
                g
            }
        };
        let duration_minutes = doc_u64(d, "duration_minutes") as u32;
        let question_count = doc_u64(d, "question_count") as usize;
        let created_at = doc_str(d, "created_at");
        let available_to = d.get_str("available_to").ok().map(str::to_string);
        let best_score = best_score_map.get(&eid).copied();
        let attempted = best_score.is_some();

        // Collect all user's classes linked to this exam (via class_assignments OR exam.class_id/class_ids)
        let mut linked_classes: Vec<(String, Option<String>)> = Vec::new();
        for ((aeid, acid), due) in &assignment_due_map {
            if aeid == &eid && my_class_set.contains(acid.as_str()) {
                linked_classes.push((acid.clone(), due.clone().or_else(|| available_to.clone())));
            }
        }
        for cid in doc_merged_class_ids(d) {
            if my_class_set.contains(cid.as_str())
                && !linked_classes.iter().any(|(c, _)| c == &cid)
            {
                linked_classes.push((cid, available_to.clone()));
            }
        }

        for (cid, due_at) in linked_classes {
            if !seen_pairs.insert((eid.clone(), cid.clone())) {
                continue;
            }
            let cname = class_name_map.get(&cid).cloned().unwrap_or_default();
            rows.push((
                AssignedExamItem {
                    exam_id: eid.clone(),
                    code: share_code.clone(),
                    share_code: share_code.clone(),
                    title: title.clone(),
                    subject: subject.clone(),
                    grade: grade.clone(),
                    duration_minutes,
                    question_count,
                    class_id: cid,
                    class_name: cname,
                    due_at,
                    attempted,
                    best_score,
                },
                created_at.clone(),
            ));
        }
    }

    // Sort: items with upcoming due_at first (soonest first), then newest created_at
    rows.sort_by(|(a, a_created), (b, b_created)| {
        let a_due = parse_iso_ms(a.due_at.as_deref());
        let b_due = parse_iso_ms(b.due_at.as_deref());
        match (a_due, b_due) {
            (Some(ad), Some(bd)) => ad.cmp(&bd),
            (Some(_), None) => std::cmp::Ordering::Less,
            (None, Some(_)) => std::cmp::Ordering::Greater,
            (None, None) => b_created.cmp(a_created),
        }
    });

    let total = rows.len() as u64;
    let start = ((page - 1) * limit) as usize;
    let items: Vec<AssignedExamItem> = rows
        .into_iter()
        .skip(start)
        .take(limit as usize)
        .map(|(item, _)| item)
        .collect();

    let resp = PageResponse::new(items, page, limit, total);
    Ok(json_response_with_etag(
        &headers,
        &resp,
        CachePolicy::PRIVATE_REVALIDATE,
        None,
    ))
}

// =========================================================================
// 6. SMART WRONG-ANSWER SYNC & SPACED REPETITION SESSION
// =========================================================================

#[derive(Deserialize, Default)]
pub struct SyncSubmissionMistakesRequest {
    #[serde(default)]
    pub question_indices: Option<Vec<usize>>,
}

fn synthesize_question_snapshot(
    d: &SubmissionDetail,
    exam_q: Option<&Question>,
) -> QuestionSnapshot {
    let options = if !d.options.is_empty() {
        d.options.clone()
    } else {
        exam_q.map(|q| q.options.clone()).unwrap_or_default()
    };
    let content = if !d.content.trim().is_empty() {
        d.content.clone()
    } else {
        exam_q.map(|q| q.content.clone()).unwrap_or_default()
    };
    let explanation = if !d.explanation.trim().is_empty() {
        d.explanation.clone()
    } else {
        exam_q.map(|q| q.explanation.clone()).unwrap_or_default()
    };
    let tf_items = if !d.true_false_items.is_empty() {
        d.true_false_items.clone()
    } else {
        exam_q
            .map(|q| q.true_false_items.clone())
            .unwrap_or_default()
    };
    let accepted = if !d.accepted_answers.is_empty() {
        d.accepted_answers.clone()
    } else {
        exam_q
            .map(|q| q.accepted_answers.clone())
            .unwrap_or_default()
    };
    let opt_len = options.len();
    let tf_len = tf_items.len();

    QuestionSnapshot {
        id: d.question_id.clone(),
        section: d.section,
        question_type: d.question_type,
        content,
        options,
        option_order: (0..opt_len).collect(),
        correct_index: d.correct_index,
        pinned_option_indices: exam_q
            .map(|q| q.pinned_option_indices.clone())
            .unwrap_or_default(),
        true_false_items: tf_items,
        sub_item_order: (0..tf_len).collect(),
        accepted_answers: accepted,
        numeric_tolerance: exam_q.and_then(|q| q.numeric_tolerance),
        unit: exam_q.and_then(|q| q.unit.clone()),
        sample_answer: d
            .sample_answer
            .clone()
            .or_else(|| exam_q.and_then(|q| q.sample_answer.clone())),
        rubric_criteria: exam_q
            .map(|q| q.rubric_criteria.clone())
            .unwrap_or_default(),
        rounding_step_centi: exam_q.and_then(|q| q.rounding_step_centi),
        allow_essay_images: exam_q.map(|q| q.allow_essay_images).unwrap_or(true),
        points_centi: d.max_points_centi.max(0),
        scoring_rule: exam_q
            .and_then(|q| q.scoring_rule.clone())
            .unwrap_or_else(ScoringRule::default),
        explanation,
        hint: exam_q.map(|q| q.hint.clone()).unwrap_or_default(),
        topic_tag: if !d.topic_tag.trim().is_empty() {
            d.topic_tag.clone()
        } else {
            exam_q.map(|q| q.topic_tag.clone()).unwrap_or_default()
        },
        chapter: exam_q.map(|q| q.chapter.clone()).unwrap_or_default(),
        cognitive_level: d.cognitive_level,
        difficulty: exam_q
            .map(|q| q.difficulty.clone())
            .unwrap_or_else(|| "medium".to_string()),
        image_url: d
            .image_url
            .clone()
            .or_else(|| exam_q.and_then(|q| q.image_url.clone())),
        media_urls: exam_q
            .map(|q| q.media_urls.clone())
            .unwrap_or_default(),
        passage_id: exam_q.and_then(|q| q.passage_id.clone()),
        mermaid_diagram: d
            .mermaid_diagram
            .clone()
            .or_else(|| exam_q.and_then(|q| q.mermaid_diagram.clone())),
        interactive_graph: d
            .interactive_graph
            .clone()
            .or_else(|| exam_q.and_then(|q| q.interactive_graph.clone())),
        media_blocks: if !d.media_blocks.is_empty() {
            d.media_blocks.clone()
        } else {
            exam_q.map(|q| q.media_blocks.clone()).unwrap_or_default()
        },
        explanation_media_blocks: if !d.explanation_media_blocks.is_empty() {
            d.explanation_media_blocks.clone()
        } else {
            exam_q
                .map(|q| q.explanation_media_blocks.clone())
                .unwrap_or_default()
        },
    }
}

/// `POST /api/submissions/{id}/sync-mistakes` — Submission student owner ONLY.
/// Idempotently syncs wrong questions (or selected `question_indices`) into `mistake_notebook`
/// AND creates/ensures an immediately reviewable `sm2_reviews` entry (`next_review_at_ms = now`).
pub async fn sync_submission_mistakes(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(submission_id): Path<String>,
    req: Request,
) -> AppResult<Json<serde_json::Value>> {
    let body_bytes = to_bytes(req.into_body(), 64 * 1024)
        .await
        .map_err(|_| AppError::bad_request("Không thể đọc nội dung yêu cầu."))?;
    let payload: SyncSubmissionMistakesRequest = if body_bytes.is_empty() {
        SyncSubmissionMistakesRequest::default()
    } else {
        serde_json::from_slice(&body_bytes).unwrap_or_default()
    };

    let db = state.db.get().await?;
    let sub = db
        .collection::<Submission>("submissions")
        .find_one(doc! { "id": submission_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;

    // Strict RBAC: ONLY the student who owns this submission can sync into their Mistake Notebook!
    if sub.student_id.as_deref() != Some(auth.user.id.as_str()) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Chỉ chủ nhân bài nộp mới có quyền đồng bộ câu sai vào Sổ tay của mình.",
        ));
    }

    let exam_opt = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &sub.exam_id })
        .await?;
    let snap_opt = if let Some(ref sid) = sub.snapshot_id.as_ref().or(sub.attempt_id.as_ref()) {
        db.collection::<AttemptSnapshot>("attempt_snapshots")
            .find_one(doc! { "attempt_id": sid })
            .await
            .ok()
            .flatten()
    } else {
        None
    };

    // Security: respect exam review policy so students cannot leak hidden answers before deadline!
    let is_exam_owner_or_admin = auth.user.role == Role::Admin
        || exam_opt
            .as_ref()
            .is_some_and(|e| can_manage_exam(e, &auth.user));
    let now_ms = chrono::Utc::now().timestamp_millis();
    if !is_exam_owner_or_admin {
        let (policy, avail_to_ms) = if let Some(ref exam) = exam_opt {
            (exam.review_policy, parse_iso_ms(exam.available_to.as_deref()))
        } else if let Some(ref snap) = snap_opt {
            (snap.review_policy, snap.available_to_ms)
        } else {
            (ReviewPolicy::ImmediateFull, None)
        };
        if evaluate_review_access(policy, avail_to_ms, now_ms) != ReviewAccessLevel::Full {
            return Err(AppError::forbidden(
                "REVIEW_RESTRICTED",
                "Đề thi hiện chưa mở đáp án chi tiết nên chưa thể lưu câu sai vào Sổ tay.",
            ));
        }
    }

    let target_indices: Vec<usize> = match payload.question_indices {
        Some(ref idxs) if !idxs.is_empty() => {
            let mut seen = HashSet::new();
            idxs.iter()
                .copied()
                .filter(|&i| i < sub.question_results.len() && seen.insert(i))
                .collect()
        }
        _ => sub
            .question_results
            .iter()
            .enumerate()
            .filter(|(_, d)| !d.is_correct)
            .map(|(i, _)| i)
            .collect(),
    };

    let mistake_col = db.collection::<MistakeNotebookEntry>("mistake_notebook");
    let sm2_col = db.collection::<Sm2ReviewItem>("sm2_reviews");
    let now_str = now_iso();

    let mut added_count = 0usize;
    let mut existing_count = 0usize;

    for idx in target_indices {
        let detail = &sub.question_results[idx];
        let qid = if !detail.question_id.trim().is_empty() {
            detail.question_id.clone()
        } else {
            format!("{}#q{}", sub.exam_id, idx)
        };

        let existing = mistake_col
            .find_one(doc! { "user_id": &auth.user.id, "question_id": &qid })
            .await
            .ok()
            .flatten();

        let entry_id: String;
        let topic_label: String;

        if let Some(ex) = existing {
            existing_count += 1;
            entry_id = ex.id.clone();
            topic_label = if !ex.subject.trim().is_empty() {
                ex.subject.clone()
            } else if !ex.topic_tag.trim().is_empty() {
                ex.topic_tag.clone()
            } else {
                "Sổ tay câu sai".to_string()
            };
            // Ensure explicitly synced item is immediately reviewable in spaced repetition
            let due_ms = ex.next_review_at_ms.min(now_ms);
            let _ = mistake_col
                .update_one(
                    doc! { "id": &ex.id, "user_id": &auth.user.id },
                    doc! {
                        "$set": {
                            "mastered": false,
                            "next_review_at_ms": due_ms,
                            "updated_at": &now_str,
                        }
                    },
                )
                .await;
        } else {
            let q_snap = snap_opt
                .as_ref()
                .and_then(|s| s.questions.iter().find(|q| q.id == qid))
                .cloned()
                .unwrap_or_else(|| {
                    let exam_q = exam_opt
                        .as_ref()
                        .and_then(|e| e.questions.iter().find(|q| q.id == qid));
                    let mut d_copy = detail.clone();
                    d_copy.question_id = qid.clone();
                    synthesize_question_snapshot(&d_copy, exam_q)
                });
            let mut d_copy = detail.clone();
            d_copy.question_id = qid.clone();
            let mut entry = build_mistake_entry(
                &auth.user.id,
                &sub,
                &d_copy,
                &q_snap,
                None,
                now_ms,
                &now_str,
            );
            // Make immediately due so student can launch Spaced Repetition session right away!
            entry.next_review_at_ms = now_ms;
            entry_id = entry.id.clone();
            topic_label = if !entry.subject.trim().is_empty() {
                entry.subject.clone()
            } else if !entry.topic_tag.trim().is_empty() {
                entry.topic_tag.clone()
            } else {
                "Sổ tay câu sai".to_string()
            };
            mistake_col
                .replace_one(
                    doc! { "user_id": &auth.user.id, "question_id": &qid },
                    &entry,
                )
                .upsert(true)
                .await?;
            added_count += 1;
        }

        // Idempotently ensure an initial `sm2_reviews` document exists (`next_review_at_ms = now_ms`)
        let concept_key = format!("mistake:{entry_id}");
        let _ = sm2_col
            .update_one(
                doc! { "user_id": &auth.user.id, "concept": &concept_key },
                doc! {
                    "$setOnInsert": {
                        "id": Uuid::new_v4().to_string(),
                        "user_id": &auth.user.id,
                        "topic": &topic_label,
                        "concept": &concept_key,
                        "source_path_id": Bson::Null,
                        "ease_factor": 2.5_f64,
                        "interval_days": 1_i64,
                        "repetitions": 0_i64,
                        "next_review_at_ms": now_ms,
                        "last_quality": Bson::Null,
                        "updated_at": &now_str,
                    }
                },
            )
            .upsert(true)
            .await;
    }

    let due_now_count = mistake_col
        .count_documents(doc! {
            "user_id": &auth.user.id,
            "mastered": false,
            "next_review_at_ms": { "$lte": now_ms },
        })
        .await
        .unwrap_or(0);

    Ok(Json(json!({
        "ok": true,
        "added_count": added_count,
        "existing_count": existing_count,
        "due_now_count": due_now_count,
    })))
}

#[derive(Deserialize, Default)]
pub struct SpacedSessionQuery {
    #[serde(default)]
    pub limit: Option<u64>,
    #[serde(default)]
    pub subject: Option<String>,
}

/// `GET /api/mistakes/spaced-session?limit=15&subject=` — Prioritized wrong-answer cards
/// ordered by due status (`next_review_at_ms <= now` first), then lowest `sm2_ease_factor` / most recent.
pub async fn get_mistakes_spaced_session(
    State(state): State<AppState>,
    auth: AuthUser,
    headers: HeaderMap,
    Query(q): Query<SpacedSessionQuery>,
) -> AppResult<Response> {
    let limit = q.limit.unwrap_or(15).clamp(1, 50) as usize;
    let db = state.db.get().await?;
    let col = db.collection::<Document>("mistake_notebook");
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut base_filter = doc! { "user_id": &auth.user.id };
    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        base_filter.insert(
            "subject",
            doc! { "$regex": regex::escape(sub), "$options": "i" },
        );
    }

    let total_mistakes = col.count_documents(base_filter.clone()).await.unwrap_or(0);

    let mut due_filter = base_filter.clone();
    due_filter.insert("mastered", false);
    due_filter.insert("next_review_at_ms", doc! { "$lte": now_ms });
    let due_count = col.count_documents(due_filter.clone()).await.unwrap_or(0);

    // 1. Fetch due non-mastered cards first (lowest ease factor, then earliest due date, then highest wrong_count)
    let due_raw = col
        .find(due_filter)
        .sort(doc! { "sm2_ease_factor": 1, "next_review_at_ms": 1, "wrong_count": -1 })
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    let mut cards: Vec<MistakeNotebookEntry> = Vec::with_capacity(limit);
    let mut seen_ids: HashSet<String> = HashSet::new();
    for raw in due_raw {
        if let Ok(entry) = mongodb::bson::from_document::<MistakeNotebookEntry>(raw) {
            if seen_ids.insert(entry.id.clone()) {
                cards.push(hydrate_mistake_entry(entry));
            }
        }
    }

    // 2. If fewer than `limit` cards are due right now, fill remaining slots with upcoming non-mastered cards
    if cards.len() < limit {
        let remaining = (limit - cards.len()) as i64;
        let mut upcoming_filter = base_filter;
        upcoming_filter.insert("mastered", false);
        upcoming_filter.insert("next_review_at_ms", doc! { "$gt": now_ms });
        if let Ok(cur) = col
            .find(upcoming_filter)
            .sort(doc! { "sm2_ease_factor": 1, "updated_at": -1, "next_review_at_ms": 1 })
            .limit(remaining)
            .await
        {
            if let Ok(up_raw) = cur.try_collect::<Vec<Document>>().await {
                for raw in up_raw {
                    if let Ok(entry) = mongodb::bson::from_document::<MistakeNotebookEntry>(raw) {
                        if seen_ids.insert(entry.id.clone()) {
                            cards.push(hydrate_mistake_entry(entry));
                        }
                    }
                }
            }
        }
    }

    let items: Vec<serde_json::Value> = cards
        .into_iter()
        .map(|entry| {
            let is_due = entry.next_review_at_ms <= now_ms;
            let question_content = entry.question_snapshot.content.clone();
            let options = if !entry.options_snapshot.is_empty() {
                entry.options_snapshot.clone()
            } else {
                entry.question_snapshot.options.clone()
            };
            let user_last_answer = if !entry.user_wrong_answer_display.trim().is_empty() {
                entry.user_wrong_answer_display.clone()
            } else {
                entry.last_user_answer_summary.clone()
            };
            let next_review_at = chrono::DateTime::from_timestamp_millis(entry.next_review_at_ms)
                .map(|dt| dt.to_rfc3339());
            let mut val = serde_json::to_value(&entry).unwrap_or_else(|_| json!({}));
            if let Some(m) = val.as_object_mut() {
                m.insert("mistake_id".to_string(), json!(entry.id));
                m.insert("question_content".to_string(), json!(question_content));
                m.insert("options".to_string(), json!(options));
                m.insert(
                    "correct_answer".to_string(),
                    json!(entry.correct_answer_display),
                );
                m.insert("explanation".to_string(), json!(entry.explanation_snapshot));
                m.insert("user_last_answer".to_string(), json!(user_last_answer));
                m.insert("ease_factor".to_string(), json!(entry.sm2_ease_factor));
                m.insert("interval_days".to_string(), json!(entry.sm2_interval_days));
                m.insert("repetitions".to_string(), json!(entry.sm2_repetitions));
                m.insert("next_review_at".to_string(), json!(next_review_at));
                m.insert("is_due".to_string(), json!(is_due));
            }
            val
        })
        .collect();

    let total_pages = compute_total_pages(total_mistakes, limit as u64);
    let payload = json!({
        "items": items,
        "due_count": due_count,
        "total_mistakes": total_mistakes,
        "totalPages": total_pages,
    });
    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PRIVATE_REVALIDATE,
        None,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analytics::compute_most_missed_questions;
    use crate::models::{
        compute_sm2_next, AntiCheatConfig, CognitiveLevel, ExamMode, ExamSection, LeaderboardMode,
        RubricCriterion, TrueFalseSubItem,
    };
    use crate::routes::exams::{evaluate_exam_delete_action, ExamDeleteAction};

    fn sample_exam_with_all_secrets() -> Exam {
        let now = now_iso();
        let q1 = Question {
            id: "q1".into(),
            content: "Đạo hàm của x^2 là gì?".into(),
            options: vec!["x".into(), "2x".into(), "x^2".into(), "2".into()],
            correct_index: 1,
            explanation: "SECRET_EXPLANATION_Q1".into(),
            topic_tag: "Dao ham".into(),
            difficulty: "easy".into(),
            image_url: None,
            media_urls: vec![],
            passage_id: None,
            question_type: QuestionType::McqSingle,
            section: ExamSection::PartI,
            points_centi: Some(25),
            scoring_rule: None,
            pinned_option_indices: vec![],
            true_false_items: vec![],
            accepted_answers: vec![],
            numeric_tolerance: None,
            unit: None,
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level: CognitiveLevel::Remember,
            chapter: "Chương 1".into(),
            tags: vec![],
            hint: "SECRET_HINT_Q1".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let q2 = Question {
            id: "q2".into(),
            content: "Xét các mệnh đề sau:".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_EXPLANATION_Q2".into(),
            topic_tag: "Ham so".into(),
            difficulty: "medium".into(),
            image_url: None,
            media_urls: vec![],
            passage_id: None,
            question_type: QuestionType::TrueFalseGroup,
            section: ExamSection::PartIi,
            points_centi: Some(100),
            scoring_rule: None,
            pinned_option_indices: vec![],
            true_false_items: vec![
                TrueFalseSubItem {
                    id: "a".into(),
                    content: "Mệnh đề A".into(),
                    is_true: true,
                },
                TrueFalseSubItem {
                    id: "b".into(),
                    content: "Mệnh đề B".into(),
                    is_true: false,
                },
            ],
            accepted_answers: vec![],
            numeric_tolerance: None,
            unit: None,
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level: CognitiveLevel::Understand,
            chapter: "Chương 1".into(),
            tags: vec![],
            hint: "SECRET_HINT_Q2".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let q3 = Question {
            id: "q3".into(),
            content: "Tính tích phân từ 0 đến 1 của 2x dx:".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_EXPLANATION_Q3".into(),
            topic_tag: "Tich phan".into(),
            difficulty: "hard".into(),
            image_url: None,
            media_urls: vec![],
            passage_id: None,
            question_type: QuestionType::ShortAnswer,
            section: ExamSection::PartIii,
            points_centi: Some(50),
            scoring_rule: None,
            pinned_option_indices: vec![],
            true_false_items: vec![],
            accepted_answers: vec!["1".into(), "1.0".into()],
            numeric_tolerance: Some(0.01),
            unit: None,
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level: CognitiveLevel::Apply,
            chapter: "Chương 2".into(),
            tags: vec![],
            hint: "SECRET_HINT_Q3".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let q4 = Question {
            id: "q4".into(),
            content: "Chứng minh bất đẳng thức Cauchy.".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_EXPLANATION_Q4".into(),
            topic_tag: "BDT".into(),
            difficulty: "hard".into(),
            image_url: None,
            media_urls: vec![],
            passage_id: None,
            question_type: QuestionType::Essay,
            section: ExamSection::PartIv,
            points_centi: Some(200),
            scoring_rule: None,
            pinned_option_indices: vec![],
            true_false_items: vec![],
            accepted_answers: vec![],
            numeric_tolerance: None,
            unit: None,
            sample_answer: Some("SECRET_SAMPLE_ANSWER_Q4".into()),
            rubric_criteria: vec![RubricCriterion {
                id: "r1".into(),
                description: "SECRET_RUBRIC_Q4".into(),
                max_score_centi: 200,
            }],
            rounding_step_centi: None,
            allow_essay_images: true,
            cognitive_level: CognitiveLevel::HighApply,
            chapter: "Chương 3".into(),
            tags: vec![],
            hint: "SECRET_HINT_Q4".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };

        Exam {
            id: "ex-studio-1".into(),
            title: "Đề ôn tập Toán 12".into(),
            description: "Đề chuẩn cấu trúc".into(),
            subject: "Toán".into(),
            grade: "12".into(),
            education_level: "THPT".into(),
            grade_level: "12".into(),
            creator_id: "teacher-1".into(),
            creator_name: "Cô Lan".into(),
            class_id: None,
            class_ids: vec![],
            chapter: "Chương 1".into(),
            difficulty: "medium".into(),
            rating_sum: 14,
            rating_count: 3,
            rating_avg: 4.67,
            bookmark_count: 5,
            deleted_at: None,
            deleted_by: None,
            share_code: "TOAN12VIP".into(),
            share_code_normalized: Some("toan12vip".into()),
            custom_slug: None,
            allow_clone: true,
            duration_minutes: 45,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 0,
            is_published: true,
            questions: vec![q1, q2, q3, q4],
            passages: vec![],
            organization: String::new(),
            school_year: String::new(),
            original_code: String::new(),
            section_scores: Default::default(),
            schema_version: 2,
            visibility: Visibility::PublicCommunity,
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            leaderboard_mode: LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: Some("$argon2id$SECRET_HASH".into()),
            available_from: None,
            available_to: None,
            anti_cheat_config: AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: ScoringRule::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            bounty_pool: None,
            created_at: now.clone(),
            updated_at: now,
        }
    }

    #[test]
    fn visibility_aliases_and_legacy_exam_deserialization_are_backward_compatible() {
        // Canonical & Phase 4 aliases parse identically
        assert_eq!(Visibility::parse_str("PUBLIC"), Some(Visibility::PublicCommunity));
        assert_eq!(Visibility::parse_str("PUBLIC_COMMUNITY"), Some(Visibility::PublicCommunity));
        assert_eq!(Visibility::parse_str("unlisted"), Some(Visibility::LinkOnly));
        assert_eq!(Visibility::parse_str("LINK_ONLY"), Some(Visibility::LinkOnly));
        assert_eq!(Visibility::parse_str("PRIVATE"), Some(Visibility::Private));
        assert_eq!(Visibility::parse_str("CLASSROOM"), Some(Visibility::ClassAssigned));
        assert_eq!(Visibility::parse_str("CLASS_ASSIGNED"), Some(Visibility::ClassAssigned));
        assert_eq!(Visibility::parse_str("INVALID"), None);

        // Serde deserialization accepts aliases while ALWAYS serializing canonical DB strings
        let v_pub: Visibility = serde_json::from_str("\"PUBLIC\"").unwrap();
        assert_eq!(v_pub, Visibility::PublicCommunity);
        assert_eq!(serde_json::to_string(&v_pub).unwrap(), "\"PUBLIC_COMMUNITY\"");

        let v_unlisted: Visibility = serde_json::from_str("\"UNLISTED\"").unwrap();
        assert_eq!(v_unlisted, Visibility::LinkOnly);
        assert_eq!(serde_json::to_string(&v_unlisted).unwrap(), "\"LINK_ONLY\"");

        let v_cls: Visibility = serde_json::from_str("\"CLASSROOM\"").unwrap();
        assert_eq!(v_cls, Visibility::ClassAssigned);
        assert_eq!(serde_json::to_string(&v_cls).unwrap(), "\"CLASS_ASSIGNED\"");

        // Legacy Exam JSON missing ALL Phase 4 fields deserializes with safe defaults
        let legacy_json = json!({
            "id": "legacy-1",
            "title": "Đề cũ",
            "creator_id": "u1",
            "share_code": "OLD123",
            "created_at": "2025-01-01T00:00:00Z",
            "updated_at": "2025-01-01T00:00:00Z"
        });
        let legacy_exam: Exam = serde_json::from_value(legacy_json).unwrap();
        assert_eq!(legacy_exam.deleted_at, None);
        assert_eq!(legacy_exam.deleted_by, None);
        assert!(legacy_exam.class_ids.is_empty());
        assert_eq!(legacy_exam.chapter, "");
        assert_eq!(legacy_exam.difficulty, "");
        assert_eq!(legacy_exam.rating_sum, 0);
        assert_eq!(legacy_exam.rating_count, 0);
        assert_eq!(legacy_exam.rating_avg, 0.0);
        assert_eq!(legacy_exam.bookmark_count, 0);
    }

    #[test]
    fn safe_exam_preview_strips_all_answers_explanations_and_secrets() {
        let mut exam = sample_exam_with_all_secrets();
        exam.organization = "Sở GD&ĐT TP.HCM".into();
        exam.school_year = "2025-2026".into();
        exam.original_code = "204".into();
        exam.passages = vec![ReadingPassage {
            id: "p-1".into(),
            title: "Đoạn đọc hiểu 1".into(),
            content: "Nội dung đoạn văn mẫu".into(),
            media_urls: vec![],
            question_indices: vec![0, 1],
        }];
        let preview = build_safe_exam_preview(&exam, 42, true, Some(5), false);
        assert_eq!(preview.organization, "Sở GD&ĐT TP.HCM");
        assert_eq!(preview.school_year, "2025-2026");
        assert_eq!(preview.original_code, "204");
        assert_eq!(preview.passages.len(), 1);

        assert_eq!(preview.question_count, 4);
        assert_eq!(
            preview.part_counts,
            ExamPartCounts {
                mcq: 1,
                true_false: 1,
                short_answer: 1,
                essay: 1,
            }
        );
        // Caps at first 3 sample questions
        assert_eq!(preview.sample_questions.len(), 3);
        assert_eq!(preview.sample_questions[0].index, 0);
        assert_eq!(preview.sample_questions[0].options.as_ref().unwrap().len(), 4);
        assert_eq!(preview.sample_questions[1].statements.as_ref().unwrap().len(), 2);

        let serialized = serde_json::to_string(&preview).unwrap();
        for forbidden in [
            "correct_index",
            "correct_answer",
            "correct_answers",
            "answer_key",
            "accepted_answers",
            "numeric_tolerance",
            "explanation",
            "solution",
            "sample_answer",
            "rubric_criteria",
            "is_true",
            "is_correct",
            "access_password_hash",
            "SECRET_EXPLANATION",
            "SECRET_HINT",
            "SECRET_SAMPLE_ANSWER",
            "SECRET_RUBRIC",
            "SECRET_HASH",
        ] {
            assert!(
                !serialized.contains(forbidden),
                "Safe preview leaked forbidden field/value: {forbidden}\nJSON: {serialized}"
            );
        }

        // Password-protected exam with `hide_samples == true` hides stems & passages completely
        let locked_preview = build_safe_exam_preview(&exam, 42, false, None, true);
        assert!(locked_preview.has_password);
        assert!(locked_preview.sample_questions.is_empty());
        assert!(locked_preview.passages.is_empty());
        assert_eq!(locked_preview.part_counts.mcq, 1);
    }

    #[test]
    fn soft_delete_and_permanent_delete_state_guard() {
        // Active exam + permanent=false -> SoftDelete
        assert_eq!(
            evaluate_exam_delete_action(false, false).unwrap(),
            ExamDeleteAction::SoftDelete
        );
        // Active exam + permanent=true -> BLOCKED with 409 MUST_SOFT_DELETE_FIRST!
        let err = evaluate_exam_delete_action(false, true).unwrap_err();
        assert_eq!(err.code_str(), "MUST_SOFT_DELETE_FIRST");
        // Already soft-deleted exam + permanent=false -> idempotent AlreadySoftDeleted
        assert_eq!(
            evaluate_exam_delete_action(true, false).unwrap(),
            ExamDeleteAction::AlreadySoftDeleted
        );
        // Already soft-deleted exam + permanent=true -> HardDelete allowed
        assert_eq!(
            evaluate_exam_delete_action(true, true).unwrap(),
            ExamDeleteAction::HardDelete
        );
    }

    #[test]
    fn most_missed_questions_ranking_rating_avg_and_sm2_math() {
        let exam = sample_exam_with_all_secrets();
        let mk_detail = |qid: &str, is_correct: bool| SubmissionDetail {
            question_id: qid.to_string(),
            selected_index: Some(0),
            correct_index: 1,
            is_correct,
            explanation: String::new(),
            content: String::new(),
            options: vec![],
            question_type: QuestionType::McqSingle,
            section: ExamSection::PartI,
            cognitive_level: CognitiveLevel::Remember,
            topic_tag: String::new(),
            awarded_points_centi: if is_correct { 25 } else { 0 },
            max_points_centi: 25,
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
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let mk_sub = |id: &str, results: Vec<SubmissionDetail>| Submission {
            id: id.to_string(),
            exam_id: exam.id.clone(),
            attempt_id: None,
            exam_title: exam.title.clone(),
            subject: exam.subject.clone(),
            share_code: exam.share_code.clone(),
            student_id: Some("s1".into()),
            guest_session_id: None,
            student_name: "HS".into(),
            class_name: "12A1".into(),
            answers: vec![],
            question_timings: vec![],
            score: 5.0,
            correct_count: 1,
            total_questions: 4,
            time_spent_seconds: 100,
            tab_switch_count: 0,
            is_late: false,
            client_id: None,
            submitted_at: now_iso(),
            schema_version: 2,
            total_score_centi: Some(500),
            max_score_centi: Some(1000),
            duration_ms: 100_000,
            submitted_at_ms: 1000,
            status: crate::models::GradingStatus::default(),
            graded_by: crate::models::GradedBy::default(),
            exam_mode: ExamMode::Exam,
            sub_exam_code: None,
            snapshot_id: None,
            question_ids: vec![],
            total_score_snapshot: Some(10.0),
            section_scores: vec![],
            question_results: results,
            cheat_logs: vec![],
        };

        // q1: 1/3 wrong (33.33%), q2: 3/3 wrong (100%), q3: 2/3 wrong (66.67%), q4: 0/3 wrong (excluded)
        let subs = vec![
            mk_sub("s1", vec![mk_detail("q1", true), mk_detail("q2", false), mk_detail("q3", false), mk_detail("q4", true)]),
            mk_sub("s2", vec![mk_detail("q1", false), mk_detail("q2", false), mk_detail("q3", false), mk_detail("q4", true)]),
            mk_sub("s3", vec![mk_detail("q1", true), mk_detail("q2", false), mk_detail("q3", true), mk_detail("q4", true)]),
        ];
        let ranked = compute_most_missed_questions(&exam.questions, &subs);
        assert_eq!(ranked.len(), 3);
        assert_eq!(ranked[0].question_id, "q2");
        assert_eq!(ranked[0].question_index, 1);
        assert_eq!(ranked[0].wrong_count, 3);
        assert_eq!(ranked[0].total_attempts, 3);
        assert!((ranked[0].wrong_rate_pct - 100.0).abs() < 0.01);

        assert_eq!(ranked[1].question_id, "q3");
        assert_eq!(ranked[1].wrong_count, 2);
        assert!((ranked[1].wrong_rate_pct - 66.67).abs() < 0.01);

        assert_eq!(ranked[2].question_id, "q1");
        assert_eq!(ranked[2].wrong_count, 1);
        assert!((ranked[2].wrong_rate_pct - 33.33).abs() < 0.01);

        // Rating average rounding & zero-count safety
        assert_eq!(compute_rating_avg(0, 0), 0.0);
        assert!((compute_rating_avg(14, 3) - 4.67).abs() < 0.001);
        assert!((compute_rating_avg(20, 4) - 5.0).abs() < 0.001);

        // SM-2 quality update: Good (4) advances interval 1 -> 6 -> ~15; Again (1) resets reps to 0 & interval to 1
        let (ef1, iv1, r1) = compute_sm2_next(2.5, 0, 0, 4);
        assert_eq!((iv1, r1), (1, 1));
        assert!((ef1 - 2.5).abs() < 0.01);
        let (ef2, iv2, r2) = compute_sm2_next(ef1, iv1, r1, 5);
        assert_eq!((iv2, r2), (6, 2));
        assert!(ef2 > 2.5);
        let (_ef3, iv3, r3) = compute_sm2_next(ef2, iv2, r2, 1);
        assert_eq!((iv3, r3), (1, 0));
    }

    #[test]
    fn grade_and_subject_filter_regex_match_vietnamese_variants() {
        let re = |pat: &str| {
            regex::RegexBuilder::new(pat)
                .case_insensitive(true)
                .build()
                .expect("valid regex")
        };

        // Grade: "Lớp 12" matches "12", "Lớp 12", "lớp 12", NOT "1" or "2"
        let g12 = re(&build_grade_filter_regex("Lớp 12"));
        assert!(g12.is_match("12"));
        assert!(g12.is_match("Lớp 12"));
        assert!(g12.is_match("lớp 12"));
        assert!(!g12.is_match("1"));
        assert!(!g12.is_match("2"));

        // Grade: "Lớp 1" matches "1" and "Lớp 1", NEVER "10"/"11"/"12"
        let g1 = re(&build_grade_filter_regex("Lớp 1"));
        assert!(g1.is_match("1"));
        assert!(g1.is_match("Lớp 1"));
        assert!(!g1.is_match("10"));
        assert!(!g1.is_match("12"));

        // Subject variants: Toán học <-> Toán, Vật lí <-> Vật lý, Địa lí <-> Địa lý, Hóa học <-> Hoá/Hóa
        let toan = re(&build_subject_filter_regex("Toán học"));
        assert!(toan.is_match("Toán"));
        assert!(toan.is_match("Toán học"));
        assert!(!toan.is_match("Vật lý"));

        let vatli = re(&build_subject_filter_regex("Vật lí"));
        assert!(vatli.is_match("Vật lý"));
        assert!(vatli.is_match("Vật lí"));

        let diali = re(&build_subject_filter_regex("Địa lí"));
        assert!(diali.is_match("Địa lý"));
        assert!(diali.is_match("Địa lí"));
        assert!(diali.is_match("Địa"));

        let hoa = re(&build_subject_filter_regex("Hóa học"));
        assert!(hoa.is_match("Hóa"));
        assert!(hoa.is_match("Hoá học"));
        assert!(hoa.is_match("Hóa học"));

        let sinh = re(&build_subject_filter_regex("Sinh học"));
        assert!(sinh.is_match("Sinh"));
        assert!(sinh.is_match("Sinh học"));

        let tin = re(&build_subject_filter_regex("Tin học"));
        assert!(tin.is_match("Tin"));
        assert!(tin.is_match("Tin học"));
    }
}
