//! SSRF-Safe Custom Audio URI Resolver (`POST /api/audio/resolve`) & Range Streaming Proxy (`GET /api/audio/proxy`).
//! Strictly allows `https://` public hosts only, resolves DNS via `tokio::net::lookup_host` and blocks
//! ALL loopback, private, link-local, CGNAT, multicast, and IPv6 ULA addresses on every redirect hop (max 3).

use crate::error::{AppError, AppResult};
use crate::state::AppState;
use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::time::Duration;

const MAX_AUDIO_REDIRECTS: usize = 3;
const AUDIO_TIMEOUT_SECS: u64 = 10;

/// Checks if an IPv4/IPv6 address is private, loopback, link-local, CGNAT, multicast, or otherwise unsafe for SSRF.
pub fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => is_blocked_ipv6(v6),
    }
}

fn is_blocked_ipv4(v4: Ipv4Addr) -> bool {
    let o = v4.octets();
    v4.is_loopback()
        || v4.is_private()
        || v4.is_link_local()
        || v4.is_broadcast()
        || v4.is_documentation()
        || v4.is_unspecified()
        || v4.is_multicast()
        || (o[0] == 100 && (64..=127).contains(&o[1])) // CGNAT 100.64.0.0/10
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)    // IETF protocol assignments
        || (o[0] == 198 && (o[1] == 18 || o[1] == 19)) // Benchmark 198.18.0.0/15
        || o[0] >= 240                                 // Reserved / Class E
}

fn is_blocked_ipv6(v6: Ipv6Addr) -> bool {
    if let Some(mapped) = v6.to_ipv4_mapped() {
        return is_blocked_ipv4(mapped);
    }
    let segs = v6.segments();
    v6.is_loopback()
        || v6.is_unspecified()
        || v6.is_multicast()
        || (segs[0] & 0xfe00) == 0xfc00 // Unique local fc00::/7 (ULA)
        || (segs[0] & 0xffc0) == 0xfe80 // Link-local fe80::/10
        || (segs[0] & 0xffc0) == 0xfec0 // Site-local deprecated
}

/// Parses and validates an audio URL strictly (must be `https://`, non-empty public host, no credentials).
pub fn parse_and_validate_https_url(raw: &str) -> AppResult<reqwest::Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 1024 {
        return Err(AppError::validation(
            "INVALID_AUDIO_URL",
            "Đường dẫn âm thanh phải từ 1 đến 1024 ký tự.",
        ));
    }
    let url = reqwest::Url::parse(trimmed).map_err(|_| {
        AppError::validation(
            "INVALID_AUDIO_URL",
            "Đường dẫn không đúng định dạng URL hợp lệ.",
        )
    })?;
    if url.scheme() != "https" {
        return Err(AppError::validation(
            "HTTPS_ONLY",
            "Chỉ hỗ trợ đường dẫn âm thanh an toàn bắt đầu bằng https://.",
        ));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::validation(
            "INVALID_AUDIO_URL",
            "Không hỗ trợ URL chứa thông tin xác thực.",
        ));
    }
    let host = url.host_str().ok_or_else(|| {
        AppError::validation("INVALID_AUDIO_URL", "URL không chứa tên miền hợp lệ.")
    })?;
    let host_lower = host.to_ascii_lowercase();
    if host_lower == "localhost"
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
    {
        return Err(AppError::forbidden(
            "SSRF_BLOCKED",
            "Không được phép truy cập địa chỉ nội bộ vì lý do bảo mật.",
        ));
    }
    if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
        if is_blocked_ip(ip) {
            return Err(AppError::forbidden(
                "SSRF_BLOCKED",
                "Địa chỉ IP nội bộ hoặc riêng tư bị chặn vì lý do bảo mật.",
            ));
        }
    }
    Ok(url)
}

