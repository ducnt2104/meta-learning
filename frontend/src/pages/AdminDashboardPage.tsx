import { useCallback, useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Activity,
  BarChart3,
  Edit3,
  Gift,
  History,
  KeyRound,
  Lock,
  Mail,
  Megaphone,
  MessageSquareText,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCog,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { SkeletonDashboard } from '@/components/Skeleton';
import { ConfirmModal } from '@/components/ConfirmModal';
import { EmptyState } from '@/components/EmptyState';
import {
  AdminAuditLogsPanel,
  AdminGiftcodesPanel,
  AdminMailComposerPanel,
  AdminUserResourceModal,
} from '@/components/AdminV2Panels';
import {
  AdminEconomyHealthPanel,
  AdminModerationPanel,
  AdminSystemOpsPanel,
  AdminUserSecurityModal,
} from '@/components/AdminV3Panels';
import { useToast } from '@/contexts/ToastContext';
import { api, getAdminFeedback, updateAdminFeedback } from '@/lib/api';
import { readSpreadsheetAsCsv } from '@/lib/export';
import { extractCsvUsers } from '@/lib/wasm';
import { formatDateTime, roleLabel } from '@/lib/format';
import {
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_STATUS_LABELS,
  type AdminStats,
  type ApiKeyInfo,
  type FeedbackCategory,
  type FeedbackItem,
  type FeedbackStatus,
  type User,
  type UserRole,
  type WasmCsvUserRow,
} from '@/types';

type AdminTab =
  | 'economy'
  | 'moderation'
  | 'users'
  | 'giftcodes'
  | 'ops'
  | 'mail'
  | 'audit'
  | 'keys'
  | 'feedback';

const FEEDBACK_STATUSES: FeedbackStatus[] = ['open', 'in_progress', 'resolved', 'closed'];

function normalizeFeedbackStatus(raw?: string): FeedbackStatus {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'in_progress' || v === 'in_review') return 'in_progress';
  if (v === 'resolved') return 'resolved';
  if (v === 'closed') return 'closed';
  return 'open';
}

function normalizeFeedbackCategory(raw?: string): FeedbackCategory {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'bug') return 'bug';
  if (v === 'feature') return 'feature';
  if (v === 'content') return 'content';
  if (v === 'ui' || v === 'ux') return 'ui';
  return 'other';
}

