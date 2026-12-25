import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Gem,
  History,
  Lock,
  LogOut,
  Megaphone,
  MessageSquareOff,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  createAdminBroadcast,
  deleteAdminBroadcast,
  getAdminBroadcasts,
  getAdminContentModeration,
  getAdminEconomyHealth,
  getAdminUserSnapshots,
  getAdminUserWalletLedger,
  getModerationFilterConfig,
  getModerationReports,
  modBulkDeleteChatMessages,
  modDeleteChatMessage,
  modMuteUser,
  modRoomAction,
  patchAdminContentModeration,
  resolveModerationReport,
  restoreAdminUserSnapshot,
  revokeAdminUserSessions,
  runAdminEconomyRebase,
  setAdminMaintenanceMode,
  updateModerationFilterConfig,
} from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { formatCompactNumber, formatDateTime, formatExactNumber, roleLabel } from '@/lib/format';
import type { ProfileSnapshotItem, RewardLedgerEntry, SystemBroadcastItem, User, UserWallet } from '@/types';

// =========================================================================
// 1. MODERATION CENTER PANEL (Delete, Bulk Delete, Timed Mute, Reports, Filter)
// =========================================================================

export const AdminModerationPanel: React.FC<{ users: User[] }> = ({ users }) => {
  const toast = useToast();
  const [reports, setReports] = useState<
    Array<{
      id: string;
      message_id: string;
      channel_id: string;
      reporter_name: string;
      sender_id?: string;
      sender_name?: string;
      message_preview?: string;
      reason: string;
      status: string;
      resolution_action?: string;
      created_at: string;
    }>
  >([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [reportFilter, setReportFilter] = useState<'open' | 'all'>('open');

  // Direct moderation controls
  const [muteUserId, setMuteUserId] = useState('');
  const [muteDuration, setMuteDuration] = useState<'15m' | '1h' | '24h' | '7d' | 'permanent' | 'unmute'>('15m');
  const [muteReason, setMuteReason] = useState('');

  const [singleMsgId, setSingleMsgId] = useState('');
  const [singleMsgReason, setSingleMsgReason] = useState('');

  const [bulkUserId, setBulkUserId] = useState('');
  const [bulkChannelId, setBulkChannelId] = useState('');
  const [bulkReason, setBulkReason] = useState('');

  const [roomId, setRoomId] = useState('');
  const [roomKind, setRoomKind] = useState<'chat_channel' | 'private_group'>('chat_channel');
  const [roomAction, setRoomAction] = useState<'lock' | 'unlock' | 'disband'>('lock');
  const [roomReason, setRoomReason] = useState('');

  const [bannedWordsRaw, setBannedWordsRaw] = useState('');
  const [blockSpamLinks, setBlockSpamLinks] = useState(true);
  const [savingFilter, setSavingFilter] = useState(false);

  const loadModeration = useCallback(async () => {
    setLoadingReports(true);
    try {
      const [repRes, cfgRes] = await Promise.all([
        getModerationReports(reportFilter === 'all' ? undefined : 'open'),
        getModerationFilterConfig().catch(() => null),
      ]);
      setReports(repRes.items || []);
      if (cfgRes) {
        setBannedWordsRaw((cfgRes.custom_banned_words || []).join(', '));
        setBlockSpamLinks(Boolean(cfgRes.block_spam_links));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được dữ liệu kiểm duyệt.');
    } finally {
      setLoadingReports(false);
    }
  }, [reportFilter, toast]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const handleMute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteUserId || !muteReason.trim()) {
      toast.warning('Chọn người dùng và nhập lý do cấm chat.');
      return;
    }
    try {
      await modMuteUser({ user_id: muteUserId, duration: muteDuration, reason: muteReason.trim() });
      toast.success(muteDuration === 'unmute' ? 'Đã gỡ cấm chat.' : `Đã áp dụng cấm chat (${muteDuration}).`);
      setMuteReason('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật cấm chat.');
    }
  };

  const handleDeleteSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleMsgId.trim()) return;
    try {
      await modDeleteChatMessage(singleMsgId.trim(), singleMsgReason.trim() || 'Vi phạm quy tắc');
      toast.success('Đã gỡ bỏ tin nhắn và đồng bộ tức thời.');
      setSingleMsgId('');
      setSingleMsgReason('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gỡ tin nhắn.');
    }
  };

  const handleBulkDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkReason.trim() || (!bulkUserId && !bulkChannelId.trim())) {
      toast.warning('Chọn người dùng hoặc mã phòng và nhập lý do.');
      return;
    }
    try {
      const res = await modBulkDeleteChatMessages({
        user_id: bulkUserId || undefined,
        channel_id: bulkChannelId.trim() || undefined,
        reason: bulkReason.trim(),
      });
      toast.success(`Đã gỡ hàng loạt ${res.deleted_count} tin nhắn.`);
      setBulkReason('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa hàng loạt.');
    }
  };

  const handleRoomAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId.trim() || !roomReason.trim()) return;
    try {
      await modRoomAction(roomId.trim(), { kind: roomKind, action: roomAction, reason: roomReason.trim() });
      toast.success('Đã thực thi lệnh quản lý phòng/nhóm.');
      setRoomId('');
      setRoomReason('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xử lý được phòng/nhóm.');
    }
  };

  const handleResolveReport = async (
    reportId: string,
    action: 'dismiss' | 'delete_message' | 'mute_15m' | 'mute_24h' | 'lock_room'
  ) => {
    try {
      await resolveModerationReport(reportId, { action });
      toast.success('Đã xử lý báo cáo vi phạm.');
      void loadModeration();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xử lý báo cáo.');
    }
  };

  const handleSaveFilter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFilter(true);
    try {
      const words = bannedWordsRaw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await updateModerationFilterConfig({ custom_banned_words: words, block_spam_links: blockSpamLinks });
      toast.success('Đã lưu bộ lọc từ cấm & chống spam liên kết.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được cấu hình bộ lọc.');
    } finally {
      setSavingFilter(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Reports Queue */}
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-bold text-ink">Hàng đợi Báo cáo Vi phạm ({reports.length})</h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={reportFilter}
              onChange={(e) => setReportFilter(e.target.value as 'open' | 'all')}
              className="input h-8 text-xs"
            >
              <option value="open">Đang chờ xử lý</option>
              <option value="all">Tất cả báo cáo</option>
            </select>
            <button type="button" onClick={() => void loadModeration()} className="btn-secondary h-8 px-2.5 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${loadingReports ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {reports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line py-8 text-center text-ink-muted">
            Không có báo cáo vi phạm nào trong danh sách.
          </div>
        ) : (
          <div className="space-y-2">
            {reports.map((rep) => (
              <div key={rep.id} className="rounded-xl border border-line bg-surface-muted/35 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rep.status === 'open'
                            ? 'bg-rose-500/15 text-rose-600'
                            : 'bg-emerald-500/15 text-emerald-600'
                        }`}
                      >
                        {rep.status === 'open' ? 'Chờ xử lý' : 'Đã xử lý'}
                      </span>
                      <span className="font-semibold text-ink">
                        Người bị báo cáo: {rep.sender_name || 'Chưa rõ'}
                      </span>
                      <span className="text-ink-muted">• Báo cáo bởi {rep.reporter_name}</span>
                      <span className="text-ink-muted">• {formatDateTime(rep.created_at)}</span>
                    </div>
                    {rep.message_preview && (
                      <p className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-ink">
                        “{rep.message_preview}”
                      </p>
                    )}
                    <p className="text-ink-secondary">Lý do: {rep.reason}</p>
                  </div>
                  {rep.status === 'open' && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'delete_message')}
                        className="btn-secondary px-2 py-1 text-[11px]"
                      >
                        Gỡ tin
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'mute_15m')}
                        className="btn-secondary px-2 py-1 text-[11px] text-amber-600"
                      >
                        Gỡ + Cấm 15p
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'mute_24h')}
                        className="btn-secondary px-2 py-1 text-[11px] text-rose-600"
                      >
                        Gỡ + Cấm 24h
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(rep.id, 'dismiss')}
                        className="btn-ghost px-2 py-1 text-[11px]"
                      >
                        Bỏ qua
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Moderation Actions Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Timed Mute */}
        <form onSubmit={handleMute} className="card space-y-3 p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <VolumeX className="h-4 w-4 text-amber-500" />
            Cấm chat có thời hạn (Mute)
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={muteUserId}
              onChange={(e) => setMuteUserId(e.target.value)}
              className="input text-xs"
              required
            >
              <option value="">Chọn tài khoản...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name} (@{u.username})
                </option>
              ))}
            </select>
            <select
              value={muteDuration}
              onChange={(e) =>
                setMuteDuration(
                  e.target.value as '15m' | '1h' | '24h' | '7d' | 'permanent' | 'unmute'
                )
              }
              className="input text-xs"
            >
              <option value="15m">15 phút</option>
              <option value="1h">1 giờ</option>
              <option value="24h">24 giờ</option>
              <option value="7d">7 ngày</option>
              <option value="permanent">Vĩnh viễn</option>
              <option value="unmute">Gỡ cấm chat</option>
            </select>
          </div>
          <input
            className="input text-xs"
            placeholder="Lý do bắt buộc (ghi vào Nhật ký quản trị)..."
            value={muteReason}
            onChange={(e) => setMuteReason(e.target.value)}
            required
          />
          <button type="submit" className="btn-accent text-xs">
            Áp dụng chế tài chat
          </button>
        </form>

        {/* Delete Single / Bulk Messages */}
        <div className="card space-y-4 p-4">
          <form onSubmit={handleDeleteSingle} className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
              <MessageSquareOff className="h-4 w-4 text-rose-500" />
              Gỡ tin nhắn đơn lẻ (kèm lý do)
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className="input text-xs"
                placeholder="Mã tin nhắn cần gỡ..."
                value={singleMsgId}
                onChange={(e) => setSingleMsgId(e.target.value)}
              />
              <input
                className="input text-xs"
                placeholder="Lý do hiển thị..."
                value={singleMsgReason}
                onChange={(e) => setSingleMsgReason(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-secondary text-xs text-rose-600">
              <Trash2 className="h-3.5 w-3.5" /> Gỡ tin nhắn
            </button>
          </form>

          <form onSubmit={handleBulkDelete} className="space-y-2 border-t border-line pt-3">
            <h4 className="font-bold text-ink">Xóa hàng loạt theo người dùng / phòng</h4>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={bulkUserId}
                onChange={(e) => setBulkUserId(e.target.value)}
                className="input text-xs"
              >
                <option value="">Tất cả người dùng</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} (@{u.username})
                  </option>
                ))}
              </select>
              <input
                className="input text-xs"
                placeholder="Mã phòng chat (tùy chọn)..."
                value={bulkChannelId}
                onChange={(e) => setBulkChannelId(e.target.value)}
              />
            </div>
            <input
              className="input text-xs"
              placeholder="Lý do xóa hàng loạt..."
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
            />
            <button type="submit" className="btn-secondary text-xs text-rose-600">
              Xóa hàng loạt
            </button>
          </form>
        </div>

        {/* Lock/Disband Room */}
        <form onSubmit={handleRoomAction} className="card space-y-3 p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Lock className="h-4 w-4 text-indigo-500" />
            Khóa / Giải tán Phòng chat hoặc Nhóm kín
          </h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              value={roomKind}
              onChange={(e) => setRoomKind(e.target.value as 'chat_channel' | 'private_group')}
              className="input text-xs"
            >
              <option value="chat_channel">Phòng chat cộng đồng</option>
              <option value="private_group">Nhóm kín GV/HS</option>
            </select>
            <input
              className="input text-xs"
              placeholder="Mã phòng / nhóm..."
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              required
            />
            <select
              value={roomAction}
              onChange={(e) => setRoomAction(e.target.value as 'lock' | 'unlock' | 'disband')}
              className="input text-xs"
            >
              <option value="lock">Khóa phòng</option>
              <option value="unlock">Mở khóa phòng</option>
              <option value="disband">Giải tán vĩnh viễn</option>
            </select>
          </div>
          <input
            className="input text-xs"
            placeholder="Lý do xử lý..."
            value={roomReason}
            onChange={(e) => setRoomReason(e.target.value)}
            required
          />
          <button type="submit" className="btn-accent text-xs">
            Thực thi lệnh phòng
          </button>
        </form>

        {/* Profanity & Anti-Spam Link Filter */}
        <form onSubmit={handleSaveFilter} className="card space-y-3 p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Bộ lọc từ cấm & Chống spam liên kết
          </h3>
          <textarea
            rows={3}
            className="input text-xs"
            placeholder="Nhập các từ cấm bổ sung, phân cách bằng dấu phẩy..."
            value={bannedWordsRaw}
            onChange={(e) => setBannedWordsRaw(e.target.value)}
          />
          <label className="flex items-center gap-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={blockSpamLinks}
              onChange={(e) => setBlockSpamLinks(e.target.checked)}
              className="rounded border-line"
            />
            Tự động chặn liên kết ngoài lạ để chống spam lừa đảo
          </label>
          <button type="submit" disabled={savingFilter} className="btn-accent text-xs">
            {savingFilter ? 'Đang lưu...' : 'Lưu bộ lọc tự động'}
          </button>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 2. ECONOMY HEALTH DASHBOARD & SUPER ADMIN REBASE PANEL
// =========================================================================

export const AdminEconomyHealthPanel: React.FC = () => {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<Awaited<ReturnType<typeof getAdminEconomyHealth>> | null>(null);

  const [thresholdMlc, setThresholdMlc] = useState(50000);
  const [scaleRatio, setScaleRatio] = useState(0.01);
  const [hardCapMlc, setHardCapMlc] = useState(100000);
  const [rebaseReason, setRebaseReason] = useState('');
  const [previewResult, setPreviewResult] = useState<{
    affected_count: number;
    total_removed_mlc: number;
    preview: Array<{ user_id: string; before_mlc: number; after_mlc: number; delta_mlc: number }>;
  } | null>(null);
  const [runningRebase, setRunningRebase] = useState(false);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminEconomyHealth();
      setHealth(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được dữ liệu sức khỏe kinh tế.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const handleRunRebase = async (dryRun: boolean) => {
    if (!rebaseReason.trim()) {
      toast.warning('Vui lòng nhập lý do chuẩn hóa số dư.');
      return;
    }
    setRunningRebase(true);
    try {
      const res = await runAdminEconomyRebase({
        threshold_mlc: thresholdMlc,
        scale_ratio: scaleRatio,
        hard_cap_mlc: hardCapMlc > 0 ? hardCapMlc : null,
        dry_run: dryRun,
        reason: rebaseReason.trim(),
      });
      setPreviewResult(res);
      if (dryRun) {
        toast.info(`Mô phỏng: ${res.affected_count} tài khoản vượt ngưỡng, thu hồi ${formatExactNumber(res.total_removed_mlc)} MLC.`);
      } else {
        toast.success(`Đã chuẩn hóa số dư cho ${res.affected_count} tài khoản kèm thông báo minh bạch!`);
        void loadHealth();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể thực hiện tái cân bằng kinh tế.');
    } finally {
      setRunningRebase(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="flex items-center gap-1.5 text-ink-muted">
            <Coins className="h-4 w-4 text-amber-500" /> Tổng cung Xu Học tập (MLC)
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-ink">
            {loading ? '...' : formatCompactNumber(health?.total_mlc_supply ?? 0)}
          </p>
          <p className="text-[11px] text-ink-muted">
            {formatExactNumber(health?.total_mlc_supply ?? 0)} MLC ({health?.wallet_count ?? 0} ví)
          </p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-1.5 text-ink-muted">
            <Gem className="h-4 w-4 text-violet-500" /> Tổng cung Ngọc Tri Thức (MLG)
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-violet-600 dark:text-violet-400">
            {loading ? '...' : formatExactNumber(health?.total_mlg_supply ?? 0)}
          </p>
          <p className="text-[11px] text-ink-muted">Tiền tệ thành tựu hiếm không cày lặp</p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-1.5 text-ink-muted">
            <BarChart3 className="h-4 w-4 text-emerald-500" /> Tỷ lệ Tiêu hủy / Tạo mới (14 ngày)
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-ink">
            {Math.round((health?.sink_to_faucet_ratio ?? 0) * 100)}%
          </p>
          <p className="text-[11px] text-ink-muted">
            +{formatCompactNumber(health?.total_faucet_14d ?? 0)} / -{formatCompactNumber(health?.total_sink_14d ?? 0)} MLC
          </p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-1.5 text-ink-muted">
            <AlertTriangle className="h-4 w-4 text-rose-500" /> Cảnh báo Dư bất thường
          </p>
          <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-rose-600">
            {health?.anomaly_count ?? 0}
          </p>
          <p className="text-[11px] text-ink-muted">
            Ngưỡng: &gt; {formatCompactNumber(health?.inflation_threshold_mlc ?? 50000)} MLC
          </p>
        </div>
      </div>

      {/* Faucet vs Sink 14-day Chart */}
      <section className="card space-y-3 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-ink">Biểu đồ Tiền tạo ra (Faucet) vs Tiền tiêu đi (Sink) — 14 ngày</h2>
            <p className="text-[11px] text-ink-muted">Theo dõi cân bằng cung cầu Xu Học tập theo ngày thực tế</p>
          </div>
          <button type="button" onClick={() => void loadHealth()} className="btn-secondary h-8 px-2.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={health?.daily_series || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="faucet_mlc" name="Tiền tạo ra (MLC)" fill="#10B981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="sink_mlc" name="Tiền tiêu đi (MLC)" fill="#F43F5E" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Top Accounts + Rebase Tool */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card space-y-3 p-4 lg:col-span-7">
          <h3 className="text-sm font-bold text-ink">Top tài khoản giàu nhất & Cảnh báo lạm phát</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-[11px] text-ink-muted">
                <tr>
                  <th className="py-2 pr-2">Tài khoản</th>
                  <th className="py-2 pr-2">Vai trò</th>
                  <th className="py-2 pr-2 text-right">MLC</th>
                  <th className="py-2 text-right">MLG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(health?.top_accounts || []).map((acc) => (
                  <tr key={acc.user_id}>
                    <td className="py-2 pr-2">
                      <p className="font-semibold text-ink">
                        {acc.full_name}{' '}
                        {acc.is_anomaly && (
                          <span className="ml-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                            Dư bất thường
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-ink-muted">@{acc.username}</p>
                    </td>
                    <td className="py-2 pr-2 text-ink-secondary">{roleLabel(acc.role)}</td>
                    <td className="py-2 pr-2 text-right font-mono font-bold tabular-nums text-amber-600">
                      {formatExactNumber(acc.mlc_balance)}
                    </td>
                    <td className="py-2 text-right font-mono font-bold tabular-nums text-violet-600">
                      {formatExactNumber(acc.mlg_balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card space-y-3 p-4 lg:col-span-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Scale className="h-4 w-4 text-amber-500" />
            Tái cân bằng Lạm phát (Admin Rebase)
          </h3>
          <p className="text-[11px] text-ink-muted">
            Quy đổi các tài khoản có số dư lạm phát cũ vượt ngưỡng về mặt bằng giá trị mới, tự động sao lưu Snapshot và gửi thư thông báo minh bạch.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Ngưỡng ảnh hưởng (MLC)</label>
              <input
                type="number"
                className="input text-xs"
                value={thresholdMlc}
                onChange={(e) => setThresholdMlc(Number(e.target.value) || 50000)}
              />
            </div>
            <div>
              <label className="label">Tỷ lệ quy đổi phần vượt</label>
              <input
                type="number"
                step="0.005"
                min="0.001"
                max="1"
                className="input text-xs"
                value={scaleRatio}
                onChange={(e) => setScaleRatio(Number(e.target.value) || 0.01)}
              />
            </div>
          </div>
          <div>
            <label className="label">Trần tối đa sau quy đổi (MLC)</label>
            <input
              type="number"
              className="input text-xs"
              value={hardCapMlc}
              onChange={(e) => setHardCapMlc(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Lý do công khai gửi tới người dùng</label>
            <input
              className="input text-xs"
              placeholder="VD: Chuẩn hóa kinh tế v3.0 theo mốc 100 MLC/bài thi"
              value={rebaseReason}
              onChange={(e) => setRebaseReason(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={runningRebase}
              onClick={() => void handleRunRebase(true)}
              className="btn-secondary flex-1 text-xs"
            >
              Xem trước (Dry Run)
            </button>
            <button
              type="button"
              disabled={runningRebase}
              onClick={() => void handleRunRebase(false)}
              className="btn-accent flex-1 text-xs"
            >
              Thực thi Chuẩn hóa
            </button>
          </div>
          {previewResult && (
            <div className="rounded-xl border border-amber-300/70 bg-amber-50/60 p-3 text-[11px] dark:border-amber-800/60 dark:bg-amber-950/30">
              <p className="font-bold text-ink">
                Ảnh hưởng: {previewResult.affected_count} tài khoản · Thu hồi {formatExactNumber(previewResult.total_removed_mlc)} MLC
              </p>
              {previewResult.preview.slice(0, 4).map((p) => (
                <p key={p.user_id} className="mt-0.5 font-mono text-ink-secondary">
                  {formatExactNumber(p.before_mlc)} → {formatExactNumber(p.after_mlc)} MLC
                </p>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

// =========================================================================
// 3. SYSTEM OPERATIONS (BROADCAST BANNER, MAINTENANCE MODE & CONTENT GOVERNANCE)
// =========================================================================

export const AdminSystemOpsPanel: React.FC = () => {
  const toast = useToast();
  const [broadcasts, setBroadcasts] = useState<SystemBroadcastItem[]>([]);
  const [maintenance, setMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');

  const [level, setLevel] = useState<'info' | 'maintenance' | 'event'>('info');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');

  const [contentKind, setContentKind] = useState<'exams' | 'library'>('exams');
  const [contentQuery, setContentQuery] = useState('');
  const [contentItems, setContentItems] = useState<Array<Record<string, unknown>>>([]);

  const loadOps = useCallback(async () => {
    try {
      const [bcRes, cntRes] = await Promise.all([
        getAdminBroadcasts(),
        getAdminContentModeration(contentKind, contentQuery || undefined),
      ]);
      setBroadcasts(bcRes.items || []);
      setMaintenance(Boolean(bcRes.maintenance_mode));
      setMaintenanceMsg(bcRes.maintenance_message || '');
      setContentItems(cntRes.items || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được dữ liệu vận hành.');
    }
  }, [contentKind, contentQuery, toast]);

  useEffect(() => {
    void loadOps();
  }, [loadOps]);

  const handleToggleMaintenance = async () => {
    try {
      const res = await setAdminMaintenanceMode(!maintenance, maintenanceMsg);
      setMaintenance(res.maintenance_mode);
      toast.success(res.maintenance_mode ? 'Đã BẬT chế độ bảo trì.' : 'Đã TẮT chế độ bảo trì.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật bảo trì.');
    }
  };

  const handleCreateBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    try {
      await createAdminBroadcast({ level, title: title.trim(), message: message.trim() });
      toast.success('Đã phát Thông báo toàn hệ thống!');
      setTitle('');
      setMessage('');
      void loadOps();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể phát thông báo.');
    }
  };

  const handleHideBroadcast = async (id: string) => {
    try {
      await deleteAdminBroadcast(id);
      toast.info('Đã ẩn banner thông báo.');
      void loadOps();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi ẩn thông báo.');
    }
  };

  const handleQuickContentToggle = async (
    id: string,
    patch: { is_published?: boolean; is_verified?: boolean; is_hidden?: boolean }
  ) => {
    try {
      await patchAdminContentModeration(contentKind, id, patch);
      toast.success('Đã cập nhật trạng thái nội dung.');
      void loadOps();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật nội dung.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Global Broadcast Banner Composer */}
        <form onSubmit={handleCreateBroadcast} className="card space-y-3 p-5 lg:col-span-7">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Megaphone className="h-4 w-4 text-accent-600" />
            Thông báo toàn hệ thống (Global Broadcast Banner)
          </h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as 'info' | 'maintenance' | 'event')}
              className="input text-xs"
            >
              <option value="info">Thông tin</option>
              <option value="event">Sự kiện</option>
              <option value="maintenance">Cảnh báo / Bảo trì</option>
            </select>
            <input
              className="input text-xs sm:col-span-2"
              placeholder="Tiêu đề ngắn gọn..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <input
            className="input text-xs"
            placeholder="Nội dung hiển thị trên thanh đầu trang cho toàn bộ người dùng..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
          />
          <button type="submit" className="btn-accent text-xs">
            <Sparkles className="h-3.5 w-3.5" /> Phát Banner ngay
          </button>

          {broadcasts.length > 0 && (
            <div className="space-y-1.5 border-t border-line pt-3">
              {broadcasts.slice(0, 5).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted/40 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      [{b.level.toUpperCase()}] {b.title}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">{b.message}</p>
                  </div>
                  {b.is_active ? (
                    <button
                      type="button"
                      onClick={() => void handleHideBroadcast(b.id)}
                      className="btn-ghost shrink-0 px-2 py-1 text-[11px] text-rose-600"
                    >
                      Tắt
                    </button>
                  ) : (
                    <span className="text-[10px] text-ink-muted">Đã tắt</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Maintenance Mode Switch */}
        <div className="card space-y-3 p-5 lg:col-span-5">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Wrench className="h-4 w-4 text-rose-500" />
            Công tắc Chế độ Bảo trì
          </h2>
          <p className="text-[11px] text-ink-muted">
            Khi bật, thanh cảnh báo bảo trì hiển thị ngay lập tức trên toàn hệ thống theo thời gian thực.
          </p>
          <textarea
            rows={3}
            className="input text-xs"
            value={maintenanceMsg}
            onChange={(e) => setMaintenanceMsg(e.target.value)}
            placeholder="Thông điệp bảo trì hiển thị cho người học..."
          />
          <button
            type="button"
            onClick={() => void handleToggleMaintenance()}
            className={`w-full rounded-xl px-4 py-2.5 text-xs font-bold text-white transition-colors ${
              maintenance ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {maintenance ? 'Đang BẬT Bảo trì — Bấm để TẮT' : 'Bật Chế độ Bảo trì toàn hệ thống'}
          </button>
        </div>
      </div>

      {/* Quick Content Governance */}
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
            <Activity className="h-4 w-4 text-indigo-500" />
            Quản trị Nội dung nhanh (Đề thi & Học liệu Mô phỏng)
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={contentKind}
              onChange={(e) => setContentKind(e.target.value as 'exams' | 'library')}
              className="input h-8 text-xs"
            >
              <option value="exams">Kho Đề thi</option>
              <option value="library">Thư viện Mô phỏng</option>
            </select>
            <input
              className="input h-8 w-44 text-xs"
              placeholder="Lọc theo tiêu đề..."
              value={contentQuery}
              onChange={(e) => setContentQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="divide-y divide-line">
          {contentItems.slice(0, 20).map((it) => {
            const id = String(it.id || '');
            const isPub = Boolean(it.is_published);
            const isVer = Boolean(it.is_verified);
            const isHid = Boolean(it.is_hidden);
            return (
              <div key={id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{String(it.title || 'Không tiêu đề')}</p>
                  <p className="text-[11px] text-ink-muted">
                    {String(it.subject || 'Chung')}
                    {it.share_code ? ` · Mã ${String(it.share_code)}` : ''}
                    {it.creator_name ? ` · ${String(it.creator_name)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {contentKind === 'exams' ? (
                    <button
                      type="button"
                      onClick={() => void handleQuickContentToggle(id, { is_published: !isPub })}
                      className="btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      {isPub ? (
                        <>
                          <EyeOff className="h-3 w-3" /> Ẩn đề
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" /> Hiện đề
                        </>
                      )}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleQuickContentToggle(id, { is_verified: !isVer })}
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {isVer ? 'Bỏ duyệt' : 'Duyệt chuẩn'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickContentToggle(id, { is_hidden: !isHid })}
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {isHid ? 'Hiện lại' : 'Ẩn'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

// =========================================================================
// 4. USER SECURITY, WALLET INSPECTOR & 1-CLICK SNAPSHOT RESTORE MODAL
// =========================================================================

export const AdminUserSecurityModal: React.FC<{
  user: User | null;
  onClose: () => void;
}> = ({ user, onClose }) => {
  const toast = useToast();
  const [wallet, setWallet] = useState<UserWallet | null>(null);
  const [ledger, setLedger] = useState<RewardLedgerEntry[]>([]);
  const [snapshots, setSnapshots] = useState<ProfileSnapshotItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [wlRes, snapRes] = await Promise.all([
        getAdminUserWalletLedger(user.id),
        getAdminUserSnapshots(user.id),
      ]);
      setWallet(wlRes.wallet);
      setLedger(wlRes.ledger || []);
      setSnapshots(snapRes.items || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được hồ sơ bảo mật.');
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  if (!user) return null;

  const handleForceLogout = async () => {
    try {
      const res = await revokeAdminUserSessions(user.id, 'Quản trị viên thu hồi phiên đăng nhập');
      toast.success(res.message || 'Đã đăng xuất toàn bộ thiết bị.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể thu hồi phiên.');
    }
  };

  const handleRestoreSnap = async (snapId: string) => {
    try {
      const res = await restoreAdminUserSnapshot(user.id, snapId);
      toast.success(res.message || 'Đã khôi phục hồ sơ từ bản sao!');
      void loadDetails();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Khôi phục thất bại.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface text-xs text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Ví, Nhật ký Giao dịch & Khôi phục Hồ sơ — {user.full_name}
            </h3>
            <p className="text-[11px] text-ink-muted">
              @{user.username} · {roleLabel(user.role)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleForceLogout()}
              className="btn-secondary px-2.5 py-1.5 text-[11px] text-rose-600"
            >
              <LogOut className="h-3.5 w-3.5" /> Đăng xuất mọi thiết bị
            </button>
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-surface-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading && !wallet ? (
            <p className="py-8 text-center text-ink-muted">Đang tải dữ liệu ví và bản sao...</p>
          ) : (
            <>
              {wallet && (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="text-[11px] text-ink-muted">Xu Học tập</p>
                    <p className="font-mono text-base font-bold text-amber-600">
                      {formatExactNumber(wallet.balance)} MLC
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="text-[11px] text-ink-muted">Ngọc Tri Thức</p>
                    <p className="font-mono text-base font-bold text-violet-600">
                      {formatExactNumber(wallet.mlg_balance ?? 0)} MLG
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <p className="text-[11px] text-ink-muted">Vật phẩm / Chuỗi</p>
                    <p className="font-mono text-base font-bold text-ink">
                      {wallet.owned_items.length} đồ · {wallet.daily_streak} ngày
                    </p>
                  </div>
                </div>
              )}

              {/* Profile Snapshot 1-Click Recovery */}
              <div className="space-y-2">
                <h4 className="flex items-center gap-1.5 font-bold text-ink">
                  <RotateCcw className="h-4 w-4 text-accent-600" />
                  Bản sao dự phòng Hồ sơ ({snapshots.length})
                </h4>
                {snapshots.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line p-4 text-center text-ink-muted">
                    Chưa có bản sao tự động nào (hệ thống tự chụp trước các thay đổi lớn).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {snapshots.slice(0, 8).map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">
                            {formatDateTime(s.created_at)} · <span className="text-ink-muted">{s.trigger}</span>
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            {formatExactNumber(s.wallet_balance_mlc)} MLC · {formatExactNumber(s.wallet_balance_mlg)} MLG ·{' '}
                            {s.owned_items.length} vật phẩm · Chuỗi {s.daily_streak} ngày
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreSnap(s.id)}
                          className="btn-accent shrink-0 px-3 py-1.5 text-[11px]"
                        >
                          Khôi phục 1-click
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Dual-Currency Ledger */}
              <div className="space-y-2">
                <h4 className="flex items-center gap-1.5 font-bold text-ink">
                  <History className="h-4 w-4 text-emerald-500" />
                  Lịch sử biến động ví ({ledger.length})
                </h4>
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {ledger.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between rounded-lg border border-line bg-surface-muted/30 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{row.reason}</p>
                        <p className="text-[10px] text-ink-muted">{formatDateTime(row.created_at)}</p>
                      </div>
                      <div className="shrink-0 text-right font-mono font-bold">
                        {row.delta_mlc !== 0 && (
                          <span className={row.delta_mlc > 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {row.delta_mlc > 0 ? '+' : ''}
                            {formatExactNumber(row.delta_mlc)} MLC
                          </span>
                        )}
                        {row.delta_mlg !== 0 && (
                          <span className="ml-2 text-violet-600">
                            {row.delta_mlg > 0 ? '+' : ''}
                            {row.delta_mlg} MLG
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
