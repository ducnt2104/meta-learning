import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BookMarked,
  Check,
  CheckCircle2,
  CloudUpload,
  Cpu,
  Database,
  Download,
  Gift,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Music2,
  Palette,
  PlayCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Type,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { EffectIntensity } from '@/catalog/types';
import { Layout } from '@/components/Layout';
import { openHandbook } from '@/components/HandbookCornerWidget';
import { launchOnboardingTour } from '@/components/OnboardingTour';
import { GiftcodeRedeemModal } from '@/components/GiftcodeRedeemModal';
import { GlobalAudioPlayer } from '@/components/audio/GlobalAudioPlayer';
import { GraphicsTierPanel } from '@/components/GraphicsTierPanel';
import {
  readAudioMixerPrefs,
  writeAudioMixerPrefs,
  type LocalAudioMixerPrefs,
} from '@/components/SettingsDrawer';
import { useAuth } from '@/contexts/AuthContext';
import { useEconomy, type EconomyEffectToggles } from '@/contexts/EconomyContext';
import {
  BORDER_RADIUS_OPTIONS,
  FONT_SCALE_OPTIONS,
  THEME_CATALOG,
  THEME_CATEGORY_LABELS,
  useTheme,
  type FontFamilyOption,
  type ThemeCategory,
} from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AvatarRenderer, BadgeRenderer, TitleRenderer } from '@/effects/AvatarRenderer';
import { pruneExpiredAiCache } from '@/lib/aiLocalCache';
import {
  getLocalAiMode,
  probeDeviceHardware,
  setLocalAiMode,
  type DeviceHardwareProfile,
  type LocalAiMode,
} from '@/lib/localAiEngine';
import {
  clearAllLocalPacks,
  downloadLocalPack,
  formatBytesHuman,
  getLocalStorageSummary,
  LOCAL_PACK_CATALOG,
  type LocalPackId,
  type LocalStorageSummary,
  type PackDownloadProgress,
} from '@/lib/localAssetCache';
import { toFriendlyErrorMessage } from '@/lib/api';
import {
  EDUCATION_LEVEL_LABELS,
  GRADE_OPTIONS_BY_LEVEL,
  type EducationLevel,
} from '@/types';

type SettingsTabId = 'profile' | 'appearance' | 'audio' | 'security' | 'performance';

const SETTINGS_TABS: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'profile', label: 'Hồ sơ & Cá nhân hóa', icon: UserIcon },
  { id: 'appearance', label: 'Giao diện & Kho đồ', icon: Palette },
  { id: 'audio', label: 'Âm thanh & Nhạc nền', icon: Music2 },
  { id: 'security', label: 'Bảo mật & Thông báo', icon: Bell },
  { id: 'performance', label: 'Hiệu năng & Ngoại tuyến', icon: Cpu },
];

const FONT_OPTIONS: Array<{ id: FontFamilyOption; label: string; sample: string }> = [
  { id: 'inter', label: 'Inter', sample: 'Hiện đại, rõ dấu' },
  { id: 'lexend', label: 'Lexend', sample: 'Tối ưu đọc nhanh' },
  { id: 'serif', label: 'Merriweather', sample: 'Sách giáo khoa' },
  { id: 'mono', label: 'JetBrains Mono', sample: 'Công thức & mã' },
];

const EDUCATION_LEVELS: EducationLevel[] = ['TIEU_HOC', 'THCS', 'THPT', 'DAI_HOC', 'TU_HOC'];
const THEME_CATEGORIES: ThemeCategory[] = ['basic', 'modern', 'nature', 'seasonal'];

const INTENSITY_OPTIONS: Array<{ id: EffectIntensity; label: string; desc: string }> = [
  { id: 'off', label: 'Tắt', desc: 'Tối giản' },
  { id: 'low', label: 'Nhẹ', desc: 'Tiết kiệm pin' },
  { id: 'normal', label: 'Chuẩn', desc: 'Cân bằng mượt' },
  { id: 'max', label: 'Tối đa', desc: 'Đầy đủ rực rỡ' },
];

const EFFECT_LAYER_ITEMS: Array<{
  key: keyof EconomyEffectToggles;
  label: string;
  desc: string;
}> = [
  { key: 'backgrounds', label: 'Hình nền động', desc: 'Ánh sáng và không gian nền sống động' },
  { key: 'cursorTrails', label: 'Vệt chuột & vuốt', desc: 'Dải sáng mượt theo con trỏ hoặc thao tác chạm' },
  { key: 'clickEffects', label: 'Hiệu ứng nhấn chọn', desc: 'Sóng lan tỏa và hạt sáng nhẹ khi bấm' },
  { key: 'uiEffects', label: 'Hiệu ứng bề mặt', desc: 'Viền sáng và phản hồi nổi trên thẻ & nút' },
  { key: 'sounds', label: 'Âm thanh tương tác', desc: 'Âm báo khi bấm nút, nhận Coin & hoàn thành' },
  { key: 'taskEffects', label: 'Hiệu ứng chúc mừng', desc: 'Pháo giấy khi nộp bài hoặc hoàn thành mục tiêu' },
  { key: 'avatarFrames', label: 'Khung đại diện', desc: 'Khung viền nghệ thuật quanh ảnh đại diện' },
];

