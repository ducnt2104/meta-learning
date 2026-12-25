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
import {
  isPhase2ItemId,
  resolvePhase2VisualMeta,
  subscribePhase2Expansion,
} from '@/catalog/phase2ExpansionLoader';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy } from '@/contexts/EconomyContext';
import { useToast } from '@/contexts/ToastContext';
import { getPublicProfile } from '@/lib/api';
import {
  computeRpgLevel,
  formatCompactNumber,
  formatDateShort,
  formatExactNumber,
  roleLabel,
} from '@/lib/format';
import type { PublicProfileActivityDay, PublicProfileResponse } from '@/types';

type ProfileWithBuffs = PublicProfileResponse & {
  pet?: string | null;
  level_exp_start?: number;
  next_level_exp?: number;
  exp_in_level?: number;
  exp_needed_in_level?: number;
  progress_pct?: number;
};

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

  const [profile, setProfile] = useState<ProfileWithBuffs | null>(null);
  const [loading, setLoading] = useState(true);
  const [giftOpen, setGiftOpen] = useState(false);
  const [, setExpansionRev] = useState(0);

  useEffect(() => subscribePhase2Expansion(() => setExpansionRev((r) => r + 1)), []);

  useEffect(() => {
    if (!targetId) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void getPublicProfile(targetId)
      .then((res) => {
        if (alive) setProfile(res as ProfileWithBuffs);
      })
      .catch(() => {
        if (!alive) return;
        if (isSelf && user) {
          // Strictly decoupled from MLC wallet.total_earned — uses wallet.exp
          const selfExp = Math.max(0, Number(wallet.exp ?? 0));
          const lvl = computeRpgLevel(selfExp);
          setProfile({
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            education_level: user.education_level,
            grade_level: user.grade_level,
            school_name: user.school_name,
            online: true,
            level: lvl.level,
            xp: lvl.exp,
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

  // Always compute nonlinear RPG level cleanly so even legacy linear server values render accurately
  const levelInfo = useMemo(() => computeRpgLevel(profile?.xp ?? 0), [profile?.xp]);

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

  const equippedBannerId = profile.equipped?.banner;
  const legacyBanner = equippedBannerId ? getBannerById(equippedBannerId) : undefined;
  const p2Banner =
    !legacyBanner && equippedBannerId && isPhase2ItemId(equippedBannerId)
      ? resolvePhase2VisualMeta(equippedBannerId)
      : undefined;
  const bannerName = legacyBanner?.name ?? p2Banner?.name;
  const bannerStyle: React.CSSProperties = legacyBanner
    ? {
        backgroundImage: `linear-gradient(125deg, ${legacyBanner.config.colors[0]}, ${legacyBanner.config.colors[1]}, ${legacyBanner.config.colors[2]})`,
        color: legacyBanner.config.textColor,
      }
    : p2Banner
    ? {
        backgroundImage: `linear-gradient(125deg, ${p2Banner.colors[0]}, ${p2Banner.colors[1]}, ${p2Banner.colors[2]})`,
        color: '#FFFFFF',
      }
    : {
        backgroundImage: 'linear-gradient(125deg, #1E3A8A, #4F46E5, #0EA5E9)',
        color: '#FFFFFF',
      };

  const resolvedPetId =
    profile.pet_id ?? profile.pet ?? profile.pet_state?.pet_id ?? profile.equipped?.pet_id;
  const resolvedPetBuffs = profile.petBuffs ?? profile.pet_buffs ?? null;

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Hero Banner Card — Cleanly separated cover zone & high-contrast identity zone */}
        <section className="card overflow-hidden">
          {/* Top Cover Zone (pure artwork + subtle status pill) */}
          <div style={bannerStyle} className="relative h-32 px-5 py-4 sm:h-40 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                <span
                  className={`h-2 w-2 rounded-full ${
                    profile.online ? 'bg-emerald-400' : 'bg-zinc-300'
                  }`}
                />
                {profile.online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
              </span>
              {bannerName && (
                <span className="rounded-full bg-black/35 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                  {bannerName}
                </span>
              )}
            </div>
          </div>

          {/* Identity Zone — strictly on solid `bg-surface`; ONLY circular avatar bridges the seam */}
          <div className="relative bg-surface px-5 pb-6 pt-3 sm:px-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:gap-5">
                <div className="-mt-14 shrink-0 self-start rounded-full border-4 border-surface bg-surface p-0.5 shadow-lg sm:-mt-16">
                  <AvatarRenderer
                    size={88}
                    avatarId={profile.equipped?.avatar}
                    frameId={profile.equipped?.avatar_frame}
                    customAvatarUrl={profile.equipped?.custom_avatar_url}
                    showFrame={effectToggles.avatarFrames}
                    alt={profile.full_name || profile.username}
                  />
                </div>

                <div className="min-w-0 space-y-1.5 pt-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="break-words text-xl font-bold leading-tight text-ink sm:text-2xl">
                      {profile.full_name || profile.username}
                    </h1>
                    {profile.equipped?.badge && (
                      <span
                        className="inline-flex shrink-0 items-center"
                        title="Huy hiệu cá nhân — sưu tầm và trang bị tại Cửa hàng MetaLearn (/shop)"
                      >
                        <BadgeRenderer badgeId={profile.equipped.badge} size={22} />
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    <span className="font-mono font-medium text-ink-secondary">
                      @{profile.username}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{roleLabel(profile.role)}</span>
                    {profile.grade_level && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="h-3.5 w-3.5" />
                          {profile.grade_level}
                        </span>
                      </>
                    )}
                    {profile.school_name && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{profile.school_name}</span>
                      </>
                    )}
                  </div>

                  {profile.equipped?.title && (
                    <div
                      className="pt-0.5"
                      title="Danh hiệu hiển thị trên Hồ sơ, Lớp học và Phòng Chat — mở khóa tại Cửa hàng MLC"
                    >
                      <TitleRenderer titleId={profile.equipped.title} size="sm" />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2 sm:pt-1">
                {isSelf ? (
                  <>
                    <Link to="/shop" className="btn-accent min-h-[38px] text-xs">
                      <Sparkles className="h-3.5 w-3.5" /> Tùy biến hồ sơ
                    </Link>
                    <Link to="/settings?tab=profile" className="btn-secondary min-h-[38px] text-xs">
                      <Settings className="h-3.5 w-3.5" /> Chỉnh sửa thông tin
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate(`/chat?dm=${encodeURIComponent(profile.id)}`)}
                      className="btn-accent min-h-[38px] text-xs"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Nhắn tin
                    </button>
                    <button
                      type="button"
                      onClick={() => setGiftOpen(true)}
                      className="btn-secondary min-h-[38px] text-xs"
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
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
            <div
              className="card p-4"
              title="Chuỗi ngày học liên tiếp. Điểm danh, làm đề hoặc hoàn thành mô phỏng mỗi ngày để duy trì chuỗi và tăng thưởng."
            >
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Flame className="h-4 w-4 text-orange-500" /> Chuỗi ngày học
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {profile.daily_streak || 0} ngày
              </p>
            </div>

            <div
              className="card space-y-1.5 p-4"
              title={`Cấp độ học tập tính theo đường cong EXP phi tuyến: ${formatExactNumber(levelInfo.exp)} EXP (${formatExactNumber(levelInfo.expInLevel)} / ${formatExactNumber(levelInfo.expNeededInLevel)} EXP lên Lv.${levelInfo.level + 1}). Kiếm EXP từ đề thi, mô phỏng 2D/3D và nhiệm vụ.`}
            >
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Trophy className="h-4 w-4 text-amber-500" /> Cấp độ học tập
              </p>
              <p className="font-mono text-2xl font-bold tabular-nums text-accent-600">
                Lv.{levelInfo.level}
              </p>
              <p
                className="text-[11px] font-medium tabular-nums text-ink-muted"
                title={`${formatExactNumber(levelInfo.exp)} EXP`}
              >
                {formatCompactNumber(levelInfo.exp)} EXP · {levelInfo.progressPct.toFixed(0)}% lên Lv.{levelInfo.level + 1}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent-600 transition-all duration-300"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </div>

            <div
              className="card p-4"
              title={`Tổng số đề thi đã hoàn thành và nộp bài: ${formatExactNumber(profile.total_exams_completed ?? 0)}`}
            >
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Award className="h-4 w-4 text-emerald-500" /> Đề đã hoàn thành
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {formatCompactNumber(profile.total_exams_completed ?? 0)}
              </p>
            </div>

            <div
              className="card p-4"
              title={`Đã vượt qua ${formatExactNumber(profile.total_labs_completed ?? 0)} mô phỏng 2D/3D và ôn vững ${formatExactNumber(profile.total_mistakes_mastered ?? 0)} câu sai`}
            >
              <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                <FlaskConical className="h-4 w-4 text-sky-500" /> Mô phỏng & Câu sai
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
                {formatCompactNumber(profile.total_labs_completed ?? 0)}{' '}
                <span className="text-xs font-normal text-ink-muted">
                  / {formatCompactNumber(profile.total_mistakes_mastered ?? 0)} câu vững
                </span>
              </p>
            </div>
          </section>

          <StudyPetWidget
            variant="card"
            readOnly={!isSelf}
            externalPetId={resolvedPetId}
            externalPetState={profile.pet_state}
            externalBuffs={resolvedPetBuffs}
            externalStreak={profile.daily_streak || 0}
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
