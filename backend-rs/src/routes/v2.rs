use crate::access::{
    can_manage_bank, can_manage_exam, can_view_bank, evaluate_review_access,
    verify_exam_password, ReviewAccessLevel, sign_exam_room_token,
};
use crate::auth::{AuthUser, OptionalAuthUser};
use crate::docx_parser::{
    convert_doc_to_docx_if_available, is_legacy_doc, parse_docx_smart, parse_plain_text_smart,
    parse_with_ai_chunked, ImportPreviewResult,
};
use crate::error::{AppError, AppResult};
use crate::extract::{detect_magic_type, extract_document, DetectedFileType, MAX_UPLOAD_BYTES};
use crate::leaderboard::{build_azota_leaderboard_v2, AzotaLeaderboardResponse};
use crate::models::{
    now_iso, AnswerEntry, AttemptSnapshot, CheatLogEntry, CognitiveLevel, Exam, ExamAttempt,
    ExamMatrix, ExamMedia, ExamMode, ExamSection, GradedBy, GradingStatus, LeaderboardMode,
    MatrixRule, MistakeNotebookEntry, Question, QuestionBank, QuestionBankItem, QuestionTiming,
    QuestionType, ReviewPolicy, Role, RubricCriterion, ScoringRule, SubExam, Submission,
    TrueFalseSubItem, Visibility,
};
use crate::matrix::generate_static_sub_exams;
use crate::routes::exams::{
    bank_item_to_question, exam_to_public_meta, find_owned_exam, load_exam_by_code_cached,
    snapshot_q_to_started, start_exam_inner, unique_share_code, StartExamRequest,
};
use crate::scoring::{
    centi_to_points, is_short_answer_match, points_to_centi, recompute_submission_totals,
    round_and_clamp_centi, score_true_false_group,
};
use crate::state::AppState;
use axum::body::to_bytes;
use axum::extract::{Multipart, Path, Query, Request, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{Json, RequestExt};
use base64::{engine::general_purpose::STANDARD, Engine};
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;

// =========================================================================
// 1. EXAM PASSWORD GATE, TAKE ALIAS, AUTOSAVE, RESUME, ANTI-CHEAT, PRACTICE
// =========================================================================

#[derive(Deserialize)]
pub struct VerifyPasswordRequest {
    pub password: String,
}

pub async fn verify_exam_password_endpoint(
    State(state): State<AppState>,
    Path(share_code): Path<String>,
    Json(req): Json<VerifyPasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let code = share_code.trim().to_ascii_uppercase();
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;

    let Some(hash) = exam.access_password_hash.as_deref().filter(|s| !s.is_empty()) else {
        let tok = sign_exam_room_token(&exam.id, &state.config.jwt_secret)?;
        return Ok(Json(json!({ "ok": true, "room_token": tok })));
    };
    if !verify_exam_password(&req.password, hash) {
        return Err(AppError::forbidden(
            "INVALID_EXAM_PASSWORD",
            "Mật khẩu phòng thi không chính xác.",
        ));
    }
    let tok = sign_exam_room_token(&exam.id, &state.config.jwt_secret)?;
    Ok(Json(json!({ "ok": true, "room_token": tok })))
}

pub async fn get_exam_take(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<crate::routes::exams::PublicExamMeta>> {
    let db = state.db.get().await?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "$or": [{ "id": &id }, { "share_code": id.trim().to_ascii_uppercase() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if exam.visibility == Visibility::Private {
        let allowed = opt_auth
            .0
            .as_ref()
            .map(|u| can_manage_exam(&exam, u))
            .unwrap_or(false);
        if !allowed {
            return Err(AppError::forbidden(
                "EXAM_PRIVATE",
                "Đề thi này ở chế độ riêng tư.",
            ));
        }
    }
    Ok(Json(exam_to_public_meta(exam)))
}

pub async fn start_exam_by_id(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<StartExamRequest>,
) -> AppResult<Json<crate::routes::exams::StartExamResponse>> {
    let db = state.db.get().await?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "$or": [{ "id": &id }, { "share_code": id.trim().to_ascii_uppercase() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    start_exam_inner(&state, &db, exam, opt_auth, headers, req).await
}

#[derive(Deserialize)]
pub struct AutosaveRequest {
    #[serde(default)]
    pub answers: Vec<AnswerEntry>,
    #[serde(default)]
    pub question_timings: Vec<QuestionTiming>,
    #[serde(default)]
    pub tab_switch_count: Option<u32>,
}

pub async fn autosave_attempt(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(attempt_id): Path<String>,
    Json(req): Json<AutosaveRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<ExamAttempt>("exam_attempts");
    let attempt = col
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_owner(&attempt, opt_auth.0.as_ref())?;
    if attempt.submitted {
        return Err(AppError::conflict("Phiên làm bài đã được nộp."));
    }
    let now_ms = chrono::Utc::now().timestamp_millis();
    if now_ms > attempt.expires_at_ms + 15_000 {
        return Err(AppError::forbidden("ATTEMPT_EXPIRED", "Phiên làm bài đã hết giờ."));
    }
    let bson_answers = mongodb::bson::to_bson(&req.answers)
        .map_err(|_| AppError::internal("Không thể lưu bản nháp câu trả lời."))?;
    let bson_timings = mongodb::bson::to_bson(&req.question_timings)
        .map_err(|_| AppError::internal("Không thể lưu bản nháp thời gian."))?;
    let mut set_doc = doc! {
        "draft_answers": bson_answers,
        "draft_timings": bson_timings,
        "draft_updated_at_ms": now_ms,
    };
    if let Some(ts) = req.tab_switch_count {
        if ts > attempt.cheat_violation_count {
            set_doc.insert("cheat_violation_count", ts as i64);
        }
    }
    col.update_one(
        doc! { "attempt_id": attempt_id.trim(), "submitted": false },
        doc! { "$set": set_doc },
    )
    .await?;
    Ok(Json(json!({ "ok": true, "saved_at_ms": now_ms })))
}

fn ensure_attempt_owner(attempt: &ExamAttempt, user: Option<&crate::models::User>) -> AppResult<()> {
    if let Some(ref sid) = attempt.student_id {
        let allowed = user
            .map(|u| u.id == *sid || u.role == Role::Admin)
            .unwrap_or(false);
        if !allowed {
            return Err(AppError::forbidden(
                "ATTEMPT_FORBIDDEN",
                "Bạn không có quyền truy cập phiên làm bài của người khác.",
            ));
        }
    }
    Ok(())
}

pub async fn resume_attempt(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(attempt_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let attempt = db
        .collection::<ExamAttempt>("exam_attempts")
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_owner(&attempt, opt_auth.0.as_ref())?;
    if attempt.submitted {
        return Err(AppError::conflict("Phiên làm bài đã được nộp trước đó."));
    }
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &attempt.exam_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    let snap = db
        .collection::<AttemptSnapshot>("attempt_snapshots")
        .find_one(doc! { "attempt_id": &attempt.attempt_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy snapshot đề thi."))?;

    let started_questions: Vec<_> = snap.questions.iter().map(snapshot_q_to_started).collect();
    let mut section_order = snap.section_order.clone();
    if section_order.is_empty() {
        for q in &snap.questions {
            if !section_order.contains(&q.section) {
                section_order.push(q.section);
            }
        }
    }
    let total_score_centi = snap
        .total_score_centi
        .unwrap_or_else(|| snap.questions.iter().map(|q| q.points_centi).sum());
    let now_ms = chrono::Utc::now().timestamp_millis();
    Ok(Json(json!({
        "attempt_id": attempt.attempt_id,
        "exam_id": exam.id,
        "title": exam.title,
        "duration_minutes": exam.duration_minutes,
        "started_at_ms": attempt.started_at_ms,
        "expires_at_ms": attempt.expires_at_ms,
        "server_time_ms": now_ms,
        "exam_mode": snap.exam_mode,
        "review_policy": snap.review_policy,
        "sub_exam_code": snap.sub_exam_code,
        "section_order": section_order,
        "hide_group_titles": snap.hide_group_titles,
        "restart_numbering_per_part": snap.restart_numbering_per_part,
        "total_score_centi": total_score_centi,
        "anti_cheat_config": exam.anti_cheat_config,
        "questions": started_questions,
        "draft_answers": attempt.draft_answers,
        "draft_timings": attempt.draft_timings,
        "draft_updated_at_ms": attempt.draft_updated_at_ms,
        "cheat_violation_count": attempt.cheat_violation_count,
    })))
}

#[derive(Deserialize)]
pub struct CheatLogRequest {
    pub event_type: String, // visibility_hidden | window_blur | fullscreen_exit | copy_attempt | context_menu
    #[serde(default)]
    pub detail: String,
}

pub async fn log_cheat_event(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(attempt_id): Path<String>,
    Json(req): Json<CheatLogRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let att_col = db.collection::<ExamAttempt>("exam_attempts");
    let attempt = att_col
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_owner(&attempt, opt_auth.0.as_ref())?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &attempt.exam_id })
        .await?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    let entry = CheatLogEntry {
        id: Uuid::new_v4().to_string(),
        attempt_id: attempt.attempt_id.clone(),
        exam_id: attempt.exam_id.clone(),
        student_id: attempt.student_id.clone(),
        student_name: attempt.student_name.clone(),
        event_type: req.event_type.trim().chars().take(60).collect(),
        detail: req.detail.trim().chars().take(240).collect(),
        timestamp_ms: now_ms,
        timestamp_iso: now_iso(),
    };
    db.collection::<CheatLogEntry>("cheat_logs")
        .insert_one(entry)
        .await?;

    let next_count = attempt.cheat_violation_count + 1;
    att_col
        .update_one(
            doc! { "attempt_id": &attempt.attempt_id },
            doc! { "$set": { "cheat_violation_count": next_count as i64 } },
        )
        .await?;

    let should_auto_submit = exam
        .as_ref()
        .map(|e| {
            e.anti_cheat_config.enabled
                && e.anti_cheat_config.auto_submit_on_max
                && e.anti_cheat_config
                    .max_violations
                    .map(|m| m > 0 && next_count >= m)
                    .unwrap_or(false)
        })
        .unwrap_or(false);

    Ok(Json(json!({
        "ok": true,
        "violation_count": next_count,
        "should_auto_submit": should_auto_submit,
    })))
}

#[derive(Deserialize)]
pub struct CheckPracticeRequest {
    pub question_id: String,
    #[serde(default)]
    pub selected_index: Option<usize>,
    #[serde(default)]
    pub tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub short_answer: Option<String>,
}

pub async fn check_practice_question(
    State(state): State<AppState>,
    Path(attempt_id): Path<String>,
    Json(req): Json<CheckPracticeRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let snap = db
        .collection::<AttemptSnapshot>("attempt_snapshots")
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;

    // ZERO LEAKAGE: Strictly forbid per-question reveal outside PRACTICE mode!
    if snap.exam_mode != ExamMode::Practice {
        return Err(AppError::forbidden(
            "NOT_PRACTICE_MODE",
            "Không thể xem gợi ý hoặc đáp án trong chế độ Phòng thi.",
        ));
    }

    let q = snap
        .questions
        .iter()
        .find(|x| x.id == req.question_id)
        .ok_or_else(|| AppError::not_found("Không tìm thấy câu hỏi trong đề."))?;

    let (is_correct, awarded_centi, correct_info) = match q.question_type {
        QuestionType::McqSingle => {
            let ok = req.selected_index == Some(q.correct_index);
            (ok, if ok { q.points_centi } else { 0 }, json!({ "correct_index": q.correct_index }))
        }
        QuestionType::TrueFalseGroup => {
            let tf_in = req.tf_answers.unwrap_or_default();
            let mut cnt = 0usize;
            let mut cmap = HashMap::new();
            for it in &q.true_false_items {
                cmap.insert(it.id.clone(), it.is_true);
                if tf_in.get(&it.id).copied() == Some(it.is_true) {
                    cnt += 1;
                }
            }
            let pts = score_true_false_group(cnt, &q.scoring_rule, q.points_centi);
            (cnt == q.true_false_items.len(), pts, json!({ "tf_correct_map": cmap, "tf_correct_count": cnt }))
        }
        QuestionType::ShortAnswer => {
            let ok = is_short_answer_match(
                req.short_answer.as_deref().unwrap_or(""),
                &q.accepted_answers,
                q.numeric_tolerance,
            );
            (ok, if ok { q.points_centi } else { 0 }, json!({ "accepted_answers": q.accepted_answers }))
        }
        QuestionType::Essay => (false, 0, json!({ "sample_answer": q.sample_answer })),
    };

    Ok(Json(json!({
        "is_correct": is_correct,
        "awarded_points_centi": awarded_centi,
        "max_points_centi": q.points_centi,
        "hint": q.hint,
        "explanation": q.explanation,
        "correct": correct_info,
    })))
}

// =========================================================================
// 2. SUBMISSION REVIEW (REVIEW POLICY) & TEACHER MANUAL OVERRIDE
// =========================================================================

pub async fn get_submission_review(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(submission_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let sub = db
        .collection::<Submission>("submissions")
        .find_one(doc! { "id": submission_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &sub.exam_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;

    let is_owner_or_admin = opt_auth
        .0
        .as_ref()
        .map(|u| can_manage_exam(&exam, u))
        .unwrap_or(false);

    if is_owner_or_admin {
        return Ok(Json(json!({
            "review_access": "FULL",
            "submission": sub,
        })));
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let avail_to_ms = crate::access::parse_iso_ms(exam.available_to.as_deref());
    let access = evaluate_review_access(exam.review_policy, avail_to_ms, now_ms);

    match access {
        ReviewAccessLevel::Full => Ok(Json(json!({
            "review_access": "FULL",
            "review_policy": exam.review_policy,
            "submission": sub,
        }))),
        ReviewAccessLevel::ScoreOnly => Ok(Json(json!({
            "review_access": "SCORE_ONLY",
            "review_policy": exam.review_policy,
            "review_available_at": exam.available_to,
            "submission": {
                "id": sub.id,
                "exam_id": sub.exam_id,
                "exam_title": sub.exam_title,
                "student_name": sub.student_name,
                "class_name": sub.class_name,
                "score": sub.score,
                "total_score_centi": sub.effective_score_centi(),
                "max_score_centi": sub.max_score_centi.unwrap_or(1000),
                "correct_count": sub.correct_count,
                "total_questions": sub.total_questions,
                "time_spent_seconds": sub.time_spent_seconds,
                "duration_ms": sub.effective_duration_ms(),
                "status": sub.status,
                "graded_by": sub.graded_by,
                "section_scores": sub.section_scores,
                "submitted_at": sub.submitted_at,
            }
        }))),
        ReviewAccessLevel::Disabled => Err(AppError::forbidden(
            "REVIEW_DISABLED",
            "Giáo viên đã tắt chế độ xem lại bài làm cho đề thi này.",
        )),
    }
}

#[derive(Deserialize)]
pub struct OverrideEssayRequest {
    pub manual_override_score: f64,
    #[serde(default)]
    pub teacher_comment: String,
}

pub async fn override_essay_grade(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((submission_id, question_id)): Path<(String, String)>,
    Json(req): Json<OverrideEssayRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let subs_col = db.collection::<Submission>("submissions");
    let mut sub = subs_col
        .find_one(doc! { "id": submission_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;
    let exam = find_owned_exam(&db, &sub.exam_id, &auth).await?;

    let Some(idx) = sub.question_results.iter().position(|d| d.question_id == question_id) else {
        return Err(AppError::not_found("Không tìm thấy câu hỏi tự luận trong bài nộp."));
    };
    let max_centi = sub.question_results[idx].max_points_centi.max(0);
    let override_centi = round_and_clamp_centi(points_to_centi(req.manual_override_score), 1, max_centi);

    let prev_had_ai = sub.question_results[idx]
        .essay_grading
        .as_ref()
        .map(|g| matches!(g.graded_by, GradedBy::Ai | GradedBy::Hybrid))
        .unwrap_or(false);

    let mut grading = sub.question_results[idx]
        .essay_grading
        .clone()
        .unwrap_or(crate::models::EssayGradingResult {
            status: GradingStatus::Graded,
            graded_by: GradedBy::Teacher,
            awarded_score_centi: None,
            max_score_centi: max_centi,
            criteria_breakdown: Vec::new(),
            strengths: Vec::new(),
            mistakes: Vec::new(),
            improvement_suggestions: Vec::new(),
            manual_override_score_centi: None,
            teacher_comment: None,
            notice: None,
            graded_at: None,
        });
    grading.status = GradingStatus::Graded;
    grading.graded_by = if prev_had_ai { GradedBy::Hybrid } else { GradedBy::Teacher };
    grading.manual_override_score_centi = Some(override_centi);
    grading.teacher_comment = if req.teacher_comment.trim().is_empty() {
        None
    } else {
        Some(req.teacher_comment.trim().to_string())
    };
    grading.graded_at = Some(now_iso());

    sub.question_results[idx].awarded_points_centi = override_centi;
    sub.question_results[idx].is_correct = max_centi > 0 && override_centi == max_centi;
    sub.question_results[idx].essay_grading = Some(grading.clone());

    let (total_centi, max_total_centi, correct_count, section_scores, status, graded_by) =
        recompute_submission_totals(&sub.question_results);

    subs_col
        .update_one(
            doc! { "id": &sub.id },
            doc! {
                "$set": {
                    "question_results": mongodb::bson::to_bson(&sub.question_results).map_err(|_| AppError::internal("BSON err"))?,
                    "section_scores": mongodb::bson::to_bson(&section_scores).map_err(|_| AppError::internal("BSON err"))?,
                    "total_score_centi": total_centi,
                    "max_score_centi": max_total_centi,
                    "score": centi_to_points(total_centi),
                    "correct_count": correct_count as i64,
                    "status": mongodb::bson::to_bson(&status).map_err(|_| AppError::internal("BSON err"))?,
                    "graded_by": mongodb::bson::to_bson(&graded_by).map_err(|_| AppError::internal("BSON err"))?,
                }
            },
        )
        .await?;

    state.cache.invalidate_leaderboard(&exam.id).await;

    Ok(Json(json!({
        "ok": true,
        "total_score_centi": total_centi,
        "max_score_centi": max_total_centi,
        "score": centi_to_points(total_centi),
        "status": status,
        "graded_by": graded_by,
        "essay_grading": grading,
    })))
}

// =========================================================================
// 3. PUBLIC AZOTA LEADERBOARD (TIE-BREAKER + COMPETITION RANKING)
// =========================================================================

#[derive(Deserialize)]
pub struct LeaderboardQuery {
    #[serde(default)]
    pub class: Option<String>,
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub mode: Option<LeaderboardMode>,
}

pub async fn get_public_leaderboard(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(share_code): Path<String>,
    Query(query): Query<LeaderboardQuery>,
) -> AppResult<Json<AzotaLeaderboardResponse>> {
    let code = share_code.trim().to_ascii_uppercase();
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, &code).await?;

    let is_owner = opt_auth
        .0
        .as_ref()
        .map(|u| can_manage_exam(&exam, u))
        .unwrap_or(false);
    let mut lb_cfg = exam.effective_leaderboard_config();
    if !lb_cfg.enabled && !is_owner {
        return Err(AppError::forbidden(
            "LEADERBOARD_PRIVATE",
            "Bảng xếp hạng của đề thi này đang được đặt ở chế độ riêng tư.",
        ));
    }

    let subs = db
        .collection::<Submission>("submissions")
        .find(doc! { "exam_id": &exam.id })
        .sort(doc! { "total_score_centi": -1, "duration_ms": 1, "submitted_at_ms": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    if let Some(override_mode) = query.mode {
        let primary = crate::models::LeaderboardCriterion::from_legacy_mode(override_mode);
        let mut order = vec![primary];
        for c in lb_cfg.priority_order {
            if c != primary {
                order.push(c);
            }
        }
        lb_cfg.priority_order = order;
    }
    let viewer_id = opt_auth.0.as_ref().map(|u| u.id.as_str());
    Ok(Json(build_azota_leaderboard_v2(
        &subs,
        &lb_cfg,
        query.class.as_deref(),
        query.q.as_deref(),
        viewer_id,
    )))
}

// =========================================================================
// 4. MEDIA UPLOAD & SERVING (EXTRACTED DOCX IMAGES & ESSAY HANDWRITTEN PHOTOS)
// =========================================================================

pub async fn upload_media(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    mut mp: Multipart,
) -> AppResult<Json<serde_json::Value>> {
    while let Some(field) = mp
        .next_field()
        .await
        .map_err(|e| AppError::bad_request(format!("Lỗi upload multipart: {e}")))?
    {
        if field.name().unwrap_or("") != "file" {
            continue;
        }
        let file_name = field.file_name().unwrap_or("image.png").to_string();
        let data = field
            .bytes()
            .await
            .map_err(|e| AppError::bad_request(format!("Lỗi đọc file: {e}")))?;
        if data.len() > 5 * 1024 * 1024 {
            return Err(AppError::bad_request("Ảnh tải lên tối đa 5MB."));
        }
        let (ftype, mime) = detect_magic_type(&data, &file_name)?;
        if ftype != DetectedFileType::Image {
            return Err(AppError::validation(
                "IMAGE_ONLY",
                "Chỉ chấp nhận tệp ảnh PNG, JPEG, WEBP.",
            ));
        }
        let id = Uuid::new_v4().to_string();
        let media = ExamMedia {
            id: id.clone(),
            owner_id: opt_auth.0.as_ref().map(|u| u.id.clone()),
            mime_type: mime.clone(),
            file_name: file_name.chars().take(120).collect(),
            size_bytes: data.len(),
            data_base64: STANDARD.encode(&data),
            created_at: now_iso(),
        };
        let db = state.db.get().await?;
        db.collection::<ExamMedia>("exam_media")
            .insert_one(media)
            .await?;
        return Ok(Json(json!({
            "id": id,
            "mime_type": mime,
            "url": format!("/api/media/{id}"),
        })));
    }
    Err(AppError::bad_request("Không tìm thấy trường tệp `file` trong yêu cầu."))
}

pub async fn get_media(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let media = db
        .collection::<ExamMedia>("exam_media")
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tệp ảnh."))?;
    let bytes = STANDARD
        .decode(&media.data_base64)
        .map_err(|_| AppError::internal("Dữ liệu ảnh bị hỏng."))?;
    let safe_mime = match media.mime_type.as_str() {
        "image/png" | "image/jpeg" | "image/webp" | "image/gif" => media.mime_type,
        _ => "application/octet-stream".to_string(),
    };
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, safe_mime),
            (
                header::CACHE_CONTROL,
                "public, max-age=31536000, immutable".to_string(),
            ),
            (
                header::X_CONTENT_TYPE_OPTIONS,
                "nosniff".to_string(),
            ),
        ],
        bytes,
    )
        .into_response())
}

// =========================================================================
// 5. SMART DOCUMENT PARSER V2 (.DOCX XML + OMML + MEDIA + .DOC + AI CHUNKED)
// =========================================================================

pub async fn parse_exam_file_v2(
    State(state): State<AppState>,
    auth: AuthUser,
    req: Request,
) -> AppResult<Json<ImportPreviewResult>> {
    let content_type = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    let mut preview: ImportPreviewResult;
    let mut use_ai = false;
    let mut fallback_text = String::new();

    if content_type.starts_with("multipart/form-data") {
        let mut mp: Multipart = req
            .extract()
            .await
            .map_err(|e| AppError::bad_request(format!("Dữ liệu multipart không hợp lệ: {e}")))?;
        let mut file_bytes: Option<(String, Vec<u8>)> = None;

        while let Some(field) = mp
            .next_field()
            .await
            .map_err(|e| AppError::bad_request(format!("Lỗi đọc trường tệp: {e}")))?
        {
            match field.name().unwrap_or("") {
                "file" => {
                    let fname = field.file_name().unwrap_or("upload.docx").to_string();
                    let data = field
                        .bytes()
                        .await
                        .map_err(|e| AppError::bad_request(format!("Lỗi đọc nội dung tệp: {e}")))?;
                    if data.len() > MAX_UPLOAD_BYTES {
                        return Err(AppError::bad_request("Tệp tải lên vượt quá 10MB."));
                    }
                    file_bytes = Some((fname, data.to_vec()));
                }
                "use_ai" => {
                    let v = field.text().await.unwrap_or_default();
                    use_ai = matches!(v.trim().to_ascii_lowercase().as_str(), "true" | "1" | "yes");
                }
                "text" => {
                    fallback_text = field.text().await.unwrap_or_default();
                }
                _ => {}
            }
        }

        if let Some((fname, data)) = file_bytes {
            if is_legacy_doc(&data, &fname) {
                let converted = convert_doc_to_docx_if_available(&data)?;
                preview = parse_docx_smart(&converted, Some(auth.user.id.clone()))?;
            } else if data.starts_with(b"PK\x03\x04") {
                preview = parse_docx_smart(&data, Some(auth.user.id.clone()))?;
                // Also extract plain text fallback for AI chunked parser if confidence low
                if preview.confidence < 0.7 || use_ai {
                    if let Ok(doc) = extract_document(&fname, &data) {
                        fallback_text = doc.text;
                    }
                }
            } else if data.starts_with(b"%PDF-") {
                let extracted = extract_document(&fname, &data)?;
                fallback_text = extracted.text.clone();
                preview = parse_plain_text_smart(&extracted.text);
                preview.warnings.extend(extracted.warnings);
                use_ai = true; // Prefer AI chunked fallback for PDFs when key exists
            } else {
                let extracted = extract_document(&fname, &data)?;
                fallback_text = extracted.text.clone();
                preview = parse_plain_text_smart(&extracted.text);
            }
        } else if !fallback_text.trim().is_empty() {
            preview = parse_plain_text_smart(&fallback_text);
        } else {
            return Err(AppError::bad_request("Vui lòng chọn tệp đề thi hoặc dán văn bản."));
        }
    } else {
        #[derive(Deserialize)]
        struct JsonParseReq {
            text: String,
            #[serde(default)]
            use_ai: bool,
        }
        let body = to_bytes(req.into_body(), MAX_UPLOAD_BYTES)
            .await
            .map_err(|_| AppError::bad_request("Payload vượt quá 10MB."))?;
        let payload: JsonParseReq = serde_json::from_slice(&body)
            .map_err(|_| AppError::bad_request("JSON không hợp lệ."))?;
        fallback_text = payload.text;
        use_ai = payload.use_ai;
        preview = parse_plain_text_smart(&fallback_text);
    }

    // Persist any extracted images from DOCX into MongoDB `exam_media`
    if !preview.media_to_persist.is_empty() {
        if let Ok(db) = state.db.get().await {
            let media_col = db.collection::<ExamMedia>("exam_media");
            for m in std::mem::take(&mut preview.media_to_persist) {
                let _ = media_col.insert_one(m).await;
            }
        }
    }

    // Chunked AI Fallback Parser when rule-based confidence is low or PDF requested
    if (use_ai || preview.questions.is_empty() || preview.confidence < 0.7) && !fallback_text.trim().is_empty() {
        match parse_with_ai_chunked(&state.gemini, &fallback_text).await {
            Ok(mut ai_res) => {
                // Keep extracted media references so user doesn't lose images
                ai_res.extracted_media_count = preview.extracted_media_count;
                ai_res.media_assets = preview.media_assets;
                preview = ai_res;
            }
            Err(msg) => {
                preview.warnings.push(format!("AI Fallback bỏ qua: {msg}"));
            }
        }
    }

    Ok(Json(preview))
}

// =========================================================================
// 6. STRUCTURED QUESTION BANKS (OPEN TO TEACHERS & STUDENTS WITH OWNERSHIP)
// =========================================================================

#[derive(Deserialize)]
pub struct CreateBankRequest {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Deserialize)]
pub struct UpdateBankRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub visibility: Option<Visibility>,
    pub tags: Option<Vec<String>>,
}

pub async fn list_banks(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<Vec<QuestionBank>>> {
    let db = state.db.get().await?;
    let filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! { "$or": [{ "owner_id": &auth.user.id }, { "visibility": "PUBLIC_COMMUNITY" }] }
    };
    let banks = db
        .collection::<QuestionBank>("question_banks")
        .find(filter)
        .sort(doc! { "updated_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(banks))
}

pub async fn create_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateBankRequest>,
) -> AppResult<Json<QuestionBank>> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::bad_request("Tên ngân hàng câu hỏi không được để trống."));
    }
    let now = now_iso();
    let bank = QuestionBank {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        owner_name: auth.user.full_name.clone(),
        name,
        description: req.description.trim().to_string(),
        subject: req.subject.trim().to_string(),
        grade: req.grade.trim().to_string(),
        visibility: req.visibility,
        tags: req.tags,
        created_at: now.clone(),
        updated_at: now,
    };
    let db = state.db.get().await?;
    db.collection::<QuestionBank>("question_banks")
        .insert_one(&bank)
        .await?;
    Ok(Json(bank))
}

pub async fn get_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<QuestionBank>> {
    let db = state.db.get().await?;
    let bank = db
        .collection::<QuestionBank>("question_banks")
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_view_bank(&bank, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không có quyền xem ngân hàng này."));
    }
    Ok(Json(bank))
}

pub async fn update_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateBankRequest>,
) -> AppResult<Json<QuestionBank>> {
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBank>("question_banks");
    let bank = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_manage_bank(&bank, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn chỉ có thể chỉnh sửa ngân hàng do mình tạo."));
    }
    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(n) = req.name {
        if !n.trim().is_empty() {
            set_doc.insert("name", n.trim());
        }
    }
    if let Some(d) = req.description { set_doc.insert("description", d.trim()); }
    if let Some(s) = req.subject { set_doc.insert("subject", s.trim()); }
    if let Some(g) = req.grade { set_doc.insert("grade", g.trim()); }
    if let Some(v) = req.visibility {
        if let Ok(b) = mongodb::bson::to_bson(&v) { set_doc.insert("visibility", b); }
    }
    if let Some(t) = req.tags {
        if let Ok(b) = mongodb::bson::to_bson(&t) { set_doc.insert("tags", b); }
    }
    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc }).await?;
    let updated = col.find_one(doc! { "id": &id }).await?.ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

pub async fn delete_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBank>("question_banks");
    let bank = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_manage_bank(&bank, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn chỉ có thể xóa ngân hàng do mình tạo."));
    }
    col.delete_one(doc! { "id": &id }).await?;
    db.collection::<QuestionBankItem>("question_bank")
        .delete_many(doc! { "bank_id": &id })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct BankQuestionFilter {
    pub question_type: Option<String>,
    pub cognitive_level: Option<String>,
    pub chapter: Option<String>,
    pub q: Option<String>,
}

pub async fn list_bank_questions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(bank_id): Path<String>,
    Query(filter_q): Query<BankQuestionFilter>,
) -> AppResult<Json<Vec<QuestionBankItem>>> {
    let db = state.db.get().await?;
    let bank = db
        .collection::<QuestionBank>("question_banks")
        .find_one(doc! { "id": &bank_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_view_bank(&bank, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Không có quyền truy cập ngân hàng câu hỏi này."));
    }
    let mut filter = doc! { "bank_id": &bank_id };
    if let Some(qt) = filter_q.question_type.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("question_type", qt.trim());
    }
    if let Some(cg) = filter_q.cognitive_level.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("cognitive_level", cg.trim());
    }
    if let Some(ch) = filter_q.chapter.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("chapter", doc! { "$regex": regex::escape(ch.trim()), "$options": "i" });
    }
    if let Some(search) = filter_q.q.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("content", doc! { "$regex": regex::escape(search.trim()), "$options": "i" });
    }
    let items = db
        .collection::<QuestionBankItem>("question_bank")
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .limit(500)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(items))
}

