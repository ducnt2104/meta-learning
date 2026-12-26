use crate::access::{
    can_manage_exam, check_exam_schedule, check_max_attempts, evaluate_review_access,
    extract_room_token, hash_exam_password, is_duplicate_key_error, parse_iso_ms,
    verify_exam_room_token, ReviewAccessLevel,
};
use crate::analytics::{
    compute_analytics, compute_diagnostic_gap_report, compute_most_missed_questions_top_n,
    DiagnosticGapReport,
};
use crate::auth::{
    extract_guest_token, generate_share_code_8_12, generate_short_code, normalize_custom_code,
    sign_guest_session, verify_guest_session, verify_jwt, AuthUser, GuestSessionClaims,
    OptionalAuthUser, GUEST_SESSION_TTL_SECONDS,
};
use crate::bounty::{
    fund_exam_bounty_escrow, handle_bounty_on_exam_delete, maybe_lazy_settle_exam_bounty,
    process_exam_submission_rewards, SubmitMlcOutcome,
};
use crate::error::{AppError, AppResult};
use crate::extract::{
    build_official_docx_template, build_official_json_template, build_official_markdown_template,
    build_official_xlsx_template, build_print_exam_docx, build_print_exam_html,
    build_variants_combined_docx, build_variants_print_html, build_variants_zip, extract_document,
    parse_exam_text_regex, MAX_UPLOAD_BYTES,
};
use crate::gemini::{
    strip_json_fences, wrap_untrusted_input, ModelTier, SYS_PROMPT_EXAM_GEN, SYS_PROMPT_EXPLAIN,
};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::leaderboard::build_azota_leaderboard_v2;
use crate::matrix::{
    build_attempt_snapshot_for_user, build_attempt_snapshot_seeded, draw_fresh_sub_exam_questions,
    draw_sub_exam_questions_seeded, generate_exam_variants_blake3, parse_group_id,
    sample_questions_by_matrix, validate_sub_exam_config,
};
use crate::models::{
    default_duration, default_max_attempts, default_schema_v1, default_true, now_iso, AnswerEntry,
    AntiCheatConfig,
    AttemptSnapshot, Exam, ExamAttempt, ExamBountyPool, ExamMatrix, ExamMode, ExamSection,
    InteractiveGraphSpec,
    LeaderboardConfig, LeaderboardMode, LiveParticipant, ProctorEvent, PublicQuestion,
    PublicTrueFalseSubItem, Question, QuestionBankItem, QuestionTiming, QuestionType,
    ReadingPassage, ReviewPolicy, Role, ScoringRule, SectionScoreSummary, SubExamConfig,
    SubExamMode, Submission, SubmissionDetail, TrueFalseSubItem, User, Visibility,
};
use crate::pagination::{compute_total_pages, PageResponse};
use crate::scoring::{build_cognitive_and_topic_breakdown, centi_to_points, grade_snapshot};
use crate::state::AppState;
use crate::worker::BgJob;
use axum::body::to_bytes;
use axum::extract::ws::{Message as WsMessage, WebSocket, WebSocketUpgrade};
use axum::extract::{Multipart, Path, Query, Request, State};
use axum::http::{header, StatusCode};
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::{Json, RequestExt};
use futures_util::{SinkExt, StreamExt, TryStreamExt};
use mongodb::bson::{doc, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::convert::Infallible;
use std::time::Duration;
use tokio::sync::mpsc;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamListItem {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    pub creator_id: String,
    #[serde(default)]
    pub creator_name: String,
    #[serde(default)]
    pub class_id: Option<String>,
    #[serde(default)]
    pub class_ids: Vec<String>,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub organization: String,
    #[serde(default)]
    pub school_year: String,
    #[serde(default)]
    pub original_code: String,
    #[serde(default)]
    pub section_scores: std::collections::BTreeMap<String, f64>,
    #[serde(default)]
    pub deleted_at: Option<String>,
    pub share_code: String,
    #[serde(default)]
    pub share_code_normalized: Option<String>,
    #[serde(default)]
    pub custom_slug: Option<String>,
    #[serde(default = "default_true")]
    pub allow_clone: bool,
    #[serde(default = "default_duration")]
    pub duration_minutes: u32,
    #[serde(default = "default_true")]
    pub shuffle_questions: bool,
    #[serde(default = "default_true")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub require_login: bool,
    #[serde(default = "default_true")]
    pub show_result_immediately: bool,
    #[serde(default = "default_true")]
    pub ask_class_name: bool,
    #[serde(default = "default_max_attempts")]
    pub max_attempts: u32,
    #[serde(default = "default_true")]
    pub is_published: bool,
    #[serde(default = "default_schema_v1")]
    pub schema_version: u32,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub exam_mode: ExamMode,
    #[serde(default)]
    pub review_policy: ReviewPolicy,
    #[serde(default)]
    pub leaderboard_mode: LeaderboardMode,
    #[serde(default = "default_true")]
    pub leaderboard_public: bool,
    #[serde(default)]
    pub leaderboard_config: Option<LeaderboardConfig>,
    #[serde(default)]
    pub sub_exam_config: Option<SubExamConfig>,
    #[serde(default)]
    pub available_from: Option<String>,
    #[serde(default)]
    pub available_to: Option<String>,
    #[serde(default)]
    pub anti_cheat_config: AntiCheatConfig,
    #[serde(default)]
    pub shuffle_true_false_items: bool,
    #[serde(default)]
    pub scoring_rule: ScoringRule,
    #[serde(default)]
    pub section_scoring: Option<crate::models::SectionScoringConfig>,
    #[serde(default)]
    pub matrix_id: Option<String>,
    #[serde(default)]
    pub parent_exam_id: Option<String>,
    #[serde(default)]
    pub sub_exam_code: Option<String>,
    #[serde(default)]
    pub dynamic_matrix_enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bounty_pool: Option<ExamBountyPool>,
    #[serde(default)]
    pub has_password: bool,
    #[serde(default)]
    pub question_count: usize,
    #[serde(default)]
    pub submission_count: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub questions: Option<Vec<Question>>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize, Default)]
pub struct ListExamsQuery {
    pub cursor: Option<String>,
    pub limit: Option<u64>,
    pub search: Option<String>,
    pub include_questions: Option<bool>,
    pub paginated: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct MySubmissionsQuery {
    pub summary: Option<bool>,
    pub page: Option<u64>,
    pub limit: Option<i64>,
}

pub fn encode_exam_cursor(created_at: &str, id: &str) -> String {
    format!("{created_at}|{id}")
}

pub fn decode_exam_cursor(raw: &str) -> Option<(String, String)> {
    let trimmed = raw.trim();
    let (ts, id) = trimmed.split_once('|')?;
    if ts.trim().is_empty() || id.trim().is_empty() {
        return None;
    }
    Some((ts.trim().to_string(), id.trim().to_string()))
}

#[allow(dead_code)]
pub fn exam_to_list_item(exam: &Exam, submission_count: u64, include_questions: bool) -> ExamListItem {
    ExamListItem {
        id: exam.id.clone(),
        title: exam.title.clone(),
        description: exam.description.clone(),
        subject: exam.subject.clone(),
        grade: exam.grade.clone(),
        education_level: exam.education_level.clone(),
        grade_level: exam.grade_level.clone(),
        creator_id: exam.creator_id.clone(),
        creator_name: exam.creator_name.clone(),
        class_id: exam.class_id.clone(),
        class_ids: exam.class_ids.clone(),
        chapter: exam.chapter.clone(),
        difficulty: exam.difficulty.clone(),
        organization: exam.organization.clone(),
        school_year: exam.school_year.clone(),
        original_code: exam.original_code.clone(),
        section_scores: exam.section_scores.clone(),
        deleted_at: exam.deleted_at.clone(),
        share_code: exam.share_code.clone(),
        share_code_normalized: exam.share_code_normalized.clone(),
        custom_slug: exam.custom_slug.clone(),
        allow_clone: exam.allow_clone,
        duration_minutes: exam.duration_minutes,
        shuffle_questions: exam.shuffle_questions,
        shuffle_options: exam.shuffle_options,
        require_login: exam.require_login,
        show_result_immediately: exam.show_result_immediately,
        ask_class_name: exam.ask_class_name,
        max_attempts: exam.max_attempts,
        is_published: exam.is_published,
        schema_version: exam.schema_version,
        visibility: exam.visibility,
        exam_mode: exam.exam_mode,
        review_policy: exam.review_policy,
        leaderboard_mode: exam.leaderboard_mode,
        leaderboard_public: exam.leaderboard_public,
        leaderboard_config: exam.leaderboard_config.clone(),
        sub_exam_config: exam.sub_exam_config.clone(),
        available_from: exam.available_from.clone(),
        available_to: exam.available_to.clone(),
        anti_cheat_config: exam.anti_cheat_config.clone(),
        shuffle_true_false_items: exam.shuffle_true_false_items,
        scoring_rule: exam.scoring_rule.clone(),
        section_scoring: exam.section_scoring.clone(),
        matrix_id: exam.matrix_id.clone(),
        parent_exam_id: exam.parent_exam_id.clone(),
        sub_exam_code: exam.sub_exam_code.clone(),
        dynamic_matrix_enabled: exam.dynamic_matrix_enabled,
        bounty_pool: exam.bounty_pool.clone(),
        has_password: exam
            .access_password_hash
            .as_deref()
            .map(|s| !s.is_empty())
            .unwrap_or(false),
        question_count: exam.questions.len(),
        submission_count,
        questions: if include_questions {
            Some(exam.questions.clone())
        } else {
            None
        },
        created_at: exam.created_at.clone(),
        updated_at: exam.updated_at.clone(),
    }
}

#[derive(Deserialize)]
pub struct CreateExamRequest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub class_id: Option<String>,
    #[serde(default)]
    pub class_ids: Vec<String>,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub difficulty: String,
    /// Optional unlimited-length custom code / URI slug
    #[serde(default)]
    pub custom_slug: Option<String>,
    #[serde(default)]
    pub share_code: Option<String>,
    #[serde(default = "default_true")]
    pub allow_clone: bool,
    #[serde(default = "default_duration")]
    pub duration_minutes: u32,
    #[serde(default = "default_true")]
    pub shuffle_questions: bool,
    #[serde(default = "default_true")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub require_login: bool,
    #[serde(default = "default_true")]
    pub show_result_immediately: bool,
    #[serde(default = "default_true")]
    pub ask_class_name: bool,
    #[serde(default = "default_max_attempts")]
    pub max_attempts: u32,
    #[serde(default = "default_true")]
    pub is_published: bool,
    #[serde(default)]
    pub questions: Vec<Question>,
    #[serde(default)]
    pub passages: Vec<ReadingPassage>,
    #[serde(default)]
    pub organization: String,
    #[serde(default)]
    pub school_year: String,
    #[serde(default)]
    pub original_code: String,
    #[serde(default)]
    pub section_scores: std::collections::BTreeMap<String, f64>,
    // Exam Engine v2 optional configuration
    #[serde(default)]
    pub visibility: Option<Visibility>,
    #[serde(default)]
    pub exam_mode: Option<ExamMode>,
    #[serde(default)]
    pub review_policy: Option<ReviewPolicy>,
    #[serde(default)]
    pub leaderboard_mode: Option<LeaderboardMode>,
    #[serde(default)]
    pub leaderboard_public: Option<bool>,
    #[serde(default)]
    pub leaderboard_config: Option<LeaderboardConfig>,
    #[serde(default)]
    pub sub_exam_config: Option<SubExamConfig>,
    #[serde(default)]
    pub access_password: Option<String>,
    #[serde(default)]
    pub available_from: Option<String>,
    #[serde(default)]
    pub available_to: Option<String>,
    #[serde(default)]
    pub anti_cheat_config: Option<AntiCheatConfig>,
    #[serde(default)]
    pub shuffle_true_false_items: Option<bool>,
    #[serde(default)]
    pub scoring_rule: Option<ScoringRule>,
    #[serde(default)]
    pub section_scoring: Option<crate::models::SectionScoringConfig>,
    #[serde(default)]
    pub matrix_id: Option<String>,
    #[serde(default)]
    pub dynamic_matrix_enabled: Option<bool>,
    #[serde(default)]
    pub bounty_pool: Option<ExamBountyPool>,
}

#[derive(Deserialize)]
pub struct UpdateExamRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub education_level: Option<String>,
    pub grade_level: Option<String>,
    pub class_id: Option<String>,
    pub class_ids: Option<Vec<String>>,
    pub chapter: Option<String>,
    pub difficulty: Option<String>,
    pub custom_slug: Option<String>,
    pub share_code: Option<String>,
    pub allow_clone: Option<bool>,
    pub duration_minutes: Option<u32>,
    pub shuffle_questions: Option<bool>,
    pub shuffle_options: Option<bool>,
    pub require_login: Option<bool>,
    pub show_result_immediately: Option<bool>,
    pub ask_class_name: Option<bool>,
    pub max_attempts: Option<u32>,
    pub is_published: Option<bool>,
    pub questions: Option<Vec<Question>>,
    pub passages: Option<Vec<ReadingPassage>>,
    pub organization: Option<String>,
    pub school_year: Option<String>,
    pub original_code: Option<String>,
    pub section_scores: Option<std::collections::BTreeMap<String, f64>>,
    pub visibility: Option<Visibility>,
    pub exam_mode: Option<ExamMode>,
    pub review_policy: Option<ReviewPolicy>,
    pub leaderboard_mode: Option<LeaderboardMode>,
    pub leaderboard_public: Option<bool>,
    pub leaderboard_config: Option<LeaderboardConfig>,
    pub sub_exam_config: Option<SubExamConfig>,
    /// Pass empty string `""` to clear password; non-empty string updates hash; None leaves unchanged.
    pub access_password: Option<String>,
    pub available_from: Option<String>,
    pub available_to: Option<String>,
    pub anti_cheat_config: Option<AntiCheatConfig>,
    pub shuffle_true_false_items: Option<bool>,
    pub scoring_rule: Option<ScoringRule>,
    pub section_scoring: Option<crate::models::SectionScoringConfig>,
    pub matrix_id: Option<String>,
    pub dynamic_matrix_enabled: Option<bool>,
    pub bounty_pool: Option<ExamBountyPool>,
}

#[derive(Deserialize)]
pub struct GenerateExamAiRequest {
    pub topic: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default = "default_mixed")]
    pub difficulty: String,
    #[serde(default = "default_count_10")]
    pub count: usize,
    #[serde(default = "default_duration")]
    pub duration_minutes: u32,
    #[serde(default)]
    pub source_text: String,
}

fn default_mixed() -> String {
    "mixed".to_string()
}

fn default_count_10() -> usize {
    10
}

#[derive(Deserialize)]
pub struct ParseExamJsonRequest {
    pub text: String,
    #[serde(default)]
    pub use_ai: bool,
}

#[derive(Clone, Serialize)]
pub struct PublicExamMeta {
    pub id: String,
    pub title: String,
    pub description: String,
    pub subject: String,
    pub grade: String,
    pub share_code: String,
    pub duration_minutes: u32,
    pub shuffle_questions: bool,
    pub shuffle_options: bool,
    pub shuffle_true_false_items: bool,
    pub require_login: bool,
    pub show_result_immediately: bool,
    pub ask_class_name: bool,
    pub max_attempts: u32,
    pub is_published: bool,
    pub question_count: usize,
    pub questions: Vec<PublicQuestion>,
    pub passages: Vec<ReadingPassage>,
    pub organization: String,
    pub school_year: String,
    pub original_code: String,
    pub schema_version: u32,
    pub visibility: Visibility,
    pub exam_mode: ExamMode,
    pub review_policy: ReviewPolicy,
    pub leaderboard_mode: LeaderboardMode,
    pub leaderboard_public: bool,
    pub leaderboard_config: LeaderboardConfig,
    pub sub_exam_enabled: bool,
    pub sub_exam_question_count: usize,
    pub sub_exam_total_score: Option<f64>,
    pub has_password: bool,
    pub available_from: Option<String>,
    pub available_to: Option<String>,
    pub server_time_ms: i64,
    pub anti_cheat_config: AntiCheatConfig,
    pub scoring_rule: ScoringRule,
    pub dynamic_matrix_enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bounty_pool: Option<ExamBountyPool>,
    pub creator_name: String,
}

#[derive(Deserialize)]
pub struct StartExamRequest {
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub room_token: Option<String>,
}

/// Strictly sanitized student-facing question DTO.
/// NEVER includes correct_index, tf is_true, accepted_answers, numeric_tolerance, explanation, sample_answer, or rubric_criteria!
#[derive(Serialize)]
pub struct StartedQuestion {
    pub id: String,
    pub section: ExamSection,
    pub question_type: QuestionType,
    pub content: String,
    pub options: Vec<String>,
    /// Maps display option index -> original option index in the stored snapshot question.
    pub option_order: Vec<usize>,
    pub true_false_items: Vec<PublicTrueFalseSubItem>,
    pub sub_item_order: Vec<usize>,
    pub unit: Option<String>,
    pub allow_essay_images: bool,
    pub points_centi: i64,
    pub topic_tag: String,
    pub chapter: String,
    pub difficulty: String,
    pub image_url: Option<String>,
    pub media_urls: Vec<String>,
    pub passage_id: Option<String>,
    pub mermaid_diagram: Option<String>,
    pub interactive_graph: Option<InteractiveGraphSpec>,
    pub media_blocks: Vec<crate::models::QuestionMediaBlock>,
}

#[derive(Serialize)]
pub struct StartExamResponse {
    pub attempt_id: String,
    pub exam_id: String,
    pub title: String,
    pub duration_minutes: u32,
    pub started_at_ms: i64,
    /// `None` (`null` in JSON) when `duration_minutes == 0` (unlimited time!).
    pub expires_at_ms: Option<i64>,
    pub server_time_ms: i64,
    pub show_result_immediately: bool,
    pub exam_mode: ExamMode,
    pub review_policy: ReviewPolicy,
    pub sub_exam_code: Option<String>,
    pub section_order: Vec<ExamSection>,
    pub hide_group_titles: bool,
    pub restart_numbering_per_part: bool,
    pub total_score_centi: Option<i64>,
    pub anti_cheat_config: AntiCheatConfig,
    pub passages: Vec<ReadingPassage>,
    pub questions: Vec<StartedQuestion>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guest_session_id: Option<String>,
    pub attempt_seed: String,
}

#[derive(Deserialize)]
pub struct SubmitExamRequest {
    pub attempt_id: String,
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub answers: Vec<AnswerEntry>,
    #[serde(default)]
    pub question_timings: Vec<QuestionTiming>,
    #[serde(default)]
    pub tab_switch_count: u32,
}

#[derive(Serialize)]
pub struct SubmitExamResponse {
    pub submission_id: String,
    pub show_result_immediately: bool,
    pub review_policy: ReviewPolicy,
    pub review_access: String,
    pub review_available_at: Option<String>,
    pub status: crate::models::GradingStatus,
    pub score: Option<f64>,
    pub total_score_centi: Option<i64>,
    pub max_score_centi: Option<i64>,
    pub correct_count: Option<usize>,
    pub total_questions: usize,
    pub time_spent_seconds: u64,
    pub duration_ms: u64,
    pub tab_switch_count: u32,
    pub is_late: bool,
    pub message: String,
    pub section_scores: Option<Vec<SectionScoreSummary>>,
    pub details: Option<Vec<serde_json::Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub diagnostic_report: Option<DiagnosticGapReport>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mlc_reward: Option<SubmitMlcOutcome>,
    pub is_guest_submission: bool,
}

/// Serializes a `SubmissionDetail` into a rich JSON object containing ALL standard fields
/// PLUS canonical frontend-friendly aliases (`statements`, `selected_statements`, `correct_statements`,
/// `user_short_answer`) so post-submit result & review views work seamlessly for all 4 question types.
pub fn serialize_rich_submission_detail(d: &SubmissionDetail) -> serde_json::Value {
    let mut obj = serde_json::to_value(d).unwrap_or_else(|_| json!({}));
    if let Some(map) = obj.as_object_mut() {
        map.insert("statements".to_string(), json!(d.true_false_items));
        map.insert(
            "selected_statements".to_string(),
            json!(d.tf_answers.clone().unwrap_or_default()),
        );
        map.insert(
            "correct_statements".to_string(),
            json!(d.tf_correct_map.clone().unwrap_or_default()),
        );
        map.insert("user_short_answer".to_string(), json!(d.short_answer));
    }
    obj
}

#[derive(Deserialize)]
pub struct ExplainQuestionRequest {
    pub question_content: String,
    #[serde(default)]
    pub question_type: Option<QuestionType>,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub selected_index: Option<usize>,
    #[serde(default)]
    pub correct_index: Option<usize>,
    #[serde(default)]
    pub statements: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub selected_statements: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub user_short_answer: Option<String>,
    #[serde(default)]
    pub short_answer: Option<String>,
    #[serde(default)]
    pub essay_text: Option<String>,
    #[serde(default)]
    pub sample_answer: Option<String>,
    #[serde(default)]
    pub user_answer: Option<String>,
    #[serde(default)]
    pub correct_answer: Option<String>,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub context: String,
}

