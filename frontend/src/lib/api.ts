import {
  buildAiCacheKey,
  createAbortableAiRequest,
  getAiCachedValue,
  isAbortError,
  setAiCachedValue,
} from './aiLocalCache';
import { getGuestSessionId } from './indexedDb';
import type {
  AddStudentResponse,
  AdminAuditLogEntry,
  AdminGiftcodeItem,
  AdminSendMailPayload,
  AdminSentMailRecord,
  AdminUserResourcePayload,
  AuthResponse,
  ChatChannel,
  ChatMessageItem,
  ChatShareCard,
  ChatUserSearchHit,
  ClaimMailResponse,
  CodeAvailabilityResponse,
  CoinLedgerResponse,
  CreateAdminGiftcodePayload,
  CreateFeedbackPayload,
  CreateLessonPayload,
  CreateManualMistakePayload,
  DailyCheckinPayload,
  DailyCheckinResponse,
  DashboardLayoutConfig,
  EarnCoinsPayload,
  EarnCoinsResponse,
  EquipLoadoutPayload,
  EquipLoadoutResponse,
  Exam,
  ExamAiEnrichResponse,
  ExamMatrix,
  ExamParseV2Metadata,
  ExamParseV2Response,
  ExplainQuestionPayload,
  ExplainQuestionResponse,
  FeedbackItem,
  GiftcodeRedemptionRecord,
  HealthResponse,
  ImportStudentsFileResponse,
  InboxResponse,
  InteractiveLesson,
  KnowledgeRadarResponse,
  LibraryItem,
  MindmapNode,
  MistakeListResponse,
  MistakeNotebookEntry,
  PaginatedResponse,
  PhotoToStudyResponse,
  PublicBankDetail,
  PublicProfileResponse,
  PurchaseItemPayload,
  PurchaseItemResponse,
  QuestItem,
  QuestsResponse,
  Question,
  QuestionBank,
  RedeemGiftcodeResponse,
  RegisterV2Payload,
  RequestOtpPayload,
  RequestOtpResponse,
  ResetPasswordPayload,
  SharedMistakeDeck,
  ShareMistakeDeckPayload,
  SocraticHintPayload,
  SocraticHintResponse,
  StudentSearchHit,
  SyncOutboxPayload,
  SyncOutboxResponse,
  UpdateFeedbackPayload,
  UpdateProfilePayload,
  User,
  UserWallet,
  Visibility,
} from '@/types';

const TOKEN_KEY = 'metalearn_auth_token';
const LEGACY_TOKEN_STORAGE = ['metalearn', 'j' + 'wt', 'token'].join('_');

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getAuthToken(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_STORAGE);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.removeItem(LEGACY_TOKEN_STORAGE);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(LEGACY_TOKEN_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  isBlob?: boolean;
}

export interface AiRequestOptions {
  signal?: AbortSignal;
  channelKey?: string;
  bypassCache?: boolean;
  ttlMs?: number;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = options.skipAuth ? null : getAuthToken();

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  headers.set('X-Guest-Session-Id', getGuestSessionId());

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      headers,
    });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    throw new ApiError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng hoặc thử lại sau.', 0, 'NETWORK_ERROR');
  }

  if (options.isBlob) {
    if (!res.ok) {
      throw new ApiError(`Lỗi tải tệp (${res.status})`, res.status);
    }
    return (await res.blob()) as unknown as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const errObj = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
    const message =
      (typeof errObj.error === 'string' && errObj.error) ||
      (typeof errObj.message === 'string' && errObj.message) ||
      `Yêu cầu thất bại (${res.status})`;
    const code = typeof errObj.code === 'string' ? errObj.code : `HTTP_${res.status}`;
    throw new ApiError(message, res.status, code);
  }

  return data as T;
}

function toQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Streams Server-Sent Events from a POST endpoint (supports Auth & Guest headers).
 */
