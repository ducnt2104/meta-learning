use crate::cache::CacheStats;
use crate::gemini::PoolSummary;
use crate::state::AppState;
use axum::extract::State;
use axum::Json;
use serde::Serialize;

#[derive(Serialize)]
pub struct HealthzFastResponse {
    pub status: &'static str,
    #[serde(rename = "uptimeSec")]
    pub uptime_sec: u64,
    pub uptime_seconds: u64,
    pub db_connected: bool,
}

#[derive(Serialize)]
pub struct HealthResponse {
    pub status: &'static str,
    pub db_connected: bool,
    #[serde(rename = "uptimeSec")]
    pub uptime_sec: u64,
    pub uptime_seconds: u64,
    pub gemini_keys_healthy: usize,
    pub gemini_keys_total: usize,
    pub cache_stats: CacheStats,
    pub gemini_pool: PoolSummary,
}

/// Ultra-lightweight O(1) liveness endpoint (`GET /healthz`, < 1ms, zero DB network calls).
pub async fn healthz_fast(State(state): State<AppState>) -> Json<HealthzFastResponse> {
    let uptime = state.uptime_seconds();
    Json(HealthzFastResponse {
        status: "ok",
        uptime_sec: uptime,
        uptime_seconds: uptime,
        db_connected: state.db.is_connected_fast(),
    })
}

/// Detailed diagnostic health endpoint (`GET /api/health`) backed by cached atomic DB health state.
pub async fn health_check(State(state): State<AppState>) -> Json<HealthResponse> {
    let db_connected = state.db.is_connected_fast();
    let gemini_pool = state.gemini.summary().await;
    let uptime = state.uptime_seconds();
    Json(HealthResponse {
        status: "ok",
        db_connected,
        uptime_sec: uptime,
        uptime_seconds: uptime,
        gemini_keys_healthy: gemini_pool.healthy,
        gemini_keys_total: gemini_pool.total,
        cache_stats: state.cache.stats(),
        gemini_pool,
    })
}
