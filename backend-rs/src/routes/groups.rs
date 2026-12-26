//! Pillar 5 (P2): Private Groups Module (`teacher_exam_studio` & `student_study_group`)
//! - Strict membership & RBAC enforcement (Students are strictly blocked with 403 from Teacher Exam Studios)
//! - Teacher Exam Studio: Private Exam Vault (isolated from public `exams`), per-question review comments,
//!   version history, workflow `draft -> pending_review -> approved -> published`
//! - Student Study Group: Invite code / approval, Realtime Chat (KaTeX + Simulation/Mistake card attachments),
//!   Co-Study Pomodoro Room, Group Mini-Quiz, Weekly Effort Leaderboard & Group Space Upgrade MLC Hard Sink.

use crate::auth::{generate_short_code, AuthUser};
use crate::economy_tx::{build_wallet_ws_patch, run_mlc_transaction, MlcTxSpec};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, Exam, Question, Role, User, Visibility};
use crate::models_v3::{
    ChatAttachment, ChatSenderCosmetics, GroupExamComment, GroupExamDraftDoc, GroupExamVersion,
    GroupMemberEntry, GroupMessageDoc, GroupMiniQuizAttempt, GroupMiniQuizDoc,
    GroupMiniQuizQuestion, GroupPendingEntry, GroupPomodoroState, PrivateGroupDoc, UserWalletDoc,
};
use crate::realtime::RealtimeEvent;
use crate::routes::chat::filter_chat_content;
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, to_bson};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

// =========================================================================
// PURE RBAC & WORKFLOW HELPERS (UNIT-TESTED!)
// =========================================================================

pub fn validate_group_kind_for_role(kind: &str, role: Role) -> AppResult<&'static str> {
    match kind.trim().to_ascii_lowercase().as_str() {
        "teacher_exam_studio" | "teacher" | "exam_studio" => {
            if role.is_teacher_or_above() {
                Ok("teacher_exam_studio")
            } else {
                Err(AppError::forbidden(
                    "TEACHER_STUDIO_FORBIDDEN",
                    "Chỉ tài khoản Giáo viên hoặc Quản trị viên mới được phép truy cập Hội đồng / Tổ Chuyên môn Ra đề.",
                ))
            }
        }
        "student_study_group" | "student" | "study_group" => Ok("student_study_group"),
        _ => Err(AppError::validation(
            "INVALID_GROUP_KIND",
            "Loại nhóm kín phải là teacher_exam_studio hoặc student_study_group.",
        )),
    }
}

pub fn check_group_access(
    group: &PrivateGroupDoc,
    user: &User,
    require_manager: bool,
) -> AppResult<String> {
    if group.is_disbanded {
        return Err(AppError::not_found("Nhóm kín này đã được giải tán."));
    }
    // Hard RBAC boundary: Students can NEVER access a Teacher Exam Studio even if leaked an ID!
    if group.kind == "teacher_exam_studio" && !user.role.is_teacher_or_above() {
        return Err(AppError::forbidden(
            "TEACHER_STUDIO_FORBIDDEN",
            "Học sinh không có quyền truy cập Nhóm kín Hội đồng Ra đề của Giáo viên.",
        ));
    }

    if user.role.is_admin() {
        return Ok("admin".to_string());
    }

    let member = group
        .members
        .iter()
        .find(|m| m.user_id == user.id)
        .ok_or_else(|| {
            AppError::forbidden(
                "GROUP_MEMBERSHIP_REQUIRED",
                "Chỉ thành viên đã được mời hoặc duyệt mới có thể truy cập nội dung nhóm kín này.",
            )
        })?;

    if require_manager && !matches!(member.group_role.as_str(), "lead" | "deputy") {
        return Err(AppError::forbidden(
            "GROUP_MANAGER_REQUIRED",
            "Chỉ Trưởng nhóm hoặc Phó nhóm mới có quyền thực hiện thao tác này.",
        ));
    }

    Ok(member.group_role.clone())
}

pub fn can_transition_draft_status(
    from_status: &str,
    to_status: &str,
    group_role: &str,
) -> AppResult<()> {
    let valid_to = matches!(
        to_status,
        "draft" | "pending_review" | "approved" | "published"
    );
    if !valid_to {
        return Err(AppError::validation(
            "INVALID_DRAFT_STATUS",
            "Trạng thái đề nháp không hợp lệ.",
        ));
    }
    let is_lead_or_admin = matches!(group_role, "lead" | "deputy" | "admin");
    if matches!(to_status, "approved" | "published") && !is_lead_or_admin {
        return Err(AppError::forbidden(
            "LEAD_APPROVAL_REQUIRED",
            "Chỉ Tổ trưởng / Tổ phó mới có quyền duyệt hoặc xuất bản đề thi ra Phòng thi.",
        ));
    }
    if from_status == "published" && to_status != "published" {
        return Err(AppError::validation(
            "ALREADY_PUBLISHED",
            "Đề thi đã được xuất bản ra Phòng thi.",
        ));
    }
    Ok(())
}

