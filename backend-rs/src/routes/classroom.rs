use crate::access::{can_manage_exam, can_view_bank};
use crate::auth::{
    generate_share_code_8_12, hash_password, mask_email, normalize_custom_code, normalize_email,
    normalize_username, AuthUser,
};
use crate::error::{AppError, AppResult};
use crate::gemini::{wrap_untrusted_input, ModelTier};
use crate::matching::extract_keywords;
use crate::models::{
    now_iso, AssignmentKind, ClassAssignment, ClassAttachment, ClassJoinMode, ClassPost,
    ClassPostKind, ClassSubmission, ClassSubmissionStatus, Classroom, Exam, InteractiveLesson,
    LessonBlock, MindmapNode, NotificationItem, NotificationKind, PostAcknowledgement,
    PostComment, QuestionBank, QuestionBankItem, Role, RubricCriterion, Submission, User,
    UserPublic, Visibility,
};
use crate::routes::exams::unique_share_code;
use crate::routes::learning::sanitize_mindmap_tree;
use crate::scoring::{centi_to_points, points_to_centi};
use crate::state::AppState;
use crate::worker::{infer_education_level, ArchiveAssetPayload, BgJob};
use axum::extract::{Multipart, Path, Query, State};
use axum::Json;
use calamine::{open_workbook_auto_from_rs, Data, Reader};
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::io::Cursor;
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
    pub name: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub school_year: Option<String>,
    pub is_public: Option<bool>,
    pub join_mode: Option<ClassJoinMode>,
    pub description: Option<String>,
    pub cover_image: Option<String>,
    pub theme_color: Option<String>,
    pub custom_slug: Option<String>,
    pub join_code: Option<String>,
    pub show_leaderboard: Option<bool>,
}

pub async fn update_class_settings(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<UpdateClassSettingsRequest>,
) -> AppResult<Json<Classroom>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
    let col = db.collection::<Classroom>("classes");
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
    if let Some(sy) = req.school_year {
        set_doc.insert("school_year", sy.trim());
    }
    if let Some(is_pub) = req.is_public {
        set_doc.insert("is_public", is_pub);
    }
    if let Some(jm) = req.join_mode {
        if let Ok(b) = mongodb::bson::to_bson(&jm) {
            set_doc.insert("join_mode", b);
        }
    }
    if let Some(desc) = req.description {
        set_doc.insert("description", desc.trim());
    }
    if let Some(cover) = req.cover_image {
        let trimmed = cover.trim();
        if trimmed.is_empty() {
            set_doc.insert("cover_image", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("cover_image", trimmed);
        }
    }
    if let Some(color) = req.theme_color {
        let trimmed = color.trim();
        if trimmed.is_empty() {
            set_doc.insert("theme_color", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("theme_color", trimmed);
        }
    }
    if let Some(show_lb) = req.show_leaderboard {
        set_doc.insert("show_leaderboard", show_lb);
    }
    if let Some(raw_code) = req.custom_slug.or(req.join_code) {
        let trimmed = raw_code.trim();
        if !trimmed.is_empty() {
            let normalized = normalize_custom_code(trimmed)
                .map_err(|msg| AppError::validation("INVALID_CLASS_CODE", msg))?;
            let clash = col
                .find_one(doc! {
                    "id": { "$ne": &class_id },
                    "$or": [
                        { "join_code_normalized": &normalized },
                        { "join_code": normalized.to_ascii_uppercase() },
                        { "join_code": &normalized },
                        { "custom_slug": &normalized }
                    ]
                })
                .await?;
            if clash.is_some() {
                return Err(AppError::conflict(format!(
                    "Mã lớp '{normalized}' đã được lớp khác sử dụng."
                )));
            }
            set_doc.insert("join_code", &normalized);
            set_doc.insert("join_code_normalized", &normalized);
            set_doc.insert("custom_slug", &normalized);
        }
    }
    col.update_one(doc! { "id": &class_id }, doc! { "$set": set_doc }).await?;
    state.cache.invalidate_public_classes().await;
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
    let mut found_code: Option<String> = None;
    for _ in 0..16 {
        let candidate = generate_share_code_8_12(10);
        let norm = candidate.to_ascii_lowercase();
        let clash = col
            .find_one(doc! {
                "$or": [
                    { "join_code": &candidate },
                    { "join_code_normalized": &norm },
                    { "custom_slug": &norm }
                ]
            })
            .await?;
        if clash.is_none() {
            found_code = Some(candidate);
            break;
        }
    }
    let code = found_code.ok_or_else(|| {
        AppError::internal("Không thể sinh mã lớp mới duy nhất sau nhiều lần thử. Vui lòng thử lại.")
    })?;
    let norm = code.to_ascii_lowercase();
    col.update_one(
        doc! { "id": &class_id },
        doc! {
            "$set": {
                "join_code": &code,
                "join_code_normalized": &norm,
                "custom_slug": mongodb::bson::Bson::Null,
                "updated_at": now_iso()
            }
        },
    )
    .await?;
    Ok(Json(json!({ "ok": true, "join_code": code, "join_code_normalized": norm })))
}

#[derive(Deserialize)]
pub struct CheckClassCodeQuery {
    pub code: String,
    pub exclude_id: Option<String>,
}

/// `GET /api/classes/check-code?code=...&exclude_id=...`
pub async fn check_class_code(
    State(state): State<AppState>,
    Query(q): Query<CheckClassCodeQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let normalized = match normalize_custom_code(&q.code) {
        Ok(n) => n,
        Err(msg) => {
            return Ok(Json(json!({
                "available": false,
                "normalized": "",
                "error": msg,
                "suggestions": [
                    generate_share_code_8_12(10).to_ascii_lowercase(),
                    generate_share_code_8_12(10).to_ascii_lowercase(),
                    generate_share_code_8_12(10).to_ascii_lowercase(),
                ]
            })));
        }
    };

    let db = state.db.get().await?;
    let col = db.collection::<Classroom>("classes");
    let mut filter = doc! {
        "$or": [
            { "join_code_normalized": &normalized },
            { "join_code": normalized.to_ascii_uppercase() },
            { "join_code": &normalized },
            { "custom_slug": &normalized }
        ]
    };
    if let Some(ex) = q.exclude_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("id", doc! { "$ne": ex });
    }
    let available = col.find_one(filter).await?.is_none();
    let suggestions = if available {
        vec![]
    } else {
        vec![
            format!("{normalized}-{}", generate_share_code_8_12(8)[..4].to_ascii_lowercase()),
            format!("{normalized}-2026"),
            format!("{normalized}-{}", generate_share_code_8_12(8)[..4].to_ascii_lowercase()),
        ]
    };

    Ok(Json(json!({
        "available": available,
        "normalized": normalized,
        "suggestions": suggestions,
    })))
}

