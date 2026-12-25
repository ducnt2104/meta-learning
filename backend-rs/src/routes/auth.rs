use crate::access::parse_public_register_role;
use crate::auth::{
    constant_time_eq, generate_otp_6, hash_otp, hash_password, is_valid_email, normalize_email,
    normalize_username, sign_jwt, verify_password, AuthUser, ClientIp,
};
use crate::email::OtpPurpose;
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::models::{
    now_iso, AnswerEntry, EmailOtpDoc, LearningPath, QuestionTiming, Submission, User, UserPublic,
};
use crate::state::AppState;
use axum::extract::State;
use axum::http::HeaderMap;
use axum::response::Response;
use axum::Json;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use mongodb::Database;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const OTP_TTL_SECONDS: i64 = 300; // 5 minutes
const OTP_COOLDOWN_SECONDS: u64 = 60;
const OTP_MAX_PER_HOUR: usize = 5;
const OTP_MAX_ATTEMPTS: u32 = 5;

const ALLOWED_EDUCATION_LEVELS: &[&str] = &["TIEU_HOC", "THCS", "THPT", "DAI_HOC", "TU_HOC"];

#[derive(Deserialize)]
pub struct RequestOtpRequest {
    pub email: String,
    pub purpose: String, // "register" | "reset_password"
}

#[derive(Serialize)]
pub struct RequestOtpResponse {
    pub sent: bool,
    pub expires_in_seconds: i64,
    pub cooldown_seconds: u64,
}

#[derive(Deserialize)]
pub struct RegisterRequest {
    pub username: String,
    pub email: String,
    pub otp_code: String,
    pub password: String,
    pub full_name: String,
    /// Allowed values: `STUDENT` or `TEACHER`. `ADMIN` is strictly rejected with 403.
    #[serde(default)]
    pub role: Option<String>,
    pub education_level: String,
    pub grade_level: String,
    #[serde(default)]
    pub school_name: Option<String>,
}

#[derive(Deserialize)]
pub struct ResetPasswordRequest {
    pub email: String,
    pub otp_code: String,
    pub new_password: String,
}

#[derive(Deserialize)]
pub struct UpdateProfileRequest {
    pub full_name: Option<String>,
    pub education_level: Option<String>,
    pub grade_level: Option<String>,
    pub school_name: Option<String>,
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

fn normalize_education_level(raw: &str) -> AppResult<String> {
    let norm = raw.trim().to_ascii_uppercase();
    if ALLOWED_EDUCATION_LEVELS.contains(&norm.as_str()) {
        Ok(norm)
    } else {
        Err(AppError::validation(
            "INVALID_EDUCATION_LEVEL",
            "Cấp học phải là một trong: TIEU_HOC, THCS, THPT, DAI_HOC hoặc TU_HOC.",
        ))
    }
}

fn validate_otp_format(raw: &str) -> AppResult<String> {
    let code = raw.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::validation(
            "INVALID_OTP_FORMAT",
            "Mã OTP phải gồm đúng 6 chữ số.",
        ));
    }
    Ok(code.to_string())
}

