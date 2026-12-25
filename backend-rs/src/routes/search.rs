//! Phase 6 Global Search API (`GET /api/search/global?q=&limit=6`) for the `Ctrl+K` Command Palette.
//! Runs lightweight projected queries in parallel (`tokio::join!`) across 6 groups without ever
//! projecting heavy `questions[]` or leaking authenticated-only items into shared public caches.

use crate::auth::{normalize_custom_code, OptionalAuthUser};
use crate::catalog_registry;
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::matching::normalize_vn;
use crate::state::AppState;
use axum::extract::{Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, Document};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashSet;

#[derive(Deserialize, Default)]
pub struct GlobalSearchQuery {
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchLessonHit {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub subject: String,
    pub kind: String, // "lab" | "lesson"
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchPublicExamHit {
    pub id: String,
    pub code: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub duration_minutes: u32,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchMyExamHit {
    pub id: String,
    pub code: String,
    pub title: String,
    pub subject: String,
    pub visibility: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchClassHit {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub grade: String,
    pub member_count: usize,
    pub is_member: bool,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchShopHit {
    pub id: String,
    pub name: String,
    pub category: String,
    pub mega_group: String,
    pub rarity: String,
    pub price: i64,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalSearchChatRoomHit {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub subject: String,
    pub member_count: usize,
    pub url: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GlobalSearchResponse {
    pub lessons: Vec<GlobalSearchLessonHit>,
    pub public_exams: Vec<GlobalSearchPublicExamHit>,
    pub my_exams: Vec<GlobalSearchMyExamHit>,
    pub classes: Vec<GlobalSearchClassHit>,
    pub shop_items: Vec<GlobalSearchShopHit>,
    pub chat_rooms: Vec<GlobalSearchChatRoomHit>,
}

/// Pure cache-policy selector guaranteeing authenticated global searches ALWAYS bypass
/// shared public caches and emit `CachePolicy::PRIVATE_REVALIDATE`.
pub fn select_global_search_cache_policy(is_authed: bool) -> &'static str {
    if is_authed {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_DISCOVERY
    }
}

/// Pure defensive privacy stripper ensuring anonymous responses NEVER contain `my_exams`
/// or private non-public results.
pub fn strip_private_results_for_anon(mut resp: GlobalSearchResponse) -> GlobalSearchResponse {
    resp.my_exams.clear();
    for cls in &mut resp.classes {
        cls.is_member = false;
    }
    resp
}

fn percent_encode_param(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// Sub-millisecond in-RAM Vietnamese diacritic-insensitive search across all 1,080 catalog items.
pub fn search_shop_items_in_ram(query: &str, limit: usize) -> Vec<GlobalSearchShopHit> {
    let norm_q = normalize_vn(query);
    if norm_q.is_empty() || limit == 0 {
        return Vec::new();
    }
    let tokens: Vec<&str> = norm_q.split_whitespace().filter(|t| !t.is_empty()).collect();
    if tokens.is_empty() {
        return Vec::new();
    }

    let mut scored: Vec<(u32, &catalog_registry::CatalogItem)> = Vec::new();
    for it in catalog_registry::all_items() {
        let name_norm = normalize_vn(it.name);
        let id_norm = it.id.to_ascii_lowercase();
        let desc_norm = if it.description.is_empty() {
            String::new()
        } else {
            normalize_vn(it.description)
        };

        let all_tokens_match = tokens.iter().all(|tok| {
            name_norm.contains(tok)
                || id_norm.contains(tok)
                || desc_norm.contains(tok)
                || it.category.contains(tok)
                || it.mega_group.contains(tok)
                || it.rarity.contains(tok)
                || it.styles.iter().any(|s| s.contains(tok))
        });
        if !all_tokens_match {
            continue;
        }

        let mut score = 10u32;
        if id_norm == norm_q || name_norm == norm_q {
            score += 100;
        } else if name_norm.starts_with(&norm_q) || id_norm.starts_with(&norm_q) {
            score += 60;
        } else if name_norm.contains(&norm_q) {
            score += 40;
        } else if id_norm.contains(&norm_q) {
            score += 25;
        }
        scored.push((score, it));
    }

    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| a.1.price.cmp(&b.1.price))
            .then_with(|| a.1.id.cmp(b.1.id))
    });

    scored
        .into_iter()
        .take(limit)
        .map(|(_, it)| GlobalSearchShopHit {
            id: it.id.to_string(),
            name: it.name.to_string(),
            category: it.category.to_string(),
            mega_group: it.mega_group.to_string(),
            rarity: it.rarity.to_string(),
            price: it.price,
            url: format!(
                "/shop?q={}&mega={}",
                percent_encode_param(it.name),
                percent_encode_param(it.mega_group)
            ),
        })
        .collect()
}

fn doc_str(d: &Document, key: &str) -> String {
    d.get_str(key).unwrap_or_default().to_string()
}

fn doc_u32(d: &Document, key: &str) -> u32 {
    match d.get(key) {
        Some(mongodb::bson::Bson::Int64(v)) => (*v).max(0) as u32,
        Some(mongodb::bson::Bson::Int32(v)) => (*v).max(0) as u32,
        Some(mongodb::bson::Bson::Double(v)) => (*v).max(0.0) as u32,
        _ => 0,
    }
}

fn doc_str_arr_len(d: &Document, key: &str) -> usize {
    d.get_array(key).map(|a| a.len()).unwrap_or(0)
}

fn doc_str_arr_contains(d: &Document, key: &str, needle: &str) -> bool {
    d.get_array(key)
        .map(|arr| arr.iter().any(|v| v.as_str() == Some(needle)))
        .unwrap_or(false)
}

/// `GET /api/search/global?q=&limit=6`
/// Runs 6 lightweight projected searches in parallel for the `Ctrl+K` Command Palette.
pub async fn global_search(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: HeaderMap,
    Query(q): Query<GlobalSearchQuery>,
) -> AppResult<Response> {
    let raw_q = q.q.as_deref().unwrap_or("").trim();
    let limit = q.limit.unwrap_or(6).clamp(1, 12);
    let is_authed = opt_auth.0.is_some();
    let policy = select_global_search_cache_policy(is_authed);

    if raw_q.is_empty() {
        let empty = GlobalSearchResponse::default();
        return Ok(json_response_with_etag(&headers, &empty, policy, Some("BYPASS")));
    }
    if raw_q.chars().count() > 100 {
        return Err(AppError::validation(
            "QUERY_TOO_LONG",
            "Từ khóa tìm kiếm tối đa 100 ký tự.",
        ));
    }

    let norm_q = normalize_vn(raw_q);
    let cache_key = format!("q={norm_q}|l={limit}");
    if !is_authed {
        if let Some(cached) = state.cache.global_search.get(&cache_key).await {
            state.cache.record_hit();
            return Ok(json_response_with_etag(
                &headers,
                &cached,
                CachePolicy::PUBLIC_DISCOVERY,
                Some("HIT"),
            ));
        }
        state.cache.record_miss();
    }

    // 1. Sub-millisecond in-RAM shop catalog search over all 1,080 items
    let shop_items = search_shop_items_in_ram(raw_q, limit);

    let db = state.db.get().await?;
    let escaped = regex::escape(raw_q);
    let re = doc! { "$regex": &escaped, "$options": "i" };
    let norm_escaped = regex::escape(&norm_q);
    let norm_re = doc! { "$regex": &norm_escaped, "$options": "i" };
    let upper = raw_q.to_ascii_uppercase();
    let norm_code = normalize_custom_code(raw_q).unwrap_or_else(|_| raw_q.to_ascii_lowercase());
    let viewer_uid: Option<&str> = opt_auth.0.as_ref().map(|u| u.id.as_str());

    // Fetch user's joined class IDs once (if authed) so `interactive_lessons` assigned to their classes are searchable
    let my_class_ids: Vec<String> = if let Some(uid) = viewer_uid {
        match db
            .collection::<Document>("classes")
            .find(doc! {
                "is_disbanded": { "$ne": true },
                "$or": [
                    { "teacher_id": uid },
                    { "co_teacher_ids": uid },
                    { "student_ids": uid },
                ]
            })
            .projection(doc! { "id": 1, "_id": 0 })
            .limit(100)
            .await
        {
            Ok(cur) => cur
                .try_collect::<Vec<Document>>()
                .await
                .unwrap_or_default()
                .into_iter()
                .filter_map(|d| d.get_str("id").ok().map(str::to_string))
                .collect(),
            Err(_) => Vec::new(),
        }
    } else {
        Vec::new()
    };

    // 2. Parallel lightweight projected MongoDB queries (NEVER project `questions[]` or heavy HTML/blocks!)
    let shared_lib_col = db.collection::<Document>("shared_library");
    let lessons_col = db.collection::<Document>("interactive_lessons");
    let exams_col = db.collection::<Document>("exams");
    let classes_col = db.collection::<Document>("classes");
    let channels_col = db.collection::<Document>("chat_channels");

    let shared_lib_fut = async {
        let mut or_conds = vec![
            doc! { "title": re.clone() },
            doc! { "subject": re.clone() },
            doc! { "chapter": re.clone() },
            doc! { "keywords": re.clone() },
        ];
        if !norm_escaped.is_empty() {
            or_conds.push(doc! { "normalized_keywords": norm_re.clone() });
        }
        let filter = doc! {
            "is_hidden": { "$ne": true },
            "$or": or_conds,
        };
        let Ok(cur) = shared_lib_col
            .find(filter)
            .projection(doc! {
                "id": 1,
                "slug": 1,
                "title": 1,
                "subject": 1,
                "asset_type": 1,
                "_id": 0
            })
            .sort(doc! { "is_verified": -1, "usage_count": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let studio_lessons_fut = async {
        let Some(uid) = viewer_uid else {
            return Vec::new();
        };
        let mut access_or = vec![doc! { "author_id": uid }];
        if !my_class_ids.is_empty() {
            access_or.push(doc! { "assigned_class_ids": { "$in": &my_class_ids } });
        }
        let filter = doc! {
            "$and": [
                { "$or": access_or },
                {
                    "$or": [
                        { "title": re.clone() },
                        { "subject": re.clone() },
                        { "chapter": re.clone() },
                    ]
                }
            ]
        };
        let Ok(cur) = lessons_col
            .find(filter)
            .projection(doc! {
                "id": 1,
                "title": 1,
                "subject": 1,
                "published_library_id": 1,
                "_id": 0
            })
            .sort(doc! { "updated_at": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let public_exams_fut = async {
        let filter = doc! {
            "visibility": "PUBLIC_COMMUNITY",
            "is_published": true,
            "deleted_at": null,
            "$or": [
                { "share_code": &upper },
                { "share_code": raw_q },
                { "share_code_normalized": &norm_code },
                { "title": re.clone() },
                { "subject": re.clone() },
                { "chapter": re.clone() },
            ]
        };
        let Ok(cur) = exams_col
            .find(filter)
            .projection(doc! {
                "id": 1,
                "share_code": 1,
                "title": 1,
                "subject": 1,
                "grade": 1,
                "grade_level": 1,
                "duration_minutes": 1,
                "_id": 0
            })
            .sort(doc! { "rating_avg": -1, "created_at": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let my_exams_fut = async {
        let Some(uid) = viewer_uid else {
            return Vec::new();
        };
        let filter = doc! {
            "creator_id": uid,
            "deleted_at": null,
            "$or": [
                { "share_code": &upper },
                { "share_code": raw_q },
                { "share_code_normalized": &norm_code },
                { "title": re.clone() },
                { "subject": re.clone() },
            ]
        };
        let Ok(cur) = exams_col
            .find(filter)
            .projection(doc! {
                "id": 1,
                "share_code": 1,
                "title": 1,
                "subject": 1,
                "visibility": 1,
                "_id": 0
            })
            .sort(doc! { "updated_at": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let classes_fut = async {
        let visibility_clause = if let Some(uid) = viewer_uid {
            doc! {
                "$or": [
                    { "is_public": true },
                    { "teacher_id": uid },
                    { "co_teacher_ids": uid },
                    { "student_ids": uid },
                ]
            }
        } else {
            doc! { "is_public": true }
        };
        let filter = doc! {
            "$and": [
                { "is_disbanded": { "$ne": true } },
                visibility_clause,
                {
                    "$or": [
                        { "name": re.clone() },
                        { "subject": re.clone() },
                        { "grade": re.clone() },
                        { "join_code": &upper },
                    ]
                }
            ]
        };
        let Ok(cur) = classes_col
            .find(filter)
            .projection(doc! {
                "id": 1,
                "name": 1,
                "subject": 1,
                "grade": 1,
                "teacher_id": 1,
                "co_teacher_ids": 1,
                "student_ids": 1,
                "_id": 0
            })
            .sort(doc! { "created_at": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let chat_rooms_fut = async {
        let mut and_clauses = vec![
            doc! { "is_disbanded": { "$ne": true } },
            doc! { "kind": { "$in": ["study_room", "group"] } },
            doc! {
                "$or": [
                    { "name": re.clone() },
                    { "description": re.clone() },
                    { "subject": re.clone() },
                ]
            },
        ];
        if let Some(uid) = viewer_uid {
            and_clauses.push(doc! {
                "$or": [
                    { "is_public": true },
                    { "owner_id": uid },
                    { "moderator_ids": uid },
                    { "member_ids": uid },
                ]
            });
            and_clauses.push(doc! { "banned_users.user_id": { "$ne": uid } });
        } else {
            and_clauses.push(doc! { "is_public": true });
        }
        let Ok(cur) = channels_col
            .find(doc! { "$and": and_clauses })
            .projection(doc! {
                "id": 1,
                "name": 1,
                "kind": 1,
                "subject": 1,
                "member_ids": 1,
                "_id": 0
            })
            .sort(doc! { "last_message_at_ms": -1 })
            .limit(limit as i64)
            .await
        else {
            return Vec::new();
        };
        cur.try_collect::<Vec<Document>>().await.unwrap_or_default()
    };

    let (shared_docs, studio_docs, pub_exam_docs, my_exam_docs, class_docs, room_docs) = tokio::join!(
        shared_lib_fut,
        studio_lessons_fut,
        public_exams_fut,
        my_exams_fut,
        classes_fut,
        chat_rooms_fut
    );

    // Assemble `lessons` (shared_library labs/lessons + authed interactive_lessons, deduplicated & capped at `limit`)
    let mut lessons: Vec<GlobalSearchLessonHit> = Vec::with_capacity(limit);
    let mut seen_lesson_ids: HashSet<String> = HashSet::new();
    for d in shared_docs {
        if lessons.len() >= limit {
            break;
        }
        let id = doc_str(&d, "id");
        if id.is_empty() || !seen_lesson_ids.insert(id.clone()) {
            continue;
        }
        let slug = {
            let s = doc_str(&d, "slug");
            if s.is_empty() { id.clone() } else { s }
        };
        let asset_type = doc_str(&d, "asset_type").to_ascii_uppercase();
        let kind = if asset_type == "LESSON" { "lesson" } else { "lab" };
        lessons.push(GlobalSearchLessonHit {
            url: format!("/library?lab={}", percent_encode_param(&slug)),
            id,
            slug,
            title: doc_str(&d, "title"),
            subject: doc_str(&d, "subject"),
            kind: kind.to_string(),
        });
    }
    for d in studio_docs {
        if lessons.len() >= limit {
            break;
        }
        let id = doc_str(&d, "id");
        let pub_lib_id = doc_str(&d, "published_library_id");
        if id.is_empty()
            || (!pub_lib_id.is_empty() && seen_lesson_ids.contains(&pub_lib_id))
            || !seen_lesson_ids.insert(id.clone())
        {
            continue;
        }
        lessons.push(GlobalSearchLessonHit {
            url: format!("/lessons/studio?id={}", percent_encode_param(&id)),
            slug: id.clone(),
            id,
            title: doc_str(&d, "title"),
            subject: doc_str(&d, "subject"),
            kind: "lesson".to_string(),
        });
    }

    let public_exams: Vec<GlobalSearchPublicExamHit> = pub_exam_docs
        .into_iter()
        .map(|d| {
            let code = doc_str(&d, "share_code");
            let grade = {
                let g = doc_str(&d, "grade");
                if g.is_empty() { doc_str(&d, "grade_level") } else { g }
            };
            GlobalSearchPublicExamHit {
                url: format!("/exam/{}", percent_encode_param(&code)),
                id: doc_str(&d, "id"),
                code,
                title: doc_str(&d, "title"),
                subject: doc_str(&d, "subject"),
                grade,
                duration_minutes: doc_u32(&d, "duration_minutes"),
            }
        })
        .collect();

    let my_exams: Vec<GlobalSearchMyExamHit> = my_exam_docs
        .into_iter()
        .map(|d| {
            let code = doc_str(&d, "share_code");
            GlobalSearchMyExamHit {
                url: format!("/exams?tab=mine&q={}", percent_encode_param(&code)),
                id: doc_str(&d, "id"),
                code,
                title: doc_str(&d, "title"),
                subject: doc_str(&d, "subject"),
                visibility: {
                    let v = doc_str(&d, "visibility");
                    if v.is_empty() { "LINK_ONLY".to_string() } else { v }
                },
            }
        })
        .collect();

    let classes: Vec<GlobalSearchClassHit> = class_docs
        .into_iter()
        .map(|d| {
            let id = doc_str(&d, "id");
            let name = doc_str(&d, "name");
            let teacher_id = doc_str(&d, "teacher_id");
            let member_count = 1usize
                + doc_str_arr_len(&d, "co_teacher_ids")
                + doc_str_arr_len(&d, "student_ids");
            let is_member = viewer_uid.is_some_and(|uid| {
                teacher_id == uid
                    || doc_str_arr_contains(&d, "co_teacher_ids", uid)
                    || doc_str_arr_contains(&d, "student_ids", uid)
            });
            let url = if is_member {
                format!("/classes/{}", percent_encode_param(&id))
            } else {
                format!("/community?tab=discover&q={}", percent_encode_param(&name))
            };
            GlobalSearchClassHit {
                id,
                name,
                subject: doc_str(&d, "subject"),
                grade: doc_str(&d, "grade"),
                member_count,
                is_member,
                url,
            }
        })
        .collect();

    let chat_rooms: Vec<GlobalSearchChatRoomHit> = room_docs
        .into_iter()
        .map(|d| {
            let id = doc_str(&d, "id");
            GlobalSearchChatRoomHit {
                url: format!("/chat?channel={}", percent_encode_param(&id)),
                id,
                name: doc_str(&d, "name"),
                kind: doc_str(&d, "kind"),
                subject: doc_str(&d, "subject"),
                member_count: doc_str_arr_len(&d, "member_ids"),
            }
        })
        .collect();

    let mut resp = GlobalSearchResponse {
        lessons,
        public_exams,
        my_exams,
        classes,
        shop_items,
        chat_rooms,
    };

    if !is_authed {
        resp = strip_private_results_for_anon(resp);
        let val = serde_json::to_value(&resp).unwrap_or_else(|_| json!({}));
        state
            .cache
            .global_search
            .insert(cache_key, val.clone())
            .await;
        Ok(json_response_with_etag(
            &headers,
            &val,
            CachePolicy::PUBLIC_DISCOVERY,
            Some("MISS"),
        ))
    } else {
        Ok(json_response_with_etag(
            &headers,
            &resp,
            CachePolicy::PRIVATE_REVALIDATE,
            Some("BYPASS"),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vietnamese_diacritic_insensitive_shop_search_covers_all_1080_items() {
        assert!(catalog_registry::all_items().len() >= 1080);

        // Diacritic-insensitive Vietnamese query matches accented item names
        let hits = search_shop_items_in_ram("phuong hoang", 6);
        assert!(!hits.is_empty(), "Expected matches for 'phuong hoang'");
        assert!(hits.len() <= 6);
        assert!(hits[0].url.starts_with("/shop?q="));
        assert!(hits[0].url.contains("&mega="));

        // Exact ID match ranks #1
        let id_hits = search_shop_items_in_ram("title_hoc_gia_tre", 6);
        assert!(!id_hits.is_empty());
        assert_eq!(id_hits[0].id, "title_hoc_gia_tre");

        // Empty query returns empty vec fast
        assert!(search_shop_items_in_ram("   ", 6).is_empty());
    }

    #[test]
    fn cache_policy_and_anon_privacy_stripping_prevent_cross_user_leaks() {
        assert_eq!(
            select_global_search_cache_policy(false),
            CachePolicy::PUBLIC_DISCOVERY
        );
        assert_eq!(
            select_global_search_cache_policy(true),
            CachePolicy::PRIVATE_REVALIDATE
        );

        let dirty = GlobalSearchResponse {
            my_exams: vec![GlobalSearchMyExamHit {
                id: "ex1".into(),
                code: "PRIV1".into(),
                title: "Đề riêng tư".into(),
                subject: "Toán".into(),
                visibility: "PRIVATE".into(),
                url: "/exams?tab=mine&q=PRIV1".into(),
            }],
            classes: vec![GlobalSearchClassHit {
                id: "c1".into(),
                name: "Lớp 12A1".into(),
                subject: "Toán".into(),
                grade: "12".into(),
                member_count: 30,
                is_member: true,
                url: "/classes/c1".into(),
            }],
            ..Default::default()
        };
        let cleaned = strip_private_results_for_anon(dirty);
        assert!(cleaned.my_exams.is_empty());
        assert!(!cleaned.classes[0].is_member);
    }
}
