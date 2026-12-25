use crate::auth::{extract_guest_header, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::http_cache::{json_response_with_etag, CachePolicy};
use crate::labs::sanitize_virtual_lab_html;
use crate::matching::{badge_for_score, extract_keywords, match_tier, normalize_vn, rank_matches};
use crate::models::{now_iso, LabFlagEntry, Role, SharedLabItem, SharedLabManifestItem};
use crate::pagination::compute_total_pages;
use crate::state::AppState;
use crate::worker::BgJob;
use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct LibraryQuery {
    pub asset_type: Option<String>,
    pub education_level: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub grade_level: Option<String>,
    pub chapter: Option<String>,
    pub content_type: Option<String>,
    pub q: Option<String>,
    pub status: Option<String>, // "all" | "completed" | "uncompleted"
    pub verified: Option<bool>,
    pub sort: Option<String>,
    pub include_hidden: Option<bool>,
    pub page: Option<usize>,
    pub limit: Option<usize>,
}

#[derive(Deserialize)]
pub struct ManifestQuery {
    pub include_hidden: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct GetLibraryItemQuery {
    pub track_usage: Option<bool>,
}

#[derive(Deserialize)]
pub struct MatchLibraryQuery {
    #[serde(default)]
    pub q: String,
    pub asset_type: Option<String>,
    pub subject: Option<String>,
    pub grade_level: Option<String>,
    pub grade: Option<String>,
    pub limit: Option<usize>,
}

#[derive(Deserialize)]
pub struct CreateLabRequest {
    pub title: String,
    #[serde(default)]
    pub asset_type: Option<String>,
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub content_type: String,
    #[serde(default)]
    pub model_3d_config: Option<serde_json::Value>,
    #[serde(default)]
    pub mindmap_tree: Option<crate::models::MindmapNode>,
    #[serde(default)]
    pub anonymous_author: bool,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub content_markdown: Option<String>,
    #[serde(default)]
    pub html_content: String,
    #[serde(default)]
    pub lab_html_code: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateLibraryItemRequest {
    pub title: Option<String>,
    pub asset_type: Option<String>,
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub grade_level: Option<String>,
    pub education_level: Option<String>,
    pub chapter: Option<String>,
    pub content_type: Option<String>,
    pub model_3d_config: Option<serde_json::Value>,
    pub mindmap_tree: Option<crate::models::MindmapNode>,
    pub anonymous_author: Option<bool>,
    pub description: Option<String>,
    pub keywords: Option<Vec<String>>,
    pub content_markdown: Option<String>,
    pub html_content: Option<String>,
    pub lab_html_code: Option<String>,
    pub is_hidden: Option<bool>,
}

#[derive(Deserialize, Default)]
pub struct VerifyLibraryItemRequest {
    pub verified: Option<bool>,
}

#[derive(Deserialize)]
pub struct HideLibraryItemRequest {
    pub hidden: bool,
}

#[derive(Deserialize)]
pub struct UpvoteLabRequest {
    #[serde(default)]
    pub guest_session_id: Option<String>,
}

#[derive(Deserialize)]
pub struct FlagLabRequest {
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub guest_session_id: Option<String>,
}

fn json_with_cache<T: serde::Serialize>(data: T, cache_status: &'static str) -> Response {
    (
        StatusCode::OK,
        [(header::HeaderName::from_static("x-cache"), cache_status)],
        Json(data),
    )
        .into_response()
}

fn can_view_hidden(opt_auth: &OptionalAuthUser, requested: Option<bool>) -> bool {
    requested.unwrap_or(false)
        && opt_auth
            .0
            .as_ref()
            .map(|u| matches!(u.role, Role::Admin | Role::Teacher))
            .unwrap_or(false)
}

fn normalize_asset_type(raw: Option<&str>) -> String {
    match raw
        .unwrap_or("INTERACTIVE_LAB")
        .trim()
        .to_ascii_uppercase()
        .as_str()
    {
        "LESSON" => "LESSON".to_string(),
        _ => "INTERACTIVE_LAB".to_string(),
    }
}

/// Loads all non-empty shared_library items using `shared_library_all_items` Moka cache.
pub async fn load_all_library_items(state: &AppState) -> AppResult<(Vec<SharedLabItem>, bool)> {
    let key = "all".to_string();
    if let Some(cached) = state.cache.shared_library_all_items.get(&key).await {
        state.cache.record_hit();
        return Ok((cached, true));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let items = db
        .collection::<SharedLabItem>("shared_library")
        .find(doc! {})
        .sort(doc! { "is_verified": -1, "usage_count": -1, "upvotes": -1 })
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    state
        .cache
        .shared_library_all_items
        .insert(key, items.clone())
        .await;
    Ok((items, false))
}

fn actor_key_opt(opt_auth: &OptionalAuthUser, headers: &axum::http::HeaderMap) -> Option<String> {
    opt_auth
        .0
        .as_ref()
        .map(|u| format!("user:{}", u.id))
        .or_else(|| extract_guest_header(headers).map(|g| format!("guest:{g}")))
}

fn attach_user_meta(
    mut list: Vec<SharedLabManifestItem>,
    actor: Option<&str>,
    auth_user: Option<&crate::models::User>,
    all_items: &[SharedLabItem],
) -> Vec<SharedLabManifestItem> {
    let upvoted_ids: std::collections::HashSet<&str> = actor
        .map(|a| {
            all_items
                .iter()
                .filter(|it| it.upvoted_by.iter().any(|x| x == a))
                .map(|it| it.id.as_str())
                .collect()
        })
        .unwrap_or_default();

    let creator_map: std::collections::HashMap<&str, Option<&str>> = all_items
        .iter()
        .map(|it| (it.id.as_str(), it.creator_id.as_deref()))
        .collect();

    for m in &mut list {
        m.upvoted = actor.is_some() && upvoted_ids.contains(m.id.as_str());
        m.can_delete = match auth_user {
            Some(u) if u.role == Role::Admin => true,
            Some(u) if u.role == Role::Teacher => creator_map
                .get(m.id.as_str())
                .copied()
                .flatten()
                == Some(u.id.as_str()),
            _ => false,
        };
    }
    list
}

fn sanitize_item_for_response(mut item: SharedLabItem, include_flags: bool) -> SharedLabItem {
    item = normalize_item_mirrors(item);
    if item.anonymous_author {
        item.creator_name = "Đóng góp ẩn danh".to_string();
        item.creator_id = None;
    }
    // Never expose user IDs or raw guest session bearer IDs in API responses
    item.upvoted_by.clear();
    if !include_flags {
        item.flags.clear();
    }
    item
}

fn mask_guest_reporter(guest_id: &str) -> String {
    let trimmed = guest_id.trim();
    let tail: String = trimmed
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    if tail.is_empty() {
        "Khách".to_string()
    } else {
        format!("Khách (…{tail})")
    }
}

/// Combines Moka-cached shared_library items with a MongoDB `$text` index lookup
/// so matching remains accurate even if the library exceeds 500 items.
pub async fn find_matching_library_candidates(
    state: &AppState,
    query: &str,
    asset_type: Option<&str>,
) -> Vec<SharedLabItem> {
    let mut items = load_all_library_items(state)
        .await
        .ok()
        .map(|(v, _)| v)
        .unwrap_or_default();

    let text_terms = extract_keywords(query).join(" ");
    if !text_terms.is_empty() {
        if let Ok(db) = state.db.get().await {
            let mut text_filter = doc! {
                "$text": { "$search": &text_terms },
                "is_hidden": { "$ne": true }
            };
            if let Some(at) = asset_type.map(str::trim).filter(|s| !s.is_empty()) {
                text_filter.insert("asset_type", at.to_ascii_uppercase());
            }
            if let Ok(cursor) = db
                .collection::<SharedLabItem>("shared_library")
                .find(text_filter)
                .projection(doc! { "score": { "$meta": "textScore" } })
                .sort(doc! { "score": { "$meta": "textScore" } })
                .limit(50)
                .await
            {
                if let Ok(found) = cursor.try_collect::<Vec<_>>().await {
                    let mut seen: std::collections::HashSet<String> =
                        items.iter().map(|i| i.id.clone()).collect();
                    for item in found {
                        if seen.insert(item.id.clone()) {
                            items.push(item);
                        }
                    }
                }
            }
        }
    }
    items
}

pub async fn match_library(
    State(state): State<AppState>,
    Query(q): Query<MatchLibraryQuery>,
) -> AppResult<Json<serde_json::Value>> {
    let query = q.q.trim().to_string();
    if query.is_empty() {
        return Ok(Json(json!({
            "query": query,
            "best_match": null,
            "best_score": 0.0,
            "tier": "low",
            "matches": []
        })));
    }

    let items = find_matching_library_candidates(&state, &query, q.asset_type.as_deref()).await;
    let grade = q.grade_level.as_deref().or(q.grade.as_deref());
    let limit = q.limit.unwrap_or(5).clamp(1, 20);
    let matches = rank_matches(
        &query,
        q.asset_type.as_deref(),
        q.subject.as_deref(),
        grade,
        &items,
        limit,
    );

    let best_match = matches.first().cloned();
    let best_score = best_match.as_ref().map(|m| m.score).unwrap_or(0.0);
    let tier = match_tier(best_score);

    Ok(Json(json!({
        "query": query,
        "best_match": best_match,
        "best_score": best_score,
        "tier": tier,
        "badge": badge_for_score(best_score),
        "matches": matches
    })))
}

pub async fn list_library_manifest(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Query(q): Query<ManifestQuery>,
) -> AppResult<Response> {
    let show_hidden = can_view_hidden(&opt_auth, q.include_hidden);
    let actor = actor_key_opt(&opt_auth, &headers);
    let (all_items, hit) = load_all_library_items(&state).await?;
    let manifest: Vec<SharedLabManifestItem> = all_items
        .iter()
        .filter(|it| show_hidden || !it.is_hidden)
        .map(SharedLabManifestItem::from)
        .collect();
    let manifest = attach_user_meta(manifest, actor.as_deref(), opt_auth.0.as_ref(), &all_items);
    let policy = if actor.is_some() {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_DISCOVERY
    };
    Ok(json_response_with_etag(
        &headers,
        &manifest,
        policy,
        Some(if hit { "HIT" } else { "MISS" }),
    ))
}

fn normalize_subject_vn(raw: &str) -> String {
    let norm = normalize_vn(raw);
    norm.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .replace("vat ly", "vat li")
}

fn subject_filter_regex(subject: &str) -> String {
    let norm = normalize_subject_vn(subject);
    if norm == "vat li" {
        r"v[aăâàáạảãằắặẳẵầấậẩẫ]t\s*l[iíìỉĩịyýỳỷỹỵ]".to_string()
    } else {
        regex::escape(subject.trim())
    }
}

fn token_word_boundary_regex(token: &str) -> String {
    format!(r"(?:^|[^a-z0-9]){}(?:$|[^a-z0-9])", regex::escape(token))
}

#[allow(clippy::too_many_arguments)]
fn build_library_list_filter(
    asset_type: &str,
    education_level: &str,
    subject: &str,
    grade: &str,
    chapter: &str,
    content_type: &str,
    query: &str,
    verified: Option<bool>,
    show_hidden: bool,
) -> mongodb::bson::Document {
    let mut and_clauses: Vec<mongodb::bson::Document> = Vec::new();
    if !show_hidden {
        and_clauses.push(doc! { "is_hidden": { "$ne": true } });
    }
    if !asset_type.is_empty() && asset_type != "ALL" {
        and_clauses.push(doc! { "asset_type": asset_type });
    }
    if !education_level.is_empty() && !education_level.eq_ignore_ascii_case("all") {
        and_clauses.push(doc! {
            "education_level": { "$regex": format!("^{}$", regex::escape(education_level)), "$options": "i" }
        });
    }
    if !subject.is_empty() && !subject.eq_ignore_ascii_case("all") {
        let pattern = subject_filter_regex(subject);
        and_clauses.push(doc! { "subject": { "$regex": pattern, "$options": "i" } });
    }
    if !grade.is_empty() && !grade.eq_ignore_ascii_case("all") {
        and_clauses.push(doc! {
            "$or": [
                { "grade_level": grade },
                { "grade": grade },
            ]
        });
    }
    if !chapter.is_empty() && !chapter.eq_ignore_ascii_case("all") {
        let esc_ch = regex::escape(chapter);
        let norm_ch = normalize_vn(chapter);
        and_clauses.push(doc! {
            "$or": [
                { "chapter": { "$regex": &esc_ch, "$options": "i" } },
                { "topic": { "$regex": &esc_ch, "$options": "i" } },
                { "tags": { "$regex": &esc_ch, "$options": "i" } },
                { "keywords": { "$regex": &esc_ch, "$options": "i" } },
                { "title": { "$regex": &esc_ch, "$options": "i" } },
                { "normalized_keywords": { "$regex": regex::escape(&norm_ch), "$options": "i" } },
            ]
        });
    }
    if !content_type.is_empty() && !content_type.eq_ignore_ascii_case("all") {
        let ct = content_type.to_ascii_lowercase();
        match ct.as_str() {
            "learning_path" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["learning_path", "lesson"] } },
                        { "asset_type": "LESSON" },
                    ]
                });
            }
            "summary_doc" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["summary_doc", "lesson"] } },
                        { "asset_type": "LESSON" },
                    ]
                });
            }
            "interactive_lesson" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["interactive_lesson", "lesson"] } },
                        { "asset_type": "LESSON" },
                    ]
                });
            }
            "model_2d_3d" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["model_2d_3d", "2d_sim", "3d_model", "interactive_lab"] } },
                        { "asset_type": "INTERACTIVE_LAB" },
                    ]
                });
            }
            "public_exam_bank" => {
                and_clauses.push(doc! {
                    "content_type": { "$in": ["public_exam_bank", "exam", "bank"] }
                });
            }
            "lesson" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["lesson", "learning_path", "interactive_lesson", "summary_doc"] } },
                        { "asset_type": "LESSON" },
                    ]
                });
            }
            "2d_sim" | "interactive_lab" => {
                and_clauses.push(doc! {
                    "$or": [
                        { "content_type": { "$in": ["2d_sim", "interactive_lab", "model_2d_3d"] } },
                        { "asset_type": "INTERACTIVE_LAB", "content_type": { "$in": ["", mongodb::bson::Bson::Null] } },
                    ]
                });
            }
            "3d_model" => {
                and_clauses.push(doc! {
                    "content_type": { "$in": ["3d_model", "model_2d_3d"] }
                });
            }
            other => {
                and_clauses.push(doc! {
                    "content_type": { "$regex": format!("^{}$", regex::escape(other)), "$options": "i" }
                });
            }
        }
    }
    if let Some(v) = verified {
        and_clauses.push(doc! { "is_verified": v });
    }
    if !query.is_empty() {
        let norm_subject_q = normalize_subject_vn(query);
        let raw_q = regex::escape(query);
        let norm_tokens = extract_keywords(&norm_subject_q);
        let norm_kw_clause = if norm_tokens.is_empty() {
            doc! { "normalized_keywords": { "$regex": regex::escape(&norm_subject_q), "$options": "i" } }
        } else {
            let token_conds: Vec<mongodb::bson::Document> = norm_tokens
                .iter()
                .map(|t| {
                    doc! {
                        "normalized_keywords": { "$regex": token_word_boundary_regex(t), "$options": "i" }
                    }
                })
                .collect();
            doc! { "$and": token_conds }
        };
        and_clauses.push(doc! {
            "$or": [
                norm_kw_clause,
                { "title": { "$regex": &raw_q, "$options": "i" } },
                { "chapter": { "$regex": &raw_q, "$options": "i" } },
                { "description": { "$regex": &raw_q, "$options": "i" } },
            ]
        });
    }

    if and_clauses.is_empty() {
        doc! {}
    } else if and_clauses.len() == 1 {
        and_clauses.into_iter().next().unwrap_or_default()
    } else {
        doc! { "$and": and_clauses }
    }
}