/// Atomically verifies a 6-digit OTP against MongoDB `email_otps` with max-5-attempts locking.
async fn verify_and_consume_otp(
    db: &Database,
    jwt_secret: &str,
    email: &str,
    purpose: OtpPurpose,
    otp_code: &str,
) -> AppResult<()> {
    let col = db.collection::<EmailOtpDoc>("email_otps");
    let now_ms = chrono::Utc::now().timestamp_millis();

    let Some(otp_doc) = col
        .find_one(doc! {
            "email": email,
            "purpose": purpose.as_str(),
            "consumed": false,
        })
        .sort(doc! { "created_at": -1 })
        .await?
    else {
        return Err(AppError::validation(
            "INVALID_OTP",
            "Mã OTP không tồn tại hoặc đã hết hạn. Vui lòng yêu cầu gửi lại mã mới.",
        ));
    };

    if otp_doc.expires_at.timestamp_millis() <= now_ms {
        return Err(AppError::validation(
            "OTP_EXPIRED",
            "Mã OTP đã hết hạn (quá 5 phút). Vui lòng yêu cầu mã mới.",
        ));
    }

    let max_att = otp_doc.max_attempts.max(1);
    if otp_doc.attempts >= max_att {
        return Err(AppError::rate_limited(
            "Mã OTP đã bị khóa do nhập sai quá 5 lần. Vui lòng yêu cầu gửi mã OTP mới.",
        ));
    }

    let expected_hash = hash_otp(email, purpose.as_str(), otp_code, jwt_secret);
    if !constant_time_eq(&otp_doc.code_hash, &expected_hash) {
        let _ = col
            .update_one(
                doc! { "id": &otp_doc.id },
                doc! { "$inc": { "attempts": 1_i32 } },
            )
            .await;
        let next_attempts = otp_doc.attempts + 1;
        let remaining = max_att.saturating_sub(next_attempts);
        if remaining == 0 {
            return Err(AppError::rate_limited(
                "Bạn đã nhập sai mã OTP 5 lần. Mã này đã bị khóa, vui lòng yêu cầu mã mới.",
            ));
        }
        return Err(AppError::validation(
            "INVALID_OTP",
            format!("Mã OTP không chính xác. Bạn còn {remaining} lần thử."),
        ));
    }

    // Atomic verify & consume guard against concurrent replay
    let consume_res = col
        .update_one(
            doc! {
                "id": &otp_doc.id,
                "consumed": false,
                "attempts": { "$lt": max_att as i64 },
                "expires_at": { "$gt": BsonDateTime::now() }
            },
            doc! {
                "$set": {
                    "consumed": true,
                    "consumed_at": now_iso(),
                }
            },
        )
        .await?;

    if consume_res.modified_count == 0 {
        return Err(AppError::validation(
            "INVALID_OTP",
            "Mã OTP đã được sử dụng hoặc hết hạn. Vui lòng yêu cầu mã mới.",
        ));
    }

    Ok(())
}

/// `POST /api/auth/request-otp`
pub async fn request_otp(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(req): Json<RequestOtpRequest>,
) -> AppResult<Json<RequestOtpResponse>> {
    let email = normalize_email(&req.email);
    if !is_valid_email(&email) {
        return Err(AppError::validation(
            "INVALID_EMAIL",
            "Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại.",
        ));
    }
    let purpose = OtpPurpose::parse(&req.purpose).ok_or_else(|| {
        AppError::validation(
            "INVALID_PURPOSE",
            "Mục đích OTP phải là 'register' hoặc 'reset_password'.",
        )
    })?;

    // 1. Check in-memory sliding-window cooldown (60s) & hourly limit (5/h per email & per IP)
    if let Err((_wait, msg)) = state.otp_limiter.check_allowed(
        &email,
        &ip,
        OTP_COOLDOWN_SECONDS,
        OTP_MAX_PER_HOUR,
    ) {
        return Err(AppError::rate_limited(msg));
    }

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");
    let otps = db.collection::<EmailOtpDoc>("email_otps");

    // 2. Also verify MongoDB-backed 60s cooldown so restarts cannot bypass cooldown
    let now_ms = chrono::Utc::now().timestamp_millis();
    if let Some(latest) = otps
        .find_one(doc! { "email": &email, "purpose": purpose.as_str() })
        .sort(doc! { "created_at": -1 })
        .await?
    {
        let elapsed_ms = now_ms - latest.created_at.timestamp_millis();
        if elapsed_ms >= 0 && elapsed_ms < (OTP_COOLDOWN_SECONDS as i64 * 1000) {
            let wait = ((OTP_COOLDOWN_SECONDS as i64 * 1000 - elapsed_ms) / 1000).max(1);
            return Err(AppError::rate_limited(format!(
                "Vui lòng chờ {wait} giây trước khi yêu cầu gửi lại mã OTP."
            )));
        }
    }

    // 3. Domain account checks
    let recipient_name: Option<String> = match purpose {
        OtpPurpose::Register => {
            if users.find_one(doc! { "email": &email }).await?.is_some() {
                return Err(AppError::conflict(
                    "Email này đã được đăng ký tài khoản. Vui lòng đăng nhập hoặc dùng Quên mật khẩu.",
                ));
            }
            None
        }
        OtpPurpose::ResetPassword => {
            let user = users
                .find_one(doc! { "email": &email })
                .await?
                .ok_or_else(|| {
                    AppError::not_found(
                        "Không tìm thấy tài khoản nào được đăng ký bằng địa chỉ email này.",
                    )
                })?;
            if !user.is_active {
                return Err(AppError::forbidden(
                    "ACCOUNT_DISABLED",
                    "Tài khoản của bạn đang bị khóa. Vui lòng liên hệ quản trị viên.",
                ));
            }
            Some(user.full_name)
        }
    };

    // 4. Generate CSPRNG 6-digit OTP and store SHA-256 hash with 5-minute TTL
    let otp_code = generate_otp_6();
    let code_hash = hash_otp(
        &email,
        purpose.as_str(),
        &otp_code,
        state.config.effective_otp_pepper(),
    );
    let otp_id = Uuid::new_v4().to_string();

    // Invalidate previous unconsumed OTPs for same email+purpose
    let _ = otps
        .update_many(
            doc! { "email": &email, "purpose": purpose.as_str(), "consumed": false },
            doc! { "$set": { "consumed": true, "consumed_at": now_iso() } },
        )
        .await;

    let otp_doc = EmailOtpDoc {
        id: otp_id.clone(),
        email: email.clone(),
        purpose: purpose.as_str().to_string(),
        code_hash,
        attempts: 0,
        max_attempts: OTP_MAX_ATTEMPTS,
        consumed: false,
        consumed_at: None,
        request_ip: ip.clone(),
        created_at: BsonDateTime::from_millis(now_ms),
        expires_at: BsonDateTime::from_millis(now_ms + OTP_TTL_SECONDS * 1000),
    };
    otps.insert_one(&otp_doc).await?;

    // 5. Deliver real email via Resend HTTPS API / SMTP fallback
    if let Err(err) = state
        .email
        .send_otp(&email, &otp_code, purpose, recipient_name.as_deref())
        .await
    {
        // Roll back OTP document so user is not stuck in cooldown when mail provider errors
        let _ = otps.delete_one(doc! { "id": &otp_id }).await;
        return Err(err);
    }

    state.otp_limiter.record_sent(&email, &ip);

    Ok(Json(RequestOtpResponse {
        sent: true,
        expires_in_seconds: OTP_TTL_SECONDS,
        cooldown_seconds: OTP_COOLDOWN_SECONDS,
    }))
}

