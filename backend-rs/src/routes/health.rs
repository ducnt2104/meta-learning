use crate::cache::CacheStats;
use crate::gemini::PoolSummary;
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use serde::Serialize;

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub db_connected: bool,
    pub uptime_seconds: u64,
    pub gemini_keys_healthy: usize,
    pub gemini_keys_total: usize,
    pub cache_stats: CacheStats,
    pub gemini_pool: PoolSummary,
}

pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let (db_connected, gemini_pool) = tokio::join!(state.db.is_connected(), state.gemini.summary());
    Json(HealthResponse {
        status: "ok",
        db_connected,
        uptime_seconds: state.uptime_seconds(),
        gemini_keys_healthy: gemini_pool.healthy,
        gemini_keys_total: gemini_pool.total,
        cache_stats: state.cache.stats(),
        gemini_pool,
    })
}
