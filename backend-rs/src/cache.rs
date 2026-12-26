use crate::analytics::LeaderboardEntry;
use crate::models::{Exam, SharedLabItem, SharedLabManifestItem, Submission, User};
use crate::models_v3::MailDoc;
use crate::routes::exams::PublicExamMeta;
use moka::future::Cache;
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
pub struct CacheStats {
    pub hits: u64,
    pub misses: u64,
    pub hit_rate: f64,
}

/// Memory-bounded Moka caches sized safely for 512MB Render RAM instances.
pub struct AppCache {
    pub user_sessions: Cache<String, User>,
    pub public_exams: Cache<String, PublicExamMeta>,
    pub featured_exams: Cache<String, Vec<PublicExamMeta>>,
    pub public_exams_list: Cache<String, serde_json::Value>,
    pub public_classes_list: Cache<String, serde_json::Value>,
    pub global_search: Cache<String, serde_json::Value>,
    pub exams_by_code: Cache<String, Exam>,
    pub leaderboards: Cache<String, Vec<LeaderboardEntry>>,
    pub exam_submissions_lb: Cache<String, Arc<Vec<Submission>>>,
    pub public_banks: Cache<String, serde_json::Value>,
    pub public_matrices: Cache<String, serde_json::Value>,
    pub shared_library_manifest: Cache<String, Vec<SharedLabManifestItem>>,
    pub shared_library_list: Cache<String, Vec<SharedLabManifestItem>>,
    pub shared_library_item: Cache<String, SharedLabItem>,
    pub shared_library_all_items: Cache<String, Vec<SharedLabItem>>,
    pub ai_cache: Cache<String, (String, String)>,
    pub ai_diagnostic_cache: Cache<String, String>,
    pub shop_catalog: Cache<String, serde_json::Value>,
    pub active_global_mails: Cache<String, Vec<MailDoc>>,
    pub system_config: Cache<String, serde_json::Value>,
    pub public_profiles: Cache<String, serde_json::Value>,
    pub economy_config: Cache<String, serde_json::Value>,
    pub active_broadcasts: Cache<String, serde_json::Value>,
    pub global_leaderboard: Cache<String, serde_json::Value>,
    hits: AtomicU64,
    misses: AtomicU64,
}

impl AppCache {
    pub fn new() -> Self {
        Self {
            user_sessions: Cache::builder()
                .max_capacity(2000)
                .time_to_live(Duration::from_secs(45))
                .build(),
            public_exams: Cache::builder()
                .max_capacity(200)
                .time_to_live(Duration::from_secs(120))
                .build(),
            featured_exams: Cache::builder()
                .max_capacity(4)
                .time_to_live(Duration::from_secs(45))
                .build(),
            public_exams_list: Cache::builder()
                .max_capacity(128)
                .time_to_live(Duration::from_secs(45))
                .build(),
            public_classes_list: Cache::builder()
                .max_capacity(128)
                .time_to_live(Duration::from_secs(45))
                .build(),
            global_search: Cache::builder()
                .max_capacity(128)
                .time_to_live(Duration::from_secs(30))
                .build(),
            exams_by_code: Cache::builder()
                .max_capacity(200)
                .time_to_live(Duration::from_secs(120))
                .build(),
            leaderboards: Cache::builder()
                .max_capacity(200)
                .time_to_live(Duration::from_secs(15))
                .build(),
            exam_submissions_lb: Cache::builder()
                .max_capacity(200)
                .time_to_live(Duration::from_secs(15))
                .build(),
            public_banks: Cache::builder()
                .max_capacity(100)
                .time_to_live(Duration::from_secs(60))
                .build(),
            public_matrices: Cache::builder()
                .max_capacity(100)
                .time_to_live(Duration::from_secs(60))
                .build(),
            shared_library_manifest: Cache::builder()
                .max_capacity(16)
                .time_to_live(Duration::from_secs(60))
                .build(),
            shared_library_list: Cache::builder()
                .max_capacity(64)
                .time_to_live(Duration::from_secs(60))
                .build(),
            shared_library_item: Cache::builder()
                .max_capacity(100)
                .time_to_live(Duration::from_secs(300))
                .build(),
            shared_library_all_items: Cache::builder()
                .max_capacity(2)
                .time_to_live(Duration::from_secs(60))
                .build(),
            ai_cache: Cache::builder()
                .max_capacity(500)
                .time_to_live(Duration::from_secs(1800))
                .build(),
            ai_diagnostic_cache: Cache::builder()
                .max_capacity(150)
                .time_to_live(Duration::from_secs(1800))
                .build(),
            shop_catalog: Cache::builder()
                .max_capacity(128)
                .time_to_live(Duration::from_secs(600))
                .build(),
            active_global_mails: Cache::builder()
                .max_capacity(4)
                .time_to_live(Duration::from_secs(30))
                .build(),
            system_config: Cache::builder()
                .max_capacity(16)
                .time_to_live(Duration::from_secs(120))
                .build(),
            public_profiles: Cache::builder()
                .max_capacity(256)
                .time_to_live(Duration::from_secs(60))
                .build(),
            economy_config: Cache::builder()
                .max_capacity(8)
                .time_to_live(Duration::from_secs(120))
                .build(),
            active_broadcasts: Cache::builder()
                .max_capacity(4)
                .time_to_live(Duration::from_secs(30))
                .build(),
            global_leaderboard: Cache::builder()
                .max_capacity(16)
                .time_to_live(Duration::from_secs(30))
                .build(),
            hits: AtomicU64::new(0),
            misses: AtomicU64::new(0),
        }
    }