#[derive(Deserialize)]
pub struct SearchStudentsQuery {
    #[serde(default)]
    pub q: String,
    pub limit: Option<i64>,
}

/// `GET /api/classes/search-students?q=...` — returns safe public profile (masked email, never password hash).
pub async fn search_students(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<SearchStudentsQuery>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    auth.require_teacher_or_admin()?;
    let query = q.q.trim();
    if query.len() < 2 {
        return Ok(Json(vec![]));
    }
    let db = state.db.get().await?;
    let esc = regex::escape(query);
    let lim = q.limit.unwrap_or(20).clamp(1, 50);
    let found = db
        .collection::<User>("users")
        .find(doc! {
            "role": "STUDENT",
            "is_active": true,
            "$or": [
                { "username": { "$regex": &esc, "$options": "i" } },
                { "full_name": { "$regex": &esc, "$options": "i" } },
                { "email": { "$regex": &esc, "$options": "i" } }
            ]
        })
        .sort(doc! { "full_name": 1 })
        .limit(lim)
        .await?
        .try_collect::<Vec<User>>()
        .await?;

    let rows: Vec<serde_json::Value> = found
        .into_iter()
        .map(|u| {
            json!({
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "email_masked": if u.email.trim().is_empty() { String::new() } else { mask_email(&u.email) },
                "grade_level": u.grade_level,
                "education_level": u.education_level,
            })
        })
        .collect();
    Ok(Json(rows))
}

#[derive(Deserialize)]
pub struct AddStudentByIdentifierRequest {
    pub identifier: String,
    #[serde(default)]
    pub message: Option<String>,
}

/// `POST /api/classes/{id}/add-student` & `POST /api/classes/{id}/students` —
/// Enforces Two-Way Consent: NEVER force-adds a user; creates a `PENDING_INVITEE` invite
/// in `membership_requests` and notifies the invitee via Notification + WS `community:request_created`.
pub async fn add_student_by_identifier(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    Json(req): Json<AddStudentByIdentifierRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let (request, invitee) = crate::routes::community::create_invite_inner(
        &state,
        &db,
        &auth.user,
        "CLASS",
        &class_id,
        &req.identifier,
        req.message,
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "invited": true,
        "added": false,
        "already_member": false,
        "request": request,
        "student": UserPublic::from(invitee),
    })))
}

#[derive(Debug, Clone)]
struct ImportedStudentRow {
    username: String,
    full_name: String,
    email: String,
    grade_level: String,
}

fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        match ch {
            '"' => {
                if in_quotes && chars.peek() == Some(&'"') {
                    chars.next();
                    cur.push('"');
                } else {
                    in_quotes = !in_quotes;
                }
            }
            ',' | ';' | '\t' if !in_quotes => {
                fields.push(cur.trim().to_string());
                cur.clear();
            }
            other => cur.push(other),
        }
    }
    fields.push(cur.trim().to_string());
    fields
}

fn parse_student_rows_from_table(table: Vec<Vec<String>>) -> Vec<ImportedStudentRow> {
    if table.is_empty() {
        return vec![];
    }
    // Detect optional header row
    let first_joined = table[0].join(" ").to_ascii_lowercase();
    let has_header = first_joined.contains("username")
        || first_joined.contains("email")
        || first_joined.contains("họ")
        || first_joined.contains("ho ten")
        || first_joined.contains("tên đăng nhập")
        || first_joined.contains("name");

    let (mut col_user, mut col_name, mut col_email, mut col_grade) = (0usize, 1usize, 2usize, 3usize);
    let start_row = if has_header {
        for (i, h) in table[0].iter().enumerate() {
            let hl = crate::matching::normalize_vn(h);
            if hl.contains("username") || hl.contains("dang nhap") || hl.contains("tai khoan") || hl == "ma hs" {
                col_user = i;
            } else if hl.contains("email") || hl.contains("mail") {
                col_email = i;
            } else if hl.contains("ho ten") || hl.contains("ho va ten") || hl.contains("full name") || hl == "ten" {
                col_name = i;
            } else if hl.contains("lop") || hl.contains("grade") || hl.contains("khoi") {
                col_grade = i;
            }
        }
        1
    } else {
        0
    };

    let mut out = Vec::new();
    for row in table.into_iter().skip(start_row) {
        if row.iter().all(|c| c.trim().is_empty()) {
            continue;
        }
        let raw_user = row.get(col_user).map(|s| s.trim()).unwrap_or("");
        let raw_name = row.get(col_name).map(|s| s.trim()).unwrap_or("");
        let raw_email = row.get(col_email).map(|s| s.trim()).unwrap_or("");
        let raw_grade = row.get(col_grade).map(|s| s.trim()).unwrap_or("");

        // Support single-column email/username list gracefully
        let (username, email, full_name) = if row.len() == 1 {
            if raw_user.contains('@') {
                let u = raw_user.split('@').next().unwrap_or(raw_user).to_string();
                (u.clone(), raw_user.to_string(), u)
            } else {
                (raw_user.to_string(), String::new(), raw_user.to_string())
            }
        } else {
            let u = if !raw_user.is_empty() {
                raw_user.to_string()
            } else if !raw_email.is_empty() && raw_email.contains('@') {
                raw_email.split('@').next().unwrap_or("").to_string()
            } else if !raw_name.is_empty() {
                crate::matching::normalize_vn(raw_name).replace(' ', "_")
            } else {
                String::new()
            };
            let n = if !raw_name.is_empty() {
                raw_name.to_string()
            } else {
                u.clone()
            };
            (u, raw_email.to_string(), n)
        };

        if username.trim().is_empty() && email.trim().is_empty() {
            continue;
        }
        out.push(ImportedStudentRow {
            username,
            full_name,
            email,
            grade_level: raw_grade.to_string(),
        });
    }
    out
}

fn parse_students_xlsx(bytes: &[u8]) -> AppResult<Vec<ImportedStudentRow>> {
    let cursor = Cursor::new(bytes);
    let mut wb = open_workbook_auto_from_rs(cursor)
        .map_err(|e| AppError::bad_request(format!("Không thể đọc tệp Excel (.xlsx): {e}")))?;
    let sheet_names = wb.sheet_names().to_vec();
    let Some(first_sheet) = sheet_names.first() else {
        return Err(AppError::bad_request("Tệp Excel không có sheet nào."));
    };
    let range = wb
        .worksheet_range(first_sheet)
        .map_err(|e| AppError::bad_request(format!("Không thể đọc dữ liệu sheet: {e}")))?;
    let mut table: Vec<Vec<String>> = Vec::new();
    for row in range.rows() {
        let cells: Vec<String> = row
            .iter()
            .map(|c| match c {
                Data::Empty => String::new(),
                Data::String(s) => s.trim().to_string(),
                Data::Float(f) => {
                    if (f.fract()).abs() < 1e-9 {
                        format!("{}", *f as i64)
                    } else {
                        f.to_string()
                    }
                }
                Data::Int(i) => i.to_string(),
                Data::Bool(b) => b.to_string(),
                other => other.to_string(),
            })
            .collect();
        table.push(cells);
    }
    Ok(parse_student_rows_from_table(table))
}

