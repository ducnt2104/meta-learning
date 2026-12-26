export * from './v2';
export * from './community';
export * from './exams';
import type {
  AntiCheatConfig,
  AttemptAnswerState,
  BreakdownEntry,
  CheatLogEntry,
  CognitiveLevel,
  EducationLevel,
  EssayGradingResult,
  ExamMode,
  ExamSection,
  GradingStatus,
  GradedBy,
  InteractiveGraphSpec,
  LeaderboardConfig,
  LeaderboardMode,
  MindmapNode,
  QuestionType,
  ReviewPolicy,
  RubricCriterion,
  ScoringRule,
  SectionScoreSummary,
  SectionScoringConfig,
  SubExamConfig,
  TrueFalseSubItem,
  Visibility,
} from './v2';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MODERATOR' | 'TEACHER' | 'STUDENT';

export function isAdminRole(role?: UserRole | string | null): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMIN';
}

export function isModeratorRole(role?: UserRole | string | null): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'MODERATOR';
}

export function isTeacherOrAboveRole(role?: UserRole | string | null): boolean {
  return role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'MODERATOR' || role === 'TEACHER';
}
export type Difficulty = 'easy' | 'medium' | 'hard';
export type KeyStatus = 'HEALTHY' | 'COOLDOWN' | 'DEAD';

export type GraphicsTier = 1 | 2 | 3 | 4 | 5;

export type BountyPoolStatus = 'NONE' | 'ACTIVE' | 'SETTLING' | 'SETTLED' | 'REFUNDED';

export interface BountyPayoutRecord {
  user_id: string;
  display_name: string;
  rank: number;
  payout_type: string;
  amount_mlc: number;
  idempotency_key: string;
  paid_at: string;
}

export interface ExamBountyPool {
  enabled: boolean;
  total_funded: number;
  remaining_balance: number;
  status: BountyPoolStatus;
  top1_milestone_reward: number;
  one_time_per_user: boolean;
  jackpot_splits_pct: [number, number, number];
  funded_by?: string | null;
  settled_at?: string | null;
  settlement_summary?: BountyPayoutRecord[];
}

export interface SubmitMlcOutcome {
  score_awarded_mlc: number;
  top1_bounty_mlc: number;
  total_awarded_mlc: number;
  is_personal_best: boolean;
  reached_rank?: number | null;
  daily_cap: number;
  daily_remaining: number;
  reason: string;
  wallet_balance?: number | null;
}

export interface ExamEquippedLoadout {
  exam_theme?: string | null;
  answer_effect?: string | null;
  transition_effect?: string | null;
  timer_style?: string | null;
  celebration_effect?: string | null;
}

export interface ExamShopItem {
  id: string;
  category:
    | 'exam_theme'
    | 'answer_effect'
    | 'transition_effect'
    | 'timer_style'
    | 'celebration_effect'
    | string;
  name: string;
  description: string;
  price_mlc: number;
  rarity: string;
  preview_tokens: string[];
  css_key: string;
  min_graphics_tier: number;
  sort_order: number;
}

export interface MlcLedgerItem {
  id: string;
  user_id: string;
  idempotency_key: string;
  kind: string;
  delta_mlc: number;
  balance_after: number;
  exam_id?: string | null;
  title_vi: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  created_at_ms: number;
}