const NOTIF_PREFS_KEY = 'metalearn_notif_prefs_v1';

interface NotificationPrefs {
  examReminders: boolean;
  classAnnouncements: boolean;
  questRewards: boolean;
}

function readNotifPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(NOTIF_PREFS_KEY);
    if (!raw) return { examReminders: true, classAnnouncements: true, questRewards: true };
    const p = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      examReminders: p.examReminders !== false,
      classAnnouncements: p.classAnnouncements !== false,
      questRewards: p.questRewards !== false,
    };
  } catch {
    return { examReminders: true, classAnnouncements: true, questRewards: true };
  }
}

export function SettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, isAuthenticated, updateProfile } = useAuth();
  const { settings, persistedTheme, isSystemTheme, setColorMode, updateSettings, setBorderRadius, resetSettings } = useTheme();
  const {
    wallet,
    syncStatus,
    pendingCount,
    syncNow,
    isThemeOwned,
    equipItem,
    effectToggles,
    updateEffectToggles,
    effectIntensity,
    setEffectIntensity,
    masterVolume,
    setMasterVolume,
    soundMuted,
    setSoundMuted,
  } = useEconomy();
  const toast = useToast();

  const tabFromUrl = searchParams.get('tab') as SettingsTabId | null;
  const validTab = SETTINGS_TABS.some((t) => t.id === tabFromUrl) ? tabFromUrl! : 'appearance';
  const [activeTab, setActiveTab] = useState<SettingsTabId>(validTab);

  useEffect(() => {
    const param = searchParams.get('tab') as SettingsTabId | null;
    if (param && SETTINGS_TABS.some((t) => t.id === param)) {
      setActiveTab(param);
    }
  }, [searchParams]);

  const switchTab = (tab: SettingsTabId) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // Profile form state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    (user?.education_level as EducationLevel) || 'THPT'
  );
  const [gradeLevel, setGradeLevel] = useState(user?.grade_level || 'Lớp 11');
  const [schoolName, setSchoolName] = useState(user?.school_name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Audio mixer & notification prefs
  const [mixer, setMixer] = useState<LocalAudioMixerPrefs>(() => readAudioMixerPrefs());
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => readNotifPrefs());
  const [syncing, setSyncing] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [giftModalOpen, setGiftModalOpen] = useState(false);

  // Transparent Local Processing Mode & Pack Manager (Tab 5)
  const [localAiMode, setLocalAiModeState] = useState<LocalAiMode>(() => getLocalAiMode());
  const [hardwareProfile, setHardwareProfile] = useState<DeviceHardwareProfile | null>(null);
  const [storageSummary, setStorageSummary] = useState<LocalStorageSummary | null>(null);
  const [downloadingPack, setDownloadingPack] = useState<PackDownloadProgress | null>(null);
  const [clearingLocalPacks, setClearingLocalPacks] = useState(false);
  const packAbortRef = useState<{ current: AbortController | null }>(() => ({ current: null }))[0];

  useEffect(() => {
    return () => {
      packAbortRef.current?.abort();
    };
  }, [packAbortRef]);

  useEffect(() => {
    if (activeTab !== 'performance') return;
    let alive = true;
    void probeDeviceHardware().then((hw) => {
      if (alive) setHardwareProfile(hw);
    });
    void getLocalStorageSummary().then((sum) => {
      if (alive) setStorageSummary(sum);
    });
    return () => {
      alive = false;
    };
  }, [activeTab]);

  const handleSelectLocalAiMode = (mode: LocalAiMode) => {
    setLocalAiMode(mode);
    setLocalAiModeState(mode);
    toast.success(
      mode === 'auto'
        ? 'Đã chọn Chế độ Tự động (Khuyên dùng).'
        : mode === 'local'
        ? 'Đã chọn Ưu tiên Xử lý Cục bộ (Nhanh, hỗ trợ ngoại tuyến).'
        : 'Đã chọn AI Đám mây (Suy luận chuyên sâu).'
    );
  };

  const handleDownloadPack = async (packId: LocalPackId) => {
    if (downloadingPack) return;
    const ctrl = new AbortController();
    packAbortRef.current = ctrl;
    setDownloadingPack({
      packId,
      loadedBytes: 0,
      totalBytes: 1,
      percent: 0,
      stage: 'Đang kết nối tải gói dữ liệu...',
    });
    try {
      await downloadLocalPack(packId, (prog) => setDownloadingPack(prog), ctrl.signal);
      const updated = await getLocalStorageSummary();
      setStorageSummary(updated);
      toast.success('Đã lưu gói dữ liệu cục bộ trên thiết bị!');
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        toast.info('Đã hủy tải gói dữ liệu.');
      } else {
        toast.error(toFriendlyErrorMessage(err, 'Không thể tải gói dữ liệu lúc này.'));
      }
    } finally {
      setDownloadingPack(null);
      packAbortRef.current = null;
    }
  };

  const handleClearLocalPacks = async () => {
    setClearingLocalPacks(true);
    try {
      await clearAllLocalPacks();
      const updated = await getLocalStorageSummary();
      setStorageSummary(updated);
      toast.success('Đã xóa toàn bộ bộ nhớ đệm gói dữ liệu cục bộ.');
    } catch {
      toast.error('Không thể xóa bộ nhớ đệm lúc này.');
    } finally {
      setClearingLocalPacks(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    const lvl = EDUCATION_LEVELS.includes(user.education_level as EducationLevel)
      ? (user.education_level as EducationLevel)
      : 'THPT';
    setEducationLevel(lvl);
    setGradeLevel(user.grade_level || GRADE_OPTIONS_BY_LEVEL[lvl][0]);
    setSchoolName(user.school_name || '');
  }, [user]);

  const handleEducationChange = (next: EducationLevel) => {
    setEducationLevel(next);
    const grades = GRADE_OPTIONS_BY_LEVEL[next];
    if (!grades.includes(gradeLevel)) {
      setGradeLevel(grades[0]);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        full_name: fullName.trim(),
        education_level: educationLevel,
        grade_level: gradeLevel,
        school_name: schoolName.trim() || undefined,
      });
      toast.success('Đã cập nhật hồ sơ cá nhân.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa thể cập nhật hồ sơ lúc này.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMixerChange = (partial: Partial<LocalAudioMixerPrefs>) => {
    const next = { ...mixer, ...partial };
    setMixer(next);
    writeAudioMixerPrefs(next);
  };

  const handleNotifPrefChange = (partial: Partial<NotificationPrefs>) => {
    const next = { ...notifPrefs, ...partial };
    setNotifPrefs(next);
    try {
      localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await syncNow();
      toast.success('Đã đồng bộ dữ liệu lên máy chủ.');
    } catch {
      toast.warning('Không thể đồng bộ lúc này — dữ liệu vẫn được lưu an toàn trên thiết bị.');
    } finally {
      setSyncing(false);
    }
  };

  const handleClearAiCache = async () => {
    setClearingCache(true);
    try {
      await pruneExpiredAiCache();
      toast.success('Đã dọn dẹp bộ nhớ đệm AI cũ.');
    } catch {
      toast.info('Bộ nhớ đệm đã gọn gàng.');
    } finally {
      setClearingCache(false);
    }
  };

  const ownedThemesCount = THEME_CATALOG.filter((t) => t.free || isThemeOwned(t.id)).length;

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">Cài đặt</h1>
            <p className="mt-1 text-sm text-ink-muted">
              Quản lý hồ sơ, giao diện đã sở hữu, âm thanh, thông báo và hiệu năng thiết bị.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGiftModalOpen(true)}
              className="btn-secondary text-xs"
            >
              <Gift className="h-3.5 w-3.5 text-amber-500" />
              Nhập Giftcode
            </button>
            <Link to="/shop" className="btn-accent text-xs">
              <ShoppingBag className="h-3.5 w-3.5" />
              Mở Cửa hàng
            </Link>
            <button type="button" onClick={() => openHandbook()} className="btn-secondary text-xs">
              <BookMarked className="h-3.5 w-3.5 text-accent-600" />
              Sổ tay hướng dẫn
            </button>
          </div>
        </header>

        {/* 5 Clean Horizontal Tabs */}
        <nav
          aria-label="Danh mục cài đặt"
          className="flex gap-1.5 overflow-x-auto border-b border-line pb-2"
        >
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-accent-600 text-white shadow-sm'
                    : 'bg-surface-muted/60 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* TAB 1: Hồ sơ & Cá nhân hóa */}
        {activeTab === 'profile' && (
          <div className="space-y-6">
            <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex items-center gap-3.5">
                <AvatarRenderer
                  size={60}
                  avatarId={wallet.equipped.avatar}
                  frameId={wallet.equipped.avatar_frame}
                  customAvatarUrl={wallet.equipped.custom_avatar_url}
                  showFrame={effectToggles.avatarFrames}
                  alt={user?.full_name || 'Hồ sơ của bạn'}
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-base font-bold text-ink">
                      {user?.full_name || 'Chưa đăng nhập'}
                    </p>
                    <BadgeRenderer badgeId={wallet.equipped.badge} size={20} />
                  </div>
                  <TitleRenderer titleId={wallet.equipped.title} size="sm" />
                  <p className="text-xs text-ink-muted">
                    Số dư: <strong className="font-mono text-ink">{wallet.balance.toLocaleString('vi-VN')} MLC</strong>
                  </p>
                </div>
              </div>

              <Link to="/shop" className="btn-secondary text-xs">
                <Sparkles className="h-3.5 w-3.5 text-accent-600" />
                Tùy biến Avatar, Khung & Danh hiệu
              </Link>
            </section>

            {isAuthenticated && user ? (
              <section className="card space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <UserIcon className="h-4 w-4 text-accent-600" /> Thông tin học tập
                  </h2>
                  {user.email_verified && (
                    <span className="badge-success">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Email đã xác thực
                    </span>
                  )}
                </div>

                <form onSubmit={handleSaveProfile} className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="profile-fullname">
                      Họ và tên
                    </label>
                    <input
                      id="profile-fullname"
                      className="input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="label">Email đăng nhập</label>
                    <input className="input" value={user.email} disabled />
                  </div>

                  <div>
                    <label className="label" htmlFor="profile-edu">
                      Cấp học
                    </label>
                    <select
                      id="profile-edu"
                      className="input"
                      value={educationLevel}
                      onChange={(e) => handleEducationChange(e.target.value as EducationLevel)}
                    >
                      {EDUCATION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {EDUCATION_LEVEL_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="label" htmlFor="profile-grade">
                      Khối lớp / Trình độ
                    </label>
                    <select
                      id="profile-grade"
                      className="input"
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                    >
                      {GRADE_OPTIONS_BY_LEVEL[educationLevel].map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="profile-school">
                      Trường học / Đơn vị (tùy chọn)
                    </label>
                    <input
                      id="profile-school"
                      className="input"
                      placeholder="Ví dụ: THPT Nam Cát Tiên"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                    />
                  </div>

                  <div className="flex items-center justify-end sm:col-span-2">
                    <button type="submit" disabled={savingProfile} className="btn-accent text-xs">
                      <Save className="h-3.5 w-3.5" />
                      {savingProfile ? 'Đang lưu...' : 'Lưu hồ sơ'}
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <section className="card space-y-3 p-6 text-center">
                <p className="text-sm font-semibold text-ink">Đăng nhập để cá nhân hóa hồ sơ học tập</p>
                <p className="text-xs text-ink-muted">
                  Lưu trữ hồ sơ, lịch sử thi, kho giao diện và tiến độ học tập đồng bộ trên mọi thiết bị.
                </p>
                <div className="flex justify-center gap-2 pt-1">
                  <Link to="/login" className="btn-accent text-xs">
                    Đăng nhập
                  </Link>
                  <Link to="/register" className="btn-secondary text-xs">
                    Tạo tài khoản
                  </Link>
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: Giao diện & Kho đồ đã sở hữu */}
        {activeTab === 'appearance' && (
          <div className="space-y-6">
            {/* Auto System Light/Dark Mode Selector (Zero-FOUC) */}
            <section className="card space-y-3 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink">Chế độ Sáng / Tối tự động</h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Mặc định đồng bộ tức thì theo hệ điều hành của bạn và chuyển mượt mà khi thiết bị đổi chế độ ngày/đêm.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-line bg-surface-muted/50 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setColorMode('system')}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      isSystemTheme
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Tự động theo hệ thống
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMode('light')}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      !isSystemTheme && persistedTheme === 'light'
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Sáng
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMode('dark')}
                    className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      !isSystemTheme && persistedTheme === 'dark'
                        ? 'bg-accent-600 text-white shadow-sm'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Tối
                  </button>
                </div>
              </div>
            </section>

            {/* 5-Tier Adaptive Graphics & Live FPS Preview */}
            <GraphicsTierPanel />

            <section className="card space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <Palette className="h-4 w-4 text-accent-600" /> Kho giao diện ({ownedThemesCount}/{THEME_CATALOG.length} đã sở hữu)
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Chỉ những chủ đề bạn đã sở hữu mới có thể kích hoạt và lưu. Chủ đề đang khóa cần mở khóa tại Cửa hàng.
                  </p>
                </div>
                <Link to="/shop?tab=themes" className="btn-secondary text-xs">
                  <ShoppingBag className="h-3.5 w-3.5 text-accent-600" />
                  Mở Cửa hàng giao diện
                </Link>
              </div>

              {THEME_CATEGORIES.map((category) => {
                const items = THEME_CATALOG.filter((t) => t.category === category);
                return (
                  <div key={category} className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      {THEME_CATEGORY_LABELS[category]}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((item) => {
                        const owned = item.free || isThemeOwned(item.id);
                        const active = owned && persistedTheme === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (owned) {
                                equipItem('themes', item.id);
                              } else {
                                toast.info('Chủ đề này chưa được mở khóa — chuyển tới Cửa hàng.');
                                navigate('/shop?tab=themes');
                              }
                            }}
                            className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-colors ${
                              active
                                ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                                : owned
                                ? 'border-line bg-surface hover:bg-surface-muted'
                                : 'border-dashed border-line bg-surface-muted/35 opacity-85 hover:border-amber-400/70'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                {item.swatches.map((hex, i) => (
                                  <span
                                    key={i}
                                    className="h-4 w-4 rounded-full border border-black/15"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                              {active ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-600">
                                  <Check className="h-3.5 w-3.5" /> Đang dùng
                                </span>
                              ) : !owned ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                  <Lock className="h-3 w-3" />
                                  {item.coinPrice} MLC
                                </span>
                              ) : item.free ? (
                                <span className="text-[10px] font-medium text-ink-muted">Miễn phí</span>
                              ) : (
                                <span className="text-[10px] font-medium text-status-success">Đã sở hữu</span>
                              )}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-ink">{item.label}</p>
                              <p className="mt-0.5 text-xs text-ink-muted">{item.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {persistedTheme === 'high-contrast' && (
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-line p-3 text-xs">
                  <span>Dùng nền đen chữ trắng cho chế độ Tương phản cao</span>
                  <input
                    type="checkbox"
                    checked={settings.highContrastDark}
                    onChange={(e) => updateSettings({ highContrastDark: e.target.checked })}
                    className="h-4 w-4 accent-accent-600"
                  />
                </label>
              )}
            </section>

            {/* Typography & Border Radius */}
            <section className="card space-y-4 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Type className="h-4 w-4 text-accent-600" /> Cỡ chữ, Kiểu chữ & Độ bo góc
              </h2>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {FONT_SCALE_OPTIONS.map((opt) => {
                  const active = settings.fontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateSettings({ fontScale: opt.id })}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                          : 'border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      <p className="text-sm font-semibold">{opt.label}</p>
                      <p className="mt-0.5 font-mono text-[11px] opacity-80">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {FONT_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateSettings({ fontFamily: f.id })}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      settings.fontFamily === f.id
                        ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                        : 'border-line hover:bg-surface-muted'
                    }`}
                  >
                    <p className="text-xs font-semibold text-ink">{f.label}</p>
                    <p className="text-[11px] text-ink-muted">{f.sample}</p>
                  </button>
                ))}
              </div>

              <div className="space-y-2 border-t border-line pt-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  <Square className="h-3.5 w-3.5" /> Độ bo góc
                </p>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {BORDER_RADIUS_OPTIONS.map((opt) => {
                    const active = settings.borderRadius === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBorderRadius(opt.id)}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? 'border-accent-600 bg-accent-50 text-accent-700 dark:bg-accent-950/50 dark:text-accent-300'
                            : 'border-line text-ink-secondary hover:bg-surface-muted'
                        }`}
                      >
                        <p className="text-sm font-semibold">{opt.label}</p>
                        <p className="mt-0.5 text-[11px] opacity-80">{opt.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Effects Layer Controls */}
            <section className="card space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <Sparkles className="h-4 w-4 text-accent-600" /> Hiệu ứng hiển thị
                </h2>
                <div className="flex gap-1.5">
                  {INTENSITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEffectIntensity(opt.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        effectIntensity === opt.id
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-line text-ink-secondary hover:bg-surface-muted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {EFFECT_LAYER_ITEMS.map((layer) => (
                  <label
                    key={layer.key}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3 hover:bg-surface-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{layer.label}</p>
                      <p className="text-[11px] text-ink-muted">{layer.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(effectToggles[layer.key])}
                      onChange={(e) => updateEffectToggles({ [layer.key]: e.target.checked })}
                      className="h-4 w-4 shrink-0 accent-accent-600"
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: Âm thanh & Nhạc nền */}
        {activeTab === 'audio' && (
          <section className="card space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <Music2 className="h-4 w-4 text-accent-600" /> Bộ trộn âm thanh
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Điều chỉnh độc lập hiệu ứng tương tác, nhạc nền tập trung và âm thanh tùy chỉnh.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSoundMuted(!soundMuted)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  soundMuted
                    ? 'border-status-danger/40 bg-status-danger/10 text-status-danger'
                    : 'border-line bg-surface text-ink hover:bg-surface-muted'
                }`}
              >
                {soundMuted ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4 text-accent-600" />
                )}
                {soundMuted ? 'Đang tắt toàn bộ tiếng' : 'Đang bật âm thanh'}
              </button>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-line bg-surface-muted/35 p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">Hiệu ứng tương tác (SFX)</span>
                  <span className="font-mono font-semibold text-accent-600">
                    {soundMuted ? '0%' : `${Math.round(masterVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : masterVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (soundMuted && v > 0) setSoundMuted(false);
                    setMasterVolume(v);
                  }}
                  aria-label="Âm lượng hiệu ứng SFX"
                  className="w-full accent-accent-600"
                />
              </div>

              <div className="rounded-xl border border-line bg-surface-muted/35 p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">Nhạc nền tập trung (BGM)</span>
                  <span className="font-mono font-semibold text-accent-600">
                    {soundMuted ? '0%' : `${Math.round(mixer.bgmVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : mixer.bgmVolume}
                  onChange={(e) => handleMixerChange({ bgmVolume: Number(e.target.value) })}
                  aria-label="Âm lượng nhạc nền BGM"
                  className="w-full accent-accent-600"
                />
              </div>

              <div className="rounded-xl border border-line bg-surface-muted/35 p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink">Giọng đọc & Trình phát tùy chỉnh</span>
                  <span className="font-mono font-semibold text-accent-600">
                    {soundMuted ? '0%' : `${Math.round(mixer.voiceVolume * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundMuted ? 0 : mixer.voiceVolume}
                  onChange={(e) => handleMixerChange({ voiceVolume: Number(e.target.value) })}
                  aria-label="Âm lượng giọng đọc và nguồn tùy chỉnh"
                  className="w-full accent-accent-600"
                />
              </div>
            </div>

            <div className="border-t border-line pt-4">
              <GlobalAudioPlayer
                compact
                onNavigateToShopBgm={() => navigate('/shop?tab=bgm_packs')}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs">
              <span className="text-ink-muted">
                Muốn đổi gói âm thanh bấm nút hoặc bộ nhạc tập trung mới?
              </span>
              <Link to="/shop?tab=sound_packs" className="btn-secondary text-xs">
                <ShoppingBag className="h-3.5 w-3.5 text-accent-600" />
                Chọn gói âm thanh tại Cửa hàng
              </Link>
            </div>
          </section>
        )}

        {/* TAB 4: Bảo mật & Thông báo */}
        {activeTab === 'security' && (
          <div className="space-y-6">
            <section className="card space-y-4 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <KeyRound className="h-4 w-4 text-accent-600" /> Bảo mật tài khoản
              </h2>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/35 p-4 text-xs">
                <div>
                  <p className="font-semibold text-ink">Mật khẩu & Xác thực Email OTP</p>
                  <p className="mt-0.5 text-ink-muted">
                    {isAuthenticated && user
                      ? `Tài khoản ${user.email} đang được bảo vệ bằng xác thực Email.`
                      : 'Đăng nhập để quản lý bảo mật tài khoản của bạn.'}
                  </p>
                </div>
                <Link to="/forgot-password" className="btn-secondary text-xs">
                  Đổi / Đặt lại mật khẩu
                </Link>
              </div>

              {user?.role === 'ADMIN' && (
                <div className="flex items-center justify-between rounded-xl border border-accent-300/60 bg-accent-50/40 p-4 text-xs dark:border-accent-800/60 dark:bg-accent-950/30">
                  <div>
                    <p className="font-semibold text-ink">Quyền Quản trị viên</p>
                    <p className="text-ink-muted">Truy cập trung tâm điều hành tài khoản, khóa AI và phản hồi.</p>
                  </div>
                  <Link to="/admin" className="btn-accent text-xs">
                    <ShieldCheck className="h-3.5 w-3.5" /> Mở Quản trị
                  </Link>
                </div>
              )}
            </section>

            <section className="card space-y-3 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Bell className="h-4 w-4 text-accent-600" /> Tùy chọn thông báo
              </h2>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3.5">
                <div>
                  <p className="text-sm font-semibold text-ink">Nhắc lịch thi & Hạn bài tập</p>
                  <p className="text-xs text-ink-muted">Nhận thông báo khi giáo viên giao bài hoặc sắp hết hạn nộp.</p>
                </div>
                <input
                  type="checkbox"
                  checked={notifPrefs.examReminders}
                  onChange={(e) => handleNotifPrefChange({ examReminders: e.target.checked })}
                  className="h-4 w-4 accent-accent-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3.5">
                <div>
                  <p className="text-sm font-semibold text-ink">Tin nhắn lớp học & Thảo luận</p>
                  <p className="text-xs text-ink-muted">Cập nhật bài giảng mới và phản hồi trong lớp học của bạn.</p>
                </div>
                <input
                  type="checkbox"
                  checked={notifPrefs.classAnnouncements}
                  onChange={(e) => handleNotifPrefChange({ classAnnouncements: e.target.checked })}
                  className="h-4 w-4 accent-accent-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line p-3.5">
                <div>
                  <p className="text-sm font-semibold text-ink">Thưởng nhiệm vụ & Chuỗi ngày</p>
                  <p className="text-xs text-ink-muted">Nhắc điểm danh giữ chuỗi và nhận thưởng cột mốc.</p>
                </div>
                <input
                  type="checkbox"
                  checked={notifPrefs.questRewards}
                  onChange={(e) => handleNotifPrefChange({ questRewards: e.target.checked })}
                  className="h-4 w-4 accent-accent-600"
                />
              </label>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => launchOnboardingTour()}
                  className="btn-secondary text-xs"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> Chạy lại hướng dẫn tương tác
                </button>
                <Link to="/guide" className="btn-ghost text-xs">
                  Trang hướng dẫn
                </Link>
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: Hiệu năng & Dữ liệu ngoại tuyến */}
        {activeTab === 'performance' && (
          <div className="space-y-6">
            <GraphicsTierPanel />

            <section className="card space-y-3 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Cpu className="h-4 w-4 text-accent-600" /> Hiệu năng & Tập trung
              </h2>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
                <div>
                  <p className="text-sm font-semibold text-ink">Chế độ máy cấu hình thấp</p>
                  <p className="text-xs text-ink-muted">
                    Tắt chuyển động và hiệu ứng nền nặng để tối ưu trên thiết bị đời cũ.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.lowSpecMode}
                  onChange={(e) => updateSettings({ lowSpecMode: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-accent-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
                <div>
                  <p className="text-sm font-semibold text-ink">Giảm chuyển động</p>
                  <p className="text-xs text-ink-muted">Dừng hiệu ứng rơi và hoạt ảnh chuyển màn hình.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.reduceMotion}
                  disabled={settings.lowSpecMode}
                  onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-accent-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line p-3.5">
                <div className="flex items-start gap-2.5">
                  <Timer className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                  <div>
                    <p className="text-sm font-semibold text-ink">Luôn sẵn sàng đồng hồ tập trung</p>
                    <p className="text-xs text-ink-muted">Giữ Pomodoro và nhạc nền dễ truy cập trong thanh tiện ích.</p>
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

            {/* Chế độ Xử lý Cục bộ & Quản lý Gói Dữ liệu */}
            <section className="card space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <HardDrive className="h-4 w-4 text-accent-600" /> Chế độ Xử lý Cục bộ
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Chọn cách xử lý tách đề, nhận diện ảnh đề thi và trợ lý học tập phù hợp với cấu hình thiết bị.
                  </p>
                </div>
                {hardwareProfile && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      hardwareProfile.tier === 'high'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : hardwareProfile.tier === 'standard'
                        ? 'bg-accent-500/15 text-accent-700 dark:text-accent-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {hardwareProfile.tier === 'high'
                      ? 'Thiết bị cấu hình mạnh'
                      : hardwareProfile.tier === 'standard'
                      ? 'Thiết bị phổ thông'
                      : 'Thiết bị cấu hình nhẹ'}
                  </span>
                )}
              </div>

              {hardwareProfile && (
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5 text-xs">
                  <p className="font-medium text-ink">{hardwareProfile.summaryVi}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-ink-muted">
                    <span>CPU: {hardwareProfile.cpuCores} luồng</span>
                    {hardwareProfile.deviceMemoryGb !== null && (
                      <span>· RAM ước tính: {hardwareProfile.deviceMemoryGb} GB</span>
                    )}
                    <span>
                      · Tăng tốc đồ họa: {hardwareProfile.hasWebGpu ? 'Có sẵn' : 'Tiêu chuẩn'}
                    </span>
                    {storageSummary && (
                      <span>
                        · Gói cục bộ đang dùng: {formatBytesHuman(storageSummary.packsBytes)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* 3 Selectable Processing Modes */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'auto' as LocalAiMode,
                      title: 'Tự động (Khuyên dùng)',
                      desc: 'Tách đề tức thì trên máy, tự chuyển AI Đám mây khi cần suy luận sâu hoặc máy yếu.',
                    },
                    {
                      id: 'local' as LocalAiMode,
                      title: 'Ưu tiên Cục bộ (Nhanh, Offline)',
                      desc: 'Ưu tiên xử lý trực tiếp trên trình duyệt, tiết kiệm mạng và làm việc khi mất kết nối.',
                    },
                    {
                      id: 'cloud' as LocalAiMode,
                      title: 'AI Đám mây (Suy luận sâu)',
                      desc: 'Nhẹ máy tuyệt đối, đẩy tác vụ nhận diện phức tạp và giải chi tiết lên máy chủ.',
                    },
                  ] as const
                ).map((opt) => {
                  const active = localAiMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectLocalAiMode(opt.id)}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-accent-600 bg-accent-50/70 dark:bg-accent-950/40'
                          : 'border-line bg-surface hover:bg-surface-muted/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">{opt.title}</p>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-accent-600" />}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Quản lý Gói Dữ liệu Cục bộ */}
              <div className="space-y-2.5 border-t border-line pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Quản lý Gói Dữ liệu Cục bộ
                    </h3>
                    <p className="text-[11px] text-ink-muted">
                      Tải trước 1 lần để dùng lại nhiều lần không cần tải lại từ mạng.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleClearLocalPacks()}
                    disabled={clearingLocalPacks || Boolean(downloadingPack)}
                    className="btn-secondary text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingLocalPacks ? 'Đang xóa...' : 'Xóa bộ nhớ đệm cục bộ'}
                  </button>
                </div>

                <div className="space-y-2">
                  {LOCAL_PACK_CATALOG.map((pack) => {
                    const installed = storageSummary?.installedPacks[pack.id] || null;
                    const isDownloadingThis = downloadingPack?.packId === pack.id;
                    return (
                      <div
                        key={pack.id}
                        className="rounded-xl border border-line bg-surface p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-ink">{pack.title}</p>
                              <span className="badge-neutral font-mono text-[10px]">
                                {installed
                                  ? formatBytesHuman(installed.sizeBytes)
                                  : pack.approxSizeLabel}
                              </span>
                              {installed && (
                                <span className="badge-success text-[10px]">
                                  <CheckCircle2 className="h-3 w-3" /> Đã lưu trên máy
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-ink-muted">{pack.description}</p>
                          </div>

                          {isDownloadingThis ? (
                            <button
                              type="button"
                              onClick={() => packAbortRef.current?.abort()}
                              className="btn-secondary shrink-0 px-2.5 py-1.5 text-xs text-rose-600"
                            >
                              <X className="h-3.5 w-3.5" /> Hủy
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleDownloadPack(pack.id)}
                              disabled={Boolean(downloadingPack)}
                              className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {installed ? 'Cập nhật lại' : 'Tải về máy'}
                            </button>
                          )}
                        </div>

                        {isDownloadingThis && downloadingPack && (
                          <div className="mt-2.5 space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-ink-muted">
                              <span className="inline-flex items-center gap-1.5">
                                <Loader2 className="h-3 w-3 animate-spin text-accent-600" />
                                {downloadingPack.stage}
                              </span>
                              <span className="font-mono font-semibold text-ink">
                                {formatBytesHuman(downloadingPack.loadedBytes)} /{' '}
                                {formatBytesHuman(downloadingPack.totalBytes)} ({downloadingPack.percent}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                              <div
                                className="h-full bg-accent-600 transition-all duration-200"
                                style={{ width: `${Math.max(4, downloadingPack.percent)}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="card space-y-4 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Database className="h-4 w-4 text-accent-600" /> Dữ liệu ngoại tuyến & Đồng bộ
              </h2>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/35 p-4 text-xs">
                <div>
                  <p className="font-semibold text-ink">
                    Trạng thái đồng bộ:{' '}
                    <span className="text-accent-600">
                      {syncStatus === 'synced'
                        ? 'Đã đồng bộ'
                        : syncStatus === 'syncing'
                        ? 'Đang đồng bộ...'
                        : syncStatus === 'pending'
                        ? `Đang chờ (${pendingCount} mục)`
                        : 'Ngoại tuyến'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-ink-muted">
                    Bài làm, ví Coin và tiến độ học được tự động lưu tạm trên thiết bị khi mất mạng.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={syncing}
                  className="btn-accent text-xs"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  {syncing ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClearAiCache}
                  disabled={clearingCache}
                  className="btn-secondary text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {clearingCache ? 'Đang dọn...' : 'Dọn bộ nhớ đệm AI cũ'}
                </button>
                <button type="button" onClick={resetSettings} className="btn-secondary text-xs">
                  <RotateCcw className="h-3.5 w-3.5" /> Khôi phục cài đặt mặc định
                </button>
              </div>
            </section>
          </div>
        )}
      </div>

      <GiftcodeRedeemModal open={giftModalOpen} onClose={() => setGiftModalOpen(false)} />
    </Layout>
  );
}
