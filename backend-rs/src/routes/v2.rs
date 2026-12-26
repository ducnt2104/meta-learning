use crate::access::{
    can_manage_bank, can_manage_exam, can_manage_matrix, can_view_bank_with_db, can_view_matrix,
    evaluate_review_access, is_duplicate_key_error, sign_exam_room_token, verify_exam_password,
    ReviewAccessLevel,
};
use crate::auth::{
    extract_guest_token, generate_share_code_8_12, generate_short_code, normalize_custom_code,
    verify_guest_session, AuthUser, OptionalAuthUser,
};
use crate::bounty::maybe_lazy_settle_exam_bounty;
use crate::docx_parser::{
    convert_doc_to_docx_if_available, finalize_preview_metrics, inspect_zip_kind, is_legacy_doc,
    parse_docx_smart, parse_image_with_vision, parse_json_exam_smart, parse_plain_text_smart,
    parse_with_ai_chunked, parse_xlsx_smart, parse_zip_bundle_smart, ImportPreviewResult,
    ParsedExamMetadata,
};
use crate::error::{AppError, AppResult};
use crate::extract::{extract_document, MAX_UPLOAD_BYTES};
use crate::gemini::{strip_json_fences, wrap_untrusted_input};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::leaderboard::{build_azota_leaderboard_v3, AzotaLeaderboardResponse};
use crate::matrix::{generate_static_sub_exams, sample_questions_by_matrix};
use crate::media::{
    decode_exam_media_data_url, load_media, save_media, validate_exam_image_bytes,
};
use crate::models::{
    compute_sm2_next, now_iso, AnswerEntry, AttemptSnapshot, CheatLogEntry, CognitiveLevel, Exam,
    ExamAttempt, ExamMatrix, ExamMode, ExamSection, GradedBy, GradingStatus, LeaderboardMode,
    MatrixRule, MistakeNotebookEntry, Question, QuestionBank, QuestionBankItem, QuestionTiming,
    QuestionType, ReviewPolicy, Role, RubricCriterion, ScoringRule, SharedMistakeDeck,
    SharedMistakeQuestion, SubExam, Submission, TrueFalseSubItem, Visibility,
};
use crate::pagination::{compute_total_pages, PageQuery, PageResponse};
use crate::routes::exams::{
    bank_item_to_question, build_remedial_practice_exam, exam_to_public_meta, find_owned_exam,
    load_exam_by_code_cached, sanitize_questions, serialize_rich_submission_detail,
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
use futures_util::TryStreamExt;
use mongodb::bson::{doc, Document};
use serde::{Deserialize, Serialize};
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
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, share_code.trim()).await?;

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
    let raw = id.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! {
            "$or": [
                { "id": raw },
                { "share_code": raw },
                { "share_code": raw.to_ascii_uppercase() },
                { "share_code_normalized": &norm },
                { "custom_slug": &norm },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if exam.deleted_at.is_some() {
        return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
    }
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
    let raw = id.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! {
            "$or": [
                { "id": raw },
                { "share_code": raw },
                { "share_code": raw.to_ascii_uppercase() },
                { "share_code_normalized": &norm },
                { "custom_slug": &norm },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if exam.deleted_at.is_some() {
        return Err(AppError::gone("EXAM_DELETED", "Đề thi này đã bị xóa."));
    }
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
    headers: axum::http::HeaderMap,
    Path(attempt_id): Path<String>,
    Json(req): Json<AutosaveRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<ExamAttempt>("exam_attempts");
    let attempt = col
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_access(
        &attempt,
        opt_auth.0.as_ref(),
        &headers,
        &state.config.guest_session_secret,
    )?;
    if attempt.submitted {
        return Err(AppError::conflict("Phiên làm bài đã được nộp."));
    }
    let now_ms = chrono::Utc::now().timestamp_millis();
    // Unlimited time (`expires_at_ms <= 0`): NEVER expire!
    if attempt.expires_at_ms > 0 && now_ms > attempt.expires_at_ms + 15_000 {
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

fn ensure_attempt_access(
    attempt: &ExamAttempt,
    user: Option<&crate::models::User>,
    headers: &axum::http::HeaderMap,
    guest_secret: &str,
) -> AppResult<()> {
    if let Some(u) = user {
        if u.role == Role::Admin || attempt.student_id.as_deref() == Some(u.id.as_str()) {
            return Ok(());
        }
    }
    if let Some(tok) = extract_guest_token(headers) {
        if let Ok(claims) = verify_guest_session(
            &tok,
            Some(&attempt.exam_id),
            chrono::Utc::now().timestamp(),
            guest_secret,
        ) {
            if attempt.guest_session_id.as_deref() == Some(claims.sid.as_str()) {
                return Ok(());
            }
        }
    }
    Err(AppError::forbidden(
        "ATTEMPT_FORBIDDEN",
        "Bạn không có quyền truy cập phiên làm bài này.",
    ))
}

pub async fn resume_attempt(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(attempt_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let attempt = db
        .collection::<ExamAttempt>("exam_attempts")
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_access(
        &attempt,
        opt_auth.0.as_ref(),
        &headers,
        &state.config.guest_session_secret,
    )?;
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
    let expires_at_opt = if exam.duration_minutes == 0 || attempt.expires_at_ms <= 0 {
        None
    } else {
        Some(attempt.expires_at_ms)
    };
    let now_ms = chrono::Utc::now().timestamp_millis();
    Ok(Json(json!({
        "attempt_id": attempt.attempt_id,
        "exam_id": exam.id,
        "title": exam.title,
        "duration_minutes": exam.duration_minutes,
        "started_at_ms": attempt.started_at_ms,
        "expires_at_ms": expires_at_opt,
        "server_time_ms": now_ms,
        "exam_mode": snap.exam_mode,
        "review_policy": snap.review_policy,
        "sub_exam_code": snap.sub_exam_code,
        "section_order": section_order,
        "hide_group_titles": snap.hide_group_titles,
        "restart_numbering_per_part": snap.restart_numbering_per_part,
        "total_score_centi": total_score_centi,
        "anti_cheat_config": exam.anti_cheat_config,
        "passages": snap.passages,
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
    headers: axum::http::HeaderMap,
    Path(attempt_id): Path<String>,
    Json(req): Json<CheatLogRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let att_col = db.collection::<ExamAttempt>("exam_attempts");
    let attempt = att_col
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_access(
        &attempt,
        opt_auth.0.as_ref(),
        &headers,
        &state.config.guest_session_secret,
    )?;
    let exam = db
        .collection::<Exam>("exams")
        .find_one(doc! { "id": &attempt.exam_id })
        .await?;

    let now_ms = chrono::Utc::now().timestamp_millis();
    let clean_event_type: String = req.event_type.trim().chars().take(60).collect();
    let clean_detail: String = req.detail.trim().chars().take(240).collect();
    let entry = CheatLogEntry {
        id: Uuid::new_v4().to_string(),
        attempt_id: attempt.attempt_id.clone(),
        exam_id: attempt.exam_id.clone(),
        student_id: attempt.student_id.clone(),
        student_name: attempt.student_name.clone(),
        event_type: clean_event_type.clone(),
        detail: clean_detail.clone(),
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

    // Broadcast into live ProctorHub so teachers watching in real time receive
    // offline-flushed or WS-dropped REST violations immediately!
    state.proctor_hub.record_rest_violation(
        &attempt.exam_id,
        &attempt.attempt_id,
        attempt.student_id.clone(),
        attempt.student_name.clone(),
        attempt.class_name.clone(),
        next_count,
        &clean_event_type,
        &clean_detail,
        now_ms,
    );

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
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(attempt_id): Path<String>,
    Json(req): Json<CheckPracticeRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let attempt = db
        .collection::<ExamAttempt>("exam_attempts")
        .find_one(doc! { "attempt_id": attempt_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phiên làm bài."))?;
    ensure_attempt_access(
        &attempt,
        opt_auth.0.as_ref(),
        &headers,
        &state.config.guest_session_secret,
    )?;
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
    headers: axum::http::HeaderMap,
    Path(submission_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let sub = db
        .collection::<Submission>("submissions")
        .find_one(doc! { "id": submission_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;

    // NEVER 404 if parent exam was deleted — gracefully fall back to AttemptSnapshot!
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

    let is_owner_or_admin = opt_auth
        .0
        .as_ref()
        .map(|u| {
            u.role == Role::Admin
                || exam_opt
                    .as_ref()
                    .map(|e| can_manage_exam(e, u))
                    .unwrap_or(false)
        })
        .unwrap_or(false);

    let is_student_owner = opt_auth
        .0
        .as_ref()
        .map(|u| sub.student_id.as_deref() == Some(u.id.as_str()))
        .unwrap_or(false);

    let is_guest_owner = if !is_owner_or_admin && !is_student_owner {
        extract_guest_token(&headers)
            .and_then(|tok| {
                verify_guest_session(
                    &tok,
                    Some(&sub.exam_id),
                    chrono::Utc::now().timestamp(),
                    &state.config.guest_session_secret,
                )
                .ok()
            })
            .map(|claims| sub.guest_session_id.as_deref() == Some(claims.sid.as_str()))
            .unwrap_or(false)
    } else {
        false
    };

    if !is_owner_or_admin && !is_student_owner && !is_guest_owner {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn chỉ có quyền xem lại bài làm của chính mình.",
        ));
    }

    // Batch-check which questions in this submission are already in the viewer's Mistake Notebook (1 query!)
    let mut in_mistake_qids: std::collections::HashSet<String> = std::collections::HashSet::new();
    let qids: Vec<String> = sub
        .question_results
        .iter()
        .map(|r| r.question_id.clone())
        .filter(|s| !s.is_empty())
        .collect();
    if let Some(ref viewer) = opt_auth.0 {
        if !qids.is_empty() {
            if let Ok(cur) = db
                .collection::<Document>("mistake_notebook")
                .find(doc! {
                    "user_id": &viewer.id,
                    "question_id": { "$in": &qids },
                })
                .projection(doc! { "question_id": 1, "_id": 0 })
                .await
            {
                if let Ok(docs) = cur.try_collect::<Vec<Document>>().await {
                    for d in docs {
                        if let Ok(qid) = d.get_str("question_id") {
                            in_mistake_qids.insert(qid.to_string());
                        }
                    }
                }
            }
        }
    }

    // Build lookup maps to hydrate legacy details that may lack embedded content/options/explanation
    let exam_q_map: HashMap<&str, &Question> = exam_opt
        .as_ref()
        .map(|e| e.questions.iter().map(|q| (q.id.as_str(), q)).collect())
        .unwrap_or_default();
    let snap_q_map: HashMap<&str, &crate::models::QuestionSnapshot> = snap_opt
        .as_ref()
        .map(|s| s.questions.iter().map(|q| (q.id.as_str(), q)).collect())
        .unwrap_or_default();

    let mut hydrated_details: Vec<crate::models::SubmissionDetail> =
        Vec::with_capacity(sub.question_results.len());
    let rich_details: Vec<serde_json::Value> = sub
        .question_results
        .iter()
        .enumerate()
        .map(|(idx, d)| {
            let mut hydrated = d.clone();
            if let Some(sq) = snap_q_map.get(d.question_id.as_str()) {
                if hydrated.content.trim().is_empty() {
                    hydrated.content = sq.content.clone();
                }
                if hydrated.options.is_empty() {
                    hydrated.options = sq.options.clone();
                }
                if hydrated.explanation.trim().is_empty() {
                    hydrated.explanation = sq.explanation.clone();
                }
                if hydrated.topic_tag.trim().is_empty() && !sq.topic_tag.trim().is_empty() {
                    hydrated.topic_tag = sq.topic_tag.clone();
                }
            } else if let Some(eq) = exam_q_map.get(d.question_id.as_str()) {
                if hydrated.content.trim().is_empty() {
                    hydrated.content = eq.content.clone();
                }
                if hydrated.options.is_empty() {
                    hydrated.options = eq.options.clone();
                }
                if hydrated.explanation.trim().is_empty() {
                    hydrated.explanation = eq.explanation.clone();
                }
                if hydrated.topic_tag.trim().is_empty() && !eq.topic_tag.trim().is_empty() {
                    hydrated.topic_tag = eq.topic_tag.clone();
                }
            }
            let (user_ans_str, correct_ans_str) =
                crate::routes::exam_studio::format_detail_answer_pair(&hydrated);
            let mut obj = serialize_rich_submission_detail(&hydrated);
            if let Some(map) = obj.as_object_mut() {
                map.insert("question_index".to_string(), json!(idx));
                map.insert("user_answer".to_string(), json!(user_ans_str));
                map.insert("correct_answer".to_string(), json!(correct_ans_str));
                map.insert(
                    "in_mistake_notebook".to_string(),
                    json!(in_mistake_qids.contains(&hydrated.question_id)),
                );
            }
            hydrated_details.push(hydrated);
            obj
        })
        .collect();

    let diagnostic_report = crate::analytics::compute_diagnostic_gap_report(
        &hydrated_details,
        &sub.question_timings,
        sub.duration_ms,
    );

    let exam_code = if !sub.share_code.trim().is_empty() {
        sub.share_code.clone()
    } else {
        exam_opt
            .as_ref()
            .map(|e| e.share_code.clone())
            .unwrap_or_default()
    };
    let max_score = sub
        .total_score_snapshot
        .or_else(|| sub.max_score_centi.map(centi_to_points))
        .unwrap_or(10.0);

    if is_owner_or_admin {
        let mut sub_val = serde_json::to_value(&sub).unwrap_or_else(|_| json!({}));
        if let Some(m) = sub_val.as_object_mut() {
            m.insert("details".to_string(), json!(rich_details));
            m.insert("question_results".to_string(), json!(rich_details));
        }
        return Ok(Json(json!({
            "review_access": "FULL",
            "answers_hidden": false,
            "submission_id": sub.id,
            "exam_id": sub.exam_id,
            "exam_title": sub.exam_title,
            "exam_code": exam_code,
            "score": sub.score,
            "max_score": max_score,
            "correct_count": sub.correct_count,
            "total_questions": sub.total_questions,
            "submitted_at": sub.submitted_at,
            "question_results": rich_details,
            "details": rich_details,
            "diagnostic_report": diagnostic_report,
            "submission": sub_val,
        })));
    }

    let now_ms = chrono::Utc::now().timestamp_millis();
    let (policy, avail_to_ms, avail_to_iso) = if let Some(ref exam) = exam_opt {
        (
            exam.review_policy,
            crate::access::parse_iso_ms(exam.available_to.as_deref()),
            exam.available_to.clone(),
        )
    } else if let Some(ref snap) = snap_opt {
        (snap.review_policy, snap.available_to_ms, None)
    } else {
        (ReviewPolicy::ImmediateFull, None, None)
    };
    let access = evaluate_review_access(policy, avail_to_ms, now_ms);

    match access {
        ReviewAccessLevel::Full => {
            let mut sub_val = serde_json::to_value(&sub).unwrap_or_else(|_| json!({}));
            if let Some(m) = sub_val.as_object_mut() {
                m.insert("details".to_string(), json!(rich_details));
                m.insert("question_results".to_string(), json!(rich_details));
            }
            Ok(Json(json!({
                "review_access": "FULL",
                "review_policy": policy,
                "answers_hidden": false,
                "submission_id": sub.id,
                "exam_id": sub.exam_id,
                "exam_title": sub.exam_title,
                "exam_code": exam_code,
                "score": sub.score,
                "max_score": max_score,
                "correct_count": sub.correct_count,
                "total_questions": sub.total_questions,
                "submitted_at": sub.submitted_at,
                "question_results": rich_details,
                "details": rich_details,
                "diagnostic_report": diagnostic_report,
                "submission": sub_val,
            })))
        }
        ReviewAccessLevel::ScoreOnly => Ok(Json(json!({
            "review_access": "SCORE_ONLY",
            "review_policy": policy,
            "review_available_at": avail_to_iso,
            "answers_hidden": true,
            "submission_id": sub.id,
            "exam_id": sub.exam_id,
            "exam_title": sub.exam_title,
            "exam_code": exam_code,
            "score": sub.score,
            "max_score": max_score,
            "correct_count": sub.correct_count,
            "total_questions": sub.total_questions,
            "submitted_at": sub.submitted_at,
            "question_results": [],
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

/// Pure RBAC guard for `POST /api/submissions/{id}/create-remedial-exam`:
/// strictly allows ONLY the submission's student owner.
pub fn ensure_submission_remedial_owner(
    sub: &Submission,
    user: &crate::models::User,
) -> AppResult<()> {
    if sub.student_id.as_deref() == Some(user.id.as_str()) {
        Ok(())
    } else {
        Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn chỉ có thể tạo đề luyện riêng từ chính bài làm của mình.",
        ))
    }
}

fn snapshot_question_to_question(sq: &crate::models::QuestionSnapshot) -> Question {
    Question {
        id: sq.id.clone(),
        content: sq.content.clone(),
        options: sq.options.clone(),
        correct_index: sq.correct_index,
        explanation: sq.explanation.clone(),
        topic_tag: sq.topic_tag.clone(),
        difficulty: sq.difficulty.clone(),
        image_url: sq.image_url.clone(),
        media_urls: sq.media_urls.clone(),
        passage_id: sq.passage_id.clone(),
        question_type: sq.question_type,
        section: sq.section,
        points_centi: Some(sq.points_centi),
        scoring_rule: Some(sq.scoring_rule.clone()),
        pinned_option_indices: sq.pinned_option_indices.clone(),
        true_false_items: sq.true_false_items.clone(),
        accepted_answers: sq.accepted_answers.clone(),
        numeric_tolerance: sq.numeric_tolerance,
        unit: sq.unit.clone(),
        sample_answer: sq.sample_answer.clone(),
        rubric_criteria: sq.rubric_criteria.clone(),
        rounding_step_centi: sq.rounding_step_centi,
        allow_essay_images: sq.allow_essay_images,
        cognitive_level: sq.cognitive_level,
        chapter: sq.chapter.clone(),
        tags: Vec::new(),
        hint: sq.hint.clone(),
        mermaid_diagram: sq.mermaid_diagram.clone(),
        interactive_graph: sq.interactive_graph.clone(),
        media_blocks: sq.media_blocks.clone(),
        explanation_media_blocks: sq.explanation_media_blocks.clone(),
    }
}

/// 1-click student remedial practice exam (`POST /api/submissions/{id}/create-remedial-exam`):
/// creates a `PRIVATE` practice exam containing the student's wrong questions (and their linked `passages`).
/// Submission student owner ONLY + respects `review_policy` so answers cannot leak while locked.
pub async fn create_remedial_exam_from_submission(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(submission_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let sub = db
        .collection::<Submission>("submissions")
        .find_one(doc! { "id": submission_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;

    ensure_submission_remedial_owner(&sub, &auth.user)?;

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

    // Enforce review policy unless viewer also manages the parent exam
    let can_bypass_policy = auth.user.role == Role::Admin
        || exam_opt
            .as_ref()
            .map(|e| can_manage_exam(e, &auth.user))
            .unwrap_or(false);
    if !can_bypass_policy {
        let now_ms = chrono::Utc::now().timestamp_millis();
        let (policy, avail_to_ms) = if let Some(ref exam) = exam_opt {
            (
                exam.review_policy,
                crate::access::parse_iso_ms(exam.available_to.as_deref()),
            )
        } else if let Some(ref snap) = snap_opt {
            (snap.review_policy, snap.available_to_ms)
        } else {
            (ReviewPolicy::ImmediateFull, None)
        };
        if evaluate_review_access(policy, avail_to_ms, now_ms) != ReviewAccessLevel::Full {
            return Err(AppError::forbidden(
                "REVIEW_LOCKED",
                "Đề thi chưa mở xem lại chi tiết nên chưa thể tạo đề luyện câu sai.",
            ));
        }
    }

    // Collect wrong question IDs in submission order (deduplicated)
    let mut wrong_ids: Vec<String> = Vec::new();
    for r in &sub.question_results {
        if !r.is_correct && !r.question_id.trim().is_empty() && !wrong_ids.contains(&r.question_id) {
            wrong_ids.push(r.question_id.clone());
        }
    }
    if wrong_ids.is_empty() {
        return Err(AppError::validation(
            "NO_WRONG_QUESTIONS",
            "Tuyệt vời! Bạn không có câu sai nào trong bài làm này để tạo đề luyện lại.",
        ));
    }

    let exam_q_map: HashMap<&str, &Question> = exam_opt
        .as_ref()
        .map(|e| e.questions.iter().map(|q| (q.id.as_str(), q)).collect())
        .unwrap_or_default();
    let snap_q_map: HashMap<&str, &crate::models::QuestionSnapshot> = snap_opt
        .as_ref()
        .map(|s| s.questions.iter().map(|q| (q.id.as_str(), q)).collect())
        .unwrap_or_default();

    let mut wrong_questions: Vec<Question> = Vec::with_capacity(wrong_ids.len());
    for qid in &wrong_ids {
        if let Some(sq) = snap_q_map.get(qid.as_str()) {
            wrong_questions.push(snapshot_question_to_question(sq));
        } else if let Some(eq) = exam_q_map.get(qid.as_str()) {
            wrong_questions.push((*eq).clone());
        }
    }
    if wrong_questions.is_empty() {
        return Err(AppError::validation(
            "NO_WRONG_QUESTIONS",
            "Không thể khôi phục dữ liệu câu hỏi sai cho bài làm này.",
        ));
    }

    let source_passages: &[crate::models::ReadingPassage] = snap_opt
        .as_ref()
        .filter(|s| !s.passages.is_empty())
        .map(|s| s.passages.as_slice())
        .or_else(|| exam_opt.as_ref().map(|e| e.passages.as_slice()))
        .unwrap_or(&[]);

    let exams_col = db.collection::<Exam>("exams");
    let code = unique_share_code(&exams_col).await?;
    let base_title = if sub.exam_title.trim().is_empty() {
        exam_opt
            .as_ref()
            .map(|e| e.title.clone())
            .unwrap_or_else(|| "Đề thi".to_string())
    } else {
        sub.exam_title.clone()
    };
    let title = format!("Luyện lại {} câu sai — {base_title}", wrong_questions.len());
    let description = format!(
        "Đề luyện tập cá nhân được tạo tự động từ {} câu trả lời sai trong bài làm \"{}\".",
        wrong_questions.len(),
        base_title
    );
    let subject = if !sub.subject.trim().is_empty() {
        sub.subject.clone()
    } else {
        exam_opt
            .as_ref()
            .map(|e| e.subject.clone())
            .unwrap_or_default()
    };
    let grade = exam_opt.as_ref().map(|e| e.grade.clone()).unwrap_or_default();
    let grade_level = exam_opt
        .as_ref()
        .map(|e| e.grade_level.clone())
        .unwrap_or_else(|| grade.clone());
    let org = exam_opt
        .as_ref()
        .map(|e| e.organization.clone())
        .unwrap_or_default();
    let school_year = exam_opt
        .as_ref()
        .map(|e| e.school_year.clone())
        .unwrap_or_default();

    let remedial = build_remedial_practice_exam(
        &auth.user,
        title.clone(),
        description,
        subject,
        grade,
        grade_level,
        org,
        school_year,
        code.clone(),
        wrong_questions,
        source_passages,
        Some(sub.exam_id.clone()),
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
        "take_url": format!("/exam/{code}"),
    })))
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

    state.cache.invalidate_exam(&exam.share_code, &exam.id).await;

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
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default)]
    pub limit: Option<usize>,
}

pub async fn get_public_leaderboard(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(share_code): Path<String>,
    Query(query): Query<LeaderboardQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let exam = load_exam_by_code_cached(&state, &db, share_code.trim()).await?;

    // Lazy settlement trigger if closeAt already passed
    let _ = maybe_lazy_settle_exam_bounty(&state, &db, &exam).await;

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

    // Moka-cached projected submissions (explicitly invalidated on every submit/override/settle!)
    let (subs_arc, cache_status) =
        if let Some(cached) = state.cache.exam_submissions_lb.get(&exam.id).await {
            state.cache.record_hit();
            (cached, "HIT")
        } else {
            state.cache.record_miss();
            let subs = db
                .collection::<Submission>("submissions")
                .find(doc! { "exam_id": &exam.id })
                .projection(doc! {
                    "answers": 0,
                    "question_results": 0,
                    "question_timings": 0,
                    "cheat_logs": 0,
                })
                .sort(doc! { "total_score_centi": -1, "duration_ms": 1, "submitted_at_ms": 1 })
                .await?
                .try_collect::<Vec<_>>()
                .await?;
            let arc = std::sync::Arc::new(subs);
            state
                .cache
                .exam_submissions_lb
                .insert(exam.id.clone(), arc.clone())
                .await;
            (arc, "MISS")
        };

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
    let viewer_guest_sid = extract_guest_token(&headers)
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

    let resp: AzotaLeaderboardResponse = build_azota_leaderboard_v3(
        &subs_arc,
        &lb_cfg,
        query.class.as_deref(),
        query.q.as_deref(),
        viewer_id,
        viewer_guest_sid.as_deref(),
        query.cursor.as_deref(),
        query.limit,
    );

    let policy = if viewer_id.is_some() || viewer_guest_sid.is_some() {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_FAST
    };
    Ok(json_response_with_etag(&headers, &resp, policy, Some(cache_status)))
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
        let claimed_mime = field
            .content_type()
            .unwrap_or("application/octet-stream")
            .to_string();
        let data = field
            .bytes()
            .await
            .map_err(|e| AppError::bad_request(format!("Lỗi đọc file: {e}")))?;
        let db = state.db.get().await?;
        let saved = save_media(
            &db,
            &state.config,
            opt_auth.0.as_ref().map(|u| u.id.clone()),
            &file_name,
            &claimed_mime,
            &data,
        )
        .await?;
        return Ok(Json(json!({
            "id": saved.id,
            "mime_type": saved.mime_type,
            "url": saved.url,
            "size_bytes": saved.size_bytes,
            "storage_backend": saved.storage_backend,
        })));
    }
    Err(AppError::bad_request("Không tìm thấy trường tệp `file` trong yêu cầu."))
}

#[derive(Deserialize)]
struct ExamMediaDataUrlRequest {
    #[serde(alias = "dataUrl")]
    data_url: String,
    #[serde(default, alias = "file_name")]
    filename: Option<String>,
}

/// Hardened authenticated exam figure upload (`POST /api/exams/media/upload`).
/// Accepts EITHER `multipart/form-data` (`file`) OR JSON `{ data_url, filename? }`.
/// Strictly whitelists `image/webp | image/png | image/jpeg` up to 5 MB decoded.
pub async fn upload_exam_media(
    State(state): State<AppState>,
    auth: AuthUser,
    req: Request,
) -> AppResult<Json<serde_json::Value>> {
    let content_type = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    let (file_name, canonical_mime, bytes) = if content_type.starts_with("multipart/form-data") {
        let mut mp: Multipart = req
            .extract()
            .await
            .map_err(|_| AppError::bad_request("Dữ liệu multipart tải ảnh không hợp lệ."))?;
        let mut found: Option<(String, &'static str, Vec<u8>)> = None;
        while let Some(field) = mp
            .next_field()
            .await
            .map_err(|_| AppError::bad_request("Lỗi đọc trường tệp ảnh."))?
        {
            if field.name().unwrap_or("") != "file" {
                continue;
            }
            let fname = field.file_name().unwrap_or("figure.webp").to_string();
            let claimed_mime = field
                .content_type()
                .unwrap_or("application/octet-stream")
                .to_string();
            let data = field
                .bytes()
                .await
                .map_err(|_| AppError::bad_request("Lỗi đọc nội dung tệp ảnh."))?;
            let (mime, ext) = validate_exam_image_bytes(&claimed_mime, &data)?;
            let safe_name = if fname.trim().is_empty() {
                format!("figure.{ext}")
            } else {
                fname
            };
            found = Some((safe_name, mime, data.to_vec()));
            break;
        }
        found.ok_or_else(|| {
            AppError::bad_request("Không tìm thấy trường tệp `file` trong yêu cầu tải ảnh.")
        })?
    } else {
        // Max ~7.5MB raw JSON body for a 5MB base64 data_url
        let body = to_bytes(req.into_body(), 8 * 1024 * 1024)
            .await
            .map_err(|_| AppError::validation("MEDIA_TOO_LARGE", "Ảnh vượt quá dung lượng tối đa 5MB."))?;
        let payload: ExamMediaDataUrlRequest = serde_json::from_slice(&body)
            .map_err(|_| AppError::bad_request("JSON không hợp lệ (cần { data_url, filename? })."))?;
        let (mime, ext, decoded) = decode_exam_media_data_url(&payload.data_url)?;
        let fname = payload
            .filename
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("figure.{ext}"));
        (fname, mime, decoded)
    };

    let db = state.db.get().await?;
    let saved = save_media(
        &db,
        &state.config,
        Some(auth.user.id.clone()),
        &file_name,
        canonical_mime,
        &bytes,
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "id": saved.id,
        "url": saved.url,
        "mime": saved.mime_type,
        "mime_type": saved.mime_type,
        "size_bytes": saved.size_bytes,
        "storage_backend": saved.storage_backend,
    })))
}

pub async fn get_media(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let loaded = load_media(&db, &state.config, &id).await?;
    let safe_mime = match loaded.mime_type.as_str() {
        "image/png" | "image/jpeg" | "image/webp" | "image/gif" => loaded.mime_type,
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
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
        ],
        loaded.bytes,
    )
        .into_response())
}

// =========================================================================
// 5. ALL-IN-ONE SMART IMPORTER V2 (.DOCX/.XLSX/.PDF/.TXT/.MD/.JSON/IMG/.ZIP) + AI ENRICH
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
    let mut auto_enrich = false;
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
                "auto_enrich" => {
                    let v = field.text().await.unwrap_or_default();
                    auto_enrich = matches!(v.trim().to_ascii_lowercase().as_str(), "true" | "1" | "yes");
                }
                "text" => {
                    fallback_text = field.text().await.unwrap_or_default();
                }
                _ => {}
            }
        }

        if let Some((fname, data)) = file_bytes {
            let lower = fname.to_ascii_lowercase();
            if is_legacy_doc(&data, &fname) {
                let converted = convert_doc_to_docx_if_available(&data)?;
                preview = parse_docx_smart(&converted, Some(auth.user.id.clone()))?;
            } else if data.starts_with(b"PK\x03\x04") {
                match inspect_zip_kind(&data) {
                    "xlsx" => {
                        preview = parse_xlsx_smart(&data)?;
                    }
                    "docx" => {
                        preview = parse_docx_smart(&data, Some(auth.user.id.clone()))?;
                        if preview.confidence < 0.7 || use_ai {
                            if let Ok(doc) = extract_document(&fname, &data) {
                                fallback_text = doc.text;
                            }
                        }
                    }
                    _ => {
                        preview = parse_zip_bundle_smart(&data, Some(auth.user.id.clone()))?;
                    }
                }
            } else if data.starts_with(b"%PDF-") {
                let extracted = extract_document(&fname, &data)?;
                fallback_text = extracted.text.clone();
                preview = parse_plain_text_smart(&extracted.text);
                preview.warnings.extend(extracted.warnings);
                use_ai = true;
            } else if let Some(img_mime) = detect_image_mime(&data) {
                preview = parse_image_with_vision(&state.gemini, img_mime, &data).await?;
            } else if lower.ends_with(".json") {
                let text = String::from_utf8(data)
                    .map_err(|_| AppError::bad_request("Tệp JSON không phải UTF-8 hợp lệ."))?;
                preview = parse_json_exam_smart(&text)?;
            } else {
                let raw_utf8 = String::from_utf8(data.clone()).ok();
                if let Some(txt) = raw_utf8 {
                    let trimmed = txt.trim_start_matches('\u{FEFF}').trim();
                    if trimmed.starts_with('{') || trimmed.starts_with('[') {
                        preview = parse_json_exam_smart(trimmed)?;
                    } else {
                        fallback_text = trimmed.to_string();
                        preview = parse_plain_text_smart(trimmed);
                    }
                } else {
                    let extracted = extract_document(&fname, &data)?;
                    fallback_text = extracted.text.clone();
                    preview = parse_plain_text_smart(&extracted.text);
                }
            }
        } else if !fallback_text.trim().is_empty() {
            let trimmed = fallback_text.trim();
            if trimmed.starts_with('{') && trimmed.contains("\"questions\"") {
                preview = parse_json_exam_smart(trimmed)?;
            } else {
                preview = parse_plain_text_smart(trimmed);
            }
        } else {
            return Err(AppError::bad_request("Vui lòng chọn tệp đề thi hoặc dán văn bản."));
        }
    } else {
        #[derive(Deserialize)]
        struct JsonParseReq {
            text: String,
            #[serde(default)]
            use_ai: bool,
            #[serde(default)]
            auto_enrich: bool,
        }
        let body = to_bytes(req.into_body(), MAX_UPLOAD_BYTES)
            .await
            .map_err(|_| AppError::bad_request("Payload vượt quá 10MB."))?;
        let payload: JsonParseReq = serde_json::from_slice(&body)
            .map_err(|_| AppError::bad_request("JSON không hợp lệ."))?;
        fallback_text = payload.text;
        use_ai = payload.use_ai;
        auto_enrich = payload.auto_enrich;
        let trimmed = fallback_text.trim();
        if trimmed.starts_with('{') && trimmed.contains("\"questions\"") {
            preview = parse_json_exam_smart(trimmed)?;
        } else {
            preview = parse_plain_text_smart(trimmed);
        }
    }

    // Persist any extracted images (from DOCX `word/media/*` or `.zip` bundle) via `crate::media::save_media`
    // and remap placeholder `/api/media/{tmp}` URLs to the real saved `/api/media/{saved_id}` URLs!
    if !preview.media_raw_bytes.is_empty() {
        if let Ok(db) = state.db.get().await {
            let mut url_remap: HashMap<String, String> = HashMap::new();
            let raw_list = std::mem::take(&mut preview.media_raw_bytes);
            let mut saved_assets = Vec::with_capacity(raw_list.len());
            for (placeholder_url, fname, mime, bytes) in raw_list {
                match save_media(
                    &db,
                    &state.config,
                    Some(auth.user.id.clone()),
                    &fname,
                    &mime,
                    &bytes,
                )
                .await
                {
                    Ok(saved) => {
                        url_remap.insert(placeholder_url, saved.url.clone());
                        saved_assets.push(crate::docx_parser::ExtractedMediaRef {
                            id: saved.id,
                            file_name: fname,
                            mime_type: saved.mime_type,
                            url: saved.url,
                        });
                    }
                    Err(e) => {
                        preview
                            .warnings
                            .push(format!("Không thể lưu ảnh '{fname}': {e}"));
                    }
                }
            }
            if !url_remap.is_empty() {
                for q in &mut preview.questions {
                    if let Some(ref cur) = q.image_url {
                        if let Some(real_url) = url_remap.get(cur) {
                            q.image_url = Some(real_url.clone());
                        }
                    }
                    for u in &mut q.media_urls {
                        if let Some(real_url) = url_remap.get(u) {
                            *u = real_url.clone();
                        }
                    }
                }
                for p in &mut preview.passages {
                    for u in &mut p.media_urls {
                        if let Some(real_url) = url_remap.get(u) {
                            *u = real_url.clone();
                        }
                    }
                }
                preview.media_assets = saved_assets;
                preview.extracted_media_count = preview.media_assets.len();
            }
        }
        preview.media_to_persist.clear();
    }

    // Chunked AI Fallback Parser when rule-based confidence is low or PDF requested
    if (use_ai || preview.questions.is_empty() || preview.confidence < 0.7) && !fallback_text.trim().is_empty() {
        match parse_with_ai_chunked(&state.gemini, &fallback_text).await {
            Ok(mut ai_res) => {
                ai_res.metadata = preview.metadata.clone();
                ai_res.passages = preview.passages;
                ai_res.extracted_media_count = preview.extracted_media_count;
                ai_res.media_assets = preview.media_assets;
                finalize_preview_metrics(&mut ai_res);
                preview = ai_res;
            }
            Err(msg) => {
                preview.warnings.push(format!("AI Fallback bỏ qua: {msg}"));
            }
        }
    }

    if auto_enrich && !preview.questions.is_empty() {
        if let Ok((meta, qs, _)) =
            run_ai_enrich(&state, preview.metadata.clone(), preview.questions.clone()).await
        {
            preview.metadata = meta;
            preview.questions = qs;
        }
    }

    finalize_preview_metrics(&mut preview);
    Ok(Json(preview))
}

fn detect_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && &bytes[..8] == b"\x89PNG\r\n\x1a\n" {
        Some("image/png")
    } else if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

#[derive(Deserialize)]
pub struct AiEnrichExamRequest {
    #[serde(default)]
    pub metadata: ParsedExamMetadata,
    #[serde(default)]
    pub questions: Vec<Question>,
}

/// Uses Gemini to fill ONLY missing `description`, `custom_slug`, `hint`, `explanation`, `topic_tag`
/// without EVER modifying the teacher's original question wording, options, or answer keys (`POST /api/exams/ai-enrich`).
pub async fn ai_enrich_exam(
    State(state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<AiEnrichExamRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if req.questions.is_empty() {
        return Err(AppError::bad_request(
            "Vui lòng cung cấp danh sách câu hỏi để AI bổ sung thông tin còn thiếu.",
        ));
    }
    let (metadata, questions, enriched_fields) =
        run_ai_enrich(&state, req.metadata, req.questions).await?;
    Ok(Json(json!({
        "metadata": metadata,
        "questions": questions,
        "enriched_fields": enriched_fields,
    })))
}

async fn run_ai_enrich(
    state: &AppState,
    mut metadata: ParsedExamMetadata,
    mut questions: Vec<Question>,
) -> AppResult<(ParsedExamMetadata, Vec<Question>, Vec<String>)> {
    let mut enriched_fields = Vec::new();
    let need_desc = metadata.description.as_deref().map(str::trim).unwrap_or("").is_empty();
    let need_slug = metadata.custom_slug.as_deref().map(str::trim).unwrap_or("").is_empty();
    let need_any_q = questions.iter().any(|q| {
        q.hint.trim().is_empty()
            || q.explanation.trim().is_empty()
            || q.topic_tag.trim().is_empty()
    });

    if !need_desc && !need_slug && !need_any_q {
        return Ok((metadata, questions, enriched_fields));
    }

    if state.gemini.summary().await.healthy > 0 {
        let compact_qs: Vec<serde_json::Value> = questions
            .iter()
            .enumerate()
            .take(40)
            .map(|(idx, q)| {
                json!({
                    "index": idx,
                    "type": q.question_type,
                    "content": q.content,
                    "options": q.options,
                    "correct_index": q.correct_index,
                    "true_false_items": q.true_false_items,
                    "accepted_answers": q.accepted_answers,
                    "need_hint": q.hint.trim().is_empty(),
                    "need_explanation": q.explanation.trim().is_empty(),
                    "need_topic": q.topic_tag.trim().is_empty(),
                })
            })
            .collect();

        let sys_prompt = "Bạn là trợ lý biên tập đề thi học thuật của MetaLearn AI. \
            QUY TẮC BẮT BUỘC: Chỉ sinh các trường CÒN THIẾU (description, custom_slug, hint, explanation, topic_tag). \
            TUYỆT ĐỐI KHÔNG thay đổi đề bài hay đáp án đúng của giáo viên. \
            Trả về DUY NHẤT JSON hợp lệ: {\"description\":\"...\",\"custom_slug\":\"...\",\"questions\":[{\"index\":0,\"hint\":\"...\",\"explanation\":\"...\",\"topic_tag\":\"...\"}]}";

        let user_prompt = format!(
            "Tiêu đề: {}\nMôn: {}\nKhối: {}\nCần description: {need_desc}\nCần custom_slug: {need_slug}\nDanh sách câu hỏi:\n{}",
            metadata.title.as_deref().unwrap_or(""),
            metadata.subject.as_deref().unwrap_or(""),
            metadata.grade_level.as_deref().unwrap_or(""),
            wrap_untrusted_input(&serde_json::to_string(&compact_qs).unwrap_or_default())
        );

        if let Ok(raw) = state
            .gemini
            .generate(sys_prompt, &user_prompt, None, true)
            .await
        {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&strip_json_fences(&raw)) {
                if need_desc {
                    if let Some(d) = val.get("description").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
                        metadata.description = Some(d.to_string());
                        enriched_fields.push("description".to_string());
                    }
                }
                if need_slug {
                    if let Some(s) = val.get("custom_slug").and_then(|v| v.as_str()) {
                        if let Ok(norm) = normalize_custom_code(s) {
                            metadata.custom_slug = Some(norm);
                            enriched_fields.push("custom_slug".to_string());
                        }
                    }
                }
                if let Some(arr) = val.get("questions").and_then(|v| v.as_array()) {
                    let mut filled_hint = false;
                    let mut filled_expl = false;
                    let mut filled_topic = false;
                    for item in arr {
                        let Some(idx) = item.get("index").and_then(|v| v.as_u64()).map(|i| i as usize) else {
                            continue;
                        };
                        let Some(q) = questions.get_mut(idx) else {
                            continue;
                        };
                        if q.hint.trim().is_empty() {
                            if let Some(h) = item.get("hint").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
                                q.hint = h.to_string();
                                filled_hint = true;
                            }
                        }
                        if q.explanation.trim().is_empty() {
                            if let Some(e) = item.get("explanation").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
                                q.explanation = e.to_string();
                                filled_expl = true;
                            }
                        }
                        if q.topic_tag.trim().is_empty() {
                            if let Some(t) = item.get("topic_tag").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
                                q.topic_tag = t.to_string();
                                filled_topic = true;
                            }
                        }
                    }
                    if filled_hint { enriched_fields.push("hints".to_string()); }
                    if filled_expl { enriched_fields.push("explanations".to_string()); }
                    if filled_topic { enriched_fields.push("topics".to_string()); }
                }
            }
        }
    }

    // Deterministic non-destructive fallback for still-empty description / custom_slug
    if metadata.description.as_deref().map(str::trim).unwrap_or("").is_empty() {
        let subj = metadata.subject.as_deref().unwrap_or("tổng hợp");
        metadata.description = Some(format!(
            "Đề kiểm tra môn {subj} gồm {} câu hỏi theo cấu trúc chuẩn đề thi THPT trên MetaLearn AI.",
            questions.len()
        ));
        if !enriched_fields.contains(&"description".to_string()) {
            enriched_fields.push("description".to_string());
        }
    }
    if metadata.custom_slug.as_deref().map(str::trim).unwrap_or("").is_empty() {
        let base = metadata.title.as_deref().unwrap_or("de-thi-a50");
        if let Ok(norm) = normalize_custom_code(base) {
            metadata.custom_slug = Some(norm);
            if !enriched_fields.contains(&"custom_slug".to_string()) {
                enriched_fields.push("custom_slug".to_string());
            }
        }
    }

    Ok((metadata, questions, enriched_fields))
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
    pub grade_level: String,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub share_slug: Option<String>,
    #[serde(default = "crate::models::default_true")]
    pub allow_clone: bool,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Deserialize)]
pub struct UpdateBankRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub grade_level: Option<String>,
    pub visibility: Option<Visibility>,
    pub share_slug: Option<String>,
    pub allow_clone: Option<bool>,
    pub tags: Option<Vec<String>>,
}