#[derive(Deserialize)]
pub struct BulkImportQuestionsRequest {
    pub questions: Vec<Question>,
}

pub async fn import_questions_to_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(bank_id): Path<String>,
    Json(req): Json<BulkImportQuestionsRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let bank = db
        .collection::<QuestionBank>("question_banks")
        .find_one(doc! { "id": &bank_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_manage_bank(&bank, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu ngân hàng này."));
    }
    let col = db.collection::<QuestionBankItem>("question_bank");
    let now = now_iso();
    let mut inserted = 0usize;
    for q in req.questions.into_iter().take(200) {
        if q.content.trim().is_empty() {
            continue;
        }
        let item = QuestionBankItem {
            id: Uuid::new_v4().to_string(),
            bank_id: Some(bank_id.clone()),
            teacher_id: auth.user.id.clone(),
            subject: bank.subject.clone(),
            grade: bank.grade.clone(),
            chapter: q.chapter,
            tags: q.tags,
            visibility: bank.visibility,
            content: q.content.trim().to_string(),
            options: q.options,
            correct_index: q.correct_index,
            explanation: q.explanation,
            topic_tag: q.topic_tag,
            difficulty: q.difficulty,
            cognitive_level: q.cognitive_level,
            image_url: q.image_url,
            question_type: q.question_type,
            section: q.section,
            points_centi: q.points_centi,
            scoring_rule: q.scoring_rule,
            pinned_option_indices: q.pinned_option_indices,
            true_false_items: q.true_false_items,
            accepted_answers: q.accepted_answers,
            numeric_tolerance: q.numeric_tolerance,
            unit: q.unit,
            sample_answer: q.sample_answer,
            rubric_criteria: q.rubric_criteria,
            rounding_step_centi: q.rounding_step_centi,
            allow_essay_images: q.allow_essay_images,
            hint: q.hint,
            mermaid_diagram: q.mermaid_diagram,
            interactive_graph: q.interactive_graph,
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        col.insert_one(item).await?;
        inserted += 1;
    }
    Ok(Json(json!({ "ok": true, "inserted": inserted })))
}

// =========================================================================
// 7. EXAM MATRICES & STATIC / DYNAMIC SUB-EXAMS
// =========================================================================

#[derive(Deserialize)]
pub struct CreateMatrixRequest {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub bank_ids: Vec<String>,
    #[serde(default)]
    pub source_exam_id: Option<String>,
    #[serde(default)]
    pub rules: Vec<MatrixRule>,
    #[serde(default = "crate::models::default_true")]
    pub shuffle_questions: bool,
    #[serde(default = "crate::models::default_true")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub shuffle_true_false_items: bool,
}

pub async fn list_matrices(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<Vec<ExamMatrix>>> {
    let db = state.db.get().await?;
    let filter = if auth.user.role == Role::Admin { doc! {} } else { doc! { "owner_id": &auth.user.id } };
    let list = db
        .collection::<ExamMatrix>("exam_matrices")
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list))
}

pub async fn create_matrix(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateMatrixRequest>,
) -> AppResult<Json<ExamMatrix>> {
    if req.name.trim().is_empty() {
        return Err(AppError::bad_request("Tên ma trận đề không được để trống."));
    }
    let now = now_iso();
    let matrix = ExamMatrix {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        name: req.name.trim().to_string(),
        description: req.description.trim().to_string(),
        bank_ids: req.bank_ids,
        source_exam_id: req.source_exam_id.filter(|s| !s.trim().is_empty()),
        rules: req.rules,
        shuffle_questions: req.shuffle_questions,
        shuffle_options: req.shuffle_options,
        shuffle_true_false_items: req.shuffle_true_false_items,
        created_at: now.clone(),
        updated_at: now,
    };
    let db = state.db.get().await?;
    for bank_id in &matrix.bank_ids {
        let bank = db
            .collection::<QuestionBank>("question_banks")
            .find_one(doc! { "id": bank_id })
            .await?
            .ok_or_else(|| AppError::not_found(format!("Không tìm thấy ngân hàng {bank_id}.")))?;
        if !can_view_bank(&bank, &auth.user) {
            return Err(AppError::forbidden(
                "FORBIDDEN",
                "Bạn không có quyền sử dụng ngân hàng câu hỏi riêng tư của người khác.",
            ));
        }
    }
    db.collection::<ExamMatrix>("exam_matrices")
        .insert_one(&matrix)
        .await?;
    Ok(Json(matrix))
}

pub async fn delete_matrix(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<ExamMatrix>("exam_matrices");
    let m = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề."))?;
    if m.owner_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu ma trận đề này."));
    }
    col.delete_one(doc! { "id": &id }).await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct GenerateSubExamsRequest {
    #[serde(default = "default_4")]
    pub count: usize,
    #[serde(default = "default_101")]
    pub start_code: u32,
    #[serde(default)]
    pub parent_exam_id: Option<String>,
}
fn default_4() -> usize { 4 }
fn default_101() -> u32 { 101 }

pub async fn generate_sub_exams_endpoint(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(matrix_id): Path<String>,
    Json(req): Json<GenerateSubExamsRequest>,
) -> AppResult<Json<Vec<SubExam>>> {
    let db = state.db.get().await?;
    let matrix = db
        .collection::<ExamMatrix>("exam_matrices")
        .find_one(doc! { "id": &matrix_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề."))?;
    if matrix.owner_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu ma trận này."));
    }

    let mut pool: Vec<Question> = Vec::new();
    if let Some(ref src_exam_id) = matrix.source_exam_id.as_ref().or(req.parent_exam_id.as_ref()) {
        let ex = find_owned_exam(&db, src_exam_id, &auth).await?;
        pool.extend(ex.questions);
    }
    if !matrix.bank_ids.is_empty() {
        for bank_id in &matrix.bank_ids {
            let bank = db
                .collection::<QuestionBank>("question_banks")
                .find_one(doc! { "id": bank_id })
                .await?
                .ok_or_else(|| AppError::not_found(format!("Không tìm thấy ngân hàng {bank_id}.")))?;
            if !can_view_bank(&bank, &auth.user) {
                return Err(AppError::forbidden(
                    "FORBIDDEN",
                    "Bạn không có quyền truy cập ngân hàng câu hỏi trong ma trận này.",
                ));
            }
        }
        let items = db
            .collection::<QuestionBankItem>("question_bank")
            .find(doc! { "bank_id": { "$in": &matrix.bank_ids } })
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        pool.extend(items.into_iter().map(bank_item_to_question));
    }

    let parent_id = req
        .parent_exam_id
        .or_else(|| matrix.source_exam_id.clone())
        .unwrap_or_else(|| matrix.id.clone());

    let generated = generate_static_sub_exams(&parent_id, &matrix, &pool, req.count, req.start_code)?;
    let col = db.collection::<SubExam>("sub_exams");
    for se in &generated {
        col.insert_one(se).await?;
    }
    Ok(Json(generated))
}

pub async fn list_sub_exams(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(parent_exam_id): Path<String>,
) -> AppResult<Json<Vec<SubExam>>> {
    let db = state.db.get().await?;
    if let Some(exam) = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &parent_exam_id })
        .await?
    {
        if !can_manage_exam(&exam, &auth.user) {
            return Err(AppError::forbidden(
                "FORBIDDEN",
                "Bạn không có quyền xem mã đề con của đề thi này.",
            ));
        }
    } else if let Some(matrix) = db
        .collection::<ExamMatrix>("exam_matrices")
        .find_one(doc! { "id": &parent_exam_id })
        .await?
    {
        if matrix.owner_id != auth.user.id && auth.user.role != Role::Admin {
            return Err(AppError::forbidden(
                "FORBIDDEN",
                "Bạn không có quyền xem mã đề con của ma trận này.",
            ));
        }
    } else {
        return Err(AppError::not_found("Không tìm thấy đề thi hoặc ma trận nguồn."));
    }
    let list = db
        .collection::<SubExam>("sub_exams")
        .find(doc! { "parent_exam_id": &parent_exam_id })
        .sort(doc! { "sub_exam_code": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list))
}

