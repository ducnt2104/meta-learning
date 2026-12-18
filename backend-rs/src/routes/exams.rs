use crate::analytics::{compute_analytics, export_submissions_csv, grade_answers, LeaderboardEntry};
use crate::auth::{extract_guest_header, generate_short_code, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::extract::{extract_document, parse_exam_text_regex, MAX_UPLOAD_BYTES};
use crate::gemini::{strip_json_fences, wrap_untrusted_input, SYS_PROMPT_EXAM_GEN, SYS_PROMPT_EXPLAIN};
use crate::models::{
    default_duration, default_max_attempts, default_true, now_iso, AnswerEntry, Exam,
    ExamAttempt, PublicQuestion, Question, QuestionTiming, Role, Submission, SubmissionDetail,
};
use crate::state::AppState;
use crate::worker::BgJob;
use argon2::password_hash::rand_core::{OsRng, RngCore};
use axum::body::to_bytes;
use axum::extract::{Multipart, Path, Request, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{Json, RequestExt};
use futures_util::TryStreamExt;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};
use serde_json::json;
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
    pub require_login: bool,
    pub show_result_immediately: bool,
    pub ask_class_name: bool,
    pub max_attempts: u32,
    pub is_published: bool,
    pub question_count: usize,
    pub questions: Vec<PublicQuestion>,
}

#[derive(Deserialize)]
pub struct StartExamRequest {
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub guest_session_id: Option<String>,
}

#[derive(Serialize)]
pub struct StartedQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    /// Maps display option index -> original option index in the stored exam question.
    pub option_order: Vec<usize>,
    pub topic_tag: String,
    pub difficulty: String,
    pub image_url: Option<String>,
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
    pub score: Option<f64>,
    pub correct_count: Option<usize>,
    pub total_questions: usize,
    pub time_spent_seconds: u64,
    pub tab_switch_count: u32,
    pub is_late: bool,
    pub message: String,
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
    auth.require_teacher_or_admin()?;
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
    auth.require_teacher_or_admin()?;
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề đề thi."));
    }
    let questions = sanitize_questions(req.questions)?;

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
        max_attempts: req.max_attempts.clamp(1, 100),
        is_published: req.is_published,
        questions,
        created_at: now.clone(),
        updated_at: now,
    };

    col.insert_one(&exam).await?;
    Ok(Json(exam))
}

pub async fn parse_exam_file(
    State(state): State<AppState>,
    auth: AuthUser,
    req: Request,
) -> AppResult<Json<crate::extract::ParsedExamResult>> {
    auth.require_teacher_or_admin()?;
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
    auth: AuthUser,
    Json(req): Json<GenerateExamAiRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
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
    auth.require_teacher_or_admin()?;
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
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let _existing = find_owned_exam(&db, &id, &auth).await?;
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
        set_doc.insert("max_attempts", v.clamp(1, 100) as i64);
    }
    if let Some(v) = req.is_published {
        set_doc.insert("is_published", v);
    }
    if let Some(qs) = req.questions {
        let sanitized = sanitize_questions(qs)?;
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

pub async fn delete_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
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
    auth.require_teacher_or_admin()?;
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

fn exam_to_public_meta(exam: Exam) -> PublicExamMeta {
    // NEVER leak correct_index or explanation on public GET!
    let questions = exam
        .questions
        .iter()
        .map(|q| PublicQuestion {
            id: q.id.clone(),
            content: q.content.clone(),
            options: q.options.clone(),
            topic_tag: q.topic_tag.clone(),
            difficulty: q.difficulty.clone(),
            image_url: q.image_url.clone(),
        })
        .collect();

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
        require_login: exam.require_login,
        show_result_immediately: exam.show_result_immediately,
        ask_class_name: exam.ask_class_name,
        max_attempts: exam.max_attempts,
        is_published: exam.is_published,
        question_count: exam.questions.len(),
        questions,
    }
}

