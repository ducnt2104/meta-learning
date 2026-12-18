import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  Flag,
  FlaskConical,
  HardDriveDownload,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { VirtualLabSandbox } from '@/components/VirtualLabSandbox';
import { SkeletonCardGrid } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import {
  deleteCachedLibraryItem,
  getCachedLibraryItem,
  getCachedLibraryItemIds,
  getCachedLibraryManifest,
  getGuestSessionId,
  saveCachedLibraryItem,
  saveLibraryManifest,
} from '@/lib/indexedDb';
import { fuzzySearchLibrary } from '@/lib/wasm';
import type { LibraryItem, LibraryManifestItem } from '@/types';

const SUBJECT_FILTERS = ['Tất cả', 'Vật lí', 'Toán học', 'Hóa học', 'Tin học'];

export function LibraryPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canAuthor = user?.role === 'TEACHER' || user?.role === 'ADMIN';

  const [manifest, setManifest] = useState<LibraryManifestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());

  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('Tất cả');
  const [grade, setGrade] = useState('');
  const [filteredItems, setFilteredItems] = useState<LibraryManifestItem[]>([]);
  const [elapsedUs, setElapsedUs] = useState<number | null>(null);

  // Opened Lab modal
  const [activeLab, setActiveLab] = useState<LibraryItem | null>(null);
  const [loadingLab, setLoadingLab] = useState(false);

  // Flag modal
  const [flagTarget, setFlagTarget] = useState<LibraryManifestItem | null>(null);
  const [flagReason, setFlagReason] = useState('');

  // Create modal (Teacher/Admin)
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    subject: 'Vật lí',
    grade: '11',
    description: '',
    keywords: '',
    html_content: '',
  });

  const refreshOfflineIds = useCallback(async () => {
    const ids = await getCachedLibraryItemIds();
    setOfflineIds(ids);
  }, []);

  // Instant 0ms load from IndexedDB + background refresh from API
  const loadManifest = useCallback(async () => {
    const cached = await getCachedLibraryManifest();
    if (cached.length > 0) {
      setManifest(cached);
      setLoading(false);
    }
    try {
      const res = await api.get<LibraryManifestItem[] | { items?: LibraryManifestItem[] }>('/api/library/manifest', {
        skipAuth: true,
      });
      const list = Array.isArray(res) ? res : res?.items || [];
      setManifest(list);
      await saveLibraryManifest(list);
    } catch {
      if (cached.length === 0) {
        toast.warning('Không thể kết nối máy chủ để tải thư viện Lab ảo.');
      }
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadManifest();
    refreshOfflineIds();
  }, [loadManifest, refreshOfflineIds]);

  // Zero-latency Vietnamese fuzzy search via WASM Web Worker
  useEffect(() => {
    let active = true;
    const subFilter = subject === 'Tất cả' ? '' : subject;
    fuzzySearchLibrary(
      manifest as unknown as Array<Record<string, unknown>>,
      query,
      subFilter,
      grade
    ).then((res) => {
      if (!active) return;
      const byId = new Map(manifest.map((m) => [m.id, m]));
      const ordered = res.results
        .map((hit) => byId.get(hit.id))
        .filter((x): x is LibraryManifestItem => Boolean(x));
      setFilteredItems(ordered);
      setElapsedUs(res.elapsed_us);
    });
    return () => {
      active = false;
    };
  }, [manifest, query, subject, grade]);

  const openLab = useCallback(
    async (idOrSlug: string) => {
      setLoadingLab(true);
      const cached = await getCachedLibraryItem(idOrSlug);
      if (cached) {
        setActiveLab(cached);
        setLoadingLab(false);
      }
      try {
        const res = await api.get<LibraryItem & { item?: LibraryItem }>(`/api/library/${idOrSlug}`, {
          skipAuth: true,
        });
        const full = res.item || res;
        if (full && full.html_content) {
          setActiveLab(full);
          await saveCachedLibraryItem(full);
          refreshOfflineIds();
        }
      } catch {
        if (!cached) {
          toast.error('Không thể tải thí nghiệm (chưa có bản lưu offline).');
        }
      } finally {
        setLoadingLab(false);
      }
    },
    [toast, refreshOfflineIds]
  );

  // Support deep link from Command Palette: /library?open=slug
  useEffect(() => {
    const slug = searchParams.get('open');
    if (slug) {
      openLab(slug);
      searchParams.delete('open');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, openLab]);

  // Optimistic Upvote with clean rollback
  const handleUpvote = async (item: LibraryManifestItem) => {
    const prevList = manifest;
    const prevUpvoted = Boolean(item.upvoted);
    const prevCount = item.upvotes ?? 0;

    setManifest((curr) =>
      curr.map((m) =>
        m.id === item.id
          ? {
              ...m,
              upvoted: !prevUpvoted,
              upvotes: Math.max(0, prevCount + (prevUpvoted ? -1 : 1)),
            }
          : m
      )
    );

    try {
      const res = await api.post<{ id?: string; upvotes?: number; upvoted?: boolean }>(
        `/api/library/${item.id}/upvote`,
        { guest_session_id: getGuestSessionId() }
      );
      setManifest((curr) =>
        curr.map((m) =>
          m.id === item.id
            ? {
                ...m,
                upvotes: res.upvotes ?? m.upvotes,
                upvoted: res.upvoted ?? m.upvoted,
              }
            : m
        )
      );
    } catch {
      setManifest(prevList);
      toast.error('Không thể cập nhật lượt thích. Đã hoàn tác.');
    }
  };

  const handleFlagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagTarget) return;
    try {
      await api.post(`/api/library/${flagTarget.id}/flag`, {
        reason: flagReason.trim() || 'Nội dung cần kiểm tra lại',
        guest_session_id: getGuestSessionId(),
      });
      toast.success('Đã gửi báo cáo nội dung tới ban kiểm duyệt.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi báo cáo');
    } finally {
      setFlagTarget(null);
      setFlagReason('');
    }
  };

  const handleCreateLab = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/library', {
        title: form.title.trim(),
        subject: form.subject,
        grade: form.grade.trim(),
        description: form.description.trim(),
        keywords: form.keywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        html_content: form.html_content,
      });
      toast.success('Đã thêm mô phỏng mới vào thư viện!');
      setShowCreate(false);
      setForm({ title: '', subject: 'Vật lí', grade: '11', description: '', keywords: '', html_content: '' });
      loadManifest();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo mô phỏng');
    }
  };

  const handleDeleteLab = (item: LibraryManifestItem) => {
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
        toast.error('Xóa thất bại — đã khôi phục lại mô phỏng.');
      }
    }, 5000);

    toast.info(`Đã ẩn "${item.title}"`, {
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
      if (m.grade) set.add(String(m.grade));
    });
    return Array.from(set).sort();
  }, [manifest]);

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Thư viện Thí nghiệm ảo Tương tác
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Mở một lần để lưu sẵn vào IndexedDB và chạy mượt mà <strong>100% offline</strong> trong khung sandbox cô lập.
            </p>
          </div>
          {canAuthor && (
            <button type="button" onClick={() => setShowCreate(true)} className="btn-accent text-xs">
              <Plus className="h-3.5 w-3.5" /> Thêm Lab mới
            </button>
          )}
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
              <select
                className="input w-32 text-xs"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
              >
                <option value="">Tất cả lớp</option>
                {availableGrades.map((g) => (
                  <option key={g} value={g}>
                    Lớp {g}
                  </option>
                ))}
              </select>
            )}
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
            title="Không tìm thấy mô phỏng phù hợp"
            description="Hãy thử từ khóa ngắn hơn hoặc bỏ bộ lọc môn học / lớp."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const isOfflineReady = offlineIds.has(item.id) || offlineIds.has(item.slug);
              return (
                <div key={item.id} className="card flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="badge-neutral">{item.subject}</span>
                        {item.grade && <span className="badge-neutral">Lớp {item.grade}</span>}
                      </div>
                      {item.is_verified && (
                        <span className="badge-success" title="Đã kiểm duyệt an toàn & chính xác">
                          <CheckCircle2 className="h-3 w-3" /> Verified
                        </span>
                      )}
                    </div>

                    <h2 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">{item.title}</h2>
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
                      {typeof item.usage_count === 'number' && <span>{item.usage_count} lượt mở</span>}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleUpvote(item)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          item.upvoted
                            ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300'
                            : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span className="tabular-nums">{item.upvotes ?? 0}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlagTarget(item)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-amber-600 dark:hover:bg-zinc-800"
                        title="Báo lỗi mô phỏng"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                      {canAuthor && (user?.role === 'ADMIN' || user?.id === item.creator_id || user?.id === item.created_by) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLab(item)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="Xóa mô phỏng"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <button type="button" onClick={() => openLab(item.slug || item.id)} className="btn-accent px-3 py-1.5 text-xs">
                      <FlaskConical className="h-3.5 w-3.5" />
                      Mở mô phỏng
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Lab Sandbox Modal */}
      {(activeLab || loadingLab) && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/65 p-3 sm:p-6"
          onClick={() => {
            setActiveLab(null);
            setLoadingLab(false);
          }}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0 pr-3">
                <h3 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {activeLab?.title || 'Đang tải mô phỏng...'}
                </h3>
                {activeLab && (
                  <p className="text-xs text-zinc-500">
                    {activeLab.subject}
                    {activeLab.grade ? ` • Lớp ${activeLab.grade}` : ''} • Đã lưu sẵn cho chế độ offline
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveLab(null);
                  setLoadingLab(false);
                }}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-3 sm:p-4">
              {activeLab ? (
                <VirtualLabSandbox
                  html={activeLab.html_content}
                  title={activeLab.title}
                  source={activeLab.is_verified ? 'template_fallback' : 'ai'}
                  loading={loadingLab}
                />
              ) : (
                <div className="h-[420px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Flag Modal */}
      {flagTarget && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setFlagTarget(null)}>
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold">Báo cáo lỗi mô phỏng</h3>
            <p className="mt-1 text-xs text-zinc-500">{flagTarget.title}</p>
            <form onSubmit={handleFlagSubmit} className="mt-4 space-y-3">
              <textarea
                className="input min-h-[84px]"
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="Mô tả lỗi công thức, thanh trượt hoặc hiển thị trên thiết bị của bạn..."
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

      {/* Create Lab Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setShowCreate(false)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-base font-semibold">Thêm thí nghiệm ảo vào thư viện</h3>
            <form onSubmit={handleCreateLab} className="space-y-3">
              <input className="input" placeholder="Tiêu đề mô phỏng" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <select className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}>
                  <option>Vật lí</option>
                  <option>Toán học</option>
                  <option>Hóa học</option>
                  <option>Tin học</option>
                </select>
                <input className="input" placeholder="Khối lớp (vd: 11)" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} />
              </div>
              <input className="input" placeholder="Mô tả ngắn" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <input className="input" placeholder="Từ khóa (phân tách bằng dấu phẩy)" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
              <textarea
                className="input min-h-[160px] font-mono text-xs"
                placeholder="Dán mã HTML5 Canvas/SVG tự chứa (không gọi URL ngoài)..."
                value={form.html_content}
                onChange={(e) => setForm({ ...form, html_content: e.target.value })}
                required
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Lưu mô phỏng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
