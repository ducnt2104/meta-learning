import type {
  GlobalSearchResponse,
} from '@/lib/api';
import type { LabManifestEntry } from '@/labs-catalog/types';
import type { UserRole } from '@/types';

export type PaletteGroupId =
  | 'lessons'
  | 'public_exams'
  | 'my_exams'
  | 'classes'
  | 'shop_items'
  | 'chat_rooms'
  | 'navigation'
  | 'utilities';

export interface PaletteNavDestination {
  id: string;
  label: string;
  to: string;
  keywords: string;
  authOnly?: boolean;
  roles?: UserRole[];
  iconKey:
    | 'dashboard'
    | 'profile'
    | 'community'
    | 'discover'
    | 'requests'
    | 'classes'
    | 'chat'
    | 'inbox'
    | 'library'
    | 'learn'
    | 'studio'
    | 'mistakes'
    | 'quests'
    | 'exams_public'
    | 'exams_mine'
    | 'exams_code'
    | 'exams_history'
    | 'exams_new'
    | 'banks'
    | 'shop'
    | 'settings'
    | 'guide'
    | 'about'
    | 'teacher'
    | 'admin';
}

export interface PaletteGroupItem {
  id: string;
  groupId: PaletteGroupId;
  groupLabel: string;
  label: string;
  meta?: string;
  url: string;
  badge?: string;
}

export const GROUP_LABELS: Record<PaletteGroupId, string> = {
  lessons: 'Bài học & Mô phỏng',
  public_exams: 'Đề thi Công khai & Mã đề',
  my_exams: 'Đề tôi đã tạo',
  classes: 'Lớp học',
  shop_items: 'Vật phẩm Cửa hàng',
  chat_rooms: 'Phòng Chat',
  navigation: 'Điều hướng nhanh',
  utilities: 'Tiện ích nhanh',
};

/**
 * Exhaustive list of user-facing navigation destinations reachable via Ctrl+K (<= 2 clicks).
 */
