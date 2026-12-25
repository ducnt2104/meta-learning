import { Link } from 'react-router-dom';
import { BellDot, Compass, GraduationCap, Lock, MessageCircle } from 'lucide-react';
import { useNotifications } from '@/contexts/NotificationContext';

export type CommunityTabId = 'discover' | 'groups' | 'classes' | 'chat' | 'requests';

export function CommunityNavTabs({
  activeTab,
  onSelectTab,
}: {
  activeTab: CommunityTabId;
  onSelectTab?: (tab: CommunityTabId) => void;
}) {
  const { pendingCommunityRequestCount } = useNotifications();

  const tabs: Array<{
    id: CommunityTabId;
    label: string;
    to: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'discover', label: 'Khám phá công khai', to: '/community?tab=discover', icon: Compass },
    { id: 'groups', label: 'Nhóm kín', to: '/community?tab=groups', icon: Lock },
    { id: 'classes', label: 'Lớp học của tôi', to: '/community?tab=classes', icon: GraduationCap },
    { id: 'chat', label: 'Nhắn tin', to: '/community?tab=chat', icon: MessageCircle },
    {
      id: 'requests',
      label: 'Lời mời & Yêu cầu',
      to: '/community?tab=requests',
      icon: BellDot,
      badge: pendingCommunityRequestCount,
    },
  ];

  return (
    <nav
      aria-label="Điều hướng Cộng đồng"
      className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-line bg-surface-muted/60 p-1.5 text-xs font-semibold scrollbar-none sm:flex-wrap"
    >
      {tabs.map((t) => {
        const Icon = t.icon;
        const active = activeTab === t.id;
        const cls = `inline-flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 transition-colors ${
          active
            ? 'bg-accent-600 text-white shadow-sm'
            : 'text-ink-secondary hover:bg-surface hover:text-ink'
        }`;

        const inner = (
          <>
            <Icon className="h-4 w-4 shrink-0" />
            <span>{t.label}</span>
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span
                className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  active ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                }`}
              >
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            )}
          </>
        );

        if (onSelectTab) {
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={cls}
            >
              {inner}
            </button>
          );
        }

        return (
          <Link key={t.id} to={t.to} className={cls}>
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}