pub async fn list_exams(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListExamsQuery>,
) -> AppResult<Response> {
    // Both TEACHER & STUDENT can list exams they created; ADMIN sees all.
    // Projected aggregation omits `questions[]` by default and batches submission counts in 1 query!
    let db = state.db.get().await?;
    let mut base_filter = if auth.user.role == Role::Admin {
        doc! { "deleted_at": null }
    } else {
        doc! { "creator_id": &auth.user.id, "deleted_at": null }
    };

    if let Some(search) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let escaped = regex::escape(search);
        base_filter.insert(
            "$or",
            vec![
                doc! { "title": { "$regex": &escaped, "$options": "i" } },
                doc! { "subject": { "$regex": &escaped, "$options": "i" } },
                doc! { "share_code": { "$regex": &escaped, "$options": "i" } },
            ],
        );
    }

    let exams_col = db.collection::<mongodb::bson::Document>("exams");
    let total = exams_col.count_documents(base_filter.clone()).await.unwrap_or(0);

    let mut page_filter = base_filter;
    if let Some((cursor_ts, cursor_id)) = q.cursor.as_deref().and_then(decode_exam_cursor) {
        let cursor_cond = doc! {
            "$or": [
                { "created_at": { "$lt": &cursor_ts } },
                { "created_at": &cursor_ts, "id": { "$lt": &cursor_id } },
            ]
        };
        if page_filter.is_empty() {
            page_filter = cursor_cond;
        } else {
            page_filter = doc! { "$and": [page_filter, cursor_cond] };
        }
    }

    let include_questions = q.include_questions.unwrap_or(false);
    let paginated = q.paginated.unwrap_or(false) || q.cursor.is_some();
    let limit = q.limit.unwrap_or(if paginated { 24 } else { 100 }).clamp(1, 200);

    let mut pipeline = vec![
        doc! { "$match": page_filter },
        doc! { "$sort": { "created_at": -1, "id": -1 } },
        doc! { "$limit": (limit + 1) as i64 },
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
    ];
    if include_questions {
        pipeline.push(doc! { "$project": { "access_password_hash": 0 } });
    } else {
        pipeline.push(doc! { "$project": { "questions": 0, "access_password_hash": 0 } });
    }

    let raw_docs = exams_col
        .aggregate(pipeline)
        .await?
        .try_collect::<Vec<mongodb::bson::Document>>()
        .await?;

    let has_more = raw_docs.len() > limit as usize;
    let mut items: Vec<ExamListItem> = Vec::with_capacity(raw_docs.len().min(limit as usize));
    for doc_item in raw_docs.into_iter().take(limit as usize) {
        match mongodb::bson::from_document::<ExamListItem>(doc_item) {
            Ok(mut item) => {
                if !include_questions {
                    item.questions = None;
                }
                items.push(item);
            }
            Err(err) => {
                tracing::warn!(error = %err, "Skipped malformed exam doc in list_exams");
            }
        }
    }

    // Batch all submission counts in ONE single aggregation (eliminates N+1!)
    if !items.is_empty() {
        let exam_ids: Vec<String> = items.iter().map(|it| it.id.clone()).collect();
        let count_pipeline = vec![
            doc! { "$match": { "exam_id": { "$in": &exam_ids } } },
            doc! { "$group": { "_id": "$exam_id", "count": { "$sum": 1_i64 } } },
        ];
        if let Ok(cursor) = db
            .collection::<mongodb::bson::Document>("submissions")
            .aggregate(count_pipeline)
            .await
        {
            if let Ok(rows) = cursor.try_collect::<Vec<mongodb::bson::Document>>().await {
                let mut counts: HashMap<String, u64> = HashMap::with_capacity(rows.len());
                for row in rows {
                    if let Ok(eid) = row.get_str("_id") {
                        let cnt = row
                            .get_i64("count")
                            .map(|c| c.max(0) as u64)
                            .or_else(|_| row.get_i32("count").map(|c| c.max(0) as u64))
                            .unwrap_or(0);
                        counts.insert(eid.to_string(), cnt);
                    }
                }
                for item in &mut items {
                    item.submission_count = counts.get(&item.id).copied().unwrap_or(0);
                }
            }
        }
    }

    let next_cursor = if has_more {
        items
            .last()
            .map(|last| encode_exam_cursor(&last.created_at, &last.id))
    } else {
        None
    };

    let total_pages = compute_total_pages(total, limit);
    let mut resp = if paginated {
        Json(json!({
            "items": items,
            "exams": items,
            "next_cursor": next_cursor,
            "hasMore": has_more,
            "has_more": has_more,
            "limit": limit,
            "total": total,
            "totalPages": total_pages,
            "total_pages": total_pages,
        }))
        .into_response()
    } else {
        Json(items).into_response()
    };

    if let Ok(hv) = header::HeaderValue::from_str(&total.to_string()) {
        resp.headers_mut()
            .insert(header::HeaderName::from_static("x-total-count"), hv);
    }
    if let Some(ref cur) = next_cursor {
        if let Ok(hv) = header::HeaderValue::from_str(cur) {
            resp.headers_mut()
                .insert(header::HeaderName::from_static("x-next-cursor"), hv);
        }
    }
    Ok(resp)
}

/// Wrapper returned by `POST /api/exams`, `PATCH /api/exams/{id}`, and `PUT /api/exams/{id}`
/// so 1-tap Publish callers receive `{ id, code, share_code, ... }` in a single round-trip
/// without altering MongoDB schema.
#[derive(Debug, Clone, Serialize)]
pub struct ExamWriteResponse {
    pub code: String,
    #[serde(flatten)]
    pub exam: Exam,
}

impl From<Exam> for ExamWriteResponse {
    fn from(exam: Exam) -> Self {
        let code = exam.share_code.clone();
        Self { code, exam }
    }
}

/// Validates and normalizes an explicit custom `share_code`:
/// trims, uppercases, requires 6–12 ASCII uppercase alphanumeric characters (`[A-Z0-9]{6,12}`).
pub fn validate_and_normalize_share_code(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim().to_ascii_uppercase();
    if trimmed.len() < 6
        || trimmed.len() > 12
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
    {
        return Err(AppError::validation(
            "INVALID_SHARE_CODE",
            "Mã phòng thi phải gồm 6–12 ký tự chữ in hoa hoặc chữ số (A–Z, 0–9).",
        ));
    }
    Ok(trimmed)
}

/// Resolves optional `custom_slug` and/or `share_code` inputs into
/// `Some((display_share_code, normalized_lowercase, optional_custom_slug))` or `None` when omitted.
/// - `share_code` alone: strictly enforces 6–12 uppercase alphanumeric (`[A-Z0-9]{6,12}`).
/// - `custom_slug` + `share_code` with identical value (sent by Split-View / ExamCreator):
///   preserves clean uppercase room code if valid 6–12 alphanumeric, else falls back to URL-safe slug.
/// - `custom_slug` alone: unlimited-length URL-safe slug normalization.
pub fn resolve_exam_code_input(
    custom_slug: Option<&str>,
    share_code: Option<&str>,
) -> AppResult<Option<(String, String, Option<String>)>> {
    let explicit_slug = custom_slug.map(str::trim).filter(|s| !s.is_empty());
    let explicit_share = share_code.map(str::trim).filter(|s| !s.is_empty());

    match (explicit_slug, explicit_share) {
        (None, None) => Ok(None),
        (None, Some(raw_share)) => {
            let upper = validate_and_normalize_share_code(raw_share)?;
            let norm = upper.to_ascii_lowercase();
            Ok(Some((upper, norm, None)))
        }
        (Some(raw_slug), Some(raw_share)) if raw_slug.eq_ignore_ascii_case(raw_share) => {
            if let Ok(upper) = validate_and_normalize_share_code(raw_share) {
                let norm = upper.to_ascii_lowercase();
                Ok(Some((upper, norm, None)))
            } else {
                let norm = normalize_custom_code(raw_slug)
                    .map_err(|msg| AppError::validation("INVALID_CUSTOM_CODE", msg))?;
                Ok(Some((norm.clone(), norm.clone(), Some(norm))))
            }
        }
        (Some(raw_slug), _) => {
            let norm = normalize_custom_code(raw_slug)
                .map_err(|msg| AppError::validation("INVALID_CUSTOM_CODE", msg))?;
            Ok(Some((norm.clone(), norm.clone(), Some(norm))))
        }
    }
}

fn sanitize_section_scores(
    raw: std::collections::BTreeMap<String, f64>,
) -> std::collections::BTreeMap<String, f64> {
    raw.into_iter()
        .filter_map(|(k, v)| {
            let key = k.trim().to_ascii_uppercase();
            if key.is_empty() || !v.is_finite() || v < 0.0 {
                None
            } else {
                Some((key, (v.min(1000.0) * 100.0).round() / 100.0))
            }
        })
        .collect()
}

pub async fn create_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateExamRequest>,
) -> AppResult<Json<ExamWriteResponse>> {
    // Both TEACHER & STUDENT can create their own exams!
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề đề thi."));
    }
    let mut questions = sanitize_questions(req.questions)?;
    if let Some(ref sec_scoring) = req.section_scoring {
        crate::scoring::apply_section_scoring(&mut questions, sec_scoring)?;
    }

    // Resolve leaderboard_config cleanly (supports both legacy fields & v2.6 priority order)
    let lb_cfg = match req.leaderboard_config {
        Some(cfg) => cfg.normalized(),
        None => LeaderboardConfig::from_legacy(
            req.leaderboard_mode.unwrap_or(LeaderboardMode::BestAttempt),
            req.leaderboard_public.unwrap_or(true),
        ),
    };
    let legacy_lb_mode = lb_cfg.primary_as_legacy_mode();
    let legacy_lb_public = lb_cfg.enabled;

    // Validate & optionally initialize fixed sub-exam IDs
    let mut sub_cfg = req.sub_exam_config.unwrap_or_default();
    if sub_cfg.enabled {
        validate_sub_exam_config(&questions, &sub_cfg)?;
        if sub_cfg.fixed_questions {
            let valid_existing: Vec<String> = sub_cfg
                .fixed_question_ids
                .iter()
                .filter(|id| questions.iter().any(|q| &q.id == *id))
                .cloned()
                .collect();
            if valid_existing.is_empty() {
                let drawn = draw_fresh_sub_exam_questions(&questions, &sub_cfg)?;
                sub_cfg.fixed_question_ids = drawn.into_iter().map(|q| q.id).collect();
            } else {
                sub_cfg.fixed_question_ids = valid_existing;
            }
        }
    }

    let access_password_hash = match req.access_password.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(pw) => Some(hash_exam_password(pw)?),
        None => None,
    };
    let review_policy = req.review_policy.unwrap_or(if req.show_result_immediately {
        ReviewPolicy::ImmediateFull
    } else {
        ReviewPolicy::ScoreOnly
    });

    let db = state.db.get().await?;
    let col = db.collection::<Exam>("exams");

    // Resolve optional custom_slug (URL-safe slug) OR custom share_code (6–12 uppercase A-Z0-9)
    // OR auto-generate a clean 8-char uppercase alphanumeric share code.
    let (share_code, share_code_normalized, custom_slug) =
        if let Some((code, norm, slug)) =
            resolve_exam_code_input(req.custom_slug.as_deref(), req.share_code.as_deref())?
        {
            ensure_exam_code_available(&col, &norm, None).await?;
            (code, Some(norm), slug)
        } else {
            let code = unique_share_code(&col).await?;
            let norm = code.to_ascii_lowercase();
            (code, Some(norm), None)
        };

    let now = now_iso();
    let grade_trimmed = req.grade.trim().to_string();
    let grade_level_trimmed = if !req.grade_level.trim().is_empty() {
        req.grade_level.trim().to_string()
    } else {
        grade_trimmed.clone()
    };

    let mut normalized_class_ids: Vec<String> = Vec::new();
    for raw in req.class_ids {
        let trimmed = raw.trim();
        if !trimmed.is_empty() && !normalized_class_ids.iter().any(|x| x == trimmed) {
            normalized_class_ids.push(trimmed.to_string());
        }
    }
    let legacy_class_id = req.class_id.filter(|s| !s.trim().is_empty()).map(|s| s.trim().to_string());
    if let Some(ref cid) = legacy_class_id {
        if !normalized_class_ids.contains(cid) {
            normalized_class_ids.insert(0, cid.clone());
        }
    }
    if !normalized_class_ids.is_empty() {
        crate::routes::exam_studio::validate_managed_class_ids(
            &db,
            &auth.user,
            &normalized_class_ids,
        )
        .await?;
    }
    let primary_class_id = legacy_class_id.or_else(|| normalized_class_ids.first().cloned());

    let exam = Exam {
        id: Uuid::new_v4().to_string(),
        title,
        description: req.description.trim().to_string(),
        subject: req.subject.trim().to_string(),
        grade: grade_trimmed,
        education_level: req.education_level.trim().to_string(),
        grade_level: grade_level_trimmed,
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        class_id: primary_class_id,
        class_ids: normalized_class_ids,
        chapter: req.chapter.trim().to_string(),
        difficulty: req.difficulty.trim().to_ascii_lowercase(),
        rating_sum: 0,
        rating_count: 0,
        rating_avg: 0.0,
        bookmark_count: 0,
        deleted_at: None,
        deleted_by: None,
        share_code,
        share_code_normalized,
        custom_slug,
        allow_clone: req.allow_clone,
        duration_minutes: req.duration_minutes.min(600), // 0 = Unlimited time!
        shuffle_questions: req.shuffle_questions,
        shuffle_options: req.shuffle_options,
        require_login: req.require_login,
        show_result_immediately: req.show_result_immediately,
        ask_class_name: req.ask_class_name,
        max_attempts: req.max_attempts.min(100), // 0 = Unlimited!
        is_published: req.is_published,
        questions,
        passages: req.passages,
        organization: req.organization.trim().to_string(),
        school_year: req.school_year.trim().to_string(),
        original_code: req.original_code.trim().to_string(),
        section_scores: sanitize_section_scores(req.section_scores),
        schema_version: 2,
        visibility: req.visibility.unwrap_or(Visibility::LinkOnly),
        exam_mode: req.exam_mode.unwrap_or(ExamMode::Exam),
        review_policy,
        leaderboard_mode: legacy_lb_mode,
        leaderboard_public: legacy_lb_public,
        leaderboard_config: Some(lb_cfg),
        sub_exam_config: Some(sub_cfg),
        access_password_hash,
        available_from: req.available_from.filter(|s| !s.trim().is_empty()),
        available_to: req.available_to.filter(|s| !s.trim().is_empty()),
        anti_cheat_config: req.anti_cheat_config.unwrap_or_default(),
        shuffle_true_false_items: req.shuffle_true_false_items.unwrap_or(false),
        scoring_rule: req.scoring_rule.unwrap_or_default(),
        section_scoring: req.section_scoring,
        matrix_id: req.matrix_id.filter(|s| !s.trim().is_empty()),
        parent_exam_id: None,
        sub_exam_code: None,
        dynamic_matrix_enabled: req.dynamic_matrix_enabled.unwrap_or(false),
        bounty_pool: None,
        created_at: now.clone(),
        updated_at: now,
    };

    col.insert_one(&exam).await.map_err(|e| {
        if is_duplicate_key_error(&e) {
            AppError::conflict_code(
                "CODE_TAKEN",
                "Mã đề thi hoặc đường dẫn tùy chỉnh này đã được sử dụng. Vui lòng chọn mã khác.",
            )
        } else {
            AppError::from(e)
        }
    })?;

    let mut final_exam = exam;
    if let Some(ref pool_req) = req.bounty_pool {
        if pool_req.enabled || pool_req.total_funded > 0 {
            match fund_exam_bounty_escrow(&state, &db, &auth.user.id, &final_exam, pool_req).await {
                Ok(pool) => {
                    final_exam.bounty_pool = Some(pool);
                }
                Err(err) => {
                    // Rollback exam creation cleanly if escrow funding fails (e.g. insufficient MLC)
                    let _ = col.delete_one(doc! { "id": &final_exam.id }).await;
                    return Err(err);
                }
            }
        }
    }

    state.cache.invalidate_public_exams().await;
    Ok(Json(ExamWriteResponse::from(final_exam)))
}

pub async fn parse_exam_file(
    State(state): State<AppState>,
    _auth: AuthUser,
    req: Request,
) -> AppResult<Json<crate::extract::ParsedExamResult>> {
    let content_type = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    let (raw_text, use_ai) = if content_type.starts_with("multipart/form-data") {
        let mut mp: Multipart = req
            .extract()
            .await
            .map_err(|e| AppError::bad_request(format!("Dữ liệu multipart không hợp lệ: {e}")))?;
        let mut text = String::new();
        let mut ai_flag = false;
        while let Some(field) = mp
            .next_field()
            .await
            .map_err(|e| AppError::bad_request(format!("Lỗi đọc trường tệp: {e}")))?
        {
            let name = field.name().unwrap_or("").to_string();
            if name == "file" {
                let file_name = field.file_name().unwrap_or("upload.txt").to_string();
                let data = field
                    .bytes()
                    .await
                    .map_err(|e| AppError::bad_request(format!("Lỗi đọc nội dung tệp: {e}")))?;
                let extracted = extract_document(&file_name, &data)?;
                text = extracted.text;
            } else if name == "use_ai" {
                let v = field.text().await.unwrap_or_default();
                ai_flag = matches!(v.trim().to_ascii_lowercase().as_str(), "true" | "1" | "yes");
            } else if name == "text" {
                text = field.text().await.unwrap_or_default();
            }
        }
        (text, ai_flag)
    } else {
        let bytes = to_bytes(req.into_body(), MAX_UPLOAD_BYTES)
            .await
            .map_err(|_| AppError::bad_request("Dữ liệu gửi lên vượt quá giới hạn 10MB."))?;
        let payload: ParseExamJsonRequest = serde_json::from_slice(&bytes)
            .map_err(|_| AppError::bad_request("JSON không hợp lệ (cần { text, use_ai? })."))?;
        (payload.text, payload.use_ai)
    };

    if raw_text.trim().is_empty() {
        return Err(AppError::bad_request(
            "Không có văn bản để phân tích câu hỏi.",
        ));
    }

    let local_parsed = parse_exam_text_regex(&raw_text);
    let should_call_ai = use_ai || (local_parsed.questions.is_empty() || local_parsed.confidence < 0.5);

    if should_call_ai && state.gemini.summary().await.healthy > 0 {
        let truncated: String = raw_text.chars().take(18_000).collect();
        let prompt = format!(
            "Hãy trích xuất toàn bộ câu hỏi trắc nghiệm từ văn bản sau sang JSON đúng schema:\n\
            {{\"questions\":[{{\"content\":\"...\",\"options\":[\"A...\",\"B...\",\"C...\",\"D...\"],\"correct_index\":0,\"explanation\":\"...\",\"topic_tag\":\"...\",\"difficulty\":\"easy|medium|hard\"}}]}}\n\n\
            Lưu ý: Nếu không có đáp án ghi rõ, suy luận đáp án đúng hợp lý và giải thích ngắn gọn.\n\n{}",
            wrap_untrusted_input(&truncated)
        );
        if let Ok(ai_raw) = state
            .gemini
            .generate(SYS_PROMPT_EXAM_GEN, &prompt, None, true)
            .await
        {
            let clean = strip_json_fences(&ai_raw);
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
                if let Some(arr) = val.get("questions").and_then(|v| v.as_array()) {
                    let parsed_qs = parse_questions_from_json(arr);
                    if !parsed_qs.is_empty() {
                        return Ok(Json(crate::extract::ParsedExamResult {
                            confidence: 0.9,
                            detected_answer_key_count: parsed_qs.len(),
                            questions: parsed_qs,
                            warnings: vec!["Đã chuẩn hóa cấu trúc đề thi bằng Gemini AI.".to_string()],
                            source: "ai".to_string(),
                        }));
                    }
                }
            }
        }
    }

    Ok(Json(local_parsed))
}

pub async fn generate_exam_ai(
    State(state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<GenerateExamAiRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let topic = req.topic.trim().to_string();
    if topic.is_empty() && req.source_text.trim().is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập chủ đề hoặc tài liệu nguồn."));
    }
    let count = req.count.clamp(1, 30);
    let source_excerpt: String = req.source_text.chars().take(12_000).collect();

    let prompt = format!(
        "Tạo đúng {count} câu hỏi trắc nghiệm 4 phương án.\n\
        Chủ đề: {topic}\n\
        Môn học: {}\nLớp/Cấp: {}\nMức độ: {}\n\
        {}\n\
        Trả về JSON đúng schema:\n\
        {{\"title\":\"...\",\"questions\":[{{\"content\":\"...\",\"options\":[\"...\",\"...\",\"...\",\"...\"],\"correct_index\":0,\"explanation\":\"...\",\"topic_tag\":\"...\",\"difficulty\":\"easy|medium|hard\"}}]}}",
        req.subject,
        req.grade,
        req.difficulty,
        if source_excerpt.is_empty() {
            String::new()
        } else {
            format!("Tài liệu nguồn:\n{}", wrap_untrusted_input(&source_excerpt))
        }
    );

    let sf_key = format!(
        "exam_ai|{}|{}|{}|{}|{count}|{}",
        topic.to_ascii_lowercase(),
        req.subject.to_ascii_lowercase(),
        req.grade.to_ascii_lowercase(),
        req.difficulty.to_ascii_lowercase(),
        source_excerpt.len()
    );
    let ai_result = if let Some((cached_raw, _)) = state.cache.ai_cache.get(&sf_key).await {
        state.cache.record_hit();
        Ok(cached_raw)
    } else {
        state.cache.record_miss();
        let gemini = state.gemini.clone();
        let cache = state.cache.clone();
        let prompt_c = prompt.clone();
        let key_c = sf_key.clone();
        state
            .singleflight_text
            .run(sf_key, move || async move {
                let res = gemini
                    .generate(SYS_PROMPT_EXAM_GEN, &prompt_c, None, true)
                    .await?;
                cache
                    .ai_cache
                    .insert(key_c, (res.clone(), "ai".to_string()))
                    .await;
                Ok(res)
            })
            .await
    };

    if let Ok(raw) = ai_result {
        let clean = strip_json_fences(&raw);
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&clean) {
            if let Some(arr) = val.get("questions").and_then(|v| v.as_array()) {
                let qs = parse_questions_from_json(arr);
                if !qs.is_empty() {
                    let title = val
                        .get("title")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                        .unwrap_or_else(|| format!("Đề kiểm tra: {topic}"));
                    return Ok(Json(json!({
                        "title": title,
                        "subject": req.subject,
                        "grade": req.grade,
                        "duration_minutes": req.duration_minutes.min(600),
                        "questions": qs,
                        "source": "ai"
                    })));
                }
            }
        }
    }

    // Deterministic fallback when Gemini key pool is empty/exhausted
    let qs = fallback_exam_questions(&topic, &req.subject, count);
    Ok(Json(json!({
        "title": format!("Đề luyện tập: {}", if topic.is_empty() { "Tổng hợp" } else { &topic }),
        "subject": req.subject,
        "grade": req.grade,
        "duration_minutes": req.duration_minutes.min(600),
        "questions": qs,
        "source": "template_fallback"
    })))
}

