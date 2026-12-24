use serde::{Deserialize, Serialize};
use std::collections::HashMap;

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

// =========================================================================
// METALEARN AI v3.0 ULTRA — ECONOMY, WALLET, LEDGER & OUTBOX MODELS
// =========================================================================

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct EquippedLoadout {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub title: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub badge: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub ui_effect: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub sound_pack: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub background: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub task_effect: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub cursor_trail: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub click_effect: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub avatar: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub avatar_frame: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub theme: String,
    #[serde(default)]
    pub custom_avatar_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LoadoutPreset {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub equipped: EquippedLoadout,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserWalletDoc {
    pub id: String,
    pub user_id: String,
    #[serde(default)]
    pub balance: i64,
    #[serde(default)]
    pub total_earned: i64,
    #[serde(default)]
    pub daily_streak: u32,
    #[serde(default)]
    pub last_checkin_date: Option<String>,
    #[serde(default)]
    pub owned_items: Vec<String>,
    #[serde(default)]
    pub equipped: EquippedLoadout,
    #[serde(default)]
    pub presets: Vec<LoadoutPreset>,
    #[serde(default)]
    pub onboarding_completed_v1: bool,
    #[serde(default)]
    pub read_handbook_chapters: Vec<String>,
    #[serde(default)]
    pub claimed_milestones: Vec<String>,
    #[serde(default)]
    pub daily_caps_date: String,
    #[serde(default)]
    pub daily_caps_used: HashMap<String, u32>,
    #[serde(default)]
    pub version: u64,
    #[serde(default)]
    pub updated_at_ms: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoinLedgerEntry {
    pub id: String,
    pub user_id: String,
    pub idempotency_key: String,
    pub reason: String,
    pub amount: i64,
    pub balance_after: i64,
    #[serde(default)]
    pub metadata: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncOutboxMutation {
    /// Client-generated UUIDv7 mutation identifier (also usable as idempotency key).
    pub id: String,
    /// One of: "earn" | "checkin" | "purchase" | "equip"
    pub kind: String,
    #[serde(default)]
    pub payload: serde_json::Value,
    #[serde(default)]
    pub created_at_ms: i64,
}
