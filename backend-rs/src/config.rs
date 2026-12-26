use argon2::password_hash::rand_core::{OsRng, RngCore};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use std::env;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub port: u16,
    pub app_public_url: String,
    pub mongodb_uri: Option<String>,
    pub mongodb_db_name: String,
    pub mongodb_min_pool_size: u32,
    pub mongodb_max_pool_size: u32,
    pub mongodb_max_idle_secs: u64,
    pub gemini_api_keys: Vec<String>,
    pub gemini_model: String,
    pub gemini_fast_model: String,
    pub gemini_deep_model: String,
    pub jwt_secret: String,
    pub jwt_ephemeral: bool,
    pub guest_session_secret: String,
    pub mlc_daily_cap: i64,
    pub mlc_min_submit_duration_sec: u64,
    pub admin_init_username: Option<String>,
    pub admin_init_password: Option<String>,
    pub admin_init_email: Option<String>,
    pub otp_pepper: Option<String>,
    pub otp_provider: String,
    pub otp_webhook_url: Option<String>,
    pub otp_webhook_secret: Option<String>,
    pub resend_api_key: Option<String>,
    pub resend_from_email: String,
    pub smtp_host: Option<String>,
    pub smtp_port: u16,
    pub smtp_user: Option<String>,
    pub smtp_pass: Option<String>,
    pub smtp_from: Option<String>,
    #[allow(dead_code)]
    pub media_storage_dir: Option<PathBuf>,
    #[allow(dead_code)]
    pub s3_endpoint: Option<String>,
    #[allow(dead_code)]
    pub s3_bucket: Option<String>,
    #[allow(dead_code)]
    pub s3_access_key: Option<String>,
    #[allow(dead_code)]
    pub s3_secret_key: Option<String>,
    #[allow(dead_code)]
    pub cloudinary_url: Option<String>,
    pub static_dir: PathBuf,
    pub cors_origin: String,
}

