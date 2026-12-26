use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const DEFAULT_TRUE_FALSE_POINTS_CENTI: [i64; 5] = [0, 10, 25, 50, 100];
pub const DEFAULT_TF_TIERS_MILLI: [i64; 5] = [0, 100, 250, 500, 1000];

pub fn default_tf_tiers_milli() -> [i64; 5] {
    DEFAULT_TF_TIERS_MILLI
}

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

pub fn default_jackpot_splits_pct() -> [i64; 3] {
    [100, 0, 0]
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum BountyPoolStatus {
    #[default]
    None,
    Active,
    Settling,
    Settled,
    Refunded,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BountyPayoutRecord {
    pub user_id: String,
    pub display_name: String,
    pub rank: usize,
    pub payout_type: String, // "TOP1_MILESTONE" | "FINAL_JACKPOT" | "CREATOR_REFUND"
    pub amount_mlc: i64,
    pub idempotency_key: String,
    pub paid_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExamBountyPool {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub total_funded: i64,
    #[serde(default)]
    pub remaining_balance: i64,
    #[serde(default)]
    pub status: BountyPoolStatus,
    /// Instant reward when a logged-in student reaches Rank #1 (0 = disabled).
    #[serde(default)]
    pub top1_milestone_reward: i64,
    /// Default true: each user can claim Top 1 milestone at most once per exam.
    #[serde(default = "default_true_v2")]
    pub one_time_per_user: bool,
    /// Final jackpot distribution percentages for Top 1 / Top 2 / Top 3 (must sum to 100 when enabled).
    #[serde(default = "default_jackpot_splits_pct")]
    pub jackpot_splits_pct: [i64; 3],
    #[serde(default)]
    pub funded_by: Option<String>,
    #[serde(default)]
    pub settled_at: Option<String>,
    #[serde(default)]
    pub settlement_summary: Vec<BountyPayoutRecord>,
}

impl Default for ExamBountyPool {
    fn default() -> Self {
        Self {
            enabled: false,
            total_funded: 0,
            remaining_balance: 0,
            status: BountyPoolStatus::None,
            top1_milestone_reward: 0,
            one_time_per_user: true,
            jackpot_splits_pct: default_jackpot_splits_pct(),
            funded_by: None,
            settled_at: None,
            settlement_summary: Vec::new(),
        }
    }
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
    #[serde(alias = "private")]
    Private,
    #[default]
    #[serde(alias = "UNLISTED", alias = "unlisted", alias = "link_only")]
    LinkOnly,
    #[serde(alias = "CLASSROOM", alias = "classroom", alias = "class_assigned")]
    ClassAssigned,
    #[serde(alias = "PUBLIC", alias = "public", alias = "public_community")]
    PublicCommunity,
}

impl Visibility {
    /// Parses canonical DB visibility names as well as Phase 4 UI aliases
    /// (`PUBLIC` -> `PUBLIC_COMMUNITY`, `UNLISTED` -> `LINK_ONLY`, `CLASSROOM` -> `CLASS_ASSIGNED`).
    pub fn parse_str(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_uppercase().as_str() {
            "PRIVATE" => Some(Visibility::Private),
            "LINK_ONLY" | "UNLISTED" => Some(Visibility::LinkOnly),
            "CLASS_ASSIGNED" | "CLASSROOM" => Some(Visibility::ClassAssigned),
            "PUBLIC_COMMUNITY" | "PUBLIC" => Some(Visibility::PublicCommunity),
            _ => None,
        }
    }

    /// Canonical string stored on disk in MongoDB (`exams.visibility`).
    pub fn as_db_str(self) -> &'static str {
        match self {
            Visibility::Private => "PRIVATE",
            Visibility::LinkOnly => "LINK_ONLY",
            Visibility::ClassAssigned => "CLASS_ASSIGNED",
            Visibility::PublicCommunity => "PUBLIC_COMMUNITY",
        }
    }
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

#[allow(clippy::enum_variant_names)]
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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SectionScoringMode {
    #[default]
    PerSectionTotal,
    PerQuestionByPart,
}

/// Exact fixed-point (millipoints, 1000 = 1.000 pt) section-based scoring contract shared with `wasm-core` & frontend.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SectionScoringConfig {
    #[serde(default)]
    pub mode: SectionScoringMode,
    #[serde(default)]
    pub section_totals_milli: HashMap<ExamSection, i64>,
    #[serde(default)]
    pub per_question_milli: HashMap<ExamSection, i64>,
    #[serde(default = "default_tf_tiers_milli")]
    pub tf_tiers_milli: [i64; 5],
}

impl Default for SectionScoringConfig {
    fn default() -> Self {
        Self {
            mode: SectionScoringMode::PerSectionTotal,
            section_totals_milli: HashMap::new(),
            per_question_milli: HashMap::new(),
            tf_tiers_milli: DEFAULT_TF_TIERS_MILLI,
        }
    }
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
    pub section_scoring: Option<SectionScoringConfig>,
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
            section_scoring: None,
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
    pub media_urls: Vec<String>,
    #[serde(default)]
    pub passage_id: Option<String>,
    #[serde(default)]
    pub mermaid_diagram: Option<String>,
    #[serde(default)]
    pub interactive_graph: Option<InteractiveGraphSpec>,
    #[serde(default)]
    pub media_blocks: Vec<QuestionMediaBlock>,
    #[serde(default)]
    pub explanation_media_blocks: Vec<QuestionMediaBlock>,
}

/// Non-expiring immutable snapshot stored in `attempt_snapshots`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttemptSnapshot {
    pub attempt_id: String,
    pub exam_id: String,
    pub schema_version: u32,
    #[serde(default)]
    pub attempt_seed: String,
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
    pub section_scoring: Option<SectionScoringConfig>,
    #[serde(default)]
    pub section_order: Vec<ExamSection>,
    #[serde(default)]
    pub hide_group_titles: bool,
    #[serde(default)]
    pub restart_numbering_per_part: bool,
    #[serde(default)]
    pub total_score_centi: Option<i64>,
    #[serde(default)]
    pub passages: Vec<crate::models::ReadingPassage>,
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

/// Per-statement immutable comparison for Part II True/False questions inside Mistake Notebook.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct TfStatementComparison {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub student_choice: Option<bool>,
    #[serde(default)]
    pub correct_is_true: bool,
    #[serde(default)]
    pub is_correct: bool,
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
    // v3.0 immutable structured student-answer snapshot & Part II statement diff
    #[serde(default)]
    pub student_selected_index: Option<usize>,
    #[serde(default)]
    pub student_tf_answers: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub tf_correct_map: Option<HashMap<String, bool>>,
    #[serde(default)]
    pub tf_sub_item_order: Vec<usize>,
    #[serde(default)]
    pub tf_comparisons: Vec<TfStatementComparison>,
    #[serde(default)]
    pub student_short_answer: Option<String>,
    #[serde(default)]
    pub student_essay_text: Option<String>,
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
    // v3.0 FSRS-5 spaced-repetition metadata
    #[serde(default)]
    pub fsrs_stability: Option<f64>,
    #[serde(default)]
    pub fsrs_difficulty: Option<f64>,
    #[serde(default)]
    pub fsrs_state: Option<String>,
    #[serde(default)]
    pub fsrs_reps: u32,
    #[serde(default)]
    pub fsrs_lapses: u32,
    #[serde(default)]
    pub fsrs_last_review_ms: Option<i64>,
    #[serde(default)]
    pub mastered: bool,
    #[serde(default)]
    pub is_public: bool,
    #[serde(default)]
    pub updated_at: String,
}

/// Builds ordered per-statement `[Bạn chọn]` vs `[Đáp án]` comparisons for Part II True/False questions.
pub fn build_tf_comparisons(
    items: &[TrueFalseSubItem],
    student_tf: Option<&HashMap<String, bool>>,
    sub_order: &[usize],
) -> Vec<TfStatementComparison> {
    if items.is_empty() {
        return Vec::new();
    }
    let ordered_indices: Vec<usize> = if sub_order.len() == items.len()
        && sub_order.iter().all(|&i| i < items.len())
    {
        sub_order.to_vec()
    } else {
        (0..items.len()).collect()
    };

    ordered_indices
        .into_iter()
        .enumerate()
        .map(|(display_idx, orig_idx)| {
            let item = &items[orig_idx];
            let label = if display_idx < 26 {
                ((b'a' + display_idx as u8) as char).to_string()
            } else {
                format!("{}", display_idx + 1)
            };
            let student_choice = student_tf.and_then(|m| m.get(&item.id).copied());
            let is_correct = student_choice == Some(item.is_true);
            TfStatementComparison {
                id: item.id.clone(),
                label,
                content: item.content.clone(),
                student_choice,
                correct_is_true: item.is_true,
                is_correct,
            }
        })
        .collect()
}

/// Gracefully reconstructs `tf_comparisons`, `tf_correct_map`, and `options_snapshot` for legacy docs on read.
pub fn hydrate_mistake_entry(mut entry: MistakeNotebookEntry) -> MistakeNotebookEntry {
    if entry.options_snapshot.is_empty() && !entry.question_snapshot.options.is_empty() {
        entry.options_snapshot = entry.question_snapshot.options.clone();
    }
    if entry.question_type == QuestionType::TrueFalseGroup
        && !entry.question_snapshot.true_false_items.is_empty()
    {
        if entry.tf_correct_map.is_none() {
            let cmap: HashMap<String, bool> = entry
                .question_snapshot
                .true_false_items
                .iter()
                .map(|it| (it.id.clone(), it.is_true))
                .collect();
            entry.tf_correct_map = Some(cmap);
        }
        if entry.tf_comparisons.is_empty() {
            entry.tf_comparisons = build_tf_comparisons(
                &entry.question_snapshot.true_false_items,
                entry.student_tf_answers.as_ref(),
                &entry.tf_sub_item_order,
            );
        }
    }
    entry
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

/// Visual media block embedded inside an Exam Question stem or Explanation (v3.0 Ultra Pillar 7).
/// Supports `"chart"` (Recharts/SVG), `"diagram"` (Mermaid.js), `"graph"` (2D math plot),
/// `"model3d"` (interactive rotatable 3D model), and `"image"` (lightbox zoomable image).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct QuestionMediaBlock {
    #[serde(default)]
    pub id: String,
    #[serde(rename = "type", alias = "kind")]
    pub block_type: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub caption: Option<String>,
    /// When `true`, exam-taking renderer locks answer/solution overlays while keeping zoom/rotate interactive.
    #[serde(default = "default_true_v2")]
    pub exam_safe: bool,
    #[serde(default)]
    pub config: serde_json::Value,
}

impl QuestionMediaBlock {
    /// Returns a student-safe clone for active exam taking (strips any solution/answer overlays).
    pub fn sanitized_for_exam_take(&self) -> Self {
        let mut out = self.clone();
        out.exam_safe = true;
        if let Some(obj) = out.config.as_object_mut() {
            obj.remove("answer_overlay");
            obj.remove("solution_steps");
            obj.remove("correct_highlights");
            obj.insert("exam_safe_mode".to_string(), serde_json::Value::Bool(true));
        }
        out
    }
}
