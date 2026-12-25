use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct ErrorBody {
    pub error: String,
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_after_sec: Option<u64>,
}

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{message}")]
    BadRequest { code: &'static str, message: String },

    #[error("{message}")]
    Unauthorized { code: &'static str, message: String },

    #[error("{message}")]
    Forbidden { code: &'static str, message: String },

    #[error("{message}")]
    ItemNotOwned { item_id: String, message: String },

    #[error("{message}")]
    NotFound { code: &'static str, message: String },

    #[error("{message}")]
    Conflict { code: &'static str, message: String },

    #[error("{message}")]
    Gone { code: &'static str, message: String },

    #[error("{message}")]
    TooManyRequests { code: &'static str, message: String },

    #[error("{message}")]
    SlowMode { retry_after_sec: u64, message: String },

    #[error("{message}")]
    ServiceUnavailable { code: &'static str, message: String },

    #[error("{message}")]
    Internal { code: &'static str, message: String },
}

impl AppError {
    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::BadRequest {
            code: "BAD_REQUEST",
            message: message.into(),
        }
    }

    pub fn validation(code: &'static str, message: impl Into<String>) -> Self {
        Self::BadRequest {
            code,
            message: message.into(),
        }
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::Unauthorized {
            code: "UNAUTHORIZED",
            message: message.into(),
        }
    }

    pub fn forbidden(code: &'static str, message: impl Into<String>) -> Self {
        Self::Forbidden {
            code,
            message: message.into(),
        }
    }

    pub fn item_not_owned(item_id: impl Into<String>, message: impl Into<String>) -> Self {
        Self::ItemNotOwned {
            item_id: item_id.into(),
            message: message.into(),
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::NotFound {
            code: "NOT_FOUND",
            message: message.into(),
        }
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self::Conflict {
            code: "CONFLICT",
            message: message.into(),
        }
    }

    pub fn conflict_code(code: &'static str, message: impl Into<String>) -> Self {
        Self::Conflict {
            code,
            message: message.into(),
        }
    }

    pub fn gone(code: &'static str, message: impl Into<String>) -> Self {
        Self::Gone {
            code,
            message: message.into(),
        }
    }

    pub fn rate_limited(message: impl Into<String>) -> Self {
        Self::TooManyRequests {
            code: "RATE_LIMITED",
            message: message.into(),
        }
    }

    pub fn slow_mode(retry_after_sec: u64, message: impl Into<String>) -> Self {
        Self::SlowMode {
            retry_after_sec: retry_after_sec.max(1),
            message: message.into(),
        }
    }

    pub fn code_str(&self) -> &'static str {
        match self {
            AppError::BadRequest { code, .. }
            | AppError::Unauthorized { code, .. }
            | AppError::Forbidden { code, .. }
            | AppError::NotFound { code, .. }
            | AppError::Conflict { code, .. }
            | AppError::Gone { code, .. }
            | AppError::TooManyRequests { code, .. }
            | AppError::ServiceUnavailable { code, .. }
            | AppError::Internal { code, .. } => code,
            AppError::ItemNotOwned { .. } => "ITEM_NOT_OWNED",
            AppError::SlowMode { .. } => "SLOW_MODE",
        }
    }

    pub fn retry_after_sec(&self) -> Option<u64> {
        match self {
            AppError::SlowMode { retry_after_sec, .. } => Some(*retry_after_sec),
            _ => None,
        }
    }

    pub fn db_unavailable() -> Self {
        Self::ServiceUnavailable {
            code: "DB_UNAVAILABLE",
            message: "Cơ sở dữ liệu MongoDB chưa sẵn sàng. Vui lòng thử lại sau.".to_string(),
        }
    }

    pub fn internal(message: impl Into<String>) -> Self {
        Self::Internal {
            code: "INTERNAL_ERROR",
            message: message.into(),
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message, item_id, retry_after_sec) = match self {
            AppError::BadRequest { code, message } => {
                (StatusCode::BAD_REQUEST, code, message, None, None)
            }
            AppError::Unauthorized { code, message } => {
                (StatusCode::UNAUTHORIZED, code, message, None, None)
            }
            AppError::Forbidden { code, message } => {
                (StatusCode::FORBIDDEN, code, message, None, None)
            }
            AppError::ItemNotOwned { item_id, message } => {
                (StatusCode::FORBIDDEN, "ITEM_NOT_OWNED", message, Some(item_id), None)
            }
            AppError::NotFound { code, message } => {
                (StatusCode::NOT_FOUND, code, message, None, None)
            }
            AppError::Conflict { code, message } => {
                (StatusCode::CONFLICT, code, message, None, None)
            }
            AppError::Gone { code, message } => (StatusCode::GONE, code, message, None, None),
            AppError::TooManyRequests { code, message } => {
                (StatusCode::TOO_MANY_REQUESTS, code, message, None, None)
            }
            AppError::SlowMode {
                retry_after_sec,
                message,
            } => (
                StatusCode::TOO_MANY_REQUESTS,
                "SLOW_MODE",
                message,
                None,
                Some(retry_after_sec),
            ),
            AppError::ServiceUnavailable { code, message } => {
                (StatusCode::SERVICE_UNAVAILABLE, code, message, None, None)
            }
            AppError::Internal { code, message } => {
                (StatusCode::INTERNAL_SERVER_ERROR, code, message, None, None)
            }
        };

        (
            status,
            Json(ErrorBody {
                error: message,
                code: code.to_string(),
                item_id,
                retry_after_sec,
            }),
        )
            .into_response()
    }
}

impl From<mongodb::error::Error> for AppError {
    fn from(err: mongodb::error::Error) -> Self {
        tracing::error!(error = %err, "MongoDB error");
        let msg = err.to_string();
        if msg.contains("E11000") || msg.contains("duplicate key") {
            return AppError::conflict("Dữ liệu bị trùng lặp (khóa duy nhất đã tồn tại).");
        }
        AppError::internal("Lỗi thao tác cơ sở dữ liệu.")
    }
}

pub type AppResult<T> = Result<T, AppError>;
