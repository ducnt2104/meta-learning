import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Atom,
  BookOpen,
  BookOpenCheck,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  FlaskConical,
  HardDriveDownload,
  LineChart,
  Plus,
  Printer,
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
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, ApiError, getLibraryV2 } from '@/lib/api';
import {
  deleteCachedLibraryItem,
  getCachedLibraryItem,
  getCachedLibraryItemIds,
  getGuestSessionId,
  saveCachedLibraryItem,
} from '@/lib/indexedDb';
import { normalizeVnKeywords } from '@/lib/wasm';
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
    desc: 'Bảng tuần hoàn đủ 118 nguyên tố, Sơ đồ cây & Bảng nháp',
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

export function LibraryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canModerate = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  const [items, setItems] = useState<LibraryManifestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 12;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());

  const [activeStudio, setActiveStudio] = useState<StudioKey>(() => {
    const s = new URLSearchParams(window.location.search).get('studio');
    if (s === '3d' || s === 'algo' || s === 'math' || s === 'physics' || s === 'chem' || s === 'history') {
      return s;
    }
    return '3d';
  });

  // Deep Taxonomy Filters
  const [educationLevel, setEducationLevel] = useState<string>('');
  const [gradeLevel, setGradeLevel] = useState<string>('');
  const [subject, setSubject] = useState<string>('Tất cả');
  const [chapter, setChapter] = useState<string>('');
  const [contentType, setContentType] = useState<string>('');
  const [query, setQuery] = useState('');
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(false);

  // Viewer modal
  const [activeAsset, setActiveAsset] = useState<LibraryItem | null>(null);
  const [loadingAsset, setLoadingAsset] = useState(false);

  // Flag modal
  const [flagTarget, setFlagTarget] = useState<LibraryManifestItem | null>(null);
  const [flagReason, setFlagReason] = useState('');

  // Create / Edit modal (Teacher/Admin)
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
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getLibraryV2({
        education_level: educationLevel || undefined,
        grade_level: gradeLevel || undefined,
        subject: subject === 'Tất cả' ? undefined : subject,
        chapter: chapter.trim() || undefined,
        content_type: contentType || undefined,
        q: query.trim() || undefined,
        page,
        limit,
      });
      const list = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? (res as unknown as LibraryManifestItem[]) : [];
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
  }, [educationLevel, gradeLevel, subject, chapter, contentType, query, page, limit, onlyVerified, includeHidden]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      loadLibrary();
    }, 180);
    return () => window.clearTimeout(t);
  }, [loadLibrary]);

  useEffect(() => {
    refreshOfflineIds();
  }, [refreshOfflineIds]);

  useEffect(() => {
    setPage(1);
  }, [educationLevel, gradeLevel, subject, chapter, contentType, query, onlyVerified, includeHidden]);

  // Escape closes modals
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

  useEffect(() => {
    const printingLessonModal = Boolean(activeAsset && activeAsset.asset_type === 'LESSON');
    document.documentElement.classList.toggle('print-modal-active', printingLessonModal);
    return () => {
      document.documentElement.classList.remove('print-modal-active');
    };
  }, [activeAsset]);

  const openAsset = useCallback(
    async (idOrSlug: string) => {
      setLoadingAsset(true);
      const cached = await getCachedLibraryItem(idOrSlug);
      if (cached) {
        setActiveAsset(cached);
        setLoadingAsset(false);
      }
      try {
        const res = await api.get<LibraryItem & { item?: LibraryItem }>(`/api/library/${encodeURIComponent(idOrSlug)}`, {
          skipAuth: !canModerate,
        });
        const full = res.item || res;
        if (full && (full.html_content || full.lab_html_code || full.content_markdown || full.mindmap_tree)) {
          setActiveAsset(full);
          if (!full.is_hidden) {
            await saveCachedLibraryItem(full);
            refreshOfflineIds();
          }
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          await deleteCachedLibraryItem(idOrSlug);
          refreshOfflineIds();
          setActiveAsset(null);
          toast.error('Học liệu đã bị ẩn hoặc xóa khỏi Thư viện.');
        } else if (!cached) {
          toast.error('Không thể mở học liệu lúc này.');
        }
      } finally {
        setLoadingAsset(false);
      }
    },
    [toast, refreshOfflineIds, canModerate]
  );

  useEffect(() => {
    const slug = searchParams.get('open');
    const studio = searchParams.get('studio');
    if (studio === '3d' || studio === 'algo' || studio === 'math' || studio === 'physics' || studio === 'chem' || studio === 'history') {
      setActiveStudio(studio);
    }
    if (slug) {
      openAsset(slug);
      searchParams.delete('open');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, openAsset]);

  const handleUpvote = async (item: LibraryManifestItem) => {
    const prevList = items;
    const prevUpvoted = Boolean(item.upvoted);
    const prevCount = item.upvotes ?? 0;
    setItems((curr) =>
      curr.map((m) =>
        m.id === item.id
          ? { ...m, upvoted: !prevUpvoted, upvotes: Math.max(0, prevCount + (prevUpvoted ? -1 : 1)) }
          : m
      )
    );
    try {
      const res = await api.post<{ upvotes?: number; upvoted?: boolean }>(`/api/library/${item.id}/upvote`, {
        guest_session_id: getGuestSessionId(),
      });
      setItems((curr) =>
        curr.map((m) =>
          m.id === item.id
            ? { ...m, upvotes: res.upvotes ?? m.upvotes, upvoted: res.upvoted ?? m.upvoted }
            : m
        )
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
    if (activeAsset?.id === item.id) setActiveAsset((a) => (a ? { ...a, is_verified: nextVal } : a));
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
        refreshOfflineIds();
      }
      toast.success(nextHidden ? 'Đã ẩn học liệu khỏi thư viện công khai.' : 'Đã hiển thị lại học liệu.');
    } catch {
      setItems(prev);
      toast.error('Không thể cập nhật trạng thái hiển thị.');
    }
  };

  const openEditModal = async (item: LibraryManifestItem) => {
    let full: LibraryItem = item as LibraryItem;
    try {
      const res = await api.get<LibraryItem & { item?: LibraryItem }>(`/api/library/${item.id}?track_usage=false`);
      full = res.item || res;
    } catch {
      // keep manifest fallback
    }
    const atype: LibraryAssetType = full.asset_type || 'LESSON';
    setEditingItem(full);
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
    setEditorPreview(false);
    setShowEditor(true);
  };

  const openCreateModal = () => {
    setEditingItem(null);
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
    setEditorPreview(false);
    setShowEditor(true);
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKeywords = form.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const norm = await normalizeVnKeywords(`${form.title} ${form.subject} ${rawKeywords.join(' ')}`);
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      asset_type: form.asset_type,
      education_level: form.education_level,
      subject: form.subject,
      grade: form.grade_level.trim(),
      grade_level: form.grade_level.trim(),
      chapter: form.chapter.trim(),
      description: form.description.trim(),
      keywords: rawKeywords.length > 0 ? rawKeywords : norm.keywords,
    };
    if (form.asset_type === 'LESSON') {
      payload.content_markdown = form.content;
    } else {
      payload.html_content = form.content;
      payload.lab_html_code = form.content;
    }

    try {
      if (editingItem) {
        const updated = await api.patch<LibraryItem>(`/api/library/${editingItem.id}`, payload);
        await deleteCachedLibraryItem(editingItem.id);
        if (updated?.id && !updated.is_hidden) await saveCachedLibraryItem(updated);
        if (activeAsset?.id === editingItem.id && updated?.id) setActiveAsset(updated);
        toast.success('Đã cập nhật học liệu thành công!');
      } else {
        await api.post('/api/library', payload);
        toast.success('Đã đăng học liệu mới lên Thư viện!');
      }
      setShowEditor(false);
      setEditingItem(null);
      loadLibrary();
      refreshOfflineIds();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lưu học liệu');
    }
  };

  const handleFlagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagTarget) return;
    try {
      const res = await api.post<{ flag_count?: number }>(`/api/library/${flagTarget.id}/flag`, {
        reason: flagReason.trim() || 'Nội dung cần kiểm tra lại',
        guest_session_id: getGuestSessionId(),
      });
      const nextCount = typeof res?.flag_count === 'number' ? res.flag_count : (flagTarget.flag_count ?? 0) + 1;
      setItems((curr) => curr.map((m) => (m.id === flagTarget.id ? { ...m, flag_count: nextCount } : m)));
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
        refreshOfflineIds();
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
  const isActiveLesson = activeAsset?.asset_type === 'LESSON' || Boolean(activeAsset?.content_markdown && !activeHtml);

  const hasActiveFilters = Boolean(
    educationLevel || gradeLevel || subject !== 'Tất cả' || chapter.trim() || contentType || query.trim() || onlyVerified
  );

  return (
    <Layout>
      <div className="library-page-body space-y-6">
        {/* Top Sub-tabs matching 5-item Sidebar */}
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

          {canModerate && (
            <button type="button" onClick={openCreateModal} className="btn-accent text-xs">
              <Plus className="h-3.5 w-3.5" /> Đóng góp học liệu
            </button>
          )}
        </div>

        {/* Page Title */}
        <div>
          <h1 className="text-2xl font-bold text-ink">Thư viện Tri thức 2D / 3D</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Khám phá mô hình 3D xoay trực tiếp, thí nghiệm mô phỏng 2D và kho học liệu theo từng cấp học, khối lớp.
          </p>
        </div>

        {/* Built-in 3D & 2D Interactive Studios */}
        <section data-tour-id="library-3d-studio" className="card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">Không gian Mô phỏng Trực quan 3D & 2D</h2>
              <p className="text-xs text-ink-muted">
                Chọn một phòng mô phỏng để xoay hình 3D, kéo thanh trượt tham số hoặc tra cứu bảng tuần hoàn 118 nguyên tố.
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
                    <span className={s.badge === '3D' ? 'badge-accent' : 'badge-neutral'}>{s.badge}</span>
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

        {/* Deep Taxonomy Filter Tree */}
        <section className="card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Kho Học liệu Cộng đồng theo Phân loại</h2>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setEducationLevel('');
                  setGradeLevel('');
                  setSubject('Tất cả');
                  setChapter('');
                  setContentType('');
                  setQuery('');
                  setOnlyVerified(false);
                }}
                className="text-xs font-medium text-accent-600 hover:underline"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>

          {/* Step 1: Education Level Pills */}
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

          {/* Step 2: Grade, Subject, Chapter, Content Type, Search */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                className="input pl-9 text-sm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bài giảng, chuyên đề, mô hình..."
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
            <input
              className="input max-w-xs py-1.5 text-xs"
              placeholder="Lọc theo chuyên đề / chương..."
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
            />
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

        {/* Results Grid */}
        {loading ? (
          <SkeletonCardGrid count={6} />
        ) : loadError ? (
          <EmptyState
            icon={FlaskConical}
            title="Không thể tải học liệu lúc này"
            description={loadError}
            action={
              <button type="button" onClick={loadLibrary} className="btn-accent text-xs">
                Thử tải lại
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Chưa có học liệu cộng đồng khớp bộ lọc"
            description="Bạn có thể tạo lộ trình học AI mới để tự động đóng góp kiến thức chất lượng vào thư viện, hoặc trải nghiệm các mô hình 3D & 2D ở phía trên."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/learn" className="btn-accent text-xs">
                  <Sparkles className="h-3.5 w-3.5" /> Tạo lộ trình học AI
                </Link>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setEducationLevel('');
                      setGradeLevel('');
                      setSubject('Tất cả');
                      setChapter('');
                      setContentType('');
                      setQuery('');
                    }}
                    className="btn-secondary text-xs"
                  >
                    Xem toàn bộ thư viện
                  </button>
                )}
              </div>
            }
          />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const isOfflineReady = offlineIds.has(item.id) || offlineIds.has(item.slug);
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
                        {item.is_verified && (
                          <span className="badge-success" title="Đã xác thực chuẩn kiến thức">
                            <CheckCircle2 className="h-3 w-3" /> Đã xác thực
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-base font-semibold text-ink">
                        {item.title}
                        {item.is_hidden && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            Đã ẩn
                          </span>
                        )}
                      </h3>
                      {item.chapter && <p className="mt-0.5 text-xs font-medium text-accent-600">{item.chapter}</p>}
                      {item.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        {isOfflineReady && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <HardDriveDownload className="h-3 w-3" /> Đã lưu ngoại tuyến
                          </span>
                        )}
                        {typeof item.usage_count === 'number' && <span>{item.usage_count} lượt học</span>}
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-line pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUpvote(item)}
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
                          onClick={() => openAsset(item.slug || item.id)}
                          className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
                        >
                          {isLesson ? <BookOpen className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
                          {isLesson ? 'Đọc bài học' : 'Mở mô phỏng'}
                        </button>
                      </div>

                      {canModerate && (
                        <div className="flex flex-wrap items-center gap-1 border-t border-dashed border-line pt-2">
                          <button
                            type="button"
                            onClick={() => handleVerifyToggle(item)}
                            className="rounded-md bg-surface-muted px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-status-success"
                          >
                            <CheckCircle2 className="mr-1 inline h-3 w-3" />
                            {item.is_verified ? 'Bỏ xác thực' : 'Xác thực'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-md bg-surface-muted px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
                          >
                            <Edit3 className="mr-1 inline h-3 w-3" /> Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHideToggle(item)}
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

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-ink-muted">
                <span>
                  Trang {page}/{totalPages} ({total} học liệu)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Trước
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-secondary min-h-[34px] px-2.5 text-xs"
                  >
                    Sau <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Viewer Modal */}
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
                {activeAsset && (
                  <p className="text-xs text-ink-muted">
                    {activeAsset.subject}
                    {activeAsset.grade_level || activeAsset.grade
                      ? ` • ${activeAsset.grade_level || activeAsset.grade}`
                      : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {isActiveLesson && (
                  <button type="button" onClick={() => window.print()} className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs">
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
                    <InteractiveMindmap data={activeAsset.mindmap_tree} title={`Sơ đồ tư duy: ${activeAsset.title}`} height={360} />
                  )}
                  {isActiveLesson ? (
                    <MarkdownRichBlock markdown={activeAsset.content_markdown || ''} />
                  ) : (
                    <VirtualLabSandbox
                      html={activeHtml}
                      title={activeAsset.title}
                      source={activeAsset.is_verified ? 'verified' : 'ai'}
                      loading={loadingAsset}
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
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setFlagTarget(null)}>
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-ink">Báo cáo nội dung cần kiểm tra</h3>
            <p className="mt-1 text-xs text-ink-muted">{flagTarget.title}</p>
            <form onSubmit={handleFlagSubmit} className="mt-4 space-y-3">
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
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/55 p-4" onClick={() => setShowEditor(false)}>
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
                <button type="button" onClick={() => setShowEditor(false)} className="rounded p-1 text-ink-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveEditor} className="space-y-3">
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
                  onChange={(e) => setForm({ ...form, asset_type: e.target.value as LibraryAssetType })}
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
                    setForm({ ...form, education_level: lv, grade_level: GRADE_OPTIONS_BY_LEVEL[lv]?.[0] || '' });
                  }}
                >
                  {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((lv) => (
                    <option key={lv} value={lv}>
                      {EDUCATION_LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </select>
                <select className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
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
                  <VirtualLabSandbox html={form.content} title={form.title || 'Xem trước'} source="template_fallback" />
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
