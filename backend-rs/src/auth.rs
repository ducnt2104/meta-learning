use crate::error::{AppError, AppResult};
use crate::models::{Role, User};
use crate::state::AppState;
use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::http::HeaderMap;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use mongodb::bson::doc;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::net::SocketAddr;

pub const JWT_EXPIRY_SECONDS: i64 = 24 * 60 * 60;
const UNAMBIGUOUS_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

#[allow(dead_code)]
const RESERVED_CUSTOM_CODES: &[&str] = &[
    "new",
    "create",
    "edit",
    "delete",
    "check-code",
    "check-slug",
    "templates",
    "parse-file",
    "parse-file-v2",
    "generate-ai",
    "ai-enrich",
    "admin",
    "api",
    "auth",
    "public",
    "health",
    "healthz",
    "settings",
    "login",
    "register",
    "forgot-password",
    "reset-password",
    "ws",
    "proctor",
    "share",
    "clone",
    "export",
    "import",
    "search-students",
    "featured-exams",
    "mine",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub username: String,
    pub role: Role,
    #[serde(default)]
    pub tv: u32,
    pub exp: usize,
    pub iat: usize,
}

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    argon2
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| {
            tracing::error!(error = %e, "Argon2 hash failure");
            AppError::internal("Không thể mã hóa mật khẩu.")
        })
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub fn sign_jwt(user: &User, secret: &str) -> AppResult<String> {
    sign_jwt_with_version(
        &user.id,
        &user.username,
        user.role,
        user.token_version,
        secret,
        JWT_EXPIRY_SECONDS,
    )
}

#[allow(dead_code)]
pub fn sign_jwt_with_ttl(
    user_id: &str,
    username: &str,
    role: Role,
    secret: &str,
    ttl_seconds: i64,
) -> AppResult<String> {
    sign_jwt_with_version(user_id, username, role, 0, secret, ttl_seconds)
}

pub fn sign_jwt_with_version(
    user_id: &str,
    username: &str,
    role: Role,
    token_version: u32,
    secret: &str,
    ttl_seconds: i64,
) -> AppResult<String> {
    let now = chrono::Utc::now().timestamp();
    let exp = now + ttl_seconds;
    let claims = Claims {
        sub: user_id.to_string(),
        username: username.to_string(),
        role,
        tv: token_version,
        iat: now.max(0) as usize,
        exp: exp.max(0) as usize,
    };
    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| {
        tracing::error!(error = %e, "JWT encode error");
        AppError::internal("Không thể tạo phiên đăng nhập.")
    })
}

pub fn verify_jwt(token: &str, secret: &str) -> AppResult<Claims> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.validate_exp = true;
    decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )
    .map(|data| data.claims)
    .map_err(|_| AppError::unauthorized("Phiên đăng nhập không hợp lệ hoặc đã hết hạn."))
}

fn extract_bearer(parts: &Parts) -> Option<String> {
    let header = parts.headers.get("authorization")?.to_str().ok()?;
    let mut iter = header.split_whitespace();
    let scheme = iter.next()?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let token = iter.next()?;
    if token.is_empty() {
        None
    } else {
        Some(token.to_string())
    }
}

pub fn extract_client_ip(headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
            return first.to_string();
        }
    }
    if let Some(xri) = headers.get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let trimmed = xri.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    peer.map(|addr| addr.ip().to_string())
        .unwrap_or_else(|| "unknown".to_string())
}

/// Axum extractor resolving client IP from proxy headers or ConnectInfo extension safely.
#[derive(Debug, Clone)]
pub struct ClientIp(pub String);

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        _state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let peer = parts
            .extensions
            .get::<axum::extract::ConnectInfo<SocketAddr>>()
            .map(|c| c.0);
        Ok(ClientIp(extract_client_ip(&parts.headers, peer)))
    }
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user: User,
}