fn opt_env(key: &str) -> Option<String> {
    env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

impl AppConfig {
    pub fn from_env() -> Self {
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.trim().parse::<u16>().ok())
            .unwrap_or(8080);

        let app_public_url = opt_env("APP_PUBLIC_URL")
            .map(|u| u.trim_end_matches('/').to_string())
            .unwrap_or_else(|| format!("http://localhost:{port}"));

        let mongodb_uri = opt_env("MONGODB_URI");

        let mongodb_db_name = opt_env("MONGODB_DB_NAME")
            .or_else(|| mongodb_uri.as_deref().and_then(extract_db_name_from_uri))
            .unwrap_or_else(|| "metalearn_ai".to_string());

        let mongodb_min_pool_size = env::var("MONGODB_MIN_POOL_SIZE")
            .ok()
            .and_then(|v| v.trim().parse::<u32>().ok())
            .unwrap_or(2)
            .clamp(1, 50);

        let mongodb_max_pool_size = env::var("MONGODB_MAX_POOL_SIZE")
            .ok()
            .and_then(|v| v.trim().parse::<u32>().ok())
            .unwrap_or(20)
            .clamp(mongodb_min_pool_size, 200);

        let mongodb_max_idle_secs = env::var("MONGODB_MAX_IDLE_SECS")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(60)
            .clamp(10, 600);

        let gemini_api_keys = env::var("GEMINI_API_KEYS")
            .unwrap_or_default()
            .split(';')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>();

        let gemini_model = opt_env("GEMINI_MODEL").unwrap_or_else(|| "gemini-2.5-flash".to_string());
        let gemini_fast_model =
            opt_env("GEMINI_FAST_MODEL").unwrap_or_else(|| gemini_model.clone());
        let gemini_deep_model =
            opt_env("GEMINI_DEEP_MODEL").unwrap_or_else(|| gemini_model.clone());

        let (jwt_secret, jwt_ephemeral) = match opt_env("JWT_SECRET").filter(|v| v.len() >= 16) {
            Some(secret) => (secret, false),
            None => {
                let mut bytes = [0u8; 48];
                OsRng.fill_bytes(&mut bytes);
                (URL_SAFE_NO_PAD.encode(bytes), true)
            }
        };

        let guest_session_secret = opt_env("GUEST_SESSION_SECRET")
            .filter(|v| v.len() >= 16)
            .unwrap_or_else(|| {
                use sha2::{Digest, Sha256};
                let mut h = Sha256::new();
                h.update(b"metalearn-guest-session-secret-v1:");
                h.update(jwt_secret.as_bytes());
                hex::encode(h.finalize())
            });

        let mlc_daily_cap = env::var("MLC_DAILY_CAP")
            .ok()
            .and_then(|v| v.trim().parse::<i64>().ok())
            .unwrap_or(500)
            .clamp(50, 100_000);

        let mlc_min_submit_duration_sec = env::var("MLC_MIN_SUBMIT_DURATION_SEC")
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .unwrap_or(10)
            .clamp(1, 300);

        // Zero hardcoded default admin credentials — bootstrap ONLY when explicitly provided via env!
        let admin_init_username = opt_env("ADMIN_INIT_USERNAME");
        let admin_init_password = opt_env("ADMIN_INIT_PASSWORD");
        let admin_init_email = opt_env("ADMIN_INIT_EMAIL");

        let otp_pepper = opt_env("OTP_PEPPER");
        let otp_provider = opt_env("OTP_PROVIDER")
            .map(|v| v.to_ascii_lowercase())
            .unwrap_or_else(|| "auto".to_string());
        let otp_webhook_url = opt_env("OTP_WEBHOOK_URL");
        let otp_webhook_secret = opt_env("OTP_WEBHOOK_SECRET");

        let resend_api_key = opt_env("RESEND_API_KEY");
        let smtp_host = opt_env("SMTP_HOST");
        let smtp_port = env::var("SMTP_PORT")
            .ok()
            .and_then(|v| v.trim().parse::<u16>().ok())
            .unwrap_or(587);
        let smtp_user = opt_env("SMTP_USER");
        let smtp_pass = opt_env("SMTP_PASS");
        let smtp_from = opt_env("SMTP_FROM");
        let resend_from_email = opt_env("RESEND_FROM_EMAIL")
            .or_else(|| smtp_from.clone())
            .unwrap_or_else(|| "MetaLearn AI <no-reply@metalearn.vn>".to_string());

        let media_storage_dir = opt_env("MEDIA_STORAGE_DIR").map(PathBuf::from);
        let s3_endpoint = opt_env("S3_ENDPOINT");
        let s3_bucket = opt_env("S3_BUCKET");
        let s3_access_key = opt_env("S3_ACCESS_KEY");
        let s3_secret_key = opt_env("S3_SECRET_KEY");
        let cloudinary_url = opt_env("CLOUDINARY_URL");

        let static_dir = resolve_static_dir(opt_env("STATIC_DIR"));
        let cors_origin = opt_env("CORS_ORIGIN").unwrap_or_else(|| "*".to_string());

        Self {
            port,
            app_public_url,
            mongodb_uri,
            mongodb_db_name,
            mongodb_min_pool_size,
            mongodb_max_pool_size,
            mongodb_max_idle_secs,
            gemini_api_keys,
            gemini_model,
            gemini_fast_model,
            gemini_deep_model,
            jwt_secret,
            jwt_ephemeral,
            guest_session_secret,
            mlc_daily_cap,
            mlc_min_submit_duration_sec,
            admin_init_username,
            admin_init_password,
            admin_init_email,
            otp_pepper,
            otp_provider,
            otp_webhook_url,
            otp_webhook_secret,
            resend_api_key,
            resend_from_email,
            smtp_host,
            smtp_port,
            smtp_user,
            smtp_pass,
            smtp_from,
            media_storage_dir,
            s3_endpoint,
            s3_bucket,
            s3_access_key,
            s3_secret_key,
            cloudinary_url,
            static_dir,
            cors_origin,
        }
    }

    pub fn effective_otp_pepper(&self) -> &str {
        self.otp_pepper
            .as_deref()
            .unwrap_or(self.jwt_secret.as_str())
    }

    pub fn has_email_transport(&self) -> bool {
        self.otp_webhook_url.is_some()
            || self.resend_api_key.is_some()
            || (self.smtp_host.is_some() && self.smtp_user.is_some() && self.smtp_pass.is_some())
    }
}

fn resolve_static_dir(configured: Option<String>) -> PathBuf {
    if let Some(dir) = configured
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
    {
        let path = PathBuf::from(dir);
        if path.exists() {
            return path;
        }
        let fallback = PathBuf::from("../frontend/dist");
        if fallback.exists() {
            return fallback;
        }
        return path;
    }

    let primary = PathBuf::from("./static");
    if primary.exists() {
        return primary;
    }
    let fallback = PathBuf::from("../frontend/dist");
    if fallback.exists() {
        return fallback;
    }
    primary
}

fn extract_db_name_from_uri(uri: &str) -> Option<String> {
    let without_scheme = uri.split("://").nth(1)?;
    let after_host = without_scheme.split('/').nth(1)?;
    let db_part = after_host.split('?').next()?.trim();
    if db_part.is_empty() {
        None
    } else {
        Some(db_part.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_db_name_from_uri() {
        assert_eq!(
            extract_db_name_from_uri(
                "mongodb+srv://u:p@cluster.mongodb.net/my_db?retryWrites=true"
            ),
            Some("my_db".to_string())
        );
        assert_eq!(
            extract_db_name_from_uri("mongodb://localhost:27017/"),
            None
        );
        assert_eq!(
            extract_db_name_from_uri("mongodb://localhost:27017/metalearn?authSource=admin"),
            Some("metalearn".to_string())
        );
    }
}
