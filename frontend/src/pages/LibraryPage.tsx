import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Atom,
  Award,
  BookOpen,
  BookOpenCheck,
  Box,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  FlaskConical,
  HardDriveDownload,
  Layers,
  LineChart,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  TerminalSquare,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { VirtualLabSandbox } from '@/components/VirtualLabSandbox';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { InteractiveMindmap } from '@/components/InteractiveMindmap';
import { SkeletonCardGrid } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { LabWorkspaceShell } from '@/components/labs/LabWorkspaceShell';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { api, ApiError, getLibraryV2, getMyLabProgress } from '@/lib/api';
import {
  deleteCachedLibraryItem,
  getCachedLibraryItem,
  getCachedLibraryItemIds,
  saveCachedLibraryItem,
} from '@/lib/indexedDb';
import { normalizeVnKeywords } from '@/lib/wasm';
import {
  getLoadedManifestEntries,
  getSubjectCountsFromManifest,
  inferSubjectFromLabId,
  loadLabById,
  loadLabsManifest,
  loadSubjectManifest,
  loadSubjectsManifest,
  SUBJECT_DEFAULT_COUNTS,
} from '@/labs-catalog/manifest';
import {
  getAllCompletedLabIds,
  getSavedLabIds,
  localFuzzyFilterLabs,
  saveLabOffline,
} from '@/labs-catalog/offlineStore';
import {
  buildUnifiedLabGroups,
  findUnifiedGroupByLabId,
  type UnifiedLabGroup,
} from '@/labs-catalog/unifiedLabs';
import {
  getLabSubjectMeta,
  LAB_DIFFICULTY_LABELS,
  LAB_ENGINE_LABELS,
  LAB_SUBJECTS,
  type LabCatalogItem,
  type LabDifficulty,
  type LabEngineType,
  type LabManifestEntry,
  type LabSubjectId,
} from '@/labs-catalog/types';
import { queryLabsWasmSearchIndex } from '@/labs-catalog/wasmBridge';
import type {
  EducationLevel,
  LibraryAssetType,
  LibraryItem,
  LibraryManifestItem,
} from '@/types';
import { EDUCATION_LEVEL_LABELS, GRADE_OPTIONS_BY_LEVEL } from '@/types';

const LazyThreeDLab = React.lazy(() => import('@/components/labs/ThreeDLabViewer'));
const LazyAlgoLab = React.lazy(() => import('@/components/labs/AlgorithmStudioLab'));
const LazyMathLab = React.lazy(() => import('@/components/labs/MathInteractiveLab'));
const LazyPhysicsLab = React.lazy(() => import('@/components/labs/PhysicsInteractiveLab'));
const LazyChemLab = React.lazy(() => import('@/components/labs/ChemistryPeriodicLab'));
const LazyHistoryLab = React.lazy(() => import('@/components/labs/HistoryTimelineLab'));

type StudioKey = '3d' | 'math' | 'physics' | 'chem' | 'algo' | 'history' | null;
type LibraryViewMode = 'interactive_labs' | 'community' | 'sandbox_studios';

const SUBJECT_OPTIONS = [
  'Tất cả',
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Lịch sử',
  'Địa lí',
  'Ngữ văn',
  'Tiếng Anh',
];

const SUBJECT_QUERY_ALIAS: Record<string, LabSubjectId> = {
  toan: 'toan',
  'toan hoc': 'toan',
  'toán': 'toan',
  'toán học': 'toan',
  vat_li: 'vat_li',
  'vat li': 'vat_li',
  'vat ly': 'vat_li',
  'vật lí': 'vat_li',
  'vật lý': 'vat_li',
  hoa_hoc: 'hoa_hoc',
  'hoa hoc': 'hoa_hoc',
  'hóa học': 'hoa_hoc',
  'hóa': 'hoa_hoc',
  sinh_hoc: 'sinh_hoc',
  'sinh hoc': 'sinh_hoc',
  'sinh học': 'sinh_hoc',
  tin_hoc: 'tin_hoc',
  'tin hoc': 'tin_hoc',
  'tin học': 'tin_hoc',
  lich_su: 'lich_su',
  'lich su': 'lich_su',
  'lịch sử': 'lich_su',
  dia_li: 'dia_li',
  'dia li': 'dia_li',
  'dia ly': 'dia_li',
  'địa lí': 'dia_li',
  'địa lý': 'dia_li',
  ngu_van: 'ngu_van',
  'ngu van': 'ngu_van',
  'ngữ văn': 'ngu_van',
  tieng_anh: 'tieng_anh',
  'tieng anh': 'tieng_anh',
  'tiếng anh': 'tieng_anh',
};

const CONTENT_TYPE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: '', label: 'Tất cả học liệu' },
  { id: 'learning_path', label: 'Lộ trình học' },
  { id: 'summary_doc', label: 'Tài liệu tóm tắt' },
  { id: 'model_2d_3d', label: 'Mô hình 2D/3D' },
  { id: 'interactive_lesson', label: 'Bài giảng tương tác' },
  { id: 'public_exam_bank', label: 'Đề thi & Ngân hàng công khai' },
];

const STUDIOS: Array<{
  key: Exclude<StudioKey, null>;
  badge: string;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}> = [
  {
    key: '3d',
    badge: '3D',
    title: 'Không gian 3D Tương tác',
    desc: 'Hình học cắt thiết diện, Phân tử CPK, ADN, Tế bào & Hệ Mặt Trời',
    icon: Box,
    tone: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    key: 'math',
    badge: '2D',
    title: 'Toán học Trực quan',
    desc: 'Đồ thị hàm số có thanh trượt tham số & Đường tròn lượng giác',
    icon: LineChart,
    tone: 'text-violet-600 dark:text-violet-400',
  },
  {
    key: 'physics',
    badge: '2D',
    title: 'Thí nghiệm Vật lí',
    desc: 'Mạch điện Ôm, Dao động lò xo, Thấu kính, Ném xiên & Sóng cơ',
    icon: Atom,
    tone: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'chem',
    badge: '2D',
    title: 'Hóa học & Sơ đồ tư duy',
    desc: 'Bảng tuần hoàn nguyên tố, Sơ đồ cây & Bảng nháp',
    icon: FlaskConical,
    tone: 'text-amber-600 dark:text-amber-400',
  },
  {
    key: 'algo',
    badge: '2D',
    title: 'Tin học & Thuật toán',
    desc: 'Quy hoạch động (DP), Đồ thị Dijkstra/BFS/DFS, Sắp xếp từng bước',
    icon: TerminalSquare,
    tone: 'text-sky-600 dark:text-sky-400',
  },
  {
    key: 'history',
    badge: '2D',
    title: 'Dòng thời gian Lịch sử',
    desc: 'Trục mốc lịch sử tương tác & Bản đồ kiến thức tùy biến',
    icon: Clock,
    tone: 'text-rose-600 dark:text-rose-400',
  },
];

function StudioSkeleton() {
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-6">
      <div className="h-5 w-48 animate-pulse rounded bg-surface-muted" />
      <div className="h-[340px] w-full animate-pulse rounded-xl bg-surface-muted" />
    </div>
  );
}

const INITIAL_PROGRESSIVE_SUBJECTS: readonly LabSubjectId[] = ['toan', 'vat_li'];

