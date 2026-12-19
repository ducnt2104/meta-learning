use crate::auth::{hash_password, normalize_username};
use crate::config::AppConfig;
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, Role, User};
use mongodb::bson::doc;
use mongodb::options::{ClientOptions, IndexOptions};
use mongodb::{Client, Database, IndexModel};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;
use uuid::Uuid;

struct DbInner {
    db: Option<Database>,
    last_attempt: Option<Instant>,
}

#[derive(Clone)]
pub struct DbManager {
    config: Arc<AppConfig>,
    inner: Arc<RwLock<DbInner>>,
}

impl DbManager {
    pub fn new(config: Arc<AppConfig>) -> Self {
        Self {
            config,
            inner: Arc::new(RwLock::new(DbInner {
                db: None,
                last_attempt: None,
            })),
        }
    }

    pub async fn connect_initial(&self) -> bool {
        match self.try_connect().await {
            Ok(db) => {
                let mut inner = self.inner.write().await;
                inner.db = Some(db);
                inner.last_attempt = Some(Instant::now());
                true
            }
            Err(msg) => {
                tracing::warn!("{msg}");
                let mut inner = self.inner.write().await;
                inner.db = None;
                inner.last_attempt = Some(Instant::now());
                false
            }
        }
    }

    pub async fn is_connected(&self) -> bool {
        let maybe_db = { self.inner.read().await.db.clone() };
        let Some(db) = maybe_db else {
            return false;
        };
        match tokio::time::timeout(Duration::from_secs(2), db.run_command(doc! { "ping": 1 })).await {
            Ok(Ok(_)) => true,
            _ => false,
        }
    }

    pub async fn get(&self) -> AppResult<Database> {
        {
            let guard = self.inner.read().await;
            if let Some(db) = &guard.db {
                return Ok(db.clone());
            }
            // Avoid hammering MongoDB on every request when URI is missing or unreachable
            if self.config.mongodb_uri.is_none() {
                return Err(AppError::db_unavailable());
            }
            if let Some(last) = guard.last_attempt {
                if last.elapsed() < Duration::from_secs(10) {
                    return Err(AppError::db_unavailable());
                }
            }
        }

        let mut guard = self.inner.write().await;
        if let Some(db) = &guard.db {
            return Ok(db.clone());
        }
        guard.last_attempt = Some(Instant::now());
        match self.try_connect().await {
            Ok(db) => {
                guard.db = Some(db.clone());
                Ok(db)
            }
            Err(msg) => {
                tracing::warn!("Lazy MongoDB reconnect failed: {msg}");
                Err(AppError::db_unavailable())
            }
        }
    }

    async fn try_connect(&self) -> Result<Database, String> {
        let uri = self
            .config
            .mongodb_uri
            .as_deref()
            .ok_or_else(|| "MONGODB_URI is not configured; running without database persistence.".to_string())?;

        let mut opts = ClientOptions::parse(uri)
            .await
            .map_err(|e| format!("Invalid MONGODB_URI: {e}"))?;
        opts.max_pool_size = Some(self.config.mongodb_max_pool_size);
        opts.min_pool_size = Some(self.config.mongodb_min_pool_size);
        opts.connect_timeout = Some(Duration::from_secs(5));
        opts.server_selection_timeout = Some(Duration::from_secs(5));
        opts.app_name = Some("metalearn-ai-backend".to_string());

        let client = Client::with_options(opts)
            .map_err(|e| format!("Failed to create MongoDB client: {e}"))?;
        let db = client.database(&self.config.mongodb_db_name);

        db.run_command(doc! { "ping": 1 })
            .await
            .map_err(|e| format!("MongoDB ping failed: {e}"))?;

        if let Err(e) = ensure_indexes(&db).await {
            tracing::warn!(error = %e, "Failed to create one or more MongoDB indexes");
        }
        if let Err(e) = seed_admin_if_missing(&db, &self.config).await {
            tracing::warn!(error = %e, "Failed to auto-seed Super Admin account");
        }
        if let Err(e) = crate::seed::seed_if_empty(&db, &self.config).await {
            tracing::warn!(error = %e, "Failed to run idempotent demo seed");
        }

        tracing::info!(db = %self.config.mongodb_db_name, "Connected to MongoDB successfully");
        Ok(db)
    }
}