pub async fn list_library(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Query(q): Query<LibraryQuery>,
) -> AppResult<Response> {
    let asset_type = q
        .asset_type
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    let education_level = q
        .education_level
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    let subject = q.subject.as_deref().unwrap_or("").trim().to_string();
    let grade = q
        .grade_level
        .as_deref()
        .or(q.grade.as_deref())
        .unwrap_or("")
        .trim()
        .to_string();
    let chapter = q.chapter.as_deref().unwrap_or("").trim().to_string();
    let content_type = q
        .content_type
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let query = q.q.as_deref().unwrap_or("").trim().to_string();
    let status_filter = q
        .status
        .as_deref()
        .unwrap_or("all")
        .trim()
        .to_ascii_lowercase();
    let verified = q.verified;
    let sort_mode = q
        .sort
        .as_deref()
        .unwrap_or("recommended")
        .trim()
        .to_ascii_lowercase();
    let show_hidden = can_view_hidden(&opt_auth, q.include_hidden);
    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(24).clamp(1, 100);
    let actor = actor_key_opt(&opt_auth, &headers);

    // Batch-fetch caller's lab completion status in ONE single MongoDB query when authenticated (ZERO N+1!)
    let mut completed_slugs: std::collections::HashSet<String> = std::collections::HashSet::new();
    if let Some(ref user) = opt_auth.0 {
        if let Ok(db) = state.db.get().await {
            if let Ok(cur) = db
                .collection::<crate::models_v3::LabProgressDoc>("lab_progress")
                .find(doc! { "user_id": &user.id, "quiz_passed": true })
                .await
            {
                if let Ok(docs) = cur.try_collect::<Vec<_>>().await {
                    for p in docs {
                        completed_slugs.insert(p.lab_slug);
                    }
                }
            }
        }
    }

    let apply_completion_and_status = |list: Vec<SharedLabManifestItem>| -> Vec<SharedLabManifestItem> {
        list.into_iter()
            .filter_map(|mut item| {
                let done = completed_slugs.contains(&item.id)
                    || (!item.slug.is_empty() && completed_slugs.contains(&item.slug));
                item.is_completed = done;
                item.quiz_passed = done;
                match status_filter.as_str() {
                    "completed" if !done => None,
                    "uncompleted" if done => None,
                    _ => Some(item),
                }
            })
            .collect()
    };

    let cache_key = format!(
        "t={asset_type}|el={education_level}|s={}|g={}|ch={}|ct={content_type}|q={}|v={:?}|sort={sort_mode}|h={show_hidden}",
        normalize_subject_vn(&subject),
        grade.to_ascii_lowercase(),
        normalize_vn(&chapter),
        normalize_subject_vn(&query),
        verified
    );
    if let Some(cached) = state.cache.shared_library_list.get(&cache_key).await {
        state.cache.record_hit();
        let filtered_list = apply_completion_and_status(cached);
        let total = filtered_list.len();
        let start = (page - 1).saturating_mul(limit);
        let page_slice = if start < total {
            filtered_list[start..(start + limit).min(total)].to_vec()
        } else {
            Vec::new()
        };
        let all_items = load_all_library_items(&state)
            .await
            .ok()
            .map(|(v, _)| v)
            .unwrap_or_default();
        let enriched = attach_user_meta(
            page_slice,
            actor.as_deref(),
            opt_auth.0.as_ref(),
            &all_items,
        );
        let total_pages = compute_total_pages(total as u64, limit as u64);
        let has_more = (page as u64) < total_pages;
        let policy = if actor.is_some() {
            CachePolicy::PRIVATE_REVALIDATE
        } else {
            CachePolicy::PUBLIC_DISCOVERY
        };
        let payload = json!({
            "items": enriched,
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": total_pages,
            "total_pages": total_pages,
            "hasMore": has_more,
            "has_more": has_more,
        });
        return Ok(json_response_with_etag(&headers, &payload, policy, Some("HIT")));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let filter = build_library_list_filter(
        &asset_type,
        &education_level,
        &subject,
        &grade,
        &chapter,
        &content_type,
        &query,
        verified,
        show_hidden,
    );

    let sort_doc = match sort_mode.as_str() {
        "popular" => doc! { "usage_count": -1, "upvotes": -1, "is_verified": -1 },
        "recent" => doc! { "created_at": -1, "is_verified": -1 },
        _ => doc! { "is_verified": -1, "usage_count": -1, "upvotes": -1 },
    };

    let items = db
        .collection::<SharedLabItem>("shared_library")
        .find(filter)
        .sort(sort_doc)
        .limit(500)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let list: Vec<SharedLabManifestItem> =
        items.iter().map(SharedLabManifestItem::from).collect();
    state
        .cache
        .shared_library_list
        .insert(cache_key, list.clone())
        .await;

    let filtered_list = apply_completion_and_status(list);
    let total = filtered_list.len();
    let start = (page - 1).saturating_mul(limit);
    let page_slice = if start < total {
        filtered_list[start..(start + limit).min(total)].to_vec()
    } else {
        Vec::new()
    };
    let enriched = attach_user_meta(page_slice, actor.as_deref(), opt_auth.0.as_ref(), &items);
    let total_pages = compute_total_pages(total as u64, limit as u64);
    let has_more = (page as u64) < total_pages;
    let policy = if actor.is_some() {
        CachePolicy::PRIVATE_REVALIDATE
    } else {
        CachePolicy::PUBLIC_DISCOVERY
    };
    let payload = json!({
        "items": enriched,
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
        "total_pages": total_pages,
        "hasMore": has_more,
        "has_more": has_more,
    });

    Ok(json_response_with_etag(&headers, &payload, policy, Some("MISS")))
}

pub async fn get_library_item(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Path(id_or_slug): Path<String>,
    Query(q): Query<GetLibraryItemQuery>,
) -> AppResult<Response> {
    let key = id_or_slug.trim().to_string();
    let track_usage = q.track_usage.unwrap_or(true);
    let is_mod = opt_auth
        .0
        .as_ref()
        .map(|u| matches!(u.role, Role::Admin | Role::Teacher))
        .unwrap_or(false);

    if let Some(cached) = state.cache.shared_library_item.get(&key).await {
        if cached.is_hidden && !is_mod {
            return Err(AppError::not_found("Không tìm thấy tài nguyên trong thư viện."));
        }
        state.cache.record_hit();
        if track_usage {
            state.worker.try_send(BgJob::IncrementLibraryUsage {
                id: cached.id.clone(),
            });
        }
        return Ok(json_with_cache(sanitize_item_for_response(cached, is_mod), "HIT"));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let item = db
        .collection::<SharedLabItem>("shared_library")
        .find_one(doc! { "$or": [{ "id": &key }, { "slug": &key }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên trong thư viện."))?;

    if item.is_hidden && !is_mod {
        return Err(AppError::not_found("Không tìm thấy tài nguyên trong thư viện."));
    }

    let item = normalize_item_mirrors(item);
    state
        .cache
        .shared_library_item
        .insert(item.id.clone(), item.clone())
        .await;
    state
        .cache
        .shared_library_item
        .insert(item.slug.clone(), item.clone())
        .await;
    if track_usage {
        state.worker.try_send(BgJob::IncrementLibraryUsage {
            id: item.id.clone(),
        });
    }

    Ok(json_with_cache(sanitize_item_for_response(item, is_mod), "MISS"))
}

pub async fn upvote_library_item(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(id_or_slug): Path<String>,
    Json(req): Json<UpvoteLabRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = opt_auth
        .0
        .as_ref()
        .map(|u| format!("user:{}", u.id))
        .or_else(|| {
            req.guest_session_id
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .or_else(|| extract_guest_header(&headers))
                .map(|g| format!("guest:{g}"))
        })
        .ok_or_else(|| {
            AppError::bad_request("Cần đăng nhập hoặc gửi guest_session_id để bình chọn.")
        })?;

    let is_mod = opt_auth
        .0
        .as_ref()
        .map(|u| matches!(u.role, Role::Admin | Role::Teacher))
        .unwrap_or(false);
    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let item = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;
    if item.is_hidden && !is_mod {
        return Err(AppError::not_found("Không tìm thấy tài nguyên."));
    }

    // Atomic conditional toggle prevents concurrent upvote drift / double-click inflation
    let add_res = col
        .update_one(
            doc! { "id": &item.id, "upvoted_by": { "$ne": &actor } },
            doc! {
                "$addToSet": { "upvoted_by": &actor },
                "$inc": { "upvotes": 1i64 },
                "$set": { "updated_at": now_iso() }
            },
        )
        .await?;

    let upvoted = if add_res.modified_count > 0 {
        true
    } else {
        // Pull actor and decrement only if upvotes > 0 so u64 deserialization can never underflow
        let dec_res = col
            .update_one(
                doc! { "id": &item.id, "upvoted_by": &actor, "upvotes": { "$gt": 0i64 } },
                doc! {
                    "$pull": { "upvoted_by": &actor },
                    "$inc": { "upvotes": -1i64 },
                    "$set": { "updated_at": now_iso() }
                },
            )
            .await?;
        if dec_res.modified_count == 0 {
            col.update_one(
                doc! { "id": &item.id, "upvoted_by": &actor },
                doc! {
                    "$pull": { "upvoted_by": &actor },
                    "$set": { "updated_at": now_iso() }
                },
            )
            .await?;
        }
        false
    };

    let new_count = col
        .find_one(doc! { "id": &item.id })
        .await?
        .map(|d| d.upvotes)
        .unwrap_or(item.upvotes);

    state.cache.invalidate_library().await;
    Ok(Json(json!({
        "id": item.id,
        "upvotes": new_count,
        "upvoted": upvoted
    })))
}

pub async fn flag_library_item(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    headers: axum::http::HeaderMap,
    Path(id_or_slug): Path<String>,
    Json(req): Json<FlagLabRequest>,
) -> AppResult<Json<serde_json::Value>> {
    let is_mod = opt_auth
        .0
        .as_ref()
        .map(|u| matches!(u.role, Role::Admin | Role::Teacher))
        .unwrap_or(false);
    let reporter = opt_auth
        .0
        .as_ref()
        .map(|u| u.username.clone())
        .or_else(|| {
            req.guest_session_id
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(mask_guest_reporter)
                .or_else(|| extract_guest_header(&headers).map(|g| mask_guest_reporter(&g)))
        })
        .unwrap_or_else(|| "Khách".to_string());

    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let item = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;
    if item.is_hidden && !is_mod {
        return Err(AppError::not_found("Không tìm thấy tài nguyên."));
    }

    let entry = LabFlagEntry {
        reason: if req.reason.trim().is_empty() {
            "Báo lỗi nội dung / hiển thị".to_string()
        } else {
            req.reason.trim().chars().take(300).collect()
        },
        reporter: reporter.clone(),
        created_at: now_iso(),
    };
    let bson_entry = mongodb::bson::to_bson(&entry)
        .map_err(|_| AppError::internal("Không thể lưu báo cáo."))?;

    col.update_one(
        doc! { "id": &item.id },
        doc! {
            "$inc": { "flag_count": 1 },
            "$push": { "flags": bson_entry },
            "$set": { "updated_at": now_iso() }
        },
    )
    .await?;

    let updated_flag_count = col
        .find_one(doc! { "id": &item.id })
        .await?
        .map(|d| d.flag_count)
        .unwrap_or(item.flag_count + 1);

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "LAB_FLAGGED".to_string(),
        message: format!("Gắn cờ tài nguyên '{}'", item.title),
        actor: Some(reporter),
    });

    Ok(Json(json!({
        "id": item.id,
        "flag_count": updated_flag_count,
        "ok": true
    })))
}

pub async fn create_library_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Json(req): Json<CreateLabRequest>,
) -> AppResult<Json<SharedLabItem>> {
    auth.require_teacher_or_admin()?;
    let title = req.title.trim().to_string();
    let subject = req.subject.trim().to_string();
    let asset_type = normalize_asset_type(req.asset_type.as_deref());
    let is_lesson = asset_type == "LESSON";

    if title.is_empty() || subject.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề và môn học."));
    }

    let raw_html = req
        .lab_html_code
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&req.html_content);

    let (safe_html, lab_html_code, content_markdown) = if is_lesson {
        let md = req.content_markdown.unwrap_or_default().trim().to_string();
        if md.is_empty() {
            return Err(AppError::bad_request("Nội dung bài giảng (content_markdown) không được để trống."));
        }
        (String::new(), None, Some(md))
    } else {
        if raw_html.trim().is_empty() {
            return Err(AppError::bad_request("Nội dung HTML mô phỏng không được để trống."));
        }
        let sanitized = sanitize_virtual_lab_html(raw_html);
        (sanitized.clone(), Some(sanitized), req.content_markdown)
    };

    let grade_level = if !req.grade_level.trim().is_empty() {
        req.grade_level.trim().to_string()
    } else {
        req.grade.trim().to_string()
    };

    let education_level = crate::worker::infer_education_level(&grade_level, &req.education_level);
    let chapter = req.chapter.trim().to_string();
    let content_type = if !req.content_type.trim().is_empty() {
        req.content_type.trim().to_ascii_lowercase()
    } else if req.model_3d_config.is_some() {
        "3d_model".to_string()
    } else if is_lesson {
        "lesson".to_string()
    } else {
        "2d_sim".to_string()
    };

    let mut keywords = req.keywords;
    if keywords.is_empty() {
        keywords = extract_keywords(&format!("{title} {subject} {chapter} {}", req.description));
    }
    let slug_base = normalize_vn(&title).replace(' ', "-");
    let slug_core = slug_base.trim_matches('-');
    let slug_core = if slug_core.is_empty() { "asset" } else { slug_core };
    let suffix = &Uuid::new_v4().to_string()[..6];
    let slug = format!("{slug_core}-{suffix}");
    let normalized_keywords = extract_keywords(&format!(
        "{title} {subject} {grade_level} {education_level} {chapter} {} {}",
        req.description,
        keywords.join(" ")
    ));
    let now = now_iso();
    let is_verified = auth.user.role == Role::Admin;
    let verified_by = if is_verified {
        Some(auth.user.username.clone())
    } else {
        None
    };

    let item = SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug,
        asset_type: asset_type.clone(),
        title: title.clone(),
        subject,
        grade: grade_level.clone(),
        grade_level,
        education_level,
        chapter,
        content_type,
        model_3d_config: req.model_3d_config,
        mindmap_tree: req.mindmap_tree,
        anonymous_author: req.anonymous_author,
        source_hash: None,
        description: req.description.trim().to_string(),
        keywords,
        normalized_keywords,
        content_markdown,
        html_content: safe_html,
        lab_html_code,
        creator_id: Some(auth.user.id.clone()),
        creator_name: if req.anonymous_author {
            "Đóng góp ẩn danh".to_string()
        } else {
            auth.user.full_name.clone()
        },
        is_verified,
        verified_by,
        is_hidden: false,
        usage_count: 0,
        upvotes: 0,
        upvoted_by: vec![],
        flag_count: 0,
        flags: vec![],
        created_at: now.clone(),
        updated_at: now,
    };

    let db = state.db.get().await?;
    db.collection::<SharedLabItem>("shared_library")
        .insert_one(&item)
        .await?;

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "LAB_CREATED".to_string(),
        message: format!("Thêm {asset_type} '{title}' vào thư viện"),
        actor: Some(auth.user.username.clone()),
    });

    Ok(Json(sanitize_item_for_response(item, true)))
}

