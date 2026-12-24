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
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub animated_theme: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub banner: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub chat_bubble: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub stickers: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub pet_id: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub bgm_pack: String,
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

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct StudyPetState {
    #[serde(default)]
    pub pet_id: String,
    #[serde(default)]
    pub custom_name: String,
    #[serde(default)]
    pub xp: u64,
    #[serde(default)]
    pub stage: u8,
    #[serde(default)]
    pub last_fed_ms: i64,
    #[serde(default)]
    pub mood: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AudioTrackPref {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub source_kind: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AudioPlaylistPref {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub tracks: Vec<AudioTrackPref>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AudioPrefsDoc {
    #[serde(default)]
    pub bgm_volume: f64,
    #[serde(default)]
    pub sfx_volume: f64,
    #[serde(default)]
    pub voice_volume: f64,
    #[serde(default)]
    pub bgm_muted: bool,
    #[serde(default)]
    pub sfx_muted: bool,
    #[serde(default)]
    pub voice_muted: bool,
    #[serde(default)]
    pub active_bgm_pack: String,
    #[serde(default)]
    pub max_playlists: u32,
    #[serde(default)]
    pub playlists: Vec<AudioPlaylistPref>,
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
    pub exp: u64,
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
    // v3.0 Deep Economy, Mystery Box Pity, Utilities, Pet & Audio Persistence
    #[serde(default)]
    pub mystery_pity: HashMap<String, u32>,
    #[serde(default)]
    pub streak_freezes: u32,
    #[serde(default)]
    pub double_mlc_until_ms: Option<i64>,
    #[serde(default)]
    pub ai_pro_credits: u32,
    #[serde(default)]
    pub extra_playlist_slots: u32,
    #[serde(default)]
    pub daily_gift_sent_date: String,
    #[serde(default)]
    pub daily_gift_sent_mlc: i64,
    #[serde(default)]
    pub pet_state: Option<StudyPetState>,
    #[serde(default)]
    pub audio_prefs: Option<AudioPrefsDoc>,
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

// =========================================================================
// v3.0 REWARD BUNDLE, MAIL/INBOX, GIFTCODE, ADMIN AUDIT, QUESTS, CHAT, LABS
// =========================================================================

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RewardBundle {
    #[serde(default)]
    pub mlc: i64,
    #[serde(default)]
    pub items: Vec<String>,
    #[serde(default)]
    pub exp: u64,
    #[serde(default)]
    pub ai_boost: u32,
    #[serde(default)]
    pub title: Option<String>,
}

impl RewardBundle {
    pub fn has_any(&self) -> bool {
        self.mlc > 0
            || !self.items.is_empty()
            || self.exp > 0
            || self.ai_boost > 0
            || self.title.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false)
    }

    pub fn all_grant_items(&self) -> Vec<String> {
        let mut out = self.items.clone();
        if let Some(t) = self.title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if !out.iter().any(|x| x == t) {
                out.push(t.to_string());
            }
        }
        out
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MailDoc {
    pub id: String,
    /// "users" | "classroom" | "global"
    pub scope: String,
    #[serde(default)]
    pub target_user_ids: Vec<String>,
    #[serde(default)]
    pub classroom_id: Option<String>,
    pub sender_id: String,
    pub sender_name: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub rewards: RewardBundle,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
    #[serde(default)]
    pub claim_count: u64,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserMailClaimDoc {
    pub id: String,
    pub user_id: String,
    pub mail_id: String,
    #[serde(default)]
    pub read_at: Option<String>,
    #[serde(default)]
    pub claimed_at: Option<String>,
    #[serde(default)]
    pub deleted_at: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftcodeDoc {
    pub id: String,
    pub code: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub rewards: RewardBundle,
    #[serde(default = "default_gift_max_uses")]
    pub max_uses: u32,
    #[serde(default = "default_gift_max_per_user")]
    pub max_per_user: u32,
    #[serde(default)]
    pub used_count: u32,
    #[serde(default)]
    pub starts_at_ms: Option<i64>,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
    #[serde(default = "default_true_v3")]
    pub is_active: bool,
    pub created_by: String,
    pub created_at: String,
    pub updated_at: String,
}

fn default_gift_max_uses() -> u32 {
    100
}

fn default_gift_max_per_user() -> u32 {
    1
}

fn default_true_v3() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftcodeRedemptionDoc {
    pub id: String,
    pub giftcode_id: String,
    pub code: String,
    pub user_id: String,
    pub user_name: String,
    #[serde(default)]
    pub rewards: RewardBundle,
    pub redeemed_at: String,
    pub redeemed_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdminAuditLogDoc {
    pub id: String,
    pub actor_id: String,
    pub actor_name: String,
    pub action: String,
    #[serde(default)]
    pub target_type: String,
    #[serde(default)]
    pub target_id: Option<String>,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub details: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MlcTransactionDoc {
    pub id: String,
    pub user_id: String,
    pub idempotency_key: String,
    pub kind: String,
    pub amount: i64,
    pub balance_after: i64,
    #[serde(default)]
    pub items_granted: Vec<String>,
    #[serde(default)]
    pub items_revoked: Vec<String>,
    #[serde(default)]
    pub metadata: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserQuestProgressDoc {
    pub id: String,
    pub user_id: String,
    /// Daily period key `YYYY-MM-DD` (UTC+7) or weekly key `YYYY-Www` (Monday UTC+7)
    pub period_key: String,
    /// "daily" | "weekly"
    pub cadence: String,
    #[serde(default)]
    pub progress: HashMap<String, u32>,
    #[serde(default)]
    pub claimed_quest_ids: Vec<String>,
    #[serde(default)]
    pub claimed_milestones: Vec<u32>,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatChannelDoc {
    pub id: String,
    /// "community" | "subject" | "classroom" | "dm"
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub classroom_id: Option<String>,
    #[serde(default)]
    pub member_ids: Vec<String>,
    #[serde(default)]
    pub last_message_preview: Option<String>,
    #[serde(default)]
    pub last_message_at_ms: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ChatSenderCosmetics {
    #[serde(default)]
    pub avatar: String,
    #[serde(default)]
    pub avatar_frame: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub badge: String,
    #[serde(default)]
    pub chat_bubble: String,
    #[serde(default)]
    pub custom_avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatAttachment {
    /// "share_card" | "katex" | "lucky_mlc" | "sticker"
    pub kind: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub ref_id: Option<String>,
    #[serde(default)]
    pub data: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessageDoc {
    pub id: String,
    pub channel_id: String,
    pub sender_id: String,
    #[serde(default)]
    pub sender_username: String,
    pub sender_name: String,
    #[serde(default)]
    pub sender_role: String,
    #[serde(default)]
    pub sender_cosmetics: ChatSenderCosmetics,
    pub content: String,
    #[serde(default)]
    pub share_card: Option<serde_json::Value>,
    #[serde(default)]
    pub lucky_mlc: Option<serde_json::Value>,
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
    #[serde(default)]
    pub reactions: HashMap<String, Vec<String>>,
    #[serde(default)]
    pub deleted: bool,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMuteDoc {
    pub id: String,
    pub user_id: String,
    #[serde(default)]
    pub channel_id: Option<String>,
    pub muted_until_ms: i64,
    #[serde(default)]
    pub reason: String,
    pub muted_by: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatReportDoc {
    pub id: String,
    pub message_id: String,
    pub channel_id: String,
    pub reporter_id: String,
    pub reporter_name: String,
    pub reason: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabProgressDoc {
    pub id: String,
    pub user_id: String,
    pub lab_slug: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub completed_steps: Vec<usize>,
    #[serde(default)]
    pub quiz_passed: bool,
    #[serde(default)]
    pub quiz_score: u32,
    #[serde(default)]
    pub reward_claimed: bool,
    pub updated_at: String,
    pub updated_at_ms: i64,
}
