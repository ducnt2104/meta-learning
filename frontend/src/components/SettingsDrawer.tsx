import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  Check,
  Cpu,
  Lock,
  Moon,
  Music2,
  Palette,
  PlayCircle,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Square,
  Sun,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEconomy } from '@/contexts/EconomyContext';
import {
  BORDER_RADIUS_OPTIONS,
  FONT_SCALE_OPTIONS,
  PERFORMANCE_MODE_OPTIONS,
  THEME_CATALOG,
  useTheme,
  type FontFamilyOption,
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

export const AUDIO_MIXER_STORAGE_KEY = 'metalearn_audio_mixer_v3';

export interface LocalAudioMixerPrefs {
  bgmVolume: number;
  voiceVolume: number;
}

export function readAudioMixerPrefs(): LocalAudioMixerPrefs {
  try {
    const raw = localStorage.getItem(AUDIO_MIXER_STORAGE_KEY);
    if (!raw) return { bgmVolume: 0.35, voiceVolume: 0.7 };
    const parsed = JSON.parse(raw) as Partial<LocalAudioMixerPrefs>;
    return {
      bgmVolume:
        typeof parsed.bgmVolume === 'number' && Number.isFinite(parsed.bgmVolume)
          ? Math.max(0, Math.min(1, parsed.bgmVolume))
          : 0.35,
      voiceVolume:
        typeof parsed.voiceVolume === 'number' && Number.isFinite(parsed.voiceVolume)
          ? Math.max(0, Math.min(1, parsed.voiceVolume))
          : 0.7,
    };
  } catch {
    return { bgmVolume: 0.35, voiceVolume: 0.7 };
  }
}

export function writeAudioMixerPrefs(prefs: LocalAudioMixerPrefs): void {
  try {
    localStorage.setItem(AUDIO_MIXER_STORAGE_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('metalearn:audio-mixer-changed', { detail: prefs }));
  } catch {
    // ignore storage quota errors
  }
}

export function SettingsDrawer({ open, onClose }: SettingsDrawerProps) {
  const navigate = useNavigate();
  const {
    settings,
    persistedTheme,
    isDark,
    updateSettings,
    setBorderRadius,
    resetSettings,
    performanceMode,
    setPerformanceMode,
  } = useTheme();
  const {
    isThemeOwned,
    equipItem,
    masterVolume,
    setMasterVolume,
    soundMuted,
    setSoundMuted,
  } = useEconomy();

  const [mixer, setMixer] = useState<LocalAudioMixerPrefs>(() => readAudioMixerPrefs());

  useEffect(() => {
    if (!open) return;
    setMixer(readAudioMixerPrefs());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const ownedThemes = THEME_CATALOG.filter((t) => t.free || isThemeOwned(t.id));
  const lockedCount = THEME_CATALOG.length - ownedThemes.length;

  const handleMixerChange = (partial: Partial<LocalAudioMixerPrefs>) => {
    const next = { ...mixer, ...partial };
    setMixer(next);
    writeAudioMixerPrefs(next);
  };

  return (
    <div
      className="no-print fixed inset-0 z-[90] flex justify-end bg-zinc-950/50"
      data-no-print="true"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt nhanh"
    >
      <div
        className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Cài đặt nhanh</h2>
            <p className="text-xs text-ink-muted">Áp dụng tức thì cho phiên làm việc</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Đóng cài đặt nhanh"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 p-5">
          {/* Quick Light / Dark Mode Switch */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Chế độ hiển thị
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => equipItem('themes', 'light')}
                className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  !isDark && persistedTheme === 'light'
                    ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                    : 'border-line text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Sun className="h-4 w-4" />
                Chế độ Sáng
              </button>
              <button
                type="button"
                onClick={() => equipItem('themes', 'dark')}
                className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  persistedTheme === 'dark'
                    ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                    : 'border-line text-ink-secondary hover:bg-surface-muted'
                }`}
              >
                <Moon className="h-4 w-4" />
                Chế độ Tối
              </button>
            </div>
          </section>

          {/* Owned Themes Only + Shop Link for Locked Themes */}
          <section className="space-y-3 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <Palette className="h-3.5 w-3.5" /> Giao diện đã sở hữu ({ownedThemes.length})
              </h3>
              <Link
                to="/shop?tab=themes"
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600 hover:underline"
              >
                <ShoppingBag className="h-3 w-3" />
                Khám phá thêm
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {ownedThemes.map((item) => {
                const active = persistedTheme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => equipItem('themes', item.id)}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                        : 'border-line bg-surface hover:bg-surface-muted'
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
                      {active && <Check className="h-3.5 w-3.5 text-accent-600" />}
                    </div>
                    <p className="line-clamp-1 text-xs font-semibold text-ink">{item.label}</p>
                  </button>
                );
              })}
            </div>

            {lockedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/shop?tab=themes');
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-surface-muted/40 px-3 py-2.5 text-left text-xs text-ink-secondary transition-colors hover:border-accent-500 hover:text-ink"
              >
                <span className="inline-flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-amber-500" />
                  <span>Còn {lockedCount} chủ đề đặc biệt trong Cửa hàng</span>
                </span>
                <span className="font-semibold text-accent-600">Mở khóa →</span>
              </button>
            )}

            {persistedTheme === 'high-contrast' && (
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

          {/* 3-Channel Audio Controls (SFX / BGM / Voice) */}
          <section className="space-y-3 border-t border-line pt-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <Music2 className="h-3.5 w-3.5" /> Âm lượng
              </h3>
              <button
                type="button"
                onClick={() => setSoundMuted(!soundMuted)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  soundMuted
                    ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
                    : 'border-line bg-surface text-ink-secondary hover:text-ink'
                }`}
              >
                {soundMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-accent-600" />
                )}
                {soundMuted ? 'Đang tắt tiếng' : 'Đang bật'}
              </button>
            </div>

            <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/35 p-3 text-xs">
              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-ink">Hiệu ứng (SFX)</span>
                  <span className="font-mono text-ink-muted">
                    {soundMuted ? 0 : Math.round(masterVolume * 100)}%
                  </span>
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
                  aria-label="Âm lượng hiệu ứng SFX"
                  className="w-full accent-accent-600"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-ink">Nhạc nền (BGM)</span>
                  <span className="font-mono text-ink-muted">
                    {soundMuted ? 0 : Math.round(mixer.bgmVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : mixer.bgmVolume}
                  onChange={(e) => handleMixerChange({ bgmVolume: Number(e.target.value) })}
                  aria-label="Âm lượng nhạc nền BGM"
                  className="w-full accent-accent-600"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-medium text-ink">Giọng đọc & Âm thanh tùy chỉnh</span>
                  <span className="font-mono text-ink-muted">
                    {soundMuted ? 0 : Math.round(mixer.voiceVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : mixer.voiceVolume}
                  onChange={(e) => handleMixerChange({ voiceVolume: Number(e.target.value) })}
                  aria-label="Âm lượng giọng đọc và nguồn tùy chỉnh"
                  className="w-full accent-accent-600"
                />
              </div>
            </div>
          </section>

          {/* Typography & Border Radius */}
          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Type className="h-3.5 w-3.5" /> Cỡ chữ & Kiểu chữ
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

            <div className="space-y-1.5 pt-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <Square className="h-3 w-3" /> Độ bo góc
              </p>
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
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Performance Mode, Reduce Motion & Low-Spec */}
          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Cpu className="h-3.5 w-3.5" /> Hiệu năng & Trợ năng
            </h3>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-ink-secondary">Chế độ hiệu năng</p>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Chế độ hiệu năng">
                {PERFORMANCE_MODE_OPTIONS.map((opt) => {
                  const active = performanceMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setPerformanceMode(opt.id)}
                      className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                          : 'border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.label}</p>
                      <p className="mt-0.5 text-[10px] leading-snug opacity-80">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-xs font-semibold text-ink">Giảm chuyển động</p>
                <p className="text-[11px] text-ink-muted">Dừng hoạt ảnh nền và hiệu ứng bay</p>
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
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                <div>
                  <p className="text-xs font-semibold text-ink">Chế độ máy cấu hình thấp</p>
                  <p className="text-[11px] text-ink-muted">Tối giản hiệu ứng để máy chạy mượt</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.lowSpecMode}
                onChange={(e) => updateSettings({ lowSpecMode: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-accent-600"
              />
            </label>
          </section>

          {/* Help Actions */}
          <section className="space-y-2 border-t border-line pt-5">
            <button
              type="button"
              onClick={() => {
                onClose();
                openHandbook();
              }}
              className="btn-secondary w-full justify-start text-xs"
            >
              <BookMarked className="h-3.5 w-3.5 text-accent-600" />
              Mở Sổ tay Hướng dẫn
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
              Chạy lại hướng dẫn tương tác
            </button>
          </section>
        </div>

        <div className="space-y-2 border-t border-line p-4">
          <div className="grid grid-cols-2 gap-2">
            <Link to="/shop" onClick={onClose} className="btn-secondary text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              Cửa hàng
            </Link>
            <Link to="/settings" onClick={onClose} className="btn-accent text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Cài đặt đầy đủ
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
