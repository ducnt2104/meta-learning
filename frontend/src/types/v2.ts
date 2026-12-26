export type QuestionType = 'MCQ_SINGLE' | 'TRUE_FALSE_GROUP' | 'SHORT_ANSWER' | 'ESSAY';
export type ExamSection = 'PART_I' | 'PART_II' | 'PART_III' | 'PART_IV';
export type CognitiveLevel = 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'HIGH_APPLY';
export type Visibility = 'PRIVATE' | 'LINK_ONLY' | 'CLASS_ASSIGNED' | 'PUBLIC_COMMUNITY';
export type ReviewPolicy = 'IMMEDIATE_FULL' | 'SCORE_ONLY' | 'AFTER_DEADLINE' | 'DISABLED';
export type LeaderboardMode = 'BEST_ATTEMPT' | 'FIRST_ATTEMPT' | 'LATEST_ATTEMPT';
export type LeaderboardCriterion = 'highest' | 'first' | 'latest';
export type LeaderboardTieBreaker = 'duration_asc' | 'submitted_asc';
export type SubExamMode = 'total' | 'by_group';
export type ShuffleGroupsMode = 'none' | 'all' | 'by_set';
export type EducationLevel = 'TIEU_HOC' | 'THCS' | 'THPT' | 'DAI_HOC' | 'TU_HOC';

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  TIEU_HOC: 'Tiểu học (Lớp 1–5)',
  THCS: 'THCS (Lớp 6–9)',
  THPT: 'THPT (Lớp 10–12)',
  DAI_HOC: 'Đại học / Cao đẳng',
  TU_HOC: 'Tự học / Bồi dưỡng',
};

export const GRADE_OPTIONS_BY_LEVEL: Record<EducationLevel, string[]> = {
  TIEU_HOC: ['Lớp 1', 'Lớp 2', 'Lớp 3', 'Lớp 4', 'Lớp 5'],
  THCS: ['Lớp 6', 'Lớp 7', 'Lớp 8', 'Lớp 9'],
  THPT: ['Lớp 10', 'Lớp 11', 'Lớp 12'],
  DAI_HOC: ['Năm 1', 'Năm 2', 'Năm 3', 'Năm 4', 'Sau đại học'],
  TU_HOC: ['Cơ bản', 'Nâng cao', 'Ôn thi chứng chỉ', 'Khác'],
};

export interface LeaderboardConfig {
  enabled: boolean;
  priority_order: LeaderboardCriterion[];
  tie_breaker: LeaderboardTieBreaker;
}

export const DEFAULT_PRIORITY_ORDER: LeaderboardCriterion[] = ['highest', 'first', 'latest'];

export const DEFAULT_LEADERBOARD_CONFIG: LeaderboardConfig = {
  enabled: true,
  priority_order: ['highest', 'first', 'latest'],
  tie_breaker: 'duration_asc',
};