impl AuthUser {
    #[allow(dead_code)]
    pub fn require_super_admin(&self) -> AppResult<()> {
        if self.user.role.is_super_admin() {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "SUPER_ADMIN_REQUIRED",
                "Chỉ Quản trị viên cấp cao mới có quyền thực hiện thao tác này.",
            ))
        }
    }

    pub fn require_admin(&self) -> AppResult<()> {
        if self.user.role.is_admin() {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "FORBIDDEN",
                "Chỉ quản trị viên mới có quyền thực hiện thao tác này.",
            ))
        }
    }

    pub fn require_moderator(&self) -> AppResult<()> {
        if self.user.role.is_moderator() {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "MODERATOR_REQUIRED",
                "Chỉ kiểm duyệt viên hoặc quản trị viên mới có quyền thực hiện thao tác này.",
            ))
        }
    }

    pub fn require_teacher_or_admin(&self) -> AppResult<()> {
        if self.user.role.is_teacher_or_above() {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "FORBIDDEN",
                "Chỉ giáo viên hoặc quản trị viên mới có quyền truy cập.",
            ))
        }
    }
}

/// Loads a user by ID through the 45s in-RAM Moka `user_sessions` cache (with DB fallback).
pub async fn load_user_cached(state: &AppState, user_id: &str) -> AppResult<Option<User>> {
    if let Some(cached) = state.cache.user_sessions.get(user_id).await {
        state.cache.record_hit();
        return Ok(Some(cached));
    }
    state.cache.record_miss();
    let db = state.db.get().await?;
    let found = db
        .collection::<User>("users")
        .find_one(doc! { "id": user_id })
        .await?;
    if let Some(ref u) = found {
        state
            .cache
            .user_sessions
            .insert(user_id.to_string(), u.clone())
            .await;
    }
    Ok(found)
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = extract_bearer(parts)
            .ok_or_else(|| AppError::unauthorized("Vui lòng đăng nhập để tiếp tục."))?;
        let claims = verify_jwt(&token, &state.config.jwt_secret)?;
        let user = load_user_cached(state, &claims.sub)
            .await?
            .ok_or_else(|| AppError::unauthorized("Tài khoản không còn tồn tại."))?;
        if !user.is_active {
            return Err(AppError::forbidden(
                "ACCOUNT_DISABLED",
                "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.",
            ));
        }
        if user.token_version != claims.tv {
            return Err(AppError::unauthorized(
                "Phiên đăng nhập đã hết hiệu lực do mật khẩu vừa được thay đổi. Vui lòng đăng nhập lại.",
            ));
        }
        Ok(AuthUser { user })
    }
}

#[derive(Debug, Clone)]
pub struct OptionalAuthUser(pub Option<User>);

impl FromRequestParts<AppState> for OptionalAuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let Some(token) = extract_bearer(parts) else {
            return Ok(OptionalAuthUser(None));
        };
        let Ok(claims) = verify_jwt(&token, &state.config.jwt_secret) else {
            return Ok(OptionalAuthUser(None));
        };
        let Ok(Some(user)) = load_user_cached(state, &claims.sub).await else {
            return Ok(OptionalAuthUser(None));
        };
        if !user.is_active {
            return Err(AppError::forbidden(
                "ACCOUNT_DISABLED",
                "Tài khoản của bạn đã bị khóa.",
            ));
        }
        if user.token_version != claims.tv {
            return Ok(OptionalAuthUser(None));
        }
        Ok(OptionalAuthUser(Some(user)))
    }
}

pub fn generate_short_code(len: usize) -> String {
    let mut rng = rand::rngs::OsRng;
    (0..len)
        .map(|_| {
            let idx = rng.gen_range(0..UNAMBIGUOUS_ALPHABET.len());
            UNAMBIGUOUS_ALPHABET[idx] as char
        })
        .collect()
}

/// Generates an unambiguous URL-safe share/join code of length clamped to 8..=12 (recommended default: 10).
#[allow(dead_code)]
pub fn generate_share_code_8_12(len: usize) -> String {
    let target = if len == 0 { 10 } else { len.clamp(8, 12) };
    generate_short_code(target)
}

