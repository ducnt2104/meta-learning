import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, SlidersHorizontal, Sparkles } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import { roleLabel } from '@/lib/format';
import type { DemoAccount } from '@/types';

export function LoginPage() {
  const { login, homePathForRole } = useAuth();
  const { settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    let active = true;
    api
      .get<DemoAccount[] | { accounts?: DemoAccount[] }>('/api/auth/demo-accounts', { skipAuth: true })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.accounts || [];
        setDemoAccounts(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(identifier, password);
      toast.success(`Chào mừng trở lại, ${user.full_name || user.username}!`);
      navigate(from || homePathForRole(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập không thành công');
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
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Đăng nhập MetaLearn AI</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Học sinh, Giáo viên và Quản trị viên</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="login-identifier">
                Tên đăng nhập hoặc Email
              </label>
              <input
                id="login-identifier"
                className="input"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin hoặc email@truong.edu.vn"
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="login-password">
                Mật khẩu
              </label>
              <input
                id="login-password"
                type="password"
                className="input"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}

            <button type="submit" className="btn-primary w-full" disabled={loading}>
              <LogIn className="h-4 w-4" />
              {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>
          </form>

          {demoAccounts.length > 0 && (
            <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
                Điền nhanh tài khoản Demo:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => {
                      setIdentifier(acc.username);
                      setPassword(acc.password);
                      setError('');
                    }}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-accent-400 hover:bg-accent-50 hover:text-accent-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    {acc.label || acc.full_name || acc.username} ({roleLabel(acc.role)})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 border-t border-zinc-200 pt-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Chưa có tài khoản?{' '}
            <Link to="/register" className="font-semibold text-accent-600 hover:underline dark:text-accent-400">
              Đăng ký học sinh
            </Link>
            <span className="mx-1.5 text-zinc-300 dark:text-zinc-700">·</span>
            <Link to="/register?role=TEACHER" className="font-semibold text-accent-600 hover:underline dark:text-accent-400">
              Đăng ký giáo viên
            </Link>
          </div>
        </div>
      </div>
      </div>
      <SeasonalEffects />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
