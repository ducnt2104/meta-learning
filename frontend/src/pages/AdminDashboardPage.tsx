import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Database,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { SkeletonDashboard } from '@/components/Skeleton';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { readSpreadsheetAsCsv } from '@/lib/export';
import { extractCsvUsers } from '@/lib/wasm';
import { roleLabel } from '@/lib/format';
import type { AdminStats, ApiKeyInfo, User, UserRole, WasmCsvUserRow } from '@/types';

type AdminTab = 'keys' | 'users';

export function AdminDashboardPage() {
  const toast = useToast();
  const [tab, setTab] = useState<AdminTab>('keys');
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [users, setUsers] = useState<User[]>([]);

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
  const [resetPw, setResetPw] = useState('MetaLearn@123');
  const [deleteUserTarget, setDeleteUserTarget] = useState<User | null>(null);

  // Bulk import
  const [bulkPreview, setBulkPreview] = useState<WasmCsvUserRow[] | null>(null);
  const [bulkErrors, setBulkErrors] = useState<Array<{ row: number; message: string }>>([]);
  const [importingBulk, setImportingBulk] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const bulkFileRef = useRef<HTMLInputElement | null>(null);

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      const res = await api.post<{
        users_inserted?: number;
        classes_inserted?: number;
        exams_inserted?: number;
        submissions_inserted?: number;
        labs_inserted?: number;
        message?: string;
      }>('/api/admin/seed-demo', {
        reset: false,
      });
      const detail =
        res.labs_inserted !== undefined
          ? `Đã nạp mẫu: ${res.labs_inserted ?? 0} Lab ảo, ${res.exams_inserted ?? 0} đề thi, ${res.submissions_inserted ?? 0} bài nộp, ${res.users_inserted ?? 0} tài khoản.`
          : res.message || 'Đã nạp thành công dữ liệu mẫu!';
      toast.success(detail);
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nạp dữ liệu mẫu');
    } finally {
      setSeedingDemo(false);
    }
  };

  const fetchAll = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [sRes, kRes, uRes] = await Promise.allSettled([
        api.get<AdminStats>('/api/admin/stats'),
        api.get<ApiKeyInfo[] | { keys?: ApiKeyInfo[] }>('/api/admin/keys'),
        api.get<User[] | { users?: User[] }>('/api/admin/users'),
      ]);
      if (sRes.status === 'fulfilled') setStats(sRes.value);
      if (kRes.status === 'fulfilled') setKeys(Array.isArray(kRes.value) ? kRes.value : kRes.value?.keys || []);
      if (uRes.status === 'fulfilled') setUsers(Array.isArray(uRes.value) ? uRes.value : uRes.value?.users || []);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = setInterval(() => fetchAll(true), 10000);
    return () => clearInterval(t);
  }, [autoRefresh, fetchAll]);

  // Countdown tick for COOLDOWN keys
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
      toast.success('Đã nạp nóng API Key vào pool!');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể thêm API Key');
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
        toast.success(`Key hoạt động tốt (${res.latency_ms ?? 0}ms)`);
      }
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Kiểm tra key thất bại');
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleResetKey = async (keyItem: ApiKeyInfo) => {
    try {
      await api.post(`/api/admin/keys/${keyItem.id}/reset`);
      toast.success('Đã khôi phục trạng thái HEALTHY cho key!');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi reset key');
    }
  };

  const handleDeleteKey = async () => {
    if (!deleteKeyTarget) return;
    try {
      await api.delete(`/api/admin/keys/${deleteKeyTarget.id}`);
      toast.success('Đã xóa key khỏi pool');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa key');
    } finally {
      setDeleteKeyTarget(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/users', uForm);
      toast.success('Đã tạo tài khoản mới!');
      setShowCreateUser(false);
      setUForm({ username: '', email: '', full_name: '', role: 'STUDENT', password: '' });
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo người dùng');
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
      toast.success(`Đã cập nhật tài khoản ${editUserTarget.username}`);
      setEditUserTarget(null);
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật người dùng');
    }
  };

  const handleToggleLock = async (user: User) => {
    try {
      await api.patch(`/api/admin/users/${user.id}`, { is_active: !user.is_active });
      toast.success(user.is_active ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserTarget) return;
    try {
      await api.post(`/api/admin/users/${resetUserTarget.id}/reset-password`, {
        new_password: resetPw,
        password: resetPw,
      });
      toast.success(`Đã đặt lại mật khẩu cho ${resetUserTarget.username}`);
      setResetUserTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    try {
      await api.delete(`/api/admin/users/${deleteUserTarget.id}`);
      toast.success('Đã xóa người dùng');
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xóa người dùng');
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
      toast.info(`Đã đọc ${parsed.users.length} tài khoản hợp lệ từ "${file.name}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc tệp Excel/CSV');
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
      toast.success(`Nhập hàng loạt xong! Tạo mới: ${res.created ?? bulkPreview.length}, bỏ qua: ${res.skipped ?? 0}`);
      setBulkPreview(null);
      setBulkErrors([]);
      fetchAll(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi nhập hàng loạt');
    } finally {
      setImportingBulk(false);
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
            <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100">Quản trị Hệ thống</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Giám sát Gemini API Key Pool trực tiếp & quản lý tài khoản toàn trường.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="rounded border-zinc-300 text-accent-600"
              />
              Tự làm mới (10s)
            </label>
            <button type="button" onClick={handleSeedDemo} disabled={seedingDemo} className="btn-accent px-3 py-1.5 text-xs">
              <Database className="h-3.5 w-3.5" /> {seedingDemo ? 'Đang nạp...' : 'Nạp lại dữ liệu mẫu'}
            </button>
            <button type="button" onClick={() => fetchAll(true)} className="btn-secondary px-3 py-1.5 text-xs">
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
                label: 'Key Pool khỏe',
                value: `${stats.gemini_pool?.healthy ?? 0}/${stats.gemini_pool?.total ?? 0}`,
              },
            ].map((item) => (
              <div key={item.label} className="card p-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.label}</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Zero-Token Reuse Savings Hero KPI */}
        {stats && (
          <div className="card flex flex-wrap items-center justify-between gap-4 border-emerald-200 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Token tiết kiệm được nhờ Thư viện (ước tính)
              </p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
                {new Intl.NumberFormat('vi-VN').format(stats.estimated_tokens_saved ?? 0)}{' '}
                <span className="text-base font-medium text-zinc-500">tokens</span>
              </p>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Từ <strong>{stats.total_library_usage ?? 0}</strong> lượt tái sử dụng ({stats.lesson_library_usage ?? 0} bài giảng × 1.200 + {stats.lab_library_usage ?? 0} thí nghiệm × 2.500).
              </p>
            </div>
            <div className="flex flex-wrap gap-4 text-right font-mono text-xs tabular-nums">
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">Tổng học liệu</span>
                <strong className="text-lg text-zinc-900 dark:text-zinc-100">
                  {stats.total_library_labs ?? 0}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">Verified</span>
                <strong className="text-lg text-emerald-700 dark:text-emerald-400">
                  {stats.verified_library_assets ?? 0}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">Đang ẩn</span>
                <strong className="text-lg text-amber-600 dark:text-amber-400">
                  {stats.hidden_library_assets ?? 0}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* Live Cache Telemetry Card */}
        {(stats as (AdminStats & { cache_stats?: { hits: number; misses: number; hit_rate: number } }) | null)?.cache_stats && (() => {
          const cs = (stats as AdminStats & { cache_stats: { hits: number; misses: number; hit_rate: number } }).cache_stats;
          const pct = Math.round((cs.hit_rate <= 1 ? cs.hit_rate * 100 : cs.hit_rate) * 10) / 10;
          return (
            <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Hiệu năng In-Memory Cache (moka)
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Giảm tải truy vấn MongoDB cho đề thi công khai, bảng xếp hạng và thư viện Lab ảo.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 font-mono text-sm tabular-nums">
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Hits</span>
                  <strong className="text-emerald-600 dark:text-emerald-400">{cs.hits}</strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Misses</span>
                  <strong className="text-zinc-700 dark:text-zinc-300">{cs.misses}</strong>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-zinc-400">Hit Rate</span>
                  <strong className="text-accent-600 dark:text-accent-400">{pct}%</strong>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Tabs */}
        <div className="flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setTab('keys')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === 'keys'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
            }`}
          >
            <Activity className="h-4 w-4" />
            Gemini Key Pool ({keys.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === 'users'
                ? 'border-accent-600 text-accent-600 dark:border-accent-400 dark:text-accent-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
            }`}
          >
            <Users className="h-4 w-4" />
            Người dùng ({users.length})
          </button>
        </div>

        {/* Tab: Gemini Key Pool */}
        {tab === 'keys' && (
          <div className="space-y-4">
            <form onSubmit={handleAddKey} className="card flex flex-wrap items-center gap-2 p-4">
              <KeyRound className="h-4 w-4 shrink-0 text-zinc-400" />
              <input
                className="input min-w-[220px] flex-1 font-mono text-xs"
                value={newApiKey}
                onChange={(e) => setNewApiKey(e.target.value)}
                placeholder="Nạp nóng Gemini API Key (AIza...) — không cần restart server"
              />
              <button type="submit" disabled={addingKey} className="btn-accent text-xs">
                <Plus className="h-3.5 w-3.5" /> {addingKey ? 'Đang nạp...' : 'Thêm Key'}
              </button>
            </form>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <tr>
                      <th className="px-4 py-3 font-medium">Key (Đã che)</th>
                      <th className="px-4 py-3 font-medium">Trạng thái</th>
                      <th className="px-4 py-3 font-medium text-right">Thành công / Lỗi</th>
                      <th className="px-4 py-3 font-medium text-right">Độ trễ TB</th>
                      <th className="px-4 py-3 font-medium">Lỗi gần nhất</th>
                      <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {keys.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                          Chưa có Gemini API Key nào trong pool. Hệ thống sẽ dùng mẫu Virtual Lab dự phòng.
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
                            <td className="px-4 py-3 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                              {k.masked_key}
                            </td>
                            <td className="px-4 py-3">
                              {k.status === 'HEALTHY' ? (
                                <span className="badge-success">HEALTHY</span>
                              ) : k.status === 'COOLDOWN' ? (
                                <span className="badge-warning font-mono">COOLDOWN {cdSec > 0 ? `(${cdSec}s)` : ''}</span>
                              ) : (
                                <span className="badge-danger">DEAD</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              <span className="text-emerald-600 dark:text-emerald-400">{k.success_count}</span>
                              {' / '}
                              <span className="text-rose-600 dark:text-rose-400">{k.error_count}</span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-zinc-500">
                              {Math.round(k.avg_latency_ms || 0)} ms
                            </td>
                            <td className="max-w-[220px] truncate px-4 py-3 text-zinc-500" title={k.last_error || ''}>
                              {k.last_error || '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleTestKey(k)}
                                  disabled={testingKeyId === k.id}
                                  className="btn-secondary px-2 py-1 text-[11px]"
                                  title="Test Key trực tiếp"
                                >
                                  <Zap className="h-3 w-3" /> {testingKeyId === k.id ? '...' : 'Test'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResetKey(k)}
                                  className="btn-ghost px-2 py-1 text-[11px]"
                                  title="Reset trạng thái về HEALTHY"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteKeyTarget(k)}
                                  className="btn-ghost px-2 py-1 text-[11px] text-rose-600"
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
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                  <input
                    className="input pl-9 text-xs"
                    placeholder="Tìm tên, username hoặc email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select
                  className="input w-40 text-xs"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="ALL">Tất cả vai trò</option>
                  <option value="ADMIN">Quản trị viên</option>
                  <option value="TEACHER">Giáo viên</option>
                  <option value="STUDENT">Học sinh</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-2">
                <input ref={bulkFileRef} type="file" accept=".csv,.xlsx,.xls" onChange={handleBulkFile} className="hidden" />
                <button type="button" onClick={() => bulkFileRef.current?.click()} className="btn-secondary text-xs">
                  <Upload className="h-3.5 w-3.5" /> Nhập CSV / Excel
                </button>
                <button type="button" onClick={() => setShowCreateUser(true)} className="btn-accent text-xs">
                  <Plus className="h-3.5 w-3.5" /> Tạo người dùng
                </button>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70">
                    <tr>
                      <th className="px-4 py-3 font-medium">Họ tên</th>
                      <th className="px-4 py-3 font-medium">Username</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Vai trò</th>
                      <th className="px-4 py-3 font-medium">Trạng thái</th>
                      <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">{u.full_name}</td>
                        <td className="px-4 py-3 font-mono text-zinc-600 dark:text-zinc-300">{u.username}</td>
                        <td className="px-4 py-3 text-zinc-500">{u.email}</td>
                        <td className="px-4 py-3">
                          <span className={u.role === 'ADMIN' ? 'badge-danger' : u.role === 'TEACHER' ? 'badge-accent' : 'badge-neutral'}>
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
                              title="Chỉnh sửa tài khoản"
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
                                setResetPw('MetaLearn@123');
                              }}
                              className="btn-ghost px-2 py-1 text-[11px]"
                              title="Reset mật khẩu"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteUserTarget(u)}
                              className="btn-ghost px-2 py-1 text-[11px] text-rose-600"
                              title="Xóa người dùng"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Preview Modal */}
      {bulkPreview && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setBulkPreview(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold">Xem trước nhập hàng loạt ({bulkPreview.length} tài khoản)</h3>
                <p className="text-xs text-zinc-500">Đã phân tích bằng bộ xử lý WASM / SheetJS.</p>
              </div>
              <button type="button" onClick={() => setBulkPreview(null)} className="rounded p-1 text-zinc-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            {bulkErrors.length > 0 && (
              <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                Có {bulkErrors.length} dòng bị bỏ qua do thiếu dữ liệu (vd dòng {bulkErrors[0].row}: {bulkErrors[0].message}).
              </div>
            )}
            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-950">
                  <tr>
                    <th className="px-3 py-2">Username</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Vai trò</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {bulkPreview.slice(0, 30).map((row, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5 font-mono">{row.username}</td>
                      <td className="px-3 py-1.5">{row.full_name}</td>
                      <td className="px-3 py-1.5 text-zinc-500">{row.email}</td>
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
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setShowCreateUser(false)}>
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-base font-semibold">Tạo tài khoản mới</h3>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input className="input" placeholder="Họ và tên" value={uForm.full_name} onChange={(e) => setUForm({ ...uForm, full_name: e.target.value })} required />
              <input className="input" placeholder="Tên đăng nhập" value={uForm.username} onChange={(e) => setUForm({ ...uForm, username: e.target.value })} required />
              <input type="email" className="input" placeholder="Email" value={uForm.email} onChange={(e) => setUForm({ ...uForm, email: e.target.value })} required />
              <select className="input" value={uForm.role} onChange={(e) => setUForm({ ...uForm, role: e.target.value as UserRole })}>
                <option value="STUDENT">Học sinh</option>
                <option value="TEACHER">Giáo viên</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
              <input type="password" className="input" placeholder="Mật khẩu (tối thiểu 6 ký tự)" minLength={6} value={uForm.password} onChange={(e) => setUForm({ ...uForm, password: e.target.value })} required />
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
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setEditUserTarget(null)}>
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-1 text-base font-semibold">Chỉnh sửa tài khoản</h3>
            <p className="mb-4 font-mono text-xs text-zinc-500">@{editUserTarget.username}</p>
            <form onSubmit={handleSaveEditUser} className="space-y-3">
              <div>
                <label className="label">Họ và tên</label>
                <input className="input" value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} required />
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" className="input" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
              </div>
              <div>
                <label className="label">Vai trò</label>
                <select className="input" value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}>
                  <option value="STUDENT">Học sinh</option>
                  <option value="TEACHER">Giáo viên</option>
                  <option value="ADMIN">Quản trị viên</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="rounded border-zinc-300 text-accent-600"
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
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-zinc-950/50 p-4" onClick={() => setResetUserTarget(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold">Đặt lại mật khẩu</h3>
            <p className="mt-1 text-xs text-zinc-500">Tài khoản: {resetUserTarget.username}</p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-3">
              <input className="input font-mono" value={resetPw} onChange={(e) => setResetPw(e.target.value)} minLength={6} required />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetUserTarget(null)} className="btn-secondary">
                  Hủy
                </button>
                <button type="submit" className="btn-primary">
                  Lưu mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteKeyTarget)}
        title="Xóa Gemini API Key?"
        description={`Xóa key "${deleteKeyTarget?.masked_key || ''}" khỏi bộ quay vòng?`}
        confirmLabel="Xóa Key"
        onConfirm={handleDeleteKey}
        onClose={() => setDeleteKeyTarget(null)}
      />
      <ConfirmModal
        open={Boolean(deleteUserTarget)}
        title="Xóa người dùng?"
        description={`Xóa vĩnh viễn tài khoản "${deleteUserTarget?.username || ''}"?`}
        confirmLabel="Xóa tài khoản"
        onConfirm={handleDeleteUser}
        onClose={() => setDeleteUserTarget(null)}
      />
    </Layout>
  );
}
