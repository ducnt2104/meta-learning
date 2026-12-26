use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fmt;

pub use crate::models_v2::*;
pub use crate::models_v25::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Role {
    #[serde(rename = "SUPER_ADMIN", alias = "SUPERADMIN")]
    SuperAdmin,
    Admin,
    Moderator,
    Teacher,
    Student,
}

impl Role {
    pub fn as_str(&self) -> &'static str {
        match self {
            Role::SuperAdmin => "SUPER_ADMIN",
            Role::Admin => "ADMIN",
            Role::Moderator => "MODERATOR",
            Role::Teacher => "TEACHER",
            Role::Student => "STUDENT",
        }
    }

    /// Strict 5-tier RBAC hierarchy: SuperAdmin (5) > Admin (4) > Moderator (3) > Teacher (2) > Student (1).
    pub fn rank(&self) -> u8 {
        match self {
            Role::SuperAdmin => 5,
            Role::Admin => 4,
            Role::Moderator => 3,
            Role::Teacher => 2,
            Role::Student => 1,
        }
    }

    pub fn is_super_admin(&self) -> bool {
        matches!(self, Role::SuperAdmin)
    }

    pub fn is_admin(&self) -> bool {
        matches!(self, Role::SuperAdmin | Role::Admin)
    }

    pub fn is_moderator(&self) -> bool {
        matches!(self, Role::SuperAdmin | Role::Admin | Role::Moderator)
    }

    pub fn is_teacher_or_above(&self) -> bool {
        self.rank() >= Role::Teacher.rank()
    }

    pub fn from_str_flex(s: &str) -> Option<Self> {
        match s.trim().to_ascii_uppercase().as_str() {
            "SUPER_ADMIN" | "SUPERADMIN" | "QUAN_TRI_CAP_CAO" => Some(Role::SuperAdmin),
            "ADMIN" | "QUAN_TRI" | "QUẢN TRỊ" => Some(Role::Admin),
            "MODERATOR" | "MOD" | "KIEM_DUYET" | "KIỂM DUYỆT" => Some(Role::Moderator),
            "TEACHER" | "GIÁO VIÊN" | "GIAO_VIEN" | "GV" => Some(Role::Teacher),
            "STUDENT" | "HỌC SINH" | "HOC_SINH" | "HS" => Some(Role::Student),
            _ => None,
        }
    }
}

