import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileUp,
  FlaskConical,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, getAuthToken } from '@/lib/api';
import {
  deleteLocalLearningPath,
  getGuestSessionId,
  getLocalLearningPaths,
  saveLocalLearningPath,
} from '@/lib/indexedDb';
import { compressText } from '@/lib/wasm';
import { difficultyLabel, formatDateTime, formatDurationSeconds, optionLetter } from '@/lib/format';
import type { DiagnosticQuestion, LearningPath, LibraryMatchItem, LibraryMatchResponse } from '@/types';

const QUICK_TOPICS = [
  'Định luật Ôm & mạch điện song song',
  'Chuyển động ném xiên',
  'Hàm số bậc hai Parabol',
  'Tốc độ phản ứng hóa học',
];

const LEVELS = [
  { value: 'lost_root', label: 'Mất gốc', desc: 'Cần xây lại từ khái niệm cơ bản nhất' },
  { value: 'basic', label: 'Biết cơ bản', desc: 'Nhớ định nghĩa nhưng hay sai khi giải bài' },
  { value: 'intermediate', label: 'Khá', desc: 'Làm được bài chuẩn, cần hiểu sâu bản chất' },
  { value: 'advanced', label: 'Muốn nâng cao', desc: 'Chinh phục câu vận dụng cao & sáng tạo' },
];

const GOALS = [
  { value: 'understand', label: 'Hiểu bản chất', desc: 'Tập trung trực quan hóa & thí nghiệm ảo' },
  { value: 'classroom', label: 'Làm bài tập trên lớp', desc: 'Luyện kỹ năng giải nhanh, chắc công thức' },
  { value: 'exam_top', label: 'Ôn thi 9–10', desc: 'Phát hiện bẫy trắc nghiệm & lỗi sai tinh vi' },
];

type Stage = 'input' | 'onboarding' | 'diagnostic';

