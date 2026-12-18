use crate::cache::AppCache;
use crate::config::AppConfig;
use crate::db::DbManager;
use crate::gemini::GeminiPool;
use crate::singleflight::Singleflight;
use crate::worker::BgWorkerHandle;
use std::sync::Arc;
use std::time::Instant;

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub db: DbManager,
    pub gemini: Arc<GeminiPool>,
    pub cache: Arc<AppCache>,
    pub singleflight_text: Arc<Singleflight<String>>,
    pub singleflight_lab: Arc<Singleflight<(String, String)>>,
    pub worker: BgWorkerHandle,
    pub started_at: Instant,
}

impl AppState {
    pub fn uptime_seconds(&self) -> u64 {
        self.started_at.elapsed().as_secs()
    }
}