pub async fn get_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    if exam.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Đề thi này đang ở trong Thùng rác. Hãy khôi phục trước khi mở chỉnh sửa.",
        ));
    }
    Ok(Json(exam))
}

pub async fn update_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateExamRequest>,
) -> AppResult<Json<ExamWriteResponse>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
    if existing.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Không thể chỉnh sửa đề thi đã chuyển vào Thùng rác. Vui lòng khôi phục trước.",
        ));
    }
    let col = db.collection::<Exam>("exams");

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(v) = req.title {
        let t = v.trim();
        if !t.is_empty() {
            set_doc.insert("title", t);
        }
    }
    if let Some(v) = req.description {
        set_doc.insert("description", v.trim());
    }
    if let Some(v) = req.subject {
        set_doc.insert("subject", v.trim());
    }
    if let Some(v) = req.grade {
        set_doc.insert("grade", v.trim());
        if req.grade_level.is_none() {
            set_doc.insert("grade_level", v.trim());
        }
    }
    if let Some(v) = req.education_level {
        set_doc.insert("education_level", v.trim());
    }
    if let Some(v) = req.grade_level {
        set_doc.insert("grade_level", v.trim());
    }
    if let Some(v) = req.allow_clone {
        set_doc.insert("allow_clone", v);
    }
    if let Some((code, norm, slug)) =
        resolve_exam_code_input(req.custom_slug.as_deref(), req.share_code.as_deref())?
    {
        ensure_exam_code_available(&col, &norm, Some(&existing.id)).await?;
        set_doc.insert("share_code", &code);
        set_doc.insert("share_code_normalized", &norm);
        match slug {
            Some(s) => {
                set_doc.insert("custom_slug", s);
            }
            None => {
                set_doc.insert("custom_slug", mongodb::bson::Bson::Null);
            }
        }
    }
    let has_explicit_class_ids = req.class_ids.is_some();
    if let Some(v) = req.class_id {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            set_doc.insert("class_id", mongodb::bson::Bson::Null);
            if !has_explicit_class_ids {
                set_doc.insert("class_ids", Vec::<String>::new());
            }
        } else {
            let single = vec![trimmed.to_string()];
            crate::routes::exam_studio::validate_managed_class_ids(&db, &auth.user, &single)
                .await?;
            set_doc.insert("class_id", trimmed);
            if !has_explicit_class_ids {
                set_doc.insert("class_ids", single);
            }
        }
    }
    if let Some(cids) = req.class_ids {
        let mut cleaned: Vec<String> = Vec::new();
        for raw in cids {
            let trimmed = raw.trim();
            if !trimmed.is_empty() && !cleaned.iter().any(|x| x == trimmed) {
                cleaned.push(trimmed.to_string());
            }
        }
        if !cleaned.is_empty() {
            crate::routes::exam_studio::validate_managed_class_ids(&db, &auth.user, &cleaned)
                .await?;
        }
        set_doc.insert("class_ids", &cleaned);
        match cleaned.first() {
            Some(first) => {
                set_doc.insert("class_id", first);
            }
            None => {
                set_doc.insert("class_id", mongodb::bson::Bson::Null);
            }
        }
    }
    if let Some(v) = req.chapter {
        set_doc.insert("chapter", v.trim());
    }
    if let Some(v) = req.difficulty {
        set_doc.insert("difficulty", v.trim().to_ascii_lowercase());
    }
    if let Some(v) = req.organization {
        set_doc.insert("organization", v.trim());
    }
    if let Some(v) = req.school_year {
        set_doc.insert("school_year", v.trim());
    }
    if let Some(v) = req.original_code {
        set_doc.insert("original_code", v.trim());
    }
    if let Some(scores) = req.section_scores {
        let clean_scores = sanitize_section_scores(scores);
        if let Ok(b) = mongodb::bson::to_bson(&clean_scores) {
            set_doc.insert("section_scores", b);
        }
    }
    if let Some(passages) = req.passages {
        if let Ok(b) = mongodb::bson::to_bson(&passages) {
            set_doc.insert("passages", b);
        }
    }
    if let Some(v) = req.duration_minutes {
        set_doc.insert("duration_minutes", v.min(600) as i64); // 0 = Unlimited time!
    }
    if let Some(v) = req.shuffle_questions {
        set_doc.insert("shuffle_questions", v);
    }
    if let Some(v) = req.shuffle_options {
        set_doc.insert("shuffle_options", v);
    }
    if let Some(v) = req.require_login {
        set_doc.insert("require_login", v);
    }
    if let Some(v) = req.show_result_immediately {
        set_doc.insert("show_result_immediately", v);
    }
    if let Some(v) = req.ask_class_name {
        set_doc.insert("ask_class_name", v);
    }
    if let Some(v) = req.max_attempts {
        set_doc.insert("max_attempts", v.min(100) as i64); // 0 = Unlimited
    }
    if let Some(v) = req.is_published {
        set_doc.insert("is_published", v);
    }
    if let Some(v) = req.visibility {
        if let Ok(b) = mongodb::bson::to_bson(&v) {
            set_doc.insert("visibility", b);
        }
    }
    if let Some(v) = req.exam_mode {
        if let Ok(b) = mongodb::bson::to_bson(&v) {
            set_doc.insert("exam_mode", b);
        }
    }
    if let Some(v) = req.review_policy {
        if let Ok(b) = mongodb::bson::to_bson(&v) {
            set_doc.insert("review_policy", b);
        }
    }
    if let Some(cfg) = req.leaderboard_config {
        let norm = cfg.normalized();
        if let Ok(b) = mongodb::bson::to_bson(&norm) {
            set_doc.insert("leaderboard_config", b);
        }
        if let Ok(b) = mongodb::bson::to_bson(&norm.primary_as_legacy_mode()) {
            set_doc.insert("leaderboard_mode", b);
        }
        set_doc.insert("leaderboard_public", norm.enabled);
    } else if req.leaderboard_mode.is_some() || req.leaderboard_public.is_some() {
        let next_mode = req.leaderboard_mode.unwrap_or(existing.leaderboard_mode);
        let next_public = req.leaderboard_public.unwrap_or(existing.leaderboard_public);
        if let Ok(b) = mongodb::bson::to_bson(&next_mode) {
            set_doc.insert("leaderboard_mode", b);
        }
        set_doc.insert("leaderboard_public", next_public);
        let mut synced = existing.effective_leaderboard_config();
        synced.enabled = next_public;
        if req.leaderboard_mode.is_some() {
            let primary = crate::models::LeaderboardCriterion::from_legacy_mode(next_mode);
            let mut order = vec![primary];
            for c in synced.priority_order {
                if c != primary {
                    order.push(c);
                }
            }
            synced.priority_order = order;
        }
        if let Ok(b) = mongodb::bson::to_bson(&synced.normalized()) {
            set_doc.insert("leaderboard_config", b);
        }
    }
    if let Some(pw) = req.access_password {
        if pw.trim().is_empty() {
            set_doc.insert("access_password_hash", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("access_password_hash", hash_exam_password(&pw)?);
        }
    }
    if let Some(v) = req.available_from {
        if v.trim().is_empty() {
            set_doc.insert("available_from", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("available_from", v.trim());
        }
    }
    if let Some(v) = req.available_to {
        if v.trim().is_empty() {
            set_doc.insert("available_to", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("available_to", v.trim());
        }
    }
    if let Some(ac) = req.anti_cheat_config {
        if let Ok(b) = mongodb::bson::to_bson(&ac) {
            set_doc.insert("anti_cheat_config", b);
        }
    }
    if let Some(v) = req.shuffle_true_false_items {
        set_doc.insert("shuffle_true_false_items", v);
    }
    if let Some(sr) = req.scoring_rule {
        if let Ok(b) = mongodb::bson::to_bson(&sr) {
            set_doc.insert("scoring_rule", b);
        }
    }
    let effective_section_scoring = req
        .section_scoring
        .clone()
        .or_else(|| existing.section_scoring.clone());
    if let Some(ref sc) = req.section_scoring {
        if let Ok(b) = mongodb::bson::to_bson(sc) {
            set_doc.insert("section_scoring", b);
        }
    }
    if let Some(v) = req.matrix_id {
        if v.trim().is_empty() {
            set_doc.insert("matrix_id", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("matrix_id", v.trim());
        }
    }
    if let Some(v) = req.dynamic_matrix_enabled {
        set_doc.insert("dynamic_matrix_enabled", v);
    }
    let sanitized_questions_opt = if let Some(qs) = req.questions {
        let mut clean = sanitize_questions(qs)?;
        if let Some(ref sc) = effective_section_scoring {
            crate::scoring::apply_section_scoring(&mut clean, sc)?;
        }
        Some(clean)
    } else if let Some(ref sc) = req.section_scoring {
        let mut clean = existing.questions.clone();
        crate::scoring::apply_section_scoring(&mut clean, sc)?;
        Some(clean)
    } else {
        None
    };

    if req.sub_exam_config.is_some() || sanitized_questions_opt.is_some() {
        let effective_qs = sanitized_questions_opt
            .as_deref()
            .unwrap_or(&existing.questions);
        let mut sub_cfg = req
            .sub_exam_config
            .unwrap_or_else(|| existing.effective_sub_exam_config());
        if sub_cfg.enabled {
            validate_sub_exam_config(effective_qs, &sub_cfg)?;
            if sub_cfg.fixed_questions {
                let valid_existing: Vec<String> = sub_cfg
                    .fixed_question_ids
                    .iter()
                    .filter(|qid| effective_qs.iter().any(|q| &q.id == *qid))
                    .cloned()
                    .collect();
                let target_len = match sub_cfg.mode {
                    SubExamMode::Total => sub_cfg.question_count,
                    SubExamMode::ByGroup => sub_cfg.group_counts.iter().map(|g| g.count).sum(),
                };
                if valid_existing.is_empty() || valid_existing.len() != target_len {
                    let drawn = draw_fresh_sub_exam_questions(effective_qs, &sub_cfg)?;
                    sub_cfg.fixed_question_ids = drawn.into_iter().map(|q| q.id).collect();
                } else {
                    sub_cfg.fixed_question_ids = valid_existing;
                }
            }
        }
        if let Ok(b) = mongodb::bson::to_bson(&sub_cfg) {
            set_doc.insert("sub_exam_config", b);
        }
    }

    if let Some(sanitized) = sanitized_questions_opt {
        let bson_qs = mongodb::bson::to_bson(&sanitized)
            .map_err(|_| AppError::internal("Không thể mã hóa danh sách câu hỏi."))?;
        set_doc.insert("questions", bson_qs);
    }

    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc })
        .await
        .map_err(|e| {
            if is_duplicate_key_error(&e) {
                AppError::conflict_code(
                    "CODE_TAKEN",
                    "Mã đề thi hoặc đường dẫn tùy chỉnh này đã được sử dụng. Vui lòng chọn mã khác.",
                )
            } else {
                AppError::from(e)
            }
        })?;
    let mut updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;

    if let Some(ref pool_req) = req.bounty_pool {
        let pool = fund_exam_bounty_escrow(&state, &db, &auth.user.id, &updated, pool_req).await?;
        updated.bounty_pool = if pool.enabled || pool.total_funded > 0 {
            Some(pool)
        } else {
            updated.bounty_pool
        };
    }

    state.cache.invalidate_exam(&existing.share_code, &existing.id).await;
    state.cache.invalidate_exam(&updated.share_code, &updated.id).await;
    Ok(Json(ExamWriteResponse::from(updated)))
}

/// Owner/Admin action: draw a brand-new fixed question subset for `sub_exam_config`.
pub async fn redraw_fixed_sub_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let mut sub_cfg = exam.effective_sub_exam_config();
    if !sub_cfg.enabled {
        return Err(AppError::bad_request(
            "Vui lòng bật Tạo đề con trước khi rút lại bộ câu cố định.",
        ));
    }
    let drawn = draw_fresh_sub_exam_questions(&exam.questions, &sub_cfg)?;
    let mut section_breakdown: HashMap<String, usize> = HashMap::new();
    for q in &drawn {
        let key = match q.effective_section() {
            ExamSection::PartI => "PART_I",
            ExamSection::PartIi => "PART_II",
            ExamSection::PartIii => "PART_III",
            ExamSection::PartIv => "PART_IV",
        };
        *section_breakdown.entry(key.to_string()).or_insert(0) += 1;
    }
    let fixed_ids: Vec<String> = drawn.iter().map(|q| q.id.clone()).collect();
    sub_cfg.fixed_questions = true;
    sub_cfg.fixed_question_ids = fixed_ids.clone();

    let bson_cfg = mongodb::bson::to_bson(&sub_cfg)
        .map_err(|_| AppError::internal("Không thể mã hóa cấu hình đề con."))?;
    db.collection::<Exam>("exams")
        .update_one(
            doc! { "id": &exam.id },
            doc! { "$set": { "sub_exam_config": bson_cfg, "updated_at": now_iso() } },
        )
        .await?;
    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;

    Ok(Json(json!({
        "ok": true,
        "fixed_question_ids": fixed_ids,
        "count": drawn.len(),
        "total_score": sub_cfg.total_score,
        "section_breakdown": section_breakdown,
    })))
}

#[derive(Deserialize, Default)]
pub struct DeleteExamQuery {
    #[serde(default)]
    pub permanent: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExamDeleteAction {
    SoftDelete,
    AlreadySoftDeleted,
    HardDelete,
}

/// Pure soft-delete vs permanent-delete state guard:
/// - Default (`permanent == false`): transitions active exam to soft-deleted (`deleted_at = now`).
/// - Permanent (`permanent == true`): ONLY allowed if exam is ALREADY soft-deleted; active exams
///   cannot be hard-deleted directly (`409 MUST_SOFT_DELETE_FIRST`).
pub fn evaluate_exam_delete_action(
    is_already_deleted: bool,
    permanent: bool,
) -> AppResult<ExamDeleteAction> {
    if permanent {
        if is_already_deleted {
            Ok(ExamDeleteAction::HardDelete)
        } else {
            Err(AppError::conflict_code(
                "MUST_SOFT_DELETE_FIRST",
                "Chỉ có thể xóa vĩnh viễn đề thi đã được chuyển vào Thùng rác trước đó.",
            ))
        }
    } else if is_already_deleted {
        Ok(ExamDeleteAction::AlreadySoftDeleted)
    } else {
        Ok(ExamDeleteAction::SoftDelete)
    }
}

pub async fn delete_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(q): Query<DeleteExamQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
    let action = evaluate_exam_delete_action(existing.deleted_at.is_some(), q.permanent)?;

    match action {
        ExamDeleteAction::SoftDelete => {
            let refunded_mlc = handle_bounty_on_exam_delete(&state, &db, &existing).await?;
            let now = now_iso();
            db.collection::<Exam>("exams")
                .update_one(
                    doc! { "id": &id },
                    doc! {
                        "$set": {
                            "deleted_at": &now,
                            "deleted_by": &auth.user.id,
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
                "soft_deleted": true,
                "deleted_at": now,
                "refunded_mlc": refunded_mlc,
            })))
        }
        ExamDeleteAction::AlreadySoftDeleted => Ok(Json(json!({
            "ok": true,
            "soft_deleted": true,
            "deleted_at": existing.deleted_at,
        }))),
        ExamDeleteAction::HardDelete => {
            let refunded_mlc = handle_bounty_on_exam_delete(&state, &db, &existing).await?;
            db.collection::<Exam>("exams")
                .delete_one(doc! { "id": &id })
                .await?;
            db.collection::<Submission>("submissions")
                .delete_many(doc! { "exam_id": &id })
                .await?;
            db.collection::<ExamAttempt>("exam_attempts")
                .delete_many(doc! { "exam_id": &id })
                .await?;
            let _ = db
                .collection::<mongodb::bson::Document>("exam_bookmarks")
                .delete_many(doc! { "exam_id": &id })
                .await;
            let _ = db
                .collection::<mongodb::bson::Document>("exam_ratings")
                .delete_many(doc! { "exam_id": &id })
                .await;
            state
                .cache
                .invalidate_exam(&existing.share_code, &existing.id)
                .await;
            Ok(Json(json!({
                "ok": true,
                "permanent": true,
                "deleted": true,
                "refunded_mlc": refunded_mlc,
            })))
        }
    }
}

pub async fn duplicate_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
    if existing.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Không thể nhân bản đề thi đang ở trong Thùng rác. Vui lòng khôi phục trước.",
        ));
    }
    let col = db.collection::<Exam>("exams");
    let share_code = unique_share_code(&col).await?;
    let now = now_iso();

    let mut copy = existing;
    copy.id = Uuid::new_v4().to_string();
    copy.title = format!("{} (Bản sao)", copy.title);
    copy.share_code_normalized = Some(share_code.to_ascii_lowercase());
    copy.custom_slug = None;
    copy.share_code = share_code;
    copy.creator_id = auth.user.id.clone();
    copy.creator_name = auth.user.full_name.clone();
    copy.deleted_at = None;
    copy.deleted_by = None;
    copy.rating_sum = 0;
    copy.rating_count = 0;
    copy.rating_avg = 0.0;
    copy.bookmark_count = 0;
    copy.bounty_pool = None;
    copy.created_at = now.clone();
    copy.updated_at = now;
    copy.questions = copy
        .questions
        .into_iter()
        .map(|mut q| {
            q.id = Uuid::new_v4().to_string();
            q
        })
        .collect();

    col.insert_one(&copy).await?;
    state.cache.invalidate_public_exams().await;
    Ok(Json(copy))
}

// =========================================================================
// PUBLIC EXAM ACCESS, SERVER-TRACKED START & SUBMIT
// =========================================================================