export function LearnPage() {
  const { isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [stage, setStage] = useState<Stage>('input');
  const [topic, setTopic] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [compressInfo, setCompressInfo] = useState<{ saved: number; bytes: number } | null>(null);
  const [extracting, setExtracting] = useState(false);

  const [level, setLevel] = useState('basic');
  const [levelNote, setLevelNote] = useState('');
  const [goal, setGoal] = useState('understand');
  const [goalNote, setGoalNote] = useState('');
  const [startingDiagnostic, setStartingDiagnostic] = useState(false);
  const [cacheHint, setCacheHint] = useState<{ cached: boolean; tier?: string } | null>(null);
  const [streamExpected, setStreamExpected] = useState(8);
  const [streamingMore, setStreamingMore] = useState(false);
  const [streamSource, setStreamSource] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);

  // Warm-up connection & cache check when user selects level/goal
  useEffect(() => {
    if (stage !== 'onboarding' || !topic.trim()) {
      setCacheHint(null);
      return;
    }
    const levelObj = LEVELS.find((l) => l.value === level);
    const goalObj = GOALS.find((g) => g.value === goal);
    let active = true;
    const t = window.setTimeout(() => {
      api
        .post<{ cached: boolean; tier?: string }>('/api/learning/warmup', {
          topic: topic.trim(),
          self_level: levelObj?.label || level,
          goal: goalObj?.label || goal,
        })
        .then((res) => { if (active) setCacheHint(res); })
        .catch(() => { if (active) setCacheHint(null); });
    }, 150);
    return () => { active = false; window.clearTimeout(t); };
  }, [stage, topic, level, goal]);

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  // Diagnostic state
  const [activePath, setActivePath] = useState<LearningPath | null>(null);
  const [questions, setQuestions] = useState<DiagnosticQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [timingsMs, setTimingsMs] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [submittingDiag, setSubmittingDiag] = useState(false);
  const [relatedLabs, setRelatedLabs] = useState<LibraryMatchItem[]>([]);
  const questionStartRef = useRef<number>(performance.now());
  const autoSubmittedRef = useRef(false);
  const relatedLabReqRef = useRef(0);

  useEffect(() => {
    return () => {
      relatedLabReqRef.current += 1;
    };
  }, []);

  // Saved paths
  const [savedPaths, setSavedPaths] = useState<LearningPath[]>([]);
  const [loadingPaths, setLoadingPaths] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<LearningPath | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPaths = useCallback(async () => {
    setLoadingPaths(true);
    try {
      const local = await getLocalLearningPaths();
      let remote: LearningPath[] = [];
      try {
        const res = await api.get<LearningPath[] | { paths?: LearningPath[] }>('/api/learning/paths');
        remote = Array.isArray(res) ? res : res?.paths || [];
      } catch {
        // Offline / DB disconnected fallback cleanly to IndexedDB
      }
      const map = new Map<string, LearningPath>();
      for (const p of local) map.set(p.id, { ...p, is_local_only: true });
      for (const p of remote) map.set(p.id, { ...p, is_local_only: false });
      const merged = Array.from(map.values()).sort((a, b) =>
        (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '')
      );
      setSavedPaths(merged);
    } finally {
      setLoadingPaths(false);
    }
  }, []);

  useEffect(() => {
    loadPaths();
  }, [loadPaths, isAuthenticated]);

  // Countdown timer during diagnostic (05:00 exact)
  const recordElapsedForCurrent = useCallback(() => {
    const q = questions[currentIdx];
    if (!q) return timingsMs;
    const elapsed = Math.max(0, Math.round(performance.now() - questionStartRef.current));
    questionStartRef.current = performance.now();
    const updated = { ...timingsMs, [q.id]: (timingsMs[q.id] || 0) + elapsed };
    setTimingsMs(updated);
    return updated;
  }, [questions, currentIdx, timingsMs]);

  const handleSubmitDiagnostic = useCallback(
    async (auto = false) => {
      if (!activePath || submittingDiag) return;
      const finalTimings = recordElapsedForCurrent();
      const reqToken = ++relatedLabReqRef.current;
      setSubmittingDiag(true);
      setRelatedLabs([]);
      // Fetch medium/high (>= 50%) related labs in parallel so students can explore instantly while waiting for AI
      api
        .get<LibraryMatchResponse>(
          `/api/library/match?q=${encodeURIComponent(activePath.topic)}&asset_type=INTERACTIVE_LAB&limit=3`,
          { skipAuth: true }
        )
        .then((res) => {
          if (relatedLabReqRef.current !== reqToken) return;
          const filtered = Array.isArray(res?.matches)
            ? res.matches.filter((m) => m.score >= 50)
            : [];
          if (filtered.length > 0) {
            setRelatedLabs(filtered);
          }
        })
        .catch(() => {});
      try {
        const payload = {
          guest_session_id: getGuestSessionId(),
          answers: questions.map((q) => ({
            question_id: q.id,
            selected_index: answers[q.id] ?? null,
            time_ms: finalTimings[q.id] || 0,
          })),
          timings_ms: finalTimings,
        };
        const updated = await api.post<LearningPath>(`/api/learning/diagnostic/${activePath.id}/submit`, payload);
        await saveLocalLearningPath(updated);
        toast.success(
          auto
            ? 'Hết 05:00 — Hệ thống đã tự động nộp bài chẩn đoán và dựng báo cáo 4 lớp!'
            : 'Đã hoàn tất phân tích 4 lớp và tạo lộ trình học cá nhân hóa!'
        );
        navigate(`/learn/${updated.id}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể nộp bài chẩn đoán');
      } finally {
        relatedLabReqRef.current += 1;
        setSubmittingDiag(false);
      }
    },
    [activePath, submittingDiag, recordElapsedForCurrent, questions, answers, toast, navigate]
  );

  useEffect(() => {
    if (stage !== 'diagnostic') return;
    questionStartRef.current = performance.now();
    autoSubmittedRef.current = false;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            handleSubmitDiagnostic(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [stage, handleSubmitDiagnostic]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    setSourceFilename(file.name);
    try {
      let textContent = '';
      if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
        textContent = await file.text();
      } else {
        const fd = new FormData();
        fd.append('file', file);
        const res = await api.post<{ text?: string; extracted_text?: string; summary?: string }>(
          '/api/learning/extract-document',
          fd
        );
        textContent = res.text || res.extracted_text || res.summary || '';
      }

      if (textContent) {
        const compressed = await compressText(textContent);
        setExtractedText(compressed.compressed);
        setCompressInfo({ saved: compressed.saved_percent, bytes: compressed.compressed_bytes });
        if (!topic.trim()) {
          setTopic(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
        }
        toast.success(`Đã trích xuất tài liệu "${file.name}" (nén gọn ${compressed.saved_percent}%)`);
      } else {
        toast.warning('Không đọc được văn bản từ tệp. Bạn có thể nhập chủ đề trực tiếp.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi trích xuất tài liệu');
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleStartOnboarding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() && !extractedText.trim()) {
      toast.warning('Hãy nhập chủ đề muốn học hoặc tải lên tài liệu học tập.');
      return;
    }
    setStage('onboarding');
  };

  const handleGenerateDiagnostic = async (skipCache = false) => {
    streamAbortRef.current?.abort();
    const ctrl = new AbortController();
    streamAbortRef.current = ctrl;

    setStartingDiagnostic(true);
    setStreamingMore(true);
    setStreamExpected(8);
    setStreamSource('');

    const levelObj = LEVELS.find((l) => l.value === level);
    const goalObj = GOALS.find((g) => g.value === goal);
    const resolvedTopic = topic.trim() || sourceFilename || 'Chủ đề học tập';
    const selfLevelStr = `${levelObj?.label || level}${levelNote.trim() ? ` — ${levelNote.trim()}` : ''}`;
    const goalStr = `${goalObj?.label || goal}${goalNote.trim() ? ` — ${goalNote.trim()}` : ''}`;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Guest-Session-Id': getGuestSessionId(),
      };
      const tok = getAuthToken();
      if (tok) headers.Authorization = `Bearer ${tok}`;

      const resp = await fetch('/api/learning/onboarding-diagnostic/stream', {
        method: 'POST',
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          topic: resolvedTopic,
          document_text: extractedText.slice(0, 6000),
          self_level: selfLevelStr,
          goal: goalStr,
          guest_session_id: getGuestSessionId(),
          skip_cache: skipCache,
        }),
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`Không thể khởi tạo luồng câu hỏi (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let enteredDiag = false;
      let pathId = '';
      const accQs: DiagnosticQuestion[] = [];

      const flushFrame = (rawFrame: string) => {
        let evName = 'message';
        let dataLine = '';
        for (const ln of rawFrame.split('\n')) {
          if (ln.startsWith('event:')) evName = ln.slice(6).trim();
          else if (ln.startsWith('data:')) dataLine += ln.slice(5).trim();
        }
        if (!dataLine) return;
        let payload: Record<string, unknown>;
        try { payload = JSON.parse(dataLine); } catch { return; }

        if (evName === 'meta') {
          pathId = String(payload.path_id || '');
          setStreamExpected(Number(payload.expected_total || 8));
          setStreamSource(String(payload.source || ''));
          setSecondsLeft(Number(payload.time_limit_seconds || 300));
          const initialPath: LearningPath = {
            id: pathId,
            topic: String(payload.topic || resolvedTopic),
            self_level: selfLevelStr,
            goal: goalStr,
            current_level: selfLevelStr,
            learning_goal: goalStr,
            status: 'diagnostic_ready',
            diagnostic_questions: [],
            diagnostic_report: null,
            modules: [],
            guest_session_id: getGuestSessionId(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          setActivePath(initialPath);
          setQuestions([]);
          setAnswers({});
          setTimingsMs({});
          setCurrentIdx(0);
          relatedLabReqRef.current += 1;
          setRelatedLabs([]);
        } else if (evName === 'question') {
          const q = payload.question as DiagnosticQuestion | undefined;
          if (!q) return;
          accQs.push(q);
          setQuestions([...accQs]);
          if (!enteredDiag) {
            enteredDiag = true;
            setStartingDiagnostic(false);
            setStage('diagnostic');
          }
        } else if (evName === 'complete') {
          setStreamingMore(false);
          setStartingDiagnostic(false);
          const src = String(payload.source || '');
          setStreamSource(src);
          if (pathId) {
            const finalPath: LearningPath = {
              id: pathId,
              topic: resolvedTopic,
              self_level: selfLevelStr,
              goal: goalStr,
              current_level: selfLevelStr,
              learning_goal: goalStr,
              status: 'diagnostic_ready',
              diagnostic_questions: [...accQs],
              diagnostic_report: null,
              modules: [],
              guest_session_id: getGuestSessionId(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            saveLocalLearningPath(finalPath).catch(() => {});
            // Trigger deferred explanations quietly in the background
            api.post(`/api/learning/diagnostic/${pathId}/explain-batch`).catch(() => {});
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() || '';
        for (const frame of parts) flushFrame(frame);
      }
      if (buf.trim()) flushFrame(buf);
      setStreamingMore(false);
      if (!enteredDiag) {
        toast.error('Chưa nhận được câu hỏi chẩn đoán. Vui lòng thử lại.');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      toast.error(err instanceof Error ? err.message : 'Không thể khởi tạo bài chẩn đoán');
      setStreamingMore(false);
    } finally {
      setStartingDiagnostic(false);
    }
  };

  const goToQuestion = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= questions.length || nextIdx === currentIdx) return;
    recordElapsedForCurrent();
    setCurrentIdx(nextIdx);
  };

  const handleSelectOption = (qId: string, optIdx: number) => {
    setAnswers((prev) => ({ ...prev, [qId]: optIdx }));
  };

  const handleDeletePath = async () => {
    if (!deleteTarget) return;
    try {
      await deleteLocalLearningPath(deleteTarget.id);
      if (!deleteTarget.is_local_only) {
        await api.delete(`/api/learning/paths/${deleteTarget.id}`).catch(() => {});
      }
      setSavedPaths((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      toast.success('Đã xóa lộ trình học');
    } finally {
      setDeleteTarget(null);
    }
  };

  // ==================== STAGE: DIAGNOSTIC ====================
  if (stage === 'diagnostic' && activePath && questions[currentIdx]) {
    const q = questions[currentIdx];
    const answeredCount = Object.keys(answers).length;
    const isUrgent = secondsLeft <= 60;

    return (
      <Layout>
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="card sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-sm">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Chẩn đoán 5 phút: {activePath.topic}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Đã trả lời {answeredCount}/{questions.length} câu
                {streamingMore && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 text-[10px] font-semibold text-accent-700 dark:bg-accent-950/60 dark:text-accent-300">
                    <Sparkles className="h-2.5 w-2.5 animate-pulse" /> Đã sẵn sàng {questions.length}/{Math.max(streamExpected, questions.length)} câu...
                  </span>
                )}
                {!streamingMore && (streamSource === 'memory_cache' || streamSource === 'mongo_cache') && (
                  <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Cache siêu tốc (&lt;200ms)
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                  isUrgent
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100'
                }`}
              >
                <Clock className="h-4 w-4" />
                {formatDurationSeconds(secondsLeft)}
              </div>
              <button
                type="button"
                onClick={() => handleSubmitDiagnostic(false)}
                disabled={submittingDiag}
                className="btn-accent text-xs"
              >
                {submittingDiag ? 'Đang chấm...' : 'Nộp bài'}
              </button>
            </div>
          </div>

          {/* Related Labs Bar shown while submitting / waiting for AI */}
          {submittingDiag && relatedLabs.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/35">
              <p className="mb-2 font-semibold text-amber-900 dark:text-amber-200">
                Thí nghiệm tương tác liên quan có sẵn — mở xem tức thì trong lúc chờ AI phân tích:
              </p>
              <div className="flex flex-wrap gap-2">
                {relatedLabs.map((lab) => (
                  <a
                    key={lab.id}
                    href={`/library?open=${encodeURIComponent(lab.slug || lab.id)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>{lab.title}</span>
                    <span className="font-mono text-[10px] opacity-75">{Math.round(lab.score)}%</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Question Palette */}
          <div className="flex flex-wrap gap-1.5">
            {questions.map((item, idx) => {
              const answered = answers[item.id] !== undefined;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-9 w-9 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'border-accent-600 bg-accent-600 text-white'
                      : answered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Current Question Card */}
          <div className="card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="badge-neutral font-mono">
                Câu {currentIdx + 1}/{questions.length}
              </span>
              {q.difficulty && <span className="badge-accent">{difficultyLabel(q.difficulty)}</span>}
              {(q.concept_tag || q.topic_tag) && <span className="badge-neutral">{q.concept_tag || q.topic_tag}</span>}
            </div>

            <div className="text-base font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
              <MathText text={q.content} block />
            </div>

            <div className="mt-5 space-y-2.5">
              {q.options.map((opt, oi) => {
                const selected = answers[q.id] === oi;
                return (
                  <button
                    key={oi}
                    type="button"
                    onClick={() => handleSelectOption(q.id, oi)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors ${
                      selected
                        ? 'border-accent-500 bg-accent-50 text-zinc-950 dark:border-accent-600 dark:bg-accent-950/40 dark:text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800/70'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                        selected
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-zinc-300 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {optionLetter(oi)}
                    </span>
                    <MathText text={opt} className="min-w-0 flex-1 leading-relaxed" />
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <button
                type="button"
                className="btn-secondary"
                disabled={currentIdx === 0}
                onClick={() => goToQuestion(currentIdx - 1)}
              >
                Câu trước
              </button>
              {currentIdx < questions.length - 1 ? (
                <button type="button" className="btn-primary" onClick={() => goToQuestion(currentIdx + 1)}>
                  Câu tiếp theo
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-accent"
                  disabled={submittingDiag}
                  onClick={() => handleSubmitDiagnostic(false)}
                >
                  {submittingDiag ? 'Đang phân tích...' : 'Hoàn tất & Xem báo cáo 4 lớp'}
                </button>
              )}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  // ==================== STAGE: ONBOARDING ====================
  if (stage === 'onboarding') {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl space-y-6">
          <div>
            <button
              type="button"
              onClick={() => setStage('input')}
              className="mb-3 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              ← Quay lại chỉnh chủ đề
            </button>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Thiết lập nhanh lộ trình học</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Chủ đề: <strong className="text-zinc-900 dark:text-zinc-100">{topic}</strong>
              {sourceFilename ? ` (tài liệu: ${sourceFilename})` : ''}
            </p>
          </div>

          <div className="card space-y-6 p-5 sm:p-6">
            <div>
              <p className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                1. Mức độ hiện tại của bạn?
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {LEVELS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setLevel(item.value)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      level === item.value
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'
                    }`}
                  >
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.label}</p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{item.desc}</p>
                  </button>
                ))}
              </div>
              <input
                className="input mt-2.5"
                value={levelNote}
                onChange={(e) => setLevelNote(e.target.value)}
                placeholder="Ghi chú thêm (tùy chọn): vd. Em hay nhầm công thức nối tiếp với song song..."
              />
            </div>

            <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
              <p className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">2. Mục tiêu học tập chính?</p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {GOALS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setGoal(item.value)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      goal === item.value
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'
                    }`}
                  >
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.label}</p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{item.desc}</p>
                  </button>
                ))}
              </div>
              <input
                className="input mt-2.5"
                value={goalNote}
                onChange={(e) => setGoalNote(e.target.value)}
                placeholder="Ghi chú mục tiêu (tùy chọn): vd. Chuẩn bị kiểm tra 15 phút ngày mai..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                <p>Bước kế tiếp: Bài chẩn đoán <strong>05:00</strong> (streaming tức thì ngay khi Câu 1 sẵn sàng).</p>
                {cacheHint?.cached && (
                  <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    ⚡ Chủ đề đã có sẵn trong cache — mở tức thì &lt;200ms
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {cacheHint?.cached && (
                  <button
                    type="button"
                    onClick={() => handleGenerateDiagnostic(true)}
                    disabled={startingDiagnostic}
                    className="btn-secondary text-xs"
                  >
                    Tạo bộ câu mới
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleGenerateDiagnostic(false)}
                  disabled={startingDiagnostic}
                  className="btn-accent shrink-0"
                >
                  <Sparkles className="h-4 w-4" />
                  {startingDiagnostic ? 'Đang mở Câu 1...' : 'Bắt đầu chẩn đoán 5 phút'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  // ==================== STAGE: INPUT & SAVED PATHS ====================
  return (
    <Layout>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Học tập Thích ứng AI</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Chẩn đoán năng lực 4 lớp trong 5 phút, sau đó mở khóa từng module có thí nghiệm ảo tương tác.
          </p>
        </div>

        <form onSubmit={handleStartOnboarding} className="card space-y-5 p-5 sm:p-6">
          <div>
            <label className="label" htmlFor="topic-input">
              Bạn muốn học chủ đề nào hôm nay?
            </label>
            <input
              id="topic-input"
              className="input py-2.5 text-base"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Ví dụ: Định luật Ôm và đoạn mạch mắc song song..."
            />
            <div className="mt-2.5 flex flex-wrap gap-2">
              {QUICK_TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-600 transition-colors hover:border-accent-300 hover:bg-accent-50 hover:text-accent-700 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:border-accent-700 dark:hover:bg-accent-950/40 dark:hover:text-accent-300"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Hoặc tải tài liệu bài học (PDF, DOCX, TXT, Ảnh)
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Nội dung được nén gọn cục bộ trước khi gửi AI xây bộ câu hỏi sát bài học.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={extracting}
                className="btn-secondary text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                {extracting ? 'Đang trích xuất...' : 'Chọn tài liệu'}
              </button>
            </div>

            {sourceFilename && (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                <span className="flex items-center gap-2 truncate">
                  <FileUp className="h-3.5 w-3.5 shrink-0" />
                  <strong className="truncate">{sourceFilename}</strong>
                  {compressInfo && (
                    <span className="opacity-80">
                      ({compressInfo.bytes} bytes, giảm {compressInfo.saved}%)
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSourceFilename(null);
                    setExtractedText('');
                    setCompressInfo(null);
                  }}
                  className="ml-2 font-medium underline"
                >
                  Gỡ bỏ
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button type="submit" className="btn-accent px-5">
              Tiếp tục thiết lập
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Saved Learning Paths */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Lộ trình học đã lưu</h2>
            <span className="text-xs text-zinc-500">{savedPaths.length} lộ trình</span>
          </div>

          {loadingPaths ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2].map((i) => (
                <div key={i} className="card h-28 animate-pulse bg-zinc-100 dark:bg-zinc-900" />
              ))}
            </div>
          ) : savedPaths.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Chưa có lộ trình học nào"
              description="Chọn một chủ đề phía trên để làm bài chẩn đoán 5 phút và nhận lộ trình cá nhân hóa đầu tiên."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {savedPaths.map((p) => {
                const totalMod = p.modules?.length || 0;
                const doneMod = p.modules?.filter((m) => m.completed || m.status === 'completed').length || 0;
                const pct = totalMod > 0 ? Math.round((doneMod / totalMod) * 100) : p.progress_percent || 0;

                return (
                  <div key={p.id} className="card flex flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{p.topic}</h3>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="Xóa lộ trình"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <span className="badge-neutral">{p.self_level || p.current_level || 'Cơ bản'}</span>
                        {p.status === 'completed' ? (
                          <span className="badge-success">
                            <CheckCircle2 className="h-3 w-3" /> Hoàn thành
                          </span>
                        ) : p.diagnostic_report ? (
                          <span className="badge-accent">{pct}% tiến độ</span>
                        ) : (
                          <span className="badge-warning">Chờ chẩn đoán</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4">
                      {totalMod > 0 && (
                        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                          <div className="h-full rounded-full bg-accent-600 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{formatDateTime(p.updated_at || p.created_at)}</span>
                        <Link
                          to={`/learn/${p.id}`}
                          className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline dark:text-accent-400"
                        >
                          Mở lộ trình <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa lộ trình học?"
        description={`Bạn có chắc muốn xóa lộ trình "${deleteTarget?.topic || ''}"? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa lộ trình"
        onConfirm={handleDeletePath}
        onClose={() => setDeleteTarget(null)}
      />
    </Layout>
  );
}