fn parse_students_csv(bytes: &[u8]) -> Vec<ImportedStudentRow> {
    let text = String::from_utf8_lossy(bytes);
    let cleaned = text.trim_start_matches('\u{feff}');
    let table: Vec<Vec<String>> = cleaned
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(parse_csv_line)
        .collect();
    parse_student_rows_from_table(table)
}

/// `POST /api/classes/{id}/students/import-file`
/// Parses multipart `.xlsx` (via `calamine 0.30`) OR `.csv`, adds existing student accounts or creates new
/// STUDENT accounts with a unique secure random temporary password (zero hardcoded passwords!).
pub async fn import_students_file(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(class_id): Path<String>,
    mut mp: Multipart,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }

    let mut file_bytes: Option<Vec<u8>> = None;
    let mut file_name = String::new();
    while let Some(field) = mp
        .next_field()
        .await
        .map_err(|e| AppError::bad_request(format!("Lỗi đọc tệp tải lên: {e}")))?
    {
        let name = field.name().unwrap_or("");
        if name == "file" || file_bytes.is_none() {
            file_name = field.file_name().unwrap_or("students.csv").to_string();
            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError::bad_request(format!("Lỗi đọc dữ liệu tệp: {e}")))?;
            if bytes.len() > 5 * 1024 * 1024 {
                return Err(AppError::bad_request("Tệp danh sách vượt quá 5MB."));
            }
            file_bytes = Some(bytes.to_vec());
        }
    }

    let bytes = file_bytes.ok_or_else(|| AppError::bad_request("Vui lòng chọn tệp .xlsx hoặc .csv."))?;
    let lower_name = file_name.to_ascii_lowercase();
    let is_zip_xlsx = bytes.len() >= 4 && &bytes[..4] == b"PK\x03\x04";
    let rows = if lower_name.ends_with(".xlsx") || lower_name.ends_with(".xls") || is_zip_xlsx {
        parse_students_xlsx(&bytes)?
    } else {
        parse_students_csv(&bytes)
    };

    if rows.is_empty() {
        return Err(AppError::bad_request(
            "Không tìm thấy dữ liệu học sinh hợp lệ trong tệp.",
        ));
    }
    if rows.len() > 300 {
        return Err(AppError::bad_request("Tối đa 300 học sinh mỗi lần nhập tệp."));
    }

    let users_col = db.collection::<User>("users");
    let classes_col = db.collection::<Classroom>("classes");
    let mut imported_count = 0usize;
    let mut invited_count = 0usize;
    let mut skipped: Vec<serde_json::Value> = Vec::new();
    let mut added_students: Vec<serde_json::Value> = Vec::new();
    let mut invited_students: Vec<serde_json::Value> = Vec::new();
    let mut new_student_ids: Vec<String> = Vec::new();
    let mut invited_user_ids: HashSet<String> = HashSet::new();
    let now = now_iso();

    for (idx, row) in rows.into_iter().enumerate() {
        let row_num = idx + 1;
        let uname = normalize_username(&row.username);
        let email = normalize_email(&row.email);

        // Try matching existing student by username or email
        let mut or_conds = Vec::new();
        if !uname.is_empty() {
            or_conds.push(doc! { "username": &uname });
        }
        if !email.is_empty() {
            or_conds.push(doc! { "email": &email });
        }

        if !or_conds.is_empty() {
            if let Ok(Some(existing_user)) = users_col.find_one(doc! { "$or": or_conds }).await {
                if existing_user.role != Role::Student {
                    skipped.push(json!({
                        "row": row_num,
                        "identifier": row.username,
                        "reason": "Tài khoản không phải vai trò Học sinh."
                    }));
                    continue;
                }
                if c.banned_student_ids.iter().any(|id| id == &existing_user.id) {
                    skipped.push(json!({
                        "row": row_num,
                        "identifier": existing_user.username,
                        "reason": "Học sinh đang bị chặn khỏi lớp."
                    }));
                    continue;
                }
                if c.student_ids.iter().any(|id| id == &existing_user.id)
                    || new_student_ids.iter().any(|id| id == &existing_user.id)
                {
                    skipped.push(json!({
                        "row": row_num,
                        "identifier": existing_user.username,
                        "reason": "Đã có trong lớp học."
                    }));
                    continue;
                }
                if !invited_user_ids.insert(existing_user.id.clone()) {
                    skipped.push(json!({
                        "row": row_num,
                        "identifier": existing_user.username,
                        "reason": "Trùng lặp tài khoản trong tệp nhập."
                    }));
                    continue;
                }
                // Two-Way Consent: NEVER silently force-add existing student accounts; send PENDING_INVITEE invite instead!
                let invite_ident = if !existing_user.username.is_empty() {
                    existing_user.username.as_str()
                } else if !existing_user.email.is_empty() {
                    existing_user.email.as_str()
                } else {
                    existing_user.id.as_str()
                };
                match crate::routes::community::create_invite_inner(
                    &state,
                    &db,
                    &auth.user,
                    "CLASS",
                    &c.id,
                    invite_ident,
                    None,
                )
                .await
                {
                    Ok((mreq, _u)) => {
                        invited_count += 1;
                        let item = json!({
                            "id": existing_user.id,
                            "username": existing_user.username,
                            "full_name": existing_user.full_name,
                            "created_new": false,
                            "invited": true,
                            "status": mreq.status,
                            "request_id": mreq.id,
                        });
                        invited_students.push(item.clone());
                        added_students.push(item);
                    }
                    Err(e) => {
                        skipped.push(json!({
                            "row": row_num,
                            "identifier": existing_user.username,
                            "reason": e.to_string(),
                        }));
                    }
                }
                continue;
            }
        }

        // Create new STUDENT account with unique secure random temporary password
        let safe_uname: String = uname
            .chars()
            .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '_' || *ch == '.' || *ch == '-')
            .take(40)
            .collect();
        let final_uname = if safe_uname.len() >= 3 {
            safe_uname
        } else {
            format!("hs_{}", generate_share_code_8_12(8).to_ascii_lowercase())
        };
        let final_uname = if users_col
            .find_one(doc! { "username": &final_uname })
            .await?
            .is_some()
        {
            format!("{}_{}", final_uname, generate_share_code_8_12(8)[..4].to_ascii_lowercase())
        } else {
            final_uname
        };

        let temp_password = format!("ML{}!", generate_share_code_8_12(10));
        let student_id = Uuid::new_v4().to_string();
        let grade = if row.grade_level.trim().is_empty() {
            c.grade.clone()
        } else {
            row.grade_level.clone()
        };
        let edu_level = infer_education_level(&grade, "");
        let new_user = User {
            id: student_id.clone(),
            username: final_uname.clone(),
            email: email.clone(),
            full_name: if row.full_name.trim().is_empty() {
                final_uname.clone()
            } else {
                row.full_name.trim().to_string()
            },
            role: Role::Student,
            password_hash: hash_password(&temp_password)?,
            is_active: true,
            email_verified: false,
            education_level: edu_level,
            grade_level: grade,
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: Vec::new(),
            default_graphics_tier: None,
            token_version: 0,
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        match users_col.insert_one(&new_user).await {
            Ok(_) => {
                new_student_ids.push(student_id.clone());
                imported_count += 1;
                added_students.push(json!({
                    "id": student_id,
                    "username": final_uname,
                    "full_name": new_user.full_name,
                    "created_new": true,
                    "temporary_password": temp_password,
                }));
            }
            Err(e) => {
                skipped.push(json!({
                    "row": row_num,
                    "identifier": final_uname,
                    "reason": format!("Không thể tạo tài khoản: {e}")
                }));
            }
        }
    }

    if !new_student_ids.is_empty() {
        classes_col
            .update_one(
                doc! { "id": &class_id },
                doc! {
                    "$addToSet": { "student_ids": { "$each": &new_student_ids } },
                    "$set": { "updated_at": now }
                },
            )
            .await?;

        push_notifications(
            &db,
            &new_student_ids,
            NotificationKind::ClassJoinApproved,
            &format!("Chào mừng đến với lớp {}", c.name),
            &format!("Giáo viên {} đã thêm bạn vào danh sách lớp.", auth.user.full_name),
            Some(format!("/classes/{}", c.id)),
        )
        .await;
        state.cache.invalidate_public_classes().await;
    }

    Ok(Json(json!({
        "imported_count": imported_count,
        "invited_count": invited_count,
        "skipped_count": skipped.len(),
        "skipped": skipped,
        "students": added_students,
        "invited_students": invited_students,
    })))
}

