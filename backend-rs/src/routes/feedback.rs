use crate::auth::{AuthUser, OptionalAuthUser};
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, FeedbackItem};
use crate::state::AppState;
use axum::extract::{Path, Query, State};
use axum::Json;
use futures_util::TryStreamExt;
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

fn normalize_feedback_category(raw: &str) -> &'static str {
    match raw.trim().to_ascii_lowercase().as_str() {
        "bug" | "error" | "loi" => "bug",
        "feature" | "suggestion" | "de_xuat" => "feature",
        "content" | "noi_dung" => "content",
        "ui" | "ux" | "ui_ux" | "ui/ux" | "giao_dien" => "ui",
        _ => "other",
    }
}

fn normalize_feedback_status(raw: &str) -> Option<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "open" | "new" => Some("open"),
        "in_progress" | "in_review" | "reviewing" | "pending" => Some("in_progress"),
        "resolved" | "done" | "fixed" => Some("resolved"),
        "closed" | "dismissed" => Some("closed"),
        _ => None,
    }
}

#[derive(Deserialize)]
pub struct CreateFeedbackRequest {
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub page_url: String,
    #[serde(default)]
    pub context_id: Option<String>,
    pub message: String,
    #[serde(default)]
    pub user_name: Option<String>,
}

#[derive(Deserialize)]
pub struct ListFeedbackQuery {
    pub status: Option<String>,
    pub category: Option<String>,
    pub q: Option<String>,
    pub page: Option<u64>,
    pub limit: Option<u64>,
}

#[derive(Serialize)]
pub struct ListFeedbackResponse {
    pub items: Vec<FeedbackItem>,
    pub total: u64,
    pub open_count: u64,
    pub page: u64,
    pub limit: u64,
}

#[derive(Deserialize)]
pub struct UpdateFeedbackRequest {
    pub status: Option<String>,
    pub admin_note: Option<String>,
}

/// `POST /api/feedback` — Submit bug report or feature suggestion for Đội ngũ DNT.
pub async fn create_feedback(
    State(state): State<AppState>,
    opt_auth: OptionalAuthUser,
    Json(req): Json<CreateFeedbackRequest>,
) -> AppResult<Json<FeedbackItem>> {
    let message = req.message.trim().to_string();
    let msg_chars = message.chars().count();
    if msg_chars < 5 || msg_chars > 2000 {
        return Err(AppError::validation(
            "INVALID_MESSAGE",
            "Nội dung góp ý / báo lỗi phải từ 5 đến 2000 ký tự.",
        ));
    }

    let category = normalize_feedback_category(&req.category).to_string();
    let page_url: String = req.page_url.trim().chars().take(500).collect();
    let context_id = req
        .context_id
        .map(|s| s.trim().chars().take(128).collect::<String>())
        .filter(|s| !s.is_empty());

    let (user_id, user_name) = match opt_auth.0 {
        Some(u) => (Some(u.id), u.full_name),
        None => (
            None,
            req.user_name
                .map(|s| s.trim().chars().take(80).collect::<String>())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Khách".to_string()),
        ),
    };

    let now = now_iso();
    let item = FeedbackItem {
        id: Uuid::new_v4().to_string(),
        user_id,
        user_name: user_name.clone(),
        category: category.clone(),
        page_url,
        context_id,
        message,
        status: "open".to_string(),
        admin_note: None,
        created_at: now.clone(),
        updated_at: Some(now),
    };

    let db = state.db.get().await?;
    db.collection::<FeedbackItem>("feedbacks")
        .insert_one(&item)
        .await?;

    state.worker.try_send(crate::worker::BgJob::RecordAuditEvent {
        kind: "FEEDBACK_RECEIVED".to_string(),
        message: format!("Góp ý mới ({category}) từ {user_name}"),
        actor: Some(user_name),
    });

    Ok(Json(item))
}