pub async fn list_banks(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(pq): Query<PageQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! { "$or": [{ "owner_id": &auth.user.id }, { "visibility": "PUBLIC_COMMUNITY" }] }
    };
    let col = db.collection::<QuestionBank>("question_banks");
    if pq.is_explicit() {
        let (page, limit, skip) = pq.resolve(24, 100);
        let total = col.count_documents(filter.clone()).await?;
        let banks = col
            .find(filter)
            .sort(doc! { "updated_at": -1 })
            .skip(skip)
            .limit(limit as i64)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        return Ok(Json(PageResponse::new(banks, page, limit, total)).into_response());
    }
    let banks = col
        .find(filter)
        .sort(doc! { "updated_at": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(banks).into_response())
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
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBank>("question_banks");
    let (share_slug, share_slug_normalized) = resolve_optional_bank_slug(
        &col,
        req.share_slug.as_deref(),
        req.visibility,
        &name,
        None,
    )
    .await?;

    let grade_val = req.grade.trim().to_string();
    let grade_level_val = if !req.grade_level.trim().is_empty() {
        req.grade_level.trim().to_string()
    } else {
        grade_val.clone()
    };
    let now = now_iso();
    let bank = QuestionBank {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        owner_name: auth.user.full_name.clone(),
        name,
        description: req.description.trim().to_string(),
        subject: req.subject.trim().to_string(),
        grade: grade_val,
        grade_level: grade_level_val,
        visibility: req.visibility,
        share_slug,
        share_slug_normalized,
        allow_clone: req.allow_clone,
        author_display: auth.user.full_name.clone(),
        clone_count: 0,
        cloned_from_id: None,
        tags: req.tags,
        created_at: now.clone(),
        updated_at: now,
    };
    col.insert_one(&bank).await.map_err(|e| {
        if is_duplicate_key_error(&e) {
            AppError::conflict("Đường dẫn (slug) ngân hàng câu hỏi này đã tồn tại.")
        } else {
            AppError::from(e)
        }
    })?;
    state.cache.invalidate_public_banks().await;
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
    if !can_view_bank_with_db(&db, &bank, &auth.user).await {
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
    let next_name = req
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&bank.name)
        .to_string();
    if let Some(n) = req.name {
        if !n.trim().is_empty() {
            set_doc.insert("name", n.trim());
        }
    }
    if let Some(d) = req.description { set_doc.insert("description", d.trim()); }
    if let Some(s) = req.subject { set_doc.insert("subject", s.trim()); }
    if let Some(g) = req.grade {
        set_doc.insert("grade", g.trim());
        if req.grade_level.is_none() {
            set_doc.insert("grade_level", g.trim());
        }
    }
    if let Some(gl) = req.grade_level { set_doc.insert("grade_level", gl.trim()); }
    if let Some(ac) = req.allow_clone { set_doc.insert("allow_clone", ac); }

    let next_vis = req.visibility.unwrap_or(bank.visibility);
    if let Some(v) = req.visibility {
        if let Ok(b) = mongodb::bson::to_bson(&v) { set_doc.insert("visibility", b); }
    }
    if let Some(ref raw_slug) = req.share_slug {
        let trimmed = raw_slug.trim();
        if trimmed.is_empty() {
            set_doc.insert("share_slug", mongodb::bson::Bson::Null);
            set_doc.insert("share_slug_normalized", mongodb::bson::Bson::Null);
        } else {
            let norm = normalize_custom_code(trimmed)
                .map_err(|msg| AppError::validation("INVALID_SLUG", msg))?;
            ensure_bank_slug_available(&col, &norm, Some(&bank.id)).await?;
            set_doc.insert("share_slug", &norm);
            set_doc.insert("share_slug_normalized", &norm);
        }
    } else if matches!(next_vis, Visibility::PublicCommunity | Visibility::LinkOnly)
        && bank.share_slug_normalized.is_none()
    {
        let (auto_slug, auto_norm) =
            resolve_optional_bank_slug(&col, None, next_vis, &next_name, Some(&bank.id)).await?;
        if let (Some(s), Some(n)) = (auto_slug, auto_norm) {
            set_doc.insert("share_slug", s);
            set_doc.insert("share_slug_normalized", n);
        }
    }
    if let Some(t) = req.tags {
        if let Ok(b) = mongodb::bson::to_bson(&t) { set_doc.insert("tags", b); }
    }
    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc })
        .await
        .map_err(|e| {
            if is_duplicate_key_error(&e) {
                AppError::conflict("Đường dẫn (slug) ngân hàng câu hỏi này đã tồn tại.")
            } else {
                AppError::from(e)
            }
        })?;

    // Cascade visibility update to all `question_bank` items in this bank!
    if let Some(v) = req.visibility {
        if let Ok(b) = mongodb::bson::to_bson(&v) {
            let _ = db
                .collection::<QuestionBankItem>("question_bank")
                .update_many(
                    doc! { "bank_id": &id },
                    doc! { "$set": { "visibility": b, "updated_at": now_iso() } },
                )
                .await;
        }
    }

    state.cache.invalidate_public_banks().await;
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
    state.cache.invalidate_public_banks().await;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct BankQuestionFilter {
    pub question_type: Option<String>,
    pub cognitive_level: Option<String>,
    pub chapter: Option<String>,
    pub q: Option<String>,
    pub page: Option<u64>,
    pub limit: Option<u64>,
}

