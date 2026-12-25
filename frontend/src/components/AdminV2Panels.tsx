import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Copy,
  Gift,
  Globe,
  History,
  Loader2,
  Mail,
  Package,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  createAdminGiftcode,
  deleteAdminGiftcode,
  getAdminAuditLogs,
  getAdminGiftcodeRedemptions,
  getAdminGiftcodes,
  getAdminSentMail,
  sendAdminMail,
  updateAdminGiftcode,
  updateAdminUserResources,
} from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { formatDateTime } from '@/lib/format';
import type {
  AdminAuditLogEntry,
  AdminGiftcodeItem,
  AdminSentMailRecord,
  ClassItem,
  GiftcodeRedemptionRecord,
  MailRewards,
  User,
} from '@/types';

function parseItemIds(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function formatRewardSummary(r?: MailRewards | null): string {
  if (!r) return 'Không có quà';
  const parts: string[] = [];
  if (r.mlc && r.mlc > 0) parts.push(`+${r.mlc.toLocaleString('vi-VN')} MLC`);
  if (r.mlg && r.mlg > 0) parts.push(`+${r.mlg.toLocaleString('vi-VN')} MLG`);
  if (r.exp && r.exp > 0) parts.push(`+${r.exp} EXP`);
  if (r.ai_boost && r.ai_boost > 0) parts.push(`+${r.ai_boost} AI Boost`);
  if (r.title) parts.push(`Danh hiệu: ${r.title}`);
  if (Array.isArray(r.items) && r.items.length > 0) parts.push(`${r.items.length} vật phẩm`);
  return parts.length > 0 ? parts.join(' · ') : 'Không có quà';
}

// ============================================================
// 1. Giftcode Manager Panel (Manual + Batch Generator + History)
// ============================================================
export function AdminGiftcodesPanel() {
  const toast = useToast();
  const [codes, setCodes] = useState<AdminGiftcodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [genMode, setGenMode] = useState<'single' | 'batch'>('single');
  const [codeInput, setCodeInput] = useState('');
  const [prefixInput, setPrefixInput] = useState('ML2026');
  const [batchCount, setBatchCount] = useState(5);
  const [description, setDescription] = useState('');
  const [mlc, setMlc] = useState(200);
  const [mlg, setMlg] = useState(0);
  const [exp, setExp] = useState(0);
  const [aiBoost, setAiBoost] = useState(0);
  const [titleReward, setTitleReward] = useState('');
  const [itemsRaw, setItemsRaw] = useState('');
  const [maxUses, setMaxUses] = useState(100);
  const [maxPerUser, setMaxPerUser] = useState(1);
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [historyTarget, setHistoryTarget] = useState<AdminGiftcodeItem | null>(null);
  const [redemptions, setRedemptions] = useState<GiftcodeRedemptionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminGiftcodes();
      const list = Array.isArray(res) ? res : res?.items || [];
      setCodes(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được danh sách Giftcode.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (genMode === 'single' && codeInput.trim().length < 3) {
      toast.warning('Nhập mã Giftcode tối thiểu 3 ký tự.');
      return;
    }
    setCreating(true);
    try {
      const rewards: MailRewards = {
        mlc: Math.max(0, Math.round(mlc || 0)),
        mlg: Math.max(0, Math.round(mlg || 0)),
        exp: Math.max(0, Math.round(exp || 0)),
        ai_boost: Math.max(0, Math.round(aiBoost || 0)),
        title: titleReward.trim() || undefined,
        items: parseItemIds(itemsRaw),
      };
      await createAdminGiftcode({
        ...(genMode === 'single'
          ? { code: codeInput.trim().toUpperCase() }
          : {
              prefix: prefixInput.trim().toUpperCase() || 'GIFT',
              batch_count: Math.max(1, Math.min(100, batchCount || 1)),
            }),
        description: description.trim() || undefined,
        rewards,
        max_uses: Math.max(1, Math.round(maxUses || 1)),
        max_per_user: Math.max(1, Math.round(maxPerUser || 1)),
        starts_at_ms: startsAt ? new Date(startsAt).getTime() : null,
        expires_at_ms: expiresAt ? new Date(expiresAt).getTime() : null,
        is_active: isActive,
      });
      toast.success(
        genMode === 'batch'
          ? `Đã sinh lô ${batchCount} Giftcode thành công!`
          : `Đã tạo Giftcode ${codeInput.trim().toUpperCase()}!`
      );
      setCodeInput('');
      setDescription('');
      await loadCodes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tạo được Giftcode.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (item: AdminGiftcodeItem) => {
    try {
      await updateAdminGiftcode(item.id, { is_active: !item.is_active });
      setCodes((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, is_active: !c.is_active } : c))
      );
      toast.success(item.is_active ? 'Đã tạm tắt Giftcode.' : 'Đã kích hoạt Giftcode.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được trạng thái.');
    }
  };

  const handleDelete = async (item: AdminGiftcodeItem) => {
    try {
      await deleteAdminGiftcode(item.id);
      setCodes((prev) => prev.filter((c) => c.id !== item.id));
      toast.success(`Đã xóa Giftcode ${item.code}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xóa được Giftcode.');
    }
  };

  const openHistory = async (item: AdminGiftcodeItem) => {
    setHistoryTarget(item);
    setLoadingHistory(true);
    setRedemptions([]);
    try {
      const res = await getAdminGiftcodeRedemptions(item.id);
      setRedemptions(Array.isArray(res) ? res : res?.items || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được lịch sử đổi mã.');
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Creator Card */}
      <form onSubmit={handleCreate} className="card space-y-4 p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-ink">Tạo mới / Sinh lô Giftcode</h2>
          </div>
          <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
            <button
              type="button"
              onClick={() => setGenMode('single')}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                genMode === 'single' ? 'bg-accent-600 text-white' : 'text-ink-secondary'
              }`}
            >
              Tạo mã thủ công
            </button>
            <button
              type="button"
              onClick={() => setGenMode('batch')}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                genMode === 'batch' ? 'bg-accent-600 text-white' : 'text-ink-secondary'
              }`}
            >
              Sinh lô ngẫu nhiên
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {genMode === 'single' ? (
            <div className="sm:col-span-2">
              <label className="label">Mã Giftcode</label>
              <input
                className="input font-mono uppercase"
                placeholder="VD: SUMMER2026"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                required
              />
            </div>
          ) : (
            <>
              <div>
                <label className="label">Tiền tố (Prefix)</label>
                <input
                  className="input font-mono uppercase"
                  placeholder="ML2026"
                  value={prefixInput}
                  onChange={(e) => setPrefixInput(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div>
                <label className="label">Số lượng mã sinh (1–100)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="input font-mono"
                  value={batchCount}
                  onChange={(e) => setBatchCount(Number(e.target.value) || 1)}
                />
              </div>
            </>
          )}

          <div>
            <label className="label">Tổng lượt dùng tối đa</label>
            <input
              type="number"
              min={1}
              className="input font-mono"
              value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value) || 1)}
            />
          </div>
          <div>
            <label className="label">Lượt / mỗi tài khoản</label>
            <input
              type="number"
              min={1}
              max={50}
              className="input font-mono"
              value={maxPerUser}
              onChange={(e) => setMaxPerUser(Number(e.target.value) || 1)}
            />
          </div>
        </div>

        {/* Reward Fields */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label className="label">Thưởng MLC (Xu)</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={mlc}
              onChange={(e) => setMlc(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Thưởng MLG (Ngọc)</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={mlg}
              onChange={(e) => setMlg(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Thưởng EXP</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={exp}
              onChange={(e) => setExp(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Vé AI Boost</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={aiBoost}
              onChange={(e) => setAiBoost(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Danh hiệu tặng (tùy chọn)</label>
            <input
              className="input font-mono"
              placeholder="VD: title_hoc_gia"
              value={titleReward}
              onChange={(e) => setTitleReward(e.target.value)}
            />
          </div>
          <div>
            <label className="label">ID Vật phẩm (cách dấu phẩy)</label>
            <input
              className="input font-mono"
              placeholder="theme:cyberpunk, pet_cu_tri_thuc"
              value={itemsRaw}
              onChange={(e) => setItemsRaw(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Bắt đầu từ (tùy chọn)</label>
            <input
              type="datetime-local"
              className="input"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Hết hạn lúc (tùy chọn)</label>
            <input
              type="datetime-local"
              className="input"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Ghi chú sự kiện</label>
            <input
              className="input"
              placeholder="VD: Quà khai giảng năm học mới"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-ink-secondary">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Kích hoạt ngay sau khi tạo
          </label>
          <button type="submit" disabled={creating} className="btn-accent min-h-[38px] px-4 text-xs">
            <Plus className="h-3.5 w-3.5" />
            {creating
              ? 'Đang tạo...'
              : genMode === 'batch'
              ? `Sinh ${batchCount} Giftcode`
              : 'Tạo Giftcode'}
          </button>
        </div>
      </form>

      {/* Giftcode Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-semibold text-ink">Danh sách Giftcode ({codes.length})</p>
          <button type="button" onClick={() => void loadCodes()} className="btn-ghost px-2 py-1 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-surface-muted/60 text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Mã</th>
                <th className="px-4 py-3 font-medium">Phần thưởng</th>
                <th className="px-4 py-3 font-medium text-right">Đã đổi / Tối đa</th>
                <th className="px-4 py-3 font-medium">Hạn dùng</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    Đang tải danh sách Giftcode...
                  </td>
                </tr>
              ) : codes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink-muted">
                    Chưa có Giftcode nào.
                  </td>
                </tr>
              ) : (
                codes.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <code className="rounded bg-surface-muted px-2 py-0.5 font-mono font-bold text-ink">
                          {c.code}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(c.code);
                            toast.success(`Đã sao chép ${c.code}`);
                          }}
                          className="text-ink-muted hover:text-ink"
                          title="Sao chép mã"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {c.description && (
                        <p className="mt-0.5 text-[11px] text-ink-muted">{c.description}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">{formatRewardSummary(c.rewards)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <strong>{c.used_count}</strong> / {c.max_uses}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {c.expires_at_ms
                        ? formatDateTime(new Date(c.expires_at_ms).toISOString())
                        : 'Không giới hạn'}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(c)}
                        className={c.is_active ? 'badge-success' : 'badge-neutral'}
                      >
                        {c.is_active ? 'Đang bật' : 'Đã tắt'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openHistory(c)}
                          className="btn-secondary min-h-[28px] px-2 py-1 text-[11px]"
                        >
                          <History className="h-3 w-3" /> Lịch sử
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(c)}
                          className="btn-ghost px-2 py-1 text-[11px] text-status-danger"
                          title="Xóa Giftcode"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Redemption History Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/55 p-4"
          onClick={() => setHistoryTarget(null)}
        >
          <div
            className="card max-h-[82vh] w-full max-w-xl space-y-4 overflow-y-auto p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                Lịch sử đổi mã <code className="font-mono text-accent-600">{historyTarget.code}</code>
              </h3>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {loadingHistory ? (
              <div className="flex items-center justify-center py-8 text-xs text-ink-muted">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Đang tải...
              </div>
            ) : redemptions.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">
                Chưa có người dùng nào đổi mã này.
              </p>
            ) : (
              <div className="divide-y divide-line text-xs">
                {redemptions.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-semibold text-ink">
                        {r.full_name || r.username || r.user_id}
                      </p>
                      {r.email && <p className="text-[11px] text-ink-muted">{r.email}</p>}
                    </div>
                    <span className="text-[11px] text-ink-muted">
                      {formatDateTime(r.redeemed_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// 2. Account Resource Manager Modal (MLC, Shop Items, Role, Mute/Lock)
// ============================================================
export function AdminUserResourceModal({
  user,
  onClose,
  onSaved,
}: {
  user: User | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [mlcMode, setMlcMode] = useState<'add' | 'sub' | 'set'>('add');
  const [mlcAmount, setMlcAmount] = useState(0);
  const [mlgMode, setMlgMode] = useState<'add' | 'sub' | 'set'>('add');
  const [mlgAmount, setMlgAmount] = useState(0);
  const [grantItems, setGrantItems] = useState('');
  const [revokeItems, setRevokeItems] = useState('');
  const [role, setRole] = useState<User['role']>(user?.role || 'STUDENT');
  const [locked, setLocked] = useState(user ? !user.is_active : false);
  const [muteHours, setMuteHours] = useState(0);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setMlcMode('add');
    setMlcAmount(0);
    setMlgMode('add');
    setMlgAmount(0);
    setGrantItems('');
    setRevokeItems('');
    setRole(user.role);
    setLocked(!user.is_active);
    setMuteHours(0);
    setReason('');
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      toast.warning('Vui lòng ghi rõ lý do điều chỉnh để lưu Nhật ký Quản trị.');
      return;
    }
    setSaving(true);
    try {
      await updateAdminUserResources(user.id, {
        ...(mlcAmount > 0 || mlcMode === 'set'
          ? { mlc_mode: mlcMode, mlc_amount: Math.max(0, Math.round(mlcAmount)) }
          : {}),
        ...(mlgAmount > 0 || mlgMode === 'set'
          ? { mlg_mode: mlgMode, mlg_amount: Math.max(0, Math.round(mlgAmount)) }
          : {}),
        grant_items: parseItemIds(grantItems),
        revoke_items: parseItemIds(revokeItems),
        role: role.toLowerCase() as 'student' | 'teacher' | 'moderator' | 'admin' | 'super_admin',
        locked,
        muted_until_ms: muteHours > 0 ? Date.now() + muteHours * 3_600_000 : null,
        reason: reason.trim(),
      });
      toast.success(`Đã cập nhật tài nguyên tài khoản ${user.username}.`);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được tài nguyên.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-950/60 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="card max-h-[88vh] w-full max-w-lg space-y-4 overflow-y-auto p-6 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-accent-600" />
            <div>
              <h3 className="text-base font-bold text-ink">
                Điều chỉnh tài nguyên: {user.full_name || user.username}
              </h3>
              <p className="font-mono text-[11px] text-ink-muted">
                @{user.username} · {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* MLC Adjustment */}
        <div className="grid gap-3 rounded-xl border border-line bg-surface-muted/35 p-3 sm:grid-cols-2">
          <div>
            <label className="label flex items-center gap-1">
              <Coins className="h-3.5 w-3.5 text-amber-500" /> Thao tác MLC
            </label>
            <select
              className="input"
              value={mlcMode}
              onChange={(e) => setMlcMode(e.target.value as 'add' | 'sub' | 'set')}
            >
              <option value="add">Cộng thêm (+ MLC)</option>
              <option value="sub">Trừ bớt (− MLC)</option>
              <option value="set">Đặt số dư cố định (= MLC)</option>
            </select>
          </div>
          <div>
            <label className="label">Số lượng MLC</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={mlcAmount}
              onChange={(e) => setMlcAmount(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-fuchsia-500" /> Thao tác MLG (Ngọc)
            </label>
            <select
              className="input"
              value={mlgMode}
              onChange={(e) => setMlgMode(e.target.value as 'add' | 'sub' | 'set')}
            >
              <option value="add">Cộng thêm (+ MLG)</option>
              <option value="sub">Trừ bớt (− MLG)</option>
              <option value="set">Đặt cố định (= MLG)</option>
            </select>
          </div>
          <div>
            <label className="label">Số lượng MLG</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={mlgAmount}
              onChange={(e) => setMlgAmount(Number(e.target.value) || 0)}
            />
          </div>
        </div>

        {/* Grant / Revoke Items */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label flex items-center gap-1">
              <Package className="h-3.5 w-3.5 text-emerald-600" /> Cấp vật phẩm / chủ đề
            </label>
            <input
              className="input font-mono"
              placeholder="theme:nebula, pet_rong_ngoc_bich"
              value={grantItems}
              onChange={(e) => setGrantItems(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Thu hồi vật phẩm (ID)</label>
            <input
              className="input font-mono"
              placeholder="theme:cyberpunk"
              value={revokeItems}
              onChange={(e) => setRevokeItems(e.target.value)}
            />
          </div>
        </div>

        {/* Role & Lock / Mute */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Vai trò</label>
            <select
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value as User['role'])}
            >
              <option value="STUDENT">Học sinh</option>
              <option value="TEACHER">Giáo viên</option>
              <option value="MODERATOR">Kiểm duyệt viên</option>
              <option value="ADMIN">Quản trị viên</option>
              <option value="SUPER_ADMIN">Quản trị cấp cao</option>
            </select>
          </div>
          <div>
            <label className="label">Cấm chat (số giờ, 0 = không)</label>
            <input
              type="number"
              min={0}
              max={8760}
              className="input font-mono"
              value={muteHours}
              onChange={(e) => setMuteHours(Number(e.target.value) || 0)}
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink">
              <input
                type="checkbox"
                checked={locked}
                onChange={(e) => setLocked(e.target.checked)}
              />
              Khóa tài khoản
            </label>
          </div>
        </div>

        <div>
          <label className="label">Lý do điều chỉnh (bắt buộc lưu Audit Log)</label>
          <input
            className="input"
            placeholder="VD: Bồi hoàn MLC sự cố phòng thi / Thưởng giải nhất"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Hủy
          </button>
          <button type="submit" disabled={saving} className="btn-accent text-xs">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {saving ? 'Đang áp dụng...' : 'Áp dụng thay đổi'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================
// 3. Mail & Global Broadcast Composer Panel
// ============================================================
export function AdminMailComposerPanel({ users }: { users: User[] }) {
  const toast = useToast();
  const [scope, setScope] = useState<'users' | 'classroom' | 'global'>('global');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classroomId, setClassroomId] = useState('');

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mlc, setMlc] = useState(0);
  const [exp, setExp] = useState(0);
  const [aiBoost, setAiBoost] = useState(0);
  const [itemsRaw, setItemsRaw] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [sending, setSending] = useState(false);

  const [sentList, setSentList] = useState<AdminSentMailRecord[]>([]);
  const [loadingSent, setLoadingSent] = useState(true);

  const loadSent = useCallback(async () => {
    setLoadingSent(true);
    try {
      const [sentRes, clsRes] = await Promise.allSettled([
        getAdminSentMail(),
        api.get<ClassItem[] | { classes?: ClassItem[] }>('/api/classes'),
      ]);
      if (sentRes.status === 'fulfilled') {
        setSentList(Array.isArray(sentRes.value) ? sentRes.value : sentRes.value?.items || []);
      }
      if (clsRes.status === 'fulfilled') {
        const list = Array.isArray(clsRes.value) ? clsRes.value : clsRes.value?.classes || [];
        setClasses(list);
        if (list.length > 0 && !classroomId) setClassroomId(list[0].id);
      }
    } finally {
      setLoadingSent(false);
    }
  }, [classroomId]);

  useEffect(() => {
    void loadSent();
  }, [loadSent]);

  const toggleUserPick = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast.warning('Nhập đầy đủ tiêu đề và nội dung thư.');
      return;
    }
    if (scope === 'users' && selectedUserIds.length === 0) {
      toast.warning('Chọn ít nhất 1 người nhận.');
      return;
    }
    if (scope === 'classroom' && !classroomId) {
      toast.warning('Chọn lớp học nhận thư.');
      return;
    }

    setSending(true);
    try {
      const items = parseItemIds(itemsRaw);
      const hasReward = mlc > 0 || exp > 0 || aiBoost > 0 || items.length > 0;
      const res = await sendAdminMail({
        scope,
        target_user_ids: scope === 'users' ? selectedUserIds : undefined,
        classroom_id: scope === 'classroom' ? classroomId : undefined,
        title: title.trim(),
        body: body.trim(),
        rewards: hasReward
          ? {
              mlc: Math.max(0, Math.round(mlc)),
              exp: Math.max(0, Math.round(exp)),
              ai_boost: Math.max(0, Math.round(aiBoost)),
              items,
            }
          : undefined,
        expires_at_ms: expiresAt ? new Date(expiresAt).getTime() : null,
      });
      toast.success(
        scope === 'global'
          ? 'Đã phát thông báo & quà toàn hệ thống!'
          : `Đã gửi thư thành công (${res.sent_count ?? 1} đối tượng)!`
      );
      setTitle('');
      setBody('');
      setMlc(0);
      setExp(0);
      setAiBoost(0);
      setItemsRaw('');
      setSelectedUserIds([]);
      await loadSent();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được thư.');
    } finally {
      setSending(false);
    }
  };

  const filteredCandidates = users
    .filter((u) => {
      const q = userSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 12);

  return (
    <div className="space-y-5">
      <form onSubmit={handleSend} className="card space-y-4 p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Mail className="h-4 w-4 text-accent-600" />
            Soạn thư & Gửi quà đính kèm
          </h2>
          <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
            {(
              [
                { id: 'global', label: 'Toàn hệ thống', icon: Globe },
                { id: 'classroom', label: 'Theo lớp học', icon: Users },
                { id: 'users', label: 'Người dùng chỉ định', icon: Sparkles },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold ${
                    scope === opt.id ? 'bg-accent-600 text-white' : 'text-ink-secondary'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {scope === 'classroom' && (
          <div>
            <label className="label">Chọn lớp học nhận thư</label>
            <select
              className="input max-w-md"
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
            >
              <option value="">— Chọn lớp —</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.join_code})
                </option>
              ))}
            </select>
          </div>
        )}

        {scope === 'users' && (
          <div className="space-y-2 rounded-xl border border-line bg-surface-muted/35 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">
                Chọn người nhận ({selectedUserIds.length} đã chọn)
              </span>
              <input
                className="input w-56 py-1 text-xs"
                placeholder="Lọc tên / email..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {filteredCandidates.map((u) => {
                const picked = selectedUserIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUserPick(u.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      picked
                        ? 'border-accent-600 bg-accent-600 text-white'
                        : 'border-line bg-surface text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {u.full_name || u.username} (@{u.username})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="label">Tiêu đề thư</label>
            <input
              className="input"
              placeholder="VD: Quà chúc mừng tuần mới từ MetaLearn AI"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">Hạn nhận quà (tùy chọn)</label>
            <input
              type="datetime-local"
              className="input"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label">Nội dung thư</label>
          <textarea
            rows={3}
            className="input"
            placeholder="Nhập thông báo chi tiết hoặc lời chúc gửi tới người nhận..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="label">Quà MLC</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={mlc}
              onChange={(e) => setMlc(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Quà EXP</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={exp}
              onChange={(e) => setExp(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">Vé AI Boost</label>
            <input
              type="number"
              min={0}
              className="input font-mono"
              value={aiBoost}
              onChange={(e) => setAiBoost(Number(e.target.value) || 0)}
            />
          </div>
          <div>
            <label className="label">ID Vật phẩm đính kèm</label>
            <input
              className="input font-mono"
              placeholder="theme:sakura, banner_song_bien_xanh"
              value={itemsRaw}
              onChange={(e) => setItemsRaw(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={sending} className="btn-accent min-h-[38px] px-5 text-xs">
            <Send className="h-3.5 w-3.5" />
            {sending ? 'Đang gửi...' : 'Gửi thư & Quà'}
          </button>
        </div>
      </form>

      {/* Sent Broadcasts History */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-semibold text-ink">Thư & Broadcast đã gửi ({sentList.length})</p>
          <button type="button" onClick={() => void loadSent()} className="btn-ghost px-2 py-1 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSent ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-surface-muted/60 text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Tiêu đề</th>
                <th className="px-4 py-3 font-medium">Phạm vi</th>
                <th className="px-4 py-3 font-medium">Quà đính kèm</th>
                <th className="px-4 py-3 font-medium text-right">Đã nhận</th>
                <th className="px-4 py-3 font-medium">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loadingSent ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    Đang tải lịch sử gửi thư...
                  </td>
                </tr>
              ) : sentList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    Chưa có thư nào được gửi.
                  </td>
                </tr>
              ) : (
                sentList.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{m.title}</p>
                      <p className="line-clamp-1 text-[11px] text-ink-muted">{m.body}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge-neutral">
                        {m.scope === 'global'
                          ? 'Toàn hệ thống'
                          : m.scope === 'classroom'
                          ? 'Lớp học'
                          : m.target_summary || `${m.target_count ?? 1} người dùng`}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">{formatRewardSummary(m.rewards)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-accent-600">
                      {m.claimed_count ?? 0}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{formatDateTime(m.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 4. Persistent Admin Audit Logs Viewer
// ============================================================
export function AdminAuditLogsPanel() {
  const toast = useToast();
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const limit = 25;

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminAuditLogs({
        page,
        limit,
        action: actionFilter || undefined,
      });
      if (Array.isArray(res)) {
        setLogs(res);
        setTotal(res.length);
      } else {
        setLogs(Array.isArray(res?.items) ? res.items : []);
        setTotal(typeof res?.total === 'number' ? res.total : 0);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không tải được Nhật ký Quản trị.');
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-600" />
          <p className="text-sm font-semibold text-ink">
            Nhật ký Quản trị hệ thống ({total})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="input w-48 py-1.5 text-xs"
            value={actionFilter}
            onChange={(e) => {
              setPage(1);
              setActionFilter(e.target.value);
            }}
          >
            <option value="">Tất cả hành động</option>
            <option value="user_resources">Điều chỉnh tài nguyên</option>
            <option value="giftcode_create">Tạo Giftcode</option>
            <option value="giftcode_update">Cập nhật Giftcode</option>
            <option value="giftcode_delete">Xóa Giftcode</option>
            <option value="mail_send">Gửi thư / Broadcast</option>
          </select>
          <button type="button" onClick={() => void loadLogs()} className="btn-secondary px-2.5 py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-surface-muted/60 text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Thời gian</th>
                <th className="px-4 py-3 font-medium">Quản trị viên</th>
                <th className="px-4 py-3 font-medium">Hành động</th>
                <th className="px-4 py-3 font-medium">Đối tượng</th>
                <th className="px-4 py-3 font-medium">Lý do / Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    Đang tải nhật ký...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    Chưa có bản ghi nhật ký nào.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                      {formatDateTime(entry.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {entry.actor_name || entry.actor_id || 'Admin'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge-accent font-mono text-[10px]">{entry.action}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink-secondary">
                      {entry.target_label || entry.target_id || '—'}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      {entry.reason ||
                        (entry.metadata ? JSON.stringify(entry.metadata).slice(0, 120) : '—')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>
            Trang {page} / {totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary px-3 py-1 text-xs"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="btn-secondary px-3 py-1 text-xs"
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
