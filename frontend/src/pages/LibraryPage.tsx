import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Atom,
  BookOpen,
  CheckCircle2,
  Cpu,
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
  ShieldCheck,
  TerminalSquare,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { VirtualLabSandbox } from '@/components/VirtualLabSandbox';
import { MarkdownRichBlock } from '@/components/MarkdownRichBlock';
import { SkeletonCardGrid } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api, ApiError } from '@/lib/api';
import {
  deleteCachedLibraryItem,
  getCachedLibraryItem,
  getCachedLibraryItemIds,
  getCachedLibraryManifest,
  getGuestSessionId,
  saveCachedLibraryItem,
  saveLibraryManifest,
} from '@/lib/indexedDb';
import { fuzzySearchLibrary, normalizeVnKeywords } from '@/lib/wasm';
import type { LibraryAssetType, LibraryItem, LibraryManifestItem } from '@/types';

const SUBJECT_FILTERS = ['Tất cả', 'Toán học', 'Vật lí', 'Hóa học', 'Sinh học', 'Tin học', 'Tiếng Anh'];

const LazyAlgoLab = React.lazy(() => import('@/components/labs/AlgorithmStudioLab'));
const LazyMathLab = React.lazy(() => import('@/components/labs/MathInteractiveLab'));
const LazyPhysicsLab = React.lazy(() => import('@/components/labs/PhysicsInteractiveLab'));
const LazyChemLab = React.lazy(() => import('@/components/labs/ChemistryPeriodicLab'));

type StudioKey = 'algo' | 'math' | 'physics' | 'chem' | null;