async fn load_exam_by_code_cached(state: &AppState, db: &mongodb::Database, code: &str) -> AppResult<Exam> {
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
    Path(share_code): Path<String>,
) -> AppResult<Response> {
    let code = share_code.trim().to_ascii_uppercase();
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

    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;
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

    if !exam.is_published {
        return Err(AppError::forbidden(
            "EXAM_CLOSED",
            "Đề thi hiện đang tạm đóng.",
        ));
    }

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

    // Enforce max_attempts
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
    if prior_attempts >= exam.max_attempts as u64 {
        return Err(AppError::forbidden(
            "MAX_ATTEMPTS_REACHED",
            format!("Bạn đã hết số lượt làm bài cho phép ({} lượt).", exam.max_attempts),
        ));
    }

    let mut q_order: Vec<usize> = (0..exam.questions.len()).collect();
    if exam.shuffle_questions {
        shuffle_usize(&mut q_order);
    }

    let mut option_orders: Vec<Vec<usize>> = Vec::with_capacity(exam.questions.len());
    let mut started_questions: Vec<StartedQuestion> = Vec::with_capacity(exam.questions.len());

    for &orig_q_idx in &q_order {
        let q = &exam.questions[orig_q_idx];
        let mut opt_order: Vec<usize> = (0..q.options.len()).collect();
        if exam.shuffle_options {
            shuffle_usize(&mut opt_order);
        }
        let shuffled_opts = opt_order
            .iter()
            .filter_map(|&idx| q.options.get(idx).cloned())
            .collect();
        started_questions.push(StartedQuestion {
            id: q.id.clone(),
            content: q.content.clone(),
            options: shuffled_opts,
            option_order: opt_order.clone(),
            topic_tag: q.topic_tag.clone(),
            difficulty: q.difficulty.clone(),
            image_url: q.image_url.clone(),
        });
        option_orders.push(opt_order);
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let expires_at_ms = now_ms + (exam.duration_minutes as i64) * 60 * 1000;
    let attempt_id = Uuid::new_v4().to_string();

    let attempt = ExamAttempt {
        attempt_id: attempt_id.clone(),
        exam_id: exam.id.clone(),
        share_code: code,
        student_id,
        guest_session_id,
        student_name,
        class_name: req.class_name.trim().to_string(),
        question_order: q_order,
        option_orders,
        started_at_ms: now_ms,
        expires_at_ms,
        submitted: false,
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
        questions: started_questions,
    }))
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

    // Enforce server-side timer with 15s grace window for network latency
    let now_ms = chrono::Utc::now().timestamp_millis();
    let is_late = now_ms > attempt.expires_at_ms + 15_000;
    let raw_elapsed_secs = ((now_ms - attempt.started_at_ms).max(0) / 1000) as u64;
    let max_secs = (exam.duration_minutes as u64) * 60 + 15;
    let time_spent_seconds = raw_elapsed_secs.min(max_secs);

    let (score, correct_count, details) = grade_answers(&exam.questions, &req.answers);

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
        attempt_id: Some(attempt.attempt_id),
        exam_title: exam.title.clone(),
        subject: exam.subject.clone(),
        share_code: exam.share_code.clone(),
        student_id,
        guest_session_id,
        student_name,
        class_name,
        answers: req.answers,
        question_timings: req.question_timings,
        score,
        correct_count,
        total_questions: exam.questions.len(),
        time_spent_seconds,
        tab_switch_count: req.tab_switch_count,
        is_late,
        client_id: None,
        submitted_at: now_iso(),
    };

    db.collection::<Submission>("submissions")
        .insert_one(&submission)
        .await?;

    // Non-blocking background post-processing (instant response to student)
    state.worker.try_send(BgJob::InvalidateLeaderboard {
        exam_id: exam.id.clone(),
    });
    state.worker.try_send(BgJob::RecomputeExamStats {
        exam_id: exam.id.clone(),
    });
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "EXAM_SUBMITTED".to_string(),
        message: format!("{} nộp đề {} ({:.2}/10)", submission.student_name, exam.share_code, score),
        actor: Some(submission.student_name.clone()),
    });

    if exam.show_result_immediately {
        Ok(Json(SubmitExamResponse {
            submission_id,
            show_result_immediately: true,
            score: Some(score),
            correct_count: Some(correct_count),
            total_questions: exam.questions.len(),
            time_spent_seconds,
            tab_switch_count: req.tab_switch_count,
            is_late,
            message: if is_late {
                "Bài làm đã được ghi nhận (nộp quá giờ nhẹ).".to_string()
            } else {
                "Nộp bài thành công!".to_string()
            },
            details: Some(details),
        }))
    } else {
        Ok(Json(SubmitExamResponse {
            submission_id,
            show_result_immediately: false,
            score: None,
            correct_count: None,
            total_questions: exam.questions.len(),
            time_spent_seconds,
            tab_switch_count: req.tab_switch_count,
            is_late,
            message: "Đã nộp bài thành công! Giáo viên sẽ công bố điểm sau khi kết thúc đợt thi.".to_string(),
            details: None,
        }))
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
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;

    if let Some(cached) = state.cache.leaderboards.get(&exam.id).await {
        state.cache.record_hit();
        return Ok((
            StatusCode::OK,
            [(header::HeaderName::from_static("x-cache"), "HIT")],
            Json(cached),
        )
            .into_response());
    }
    state.cache.record_miss();

    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "score": -1, "time_spent_seconds": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let lb: Vec<LeaderboardEntry> = crate::analytics::build_leaderboard(&subs);
    state.cache.leaderboards.insert(exam.id, lb.clone()).await;

    Ok((
        StatusCode::OK,
        [(header::HeaderName::from_static("x-cache"), "MISS")],
        Json(lb),
    )
        .into_response())
}

