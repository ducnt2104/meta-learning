use crate::access::{
    check_exam_schedule, check_max_attempts, evaluate_review_access, extract_room_token,
    hash_exam_password, parse_iso_ms, verify_exam_room_token, ReviewAccessLevel,
};
use crate::analytics::compute_analytics;
use crate::auth::{extract_guest_header, generate_short_code, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::extract::{extract_document, parse_exam_text_regex, MAX_UPLOAD_BYTES};
use crate::gemini::{strip_json_fences, wrap_untrusted_input, SYS_PROMPT_EXAM_GEN, SYS_PROMPT_EXPLAIN};
use crate::leaderboard::build_azota_leaderboard_v2;
use crate::matrix::{
    build_attempt_snapshot, draw_fresh_sub_exam_questions, draw_sub_exam_questions,
    parse_group_id, sample_questions_by_matrix, validate_sub_exam_config,
};
use crate::models::{
    default_duration, default_max_attempts, default_true, now_iso, AnswerEntry, AntiCheatConfig,
    AttemptSnapshot, Exam, ExamAttempt, ExamMatrix, ExamMode, ExamSection, InteractiveGraphSpec,
    LeaderboardConfig, LeaderboardMode, PublicQuestion, PublicTrueFalseSubItem, Question,
    QuestionBankItem, QuestionTiming, QuestionType, ReviewPolicy, Role, ScoringRule,
    SectionScoreSummary, SubExamConfig, SubExamMode, Submission, SubmissionDetail, Visibility,
};
use crate::scoring::{build_cognitive_and_topic_breakdown, centi_to_points, grade_snapshot};
use crate::state::AppState;
use crate::worker::BgJob;
use axum::body::to_bytes;
use axum::extract::{Multipart, Path, Request, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{Json, RequestExt};
use futures_util::TryStreamExt;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Serialize)]
pub struct ExamSummary {
    #[serde(flatten)]
    pub exam: Exam,
    pub submission_count: u64,
    pub question_count: usize,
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
    pub class_id: Option<String>,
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
    pub matrix_id: Option<String>,
    #[serde(default)]
    pub dynamic_matrix_enabled: Option<bool>,
}

#[derive(Deserialize)]
pub struct UpdateExamRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub class_id: Option<String>,
    pub duration_minutes: Option<u32>,
    pub shuffle_questions: Option<bool>,
    pub shuffle_options: Option<bool>,
    pub require_login: Option<bool>,
    pub show_result_immediately: Option<bool>,
    pub ask_class_name: Option<bool>,
    pub max_attempts: Option<u32>,
    pub is_published: Option<bool>,
    pub questions: Option<Vec<Question>>,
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
    pub matrix_id: Option<String>,
    pub dynamic_matrix_enabled: Option<bool>,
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
    pub creator_name: String,
}

#[derive(Deserialize)]
pub struct StartExamRequest {
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub guest_session_id: Option<String>,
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
    pub mermaid_diagram: Option<String>,
    pub interactive_graph: Option<InteractiveGraphSpec>,
}

#[derive(Serialize)]
pub struct StartExamResponse {
    pub attempt_id: String,
    pub exam_id: String,
    pub title: String,
    pub duration_minutes: u32,
    pub started_at_ms: i64,
    pub expires_at_ms: i64,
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
    pub questions: Vec<StartedQuestion>,
}

#[derive(Deserialize)]
pub struct SubmitExamRequest {
    pub attempt_id: String,
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub guest_session_id: Option<String>,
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
    pub details: Option<Vec<SubmissionDetail>>,
}

#[derive(Deserialize)]
pub struct ExplainQuestionRequest {
    pub question_content: String,
    pub options: Vec<String>,
    pub selected_index: Option<usize>,
    pub correct_index: Option<usize>,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub context: String,
}