async fn load_group(db: &mongodb::Database, group_id: &str) -> AppResult<PrivateGroupDoc> {
    db.collection::<PrivateGroupDoc>("private_groups")
        .find_one(doc! { "id": group_id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy nhóm kín."))
}

fn group_ws_channel(group_id: &str) -> String {
    format!("group:{group_id}")
}

// =========================================================================
// 1. GROUP CRUD, INVITE CODE JOIN & MEMBER MANAGEMENT
// =========================================================================

#[derive(Deserialize, Default)]
pub struct ListGroupsQuery {
    pub kind: Option<String>,
}

/// `GET /api/groups` — Lists ONLY private groups where the authenticated user is a member.
pub async fn list_my_groups(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListGroupsQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let mut filter = doc! {
        "is_disbanded": { "$ne": true },
        "member_ids": &auth.user.id,
    };
    if let Some(ref raw_kind) = q.kind {
        let trimmed = raw_kind.trim();
        if !trimmed.is_empty() && !trimmed.eq_ignore_ascii_case("all") {
            let k = validate_group_kind_for_role(trimmed, auth.user.role)?;
            filter.insert("kind", k);
        }
    } else if !auth.user.role.is_teacher_or_above() {
        filter.insert("kind", "student_study_group");
    }

    let groups = db
        .collection::<PrivateGroupDoc>("private_groups")
        .find(filter)
        .sort(doc! { "created_at_ms": -1 })
        .limit(50)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    Ok(Json(json!({ "items": groups })))
}

#[derive(Deserialize)]
pub struct CreateGroupRequest {
    /// "teacher_exam_studio" | "student_study_group"
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    /// "auto" | "approval"
    #[serde(default)]
    pub join_policy: Option<String>,
    #[serde(default)]
    pub max_members: Option<u32>,
}

/// `POST /api/groups` — Creates a Private Group with a 7-char invite code.
pub async fn create_group(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateGroupRequest>,
) -> AppResult<Json<PrivateGroupDoc>> {
    let kind = validate_group_kind_for_role(&req.kind, auth.user.role)?;
    let name = req.name.trim().to_string();
    if name.len() < 3 || name.chars().count() > 80 {
        return Err(AppError::validation(
            "INVALID_GROUP_NAME",
            "Tên nhóm kín phải từ 3 đến 80 ký tự.",
        ));
    }
    let join_policy = match req.join_policy.as_deref().unwrap_or("approval").trim().to_ascii_lowercase().as_str() {
        "auto" => "auto".to_string(),
        _ => "approval".to_string(),
    };
    let max_members = req.max_members.unwrap_or(30).clamp(2, 60);
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let db = state.db.get().await?;
    let col = db.collection::<PrivateGroupDoc>("private_groups");

    let mut invite_code = generate_short_code(7);
    for _ in 0..8 {
        if col.find_one(doc! { "invite_code": &invite_code }).await?.is_none() {
            break;
        }
        invite_code = generate_short_code(7);
    }

    let creator_member = GroupMemberEntry {
        user_id: auth.user.id.clone(),
        full_name: auth.user.full_name.clone(),
        username: auth.user.username.clone(),
        system_role: auth.user.role.as_str().to_string(),
        group_role: "lead".to_string(),
        joined_at: now.clone(),
        weekly_points: 0,
        contributed_mlc: 0,
    };

    let group = PrivateGroupDoc {
        id: Uuid::new_v4().to_string(),
        kind: kind.to_string(),
        name,
        description: req.description.trim().chars().take(300).collect(),
        subject: req.subject.trim().chars().take(60).collect(),
        grade: req.grade.trim().chars().take(30).collect(),
        invite_code,
        join_policy,
        max_members,
        owner_id: auth.user.id.clone(),
        owner_name: auth.user.full_name.clone(),
        members: vec![creator_member],
        member_ids: vec![auth.user.id.clone()],
        pending_requests: Vec::new(),
        admin_only_chat: false,
        is_locked: false,
        is_disbanded: false,
        pinned_message_id: None,
        space_level: 1,
        space_mlc_pool: 0,
        pomodoro: GroupPomodoroState {
            phase: "idle".to_string(),
            duration_minutes: 25,
            ..Default::default()
        },
        created_at: now.clone(),
        updated_at: now,
        created_at_ms: now_ms,
    };

    col.insert_one(&group).await?;
    Ok(Json(group))
}

#[derive(Deserialize)]
pub struct JoinGroupByCodeRequest {
    pub invite_code: String,
    #[serde(default)]
    pub note: String,
}

/// `POST /api/groups/join` — Join a private group via 6-8 char invite code.
pub async fn join_group_by_code(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<JoinGroupByCodeRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let code = req.invite_code.trim().to_ascii_uppercase();
    if code.len() < 6 || code.len() > 10 {
        return Err(AppError::validation(
            "INVALID_INVITE_CODE",
            "Mã mời nhóm kín không hợp lệ (6–8 ký tự).",
        ));
    }

    let db = state.db.get().await?;
    let col = db.collection::<PrivateGroupDoc>("private_groups");
    let group = col
        .find_one(doc! { "invite_code": &code, "is_disbanded": { "$ne": true } })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy nhóm kín với mã mời này."))?;

    // Strict RBAC check BEFORE disclosing or joining!
    validate_group_kind_for_role(&group.kind, auth.user.role)?;

    if group.is_locked {
        return Err(AppError::forbidden(
            "GROUP_LOCKED",
            "Nhóm kín này hiện đang bị khóa.",
        ));
    }
    if group.member_ids.iter().any(|id| id == &auth.user.id) {
        return Ok(Json(json!({
            "ok": true,
            "status": "joined",
            "group": group,
            "message": "Bạn đã là thành viên của nhóm này.",
        })));
    }
    if group.members.len() >= group.max_members as usize {
        return Err(AppError::validation(
            "GROUP_FULL",
            format!("Nhóm đã đạt sĩ số tối đa ({} thành viên).", group.max_members),
        ));
    }

    let now = now_iso();
    if group.join_policy == "auto" {
        let entry = GroupMemberEntry {
            user_id: auth.user.id.clone(),
            full_name: auth.user.full_name.clone(),
            username: auth.user.username.clone(),
            system_role: auth.user.role.as_str().to_string(),
            group_role: "member".to_string(),
            joined_at: now.clone(),
            weekly_points: 0,
            contributed_mlc: 0,
        };
        let bson_entry = to_bson(&entry).map_err(|_| AppError::internal("Lỗi mã hóa thành viên."))?;
        col.update_one(
            doc! { "id": &group.id },
            doc! {
                "$push": { "members": bson_entry },
                "$addToSet": { "member_ids": &auth.user.id },
                "$set": { "updated_at": &now },
            },
        )
        .await?;
        let updated = load_group(&db, &group.id).await?;
        return Ok(Json(json!({
            "ok": true,
            "status": "joined",
            "group": updated,
            "message": format!("Đã tham gia nhóm \"{}\" thành công!", updated.name),
        })));
    }

    if group.pending_requests.iter().any(|p| p.user_id == auth.user.id) {
        return Ok(Json(json!({
            "ok": true,
            "status": "pending",
            "message": "Yêu cầu tham gia của bạn đang chờ Trưởng nhóm duyệt.",
        })));
    }

    let pending = GroupPendingEntry {
        user_id: auth.user.id.clone(),
        full_name: auth.user.full_name.clone(),
        username: auth.user.username.clone(),
        system_role: auth.user.role.as_str().to_string(),
        note: req.note.trim().chars().take(160).collect(),
        requested_at: now.clone(),
    };
    let bson_p = to_bson(&pending).map_err(|_| AppError::internal("Lỗi mã hóa yêu cầu."))?;
    col.update_one(
        doc! { "id": &group.id },
        doc! { "$push": { "pending_requests": bson_p }, "$set": { "updated_at": &now } },
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "status": "pending",
        "group_name": group.name,
        "message": format!("Đã gửi yêu cầu tham gia nhóm \"{}\". Chờ Trưởng nhóm duyệt.", group.name),
    })))
}

