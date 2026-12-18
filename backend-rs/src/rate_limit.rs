use crate::error::AppError;
use axum::extract::Request;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone)]
struct Bucket {
    tokens: f64,
    last_refill: Instant,
}

#[derive(Clone)]
pub struct RateLimiter {
    buckets: Arc<Mutex<HashMap<String, Bucket>>>,
    max_entries: usize,
}

impl RateLimiter {
    pub fn new() -> Self {
        Self {
            buckets: Arc::new(Mutex::new(HashMap::new())),
            max_entries: 4096,
        }
    }

    /// Returns true if allowed, false if rate-limited.
    pub fn check(&self, key: &str, capacity: f64, refill_per_sec: f64) -> bool {
        let now = Instant::now();
        let mut guard = match self.buckets.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };

        if guard.len() > self.max_entries {
            let cutoff = Duration::from_secs(300);
            guard.retain(|_, b| now.duration_since(b.last_refill) < cutoff);
            if guard.len() > self.max_entries {
                guard.clear();
            }
        }

        let bucket = guard.entry(key.to_string()).or_insert(Bucket {
            tokens: capacity,
            last_refill: now,
        });

        let elapsed = now.duration_since(bucket.last_refill).as_secs_f64();
        bucket.tokens = (bucket.tokens + elapsed * refill_per_sec).min(capacity);
        bucket.last_refill = now;

        if bucket.tokens >= 1.0 {
            bucket.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self::new()
    }
}

fn client_ip(req: &Request) -> String {
    if let Some(xff) = req.headers().get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
            return first.to_string();
        }
    }
    if let Some(xri) = req.headers().get("x-real-ip").and_then(|v| v.to_str().ok()) {
        let trimmed = xri.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Some(connect_info) = req
        .extensions()
        .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
    {
        return connect_info.0.ip().to_string();
    }
    "unknown".to_string()
}

/// Middleware protecting auth, AI, learning, and public exam submit routes.
pub async fn rate_limit_middleware(
    axum::extract::State(limiter): axum::extract::State<RateLimiter>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path().to_string();
    let method = req.method().as_str();

    let rule = if method == "POST" && path.starts_with("/api/auth/") {
        // 20 burst, 1 req / 2s
        Some(("auth", 20.0, 0.5))
    } else if method == "POST"
        && (path.starts_with("/api/ai/")
            || path == "/api/exams/generate-ai"
            || path.starts_with("/api/learning/onboarding-diagnostic")
            || (path.starts_with("/api/learning/paths/") && path.ends_with("/generate-lab")))
    {
        // 12 burst, 1 req / 3s
        Some(("ai", 12.0, 0.333))
    } else if path.starts_with("/api/learning/") {
        // 40 burst, 2 req / s
        Some(("learning", 40.0, 2.0))
    } else if method == "POST"
        && path.starts_with("/api/public/exams/")
        && path.ends_with("/submit")
    {
        // 10 burst, 1 req / 3s
        Some(("exam_submit", 10.0, 0.333))
    } else {
        None
    };

    if let Some((bucket_name, capacity, refill)) = rule {
        let ip = client_ip(&req);
        let key = format!("{bucket_name}:{ip}");
        if !limiter.check(&key, capacity, refill) {
            return AppError::rate_limited(
                "Bạn thao tác quá nhanh. Vui lòng chờ vài giây rồi thử lại.",
            )
            .into_response();
        }
    }

    next.run(req).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_bucket_blocks_after_capacity() {
        let limiter = RateLimiter::new();
        assert!(limiter.check("auth:1.2.3.4", 2.0, 0.01));
        assert!(limiter.check("auth:1.2.3.4", 2.0, 0.01));
        assert!(!limiter.check("auth:1.2.3.4", 2.0, 0.01));
        // Different IP stays isolated
        assert!(limiter.check("auth:5.6.7.8", 2.0, 0.01));
    }
}