pub async fn list_bank_questions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(bank_id): Path<String>,
    Query(filter_q): Query<BankQuestionFilter>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let bank = db
        .collection::<QuestionBank>("question_banks")
        .find_one(doc! { "id": &bank_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_view_bank_with_db(&db, &bank, &auth.user).await {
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
    let col = db.collection::<QuestionBankItem>("question_bank");
    if filter_q.page.is_some() || filter_q.limit.is_some() {
        let page = filter_q.page.unwrap_or(1).max(1);
        let limit = filter_q.limit.unwrap_or(50).clamp(1, 200);
        let skip = page.saturating_sub(1).saturating_mul(limit);
        let total = col.count_documents(filter.clone()).await?;
        let items = col
            .find(filter)
            .sort(doc! { "created_at": -1, "id": -1 })
            .skip(skip)
            .limit(limit as i64)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        return Ok(Json(PageResponse::new(items, page, limit, total)).into_response());
    }
    let items = col
        .find(filter)
        .sort(doc! { "created_at": -1, "id": -1 })
        .limit(500)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(items).into_response())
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
            media_urls: q.media_urls,
            passage_id: q.passage_id,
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
            media_blocks: q.media_blocks,
            explanation_media_blocks: q.explanation_media_blocks,
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        col.insert_one(item).await?;
        inserted += 1;
    }
    state.cache.invalidate_public_banks().await;
    Ok(Json(json!({ "ok": true, "inserted": inserted })))
}

