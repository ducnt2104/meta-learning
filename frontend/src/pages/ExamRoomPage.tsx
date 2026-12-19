import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  Lightbulb,
  Lock,
  Maximize2,
  PenTool,
  Save,
  Send,
  ShieldAlert,
  Sigma,
  Sparkles,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { RichQuestionContent } from '@/components/RichQuestionContent';
import { A50AnswerSheet, isQuestionAnswered } from '@/components/A50AnswerSheet';
import { LeaderboardPanel } from '@/components/LeaderboardPanel';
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
import { formatDurationSeconds, formatScore, optionLetter } from '@/lib/format';
import type {
  ExamStartResponse,
  PublicExamResponse,
  Question,
  SubmissionResult,
} from '@/types';
import type { AttemptAnswerState, ExamSection } from '@/types/v2';
import { formatCenti, SECTION_LABELS } from '@/types/v2';

const LazyMathLive = React.lazy(() => import('@/components/MathLiveInput'));
const LazyScratchpad = React.lazy(() => import('@/components/ScratchpadCanvas'));

type RoomPhase = 'lobby' | 'taking' | 'submitted';

interface PracticeFeedback {
  is_correct: boolean;
  awarded_points_centi: number;
  max_points_centi: number;
  hint?: string;
  explanation?: string;
}

const EMPTY_ANSWERS: AttemptAnswerState = {
  mcq: {},
  tf: {},
  short: {},
  essayText: {},
  essayMedia: {},
};

function buildAnswerPayload(state: AttemptAnswerState, questions: Question[]) {
  return questions.map((q) => {
    const qt = q.question_type || 'MCQ_SINGLE';
    if (qt === 'MCQ_SINGLE') {
      return { question_id: q.id, selected_index: state.mcq[q.id] ?? null };
    }
    if (qt === 'TRUE_FALSE_GROUP') {
      return { question_id: q.id, selected_index: null, tf_answers: state.tf[q.id] || {} };
    }
    if (qt === 'SHORT_ANSWER') {
      return { question_id: q.id, selected_index: null, short_answer: state.short[q.id] || '' };
    }
    return {
      question_id: q.id,
      selected_index: null,
      essay_text: state.essayText[q.id] || '',
      essay_media_ids: (state.essayMedia[q.id] || []).map((m) => m.id),
    };
  });
}

