import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

const TOUR_STORAGE_KEY = 'metalearn_tour_seen_v2';

type TourRole = 'STUDENT' | 'TEACHER';

interface TourStep {
  title: string;
  subtitle: string;
  bullets: string[];
  route: string;
  cta: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STUDENT_STEPS: TourStep[] = [
  {
    title: 'Học tập thích ứng & Mô hình 2D/3D',
    subtitle: 'Chẩn đoán năng lực 5 phút và học trực quan theo từng chủ đề.',
    bullets: [
      'Tạo lộ trình học cá nhân hóa theo cấp học từ Tiểu học đến Đại học.',
      'Mở mô hình tương tác 2D/3D Toán, Lý, Hóa, Tin học ngay trên trình duyệt.',
    ],
    route: '/library',
    cta: 'Khám phá Học tập',
    icon: BookOpen,
  },
  {
    title: 'Phòng thi thông minh chuẩn A50',
    subtitle: 'Nhập mã phòng thi, làm bài mượt và xem bảng so khớp đáp án tức thì.',
    bullets: [
      'Hỗ trợ đủ 4 phần thi: Trắc nghiệm, Đúng/Sai, Trả lời ngắn 4 ô và Tự luận.',
      'Tự lưu bài làm chống mất dữ liệu; bấm hỏi AI giải thích riêng từng câu bạn cần.',
    ],
    route: '/join',
    cta: 'Thử vào phòng thi',
    icon: ClipboardCheck,
  },
  {
    title: 'Lớp học & Sổ tay ôn lỗi sai',
    subtitle: 'Nhận bài tập từ giáo viên và ôn lại đúng những câu từng làm sai.',
    bullets: [
      'Tham gia lớp học bằng mã mời để nhận thông báo bài tập và bảng điểm.',
      'Sổ tay câu sai tự động gom câu chưa đúng để nhắc ôn tập đúng lúc.',
    ],
    route: '/classes',
    cta: 'Mở Lớp học',
    icon: Users,
  },
  {
    title: '6 Giao diện, 4 Cỡ chữ & Chế độ tập trung',
    subtitle: 'Tùy biến trải nghiệm đọc thoải mái nhất cho mắt và thiết bị của bạn.',
    bullets: [
      'Chọn 6 chủ đề gồm Sáng, Tối, Đại ngàn Cát Tiên, Xanh học thuật, Lễ hội, Tương phản cao.',
      'Chỉnh cỡ chữ 4 mức, bật Chế độ máy yếu hoặc nhấn Ctrl + K để tìm nhanh mọi thứ.',
    ],
    route: '/settings',
    cta: 'Mở Cài đặt',
    icon: SlidersHorizontal,
  },
];

const TEACHER_STEPS: TourStep[] = [
  {
    title: 'Tạo đề thi nhanh & Chuẩn phiếu A50',
    subtitle: 'Nhập đề từ Word, Excel, PDF, Ảnh hoặc sinh câu hỏi hỗ trợ AI.',
    bullets: [
      'Tùy chọn mã phòng thi dễ nhớ không giới hạn độ dài, thời gian linh hoạt.',
      'Xuất đề thi và đáp án sẵn sàng in ấn theo chuẩn phiếu A50.',
    ],
    route: '/exams/new',
    cta: 'Mở trình tạo đề',
    icon: ClipboardCheck,
  },
  {
    title: 'Ngân hàng câu hỏi & Ma trận đề công khai',
    subtitle: 'Quản lý kho đề cá nhân, chia sẻ cho lớp hoặc cộng đồng giáo viên.',
    bullets: [
      'Tạo ma trận câu hỏi theo chương, mức độ nhận thức và sinh đề con nhanh.',
      'Sao chép và tùy chỉnh ngân hàng câu hỏi cộng đồng chỉ với 1 lần nhấn.',
    ],
    route: '/banks',
    cta: 'Mở Ngân hàng đề',
    icon: BookOpen,
  },
  {
    title: 'Quản lý Lớp học & Bài giảng tương tác',
    subtitle: 'Thêm học sinh linh hoạt, giao bài giảng và theo dõi sổ điểm lớp.',
    bullets: [
      'Thêm học sinh bằng mã lớp, tìm tài khoản hoặc nhập danh sách Excel/CSV.',
      'Soạn bài giảng tương tác gắn sơ đồ tư duy và giao trực tiếp cho nhiều lớp.',
    ],
    route: '/classes',
    cta: 'Mở Lớp học',
    icon: GraduationCap,
  },
  {
    title: 'Tùy biến hiển thị & Tìm nhanh Ctrl + K',
    subtitle: 'Dễ dàng trình chiếu trên lớp với cỡ chữ lớn và giao diện tương phản cao.',
    bullets: [
      'Phóng to cỡ chữ toàn hệ thống lên 18px–20px khi chiếu máy chiếu.',
      'Nhấn Ctrl + K bất kỳ lúc nào để chuyển nhanh tới lớp học, đề thi hoặc cài đặt.',
    ],
    route: '/settings',
    cta: 'Mở Cài đặt',
    icon: SlidersHorizontal,
  },
];

export function launchOnboardingTour(role?: TourRole) {
  window.dispatchEvent(new CustomEvent('metalearn:start-tour', { detail: { role } }));
}

export function OnboardingTour() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<TourRole>('STUDENT');
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (user?.role === 'TEACHER' || user?.role === 'ADMIN') {
      setRole('TEACHER');
    } else {
      setRole('STUDENT');
    }
  }, [user?.role]);

  useEffect(() => {
    const onLaunch = (ev: Event) => {
      const detail = (ev as CustomEvent<{ role?: TourRole }>).detail;
      if (detail?.role) setRole(detail.role);
      setStepIdx(0);
      setOpen(true);
    };
    window.addEventListener('metalearn:start-tour', onLaunch);
    return () => window.removeEventListener('metalearn:start-tour', onLaunch);
  }, []);

  // Auto-offer once for newly authenticated users who haven't seen v2 tour
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      const seen = localStorage.getItem(TOUR_STORAGE_KEY);
      if (!seen) {
        const timer = window.setTimeout(() => setOpen(true), 700);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }, [isAuthenticated]);

  const dismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  if (!open) return null;

  const steps = role === 'TEACHER' ? TEACHER_STEPS : STUDENT_STEPS;
  const current = steps[stepIdx] || steps[0];
  const Icon = current.icon;
  const isLast = stepIdx === steps.length - 1;

  return (
    <div
      className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-zinc-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn nhanh MetaLearn AI"
      onClick={dismiss}
    >
      <div
        className="card w-full max-w-lg overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line bg-surface-muted/60 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-600" />
            <span className="text-xs font-semibold text-ink">
              Hướng dẫn nhanh ({stepIdx + 1}/{steps.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-line bg-surface p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setRole('STUDENT');
                  setStepIdx(0);
                }}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  role === 'STUDENT' ? 'bg-accent-600 text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Học sinh
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('TEACHER');
                  setStepIdx(0);
                }}
                className={`rounded-md px-2 py-0.5 font-medium ${
                  role === 'TEACHER' ? 'bg-accent-600 text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Giáo viên
              </button>
            </div>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
              aria-label="Đóng hướng dẫn"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-400">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">{current.title}</h2>
              <p className="text-xs text-ink-muted">{current.subtitle}</p>
            </div>
          </div>

          <ul className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-4 text-sm text-ink-secondary">
            {current.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-status-success" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          {/* Step indicators */}
          <div className="mt-5 flex items-center justify-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIdx ? 'w-6 bg-accent-600' : 'w-2 bg-line-strong hover:bg-ink-muted'
                }`}
                aria-label={`Chuyển đến bước ${idx + 1}`}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/40 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              dismiss();
              navigate(current.route);
            }}
            className="text-xs font-semibold text-accent-600 hover:underline"
          >
            {current.cta} →
          </button>

          <div className="flex items-center gap-2">
            {stepIdx > 0 ? (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                className="btn-secondary min-h-[36px] px-3 py-1.5 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Trước
              </button>
            ) : (
              <button
                type="button"
                onClick={dismiss}
                className="btn-ghost px-3 py-1.5 text-xs"
              >
                Bỏ qua
              </button>
            )}

            {isLast ? (
              <button type="button" onClick={dismiss} className="btn-accent min-h-[36px] px-4 py-1.5 text-xs">
                Bắt đầu ngay
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIdx((s) => Math.min(steps.length - 1, s + 1))}
                className="btn-accent min-h-[36px] px-4 py-1.5 text-xs"
              >
                Tiếp theo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
