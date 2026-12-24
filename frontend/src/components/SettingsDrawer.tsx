import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Cpu,
  Flame,
  Gift,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  Type,
  X,
} from 'lucide-react';
import {
  FONT_SCALE_OPTIONS,
  THEME_CATALOG,
  useTheme,
  type FontFamilyOption,
} from '@/contexts/ThemeContext';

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
      aria-label="Cài đặt giao diện và cỡ chữ"
    >
      <div
        className="flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-line bg-surface text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">Giao diện & Cỡ chữ</h2>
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
          {/* 6 Themes */}
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <Palette className="h-3.5 w-3.5" /> 6 Chủ đề Giao diện
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {THEME_CATALOG.map((item) => {
                const active = settings.theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateSettings({ theme: item.id })}
                    className={`relative flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                        : 'border-line bg-surface hover:bg-surface-muted'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="flex items-center gap-1">
                        {item.swatches.map((hex, idx) => (
                          <span
                            key={idx}
                            className="h-3.5 w-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 text-accent-600" />}
                    </div>
                    <p className="text-xs font-semibold text-ink">{item.label}</p>
                    <p className="line-clamp-2 text-[10px] leading-snug text-ink-muted">{item.description}</p>
                  </button>
                );
              })}
            </div>

            {settings.theme === 'festive' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => updateSettings({ theme: 'festive', festiveVariant: 'tet' })}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                    settings.festiveVariant === 'tet'
                      ? 'border-accent-600 bg-accent-50 text-accent-700'
                      : 'border-line text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" /> Tết Nguyên Đán
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ theme: 'festive', festiveVariant: 'xmas' })}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                    settings.festiveVariant === 'xmas'
                      ? 'border-accent-600 bg-accent-50 text-accent-700'
                      : 'border-line text-ink-secondary hover:bg-surface-muted'
                  }`}
                >
                  <Gift className="h-3.5 w-3.5" /> Giáng sinh
                </button>
              </div>
            )}

            {settings.theme === 'high-contrast' && (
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
        </div>

        <div className="space-y-2 border-t border-line p-4">
          <Link
            to="/settings"
            onClick={onClose}
            className="btn-accent w-full text-xs"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Mở trang Cài đặt & Hồ sơ
          </Link>
          <button type="button" onClick={resetSettings} className="btn-secondary w-full text-xs">
            <RotateCcw className="h-3.5 w-3.5" /> Khôi phục mặc định
          </button>
        </div>
      </div>
    </div>
  );
}
