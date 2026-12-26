import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  Edit3,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Trophy,
  Upload,
  Wand2,
  XCircle,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { ExamQuestionEditor } from '@/components/ExamQuestionEditor';
import { SectionScoringPanel } from '@/components/SectionScoringPanel';
import { ImportPreviewModal, type UnifiedImportPreview } from '@/components/ImportPreviewModal';
import {
  ExamSplitViewInspector,
  type SplitViewPublishPayload,
} from '@/components/exams/ExamSplitViewInspector';
import { ExamPublishSuccessModal } from '@/components/exams/ExamPublishSuccessModal';
import { ExamVariantExportModal } from '@/components/exams/ExamVariantExportModal';
import {
  DEFAULT_EXAM_BOUNTY_POOL,
  ExamBountyPoolPanel,
} from '@/components/exams/ExamBountyPoolPanel';
import { LoadingSpinner } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { awardMetaLearnCoin } from '@/contexts/EconomyContext';
import {
  api,
  checkExamCode,
  downloadExamTemplate,
  exportExamPrint,
  parseExamFileV2,
  toFriendlyErrorMessage,
} from '@/lib/api';
import {
  ingestExamFiles,
  ingestRawExamText,
  sanitizeQuestionsForPublish,
  type AutoBuiltExamDraft,
  type IngestProgress,
} from '@/lib/examFileIngest';
import { triggerDownload } from '@/lib/export';
import { createId } from '@/lib/id';
import type {
  CodeAvailabilityResponse,
  Difficulty,
  Exam,
  ExamBountyPool,
  ExamParseV2Metadata,
  Question,
  QuestionType,
  ReadingPassage,
} from '@/types';
import type {
  AntiCheatConfig,
  ExamMode,
  ExamSection,
  LeaderboardConfig,
  LeaderboardCriterion,
  LeaderboardTieBreaker,
  QuestionBank,
  ReviewPolicy,
  ScoringRule,
  SectionScoringConfig,
  ShuffleGroupsMode,
  SubExamConfig,
  Visibility,
} from '@/types/v2';
import {
  criterionToLegacyMode,
  DEFAULT_ANTI_CHEAT,
  DEFAULT_LEADERBOARD_CONFIG,
  DEFAULT_SCORING_RULE,
  DEFAULT_SECTION_SCORING_CONFIG,
  DEFAULT_SUB_EXAM_CONFIG,
  LEADERBOARD_CRITERION_LABELS,
  LEADERBOARD_TIE_BREAKER_LABELS,
  legacyModeToLeaderboardConfig,
  normalizePriorityOrder,
  REVIEW_POLICY_LABELS,
  SECTION_SHORT_LABELS,
  SHUFFLE_GROUPS_LABELS,
  VISIBILITY_LABELS,
} from '@/types/v2';

type CreatorTab = 'upload' | 'ai' | 'manual';

const UNAMBIGUOUS_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACCEPTED_IMPORT_EXTENSIONS =
  '.docx,.xlsx,.pdf,.txt,.md,.json,.png,.jpg,.jpeg,.webp,.zip';

function generateAutoExamCode(len = 10): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    out += UNAMBIGUOUS_ALPHABET[bytes[i] % UNAMBIGUOUS_ALPHABET.length];
  }
  return out;
}