pub async fn featured_exams(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
) -> AppResult<Response> {
    if let Some(cached) = state.cache.featured_exams.get("default").await {
        state.cache.record_hit();
        return Ok(json_response_with_etag(
            &headers,
            &cached,
            CachePolicy::PUBLIC_DISCOVERY,
            Some("HIT"),
        ));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let col = db.collection::<mongodb::bson::Document>("exams");
    // Return lightweight projected public exam cards (omits full `questions[]` array!).
    let pipeline = vec![
        doc! {
            "$match": {
                "is_published": true,
                "deleted_at": null,
                "visibility": { "$in": ["PUBLIC_COMMUNITY", "LINK_ONLY"] }
            }
        },
        doc! { "$sort": { "created_at": -1 } },
        doc! { "$limit": 12_i64 },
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

    let raw_docs = col
        .aggregate(pipeline)
        .await?
        .try_collect::<Vec<mongodb::bson::Document>>()
        .await?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    let mut metas = Vec::with_capacity(raw_docs.len());
    for raw in raw_docs {
        if let Ok(item) = mongodb::bson::from_document::<ExamListItem>(raw) {
            let lb_cfg = item
                .leaderboard_config
                .clone()
                .map(|c| c.normalized())
                .unwrap_or_else(|| {
                    LeaderboardConfig::from_legacy(item.leaderboard_mode, item.leaderboard_public)
                });
            let sub_cfg = item.sub_exam_config.clone().unwrap_or_default();
            let effective_q_count = if sub_cfg.enabled {
                match sub_cfg.mode {
                    SubExamMode::Total => sub_cfg.question_count.min(item.question_count),
                    SubExamMode::ByGroup => sub_cfg
                        .group_counts
                        .iter()
                        .filter(|g| parse_group_id(&g.group_id).is_some())
                        .map(|g| g.count)
                        .sum::<usize>()
                        .min(item.question_count),
                }
            } else {
                item.question_count
            };
            metas.push(PublicExamMeta {
                id: item.id,
                title: item.title,
                description: item.description,
                subject: item.subject,
                grade: item.grade,
                share_code: item.share_code,
                duration_minutes: item.duration_minutes,
                shuffle_questions: item.shuffle_questions,
                shuffle_options: item.shuffle_options,
                shuffle_true_false_items: item.shuffle_true_false_items,
                require_login: item.require_login,
                show_result_immediately: item.show_result_immediately,
                ask_class_name: item.ask_class_name,
                max_attempts: item.max_attempts,
                is_published: item.is_published,
                question_count: effective_q_count,
                questions: Vec::new(),
                passages: Vec::new(),
                organization: item.organization,
                school_year: item.school_year,
                original_code: item.original_code,
                schema_version: item.schema_version,
                visibility: item.visibility,
                exam_mode: item.exam_mode,
                review_policy: item.review_policy,
                leaderboard_mode: lb_cfg.primary_as_legacy_mode(),
                leaderboard_public: lb_cfg.enabled,
                leaderboard_config: lb_cfg,
                sub_exam_enabled: sub_cfg.enabled,
                sub_exam_question_count: effective_q_count,
                sub_exam_total_score: if sub_cfg.enabled {
                    Some(sub_cfg.total_score)
                } else {
                    None
                },
                has_password: item.has_password,
                available_from: item.available_from,
                available_to: item.available_to,
                server_time_ms: now_ms,
                anti_cheat_config: item.anti_cheat_config,
                scoring_rule: item.scoring_rule,
                dynamic_matrix_enabled: item.dynamic_matrix_enabled,
                bounty_pool: item.bounty_pool,
                creator_name: item.creator_name,
            });
        }
    }
    state
        .cache
        .featured_exams
        .insert("default".to_string(), metas.clone())
        .await;
    Ok(json_response_with_etag(
        &headers,
        &metas,
        CachePolicy::PUBLIC_DISCOVERY,
        Some("MISS"),
    ))
}

pub fn exam_to_public_meta(exam: Exam) -> PublicExamMeta {
    // ZERO LEAKAGE: NEVER include correct_index, tf is_true, accepted_answers, explanation, sample_answer, rubric, or password hash!
    let has_password = exam
        .access_password_hash
        .as_deref()
        .map(|s| !s.is_empty())
        .unwrap_or(false);
    let questions = if has_password {
        // Don't even leak question text before password verification!
        Vec::new()
    } else {
        exam.questions
            .iter()
            .map(|q| PublicQuestion {
                id: q.id.clone(),
                content: q.content.clone(),
                options: q.options.clone(),
                topic_tag: q.topic_tag.clone(),
                difficulty: q.difficulty.clone(),
                image_url: q.image_url.clone(),
                media_urls: q.media_urls.clone(),
                passage_id: q.passage_id.clone(),
                question_type: q.question_type,
                section: q.effective_section(),
                points_centi: q.effective_points_centi(),
                true_false_items: q
                    .true_false_items
                    .iter()
                    .map(|it| PublicTrueFalseSubItem {
                        id: it.id.clone(),
                        content: it.content.clone(),
                    })
                    .collect(),
                unit: q.unit.clone(),
                allow_essay_images: q.allow_essay_images,
                cognitive_level: q.cognitive_level,
                chapter: q.chapter.clone(),
                mermaid_diagram: q.mermaid_diagram.clone(),
                interactive_graph: q.interactive_graph.clone(),
                media_blocks: q
                    .media_blocks
                    .iter()
                    .map(|b| b.sanitized_for_exam_take())
                    .collect(),
            })
            .collect()
    };

    let lb_cfg = exam.effective_leaderboard_config();
    let sub_cfg = exam.effective_sub_exam_config();
    let effective_q_count = if sub_cfg.enabled {
        match sub_cfg.mode {
            SubExamMode::Total => sub_cfg.question_count.min(exam.questions.len()),
            SubExamMode::ByGroup => sub_cfg
                .group_counts
                .iter()
                .filter(|g| parse_group_id(&g.group_id).is_some())
                .map(|g| g.count)
                .sum::<usize>()
                .min(exam.questions.len()),
        }
    } else {
        exam.questions.len()
    };

    PublicExamMeta {
        id: exam.id,
        title: exam.title,
        description: exam.description,
        subject: exam.subject,
        grade: exam.grade,
        share_code: exam.share_code,
        duration_minutes: exam.duration_minutes,
        shuffle_questions: exam.shuffle_questions,
        shuffle_options: exam.shuffle_options,
        shuffle_true_false_items: exam.shuffle_true_false_items,
        require_login: exam.require_login,
        show_result_immediately: exam.show_result_immediately,
        ask_class_name: exam.ask_class_name,
        max_attempts: exam.max_attempts,
        is_published: exam.is_published,
        question_count: effective_q_count,
        questions,
        passages: if has_password { Vec::new() } else { exam.passages },
        organization: exam.organization,
        school_year: exam.school_year,
        original_code: exam.original_code,
        schema_version: exam.schema_version,
        visibility: exam.visibility,
        exam_mode: exam.exam_mode,
        review_policy: exam.review_policy,
        leaderboard_mode: lb_cfg.primary_as_legacy_mode(),
        leaderboard_public: lb_cfg.enabled,
        leaderboard_config: lb_cfg,
        sub_exam_enabled: sub_cfg.enabled,
        sub_exam_question_count: effective_q_count,
        sub_exam_total_score: if sub_cfg.enabled { Some(sub_cfg.total_score) } else { None },
        has_password,
        available_from: exam.available_from,
        available_to: exam.available_to,
        server_time_ms: chrono::Utc::now().timestamp_millis(),
        anti_cheat_config: exam.anti_cheat_config,
        scoring_rule: exam.scoring_rule,
        dynamic_matrix_enabled: exam.dynamic_matrix_enabled,
        bounty_pool: exam
            .bounty_pool
            .filter(|bp| bp.enabled || bp.total_funded > 0),
        creator_name: exam.creator_name,
    }
}

/// Loads an exam by legacy 4-6 char code, new 8-12 char code, OR unlimited custom slug (case-insensitive).
pub async fn load_exam_by_code_cached(state: &AppState, db: &mongodb::Database, raw_code: &str) -> AppResult<Exam> {
    let trimmed = raw_code.trim();
    if trimmed.is_empty() {
        return Err(AppError::not_found("Không tìm thấy đề thi với mã này."));
    }
    let lower = trimmed.to_ascii_lowercase();
    let upper = trimmed.to_ascii_uppercase();
    let normalized = normalize_custom_code(trimmed).unwrap_or_else(|_| lower.clone());

    if let Some(cached) = state.cache.exams_by_code.get(&normalized).await {
        state.cache.record_hit();
        if cached.deleted_at.is_some() {
            return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
        }
        return Ok(cached);
    }
    state.cache.record_miss();

    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! {
            "$or": [
                { "share_code_normalized": &normalized },
                { "share_code_normalized": &lower },
                { "share_code": trimmed },
                { "share_code": &upper },
                { "share_code": &lower },
                { "custom_slug": &normalized },
                { "custom_slug": trimmed },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi với mã này."))?;

    if exam.deleted_at.is_some() {
        return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
    }

    state
        .cache
        .exams_by_code
        .insert(normalized, exam.clone())
        .await;
    Ok(exam)
}

pub async fn get_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
) -> AppResult<Response> {
    let raw = share_code.trim();
    let cache_key = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    let db = state.db.get().await?;
    let mut exam = load_exam_by_code_cached(&state, &db, raw).await?;
    // Lazy settlement trigger if exam closeAt passed with an active bounty pool
    if maybe_lazy_settle_exam_bounty(&state, &db, &exam).await {
        if let Ok(reloaded) = load_exam_by_code_cached(&state, &db, raw).await {
            exam = reloaded;
        }
    }
    if exam.visibility == Visibility::Private {
        let allowed = opt_auth
            .0
            .as_ref()
            .map(|u| crate::access::can_manage_exam(&exam, u))
            .unwrap_or(false);
        if !allowed {
            return Err(AppError::forbidden(
                "EXAM_PRIVATE",
                "Đề thi này đang ở chế độ riêng tư.",
            ));
        }
        let meta = exam_to_public_meta(exam);
        return Ok(json_response_with_etag(
            &headers,
            &meta,
            CachePolicy::PRIVATE_REVALIDATE,
            Some("BYPASS"),
        ));
    }
    if let Some(cached) = state.cache.public_exams.get(&cache_key).await {
        state.cache.record_hit();
        return Ok(json_response_with_etag(
            &headers,
            &cached,
            CachePolicy::PUBLIC_FAST,
            Some("HIT"),
        ));
    }
    state.cache.record_miss();

    let meta = exam_to_public_meta(exam);
    state.cache.public_exams.insert(cache_key, meta.clone()).await;

    Ok(json_response_with_etag(
        &headers,
        &meta,
        CachePolicy::PUBLIC_FAST,
        Some("MISS"),
    ))
}

pub async fn start_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
    Json(req): Json<StartExamRequest>,
) -> AppResult<Json<StartExamResponse>> {
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, share_code.trim()).await?;
    start_exam_inner(&state, &db, exam, opt_auth, headers, req).await
}

pub async fn start_exam_inner(
    state: &AppState,
    db: &mongodb::Database,
    exam: Exam,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    req: StartExamRequest,
) -> AppResult<Json<StartExamResponse>> {
    if exam.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Đề thi này đã bị xóa.",
        ));
    }
    if !exam.is_published {
        return Err(AppError::forbidden(
            "EXAM_CLOSED",
            "Đề thi hiện đang tạm đóng.",
        ));
    }

    // Strict login enforcement ONLY when `exam.require_login == true`!
    if exam.require_login && opt_auth.0.is_none() {
        return Err(AppError::unauthorized(
            "Đề thi này yêu cầu đăng nhập tài khoản học tập để bắt đầu làm bài.",
        ));
    }

    if exam.visibility == Visibility::Private {
        let allowed = opt_auth
            .0
            .as_ref()
            .map(|u| crate::access::can_manage_exam(&exam, u))
            .unwrap_or(false);
        if !allowed {
            return Err(AppError::forbidden(
                "EXAM_PRIVATE",
                "Đề thi này đang ở chế độ riêng tư.",
            ));
        }
    }

    // Password protection check (zero leakage; verified via room token JWT)
    if let Some(pw_hash) = exam.access_password_hash.as_deref().filter(|s| !s.is_empty()) {
        let _ = pw_hash;
        let token = req
            .room_token
            .as_deref()
            .map(str::to_string)
            .or_else(|| extract_room_token(&headers));
        let ok = token
            .as_deref()
            .map(|t| verify_exam_room_token(t, &exam.id, &state.config.jwt_secret))
            .unwrap_or(false);
        if !ok {
            return Err(AppError::forbidden(
                "PASSWORD_REQUIRED",
                "Đề thi yêu cầu mật khẩu phòng thi. Vui lòng nhập mật khẩu trước khi bắt đầu.",
            ));
        }
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    check_exam_schedule(
        exam.available_from.as_deref(),
        exam.available_to.as_deref(),
        now_ms,
        false,
    )?;

    let class_name = req.class_name.trim().to_string();
    if exam.ask_class_name && class_name.is_empty() {
        return Err(AppError::validation(
            "CLASS_REQUIRED",
            "Vui lòng nhập tên lớp trước khi bắt đầu làm bài.",
        ));
    }

    let (student_id, guest_sid, guest_signed_token, student_name, actor_key) =
        if let Some(ref user) = opt_auth.0 {
            let sname = if !req.student_name.trim().is_empty() {
                req.student_name.trim().to_string()
            } else {
                user.full_name.clone()
            };
            (
                Some(user.id.clone()),
                None,
                None,
                sname,
                user.id.clone(),
            )
        } else {
            let sname = req.student_name.trim().to_string();
            if sname.is_empty() {
                return Err(AppError::validation(
                    "GUEST_NAME_REQUIRED",
                    "Vui lòng nhập Họ và tên để bắt đầu làm bài.",
                ));
            }
            // Reuse verified existing guest session for this exam if present, or mint fresh HMAC-SHA256 token
            let existing_sid = extract_guest_token(&headers)
                .and_then(|tok| {
                    verify_guest_session(
                        &tok,
                        Some(&exam.id),
                        chrono::Utc::now().timestamp(),
                        &state.config.guest_session_secret,
                    )
                    .ok()
                })
                .map(|c| c.sid);
            let sid = existing_sid.unwrap_or_else(|| format!("gs_{}", Uuid::new_v4()));
            let now_sec = chrono::Utc::now().timestamp();
            let claims = GuestSessionClaims {
                sid: sid.clone(),
                exam_id: exam.id.clone(),
                guest_name: sname.clone(),
                guest_class: class_name.clone(),
                exp: now_sec + GUEST_SESSION_TTL_SECONDS,
            };
            let signed = sign_guest_session(&claims, &state.config.guest_session_secret)?;
            (None, Some(sid.clone()), Some(signed), sname, sid)
        };

    // Enforce max_attempts (0 = Unlimited!) for both logged-in users and guests
    let subs_col = db.collection::<Submission>("submissions");
    let prior_attempts = if let Some(ref uid) = student_id {
        subs_col
            .count_documents(doc! { "exam_id": &exam.id, "student_id": uid })
            .await?
    } else if let Some(ref gsid) = guest_sid {
        subs_col
            .count_documents(doc! { "exam_id": &exam.id, "guest_session_id": gsid })
            .await?
    } else {
        0
    };
    check_max_attempts(exam.max_attempts, prior_attempts)?;

    let attempt_id = Uuid::new_v4().to_string();
    let attempt_seed = format!("{}:{}:{}", exam.id, actor_key, attempt_id);

    // Resolve question pool: Dynamic Matrix OR Seeded Fisher-Yates Sub-Exam OR full parent exam
    let mut sub_exam_code = exam.sub_exam_code.clone();
    let sub_cfg = exam.effective_sub_exam_config();
    let pool_questions: Vec<Question> = if exam.dynamic_matrix_enabled {
        if let Some(ref matrix_id) = exam.matrix_id {
            if let Some(matrix) = db
                .collection::<ExamMatrix>("exam_matrices")
                .find_one(doc! { "id": matrix_id })
                .await?
            {
                let mut bank_pool: Vec<Question> = exam.questions.clone();
                if !matrix.bank_ids.is_empty() {
                    let bank_items = db
                        .collection::<QuestionBankItem>("question_bank")
                        .find(doc! { "bank_id": { "$in": &matrix.bank_ids } })
                        .await?
                        .try_collect::<Vec<_>>()
                        .await?;
                    bank_pool.extend(bank_items.into_iter().map(bank_item_to_question));
                }
                sub_exam_code = Some(format!("DYN-{}", generate_short_code(4)));
                sample_questions_by_matrix(&bank_pool, &matrix.rules)?
            } else {
                exam.questions.clone()
            }
        } else {
            exam.questions.clone()
        }
    } else if sub_cfg.enabled {
        let (drawn, newly_fixed_ids) =
            draw_sub_exam_questions_seeded(&exam.questions, &sub_cfg, &attempt_seed)?;
        if let Some(new_ids) = newly_fixed_ids {
            // Atomically persist newly drawn fixed IDs only if still empty
            let _ = db
                .collection::<Exam>("exams")
                .update_one(
                    doc! { "id": &exam.id, "sub_exam_config.fixed_question_ids": [] },
                    doc! { "$set": { "sub_exam_config.fixed_question_ids": &new_ids, "updated_at": now_iso() } },
                )
                .await;
            state.cache.invalidate_exam(&exam.share_code, &exam.id).await;
        }
        if sub_exam_code.is_none() {
            sub_exam_code = Some(format!("SUB-{}", generate_short_code(4)));
        }
        drawn
    } else {
        exam.questions.clone()
    };

    let available_to_ms = parse_iso_ms(exam.available_to.as_deref());
    let snapshot = build_attempt_snapshot_seeded(
        &attempt_id,
        &exam,
        &pool_questions,
        sub_exam_code.clone(),
        available_to_ms,
        now_ms,
        &attempt_seed,
    );

    // Persist non-expiring immutable snapshot FIRST
    db.collection::<AttemptSnapshot>("attempt_snapshots")
        .insert_one(&snapshot)
        .await?;

    let started_questions: Vec<StartedQuestion> = snapshot
        .questions
        .iter()
        .map(snapshot_q_to_started)
        .collect();
    let q_order: Vec<usize> = (0..snapshot.questions.len()).collect();
    let option_orders: Vec<Vec<usize>> = snapshot
        .questions
        .iter()
        .map(|q| q.option_order.clone())
        .collect();

    // duration_minutes == 0 means UNLIMITED time: expires_at_ms = None (stored as 0 in ExamAttempt).
    let expires_at_ms_opt = if exam.duration_minutes == 0 {
        None
    } else {
        Some(now_ms + (exam.duration_minutes as i64) * 60 * 1000)
    };
    let attempt = ExamAttempt {
        attempt_id: attempt_id.clone(),
        exam_id: exam.id.clone(),
        share_code: exam.share_code.clone(),
        student_id,
        guest_session_id: guest_sid,
        attempt_seed: attempt_seed.clone(),
        student_name,
        class_name,
        question_order: q_order,
        option_orders,
        started_at_ms: now_ms,
        expires_at_ms: expires_at_ms_opt.unwrap_or(0),
        submitted: false,
        exam_mode: exam.exam_mode,
        sub_exam_code: sub_exam_code.clone(),
        snapshot_id: Some(attempt_id.clone()),
        draft_answers: Vec::new(),
        draft_timings: Vec::new(),
        draft_updated_at_ms: None,
        cheat_violation_count: 0,
        created_at: BsonDateTime::now(),
    };

    db.collection::<ExamAttempt>("exam_attempts")
        .insert_one(attempt)
        .await?;

    Ok(Json(StartExamResponse {
        attempt_id,
        exam_id: exam.id,
        title: exam.title,
        duration_minutes: exam.duration_minutes,
        started_at_ms: now_ms,
        expires_at_ms: expires_at_ms_opt,
        server_time_ms: now_ms,
        show_result_immediately: exam.show_result_immediately,
        exam_mode: exam.exam_mode,
        review_policy: exam.review_policy,
        sub_exam_code,
        section_order: snapshot.section_order,
        hide_group_titles: snapshot.hide_group_titles,
        restart_numbering_per_part: snapshot.restart_numbering_per_part,
        total_score_centi: snapshot.total_score_centi,
        anti_cheat_config: exam.anti_cheat_config,
        passages: snapshot.passages,
        questions: started_questions,
        guest_session_id: guest_signed_token,
        attempt_seed,
    }))
}

pub fn snapshot_q_to_started(q: &crate::models::QuestionSnapshot) -> StartedQuestion {
    let shuffled_opts = if q.question_type == QuestionType::McqSingle {
        q.option_order
            .iter()
            .filter_map(|&idx| q.options.get(idx).cloned())
            .collect()
    } else {
        Vec::new()
    };
    let shuffled_tf: Vec<PublicTrueFalseSubItem> = if q.question_type == QuestionType::TrueFalseGroup {
        let ord: Vec<usize> = if q.sub_item_order.len() == q.true_false_items.len() {
            q.sub_item_order.clone()
        } else {
            (0..q.true_false_items.len()).collect()
        };
        ord.into_iter()
            .filter_map(|idx| {
                q.true_false_items.get(idx).map(|it| PublicTrueFalseSubItem {
                    id: it.id.clone(),
                    content: it.content.clone(),
                })
            })
            .collect()
    } else {
        Vec::new()
    };
    StartedQuestion {
        id: q.id.clone(),
        section: q.section,
        question_type: q.question_type,
        content: q.content.clone(),
        options: shuffled_opts,
        option_order: q.option_order.clone(),
        true_false_items: shuffled_tf,
        sub_item_order: q.sub_item_order.clone(),
        unit: q.unit.clone(),
        allow_essay_images: q.allow_essay_images,
        points_centi: q.points_centi,
        topic_tag: q.topic_tag.clone(),
        chapter: q.chapter.clone(),
        difficulty: q.difficulty.clone(),
        image_url: q.image_url.clone(),
        media_urls: q.media_urls.clone(),
        passage_id: q.passage_id.clone(),
        mermaid_diagram: q.mermaid_diagram.clone(),
        interactive_graph: q.interactive_graph.clone(),
        media_blocks: q
            .media_blocks
            .iter()
            .map(|b| b.sanitized_for_exam_take())
            .collect(),
    }
}

pub fn bank_item_to_question(b: QuestionBankItem) -> Question {
    Question {
        id: b.id,
        content: b.content,
        options: b.options,
        correct_index: b.correct_index,
        explanation: b.explanation,
        topic_tag: b.topic_tag,
        difficulty: b.difficulty,
        image_url: b.image_url,
        media_urls: b.media_urls,
        passage_id: b.passage_id,
        question_type: b.question_type,
        section: b.section,
        points_centi: b.points_centi,
        scoring_rule: b.scoring_rule,
        pinned_option_indices: b.pinned_option_indices,
        true_false_items: b.true_false_items,
        accepted_answers: b.accepted_answers,
        numeric_tolerance: b.numeric_tolerance,
        unit: b.unit,
        sample_answer: b.sample_answer,
        rubric_criteria: b.rubric_criteria,
        rounding_step_centi: b.rounding_step_centi,
        allow_essay_images: b.allow_essay_images,
        cognitive_level: b.cognitive_level,
        chapter: b.chapter,
        tags: b.tags,
        hint: b.hint,
        mermaid_diagram: b.mermaid_diagram,
        interactive_graph: b.interactive_graph,
        media_blocks: b.media_blocks,
        explanation_media_blocks: b.explanation_media_blocks,
    }
}

