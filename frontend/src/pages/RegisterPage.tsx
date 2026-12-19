import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, SlidersHorizontal, UserPlus } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';

export function RegisterPage() {
  const { register } = useAuth();
  const { settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setLoading(true);
    try {
      await register({ full_name: fullName, username, email, password });
      toast.success('Tạo tài khoản thành công!');
      navigate('/learn', { replace: true });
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
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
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
          <div className="mb-6 flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" />
            <div>
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Tạo tài khoản học sinh</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Đồng bộ lộ trình học & kết quả thi</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="label">Họ và tên</label>
              <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Trần Minh Anh" required />
            </div>
            <div>
              <label className="label">Tên đăng nhập</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="minhanh12a" minLength={3} required />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="minhanh@truong.edu.vn" required />
            </div>
            <div>
              <label className="label">Mật khẩu</label>
              <input type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Tối thiểu 6 ký tự" minLength={6} required />
            </div>
            <div>
              <label className="label">Nhập lại mật khẩu</label>
              <input type="password" className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="••••••••" minLength={6} required />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}

            <button type="submit" className="btn-accent w-full" disabled={loading}>
              <UserPlus className="h-4 w-4" />
              {loading ? 'Đang khởi tạo...' : 'Đăng ký ngay'}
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
