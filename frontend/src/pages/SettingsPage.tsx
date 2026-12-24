import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Cpu,
  Flame,
  Gift,
  HelpCircle,
  Palette,
  PlayCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  Timer,
  Type,
  User as UserIcon,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { launchOnboardingTour } from '@/components/OnboardingTour';
import { useAuth } from '@/contexts/AuthContext';
import {
  FONT_SCALE_OPTIONS,
  THEME_CATALOG,
  useTheme,
  type FontFamilyOption,
} from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import {
  EDUCATION_LEVEL_LABELS,
  GRADE_OPTIONS_BY_LEVEL,
  type EducationLevel,
} from '@/types';

const FONT_OPTIONS: Array<{ id: FontFamilyOption; label: string; sample: string }> = [
  { id: 'inter', label: 'Inter', sample: 'Hiện đại, rõ dấu' },
  { id: 'lexend', label: 'Lexend', sample: 'Tối ưu đọc nhanh' },
  { id: 'serif', label: 'Merriweather', sample: 'Sách giáo khoa' },
  { id: 'mono', label: 'JetBrains Mono', sample: 'Công thức & mã' },
];

const EDUCATION_LEVELS: EducationLevel[] = ['TIEU_HOC', 'THCS', 'THPT', 'DAI_HOC', 'TU_HOC'];

