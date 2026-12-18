use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Role {
    Admin,
    Teacher,
    Student,
}

impl Role {
    pub fn as_str(&self) -> &'static str {
        match self {
            Role::Admin => "ADMIN",
            Role::Teacher => "TEACHER",
            Role::Student => "STUDENT",
        }
    }

    pub fn from_str_flex(s: &str) -> Option<Self> {
        match s.trim().to_ascii_uppercase().as_str() {
            "ADMIN" | "QUAN_TRI" | "QUẢN TRỊ" => Some(Role::Admin),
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
            created_at: u.created_at.clone(),
            updated_at: u.updated_at.clone(),
        }
    }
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
    pub student_ids: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

// =========================================================================
// QUESTIONS & EXAMS
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Question {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicQuestion {
    pub id: String,
    pub content: String,
    pub options: Vec<String>,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionBankItem {
    pub id: String,
    pub teacher_id: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub grade: String,
    pub content: String,
    pub options: Vec<String>,
    pub correct_index: usize,
    #[serde(default)]
    pub explanation: String,
    #[serde(default)]
    pub topic_tag: String,
    #[serde(default = "default_medium")]
    pub difficulty: String,
    #[serde(default)]
    pub image_url: Option<String>,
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
    pub creator_id: String,
    #[serde(default)]
    pub creator_name: String,
    #[serde(default)]
    pub class_id: Option<String>,
    pub share_code: String,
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
    #[serde(default = "default_max_attempts")]
    pub max_attempts: u32,
    #[serde(default = "default_true")]
    pub is_published: bool,
    #[serde(default)]
    pub questions: Vec<Question>,
    pub created_at: String,
    pub updated_at: String,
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
    pub created_at: mongodb::bson::DateTime,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnswerEntry {
    pub question_id: String,
    pub selected_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionTiming {
    pub question_id: String,
    pub time_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubmissionDetail {
    pub question_id: String,
    pub selected_index: Option<usize>,
    pub correct_index: usize,
    pub is_correct: bool,
    pub explanation: String,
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
    pub key_formulas: Vec<String>,
    #[serde(default)]
    pub virtual_lab_topic: Option<String>,
    #[serde(default)]
    pub virtual_lab_html: Option<String>,
    #[serde(default)]
    pub virtual_lab_source: Option<String>,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedLabItem {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub subject: String,
    pub grade: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub normalized_keywords: String,
    pub html_content: String,
    #[serde(default)]
    pub creator_id: Option<String>,
    #[serde(default)]
    pub creator_name: String,
    #[serde(default)]
    pub is_verified: bool,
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
    pub title: String,
    pub subject: String,
    pub grade: String,
    pub description: String,
    pub keywords: Vec<String>,
    pub normalized_keywords: String,
    pub is_verified: bool,
    pub usage_count: u64,
    pub upvotes: u64,
    pub flag_count: u64,
    pub creator_name: String,
    pub updated_at: String,
}

impl From<&SharedLabItem> for SharedLabManifestItem {
    fn from(item: &SharedLabItem) -> Self {
        Self {
            id: item.id.clone(),
            slug: item.slug.clone(),
            title: item.title.clone(),
            subject: item.subject.clone(),
            grade: item.grade.clone(),
            description: item.description.clone(),
            keywords: item.keywords.clone(),
            normalized_keywords: item.normalized_keywords.clone(),
            is_verified: item.is_verified,
            usage_count: item.usage_count,
            upvotes: item.upvotes,
            flag_count: item.flag_count,
            creator_name: item.creator_name.clone(),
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