/// `POST /api/classes/{id}/students/{student_id}/unban`
pub async fn unban_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! {
                "$pull": { "banned_student_ids": &student_id },
                "$set": { "updated_at": now_iso() }
            },
        )
        .await?;
    state.cache.invalidate_public_classes().await;
    Ok(Json(json!({ "ok": true })))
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
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! {
                "$pull": { "pending_student_ids": &student_id, "banned_student_ids": &student_id },
                "$addToSet": { "student_ids": &student_id },
                "$set": { "updated_at": &now }
            },
        )
        .await?;
    let _ = db
        .collection::<crate::models_v3::MembershipRequestDoc>("membership_requests")
        .update_many(
            doc! {
                "target_kind": "CLASS",
                "target_id": &class_id,
                "user_id": &student_id,
                "status": "PENDING_APPROVAL",
            },
            doc! {
                "$set": {
                    "status": "ACCEPTED",
                    "decided_by": &auth.user.id,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;
    state.realtime.push_user(
        &student_id,
        crate::realtime::RealtimeEvent::new(
            "community:request_updated",
            None,
            json!({ "target_kind": "CLASS", "target_id": class_id, "status": "ACCEPTED" }),
        ),
    );
    state.cache.invalidate_public_classes().await;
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
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
    let now = now_iso();
    let now_ms = chrono::Utc::now().timestamp_millis();
    db.collection::<Classroom>("classes")
        .update_one(
            doc! { "id": &class_id },
            doc! { "$pull": { "pending_student_ids": &student_id }, "$set": { "updated_at": &now } },
        )
        .await?;
    let _ = db
        .collection::<crate::models_v3::MembershipRequestDoc>("membership_requests")
        .update_many(
            doc! {
                "target_kind": "CLASS",
                "target_id": &class_id,
                "user_id": &student_id,
                "status": "PENDING_APPROVAL",
            },
            doc! {
                "$set": {
                    "status": "DECLINED",
                    "decided_by": &auth.user.id,
                    "updated_at": &now,
                    "updated_at_ms": now_ms,
                }
            },
        )
        .await;
    state.realtime.push_user(
        &student_id,
        crate::realtime::RealtimeEvent::new(
            "community:request_updated",
            None,
            json!({ "target_kind": "CLASS", "target_id": class_id, "status": "DECLINED" }),
        ),
    );
    state.cache.invalidate_public_classes().await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn ban_student(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((class_id, student_id)): Path<(String, String)>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db.get().await?;
    let c = load_class_for_manager(&db, &class_id, &auth.user).await?;
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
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
    state.cache.invalidate_public_classes().await;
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
    if c.is_disbanded {
        return Err(AppError::gone(
            "CLASS_DISBANDED",
            "Lớp học này đã giải tán.",
        ));
    }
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

    let mut my_subs: HashMap<String, serde_json::Value> = db
        .collection::<ClassSubmission>("class_submissions")
        .find(doc! { "class_id": &class_id, "student_id": &auth.user.id })
        .await?
        .try_collect::<Vec<_>>()
        .await?
        .into_iter()
        .filter_map(|s| {
            let aid = s.assignment_id.clone();
            serde_json::to_value(s).ok().map(|v| (aid, v))
        })
        .collect();

    // Bug fix from #6: Also include student's Exam submissions in `my_submissions` for Exam assignments!
    let exam_assignments: Vec<(&str, &str)> = visible
        .iter()
        .filter(|a| a.kind == AssignmentKind::Exam)
        .filter_map(|a| a.exam_id.as_deref().map(|eid| (a.id.as_str(), eid)))
        .collect();
    if !exam_assignments.is_empty() {
        let exam_ids: Vec<String> = exam_assignments
            .iter()
            .map(|(_, eid)| (*eid).to_string())
            .collect();
        let esubs = db
            .collection::<Submission>("submissions")
            .find(doc! { "exam_id": { "$in": &exam_ids }, "student_id": &auth.user.id })
            .await?
            .try_collect::<Vec<_>>()
            .await?;
        let mut best_by_exam: HashMap<String, Submission> = HashMap::new();
        for s in esubs {
            let replace = best_by_exam
                .get(&s.exam_id)
                .map(|prev| s.effective_score_centi() > prev.effective_score_centi())
                .unwrap_or(true);
            if replace {
                best_by_exam.insert(s.exam_id.clone(), s);
            }
        }
        for (aid, eid) in exam_assignments {
            if !my_subs.contains_key(aid) {
                if let Some(es) = best_by_exam.get(eid) {
                    my_subs.insert(
                        aid.to_string(),
                        json!({
                            "id": es.id,
                            "class_id": class_id,
                            "assignment_id": aid,
                            "student_id": auth.user.id,
                            "student_name": es.student_name,
                            "status": if es.is_late { "LATE" } else { "GRADED" },
                            "score_centi": es.effective_score_centi(),
                            "max_score_centi": es.max_score_centi.unwrap_or(1000),
                            "score": es.score,
                            "submitted_at": es.submitted_at,
                            "updated_at": es.submitted_at,
                            "exam_submission_id": es.id,
                        }),
                    );
                }
            }
        }
    }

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
        if ex.deleted_at.is_some() {
            return Err(AppError::gone(
                "EXAM_DELETED",
                "Đề thi đã chuyển vào Thùng rác, không thể giao cho lớp.",
            ));
        }
        // Security fix from #6: verify manager actually owns/can access the exam (or it is PublicCommunity without password)
        let allowed_exam = can_manage_exam(&ex, &auth.user)
            || (ex.visibility == Visibility::PublicCommunity && ex.access_password_hash.is_none());
        if !allowed_exam {
            return Err(AppError::forbidden(
                "EXAM_ACCESS_DENIED",
                "Bạn chỉ có thể giao đề thi do mình tạo hoặc đề công khai cộng đồng.",
            ));
        }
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
    // Bug fix from #6: enforce `available_from` open window
    if let Some(open_ms) = crate::access::parse_iso_ms(a.available_from.as_deref()) {
        if now_ms < open_ms {
            return Err(AppError::forbidden(
                "ASSIGNMENT_NOT_OPEN",
                "Bài tập chưa đến thời gian mở nộp. Vui lòng quay lại sau.",
            ));
        }
    }
    // Bug fix from #6: protect already-graded submissions from being overwritten on resubmit
    if let Some(existing_sub) = db
        .collection::<ClassSubmission>("class_submissions")
        .find_one(doc! { "assignment_id": &a.id, "student_id": &auth.user.id })
        .await?
    {
        if existing_sub.status == ClassSubmissionStatus::Graded {
            return Err(AppError::forbidden(
                "ALREADY_GRADED",
                "Bài nộp của bạn đã được giáo viên chấm điểm nên không thể ghi đè.",
            ));
        }
    }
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
        std::slice::from_ref(&sub.student_id),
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
    if src.owner_id != auth.user.id && auth.user.role != Role::Admin && !src.allow_clone {
        return Err(AppError::forbidden(
            "CLONE_FORBIDDEN",
            "Chủ sở hữu ngân hàng câu hỏi này không cho phép nhân bản.",
        ));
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
        grade: src.grade.clone(),
        grade_level: if src.grade_level.is_empty() { src.grade } else { src.grade_level },
        visibility: Visibility::Private,
        share_slug: None,
        share_slug_normalized: None,
        allow_clone: true,
        author_display: auth.user.full_name.clone(),
        clone_count: 0,
        cloned_from_id: Some(src.id.clone()),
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
        db.collection::<QuestionBankItem>("question_bank")
            .insert_many(cloned_items)
            .await?;
    }
    let _ = db
        .collection::<QuestionBank>("question_banks")
        .update_one(
            doc! { "id": &src.id },
            doc! { "$inc": { "clone_count": 1i64 } },
        )
        .await;
    state.cache.invalidate_public_banks().await;
    Ok(Json(forked))
}

/// Strict security boundary for `clone_public_exam`:
/// - Owner (`exam.creator_id == user.id`) and `Role::Admin` may always clone.
/// - Any other caller is ONLY allowed when `visibility == PublicCommunity && allow_clone && access_password_hash.is_none()`.
///   NEVER exposes answer keys of `Private`, `LinkOnly`, `ClassAssigned`, or password-protected exams!
pub fn can_clone_exam(exam: &Exam, user: &User) -> bool {
    if user.role == Role::Admin || exam.creator_id == user.id {
        return true;
    }
    exam.visibility == Visibility::PublicCommunity
        && exam.allow_clone
        && exam.access_password_hash.is_none()
}

pub async fn clone_public_exam(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(exam_id_or_code): Path<String>,
) -> AppResult<Json<Exam>> {
    let db = state.db.get().await?;
    let col = db.collection::<Exam>("exams");
    let raw = exam_id_or_code.trim();
    let norm = normalize_custom_code(raw).unwrap_or_else(|_| raw.to_ascii_lowercase());
    let src = col
        .find_one(doc! {
            "$or": [
                { "id": raw },
                { "share_code": raw.to_ascii_uppercase() },
                { "share_code": raw },
                { "share_code_normalized": &norm },
                { "custom_slug": &norm }
            ]
        })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy đề thi."))?;
    if src.deleted_at.is_some() {
        return Err(AppError::gone(
            "EXAM_DELETED",
            "Đề thi này đã bị xóa, không thể nhân bản.",
        ));
    }
    if !can_clone_exam(&src, &auth.user) {
        return Err(AppError::forbidden(
            "CLONE_FORBIDDEN",
            "Chỉ cho phép nhân bản đề thi công khai cộng đồng (Public, không mật khẩu và bật quyền nhân bản).",
        ));
    }
    let share_code = unique_share_code(&col).await?;
    let share_code_norm = share_code.to_ascii_lowercase();
    let now = now_iso();
    let mut copy = src;
    copy.id = Uuid::new_v4().to_string();
    copy.title = format!("{} (Bản sao)", copy.title);
    copy.creator_id = auth.user.id.clone();
    copy.creator_name = auth.user.full_name.clone();
    copy.class_id = None;
    copy.class_ids = Vec::new();
    copy.deleted_at = None;
    copy.deleted_by = None;
    copy.rating_sum = 0;
    copy.rating_count = 0;
    copy.rating_avg = 0.0;
    copy.bookmark_count = 0;
    copy.share_code = share_code;
    copy.share_code_normalized = Some(share_code_norm);
    copy.custom_slug = None;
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

// =========================================================================
// 7. INTERACTIVE LESSON STUDIO v2.0 API
// =========================================================================

#[derive(Deserialize, Default)]
pub struct ListLessonsQuery {
    pub class_id: Option<String>,
    pub subject: Option<String>,
    pub grade_level: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateLessonRequest {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub blocks: Vec<LessonBlock>,
    #[serde(default)]
    pub assigned_class_ids: Vec<String>,
}

#[derive(Deserialize)]
pub struct UpdateLessonRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub education_level: Option<String>,
    pub grade_level: Option<String>,
    pub subject: Option<String>,
    pub chapter: Option<String>,
    pub blocks: Option<Vec<LessonBlock>>,
    pub assigned_class_ids: Option<Vec<String>>,
}

#[derive(Deserialize)]
pub struct AssignLessonRequest {
    pub class_ids: Vec<String>,
}

#[derive(Deserialize, Default)]
pub struct PublishLessonLibraryRequest {
    #[serde(default)]
    pub anonymous: bool,
}

fn sanitize_lesson_blocks(blocks: Vec<LessonBlock>) -> Vec<LessonBlock> {
    blocks
        .into_iter()
        .take(50)
        .map(|block| match block {
            LessonBlock::MarkdownFormula {
                id,
                title,
                markdown,
                key_formulas,
            } => LessonBlock::MarkdownFormula {
                id: if id.trim().is_empty() { Uuid::new_v4().to_string() } else { id },
                title,
                markdown,
                key_formulas,
            },
            LessonBlock::MindmapTree { id, title, root } => {
                let val = serde_json::to_value(&root).ok();
                let clean_root = sanitize_mindmap_tree(
                    val.as_ref(),
                    title.as_deref().unwrap_or(&root.label),
                    &[],
                );
                LessonBlock::MindmapTree {
                    id: if id.trim().is_empty() { Uuid::new_v4().to_string() } else { id },
                    title,
                    root: clean_root,
                }
            }
            LessonBlock::DataChart {
                id,
                title,
                chart_kind,
                config,
            } => LessonBlock::DataChart {
                id: if id.trim().is_empty() { Uuid::new_v4().to_string() } else { id },
                title,
                chart_kind,
                config,
            },
            LessonBlock::InteractiveModel {
                id,
                title,
                model_kind,
                library_slug,
                html_code,
                model_3d_config,
            } => LessonBlock::InteractiveModel {
                id: if id.trim().is_empty() { Uuid::new_v4().to_string() } else { id },
                title,
                model_kind,
                library_slug,
                html_code: html_code.map(|h| crate::labs::sanitize_virtual_lab_html(&h)),
                model_3d_config,
            },
            LessonBlock::QuickCheck {
                id,
                title,
                questions,
            } => LessonBlock::QuickCheck {
                id: if id.trim().is_empty() { Uuid::new_v4().to_string() } else { id },
                title,
                questions,
            },
        })
        .collect()
}

fn compile_lesson_markdown_and_assets(
    lesson: &InteractiveLesson,
) -> (String, Option<MindmapNode>, Option<serde_json::Value>, String) {
    let mut md_parts: Vec<String> = Vec::new();
    let mut first_mindmap: Option<MindmapNode> = None;
    let mut first_3d: Option<serde_json::Value> = None;
    let mut first_html = String::new();

    if !lesson.description.trim().is_empty() {
        md_parts.push(lesson.description.trim().to_string());
    }
    for block in &lesson.blocks {
        match block {
            LessonBlock::MarkdownFormula {
                title,
                markdown,
                key_formulas,
                ..
            } => {
                if let Some(t) = title.as_deref().filter(|s| !s.trim().is_empty()) {
                    md_parts.push(format!("### {}", t.trim()));
                }
                if !markdown.trim().is_empty() {
                    md_parts.push(markdown.trim().to_string());
                }
                if !key_formulas.is_empty() {
                    let f_lines: Vec<String> = key_formulas
                        .iter()
                        .filter(|f| !f.trim().is_empty())
                        .map(|f| format!("- $${}$$", f.trim().trim_matches('$')))
                        .collect();
                    if !f_lines.is_empty() {
                        md_parts.push(f_lines.join("\n"));
                    }
                }
            }
            LessonBlock::MindmapTree { root, .. } => {
                if first_mindmap.is_none() {
                    first_mindmap = Some(root.clone());
                }
            }
            LessonBlock::InteractiveModel {
                html_code,
                model_3d_config,
                ..
            } => {
                if first_3d.is_none() {
                    first_3d = model_3d_config.clone();
                }
                if first_html.is_empty() {
                    if let Some(ref h) = html_code {
                        first_html = h.clone();
                    }
                }
            }
            LessonBlock::DataChart { title, chart_kind, .. } => {
                if let Some(t) = title.as_deref().filter(|s| !s.trim().is_empty()) {
                    md_parts.push(format!("> Biểu đồ tương tác ({chart_kind}): {}", t.trim()));
                }
            }
            LessonBlock::QuickCheck { title, questions, .. } => {
                if !questions.is_empty() {
                    let hdr = title.as_deref().unwrap_or("Câu hỏi kiểm tra nhanh");
                    md_parts.push(format!("### {hdr} ({} câu)", questions.len()));
                }
            }
        }
    }
    (md_parts.join("\n\n"), first_mindmap, first_3d, first_html)
}

/// `GET /api/lessons?class_id=...`
pub async fn list_lessons(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListLessonsQuery>,
) -> AppResult<Json<Vec<InteractiveLesson>>> {
    let db = state.db.get().await?;
    let mut filter = if let Some(cid) = q.class_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        // Verify caller is a member or manager of this class
        let _c = load_class_for_member(&db, cid, &auth.user).await?;
        doc! { "assigned_class_ids": cid }
    } else if auth.user.role == Role::Admin {
        doc! {}
    } else if auth.user.role == Role::Teacher {
        doc! { "author_id": &auth.user.id }
    } else {
        // Student sees lessons assigned to any of their enrolled classes
        let my_class_ids: Vec<String> = db
            .collection::<Classroom>("classes")
            .find(doc! { "student_ids": &auth.user.id })
            .await?
            .try_collect::<Vec<Classroom>>()
            .await?
            .into_iter()
            .map(|c| c.id)
            .collect();
        if my_class_ids.is_empty() {
            return Ok(Json(vec![]));
        }
        doc! { "assigned_class_ids": { "$in": &my_class_ids } }
    };

    if let Some(sub) = q.subject.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("subject", doc! { "$regex": regex::escape(sub), "$options": "i" });
    }
    if let Some(gr) = q.grade_level.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        filter.insert("grade_level", gr);
    }

    let lessons = db
        .collection::<InteractiveLesson>("interactive_lessons")
        .find(filter)
        .sort(doc! { "updated_at": -1 })
        .limit(100)
        .await?
        .try_collect::<Vec<_>>()
        .await?;
    Ok(Json(lessons))
}

/// `POST /api/lessons`
pub async fn create_lesson(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateLessonRequest>,
) -> AppResult<Json<InteractiveLesson>> {
    auth.require_teacher_or_admin()?;
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::bad_request("Tiêu đề bài giảng không được để trống."));
    }
    let db = state.db.get().await?;
    // Verify ownership of any initially assigned classes
    let mut valid_class_ids = Vec::new();
    for cid in req.assigned_class_ids {
        let trimmed = cid.trim();
        if !trimmed.is_empty() && load_class_for_manager(&db, trimmed, &auth.user).await.is_ok() {
            valid_class_ids.push(trimmed.to_string());
        }
    }
    valid_class_ids.sort();
    valid_class_ids.dedup();

    let grade_level = req.grade_level.trim().to_string();
    let education_level = infer_education_level(&grade_level, &req.education_level);
    let now = now_iso();
    let lesson = InteractiveLesson {
        id: Uuid::new_v4().to_string(),
        author_id: auth.user.id.clone(),
        author_name: auth.user.full_name.clone(),
        title,
        description: req.description.trim().to_string(),
        education_level,
        grade_level,
        subject: req.subject.trim().to_string(),
        chapter: req.chapter.trim().to_string(),
        blocks: sanitize_lesson_blocks(req.blocks),
        assigned_class_ids: valid_class_ids,
        published_library_id: None,
        anonymous_publish: false,
        created_at: now.clone(),
        updated_at: now,
    };

    db.collection::<InteractiveLesson>("interactive_lessons")
        .insert_one(&lesson)
        .await?;
    Ok(Json(lesson))
}

