use crate::auth::{generate_short_code, hash_password, AuthUser};
use crate::error::{AppError, AppResult};
use crate::models::{default_medium, now_iso, Classroom, QuestionBankItem, Role, User, UserPublic};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct CreateClassRequest {
    pub name: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Deserialize)]
pub struct UpdateClassRequest {
    pub name: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct JoinClassRequest {
    pub join_code: String,
}

#[derive(Deserialize)]
pub struct ResetStudentPasswordRequest {
    pub new_password: String,
}

#[derive(Serialize)]
pub struct ClassDetailResponse {
    #[serde(flatten)]
    pub classroom: Classroom,
    pub student_count: usize,
    pub students: Vec<UserPublic>,
}

pub async fn list_classes(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<Vec<Classroom>>> {
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let filter = match auth.user.role {
        Role::Admin => doc! {},
        Role::Teacher => doc! { "$or": [{ "teacher_id": &auth.user.id }, { "co_teacher_ids": &auth.user.id }] },
        Role::Student => doc! { "student_ids": &auth.user.id },
    };
    let list = col
        .find(filter)
        .sort(doc! { "created_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(list))
}

pub async fn create_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateClassRequest>,
) -> AppResult<Json<Classroom>> {
    auth.require_teacher_or_admin()?;
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tên lớp học."));
    }

    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let join_code = unique_join_code(&col).await?;
    let now = now_iso();

    let classroom = Classroom {
        id: Uuid::new_v4().to_string(),
        name,
        subject: req.subject.trim().to_string(),
        grade: req.grade.trim().to_string(),
        description: req.description.trim().to_string(),
        teacher_id: auth.user.id.clone(),
        teacher_name: auth.user.full_name.clone(),
        join_code,
        student_ids: vec![],
        school_year: String::new(),
        join_mode: crate::models::ClassJoinMode::AutoJoin,
        co_teacher_ids: vec![],
        pending_student_ids: vec![],
        banned_student_ids: vec![],
        created_at: now.clone(),
        updated_at: now,
    };
    col.insert_one(&classroom).await?;
    Ok(Json(classroom))
}

async fn unique_join_code(col: &mongodb::Collection<Classroom>) -> AppResult<String> {
    for _ in 0..10 {
        let code = generate_short_code(6);
        if col.find_one(doc! { "join_code": &code }).await?.is_none() {
            return Ok(code);
        }
    }
    Err(AppError::internal("Không thể sinh mã lớp duy nhất."))
}

pub async fn get_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<ClassDetailResponse>> {
    let db = state.db.get().await?;
    let classroom = db
        .collection::<Classroom>("classes")
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;

    let is_owner = classroom.teacher_id == auth.user.id;
    let is_admin = auth.user.role == Role::Admin;
    let is_enrolled = classroom.student_ids.iter().any(|s| s == &auth.user.id);
    if !is_owner && !is_admin && !is_enrolled {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không có quyền truy cập lớp học này."));
    }

    let student_count = classroom.student_ids.len();
    let students = if (is_owner || is_admin) && !classroom.student_ids.is_empty() {
        db.collection::<User>("users")
            .find(doc! { "id": { "$in": &classroom.student_ids } })
            .await?
            .try_collect::<Vec<User>>()
            .await?
            .into_iter()
            .map(UserPublic::from)
            .collect()
    } else {
        vec![]
    };

    Ok(Json(ClassDetailResponse {
        classroom,
        student_count,
        students,
    }))
}

pub async fn update_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateClassRequest>,
) -> AppResult<Json<Classroom>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let existing = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;

    if existing.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu lớp học này."));
    }

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(name) = req.name {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            set_doc.insert("name", trimmed);
        }
    }
    if let Some(subject) = req.subject {
        set_doc.insert("subject", subject.trim());
    }
    if let Some(grade) = req.grade {
        set_doc.insert("grade", grade.trim());
    }
    if let Some(description) = req.description {
        set_doc.insert("description", description.trim());
    }

    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc }).await?;
    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    Ok(Json(updated))
}