/// Normalizes a user-chosen custom code / URI slug with UNLIMITED length.
/// - Trims, transliterates Vietnamese diacritics to ASCII, lowercases
/// - Converts whitespace into `-`
/// - Strips unsafe control/path characters, keeping only URL-safe ASCII `[a-z0-9-_]`
/// - Collapses consecutive `-` and trims leading/trailing `-`/`_`
/// - Rejects empty results and reserved route words
#[allow(dead_code)]
pub fn normalize_custom_code(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Mã tùy chỉnh không được để trống.".to_string());
    }

    let mut out = String::with_capacity(trimmed.len());
    let mut prev_dash = false;

    for ch in trimmed.chars() {
        if ch.is_control() {
            continue;
        }
        let mapped = fold_vn_char_to_ascii(ch);
        if mapped.is_ascii_alphanumeric() {
            out.push(mapped.to_ascii_lowercase());
            prev_dash = false;
        } else if mapped == '_' {
            out.push('_');
            prev_dash = false;
        } else if (mapped == '-' || mapped.is_whitespace()) && !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
        // Any other unsafe/punctuation/path chars ('/', '\', '?', '#', '%', '.', etc.) are stripped cleanly.
    }

    let cleaned = out.trim_matches(|c| c == '-' || c == '_').to_string();
    if cleaned.is_empty() {
        return Err(
            "Mã tùy chỉnh không chứa ký tự hợp lệ (chỉ hỗ trợ chữ cái, số, dấu '-' và '_')."
                .to_string(),
        );
    }
    if RESERVED_CUSTOM_CODES.contains(&cleaned.as_str()) {
        return Err(format!(
            "Mã '{cleaned}' trùng với từ khóa hệ thống. Vui lòng chọn mã khác."
        ));
    }

    Ok(cleaned)
}

#[allow(dead_code)]
fn fold_vn_char_to_ascii(c: char) -> char {
    match c {
        'à' | 'á' | 'ạ' | 'ả' | 'ã' | 'â' | 'ầ' | 'ấ' | 'ậ' | 'ẩ' | 'ẫ' | 'ă' | 'ằ' | 'ắ'
        | 'ặ' | 'ẳ' | 'ẵ' | 'À' | 'Á' | 'Ạ' | 'Ả' | 'Ã' | 'Â' | 'Ầ' | 'Ấ' | 'Ậ' | 'Ẩ' | 'Ẫ'
        | 'Ă' | 'Ằ' | 'Ắ' | 'Ặ' | 'Ẳ' | 'Ẵ' => 'a',
        'è' | 'é' | 'ẹ' | 'ẻ' | 'ẽ' | 'ê' | 'ề' | 'ế' | 'ệ' | 'ể' | 'ễ' | 'È' | 'É' | 'Ẹ'
        | 'Ẻ' | 'Ẽ' | 'Ê' | 'Ề' | 'Ế' | 'Ệ' | 'Ể' | 'Ễ' => 'e',
        'ì' | 'í' | 'ị' | 'ỉ' | 'ĩ' | 'Ì' | 'Í' | 'Ị' | 'Ỉ' | 'Ĩ' => 'i',
        'ò' | 'ó' | 'ọ' | 'ỏ' | 'õ' | 'ô' | 'ồ' | 'ố' | 'ộ' | 'ổ' | 'ỗ' | 'ơ' | 'ờ' | 'ớ'
        | 'ợ' | 'ở' | 'ỡ' | 'Ò' | 'Ó' | 'Ọ' | 'Ỏ' | 'Õ' | 'Ô' | 'Ồ' | 'Ố' | 'Ộ' | 'Ổ' | 'Ỗ'
        | 'Ơ' | 'Ờ' | 'Ớ' | 'Ợ' | 'Ở' | 'Ỡ' => 'o',
        'ù' | 'ú' | 'ụ' | 'ủ' | 'ũ' | 'ư' | 'ừ' | 'ứ' | 'ự' | 'ử' | 'ữ' | 'Ù' | 'Ú' | 'Ụ'
        | 'Ủ' | 'Ũ' | 'Ư' | 'Ừ' | 'Ứ' | 'Ự' | 'Ử' | 'Ữ' => 'u',
        'ỳ' | 'ý' | 'ỵ' | 'ỷ' | 'ỹ' | 'Ỳ' | 'Ý' | 'Ỵ' | 'Ỷ' | 'Ỹ' => 'y',
        'đ' | 'Đ' => 'd',
        other => other,
    }
}