export function ExamCreatorPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [exportingPrint, setExportingPrint] = useState<'docx' | 'html' | null>(null);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CreatorTab>(() => {
    if (searchParams.get('mode') === 'upload') return 'upload';
    return isEditing ? 'manual' : 'upload';
  });
  const [uploadHighlight, setUploadHighlight] = useState(false);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const questionsListScrollRef = useRef<HTMLDivElement | null>(null);

  // Core metadata & config
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [organization, setOrganization] = useState('');
  const [schoolYear, setSchoolYear] = useState('');
  const [originalCode, setOriginalCode] = useState('');
  const [description, setDescription] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [codeCheck, setCodeCheck] = useState<CodeAvailabilityResponse | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const [durationMinutes, setDurationMinutes] = useState(45);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [shuffleTfItems, setShuffleTfItems] = useState(false);
  const [requireLogin, setRequireLogin] = useState(false);
  const [askClassName, setAskClassName] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(0);
  const [visibility, setVisibility] = useState<Visibility>('LINK_ONLY');
  const [examMode, setExamMode] = useState<ExamMode>('EXAM');
  const [reviewPolicy, setReviewPolicy] = useState<ReviewPolicy>('IMMEDIATE_FULL');
  const [leaderboardConfig, setLeaderboardConfig] = useState<LeaderboardConfig>(
    DEFAULT_LEADERBOARD_CONFIG
  );
  const [subExamConfig, setSubExamConfig] = useState<SubExamConfig>(DEFAULT_SUB_EXAM_CONFIG);
  const [redrawingFixed, setRedrawingFixed] = useState(false);
  const [accessPassword, setAccessPassword] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [antiCheat, setAntiCheat] = useState<AntiCheatConfig>(DEFAULT_ANTI_CHEAT);
  const [scoringRule, setScoringRule] = useState<ScoringRule>(DEFAULT_SCORING_RULE);
  const [sectionScoring, setSectionScoring] = useState<SectionScoringConfig>(
    DEFAULT_SECTION_SCORING_CONFIG
  );
  const [questions, setQuestions] = useState<Question[]>([]);
  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [bountyPool, setBountyPool] = useState<ExamBountyPool>(DEFAULT_EXAM_BOUNTY_POOL);
  const [lockedBountyFunded, setLockedBountyFunded] = useState<number>(0);

  // Batch point setter per Part
  const [batchPoints, setBatchPoints] = useState<Record<ExamSection, string>>({
    PART_I: '0.25',
    PART_II: '1',
    PART_III: '0.5',
    PART_IV: '2',
  });

  // Multi-file local ingest & Split-View Auto-Builder state
  const [rawPaste, setRawPaste] = useState('');
  const [autoEnrichOnImport, setAutoEnrichOnImport] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [ingestProgress, setIngestProgress] = useState<IngestProgress | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importPreview, setImportPreview] = useState<UnifiedImportPreview | null>(null);
  const [autoBuiltDraft, setAutoBuiltDraft] = useState<AutoBuiltExamDraft | null>(null);
  const [publishedModal, setPublishedModal] = useState<{
    title: string;
    shareCode: string;
    questionCount: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const ingestAbortRef = useRef<AbortController | null>(null);

  // AI tab
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const [generatingAi, setGeneratingAi] = useState(false);

  const shouldVirtualizeQuestions = questions.length > 20;
  const questionVirtualizer = useVirtualizer({
    count: shouldVirtualizeQuestions ? questions.length : 0,
    getScrollElement: () => questionsListScrollRef.current,
    estimateSize: () => 340,
    overscan: 4,
  });

  // Honor ?mode=upload deep link (e.g. from Ctrl+K "Tạo đề từ File (Kéo-thả)")
  useEffect(() => {
    if (searchParams.get('mode') !== 'upload') return;
    setActiveTab('upload');
    setUploadHighlight(true);
    const scrollTimer = window.setTimeout(() => {
      dropZoneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dropZoneRef.current?.focus();
    }, 80);
    const clearTimer = window.setTimeout(() => setUploadHighlight(false), 2600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [searchParams]);

  useEffect(() => {
    api
      .get<QuestionBank[]>('/api/banks')
      .then((res) => setBanks(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const res = await api.get<Exam>(`/api/exams/${id}`);
        if (!active) return;
        setTitle(res.title || '');
        setSubject(res.subject || '');
        setGrade(res.grade_level || res.grade || '');
        setOrganization(res.organization || '');
        setSchoolYear(res.school_year || '');
        setOriginalCode(res.original_code || '');
        setDescription(res.description || '');
        setCustomSlug(res.custom_slug || res.share_code || '');
        setPassages(Array.isArray(res.passages) ? res.passages : []);
        setDurationMinutes(res.duration_minutes ?? 45);
        setShuffleQuestions(res.shuffle_questions ?? true);
        setShuffleOptions(res.shuffle_options ?? true);
        setShuffleTfItems(res.shuffle_true_false_items ?? false);
        setRequireLogin(res.require_login ?? false);
        setAskClassName(res.ask_class_name ?? true);
        setMaxAttempts(res.max_attempts ?? 0);
        setVisibility(res.visibility || 'LINK_ONLY');
        setExamMode(res.exam_mode || 'EXAM');
        setReviewPolicy(
          res.review_policy ||
            (res.show_result_immediately === false ? 'SCORE_ONLY' : 'IMMEDIATE_FULL')
        );
        if (res.leaderboard_config?.priority_order?.length) {
          setLeaderboardConfig({
            enabled: res.leaderboard_config.enabled ?? res.leaderboard_public ?? true,
            priority_order: normalizePriorityOrder(res.leaderboard_config.priority_order),
            tie_breaker: res.leaderboard_config.tie_breaker || 'duration_asc',
          });
        } else {
          setLeaderboardConfig(
            legacyModeToLeaderboardConfig(res.leaderboard_mode, res.leaderboard_public ?? true)
          );
        }
        if (res.sub_exam_config) {
          setSubExamConfig({
            ...DEFAULT_SUB_EXAM_CONFIG,
            ...res.sub_exam_config,
            group_counts: res.sub_exam_config.group_counts || [],
            fixed_question_ids: res.sub_exam_config.fixed_question_ids || [],
          });
        }
        setAvailableFrom(res.available_from ? res.available_from.slice(0, 16) : '');
        setAvailableTo(res.available_to ? res.available_to.slice(0, 16) : '');
        if (res.bounty_pool) {
          setBountyPool({
            ...DEFAULT_EXAM_BOUNTY_POOL,
            ...res.bounty_pool,
          });
          setLockedBountyFunded(res.bounty_pool.total_funded || 0);
        } else {
          setBountyPool(DEFAULT_EXAM_BOUNTY_POOL);
          setLockedBountyFunded(0);
        }
        if (res.anti_cheat_config) setAntiCheat(res.anti_cheat_config);
        if (res.scoring_rule) setScoringRule(res.scoring_rule);
        if (res.section_scoring) {
          setSectionScoring(res.section_scoring);
        } else if (res.scoring_rule?.true_false_points_centi?.length === 5) {
          const tiersMilli = res.scoring_rule.true_false_points_centi.map(
            (c) => Math.round(c * 10)
          ) as [number, number, number, number, number];
          setSectionScoring((prev) => ({
            ...prev,
            tf_tiers_milli: tiersMilli,
          }));
        }
        setQuestions(Array.isArray(res.questions) ? res.questions : []);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không tải được đề thi.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, toast]);

  // Live 300ms debounced custom code availability check
  useEffect(() => {
    const trimmed = customSlug.trim();
    if (!trimmed) {
      setCodeCheck(null);
      setCheckingCode(false);
      return;
    }
    let active = true;
    setCheckingCode(true);
    const timer = setTimeout(async () => {
      try {
        const res = await checkExamCode(trimmed, id);
        if (active) setCodeCheck(res);
      } catch {
        if (active) setCodeCheck(null);
      } finally {
        if (active) setCheckingCode(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [customSlug, id]);

  const handleDownloadTemplate = async (format: 'docx' | 'xlsx' | 'json') => {
    setDownloadingTemplate(format);
    try {
      const blob = await downloadExamTemplate(format);
      triggerDownload(blob, `mau-de-thi-metalearn-a50.${format}`);
      toast.success(`Đã tải tệp mẫu .${format.toUpperCase()} chuẩn Bộ GD&ĐT!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được tệp mẫu.');
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleExportPrint = async (format: 'docx' | 'html') => {
    if (!id) return;
    setExportingPrint(format);
    try {
      const blob = await exportExamPrint(id, format);
      const slug = customSlug.trim() || id;
      if (format === 'html') {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        triggerDownload(blob, `de-in-giay-${slug}.docx`);
      }
      toast.success(
        format === 'docx'
          ? 'Đã xuất tệp Word đề in giấy chuẩn Bộ GD&ĐT!'
          : 'Đã mở bản xem in giấy trong thẻ mới!'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xuất được đề in giấy.');
    } finally {
      setExportingPrint(null);
    }
  };

  const processImportedFiles = async (filesInput: File[] | FileList) => {
    const files = Array.from(filesInput || []);
    if (files.length === 0) return;

    ingestAbortRef.current?.abort();
    const ctrl = new AbortController();
    ingestAbortRef.current = ctrl;

    setParsing(true);
    setIngestProgress({
      stage: 'reading',
      percent: 5,
      message: `Đang chuẩn bị đọc ${files.length} tệp đề thi...`,
    });

    try {
      const hasZip = files.some((f) => f.name.toLowerCase().endsWith('.zip'));
      if (hasZip && files.length === 1) {
        const res = await parseExamFileV2(files[0], autoEnrichOnImport);
        setImportPreview({
          metadata: res.metadata,
          questions: Array.isArray(res.questions) ? res.questions : [],
          warnings: Array.isArray(res.warnings) ? res.warnings : [],
          extracted_media_count: res.extracted_media_count || 0,
          missing_fields: res.missing_fields || [],
          source: files[0].name,
        });
        toast.success(`Đã bóc tách ${res.questions?.length || 0} câu hỏi từ "${files[0].name}"!`);
        return;
      }

      const draft = await ingestExamFiles(files, {
        onProgress: setIngestProgress,
        signal: ctrl.signal,
        subjectHint: subject,
      });

      // Fallback cleanly to server parser if a single non-text file yielded 0 local questions
      if (draft.questions.length === 0 && files.length === 1 && navigator.onLine) {
        try {
          setIngestProgress({
            stage: 'ast_parse',
            percent: 90,
            message: 'Đang dùng máy chủ phân tích sâu định dạng tệp...',
          });
          const res = await parseExamFileV2(files[0], autoEnrichOnImport);
          if (Array.isArray(res.questions) && res.questions.length > 0) {
            setImportPreview({
              metadata: res.metadata,
              questions: res.questions,
              warnings: Array.isArray(res.warnings) ? res.warnings : [],
              extracted_media_count: res.extracted_media_count || 0,
              missing_fields: res.missing_fields || [],
              source: files[0].name,
            });
            toast.success(`Đã bóc tách ${res.questions.length} câu hỏi từ "${files[0].name}"!`);
            return;
          }
        } catch {
          // keep local draft with warnings
        }
      }

      setAutoBuiltDraft(draft);
      toast.success(
        `Đã tự động dựng ${draft.questions.length} câu hỏi (${draft.greenCount} chuẩn${
          draft.yellowCount > 0 ? `, ${draft.yellowCount} cần kiểm tra` : ''
        })!`
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        toast.info('Đã hủy quá trình phân tích tệp.');
      } else {
        toast.error(toFriendlyErrorMessage(err, 'Không thể đọc tệp đề thi lúc này.'));
      }
    } finally {
      setParsing(false);
      setIngestProgress(null);
      ingestAbortRef.current = null;
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processImportedFiles(e.target.files);
    }
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processImportedFiles(e.dataTransfer.files);
    }
  };

  const handleParsePasted = async () => {
    if (!rawPaste.trim()) {
      toast.warning('Hãy dán nội dung đề thi trước.');
      return;
    }
    setParsing(true);
    try {
      const draft = await ingestRawExamText(rawPaste, 'Văn bản dán trực tiếp');
      setAutoBuiltDraft(draft);
      toast.success(`Đã dựng cấu trúc ${draft.questions.length} câu hỏi trong trình duyệt!`);
    } catch (err) {
      toast.error(toFriendlyErrorMessage(err, 'Không thể phân tích nội dung đề thi.'));
    } finally {
      setParsing(false);
    }
  };

  const applySplitViewPayload = (p: SplitViewPublishPayload) => {
    if (p.metadata.title) setTitle(p.metadata.title);
    if (p.metadata.subject) setSubject(p.metadata.subject);
    if (p.metadata.grade) setGrade(p.metadata.grade);
    if (p.metadata.organization) setOrganization(p.metadata.organization);
    if (p.metadata.school_year) setSchoolYear(p.metadata.school_year);
    if (p.metadata.original_code) setOriginalCode(p.metadata.original_code);
    if (typeof p.metadata.duration_minutes === 'number') {
      setDurationMinutes(Math.max(0, p.metadata.duration_minutes));
    }
    if (p.metadata.custom_slug) setCustomSlug(p.metadata.custom_slug);
    setShuffleQuestions(p.metadata.shuffle_questions);
    setShuffleOptions(p.metadata.shuffle_options);
    setPassages(p.passages || []);
    setQuestions(p.questions || []);
    setAutoBuiltDraft(null);
    setActiveTab('manual');
    toast.success(`Đã đưa ${p.questions.length} câu hỏi và siêu dữ liệu vào trình biên tập!`);
  };

  const handleSplitViewPublishNow = async (p: SplitViewPublishPayload) => {
    const normalizedLb: LeaderboardConfig = {
      ...leaderboardConfig,
      priority_order: normalizePriorityOrder(leaderboardConfig.priority_order),
    };
    const payload: Record<string, unknown> = {
      title: (p.metadata.title || title || 'Đề thi mới').trim(),
      subject: (p.metadata.subject || subject || '').trim(),
      grade: (p.metadata.grade || grade || '').trim(),
      grade_level: (p.metadata.grade || grade || '').trim(),
      organization: (p.metadata.organization || organization || '').trim(),
      school_year: (p.metadata.school_year || schoolYear || '').trim(),
      original_code: (p.metadata.original_code || originalCode || '').trim(),
      description: description.trim(),
      duration_minutes: Math.max(0, Number(p.metadata.duration_minutes ?? durationMinutes) || 0),
      shuffle_questions: p.metadata.shuffle_questions,
      shuffle_options: p.metadata.shuffle_options,
      shuffle_true_false_items: shuffleTfItems,
      show_result_immediately: reviewPolicy === 'IMMEDIATE_FULL',
      require_login: requireLogin,
      ask_class_name: askClassName,
      max_attempts: maxAttempts,
      visibility,
      exam_mode: examMode,
      review_policy: reviewPolicy,
      leaderboard_mode: criterionToLegacyMode(normalizedLb.priority_order[0]),
      leaderboard_public: normalizedLb.enabled,
      leaderboard_config: normalizedLb,
      sub_exam_config: subExamConfig,
      anti_cheat_config: antiCheat,
      scoring_rule: scoringRule,
      section_scoring: sectionScoring,
      passages: p.passages || [],
      questions: sanitizeQuestionsForPublish(p.questions),
      is_published: true,
    };
    if (p.metadata.custom_slug) {
      payload.custom_slug = p.metadata.custom_slug;
      payload.share_code = p.metadata.custom_slug;
    }

    const created = await api.post<Exam & { code?: string }>('/api/exams', payload);
    const resolvedCode = created?.share_code || created?.code || p.metadata.custom_slug || '';
    awardMetaLearnCoin({
      reason: 'create_content',
      idempotencyKey: `create_exam_${created?.id || Date.now()}`,
      label: 'Tạo đề thi mới (+35 MLC)',
    });
    setAutoBuiltDraft(null);
    setPublishedModal({
      title: String(payload.title),
      shareCode: resolvedCode,
      questionCount: p.questions.length,
    });
    toast.success('Đã xuất bản đề thi & tạo phòng thi thành công!');
  };

  const applyImportMetadata = (meta?: ExamParseV2Metadata) => {
    if (!meta) return;
    if (meta.title && (!title.trim() || !isEditing)) setTitle(meta.title);
    if (meta.subject) setSubject(meta.subject);
    if (meta.grade_level) setGrade(meta.grade_level);
    if (meta.description) setDescription(meta.description);
    if (meta.custom_slug) setCustomSlug(meta.custom_slug);
    if (typeof meta.duration_minutes === 'number') setDurationMinutes(Math.max(0, meta.duration_minutes));
    if (meta.mode) setExamMode(meta.mode);
    if (meta.review_policy) setReviewPolicy(meta.review_policy);
    if (meta.sub_exam_config) {
      setSubExamConfig((prev) => ({ ...prev, ...meta.sub_exam_config! }));
    }
  };

  const handleGenerateAi = async () => {
    if (!aiTopic.trim()) {
      toast.warning('Nhập chủ đề để AI tạo đề.');
      return;
    }
    setGeneratingAi(true);
    try {
      const res = await api.post<{ title?: string; questions?: Question[] }>('/api/exams/generate-ai', {
        topic: aiTopic.trim(),
        count: aiCount,
        difficulty: aiDifficulty,
        duration_minutes: durationMinutes,
        subject: subject.trim() || undefined,
      });
      const list = res.questions || [];
      if (list.length === 0) {
        toast.warning('AI chưa trả về câu hỏi nào.');
        return;
      }
      if (!title.trim()) setTitle(res.title || `Kiểm tra: ${aiTopic.trim()}`);
      setQuestions((prev) => [
        ...prev,
        ...list.map((q) => ({
          ...q,
          id: q.id || createId('q'),
          question_type: q.question_type || 'MCQ_SINGLE',
          section: q.section || 'PART_I',
          points_centi: q.points_centi ?? 25,
        })),
      ]);
      toast.success(`Đã thêm ${list.length} câu hỏi!`);
      setActiveTab('manual');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi sinh đề AI.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const addQuestionByType = (qt: QuestionType) => {
    const secMap = {
      MCQ_SINGLE: 'PART_I',
      TRUE_FALSE_GROUP: 'PART_II',
      SHORT_ANSWER: 'PART_III',
      ESSAY: 'PART_IV',
    } as const;
    const ptsMap = { MCQ_SINGLE: 25, TRUE_FALSE_GROUP: 100, SHORT_ANSWER: 50, ESSAY: 200 };
    setQuestions((prev) => [
      ...prev,
      {
        id: createId('q'),
        content: '',
        options: qt === 'MCQ_SINGLE' ? ['', '', '', ''] : [],
        correct_index: 0,
        explanation: '',
        topic_tag: subject,
        difficulty: 'medium',
        question_type: qt,
        section: secMap[qt],
        points_centi: ptsMap[qt],
        cognitive_level: 'UNDERSTAND',
        true_false_items:
          qt === 'TRUE_FALSE_GROUP'
            ? [
                { id: 'a', content: '', is_true: true },
                { id: 'b', content: '', is_true: false },
                { id: 'c', content: '', is_true: true },
                { id: 'd', content: '', is_true: false },
              ]
            : [],
        accepted_answers: [],
        numeric_tolerance: 0,
        rubric_criteria:
          qt === 'ESSAY'
            ? [{ id: createId('rub'), description: 'Lập luận đúng', max_score_centi: 100 }]
            : [],
        allow_essay_images: qt === 'ESSAY',
      },
    ]);
  };

  const applyBatchPointsForPart = (sec: ExamSection) => {
    const parsed = Number(batchPoints[sec]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.warning('Nhập số điểm hợp lệ (>= 0).');
      return;
    }
    const centi = Math.round(parsed * 100);
    let updated = 0;
    setQuestions((prev) =>
      prev.map((q) => {
        if ((q.section || 'PART_I') === sec) {
          updated += 1;
          return { ...q, points_centi: centi };
        }
        return q;
      })
    );
    toast.success(`Đã cập nhật ${updated} câu thuộc ${SECTION_SHORT_LABELS[sec]} thành ${parsed} điểm/câu.`);
  };

  const handleSaveToBank = async (bankId: string, edited: Question[]) => {
    await api.post(`/api/banks/${bankId}/import-questions`, { questions: edited });
    toast.success(`Đã lưu ${edited.length} câu hỏi vào Ngân hàng!`);
  };

  const movePriority = (idx: number, delta: -1 | 1) => {
    setLeaderboardConfig((prev) => {
      const nextOrder = [...normalizePriorityOrder(prev.priority_order)];
      const target = idx + delta;
      if (target < 0 || target >= nextOrder.length) return prev;
      [nextOrder[idx], nextOrder[target]] = [nextOrder[target], nextOrder[idx]];
      return { ...prev, priority_order: nextOrder };
    });
  };

  const sectionCounts: Record<ExamSection, number> = {
    PART_I: questions.filter((q) => (q.section || 'PART_I') === 'PART_I').length,
    PART_II: questions.filter((q) => q.section === 'PART_II').length,
    PART_III: questions.filter((q) => q.section === 'PART_III').length,
    PART_IV: questions.filter((q) => q.section === 'PART_IV').length,
  };

  const getGroupCount = (sec: ExamSection) =>
    subExamConfig.group_counts.find((g) => g.group_id === sec)?.count ?? 0;

  const setGroupCount = (sec: ExamSection, count: number) => {
    const clean = Math.max(0, Math.floor(count || 0));
    setSubExamConfig((prev) => {
      const rest = prev.group_counts.filter((g) => g.group_id !== sec);
      return {
        ...prev,
        group_counts: [...rest, { group_id: sec, count: clean }],
      };
    });
  };

  const subExamSectionCounts: Record<ExamSection, number> = (() => {
    if (!subExamConfig.enabled) return sectionCounts;
    if (subExamConfig.mode === 'by_group') {
      return {
        PART_I: getGroupCount('PART_I'),
        PART_II: getGroupCount('PART_II'),
        PART_III: getGroupCount('PART_III'),
        PART_IV: getGroupCount('PART_IV'),
      };
    }
    const totalAvail = questions.length;
    const req = Math.min(totalAvail, Math.max(0, subExamConfig.question_count || 0));
    if (totalAvail <= 0 || req <= 0) {
      return { PART_I: 0, PART_II: 0, PART_III: 0, PART_IV: 0 };
    }
    const out: Record<ExamSection, number> = { PART_I: 0, PART_II: 0, PART_III: 0, PART_IV: 0 };
    let assigned = 0;
    const activeSecs = (['PART_I', 'PART_II', 'PART_III', 'PART_IV'] as ExamSection[]).filter(
      (s) => sectionCounts[s] > 0
    );
    activeSecs.forEach((sec, idx) => {
      if (idx === activeSecs.length - 1) {
        out[sec] = Math.max(0, req - assigned);
      } else {
        const share = Math.min(sectionCounts[sec], Math.round((req * sectionCounts[sec]) / totalAvail));
        out[sec] = share;
        assigned += share;
      }
    });
    return out;
  })();

  const handleMainSectionScoringChange = (next: SectionScoringConfig) => {
    setSectionScoring(next);
    if (Array.isArray(next.tf_tiers_milli) && next.tf_tiers_milli.length === 5) {
      setScoringRule({
        true_false_points_centi: next.tf_tiers_milli.map((m) =>
          Math.round(m / 10)
        ) as [number, number, number, number, number],
      });
    }
  };

  const applySectionScoringToQuestions = (perQuestionPointsMilli: Record<string, number>) => {
    let changed = 0;
    setQuestions((prev) =>
      prev.map((q) => {
        const milli = perQuestionPointsMilli[q.id];
        if (typeof milli === 'number' && Number.isFinite(milli)) {
          changed += 1;
          return { ...q, points_centi: Math.round(milli / 10) };
        }
        return q;
      })
    );
    toast.success(`Đã đồng bộ điểm theo phần cho ${changed} câu hỏi.`);
  };

  const handleRedrawFixed = async () => {
    if (!isEditing || !id) {
      setSubExamConfig((prev) => ({ ...prev, fixed_questions: true, fixed_question_ids: [] }));
      toast.info('Bộ câu hỏi cố định mới sẽ được rút tự động ngay khi bạn bấm Xuất bản.');
      return;
    }
    setRedrawingFixed(true);
    try {
      const res = await api.post<{ fixed_question_ids: string[]; count: number }>(
        `/api/exams/${id}/redraw-fixed-subexam`,
        {}
      );
      setSubExamConfig((prev) => ({
        ...prev,
        fixed_questions: true,
        fixed_question_ids: res.fixed_question_ids || [],
      }));
      toast.success(`Đã rút lại bộ đề con cố định mới (${res.count} câu)!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không rút lại được bộ câu cố định.');
    } finally {
      setRedrawingFixed(false);
    }
  };

  const handleSaveExam = async () => {
    if (!title.trim()) {
      toast.warning('Vui lòng nhập tiêu đề đề thi.');
      return;
    }
    if (questions.length === 0) {
      toast.warning('Đề thi cần ít nhất 1 câu hỏi.');
      return;
    }
    if (customSlug.trim() && codeCheck && !codeCheck.available) {
      toast.warning('Mã đề tùy chỉnh đã tồn tại. Hãy chọn mã khác hoặc một trong các gợi ý.');
      return;
    }
    if (subExamConfig.enabled) {
      if (!Number.isFinite(subExamConfig.total_score) || subExamConfig.total_score < 0) {
        toast.warning('Tổng điểm đề con phải lớn hơn hoặc bằng 0.');
        return;
      }
      if (subExamConfig.mode === 'total') {
        if (subExamConfig.question_count <= 0 || subExamConfig.question_count > questions.length) {
          toast.warning(`Số lượng câu đề con phải từ 1 đến ${questions.length}.`);
          return;
        }
      } else {
        let sum = 0;
        for (const sec of ['PART_I', 'PART_II', 'PART_III', 'PART_IV'] as ExamSection[]) {
          const reqCount = getGroupCount(sec);
          if (reqCount > sectionCounts[sec]) {
            toast.warning(
              `${SECTION_SHORT_LABELS[sec]} chỉ có ${sectionCounts[sec]} câu, không thể rút ${reqCount} câu.`
            );
            return;
          }
          sum += reqCount;
        }
        if (sum <= 0) {
          toast.warning('Vui lòng nhập ít nhất 1 câu hỏi cho một Phần trong chế độ Lấy theo nhóm.');
          return;
        }
      }
    }

    setSaving(true);
    try {
      const normalizedLb: LeaderboardConfig = {
        ...leaderboardConfig,
        priority_order: normalizePriorityOrder(leaderboardConfig.priority_order),
      };
      const payload: Record<string, unknown> = {
        title: title.trim(),
        subject: subject.trim(),
        grade: grade.trim(),
        grade_level: grade.trim(),
        organization: organization.trim(),
        school_year: schoolYear.trim(),
        original_code: originalCode.trim(),
        description: description.trim(),
        duration_minutes: Math.max(0, Number(durationMinutes) || 0),
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        shuffle_true_false_items: shuffleTfItems,
        show_result_immediately: reviewPolicy === 'IMMEDIATE_FULL',
        require_login: requireLogin,
        ask_class_name: askClassName,
        max_attempts: maxAttempts,
        visibility,
        exam_mode: examMode,
        review_policy: reviewPolicy,
        leaderboard_mode: criterionToLegacyMode(normalizedLb.priority_order[0]),
        leaderboard_public: normalizedLb.enabled,
        leaderboard_config: normalizedLb,
        sub_exam_config: subExamConfig,
        available_from: availableFrom ? new Date(availableFrom).toISOString() : '',
        available_to: availableTo ? new Date(availableTo).toISOString() : '',
        anti_cheat_config: antiCheat,
        scoring_rule: scoringRule,
        section_scoring: sectionScoring,
        passages,
        questions: sanitizeQuestionsForPublish(questions),
        is_published: true,
      };

      if (customSlug.trim()) {
        payload.custom_slug = customSlug.trim();
        payload.share_code = customSlug.trim();
      }
      if (accessPassword.trim()) {
        payload.access_password = accessPassword.trim();
      }
      if (bountyPool.enabled || lockedBountyFunded > 0) {
        const splitSum =
          bountyPool.jackpot_splits_pct[0] +
          bountyPool.jackpot_splits_pct[1] +
          bountyPool.jackpot_splits_pct[2];
        if (splitSum !== 100) {
          toast.warning('Tổng tỷ lệ chia thưởng chung cuộc Top 1/2/3 phải đúng bằng 100%.');
          setSaving(false);
          return;
        }
        payload.bounty_pool = bountyPool;
      }

      if (isEditing && id) {
        await api.patch(`/api/exams/${id}`, payload);
        toast.success('Đã cập nhật đề thi thành công!');
        navigate(user?.role === 'STUDENT' ? '/dashboard' : '/teacher');
      } else {
        const created = await api.post<Exam & { code?: string }>('/api/exams', payload);
        awardMetaLearnCoin({
          reason: 'create_content',
          idempotencyKey: `create_exam_${created?.id || Date.now()}`,
          label: 'Tạo đề thi mới (+35 MLC)',
        });
        const resolvedCode = created?.share_code || created?.code || customSlug.trim() || '';
        toast.success('Đã xuất bản đề thi mới thành công!');
        if (resolvedCode) {
          setPublishedModal({
            title: title.trim(),
            shareCode: resolvedCode,
            questionCount: questions.length,
          });
        } else {
          navigate(user?.role === 'STUDENT' ? '/dashboard' : '/teacher');
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu đề thi.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải nội dung đề thi..." />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              to={user?.role === 'STUDENT' ? '/dashboard' : '/teacher'}
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại
            </Link>
            <h1 className="text-2xl font-semibold text-ink">
              {isEditing ? 'Chỉnh sửa đề thi' : 'Tạo đề thi mới'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => setVariantModalOpen(true)}
                className="btn-secondary text-xs"
              >
                <Shuffle className="h-3.5 w-3.5" /> Trộn mã & In đề
              </button>
            )}
            {isEditing && id && (
              <>
                <button
                  type="button"
                  onClick={() => handleExportPrint('docx')}
                  disabled={exportingPrint !== null}
                  className="btn-secondary text-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {exportingPrint === 'docx'
                    ? 'Đang xuất Word...'
                    : '🖨️ Xuất đề in giấy chuẩn Bộ GD&ĐT (.docx)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPrint('html')}
                  disabled={exportingPrint !== null}
                  className="btn-ghost text-xs"
                  title="Mở bản in giấy HTML trực tiếp trên trình duyệt"
                >
                  <Printer className="h-3.5 w-3.5" /> Xem bản in (HTML)
                </button>
              </>
            )}
            <button type="button" onClick={handleSaveExam} disabled={saving} className="btn-accent">
              <Save className="h-4 w-4" />
              {saving
                ? 'Đang lưu...'
                : isEditing
                ? 'Lưu thay đổi'
                : `Xuất bản (${questions.length} câu)`}
            </button>
          </div>
        </div>

        {/* 3 Official Template Downloads Strip */}
        <div className="card border-accent-200/80 bg-accent-50/40 p-4 dark:border-accent-900/60 dark:bg-accent-950/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Tải bộ tệp mẫu nhập đề chính thức
              </h2>
              <p className="text-xs text-ink-muted">
                Điền sẵn cấu trúc Phần I / II / III, điểm câu hỏi và siêu dữ liệu để tải lên 1 chạm.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('docx')}
                disabled={downloadingTemplate !== null}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                {downloadingTemplate === 'docx' ? 'Đang tải...' : 'Word (.docx) có ảnh mẫu'}
                <Download className="h-3 w-3 opacity-60" />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('xlsx')}
                disabled={downloadingTemplate !== null}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {downloadingTemplate === 'xlsx' ? 'Đang tải...' : 'Excel (.xlsx) 2 sheet'}
                <Download className="h-3 w-3 opacity-60" />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                disabled={downloadingTemplate !== null}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <FileCode2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                {downloadingTemplate === 'json' ? 'Đang tải...' : 'Tệp dữ liệu (.json)'}
                <Download className="h-3 w-3 opacity-60" />
              </button>
            </div>
          </div>
        </div>

        {/* Metadata & Settings */}
        <div className="card space-y-5 p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="label">Tiêu đề đề thi</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Đề thi thử THPT — Toán học"
              />
            </div>
            <div>
              <label className="label">Môn học</label>
              <input
                className="input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Toán học"
              />
            </div>
            <div>
              <label className="label">Thời lượng (phút · 0 = Không giới hạn)</label>
              <input
                type="number"
                min={0}
                max={600}
                className="input tabular-nums"
                value={durationMinutes}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDurationMinutes(Number.isFinite(val) ? Math.max(0, Math.min(600, val)) : 0);
                }}
              />
              {durationMinutes === 0 && (
                <p className="mt-1 text-[11px] font-medium text-accent-600 dark:text-accent-400">
                  Không giới hạn thời gian làm bài
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <label className="label text-xs">Đơn vị / Trường / Sở GD (tùy chọn)</label>
              <input
                className="input text-xs"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="VD: Sở GD&ĐT Đồng Nai — Trường THPT Nam Cát Tiên"
              />
            </div>
            <div>
              <label className="label text-xs">Năm học / Kỳ thi</label>
              <input
                className="input text-xs"
                value={schoolYear}
                onChange={(e) => setSchoolYear(e.target.value)}
                placeholder="VD: 2025-2026"
              />
            </div>
            <div>
              <label className="label text-xs">Mã đề gốc</label>
              <input
                className="input font-mono text-xs"
                value={originalCode}
                onChange={(e) => setOriginalCode(e.target.value)}
                placeholder="VD: 101"
              />
            </div>
          </div>

          {/* Unlimited Custom Code / URI with live 300ms availability check */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="label mb-0 flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                Mã phòng thi / Đường dẫn tùy chỉnh (không giới hạn độ dài)
              </label>
              <button
                type="button"
                onClick={() => setCustomSlug(generateAutoExamCode(10))}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <Wand2 className="h-3.5 w-3.5" /> Sinh mã tự động
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[260px] flex-1 items-center overflow-hidden rounded-lg border border-line bg-surface focus-within:border-accent-500 focus-within:ring-2 focus-within:ring-accent-500/20">
                <span className="border-r border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink-muted">
                  /exam/
                </span>
                <input
                  className="w-full bg-transparent px-3 py-2 font-mono text-sm text-ink outline-none"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder="vd: de-thi-giua-ki-1-toan-12-nam-2026 (để trống = sinh mã tự động)"
                />
              </div>

              {checkingCode && (
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra...
                </span>
              )}
              {!checkingCode && customSlug.trim() && codeCheck && (
                <span className={codeCheck.available ? 'badge-success' : 'badge-danger'}>
                  {codeCheck.available ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Có thể dùng ({codeCheck.normalized})
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> Mã đã được sử dụng
                    </>
                  )}
                </span>
              )}
            </div>

            {!checkingCode && codeCheck && !codeCheck.available && codeCheck.suggestions?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-ink-muted">Gợi ý mã khả dụng:</span>
                {codeCheck.suggestions.slice(0, 3).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setCustomSlug(sug)}
                    className="rounded-md border border-accent-300 bg-accent-50 px-2 py-0.5 font-mono text-xs font-semibold text-accent-700 hover:bg-accent-100 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-3 text-xs">
            <div>
              <label className="label">Chế độ phòng</label>
              <select
                className="input text-xs"
                value={examMode}
                onChange={(e) => setExamMode(e.target.value as ExamMode)}
              >
                <option value="EXAM">Phòng thi (nghiêm ngặt)</option>
                <option value="PRACTICE">Luyện tập (gợi ý từng bước)</option>
              </select>
            </div>
            <div>
              <label className="label">Phạm vi hiển thị</label>
              <select
                className="input text-xs"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as Visibility)}
              >
                {(Object.keys(VISIBILITY_LABELS) as Visibility[]).map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_LABELS[v]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Chính sách xem lại</label>
              <select
                className="input text-xs"
                value={reviewPolicy}
                onChange={(e) => setReviewPolicy(e.target.value as ReviewPolicy)}
              >
                {(Object.keys(REVIEW_POLICY_LABELS) as ReviewPolicy[]).map((r) => (
                  <option key={r} value={r}>
                    {REVIEW_POLICY_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3-Metric Priority Leaderboard Config */}
          <div className="rounded-xl border border-line bg-surface-muted/40 p-4 text-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                <div>
                  <p className="font-semibold text-ink">
                    Cấu hình Bảng xếp hạng (Gộp 3 chỉ số · Thứ tự ưu tiên 1 → 2 → 3)
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Hiển thị đủ 3 cột điểm (Cao nhất, Đầu tiên, Gần nhất) và sắp xếp theo thứ tự ưu tiên.
                  </p>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1">
                <input
                  type="checkbox"
                  checked={leaderboardConfig.enabled}
                  onChange={(e) =>
                    setLeaderboardConfig((p) => ({ ...p, enabled: e.target.checked }))
                  }
                />
                <span>Công khai bảng xếp hạng</span>
              </label>
            </div>

            <div className="grid items-start gap-3 md:grid-cols-[1.6fr_1fr]">
              <div className="space-y-1.5">
                {normalizePriorityOrder(leaderboardConfig.priority_order).map(
                  (crit: LeaderboardCriterion, idx: number) => (
                    <div
                      key={crit}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                        idx === 0
                          ? 'border-accent-400 bg-accent-50/80 dark:border-accent-700 dark:bg-accent-950/40'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                            idx === 0
                              ? 'bg-accent-600 text-white'
                              : 'bg-surface-muted text-ink-secondary'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-semibold text-ink">
                          Ưu tiên #{idx + 1}: {LEADERBOARD_CRITERION_LABELS[crit]}
                        </span>
                        {idx === 0 && <span className="badge-accent py-0 text-[10px]">Cột nổi bật</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => movePriority(idx, -1)}
                          disabled={idx === 0}
                          className="rounded border border-line p-1 hover:bg-surface-muted disabled:opacity-30"
                          title="Tăng mức ưu tiên"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePriority(idx, 1)}
                          disabled={idx === 2}
                          className="rounded border border-line p-1 hover:bg-surface-muted disabled:opacity-30"
                          title="Giảm mức ưu tiên"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
              <div className="space-y-1.5">
                <label className="label text-[11px]">Tiêu chí phân hạng khi bằng điểm</label>
                <select
                  className="input text-xs"
                  value={leaderboardConfig.tie_breaker}
                  onChange={(e) =>
                    setLeaderboardConfig((p) => ({
                      ...p,
                      tie_breaker: e.target.value as LeaderboardTieBreaker,
                    }))
                  }
                >
                  {(Object.keys(LEADERBOARD_TIE_BREAKER_LABELS) as LeaderboardTieBreaker[]).map(
                    (tb) => (
                      <option key={tb} value={tb}>
                        {LEADERBOARD_TIE_BREAKER_LABELS[tb]}
                      </option>
                    )
                  )}
                </select>
                <p className="text-[11px] text-ink-muted">
                  Đồng hạng 1-2-2-4 khi bằng cả 3 điểm, thời gian làm và thời điểm nộp bài.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4 text-xs">
            <div>
              <label className="label flex items-center gap-1">
                <Lock className="h-3 w-3" /> Mật khẩu vào thi (tùy chọn)
              </label>
              <input
                type="password"
                className="input text-xs"
                value={accessPassword}
                onChange={(e) => setAccessPassword(e.target.value)}
                placeholder={isEditing ? 'Để trống = giữ nguyên' : 'Không đặt mật khẩu'}
              />
            </div>
            <div>
              <label className="label">Số lượt làm (0 = Không giới hạn)</label>
              <input
                type="number"
                min={0}
                max={100}
                className="input font-mono text-xs"
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
            <div>
              <label className="label">Mở đề từ</label>
              <input
                type="datetime-local"
                className="input text-xs"
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Đóng đề lúc</label>
              <input
                type="datetime-local"
                className="input text-xs"
                value={availableTo}
                onChange={(e) => setAvailableTo(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {[
              { label: 'Trộn câu trong từng Phần', checked: shuffleQuestions, set: setShuffleQuestions },
              { label: 'Trộn phương án (giữ ghim)', checked: shuffleOptions, set: setShuffleOptions },
              { label: 'Trộn 4 ý a/b/c/d Đ-S', checked: shuffleTfItems, set: setShuffleTfItems },
              { label: 'Bắt buộc đăng nhập', checked: requireLogin, set: setRequireLogin },
              { label: 'Bắt buộc nhập lớp', checked: askClassName, set: setAskClassName },
            ].map((item) => (
              <label
                key={item.label}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-ink-secondary"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          {/* Sub-Exam & Group Shuffling */}
          <div className="space-y-4 rounded-xl border border-line bg-surface-muted/40 p-4 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <Layers className="mt-0.5 h-4 w-4 text-accent-600 dark:text-accent-400" />
                <div>
                  <p className="font-semibold text-ink">Cấu hình Đề con & Trộn nhóm câu hỏi</p>
                  <p className="text-[11px] text-ink-muted">
                    Tạo đề con ngẫu nhiên từ đề gốc (VD: đề gốc 100 câu → mỗi học sinh làm 40 câu) và tự quy đổi điểm chính xác.
                  </p>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={subExamConfig.enabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setSubExamConfig((prev) => ({
                      ...prev,
                      enabled,
                      question_count:
                        enabled && prev.question_count <= 0 ? questions.length : prev.question_count,
                    }));
                  }}
                />
                <span>Bật chế độ đề con</span>
              </label>
            </div>

            {subExamConfig.enabled && (
              <div className="space-y-4 border-t border-line pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubExamConfig((p) => ({ ...p, mode: 'total' }))}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      subExamConfig.mode === 'total'
                        ? 'border-accent-500 bg-accent-600 text-white'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    Nhập số lượng câu
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubExamConfig((p) => ({ ...p, mode: 'by_group' }))}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      subExamConfig.mode === 'by_group'
                        ? 'border-accent-500 bg-accent-600 text-white'
                        : 'border-line bg-surface text-ink-secondary'
                    }`}
                  >
                    Lấy theo nhóm / Phần
                  </button>
                </div>

                {subExamConfig.mode === 'total' ? (
                  <div className="space-y-1">
                    <label className="label">Số lượng câu mỗi đề con</label>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, questions.length)}
                      className="input max-w-xs font-mono text-xs"
                      value={subExamConfig.question_count}
                      onChange={(e) =>
                        setSubExamConfig((p) => ({
                          ...p,
                          question_count: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                    />
                    <p className="text-[11px] text-ink-muted">
                      Từ 1 đến tổng số câu hiện có ({questions.length} câu).
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {(['PART_I', 'PART_II', 'PART_III', 'PART_IV'] as ExamSection[]).map((sec) => {
                      const avail = sectionCounts[sec];
                      const val = getGroupCount(sec);
                      const over = val > avail;
                      return (
                        <div key={sec} className="rounded-lg border border-line bg-surface p-2.5">
                          <label className="mb-1 flex items-center justify-between text-[11px] font-medium">
                            <span>{SECTION_SHORT_LABELS[sec]}</span>
                            <span className="font-mono text-ink-muted">/{avail}</span>
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={avail}
                            className={`input py-1 font-mono text-xs ${over ? 'border-rose-500' : ''}`}
                            value={val}
                            onChange={(e) => setGroupCount(sec, Number(e.target.value) || 0)}
                          />
                          {over && (
                            <p className="mt-1 text-[10px] text-rose-600">Vượt quá {avail} câu</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <SectionScoringPanel
                  compact
                  title="Cấu hình tính điểm cho Đề con (theo Phần)"
                  subtitle="Thiết lập tổng điểm từng phần hoặc điểm mỗi câu cho đề con rút ngẫu nhiên."
                  value={subExamConfig.section_scoring || sectionScoring}
                  sectionCounts={subExamSectionCounts}
                  onChange={(next, val) => {
                    setSubExamConfig((prev) => ({
                      ...prev,
                      section_scoring: next,
                      total_score:
                        typeof val?.total_max_points === 'number'
                          ? val.total_max_points
                          : prev.total_score,
                    }));
                  }}
                />

                <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={subExamConfig.fixed_questions}
                        onChange={(e) =>
                          setSubExamConfig((p) => ({ ...p, fixed_questions: e.target.checked }))
                        }
                      />
                      <span>Cố định tập câu hỏi đề con</span>
                    </label>
                    {subExamConfig.fixed_questions && (
                      <button
                        type="button"
                        onClick={handleRedrawFixed}
                        disabled={redrawingFixed}
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <RefreshCw className={`h-3 w-3 ${redrawingFixed ? 'animate-spin' : ''}`} />
                        Rút lại bộ câu cố định
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {subExamConfig.fixed_questions
                      ? subExamConfig.fixed_question_ids.length > 0
                        ? `Đang cố định ${subExamConfig.fixed_question_ids.length} câu — mọi thí sinh làm chung tập này.`
                        : 'Tập câu cố định sẽ được rút tự động khi lưu đề.'
                      : 'Mỗi thí sinh nhận một tập câu hỏi ngẫu nhiên khác nhau.'}
                  </p>
                </div>
              </div>
            )}

            <div className="grid gap-3 border-t border-line pt-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-semibold text-ink-secondary">Đảo vị trí nhóm</p>
                <div className="flex flex-wrap gap-3">
                  {(['none', 'all', 'by_set'] as ShuffleGroupsMode[]).map((mode) => (
                    <label key={mode} className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        name="shuffle_groups"
                        checked={subExamConfig.shuffle_groups === mode}
                        onChange={() => setSubExamConfig((p) => ({ ...p, shuffle_groups: mode }))}
                      />
                      <span>{SHUFFLE_GROUPS_LABELS[mode]}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col justify-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={subExamConfig.hide_group_titles}
                    onChange={(e) =>
                      setSubExamConfig((p) => ({ ...p, hide_group_titles: e.target.checked }))
                    }
                  />
                  <span>Ẩn tiêu đề nhóm khi học sinh làm bài</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={subExamConfig.restart_numbering_per_part}
                    onChange={(e) =>
                      setSubExamConfig((p) => ({
                        ...p,
                        restart_numbering_per_part: e.target.checked,
                      }))
                    }
                  />
                  <span>Đánh số lại từ Câu 1 ở mỗi phần</span>
                </label>
              </div>
            </div>
          </div>

          {/* Main Exam Section-Based Scoring Engine (2 Modes + Visible Part II Tiers) */}
          <SectionScoringPanel
            value={sectionScoring}
            sectionCounts={sectionCounts}
            questions={questions}
            onChange={handleMainSectionScoringChange}
            onApplyToQuestions={applySectionScoringToQuestions}
          />

          {/* Anti-Cheat Configuration */}
          <div className="rounded-xl border border-line bg-surface-muted/35 p-4 text-xs">
            <div className="mb-2.5 flex items-center gap-2 font-semibold text-ink">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <span>Cấu hình Giám sát phòng thi</span>
            </div>
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.enabled}
                    onChange={(e) => setAntiCheat({ ...antiCheat, enabled: e.target.checked })}
                  />
                  Bật giám sát
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.track_tab_switch}
                    onChange={(e) =>
                      setAntiCheat({ ...antiCheat, track_tab_switch: e.target.checked })
                    }
                  />
                  Chuyển tab
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.track_blur}
                    onChange={(e) => setAntiCheat({ ...antiCheat, track_blur: e.target.checked })}
                  />
                  Rời cửa sổ
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.require_fullscreen}
                    onChange={(e) =>
                      setAntiCheat({ ...antiCheat, require_fullscreen: e.target.checked })
                    }
                  />
                  Toàn màn hình
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.block_copy_context}
                    onChange={(e) =>
                      setAntiCheat({ ...antiCheat, block_copy_context: e.target.checked })
                    }
                  />
                  Chặn sao chép
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5">
                  Giới hạn cảnh báo:
                  <input
                    type="number"
                    min={0}
                    max={50}
                    className="input w-16 py-1 font-mono text-xs"
                    value={antiCheat.max_violations ?? 0}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setAntiCheat({ ...antiCheat, max_violations: v > 0 ? v : null });
                    }}
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={antiCheat.auto_submit_on_max}
                    onChange={(e) =>
                      setAntiCheat({ ...antiCheat, auto_submit_on_max: e.target.checked })
                    }
                  />
                  Tự nộp bài khi vượt ngưỡng
                </label>
              </div>
            </div>
          </div>

          {/* Creator Bounty Pool Escrow & Settlement Configuration */}
          <ExamBountyPoolPanel
            examId={isEditing ? id : undefined}
            value={bountyPool}
            lockedFunded={lockedBountyFunded}
            onChange={setBountyPool}
          />
        </div>

        {/* 3-Way Creator Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          {[
            { id: 'upload' as CreatorTab, label: 'Nhập tệp thông minh (Word/Excel/PDF/Ảnh/ZIP)', icon: FileUp },
            { id: 'ai' as CreatorTab, label: 'Sinh đề bằng AI', icon: Sparkles },
            { id: 'manual' as CreatorTab, label: `Biên tập câu hỏi (${questions.length})`, icon: Edit3 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  activeTab === t.id
                    ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === 'upload' && (
          <div className="card space-y-4 p-5">
            {/* Drag & Drop Zone */}
            <div
              ref={dropZoneRef}
              tabIndex={-1}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDropFile}
              onClick={() => fileRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all outline-none ${
                isDragging || uploadHighlight
                  ? 'border-accent-500 bg-accent-50/70 ring-4 ring-accent-500/20 dark:bg-accent-950/35'
                  : 'border-line-strong bg-surface-muted/40 hover:border-accent-400'
              }`}
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={ACCEPTED_IMPORT_EXTENSIONS}
                onChange={handleUploadFile}
                className="hidden"
              />
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
                {parsing ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
              </div>
              <p className="text-sm font-semibold text-ink">
                {parsing
                  ? ingestProgress?.message || 'Đang đọc và dựng cấu trúc đề thi...'
                  : 'Kéo thả 1 hoặc nhiều tệp vào đây (hoặc nhấn để chọn)'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Hỗ trợ Word (.docx), PDF (văn bản & ảnh scan), Excel/CSV, Văn bản/Markdown, Ảnh chụp đề (.png/.jpg/.webp) và gói .zip kèm ảnh.
              </p>
              {parsing && ingestProgress && (
                <div
                  className="mt-4 w-full max-w-md space-y-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full bg-accent-600 transition-all duration-200"
                      style={{ width: `${Math.max(6, ingestProgress.percent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>{ingestProgress.percent}%</span>
                    <button
                      type="button"
                      onClick={() => ingestAbortRef.current?.abort()}
                      className="font-semibold text-rose-600 hover:underline"
                    >
                      Hủy phân tích
                    </button>
                  </div>
                </div>
              )}
            </div>

            <textarea
              className="input min-h-[150px] font-mono text-xs leading-relaxed"
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={`Hoặc dán trực tiếp nội dung đề thi vào đây:\nPHẦN I. TRẮC NGHIỆM NHIỀU LỰA CHỌN\nCâu 1: ...\n*A. ...\nB. ...\nPHẦN II. ĐÚNG/SAI\nCâu 1: ...\n*a) ...\nb) ...\nPHẦN III. TRẢ LỜI NGẮN\nCâu 1: ...\n@DAP_AN: 12,5`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={autoEnrichOnImport}
                  onChange={(e) => setAutoEnrichOnImport(e.target.checked)}
                />
                Tự động dùng AI bổ sung mô tả, gợi ý và lời giải còn thiếu ngay khi đọc tệp
              </label>
              <button
                type="button"
                onClick={handleParsePasted}
                disabled={parsing}
                className="btn-accent text-xs"
              >
                <FileUp className="h-3.5 w-3.5" />
                Phân tích & Mở màn hình duyệt
              </button>
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="card space-y-4 p-5">
            <textarea
              className="input min-h-[110px]"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              placeholder="Mô tả chủ đề, bài học hoặc yêu cầu kiến thức..."
            />
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="label">Số câu</label>
                <input
                  type="number"
                  min={3}
                  max={30}
                  className="input w-24"
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value) || 10)}
                />
              </div>
              <div>
                <label className="label">Độ khó</label>
                <select
                  className="input w-40"
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(e.target.value as Difficulty)}
                >
                  <option value="easy">Nhận biết / Dễ</option>
                  <option value="medium">Thông hiểu</option>
                  <option value="hard">Vận dụng</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleGenerateAi}
                disabled={generatingAi}
                className="btn-accent"
              >
                <Sparkles className="h-4 w-4" />
                {generatingAi ? 'Đang sinh câu hỏi...' : 'Tạo bộ câu hỏi AI'}
              </button>
            </div>
          </div>
        )}

        {/* Batch Points Per Part + Questions List */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Danh sách câu hỏi ({questions.length})
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => addQuestionByType('MCQ_SINGLE')}
                className="btn-secondary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Phần I (MCQ)
              </button>
              <button
                type="button"
                onClick={() => addQuestionByType('TRUE_FALSE_GROUP')}
                className="btn-secondary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Phần II (Đ/S)
              </button>
              <button
                type="button"
                onClick={() => addQuestionByType('SHORT_ANSWER')}
                className="btn-secondary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Phần III (Trả lời ngắn)
              </button>
              <button
                type="button"
                onClick={() => addQuestionByType('ESSAY')}
                className="btn-secondary text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Phần IV (Tự luận)
              </button>
            </div>
          </div>

          {questions.length > 0 && (
            <div className="card-muted flex flex-wrap items-center gap-3 p-3.5 text-xs">
              <span className="font-semibold text-ink">Đặt điểm nhanh theo Phần:</span>
              {(['PART_I', 'PART_II', 'PART_III'] as ExamSection[]).map((sec) => {
                if (sectionCounts[sec] === 0) return null;
                return (
                  <div
                    key={sec}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1"
                  >
                    <span className="font-medium text-ink-secondary">
                      {SECTION_SHORT_LABELS[sec]} ({sectionCounts[sec]}c):
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      className="w-14 rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink"
                      value={batchPoints[sec]}
                      onChange={(e) =>
                        setBatchPoints((p) => ({ ...p, [sec]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => applyBatchPointsForPart(sec)}
                      className="font-semibold text-accent-600 hover:underline dark:text-accent-400"
                    >
                      Áp dụng
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {questions.length === 0 ? (
            <div className="card-muted p-8 text-center text-sm text-ink-muted">
              Chưa có câu hỏi nào. Hãy nhập tệp Word/Excel/PDF, sinh đề AI hoặc thêm câu hỏi theo từng Phần ở trên.
            </div>
          ) : shouldVirtualizeQuestions ? (
            <div className="space-y-3">
              {/* Quick-jump question navigator pills for large exams (>20 questions) */}
              <div className="card-muted flex items-center gap-1.5 overflow-x-auto px-3 py-2">
                <span className="shrink-0 text-[11px] font-semibold text-ink-muted">
                  Nhảy nhanh:
                </span>
                {questions.map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() =>
                      questionVirtualizer.scrollToIndex(idx, {
                        align: 'start',
                        behavior: 'smooth',
                      })
                    }
                    className="inline-flex h-7 min-w-[32px] shrink-0 items-center justify-center rounded-md border border-line bg-surface px-2 font-mono text-[11px] font-semibold text-ink-secondary transition-colors hover:border-accent-500 hover:text-accent-600"
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
              <div
                ref={questionsListScrollRef}
                className="max-h-[75vh] overflow-y-auto pr-1"
              >
                <div
                  style={{
                    height: `${questionVirtualizer.getTotalSize()}px`,
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  {questionVirtualizer.getVirtualItems().map((vRow) => {
                    const q = questions[vRow.index];
                    if (!q) return null;
                    return (
                      <div
                        key={q.id}
                        data-index={vRow.index}
                        ref={questionVirtualizer.measureElement}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${vRow.start}px)`,
                          paddingBottom: '16px',
                        }}
                      >
                        <ExamQuestionEditor
                          question={q}
                          index={vRow.index}
                          onChange={(updated) =>
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === vRow.index ? updated : item))
                            )
                          }
                          onDelete={() =>
                            setQuestions((prev) => prev.filter((_, i) => i !== vRow.index))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => (
                <ExamQuestionEditor
                  key={q.id}
                  question={q}
                  index={idx}
                  onChange={(updated) =>
                    setQuestions((prev) => prev.map((item, i) => (i === idx ? updated : item)))
                  }
                  onDelete={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {autoBuiltDraft && (
        <ExamSplitViewInspector
          draft={autoBuiltDraft}
          banks={banks}
          onClose={() => setAutoBuiltDraft(null)}
          onApplyToEditor={applySplitViewPayload}
          onPublishNow={handleSplitViewPublishNow}
          onSaveToBank={handleSaveToBank}
        />
      )}

      {publishedModal && (
        <ExamPublishSuccessModal
          open={Boolean(publishedModal)}
          examTitle={publishedModal.title}
          shareCode={publishedModal.shareCode}
          questionCount={publishedModal.questionCount}
          dashboardPath={user?.role === 'STUDENT' ? '/dashboard' : '/teacher'}
          onClose={() => {
            setPublishedModal(null);
            navigate(user?.role === 'STUDENT' ? '/dashboard' : '/teacher');
          }}
        />
      )}

      {importPreview && (
        <ImportPreviewModal
          preview={importPreview}
          banks={banks}
          onClose={() => setImportPreview(null)}
          onSaveToExam={(edited, meta) => {
            applyImportMetadata(meta);
            setQuestions((prev) => [...prev, ...edited]);
            setActiveTab('manual');
            toast.success(`Đã đưa ${edited.length} câu hỏi vào đề thi!`);
          }}
          onSaveToBank={handleSaveToBank}
        />
      )}

      <ExamVariantExportModal
        open={variantModalOpen}
        onClose={() => setVariantModalOpen(false)}
        examId={isEditing ? id : undefined}
        examTitle={title || 'Đề thi mới'}
        organization={organization}
        schoolYear={schoolYear}
        subject={subject}
        durationMinutes={durationMinutes}
        passages={passages}
        localExam={
          questions.length > 0
            ? {
                id: id || 'draft-exam',
                title: title || 'Đề thi mới',
                questions,
                passages,
              }
            : null
        }
      />
    </Layout>
  );
}
