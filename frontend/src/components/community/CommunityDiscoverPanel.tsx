import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookMarked,
  BookOpenCheck,
  ClipboardCheck,
  Clock,
  Compass,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Search,
  ShieldBan,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import { getPublicClasses, getPublicStudyRooms, submitJoinRequest } from '@/lib/api';
import { joinModeLabel, normalizeJoinMode } from '@/lib/communityHelpers';
import { usePagination } from '@/hooks/usePagination';
import type {
  MembershipStatus,
  MembershipTargetKind,
  PublicClassItem,
  PublicStudyRoomItem,
} from '@/types';

const SUBJECT_FILTER_OPTIONS = [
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

const GRADE_FILTER_OPTIONS = [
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

type DiscoverSection = 'classes' | 'rooms';

export function CommunityDiscoverPanel({
  onJumpToRequests,
}: {
  onJumpToRequests: () => void;
}) {
  const { isAuthenticated, user } = useAuth();
  const { refreshCommunityBadges } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlQueryParam = searchParams.get('q') || '';
  const prevUrlQueryRef = useRef(urlQueryParam);

  const [section, setSection] = useState<DiscoverSection>('classes');
  const [query, setQuery] = useState(() => urlQueryParam);
  const [debouncedQuery, setDebouncedQuery] = useState(() => urlQueryParam.trim());
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [joinMode, setJoinMode] = useState('');
  const [sort, setSort] = useState<'popular' | 'newest'>('popular');

  useEffect(() => {
    if (urlQueryParam !== prevUrlQueryRef.current) {
      prevUrlQueryRef.current = urlQueryParam;
      setQuery(urlQueryParam);
      setDebouncedQuery(urlQueryParam.trim());
    }
  }, [urlQueryParam]);

  const [classes, setClasses] = useState<PublicClassItem[]>([]);
  const [rooms, setRooms] = useState<PublicStudyRoomItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<string | null>(null);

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
    }, 260);
    return () => window.clearTimeout(t);
  }, [query]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (section === 'classes') {
        const res = await getPublicClasses({
          q: debouncedQuery || undefined,
          subject: subject || undefined,
          grade: grade || undefined,
          joinMode: joinMode || undefined,
          sort,
          page: pagination.page,
          limit: pagination.limit,
        });
        setClasses(res.items);
        setTotal(res.total);
      } else {
        const res = await getPublicStudyRooms({
          q: debouncedQuery || undefined,
          subject: subject || undefined,
          grade: grade || undefined,
          joinMode: joinMode || undefined,
          page: pagination.page,
          limit: pagination.limit,
        });
        setRooms(res.items);
        setTotal(res.total);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách khám phá công khai.');
      if (section === 'classes') setClasses([]);
      else setRooms([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    section,
    debouncedQuery,
    subject,
    grade,
    joinMode,
    sort,
    pagination.page,
    pagination.limit,
    toast,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleJoinTarget = async (
    targetKind: MembershipTargetKind,
    targetId: string,
    targetName: string
  ) => {
    if (!isAuthenticated) {
      toast.info('Vui lòng đăng nhập để tham gia lớp học hoặc phòng học.');
      navigate('/login');
      return;
    }
    setJoiningId(targetId);
    try {
      const res = await submitJoinRequest({
        target_kind: targetKind,
        target_id: targetId,
      });
      if (res.joined || res.status === 'ACCEPTED') {
        toast.success(`Đã tham gia "${targetName}"!`);
        if (targetKind === 'CLASS') {
          navigate(`/classes/${encodeURIComponent(targetId)}`);
        } else {
          navigate(`/chat?channel=${encodeURIComponent(targetId)}`);
        }
      } else {
        toast.success(`Đã gửi yêu cầu tham gia "${targetName}" — chờ quản trị duyệt.`);
        if (targetKind === 'CLASS') {
          setClasses((prev) =>
            prev.map((c) =>
              c.id === targetId ? { ...c, my_membership_status: 'PENDING_APPROVAL' } : c
            )
          );
        } else {
          setRooms((prev) =>
            prev.map((r) =>
              r.id === targetId ? { ...r, my_membership_status: 'PENDING_APPROVAL' } : r
            )
          );
        }
        void refreshCommunityBadges();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi yêu cầu tham gia lúc này.');
    } finally {
      setJoiningId(null);
    }
  };

  const renderCta = (
    kind: MembershipTargetKind,
    id: string,
    name: string,
    status: MembershipStatus,
    rawJoinMode: string
  ) => {
    const busy = joiningId === id;
    const mode = normalizeJoinMode(rawJoinMode);
    const enterHref =
      kind === 'CLASS'
        ? `/classes/${encodeURIComponent(id)}`
        : `/chat?channel=${encodeURIComponent(id)}`;

    if (status === 'OWNER' || status === 'MODERATOR' || status === 'MEMBER') {
      return (
        <Link to={enterHref} className="btn-accent min-h-[34px] px-3 py-1.5 text-xs">
          {kind === 'CLASS' ? 'Vào lớp' : 'Vào phòng'}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      );
    }
    if (status === 'PENDING_APPROVAL') {
      return (
        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
          <Clock className="h-3.5 w-3.5" /> Đang chờ duyệt
        </span>
      );
    }
    if (status === 'PENDING_INVITEE') {
      return (
        <button
          type="button"
          onClick={onJumpToRequests}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
        >
          Đã có lời mời → Xem
        </button>
      );
    }
    if (status === 'BANNED') {
      return (
        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <ShieldBan className="h-3.5 w-3.5" /> Đã bị chặn
        </span>
      );
    }
    if (mode === 'INVITE_ONLY') {
      return (
        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-muted">
          <Lock className="h-3.5 w-3.5" /> Chỉ theo lời mời
        </span>
      );
    }
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleJoinTarget(kind, id, name)}
        className={
          mode === 'OPEN'
            ? 'btn-accent min-h-[34px] px-3 py-1.5 text-xs'
            : 'btn-primary min-h-[34px] px-3 py-1.5 text-xs'
        }
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : mode === 'OPEN' ? (
          'Tham gia ngay'
        ) : (
          'Gửi yêu cầu tham gia'
        )}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Public Shared Resources Quick Strip (Banks, Matrices, Mistake Decks, Public Exams) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/exams?tab=public"
          className="card flex items-center justify-between gap-2.5 p-3 text-xs transition-colors hover:border-accent-500"
        >
          <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-accent-600" />
            <span className="truncate">Kho Đề thi Công khai</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        </Link>
        <Link
          to="/banks?tab=community&sub=banks"
          className="card flex items-center justify-between gap-2.5 p-3 text-xs transition-colors hover:border-accent-500"
        >
          <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
            <BookMarked className="h-4 w-4 shrink-0 text-sky-600" />
            <span className="truncate">Ngân hàng Câu hỏi Công khai</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        </Link>
        <Link
          to="/banks?tab=community&sub=matrices"
          className="card flex items-center justify-between gap-2.5 p-3 text-xs transition-colors hover:border-accent-500"
        >
          <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
            <Layers className="h-4 w-4 shrink-0 text-indigo-600" />
            <span className="truncate">Ma trận Đề thi Công khai</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        </Link>
        <Link
          to="/mistakes?tab=community"
          className="card flex items-center justify-between gap-2.5 p-3 text-xs transition-colors hover:border-accent-500"
        >
          <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
            <BookOpenCheck className="h-4 w-4 shrink-0 text-amber-600" />
            <span className="truncate">Bộ Câu ôn tập Cộng đồng</span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        </Link>
      </div>

      {/* Sub-toggle & Create CTAs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-surface-muted p-1 text-xs font-semibold scrollbar-none">
          <button
            type="button"
            onClick={() => {
              setSection('classes');
              pagination.setPage(1);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 transition-colors ${
              section === 'classes'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <GraduationCap className="h-4 w-4 text-accent-600" />
            Lớp học công khai
          </button>
          <button
            type="button"
            onClick={() => {
              setSection('rooms');
              pagination.setPage(1);
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 transition-colors ${
              section === 'rooms'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            Phòng học tập trung (Study Rooms)
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAuthenticated && (
            <Link to="/chat?create=study_room" className="btn-secondary min-h-[36px] text-xs">
              <Plus className="h-3.5 w-3.5" /> Tạo phòng học
            </Link>
          )}
          {(user?.role === 'TEACHER' || user?.role === 'ADMIN') && (
            <Link to="/classes" className="btn-accent min-h-[36px] text-xs">
              <Plus className="h-3.5 w-3.5" /> Quản lý / Tạo lớp
            </Link>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card grid gap-2.5 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            type="text"
            className="input py-1.5 pl-8 text-xs"
            placeholder={
              section === 'classes'
                ? 'Tìm tên lớp, giáo viên, môn học...'
                : 'Tìm phòng học, chủ đề ôn tập...'
            }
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
          {SUBJECT_FILTER_OPTIONS.map((s) => (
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
          aria-label="Lọc khối lớp"
        >
          {GRADE_FILTER_OPTIONS.map((g) => (
            <option key={g || 'all'} value={g}>
              {g || 'Tất cả khối lớp'}
            </option>
          ))}
        </select>

        <div className="flex min-w-0 gap-2">
          <select
            className="input min-w-0 flex-1 py-1.5 text-xs"
            value={joinMode}
            onChange={(e) => {
              setJoinMode(e.target.value);
              pagination.setPage(1);
            }}
            aria-label="Chế độ tham gia"
          >
            <option value="">Mọi chế độ</option>
            <option value="OPEN">Mở tự do</option>
            <option value="APPROVAL">Cần duyệt</option>
            <option value="INVITE_ONLY">Chỉ theo lời mời</option>
          </select>

          {section === 'classes' && (
            <select
              className="input min-w-0 w-auto shrink-0 py-1.5 text-xs"
              value={sort}
              onChange={(e) => setSort(e.target.value as 'popular' | 'newest')}
              aria-label="Sắp xếp"
            >
              <option value="popular">Đông nhất</option>
              <option value="newest">Mới nhất</option>
            </select>
          )}
        </div>
      </div>

      {/* Grid Results */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="card h-44 animate-pulse bg-surface-muted/40 p-4" />
          ))}
        </div>
      ) : section === 'classes' ? (
        classes.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="Chưa tìm thấy lớp học công khai phù hợp"
            description="Thử thay đổi bộ lọc môn học / khối lớp hoặc quay lại sau khi giáo viên mở lớp công khai."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => (
              <article
                key={cls.id}
                className="card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-accent-500/60"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {cls.subject && (
                      <span className="rounded-full bg-accent-500/15 px-2.5 py-0.5 font-semibold text-accent-700 dark:text-accent-300">
                        {cls.subject}
                      </span>
                    )}
                    {cls.grade && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink-secondary">
                        {cls.grade}
                      </span>
                    )}
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                      {joinModeLabel(cls.join_mode)}
                    </span>
                  </div>

                  <h3 className="line-clamp-2 text-base font-bold text-ink">{cls.name}</h3>
                  <p className="line-clamp-2 text-xs text-ink-secondary">
                    {cls.description || 'Lớp học cộng đồng trực tuyến trên MetaLearn AI.'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">GV: {cls.teacher_name}</p>
                    <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                      <Users className="h-3 w-3" /> {cls.member_count} thành viên
                    </p>
                  </div>
                  {renderCta('CLASS', cls.id, cls.name, cls.my_membership_status, cls.join_mode)}
                </div>
              </article>
            ))}
          </div>
        )
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="Chưa có phòng học tập trung nào khớp bộ lọc"
          description="Bạn có thể tự tạo một Phòng học công khai mới để cùng bạn bè ôn thi và trao đổi."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <article
              key={room.id}
              className="card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-emerald-500/60"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {room.subject && (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      {room.subject}
                    </span>
                  )}
                  {room.grade && (
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium text-ink-secondary">
                      {room.grade}
                    </span>
                  )}
                  <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                    {joinModeLabel(room.join_mode)}
                  </span>
                  {room.is_locked && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      <Lock className="h-2.5 w-2.5" /> Chỉ đọc
                    </span>
                  )}
                  {room.slow_mode_sec > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      <Clock className="h-2.5 w-2.5" /> Chậm {room.slow_mode_sec}s
                    </span>
                  )}
                </div>

                <h3 className="line-clamp-2 text-base font-bold text-ink">{room.name}</h3>
                <p className="line-clamp-2 text-xs text-ink-secondary">
                  {room.description || 'Phòng học tập trung trao đổi bài tập, công thức và đề thi.'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-xs">
                <div className="min-w-0">
                  {room.owner_name && (
                    <p className="truncate font-medium text-ink">Chủ phòng: {room.owner_name}</p>
                  )}
                  <p className="flex items-center gap-1 text-[11px] text-ink-muted">
                    <Users className="h-3 w-3" /> {room.member_count} thành viên
                  </p>
                </div>
                {renderCta(
                  'CHAT_ROOM',
                  room.id,
                  room.name,
                  room.my_membership_status,
                  room.join_mode
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {total > 0 && (
        <PaginationBar
          page={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={total}
          limit={pagination.limit}
          onPageChange={pagination.setPage}
          onLimitChange={pagination.setLimit}
          itemLabel={section === 'classes' ? 'lớp học' : 'phòng học'}
        />
      )}
    </div>
  );
}
