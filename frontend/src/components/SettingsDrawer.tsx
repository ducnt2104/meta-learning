import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  Check,
  Cpu,
  Lock,
  Palette,
  PlayCircle,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Square,
  Timer,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { EffectIntensity } from '@/catalog/types';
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
import { openHandbook } from './HandbookCornerWidget';
import { launchOnboardingTour } from './OnboardingTour';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
}

const FONT_OPTIONS: Array<{ id: FontFamilyOption; label: string; sample: string }> = [
  { id: 'inter', label: 'Inter', sample: 'Hiện đại, rõ dấu' },
  { id: 'lexend', label: 'Lexend', sample: 'Tối ưu đọc nhanh' },
  { id: 'serif', label: 'Merriweather', sample: 'Sách giáo khoa' },
  { id: 'mono', label: 'JetBrains Mono', sample: 'Công thức & mã' },
];

const THEME_CATEGORIES: ThemeCategory[] = ['basic', 'modern', 'nature', 'seasonal'];

const INTENSITY_OPTIONS: Array<{ id: EffectIntensity; label: string }> = [
  { id: 'off', label: 'Tắt' },
  { id: 'low', label: 'Nhẹ' },
  { id: 'normal', label: 'Chuẩn' },
  { id: 'max', label: 'Tối đa' },
];

const EFFECT_LAYER_ITEMS: Array<{
  key: keyof EconomyEffectToggles;
  label: string;
  desc: string;
}> = [
  { key: 'backgrounds', label: 'Hình nền động', desc: 'Ánh sáng, sao trời và chuyển động nền tinh tế' },
  { key: 'cursorTrails', label: 'Vệt chuột & vuốt', desc: 'Dải sáng mượt theo con trỏ hoặc thao tác chạm' },
  { key: 'clickEffects', label: 'Hiệu ứng Click/Chạm', desc: 'Sóng lan tỏa và hạt sáng mỗi khi bấm' },
  { key: 'uiEffects', label: 'Hiệu ứng Giao diện', desc: 'Viền sáng, kính mờ và phản hồi nổi trên thẻ & nút' },
  { key: 'sounds', label: 'Âm thanh SFX', desc: 'Âm thanh tương tác khi bấm nút, nhận Coin & hoàn thành' },
  { key: 'taskEffects', label: 'Hiệu ứng Hoàn thành', desc: 'Pháo giấy và chúc mừng khi nộp bài, xong mục tiêu' },
  { key: 'avatarFrames', label: 'Khung Avatar', desc: 'Viền động và hào quang quanh ảnh đại diện' },
];