export function ExamRoomPage() {
  const { shareCode = '' } = useParams<{ shareCode: string }>();
  const normalizedCode = shareCode.toUpperCase();
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();

  const [phase, setPhase] = useState<RoomPhase>('lobby');
  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<PublicExamResponse | null>(null);
  const [loadError, setLoadError] = useState('');

  // Lobby state
  const [studentName, setStudentName] = useState('');
  const [className, setClassName] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [roomToken, setRoomToken] = useState<string | null>(null);
  const [openCountdownSec, setOpenCountdownSec] = useState<number>(0);
  const [starting, setStarting] = useState(false);

  // Active attempt state
  const [attemptId, setAttemptId] = useState('');
  const [subExamCode, setSubExamCode] = useState<string | null>(null);
  const [sectionOrder, setSectionOrder] = useState<ExamSection[]>(['PART_I', 'PART_II', 'PART_III', 'PART_IV']);
  const [hideGroupTitles, setHideGroupTitles] = useState(false);
  const [restartNumberingPerPart, setRestartNumberingPerPart] = useState(false);
  const [totalScoreCenti, setTotalScoreCenti] = useState<number | null>(null);
  const [examMode, setExamMode] = useState<'EXAM' | 'PRACTICE'>('EXAM');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answerState, setAnswerState] = useState<AttemptAnswerState>(EMPTY_ANSWERS);
  const [timingsMs, setTimingsMs] = useState<Record<string, number>>({});
  const [tabSwitches, setTabSwitches] = useState(0);
  const [antiCheatWarning, setAntiCheatWarning] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [expiresAtClientMs, setExpiresAtClientMs] = useState<number | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [mathPadOpen, setMathPadOpen] = useState<Record<string, boolean>>({});
  const [uploadingEssayImg, setUploadingEssayImg] = useState<string | null>(null);
  const [practiceFeedback, setPracticeFeedback] = useState<Record<string, PracticeFeedback>>({});
  const [flaggedMap, setFlaggedMap] = useState<Record<string, boolean>>({});
  const [focusedIdx, setFocusedIdx] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const autoSubmitRef = useRef(false);
  const startedAtClientRef = useRef<number>(Date.now());
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Result state
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [queuedOfflineMeta, setQueuedOfflineMeta] = useState<{ origBytes: number; compBytes: number } | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [explainingId, setExplainingId] = useState<string | null>(null);

  const draftKey = attemptId ? `${normalizedCode}:${attemptId}` : normalizedCode;

  useEffect(() => {
    if (!normalizedCode) return;
    getQuestionFlags(normalizedCode).then(setFlaggedMap).catch(() => {});
  }, [normalizedCode]);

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
        setExamMode(res.exam_mode || 'EXAM');

        // Resume active server attempt across F5 / device reload if stored locally
        const savedAttemptId = sessionStorage.getItem(`ml_active_attempt_${normalizedCode}`);
        if (savedAttemptId) {
          try {
            const resumed = await api.get<ExamStartResponse & { draft_answers?: Array<{ question_id: string; selected_index?: number | null; tf_answers?: Record<string, boolean>; short_answer?: string; essay_text?: string; essay_media_ids?: string[] }>; cheat_violation_count?: number }>(
              `/api/attempts/${savedAttemptId}/resume`
            );
            if (!active) return;
            const deltaMs = resumed.expires_at_ms - resumed.server_time_ms;
            if (deltaMs > 0) {
              setAttemptId(resumed.attempt_id);
              setSubExamCode(resumed.sub_exam_code || null);
              setSectionOrder(
                resumed.section_order && resumed.section_order.length > 0
                  ? resumed.section_order
                  : ['PART_I', 'PART_II', 'PART_III', 'PART_IV']
              );
              setHideGroupTitles(Boolean(resumed.hide_group_titles));
              setRestartNumberingPerPart(Boolean(resumed.restart_numbering_per_part));
              setTotalScoreCenti(resumed.total_score_centi ?? null);
              setExamMode(resumed.exam_mode || 'EXAM');
              setQuestions(resumed.questions || []);
              setExpiresAtClientMs(Date.now() + deltaMs);
              setRemainingSec(Math.ceil(deltaMs / 1000));
              setTabSwitches(resumed.cheat_violation_count || 0);
              const restored: AttemptAnswerState = { mcq: {}, tf: {}, short: {}, essayText: {}, essayMedia: {} };
              for (const d of resumed.draft_answers || []) {
                if (typeof d.selected_index === 'number') restored.mcq[d.question_id] = d.selected_index;
                if (d.tf_answers) restored.tf[d.question_id] = d.tf_answers;
                if (d.short_answer) restored.short[d.question_id] = d.short_answer;
                if (d.essay_text) restored.essayText[d.question_id] = d.essay_text;
                if (d.essay_media_ids?.length) {
                  restored.essayMedia[d.question_id] = d.essay_media_ids.map((id) => ({ id, url: `/api/media/${id}` }));
                }
              }
              const resumedDraftAt = (resumed as { draft_updated_at_ms?: number | null }).draft_updated_at_ms ?? 0;
              const localDraft = await loadExamDraft(`${normalizedCode}:${resumed.attempt_id}`);
              if (localDraft && localDraft.updated_at > resumedDraftAt) {
                restored.mcq = { ...restored.mcq, ...(localDraft.answers || {}) };
                restored.tf = { ...restored.tf, ...(localDraft.tf_answers || {}) };
                restored.short = { ...restored.short, ...(localDraft.short_answers || {}) };
                restored.essayText = { ...restored.essayText, ...(localDraft.essay_texts || {}) };
                restored.essayMedia = { ...restored.essayMedia, ...(localDraft.essay_media || {}) };
              }
              setAnswerState(restored);
              setPhase('taking');
              toast.info('Đã khôi phục phiên làm bài và đồng hồ từ máy chủ.');
              return;
            }
          } catch {
            sessionStorage.removeItem(`ml_active_attempt_${normalizedCode}`);
          }
        }
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Không tìm thấy đề thi.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [normalizedCode, toast]);

  // Countdown until exam opens if `available_from` is in the future
  useEffect(() => {
    if (phase !== 'lobby' || !exam?.available_from) {
      setOpenCountdownSec(0);
      return;
    }
    const openMs = new Date(exam.available_from).getTime();
    if (Number.isNaN(openMs)) return;
    const tick = () => {
      const serverOffset = exam.server_time_ms ? exam.server_time_ms - Date.now() : 0;
      const left = Math.max(0, Math.ceil((openMs - (Date.now() + serverOffset)) / 1000));
      setOpenCountdownSec(left);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [phase, exam]);

  // Save draft to IndexedDB immediately + debounced 1.5s sync to server
  const scheduleAutosave = useCallback(
    (nextState: AttemptAnswerState, nextSwitches = tabSwitches) => {
      if (!attemptId) return;
      saveExamDraft({
        share_code: draftKey,
        attempt_id: attemptId,
        student_name: studentName,
        class_name: className,
        answers: nextState.mcq,
        tf_answers: nextState.tf,
        short_answers: nextState.short,
        essay_texts: nextState.essayText,
        essay_media: nextState.essayMedia,
        question_timings: timingsMs,
        tab_switch_count: nextSwitches,
        updated_at: Date.now(),
      }).then(() => setLastSavedAt(Date.now()));

      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        api
          .post(`/api/attempts/${attemptId}/autosave`, {
            answers: buildAnswerPayload(nextState, questions),
            question_timings: Object.entries(timingsMs).map(([question_id, time_ms]) => ({ question_id, time_ms })),
            tab_switch_count: nextSwitches,
          })
          .catch(() => {});
      }, 1500);
    },
    [attemptId, draftKey, studentName, className, timingsMs, tabSwitches, questions]
  );

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (submitting || phase !== 'taking') return;
      setSubmitting(true);
      setConfirmSubmitOpen(false);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);

      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtClientRef.current) / 1000));
      const payload = {
        attempt_id: attemptId,
        student_name: studentName.trim(),
        class_name: className.trim(),
        guest_session_id: getGuestSessionId(),
        answers: buildAnswerPayload(answerState, questions),
        question_timings: Object.entries(timingsMs).map(([question_id, time_ms]) => ({ question_id, time_ms })),
        tab_switch_count: tabSwitches,
      };

      try {
        const res = await api.post<SubmissionResult>(`/api/public/exams/${normalizedCode}/submit`, payload);
        setResult(res);
        setQueuedOfflineMeta(null);
        setPhase('submitted');
        sessionStorage.removeItem(`ml_active_attempt_${normalizedCode}`);
        await deleteExamDraft(draftKey);
        await saveLocalSubmission({
          id: res.submission_id || res.id || `${normalizedCode}_${Date.now()}`,
          exam_id: exam?.id || '',
          exam_title: exam?.title || '',
          share_code: normalizedCode,
          student_name: studentName.trim(),
          class_name: className.trim(),
          score: res.score ?? null,
          correct_count: res.correct_count ?? 0,
          total_questions: res.total_questions || questions.length,
          time_spent_seconds: res.time_spent_seconds ?? elapsedSec,
          tab_switch_count: tabSwitches,
          submitted_at: new Date().toISOString(),
        });
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        toast.success(isAuto ? 'Hết giờ / vượt ngưỡng vi phạm — đã tự động nộp bài!' : res.message || 'Nộp bài thành công!');
      } catch (err) {
        const isNetFail = (err instanceof ApiError && (err.status === 0 || err.status >= 502)) || !navigator.onLine;
        if (isNetFail) {
          const queued = await enqueueOfflineSubmission(normalizedCode, studentName.trim(), payload);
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
            review_access: 'DISABLED',
          });
          setPhase('submitted');
          toast.warning('Mất mạng — bài làm đã xếp hàng tự đồng bộ khi có Internet!');
        } else {
          toast.error(err instanceof Error ? err.message : 'Lỗi nộp bài — bản nháp vẫn an toàn.');
        }
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, phase, attemptId, studentName, className, answerState, questions, timingsMs, tabSwitches, normalizedCode, draftKey, exam, toast]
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

  // Anti-cheat event logging & enforcement
  useEffect(() => {
    if (phase !== 'taking' || !attemptId || examMode === 'PRACTICE') return;
    const cfg = exam?.anti_cheat_config;
    if (cfg && !cfg.enabled) return;

    const recordViolation = (event_type: string, detail: string) => {
      setTabSwitches((prev) => prev + 1);
      setAntiCheatWarning(`Cảnh báo giám sát: ${detail}. Hệ thống đã ghi log gửi người tạo đề.`);
      api
        .post<{ violation_count: number; should_auto_submit: boolean }>(`/api/attempts/${attemptId}/cheat-log`, {
          event_type,
          detail,
        })
        .then((res) => {
          setTabSwitches(res.violation_count);
          if (res.should_auto_submit && !autoSubmitRef.current) {
            autoSubmitRef.current = true;
            handleSubmitExam(true);
          }
        })
        .catch(() => {});
    };

    const onVis = () => {
      if (document.hidden && (cfg?.track_tab_switch ?? true)) {
        recordViolation('visibility_hidden', 'Chuyển tab hoặc ẩn trình duyệt');
      }
    };
    const onBlur = () => {
      if (cfg?.track_blur) {
        recordViolation('window_blur', 'Rời tiêu điểm cửa sổ làm bài');
      }
    };
    const onFs = () => {
      if (!document.fullscreenElement && cfg?.require_fullscreen) {
        recordViolation('fullscreen_exit', 'Thoát chế độ toàn màn hình');
      }
    };
    const onCopy = (e: ClipboardEvent) => {
      if (cfg?.block_copy_context) {
        e.preventDefault();
        recordViolation('copy_attempt', 'Cố sao chép nội dung đề thi');
      }
    };
    const onCtx = (e: MouseEvent) => {
      if (cfg?.block_copy_context) {
        e.preventDefault();
      }
    };

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('copy', onCopy);
    document.addEventListener('contextmenu', onCtx);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('contextmenu', onCtx);
    };
  }, [phase, attemptId, exam, examMode, handleSubmitExam]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam) return;
    if (!studentName.trim()) {
      toast.warning('Vui lòng nhập họ và tên.');
      return;
    }
    setStarting(true);
    try {
      let token = roomToken;
      if (exam.has_password && !token) {
        if (!passwordInput.trim()) {
          toast.warning('Đề thi yêu cầu mật khẩu phòng thi.');
          setStarting(false);
          return;
        }
        const pwRes = await api.post<{ room_token: string }>(`/api/public/exams/${normalizedCode}/verify-password`, {
          password: passwordInput.trim(),
        });
        token = pwRes.room_token;
        setRoomToken(token);
      }

      const headers: Record<string, string> = {};
      if (token) headers['X-Exam-Room-Token'] = token;

      const res = await api.post<ExamStartResponse>(
        `/api/public/exams/${normalizedCode}/start`,
        {
          student_name: studentName.trim(),
          class_name: className.trim(),
          guest_session_id: getGuestSessionId(),
          room_token: token,
        },
        { headers }
      );

      const serverDeltaMs = res.expires_at_ms - res.server_time_ms;
      setAttemptId(res.attempt_id);
      sessionStorage.setItem(`ml_active_attempt_${normalizedCode}`, res.attempt_id);
      setSubExamCode(res.sub_exam_code || null);
      setSectionOrder(
        res.section_order && res.section_order.length > 0
          ? res.section_order
          : ['PART_I', 'PART_II', 'PART_III', 'PART_IV']
      );
      setHideGroupTitles(Boolean(res.hide_group_titles));
      setRestartNumberingPerPart(Boolean(res.restart_numbering_per_part));
      setTotalScoreCenti(res.total_score_centi ?? null);
      setExamMode(res.exam_mode || exam.exam_mode || 'EXAM');
      setQuestions(res.questions || []);
      setExpiresAtClientMs(Date.now() + Math.max(1000, serverDeltaMs));
      setRemainingSec(Math.ceil(serverDeltaMs / 1000));
      startedAtClientRef.current = Date.now();
      setAnswerState(EMPTY_ANSWERS);
      setTabSwitches(0);

      // Restore local IndexedDB draft if matching attempt
      const localDraft = await loadExamDraft(`${normalizedCode}:${res.attempt_id}`);
      if (localDraft) {
        setAnswerState({
          mcq: localDraft.answers || {},
          tf: localDraft.tf_answers || {},
          short: localDraft.short_answers || {},
          essayText: localDraft.essay_texts || {},
          essayMedia: localDraft.essay_media || {},
        });
      }

      if (exam.anti_cheat_config?.require_fullscreen && res.exam_mode !== 'PRACTICE') {
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
      setPhase('taking');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể bắt đầu làm bài.');
    } finally {
      setStarting(false);
    }
  };

  const toggleFlag = (qId: string) => {
    const next = !flaggedMap[qId];
    setFlaggedMap((m) => ({ ...m, [qId]: next }));
    setQuestionFlag(normalizedCode, qId, next).catch(() => {});
  };

  const handleUploadEssayImage = async (qId: string, file: File) => {
    setUploadingEssayImg(qId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post<{ id: string; url: string }>('/api/media/upload', fd);
      setAnswerState((prev) => {
        const next: AttemptAnswerState = {
          ...prev,
          essayMedia: {
            ...prev.essayMedia,
            [qId]: [...(prev.essayMedia[qId] || []), { id: res.id, url: res.url, file_name: file.name }],
          },
        };
        scheduleAutosave(next);
        return next;
      });
      toast.success('Đã tải ảnh chụp bài làm!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tải ảnh bài làm.');
    } finally {
      setUploadingEssayImg(null);
    }
  };

  const handleCheckPractice = async (q: Question) => {
    if (!attemptId) return;
    try {
      const res = await api.post<PracticeFeedback>(`/api/attempts/${attemptId}/check-question`, {
        question_id: q.id,
        selected_index: answerState.mcq[q.id] ?? null,
        tf_answers: answerState.tf[q.id] || {},
        short_answer: answerState.short[q.id] || '',
      });
      setPracticeFeedback((prev) => ({ ...prev, [q.id]: res }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không kiểm tra được câu hỏi.');
    }
  };

  const handleExplainQuestion = async (
    questionId: string,
    content: string,
    options: string[],
    selectedIdx: number | null,
    correctIdx: number | null
  ) => {
    setExplainingId(questionId);
    try {
      const res = await api.post<{ explanation?: string }>('/api/ai/explain-question', {
        question_content: content,
        options,
        selected_index: selectedIdx,
        correct_index: correctIdx,
        subject: exam?.subject || '',
      });
      setAiExplanations((prev) => ({ ...prev, [questionId]: res.explanation || 'Không có giải thích.' }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gọi được AI.');
    } finally {
      setExplainingId(null);
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải phòng thi A50..." />
      </Layout>
    );
  }

  if (loadError || !exam) {
    return (
      <Layout>
        <EmptyState
          icon={AlertTriangle}
          title="Không thể truy cập phòng thi"
          description={loadError || 'Mã đề không tồn tại.'}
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
    const loginRequired = (exam.require_login ?? false) && !isAuthenticated;
    const isEnded = exam.available_to ? Date.now() > new Date(exam.available_to).getTime() : false;
    return (
      <Layout>
        <div className="mx-auto max-w-2xl space-y-6 py-4">
          <div className="card p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge-accent font-mono">Mã đề: {exam.share_code}</span>
              <span className={exam.exam_mode === 'PRACTICE' ? 'badge-success' : 'badge-neutral'}>
                {exam.exam_mode === 'PRACTICE' ? 'Chế độ Luyện tập' : 'Chế độ Phòng thi'}
              </span>
              {exam.subject && <span className="badge-neutral">{exam.subject}</span>}
              <span className="badge-neutral">{exam.question_count} câu hỏi</span>
              {exam.sub_exam_enabled && (
                <span className="badge-accent">
                  Đề con ngẫu nhiên · {exam.sub_exam_total_score ?? 10} điểm
                </span>
              )}
              <span className="badge-neutral">{exam.duration_minutes ?? 45} phút</span>
              <span className="badge-neutral">
                {(exam.max_attempts ?? 0) === 0 ? 'Không giới hạn lượt' : `Tối đa ${exam.max_attempts} lượt`}
              </span>
              {exam.has_password && (
                <span className="badge-warning">
                  <Lock className="h-3 w-3" /> Có mật khẩu
                </span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{exam.title}</h1>
            {exam.description && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{exam.description}</p>}

            {openCountdownSec > 0 ? (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center dark:border-amber-900/60 dark:bg-amber-950/35">
                <p className="text-xs font-medium text-amber-800 dark:text-amber-200">Đề thi chưa đến giờ mở — còn lại:</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-900 dark:text-amber-100">
                  {formatDurationSeconds(openCountdownSec)}
                </p>
              </div>
            ) : isEnded ? (
              <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-200">
                Đề thi đã kết thúc khung thời gian mở bài.
              </div>
            ) : loginRequired ? (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40">
                <p className="text-sm font-medium">Đề thi yêu cầu đăng nhập tài khoản trước khi làm bài.</p>
                <Link to="/login" state={{ from: `/exam/${normalizedCode}` }} className="btn-primary mt-3 text-xs">
                  Đăng nhập để tiếp tục
                </Link>
              </div>
            ) : (
              <form onSubmit={handleStartExam} className="mt-6 space-y-4">
                <div>
                  <label className="label">Họ và tên thí sinh</label>
                  <input className="input" value={studentName} onChange={(e) => setStudentName(e.target.value)} required />
                </div>
                <div>
                  <label className="label">Lớp {exam.ask_class_name ? '(bắt buộc)' : '(tùy chọn)'}</label>
                  <input className="input" value={className} onChange={(e) => setClassName(e.target.value)} required={Boolean(exam.ask_class_name)} />
                </div>
                {exam.has_password && (
                  <div>
                    <label className="label flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5 text-amber-500" /> Mật khẩu vào phòng thi
                    </label>
                    <input
                      type="password"
                      className="input"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Nhập mật khẩu do người tạo đề cấp..."
                      required
                    />
                  </div>
                )}
                <button type="submit" disabled={starting} className="btn-accent w-full py-2.5">
                  {starting ? 'Đang khởi tạo đề & snapshot...' : 'Bắt đầu làm bài'}
                </button>
              </form>
            )}
          </div>

          {exam.leaderboard_public && <LeaderboardPanel shareCode={exam.share_code} initialMode={exam.leaderboard_mode} />}
        </div>
      </Layout>
    );
  }

  // ==================== SUBMITTED ====================
  if (phase === 'submitted' && result) {
    const access = result.review_access || (result.show_result_immediately ? 'FULL' : 'SCORE_ONLY');
    const canShowScore = access !== 'DISABLED' && result.score !== null;
    const canShowFull = access === 'FULL' && (result.details?.length || 0) > 0;
    return (
      <Layout>
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="card p-6 text-center sm:p-8">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-semibold">Đã nộp bài thành công!</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {result.message || `Thí sinh: ${studentName}`}
            </p>
            {queuedOfflineMeta && (
              <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <WifiOff className="h-4 w-4" />
                Lưu hàng đợi ngoại tuyến ({queuedOfflineMeta.compBytes}/{queuedOfflineMeta.origBytes}B).
              </div>
            )}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Tổng điểm</p>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums">
                  {canShowScore
                    ? `${formatScore(result.score || 0)}/${formatCenti(result.max_score_centi ?? 1000)}`
                    : 'Đang ẩn'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Thời gian làm</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                  {formatDurationSeconds(result.time_spent_seconds || 0)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <p className="text-xs text-zinc-500">Trạng thái chấm</p>
                <p className="mt-1 text-sm font-semibold text-accent-600 dark:text-accent-400">
                  {result.status === 'PENDING_MANUAL_REVIEW'
                    ? 'Chờ chấm tay'
                    : result.status === 'GRADING_AI'
                    ? 'AI đang chấm'
                    : 'Đã chấm xong'}
                </p>
              </div>
            </div>

            {access !== 'DISABLED' && result.section_scores && result.section_scores.length > 0 && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {result.section_scores.map((ss) => (
                  <div key={ss.section} className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
                    <span>{ss.label}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatCenti(ss.score_centi)}/{formatCenti(ss.max_score_centi)}đ
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link to="/mistakes" className="btn-secondary text-xs">Xem Sổ tay câu sai</Link>
              <Link to="/join" className="btn-primary text-xs">Làm đề khác</Link>
            </div>
          </div>

          {canShowFull && result.details && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Chi tiết & Chấm điểm từng câu</h2>
              {result.details.map((d, idx) => (
                <div key={d.question_id} className="card space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-500">Câu {idx + 1} · {d.question_type || 'MCQ_SINGLE'}</span>
                    <span className={d.is_correct ? 'badge-success' : 'badge-danger'}>
                      {d.is_correct ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                      {formatCenti(d.awarded_points_centi ?? 0)}/{formatCenti(d.max_points_centi ?? 25)}đ
                    </span>
                  </div>

                  <RichQuestionContent
                    content={d.content || ''}
                    imageUrl={d.image_url}
                    mermaidDiagram={d.mermaid_diagram}
                    interactiveGraph={d.interactive_graph}
                    className="text-sm font-medium"
                  />

                  {d.question_type === 'TRUE_FALSE_GROUP' && d.true_false_items && (
                    <div className="space-y-1 text-xs">
                      {d.true_false_items.map((it, si) => {
                        const userAns = d.tf_answers?.[it.id];
                        const ok = userAns === it.is_true;
                        return (
                          <div key={it.id} className={`flex items-center justify-between rounded-lg border px-3 py-1.5 ${ok ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30' : 'border-rose-300 bg-rose-50/70 dark:bg-rose-950/30'}`}>
                            <span>
                              <strong className="mr-1 font-mono">{String.fromCharCode(97 + si)})</strong>
                              <MathText text={it.content} />
                            </span>
                            <span className="font-mono text-[11px]">
                              Chọn: {userAns === undefined ? '—' : userAns ? 'Đ' : 'S'} · Đáp án: {it.is_true ? 'Đ' : 'S'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {d.question_type === 'SHORT_ANSWER' && (
                    <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                      Bài làm: <strong className="font-mono">{d.short_answer || '(Trống)'}</strong> · Đáp án đúng:{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {(d.accepted_answers || []).join(' | ')}
                      </strong>
                    </div>
                  )}

                  {d.question_type === 'ESSAY' && d.essay_grading && (
                    <div className="space-y-2 rounded-xl border border-accent-200 bg-accent-50/40 p-3.5 text-xs dark:border-accent-900/60 dark:bg-accent-950/25">
                      <p className="font-semibold">
                        Đánh giá Tự luận ({d.essay_grading.status} · {d.essay_grading.graded_by})
                      </p>
                      {d.essay_grading.notice && <p className="text-amber-700 dark:text-amber-300">{d.essay_grading.notice}</p>}
                      {d.essay_grading.criteria_breakdown.map((c, ci) => (
                        <div key={ci} className="flex justify-between gap-2 border-t border-zinc-200/70 pt-1">
                          <span>{c.description} — {c.comment}</span>
                          <span className="font-mono font-semibold">{formatCenti(c.awarded_centi)}/{formatCenti(c.max_centi)}</span>
                        </div>
                      ))}
                      {d.essay_grading.strengths.length > 0 && <p><strong>Điểm mạnh:</strong> {d.essay_grading.strengths.join('; ')}</p>}
                      {d.essay_grading.mistakes.length > 0 && <p><strong>Lỗi cần sửa:</strong> {d.essay_grading.mistakes.join('; ')}</p>}
                      {d.essay_grading.improvement_suggestions.length > 0 && <p><strong>Gợi ý cải thiện:</strong> {d.essay_grading.improvement_suggestions.join('; ')}</p>}
                      {d.essay_grading.teacher_comment && <p><strong>Nhận xét GV:</strong> {d.essay_grading.teacher_comment}</p>}
                    </div>
                  )}

                  {d.explanation && (
                    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                      <strong>Lời giải:</strong> <MathText text={d.explanation} />
                    </div>
                  )}

                  {(!d.question_type || d.question_type === 'MCQ_SINGLE') && (
                    <button
                      type="button"
                      onClick={() => handleExplainQuestion(d.question_id, d.content || '', d.options || [], d.selected_index, d.correct_index)}
                      disabled={explainingId === d.question_id}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-accent-600" />
                      {explainingId === d.question_id ? 'Đang hỏi AI...' : 'Hỏi AI giải thích'}
                    </button>
                  )}
                  {aiExplanations[d.question_id] && (
                    <div className="rounded-lg border border-accent-200 bg-accent-50/60 p-3 text-xs">
                      <MathText text={aiExplanations[d.question_id]} block />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {exam.leaderboard_public && <LeaderboardPanel shareCode={exam.share_code} initialMode={exam.leaderboard_mode} />}
        </div>
      </Layout>
    );
  }

  // ==================== TAKING EXAM (A50) ====================
  const answeredCount = questions.filter((q) => isQuestionAnswered(q, answerState)).length;
  const urgent = remainingSec <= 120;
  const defaultSections: ExamSection[] = ['PART_I', 'PART_II', 'PART_III', 'PART_IV'];
  const sections: ExamSection[] = [...(sectionOrder.length > 0 ? sectionOrder : defaultSections)];
  for (const s of defaultSections) {
    if (!sections.includes(s)) sections.push(s);
  }
  const getDisplayNum = (localIdx: number, globalIdx: number) =>
    restartNumberingPerPart ? localIdx + 1 : globalIdx + 1;

  const jumpToQuestion = (idx: number) => {
    setFocusedIdx(idx);
    setSheetOpen(false);
    document.getElementById(`exam-q-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <Layout>
      <div className="space-y-5 pb-20 lg:pb-0">
        {/* Sticky Top Control Bar */}
        <div className="card sticky top-2 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">
              {exam.title}
              {subExamCode && <span className="ml-2 font-mono text-xs text-accent-600">Mã đề {subExamCode}</span>}
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
              <span className="tabular-nums">
                Đã làm: <strong>{answeredCount}/{questions.length}</strong>
              </span>
              {totalScoreCenti !== null && totalScoreCenti > 0 && (
                <span className="font-mono text-zinc-500">
                  Tổng: <strong>{formatCenti(totalScoreCenti)}đ</strong>
                </span>
              )}
              {lastSavedAt && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Save className="h-3 w-3" /> Đã lưu nháp
                </span>
              )}
              {tabSwitches > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                  <ShieldAlert className="h-3 w-3" /> Vi phạm: {tabSwitches}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScratchpadOpen(true)}
              className="btn-secondary px-2.5 py-1.5 text-xs"
              title="Mở bảng nháp vẽ tay"
            >
              <PenTool className="h-3.5 w-3.5" /> Nháp
            </button>
            <button
              type="button"
              onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
              className="btn-ghost hidden px-2 py-1.5 sm:inline-flex"
              title="Toàn màn hình"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                urgent
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950'
              }`}
            >
              <Clock className="h-4 w-4" />
              {formatDurationSeconds(remainingSec)}
            </div>
            <button type="button" onClick={() => setConfirmSubmitOpen(true)} disabled={submitting} className="btn-accent text-xs">
              <Send className="h-3.5 w-3.5" /> Nộp bài
            </button>
          </div>
        </div>

        {antiCheatWarning && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <span>{antiCheatWarning}</span>
            <button type="button" onClick={() => setAntiCheatWarning(null)} className="font-semibold underline">
              Đã hiểu
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_270px]">
          <div className={`space-y-6 ${exam.anti_cheat_config?.block_copy_context && examMode !== 'PRACTICE' ? 'select-none' : ''}`}>
            {sections.map((sec) => {
              const items = questions
                .map((q, idx) => ({ q, idx }))
                .filter(({ q }) => (q.section || 'PART_I') === sec);
              if (items.length === 0) return null;
              return (
                <section key={sec} className="space-y-4">
                  {!hideGroupTitles && (
                    <div className="rounded-xl border border-accent-200 bg-accent-50/70 px-4 py-2.5 text-sm font-semibold text-accent-900 dark:border-accent-900/60 dark:bg-accent-950/35 dark:text-accent-200">
                      {SECTION_LABELS[sec]} ({items.length} câu)
                    </div>
                  )}

                  {items.map(({ q, idx }, localIdx) => {
                    const qt = q.question_type || 'MCQ_SINGLE';
                    const fb = practiceFeedback[q.id];
                    return (
                      <div
                        key={q.id}
                        id={`exam-q-${idx}`}
                        onClick={() => setFocusedIdx(idx)}
                        className={`card scroll-mt-24 space-y-4 p-5 ${idx === focusedIdx ? 'border-accent-400 dark:border-accent-700' : ''}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 items-center rounded-md bg-zinc-900 px-2 font-mono text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                              Câu {getDisplayNum(localIdx, idx)}
                            </span>
                            {q.points_centi && (
                              <span className="font-mono text-[11px] text-zinc-500">
                                ({formatCenti(q.points_centi)}đ)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {examMode === 'PRACTICE' && qt !== 'ESSAY' && (
                              <button
                                type="button"
                                onClick={() => handleCheckPractice(q)}
                                className="btn-secondary px-2 py-1 text-[11px]"
                              >
                                <Lightbulb className="h-3 w-3 text-amber-500" /> Kiểm tra / Gợi ý
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleFlag(q.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                                flaggedMap[q.id]
                                  ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'border-zinc-200 text-zinc-500 dark:border-zinc-700'
                              }`}
                            >
                              <Bookmark className="h-3 w-3" /> {flaggedMap[q.id] ? 'Đã gắn cờ' : 'Gắn cờ'}
                            </button>
                          </div>
                        </div>

                        <RichQuestionContent
                          content={q.content}
                          imageUrl={q.image_url}
                          mermaidDiagram={q.mermaid_diagram}
                          interactiveGraph={q.interactive_graph}
                          className="text-sm font-medium sm:text-base"
                        />

                        {qt === 'MCQ_SINGLE' && (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((optText, dispIdx) => {
                              const origIdx = q.option_order?.[dispIdx] ?? dispIdx;
                              const selected = answerState.mcq[q.id] === origIdx;
                              return (
                                <button
                                  key={`${q.id}-${dispIdx}`}
                                  type="button"
                                  onClick={() => {
                                    setAnswerState((prev) => {
                                      const next = { ...prev, mcq: { ...prev.mcq, [q.id]: origIdx } };
                                      scheduleAutosave(next);
                                      return next;
                                    });
                                  }}
                                  className={`flex min-h-[48px] items-start gap-2.5 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${
                                    selected
                                      ? 'border-accent-500 bg-accent-50 text-zinc-950 dark:border-accent-600 dark:bg-accent-950/40 dark:text-white'
                                      : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                                      selected ? 'border-accent-600 bg-accent-600 text-white' : 'border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800'
                                    }`}
                                  >
                                    {optionLetter(dispIdx)}
                                  </span>
                                  <MathText text={optText} className="min-w-0 flex-1" />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {qt === 'TRUE_FALSE_GROUP' && (
                          <div className="space-y-2">
                            {(q.true_false_items || []).map((it, si) => {
                              const val = answerState.tf[q.id]?.[it.id];
                              return (
                                <div key={it.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 px-3.5 py-2.5 text-sm dark:border-zinc-800">
                                  <div className="min-w-0 flex-1">
                                    <span className="mr-1.5 font-mono font-bold">{String.fromCharCode(97 + si)})</span>
                                    <MathText text={it.content} />
                                  </div>
                                  <div className="flex shrink-0 gap-1.5">
                                    {[
                                      { v: true, label: 'Đúng', activeCls: 'border-emerald-600 bg-emerald-600 text-white' },
                                      { v: false, label: 'Sai', activeCls: 'border-rose-600 bg-rose-600 text-white' },
                                    ].map((opt) => (
                                      <button
                                        key={String(opt.v)}
                                        type="button"
                                        onClick={() => {
                                          setAnswerState((prev) => {
                                            const next: AttemptAnswerState = {
                                              ...prev,
                                              tf: {
                                                ...prev.tf,
                                                [q.id]: { ...(prev.tf[q.id] || {}), [it.id]: opt.v },
                                              },
                                            };
                                            scheduleAutosave(next);
                                            return next;
                                          });
                                        }}
                                        className={`min-h-[38px] min-w-[60px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                                          val === opt.v ? opt.activeCls : 'border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {qt === 'SHORT_ANSWER' && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                className="input max-w-xs font-mono text-sm"
                                placeholder="Nhập đáp án ngắn (vd: -12,5)"
                                value={answerState.short[q.id] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAnswerState((prev) => {
                                    const next = { ...prev, short: { ...prev.short, [q.id]: val } };
                                    scheduleAutosave(next);
                                    return next;
                                  });
                                }}
                              />
                              {q.unit && <span className="text-xs font-medium text-zinc-500">{q.unit}</span>}
                              <button
                                type="button"
                                onClick={() => setMathPadOpen((p) => ({ ...p, [q.id]: !p[q.id] }))}
                                className="btn-ghost px-2 py-1 text-xs"
                              >
                                <Sigma className="h-3.5 w-3.5" /> MathLive
                              </button>
                            </div>
                            {mathPadOpen[q.id] && (
                              <Suspense fallback={<p className="text-xs text-zinc-400">Đang nạp MathLive...</p>}>
                                <LazyMathLive
                                  compact
                                  value={answerState.short[q.id] || ''}
                                  onChange={(latex) => {
                                    setAnswerState((prev) => {
                                      const next = { ...prev, short: { ...prev.short, [q.id]: latex } };
                                      scheduleAutosave(next);
                                      return next;
                                    });
                                  }}
                                />
                              </Suspense>
                            )}
                          </div>
                        )}

                        {qt === 'ESSAY' && (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-zinc-500">Hỗ trợ Markdown + LaTeX (`$...$`) hoặc tải ảnh bài viết tay</span>
                              <button
                                type="button"
                                onClick={() => setMathPadOpen((p) => ({ ...p, [q.id]: !p[q.id] }))}
                                className="btn-ghost px-2 py-1 text-xs"
                              >
                                <Sigma className="h-3.5 w-3.5" /> Chèn công thức MathLive
                              </button>
                            </div>
                            {mathPadOpen[q.id] && (
                              <Suspense fallback={<p className="text-xs text-zinc-400">Đang nạp MathLive...</p>}>
                                <LazyMathLive
                                  value=""
                                  onChange={(latex) => {
                                    if (!latex) return;
                                    setAnswerState((prev) => {
                                      const cur = prev.essayText[q.id] || '';
                                      const next = { ...prev, essayText: { ...prev.essayText, [q.id]: `${cur} $${latex}$` } };
                                      scheduleAutosave(next);
                                      return next;
                                    });
                                  }}
                                />
                              </Suspense>
                            )}
                            <textarea
                              className="input min-h-[120px] font-mono text-xs leading-relaxed"
                              placeholder="Trình bày lời giải chi tiết..."
                              value={answerState.essayText[q.id] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAnswerState((prev) => {
                                  const next = { ...prev, essayText: { ...prev.essayText, [q.id]: val } };
                                  scheduleAutosave(next);
                                  return next;
                                });
                              }}
                            />
                            {q.allow_essay_images !== false && (
                              <div className="space-y-2">
                                <label className="btn-secondary inline-flex cursor-pointer text-xs">
                                  <ImagePlus className="h-3.5 w-3.5" />
                                  {uploadingEssayImg === q.id ? 'Đang tải ảnh...' : 'Tải ảnh bài làm viết tay'}
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadEssayImage(q.id, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {(answerState.essayMedia[q.id] || []).length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {(answerState.essayMedia[q.id] || []).map((img) => (
                                      <div key={img.id} className="relative">
                                        <img src={img.url} alt="Bài viết tay" className="h-20 w-20 rounded-lg border object-cover" />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAnswerState((prev) => {
                                              const next = {
                                                ...prev,
                                                essayMedia: {
                                                  ...prev.essayMedia,
                                                  [q.id]: (prev.essayMedia[q.id] || []).filter((x) => x.id !== img.id),
                                                },
                                              };
                                              scheduleAutosave(next);
                                              return next;
                                            });
                                          }}
                                          className="absolute -right-1.5 -top-1.5 rounded-full bg-rose-600 p-0.5 text-white"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {fb && (
                          <div className={`rounded-xl border p-3 text-xs ${fb.is_correct ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30' : 'border-amber-300 bg-amber-50/70 dark:bg-amber-950/30'}`}>
                            <p className="font-semibold">
                              {fb.is_correct ? 'Chính xác!' : 'Chưa đúng tối đa'} ({formatCenti(fb.awarded_points_centi)}/{formatCenti(fb.max_points_centi)}đ)
                            </p>
                            {fb.hint && <p className="mt-1"><strong>Gợi ý:</strong> <MathText text={fb.hint} /></p>}
                            {fb.explanation && <p className="mt-1"><strong>Giải thích:</strong> <MathText text={fb.explanation} /></p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>

          <aside className="hidden lg:block">
            <div className="card sticky top-20 p-4">
              <A50AnswerSheet
                questions={questions}
                answerState={answerState}
                flaggedMap={flaggedMap}
                focusedIdx={focusedIdx}
                sectionOrder={sections}
                hideGroupTitles={hideGroupTitles}
                restartNumberingPerPart={restartNumberingPerPart}
                onJump={jumpToQuestion}
                onSubmit={() => setConfirmSubmitOpen(true)}
                submitting={submitting}
              />
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Bottom Sheet */}
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden">
        <div className={`rounded-t-2xl border-t border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 ${sheetOpen ? 'max-h-[75vh]' : 'max-h-[54px]'} overflow-hidden`}>
          <button type="button" onClick={() => setSheetOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium">
            <span>Phiếu A50: <strong>{answeredCount}/{questions.length}</strong></span>
            {sheetOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
          {sheetOpen && (
            <div className="px-4 pb-5">
              <A50AnswerSheet
                questions={questions}
                answerState={answerState}
                flaggedMap={flaggedMap}
                focusedIdx={focusedIdx}
                sectionOrder={sections}
                hideGroupTitles={hideGroupTitles}
                restartNumberingPerPart={restartNumberingPerPart}
                onJump={jumpToQuestion}
                onSubmit={() => {
                  setSheetOpen(false);
                  setConfirmSubmitOpen(true);
                }}
                submitting={submitting}
              />
            </div>
          )}
        </div>
      </div>

      <Suspense fallback={null}>
        <LazyScratchpad open={scratchpadOpen} onClose={() => setScratchpadOpen(false)} />
      </Suspense>

      <ConfirmModal
        open={confirmSubmitOpen}
        destructive={false}
        title="Xác nhận nộp bài thi?"
        description={`Bạn đã hoàn thành ${answeredCount}/${questions.length} câu hỏi. Chắc chắn muốn nộp bài ngay?`}
        confirmLabel="Nộp bài ngay"
        loading={submitting}
        onConfirm={() => handleSubmitExam(false)}
        onClose={() => setConfirmSubmitOpen(false)}
      />
    </Layout>
  );
}
