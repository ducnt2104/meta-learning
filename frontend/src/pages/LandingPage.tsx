import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Cpu,
  Flame,
  FlaskConical,
  GraduationCap,
  KeyRound,
  LogIn,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  TreePine,
  FileUp,
  BarChart3,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { EngineBadge } from '@/components/EngineBadge';
import { CommandPalette } from '@/components/CommandPalette';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import type { FeaturedExam, HealthResponse } from '@/types';
import { Search, SlidersHorizontal } from 'lucide-react';

export function LandingPage() {
  const { isDark, toggleTheme, settings } = useTheme();
  const { isAuthenticated, user, homePathForRole } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [featuredExams, setFeaturedExams] = useState<FeaturedExam[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get<HealthResponse>('/api/health', { skipAuth: true })
      .then((res) => {
        if (active) {
          setHealth(res);
          setHealthError(false);
        }
      })
      .catch(() => {
        if (active) setHealthError(true);
      });
    api
      .get<FeaturedExam[] | { exams?: FeaturedExam[] }>('/api/public/featured-exams', { skipAuth: true })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.exams || [];
        setFeaturedExams(list.slice(0, 6));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isOnline = health?.status === 'ok';

  return (
    <div className="app-shell min-h-screen bg-[rgb(var(--color-canvas))] text-[rgb(var(--color-text))]">
      {settings.themePack !== 'default' && <div className="festive-ribbon no-print" aria-hidden="true" />}
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" />
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight">
                MetaLearn <span className="text-accent-600 dark:text-accent-400">AI</span>
              </span>
              {settings.themePack === 'xmas' && (
                <TreePine className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              )}
              {settings.themePack === 'tet' && (
                <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
              )}
              <span className="ml-0.5 hidden rounded-full border border-zinc-200 px-2 py-0.5 text-[10px] font-medium text-zinc-500 sm:inline-block dark:border-zinc-800 dark:text-zinc-400">
                Azota-Plus & Adaptive
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {/* Live Health Dot */}
            <div
              className="hidden items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs text-zinc-600 md:flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              title={
                isOnline
                  ? `API online • Uptime ${health.uptime_seconds}s • DB: ${health.db_connected ? 'Đã kết nối' : 'Chưa kết nối'} • AI Keys: ${health.gemini_pool.healthy}/${health.gemini_pool.total}`
                  : 'Đang kiểm tra trạng thái máy chủ'
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline
                    ? health.db_connected
                      ? 'bg-emerald-500'
                      : 'bg-amber-500'
                    : healthError
                    ? 'bg-rose-500'
                    : 'bg-zinc-400 animate-pulse'
                }`}
              />
              <span>
                {isOnline
                  ? health.db_connected
                    ? 'Hệ thống sẵn sàng'
                    : 'API online (chưa gắn DB)'
                  : healthError
                  ? 'Chế độ ngoại tuyến'
                  : 'Đang kết nối...'}
              </span>
            </div>

            <EngineBadge className="hidden sm:inline-flex" />

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 md:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
              title="Tìm nhanh (Ctrl + K)"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="font-mono text-[10px]">Ctrl K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label="Cài đặt giao diện"
              title="Cài đặt giao diện & phông chữ"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label="Đổi giao diện sáng/tối"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated && user ? (
              <Link to={homePathForRole(user.role)} className="btn-primary px-3.5 py-2 text-xs sm:text-sm">
                Vào bảng điều khiển
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link to="/login" className="btn-primary px-3.5 py-2 text-xs sm:text-sm">
                <LogIn className="h-4 w-4" />
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <div className="max-w-3xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <Cpu className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" />
            Kiến trúc Local-First • Rust WASM + Axum + MongoDB + Gemini Multi-Key
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-zinc-950 sm:text-5xl dark:text-white">
            Chẩn đoán lỗ hổng kiến thức trong 5 phút. Khảo thí thông minh tốc độ cao.
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400">
            MetaLearn AI kết hợp <strong className="font-semibold text-zinc-900 dark:text-zinc-200">Lộ trình học thích ứng 4 lớp</strong> (phát hiện cả hiểu nhầm và đoán mò),{' '}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-200">Phòng thí nghiệm ảo cô lập</strong>, và hệ thống tạo đề{' '}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-200">Azota-Plus</strong> bóc tách file ngay trên trình duyệt bằng WebAssembly.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/learn" className="btn-accent px-5 py-2.5">
              <Sparkles className="h-4 w-4" />
              Học ngay (không cần đăng nhập)
            </Link>
            <Link to="/library" className="btn-primary px-5 py-2.5">
              <FlaskConical className="h-4 w-4" />
              10 mô phỏng tương tác (Offline)
            </Link>
            <Link to="/join" className="btn-secondary px-5 py-2.5">
              <KeyRound className="h-4 w-4" />
              Vào phòng thi bằng mã 6 ký tự
            </Link>
          </div>

          {featuredExams.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-zinc-500 dark:text-zinc-400">Đề mẫu thử ngay:</span>
              {featuredExams.map((ex) => (
                <Link
                  key={ex.share_code}
                  to={`/exam/${ex.share_code}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 font-medium text-zinc-700 transition-colors hover:border-accent-400 hover:text-accent-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <span className="font-mono font-bold text-accent-600 dark:text-accent-400">{ex.share_code}</span>
                  <span className="hidden sm:inline">• {ex.subject || ex.title}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* 4 Quick Action Cards */}
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/learn"
            className="card group flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700"
          >
            <div>
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Học ngay (Khách)</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                Nhập chủ đề hoặc tải tài liệu, làm chẩn đoán 05:00 và nhận lộ trình cá nhân hóa lưu cục bộ.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400">
              Bắt đầu chẩn đoán <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          <Link
            to="/join"
            className="card group flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700"
          >
            <div>
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                <KeyRound className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Vào phòng thi</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                Nhập mã 6 ký tự từ giáo viên. Tự lưu nháp chống mất bài khi F5, đồng hồ đồng bộ máy chủ.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400">
              Nhập mã thi <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          <Link
            to={isAuthenticated && (user?.role === 'TEACHER' || user?.role === 'ADMIN') ? '/exams/new' : '/register'}
            className="card group flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700"
          >
            <div>
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                <FileUp className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Tạo đề Azota-Plus</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                Sinh đề bằng AI, bóc tách DOCX/PDF/TXT bằng Rust WASM dưới 200ms hoặc soạn công thức KaTeX.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400">
              Mở trình tạo đề <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>

          <Link
            to="/login"
            className="card group flex flex-col justify-between p-5 transition-colors hover:border-accent-400 dark:hover:border-accent-700"
          >
            <div>
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                <GraduationCap className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Đăng nhập / Đăng ký</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                Đồng bộ dữ liệu khách lên MongoDB, quản lý lớp học, ngân hàng câu hỏi và bảng phân tích điểm.
              </p>
            </div>
            <div className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400">
              Truy cập tài khoản <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        </div>

        {/* Architecture Pillars */}
        <div className="mt-16 border-t border-zinc-200 pt-12 dark:border-zinc-800">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Ba trụ cột kỹ thuật
          </p>
          <div className="mt-6 grid gap-8 md:grid-cols-3">
            <div>
              <div className="mb-3 flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                <Timer className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                <h3 className="text-sm font-semibold">Chẩn đoán 4 lớp & Phát hiện đoán mò</h3>
              </div>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Đo thời gian phản xạ từng câu bằng <code className="font-mono text-xs">performance.now()</code> để phân tách rõ kiến thức nền vững, lỗ hổng, hiểu nhầm do chọn phương án nhiễu và câu trả lời nghi đoán mò (&lt; 3 giây).
              </p>
            </div>
            <div>
              <div className="mb-3 flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                <FlaskConical className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                <h3 className="text-sm font-semibold">Thí nghiệm ảo cô lập (Sandbox)</h3>
              </div>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Mô phỏng HTML5 Canvas/SVG tương tác chạy trong <code className="font-mono text-xs">iframe sandbox=&quot;allow-scripts&quot;</code> (không cấp <code className="font-mono text-xs">allow-same-origin</code>), lưu cache vào cơ sở dữ liệu tránh gọi AI lặp lại.
              </p>
            </div>
            <div>
              <div className="mb-3 flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                <BarChart3 className="h-4 w-4 text-accent-600 dark:text-accent-400" />
                <h3 className="text-sm font-semibold">Phân tích khảo thí & Xuất Excel an toàn</h3>
              </div>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Histogram phổ điểm, Item Analysis từng câu hỏi, bảng xếp hạng chống gian lận chuyển tab và xuất CSV/XLSX có khử mã độc công thức (<code className="font-mono text-xs">= + - @</code>).
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-zinc-200 bg-white py-6 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-zinc-500 sm:px-6 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>MetaLearn AI — Bảo mật Argon2, JWT, Gemini Multi-Key Failover & Local-First IndexedDB</span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/learn" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              Học thích ứng
            </Link>
            <Link to="/join" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              Phòng thi
            </Link>
            <Link to="/login" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              Đăng nhập
            </Link>
          </div>
        </div>
      </footer>
      <SeasonalEffects />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenSettings={() => setSettingsOpen(true)} />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