async fn resolve_and_verify_public_host(url: &reqwest::Url) -> AppResult<()> {
    let host = url
        .host_str()
        .ok_or_else(|| AppError::validation("INVALID_AUDIO_URL", "Thiếu tên miền."))?;
    let port = url.port_or_known_default().unwrap_or(443);
    let addrs = tokio::time::timeout(
        Duration::from_secs(4),
        tokio::net::lookup_host((host, port)),
    )
    .await
    .map_err(|_| {
        AppError::validation(
            "AUDIO_DNS_TIMEOUT",
            "Quá thời gian phân giải tên miền nguồn âm thanh.",
        )
    })?
    .map_err(|_| {
        AppError::validation(
            "AUDIO_DNS_FAILED",
            "Không thể kết nối tới tên miền nguồn âm thanh.",
        )
    })?;

    let mut count = 0usize;
    for addr in addrs {
        count += 1;
        if is_blocked_ip(addr.ip()) {
            return Err(AppError::forbidden(
                "SSRF_BLOCKED",
                "Nguồn âm thanh trỏ về địa chỉ mạng nội bộ không được phép.",
            ));
        }
    }
    if count == 0 {
        return Err(AppError::validation(
            "AUDIO_DNS_FAILED",
            "Không tìm thấy địa chỉ máy chủ cho liên kết âm thanh.",
        ));
    }
    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
struct AudioProxyClaims {
    url: String,
    exp: usize,
}

fn sign_proxy_token(url: &str, secret: &str) -> AppResult<String> {
    let exp = (chrono::Utc::now().timestamp() + 3600).max(0) as usize;
    encode(
        &Header::new(Algorithm::HS256),
        &AudioProxyClaims {
            url: url.to_string(),
            exp,
        },
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|_| AppError::internal("Không thể ký mã token phát âm thanh."))
}

fn verify_proxy_token(token: &str, secret: &str) -> AppResult<String> {
    let data = decode::<AudioProxyClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .map_err(|_| AppError::unauthorized("Mã phiên phát âm thanh không hợp lệ hoặc đã hết hạn."))?;
    Ok(data.claims.url)
}

fn infer_title(url: &reqwest::Url) -> String {
    url.path_segments()
        .and_then(|mut s| s.next_back())
        .filter(|s| !s.is_empty())
        .map(|s| {
            s.split('.')
                .next()
                .unwrap_or(s)
                .replace(['-', '_'], " ")
                .trim()
                .to_string()
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| url.host_str().unwrap_or("Âm thanh tùy chỉnh").to_string())
}

fn is_supported_audio_content_type(ct: &str) -> bool {
    let lower = ct.to_ascii_lowercase();
    lower.starts_with("audio/")
        || lower.contains("application/ogg")
        || lower.contains("application/vnd.apple.mpegurl")
        || lower.contains("application/x-mpegurl")
        || lower.contains("application/octet-stream")
}

fn build_no_redirect_client() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(AUDIO_TIMEOUT_SECS))
        .user_agent("MetaLearnAudioProxy/3.0")
        .build()
        .map_err(|_| AppError::internal("Không thể khởi tạo HTTP client phát âm thanh."))
}

async fn follow_safe_redirects(
    client: &reqwest::Client,
    initial_url: reqwest::Url,
    range_header: Option<&str>,
    head_only: bool,
) -> AppResult<(reqwest::Url, reqwest::Response)> {
    let mut current = initial_url;
    for hop in 0..=MAX_AUDIO_REDIRECTS {
        resolve_and_verify_public_host(&current).await?;
        let mut req = if head_only {
            client.head(current.clone())
        } else {
            client.get(current.clone())
        };
        if let Some(range) = range_header {
            req = req.header(header::RANGE, range);
        }
        let resp = req.send().await.map_err(|_| {
            AppError::validation(
                "AUDIO_FETCH_FAILED",
                "Không thể kết nối tới liên kết âm thanh (quá thời gian hoặc máy chủ từ chối).",
            )
        })?;

        if resp.status().is_redirection() {
            if hop == MAX_AUDIO_REDIRECTS {
                return Err(AppError::validation(
                    "TOO_MANY_REDIRECTS",
                    "Liên kết âm thanh chuyển hướng quá nhiều lần (tối đa 3 lần).",
                ));
            }
            let loc = resp
                .headers()
                .get(header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| {
                    AppError::validation("INVALID_REDIRECT", "Liên kết chuyển hướng không hợp lệ.")
                })?;
            let next_url = current.join(loc).map_err(|_| {
                AppError::validation("INVALID_REDIRECT", "URL chuyển hướng không hợp lệ.")
            })?;
            current = parse_and_validate_https_url(next_url.as_str())?;
            continue;
        }
        return Ok((current, resp));
    }
    Err(AppError::validation(
        "TOO_MANY_REDIRECTS",
        "Liên kết âm thanh chuyển hướng quá nhiều lần.",
    ))
}

#[derive(Deserialize)]
pub struct ResolveAudioRequest {
    pub url: String,
}