export function SettingsPage() {
  const { user, isAuthenticated, updateProfile } = useAuth();
  const { settings, updateSettings, resetSettings } = useTheme();
  const toast = useToast();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    (user?.education_level as EducationLevel) || 'THPT'
  );
  const [gradeLevel, setGradeLevel] = useState(user?.grade_level || 'Lớp 11');
  const [schoolName, setSchoolName] = useState(user?.school_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    const lvl = (EDUCATION_LEVELS.includes(user.education_level as EducationLevel)
      ? (user.education_level as EducationLevel)
      : 'THPT');
    setEducationLevel(lvl);
    setGradeLevel(user.grade_level || GRADE_OPTIONS_BY_LEVEL[lvl][0]);
    setSchoolName(user.school_name || '');
  }, [user]);

  const handleEducationChange = (next: EducationLevel) => {
    setEducationLevel(next);
    const grades = GRADE_OPTIONS_BY_LEVEL[next];
    if (!grades.includes(gradeLevel)) {
      setGradeLevel(grades[0]);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        full_name: fullName.trim(),
        education_level: educationLevel,
        grade_level: gradeLevel,
        school_name: schoolName.trim() || undefined,
      });
      toast.success('Đã cập nhật hồ sơ cá nhân.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể cập nhật hồ sơ lúc này.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">Cài đặt & Hồ sơ</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Tùy chỉnh 6 chủ đề giao diện, 4 mức cỡ chữ, hiệu năng thiết bị và thông tin cá nhân.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => launchOnboardingTour()}
              className="btn-secondary text-xs"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              Mở hướng dẫn tương tác
            </button>
            <Link to="/guide" className="btn-ghost text-xs">
              <HelpCircle className="h-3.5 w-3.5" />
              Trang hướng dẫn
            </Link>
          </div>
        </header>

        {/* Profile Section (Authenticated users) */}
        {isAuthenticated && user && (
          <section className="card space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <UserIcon className="h-4 w-4 text-accent-600" /> Hồ sơ học tập
              </h2>
              {user.email_verified && (
                <span className="badge-success">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Email đã xác thực
                </span>
              )}
            </div>

            <form onSubmit={handleSaveProfile} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="profile-fullname">
                  Họ và tên
                </label>
                <input
                  id="profile-fullname"
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="label">Email đăng nhập</label>
                <input className="input" value={user.email} disabled />
              </div>

              <div>
                <label className="label" htmlFor="profile-edu">
                  Cấp học
                </label>
                <select
                  id="profile-edu"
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
                <label className="label" htmlFor="profile-grade">
                  Khối lớp / Trình độ
                </label>
                <select
                  id="profile-grade"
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

              <div className="sm:col-span-2">
                <label className="label" htmlFor="profile-school">
                  Trường học / Đơn vị (tùy chọn)
                </label>
                <input
                  id="profile-school"
                  className="input"
                  placeholder="Ví dụ: THPT Nam Cát Tiên"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end sm:col-span-2">
                <button type="submit" disabled={savingProfile} className="btn-accent text-xs">
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? 'Đang lưu...' : 'Lưu hồ sơ'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* 6 Themes */}
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Palette className="h-4 w-4 text-accent-600" /> 6 Chủ đề Giao diện
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {THEME_CATALOG.map((item) => {
              const active = settings.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updateSettings({ theme: item.id })}
                  className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                      : 'border-line bg-surface hover:bg-surface-muted'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      {item.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-4 w-4 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {active && <Check className="h-4 w-4 text-accent-600" />}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">{item.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {settings.theme === 'festive' && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'festive', festiveVariant: 'tet' })}
                className={`btn-secondary min-h-[36px] px-3 py-1.5 text-xs ${
                  settings.festiveVariant === 'tet' ? 'border-accent-600 text-accent-600' : ''
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> Biến thể Tết Nguyên Đán
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'festive', festiveVariant: 'xmas' })}
                className={`btn-secondary min-h-[36px] px-3 py-1.5 text-xs ${
                  settings.festiveVariant === 'xmas' ? 'border-accent-600 text-accent-600' : ''
                }`}
              >
                <Gift className="h-3.5 w-3.5" /> Biến thể Giáng sinh
              </button>
            </div>
          )}

          {settings.theme === 'high-contrast' && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-line p-3 text-xs">
              <span>Dùng nền đen chữ trắng cho chế độ Tương phản cao</span>
              <input
                type="checkbox"
                checked={settings.highContrastDark}
                onChange={(e) => updateSettings({ highContrastDark: e.target.checked })}
                className="h-4 w-4 accent-accent-600"
              />
            </label>
          )}
        </section>

        {/* 4-Level Font Scale & Font Family */}
        <section className="card space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Type className="h-4 w-4 text-accent-600" /> Cỡ chữ Toàn hệ thống (4 cấp)
          </h2>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {FONT_SCALE_OPTIONS.map((opt) => {
              const active = settings.fontScale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ fontScale: opt.id })}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                      : 'border-line text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <p className="text-sm font-semibold">{opt.label}</p>
                  <p className="mt-0.5 font-mono text-[11px] opacity-80">{opt.hint}</p>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-line bg-surface-muted/50 p-4">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Xem trước cỡ chữ vùng đọc đề & bài học
            </p>
            <p className="reading-prose text-ink">
              Một vật dao động điều hòa với phương trình chuẩn. Tính vận tốc cực đại và nhận xét dấu của gia tốc tại vị trí cân bằng — chữ rõ nét, không chạm dấu tiếng Việt.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => updateSettings({ fontFamily: f.id })}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  settings.fontFamily === f.id
                    ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                    : 'border-line hover:bg-surface-muted'
                }`}
              >
                <p className="text-xs font-semibold text-ink">{f.label}</p>
                <p className="text-[11px] text-ink-muted">{f.sample}</p>
              </button>
            ))}
          </div>
        </section>

        {/* Low-Spec Mode & Focus Preferences */}
        <section className="card space-y-3 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-ink">Hiệu năng & Tập trung</h2>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
            <div className="flex items-start gap-2.5">
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
              <div>
                <p className="text-sm font-semibold text-ink">Chế độ máy cấu hình yếu</p>
                <p className="text-xs text-ink-muted">
                  Tắt hoàn toàn chuyển động, hiệu ứng nền và làm mượt thao tác trên máy tính, điện thoại đời cũ.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.lowSpecMode}
              onChange={(e) => updateSettings({ lowSpecMode: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-accent-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
            <div>
              <p className="text-sm font-semibold text-ink">Giảm chuyển động</p>
              <p className="text-xs text-ink-muted">Tắt hiệu ứng hoa mai, tuyết rơi và hoạt ảnh chuyển trang.</p>
            </div>
            <input
              type="checkbox"
              checked={settings.reduceMotion}
              disabled={settings.lowSpecMode}
              onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-accent-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
            <div className="flex items-start gap-2.5">
              <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
              <div>
                <p className="text-sm font-semibold text-ink">Luôn hiển thị thanh đồng hồ tập trung</p>
                <p className="text-xs text-ink-muted">Giữ Pomodoro và âm thanh nền sẵn sàng trên mọi màn hình.</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showFocusBar}
              onChange={(e) => updateSettings({ showFocusBar: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-accent-600"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {user?.role === 'ADMIN' ? (
              <Link to="/admin" className="btn-secondary text-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-accent-600" />
                Mở trang Quản trị hệ thống
              </Link>
            ) : (
              <span />
            )}
            <button type="button" onClick={resetSettings} className="btn-secondary text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Khôi phục cài đặt mặc định
            </button>
          </div>
        </section>
      </div>
    </Layout>
  );
}
