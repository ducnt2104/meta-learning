//! Unified L1 (Moka in-memory LRU) + L2 (MongoDB `ai_content_cache`, 14-day TTL)
//! content-hash cache for all Gemini AI endpoints (both JSON and SSE streaming).
//!
//! - L1 hit: `< 1ms`, zero DB I/O, zero Gemini tokens.
//! - L2 hit: `< 30ms` via unique `cache_key` index, backfills L1, zero Gemini tokens.

use crate::matching::normalize_vn;
use crate::models::AiContentCacheEntry;
use crate::state::AppState;
use axum::response::sse::Event as SseEvent;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use sha2::{Digest, Sha256};

/// Normalizes text for deterministic content hashing (lowercase, diacritic-folded, single-spaced).
pub fn normalize_hash_segment(raw: &str) -> String {
    normalize_vn(raw)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Normalizes exact text without folding diacritics (for OCR-fix where Vietnamese accents matter).
pub fn normalize_exact_segment(raw: &str) -> String {
    raw.trim()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Computes a deterministic `<namespace>:<64-hex-sha256>` cache key from normalized parts.
pub fn build_content_hash_key(namespace: &str, parts: &[&str]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(namespace.trim().as_bytes());
    for part in parts {
        hasher.update(b"|");
        hasher.update(part.as_bytes());
    }
    format!("{}:{}", namespace.trim(), hex::encode(hasher.finalize()))
}

/// Looks up `cache_key` in L1 Moka (`ai_cache`), then L2 MongoDB `ai_content_cache`.
/// Returns `Some((payload, source_tag))` where `source_tag` is `"ai_mem_cache"` or `"ai_db_cache"`.
pub async fn get_cached_ai(state: &AppState, cache_key: &str) -> Option<(String, String)> {
    if let Some((cached, source)) = state.cache.ai_cache.get(cache_key).await {
        state.cache.record_hit();
        let tag = if source == "ai" {
            "ai_mem_cache".to_string()
        } else {
            source
        };
        return Some((cached, tag));
    }

    if let Ok(db) = state.db.get().await {
        let col = db.collection::<AiContentCacheEntry>("ai_content_cache");
        if let Ok(Some(hit_doc)) = col.find_one(doc! { "cache_key": cache_key }).await {
            if !hit_doc.payload_json.trim().is_empty() {
                let _ = col
                    .update_one(
                        doc! { "cache_key": cache_key },
                        doc! { "$inc": { "hit_count": 1_i64 } },
                    )
                    .await;
                state
                    .cache
                    .ai_cache
                    .insert(
                        cache_key.to_string(),
                        (hit_doc.payload_json.clone(), "ai_db_cache".to_string()),
                    )
                    .await;
                state.cache.record_hit();
                return Some((hit_doc.payload_json, "ai_db_cache".to_string()));
            }
        }
    }

    state.cache.record_miss();
    None
}

/// Writes an AI response into both L1 Moka and L2 MongoDB `ai_content_cache` (14-day TTL).
pub async fn put_cached_ai(
    state: &AppState,
    cache_key: &str,
    topic: &str,
    level: &str,
    goal: &str,
    payload: &str,
) {
    let clean = payload.trim();
    if clean.is_empty() {
        return;
    }
    state
        .cache
        .ai_cache
        .insert(
            cache_key.to_string(),
            (clean.to_string(), "ai".to_string()),
        )
        .await;

    if let Ok(db) = state.db.get().await {
        let entry = AiContentCacheEntry {
            cache_key: cache_key.to_string(),
            normalized_topic: normalize_hash_segment(topic),
            level: level.to_string(),
            goal: goal.to_string(),
            version: "v5".to_string(),
            payload_json: clean.to_string(),
            source: "ai".to_string(),
            hit_count: 1,
            created_at: BsonDateTime::now(),
        };
        let _ = db
            .collection::<AiContentCacheEntry>("ai_content_cache")
            .replace_one(doc! { "cache_key": &entry.cache_key }, &entry)
            .upsert(true)
            .await;
    }
}

/// Formats a named JSON SSE event cleanly.
pub fn sse_json_event(event_name: &str, payload: &serde_json::Value) -> SseEvent {
    SseEvent::default()
        .event(event_name)
        .data(payload.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_hash_key_normalizes_whitespace_and_vietnamese_diacritics() {
        let a = normalize_hash_segment("  Định   luật   Ôm  cho toàn mạch ");
        let b = normalize_hash_segment("dinh luat om cho toan mach");
        assert_eq!(a, b);

        let k1 = build_content_hash_key("explain_v5", &["toan", &a]);
        let k2 = build_content_hash_key("explain_v5", &["toan", &b]);
        let k3 = build_content_hash_key("hint_v5", &["toan", &a]);
        assert_eq!(k1, k2);
        assert_ne!(k1, k3);
        assert!(k1.starts_with("explain_v5:"));
        assert_eq!(k1.len(), "explain_v5:".len() + 64);
    }

    #[test]
    fn exact_segment_preserves_diacritics_for_ocr_fix_cache() {
        let s1 = normalize_exact_segment("  Phản   ứng   hóa học  ");
        let s2 = normalize_exact_segment("Phản ứng hóa học");
        let s3 = normalize_exact_segment("Phản ứng hòa học");
        assert_eq!(s1, s2);
        assert_ne!(s1, s3);
    }

    #[test]
    fn sse_json_event_constructs_without_panicking() {
        let _ev = sse_json_event("progress", &serde_json::json!({ "percent": 50, "stage": "ai_chunk" }));
    }
}
