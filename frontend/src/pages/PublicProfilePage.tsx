import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BookOpenCheck,
  Calendar,
  Flame,
  FlaskConical,
  Gift,
  GraduationCap,
  MessageCircle,
  Settings,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Layout } from '@/components/Layout';
import { LoadingSpinner } from '@/components/EmptyState';
import { ChatGiftMlcModal } from '@/components/chat/ChatModals';
import { StudyPetWidget } from '@/components/shop/StudyPetWidget';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { getBannerById } from '@/catalog';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import { getPublicProfile } from '@/lib/api';
import { formatDateShort, roleLabel } from '@/lib/format';
import type { PublicProfileActivityDay, PublicProfileResponse } from '@/types';

function build180DayGrid(raw: PublicProfileActivityDay[]): PublicProfileActivityDay[] {
  const map = new Map<string, PublicProfileActivityDay>();
  for (const d of raw) {
    if (d?.date) map.set(d.date, d);
  }
  const out: PublicProfileActivityDay[] = [];
  const today = new Date();
  for (let i = 179; i >= 0; i--) {
    const dt = new Date(today.getTime() - i * 86_400_000);
    const ymd = dt.toISOString().slice(0, 10);
    const hit = map.get(ymd);
    const count = hit?.count ?? 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      hit?.level !== undefined
        ? hit.level
        : count === 0
        ? 0
        : count <= 1
        ? 1
        : count <= 3
        ? 2
        : count <= 6
        ? 3
        : 4;
    out.push({ date: ymd, count, level });
  }
  return out;
}

const HEATMAP_CELL_CLASS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-surface-muted border border-line/60',
  1: 'bg-emerald-200 dark:bg-emerald-900/70',
  2: 'bg-emerald-400 dark:bg-emerald-700',
  3: 'bg-emerald-500 dark:bg-emerald-500',
  4: 'bg-emerald-700 dark:bg-emerald-300',
};