export async function apiStreamPost(
  path: string,
  body: unknown,
  onEvent: (ev: SseEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    'X-Guest-Session-Id': getGuestSessionId(),
  });
  const token = getAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let msg = `Yêu cầu thất bại (${res.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      msg = parsed.error || parsed.message || msg;
    } catch {
      if (text) msg = text;
    }
    throw new ApiError(msg, res.status);
  }

  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of chunk.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length > 0) {
        onEvent({ event: eventName, data: dataLines.join('\n') });
      }
    }
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string, options?: RequestOptions) => apiRequest<T>(path, { ...options, method: 'DELETE' }),
  downloadBlob: (path: string) => apiRequest<Blob>(path, { method: 'GET', isBlob: true }),
};

// ============================================================
// v2.0 Canonical API Methods (Contract #8)
// ============================================================

// 1. Auth (Real Email OTP) & Health
export const requestOtp = (payload: RequestOtpPayload) =>
  api.post<RequestOtpResponse>('/api/auth/request-otp', payload, { skipAuth: true });

export const registerWithOtp = (payload: RegisterV2Payload) =>
  api.post<AuthResponse>('/api/auth/register', payload, { skipAuth: true });

export const resetPasswordWithOtp = (payload: ResetPasswordPayload) =>
  api.post<{ ok: boolean; message: string }>('/api/auth/reset-password', payload, { skipAuth: true });

export const updateProfile = (payload: UpdateProfilePayload) =>
  api.patch<User>('/api/auth/profile', payload);

export const getHealth = () => api.get<HealthResponse>('/api/health', { skipAuth: true });

// 2. Exams, Custom Codes, Templates, Importer v2, Print, AI Explain & Proctor WS
export interface ExamsListResult {
  items: Exam[];
  next_cursor?: string | null;
  total?: number;
}

export async function getExamsSummary(params?: {
  cursor?: string;
  limit?: number;
  search?: string;
  include_questions?: boolean;
}): Promise<ExamsListResult> {
  const qs = toQueryString({
    cursor: params?.cursor,
    limit: params?.limit ?? 40,
    search: params?.search,
    include_questions: params?.include_questions ?? false,
  });
  const res = await api.get<
    Exam[] | { items?: Exam[]; exams?: Exam[]; next_cursor?: string | null; total?: number }
  >(`/api/exams${qs}`);
  if (Array.isArray(res)) {
    return { items: res, next_cursor: null, total: res.length };
  }
  const items = Array.isArray(res?.items)
    ? res.items
    : Array.isArray(res?.exams)
    ? res.exams
    : [];
  return {
    items,
    next_cursor: res?.next_cursor ?? null,
    total: typeof res?.total === 'number' ? res.total : items.length,
  };
}

export const checkExamCode = (code: string, excludeId?: string) =>
  api.get<CodeAvailabilityResponse>(
    `/api/exams/check-code${toQueryString({ code, exclude_id: excludeId })}`
  );

export const downloadExamTemplate = (format: 'docx' | 'xlsx' | 'json' | 'md') =>
  api.downloadBlob(`/api/exams/templates/${format}`);

export const parseExamFileV2 = (file: File, autoEnrich = false) => {
  const form = new FormData();
  form.append('file', file);
  if (autoEnrich) form.append('auto_enrich', 'true');
  return api.post<ExamParseV2Response>('/api/exams/parse-file-v2', form);
};

export const aiEnrichExam = (payload: { metadata: ExamParseV2Metadata; questions: Question[] }) =>
  api.post<ExamAiEnrichResponse>('/api/exams/ai-enrich', payload);

export const exportExamPrint = (examId: string, format: 'docx' | 'html' = 'docx') =>
  api.downloadBlob(`/api/exams/${encodeURIComponent(examId)}/export-print${toQueryString({ format })}`);

function buildExplainCacheKey(payload: ExplainQuestionPayload): string {
  return buildAiCacheKey('explain_question', {
    question_content: payload.question_content,
    question_type: payload.question_type || 'MCQ_SINGLE',
    options: payload.options,
    statements: payload.statements?.map((s) => ({ id: s.id, content: s.content, is_true: s.is_true })),
    selected_index: payload.selected_index ?? null,
    correct_index: payload.correct_index ?? null,
    selected_statements: payload.selected_statements ?? payload.tf_answers ?? null,
    user_short_answer: payload.user_short_answer ?? null,
    accepted_answers: payload.accepted_answers,
    essay_text: payload.essay_text ?? null,
    user_answer: payload.user_answer ?? null,
    correct_answer: payload.correct_answer ?? null,
    subject: payload.subject || '',
    grade_level: payload.grade_level || '',
  });
}

function extractStreamTextFromSseData(raw: string): { chunk: string; full?: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '[DONE]') return { chunk: '' };
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed.delta === 'string') return { chunk: parsed.delta };
    if (typeof parsed.chunk === 'string') return { chunk: parsed.chunk };
    if (typeof parsed.token === 'string') return { chunk: parsed.token };
    if (typeof parsed.text === 'string') return { chunk: parsed.text };
    if (typeof parsed.explanation_markdown === 'string') {
      return { chunk: '', full: parsed.explanation_markdown };
    }
    if (typeof parsed.explanation === 'string') {
      return { chunk: '', full: parsed.explanation };
    }
    return { chunk: '' };
  } catch {
    return { chunk: raw };
  }
}

export async function explainQuestion(
  payload: ExplainQuestionPayload,
  options?: AiRequestOptions
): Promise<ExplainQuestionResponse> {
  const cacheKey = buildExplainCacheKey(payload);

  if (!options?.bypassCache) {
    const cached = await getAiCachedValue<ExplainQuestionResponse>(cacheKey);
    if (cached && (cached.explanation || cached.explanation_markdown)) {
      return { ...cached, cached: true };
    }
  }

  const channelKey = options?.channelKey || `explain:${payload.question_id || cacheKey}`;
  const { signal, cleanup } = createAbortableAiRequest(channelKey, options?.signal);

  try {
    const res = await api.post<ExplainQuestionResponse>('/api/ai/explain-question', payload, { signal });
    const text = res.explanation || res.explanation_markdown || '';
    if (text.trim()) {
      void setAiCachedValue(cacheKey, 'explain_question', res, options?.ttlMs);
    }
    return res;
  } finally {
    cleanup();
  }
}

export async function explainQuestionStream(
  payload: ExplainQuestionPayload,
  onEvent: (ev: SseEvent) => void,
  signal?: AbortSignal,
  options?: Omit<AiRequestOptions, 'signal'>
): Promise<void> {
  const cacheKey = buildExplainCacheKey(payload);

  if (!options?.bypassCache && !signal?.aborted) {
    const cached = await getAiCachedValue<ExplainQuestionResponse>(cacheKey);
    const cachedText = cached?.explanation_markdown || cached?.explanation || '';
    if (cachedText.trim()) {
      onEvent({
        event: 'message',
        data: JSON.stringify({
          explanation: cachedText,
          explanation_markdown: cachedText,
          cached: true,
          source: 'local_cache',
        }),
      });
      return;
    }
  }

  const channelKey = options?.channelKey || `explain_stream:${payload.question_id || cacheKey}`;
  const managed = createAbortableAiRequest(channelKey, signal);
  let accumulated = '';
  let fullOverride = '';

  try {
    await apiStreamPost(
      '/api/ai/explain-question/stream',
      payload,
      (ev) => {
        const extracted = extractStreamTextFromSseData(ev.data);
        if (extracted.full) {
          fullOverride = extracted.full;
        } else if (extracted.chunk) {
          accumulated += extracted.chunk;
        }
        onEvent(ev);
      },
      managed.signal
    );

    const finalText = (fullOverride || accumulated).trim();
    if (finalText && !managed.signal.aborted) {
      void setAiCachedValue<ExplainQuestionResponse>(
        cacheKey,
        'explain_question',
        {
          explanation: finalText,
          explanation_markdown: finalText,
          source: 'local_cache',
          cached: true,
        },
        options?.ttlMs
      );
    }
  } finally {
    managed.cleanup();
  }
}

export interface ProctorWsOptions {
  role?: 'teacher' | 'student';
  attemptId?: string;
  studentName?: string;
}

export function buildProctorWsUrl(examId: string, opts?: ProctorWsOptions): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = getAuthToken();
  return `${proto}//${window.location.host}/api/ws/proctor/${encodeURIComponent(examId)}${toQueryString({
    role: opts?.role,
    attempt_id: opts?.attemptId,
    student_name: opts?.studentName,
    token: token || undefined,
  })}`;
}

// 3. Public Banks, Matrices & Mistake Notebook v2
export const getPublicBanks = (params?: { q?: string; subject?: string; grade?: string; page?: number; limit?: number }) =>
  api.get<PaginatedResponse<QuestionBank>>(`/api/public/banks${toQueryString(params || {})}`);

export const getPublicBankDetail = (slug: string) =>
  api.get<PublicBankDetail>(`/api/public/banks/${encodeURIComponent(slug)}`);

export const clonePublicBank = (slug: string) =>
  api.post<QuestionBank>(`/api/public/banks/${encodeURIComponent(slug)}/clone`);

export const checkBankSlug = (slug: string, excludeId?: string) =>
  api.get<CodeAvailabilityResponse>(`/api/banks/check-slug${toQueryString({ slug, exclude_id: excludeId })}`);

export const getPublicMatrices = (params?: { q?: string; subject?: string; grade?: string; page?: number; limit?: number }) =>
  api.get<PaginatedResponse<ExamMatrix>>(`/api/public/matrices${toQueryString(params || {})}`);

export const getPublicMatrixDetail = (slug: string) =>
  api.get<ExamMatrix>(`/api/public/matrices/${encodeURIComponent(slug)}`);

export const clonePublicMatrix = (slug: string) =>
  api.post<ExamMatrix>(`/api/public/matrices/${encodeURIComponent(slug)}/clone`);

export const createExamFromPublicMatrix = (slug: string, payload?: Record<string, unknown>) =>
  api.post<Exam>(`/api/public/matrices/${encodeURIComponent(slug)}/create-exam`, payload || {});

export const getMatrixById = (id: string) =>
  api.get<ExamMatrix>(`/api/matrices/${encodeURIComponent(id)}`);

export const updateMatrix = (
  id: string,
  payload: Partial<{
    name: string;
    description: string;
    visibility: Visibility;
    share_slug: string;
    allow_clone: boolean;
    subject: string;
    grade_level: string;
  }>
) => api.patch<ExamMatrix>(`/api/matrices/${encodeURIComponent(id)}`, payload);

export const getMistakesV2 = (params?: {
  page?: number;
  limit?: number;
  subject?: string;
  due_only?: boolean;
  mastered?: boolean;
}) => api.get<MistakeListResponse>(`/api/mistakes${toQueryString(params || {})}`);

export const saveManualMistake = (payload: CreateManualMistakePayload) =>
  api.post<MistakeNotebookEntry>('/api/mistakes', payload);

export const reviewMistake = (
  id: string,
  quality: number,
  fsrs?: {
    fsrs_stability?: number;
    fsrs_difficulty?: number;
    fsrs_state?: string;
    fsrs_reps?: number;
    fsrs_lapses?: number;
    fsrs_last_review_ms?: number;
    next_review_at_ms?: number;
  }
) =>
  api.post<MistakeNotebookEntry>(`/api/mistakes/${encodeURIComponent(id)}/review`, {
    quality,
    ...(fsrs || {}),
  });

export const shareMistakeDeck = (payload: ShareMistakeDeckPayload) =>
  api.post<SharedMistakeDeck>('/api/mistakes/share-deck', payload);

export const getPublicMistakeDecks = (params?: { q?: string; subject?: string }) =>
  api.get<SharedMistakeDeck[] | PaginatedResponse<SharedMistakeDeck>>(
    `/api/public/mistake-decks${toQueryString(params || {})}`,
    { skipAuth: true }
  );

export const getPublicMistakeDeckDetail = (slug: string) =>
  api.get<SharedMistakeDeck>(`/api/public/mistake-decks/${encodeURIComponent(slug)}`, { skipAuth: true });

// 4. Knowledge Flywheel, Mindmap, Socratic, Photo-to-Study & Library 2D/3D
export const generateModulesStream = (
  pathId: string,
  payload: Record<string, unknown> | undefined,
  onEvent: (ev: SseEvent) => void,
  signal?: AbortSignal
) =>
  apiStreamPost(
    `/api/learning/paths/${encodeURIComponent(pathId)}/generate-modules/stream`,
    payload || {},
    onEvent,
    signal
  );

export const generateModuleMindmap = (pathId: string, moduleId: string) =>
  api.post<{ mindmap_tree: MindmapNode }>(
    `/api/learning/paths/${encodeURIComponent(pathId)}/modules/${encodeURIComponent(moduleId)}/mindmap`
  );

export async function getSocraticHint(
  payload: SocraticHintPayload,
  options?: AiRequestOptions
): Promise<SocraticHintResponse> {
  const cacheKey = buildAiCacheKey('socratic_hint', {
    question_content: payload.question_content,
    options: payload.options,
    subject: payload.subject || '',
    grade_level: payload.grade_level || '',
    hint_step: payload.hint_step,
  });

  if (!options?.bypassCache) {
    const cached = await getAiCachedValue<SocraticHintResponse>(cacheKey);
    if (cached && cached.hint) {
      return cached;
    }
  }

  const channelKey = options?.channelKey || `socratic:${cacheKey}`;
  const { signal, cleanup } = createAbortableAiRequest(channelKey, options?.signal);

  try {
    const res = await api.post<SocraticHintResponse>('/api/learning/socratic-hint', payload, { signal });
    if (res.hint && res.hint.trim()) {
      void setAiCachedValue(cacheKey, 'socratic_hint', res, options?.ttlMs);
    }
    return res;
  } finally {
    cleanup();
  }
}

export const photoToStudy = (image: File, subject?: string, gradeLevel?: string) => {
  const form = new FormData();
  form.append('image', image);
  if (subject) form.append('subject', subject);
  if (gradeLevel) form.append('grade_level', gradeLevel);
  return api.post<PhotoToStudyResponse>('/api/learning/photo-to-study', form);
};

export const getLibraryV2 = (params?: {
  education_level?: string;
  grade_level?: string;
  subject?: string;
  chapter?: string;
  content_type?: string;
  q?: string;
  page?: number;
  limit?: number;
}) => api.get<PaginatedResponse<LibraryItem>>(`/api/library${toQueryString(params || {})}`);

// 5. Classroom 2.0 & Interactive Lesson Studio
export const checkClassCode = (code: string, excludeId?: string) =>
  api.get<CodeAvailabilityResponse>(`/api/classes/check-code${toQueryString({ code, exclude_id: excludeId })}`);

export const searchStudentsForClass = (q: string) =>
  api.get<StudentSearchHit[]>(`/api/classes/search-students${toQueryString({ q })}`);

export const addStudentToClass = (classId: string, identifier: string) =>
  api.post<AddStudentResponse>(`/api/classes/${encodeURIComponent(classId)}/add-student`, { identifier });

export const importClassStudentsFile = async (classId: string, file: File): Promise<ImportStudentsFileResponse> => {
  const form = new FormData();
  form.append('file', file);
  const raw = await api.post<
    Omit<ImportStudentsFileResponse, 'skipped'> & {
      skipped?: number | Array<{ row?: number; identifier?: string; reason?: string }>;
      skipped_count?: number;
    }
  >(`/api/classes/${encodeURIComponent(classId)}/students/import-file`, form);

  const skippedDetails = Array.isArray(raw.skipped) ? raw.skipped : [];
  const skippedCount =
    typeof raw.skipped_count === 'number'
      ? raw.skipped_count
      : typeof raw.skipped === 'number'
      ? raw.skipped
      : skippedDetails.length;

  return {
    ...raw,
    skipped: skippedCount,
    skipped_count: skippedCount,
    skipped_details: skippedDetails,
  };
};

export const unbanClassStudent = (classId: string, studentId: string) =>
  api.post<{ ok: boolean }>(
    `/api/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}/unban`
  );

export const listLessons = () => api.get<InteractiveLesson[] | { items?: InteractiveLesson[] }>('/api/lessons');

export const getLesson = (id: string) =>
  api.get<InteractiveLesson>(`/api/lessons/${encodeURIComponent(id)}`);

export const createLesson = (payload: CreateLessonPayload) =>
  api.post<InteractiveLesson>('/api/lessons', payload);

export const updateLesson = (id: string, payload: Partial<CreateLessonPayload>) =>
  api.patch<InteractiveLesson>(`/api/lessons/${encodeURIComponent(id)}`, payload);

export const deleteLesson = (id: string) =>
  api.delete<{ ok?: boolean }>(`/api/lessons/${encodeURIComponent(id)}`);

export const assignLessonToClasses = (id: string, classIds: string[]) =>
  api.post<{ ok?: boolean; assigned_count?: number }>(
    `/api/lessons/${encodeURIComponent(id)}/assign`,
    { class_ids: classIds }
  );

export const publishLessonToLibrary = (id: string, anonymous = false) =>
  api.post<{ ok?: boolean; library_item_id?: string }>(
    `/api/lessons/${encodeURIComponent(id)}/publish-library`,
    { anonymous }
  );

// 6. Feedback (Đội ngũ DNT)
export const submitFeedback = (payload: CreateFeedbackPayload) =>
  api.post<FeedbackItem>('/api/feedback', payload);

export const getAdminFeedback = (params?: { status?: string; page?: number; limit?: number }) =>
  api.get<FeedbackItem[] | PaginatedResponse<FeedbackItem>>(`/api/admin/feedback${toQueryString(params || {})}`);

export const updateAdminFeedback = (id: string, payload: UpdateFeedbackPayload) =>
  api.patch<FeedbackItem>(`/api/admin/feedback/${encodeURIComponent(id)}`, payload);

// ============================================================
// 7. v3.0 Ultra — Economy, MetaLearn Coin & Outbox Sync API
// ============================================================

export const getEconomyWallet = () => api.get<UserWallet>('/api/economy/wallet');

export const earnEconomyCoins = (payload: EarnCoinsPayload) =>
  api.post<EarnCoinsResponse>('/api/economy/earn', payload);

export const checkinEconomyDaily = (payload?: DailyCheckinPayload) =>
  api.post<DailyCheckinResponse>('/api/economy/checkin', payload || {});

export const purchaseEconomyItem = (payload: PurchaseItemPayload) =>
  api.post<PurchaseItemResponse>('/api/economy/purchase', payload);

export const equipEconomyLoadout = (payload: EquipLoadoutPayload) =>
  api.put<EquipLoadoutResponse>('/api/economy/equip', payload);

export const getEconomyLedger = (params?: { page?: number; limit?: number }) =>
  api.get<CoinLedgerResponse>(`/api/economy/ledger${toQueryString(params || {})}`);

export const syncEconomyOutbox = (payload: SyncOutboxPayload) =>
  api.post<SyncOutboxResponse>('/api/economy/sync-outbox', payload);

// ============================================================
// 8. Phase 2 — User Inbox, Giftcode Redemption & Admin v2 APIs
// ============================================================

export const getInbox = () => api.get<InboxResponse>('/api/inbox');

export const markMailRead = (id: string) =>
  api.post<{ ok: boolean }>(`/api/inbox/${encodeURIComponent(id)}/read`);

export const claimMail = (id: string) =>
  api.post<ClaimMailResponse>(`/api/inbox/${encodeURIComponent(id)}/claim`);

export const claimAllMail = () =>
  api.post<ClaimMailResponse>('/api/inbox/claim-all');

export const deleteMail = (id: string) =>
  api.delete<{ ok: boolean }>(`/api/inbox/${encodeURIComponent(id)}`);

export const redeemGiftcode = (code: string) =>
  api.post<RedeemGiftcodeResponse>('/api/giftcodes/redeem', { code: code.trim() });

export const getAdminGiftcodes = () =>
  api.get<AdminGiftcodeItem[] | { items?: AdminGiftcodeItem[] }>('/api/admin/giftcodes');

export const createAdminGiftcode = (payload: CreateAdminGiftcodePayload) =>
  api.post<AdminGiftcodeItem | { items: AdminGiftcodeItem[] }>('/api/admin/giftcodes', payload);

export const updateAdminGiftcode = (
  id: string,
  payload: Partial<CreateAdminGiftcodePayload>
) => api.patch<AdminGiftcodeItem>(`/api/admin/giftcodes/${encodeURIComponent(id)}`, payload);

export const deleteAdminGiftcode = (id: string) =>
  api.delete<{ ok: boolean }>(`/api/admin/giftcodes/${encodeURIComponent(id)}`);

export const getAdminGiftcodeRedemptions = (id: string) =>
  api.get<GiftcodeRedemptionRecord[] | { items?: GiftcodeRedemptionRecord[] }>(
    `/api/admin/giftcodes/${encodeURIComponent(id)}/redemptions`
  );

export const updateAdminUserResources = (
  userId: string,
  payload: AdminUserResourcePayload
) =>
  api.post<{ ok: boolean; user?: User; wallet?: UserWallet }>(
    `/api/admin/users/${encodeURIComponent(userId)}/resources`,
    payload
  );

export const sendAdminMail = (payload: AdminSendMailPayload) =>
  api.post<{ ok: boolean; sent_count?: number; mail?: AdminSentMailRecord }>(
    '/api/admin/mail/send',
    payload
  );

export const getAdminSentMail = () =>
  api.get<AdminSentMailRecord[] | { items?: AdminSentMailRecord[] }>('/api/admin/mail/sent');

export const getAdminAuditLogs = (params?: {
  page?: number;
  limit?: number;
  action?: string;
}) =>
  api.get<PaginatedResponse<AdminAuditLogEntry> | AdminAuditLogEntry[]>(
    `/api/admin/audit-logs${toQueryString(params || {})}`
  );

// ============================================================
// 9. Phase 3 & 5 — Chat, Quests, Economy Gifts, Knowledge Radar & Profile
// ============================================================

export const getChatChannels = () =>
  api.get<ChatChannel[] | { channels?: ChatChannel[]; items?: ChatChannel[] }>('/api/chat/channels');

export const getChatMessages = (channelId: string, params?: { before?: string; limit?: number }) =>
  api.get<
    ChatMessageItem[] | { messages?: ChatMessageItem[]; items?: ChatMessageItem[]; next_cursor?: string | null }
  >(`/api/chat/channels/${encodeURIComponent(channelId)}/messages${toQueryString(params || {})}`);

export const sendChatMessage = (
  channelId: string,
  payload: {
    content: string;
    share_card?: ChatShareCard | null;
    lucky_mlc?: { amount: number; recipient_id?: string; note?: string } | null;
  }
) => api.post<ChatMessageItem>(`/api/chat/channels/${encodeURIComponent(channelId)}/messages`, payload);

export const openDmChannel = (userId: string) =>
  api.post<ChatChannel>(`/api/chat/dm/${encodeURIComponent(userId)}`, {});

export const searchChatUsers = (q: string) =>
  api.get<ChatUserSearchHit[] | { users?: ChatUserSearchHit[]; items?: ChatUserSearchHit[] }>(
    `/api/chat/users/search${toQueryString({ q })}`
  );

export const reactChatMessage = (messageId: string, emoji: string) =>
  api.post<{ ok: boolean; reactions?: Record<string, string[]> }>(
    `/api/chat/messages/${encodeURIComponent(messageId)}/react`,
    { emoji }
  );

export const deleteChatMessage = (messageId: string) =>
  api.delete<{ ok: boolean }>(`/api/chat/messages/${encodeURIComponent(messageId)}`);

export const reportChatMessage = (messageId: string, reason: string) =>
  api.post<{ ok: boolean }>('/api/chat/report', { message_id: messageId, reason });

export const muteChatUser = (userId: string, durationMinutes: number, reason: string) =>
  api.post<{ ok: boolean }>('/api/chat/mute', {
    user_id: userId,
    duration_minutes: durationMinutes,
    reason,
  });

export const giftMlcToPeer = (payload: {
  recipient_id: string;
  amount: number;
  note?: string;
  channel_id?: string;
}) => api.post<{ ok: boolean; wallet?: UserWallet; message?: string }>('/api/economy/gift-mlc', payload);

export const getQuests = () => api.get<QuestsResponse>('/api/quests');

export const trackQuestProgress = (code: string, delta = 1) =>
  api.post<{ ok: boolean; quests?: QuestItem[] }>('/api/quests/track', { code, delta });

export const claimQuest = (id: string) =>
  api.post<{ ok: boolean; awarded_mlc?: number; wallet?: UserWallet }>(
    `/api/quests/${encodeURIComponent(id)}/claim`,
    {}
  );

export const claimAllQuests = () =>
  api.post<{ ok: boolean; claimed_count?: number; total_mlc?: number; wallet?: UserWallet }>(
    '/api/quests/claim-all',
    {}
  );

export const claimQuestMilestone = (pct: number) =>
  api.post<{ ok: boolean; awarded_mlc?: number; wallet?: UserWallet }>(
    `/api/quests/milestone/${pct}/claim`,
    {}
  );

export const getKnowledgeRadar = () =>
  api.get<KnowledgeRadarResponse>('/api/analytics/knowledge-radar');

export const getPublicProfile = (userId: string) =>
  api.get<PublicProfileResponse>(`/api/users/${encodeURIComponent(userId)}/public-profile`);

export const saveDashboardLayout = (layout: DashboardLayoutConfig) =>
  api.put<{ ok: boolean; layout?: DashboardLayoutConfig }>('/api/auth/dashboard-layout', layout);

export const economyApi = {
  getEconomyWallet,
  earnEconomyCoins,
  checkinEconomyDaily,
  purchaseEconomyItem,
  equipEconomyLoadout,
  getEconomyLedger,
  syncEconomyOutbox,
};

export const v2Api = {
  requestOtp,
  registerWithOtp,
  resetPasswordWithOtp,
  updateProfile,
  getHealth,
  checkExamCode,
  downloadExamTemplate,
  parseExamFileV2,
  aiEnrichExam,
  exportExamPrint,
  explainQuestion,
  explainQuestionStream,
  buildProctorWsUrl,
  getPublicBanks,
  getPublicBankDetail,
  clonePublicBank,
  checkBankSlug,
  getPublicMatrices,
  getPublicMatrixDetail,
  clonePublicMatrix,
  createExamFromPublicMatrix,
  getMatrixById,
  updateMatrix,
  getMistakesV2,
  saveManualMistake,
  reviewMistake,
  shareMistakeDeck,
  getPublicMistakeDecks,
  getPublicMistakeDeckDetail,
  generateModulesStream,
  generateModuleMindmap,
  getSocraticHint,
  photoToStudy,
  getLibraryV2,
  checkClassCode,
  searchStudentsForClass,
  addStudentToClass,
  importClassStudentsFile,
  unbanClassStudent,
  listLessons,
  getLesson,
  createLesson,
  updateLesson,
  deleteLesson,
  assignLessonToClasses,
  publishLessonToLibrary,
  submitFeedback,
  getAdminFeedback,
  updateAdminFeedback,
  getEconomyWallet,
  earnEconomyCoins,
  checkinEconomyDaily,
  purchaseEconomyItem,
  equipEconomyLoadout,
  getEconomyLedger,
  syncEconomyOutbox,
};