pub async fn update_library_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id_or_slug): Path<String>,
    Json(req): Json<UpdateLibraryItemRequest>,
) -> AppResult<Json<SharedLabItem>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let existing = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    let title = req
        .title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| existing.title.clone());
    let subject = req
        .subject
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| existing.subject.clone());
    let grade_level = req
        .grade_level
        .or(req.grade)
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| {
            if existing.grade_level.trim().is_empty() {
                existing.grade.clone()
            } else {
                existing.grade_level.clone()
            }
        });
    let description = req
        .description
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| existing.description.clone());
    let asset_type = req
        .asset_type
        .as_deref()
        .map(|t| normalize_asset_type(Some(t)))
        .unwrap_or_else(|| existing.asset_type.clone());
    let education_level = req
        .education_level
        .as_deref()
        .map(|s| crate::worker::infer_education_level(&grade_level, s))
        .unwrap_or_else(|| {
            if existing.education_level.trim().is_empty() {
                crate::worker::infer_education_level(&grade_level, "")
            } else {
                existing.education_level.clone()
            }
        });
    let chapter = req
        .chapter
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| existing.chapter.clone());
    let content_type = req
        .content_type
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| existing.content_type.clone());
    let keywords = req.keywords.unwrap_or_else(|| existing.keywords.clone());
    let normalized_keywords = extract_keywords(&format!(
        "{title} {subject} {grade_level} {education_level} {chapter} {description} {}",
        keywords.join(" ")
    ));

    let mut set_doc = doc! {
        "title": &title,
        "subject": &subject,
        "grade": &grade_level,
        "grade_level": &grade_level,
        "education_level": &education_level,
        "chapter": &chapter,
        "content_type": &content_type,
        "description": &description,
        "asset_type": &asset_type,
        "keywords": &keywords,
        "normalized_keywords": &normalized_keywords,
        "updated_at": now_iso(),
    };
    if let Some(m3d) = req.model_3d_config {
        if let Ok(b) = mongodb::bson::to_bson(&m3d) {
            set_doc.insert("model_3d_config", b);
        }
    }
    if let Some(mt) = req.mindmap_tree {
        if let Ok(b) = mongodb::bson::to_bson(&mt) {
            set_doc.insert("mindmap_tree", b);
        }
    }
    if let Some(anon) = req.anonymous_author {
        set_doc.insert("anonymous_author", anon);
    }

    if let Some(md) = req.content_markdown {
        if asset_type == "LESSON" && md.trim().is_empty() {
            return Err(AppError::bad_request("Nội dung bài giảng (content_markdown) không được để trống."));
        }
        set_doc.insert("content_markdown", md);
    }

    if let Some(raw_html) = req.lab_html_code.or(req.html_content) {
        if asset_type == "INTERACTIVE_LAB" && raw_html.trim().is_empty() {
            return Err(AppError::bad_request("Nội dung HTML mô phỏng không được để trống."));
        }
        if !raw_html.trim().is_empty() {
            let safe_html = sanitize_virtual_lab_html(&raw_html);
            set_doc.insert("html_content", &safe_html);
            set_doc.insert("lab_html_code", &safe_html);
        }
    }

    if let Some(hidden) = req.is_hidden {
        set_doc.insert("is_hidden", hidden);
    }

    col.update_one(doc! { "id": &existing.id }, doc! { "$set": set_doc })
        .await?;

    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "LIBRARY_UPDATED".to_string(),
        message: format!("Cập nhật tài nguyên '{title}'"),
        actor: Some(auth.user.username.clone()),
    });

    Ok(Json(sanitize_item_for_response(updated, true)))
}