impl fmt::Display for Role {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

// =========================================================================
// USERS
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub username: String,
    #[serde(default)]
    pub email: String,
    pub full_name: String,
    pub role: Role,
    pub password_hash: String,
    #[serde(default = "default_true")]
    pub is_active: bool,
    #[serde(default)]
    pub email_verified: bool,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub school_name: Option<String>,
    #[serde(default)]
    pub muted_until_ms: Option<i64>,
    #[serde(default)]
    pub dashboard_layout: Vec<String>,
    #[serde(default)]
    pub default_graphics_tier: Option<u8>,
    #[serde(default)]
    pub token_version: u32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPublic {
    pub id: String,
    pub username: String,
    pub email: String,
    pub full_name: String,
    pub role: Role,
    pub is_active: bool,
    #[serde(default)]
    pub email_verified: bool,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub school_name: Option<String>,
    #[serde(default)]
    pub muted_until_ms: Option<i64>,
    #[serde(default)]
    pub dashboard_layout: Vec<String>,
    #[serde(default)]
    pub default_graphics_tier: Option<u8>,
    pub created_at: String,
    pub updated_at: String,
}

impl From<User> for UserPublic {
    fn from(u: User) -> Self {
        Self {
            id: u.id,
            username: u.username,
            email: u.email,
            full_name: u.full_name,
            role: u.role,
            is_active: u.is_active,
            email_verified: u.email_verified,
            education_level: u.education_level,
            grade_level: u.grade_level,
            school_name: u.school_name,
            muted_until_ms: u.muted_until_ms,
            dashboard_layout: u.dashboard_layout,
            default_graphics_tier: u.default_graphics_tier,
            created_at: u.created_at,
            updated_at: u.updated_at,
        }
    }
}

impl From<&User> for UserPublic {
    fn from(u: &User) -> Self {
        Self {
            id: u.id.clone(),
            username: u.username.clone(),
            email: u.email.clone(),
            full_name: u.full_name.clone(),
            role: u.role,
            is_active: u.is_active,
            email_verified: u.email_verified,
            education_level: u.education_level.clone(),
            grade_level: u.grade_level.clone(),
            school_name: u.school_name.clone(),
            muted_until_ms: u.muted_until_ms,
            dashboard_layout: u.dashboard_layout.clone(),
            default_graphics_tier: u.default_graphics_tier,
            created_at: u.created_at.clone(),
            updated_at: u.updated_at.clone(),
        }
    }
}

fn default_otp_max_attempts() -> u32 {
    5
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailOtpDoc {
    pub id: String,
    pub email: String,
    pub purpose: String, // "register" | "reset_password"
    pub code_hash: String,
    #[serde(default)]
    pub attempts: u32,
    #[serde(default = "default_otp_max_attempts")]
    pub max_attempts: u32,
    #[serde(default)]
    pub consumed: bool,
    #[serde(default)]
    pub consumed_at: Option<String>,
    #[serde(default)]
    pub request_ip: String,
    pub created_at: mongodb::bson::DateTime,
    pub expires_at: mongodb::bson::DateTime,
}

// =========================================================================
// CLASSES
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Classroom {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub description: String,
    pub teacher_id: String,
    #[serde(default)]
    pub teacher_name: String,
    pub join_code: String,
    #[serde(default)]
    pub join_code_normalized: Option<String>,
    #[serde(default)]
    pub custom_slug: Option<String>,
    #[serde(default)]
    pub cover_image: Option<String>,
    #[serde(default)]
    pub theme_color: Option<String>,
    #[serde(default = "default_true")]
    pub show_leaderboard: bool,
    #[serde(default)]
    pub student_ids: Vec<String>,
    // Classroom LMS v2.5 (defaulted for 100% backward compatibility)
    #[serde(default)]
    pub school_year: String,
    #[serde(default)]
    pub join_mode: ClassJoinMode,
    #[serde(default)]
    pub co_teacher_ids: Vec<String>,
    #[serde(default)]
    pub pending_student_ids: Vec<String>,
    #[serde(default)]
    pub banned_student_ids: Vec<String>,
    // Phase 3 Public Community Hub & Disband (all defaulted for 100% backward compatibility)
    #[serde(default)]
    pub is_public: bool,
    #[serde(default)]
    pub is_disbanded: bool,
    #[serde(default)]
    pub disbanded_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

// =========================================================================
// QUESTIONS & EXAMS
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct ReadingPassage {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub question_indices: Vec<usize>,
}

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Question {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub passage_id: Option<String>,
    // Exam Engine v2 (all defaulted for 100% backward compatibility)
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub points_centi: Option<i64>,
    #[serde(default)]
    pub scoring_rule: Option<ScoringRule>,
    #[serde(default)]
    pub pinned_option_indices: Vec<usize>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub numeric_tolerance: Option<f64>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default)]
    pub sample_answer: Option<String>,
    #[serde(default)]
    pub rubric_criteria: Vec<RubricCriterion>,
    #[serde(default)]
    pub rounding_step_centi: Option<i64>,
    #[serde(default = "default_true")]
    pub allow_essay_images: bool,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub hint: String,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
    #[serde(default)]
    pub media_blocks: Vec<QuestionMediaBlock>,
    #[serde(default)]
    pub explanation_media_blocks: Vec<QuestionMediaBlock>,
}

impl Question {
    /// Respects `Some(0)` as 0 centi-points (unscored/diagnostic question);
    /// only falls back to question type default when `None` or negative.
    pub fn effective_points_centi(&self) -> i64 {
        self.points_centi
            .filter(|&p| p >= 0)
            .unwrap_or_else(|| self.question_type.default_points_centi())
    }

