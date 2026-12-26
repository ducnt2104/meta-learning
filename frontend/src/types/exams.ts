export type CanonicalExamVisibility =
  | 'PUBLIC_COMMUNITY'
  | 'LINK_ONLY'
  | 'PRIVATE'
  | 'CLASS_ASSIGNED';

export type ExamDifficulty = 'easy' | 'medium' | 'hard' | 'mixed' | string;

export interface PublicExamCard {
  id: string;
  code: string;
  title: string;
  subject: string;
  grade: string;
  chapter: string;
  difficulty: ExamDifficulty;
  duration_minutes: number;
  question_count: number;
  creator_id: string;
  creator_name: string;
  attempts_count: number;
  rating_avg: number;
  rating_count: number;
  bookmark_count: number;
  is_bookmarked: boolean;
  has_password?: boolean;
  bounty_pool?: import('./index').ExamBountyPool | null;
  created_at: string;
  visibility: CanonicalExamVisibility | string;
}

export interface ExamPreviewPartCounts {
  mcq: number;
  true_false: number;
  short_answer: number;
  essay: number;
}

export interface ExamPreviewSampleQuestion {
  index: number;
  question_type: string;
  content: string;
  options?: string[];
}

export interface ExamReadingPassageSummary {
  id: string;
  title?: string;
  content: string;
  media_urls?: string[];
  question_indices?: number[];
}

export interface PublicExamPreview {
  id: string;
  code: string;
  title: string;
  description?: string;
  subject: string;
  grade: string;
  chapter?: string;
  organization?: string;
  school_year?: string;
  original_code?: string;
  passages?: ExamReadingPassageSummary[];
  difficulty: ExamDifficulty;
  duration_minutes: number;
  question_count: number;
  creator_id: string;
  creator_name: string;
  attempts_count: number;
  rating_avg: number;
  rating_count: number;
  bookmark_count: number;
  is_bookmarked: boolean;
  my_rating?: number | null;
  part_counts: ExamPreviewPartCounts;
  sample_questions: ExamPreviewSampleQuestion[];
}

export interface MyExamStudioItem {
  id: string;
  code: string;
  title: string;
  subject: string;
  grade: string;
  chapter?: string;
  difficulty?: ExamDifficulty;
  duration_minutes: number;
  question_count: number;
  visibility: CanonicalExamVisibility | string;
  class_ids: string[];
  is_published: boolean;
  attempts_count: number;
  avg_score: number | null;
  rating_avg: number;
  bookmark_count: number;
  created_at: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface AssignedExamItem {
  exam_id: string;
  code: string;
  title: string;
  subject: string;
  grade: string;
  duration_minutes: number;
  question_count: number;
  class_id: string;
  class_name: string;
  due_at?: string | null;
  attempted: boolean;
  best_score?: number | null;
}

export interface MostMissedQuestion {
  question_index: number;
  question_id: string;
  question_text: string;
  wrong_count: number;
  total_attempts: number;
  wrong_rate_pct: number;
}

export interface SubmissionReviewQuestionResult {
  question_index: number;
  question_id: string;
  question_type?: string;
  content: string;
  options?: string[];
  user_answer?: unknown;
  correct_answer?: unknown;
  explanation?: string | null;
  is_correct: boolean;
  in_mistake_notebook?: boolean;
  awarded_points_centi?: number;
  max_points_centi?: number;
  topic_tag?: string;
  cognitive_level?: string;
  time_spent_ms?: number;
}

export interface DiagnosticBreakdownItem {
  key: string;
  label: string;
  correct: number;
  total: number;
  accuracy_pct: number;
  avg_time_ms: number;
}

export interface DiagnosticGapReport {
  topic_breakdown: DiagnosticBreakdownItem[];
  question_type_breakdown: DiagnosticBreakdownItem[];
  bloom_breakdown: DiagnosticBreakdownItem[];
  avg_time_ms: number;
  total_time_ms: number;
  weak_topics: string[];
  wrong_question_ids: string[];
  wrong_question_indices: number[];
}

export interface ProctorStudentSummary {
  student_id: string;
  student_name: string;
  total_violations: number;
  tab_switches: number;
  blur_events: number;
  copy_attempts: number;
  fullscreen_exits: number;
  last_event_at?: string | null;
}

export interface ProctorLogItem {
  id: string;
  attempt_id?: string;
  student_id?: string | null;
  student_name: string;
  class_name?: string | null;
  event_type: string;
  detail: string;
  timestamp_iso: string;
  timestamp_ms?: number;
}

export interface ProctorLogsResponse {
  items: ProctorLogItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  student_summaries: ProctorStudentSummary[];
}

export interface ExamVariantsPreviewResponse {
  exam_id: string;
  title?: string;
  organization?: string;
  school_year?: string;
  subject?: string;
  duration_minutes?: number;
  variant_count?: number;
  codes: string[];
  variants: import('./v2').ExamVariantCode[];
  master_answer_key_matrix: import('./v2').ExamMasterKeyRow[];
  passages?: ExamReadingPassageSummary[];
}

export interface CreateRemedialExamResponse {
  ok: boolean;
  exam_id: string;
  share_code: string;
  code: string;
  title: string;
  question_count: number;
  take_url?: string;
  edit_url?: string;
}

export interface SubmissionReviewResponse {
  submission_id: string;
  exam_id: string;
  exam_title: string;
  exam_code: string;
  score: number | null;
  max_score: number;
  correct_count: number;
  total_questions: number;
  submitted_at: string;
  answers_hidden?: boolean;
  question_results: SubmissionReviewQuestionResult[];
  diagnostic_report?: DiagnosticGapReport | null;
}

export interface SyncMistakesResponse {
  ok: boolean;
  added_count: number;
  existing_count: number;
  due_now_count: number;
}

export interface SpacedRepetitionCard {
  id: string;
  mistake_id?: string;
  subject?: string;
  chapter?: string;
  topic_tag?: string;
  exam_title?: string;
  question_content: string;
  question_type?: string;
  options?: string[];
  correct_answer?: unknown;
  correct_answer_display?: string;
  explanation?: string | null;
  user_last_answer?: string | null;
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  wrong_count?: number;
  next_review_at?: string | null;
  is_due?: boolean;
}

export interface SpacedRepetitionSessionResponse {
  items: SpacedRepetitionCard[];
  due_count: number;
  total_mistakes: number;
}
