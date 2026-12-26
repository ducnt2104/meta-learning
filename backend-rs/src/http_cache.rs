//! HTTP caching helpers: deterministic Weak ETag (SHA-256), `If-None-Match` -> `304 Not Modified`,
//! and standardized `Cache-Control` policies for catalog, discovery, and private profile/wallet routes.

use axum::body::Body;
use axum::http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode};
use axum::response::Response;
use serde::Serialize;
use sha2::{Digest, Sha256};

pub struct CachePolicy;

impl CachePolicy {
    /// Static/semi-static catalog data (e.g. Shop Catalog, Unified Labs, Economy Config).
    pub const PUBLIC_CATALOG: &'static str = "public, max-age=60, stale-while-revalidate=300";
    /// Fast public exam & leaderboard endpoints (low TTL + stale-while-revalidate).
    pub const PUBLIC_FAST: &'static str = "public, max-age=10, stale-while-revalidate=60";
    /// Frequently updated public discovery feeds (Exams, Banks, Matrices, Library, Public Profile).
    pub const PUBLIC_DISCOVERY: &'static str = "public, max-age=10, stale-while-revalidate=60";
    /// Public profile cards & 180-day heatmaps.
    pub const PUBLIC_PROFILE: &'static str = "public, max-age=60, stale-while-revalidate=300";
    /// Authenticated per-user payloads (Wallet, Profile, Personalized Library) that benefit from ETag 304.
    pub const PRIVATE_REVALIDATE: &'static str = "private, no-cache";
}

/// Generates a deterministic Weak ETag (`W/"<24-hex-sha256>"`) from response payload bytes.
pub fn compute_weak_etag(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let hex_str = hex::encode(digest);
    format!("W/\"{}\"", &hex_str[..24])
}

fn normalize_etag_opaque(raw: &str) -> &str {
    let trimmed = raw.trim();
    trimmed
        .strip_prefix("W/")
        .or_else(|| trimmed.strip_prefix("w/"))
        .unwrap_or(trimmed)
        .trim()
}

/// Evaluates HTTP `If-None-Match` using RFC 9110 weak comparison (`W/"x"` matches `"x"` and `W/"x"`).
pub fn if_none_match_matches(headers: &HeaderMap, current_etag: &str) -> bool {
    let current_opaque = normalize_etag_opaque(current_etag);
    for value in headers.get_all(header::IF_NONE_MATCH) {
        let Ok(raw) = value.to_str() else {
            continue;
        };
        for candidate in raw.split(',') {
            let trimmed = candidate.trim();
            if trimmed == "*" {
                return true;
            }
            if !trimmed.is_empty() && normalize_etag_opaque(trimmed) == current_opaque {
                return true;
            }
        }
    }
    false
}

/// Serializes `value` once, attaches weak `ETag`, `Cache-Control`, `Vary`, and optional `X-Cache`,
/// and short-circuits with `304 Not Modified` (empty body) when `If-None-Match` matches.
pub fn json_response_with_etag<T: Serialize>(
    req_headers: &HeaderMap,
    value: &T,
    cache_control: &'static str,
    cache_status: Option<&'static str>,
) -> Response {
    let body_bytes = match serde_json::to_vec(value) {
        Ok(b) => b,
        Err(_) => b"{}".to_vec(),
    };
    let etag = compute_weak_etag(&body_bytes);
    let is_not_modified = if_none_match_matches(req_headers, &etag);

    let mut builder = Response::builder()
        .status(if is_not_modified {
            StatusCode::NOT_MODIFIED
        } else {
            StatusCode::OK
        })
        .header(header::CACHE_CONTROL, cache_control)
        .header(header::VARY, "Accept-Encoding, Authorization");

    if let Ok(hv) = HeaderValue::from_str(&etag) {
        builder = builder.header(header::ETAG, hv);
    }
    if let Some(status) = cache_status {
        builder = builder.header(HeaderName::from_static("x-cache"), status);
    }

    if is_not_modified {
        builder
            .body(Body::empty())
            .unwrap_or_else(|_| Response::new(Body::empty()))
    } else {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body_bytes))
            .unwrap_or_else(|_| Response::new(Body::empty()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn weak_etag_is_deterministic_and_matches_rfc9110_weak_comparison() {
        let tag_a = compute_weak_etag(br#"{"a":1}"#);
        let tag_b = compute_weak_etag(br#"{"a":1}"#);
        let tag_c = compute_weak_etag(br#"{"a":2}"#);
        assert_eq!(tag_a, tag_b);
        assert_ne!(tag_a, tag_c);
        assert!(tag_a.starts_with("W/\""));

        let mut h_exact = HeaderMap::new();
        h_exact.insert(header::IF_NONE_MATCH, HeaderValue::from_str(&tag_a).unwrap());
        assert!(if_none_match_matches(&h_exact, &tag_a));

        // Strong tag matches weak tag under weak comparison
        let strong = tag_a.strip_prefix("W/").unwrap();
        let mut h_strong = HeaderMap::new();
        h_strong.insert(header::IF_NONE_MATCH, HeaderValue::from_str(strong).unwrap());
        assert!(if_none_match_matches(&h_strong, &tag_a));

        // Multi-tag list and wildcard
        let mut h_multi = HeaderMap::new();
        let multi_val = format!("W/\"0000\", {tag_a}, \"ffff\"");
        h_multi.insert(header::IF_NONE_MATCH, HeaderValue::from_str(&multi_val).unwrap());
        assert!(if_none_match_matches(&h_multi, &tag_a));

        let mut h_star = HeaderMap::new();
        h_star.insert(header::IF_NONE_MATCH, HeaderValue::from_static("*"));
        assert!(if_none_match_matches(&h_star, &tag_a));

        let mut h_miss = HeaderMap::new();
        h_miss.insert(header::IF_NONE_MATCH, HeaderValue::from_static("W/\"other\""));
        assert!(!if_none_match_matches(&h_miss, &tag_a));
    }

    #[test]
    fn json_response_with_etag_returns_200_then_304_on_match() {
        let payload = json!({ "ok": true, "items": [1, 2, 3] });
        let empty_headers = HeaderMap::new();
        let resp_200 = json_response_with_etag(
            &empty_headers,
            &payload,
            CachePolicy::PUBLIC_CATALOG,
            Some("MISS"),
        );
        assert_eq!(resp_200.status(), StatusCode::OK);
        let etag = resp_200
            .headers()
            .get(header::ETAG)
            .unwrap()
            .to_str()
            .unwrap()
            .to_string();
        assert_eq!(
            resp_200.headers().get(header::CACHE_CONTROL).unwrap(),
            CachePolicy::PUBLIC_CATALOG
        );
        assert_eq!(resp_200.headers().get("x-cache").unwrap(), "MISS");

        let mut req_headers = HeaderMap::new();
        req_headers.insert(header::IF_NONE_MATCH, HeaderValue::from_str(&etag).unwrap());
        let resp_304 = json_response_with_etag(
            &req_headers,
            &payload,
            CachePolicy::PUBLIC_CATALOG,
            Some("HIT"),
        );
        assert_eq!(resp_304.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(resp_304.headers().get(header::ETAG).unwrap(), &etag);
        assert_eq!(resp_304.headers().get("x-cache").unwrap(), "HIT");
    }
}