export const QUICK_NAV_DESTINATIONS: readonly PaletteNavDestination[] = [
  {
    id: 'nav-dashboard',
    label: 'Bảng điều khiển học tập',
    to: '/dashboard',
    keywords: 'tong quan dashboard hoc tap tien do',
    authOnly: true,
    iconKey: 'dashboard',
  },
  {
    id: 'nav-profile',
    label: 'Hồ sơ cá nhân & Thú cưng',
    to: '/profile',
    keywords: 'ho so profile level exp thu cung pet heatmap',
    authOnly: true,
    iconKey: 'profile',
  },
  {
    id: 'nav-library',
    label: 'Thư viện Mô phỏng Tương tác 2D/3D',
    to: '/library',
    keywords: 'thu vien mo phong 2d 3d lab thi nghiem',
    iconKey: 'library',
  },
  {
    id: 'nav-learn',
    label: 'Học thích ứng AI & Lộ trình',
    to: '/learn',
    keywords: 'hoc thich ung ai lo trinh chuan doan',
    iconKey: 'learn',
  },
  {
    id: 'nav-lessons-studio',
    label: 'Studio Bài giảng Tương tác',
    to: '/lessons/studio',
    keywords: 'studio bai giang soan bai giang tuong tac lesson',
    authOnly: true,
    iconKey: 'studio',
  },
  {
    id: 'nav-mistakes',
    label: 'Sổ tay Câu sai & Thẻ ghi nhớ',
    to: '/mistakes',
    keywords: 'so tay cau sai on tap thong minh flashcard',
    authOnly: true,
    iconKey: 'mistakes',
  },
  {
    id: 'nav-mistakes-community',
    label: 'Bộ câu ôn tập Câu sai Cộng đồng',
    to: '/mistakes?tab=community',
    keywords: 'bo cau sai cong dong public mistake decks chia se',
    authOnly: true,
    iconKey: 'mistakes',
  },
  {
    id: 'nav-quests',
    label: 'Nhiệm vụ & Rương Phần thưởng',
    to: '/quests',
    keywords: 'nhiem vu quests ruong thuong mlc exp hang ngay',
    authOnly: true,
    iconKey: 'quests',
  },
  {
    id: 'nav-exams-public',
    label: 'Kho Đề thi Công khai',
    to: '/exams?tab=public',
    keywords: 'phong thi kho de cong khai luyen de',
    iconKey: 'exams_public',
  },
  {
    id: 'nav-exams-mine',
    label: 'Đề thi tôi đã tạo',
    to: '/exams?tab=mine',
    keywords: 'de toi da tao quan ly de thi studio',
    authOnly: true,
    iconKey: 'exams_mine',
  },
  {
    id: 'nav-exams-code',
    label: 'Vào phòng thi bằng mã đề',
    to: '/exams?tab=code',
    keywords: 'vao phong thi bang ma join exam code',
    iconKey: 'exams_code',
  },
  {
    id: 'nav-exams-history',
    label: 'Lịch sử làm bài & Ôn câu sai',
    to: '/exams?tab=history',
    keywords: 'lich su bai thi ket qua on tap ngat quang',
    iconKey: 'exams_history',
  },
  {
    id: 'nav-exams-upload',
    label: 'Tạo đề từ File (Kéo-thả)',
    to: '/exams/new?mode=upload',
    keywords: 'tao de tu file keo tha pdf word docx anh ocr import auto builder',
    authOnly: true,
    iconKey: 'exams_new',
  },
  {
    id: 'nav-exams-new',
    label: 'Tạo đề thi mới',
    to: '/exams/new',
    keywords: 'tao de thi moi exam creator import',
    authOnly: true,
    iconKey: 'exams_new',
  },
  {
    id: 'nav-banks',
    label: 'Ngân hàng Câu hỏi & Ma trận Đề',
    to: '/banks',
    keywords: 'ngan hang cau hoi ma tran de thi question bank',
    authOnly: true,
    iconKey: 'banks',
  },
  {
    id: 'nav-banks-public',
    label: 'Kho Ngân hàng & Ma trận Công khai',
    to: '/banks?tab=community&sub=banks',
    keywords: 'ngan hang cong khai ma tran cong khai public banks matrices',
    authOnly: true,
    iconKey: 'banks',
  },
  {
    id: 'nav-community',
    label: 'Cộng đồng Học tập',
    to: '/community',
    keywords: 'cong dong community hoc tap',
    iconKey: 'community',
  },
  {
    id: 'nav-community-discover',
    label: 'Khám phá Lớp & Phòng học Công khai',
    to: '/community?tab=discover',
    keywords: 'kham pha lop hoc phong hoc cong khai discover',
    iconKey: 'discover',
  },
  {
    id: 'nav-community-requests',
    label: 'Lời mời & Yêu cầu Tham gia',
    to: '/community?tab=requests',
    keywords: 'loi moi yeu cau tham gia duyet invites requests',
    authOnly: true,
    iconKey: 'requests',
  },
  {
    id: 'nav-groups',
    label: 'Nhóm kín (Hội đồng Ra đề & Nhóm Học tập)',
    to: '/groups',
    keywords: 'nhom kin private group to chuyen mon ra de hoc nhom pomodoro',
    authOnly: true,
    iconKey: 'community',
  },
  {
    id: 'nav-classes',
    label: 'Lớp học của tôi',
    to: '/classes',
    keywords: 'lop hoc classroom bai tap diem so',
    authOnly: true,
    iconKey: 'classes',
  },
  {
    id: 'nav-chat',
    label: 'Phòng Chat & Nhắn tin trực tuyến',
    to: '/chat',
    keywords: 'chat nhan tin phong hoc nhom dm sticker',
    authOnly: true,
    iconKey: 'chat',
  },
  {
    id: 'nav-inbox',
    label: 'Hòm thư & Quà tặng hệ thống',
    to: '/inbox',
    keywords: 'hom thu inbox qua tang thong bao mail',
    authOnly: true,
    iconKey: 'inbox',
  },
  {
    id: 'nav-shop',
    label: 'Cửa hàng MetaLearn Coin (1.080+ vật phẩm)',
    to: '/shop',
    keywords: 'cua hang shop mlc avatar khung hieu ung thu cung theme',
    iconKey: 'shop',
  },
  {
    id: 'nav-settings',
    label: 'Cài đặt Giao diện, Âm thanh & Tài khoản',
    to: '/settings',
    keywords: 'cai dat settings giao dien theme co chu mat khau',
    iconKey: 'settings',
  },
  {
    id: 'nav-guide',
    label: 'Hướng dẫn sử dụng MetaLearn AI',
    to: '/guide',
    keywords: 'huong dan su dung guide tro giup',
    iconKey: 'guide',
  },
  {
    id: 'nav-about',
    label: 'Giới thiệu MetaLearn AI',
    to: '/about',
    keywords: 'gioi thieu about thong tin',
    iconKey: 'about',
  },
  {
    id: 'nav-terms',
    label: 'Điều khoản sử dụng',
    to: '/terms',
    keywords: 'dieu khoan su dung terms',
    iconKey: 'about',
  },
  {
    id: 'nav-privacy',
    label: 'Chính sách bảo mật',
    to: '/privacy',
    keywords: 'chinh sach bao mat privacy',
    iconKey: 'about',
  },
  {
    id: 'nav-teacher',
    label: 'Góc Giảng dạy & Quản lý lớp',
    to: '/teacher',
    keywords: 'giao vien teacher giang day quan ly lop de thi',
    authOnly: true,
    roles: ['TEACHER', 'ADMIN'],
    iconKey: 'teacher',
  },
  {
    id: 'nav-admin',
    label: 'Quản trị hệ thống (Admin)',
    to: '/admin',
    keywords: 'quan tri he thong admin feedback giftcode',
    authOnly: true,
    roles: ['ADMIN'],
    iconKey: 'admin',
  },
];