    pub fn record_hit(&self) {
        self.hits.fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_miss(&self) {
        self.misses.fetch_add(1, Ordering::Relaxed);
    }

    pub fn stats(&self) -> CacheStats {
        let hits = self.hits.load(Ordering::Relaxed);
        let misses = self.misses.load(Ordering::Relaxed);
        let total = hits + misses;
        let hit_rate = if total == 0 {
            0.0
        } else {
            ((hits as f64 / total as f64) * 10000.0).round() / 10000.0
        };
        CacheStats {
            hits,
            misses,
            hit_rate,
        }
    }

    pub async fn invalidate_user(&self, user_id: &str) {
        self.user_sessions.invalidate(user_id).await;
        self.public_profiles.invalidate(user_id).await;
    }

    pub async fn invalidate_system_ops(&self) {
        self.system_config.invalidate_all();
        self.active_broadcasts.invalidate_all();
        self.economy_config.invalidate_all();
    }

    pub async fn invalidate_exam(&self, share_code: &str, exam_id: &str) {
        let upper = share_code.trim().to_ascii_uppercase();
        let lower = share_code.trim().to_ascii_lowercase();
        self.public_exams.invalidate(&upper).await;
        self.public_exams.invalidate(&lower).await;
        self.exams_by_code.invalidate(&upper).await;
        self.exams_by_code.invalidate(&lower).await;
        self.leaderboards.invalidate(exam_id).await;
        self.exam_submissions_lb.invalidate(exam_id).await;
        self.invalidate_public_exams().await;
    }

    pub async fn invalidate_public_exams(&self) {
        self.featured_exams.invalidate_all();
        self.public_exams_list.invalidate_all();
        self.global_search.invalidate_all();
    }

    #[allow(dead_code)]
    pub async fn invalidate_public_classes(&self) {
        self.public_classes_list.invalidate_all();
        self.global_search.invalidate_all();
    }

    #[allow(dead_code)]
    pub async fn invalidate_shop_catalog(&self) {
        self.shop_catalog.invalidate_all();
    }

    pub async fn invalidate_leaderboard(&self, exam_id: &str) {
        self.leaderboards.invalidate(exam_id).await;
        self.exam_submissions_lb.invalidate(exam_id).await;
    }

    #[allow(dead_code)]
    pub async fn invalidate_public_banks(&self) {
        self.public_banks.invalidate_all();
        self.global_search.invalidate_all();
    }

    #[allow(dead_code)]
    pub async fn invalidate_public_matrices(&self) {
        self.public_matrices.invalidate_all();
        self.global_search.invalidate_all();
    }

    pub async fn invalidate_global_mails(&self) {
        self.active_global_mails.invalidate_all();
    }

    pub async fn invalidate_library(&self) {
        self.shared_library_manifest.invalidate_all();
        self.shared_library_list.invalidate_all();
        self.shared_library_item.invalidate_all();
        self.shared_library_all_items.invalidate_all();
        self.global_search.invalidate_all();
    }

    #[allow(dead_code)]
    pub async fn invalidate_all(&self) {
        self.user_sessions.invalidate_all();
        self.public_exams.invalidate_all();
        self.featured_exams.invalidate_all();
        self.public_exams_list.invalidate_all();
        self.public_classes_list.invalidate_all();
        self.global_search.invalidate_all();
        self.exams_by_code.invalidate_all();
        self.leaderboards.invalidate_all();
        self.exam_submissions_lb.invalidate_all();
        self.public_banks.invalidate_all();
        self.public_matrices.invalidate_all();
        self.shared_library_manifest.invalidate_all();
        self.shared_library_list.invalidate_all();
        self.shared_library_item.invalidate_all();
        self.shared_library_all_items.invalidate_all();
        self.ai_cache.invalidate_all();
        self.ai_diagnostic_cache.invalidate_all();
        self.shop_catalog.invalidate_all();
        self.active_global_mails.invalidate_all();
        self.system_config.invalidate_all();
        self.public_profiles.invalidate_all();
        self.economy_config.invalidate_all();
        self.active_broadcasts.invalidate_all();
        self.global_leaderboard.invalidate_all();
    }
}

impl Default for AppCache {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn cache_hit_miss_stats_and_invalidation() {
        let cache = AppCache::new();
        assert_eq!(cache.stats().hits, 0);
        assert_eq!(cache.stats().misses, 0);
        assert_eq!(cache.stats().hit_rate, 0.0);

        assert!(cache.leaderboards.get("exam-1").await.is_none());
        cache.record_miss();
        cache.leaderboards.insert("exam-1".to_string(), vec![]).await;

        assert!(cache.leaderboards.get("exam-1").await.is_some());
        cache.record_hit();
        let st = cache.stats();
        assert_eq!(st.hits, 1);
        assert_eq!(st.misses, 1);
        assert_eq!(st.hit_rate, 0.5);

        cache.invalidate_leaderboard("exam-1").await;
        assert!(cache.leaderboards.get("exam-1").await.is_none());
    }
}