pub fn normalize_username(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

pub fn normalize_email(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

pub fn is_valid_email(raw: &str) -> bool {
    let email = raw.trim();
    if email.len() < 5 || email.len() > 254 || email.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    let mut parts = email.split('@');
    let (Some(local), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    if local.is_empty()
        || local.len() > 64
        || local.starts_with('.')
        || local.ends_with('.')
        || local.contains("..")
    {
        return false;
    }
    if !local.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '%' | '+' | '-')
    }) {
        return false;
    }
    if domain.len() < 3
        || domain.starts_with('.')
        || domain.ends_with('.')
        || domain.starts_with('-')
        || domain.ends_with('-')
        || domain.contains("..")
        || !domain.contains('.')
    {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    if labels.len() < 2 {
        return false;
    }
    let tld = labels[labels.len() - 1];
    if tld.len() < 2 || !tld.chars().all(|c| c.is_ascii_alphabetic()) {
        return false;
    }
    labels.iter().all(|label| {
        !label.is_empty()
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
    })
}

#[allow(dead_code)]
pub fn mask_email(email: &str) -> String {
    let trimmed = email.trim();
    let Some((local, domain)) = trimmed.split_once('@') else {
        return "***".to_string();
    };
    let chars: Vec<char> = local.chars().collect();
    let masked_local = if chars.len() <= 2 {
        format!("{}***", chars.first().copied().unwrap_or('*'))
    } else {
        format!("{}***{}", chars[0], chars[chars.len() - 1])
    };
    format!("{masked_local}@{domain}")
}

/// Generates a CSPRNG 6-digit numeric OTP code (`000000`..=`999999`).
pub fn generate_otp_6() -> String {
    let mut rng = rand::rngs::OsRng;
    let num: u32 = rng.gen_range(0..1_000_000);
    format!("{num:06}")
}

/// Computes SHA-256 hex digest of OTP bound to email, purpose, and server secret.
pub fn hash_otp(email: &str, purpose: &str, otp: &str, secret: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"metalearn-otp-v2:");
    hasher.update(email.trim().to_ascii_lowercase().as_bytes());
    hasher.update(b":");
    hasher.update(purpose.trim().to_ascii_lowercase().as_bytes());
    hasher.update(b":");
    hasher.update(otp.trim().as_bytes());
    hasher.update(b":");
    hasher.update(secret.as_bytes());
    hex::encode(hasher.finalize())
}

/// Constant-time comparison for equal-length hex digests.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

// =========================================================================
// HMAC-SHA256 GUEST EXAM SESSION TOKENS (for `exam.require_login == false`)
// =========================================================================

pub const GUEST_SESSION_TTL_SECONDS: i64 = 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GuestSessionClaims {
    pub sid: String,
    #[serde(rename = "examId", alias = "exam_id")]
    pub exam_id: String,
    #[serde(rename = "guestName", alias = "guest_name")]
    pub guest_name: String,
    #[serde(rename = "guestClass", alias = "guest_class", default)]
    pub guest_class: String,
    pub exp: i64,
}

/// Pure RFC 2104 HMAC-SHA256 computed with `sha2::Sha256`.
pub fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if key.len() > BLOCK_SIZE {
        let digest = Sha256::digest(key);
        key_block[..32].copy_from_slice(&digest);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }

    let mut ipad = [0x36u8; BLOCK_SIZE];
    let mut opad = [0x5cu8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }

    let mut inner = Sha256::new();
    inner.update(ipad);
    inner.update(message);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    let mut out = [0u8; 32];
    out.copy_from_slice(&outer.finalize());
    out
}

/// Signs a guest exam session payload using HMAC-SHA256 (`<b64url_json>.<hex_mac>`).
pub fn sign_guest_session(claims: &GuestSessionClaims, secret: &str) -> AppResult<String> {
    if secret.trim().is_empty() {
        return Err(AppError::internal("Thiếu khóa bí mật cho phiên khách."));
    }
    let payload_bytes = serde_json::to_vec(claims)
        .map_err(|_| AppError::internal("Không thể mã hóa phiên làm bài."))?;
    let payload_b64 = URL_SAFE_NO_PAD.encode(&payload_bytes);
    let mac = hmac_sha256(secret.as_bytes(), payload_b64.as_bytes());
    Ok(format!("{}.{}", payload_b64, hex::encode(mac)))
}