/// `GET /api/groups/{id}`
pub async fn get_group_detail(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    let my_group_role = check_group_access(&group, &auth.user, false)?;
    Ok(Json(json!({
        "group": group,
        "my_group_role": my_group_role,
    })))
}

#[derive(Deserialize)]
pub struct UpdateGroupSettingsRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub join_policy: Option<String>,
    pub admin_only_chat: Option<bool>,
    pub max_members: Option<u32>,
    #[serde(default)]
    pub rotate_invite_code: Option<bool>,
}

/// `PATCH /api/groups/{id}/settings`
pub async fn update_group_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<UpdateGroupSettingsRequest>,
) -> AppResult<Json<PrivateGroupDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, true)?;

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(n) = req.name.as_deref().map(str::trim).filter(|s| s.len() >= 3) {
        set_doc.insert("name", n.chars().take(80).collect::<String>());
    }
    if let Some(d) = req.description {
        set_doc.insert("description", d.trim().chars().take(300).collect::<String>());
    }
    if let Some(jp) = req.join_policy {
        set_doc.insert(
            "join_policy",
            if jp.eq_ignore_ascii_case("auto") { "auto" } else { "approval" },
        );
    }
    if let Some(aoc) = req.admin_only_chat {
        set_doc.insert("admin_only_chat", aoc);
    }
    if let Some(mm) = req.max_members {
        set_doc.insert("max_members", mm.clamp(2, 60) as i32);
    }
    if req.rotate_invite_code.unwrap_or(false) {
        set_doc.insert("invite_code", generate_short_code(7));
    }

    db.collection::<PrivateGroupDoc>("private_groups")
        .update_one(doc! { "id": &group.id }, doc! { "$set": set_doc })
        .await?;
    Ok(Json(load_group(&db, &group.id).await?))
}

#[derive(Deserialize)]
pub struct MemberManageRequest {
    /// "approve" | "reject" | "kick" | "promote_deputy" | "demote_member"
    pub action: String,
}

/// `POST /api/groups/{id}/members/{user_id}`
pub async fn manage_group_member(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, target_uid)): Path<(String, String)>,
    Json(req): Json<MemberManageRequest>,
) -> AppResult<Json<PrivateGroupDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    let actor_role = check_group_access(&group, &auth.user, true)?;
    let col = db.collection::<PrivateGroupDoc>("private_groups");
    let uid = target_uid.trim();
    let act = req.action.trim().to_ascii_lowercase();
    let now = now_iso();

    match act.as_str() {
        "approve" => {
            let pending = group
                .pending_requests
                .iter()
                .find(|p| p.user_id == uid)
                .cloned()
                .ok_or_else(|| AppError::not_found("Không tìm thấy yêu cầu chờ duyệt."))?;
            let entry = GroupMemberEntry {
                user_id: pending.user_id.clone(),
                full_name: pending.full_name,
                username: pending.username,
                system_role: pending.system_role,
                group_role: "member".to_string(),
                joined_at: now.clone(),
                weekly_points: 0,
                contributed_mlc: 0,
            };
            let bson_e = to_bson(&entry).map_err(|_| AppError::internal("Lỗi mã hóa thành viên."))?;
            col.update_one(
                doc! { "id": &group.id },
                doc! {
                    "$pull": { "pending_requests": { "user_id": uid } },
                    "$push": { "members": bson_e },
                    "$addToSet": { "member_ids": uid },
                    "$set": { "updated_at": &now },
                },
            )
            .await?;
        }
        "reject" => {
            col.update_one(
                doc! { "id": &group.id },
                doc! {
                    "$pull": { "pending_requests": { "user_id": uid } },
                    "$set": { "updated_at": &now },
                },
            )
            .await?;
        }
        "kick" => {
            if uid == group.owner_id {
                return Err(AppError::forbidden("CANNOT_KICK_OWNER", "Không thể mời Trưởng nhóm ra khỏi nhóm."));
            }
            col.update_one(
                doc! { "id": &group.id },
                doc! {
                    "$pull": { "members": { "user_id": uid }, "member_ids": uid },
                    "$set": { "updated_at": &now },
                },
            )
            .await?;
        }
        "promote_deputy" | "demote_member" => {
            if actor_role != "lead" && actor_role != "admin" {
                return Err(AppError::forbidden("LEAD_ONLY", "Chỉ Trưởng nhóm mới có quyền phân cấp Phó nhóm."));
            }
            let next_role = if act == "promote_deputy" { "deputy" } else { "member" };
            col.update_one(
                doc! { "id": &group.id, "members.user_id": uid },
                doc! { "$set": { "members.$.group_role": next_role, "updated_at": &now } },
            )
            .await?;
        }
        _ => {
            return Err(AppError::validation("INVALID_ACTION", "Thao tác quản lý thành viên không hợp lệ."));
        }
    }

    Ok(Json(load_group(&db, &group.id).await?))
}

