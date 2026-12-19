use crate::access::can_view_bank;
use crate::auth::{generate_short_code, AuthUser};
use crate::error::{AppError, AppResult};
use crate::gemini::{wrap_untrusted_input, ModelTier};
use crate::models::{
    now_iso, AssignmentKind, ClassAssignment, ClassAttachment, ClassJoinMode, ClassPost,
    ClassPostKind, ClassSubmission, ClassSubmissionStatus, Classroom, Exam, NotificationItem,
    NotificationKind, PostAcknowledgement, PostComment, QuestionBank, QuestionBankItem, Role,
    RubricCriterion, Submission, User, UserPublic, Visibility,
};
use crate::routes::exams::unique_share_code;
use crate::scoring::{centi_to_points, points_to_centi};
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

// =========================================================================
// STRICT RBAC + MEMBERSHIP GUARDS
// =========================================================================

pub fn can_manage_class(c: &Classroom, user: &User) -> bool {
    user.role == Role::Admin
        || c.teacher_id == user.id
        || c.co_teacher_ids.iter().any(|id| id == &user.id)
}

pub fn is_class_member(c: &Classroom, user: &User) -> bool {
    can_manage_class(c, user) || c.student_ids.iter().any(|id| id == &user.id)
}

async fn load_class_for_member(
    db: &mongodb::Database,
    class_id: &str,
    user: &User,
) -> AppResult<Classroom> {
    let c = db
        .collection::<Classroom>("classes")
        .find_one(doc! { "id": class_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    if !is_class_member(&c, user) {
        return Err(AppError::forbidden(
            "CLASS_FORBIDDEN",
            "Bạn không phải thành viên của lớp học này.",
        ));
    }
    Ok(c)
}

async fn load_class_for_manager(
    db: &mongodb::Database,
    class_id: &str,
    user: &User,
) -> AppResult<Classroom> {
    let c = db
        .collection::<Classroom>("classes")
        .find_one(doc! { "id": class_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy lớp học."))?;
    if !can_manage_class(&c, user) {
        return Err(AppError::forbidden(
            "CLASS_MANAGER_REQUIRED",
            "Chỉ giáo viên phụ trách hoặc đồng giáo viên của lớp mới có quyền thực hiện thao tác này.",
        ));
    }
    Ok(c)
}

pub async fn push_notifications(
    db: &mongodb::Database,
    user_ids: &[String],
    kind: NotificationKind,
    title: &str,
    body: &str,
    link: Option<String>,
) {
    if user_ids.is_empty() {
        return;
    }
    let col = db.collection::<NotificationItem>("notifications");
    let now = now_iso();
    let docs: Vec<NotificationItem> = user_ids
        .iter()
        .collect::<HashSet<_>>()
        .into_iter()
        .map(|uid| NotificationItem {
            id: Uuid::new_v4().to_string(),
            user_id: uid.clone(),
            kind,
            title: title.chars().take(120).collect(),
            body: body.chars().take(300).collect(),
            link: link.clone(),
            is_read: false,
            created_at: now.clone(),
        })
        .collect();
    let _ = col.insert_many(docs).await;
}

// =========================================================================
// 1. CLASSROOM MEMBERS, APPROVAL, CO-TEACHER, BAN & JOIN CODE
// =========================================================================

#[derive(Deserialize)]
pub struct UpdateClassSettingsRequest {
    pub school_year: Option<String>,
    pub join_mode: Option<ClassJoinMode>,
}

pub async fn update_class_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<UpdateClassSettingsRequest>,
) -> AppResult<Json<Classroom>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let col = db.collection::<Classroom>("classes");
    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(sy) = req.school_year {
        set_doc.insert("school_year", sy.trim());
    }
    if let Some(jm) = req.join_mode {
        if let Ok(b) = mongodb::bson::to_bson(&jm) {
            set_doc.insert("join_mode", b);
        }
    }
    col.update_one(doc! { "id": &class_id }, doc! { "$set": set_doc }).await?;
    let updated = col.find_one(doc! { "id": &class_id }).await?.ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

pub async fn regenerate_join_code(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let col = db.collection::<Classroom>("classes");
    let mut code = generate_short_code(6);
    for _ in 0..8 {
        let candidate = generate_short_code(6);
        if col.find_one(doc! { "join_code": &candidate }).await?.is_none() {
            code = candidate;
            break;
        }
    }
    col.update_one(
        doc! { "id": &class_id },
        doc! { "$set": { "join_code": &code, "updated_at": now_iso() } },
    )
    .await?;
    Ok(Json(json!({ "ok": true, "join_code": code })))
}

pub async fn get_class_members(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let is_mgr = can_manage_class(&c, &auth.user);

    let mut all_ids = c.student_ids.clone();
    all_ids.push(c.teacher_id.clone());
    all_ids.extend(c.co_teacher_ids.clone());
    if is_mgr {
        all_ids.extend(c.pending_student_ids.clone());
        all_ids.extend(c.banned_student_ids.clone());
    }
    all_ids.sort();
    all_ids.dedup();

    let users: HashMap<String, UserPublic> = db
        .collection::<User>("users")
        .find(doc! { "id": { "$in": &all_ids } })
        .await?
        .try_collect::<Vec<User>>()
        .await?
        .into_iter()
        .map(|u| (u.id.clone(), UserPublic::from(u)))
        .collect();

    let pick = |ids: &[String]| -> Vec<&UserPublic> { ids.iter().filter_map(|i| users.get(i)).collect() };
    Ok(Json(json!({
        "teacher": users.get(&c.teacher_id),
        "co_teachers": pick(&c.co_teacher_ids),
        "students": pick(&c.student_ids),
        "pending_students": if is_mgr { pick(&c.pending_student_ids) } else { vec![] },
        "banned_students": if is_mgr { pick(&c.banned_student_ids) } else { vec![] },
    })))
}

pub async fn approve_pending_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! {
                "$pull": { "pending_student_ids": &student_id, "banned_student_ids": &student_id },
                "$addToSet": { "student_ids": &student_id },
                "$set": { "updated_at": now_iso() }
            },
        )
        .await?;
    push_notifications(
        &db,
        &[student_id],
        NotificationKind::ClassJoinApproved,
        &format!("Đã được duyệt vào lớp {}", c.name),
        "Bạn có thể xem thông báo, tài liệu và làm bài tập được giao ngay bây giờ.",
        Some(format!("/classes/{}", c.id)),
    )
    .await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn reject_pending_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! { "$pull": { "pending_student_ids": &student_id }, "$set": { "updated_at": now_iso() } },
        )
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn ban_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! {
                "$pull": { "student_ids": &student_id, "pending_student_ids": &student_id },
                "$addToSet": { "banned_student_ids": &student_id },
                "$set": { "updated_at": now_iso() }
            },
        )
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// =========================================================================
// 2. CLASS POSTS (ANNOUNCEMENTS / DIRECTIVES / MATERIALS + ACK + COMMENTS)
// =========================================================================

