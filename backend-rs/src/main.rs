mod access;
mod ai_cache;
mod ai_grading;
mod analytics;
mod auth;
mod bounty;
mod cache;
mod catalog_phase2_data;
mod catalog_registry;
mod config;
mod db;
mod docx_parser;
mod economy_tx;
mod email;
mod error;
mod extract;
mod gemini;
mod http_cache;
mod labs;
mod leaderboard;
mod matching;
mod matrix;
mod media;
mod models;
mod models_v2;
mod models_v25;
mod models_v3;
mod pagination;
mod rate_limit;
mod realtime;
mod routes;
mod scoring;
mod seed;
mod seed_labs;
mod singleflight;
mod state;
mod worker;

use crate::cache::AppCache;
use crate::config::AppConfig;
use crate::db::DbManager;
use crate::email::EmailService;
use crate::error::AppError;
use crate::gemini::GeminiPool;
use crate::rate_limit::{rate_limit_middleware, OtpRateLimiter, RateLimiter};
use crate::realtime::{ChatPersistHandle, RealtimeHub};
use crate::singleflight::Singleflight;
use crate::state::{AppState, ProctorHub};
use crate::worker::BgWorkerHandle;
use axum::extract::DefaultBodyLimit;
use axum::http::{header, HeaderValue, Method};
use axum::middleware;
use axum::routing::{any, delete, get, patch, post, put};
use axum::Router;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Instant;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,metalearn_backend=info,tower_http=info"));
    tracing_subscriber::fmt().with_env_filter(filter).init();

    let cfg = Arc::new(AppConfig::from_env());
    if cfg.jwt_ephemeral {
        tracing::warn!(
            "JWT_SECRET is unset or too short (<16 chars); using ephemeral CSPRNG secret for this process."
        );
    }
    if cfg.gemini_api_keys.is_empty() {
        tracing::warn!(
            "GEMINI_API_KEYS is empty; AI routes will transparently fall back to deterministic curated templates until keys are added via env or Admin panel."
        );
    } else {
        tracing::info!(count = cfg.gemini_api_keys.len(), model = %cfg.gemini_model, "Loaded Gemini API key pool");
    }

    let db = DbManager::new(cfg.clone());
    let db_ok = db.connect_initial().await;
    if !db_ok {
        tracing::warn!("Starting HTTP server without active MongoDB connection (health endpoint reports db_connected: false).");
    }
    db.spawn_health_monitor();

    let gemini = Arc::new(GeminiPool::new_tiered(
        cfg.gemini_api_keys.clone(),
        cfg.gemini_model.clone(),
        cfg.gemini_fast_model.clone(),
        cfg.gemini_deep_model.clone(),
    ));
    let email = Arc::new(EmailService::new(cfg.clone()));
    if !cfg.has_email_transport() {
        tracing::warn!(
            "Neither RESEND_API_KEY nor SMTP_HOST/SMTP_USER/SMTP_PASS is configured; Email OTP routes will return 503 until configured."
        );
    }
    let cache = Arc::new(AppCache::new());
    let proctor_hub = Arc::new(ProctorHub::new());
    let realtime = Arc::new(RealtimeHub::new());
    let (chat_persist, chat_persist_join) = ChatPersistHandle::spawn(db.clone(), realtime.clone());
    let otp_limiter = Arc::new(OtpRateLimiter::new());
    let singleflight_text = Arc::new(Singleflight::<String>::new());
    let singleflight_lab = Arc::new(Singleflight::<(String, String)>::new());
    let (worker, worker_join) = BgWorkerHandle::spawn(db.clone(), cache.clone(), gemini.clone());

    let state = AppState {
        config: cfg.clone(),
        db,
        gemini,
        email,
        cache,
        proctor_hub,
        realtime,
        chat_persist,
        otp_limiter,
        singleflight_text,
        singleflight_lab,
        worker,
        started_at: Instant::now(),
    };
    bounty::spawn_bounty_settlement_sweeper(state.clone());

    let cors = build_cors(&cfg.cors_origin);
    let limiter = RateLimiter::new();

    let api_router = Router::new()
        // Health (Render / load-balancer / monitoring — /healthz is O(1) < 5ms)
        .route("/healthz", get(routes::health::healthz_fast))
        .route("/api/health", get(routes::health::health_check))
        // Auth (Real Email OTP + Profile)
        .route("/api/auth/request-otp", post(routes::auth::request_otp))
        .route("/api/auth/register", post(routes::auth::register))
        .route("/api/auth/reset-password", post(routes::auth::reset_password))
        .route("/api/auth/login", post(routes::auth::login))
        .route("/api/auth/me", get(routes::auth::me))
        .route("/api/auth/profile", patch(routes::auth::update_profile))
        .route("/api/auth/dashboard-layout", put(routes::profile_radar::update_dashboard_layout))
        .route("/api/auth/change-password", post(routes::auth::change_password))
        .route("/api/users/{id}/public-profile", get(routes::profile_radar::get_public_profile))
        // Feedback (Đội ngũ DNT)
        .route("/api/feedback", post(routes::feedback::create_feedback))
        .route("/api/admin/feedback", get(routes::feedback::list_admin_feedback))
        .route("/api/admin/feedback/{id}", patch(routes::feedback::update_admin_feedback))
        // Admin
        .route("/api/admin/stats", get(routes::admin::get_stats))
        .route("/api/admin/users", get(routes::admin::list_users).post(routes::admin::create_user))
        .route("/api/admin/users/bulk", post(routes::admin::bulk_create_users))
        .route(
            "/api/admin/users/{id}",
            patch(routes::admin::update_user).delete(routes::admin::delete_user),
        )
        .route("/api/admin/users/{id}/reset-password", post(routes::admin::reset_user_password))
        .route("/api/admin/keys", get(routes::admin::list_keys).post(routes::admin::add_key))
        .route("/api/admin/keys/{id}", delete(routes::admin::delete_key))
        .route("/api/admin/keys/{id}/test", post(routes::admin::test_key))
        .route("/api/admin/keys/{id}/reset", post(routes::admin::reset_key))
        // Admin Panel v2 (Giftcodes, User Resources, Mail Broadcast, Audit Logs)
        .route(
            "/api/admin/giftcodes",
            get(routes::admin_v2::list_giftcodes).post(routes::admin_v2::create_giftcodes),
        )
        .route(
            "/api/admin/giftcodes/batch",
            post(routes::admin_v2::create_giftcodes),
        )
        .route(
            "/api/admin/giftcodes/{id}",
            patch(routes::admin_v2::update_giftcode).delete(routes::admin_v2::delete_giftcode),
        )
        .route(
            "/api/admin/giftcodes/{id}/redemptions",
            get(routes::admin_v2::list_giftcode_redemptions),
        )
        .route(
            "/api/admin/users/{id}/resources",
            post(routes::admin_v2::adjust_user_resources),
        )
        .route("/api/admin/mail/send", post(routes::admin_v2::send_admin_mail))
        .route("/api/admin/mail/sent", get(routes::admin_v2::list_sent_mails))
        .route("/api/admin/audit-logs", get(routes::admin_v2::list_audit_logs))
        // Admin Center v3 Ultra (Moderation, Reports Queue, Security/Snapshots, Economy Health & Rebase, Broadcasts & Maintenance)
        .route("/api/system/status", get(routes::admin_v3::get_public_system_status))
        .route(
            "/api/admin/moderation/messages/{id}/delete",
            post(routes::admin_v3::mod_delete_message),
        )
        .route(
            "/api/admin/moderation/messages/bulk-delete",
            post(routes::admin_v3::mod_bulk_delete_messages),
        )
        .route("/api/admin/moderation/mute", post(routes::admin_v3::mod_mute_user))
        .route(
            "/api/admin/moderation/rooms/{id}/action",
            post(routes::admin_v3::mod_room_action),
        )
        .route(
            "/api/admin/moderation/reports",
            get(routes::admin_v3::list_moderation_reports),
        )
        .route(
            "/api/admin/moderation/reports/{id}/resolve",
            post(routes::admin_v3::resolve_moderation_report),
        )
        .route(
            "/api/admin/moderation/filter-config",
            get(routes::admin_v3::get_moderation_filter_config)
                .put(routes::admin_v3::update_moderation_filter_config),
        )
        .route(
            "/api/admin/users/{id}/revoke-sessions",
            post(routes::admin_v3::revoke_user_sessions),
        )
        .route(
            "/api/admin/users/{id}/wallet-ledger",
            get(routes::admin_v3::get_user_wallet_and_ledger),
        )
        .route(
            "/api/admin/users/{id}/snapshots",
            get(routes::admin_v3::list_user_snapshots),
        )
        .route(
            "/api/admin/users/{id}/snapshots/{snap_id}/restore",
            post(routes::admin_v3::restore_user_snapshot),
        )
        .route(
            "/api/admin/economy/health",
            get(routes::admin_v3::get_economy_health),
        )
        .route(
            "/api/admin/economy/rebase",
            post(routes::admin_v3::rebase_economy),
        )
        .route(
            "/api/admin/broadcasts",
            get(routes::admin_v3::list_admin_broadcasts)
                .post(routes::admin_v3::create_broadcast),
        )
        .route(
            "/api/admin/broadcasts/{id}",
            delete(routes::admin_v3::delete_broadcast),
        )
        .route(
            "/api/admin/maintenance",
            put(routes::admin_v3::set_maintenance_mode),
        )
        .route("/api/admin/content", get(routes::admin_v3::list_admin_content))
        .route(
            "/api/admin/content/{kind}/{id}",
            patch(routes::admin_v3::patch_admin_content),
        )
        // Private Groups (Pillar 5: Teacher Exam Studio Vault & Student Study Groups)
        .route(
            "/api/groups",
            get(routes::groups::list_my_groups).post(routes::groups::create_group),
        )
        .route("/api/groups/join", post(routes::groups::join_group_by_code))
        .route("/api/groups/{id}", get(routes::groups::get_group_detail))
        .route(
            "/api/groups/{id}/settings",
            patch(routes::groups::update_group_settings),
        )
        .route(
            "/api/groups/{id}/members/{user_id}",
            post(routes::groups::manage_group_member),
        )
        .route(
            "/api/groups/{id}/drafts",
            get(routes::groups::list_group_exam_drafts)
                .post(routes::groups::create_group_exam_draft),
        )
        .route(
            "/api/groups/{id}/drafts/{draft_id}",
            patch(routes::groups::update_group_exam_draft),
        )
        .route(
            "/api/groups/{id}/drafts/{draft_id}/comments",
            post(routes::groups::add_group_draft_comment),
        )
        .route(
            "/api/groups/{id}/drafts/{draft_id}/status",
            post(routes::groups::transition_group_draft_status),
        )
        .route(
            "/api/groups/{id}/messages",
            get(routes::groups::list_group_messages)
                .post(routes::groups::post_group_message),
        )
        .route(
            "/api/groups/{id}/messages/{msg_id}/pin",
            post(routes::groups::pin_group_message),
        )
        .route(
            "/api/groups/{id}/pomodoro",
            post(routes::groups::group_pomodoro_action),
        )
        .route(
            "/api/groups/{id}/mini-quizzes",
            get(routes::groups::list_group_mini_quizzes)
                .post(routes::groups::create_group_mini_quiz),
        )
        .route(
            "/api/groups/{id}/mini-quizzes/{quiz_id}/submit",
            post(routes::groups::submit_group_mini_quiz),
        )
        .route(
            "/api/groups/{id}/leaderboard",
            get(routes::groups::get_group_leaderboard),
        )
        .route(
            "/api/groups/{id}/contribute",
            post(routes::groups::contribute_group_space),
        )
        // Teacher scoped console (admin-like tools strictly for own classes/exams/students)
        .route("/api/teacher/stats", get(routes::teacher::get_teacher_stats))
        .route("/api/teacher/students", get(routes::teacher::list_my_students))
        .route(
            "/api/teacher/students/{student_id}",
            patch(routes::teacher::update_my_student),
        )
        .route(
            "/api/teacher/students/{student_id}/reset-password",
            post(routes::teacher::reset_my_student_password),
        )
        .route(
            "/api/teacher/classes/{class_id}/students",
            post(routes::teacher::create_class_student),
        )
        .route(
            "/api/teacher/classes/{class_id}/students/bulk",
            post(routes::teacher::bulk_create_class_students),
        )
        // Teacher: classes & question bank (static routes BEFORE {id} params!)
        .route("/api/classes", get(routes::teacher::list_classes).post(routes::teacher::create_class))
        .route("/api/classes/join", post(routes::teacher::join_class))
        .route("/api/classes/check-code", get(routes::classroom::check_class_code))
        .route("/api/classes/search-students", get(routes::classroom::search_students))
        .route(
            "/api/classes/{id}",
            get(routes::teacher::get_class)
                .patch(routes::teacher::update_class)
                .delete(routes::teacher::delete_class),
        )
        .route(
            "/api/classes/{id}/add-student",
            post(routes::classroom::add_student_by_identifier),
        )
        .route(
            "/api/classes/{id}/students",
            post(routes::classroom::add_student_by_identifier),
        )
        .route(
            "/api/classes/{id}/disband",
            post(routes::community::disband_class),
        )
        // Phase 3 Public Community Hub & Two-Way Consent State Machine
        .route("/api/public/classes", get(routes::community::list_public_classes))
        .route("/api/public/study-rooms", get(routes::chat::list_public_study_rooms))
        .route("/api/community/invites", post(routes::community::create_invite))
        .route(
            "/api/community/join-requests",
            post(routes::community::create_join_request),
        )
        .route("/api/community/requests", get(routes::community::list_requests))
        .route(
            "/api/community/requests/{id}/respond",
            post(routes::community::respond_request),
        )
        .route(
            "/api/classes/{id}/students/import-file",
            post(routes::classroom::import_students_file),
        )
        .route(
            "/api/classes/{id}/students/{student_id}",
            delete(routes::teacher::remove_student),
        )
        .route(
            "/api/classes/{id}/students/{student_id}/reset-password",
            post(routes::teacher::reset_student_password),
        )
        .route(
            "/api/classes/{id}/students/{student_id}/unban",
            post(routes::classroom::unban_student),
        )
        .route(
            "/api/question-bank",
            get(routes::teacher::list_question_bank).post(routes::teacher::create_question_bank_item),
        )
        .route(
            "/api/question-bank/{id}",
            patch(routes::teacher::update_question_bank_item)
                .delete(routes::teacher::delete_question_bank_item),
        )
        // Exams (static routes BEFORE {id} params!)
        .route("/api/exams", get(routes::exams::list_exams).post(routes::exams::create_exam))
        .route("/api/exams/mine", get(routes::exam_studio::list_my_exams_studio))
        .route("/api/exams/assigned", get(routes::exam_studio::list_assigned_exams))
        .route("/api/exams/check-code", get(routes::exams::check_exam_code))
        .route("/api/exams/templates/{format}", get(routes::exams::download_exam_template))
        .route("/api/exams/parse-file", post(routes::exams::parse_exam_file))
        .route("/api/exams/parse-file-v2", post(routes::v2::parse_exam_file_v2))
        .route(
            "/api/exams/parse-file-v2/stream",
            post(routes::ai_stream::parse_exam_file_v2_stream),
        )
        .route("/api/exams/generate-ai", post(routes::exams::generate_exam_ai))
        .route("/api/exams/ai-enrich", post(routes::v2::ai_enrich_exam))
        .route(
            "/api/exams/ai-enrich/stream",
            post(routes::ai_stream::ai_enrich_exam_stream),
        )
        .route(
            "/api/exams/media/upload",
            post(routes::v2::upload_exam_media),
        )
        .route(
            "/api/exams/{id}",
            get(routes::exams::get_exam)
                .patch(routes::exams::update_exam)
                .put(routes::exams::update_exam)
                .delete(routes::exams::delete_exam),
        )
        .route("/api/exams/{id}/duplicate", post(routes::exams::duplicate_exam))
        .route("/api/exams/{id}/visibility", patch(routes::exam_studio::update_exam_visibility))
        .route("/api/exams/{id}/restore", post(routes::exam_studio::restore_exam))
        .route("/api/exams/{id}/bookmark", post(routes::exam_studio::toggle_exam_bookmark))
        .route("/api/exams/{id}/rate", post(routes::exam_studio::rate_exam))
        .route("/api/exams/{id}/redraw-fixed-subexam", post(routes::exams::redraw_fixed_sub_exam))
        .route("/api/exams/{id}/leaderboard", get(routes::exams::get_leaderboard))
        .route("/api/exams/{id}/analytics", get(routes::exams::get_analytics))
        .route("/api/exams/{id}/export-csv", get(routes::exams::export_csv))
        .route("/api/exams/{id}/export-print", get(routes::exams::export_exam_print))
        .route("/api/exams/{id}/export-variants", get(routes::exams::export_exam_variants))
        .route("/api/exams/{id}/proctor-logs", get(routes::exams::get_exam_proctor_logs))
        .route(
            "/api/exams/{id}/create-remedial-exam",
            post(routes::exams::create_remedial_exam_from_analytics),
        )
        .route(
            "/api/exams/{id}/bounty/fund",
            post(bounty::fund_exam_bounty_endpoint),
        )
        .route(
            "/api/exams/{id}/bounty/settle",
            post(bounty::settle_exam_bounty_endpoint),
        )
        .route("/api/ws/proctor/{exam_id}", get(routes::exams::proctor_ws_handler))
        .route("/api/public/featured-exams", get(routes::exams::featured_exams))
        .route("/api/public/exams", get(routes::exam_studio::list_public_exams))
        .route("/api/public/exams/{share_code}/preview", get(routes::exam_studio::get_public_exam_preview))
        .route("/api/public/exams/{share_code}", get(routes::exams::get_public_exam))
        .route("/api/public/exams/{share_code}/start", post(routes::exams::start_public_exam))
        .route("/api/public/exams/{share_code}/submit", post(routes::exams::submit_public_exam))
        .route("/api/public/exams/{share_code}/verify-password", post(routes::v2::verify_exam_password_endpoint))
        .route("/api/public/exams/{share_code}/leaderboard", get(routes::v2::get_public_leaderboard))
        // Exam Engine v2 routes
        .route("/api/exams/{id}/take", get(routes::v2::get_exam_take))
        .route("/api/exams/{id}/start", post(routes::v2::start_exam_by_id))
        .route("/api/exams/{id}/sub-exams", get(routes::v2::list_sub_exams))
        .route("/api/attempts/{attempt_id}/autosave", post(routes::v2::autosave_attempt))
        .route("/api/attempts/{attempt_id}/resume", get(routes::v2::resume_attempt))
        .route("/api/attempts/{attempt_id}/cheat-log", post(routes::v2::log_cheat_event))
        .route("/api/attempts/{attempt_id}/check-question", post(routes::v2::check_practice_question))
        .route("/api/submissions/{id}/review", get(routes::v2::get_submission_review))
        .route(
            "/api/submissions/{id}/sync-mistakes",
            post(routes::exam_studio::sync_submission_mistakes),
        )
        .route(
            "/api/submissions/{id}/create-remedial-exam",
            post(routes::v2::create_remedial_exam_from_submission),
        )
        .route(
            "/api/submissions/{id}/questions/{qid}/override",
            post(routes::v2::override_essay_grade),
        )
        .route("/api/media/upload", post(routes::v2::upload_media))
        .route("/api/media/{id}", get(routes::v2::get_media))
        // Structured Question Banks & Public Community Discovery (static BEFORE {id}!)
        .route("/api/banks", get(routes::v2::list_banks).post(routes::v2::create_bank))
        .route("/api/banks/check-slug", get(routes::v2::check_bank_slug))
        .route(
            "/api/banks/{id}",
            get(routes::v2::get_bank)
                .patch(routes::v2::update_bank)
                .delete(routes::v2::delete_bank),
        )
        .route("/api/banks/{id}/questions", get(routes::v2::list_bank_questions))
        .route("/api/banks/{id}/import-questions", post(routes::v2::import_questions_to_bank))
        .route("/api/public/banks", get(routes::v2::list_public_banks))
        .route("/api/public/banks/{slug}", get(routes::v2::get_public_bank_by_slug))
        .route("/api/public/banks/{slug}/clone", post(routes::v2::clone_public_bank_by_slug))
        // Exam Matrices, Public Community Discovery & Sub-Exams
        .route("/api/matrices", get(routes::v2::list_matrices).post(routes::v2::create_matrix))
        .route(
            "/api/matrices/{id}",
            get(routes::v2::get_matrix_by_id)
                .patch(routes::v2::update_matrix)
                .delete(routes::v2::delete_matrix),
        )
        .route("/api/matrices/{id}/generate-sub-exams", post(routes::v2::generate_sub_exams_endpoint))
        .route("/api/public/matrices", get(routes::v2::list_public_matrices))
        .route("/api/public/matrices/{slug}", get(routes::v2::get_public_matrix_by_slug))
        .route("/api/public/matrices/{slug}/clone", post(routes::v2::clone_public_matrix_by_slug))
        .route(
            "/api/public/matrices/{slug}/create-exam",
            post(routes::v2::create_exam_from_public_matrix),
        )
        // Mistake Notebook v2 & Public Mistake Decks (static BEFORE {id}!)
        .route(
            "/api/mistakes",
            get(routes::v2::list_mistakes).post(routes::v2::create_manual_mistake),
        )
        .route(
            "/api/mistakes/spaced-session",
            get(routes::exam_studio::get_mistakes_spaced_session),
        )
        .route("/api/mistakes/create-review-exam", post(routes::v2::create_mistake_review_exam))
        .route("/api/mistakes/share-deck", post(routes::v2::share_mistake_deck))
        .route("/api/mistakes/{id}/toggle-mastered", post(routes::v2::toggle_mistake_mastered))
        .route("/api/mistakes/{id}/review", post(routes::v2::review_mistake_sm2))
        .route("/api/public/mistake-decks", get(routes::v2::list_public_mistake_decks))
        .route(
            "/api/public/mistake-decks/{slug}",
            get(routes::v2::get_public_mistake_deck_by_slug),
        )
        .route(
            "/api/public/mistakes/{slug}",
            get(routes::v2::get_public_mistake_deck_by_slug),
        )
        // Submissions & On-Demand AI Explanation (Normal + SSE Stream)
        .route("/api/submissions/mine", get(routes::exams::my_submissions))
        .route("/api/submissions/me", get(routes::exams::my_submissions))
        .route("/api/ai/explain-question", post(routes::exams::explain_question))
        .route(
            "/api/ai/explain-question/stream",
            post(routes::exams::explain_question_stream),
        )
        .route(
            "/api/ai/hint/stream",
            post(routes::ai_stream::socratic_hint_stream),
        )
        .route(
            "/api/ai/ocr-fix/stream",
            post(routes::ai_stream::ocr_fix_stream),
        )
        // Shared Virtual Lab Library (Upgrade Module 2)
        .route(
            "/api/library",
            get(routes::library::list_library).post(routes::library::create_library_item),
        )
        .route(
            "/api/library/manifest",
            get(routes::library::list_library_manifest),
        )
        .route(
            "/api/library/match",
            get(routes::library::match_library),
        )
        .route(
            "/api/library/progress",
            post(routes::profile_radar::save_lab_progress),
        )
        .route(
            "/api/library/progress/mine",
            get(routes::profile_radar::get_my_lab_progress),
        )
        .route(
            "/api/library/{id}",
            get(routes::library::get_library_item)
                .patch(routes::library::update_library_item)
                .delete(routes::library::delete_library_item),
        )
        .route(
            "/api/library/{id}/verify",
            post(routes::library::verify_library_item),
        )
        .route(
            "/api/library/{id}/hide",
            post(routes::library::hide_library_item),
        )
        .route(
            "/api/library/{id}/upvote",
            post(routes::library::upvote_library_item),
        )
        .route(
            "/api/library/{id}/flag",
            post(routes::library::flag_library_item),
        )
        // Learning paths
        .route(
            "/api/learning/extract-document",
            post(routes::learning::extract_learning_document),
        )
        .route(
            "/api/learning/onboarding-diagnostic",
            post(routes::learning::onboarding_diagnostic),
        )
        .route(
            "/api/learning/onboarding-diagnostic/stream",
            post(routes::speed_focus::onboarding_diagnostic_stream),
        )
        .route(
            "/api/learning/warmup",
            post(routes::speed_focus::warmup_learning),
        )
        .route(
            "/api/learning/diagnostic/{path_id}/explain-batch",
            post(routes::speed_focus::explain_diagnostic_batch),
        )
        .route(
            "/api/learning/paths/{path_id}/prefetch-module/{idx}",
            post(routes::speed_focus::prefetch_module),
        )
        // Deep Focus Pomodoro Sessions & Real Analytics Overview + SM-2
        .route(
            "/api/focus/sessions",
            post(routes::speed_focus::save_focus_session),
        )
        .route(
            "/api/focus/sessions/mine",
            get(routes::speed_focus::list_my_focus_sessions),
        )
        .route(
            "/api/analytics/overview",
            get(routes::speed_focus::get_analytics_overview),
        )
        .route(
            "/api/analytics/knowledge-radar",
            get(routes::profile_radar::get_knowledge_radar),
        )
        .route(
            "/api/analytics/sm2/{id}/review",
            post(routes::speed_focus::review_sm2_item),
        )
        // Classroom LMS v2.5
        .route(
            "/api/classes/{id}/settings",
            patch(routes::classroom::update_class_settings),
        )
        .route(
            "/api/classes/{id}/regenerate-code",
            post(routes::classroom::regenerate_join_code),
        )
        .route(
            "/api/classes/{id}/members",
            get(routes::classroom::get_class_members),
        )
        .route(
            "/api/classes/{id}/pending/{student_id}/approve",
            post(routes::classroom::approve_pending_student),
        )
        .route(
            "/api/classes/{id}/pending/{student_id}/reject",
            post(routes::classroom::reject_pending_student),
        )
        .route(
            "/api/classes/{id}/students/{student_id}/ban",
            post(routes::classroom::ban_student),
        )
        .route(
            "/api/classes/{id}/posts",
            get(routes::classroom::list_class_posts).post(routes::classroom::create_class_post),
        )
        .route(
            "/api/classes/{id}/posts/{post_id}",
            delete(routes::classroom::delete_class_post),
        )
        .route(
            "/api/classes/{id}/posts/{post_id}/pin",
            post(routes::classroom::toggle_pin_post),
        )
        .route(
            "/api/classes/{id}/posts/{post_id}/ack",
            post(routes::classroom::ack_class_post),
        )
        .route(
            "/api/classes/{id}/posts/{post_id}/ack-status",
            get(routes::classroom::get_post_ack_status),
        )
        .route(
            "/api/classes/{id}/posts/{post_id}/comments",
            post(routes::classroom::add_post_comment),
        )
        .route(
            "/api/classes/{id}/assignments",
            get(routes::classroom::list_assignments).post(routes::classroom::create_assignment),
        )
        .route(
            "/api/classes/{id}/assignments/{assignment_id}",
            delete(routes::classroom::delete_assignment),
        )
        .route(
            "/api/classes/{id}/assignments/{assignment_id}/submit",
            post(routes::classroom::submit_assignment),
        )
        .route(
            "/api/classes/{id}/assignments/{assignment_id}/submissions",
            get(routes::classroom::list_assignment_submissions),
        )
        .route(
            "/api/classes/{id}/assignments/{assignment_id}/submissions/{sub_id}/grade",
            post(routes::classroom::grade_assignment_submission),
        )
        .route(
            "/api/classes/{id}/assignments/{assignment_id}/remind",
            post(routes::classroom::remind_unsubmitted),
        )
        .route(
            "/api/classes/{id}/gradebook",
            get(routes::classroom::get_class_gradebook),
        )
        // Notifications Center
        .route(
            "/api/notifications",
            get(routes::classroom::list_notifications),
        )
        .route(
            "/api/notifications/{id}/read",
            post(routes::classroom::mark_notification_read),
        )
        .route(
            "/api/notifications/read-all",
            post(routes::classroom::mark_all_notifications_read),
        )
        // Interactive Lesson Studio v2.0
        .route(
            "/api/lessons",
            get(routes::classroom::list_lessons).post(routes::classroom::create_lesson),
        )
        .route(
            "/api/lessons/{id}",
            get(routes::classroom::get_lesson)
                .patch(routes::classroom::update_lesson)
                .delete(routes::classroom::delete_lesson),
        )
        .route(
            "/api/lessons/{id}/assign",
            post(routes::classroom::assign_lesson_to_classes),
        )
        .route(
            "/api/lessons/{id}/publish-library",
            post(routes::classroom::publish_lesson_to_library),
        )
        // Bank & Exam Clone / Fork
        .route(
            "/api/banks/{id}/clone",
            post(routes::classroom::clone_bank),
        )
        .route(
            "/api/exams/{id}/clone-public",
            post(routes::classroom::clone_public_exam),
        )
        // Knowledge Flywheel, JSON Mindmap, Socratic Hint & Photo-to-Study
        .route(
            "/api/learning/socratic-hint",
            post(routes::learning::socratic_hint),
        )
        .route(
            "/api/learning/photo-to-study",
            post(routes::learning::photo_to_study),
        )
        .route(
            "/api/learning/diagnostic/{path_id}/submit",
            post(routes::learning::submit_diagnostic),
        )
        .route(
            "/api/learning/paths",
            get(routes::learning::list_paths),
        )
        .route(
            "/api/learning/paths/{path_id}",
            get(routes::learning::get_path).delete(routes::learning::delete_path),
        )
        .route(
            "/api/learning/paths/{path_id}/generate-modules/stream",
            post(routes::learning::generate_modules_stream),
        )
        .route(
            "/api/learning/paths/{path_id}/modules/{module_id}/mindmap",
            post(routes::learning::generate_module_mindmap),
        )
        .route(
            "/api/learning/paths/{path_id}/modules/{module_id}/generate-lab",
            post(routes::learning::generate_virtual_lab),
        )
        .route(
            "/api/learning/paths/{path_id}/modules/{module_id}/regenerate-lesson",
            post(routes::learning::regenerate_lesson_module),
        )
        .route(
            "/api/learning/paths/{path_id}/modules/{module_id}/complete",
            post(routes::learning::complete_module),
        )
        // MetaLearn Coin Economy & Outbox Sync v3.0 Ultra
        .route("/api/economy/catalog", get(routes::economy::get_catalog))
        .route("/api/economy/info", get(routes::economy::get_economy_info))
        .route("/api/economy/rotation", get(routes::economy::get_weekly_rotation))
        .route(
            "/api/economy/upgrade-cosmetic",
            post(routes::economy::upgrade_cosmetic_tier),
        )
        .route("/api/economy/wallet", get(routes::economy::get_wallet))
        .route("/api/economy/earn", post(routes::economy::earn_coins))
        .route("/api/economy/checkin", post(routes::economy::daily_checkin))
        .route("/api/economy/purchase", post(routes::economy::purchase_item))
        .route("/api/economy/equip", put(routes::economy::equip_loadout))
        .route(
            "/api/economy/presets",
            get(routes::economy::list_presets).post(routes::economy::create_preset),
        )
        .route(
            "/api/economy/presets/{id}",
            put(routes::economy::update_preset).delete(routes::economy::delete_preset),
        )
        .route(
            "/api/economy/presets/{id}/equip",
            post(routes::economy::equip_preset_by_id),
        )
        .route("/api/economy/ledger", get(routes::economy::list_ledger))
        .route("/api/economy/mlc-ledger", get(bounty::list_mlc_ledger))
        .route("/api/economy/exam-shop", get(bounty::get_exam_shop))
        .route(
            "/api/economy/exam-shop/purchase",
            post(bounty::purchase_exam_shop_item),
        )
        .route(
            "/api/economy/exam-shop/equip",
            put(bounty::equip_exam_shop_item),
        )
        .route("/api/economy/sync-outbox", post(routes::economy::sync_outbox))
        .route("/api/economy/mystery-box", post(routes::economy_v3::open_mystery_box))
        .route("/api/economy/mystery-box/open", post(routes::economy_v3::open_mystery_box))
        .route("/api/economy/utility", post(routes::economy_v3::buy_utility))
        .route("/api/economy/utilities/buy", post(routes::economy_v3::buy_utility))
        .route("/api/economy/gift-mlc", post(routes::economy_v3::gift_mlc))
        .route("/api/economy/gift", post(routes::economy_v3::gift_mlc))
        .route("/api/economy/pet", put(routes::economy_v3::update_pet))
        .route("/api/economy/pet/feed", post(routes::economy_v3::feed_pet))
        .route("/api/economy/audio-prefs", put(routes::economy_v3::save_audio_prefs))
        // User Inbox Center & Giftcode Redemption
        .route("/api/inbox", get(routes::inbox::list_inbox))
        .route("/api/inbox/claim-all", post(routes::inbox::claim_all_mails))
        .route("/api/inbox/{id}", delete(routes::inbox::delete_mail))
        .route("/api/inbox/{id}/read", post(routes::inbox::mark_mail_read))
        .route("/api/inbox/{id}/claim", post(routes::inbox::claim_mail))
        .route("/api/giftcodes/redeem", post(routes::inbox::redeem_giftcode))
        // Daily/Weekly Quest Engine & Unified Motivation Loop
        .route("/api/search/global", get(routes::search::global_search))
        .route("/api/quests", get(routes::quests::get_quests))
        .route(
            "/api/quests/motivation-summary",
            get(routes::quests::get_motivation_summary),
        )
        .route("/api/quests/track", post(routes::quests::track_quest))
        .route("/api/quests/claim-all", post(routes::quests::claim_all_quests))
        .route("/api/quests/{id}/claim", post(routes::quests::claim_quest))
        .route(
            "/api/quests/milestone/{pct}/claim",
            post(routes::quests::claim_daily_milestone),
        )
        .route(
            "/api/quests/milestones/{pct}/claim",
            post(routes::quests::claim_daily_milestone),
        )
        // Unified Realtime WebSocket & Chat Engine
        .route("/api/ws/realtime", get(routes::chat::realtime_ws_handler))
        .route("/ws/chat", get(routes::chat::realtime_ws_handler))
        .route("/api/chat/channels", get(routes::chat::list_channels))
        .route("/api/chat/rooms", post(routes::chat::create_room))
        .route(
            "/api/chat/channels/{id}/messages",
            get(routes::chat::list_messages).post(routes::chat::post_message),
        )
        .route(
            "/api/chat/channels/{id}/settings",
            patch(routes::chat::update_room_settings),
        )
        .route(
            "/api/chat/channels/{id}/members",
            get(routes::chat::list_room_members),
        )
        .route(
            "/api/chat/channels/{id}/members/role",
            post(routes::chat::update_room_member_role),
        )
        .route(
            "/api/chat/channels/{id}/members/restrict",
            post(routes::chat::restrict_room_member),
        )
        .route(
            "/api/chat/channels/{id}/members/kick",
            post(routes::chat::kick_room_member),
        )
        .route(
            "/api/chat/channels/{id}/members/ban",
            post(routes::chat::ban_room_member),
        )
        .route(
            "/api/chat/channels/{id}/disband",
            post(routes::chat::disband_room),
        )
        .route(
            "/api/chat/channels/{id}/audit-logs",
            get(routes::chat::list_room_audit_logs),
        )
        .route("/api/chat/messages/{id}", delete(routes::chat::delete_message))
        .route("/api/chat/messages/{id}/react", post(routes::chat::react_message))
        .route("/api/chat/dm/{user_id}", post(routes::chat::open_dm_channel))
        .route("/api/chat/users/search", get(routes::chat::search_chat_users))
        .route("/api/chat/report", post(routes::chat::report_message))
        .route("/api/chat/mute", post(routes::chat::mute_chat_user))
        // SSRF-Safe Custom Audio URI Resolver & Range Proxy
        .route("/api/audio/resolve", post(routes::audio::resolve_audio_uri))
        .route("/api/audio/proxy", get(routes::audio::proxy_audio_stream))
        // Return JSON 404 for unknown /api/* routes instead of SPA index.html
        .route("/api/{*rest}", any(api_not_found))
        .layer(middleware::from_fn_with_state(limiter, rate_limit_middleware));

    let static_dir = cfg.static_dir.clone();
    let index_html = static_dir.join("index.html");
    tracing::info!(static_dir = %static_dir.display(), "Serving SPA static assets");

    let spa = ServeDir::new(&static_dir).fallback(ServeFile::new(index_html));

    let app = api_router
        .fallback_service(spa)
        .layer(DefaultBodyLimit::max(25 * 1024 * 1024))
        .layer(CompressionLayer::new().br(true).gzip(true))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state.clone());

    let addr = SocketAddr::from(([0, 0, 0, 0], cfg.port));
    tracing::info!(%addr, "MetaLearn AI backend listening");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    .expect("HTTP server exited with error");

    // Drop state (and background/chat persist senders) so workers drain cleanly before exit.
    drop(state);
    let _ = tokio::time::timeout(std::time::Duration::from_secs(5), worker_join).await;
    let _ = tokio::time::timeout(std::time::Duration::from_secs(5), chat_persist_join).await;
    tracing::info!("MetaLearn AI backend shutdown complete");
}

async fn api_not_found() -> AppError {
    AppError::not_found("Không tìm thấy endpoint API yêu cầu.")
}

fn build_cors(origin_cfg: &str) -> CorsLayer {
    let base = CorsLayer::new()
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::ACCEPT,
            header::IF_NONE_MATCH,
            header::HeaderName::from_static("x-exam-room-token"),
            header::HeaderName::from_static("x-exam-guest-token"),
        ])
        .expose_headers([
            header::ETAG,
            header::CACHE_CONTROL,
            header::HeaderName::from_static("x-cache"),
            header::HeaderName::from_static("x-total-count"),
            header::HeaderName::from_static("x-next-cursor"),
        ]);

    if origin_cfg.trim() == "*" {
        base.allow_origin(Any)
    } else {
        let origins: Vec<HeaderValue> = origin_cfg
            .split(',')
            .filter_map(|s| HeaderValue::from_str(s.trim()).ok())
            .collect();
        if origins.is_empty() {
            base.allow_origin(Any)
        } else {
            base.allow_origin(origins).allow_credentials(true)
        }
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("Shutdown signal received; draining connections");
}
