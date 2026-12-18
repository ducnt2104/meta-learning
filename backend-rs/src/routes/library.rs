use crate::auth::{extract_guest_header, AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::labs::sanitize_virtual_lab_html;
use crate::models::{now_iso, LabFlagEntry, Role, SharedLabItem, SharedLabManifestItem};
use crate::seed_labs::normalize_vn;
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
    pub subject: Option<String>,
    pub grade: Option<String>,
    pub q: Option<String>,
    pub verified: Option<bool>,
}

#[derive(Deserialize)]
pub struct CreateLabRequest {
    pub title: String,
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    pub html_content: String,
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

pub async fn list_library_manifest(State(state): State<AppState>) -> AppResult<Response> {
    let cache_key = "all".to_string();
    if let Some(cached) = state.cache.shared_library_manifest.get(&cache_key).await {
        state.cache.record_hit();
        return Ok(json_with_cache(cached, "HIT"));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let items = db
        .collection::<SharedLabItem>("shared_library")
        .find(doc! {})
        .sort(doc! { "is_verified": -1, "usage_count": -1 })
        .limit(200)
        .await?
        .try_collect::<Vec<_>>()
        .await?;

    let manifest: Vec<SharedLabManifestItem> =
        items.iter().map(SharedLabManifestItem::from).collect();
    state
        .cache
        .shared_library_manifest
        .insert(cache_key, manifest.clone())
        .await;
    Ok(json_with_cache(manifest, "MISS"))
}

pub async fn list_library(
    State(state): State<AppState>,
    Query(q): Query<LibraryQuery>,
) -> AppResult<Response> {
    let subject = q.subject.as_deref().unwrap_or("").trim().to_string();
    let grade = q.grade.as_deref().unwrap_or("").trim().to_string();
    let query = q.q.as_deref().unwrap_or("").trim().to_string();
    let verified = q.verified;

    let cache_key = format!(
        "s={}|g={}|q={}|v={:?}",
        subject.to_ascii_lowercase(),
        grade.to_ascii_lowercase(),
        normalize_vn(&query),
        verified
    );
    if let Some(cached) = state.cache.shared_library_list.get(&cache_key).await {
        state.cache.record_hit();
        return Ok(json_with_cache(cached, "HIT"));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let mut filter = doc! {};
    if !subject.is_empty() && !subject.eq_ignore_ascii_case("all") {
        let escaped = regex::escape(&subject);
        filter.insert("subject", doc! { "$regex": escaped, "$options": "i" });
    }
    if !grade.is_empty() && !grade.eq_ignore_ascii_case("all") {
        filter.insert("grade", &grade);
    }
    if let Some(v) = verified {
        filter.insert("is_verified", v);
    }
    if !query.is_empty() {
        let norm_q = regex::escape(&normalize_vn(&query));
        let raw_q = regex::escape(&query);
        filter.insert(
            "$or",
            vec![
                doc! { "normalized_keywords": { "$regex": &norm_q, "$options": "i" } },
                doc! { "title": { "$regex": &raw_q, "$options": "i" } },
                doc! { "description": { "$regex": &raw_q, "$options": "i" } },
            ],
        );
    }

    let items = db
        .collection::<SharedLabItem>("shared_library")
        .find(filter)
        .sort(doc! { "is_verified": -1, "usage_count": -1, "upvotes": -1 })
        .limit(200)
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
    Ok(json_with_cache(list, "MISS"))
}

pub async fn get_library_item(
    State(state): State<AppState>,
    Path(id_or_slug): Path<String>,
) -> AppResult<Response> {
    let key = id_or_slug.trim().to_string();
    if let Some(cached) = state.cache.shared_library_item.get(&key).await {
        state.cache.record_hit();
        state.worker.try_send(BgJob::IncrementLibraryUsage {
            id: cached.id.clone(),
        });
        return Ok(json_with_cache(cached, "HIT"));
    }
    state.cache.record_miss();

    let db = state.db.get().await?;
    let item = db
        .collection::<SharedLabItem>("shared_library")
        .find_one(doc! { "$or": [{ "id": &key }, { "slug": &key }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mô phỏng trong thư viện."))?;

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
    state.worker.try_send(BgJob::IncrementLibraryUsage {
        id: item.id.clone(),
    });

    Ok(json_with_cache(item, "MISS"))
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

    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let item = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mô phỏng."))?;

    let already = item.upvoted_by.iter().any(|x| x == &actor);
    let (upvoted, new_count) = if already {
        let next = item.upvotes.saturating_sub(1);
        col.update_one(
            doc! { "id": &item.id },
            doc! {
                "$pull": { "upvoted_by": &actor },
                "$set": { "upvotes": next as i64, "updated_at": now_iso() }
            },
        )
        .await?;
        (false, next)
    } else {
        let next = item.upvotes + 1;
        col.update_one(
            doc! { "id": &item.id },
            doc! {
                "$addToSet": { "upvoted_by": &actor },
                "$set": { "upvotes": next as i64, "updated_at": now_iso() }
            },
        )
        .await?;
        (true, next)
    };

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
    let reporter = opt_auth
        .0
        .as_ref()
        .map(|u| u.username.clone())
        .or_else(|| {
            req.guest_session_id
                .filter(|s| !s.trim().is_empty())
                .or_else(|| extract_guest_header(&headers))
        })
        .unwrap_or_else(|| "anonymous".to_string());

    let db = state.db.get().await?;
    let col = db.collection::<SharedLabItem>("shared_library");
    let item = col
        .find_one(doc! { "$or": [{ "id": id_or_slug.trim() }, { "slug": id_or_slug.trim() }] })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy mô phỏng."))?;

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

    state.cache.invalidate_library().await;
    state.worker.try_send(BgJob::RecordAuditEvent {
        kind: "LAB_FLAGGED".to_string(),
        message: format!("Gắn cờ mô phỏng '{}'", item.title),
        actor: Some(reporter),
    });

    Ok(Json(json!({
        "id": item.id,
        "flag_count": item.flag_count + 1,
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
    if title.is_empty() || subject.is_empty() {
        return Err(AppError::bad_request("Vui lòng nhập tiêu đề và môn học."));
    }
    if req.html_content.trim().is_empty() {
        return Err(AppError::bad_request("Nội dung HTML mô phỏng không được để trống."));
    }

    let safe_html = sanitize_virtual_lab_html(&req.html_content);
    let slug_base: String = normalize_vn(&title)
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let suffix = &Uuid::new_v4().to_string()[..6];
    let slug = format!("{}-{suffix}", slug_base.trim_matches('-'));
    let normalized_keywords = normalize_vn(&format!(
        "{title} {subject} {} {} {}",
        req.grade,
        req.description,
        req.keywords.join(" ")
    ));
    let now = now_iso();

    let item = SharedLabItem {
        id: Uuid::new_v4().to_string(),
        slug,
        title: title.clone(),
        subject,
        grade: req.grade.trim().to_string(),
        description: req.description.trim().to_string(),
        keywords: req.keywords,
        normalized_keywords,
        html_content: safe_html,
        creator_id: Some(auth.user.id.clone()),
        creator_name: auth.user.full_name.clone(),
        is_verified: auth.user.role == Role::Admin,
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
        message: format!("Thêm mô phỏng '{}' vào thư viện", title),
        actor: Some(auth.user.username.clone()),
    });

    Ok(Json(item))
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
        .ok_or_else(|| AppError::not_found("Không tìm thấy mô phỏng."))?;

    let is_owner = item.creator_id.as_deref() == Some(&auth.user.id);
    if !is_owner && auth.user.role != Role::Admin {
        return Err(AppError::forbidden(
            "FORBIDDEN",
            "Chỉ tác giả hoặc ADMIN mới được xóa mô phỏng này.",
        ));
    }

    col.delete_one(doc! { "id": &item.id }).await?;
    state.cache.invalidate_library().await;
    Ok(Json(json!({ "ok": true })))
}