export function SettingsDrawer({ open, onClose }: SettingsDrawerProps) {
  const navigate = useNavigate();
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-[90] flex justify-end bg-zinc-950/50"
      data-no-print="true"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt giao diện, hiệu ứng và cỡ chữ"
    >
      <div
        className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Giao diện, Hiệu ứng & Cỡ chữ</h2>
            <p className="text-xs text-ink-muted">Tự động lưu trên thiết bị này</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng cài đặt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 p-5">
          {/* 20 Themes grouped by category */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <Palette className="h-3.5 w-3.5" /> 20 Chủ đề Giao diện
              </h3>
              <Link
                to="/shop?tab=themes"
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:underline"
              >
                <ShoppingBag className="h-3 w-3" /> Kho giao diện
              </Link>
            </div>

            {THEME_CATEGORIES.map((category) => {
              const items = THEME_CATALOG.filter((t) => t.category === category);
              return (
                <div key={category} className="space-y-2">
                  <p className="text-[11px] font-semibold text-ink-secondary">
                    {THEME_CATEGORY_LABELS[category]} ({items.length})
                  </p>
                  <div className="grid grid-cols-2 gap-2">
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
                              onClose();
                              navigate('/shop?tab=themes');
                            }
                          }}
                          className={`relative flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
                            active
                              ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                              : owned
                              ? 'border-line bg-surface hover:bg-surface-muted'
                              : 'border-dashed border-line bg-surface-muted/35 hover:border-amber-400/70'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="flex items-center gap-1">
                              {item.swatches.map((hex, idx) => (
                                <span
                                  key={idx}
                                  className="h-3 w-3 rounded-full border border-black/15"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </span>
                            {active ? (
                              <Check className="h-3.5 w-3.5 text-accent-600" />
                            ) : !owned ? (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                <Lock className="h-2.5 w-2.5" />
                                {item.coinPrice} MLC
                              </span>
                            ) : null}
                          </div>
                          <p className="line-clamp-1 text-xs font-semibold text-ink">{item.label}</p>
                          <p className="line-clamp-2 text-[10px] leading-snug text-ink-muted">{item.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {activeTheme === 'high-contrast' && (
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
                <span>Nền đen chữ trắng tương phản cao</span>
                <input
                  type="checkbox"
                  checked={settings.highContrastDark}
                  onChange={(e) => updateSettings({ highContrastDark: e.target.checked })}
                  className="h-4 w-4 accent-accent-600"
                />
              </label>
            )}
          </section>

          {/* Border Radius */}
          <section className="space-y-2.5 border-t border-line pt-5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Square className="h-3.5 w-3.5" /> Độ bo góc
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {BORDER_RADIUS_OPTIONS.map((opt) => {
                const active = settings.borderRadius === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBorderRadius(opt.id)}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                        : 'border-line text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.label}</p>
                    <p className="mt-0.5 text-[10px] opacity-80">{opt.hint}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 7-Layer Effects & Master Audio Controls */}
          <section className="space-y-3 border-t border-line pt-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <Sparkles className="h-3.5 w-3.5" /> Hiệu ứng & Âm thanh (7 lớp)
              </h3>
              <Link
                to="/shop"
                onClick={onClose}
                className="text-[11px] font-semibold text-accent-600 hover:underline"
              >
                Mở Cửa hàng
              </Link>
            </div>

            {/* Intensity selector */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-ink">Cường độ hiệu ứng</p>
              <div className="grid grid-cols-4 gap-1.5">
                {INTENSITY_OPTIONS.map((opt) => {
                  const active = effectIntensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEffectIntensity(opt.id)}
                      className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Master Volume + Mute */}
            <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Âm lượng Master</span>
                <button
                  type="button"
                  onClick={() => setSoundMuted(!soundMuted)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                    soundMuted
                      ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
                      : 'border-line bg-surface text-ink-secondary hover:text-ink'
                  }`}
                >
                  {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5 text-accent-600" />}
                  {soundMuted ? 'Đang tắt tiếng' : `${Math.round(masterVolume * 100)}%`}
                </button>
              </div>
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
            </div>

            {/* 7 Independent Layer Toggles */}
            <div className="space-y-1.5">
              {EFFECT_LAYER_ITEMS.map((layer) => (
                <label
                  key={layer.key}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{layer.label}</p>
                    <p className="truncate text-[10px] text-ink-muted">{layer.desc}</p>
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
          </section>

          {/* 4-Level Font Scale */}
          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Type className="h-3.5 w-3.5" /> Cỡ chữ Toàn hệ thống (4 cấp)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {FONT_SCALE_OPTIONS.map((opt) => {
                const active = settings.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateSettings({ fontScale: opt.id })}
                    className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                        : 'border-line text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.label}</p>
                    <p className="font-mono text-[10px] opacity-80">{opt.hint}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Xem trước vùng đọc đề
              </p>
              <p className="reading-prose text-ink">
                Cho hàm số bậc hai đi qua đỉnh Ẩn và điểm Ổn định — rõ dấu tiếng Việt, dễ đọc lâu.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {FONT_OPTIONS.map((f) => {
                const active = settings.fontFamily === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateSettings({ fontFamily: f.id })}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                        : 'border-line hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink">{f.label}</p>
                    <p className="text-[10px] text-ink-muted">{f.sample}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Low-Spec & Focus */}
          <section className="space-y-2.5 border-t border-line pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Hiệu năng & Tập trung
            </h3>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div className="flex items-start gap-2">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                <div>
                  <p className="text-xs font-semibold text-ink">Chế độ máy cấu hình yếu</p>
                  <p className="text-[11px] text-ink-muted">Tắt chuyển động, hiệu ứng nền để máy chạy mượt hơn</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.lowSpecMode}
                onChange={(e) => updateSettings({ lowSpecMode: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-accent-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-xs font-semibold text-ink">Giảm chuyển động</p>
                <p className="text-[11px] text-ink-muted">Dừng hoa rơi, tuyết rơi và hoạt ảnh nhanh</p>
              </div>
              <input
                type="checkbox"
                checked={settings.reduceMotion}
                disabled={settings.lowSpecMode}
                onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-accent-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div className="flex items-start gap-2">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                <div>
                  <p className="text-xs font-semibold text-ink">Luôn hiện thanh đồng hồ học</p>
                  <p className="text-[11px] text-ink-muted">Hiện Pomodoro & âm thanh nền ở mọi trang</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showFocusBar}
                onChange={(e) => updateSettings({ showFocusBar: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-accent-600"
              />
            </label>
          </section>

          {/* Handbook & Spotlight Quick Actions */}
          <section className="space-y-2 border-t border-line pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Hướng dẫn & Hỗ trợ nhanh
            </h3>
            <button
              type="button"
              onClick={() => {
                onClose();
                openHandbook();
              }}
              className="btn-secondary w-full justify-start text-xs"
            >
              <BookMarked className="h-3.5 w-3.5 text-accent-600" />
              Mở Cuốn Sổ Hướng Dẫn
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                launchOnboardingTour();
              }}
              className="btn-secondary w-full justify-start text-xs"
            >
              <PlayCircle className="h-3.5 w-3.5 text-accent-600" />
              Chạy lại Hướng dẫn tương tác
            </button>
          </section>
        </div>

        <div className="space-y-2 border-t border-line p-4">
          <div className="grid grid-cols-2 gap-2">
            <Link to="/shop" onClick={onClose} className="btn-secondary text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              Cửa hàng 520+
            </Link>
            <Link to="/settings" onClick={onClose} className="btn-accent text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Cài đặt & Hồ sơ
            </Link>
          </div>
          <button type="button" onClick={resetSettings} className="btn-ghost w-full text-xs">
            <RotateCcw className="h-3.5 w-3.5" /> Khôi phục mặc định
          </button>
        </div>
      </div>
    </div>
  );
}