// =========================================================================
// 2. TEACHER EXAM STUDIO — PRIVATE EXAM VAULT (`teacher_exam_studio`)
// =========================================================================

fn ensure_teacher_studio(group: &PrivateGroupDoc) -> AppResult<()> {
    if group.kind != "teacher_exam_studio" {
        return Err(AppError::forbidden(
            "STUDIO_ONLY",
            "Kho Đề Nháp Mật chỉ dành cho Nhóm Kín Giáo viên (Tổ Chuyên môn Ra đề).",
        ));
    }
    Ok(())
}

/// `GET /api/groups/{id}/drafts`
pub async fn list_group_exam_drafts(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;
    ensure_teacher_studio(&group)?;

    let items = db
        .collection::<GroupExamDraftDoc>("group_exam_drafts")
        .find(doc! { "group_id": &group.id })
        .sort(doc! { "updated_at_ms": -1 })
        .limit(50)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    Ok(Json(json!({ "items": items })))
}

#[derive(Deserialize)]
pub struct CreateGroupDraftRequest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub duration_minutes: Option<u32>,
    #[serde(default)]
    pub questions: Vec<Question>,
}

/// `POST /api/groups/{id}/drafts`
pub async fn create_group_exam_draft(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<CreateGroupDraftRequest>,
) -> AppResult<Json<GroupExamDraftDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;
    ensure_teacher_studio(&group)?;

    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::validation("INVALID_TITLE", "Vui lòng nhập tên đề nháp."));
    }
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut qs = req.questions;
    for q in &mut qs {
        if q.id.trim().is_empty() {
            q.id = Uuid::new_v4().to_string();
        }
    }

    let init_ver = GroupExamVersion {
        version: 1,
        editor_id: auth.user.id.clone(),
        editor_name: auth.user.full_name.clone(),
        summary: "Khởi tạo đề nháp trong Kho Mật".to_string(),
        status: "draft".to_string(),
        question_count: qs.len(),
        questions_snapshot: qs.clone(),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };

    let draft = GroupExamDraftDoc {
        id: Uuid::new_v4().to_string(),
        group_id: group.id,
        title,
        description: req.description.trim().chars().take(400).collect(),
        subject: if req.subject.trim().is_empty() {
            group.subject
        } else {
            req.subject.trim().to_string()
        },
        grade: if req.grade.trim().is_empty() {
            group.grade
        } else {
            req.grade.trim().to_string()
        },
        duration_minutes: req.duration_minutes.unwrap_or(45).clamp(5, 240),
        status: "draft".to_string(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        approved_by: None,
        published_exam_id: None,
        published_share_code: None,
        questions: qs,
        comments: Vec::new(),
        versions: vec![init_ver],
        current_version: 1,
        created_at: now.clone(),
        updated_at: now,
        updated_at_ms: now_ms,
    };

    db.collection::<GroupExamDraftDoc>("group_exam_drafts")
        .insert_one(&draft)
        .await?;
    Ok(Json(draft))
}

#[derive(Deserialize)]
pub struct UpdateGroupDraftRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub duration_minutes: Option<u32>,
    pub questions: Option<Vec<Question>>,
    #[serde(default)]
    pub change_summary: String,
}

/// `PATCH /api/groups/{id}/drafts/{draft_id}` — Updates draft & appends immutable version history entry.
pub async fn update_group_exam_draft(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, draft_id)): Path<(String, String)>,
    Json(req): Json<UpdateGroupDraftRequest>,
) -> AppResult<Json<GroupExamDraftDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;
    ensure_teacher_studio(&group)?;

    let col = db.collection::<GroupExamDraftDoc>("group_exam_drafts");
    let mut draft = col
        .find_one(doc! { "id": draft_id.trim(), "group_id": &group.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề nháp."))?;

    if let Some(t) = req.title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        draft.title = t.to_string();
    }
    if let Some(d) = req.description {
        draft.description = d.trim().chars().take(400).collect();
    }
    if let Some(dm) = req.duration_minutes {
        draft.duration_minutes = dm.clamp(5, 240);
    }
    if let Some(mut qs) = req.questions {
        for q in &mut qs {
            if q.id.trim().is_empty() {
                q.id = Uuid::new_v4().to_string();
            }
        }
        draft.questions = qs;
    }

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let next_ver = draft.current_version.saturating_add(1);
    let summary = if req.change_summary.trim().is_empty() {
        format!("Cập nhật đề ({} câu hỏi)", draft.questions.len())
    } else {
        req.change_summary.trim().chars().take(160).collect()
    };
    let ver = GroupExamVersion {
        version: next_ver,
        editor_id: auth.user.id.clone(),
        editor_name: auth.user.full_name.clone(),
        summary,
        status: draft.status.clone(),
        question_count: draft.questions.len(),
        questions_snapshot: draft.questions.clone(),
        created_at: now.clone(),
        created_at_ms: now_ms,
    };

    let bson_qs = to_bson(&draft.questions).map_err(|_| AppError::internal("Lỗi mã hóa câu hỏi."))?;
    let bson_ver = to_bson(&ver).map_err(|_| AppError::internal("Lỗi mã hóa phiên bản."))?;
    col.update_one(
        doc! { "id": &draft.id },
        doc! {
            "$set": {
                "title": &draft.title,
                "description": &draft.description,
                "duration_minutes": draft.duration_minutes as i32,
                "questions": bson_qs,
                "current_version": next_ver as i32,
                "updated_at": &now,
                "updated_at_ms": now_ms,
            },
            "$push": { "versions": { "$each": [bson_ver], "$slice": -20 } },
        },
    )
    .await?;

    let refreshed = col
        .find_one(doc! { "id": &draft.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề nháp."))?;
    Ok(Json(refreshed))
}

#[derive(Deserialize)]
pub struct AddDraftCommentRequest {
    pub question_id: String,
    pub content: String,
}

/// `POST /api/groups/{id}/drafts/{draft_id}/comments` — Per-question teacher review feedback.
pub async fn add_group_draft_comment(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, draft_id)): Path<(String, String)>,
    Json(req): Json<AddDraftCommentRequest>,
) -> AppResult<Json<GroupExamComment>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;
    ensure_teacher_studio(&group)?;

    let content = req.content.trim().to_string();
    if content.is_empty() {
        return Err(AppError::validation("EMPTY_COMMENT", "Nội dung góp ý không được để trống."));
    }
    let comment = GroupExamComment {
        id: Uuid::new_v4().to_string(),
        question_id: req.question_id.trim().to_string(),
        author_id: auth.user.id.clone(),
        author_name: auth.user.full_name.clone(),
        content: content.chars().take(500).collect(),
        resolved: false,
        created_at: now_iso(),
        created_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    let bson_c = to_bson(&comment).map_err(|_| AppError::internal("Lỗi mã hóa bình luận."))?;
    db.collection::<GroupExamDraftDoc>("group_exam_drafts")
        .update_one(
            doc! { "id": draft_id.trim(), "group_id": &group.id },
            doc! { "$push": { "comments": bson_c }, "$set": { "updated_at": now_iso(), "updated_at_ms": chrono::Utc::now().timestamp_millis() } },
        )
        .await?;
    Ok(Json(comment))
}

