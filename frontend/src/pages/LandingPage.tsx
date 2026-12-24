import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Compass,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  KeyRound,
  LogIn,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { BrandFooter } from '@/components/BrandFooter';
import { CommandPalette } from '@/components/CommandPalette';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { SeasonalEffects } from '@/components/SeasonalEffects';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';

const AUDIENCE_TAGS = [
  'Tiểu học (Lớp 1–5)',
  'THCS (Lớp 6–9)',
  'THPT (Lớp 10–12)',
  'Đại học',
  'Tự học',
  'Giáo viên',
];

const FEATURE_CARDS = [
  {
    icon: Sparkles,
    title: 'Học thích ứng AI',
    subtitle: 'Chẩn đoán 5 phút, lộ trình đúng lỗ hổng kiến thức.',
    cta: 'Bắt đầu học',
    to: '/learn',
  },
  {
    icon: FlaskConical,
    title: 'Mô hình 2D & 3D',
    subtitle: 'Trực quan Toán, Lý, Hóa, Tin ngay trên trình duyệt.',
    cta: 'Mở thư viện',
    to: '/library',
  },
  {
    icon: ClipboardCheck,
    title: 'Phòng thi chuẩn A50',
    subtitle: 'Làm bài mượt, xem bảng đáp án ngay sau khi nộp.',
    cta: 'Vào phòng thi',
    to: '/join',
  },
  {
    icon: Users,
    title: 'Lớp học & Giao bài',
    subtitle: 'Quản lý lớp, soạn bài giảng và theo dõi sổ điểm.',
    cta: 'Khám phá lớp học',
    to: '/classes',
  },
];

export function LandingPage() {
  const { isDark, toggleTheme, settings } = useTheme();
  const { isAuthenticated, user, homePathForRole } = useAuth();
  const navigate = useNavigate();

  const [roomCode, setRoomCode] = useState('');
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

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCode.trim();
    if (!cleaned) {
      navigate('/join');
      return;
    }
    navigate(`/exam/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="app-shell flex min-h-screen flex-col bg-canvas text-ink">
      {settings.theme === 'festive' && <div className="festive-ribbon no-print" aria-hidden="true" />}

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandLogo className="h-8 w-8" />
            <span className="text-base font-semibold tracking-tight text-ink">
              MetaLearn <span className="text-accent-600">AI</span>
            </span>
          </Link>

          <nav aria-label="Điều hướng trang chủ" className="hidden items-center gap-5 text-sm font-medium text-ink-secondary md:flex">
            <Link to="/library" className="hover:text-ink">
              Thư viện 2D/3D
            </Link>
            <Link to="/learn" className="hover:text-ink">
              Học thích ứng
            </Link>
            <Link to="/join" className="hover:text-ink">
              Phòng thi
            </Link>
            <Link to="/guide" className="hover:text-ink">
              Hướng dẫn
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-line bg-surface-muted/60 px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink sm:inline-flex"
              title="Tìm nhanh (Ctrl + K)"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="font-mono text-[10px]">Ctrl K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-muted"
              aria-label="Cài đặt giao diện và cỡ chữ"
              title="6 giao diện & 4 cỡ chữ"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary hover:bg-surface-muted"
              aria-label="Đổi sáng tối nhanh"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated && user ? (
              <Link to={homePathForRole(user.role)} className="btn-accent min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm">
                Bảng điều khiển
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link to="/login" className="btn-primary min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm">
                <LogIn className="h-4 w-4" />
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section (Visual-first, concise) */}
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-12 sm:px-6 sm:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent-200 bg-accent-50 px-3 py-1 text-xs font-medium text-accent-700 dark:border-accent-800 dark:bg-accent-950/60 dark:text-accent-300">
                <GraduationCap className="h-3.5 w-3.5" />
                Nền tảng học tập & khảo thí cho mọi cấp học
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-5xl">
                Học thông minh hơn. Thi tự tin hơn.
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-secondary">
                Chẩn đoán kiến thức trong 5 phút, khám phá mô hình 2D/3D trực quan và làm đề thi chuẩn A50 trên mọi thiết bị.
              </p>

              {/* Audience Pills */}
              <div className="mt-5 flex flex-wrap gap-1.5">
                {AUDIENCE_TAGS.map((tag) => (
                  <span key={tag} className="badge-neutral">
                    {tag}
                  </span>
                ))}
              </div>

              {/* Primary CTAs */}
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/learn" className="btn-accent px-5 py-2.5 text-sm">
                  <Sparkles className="h-4 w-4" />
                  Học ngay miễn phí
                </Link>
                <Link to="/library" className="btn-secondary px-5 py-2.5 text-sm">
                  <BookOpen className="h-4 w-4" />
                  Xem mô hình 2D/3D
                </Link>
                {!isAuthenticated && (
                  <Link to="/register?role=TEACHER" className="btn-ghost px-4 py-2.5 text-sm">
                    Dành cho Giáo viên →
                  </Link>
                )}
              </div>
            </div>

            {/* Quick Exam Room Card */}
            <div className="card p-6 shadow-sm">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-ink">Vào phòng thi nhanh</h2>
                  <p className="text-xs text-ink-muted">Nhập mã đề do giáo viên chia sẻ</p>
                </div>
              </div>

              <form onSubmit={handleQuickJoin} className="mt-4 space-y-3">
                <input
                  className="input font-mono text-sm tracking-wide"
                  placeholder="Nhập mã phòng thi..."
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                  aria-label="Mã phòng thi"
                />
                <button type="submit" className="btn-primary w-full text-sm">
                  Mở phòng thi
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4 text-xs">
                <Link
                  to="/guide"
                  className="flex items-center gap-1.5 rounded-lg bg-surface-muted/60 px-3 py-2 font-medium text-ink-secondary hover:text-ink"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-accent-600" />
                  Xem hướng dẫn
                </Link>
                <Link
                  to="/about"
                  className="flex items-center gap-1.5 rounded-lg bg-surface-muted/60 px-3 py-2 font-medium text-ink-secondary hover:text-ink"
                >
                  <Compass className="h-3.5 w-3.5 text-accent-600" />
                  Về Đội ngũ DNT
                </Link>
              </div>
            </div>
          </div>

          {/* 4 Concise Value Cards (Icon + 2-5w Title + <=10w Subtitle + 1 CTA) */}
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURE_CARDS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.to} className="card flex flex-col justify-between p-5">
                  <div>
                    <div className="mb-3.5 flex h-10 w-10 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-semibold text-ink">{item.title}</h2>
                    <p className="mt-1.5 text-sm text-ink-muted">{item.subtitle}</p>
                  </div>
                  <Link
                    to={item.to}
                    className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-accent-600 hover:underline"
                  >
                    {item.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <BrandFooter />
      <FeedbackWidget />
      <SeasonalEffects />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenSettings={() => setSettingsOpen(true)} />
      <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