pub async fn submit_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
    Json(req): Json<SubmitExamRequest>,
) -> AppResult<Json<SubmitExamResponse>> {
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, share_code.trim()).await?;

    // Verify ownership BEFORE locking attempt (supports BOTH authenticated users and HMAC-verified guests!)
    let attempts_col = db.collection::<ExamAttempt>("exam_attempts");
    let pre_attempt = attempts_col
        .find_one(doc! {
            "attempt_id": req.attempt_id.trim(),
            "exam_id": &exam.id,
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;

    let is_authorized = if let Some(ref user) = opt_auth.0 {
        user.role == Role::Admin || pre_attempt.student_id.as_deref() == Some(user.id.as_str())
    } else {
        false
    };
    let verified_guest_sid = if !is_authorized {
        extract_guest_token(&headers)
            .and_then(|tok| {
                verify_guest_session(
                    &tok,
                    Some(&exam.id),
                    chrono::Utc::now().timestamp(),
                    &state.config.guest_session_secret,
                )
                .ok()
            })
            .filter(|claims| {
                pre_attempt.guest_session_id.as_deref() == Some(claims.sid.as_str())
            })
            .map(|claims| claims.sid)
    } else {
        None
    };

    if !is_authorized && verified_guest_sid.is_none() {
        return Err(AppError::forbidden(
            "ATTEMPT_FORBIDDEN",
            "Bạn không có quyền nộp phiên làm bài này.",
        ));
    }

    // Atomically lock attempt so double-submit race conditions are impossible
    let attempt = attempts_col
        .find_one_and_update(
            doc! {
                "attempt_id": req.attempt_id.trim(),
                "exam_id": &exam.id,
                "submitted": false
            },
            doc! { "$set": { "submitted": true } },
        )
        .await?
        .ok_or_else(|| {
            AppError::conflict("Phiên làm bài không hợp lệ hoặc đã được nộp trước đó.")
        })?;

    // Enforce server-side timer & schedule window with 15s grace window for network latency.
    // When `duration_minutes == 0` (or `expires_at_ms <= 0`): NEVER expire, NEVER mark late, NEVER clamp!
    let now_ms = chrono::Utc::now().timestamp_millis();
    check_exam_schedule(
        exam.available_from.as_deref(),
        exam.available_to.as_deref(),
        now_ms,
        true,
    )?;
    let is_unlimited_time = exam.duration_minutes == 0 || attempt.expires_at_ms <= 0;
    let elapsed_ms = (now_ms - attempt.started_at_ms).max(0) as u64;
    let (is_late, duration_ms) = if is_unlimited_time {
        (false, elapsed_ms)
    } else {
        let late = now_ms > attempt.expires_at_ms + 15_000;
        let max_ms = ((exam.duration_minutes as u64) * 60 + 15) * 1000;
        (late, elapsed_ms.min(max_ms))
    };
    let time_spent_seconds = duration_ms / 1000;

    // Grade against immutable AttemptSnapshot (never mutated parent exam!)
    let snapshot_opt = db
        .collection::<AttemptSnapshot>("attempt_snapshots")
        .find_one(doc! { "attempt_id": &attempt.attempt_id })
        .await?;
    let snapshot = match snapshot_opt {
        Some(s) => s,
        None => build_attempt_snapshot_for_user(
            &attempt.attempt_id,
            &exam,
            &exam.questions,
            attempt.sub_exam_code.clone(),
            parse_iso_ms(exam.available_to.as_deref()),
            attempt.started_at_ms,
            opt_auth.0.as_ref().map(|u| u.id.as_str()),
        ),
    };

    let has_healthy_ai = state.gemini.summary().await.healthy > 0;
    let effective_answers = if req.answers.is_empty() && !attempt.draft_answers.is_empty() {
        attempt.draft_answers.clone()
    } else {
        req.answers.clone()
    };
    let graded = grade_snapshot(&snapshot, &effective_answers, &HashMap::new(), has_healthy_ai);

    // Attach cheat logs collected during this attempt
    let cheat_logs = db
        .collection::<crate::models::CheatLogEntry>("cheat_logs")
        .find(doc! { "attempt_id": &attempt.attempt_id })
        .sort(doc! { "timestamp_ms": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await
        .unwrap_or_default();

    let student_id = attempt
        .student_id
        .clone()
        .or_else(|| opt_auth.0.as_ref().map(|u| u.id.clone()));
    let guest_session_id = if student_id.is_none() {
        attempt.guest_session_id.clone().or(verified_guest_sid)
    } else {
        None
    };
    let is_guest_submission = student_id.is_none();

    let student_name = if !req.student_name.trim().is_empty() {
        req.student_name.trim().to_string()
    } else if !attempt.student_name.trim().is_empty() {
        attempt.student_name.clone()
    } else if let Some(ref user) = opt_auth.0 {
        user.full_name.clone()
    } else {
        "Thí sinh".to_string()
    };
    let class_name = if !req.class_name.trim().is_empty() {
        req.class_name.trim().to_string()
    } else {
        attempt.class_name.clone()
    };

    let submission_id = Uuid::new_v4().to_string();
    let submission = Submission {
        id: submission_id.clone(),
        exam_id: exam.id.clone(),
        attempt_id: Some(attempt.attempt_id.clone()),
        exam_title: exam.title.clone(),
        subject: exam.subject.clone(),
        share_code: exam.share_code.clone(),
        student_id: student_id.clone(),
        guest_session_id: guest_session_id.clone(),
        student_name: student_name.clone(),
        class_name,
        answers: effective_answers,
        question_timings: req.question_timings,
        score: graded.score,
        correct_count: graded.correct_count,
        total_questions: graded.total_questions,
        time_spent_seconds,
        tab_switch_count: req.tab_switch_count.max(attempt.cheat_violation_count),
        is_late,
        client_id: None,
        submitted_at: now_iso(),
        schema_version: snapshot.schema_version,
        total_score_centi: Some(graded.total_score_centi),
        max_score_centi: Some(graded.max_score_centi),
        duration_ms,
        submitted_at_ms: now_ms,
        status: graded.status,
        graded_by: graded.graded_by,
        exam_mode: snapshot.exam_mode,
        sub_exam_code: snapshot.sub_exam_code.clone(),
        snapshot_id: Some(attempt.attempt_id.clone()),
        question_ids: snapshot.questions.iter().map(|q| q.id.clone()).collect(),
        total_score_snapshot: Some(centi_to_points(graded.max_score_centi)),
        section_scores: graded.section_scores.clone(),
        question_results: graded.details.clone(),
        cheat_logs,
    };

    db.collection::<Submission>("submissions")
        .insert_one(&submission)
        .await?;

    // IMMEDIATE synchronous cache invalidation so freshly submitted scores appear instantly on Leaderboard!
    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;

    // Authoritative server-side MLC Score Reward + Top-1 Milestone Bounty (logged-in accounts ONLY)
    let mlc_reward = if let Some(ref sid) = student_id {
        match process_exam_submission_rewards(
            &state,
            &db,
            &exam,
            sid,
            &student_name,
            &submission_id,
            graded.total_score_centi,
            graded.max_score_centi,
            time_spent_seconds,
            graded.total_questions,
        )
        .await
        {
            Ok(outcome) => Some(outcome),
            Err(err) => {
                tracing::warn!(error = ?err, exam_id = %exam.id, user_id = %sid, "Exam MLC reward processing failed");
                None
            }
        }
    } else {
        Some(SubmitMlcOutcome {
            score_awarded_mlc: 0,
            top1_bounty_mlc: 0,
            total_awarded_mlc: 0,
            is_personal_best: false,
            reached_rank: None,
            daily_cap: state.config.mlc_daily_cap,
            daily_remaining: state.config.mlc_daily_cap,
            reason: "GUEST_NO_REWARD".to_string(),
            wallet_balance: None,
        })
    };

    // Non-blocking background AI essay grading (only when healthy Gemini key exists!)
    if has_healthy_ai {
        for qid in &graded.pending_essay_question_ids {
            state.worker.try_send(BgJob::GradeEssay {
                submission_id: submission_id.clone(),
                attempt_id: attempt.attempt_id.clone(),
                question_id: qid.clone(),
            });
        }
    }

    if let Some(ref sid) = student_id {
        state.worker.try_send(BgJob::RecordMistakes {
            submission_id: submission_id.clone(),
            attempt_id: attempt.attempt_id.clone(),
        });
        let _ = crate::routes::quests::record_quest_action(
            &db,
            &state.realtime,
            sid,
            "exam_submit",
            1,
        )
        .await;
    }

    state.worker.try_send(BgJob::InvalidateLeaderboard {
        exam_id: exam.id.clone(),
    });
    state.worker.try_send(BgJob::RecomputeExamStats {
        exam_id: exam.id.clone(),
    });
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "EXAM_SUBMITTED".to_string(),
        message: format!(
            "{} nộp đề {} ({:.2}/{:.2})",
            submission.student_name,
            exam.share_code,
            graded.score,
            graded.max_score_centi as f64 / 100.0
        ),
        actor: Some(submission.student_name.clone()),
    });

    // Enforce review_policy strictly!
    let effective_policy = if !exam.show_result_immediately && exam.review_policy == ReviewPolicy::ImmediateFull {
        ReviewPolicy::ScoreOnly
    } else {
        exam.review_policy
    };
    let access = evaluate_review_access(effective_policy, snapshot.available_to_ms, now_ms);

    match access {
        ReviewAccessLevel::Full => Ok(Json(SubmitExamResponse {
            submission_id,
            show_result_immediately: true,
            review_policy: effective_policy,
            review_access: "FULL".to_string(),
            review_available_at: exam.available_to.clone(),
            status: graded.status,
            score: Some(graded.score),
            total_score_centi: Some(graded.total_score_centi),
            max_score_centi: Some(graded.max_score_centi),
            correct_count: Some(graded.correct_count),
            total_questions: graded.total_questions,
            time_spent_seconds,
            duration_ms,
            tab_switch_count: submission.tab_switch_count,
            is_late,
            message: if graded.has_pending_essay {
                if has_healthy_ai {
                    "Đã nộp bài! Các câu tự luận đang được AI chấm ngầm theo rubric."
                        .to_string()
                } else {
                    "Đã nộp bài! Câu tự luận đang chờ giáo viên chấm tay."
                        .to_string()
                }
            } else if is_late {
                "Bài làm đã được ghi nhận (nộp quá giờ nhẹ).".to_string()
            } else {
                "Nộp bài thành công!".to_string()
            },
            section_scores: Some(graded.section_scores),
            details: Some(
                graded
                    .details
                    .iter()
                    .map(serialize_rich_submission_detail)
                    .collect(),
            ),
            diagnostic_report: Some(compute_diagnostic_gap_report(
                &graded.details,
                &submission.question_timings,
                duration_ms,
            )),
            mlc_reward,
            is_guest_submission,
        })),
        ReviewAccessLevel::ScoreOnly => Ok(Json(SubmitExamResponse {
            submission_id,
            show_result_immediately: false,
            review_policy: effective_policy,
            review_access: "SCORE_ONLY".to_string(),
            review_available_at: exam.available_to.clone(),
            status: graded.status,
            score: Some(graded.score),
            total_score_centi: Some(graded.total_score_centi),
            max_score_centi: Some(graded.max_score_centi),
            correct_count: Some(graded.correct_count),
            total_questions: graded.total_questions,
            time_spent_seconds,
            duration_ms,
            tab_switch_count: submission.tab_switch_count,
            is_late,
            message: if effective_policy == ReviewPolicy::AfterDeadline {
                "Đã nộp bài! Đáp án chi tiết sẽ mở sau khi hết thời gian thi.".to_string()
            } else {
                "Đã nộp bài! Đề thi chỉ hiển thị điểm số và phân tích phần.".to_string()
            },
            section_scores: Some(graded.section_scores),
            details: None,
            diagnostic_report: None,
            mlc_reward,
            is_guest_submission,
        })),
        ReviewAccessLevel::Disabled => Ok(Json(SubmitExamResponse {
            submission_id,
            show_result_immediately: false,
            review_policy: effective_policy,
            review_access: "DISABLED".to_string(),
            review_available_at: None,
            status: graded.status,
            score: None,
            total_score_centi: None,
            max_score_centi: None,
            correct_count: None,
            total_questions: graded.total_questions,
            time_spent_seconds,
            duration_ms,
            tab_switch_count: submission.tab_switch_count,
            is_late,
            message: "Đã nộp bài thành công! Giáo viên đã tắt tính năng xem lại bài.".to_string(),
            section_scores: None,
            details: None,
            diagnostic_report: None,
            mlc_reward,
            is_guest_submission,
        })),
    }
}

// =========================================================================
// LEADERBOARD, ANALYTICS, CSV EXPORT, STUDENT HISTORY & AI EXPLAIN
// =========================================================================

pub async fn get_leaderboard(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;

    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "total_score_centi": -1, "duration_ms": 1, "submitted_at_ms": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let lb = build_azota_leaderboard_v2(
        &subs,
        &exam.effective_leaderboard_config(),
        None,
        None,
        Some(&auth.user.id),
    );

    Ok((
        StatusCode::OK,
        [(header::HeaderName::from_static("x-cache"), "MISS")],
        Json(lb.entries),
    )
        .into_response())
}

pub async fn get_analytics(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    // Project out redundant heavy nested payloads (per-submission cheat_logs, repeated options/explanations/diagrams)
    // while preserving essay_text / essay_media_ids / essay_grading for the teacher Essay Grading Queue.
    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .projection(doc! {
            "cheat_logs": 0,
            "question_ids": 0,
            "answers.essay_text": 0,
            "answers.essay_media_ids": 0,
            "question_results.options": 0,
            "question_results.explanation": 0,
            "question_results.sample_answer": 0,
            "question_results.true_false_items": 0,
            "question_results.mermaid_diagram": 0,
            "question_results.interactive_graph": 0,
        })
        .sort(doc! { "submitted_at_ms": -1 })
        .limit(2000)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let analytics = compute_analytics(&exam.questions, &subs);
    let lb_cfg = exam.effective_leaderboard_config();
    let azota_lb = build_azota_leaderboard_v2(&subs, &lb_cfg, None, None, Some(&auth.user.id));
    let all_details: Vec<SubmissionDetail> = subs.iter().flat_map(|s| s.question_results.clone()).collect();
    let (cognitive_breakdown, topic_breakdown) = build_cognitive_and_topic_breakdown(&all_details);
    let cheat_logs = db
        .collection::<crate::models::CheatLogEntry>("cheat_logs")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "timestamp_ms": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await
        .unwrap_or_default();

    Ok(Json(json!({
        "exam_id": exam.id,
        "title": exam.title,
        "share_code": exam.share_code,
        "leaderboard_mode": lb_cfg.primary_as_legacy_mode(),
        "leaderboard_config": lb_cfg,
        "sub_exam_config": exam.sub_exam_config,
        "total_submissions": analytics.total_submissions,
        "mean": analytics.mean,
        "median": analytics.median,
        "min": analytics.min,
        "max": analytics.max,
        "histogram": analytics.histogram,
        "item_analysis": analytics.item_analysis,
        "most_missed_questions": analytics.most_missed_questions,
        "leaderboard": azota_lb.entries,
        "cognitive_breakdown": cognitive_breakdown,
        "topic_breakdown": topic_breakdown,
        "cheat_logs": cheat_logs,
        "submissions": subs,
    })))
}

pub async fn export_csv(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .projection(doc! {
            "answers": 0,
            "question_results": 0,
            "question_timings": 0,
            "cheat_logs": 0,
            "question_ids": 0,
            "section_scores": 0,
        })
        .sort(doc! { "total_score_centi": -1, "duration_ms": 1, "submitted_at_ms": 1 })
        .limit(5000)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let azota_lb = build_azota_leaderboard_v2(
        &subs,
        &exam.effective_leaderboard_config(),
        None,
        None,
        Some(&auth.user.id),
    );
    let leaderboard: Vec<crate::analytics::LeaderboardEntry> = azota_lb
        .entries
        .into_iter()
        .map(|e| crate::analytics::LeaderboardEntry {
            submission_id: e.submission_id,
            name: e.name,
            class_name: e.class_name,
            score: e.score,
            correct_count: e.correct_count,
            total_questions: e.total_questions,
            time_spent_seconds: e.time_spent_seconds,
            tab_switch_count: e.tab_switch_count,
            is_late: e.is_late,
            submitted_at: e.submitted_at,
            rank: e.rank,
        })
        .collect();
    let csv = crate::analytics::export_submissions_csv(&exam.title, &leaderboard);
    let file_name = format!("bang-diem-{}.csv", exam.share_code);

    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8".to_string()),
            (
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{file_name}\""),
            ),
        ],
        csv,
    )
        .into_response())
}

pub async fn my_submissions(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<MySubmissionsQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let col = db.collection::<Submission>("submissions");
    let filter = doc! { "student_id": &auth.user.id };

    if let Some(raw_page) = q.page {
        let page = raw_page.max(1);
        let limit = q.limit.unwrap_or(20).clamp(1, 100) as u64;
        let skip = (page - 1).saturating_mul(limit);
        let total = col.count_documents(filter.clone()).await?;
        let mut find = col
            .find(filter)
            .sort(doc! { "submitted_at_ms": -1, "submitted_at": -1 })
            .skip(skip)
            .limit(limit as i64);
        if q.summary.unwrap_or(false) {
            find = find.projection(doc! {
                "question_results": 0,
                "answers": 0,
                "question_timings": 0,
                "cheat_logs": 0
            });
        }
        let subs = find.await?.try_collect::<Vec<_>>().await?;
        return Ok(Json(PageResponse::new(subs, page, limit, total)).into_response());
    }

    let limit = q.limit.unwrap_or(200).clamp(1, 200);
    let mut find = col
        .find(filter)
        .sort(doc! { "submitted_at": -1 })
        .limit(limit);
    if q.summary.unwrap_or(false) {
        find = find.projection(doc! {
            "question_results": 0,
            "answers": 0,
            "question_timings": 0,
            "cheat_logs": 0
        });
    }
    let subs = find.await?.try_collect::<Vec<_>>().await?;
    Ok(Json(subs).into_response())
}

fn build_explain_prompt_and_cache_key(req: &ExplainQuestionRequest) -> (String, String, String) {
    let qtype = req.question_type.unwrap_or_else(|| {
        if !req.statements.is_empty() || !req.true_false_items.is_empty() {
            QuestionType::TrueFalseGroup
        } else if !req.accepted_answers.is_empty() || req.user_short_answer.is_some() || req.short_answer.is_some() {
            QuestionType::ShortAnswer
        } else if req.essay_text.is_some() || req.sample_answer.is_some() {
            QuestionType::Essay
        } else {
            QuestionType::McqSingle
        }
    });

    let (body_block, ans_tag, fallback_hint) = match qtype {
        QuestionType::McqSingle => {
            let opts_text = req
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| format!("{}. {}", (b'A' + (i.min(25) as u8)) as char, o))
                .collect::<Vec<_>>()
                .join("\n");
            let sel_str = req
                .selected_index
                .map(|i| format!("{}", (b'A' + (i.min(25) as u8)) as char))
                .or_else(|| req.user_answer.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string))
                .unwrap_or_else(|| "Chưa chọn".to_string());
            let cor_str = req
                .correct_index
                .map(|i| format!("{}", (b'A' + (i.min(25) as u8)) as char))
                .or_else(|| req.correct_answer.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string))
                .unwrap_or_else(|| "Chưa rõ".to_string());
            let body = format!(
                "Dạng câu hỏi: Phần I — Trắc nghiệm nhiều lựa chọn\nĐáp án học sinh chọn: {sel_str}\nĐáp án đúng: {cor_str}\nNội dung:\n{}\n{}",
                req.question_content, opts_text
            );
            let fb = format!(
                "Đáp án đúng là **{}**{}. Hãy đọc kỹ từ khóa trọng tâm và loại trừ các phương án nhiễu.",
                cor_str,
                req.correct_index
                    .and_then(|i| req.options.get(i))
                    .map(|o| format!(" ({o})"))
                    .unwrap_or_default()
            );
            (body, format!("mcq|{sel_str}|{cor_str}"), fb)
        }
        QuestionType::TrueFalseGroup => {
            let items = if !req.statements.is_empty() {
                &req.statements
            } else {
                &req.true_false_items
            };
            let sel_map = req
                .selected_statements
                .as_ref()
                .or(req.tf_answers.as_ref());
            let mut lines = Vec::new();
            let mut key_sig = String::new();
            for it in items {
                let stu = sel_map
                    .and_then(|m| m.get(&it.id).copied())
                    .map(|b| if b { "Đúng" } else { "Sai" })
                    .unwrap_or("Chưa chọn");
                let cor = if it.is_true { "Đúng" } else { "Sai" };
                lines.push(format!("{}) {} [HS chọn: {} | Đáp án đúng: {}]", it.id, it.content, stu, cor));
                key_sig.push_str(&format!("{}:{}:{},", it.id, stu, cor));
            }
            let extra_user = req.user_answer.as_deref().map(str::trim).filter(|s| !s.is_empty());
            let extra_cor = req.correct_answer.as_deref().map(str::trim).filter(|s| !s.is_empty());
            let extra_block = match (extra_user, extra_cor) {
                (Some(u), Some(c)) => format!("\nTóm tắt bài làm HS: {u}\nTóm tắt đáp án đúng: {c}"),
                (Some(u), None) => format!("\nTóm tắt bài làm HS: {u}"),
                (None, Some(c)) => format!("\nTóm tắt đáp án đúng: {c}"),
                (None, None) => String::new(),
            };
            if key_sig.is_empty() {
                key_sig = format!("{}:{}", extra_user.unwrap_or(""), extra_cor.unwrap_or(""));
            }
            let body = format!(
                "Dạng câu hỏi: Phần II — Trắc nghiệm Đúng/Sai\nNội dung:\n{}\nCác mệnh đề:\n{}{extra_block}\nHãy giải thích rõ từng ý a), b), c), d) vì sao Đúng hoặc Sai.",
                req.question_content,
                lines.join("\n")
            );
            let fb = format!(
                "Với câu Đúng/Sai, hãy kiểm tra từng mệnh đề độc lập theo định lý và điều kiện biên:\n{}{extra_block}",
                lines.join("\n")
            );
            (body, format!("tf|{key_sig}"), fb)
        }
        QuestionType::ShortAnswer => {
            let user_ans = req
                .user_short_answer
                .as_deref()
                .or(req.short_answer.as_deref())
                .or(req.user_answer.as_deref())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("Bỏ trống");
            let joined_acc = req.accepted_answers.join(" ; ");
            let cor_ans = if !joined_acc.trim().is_empty() {
                joined_acc
            } else {
                req.correct_answer
                    .as_deref()
                    .map(str::trim)
                    .unwrap_or("")
                    .to_string()
            };
            let body = format!(
                "Dạng câu hỏi: Phần III — Trả lời ngắn\nHọc sinh trả lời: {user_ans}\nĐáp án đúng: {cor_ans}\nNội dung:\n{}\nHãy trình bày các bước tính ngắn gọn ra đúng kết quả và lưu ý quy tắc làm tròn / ghi đáp số đúng định dạng trả lời ngắn (tối đa 4 ký tự).",
                req.question_content
            );
            let fb = format!(
                "Đáp án đúng của câu trả lời ngắn là **{cor_ans}** (bạn đã nhập: {user_ans}). Hãy kiểm tra lại bước tính số học và dấu phẩy thập phân."
            );
            (body, format!("sa|{user_ans}|{cor_ans}"), fb)
        }
        QuestionType::Essay => {
            let essay_ans = req
                .essay_text
                .as_deref()
                .or(req.user_answer.as_deref())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("(Chưa nộp nội dung)");
            let sample = req
                .sample_answer
                .as_deref()
                .or(req.correct_answer.as_deref())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("(Chưa có đáp án mẫu)");
            let body = format!(
                "Dạng câu hỏi: Phần IV — Tự luận\nNội dung đề:\n{}\nBài làm học sinh:\n{}\nĐáp án mẫu / Biểu điểm:\n{}\nHãy nhận xét điểm mạnh, điểm thiếu và trình bày lời giải mẫu chuẩn mực.",
                req.question_content, essay_ans, sample
            );
            let fb = format!("Gợi ý bài làm tự luận chuẩn: {sample}");
            (body, format!("essay|{}", essay_ans.len()), fb)
        }
    };

    let prompt = format!(
        "Môn: {}\n{}\n{}",
        req.subject,
        if req.context.trim().is_empty() {
            String::new()
        } else {
            format!("Ngữ cảnh: {}", req.context.trim())
        },
        wrap_untrusted_input(&body_block)
    );
    let norm_content = crate::matching::normalize_vn(&req.question_content);
    let mut hasher = <sha2::Sha256 as sha2::Digest>::new();
    sha2::Digest::update(&mut hasher, b"explain_v3|");
    sha2::Digest::update(&mut hasher, req.subject.trim().to_ascii_lowercase().as_bytes());
    sha2::Digest::update(&mut hasher, b"|");
    sha2::Digest::update(&mut hasher, ans_tag.as_bytes());
    sha2::Digest::update(&mut hasher, b"|");
    sha2::Digest::update(&mut hasher, norm_content.as_bytes());
    let cache_key = format!("explain_v3:{}", hex::encode(sha2::Digest::finalize(hasher)));
    (prompt, cache_key, fallback_hint)
}