export function normalizePriorityOrder(raw?: LeaderboardCriterion[]): LeaderboardCriterion[] {
  const out: LeaderboardCriterion[] = [];
  for (const c of raw || []) {
    if ((c === 'highest' || c === 'first' || c === 'latest') && !out.includes(c)) {
      out.push(c);
    }
  }
  for (const c of DEFAULT_PRIORITY_ORDER) {
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

export function legacyModeToLeaderboardConfig(
  mode?: LeaderboardMode,
  enabled = true
): LeaderboardConfig {
  const map: Record<LeaderboardMode, LeaderboardCriterion> = {
    BEST_ATTEMPT: 'highest',
    FIRST_ATTEMPT: 'first',
    LATEST_ATTEMPT: 'latest',
  };
  const primary = mode ? map[mode] || 'highest' : 'highest';
  return {
    enabled,
    priority_order: normalizePriorityOrder([primary]),
    tie_breaker: 'duration_asc',
  };
}

export function criterionToLegacyMode(c: LeaderboardCriterion): LeaderboardMode {
  if (c === 'first') return 'FIRST_ATTEMPT';
  if (c === 'latest') return 'LATEST_ATTEMPT';
  return 'BEST_ATTEMPT';
}

export interface GroupCountRule {
  group_id: ExamSection;
  count: number;
}

export type SectionScoringMode = 'per_section_total' | 'per_question_by_part';

export interface SectionScoringConfig {
  mode: SectionScoringMode;
  section_totals_milli: Partial<Record<ExamSection, number>>;
  per_question_milli: Partial<Record<ExamSection, number>>;
  tf_tiers_milli: [number, number, number, number, number];
}

export const DEFAULT_SECTION_SCORING_CONFIG: SectionScoringConfig = {
  mode: 'per_question_by_part',
  section_totals_milli: {
    PART_I: 4500,
    PART_II: 4000,
    PART_III: 1500,
    PART_IV: 0,
  },
  per_question_milli: {
    PART_I: 250,
    PART_II: 1000,
    PART_III: 250,
    PART_IV: 1000,
  },
  tf_tiers_milli: [0, 100, 250, 500, 1000],
};

export interface SubExamConfig {
  enabled: boolean;
  mode: SubExamMode;
  question_count: number;
  group_counts: GroupCountRule[];
  total_score: number;
  section_scoring?: SectionScoringConfig | null;
  fixed_questions: boolean;
  fixed_question_ids: string[];
  shuffle_groups: ShuffleGroupsMode;
  hide_group_titles: boolean;
  restart_numbering_per_part: boolean;
}

export const DEFAULT_SUB_EXAM_CONFIG: SubExamConfig = {
  enabled: false,
  mode: 'total',
  question_count: 0,
  group_counts: [],
  total_score: 10,
  fixed_questions: false,
  fixed_question_ids: [],
  shuffle_groups: 'none',
  hide_group_titles: false,
  restart_numbering_per_part: false,
};

export type ExamMode = 'EXAM' | 'PRACTICE';
export type GradingStatus = 'PENDING_AI' | 'GRADING_AI' | 'GRADED' | 'PENDING_MANUAL_REVIEW' | 'FAILED_AI';
export type GradedBy = 'AUTO' | 'AI' | 'TEACHER' | 'HYBRID';

export interface ScoringRule {
  true_false_points_centi: [number, number, number, number, number];
}

export const DEFAULT_SCORING_RULE: ScoringRule = {
  true_false_points_centi: [0, 10, 25, 50, 100],
};

export interface TrueFalseSubItem {
  id: string;
  content: string;
  is_true?: boolean;
}

export interface RubricCriterion {
  id: string;
  description: string;
  max_score_centi: number;
}

export interface GraphParameter {
  name: string;
  min: number;
  max: number;
  step: number;
  initial: number;
}

export interface GraphPoint {
  label: string;
  x: number;
  y: number;
}

export interface InteractiveGraphSpec {
  title?: string | null;
  expression: string;
  parameters: GraphParameter[];
  x_range: [number, number];
  y_range: [number, number];
  points: GraphPoint[];
}

export interface AntiCheatConfig {
  enabled: boolean;
  track_tab_switch: boolean;
  track_blur: boolean;
  require_fullscreen: boolean;
  block_copy_context: boolean;
  max_violations?: number | null;
  auto_submit_on_max: boolean;
}

export const DEFAULT_ANTI_CHEAT: AntiCheatConfig = {
  enabled: true,
  track_tab_switch: true,
  track_blur: true,
  require_fullscreen: false,
  block_copy_context: false,
  max_violations: null,
  auto_submit_on_max: false,
};

export interface CheatLogEntry {
  id: string;
  attempt_id: string;
  exam_id: string;
  student_id?: string | null;
  student_name: string;
  event_type: string;
  detail: string;
  timestamp_ms: number;
  timestamp_iso: string;
}

export interface EssayCriterionScore {
  criterion_id: string;
  description: string;
  awarded_centi: number;
  max_centi: number;
  comment: string;
}

export interface EssayGradingResult {
  status: GradingStatus;
  graded_by: GradedBy;
  awarded_score_centi?: number | null;
  max_score_centi: number;
  criteria_breakdown: EssayCriterionScore[];
  strengths: string[];
  mistakes: string[];
  improvement_suggestions: string[];
  manual_override_score_centi?: number | null;
  teacher_comment?: string | null;
  notice?: string | null;
  graded_at?: string | null;
}

export interface SectionScoreSummary {
  section: ExamSection;
  label: string;
  score_centi: number;
  max_score_centi: number;
  correct_count: number;
  total_questions: number;
}

export interface BreakdownEntry {
  label: string;
  score_centi: number;
  max_score_centi: number;
  percent: number;
  question_count: number;
}

export interface ExamLeaderboardEntry {
  rank: number;
  submission_id: string;
  student_id?: string | null;
  name: string;
  class_name: string;
  total_score_centi: number;
  max_score_centi: number;
  score: number;
  correct_count: number;
  total_questions: number;
  duration_ms: number;
  time_spent_seconds: number;
  submitted_at_ms: number;
  submitted_at: string;
  tab_switch_count: number;
  is_late: boolean;
  status: GradingStatus;
  sub_exam_code?: string | null;
  is_viewer: boolean;
  is_guest?: boolean;
  highest_score: number;
  highest_score_centi: number;
  highest_duration_seconds: number;
  highest_submitted_at: string;
  first_score: number;
  first_score_centi: number;
  first_duration_seconds: number;
  first_submitted_at: string;
  latest_score: number;
  latest_score_centi: number;
  latest_duration_seconds: number;
  latest_submitted_at: string;
  attempt_count: number;
}

export interface ExamLeaderboardResponse {
  mode: LeaderboardMode;
  enabled: boolean;
  priority_order: LeaderboardCriterion[];
  tie_breaker: LeaderboardTieBreaker;
  total_participants: number;
  viewer_rank?: number | null;
  entries: ExamLeaderboardEntry[];
  available_classes: string[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface ExtractedMediaRef {
  id: string;
  file_name: string;
  mime_type: string;
  url: string;
}

export interface ParsedQuestionWarning {
  question_number: number;
  section: ExamSection;
  message: string;
  severity: 'warning' | 'error' | string;
}

export interface ImportPreviewResult {
  questions: import('./index').Question[];
  confidence: number;
  warnings: string[];
  structured_warnings: ParsedQuestionWarning[];
  detected_answer_key_count: number;
  extracted_media_count: number;
  source: string;
  media_assets: ExtractedMediaRef[];
}

export interface QuestionBank {
  id: string;
  owner_id: string;
  owner_name: string;
  name: string;
  description: string;
  subject: string;
  grade: string;
  grade_level?: string;
  education_level?: EducationLevel | string;
  visibility: Visibility;
  share_slug?: string | null;
  allow_clone?: boolean;
  clone_count?: number;
  question_count?: number;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface MatrixRule {
  section: ExamSection;
  question_type: QuestionType;
  cognitive_level?: CognitiveLevel | null;
  chapter?: string | null;
  count: number;
  points_centi?: number | null;
}

export interface ExamMatrix {
  id: string;
  owner_id: string;
  owner_name?: string;
  author_display?: string;
  name: string;
  description: string;
  subject?: string;
  grade_level?: string;
  visibility?: Visibility;
  share_slug?: string | null;
  allow_clone?: boolean;
  clone_count?: number;
  bank_ids: string[];
  source_exam_id?: string | null;
  rules: MatrixRule[];
  shuffle_questions: boolean;
  shuffle_options: boolean;
  shuffle_true_false_items: boolean;
  created_at: string;
  updated_at: string;
}

export interface SubExam {
  id: string;
  parent_exam_id: string;
  matrix_id?: string | null;
  sub_exam_code: string;
  question_ids: string[];
  questions: import('./index').Question[];
  created_at: string;
}

export interface TfStatementComparison {
  id: string;
  label: string;
  content: string;
  student_answer?: boolean | null;
  correct_answer?: boolean | null;
  is_correct?: boolean;
}

export interface MistakeNotebookEntry {
  id: string;
  user_id: string;
  exam_id: string;
  exam_title: string;
  subject: string;
  question_id: string;
  question_type: QuestionType;
  section: ExamSection;
  cognitive_level: CognitiveLevel;
  topic_tag: string;
  chapter: string;
  /** Guard at runtime in case legacy records omit question_snapshot. */
  question_snapshot: import('./index').Question;
  last_user_answer_summary: string;
  last_score_centi: number;
  max_score_centi: number;
  wrong_count: number;
  correct_streak: number;
  last_wrong_at: string;
  next_review_at_ms: number;
  mastered: boolean;
  /** Immutable v3.0 student answer snapshot & per-statement Đúng/Sai diff */
  student_selected_index?: number | null;
  student_tf_answers?: Record<string, boolean> | null;
  tf_correct_map?: Record<string, boolean> | null;
  tf_sub_item_order?: number[];
  tf_comparisons?: TfStatementComparison[];
  student_short_answer?: string | null;
  student_essay_text?: string | null;
  fsrs_stability?: number | null;
  fsrs_difficulty?: number | null;
  fsrs_state?: string | null;
  fsrs_reps?: number | null;
  fsrs_lapses?: number | null;
  fsrs_last_review_ms?: number | null;
}

export interface AttemptAnswerState {
  mcq: Record<string, number>;
  tf: Record<string, Record<string, boolean>>;
  short: Record<string, string>;
  essayText: Record<string, string>;
  essayMedia: Record<string, Array<{ id: string; url: string; file_name?: string }>>;
}

// ============================================================
// MetaLearn AI v2.0 Production Ultra Contracts
// ============================================================

export type OtpPurpose = 'register' | 'reset_password';

export interface RequestOtpPayload {
  email: string;
  purpose: OtpPurpose;
}

export interface RequestOtpResponse {
  sent: boolean;
  expires_in_seconds: number;
  cooldown_seconds: number;
  message?: string;
}

export interface RegisterV2Payload {
  username: string;
  password: string;
  full_name: string;
  email: string;
  otp_code?: string;
  role?: 'STUDENT' | 'TEACHER';
  education_level?: EducationLevel;
  grade_level?: string;
  school_name?: string;
}

export interface ResetPasswordPayload {
  email: string;
  otp_code: string;
  new_password: string;
}

export interface UpdateProfilePayload {
  full_name?: string;
  education_level?: EducationLevel;
  grade_level?: string;
  school_name?: string;
  default_graphics_tier?: number;
}

export interface CodeAvailabilityResponse {
  available: boolean;
  normalized: string;
  suggestions: string[];
}

export interface ExamParseV2Metadata {
  title?: string;
  description?: string;
  subject?: string;
  education_level?: EducationLevel | string;
  grade_level?: string;
  custom_slug?: string;
  duration_minutes?: number;
  mode?: ExamMode;
  review_policy?: ReviewPolicy;
  sub_exam_config?: SubExamConfig | null;
}

export interface ExamParseV2Response {
  metadata: ExamParseV2Metadata;
  questions: import('./index').Question[];
  warnings: string[];
  extracted_media_count: number;
  missing_fields: string[];
  media_assets?: ExtractedMediaRef[];
}

export interface ExamAiEnrichResponse {
  metadata: ExamParseV2Metadata;
  questions: import('./index').Question[];
  enriched_fields: string[];
}

export interface ExplainQuestionPayload {
  exam_id?: string;
  submission_id?: string;
  question_id?: string;
  question_content: string;
  question_type?: QuestionType;
  options?: string[];
  statements?: TrueFalseSubItem[];
  selected_index?: number | null;
  correct_index?: number | null;
  selected_statements?: Record<string, boolean> | null;
  tf_answers?: Record<string, boolean> | null;
  user_short_answer?: string | null;
  accepted_answers?: string[];
  essay_text?: string | null;
  sample_answer?: string | null;
  user_answer?: unknown;
  correct_answer?: unknown;
  subject?: string;
  grade_level?: string;
}

export interface ExplainQuestionResponse {
  explanation?: string;
  explanation_markdown?: string;
  source?: string;
  key_takeaway?: string;
  cached?: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface PublicBankDetail {
  bank: QuestionBank;
  questions: import('./index').Question[];
}

export interface MistakeListResponse {
  items: MistakeNotebookEntry[];
  total: number;
  due_today: number;
  mastered_count: number;
  page: number;
  limit: number;
}

export interface ShareMistakeDeckPayload {
  title: string;
  description?: string;
  subject?: string;
  custom_slug?: string;
  mistake_ids?: string[];
}

export interface SharedMistakeQuestion {
  question_id: string;
  question_type?: QuestionType;
  section?: ExamSection;
  cognitive_level?: CognitiveLevel;
  topic_tag?: string;
  chapter?: string;
  content: string;
  options: string[];
  question_image_url?: string | null;
  correct_answer_display?: string;
  explanation_snapshot?: string;
  question_snapshot?: import('./index').Question;
}

export interface SharedMistakeDeck {
  id: string;
  slug: string;
  title: string;
  description?: string;
  subject?: string;
  grade_level?: string;
  author_display?: string;
  creator_display?: string;
  question_count?: number;
  questions?: Array<import('./index').Question & Partial<SharedMistakeQuestion>>;
  clone_count?: number;
  view_count?: number;
  created_at: string;
  updated_at?: string;
}

export type PublicMistakeDeck = SharedMistakeDeck;

export interface CreateManualMistakePayload {
  subject?: string;
  topic?: string;
  topic_tag?: string;
  chapter?: string;
  question_content: string;
  question_image_url?: string | null;
  correct_answer_display?: string;
  explanation_snapshot?: string;
  question_snapshot?: Partial<import('./index').Question>;
}

export interface MindmapNode {
  id: string;
  label: string;
  summary?: string;
  color_group?: string;
  children: MindmapNode[];
}

export interface SocraticHintPayload {
  question_content: string;
  options?: string[];
  subject?: string;
  grade_level?: string;
  hint_step: 1 | 2 | 3;
}

export interface SocraticHintResponse {
  hint: string;
  step: number;
  has_next_step: boolean;
}

export interface PhotoToStudyResponse {
  extracted_latex: string;
  explanation_markdown: string;
  key_concepts: string[];
  suggested_mistake_snapshot?: Partial<import('./index').Question> | null;
}

export interface StudentSearchHit {
  id: string;
  username: string;
  full_name: string;
  email_masked: string;
  grade_level?: string;
}

export interface AddStudentResponse {
  ok?: boolean;
  added?: boolean;
  invited?: boolean;
  student?: StudentSearchHit;
  request?: import('./community').MembershipRequestDoc;
  message?: string;
}

export interface ImportStudentsFileResponse {
  imported_count: number;
  invited_count?: number;
  skipped: number;
  skipped_count?: number;
  skipped_details?: Array<{ row?: number; identifier?: string; reason?: string }>;
  students: StudentSearchHit[];
}

export interface LessonBlock {
  id: string;
  type: 'markdown' | 'formula' | 'mindmap' | 'lab_embed' | 'callout' | 'quiz';
  title?: string;
  content: string;
  mindmap_tree?: MindmapNode | null;
  lab_id?: string | null;
}

export interface InteractiveLesson {
  id: string;
  owner_id: string;
  owner_name?: string;
  title: string;
  summary?: string;
  subject: string;
  education_level?: EducationLevel | string;
  grade_level?: string;
  chapter?: string;
  content_markdown?: string;
  blocks?: LessonBlock[];
  mindmap_tree?: MindmapNode | null;
  assigned_class_ids?: string[];
  published_library_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateLessonPayload {
  title: string;
  summary?: string;
  subject: string;
  education_level?: EducationLevel | string;
  grade_level?: string;
  chapter?: string;
  content_markdown?: string;
  blocks?: LessonBlock[];
  mindmap_tree?: MindmapNode | null;
}

export type FeedbackCategory = 'bug' | 'feature' | 'content' | 'ui' | 'other';
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface FeedbackItem {
  id: string;
  user_id?: string | null;
  user_name?: string | null;
  user_email?: string | null;
  category: FeedbackCategory | string;
  page_url: string;
  context_id?: string | null;
  message: string;
  status: FeedbackStatus;
  admin_note?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CreateFeedbackPayload {
  category: FeedbackCategory;
  page_url: string;
  context_id?: string;
  message: string;
}

export interface UpdateFeedbackPayload {
  status: FeedbackStatus;
  admin_note?: string;
}

export type LiveParticipantStatus = 'online' | 'away' | 'submitted' | 'disconnected';

export interface LiveParticipant {
  attempt_id: string;
  exam_id?: string;
  student_id?: string | null;
  student_name: string;
  class_name?: string;
  status: LiveParticipantStatus | 'ACTIVE' | 'IDLE' | 'SUBMITTED' | 'DISCONNECTED' | string;
  answered_count: number;
  total_questions: number;
  violation_count: number;
  last_event?: string | null;
  joined_at_ms?: number;
  last_seen_ms?: number;
  updated_at_ms?: number;
}

export type ProctorParticipant = LiveParticipant;

export type ProctorEventType =
  | 'snapshot'
  | 'joined'
  | 'heartbeat'
  | 'progress'
  | 'violation'
  | 'submitted'
  | 'disconnected';

export interface ProctorEvent {
  event_type?: ProctorEventType | string;
  /** Legacy alias kept for graceful fallback */
  type?: 'snapshot' | 'join' | 'progress' | 'violation' | 'submit' | 'leave' | string;
  exam_id?: string;
  attempt_id?: string | null;
  student_name?: string | null;
  participant?: LiveParticipant | null;
  participants?: LiveParticipant[] | null;
  detail?: string | null;
  timestamp_ms?: number;
}

export const SECTION_LABELS: Record<ExamSection, string> = {
  PART_I: 'Phần I — Trắc nghiệm nhiều lựa chọn',
  PART_II: 'Phần II — Trắc nghiệm Đúng/Sai',
  PART_III: 'Phần III — Trả lời ngắn',
  PART_IV: 'Phần IV — Tự luận',
};

export const SECTION_SHORT_LABELS: Record<ExamSection, string> = {
  PART_I: 'Phần I',
  PART_II: 'Phần II',
  PART_III: 'Phần III',
  PART_IV: 'Phần IV',
};

export const COGNITIVE_LABELS: Record<CognitiveLevel, string> = {
  REMEMBER: 'Nhận biết',
  UNDERSTAND: 'Thông hiểu',
  APPLY: 'Vận dụng',
  HIGH_APPLY: 'Vận dụng cao',
};

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  PRIVATE: 'Riêng tư (Tự luyện)',
  LINK_ONLY: 'Chỉ người có link / mã phòng',
  CLASS_ASSIGNED: 'Giao cho lớp học',
  PUBLIC_COMMUNITY: 'Công khai cộng đồng',
};

export const REVIEW_POLICY_LABELS: Record<ReviewPolicy, string> = {
  IMMEDIATE_FULL: 'Xem đầy đủ điểm, đáp án & lời giải ngay',
  SCORE_ONLY: 'Chỉ xem tổng điểm & phân tích phần',
  AFTER_DEADLINE: 'Chỉ mở đáp án sau giờ đóng đề',
  DISABLED: 'Không cho xem lại',
};

export const LEADERBOARD_MODE_LABELS: Record<LeaderboardMode, string> = {
  BEST_ATTEMPT: 'Lượt điểm cao nhất',
  FIRST_ATTEMPT: 'Lượt đầu tiên',
  LATEST_ATTEMPT: 'Lượt gần nhất',
};

export const LEADERBOARD_CRITERION_LABELS: Record<LeaderboardCriterion, string> = {
  highest: 'Cao nhất',
  first: 'Đầu tiên',
  latest: 'Gần nhất',
};

export const LEADERBOARD_TIE_BREAKER_LABELS: Record<LeaderboardTieBreaker, string> = {
  duration_asc: 'Thời gian làm ngắn hơn',
  submitted_asc: 'Nộp bài sớm hơn',
};

export const SHUFFLE_GROUPS_LABELS: Record<ShuffleGroupsMode, string> = {
  none: 'Không đảo',
  all: 'Đảo tất cả các nhóm',
  by_set: 'Đảo theo bộ nhóm',
};

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: 'Báo lỗi',
  feature: 'Đề xuất tính năng',
  ui: 'Giao diện & Trải nghiệm',
  content: 'Nội dung học liệu / đề thi',
  other: 'Khác',
};

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  open: 'Mới tiếp nhận',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  closed: 'Đã đóng',
};

export function formatCenti(centi: number | null | undefined): string {
  if (centi === null || centi === undefined) return '—';
  return (centi / 100).toFixed(2).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m));
}

// ============================================================
// MetaLearn AI v3.0 Ultra — Economy, Wallet, Ledger & Outbox
// ============================================================

export type ShopCategoryId =
  | 'titles'
  | 'badges'
  | 'ui_effects'
  | 'sound_packs'
  | 'backgrounds'
  | 'task_effects'
  | 'cursor_trails'
  | 'click_effects'
  | 'avatars'
  | 'avatar_frames';

export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type CoinRewardReason =
  | 'onboarding_complete'
  | 'handbook_chapter_first'
  | 'handbook_chapter_read'
  | 'daily_checkin'
  | 'complete_module'
  | 'exam_submit'
  | 'exam_high_score'
  | 'practice_combo'
  | 'mistake_review'
  | 'pomodoro_complete'
  | 'create_content'
  | 'lab_challenge'
  | 'milestone_claim';

export interface CoinRewardRule {
  reason: CoinRewardReason;
  baseAmount: number;
  maxCount: number;
  isLifetimeCap: boolean;
  label: string;
}

export const COIN_REWARD_RULES: Record<CoinRewardReason, CoinRewardRule> = {
  onboarding_complete: {
    reason: 'onboarding_complete',
    baseAmount: 100,
    maxCount: 1,
    isLifetimeCap: true,
    label: 'Hoàn thành hướng dẫn khởi đầu',
  },
  handbook_chapter_first: {
    reason: 'handbook_chapter_first',
    baseAmount: 40,
    maxCount: 1,
    isLifetimeCap: true,
    label: 'Đọc chương Sổ tay đầu tiên',
  },
  handbook_chapter_read: {
    reason: 'handbook_chapter_read',
    baseAmount: 15,
    maxCount: 5,
    isLifetimeCap: true,
    label: 'Đọc hoàn thành chương Sổ tay',
  },
  daily_checkin: {
    reason: 'daily_checkin',
    baseAmount: 20,
    maxCount: 1,
    isLifetimeCap: false,
    label: 'Điểm danh mỗi ngày',
  },
  complete_module: {
    reason: 'complete_module',
    baseAmount: 50,
    maxCount: 10,
    isLifetimeCap: false,
    label: 'Hoàn thành học phần lộ trình',
  },
  exam_submit: {
    reason: 'exam_submit',
    baseAmount: 30,
    maxCount: 10,
    isLifetimeCap: false,
    label: 'Hoàn thành bài kiểm tra',
  },
  exam_high_score: {
    reason: 'exam_high_score',
    baseAmount: 40,
    maxCount: 10,
    isLifetimeCap: false,
    label: 'Đạt điểm cao bài kiểm tra (≥80%)',
  },
  practice_combo: {
    reason: 'practice_combo',
    baseAmount: 15,
    maxCount: 15,
    isLifetimeCap: false,
    label: 'Chuỗi trả lời đúng luyện tập',
  },
  mistake_review: {
    reason: 'mistake_review',
    baseAmount: 15,
    maxCount: 20,
    isLifetimeCap: false,
    label: 'Ôn tập Sổ tay lỗi sai',
  },
  pomodoro_complete: {
    reason: 'pomodoro_complete',
    baseAmount: 25,
    maxCount: 12,
    isLifetimeCap: false,
    label: 'Hoàn thành phiên tập trung',
  },
  create_content: {
    reason: 'create_content',
    baseAmount: 35,
    maxCount: 6,
    isLifetimeCap: false,
    label: 'Tạo học liệu / đề thi mới',
  },
  lab_challenge: {
    reason: 'lab_challenge',
    baseAmount: 25,
    maxCount: 10,
    isLifetimeCap: false,
    label: 'Vượt thử thách nhanh 1 phút trong mô phỏng',
  },
  milestone_claim: {
    reason: 'milestone_claim',
    baseAmount: 50,
    maxCount: 50,
    isLifetimeCap: true,
    label: 'Nhận thưởng cột mốc thành tích',
  },
};

export function computeStreakMultiplier(streak: number): number {
  if (streak >= 14) return 2.5;
  if (streak >= 7) return 2.0;
  if (streak >= 5) return 1.5;
  if (streak >= 3) return 1.2;
  return 1.0;
}

export interface EquippedLoadout {
  title?: string | null;
  badge?: string | null;
  ui_effect?: string | null;
  sound_pack?: string | null;
  background?: string | null;
  task_effect?: string | null;
  cursor_trail?: string | null;
  click_effect?: string | null;
  avatar?: string | null;
  avatar_frame?: string | null;
  theme?: string | null;
  custom_avatar_url?: string | null;
  /** v3.0+ extended personalization & companion slots */
  banner?: string | null;
  chat_bubble?: string | null;
  stickers?: string[];
  pet_id?: string | null;
  bgm_pack?: string | null;
  animated_theme?: string | null;
}

export interface StudyPetState {
  pet_id: string;
  name?: string;
  stage: number;
  xp: number;
  mood?: string;
  last_fed_ms?: number;
}

export interface CustomAudioTrack {
  id: string;
  title: string;
  url: string;
  kind?: 'direct' | 'embed';
}

export interface AudioPrefs {
  sfx_volume: number;
  bgm_volume: number;
  custom_volume: number;
  muted?: boolean;
  active_bgm_pack?: string | null;
  playlists?: CustomAudioTrack[];
}

export interface LoadoutPreset {
  id: string;
  name: string;
  equipped: EquippedLoadout;
  created_at: string;
}

export interface UserWallet {
  id?: string;
  user_id?: string;
  balance: number;
  total_earned: number;
  /** Ngọc Tri Thức (MLG — rare non-farmable achievement crystal) */
  mlg_balance?: number;
  mlg_total_earned?: number;
  exp?: number;
  daily_streak: number;
  last_checkin_date?: string | null;
  owned_items: string[];
  equipped: EquippedLoadout;
  exam_equipped?: import('./index').ExamEquippedLoadout;
  presets: LoadoutPreset[];
  onboarding_completed_v1: boolean;
  read_handbook_chapters: string[];
  claimed_milestones: string[];
  daily_caps_date?: string;
  daily_caps_used: Record<string, number>;
  daily_mlc_earned?: number;
  daily_target_counts?: Record<string, number>;
  cosmetic_tiers?: Record<string, number>;
  arena_tickets?: number;
  streak_freezes?: number;
  ai_pro_credits?: number;
  schema_version?: number;
  version: number;
  updated_at_ms: number;
  created_at?: string;
  updated_at?: string;
}

export interface QuestionMediaBlock {
  id: string;
  type: 'chart' | 'diagram' | 'graph' | 'model3d' | 'image';
  title?: string;
  caption?: string | null;
  exam_safe?: boolean;
  config: Record<string, unknown>;
}

export interface RewardLedgerEntry {
  id: string;
  user_id: string;
  idempotency_key: string;
  currency: 'MLC' | 'MLG' | 'DUAL' | string;
  delta_mlc: number;
  delta_mlg: number;
  delta_exp: number;
  balance_mlc_after: number;
  balance_mlg_after: number;
  reason: string;
  flow_type: 'faucet' | 'sink' | 'transfer' | 'admin' | 'rebase' | string;
  diminishing_factor?: number;
  metadata?: Record<string, unknown>;
  created_at: string;
  created_at_ms: number;
}

export interface EconomyInfoResponse {
  benchmark: string;
  currencies: Array<{
    code: 'MLC' | 'MLG' | string;
    name: string;
    description: string;
    daily_cap: number | null;
    sources: Array<{ label: string; amount: string }>;
    uses: string[];
  }>;
  anti_inflation: {
    daily_repeatable_mlc_cap: number;
    diminishing_returns: Array<{ attempt: number; percent: number; label: string }>;
  };
  user_status?: {
    mlc_balance: number;
    mlg_balance: number;
    total_earned_mlc: number;
    total_earned_mlg: number;
    daily_mlc_earned: number;
    daily_mlc_cap: number;
    daily_mlc_remaining: number;
    daily_streak: number;
    streak_freezes: number;
    arena_tickets: number;
    cosmetic_tiers?: Record<string, number>;
  } | null;
  recent_ledger: RewardLedgerEntry[];
}

export interface ProfileSnapshotItem {
  id: string;
  user_id: string;
  trigger: string;
  actor_id?: string | null;
  full_name: string;
  role: string;
  wallet_balance_mlc: number;
  wallet_balance_mlg: number;
  wallet_exp: number;
  daily_streak: number;
  owned_items: string[];
  equipped: EquippedLoadout;
  exam_equipped?: import('./index').ExamEquippedLoadout;
  presets: LoadoutPreset[];
  wallet_version: number;
  created_at: string;
  created_at_ms: number;
}

export interface SystemBroadcastItem {
  id: string;
  level: 'info' | 'maintenance' | 'event' | string;
  title: string;
  message: string;
  link_url?: string | null;
  is_active: boolean;
  expires_at_ms?: number | null;
  created_by_name?: string;
  created_at: string;
}

export interface GroupMemberEntry {
  user_id: string;
  full_name: string;
  username?: string;
  system_role: string;
  group_role: 'lead' | 'deputy' | 'member' | string;
  joined_at: string;
  weekly_points: number;
  contributed_mlc: number;
}

export interface GroupPendingEntry {
  user_id: string;
  full_name: string;
  username?: string;
  system_role: string;
  note?: string;
  requested_at: string;
}

export interface GroupPomodoroState {
  active: boolean;
  phase: 'focus' | 'break' | 'idle' | string;
  duration_minutes: number;
  started_at_ms: number;
  ends_at_ms: number;
  host_user_id?: string | null;
  host_name?: string | null;
  topic?: string;
  participant_ids: string[];
}

export interface PrivateGroup {
  id: string;
  kind: 'teacher_exam_studio' | 'student_study_group';
  name: string;
  description?: string;
  subject?: string;
  grade?: string;
  invite_code: string;
  join_policy: 'auto' | 'approval' | string;
  max_members: number;
  owner_id: string;
  owner_name: string;
  members: GroupMemberEntry[];
  member_ids: string[];
  pending_requests: GroupPendingEntry[];
  admin_only_chat: boolean;
  is_locked: boolean;
  is_disbanded?: boolean;
  pinned_message_id?: string | null;
  space_level: number;
  space_mlc_pool: number;
  pomodoro: GroupPomodoroState;
  created_at: string;
  updated_at: string;
}

export interface GroupExamDraft {
  id: string;
  group_id: string;
  title: string;
  description?: string;
  subject?: string;
  grade?: string;
  duration_minutes: number;
  status: 'draft' | 'pending_review' | 'approved' | 'published';
  creator_id: string;
  creator_name: string;
  approved_by?: string | null;
  published_exam_id?: string | null;
  published_share_code?: string | null;
  questions: import('./index').Question[];
  comments: Array<{
    id: string;
    question_id: string;
    author_id: string;
    author_name: string;
    content: string;
    resolved: boolean;
    created_at: string;
  }>;
  versions: Array<{
    version: number;
    editor_name: string;
    summary: string;
    status: string;
    question_count: number;
    created_at: string;
  }>;
  current_version: number;
  created_at: string;
  updated_at: string;
}

export interface GroupMessageItem {
  id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  content: string;
  attachments?: Array<{
    kind: string;
    title?: string;
    subtitle?: string;
    url?: string | null;
    ref_id?: string | null;
    data?: Record<string, unknown>;
  }>;
  is_pinned?: boolean;
  deleted?: boolean;
  deleted_reason?: string | null;
  created_at: string;
  created_at_ms: number;
}

export interface GroupMiniQuizItem {
  id: string;
  group_id: string;
  title: string;
  subject?: string;
  creator_id: string;
  creator_name: string;
  questions: Array<{
    id: string;
    content: string;
    options: string[];
    correct_index: number;
    explanation?: string;
  }>;
  attempts: Array<{
    user_id: string;
    user_name: string;
    score: number;
    total: number;
    duration_sec: number;
    submitted_at: string;
  }>;
  is_active: boolean;
  created_at: string;
}

export interface CoinLedgerEntry {
  id: string;
  user_id?: string;
  idempotency_key: string;
  reason: string;
  amount: number;
  balance_after: number;
  metadata?: Record<string, unknown>;
  created_at: string;
  created_at_ms: number;
}

export interface EarnCoinsPayload {
  idempotency_key: string;
  reason: CoinRewardReason | string;
  amount?: number;
  metadata?: Record<string, unknown>;
}

export interface EarnCoinsResponse {
  awarded: number;
  balance: number;
  total_earned: number;
  duplicate: boolean;
  streak_multiplier?: number;
  ledger_entry?: CoinLedgerEntry | null;
}

export interface DailyCheckinPayload {
  idempotency_key?: string;
}

export interface DailyCheckinResponse {
  awarded: number;
  balance: number;
  daily_streak: number;
  streak_multiplier: number;
  already_checked_in: boolean;
  checkin_date: string;
}

export interface PurchaseItemPayload {
  idempotency_key: string;
  item_id: string;
  category: ShopCategoryId | 'themes' | string;
  price: number;
}

export interface PurchaseItemResponse {
  purchased: boolean;
  balance: number;
  owned_items: string[];
  duplicate: boolean;
  ledger_entry?: CoinLedgerEntry | null;
}

export interface EquipLoadoutPayload {
  equipped: EquippedLoadout;
  presets?: LoadoutPreset[];
  onboarding_completed_v1?: boolean;
  read_handbook_chapters?: string[];
  custom_avatar_url?: string | null;
  updated_at_ms?: number;
}

export interface EquipLoadoutResponse {
  ok: boolean;
  applied?: boolean;
  conflict_resolved?: boolean;
  wallet: UserWallet;
}

export type CoinLedgerResponse = PaginatedResponse<CoinLedgerEntry>;

export type OutboxMutationKind = 'earn' | 'checkin' | 'purchase' | 'equip';
export type OutboxMutationStatus = 'pending' | 'syncing' | 'failed';
export type SyncEngineStatus = 'synced' | 'syncing' | 'pending' | 'offline';

export interface SyncOutboxMutation {
  id: string;
  kind: OutboxMutationKind;
  payload: Record<string, unknown>;
  created_at_ms: number;
}

export interface LocalOutboxRecord extends SyncOutboxMutation {
  retry_count: number;
  next_retry_at_ms: number;
  last_error?: string;
  status: OutboxMutationStatus;
}

export interface SyncOutboxPayload {
  mutations: SyncOutboxMutation[];
}

export interface SyncOutboxError {
  id: string;
  kind?: string;
  code?: string;
  item_id?: string;
  message?: string;
  error?: string;
}

export interface SyncOutboxResponse {
  applied_ids: string[];
  skipped_ids: string[];
  errors: SyncOutboxError[];
  wallet: UserWallet;
}

export interface WalletStateRecord {
  key: string;
  wallet: UserWallet;
  updated_at_ms: number;
}

export interface AiLocalCacheEntry<T = unknown> {
  key: string;
  namespace: string;
  payload: T;
  created_at_ms: number;
  expires_at_ms: number;
  last_accessed_ms: number;
  hits: number;
}

export interface HandbookProgressRecord {
  chapter_id: string;
  completed: boolean;
  scroll_percent: number;
  reward_claimed: boolean;
  updated_at_ms: number;
}

// ============================================================
// Phase 2 — WASM v3.0 Contracts (Scoring, Index Search, FSRS-5)
// ============================================================

export interface ScoringValidationIssue {
  code: string;
  section?: ExamSection | null;
  message: string;
}

export interface SectionScoringBreakdown {
  section: ExamSection;
  label: string;
  question_count: number;
  section_total_milli: number;
  section_total_points: number;
  section_total_display: string;
  per_question_base_milli: number;
  per_question_max_milli: number;
  has_remainder: boolean;
  remainder_milli: number;
}

export interface ExamScoringValidationResult {
  valid: boolean;
  mode: SectionScoringMode;
  errors: ScoringValidationIssue[];
  warnings: ScoringValidationIssue[];
  total_questions: number;
  total_max_milli: number;
  total_max_points: number;
  total_max_display: string;
  target_total_milli?: number | null;
  delta_milli?: number | null;
  tf_tiers_milli: [number, number, number, number, number];
  sections: SectionScoringBreakdown[];
  per_question_points_milli: Record<string, number>;
}

export interface WasmSectionScoreSummary {
  section: ExamSection;
  label: string;
  question_count: number;
  correct_count: number;
  awarded_milli: number;
  max_milli: number;
  awarded_points: number;
  max_points: number;
  awarded_display: string;
  max_display: string;
}

export interface WasmScoredQuestionDetail {
  question_id: string;
  section: ExamSection;
  question_type: QuestionType;
  awarded_milli: number;
  max_milli: number;
  awarded_points: number;
  max_points: number;
  is_correct: boolean;
  pending_manual: boolean;
  selected_index?: number | null;
  correct_index?: number | null;
  tf_correct_count?: number | null;
  tf_comparisons?: Array<{
    id: string;
    content: string;
    selected?: boolean | null;
    correct?: boolean | null;
    is_correct: boolean;
  }>;
  short_answer?: string | null;
}

export interface WasmScoreExamSectionsResult {
  total_awarded_milli: number;
  total_max_milli: number;
  total_awarded_points: number;
  total_max_points: number;
  total_awarded_display: string;
  total_max_display: string;
  score_10: number;
  correct_count: number;
  total_questions: number;
  has_pending_essay: boolean;
  sections: WasmSectionScoreSummary[];
  details: WasmScoredQuestionDetail[];
}

export interface SearchIndexBuildResult {
  namespace: string;
  count: number;
  vocab_size: number;
  build_us: number;
}

export interface SearchIndexFilters {
  subject?: string;
  grade?: string;
  engine_type?: string;
  category?: string;
  difficulty?: string;
  tag?: string;
  part?: string;
  question_type?: string;
  status?: string;
  mastered?: boolean;
  diacritic_sensitive?: boolean;
}

export interface SearchIndexQueryHit {
  id: string;
  score: number;
  matched_fields: string[];
  snippet?: string;
  match_offsets?: Array<[number, number]>;
}

export interface SearchIndexQueryResult {
  namespace: string;
  results: SearchIndexQueryHit[];
  total: number;
  indexed_count: number;
  elapsed_us: number;
}

// ============================================================
// v5.0 Local-First WASM Engine Contracts (DOCX, OCR, AST, Shuffle)
// Exact parity with wasm-core/src/{docx,ocr_preproc,ast_parser,shuffle}.rs
// ============================================================

export interface DocxLocalMediaItem {
  rel_id: string;
  filename: string;
  mime: string;
  base64: string;
  data_url?: string;
  paragraph_index?: number;
}

export interface DocxLocalRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  red?: boolean;
  color?: string | null;
  highlight?: boolean | string | null;
  image_rel_id?: string | null;
}

export type DocxLocalElement =
  | {
      type: 'paragraph';
      index: number;
      text: string;
      runs: DocxLocalRun[];
      media_rel_ids?: string[];
    }
  | {
      type: 'table';
      index: number;
      rows: string[][];
      markdown: string;
    };

export interface DocxLocalExtractResult {
  kind: string;
  plain_text: string;
  elements: DocxLocalElement[];
  media: DocxLocalMediaItem[];
  omml_count: number;
  warnings: string[];
}

export interface OcrPreprocOptions {
  grayscale?: boolean;
  clahe?: boolean;
  adaptive_threshold?: boolean;
  denoise?: boolean;
  deskew?: boolean;
  angle_deg?: number;
  threshold_window?: number;
  sauvola_k?: number;
}

export interface OcrLayoutColumn {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrLayoutAnalysis {
  width: number;
  height: number;
  deskew_angle_deg: number;
  is_two_column: boolean;
  columns: OcrLayoutColumn[];
  contrast_score: number;
  blur_estimate: number;
  needs_enhancement: boolean;
  elapsed_us: number;
}

export interface ExamAstMetadata {
  title: string;
  organization: string;
  school_year: string;
  exam_session: string;
  subject: string;
  grade: string;
  original_code: string;
  duration_minutes?: number | null;
  total_score: number;
  section_scores: Record<string, number>;
  structure_summary: {
    total_questions: number;
    part_counts: {
      part_i: number;
      part_ii: number;
      part_iii: number;
      part_iv: number;
    };
    bloom_distribution: {
      remember: number;
      understand: number;
      apply: number;
      high_apply: number;
    };
    detected_topics: string[];
  };
}

export interface ExamAstPassage {
  id: string;
  title: string;
  content: string;
  media_urls: string[];
  question_indices: number[];
  start_question: number;
  end_question: number;
  source_line: number;
}

export interface ExamAstTrueFalseItem {
  id: string;
  content: string;
  is_true: boolean;
  answer_detected?: boolean;
}

export interface ExamAstRubricCriterion {
  description: string;
  max_score: number;
}

export interface ExamAstQuestion {
  id: string;
  number: number;
  section: ExamSection | string;
  question_type: QuestionType | string;
  content: string;
  options: string[];
  correct_index?: number | null;
  true_false_items?: ExamAstTrueFalseItem[];
  tf_scoring_tiers_pct?: [number, number, number, number, number] | null;
  accepted_answers?: string[];
  numeric_tolerance?: number | null;
  sample_answer?: string | null;
  rubric_criteria?: ExamAstRubricCriterion[];
  explanation?: string;
  topic_tag?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | string;
  cognitive_level?: CognitiveLevel | string;
  points?: number;
  points_centi?: number | null;
  passage_id?: string | null;
  image_url?: string | null;
  media_urls?: string[];
  confidence: 'green' | 'yellow';
  confidence_score: number;
  review_reasons: string[];
  source_line: number;
  source_snippet: string;
}

export interface ExamAstParseResult {
  metadata: ExamAstMetadata;
  passages: ExamAstPassage[];
  questions: ExamAstQuestion[];
  media: DocxLocalMediaItem[];
  confidence: number;
  green_count: number;
  yellow_count: number;
  detected_answer_key_count: number;
  warnings: string[];
  elapsed_us: number;
  source_kind: string;
}

export interface ShuffleExamOptions {
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  shuffle_true_false_items?: boolean;
  keep_sections_ordered?: boolean;
  keep_passages_contiguous?: boolean;
}

export interface ExamShuffleQuestionInput {
  id: string;
  section?: ExamSection | string;
  question_type?: QuestionType | string;
  content?: string;
  options?: string[];
  option_order?: number[];
  correct_index?: number | null;
  pinned_option_indices?: number[];
  true_false_items?: TrueFalseSubItem[];
  accepted_answers?: string[];
  passage_id?: string | null;
}

export interface ExamShuffleInput {
  id?: string;
  title?: string;
  questions: ExamShuffleQuestionInput[];
  passages?: Array<{
    id: string;
    title?: string;
    content: string;
    media_urls?: string[];
    question_indices?: number[];
  }>;
}

export interface ShuffledAnswerKeyEntry {
  question_number: number;
  question_id: string;
  section: string;
  question_type: string;
  answer_display: string;
  correct_index?: number | null;
}

export interface ShuffledExamResult {
  seed_hex: string;
  exam_id: string;
  user_id: string;
  /** Original 0-based indices of questions in their new shuffled order. */
  question_order: number[];
  questions: ExamShuffleQuestionInput[];
  answer_key: ShuffledAnswerKeyEntry[];
}

export interface ExamVariantCode {
  code: string;
  seed_hex: string;
  question_order: number[];
  questions: ExamShuffleQuestionInput[];
  answer_key: ShuffledAnswerKeyEntry[];
}

export interface ExamMasterKeyRow {
  question_number: number;
  section: string;
  question_type: string;
  answers_by_code: Record<string, string>;
}

export interface ExamVariantsResult {
  exam_id: string;
  variant_count: number;
  codes: string[];
  variants: ExamVariantCode[];
  master_answer_key_matrix: ExamMasterKeyRow[];
}

export interface FsrsCardInput {
  id?: string;
  stability?: number;
  difficulty?: number;
  state?: 'new' | 'learning' | 'review' | 'relearning' | string;
  reps?: number;
  lapses?: number;
  last_review_ms?: number | null;
  next_review_ms?: number | null;
}

export interface FsrsParams {
  weights?: number[];
  desired_retention?: number;
  maximum_interval_days?: number;
  enable_short_term?: boolean;
}

export interface FsrsRatingPreview {
  rating: 1 | 2 | 3 | 4;
  label_vi: string;
  state: string;
  stability: number;
  difficulty: number;
  interval_days: number;
  scheduled_days: number;
  next_review_ms: number;
}

export interface FsrsScheduleResult {
  id: string;
  rating: 1 | 2 | 3 | 4;
  state: string;
  stability: number;
  difficulty: number;
  retrievability: number;
  elapsed_days: number;
  interval_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review_ms: number;
  next_review_ms: number;
  previews: FsrsRatingPreview[];
}

export interface FsrsBatchPrioritizeResult {
  items: Array<{
    id: string;
    state: string;
    stability: number;
    difficulty: number;
    retrievability: number;
    elapsed_days: number;
    overdue_days: number;
    is_due: boolean;
    priority_score: number;
    next_review_ms: number;
  }>;
  due_count: number;
  new_count: number;
  total_count: number;
  average_retrievability: number;
}

// ============================================================
// Phase 2 — Inbox Mail, Giftcodes & Admin v2 Contracts
// ============================================================

export interface MailRewards {
  mlc?: number;
  mlg?: number;
  items?: string[];
  title?: string | null;
  exp?: number;
  ai_boost?: number;
}

export interface UserMailView {
  id: string;
  scope?: 'users' | 'classroom' | 'global' | string;
  title: string;
  body: string;
  sender_name?: string;
  rewards?: MailRewards | null;
  is_read: boolean;
  is_claimed: boolean;
  has_rewards?: boolean;
  expires_at_ms?: number | null;
  created_at: string;
  created_at_ms?: number;
  claimed_at?: string | null;
}

export interface InboxResponse {
  items: UserMailView[];
  unread_count: number;
  unclaimed_count: number;
}

export interface ClaimMailResponse {
  ok: boolean;
  claimed_count?: number;
  rewards?: MailRewards;
  wallet?: UserWallet;
}

export interface RedeemGiftcodeResponse {
  ok: boolean;
  code?: string;
  rewards: MailRewards;
  wallet?: UserWallet;
  message?: string;
}

export interface AdminGiftcodeItem {
  id: string;
  code: string;
  description?: string;
  rewards: MailRewards;
  max_uses: number;
  max_per_user: number;
  used_count: number;
  starts_at_ms?: number | null;
  expires_at_ms?: number | null;
  is_active: boolean;
  created_by?: string;
  created_at: string;
}

export interface CreateAdminGiftcodePayload {
  code?: string;
  prefix?: string;
  batch_count?: number;
  description?: string;
  rewards: MailRewards;
  max_uses: number;
  max_per_user?: number;
  starts_at_ms?: number | null;
  expires_at_ms?: number | null;
  is_active?: boolean;
}

export interface GiftcodeRedemptionRecord {
  id: string;
  giftcode_id: string;
  code: string;
  user_id: string;
  username?: string;
  full_name?: string;
  email?: string;
  rewards?: MailRewards;
  redeemed_at: string;
}

export interface AdminUserResourcePayload {
  mlc_mode?: 'add' | 'sub' | 'set';
  mlc_amount?: number;
  mlg_mode?: 'add' | 'sub' | 'set';
  mlg_amount?: number;
  grant_items?: string[];
  revoke_items?: string[];
  role?:
    | 'student'
    | 'teacher'
    | 'moderator'
    | 'admin'
    | 'super_admin'
    | 'STUDENT'
    | 'TEACHER'
    | 'MODERATOR'
    | 'ADMIN'
    | 'SUPER_ADMIN';
  locked?: boolean;
  muted_until_ms?: number | null;
  reason: string;
}

export interface AdminSendMailPayload {
  scope: 'users' | 'classroom' | 'global';
  target_user_ids?: string[];
  classroom_id?: string;
  title: string;
  body: string;
  rewards?: MailRewards;
  expires_at_ms?: number | null;
}

export interface AdminSentMailRecord {
  id: string;
  scope: 'users' | 'classroom' | 'global' | string;
  target_summary?: string;
  target_count?: number;
  classroom_id?: string | null;
  title: string;
  body: string;
  rewards?: MailRewards | null;
  claimed_count?: number;
  read_count?: number;
  expires_at_ms?: number | null;
  created_by_name?: string;
  created_at: string;
}

export interface AdminAuditLogEntry {
  id: string;
  actor_id?: string;
  actor_name?: string;
  action: string;
  target_type?: string;
  target_id?: string;
  target_label?: string;
  reason?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  created_at_ms?: number;
  deleted_by_mod?: boolean;
}

export function formatMilli(milli: number | null | undefined): string {
  if (milli === null || milli === undefined || !Number.isFinite(milli)) return '0';
  const fixed = (milli / 1000).toFixed(3);
  return fixed.replace(/\.?0+$/, '');
}

// ============================================================
// Phase 3 & 5 — Chat, Quests, Knowledge Radar & Public Profile
// ============================================================

export type ChatChannelKind =
  | 'community'
  | 'subject'
  | 'classroom'
  | 'dm'
  | 'group'
  | 'study_room';

export interface ChatChannel {
  id: string;
  kind: ChatChannelKind | string;
  name: string;
  subject?: string | null;
  grade?: string | null;
  classroom_id?: string | null;
  description?: string | null;
  owner_id?: string | null;
  moderator_ids?: string[];
  member_ids?: string[];
  member_count?: number;
  banned_users?: import('./community').RoomBanEntry[];
  is_public?: boolean;
  join_mode?: import('./community').JoinMode | string;
  is_locked?: boolean;
  slow_mode_sec?: number;
  is_disbanded?: boolean;
  my_role?: import('./community').RoomRole | 'ADMIN' | string | null;
  peer_user_id?: string | null;
  peer_name?: string | null;
  peer_avatar?: string | null;
  peer_avatar_frame?: string | null;
  peer_online?: boolean;
  unread_count?: number;
  last_message_preview?: string | null;
  last_message_at?: string | null;
}

export interface ChatShareCard {
  kind: 'lab' | 'lesson' | 'exam' | string;
  id: string;
  title: string;
  subtitle?: string;
  url: string;
}

export interface ChatLuckyMlcMeta {
  amount: number;
  recipient_id?: string;
  recipient_name?: string;
  note?: string;
}

export interface ChatMessageSender {
  id: string;
  username: string;
  full_name: string;
  role?: string;
  avatar?: string | null;
  avatar_frame?: string | null;
  custom_avatar_url?: string | null;
  title?: string | null;
  badge?: string | null;
  chat_bubble?: string | null;
}

export interface ChatMessageItem {
  id: string;
  channel_id: string;
  sender_id: string;
  sender?: ChatMessageSender;
  sender_name?: string;
  sender_avatar?: string | null;
  sender_avatar_frame?: string | null;
  sender_title?: string | null;
  sender_chat_bubble?: string | null;
  content: string;
  sticker_id?: string | null;
  share_card?: ChatShareCard | null;
  lucky_mlc?: ChatLuckyMlcMeta | null;
  reactions?: Record<string, string[]>;
  client_msg_id?: string | null;
  clientMsgId?: string | null;
  created_at: string;
  created_at_ms?: number;
  deleted_by_mod?: boolean;
}

export interface ChatUserSearchHit {
  id: string;
  username: string;
  full_name: string;
  role?: string;
  avatar?: string | null;
  avatar_frame?: string | null;
  online?: boolean;
}

export interface QuestItem {
  id: string;
  kind: 'daily' | 'weekly' | 'achievement' | string;
  code: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  reward_mlc: number;
  reward_exp?: number;
  claimed: boolean;
  completed?: boolean;
  action_link?: string | null;
}

export interface QuestMilestoneChest {
  percent: 25 | 50 | 75 | 100 | number;
  reward_mlc: number;
  reward_label?: string;
  unlocked: boolean;
  claimed: boolean;
}

export interface QuestsResponse {
  daily: QuestItem[];
  weekly: QuestItem[];
  achievements: QuestItem[];
  daily_progress_percent?: number;
  milestones: QuestMilestoneChest[];
  daily_reset_at_ms?: number;
  weekly_reset_at_ms?: number;
}

export interface KnowledgeRadarAxis {
  subject: string;
  mastery_percent: number;
  attempts?: number;
  weak_chapters?: string[];
}

export interface StudyRecommendation {
  id?: string;
  subject: string;
  topic: string;
  reason: string;
  priority?: 'high' | 'medium' | 'low' | string;
  lab_query?: string;
  lab_url?: string;
  mistake_count?: number;
}

export interface KnowledgeRadarResponse {
  axes: KnowledgeRadarAxis[];
  recommendations: StudyRecommendation[];
  due_mistakes_count?: number;
  overall_mastery_percent?: number;
}

export interface PublicProfileActivityDay {
  date: string;
  count: number;
  level?: 0 | 1 | 2 | 3 | 4;
}

export interface PublicProfilePetBuffs {
  pet_id?: string;
  stage?: number;
  rarity?: string;
  mlcBonusPct?: number;
  mlc_bonus_pct?: number;
  expBonusPct?: number;
  exp_bonus_pct?: number;
  streakShield?: boolean;
  streak_shield?: boolean;
  wrongReviewReminder?: boolean;
  wrong_review_reminder?: boolean;
}

export interface PublicProfileResponse {
  id: string;
  username: string;
  full_name: string;
  role: string;
  education_level?: string;
  grade_level?: string;
  school_name?: string | null;
  online?: boolean;
  level?: number;
  xp?: number;
  daily_streak: number;
  total_exams_completed?: number;
  total_labs_completed?: number;
  total_mistakes_mastered?: number;
  equipped: EquippedLoadout;
  pet_id?: string | null;
  pet_state?: StudyPetState | null;
  pet_buffs?: PublicProfilePetBuffs | null;
  petBuffs?: PublicProfilePetBuffs | null;
  activity_heatmap: PublicProfileActivityDay[];
  joined_at?: string;
}

export type DashboardWidgetId =
  | 'daily_pet'
  | 'knowledge_radar'
  | 'fsrs_due'
  | 'daily_quests'
  | 'mini_audio'
  | 'class_progress';

export interface DashboardLayoutConfig {
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
}



