use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, Mutex};
use tokio::sync::broadcast;

type FlightResult<T> = Result<T, String>;

struct InflightGuard<T: Clone + Send + 'static> {
    map: Arc<Mutex<HashMap<String, broadcast::Sender<FlightResult<T>>>>>,
    key: String,
    tx: broadcast::Sender<FlightResult<T>>,
    completed: bool,
}

impl<T: Clone + Send + 'static> InflightGuard<T> {
    fn complete(mut self, result: FlightResult<T>) {
        self.completed = true;
        {
            let mut guard = match self.map.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            guard.remove(&self.key);
        }
        let _ = self.tx.send(result);
    }
}

impl<T: Clone + Send + 'static> Drop for InflightGuard<T> {
    fn drop(&mut self) {
        if !self.completed {
            // Leader cancelled or panicked: always remove key and wake waiting subscribers!
            let mut guard = match self.map.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            guard.remove(&self.key);
            drop(guard);
            let _ = self
                .tx
                .send(Err("Tác vụ đang xử lý bị hủy hoặc gián đoạn.".to_string()));
        }
    }
}

/// Thread-safe request coalescing (Singleflight).
/// Multiple concurrent callers with the same key trigger exactly ONE execution of `fut`.
#[derive(Clone)]
pub struct Singleflight<T: Clone + Send + 'static> {
    inflight: Arc<Mutex<HashMap<String, broadcast::Sender<FlightResult<T>>>>>,
}

impl<T: Clone + Send + 'static> Singleflight<T> {
    pub fn new() -> Self {
        Self {
            inflight: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn run<F, Fut>(&self, key: String, f: F) -> FlightResult<T>
    where
        F: FnOnce() -> Fut,
        Fut: Future<Output = FlightResult<T>>,
    {
        let existing_rx = {
            let mut guard = match self.inflight.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if let Some(tx) = guard.get(&key) {
                Some(tx.subscribe())
            } else {
                let (tx, _rx) = broadcast::channel(4);
                guard.insert(key.clone(), tx);
                None
            }
        };

        if let Some(mut rx) = existing_rx {
            return match rx.recv().await {
                Ok(res) => res,
                Err(_) => Err("Không nhận được kết quả từ yêu cầu đang ghép chung.".to_string()),
            };
        }

        // We are the leader for `key`; retrieve sender to arm Drop guard immediately.
        let tx = {
            let guard = match self.inflight.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            match guard.get(&key).cloned() {
                Some(tx) => tx,
                None => return Err("Trạng thái singleflight không nhất quán.".to_string()),
            }
        };

        let guard = InflightGuard {
            map: self.inflight.clone(),
            key,
            tx,
            completed: false,
        };

        let result = f().await;
        let out = result.clone();
        guard.complete(result);
        out
    }
}

impl<T: Clone + Send + 'static> Default for Singleflight<T> {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Duration;

    #[tokio::test]
    async fn twenty_concurrent_tasks_coalesce_to_one_execution() {
        let sf = Singleflight::<String>::new();
        let calls = Arc::new(AtomicUsize::new(0));
        let mut handles = Vec::new();

        for _ in 0..20 {
            let sf_c = sf.clone();
            let calls_c = calls.clone();
            handles.push(tokio::spawn(async move {
                sf_c.run("same-key".to_string(), || async move {
                    calls_c.fetch_add(1, Ordering::SeqCst);
                    tokio::time::sleep(Duration::from_millis(80)).await;
                    Ok("shared-result".to_string())
                })
                .await
            }));
        }

        let mut results = Vec::new();
        for h in handles {
            results.push(h.await.expect("join").expect("ok"));
        }

        assert_eq!(calls.load(Ordering::SeqCst), 1);
        assert_eq!(results.len(), 20);
        assert!(results.iter().all(|r| r == "shared-result"));
    }

    #[tokio::test]
    async fn error_and_drop_cleanup_allow_clean_retry() {
        let sf = Singleflight::<String>::new();
        let calls = Arc::new(AtomicUsize::new(0));

        // 1. Failure propagates to concurrent waiters and clears inflight entry
        let sf1 = sf.clone();
        let c1 = calls.clone();
        let t1 = tokio::spawn(async move {
            sf1.run("fail-key".to_string(), || async move {
                c1.fetch_add(1, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(50)).await;
                Err("boom".to_string())
            })
            .await
        });
        tokio::time::sleep(Duration::from_millis(10)).await;
        let sf2 = sf.clone();
        let c2 = calls.clone();
        let t2 = tokio::spawn(async move {
            sf2.run("fail-key".to_string(), || async move {
                c2.fetch_add(1, Ordering::SeqCst);
                Ok("should-not-run".to_string())
            })
            .await
        });

        assert_eq!(t1.await.expect("j1").unwrap_err(), "boom");
        assert_eq!(t2.await.expect("j2").unwrap_err(), "boom");
        assert_eq!(calls.load(Ordering::SeqCst), 1);

        // 2. Retry succeeds immediately after failure cleaned up
        let retry = sf
            .run("fail-key".to_string(), || async { Ok("recovered".to_string()) })
            .await
            .expect("retry ok");
        assert_eq!(retry, "recovered");

        // 3. Cancelled leader wakes waiter via Drop guard (no deadlock!)
        let sf_lead = sf.clone();
        let lead = tokio::spawn(async move {
            sf_lead
                .run("cancel-key".to_string(), || async {
                    tokio::time::sleep(Duration::from_secs(10)).await;
                    Ok("never".to_string())
                })
                .await
        });
        tokio::time::sleep(Duration::from_millis(15)).await;
        let sf_wait = sf.clone();
        let waiter = tokio::spawn(async move {
            sf_wait
                .run("cancel-key".to_string(), || async { Ok("nope".to_string()) })
                .await
        });
        tokio::time::sleep(Duration::from_millis(15)).await;
        lead.abort();

        let waiter_res = tokio::time::timeout(Duration::from_secs(2), waiter)
            .await
            .expect("waiter must not deadlock")
            .expect("join waiter");
        assert!(waiter_res.is_err());

        // Map is empty again; subsequent call runs cleanly
        let after = sf
            .run("cancel-key".to_string(), || async { Ok("ok-after-cancel".to_string()) })
            .await
            .expect("ok after cancel");
        assert_eq!(after, "ok-after-cancel");
    }
}