/// `GET /api/lessons/{id}`
pub async fn get_lesson(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<InteractiveLesson>> {
    let db = state.db.get().await?;
    let lesson = db
        .collection::<InteractiveLesson>("interactive_lessons")
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng tương tác."))?;

    let is_author_or_admin = auth.user.role == Role::Admin || lesson.author_id == auth.user.id;
    if !is_author_or_admin {
        // Check if caller is a member of any assigned class
        let mut allowed = false;
        if !lesson.assigned_class_ids.is_empty() {
            let cnt = db
                .collection::<Classroom>("classes")
                .count_documents(doc! {
                    "id": { "$in": &lesson.assigned_class_ids },
                    "$or": [
                        { "student_ids": &auth.user.id },
                        { "teacher_id": &auth.user.id },
                        { "co_teacher_ids": &auth.user.id }
                    ]
                })
                .await?;
            allowed = cnt > 0;
        }
        if !allowed {
            return Err(AppError::forbidden(
                "LESSON_FORBIDDEN",
                "Bạn không có quyền xem bài giảng này.",
            ));
        }
    }

    Ok(Json(lesson))
}

/// `PATCH /api/lessons/{id}`
pub async fn update_lesson(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateLessonRequest>,
) -> AppResult<Json<InteractiveLesson>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<InteractiveLesson>("interactive_lessons");
    let existing = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng tương tác."))?;

    if existing.author_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền chỉnh sửa bài giảng này.",
        ));
    }

    let mut set_doc = doc! { "updated_at": now_iso() };
    if let Some(t) = req.title {
        let trimmed = t.trim();
        if !trimmed.is_empty() {
            set_doc.insert("title", trimmed);
        }
    }
    if let Some(d) = req.description {
        set_doc.insert("description", d.trim());
    }
    let next_grade = req
        .grade_level
        .as_deref()
        .map(str::trim)
        .unwrap_or(&existing.grade_level)
        .to_string();
    if req.grade_level.is_some() {
        set_doc.insert("grade_level", &next_grade);
    }
    if let Some(el) = req.education_level {
        set_doc.insert("education_level", infer_education_level(&next_grade, &el));
    }
    if let Some(sub) = req.subject {
        set_doc.insert("subject", sub.trim());
    }
    if let Some(ch) = req.chapter {
        set_doc.insert("chapter", ch.trim());
    }
    if let Some(blocks) = req.blocks {
        let clean = sanitize_lesson_blocks(blocks);
        if let Ok(b) = mongodb::bson::to_bson(&clean) {
            set_doc.insert("blocks", b);
        }
    }
    if let Some(cids) = req.assigned_class_ids {
        let mut valid = Vec::new();
        for cid in cids {
            let trimmed = cid.trim();
            if !trimmed.is_empty() && load_class_for_manager(&db, trimmed, &auth.user).await.is_ok() {
                valid.push(trimmed.to_string());
            }
        }
        valid.sort();
        valid.dedup();
        set_doc.insert("assigned_class_ids", valid);
    }

    col.update_one(doc! { "id": &existing.id }, doc! { "$set": set_doc })
        .await?;
    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng."))?;
    Ok(Json(updated))
}