/// Verifies an HMAC-SHA256 signed guest exam session token in constant time,
/// enforcing expiry (`exp >= now_ts`) and optional `expected_exam_id` binding.
pub fn verify_guest_session(
    token: &str,
    expected_exam_id: Option<&str>,
    now_ts: i64,
    secret: &str,
) -> AppResult<GuestSessionClaims> {
    let trimmed = token.trim();
    let Some((payload_b64, sig_hex)) = trimmed.split_once('.') else {
        return Err(AppError::unauthorized("Phiên làm bài khách không hợp lệ."));
    };
    if payload_b64.is_empty() || sig_hex.len() != 64 || !sig_hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(AppError::unauthorized("Chữ ký phiên làm bài khách không hợp lệ."));
    }

    let expected_mac = hex::encode(hmac_sha256(secret.as_bytes(), payload_b64.as_bytes()));
    if !constant_time_eq(&expected_mac, &sig_hex.to_ascii_lowercase()) {
        return Err(AppError::unauthorized("Phiên làm bài khách đã bị thay đổi hoặc không hợp lệ."));
    }

    let payload_bytes = URL_SAFE_NO_PAD
        .decode(payload_b64)
        .map_err(|_| AppError::unauthorized("Không thể giải mã phiên làm bài khách."))?;
    let claims: GuestSessionClaims = serde_json::from_slice(&payload_bytes)
        .map_err(|_| AppError::unauthorized("Dữ liệu phiên làm bài khách không đúng định dạng."))?;

    if claims.sid.trim().is_empty() || claims.exam_id.trim().is_empty() {
        return Err(AppError::unauthorized("Thiếu mã phiên làm bài khách."));
    }
    if claims.exp < now_ts {
        return Err(AppError::unauthorized("Phiên làm bài khách đã hết hạn."));
    }
    if let Some(exp_eid) = expected_exam_id {
        if claims.exam_id != exp_eid {
            return Err(AppError::forbidden(
                "GUEST_EXAM_MISMATCH",
                "Phiên làm bài này không thuộc về đề thi hiện tại.",
            ));
        }
    }
    Ok(claims)
}

