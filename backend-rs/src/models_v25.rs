use crate::models::RubricCriterion;
use mongodb::bson::DateTime as BsonDateTime;
use serde::{Deserialize, Serialize};

// =========================================================================
// 1. AI CONTENT CACHE (MONGODB TTL 14 DAYS)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiContentCacheEntry {
    pub cache_key: String,
    pub normalized_topic: String,
    pub level: String,
    pub goal: String,
    pub version: String,
    pub payload_json: String,
    pub source: String,
    pub hit_count: u64,
    pub created_at: BsonDateTime,
}

// =========================================================================
// 2. DEEP FOCUS POMODORO SESSIONS
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DistractionEvent {
    pub reason: String, // "tab_switch" | "window_blur" | "afk"
    pub started_at: String,
    pub duration_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FocusSession {
    pub id: String,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub preset: String,
    pub planned_seconds: u64,
    pub total_session_seconds: u64,
    pub effective_focus_seconds: u64,
    pub distraction_count: u32,
    pub distraction_seconds: u64,
    /// Percentage 0..=100 computed as effective / total * 100
    pub purity_percent: f64,
    #[serde(default)]
    pub strict_mode: bool,
    #[serde(default)]
    pub broken_focus: bool,
    #[serde(default)]
    pub ambient_track: String,
    #[serde(default)]
    pub distraction_events: Vec<DistractionEvent>,
    #[serde(default)]
    pub completed: bool,
    pub started_at: String,
    pub ended_at: String,
}

pub fn compute_focus_purity(effective_seconds: u64, total_seconds: u64) -> f64 {
    if total_seconds == 0 {
        return 100.0;
    }
    let eff = effective_seconds.min(total_seconds) as f64;
    let pct = (eff / total_seconds as f64) * 100.0;
    (pct * 10.0).round() / 10.0
}

// =========================================================================
// 3. CLASSROOM LMS V2.5
// =========================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ClassJoinMode {
    #[default]
    #[serde(alias = "OPEN", alias = "open", alias = "auto_join")]
    AutoJoin,
    #[serde(alias = "APPROVAL", alias = "approval", alias = "approval_required")]
    ApprovalRequired,
    #[serde(alias = "invite_only", alias = "INVITE")]
    InviteOnly,
}