pub async fn list_exams(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<Vec<ExamSummary>>> {
    // Both TEACHER & STUDENT can list exams they created; ADMIN sees all.
    let db = state.db.get().await?;
    let filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! { "creator_id": &auth.user.id }
    };
    let exams = db
        .collection::<Exam>("exams")
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let subs_col = db.collection::<mongodb::bson::Document>("submissions");
    let mut out = Vec::with_capacity(exams.len());
    for exam in exams {
        let count = subs_col.count_documents(doc! { "exam_id": &exam.id }).await.unwrap_or(0);
        let qcount = exam.questions.len();
        out.push(ExamSummary {
            exam,
            submission_count: count,
            question_count: qcount,
        });
    }
    Ok(Json(out))
}

pub async fn create_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateExamRequest>,
) -> AppResult<Json<Exam>> {
    // Both TEACHER & STUDENT can create their own exams!
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề đề thi."));
    }
    let questions = sanitize_questions(req.questions)?;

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
    let share_code = unique_share_code(&col).await?;
    let now = now_iso();

    let exam = Exam {
        id: Uuid::new_v4().to_string(),
        title,
        description: req.description.trim().to_string(),
        subject: req.subject.trim().to_string(),
        grade: req.grade.trim().to_string(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        class_id: req.class_id.filter(|s| !s.trim().is_empty()),
        share_code,
        duration_minutes: req.duration_minutes.clamp(1, 300),
        shuffle_questions: req.shuffle_questions,
        shuffle_options: req.shuffle_options,
        require_login: req.require_login,
        show_result_immediately: req.show_result_immediately,
        ask_class_name: req.ask_class_name,
        max_attempts: req.max_attempts.min(100), // 0 = Unlimited!
        is_published: req.is_published,
        questions,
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
        matrix_id: req.matrix_id.filter(|s| !s.trim().is_empty()),
        parent_exam_id: None,
        sub_exam_code: None,
        dynamic_matrix_enabled: req.dynamic_matrix_enabled.unwrap_or(false),
        created_at: now.clone(),
        updated_at: now,
    };

    col.insert_one(&exam).await?;
    Ok(Json(exam))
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
                        "duration_minutes": req.duration_minutes.clamp(5, 180),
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
        "duration_minutes": req.duration_minutes.clamp(5, 180),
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
    Ok(Json(exam))
}

pub async fn update_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateExamRequest>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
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
    }
    if let Some(v) = req.class_id {
        if v.trim().is_empty() {
            set_doc.insert("class_id", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("class_id", v.trim());
        }
    }
    if let Some(v) = req.duration_minutes {
        set_doc.insert("duration_minutes", v.clamp(1, 300) as i64);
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
        Some(sanitize_questions(qs)?)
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

    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc }).await?;
    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    state.cache.invalidate_exam(&updated.share_code, &updated.id).await;
    Ok(Json(updated))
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

pub async fn delete_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
    db.collection::<Exam>("exams").delete_one(doc! { "id": &id }).await?;
    db.collection::<Submission>("submissions").delete_many(doc! { "exam_id": &id }).await?;
    db.collection::<ExamAttempt>("exam_attempts").delete_many(doc! { "exam_id": &id }).await?;
    state.cache.invalidate_exam(&existing.share_code, &existing.id).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn duplicate_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let existing = find_owned_exam(&db, &id, &auth).await?;
    let col = db.collection::<Exam>("exams");
    let share_code = unique_share_code(&col).await?;
    let now = now_iso();

    let mut copy = existing;
    copy.id = Uuid::new_v4().to_string();
    copy.title = format!("{} (Bản sao)", copy.title);
    copy.share_code = share_code;
    copy.creator_id = auth.user.id.clone();
    copy.creator_name = auth.user.full_name.clone();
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
    Ok(Json(copy))
}

// =========================================================================
// PUBLIC EXAM ACCESS, SERVER-TRACKED START & SUBMIT
// =========================================================================

