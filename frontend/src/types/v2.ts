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

export interface SubExamConfig {
  enabled: boolean;
  mode: SubExamMode;
  question_count: number;
  group_counts: GroupCountRule[];
  total_score: number;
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
  added: boolean;
  student: StudentSearchHit;
}

export interface ImportStudentsFileResponse {
  imported_count: number;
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
  daily_streak: number;
  last_checkin_date?: string | null;
  owned_items: string[];
  equipped: EquippedLoadout;
  presets: LoadoutPreset[];
  onboarding_completed_v1: boolean;
  read_handbook_chapters: string[];
  claimed_milestones: string[];
  daily_caps_date?: string;
  daily_caps_used: Record<string, number>;
  version: number;
  updated_at_ms: number;
  created_at?: string;
  updated_at?: string;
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

