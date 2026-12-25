//! Unified page-based (`page`, `limit`, `total`, `totalPages`) and cursor-based
//! (`beforeId`, `limit`, `hasMore`, `nextBeforeId`) pagination helpers.
//! Emits both camelCase (`totalPages`, `hasMore`, `nextBeforeId`) and snake_case
//! (`total_pages`, `has_more`, `next_cursor`) aliases for 100% backward compatibility.

use serde::{Deserialize, Serialize};

/// Exact ceiling page count (`0` when `total == 0`).
pub fn compute_total_pages(total: u64, limit: u64) -> u64 {
    if total == 0 {
        0
    } else {
        total.div_ceil(limit.max(1))
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct PageQuery {
    #[serde(default)]
    pub page: Option<u64>,
    #[serde(default)]
    pub limit: Option<u64>,
}

impl PageQuery {
    /// Resolves `(page, limit, skip)` clamped safely to `[1..=max_limit]`.
    #[allow(dead_code)]
    pub fn resolve(&self, default_limit: u64, max_limit: u64) -> (u64, u64, u64) {
        let page = self.page.unwrap_or(1).max(1);
        let limit = self
            .limit
            .unwrap_or(default_limit)
            .clamp(1, max_limit.max(1));
        let skip = page.saturating_sub(1).saturating_mul(limit);
        (page, limit, skip)
    }

    #[allow(dead_code)]
    pub fn is_explicit(&self) -> bool {
        self.page.is_some() || self.limit.is_some()
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct PageResponse<T: Serialize> {
    pub items: Vec<T>,
    pub page: u64,
    pub limit: u64,
    pub total: u64,
    #[serde(rename = "totalPages")]
    pub total_pages_camel: u64,
    pub total_pages: u64,
    #[serde(rename = "hasMore")]
    pub has_more_camel: bool,
    pub has_more: bool,
}

impl<T: Serialize> PageResponse<T> {
    pub fn new(items: Vec<T>, page: u64, limit: u64, total: u64) -> Self {
        let safe_page = page.max(1);
        let safe_limit = limit.max(1);
        let total_pages = compute_total_pages(total, safe_limit);
        let has_more = safe_page < total_pages;
        Self {
            items,
            page: safe_page,
            limit: safe_limit,
            total,
            total_pages_camel: total_pages,
            total_pages,
            has_more_camel: has_more,
            has_more,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct CursorQuery {
    /// Preferred message/item ID cursor (`?beforeId=...` or `?before_id=...`).
    #[serde(default, rename = "beforeId", alias = "before_id")]
    pub before_id: Option<String>,
    /// Legacy epoch-ms cursor (`?before=1700000000000`) retained for backward compatibility.
    #[serde(default)]
    pub before: Option<String>,
    #[serde(default)]
    pub limit: Option<i64>,
}

impl CursorQuery {
    pub fn resolve_limit(&self, default_limit: i64, max_limit: i64) -> i64 {
        self.limit
            .unwrap_or(default_limit)
            .clamp(1, max_limit.max(1))
    }

    pub fn clean_before_id(&self) -> Option<&str> {
        self.before_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && s.len() <= 128)
    }

    pub fn legacy_before_ms(&self) -> Option<i64> {
        self.before
            .as_deref()
            .and_then(|s| s.trim().parse::<i64>().ok())
            .filter(|&v| v > 0)
    }
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize)]
pub struct CursorResponse<T: Serialize> {
    pub items: Vec<T>,
    pub limit: i64,
    #[serde(rename = "hasMore")]
    pub has_more_camel: bool,
    pub has_more: bool,
    #[serde(rename = "nextBeforeId")]
    pub next_before_id: Option<String>,
    pub next_before_id_snake: Option<String>,
    pub next_cursor: Option<String>,
}

#[allow(dead_code)]
impl<T: Serialize> CursorResponse<T> {
    pub fn new(
        items: Vec<T>,
        limit: i64,
        has_more: bool,
        next_before_id: Option<String>,
        next_cursor: Option<String>,
    ) -> Self {
        Self {
            items,
            limit: limit.max(1),
            has_more_camel: has_more,
            has_more,
            next_before_id_snake: next_before_id.clone(),
            next_before_id,
            next_cursor,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_total_pages_handles_zero_exact_and_remainder() {
        assert_eq!(compute_total_pages(0, 24), 0);
        assert_eq!(compute_total_pages(1, 24), 1);
        assert_eq!(compute_total_pages(24, 24), 1);
        assert_eq!(compute_total_pages(25, 24), 2);
        assert_eq!(compute_total_pages(1000, 24), 42);
        assert_eq!(compute_total_pages(10, 0), 10);
    }

    #[test]
    fn page_response_emits_both_camel_and_snake_fields() {
        let resp = PageResponse::new(vec!["a", "b"], 1, 2, 5);
        let v = serde_json::to_value(&resp).unwrap();
        assert_eq!(v["page"], 1);
        assert_eq!(v["limit"], 2);
        assert_eq!(v["total"], 5);
        assert_eq!(v["totalPages"], 3);
        assert_eq!(v["total_pages"], 3);
        assert_eq!(v["hasMore"], true);
        assert_eq!(v["has_more"], true);

        let last = PageResponse::new(vec!["e"], 3, 2, 5);
        let lv = serde_json::to_value(&last).unwrap();
        assert_eq!(lv["hasMore"], false);
        assert_eq!(lv["has_more"], false);
    }

    #[test]
    fn cursor_query_accepts_before_id_and_legacy_before() {
        let q1: CursorQuery =
            serde_json::from_str(r#"{"beforeId":"msg-123","limit":30}"#).unwrap();
        assert_eq!(q1.clean_before_id(), Some("msg-123"));
        assert_eq!(q1.resolve_limit(30, 100), 30);

        let q2: CursorQuery =
            serde_json::from_str(r#"{"before_id":"msg-456","limit":500}"#).unwrap();
        assert_eq!(q2.clean_before_id(), Some("msg-456"));
        assert_eq!(q2.resolve_limit(30, 100), 100);

        let q3: CursorQuery =
            serde_json::from_str(r#"{"before":"1700000000000"}"#).unwrap();
        assert_eq!(q3.clean_before_id(), None);
        assert_eq!(q3.legacy_before_ms(), Some(1_700_000_000_000));
        assert_eq!(q3.resolve_limit(30, 100), 30);
    }
}