pub async fn featured_exams(State(state): State<AppState>) -> AppResult<Json<Vec<PublicExamMeta>>> {
    let db = state.db.get().await?;
    let col = db.collection::<Exam>("exams");
    let preferred = vec!["TOAN11", "LY11PRO", "ENG2026", "TIN2026"];
    let mut exams = col
        .find(doc! { "share_code": { "$in": &preferred }, "is_published": true })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    if exams.is_empty() {
        exams = col
            .find(doc! { "is_published": true })
            .sort(doc! { "created_at": -1 })
            .limit(4)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
    } else {
        exams.sort_by_key(|e| {
            preferred
                .iter()
                .position(|c| *c == e.share_code)
                .unwrap_or(99)
        });
    }

    let metas = exams.into_iter().map(exam_to_public_meta).collect();
    Ok(Json(metas))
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
        creator_name: exam.creator_name,
    }
}

pub async fn load_exam_by_code_cached(state: &AppState, db: &mongodb::Database, code: &str) -> AppResult<Exam> {
    if let Some(cached) = state.cache.exams_by_code.get(code).await {
        state.cache.record_hit();
        return Ok(cached);
    }
    state.cache.record_miss();
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "share_code": code })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi với mã này."))?;
    state
        .cache
        .exams_by_code
        .insert(code.to_string(), exam.clone())
        .await;
    Ok(exam)
}

pub async fn get_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(share_code): Path<String>,
) -> AppResult<Response> {
    let code = share_code.trim().to_ascii_uppercase();
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;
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
        return Ok((
            StatusCode::OK,
            [(header::HeaderName::from_static("x-cache"), "BYPASS")],
            Json(meta),
        )
            .into_response());
    }
    if let Some(cached) = state.cache.public_exams.get(&code).await {
        state.cache.record_hit();
        return Ok((
            StatusCode::OK,
            [(header::HeaderName::from_static("x-cache"), "HIT")],
            Json(cached),
        )
            .into_response());
    }
    state.cache.record_miss();

    let meta = exam_to_public_meta(exam);
    state.cache.public_exams.insert(code, meta.clone()).await;

    Ok((
        StatusCode::OK,
        [(header::HeaderName::from_static("x-cache"), "MISS")],
        Json(meta),
    )
        .into_response())
}