// --- PUBLIC QUESTION BANKS DIRECTORY, VIEW, CLONE & SLUG CHECK ---

#[derive(Deserialize)]
pub struct PublicCatalogQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default = "default_page_1")]
    pub page: u64,
    #[serde(default = "default_limit_20")]
    pub limit: u64,
}
fn default_page_1() -> u64 { 1 }
fn default_limit_20() -> u64 { 20 }

#[derive(Deserialize)]
pub struct CheckSlugQuery {
    pub slug: String,
    #[serde(default)]
    pub exclude_id: Option<String>,
}

async fn is_bank_slug_available(
    col: &mongodb::Collection<QuestionBank>,
    norm: &str,
    exclude_id: Option<&str>,
) -> AppResult<bool> {
    let mut filter = doc! {
        "$or": [
            { "share_slug_normalized": norm },
            { "share_slug": norm },
        ]
    };
    if let Some(eid) = exclude_id.map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("id", doc! { "$ne": eid });
    }
    Ok(col.find_one(filter).await?.is_none())
}

async fn ensure_bank_slug_available(
    col: &mongodb::Collection<QuestionBank>,
    norm: &str,
    exclude_id: Option<&str>,
) -> AppResult<()> {
    if !is_bank_slug_available(col, norm, exclude_id).await? {
        return Err(AppError::conflict(format!(
            "Đường dẫn ngân hàng '{norm}' đã được sử dụng. Vui lòng chọn slug khác."
        )));
    }
    Ok(())
}

async fn resolve_optional_bank_slug(
    col: &mongodb::Collection<QuestionBank>,
    requested: Option<&str>,
    visibility: Visibility,
    name: &str,
    exclude_id: Option<&str>,
) -> AppResult<(Option<String>, Option<String>)> {
    if let Some(raw) = requested.map(str::trim).filter(|s| !s.is_empty()) {
        let norm = normalize_custom_code(raw)
            .map_err(|msg| AppError::validation("INVALID_SLUG", msg))?;
        ensure_bank_slug_available(col, &norm, exclude_id).await?;
        return Ok((Some(norm.clone()), Some(norm)));
    }
    if matches!(visibility, Visibility::PublicCommunity | Visibility::LinkOnly) {
        let base = normalize_custom_code(name)
            .unwrap_or_else(|_| format!("bank-{}", generate_share_code_8_12(8).to_ascii_lowercase()));
        if is_bank_slug_available(col, &base, exclude_id).await? {
            return Ok((Some(base.clone()), Some(base)));
        }
        let suffixed = format!("{base}-{}", generate_short_code(4).to_ascii_lowercase());
        return Ok((Some(suffixed.clone()), Some(suffixed)));
    }
    Ok((None, None))
}

pub async fn check_bank_slug(
    State(state): State<AppState>,
    Query(q): Query<CheckSlugQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let norm = match normalize_custom_code(&q.slug) {
        Ok(n) => n,
        Err(msg) => {
            return Ok(Json(json!({
                "available": false,
                "normalized": "",
                "error": msg,
                "suggestions": [
                    format!("ngan-hang-{}", generate_short_code(5).to_ascii_lowercase()),
                    format!("bank-{}", generate_short_code(6).to_ascii_lowercase()),
                    generate_share_code_8_12(10).to_ascii_lowercase(),
                ]
            })));
        }
    };
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBank>("question_banks");
    let available = is_bank_slug_available(&col, &norm, q.exclude_id.as_deref()).await?;
    let mut suggestions = Vec::new();
    if !available {
        for s in ["2026", &generate_short_code(4).to_ascii_lowercase(), &generate_short_code(5).to_ascii_lowercase()] {
            suggestions.push(format!("{norm}-{s}"));
        }
    }
    Ok(Json(json!({
        "available": available,
        "normalized": norm,
        "suggestions": suggestions,
    })))
}

pub async fn list_public_banks(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Query(q): Query<PublicCatalogQuery>,
) -> AppResult<Response> {
    let page = q.page.max(1);
    let limit = q.limit.clamp(1, 50);
    let cache_key = format!(
        "pb|{}|{}|{}|{page}|{limit}",
        q.q.as_deref().unwrap_or(""),
        q.subject.as_deref().unwrap_or(""),
        q.grade.as_deref().unwrap_or("")
    );
    if let Some(cached) = state.cache.public_banks.get(&cache_key).await {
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
    let mut filter = doc! { "visibility": "PUBLIC_COMMUNITY" };
    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }
    if let Some(gr) = q.grade.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(gr), "$options": "i" };
        filter.insert("$or", vec![doc! { "grade": re.clone() }, doc! { "grade_level": re }]);
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(search), "$options": "i" };
        filter.insert(
            "$and",
            vec![doc! {
                "$or": [
                    { "name": re.clone() },
                    { "description": re.clone() },
                    { "subject": re.clone() },
                    { "share_slug": re }
                ]
            }],
        );
    }

    let col = db.collection::<QuestionBank>("question_banks");
    let total = col.count_documents(filter.clone()).await?;
    let skip = (page - 1) * limit;
    let banks = col
        .find(filter)
        .sort(doc! { "clone_count": -1, "updated_at": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    // Single `$group` aggregation eliminates per-bank N+1 `count_documents` queries
    let mut qcounts: HashMap<String, u64> = HashMap::with_capacity(banks.len());
    if !banks.is_empty() {
        let bank_ids: Vec<String> = banks.iter().map(|b| b.id.clone()).collect();
        let pipeline = vec![
            doc! { "$match": { "bank_id": { "$in": &bank_ids } } },
            doc! { "$group": { "_id": "$bank_id", "count": { "$sum": 1_i64 } } },
        ];
        if let Ok(cur) = db
            .collection::<Document>("question_bank")
            .aggregate(pipeline)
            .await
        {
            if let Ok(rows) = cur.try_collect::<Vec<Document>>().await {
                for row in rows {
                    if let Ok(bid) = row.get_str("_id") {
                        let cnt = row
                            .get_i64("count")
                            .map(|c| c.max(0) as u64)
                            .or_else(|_| row.get_i32("count").map(|c| c.max(0) as u64))
                            .unwrap_or(0);
                        qcounts.insert(bid.to_string(), cnt);
                    }
                }
            }
        }
    }

    let mut items = Vec::with_capacity(banks.len());
    for b in banks {
        let qcount = qcounts.get(&b.id).copied().unwrap_or(0);
        let mut val = serde_json::to_value(&b).unwrap_or_else(|_| json!({}));
        if let Some(m) = val.as_object_mut() {
            m.insert("question_count".to_string(), json!(qcount));
        }
        items.push(val);
    }

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;
    let payload = json!({
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    });
    state.cache.public_banks.insert(cache_key, payload.clone()).await;
    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PUBLIC_DISCOVERY,
        Some("MISS"),
    ))
}

