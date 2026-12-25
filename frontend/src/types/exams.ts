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

export interface PublicExamPreview {
  id: string;
  code: string;
  title: string;
  description?: string;
  subject: string;
  grade: string;
  chapter?: string;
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