#[derive(Deserialize)]
pub struct TransitionDraftStatusRequest {
    /// "draft" | "pending_review" | "approved" | "published"
    pub status: String,
}

/// `POST /api/groups/{id}/drafts/{draft_id}/status` — Workflow transitions & Publish to Exam Room!
pub async fn transition_group_draft_status(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, draft_id)): Path<(String, String)>,
    Json(req): Json<TransitionDraftStatusRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    let my_role = check_group_access(&group, &auth.user, false)?;
    ensure_teacher_studio(&group)?;

    let col = db.collection::<GroupExamDraftDoc>("group_exam_drafts");
    let draft = col
        .find_one(doc! { "id": draft_id.trim(), "group_id": &group.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề nháp."))?;

    let target_status = req.status.trim().to_ascii_lowercase();
    can_transition_draft_status(&draft.status, &target_status, &my_role)?;

    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    let mut published_exam_id = draft.published_exam_id.clone();
    let mut published_share_code = draft.published_share_code.clone();

    if target_status == "published" {
        if draft.questions.is_empty() {
            return Err(AppError::validation(
                "EMPTY_QUESTIONS",
                "Đề thi cần ít nhất 1 câu hỏi trước khi xuất bản ra Phòng thi.",
            ));
        }
        let share_code = generate_short_code(8);
        let exam_id = Uuid::new_v4().to_string();
        let exam = Exam {
            id: exam_id.clone(),
            title: draft.title.clone(),
            description: draft.description.clone(),
            subject: draft.subject.clone(),
            grade: draft.grade.clone(),
            education_level: "THPT".to_string(),
            grade_level: draft.grade.clone(),
            creator_id: auth.user.id.clone(),
            creator_name: format!("{} ({})", auth.user.full_name, group.name),
            class_id: None,
            class_ids: Vec::new(),
            chapter: String::new(),
            difficulty: "medium".to_string(),
            rating_sum: 0,
            rating_count: 0,
            rating_avg: 0.0,
            bookmark_count: 0,
            deleted_at: None,
            deleted_by: None,
            share_code: share_code.clone(),
            share_code_normalized: Some(share_code.to_ascii_lowercase()),
            custom_slug: None,
            allow_clone: true,
            duration_minutes: draft.duration_minutes,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 0,
            is_published: true,
            questions: draft.questions.clone(),
            passages: Vec::new(),
            organization: group.name.clone(),
            school_year: "2026-2027".to_string(),
            original_code: String::new(),
            section_scores: std::collections::BTreeMap::new(),
            schema_version: 2,
            visibility: Visibility::PublicCommunity,
            exam_mode: Default::default(),
            review_policy: Default::default(),
            leaderboard_mode: Default::default(),
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: None,
            available_from: None,
            available_to: None,
            anti_cheat_config: Default::default(),
            shuffle_true_false_items: false,
            scoring_rule: Default::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            bounty_pool: None,
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        db.collection::<Exam>("exams").insert_one(&exam).await?;
        state.cache.invalidate_public_exams().await;
        published_exam_id = Some(exam_id);
        published_share_code = Some(share_code);
    }

    let mut set_doc = doc! {
        "status": &target_status,
        "updated_at": &now,
        "updated_at_ms": now_ms,
    };
    if target_status == "approved" || target_status == "published" {
        set_doc.insert("approved_by", &auth.user.full_name);
    }
    if let Some(ref eid) = published_exam_id {
        set_doc.insert("published_exam_id", eid);
    }
    if let Some(ref sc) = published_share_code {
        set_doc.insert("published_share_code", sc);
    }

    col.update_one(doc! { "id": &draft.id }, doc! { "$set": set_doc })
        .await?;
    let updated = col.find_one(doc! { "id": &draft.id }).await?;

    Ok(Json(json!({
        "ok": true,
        "draft": updated,
        "published_exam_id": published_exam_id,
        "published_share_code": published_share_code,
    })))
}

// =========================================================================
// 3. GROUP REALTIME CHAT, CO-STUDY POMODORO, MINI-QUIZ & MLC UPGRADE SINK
// =========================================================================

/// `GET /api/groups/{id}/messages`
pub async fn list_group_messages(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let mut items = db
        .collection::<GroupMessageDoc>("group_messages")
        .find(doc! { "group_id": &group.id })
        .sort(doc! { "created_at_ms": -1 })
        .limit(80)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    items.reverse();
    Ok(Json(json!({ "items": items })))
}

#[derive(Deserialize)]
pub struct PostGroupMessageRequest {
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
}

/// `POST /api/groups/{id}/messages` — Supports KaTeX + Simulation/Mistake card attachments + realtime push.
pub async fn post_group_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<PostGroupMessageRequest>,
) -> AppResult<Json<GroupMessageDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    let my_role = check_group_access(&group, &auth.user, false)?;

    if group.is_locked && !auth.user.role.is_admin() {
        return Err(AppError::forbidden("GROUP_LOCKED", "Nhóm này hiện đang bị khóa nhắn tin."));
    }
    if group.admin_only_chat && !matches!(my_role.as_str(), "lead" | "deputy" | "admin") {
        return Err(AppError::forbidden(
            "ADMIN_ONLY_CHAT",
            "Nhóm đang bật chế độ chỉ Trưởng/Phó nhóm được gửi tin nhắn.",
        ));
    }
    let now_ms = chrono::Utc::now().timestamp_millis();
    if let Some(until) = auth.user.muted_until_ms {
        if until > now_ms {
            return Err(AppError::forbidden(
                "USER_MUTED",
                "Tài khoản của bạn đang bị tạm cấm nhắn tin.",
            ));
        }
    }

    let (filtered, _) = filter_chat_content(&req.content);
    if filtered.is_empty() && req.attachments.is_empty() {
        return Err(AppError::validation("EMPTY_MESSAGE", "Vui lòng nhập nội dung tin nhắn."));
    }

    let cosmetics = db
        .collection::<UserWalletDoc>("user_wallets")
        .find_one(doc! { "user_id": &auth.user.id })
        .await
        .ok()
        .flatten()
        .map(|w| ChatSenderCosmetics {
            avatar: w.equipped.avatar,
            avatar_frame: w.equipped.avatar_frame,
            title: w.equipped.title,
            badge: w.equipped.badge,
            chat_bubble: w.equipped.chat_bubble,
            custom_avatar_url: w.equipped.custom_avatar_url,
        })
        .unwrap_or_default();

    let msg = GroupMessageDoc {
        id: Uuid::new_v4().to_string(),
        group_id: group.id.clone(),
        sender_id: auth.user.id.clone(),
        sender_name: auth.user.full_name.clone(),
        sender_role: auth.user.role.as_str().to_string(),
        sender_cosmetics: cosmetics,
        content: filtered.chars().take(2000).collect(),
        attachments: req.attachments.into_iter().take(4).collect(),
        is_pinned: false,
        deleted: false,
        deleted_reason: None,
        created_at: now_iso(),
        created_at_ms: now_ms,
    };

    db.collection::<GroupMessageDoc>("group_messages")
        .insert_one(&msg)
        .await?;

    // Award +2 weekly effort points for active discussion
    let _ = db
        .collection::<PrivateGroupDoc>("private_groups")
        .update_one(
            doc! { "id": &group.id, "members.user_id": &auth.user.id },
            doc! { "$inc": { "members.$.weekly_points": 2_i64 } },
        )
        .await;

    state.realtime.push_users(
        &group.member_ids,
        RealtimeEvent::new("group:message", Some(group_ws_channel(&group.id)), json!({ "group_id": group.id, "message": msg })),
    );

    Ok(Json(msg))
}