// =========================================================================
// 8. MISTAKE NOTEBOOK & 1-CLICK REVIEW EXAM
// =========================================================================

#[derive(Deserialize)]
pub struct MistakeQuery {
    pub subject: Option<String>,
    pub mastered: Option<bool>,
}

pub async fn list_mistakes(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<MistakeQuery>,
) -> AppResult<Json<Vec<MistakeNotebookEntry>>> {
    let db = state.db.get().await?;
    let mut filter = doc! { "user_id": &auth.user.id };
    if let Some(sub) = q.subject.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("subject", sub.trim());
    }
    if let Some(m) = q.mastered {
        filter.insert("mastered", m);
    }
    let list = db
        .collection::<MistakeNotebookEntry>("mistake_notebook")
        .find(filter)
        .sort(doc! { "next_review_at_ms": 1, "wrong_count": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list))
}

pub async fn toggle_mistake_mastered(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<MistakeNotebookEntry>> {
    let db = state.db.get().await?;
    let col = db.collection::<MistakeNotebookEntry>("mistake_notebook");
    let entry = col
        .find_one(doc! { "id": &id, "user_id": &auth.user.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mục sổ tay câu sai."))?;
    let next_mastered = !entry.mastered;
    col.update_one(
        doc! { "id": &id, "user_id": &auth.user.id },
        doc! { "$set": { "mastered": next_mastered } },
    )
    .await?;
    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

#[derive(Deserialize)]
pub struct CreateMistakeReviewRequest {
    #[serde(default)]
    pub mistake_ids: Vec<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default = "default_20")]
    pub limit: usize,
}
fn default_20() -> usize { 20 }

pub async fn create_mistake_review_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateMistakeReviewRequest>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let mut filter = doc! { "user_id": &auth.user.id, "mastered": false };
    if !req.mistake_ids.is_empty() {
        filter.insert("id", doc! { "$in": &req.mistake_ids });
    } else if let Some(sub) = req.subject.as_deref().filter(|s| !s.trim().is_empty()) {
        filter.insert("subject", sub.trim());
    }
    let mistakes = db
        .collection::<MistakeNotebookEntry>("mistake_notebook")
        .find(filter)
        .sort(doc! { "next_review_at_ms": 1, "wrong_count": -1 })
        .limit(req.limit.clamp(1, 50) as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    if mistakes.is_empty() {
        return Err(AppError::bad_request(
            "Sổ tay câu sai hiện không có câu nào cần ôn lại.",
        ));
    }

    let questions: Vec<Question> = mistakes.into_iter().map(|m| m.question_snapshot).collect();
    let exam_col = db.collection::<Exam>("exams");
    let share_code = unique_share_code(&exam_col).await?;
    let now = now_iso();
    let title = format!("Ôn tập câu từng sai ({} câu)", questions.len());

    let exam = Exam {
        id: Uuid::new_v4().to_string(),
        title,
        description: "Đề luyện tập tự động tạo từ Sổ tay Câu Sai (chế độ Luyện tập có gợi ý & lời giải tức thì).".to_string(),
        subject: req.subject.unwrap_or_default(),
        grade: String::new(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        class_id: None,
        share_code,
        duration_minutes: (questions.len() as u32 * 2).clamp(10, 120),
        shuffle_questions: true,
        shuffle_options: true,
        require_login: true,
        show_result_immediately: true,
        ask_class_name: false,
        max_attempts: 0, // Unlimited for spaced repetition!
        is_published: true,
        questions,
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
        anti_cheat_config: crate::models::AntiCheatConfig {
            enabled: false,
            ..Default::default()
        },
        shuffle_true_false_items: false,
        scoring_rule: ScoringRule::default(),
        matrix_id: None,
        parent_exam_id: None,
        sub_exam_code: None,
        dynamic_matrix_enabled: false,
        created_at: now.clone(),
        updated_at: now,
    };

    exam_col.insert_one(&exam).await?;
    Ok(Json(exam))
}

// Keep unused imports suppressed cleanly for future use
#[allow(dead_code)]
fn _keep_types_used(
    _a: Option<CognitiveLevel>,
    _b: Option<ExamSection>,
    _c: Option<RubricCriterion>,
    _d: Option<TrueFalseSubItem>,
    _e: Option<ReviewPolicy>,
) {}
