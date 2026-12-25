import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FilePlus2,
  Files,
  Globe,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { ExamVariantExportModal } from '@/components/exams/ExamVariantExportModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import {
  api,
  duplicateExam,
  getMyExamsStudio,
  restoreExam,
  softDeleteExam,
  updateExamVisibility,
} from '@/lib/api';
import {
  examVisibilityLabel,
  normalizeExamVisibility,
  removeExamFromList,
} from '@/lib/examStudioHelpers';
import { formatDateTime, formatScore } from '@/lib/format';
import type {
  CanonicalExamVisibility,
  ExamAnalytics,
  MyExamStudioItem,
} from '@/types';

const SUBJECT_OPTIONS = [
  '',
  'Toán học',
  'Vật lí',
  'Hóa học',
  'Sinh học',
  'Tin học',
  'Ngữ văn',
  'Tiếng Anh',
  'Lịch sử',
  'Địa lí',
];

interface ManagedClassSummary {
  id: string;
  name: string;
  subject?: string;
  teacher_id?: string;
  co_teacher_ids?: string[];
}

export function MyExamStudioTab() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [status, setStatus] = useState<'active' | 'trash'>('active');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [query, setQuery] = useState(() => initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(() => initialQuery.trim());

  useEffect(() => {
    const urlQ = searchParams.get('q') || '';
    if (urlQ) {
      setQuery(urlQ);
      setDebouncedQuery(urlQ.trim());
    }
  }, [searchParams]);
  const [subject, setSubject] = useState('');
  const [visibility, setVisibility] = useState('');
  const [sort, setSort] = useState<
    'updated_desc' | 'created_desc' | 'attempts_desc' | 'title_asc'
  >('updated_desc');

  const [items, setItems] = useState<MyExamStudioItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Share / Visibility modal
  const [shareTarget, setShareTarget] = useState<MyExamStudioItem | null>(null);
  const [shareVis, setShareVis] = useState<CanonicalExamVisibility>('PRIVATE');
  const [sharePublished, setSharePublished] = useState(true);
  const [shareClassIds, setShareClassIds] = useState<string[]>([]);
  const [managedClasses, setManagedClasses] = useState<ManagedClassSummary[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [savingShare, setSavingShare] = useState(false);

  // Quick Stats modal
  const [statsTarget, setStatsTarget] = useState<MyExamStudioItem | null>(null);
  const [statsData, setStatsData] = useState<ExamAnalytics | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // 4-8 Code Shuffled Print Export modal
  const [variantTarget, setVariantTarget] = useState<MyExamStudioItem | null>(null);

  // Delete / Permanent delete modal (zero native confirm!)
  const [deleteTarget, setDeleteTarget] = useState<{
    exam: MyExamStudioItem;
    permanent: boolean;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pagination = usePagination({
    totalItems: total,
    defaultLimit: 12,
    isLoading: loading,
    syncUrl: true,
    pageParam: 'page',
    limitParam: 'limit',
  });

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 260);
    return () => window.clearTimeout(t);
  }, [query]);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getMyExamsStudio({
        q: debouncedQuery || undefined,
        subject: subject || undefined,
        visibility: visibility || undefined,
        status,
        sort,
        page: pagination.page,
        limit: pagination.limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách đề bạn đã tạo.');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    debouncedQuery,
    subject,
    visibility,
    status,
    sort,
    pagination.page,
    pagination.limit,
    toast,
  ]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const openShareModal = async (exam: MyExamStudioItem) => {
    setShareTarget(exam);
    setShareVis(normalizeExamVisibility(exam.visibility));
    setSharePublished(exam.is_published);
    setShareClassIds(Array.isArray(exam.class_ids) ? exam.class_ids : []);
    if (managedClasses.length === 0) {
      setLoadingClasses(true);
      try {
        const list = await api.get<ManagedClassSummary[]>('/api/classes');
        const safe = Array.isArray(list) ? list : [];
        const mine = safe.filter(
          (c) =>
            user?.role === 'ADMIN' ||
            c.teacher_id === user?.id ||
            (Array.isArray(c.co_teacher_ids) && user?.id && c.co_teacher_ids.includes(user.id))
        );
        setManagedClasses(mine);
      } catch {
        setManagedClasses([]);
      } finally {
        setLoadingClasses(false);
      }
    }
  };

  const handleSaveShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareTarget) return;
    setSavingShare(true);
    try {
      await updateExamVisibility(shareTarget.id, {
        visibility: shareVis,
        class_ids: shareVis === 'CLASS_ASSIGNED' ? shareClassIds : [],
        is_published: sharePublished,
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === shareTarget.id
            ? {
                ...it,
                visibility: shareVis,
                class_ids: shareVis === 'CLASS_ASSIGNED' ? shareClassIds : [],
                is_published: sharePublished,
              }
            : it
        )
      );
      toast.success('Đã cập nhật chế độ chia sẻ đề thi!');
      setShareTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật chế độ chia sẻ.');
    } finally {
      setSavingShare(false);
    }
  };

  const handleDuplicate = async (exam: MyExamStudioItem) => {
    setBusyId(exam.id);
    try {
      await duplicateExam(exam.id);
      toast.success(`Đã nhân bản đề "${exam.title}"!`);
      await loadExams();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhân bản đề thi.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyShare = async (exam: MyExamStudioItem) => {
    const shareUrl = `${window.location.origin}/exam/${encodeURIComponent(exam.code)}`;
    const text = `Mã đề: ${exam.code} | Link làm bài: ${shareUrl}`;
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      setCopiedId(exam.id);
      toast.success(`Đã sao chép mã đề ${exam.code} và đường dẫn chia sẻ!`);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === exam.id ? null : cur));
      }, 1800);
    } catch {
      toast.error(`Không thể sao chép tự động. Mã đề của bạn là: ${exam.code}`);
    }
  };

  const openQuickStats = async (exam: MyExamStudioItem) => {
    setStatsTarget(exam);
    setStatsData(null);
    setLoadingStats(true);
    try {
      const res = await api.get<ExamAnalytics>(`/api/exams/${encodeURIComponent(exam.id)}/analytics`);
      setStatsData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được thống kê nhanh.');
    } finally {
      setLoadingStats(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await softDeleteExam(deleteTarget.exam.id, deleteTarget.permanent);
      setItems((prev) => removeExamFromList(prev, deleteTarget.exam.id));
      setTotal((t) => Math.max(0, t - 1));
      toast.success(
        deleteTarget.permanent
          ? `Đã xóa vĩnh viễn đề "${deleteTarget.exam.title}".`
          : `Đã chuyển đề "${deleteTarget.exam.title}" vào Thùng rác.`
      );
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xóa đề thi lúc này.');
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (exam: MyExamStudioItem) => {
    setBusyId(exam.id);
    try {
      await restoreExam(exam.id);
      setItems((prev) => removeExamFromList(prev, exam.id));
      setTotal((t) => Math.max(0, t - 1));
      toast.success(`Đã khôi phục đề "${exam.title}" về danh sách hoạt động!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể khôi phục đề thi.');
    } finally {
      setBusyId(null);
    }
  };

  const renderVisBadge = (vis: string) => {
    const norm = normalizeExamVisibility(vis);
    if (norm === 'PUBLIC_COMMUNITY') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          <Globe className="h-3 w-3" /> Công khai
        </span>
      );
    }
    if (norm === 'LINK_ONLY') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
          <Link2 className="h-3 w-3" /> Chỉ có link
        </span>
      );
    }
    if (norm === 'CLASS_ASSIGNED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
          <Users className="h-3 w-3" /> Gán vào lớp
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
        <Lock className="h-3 w-3" /> {examVisibilityLabel(vis)}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-surface-muted p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setStatus('active');
                pagination.setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                status === 'active'
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Đang hoạt động
            </button>
            <button
              type="button"
              onClick={() => {
                setStatus('trash');
                pagination.setPage(1);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition-colors ${
                status === 'trash'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" /> Thùng rác
            </button>
          </div>

          <div className="flex gap-1 rounded-xl border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`rounded-lg p-1.5 ${
                viewMode === 'grid'
                  ? 'bg-accent-600 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
              title="Dạng lưới"
              aria-label="Hiển thị dạng lưới"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`rounded-lg p-1.5 ${
                viewMode === 'table'
                  ? 'bg-accent-600 text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
              title="Dạng bảng"
              aria-label="Hiển thị dạng bảng"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <Link to="/exams/new" className="btn-accent min-h-[38px] px-4 text-xs font-semibold">
          <FilePlus2 className="h-4 w-4" /> Tạo đề mới
        </Link>
      </div>

      {/* Filters */}
      <div className="card grid gap-2.5 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            type="text"
            className="input py-1.5 pl-8 text-xs"
            placeholder="Tìm đề của bạn theo tên hoặc mã..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              pagination.setPage(1);
            }}
          />
        </div>

        <select
          className="input py-1.5 text-xs"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            pagination.setPage(1);
          }}
          aria-label="Lọc môn học"
        >
          {SUBJECT_OPTIONS.map((s) => (
            <option key={s || 'all'} value={s}>
              {s || 'Tất cả môn học'}
            </option>
          ))}
        </select>

        <select
          className="input py-1.5 text-xs"
          value={visibility}
          onChange={(e) => {
            setVisibility(e.target.value);
            pagination.setPage(1);
          }}
          aria-label="Lọc chế độ chia sẻ"
        >
          <option value="">Mọi chế độ chia sẻ</option>
          <option value="PUBLIC_COMMUNITY">Công khai</option>
          <option value="LINK_ONLY">Chỉ có link</option>
          <option value="CLASS_ASSIGNED">Gán vào lớp</option>
          <option value="PRIVATE">Riêng tư</option>
        </select>

        <select
          className="input py-1.5 text-xs"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as typeof sort);
            pagination.setPage(1);
          }}
          aria-label="Sắp xếp"
        >
          <option value="updated_desc">Mới cập nhật</option>
          <option value="created_desc">Mới tạo</option>
          <option value="attempts_desc">Nhiều lượt làm nhất</option>
          <option value="title_asc">Tên A → Z</option>
        </select>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="card h-48 animate-pulse bg-surface-muted/40 p-4" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={status === 'trash' ? Trash2 : FilePlus2}
          title={
            status === 'trash'
              ? 'Thùng rác đang trống'
              : 'Bạn chưa có đề thi nào trong Studio'
          }
          description={
            status === 'trash'
              ? 'Các đề thi bị xóa mềm sẽ nằm tại đây để bạn có thể khôi phục bất cứ lúc nào.'
              : 'Bấm "Tạo đề mới" để nhập từ Word/PDF/Excel hoặc soạn thảo trực tiếp đề thi của riêng bạn.'
          }
          action={
            status === 'active' ? (
              <Link to="/exams/new" className="btn-accent text-xs">
                <FilePlus2 className="h-3.5 w-3.5" /> Tạo đề mới ngay
              </Link>
            ) : undefined
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((exam) => {
            const busy = busyId === exam.id;
            return (
              <article
                key={exam.id}
                className="card flex flex-col justify-between gap-3 p-4 text-xs"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    {renderVisBadge(exam.visibility)}
                    <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                      {exam.code}
                    </span>
                  </div>

                  <h3 className="line-clamp-2 text-sm font-bold text-ink">{exam.title}</h3>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                    {exam.subject && <span>{exam.subject}</span>}
                    {exam.grade && <span>· {exam.grade}</span>}
                    <span>· {exam.question_count} câu</span>
                    <span>· {exam.duration_minutes}p</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-muted/35 p-2.5 text-[11px]">
                    <div>
                      <span className="text-ink-muted">Lượt làm</span>
                      <p className="font-mono text-sm font-bold text-ink">{exam.attempts_count}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Điểm TB</span>
                      <p className="font-mono text-sm font-bold text-accent-600">
                        {exam.avg_score !== null && exam.avg_score !== undefined
                          ? formatScore(exam.avg_score)
                          : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {status === 'active' ? (
                  <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
                    <Link
                      to={`/exams/${encodeURIComponent(exam.id)}/edit`}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                    >
                      <Edit3 className="h-3 w-3" /> Sửa
                    </Link>
                    <button
                      type="button"
                      onClick={() => void openShareModal(exam)}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                    >
                      <Share2 className="h-3 w-3" /> Chia sẻ
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyShare(exam)}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                      title="Sao chép mã đề & link"
                    >
                      {copiedId === exam.id ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => void openQuickStats(exam)}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                    >
                      <BarChart3 className="h-3 w-3" /> Thống kê
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariantTarget(exam)}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                      title="Trộn 4–8 mã đề và in đen-trắng"
                    >
                      <Shuffle className="h-3 w-3" /> Trộn mã & In đề
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDuplicate(exam)}
                      className="btn-secondary min-h-[30px] px-2.5 py-1 text-[11px]"
                      title="Nhân bản đề"
                    >
                      <Files className="h-3 w-3" /> Nhân bản
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ exam, permanent: false })}
                      className="btn-secondary min-h-[30px] px-2 py-1 text-[11px] text-status-danger"
                      title="Chuyển vào Thùng rác"
                      aria-label="Xóa mềm đề thi"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRestore(exam)}
                      className="btn-accent min-h-[32px] flex-1 px-2.5 py-1 text-[11px]"
                    >
                      <RotateCcw className="h-3 w-3" /> Khôi phục
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDeleteTarget({ exam, permanent: true })}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" /> Xóa vĩnh viễn
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-muted/40 text-ink-muted">
                <th className="px-4 py-2.5 font-medium">Đề thi</th>
                <th className="px-3 py-2.5 font-medium">Chia sẻ</th>
                <th className="px-3 py-2.5 text-center font-medium">Câu / Phút</th>
                <th className="px-3 py-2.5 text-center font-medium">Lượt / ĐTB</th>
                <th className="px-4 py-2.5 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((exam) => (
                <tr key={exam.id} className="hover:bg-surface-muted/30">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink">{exam.title}</p>
                    <p className="font-mono text-[10px] text-ink-muted">
                      {exam.code} · {exam.subject || 'Đa môn'} {exam.grade ? `· ${exam.grade}` : ''}
                    </p>
                  </td>
                  <td className="px-3 py-3">{renderVisBadge(exam.visibility)}</td>
                  <td className="px-3 py-3 text-center font-mono text-ink-secondary">
                    {exam.question_count} / {exam.duration_minutes}p
                  </td>
                  <td className="px-3 py-3 text-center font-mono text-ink-secondary">
                    {exam.attempts_count} ·{' '}
                    <strong className="text-accent-600">
                      {exam.avg_score !== null && exam.avg_score !== undefined
                        ? formatScore(exam.avg_score)
                        : '—'}
                    </strong>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {status === 'active' ? (
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Link
                          to={`/exams/${encodeURIComponent(exam.id)}/edit`}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Sửa
                        </Link>
                        <button
                          type="button"
                          onClick={() => void openShareModal(exam)}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Chia sẻ
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyShare(exam)}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => void openQuickStats(exam)}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Thống kê
                        </button>
                        <button
                          type="button"
                          onClick={() => setVariantTarget(exam)}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Trộn mã & In
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(exam)}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px]"
                        >
                          Nhân bản
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ exam, permanent: false })}
                          className="btn-secondary min-h-[28px] px-2 py-0.5 text-[11px] text-status-danger"
                        >
                          Xóa
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRestore(exam)}
                          className="btn-accent min-h-[28px] px-2.5 py-0.5 text-[11px]"
                        >
                          Khôi phục
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ exam, permanent: true })}
                          className="rounded-lg bg-rose-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          Xóa vĩnh viễn
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <PaginationBar
          page={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={total}
          limit={pagination.limit}
          onPageChange={pagination.setPage}
          onLimitChange={pagination.setLimit}
          itemLabel="đề thi"
        />
      )}

      {/* SHARE / VISIBILITY MODAL */}
      {shareTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Cài đặt chế độ chia sẻ đề thi"
            onClick={() => setShareTarget(null)}
          >
            <form
              onSubmit={handleSaveShare}
              onClick={(e) => e.stopPropagation()}
              className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto p-5 text-xs shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-ink">Chế độ chia sẻ đề thi</h3>
                  <p className="mt-0.5 text-ink-muted">{shareTarget.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareTarget(null)}
                  className="rounded-lg p-1 text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                {(
                  [
                    {
                      id: 'PUBLIC_COMMUNITY',
                      label: 'Công khai',
                      desc: 'Xuất hiện trên Kho Đề Công khai để mọi học sinh luyện tập.',
                    },
                    {
                      id: 'LINK_ONLY',
                      label: 'Chỉ có link / mã đề',
                      desc: 'Ẩn khỏi Kho công khai; chỉ ai có mã đề hoặc link mới vào được.',
                    },
                    {
                      id: 'CLASS_ASSIGNED',
                      label: 'Gán vào lớp học',
                      desc: 'Chỉ hiển thị trong danh sách đề được giao của các lớp bạn chọn.',
                    },
                    {
                      id: 'PRIVATE',
                      label: 'Riêng tư',
                      desc: 'Chỉ mình bạn xem và chỉnh sửa.',
                    },
                  ] as Array<{ id: CanonicalExamVisibility; label: string; desc: string }>
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
                      shareVis === opt.id
                        ? 'border-accent-500 bg-accent-500/10'
                        : 'border-line bg-surface hover:bg-surface-muted/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="exam-vis"
                      checked={shareVis === opt.id}
                      onChange={() => setShareVis(opt.id)}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="font-semibold text-ink">{opt.label}</p>
                      <p className="text-[11px] text-ink-muted">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>

              {shareVis === 'CLASS_ASSIGNED' && (
                <div className="space-y-2 rounded-xl border border-line bg-surface-muted/35 p-3">
                  <p className="font-semibold text-ink">Chọn lớp được giao đề:</p>
                  {loadingClasses ? (
                    <p className="text-ink-muted">Đang tải danh sách lớp bạn quản lý...</p>
                  ) : managedClasses.length === 0 ? (
                    <p className="text-ink-muted">
                      Bạn chưa quản lý lớp học nào. Hãy tạo lớp ở mục Cộng đồng → Lớp học.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {managedClasses.map((cls) => {
                        const checked = shareClassIds.includes(cls.id);
                        return (
                          <label
                            key={cls.id}
                            className="flex cursor-pointer items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setShareClassIds((prev) =>
                                  e.target.checked
                                    ? [...prev, cls.id]
                                    : prev.filter((cid) => cid !== cls.id)
                                );
                              }}
                            />
                            <span className="truncate font-medium text-ink">{cls.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 text-ink-secondary">
                <input
                  type="checkbox"
                  checked={sharePublished}
                  onChange={(e) => setSharePublished(e.target.checked)}
                />
                Mở phòng thi (cho phép thí sinh bắt đầu làm bài)
              </label>

              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setShareTarget(null)}
                  className="btn-secondary text-xs"
                >
                  Hủy
                </button>
                <button type="submit" disabled={savingShare} className="btn-accent text-xs">
                  {savingShare ? 'Đang lưu...' : 'Lưu chế độ chia sẻ'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* QUICK STATS MODAL */}
      {statsTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Thống kê nhanh đề thi"
            onClick={() => setStatsTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="card flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden text-xs shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-3.5">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-ink">
                    Thống kê nhanh: {statsTarget.title}
                  </h3>
                  <p className="text-[11px] text-ink-muted">
                    Mã đề: <code className="font-mono font-semibold">{statsTarget.code}</code> · Cập nhật{' '}
                    {formatDateTime(statsTarget.updated_at || statsTarget.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatsTarget(null)}
                  className="rounded-lg p-1 text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                {loadingStats ? (
                  <div className="flex items-center justify-center py-10 text-ink-muted">
                    <Loader2 className="mr-2 h-5 w-5 animate-spin text-accent-600" />
                    Đang tổng hợp thống kê...
                  </div>
                ) : !statsData ? (
                  <p className="text-ink-muted">Chưa có dữ liệu thống kê cho đề thi này.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                        <p className="text-[11px] text-ink-muted">Lượt nộp</p>
                        <p className="font-mono text-lg font-bold text-ink">
                          {statsData.total_submissions}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                        <p className="text-[11px] text-ink-muted">Điểm TB</p>
                        <p className="font-mono text-lg font-bold text-accent-600">
                          {formatScore(statsData.mean)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                        <p className="text-[11px] text-ink-muted">Cao nhất</p>
                        <p className="font-mono text-lg font-bold text-emerald-600">
                          {formatScore(statsData.max)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                        <p className="text-[11px] text-ink-muted">Thấp nhất</p>
                        <p className="font-mono text-lg font-bold text-rose-600">
                          {formatScore(statsData.min)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h4 className="font-bold text-ink">Top câu thí sinh sai nhiều nhất</h4>
                      {statsData.most_missed_questions &&
                      statsData.most_missed_questions.length > 0 ? (
                        <div className="space-y-2">
                          {statsData.most_missed_questions.slice(0, 5).map((q) => (
                            <div
                              key={q.question_id || q.question_index}
                              className="space-y-1.5 rounded-xl border border-line bg-surface p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-ink">
                                  Câu {q.question_index + 1}
                                </span>
                                <span className="badge-danger font-mono text-[10px]">
                                  Sai {q.wrong_count}/{q.total_attempts} ({Math.round(q.wrong_rate_pct)}%)
                                </span>
                              </div>
                              <p className="line-clamp-2 text-ink-secondary">{q.question_text}</p>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                                <div
                                  className="h-full bg-rose-500"
                                  style={{ width: `${Math.min(100, Math.round(q.wrong_rate_pct))}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-line bg-surface-muted/30 p-3 text-ink-muted">
                          Chưa có đủ bài nộp để thống kê câu sai nhiều nhất.
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-between gap-2 border-t border-line bg-surface-muted/30 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setStatsTarget(null)}
                  className="btn-secondary text-xs"
                >
                  Đóng
                </button>
                <Link
                  to={`/exams/${encodeURIComponent(statsTarget.id)}/analytics`}
                  onClick={() => setStatsTarget(null)}
                  className="btn-accent text-xs font-semibold"
                >
                  Mở phân tích đầy đủ <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* SOFT / PERMANENT DELETE CONFIRM MODAL */}
      {deleteTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/65 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={deleteTarget.permanent ? 'Xóa vĩnh viễn đề thi' : 'Chuyển đề vào thùng rác'}
            onClick={() => setDeleteTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="card w-full max-w-md space-y-4 p-5 text-xs shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">
                    {deleteTarget.permanent
                      ? 'Xóa vĩnh viễn đề thi?'
                      : 'Chuyển đề thi vào Thùng rác?'}
                  </h3>
                  <p className="mt-1 text-ink-secondary">
                    {deleteTarget.permanent
                      ? `Đề "${deleteTarget.exam.title}" sẽ bị xóa vĩnh viễn và không thể khôi phục.`
                      : `Đề "${deleteTarget.exam.title}" sẽ tạm ẩn khỏi Kho công khai và phòng thi. Bạn có thể khôi phục bất kỳ lúc nào trong mục Thùng rác.`}
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="btn-secondary text-xs"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deleting
                    ? 'Đang xử lý...'
                    : deleteTarget.permanent
                    ? 'Xóa vĩnh viễn'
                    : 'Chuyển vào Thùng rác'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      <ExamVariantExportModal
        open={Boolean(variantTarget)}
        onClose={() => setVariantTarget(null)}
        examId={variantTarget?.id}
        examTitle={variantTarget?.title || 'Đề thi'}
        subject={variantTarget?.subject}
        durationMinutes={variantTarget?.duration_minutes}
      />
    </div>
  );
}
