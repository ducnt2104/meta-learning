import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Maximize2,
  Send,
  ShieldAlert,
  Sparkles,
  WifiOff,
  XCircle,
  ArrowLeft,
  Save,
  Timer,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, ApiError } from '@/lib/api';
import {
  deleteExamDraft,
  getGuestSessionId,
  getQuestionFlags,
  loadExamDraft,
  saveExamDraft,
  saveLocalSubmission,
  setQuestionFlag,
} from '@/lib/indexedDb';
import { enqueueOfflineSubmission } from '@/lib/offlineQueue';
import { analyzeTimingLocal } from '@/lib/wasm';
import { formatDurationSeconds, formatScore, optionLetter } from '@/lib/format';
import type {
  ExamStartResponse,
  PublicExamResponse,
  Question,
  SubmissionResult,
  TimingAnalysisResult,
} from '@/types';

type RoomPhase = 'lobby' | 'taking' | 'submitted';

export function ExamRoomPage() {
  const { shareCode = '' } = useParams<{ shareCode: string }>();
  const normalizedCode = shareCode.toUpperCase();
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();

  const [phase, setPhase] = useState<RoomPhase>('lobby');
  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<PublicExamResponse | null>(null);
  const [loadError, setLoadError] = useState('');

  // Lobby inputs
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [starting, setStarting] = useState(false);

  // Active exam state
  const [attemptId, setAttemptId] = useState<string>('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [optionOrders, setOptionOrders] = useState<Record<string, number[]>>({});
  // Answers map stores ORIGINAL option index keyed by question_id
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [timingsMs, setTimingsMs] = useState<Record<string, number>>({});
  const [tabSwitches, setTabSwitches] = useState(0);
  const [antiCheatWarning, setAntiCheatWarning] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [expiresAtClientMs, setExpiresAtClientMs] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const autoSubmitRef = useRef(false);
  const startedAtClientRef = useRef<number>(Date.now());
  const qFocusedAtRef = useRef<{ id: string; t: number } | null>(null);

  // Result state & mobile bottom sheet & optimistic flags
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [queuedOfflineMeta, setQueuedOfflineMeta] = useState<{ origBytes: number; compBytes: number } | null>(null);
  const [timingSummary, setTimingSummary] = useState<TimingAnalysisResult | null>(null);
  const [flaggedMap, setFlaggedMap] = useState<Record<string, boolean>>({});
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetStartYRef = useRef<number | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [explainingId, setExplainingId] = useState<string | null>(null);

  useEffect(() => {
    if (!normalizedCode) return;
    getQuestionFlags(normalizedCode).then(setFlaggedMap).catch(() => {});
  }, [normalizedCode]);

  const toggleFlag = useCallback(
    (qId: string) => {
      const prev = Boolean(flaggedMap[qId]);
      const next = !prev;
      setFlaggedMap((m) => ({ ...m, [qId]: next }));
      setQuestionFlag(normalizedCode, qId, next).catch(() => {
        setFlaggedMap((m) => ({ ...m, [qId]: prev }));
      });
    },
    [flaggedMap, normalizedCode]
  );

  useEffect(() => {
    if (user?.full_name && !studentName) {
      setStudentName(user.full_name);
    }
  }, [user, studentName]);

  useEffect(() => {
    if (!normalizedCode) return;
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError('');
      try {
        const res = await api.get<PublicExamResponse>(`/api/public/exams/${normalizedCode}`);
        if (!active) return;
        setExam(res);
        const draft = await loadExamDraft(normalizedCode);
        if (draft && draft.student_name && !studentName) {
          setStudentName(draft.student_name);
        }
        if (draft && draft.class_name) {
          setClassName(draft.class_name);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Không tìm thấy đề thi với mã này.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode]);

  const persistDraft = useCallback(
    (nextAnswers: Record<string, number>, nextSwitches: number, nextAttempt = attemptId) => {
      saveExamDraft({
        share_code: normalizedCode,
        attempt_id: nextAttempt,
        student_name: studentName,
        class_name: className,
        answers: nextAnswers,
        question_timings: timingsMs,
        tab_switch_count: nextSwitches,
        updated_at: Date.now(),
      }).then(() => setLastSavedAt(Date.now()));
    },
    [normalizedCode, attemptId, studentName, className, timingsMs]
  );

  // Anti-cheat listeners while taking exam
  useEffect(() => {
    if (phase !== 'taking') return;

    const onVisibility = () => {
      if (document.hidden) {
        setTabSwitches((prev) => {
          const next = prev + 1;
          setAntiCheatWarning(
            `Cảnh báo: Hệ thống phát hiện bạn vừa rời khỏi màn hình thi (${next} lần). Lượt chuyển tab được ghi nhận cùng bài nộp.`
          );
          persistDraft(answers, next);
          return next;
        });
      }
    };

    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        setAntiCheatWarning('Bạn đã thoát chế độ toàn màn hình. Vui lòng quay lại để tiếp tục làm bài tập trung.');
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [phase, answers, persistDraft]);

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (submitting || phase !== 'taking') return;
      setSubmitting(true);
      setConfirmSubmitOpen(false);

      const finalTimings = { ...timingsMs };
      if (qFocusedAtRef.current) {
        const { id, t } = qFocusedAtRef.current;
        finalTimings[id] = (finalTimings[id] || 0) + Math.max(0, Math.round(performance.now() - t));
      }

      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtClientRef.current) / 1000));
      const submitPayload = {
        attempt_id: attemptId,
        student_name: studentName.trim(),
        class_name: className.trim(),
        guest_session_id: getGuestSessionId(),
        answers: Object.entries(answers).map(([question_id, selected_index]) => ({
          question_id,
          selected_index,
        })),
        question_timings: Object.entries(finalTimings).map(([question_id, time_ms]) => ({
          question_id,
          time_ms,
        })),
        tab_switch_count: tabSwitches,
        time_spent_seconds: elapsedSec,
      };

      // Local WASM timing analytics shown immediately on result/review
      analyzeTimingLocal(finalTimings, questions.length)
        .then(setTimingSummary)
        .catch(() => {});

      try {
        const res = await api.post<SubmissionResult>(`/api/public/exams/${normalizedCode}/submit`, submitPayload);

        setResult(res);
        setQueuedOfflineMeta(null);
        setPhase('submitted');
        await deleteExamDraft(normalizedCode);
        await saveLocalSubmission({
          id: res.id || res.submission_id || `${normalizedCode}_${Date.now()}`,
          exam_id: res.exam_id || exam?.id || '',
          exam_title: res.exam_title || exam?.title || '',
          share_code: normalizedCode,
          student_name: studentName.trim(),
          class_name: className.trim(),
          answers: Object.entries(answers).map(([question_id, selected_index]) => ({
            question_id,
            selected_index,
          })),
          score: res.score ?? 0,
          correct_count: res.correct_count ?? 0,
          total_questions: res.total_questions || questions.length,
          time_spent_seconds: res.time_spent_seconds ?? elapsedSec,
          tab_switch_count: tabSwitches,
          submitted_at: new Date().toISOString(),
        });

        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        toast.success(isAuto ? 'Hết giờ làm bài! Hệ thống đã tự động nộp bài.' : 'Đã nộp bài thi thành công!');
      } catch (err) {
        const isNetworkFail =
          (err instanceof ApiError && (err.status === 0 || err.status >= 502)) ||
          (typeof navigator !== 'undefined' && !navigator.onLine);
        if (isNetworkFail) {
          const queued = await enqueueOfflineSubmission(normalizedCode, studentName.trim(), submitPayload);
          setQueuedOfflineMeta({ origBytes: queued.original_bytes, compBytes: queued.compressed_bytes });
          setResult({
            id: queued.id,
            exam_id: exam?.id || '',
            student_name: studentName.trim(),
            class_name: className.trim(),
            score: null,
            total_questions: questions.length,
            time_spent_seconds: elapsedSec,
            tab_switch_count: tabSwitches,
            show_result_immediately: false,
          });
          setPhase('submitted');
          toast.warning('Mất mạng — bài làm đã nén & xếp hàng tự nộp ngay khi có Internet!');
        } else {
          toast.error(err instanceof Error ? err.message : 'Lỗi nộp bài — bản nháp vẫn an toàn trên thiết bị.');
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      phase,
      timingsMs,
      normalizedCode,
      attemptId,
      studentName,
      className,
      answers,
      tabSwitches,
      exam,
      questions.length,
      toast,
    ]
  );

  // Server-synced countdown timer
  useEffect(() => {
    if (phase !== 'taking' || !expiresAtClientMs) return;
    autoSubmitRef.current = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((expiresAtClientMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !autoSubmitRef.current) {
        autoSubmitRef.current = true;
        handleSubmitExam(true);
      }
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [phase, expiresAtClientMs, handleSubmitExam]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam) return;
    if (!studentName.trim()) {
      toast.warning('Vui lòng nhập họ và tên trước khi bắt đầu.');
      return;
    }
    const requireClass = exam.ask_class_name ?? exam.settings?.require_class_name ?? false;
    if (requireClass && !className.trim()) {
      toast.warning('Đề thi yêu cầu nhập tên lớp.');
      return;
    }

    setStarting(true);
    try {
      const res = await api.post<ExamStartResponse>(`/api/public/exams/${normalizedCode}/start`, {
        student_name: studentName.trim(),
        class_name: className.trim(),
        guest_session_id: getGuestSessionId(),
      });

      const serverDeltaMs = res.expires_at_ms - res.server_time_ms;
      const clientExpiry = Date.now() + Math.max(1000, serverDeltaMs);
      setAttemptId(res.attempt_id);
      setQuestions(res.questions || []);
      setOptionOrders(res.option_orders || {});
      setExpiresAtClientMs(clientExpiry);
      setRemainingSec(Math.ceil(serverDeltaMs / 1000));
      startedAtClientRef.current = Date.now();

      // Restore draft answers if matching attempt or fresh reload on same share_code
      const draft = await loadExamDraft(normalizedCode);
      if (draft && draft.answers && Object.keys(draft.answers).length > 0) {
        setAnswers(draft.answers);
        setTabSwitches(draft.tab_switch_count || 0);
        toast.info('Đã khôi phục các đáp án đã lưu nháp trước đó.');
      } else {
        setAnswers({});
        setTabSwitches(0);
        persistDraft({}, 0, res.attempt_id);
      }

      setPhase('taking');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể bắt đầu làm bài.');
    } finally {
      setStarting(false);
    }
  };

  const handleSelectAnswer = useCallback(
    (qId: string, originalOptIdx: number) => {
      const now = performance.now();
      if (qFocusedAtRef.current) {
        const { id, t } = qFocusedAtRef.current;
        const delta = Math.max(0, Math.round(now - t));
        setTimingsMs((prev) => ({ ...prev, [id]: (prev[id] || 0) + delta }));
      }
      qFocusedAtRef.current = { id: qId, t: now };

      setAnswers((prev) => {
        const next = { ...prev, [qId]: originalOptIdx };
        persistDraft(next, tabSwitches);
        return next;
      });
    },
    [persistDraft, tabSwitches]
  );

  // Exam Keyboard Shortcuts (1-4 / A-D select, Arrows navigate, F bookmark)
  useEffect(() => {
    if (phase !== 'taking' || questions.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmSubmitOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;

      const q = questions[focusedIdx];
      if (!q) return;

      const key = e.key.toLowerCase();
      let dispIdx = -1;
      if (key === '1' || key === 'a') dispIdx = 0;
      else if (key === '2' || key === 'b') dispIdx = 1;
      else if (key === '3' || key === 'c') dispIdx = 2;
      else if (key === '4' || key === 'd') dispIdx = 3;

      if (dispIdx >= 0 && dispIdx < q.options.length) {
        e.preventDefault();
        const origIdx = q.option_order?.[dispIdx] ?? optionOrders[q.id]?.[dispIdx] ?? dispIdx;
        handleSelectAnswer(q.id, origIdx);
        return;
      }

      if (key === 'f') {
        e.preventDefault();
        toggleFlag(q.id);
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = Math.min(questions.length - 1, focusedIdx + 1);
        setFocusedIdx(next);
        document.getElementById(`exam-q-${next}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = Math.max(0, focusedIdx - 1);
        setFocusedIdx(prev);
        document.getElementById(`exam-q-${prev}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, questions, focusedIdx, confirmSubmitOpen, optionOrders, handleSelectAnswer, toggleFlag]);

  const requestFullscreen = () => {
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const handleExplainQuestion = async (questionId: string, content: string, options: string[], selectedIdx: number | null, correctIdx: number | null) => {
    setExplainingId(questionId);
    try {
      const res = await api.post<{ explanation?: string; answer?: string }>('/api/ai/explain-question', {
        question_content: content,
        options,
        selected_index: selectedIdx,
        correct_index: correctIdx,
        subject: exam?.subject || '',
      });
      setAiExplanations((prev) => ({
        ...prev,
        [questionId]: res.explanation || res.answer || 'Không có giải thích trả về.',
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gọi AI giải thích câu hỏi.');
    } finally {
      setExplainingId(null);
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải thông tin phòng thi..." />
      </Layout>
    );
  }

  if (loadError || !exam) {
    return (
      <Layout>
        <EmptyState
          icon={AlertTriangle}
          title="Không thể truy cập phòng thi"
          description={loadError || 'Mã đề thi không hợp lệ hoặc đã ngừng phát hành.'}
          action={
            <Link to="/join" className="btn-primary">
              <ArrowLeft className="h-4 w-4" /> Nhập mã khác
            </Link>
          }
        />
      </Layout>
    );
  }

  // ==================== LOBBY ====================
  if (phase === 'lobby') {
    const requireLogin = exam.require_login ?? exam.settings?.require_login ?? false;
    const requireClass = exam.ask_class_name ?? exam.settings?.require_class_name ?? false;
    const durationMin = exam.duration_minutes ?? exam.settings?.duration_minutes ?? 45;
    const loginRequired = requireLogin && !isAuthenticated;
    return (
      <Layout>
        <div className="mx-auto max-w-xl py-4">
          <div className="card p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-accent font-mono">Mã đề: {exam.share_code}</span>
              {exam.subject && <span className="badge-neutral">{exam.subject}</span>}
              <span className="badge-neutral">{exam.question_count} câu hỏi</span>
              <span className="badge-neutral">{durationMin} phút</span>
            </div>

            <h1 className="mt-3 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{exam.title}</h1>
            {exam.description && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{exam.description}</p>}

            {loginRequired ? (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40">
                <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                  Đề thi này yêu cầu đăng nhập tài khoản trước khi làm bài.
                </p>
                <Link to="/login" state={{ from: `/exam/${normalizedCode}` }} className="btn-primary mt-3 text-xs">
                  Đăng nhập để tiếp tục
                </Link>
              </div>
            ) : (
              <form onSubmit={handleStartExam} className="mt-6 space-y-4">
                <div>
                  <label className="label">Họ và tên thí sinh</label>
                  <input
                    className="input"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Nguyễn Minh Khang"
                    required
                  />
                </div>
                <div>
                  <label className="label">
                    Lớp {requireClass ? '(bắt buộc)' : '(tùy chọn)'}
                  </label>
                  <input
                    className="input"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="10A1"
                    required={requireClass}
                  />
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                  <p className="font-semibold text-zinc-800 dark:text-zinc-200">Lưu ý phòng thi:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    <li>Hệ thống tự lưu nháp vào thiết bị sau mỗi câu trả lời.</li>
                    <li>Mọi thao tác chuyển tab/rời màn hình sẽ được thống kê gửi giáo viên.</li>
                    <li>Khi đồng hồ về 00:00, bài làm sẽ tự động nộp.</li>
                  </ul>
                </div>

                <button type="submit" disabled={starting} className="btn-accent w-full py-2.5">
                  {starting ? 'Đang tạo phiên thi...' : 'Bắt đầu làm bài'}
                </button>
              </form>
            )}
          </div>
        </div>
      </Layout>
    );
  }

  // ==================== SUBMITTED RESULT ====================
  if (phase === 'submitted' && result) {
    const examShowResult = exam.show_result_immediately ?? exam.settings?.show_result_immediately ?? true;
    const showDetails = result.show_result_immediately !== false && examShowResult !== false;

    return (
      <Layout>
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="card p-6 sm:p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Đã nộp bài thành công!</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Thí sinh: <strong>{studentName}</strong>
              {className ? ` • Lớp ${className}` : ''}
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Điểm số</p>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {showDetails && result.score !== null ? `${formatScore(result.score)}/10` : 'Đang ẩn'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Thời gian làm bài</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatDurationSeconds(result.time_spent_seconds || 0)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Số lần chuyển tab</p>
                <p
                  className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                    result.tab_switch_count > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {result.tab_switch_count}
                </p>
              </div>
            </div>

            {queuedOfflineMeta && (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  Bài nộp đã được lưu an toàn vào hàng đợi ngoại tuyến ({queuedOfflineMeta.compBytes}/{queuedOfflineMeta.origBytes} bytes) và sẽ tự đồng bộ ngay khi có mạng.
                </span>
              </div>
            )}

            {timingSummary && timingSummary.answered_count > 0 && (
              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 text-left text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  <Timer className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                  Phân tích tốc độ làm bài (WASM Local)
                </p>
                <p className="text-zinc-600 dark:text-zinc-300">{timingSummary.summary}</p>
                <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-zinc-500">
                  <span>TB: {(timingSummary.avg_ms / 1000).toFixed(1)}s/câu</span>
                  <span>Trung vị: {(timingSummary.median_ms / 1000).toFixed(1)}s</span>
                  <span>Câu &lt;3s: {timingSummary.fast_count}</span>
                </div>
              </div>
            )}

            {!showDetails && !queuedOfflineMeta && (
              <p className="mt-4 text-xs text-zinc-500">
                Giáo viên đã cấu hình ẩn điểm và đáp án chi tiết ngay sau khi nộp.
              </p>
            )}

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link to="/join" className="btn-secondary text-xs">
                Làm đề khác
              </Link>
              <Link to={isAuthenticated ? '/dashboard' : '/learn'} className="btn-primary text-xs">
                {isAuthenticated ? 'Về bảng học tập' : 'Khám phá Học thích ứng AI'}
              </Link>
            </div>
          </div>

          {showDetails && result.details && result.details.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Chi tiết từng câu hỏi</h2>
              {result.details.map((d, idx) => {
                const qFallback = questions.find((x) => x.id === d.question_id);
                const content = d.content || qFallback?.content || `Câu ${idx + 1}`;
                let options: string[] = d.options || [];
                if (options.length === 0 && qFallback?.options) {
                  const unshuffled: string[] = [];
                  qFallback.options.forEach((opt, dispIdx) => {
                    const origIdx = qFallback.option_order?.[dispIdx] ?? optionOrders[qFallback.id]?.[dispIdx] ?? dispIdx;
                    unshuffled[origIdx] = opt;
                  });
                  options = unshuffled.map((v, i) => v ?? qFallback.options[i] ?? '');
                }
                const aiExp = aiExplanations[d.question_id];

                return (
                  <div key={d.question_id} className="card p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-500">Câu {idx + 1}</span>
                      {d.is_correct ? (
                        <span className="badge-success">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Chính xác
                        </span>
                      ) : (
                        <span className="badge-danger">
                          <XCircle className="h-3.5 w-3.5" /> Chưa đúng
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      <MathText text={content} block />
                    </div>

                    {options.length > 0 && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {options.map((opt, oi) => {
                          const isCorrect = d.correct_index === oi;
                          const isSelected = d.selected_index === oi;
                          let cls = 'border-zinc-200 bg-zinc-50/60 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400';
                          if (isCorrect) {
                            cls = 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200';
                          } else if (isSelected && !isCorrect) {
                            cls = 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200';
                          }
                          return (
                            <div key={oi} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${cls}`}>
                              <span className="font-mono font-semibold">{optionLetter(oi)}.</span>
                              <MathText text={opt} className="min-w-0 flex-1" />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {d.explanation && (
                      <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                        <strong className="font-semibold">Lời giải gốc:</strong> <MathText text={d.explanation} />
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleExplainQuestion(d.question_id, content, options, d.selected_index, d.correct_index)}
                        disabled={explainingId === d.question_id}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                        {explainingId === d.question_id ? 'AI đang phân tích...' : 'Hỏi AI giải thích câu này'}
                      </button>
                    </div>

                    {aiExp && (
                      <div className="mt-3 rounded-xl border border-accent-200 bg-accent-50/70 p-3.5 text-xs leading-relaxed text-zinc-800 dark:border-accent-900/60 dark:bg-accent-950/35 dark:text-zinc-200">
                        <p className="mb-1 flex items-center gap-1.5 font-semibold text-accent-700 dark:text-accent-300">
                          <Sparkles className="h-3.5 w-3.5" /> Trợ giảng AI giải thích
                        </p>
                        <MathText text={aiExp} block />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Layout>
    );
  }

  // ==================== TAKING EXAM ====================
  const answeredCount = Object.keys(answers).length;
  const urgent = remainingSec <= 120;

  return (
    <Layout>
      <div className="space-y-5 pb-20 lg:pb-0">
        {/* Sticky Exam Control Bar */}
        <div className="card sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{exam.title}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums">
                Đã làm: <strong>{answeredCount}/{questions.length}</strong>
              </span>
              {lastSavedAt && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Save className="h-3 w-3" /> Đã lưu nháp
                </span>
              )}
              {tabSwitches > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="h-3 w-3" /> Rời tab: {tabSwitches}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={requestFullscreen}
              className="btn-ghost hidden px-2 py-1.5 sm:inline-flex"
              title="Chế độ toàn màn hình"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                urgent
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100'
              }`}
            >
              <Clock className="h-4 w-4" />
              {formatDurationSeconds(remainingSec)}
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              disabled={submitting}
              className="btn-accent text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Nộp bài
            </button>
          </div>
        </div>

        {/* Anti-cheat warning banner */}
        {antiCheatWarning && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{antiCheatWarning}</span>
            </div>
            <button type="button" onClick={() => setAntiCheatWarning(null)} className="shrink-0 font-semibold underline">
              Đã hiểu
            </button>
          </div>
        )}

        {/* Questions + Side Map */}
        <div className="no-print hidden items-center gap-2 text-[11px] text-zinc-500 sm:flex">
          <span className="rounded border border-zinc-200 bg-white px-2 py-0.5 font-mono dark:border-zinc-800 dark:bg-zinc-900">
            1–4 / A–D: Chọn · ←/→: Chuyển câu · F: Cắm cờ
          </span>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_240px]">
          <div className="space-y-4">
            {questions.map((q, qIdx) => {
              const isFocused = qIdx === focusedIdx;
              return (
                <div
                  key={q.id}
                  id={`exam-q-${qIdx}`}
                  onClick={() => setFocusedIdx(qIdx)}
                  className={`card scroll-mt-24 p-5 transition-colors ${
                    isFocused ? 'border-accent-400 dark:border-accent-700' : ''
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 items-center rounded-md bg-zinc-900 px-2 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                        Câu {qIdx + 1}
                      </span>
                      {answers[q.id] !== undefined && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Đã chọn</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleFlag(q.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                        flaggedMap[q.id]
                          ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'border-zinc-200 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400'
                      }`}
                      title="Đánh dấu xem lại"
                    >
                      <Bookmark className="h-3 w-3" />
                      {flaggedMap[q.id] ? 'Đã đánh dấu' : 'Đánh dấu'}
                    </button>
                  </div>

                  <div className="text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100 sm:text-base">
                    <MathText text={q.content} block />
                  </div>

                  {q.image_url && (
                    <img
                      src={q.image_url}
                      alt={`Hình minh họa câu ${qIdx + 1}`}
                      className="mt-3 max-h-64 rounded-lg border border-zinc-200 object-contain dark:border-zinc-800"
                    />
                  )}

                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {q.options.map((optText, displayIdx) => {
                      const originalIdx = q.option_order?.[displayIdx] ?? optionOrders[q.id]?.[displayIdx] ?? displayIdx;
                      const selected = answers[q.id] === originalIdx;
                      return (
                        <button
                          key={`${q.id}-${displayIdx}`}
                          type="button"
                          onClick={() => handleSelectAnswer(q.id, originalIdx)}
                          className={`flex min-h-[48px] items-start gap-2.5 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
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
                            {optionLetter(displayIdx)}
                          </span>
                          <MathText text={optText} className="min-w-0 flex-1 leading-relaxed" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Question Navigator Sidebar */}
          <aside className="hidden lg:block">
            <div className="card sticky top-20 p-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Danh sách câu hỏi
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {questions.map((q, idx) => {
                  const done = answers[q.id] !== undefined;
                  const flagged = Boolean(flaggedMap[q.id]);
                  const isFocused = idx === focusedIdx;
                  return (
                    <a
                      key={q.id}
                      href={`#exam-q-${idx}`}
                      onClick={() => setFocusedIdx(idx)}
                      className={`relative flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        flagged
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : done
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                      } ${isFocused ? 'ring-2 ring-accent-500/60' : ''}`}
                      title={flagged ? `Câu ${idx + 1} (đã cắm cờ)` : `Câu ${idx + 1}`}
                    >
                      {idx + 1}
                    </a>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className="btn-accent mt-4 w-full text-xs"
                disabled={submitting}
              >
                Nộp bài ({answeredCount}/{questions.length})
              </button>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Touch-Swipeable Bottom Sheet Navigator (< lg) */}
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        <div
          className={`rounded-t-2xl border-t border-zinc-200 bg-white shadow-2xl transition-all duration-200 dark:border-zinc-800 dark:bg-zinc-900 ${
            sheetOpen ? 'max-h-[70vh]' : 'max-h-[58px]'
          } overflow-hidden`}
        >
          <button
            type="button"
            onClick={() => setSheetOpen((o) => !o)}
            onTouchStart={(e) => {
              sheetStartYRef.current = e.touches[0].clientY;
            }}
            onTouchEnd={(e) => {
              if (sheetStartYRef.current === null) return;
              const delta = sheetStartYRef.current - e.changedTouches[0].clientY;
              if (delta > 30) setSheetOpen(true);
              else if (delta < -30) setSheetOpen(false);
              sheetStartYRef.current = null;
            }}
            className="flex w-full flex-col items-center px-4 pb-2.5 pt-2 text-xs font-medium text-zinc-700 dark:text-zinc-200"
          >
            <span className="mb-1.5 h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            <div className="flex w-full items-center justify-between">
              <span className="tabular-nums">
                Bảng câu hỏi: <strong>{answeredCount}/{questions.length}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-accent-600 dark:text-accent-400">
                {sheetOpen ? 'Thu gọn' : 'Mở danh sách'}
                {sheetOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </span>
            </div>
          </button>

          {sheetOpen && (
            <div className="max-h-[55vh] overflow-y-auto px-4 pb-5 pt-2">
              <div className="grid grid-cols-6 gap-2">
                {questions.map((q, idx) => {
                  const done = answers[q.id] !== undefined;
                  const flagged = Boolean(flaggedMap[q.id]);
                  return (
                    <a
                      key={q.id}
                      href={`#exam-q-${idx}`}
                      onClick={() => {
                        setFocusedIdx(idx);
                        setSheetOpen(false);
                      }}
                      className={`flex h-11 items-center justify-center rounded-xl border font-mono text-xs font-semibold ${
                        flagged
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : done
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-zinc-200 bg-white text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                      }`}
                    >
                      {idx + 1}
                    </a>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  setConfirmSubmitOpen(true);
                }}
                className="btn-accent mt-4 w-full py-2.5 text-sm"
                disabled={submitting}
              >
                Nộp bài ({answeredCount}/{questions.length})
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmSubmitOpen}
        destructive={false}
        title="Xác nhận nộp bài thi?"
        description={
          answeredCount < questions.length
            ? `Bạn mới trả lời ${answeredCount}/${questions.length} câu hỏi. Vẫn còn ${questions.length - answeredCount} câu bỏ trống. Bạn chắc chắn muốn nộp bài ngay?`
            : `Bạn đã trả lời đầy đủ ${questions.length}/${questions.length} câu hỏi. Sẵn sàng nộp bài và chấm điểm?`
        }
        confirmLabel="Nộp bài ngay"
        loading={submitting}
        onConfirm={() => handleSubmitExam(false)}
        onClose={() => setConfirmSubmitOpen(false)}
      />
    </Layout>
  );
}