pub async fn delete_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let existing = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    if existing.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu lớp học này."));
    }
    col.delete_one(doc! { "id": &id }).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn join_class(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<JoinClassRequest>,
) -> AppResult<Json<Classroom>> {
    let code = req.join_code.trim().to_ascii_uppercase();
    if code.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập mã lớp 6 ký tự."));
    }
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let existing = col
        .find_one(doc! { "join_code": &code })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học với mã này."))?;

    if existing.banned_student_ids.iter().any(|id| id == &auth.user.id) {
        return Err(AppError::forbidden(
            "CLASS_BANNED",
            "Bạn đã bị khóa quyền tham gia lớp học này.",
        ));
    }

    if existing.join_mode == crate::models::ClassJoinMode::ApprovalRequired
        && !existing.student_ids.iter().any(|id| id == &auth.user.id)
        && existing.teacher_id != auth.user.id
    {
        col.update_one(
            doc! { "id": &existing.id },
            doc! {
                "$addToSet": { "pending_student_ids": &auth.user.id },
                "$set": { "updated_at": now_iso() }
            },
        )
        .await?;
        crate::routes::classroom::push_notifications(
            &db,
            &[existing.teacher_id.clone()],
            crate::models::NotificationKind::ClassJoinRequest,
            &format!("Yêu cầu tham gia lớp {}", existing.name),
            &format!("{} đã gửi yêu cầu tham gia lớp bằng mã {}.", auth.user.full_name, code),
            Some(format!("/classes/{}", existing.id)),
        )
        .await;
        let updated = col
            .find_one(doc! { "id": &existing.id })
            .await?
            .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
        return Ok(Json(updated));
    }

    col.update_one(
        doc! { "id": &existing.id },
        doc! {
            "$addToSet": { "student_ids": &auth.user.id },
            "$set": { "updated_at": now_iso() }
        },
    )
    .await?;

    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    Ok(Json(updated))
}

pub async fn remove_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let existing = col
        .find_one(doc! { "id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    if existing.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu lớp học này."));
    }
    col.update_one(
        doc! { "id": &class_id },
        doc! {
            "$pull": { "student_ids": &student_id },
            "$set": { "updated_at": now_iso() }
        },
    )
    .await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn reset_student_password(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
    Json(req): Json<ResetStudentPasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    if req.new_password.len() < 6 {
        return Err(AppError::bad_request("Mật khẩu mới phải từ 6 ký tự."));
    }
    let db = state.db.get().await?;
    let classroom = db
        .collection::<Classroom>("classes")
        .find_one(doc! { "id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;

    if classroom.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không sở hữu lớp học này."));
    }
    if !classroom.student_ids.iter().any(|s| s == &student_id) {
        return Err(AppError::not_found("Học sinh không thuộc lớp học này."));
    }

    let users = db.collection::<User>("users");
    let student = users
        .find_one(doc! { "id": &student_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài khoản học sinh."))?;
    if student.role != Role::Student {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Giáo viên chỉ được đặt lại mật khẩu cho tài khoản học sinh (STUDENT).",
        ));
    }

    users
        .update_one(
            doc! { "id": &student_id },
            doc! { "$set": { "password_hash": hash_password(&req.new_password)?, "updated_at": now_iso() } },
        )
        .await?;

    Ok(Json(serde_json::json!({ "ok": true, "message": "Đã đặt lại mật khẩu học sinh." })))
}

// =========================================================================
// QUESTION BANK CRUD
// =========================================================================

#[derive(Deserialize)]
pub struct QuestionBankQuery {
    pub subject: Option<String>,
    pub topic_tag: Option<String>,
    pub difficulty: Option<String>,
    pub search: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateBankItemRequest {
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    pub image_url: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateBankItemRequest {
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub content: Option<String>,
    pub options: Option<Vec<String>>,
    pub correct_index: Option<usize>,
    pub explanation: Option<String>,
    pub topic_tag: Option<String>,
    pub difficulty: Option<String>,
    pub image_url: Option<String>,
}

pub async fn list_question_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<QuestionBankQuery>,
) -> AppResult<Json<Vec<QuestionBankItem>>> {
    // Both TEACHER & STUDENT can list their own question bank items; ADMIN sees all.
    let db = state.db.get().await?;
    let mut filter = if auth.user.role == Role::Admin {
        doc! {}
    } else {
        doc! { "teacher_id": &auth.user.id }
    };
    if let Some(subject) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", subject);
    }
    if let Some(topic) = q.topic_tag.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("topic_tag", topic);
    }
    if let Some(diff) = q.difficulty.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("difficulty", diff);
    }
    if let Some(search) = q.search.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let escaped = regex::escape(search);
        filter.insert("content", doc! { "$regex": escaped, "$options": "i" });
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

