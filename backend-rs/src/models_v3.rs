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
pub struct ExamEquippedLoadout {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub exam_theme: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub answer_effect: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub transition_effect: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub timer_skin: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub celebration_effect: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamShopItemDoc {
    pub id: String,
    /// "exam_theme" | "answer_effect" | "transition_effect" | "timer_skin" | "celebration_effect"
    pub category: String,
    pub name: String,
    pub description: String,
    pub price_mlc: i64,
    pub rarity: String,
    pub skin_key: String,
    #[serde(default)]
    pub preview_colors: Vec<String>,
    #[serde(default)]
    pub sort_order: i32,
    #[serde(default = "default_true_v3")]
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MlcLedgerDoc {
    pub id: String,
    pub idempotency_key: String,
    pub user_id: String,
    #[serde(default)]
    pub exam_id: Option<String>,
    /// "EXAM_SCORE_REWARD" | "BOUNTY_FUND_ESCROW" | "BOUNTY_TOP1_MILESTONE" | "BOUNTY_FINAL_JACKPOT" | "BOUNTY_REFUND" | "SHOP_PURCHASE" | "OTHER"
    pub tx_type: String,
    /// "CREDIT" | "DEBIT"
    pub direction: String,
    pub amount: i64,
    pub balance_after: i64,
    pub title_vi: String,
    #[serde(default)]
    pub metadata: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BountyClaimDoc {
    pub id: String,
    pub exam_id: String,
    pub user_id: String,
    /// "TOP1_MILESTONE" | "FINAL_JACKPOT"
    pub claim_type: String,
    pub amount_mlc: i64,
    pub submission_id: Option<String>,
    pub idempotency_key: String,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamRewardRecordDoc {
    pub id: String,
    pub exam_id: String,
    pub user_id: String,
    pub best_score_centi: i64,
    pub best_mlc_unlocked: i64,
    pub attempts_rewarded: u32,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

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
    /// v3.0 Ultra Dual-Currency: Ngọc Tri Thức (MLG — rare achievement crystal, non-farmable).
    #[serde(default)]
    pub mlg_balance: i64,
    #[serde(default)]
    pub mlg_total_earned: i64,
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
    pub exam_equipped: ExamEquippedLoadout,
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
    /// Anti-inflation daily repeatable MLC counter (UTC+7 day).
    #[serde(default)]
    pub daily_mlc_earned: i64,
    /// Anti-inflation per-target repeat counts for diminishing returns (100% -> 25% -> 0% today).
    #[serde(default)]
    pub daily_target_counts: HashMap<String, u32>,
    /// Hard-sink upgraded cosmetic tiers (`item_id -> tier 1..=3`).
    #[serde(default)]
    pub cosmetic_tiers: HashMap<String, u8>,
    /// Hard-sink weekly academic arena tickets.
    #[serde(default)]
    pub arena_tickets: u32,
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
    #[serde(default = "default_wallet_schema_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub version: u64,
    #[serde(default)]
    pub updated_at_ms: i64,
    pub created_at: String,
    pub updated_at: String,
}

pub fn default_wallet_schema_version() -> u32 {
    3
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
    pub mlg: i64,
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
            || self.mlg > 0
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
    pub before: Option<serde_json::Value>,
    #[serde(default)]
    pub after: Option<serde_json::Value>,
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

fn default_room_join_mode() -> String {
    "OPEN".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RoomBanEntry {
    pub user_id: String,
    #[serde(default)]
    pub reason: String,
    pub banned_by: String,
    pub banned_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatChannelDoc {
    pub id: String,
    /// "community" | "subject" | "classroom" | "dm" | "group" | "study_room"
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: Option<String>,
    #[serde(default)]
    pub grade: Option<String>,
    #[serde(default)]
    pub classroom_id: Option<String>,
    #[serde(default)]
    pub owner_id: Option<String>,
    #[serde(default)]
    pub moderator_ids: Vec<String>,
    #[serde(default)]
    pub member_ids: Vec<String>,
    #[serde(default)]
    pub banned_users: Vec<RoomBanEntry>,
    #[serde(default)]
    pub is_public: bool,
    /// "OPEN" | "APPROVAL" | "INVITE_ONLY"
    #[serde(default = "default_room_join_mode")]
    pub join_mode: String,
    #[serde(default)]
    pub is_locked: bool,
    /// Allowed values: 0 | 5 | 15 | 60
    #[serde(default)]
    pub slow_mode_sec: u32,
    #[serde(default)]
    pub is_disbanded: bool,
    #[serde(default)]
    pub disbanded_at: Option<String>,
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
    /// "share_card" | "katex" | "lucky_mlc" | "sticker" | "image"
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
    pub sticker_id: Option<String>,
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
    #[serde(default)]
    pub deleted_reason: Option<String>,
    #[serde(default)]
    pub deleted_by: Option<String>,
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
    #[serde(default = "default_true_v3")]
    pub mute_chat: bool,
    #[serde(default)]
    pub ban_images: bool,
    #[serde(default)]
    pub ban_links: bool,
    #[serde(default)]
    pub ban_exam_share: bool,
    #[serde(default)]
    pub is_permanent: bool,
    #[serde(default)]
    pub duration_preset: Option<String>,
    #[serde(default)]
    pub reason: String,
    pub muted_by: String,
    pub created_at: String,
}

fn default_report_status() -> String {
    "open".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatReportDoc {
    pub id: String,
    pub message_id: String,
    pub channel_id: String,
    pub reporter_id: String,
    pub reporter_name: String,
    pub reason: String,
    #[serde(default = "default_report_status")]
    pub status: String,
    #[serde(default)]
    pub message_preview: Option<String>,
    #[serde(default)]
    pub sender_id: Option<String>,
    #[serde(default)]
    pub sender_name: Option<String>,
    #[serde(default)]
    pub resolved_by: Option<String>,
    #[serde(default)]
    pub resolution_action: Option<String>,
    #[serde(default)]
    pub resolution_note: Option<String>,
    #[serde(default)]
    pub resolved_at: Option<String>,
    pub created_at: String,
    #[serde(default)]
    pub created_at_ms: i64,
}

/// Phase 3 Two-Way Consent State Machine document stored in `membership_requests`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MembershipRequestDoc {
    pub id: String,
    /// "CLASS" | "CHAT_ROOM"
    pub target_kind: String,
    pub target_id: String,
    pub target_name: String,
    pub inviter_id: String,
    pub inviter_name: String,
    pub user_id: String,
    pub user_name: String,
    /// "INVITE" | "REQUEST"
    pub direction: String,
    /// "PENDING_INVITEE" | "PENDING_APPROVAL" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "REVOKED"
    pub status: String,
    #[serde(default)]
    pub message: Option<String>,
    #[serde(default)]
    pub decided_by: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub expires_at_ms: i64,
}

/// Phase 3 Creator/Moderator RBAC audit log stored in `room_audit_logs`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomAuditLogDoc {
    pub id: String,
    pub channel_id: String,
    #[serde(default)]
    pub target_kind: String,
    pub actor_id: String,
    pub actor_name: String,
    pub action: String,
    #[serde(default)]
    pub target_user_id: Option<String>,
    #[serde(default)]
    pub target_user_name: Option<String>,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub details: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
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
    pub quiz_total: u32,
    #[serde(default)]
    pub runs_count: u32,
    #[serde(default)]
    pub reward_claimed: bool,
    #[serde(default)]
    pub exp_earned: u64,
    #[serde(default)]
    pub mlc_earned: u64,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

// =========================================================================
// v3.0 ULTRA — REWARD LEDGER, PROFILE SNAPSHOTS, SYSTEM OPS & PRIVATE GROUPS
// =========================================================================

/// Authoritative idempotent Dual-Currency (MLC + MLG) reward & sink ledger stored in `reward_ledger`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RewardLedgerDoc {
    pub id: String,
    pub user_id: String,
    pub idempotency_key: String,
    /// "MLC" | "MLG" | "DUAL"
    pub currency: String,
    pub delta_mlc: i64,
    #[serde(default)]
    pub delta_mlg: i64,
    #[serde(default)]
    pub delta_exp: u64,
    pub balance_mlc_after: i64,
    #[serde(default)]
    pub balance_mlg_after: i64,
    pub reason: String,
    /// "faucet" | "sink" | "transfer" | "admin" | "rebase"
    #[serde(default)]
    pub flow_type: String,
    #[serde(default = "default_diminishing_one")]
    pub diminishing_factor: f64,
    #[serde(default)]
    pub metadata: serde_json::Value,
    pub created_at: String,
    pub created_at_ms: i64,
}

fn default_diminishing_one() -> f64 {
    1.0
}

/// Automatic backup snapshot of a user's profile + wallet loadout before major mutations (Admin 1-click restore).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileSnapshotDoc {
    pub id: String,
    pub user_id: String,
    pub trigger: String,
    #[serde(default)]
    pub actor_id: Option<String>,
    pub full_name: String,
    pub role: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub school_name: Option<String>,
    pub wallet_balance_mlc: i64,
    #[serde(default)]
    pub wallet_balance_mlg: i64,
    pub wallet_exp: u64,
    pub daily_streak: u32,
    #[serde(default)]
    pub owned_items: Vec<String>,
    #[serde(default)]
    pub equipped: EquippedLoadout,
    #[serde(default)]
    pub exam_equipped: ExamEquippedLoadout,
    #[serde(default)]
    pub presets: Vec<LoadoutPreset>,
    pub wallet_version: u64,
    pub created_at: String,
    pub created_at_ms: i64,
}

/// Global Broadcast Banner displayed across the app (`info` | `maintenance` | `event`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemBroadcastDoc {
    pub id: String,
    /// "info" | "maintenance" | "event"
    pub level: String,
    pub title: String,
    pub message: String,
    #[serde(default)]
    pub link_url: Option<String>,
    #[serde(default = "default_true_v3")]
    pub is_active: bool,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
    pub created_by: String,
    pub created_by_name: String,
    pub created_at: String,
    pub created_at_ms: i64,
}

/// Runtime Moderation, Maintenance Mode & Anti-Inflation Config stored in `system_runtime_config`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemRuntimeConfigDoc {
    pub id: String, // singleton "global"
    #[serde(default)]
    pub maintenance_mode: bool,
    #[serde(default)]
    pub maintenance_message: String,
    #[serde(default)]
    pub custom_banned_words: Vec<String>,
    #[serde(default)]
    pub block_spam_links: bool,
    #[serde(default = "default_daily_mlc_cap")]
    pub daily_repeatable_mlc_cap: i64,
    #[serde(default = "default_giftcode_max_admin")]
    pub giftcode_max_mlc_admin: i64,
    #[serde(default = "default_giftcode_max_super_admin")]
    pub giftcode_max_mlc_super_admin: i64,
    #[serde(default = "default_inflation_alert_threshold")]
    pub inflation_alert_threshold_mlc: i64,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

fn default_daily_mlc_cap() -> i64 {
    600
}
fn default_giftcode_max_admin() -> i64 {
    2_000
}
fn default_giftcode_max_super_admin() -> i64 {
    50_000
}
fn default_inflation_alert_threshold() -> i64 {
    50_000
}

impl Default for SystemRuntimeConfigDoc {
    fn default() -> Self {
        Self {
            id: "global".to_string(),
            maintenance_mode: false,
            maintenance_message: "Hệ thống đang bảo trì nâng cấp trong ít phút. Vui lòng quay lại sau.".to_string(),
            custom_banned_words: Vec::new(),
            block_spam_links: true,
            daily_repeatable_mlc_cap: default_daily_mlc_cap(),
            giftcode_max_mlc_admin: default_giftcode_max_admin(),
            giftcode_max_mlc_super_admin: default_giftcode_max_super_admin(),
            inflation_alert_threshold_mlc: default_inflation_alert_threshold(),
            updated_at: String::new(),
            updated_at_ms: 0,
        }
    }
}

// =========================================================================
// PILLAR 5 (P2): PRIVATE GROUPS (`teacher_exam_studio` & `student_study_group`)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GroupMemberEntry {
    pub user_id: String,
    pub full_name: String,
    #[serde(default)]
    pub username: String,
    pub system_role: String,
    /// In-group role: "lead" | "deputy" | "member"
    pub group_role: String,
    pub joined_at: String,
    #[serde(default)]
    pub weekly_points: u64,
    #[serde(default)]
    pub contributed_mlc: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupPendingEntry {
    pub user_id: String,
    pub full_name: String,
    #[serde(default)]
    pub username: String,
    pub system_role: String,
    #[serde(default)]
    pub note: String,
    pub requested_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GroupPomodoroState {
    #[serde(default)]
    pub active: bool,
    /// "focus" | "break" | "idle"
    #[serde(default)]
    pub phase: String,
    #[serde(default)]
    pub duration_minutes: u32,
    #[serde(default)]
    pub started_at_ms: i64,
    #[serde(default)]
    pub ends_at_ms: i64,
    #[serde(default)]
    pub host_user_id: Option<String>,
    #[serde(default)]
    pub host_name: Option<String>,
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub participant_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrivateGroupDoc {
    pub id: String,
    /// "teacher_exam_studio" | "student_study_group"
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    pub invite_code: String,
    /// "auto" | "approval"
    #[serde(default = "default_group_join_policy")]
    pub join_policy: String,
    #[serde(default = "default_group_max_members")]
    pub max_members: u32,
    pub owner_id: String,
    pub owner_name: String,
    #[serde(default)]
    pub members: Vec<GroupMemberEntry>,
    #[serde(default)]
    pub member_ids: Vec<String>,
    #[serde(default)]
    pub pending_requests: Vec<GroupPendingEntry>,
    #[serde(default)]
    pub admin_only_chat: bool,
    #[serde(default)]
    pub is_locked: bool,
    #[serde(default)]
    pub is_disbanded: bool,
    #[serde(default)]
    pub pinned_message_id: Option<String>,
    /// Group Space Level (upgradable by contributing MLC hard sink!)
    #[serde(default = "default_group_space_level")]
    pub space_level: u32,
    #[serde(default)]
    pub space_mlc_pool: i64,
    #[serde(default)]
    pub pomodoro: GroupPomodoroState,
    pub created_at: String,
    pub updated_at: String,
    pub created_at_ms: i64,
}

fn default_group_join_policy() -> String {
    "approval".to_string()
}
fn default_group_max_members() -> u32 {
    30
}
fn default_group_space_level() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupExamComment {
    pub id: String,
    pub question_id: String,
    pub author_id: String,
    pub author_name: String,
    pub content: String,
    #[serde(default)]
    pub resolved: bool,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupExamVersion {
    pub version: u32,
    pub editor_id: String,
    pub editor_name: String,
    pub summary: String,
    pub status: String,
    pub question_count: usize,
    pub questions_snapshot: Vec<crate::models::Question>,
    pub created_at: String,
    pub created_at_ms: i64,
}

/// Private Exam Vault draft strictly isolated from public `exams` collection.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupExamDraftDoc {
    pub id: String,
    pub group_id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default = "default_draft_duration")]
    pub duration_minutes: u32,
    /// "draft" | "pending_review" | "approved" | "published"
    #[serde(default = "default_draft_status")]
    pub status: String,
    pub creator_id: String,
    pub creator_name: String,
    #[serde(default)]
    pub approved_by: Option<String>,
    #[serde(default)]
    pub published_exam_id: Option<String>,
    #[serde(default)]
    pub published_share_code: Option<String>,
    #[serde(default)]
    pub questions: Vec<crate::models::Question>,
    #[serde(default)]
    pub comments: Vec<GroupExamComment>,
    #[serde(default)]
    pub versions: Vec<GroupExamVersion>,
    #[serde(default = "default_draft_version")]
    pub current_version: u32,
    pub created_at: String,
    pub updated_at: String,
    pub updated_at_ms: i64,
}

fn default_draft_duration() -> u32 {
    45
}
fn default_draft_status() -> String {
    "draft".to_string()
}
fn default_draft_version() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupMessageDoc {
    pub id: String,
    pub group_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub sender_role: String,
    #[serde(default)]
    pub sender_cosmetics: ChatSenderCosmetics,
    pub content: String,
    /// Optional attached Simulation Card, Mistake Card, or KaTeX block
    #[serde(default)]
    pub attachments: Vec<ChatAttachment>,
    #[serde(default)]
    pub is_pinned: bool,
    #[serde(default)]
    pub deleted: bool,
    #[serde(default)]
    pub deleted_reason: Option<String>,
    pub created_at: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupMiniQuizQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupMiniQuizAttempt {
    pub user_id: String,
    pub user_name: String,
    pub score: u32,
    pub total: u32,
    pub duration_sec: u32,
    pub submitted_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroupMiniQuizDoc {
    pub id: String,
    pub group_id: String,
    pub title: String,
    #[serde(default)]
    pub subject: String,
    pub creator_id: String,
    pub creator_name: String,
    pub questions: Vec<GroupMiniQuizQuestion>,
    #[serde(default)]
    pub attempts: Vec<GroupMiniQuizAttempt>,
    #[serde(default = "default_true_v3")]
    pub is_active: bool,
    pub created_at: String,
    pub created_at_ms: i64,
}