async fn find_bank_by_slug_or_id(db: &mongodb::Database, slug: &str) -> AppResult<QuestionBank> {
    let raw = slug.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    db.collection::<QuestionBank>("question_banks")
        .find_one(doc! {
            "$or": [
                { "share_slug_normalized": &norm },
                { "share_slug": raw },
                { "share_slug": &norm },
                { "id": raw },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi công khai này."))
}

pub async fn get_public_bank_by_slug(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(slug): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let bank = find_bank_by_slug_or_id(&db, &slug).await?;
    let can_view = matches!(bank.visibility, Visibility::PublicCommunity | Visibility::LinkOnly)
        || match opt_auth.0.as_ref() {
            Some(u) => can_view_bank_with_db(&db, &bank, u).await,
            None => false,
        };
    if !can_view {
        return Err(AppError::forbidden(
            "BANK_PRIVATE",
            "Ngân hàng câu hỏi này đang ở chế độ riêng tư.",
        ));
    }
    let questions = db
        .collection::<QuestionBankItem>("question_bank")
        .find(doc! { "bank_id": &bank.id })
        .sort(doc! { "created_at": -1 })
        .limit(500)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    Ok(Json(json!({
        "bank": bank,
        "questions": questions,
    })))
}

pub async fn clone_public_bank_by_slug(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(slug): Path<String>,
) -> AppResult<Json<QuestionBank>> {
    let db = state.db.get().await?;
    let src = find_bank_by_slug_or_id(&db, &slug).await?;
    let allowed = can_view_bank_with_db(&db, &src, &auth.user).await;
    if !allowed {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Không thể nhân bản ngân hàng câu hỏi riêng tư này.",
        ));
    }
    if !src.allow_clone && !can_manage_bank(&src, &auth.user) {
        return Err(AppError::forbidden(
            "CLONE_DISABLED",
            "Tác giả đã tắt tính năng nhân bản cho ngân hàng câu hỏi này.",
        ));
    }

    let now = now_iso();
    let new_bank_id = Uuid::new_v4().to_string();
    let forked = QuestionBank {
        id: new_bank_id.clone(),
        owner_id: auth.user.id.clone(),
        owner_name: auth.user.full_name.clone(),
        name: format!("{} (Bản sao)", src.name),
        description: src.description.clone(),
        subject: src.subject.clone(),
        grade: src.grade.clone(),
        grade_level: if src.grade_level.is_empty() { src.grade.clone() } else { src.grade_level.clone() },
        visibility: Visibility::Private,
        share_slug: None,
        share_slug_normalized: None,
        allow_clone: true,
        author_display: auth.user.full_name.clone(),
        clone_count: 0,
        cloned_from_id: Some(src.id.clone()),
        tags: src.tags.clone(),
        created_at: now.clone(),
        updated_at: now.clone(),
    };
    let banks_col = db.collection::<QuestionBank>("question_banks");
    banks_col.insert_one(&forked).await?;
    let _ = banks_col
        .update_one(doc! { "id": &src.id }, doc! { "$inc": { "clone_count": 1 } })
        .await;

    let items = db
        .collection::<QuestionBankItem>("question_bank")
        .find(doc! { "bank_id": &src.id })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    if !items.is_empty() {
        let cloned_items: Vec<QuestionBankItem> = items
            .into_iter()
            .map(|mut it| {
                it.id = Uuid::new_v4().to_string();
                it.bank_id = Some(new_bank_id.clone());
                it.teacher_id = auth.user.id.clone();
                it.visibility = Visibility::Private;
                it.created_at = now.clone();
                it.updated_at = now.clone();
                it
            })
            .collect();
        let _ = db
            .collection::<QuestionBankItem>("question_bank")
            .insert_many(cloned_items)
            .await;
    }
    state.cache.invalidate_public_banks().await;
    Ok(Json(forked))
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
    pub subject: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub share_slug: Option<String>,
    #[serde(default = "crate::models::default_true")]
    pub allow_clone: bool,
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

#[derive(Deserialize)]
pub struct UpdateMatrixRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub subject: Option<String>,
    pub grade_level: Option<String>,
    pub visibility: Option<Visibility>,
    pub share_slug: Option<String>,
    pub allow_clone: Option<bool>,
    pub bank_ids: Option<Vec<String>>,
    pub source_exam_id: Option<String>,
    pub rules: Option<Vec<MatrixRule>>,
    pub shuffle_questions: Option<bool>,
    pub shuffle_options: Option<bool>,
    pub shuffle_true_false_items: Option<bool>,
}

async fn is_matrix_slug_available(
    col: &mongodb::Collection<ExamMatrix>,
    norm: &str,
    exclude_id: Option<&str>,
) -> AppResult<bool> {
    let mut filter = doc! {
        "$or": [
            { "share_slug_normalized": norm },
            { "share_slug": norm },
        ]
    };
    if let Some(eid) = exclude_id.map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("id", doc! { "$ne": eid });
    }
    Ok(col.find_one(filter).await?.is_none())
}

async fn resolve_optional_matrix_slug(
    col: &mongodb::Collection<ExamMatrix>,
    requested: Option<&str>,
    visibility: Visibility,
    name: &str,
    exclude_id: Option<&str>,
) -> AppResult<(Option<String>, Option<String>)> {
    if let Some(raw) = requested.map(str::trim).filter(|s| !s.is_empty()) {
        let norm = normalize_custom_code(raw)
            .map_err(|msg| AppError::validation("INVALID_SLUG", msg))?;
        if !is_matrix_slug_available(col, &norm, exclude_id).await? {
            return Err(AppError::conflict(format!(
                "Đường dẫn ma trận '{norm}' đã được sử dụng. Vui lòng chọn slug khác."
            )));
        }
        return Ok((Some(norm.clone()), Some(norm)));
    }
    if matches!(visibility, Visibility::PublicCommunity | Visibility::LinkOnly) {
        let base = normalize_custom_code(name)
            .unwrap_or_else(|_| format!("matrix-{}", generate_share_code_8_12(8).to_ascii_lowercase()));
        if is_matrix_slug_available(col, &base, exclude_id).await? {
            return Ok((Some(base.clone()), Some(base)));
        }
        let suffixed = format!("{base}-{}", generate_short_code(4).to_ascii_lowercase());
        return Ok((Some(suffixed.clone()), Some(suffixed)));
    }
    Ok((None, None))
}

pub async fn list_matrices(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(pq): Query<PageQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! { "$or": [{ "owner_id": &auth.user.id }, { "visibility": "PUBLIC_COMMUNITY" }] }
    };
    let col = db.collection::<ExamMatrix>("exam_matrices");
    if pq.is_explicit() {
        let (page, limit, skip) = pq.resolve(24, 100);
        let total = col.count_documents(filter.clone()).await?;
        let list = col
            .find(filter)
            .sort(doc! { "created_at": -1 })
            .skip(skip)
            .limit(limit as i64)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        return Ok(Json(PageResponse::new(list, page, limit, total)).into_response());
    }
    let list = col
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list).into_response())
}

pub async fn get_matrix_by_id(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<ExamMatrix>> {
    let db = state.db.get().await?;
    let matrix = db
        .collection::<ExamMatrix>("exam_matrices")
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề."))?;
    if !can_view_matrix(&matrix, &auth.user) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền xem ma trận đề này.",
        ));
    }
    Ok(Json(matrix))
}

pub async fn create_matrix(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateMatrixRequest>,
) -> AppResult<Json<ExamMatrix>> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::bad_request("Tên ma trận đề không được để trống."));
    }
    let db = state.db.get().await?;
    let col = db.collection::<ExamMatrix>("exam_matrices");
    for bank_id in &req.bank_ids {
        let bank = db
            .collection::<QuestionBank>("question_banks")
            .find_one(doc! { "id": bank_id })
            .await?
            .ok_or_else(|| AppError::not_found(format!("Không tìm thấy ngân hàng {bank_id}.")))?;
        if !can_view_bank_with_db(&db, &bank, &auth.user).await {
            return Err(AppError::forbidden(
                "FORBIDDEN",
                "Bạn không có quyền sử dụng ngân hàng câu hỏi riêng tư của người khác.",
            ));
        }
    }
    let (share_slug, share_slug_normalized) = resolve_optional_matrix_slug(
        &col,
        req.share_slug.as_deref(),
        req.visibility,
        &name,
        None,
    )
    .await?;

    let now = now_iso();
    let matrix = ExamMatrix {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        name,
        description: req.description.trim().to_string(),
        subject: req.subject.trim().to_string(),
        grade_level: req.grade_level.trim().to_string(),
        visibility: req.visibility,
        share_slug,
        share_slug_normalized,
        allow_clone: req.allow_clone,
        author_display: auth.user.full_name.clone(),
        clone_count: 0,
        cloned_from_id: None,
        bank_ids: req.bank_ids,
        source_exam_id: req.source_exam_id.filter(|s| !s.trim().is_empty()),
        rules: req.rules,
        shuffle_questions: req.shuffle_questions,
        shuffle_options: req.shuffle_options,
        shuffle_true_false_items: req.shuffle_true_false_items,
        created_at: now.clone(),
        updated_at: now,
    };
    col.insert_one(&matrix).await.map_err(|e| {
        if is_duplicate_key_error(&e) {
            AppError::conflict("Đường dẫn (slug) ma trận đề này đã tồn tại.")
        } else {
            AppError::from(e)
        }
    })?;
    state.cache.invalidate_public_matrices().await;
    Ok(Json(matrix))
}

pub async fn update_matrix(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateMatrixRequest>,
) -> AppResult<Json<ExamMatrix>> {
    let db = state.db.get().await?;
    let col = db.collection::<ExamMatrix>("exam_matrices");
    let matrix = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề."))?;
    if !can_manage_matrix(&matrix, &auth.user) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền chỉnh sửa ma trận đề này.",
        ));
    }

    let mut set_doc = doc! { "updated_at": now_iso() };
    let next_name = req
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&matrix.name)
        .to_string();
    if let Some(n) = req.name {
        if !n.trim().is_empty() {
            set_doc.insert("name", n.trim());
        }
    }
    if let Some(d) = req.description { set_doc.insert("description", d.trim()); }
    if let Some(s) = req.subject { set_doc.insert("subject", s.trim()); }
    if let Some(g) = req.grade_level { set_doc.insert("grade_level", g.trim()); }
    if let Some(ac) = req.allow_clone { set_doc.insert("allow_clone", ac); }
    if let Some(sq) = req.shuffle_questions { set_doc.insert("shuffle_questions", sq); }
    if let Some(so) = req.shuffle_options { set_doc.insert("shuffle_options", so); }
    if let Some(stf) = req.shuffle_true_false_items { set_doc.insert("shuffle_true_false_items", stf); }
    if let Some(src_ex) = req.source_exam_id {
        if src_ex.trim().is_empty() {
            set_doc.insert("source_exam_id", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("source_exam_id", src_ex.trim());
        }
    }
    if let Some(bids) = req.bank_ids {
        for bank_id in &bids {
            let bank = db
                .collection::<QuestionBank>("question_banks")
                .find_one(doc! { "id": bank_id })
                .await?
                .ok_or_else(|| AppError::not_found(format!("Không tìm thấy ngân hàng {bank_id}.")))?;
            if !can_view_bank_with_db(&db, &bank, &auth.user).await {
                return Err(AppError::forbidden(
                    "FORBIDDEN",
                    "Bạn không có quyền sử dụng ngân hàng riêng tư của người khác.",
                ));
            }
        }
        set_doc.insert("bank_ids", bids);
    }
    if let Some(rules) = req.rules {
        if let Ok(b) = mongodb::bson::to_bson(&rules) {
            set_doc.insert("rules", b);
        }
    }

    let next_vis = req.visibility.unwrap_or(matrix.visibility);
    if let Some(v) = req.visibility {
        if let Ok(b) = mongodb::bson::to_bson(&v) {
            set_doc.insert("visibility", b);
        }
    }
    if let Some(ref raw_slug) = req.share_slug {
        let trimmed = raw_slug.trim();
        if trimmed.is_empty() {
            set_doc.insert("share_slug", mongodb::bson::Bson::Null);
            set_doc.insert("share_slug_normalized", mongodb::bson::Bson::Null);
        } else {
            let norm = normalize_custom_code(trimmed)
                .map_err(|msg| AppError::validation("INVALID_SLUG", msg))?;
            if !is_matrix_slug_available(&col, &norm, Some(&matrix.id)).await? {
                return Err(AppError::conflict(format!(
                    "Đường dẫn ma trận '{norm}' đã được sử dụng."
                )));
            }
            set_doc.insert("share_slug", &norm);
            set_doc.insert("share_slug_normalized", &norm);
        }
    } else if matches!(next_vis, Visibility::PublicCommunity | Visibility::LinkOnly)
        && matrix.share_slug_normalized.is_none()
    {
        let (auto_s, auto_n) =
            resolve_optional_matrix_slug(&col, None, next_vis, &next_name, Some(&matrix.id)).await?;
        if let (Some(s), Some(n)) = (auto_s, auto_n) {
            set_doc.insert("share_slug", s);
            set_doc.insert("share_slug_normalized", n);
        }
    }

    col.update_one(doc! { "id": id.trim() }, doc! { "$set": set_doc })
        .await
        .map_err(|e| {
            if is_duplicate_key_error(&e) {
                AppError::conflict("Đường dẫn (slug) ma trận đề này đã tồn tại.")
            } else {
                AppError::from(e)
            }
        })?;
    state.cache.invalidate_public_matrices().await;
    let updated = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề."))?;
    Ok(Json(updated))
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
    if !can_manage_matrix(&m, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu ma trận đề này."));
    }
    col.delete_one(doc! { "id": &id }).await?;
    state.cache.invalidate_public_matrices().await;
    Ok(Json(json!({ "ok": true })))
}