/// `GET /api/admin/feedback` — Admin inbox for user feedback & bug reports.
pub async fn list_admin_feedback(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(q): Query<ListFeedbackQuery>,
) -> AppResult<Json<ListFeedbackResponse>> {
    auth.require_admin()?;
    let db = state.db.get().await?;
    let col = db.collection::<FeedbackItem>("feedbacks");

    let mut filter = doc! {};
    if let Some(st) = q
        .status
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        let canonical = normalize_feedback_status(st).unwrap_or("open");
        filter.insert("status", canonical);
    }
    if let Some(cat) = q
        .category
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
    {
        filter.insert("category", normalize_feedback_category(cat));
    }
    if let Some(search) = q.q.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let escaped = regex::escape(search);
        filter.insert(
            "$or",
            vec![
                doc! { "message": { "$regex": &escaped, "$options": "i" } },
                doc! { "user_name": { "$regex": &escaped, "$options": "i" } },
                doc! { "page_url": { "$regex": &escaped, "$options": "i" } },
            ],
        );
    }

    let page = q.page.unwrap_or(1).max(1);
    let limit = q.limit.unwrap_or(50).clamp(1, 200);
    let skip = (page - 1) * limit;

    let (total, open_count, cursor_res) = tokio::join!(
        col.count_documents(filter.clone()),
        col.count_documents(doc! { "status": "open" }),
        col.find(filter)
            .sort(doc! { "created_at": -1 })
            .skip(skip)
            .limit(limit as i64)
    );

    let items = cursor_res?.try_collect::<Vec<FeedbackItem>>().await?;
    Ok(Json(ListFeedbackResponse {
        items,
        total: total?,
        open_count: open_count?,
        page,
        limit,
    }))
}

/// `PATCH /api/admin/feedback/{id}` — Update status & internal admin resolution note.
pub async fn update_admin_feedback(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
    Json(req): Json<UpdateFeedbackRequest>,
) -> AppResult<Json<FeedbackItem>> {
    auth.require_admin()?;
    let mut set_doc = doc! { "updated_at": now_iso() };

    if let Some(status_raw) = req.status {
        let canonical = normalize_feedback_status(&status_raw).ok_or_else(|| {
            AppError::validation(
                "INVALID_STATUS",
                "Trạng thái phải là: open, in_progress, resolved hoặc closed.",
            )
        })?;
        set_doc.insert("status", canonical);
    }

    if let Some(note) = req.admin_note {
        let trimmed: String = note.trim().chars().take(2000).collect();
        if trimmed.is_empty() {
            set_doc.insert("admin_note", mongodb::bson::Bson::Null);
        } else {
            set_doc.insert("admin_note", trimmed);
        }
    }

    let db = state.db.get().await?;
    let col = db.collection::<FeedbackItem>("feedbacks");
    let res = col
        .update_one(doc! { "id": &id }, doc! { "$set": set_doc })
        .await?;
    if res.matched_count == 0 {
        return Err(AppError::not_found("Không tìm thấy phản hồi này."));
    }

    let updated = col
        .find_one(doc! { "id": &id })
        .await?
        .ok_or_else(|| AppError::not_found("Không tìm thấy phản hồi này."))?;
    Ok(Json(updated))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_feedback_category_and_status_aliases() {
        assert_eq!(normalize_feedback_category("UX"), "ui");
        assert_eq!(normalize_feedback_category("ui"), "ui");
        assert_eq!(normalize_feedback_category("BUG"), "bug");
        assert_eq!(normalize_feedback_category("feature"), "feature");
        assert_eq!(normalize_feedback_category("content"), "content");
        assert_eq!(normalize_feedback_category("unknown"), "other");

        assert_eq!(normalize_feedback_status("OPEN"), Some("open"));
        assert_eq!(normalize_feedback_status("IN_REVIEW"), Some("in_progress"));
        assert_eq!(normalize_feedback_status("in_progress"), Some("in_progress"));
        assert_eq!(normalize_feedback_status("RESOLVED"), Some("resolved"));
        assert_eq!(normalize_feedback_status("CLOSED"), Some("closed"));
        assert_eq!(normalize_feedback_status("bogus"), None);
    }
}
