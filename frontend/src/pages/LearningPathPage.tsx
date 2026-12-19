import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  Lock,
  Printer,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { MathText } from '@/components/MathText';
import { MermaidBlock } from '@/components/MermaidBlock';
import { ModuleBlockRenderer, MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { VirtualLabSandbox } from '@/components/VirtualLabSandbox';
import { EmptyState, LoadingSpinner } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { getGuestSessionId, getLocalLearningPath, saveLocalLearningPath } from '@/lib/indexedDb';
import { formatScore, optionLetter } from '@/lib/format';
import type {
  DiagnosticLayerItem,
  LearningModule,
  LearningPath,
  LibraryItem,
  LibraryMatchItem,
  LibraryMatchResponse,
} from '@/types';

function LayerCard({
  title,
  subtitle,
  icon: Icon,
  tone,
  items,
  emptyText,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'emerald' | 'amber' | 'rose' | 'violet';
  items: DiagnosticLayerItem[];
  emptyText: string;
}) {
  const toneStyles = {
    emerald: {
      border: 'border-emerald-200 dark:border-emerald-900/60',
      badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    amber: {
      border: 'border-amber-200 dark:border-amber-900/60',
      badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    },
    rose: {
      border: 'border-rose-200 dark:border-rose-900/60',
      badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    },
    violet: {
      border: 'border-sky-200 dark:border-sky-900/60',
      badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    },
  }[tone];

  return (
    <div className={`print-avoid-break rounded-xl border bg-white p-4 dark:bg-zinc-900 ${toneStyles.border}`}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${toneStyles.badge}`}>
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{subtitle}</p>
          </div>
        </div>
        <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-semibold ${toneStyles.badge}`}>
          {items.length}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs italic text-zinc-500 dark:text-zinc-400">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-zinc-100 bg-zinc-50/80 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{item.concept || item.topic || 'Kiến thức'}</span>
                {typeof item.time_ms === 'number' && item.time_ms > 0 && (
                  <span className="font-mono text-[11px] text-zinc-500">
                    {(item.time_ms / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
              <p className="mt-0.5 leading-relaxed text-zinc-600 dark:text-zinc-300">
                <MathText text={item.detail || item.description || ''} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LearningPathPage() {
  const { pathId } = useParams<{ pathId: string }>();
  const toast = useToast();

  const [path, setPath] = useState<LearningPath | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeModId, setActiveModId] = useState<string | null>(null);
  const [generatingLabId, setGeneratingLabId] = useState<string | null>(null);
  const [regeneratingLessonId, setRegeneratingLessonId] = useState<string | null>(null);
  const [relatedMatches, setRelatedMatches] = useState<LibraryMatchItem[]>([]);
  const [previewAsset, setPreviewAsset] = useState<LibraryItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [miniAnswers, setMiniAnswers] = useState<Record<string, Record<string, number>>>({});
  const [miniSubmitted, setMiniSubmitted] = useState<Record<string, boolean>>({});
  const [completingModId, setCompletingModId] = useState<string | null>(null);
  const [sprintMode, setSprintMode] = useState(false);
  const labMatchReqRef = useRef(0);

  // Background prefetch module N+1 while student studies module N
  useEffect(() => {
    if (!path?.id || !activeModId || !path.modules?.length) return;
    const idx = path.modules.findIndex((m) => m.id === activeModId);
    if (idx >= 0 && idx + 1 < path.modules.length) {
      api.post(`/api/learning/paths/${path.id}/prefetch-module/${idx + 1}`).catch(() => {});
    }
  }, [path?.id, activeModId, path?.modules]);

  // Close Quick Preview modal on Escape
  useEffect(() => {
    if (!previewAsset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewAsset(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewAsset]);

  // Flag root when Quick Preview Lesson modal is open so @media print hides background page and unclamps scroll
  useEffect(() => {
    const printingPreviewLesson = Boolean(previewAsset && previewAsset.asset_type === 'LESSON');
    document.documentElement.classList.toggle('print-modal-active', printingPreviewLesson);
    return () => {
      document.documentElement.classList.remove('print-modal-active');
    };
  }, [previewAsset]);

  useEffect(() => {
    if (!pathId) return;
    let active = true;
    (async () => {
      setLoading(true);
      const local = await getLocalLearningPath(pathId);
      let loaded: LearningPath | null = local;
      try {
        const remote = await api.get<LearningPath>(`/api/learning/paths/${pathId}`);
        if (remote && remote.id) {
          loaded = remote;
          await saveLocalLearningPath(remote);
        }
      } catch {
        // use local fallback cleanly
      }
      if (active) {
        setPath(loaded);
        setRelatedMatches((loaded?.related_library_assets || []).filter((m) => m.score >= 50));
        const isModDone = (m: LearningModule) => Boolean(m.completed || m.status === 'completed');
        const firstUnlocked =
          loaded?.modules?.find((m) => !isModDone(m)) || loaded?.modules?.[0] || null;
        setActiveModId(firstUnlocked?.id || null);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
      labMatchReqRef.current += 1;
    };
  }, [pathId]);

  const handleGenerateLab = async (mod: LearningModule, forceRegenerate = false) => {
    if (!path) return;
    const reqToken = ++labMatchReqRef.current;
    setGeneratingLabId(mod.id);
    setRelatedMatches([]);

    // Zero-Token instant preview lookup while AI runs
    api
      .get<LibraryMatchResponse>(
        `/api/library/match?q=${encodeURIComponent(`${path.topic} ${mod.title}`)}&asset_type=INTERACTIVE_LAB`,
        { skipAuth: true }
      )
      .then((m) => {
        if (labMatchReqRef.current !== reqToken) return;
        const filtered = Array.isArray(m?.matches) ? m.matches.filter((item) => item.score >= 50) : [];
        if (filtered.length > 0) {
          setRelatedMatches(filtered.slice(0, 3));
        }
      })
      .catch(() => {});

    try {
      const res = await api.post<{
        html?: string;
        virtual_lab_html?: string;
        source?: string;
        title?: string;
        cached?: boolean;
        reused_from_library?: boolean;
        library_asset_id?: string | null;
        match_score?: number | null;
        badge?: string | null;
        related_library_assets?: LibraryMatchItem[];
        path?: LearningPath;
      }>(`/api/learning/paths/${path.id}/modules/${mod.id}/generate-lab`, {
        guest_session_id: getGuestSessionId(),
        force_regenerate: forceRegenerate,
      });

      const serverRelated = Array.isArray(res.related_library_assets)
        ? res.related_library_assets.filter((item) => item.score >= 50)
        : [];
      if (serverRelated.length > 0) {
        labMatchReqRef.current += 1;
        setRelatedMatches(serverRelated.slice(0, 3));
      }

      let updatedPath: LearningPath;
      if (res.path) {
        updatedPath = res.path;
      } else {
        const isLabReused = Boolean(res.reused_from_library || res.source === 'library_reuse');
        updatedPath = {
          ...path,
          modules: path.modules.map((m) =>
            m.id === mod.id
              ? {
                  ...m,
                  virtual_lab_html: res.virtual_lab_html || res.html || '',
                  virtual_lab_source: res.source || 'ai',
                  virtual_lab_title: res.title || `Thí nghiệm: ${mod.title}`,
                  lab_reused_from_library: isLabReused,
                  lab_library_asset_id: isLabReused ? (res.library_asset_id ?? m.lab_library_asset_id) : null,
                  lab_match_score: isLabReused ? (res.match_score ?? m.lab_match_score) : null,
                  lab_badge: isLabReused ? (res.badge ?? m.lab_badge) : null,
                }
              : m
          ),
        };
      }
      setPath(updatedPath);
      await saveLocalLearningPath(updatedPath);
      toast.success(
        res.source === 'library_reuse' || res.reused_from_library
          ? `⚡ Tải tức thì từ Thư viện (khớp ${Math.round(res.match_score ?? 90)}% — tốn 0 Token AI)!`
          : res.source === 'template_fallback'
          ? 'Đã nạp thí nghiệm tương tác mẫu (Template Lab) và lưu bộ nhớ đệm.'
          : 'AI đã dựng xong thí nghiệm mới & tự động lưu vào Thư viện!'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo thí nghiệm tương tác');
    } finally {
      labMatchReqRef.current += 1;
      setGeneratingLabId(null);
    }
  };

  const handleRegenerateLesson = async (mod: LearningModule) => {
    if (!path) return;
    setRegeneratingLessonId(mod.id);
    try {
      const updatedPath = await api.post<LearningPath>(
        `/api/learning/paths/${path.id}/modules/${mod.id}/regenerate-lesson`,
        { guest_session_id: getGuestSessionId(), force_regenerate: true }
      );
      setPath(updatedPath);
      await saveLocalLearningPath(updatedPath);
      toast.success('AI đã viết lại phiên bản bài giảng mới theo góc nhìn khác!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể tạo phiên bản AI mới lúc này.');
    } finally {
      setRegeneratingLessonId(null);
    }
  };

  const openQuickPreview = async (item: LibraryMatchItem) => {
    setPreviewLoading(true);
    setPreviewAsset({
      id: item.id,
      slug: item.slug,
      title: item.title,
      asset_type: item.asset_type,
      subject: item.subject,
      grade_level: item.grade_level,
      is_verified: item.is_verified,
    });
    try {
      const full = await api.get<LibraryItem>(`/api/library/${encodeURIComponent(item.slug || item.id)}`, {
        skipAuth: true,
      });
      setPreviewAsset(full);
    } catch {
      toast.error('Không thể tải nhanh tài nguyên từ Thư viện.');
      setPreviewAsset(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCompleteModule = async (mod: LearningModule) => {
    if (!path) return;
    const modAns = miniAnswers[mod.id] || {};
    const questions = mod.mini_check || [];
    if (questions.length > 0 && Object.keys(modAns).length < questions.length) {
      toast.warning('Hãy trả lời hết câu hỏi Mini-Check để mở khóa module tiếp theo.');
      return;
    }

    setCompletingModId(mod.id);
    setMiniSubmitted((prev) => ({ ...prev, [mod.id]: true }));

    try {
      const res = await api.post<
        LearningPath & {
          path?: LearningPath;
          score?: number;
          passed?: boolean;
        }
      >(`/api/learning/paths/${path.id}/modules/${mod.id}/complete`, {
        guest_session_id: getGuestSessionId(),
        mini_check_answers: questions.map((q) => ({
          question_id: q.id,
          selected_index: modAns[q.id] ?? null,
        })),
      });

      let updatedPath: LearningPath;
      if (res.path) {
        updatedPath = res.path;
      } else if (Array.isArray(res.modules) && res.modules.length > 0) {
        updatedPath = res as LearningPath;
      } else {
        const modIdx = path.modules.findIndex((m) => m.id === mod.id);
        updatedPath = {
          ...path,
          modules: path.modules.map((m, idx) => {
            if (m.id === mod.id) {
              return { ...m, status: 'completed', completed_at: new Date().toISOString(), mini_check_score: res.score ?? 10 };
            }
            if (idx === modIdx + 1 && m.status === 'locked') {
              return { ...m, status: 'unlocked' };
            }
            return m;
          }),
        };
      }
      setPath(updatedPath);
      await saveLocalLearningPath(updatedPath);
      toast.success('Đã hoàn thành module! Module kế tiếp đã được mở khóa.');
      const nextMod = updatedPath.modules.find((m, i) => i > updatedPath.modules.findIndex((x) => x.id === mod.id));
      if (nextMod) setActiveModId(nextMod.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể hoàn tất module');
    } finally {
      setCompletingModId(null);
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải lộ trình cá nhân hóa..." />
      </Layout>
    );
  }

  if (!path) {
    return (
      <Layout>
        <EmptyState
          icon={Brain}
          title="Không tìm thấy lộ trình học"
          description="Lộ trình có thể đã bị xóa hoặc nằm trên thiết bị khác."
          action={
            <Link to="/learn" className="btn-primary">
              <ArrowLeft className="h-4 w-4" /> Tạo lộ trình mới
            </Link>
          }
        />
      </Layout>
    );
  }

  const isModuleDone = (m: LearningModule) => Boolean(m.completed || m.status === 'completed');
  const isModuleLocked = (m: LearningModule, idx: number) => {
    if (m.status === 'unlocked' || m.status === 'completed' || m.completed) return false;
    if (m.status === 'locked') return true;
    return idx > 0 && !isModuleDone(path.modules[idx - 1]);
  };

  const report = path.diagnostic_report;
  const activeMod = path.modules.find((m) => m.id === activeModId) || path.modules[0] || null;
  const completedCount = path.modules.filter(isModuleDone).length;
  const progressPct = path.modules.length > 0 ? Math.round((completedCount / path.modules.length) * 100) : path.progress_percent || 0;
  const reportScore = report?.mastery_score ?? report?.score ?? 0;
  const visibleRelatedMatches = relatedMatches.filter((m) => m.score >= 50);
  const isPreviewLesson = previewAsset?.asset_type === 'LESSON';

  return (
    <Layout>
      <div className="learning-path-body space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to="/learn" className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
              <ArrowLeft className="h-3.5 w-3.5" /> Tất cả lộ trình
            </Link>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{path.topic}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="badge-neutral">{path.self_level || path.current_level || 'Cơ bản'}</span>
              <span className="badge-accent">{path.goal || path.learning_goal || 'Hiểu bản chất'}</span>
              <span className="badge-success tabular-nums">
                {completedCount}/{path.modules.length} module ({progressPct}%)
              </span>
            </div>
          </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {report && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" /> In / Lưu PDF ôn tập
                </button>
              )}
              {report && (
                <div className="card px-4 py-3 text-right">
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">Điểm chẩn đoán đầu vào</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {formatScore(reportScore)}/10
                  </p>
                  <p className="text-xs text-zinc-500">
                    Đúng {report.correct_count}/{report.total_questions} câu
                  </p>
                </div>
              )}
            </div>
        </div>

        {/* 4-Layer Diagnostic Capability Map */}
        {report && (
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Báo cáo chẩn đoán năng lực 4 lớp
              </h2>
              {report.summary && (
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  <MathText text={report.summary} />
                </p>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <LayerCard
                title="1. Kiến thức nền (Đã vững)"
                subtitle="Phần bạn đã hiểu đúng và phản xạ ổn định"
                icon={CheckCircle2}
                tone="emerald"
                items={report.foundations || []}
                emptyText="Chưa ghi nhận kiến thức nền vững ở lượt chẩn đoán này."
              />
              <LayerCard
                title="2. Lỗ hổng kiến thức"
                subtitle="Kiến thức chưa nắm hoặc bỏ trống câu hỏi"
                icon={HelpCircle}
                tone="amber"
                items={report.gaps || []}
                emptyText="Tuyệt vời! Không phát hiện lỗ hổng nghiêm trọng."
              />
              <LayerCard
                title="3. Kiến thức sai / Hiểu nhầm"
                subtitle="Lý do bạn chọn nhầm phương án nhiễu (Misconception)"
                icon={AlertTriangle}
                tone="rose"
                items={report.misconceptions || []}
                emptyText="Không phát hiện hiểu nhầm đặc trưng."
              />
              <LayerCard
                title="4. Cảnh báo đoán mò"
                subtitle="Phản xạ quá nhanh (< 3s) dù chọn đúng hay sai"
                icon={Zap}
                tone="violet"
                items={report.guesses || []}
                emptyText="Thời gian làm bài hợp lý, không phát hiện dấu hiệu đoán mò."
              />
            </div>
          </section>
        )}

        {/* Personalized Modules */}
        <section className="grid gap-6 lg:grid-cols-[280px_1fr] print:block">
          {/* Module stepper sidebar */}
          <div className="no-print space-y-2">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Lộ trình từng bước
            </h2>
            {path.modules.map((mod, idx) => {
              const isSelected = activeMod?.id === mod.id;
              const isLocked = isModuleLocked(mod, idx);
              const isDone = isModuleDone(mod);

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => !isLocked && setActiveModId(mod.id)}
                  disabled={isLocked}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                      : isLocked
                      ? 'cursor-not-allowed border-zinc-200 bg-zinc-100/70 opacity-60 dark:border-zinc-800 dark:bg-zinc-900/40'
                      : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : isLocked
                        ? 'bg-zinc-300 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-400'
                        : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : isLocked ? <Lock className="h-3 w-3" /> : idx + 1}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{mod.title}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {isDone
                        ? 'Đã hoàn thành'
                        : isLocked
                        ? 'Chưa mở khóa'
                        : mod.estimated_minutes
                        ? `~${mod.estimated_minutes} phút`
                        : 'Sẵn sàng học'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Module Detail */}
          {activeMod && (
            <div className="space-y-6">
              <div className={`card space-y-5 p-5 sm:p-6 ${sprintMode ? 'ring-2 ring-amber-400/60' : ''}`}>
                <div className="border-b border-zinc-200 pb-4 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge-accent font-mono">
                      Module {path.modules.findIndex((m) => m.id === activeMod.id) + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSprintMode((s) => !s)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${sprintMode ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'border-zinc-200 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300'}`}
                    >
                      ⚡ {sprintMode ? 'Micro-Sprint 3–5p (Đang bật)' : 'Micro-Sprint 3–5p'}
                    </button>
                    {(activeMod.reused_from_library || activeMod.lesson_source === 'library_reuse') && (
                      <span className="badge-success">
                        <Zap className="h-3 w-3" />
                        {(activeMod.badge || 'Tải tức thì từ Thư viện').replace(/^⚡\s*/, '')}
                        {typeof activeMod.match_score === 'number' ? ` (${Math.round(activeMod.match_score)}%)` : ''}
                      </span>
                    )}
                    {isModuleDone(activeMod) && (
                      <span className="badge-success">
                        <CheckCircle2 className="h-3 w-3" /> Đã hoàn thành
                      </span>
                    )}
                    <div className="no-print ml-auto flex flex-wrap items-center gap-1.5">
                      {(activeMod.reused_from_library || activeMod.lesson_source === 'library_reuse') && (
                        <button
                          type="button"
                          onClick={() => handleRegenerateLesson(activeMod)}
                          disabled={regeneratingLessonId === activeMod.id}
                          className="btn-secondary px-2.5 py-1 text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {regeneratingLessonId === activeMod.id ? 'Đang viết lại...' : 'Tạo phiên bản AI mới'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="btn-ghost px-2.5 py-1 text-xs"
                      >
                        <Printer className="h-3.5 w-3.5" /> In / Lưu PDF ôn tập
                      </button>
                    </div>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold text-zinc-900 dark:text-zinc-100">{activeMod.title}</h2>
                  {(activeMod.objective || activeMod.summary) && (
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      <MathText text={activeMod.objective || activeMod.summary} />
                    </p>
                  )}
                </div>

                {/* Multimodal Blocks */}
                {activeMod.blocks && activeMod.blocks.length > 0 && (
                  <div className="space-y-4">
                    {activeMod.blocks.map((blk, i) => (
                      <ModuleBlockRenderer key={i} block={blk} />
                    ))}
                  </div>
                )}

                {activeMod.key_formulas && activeMod.key_formulas.length > 0 && (
                  <div className="print-avoid-break rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Công thức trọng tâm</p>
                    <div className="space-y-1.5">
                      {activeMod.key_formulas.map((f, fi) => (
                        <MathText key={fi} text={f.includes('$') ? f : `$$${f}$$`} block className="text-sm" />
                      ))}
                    </div>
                  </div>
                )}

                {activeMod.content_markdown && <MarkdownRichBlock markdown={activeMod.content_markdown} />}

                {(activeMod.visual_mermaid || activeMod.mermaid_diagram) && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Sơ đồ tư duy & quy trình</h4>
                    <MermaidBlock chart={(activeMod.visual_mermaid || activeMod.mermaid_diagram)!} />
                  </div>
                )}

                {activeMod.visual_svg && (
                  <ModuleBlockRenderer block={{ type: 'svg', title: 'Hình minh họa trực quan', content: activeMod.visual_svg }} />
                )}

                {/* Virtual Lab Section */}
                <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
                  <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                        <FlaskConical className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                        Phòng thí nghiệm ảo tương tác
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Chạy trong khung iframe cô lập an toàn (sandbox=&quot;allow-scripts&quot;).
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleGenerateLab(activeMod, false)}
                        disabled={generatingLabId === activeMod.id}
                        className="btn-accent text-xs"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        {generatingLabId === activeMod.id
                          ? 'Đang tìm & tạo mô phỏng...'
                          : activeMod.virtual_lab_html
                          ? 'Tải lại thí nghiệm'
                          : 'Tạo thí nghiệm tương tác'}
                      </button>
                      {activeMod.virtual_lab_html && (
                        <button
                          type="button"
                          onClick={() => handleGenerateLab(activeMod, true)}
                          disabled={generatingLabId === activeMod.id}
                          className="btn-secondary text-xs"
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Tạo phiên bản AI mới
                        </button>
                      )}
                    </div>
                  </div>

                  {visibleRelatedMatches.length > 0 && (
                    <div className="no-print mb-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                      <p className="mb-1.5 font-semibold text-amber-900 dark:text-amber-200">
                        Thí nghiệm tương tác & bài giảng liên quan có sẵn:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {visibleRelatedMatches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => openQuickPreview(m)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200"
                          >
                            <FlaskConical className="h-3 w-3" />
                            <span>{m.title}</span>
                            <span className="font-mono text-[10px] opacity-75">{Math.round(m.score)}%</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeMod.virtual_lab_html ? (
                    <div className="space-y-2">
                      {(activeMod.lab_reused_from_library || activeMod.virtual_lab_source === 'library_reuse') && (
                        <p className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Zap className="h-3.5 w-3.5" />
                          {(activeMod.lab_badge || 'Tải tức thì từ Thư viện').replace(/^⚡\s*/, '')}
                          {(() => {
                            const labScore =
                              typeof activeMod.lab_match_score === 'number'
                                ? activeMod.lab_match_score
                                : activeMod.lesson_source !== 'library_reuse' && typeof activeMod.match_score === 'number'
                                ? activeMod.match_score
                                : null;
                            return labScore !== null ? ` (khớp ${Math.round(labScore)}% — 0 Token AI)` : '';
                          })()}
                        </p>
                      )}
                      <VirtualLabSandbox
                        html={activeMod.virtual_lab_html}
                        title={activeMod.virtual_lab_title || activeMod.title}
                        source={activeMod.virtual_lab_source}
                        loading={generatingLabId === activeMod.id}
                      />
                    </div>
                  ) : (
                    <div className="no-print rounded-xl border border-dashed border-zinc-300 bg-zinc-50/60 p-6 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                      Nhấn <strong>&ldquo;Tạo thí nghiệm tương tác&rdquo;</strong> để AI sinh mô phỏng kéo thả trực quan cho module này. Kết quả được lưu cache tự động.
                    </div>
                  )}
                </div>
              </div>

              {/* Mini-Check Quiz */}
              <div className="card space-y-5 p-5 sm:p-6">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Kiểm tra nhanh (Mini-Check)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Hoàn thành câu hỏi ngắn bên dưới để xác nhận hiểu bài và mở khóa module tiếp theo.
                  </p>
                </div>

                {activeMod.mini_check && activeMod.mini_check.length > 0 ? (
                  <div className="space-y-4">
                    {activeMod.mini_check.map((q, qi) => {
                      const selected = miniAnswers[activeMod.id]?.[q.id];
                      const showFeedback = Boolean(miniSubmitted[activeMod.id] || isModuleDone(activeMod));
                      return (
                        <div key={q.id} className="print-avoid-break rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                          <div className="mb-3 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            <span className="mr-1.5 font-mono text-xs text-zinc-500">Câu {qi + 1}.</span>
                            <MathText text={q.content} />
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, oi) => {
                              const isChosen = selected === oi;
                              const isCorrect = q.correct_index === oi;
                              let cls =
                                'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200';
                              if (showFeedback && isCorrect) {
                                cls =
                                  'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200';
                              } else if (showFeedback && isChosen && !isCorrect) {
                                cls =
                                  'border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200';
                              } else if (isChosen) {
                                cls =
                                  'border-accent-500 bg-accent-50 text-accent-900 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-100';
                              }
                              return (
                                <button
                                  key={oi}
                                  type="button"
                                  onClick={() =>
                                    setMiniAnswers((prev) => ({
                                      ...prev,
                                      [activeMod.id]: { ...(prev[activeMod.id] || {}), [q.id]: oi },
                                    }))
                                  }
                                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${cls}`}
                                >
                                  <span className="font-mono font-semibold">{optionLetter(oi)}.</span>
                                  <MathText text={opt} className="min-w-0 flex-1" />
                                </button>
                              );
                            })}
                          </div>
                          {showFeedback && q.explanation && (
                            <p className="mt-2.5 text-xs text-zinc-600 dark:text-zinc-400">
                              <strong className="font-semibold">Giải thích:</strong> <MathText text={q.explanation} />
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">Module này không yêu cầu câu hỏi Mini-Check.</p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleCompleteModule(activeMod)}
                    disabled={completingModId === activeMod.id}
                    className="btn-primary"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {completingModId === activeMod.id
                      ? 'Đang lưu...'
                      : isModuleDone(activeMod)
                      ? 'Cập nhật hoàn thành'
                      : 'Hoàn thành & Mở khóa module tiếp'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Inline Quick Preview Modal for related library assets */}
      {previewAsset && (
        <div
          className={`${isPreviewLesson ? 'print-modal-overlay' : 'no-print'} fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-6`}
          onClick={() => setPreviewAsset(null)}
          role="dialog"
          aria-modal="true"
          aria-label={previewAsset.title}
        >
          <div
            className="print-modal-dialog flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0 pr-3">
                <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {previewAsset.title}
                </h3>
                <p className="text-[11px] text-zinc-500">
                  {previewAsset.subject}
                  {previewAsset.grade_level ? ` • Lớp ${previewAsset.grade_level}` : ''} • Mở xem tức thì từ Thư viện
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isPreviewLesson && !previewLoading && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" /> In / Lưu PDF ôn tập
                  </button>
                )}
                <Link
                  to={`/library?open=${encodeURIComponent(previewAsset.slug || previewAsset.id)}`}
                  className="btn-secondary px-2.5 py-1 text-xs"
                >
                  Mở trong Thư viện
                </Link>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Đóng xem nhanh"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="print-modal-body flex-1 overflow-auto p-4">
              {previewLoading ? (
                <div className="h-[360px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              ) : isPreviewLesson ? (
                <div>
                  <div className="print-only mb-4 border-b border-zinc-300 pb-2">
                    <h1 className="text-xl font-bold text-black">{previewAsset.title}</h1>
                    <p className="text-xs text-zinc-700">
                      {previewAsset.subject}
                      {previewAsset.grade_level || previewAsset.grade
                        ? ` • Lớp ${previewAsset.grade_level || previewAsset.grade}`
                        : ''}
                      {' '}• MetaLearn AI
                    </p>
                  </div>
                  <MarkdownRichBlock markdown={previewAsset.content_markdown || ''} />
                </div>
              ) : (
                <VirtualLabSandbox
                  html={previewAsset.lab_html_code || previewAsset.html_content || ''}
                  title={previewAsset.title}
                  source={previewAsset.is_verified ? 'verified' : 'library_reuse'}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
