use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const DEFAULT_TRUE_FALSE_POINTS_CENTI: [i64; 5] = [0, 10, 25, 50, 100];

pub fn default_schema_v1() -> u32 {
    1
}

#[allow(dead_code)]
pub fn default_schema_v2() -> u32 {
    2
}

pub fn default_sm2_ease() -> f64 {
    2.5
}

pub fn default_tf_rule_centi() -> [i64; 5] {
    DEFAULT_TRUE_FALSE_POINTS_CENTI
}

pub fn default_true_v2() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum QuestionType {
    #[default]
    McqSingle,
    TrueFalseGroup,
    ShortAnswer,
    Essay,
}

impl QuestionType {
    pub fn default_section(self) -> ExamSection {
        match self {
            QuestionType::McqSingle => ExamSection::PartI,
            QuestionType::TrueFalseGroup => ExamSection::PartIi,
            QuestionType::ShortAnswer => ExamSection::PartIii,
            QuestionType::Essay => ExamSection::PartIv,
        }
    }

    pub fn default_points_centi(self) -> i64 {
        match self {
            QuestionType::McqSingle => 25,       // 0.25 pt
            QuestionType::TrueFalseGroup => 100, // 1.00 pt max (0/0.1/0.25/0.5/1.0)
            QuestionType::ShortAnswer => 50,     // 0.50 pt (configurable)
            QuestionType::Essay => 200,          // 2.00 pt (configurable)
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ExamSection {
    #[default]
    PartI,
    PartIi,
    PartIii,
    PartIv,
}

impl ExamSection {
    pub fn sort_order(self) -> u8 {
        match self {
            ExamSection::PartI => 1,
            ExamSection::PartIi => 2,
            ExamSection::PartIii => 3,
            ExamSection::PartIv => 4,
        }
    }

    pub fn label_vi(self) -> &'static str {
        match self {
            ExamSection::PartI => "Phần I — Trắc nghiệm nhiều lựa chọn",
            ExamSection::PartIi => "Phần II — Trắc nghiệm Đúng/Sai",
            ExamSection::PartIii => "Phần III — Trả lời ngắn",
            ExamSection::PartIv => "Phần IV — Tự luận",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CognitiveLevel {
    Remember,
    #[default]
    Understand,
    Apply,
    HighApply,
}

impl CognitiveLevel {
    pub fn from_difficulty(diff: &str) -> Self {
        match diff.trim().to_lowercase().as_str() {
            "easy" | "dễ" | "de" | "nhận biết" | "remember" | "nb" => CognitiveLevel::Remember,
            "hard" | "khó" | "kho" | "vận dụng" | "apply" | "vd" => CognitiveLevel::Apply,
            "high_apply" | "vận dụng cao" | "vdc" => CognitiveLevel::HighApply,
            _ => CognitiveLevel::Understand,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Visibility {
    Private,
    #[default]
    LinkOnly,
    ClassAssigned,
    PublicCommunity,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReviewPolicy {
    #[default]
    ImmediateFull,
    ScoreOnly,
    AfterDeadline,
    Disabled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum LeaderboardMode {
    #[default]
    BestAttempt,
    FirstAttempt,
    LatestAttempt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LeaderboardCriterion {
    Highest,
    First,
    Latest,
}

impl LeaderboardCriterion {
    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            LeaderboardCriterion::Highest => "highest",
            LeaderboardCriterion::First => "first",
            LeaderboardCriterion::Latest => "latest",
        }
    }

    pub fn from_legacy_mode(mode: LeaderboardMode) -> Self {
        match mode {
            LeaderboardMode::BestAttempt => LeaderboardCriterion::Highest,
            LeaderboardMode::FirstAttempt => LeaderboardCriterion::First,
            LeaderboardMode::LatestAttempt => LeaderboardCriterion::Latest,
        }
    }

    pub fn to_legacy_mode(self) -> LeaderboardMode {
        match self {
            LeaderboardCriterion::Highest => LeaderboardMode::BestAttempt,
            LeaderboardCriterion::First => LeaderboardMode::FirstAttempt,
            LeaderboardCriterion::Latest => LeaderboardMode::LatestAttempt,
        }
    }
}

pub fn default_priority_order() -> Vec<LeaderboardCriterion> {
    vec![
        LeaderboardCriterion::Highest,
        LeaderboardCriterion::First,
        LeaderboardCriterion::Latest,
    ]
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LeaderboardTieBreaker {
    #[default]
    DurationAsc,
    SubmittedAsc,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LeaderboardConfig {
    #[serde(default = "default_true_v2")]
    pub enabled: bool,
    #[serde(default = "default_priority_order")]
    pub priority_order: Vec<LeaderboardCriterion>,
    #[serde(default)]
    pub tie_breaker: LeaderboardTieBreaker,
}

impl Default for LeaderboardConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            priority_order: default_priority_order(),
            tie_breaker: LeaderboardTieBreaker::DurationAsc,
        }
    }
}

impl LeaderboardConfig {
    /// Ensures `priority_order` is always a duplicate-free permutation of all 3 metrics.
    pub fn normalized(mut self) -> Self {
        let mut out: Vec<LeaderboardCriterion> = Vec::with_capacity(3);
        for c in self.priority_order {
            if !out.contains(&c) {
                out.push(c);
            }
        }
        for c in default_priority_order() {
            if !out.contains(&c) {
                out.push(c);
            }
        }
        self.priority_order = out;
        self
    }

    pub fn from_legacy(mode: LeaderboardMode, public: bool) -> Self {
        let primary = LeaderboardCriterion::from_legacy_mode(mode);
        let mut order = vec![primary];
        for c in default_priority_order() {
            if c != primary {
                order.push(c);
            }
        }
        Self {
            enabled: public,
            priority_order: order,
            tie_breaker: LeaderboardTieBreaker::DurationAsc,
        }
    }

    pub fn primary_as_legacy_mode(&self) -> LeaderboardMode {
        self.priority_order
            .first()
            .copied()
            .map(LeaderboardCriterion::to_legacy_mode)
            .unwrap_or(LeaderboardMode::BestAttempt)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SubExamMode {
    #[default]
    Total,
    ByGroup,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ShuffleGroupsMode {
    #[default]
    None,
    All,
    BySet,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct GroupCountRule {
    pub group_id: String,
    #[serde(default)]
    pub count: usize,
}

fn default_sub_exam_total_score() -> f64 {
    10.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SubExamConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub mode: SubExamMode,
    #[serde(default)]
    pub question_count: usize,
    #[serde(default)]
    pub group_counts: Vec<GroupCountRule>,
    #[serde(default = "default_sub_exam_total_score")]
    pub total_score: f64,
    #[serde(default)]
    pub fixed_questions: bool,
    #[serde(default)]
    pub fixed_question_ids: Vec<String>,
    #[serde(default)]
    pub shuffle_groups: ShuffleGroupsMode,
    #[serde(default)]
    pub hide_group_titles: bool,
    #[serde(default)]
    pub restart_numbering_per_part: bool,
}

impl Default for SubExamConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            mode: SubExamMode::Total,
            question_count: 0,
            group_counts: Vec::new(),
            total_score: 10.0,
            fixed_questions: false,
            fixed_question_ids: Vec::new(),
            shuffle_groups: ShuffleGroupsMode::None,
            hide_group_titles: false,
            restart_numbering_per_part: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ExamMode {
    #[default]
    Exam,
    Practice,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GradingStatus {
    PendingAi,
    GradingAi,
    #[default]
    Graded,
    PendingManualReview,
    FailedAi,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GradedBy {
    #[default]
    Auto,
    Ai,
    Teacher,
    Hybrid,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScoringRule {
    /// Points in centi-points indexed by number of correct sub-items (0..=4).
    /// Default THPT 2025+: [0, 10, 25, 50, 100] -> 0 / 0.1 / 0.25 / 0.5 / 1.0
    #[serde(default = "default_tf_rule_centi")]
    pub true_false_points_centi: [i64; 5],
}

impl Default for ScoringRule {
    fn default() -> Self {
        Self {
            true_false_points_centi: DEFAULT_TRUE_FALSE_POINTS_CENTI,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TrueFalseSubItem {
    pub id: String,
    pub content: String,
    pub is_true: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PublicTrueFalseSubItem {
    pub id: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RubricCriterion {
    pub id: String,
    pub description: String,
    pub max_score_centi: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GraphParameter {
    pub name: String,
    pub min: f64,
    pub max: f64,
    pub step: f64,
    pub initial: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GraphPoint {
    pub label: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct InteractiveGraphSpec {
    #[serde(default)]
    pub title: Option<String>,
    pub expression: String,
    #[serde(default)]
    pub parameters: Vec<GraphParameter>,
    #[serde(default = "default_axis_range")]
    pub x_range: [f64; 2],
    #[serde(default = "default_axis_range")]
    pub y_range: [f64; 2],
    #[serde(default)]
    pub points: Vec<GraphPoint>,
}

fn default_axis_range() -> [f64; 2] {
    [-6.0, 6.0]
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AntiCheatConfig {
    #[serde(default = "default_true_v2")]
    pub enabled: bool,
    #[serde(default = "default_true_v2")]
    pub track_tab_switch: bool,
    #[serde(default = "default_true_v2")]
    pub track_blur: bool,
    #[serde(default)]
    pub require_fullscreen: bool,
    #[serde(default)]
    pub block_copy_context: bool,
    #[serde(default)]
    pub max_violations: Option<u32>,
    #[serde(default)]
    pub auto_submit_on_max: bool,
}

impl Default for AntiCheatConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            track_tab_switch: true,
            track_blur: true,
            require_fullscreen: false,
            block_copy_context: false,
            max_violations: None,
            auto_submit_on_max: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheatLogEntry {
    pub id: String,
    pub attempt_id: String,
    pub exam_id: String,
    #[serde(default)]
    pub student_id: Option<String>,
    #[serde(default)]
    pub student_name: String,
    pub event_type: String,
    #[serde(default)]
    pub detail: String,
    pub timestamp_ms: i64,
    pub timestamp_iso: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EssayCriterionScore {
    pub criterion_id: String,
    pub description: String,
    pub awarded_centi: i64,
    pub max_centi: i64,
    #[serde(default)]
    pub comment: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EssayGradingResult {
    #[serde(default)]
    pub status: GradingStatus,
    #[serde(default)]
    pub graded_by: GradedBy,
    #[serde(default)]
    pub awarded_score_centi: Option<i64>,
    #[serde(default)]
    pub max_score_centi: i64,
    #[serde(default)]
    pub criteria_breakdown: Vec<EssayCriterionScore>,
    #[serde(default)]
    pub strengths: Vec<String>,
    #[serde(default)]
    pub mistakes: Vec<String>,
    #[serde(default)]
    pub improvement_suggestions: Vec<String>,
    #[serde(default)]
    pub manual_override_score_centi: Option<i64>,
    #[serde(default)]
    pub teacher_comment: Option<String>,
    #[serde(default)]
    pub notice: Option<String>,
    #[serde(default)]
    pub graded_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SectionScoreSummary {
    pub section: ExamSection,
    pub label: String,
    pub score_centi: i64,
    pub max_score_centi: i64,
    pub correct_count: usize,
    pub total_questions: usize,
}

/// Immutable per-question snapshot saved when an exam attempt starts.
/// Server-side only; NEVER serialized directly to students before review is unlocked.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionSnapshot {
    pub id: String,
    pub section: ExamSection,
    pub question_type: QuestionType,
    pub content: String,
    pub options: Vec<String>,
    /// Maps display option index -> original option index
    pub option_order: Vec<usize>,
    pub correct_index: usize,
    #[serde(default)]
    pub pinned_option_indices: Vec<usize>,
    #[serde(default)]
    pub true_false_items: Vec<TrueFalseSubItem>,
    /// Maps display sub-item index -> original sub-item index
    #[serde(default)]
    pub sub_item_order: Vec<usize>,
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
    #[serde(default = "default_true_v2")]
    pub allow_essay_images: bool,
    pub points_centi: i64,
    #[serde(default)]
    pub scoring_rule: ScoringRule,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub hint: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
}

/// Non-expiring immutable snapshot stored in `attempt_snapshots`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttemptSnapshot {
    pub attempt_id: String,
    pub exam_id: String,
    pub schema_version: u32,
    #[serde(default)]
    pub sub_exam_code: Option<String>,
    #[serde(default)]
    pub exam_mode: ExamMode,
    #[serde(default)]
    pub review_policy: ReviewPolicy,
    #[serde(default)]
    pub available_to_ms: Option<i64>,
    #[serde(default)]
    pub scoring_rule: ScoringRule,
    #[serde(default)]
    pub section_order: Vec<ExamSection>,
    #[serde(default)]
    pub hide_group_titles: bool,
    #[serde(default)]
    pub restart_numbering_per_part: bool,
    #[serde(default)]
    pub total_score_centi: Option<i64>,
    pub questions: Vec<QuestionSnapshot>,
    pub created_at_ms: i64,
}

/// Stored extracted/uploaded media asset in MongoDB `exam_media` (with optional disk/Cloudinary backing).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamMedia {
    pub id: String,
    #[serde(default)]
    pub owner_id: Option<String>,
    pub mime_type: String,
    pub file_name: String,
    pub size_bytes: usize,
    #[serde(default)]
    pub data_base64: String,
    #[serde(default)]
    pub storage_path: Option<String>,
    #[serde(default)]
    pub external_url: Option<String>,
    pub created_at: String,
}

/// Structured question bank container (accessible to BOTH Teachers & Students).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionBank {
    pub id: String,
    pub owner_id: String,
    #[serde(default)]
    pub owner_name: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub share_slug: Option<String>,
    #[serde(default)]
    pub share_slug_normalized: Option<String>,
    #[serde(default = "default_true_v2")]
    pub allow_clone: bool,
    #[serde(default)]
    pub author_display: String,
    #[serde(default)]
    pub clone_count: u64,
    #[serde(default)]
    pub cloned_from_id: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// Matrix rule specifying how many questions to draw for a part & cognitive level.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MatrixRule {
    pub section: ExamSection,
    pub question_type: QuestionType,
    pub cognitive_level: Option<CognitiveLevel>,
    #[serde(default)]
    pub chapter: Option<String>,
    pub count: usize,
    pub points_centi: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExamMatrix {
    pub id: String,
    pub owner_id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub visibility: Visibility,
    #[serde(default)]
    pub share_slug: Option<String>,
    #[serde(default)]
    pub share_slug_normalized: Option<String>,
    #[serde(default = "default_true_v2")]
    pub allow_clone: bool,
    #[serde(default)]
    pub author_display: String,
    #[serde(default)]
    pub clone_count: u64,
    #[serde(default)]
    pub cloned_from_id: Option<String>,
    #[serde(default)]
    pub bank_ids: Vec<String>,
    #[serde(default)]
    pub source_exam_id: Option<String>,
    #[serde(default)]
    pub rules: Vec<MatrixRule>,
    #[serde(default = "default_true_v2")]
    pub shuffle_questions: bool,
    #[serde(default = "default_true_v2")]
    pub shuffle_options: bool,
    #[serde(default)]
    pub shuffle_true_false_items: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubExam {
    pub id: String,
    pub parent_exam_id: String,
    #[serde(default)]
    pub matrix_id: Option<String>,
    pub sub_exam_code: String,
    pub question_ids: Vec<String>,
    pub questions: Vec<crate::models::Question>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MistakeNotebookEntry {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub user_id: String,
    #[serde(default)]
    pub exam_id: String,
    #[serde(default)]
    pub exam_title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub question_id: String,
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub question_snapshot: crate::models::Question,
    #[serde(default)]
    pub question_image_url: Option<String>,
    #[serde(default)]
    pub options_snapshot: Vec<String>,
    #[serde(default)]
    pub correct_answer_display: String,
    #[serde(default)]
    pub user_wrong_answer_display: String,
    #[serde(default)]
    pub explanation_snapshot: String,
    #[serde(default)]
    pub last_user_answer_summary: String,
    #[serde(default)]
    pub last_score_centi: i64,
    #[serde(default)]
    pub max_score_centi: i64,
    #[serde(default)]
    pub wrong_count: u32,
    #[serde(default)]
    pub correct_streak: u32,
    #[serde(default)]
    pub last_wrong_at: String,
    #[serde(default)]
    pub next_review_at_ms: i64,
    #[serde(default = "default_sm2_ease")]
    pub sm2_ease_factor: f64,
    #[serde(default)]
    pub sm2_interval_days: u32,
    #[serde(default)]
    pub sm2_repetitions: u32,
    #[serde(default)]
    pub mastered: bool,
    #[serde(default)]
    pub is_public: bool,
    #[serde(default)]
    pub updated_at: String,
}

/// PII-free question snapshot inside a publicly shared mistake review deck.
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SharedMistakeQuestion {
    #[serde(default)]
    pub question_id: String,
    #[serde(default)]
    pub question_type: QuestionType,
    #[serde(default)]
    pub section: ExamSection,
    #[serde(default)]
    pub cognitive_level: CognitiveLevel,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default)]
    pub chapter: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub question_image_url: Option<String>,
    #[serde(default)]
    pub correct_answer_display: String,
    #[serde(default)]
    pub explanation_snapshot: String,
    #[serde(default)]
    pub question_snapshot: crate::models::Question,
}

/// Publicly shareable mistake review deck (strictly stripped of personal student answers & PII).
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SharedMistakeDeck {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub owner_id: String,
    #[serde(default)]
    pub author_display: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade_level: String,
    #[serde(default)]
    pub slug: String,
    #[serde(default)]
    pub slug_normalized: String,
    #[serde(default)]
    pub questions: Vec<SharedMistakeQuestion>,
    #[serde(default)]
    pub clone_count: u64,
    #[serde(default)]
    pub view_count: u64,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

/// Live exam proctor participant snapshot.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LiveParticipant {
    #[serde(default)]
    pub attempt_id: String,
    #[serde(default)]
    pub exam_id: String,
    #[serde(default)]
    pub student_id: Option<String>,
    #[serde(default)]
    pub student_name: String,
    #[serde(default)]
    pub class_name: String,
    #[serde(default)]
    pub status: String, // "online" | "away" | "submitted" | "disconnected"
    #[serde(default)]
    pub answered_count: usize,
    #[serde(default)]
    pub total_questions: usize,
    #[serde(default)]
    pub violation_count: u32,
    #[serde(default)]
    pub last_event: Option<String>,
    #[serde(default)]
    pub joined_at_ms: i64,
    #[serde(default)]
    pub last_seen_ms: i64,
}

/// Real-time event broadcast over the Live Proctor WebSocket hub.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProctorEvent {
    pub event_type: String, // "joined" | "heartbeat" | "progress" | "violation" | "submitted" | "disconnected" | "snapshot"
    pub exam_id: String,
    #[serde(default)]
    pub attempt_id: Option<String>,
    #[serde(default)]
    pub student_name: Option<String>,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub participant: Option<LiveParticipant>,
    #[serde(default)]
    pub participants: Option<Vec<LiveParticipant>>,
    pub timestamp_ms: i64,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionAnswerEcho {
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