export function AdminDashboardPage() {
  const toast = useToast();
  const [tab, setTab] = useState<AdminTab>('keys');
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItem[]>([]);
  const [feedbackFilter, setFeedbackFilter] = useState<string>('ALL');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, { status: FeedbackStatus; admin_note: string }>>({});
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);

  // Key pool actions
  const [newApiKey, setNewApiKey] = useState('');
  const [addingKey, setAddingKey] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [deleteKeyTarget, setDeleteKeyTarget] = useState<ApiKeyInfo | null>(null);

  // User filters & modals
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [uForm, setUForm] = useState({ username: '', email: '', full_name: '', role: 'STUDENT' as UserRole, password: '' });
  const [editUserTarget, setEditUserTarget] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ full_name: '', email: '', role: 'STUDENT' as UserRole, is_active: true });
  const [resetUserTarget, setResetUserTarget] = useState<User | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null);
  const [resourceUserTarget, setResourceUserTarget] = useState<User | null>(null);
  const [securityUserTarget, setSecurityUserTarget] = useState<User | null>(null);

  // Bulk import
  const [bulkPreview, setBulkPreview] = useState<WasmCsvUserRow[] | null>(null);
  const [bulkErrors, setBulkErrors] = useState<Array<{ row: number; message: string }>>([]);
  const [importingBulk, setImportingBulk] = useState(false);
  const bulkFileRef = useRef<HTMLInputElement | null>(null);

  const fetchAll = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [sRes, kRes, uRes, fRes] = await Promise.allSettled([
        api.get<AdminStats>('/api/admin/stats'),
        api.get<ApiKeyInfo[] | { keys?: ApiKeyInfo[] }>('/api/admin/keys'),
        api.get<User[] | { users?: User[] }>('/api/admin/users'),
        getAdminFeedback({ limit: 100 }),
      ]);
      if (sRes.status === 'fulfilled') setStats(sRes.value);
      if (kRes.status === 'fulfilled') setKeys(Array.isArray(kRes.value) ? kRes.value : kRes.value?.keys || []);
      if (uRes.status === 'fulfilled') setUsers(Array.isArray(uRes.value) ? uRes.value : uRes.value?.users || []);
      if (fRes.status === 'fulfilled') {
        const rawList = Array.isArray(fRes.value) ? fRes.value : fRes.value?.items || [];
        const list = rawList.map((item) => ({
          ...item,
          category: normalizeFeedbackCategory(item.category),
          status: normalizeFeedbackStatus(item.status),
        }));
        setFeedbackItems(list);
        setFeedbackDrafts((prev) => {
          const next = { ...prev };
          for (const item of list) {
            if (!next[item.id]) {
              next[item.id] = { status: item.status, admin_note: item.admin_note || '' };
            }
          }
          return next;
        });
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => fetchAll(true), 12000);
    return () => clearInterval(t);
  }, [autoRefresh, fetchAll]);

  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newApiKey.trim()) return;
    setAddingKey(true);
    try {
      await api.post('/api/admin/keys', { key: newApiKey.trim(), api_key: newApiKey.trim() });
      setNewApiKey('');
      toast.success('Đã nạp Khóa AI vào nhóm hoạt động.');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể thêm Khóa AI.');
    } finally {
      setAddingKey(false);
    }
  };

  const handleTestKey = async (keyItem: ApiKeyInfo) => {
    setTestingKeyId(keyItem.id);
    try {
      const res = await api.post<{ ok?: boolean; latency_ms?: number; error?: string }>(
        `/api/admin/keys/${keyItem.id}/test`
      );
      if (res.ok === false) {
        toast.error(`Key lỗi: ${res.error || 'Không hợp lệ'}`);
      } else {
        toast.success(`Key hoạt động tốt (${res.latency_ms ?? 0}ms).`);
      }
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Kiểm tra key thất bại.');
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleResetKey = async (keyItem: ApiKeyInfo) => {
    try {
      await api.post(`/api/admin/keys/${keyItem.id}/reset`);
      toast.success('Đã khôi phục trạng thái khỏe cho key.');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi khôi phục key.');
    }
  };

  const handleDeleteKey = async () => {
    if (!deleteKeyTarget) return;
    try {
      await api.delete(`/api/admin/keys/${deleteKeyTarget.id}`);
      toast.success('Đã xóa key khỏi hệ thống.');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa key.');
    } finally {
      setDeleteKeyTarget(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/users', uForm);
      toast.success('Đã tạo tài khoản mới.');
      setShowCreateUser(false);
      setUForm({ username: '', email: '', full_name: '', role: 'STUDENT', password: '' });
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo người dùng.');
    }
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserTarget) return;
    try {
      await api.patch(`/api/admin/users/${editUserTarget.id}`, {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim(),
        role: editForm.role,
        is_active: editForm.is_active,
      });
      toast.success(`Đã cập nhật tài khoản ${editUserTarget.username}.`);
      setEditUserTarget(null);
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật người dùng.');
    }
  };

  const handleToggleLock = async (user: User) => {
    try {
      await api.patch(`/api/admin/users/${user.id}`, { is_active: !user.is_active });
      toast.success(user.is_active ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserTarget || resetPw.length < 6) return;
    try {
      await api.post(`/api/admin/users/${resetUserTarget.id}/reset-password`, {
        new_password: resetPw,
        password: resetPw,
      });
      toast.success(`Đã đặt lại mật khẩu cho ${resetUserTarget.username}.`);
      setResetUserTarget(null);
      setResetPw('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu.');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    try {
      await api.delete(`/api/admin/users/${deleteUserTarget.id}`);
      toast.success('Đã xóa tài khoản.');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa người dùng.');
    } finally {
      setDeleteUserTarget(null);
    }
  };

  const handleBulkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const csvText = await readSpreadsheetAsCsv(file);
      const parsed = await extractCsvUsers(csvText);
      setBulkPreview(parsed.users || []);
      setBulkErrors(parsed.errors || []);
      setTab('users');
      toast.info(`Đã đọc ${parsed.users.length} tài khoản hợp lệ từ "${file.name}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc tệp Excel/CSV.');
    } finally {
      if (bulkFileRef.current) bulkFileRef.current.value = '';
    }
  };

  const handleConfirmBulkImport = async () => {
    if (!bulkPreview || bulkPreview.length === 0) return;
    setImportingBulk(true);
    try {
      const res = await api.post<{ created?: number; skipped?: number }>('/api/admin/users/bulk', {
        users: bulkPreview,
      });
      toast.success(`Nhập hoàn tất: tạo mới ${res.created ?? bulkPreview.length}, bỏ qua ${res.skipped ?? 0}.`);
      setBulkPreview(null);
      setBulkErrors([]);
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nhập hàng loạt.');
    } finally {
      setImportingBulk(false);
    }
  };

  const handleSaveFeedback = async (item: FeedbackItem) => {
    const draft = feedbackDrafts[item.id];
    if (!draft) return;
    setSavingFeedbackId(item.id);
    try {
      const updatedRaw = await updateAdminFeedback(item.id, {
        status: draft.status,
        admin_note: draft.admin_note.trim() || undefined,
      });
      const updated: FeedbackItem = {
        ...updatedRaw,
        category: normalizeFeedbackCategory(updatedRaw.category),
        status: normalizeFeedbackStatus(updatedRaw.status),
      };
      setFeedbackItems((prev) => prev.map((f) => (f.id === item.id ? updated : f)));
      toast.success('Đã cập nhật trạng thái góp ý.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể cập nhật góp ý.');
    } finally {
      setSavingFeedbackId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      u.username.toLowerCase().includes(q) ||
      (u.full_name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q);
    return matchRole && matchQ;
  });

  const usersScrollRef = useRef<HTMLDivElement | null>(null);
  const useVirtualUsers = filteredUsers.length > 25;
  const userRowVirtualizer = useVirtualizer({
    count: useVirtualUsers ? filteredUsers.length : 0,
    getScrollElement: () => usersScrollRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });
  const virtualUserItems = useVirtualUsers ? userRowVirtualizer.getVirtualItems() : [];
  const virtualPadTop = virtualUserItems.length > 0 ? virtualUserItems[0].start : 0;
  const virtualPadBottom =
    virtualUserItems.length > 0
      ? Math.max(0, userRowVirtualizer.getTotalSize() - virtualUserItems[virtualUserItems.length - 1].end)
      : 0;
  const visibleUsers = useVirtualUsers
    ? virtualUserItems.map((vi) => filteredUsers[vi.index]).filter(Boolean)
    : filteredUsers;

  const filteredFeedback = feedbackItems.filter(
    (f) => feedbackFilter === 'ALL' || f.status === feedbackFilter
  );

  const openFeedbackCount = feedbackItems.filter((f) => f.status === 'open').length;

  if (loading) {
    return (
      <Layout>
        <SkeletonDashboard />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Quản trị Hệ thống</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Quản lý tài khoản, khóa AI và phản hồi người dùng gửi tới Đội ngũ DNT.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="rounded accent-accent-600"
              />
              Tự làm mới (12s)
            </label>
            <button type="button" onClick={() => fetchAll(true)} className="btn-secondary min-h-[36px] px-3 py-1.5 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Làm mới
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        {stats && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Người dùng', value: stats.total_users ?? stats.users ?? 0 },
              { label: 'Giáo viên', value: stats.teacher_count ?? stats.teachers ?? 0 },
              { label: 'Học sinh', value: stats.student_count ?? stats.students ?? 0 },
              { label: 'Lớp học', value: stats.total_classes ?? stats.classes ?? 0 },
              { label: 'Đề thi', value: stats.total_exams ?? stats.exams ?? 0 },
              { label: 'Lượt nộp bài', value: stats.total_submissions ?? stats.submissions ?? 0 },
              { label: 'Lộ trình AI', value: stats.total_learning_paths ?? stats.learning_paths ?? 0 },
              {
                label: 'Khóa AI hoạt động',
                value: `${stats.gemini_pool?.healthy ?? 0}/${stats.gemini_pool?.total ?? 0}`,
              },
            ].map((item) => (
              <div key={item.label} className="card p-4">
                <p className="text-xs text-ink-muted">{item.label}</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ink">{item.value}</p>
              </div>
            ))}
          </div>
        )}

        {/* Library Reuse Summary */}
        {stats && (
          <div className="card flex flex-wrap items-center justify-between gap-4 border-status-success/30 bg-status-success/5 p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-status-success">
                Hiệu quả tái sử dụng học liệu dùng chung
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {new Intl.NumberFormat('vi-VN').format(stats.total_library_usage ?? 0)}{' '}
                <span className="text-sm font-medium text-ink-muted">lượt sử dụng</span>
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Tổng {stats.total_library_labs ?? 0} học liệu ({stats.verified_library_assets ?? 0} đã duyệt).
              </p>
            </div>
            <div className="flex flex-wrap gap-5 font-mono text-xs tabular-nums">
              <div>
                <span className="block text-[10px] uppercase text-ink-muted">Góp ý chưa xử lý</span>
                <strong className="text-lg text-accent-600">{openFeedbackCount}</strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-ink-muted">Đang ẩn</span>
                <strong className="text-lg text-status-warning">{stats.hidden_library_assets ?? 0}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-line">
          <button
            type="button"
            onClick={() => setTab('economy')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'economy' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Sức khỏe Kinh tế
          </button>
          <button
            type="button"
            onClick={() => setTab('moderation')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'moderation' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            Kiểm duyệt & Báo cáo
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'users' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Users className="h-4 w-4" />
            Tài khoản ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('giftcodes')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'giftcodes' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Gift className="h-4 w-4" />
            Giftcode
          </button>
          <button
            type="button"
            onClick={() => setTab('ops')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'ops' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Megaphone className="h-4 w-4" />
            Nội dung & Bảo trì
          </button>
          <button
            type="button"
            onClick={() => setTab('mail')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'mail' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Mail className="h-4 w-4" />
            Hòm thư
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'audit' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Nhật ký Bất biến
          </button>
          <button
            type="button"
            onClick={() => setTab('keys')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'keys' ? 'border-accent-600 text-accent-600' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <Activity className="h-4 w-4" />
            Khóa AI ({keys.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('feedback')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === 'feedback'
                ? 'border-accent-600 text-accent-600'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <MessageSquareText className="h-4 w-4" />
            Góp ý ({feedbackItems.length})
            {openFeedbackCount > 0 && <span className="badge-accent">{openFeedbackCount}</span>}
          </button>
        </div>

        {/* Tab: Economy Health & Rebase */}
        {tab === 'economy' && <AdminEconomyHealthPanel />}

        {/* Tab: Chat & Community Moderation */}
        {tab === 'moderation' && <AdminModerationPanel users={users} />}

        {/* Tab: Global Broadcast, Maintenance & Content Governance */}
        {tab === 'ops' && <AdminSystemOpsPanel />}

        {/* Tab: AI Keys */}
        {tab === 'keys' && (
          <div className="space-y-4">
            <form onSubmit={handleAddKey} className="card flex flex-wrap items-center gap-2 p-4">
              <KeyRound className="h-4 w-4 shrink-0 text-ink-muted" />
              <input
                className="input min-w-[220px] flex-1 font-mono text-xs"
                value={newApiKey}
                onChange={(e) => setNewApiKey(e.target.value)}
                placeholder="Nhập Khóa AI mới để nạp nóng không cần khởi động lại..."
              />
              <button type="submit" disabled={addingKey} className="btn-accent min-h-[38px] text-xs">
                <Plus className="h-3.5 w-3.5" /> {addingKey ? 'Đang nạp...' : 'Thêm Key'}
              </button>
            </form>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-surface-muted/60 text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">Khóa (Đã che)</th>
                      <th className="px-4 py-3 font-medium">Trạng thái</th>
                      <th className="px-4 py-3 font-medium text-right">Thành công / Lỗi</th>
                      <th className="px-4 py-3 font-medium text-right">Độ trễ TB</th>
                      <th className="px-4 py-3 font-medium">Ghi chú lỗi</th>
                      <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {keys.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                          Chưa có khóa AI nào được cấu hình.
                        </td>
                      </tr>
                    ) : (
                      keys.map((k) => {
                        const cdSec =
                          k.cooldown_until && k.cooldown_until > Date.now() / 1000
                            ? Math.ceil(k.cooldown_until - Date.now() / 1000)
                            : k.cooldown_remaining_seconds || 0;
                        return (
                          <tr key={k.id}>
                            <td className="px-4 py-3 font-mono font-medium text-ink">{k.masked_key}</td>
                            <td className="px-4 py-3">
                              {k.status === 'HEALTHY' ? (
                                <span className="badge-success">Hoạt động</span>
                              ) : k.status === 'COOLDOWN' ? (
                                <span className="badge-warning font-mono">
                                  Tạm nghỉ {cdSec > 0 ? `(${cdSec}s)` : ''}
                                </span>
                              ) : (
                                <span className="badge-danger">Ngừng hoạt động</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              <span className="text-status-success">{k.success_count}</span>
                              {' / '}
                              <span className="text-status-danger">{k.error_count}</span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-ink-muted">
                              {Math.round(k.avg_latency_ms || 0)} ms
                            </td>
                            <td className="max-w-[220px] truncate px-4 py-3 text-ink-muted" title={k.last_error || ''}>
                              {k.last_error || '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleTestKey(k)}
                                  disabled={testingKeyId === k.id}
                                  className="btn-secondary min-h-[30px] px-2 py-1 text-[11px]"
                                  title="Kiểm tra kết nối"
                                >
                                  <Zap className="h-3 w-3" /> {testingKeyId === k.id ? '...' : 'Thử'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResetKey(k)}
                                  className="btn-ghost px-2 py-1 text-[11px]"
                                  title="Khôi phục trạng thái"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteKeyTarget(k)}
                                  className="btn-ghost px-2 py-1 text-[11px] text-status-danger"
                                  title="Xóa Key"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab: Users */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                  <input
                    className="input pl-9 text-xs"
                    placeholder="Tìm họ tên, tên đăng nhập hoặc email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select
                  className="input w-44 text-xs"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="ALL">Tất cả vai trò</option>
                  <option value="SUPER_ADMIN">Quản trị cấp cao</option>
                  <option value="ADMIN">Quản trị viên</option>
                  <option value="MODERATOR">Kiểm duyệt viên</option>
                  <option value="TEACHER">Giáo viên</option>
                  <option value="STUDENT">Học sinh</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  ref={bulkFileRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleBulkFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bulkFileRef.current?.click()}
                  className="btn-secondary min-h-[38px] text-xs"
                >
                  <Upload className="h-3.5 w-3.5" /> Nhập CSV / Excel
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateUser(true)}
                  className="btn-accent min-h-[38px] text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Tạo người dùng
                </button>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div
                ref={usersScrollRef}
                className={`overflow-x-auto ${useVirtualUsers ? 'max-h-[66vh] overflow-y-auto' : ''}`}
              >
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-line bg-surface-muted/95 text-ink-muted backdrop-blur-sm">
                    <tr>
                      <th className="px-4 py-3 font-medium">Họ tên</th>
                      <th className="px-4 py-3 font-medium">Tên đăng nhập</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Vai trò</th>
                      <th className="px-4 py-3 font-medium">Trạng thái</th>
                      <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {virtualPadTop > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={6} style={{ height: `${virtualPadTop}px`, padding: 0 }} />
                      </tr>
                    )}
                    {visibleUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-medium text-ink">{u.full_name}</td>
                        <td className="px-4 py-3 font-mono text-ink-secondary">{u.username}</td>
                        <td className="px-4 py-3 text-ink-muted">{u.email}</td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              u.role === 'ADMIN'
                                ? 'badge-danger'
                                : u.role === 'TEACHER'
                                ? 'badge-accent'
                                : 'badge-neutral'
                            }
                          >
                            {roleLabel(u.role)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {u.is_active ? (
                            <span className="badge-success">Hoạt động</span>
                          ) : (
                            <span className="badge-warning">Đã khóa</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setResourceUserTarget(u)}
                              className="btn-secondary min-h-[28px] px-2 py-1 text-[11px]"
                              title="Điều chỉnh MLC/MLG, vật phẩm, vai trò & khóa/cấm chat"
                            >
                              <UserCog className="h-3.5 w-3.5 text-accent-600" />
                              Ví & Quyền
                            </button>
                            <button
                              type="button"
                              onClick={() => setSecurityUserTarget(u)}
                              className="btn-ghost px-2 py-1 text-[11px]"
                              title="Xem giao dịch, bản sao hồ sơ & đăng xuất mọi thiết bị"
                            >
                              <History className="h-3.5 w-3.5 text-emerald-600" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditUserTarget(u);
                                setEditForm({
                                  full_name: u.full_name || '',
                                  email: u.email || '',
                                  role: u.role,
                                  is_active: u.is_active,
                                });
                              }}
                              className="btn-ghost px-2 py-1 text-[11px]"
                              title="Chỉnh sửa"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleLock(u)}
                              className="btn-ghost px-2 py-1 text-[11px]"
                              title={u.is_active ? 'Khóa tài khoản' : 'Mở khóa'}
                            >
                              {u.is_active ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetUserTarget(u);
                                setResetPw('');
                              }}
                              className="btn-ghost px-2 py-1 text-[11px]"
                              title="Đặt lại mật khẩu"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteUserTarget(u)}
                              className="btn-ghost px-2 py-1 text-[11px] text-status-danger"
                              title="Xóa người dùng"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {virtualPadBottom > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={6} style={{ height: `${virtualPadBottom}px`, padding: 0 }} />
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab: Giftcodes */}
        {tab === 'giftcodes' && <AdminGiftcodesPanel />}

        {/* Tab: Mail & Global Broadcast */}
        {tab === 'mail' && <AdminMailComposerPanel users={users} />}

        {/* Tab: Persistent Audit Logs */}
        {tab === 'audit' && <AdminAuditLogsPanel />}

        {/* Tab: DNT Feedback Management */}
        {tab === 'feedback' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">
                Theo dõi báo lỗi và đề xuất tính năng do học sinh, giáo viên gửi trực tiếp về Đội ngũ DNT.
              </p>
              <select
                className="input w-48 text-xs"
                value={feedbackFilter}
                onChange={(e) => setFeedbackFilter(e.target.value)}
                aria-label="Lọc trạng thái góp ý"
              >
                <option value="ALL">Tất cả trạng thái</option>
                {FEEDBACK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {FEEDBACK_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            {filteredFeedback.length === 0 ? (
              <EmptyState
                icon={MessageSquareText}
                title="Chưa có góp ý nào trong mục này"
                description="Khi người dùng gửi báo lỗi hoặc đề xuất từ hộp Góp ý, danh sách sẽ hiển thị tại đây."
              />
            ) : (
              <div className="space-y-3">
                {filteredFeedback.map((item) => {
                  const draft = feedbackDrafts[item.id] || {
                    status: item.status,
                    admin_note: item.admin_note || '',
                  };
                  const catLabel =
                    FEEDBACK_CATEGORY_LABELS[normalizeFeedbackCategory(item.category)] || item.category;
                  return (
                    <div key={item.id} className="card space-y-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="badge-accent">{catLabel}</span>
                          <span className="font-mono text-[11px] text-ink-muted">{item.page_url}</span>
                          <span className="text-ink-muted">· {formatDateTime(item.created_at)}</span>
                        </div>
                        <span
                          className={
                            item.status === 'resolved'
                              ? 'badge-success'
                              : item.status === 'in_progress'
                              ? 'badge-warning'
                              : item.status === 'closed'
                              ? 'badge-neutral'
                              : 'badge-danger'
                          }
                        >
                          {FEEDBACK_STATUS_LABELS[item.status] || item.status}
                        </span>
                      </div>

                      <p className="whitespace-pre-wrap text-sm text-ink">{item.message}</p>

                      {(item.user_name || item.user_email) && (
                        <p className="text-[11px] text-ink-muted">
                          Người gửi: <strong className="text-ink-secondary">{item.user_name || 'Khách'}</strong>
                          {item.user_email ? ` (${item.user_email})` : ''}
                        </p>
                      )}

                      <div className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[180px_1fr_auto]">
                        <select
                          className="input text-xs"
                          value={draft.status}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, status: e.target.value as FeedbackStatus },
                            }))
                          }
                        >
                          {FEEDBACK_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {FEEDBACK_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input text-xs"
                          placeholder="Ghi chú xử lý nội bộ của Đội ngũ DNT..."
                          value={draft.admin_note}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, admin_note: e.target.value },
                            }))
                          }
                        />
                        <button
                          type="button"
                          disabled={savingFeedbackId === item.id}
                          onClick={() => handleSaveFeedback(item)}
                          className="btn-accent min-h-[38px] px-3 py-1.5 text-xs"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingFeedbackId === item.id ? 'Đang lưu...' : 'Cập nhật'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Account Resource Adjustment Modal */}
      <AdminUserResourceModal
        user={resourceUserTarget}
        onClose={() => setResourceUserTarget(null)}
        onSaved={() => void fetchAll(true)}
      />

      {/* Bulk Preview Modal */}
      {bulkPreview && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setBulkPreview(null)}
        >
          <div
            className="card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  Xem trước nhập hàng loạt ({bulkPreview.length} tài khoản)
                </h3>
                <p className="text-xs text-ink-muted">Kiểm tra nhanh danh sách trước khi xác nhận tạo.</p>
              </div>
              <button type="button" onClick={() => setBulkPreview(null)} className="rounded p-1 text-ink-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            {bulkErrors.length > 0 && (
              <div className="mb-3 rounded-lg border border-status-warning/30 bg-status-warning/10 p-3 text-xs text-status-warning">
                Có {bulkErrors.length} dòng bị bỏ qua do thiếu dữ liệu (dòng {bulkErrors[0].row}: {bulkErrors[0].message}).
              </div>
            )}
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/60">
                  <tr>
                    <th className="px-3 py-2">Username</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Vai trò</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {bulkPreview.slice(0, 30).map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5 font-mono">{row.username}</td>
                      <td className="px-3 py-1.5">{row.full_name}</td>
                      <td className="px-3 py-1.5 text-ink-muted">{row.email}</td>
                      <td className="px-3 py-1.5">{row.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setBulkPreview(null)} className="btn-secondary">
                Hủy
              </button>
              <button type="button" onClick={handleConfirmBulkImport} disabled={importingBulk} className="btn-accent">
                {importingBulk ? 'Đang nhập...' : `Xác nhận nhập ${bulkPreview.length} tài khoản`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreateUser && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setShowCreateUser(false)}
        >
          <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-base font-semibold text-ink">Tạo tài khoản mới</h3>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input
                className="input"
                placeholder="Họ và tên"
                value={uForm.full_name}
                onChange={(e) => setUForm({ ...uForm, full_name: e.target.value })}
                required
              />
              <input
                className="input"
                placeholder="Tên đăng nhập"
                value={uForm.username}
                onChange={(e) => setUForm({ ...uForm, username: e.target.value })}
                required
              />
              <input
                type="email"
                className="input"
                placeholder="Email"
                value={uForm.email}
                onChange={(e) => setUForm({ ...uForm, email: e.target.value })}
                required
              />
              <select
                className="input"
                value={uForm.role}
                onChange={(e) => setUForm({ ...uForm, role: e.target.value as UserRole })}
              >
                <option value="STUDENT">Học sinh</option>
                <option value="TEACHER">Giáo viên</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
              <input
                type="password"
                className="input"
                placeholder="Mật khẩu (tối thiểu 6 ký tự)"
                minLength={6}
                value={uForm.password}
                onChange={(e) => setUForm({ ...uForm, password: e.target.value })}
                required
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateUser(false)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Tạo tài khoản
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editUserTarget && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setEditUserTarget(null)}
        >
          <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-1 text-base font-semibold text-ink">Chỉnh sửa tài khoản</h3>
            <p className="mb-4 font-mono text-xs text-ink-muted">@{editUserTarget.username}</p>
            <form onSubmit={handleSaveEditUser} className="space-y-3">
              <div>
                <label className="label">Họ và tên</label>
                <input
                  className="input"
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  className="input"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Vai trò</label>
                <select
                  className="input"
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                >
                  <option value="STUDENT">Học sinh</option>
                  <option value="TEACHER">Giáo viên</option>
                  <option value="MODERATOR">Kiểm duyệt viên</option>
                  <option value="ADMIN">Quản trị viên</option>
                  <option value="SUPER_ADMIN">Quản trị cấp cao</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="rounded accent-accent-600"
                />
                Tài khoản đang hoạt động
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditUserTarget(null)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUserTarget && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4"
          onClick={() => setResetUserTarget(null)}
        >
          <div className="card w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-ink">Đặt lại mật khẩu</h3>
            <p className="mt-1 text-xs text-ink-muted">Tài khoản: {resetUserTarget.username}</p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-3">
              <input
                type="password"
                className="input"
                placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)"
                value={resetPw}
                onChange={(e) => setResetPw(e.target.value)}
                minLength={6}
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetUserTarget(null)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-accent">
                  Lưu mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteKeyTarget)}
        title="Xóa khóa AI?"
        description={`Xóa khóa "${deleteKeyTarget?.masked_key || ''}" khỏi danh sách?`}
        confirmLabel="Xóa khóa"
        destructive
        onConfirm={handleDeleteKey}
        onClose={() => setDeleteKeyTarget(null)}
      />
      <ConfirmModal
        open={Boolean(deleteUserTarget)}
        title="Xóa người dùng?"
        description={`Xóa vĩnh viễn tài khoản "${deleteUserTarget?.username || ''}"?`}
        confirmLabel="Xóa tài khoản"
        destructive
        onConfirm={handleDeleteUser}
        onClose={() => setDeleteUserTarget(null)}
      />
      <AdminUserSecurityModal
        user={securityUserTarget}
        onClose={() => setSecurityUserTarget(null)}
      />
    </Layout>
  );
}
