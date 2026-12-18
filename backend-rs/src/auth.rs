use crate::error::{AppError, AppResult};
use crate::models::{Role, User};
use crate::state::AppState;
use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};

pub const JWT_EXPIRY_SECONDS: i64 = 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub username: String,
    pub role: Role,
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
    sign_jwt_with_ttl(&user.id, &user.username, user.role, secret, JWT_EXPIRY_SECONDS)
}

pub fn sign_jwt_with_ttl(
    user_id: &str,
    username: &str,
    role: Role,
    secret: &str,
    ttl_seconds: i64,
) -> AppResult<String> {
    let now = chrono::Utc::now().timestamp();
    let exp = now + ttl_seconds;
    let claims = Claims {
        sub: user_id.to_string(),
        username: username.to_string(),
        role,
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

pub fn extract_guest_header(headers: &axum::http::HeaderMap) -> Option<String> {
    headers
        .get("x-guest-session-id")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() <= 128)
}

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user: User,
}

impl AuthUser {
    pub fn require_admin(&self) -> AppResult<()> {
        if self.user.role == Role::Admin {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "FORBIDDEN",
                "Chỉ quản trị viên (ADMIN) mới có quyền thực hiện thao tác này.",
            ))
        }
    }

    pub fn require_teacher_or_admin(&self) -> AppResult<()> {
        if matches!(self.user.role, Role::Admin | Role::Teacher) {
            Ok(())
        } else {
            Err(AppError::forbidden(
                "FORBIDDEN",
                "Chỉ giáo viên (TEACHER) hoặc quản trị viên (ADMIN) mới có quyền truy cập.",
            ))
        }
    }
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let token = extract_bearer(parts)
            .ok_or_else(|| AppError::unauthorized("Vui lòng đăng nhập để tiếp tục."))?;
        let claims = verify_jwt(&token, &state.config.jwt_secret)?;
        let db = state.db.get().await?;
        let user = db
            .collection::<User>("users")
            .find_one(doc! { "id": &claims.sub })
            .await?
            .ok_or_else(|| AppError::unauthorized("Tài khoản không còn tồn tại."))?;
        if !user.is_active {
            return Err(AppError::forbidden(
                "ACCOUNT_DISABLED",
                "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.",
            ));
        }
        Ok(AuthUser { user })
    }
}

#[derive(Debug, Clone)]
pub struct OptionalAuthUser(pub Option<User>);

impl FromRequestParts<AppState> for OptionalAuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let Some(token) = extract_bearer(parts) else {
            return Ok(OptionalAuthUser(None));
        };
        let Ok(claims) = verify_jwt(&token, &state.config.jwt_secret) else {
            return Ok(OptionalAuthUser(None));
        };
        let Ok(db) = state.db.get().await else {
            return Ok(OptionalAuthUser(None));
        };
        let Ok(Some(user)) = db
            .collection::<User>("users")
            .find_one(doc! { "id": &claims.sub })
            .await
        else {
            return Ok(OptionalAuthUser(None));
        };
        if !user.is_active {
            return Err(AppError::forbidden(
                "ACCOUNT_DISABLED",
                "Tài khoản của bạn đã bị khóa.",
            ));
        }
        Ok(OptionalAuthUser(Some(user)))
    }
}

pub fn generate_short_code(len: usize) -> String {
    use argon2::password_hash::rand_core::RngCore;
    // Clear uppercase alphabet excluding ambiguous O/0/I/1
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut raw = vec![0u8; len];
    OsRng.fill_bytes(&mut raw);
    raw.into_iter()
        .map(|b| ALPHABET[(b as usize) % ALPHABET.len()] as char)
        .collect()
}

pub fn normalize_username(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

pub fn normalize_email(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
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
    fn jwt_sign_verify_tamper_and_expiry() {
        let secret = "super-long-test-secret-for-metalearn-ai-2026";
        let token = sign_jwt_with_ttl("u1", "alice", Role::Teacher, secret, 3600).expect("sign");
        let claims = verify_jwt(&token, secret).expect("verify");
        assert_eq!(claims.sub, "u1");
        assert_eq!(claims.username, "alice");
        assert_eq!(claims.role, Role::Teacher);

        // Wrong secret
        assert!(verify_jwt(&token, "different-secret-that-must-fail-check").is_err());

        // Tampered payload
        let mut parts: Vec<&str> = token.split('.').collect();
        parts[1] = "eyJzdWIiOiJhZG1pbiIsInVzZXJuYW1lIjoiYWRtaW4iLCJyb2xlIjoiQURNSU4iLCJleHAiOjk5OTk5OTk5OTksImlhdCI6MX0";
        let tampered = parts.join(".");
        assert!(verify_jwt(&tampered, secret).is_err());

        // Expired token
        let expired = sign_jwt_with_ttl("u1", "alice", Role::Student, secret, -120).expect("exp");
        assert!(verify_jwt(&expired, secret).is_err());
    }

    #[test]
    fn short_code_length_and_charset() {
        let code = generate_short_code(6);
        assert_eq!(code.len(), 6);
        assert!(code.chars().all(|c| c.is_ascii_alphanumeric() && c.is_ascii_uppercase() || c.is_ascii_digit()));
    }
}
