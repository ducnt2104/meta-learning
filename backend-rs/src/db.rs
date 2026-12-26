use crate::auth::{hash_password, normalize_email, normalize_username};
use crate::config::AppConfig;
use crate::error::{AppError, AppResult};
use crate::models::{now_iso, Role, User};
use mongodb::bson::doc;
use mongodb::options::{ClientOptions, IndexOptions};
use mongodb::{Client, Database, IndexModel};
use std::sync::atomic::{AtomicBool, Ordering};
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
    healthy: Arc<AtomicBool>,
}

impl DbManager {
    pub fn new(config: Arc<AppConfig>) -> Self {
        Self {
            config,
            inner: Arc::new(RwLock::new(DbInner {
                db: None,
                last_attempt: None,
            })),
            healthy: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Lock-free O(1) health status for `< 5ms` `/healthz` responses (updated in background).
    pub fn is_connected_fast(&self) -> bool {
        self.healthy.load(Ordering::Relaxed)
    }

    /// Starts a lightweight background MongoDB ping task every 15s so `/healthz` never blocks on I/O.
    pub fn spawn_health_monitor(&self) {
        let manager = self.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(15));
            loop {
                interval.tick().await;
                let ok = manager.is_connected().await;
                manager.healthy.store(ok, Ordering::Relaxed);
            }
        });
    }

    pub async fn connect_initial(&self) -> bool {
        match self.try_connect().await {
            Ok(db) => {
                let mut inner = self.inner.write().await;
                inner.db = Some(db);
                inner.last_attempt = Some(Instant::now());
                self.healthy.store(true, Ordering::Relaxed);
                true
            }
            Err(msg) => {
                tracing::warn!("{msg}");
                let mut inner = self.inner.write().await;
                inner.db = None;
                inner.last_attempt = Some(Instant::now());
                self.healthy.store(false, Ordering::Relaxed);
                false
            }
        }
    }

    pub async fn is_connected(&self) -> bool {
        let maybe_db = { self.inner.read().await.db.clone() };
        let Some(db) = maybe_db else {
            return false;
        };
        matches!(
            tokio::time::timeout(Duration::from_secs(2), db.run_command(doc! { "ping": 1 })).await,
            Ok(Ok(_))
        )
    }

    pub async fn get(&self) -> AppResult<Database> {
        {
            let guard = self.inner.read().await;
            if let Some(db) = &guard.db {
                return Ok(db.clone());
            }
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
                self.healthy.store(true, Ordering::Relaxed);
                Ok(db)
            }
            Err(msg) => {
                self.healthy.store(false, Ordering::Relaxed);
                tracing::warn!("Lazy MongoDB reconnect failed: {msg}");
                Err(AppError::db_unavailable())
            }
        }
    }

    async fn try_connect(&self) -> Result<Database, String> {
        let uri = self.config.mongodb_uri.as_deref().ok_or_else(|| {
            "MONGODB_URI is not configured; running without database persistence.".to_string()
        })?;

        let mut opts = ClientOptions::parse(uri)
            .await
            .map_err(|e| format!("Invalid MONGODB_URI: {e}"))?;
        opts.max_pool_size = Some(self.config.mongodb_max_pool_size);
        opts.min_pool_size = Some(self.config.mongodb_min_pool_size);
        opts.max_idle_time = Some(Duration::from_secs(self.config.mongodb_max_idle_secs));
        opts.connect_timeout = Some(Duration::from_secs(4));
        opts.server_selection_timeout = Some(Duration::from_secs(4));
        opts.app_name = Some("metalearn-ai-backend".to_string());

        let client = Client::with_options(opts)
            .map_err(|e| format!("Failed to create MongoDB client: {e}"))?;
        let db = client.database(&self.config.mongodb_db_name);

        db.run_command(doc! { "ping": 1 })
            .await
            .map_err(|e| format!("MongoDB ping failed: {e}"))?;

        // Resilient per-index creation: one index conflict NEVER aborts remaining collections
        ensure_indexes(&db).await;

        // Idempotently seed real DB-backed Exam Room Shop items
        crate::bounty::seed_exam_shop_items(&db).await;

        // Zero mock/demo seeding! Bootstrap Super Admin ONLY when explicitly configured via env.
        if let Err(e) = bootstrap_admin_if_configured(&db, &self.config).await {
            tracing::warn!(error = %e, "Failed to bootstrap initial Super Admin account");
        }

        tracing::info!(db = %self.config.mongodb_db_name, "Connected to MongoDB successfully");
        Ok(db)
    }
}