async fn find_matrix_by_slug_or_id(db: &mongodb::Database, slug: &str) -> AppResult<ExamMatrix> {
    let raw = slug.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    db.collection::<ExamMatrix>("exam_matrices")
        .find_one(doc! {
            "$or": [
                { "share_slug_normalized": &norm },
                { "share_slug": raw },
                { "share_slug": &norm },
                { "id": raw },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ma trận đề công khai này."))
}

pub async fn list_public_matrices(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Query(q): Query<PublicCatalogQuery>,
) -> AppResult<Response> {
    let page = q.page.max(1);
    let limit = q.limit.clamp(1, 50);
    let cache_key = format!(
        "pm|{}|{}|{}|{page}|{limit}",
        q.q.as_deref().unwrap_or(""),
        q.subject.as_deref().unwrap_or(""),
        q.grade.as_deref().unwrap_or("")
    );
    if let Some(cached) = state.cache.public_matrices.get(&cache_key).await {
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
    let mut filter = doc! { "visibility": "PUBLIC_COMMUNITY" };
    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }
    if let Some(gr) = q.grade.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("grade_level", doc! { "$regex": regex::escape(gr), "$options": "i" });
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(search), "$options": "i" };
        filter.insert(
            "$or",
            vec![
                doc! { "name": re.clone() },
                doc! { "description": re.clone() },
                doc! { "subject": re.clone() },
                doc! { "share_slug": re },
            ],
        );
    }

    let col = db.collection::<ExamMatrix>("exam_matrices");
    let total = col.count_documents(filter.clone()).await?;
    let skip = (page - 1) * limit;
    let items = col
        .find(filter)
        .sort(doc! { "clone_count": -1, "updated_at": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;
    let payload = json!({
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    });
    state.cache.public_matrices.insert(cache_key, payload.clone()).await;
    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PUBLIC_DISCOVERY,
        Some("MISS"),
    ))
}

pub async fn get_public_matrix_by_slug(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(slug): Path<String>,
) -> AppResult<Json<ExamMatrix>> {
    let db = state.db.get().await?;
    let matrix = find_matrix_by_slug_or_id(&db, &slug).await?;
    let allowed = matches!(
        matrix.visibility,
        Visibility::PublicCommunity | Visibility::LinkOnly
    ) || opt_auth
        .0
        .as_ref()
        .map(|u| can_view_matrix(&matrix, u))
        .unwrap_or(false);
    if !allowed {
        return Err(AppError::forbidden(
            "MATRIX_PRIVATE",
            "Ma trận đề này đang ở chế độ riêng tư.",
        ));
    }
    Ok(Json(matrix))
}

pub async fn clone_public_matrix_by_slug(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(slug): Path<String>,
) -> AppResult<Json<ExamMatrix>> {
    let db = state.db.get().await?;
    let src = find_matrix_by_slug_or_id(&db, &slug).await?;
    if !can_view_matrix(&src, &auth.user) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Không thể nhân bản ma trận đề riêng tư này.",
        ));
    }
    if !src.allow_clone && !can_manage_matrix(&src, &auth.user) {
        return Err(AppError::forbidden(
            "CLONE_DISABLED",
            "Tác giả đã tắt tính năng nhân bản cho ma trận đề này.",
        ));
    }
    let now = now_iso();
    let cloned = ExamMatrix {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        name: format!("{} (Bản sao)", src.name),
        description: src.description.clone(),
        subject: src.subject.clone(),
        grade_level: src.grade_level.clone(),
        visibility: Visibility::Private,
        share_slug: None,
        share_slug_normalized: None,
        allow_clone: true,
        author_display: auth.user.full_name.clone(),
        clone_count: 0,
        cloned_from_id: Some(src.id.clone()),
        bank_ids: src.bank_ids.clone(),
        source_exam_id: None,
        rules: src.rules.clone(),
        shuffle_questions: src.shuffle_questions,
        shuffle_options: src.shuffle_options,
        shuffle_true_false_items: src.shuffle_true_false_items,
        created_at: now.clone(),
        updated_at: now,
    };
    let col = db.collection::<ExamMatrix>("exam_matrices");
    col.insert_one(&cloned).await?;
    let _ = col
        .update_one(doc! { "id": &src.id }, doc! { "$inc": { "clone_count": 1 } })
        .await;
    state.cache.invalidate_public_matrices().await;
    Ok(Json(cloned))
}

#[derive(Deserialize, Default)]
pub struct CreateExamFromMatrixRequest {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub bank_ids: Vec<String>,
    #[serde(default)]
    pub duration_minutes: Option<u32>,
    #[serde(default)]
    pub custom_slug: Option<String>,
}

