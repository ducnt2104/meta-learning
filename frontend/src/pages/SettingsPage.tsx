import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  Check,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Lock,
  Palette,
  PlayCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Timer,
  Type,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { EffectIntensity } from '@/catalog/types';
import { Layout } from '@/components/Layout';
import { openHandbook } from '@/components/HandbookCornerWidget';
import { launchOnboardingTour } from '@/components/OnboardingTour';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy, type EconomyEffectToggles } from '@/contexts/EconomyContext';
import {
  BORDER_RADIUS_OPTIONS,
  FONT_SCALE_OPTIONS,
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
  useTheme,
  type FontFamilyOption,
  type ThemeCategory,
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
const THEME_CATEGORIES: ThemeCategory[] = ['basic', 'modern', 'nature', 'seasonal'];

const INTENSITY_OPTIONS: Array<{ id: EffectIntensity; label: string; desc: string }> = [
  { id: 'off', label: 'Tắt', desc: 'Tối giản hoàn toàn' },
  { id: 'low', label: 'Nhẹ', desc: 'Tiết kiệm pin' },
  { id: 'normal', label: 'Chuẩn', desc: 'Cân bằng mượt mà' },
  { id: 'max', label: 'Tối đa', desc: 'Đầy đủ rực rỡ' },
];

const EFFECT_LAYER_ITEMS: Array<{
  key: keyof EconomyEffectToggles;
  label: string;
  desc: string;
}> = [
  { key: 'backgrounds', label: 'Hình nền động', desc: 'Hiệu ứng ánh sáng, sao trời và không gian nền sống động' },
  { key: 'cursorTrails', label: 'Vệt chuột & vuốt', desc: 'Dải sáng mượt theo con trỏ chuột hoặc đường vuốt cảm ứng' },
  { key: 'clickEffects', label: 'Hiệu ứng Click/Chạm', desc: 'Vòng sóng và hạt sáng nhẹ mỗi lần nhấn chọn' },
  { key: 'uiEffects', label: 'Hiệu ứng Giao diện', desc: 'Viền phát sáng, kính mờ và phản hồi nổi cho thẻ & nút bấm' },
  { key: 'sounds', label: 'Âm thanh SFX', desc: 'Âm thanh tương tác tinh tế khi nhấn nút, nhận Coin & hoàn thành' },
  { key: 'taskEffects', label: 'Hiệu ứng Hoàn thành', desc: 'Hiệu ứng chúc mừng khi nộp bài, hoàn thành bài học hoặc Pomodoro' },
  { key: 'avatarFrames', label: 'Khung Avatar', desc: 'Khung viền nghệ thuật và hào quang quanh ảnh đại diện' },
];

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, updateProfile } = useAuth();
  const { settings, activeTheme, updateSettings, setBorderRadius, resetSettings } = useTheme();
  const {
    isThemeOwned,
    effectToggles,
    updateEffectToggles,
    effectIntensity,
    setEffectIntensity,
    masterVolume,
    setMasterVolume,
    soundMuted,
    setSoundMuted,
  } = useEconomy();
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
              Tùy chỉnh 20 chủ đề giao diện, độ bo góc, 7 lớp hiệu ứng, âm thanh, cỡ chữ và thông tin cá nhân.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/shop" className="btn-accent text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              Cửa hàng 520+ Hiệu ứng
            </Link>
            <button
              type="button"
              onClick={() => openHandbook()}
              className="btn-secondary text-xs"
            >
              <BookMarked className="h-3.5 w-3.5 text-accent-600" />
              Mở Cuốn Sổ Hướng Dẫn
            </button>
            <button
              type="button"
              onClick={() => launchOnboardingTour()}
              className="btn-secondary text-xs"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              Chạy lại Hướng dẫn tương tác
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

        {/* 20 Themes grouped by category */}
        <section className="card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Palette className="h-4 w-4 text-accent-600" /> 20 Chủ đề Giao diện
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Chủ đề đã sở hữu chuyển đổi tức thì; chủ đề đặc biệt mở khóa bằng MetaLearn Coin tại Cửa hàng.
              </p>
            </div>
            <Link to="/shop?tab=themes" className="btn-secondary text-xs">
              <ShoppingBag className="h-3.5 w-3.5 text-accent-600" />
              Mở Kho Giao diện
            </Link>
          </div>

          {THEME_CATEGORIES.map((category) => {
            const items = THEME_CATALOG.filter((t) => t.category === category);
            return (
              <div key={category} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {THEME_CATEGORY_LABELS[category]} ({items.length})
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => {
                    const owned = item.free || isThemeOwned(item.id);
                    const active = activeTheme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (owned) {
                            updateSettings({ theme: item.id });
                          } else {
                            navigate('/shop?tab=themes');
                          }
                        }}
                        className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                            : owned
                            ? 'border-line bg-surface hover:bg-surface-muted'
                            : 'border-dashed border-line bg-surface-muted/35 hover:border-amber-400/70'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {item.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="h-4 w-4 rounded-full border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {active ? (
                            <Check className="h-4 w-4 text-accent-600" />
                          ) : !owned ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                              <Lock className="h-3 w-3" />
                              {item.coinPrice} MLC
                            </span>
                          ) : item.free ? (
                            <span className="text-[10px] font-medium text-ink-muted">Miễn phí</span>
                          ) : (
                            <span className="text-[10px] font-medium text-status-success">Đã sở hữu</span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-ink">{item.label}</p>
                          <p className="mt-0.5 text-xs text-ink-muted">{item.description}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {activeTheme === 'high-contrast' && (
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

        {/* Border Radius & 7-Layer Effects + Master Audio */}
        <section className="card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Sparkles className="h-4 w-4 text-accent-600" /> Độ bo góc, 7 Lớp Hiệu ứng & Âm thanh
            </h2>
            <Link to="/shop" className="text-xs font-semibold text-accent-600 hover:underline">
              Tùy chỉnh hiệu ứng tại Cửa hàng →
            </Link>
          </div>

          {/* Border Radius */}
          <div className="space-y-2.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Square className="h-3.5 w-3.5" /> Độ bo góc giao diện
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {BORDER_RADIUS_OPTIONS.map((opt) => {
                const active = settings.borderRadius === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBorderRadius(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                        : 'border-line text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-sm font-semibold">{opt.label}</p>
                    <p className="mt-0.5 text-[11px] opacity-80">{opt.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Intensity + Master Volume */}
          <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Cường độ hiệu ứng
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-2">
                {INTENSITY_OPTIONS.map((opt) => {
                  const active = effectIntensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEffectIntensity(opt.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                          : 'border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.label}</p>
                      <p className="text-[10px] opacity-80">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-line bg-surface-muted/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">Âm lượng Master</p>
                  <p className="text-xs text-ink-muted">Áp dụng cho mọi gói âm thanh SFX tương tác</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSoundMuted(!soundMuted)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    soundMuted
                      ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
                      : 'border-line bg-surface text-ink hover:bg-surface-muted'
                  }`}
                >
                  {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-accent-600" />}
                  {soundMuted ? 'Đang tắt tiếng' : `${Math.round(masterVolume * 100)}%`}
                </button>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <VolumeX className="h-4 w-4 shrink-0 text-ink-muted" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : masterVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (soundMuted && v > 0) setSoundMuted(false);
                    setMasterVolume(v);
                  }}
                  aria-label="Âm lượng Master"
                  className="w-full accent-accent-600"
                />
                <Volume2 className="h-4 w-4 shrink-0 text-ink-muted" />
              </div>
            </div>
          </div>

          {/* 7 Independent Effects Layer Toggles */}
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Bật / tắt độc lập từng lớp hiệu ứng
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {EFFECT_LAYER_ITEMS.map((layer) => (
                <label
                  key={layer.key}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3 hover:bg-surface-muted/40"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{layer.label}</p>
                    <p className="text-[11px] text-ink-muted">{layer.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(effectToggles[layer.key])}
                    onChange={(e) => updateEffectToggles({ [layer.key]: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-accent-600"
                  />
                </label>
              ))}
            </div>
          </div>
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