pub async fn list_class_posts(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
) -> AppResult<Json<Vec<ClassPost>>> {
    let db = state.db.get().await?;
    let _c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let posts = db
        .collection::<ClassPost>("class_posts")
        .find(doc! { "class_id": &class_id })
        .sort(doc! { "is_pinned": -1, "created_at": -1 })
        .limit(100)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(posts))
}

#[derive(Deserialize)]
pub struct CreatePostRequest {
    #[serde(default)]
    pub kind: ClassPostKind,
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<ClassAttachment>,
    #[serde(default)]
    pub is_pinned: bool,
    #[serde(default = "default_true_c")]
    pub allow_comments: bool,
    #[serde(default)]
    pub require_ack: bool,
}
fn default_true_c() -> bool { true }

pub async fn create_class_post(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<CreatePostRequest>,
) -> AppResult<Json<ClassPost>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if req.title.trim().is_empty() && req.content.trim().is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề hoặc nội dung bài đăng."));
    }
    let now = now_iso();
    let post = ClassPost {
        id: Uuid::new_v4().to_string(),
        class_id: c.id.clone(),
        author_id: auth.user.id.clone(),
        author_name: auth.user.full_name.clone(),
        author_role: auth.user.role.as_str().to_string(),
        kind: req.kind,
        title: req.title.trim().to_string(),
        content: req.content.trim().to_string(),
        attachments: req.attachments,
        is_pinned: req.is_pinned,
        allow_comments: req.allow_comments,
        require_ack: req.require_ack,
        acknowledgements: vec![],
        comments: vec![],
        created_at: now.clone(),
        updated_at: now,
    };
    db.collection::<ClassPost>("class_posts")
        .insert_one(&post)
        .await?;

    let prefix = match req.kind {
        ClassPostKind::Directive => "Yêu cầu cần xác nhận",
        ClassPostKind::Material => "Tài liệu mới",
        ClassPostKind::Announcement => "Thông báo mới",
    };
    push_notifications(
        &db,
        &c.student_ids,
        NotificationKind::Announcement,
        &format!("[{}] {}: {}", c.name, prefix, post.title),
        &post.content.chars().take(120).collect::<String>(),
        Some(format!("/classes/{}", c.id)),
    )
    .await;

    Ok(Json(post))
}