export function LibraryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canModerate = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  const [manifest, setManifest] = useState<LibraryManifestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [activeStudio, setActiveStudio] = useState<StudioKey>(() => {
    const s = new URLSearchParams(window.location.search).get('studio');
    return s === 'algo' || s === 'math' || s === 'physics' || s === 'chem' ? s : null;
  });

  const [query, setQuery] = useState('');
  const [assetTab, setAssetTab] = useState<'ALL' | LibraryAssetType>('ALL');
  const [subject, setSubject] = useState('Tất cả');
  const [grade, setGrade] = useState('');
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [sortBy, setSortBy] = useState<'recommended' | 'popular' | 'recent'>('recommended');

  const [filteredItems, setFilteredItems] = useState<LibraryManifestItem[]>([]);
  const [elapsedUs, setElapsedUs] = useState<number | null>(null);

  // Viewer modal (supports both INTERACTIVE_LAB & LESSON)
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
    asset_type: 'INTERACTIVE_LAB' as LibraryAssetType,
    subject: 'Vật lí',
    grade_level: '11',
    description: '',
    keywords: '',
    content: '',
  });

  const refreshOfflineIds = useCallback(async () => {
    const ids = await getCachedLibraryItemIds();
    setOfflineIds(ids);
  }, []);

  const loadManifest = useCallback(async () => {
    const cached = await getCachedLibraryManifest();
    if (cached.length > 0 && !includeHidden) {
      setManifest(cached);
      setLoading(false);
    }
    try {
      const endpoint =
        canModerate && includeHidden
          ? '/api/library/manifest?include_hidden=true'
          : '/api/library/manifest';
      const res = await api.get<LibraryManifestItem[] | { items?: LibraryManifestItem[] }>(
        endpoint,
        {
          skipAuth: false,
        }
      );
      const list = Array.isArray(res) ? res : res?.items || [];
      setManifest(list);
      if (!includeHidden) {
        await saveLibraryManifest(list);
      }
    } catch {
      if (cached.length === 0) {
        toast.warning('Không thể kết nối máy chủ để tải thư viện.');
      }
    } finally {
      setLoading(false);
    }
  }, [toast, canModerate, includeHidden]);

  // Escape key closes open modals cleanly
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

  // Flag root when Lesson modal is open so @media print hides background grid and unclamps scroll
  useEffect(() => {
    const printingLessonModal = Boolean(activeAsset && activeAsset.asset_type === 'LESSON');
    document.documentElement.classList.toggle('print-modal-active', printingLessonModal);
    return () => {
      document.documentElement.classList.remove('print-modal-active');
    };
  }, [activeAsset]);

  useEffect(() => {
    loadManifest();
    refreshOfflineIds();
  }, [loadManifest, refreshOfflineIds]);

  // Filter + WASM Vietnamese fuzzy search + sorting
  useEffect(() => {
    let active = true;
    const base = manifest.filter((m) => {
      if (assetTab !== 'ALL' && (m.asset_type || 'INTERACTIVE_LAB') !== assetTab) return false;
      if (onlyVerified && !m.is_verified) return false;
      if (!includeHidden && m.is_hidden) return false;
      return true;
    });

    const subFilter = subject === 'Tất cả' ? '' : subject;
    fuzzySearchLibrary(base as unknown as Array<Record<string, unknown>>, query, subFilter, grade).then((res) => {
      if (!active) return;
      const byId = new Map(base.map((m) => [m.id, m]));
      const ordered = res.results
        .map((hit) => byId.get(hit.id))
        .filter((x): x is LibraryManifestItem => Boolean(x));

      if (!query.trim()) {
        ordered.sort((a, b) => {
          if (sortBy === 'popular') return (b.usage_count ?? 0) - (a.usage_count ?? 0);
          if (sortBy === 'recent') return (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '');
          // recommended: Verified first, then usage + upvotes
          const vDiff = Number(Boolean(b.is_verified)) - Number(Boolean(a.is_verified));
          if (vDiff !== 0) return vDiff;
          return (b.usage_count ?? 0) + (b.upvotes ?? 0) * 2 - ((a.usage_count ?? 0) + (a.upvotes ?? 0) * 2);
        });
      }
      setFilteredItems(ordered);
      setElapsedUs(res.elapsed_us);
    });
    return () => {
      active = false;
    };
  }, [manifest, query, assetTab, subject, grade, onlyVerified, includeHidden, sortBy]);

  const openAsset = useCallback(
    async (idOrSlug: string) => {
      setLoadingAsset(true);
      const cached = await getCachedLibraryItem(idOrSlug);
      if (cached) {
        setActiveAsset(cached);
        setLoadingAsset(false);
      }
      try {
        const res = await api.get<LibraryItem & { item?: LibraryItem }>(`/api/library/${idOrSlug}`, {
          skipAuth: !canModerate,
        });
        const full = res.item || res;
        if (full && (full.html_content || full.lab_html_code || full.content_markdown)) {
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
          toast.error('Không thể tải học liệu (chưa có bản lưu offline).');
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
    if (studio === 'algo' || studio === 'math' || studio === 'physics' || studio === 'chem') {
      setActiveStudio(studio);
    }
    if (slug) {
      openAsset(slug);
      searchParams.delete('open');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, openAsset]);

  // Optimistic Upvote
  const handleUpvote = async (item: LibraryManifestItem) => {
    const prevList = manifest;
    const prevUpvoted = Boolean(item.upvoted);
    const prevCount = item.upvotes ?? 0;
    setManifest((curr) =>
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
      setManifest((curr) => {
        const next = curr.map((m) =>
          m.id === item.id
            ? { ...m, upvotes: res.upvotes ?? m.upvotes, upvoted: res.upvoted ?? m.upvoted }
            : m
        );
        if (!includeHidden) {
          saveLibraryManifest(next).catch(() => {});
        }
        return next;
      });
    } catch {
      setManifest(prevList);
      toast.error('Không thể cập nhật lượt thích. Đã hoàn tác.');
    }
  };

  // Teacher/Admin Moderation: Verify
  const handleVerifyToggle = async (item: LibraryManifestItem) => {
    const prev = manifest;
    const prevActive = activeAsset;
    const nextVal = !item.is_verified;
    setManifest((curr) => curr.map((m) => (m.id === item.id ? { ...m, is_verified: nextVal } : m)));
    if (activeAsset?.id === item.id) {
      setActiveAsset((a) => (a ? { ...a, is_verified: nextVal } : a));
    }
    try {
      await api.post(`/api/library/${item.id}/verify`, { verified: nextVal });
      toast.success(nextVal ? 'Đã xác thực chuẩn kiến thức (Verified)!' : 'Đã gỡ trạng thái xác thực.');
    } catch {
      setManifest(prev);
      setActiveAsset(prevActive);
      toast.error('Không thể thay đổi trạng thái xác thực.');
    }
  };

  // Teacher/Admin Moderation: Hide/Unhide
  const handleHideToggle = async (item: LibraryManifestItem) => {
    const prev = manifest;
    const nextHidden = !item.is_hidden;
    setManifest((curr) => curr.map((m) => (m.id === item.id ? { ...m, is_hidden: nextHidden } : m)));
    try {
      await api.post(`/api/library/${item.id}/hide`, { hidden: nextHidden });
      if (nextHidden) {
        await deleteCachedLibraryItem(item.id);
        refreshOfflineIds();
      }
      toast.success(nextHidden ? 'Đã ẩn học liệu khỏi trang công khai.' : 'Đã hiển thị lại học liệu.');
    } catch {
      setManifest(prev);
      toast.error('Không thể cập nhật trạng thái ẩn/hiện.');
    }
  };

  const openEditModal = async (item: LibraryManifestItem) => {
    let full: LibraryItem = item as LibraryItem;
    try {
      const res = await api.get<LibraryItem & { item?: LibraryItem }>(
        `/api/library/${item.id}?track_usage=false`
      );
      full = res.item || res;
    } catch {
      // keep manifest fallback
    }
    const atype: LibraryAssetType = full.asset_type || 'INTERACTIVE_LAB';
    setEditingItem(full);
    setForm({
      title: full.title || '',
      asset_type: atype,
      subject: full.subject || 'Vật lí',
      grade_level: full.grade_level || full.grade || '11',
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
      asset_type: 'INTERACTIVE_LAB',
      subject: 'Vật lí',
      grade_level: '11',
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
      subject: form.subject,
      grade: form.grade_level.trim(),
      grade_level: form.grade_level.trim(),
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
        if (updated && updated.id && !updated.is_hidden) {
          await saveCachedLibraryItem(updated);
        }
        if (activeAsset?.id === editingItem.id && updated?.id) {
          setActiveAsset(updated);
        }
        toast.success('Đã cập nhật học liệu & làm mới cache!');
      } else {
        await api.post('/api/library', payload);
        toast.success('Đã đăng học liệu mới lên thư viện!');
      }
      setShowEditor(false);
      setEditingItem(null);
      loadManifest();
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
      setManifest((curr) => curr.map((m) => (m.id === flagTarget.id ? { ...m, flag_count: nextCount } : m)));
      toast.success('Đã gửi báo cáo nội dung tới ban kiểm duyệt.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi báo cáo');
    } finally {
      setFlagTarget(null);
      setFlagReason('');
    }
  };

  const handleDeleteAsset = (item: LibraryManifestItem) => {
    const prev = manifest;
    setManifest((curr) => curr.filter((m) => m.id !== item.id));
    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      try {
        await api.delete(`/api/library/${item.id}`);
        await deleteCachedLibraryItem(item.id);
        refreshOfflineIds();
      } catch {
        setManifest(prev);
        toast.error('Xóa thất bại — đã khôi phục lại học liệu.');
      }
    }, 5000);
    toast.info(`Đã xóa "${item.title}"`, {
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          undone = true;
          clearTimeout(timer);
          setManifest(prev);
        },
      },
    });
  };

  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    manifest.forEach((m) => {
      const g = m.grade_level || m.grade;
      if (g) set.add(String(g));
    });
    return Array.from(set).sort();
  }, [manifest]);

  const activeHtml = activeAsset?.lab_html_code || activeAsset?.html_content || '';
  const isActiveLesson = activeAsset?.asset_type === 'LESSON';

  return (
    <Layout>
      <div className="library-page-body space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Thư viện Học liệu & Thí nghiệm ảo
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Kho học liệu <strong>Zero-Token Reuse</strong> — tải tức thì, lưu sẵn IndexedDB dùng <strong>100% offline</strong>.
            </p>
          </div>
          {canModerate && (
            <button type="button" onClick={openCreateModal} className="btn-accent text-xs">
              <Plus className="h-3.5 w-3.5" /> Thêm học liệu mới
            </button>
          )}
        </div>

        {/* Built-in 60FPS Lazy-Loaded Interactive Simulation Studio (v2.5) */}
        <div className="card space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Phòng thí nghiệm số trực quan 60FPS (Lazy-loaded, Zero-network)
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Tính toán thuật toán, công thức Toán–Lý–Hóa trực tiếp trên trình duyệt — không dữ liệu giả.
              </p>
            </div>
            {activeStudio && (
              <button type="button" onClick={() => setActiveStudio(null)} className="btn-secondary px-2.5 py-1 text-xs">
                <X className="h-3.5 w-3.5" /> Thu gọn Lab
              </button>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { key: 'algo' as StudioKey, title: 'Tin học & DP Studio', desc: '0/1 Knapsack, LIS, LCS, Dijkstra, Quick/MergeSort', icon: TerminalSquare, tone: 'text-sky-600 dark:text-sky-400' },
              { key: 'math' as StudioKey, title: 'Toán học Tương tác', desc: 'Đồ thị JSXGraph động & đường tròn lượng giác', icon: LineChart, tone: 'text-violet-600 dark:text-violet-400' },
              { key: 'physics' as StudioKey, title: 'Vật lý 60FPS Canvas', desc: 'Mạch điện Ôm, Dao động lò xo, Thấu kính mỏng', icon: Atom, tone: 'text-emerald-600 dark:text-emerald-400' },
              { key: 'chem' as StudioKey, title: 'Hóa học & Tư duy', desc: 'Bảng tuần hoàn, Mermaid Flowchart, Bảng nháp', icon: FlaskConical, tone: 'text-amber-600 dark:text-amber-400' },
            ].map((s) => {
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
                      : 'border-zinc-200 bg-zinc-50/60 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950/50 dark:hover:border-zinc-700'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${s.tone}`} />
                  <p className="mt-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">{s.title}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">{s.desc}</p>
                </button>
              );
            })}
          </div>
          {activeStudio && (
            <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <Suspense fallback={<div className="rounded-xl border border-zinc-200 p-8 text-center text-xs text-zinc-500 dark:border-zinc-800">Đang nạp mô phỏng tương tác...</div>}>
                {activeStudio === 'algo' && <LazyAlgoLab />}
                {activeStudio === 'math' && <LazyMathLab />}
                {activeStudio === 'physics' && <LazyPhysicsLab />}
                {activeStudio === 'chem' && <LazyChemLab />}
              </Suspense>
            </div>
          )}
        </div>

        {/* Asset Type Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex gap-1">
            {[
              { id: 'ALL' as const, label: 'Tất cả', icon: ShieldCheck },
              { id: 'INTERACTIVE_LAB' as const, label: 'Thí nghiệm tương tác', icon: FlaskConical },
              { id: 'LESSON' as const, label: 'Bài giảng chuẩn', icon: BookOpen },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAssetTab(t.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors sm:text-sm ${
                    assetTab === t.id
                      ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={onlyVerified}
                onChange={(e) => setOnlyVerified(e.target.checked)}
                className="rounded border-zinc-300 text-emerald-600"
              />
              Chỉ bài Verified
            </label>
            {canModerate && (
              <label className="flex cursor-pointer items-center gap-1.5 text-amber-700 dark:text-amber-400">
                <input
                  type="checkbox"
                  checked={includeHidden}
                  onChange={(e) => setIncludeHidden(e.target.checked)}
                  className="rounded border-zinc-300 text-amber-600"
                />
                Hiện cả bài đã ẩn
              </label>
            )}
          </div>
        </div>

        {/* Search + Filters */}
        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                className="input pl-9 pr-20 text-sm"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm không dấu siêu tốc (vd: dinh luat om, parabol, sap xep, con lac)..."
              />
              {elapsedUs !== null && (
                <span className="pointer-events-none absolute right-2.5 top-2 inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
                  <Cpu className="h-2.5 w-2.5" />
                  {elapsedUs < 1000 ? `${elapsedUs}µs` : `${(elapsedUs / 1000).toFixed(1)}ms`}
                </span>
              )}
            </div>
            {availableGrades.length > 0 && (
              <select className="input w-28 text-xs" value={grade} onChange={(e) => setGrade(e.target.value)}>
                <option value="">Mọi lớp</option>
                {availableGrades.map((g) => (
                  <option key={g} value={g}>
                    Lớp {g}
                  </option>
                ))}
              </select>
            )}
            <select
              className="input w-32 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'recommended' | 'popular' | 'recent')}
            >
              <option value="recommended">Đề xuất</option>
              <option value="popular">Phổ biến</option>
              <option value="recent">Mới nhất</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUBJECT_FILTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubject(s)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  subject === s
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/60 dark:text-accent-300'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <SkeletonCardGrid count={6} />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="Không tìm thấy học liệu phù hợp"
            description="Hãy thử từ khóa ngắn hơn hoặc bỏ bộ lọc môn học / lớp."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const isOfflineReady = offlineIds.has(item.id) || offlineIds.has(item.slug);
              const isLesson = item.asset_type === 'LESSON';
              const gVal = item.grade_level || item.grade;

              return (
                <div
                  key={item.id}
                  className={`card flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700 ${
                    item.is_hidden ? 'opacity-65 border-dashed border-amber-400 dark:border-amber-700' : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        <span className={isLesson ? 'badge-accent' : 'badge-neutral'}>
                          {isLesson ? 'Bài giảng' : 'Lab ảo'}
                        </span>
                        <span className="badge-neutral">{item.subject}</span>
                        {gVal && <span className="badge-neutral">Lớp {gVal}</span>}
                      </div>
                      {item.is_verified && (
                        <span className="badge-success" title="Đã xác thực chuẩn kiến thức">
                          <CheckCircle2 className="h-3 w-3" /> Verified
                        </span>
                      )}
                      {canModerate && (item.flag_count ?? 0) > 0 && (
                        <span className="badge-warning" title="Có báo lỗi từ người dùng">
                          <Flag className="h-3 w-3" /> {item.flag_count} báo lỗi
                        </span>
                      )}
                    </div>

                    <h2 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.title}
                      {item.is_hidden && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Đã ẩn
                        </span>
                      )}
                    </h2>
                    {item.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {item.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                      {isOfflineReady && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                          <HardDriveDownload className="h-3 w-3" /> Offline Ready
                        </span>
                      )}
                      {typeof item.usage_count === 'number' && <span>{item.usage_count} lượt dùng</span>}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpvote(item)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                            item.upvoted
                              ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300'
                              : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          <span className="tabular-nums">{item.upvotes ?? 0}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlagTarget(item)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-amber-600 dark:hover:bg-zinc-800"
                          title="Báo lỗi nội dung"
                        >
                          <Flag className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openAsset(item.slug || item.id)}
                        className="btn-accent px-3 py-1.5 text-xs"
                      >
                        {isLesson ? <BookOpen className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
                        {isLesson ? 'Đọc bài giảng' : 'Mở mô phỏng'}
                      </button>
                    </div>

                    {canModerate && (
                      <div className="flex flex-wrap items-center gap-1 border-t border-dashed border-zinc-200 pt-2 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => handleVerifyToggle(item)}
                          className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                            item.is_verified
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-zinc-100 text-zinc-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          <CheckCircle2 className="mr-1 inline h-3 w-3" />
                          {item.is_verified ? 'Bỏ Verified' : 'Xác thực'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="rounded-md bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                        >
                          <Edit3 className="mr-1 inline h-3 w-3" /> Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHideToggle(item)}
                          className="rounded-md bg-zinc-100 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-amber-50 hover:text-amber-700 dark:bg-zinc-800 dark:text-zinc-300"
                        >
                          {item.is_hidden ? <Eye className="mr-1 inline h-3 w-3" /> : <EyeOff className="mr-1 inline h-3 w-3" />}
                          {item.is_hidden ? 'Hiện' : 'Ẩn'}
                        </button>
                        {(user?.role === 'ADMIN' || item.can_delete) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAsset(item)}
                            className="ml-auto rounded-md p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            title="Xóa học liệu"
                            aria-label="Xóa học liệu"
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
            className="print-modal-dialog flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0 pr-3">
                <h3 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {activeAsset?.title || 'Đang tải học liệu...'}
                </h3>
                {activeAsset && (
                  <p className="text-xs text-zinc-500">
                    {activeAsset.subject}
                    {activeAsset.grade_level || activeAsset.grade
                      ? ` • Lớp ${activeAsset.grade_level || activeAsset.grade}`
                      : ''}{' '}
                    • Đã lưu sẵn cho chế độ offline
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {isActiveLesson && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" /> In / Lưu PDF ôn tập
                  </button>
                )}
                {activeAsset && canModerate && (
                  <button
                    type="button"
                    onClick={() => handleVerifyToggle(activeAsset)}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {activeAsset.is_verified ? 'Đã Verified' : 'Xác thực chuẩn kiến thức'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveAsset(null);
                    setLoadingAsset(false);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="print-modal-body flex-1 overflow-auto p-4 sm:p-6">
              {canModerate && activeAsset?.flags && activeAsset.flags.length > 0 && (
                <div className="no-print mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="mb-1 font-semibold">Báo lỗi từ người dùng ({activeAsset.flags.length}):</p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {activeAsset.flags.slice(-5).map((fl, fi) => (
                      <li key={fi}>
                        <strong>{fl.reporter || 'Khách'}:</strong> {fl.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {activeAsset ? (
                isActiveLesson ? (
                  <div>
                    <div className="print-only mb-4 border-b border-zinc-300 pb-2">
                      <h1 className="text-xl font-bold text-black">{activeAsset.title}</h1>
                      <p className="text-xs text-zinc-700">
                        {activeAsset.subject}
                        {activeAsset.grade_level || activeAsset.grade
                          ? ` • Lớp ${activeAsset.grade_level || activeAsset.grade}`
                          : ''}
                        {' '}• MetaLearn AI
                      </p>
                    </div>
                    <MarkdownRichBlock markdown={activeAsset.content_markdown || ''} />
                  </div>
                ) : (
                  <VirtualLabSandbox
                    html={activeHtml}
                    title={activeAsset.title}
                    source={activeAsset.is_verified ? 'verified' : 'ai'}
                    loading={loadingAsset}
                  />
                )
              ) : (
                <div className="h-[420px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Flag Modal */}
      {flagTarget && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setFlagTarget(null)}>
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold">Báo cáo lỗi học liệu</h3>
            <p className="mt-1 text-xs text-zinc-500">{flagTarget.title}</p>
            <form onSubmit={handleFlagSubmit} className="mt-4 space-y-3">
              <textarea
                className="input min-h-[84px]"
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="Mô tả lỗi công thức, thanh trượt hoặc hiển thị..."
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

      {/* Create / Edit Asset Modal (Teacher/Admin) */}
      {showEditor && (
        <div className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/55 p-4" onClick={() => setShowEditor(false)}>
          <div
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editingItem ? `Chỉnh sửa: ${editingItem.title}` : 'Thêm học liệu mới'}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorPreview((p) => !p)}
                  className="btn-secondary px-2.5 py-1 text-xs"
                >
                  {editorPreview ? 'Sửa mã' : 'Xem trước'}
                </button>
                <button type="button" onClick={() => setShowEditor(false)} className="rounded p-1 text-zinc-400">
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
              <div className="grid grid-cols-3 gap-3">
                <select
                  className="input"
                  value={form.asset_type}
                  onChange={(e) => setForm({ ...form, asset_type: e.target.value as LibraryAssetType })}
                  disabled={Boolean(editingItem)}
                >
                  <option value="INTERACTIVE_LAB">Thí nghiệm ảo (HTML5)</option>
                  <option value="LESSON">Bài giảng (Markdown + KaTeX)</option>
                </select>
                <select className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                  {SUBJECT_FILTERS.filter((s) => s !== 'Tất cả').map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Khối lớp (vd: 11)"
                  value={form.grade_level}
                  onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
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
                placeholder="Từ khóa (phân tách bằng dấu phẩy — bỏ trống để tự trích xuất tiếng Việt)"
                value={form.keywords}
                onChange={(e) => setForm({ ...form, keywords: e.target.value })}
              />

              {editorPreview ? (
                form.asset_type === 'LESSON' ? (
                  <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                    <MarkdownRichBlock markdown={form.content} />
                  </div>
                ) : (
                  <VirtualLabSandbox html={form.content} title={form.title || 'Preview'} source="template_fallback" />
                )
              ) : (
                <textarea
                  className="input min-h-[200px] font-mono text-xs"
                  placeholder={
                    form.asset_type === 'LESSON'
                      ? 'Nhập nội dung Markdown có hỗ trợ KaTeX ($...$, $$...$$) và ```mermaid...'
                      : 'Dán mã HTML5 Canvas/SVG tự chứa (không gọi URL ngoài)...'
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
                  {editingItem ? 'Lưu cập nhật' : 'Đăng lên thư viện'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