/// `POST /api/groups/{id}/messages/{msg_id}/pin`
pub async fn pin_group_message(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, msg_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, true)?;

    db.collection::<GroupMessageDoc>("group_messages")
        .update_many(doc! { "group_id": &group.id, "is_pinned": true }, doc! { "$set": { "is_pinned": false } })
        .await?;
    db.collection::<GroupMessageDoc>("group_messages")
        .update_one(doc! { "id": msg_id.trim(), "group_id": &group.id }, doc! { "$set": { "is_pinned": true } })
        .await?;
    db.collection::<PrivateGroupDoc>("private_groups")
        .update_one(doc! { "id": &group.id }, doc! { "$set": { "pinned_message_id": msg_id.trim() } })
        .await?;

    Ok(Json(json!({ "ok": true, "pinned_message_id": msg_id })))
}

#[derive(Deserialize)]
pub struct GroupPomodoroActionRequest {
    /// "start" | "join" | "leave" | "stop" | "complete"
    pub action: String,
    #[serde(default)]
    pub duration_minutes: Option<u32>,
    #[serde(default)]
    pub topic: Option<String>,
}

/// `POST /api/groups/{id}/pomodoro` — Synced Co-Study Pomodoro Room.
pub async fn group_pomodoro_action(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<GroupPomodoroActionRequest>,
) -> AppResult<Json<GroupPomodoroState>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let mut pomo = group.pomodoro.clone();
    let now_ms = chrono::Utc::now().timestamp_millis();
    match req.action.trim().to_ascii_lowercase().as_str() {
        "start" => {
            let mins = req.duration_minutes.unwrap_or(25).clamp(5, 90);
            pomo.active = true;
            pomo.phase = "focus".to_string();
            pomo.duration_minutes = mins;
            pomo.started_at_ms = now_ms;
            pomo.ends_at_ms = now_ms + (mins as i64) * 60 * 1000;
            pomo.host_user_id = Some(auth.user.id.clone());
            pomo.host_name = Some(auth.user.full_name.clone());
            pomo.topic = req
                .topic
                .unwrap_or_else(|| "Phiên học tập trung cùng nhóm".to_string())
                .trim()
                .chars()
                .take(120)
                .collect();
            if !pomo.participant_ids.contains(&auth.user.id) {
                pomo.participant_ids.push(auth.user.id.clone());
            }
        }
        "join" => {
            if !pomo.participant_ids.contains(&auth.user.id) {
                pomo.participant_ids.push(auth.user.id.clone());
            }
        }
        "leave" => {
            pomo.participant_ids.retain(|id| id != &auth.user.id);
        }
        "complete" => {
            pomo.active = false;
            pomo.phase = "break".to_string();
            // Award +25 weekly effort points to all participating members
            for pid in &pomo.participant_ids {
                let _ = db
                    .collection::<PrivateGroupDoc>("private_groups")
                    .update_one(
                        doc! { "id": &group.id, "members.user_id": pid },
                        doc! { "$inc": { "members.$.weekly_points": 25_i64 } },
                    )
                    .await;
            }
        }
        _ => {
            pomo.active = false;
            pomo.phase = "idle".to_string();
            pomo.participant_ids.clear();
        }
    }

    let bson_p = to_bson(&pomo).map_err(|_| AppError::internal("Lỗi mã hóa Pomodoro."))?;
    db.collection::<PrivateGroupDoc>("private_groups")
        .update_one(
            doc! { "id": &group.id },
            doc! { "$set": { "pomodoro": bson_p, "updated_at": now_iso() } },
        )
        .await?;

    state.realtime.push_users(
        &group.member_ids,
        RealtimeEvent::new("group:pomodoro", Some(group_ws_channel(&group.id)), json!({ "group_id": group.id, "pomodoro": pomo })),
    );

    Ok(Json(pomo))
}

