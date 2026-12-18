use crate::cache::CacheStats;
use crate::gemini::PoolSummary;
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use serde::Serialize;

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub uptime_seconds: u64,
    pub db_connected: bool,
    pub demo_login_enabled: bool,
    pub cache_stats: CacheStats,
    pub gemini_pool: PoolSummary,
}

pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let (db_connected, gemini_pool) = tokio::join!(state.db.is_connected(), state.gemini.summary());
    Json(HealthResponse {
        status: "ok",
        uptime_seconds: state.uptime_seconds(),
        db_connected,
        demo_login_enabled: state.config.enable_demo_login,
        cache_stats: state.cache.stats(),
        gemini_pool,
    })
}