export function stripVnDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/**
 * Normalizes any legacy `/library?open=<id>` link to canonical `/library?lab=<id>`.
 */
export function normalizeLabUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/library';
  if (trimmed.startsWith('/library?') && trimmed.includes('open=')) {
    const [path, qs] = trimmed.split('?');
    const params = new URLSearchParams(qs || '');
    const openVal = params.get('open');
    if (openVal && !params.get('lab')) {
      params.delete('open');
      params.set('lab', openVal);
      return `${path}?${params.toString()}`;
    }
  }
  return trimmed;
}

/**
 * Detects if a user query looks like an exam room code (e.g. `TOAN12`, `EXAM-2026`, `ABC123`).
 */
export function detectExamCodeShortcut(
  rawQuery: string
): { code: string; url: string } | null {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 3 || trimmed.length > 24) return null;
  if (trimmed.includes(' ')) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  const normalized = trimmed.replace(/\s+/g, '-');
  return {
    code: normalized.toUpperCase(),
    url: `/exam/${encodeURIComponent(normalized)}`,
  };
}

export function filterQuickNavItems(
  query: string,
  isAuthenticated: boolean,
  role?: UserRole | null
): PaletteNavDestination[] {
  const normQ = stripVnDiacritics(query.trim());
  return QUICK_NAV_DESTINATIONS.filter((dest) => {
    if (dest.authOnly && !isAuthenticated) return false;
    if (dest.roles && (!role || !dest.roles.includes(role))) return false;
    if (!normQ) return true;
    const hay = stripVnDiacritics(`${dest.label} ${dest.keywords} ${dest.to}`);
    return hay.includes(normQ);
  });
}

/**
 * Maps backend `GlobalSearchResponse` + locally loaded interactive labs into the 6 icon-tagged groups.
 */