pub async fn create_question_bank_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateBankItemRequest>,
) -> AppResult<Json<QuestionBankItem>> {
    // Both TEACHER & STUDENT can add questions to their own bank.
    if req.content.trim().is_empty() {
        return Err(AppError::bad_request("Nội dung câu hỏi không được để trống."));
    }
    if req.options.len() < 2 || req.correct_index >= req.options.len() {
        return Err(AppError::bad_request("Câu hỏi cần ít nhất 2 phương án và chỉ số đáp án đúng hợp lệ."));
    }
    let now = now_iso();
    let diff = normalize_difficulty(&req.difficulty);
    let item = QuestionBankItem {
        id: Uuid::new_v4().to_string(),
        bank_id: None,
        teacher_id: auth.user.id.clone(),
        subject: req.subject.trim().to_string(),
        grade: req.grade.trim().to_string(),
        chapter: String::new(),
        tags: Vec::new(),
        visibility: crate::models::Visibility::Private,
        content: req.content.trim().to_string(),
        options: req.options,
        correct_index: req.correct_index,
        explanation: req.explanation.trim().to_string(),
        topic_tag: req.topic_tag.trim().to_string(),
        cognitive_level: crate::models::CognitiveLevel::from_difficulty(&diff),
        difficulty: diff,
        image_url: req.image_url,
        question_type: crate::models::QuestionType::McqSingle,
        section: crate::models::ExamSection::PartI,
        points_centi: Some(25),
        scoring_rule: None,
        pinned_option_indices: Vec::new(),
        true_false_items: Vec::new(),
        accepted_answers: Vec::new(),
        numeric_tolerance: None,
        unit: None,
        sample_answer: None,
        rubric_criteria: Vec::new(),
        rounding_step_centi: None,
        allow_essay_images: false,
        hint: String::new(),
        mermaid_diagram: None,
        interactive_graph: None,
        created_at: now.clone(),
        updated_at: now,
    };
    let db = state.db.get().await?;
    db.collection::<QuestionBankItem>("question_bank")
        .insert_one(&item)
        .await?;
    Ok(Json(item))
}

pub async fn update_question_bank_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateBankItemRequest>,
) -> AppResult<Json<QuestionBankItem>> {
    // Ownership checked below (TEACHER/STUDENT can only edit their own items; ADMIN can edit all).
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBankItem>("question_bank");
    let existing = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy câu hỏi."))?;
    if existing.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không có quyền sửa câu hỏi này."));
    }

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(v) = req.subject {
        set_doc.insert("subject", v.trim());
    }
    if let Some(v) = req.grade {
        set_doc.insert("grade", v.trim());
    }
    if let Some(v) = req.content {
        if !v.trim().is_empty() {
            set_doc.insert("content", v.trim());
        }
    }
    let next_opts_len = if let Some(opts) = &req.options {
        if opts.len() < 2 {
            return Err(AppError::bad_request("Cần ít nhất 2 phương án trả lời."));
        }
        set_doc.insert("options", opts);
        opts.len()
    } else {
        existing.options.len()
    };
    let effective_correct = req.correct_index.unwrap_or(existing.correct_index);
    if effective_correct >= next_opts_len {
        return Err(AppError::bad_request(
            "Chỉ số đáp án đúng vượt quá số phương án.",
        ));
    }
    if let Some(ci) = req.correct_index {
        set_doc.insert("correct_index", ci as i64);
    }
    if let Some(v) = req.explanation {
        set_doc.insert("explanation", v.trim());
    }
    if let Some(v) = req.topic_tag {
        set_doc.insert("topic_tag", v.trim());
    }
    if let Some(v) = req.difficulty {
        set_doc.insert("difficulty", normalize_difficulty(&v));
    }
    if let Some(v) = req.image_url {
        set_doc.insert("image_url", v);
    }

    col.update_one(doc! { "id": &id }, doc! { "$set": set_doc }).await?;
    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy câu hỏi."))?;
    Ok(Json(updated))
}

pub async fn delete_question_bank_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    // Ownership checked below.
    let db = state.db.get().await?;
    let col = db.collection::<QuestionBankItem>("question_bank");
    let existing = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy câu hỏi."))?;
    if existing.teacher_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Bạn không có quyền xóa câu hỏi này."));
    }
    col.delete_one(doc! { "id": &id }).await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

fn normalize_difficulty(s: &str) -> String {
    match s.trim().to_ascii_lowercase().as_str() {
        "easy" | "dễ" | "de" | "nhận biết" => "easy".to_string(),
        "hard" | "khó" | "kho" | "vận dụng cao" => "hard".to_string(),
        _ => "medium".to_string(),
    }
}
