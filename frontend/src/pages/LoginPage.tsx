import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, SlidersHorizontal } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BrandFooter } from '@/components/BrandFooter';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(identifier, password);
      toast.success(`Chào mừng trở lại, ${user.full_name || user.username}!`);
      navigate(from || homePathForRole(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tên đăng nhập hoặc mật khẩu chưa đúng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell flex min-h-screen flex-col bg-canvas text-ink">
      {settings.theme === 'festive' && <div className="festive-ribbon no-print" aria-hidden="true" />}

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Về trang chủ
            </Link>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-muted"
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
                <h1 className="text-lg font-semibold text-ink">Đăng nhập MetaLearn AI</h1>
                <p className="text-xs text-ink-muted">Học sinh, Sinh viên & Giáo viên</p>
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
                  placeholder="ten_dang_nhap hoặc email@domain.vn"
                  required
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-ink-secondary" htmlFor="login-password">
                    Mật khẩu
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-medium text-accent-600 hover:underline"
                  >
                    Quên mật khẩu?
                  </Link>
                </div>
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
                <p className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                  {error}
                </p>
              )}

              <button type="submit" className="btn-accent w-full" disabled={loading}>
                <LogIn className="h-4 w-4" />
                {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>

            <div className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-muted">
              Chưa có tài khoản?{' '}
              <Link to="/register" className="font-semibold text-accent-600 hover:underline">
                Đăng ký học sinh
              </Link>
              <span className="mx-1.5 opacity-40">·</span>
              <Link to="/register?role=TEACHER" className="font-semibold text-accent-600 hover:underline">
                Giáo viên
              </Link>
            </div>
          </div>
        </div>
      </div>

      <BrandFooter compact />
      <SeasonalEffects />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