    pub fn effective_section(&self) -> ExamSection {
        match self.question_type {
            QuestionType::McqSingle => self.section,
            other => other.default_section(),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn mcq_simple(
        id: String,
        content: String,
        options: Vec<String>,
        correct_index: usize,
        explanation: String,
        topic_tag: String,
        difficulty: String,
        image_url: Option<String>,
    ) -> Self {
        let cognitive_level = CognitiveLevel::from_difficulty(&difficulty);
        Self {
            id,
            content,
            options,
            correct_index,
            explanation,
            topic_tag,
            difficulty,
            image_url,
            media_urls: Vec::new(),
            passage_id: None,
            question_type: QuestionType::McqSingle,
            section: ExamSection::PartI,
            points_centi: None,
            scoring_rule: None,
            pinned_option_indices: Vec::new(),
            true_false_items: Vec::new(),
            accepted_answers: Vec::new(),
            numeric_tolerance: None,
            unit: None,
            sample_answer: None,
            rubric_criteria: Vec::new(),
            rounding_step_centi: None,
            allow_essay_images: false,
            cognitive_level,
            chapter: String::new(),
            tags: Vec::new(),
            hint: String::new(),
            mermaid_diagram: None,
            interactive_graph: None,
            media_blocks: Vec::new(),
            explanation_media_blocks: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicQuestion {
    pub id: String,
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub passage_id: Option<String>,
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub points_centi: i64,
    #[serde(default)]
    pub true_false_items: Vec<PublicTrueFalseSubItem>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default = "default_true")]
    pub allow_essay_images: bool,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
    #[serde(default)]
    pub media_blocks: Vec<QuestionMediaBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionBankItem {
    pub id: String,
    #[serde(default)]
    pub bank_id: Option<String>,
    pub teacher_id: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub visibility: Visibility,
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub passage_id: Option<String>,
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub points_centi: Option<i64>,
    #[serde(default)]
    pub scoring_rule: Option<ScoringRule>,
    #[serde(default)]
    pub pinned_option_indices: Vec<usize>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub numeric_tolerance: Option<f64>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default)]
    pub sample_answer: Option<String>,
    #[serde(default)]
    pub rubric_criteria: Vec<RubricCriterion>,
    #[serde(default)]
    pub rounding_step_centi: Option<i64>,
    #[serde(default = "default_true")]
    pub allow_essay_images: bool,
    #[serde(default)]
    pub hint: String,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
    #[serde(default)]
    pub media_blocks: Vec<QuestionMediaBlock>,
    #[serde(default)]
    pub explanation_media_blocks: Vec<QuestionMediaBlock>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Exam {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub grade_level: String,
    pub creator_id: String,
    #[serde(default)]
    pub creator_name: String,
    #[serde(default)]
    pub class_id: Option<String>,
    #[serde(default)]
    pub class_ids: Vec<String>,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub rating_sum: u64,
    #[serde(default)]
    pub rating_count: u64,
    #[serde(default)]
    pub rating_avg: f64,
    #[serde(default)]
    pub bookmark_count: u64,
    #[serde(default)]
    pub deleted_at: Option<String>,
    #[serde(default)]
    pub deleted_by: Option<String>,
    pub share_code: String,
    #[serde(default)]
    pub share_code_normalized: Option<String>,
    #[serde(default)]
    pub custom_slug: Option<String>,
    #[serde(default = "default_true")]
    pub allow_clone: bool,
    #[serde(default = "default_duration")]
    pub duration_minutes: u32,
    #[serde(default = "default_true")]
    pub shuffle_questions: bool,
    #[serde(default = "default_true")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub require_login: bool,
    #[serde(default = "default_true")]
    pub show_result_immediately: bool,
    #[serde(default = "default_true")]
    pub ask_class_name: bool,
    /// 0 means Unlimited attempts.
    #[serde(default = "default_max_attempts")]
    pub max_attempts: u32,
    #[serde(default = "default_true")]
    pub is_published: bool,
    #[serde(default)]
    pub questions: Vec<Question>,
    #[serde(default)]
    pub passages: Vec<ReadingPassage>,
    #[serde(default)]
    pub organization: String,
    #[serde(default)]
    pub school_year: String,
    #[serde(default)]
    pub original_code: String,
    #[serde(default)]
    pub section_scores: std::collections::BTreeMap<String, f64>,
    // Exam Engine v2 fields
    #[serde(default = "default_schema_v1")]
    pub schema_version: u32,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub exam_mode: ExamMode,
    #[serde(default)]
    pub review_policy: ReviewPolicy,
    #[serde(default)]
    pub leaderboard_mode: LeaderboardMode,
    #[serde(default = "default_true")]
    pub leaderboard_public: bool,
    /// v2.6 Azota 3-metric priority leaderboard config (optional for legacy Mongo docs).
    #[serde(default)]
    pub leaderboard_config: Option<LeaderboardConfig>,
    /// v2.6 Azota random sub-exam & group shuffle config (optional for legacy Mongo docs).
    #[serde(default)]
    pub sub_exam_config: Option<SubExamConfig>,
    /// NEVER serialized into any JSON API response!
    #[serde(default, skip_serializing)]
    pub access_password_hash: Option<String>,
    #[serde(default)]
    pub available_from: Option<String>,
    #[serde(default)]
    pub available_to: Option<String>,
    #[serde(default)]
    pub anti_cheat_config: AntiCheatConfig,
    #[serde(default)]
    pub shuffle_true_false_items: bool,
    #[serde(default)]
    pub scoring_rule: ScoringRule,
    #[serde(default)]
    pub section_scoring: Option<SectionScoringConfig>,
    #[serde(default)]
    pub matrix_id: Option<String>,
    #[serde(default)]
    pub parent_exam_id: Option<String>,
    #[serde(default)]
    pub sub_exam_code: Option<String>,
    #[serde(default)]
    pub dynamic_matrix_enabled: bool,
    #[serde(default)]
    pub bounty_pool: Option<ExamBountyPool>,
    pub created_at: String,
    pub updated_at: String,
}

impl Exam {
    pub fn effective_leaderboard_config(&self) -> LeaderboardConfig {
        match self.leaderboard_config.clone() {
            Some(cfg) => cfg.normalized(),
            None => LeaderboardConfig::from_legacy(self.leaderboard_mode, self.leaderboard_public),
        }
    }

    pub fn effective_sub_exam_config(&self) -> SubExamConfig {
        self.sub_exam_config.clone().unwrap_or_default()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamAttempt {
    pub attempt_id: String,
    pub exam_id: String,
    pub share_code: String,
    #[serde(default)]
    pub student_id: Option<String>,
    #[serde(default)]
    pub guest_session_id: Option<String>,
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    pub question_order: Vec<usize>,
    pub option_orders: Vec<Vec<usize>>,
    pub started_at_ms: i64,
    pub expires_at_ms: i64,
    #[serde(default)]
    pub submitted: bool,
    #[serde(default)]
    pub exam_mode: ExamMode,
    #[serde(default)]
    pub sub_exam_code: Option<String>,
    #[serde(default)]
    pub snapshot_id: Option<String>,
    #[serde(default)]
    pub attempt_seed: String,
    #[serde(default)]
    pub draft_answers: Vec<AnswerEntry>,
    #[serde(default)]
    pub draft_timings: Vec<QuestionTiming>,
    #[serde(default)]
    pub draft_updated_at_ms: Option<i64>,
    #[serde(default)]
    pub cheat_violation_count: u32,
    pub created_at: mongodb::bson::DateTime,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnswerEntry {
    pub question_id: String,
    #[serde(default)]
    pub selected_index: Option<usize>,
    #[serde(default)]
    pub tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub short_answer: Option<String>,
    #[serde(default)]
    pub essay_text: Option<String>,
    #[serde(default)]
    pub essay_media_ids: Vec<String>,
}

impl AnswerEntry {
    pub fn mcq(question_id: String, selected_index: Option<usize>) -> Self {
        Self {
            question_id,
            selected_index,
            tf_answers: None,
            short_answer: None,
            essay_text: None,
            essay_media_ids: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionTiming {
    pub question_id: String,
    pub time_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubmissionDetail {
    pub question_id: String,
    #[serde(default)]
    pub selected_index: Option<usize>,
    #[serde(default)]
    pub correct_index: usize,
    #[serde(default)]
    pub is_correct: bool,
    #[serde(default)]
    pub explanation: String,
    // Exam Engine v2 rich details
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub awarded_points_centi: i64,
    #[serde(default)]
    pub max_points_centi: i64,
    #[serde(default)]
    pub tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub tf_correct_map: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub tf_correct_count: Option<usize>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    #[serde(default)]
    pub short_answer: Option<String>,
    #[serde(default)]
    pub accepted_answers: Vec<String>,
    #[serde(default)]
    pub essay_text: Option<String>,
    #[serde(default)]
    pub essay_media_ids: Vec<String>,
    #[serde(default)]
    pub sample_answer: Option<String>,
    #[serde(default)]
    pub essay_grading: Option<EssayGradingResult>,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
    #[serde(default)]
    pub media_blocks: Vec<QuestionMediaBlock>,
    #[serde(default)]
    pub explanation_media_blocks: Vec<QuestionMediaBlock>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Submission {
    pub id: String,
    pub exam_id: String,
    #[serde(default)]
    pub attempt_id: Option<String>,
    #[serde(default)]
    pub exam_title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub share_code: String,
    #[serde(default)]
    pub student_id: Option<String>,
    #[serde(default)]
    pub guest_session_id: Option<String>,
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub answers: Vec<AnswerEntry>,
    #[serde(default)]
    pub question_timings: Vec<QuestionTiming>,
    #[serde(default)]
    pub score: f64,
    #[serde(default)]
    pub correct_count: usize,
    #[serde(default)]
    pub total_questions: usize,
    #[serde(default)]
    pub time_spent_seconds: u64,
    #[serde(default)]
    pub tab_switch_count: u32,
    #[serde(default)]
    pub is_late: bool,
    #[serde(default)]
    pub client_id: Option<String>,
    #[serde(default)]
    pub submitted_at: String,
    // Exam Engine v2 fields
    #[serde(default = "default_schema_v1")]
    pub schema_version: u32,
    #[serde(default)]
    pub total_score_centi: Option<i64>,
    #[serde(default)]
    pub max_score_centi: Option<i64>,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub submitted_at_ms: i64,
    #[serde(default)]
    pub status: GradingStatus,
    #[serde(default)]
    pub graded_by: GradedBy,
    #[serde(default)]
    pub exam_mode: ExamMode,
    #[serde(default)]
    pub sub_exam_code: Option<String>,
    #[serde(default)]
    pub snapshot_id: Option<String>,
    /// v2.6 snapshot of exact question IDs the student received (immutable after submit).
    #[serde(default)]
    pub question_ids: Vec<String>,
    /// v2.6 snapshot of total possible score at submission time (e.g., 10.0).
    #[serde(default)]
    pub total_score_snapshot: Option<f64>,
    #[serde(default)]
    pub section_scores: Vec<SectionScoreSummary>,
    #[serde(default)]
    pub question_results: Vec<SubmissionDetail>,
    #[serde(default)]
    pub cheat_logs: Vec<CheatLogEntry>,
}

impl Submission {
    pub fn effective_score_centi(&self) -> i64 {
        self.total_score_centi
            .unwrap_or_else(|| (self.score * 100.0).round() as i64)
    }

    pub fn effective_duration_ms(&self) -> u64 {
        if self.duration_ms > 0 {
            self.duration_ms
        } else {
            self.time_spent_seconds.saturating_mul(1000)
        }
    }

    pub fn effective_submitted_at_ms(&self) -> i64 {
        if self.submitted_at_ms > 0 {
            self.submitted_at_ms
        } else {
            chrono::DateTime::parse_from_rfc3339(&self.submitted_at)
                .map(|dt| dt.timestamp_millis())
                .unwrap_or(0)
        }
    }
}

// =========================================================================
// LEARNING PATHS & DIAGNOSTIC
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticOptionMeta {
    pub text: String,
    #[serde(default)]
    pub misconception_tag: String,
    #[serde(default)]
    pub misconception_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub concept_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub option_diagnostics: Vec<DiagnosticOptionMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicDiagnosticQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub concept_tag: String,
    pub difficulty: String,
}

impl From<&DiagnosticQuestion> for PublicDiagnosticQuestion {
    fn from(q: &DiagnosticQuestion) -> Self {
        Self {
            id: q.id.clone(),
            content: q.content.clone(),
            options: q.options.clone(),
            concept_tag: q.concept_tag.clone(),
            difficulty: q.difficulty.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayerItem {
    pub concept: String,
    pub question_id: String,
    pub detail: String,
    #[serde(default)]
    pub time_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticReport {
    pub mastery_score: f64,
    pub correct_count: usize,
    pub total_questions: usize,
    pub summary: String,
    pub foundations: Vec<LayerItem>,
    pub gaps: Vec<LayerItem>,
    pub misconceptions: Vec<LayerItem>,
    pub guesses: Vec<LayerItem>,
    #[serde(default)]
    pub question_results: Vec<SubmissionDetail>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MiniCheckQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct MindmapNode {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub color_group: Option<String>,
    #[serde(default)]
    pub children: Vec<MindmapNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LearningModule {
    pub id: String,
    pub order: usize,
    pub title: String,
    pub objective: String,
    #[serde(default = "default_15")]
    pub estimated_minutes: u32,
    pub concept_tag: String,
    #[serde(default)]
    pub content_markdown: String,
    #[serde(default)]
    pub visual_mermaid: Option<String>,
    #[serde(default)]
    pub visual_svg: Option<String>,
    #[serde(default)]
    pub mindmap_tree: Option<MindmapNode>,
    #[serde(default)]
    pub key_formulas: Vec<String>,
    #[serde(default)]
    pub virtual_lab_topic: Option<String>,
    #[serde(default)]
    pub virtual_lab_html: Option<String>,
    #[serde(default)]
    pub virtual_lab_source: Option<String>,
    #[serde(default)]
    pub reused_from_library: bool,
    #[serde(default)]
    pub library_asset_id: Option<String>,
    #[serde(default)]
    pub match_score: Option<f64>,
    #[serde(default)]
    pub badge: Option<String>,
    #[serde(default)]
    pub lesson_source: Option<String>,
    #[serde(default)]
    pub lab_reused_from_library: bool,
    #[serde(default)]
    pub lab_library_asset_id: Option<String>,
    #[serde(default)]
    pub lab_match_score: Option<f64>,
    #[serde(default)]
    pub lab_badge: Option<String>,
    #[serde(default)]
    pub mini_check: Vec<MiniCheckQuestion>,
    #[serde(default)]
    pub completed: bool,
    #[serde(default)]
    pub completed_at: Option<String>,
    #[serde(default)]
    pub mini_check_score: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LearningPath {
    pub id: String,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub guest_session_id: Option<String>,
    pub topic: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub self_level: String,
    #[serde(default)]
    pub goal: String,
    #[serde(default)]
    pub source_excerpt: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub diagnostic_questions: Vec<DiagnosticQuestion>,
    #[serde(default)]
    pub diagnostic_report: Option<DiagnosticReport>,
    #[serde(default)]
    pub modules: Vec<LearningModule>,
    #[serde(default)]
    pub related_library_assets: Vec<RelatedLibraryAsset>,
    #[serde(default)]
    pub progress_percent: u32,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub client_id: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

// =========================================================================
// SHARED VIRTUAL LAB LIBRARY & AUDIT EVENTS (UPGRADE MODULE 2)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabFlagEntry {
    pub reason: String,
    #[serde(default)]
    pub reporter: String,
    pub created_at: String,
}

pub fn default_asset_type() -> String {
    "INTERACTIVE_LAB".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RelatedLibraryAsset {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub asset_type: String,
    pub subject: String,
    pub grade_level: String,
    pub score: f64,
    pub tier: String,
    pub is_verified: bool,
    pub usage_count: u64,
    pub upvotes: u64,
    #[serde(default)]
    pub badge: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedLabItem {
    pub id: String,
    pub slug: String,
    #[serde(default = "default_asset_type")]
    pub asset_type: String,
    pub title: String,
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub content_type: String,
    #[serde(default)]
    pub model_3d_config: Option<serde_json::Value>,
    #[serde(default)]
    pub mindmap_tree: Option<MindmapNode>,
    #[serde(default)]
    pub anonymous_author: bool,
    #[serde(default)]
    pub source_hash: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_normalized_keywords")]
    pub normalized_keywords: Vec<String>,
    #[serde(default)]
    pub content_markdown: Option<String>,
    #[serde(default)]
    pub html_content: String,
    #[serde(default)]
    pub lab_html_code: Option<String>,
    #[serde(default)]
    pub creator_id: Option<String>,
    #[serde(default)]
    pub creator_name: String,
    #[serde(default)]
    pub is_verified: bool,
    #[serde(default)]
    pub verified_by: Option<String>,
    #[serde(default)]
    pub is_hidden: bool,
    #[serde(default)]
    pub usage_count: u64,
    #[serde(default)]
    pub upvotes: u64,
    #[serde(default)]
    pub upvoted_by: Vec<String>,
    #[serde(default)]
    pub flag_count: u64,
    #[serde(default)]
    pub flags: Vec<LabFlagEntry>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedLabManifestItem {
    pub id: String,
    pub slug: String,
    pub asset_type: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub grade_level: String,
    #[serde(default)]
    pub education_level: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub content_type: String,
    #[serde(default)]
    pub anonymous_author: bool,
    pub description: String,
    pub keywords: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_normalized_keywords")]
    pub normalized_keywords: Vec<String>,
    pub is_verified: bool,
    pub verified_by: Option<String>,
    pub is_hidden: bool,
    pub usage_count: u64,
    pub upvotes: u64,
    #[serde(default)]
    pub upvoted: bool,
    #[serde(default)]
    pub can_delete: bool,
    #[serde(default)]
    pub is_completed: bool,
    #[serde(default)]
    pub quiz_passed: bool,
    pub flag_count: u64,
    pub creator_name: String,
    pub updated_at: String,
}

impl From<&SharedLabItem> for SharedLabManifestItem {
    fn from(item: &SharedLabItem) -> Self {
        let grade_level = if item.grade_level.trim().is_empty() {
            item.grade.clone()
        } else {
            item.grade_level.clone()
        };
        let grade = if item.grade.trim().is_empty() {
            grade_level.clone()
        } else {
            item.grade.clone()
        };
        let creator_name = if item.anonymous_author {
            "Đóng góp ẩn danh".to_string()
        } else {
            item.creator_name.clone()
        };
        Self {
            id: item.id.clone(),
            slug: item.slug.clone(),
            asset_type: if item.asset_type.trim().is_empty() {
                default_asset_type()
            } else {
                item.asset_type.clone()
            },
            title: item.title.clone(),
            subject: item.subject.clone(),
            grade,
            grade_level,
            education_level: item.education_level.clone(),
            chapter: item.chapter.clone(),
            content_type: item.content_type.clone(),
            anonymous_author: item.anonymous_author,
            description: item.description.clone(),
            keywords: item.keywords.clone(),
            normalized_keywords: item.normalized_keywords.clone(),
            is_verified: item.is_verified,
            verified_by: item.verified_by.clone(),
            is_hidden: item.is_hidden,
            usage_count: item.usage_count,
            upvotes: item.upvotes,
            upvoted: false,
            can_delete: false,
            is_completed: false,
            quiz_passed: false,
            flag_count: item.flag_count,
            creator_name,
            updated_at: item.updated_at.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEvent {
    pub kind: String,
    pub message: String,
    #[serde(default)]
    pub actor: Option<String>,
    pub timestamp: String,
}

pub fn default_true() -> bool {
    true
}

pub fn default_medium() -> String {
    "medium".to_string()
}

pub fn default_duration() -> u32 {
    45
}

pub fn default_max_attempts() -> u32 {
    3
}

pub fn default_15() -> u32 {
    15
}

pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339()
}

fn split_legacy_keywords(raw: &str) -> Vec<String> {
    raw.split(|c: char| c.is_whitespace() || c == ',' || c == ';')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

pub fn deserialize_normalized_keywords<'de, D>(deserializer: D) -> Result<Vec<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    struct NormalizedKeywordsVisitor;

    impl<'de> serde::de::Visitor<'de> for NormalizedKeywordsVisitor {
        type Value = Vec<String>;

        fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
            formatter.write_str("an array of keyword strings, a legacy space-separated string, or null")
        }

        fn visit_none<E>(self) -> Result<Self::Value, E> {
            Ok(Vec::new())
        }

        fn visit_unit<E>(self) -> Result<Self::Value, E> {
            Ok(Vec::new())
        }

        fn visit_str<E>(self, value: &str) -> Result<Self::Value, E> {
            Ok(split_legacy_keywords(value))
        }

        fn visit_string<E>(self, value: String) -> Result<Self::Value, E> {
            Ok(split_legacy_keywords(&value))
        }

        fn visit_seq<A>(self, mut seq: A) -> Result<Self::Value, A::Error>
        where
            A: serde::de::SeqAccess<'de>,
        {
            let mut out = Vec::new();
            while let Some(elem) = seq.next_element::<Option<String>>()? {
                if let Some(s) = elem {
                    let trimmed = s.trim();
                    if !trimmed.is_empty() {
                        out.push(trimmed.to_string());
                    }
                }
            }
            Ok(out)
        }
    }

    deserializer.deserialize_any(NormalizedKeywordsVisitor)
}

#[cfg(test)]
mod tests {
    use super::*;
    use mongodb::bson::{doc, from_document, to_bson, Bson};

    fn sample_manifest_json(kw_val: serde_json::Value) -> serde_json::Value {
        serde_json::json!({
            "id": "lib-1",
            "slug": "dinh-luat-om",
            "asset_type": "INTERACTIVE_LAB",
            "title": "Định luật Ôm",
            "subject": "Vật lí",
            "grade": "11",
            "grade_level": "11",
            "description": "Mô phỏng",
            "keywords": ["ohm"],
            "normalized_keywords": kw_val,
            "is_verified": true,
            "verified_by": "admin",
            "is_hidden": false,
            "usage_count": 10,
            "upvotes": 5,
            "flag_count": 0,
            "creator_name": "MetaLearn",
            "updated_at": "2026-01-01T00:00:00Z"
        })
    }

    #[test]
    fn normalized_keywords_deserializes_json_array_legacy_string_and_null() {
        let from_arr: SharedLabManifestItem = serde_json::from_value(sample_manifest_json(
            serde_json::json!(["dinh", "luat", "om", "  "]),
        ))
        .expect("array json");
        assert_eq!(from_arr.normalized_keywords, vec!["dinh", "luat", "om"]);
        let serialized = serde_json::to_value(&from_arr).expect("serialize");
        assert_eq!(
            serialized["normalized_keywords"],
            serde_json::json!(["dinh", "luat", "om"])
        );

        let from_str: SharedLabManifestItem = serde_json::from_value(sample_manifest_json(
            serde_json::json!("dinh luat om  mach dien"),
        ))
        .expect("legacy string json");
        assert_eq!(
            from_str.normalized_keywords,
            vec!["dinh", "luat", "om", "mach", "dien"]
        );

        let from_null: SharedLabManifestItem =
            serde_json::from_value(sample_manifest_json(serde_json::Value::Null))
                .expect("null json");
        assert!(from_null.normalized_keywords.is_empty());

        let mut missing = sample_manifest_json(serde_json::Value::Null);
        missing.as_object_mut().unwrap().remove("normalized_keywords");
        let from_missing: SharedLabManifestItem =
            serde_json::from_value(missing).expect("missing json");
        assert!(from_missing.normalized_keywords.is_empty());
    }

    #[test]
    fn normalized_keywords_deserializes_bson_array_and_legacy_string() {
        let base_doc = |kw: Bson| {
            doc! {
                "id": "lab-1",
                "slug": "parabol",
                "asset_type": "INTERACTIVE_LAB",
                "title": "Parabol",
                "subject": "Toán học",
                "grade": "10",
                "grade_level": "10",
                "description": "Đồ thị",
                "keywords": ["parabol"],
                "normalized_keywords": kw,
            }
        };

        let item_arr: SharedLabItem = from_document(base_doc(Bson::Array(vec![
            Bson::String("parabol".to_string()),
            Bson::String("ham so bac hai".to_string()),
            Bson::Null,
        ])))
        .expect("bson array");
        assert_eq!(item_arr.normalized_keywords, vec!["parabol", "ham so bac hai"]);
        assert!(matches!(
            to_bson(&item_arr.normalized_keywords).expect("to_bson"),
            Bson::Array(_)
        ));

        let item_str: SharedLabItem =
            from_document(base_doc(Bson::String("toan 10 parabol delta".to_string())))
                .expect("bson legacy string");
        assert_eq!(
            item_str.normalized_keywords,
            vec!["toan", "10", "parabol", "delta"]
        );

        let item_null: SharedLabItem = from_document(base_doc(Bson::Null)).expect("bson null");
        assert!(item_null.normalized_keywords.is_empty());

        let manifest_str: SharedLabManifestItem = from_document(doc! {
            "id": "lab-1",
            "slug": "parabol",
            "asset_type": "INTERACTIVE_LAB",
            "title": "Parabol",
            "subject": "Toán học",
            "grade": "10",
            "grade_level": "10",
            "description": "Đồ thị",
            "keywords": ["parabol"],
            "normalized_keywords": "parabol bac 2",
            "is_verified": true,
            "verified_by": "admin",
            "is_hidden": false,
            "usage_count": 1_i64,
            "upvotes": 2_i64,
            "flag_count": 0_i64,
            "creator_name": "MetaLearn",
            "updated_at": "2026-01-01T00:00:00Z"
        })
        .expect("manifest bson legacy string");
        assert_eq!(manifest_str.normalized_keywords, vec!["parabol", "bac", "2"]);
    }

    #[test]
    fn reading_passage_and_legacy_exam_without_new_fields_deserialize_cleanly() {
        // Legacy exam JSON missing passages, organization, school_year, original_code, passage_id, media_urls
        let legacy_exam_json = serde_json::json!({
            "id": "ex-legacy-1",
            "title": "Đề cũ",
            "creator_id": "u1",
            "share_code": "LEGACY01",
            "questions": [{
                "id": "q1",
                "content": "1 + 1 = ?",
                "options": ["1", "2", "3", "4"],
                "correct_index": 1
            }],
            "created_at": "2025-01-01T00:00:00Z",
            "updated_at": "2025-01-01T00:00:00Z"
        });
        let legacy_exam: Exam =
            serde_json::from_value(legacy_exam_json).expect("legacy exam must deserialize");
        assert!(legacy_exam.passages.is_empty());
        assert!(legacy_exam.organization.is_empty());
        assert!(legacy_exam.school_year.is_empty());
        assert!(legacy_exam.original_code.is_empty());
        assert_eq!(legacy_exam.questions[0].passage_id, None);
        assert!(legacy_exam.questions[0].media_urls.is_empty());

        // Rich exam with ReadingPassage round-trips cleanly
        let passage = ReadingPassage {
            id: "p1".to_string(),
            title: "Đọc đoạn văn và trả lời từ câu 1 đến câu 3".to_string(),
            content: "Nội dung đoạn văn đọc hiểu...".to_string(),
            media_urls: vec!["/api/media/img-1".to_string()],
            question_indices: vec![0, 1, 2],
        };
        let encoded = serde_json::to_value(&passage).expect("serialize passage");
        let decoded: ReadingPassage =
            serde_json::from_value(encoded).expect("deserialize passage");
        assert_eq!(decoded, passage);

        // Explicit JSON null for `correct_index` (e.g., Part II/III/IV or unresolved AST draft) defaults to 0 instead of HTTP 422
        let null_idx_q: Question = serde_json::from_value(serde_json::json!({
            "id": "q-short-1",
            "section": "PART_III",
            "question_type": "SHORT_ANSWER",
            "content": "Kết quả 2 + 3 = ?",
            "correct_index": null,
            "accepted_answers": ["5"]
        }))
        .expect("question with null correct_index should deserialize cleanly");
        assert_eq!(null_idx_q.correct_index, 0);
        assert_eq!(null_idx_q.accepted_answers, vec!["5"]);
    }
}