pub async fn verify_library_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id_or_slug): Path<String>,
    body: Option<Json<VerifyLibraryItemRequest>>,
) -> AppResult<Json<SharedLabItem>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let existing = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    let next_verified = body
        .and_then(|b| b.verified)
        .unwrap_or(!existing.is_verified);

    let set_doc = if next_verified {
        doc! {
            "is_verified": true,
            "verified_by": &auth.user.username,
            "updated_at": now_iso(),
        }
    } else {
        doc! {
            "is_verified": false,
            "verified_by": mongodb::bson::Bson::Null,
            "updated_at": now_iso(),
        }
    };

    col.update_one(doc! { "id": &existing.id }, doc! { "$set": set_doc })
        .await?;
    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: if next_verified { "LIBRARY_VERIFIED" } else { "LIBRARY_UNVERIFIED" }.to_string(),
        message: format!(
            "{} xác thực chuẩn kiến thức '{}'",
            if next_verified { "Đã" } else { "Bỏ" },
            existing.title
        ),
        actor: Some(auth.user.username.clone()),
    });

    Ok(Json(sanitize_item_for_response(updated, true)))
}

pub async fn hide_library_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id_or_slug): Path<String>,
    Json(req): Json<HideLibraryItemRequest>,
) -> AppResult<Json<SharedLabItem>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let existing = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    col.update_one(
        doc! { "id": &existing.id },
        doc! { "$set": { "is_hidden": req.hidden, "updated_at": now_iso() } },
    )
    .await?;
    let updated = col
        .find_one(doc! { "id": &existing.id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: if req.hidden { "LIBRARY_HIDDEN" } else { "LIBRARY_SHOWN" }.to_string(),
        message: format!(
            "{} tài nguyên '{}'",
            if req.hidden { "Ẩn" } else { "Hiện lại" },
            existing.title
        ),
        actor: Some(auth.user.username.clone()),
    });

    Ok(Json(sanitize_item_for_response(updated, true)))
}