/// `POST /api/audio/resolve`
pub async fn resolve_audio_uri(
    State(state): State<AppState>,
    Json(req): Json<ResolveAudioRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let initial = parse_and_validate_https_url(&req.url)?;
    let client = build_no_redirect_client()?;

    // Probe via HEAD first, fallback to small Range GET if upstream rejects HEAD (405/403)
    let (final_url, resp) = match follow_safe_redirects(&client, initial.clone(), None, true).await
    {
        Ok((u, r)) if r.status().is_success() => (u, r),
        _ => follow_safe_redirects(&client, initial, Some("bytes=0-1023"), false).await?,
    };

    if !resp.status().is_success() {
        return Err(AppError::validation(
            "AUDIO_UNAVAILABLE",
            format!(
                "Nguồn âm thanh phản hồi mã lỗi {}. Hãy thử link âm thanh trực tiếp (.mp3, .ogg, .m4a, .wav) hoặc dùng nhạc nền tích hợp.",
                resp.status().as_u16()
            ),
        ));
    }

    let content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();

    let path_lower = final_url.path().to_ascii_lowercase();
    let looks_direct_ext = [
        ".mp3", ".ogg", ".oga", ".m4a", ".wav", ".aac", ".flac", ".opus", ".webm", ".m3u8",
    ]
    .iter()
    .any(|ext| path_lower.ends_with(ext));

    if !is_supported_audio_content_type(&content_type) && !looks_direct_ext {
        return Err(AppError::validation(
            "UNSUPPORTED_AUDIO_CONTENT",
            "Liên kết này không trả về luồng âm thanh trực tiếp (audio/*). Bạn hãy dùng link trực tiếp (.mp3, .ogg, .m4a, .wav) hoặc chuyển sang Nhạc nền Tập trung tích hợp.",
        ));
    }

    let token = sign_proxy_token(final_url.as_str(), &state.config.jwt_secret)?;
    let proxy_url = format!("/api/audio/proxy?token={token}");
    let content_length = resp
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok());
    let is_radio = content_length.is_none() || content_type.contains("mpegurl");

    Ok(Json(json!({
        "ok": true,
        "title": infer_title(&final_url),
        "content_type": content_type,
        "stream_url": final_url.as_str(),
        "proxy_url": proxy_url,
        "token": token,
        "source_kind": if is_radio { "radio" } else { "proxy" },
        "content_length": content_length,
    })))
}

#[derive(Deserialize)]
pub struct ProxyAudioQuery {
    pub token: String,
}

/// `GET /api/audio/proxy?token=<signed_short_token>` — Streams verified public HTTPS audio with Range seeking & CORS.
pub async fn proxy_audio_stream(
    State(state): State<AppState>,
    Query(q): Query<ProxyAudioQuery>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let raw_url = verify_proxy_token(q.token.trim(), &state.config.jwt_secret)?;
    let initial = parse_and_validate_https_url(&raw_url)?;
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());

    let client = build_no_redirect_client()?;
    let (_final_url, upstream) = follow_safe_redirects(&client, initial, range, false).await?;

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::OK);
    let mut resp_builder = Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "private, max-age=300");

    for hname in [
        header::CONTENT_TYPE,
        header::CONTENT_LENGTH,
        header::CONTENT_RANGE,
        header::ACCEPT_RANGES,
    ] {
        if let Some(val) = upstream.headers().get(&hname) {
            resp_builder = resp_builder.header(&hname, val);
        }
    }
    if upstream.headers().get(header::ACCEPT_RANGES).is_none() {
        resp_builder = resp_builder.header(header::ACCEPT_RANGES, "bytes");
    }

    let body = Body::from_stream(upstream.bytes_stream());
    resp_builder
        .body(body)
        .map_err(|_| AppError::internal("Không thể truyền luồng âm thanh."))
        .map(IntoResponse::into_response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ssrf_blocker_rejects_loopback_private_cgnat_link_local_and_ula() {
        // Blocked IPv4
        assert!(is_blocked_ip("127.0.0.1".parse().unwrap()));
        assert!(is_blocked_ip("10.0.0.1".parse().unwrap()));
        assert!(is_blocked_ip("172.16.5.1".parse().unwrap()));
        assert!(is_blocked_ip("192.168.1.1".parse().unwrap()));
        assert!(is_blocked_ip("169.254.169.254".parse().unwrap())); // AWS/GCP metadata!
        assert!(is_blocked_ip("100.64.0.1".parse().unwrap())); // CGNAT
        assert!(is_blocked_ip("0.0.0.0".parse().unwrap()));

        // Blocked IPv6
        assert!(is_blocked_ip("::1".parse().unwrap()));
        assert!(is_blocked_ip("fe80::1".parse().unwrap()));
        assert!(is_blocked_ip("fc00::1".parse().unwrap()));
        assert!(is_blocked_ip("fd12:3456::1".parse().unwrap()));
        assert!(is_blocked_ip("::ffff:127.0.0.1".parse().unwrap()));
        assert!(is_blocked_ip("::ffff:169.254.169.254".parse().unwrap()));

        // Allowed Public IPs
        assert!(!is_blocked_ip("8.8.8.8".parse().unwrap()));
        assert!(!is_blocked_ip("1.1.1.1".parse().unwrap()));
        assert!(!is_blocked_ip("2606:4700:4700::1111".parse().unwrap()));

        // URL validator blocks http://, localhost, embedded creds, internal IPs
        assert!(parse_and_validate_https_url("http://example.com/a.mp3").is_err());
        assert!(parse_and_validate_https_url("https://localhost/a.mp3").is_err());
        assert!(parse_and_validate_https_url("https://169.254.169.254/latest").is_err());
        assert!(parse_and_validate_https_url("https://user:pass@example.com/a.mp3").is_err());
        assert!(parse_and_validate_https_url("https://cdn.example.com/focus.mp3").is_ok());
    }
}