pub async fn explain_question(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Json(req): Json<ExplainQuestionRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if opt_auth.0.is_none() && extract_guest_token(&headers).is_none() {
        return Err(AppError::unauthorized(
            "Vui lòng đăng nhập hoặc bắt đầu phiên thi để xem giải thích chi tiết.",
        ));
    }
    if req.question_content.trim().is_empty() {
        return Err(AppError::bad_request("Thiếu nội dung câu hỏi cần giải thích."));
    }
    let (prompt, cache_key, fallback) = build_explain_prompt_and_cache_key(&req);
    let subject = req.subject.clone();

    if let Some((cached, source)) = crate::ai_cache::get_cached_ai(&state, &cache_key).await {
        return Ok(Json(json!({
            "explanation": cached,
            "explanation_markdown": cached,
            "source": source
        })));
    }

    let gemini = state.gemini.clone();
    let state_bg = state.clone();
    let prompt_c = prompt.clone();
    let key_c = cache_key.clone();
    let subj_c = subject.clone();
    let sf_res = state
        .singleflight_text
        .run(cache_key, move || async move {
            let text = gemini
                .generate_tiered(ModelTier::Fast, SYS_PROMPT_EXPLAIN, &prompt_c, &[], false, Some(1200))
                .await?;
            let clean = text.trim().to_string();
            crate::ai_cache::put_cached_ai(&state_bg, &key_c, &subj_c, "explain", "mistake", &clean)
                .await;
            Ok(clean)
        })
        .await;

    if let Ok(explanation) = sf_res {
        return Ok(Json(json!({
            "explanation": explanation,
            "explanation_markdown": explanation,
            "source": "ai"
        })));
    }

    Ok(Json(json!({
        "explanation": fallback,
        "explanation_markdown": fallback,
        "source": "template_fallback"
    })))
}

/// Opt-in SSE streaming AI question explanation (`POST /api/ai/explain-question/stream`)
/// supporting ALL 4 question types via `state.gemini.stream_generate_sse`.
pub async fn explain_question_stream(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Json(req): Json<ExplainQuestionRequest>,
) -> AppResult<impl IntoResponse> {
    if opt_auth.0.is_none() && extract_guest_token(&headers).is_none() {
        return Err(AppError::unauthorized(
            "Vui lòng đăng nhập hoặc bắt đầu phiên thi để xem giải thích chi tiết.",
        ));
    }
    if req.question_content.trim().is_empty() {
        return Err(AppError::bad_request("Thiếu nội dung câu hỏi cần giải thích."));
    }
    let (prompt, cache_key, fallback) = build_explain_prompt_and_cache_key(&req);
    let subject = req.subject.clone();
    let (tx, rx) = mpsc::channel::<Result<SseEvent, Infallible>>(64);

    tokio::spawn(async move {
        if let Some((cached, source)) = crate::ai_cache::get_cached_ai(&state, &cache_key).await {
            let _ = tx
                .send(Ok(SseEvent::default()
                    .event("chunk")
                    .data(json!({ "delta": cached, "source": source }).to_string())))
                .await;
            let _ = tx
                .send(Ok(SseEvent::default()
                    .event("done")
                    .data(json!({ "source": source, "cached": true }).to_string())))
                .await;
            return;
        }

        let tx_chunk = tx.clone();
        let stream_res = state
            .gemini
            .stream_generate_sse(
                ModelTier::Fast,
                SYS_PROMPT_EXPLAIN,
                &prompt,
                Some(1200),
                move |delta| {
                    let payload = json!({ "delta": delta }).to_string();
                    let _ = tx_chunk.try_send(Ok(SseEvent::default().event("chunk").data(payload)));
                },
            )
            .await;

        match stream_res {
            Ok(full_text) => {
                let clean = full_text.trim().to_string();
                crate::ai_cache::put_cached_ai(
                    &state,
                    &cache_key,
                    &subject,
                    "explain",
                    "stream",
                    &clean,
                )
                .await;
                let _ = tx
                    .send(Ok(SseEvent::default()
                        .event("done")
                        .data(json!({ "source": "ai", "cached": false }).to_string())))
                    .await;
            }
            Err(_) => {
                let _ = tx
                    .send(Ok(SseEvent::default()
                        .event("chunk")
                        .data(json!({ "delta": fallback, "source": "template_fallback" }).to_string())))
                    .await;
                let _ = tx
                    .send(Ok(SseEvent::default()
                        .event("done")
                        .data(json!({ "source": "template_fallback", "cached": false }).to_string())))
                    .await;
            }
        }
    });

    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        rx.recv().await.map(|ev| (ev, rx))
    });

    Ok((
        [
            (header::CACHE_CONTROL, "no-cache"),
            (header::HeaderName::from_static("x-accel-buffering"), "no"),
        ],
        Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15))),
    ))
}

// =========================================================================
// CUSTOM CODE CHECK, TEMPLATES DOWNLOAD, PRINT EXPORT & WS LIVE PROCTOR
// =========================================================================

#[derive(Deserialize)]
pub struct CheckCodeQuery {
    pub code: String,
    #[serde(default)]
    pub exclude_id: Option<String>,
}

/// Checks if a custom exam code / URI slug is available (`GET /api/exams/check-code?code=...&exclude_id=...`).
pub async fn check_exam_code(
    State(state): State<AppState>,
    Query(q): Query<CheckCodeQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let norm = match normalize_custom_code(&q.code) {
        Ok(n) => n,
        Err(msg) => {
            return Ok(Json(json!({
                "available": false,
                "normalized": "",
                "error": msg,
                "suggestions": [
                    format!("de-thi-{}", generate_share_code_8_12(8).to_ascii_lowercase()),
                    format!("kt-{}", generate_share_code_8_12(8).to_ascii_lowercase()),
                    generate_share_code_8_12(10).to_ascii_lowercase(),
                ]
            })));
        }
    };

    let db = state.db.get().await?;
    let col = db.collection::<Exam>("exams");
    let available = is_exam_code_available(&col, &norm, q.exclude_id.as_deref()).await?;

    let mut suggestions = Vec::new();
    if !available {
        for suffix in [
            "2026".to_string(),
            generate_short_code(4).to_ascii_lowercase(),
            generate_short_code(5).to_ascii_lowercase(),
        ] {
            let cand = format!("{norm}-{suffix}");
            if is_exam_code_available(&col, &cand, q.exclude_id.as_deref())
                .await
                .unwrap_or(false)
            {
                suggestions.push(cand);
            }
            if suggestions.len() >= 3 {
                break;
            }
        }
        while suggestions.len() < 3 {
            suggestions.push(format!("{norm}-{}", generate_short_code(4).to_ascii_lowercase()));
        }
    }

    Ok(Json(json!({
        "available": available,
        "normalized": norm,
        "suggestions": suggestions,
    })))
}

async fn is_exam_code_available(
    col: &mongodb::Collection<Exam>,
    normalized: &str,
    exclude_id: Option<&str>,
) -> AppResult<bool> {
    let lower = normalized.to_ascii_lowercase();
    let upper = normalized.to_ascii_uppercase();
    let mut filter = doc! {
        "deleted_at": mongodb::bson::Bson::Null,
        "$or": [
            { "share_code_normalized": &lower },
            { "share_code": &lower },
            { "share_code": &upper },
            { "custom_slug": &lower },
        ]
    };
    if let Some(ex_id) = exclude_id.map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("id", doc! { "$ne": ex_id });
    }
    Ok(col.find_one(filter).await?.is_none())
}

async fn ensure_exam_code_available(
    col: &mongodb::Collection<Exam>,
    normalized: &str,
    exclude_id: Option<&str>,
) -> AppResult<()> {
    if !is_exam_code_available(col, normalized, exclude_id).await? {
        return Err(AppError::conflict_code(
            "CODE_TAKEN",
            format!("Mã đề thi / đường dẫn '{normalized}' đã được sử dụng. Vui lòng chọn mã khác."),
        ));
    }
    Ok(())
}

/// Official 3-Format (+ Markdown) exam templates download (`GET /api/exams/templates/{format}`).
/// Supports `docx`, `xlsx`, `json`, `md`.
pub async fn download_exam_template(Path(format): Path<String>) -> AppResult<Response> {
    match format.trim().to_ascii_lowercase().as_str() {
        "docx" | "word" => {
            let bytes = build_official_docx_template()?;
            Ok((
                StatusCode::OK,
                [
                    (
                        header::CONTENT_TYPE,
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            .to_string(),
                    ),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=\"MetaLearnAI-Mau-De-Thi-A50.docx\"".to_string(),
                    ),
                ],
                bytes,
            )
                .into_response())
        }
        "xlsx" | "excel" => {
            let bytes = build_official_xlsx_template()?;
            Ok((
                StatusCode::OK,
                [
                    (
                        header::CONTENT_TYPE,
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            .to_string(),
                    ),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=\"MetaLearnAI-Mau-De-Thi-A50.xlsx\"".to_string(),
                    ),
                ],
                bytes,
            )
                .into_response())
        }
        "json" => {
            let body = build_official_json_template();
            Ok((
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "application/json; charset=utf-8".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=\"MetaLearnAI-Mau-De-Thi-A50.json\"".to_string(),
                    ),
                ],
                body,
            )
                .into_response())
        }
        "md" | "markdown" | "txt" => {
            let body = build_official_markdown_template();
            Ok((
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "text/markdown; charset=utf-8".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        "attachment; filename=\"MetaLearnAI-Mau-De-Thi-A50.md\"".to_string(),
                    ),
                ],
                body,
            )
                .into_response())
        }
        _ => Err(AppError::validation(
            "UNSUPPORTED_TEMPLATE_FORMAT",
            "Định dạng mẫu không hợp lệ. Chỉ hỗ trợ: docx, xlsx, json, md.",
        )),
    }
}

#[derive(Deserialize)]
pub struct ExportPrintQuery {
    #[serde(default = "default_docx_fmt")]
    pub format: String,
}

fn default_docx_fmt() -> String {
    "docx".to_string()
}

/// Exports a B&W Vietnam Ministry (Bộ GD&ĐT) print-ready exam paper + answer key (`GET /api/exams/{id}/export-print?format=docx|html`).
pub async fn export_exam_print(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(q): Query<ExportPrintQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let safe_code: String = exam
        .share_code
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    let safe_code = if safe_code.is_empty() { "exam" } else { &safe_code };

    match q.format.trim().to_ascii_lowercase().as_str() {
        "html" | "print" => {
            let html = build_print_exam_html(&exam);
            Ok((
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "text/html; charset=utf-8".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("inline; filename=\"De-Thi-{safe_code}.html\""),
                    ),
                ],
                html,
            )
                .into_response())
        }
        "docx" | "word" => {
            let bytes = build_print_exam_docx(&exam)?;
            Ok((
                StatusCode::OK,
                [
                    (
                        header::CONTENT_TYPE,
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            .to_string(),
                    ),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("attachment; filename=\"De-Thi-{safe_code}.docx\""),
                    ),
                ],
                bytes,
            )
                .into_response())
        }
        _ => Err(AppError::validation(
            "UNSUPPORTED_EXPORT_FORMAT",
            "Định dạng xuất in chỉ hỗ trợ `docx` hoặc `html`.",
        )),
    }
}

#[derive(Deserialize)]
pub struct ExportVariantsQuery {
    #[serde(default)]
    pub count: Option<usize>,
    #[serde(default)]
    pub start_code: Option<u32>,
    #[serde(default = "default_docx_fmt")]
    pub format: String,
}

/// Multi-code BLAKE3-shuffled print export (`GET /api/exams/{id}/export-variants?count=4&start_code=101&format=docx|html|zip|json`).
/// Auth + Exam Owner or Admin ONLY.
pub async fn export_exam_variants(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(q): Query<ExportVariantsQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    if exam.questions.is_empty() {
        return Err(AppError::bad_request(
            "Đề thi chưa có câu hỏi nào để trộn mã đề.",
        ));
    }

    let count = q.count.unwrap_or(4).clamp(1, 8);
    let start_code = q.start_code.unwrap_or(101).clamp(1, 99_999);
    let variants = generate_exam_variants_blake3(&exam, count, start_code);

    let safe_code: String = exam
        .share_code
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(40)
        .collect();
    let safe_code = if safe_code.is_empty() {
        "exam"
    } else {
        &safe_code
    };

    match q.format.trim().to_ascii_lowercase().as_str() {
        "json" => Ok(Json(variants).into_response()),
        "html" | "print" => {
            let html = build_variants_print_html(&exam, &variants);
            Ok((
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "text/html; charset=utf-8".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("inline; filename=\"Bo-{count}-Ma-De-{safe_code}.html\""),
                    ),
                ],
                html,
            )
                .into_response())
        }
        "zip" => {
            let bytes = build_variants_zip(&exam, &variants)?;
            Ok((
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "application/zip".to_string()),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("attachment; filename=\"Bo-{count}-Ma-De-{safe_code}.zip\""),
                    ),
                ],
                bytes,
            )
                .into_response())
        }
        "docx" | "word" => {
            let bytes = build_variants_combined_docx(&exam, &variants)?;
            Ok((
                StatusCode::OK,
                [
                    (
                        header::CONTENT_TYPE,
                        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                            .to_string(),
                    ),
                    (
                        header::CONTENT_DISPOSITION,
                        format!("attachment; filename=\"Bo-{count}-Ma-De-{safe_code}.docx\""),
                    ),
                ],
                bytes,
            )
                .into_response())
        }
        _ => Err(AppError::validation(
            "UNSUPPORTED_EXPORT_FORMAT",
            "Định dạng trộn mã đề chỉ hỗ trợ `docx`, `html`, `zip` hoặc `json`.",
        )),
    }
}

#[derive(Deserialize, Default)]
pub struct ProctorLogsQuery {
    pub page: Option<u64>,
    pub limit: Option<u64>,
    pub student_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProctorStudentSummary {
    pub student_id: String,
    pub student_name: String,
    pub total_violations: u64,
    pub tab_switches: u64,
    pub blur_events: u64,
    pub copy_attempts: u64,
    pub fullscreen_exits: u64,
    pub last_event_at: String,
}

/// Paginated proctor logs + MongoDB `$group` per-student summary
/// (`GET /api/exams/{id}/proctor-logs?page=1&limit=30&student_id=`).
/// Exam Owner or Admin ONLY — strictly bounded memory (ZERO OOM!).
pub async fn get_exam_proctor_logs(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Query(q): Query<ProctorLogsQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(30).clamp(1, 100);
    let skip = (page - 1).saturating_mul(limit);

    let mut filter = doc! { "exam_id": &exam.id };
    if let Some(sid) = q
        .student_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        filter.insert(
            "$or",
            vec![doc! { "student_id": sid }, doc! { "attempt_id": sid }],
        );
    }

