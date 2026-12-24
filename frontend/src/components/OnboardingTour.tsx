import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { getLocalWalletState } from '@/lib/indexedDb';
import {
  SPOTLIGHT_STEPS_EVENT,
  SpotlightEngine,
  type SpotlightStep,
} from './SpotlightEngine';

export const ONBOARDING_COMPLETED_KEY = 'onboarding_completed_v1';
const LEGACY_TOUR_SEEN_KEY = 'metalearn_tour_seen_v2';
const SESSION_DISMISSED_KEY = 'onboarding_dismissed_session_v1';

export type TourRole = 'STUDENT' | 'TEACHER';

type SpotlightMode = 'onboarding' | 'custom';

function readOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    localStorage.setItem(LEGACY_TOUR_SEEN_KEY, '1');
    sessionStorage.removeItem(SESSION_DISMISSED_KEY);
  } catch {
    // storage quota ignored
  }
}

function isDismissedThisSession(): boolean {
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function markDismissedThisSession(): void {
  try {
    sessionStorage.setItem(SESSION_DISMISSED_KEY, '1');
  } catch {
    // ignore
  }
}

function buildOnboardingSteps(role: TourRole, alreadyCompleted: boolean): SpotlightStep[] {
  const isTeacher = role === 'TEACHER';

  return [
    {
      id: 'onboarding-overview',
      tourId: 'nav-overview',
      badge: isTeacher ? 'Giáo viên' : 'Học sinh',
      title: isTeacher
        ? 'Trung tâm Tổng quan Giáo viên'
        : 'Bảng điều khiển Tổng quan của bạn',
      description: isTeacher
        ? 'Theo dõi nhanh tất cả đề thi đã tạo, số lượt nộp bài mới, phổ điểm lớp học và lối tắt công việc hằng ngày tại đây.'
        : 'Xem nhanh tiến độ học tập, chuỗi điểm danh mỗi ngày, các lộ trình đang học dở và kết quả kiểm tra gần nhất.',
      tip: 'Thanh điều hướng chỉ có đúng 5 mục gọn gàng để bạn tìm mọi tính năng trong 1 chạm.',
    },
    {
      id: 'onboarding-learn',
      tourId: 'nav-learn',
      badge: 'Học tập',
      title: 'Thư viện 2D/3D, Học thích ứng AI & Sổ tay câu sai',
      description: isTeacher
        ? 'Mở 6 Studio mô phỏng 2D/3D trực quan để trình chiếu ngay trên lớp, tra cứu học liệu chuẩn theo khối lớp và bài giảng tương tác.'
        : 'Chẩn đoán năng lực 5 phút, chụp ảnh bài khó để AI giải chi tiết, xoay mô hình 2D/3D trực quan và ôn lại câu sai bằng thẻ Flashcard.',
      tip: 'Bạn có thể lưu ngoại tuyến các mô phỏng 2D/3D để mở mượt mà ngay cả khi không có Wi-Fi.',
    },
    {
      id: 'onboarding-exam',
      tourId: 'nav-exam',
      badge: 'Chuẩn A50',
      title: isTeacher
        ? 'Tạo đề kéo-thả & Ngân hàng câu hỏi'
        : 'Phòng thi chuẩn A50 & Đáp án tức thì',
      description: isTeacher
        ? 'Kéo-thả tệp Word, Excel, PDF hoặc Ảnh để tạo đề trong 1 phút, tự đặt mã phòng thi không giới hạn độ dài và xuất bản in chuẩn A50.'
        : 'Nhập mã phòng thi làm đủ 4 phần (Trắc nghiệm, Đúng/Sai, Trả lời ngắn 4 ô, Tự luận), tự lưu nháp chống mất bài và hỏi AI giải thích riêng từng câu.',
      tip: 'Hệ thống tự động lưu ngoại tuyến từng đáp án — rớt mạng hay tải lại trang vẫn an toàn tuyệt đối.',
    },
    {
      id: 'onboarding-classes',
      tourId: 'nav-classes',
      badge: 'Lớp học 2.0',
      title: isTeacher
        ? 'Quản lý Lớp học & Bài giảng 5 khối'
        : 'Lớp học & Bài tập từ Giáo viên',
      description: isTeacher
        ? 'Mời học sinh bằng mã lớp, QR hoặc tệp Excel/CSV; soạn Bài giảng tương tác 5 khối có sơ đồ tư duy, biểu đồ và mô hình nhúng.'
        : 'Tham gia lớp học bằng mã mời để nhận thông báo, bài giảng trực quan, làm bài tập đúng hạn và xem bảng điểm minh bạch.',
      tip: 'Mọi bài kiểm tra được giao trong lớp đều tự đồng bộ hạn nộp và nhắc nhở kịp thời.',
    },
    {
      id: 'onboarding-search',
      tourId: 'header-search-btn',
      badge: 'Phím tắt',
      title: 'Tìm nhanh mọi thứ với Ctrl + K',
      description:
        'Bấm vào ô Tìm nhanh (hoặc nhấn tổ hợp Ctrl + K) để nhảy tức thì tới bất kỳ đề thi, lớp học, mô hình 2D/3D nào hoặc đổi giao diện trong 1 giây.',
      tip: 'Hỗ trợ gõ tiếng Việt không dấu cực nhanh, dùng mũi tên ↑ ↓ và Enter để mở ngay.',
    },
    {
      id: 'onboarding-coin-wallet',
      tourId: 'header-coin-wallet',
      badge: 'MetaLearn Coin',
      title: 'Ví MetaLearn Coin & Cửa hàng 520+ Hiệu ứng',
      description:
        'Học chăm, điểm danh mỗi ngày (nhân chuỗi tới x2.5) và hoàn thành nhiệm vụ để nhận MetaLearn Coin miễn phí, mở khóa 20 giao diện và 520+ hiệu ứng thật!',
      tip: 'Mỗi danh mục trong Cửa hàng đều có sẵn vật phẩm miễn phí 0 MLC và chế độ Xem trước trực tiếp.',
    },
    {
      id: 'onboarding-handbook-final',
      tourId: 'floating-handbook-btn',
      badge: 'Quan trọng nhất',
      title: 'Cuốn Sổ tay Hướng dẫn luôn ở góc màn hình',
      description:
        'Bất cứ lúc nào cần xem hướng dẫn chi tiết từng tính năng, mẹo nâng cao hoặc chạy lại hướng dẫn tương tác, hãy bấm vào cuốn sổ này!',
      tip: alreadyCompleted
        ? 'Bạn có thể bấm trực tiếp vào Cuốn Sổ ngay bây giờ hoặc nhấn Hoàn thành để bắt đầu học.'
        : 'Nhấn Hoàn thành (hoặc bấm trực tiếp vào Cuốn Sổ) để nhận ngay +100 MetaLearn Coin khởi đầu!',
      interactive: true,
    },
  ];
}

export function launchOnboardingTour(role?: TourRole): void {
  window.dispatchEvent(new CustomEvent('metalearn:start-tour', { detail: { role } }));
}

export function OnboardingTour() {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<SpotlightMode>('onboarding');
  const [role, setRole] = useState<TourRole>('STUDENT');
  const [stepIdx, setStepIdx] = useState(0);
  const [customSteps, setCustomSteps] = useState<SpotlightStep[]>([]);
  const [alreadyCompleted, setAlreadyCompleted] = useState<boolean>(() => readOnboardingCompleted());

  useEffect(() => {
    if (user?.role === 'TEACHER' || user?.role === 'ADMIN') {
      setRole('TEACHER');
    } else {
      setRole('STUDENT');
    }
  }, [user?.role]);

  // Listen for manual tour launch (GuidePage, SettingsPage, CommandPalette, Handbook)
  useEffect(() => {
    const onStartTour = (ev: Event) => {
      const detail = (ev as CustomEvent<{ role?: TourRole }>).detail;
      if (detail?.role === 'STUDENT' || detail?.role === 'TEACHER') {
        setRole(detail.role);
      }
      setAlreadyCompleted(readOnboardingCompleted());
      setMode('onboarding');
      setCustomSteps([]);
      setStepIdx(0);
      setOpen(true);
    };

    const onSpotlightSteps = (ev: Event) => {
      const detail = (ev as CustomEvent<{ steps?: SpotlightStep[] }>).detail;
      if (!detail?.steps || detail.steps.length === 0) return;
      setMode('custom');
      setCustomSteps(detail.steps);
      setStepIdx(0);
      setOpen(true);
    };

    window.addEventListener('metalearn:start-tour', onStartTour);
    window.addEventListener(SPOTLIGHT_STEPS_EVENT, onSpotlightSteps);
    return () => {
      window.removeEventListener('metalearn:start-tour', onStartTour);
      window.removeEventListener(SPOTLIGHT_STEPS_EVENT, onSpotlightSteps);
    };
  }, []);

  // Auto-activate once on first visit for authenticated users who haven't completed onboarding_completed_v1
  useEffect(() => {
    if (!isAuthenticated) return;

    // Never interrupt live exam rooms or auth screens
    const path = location.pathname;
    if (
      path.startsWith('/exam/') ||
      path === '/login' ||
      path === '/register' ||
      path === '/forgot-password'
    ) {
      return;
    }

    if (readOnboardingCompleted() || isDismissedThisSession()) {
      return;
    }

    let cancelled = false;
    let timer: number | null = null;

    getLocalWalletState()
      .then((wallet) => {
        if (cancelled) return;
        if (wallet?.onboarding_completed_v1) {
          writeOnboardingCompleted();
          setAlreadyCompleted(true);
          return;
        }
        timer = window.setTimeout(() => {
          if (cancelled || readOnboardingCompleted() || isDismissedThisSession()) return;
          setMode('onboarding');
          setCustomSteps([]);
          setStepIdx(0);
          setOpen(true);
        }, 850);
      })
      .catch(() => {
        if (cancelled) return;
        timer = window.setTimeout(() => {
          if (cancelled || readOnboardingCompleted() || isDismissedThisSession()) return;
          setMode('onboarding');
          setCustomSteps([]);
          setStepIdx(0);
          setOpen(true);
        }, 850);
      });

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isAuthenticated, location.pathname]);

  const onboardingSteps = useMemo(
    () => buildOnboardingSteps(role, alreadyCompleted),
    [role, alreadyCompleted]
  );

  const activeSteps = mode === 'custom' ? customSteps : onboardingSteps;

  const completeOnboarding = useCallback(() => {
    setOpen(false);
    if (mode !== 'onboarding') return;

    const wasCompleted = readOnboardingCompleted();
    writeOnboardingCompleted();
    setAlreadyCompleted(true);

    window.dispatchEvent(
      new CustomEvent('metalearn:onboarding-completed', {
        detail: { completed: true },
      })
    );

    if (!wasCompleted) {
      window.dispatchEvent(
        new CustomEvent('metalearn:award-coin', {
          detail: {
            reason: 'onboarding_complete',
            idempotencyKey: 'onboarding_complete_v1',
            label: 'Hoàn thành hướng dẫn lần đầu (+100 MLC)',
          },
        })
      );
    }
  }, [mode]);

  const skipTour = useCallback(() => {
    setOpen(false);
    if (mode === 'onboarding') {
      // Never set onboarding_completed_v1 or award coin on skip
      markDismissedThisSession();
    }
  }, [mode]);

  // If the user directly clicks the highlighted floating Handbook button on the final step,
  // complete onboarding cleanly so the spotlight doesn't overlap the opened Handbook!
  useEffect(() => {
    if (!open) return;
    const onHandbookOpened = () => {
      if (mode === 'onboarding' && stepIdx >= onboardingSteps.length - 1) {
        completeOnboarding();
      } else {
        setOpen(false);
      }
    };
    window.addEventListener('metalearn:handbook-opened', onHandbookOpened);
    return () => window.removeEventListener('metalearn:handbook-opened', onHandbookOpened);
  }, [open, mode, stepIdx, onboardingSteps.length, completeOnboarding]);

  const roleSwitcher =
    mode === 'onboarding' ? (
      <div
        className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[11px]"
        role="group"
        aria-label="Chọn vai trò xem hướng dẫn"
      >
        <button
          type="button"
          onClick={() => {
            setRole('STUDENT');
            setStepIdx(0);
          }}
          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
            role === 'STUDENT'
              ? 'bg-accent-600 text-white'
              : 'text-ink-muted hover:text-ink'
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
          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
            role === 'TEACHER'
              ? 'bg-accent-600 text-white'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          Giáo viên
        </button>
      </div>
    ) : undefined;

  return (
    <SpotlightEngine
      open={open}
      steps={activeSteps}
      stepIndex={stepIdx}
      onStepChange={setStepIdx}
      onComplete={completeOnboarding}
      onSkip={skipTour}
      headerExtra={roleSwitcher}
      completeLabel={
        mode === 'onboarding' && !alreadyCompleted
          ? 'Hoàn thành (+100 MLC)'
          : 'Hoàn thành'
      }
    />
  );
}
