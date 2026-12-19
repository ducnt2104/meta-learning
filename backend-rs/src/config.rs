use argon2::password_hash::rand_core::{OsRng, RngCore};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use std::env;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub port: u16,
    pub mongodb_uri: Option<String>,
    pub mongodb_db_name: String,
    pub mongodb_min_pool_size: u32,
    pub mongodb_max_pool_size: u32,
    pub enable_demo_login: bool,
    pub gemini_api_keys: Vec<String>,
    pub gemini_model: String,
    pub gemini_fast_model: String,
    pub gemini_deep_model: String,
    pub jwt_secret: String,
    pub jwt_ephemeral: bool,
    pub admin_init_username: String,
    pub admin_init_password: String,
    pub static_dir: PathBuf,
    pub cors_origin: String,
}

impl AppConfig {
    pub fn from_env() -> Self {
        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.trim().parse::<u16>().ok())
            .unwrap_or(8080);

        let mongodb_uri = env::var("MONGODB_URI")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());

        let mongodb_db_name = env::var("MONGODB_DB_NAME")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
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

        let enable_demo_login = env::var("ENABLE_DEMO_LOGIN")
            .ok()
            .map(|v| {
                !matches!(
                    v.trim().to_ascii_lowercase().as_str(),
                    "false" | "0" | "no" | "off"
                )
            })
            .unwrap_or(true);

        let gemini_api_keys = env::var("GEMINI_API_KEYS")
            .unwrap_or_default()
            .split(';')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>();

        let gemini_model = env::var("GEMINI_MODEL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "gemini-2.5-flash".to_string());

        let gemini_fast_model = env::var("GEMINI_FAST_MODEL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| gemini_model.clone());

        let gemini_deep_model = env::var("GEMINI_DEEP_MODEL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| gemini_model.clone());

        let (jwt_secret, jwt_ephemeral) = match env::var("JWT_SECRET")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| v.len() >= 16)
        {
            Some(secret) => (secret, false),
            None => {
                let mut bytes = [0u8; 48];
                OsRng.fill_bytes(&mut bytes);
                (URL_SAFE_NO_PAD.encode(bytes), true)
            }
        };

        let admin_init_username = env::var("ADMIN_INIT_USERNAME")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "admin".to_string());

        let admin_init_password = env::var("ADMIN_INIT_PASSWORD")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "Admin@123456".to_string());

        let static_dir = resolve_static_dir(env::var("STATIC_DIR").ok());

        let cors_origin = env::var("CORS_ORIGIN")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "*".to_string());

        Self {
            port,
            mongodb_uri,
            mongodb_db_name,
            mongodb_min_pool_size,
            mongodb_max_pool_size,
            enable_demo_login,
            gemini_api_keys,
            gemini_model,
            gemini_fast_model,
            gemini_deep_model,
            jwt_secret,
            jwt_ephemeral,
            admin_init_username,
            admin_init_password,
            static_dir,
            cors_origin,
        }
    }
}

fn resolve_static_dir(configured: Option<String>) -> PathBuf {
    if let Some(dir) = configured.map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        let path = PathBuf::from(dir);
        if path.exists() {
            return path;
        }
        // Keep configured path if fallback doesn't exist either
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
            extract_db_name_from_uri("mongodb+srv://u:p@cluster.mongodb.net/my_db?retryWrites=true"),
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
