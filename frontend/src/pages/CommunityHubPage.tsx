import { Suspense, lazy } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LogIn, Users } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { LoadingSpinner } from '@/components/EmptyState';
import {
  CommunityNavTabs,
  type CommunityTabId,
} from '@/components/community/CommunityNavTabs';
import { CommunityDiscoverPanel } from '@/components/community/CommunityDiscoverPanel';
import { CommunityRequestsPanel } from '@/components/community/CommunityRequestsPanel';
import { useAuth } from '@/contexts/AuthContext';

const LazyClassroomPage = lazy(() =>
  import('@/pages/ClassroomPage').then((m) => ({ default: m.ClassroomPage }))
);
const LazyChatPage = lazy(() =>
  import('@/pages/ChatPage').then((m) => ({ default: m.ChatPage }))
);
const LazyPrivateGroupsPage = lazy(() =>
  import('@/pages/PrivateGroupsPage').then((m) => ({ default: m.PrivateGroupsPage }))
);

function parseCommunityTab(raw: string | null): CommunityTabId {
  if (raw === 'groups' || raw === 'classes' || raw === 'chat' || raw === 'requests' || raw === 'discover') {
    return raw;
  }
  return 'discover';
}

export function CommunityHubPage() {
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseCommunityTab(searchParams.get('tab'));

  const handleSelectTab = (next: CommunityTabId) => {
    const nextParams = new URLSearchParams();
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: false });
  };

  const renderAuthGate = (title: string, description: string) => (
    <div className="card flex flex-col items-center justify-center gap-3 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-600/15 text-accent-600">
        <LogIn className="h-6 w-6" />
      </div>
      <h2 className="text-base font-bold text-ink">{title}</h2>
      <p className="max-w-md text-xs text-ink-muted">{description}</p>
      <div className="flex gap-2 pt-1">
        <Link to="/login" className="btn-accent text-xs">
          Đăng nhập
        </Link>
        <Link to="/register" className="btn-secondary text-xs">
          Đăng ký tài khoản
        </Link>
      </div>
    </div>
  );

  return (
    <Layout>
      <div className="space-y-5">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
                <Users className="h-6 w-6 text-accent-600" />
                Cộng đồng học tập
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                Khám phá lớp học & phòng học công khai, quản lý lớp của bạn, trò chuyện trực tiếp và xác nhận lời mời 2 chiều.
              </p>
            </div>
          </div>

          <CommunityNavTabs activeTab={activeTab} onSelectTab={handleSelectTab} />
        </header>

        {activeTab === 'discover' && (
          <CommunityDiscoverPanel onJumpToRequests={() => handleSelectTab('requests')} />
        )}

        {activeTab === 'groups' &&
          (isAuthenticated ? (
            <Suspense fallback={<LoadingSpinner label="Đang mở không gian Nhóm kín..." />}>
              <LazyPrivateGroupsPage embedded />
            </Suspense>
          ) : (
            renderAuthGate(
              'Đăng nhập để tham gia Nhóm kín',
              'Tạo tổ chuyên môn ra đề bí mật cho Giáo viên hoặc nhóm học tập Pomodoro cùng bạn bè.'
            )
          ))}

        {activeTab === 'classes' &&
          (isAuthenticated ? (
            <Suspense fallback={<LoadingSpinner label="Đang mở không gian lớp học..." />}>
              <LazyClassroomPage embedded />
            </Suspense>
          ) : (
            renderAuthGate(
              'Đăng nhập để xem Lớp học của bạn',
              'Tham gia lớp học, làm bài tập được giao và theo dõi bảng điểm sau khi đăng nhập.'
            )
          ))}

        {activeTab === 'chat' &&
          (isAuthenticated ? (
            <Suspense fallback={<LoadingSpinner label="Đang mở phòng trò chuyện..." />}>
              <LazyChatPage embedded />
            </Suspense>
          ) : (
            renderAuthGate(
              'Đăng nhập để tham gia Trò chuyện trực tuyến',
              'Trao đổi công thức Toán–Lý–Hóa, tạo phòng học nhóm và gửi nhãn dán khi đã đăng nhập.'
            )
          ))}

        {activeTab === 'requests' &&
          (isAuthenticated ? (
            <CommunityRequestsPanel />
          ) : (
            renderAuthGate(
              'Đăng nhập để xem Lời mời & Yêu cầu',
              'Quản lý lời mời vào lớp, phòng học và yêu cầu chờ duyệt theo cơ chế xác nhận 2 chiều.'
            )
          ))}
      </div>
    </Layout>
  );
}