/// `GET /api/groups/{id}/mini-quizzes`
pub async fn list_group_mini_quizzes(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let items = db
        .collection::<GroupMiniQuizDoc>("group_mini_quizzes")
        .find(doc! { "group_id": &group.id })
        .sort(doc! { "created_at_ms": -1 })
        .limit(20)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(json!({ "items": items })))
}

#[derive(Deserialize)]
pub struct CreateMiniQuizRequest {
    pub title: String,
    #[serde(default)]
    pub subject: String,
    pub questions: Vec<GroupMiniQuizQuestion>,
}

/// `POST /api/groups/{id}/mini-quizzes`
pub async fn create_group_mini_quiz(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<CreateMiniQuizRequest>,
) -> AppResult<Json<GroupMiniQuizDoc>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    if req.questions.is_empty() || req.questions.len() > 15 {
        return Err(AppError::validation(
            "INVALID_QUIZ",
            "Đố nhanh nhóm cần từ 1 đến 15 câu hỏi.",
        ));
    }
    let mut qs = req.questions;
    for q in &mut qs {
        if q.id.trim().is_empty() {
            q.id = Uuid::new_v4().to_string();
        }
    }
    let quiz = GroupMiniQuizDoc {
        id: Uuid::new_v4().to_string(),
        group_id: group.id.clone(),
        title: req.title.trim().chars().take(100).collect(),
        subject: req.subject.trim().to_string(),
        creator_id: auth.user.id.clone(),
        creator_name: auth.user.full_name.clone(),
        questions: qs,
        attempts: Vec::new(),
        is_active: true,
        created_at: now_iso(),
        created_at_ms: chrono::Utc::now().timestamp_millis(),
    };
    db.collection::<GroupMiniQuizDoc>("group_mini_quizzes")
        .insert_one(&quiz)
        .await?;
    Ok(Json(quiz))
}

#[derive(Deserialize)]
pub struct SubmitMiniQuizRequest {
    /// Selected option indices matching `quiz.questions` order.
    pub answers: Vec<Option<usize>>,
    #[serde(default)]
    pub duration_sec: u32,
}