impl ClassJoinMode {
    /// Canonical public-discovery alias ("OPEN" | "APPROVAL" | "INVITE_ONLY").
    pub fn as_community_str(self) -> &'static str {
        match self {
            ClassJoinMode::AutoJoin => "OPEN",
            ClassJoinMode::ApprovalRequired => "APPROVAL",
            ClassJoinMode::InviteOnly => "INVITE_ONLY",
        }
    }

    pub fn from_str_flex(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_uppercase().as_str() {
            "OPEN" | "AUTO_JOIN" => Some(ClassJoinMode::AutoJoin),
            "APPROVAL" | "APPROVAL_REQUIRED" => Some(ClassJoinMode::ApprovalRequired),
            "INVITE_ONLY" | "INVITE" => Some(ClassJoinMode::InviteOnly),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ClassPostKind {
    #[default]
    Announcement,
    Directive,
    Material,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassAttachment {
    pub label: String,
    pub url: String,
    #[serde(default)]
    pub kind: String, // "link" | "media" | "lab"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PostAcknowledgement {
    pub user_id: String,
    pub user_name: String,
    pub acked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PostComment {
    pub id: String,
    pub user_id: String,
    pub user_name: String,
    #[serde(default)]
    pub user_role: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassPost {
    pub id: String,
    pub class_id: String,
    pub author_id: String,
    pub author_name: String,
    #[serde(default)]
    pub author_role: String,
    #[serde(default)]
    pub kind: ClassPostKind,
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<ClassAttachment>,
    #[serde(default)]
    pub is_pinned: bool,
    #[serde(default = "default_true_v25")]
    pub allow_comments: bool,
    #[serde(default)]
    pub require_ack: bool,
    #[serde(default)]
    pub acknowledgements: Vec<PostAcknowledgement>,
    #[serde(default)]
    pub comments: Vec<PostComment>,
    pub created_at: String,
    pub updated_at: String,
}

fn default_true_v25() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AssignmentKind {
    #[default]
    Exam,
    Essay,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassAssignment {
    pub id: String,
    pub class_id: String,
    pub author_id: String,
    pub author_name: String,
    pub kind: AssignmentKind,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub exam_id: Option<String>,
    #[serde(default)]
    pub exam_share_code: Option<String>,
    #[serde(default)]
    pub rubric_criteria: Vec<RubricCriterion>,
    #[serde(default = "default_max_score_centi")]
    pub max_score_centi: i64,
    #[serde(default)]
    pub available_from: Option<String>,
    #[serde(default)]
    pub due_at: Option<String>,
    #[serde(default = "default_true_v25")]
    pub allow_late: bool,
    /// Empty means assigned to the whole class; non-empty restricts to specific student IDs.
    #[serde(default)]
    pub target_student_ids: Vec<String>,
    #[serde(default)]
    pub max_attempts: Option<u32>,
    #[serde(default)]
    pub lab_slug: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

fn default_max_score_centi() -> i64 {
    1000 // 10.00 pt
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ClassSubmissionStatus {
    #[default]
    InProgress,
    Submitted,
    Late,
    Graded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassSubmission {
    pub id: String,
    pub class_id: String,
    pub assignment_id: String,
    pub student_id: String,
    pub student_name: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<ClassAttachment>,
    #[serde(default)]
    pub media_ids: Vec<String>,
    #[serde(default)]
    pub status: ClassSubmissionStatus,
    #[serde(default)]
    pub score_centi: Option<i64>,
    #[serde(default = "default_max_score_centi")]
    pub max_score_centi: i64,
    #[serde(default)]
    pub ai_feedback: Option<String>,
    #[serde(default)]
    pub teacher_comment: Option<String>,
    #[serde(default)]
    pub graded_by: Option<String>,
    pub submitted_at: String,
    pub updated_at: String,
}

// =========================================================================
// 4. IN-APP NOTIFICATION CENTER
// =========================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum NotificationKind {
    #[default]
    Announcement,
    AssignmentNew,
    AssignmentGraded,
    AssignmentReminder,
    DeadlineSoon,
    ClassJoinApproved,
    ClassJoinRequest,
    CommunityInvite,
    CommunityDisbanded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationItem {
    pub id: String,
    pub user_id: String,
    pub kind: NotificationKind,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub link: Option<String>,
    #[serde(default)]
    pub is_read: bool,
    pub created_at: String,
}

// =========================================================================
// 5. SM-2 SPACED REPETITION
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Sm2ReviewItem {
    pub id: String,
    pub user_id: String,
    pub topic: String,
    pub concept: String,
    #[serde(default)]
    pub source_path_id: Option<String>,
    pub ease_factor: f64,
    pub interval_days: u32,
    pub repetitions: u32,
    pub next_review_at_ms: i64,
    #[serde(default)]
    pub last_quality: Option<u8>,
    pub updated_at: String,
}

/// Real SM-2 scheduling algorithm. Quality q in 0..=5.
pub fn compute_sm2_next(
    ease_factor: f64,
    interval_days: u32,
    repetitions: u32,
    quality: u8,
) -> (f64, u32, u32) {
    let q = quality.min(5) as f64;
    let new_ef = (ease_factor + (0.1 - (5.0 - q) * (0.08 + (5.0 - q) * 0.02))).max(1.3);
    if quality < 3 {
        return (((new_ef * 100.0).round()) / 100.0, 1, 0);
    }
    let new_reps = repetitions + 1;
    let new_interval = match new_reps {
        1 => 1,
        2 => 6,
        _ => ((interval_days.max(1) as f64) * new_ef).round().max(1.0) as u32,
    };
    (((new_ef * 100.0).round()) / 100.0, new_interval, new_reps)
}

// =========================================================================
// 6. INTERACTIVE LESSON STUDIO V2.0
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct QuickCheckQuestion {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub correct_index: usize,
    #[serde(default)]
    pub accepted_answer: String,
    #[serde(default)]
    pub question_kind: Option<String>,
    #[serde(default)]
    pub explanation: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum LessonBlock {
    MarkdownFormula {
        #[serde(default)]
        id: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        markdown: String,
        #[serde(default)]
        key_formulas: Vec<String>,
    },
    MindmapTree {
        #[serde(default)]
        id: String,
        #[serde(default)]
        title: Option<String>,
        root: crate::models::MindmapNode,
    },
    DataChart {
        #[serde(default)]
        id: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        chart_kind: String, // "bar" | "line" | "pie" | "function"
        #[serde(default)]
        config: serde_json::Value,
    },
    InteractiveModel {
        #[serde(default)]
        id: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        model_kind: String, // "2d_sim" | "3d_model" | "library_ref"
        #[serde(default)]
        library_slug: Option<String>,
        #[serde(default)]
        html_code: Option<String>,
        #[serde(default)]
        model_3d_config: Option<serde_json::Value>,
    },
    QuickCheck {
        #[serde(default)]
        id: String,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        questions: Vec<QuickCheckQuestion>,
    },
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct InteractiveLesson {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub author_id: String,
    #[serde(default)]
    pub author_name: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub blocks: Vec<LessonBlock>,
    #[serde(default)]
    pub assigned_class_ids: Vec<String>,
    #[serde(default)]
    pub published_library_id: Option<String>,
    #[serde(default)]
    pub anonymous_publish: bool,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

// =========================================================================
// 7. USER FEEDBACK / BUG REPORTS (ĐỘI NGŨ DNT)
// =========================================================================

fn default_feedback_status() -> String {
    "open".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FeedbackItem {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub user_name: String,
    #[serde(default)]
    pub category: String, // "bug" | "feature" | "content" | "ui" | "other"
    #[serde(default)]
    pub page_url: String,
    #[serde(default)]
    pub context_id: Option<String>,
    #[serde(default)]
    pub message: String,
    #[serde(default = "default_feedback_status")]
    pub status: String, // "open" | "in_progress" | "resolved" | "closed"
    #[serde(default)]
    pub admin_note: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: Option<String>,
}