/// `DELETE /api/lessons/{id}`
pub async fn delete_lesson(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<InteractiveLesson>("interactive_lessons");
    let existing = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng tương tác."))?;
    if existing.author_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền xóa bài giảng này.",
        ));
    }
    col.delete_one(doc! { "id": &existing.id }).await?;
    Ok(Json(json!({ "ok": true })))
}

/// `POST /api/lessons/{id}/assign` `{ class_ids }`
pub async fn assign_lesson_to_classes(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<AssignLessonRequest>,
) -> AppResult<Json<InteractiveLesson>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<InteractiveLesson>("interactive_lessons");
    let existing = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng tương tác."))?;
    if existing.author_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền giao bài giảng này.",
        ));
    }

    let mut valid_ids: Vec<String> = Vec::new();
    let mut notify_classes: Vec<Classroom> = Vec::new();
    for cid in req.class_ids {
        let trimmed = cid.trim();
        if trimmed.is_empty() {
            continue;
        }
        let c = load_class_for_manager(&db, trimmed, &auth.user).await?;
        valid_ids.push(c.id.clone());
        if !existing.assigned_class_ids.contains(&c.id) {
            notify_classes.push(c);
        }
    }
    valid_ids.sort();
    valid_ids.dedup();

    col.update_one(
        doc! { "id": &existing.id },
        doc! {
            "$set": {
                "assigned_class_ids": &valid_ids,
                "updated_at": now_iso()
            }
        },
    )
    .await?;

    for c in notify_classes {
        push_notifications(
            &db,
            &c.student_ids,
            NotificationKind::Announcement,
            &format!("[{}] Bài giảng tương tác mới: {}", c.name, existing.title),
            "Giáo viên vừa giao một bài giảng tương tác mới cho lớp của bạn.",
            Some(format!("/classes/{}", c.id)),
        )
        .await;
    }

    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng."))?;
    Ok(Json(updated))
}