/// `POST /api/auth/register` — Strictly requires verified Email OTP + education profile.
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
    if full_name.is_empty() || full_name.chars().count() > 100 {
        return Err(AppError::validation(
            "INVALID_NAME",
            "Vui lòng nhập họ và tên hợp lệ (tối đa 100 ký tự).",
        ));
    }
    let email = normalize_email(&req.email);
    if !is_valid_email(&email) {
        return Err(AppError::validation(
            "INVALID_EMAIL",
            "Vui lòng nhập địa chỉ email hợp lệ để xác thực OTP.",
        ));
    }
    let otp_code = validate_otp_format(&req.otp_code)?;
    let role = parse_public_register_role(req.role.as_deref())?;
    let education_level = normalize_education_level(&req.education_level)?;
    let grade_level = req.grade_level.trim().to_string();
    if grade_level.is_empty() || grade_level.chars().count() > 60 {
        return Err(AppError::validation(
            "INVALID_GRADE_LEVEL",
            "Vui lòng chọn khối lớp hoặc bậc học của bạn.",
        ));
    }
    let school_name = req
        .school_name
        .map(|s| s.trim().chars().take(120).collect::<String>())
        .filter(|s| !s.is_empty());

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");

    // Pre-check duplicates BEFORE consuming OTP so a taken username doesn't waste a valid OTP
    if users.find_one(doc! { "username": &username }).await?.is_some() {
        return Err(AppError::conflict("Tên đăng nhập này đã được sử dụng."));
    }
    if users.find_one(doc! { "email": &email }).await?.is_some() {
        return Err(AppError::conflict("Email này đã được đăng ký."));
    }

    // Atomic OTP verification & consumption (NEVER creates unverified account!)
    verify_and_consume_otp(
        &db,
        state.config.effective_otp_pepper(),
        &email,
        OtpPurpose::Register,
        &otp_code,
    )
    .await?;

    let now = now_iso();
    let user = User {
        id: Uuid::new_v4().to_string(),
        username,
        email,
        full_name,
        role,
        password_hash: hash_password(&req.password)?,
        is_active: true,
        email_verified: true,
        education_level,
        grade_level,
        school_name,
        muted_until_ms: None,
        dashboard_layout: Vec::new(),
        token_version: 0,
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

/// `POST /api/auth/reset-password` — Real Email OTP password reset + JWT invalidation via `token_version`.
pub async fn reset_password(
    State(state): State<AppState>,
    Json(req): Json<ResetPasswordRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let email = normalize_email(&req.email);
    if !is_valid_email(&email) {
        return Err(AppError::validation(
            "INVALID_EMAIL",
            "Địa chỉ email không hợp lệ.",
        ));
    }
    let otp_code = validate_otp_format(&req.otp_code)?;
    if req.new_password.len() < 6 {
        return Err(AppError::validation(
            "WEAK_PASSWORD",
            "Mật khẩu mới phải có ít nhất 6 ký tự.",
        ));
    }

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");
    let user = users
        .find_one(doc! { "email": &email })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài khoản gắn với email này."))?;

    if !user.is_active {
        return Err(AppError::forbidden(
            "ACCOUNT_DISABLED",
            "Tài khoản của bạn đang bị khóa. Vui lòng liên hệ quản trị viên.",
        ));
    }

    verify_and_consume_otp(
        &db,
        state.config.effective_otp_pepper(),
        &email,
        OtpPurpose::ResetPassword,
        &otp_code,
    )
    .await?;

    let new_hash = hash_password(&req.new_password)?;
    users
        .update_one(
            doc! { "id": &user.id },
            doc! {
                "$set": {
                    "password_hash": new_hash,
                    "email_verified": true,
                    "updated_at": now_iso(),
                },
                "$inc": { "token_version": 1_i32 }
            },
        )
        .await?;
    state.cache.invalidate_user(&user.id).await;

    Ok(Json(serde_json::json!({
        "ok": true,
        "message": "Đặt lại mật khẩu thành công. Các phiên đăng nhập cũ đã được đăng xuất để bảo vệ tài khoản của bạn."
    })))
}

/// `PATCH /api/auth/profile` — Update display name & education metadata.
pub async fn update_profile(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<UpdateProfileRequest>,
) -> AppResult<Json<UserPublic>> {
    let mut set_doc = doc! { "updated_at": now_iso() };

    if let Some(full_name) = req.full_name {
        let trimmed = full_name.trim();
        if trimmed.is_empty() || trimmed.chars().count() > 100 {
            return Err(AppError::validation(
                "INVALID_NAME",
                "Họ và tên phải từ 1 đến 100 ký tự.",
            ));
        }
        set_doc.insert("full_name", trimmed);
    }

    if let Some(edu) = req.education_level {
        let normalized = normalize_education_level(&edu)?;
        set_doc.insert("education_level", normalized);
    }

    if let Some(grade) = req.grade_level {
        let trimmed = grade.trim();
        if trimmed.chars().count() > 60 {
            return Err(AppError::validation(
                "INVALID_GRADE_LEVEL",
                "Khối lớp tối đa 60 ký tự.",
            ));
        }
        set_doc.insert("grade_level", trimmed);
    }

    if let Some(school) = req.school_name {
        let trimmed: String = school.trim().chars().take(120).collect();
        if trimmed.is_empty() {
            set_doc.insert("school_name", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("school_name", trimmed);
        }
    }

    let db = state.db.get().await?;
    let users = db.collection::<User>("users");
    users
        .update_one(doc! { "id": &auth.user.id }, doc! { "$set": set_doc })
        .await?;
    state.cache.invalidate_user(&auth.user.id).await;

    let updated = users
        .find_one(doc! { "id": &auth.user.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài khoản."))?;

    Ok(Json(UserPublic::from(updated)))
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

pub async fn me(auth: AuthUser, headers: HeaderMap) -> Response {
    let body = MeResponse {
        user: UserPublic::from(auth.user),
    };
    json_response_with_etag(&headers, &body, CachePolicy::PRIVATE_REVALIDATE, None)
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
    state.cache.invalidate_user(&auth.user.id).await;

    Ok(Json(
        serde_json::json!({ "ok": true, "message": "Đổi mật khẩu thành công." }),
    ))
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

    let update_paths = paths_col
        .update_many(
            doc! { "guest_session_id": &guest_id, "user_id": null },
            doc! { "$set": { "user_id": &auth.user.id, "updated_at": &now } },
        )
        .await?;
    let mut synced_paths = update_paths.modified_count as usize;

    let update_subs = subs_col
        .update_many(
            doc! { "guest_session_id": &guest_id, "student_id": null },
            doc! { "$set": { "student_id": &auth.user.id } },
        )
        .await?;
    let mut synced_submissions = update_subs.modified_count as usize;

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

    #[test]
    fn validates_education_level_and_otp_format() {
        assert_eq!(normalize_education_level("thpt").unwrap(), "THPT");
        assert_eq!(normalize_education_level("TIEU_HOC").unwrap(), "TIEU_HOC");
        assert!(normalize_education_level("INVALID").is_err());

        assert_eq!(validate_otp_format(" 012345 ").unwrap(), "012345");
        assert!(validate_otp_format("12345").is_err());
        assert!(validate_otp_format("12345a").is_err());
    }
}
