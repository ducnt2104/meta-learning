export type QuestionType = 'MCQ_SINGLE' | 'TRUE_FALSE_GROUP' | 'SHORT_ANSWER' | 'ESSAY';
export type ExamSection = 'PART_I' | 'PART_II' | 'PART_III' | 'PART_IV';
export type CognitiveLevel = 'REMEMBER' | 'UNDERSTAND' | 'APPLY' | 'HIGH_APPLY';
export type Visibility = 'PRIVATE' | 'LINK_ONLY' | 'CLASS_ASSIGNED' | 'PUBLIC_COMMUNITY';
export type ReviewPolicy = 'IMMEDIATE_FULL' | 'SCORE_ONLY' | 'AFTER_DEADLINE' | 'DISABLED';
export type LeaderboardMode = 'BEST_ATTEMPT' | 'FIRST_ATTEMPT' | 'LATEST_ATTEMPT';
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

export interface AzotaLeaderboardEntry {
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
}

export interface AzotaLeaderboardResponse {
  mode: LeaderboardMode;
  total_participants: number;
  viewer_rank?: number | null;
  entries: AzotaLeaderboardEntry[];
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
  visibility: Visibility;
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
  name: string;
  description: string;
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
  IMMEDIATE_FULL: 'Xem full điểm, đáp án & lời giải ngay',
  SCORE_ONLY: 'Chỉ xem tổng điểm & phân tích phần',
  AFTER_DEADLINE: 'Chỉ mở đáp án sau giờ đóng đề',
  DISABLED: 'Không cho xem lại',
};

export const LEADERBOARD_MODE_LABELS: Record<LeaderboardMode, string> = {
  BEST_ATTEMPT: 'Lượt điểm cao nhất',
  FIRST_ATTEMPT: 'Lượt đầu tiên',
  LATEST_ATTEMPT: 'Lượt gần nhất',
};

export function formatCenti(centi: number | null | undefined): string {
  if (centi === null || centi === undefined) return '—';
  return (centi / 100).toFixed(2).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m));
}
