import { useEffect } from 'react';
import {
  Flame,
  Gift,
  Monitor,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Timer,
  Type,
  X,
} from 'lucide-react';
import {
  useTheme,
  type ColorMode,
  type FontFamilyOption,
  type LineHeightOption,
  type ThemePack,
} from '@/contexts/ThemeContext';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
}

const COLOR_MODES: Array<{ id: ColorMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'light', label: 'Sáng', icon: Sun },
  { id: 'dark', label: 'Tối', icon: Moon },
  { id: 'system', label: 'Hệ thống', icon: Monitor },
];

const THEME_PACKS: Array<{
  id: ThemePack;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'default', label: 'Modern Clean', desc: 'Indigo & Slate tối giản', icon: Sparkles },
  { id: 'xmas', label: 'Giáng sinh', desc: 'Đỏ trầm, xanh thông & tuyết rơi', icon: Gift },
  { id: 'tet', label: 'Tết Nguyên Đán', desc: 'Đỏ son, vàng hoa mai & kem ấm', icon: Flame },
];

const FONT_OPTIONS: Array<{ id: FontFamilyOption; label: string; sample: string }> = [
  { id: 'inter', label: 'Inter', sample: 'Hiện đại, rõ nét' },
  { id: 'lexend', label: 'Lexend', sample: 'Tối ưu đọc nhanh' },
  { id: 'serif', label: 'Merriweather', sample: 'Sách giáo khoa' },
  { id: 'mono', label: 'JetBrains Mono', sample: 'Mã & công thức' },
];

const LINE_HEIGHTS: Array<{ id: LineHeightOption; label: string }> = [
  { id: 'compact', label: 'Gọn (1.4)' },
  { id: 'normal', label: 'Chuẩn (1.6)' },
  { id: 'relaxed', label: 'Thoáng (1.85)' },
];

export function SettingsDrawer({ open, onClose }: SettingsDrawerProps) {
  const { settings, updateSettings, resetSettings } = useTheme();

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
      aria-label="Cài đặt giao diện và khả năng đọc"
    >
      <div
        className="flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-5 py-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Cài đặt giao diện</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Tự động lưu cho cả Khách & Tài khoản</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800"
            aria-label="Đóng cài đặt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 p-5">
          {/* Color Mode */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Chế độ sáng / tối
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {COLOR_MODES.map((m) => {
                const Icon = m.icon;
                const active = settings.colorMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateSettings({ colorMode: m.id })}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border py-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Festive Theme Pack */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Chủ đề theo mùa
            </h3>
            <div className="space-y-2">
              {THEME_PACKS.map((pack) => {
                const Icon = pack.icon;
                const active = settings.themePack === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => updateSettings({ themePack: pack.id })}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{pack.label}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{pack.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Typography */}
          <section className="space-y-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              <Type className="h-3.5 w-3.5" /> Phông chữ & Cỡ chữ
            </h3>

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
                        ? 'border-accent-500 bg-accent-50/70 dark:border-accent-600 dark:bg-accent-950/40'
                        : 'border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{f.label}</p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{f.sample}</p>
                  </button>
                );
              })}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-zinc-600 dark:text-zinc-400">Cỡ chữ toàn hệ thống</span>
                <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {settings.fontSize}px
                </span>
              </div>
              <input
                type="range"
                min={14}
                max={22}
                step={1}
                value={settings.fontSize}
                onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                className="w-full accent-accent-600"
                aria-label="Cỡ chữ toàn hệ thống"
              />
              <div className="mt-0.5 flex justify-between font-mono text-[10px] text-zinc-400">
                <span>14px</span>
                <span>16px</span>
                <span>22px</span>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs text-zinc-600 dark:text-zinc-400">Giãn dòng (Line Height)</p>
              <div className="grid grid-cols-3 gap-1.5">
                {LINE_HEIGHTS.map((lh) => (
                  <button
                    key={lh.id}
                    type="button"
                    onClick={() => updateSettings({ lineHeight: lh.id })}
                    className={`rounded-lg border py-1.5 text-[11px] font-medium transition-colors ${
                      settings.lineHeight === lh.id
                        ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-600 dark:bg-accent-950/50 dark:text-accent-300'
                        : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {lh.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Accessibility & Study Bar */}
          <section className="space-y-3 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Trợ năng & Tập trung
            </h3>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Tắt hiệu ứng động (Reduce Motion)
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Dừng tuyết/hoa rơi và mọi chuyển động nhanh
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.reduceMotion}
                onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
                className="h-4 w-4 rounded border-zinc-300 text-accent-600 focus:ring-accent-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-start gap-2">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
                <div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Bật Thanh tập trung (Pomodoro + Audio)
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Luôn hiện ở góc dưới trên mọi trang
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showFocusBar}
                onChange={(e) => updateSettings({ showFocusBar: e.target.checked })}
                className="h-4 w-4 rounded border-zinc-300 text-accent-600 focus:ring-accent-500"
              />
            </label>
          </section>
        </div>

        <div className="border-t border-zinc-200 p-4 dark:border-zinc-800">
          <button type="button" onClick={resetSettings} className="btn-secondary w-full text-xs">
            <RotateCcw className="h-3.5 w-3.5" /> Khôi phục cài đặt mặc định
          </button>
        </div>
      </div>
    </div>
  );
}