export function buildGlobalSearchGroups(
  response: GlobalSearchResponse | null,
  localLabs: readonly LabManifestEntry[],
  query: string
): PaletteGroupItem[] {
  const out: PaletteGroupItem[] = [];
  const normQ = stripVnDiacritics(query.trim());

  // 1. Bài học & Mô phỏng (server lessons + locally loaded labs, deduplicated)
  const seenLessonUrls = new Set<string>();
  const seenLessonIds = new Set<string>();
  if (response?.lessons) {
    for (const item of response.lessons) {
      const url = normalizeLabUrl(
        item.url ||
          (item.kind === 'lesson'
            ? `/lessons/studio?id=${encodeURIComponent(item.id)}`
            : `/library?lab=${encodeURIComponent(item.slug || item.id)}`)
      );
      if (seenLessonUrls.has(url)) continue;
      seenLessonUrls.add(url);
      seenLessonIds.add(item.id);
      if (item.slug) seenLessonIds.add(item.slug);
      out.push({
        id: `gs-lesson-${item.id}`,
        groupId: 'lessons',
        groupLabel: GROUP_LABELS.lessons,
        label: item.title,
        meta: [item.kind === 'lesson' ? 'Bài giảng' : 'Mô phỏng', item.subject]
          .filter(Boolean)
          .join(' · '),
        url,
      });
    }
  }
  if (normQ && localLabs.length > 0) {
    let addedLocal = 0;
    for (const lab of localLabs) {
      if (addedLocal >= 4) break;
      if (seenLessonIds.has(lab.id)) continue;
      const hay = stripVnDiacritics(
        `${lab.title} ${lab.subject} ${lab.chapter || ''} ${lab.tags.join(' ')}`
      );
      if (!hay.includes(normQ)) continue;
      const url = `/library?lab=${encodeURIComponent(lab.id)}&subject=${encodeURIComponent(lab.subject)}`;
      if (seenLessonUrls.has(url)) continue;
      seenLessonUrls.add(url);
      seenLessonIds.add(lab.id);
      addedLocal += 1;
      out.push({
        id: `local-lab-${lab.id}`,
        groupId: 'lessons',
        groupLabel: GROUP_LABELS.lessons,
        label: lab.title,
        meta: `Mô phỏng 2D/3D · Lớp ${lab.grade}${lab.chapter ? ` · ${lab.chapter}` : ''}`,
        url,
      });
    }
  }

  // 2. Đề thi Công khai & Mã đề (instant room jump + server public_exams)
  const codeShortcut = detectExamCodeShortcut(query);
  if (codeShortcut) {
    out.push({
      id: `shortcut-exam-${codeShortcut.code}`,
      groupId: 'public_exams',
      groupLabel: GROUP_LABELS.public_exams,
      label: `Vào thi bằng mã ${codeShortcut.code}`,
      meta: 'Nhấn Enter để mở phòng thi ngay',
      url: codeShortcut.url,
      badge: 'Vào nhanh',
    });
  }
  if (response?.public_exams) {
    for (const ex of response.public_exams) {
      const url = ex.url || `/exam/${encodeURIComponent(ex.code)}`;
      out.push({
        id: `gs-pub-exam-${ex.id}`,
        groupId: 'public_exams',
        groupLabel: GROUP_LABELS.public_exams,
        label: ex.title,
        meta: [
          `Mã: ${ex.code}`,
          ex.subject,
          ex.grade,
          ex.duration_minutes ? `${ex.duration_minutes} phút` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        url,
      });
    }
  }

  // 3. Đề tôi đã tạo
  if (response?.my_exams) {
    for (const ex of response.my_exams) {
      const url =
        ex.url || `/exams?tab=mine&q=${encodeURIComponent(ex.code || ex.title)}`;
      out.push({
        id: `gs-my-exam-${ex.id}`,
        groupId: 'my_exams',
        groupLabel: GROUP_LABELS.my_exams,
        label: ex.title,
        meta: [`Mã: ${ex.code}`, ex.subject].filter(Boolean).join(' · '),
        url,
        badge: ex.visibility === 'PUBLIC_COMMUNITY' ? 'Công khai' : undefined,
      });
    }
  }

  // 4. Lớp học
  if (response?.classes) {
    for (const cls of response.classes) {
      const url = cls.url || `/classes/${encodeURIComponent(cls.id)}`;
      out.push({
        id: `gs-class-${cls.id}`,
        groupId: 'classes',
        groupLabel: GROUP_LABELS.classes,
        label: cls.name,
        meta: [
          cls.subject,
          cls.grade,
          typeof cls.member_count === 'number'
            ? `${cls.member_count} thành viên`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        url,
        badge: cls.is_member ? 'Đã tham gia' : undefined,
      });
    }
  }

  // 5. Vật phẩm Cửa hàng
  if (response?.shop_items) {
    for (const item of response.shop_items) {
      const fallbackParams = new URLSearchParams();
      if (item.mega_group) fallbackParams.set('mega', item.mega_group);
      fallbackParams.set('q', item.name || item.id);
      const url = item.url || `/shop?${fallbackParams.toString()}`;
      out.push({
        id: `gs-shop-${item.id}`,
        groupId: 'shop_items',
        groupLabel: GROUP_LABELS.shop_items,
        label: item.name,
        meta: [
          item.category,
          typeof item.price === 'number'
            ? `${item.price.toLocaleString('vi-VN')} MLC`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        url,
        badge: item.rarity,
      });
    }
  }

  // 6. Phòng Chat
  if (response?.chat_rooms) {
    for (const room of response.chat_rooms) {
      const url = room.url || `/chat?channel=${encodeURIComponent(room.id)}`;
      out.push({
        id: `gs-chat-${room.id}`,
        groupId: 'chat_rooms',
        groupLabel: GROUP_LABELS.chat_rooms,
        label: room.name,
        meta: [
          room.subject,
          typeof room.member_count === 'number'
            ? `${room.member_count} thành viên`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        url,
      });
    }
  }

  return out;
}