/// `POST /api/groups/{id}/mini-quizzes/{quiz_id}/submit`
pub async fn submit_group_mini_quiz(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((group_id, quiz_id)): Path<(String, String)>,
    Json(req): Json<SubmitMiniQuizRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let col = db.collection::<GroupMiniQuizDoc>("group_mini_quizzes");
    let quiz = col
        .find_one(doc! { "id": quiz_id.trim(), "group_id": &group.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài đố nhanh."))?;

    let mut score = 0u32;
    let total = quiz.questions.len() as u32;
    for (idx, q) in quiz.questions.iter().enumerate() {
        if req.answers.get(idx).copied().flatten() == Some(q.correct_index) {
            score += 1;
        }
    }

    let attempt = GroupMiniQuizAttempt {
        user_id: auth.user.id.clone(),
        user_name: auth.user.full_name.clone(),
        score,
        total,
        duration_sec: req.duration_sec.max(1),
        submitted_at: now_iso(),
    };
    let bson_att = to_bson(&attempt).map_err(|_| AppError::internal("Lỗi mã hóa kết quả."))?;
    col.update_one(
        doc! { "id": &quiz.id },
        doc! { "$push": { "attempts": bson_att } },
    )
    .await?;

    let earned_pts = (score as i64) * 10 + 5;
    let _ = db
        .collection::<PrivateGroupDoc>("private_groups")
        .update_one(
            doc! { "id": &group.id, "members.user_id": &auth.user.id },
            doc! { "$inc": { "members.$.weekly_points": earned_pts } },
        )
        .await;

    Ok(Json(json!({
        "ok": true,
        "score": score,
        "total": total,
        "earned_weekly_points": earned_pts,
        "attempt": attempt,
    })))
}

/// `GET /api/groups/{id}/leaderboard` — Weekly effort leaderboard for this private group.
pub async fn get_group_leaderboard(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let mut ranked = group.members;
    ranked.sort_by(|a, b| {
        b.weekly_points
            .cmp(&a.weekly_points)
            .then_with(|| b.contributed_mlc.cmp(&a.contributed_mlc))
    });
    Ok(Json(json!({
        "group_id": group.id,
        "space_level": group.space_level,
        "space_mlc_pool": group.space_mlc_pool,
        "items": ranked,
    })))
}

#[derive(Deserialize)]
pub struct ContributeGroupMlcRequest {
    pub amount_mlc: i64,
}

/// `POST /api/groups/{id}/contribute` — Hard Sink: burns MLC to upgrade the group's study space level!
pub async fn contribute_group_space(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(group_id): Path<String>,
    Json(req): Json<ContributeGroupMlcRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if !(50..=5_000).contains(&req.amount_mlc) {
        return Err(AppError::validation(
            "INVALID_AMOUNT",
            "Mức đóng góp nâng cấp không gian nhóm phải từ 50 đến 5.000 MLC.",
        ));
    }
    let db = state.db.get().await?;
    let group = load_group(&db, &group_id).await?;
    check_group_access(&group, &auth.user, false)?;

    let outcome = run_mlc_transaction(
        &db,
        MlcTxSpec {
            user_id: auth.user.id.clone(),
            idempotency_key: format!("group_upgrade:{}:{}:{}", group.id, auth.user.id, Uuid::new_v4()),
            kind: "group_space_upgrade".to_string(),
            delta_mlc: -req.amount_mlc,
            flow_type: Some("sink".to_string()),
            metadata: json!({ "group_id": group.id, "group_name": group.name }),
            ..Default::default()
        },
    )
    .await?;

    let new_pool = group.space_mlc_pool + req.amount_mlc;
    let new_level = (1 + (new_pool / 500) as u32).clamp(1, 20);
    db.collection::<PrivateGroupDoc>("private_groups")
        .update_one(
            doc! { "id": &group.id, "members.user_id": &auth.user.id },
            doc! {
                "$set": {
                    "space_mlc_pool": new_pool,
                    "space_level": new_level as i32,
                    "updated_at": now_iso(),
                },
                "$inc": {
                    "members.$.contributed_mlc": req.amount_mlc,
                    "members.$.weekly_points": (req.amount_mlc / 10).max(5),
                }
            },
        )
        .await?;

    state.realtime.push_user(
        &auth.user.id,
        RealtimeEvent::new(
            "wallet:updated",
            None,
            build_wallet_ws_patch(&outcome.wallet, "group_space_upgrade", &[]),
        ),
    );

    Ok(Json(json!({
        "ok": true,
        "space_level": new_level,
        "space_mlc_pool": new_pool,
        "wallet": outcome.wallet,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_user(id: &str, role: Role) -> User {
        User {
            id: id.into(),
            username: id.into(),
            email: format!("{id}@test.vn"),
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
        }
    }

    fn mk_group(kind: &str, owner_id: &str, members: Vec<(&str, &str)>) -> PrivateGroupDoc {
        PrivateGroupDoc {
            id: "g1".into(),
            kind: kind.into(),
            name: "Tổ Toán 12".into(),
            description: String::new(),
            subject: "Toán học".into(),
            grade: "12".into(),
            invite_code: "ABC1234".into(),
            join_policy: "approval".into(),
            max_members: 30,
            owner_id: owner_id.into(),
            owner_name: owner_id.into(),
            member_ids: members.iter().map(|(id, _)| (*id).into()).collect(),
            members: members
                .into_iter()
                .map(|(id, gr)| GroupMemberEntry {
                    user_id: id.into(),
                    full_name: id.into(),
                    username: id.into(),
                    system_role: "TEACHER".into(),
                    group_role: gr.into(),
                    joined_at: now_iso(),
                    weekly_points: 0,
                    contributed_mlc: 0,
                })
                .collect(),
            pending_requests: vec![],
            admin_only_chat: false,
            is_locked: false,
            is_disbanded: false,
            pinned_message_id: None,
            space_level: 1,
            space_mlc_pool: 0,
            pomodoro: GroupPomodoroState::default(),
            created_at: now_iso(),
            updated_at: now_iso(),
            created_at_ms: 1,
        }
    }

    #[test]
    fn student_strictly_blocked_from_teacher_exam_studio_rbac() {
        let student = mk_user("stu1", Role::Student);
        let teacher_lead = mk_user("gv1", Role::Teacher);
        let teacher_editor = mk_user("gv2", Role::Teacher);
        let teacher_outsider = mk_user("gv3", Role::Teacher);
        let admin = mk_user("adm1", Role::Admin);

        // Student cannot create or join a teacher_exam_studio
        assert!(validate_group_kind_for_role("teacher_exam_studio", Role::Student).is_err());
        assert!(validate_group_kind_for_role("teacher_exam_studio", Role::Teacher).is_ok());
        assert!(validate_group_kind_for_role("student_study_group", Role::Student).is_ok());

        let studio = mk_group(
            "teacher_exam_studio",
            "gv1",
            vec![("gv1", "lead"), ("gv2", "member"), ("stu1", "member")],
        );
        // Even if somehow listed, student is strictly blocked from teacher_exam_studio
        assert!(check_group_access(&studio, &student, false).is_err());
        // Outsider teacher is blocked
        assert!(check_group_access(&studio, &teacher_outsider, false).is_err());
        // Member teacher can read/edit drafts, NOT manager actions
        assert_eq!(check_group_access(&studio, &teacher_editor, false).unwrap(), "member");
        assert!(check_group_access(&studio, &teacher_editor, true).is_err());
        // Lead teacher & Admin pass full access
        assert_eq!(check_group_access(&studio, &teacher_lead, true).unwrap(), "lead");
        assert_eq!(check_group_access(&studio, &admin, true).unwrap(), "admin");

        // Workflow approval requires lead/deputy/admin
        assert!(can_transition_draft_status("draft", "pending_review", "member").is_ok());
        assert!(can_transition_draft_status("pending_review", "approved", "member").is_err());
        assert!(can_transition_draft_status("pending_review", "approved", "lead").is_ok());
        assert!(can_transition_draft_status("approved", "published", "lead").is_ok());
    }
}