/// `POST /api/lessons/{id}/publish-library` `{ anonymous?: bool }`
/// Publishes an Interactive Lesson into the Knowledge Flywheel `shared_library` via background worker,
/// honoring the teacher's `anonymous` author toggle.
pub async fn publish_lesson_to_library(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    body: Option<Json<PublishLessonLibraryRequest>>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    let req = body.map(|b| b.0).unwrap_or_default();
    let db = state.db.get().await?;
    let col = db.collection::<InteractiveLesson>("interactive_lessons");
    let lesson = col
        .find_one(doc! { "id": id.trim() })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy bài giảng tương tác."))?;

    if lesson.author_id != auth.user.id && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Bạn không có quyền xuất bản bài giảng này lên Thư viện.",
        ));
    }

    let (compiled_md, mindmap_tree, model_3d_config, html_code) =
        compile_lesson_markdown_and_assets(&lesson);
    let content_md = if compiled_md.trim().is_empty() {
        format!("# {}\n\nBài giảng tương tác từ MetaLearn AI.", lesson.title)
    } else {
        compiled_md
    };

    let subject = if lesson.subject.trim().is_empty() {
        "Tổng hợp".to_string()
    } else {
        lesson.subject.clone()
    };
    let edu_level = infer_education_level(&lesson.grade_level, &lesson.education_level);
    let content_type = if model_3d_config.is_some() {
        "model_2d_3d".to_string()
    } else {
        "interactive_lesson".to_string()
    };

    state.worker.try_send(BgJob::ArchiveLibraryAsset(Box::new(ArchiveAssetPayload {
        title: lesson.title.clone(),
        asset_type: "LESSON".to_string(),
        subject: subject.clone(),
        grade_level: lesson.grade_level.clone(),
        education_level: edu_level,
        chapter: lesson.chapter.clone(),
        content_type,
        description: lesson.description.clone(),
        keywords: extract_keywords(&format!(
            "{} {} {} {}",
            lesson.title, subject, lesson.chapter, lesson.description
        )),
        content_markdown: Some(content_md),
        html_content: html_code,
        mindmap_tree,
        model_3d_config,
        anonymous_author: req.anonymous,
        creator_id: Some(auth.user.id.clone()),
        creator_name: auth.user.full_name.clone(),
    })));

    let slug = crate::worker::canonical_archive_slug_checked("LESSON", &lesson.title)
        .unwrap_or_else(|| format!("lesson-{}", &lesson.id[..8.min(lesson.id.len())]));
    col.update_one(
        doc! { "id": &lesson.id },
        doc! {
            "$set": {
                "published_library_id": &slug,
                "anonymous_publish": req.anonymous,
                "updated_at": now_iso()
            }
        },
    )
    .await?;

    Ok(Json(json!({
        "ok": true,
        "queued": true,
        "library_slug": slug,
        "anonymous": req.anonymous,
    })))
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
            email_verified: false,
            education_level: String::new(),
            grade_level: String::new(),
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: Vec::new(),
            default_graphics_tier: None,
            token_version: 0,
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
            join_code_normalized: None,
            custom_slug: None,
            cover_image: None,
            theme_color: None,
            show_leaderboard: true,
            student_ids: vec!["hs1".into()],
            school_year: "2026-2027".into(),
            join_mode: ClassJoinMode::ApprovalRequired,
            co_teacher_ids: vec!["gv2".into()],
            pending_student_ids: vec!["hs2".into()],
            banned_student_ids: vec![],
            is_public: false,
            is_disbanded: false,
            disbanded_at: None,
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

    #[test]
    fn clone_public_exam_security_blocks_link_only_class_assigned_password_and_disallow() {
        let owner = mk_user("gv1", Role::Teacher);
        let student = mk_user("hs1", Role::Student);
        let other_teacher = mk_user("gv2", Role::Teacher);
        let admin = mk_user("adm", Role::Admin);

        let mk_exam = |vis: Visibility, allow_clone: bool, pass_hash: Option<&str>| Exam {
            id: "ex1".into(),
            title: "Đề kiểm tra".into(),
            description: String::new(),
            subject: "Toán".into(),
            grade: "12".into(),
            education_level: "THPT".into(),
            grade_level: "12".into(),
            creator_id: "gv1".into(),
            creator_name: "GV1".into(),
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
            share_code: "EXAM123456".into(),
            share_code_normalized: Some("exam123456".into()),
            custom_slug: None,
            allow_clone,
            duration_minutes: 45,
            shuffle_questions: true,
            shuffle_options: true,
            require_login: false,
            show_result_immediately: true,
            ask_class_name: true,
            max_attempts: 1,
            is_published: true,
            questions: vec![],
            passages: vec![],
            organization: String::new(),
            school_year: String::new(),
            original_code: String::new(),
            section_scores: Default::default(),
            schema_version: 2,
            visibility: vis,
            exam_mode: crate::models::ExamMode::Exam,
            review_policy: crate::models::ReviewPolicy::ImmediateFull,
            leaderboard_mode: crate::models::LeaderboardMode::BestAttempt,
            leaderboard_public: true,
            leaderboard_config: None,
            sub_exam_config: None,
            access_password_hash: pass_hash.map(str::to_string),
            available_from: None,
            available_to: None,
            anti_cheat_config: crate::models::AntiCheatConfig::default(),
            shuffle_true_false_items: false,
            scoring_rule: crate::models::ScoringRule::default(),
            section_scoring: None,
            matrix_id: None,
            parent_exam_id: None,
            sub_exam_code: None,
            dynamic_matrix_enabled: false,
            bounty_pool: None,
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        // 1. LinkOnly exam MUST NEVER be cloneable by students/other teachers (answer-key leak prevention!)
        let link_only = mk_exam(Visibility::LinkOnly, true, None);
        assert!(!can_clone_exam(&link_only, &student));
        assert!(!can_clone_exam(&link_only, &other_teacher));
        assert!(can_clone_exam(&link_only, &owner));
        assert!(can_clone_exam(&link_only, &admin));

        // 2. ClassAssigned exam MUST NEVER be cloneable by students/other teachers
        let class_assigned = mk_exam(Visibility::ClassAssigned, true, None);
        assert!(!can_clone_exam(&class_assigned, &student));
        assert!(!can_clone_exam(&class_assigned, &other_teacher));

        // 3. Password-protected PublicCommunity exam MUST NEVER be cloneable by non-owners
        let pass_protected = mk_exam(Visibility::PublicCommunity, true, Some("$argon2id$hash"));
        assert!(!can_clone_exam(&pass_protected, &student));
        assert!(!can_clone_exam(&pass_protected, &other_teacher));

        // 4. PublicCommunity with allow_clone == false MUST block non-owners
        let no_clone = mk_exam(Visibility::PublicCommunity, false, None);
        assert!(!can_clone_exam(&no_clone, &student));
        assert!(!can_clone_exam(&no_clone, &other_teacher));

        // 5. PublicCommunity + allow_clone == true + NO password -> allowed!
        let public_ok = mk_exam(Visibility::PublicCommunity, true, None);
        assert!(can_clone_exam(&public_ok, &student));
        assert!(can_clone_exam(&public_ok, &other_teacher));
    }

    #[test]
    fn csv_student_import_parser_handles_headers_quotes_and_utf8_bom() {
        let csv = "\u{feff}Tên đăng nhập,Họ và tên,Email,Lớp\n\
                   hs_an,\"Nguyễn Văn An\",an@school.edu.vn,11A1\n\
                   ,Trần Thị Bình,binh@school.edu.vn,11A1\n";
        let rows = parse_students_csv(csv.as_bytes());
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].username, "hs_an");
        assert_eq!(rows[0].full_name, "Nguyễn Văn An");
        assert_eq!(rows[0].email, "an@school.edu.vn");
        assert_eq!(rows[0].grade_level, "11A1");
        assert_eq!(rows[1].username, "binh");
        assert_eq!(rows[1].full_name, "Trần Thị Bình");
    }
}