    let col = db.collection::<crate::models::CheatLogEntry>("cheat_logs");
    let total = col.count_documents(filter.clone()).await?;
    let items: Vec<crate::models::CheatLogEntry> = col
        .find(filter)
        .sort(doc! { "timestamp_ms": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect()
        .await?;

    // Bounded MongoDB `$group` aggregation over `cheat_logs` for per-student violation counts
    let pipeline = vec![
        doc! { "$match": { "exam_id": &exam.id } },
        doc! {
            "$group": {
                "_id": { "$ifNull": ["$student_id", "$attempt_id"] },
                "student_name": { "$last": "$student_name" },
                "total_violations": { "$sum": 1i64 },
                "tab_switches": {
                    "$sum": {
                        "$cond": [
                            { "$in": ["$event_type", ["visibility_hidden", "tab_switch", "tab_hidden"]] },
                            1i64,
                            0i64
                        ]
                    }
                },
                "blur_events": {
                    "$sum": {
                        "$cond": [
                            { "$in": ["$event_type", ["window_blur", "blur"]] },
                            1i64,
                            0i64
                        ]
                    }
                },
                "copy_attempts": {
                    "$sum": {
                        "$cond": [
                            { "$in": ["$event_type", ["copy_attempt", "copy", "paste", "context_menu", "right_click"]] },
                            1i64,
                            0i64
                        ]
                    }
                },
                "fullscreen_exits": {
                    "$sum": {
                        "$cond": [
                            { "$in": ["$event_type", ["fullscreen_exit", "exit_fullscreen"]] },
                            1i64,
                            0i64
                        ]
                    }
                },
                "last_event_ms": { "$max": "$timestamp_ms" },
                "last_event_at": { "$max": "$timestamp_iso" },
            }
        },
        doc! { "$sort": { "total_violations": -1, "last_event_ms": -1 } },
        doc! { "$limit": 200i64 },
    ];

    let raw_groups: Vec<mongodb::bson::Document> = db
        .collection::<mongodb::bson::Document>("cheat_logs")
        .aggregate(pipeline)
        .await?
        .try_collect()
        .await?;

    let get_u64 = |d: &mongodb::bson::Document, k: &str| -> u64 {
        d.get_i64(k)
            .ok()
            .or_else(|| d.get_i32(k).ok().map(i64::from))
            .unwrap_or(0)
            .max(0) as u64
    };
    let student_summaries: Vec<ProctorStudentSummary> = raw_groups
        .into_iter()
        .map(|d| ProctorStudentSummary {
            student_id: d.get_str("_id").unwrap_or("").to_string(),
            student_name: d
                .get_str("student_name")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("Thí sinh")
                .to_string(),
            total_violations: get_u64(&d, "total_violations"),
            tab_switches: get_u64(&d, "tab_switches"),
            blur_events: get_u64(&d, "blur_events"),
            copy_attempts: get_u64(&d, "copy_attempts"),
            fullscreen_exits: get_u64(&d, "fullscreen_exits"),
            last_event_at: d.get_str("last_event_at").unwrap_or("").to_string(),
        })
        .collect();

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;

    Ok(Json(json!({
        "items": items,
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": total_pages,
        "hasMore": has_more,
        "student_summaries": student_summaries,
    })))
}

/// Filters `source_passages` down to ONLY passages linked by `selected_questions`
/// and remaps each passage's `question_indices` to the new 0-based indices.
pub fn filter_and_remap_passages(
    selected_questions: &[Question],
    source_passages: &[ReadingPassage],
) -> Vec<ReadingPassage> {
    if source_passages.is_empty() || selected_questions.is_empty() {
        return Vec::new();
    }
    let mut linked_ids: std::collections::HashSet<&str> = std::collections::HashSet::new();
    for q in selected_questions {
        if let Some(pid) = q.passage_id.as_deref().filter(|s| !s.trim().is_empty()) {
            linked_ids.insert(pid);
        }
    }
    if linked_ids.is_empty() {
        return Vec::new();
    }
    let mut out: Vec<ReadingPassage> = source_passages
        .iter()
        .filter(|p| linked_ids.contains(p.id.as_str()))
        .map(|p| ReadingPassage {
            id: p.id.clone(),
            title: p.title.clone(),
            content: p.content.clone(),
            media_urls: p.media_urls.clone(),
            question_indices: Vec::new(),
        })
        .collect();
    for (idx, q) in selected_questions.iter().enumerate() {
        if let Some(pid) = q.passage_id.as_deref() {
            if let Some(p) = out.iter_mut().find(|rp| rp.id == pid) {
                p.question_indices.push(idx);
            }
        }
    }
    out
}

/// Builds a `PRIVATE` practice remedial `Exam` containing `questions` and their linked `passages`.
#[allow(clippy::too_many_arguments)]
pub fn build_remedial_practice_exam(
    creator: &User,
    title: String,
    description: String,
    subject: String,
    grade: String,
    grade_level: String,
    organization: String,
    school_year: String,
    share_code: String,
    questions: Vec<Question>,
    source_passages: &[ReadingPassage],
    parent_exam_id: Option<String>,
) -> Exam {
    let passages = filter_and_remap_passages(&questions, source_passages);
    let duration_minutes = ((questions.len() as u32).saturating_mul(2)).clamp(10, 600);
    let share_code_normalized = Some(share_code.to_ascii_lowercase());
    let now = now_iso();
    Exam {
        id: Uuid::new_v4().to_string(),
        title,
        description,
        subject,
        grade,
        education_level: String::new(),
        grade_level,
        creator_id: creator.id.clone(),
        creator_name: creator.full_name.clone(),
        class_id: None,
        class_ids: Vec::new(),
        chapter: String::new(),
        difficulty: "mixed".to_string(),
        rating_sum: 0,
        rating_count: 0,
        rating_avg: 0.0,
        bookmark_count: 0,
        deleted_at: None,
        deleted_by: None,
        share_code,
        share_code_normalized,
        custom_slug: None,
        allow_clone: false,
        duration_minutes,
        shuffle_questions: true,
        shuffle_options: true,
        require_login: true,
        show_result_immediately: true,
        ask_class_name: false,
        max_attempts: 0,
        is_published: true,
        questions,
        passages,
        organization,
        school_year,
        original_code: String::new(),
        section_scores: std::collections::BTreeMap::new(),
        schema_version: 2,
        visibility: Visibility::Private,
        exam_mode: ExamMode::Practice,
        review_policy: ReviewPolicy::ImmediateFull,
        leaderboard_mode: LeaderboardMode::BestAttempt,
        leaderboard_public: false,
        leaderboard_config: None,
        sub_exam_config: None,
        access_password_hash: None,
        available_from: None,
        available_to: None,
        anti_cheat_config: AntiCheatConfig::default(),
        shuffle_true_false_items: false,
        scoring_rule: ScoringRule::default(),
        section_scoring: None,
        matrix_id: None,
        parent_exam_id,
        sub_exam_code: None,
        dynamic_matrix_enabled: false,
        bounty_pool: None,
        created_at: now.clone(),
        updated_at: now,
    }
}

#[derive(Deserialize, Default)]
pub struct CreateRemedialFromExamRequest {
    #[serde(default)]
    pub top_n: Option<usize>,
}

/// 1-click teacher remedial exam builder (`POST /api/exams/{id}/create-remedial-exam`):
/// creates a `PRIVATE` practice exam from the exam's top `most_missed_questions` (default 15, 1..=50),
/// preserving all linked `passages`. Exam Owner or Admin ONLY.
pub async fn create_remedial_exam_from_analytics(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    body: Option<Json<CreateRemedialFromExamRequest>>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;

    let top_n = body
        .and_then(|Json(b)| b.top_n)
        .unwrap_or(15)
        .clamp(1, 50);

    let subs: Vec<Submission> = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .projection(doc! { "cheat_logs": 0 })
        .sort(doc! { "submitted_at_ms": -1 })
        .limit(5000)
        .await?
        .try_collect()
        .await?;

    let missed = compute_most_missed_questions_top_n(&exam.questions, &subs, top_n);
    if missed.is_empty() {
        return Err(AppError::validation(
            "NO_MISSED_QUESTIONS",
            "Chưa có dữ liệu câu hay sai từ các bài nộp của đề thi này.",
        ));
    }

    let q_by_id: HashMap<&str, &Question> = exam
        .questions
        .iter()
        .map(|q| (q.id.as_str(), q))
        .collect();
    let mut picked: Vec<Question> = Vec::with_capacity(missed.len());
    for m in &missed {
        if let Some(q) = q_by_id.get(m.question_id.as_str()) {
            picked.push((*q).clone());
        }
    }
    if picked.is_empty() {
        return Err(AppError::validation(
            "NO_MISSED_QUESTIONS",
            "Không tìm thấy câu hỏi tương ứng trong đề gốc.",
        ));
    }

    let exams_col = db.collection::<Exam>("exams");
    let code = unique_share_code(&exams_col).await?;
    let title = format!("Ôn luyện Top {} câu hay sai — {}", picked.len(), exam.title);
    let description = format!(
        "Đề luyện tập tự động tổng hợp {} câu hỏi học sinh hay làm sai nhất từ đề \"{}\".",
        picked.len(),
        exam.title
    );

    let remedial = build_remedial_practice_exam(
        &auth.user,
        title.clone(),
        description,
        exam.subject.clone(),
        exam.grade.clone(),
        exam.grade_level.clone(),
        exam.organization.clone(),
        exam.school_year.clone(),
        code.clone(),
        picked,
        &exam.passages,
        Some(exam.id.clone()),
    );
    let exam_id = remedial.id.clone();
    let q_count = remedial.questions.len();

    exams_col.insert_one(&remedial).await?;

    Ok(Json(json!({
        "ok": true,
        "exam_id": exam_id,
        "share_code": code,
        "code": code,
        "title": title,
        "question_count": q_count,
        "edit_url": format!("/exams/{exam_id}/edit"),
    })))
}

#[derive(Deserialize)]
pub struct ProctorWsQuery {
    #[serde(default)]
    pub token: Option<String>,
    #[serde(default)]
    pub role: Option<String>, // "teacher" | "student"
    #[serde(default)]
    pub attempt_id: Option<String>,
    #[serde(default)]
    pub student_name: Option<String>,
    #[serde(default)]
    pub class_name: Option<String>,
}

#[derive(Deserialize)]
struct StudentWsInbound {
    #[serde(rename = "type", alias = "event_type", default)]
    pub event_type: String,
    #[serde(default)]
    pub attempt_id: Option<String>,
    #[serde(default)]
    pub student_name: Option<String>,
    #[serde(default)]
    pub class_name: Option<String>,
    #[serde(default)]
    pub answered_count: Option<usize>,
    #[serde(default)]
    pub total_questions: Option<usize>,
    #[serde(default)]
    pub violation_count: Option<u32>,
    #[serde(default)]
    pub detail: Option<String>,
}

/// WebSocket Live Proctor handler (`GET /api/ws/proctor/{exam_id}?token=...&role=teacher|student`).
/// - Teacher (JWT query param -> owner/admin verified): receives initial `snapshot` + live `ProctorEvent` stream.
/// - Student (attempt_id / heartbeat): updates room roster & broadcasts `joined`, `progress`, `violation`, `submitted`, `disconnected`.
pub async fn proctor_ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(exam_id): Path<String>,
    Query(q): Query<ProctorWsQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": exam_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi cho phòng giám sát."))?;

    // Treat connection as student whenever `role == "student"` OR `attempt_id` is supplied!
    // Require teacher/owner/admin check ONLY when explicitly acting as teacher/proctor/admin
    // or when `role` is omitted AND `attempt_id` is absent.
    let role_lower = q
        .role
        .as_deref()
        .map(|r| r.trim().to_ascii_lowercase())
        .filter(|r| !r.is_empty());
    let has_attempt = q
        .attempt_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .is_some();

    let is_teacher_req = match role_lower.as_deref() {
        Some("student") => false,
        Some("teacher") | Some("proctor") | Some("admin") => true,
        _ => !has_attempt,
    };

    if is_teacher_req {
        let token = q
            .token
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::unauthorized("Cần JWT token để giám sát trực tiếp phòng thi."))?;
        let claims = verify_jwt(token, &state.config.jwt_secret)?;
        let user = db
            .collection::<User>("users")
            .find_one(doc! { "id": &claims.sub })
            .await?
            .ok_or_else(|| AppError::unauthorized("Tài khoản không tồn tại."))?;
        if !user.is_active || user.token_version != claims.tv {
            return Err(AppError::unauthorized("Phiên đăng nhập không hợp lệ."));
        }
        if !can_manage_exam(&exam, &user) {
            return Err(AppError::forbidden(
                "FORBIDDEN",
                "Chỉ giáo viên sở hữu đề thi hoặc quản trị viên mới có quyền giám sát trực tiếp.",
            ));
        }

        let hub = state.proctor_hub.clone();
        let eid = exam.id.clone();
        return Ok(ws.on_upgrade(move |socket| handle_teacher_proctor_ws(socket, hub, eid)));
    }

    // Student live participant connection (NEVER 403 even if a logged-in student sends `token`!)
    let attempt_id = q
        .attempt_id
        .clone()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let mut student_name = q.student_name.clone().unwrap_or_default();
    let mut class_name = q.class_name.clone().unwrap_or_default();
    let mut student_id: Option<String> = None;

    // Decode optional JWT token cleanly to populate student_id / student_name
    if let Some(tok) = q.token.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if let Ok(claims) = verify_jwt(tok, &state.config.jwt_secret) {
            if let Ok(Some(u)) = db
                .collection::<User>("users")
                .find_one(doc! { "id": &claims.sub })
                .await
            {
                if u.is_active && u.token_version == claims.tv {
                    student_id = Some(u.id);
                    if student_name.trim().is_empty() {
                        student_name = u.full_name;
                    }
                }
            }
        }
    }

    if let Ok(Some(att)) = db
        .collection::<ExamAttempt>("exam_attempts")
        .find_one(doc! { "attempt_id": &attempt_id, "exam_id": &exam.id })
        .await
    {
        if student_name.trim().is_empty() {
            student_name = att.student_name;
        }
        if class_name.trim().is_empty() {
            class_name = att.class_name;
        }
        if student_id.is_none() {
            student_id = att.student_id;
        }
    }
    if student_name.trim().is_empty() {
        student_name = "Thí sinh".to_string();
    }

    let hub = state.proctor_hub.clone();
    let eid = exam.id.clone();
    let total_q = exam.questions.len();
    Ok(ws.on_upgrade(move |socket| {
        handle_student_proctor_ws(
            socket,
            hub,
            eid,
            attempt_id,
            student_id,
            student_name,
            class_name,
            total_q,
        )
    }))
}

async fn handle_teacher_proctor_ws(
    socket: WebSocket,
    hub: std::sync::Arc<crate::state::ProctorHub>,
    exam_id: String,
) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = hub.subscribe(&exam_id);
    let now_ms = chrono::Utc::now().timestamp_millis();

    // Send initial participant roster snapshot immediately
    let snap = ProctorEvent {
        event_type: "snapshot".to_string(),
        exam_id: exam_id.clone(),
        attempt_id: None,
        student_name: None,
        detail: None,
        participant: None,
        participants: Some(hub.list_participants(&exam_id)),
        timestamp_ms: now_ms,
    };
    if let Ok(txt) = serde_json::to_string(&snap) {
        if sender.send(WsMessage::Text(txt.into())).await.is_err() {
            return;
        }
    }

    let mut ping_interval = tokio::time::interval(Duration::from_secs(25));
    loop {
        tokio::select! {
            recv = rx.recv() => {
                match recv {
                    Ok(ev) => {
                        if let Ok(txt) = serde_json::to_string(&ev) {
                            if sender.send(WsMessage::Text(txt.into())).await.is_err() {
                                break;
                            }
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                        let resync = ProctorEvent {
                            event_type: "snapshot".to_string(),
                            exam_id: exam_id.clone(),
                            attempt_id: None,
                            student_name: None,
                            detail: Some("resync".to_string()),
                            participant: None,
                            participants: Some(hub.list_participants(&exam_id)),
                            timestamp_ms: chrono::Utc::now().timestamp_millis(),
                        };
                        if let Ok(txt) = serde_json::to_string(&resync) {
                            if sender.send(WsMessage::Text(txt.into())).await.is_err() {
                                break;
                            }
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                }
            }
            _ = ping_interval.tick() => {
                if sender.send(WsMessage::Ping(vec![].into())).await.is_err() {
                    break;
                }
            }
            incoming = receiver.next() => {
                match incoming {
                    Some(Ok(WsMessage::Close(_))) | None => break,
                    Some(Ok(WsMessage::Ping(p))) => {
                        let _ = sender.send(WsMessage::Pong(p)).await;
                    }
                    _ => {}
                }
            }
        }
    }
    hub.cleanup_if_empty(&exam_id);
}

#[allow(clippy::too_many_arguments)]
async fn handle_student_proctor_ws(
    socket: WebSocket,
    hub: std::sync::Arc<crate::state::ProctorHub>,
    exam_id: String,
    attempt_id: String,
    student_id: Option<String>,
    student_name: String,
    class_name: String,
    total_questions: usize,
) {
    let (mut sender, mut receiver) = socket.split();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let mut participant = LiveParticipant {
        attempt_id: attempt_id.clone(),
        exam_id: exam_id.clone(),
        student_id,
        student_name: student_name.clone(),
        class_name,
        status: "online".to_string(),
        answered_count: 0,
        total_questions,
        violation_count: 0,
        last_event: Some("joined".to_string()),
        joined_at_ms: now_ms,
        last_seen_ms: now_ms,
    };

    hub.upsert_participant(&exam_id, participant.clone());
    hub.publish(
        &exam_id,
        ProctorEvent {
            event_type: "joined".to_string(),
            exam_id: exam_id.clone(),
            attempt_id: Some(attempt_id.clone()),
            student_name: Some(student_name.clone()),
            detail: None,
            participant: Some(participant.clone()),
            participants: None,
            timestamp_ms: now_ms,
        },
    );

    let mut was_submitted = false;
    while let Some(Ok(msg)) = receiver.next().await {
        match msg {
            WsMessage::Text(txt) => {
                let ts = chrono::Utc::now().timestamp_millis();
                if let Ok(payload) = serde_json::from_str::<StudentWsInbound>(&txt) {
                    if let Some(ref sn) = payload.student_name {
                        if !sn.trim().is_empty() {
                            participant.student_name = sn.trim().to_string();
                        }
                    }
                    if let Some(ref cn) = payload.class_name {
                        if !cn.trim().is_empty() {
                            participant.class_name = cn.trim().to_string();
                        }
                    }
                    if let Some(ac) = payload.answered_count {
                        participant.answered_count = ac;
                    }
                    if let Some(tq) = payload.total_questions {
                        participant.total_questions = tq;
                    }
                    participant.last_seen_ms = ts;

                    let raw_ev = payload.event_type.trim().to_ascii_lowercase();
                    let ev_type = match raw_ev.as_str() {
                        "tab_switch" | "window_blur" | "violation" | "fullscreen_exit" => {
                            participant.violation_count = payload
                                .violation_count
                                .unwrap_or(participant.violation_count + 1);
                            participant.status = "away".to_string();
                            "violation"
                        }
                        "submit" | "submitted" => {
                            was_submitted = true;
                            participant.status = "submitted".to_string();
                            "submitted"
                        }
                        "progress" => {
                            participant.status = "online".to_string();
                            "progress"
                        }
                        "join" | "joined" => {
                            participant.status = "online".to_string();
                            "joined"
                        }
                        _ => {
                            participant.status = "online".to_string();
                            "heartbeat"
                        }
                    };
                    participant.last_event = Some(
                        payload
                            .detail
                            .clone()
                            .unwrap_or_else(|| raw_ev.clone()),
                    );
                    hub.upsert_participant(&exam_id, participant.clone());
                    hub.publish(
                        &exam_id,
                        ProctorEvent {
                            event_type: ev_type.to_string(),
                            exam_id: exam_id.clone(),
                            attempt_id: payload.attempt_id.or_else(|| Some(attempt_id.clone())),
                            student_name: Some(participant.student_name.clone()),
                            detail: payload.detail,
                            participant: Some(participant.clone()),
                            participants: None,
                            timestamp_ms: ts,
                        },
                    );
                }
            }
            WsMessage::Ping(p) => {
                let _ = sender.send(WsMessage::Pong(p)).await;
            }
            WsMessage::Close(_) => break,
            _ => {}
        }
    }

    let ts = chrono::Utc::now().timestamp_millis();
    if !was_submitted {
        participant.status = "disconnected".to_string();
        participant.last_seen_ms = ts;
        participant.last_event = Some("disconnected".to_string());
        hub.upsert_participant(&exam_id, participant.clone());
        hub.publish(
            &exam_id,
            ProctorEvent {
                event_type: "disconnected".to_string(),
                exam_id: exam_id.clone(),
                attempt_id: Some(attempt_id.clone()),
                student_name: Some(participant.student_name.clone()),
                detail: None,
                participant: Some(participant),
                participants: None,
                timestamp_ms: ts,
            },
        );
    }
    hub.remove_participant(&exam_id, &attempt_id);
}

// =========================================================================
// HELPERS
// =========================================================================

pub async fn find_owned_exam(db: &mongodb::Database, id: &str, auth: &AuthUser) -> AppResult<Exam> {
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if exam.creator_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền truy cập đề thi này.",
        ));
    }
    Ok(exam)
}

pub async fn unique_share_code(col: &mongodb::Collection<Exam>) -> AppResult<String> {
    for _ in 0..12 {
        let code = generate_share_code_8_12(8);
        let norm = code.to_ascii_lowercase();
        if col
            .find_one(doc! { "$or": [{ "share_code": &code }, { "share_code_normalized": &norm }] })
            .await?
            .is_none()
        {
            return Ok(code);
        }
    }
    Err(AppError::internal("Không thể sinh mã chia sẻ đề thi duy nhất."))
}

pub fn sanitize_questions(raw: Vec<Question>) -> AppResult<Vec<Question>> {
    if raw.len() > 200 {
        return Err(AppError::bad_request("Tối đa 200 câu hỏi trong một đề thi."));
    }
    let mut out = Vec::with_capacity(raw.len());
    for mut q in raw {
        if q.id.trim().is_empty() {
            q.id = Uuid::new_v4().to_string();
        }
        q.content = q.content.trim().to_string();
        if q.content.is_empty() {
            continue;
        }
        match q.question_type {
            QuestionType::McqSingle => {
                if q.options.len() < 2 {
                    return Err(AppError::bad_request("Mỗi câu trắc nghiệm nhiều lựa chọn cần ít nhất 2 phương án."));
                }
                if q.correct_index >= q.options.len() {
                    return Err(AppError::bad_request("Chỉ số đáp án đúng vượt quá số phương án."));
                }
                q.section = ExamSection::PartI;
            }
            QuestionType::TrueFalseGroup => {
                if q.true_false_items.is_empty() {
                    return Err(AppError::bad_request("Câu Đúng/Sai cần ít nhất 1 mệnh đề con."));
                }
                q.section = ExamSection::PartIi;
            }
            QuestionType::ShortAnswer => {
                q.section = ExamSection::PartIii;
            }
            QuestionType::Essay => {
                q.section = ExamSection::PartIv;
            }
        }
        // Respect `Some(0)` as 0-point diagnostic/survey question! Only default when None or negative.
        if q.points_centi.map(|p| p < 0).unwrap_or(true) {
            q.points_centi = Some(q.question_type.default_points_centi());
        }
        out.push(q);
    }
    Ok(out)
}

fn parse_questions_from_json(arr: &[serde_json::Value]) -> Vec<Question> {
    let mut out = Vec::new();
    for item in arr {
        let content = item.get("content").and_then(|v| v.as_str()).unwrap_or("").trim();
        let options: Vec<String> = item
            .get("options")
            .and_then(|v| v.as_array())
            .map(|opts| {
                opts.iter()
                    .filter_map(|o| o.as_str().map(|s| s.trim().to_string()))
                    .collect()
            })
            .unwrap_or_default();
        if content.is_empty() || options.len() < 2 {
            continue;
        }
        let correct_index = item
            .get("correct_index")
            .and_then(|v| v.as_u64())
            .map(|i| i as usize)
            .filter(|&i| i < options.len())
            .unwrap_or(0);
        let explanation = item
            .get("explanation")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let topic_tag = item
            .get("topic_tag")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let difficulty = match item
            .get("difficulty")
            .and_then(|v| v.as_str())
            .unwrap_or("medium")
            .to_lowercase()
            .as_str()
        {
            "easy" | "dễ" => "easy",
            "hard" | "khó" => "hard",
            _ => "medium",
        }
        .to_string();

        out.push(Question::mcq_simple(
            Uuid::new_v4().to_string(),
            content.to_string(),
            options,
            correct_index,
            explanation,
            topic_tag,
            difficulty,
            None,
        ));
    }
    out
}

