import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Clock,
  GraduationCap,
  Inbox,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { PaginationBar } from '@/components/PaginationBar';
import { useNotifications } from '@/contexts/NotificationContext';
import { useToast } from '@/contexts/ToastContext';
import { getCommunityRequests, respondCommunityRequest } from '@/lib/api';
import { realtimeWs } from '@/lib/ws';
import { formatDateTime } from '@/lib/format';
import type {
  MembershipRequestAction,
  MembershipRequestDoc,
  MembershipRequestScope,
  MembershipTargetKind,
} from '@/types';

type SubTab = 'incoming' | 'managed' | 'outgoing' | 'history';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING_INVITEE: {
    label: 'Chờ bạn xác nhận',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  PENDING_APPROVAL: {
    label: 'Chờ quản trị duyệt',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  ACCEPTED: {
    label: 'Đã chấp nhận',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  DECLINED: {
    label: 'Đã từ chối',
    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  EXPIRED: {
    label: 'Đã hết hạn',
    cls: 'bg-surface-muted text-ink-muted',
  },
  REVOKED: {
    label: 'Đã thu hồi',
    cls: 'bg-surface-muted text-ink-muted',
  },
};

export function CommunityRequestsPanel() {
  const toast = useToast();
  const { refreshCommunityBadges } = useNotifications();

  const [subTab, setSubTab] = useState<SubTab>('incoming');
  const [targetKind, setTargetKind] = useState<MembershipTargetKind | ''>('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(12);

  const [items, setItems] = useState<MembershipRequestDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const scopeMap: Record<SubTab, MembershipRequestScope> = {
        incoming: 'incoming',
        managed: 'managed',
        outgoing: 'outgoing',
        history: 'all',
      };
      const statusMap: Record<SubTab, string> = {
        incoming: 'PENDING_INVITEE',
        managed: 'PENDING_APPROVAL',
        outgoing: 'PENDING_INVITEE,PENDING_APPROVAL',
        history: 'ACCEPTED,DECLINED,EXPIRED,REVOKED',
      };
      const res = await getCommunityRequests({
        scope: scopeMap[subTab],
        status: statusMap[subTab],
        target_kind: targetKind,
        page,
        limit,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách lời mời & yêu cầu.');
    } finally {
      setLoading(false);
    }
  }, [subTab, targetKind, page, limit, toast]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const u1 = realtimeWs.on('community:request_created', () => {
      void loadRequests();
    });
    const u2 = realtimeWs.on('community:request_updated', () => {
      void loadRequests();
    });
    return () => {
      u1();
      u2();
    };
  }, [loadRequests]);

  const handleRespond = async (
    req: MembershipRequestDoc,
    action: MembershipRequestAction
  ) => {
    setBusyId(req.id);
    try {
      await respondCommunityRequest(req.id, action);
      if (action === 'ACCEPT') {
        toast.success(
          req.status === 'PENDING_INVITEE'
            ? `Bạn đã tham gia "${req.target_name}"!`
            : `Đã duyệt ${req.user_name} vào "${req.target_name}"!`
        );
      } else if (action === 'DECLINE') {
        toast.info(`Đã từ chối yêu cầu liên quan tới "${req.target_name}".`);
      } else {
        toast.info(`Đã thu hồi lời mời/yêu cầu cho "${req.target_name}".`);
      }
      await Promise.all([loadRequests(), refreshCommunityBadges()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xử lý yêu cầu lúc này.');
    } finally {
      setBusyId(null);
    }
  };

  const targetHref = (req: MembershipRequestDoc) =>
    req.target_kind === 'CLASS'
      ? `/classes/${encodeURIComponent(req.target_id)}`
      : `/chat?channel=${encodeURIComponent(req.target_id)}`;

  return (
    <div className="space-y-4">
      {/* Sub-tabs & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-surface-muted p-1 text-xs font-medium">
          {(
            [
              { id: 'incoming', label: 'Lời mời đến tôi', icon: Inbox },
              { id: 'managed', label: 'Yêu cầu chờ duyệt', icon: UserCheck },
              { id: 'outgoing', label: 'Đã gửi', icon: Send },
              { id: 'history', label: 'Lịch sử', icon: Clock },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSubTab(t.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                  subTab === t.id
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <select
          className="input w-auto py-1.5 text-xs"
          value={targetKind}
          onChange={(e) => {
            setTargetKind(e.target.value as MembershipTargetKind | '');
            setPage(1);
          }}
          aria-label="Lọc theo loại nhóm"
        >
          <option value="">Tất cả (Lớp & Phòng học)</option>
          <option value="CLASS">Chỉ Lớp học</option>
          <option value="CHAT_ROOM">Chỉ Phòng trò chuyện</option>
        </select>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs text-ink-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải danh sách...
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={
            subTab === 'incoming'
              ? 'Không có lời mời nào đang chờ bạn'
              : subTab === 'managed'
              ? 'Không có yêu cầu xin vào nào cần duyệt'
              : subTab === 'outgoing'
              ? 'Bạn chưa gửi lời mời hoặc yêu cầu nào đang chờ'
              : 'Chưa có lịch sử lời mời hoặc yêu cầu'
          }
          description="Mọi lời mời vào lớp học hoặc phòng học đều áp dụng xác nhận 2 chiều minh bạch."
        />
      ) : (
        <div className="space-y-3">
          {items.map((req) => {
            const st = STATUS_BADGE[req.status] || {
              label: req.status,
              cls: 'bg-surface-muted text-ink-muted',
            };
            const isClass = req.target_kind === 'CLASS';
            const busy = busyId === req.id;

            return (
              <div
                key={req.id}
                className="card flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isClass
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isClass ? (
                      <GraduationCap className="h-4 w-4" />
                    ) : (
                      <MessageSquare className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                        {isClass ? 'Lớp học' : 'Phòng trò chuyện'}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>
                        {st.label}
                      </span>
                      <span className="text-[11px] text-ink-muted">
                        {formatDateTime(new Date(req.created_at_ms).toISOString())}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-ink">{req.target_name}</p>

                    <p className="text-ink-secondary">
                      {req.direction === 'INVITE' ? (
                        <>
                          <strong>{req.inviter_name || 'Quản trị viên'}</strong> mời{' '}
                          <strong>{req.user_name}</strong> tham gia
                        </>
                      ) : (
                        <>
                          <strong>{req.user_name}</strong> gửi yêu cầu xin tham gia
                        </>
                      )}
                    </p>

                    {req.message && (
                      <p className="rounded-lg bg-surface-muted/60 px-2.5 py-1.5 italic text-ink-secondary">
                        “{req.message}”
                      </p>
                    )}
                  </div>
                </div>

                {/* Action buttons strictly matching Two-Way Consent RBAC */}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {subTab === 'incoming' && req.status === 'PENDING_INVITEE' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespond(req, 'ACCEPT')}
                        className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
                      >
                        <Check className="h-3.5 w-3.5" /> Chấp nhận
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespond(req, 'DECLINE')}
                        className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs text-status-danger"
                      >
                        <X className="h-3.5 w-3.5" /> Từ chối
                      </button>
                    </>
                  )}

                  {subTab === 'managed' && req.status === 'PENDING_APPROVAL' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespond(req, 'ACCEPT')}
                        className="btn-accent min-h-[34px] px-3 py-1.5 text-xs"
                      >
                        <Check className="h-3.5 w-3.5" /> Duyệt vào
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespond(req, 'DECLINE')}
                        className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs text-status-danger"
                      >
                        <X className="h-3.5 w-3.5" /> Từ chối
                      </button>
                    </>
                  )}

                  {subTab === 'outgoing' &&
                    (req.status === 'PENDING_INVITEE' || req.status === 'PENDING_APPROVAL') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRespond(req, 'REVOKE')}
                        className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Thu hồi
                      </button>
                    )}

                  {req.status === 'ACCEPTED' && (
                    <Link
                      to={targetHref(req)}
                      className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs"
                    >
                      {isClass ? 'Mở lớp học' : 'Vào phòng chat'}
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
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
          itemLabel="yêu cầu"
        />
      )}
    </div>
  );
}
