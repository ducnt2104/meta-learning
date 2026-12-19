import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, ShieldCheck, SlidersHorizontal, UserPlus } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';

type RegisterRole = 'STUDENT' | 'TEACHER';

export function RegisterPage() {
  const { register } = useAuth();
  const { settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const initialRole: RegisterRole =
    searchParams.get('role')?.toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT';
  const [role, setRole] = useState<RegisterRole>(initialRole);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = searchParams.get('role')?.toUpperCase();
    if (q === 'TEACHER' || q === 'STUDENT') {
      setRole(q);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setLoading(true);
    try {
      const created = await register({ full_name: fullName, username, email, password, role });
      toast.success(
        created.role === 'TEACHER'
          ? 'Đã tạo tài khoản giáo viên thành công!'
          : 'Tạo tài khoản học sinh thành công!'
      );
      navigate(created.role === 'TEACHER' ? '/teacher' : '/learn', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell flex min-h-screen flex-col bg-[rgb(var(--color-canvas))] text-[rgb(var(--color-text))]">
      {settings.themePack !== 'default' && <div className="festive-ribbon no-print" aria-hidden="true" />}
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Về trang chủ
            </Link>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              aria-label="Cài đặt giao diện"
              title="Cài đặt giao diện"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>

          <div className="card p-6 sm:p-7">
            <div className="mb-5 flex items-center gap-2.5">
              <BrandLogo className="h-8 w-8" />
              <div>
                <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {role === 'TEACHER' ? 'Đăng ký tài khoản giáo viên' : 'Tạo tài khoản học sinh'}
                </h1>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {role === 'TEACHER'
                    ? 'Tạo lớp, ra đề thi & quản lý học sinh thuộc lớp của bạn'
                    : 'Đồng bộ lộ trình học & kết quả thi'}
                </p>
              </div>
            </div>

            {/* Role Segmented Switch */}
            <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setRole('STUDENT')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  role === 'STUDENT'
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" /> Học sinh
              </button>
              <button
                type="button"
                onClick={() => setRole('TEACHER')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  role === 'TEACHER'
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" /> Giáo viên
              </button>
            </div>

            {role === 'TEACHER' && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-accent-200 bg-accent-50/70 p-3 text-[11px] text-accent-900 dark:border-accent-900/60 dark:bg-accent-950/35 dark:text-accent-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                <p>
                  Quyền <strong>Giáo viên</strong> (dưới quyền Quản trị viên, trên Học sinh): toàn quyền tạo lớp học, ra đề thi, ngân hàng câu hỏi, ma trận đề, chấm & phân tích bài thi, và chỉ quản lý/cấp lại mật khẩu/nhập danh sách <strong>học sinh thuộc lớp do mình phụ trách</strong>.
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="label">Họ và tên</label>
                <input
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={role === 'TEACHER' ? 'Cô Nguyễn Lan Hương' : 'Trần Minh Anh'}
                  required
                />
              </div>
              <div>
                <label className="label">Tên đăng nhập</label>
                <input
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={role === 'TEACHER' ? 'gv_lanhuong' : 'minhanh12a'}
                  minLength={3}
                  required
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={role === 'TEACHER' ? 'giaovien@truong.edu.vn' : 'minhanh@truong.edu.vn'}
                  required
                />
              </div>
              <div>
                <label className="label">Mật khẩu</label>
                <input
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  minLength={6}
                  required
                />
              </div>
              <div>
                <label className="label">Nhập lại mật khẩu</label>
                <input
                  type="password"
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                />
              </div>

              {error && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {error}
                </p>
              )}

              <button type="submit" className="btn-accent w-full" disabled={loading}>
                {role === 'TEACHER' ? <GraduationCap className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {loading
                  ? 'Đang khởi tạo...'
                  : role === 'TEACHER'
                  ? 'Đăng ký Giáo viên'
                  : 'Đăng ký Học sinh'}
              </button>
            </form>

            <p className="mt-5 border-t border-zinc-200 pt-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              Đã có tài khoản?{' '}
              <Link to="/login" className="font-semibold text-accent-600 hover:underline dark:text-accent-400">
                Đăng nhập
              </Link>
            </p>
          </div>
        </div>
      </div>
      <SeasonalEffects />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
