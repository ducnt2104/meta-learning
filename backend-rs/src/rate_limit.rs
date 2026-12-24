use crate::error::AppError;
use axum::extract::Request;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use dashmap::DashMap;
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

/// Sliding-window OTP rate limiter enforcing per-email 60s cooldown and 5/hour cap per email & IP.
pub struct OtpRateLimiter {
    email_hits: DashMap<String, Vec<Instant>>,
    ip_hits: DashMap<String, Vec<Instant>>,
    max_entries: usize,
}

impl OtpRateLimiter {
    pub fn new() -> Self {
        Self {
            email_hits: DashMap::new(),
            ip_hits: DashMap::new(),
            max_entries: 4096,
        }
    }

    /// Checks 60s email cooldown and hourly quota for both email and IP.
    /// Returns `Err((retry_after_secs, reason_vi))` when blocked.
    pub fn check_allowed(
        &self,
        email: &str,
        ip: &str,
        cooldown_secs: u64,
        max_per_hour: usize,
    ) -> Result<(), (u64, String)> {
        let now = Instant::now();
        let hour = Duration::from_secs(3600);
        let cooldown = Duration::from_secs(cooldown_secs);

        if let Some(mut hits) = self.email_hits.get_mut(email) {
            hits.retain(|t| now.duration_since(*t) < hour);
            if let Some(last) = hits.last() {
                let elapsed = now.duration_since(*last);
                if elapsed < cooldown {
                    let wait = (cooldown - elapsed).as_secs().max(1);
                    return Err((
                        wait,
                        format!("Vui lòng chờ {wait} giây trước khi yêu cầu gửi lại mã OTP."),
                    ));
                }
            }
            if hits.len() >= max_per_hour {
                return Err((
                    300,
                    "Email này đã vượt quá giới hạn 5 lần yêu cầu mã OTP mỗi giờ. Vui lòng thử lại sau."
                        .to_string(),
                ));
            }
        }

        if let Some(mut hits) = self.ip_hits.get_mut(ip) {
            hits.retain(|t| now.duration_since(*t) < hour);
            if hits.len() >= max_per_hour {
                return Err((
                    300,
                    "Địa chỉ mạng của bạn đã vượt quá giới hạn 5 lần yêu cầu mã OTP mỗi giờ. Vui lòng thử lại sau."
                        .to_string(),
                ));
            }
        }

        Ok(())
    }

    pub fn record_sent(&self, email: &str, ip: &str) {
        let now = Instant::now();
        let hour = Duration::from_secs(3600);

        if self.email_hits.len() > self.max_entries {
            self.email_hits.clear();
        }
        if self.ip_hits.len() > self.max_entries {
            self.ip_hits.clear();
        }

        let mut eh = self.email_hits.entry(email.to_string()).or_default();
        eh.retain(|t| now.duration_since(*t) < hour);
        eh.push(now);

        let mut ih = self.ip_hits.entry(ip.to_string()).or_default();
        ih.retain(|t| now.duration_since(*t) < hour);
        ih.push(now);
    }
}

impl Default for OtpRateLimiter {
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

/// Middleware protecting auth, AI, learning, feedback, and public exam submit routes.
pub async fn rate_limit_middleware(
    axum::extract::State(limiter): axum::extract::State<RateLimiter>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path().to_string();
    let method = req.method().as_str();

    let rule = if method == "POST" && path.starts_with("/api/auth/") {
        Some(("auth", 20.0, 0.5))
    } else if method == "POST"
        && (path.starts_with("/api/ai/")
            || path == "/api/exams/generate-ai"
            || path == "/api/exams/ai-enrich"
            || path.starts_with("/api/learning/onboarding-diagnostic")
            || path == "/api/learning/photo-to-study"
            || path == "/api/learning/socratic-hint"
            || (path.starts_with("/api/learning/paths/")
                && (path.ends_with("/generate-lab")
                    || path.ends_with("/generate-modules/stream")
                    || path.ends_with("/mindmap"))))
    {
        Some(("ai", 12.0, 0.333))
    } else if method == "POST" && path == "/api/feedback" {
        Some(("feedback", 6.0, 0.1))
    } else if path.starts_with("/api/learning/") {
        Some(("learning", 40.0, 2.0))
    } else if method == "POST"
        && path.starts_with("/api/public/exams/")
        && path.ends_with("/submit")
    {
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
        assert!(limiter.check("auth:5.6.7.8", 2.0, 0.01));
    }

    #[test]
    fn otp_rate_limiter_enforces_cooldown_and_hourly_cap() {
        let otp = OtpRateLimiter::new();
        assert!(otp.check_allowed("a@b.com", "1.1.1.1", 60, 5).is_ok());
        otp.record_sent("a@b.com", "1.1.1.1");
        // Immediately hits 60s cooldown for same email
        assert!(otp.check_allowed("a@b.com", "1.1.1.1", 60, 5).is_err());

        // Different emails from same IP hit 5/hour IP cap
        for i in 0..4 {
            let em = format!("u{i}@b.com");
            assert!(otp.check_allowed(&em, "1.1.1.1", 60, 5).is_ok());
            otp.record_sent(&em, "1.1.1.1");
        }
        assert!(otp.check_allowed("u99@b.com", "1.1.1.1", 60, 5).is_err());
        // Different IP still allowed
        assert!(otp.check_allowed("u99@b.com", "2.2.2.2", 60, 5).is_ok());
    }
}
