import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Mail, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BrandFooter } from '@/components/BrandFooter';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';

export function ForgotPasswordPage() {
  const { requestOtp, resetPassword } = useAuth();
  const { settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Vui lòng nhập email đã đăng ký tài khoản.');
      return;
    }
    setError('');
    setSendingOtp(true);
    try {
      const res = await requestOtp(cleaned, 'reset_password');
      setCooldown(res.cooldown_seconds || 60);
      setStep(2);
      toast.success('Đã gửi mã OTP đặt lại mật khẩu về email của bạn!');
      window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể gửi mã OTP lúc này.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpChange = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = digit;
      return next;
    });
    if (digit && index < 5) otpRefs.current[index + 1]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        otpRefs.current[index - 1]?.focus();
        setOtpDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < digits.length; i++) next[i] = digits[i];
    setOtpDigits(next);
    otpRefs.current[Math.min(digits.length, 5)]?.focus();
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const otpCode = otpDigits.join('');
    if (otpCode.length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số mã OTP.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu mới nhập lại chưa khớp.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword({
        email: email.trim(),
        otp_code: otpCode,
        new_password: newPassword,
      });
      toast.success('Đã đặt lại mật khẩu thành công! Vui lòng đăng nhập.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại. Vui lòng kiểm tra mã OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app-shell flex min-h-screen flex-col bg-canvas text-ink">
      {settings.theme === 'festive' && <div className="festive-ribbon no-print" aria-hidden="true" />}

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center justify-between">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-xs font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại đăng nhập
            </Link>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-muted"
              aria-label="Cài đặt giao diện"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>

          <div className="card p-6 sm:p-7">
            <div className="mb-5 flex items-center gap-2.5">
              <BrandLogo className="h-8 w-8" />
              <div>
                <h1 className="text-lg font-semibold text-ink">Khôi phục mật khẩu</h1>
                <p className="text-xs text-ink-muted">Xác thực bằng mã OTP qua Email</p>
              </div>
            </div>

            {step === 1 ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="label" htmlFor="fp-email">
                    Email tài khoản
                  </label>
                  <input
                    id="fp-email"
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@domain.vn"
                    required
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={sendingOtp} className="btn-accent w-full">
                  <Mail className="h-4 w-4" />
                  {sendingOtp ? 'Đang gửi mã...' : 'Gửi mã OTP 6 số'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/50 px-3 py-2 text-xs">
                  <span className="truncate font-medium text-ink">{email}</span>
                  <button
                    type="button"
                    disabled={cooldown > 0 || sendingOtp}
                    onClick={() => handleSendOtp()}
                    className="inline-flex shrink-0 items-center gap-1 font-semibold text-accent-600 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {cooldown > 0 ? `${cooldown}s` : 'Gửi lại'}
                  </button>
                </div>

                <div>
                  <label className="label">Mã OTP (6 chữ số)</label>
                  <div className="grid grid-cols-6 gap-2">
                    {otpDigits.map((digit, i) => (
                      <input
                        key={i}
                        ref={(el) => {
                          otpRefs.current[i] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        autoComplete="one-time-code"
                        value={digit}
                        onChange={(e) => handleOtpChange(i, e.target.value)}
                        onKeyDown={(e) => handleOtpKeyDown(i, e)}
                        onPaste={handleOtpPaste}
                        aria-label={`Chữ số OTP thứ ${i + 1}`}
                        className="h-12 w-full rounded-lg border border-line-strong bg-surface text-center font-mono text-lg font-bold tabular-nums text-ink focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-500/30"
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="fp-newpw">
                    Mật khẩu mới
                  </label>
                  <input
                    id="fp-newpw"
                    type="password"
                    className="input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    minLength={6}
                    required
                  />
                </div>

                <div>
                  <label className="label" htmlFor="fp-newpw2">
                    Nhập lại mật khẩu mới
                  </label>
                  <input
                    id="fp-newpw2"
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
                  <p className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={submitting} className="btn-accent w-full">
                  <KeyRound className="h-4 w-4" />
                  {submitting ? 'Đang cập nhật...' : 'Đặt lại mật khẩu'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <BrandFooter compact />
      <SeasonalEffects />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