fn fallback_exam_questions(topic: &str, subject: &str, count: usize) -> Vec<Question> {
    let t = if topic.trim().is_empty() { "chủ đề bài học" } else { topic.trim() };
    let templates = [
        (
            format!("Phát biểu nào mô tả đúng nhất bản chất của {t}?"),
            vec![
                "Là khái niệm trung tâm kết nối các quy luật và công thức nền tảng.".to_string(),
                "Không có mối liên hệ với các đại lượng đo lường thực tế.".to_string(),
                "Chỉ áp dụng duy nhất khi bỏ qua mọi điều kiện biên.".to_string(),
                "Là quy ước ngẫu nhiên không kiểm chứng được bằng thực nghiệm.".to_string(),
            ],
            0,
            "Khái niệm cốt lõi luôn gắn liền với các quy luật và điều kiện áp dụng cụ thể.",
            "easy",
        ),
        (
            format!("Khi vận dụng kiến thức {t} để giải bài tập, bước đầu tiên hiệu quả nhất là gì?"),
            vec![
                "Thay số ngay lập tức mà không đọc điều kiện đề bài.".to_string(),
                "Xác định dữ kiện đã cho, đại lượng cần tìm và kiểm tra đơn vị.".to_string(),
                "Loại trừ đáp án dài nhất rồi chọn ngẫu nhiên.".to_string(),
                "Áp dụng công thức của bài học khác có ký hiệu gần giống.".to_string(),
            ],
            1,
            "Phân tích dữ kiện và thống nhất đơn vị giúp tránh sai sót hệ thống.",
            "easy",
        ),
        (
            format!("Nguyên nhân phổ biến nhất dẫn đến sai lầm khi làm bài về {t} là gì?"),
            vec![
                "Viết lại công thức chuẩn trước khi tính toán.".to_string(),
                "Vẽ sơ đồ minh họa mối quan hệ giữa các đại lượng.".to_string(),
                "Bỏ qua điều kiện áp dụng hoặc đổi sai đơn vị đo.".to_string(),
                "Kiểm tra lại kết quả bằng ước lượng nhanh.".to_string(),
            ],
            2,
            "Luôn kiểm tra điều kiện áp dụng và thứ nguyên/đơn vị trước khi chốt đáp án.",
            "medium",
        ),
        (
            format!("Để kiểm chứng một kết quả tính toán thuộc {t} có hợp lý hay không, ta nên làm gì?"),
            vec![
                "Kiểm tra chiều biến thiên, dấu và độ lớn thực tế của đáp số.".to_string(),
                "Chỉ so sánh chữ số cuối cùng.".to_string(),
                "Bỏ qua nếu phép tính ra số lẻ.".to_string(),
                "Chọn lại đáp án đầu tiên trong bảng trắc nghiệm.".to_string(),
            ],
            0,
            "Kiểm tra thứ nguyên và xu hướng vật lý/toán học giúp phát hiện nhanh lỗi tính.",
            "medium",
        ),
    ];

    (0..count)
        .map(|i| {
            let (content, options, correct_index, explanation, difficulty) = &templates[i % templates.len()];
            Question::mcq_simple(
                Uuid::new_v4().to_string(),
                if i < templates.len() {
                    content.clone()
                } else {
                    format!("[Mở rộng #{}] {}", i + 1, content)
                },
                options.clone(),
                *correct_index,
                (*explanation).to_string(),
                if subject.trim().is_empty() { t.to_string() } else { subject.trim().to_string() },
                (*difficulty).to_string(),
                None,
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::matrix::build_attempt_snapshot;
    use crate::models::{RubricCriterion, TrueFalseSubItem};

    fn rich_exam_with_secrets() -> Exam {
        let now = now_iso();
        let mcq = Question {
            id: "q1".into(),
            content: "2 + 2 = ?".into(),
            options: vec!["3".into(), "4".into(), "5".into(), "6".into()],
            correct_index: 1,
            explanation: "SECRET_MCQ_EXPLANATION".into(),
            topic_tag: "So hoc".into(),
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
            cognitive_level: crate::models::CognitiveLevel::Remember,
            chapter: "C1".into(),
            tags: vec![],
            hint: "SECRET_HINT".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let tf = Question {
            id: "q2".into(),
            content: "Xét tính đúng/sai:".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_TF_EXPLANATION".into(),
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
                TrueFalseSubItem { id: "a".into(), content: "Mệnh đề a".into(), is_true: true },
                TrueFalseSubItem { id: "b".into(), content: "Mệnh đề b".into(), is_true: false },
            ],
            accepted_answers: vec![],
            numeric_tolerance: None,
            unit: None,
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level: crate::models::CognitiveLevel::Understand,
            chapter: "C1".into(),
            tags: vec![],
            hint: "SECRET_TF_HINT".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let sa = Question {
            id: "q3".into(),
            content: "Nghiệm x = ?".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_SA_EXPLANATION".into(),
            topic_tag: "Dai so".into(),
            difficulty: "medium".into(),
            image_url: None,
            media_urls: vec![],
            passage_id: None,
            question_type: QuestionType::ShortAnswer,
            section: ExamSection::PartIii,
            points_centi: Some(50),
            scoring_rule: None,
            pinned_option_indices: vec![],
            true_false_items: vec![],
            accepted_answers: vec!["12.5".into(), "12,5".into()],
            numeric_tolerance: Some(0.01),
            unit: Some("cm".into()),
            sample_answer: None,
            rubric_criteria: vec![],
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level: crate::models::CognitiveLevel::Apply,
            chapter: "C2".into(),
            tags: vec![],
            hint: "SECRET_SA_HINT".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };
        let essay = Question {
            id: "q4".into(),
            content: "Chứng minh định lý:".into(),
            options: vec![],
            correct_index: 0,
            explanation: "SECRET_ESSAY_EXPLANATION".into(),
            topic_tag: "Hinh hoc".into(),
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
            sample_answer: Some("SECRET_SAMPLE_ANSWER".into()),
            rubric_criteria: vec![RubricCriterion {
                id: "r1".into(),
                description: "SECRET_RUBRIC_DESC".into(),
                max_score_centi: 200,
            }],
            rounding_step_centi: Some(25),
            allow_essay_images: true,
            cognitive_level: crate::models::CognitiveLevel::HighApply,
            chapter: "C3".into(),
            tags: vec![],
            hint: "SECRET_ESSAY_HINT".into(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: vec![],
            explanation_media_blocks: vec![],
        };

        Exam {
            id: "exam-sec-1".into(),
            title: "Đề bảo mật v2".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            education_level: String::new(),
            grade_level: "12".into(),
            creator_id: "teacher-1".into(),
            creator_name: "GV".into(),
            class_id: None,
            class_ids: Vec::new(),
            chapter: "Chương 1".into(),
            difficulty: "medium".into(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: "SEC2026".into(),
            share_code_normalized: None,
            custom_slug: None,
            allow_clone: true,
            duration_minutes: 90,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 0,
            is_published: true,
            questions: vec![mcq, tf, sa, essay],
            passages: vec![],
            organization: String::new(),
            school_year: String::new(),
            original_code: String::new(),
            section_scores: Default::default(),
            schema_version: 2,
            visibility: Visibility::LinkOnly,
            exam_mode: ExamMode::Exam,
            review_policy: ReviewPolicy::ImmediateFull,
            leaderboard_mode: LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: Some("$argon2id$v=19$m=19456,t=2,p=1$SUPER_SECRET_HASH".into()),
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

    fn assert_no_secret_keys_or_values(json_str: &str) {
        for forbidden in [
            "correct_index",
            "is_true",
            "accepted_answers",
            "numeric_tolerance",
            "sample_answer",
            "rubric_criteria",
            "explanation",
            "access_password_hash",
            "SECRET_MCQ_EXPLANATION",
            "SECRET_TF_EXPLANATION",
            "SECRET_SA_EXPLANATION",
            "SECRET_ESSAY_EXPLANATION",
            "SECRET_SAMPLE_ANSWER",
            "SECRET_RUBRIC_DESC",
            "SECRET_HINT",
            "SUPER_SECRET_HASH",
        ] {
            assert!(
                !json_str.contains(forbidden),
                "LEAKED forbidden token `{forbidden}` in serialized payload: {json_str}"
            );
        }
    }

    #[test]
    fn exam_never_serializes_password_hash() {
        let exam = rich_exam_with_secrets();
        let json_str = serde_json::to_string(&exam).expect("serialize exam");
        assert!(!json_str.contains("access_password_hash"));
        assert!(!json_str.contains("SUPER_SECRET_HASH"));
    }

    #[test]
    fn public_exam_meta_never_leaks_answers_or_questions_when_password_protected() {
        let exam_pw = rich_exam_with_secrets();
        let meta_pw = exam_to_public_meta(exam_pw);
        assert!(meta_pw.has_password);
        assert!(meta_pw.questions.is_empty());
        let json_pw = serde_json::to_string(&meta_pw).expect("serialize meta_pw");
        assert_no_secret_keys_or_values(&json_pw);
        assert!(!json_pw.contains("2 + 2 = ?"));

        let mut exam_open = rich_exam_with_secrets();
        exam_open.access_password_hash = None;
        let meta_open = exam_to_public_meta(exam_open);
        assert!(!meta_open.has_password);
        assert_eq!(meta_open.questions.len(), 4);
        let json_open = serde_json::to_string(&meta_open).expect("serialize meta_open");
        assert_no_secret_keys_or_values(&json_open);
    }

    #[test]
    fn start_exam_response_never_leaks_answers_or_rubric() {
        let exam = rich_exam_with_secrets();
        let snap = build_attempt_snapshot("att-1", &exam, &exam.questions, Some("101".into()), None, 1_000);
        let started_qs: Vec<StartedQuestion> = snap.questions.iter().map(snapshot_q_to_started).collect();
        let resp = StartExamResponse {
            attempt_id: "att-1".into(),
            exam_id: exam.id,
            title: exam.title,
            duration_minutes: exam.duration_minutes,
            started_at_ms: 1_000,
            expires_at_ms: Some(5_401_000),
            server_time_ms: 1_000,
            show_result_immediately: exam.show_result_immediately,
            exam_mode: exam.exam_mode,
            review_policy: exam.review_policy,
            sub_exam_code: Some("101".into()),
            section_order: snap.section_order,
            hide_group_titles: snap.hide_group_titles,
            restart_numbering_per_part: snap.restart_numbering_per_part,
            total_score_centi: snap.total_score_centi,
            anti_cheat_config: exam.anti_cheat_config,
            passages: snap.passages,
            questions: started_qs,
            guest_session_id: None,
            attempt_seed: "seed-1".into(),
        };
        let json_str = serde_json::to_string(&resp).expect("serialize start resp");
        assert_no_secret_keys_or_values(&json_str);
    }

    #[test]
    fn public_meta_and_snapshot_preserve_passages_and_exam_metadata() {
        let mut exam = rich_exam_with_secrets();
        exam.access_password_hash = None;
        exam.organization = "Sở GD&ĐT Hà Nội".into();
        exam.school_year = "2025-2026".into();
        exam.original_code = "101".into();
        exam.passages = vec![ReadingPassage {
            id: "pass-1".into(),
            title: "Đọc đoạn văn sau và trả lời từ câu 1 đến câu 2".into(),
            content: "Nội dung đoạn đọc hiểu".into(),
            media_urls: vec!["/api/media/m1".into()],
            question_indices: vec![0, 1],
        }];
        exam.questions[0].passage_id = Some("pass-1".into());
        exam.questions[0].media_urls = vec!["/api/media/q1-img".into()];

        let snap = build_attempt_snapshot("att-p1", &exam, &exam.questions, None, None, 1_000);
        assert_eq!(snap.passages.len(), 1);
        assert_eq!(snap.passages[0].id, "pass-1");
        let started_q1 = snap
            .questions
            .iter()
            .find(|q| q.id == "q1")
            .map(snapshot_q_to_started)
            .expect("q1 started");
        assert_eq!(started_q1.passage_id.as_deref(), Some("pass-1"));
        assert_eq!(started_q1.media_urls, vec!["/api/media/q1-img".to_string()]);

        let meta = exam_to_public_meta(exam);
        assert_eq!(meta.organization, "Sở GD&ĐT Hà Nội");
        assert_eq!(meta.school_year, "2025-2026");
        assert_eq!(meta.original_code, "101");
        assert_eq!(meta.passages.len(), 1);
        assert_eq!(meta.questions[0].passage_id.as_deref(), Some("pass-1"));
    }

    #[test]
    fn public_exam_meta_never_leaks_fixed_question_ids() {
        let mut exam = rich_exam_with_secrets();
        exam.access_password_hash = None;
        exam.sub_exam_config = Some(SubExamConfig {
            enabled: true,
            mode: SubExamMode::Total,
            question_count: 2,
            total_score: 10.0,
            fixed_questions: true,
            fixed_question_ids: vec!["SECRET_FIXED_QID_XYZ".into()],
            ..Default::default()
        });
        let meta = exam_to_public_meta(exam);
        assert!(meta.sub_exam_enabled);
        assert_eq!(meta.sub_exam_question_count, 2);
        assert_eq!(meta.sub_exam_total_score, Some(10.0));
        let json_str = serde_json::to_string(&meta).expect("serialize");
        assert!(!json_str.contains("fixed_question_ids"));
        assert!(!json_str.contains("SECRET_FIXED_QID_XYZ"));
    }

    #[test]
    fn snapshot_preserves_original_data_after_parent_exam_mutated() {
        let mut exam = rich_exam_with_secrets();
        let snap = build_attempt_snapshot("att-2", &exam, &exam.questions, None, None, 1_000);
        // Mutate parent exam completely after attempt started
        exam.questions[0].content = "MUTATED QUESTION".into();
        exam.questions[0].correct_index = 3;
        exam.questions[2].accepted_answers = vec!["999".into()];

        let ans = [
            AnswerEntry::mcq("q1".into(), Some(1)),
            AnswerEntry {
                question_id: "q3".into(),
                selected_index: None,
                tf_answers: None,
                short_answer: Some("12,5".into()),
                essay_text: None,
                essay_media_ids: vec![],
            },
        ];
        // ExamRoomPage maps dispIdx -> origIdx via `q.option_order[dispIdx]` before sending!
        let q1_snap = snap.questions.iter().find(|q| q.id == "q1").unwrap();
        let display_idx_for_orig_1 = q1_snap.option_order.iter().position(|&o| o == 1).unwrap();
        assert_eq!(q1_snap.options[q1_snap.option_order[display_idx_for_orig_1]], "4");
        let ans_fixed = vec![
            AnswerEntry::mcq("q1".into(), Some(q1_snap.option_order[display_idx_for_orig_1])),
            ans[1].clone(),
        ];
        let graded = grade_snapshot(&snap, &ans_fixed, &HashMap::new(), false);
        let q1_res = graded.details.iter().find(|d| d.question_id == "q1").unwrap();
        let q3_res = graded.details.iter().find(|d| d.question_id == "q3").unwrap();
        assert!(q1_res.is_correct);
        assert_eq!(q1_res.awarded_points_centi, 25);
        assert!(q3_res.is_correct);
        assert_eq!(q3_res.awarded_points_centi, 50);
    }

    #[test]
    fn review_policy_levels_match_spec() {
        let future = Some(2_000_000i64);
        assert_eq!(evaluate_review_access(ReviewPolicy::ImmediateFull, future, 1_000), ReviewAccessLevel::Full);
        assert_eq!(evaluate_review_access(ReviewPolicy::ScoreOnly, future, 1_000), ReviewAccessLevel::ScoreOnly);
        assert_eq!(evaluate_review_access(ReviewPolicy::AfterDeadline, future, 1_000), ReviewAccessLevel::ScoreOnly);
        assert_eq!(evaluate_review_access(ReviewPolicy::AfterDeadline, future, 2_000_000), ReviewAccessLevel::Full);
        assert_eq!(evaluate_review_access(ReviewPolicy::Disabled, future, 9_999_999), ReviewAccessLevel::Disabled);
    }

    #[test]
    fn projected_exam_list_item_omits_questions_and_supports_cursor_roundtrip() {
        let mut exam = rich_exam_with_secrets();
        // Inflate question content to simulate real 40-question exam payload (>40KB)
        for i in 0..40 {
            let mut q = exam.questions[0].clone();
            q.id = format!("bulk-q-{i}");
            q.content = format!("Câu hỏi {i}: {}", "Nội dung đề thi chi tiết dài ".repeat(30));
            exam.questions.push(q);
        }
        let full_bytes = serde_json::to_vec(&exam).expect("full exam json").len();
        let projected = exam_to_list_item(&exam, 17, false);
        let projected_json = serde_json::to_string(&projected).expect("projected json");

        assert!(full_bytes > 30_000, "full exam should be heavy: {full_bytes}");
        assert!(
            projected_json.len() < 2_000,
            "projected item must stay lightweight (<2KB), got {}",
            projected_json.len()
        );
        assert!(!projected_json.contains("\"questions\""));
        assert!(!projected_json.contains("SECRET_MCQ_EXPLANATION"));
        assert!(!projected_json.contains("SUPER_SECRET_HASH"));
        assert_eq!(projected.question_count, 44);
        assert_eq!(projected.submission_count, 17);
        assert!(projected.has_password);

        let cur = encode_exam_cursor(&exam.created_at, &exam.id);
        assert_eq!(
            decode_exam_cursor(&cur),
            Some((exam.created_at.clone(), exam.id.clone()))
        );
        assert_eq!(decode_exam_cursor("invalid-cursor"), None);
    }

    #[test]
    fn section_scoring_mode1_and_mode2_are_exact_without_float_drift() {
        use crate::models::{SectionScoringConfig, SectionScoringMode};
        let mut exam = rich_exam_with_secrets();
        // Add 2 more Part I MCQs -> 3 Part I, 1 Part II, 1 Part III, 1 Part IV
        for i in 0..2 {
            let mut q = exam.questions[0].clone();
            q.id = format!("p1-extra-{i}");
            exam.questions.push(q);
        }

        // Mode 1: per_section_total (3.0 + 4.0 + 1.5 + 1.5 = 10.000 pts = 10_000 milli)
        let mut totals = HashMap::new();
        totals.insert(ExamSection::PartI, 3_000);
        totals.insert(ExamSection::PartIi, 4_000);
        totals.insert(ExamSection::PartIii, 1_500);
        totals.insert(ExamSection::PartIv, 1_500);
        let cfg1 = SectionScoringConfig {
            mode: SectionScoringMode::PerSectionTotal,
            section_totals_milli: totals,
            per_question_milli: HashMap::new(),
            tf_tiers_milli: [0, 100, 250, 500, 1000],
        };
        let total_milli = crate::scoring::apply_section_scoring(&mut exam.questions, &cfg1)
            .expect("apply mode 1");
        assert_eq!(total_milli, 10_000);
        let sum_centi: i64 = exam.questions.iter().map(|q| q.effective_points_centi()).sum();
        assert_eq!(sum_centi, 1_000);

        // Mode 2: per_question_by_part + custom Part II tiers
        let mut per_q = HashMap::new();
        per_q.insert(ExamSection::PartI, 250); // 3 * 0.25 = 0.75
        per_q.insert(ExamSection::PartIi, 1_000); // 1 * 1.00 = 1.00
        per_q.insert(ExamSection::PartIii, 500); // 1 * 0.50 = 0.50
        per_q.insert(ExamSection::PartIv, 2_000); // 1 * 2.00 = 2.00
        let cfg2 = SectionScoringConfig {
            mode: SectionScoringMode::PerQuestionByPart,
            section_totals_milli: HashMap::new(),
            per_question_milli: per_q,
            tf_tiers_milli: [0, 200, 400, 700, 1000],
        };
        let total_milli2 = crate::scoring::apply_section_scoring(&mut exam.questions, &cfg2)
            .expect("apply mode 2");
        assert_eq!(total_milli2, 4_250);
        assert_eq!(
            crate::scoring::score_true_false_group_milli(3, &cfg2.tf_tiers_milli, 1_000),
            700
        );
        assert_eq!(
            crate::scoring::milli_to_decimal(total_milli2).to_string(),
            "4.250"
        );
    }

    #[test]
    fn custom_share_code_validation_and_one_tap_write_response() {
        // Trims & uppercases valid 6-12 alphanumeric codes
        assert_eq!(validate_and_normalize_share_code(" ab12cd ").unwrap(), "AB12CD");
        assert_eq!(
            validate_and_normalize_share_code("TOAN12HK1202").unwrap(),
            "TOAN12HK1202"
        );
        // Rejects too short (<6), too long (>12), dashes/spaces/symbols
        assert_eq!(
            validate_and_normalize_share_code("ABC12").unwrap_err().code_str(),
            "INVALID_SHARE_CODE"
        );
        assert_eq!(
            validate_and_normalize_share_code("ABCDEFGHIJKLM").unwrap_err().code_str(),
            "INVALID_SHARE_CODE"
        );
        assert_eq!(
            validate_and_normalize_share_code("TOAN-123").unwrap_err().code_str(),
            "INVALID_SHARE_CODE"
        );
        // Auto-generated default 8-char code passes strict validator
        let generated = generate_share_code_8_12(8);
        assert_eq!(generated.len(), 8);
        assert_eq!(validate_and_normalize_share_code(&generated).unwrap(), generated);

        // Unified code resolver supports strict share_code, FE dual payload, and legacy custom_slug
        assert_eq!(
            resolve_exam_code_input(None, Some(" toan12a1 ")).unwrap(),
            Some(("TOAN12A1".into(), "toan12a1".into(), None))
        );
        assert_eq!(
            resolve_exam_code_input(Some("TOAN12A1"), Some("TOAN12A1")).unwrap(),
            Some(("TOAN12A1".into(), "toan12a1".into(), None))
        );
        assert_eq!(
            resolve_exam_code_input(Some("toan-12-giua-ky-2026"), Some("toan-12-giua-ky-2026")).unwrap(),
            Some((
                "toan-12-giua-ky-2026".into(),
                "toan-12-giua-ky-2026".into(),
                Some("toan-12-giua-ky-2026".into()),
            ))
        );
        assert_eq!(
            resolve_exam_code_input(None, Some("BAD-1")).unwrap_err().code_str(),
            "INVALID_SHARE_CODE"
        );
        assert_eq!(resolve_exam_code_input(None, None).unwrap(), None);

        // ExamWriteResponse exposes { id, code, share_code, passages, organization, school_year, original_code, section_scores }
        let mut exam = rich_exam_with_secrets();
        exam.organization = "Sở GD&ĐT Hà Nội".into();
        exam.school_year = "2025-2026".into();
        exam.original_code = "101".into();
        exam.section_scores.insert("PART_I".into(), 3.0);
        let resp = ExamWriteResponse::from(exam);
        let val = serde_json::to_value(&resp).expect("serialize write response");
        assert_eq!(val["id"], "exam-sec-1");
        assert_eq!(val["code"], "SEC2026");
        assert_eq!(val["share_code"], "SEC2026");
        assert_eq!(val["organization"], "Sở GD&ĐT Hà Nội");
        assert_eq!(val["school_year"], "2025-2026");
        assert_eq!(val["original_code"], "101");
        assert_eq!(val["section_scores"]["PART_I"], 3.0);
        assert!(val.get("access_password_hash").is_none());
    }

    #[test]
    fn remedial_exam_builder_preserves_linked_passages_and_enforces_private_practice() {
        let mut exam = rich_exam_with_secrets();
        exam.passages = vec![
            ReadingPassage {
                id: "p1".into(),
                title: "Đoạn văn 1".into(),
                content: "Ngữ liệu 1".into(),
                media_urls: vec!["/api/media/m1".into()],
                question_indices: vec![0, 1],
            },
            ReadingPassage {
                id: "p2".into(),
                title: "Đoạn văn 2 (không dùng)".into(),
                content: "Ngữ liệu 2".into(),
                media_urls: vec![],
                question_indices: vec![2],
            },
        ];
        exam.questions[0].passage_id = Some("p1".into());
        exam.questions[1].passage_id = Some("p1".into());
        exam.questions[2].passage_id = Some("p2".into());

        // Select only q1 (index 0, linked to p1) and q4 (index 3, unlinked)
        let selected = vec![exam.questions[0].clone(), exam.questions[3].clone()];
        let creator = User {
            id: "student-9".into(),
            username: "s9".into(),
            email: "s9@example.com".into(),
            full_name: "HS 9".into(),
            role: Role::Student,
            password_hash: String::new(),
            is_active: true,
            email_verified: true,
            education_level: "THPT".into(),
            grade_level: "12".into(),
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: vec![],
            default_graphics_tier: None,
            token_version: 0,
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        let remedial = build_remedial_practice_exam(
            &creator,
            "Ôn lại câu sai".into(),
            "Mô tả".into(),
            "Toán".into(),
            "12".into(),
            "12".into(),
            String::new(),
            String::new(),
            "REM12345".into(),
            selected,
            &exam.passages,
            Some(exam.id.clone()),
        );
        assert_eq!(remedial.visibility, Visibility::Private);
        assert_eq!(remedial.exam_mode, ExamMode::Practice);
        assert!(remedial.shuffle_questions);
        assert!(remedial.shuffle_options);
        assert_eq!(remedial.duration_minutes, 10); // max(10, 2 * 2)
        assert_eq!(remedial.passages.len(), 1);
        assert_eq!(remedial.passages[0].id, "p1");
        assert_eq!(remedial.passages[0].question_indices, vec![0]);

        // RBAC guard: exam owner & admin can manage exam (proctor-logs / analytics remedial); other students cannot
        let other_student = User { id: "other-u".into(), ..creator.clone() };
        assert!(!can_manage_exam(&exam, &other_student));
        let owner = User { id: "teacher-1".into(), role: Role::Teacher, ..creator.clone() };
        assert!(can_manage_exam(&exam, &owner));
        let admin = User { id: "admin-1".into(), role: Role::Admin, ..creator };
        assert!(can_manage_exam(&exam, &admin));
    }
}