pub async fn create_exam_from_public_matrix(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(slug): Path<String>,
    req: Request,
) -> AppResult<Json<Exam>> {
    let body = to_bytes(req.into_body(), 1024 * 1024)
        .await
        .unwrap_or_default();
    let payload: CreateExamFromMatrixRequest = if body.is_empty() {
        CreateExamFromMatrixRequest::default()
    } else {
        serde_json::from_slice(&body).unwrap_or_default()
    };

    let db = state.db.get().await?;
    let matrix = find_matrix_by_slug_or_id(&db, &slug).await?;
    if !can_view_matrix(&matrix, &auth.user) {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Không thể tạo đề từ ma trận riêng tư này.",
        ));
    }

    let bank_ids = if !payload.bank_ids.is_empty() {
        payload.bank_ids
    } else {
        matrix.bank_ids.clone()
    };

    let mut pool: Vec<Question> = Vec::new();
    for bid in &bank_ids {
        if let Some(bank) = db
            .collection::<QuestionBank>("question_banks")
            .find_one(doc! { "id": bid })
            .await?
        {
            if can_view_bank_with_db(&db, &bank, &auth.user).await {
                let items = db
                    .collection::<QuestionBankItem>("question_bank")
                    .find(doc! { "bank_id": bid })
                    .await?
                    .try_collect::<Vec<_>>()
                    .await?;
                pool.extend(items.into_iter().map(bank_item_to_question));
            }
        }
    }
    if pool.is_empty() {
        // Fallback: also check public banks of matching subject
        let mut bfilter = doc! { "visibility": "PUBLIC_COMMUNITY" };
        if !matrix.subject.trim().is_empty() {
            bfilter.insert("subject", doc! { "$regex": regex::escape(matrix.subject.trim()), "$options": "i" });
        }
        let pub_banks = db
            .collection::<QuestionBank>("question_banks")
            .find(bfilter)
            .limit(10)
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        let pub_ids: Vec<String> = pub_banks.into_iter().map(|b| b.id).collect();
        if !pub_ids.is_empty() {
            let items = db
                .collection::<QuestionBankItem>("question_bank")
                .find(doc! { "bank_id": { "$in": &pub_ids } })
                .limit(500)
                .await?
                .try_collect::<Vec<_>>()
                .await?;
            pool.extend(items.into_iter().map(bank_item_to_question));
        }
    }

    let drawn = if matrix.rules.is_empty() {
        pool
    } else {
        sample_questions_by_matrix(&pool, &matrix.rules)?
    };
    if drawn.is_empty() {
        return Err(AppError::validation(
            "MATRIX_POOL_EMPTY",
            "Không tìm thấy câu hỏi khả dụng từ các ngân hàng liên kết với ma trận để tạo đề.",
        ));
    }

    let questions: Vec<Question> = drawn
        .into_iter()
        .map(|mut q| {
            q.id = Uuid::new_v4().to_string();
            q
        })
        .collect();
    let sanitized = sanitize_questions(questions)?;

    let exam_col = db.collection::<Exam>("exams");
    let (share_code, share_code_normalized, custom_slug) = if let Some(raw_slug) = payload
        .custom_slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let norm = normalize_custom_code(raw_slug)
            .map_err(|msg| AppError::validation("INVALID_CUSTOM_CODE", msg))?;
        (norm.clone(), Some(norm.clone()), Some(norm))
    } else {
        let code = unique_share_code(&exam_col).await?;
        let norm = code.to_ascii_lowercase();
        (code, Some(norm), None)
    };

    let now = now_iso();
    let exam = Exam {
        id: Uuid::new_v4().to_string(),
        title: payload
            .title
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| format!("Đề thi từ ma trận: {}", matrix.name)),
        description: matrix.description.clone(),
        subject: matrix.subject.clone(),
        grade: matrix.grade_level.clone(),
        education_level: String::new(),
        grade_level: matrix.grade_level.clone(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        class_id: None,
        class_ids: Vec::new(),
        chapter: String::new(),
        difficulty: String::new(),
        rating_sum: 0,
        rating_count: 0,
        rating_avg: 0.0,
        bookmark_count: 0,
        deleted_at: None,
        deleted_by: None,
        share_code,
        share_code_normalized,
        custom_slug,
        allow_clone: true,
        duration_minutes: payload.duration_minutes.unwrap_or(45).min(600),
        shuffle_questions: matrix.shuffle_questions,
        shuffle_options: matrix.shuffle_options,
        require_login: false,
        show_result_immediately: true,
        ask_class_name: true,
        max_attempts: 0,
        is_published: true,
        questions: sanitized,
        passages: Vec::new(),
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
        access_password_hash: None,
        available_from: None,
        available_to: None,
        anti_cheat_config: crate::models::AntiCheatConfig::default(),
        shuffle_true_false_items: matrix.shuffle_true_false_items,
        scoring_rule: ScoringRule::default(),
        section_scoring: None,
        matrix_id: Some(matrix.id.clone()),
        parent_exam_id: None,
        sub_exam_code: None,
        dynamic_matrix_enabled: false,
        bounty_pool: None,
        created_at: now.clone(),
        updated_at: now,
    };

    exam_col.insert_one(&exam).await.map_err(|e| {
        if is_duplicate_key_error(&e) {
            AppError::conflict("Mã đề thi hoặc đường dẫn tùy chỉnh này đã tồn tại.")
        } else {
            AppError::from(e)
        }
    })?;
    let _ = db
        .collection::<ExamMatrix>("exam_matrices")
        .update_one(doc! { "id": &matrix.id }, doc! { "$inc": { "clone_count": 1 } })
        .await;
    state.cache.invalidate_public_matrices().await;
    Ok(Json(exam))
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
    if let Some(src_exam_id) = matrix.source_exam_id.as_ref().or(req.parent_exam_id.as_ref()) {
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
            if !can_view_bank_with_db(&db, &bank, &auth.user).await {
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
// 8. MISTAKE NOTEBOOK V2 (RESILIENT PAGINATION, SM-2 REVIEW, REVIEW EXAM & PUBLIC DECKS)
// =========================================================================

#[derive(Deserialize)]
pub struct MistakeQuery {
    pub subject: Option<String>,
    pub mastered: Option<bool>,
    pub due_only: Option<bool>,
    #[serde(default = "default_page_1")]
    pub page: u64,
    #[serde(default = "default_limit_20")]
    pub limit: u64,
}

/// Resilient paginated Mistake Notebook v2 listing (`GET /api/mistakes?page=1&limit=20&subject=&due_only=&mastered=`).
/// Deserializes each MongoDB document individually so malformed legacy docs NEVER cause a 500 crash!
pub async fn list_mistakes(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<MistakeQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<Document>("mistake_notebook");
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut base_filter = doc! { "user_id": &auth.user.id };
    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        base_filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }

    let mut page_filter = base_filter.clone();
    if let Some(m) = q.mastered {
        page_filter.insert("mastered", m);
    }
    if q.due_only.unwrap_or(false) {
        page_filter.insert("mastered", false);
        page_filter.insert("next_review_at_ms", doc! { "$lte": now_ms });
    }

    let page = q.page.max(1);
    let limit = q.limit.clamp(1, 100);
    let skip = (page - 1) * limit;

    let total = col.count_documents(page_filter.clone()).await.unwrap_or(0);
    let mut due_filter = base_filter.clone();
    due_filter.insert("mastered", false);
    due_filter.insert("next_review_at_ms", doc! { "$lte": now_ms });
    let due_today = col.count_documents(due_filter).await.unwrap_or(0);

    let mut mastered_filter = base_filter;
    mastered_filter.insert("mastered", true);
    let mastered_count = col.count_documents(mastered_filter).await.unwrap_or(0);

    let raw_docs = col
        .find(page_filter)
        .sort(doc! { "next_review_at_ms": 1, "wrong_count": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    let mut items = Vec::with_capacity(raw_docs.len());
    for raw in raw_docs {
        match mongodb::bson::from_document::<MistakeNotebookEntry>(raw.clone()) {
            Ok(entry) => items.push(crate::models::hydrate_mistake_entry(entry)),
            Err(err) => {
                tracing::warn!(error = %err, "Skipped malformed legacy mistake_notebook doc");
            }
        }
    }

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;
    Ok(Json(json!({
        "items": items,
        "total": total,
        "due_today": due_today,
        "mastered_count": mastered_count,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    })))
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
    let now_ms = chrono::Utc::now().timestamp_millis();
    let next_mastered = !entry.mastered;
    let next_streak = if next_mastered {
        entry.correct_streak.max(2)
    } else {
        0
    };
    let next_review = if next_mastered {
        now_ms + 14 * 24 * 60 * 60 * 1000
    } else {
        now_ms
    };
    col.update_one(
        doc! { "id": &id, "user_id": &auth.user.id },
        doc! {
            "$set": {
                "mastered": next_mastered,
                "correct_streak": next_streak as i64,
                "next_review_at_ms": next_review,
                "updated_at": now_iso(),
            }
        },
    )
    .await?;
    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

#[derive(Deserialize)]
pub struct ReviewMistakeSm2Request {
    pub quality: u8, // 0..=5
    #[serde(default)]
    pub fsrs_stability: Option<f64>,
    #[serde(default)]
    pub fsrs_difficulty: Option<f64>,
    #[serde(default)]
    pub fsrs_state: Option<String>,
    #[serde(default)]
    pub fsrs_reps: Option<u32>,
    #[serde(default)]
    pub fsrs_lapses: Option<u32>,
    #[serde(default)]
    pub next_review_at_ms: Option<i64>,
}

/// Applies real SM-2 (and optional FSRS-5 client state sync) spaced repetition review
/// to a Mistake Notebook entry (`POST /api/mistakes/{id}/review`).
pub async fn review_mistake_sm2(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<ReviewMistakeSm2Request>,
) -> AppResult<Json<MistakeNotebookEntry>> {
    if req.quality > 5 {
        return Err(AppError::validation(
            "INVALID_SM2_QUALITY",
            "Điểm chất lượng ôn tập SM-2 phải nằm trong khoảng 0..5.",
        ));
    }
    let db = state.db.get().await?;
    let col = db.collection::<MistakeNotebookEntry>("mistake_notebook");
    let entry = col
        .find_one(doc! { "id": id.trim(), "user_id": &auth.user.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mục sổ tay câu sai."))?;

    let cur_ease = if entry.sm2_ease_factor >= 1.3 {
        entry.sm2_ease_factor
    } else {
        2.5
    };
    let (next_ease, next_interval, next_reps) = compute_sm2_next(
        cur_ease,
        entry.sm2_interval_days,
        entry.sm2_repetitions,
        req.quality,
    );
    let now_ms = chrono::Utc::now().timestamp_millis();
    let computed_next_ms = now_ms + (next_interval as i64) * 24 * 60 * 60 * 1000;
    let next_review_at_ms = req
        .next_review_at_ms
        .filter(|&ms| ms >= now_ms)
        .unwrap_or(computed_next_ms);
    let next_streak = if req.quality >= 3 {
        entry.correct_streak + 1
    } else {
        0
    };
    let mastered = next_reps >= 3 && req.quality >= 4;

    let mut set_doc = doc! {
        "sm2_ease_factor": next_ease,
        "sm2_interval_days": next_interval as i64,
        "sm2_repetitions": next_reps as i64,
        "next_review_at_ms": next_review_at_ms,
        "correct_streak": next_streak as i64,
        "mastered": mastered,
        "fsrs_last_review_ms": now_ms,
        "updated_at": now_iso(),
    };
    if let Some(s) = req.fsrs_stability.filter(|v| v.is_finite() && *v >= 0.0) {
        set_doc.insert("fsrs_stability", s);
    }
    if let Some(d) = req.fsrs_difficulty.filter(|v| v.is_finite() && (0.0..=10.0).contains(v)) {
        set_doc.insert("fsrs_difficulty", d);
    }
    if let Some(st) = req.fsrs_state.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        set_doc.insert("fsrs_state", st.chars().take(32).collect::<String>());
    }
    if let Some(r) = req.fsrs_reps {
        set_doc.insert("fsrs_reps", r as i64);
    }
    if let Some(l) = req.fsrs_lapses {
        set_doc.insert("fsrs_lapses", l as i64);
    }

    col.update_one(
        doc! { "id": id.trim(), "user_id": &auth.user.id },
        doc! { "$set": set_doc },
    )
    .await?;

    let updated = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Missing"))?;

    // Keep matching `sm2_reviews` card synchronized with Mistake Notebook SM-2 state
    let concept_key = format!("mistake:{}", updated.id);
    let topic_label = if !updated.subject.trim().is_empty() {
        updated.subject.clone()
    } else if !updated.topic_tag.trim().is_empty() {
        updated.topic_tag.clone()
    } else {
        "Sổ tay câu sai".to_string()
    };
    let _ = db
        .collection::<crate::models::Sm2ReviewItem>("sm2_reviews")
        .update_one(
            doc! { "user_id": &auth.user.id, "concept": &concept_key },
            doc! {
                "$set": {
                    "topic": topic_label,
                    "ease_factor": next_ease,
                    "interval_days": next_interval as i64,
                    "repetitions": next_reps as i64,
                    "next_review_at_ms": next_review_at_ms,
                    "last_quality": req.quality as i64,
                    "updated_at": &updated.updated_at,
                },
                "$setOnInsert": {
                    "id": Uuid::new_v4().to_string(),
                    "user_id": &auth.user.id,
                    "concept": &concept_key,
                    "source_path_id": mongodb::bson::Bson::Null,
                }
            },
        )
        .upsert(true)
        .await;

    let _ = crate::routes::quests::record_quest_action(
        &db,
        &state.realtime,
        &auth.user.id,
        "mistake_review",
        1,
    )
    .await;
    Ok(Json(crate::models::hydrate_mistake_entry(updated)))
}

#[derive(Deserialize, Default)]
pub struct CreateMistakeReviewRequest {
    #[serde(default)]
    pub mistake_ids: Vec<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default = "default_20")]
    pub limit: usize,
}
fn default_20() -> usize { 20 }

/// Creates a 1-click Practice Review Exam from Mistake Notebook.
/// - Accepts empty OR optional JSON body (never 400/415 on empty POST!)
/// - Generates FRESH `question_id` per question so retrying NEVER overwrites original exam metadata!
pub async fn create_mistake_review_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    req: Request,
) -> AppResult<Json<Exam>> {
    let body = to_bytes(req.into_body(), 1024 * 1024)
        .await
        .unwrap_or_default();
    let payload: CreateMistakeReviewRequest = if body.is_empty() {
        CreateMistakeReviewRequest {
            mistake_ids: Vec::new(),
            subject: None,
            limit: 20,
        }
    } else {
        serde_json::from_slice(&body)
            .map_err(|_| AppError::bad_request("Dữ liệu JSON không hợp lệ."))?
    };

    let db = state.db.get().await?;
    let mut filter = doc! { "user_id": &auth.user.id };
    if !payload.mistake_ids.is_empty() {
        // When explicit mistake_ids are passed, allow reviewing even mastered ones!
        filter.insert("id", doc! { "$in": &payload.mistake_ids });
    } else {
        filter.insert("mastered", false);
        if let Some(sub) = payload.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
        }
    }

    let raw_docs = db
        .collection::<Document>("mistake_notebook")
        .find(filter)
        .sort(doc! { "next_review_at_ms": 1, "wrong_count": -1 })
        .limit(payload.limit.clamp(1, 50) as i64)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    let mut mistakes = Vec::new();
    for raw in raw_docs {
        if let Ok(m) = mongodb::bson::from_document::<MistakeNotebookEntry>(raw) {
            if !m.question_snapshot.content.trim().is_empty() {
                mistakes.push(m);
            }
        }
    }

    if mistakes.is_empty() {
        return Err(AppError::bad_request(
            "Sổ tay câu sai hiện không có câu nào cần ôn lại.",
        ));
    }

    let inferred_subject = payload
        .subject
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            mistakes
                .iter()
                .map(|m| m.subject.trim())
                .find(|s| !s.is_empty())
                .map(str::to_string)
        })
        .unwrap_or_default();

    // Generate FRESH `question_id` so retries NEVER overwrite original exam's mistake metadata!
    let raw_questions: Vec<Question> = mistakes
        .into_iter()
        .map(|m| {
            let mut q = m.question_snapshot;
            q.id = Uuid::new_v4().to_string();
            q
        })
        .collect();
    let questions = sanitize_questions(raw_questions)?;

    let exam_col = db.collection::<Exam>("exams");
    let share_code = unique_share_code(&exam_col).await?;
    let share_code_normalized = Some(share_code.to_ascii_lowercase());
    let now = now_iso();
    let title = format!("Ôn tập câu từng sai ({} câu)", questions.len());

    let exam = Exam {
        id: Uuid::new_v4().to_string(),
        title,
        description: "Đề luyện tập tự động tạo từ Sổ tay Câu Sai (chế độ Luyện tập có gợi ý & lời giải tức thì).".to_string(),
        subject: inferred_subject,
        grade: String::new(),
        education_level: String::new(),
        grade_level: String::new(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        class_id: None,
        class_ids: Vec::new(),
        chapter: String::new(),
        difficulty: String::new(),
        rating_sum: 0,
        rating_count: 0,
        rating_avg: 0.0,
        bookmark_count: 0,
        deleted_at: None,
        deleted_by: None,
        share_code,
        share_code_normalized,
        custom_slug: None,
        allow_clone: true,
        duration_minutes: 0, // Unlimited time for spaced-repetition mistake practice!
        shuffle_questions: true,
        shuffle_options: true,
        require_login: true,
        show_result_immediately: true,
        ask_class_name: false,
        max_attempts: 0, // Unlimited for spaced repetition!
        is_published: true,
        questions,
        passages: Vec::new(),
        organization: String::new(),
        school_year: String::new(),
        original_code: String::new(),
        section_scores: Default::default(),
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
        section_scoring: None,
        matrix_id: None,
        parent_exam_id: None,
        sub_exam_code: None,
        dynamic_matrix_enabled: false,
        bounty_pool: None,
        created_at: now.clone(),
        updated_at: now,
    };

    exam_col.insert_one(&exam).await?;
    Ok(Json(exam))
}

#[derive(Deserialize)]
pub struct ShareMistakeDeckRequest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub custom_slug: Option<String>,
    #[serde(default)]
    pub mistake_ids: Vec<String>,
}

/// Shares selected (or all unmastered) Mistake Notebook questions as a public community review deck
/// (`POST /api/mistakes/share-deck`) — STRICTLY strips ALL personal user answers, scores, and PII!
pub async fn share_mistake_deck(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ShareMistakeDeckRequest>,
) -> AppResult<Json<SharedMistakeDeck>> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề bộ ôn tập chia sẻ."));
    }
    let db = state.db.get().await?;
    let mut filter = doc! { "user_id": &auth.user.id };
    if !req.mistake_ids.is_empty() {
        filter.insert("id", doc! { "$in": &req.mistake_ids });
    } else if let Some(sub) = req.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }

    let raw_docs = db
        .collection::<Document>("mistake_notebook")
        .find(filter)
        .limit(60)
        .await?
        .try_collect::<Vec<Document>>()
        .await?;

    let mut entries = Vec::new();
    for raw in raw_docs {
        if let Ok(m) = mongodb::bson::from_document::<MistakeNotebookEntry>(raw) {
            if !m.question_snapshot.content.trim().is_empty() {
                entries.push(m);
            }
        }
    }
    if entries.is_empty() {
        return Err(AppError::bad_request(
            "Không có câu hỏi hợp lệ trong sổ tay để tạo bộ ôn tập công khai.",
        ));
    }

    let decks_col = db.collection::<SharedMistakeDeck>("shared_mistake_decks");
    let slug_norm = if let Some(raw_slug) = req
        .custom_slug
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let n = normalize_custom_code(raw_slug)
            .map_err(|msg| AppError::validation("INVALID_SLUG", msg))?;
        if decks_col
            .find_one(doc! { "slug_normalized": &n })
            .await?
            .is_some()
        {
            return Err(AppError::conflict(format!(
                "Đường dẫn bộ ôn tập '{n}' đã tồn tại."
            )));
        }
        n
    } else {
        let base = normalize_custom_code(&title)
            .unwrap_or_else(|_| format!("deck-{}", generate_share_code_8_12(8).to_ascii_lowercase()));
        if decks_col
            .find_one(doc! { "slug_normalized": &base })
            .await?
            .is_none()
        {
            base
        } else {
            format!("{base}-{}", generate_short_code(4).to_ascii_lowercase())
        }
    };

    let inferred_subject = req
        .subject
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            entries
                .iter()
                .map(|m| m.subject.trim())
                .find(|s| !s.is_empty())
                .map(str::to_string)
        })
        .unwrap_or_default();

    // STRICT PII STRIPPING: Only pure academic question, correct answer & explanation — ZERO student answers/scores/wrong_counts!
    let questions: Vec<SharedMistakeQuestion> = entries
        .into_iter()
        .map(|m| {
            let mut clean_q = m.question_snapshot;
            clean_q.id = Uuid::new_v4().to_string();
            let correct_display = if !m.correct_answer_display.trim().is_empty() {
                m.correct_answer_display
            } else {
                format_correct_answer_display(&clean_q)
            };
            let expl = if !m.explanation_snapshot.trim().is_empty() {
                m.explanation_snapshot
            } else {
                clean_q.explanation.clone()
            };
            SharedMistakeQuestion {
                question_id: clean_q.id.clone(),
                question_type: clean_q.question_type,
                section: clean_q.effective_section(),
                cognitive_level: clean_q.cognitive_level,
                topic_tag: clean_q.topic_tag.clone(),
                chapter: clean_q.chapter.clone(),
                content: clean_q.content.clone(),
                options: clean_q.options.clone(),
                question_image_url: clean_q.image_url.clone().or(m.question_image_url),
                correct_answer_display: correct_display,
                explanation_snapshot: expl,
                question_snapshot: clean_q,
            }
        })
        .collect();

    let now = now_iso();
    let deck = SharedMistakeDeck {
        id: Uuid::new_v4().to_string(),
        owner_id: auth.user.id.clone(),
        author_display: auth.user.full_name.clone(),
        title,
        description: req.description.trim().to_string(),
        subject: inferred_subject,
        grade_level: req.grade_level.trim().to_string(),
        slug: slug_norm.clone(),
        slug_normalized: slug_norm,
        questions,
        clone_count: 0,
        view_count: 0,
        created_at: now.clone(),
        updated_at: now,
    };

    decks_col.insert_one(&deck).await.map_err(|e| {
        if is_duplicate_key_error(&e) {
            AppError::conflict("Đường dẫn bộ ôn tập này đã tồn tại.")
        } else {
            AppError::from(e)
        }
    })?;
    Ok(Json(deck))
}