pub async fn delete_library_item(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id_or_slug): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    auth.require_teacher_or_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let item = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy tài nguyên."))?;

    let is_owner = item.creator_id.as_deref() == Some(&auth.user.id);
    if !is_owner && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Chỉ tác giả hoặc ADMIN mới được xóa tài nguyên này.",
        ));
    }

    col.delete_one(doc! { "id": &item.id }).await?;
    state.cache.invalidate_library().await;
    Ok(Json(json!({ "ok": true })))
}

fn normalize_item_mirrors(mut item: SharedLabItem) -> SharedLabItem {
    if item.grade_level.trim().is_empty() {
        item.grade_level = item.grade.clone();
    }
    if item.grade.trim().is_empty() {
        item.grade = item.grade_level.clone();
    }
    if item.lab_html_code.is_none() && !item.html_content.trim().is_empty() {
        item.lab_html_code = Some(item.html_content.clone());
    }
    if item.html_content.trim().is_empty() {
        if let Some(code) = &item.lab_html_code {
            item.html_content = code.clone();
        }
    }
    item
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::seed_labs::build_all_seed_assets;

    #[test]
    fn sanitizes_responses_and_masks_guest_reporters() {
        let mut item = build_all_seed_assets().into_iter().next().expect("seed item");
        item.upvoted_by = vec!["guest:secret-session-123456".to_string(), "user:u1".to_string()];
        item.flags = vec![LabFlagEntry {
            reason: "Lỗi hiển thị".to_string(),
            reporter: mask_guest_reporter("guest_abcdef9876"),
            created_at: now_iso(),
        }];

        assert_eq!(item.flags[0].reporter, "Khách (…9876)");
        assert!(!item.flags[0].reporter.contains("abcdef"));

        let public_view = sanitize_item_for_response(item.clone(), false);
        assert!(public_view.upvoted_by.is_empty());
        assert!(public_view.flags.is_empty());

        let mod_view = sanitize_item_for_response(item, true);
        assert!(mod_view.upvoted_by.is_empty());
        assert_eq!(mod_view.flags.len(), 1);
    }

    #[test]
    fn computes_can_delete_and_upvoted_per_actor() {
        let mut owned = build_all_seed_assets().into_iter().next().expect("seed item");
        owned.creator_id = Some("teacher-1".to_string());
        owned.upvoted_by = vec!["user:teacher-1".to_string()];

        let mut other = build_all_seed_assets().into_iter().nth(1).expect("seed item 2");
        other.creator_id = None;

        let teacher = crate::models::User {
            id: "teacher-1".to_string(),
            username: "gv1".to_string(),
            email: "gv1@x.local".to_string(),
            full_name: "GV 1".to_string(),
            role: Role::Teacher,
            password_hash: "x".to_string(),
            is_active: true,
            email_verified: false,
            education_level: String::new(),
            grade_level: String::new(),
            school_name: None,
            muted_until_ms: None,
            dashboard_layout: Vec::new(),
            token_version: 0,
            created_at: now_iso(),
            updated_at: now_iso(),
        };
        let manifest = vec![SharedLabManifestItem::from(&owned), SharedLabManifestItem::from(&other)];
        let res = attach_user_meta(manifest, Some("user:teacher-1"), Some(&teacher), &[owned, other]);
        assert!(res[0].upvoted);
        assert!(res[0].can_delete);
        assert!(!res[1].upvoted);
        assert!(!res[1].can_delete);
    }

    #[test]
    fn library_list_filter_normalizes_physics_and_uses_token_boundaries() {
        assert_eq!(subject_filter_regex("Vật lý"), subject_filter_regex("Vật lí"));
        let phys_re = regex::RegexBuilder::new(&subject_filter_regex("Vật lý"))
            .case_insensitive(true)
            .build()
            .expect("valid physics regex");
        assert!(phys_re.is_match("Vật lí"));
        assert!(phys_re.is_match("Vật lý"));
        assert!(phys_re.is_match("vat li"));
        assert!(phys_re.is_match("vat ly"));
        assert!(!phys_re.is_match("Hóa học"));

        let om_re = regex::RegexBuilder::new(&token_word_boundary_regex("om"))
            .case_insensitive(true)
            .build()
            .expect("valid om regex");
        assert!(om_re.is_match("om"));
        assert!(om_re.is_match("dinh luat om"));
        assert!(!om_re.is_match("nhom"));
        assert!(!om_re.is_match("gom"));

        let f = build_library_list_filter(
            "INTERACTIVE_LAB",
            "THPT",
            "Vật lý",
            "11",
            "Điện học",
            "model_2d_3d",
            "định luật ôm",
            Some(true),
            false,
        );
        let clauses = f.get_array("$and").expect("combined clauses under $and");
        assert!(clauses.len() >= 7);
        assert!(f.get("$or").is_none());

        // Verify all 5 frontend taxonomy content_type filter keys build valid filters
        for ct in [
            "learning_path",
            "summary_doc",
            "model_2d_3d",
            "interactive_lesson",
            "public_exam_bank",
        ] {
            let ct_filter = build_library_list_filter("", "", "", "", "", ct, "", None, true);
            assert!(!ct_filter.is_empty(), "content_type '{ct}' filter must not be empty");
        }
    }
}