export function PublicProfilePage() {
  const { userId } = useParams<{ userId?: string }>();
  const { user } = useAuth();
  const { wallet, effectToggles } = useEconomy();
  const navigate = useNavigate();
  const toast = useToast();

  const targetId = userId || user?.id || '';
  const isSelf = Boolean(user?.id && targetId === user.id);

  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [giftOpen, setGiftOpen] = useState(false);

  useEffect(() => {
    if (!targetId) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void getPublicProfile(targetId)
      .then((res) => {
        if (alive) setProfile(res);
      })
      .catch(() => {
        if (!alive) return;
        if (isSelf && user) {
          setProfile({
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            education_level: user.education_level,
            grade_level: user.grade_level,
            school_name: user.school_name,
            online: true,
            level: Math.max(1, Math.floor((wallet.total_earned || 0) / 250) + 1),
            xp: wallet.total_earned || 0,
            daily_streak: wallet.daily_streak || 0,
            total_exams_completed: 0,
            total_labs_completed: 0,
            total_mistakes_mastered: 0,
            equipped: wallet.equipped,
            activity_heatmap: [],
            joined_at: user.created_at,
          });
        } else {
          toast.error('Không tìm thấy hồ sơ người dùng này.');
          setProfile(null);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [targetId, isSelf, user, wallet, toast]);

  const heatmapDays = useMemo(
    () => build180DayGrid(profile?.activity_heatmap || []),
    [profile?.activity_heatmap]
  );

  const totalActiveDays = useMemo(
    () => heatmapDays.filter((d) => d.count > 0).length,
    [heatmapDays]
  );

  if (loading) {
    return (
      <Layout>
        <LoadingSpinner label="Đang tải hồ sơ học tập..." />
      </Layout>
    );
  }

  if (!profile) {
    return (
      <Layout>
        <div className="card mx-auto max-w-lg p-8 text-center">
          <p className="text-base font-bold text-ink">Không tìm thấy hồ sơ</p>
          <p className="mt-1 text-xs text-ink-muted">
            Tài khoản có thể đã bị ẩn hoặc đường dẫn không hợp lệ.
          </p>
          <Link to="/dashboard" className="btn-accent mt-4 inline-flex text-xs">
            Về Tổng quan
          </Link>
        </div>
      </Layout>
    );
  }

  const bannerMeta = profile.equipped?.banner ? getBannerById(profile.equipped.banner) : undefined;
  const bannerStyle: React.CSSProperties = bannerMeta
    ? {
        backgroundImage: `linear-gradient(125deg, ${bannerMeta.config.colors[0]}, ${bannerMeta.config.colors[1]}, ${bannerMeta.config.colors[2]})`,
        color: bannerMeta.config.textColor,
      }
    : {
        backgroundImage: 'linear-gradient(125deg, #1E3A8A, #4F46E5, #0EA5E9)',
        color: '#FFFFFF',
      };

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Hero Banner Card */}
        <section className="card overflow-hidden">
          <div style={bannerStyle} className="relative h-36 px-6 py-4 sm:h-44">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                <span
                  className={`h-2 w-2 rounded-full ${
                    profile.online ? 'bg-emerald-400' : 'bg-zinc-300'
                  }`}
                />
                {profile.online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
              </span>
              {bannerMeta && (
                <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                  {bannerMeta.name}
                </span>
              )}
            </div>
          </div>

          <div className="px-6 pb-6">
            <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-end gap-4">
                <div className="rounded-full bg-surface p-1.5 shadow-lg">
                  <AvatarRenderer
                    size={84}
                    avatarId={profile.equipped?.avatar}
                    frameId={profile.equipped?.avatar_frame}
                    customAvatarUrl={profile.equipped?.custom_avatar_url}
                    showFrame={effectToggles.avatarFrames}
                    alt={profile.full_name || profile.username}
                  />
                </div>
                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold text-ink sm:text-2xl">
                      {profile.full_name || profile.username}
                    </h1>
                    <BadgeRenderer badgeId={profile.equipped?.badge} size={22} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="font-mono">@{profile.username}</span>
                    <span>·</span>
                    <span>{roleLabel(profile.role)}</span>
                    {profile.grade_level && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="h-3.5 w-3.5" />
                          {profile.grade_level}
                        </span>
                      </>
                    )}
                    {profile.school_name && (
                      <>
                        <span>·</span>
                        <span>{profile.school_name}</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1.5">
                    <TitleRenderer titleId={profile.equipped?.title} size="sm" />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {isSelf ? (
                  <>
                    <Link to="/shop" className="btn-accent text-xs">
                      <Sparkles className="h-3.5 w-3.5" /> Tùy biến hồ sơ
                    </Link>
                    <Link to="/settings?tab=profile" className="btn-secondary text-xs">
                      <Settings className="h-3.5 w-3.5" /> Chỉnh sửa thông tin
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate(`/chat?dm=${encodeURIComponent(profile.id)}`)}
                      className="btn-accent text-xs"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Nhắn tin
                    </button>
                    <button
                      type="button"
                      onClick={() => setGiftOpen(true)}
                      className="btn-secondary text-xs"
                    >
                      <Gift className="h-3.5 w-3.5 text-amber-500" /> Gửi lì xì MLC
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Stats + Study Pet */}
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Flame className="h-4 w-4 text-orange-500" /> Chuỗi ngày học
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {profile.daily_streak || 0} ngày
              </p>
            </div>
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Trophy className="h-4 w-4 text-amber-500" /> Cấp độ học tập
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-accent-600">
                Lv.{profile.level ?? 1}
              </p>
              <p className="text-[11px] text-ink-muted">
                {(profile.xp ?? 0).toLocaleString('vi-VN')} EXP
              </p>
            </div>
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Award className="h-4 w-4 text-emerald-500" /> Đề đã hoàn thành
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {profile.total_exams_completed ?? 0}
              </p>
            </div>
            <div className="card p-4">
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <FlaskConical className="h-4 w-4 text-sky-500" /> Mô phỏng & Câu sai
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {profile.total_labs_completed ?? 0}{' '}
                <span className="text-xs font-normal text-ink-muted">
                  / {profile.total_mistakes_mastered ?? 0} câu vững
                </span>
              </p>
            </div>
          </section>

          <StudyPetWidget
            variant="card"
            onOpenPetShop={isSelf ? () => navigate('/shop?tab=pets') : undefined}
          />
        </div>

        {/* 180-Day GitHub-style Study Activity Heatmap */}
        <section className="card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Calendar className="h-4 w-4 text-emerald-600" />
                Nhật ký hoạt động học tập (180 ngày gần nhất)
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {totalActiveDays} ngày có hoạt động luyện đề, học AI hoặc thực hành mô phỏng.
                {profile.joined_at ? ` · Tham gia từ ${formatDateShort(profile.joined_at)}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
              <span>Ít</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  className={`h-3 w-3 rounded-[3px] ${HEATMAP_CELL_CLASS[lvl]}`}
                />
              ))}
              <span>Nhiều</span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="grid min-w-[540px] grid-flow-col grid-rows-7 gap-1">
              {heatmapDays.map((day) => (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.count} hoạt động học tập`}
                  className={`h-3.5 w-3.5 rounded-[3px] transition-transform hover:scale-125 ${
                    HEATMAP_CELL_CLASS[day.level ?? 0]
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <BookOpenCheck className="h-3.5 w-3.5 text-accent-600" />
              Mỗi ngày ôn luyện đều giúp giữ chuỗi và tăng cấp thú cưng đồng hành.
            </span>
          </div>
        </section>
      </div>

      {!isSelf && (
        <ChatGiftMlcModal
          open={giftOpen}
          recipientId={profile.id}
          recipientName={profile.full_name || profile.username}
          onClose={() => setGiftOpen(false)}
        />
      )}
    </Layout>
  );
}