fn format_correct_answer_display(q: &Question) -> String {
    match q.question_type {
        QuestionType::McqSingle => {
            let letter = (b'A' + (q.correct_index.min(25) as u8)) as char;
            q.options
                .get(q.correct_index)
                .map(|o| format!("{letter}. {o}"))
                .unwrap_or_else(|| letter.to_string())
        }
        QuestionType::TrueFalseGroup => q
            .true_false_items
            .iter()
            .map(|it| format!("{}-{}", it.id, if it.is_true { "Đ" } else { "S" }))
            .collect::<Vec<_>>()
            .join(", "),
        QuestionType::ShortAnswer => q.accepted_answers.join(" ; "),
        QuestionType::Essay => q.sample_answer.clone().unwrap_or_default(),
    }
}

#[derive(Deserialize)]
pub struct CreateManualMistakeRequest {
    #[serde(default)]
    pub subject: String,
    #[serde(default, alias = "topic_tag")]
    pub topic: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default, alias = "content")]
    pub question_content: String,
    #[serde(default, alias = "image_url")]
    pub question_image_url: Option<String>,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub correct_answer_display: String,
    #[serde(default)]
    pub user_wrong_answer_display: String,
    #[serde(default, alias = "explanation")]
    pub explanation_snapshot: String,
    #[serde(default)]
    pub question_type: Option<QuestionType>,
    #[serde(default)]
    pub question_snapshot: Option<Question>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub student_selected_index: Option<usize>,
    #[serde(default)]
    pub student_tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub student_short_answer: Option<String>,
    #[serde(default)]
    pub student_essay_text: Option<String>,
    #[serde(default)]
    pub source_title: Option<String>,
}

/// Upserts a personal Mistake Notebook entry directly (`POST /api/mistakes`, auth required),
/// used by Photo-to-Study "Lưu vào Sổ tay ôn tập" and manual study saves.
pub async fn create_manual_mistake(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateManualMistakeRequest>,
) -> AppResult<Json<MistakeNotebookEntry>> {
    let mut snap_q = req.question_snapshot.unwrap_or_default();
    let content = if !req.question_content.trim().is_empty() {
        req.question_content.trim().to_string()
    } else {
        snap_q.content.trim().to_string()
    };
    if content.is_empty() {
        return Err(AppError::bad_request(
            "Nội dung câu hỏi lưu vào Sổ tay ôn tập không được để trống.",
        ));
    }

    let qtype = req.question_type.unwrap_or(
        if !snap_q.true_false_items.is_empty() || !req.true_false_items.is_empty() {
            QuestionType::TrueFalseGroup
        } else if !snap_q.options.is_empty() || !req.options.is_empty() {
            QuestionType::McqSingle
        } else {
            QuestionType::Essay
        },
    );
    if snap_q.id.trim().is_empty() {
        snap_q.id = format!("manual-{}", Uuid::new_v4());
    }
    snap_q.content = content.clone();
    snap_q.question_type = qtype;
    snap_q.section = qtype.default_section();
    if snap_q.options.is_empty() && !req.options.is_empty() {
        snap_q.options = req.options.clone();
    }
    if snap_q.true_false_items.is_empty() && !req.true_false_items.is_empty() {
        snap_q.true_false_items = req.true_false_items.clone();
    }
    if snap_q.explanation.trim().is_empty() && !req.explanation_snapshot.trim().is_empty() {
        snap_q.explanation = req.explanation_snapshot.trim().to_string();
    }
    if snap_q.topic_tag.trim().is_empty() && !req.topic.trim().is_empty() {
        snap_q.topic_tag = req.topic.trim().to_string();
    }
    if snap_q.chapter.trim().is_empty() && !req.chapter.trim().is_empty() {
        snap_q.chapter = req.chapter.trim().to_string();
    }
    if snap_q.image_url.is_none() {
        snap_q.image_url = req.question_image_url.clone();
    }
    if snap_q.sample_answer.is_none() && !req.correct_answer_display.trim().is_empty() {
        snap_q.sample_answer = Some(req.correct_answer_display.trim().to_string());
    }

    let now_str = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let db = state.db.get().await?;
    let col = db.collection::<MistakeNotebookEntry>("mistake_notebook");

    let existing = col
        .find_one(doc! { "user_id": &auth.user.id, "question_id": &snap_q.id })
        .await?;

    let entry_id = existing
        .as_ref()
        .map(|e| e.id.clone())
        .unwrap_or_else(|| Uuid::new_v4().to_string());
    let wrong_count = existing.as_ref().map(|e| e.wrong_count + 1).unwrap_or(1);

    let options_snap = if !snap_q.options.is_empty() {
        snap_q.options.clone()
    } else {
        req.options
    };
    let correct_display = if !req.correct_answer_display.trim().is_empty() {
        req.correct_answer_display.trim().to_string()
    } else {
        format_correct_answer_display(&snap_q)
    };
    let explanation_snap = if !req.explanation_snapshot.trim().is_empty() {
        req.explanation_snapshot.trim().to_string()
    } else {
        snap_q.explanation.clone()
    };

    let tf_correct_map = if snap_q.question_type == QuestionType::TrueFalseGroup
        && !snap_q.true_false_items.is_empty()
    {
        Some(
            snap_q
                .true_false_items
                .iter()
                .map(|it| (it.id.clone(), it.is_true))
                .collect(),
        )
    } else {
        None
    };
    let tf_comparisons = if snap_q.question_type == QuestionType::TrueFalseGroup {
        crate::models::build_tf_comparisons(
            &snap_q.true_false_items,
            req.student_tf_answers.as_ref(),
            &[],
        )
    } else {
        Vec::new()
    };

    let entry = MistakeNotebookEntry {
        id: entry_id,
        user_id: auth.user.id.clone(),
        exam_id: "photo-to-study".to_string(),
        exam_title: req
            .source_title
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Ghi chú & Chụp ảnh học bài".to_string()),
        subject: req.subject.trim().to_string(),
        question_id: snap_q.id.clone(),
        question_type: snap_q.question_type,
        section: snap_q.effective_section(),
        cognitive_level: snap_q.cognitive_level,
        topic_tag: snap_q.topic_tag.clone(),
        chapter: snap_q.chapter.clone(),
        question_image_url: snap_q.image_url.clone(),
        options_snapshot: options_snap,
        correct_answer_display: correct_display,
        user_wrong_answer_display: req.user_wrong_answer_display.trim().to_string(),
        explanation_snapshot: explanation_snap,
        question_snapshot: snap_q,
        last_user_answer_summary: req.user_wrong_answer_display.trim().to_string(),
        student_selected_index: req.student_selected_index,
        student_tf_answers: req.student_tf_answers,
        tf_correct_map,
        tf_sub_item_order: Vec::new(),
        tf_comparisons,
        student_short_answer: req.student_short_answer,
        student_essay_text: req.student_essay_text,
        last_score_centi: 0,
        max_score_centi: 0,
        wrong_count,
        correct_streak: 0,
        last_wrong_at: now_str.clone(),
        next_review_at_ms: now_ms,
        sm2_ease_factor: 2.5,
        sm2_interval_days: 0,
        sm2_repetitions: 0,
        fsrs_stability: None,
        fsrs_difficulty: None,
        fsrs_state: Some("new".to_string()),
        fsrs_reps: 0,
        fsrs_lapses: 0,
        fsrs_last_review_ms: None,
        mastered: false,
        is_public: false,
        updated_at: now_str,
    };

    col.replace_one(
        doc! { "user_id": &auth.user.id, "question_id": &entry.question_id },
        &entry,
    )
    .upsert(true)
    .await?;

    Ok(Json(entry))
}

#[derive(Serialize)]
pub struct PublicMistakeDeckSummary {
    pub id: String,
    pub author_display: String,
    pub title: String,
    pub description: String,
    pub subject: String,
    pub grade_level: String,
    pub slug: String,
    pub question_count: usize,
    pub clone_count: u64,
    pub view_count: u64,
    pub created_at: String,
}

#[derive(Serialize)]
pub struct PublicMistakeDeckView {
    pub id: String,
    pub author_display: String,
    pub title: String,
    pub description: String,
    pub subject: String,
    pub grade_level: String,
    pub slug: String,
    pub question_count: usize,
    pub questions: Vec<SharedMistakeQuestion>,
    pub clone_count: u64,
    pub view_count: u64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize)]
pub struct PublicMistakeDeckQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default = "default_page_1")]
    pub page: u64,
    #[serde(default = "default_limit_20")]
    pub limit: u64,
}

pub async fn list_public_mistake_decks(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Query(q): Query<PublicMistakeDeckQuery>,
) -> AppResult<Response> {
    let db = state.db.get().await?;
    let mut filter = doc! {};
    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let re = doc! { "$regex": regex::escape(search), "$options": "i" };
        filter.insert(
            "$or",
            vec![
                doc! { "title": re.clone() },
                doc! { "description": re.clone() },
                doc! { "subject": re.clone() },
                doc! { "slug": re },
            ],
        );
    }

    let page = q.page.max(1);
    let limit = q.limit.clamp(1, 50);
    let skip = (page - 1) * limit;
    let col = db.collection::<SharedMistakeDeck>("shared_mistake_decks");
    let total = col.count_documents(filter.clone()).await?;
    let decks = col
        .find(filter)
        .sort(doc! { "view_count": -1, "created_at": -1 })
        .skip(skip)
        .limit(limit as i64)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    // Never expose internal `owner_id` in public directory!
    let items: Vec<PublicMistakeDeckSummary> = decks
        .into_iter()
        .map(|d| PublicMistakeDeckSummary {
            id: d.id,
            author_display: d.author_display,
            title: d.title,
            description: d.description,
            subject: d.subject,
            grade_level: d.grade_level,
            slug: d.slug,
            question_count: d.questions.len(),
            clone_count: d.clone_count,
            view_count: d.view_count,
            created_at: d.created_at,
        })
        .collect();

    let total_pages = compute_total_pages(total, limit);
    let has_more = page < total_pages;
    let payload = json!({
        "items": items,
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    });
    Ok(json_response_with_etag(
        &headers,
        &payload,
        CachePolicy::PUBLIC_DISCOVERY,
        None,
    ))
}

pub async fn get_public_mistake_deck_by_slug(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> AppResult<Json<PublicMistakeDeckView>> {
    let db = state.db.get().await?;
    let raw = slug.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    let col = db.collection::<SharedMistakeDeck>("shared_mistake_decks");
    let deck = col
        .find_one(doc! {
            "$or": [
                { "slug_normalized": &norm },
                { "slug": raw },
                { "slug": &norm },
                { "id": raw },
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bộ ôn tập công khai này."))?;

    let _ = col
        .update_one(doc! { "id": &deck.id }, doc! { "$inc": { "view_count": 1 } })
        .await;

    let question_count = deck.questions.len();
    Ok(Json(PublicMistakeDeckView {
        id: deck.id,
        author_display: deck.author_display,
        title: deck.title,
        description: deck.description,
        subject: deck.subject,
        grade_level: deck.grade_level,
        slug: deck.slug,
        question_count,
        questions: deck.questions,
        clone_count: deck.clone_count,
        view_count: deck.view_count + 1,
        created_at: deck.created_at,
        updated_at: deck.updated_at,
    }))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sm2_spaced_repetition_progression_and_reset() {
        // First successful recall (quality 4): interval = 1 day, reps = 1
        let (ef1, int1, rep1) = compute_sm2_next(2.5, 0, 0, 4);
        assert_eq!(int1, 1);
        assert_eq!(rep1, 1);
        assert_eq!(ef1, 2.5);

        // Second recall (quality 5): interval = 6 days, reps = 2, ease increases
        let (ef2, int2, rep2) = compute_sm2_next(ef1, int1, rep1, 5);
        assert_eq!(int2, 6);
        assert_eq!(rep2, 2);
        assert!(ef2 > 2.5);

        // Third recall (quality 5): interval expands by ease_factor (~16 days)
        let (ef3, int3, rep3) = compute_sm2_next(ef2, int2, rep2, 5);
        assert!(int3 >= 15);
        assert_eq!(rep3, 3);
        assert!(ef3 >= ef2);

        // Lapse (quality 1 < 3): resets reps to 0 and interval to 1 day; ease floored at 1.3
        let (ef_fail, int_fail, rep_fail) = compute_sm2_next(1.35, int3, rep3, 1);
        assert_eq!(int_fail, 1);
        assert_eq!(rep_fail, 0);
        assert!(ef_fail >= 1.3);
    }

    #[test]
    fn submission_remedial_rbac_allows_only_submission_student_owner() {
        let make_user = |id: &str, role: Role| crate::models::User {
            id: id.into(),
            username: id.into(),
            email: format!("{id}@example.com"),
            full_name: id.into(),
            role,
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
        let sub = Submission {
            id: "sub-1".into(),
            exam_id: "ex-1".into(),
            attempt_id: Some("att-1".into()),
            exam_title: "Đề Toán".into(),
            subject: "Toán".into(),
            share_code: "TOAN1201".into(),
            student_id: Some("stu-owner".into()),
            guest_session_id: None,
            student_name: "An".into(),
            class_name: "12A1".into(),
            answers: vec![],
            question_timings: vec![],
            score: 5.0,
            correct_count: 1,
            total_questions: 2,
            time_spent_seconds: 60,
            tab_switch_count: 0,
            is_late: false,
            client_id: None,
            submitted_at: now_iso(),
            schema_version: 2,
            total_score_centi: Some(500),
            max_score_centi: Some(1000),
            duration_ms: 60_000,
            submitted_at_ms: 1_000,
            status: GradingStatus::Graded,
            graded_by: GradedBy::Auto,
            exam_mode: ExamMode::Exam,
            sub_exam_code: None,
            snapshot_id: Some("att-1".into()),
            question_ids: vec![],
            total_score_snapshot: Some(10.0),
            section_scores: vec![],
            question_results: vec![],
            cheat_logs: vec![],
        };

        assert!(ensure_submission_remedial_owner(&sub, &make_user("stu-owner", Role::Student)).is_ok());
        assert!(ensure_submission_remedial_owner(&sub, &make_user("stu-other", Role::Student)).is_err());
        assert!(ensure_submission_remedial_owner(&sub, &make_user("teacher-1", Role::Teacher)).is_err());
    }
}