async fn create_indexes_resilient(db: &Database, collection: &str, indexes: Vec<IndexModel>) {
    let col = db.collection::<mongodb::bson::Document>(collection);
    for idx in indexes {
        if let Err(e) = col.create_index(idx).await {
            tracing::warn!(
                collection = collection,
                error = %e,
                "Failed to ensure MongoDB index (continuing)"
            );
        }
    }
}

async fn ensure_indexes(db: &Database) {
    // users
    create_indexes_resilient(
        db,
        "users",
        vec![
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
        ],
    )
    .await;

    // email_otps (Real Email OTP with automatic MongoDB TTL expiry)
    create_indexes_resilient(
        db,
        "email_otps",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "email": 1, "purpose": 1, "created_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "expires_at": 1 })
                .options(
                    IndexOptions::builder()
                        .expire_after(Duration::from_secs(0))
                        .build(),
                )
                .build(),
        ],
    )
    .await;

    // classes
    create_indexes_resilient(
        db,
        "classes",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "join_code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "join_code_normalized": 1 })
                .options(IndexOptions::builder().unique(true).sparse(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "teacher_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "student_ids": 1 }).build(),
            IndexModel::builder().keys(doc! { "co_teacher_ids": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "is_public": 1, "subject": 1, "grade": 1, "created_at": -1 })
                .build(),
        ],
    )
    .await;

    // exams
    create_indexes_resilient(
        db,
        "exams",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "share_code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "share_code_normalized": 1 })
                .options(IndexOptions::builder().unique(true).sparse(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "creator_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "class_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "class_ids": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "visibility": 1, "is_published": 1, "created_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! {
                    "visibility": 1,
                    "is_published": 1,
                    "deleted_at": 1,
                    "subject": 1,
                    "grade": 1,
                    "created_at": -1
                })
                .build(),
            IndexModel::builder()
                .keys(doc! { "creator_id": 1, "deleted_at": 1, "created_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "creator_id": 1, "deleted_at": 1, "created_at": -1, "id": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "code": 1 })
                .options(IndexOptions::builder().unique(true).sparse(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "status": 1, "created_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "bounty_pool.status": 1, "available_to": 1 })
                .build(),
        ],
    )
    .await;

    // submissions
    create_indexes_resilient(
        db,
        "submissions",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "exam_id": 1 }).build(),
            IndexModel::builder().keys(doc! { "student_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "student_id": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "submitted_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "student_id": 1, "submitted_at_ms": -1 })
                .build(),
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
            IndexModel::builder()
                .keys(doc! {
                    "exam_id": 1,
                    "total_score_centi": -1,
                    "duration_ms": 1,
                    "submitted_at_ms": 1
                })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "guest_session_id": 1 })
                .build(),
        ],
    )
    .await;

    // learning_paths
    create_indexes_resilient(
        db,
        "learning_paths",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "user_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "guest_session_id": 1 })
                .build(),
        ],
    )
    .await;

    // question_bank (individual questions inside banks)
    create_indexes_resilient(
        db,
        "question_bank",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "teacher_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "bank_id": 1, "question_type": 1, "cognitive_level": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "bank_id": 1, "created_at": -1, "id": -1 })
                .build(),
        ],
    )
    .await;

    // question_banks (containers with public slug discovery)
    create_indexes_resilient(
        db,
        "question_banks",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "share_slug_normalized": 1 })
                .options(IndexOptions::builder().unique(true).sparse(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "visibility": 1, "subject": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "visibility": 1, "grade_level": 1, "updated_at": -1 })
                .build(),
        ],
    )
    .await;

    // attempt_snapshots
    create_indexes_resilient(
        db,
        "attempt_snapshots",
        vec![
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "exam_id": 1 }).build(),
        ],
    )
    .await;

    // exam_media
    create_indexes_resilient(
        db,
        "exam_media",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
        ],
    )
    .await;

    // exam_matrices (shareable community & private matrices)
    create_indexes_resilient(
        db,
        "exam_matrices",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "share_slug_normalized": 1 })
                .options(IndexOptions::builder().unique(true).sparse(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "visibility": 1, "subject": 1, "grade_level": 1 })
                .build(),
        ],
    )
    .await;

    // sub_exams
    create_indexes_resilient(
        db,
        "sub_exams",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "parent_exam_id": 1, "sub_exam_code": 1 })
                .build(),
        ],
    )
    .await;

    // cheat_logs
    create_indexes_resilient(
        db,
        "cheat_logs",
        vec![
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1, "timestamp_ms": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "timestamp_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "attempt_id": 1, "timestamp_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "student_id": 1, "timestamp_ms": -1 })
                .build(),
        ],
    )
    .await;

    // mistake_notebook
    create_indexes_resilient(
        db,
        "mistake_notebook",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "question_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "mastered": 1, "next_review_at_ms": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "subject": 1, "next_review_at_ms": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "is_public": 1, "updated_at": -1 })
                .build(),
        ],
    )
    .await;

    // shared_mistake_decks (PII-free community review decks)
    create_indexes_resilient(
        db,
        "shared_mistake_decks",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "slug_normalized": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "owner_id": 1 }).build(),
            IndexModel::builder()
                .keys(doc! { "subject": 1, "created_at": -1 })
                .build(),
        ],
    )
    .await;

    // exam_attempts (24h TTL on created_at)
    create_indexes_resilient(
        db,
        "exam_attempts",
        vec![
            IndexModel::builder()
                .keys(doc! { "attempt_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "submitted": 1, "created_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "created_at": 1 })
                .options(
                    IndexOptions::builder()
                        .expire_after(Duration::from_secs(86_400))
                        .build(),
                )
                .build(),
        ],
    )
    .await;

    // shared_library (Knowledge Flywheel 2D/3D/Lessons)
    create_indexes_resilient(
        db,
        "shared_library",
        vec![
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
                    "education_level": 1,
                    "grade_level": 1,
                    "subject": 1,
                    "content_type": 1
                })
                .build(),
            IndexModel::builder()
                .keys(doc! { "source_hash": 1 })
                .options(IndexOptions::builder().sparse(true).build())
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
        ],
    )
    .await;

    // interactive_lessons (Interactive Lesson Studio v2.0)
    create_indexes_resilient(
        db,
        "interactive_lessons",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "author_id": 1, "updated_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "subject": 1, "grade_level": 1, "updated_at": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "assigned_class_ids": 1 })
                .build(),
        ],
    )
    .await;

    // feedbacks (Đội ngũ DNT bug reports & feedback queue)
    create_indexes_resilient(
        db,
        "feedbacks",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "status": 1, "created_at": -1 })
                .build(),
            IndexModel::builder().keys(doc! { "user_id": 1 }).build(),
        ],
    )
    .await;

    // ai_content_cache (14-day TTL)
    create_indexes_resilient(
        db,
        "ai_content_cache",
        vec![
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
        ],
    )
    .await;

    // focus_sessions
    create_indexes_resilient(
        db,
        "focus_sessions",
        vec![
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
        ],
    )
    .await;

    // notifications
    create_indexes_resilient(
        db,
        "notifications",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "is_read": 1, "created_at": -1 })
                .build(),
        ],
    )
    .await;

    // class_posts
    create_indexes_resilient(
        db,
        "class_posts",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "class_id": 1, "is_pinned": -1, "created_at": -1 })
                .build(),
        ],
    )
    .await;

    // class_assignments & class_submissions
    create_indexes_resilient(
        db,
        "class_assignments",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "class_id": 1, "due_at": 1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "class_submissions",
        vec![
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
        ],
    )
    .await;

    // sm2_reviews
    create_indexes_resilient(
        db,
        "sm2_reviews",
        vec![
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
        ],
    )
    .await;

    // user_wallets (MetaLearn Coin Economy v3.0 Ultra)
    create_indexes_resilient(
        db,
        "user_wallets",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "balance": -1 }).build(),
            IndexModel::builder().keys(doc! { "mlg_balance": -1 }).build(),
        ],
    )
    .await;

    // reward_ledger (Authoritative idempotent Dual-Currency MLC/MLG reward & sink ledger)
    create_indexes_resilient(
        db,
        "reward_ledger",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "idempotency_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "flow_type": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "reason": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // profile_snapshots (Auto backup snapshots before major profile/wallet mutations for Admin 1-click restore)
    create_indexes_resilient(
        db,
        "profile_snapshots",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // coin_ledger (Authoritative idempotent MetaLearn Coin transaction log)
    create_indexes_resilient(
        db,
        "coin_ledger",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "idempotency_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "reason": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // mails (Admin & Global Broadcast Inbox — 1 doc per broadcast!)
    create_indexes_resilient(
        db,
        "mails",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "scope": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "target_user_ids": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "classroom_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // user_mail_claims (per-user read/claim/delete state)
    create_indexes_resilient(
        db,
        "user_mail_claims",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "mail_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        ],
    )
    .await;

    // giftcodes & giftcode_redemptions
    create_indexes_resilient(
        db,
        "giftcodes",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "is_active": 1, "expires_at_ms": 1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "giftcode_redemptions",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "giftcode_id": 1, "user_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "giftcode_id": 1, "redeemed_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // admin_audit_logs (persistent admin mutation trail)
    create_indexes_resilient(
        db,
        "admin_audit_logs",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "action": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "target_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // mlc_transactions (ACID idempotent wallet mutation journal)
    create_indexes_resilient(
        db,
        "mlc_transactions",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "idempotency_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // user_quests (Daily/Weekly Quest Engine)
    create_indexes_resilient(
        db,
        "user_quests",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "period_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        ],
    )
    .await;

    // chat_channels, chat_messages, chat_mutes, chat_reports
    create_indexes_resilient(
        db,
        "chat_channels",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "kind": 1, "last_message_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "member_ids": 1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "chat_messages",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "channel_id": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "channel_id": 1, "deleted": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "channel_id": 1, "id": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "sender_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "chat_mutes",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "muted_until_ms": -1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "chat_reports",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "message_id": 1 })
                .build(),
        ],
    )
    .await;

    // lab_progress (2D/3D Interactive Lab completion & micro-quiz rewards)
    create_indexes_resilient(
        db,
        "lab_progress",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "lab_slug": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        ],
    )
    .await;

    // exam_bookmarks (Phase 4 Public Exam Library bookmarks/favorites)
    create_indexes_resilient(
        db,
        "exam_bookmarks",
        vec![
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "exam_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // exam_ratings (Phase 4 Public Exam Library 1..5 star ratings)
    create_indexes_resilient(
        db,
        "exam_ratings",
        vec![
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "exam_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder().keys(doc! { "exam_id": 1 }).build(),
        ],
    )
    .await;

    // membership_requests (Phase 3 Two-Way Consent State Machine for classrooms/rooms)
    create_indexes_resilient(
        db,
        "membership_requests",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "target_id": 1, "user_id": 1, "status": 1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "status": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "expires_at_ms": 1 })
                .build(),
        ],
    )
    .await;

    // room_audit_logs (Phase 3 Creator/Moderator RBAC audit trail)
    create_indexes_resilient(
        db,
        "room_audit_logs",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "channel_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // chat_reports status queue index
    create_indexes_resilient(
        db,
        "chat_reports",
        vec![
            IndexModel::builder()
                .keys(doc! { "status": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // system_broadcasts
    create_indexes_resilient(
        db,
        "system_broadcasts",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "is_active": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // private_groups, group_exam_drafts, group_messages, group_mini_quizzes (Pillar 5)
    create_indexes_resilient(
        db,
        "private_groups",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "invite_code": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "member_ids": 1, "is_disbanded": 1, "created_at_ms": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "kind": 1, "is_disbanded": 1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "group_exam_drafts",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "group_id": 1, "status": 1, "updated_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "group_messages",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "group_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    create_indexes_resilient(
        db,
        "group_mini_quizzes",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "group_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // mlc_ledger (Unified financial-grade transaction ledger with unique idempotency_key)
    create_indexes_resilient(
        db,
        "mlc_ledger",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "idempotency_key": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "user_id": 1, "created_at_ms": -1, "id": -1 })
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "created_at_ms": -1 })
                .build(),
        ],
    )
    .await;

    // bounty_claims (Unique guard preventing double-claim of Top 1 Milestone or Jackpot)
    create_indexes_resilient(
        db,
        "bounty_claims",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "user_id": 1, "claim_type": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        ],
    )
    .await;

    // exam_reward_records (Per-user per-exam personal best unlocked MLC tracker)
    create_indexes_resilient(
        db,
        "exam_reward_records",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "exam_id": 1, "user_id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
        ],
    )
    .await;

    // exam_shop_items (DB-backed Exam Room Themes & Effects catalog)
    create_indexes_resilient(
        db,
        "exam_shop_items",
        vec![
            IndexModel::builder()
                .keys(doc! { "id": 1 })
                .options(IndexOptions::builder().unique(true).build())
                .build(),
            IndexModel::builder()
                .keys(doc! { "category": 1, "sort_order": 1 })
                .build(),
        ],
    )
    .await;
}

/// Bootstraps an initial Super Admin ONLY when both `ADMIN_INIT_USERNAME` and `ADMIN_INIT_PASSWORD`
/// are explicitly provided via environment variables and no ADMIN account exists yet.
async fn bootstrap_admin_if_configured(db: &Database, config: &AppConfig) -> AppResult<()> {
    let (Some(raw_username), Some(raw_password)) = (
        config.admin_init_username.as_deref(),
        config.admin_init_password.as_deref(),
    ) else {
        tracing::info!(
            "ADMIN_INIT_USERNAME / ADMIN_INIT_PASSWORD not set; skipping bootstrap Super Admin"
        );
        return Ok(());
    };

    if raw_password.len() < 8 {
        tracing::warn!(
            "ADMIN_INIT_PASSWORD is shorter than 8 characters; skipping bootstrap Super Admin"
        );
        return Ok(());
    }

    let users = db.collection::<User>("users");
    let count = users
        .count_documents(doc! { "role": { "$in": ["ADMIN", "SUPER_ADMIN"] } })
        .await?;
    if count > 0 {
        return Ok(());
    }

    let username = normalize_username(raw_username);
    if username.len() < 3 {
        tracing::warn!("ADMIN_INIT_USERNAME is invalid (< 3 chars); skipping bootstrap");
        return Ok(());
    }
    if users.find_one(doc! { "username": &username }).await?.is_some() {
        tracing::warn!(
            username = %username,
            "Username already exists with non-ADMIN role; skipping bootstrap Super Admin"
        );
        return Ok(());
    }

    let email = config
        .admin_init_email
        .as_deref()
        .map(normalize_email)
        .unwrap_or_default();
    let now = now_iso();
    let password_hash = hash_password(raw_password)?;
    let admin = User {
        id: Uuid::new_v4().to_string(),
        username: username.clone(),
        email,
        full_name: "Quản trị viên Hệ thống".to_string(),
        role: Role::SuperAdmin,
        password_hash,
        is_active: true,
        email_verified: true,
        education_level: "TU_HOC".to_string(),
        grade_level: String::new(),
        school_name: Some("Đội ngũ DNT".to_string()),
        muted_until_ms: None,
        dashboard_layout: Vec::new(),
        default_graphics_tier: None,
        token_version: 0,
        created_at: now.clone(),
        updated_at: now,
    };
    users.insert_one(admin).await?;
    tracing::info!(username = %username, "Bootstrapped initial Super Admin account from environment");
    Ok(())
}
