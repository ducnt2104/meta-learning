import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  BookOpenCheck,
  Box,
  Camera,
  CheckCircle2,
  Clock,
  FileUp,
  FlaskConical,
  Lightbulb,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { EmptyState } from '@/components/EmptyState';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, getAuthToken, getSocraticHint, photoToStudy, saveManualMistake } from '@/lib/api';
import {
  deleteLocalLearningPath,
  getLocalLearningPaths,
  saveLocalLearningPath,
} from '@/lib/indexedDb';
import { compressText } from '@/lib/wasm';
import { difficultyLabel, formatDateTime, formatDurationSeconds, optionLetter } from '@/lib/format';
import type {
  DiagnosticQuestion,
  LearningPath,
  LibraryMatchItem,
  LibraryMatchResponse,
  PhotoToStudyResponse,
} from '@/types';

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
  { value: 'understand', label: 'Hiểu bản chất', desc: 'Tập trung trực quan hóa & mô phỏng' },
  { value: 'classroom', label: 'Làm bài tập trên lớp', desc: 'Luyện kỹ năng giải nhanh, chắc công thức' },
  { value: 'exam_top', label: 'Ôn thi 9–10', desc: 'Phát hiện bẫy trắc nghiệm & lỗi sai tinh vi' },
];

type Stage = 'input' | 'onboarding' | 'diagnostic';

