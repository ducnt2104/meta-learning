import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Coins,
  Gift,
  Globe,
  Inbox,
  Mail,
  MailOpen,
  Package,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { EmptyState } from '@/components/EmptyState';
import { GiftcodeRedeemModal } from '@/components/GiftcodeRedeemModal';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import {
  claimAllMail,
  claimMail,
  deleteMail,
  getInbox,
  markMailRead,
} from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { MailRewards, UserMailView } from '@/types';

type InboxFilter = 'all' | 'unclaimed' | 'unread';

function hasAnyReward(rewards?: MailRewards | null): boolean {
  if (!rewards) return false;
  return Boolean(
    (rewards.mlc && rewards.mlc > 0) ||
      (rewards.exp && rewards.exp > 0) ||
      (rewards.ai_boost && rewards.ai_boost > 0) ||
      (rewards.title && rewards.title.trim()) ||
      (Array.isArray(rewards.items) && rewards.items.length > 0)
  );
}

export function InboxPage() {
  const { refreshWallet, triggerTaskCelebration } = useEconomy();
  const toast = useToast();

  const [items, setItems] = useState<UserMailView[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unclaimedCount, setUnclaimedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [giftModalOpen, setGiftModalOpen] = useState(false);

  const loadInbox = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await getInbox();
      const list = Array.isArray(res?.items) ? res.items : [];
      setItems(list);
      setUnreadCount(
        typeof res?.unread_count === 'number'
          ? res.unread_count
          : list.filter((m) => !m.is_read).length
      );
      setUnclaimedCount(
        typeof res?.unclaimed_count === 'number'
          ? res.unclaimed_count
          : list.filter((m) => !m.is_claimed && hasAnyReward(m.rewards)).length
      );
      setSelectedId((prev) => (prev && list.some((m) => m.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      if (!quiet) {
        toast.error(err instanceof Error ? err.message : 'Không tải được Hòm thư lúc này.');
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadInbox(false);
  }, [loadInbox]);

  const filteredItems = useMemo(() => {
    return items.filter((m) => {
      if (filter === 'unread') return !m.is_read;
      if (filter === 'unclaimed') return !m.is_claimed && hasAnyReward(m.rewards);
      return true;
    });
  }, [items, filter]);

  const selectedMail = useMemo(
    () => items.find((m) => m.id === selectedId) || filteredItems[0] || null,
    [items, selectedId, filteredItems]
  );

  const handleSelectMail = async (mail: UserMailView) => {
    setSelectedId(mail.id);
    if (!mail.is_read) {
      setItems((prev) => prev.map((x) => (x.id === mail.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await markMailRead(mail.id);
      } catch {
        // Keep optimistic read status
      }
    }
  };

  const handleClaimSingle = async (mail: UserMailView) => {
    if (claimingId || mail.is_claimed) return;
    setClaimingId(mail.id);
    try {
      await claimMail(mail.id);
      setItems((prev) =>
        prev.map((x) => (x.id === mail.id ? { ...x, is_read: true, is_claimed: true } : x))
      );
      setUnclaimedCount((c) => Math.max(0, c - 1));
      if (!mail.is_read) setUnreadCount((c) => Math.max(0, c - 1));
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(`Đã nhận quà từ thư "${mail.title}"!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhận quà lúc này.');
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimAll = async () => {
    if (claimingAll || unclaimedCount <= 0) return;
    setClaimingAll(true);
    try {
      const res = await claimAllMail();
      void refreshWallet();
      triggerTaskCelebration();
      toast.success(
        `Đã nhận toàn bộ quà từ ${res.claimed_count ?? unclaimedCount} thư!`
      );
      await loadInbox(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể nhận tất cả lúc này.');
    } finally {
      setClaimingAll(false);
    }
  };

  const handleDeleteMail = async (mail: UserMailView) => {
    if (deletingId) return;
    if (!mail.is_claimed && hasAnyReward(mail.rewards)) {
      toast.warning('Hãy nhận quà đính kèm trước khi xóa thư này.');
      return;
    }
    setDeletingId(mail.id);
    try {
      await deleteMail(mail.id);
      setItems((prev) => prev.filter((x) => x.id !== mail.id));
      toast.success('Đã xóa thư.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xóa thư này.');
    } finally {
      setDeletingId(null);
    }
  };

  const renderScopeBadge = (scope?: string) => {
    if (scope === 'global') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-accent-500/15 px-2 py-0.5 text-[10px] font-semibold text-accent-700 dark:text-accent-300">
          <Globe className="h-3 w-3" /> Toàn hệ thống
        </span>
      );
    }
    if (scope === 'classroom') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
          <Users className="h-3 w-3" /> Lớp học
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
        Cá nhân
      </span>
    );
  };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
              <Inbox className="h-6 w-6 text-accent-600" />
              Hòm thư & Quà tặng
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Nhận quà tặng sự kiện, thông báo từ giáo viên và đổi mã Giftcode trực tiếp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGiftModalOpen(true)}
              className="btn-secondary text-xs"
            >
              <Gift className="h-3.5 w-3.5 text-amber-500" />
              Nhập Giftcode
            </button>
            <button
              type="button"
              disabled={claimingAll || unclaimedCount === 0}
              onClick={handleClaimAll}
              className="btn-accent text-xs"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {claimingAll ? 'Đang nhận...' : `Nhận tất cả (${unclaimedCount})`}
            </button>
            <button
              type="button"
              onClick={() => void loadInbox(false)}
              className="btn-secondary min-h-[36px] px-2.5 text-xs"
              aria-label="Làm mới hòm thư"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `Tất cả (${items.length})` },
                { id: 'unclaimed', label: `Có quà chưa nhận (${unclaimedCount})` },
                { id: 'unread', label: `Chưa đọc (${unreadCount})` },
              ] as Array<{ id: InboxFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full border px-3 py-1.5 font-semibold transition-colors ${
                  filter === f.id
                    ? 'border-accent-600 bg-accent-600 text-white'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="card h-20 animate-pulse bg-surface-muted/60" />
              ))}
            </div>
            <div className="card h-64 animate-pulse bg-surface-muted/60" />
          </div>
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Hòm thư đang trống"
            description="Khi có thông báo hệ thống hoặc quà tặng từ giáo viên và sự kiện, thư sẽ xuất hiện tại đây."
            action={
              <button
                type="button"
                onClick={() => setGiftModalOpen(true)}
                className="btn-accent text-xs"
              >
                <Gift className="h-3.5 w-3.5" /> Nhập mã Giftcode
              </button>
            }
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
            {/* Mail List */}
            <div className="space-y-2">
              {filteredItems.map((mail) => {
                const active = selectedMail?.id === mail.id;
                const withGift = hasAnyReward(mail.rewards);
                const pendingGift = withGift && !mail.is_claimed;
                return (
                  <button
                    key={mail.id}
                    type="button"
                    onClick={() => void handleSelectMail(mail)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                      active
                        ? 'border-accent-500 bg-accent-50/50 shadow-sm dark:bg-accent-950/30'
                        : 'border-line bg-surface hover:bg-surface-muted/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {mail.is_read ? (
                          <MailOpen className="h-4 w-4 shrink-0 text-ink-muted" />
                        ) : (
                          <Mail className="h-4 w-4 shrink-0 text-accent-600" />
                        )}
                        <p
                          className={`truncate text-sm ${
                            mail.is_read ? 'font-medium text-ink-secondary' : 'font-bold text-ink'
                          }`}
                        >
                          {mail.title}
                        </p>
                      </div>
                      {pendingGift && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          <Gift className="h-3 w-3" /> Quà
                        </span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{mail.body}</p>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-ink-muted">
                      {renderScopeBadge(mail.scope)}
                      <span>{formatDateTime(mail.created_at)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Mail Detail Pane */}
            {selectedMail && (
              <div className="card flex flex-col justify-between space-y-5 p-5 sm:p-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderScopeBadge(selectedMail.scope)}
                        {selectedMail.sender_name && (
                          <span className="text-xs text-ink-muted">
                            Từ: <strong className="text-ink-secondary">{selectedMail.sender_name}</strong>
                          </span>
                        )}
                      </div>
                      <h2 className="text-lg font-bold text-ink">{selectedMail.title}</h2>
                      <p className="text-xs text-ink-muted">
                        Gửi lúc {formatDateTime(selectedMail.created_at)}
                        {selectedMail.expires_at_ms
                          ? ` · Hết hạn: ${formatDateTime(new Date(selectedMail.expires_at_ms).toISOString())}`
                          : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={
                        deletingId === selectedMail.id ||
                        (!selectedMail.is_claimed && hasAnyReward(selectedMail.rewards))
                      }
                      onClick={() => void handleDeleteMail(selectedMail)}
                      className="btn-ghost px-2.5 py-1.5 text-xs text-status-danger disabled:opacity-40"
                      title={
                        !selectedMail.is_claimed && hasAnyReward(selectedMail.rewards)
                          ? 'Nhận quà trước khi xóa thư'
                          : 'Xóa thư'
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                      Xóa
                    </button>
                  </div>

                  <div className="reading-prose whitespace-pre-wrap text-sm leading-relaxed text-ink-secondary">
                    {selectedMail.body}
                  </div>

                  {/* Attached Rewards Box */}
                  {hasAnyReward(selectedMail.rewards) && (
                    <div className="space-y-3 rounded-2xl border border-amber-300/60 bg-amber-50/45 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                          <Gift className="h-4 w-4" /> Quà đính kèm
                        </span>
                        {selectedMail.is_claimed && (
                          <span className="badge-success text-[11px]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Đã nhận
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs">
                        {Boolean(selectedMail.rewards?.mlc && selectedMail.rewards.mlc > 0) && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-surface px-3 py-1.5 font-mono font-bold text-amber-700 dark:text-amber-300">
                            <Coins className="h-4 w-4 text-amber-500" />
                            +{selectedMail.rewards!.mlc!.toLocaleString('vi-VN')} MLC
                          </span>
                        )}
                        {Boolean(selectedMail.rewards?.exp && selectedMail.rewards.exp > 0) && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-surface px-3 py-1.5 font-mono font-bold text-sky-700 dark:text-sky-300">
                            <Sparkles className="h-4 w-4 text-sky-500" />
                            +{selectedMail.rewards!.exp} EXP
                          </span>
                        )}
                        {Boolean(
                          selectedMail.rewards?.ai_boost && selectedMail.rewards.ai_boost > 0
                        ) && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/50 bg-surface px-3 py-1.5 font-mono font-bold text-violet-700 dark:text-violet-300">
                            <Zap className="h-4 w-4 text-violet-500" />
                            +{selectedMail.rewards!.ai_boost} AI Boost
                          </span>
                        )}
                        {selectedMail.rewards?.title && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-accent-400/50 bg-surface px-3 py-1.5 font-semibold text-accent-700 dark:text-accent-300">
                            Danh hiệu: {selectedMail.rewards.title}
                          </span>
                        )}
                        {Array.isArray(selectedMail.rewards?.items) &&
                          selectedMail.rewards!.items.map((itemId) => (
                            <span
                              key={itemId}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 font-mono text-[11px] font-semibold text-ink"
                            >
                              <Package className="h-3.5 w-3.5 text-accent-600" />
                              {itemId}
                            </span>
                          ))}
                      </div>

                      {!selectedMail.is_claimed && (
                        <button
                          type="button"
                          disabled={claimingId === selectedMail.id}
                          onClick={() => void handleClaimSingle(selectedMail)}
                          className="btn-accent min-h-[40px] px-5 text-xs font-semibold"
                        >
                          <Gift className="h-4 w-4" />
                          {claimingId === selectedMail.id ? 'Đang nhận quà...' : 'Nhận quà ngay'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <GiftcodeRedeemModal
        open={giftModalOpen}
        onClose={() => setGiftModalOpen(false)}
        onRedeemed={() => void loadInbox(true)}
      />
    </Layout>
  );
}