export interface User {
  id: string;
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  email_verified?: boolean;
  education_level?: EducationLevel | string;
  grade_level?: string;
  school_name?: string | null;
  default_graphics_tier?: GraphicsTier | number | null;
  class_ids?: string[];
  created_at?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface HealthResponse {
  status: string;
  uptime_seconds: number;
  db_connected: boolean;
  gemini_keys_healthy?: number;
  gemini_keys_total?: number;
  gemini_pool?: {
    total: number;
    healthy: number;
    cooldown: number;
    dead: number;
  };
}

export interface ApiKeyInfo {
  id: string;
  masked_key: string;
  status: KeyStatus;
  success_count: number;
  error_count: number;
  avg_latency_ms: number;
  last_error?: string | null;
  last_used_at?: string | null;
  cooldown_until?: number | null;
  cooldown_remaining_seconds?: number;
}

export interface AdminStats {
  total_users?: number;
  admin_count?: number;
  teacher_count?: number;
  student_count?: number;
  active_users?: number;
  total_classes?: number;
  total_exams?: number;
  total_submissions?: number;
  total_learning_paths?: number;
  users?: number;
  teachers?: number;
  students?: number;
  classes?: number;
  exams?: number;
  submissions?: number;
  learning_paths?: number;
  total_library_labs?: number;
  total_library_usage?: number;
  lesson_library_usage?: number;
  lab_library_usage?: number;
  verified_library_assets?: number;
  hidden_library_assets?: number;
  estimated_tokens_saved?: number;
  open_feedback_count?: number;
  cache_stats?: CacheStats;
  gemini_pool: {
    total: number;
    healthy: number;
    cooldown: number;
    dead: number;
  };
}

export interface ClassItem {
  id: string;
  name: string;
  subject?: string;
  grade?: string;
  grade_level?: string;
  education_level?: EducationLevel | string;
  description?: string;
  cover_color?: string;
  join_code: string;
  teacher_id: string;
  teacher_name?: string;
  student_count?: number;
  students?: User[];
  created_at?: string;
}

export interface ReadingPassage {
  id: string;
  title?: string;
  content: string;
  media_urls?: string[];
  question_indices?: number[];
}

export interface Question {
  id: string;
  content: string;
  options: string[];
  option_order?: number[];
  correct_index?: number | null;
  explanation?: string;
  topic_tag?: string;
  difficulty?: Difficulty;
  image_url?: string | null;
  media_urls?: string[];
  passage_id?: string | null;
  confidence?: 'green' | 'yellow';
  confidence_score?: number;
  review_reasons?: string[];
  distractor_misconceptions?: Record<string, string>;
  subject?: string;
  question_type?: QuestionType;
  section?: ExamSection;
  points_centi?: number | null;
  scoring_rule?: ScoringRule | null;
  pinned_option_indices?: number[];
  true_false_items?: TrueFalseSubItem[];
  sub_item_order?: number[];
  accepted_answers?: string[];
  numeric_tolerance?: number | null;
  unit?: string | null;
  sample_answer?: string | null;
  rubric_criteria?: RubricCriterion[];
  rounding_step_centi?: number | null;
  allow_essay_images?: boolean;
  cognitive_level?: CognitiveLevel;
  chapter?: string;
  tags?: string[];
  hint?: string;
  mermaid_diagram?: string | null;
  interactive_graph?: InteractiveGraphSpec | null;
  media_blocks?: import('./v2').QuestionMediaBlock[];
  explanation_media_blocks?: import('./v2').QuestionMediaBlock[];
}

export interface ExamSettings {
  duration_minutes: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  shuffle_true_false_items?: boolean;
  show_result_immediately: boolean;
  require_login: boolean;
  require_class_name: boolean;
  max_attempts: number;
  anti_cheat_enabled?: boolean;
  visibility?: Visibility;
  exam_mode?: ExamMode;
  review_policy?: ReviewPolicy;
  leaderboard_mode?: LeaderboardMode;
  leaderboard_public?: boolean;
  access_password?: string;
  available_from?: string;
  available_to?: string;
  anti_cheat_config?: AntiCheatConfig;
  scoring_rule?: ScoringRule;
}

export interface Exam {
  id: string;
  title: string;
  description?: string;
  subject?: string;
  grade?: string;
  grade_level?: string;
  education_level?: EducationLevel | string;
  class_id?: string | null;
  class_name?: string;
  creator_id?: string;
  creator_name?: string;
  share_code: string;
  custom_slug?: string | null;
  duration_minutes?: number;
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  shuffle_true_false_items?: boolean;
  require_login?: boolean;
  show_result_immediately?: boolean;
  ask_class_name?: boolean;
  max_attempts?: number;
  settings?: ExamSettings;
  questions: Question[];
  passages?: ReadingPassage[];
  organization?: string;
  school_year?: string;
  original_code?: string;
  question_count?: number;
  submission_count?: number;
  is_published?: boolean;
  schema_version?: number;
  visibility?: Visibility;
  exam_mode?: ExamMode;
  review_policy?: ReviewPolicy;
  leaderboard_mode?: LeaderboardMode;
  leaderboard_public?: boolean;
  leaderboard_config?: LeaderboardConfig | null;
  sub_exam_config?: SubExamConfig | null;
  available_from?: string | null;
  available_to?: string | null;
  anti_cheat_config?: AntiCheatConfig;
  scoring_rule?: ScoringRule;
  section_scoring?: SectionScoringConfig | null;
  matrix_id?: string | null;
  parent_exam_id?: string | null;
  sub_exam_code?: string | null;
  dynamic_matrix_enabled?: boolean;
  bounty_pool?: ExamBountyPool | null;
  created_at?: string;
  updated_at?: string;
}

export interface PublicExamResponse {
  id: string;
  title: string;
  description?: string;
  subject?: string;
  grade?: string;
  grade_level?: string;
  education_level?: EducationLevel | string;
  share_code: string;
  duration_minutes?: number;
  shuffle_questions?: boolean;
  shuffle_options?: boolean;
  shuffle_true_false_items?: boolean;
  require_login?: boolean;
  show_result_immediately?: boolean;
  ask_class_name?: boolean;
  max_attempts?: number;
  is_published?: boolean;
  settings?: ExamSettings;
  question_count: number;
  questions?: Question[];
  passages?: ReadingPassage[];
  organization?: string;
  school_year?: string;
  original_code?: string;
  schema_version?: number;
  visibility?: Visibility;
  exam_mode?: ExamMode;
  review_policy?: ReviewPolicy;
  leaderboard_mode?: LeaderboardMode;
  leaderboard_public?: boolean;
  leaderboard_config?: LeaderboardConfig;
  sub_exam_enabled?: boolean;
  sub_exam_question_count?: number;
  sub_exam_total_score?: number | null;
  has_password?: boolean;
  available_from?: string | null;
  available_to?: string | null;
  server_time_ms?: number;
  anti_cheat_config?: AntiCheatConfig;
  scoring_rule?: ScoringRule;
  dynamic_matrix_enabled?: boolean;
  bounty_pool?: ExamBountyPool | null;
  creator_name?: string;
}

export interface ExamStartResponse {
  attempt_id: string;
  exam_id?: string;
  title?: string;
  share_code?: string;
  started_at_ms: number;
  /** Runtime may be null/0 when duration_minutes === 0 (unlimited time); check duration_minutes > 0 before countdown. */
  expires_at_ms: number;
  server_time_ms: number;
  duration_minutes: number;
  show_result_immediately?: boolean;
  exam_mode?: ExamMode;
  review_policy?: ReviewPolicy;
  sub_exam_code?: string | null;
  section_order?: ExamSection[];
  hide_group_titles?: boolean;
  restart_numbering_per_part?: boolean;
  total_score_centi?: number | null;
  anti_cheat_config?: AntiCheatConfig;
  questions: Question[];
  passages?: ReadingPassage[];
  question_order?: string[];
  option_orders?: Record<string, number[]>;
  guest_session_id?: string | null;
  attempt_seed?: string;
}

export interface ExamAnswerInput {
  question_id: string;
  selected_index?: number | null;
  tf_answers?: Record<string, boolean> | null;
  short_answer?: string | null;
  essay_text?: string | null;
  essay_media_ids?: string[];
  time_spent_ms?: number;
}

export interface SubmissionDetail {
  question_id: string;
  content?: string;
  options?: string[];
  selected_index: number | null;
  correct_index: number | null;
  is_correct: boolean;
  explanation?: string;
  question_type?: QuestionType;
  section?: ExamSection;
  cognitive_level?: CognitiveLevel;
  topic_tag?: string;
  awarded_points_centi?: number;
  max_points_centi?: number;
  tf_answers?: Record<string, boolean> | null;
  tf_correct_map?: Record<string, boolean> | null;
  tf_correct_count?: number | null;
  true_false_items?: TrueFalseSubItem[];
  statements?: TrueFalseSubItem[];
  selected_statements?: Record<string, boolean> | null;
  correct_statements?: Record<string, boolean> | null;
  short_answer?: string | null;
  user_short_answer?: string | null;
  accepted_answers?: string[];
  essay_text?: string | null;
  essay_media_ids?: string[];
  sample_answer?: string | null;
  essay_grading?: EssayGradingResult | null;
  image_url?: string | null;
  mermaid_diagram?: string | null;
  interactive_graph?: InteractiveGraphSpec | null;
  media_blocks?: import('./v2').QuestionMediaBlock[];
  explanation_media_blocks?: import('./v2').QuestionMediaBlock[];
  time_spent_ms?: number;
}

export interface SubmissionResult {
  id: string;
  submission_id?: string;
  exam_id: string;
  exam_title?: string;
  share_code?: string;
  student_id?: string | null;
  student_name: string;
  class_name?: string;
  score: number | null;
  total_score_centi?: number | null;
  max_score_centi?: number | null;
  correct_count?: number | null;
  total_questions: number;
  time_spent_seconds: number;
  duration_ms?: number;
  tab_switch_count: number;
  show_result_immediately?: boolean;
  review_policy?: ReviewPolicy;
  review_access?: 'FULL' | 'SCORE_ONLY' | 'DISABLED' | string;
  review_available_at?: string | null;
  status?: GradingStatus;
  graded_by?: GradedBy;
  message?: string;
  section_scores?: SectionScoreSummary[];
  question_results?: SubmissionDetail[];
  details?: SubmissionDetail[];
  diagnostic_report?: import('./exams').DiagnosticGapReport | null;
  mlc_reward?: SubmitMlcOutcome | null;
  is_guest_submission?: boolean;
  cheat_logs?: CheatLogEntry[];
  submitted_at?: string;
  created_at?: string;
}

export interface LeaderboardEntry {
  submission_id: string;
  name: string;
  class_name?: string;
  score: number;
  time_spent_seconds: number;
  tab_switch_count: number;
  rank: number;
  submitted_at?: string;
  highest_score?: number;
  first_score?: number;
  latest_score?: number;
  attempt_count?: number;
}

export interface HistogramBin {
  range: string;
  count: number;
}

export interface ItemAnalysisEntry {
  question_id: string;
  content: string;
  correct_count: number;
  attempt_count: number;
  correct_rate: number;
  option_counts: number[];
  most_common_wrong_index: number | null;
}

export interface ExamAnalytics {
  exam_id: string;
  title?: string;
  exam_title?: string;
  share_code?: string;
  leaderboard_mode?: LeaderboardMode;
  leaderboard_config?: LeaderboardConfig;
  sub_exam_config?: SubExamConfig | null;
  total_submissions: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  histogram: HistogramBin[];
  item_analysis: ItemAnalysisEntry[];
  most_missed_questions?: import('./exams').MostMissedQuestion[];
  leaderboard: LeaderboardEntry[];
  cognitive_breakdown?: BreakdownEntry[];
  topic_breakdown?: BreakdownEntry[];
  cheat_logs?: CheatLogEntry[];
  submissions?: SubmissionResult[];
}

export interface DiagnosticQuestion extends Question {
  id: string;
  content: string;
  options: string[];
  correct_index?: number | null;
  topic_tag?: string;
  concept_tag?: string;
  difficulty?: Difficulty;
  distractor_reasons?: Record<string, string>;
}

export interface DiagnosticLayerItem {
  concept?: string;
  detail?: string;
  topic?: string;
  description?: string;
  question_id?: string;
  chosen_option?: string;
  correct_option?: string;
  time_ms?: number;
  severity?: 'low' | 'medium' | 'high';
}

export interface DiagnosticReport {
  mastery_score?: number;
  score?: number;
  correct_count: number;
  total_questions: number;
  foundations: DiagnosticLayerItem[];
  gaps: DiagnosticLayerItem[];
  misconceptions: DiagnosticLayerItem[];
  guesses: DiagnosticLayerItem[];
  summary?: string;
}

export interface ModuleContentBlock {
  type: 'text' | 'formula' | 'mermaid' | 'mindmap' | 'callout' | 'example' | 'svg';
  title?: string;
  content: string;
}

export interface LearningModule {
  id: string;
  order?: number;
  title: string;
  summary?: string;
  objective?: string;
  concept_tag?: string;
  estimated_minutes?: number;
  status?: 'locked' | 'unlocked' | 'completed';
  completed?: boolean;
  blocks?: ModuleContentBlock[];
  content_markdown?: string;
  mindmap_tree?: MindmapNode | null;
  mermaid_diagram?: string;
  visual_mermaid?: string | null;
  visual_svg?: string | null;
  key_formulas?: string[];
  virtual_lab_topic?: string | null;
  virtual_lab_html?: string | null;
  virtual_lab_source?: 'ai' | 'template_fallback' | 'library_reuse' | string | null;
  virtual_lab_title?: string | null;
  reused_from_library?: boolean;
  library_asset_id?: string | null;
  match_score?: number | null;
  badge?: string | null;
  lesson_source?: string | null;
  lab_reused_from_library?: boolean;
  lab_library_asset_id?: string | null;
  lab_match_score?: number | null;
  lab_badge?: string | null;
  mini_check: Question[];
  completed_at?: string | null;
  mini_check_score?: number | null;
}

export interface LearningPath {
  id: string;
  topic: string;
  subject?: string;
  grade?: string;
  grade_level?: string;
  education_level?: EducationLevel | string;
  source_filename?: string | null;
  user_id?: string | null;
  self_level?: string;
  goal?: string;
  current_level?: string;
  learning_goal?: string;
  status?: 'diagnostic_pending' | 'active' | 'completed' | string;
  diagnostic_questions: DiagnosticQuestion[];
  diagnostic_report?: DiagnosticReport | null;
  modules: LearningModule[];
  related_library_assets?: LibraryMatchItem[];
  progress_percent?: number;
  created_at?: string;
  updated_at?: string;
  is_local_only?: boolean;
}

export interface WasmParseResult {
  questions: Array<{
    id: string;
    content: string;
    options: string[];
    correct_index: number | null;
    explanation: string;
    topic_tag: string;
    difficulty: Difficulty;
  }>;
  confidence: number;
  warnings: string[];
  detected_answer_key_count: number;
}

export interface WasmScoreDraftResult {
  score: number;
  correct_count: number;
  total_questions: number;
  details: Array<{
    question_id: string;
    selected_index: number | null;
    correct_index: number | null;
    is_correct: boolean;
  }>;
}

export interface WasmCsvUserRow {
  username: string;
  email: string;
  full_name: string;
  role: UserRole;
  password: string;
}

export interface WasmCsvUsersResult {
  users: WasmCsvUserRow[];
  errors: Array<{ row: number; message: string }>;
}

export interface WasmGuessFlag {
  question_id: string;
  time_ms: number;
  difficulty: string;
  reason: string;
}

export interface WasmCompressResult {
  compressed: string;
  original_bytes: number;
  compressed_bytes: number;
  saved_percent: number;
}

export interface ExamDraft {
  share_code: string;
  attempt_id?: string;
  student_name?: string;
  class_name?: string;
  answers: Record<string, number>;
  tf_answers?: Record<string, Record<string, boolean>>;
  short_answers?: Record<string, string>;
  essay_texts?: Record<string, string>;
  essay_media?: Record<string, Array<{ id: string; url: string; file_name?: string }>>;
  question_timings?: Record<string, number>;
  tab_switch_count: number;
  updated_at: number;
}

export interface PendingCheatLogEvent {
  id: string;
  event_type: string;
  detail: string;
  timestamp_ms: number;
  retry_count?: number;
}

/**
 * Full offline-resilient active exam session snapshot stored in IndexedDB v4 (`exam_sessions`).
 * Enables seamless mid-exam F5 reload & network-drop continuation with exact timer, answers, flags & passages.
 */
export interface ExamSessionSnapshot {
  share_code: string;
  attempt_id: string;
  exam_meta: PublicExamResponse;
  questions: Question[];
  passages: ReadingPassage[];
  student_name: string;
  class_name: string;
  sub_exam_code?: string | null;
  section_order: ExamSection[];
  hide_group_titles: boolean;
  restart_numbering_per_part: boolean;
  total_score_centi?: number | null;
  exam_mode: 'EXAM' | 'PRACTICE';
  is_unlimited_time: boolean;
  started_at_ms: number;
  ends_at_ms: number | null;
  remaining_sec: number;
  elapsed_sec: number;
  answers: AttemptAnswerState;
  question_flags: Record<string, boolean>;
  timings_ms: Record<string, number>;
  tab_switch_count: number;
  pending_cheat_logs: PendingCheatLogEvent[];
  dirty_sync: boolean;
  updated_at_ms: number;
}

export interface LocalSubmissionRecord {
  id: string;
  exam_id?: string;
  exam_title?: string;
  share_code?: string;
  student_name: string;
  class_name?: string;
  answers?: Array<{ question_id: string; selected_index: number | null }>;
  score: number | null;
  correct_count?: number;
  total_questions: number;
  time_spent_seconds: number;
  tab_switch_count: number;
  submitted_at: string;
}

export interface CacheStats {
  hits: number;
  misses: number;
  hit_rate: number;
}

export type LibraryAssetType = 'LESSON' | 'INTERACTIVE_LAB' | 'MODEL_2D' | 'MODEL_3D';

export interface LibraryManifestItem {
  id: string;
  slug: string;
  title: string;
  asset_type?: LibraryAssetType;
  content_type?: string;
  dimension?: '2D' | '3D' | string;
  subject: string;
  education_level?: EducationLevel | string;
  grade?: string;
  grade_level?: string;
  chapter?: string;
  description?: string;
  keywords?: string[];
  normalized_keywords?: string[] | string;
  is_verified?: boolean;
  verified_by?: string | null;
  is_hidden?: boolean;
  is_completed?: boolean;
  quiz_passed?: boolean;
  upvotes?: number;
  usage_count?: number;
  upvoted?: boolean;
  can_delete?: boolean;
  creator_id?: string;
  creator_name?: string;
  created_by?: string;
  flag_count?: number;
  updated_at?: string;
  created_at?: string;
}

export interface LibraryFlagEntry {
  reason: string;
  reporter: string;
  created_at: string;
}

export interface LibraryItem extends LibraryManifestItem {
  html_content?: string;
  lab_html_code?: string | null;
  content_markdown?: string | null;
  mindmap_tree?: MindmapNode | null;
  flags?: LibraryFlagEntry[];
}

export interface LibraryMatchItem {
  id: string;
  slug: string;
  title: string;
  asset_type: LibraryAssetType;
  subject: string;
  grade_level?: string;
  score: number;
  tier: 'high' | 'medium' | 'low';
  is_verified?: boolean;
  usage_count?: number;
  upvotes?: number;
  badge?: string;
}

export interface LibraryMatchResponse {
  query: string;
  best_match?: LibraryMatchItem | null;
  best_score?: number;
  tier?: 'high' | 'medium' | 'low';
  matches: LibraryMatchItem[];
}

export interface NormalizeKeywordsResult {
  normalized_text: string;
  keywords: string[];
}

export interface ScoreLibraryMatchResult {
  score: number;
  tier: 'high' | 'medium' | 'low';
  matched_keywords: string[];
}

export interface FuzzySearchHit {
  id: string;
  score: number;
  matched_fields: string[];
}

export interface FuzzySearchResult {
  results: FuzzySearchHit[];
  total: number;
  elapsed_us: number;
}

export interface JsonCompressResult {
  minified: string;
  original_bytes: number;
  minified_bytes: number;
  saved_percent: number;
  error?: string;
}

export interface TimingAnalysisResult {
  answered_count: number;
  total_questions: number;
  total_ms: number;
  avg_ms: number;
  median_ms: number;
  min_ms: number;
  max_ms: number;
  fast_count: number;
  pacing_status: 'good' | 'rushed' | 'slow' | 'idle';
  summary: string;
}

export interface FeaturedExam {
  id?: string;
  title: string;
  subject?: string;
  grade?: string;
  share_code: string;
  question_count?: number;
  duration_minutes?: number;
}

export interface QueuedSubmission {
  id: string;
  share_code: string;
  payload_json: string;
  original_bytes: number;
  compressed_bytes: number;
  student_name: string;
  created_at: number;
  retry_count: number;
  last_error?: string;
}

export interface QuestionFlag {
  key: string;
  share_code: string;
  question_id: string;
  flagged: boolean;
  note?: string;
  updated_at: number;
}