export function LearnPage() {
  const { isAuthenticated, user } = useAuth();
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
  const [anonymousShare, setAnonymousShare] = useState(false);
  const [startingDiagnostic, setStartingDiagnostic] = useState(false);
  const [cacheHint, setCacheHint] = useState<{ cached: boolean; tier?: string } | null>(null);
  const [streamExpected, setStreamExpected] = useState(8);
  const [streamingMore, setStreamingMore] = useState(false);
  const [streamSource, setStreamSource] = useState('');
  const streamAbortRef = useRef<AbortController | null>(null);

  // Photo-to-Study State
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoSubject, setPhotoSubject] = useState('Toán học');
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoResult, setPhotoResult] = useState<PhotoToStudyResponse | null>(null);
  const [savingPhotoNote, setSavingPhotoNote] = useState(false);

  // Socratic Hint during diagnostic practice
  const [hintMap, setHintMap] = useState<Record<string, { hints: string[]; step: number; hasNext: boolean }>>({});
  const [hintLoadingId, setHintLoadingId] = useState<string | null>(null);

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
        .then((res) => {
          if (active) setCacheHint(res);
        })
        .catch(() => {
          if (active) setCacheHint(null);
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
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
  const questionStartRef = useRef<number>(Date.now());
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
      if (isAuthenticated) {
        try {
          const res = await api.get<LearningPath[] | { paths?: LearningPath[] }>('/api/learning/paths');
          remote = Array.isArray(res) ? res : res?.paths || [];
        } catch {
          // Offline fallback cleanly
        }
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
  }, [isAuthenticated]);

  useEffect(() => {
    loadPaths();
  }, [loadPaths]);

  const recordElapsedForCurrent = useCallback(() => {
    const q = questions[currentIdx];
    if (!q) return timingsMs;
    const elapsed = Math.max(0, Math.round(Date.now() - questionStartRef.current));
    questionStartRef.current = Date.now();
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
      api
        .get<LibraryMatchResponse>(
          `/api/library/match?q=${encodeURIComponent(activePath.topic)}&asset_type=INTERACTIVE_LAB&limit=3`,
          { skipAuth: true }
        )
        .then((res) => {
          if (relatedLabReqRef.current !== reqToken) return;
          const filtered = Array.isArray(res?.matches) ? res.matches.filter((m) => m.score >= 50) : [];
          if (filtered.length > 0) setRelatedLabs(filtered);
        })
        .catch((err) => {
          console.warn('Related lab suggestions skipped:', err);
        });

      try {
        const payload = {
          anonymous_author: anonymousShare,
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
            ? 'Hết 05:00 — Đã tự động nộp bài chẩn đoán và dựng báo cáo 4 lớp!'
            : 'Đã hoàn tất phân tích 4 lớp và tạo lộ trình học cá nhân hóa!'
        );
        navigate(`/learn/${updated.id}`, { state: { autoStream: true, anonymousAuthor: anonymousShare } });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể nộp bài chẩn đoán');
      } finally {
        relatedLabReqRef.current += 1;
        setSubmittingDiag(false);
      }
    },
    [activePath, submittingDiag, recordElapsedForCurrent, questions, answers, toast, navigate, anonymousShare]
  );

  useEffect(() => {
    if (stage !== 'diagnostic') return;
    questionStartRef.current = Date.now();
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
        toast.success(`Đã trích xuất tài liệu "${file.name}"`);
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

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAuthenticated) {
      if (photoInputRef.current) photoInputRef.current.value = '';
      toast.info('Vui lòng đăng nhập tài khoản để giải bài tập từ ảnh.');
      navigate('/login', { state: { from: '/learn' } });
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setPhotoResult(null);
    setPhotoLoading(true);
    try {
      const res = await photoToStudy(file, photoSubject, user?.grade_level || undefined);
      setPhotoResult(res);
      toast.success('AI đã nhận diện đề bài và lập lời giải từng bước!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể phân tích ảnh bài tập lúc này.');
    } finally {
      setPhotoLoading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleSavePhotoToMistakes = async () => {
    if (!photoResult) return;
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập tài khoản để lưu bài tập vào Sổ tay câu sai.');
      navigate('/login', { state: { from: '/learn' } });
      return;
    }
    setSavingPhotoNote(true);
    try {
      const snap = photoResult.suggested_mistake_snapshot;
      const photoResExtended = photoResult as PhotoToStudyResponse & { image_url?: string | null };
      if (isAuthenticated) {
        await saveManualMistake({
          subject: photoSubject,
          topic: (photoResult.key_concepts && photoResult.key_concepts[0]) || photoSubject,
          topic_tag: (photoResult.key_concepts || []).slice(0, 3).join(', '),
          question_content: snap?.content || photoResult.extracted_latex || `Bài tập từ ảnh (${photoSubject})`,
          question_image_url: snap?.image_url || photoResExtended.image_url || null,
          correct_answer_display:
            snap?.sample_answer ||
            (Array.isArray(snap?.accepted_answers) && snap.accepted_answers.length > 0
              ? snap.accepted_answers.join(' / ')
              : 'Xem lời giải chi tiết từng bước'),
          explanation_snapshot: photoResult.explanation_markdown || snap?.explanation || '',
          question_snapshot: snap || undefined,
        });
        if (snap?.content && !topic.trim()) {
          setTopic(`${photoSubject}: ${snap.content.slice(0, 60)}`);
        }
      }
      // Also store locally in a quick study path snapshot so the learner never loses it
      const localPath: LearningPath = {
        id: `photo_${Date.now()}`,
        topic: `Ôn tập từ ảnh (${photoSubject})`,
        subject: photoSubject,
        self_level: 'Tự ôn tập',
        goal: 'Hiểu bản chất',
        status: 'active',
        diagnostic_questions: [],
        diagnostic_report: null,
        modules: [
          {
            id: `mod_photo_${Date.now()}`,
            title: 'Lời giải chi tiết & Khái niệm trọng tâm',
            summary: (photoResult.key_concepts || []).join(' • '),
            content_markdown: `### Đề bài đã nhận diện\n${photoResult.extracted_latex}\n\n### Hướng dẫn giải từng bước\n${photoResult.explanation_markdown}`,
            mini_check: [],
            status: 'unlocked',
          },
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_local_only: true,
      };
      await saveLocalLearningPath(localPath);
      await loadPaths();
      toast.success('Đã lưu bài tập vào Sổ tay câu sai cá nhân của bạn!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu vào Sổ tay ôn tập');
    } finally {
      setSavingPhotoNote(false);
    }
  };

  const handleRequestSocraticHint = async (q: DiagnosticQuestion) => {
    const existing = hintMap[q.id];
    const nextStep = Math.min(3, (existing?.step || 0) + 1) as 1 | 2 | 3;
    setHintLoadingId(q.id);
    try {
      const res = await getSocraticHint({
        question_content: q.content,
        options: q.options,
        subject: activePath?.subject || activePath?.topic,
        grade_level: user?.grade_level,
        hint_step: nextStep,
      });
      setHintMap((prev) => ({
        ...prev,
        [q.id]: {
          hints: [...(prev[q.id]?.hints || []), res.hint],
          step: res.step,
          hasNext: res.has_next_step,
        },
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể tạo gợi ý lúc này.');
    } finally {
      setHintLoadingId(null);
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
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập tài khoản để bắt đầu chẩn đoán và lưu lộ trình học tập.');
      navigate('/login', { state: { from: '/learn' } });
      return;
    }
    streamAbortRef.current?.abort();
    const ctrl = new AbortController();
    streamAbortRef.current = ctrl;

    setStartingDiagnostic(true);
    setStreamingMore(true);
    setStreamExpected(8);
    setStreamSource('');
    setHintMap({});

    const levelObj = LEVELS.find((l) => l.value === level);
    const goalObj = GOALS.find((g) => g.value === goal);
    const resolvedTopic = topic.trim() || sourceFilename || 'Chủ đề học tập';
    const selfLevelStr = `${levelObj?.label || level}${levelNote.trim() ? ` — ${levelNote.trim()}` : ''}`;
    const goalStr = `${goalObj?.label || goal}${goalNote.trim() ? ` — ${goalNote.trim()}` : ''}`;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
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
          anonymous_author: anonymousShare,
          skip_cache: skipCache,
        }),
      });
      if (!resp.ok || !resp.body) {
        throw new Error('Không thể khởi tạo bài chẩn đoán lúc này. Vui lòng thử lại sau.');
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
        try {
          payload = JSON.parse(dataLine);
        } catch {
          return;
        }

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
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            saveLocalLearningPath(finalPath).catch((err) => {
              console.warn('Could not persist diagnostic path locally:', err);
            });
            api
              .post(`/api/learning/diagnostic/${pathId}/explain-batch`)
              .catch((err) => {
                console.warn('Background diagnostic batch explain skipped:', err);
              });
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
        await api.delete(`/api/learning/paths/${deleteTarget.id}`).catch((err) => {
          console.warn('Remote learning path deletion skipped:', err);
        });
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
    const qHint = hintMap[q.id];

    return (
      <Layout>
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="card sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-sm">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                Chẩn đoán 5 phút: {activePath.topic}
              </p>
              <p className="text-xs text-ink-muted">
                Đã trả lời {answeredCount}/{questions.length} câu
                {streamingMore && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 text-[10px] font-semibold text-accent-700 dark:bg-accent-950/60 dark:text-accent-300">
                    <Sparkles className="h-2.5 w-2.5 animate-pulse" /> Sẵn sàng {questions.length}/{Math.max(streamExpected, questions.length)} câu...
                  </span>
                )}
                {!streamingMore && (streamSource === 'memory_cache' || streamSource === 'mongo_cache') && (
                  <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Tải tức thì từ Kho kiến thức
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                  isUrgent
                    ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'border-line bg-surface-muted text-ink'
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

          {submittingDiag && relatedLabs.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/35">
              <p className="mb-2 font-semibold text-amber-900 dark:text-amber-200">
                Mô phỏng liên quan có sẵn — mở xem ngay trong lúc hệ thống tổng hợp lộ trình:
              </p>
              <div className="flex flex-wrap gap-2">
                {relatedLabs.map((lab) => (
                  <a
                    key={lab.id}
                    href={`/library?lab=${encodeURIComponent(lab.slug || lab.id)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-surface px-2.5 py-1 font-medium text-ink hover:bg-amber-100 dark:border-amber-800"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>{lab.title}</span>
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
                      : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Current Question Card */}
          <div className="card p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge-neutral font-mono">
                  Câu {currentIdx + 1}/{questions.length}
                </span>
                {q.difficulty && <span className="badge-accent">{difficultyLabel(q.difficulty)}</span>}
                {(q.concept_tag || q.topic_tag) && <span className="badge-neutral">{q.concept_tag || q.topic_tag}</span>}
              </div>

              <button
                type="button"
                onClick={() => handleRequestSocraticHint(q)}
                disabled={hintLoadingId === q.id || (qHint && !qHint.hasNext)}
                className="btn-secondary min-h-[34px] px-3 py-1 text-xs"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                {hintLoadingId === q.id
                  ? 'Đang suy luận...'
                  : qHint
                  ? qHint.hasNext
                    ? `💡 Gợi ý bước ${qHint.step + 1}`
                    : 'Đã hiển thị đủ 3 gợi ý'
                  : '💡 Gợi ý từng bước'}
              </button>
            </div>

            <div className="reading-prose font-medium text-ink">
              <MathText text={q.content} block />
            </div>

            {qHint && qHint.hints.length > 0 && (
              <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/30">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Gợi ý tư duy từng bước (không tiết lộ đáp án):
                </p>
                {qHint.hints.map((h, hi) => (
                  <div key={hi} className="reading-prose text-sm text-ink">
                    <strong className="font-mono text-xs text-amber-700 dark:text-amber-400">Bước {hi + 1}: </strong>
                    <MathText text={h} />
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 space-y-2.5">
              {q.options.map((opt, oi) => {
                const selected = answers[q.id] === oi;
                return (
                  <button
                    key={oi}
                    type="button"
                    onClick={() => handleSelectOption(q.id, oi)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-accent-500 bg-accent-50 text-ink dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-muted/60'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                        selected
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-line-strong bg-surface-muted text-ink-secondary'
                      }`}
                    >
                      {optionLetter(oi)}
                    </span>
                    <MathText text={opt} className="reading-prose min-w-0 flex-1" />
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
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
              className="mb-3 text-xs font-medium text-ink-muted hover:text-ink"
            >
              ← Quay lại chỉnh chủ đề
            </button>
            <h1 className="text-2xl font-bold text-ink">Thiết lập nhanh lộ trình học</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Chủ đề: <strong className="text-ink">{topic}</strong>
              {sourceFilename ? ` (tài liệu: ${sourceFilename})` : ''}
            </p>
          </div>

          <div className="card space-y-6 p-5 sm:p-6">
            <div>
              <p className="mb-3 text-sm font-semibold text-ink">1. Mức độ hiện tại của bạn?</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {LEVELS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setLevel(item.value)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      level === item.value
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{item.desc}</p>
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

            <div className="border-t border-line pt-5">
              <p className="mb-3 text-sm font-semibold text-ink">2. Mục tiêu học tập chính?</p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {GOALS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setGoal(item.value)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      goal === item.value
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{item.desc}</p>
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

            {/* Privacy Toggle */}
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface-muted/50 px-3.5 py-2.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={anonymousShare}
                onChange={(e) => setAnonymousShare(e.target.checked)}
              />
              <span>Ẩn danh tác giả khi tự động chia sẻ lên Thư viện chung</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="text-xs text-ink-muted">
                <p>Bước kế tiếp: Bài chẩn đoán <strong>05:00</strong>, hiện ngay câu hỏi đầu tiên.</p>
                {cacheHint?.cached && (
                  <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Chủ đề đã có sẵn kiến thức nền — khởi động tức thì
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

  // ==================== STAGE: INPUT, PHOTO-TO-STUDY & SAVED PATHS ====================
  return (
    <Layout>
      <div className="space-y-8">
        {/* Top Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
            <Link
              to="/library"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <Box className="h-3.5 w-3.5" />
              Thư viện 2D/3D
            </Link>
            <Link
              to="/learn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-3.5 py-2 text-ink shadow-sm"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent-600" />
              Học thích ứng AI
            </Link>
            <Link
              to="/mistakes"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              Sổ tay câu sai
            </Link>
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-bold text-ink">Học tập Thích ứng AI</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Chẩn đoán năng lực 4 lớp, xây lộ trình cá nhân hóa kèm sơ đồ tư duy tương tác hoặc chụp ảnh bài tập khó để AI hướng dẫn từng bước.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          {/* Topic / Document Study Path Form */}
          <form
            onSubmit={handleStartOnboarding}
            data-tour-id="learn-diagnostic-card"
            className="card space-y-5 p-5 sm:p-6"
          >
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
                    className="rounded-full border border-line bg-surface-muted/60 px-3 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-accent-400 hover:bg-accent-50 hover:text-accent-700 dark:hover:bg-accent-950/40 dark:hover:text-accent-300"
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-ink">Hoặc tải tài liệu bài học (PDF, DOCX, TXT, Ảnh)</p>
                  <p className="text-xs text-ink-muted">AI bám sát nội dung bài học của bạn để xây lộ trình.</p>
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
                    {compressInfo && <span className="opacity-80">(giảm {compressInfo.saved}%)</span>}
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

            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={anonymousShare}
                onChange={(e) => setAnonymousShare(e.target.checked)}
              />
              Ẩn danh tác giả khi tự động chia sẻ lên Thư viện chung
            </label>

            <div className="flex justify-end">
              <button type="submit" className="btn-accent px-5">
                Tiếp tục thiết lập
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          {/* Photo-to-Study Panel */}
          <div className="card flex flex-col justify-between space-y-4 p-5 sm:p-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-ink">Chụp ảnh bài tập khó</h2>
                    <p className="text-xs text-ink-muted">Nhận diện công thức & giải thích từng bước chi tiết</p>
                  </div>
                </div>
                <select
                  className="input w-auto py-1 text-xs"
                  value={photoSubject}
                  onChange={(e) => setPhotoSubject(e.target.value)}
                >
                  {['Toán học', 'Vật lí', 'Hóa học', 'Sinh học', 'Tin học', 'Tiếng Anh'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={photoLoading}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong bg-surface-muted/40 px-4 py-6 text-center transition-colors hover:border-accent-500 hover:bg-accent-50/30"
              >
                <Camera className="h-6 w-6 text-accent-600" />
                <span className="text-sm font-medium text-ink">
                  {photoLoading ? 'AI đang đọc đề & phân tích công thức...' : 'Tải ảnh hoặc chụp trực tiếp bài tập'}
                </span>
                <span className="text-xs text-ink-muted">Hỗ trợ PNG, JPG, WEBP — công thức Toán, Lý, Hóa viết tay hoặc in</span>
              </button>

              {photoPreviewUrl && (
                <img
                  src={photoPreviewUrl}
                  alt="Ảnh bài tập đã tải lên"
                  className="max-h-44 w-full rounded-xl border border-line object-contain bg-surface-muted/30"
                />
              )}
            </div>

            {photoResult && (
              <div className="space-y-3 border-t border-line pt-4">
                <div className="rounded-xl border border-line bg-surface-muted/50 p-3.5">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Đề bài nhận diện</p>
                  <MathText text={photoResult.extracted_latex} block className="reading-prose text-ink" />
                </div>

                {Array.isArray(photoResult.key_concepts) && photoResult.key_concepts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {photoResult.key_concepts.map((c, i) => (
                      <span key={i} className="badge-accent">
                        {c}
                      </span>
                    ))}
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-4">
                  <MarkdownRichBlock markdown={photoResult.explanation_markdown} />
                </div>

                <button
                  type="button"
                  onClick={handleSavePhotoToMistakes}
                  disabled={savingPhotoNote}
                  className="btn-accent w-full text-xs"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  {savingPhotoNote ? 'Đang lưu...' : 'Lưu vào Sổ tay ôn tập'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Saved Learning Paths */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-ink">Lộ trình học đã lưu</h2>
            <span className="text-xs text-ink-muted">{savedPaths.length} lộ trình</span>
          </div>

          {loadingPaths ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2].map((i) => (
                <div key={i} className="card h-28 animate-pulse bg-surface-muted" />
              ))}
            </div>
          ) : savedPaths.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Chưa có lộ trình học nào"
              description="Nhập một chủ đề phía trên để làm bài chẩn đoán 5 phút và nhận lộ trình cá nhân hóa đầu tiên."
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
                        <h3 className="text-base font-semibold text-ink">{p.topic}</h3>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded p-1 text-ink-muted hover:bg-rose-50 hover:text-status-danger dark:hover:bg-rose-950/40"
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
                          <span className="badge-warning">Sẵn sàng học</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4">
                      {totalMod > 0 && (
                        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                          <div className="h-full rounded-full bg-accent-600 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs text-ink-muted">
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