pub fn extract_guest_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-exam-guest-token")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argon2_hash_and_verify() {
        let hash = hash_password("Secret@2026").expect("hash");
        assert!(verify_password("Secret@2026", &hash));
        assert!(!verify_password("wrong", &hash));
        assert!(!verify_password("Secret@2026", "not-a-valid-hash"));
    }

    #[test]
    fn jwt_sign_verify_tamper_version_and_expiry() {
        let secret = "super-long-test-secret-for-metalearn-ai-2026";
        let token =
            sign_jwt_with_version("u1", "alice", Role::Teacher, 3, secret, 3600).expect("sign");
        let claims = verify_jwt(&token, secret).expect("verify");
        assert_eq!(claims.sub, "u1");
        assert_eq!(claims.username, "alice");
        assert_eq!(claims.role, Role::Teacher);
        assert_eq!(claims.tv, 3);

        assert!(verify_jwt(&token, "different-secret-that-must-fail-check").is_err());

        let mut parts: Vec<&str> = token.split('.').collect();
        parts[1] = "eyJzdWIiOiJhZG1pbiIsInVzZXJuYW1lIjoiYWRtaW4iLCJyb2xlIjoiQURNSU4iLCJleHAiOjk5OTk5OTk5OTksImlhdCI6MX0";
        let tampered = parts.join(".");
        assert!(verify_jwt(&tampered, secret).is_err());

        let expired = sign_jwt_with_ttl("u1", "alice", Role::Student, secret, -120).expect("exp");
        assert!(verify_jwt(&expired, secret).is_err());
    }

    #[test]
    fn share_code_8_12_and_unlimited_custom_code_normalization() {
        let c10 = generate_share_code_8_12(10);
        assert_eq!(c10.len(), 10);
        let c_clamped_low = generate_share_code_8_12(3);
        assert_eq!(c_clamped_low.len(), 8);
        let c_clamped_high = generate_share_code_8_12(20);
        assert_eq!(c_clamped_high.len(), 12);

        assert_eq!(
            normalize_custom_code("  Đề Thi Giữa Kỳ 1 — Toán 12 (2026)  ").unwrap(),
            "de-thi-giua-ky-1-toan-12-2026"
        );
        // Unlimited length works!
        let long_slug = "de-thi-thu-tot-nghiep-thpt-mon-toan-nam-hoc-2026-2027-truong-chuyen-dong-nai-lan-thu-nhat-ma-001";
        assert_eq!(normalize_custom_code(long_slug).unwrap(), long_slug);
        // Path traversal / unsafe chars stripped
        assert_eq!(normalize_custom_code("../../etc/passwd?x=1").unwrap(), "etcpasswdx1");
        // Reserved words rejected
        assert!(normalize_custom_code("admin").is_err());
        assert!(normalize_custom_code("check-code").is_err());
        assert!(normalize_custom_code("   ///  ").is_err());
    }

    #[test]
    fn email_validation_and_otp_hashing() {
        assert!(is_valid_email("dongnaitechnology.vn@gmail.com"));
        assert!(is_valid_email("hoc.sinh+1@edu.vn"));
        assert!(!is_valid_email("invalid-email"));
        assert!(!is_valid_email("a@b"));
        assert!(!is_valid_email("a..b@gmail.com"));

        let otp = generate_otp_6();
        assert_eq!(otp.len(), 6);
        assert!(otp.chars().all(|c| c.is_ascii_digit()));

        let h1 = hash_otp("User@Example.com", "register", &otp, "sec");
        let h2 = hash_otp("user@example.com", "register", &otp, "sec");
        let h3 = hash_otp("user@example.com", "reset_password", &otp, "sec");
        assert!(constant_time_eq(&h1, &h2));
        assert!(!constant_time_eq(&h1, &h3));
    }

    #[test]
    fn guest_session_hmac_sign_verify_expiry_exam_mismatch_and_tamper() {
        let secret = "test-guest-session-secret-hmac-sha256-2026-key";
        let now = 1_750_000_000_i64;
        let claims = GuestSessionClaims {
            sid: "gs_test_001".to_string(),
            exam_id: "exam_sinh_12".to_string(),
            guest_name: "Nguyễn Minh Anh".to_string(),
            guest_class: "12A2".to_string(),
            exp: now + 3600,
        };

        // 1. Valid token passes
        let token = sign_guest_session(&claims, secret).expect("sign guest session");
        let verified =
            verify_guest_session(&token, Some("exam_sinh_12"), now + 100, secret).expect("valid");
        assert_eq!(verified, claims);

        // 2. Expired token fails
        let expired_err = verify_guest_session(&token, Some("exam_sinh_12"), now + 3601, secret);
        assert!(expired_err.is_err());

        // 3. Mismatched exam_id fails
        let wrong_exam = verify_guest_session(&token, Some("exam_other"), now + 100, secret);
        assert!(wrong_exam.is_err());

        // 4. Tampered signature fails
        let mut tampered_sig = token.clone();
        let last_ch = if tampered_sig.ends_with('a') { 'b' } else { 'a' };
        tampered_sig.pop();
        tampered_sig.push(last_ch);
        assert!(verify_guest_session(&tampered_sig, Some("exam_sinh_12"), now + 100, secret).is_err());

        // 5. Tampered payload with original signature fails
        let (_orig_payload, orig_sig) = token.split_once('.').unwrap();
        let forged_claims = GuestSessionClaims {
            exam_id: "exam_other".to_string(),
            ..claims.clone()
        };
        let forged_payload = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&forged_claims).unwrap());
        let forged_token = format!("{forged_payload}.{orig_sig}");
        assert!(verify_guest_session(&forged_token, Some("exam_other"), now + 100, secret).is_err());

        // 6. Wrong secret fails
        assert!(verify_guest_session(&token, Some("exam_sinh_12"), now + 100, "wrong-secret").is_err());
    }
}