pub async fn start_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
    Json(req): Json<StartExamRequest>,
) -> AppResult<Json<StartExamResponse>> {
    let code = share_code.trim().to_ascii_uppercase();
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;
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
    if !exam.is_published {
        return Err(AppError::forbidden(
            "EXAM_CLOSED",
            "Đề thi hiện đang tạm đóng.",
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

    if exam.require_login && opt_auth.0.is_none() {
        return Err(AppError::unauthorized(
            "Đề thi này yêu cầu đăng nhập tài khoản trước khi làm bài.",
        ));
    }

    let guest_session_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers));

    let student_id = opt_auth.0.as_ref().map(|u| u.id.clone());
    let student_name = if !req.student_name.trim().is_empty() {
        req.student_name.trim().to_string()
    } else if let Some(u) = &opt_auth.0 {
        u.full_name.clone()
    } else {
        return Err(AppError::bad_request("Vui lòng nhập họ và tên để bắt đầu làm bài."));
    };

    // Enforce max_attempts (0 = Unlimited!)
    let subs_col = db.collection::<Submission>("submissions");
    let prior_attempts = if let Some(ref sid) = student_id {
        subs_col
            .count_documents(doc! { "exam_id": &exam.id, "student_id": sid })
            .await?
    } else if let Some(ref gid) = guest_session_id {
        subs_col
            .count_documents(doc! { "exam_id": &exam.id, "guest_session_id": gid })
            .await?
    } else {
        0
    };
    check_max_attempts(exam.max_attempts, prior_attempts)?;

    // Resolve question pool: Dynamic Matrix OR Azota Sub-Exam OR full parent exam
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
        let (drawn, newly_fixed_ids) = draw_sub_exam_questions(&exam.questions, &sub_cfg)?;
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

    let attempt_id = Uuid::new_v4().to_string();
    let available_to_ms = parse_iso_ms(exam.available_to.as_deref());
    let snapshot = build_attempt_snapshot(
        &attempt_id,
        &exam,
        &pool_questions,
        sub_exam_code.clone(),
        available_to_ms,
        now_ms,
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

    let expires_at_ms = now_ms + (exam.duration_minutes as i64) * 60 * 1000;
    let attempt = ExamAttempt {
        attempt_id: attempt_id.clone(),
        exam_id: exam.id.clone(),
        share_code: exam.share_code.clone(),
        student_id,
        guest_session_id,
        student_name,
        class_name: req.class_name.trim().to_string(),
        question_order: q_order,
        option_orders,
        started_at_ms: now_ms,
        expires_at_ms,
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
        expires_at_ms,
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
        questions: started_questions,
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
        mermaid_diagram: q.mermaid_diagram.clone(),
        interactive_graph: q.interactive_graph.clone(),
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
    }
}

pub async fn submit_public_exam(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
    Json(req): Json<SubmitExamRequest>,
) -> AppResult<Json<SubmitExamResponse>> {
    let code = share_code.trim().to_ascii_uppercase();
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;

    // Atomically lock attempt so double-submit race conditions are impossible
    let attempts_col = db.collection::<ExamAttempt>("exam_attempts");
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

    // Enforce server-side timer & schedule window with 15s grace window for network latency
    let now_ms = chrono::Utc::now().timestamp_millis();
    check_exam_schedule(
        exam.available_from.as_deref(),
        exam.available_to.as_deref(),
        now_ms,
        true,
    )?;
    let is_late = now_ms > attempt.expires_at_ms + 15_000;
    let max_ms = ((exam.duration_minutes as u64) * 60 + 15) * 1000;
    let duration_ms = ((now_ms - attempt.started_at_ms).max(0) as u64).min(max_ms);
    let time_spent_seconds = duration_ms / 1000;

    // Grade against immutable AttemptSnapshot (never mutated parent exam!)
    let snapshot_opt = db
        .collection::<AttemptSnapshot>("attempt_snapshots")
        .find_one(doc! { "attempt_id": &attempt.attempt_id })
        .await?;
    let snapshot = match snapshot_opt {
        Some(s) => s,
        None => build_attempt_snapshot(
            &attempt.attempt_id,
            &exam,
            &exam.questions,
            attempt.sub_exam_code.clone(),
            parse_iso_ms(exam.available_to.as_deref()),
            attempt.started_at_ms,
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

    let student_id = opt_auth
        .0
        .as_ref()
        .map(|u| u.id.clone())
        .or(attempt.student_id.clone());
    let guest_session_id = req
        .guest_session_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| extract_guest_header(&headers))
        .or(attempt.guest_session_id.clone());

    let student_name = if !req.student_name.trim().is_empty() {
        req.student_name.trim().to_string()
    } else {
        attempt.student_name.clone()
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
        guest_session_id,
        student_name,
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

    if student_id.is_some() {
        state.worker.try_send(BgJob::RecordMistakes {
            submission_id: submission_id.clone(),
            attempt_id: attempt.attempt_id.clone(),
        });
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
                    "Đã nộp bài! Câu tự luận đang chờ giáo viên chấm tay (chưa cấu hình GEMINI_API_KEYS)."
                        .to_string()
                }
            } else if is_late {
                "Bài làm đã được ghi nhận (nộp quá giờ nhẹ).".to_string()
            } else {
                "Nộp bài thành công!".to_string()
            },
            section_scores: Some(graded.section_scores),
            details: Some(graded.details),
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
    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "submitted_at": -1 })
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
        .sort(doc! { "total_score_centi": -1, "duration_ms": 1, "submitted_at_ms": 1 })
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
) -> AppResult<Json<Vec<Submission>>> {
    let db = state.db.get().await?;
    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "student_id": &auth.user.id })
        .sort(doc! { "submitted_at": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(subs))
}