export function LibraryPage() {
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canModerate = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  // Top Library Mode Switch
  const [viewMode, setViewMode] = useState<LibraryViewMode>(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    const studio = new URLSearchParams(window.location.search).get('studio');
    if (tab === 'community') return 'community';
    if (studio) return 'sandbox_studios';
    return 'interactive_labs';
  });

  // ================================================================
  // 1. Parametric 2D/3D Interactive Labs Catalog (lazy per-subject chunks)
  // ================================================================
  const [manifest, setManifest] = useState<LabManifestEntry[]>([]);
  const [allSubjectsLoaded, setAllSubjectsLoaded] = useState(false);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [labSubject, setLabSubject] = useState<LabSubjectId | 'all'>(() => {
    const raw = new URLSearchParams(window.location.search).get('subject')?.trim().toLowerCase() || '';
    return SUBJECT_QUERY_ALIAS[raw] ?? 'all';
  });
  const [labGrade, setLabGrade] = useState<number | 'all'>('all');
  const [labChapter, setLabChapter] = useState<string>('');
  const [labEngine, setLabEngine] = useState<LabEngineType | 'all'>('all');
  const [labDifficulty, setLabDifficulty] = useState<LabDifficulty | 'all'>('all');
  const [labStatus, setLabStatus] = useState<'all' | 'completed' | 'uncompleted'>(() => {
    const raw = new URLSearchParams(window.location.search).get('status')?.trim().toLowerCase();
    return raw === 'completed' || raw === 'uncompleted' ? raw : 'all';
  });
  const [labQuery, setLabQuery] = useState<string>(() => new URLSearchParams(window.location.search).get('q') || '');
  const [labOfflineOnly, setLabOfflineOnly] = useState(false);
  const [labDisplayStyle, setLabDisplayStyle] = useState<'unified' | 'individual'>('unified');
  const [savingGroupId, setSavingGroupId] = useState<string | null>(null);
  const [savedLabIds, setSavedLabIds] = useState<Set<string>>(new Set());
  const [completedLabIds, setCompletedLabIds] = useState<Set<string>>(new Set());
  const [activeLabItem, setActiveLabItem] = useState<LabCatalogItem | null>(null);
  const [loadingLabItem, setLoadingLabItem] = useState(false);

  // Sync saved & completed progress (IndexedDB + server GET /api/library/progress/mine)
  useEffect(() => {
    let alive = true;
    void Promise.all([
      getSavedLabIds(),
      getAllCompletedLabIds(),
      isAuthenticated ? getMyLabProgress().catch(() => null) : Promise.resolve(null),
    ]).then(([saved, localCompleted, serverProg]) => {
      if (!alive) return;
      setSavedLabIds(saved);
      const merged = new Set<string>(localCompleted);
      if (serverProg && Array.isArray(serverProg.completed_ids)) {
        for (const cid of serverProg.completed_ids) merged.add(cid);
      }
      setCompletedLabIds(merged);
    });
    return () => {
      alive = false;
    };
  }, [isAuthenticated]);

  // Listen for completions dispatched by LabQuickQuizCard (Community Sandbox & Legacy Studios)
  useEffect(() => {
    const onLabCompleted = (ev: Event) => {
      const detail = (ev as CustomEvent<{ labId?: string }>).detail;
      const doneId = typeof detail?.labId === 'string' ? detail.labId.trim() : '';
      if (!doneId) return;
      setCompletedLabIds((prev) => {
        if (prev.has(doneId)) return prev;
        const next = new Set(prev);
        next.add(doneId);
        return next;
      });
      setItems((prev) =>
        prev.map((m) =>
          m.id === doneId || m.slug === doneId
            ? { ...m, is_completed: true, quiz_passed: true }
            : m
        )
      );
    };
    window.addEventListener('metalearn:lab-completed', onLabCompleted);
    return () => window.removeEventListener('metalearn:lab-completed', onLabCompleted);
  }, []);

  // Progressive lazy subject loading: NEVER eagerly downloads all 9 chunks on initial visit!
  useEffect(() => {
    let alive = true;
    const needsFullCatalog =
      labSubject === 'all' &&
      (labQuery.trim().length > 0 ||
        labOfflineOnly ||
        labStatus !== 'all' ||
        labGrade !== 'all' ||
        labEngine !== 'all' ||
        labDifficulty !== 'all');

    const loadTask = async () => {
      if (labSubject !== 'all') {
        setLoadingManifest(manifest.every((m) => m.subject !== labSubject));
        await loadSubjectManifest(labSubject);
        if (alive) {
          setManifest(getLoadedManifestEntries());
          setLoadingManifest(false);
        }
        return;
      }

      if (needsFullCatalog && !allSubjectsLoaded) {
        setLoadingManifest(true);
        const all = await loadLabsManifest();
        if (alive) {
          setManifest(all);
          setAllSubjectsLoaded(true);
          setLoadingManifest(false);
        }
        return;
      }

      if (manifest.length === 0) {
        setLoadingManifest(true);
        await loadSubjectsManifest(INITIAL_PROGRESSIVE_SUBJECTS);
        if (alive) {
          setManifest(getLoadedManifestEntries());
          setLoadingManifest(false);
        }
      }
    };

    void loadTask();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labSubject, labQuery, labOfflineOnly, labStatus, labGrade, labEngine, labDifficulty, allSubjectsLoaded]);

  const hydrateAllSubjects = useCallback(async () => {
    if (allSubjectsLoaded) return;
    setLoadingManifest(true);
    try {
      const all = await loadLabsManifest();
      setManifest(all);
      setAllSubjectsLoaded(true);
    } finally {
      setLoadingManifest(false);
    }
  }, [allSubjectsLoaded]);

  const subjectCounts = useMemo(() => {
    const loaded = getSubjectCountsFromManifest(manifest);
    const merged: Record<LabSubjectId, number> = { ...SUBJECT_DEFAULT_COUNTS };
    for (const s of LAB_SUBJECTS) {
      if (loaded[s.id] > 0) merged[s.id] = loaded[s.id];
    }
    return merged;
  }, [manifest]);

  const totalCatalogEstimate = useMemo(
    () => LAB_SUBJECTS.reduce((sum, s) => sum + (subjectCounts[s.id] || 0), 0),
    [subjectCounts]
  );

  const manifestById = useMemo(() => new Map(manifest.map((e) => [e.id, e])), [manifest]);

  const availableChaptersForSubject = useMemo(() => {
    const set = new Set<string>();
    for (const e of manifest) {
      if (labSubject === 'all' || e.subject === labSubject) {
        if (e.chapter) set.add(e.chapter);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'vi'));
  }, [manifest, labSubject]);

  const availableEnginesForSubject = useMemo<LabEngineType[]>(() => {
    if (labSubject === 'all') {
      return Object.keys(LAB_ENGINE_LABELS) as LabEngineType[];
    }
    return getLabSubjectMeta(labSubject).engines;
  }, [labSubject]);

  // Reset incompatible engine/chapter filter when switching subjects
  useEffect(() => {
    if (labEngine !== 'all' && !availableEnginesForSubject.includes(labEngine)) {
      setLabEngine('all');
    }
    if (labChapter && !availableChaptersForSubject.includes(labChapter)) {
      setLabChapter('');
    }
  }, [labEngine, availableEnginesForSubject, labChapter, availableChaptersForSubject]);

  // Pure derived filter (ZERO setState inside useMemo!)
  const filteredLabs = useMemo<LabManifestEntry[]>(() => {
    if (manifest.length === 0) return [];

    const applyExtraFilters = (list: LabManifestEntry[]) =>
      list.filter((item) => {
        if (labChapter && item.chapter !== labChapter) return false;
        if (labStatus === 'completed' && !completedLabIds.has(item.id)) return false;
        if (labStatus === 'uncompleted' && completedLabIds.has(item.id)) return false;
        return true;
      });

    // Fast path: local inverted fuzzy search when query is non-empty
    if (labQuery.trim().length > 0 && !labOfflineOnly) {
      const wasmHit = queryLabsWasmSearchIndex(
        labQuery.trim(),
        {
          subject: labSubject === 'all' ? undefined : labSubject,
          grade: labGrade === 'all' ? undefined : String(labGrade),
          engine_type: labEngine === 'all' ? undefined : labEngine,
          difficulty: labDifficulty === 'all' ? undefined : labDifficulty,
        },
        600,
      );
      if (wasmHit) {
        const mapped = applyExtraFilters(
          wasmHit.ids
            .map((id) => manifestById.get(id))
            .filter((x): x is LabManifestEntry => Boolean(x))
        );
        if (mapped.length > 0 || labQuery.trim().length >= 2) {
          return mapped;
        }
      }
    }

    return applyExtraFilters(
      localFuzzyFilterLabs(manifest, labQuery, {
        subject: labSubject,
        grade: labGrade,
        engine_type: labEngine,
        difficulty: labDifficulty,
        offlineOnly: labOfflineOnly,
        savedIds: savedLabIds,
      })
    );
  }, [
    manifest,
    manifestById,
    labQuery,
    labSubject,
    labGrade,
    labChapter,
    labEngine,
    labDifficulty,
    labStatus,
    labOfflineOnly,
    savedLabIds,
    completedLabIds,
  ]);

  const allUnifiedGroups = useMemo(() => buildUnifiedLabGroups(manifest), [manifest]);
  const filteredUnifiedGroups = useMemo(() => buildUnifiedLabGroups(filteredLabs), [filteredLabs]);

  const activeUnifiedGroup = useMemo<UnifiedLabGroup | null>(() => {
    if (!activeLabItem) return null;
    return (
      findUnifiedGroupByLabId(allUnifiedGroups, activeLabItem.id) ??
      findUnifiedGroupByLabId(filteredUnifiedGroups, activeLabItem.id)
    );
  }, [activeLabItem, allUnifiedGroups, filteredUnifiedGroups]);

  const labPagination = usePagination({
    totalItems: labDisplayStyle === 'unified' ? filteredUnifiedGroups.length : filteredLabs.length,
    defaultLimit: 12,
    isLoading: loadingManifest,
    syncUrl: viewMode === 'interactive_labs',
    pageParam: 'page',
    limitParam: 'limit',
  });

  const pagedLabs = useMemo(() => {
    const start = (labPagination.page - 1) * labPagination.limit;
    return filteredLabs.slice(start, start + labPagination.limit);
  }, [filteredLabs, labPagination.page, labPagination.limit]);

  const pagedUnifiedGroups = useMemo(() => {
    const start = (labPagination.page - 1) * labPagination.limit;
    return filteredUnifiedGroups.slice(start, start + labPagination.limit);
  }, [filteredUnifiedGroups, labPagination.page, labPagination.limit]);

  const handleSaveUnifiedOffline = useCallback(
    async (group: UnifiedLabGroup) => {
      setSavingGroupId(group.id);
      try {
        let count = 0;
        for (const mode of group.modes) {
          const full = await loadLabById(mode.labId, mode.entry.subject);
          if (full) {
            await saveLabOffline(full);
            count += 1;
          }
        }
        setSavedLabIds((prev) => {
          const next = new Set(prev);
          for (const m of group.modes) next.add(m.labId);
          return next;
        });
        toast.success(`Đã lưu ngoại tuyến trọn bộ ${count} chế độ của "${group.title}"!`);
      } catch {
        toast.error('Không thể lưu trọn bộ phòng thí nghiệm ngoại tuyến lúc này.');
      } finally {
        setSavingGroupId(null);
      }
    },
    [toast]
  );

  const openInteractiveLabById = useCallback(
    async (labId: string, subjectHint?: LabSubjectId) => {
      setLoadingLabItem(true);
      const loaded = await loadLabById(labId, subjectHint);
      setLoadingLabItem(false);
      if (loaded) {
        setActiveLabItem(loaded);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('lab', loaded.id);
            next.set('subject', loaded.subject);
            return next;
          },
          { replace: true }
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        toast.error('Không thể mở mô phỏng lúc này.');
      }
    },
    [setSearchParams, toast]
  );

  const openInteractiveLab = useCallback(
    async (entry: LabManifestEntry) => {
      setLoadingLabItem(true);
      const loaded = await loadLabById(entry.id, entry.subject);
      setLoadingLabItem(false);
      if (loaded) {
        setActiveLabItem(loaded);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('lab', loaded.id);
            next.set('subject', loaded.subject);
            return next;
          },
          { replace: true },
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        toast.error('Không thể mở mô phỏng lúc này.');
      }
    },
    [setSearchParams, toast],
  );

  const closeInteractiveLab = useCallback(() => {
    setActiveLabItem(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('lab');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // ================================================================
  // 2. Community Library (MongoDB /api/library) & Sandbox Studios
  // ================================================================
  const [items, setItems] = useState<LibraryManifestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(12);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [communityStatus, setCommunityStatus] = useState<'all' | 'completed' | 'uncompleted'>('all');

  const [activeStudio, setActiveStudio] = useState<StudioKey>(() => {
    const s = new URLSearchParams(window.location.search).get('studio');
    if (s === '3d' || s === 'algo' || s === 'math' || s === 'physics' || s === 'chem' || s === 'history') {
      return s;
    }
    return '3d';
  });

  const [educationLevel, setEducationLevel] = useState<string>('');
  const [gradeLevel, setGradeLevel] = useState<string>('');
  const [subject, setSubject] = useState<string>('Tất cả');
  const [chapter, setChapter] = useState<string>('');
  const [contentType, setContentType] = useState<string>('');
  const [query, setQuery] = useState('');
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(false);

  const [activeAsset, setActiveAsset] = useState<LibraryItem | null>(null);
  const [loadingAsset, setLoadingAsset] = useState(false);
  const [flagTarget, setFlagTarget] = useState<LibraryManifestItem | null>(null);
  const [flagReason, setFlagReason] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editingItem, setEditingItem] = useState<LibraryItem | null>(null);
  const [editorPreview, setEditorPreview] = useState(false);
  const [form, setForm] = useState({
    title: '',
    asset_type: 'LESSON' as LibraryAssetType,
    education_level: 'THPT' as EducationLevel,
    subject: 'Vật lí',
    grade_level: 'Lớp 11',
    chapter: '',
    description: '',
    keywords: '',
    content: '',
  });

  const refreshOfflineIds = useCallback(async () => {
    const ids = await getCachedLibraryItemIds();
    setOfflineIds(ids);
  }, []);

  const loadLibrary = useCallback(async () => {
    if (viewMode !== 'community') return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getLibraryV2({
        education_level: educationLevel || undefined,
        grade_level: gradeLevel || undefined,
        subject: subject === 'Tất cả' ? undefined : subject,
        chapter: chapter.trim() || undefined,
        content_type: contentType || undefined,
        status: communityStatus !== 'all' ? communityStatus : undefined,
        q: query.trim() || undefined,
        page,
        limit,
      });
      const list = Array.isArray(res?.items)
        ? res.items
        : Array.isArray(res)
        ? (res as unknown as LibraryManifestItem[])
        : [];
      const filteredList = list.filter((m) => {
        if (onlyVerified && !m.is_verified) return false;
        if (!includeHidden && m.is_hidden) return false;
        return true;
      });
      setItems(filteredList);
      setTotal(typeof res?.total === 'number' ? res.total : filteredList.length);
    } catch (err) {
      setItems([]);
      setTotal(0);
      setLoadError(err instanceof Error ? err.message : 'Không thể tải danh sách học liệu từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, [viewMode, educationLevel, gradeLevel, subject, chapter, contentType, communityStatus, query, page, limit, onlyVerified, includeHidden]);

  useEffect(() => {
    if (viewMode !== 'community') return;
    const t = window.setTimeout(() => {
      void loadLibrary();
    }, 180);
    return () => window.clearTimeout(t);
  }, [viewMode, loadLibrary]);

  useEffect(() => {
    void refreshOfflineIds();
  }, [refreshOfflineIds]);

  useEffect(() => {
    setPage(1);
  }, [educationLevel, gradeLevel, subject, chapter, contentType, communityStatus, query, onlyVerified, includeHidden]);

  useEffect(() => {
    if (!activeAsset && !loadingAsset && !flagTarget && !showEditor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showEditor) setShowEditor(false);
        else if (flagTarget) setFlagTarget(null);
        else {
          setActiveAsset(null);
          setLoadingAsset(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeAsset, loadingAsset, flagTarget, showEditor]);

  const openAsset = useCallback(
    async (idOrSlug: string) => {
      setLoadingAsset(true);
      const cached = await getCachedLibraryItem(idOrSlug);
      if (cached) {
        setActiveAsset(cached);
        setLoadingAsset(false);
      }
      try {
        const res = await api.get<LibraryItem & { item?: LibraryItem }>(
          `/api/library/${encodeURIComponent(idOrSlug)}`,
          { skipAuth: !canModerate },
        );
        const full = res.item || res;
        if (full && (full.html_content || full.lab_html_code || full.content_markdown || full.mindmap_tree)) {
          setActiveAsset(full);
          if (!full.is_hidden) {
            await saveCachedLibraryItem(full);
            void refreshOfflineIds();
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          await deleteCachedLibraryItem(idOrSlug);
          void refreshOfflineIds();
          setActiveAsset(null);
          toast.error('Học liệu đã bị ẩn hoặc xóa khỏi Thư viện.');
        } else if (!cached) {
          toast.error('Không thể mở học liệu lúc này.');
        }
      } finally {
        setLoadingAsset(false);
      }
    },
    [toast, refreshOfflineIds, canModerate],
  );

  // Unified URL deep-link handler: honors BOTH `?lab=<id>` AND legacy `?open=<id>`, plus `?studio=`, `?subject=`, `?q=`, `?status=`
  useEffect(() => {
    const labId = searchParams.get('lab');
    const openSlug = searchParams.get('open');
    const studio = searchParams.get('studio');
    const subjParam = searchParams.get('subject')?.trim().toLowerCase() || '';
    const qParam = searchParams.get('q');
    const statusParam = searchParams.get('status')?.trim().toLowerCase() || '';

    if (subjParam && SUBJECT_QUERY_ALIAS[subjParam]) {
      setLabSubject(SUBJECT_QUERY_ALIAS[subjParam]);
    }
    if (qParam !== null && qParam !== labQuery) {
      setLabQuery(qParam);
    }
    if (statusParam === 'completed' || statusParam === 'uncompleted') {
      setLabStatus(statusParam);
      setViewMode('interactive_labs');
    }
    if (studio === '3d' || studio === 'algo' || studio === 'math' || studio === 'physics' || studio === 'chem' || studio === 'history') {
      setActiveStudio(studio);
      setViewMode('sandbox_studios');
    }

    const targetLabId = labId || (openSlug && inferSubjectFromLabId(openSlug) ? openSlug : null);
    if (targetLabId) {
      setViewMode('interactive_labs');
      setLoadingLabItem(true);
      void loadLabById(targetLabId, SUBJECT_QUERY_ALIAS[subjParam]).then((found) => {
        setLoadingLabItem(false);
        if (found) {
          setActiveLabItem(found);
        } else {
          setViewMode('community');
          void openAsset(targetLabId);
        }
      });
      return;
    }

    if (openSlug) {
      setLoadingLabItem(true);
      void loadLabById(openSlug, SUBJECT_QUERY_ALIAS[subjParam]).then((found) => {
        setLoadingLabItem(false);
        if (found) {
          setViewMode('interactive_labs');
          setActiveLabItem(found);
        } else {
          setViewMode('community');
          void openAsset(openSlug);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, openAsset]);

  const handleUpvote = async (item: LibraryManifestItem) => {
    if (!user) {
      toast.info('Vui lòng đăng nhập tài khoản để thích học liệu.');
      return;
    }
    const prevList = items;
    const prevUpvoted = Boolean(item.upvoted);
    const prevCount = item.upvotes ?? 0;
    setItems((curr) =>
      curr.map((m) =>
        m.id === item.id
          ? { ...m, upvoted: !prevUpvoted, upvotes: Math.max(0, prevCount + (prevUpvoted ? -1 : 1)) }
          : m,
      ),
    );
    try {
      const res = await api.post<{ upvotes?: number; upvoted?: boolean }>(`/api/library/${item.id}/upvote`, {});
      setItems((curr) =>
        curr.map((m) =>
          m.id === item.id
            ? { ...m, upvotes: res.upvotes ?? m.upvotes, upvoted: res.upvoted ?? m.upvoted }
            : m,
        ),
      );
    } catch {
      setItems(prevList);
      toast.error('Không thể cập nhật lượt thích.');
    }
  };

  const handleVerifyToggle = async (item: LibraryManifestItem) => {
    const prev = items;
    const nextVal = !item.is_verified;
    setItems((curr) => curr.map((m) => (m.id === item.id ? { ...m, is_verified: nextVal } : m)));
    try {
      await api.post(`/api/library/${item.id}/verify`, { verified: nextVal });
      toast.success(nextVal ? 'Đã xác thực chuẩn kiến thức!' : 'Đã gỡ trạng thái xác thực.');
    } catch {
      setItems(prev);
      toast.error('Không thể thay đổi trạng thái xác thực.');
    }
  };

  const handleHideToggle = async (item: LibraryManifestItem) => {
    const prev = items;
    const nextHidden = !item.is_hidden;
    setItems((curr) => curr.map((m) => (m.id === item.id ? { ...m, is_hidden: nextHidden } : m)));
    try {
      await api.post(`/api/library/${item.id}/hide`, { hidden: nextHidden });
      if (nextHidden) {
        await deleteCachedLibraryItem(item.id);
        void refreshOfflineIds();
      }
      toast.success(nextHidden ? 'Đã ẩn học liệu khỏi thư viện công khai.' : 'Đã hiển thị lại học liệu.');
    } catch {
      setItems(prev);
      toast.error('Không thể cập nhật trạng thái hiển thị.');
    }
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setEditorPreview(false);
    setForm({
      title: '',
      asset_type: 'LESSON',
      education_level: 'THPT',
      subject: 'Vật lí',
      grade_level: 'Lớp 11',
      chapter: '',
      description: '',
      keywords: '',
      content: '',
    });
    setShowEditor(true);
  };

  const openEditModal = async (item: LibraryManifestItem) => {
    let full: LibraryItem = item as LibraryItem;
    try {
      const res = await api.get<LibraryItem & { item?: LibraryItem }>(
        `/api/library/${item.id}?track_usage=false`,
      );
      full = res.item || res;
    } catch {
      // keep manifest fallback
    }
    const atype: LibraryAssetType = full.asset_type || 'LESSON';
    setEditingItem(full);
    setEditorPreview(false);
    setForm({
      title: full.title || '',
      asset_type: atype,
      education_level: (full.education_level as EducationLevel) || 'THPT',
      subject: full.subject || 'Vật lí',
      grade_level: full.grade_level || full.grade || 'Lớp 11',
      chapter: full.chapter || '',
      description: full.description || '',
      keywords: (full.keywords || []).join(', '),
      content:
        atype === 'LESSON'
          ? full.content_markdown || ''
          : full.lab_html_code || full.html_content || '',
    });
    setShowEditor(true);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    const kwList = form.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const normalizedRes = await normalizeVnKeywords(`${form.title} ${form.subject} ${form.keywords}`);
    const payload = {
      title: form.title.trim(),
      asset_type: form.asset_type,
      education_level: form.education_level,
      subject: form.subject,
      grade: form.grade_level,
      grade_level: form.grade_level,
      chapter: form.chapter.trim(),
      description: form.description.trim(),
      keywords: kwList.length > 0 ? kwList : (normalizedRes.keywords || []).slice(0, 12),
      content_markdown: form.asset_type === 'LESSON' ? form.content : undefined,
      html_content: form.asset_type === 'INTERACTIVE_LAB' ? form.content : '',
      lab_html_code: form.asset_type === 'INTERACTIVE_LAB' ? form.content : undefined,
    };

    try {
      if (editingItem) {
        await api.patch(`/api/library/${editingItem.id}`, payload);
        toast.success('Đã cập nhật học liệu!');
      } else {
        await api.post('/api/library', payload);
        toast.success('Đã đóng góp học liệu mới lên Thư viện!');
      }
      setShowEditor(false);
      setViewMode('community');
      void loadLibrary();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu học liệu.');
    }
  };

  const handleFlagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagTarget) return;
    if (!user) {
      toast.info('Vui lòng đăng nhập tài khoản để gửi báo cáo nội dung.');
      return;
    }
    try {
      const res = await api.post<{ flag_count?: number }>(`/api/library/${flagTarget.id}/flag`, {
        reason: flagReason.trim() || 'Nội dung cần kiểm tra lại',
      });
      const nextCount =
        typeof res?.flag_count === 'number' ? res.flag_count : (flagTarget.flag_count ?? 0) + 1;
      setItems((curr) =>
        curr.map((m) => (m.id === flagTarget.id ? { ...m, flag_count: nextCount } : m)),
      );
      toast.success('Đã gửi báo cáo nội dung tới ban kiểm duyệt.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi báo cáo');
    } finally {
      setFlagTarget(null);
      setFlagReason('');
    }
  };

  const handleDeleteAsset = (item: LibraryManifestItem) => {
    const prev = items;
    setItems((curr) => curr.filter((m) => m.id !== item.id));
    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      try {
        await api.delete(`/api/library/${item.id}`);
        await deleteCachedLibraryItem(item.id);
        void refreshOfflineIds();
      } catch {
        setItems(prev);
        toast.error('Xóa thất bại — đã khôi phục học liệu.');
      }
    }, 5000);
    toast.info(`Đã xóa "${item.title}"`, {
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          undone = true;
          clearTimeout(timer);
          setItems(prev);
        },
      },
    });
  };

  const gradeOptions = useMemo(() => {
    if (educationLevel && GRADE_OPTIONS_BY_LEVEL[educationLevel as EducationLevel]) {
      return GRADE_OPTIONS_BY_LEVEL[educationLevel as EducationLevel];
    }
    return [
      ...GRADE_OPTIONS_BY_LEVEL.TIEU_HOC,
      ...GRADE_OPTIONS_BY_LEVEL.THCS,
      ...GRADE_OPTIONS_BY_LEVEL.THPT,
      ...GRADE_OPTIONS_BY_LEVEL.DAI_HOC,
    ];
  }, [educationLevel]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const activeHtml = activeAsset?.lab_html_code || activeAsset?.html_content || '';
  const isActiveLesson =
    activeAsset?.asset_type === 'LESSON' || Boolean(activeAsset?.content_markdown && !activeHtml);

  const hasLabFilters = Boolean(
    labSubject !== 'all' ||
      labGrade !== 'all' ||
      labChapter !== '' ||
      labEngine !== 'all' ||
      labDifficulty !== 'all' ||
      labStatus !== 'all' ||
      labQuery.trim() ||
      labOfflineOnly,
  );

  const hasCommunityFilters = Boolean(
    educationLevel ||
      gradeLevel ||
      subject !== 'Tất cả' ||
      chapter.trim() ||
      contentType ||
      communityStatus !== 'all' ||
      query.trim() ||
      onlyVerified,
  );

  return (
    <Layout>
      <div className="library-page-body space-y-5">
        {/* Learning Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-muted p-1 text-xs font-medium">
            <Link
              to="/library"
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-3.5 py-2 text-ink shadow-sm"
            >
              <Box className="h-3.5 w-3.5 text-accent-600" />
              Thư viện 2D/3D
            </Link>
            <Link
              to="/learn"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-ink-muted transition-colors hover:text-ink"
            >
              <Sparkles className="h-3.5 w-3.5" />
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

          <div className="flex flex-wrap items-center gap-2">
            {canModerate && (
              <button type="button" onClick={openCreateModal} className="btn-accent text-xs">
                <Plus className="h-3.5 w-3.5" /> Đóng góp học liệu
              </button>
            )}
          </div>
        </div>

        {/* Page Title & Mode Switcher */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-ink">Thư viện Mô phỏng 2D / 3D</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Thực hành thí nghiệm tương tác trực tiếp theo chương trình 9 môn học và kho học liệu cộng đồng.
            </p>
          </div>

          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface-muted/60 p-1 text-xs font-semibold scrollbar-none sm:inline-flex sm:w-fit">
            <button
              type="button"
              onClick={() => setViewMode('interactive_labs')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'interactive_labs'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Kho Mô phỏng ({totalCatalogEstimate})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sandbox_studios')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'sandbox_studios'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Phòng Tự do
            </button>
            <button
              type="button"
              onClick={() => setViewMode('community')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
                viewMode === 'community'
                  ? 'bg-accent-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Cộng đồng
            </button>
          </div>
        </div>

        {/* ================================================================
            ACTIVE PARAMETRIC LAB WORKSPACE
           ================================================================ */}
        {loadingLabItem && (
          <div className="card flex h-72 items-center justify-center gap-2 text-sm text-ink-muted">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-accent-600" />
            <span>Đang nạp phòng thí nghiệm...</span>
          </div>
        )}

        {activeLabItem && !loadingLabItem && (
          <LabWorkspaceShell
            item={activeLabItem}
            unifiedGroup={activeUnifiedGroup}
            onSelectMode={(nextLabId) =>
              void openInteractiveLabById(nextLabId, activeLabItem.subject)
            }
            onSaveUnifiedOffline={handleSaveUnifiedOffline}
            isOfflineSaved={savedLabIds.has(activeLabItem.id)}
            isInitiallyCompleted={completedLabIds.has(activeLabItem.id)}
            onOfflineChanged={(id, saved) => {
              setSavedLabIds((prev) => {
                const next = new Set(prev);
                if (saved) next.add(id);
                else next.delete(id);
                return next;
              });
            }}
            onCompletedChanged={(id) => {
              setCompletedLabIds((prev) => new Set([...prev, id]));
            }}
            onClose={closeInteractiveLab}
          />
        )}

        {/* ================================================================
            VIEW MODE 1: INTERACTIVE 2D/3D LAB CATALOG (>=450 ITEMS / 9 SUBJECTS)
           ================================================================ */}
        {viewMode === 'interactive_labs' && (
          <section className="space-y-4">
            {/* Subject Filter Pills with live counts */}
            <div
              role="tablist"
              aria-label="Chọn môn học mô phỏng"
              className="flex items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible"
            >
              <button
                type="button"
                role="tab"
                aria-selected={labSubject === 'all'}
                onClick={() => setLabSubject('all')}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  labSubject === 'all'
                    ? 'border-accent-600 bg-accent-600 text-white shadow-sm'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <span>Tất cả môn</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    labSubject === 'all' ? 'bg-white/20 text-white' : 'bg-surface-muted text-ink-muted'
                  }`}
                >
                  {totalCatalogEstimate}
                </span>
              </button>

              {LAB_SUBJECTS.map((subj) => {
                const active = labSubject === subj.id;
                const count = subjectCounts[subj.id] || 0;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLabSubject(subj.id)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'border-transparent text-white shadow-sm'
                        : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                    style={active ? { backgroundColor: subj.color } : undefined}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: active ? '#FFFFFF' : subj.color }}
                    />
                    <span>{subj.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-surface-muted text-ink-muted'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Instant Search & Facet Filter Bar */}
            <div className="card space-y-3 p-3.5">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative sm:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={labQuery}
                    onChange={(e) => {
                      setLabQuery(e.target.value);
                      labPagination.setPage(1);
                    }}
                    placeholder="Tìm nhanh thí nghiệm, định luật, tác phẩm, IPA..."
                    className="input pl-9 pr-8 text-xs"
                  />
                  {labQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setLabQuery('');
                        labPagination.setPage(1);
                      }}
                      aria-label="Xóa từ khóa"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={labChapter}
                  onChange={(e) => {
                    setLabChapter(e.target.value);
                    labPagination.setPage(1);
                  }}
                  aria-label="Lọc theo chương"
                  className="input text-xs"
                >
                  <option value="">Tất cả chương / chuyên đề</option>
                  {availableChaptersForSubject.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>

                <select
                  value={labStatus}
                  onChange={(e) => {
                    setLabStatus(e.target.value as 'all' | 'completed' | 'uncompleted');
                    labPagination.setPage(1);
                  }}
                  aria-label="Lọc theo trạng thái hoàn thành"
                  className="input text-xs"
                >
                  <option value="all">Mọi trạng thái</option>
                  <option value="completed">Đã hoàn thành ({completedLabIds.size})</option>
                  <option value="uncompleted">Chưa hoàn thành</option>
                </select>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  value={labGrade}
                  onChange={(e) => {
                    setLabGrade(e.target.value === 'all' ? 'all' : Number(e.target.value));
                    labPagination.setPage(1);
                  }}
                  aria-label="Lọc theo khối lớp"
                  className="input text-xs"
                >
                  <option value="all">Tất cả khối lớp</option>
                  {[12, 11, 10, 9, 8, 7, 6].map((g) => (
                    <option key={g} value={g}>
                      Lớp {g}
                    </option>
                  ))}
                </select>

                <select
                  value={labEngine}
                  onChange={(e) => {
                    setLabEngine(e.target.value as LabEngineType | 'all');
                    labPagination.setPage(1);
                  }}
                  aria-label="Lọc theo công cụ mô phỏng"
                  className="input text-xs"
                >
                  <option value="all">Tất cả công cụ</option>
                  {availableEnginesForSubject.map((eng) => (
                    <option key={eng} value={eng}>
                      {LAB_ENGINE_LABELS[eng]}
                    </option>
                  ))}
                </select>

                <select
                  value={labDifficulty}
                  onChange={(e) => {
                    setLabDifficulty(e.target.value as LabDifficulty | 'all');
                    labPagination.setPage(1);
                  }}
                  aria-label="Lọc theo mức độ"
                  className="input text-xs"
                >
                  <option value="all">Mọi mức độ</option>
                  <option value="co_ban">Cơ bản</option>
                  <option value="van_dung">Vận dụng</option>
                  <option value="nang_cao">Nâng cao</option>
                </select>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-xs font-medium text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={labOfflineOnly}
                    onChange={(e) => {
                      setLabOfflineOnly(e.target.checked);
                      labPagination.setPage(1);
                    }}
                    className="accent-accent-600"
                  />
                  <span>Đã lưu ngoại tuyến ({savedLabIds.size})</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  {labDisplayStyle === 'unified' ? (
                    <>
                      Hiển thị <strong className="text-ink">{filteredUnifiedGroups.length}</strong> phòng thí nghiệm hợp nhất ({filteredLabs.length} chế độ bài học)
                    </>
                  ) : (
                    <>
                      Hiển thị <strong className="text-ink">{filteredLabs.length}</strong> mô phỏng lẻ
                    </>
                  )}
                  {labSubject === 'all' && !allSubjectsLoaded && (
                    <button
                      type="button"
                      onClick={() => void hydrateAllSubjects()}
                      className="ml-2 font-semibold text-accent-600 hover:underline"
                    >
                      · Tải đủ cả 9 môn ({totalCatalogEstimate})
                    </button>
                  )}
                  {completedLabIds.size > 0 && (
                    <span className="ml-2 text-status-success">
                      · Đã hoàn thành {completedLabIds.size}
                    </span>
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setLabDisplayStyle('unified');
                        labPagination.setPage(1);
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors ${
                        labDisplayStyle === 'unified'
                          ? 'bg-accent-600 text-white shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Layers className="h-3 w-3" /> Hợp nhất theo chủ đề
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLabDisplayStyle('individual');
                        labPagination.setPage(1);
                      }}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        labDisplayStyle === 'individual'
                          ? 'bg-accent-600 text-white shadow-sm'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Tất cả bài lẻ
                    </button>
                  </div>
                  {hasLabFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setLabSubject('all');
                        setLabGrade('all');
                        setLabChapter('');
                        setLabEngine('all');
                        setLabDifficulty('all');
                        setLabStatus('all');
                        setLabQuery('');
                        setLabOfflineOnly(false);
                        labPagination.setPage(1);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-accent-600 hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Đặt lại bộ lọc
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Catalog Grid: Unified Interactive Labs (default) vs Individual Mode List */}
            {loadingManifest ? (
              <SkeletonCardGrid count={9} />
            ) : (labDisplayStyle === 'unified' ? pagedUnifiedGroups.length : pagedLabs.length) === 0 ? (
              <EmptyState
                icon={FlaskConical}
                title="Không tìm thấy mô phỏng phù hợp"
                description="Thử đổi từ khóa không dấu, chọn môn học khác hoặc đặt lại bộ lọc."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setLabSubject('all');
                      setLabGrade('all');
                      setLabChapter('');
                      setLabEngine('all');
                      setLabDifficulty('all');
                      setLabStatus('all');
                      setLabQuery('');
                      setLabOfflineOnly(false);
                      labPagination.setPage(1);
                    }}
                    className="btn-accent text-xs"
                  >
                    Xem toàn bộ mô phỏng
                  </button>
                }
              />
            ) : labDisplayStyle === 'unified' ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {pagedUnifiedGroups.map((group) => {
                    const subj = getLabSubjectMeta(group.subject);
                    const doneCount = group.modes.filter((m) => completedLabIds.has(m.labId)).length;
                    const offlineCount = group.modes.filter((m) => savedLabIds.has(m.labId)).length;
                    const allOffline = offlineCount === group.modes.length && group.modes.length > 0;
                    const isActiveGroup = Boolean(
                      activeLabItem && group.modes.some((m) => m.labId === activeLabItem.id)
                    );
                    const gradeLabel =
                      group.grades.length === 1
                        ? `L${group.grades[0]}`
                        : `L${group.grades[0]}–${group.grades[group.grades.length - 1]}`;

                    return (
                      <article
                        key={group.id}
                        className={`card flex flex-col justify-between gap-3 p-4 transition-all hover:border-accent-400 ${
                          isActiveGroup ? 'ring-2 ring-accent-500' : ''
                        }`}
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                                style={{ backgroundColor: subj.color }}
                              >
                                {subj.shortLabel} · {gradeLabel}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent-600/12 px-2 py-0.5 text-[10px] font-bold text-accent-700 dark:text-accent-300">
                                <Layers className="h-3 w-3" /> {group.modes.length} chế độ
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {allOffline && (
                                <span
                                  className="text-status-success"
                                  title="Đã lưu ngoại tuyến trọn bộ"
                                >
                                  <HardDriveDownload className="h-3.5 w-3.5" />
                                </span>
                              )}
                              {doneCount > 0 && (
                                <span className="badge-success px-2 py-0.5 text-[10px]">
                                  <Award className="h-3 w-3" /> {doneCount}/{group.modes.length}
                                </span>
                              )}
                            </div>
                          </div>

                          <div>
                            <h3 className="line-clamp-2 text-sm font-extrabold text-ink">
                              {group.title}
                            </h3>
                            <p className="mt-0.5 truncate text-[11px] font-medium text-accent-600">
                              {group.subtitle}
                            </p>
                          </div>

                          <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                            {group.summary}
                          </p>

                          {/* Quick Mode Preview Chips */}
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {group.modes.slice(0, 4).map((m) => (
                              <button
                                key={m.labId}
                                type="button"
                                onClick={() => void openInteractiveLab(m.entry)}
                                className="max-w-full truncate rounded-lg border border-line bg-surface-muted/60 px-2 py-1 text-[10px] font-semibold text-ink-secondary transition-colors hover:border-accent-500 hover:bg-accent-600/10 hover:text-accent-700 dark:hover:text-accent-300"
                                title={m.entry.title}
                              >
                                {m.shortLabel}
                              </button>
                            ))}
                            {group.modes.length > 4 && (
                              <span className="rounded-lg bg-surface-muted/40 px-2 py-1 text-[10px] font-semibold text-ink-muted">
                                +{group.modes.length - 4} chế độ
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                          <button
                            type="button"
                            disabled={savingGroupId === group.id}
                            onClick={() => void handleSaveUnifiedOffline(group)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                              allOffline
                                ? 'text-status-success'
                                : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                            }`}
                            title="Lưu trọn bộ tất cả chế độ của phòng thí nghiệm này để mở khi không có mạng"
                          >
                            <HardDriveDownload className="h-3.5 w-3.5" />
                            {savingGroupId === group.id
                              ? 'Đang lưu...'
                              : allOffline
                              ? 'Đã lưu ngoại tuyến'
                              : 'Lưu ngoại tuyến'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void openInteractiveLab(group.modes[0].entry)}
                            className="btn-accent min-h-[34px] shrink-0 px-3 py-1.5 text-xs font-semibold"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Mở phòng thí nghiệm
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {filteredUnifiedGroups.length > 0 && (
                  <PaginationBar
                    page={labPagination.page}
                    totalPages={labPagination.totalPages}
                    totalItems={filteredUnifiedGroups.length}
                    limit={labPagination.limit}
                    onPageChange={labPagination.setPage}
                    onLimitChange={labPagination.setLimit}
                    itemLabel="phòng thí nghiệm"
                  />
                )}
              </>
            ) : (
              <>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {pagedLabs.map((entry) => {
                    const subj = getLabSubjectMeta(entry.subject);
                    const isSaved = savedLabIds.has(entry.id);
                    const isDone = completedLabIds.has(entry.id);
                    const isActive = activeLabItem?.id === entry.id;
                    return (
                      <article
                        key={entry.id}
                        className={`card flex flex-col justify-between gap-3 p-4 transition-all hover:border-accent-400 ${
                          isActive ? 'ring-2 ring-accent-500' : ''
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                                style={{ backgroundColor: subj.color }}
                              >
                                {subj.shortLabel} · L{entry.grade}
                              </span>
                              <span className="badge-neutral text-[10px]">
                                {LAB_DIFFICULTY_LABELS[entry.difficulty]}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isSaved && (
                                <span
                                  className="text-status-success"
                                  title="Đã lưu ngoại tuyến"
                                >
                                  <HardDriveDownload className="h-3.5 w-3.5" />
                                </span>
                              )}
                              {isDone && (
                                <span className="badge-success px-2 py-0.5 text-[10px]">
                                  <Award className="h-3 w-3" /> Đã hoàn thành
                                </span>
                              )}
                            </div>
                          </div>

                          <div>
                            <h3 className="line-clamp-2 text-sm font-bold text-ink">
                              {entry.title}
                            </h3>
                            <p className="mt-0.5 truncate text-[11px] font-medium text-accent-600">
                              {entry.chapter}
                            </p>
                          </div>

                          <p className="line-clamp-2 text-xs leading-relaxed text-ink-muted">
                            {entry.summary}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                          <span className="truncate text-[11px] text-ink-muted">
                            {LAB_ENGINE_LABELS[entry.engine_type]}
                          </span>
                          <button
                            type="button"
                            onClick={() => void openInteractiveLab(entry)}
                            className="btn-accent shrink-0 min-h-[34px] px-3 py-1.5 text-xs font-semibold"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Thực hành
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* URL-Synced PaginationBar (12 / 24 / 36) */}
                {filteredLabs.length > 0 && (
                  <PaginationBar
                    page={labPagination.page}
                    totalPages={labPagination.totalPages}
                    totalItems={filteredLabs.length}
                    limit={labPagination.limit}
                    onPageChange={labPagination.setPage}
                    onLimitChange={labPagination.setLimit}
                    itemLabel="mô phỏng"
                  />
                )}
              </>
            )}
          </section>
        )}

        {/* ================================================================
            VIEW MODE 2: FREEFORM SANDBOX STUDIOS
           ================================================================ */}
        {viewMode === 'sandbox_studios' && (
          <section data-tour-id="library-3d-studio" className="card space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">Phòng Thí nghiệm Tự do</h2>
                <p className="text-xs text-ink-muted">
                  Tự do xoay khối 3D, tra cứu bảng tuần hoàn hoặc chạy thuật toán theo ý muốn.
                </p>
              </div>
              {activeStudio && (
                <button
                  type="button"
                  onClick={() => setActiveStudio(null)}
                  className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs"
                >
                  <X className="h-3.5 w-3.5" /> Thu gọn
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {STUDIOS.map((s) => {
                const Icon = s.icon;
                const active = activeStudio === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setActiveStudio(active ? null : s.key)}
                    className={`rounded-xl border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-line bg-surface-muted/40 hover:border-line-strong hover:bg-surface-muted/70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`h-5 w-5 ${s.tone}`} />
                      <span className={s.badge === '3D' ? 'badge-accent' : 'badge-neutral'}>
                        {s.badge}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">{s.title}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{s.desc}</p>
                  </button>
                );
              })}
            </div>

            {activeStudio && (
              <div className="border-t border-line pt-4">
                <Suspense fallback={<StudioSkeleton />}>
                  {activeStudio === '3d' && <LazyThreeDLab />}
                  {activeStudio === 'math' && <LazyMathLab />}
                  {activeStudio === 'physics' && <LazyPhysicsLab />}
                  {activeStudio === 'chem' && <LazyChemLab />}
                  {activeStudio === 'algo' && <LazyAlgoLab />}
                  {activeStudio === 'history' && <LazyHistoryLab />}
                </Suspense>
              </div>
            )}
          </section>
        )}

        {/* ================================================================
            VIEW MODE 3: COMMUNITY LIBRARY (/api/library)
           ================================================================ */}
        {viewMode === 'community' && (
          <>
            <section className="card space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Kho Học liệu Cộng đồng</h2>
                {hasCommunityFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setEducationLevel('');
                      setGradeLevel('');
                      setSubject('Tất cả');
                      setChapter('');
                      setContentType('');
                      setCommunityStatus('all');
                      setQuery('');
                      setOnlyVerified(false);
                    }}
                    className="text-xs font-medium text-accent-600 hover:underline"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEducationLevel('');
                    setGradeLevel('');
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    educationLevel === ''
                      ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                      : 'border-line bg-surface-muted/50 text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  Mọi cấp học
                </button>
                {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => {
                      setEducationLevel(lv);
                      setGradeLevel('');
                    }}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      educationLevel === lv
                        ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/60 dark:text-accent-300'
                        : 'border-line bg-surface-muted/50 text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    {EDUCATION_LEVEL_LABELS[lv]}
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative sm:col-span-2">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                  <input
                    className="input pl-9 text-sm"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm bài giảng, chuyên đề, mô hình cộng đồng..."
                  />
                </div>
                <select
                  className="input text-xs"
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value)}
                >
                  <option value="">Tất cả khối lớp</option>
                  {gradeOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  className="input text-xs"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                >
                  {SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s === 'Tất cả' ? 'Tất cả môn học' : s}
                    </option>
                  ))}
                </select>
                <select
                  className="input text-xs"
                  value={contentType}
                  onChange={(e) => setContentType(e.target.value)}
                >
                  {CONTENT_TYPE_OPTIONS.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    className="input max-w-xs py-1.5 text-xs"
                    placeholder="Lọc theo chuyên đề / chương..."
                    value={chapter}
                    onChange={(e) => setChapter(e.target.value)}
                  />
                  {isAuthenticated && (
                    <select
                      className="input w-auto py-1.5 text-xs"
                      value={communityStatus}
                      onChange={(e) =>
                        setCommunityStatus(e.target.value as 'all' | 'completed' | 'uncompleted')
                      }
                      aria-label="Lọc trạng thái học liệu cộng đồng"
                    >
                      <option value="all">Mọi trạng thái</option>
                      <option value="completed">Đã hoàn thành</option>
                      <option value="uncompleted">Chưa hoàn thành</option>
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5 text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={onlyVerified}
                      onChange={(e) => setOnlyVerified(e.target.checked)}
                    />
                    Chỉ học liệu đã xác thực
                  </label>
                  {canModerate && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-status-warning">
                      <input
                        type="checkbox"
                        checked={includeHidden}
                        onChange={(e) => setIncludeHidden(e.target.checked)}
                      />
                      Hiện cả bài đã ẩn
                    </label>
                  )}
                </div>
              </div>
            </section>

            {loading ? (
              <SkeletonCardGrid count={6} />
            ) : loadError ? (
              <EmptyState
                icon={FlaskConical}
                title="Không thể tải học liệu cộng đồng lúc này"
                description={loadError}
                action={
                  <button type="button" onClick={() => void loadLibrary()} className="btn-accent text-xs">
                    Thử tải lại
                  </button>
                }
              />
            ) : items.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="Chưa có học liệu cộng đồng khớp bộ lọc"
                description="Bạn có thể đóng góp bài giảng mới hoặc chuyển sang Kho Mô phỏng tương tác 2D/3D."
                action={
                  <button
                    type="button"
                    onClick={() => setViewMode('interactive_labs')}
                    className="btn-accent text-xs"
                  >
                    Mở Kho Mô phỏng 2D/3D
                  </button>
                }
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const isOfflineReady = offlineIds.has(item.id) || offlineIds.has(item.slug);
                    const isCompleted = Boolean(
                      item.is_completed ||
                        completedLabIds.has(item.id) ||
                        (item.slug && completedLabIds.has(item.slug))
                    );
                    const isLesson = item.asset_type === 'LESSON';
                    const gVal = item.grade_level || item.grade;
                    return (
                      <div
                        key={item.id}
                        className={`card flex flex-col justify-between p-5 transition-colors hover:border-accent-400 ${
                          item.is_hidden ? 'border-dashed border-amber-400 opacity-70' : ''
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap gap-1.5">
                              <span className={isLesson ? 'badge-accent' : 'badge-neutral'}>
                                {isLesson ? 'Bài giảng' : item.dimension === '3D' ? 'Mô hình 3D' : 'Mô phỏng'}
                              </span>
                              <span className="badge-neutral">{item.subject}</span>
                              {gVal && <span className="badge-neutral">{gVal}</span>}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {isCompleted && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" /> Đã hoàn thành
                                </span>
                              )}
                              {item.is_verified && (
                                <span className="badge-success">
                                  <CheckCircle2 className="h-3 w-3" /> Đã xác thực
                                </span>
                              )}
                            </div>
                          </div>
                          <h3 className="mt-3 text-base font-semibold text-ink">{item.title}</h3>
                          {item.chapter && (
                            <p className="mt-0.5 text-xs font-medium text-accent-600">{item.chapter}</p>
                          )}
                          {item.description && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                              {item.description}
                            </p>
                          )}
                          {isOfflineReady && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-status-success/10 px-2 py-0.5 text-[11px] font-medium text-status-success">
                              <HardDriveDownload className="h-3 w-3" /> Ngoại tuyến
                            </span>
                          )}
                        </div>

                        <div className="mt-4 space-y-2 border-t border-line pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleUpvote(item)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                                  item.upvoted
                                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                                    : 'border-line text-ink-secondary hover:bg-surface-muted'
                                }`}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                                <span className="tabular-nums">{item.upvotes ?? 0}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setFlagTarget(item)}
                                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-status-warning"
                                title="Báo lỗi nội dung"
                              >
                                <Flag className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => void openAsset(item.slug || item.id)}
                              className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
                            >
                              {isLesson ? 'Đọc bài học' : 'Mở mô phỏng'}
                            </button>
                          </div>

                          {canModerate && (
                            <div className="flex flex-wrap items-center gap-1 border-t border-dashed border-line pt-2">
                              <button
                                type="button"
                                onClick={() => void handleVerifyToggle(item)}
                                className="rounded-md bg-surface-muted px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-status-success"
                              >
                                {item.is_verified ? 'Bỏ xác thực' : 'Xác thực'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void openEditModal(item)}
                                className="rounded-md bg-surface-muted px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
                              >
                                <Edit3 className="mr-1 inline h-3 w-3" /> Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleHideToggle(item)}
                                className="rounded-md bg-surface-muted px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-status-warning"
                              >
                                {item.is_hidden ? <Eye className="mr-1 inline h-3 w-3" /> : <EyeOff className="mr-1 inline h-3 w-3" />}
                                {item.is_hidden ? 'Hiện' : 'Ẩn'}
                              </button>
                              {(user?.role === 'ADMIN' || item.can_delete) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAsset(item)}
                                  className="ml-auto rounded-md p-1 text-ink-muted hover:text-status-danger"
                                  title="Xóa học liệu"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {total > 0 && (
                  <PaginationBar
                    page={page}
                    totalPages={totalPages}
                    totalItems={total}
                    limit={limit}
                    onPageChange={setPage}
                    onLimitChange={(next) => {
                      setLimit(next);
                      setPage(1);
                    }}
                    itemLabel="học liệu"
                  />
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Community Viewer Modal */}
      {(activeAsset || loadingAsset) && (
        <div
          className={`${isActiveLesson ? 'print-modal-overlay' : 'no-print'} fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-6`}
          onClick={() => {
            setActiveAsset(null);
            setLoadingAsset(false);
          }}
        >
          <div
            className="print-modal-dialog flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div className="min-w-0 pr-3">
                <h3 className="truncate text-base font-semibold text-ink">
                  {activeAsset?.title || 'Đang tải học liệu...'}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                {isActiveLesson && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" /> In / Lưu PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAsset(null);
                    setLoadingAsset(false);
                  }}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="print-modal-body flex-1 space-y-5 overflow-auto p-4 sm:p-6">
              {activeAsset ? (
                <>
                  {activeAsset.mindmap_tree && (
                    <InteractiveMindmap
                      data={activeAsset.mindmap_tree}
                      title={`Sơ đồ tư duy: ${activeAsset.title}`}
                      height={360}
                    />
                  )}
                  {isActiveLesson ? (
                    <MarkdownRichBlock markdown={activeAsset.content_markdown || ''} />
                  ) : (
                    <VirtualLabSandbox
                      html={activeHtml}
                      title={activeAsset.title}
                      source={activeAsset.is_verified ? 'verified' : 'ai'}
                      loading={loadingAsset}
                      labId={activeAsset.slug || activeAsset.id}
                      subject={activeAsset.subject}
                    />
                  )}
                </>
              ) : (
                <div className="h-[400px] animate-pulse rounded-xl bg-surface-muted" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Flag Modal */}
      {flagTarget && (
        <div
          className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setFlagTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-ink">Báo cáo nội dung cần kiểm tra</h3>
            <p className="mt-1 text-xs text-ink-muted">{flagTarget.title}</p>
            <form onSubmit={(e) => void handleFlagSubmit(e)} className="mt-4 space-y-3">
              <textarea
                className="input min-h-[84px]"
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="Mô tả lỗi công thức, nội dung hoặc hiển thị..."
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setFlagTarget(null)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-primary">
                  Gửi báo cáo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Asset Modal */}
      {showEditor && (
        <div
          className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/55 p-4"
          onClick={() => setShowEditor(false)}
        >
          <div
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">
                {editingItem ? `Chỉnh sửa: ${editingItem.title}` : 'Đóng góp học liệu mới'}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorPreview((p) => !p)}
                  className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs"
                >
                  {editorPreview ? 'Sửa nội dung' : 'Xem trước'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="rounded p-1 text-ink-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveEditor(e)} className="space-y-3">
              <input
                className="input"
                placeholder="Tiêu đề học liệu"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  className="input"
                  value={form.asset_type}
                  onChange={(e) =>
                    setForm({ ...form, asset_type: e.target.value as LibraryAssetType })
                  }
                  disabled={Boolean(editingItem)}
                >
                  <option value="LESSON">Bài giảng / Tài liệu tóm tắt</option>
                  <option value="INTERACTIVE_LAB">Mô phỏng tương tác (HTML5)</option>
                </select>
                <select
                  className="input"
                  value={form.education_level}
                  onChange={(e) => {
                    const lv = e.target.value as EducationLevel;
                    setForm({
                      ...form,
                      education_level: lv,
                      grade_level: GRADE_OPTIONS_BY_LEVEL[lv]?.[0] || '',
                    });
                  }}
                >
                  {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((lv) => (
                    <option key={lv} value={lv}>
                      {EDUCATION_LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </select>
                <select
                  className="input"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                >
                  {SUBJECT_OPTIONS.filter((s) => s !== 'Tất cả').map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="input"
                  placeholder="Khối lớp (vd: Lớp 11)"
                  value={form.grade_level}
                  onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
                />
                <input
                  className="input"
                  placeholder="Chuyên đề / Chương"
                  value={form.chapter}
                  onChange={(e) => setForm({ ...form, chapter: e.target.value })}
                />
              </div>
              <input
                className="input"
                placeholder="Mô tả ngắn"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
              <input
                className="input"
                placeholder="Từ khóa (phân tách bằng dấu phẩy)"
                value={form.keywords}
                onChange={(e) => setForm({ ...form, keywords: e.target.value })}
              />

              {editorPreview ? (
                form.asset_type === 'LESSON' ? (
                  <div className="rounded-xl border border-line p-4">
                    <MarkdownRichBlock markdown={form.content} />
                  </div>
                ) : (
                  <VirtualLabSandbox
                    html={form.content}
                    title={form.title || 'Xem trước'}
                    source="template_fallback"
                  />
                )
              ) : (
                <textarea
                  className="input min-h-[200px] font-mono text-xs"
                  placeholder={
                    form.asset_type === 'LESSON'
                      ? 'Nhập nội dung Markdown có hỗ trợ công thức toán học ($...$, $$...$$)...'
                      : 'Dán mã mô phỏng HTML5 tự chứa...'
                  }
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  required
                />
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowEditor(false)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  {editingItem ? 'Lưu cập nhật' : 'Đăng lên Thư viện'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