pub async fn delete_class_post(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, post_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    db.collection::<ClassPost>("class_posts")
        .delete_one(doc! { "id": &post_id, "class_id": &class_id })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn toggle_pin_post(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, post_id)): Path<(String, String)>,
) -> AppResult<Json<ClassPost>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let col = db.collection::<ClassPost>("class_posts");
    let post = col
        .find_one(doc! { "id": &post_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài đăng."))?;
    let next = !post.is_pinned;
    col.update_one(
        doc! { "id": &post_id },
        doc! { "$set": { "is_pinned": next, "updated_at": now_iso() } },
    )
    .await?;
    let updated = col.find_one(doc! { "id": &post_id }).await?.ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

pub async fn ack_class_post(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, post_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let col = db.collection::<ClassPost>("class_posts");
    let post = col
        .find_one(doc! { "id": &post_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài đăng."))?;
    if post.acknowledgements.iter().any(|a| a.user_id == auth.user.id) {
        return Ok(Json(json!({ "ok": true, "already_acked": true })));
    }
    let ack = PostAcknowledgement {
        user_id: auth.user.id.clone(),
        user_name: auth.user.full_name.clone(),
        acked_at: now_iso(),
    };
    let bson_ack = mongodb::bson::to_bson(&ack).map_err(|_| AppError::internal("BSON err"))?;
    col.update_one(
        doc! { "id": &post_id },
        doc! { "$push": { "acknowledgements": bson_ack } },
    )
    .await?;
    Ok(Json(json!({ "ok": true, "ack": ack })))
}

pub async fn get_post_ack_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, post_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let post = db
        .collection::<ClassPost>("class_posts")
        .find_one(doc! { "id": &post_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài đăng."))?;

    let acked_ids: HashSet<&str> = post.acknowledgements.iter().map(|a| a.user_id.as_str()).collect();
    let pending_ids: Vec<String> = c
        .student_ids
        .iter()
        .filter(|id| !acked_ids.contains(id.as_str()))
        .cloned()
        .collect();
    let pending_users: Vec<UserPublic> = if pending_ids.is_empty() {
        vec![]
    } else {
        db.collection::<User>("users")
            .find(doc! { "id": { "$in": &pending_ids } })
            .await?
            .try_collect::<Vec<User>>()
            .await?
            .into_iter()
            .map(UserPublic::from)
            .collect()
    };

    Ok(Json(json!({
        "total_students": c.student_ids.len(),
        "acked_count": post.acknowledgements.len(),
        "acked": post.acknowledgements,
        "pending": pending_users,
    })))
}

#[derive(Deserialize)]
pub struct AddCommentRequest {
    pub content: String,
}

pub async fn add_post_comment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, post_id)): Path<(String, String)>,
    Json(req): Json<AddCommentRequest>,
) -> AppResult<Json<PostComment>> {
    let db = state.db.get().await?;
    let _c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let col = db.collection::<ClassPost>("class_posts");
    let post = col
        .find_one(doc! { "id": &post_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài đăng."))?;
    if !post.allow_comments {
        return Err(AppError::forbidden("COMMENTS_DISABLED", "Giáo viên đã tắt bình luận cho bài đăng này."));
    }
    let body = req.content.trim().to_string();
    if body.is_empty() {
        return Err(AppError::bad_request("Nội dung bình luận không được để trống."));
    }
    let comment = PostComment {
        id: Uuid::new_v4().to_string(),
        user_id: auth.user.id.clone(),
        user_name: auth.user.full_name.clone(),
        user_role: auth.user.role.as_str().to_string(),
        content: body,
        created_at: now_iso(),
    };
    let bson_c = mongodb::bson::to_bson(&comment).map_err(|_| AppError::internal("BSON err"))?;
    col.update_one(
        doc! { "id": &post_id },
        doc! { "$push": { "comments": bson_c } },
    )
    .await?;
    Ok(Json(comment))
}

// =========================================================================
// 3. CLASS ASSIGNMENTS (EXAM / ESSAY), SUBMISSIONS & AI RUBRIC HINT
// =========================================================================

pub fn is_assignment_visible_to(a: &ClassAssignment, user_id: &str, is_manager: bool) -> bool {
    is_manager || a.target_student_ids.is_empty() || a.target_student_ids.iter().any(|id| id == user_id)
}

pub async fn list_assignments(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let is_mgr = can_manage_class(&c, &auth.user);

    let all = db
        .collection::<ClassAssignment>("class_assignments")
        .find(doc! { "class_id": &class_id })
        .sort(doc! { "created_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let visible: Vec<ClassAssignment> = all
        .into_iter()
        .filter(|a| is_assignment_visible_to(a, &auth.user.id, is_mgr))
        .collect();

    let my_subs: HashMap<String, ClassSubmission> = db
        .collection::<ClassSubmission>("class_submissions")
        .find(doc! { "class_id": &class_id, "student_id": &auth.user.id })
        .await?
        .try_collect::<Vec<_>>()
        .await?
        .into_iter()
        .map(|s| (s.assignment_id.clone(), s))
        .collect();

    Ok(Json(json!({
        "assignments": visible,
        "my_submissions": my_subs,
    })))
}

#[derive(Deserialize)]
pub struct CreateAssignmentRequest {
    pub kind: AssignmentKind,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub exam_id: Option<String>,
    #[serde(default)]
    pub rubric_criteria: Vec<RubricCriterion>,
    #[serde(default = "default_max_c")]
    pub max_score: f64,
    #[serde(default)]
    pub available_from: Option<String>,
    #[serde(default)]
    pub due_at: Option<String>,
    #[serde(default = "default_true_c")]
    pub allow_late: bool,
    #[serde(default)]
    pub target_student_ids: Vec<String>,
    #[serde(default)]
    pub max_attempts: Option<u32>,
    #[serde(default)]
    pub lab_slug: Option<String>,
}
fn default_max_c() -> f64 { 10.0 }

pub async fn create_assignment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<CreateAssignmentRequest>,
) -> AppResult<Json<ClassAssignment>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if req.title.trim().is_empty() {
        return Err(AppError::bad_request("Tiêu đề bài tập/đề giao không được để trống."));
    }

    let mut exam_share_code = None;
    if req.kind == AssignmentKind::Exam {
        let Some(ref eid) = req.exam_id else {
            return Err(AppError::bad_request("Vui lòng chọn đề thi để giao cho lớp."));
        };
        let ex = db
            .collection::<Exam>("exams")
            .find_one(doc! { "id": eid })
            .await?
            .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi đã chọn."))?;
        exam_share_code = Some(ex.share_code);
    }

    let now = now_iso();
    let max_centi = points_to_centi(req.max_score.max(0.5));
    let assignment = ClassAssignment {
        id: Uuid::new_v4().to_string(),
        class_id: c.id.clone(),
        author_id: auth.user.id.clone(),
        author_name: auth.user.full_name.clone(),
        kind: req.kind,
        title: req.title.trim().to_string(),
        description: req.description.trim().to_string(),
        exam_id: req.exam_id.filter(|s| !s.trim().is_empty()),
        exam_share_code,
        rubric_criteria: req.rubric_criteria,
        max_score_centi: max_centi,
        available_from: req.available_from.filter(|s| !s.trim().is_empty()),
        due_at: req.due_at.filter(|s| !s.trim().is_empty()),
        allow_late: req.allow_late,
        target_student_ids: req.target_student_ids,
        max_attempts: req.max_attempts,
        lab_slug: req.lab_slug.filter(|s| !s.trim().is_empty()),
        created_at: now.clone(),
        updated_at: now,
    };
    db.collection::<ClassAssignment>("class_assignments")
        .insert_one(&assignment)
        .await?;

    let recipients = if assignment.target_student_ids.is_empty() {
        c.student_ids.clone()
    } else {
        assignment.target_student_ids.clone()
    };
    let kind_label = if assignment.kind == AssignmentKind::Exam { "đề thi" } else { "bài tập" };
    push_notifications(
        &db,
        &recipients,
        NotificationKind::AssignmentNew,
        &format!("[{}] Giao {kind_label} mới: {}", c.name, assignment.title),
        &format!(
            "Hạn nộp: {}",
            assignment.due_at.as_deref().unwrap_or("Không giới hạn")
        ),
        Some(format!("/classes/{}", c.id)),
    )
    .await;

    Ok(Json(assignment))
}

pub async fn delete_assignment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, assignment_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let _c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    db.collection::<ClassAssignment>("class_assignments")
        .delete_one(doc! { "id": &assignment_id, "class_id": &class_id })
        .await?;
    db.collection::<ClassSubmission>("class_submissions")
        .delete_many(doc! { "assignment_id": &assignment_id })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct SubmitAssignmentRequest {
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<ClassAttachment>,
    #[serde(default)]
    pub media_ids: Vec<String>,
}

pub fn classify_submission_timeliness(due_at: Option<&str>, now_ms: i64) -> bool {
    let Some(due_ms) = crate::access::parse_iso_ms(due_at) else {
        return false;
    };
    now_ms > due_ms + 15_000
}

pub async fn submit_assignment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, assignment_id)): Path<(String, String)>,
    Json(req): Json<SubmitAssignmentRequest>,
) -> AppResult<Json<ClassSubmission>> {
    let db = state.db.get().await?;
    let c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let a = db
        .collection::<ClassAssignment>("class_assignments")
        .find_one(doc! { "id": &assignment_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài tập."))?;

    if !is_assignment_visible_to(&a, &auth.user.id, can_manage_class(&c, &auth.user)) {
        return Err(AppError::forbidden("FORBIDDEN", "Bài tập này không được giao cho bạn."));
    }
    let now_ms = chrono::Utc::now().timestamp_millis();
    let is_late = classify_submission_timeliness(a.due_at.as_deref(), now_ms);
    if is_late && !a.allow_late {
        return Err(AppError::forbidden("PAST_DUE", "Đã quá hạn nộp bài và giáo viên không cho phép nộp muộn."));
    }
    if req.content.trim().is_empty() && req.attachments.is_empty() && req.media_ids.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập nội dung hoặc đính kèm bài làm."));
    }

    // Optional AI rubric suggestion when Gemini key exists (real AI only — never fake!)
    let ai_feedback = if !req.content.trim().is_empty()
        && !a.rubric_criteria.is_empty()
        && state.gemini.summary().await.healthy > 0
    {
        let rubric_text = a
            .rubric_criteria
            .iter()
            .map(|r| format!("- {} ({:.2}đ)", r.description, centi_to_points(r.max_score_centi)))
            .collect::<Vec<_>>()
            .join("\n");
        let prompt = format!(
            "Nhận xét ngắn gọn (3-5 gạch đầu dòng tiếng Việt) bài làm sau theo rubric. Không tự ý thay giáo viên chốt điểm.\nRubric:\n{}\n\nBài làm:\n{}",
            rubric_text,
            wrap_untrusted_input(&req.content)
        );
        state
            .gemini
            .generate_tiered(
                ModelTier::Fast,
                "Bạn là trợ giảng chấm bài gợi ý theo rubric bằng tiếng Việt.",
                &prompt,
                &[],
                false,
                Some(512),
            )
            .await
            .ok()
    } else {
        None
    };

    let now = now_iso();
    let status = if is_late {
        ClassSubmissionStatus::Late
    } else {
        ClassSubmissionStatus::Submitted
    };
    let sub = ClassSubmission {
        id: Uuid::new_v4().to_string(),
        class_id: c.id.clone(),
        assignment_id: a.id.clone(),
        student_id: auth.user.id.clone(),
        student_name: auth.user.full_name.clone(),
        content: req.content.trim().to_string(),
        attachments: req.attachments,
        media_ids: req.media_ids,
        status,
        score_centi: None,
        max_score_centi: a.max_score_centi,
        ai_feedback,
        teacher_comment: None,
        graded_by: None,
        submitted_at: now.clone(),
        updated_at: now,
    };

    db.collection::<ClassSubmission>("class_submissions")
        .replace_one(
            doc! { "assignment_id": &a.id, "student_id": &auth.user.id },
            &sub,
        )
        .upsert(true)
        .await?;
    Ok(Json(sub))
}

pub async fn list_assignment_submissions(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, assignment_id)): Path<(String, String)>,
) -> AppResult<Json<Vec<ClassSubmission>>> {
    let db = state.db.get().await?;
    let c = load_class_for_member(&db, &class_id, &auth.user).await?;
    let filter = if can_manage_class(&c, &auth.user) {
        doc! { "class_id": &class_id, "assignment_id": &assignment_id }
    } else {
        doc! { "class_id": &class_id, "assignment_id": &assignment_id, "student_id": &auth.user.id }
    };
    let subs = db
        .collection::<ClassSubmission>("class_submissions")
        .find(filter)
        .sort(doc! { "submitted_at": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(subs))
}

#[derive(Deserialize)]
pub struct GradeAssignmentRequest {
    pub score: f64,
    #[serde(default)]
    pub teacher_comment: String,
}

pub async fn grade_assignment_submission(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, assignment_id, sub_id)): Path<(String, String, String)>,
    Json(req): Json<GradeAssignmentRequest>,
) -> AppResult<Json<ClassSubmission>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let col = db.collection::<ClassSubmission>("class_submissions");
    let sub = col
        .find_one(doc! { "id": &sub_id, "assignment_id": &assignment_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài nộp."))?;

    let score_centi = points_to_centi(req.score).clamp(0, sub.max_score_centi.max(100));
    let comment = req.teacher_comment.trim().to_string();
    let now = now_iso();
    col.update_one(
        doc! { "id": &sub_id },
        doc! {
            "$set": {
                "score_centi": score_centi,
                "teacher_comment": &comment,
                "status": "GRADED",
                "graded_by": &auth.user.full_name,
                "updated_at": &now,
            }
        },
    )
    .await?;

    push_notifications(
        &db,
        &[sub.student_id.clone()],
        NotificationKind::AssignmentGraded,
        &format!("[{}] Đã có điểm bài tập!", c.name),
        &format!("Điểm: {:.2}/{:.2}. {}", centi_to_points(score_centi), centi_to_points(sub.max_score_centi), comment),
        Some(format!("/classes/{}", c.id)),
    )
    .await;

    let updated = col.find_one(doc! { "id": &sub_id }).await?.ok_or_else(|| AppError::not_found("Missing"))?;
    Ok(Json(updated))
}

// =========================================================================
// 4. CLASS GRADEBOOK MATRIX & 1-CLICK REMINDER
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct GradebookCell {
    pub assignment_id: String,
    pub status: String, // "ON_TIME" | "LATE" | "GRADED" | "NOT_SUBMITTED" | "NOT_ASSIGNED"
    pub score: Option<f64>,
    pub max_score: f64,
    pub submitted_at: Option<String>,
}

pub async fn get_class_gradebook(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;

    let assignments = db
        .collection::<ClassAssignment>("class_assignments")
        .find(doc! { "class_id": &class_id })
        .sort(doc! { "created_at": 1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let students: Vec<UserPublic> = if c.student_ids.is_empty() {
        vec![]
    } else {
        db.collection::<User>("users")
            .find(doc! { "id": { "$in": &c.student_ids } })
            .await?
            .try_collect::<Vec<User>>()
            .await?
            .into_iter()
            .map(UserPublic::from)
            .collect()
    };

    let csubs = db
        .collection::<ClassSubmission>("class_submissions")
        .find(doc! { "class_id": &class_id })
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let mut csub_map: HashMap<(String, String), ClassSubmission> = HashMap::new();
    for s in csubs {
        csub_map.insert((s.assignment_id.clone(), s.student_id.clone()), s);
    }

    let exam_ids: Vec<String> = assignments
        .iter()
        .filter_map(|a| a.exam_id.clone())
        .collect();
    let mut exam_sub_map: HashMap<(String, String), Submission> = HashMap::new();
    if !exam_ids.is_empty() {
        let esubs = db
            .collection::<Submission>("submissions")
            .find(doc! { "exam_id": { "$in": &exam_ids }, "student_id": { "$in": &c.student_ids } })
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        for s in esubs {
            if let Some(ref sid) = s.student_id {
                let key = (s.exam_id.clone(), sid.clone());
                // Keep best attempt for gradebook
                let replace = exam_sub_map
                    .get(&key)
                    .map(|prev| s.effective_score_centi() > prev.effective_score_centi())
                    .unwrap_or(true);
                if replace {
                    exam_sub_map.insert(key, s);
                }
            }
        }
    }

    let rows: Vec<_> = students
        .iter()
        .map(|stu| {
            let cells: Vec<GradebookCell> = assignments
                .iter()
                .map(|a| {
                    if !a.target_student_ids.is_empty() && !a.target_student_ids.contains(&stu.id) {
                        return GradebookCell {
                            assignment_id: a.id.clone(),
                            status: "NOT_ASSIGNED".to_string(),
                            score: None,
                            max_score: centi_to_points(a.max_score_centi),
                            submitted_at: None,
                        };
                    }
                    if a.kind == AssignmentKind::Exam {
                        if let Some(eid) = a.exam_id.as_ref() {
                            if let Some(es) = exam_sub_map.get(&(eid.clone(), stu.id.clone())) {
                                return GradebookCell {
                                    assignment_id: a.id.clone(),
                                    status: if es.is_late { "LATE" } else { "ON_TIME" }.to_string(),
                                    score: Some(es.score),
                                    max_score: centi_to_points(es.max_score_centi.unwrap_or(1000)),
                                    submitted_at: Some(es.submitted_at.clone()),
                                };
                            }
                        }
                    } else if let Some(cs) = csub_map.get(&(a.id.clone(), stu.id.clone())) {
                        let st = match cs.status {
                            ClassSubmissionStatus::Graded => "GRADED",
                            ClassSubmissionStatus::Late => "LATE",
                            _ => "ON_TIME",
                        };
                        return GradebookCell {
                            assignment_id: a.id.clone(),
                            status: st.to_string(),
                            score: cs.score_centi.map(centi_to_points),
                            max_score: centi_to_points(cs.max_score_centi),
                            submitted_at: Some(cs.submitted_at.clone()),
                        };
                    }
                    GradebookCell {
                        assignment_id: a.id.clone(),
                        status: "NOT_SUBMITTED".to_string(),
                        score: None,
                        max_score: centi_to_points(a.max_score_centi),
                        submitted_at: None,
                    }
                })
                .collect();
            json!({
                "student": stu,
                "cells": cells,
            })
        })
        .collect();

    Ok(Json(json!({
        "class_id": c.id,
        "class_name": c.name,
        "assignments": assignments,
        "rows": rows,
    })))
}

pub async fn remind_unsubmitted(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, assignment_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    let a = db
        .collection::<ClassAssignment>("class_assignments")
        .find_one(doc! { "id": &assignment_id, "class_id": &class_id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài tập."))?;

    let target_ids = if a.target_student_ids.is_empty() {
        c.student_ids.clone()
    } else {
        a.target_student_ids.clone()
    };

    let done_ids: HashSet<String> = if a.kind == AssignmentKind::Exam {
        if let Some(ref eid) = a.exam_id {
            db.collection::<Submission>("submissions")
                .find(doc! { "exam_id": eid, "student_id": { "$in": &target_ids } })
                .await?
                .try_collect::<Vec<_>>()
                .await?
                .into_iter()
                .filter_map(|s| s.student_id)
                .collect()
        } else {
            HashSet::new()
        }
    } else {
        db.collection::<ClassSubmission>("class_submissions")
            .find(doc! { "assignment_id": &a.id })
            .await?
            .try_collect::<Vec<_>>()
            .await?
            .into_iter()
            .map(|s| s.student_id)
            .collect()
    };

    let missing: Vec<String> = target_ids
        .into_iter()
        .filter(|id| !done_ids.contains(id))
        .collect();

    push_notifications(
        &db,
        &missing,
        NotificationKind::AssignmentReminder,
        &format!("[{}] Nhắc nhở: {}", c.name, a.title),
        "Bạn chưa nộp bài/đề được giao. Vui lòng hoàn thành sớm trước hạn chót!",
        Some(format!("/classes/{}", c.id)),
    )
    .await;

    Ok(Json(json!({ "ok": true, "reminded_count": missing.len() })))
}

// =========================================================================
// 5. IN-APP NOTIFICATION CENTER
// =========================================================================

pub async fn list_notifications(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let col = db.collection::<NotificationItem>("notifications");
    let items = col
        .find(doc! { "user_id": &auth.user.id })
        .sort(doc! { "created_at": -1 })
        .limit(40)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    let unread_count = items.iter().filter(|n| !n.is_read).count();
    Ok(Json(json!({
        "unread_count": unread_count,
        "notifications": items,
    })))
}

pub async fn mark_notification_read(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    db.collection::<NotificationItem>("notifications")
        .update_one(
            doc! { "id": id.trim(), "user_id": &auth.user.id },
            doc! { "$set": { "is_read": true } },
        )
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn mark_all_notifications_read(
    State(state): State<AppState>,
    auth: AuthUser,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    db.collection::<NotificationItem>("notifications")
        .update_many(
            doc! { "user_id": &auth.user.id, "is_read": false },
            doc! { "$set": { "is_read": true } },
        )
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// =========================================================================
// 6. BANK & PUBLIC EXAM CLONE / FORK
// =========================================================================

pub async fn clone_bank(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(bank_id): Path<String>,
) -> AppResult<Json<QuestionBank>> {
    let db = state.db.get().await?;
    let src = db
        .collection::<QuestionBank>("question_banks")
        .find_one(doc! { "id": bank_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy ngân hàng câu hỏi."))?;
    if !can_view_bank(&src, &auth.user) {
        return Err(AppError::forbidden("FORBIDDEN", "Không thể nhân bản ngân hàng riêng tư của người khác."));
    }
    let now = now_iso();
    let new_bank_id = Uuid::new_v4().to_string();
    let forked = QuestionBank {
        id: new_bank_id.clone(),
        owner_id: auth.user.id.clone(),
        owner_name: auth.user.full_name.clone(),
        name: format!("{} (Bản sao)", src.name),
        description: src.description,
        subject: src.subject,
        grade: src.grade,
        visibility: Visibility::Private,
        tags: src.tags,
        created_at: now.clone(),
        updated_at: now.clone(),
    };
    db.collection::<QuestionBank>("question_banks")
        .insert_one(&forked)
        .await?;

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
    Ok(Json(forked))
}

pub async fn clone_public_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id_or_code): Path<String>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let col = db.collection::<Exam>("exams");
    let src = col
        .find_one(doc! {
            "$or": [
                { "id": exam_id_or_code.trim() },
                { "share_code": exam_id_or_code.trim().to_ascii_uppercase() }
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if src.visibility == Visibility::Private && src.creator_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden("FORBIDDEN", "Đề thi này ở chế độ riêng tư."));
    }
    let share_code = unique_share_code(&col).await?;
    let now = now_iso();
    let mut copy = src;
    copy.id = Uuid::new_v4().to_string();
    copy.title = format!("{} (Bản sao)", copy.title);
    copy.creator_id = auth.user.id.clone();
    copy.creator_name = auth.user.full_name.clone();
    copy.share_code = share_code;
    copy.visibility = Visibility::Private;
    copy.access_password_hash = None;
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

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_user(id: &str, role: Role) -> User {
        User {
            id: id.into(),
            username: id.into(),
            email: String::new(),
            full_name: id.into(),
            role,
            password_hash: String::new(),
            is_active: true,
            created_at: now_iso(),
            updated_at: now_iso(),
        }
    }

    fn mk_class() -> Classroom {
        Classroom {
            id: "c1".into(),
            name: "11A1".into(),
            subject: "Tin".into(),
            grade: "11".into(),
            description: String::new(),
            teacher_id: "gv1".into(),
            teacher_name: "GV1".into(),
            join_code: "11A1XX".into(),
            student_ids: vec!["hs1".into()],
            school_year: "2026-2027".into(),
            join_mode: ClassJoinMode::ApprovalRequired,
            co_teacher_ids: vec!["gv2".into()],
            pending_student_ids: vec!["hs2".into()],
            banned_student_ids: vec![],
            created_at: now_iso(),
            updated_at: now_iso(),
        }
    }

    #[test]
    fn classroom_rbac_and_membership_guards() {
        let c = mk_class();
        let owner = mk_user("gv1", Role::Teacher);
        let co = mk_user("gv2", Role::Teacher);
        let student = mk_user("hs1", Role::Student);
        let outsider = mk_user("hs9", Role::Student);
        let admin = mk_user("adm", Role::Admin);

        assert!(can_manage_class(&c, &owner));
        assert!(can_manage_class(&c, &co));
        assert!(can_manage_class(&c, &admin));
        assert!(!can_manage_class(&c, &student));
        assert!(!can_manage_class(&c, &outsider));

        assert!(is_class_member(&c, &student));
        assert!(!is_class_member(&c, &outsider));
    }

    #[test]
    fn assignment_visibility_and_timeliness() {
        let a = ClassAssignment {
            id: "a1".into(),
            class_id: "c1".into(),
            author_id: "gv1".into(),
            author_name: "GV1".into(),
            kind: AssignmentKind::Essay,
            title: "DP".into(),
            description: String::new(),
            exam_id: None,
            exam_share_code: None,
            rubric_criteria: vec![],
            max_score_centi: 1000,
            available_from: None,
            due_at: Some("2026-12-20T12:00:00Z".into()),
            allow_late: true,
            target_student_ids: vec!["hs1".into()],
            max_attempts: None,
            lab_slug: None,
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        assert!(is_assignment_visible_to(&a, "hs1", false));
        assert!(!is_assignment_visible_to(&a, "hs2", false));
        assert!(is_assignment_visible_to(&a, "gv1", true));

        let on_time_ms = crate::access::parse_iso_ms(Some("2026-12-20T11:55:00Z")).unwrap();
        let late_ms = crate::access::parse_iso_ms(Some("2026-12-20T12:05:00Z")).unwrap();
        assert!(!classify_submission_timeliness(a.due_at.as_deref(), on_time_ms));
        assert!(classify_submission_timeliness(a.due_at.as_deref(), late_ms));
    }
}