pub async fn explain_question(
    State(state): State<AppState>,
    Json(req): Json<ExplainQuestionRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if req.question_content.trim().is_empty() {
        return Err(AppError::bad_request("Thiếu nội dung câu hỏi cần giải thích."));
    }
    let opts_text = req
        .options
        .iter()
        .enumerate()
        .map(|(i, o)| format!("{}. {}", (b'A' + i as u8) as char, o))
        .collect::<Vec<_>>()
        .join("\n");

    let sel_str = req
        .selected_index
        .map(|i| format!("{}", (b'A' + i as u8) as char))
        .unwrap_or_else(|| "Chưa chọn".to_string());
    let cor_str = req
        .correct_index
        .map(|i| format!("{}", (b'A' + i as u8) as char))
        .unwrap_or_else(|| "Chưa rõ".to_string());

    let prompt = format!(
        "Môn: {}\nĐáp án học sinh chọn: {sel_str}\nĐáp án đúng: {cor_str}\n{}\nCâu hỏi và lựa chọn:\n{}",
        req.subject,
        if req.context.trim().is_empty() {
            String::new()
        } else {
            format!("Ngữ cảnh: {}", req.context.trim())
        },
        wrap_untrusted_input(&format!("{}\n{}", req.question_content, opts_text))
    );

    let cache_key = format!(
        "explain|{}|{sel_str}|{cor_str}|{}",
        req.subject.to_ascii_lowercase(),
        req.question_content.trim()
    );
    if let Some((cached, source)) = state.cache.ai_cache.get(&cache_key).await {
        state.cache.record_hit();
        return Ok(Json(json!({
            "explanation": cached,
            "source": source
        })));
    }
    state.cache.record_miss();

    let gemini = state.gemini.clone();
    let cache = state.cache.clone();
    let prompt_c = prompt.clone();
    let key_c = cache_key.clone();
    let sf_res = state
        .singleflight_text
        .run(cache_key, move || async move {
            let text = gemini
                .generate(SYS_PROMPT_EXPLAIN, &prompt_c, None, false)
                .await?;
            let clean = text.trim().to_string();
            cache
                .ai_cache
                .insert(key_c, (clean.clone(), "ai".to_string()))
                .await;
            Ok(clean)
        })
        .await;

    if let Ok(explanation) = sf_res {
        return Ok(Json(json!({
            "explanation": explanation,
            "source": "ai"
        })));
    }

    let fallback = format!(
        "Đáp án đúng là **{}**{}. Hãy đọc kỹ từ khóa trọng tâm trong câu hỏi và đối chiếu với định nghĩa cơ bản của chủ đề {} để tránh nhầm với các phương án gây nhiễu.",
        cor_str,
        req.correct_index
            .and_then(|i| req.options.get(i))
            .map(|o| format!(" ({o})"))
            .unwrap_or_default(),
        if req.subject.trim().is_empty() { "bài học" } else { req.subject.trim() }
    );
    Ok(Json(json!({
        "explanation": fallback,
        "source": "template_fallback"
    })))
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
    for _ in 0..10 {
        let code = generate_short_code(6);
        if col.find_one(doc! { "share_code": &code }).await?.is_none() {
            return Ok(code);
        }
    }
    Err(AppError::internal("Không thể sinh mã chia sẻ đề thi duy nhất."))
}

fn sanitize_questions(raw: Vec<Question>) -> AppResult<Vec<Question>> {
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
        if q.points_centi.map(|p| p <= 0).unwrap_or(true) {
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
    let templates = vec![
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
        };

        Exam {
            id: "exam-sec-1".into(),
            title: "Đề bảo mật v2".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            creator_id: "teacher-1".into(),
            creator_name: "GV".into(),
            class_id: None,
            share_code: "SEC2026".into(),
            duration_minutes: 90,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 0,
            is_published: true,
            questions: vec![mcq, tf, sa, essay],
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
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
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
            expires_at_ms: 5_401_000,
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
            questions: started_qs,
        };
        let json_str = serde_json::to_string(&resp).expect("serialize start resp");
        assert_no_secret_keys_or_values(&json_str);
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

        let ans = vec![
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
}
