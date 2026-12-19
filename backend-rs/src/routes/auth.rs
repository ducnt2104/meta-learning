use crate::access::parse_public_register_role;
use crate::auth::{
    hash_password, normalize_email, normalize_username, sign_jwt, verify_password, AuthUser,
};
use crate::error::{AppError, AppResult};
use crate::models::{
    now_iso, AnswerEntry, LearningPath, QuestionTiming, Role, Submission, User, UserPublic,
};
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct RegisterRequest {
    pub username: String,
    #[serde(default)]
    pub email: String,
    pub password: String,
    pub full_name: String,
    /// Allowed values: `STUDENT` (default) or `TEACHER`. `ADMIN` is strictly rejected with 403.
    #[serde(default)]
    pub role: Option<String>,
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct AuthResponse {
    pub token: String,
    pub user: UserPublic,
}

#[derive(Serialize)]
pub struct MeResponse {
    pub user: UserPublic,
}

#[derive(Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

#[derive(Deserialize)]
pub struct SyncSubmissionInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub exam_id: String,
    #[serde(default)]
    pub attempt_id: Option<String>,
    #[serde(default)]
    pub exam_title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub share_code: String,
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub answers: Vec<AnswerEntry>,
    #[serde(default)]
    pub question_timings: Vec<QuestionTiming>,
    #[serde(default)]
    pub score: Option<f64>,
    #[serde(default)]
    pub correct_count: Option<usize>,
    #[serde(default)]
    pub total_questions: Option<usize>,
    #[serde(default)]
    pub time_spent_seconds: Option<u64>,
    #[serde(default)]
    pub tab_switch_count: Option<u32>,
    #[serde(default)]
    pub is_late: Option<bool>,
    #[serde(default)]
    pub client_id: Option<String>,
    #[serde(default)]
    pub submitted_at: String,
}

#[derive(Deserialize)]
pub struct SyncGuestRequest {
    pub guest_session_id: String,
    #[serde(default)]
    pub learning_paths: Vec<LearningPath>,
    #[serde(default)]
    pub local_submissions: Vec<SyncSubmissionInput>,
}

#[derive(Serialize)]
pub struct SyncGuestResponse {
    pub synced_paths: usize,
    pub synced_submissions: usize,
}

