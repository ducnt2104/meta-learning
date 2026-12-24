import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  Mail,
  RefreshCw,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BrandFooter } from '@/components/BrandFooter';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import {
  EDUCATION_LEVEL_LABELS,
  GRADE_OPTIONS_BY_LEVEL,
  type EducationLevel,
} from '@/types';

type RegisterRole = 'STUDENT' | 'TEACHER';

const EDUCATION_LEVELS: EducationLevel[] = ['TIEU_HOC', 'THCS', 'THPT', 'DAI_HOC', 'TU_HOC'];

export function RegisterPage() {
  const { requestOtp, register } = useAuth();
  const { settings } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [settingsOpen, setSettingsOpen] = useState(false);

  const initialRole: RegisterRole =
    searchParams.get('role')?.toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT';

  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<RegisterRole>(initialRole);
  const [email, setEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('THPT');
  const [gradeLevel, setGradeLevel] = useState<string>(GRADE_OPTIONS_BY_LEVEL.THPT[1]);
  const [schoolName, setSchoolName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const q = searchParams.get('role')?.toUpperCase();
    if (q === 'TEACHER' || q === 'STUDENT') {
      setRole(q);
    }
  }, [searchParams]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const handleEducationChange = (next: EducationLevel) => {
    setEducationLevel(next);
    setGradeLevel(GRADE_OPTIONS_BY_LEVEL[next][0]);
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) {
      setError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    setError('');
    setSendingOtp(true);
    try {
      const res = await requestOtp(cleaned, 'register');
      setCooldown(res.cooldown_seconds || 60);
      setStep(2);
      toast.success('Đã gửi mã OTP 6 số tới email của bạn!');
      window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa thể gửi mã OTP. Vui lòng thử lại.');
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
    if (digit && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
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
    for (let i = 0; i < digits.length; i++) {
      next[i] = digits[i];
    }
    setOtpDigits(next);
    otpRefs.current[Math.min(digits.length, 5)]?.focus();
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const otpCode = otpDigits.join('');
    if (otpCode.length !== 6) {
      setError('Vui lòng nhập đủ 6 chữ số mã OTP đã gửi về email.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setLoading(true);
    try {
      const created = await register({
        email: email.trim(),
        otp_code: otpCode,
        full_name: fullName.trim(),
        username: username.trim(),
        password,
        role,
        education_level: educationLevel,
        grade_level: gradeLevel,
        school_name: schoolName.trim() || undefined,
      });
      toast.success(
        created.role === 'TEACHER'
          ? 'Đăng ký tài khoản giáo viên thành công!'
          : 'Đăng ký tài khoản học sinh thành công!'
      );
      navigate(created.role === 'TEACHER' ? '/teacher' : '/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng ký chưa thành công. Vui lòng kiểm tra mã OTP và thông tin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-shell flex min-h-screen flex-col bg-canvas text-ink">
      {settings.theme === 'festive' && <div className="festive-ribbon no-print" aria-hidden="true" />}

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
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
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>

          <div className="card p-6 sm:p-7">
            <div className="mb-5 flex items-center gap-2.5">
              <BrandLogo className="h-8 w-8" />
              <div>
                <h1 className="text-lg font-semibold text-ink">Tạo tài khoản MetaLearn AI</h1>
                <p className="text-xs text-ink-muted">
                  Bước {step}/2 · {step === 1 ? 'Xác thực Email qua mã OTP' : 'Hoàn thiện hồ sơ học tập'}
                </p>
              </div>
            </div>

            {/* Role Selector */}
            <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-surface-muted/70 p-1">
              <button
                type="button"
                onClick={() => setRole('STUDENT')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  role === 'STUDENT'
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" /> Học sinh / Tự học
              </button>
              <button
                type="button"
                onClick={() => setRole('TEACHER')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                  role === 'TEACHER'
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" /> Giáo viên
              </button>
            </div>

            {step === 1 ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div>
                  <label className="label" htmlFor="reg-email">
                    Địa chỉ Email nhận mã xác thực
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email.cua.ban@gmail.com"
                    autoComplete="email"
                    required
                  />
                  <p className="mt-1.5 text-[11px] text-ink-muted">
                    Hệ thống sẽ gửi mã OTP gồm 6 chữ số có hiệu lực trong 5 phút tới hộp thư của bạn.
                  </p>
                </div>

                {error && (
                  <p className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={sendingOtp} className="btn-accent w-full">
                  <Mail className="h-4 w-4" />
                  {sendingOtp ? 'Đang gửi mã OTP...' : 'Gửi mã OTP 6 số'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                {/* Verified Email Summary + Resend */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/50 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 font-semibold text-ink">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-status-success" />
                      <span className="truncate">{email}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError('');
                      }}
                      className="text-[11px] text-accent-600 hover:underline"
                    >
                      Đổi email khác
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={cooldown > 0 || sendingOtp}
                    onClick={() => handleRequestOtp()}
                    className="btn-secondary min-h-[32px] shrink-0 px-2.5 py-1 text-[11px]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {cooldown > 0 ? `Gửi lại (${cooldown}s)` : 'Gửi lại mã'}
                  </button>
                </div>

                {/* 6-Digit OTP Boxes */}
                <div>
                  <label className="label">Mã xác thực OTP (6 chữ số)</label>
                  <div className="grid grid-cols-6 gap-2" role="group" aria-label="Nhập 6 chữ số mã OTP">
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

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="reg-fullname">
                      Họ và tên
                    </label>
                    <input
                      id="reg-fullname"
                      className="input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={role === 'TEACHER' ? 'Cô Nguyễn Lan Hương' : 'Trần Minh Anh'}
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="reg-username">
                      Tên đăng nhập
                    </label>
                    <input
                      id="reg-username"
                      className="input"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={role === 'TEACHER' ? 'gv_lanhuong' : 'minhanh11a'}
                      minLength={3}
                      required
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="reg-edu">
                      Cấp học
                    </label>
                    <select
                      id="reg-edu"
                      className="input"
                      value={educationLevel}
                      onChange={(e) => handleEducationChange(e.target.value as EducationLevel)}
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {EDUCATION_LEVEL_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="reg-grade">
                      Khối lớp
                    </label>
                    <select
                      id="reg-grade"
                      className="input"
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                    >
                      {GRADE_OPTIONS_BY_LEVEL[educationLevel].map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="reg-school">
                    Trường học (tùy chọn)
                  </label>
                  <input
                    id="reg-school"
                    className="input"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="Ví dụ: THCS - THPT Nam Cát Tiên"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="reg-pw">
                      Mật khẩu
                    </label>
                    <input
                      id="reg-pw"
                      type="password"
                      className="input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ít nhất 6 ký tự"
                      minLength={6}
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="reg-pw2">
                      Nhập lại mật khẩu
                    </label>
                    <input
                      id="reg-pw2"
                      type="password"
                      className="input"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      minLength={6}
                      required
                    />
                  </div>
                </div>

                {error && (
                  <p className="rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger">
                    {error}
                  </p>
                )}

                <button type="submit" className="btn-accent w-full" disabled={loading}>
                  {role === 'TEACHER' ? <GraduationCap className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                  {loading ? 'Đang tạo tài khoản...' : 'Hoàn tất đăng ký'}
                </button>
              </form>
            )}

            <p className="mt-5 border-t border-line pt-4 text-center text-xs text-ink-muted">
              Đã có tài khoản?{' '}
              <Link to="/login" className="font-semibold text-accent-600 hover:underline">
                Đăng nhập ngay
              </Link>
            </p>
          </div>
        </div>
      </div>

      <BrandFooter compact />
      <SeasonalEffects />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
