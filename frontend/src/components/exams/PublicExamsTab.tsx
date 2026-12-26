import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Clock,
  Coins,
  Eye,
  FileText,
  Filter,
  Play,
  Search,
  Star,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { ExamPreviewModal } from './ExamPreviewModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { usePagination } from '@/hooks/usePagination';
import { getPublicExams, toggleExamBookmark } from '@/lib/api';
import { cancelExamPrefetch, scheduleExamPrefetch } from '@/lib/examPrefetch';
import {
  DURATION_BUCKET_OPTIONS,
  examDifficultyLabel,
  resolveDurationBucketBounds,
  type DurationBucketId,
} from '@/lib/examStudioHelpers';
import type { PublicExamCard } from '@/types';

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

const GRADE_OPTIONS = [
  '',
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
  'Đại học',
  'Tự học',
];

type SortOption = 'popular' | 'newest' | 'rating' | 'duration_asc' | 'duration_desc';

export function PublicExamsTab() {
  const { isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [chapter, setChapter] = useState('');
  const [debouncedChapter, setDebouncedChapter] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [durationBucket, setDurationBucket] = useState<DurationBucketId>('all');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [sort, setSort] = useState<SortOption>('popular');

  const [items, setItems] = useState<PublicExamCard[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [bookmarkBusyId, setBookmarkBusyId] = useState<string | null>(null);
  const [previewExamId, setPreviewExamId] = useState<string | null>(null);

  const pagination = usePagination({
    totalItems: total,
    defaultLimit: 12,
    isLoading: loading,
    syncUrl: true,
    pageParam: 'page',
    limitParam: 'limit',
  });

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setDebouncedChapter(chapter.trim());
    }, 260);
    return () => window.clearTimeout(t);
  }, [query, chapter]);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const { durationMin, durationMax } = resolveDurationBucketBounds(durationBucket);
      const res = await getPublicExams({
        q: debouncedQuery || undefined,
        subject: subject || undefined,
        grade: grade || undefined,
        chapter: debouncedChapter || undefined,
        difficulty: difficulty || undefined,
        durationMin,
        durationMax,
        bookmarkedOnly: bookmarkedOnly && isAuthenticated ? true : undefined,
        sort,
        page: pagination.page,
        limit: pagination.limit,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được Kho Đề Công khai.');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    debouncedQuery,
    subject,
    grade,
    debouncedChapter,
    difficulty,
    durationBucket,
    bookmarkedOnly,
    isAuthenticated,
    sort,
    pagination.page,
    pagination.limit,
    toast,
  ]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const handleToggleBookmark = async (exam: PublicExamCard) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để lưu đề thi yêu thích.');
      navigate('/login');
      return;
    }
    setBookmarkBusyId(exam.id);
    try {
      const res = await toggleExamBookmark(exam.id, !exam.is_bookmarked);
      setItems((prev) =>
        prev.map((it) =>
          it.id === exam.id
            ? {
                ...it,
                is_bookmarked: res.is_bookmarked,
                bookmark_count: res.bookmark_count,
              }
            : it
        )
      );
      if (bookmarkedOnly && !res.is_bookmarked) {
        void loadExams();
      }
      toast.success(res.is_bookmarked ? 'Đã lưu đề vào mục Yêu thích.' : 'Đã bỏ lưu đề.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái lưu.');
    } finally {
      setBookmarkBusyId(null);
    }
  };

  const handleResetFilters = () => {
    setQuery('');
    setSubject('');
    setGrade('');
    setChapter('');
    setDifficulty('');
    setDurationBucket('all');
    setBookmarkedOnly(false);
    setSort('popular');
    pagination.setPage(1);
  };

  const hasActiveFilters = Boolean(
    query || subject || grade || chapter || difficulty || durationBucket !== 'all' || bookmarkedOnly
  );

  return (
    <div className="space-y-4">
      {/* Multi-Facet Filters Bar */}
      <div className="card space-y-3 p-4 text-xs">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="text"
              className="input py-1.5 pl-8 text-xs"
              placeholder="Tìm tên đề thi, tác giả, mã đề..."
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
            aria-label="Lọc theo môn học"
          >
            {SUBJECT_OPTIONS.map((s) => (
              <option key={s || 'all'} value={s}>
                {s || 'Tất cả môn học'}
              </option>
            ))}
          </select>

          <select
            className="input py-1.5 text-xs"
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              pagination.setPage(1);
            }}
            aria-label="Lọc theo khối lớp"
          >
            {GRADE_OPTIONS.map((g) => (
              <option key={g || 'all'} value={g}>
                {g || 'Tất cả khối lớp'}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            className="input py-1.5 text-xs"
            placeholder="Chương / Chuyên đề..."
            value={chapter}
            onChange={(e) => {
              setChapter(e.target.value);
              pagination.setPage(1);
            }}
          />

          <select
            className="input py-1.5 text-xs"
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value);
              pagination.setPage(1);
            }}
            aria-label="Lọc độ khó"
          >
            <option value="">Mọi độ khó</option>
            <option value="easy">Cơ bản</option>
            <option value="medium">Trung bình</option>
            <option value="hard">Nâng cao</option>
            <option value="mixed">Tổng hợp</option>
          </select>

          <select
            className="input py-1.5 text-xs"
            value={durationBucket}
            onChange={(e) => {
              setDurationBucket(e.target.value as DurationBucketId);
              pagination.setPage(1);
            }}
            aria-label="Lọc thời lượng"
          >
            {DURATION_BUCKET_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            className="input py-1.5 text-xs"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortOption);
              pagination.setPage(1);
            }}
            aria-label="Sắp xếp"
          >
            <option value="popular">Sắp xếp: Phổ biến nhất</option>
            <option value="newest">Sắp xếp: Mới nhất</option>
            <option value="rating">Sắp xếp: Đánh giá cao</option>
            <option value="duration_asc">Sắp xếp: Ngắn nhất</option>
            <option value="duration_desc">Sắp xếp: Dài nhất</option>
          </select>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  toast.info('Đăng nhập để lọc danh sách đề bạn đã lưu.');
                  return;
                }
                setBookmarkedOnly((v) => !v);
                pagination.setPage(1);
              }}
              className={`inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                bookmarkedOnly
                  ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${bookmarkedOnly ? 'fill-amber-500' : ''}`} />
              Đã lưu
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] font-semibold text-accent-600 hover:underline"
              >
                Xóa lọc
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Exam Cards Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="card h-52 animate-pulse bg-surface-muted/40 p-4" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Filter}
          title="Chưa tìm thấy đề thi công khai phù hợp"
          description="Thử mở rộng bộ lọc môn học, khối lớp hoặc thời lượng — hoặc tự tạo đề thi mới để chia sẻ cùng cộng đồng."
          action={
            hasActiveFilters ? (
              <button type="button" onClick={handleResetFilters} className="btn-secondary text-xs">
                Đặt lại bộ lọc
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((exam) => (
            <article
              key={exam.id}
              onMouseEnter={() => scheduleExamPrefetch(exam.code)}
              onMouseLeave={() => cancelExamPrefetch(exam.code)}
              onFocus={() => scheduleExamPrefetch(exam.code)}
              onBlur={() => cancelExamPrefetch(exam.code)}
              className="card flex flex-col justify-between gap-3.5 p-4 transition-colors hover:border-accent-500/60"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {exam.subject && (
                      <span className="rounded-full bg-accent-500/15 px-2.5 py-0.5 font-semibold text-accent-700 dark:text-accent-300">
                        {exam.subject}
                      </span>
                    )}
                    {exam.grade && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink-secondary">
                        {exam.grade}
                      </span>
                    )}
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                      {examDifficultyLabel(exam.difficulty)}
                    </span>
                    {exam.bounty_pool?.enabled && exam.bounty_pool.remaining_balance > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        <Coins className="h-3 w-3" />
                        {exam.bounty_pool.remaining_balance.toLocaleString('vi-VN')} MLC
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={bookmarkBusyId === exam.id}
                    onClick={() => void handleToggleBookmark(exam)}
                    className={`rounded-lg p-1.5 transition-colors ${
                      exam.is_bookmarked
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                    title={exam.is_bookmarked ? 'Bỏ lưu đề thi' : 'Lưu đề thi yêu thích'}
                    aria-label={exam.is_bookmarked ? 'Bỏ lưu đề thi' : 'Lưu đề thi yêu thích'}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${exam.is_bookmarked ? 'fill-amber-500' : ''}`}
                    />
                  </button>
                </div>

                <div>
                  <h3 className="line-clamp-2 text-base font-bold text-ink">{exam.title}</h3>
                  {exam.chapter && (
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                      Chương: {exam.chapter}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-accent-600" />
                    {exam.duration_minutes}p
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5 text-emerald-600" />
                    {exam.question_count} câu
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-sky-600" />
                    {exam.attempts_count} lượt
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    {exam.rating_count > 0 ? exam.rating_avg.toFixed(1) : '—'}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-line pt-3">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span className="truncate">Tác giả: {exam.creator_name}</span>
                  <span className="font-mono text-[10px]">{exam.bookmark_count} lưu</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewExamId(exam.id)}
                    className="btn-secondary min-h-[34px] flex-1 px-2.5 py-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" /> Xem trước
                  </button>
                  <Link
                    to={`/exam/${encodeURIComponent(exam.code)}`}
                    className="btn-accent min-h-[34px] flex-1 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <Play className="h-3.5 w-3.5" /> Bắt đầu thi
                  </Link>
                </div>
              </div>
            </article>
          ))}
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

      <ExamPreviewModal
        open={Boolean(previewExamId)}
        examId={previewExamId}
        onClose={() => setPreviewExamId(null)}
        onStatsUpdated={(patch) => {
          setItems((prev) =>
            prev.map((it) => (it.id === patch.id ? { ...it, ...patch } : it))
          );
        }}
      />
    </div>
  );
}