async fn ensure_indexes(db: &Database) -> mongodb::error::Result<()> {
    // users
    let users = db.collection::<mongodb::bson::Document>("users");
    users
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "username": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "email": 1 })
                .options(
                    IndexOptions::builder()
                        .unique(true)
                        .partial_filter_expression(doc! { "email": { "$gt": "" } })
                        .build(),
                )
                .build(),
            IndexModel::builder().keys(doc! { "role": 1 }).build(),
        ])
        .await?;

    // classes
    let classes = db.collection::<mongodb::bson::Document>("classes");
    classes
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "join_code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "teacher_id": 1 }).build(),
        ])
        .await?;

    // exams
    let exams = db.collection::<mongodb::bson::Document>("exams");
    exams
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "share_code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "creator_id": 1 }).build(),
        ])
        .await?;

    // submissions
    let submissions = db.collection::<mongodb::bson::Document>("submissions");
    submissions
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "exam_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "student_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "score": -1, "time_spent_seconds": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! {
                    "exam_id": 1,
                    "status": 1,
                    "total_score_centi": -1,
                    "duration_ms": 1,
                    "submitted_at_ms": 1
                })
                .build(),
        ])
        .await?;

    // learning_paths
    let paths = db.collection::<mongodb::bson::Document>("learning_paths");
    paths
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "user_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "guest_session_id": 1 }).build(),
        ])
        .await?;

    // question_bank (legacy & structured v2 items)
    let bank = db.collection::<mongodb::bson::Document>("question_bank");
    bank.create_indexes([
        IndexModel::builder()
            .keys(doc! { "id": 1 })
            .options(IndexOptions::builder().unique(true).build())
            .build(),
        IndexModel::builder().keys(doc! { "teacher_id": 1 }).build(),
        IndexModel::builder()
            .keys(doc! { "bank_id": 1, "question_type": 1, "cognitive_level": 1 })
            .build(),
    ])
    .await?;

    // question_banks (Exam Engine v2 containers for Teacher & Student)
    let banks = db.collection::<mongodb::bson::Document>("question_banks");
    banks
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "visibility": 1, "subject": 1 }).build(),
        ])
        .await?;

    // attempt_snapshots (non-expiring immutable snapshots)
    let snapshots = db.collection::<mongodb::bson::Document>("attempt_snapshots");
    snapshots
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "exam_id": 1 }).build(),
        ])
        .await?;

    // exam_media (extracted DOCX images & student essay handwritten uploads)
    let media = db.collection::<mongodb::bson::Document>("exam_media");
    media
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
        ])
        .await?;

    // exam_matrices & sub_exams
    let matrices = db.collection::<mongodb::bson::Document>("exam_matrices");
    matrices
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
        ])
        .await?;

    let sub_exams = db.collection::<mongodb::bson::Document>("sub_exams");
    sub_exams
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "parent_exam_id": 1, "sub_exam_code": 1 })
                .build(),
        ])
        .await?;

    // cheat_logs
    let cheat_logs = db.collection::<mongodb::bson::Document>("cheat_logs");
    cheat_logs
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1, "timestamp_ms": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "timestamp_ms": -1 })
                .build(),
        ])
        .await?;

    // mistake_notebook
    let mistakes = db.collection::<mongodb::bson::Document>("mistake_notebook");
    mistakes
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "question_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "mastered": 1, "next_review_at_ms": 1 })
                .build(),
        ])
        .await?;

    // exam_attempts (24h TTL on created_at)
    let attempts = db.collection::<mongodb::bson::Document>("exam_attempts");
    attempts
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "created_at": 1 })
                .options(
                    IndexOptions::builder()
                        .expire_after(Duration::from_secs(86_400))
                        .build(),
                )
                .build(),
        ])
        .await?;

    // shared_library (Upgrade Module 2)
    let library = db.collection::<mongodb::bson::Document>("shared_library");
    library
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "slug": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "is_verified": 1, "usage_count": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! {
                    "asset_type": 1,
                    "is_hidden": 1,
                    "is_verified": -1,
                    "usage_count": -1
                })
                .build(),
            IndexModel::builder()
                .keys(doc! {
                    "title": "text",
                    "normalized_keywords": "text",
                    "subject": "text"
                })
                .options(
                    IndexOptions::builder()
                        .default_language("none".to_string())
                        .build(),
                )
                .build(),
        ])
        .await?;

    // ai_content_cache (v2.5 TTL 14 days for fast repeated diagnostics & roadmaps)
    let ai_cache_col = db.collection::<mongodb::bson::Document>("ai_content_cache");
    ai_cache_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "cache_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "created_at": 1 })
                .options(
                    IndexOptions::builder()
                        .expire_after(Duration::from_secs(14 * 86_400))
                        .build(),
                )
                .build(),
        ])
        .await?;

    // focus_sessions (Deep Focus Pomodoro history)
    let focus_col = db.collection::<mongodb::bson::Document>("focus_sessions");
    focus_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "started_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "guest_session_id": 1, "started_at": -1 })
                .build(),
        ])
        .await?;

    // notifications (In-app notification center)
    let notif_col = db.collection::<mongodb::bson::Document>("notifications");
    notif_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "is_read": 1, "created_at": -1 })
                .build(),
        ])
        .await?;

    // class_posts (LMS announcements / directives / materials)
    let posts_col = db.collection::<mongodb::bson::Document>("class_posts");
    posts_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "class_id": 1, "is_pinned": -1, "created_at": -1 })
                .build(),
        ])
        .await?;

    // class_assignments & class_submissions
    let asg_col = db.collection::<mongodb::bson::Document>("class_assignments");
    asg_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "class_id": 1, "due_at": 1 })
                .build(),
        ])
        .await?;

    let csub_col = db.collection::<mongodb::bson::Document>("class_submissions");
    csub_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "assignment_id": 1, "student_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "class_id": 1, "student_id": 1 })
                .build(),
        ])
        .await?;

    // sm2_reviews (Spaced repetition queue)
    let sm2_col = db.collection::<mongodb::bson::Document>("sm2_reviews");
    sm2_col
        .create_indexes([
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "concept": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "next_review_at_ms": 1 })
                .build(),
        ])
        .await?;

    Ok(())
}

async fn seed_admin_if_missing(db: &Database, config: &AppConfig) -> AppResult<()> {
    let users = db.collection::<User>("users");
    let count = users.count_documents(doc! { "role": "ADMIN" }).await?;
    if count > 0 {
        return Ok(());
    }

    let username = normalize_username(&config.admin_init_username);
    let existing = users.find_one(doc! { "username": &username }).await?;
    if existing.is_some() {
        tracing::warn!(
            username = %username,
            "Username already exists with non-ADMIN role; skipping auto-seed"
        );
        return Ok(());
    }

    let now = now_iso();
    let password_hash = hash_password(&config.admin_init_password)?;
    let admin = User {
        id: Uuid::new_v4().to_string(),
        username: username.clone(),
        email: format!("{username}@metalearn.local"),
        full_name: "Quản trị viên Hệ thống".to_string(),
        role: Role::Admin,
        password_hash,
        is_active: true,
        created_at: now.clone(),
        updated_at: now,
    };
    users.insert_one(admin).await?;
    tracing::info!(username = %username, "Auto-seeded initial Super Admin account");
    Ok(())
}