pub async fn register(
    State(state): State<AppState>,
    Json(req): Json<RegisterRequest>,
) -> AppResult<Json<AuthResponse>> {
    let username = normalize_username(&req.username);
    if username.len() < 3 || username.len() > 40 {
        return Err(AppError::validation(
            "INVALID_USERNAME",
            "Tên đăng nhập phải từ 3 đến 40 ký tự.",
        ));
    }
    if !username
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
    {
        return Err(AppError::validation(
            "INVALID_USERNAME",
            "Tên đăng nhập chỉ được chứa chữ cái không dấu, số, dấu '_', '.', '-'.",
        ));
    }
    if req.password.len() < 6 {
        return Err(AppError::validation(
            "WEAK_PASSWORD",
            "Mật khẩu phải có ít nhất 6 ký tự.",
        ));
    }
    let full_name = req.full_name.trim().to_string();
    if full_name.is_empty() {
        return Err(AppError::validation(
            "INVALID_NAME",
            "Vui lòng nhập họ và tên.",
        ));
    }
    let email = normalize_email(&req.email);
    if !email.is_empty() && (!email.contains('@') || !email.contains('.')) {
        return Err(AppError::validation(
            "INVALID_EMAIL",
            "Địa chỉ email không hợp lệ.",
        ));
    }
    let role = parse_public_register_role(req.role.as_deref())?;

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");

    if users.find_one(doc! { "username": &username }).await?.is_some() {
        return Err(AppError::conflict("Tên đăng nhập này đã được sử dụng."));
    }
    if !email.is_empty() && users.find_one(doc! { "email": &email }).await?.is_some() {
        return Err(AppError::conflict("Email này đã được đăng ký."));
    }

    let now = now_iso();
    let user = User {
        id: Uuid::new_v4().to_string(),
        username,
        email,
        full_name,
        // Strictly STUDENT or TEACHER only (ADMIN rejected above with 403)
        role,
        password_hash: hash_password(&req.password)?,
        is_active: true,
        created_at: now.clone(),
        updated_at: now,
    };

    users.insert_one(&user).await?;
    let token = sign_jwt(&user, &state.config.jwt_secret)?;
    Ok(Json(AuthResponse {
        token,
        user: UserPublic::from(user),
    }))
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> AppResult<Json<AuthResponse>> {
    let identifier = req.username.trim().to_ascii_lowercase();
    if identifier.is_empty() || req.password.is_empty() {
        return Err(AppError::bad_request(
            "Vui lòng nhập tên đăng nhập/email và mật khẩu.",
        ));
    }

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");
    let user = users
        .find_one(doc! {
            "$or": [
                { "username": &identifier },
                { "email": &identifier }
            ]
        })
        .await?
        .ok_or_else(|| AppError::unauthorized("Sai tên đăng nhập hoặc mật khẩu."))?;

    if !verify_password(&req.password, &user.password_hash) {
        return Err(AppError::unauthorized("Sai tên đăng nhập hoặc mật khẩu."));
    }
    if !user.is_active {
        return Err(AppError::forbidden(
            "ACCOUNT_DISABLED",
            "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.",
        ));
    }

    let token = sign_jwt(&user, &state.config.jwt_secret)?;
    Ok(Json(AuthResponse {
        token,
        user: UserPublic::from(user),
    }))
}

pub async fn me(auth: AuthUser) -> Json<MeResponse> {
    Json(MeResponse {
        user: UserPublic::from(auth.user),
    })
}

pub async fn change_password(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<ChangePasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    if !verify_password(&req.current_password, &auth.user.password_hash) {
        return Err(AppError::bad_request("Mật khẩu hiện tại không chính xác."));
    }
    if req.new_password.len() < 6 {
        return Err(AppError::validation(
            "WEAK_PASSWORD",
            "Mật khẩu mới phải có ít nhất 6 ký tự.",
        ));
    }

    let db = state.db.get().await?;
    let new_hash = hash_password(&req.new_password)?;
    db.collection::<User>("users")
        .update_one(
            doc! { "id": &auth.user.id },
            doc! { "$set": { "password_hash": new_hash, "updated_at": now_iso() } },
        )
        .await?;

    Ok(Json(serde_json::json!({ "ok": true, "message": "Đổi mật khẩu thành công." })))
}

pub async fn sync_guest(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<SyncGuestRequest>,
) -> AppResult<Json<SyncGuestResponse>> {
    let guest_id = req.guest_session_id.trim().to_string();
    if guest_id.is_empty() || guest_id.len() > 128 {
        return Err(AppError::bad_request("guest_session_id không hợp lệ."));
    }

    let db = state.db.get().await?;
    let paths_col = db.collection::<LearningPath>("learning_paths");
    let subs_col = db.collection::<Submission>("submissions");
    let now = now_iso();

    // 1. Attach any existing server-side guest learning paths matching guest_session_id
    let update_paths = paths_col
        .update_many(
            doc! { "guest_session_id": &guest_id, "user_id": null },
            doc! { "$set": { "user_id": &auth.user.id, "updated_at": &now } },
        )
        .await?;
    let mut synced_paths = update_paths.modified_count as usize;

    // Also attach existing guest submissions
    let update_subs = subs_col
        .update_many(
            doc! { "guest_session_id": &guest_id, "student_id": null },
            doc! { "$set": { "student_id": &auth.user.id } },
        )
        .await?;
    let mut synced_submissions = update_subs.modified_count as usize;

    // 2. Import offline-created IndexedDB learning paths safely under auth user (idempotent, bounded)
    for mut p in req.learning_paths.into_iter().take(50) {
        let client_id = p.client_id.clone().unwrap_or_else(|| p.id.clone());
        if client_id.is_empty() {
            continue;
        }
        let exists = paths_col
            .find_one(doc! {
                "$or": [
                    { "id": &p.id },
                    { "user_id": &auth.user.id, "client_id": &client_id }
                ]
            })
            .await?;
        if exists.is_some() {
            continue;
        }
        p.id = Uuid::new_v4().to_string();
        p.user_id = Some(auth.user.id.clone());
        p.guest_session_id = Some(guest_id.clone());
        p.client_id = Some(client_id);
        p.updated_at = now.clone();
        if p.created_at.is_empty() {
            p.created_at = now.clone();
        }
        if paths_col.insert_one(p).await.is_ok() {
            synced_paths += 1;
        }
    }

    // 3. Import offline-created local submissions safely (never overwrite server-graded ones)
    for raw in req.local_submissions.into_iter().take(100) {
        let client_id = raw.client_id.clone().unwrap_or_else(|| raw.id.clone());
        if client_id.is_empty() {
            continue;
        }
        let exists = subs_col
            .find_one(doc! {
                "$or": [
                    { "id": &raw.id },
                    { "student_id": &auth.user.id, "client_id": &client_id }
                ]
            })
            .await?;
        if exists.is_some() {
            continue;
        }
        let s = Submission {
            id: Uuid::new_v4().to_string(),
            exam_id: raw.exam_id,
            attempt_id: raw.attempt_id,
            exam_title: raw.exam_title,
            subject: raw.subject,
            share_code: raw.share_code,
            student_id: Some(auth.user.id.clone()),
            guest_session_id: Some(guest_id.clone()),
            student_name: if raw.student_name.trim().is_empty() {
                auth.user.full_name.clone()
            } else {
                raw.student_name.trim().to_string()
            },
            class_name: raw.class_name,
            answers: raw.answers,
            question_timings: raw.question_timings,
            score: raw.score.unwrap_or(0.0).clamp(0.0, 10.0),
            correct_count: raw.correct_count.unwrap_or(0),
            total_questions: raw.total_questions.unwrap_or(0),
            time_spent_seconds: raw.time_spent_seconds.unwrap_or(0),
            tab_switch_count: raw.tab_switch_count.unwrap_or(0),
            is_late: raw.is_late.unwrap_or(false),
            client_id: Some(client_id),
            submitted_at: if raw.submitted_at.is_empty() {
                now.clone()
            } else {
                raw.submitted_at
            },
            schema_version: 1,
            total_score_centi: raw.score.map(|sc| (sc * 100.0).round() as i64),
            max_score_centi: Some(1000),
            duration_ms: raw.time_spent_seconds.unwrap_or(0).saturating_mul(1000),
            submitted_at_ms: chrono::Utc::now().timestamp_millis(),
            status: crate::models::GradingStatus::Graded,
            graded_by: crate::models::GradedBy::Auto,
            exam_mode: crate::models::ExamMode::Exam,
            sub_exam_code: None,
            snapshot_id: None,
            question_ids: Vec::new(),
            total_score_snapshot: None,
            section_scores: Vec::new(),
            question_results: Vec::new(),
            cheat_logs: Vec::new(),
        };
        if subs_col.insert_one(s).await.is_ok() {
            synced_submissions += 1;
        }
    }

    Ok(Json(SyncGuestResponse {
        synced_paths,
        synced_submissions,
    }))
}

pub async fn demo_accounts(
    State(state): State<AppState>,
) -> Json<Vec<crate::seed::DemoAccountView>> {
    Json(crate::seed::demo_accounts_list(&state.config))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sync_guest_accepts_minimal_local_submission_with_null_score() {
        let payload = serde_json::json!({
            "guest_session_id": "guest-123",
            "local_submissions": [{
                "id": "sub-local-1",
                "exam_id": "exam-1",
                "exam_title": "Đề kiểm tra",
                "score": null,
                "total_questions": 10
            }]
        });
        let parsed: SyncGuestRequest =
            serde_json::from_value(payload).expect("should deserialize minimal submission");
        assert_eq!(parsed.local_submissions.len(), 1);
        assert_eq!(parsed.local_submissions[0].score, None);
        assert!(parsed.local_submissions[0].answers.is_empty());
        assert_eq!(parsed.local_submissions[0].correct_count, None);
    }
}