pub async fn get_analytics(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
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
    Ok(Json(json!({
        "exam_id": exam.id,
        "title": exam.title,
        "share_code": exam.share_code,
        "total_submissions": analytics.total_submissions,
        "mean": analytics.mean,
        "median": analytics.median,
        "min": analytics.min,
        "max": analytics.max,
        "histogram": analytics.histogram,
        "item_analysis": analytics.item_analysis,
        "leaderboard": analytics.leaderboard,
        "submissions": subs,
    })))
}

pub async fn export_csv(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Response> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let exam = find_owned_exam(&db, &id, &auth).await?;
    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "score": -1, "time_spent_seconds": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let leaderboard = crate::analytics::build_leaderboard(&subs);
    let csv = export_submissions_csv(&exam.title, &leaderboard);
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

async fn find_owned_exam(db: &mongodb::Database, id: &str, auth: &AuthUser) -> AppResult<Exam> {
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

async fn unique_share_code(col: &mongodb::Collection<Exam>) -> AppResult<String> {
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
        if q.options.len() < 2 {
            return Err(AppError::bad_request("Mỗi câu hỏi cần ít nhất 2 phương án trả lời."));
        }
        if q.correct_index >= q.options.len() {
            return Err(AppError::bad_request("Chỉ số đáp án đúng vượt quá số phương án."));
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
            .to_ascii_lowercase()
            .as_str()
        {
            "easy" | "dễ" => "easy",
            "hard" | "khó" => "hard",
            _ => "medium",
        }
        .to_string();

        out.push(Question {
            id: Uuid::new_v4().to_string(),
            content: content.to_string(),
            options,
            correct_index,
            explanation,
            topic_tag,
            difficulty,
            image_url: None,
        });
    }
    out
}

fn shuffle_usize(slice: &mut [usize]) {
    if slice.len() <= 1 {
        return;
    }
    for i in (1..slice.len()).rev() {
        let j = (OsRng.next_u64() as usize) % (i + 1);
        slice.swap(i, j);
    }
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
            Question {
                id: Uuid::new_v4().to_string(),
                content: if i < templates.len() {
                    content.clone()
                } else {
                    format!("[Mở rộng #{}] {}", i + 1, content)
                },
                options: options.clone(),
                correct_index: *correct_index,
                explanation: (*explanation).to_string(),
                topic_tag: if subject.trim().is_empty() { t.to_string() } else { subject.trim().to_string() },
                difficulty: (*difficulty).to_string(),
                image_url: None,
            }
        })
        .collect()
}
