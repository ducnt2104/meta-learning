# MetaLearn AI v2.0 Production Ultra — Design System Rules

> **Chuẩn đặc tả Design System cho Figma MCP & Frontend Engineering (`frontend/`, React 18 + TypeScript + Tailwind CSS v3.4 + Vite 6).**
> Phiên bản: **2.0 Production Ultra** · Đơn vị phát triển: **Đội ngũ DNT** · Ngôn ngữ giao diện chuẩn: **Tiếng Việt**.

---

## 0. Nhận diện Thương hiệu & Bản quyền Chính thức (100% Verbatim)

Mọi Footer, trang giới thiệu (`/about`), điều khoản (`/terms`), bảo mật (`/privacy`), hướng dẫn (`/guide`), biểu mẫu in ấn và thẻ `<meta>` **bắt buộc sử dụng nguyên văn** các chuỗi nhận diện dưới đây:

| Trường thông tin | Nội dung chuẩn (Verbatim — không tự ý biến đổi) |
| :--- | :--- |
| **Tên nền tảng** | **MetaLearn AI** |
| **Đơn vị phát triển** | **Đội ngũ DNT** |
| **Bản quyền (Footer & Print)** | `© 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.` |
| **Địa chỉ** | `Xã Nam Cát Tiên, Thành phố Đồng Nai` |
| **Email hỗ trợ** | `dongnaitechnology.vn@gmail.com` |
| **Đường dây nóng (Hotline)** | `0332484932` |

### Quy tắc hiển thị Thương hiệu
- **Logo Lockup**: `<BrandLogo />` (`28×28px` desktop, `24×24px` mobile) + chữ **MetaLearn** (`text-ink font-semibold tracking-tight`) + **AI** (`text-accent-600`).
- **Tiêu đề trang (`<title>`)**: `MetaLearn AI — Học tập Thích ứng & Khảo thí Thông minh`.
- **Footer chuẩn**: Hiển thị 1 khối gọn gàng gồm bản quyền nguyên văn, 4 liên kết pháp lý/hướng dẫn (`/about`, `/guide`, `/terms`, `/privacy`), địa chỉ, email (`mailto:dongnaitechnology.vn@gmail.com`) và hotline (`tel:0332484932`).

---

## 1. Token Definitions (Hệ thống Token 3 Tầng)

Toàn bộ Design Tokens được tổ chức theo kiến trúc **3 tầng (`Primitive → Semantic → Component`)** và khai báo dưới dạng **CSS Custom Properties RGB tách khoảng trắng** trong [`frontend/src/index.css`](../frontend/src/index.css), ánh xạ 1-1 vào [`frontend/tailwind.config.js`](../frontend/tailwind.config.js) với cú pháp `rgb(var(--token) / <alpha-value>)` để mọi modifier độ mờ của Tailwind (`bg-accent-600/15`, `border-token/80`, `text-ink/90`) hoạt động mượt mà trên **cả 6 giao diện**.

### 1.1. Thang Spacing, Radius & Elevation (Lưới bội số 4px)

| Token | Giá trị | Ngữ cảnh sử dụng |
| :--- | :--- | :--- |
| `space-1` | `4px` | Khoảng cách icon–chữ trong badge, gap siêu nhỏ |
| `space-2` | `8px` | Gap giữa label và input, gap giữa các nút cùng nhóm |
| `space-3` | `12px` | Padding nội bộ button/input chuẩn, gap metadata |
| `space-4` | `16px` | Padding card nhỏ/mobile, gap cột mobile |
| `space-5` | `20px` | Padding card dashboard, nội dung modal gọn |
| `space-6` | `24px` | Padding container/modal chính, gap lưới card desktop |
| `space-8` | `32px` | Khoảng cách giữa các khu vực nội dung trong trang |
| `space-12` / `space-16` | `48px` / `64px` | Khoảng cách section trên trang Landing / Giới thiệu |
| `radius-md` | `8px` (`rounded-lg`) | Button, Input, Nav item, Ô đáp án A50 |
| `radius-lg` | `12px` (`rounded-xl`) | Card chuẩn, Bảng, Hộp thông báo |
| `radius-xl` | `16px` (`rounded-2xl`) | Modal, Drawer nổi, Popover Pomodoro |
| `radius-full` | `9999px` | Badge trạng thái, Filter pill, Avatar tròn |

---

### 1.2. Hệ Typography & Bộ máy Cỡ chữ Toàn hệ thống 4 Cấp

#### Phông chữ hỗ trợ đầy đủ dấu Tiếng Việt
- **Mặc định (`inter`)**: `'Inter', 'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif`
- **Đọc nhanh (`lexend`)**: `'Lexend', 'Be Vietnam Pro', 'Inter', system-ui, sans-serif`
- **Sách giáo khoa (`serif`)**: `'Merriweather', 'Noto Serif', Georgia, serif`
- **Số liệu / Công thức / Mã đề (`mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` + bắt buộc lớp `.tabular-nums` (`font-variant-numeric: tabular-nums`) cho **điểm số, thứ hạng, đồng hồ đếm ngược, mã phòng thi, ô A50**.

#### Quy tắc chống cắt dấu Tiếng Việt
- **Body mặc định** luôn `>= 16px` (`--font-size-body: 16px`).
- **Nội dung đề thi & bài học** mặc định `17px–18px` (`--font-size-reading: 17.5px`) với `line-height: 1.65` (`--line-height-reading: 1.65`) giúp học sinh đọc lâu không mỏi mắt và không bị chạm đỉnh dấu kép (*Ậ, Ổ, Ự, Ễ*).
- **Tiêu đề (`h1–h4`)**: `line-height: 1.35`, `letter-spacing: -0.015em` (không thu hẹp quá mức).
- **Chống tràn chữ**: Mọi nhãn nút, tab, tiêu đề card và ô bảng chứa tiếng Việt dài phải đặt `min-w-0` kèm `break-words` hoặc `truncate` (có `title` tooltip). **Cấm đặt `height` cứng** cho khối text nhiều dòng.

#### Ma trận 4 Cấp Cỡ chữ Toàn hệ thống (`data-font-scale` trên `<html>`)

Người dùng chọn trực tiếp trong `SettingsDrawer` hoặc `CommandPalette` (lưu bền vững trong `localStorage['metalearn_settings']`, nạp sớm bằng inline script trong `frontend/index.html` để tránh nháy giao diện FOUC):

| Mã cấp (`FontScaleLevel`) | Nhãn hiển thị UI | `--font-size-body` | `--font-size-reading` (Đề thi / Bài học) | `--font-size-caption` | `--line-height-body` | `--line-height-reading` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `sm` | **Nhỏ (15px)** | `15px` | `16px` | `13px` | `1.55` | `1.6` |
| `md` *(Mặc định)* | **Chuẩn (16px)** | `16px` | `17.5px` | `13.5px` | `1.6` | `1.65` |
| `lg` | **Lớn (18px)** | `18px` | `19.5px` | `15px` | `1.65` | `1.7` |
| `xl` | **Rất lớn (20px)** | `20px` | `22px` | `16.5px` | `1.7` | `1.75` |

```css
/* frontend/src/index.css — 4-Level Global Font Size Engine */
:root,
html[data-font-scale='md'] {
  --font-size-body: 16px;
  --font-size-reading: 17.5px;
  --font-size-caption: 13.5px;
  --line-height-body: 1.6;
  --line-height-reading: 1.65;
}

html[data-font-scale='sm'] {
  --font-size-body: 15px;
  --font-size-reading: 16px;
  --font-size-caption: 13px;
  --line-height-body: 1.55;
  --line-height-reading: 1.6;
}

html[data-font-scale='lg'] {
  --font-size-body: 18px;
  --font-size-reading: 19.5px;
  --font-size-caption: 15px;
  --line-height-body: 1.65;
  --line-height-reading: 1.7;
}

html[data-font-scale='xl'] {
  --font-size-body: 20px;
  --font-size-reading: 22px;
  --font-size-caption: 16.5px;
  --line-height-body: 1.7;
  --line-height-reading: 1.75;
}

/* Áp dụng cho gốc và vùng đọc đề thi / bài học */
html {
  font-size: var(--font-size-body);
}

.reading-prose,
.exam-question-stem,
.lesson-content {
  font-size: var(--font-size-reading);
  line-height: var(--line-height-reading);
}
```

---

### 1.3. Đặc tả 6 Giao diện Đa Chủ đề (RGB CSS Variables — Chuẩn Tailwind `<alpha-value>`)

Tất cả 6 giao diện điều khiển qua thuộc tính `data-theme` trên `<html>` (kèm `data-festive-variant="tet" | "xmas"` khi `data-theme="festive"` và class `.dark` khi ở chế độ nền tối để tương thích các utility `dark:*` hiện hữu).

#### Hợp đồng TypeScript cho `ThemeContext.tsx`

```ts
export type ThemeId = 'light' | 'dark' | 'cattien' | 'ocean' | 'festive' | 'high-contrast';
export type FestiveVariant = 'tet' | 'xmas';
export type FontScaleLevel = 'sm' | 'md' | 'lg' | 'xl';
export type FontFamilyOption = 'inter' | 'lexend' | 'serif' | 'mono';

export interface AppearanceSettings {
  theme: ThemeId;
  festiveVariant: FestiveVariant; // mặc định 'tet'
  highContrastDark?: boolean;     // tùy chọn nền đen AAA cho high-contrast (mặc định false)
  fontScale: FontScaleLevel;      // mặc định 'md' (Chuẩn 16px)
  fontFamily: FontFamilyOption;   // mặc định 'inter'
  reduceMotion: boolean;          // tự nhận prefers-reduced-motion
  lowSpecMode: boolean;           // chế độ máy cấu hình yếu (tắt motion/blur/canvas)
  showFocusBar: boolean;
}
```

> **Quy tắc Tương thích Ngược (`localStorage`)**: Đọc từ `metalearn_settings`; nếu người dùng cũ chỉ có `colorMode`/`themePack`/`fontSize` hoặc `metalearn_theme`, tự động ánh xạ sang `ThemeId` và `FontScaleLevel` gần nhất (`<=15 -> 'sm'`, `16..17 -> 'md'`, `18..19 -> 'lg'`, `>=20 -> 'xl'`). Giữ class `html.dark` bật khi `theme === 'dark'` (hoặc `highContrastDark === true`).

#### Bảng Tổng quan 6 Giao diện

| # | `data-theme` | Tên hiển thị tiếng Việt | Tính cách thị giác | Chuẩn tương phản |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `light` | **Sáng Tối giản** | Slate sáng sạch, nhấn Indigo học thuật, tối ưu ban ngày | WCAG AA (>= 4.7:1) |
| 2 | `dark` | **Tối Dịu mắt** | Obsidian/Slate mềm (không dùng `#000` gây chói), dịu mắt học đêm | WCAG AA (>= 6.5:1) |
| 3 | `cattien` | **Đại ngàn Cát Tiên** | Xanh ngọc rừng già (Deep Forest Emerald) + Hổ phách ấm (Warm Amber) — bản sắc thiên nhiên Đồng Nai | WCAG AA (>= 5.2:1) |
| 4 | `ocean` | **Học thuật Xanh (Ocean)** | Xanh lam học thuật sâu (Academic Deep Blue) + Ngọc lam (Teal) tập trung | WCAG AA (>= 5.1:1) |
| 5 | `festive` | **Lễ hội (Tết / Giáng sinh)** | Biến thể `tet`: Đỏ son + Vàng mai trên nền kem ấm · Biến thể `xmas`: Xanh thông + Đỏ rượu trên nền tuyết sạch | WCAG AA (>= 5.0:1) |
| 6 | `high-contrast` | **Tương phản cao** | Tương phản thuần WCAG AAA, viền sắc nét `2px`, không đổ bóng mờ/alpha blur | **WCAG AAA (>= 7:1, chính >= 14:1)** |

#### Ma trận Token RGB Đầy đủ (`frontend/src/index.css`)

```css
/* =====================================================================
   1. LIGHT — Sáng Tối giản (Mặc định: Clean Slate / Indigo)
   ===================================================================== */
:root,
html[data-theme='light'] {
  --color-canvas: 248 250 252;           /* #F8FAFC */
  --color-surface: 255 255 255;          /* #FFFFFF */
  --color-surface-muted: 241 245 249;    /* #F1F5F9 */
  --color-surface-elevated: 255 255 255; /* #FFFFFF */
  --color-border: 226 232 240;           /* #E2E8F0 */
  --color-border-strong: 203 213 225;    /* #CBD5E1 */
  --color-text: 15 23 42;                /* #0F172A (17.4:1 on #FFF) */
  --color-text-secondary: 51 65 85;      /* #334155 (10.3:1 on #FFF) */
  --color-text-muted: 100 116 139;       /* #64748B (4.76:1 on #FFF) */
  --color-text-inverse: 255 255 255;

  --accent-50: 238 242 255;
  --accent-100: 224 231 255;
  --accent-200: 199 210 254;
  --accent-300: 165 180 252;
  --accent-400: 129 140 248;
  --accent-500: 99 102 241;
  --accent-600: 79 70 229;               /* #4F46E5 (6.29:1 with #FFF) */
  --accent-700: 67 56 202;
  --accent-800: 55 48 163;
  --accent-900: 49 46 129;
  --accent-950: 30 27 75;

  --secondary-500: 14 165 233;           /* Sky 500 */
  --secondary-600: 2 132 199;            /* Sky 600 */

  --status-success: 5 150 105;           /* Emerald 600 */
  --status-warning: 217 119 6;           /* Amber 600 */
  --status-danger: 225 29 72;            /* Rose 600 */
  --status-info: 37 99 235;              /* Blue 600 */
  --border-width-card: 1px;
}

/* =====================================================================
   2. DARK — Tối Dịu mắt (Soft Obsidian / Slate, Low-Glare Eye-Care)
   ===================================================================== */
html[data-theme='dark'],
html.dark {
  --color-canvas: 11 15 25;              /* #0B0F19 */
  --color-surface: 18 24 38;             /* #121826 */
  --color-surface-muted: 26 34 52;       /* #1A2234 */
  --color-surface-elevated: 30 41 59;    /* #1E293B */
  --color-border: 38 49 71;              /* #263147 */
  --color-border-strong: 56 71 102;      /* #384766 */
  --color-text: 241 245 249;             /* #F1F5F9 (15.6:1 on surface) */
  --color-text-secondary: 203 213 225;   /* #CBD5E1 (11.4:1 on surface) */
  --color-text-muted: 148 163 184;       /* #94A3B8 (6.5:1 on surface) */
  --color-text-inverse: 15 23 42;

  --accent-50: 30 27 75;
  --accent-100: 49 46 129;
  --accent-200: 55 48 163;
  --accent-300: 99 102 241;
  --accent-400: 165 180 252;             /* Soft readable link/icon on dark */
  --accent-500: 129 140 248;
  --accent-600: 99 102 241;              /* Primary CTA fill */
  --accent-700: 79 70 229;
  --accent-800: 67 56 202;
  --accent-900: 49 46 129;
  --accent-950: 23 21 56;

  --secondary-500: 56 189 248;
  --secondary-600: 14 165 233;

  --status-success: 52 211 153;
  --status-warning: 251 191 36;
  --status-danger: 251 113 133;
  --status-info: 96 165 250;
  --border-width-card: 1px;
}

/* =====================================================================
   3. CATTIEN — Đại ngàn Cát Tiên (Deep Forest Emerald + Warm Amber)
      Bản sắc thiên nhiên Đồng Nai — tối ưu đọc lâu dịu mắt
   ===================================================================== */
html[data-theme='cattien'] {
  --color-canvas: 242 247 244;           /* #F2F7F4 Forest Mist */
  --color-surface: 255 255 255;          /* #FFFFFF */
  --color-surface-muted: 231 241 235;    /* #E7F1EB Soft Canopy Tint */
  --color-surface-elevated: 252 253 250; /* #FCFDF9 Warm Leaf Paper */
  --color-border: 198 220 207;           /* #C6DCCF */
  --color-border-strong: 148 186 164;    /* #94BAA4 */
  --color-text: 12 36 27;                /* #0C241B Deep Forest Ink (14.8:1) */
  --color-text-secondary: 36 74 58;      /* #244A3A (9.2:1) */
  --color-text-muted: 71 108 91;         /* #476C5B (5.4:1) */
  --color-text-inverse: 255 251 235;

  /* Deep Forest Emerald Scale */
  --accent-50: 236 253 245;
  --accent-100: 209 250 229;
  --accent-200: 167 243 208;
  --accent-300: 110 231 183;
  --accent-400: 52 211 153;
  --accent-500: 16 185 129;
  --accent-600: 6 95 70;                 /* #065F46 Deep Forest Emerald (7.7:1 w/ #FFF) */
  --accent-700: 4 78 58;                 /* #044E3A */
  --accent-800: 6 62 47;
  --accent-900: 6 48 37;
  --accent-950: 2 34 26;

  /* Warm Amber Accents (ánh nắng xuyên tán rừng Cát Tiên) */
  --secondary-500: 217 119 6;            /* #D97706 Warm Amber */
  --secondary-600: 180 83 9;             /* #B45309 Deep Amber (5.0:1 w/ #FFF) */

  --status-success: 4 120 87;
  --status-warning: 180 83 9;
  --status-danger: 190 18 60;
  --status-info: 15 118 110;
  --border-width-card: 1px;
}

/* Tùy chọn tối cho Đại ngàn Cát Tiên nếu bật cùng .dark */
html[data-theme='cattien'].dark {
  --color-canvas: 7 23 18;               /* #071712 Đêm rừng Cát Tiên */
  --color-surface: 13 36 28;             /* #0D241C */
  --color-surface-muted: 19 49 38;       /* #133126 */
  --color-surface-elevated: 23 58 45;
  --color-border: 34 82 64;
  --color-border-strong: 52 115 91;
  --color-text: 236 253 245;
  --color-text-secondary: 189 230 212;
  --color-text-muted: 132 184 162;
  --color-text-inverse: 7 23 18;
  --accent-400: 52 211 153;
  --accent-500: 16 185 129;
  --accent-600: 5 150 105;
  --secondary-500: 245 158 11;
  --secondary-600: 217 119 6;
}

/* =====================================================================
   4. OCEAN — Học thuật Xanh (Academic Deep Blue + Teal)
   ===================================================================== */
html[data-theme='ocean'] {
  --color-canvas: 241 247 252;           /* #F1F7FC */
  --color-surface: 255 255 255;          /* #FFFFFF */
  --color-surface-muted: 229 240 249;    /* #E5F0F9 */
  --color-surface-elevated: 255 255 255;
  --color-border: 196 219 237;           /* #C4DBED */
  --color-border-strong: 147 188 220;    /* #93BCDC */
  --color-text: 12 31 54;                /* #0C1F36 Academic Navy (15.5:1) */
  --color-text-secondary: 35 67 101;     /* #234365 (9.5:1) */
  --color-text-muted: 73 106 138;        /* #496A8A (5.4:1) */
  --color-text-inverse: 255 255 255;

  /* Academic Deep Blue Scale */
  --accent-50: 240 249 255;
  --accent-100: 224 242 254;
  --accent-200: 186 230 253;
  --accent-300: 125 211 252;
  --accent-400: 56 189 248;
  --accent-500: 14 165 233;
  --accent-600: 3 105 161;               /* #0369A1 Academic Deep Blue (6.1:1 w/ #FFF) */
  --accent-700: 7 89 133;                /* #075985 */
  --accent-800: 12 74 110;
  --accent-900: 12 58 89;
  --accent-950: 8 47 73;

  /* Teal Secondary */
  --secondary-500: 13 148 136;           /* #0D9488 Teal 600 */
  --secondary-600: 15 118 110;           /* #0F766E Teal 700 */

  --status-success: 13 148 136;
  --status-warning: 217 119 6;
  --status-danger: 225 29 72;
  --status-info: 3 105 161;
  --border-width-card: 1px;
}

/* =====================================================================
   5A. FESTIVE (TET) — Lễ hội Tết Nguyên Đán (Warm Vermilion / Apricot Gold)
   ===================================================================== */
html[data-theme='festive'][data-festive-variant='tet'],
html.theme-tet {
  --color-canvas: 255 250 243;           /* #FFFAF3 Kem ấm */
  --color-surface: 255 253 249;          /* #FFFDF9 */
  --color-surface-muted: 254 243 229;    /* #FEF3E5 */
  --color-surface-elevated: 255 255 255;
  --color-border: 240 208 184;           /* #F0D0B8 */
  --color-border-strong: 222 170 138;
  --color-text: 43 21 16;                /* #2B1510 (15.2:1) */
  --color-text-secondary: 92 48 36;      /* #5C3024 (8.9:1) */
  --color-text-muted: 130 78 60;         /* #824E3C (5.3:1) */
  --color-text-inverse: 255 251 235;

  /* Warm Vermilion Scale */
  --accent-50: 254 242 242;
  --accent-100: 254 226 226;
  --accent-200: 254 202 202;
  --accent-300: 252 165 165;
  --accent-400: 248 113 113;
  --accent-500: 220 38 38;
  --accent-600: 185 28 28;               /* #B91C1C Đỏ son (6.47:1 w/ #FFFBEB) */
  --accent-700: 153 27 27;
  --accent-800: 127 29 29;
  --accent-900: 112 26 26;
  --accent-950: 69 10 10;

  /* Apricot Gold Secondary */
  --secondary-500: 245 158 11;           /* #F59E0B Vàng hoa mai */
  --secondary-600: 180 83 9;

  --status-success: 21 128 61;
  --status-warning: 180 83 9;
  --status-danger: 185 28 28;
  --status-info: 194 65 12;
  --border-width-card: 1px;
}

/* =====================================================================
   5B. FESTIVE (XMAS) — Lễ hội Giáng sinh (Pine Green / Deep Cranberry)
   ===================================================================== */
html[data-theme='festive'][data-festive-variant='xmas'],
html.theme-xmas {
  --color-canvas: 243 250 246;           /* #F3FAF6 Tuyết sạch */
  --color-surface: 255 255 255;          /* #FFFFFF */
  --color-surface-muted: 231 245 237;    /* #E7F5ED */
  --color-surface-elevated: 255 255 255;
  --color-border: 194 223 208;           /* #C2DFD0 */
  --color-border-strong: 147 196 171;
  --color-text: 14 36 27;                /* #0E241B (14.8:1) */
  --color-text-secondary: 38 77 59;      /* #264D3B (8.9:1) */
  --color-text-muted: 72 112 93;         /* #48705D (5.1:1) */
  --color-text-inverse: 240 253 244;

  /* Pine Green Scale */
  --accent-50: 240 253 244;
  --accent-100: 220 252 231;
  --accent-200: 187 247 208;
  --accent-300: 134 239 172;
  --accent-400: 74 222 128;
  --accent-500: 22 163 74;
  --accent-600: 22 101 52;               /* #166534 Xanh thông (7.1:1 w/ #F0FDF4) */
  --accent-700: 20 83 45;
  --accent-800: 17 69 38;
  --accent-900: 14 57 31;
  --accent-950: 5 46 22;

  /* Deep Cranberry Secondary */
  --secondary-500: 185 28 28;            /* #B91C1C */
  --secondary-600: 153 27 27;            /* #991B1B Đỏ trầm */

  --status-success: 22 101 52;
  --status-warning: 180 83 9;
  --status-danger: 153 27 27;
  --status-info: 14 116 144;
  --border-width-card: 1px;
}

/* =====================================================================
   6. HIGH-CONTRAST — Tương phản cao (WCAG AAA Pure Contrast, Crisp Borders)
   ===================================================================== */
html[data-theme='high-contrast'] {
  --color-canvas: 255 255 255;           /* #FFFFFF */
  --color-surface: 255 255 255;          /* #FFFFFF */
  --color-surface-muted: 242 242 242;    /* #F2F2F2 */
  --color-surface-elevated: 255 255 255;
  --color-border: 0 0 0;                 /* #000000 viền sắc nét */
  --color-border-strong: 0 0 0;
  --color-text: 0 0 0;                   /* #000000 (21:1 AAA) */
  --color-text-secondary: 23 23 23;      /* #171717 (18.1:1 AAA) */
  --color-text-muted: 64 64 64;          /* #404040 (10.3:1 AAA) */
  --color-text-inverse: 255 255 255;

  --accent-50: 235 241 255;
  --accent-100: 214 226 255;
  --accent-200: 173 198 255;
  --accent-300: 112 153 255;
  --accent-400: 51 102 255;
  --accent-500: 0 60 204;
  --accent-600: 0 43 153;                /* #002B99 (12.6:1 AAA w/ #FFF) */
  --accent-700: 0 31 115;
  --accent-800: 0 21 82;
  --accent-900: 0 14 56;
  --accent-950: 0 8 36;

  --secondary-500: 122 51 0;             /* #7A3300 (8.5:1 AAA) */
  --secondary-600: 97 38 0;

  --status-success: 0 92 46;             /* #005C2E (8.1:1 AAA) */
  --status-warning: 138 66 0;            /* #8A4200 (7.2:1 AAA) */
  --status-danger: 168 0 24;             /* #A80018 (8.6:1 AAA) */
  --status-info: 0 43 153;
  --border-width-card: 2px;
}

html[data-theme='high-contrast'] .card,
html[data-theme='high-contrast'] .input,
html[data-theme='high-contrast'] .btn-secondary {
  border-width: 2px;
  border-color: rgb(var(--color-border));
  box-shadow: none !important;
}

html[data-theme='high-contrast'] *:focus-visible {
  outline: 3px solid rgb(var(--accent-600)) !important;
  outline-offset: 2px !important;
}
```

#### Ánh xạ Token sang `frontend/tailwind.config.js`

Frontend builders **bắt buộc mở rộng** `theme.extend.colors` trong [`frontend/tailwind.config.js`](../frontend/tailwind.config.js) để mọi màu nền, bề mặt, chữ, viền, accent và trạng thái dùng trực tiếp RGB CSS variables:

```js
// frontend/tailwind.config.js — v2.0 Production Ultra Token Mapping
colors: {
  canvas: 'rgb(var(--color-canvas) / <alpha-value>)',
  surface: {
    DEFAULT: 'rgb(var(--color-surface) / <alpha-value>)',
    muted: 'rgb(var(--color-surface-muted) / <alpha-value>)',
    elevated: 'rgb(var(--color-surface-elevated) / <alpha-value>)',
  },
  line: {
    DEFAULT: 'rgb(var(--color-border) / <alpha-value>)',
    strong: 'rgb(var(--color-border-strong) / <alpha-value>)',
  },
  ink: {
    DEFAULT: 'rgb(var(--color-text) / <alpha-value>)',
    secondary: 'rgb(var(--color-text-secondary) / <alpha-value>)',
    muted: 'rgb(var(--color-text-muted) / <alpha-value>)',
    inverse: 'rgb(var(--color-text-inverse) / <alpha-value>)',
  },
  accent: {
    50: 'rgb(var(--accent-50) / <alpha-value>)',
    100: 'rgb(var(--accent-100) / <alpha-value>)',
    200: 'rgb(var(--accent-200) / <alpha-value>)',
    300: 'rgb(var(--accent-300) / <alpha-value>)',
    400: 'rgb(var(--accent-400) / <alpha-value>)',
    500: 'rgb(var(--accent-500) / <alpha-value>)',
    600: 'rgb(var(--accent-600) / <alpha-value>)',
    700: 'rgb(var(--accent-700) / <alpha-value>)',
    800: 'rgb(var(--accent-800) / <alpha-value>)',
    900: 'rgb(var(--accent-900) / <alpha-value>)',
    950: 'rgb(var(--accent-950) / <alpha-value>)',
  },
  secondary: {
    500: 'rgb(var(--secondary-500) / <alpha-value>)',
    600: 'rgb(var(--secondary-600) / <alpha-value>)',
  },
  status: {
    success: 'rgb(var(--status-success) / <alpha-value>)',
    warning: 'rgb(var(--status-warning) / <alpha-value>)',
    danger: 'rgb(var(--status-danger) / <alpha-value>)',
    info: 'rgb(var(--status-info) / <alpha-value>)',
  },
}
```

> **Quy tắc bắt buộc**: Các lớp nền tảng `.card`, `.card-muted`, `.btn-*`, `.input`, Sidebar và Header **phải** dùng `bg-surface`, `bg-canvas`, `border-line`, `text-ink`, `text-ink-muted` thay vì hardcode `bg-white dark:bg-zinc-900`, để khi chuyển sang `cattien`, `ocean`, `festive` hoặc `high-contrast`, toàn bộ giao diện chuyển màu nhất quán mà không cần CSS đè thủ công.

---

## 2. Component Library & Quy chuẩn Nội dung (Micro-copy, Card Density, Zero Mock)

### 2.1. Danh mục Component (`frontend/src/components/`)

Các lớp tiện ích dùng chung nằm trong `@layer components` của [`frontend/src/index.css`](../frontend/src/index.css): `.card`, `.card-muted`, `.btn-primary`, `.btn-accent`, `.btn-secondary`, `.btn-danger`, `.btn-ghost`, `.input`, `.label`, `.badge`, `.badge-neutral`, `.badge-success`, `.badge-warning`, `.badge-danger`, `.badge-accent`.

| Nhóm | Component hiện có & v2.0 Production Ultra | Vai trò & Hợp đồng |
| :--- | :--- | :--- |
| **Shell & Điều hướng** | `Layout.tsx`, `MobileBottomNav.tsx` *(v2.0)*, `Footer.tsx` *(v2.0)*, `BrandLogo.tsx`, `CommandPalette.tsx`, `SettingsDrawer.tsx`, `ProtectedRoute.tsx` | Khung ứng dụng `<= 5` mục Desktop Sidebar, 5 nút Mobile Bottom Bar, `Ctrl+K`, 6 theme & 4 cỡ chữ |
| **Trạng thái & Phản hồi** | `EmptyState.tsx`, `Skeleton.tsx`, `ConfirmModal.tsx`, `NotificationBell.tsx`, `SyncGuestModal.tsx`, `ToastContext.tsx` | Đủ 4 trạng thái (`Default / Loading / Empty / Error`), Zero Mock Data |
| **Khảo thí A50 (v2.0)** | `A50AnswerSheet.tsx`, `PartIIIA50Input.tsx` *(v2.0)*, `PostSubmitResultPanel.tsx` *(v2.0)*, `ExamQuestionEditor.tsx`, `ImportPreviewModal.tsx`, `LeaderboardPanel.tsx`, `QrModal.tsx`, `ScratchpadCanvas.tsx` *(lazy)* | Phiếu A50, 4 ô điền ngắn `[ _ ][ _ ][ _ ][ _ ]`, Bảng so khớp đáp án tức thì + AI giải thích theo yêu cầu |
| **Học tập & Mô hình** | `MathText.tsx`, `MathLiveInput.tsx` *(lazy)*, `MarkdownRichBlock.tsx`, `RichQuestionContent.tsx`, `InteractiveMindmap.tsx` *(v2.0)*, `InteractiveGraphBlock.tsx` *(lazy)*, `VirtualLabSandbox.tsx`, `labs/*` *(lazy)* | Công thức KaTeX, Sơ đồ tư duy JSON-Tree tương tác, Mô hình 2D/3D tải lười kèm Skeleton |
| **Tập trung & Hiệu ứng** | `StudyFocusBar.tsx`, `SeasonalEffects.tsx` | Pomodoro + 3 âm thanh nền chọn lọc (mặc định TẮT), tôn trọng `lowSpecMode` & `reduceMotion` |

> **Lưu ý loại bỏ**: `EngineBadge.tsx` **không được** hiển thị các chuỗi kỹ thuật như `"WASM Engine"` hay `"Hệ thống sẵn sàng"` trên giao diện người dùng (xem Mục 2.3).

---

### 2.2. Quy tắc Micro-copy & Mật độ Card (Giảm 50% chữ thừa)

1. **Giảm 50% văn bản mô tả thừa**: Cắt bỏ các câu giới thiệu kiểu tiếp thị dài dòng, cụm từ quảng cáo sáo rỗng và giải thích kỹ thuật nội bộ. Ưu tiên câu ngắn, động từ rõ hành động.
2. **Công thức Card Tính năng / Hành động Bắt buộc**:
   ```text
   [Icon (20px)] + [Tiêu đề ngắn: 2–5 từ] + [1 dòng phụ đề: <= 10 từ] + [1 nút CTA duy nhất]
   ```
   - Tuyệt đối không đặt 2–3 đoạn văn mô tả hay danh sách bullet dài trong card tổng quan.
   - Không bọc mọi icon vào ô vuông gradient tím/xanh sặc sỡ (Anti-Slop); dùng nền tinh gọn `bg-accent-50 text-accent-600` (hoặc icon trần đồng bộ màu `text-accent-600`).

| Ví dụ Cũ (Quá dài / Lẫn thuật ngữ kỹ thuật — CẤM) | Ví dụ Chuẩn v2.0 Production Ultra (ĐẠT) |
| :--- | :--- |
| *"Phòng thí nghiệm số trực quan 60FPS chạy Local-First IndexedDB trong iframe sandbox an toàn cho học sinh thực hành"* | **Mô hình tương tác** · *Thí nghiệm Toán, Lý, Hóa trực quan trên trình duyệt.* · `[Mở thư viện]` |
| *"Hệ thống khảo thí Chuẩn Azota tích hợp Gemini Multi-Key Failover và chấm tự động qua WASM Engine"* | **Phòng thi thông minh** · *Làm đề chuẩn A50, xem đáp án chi tiết ngay sau khi nộp.* · `[Vào phòng thi]` |
| *"Chế độ Khách (Local-First): Tiến độ học đang lưu cục bộ trên trình duyệt này"* | **Đang học chế độ Khách** · *Đăng nhập để lưu tiến độ trên mọi thiết bị.* · `[Đăng nhập]` |

---

### 2.3. Danh sách Đen Ngôn ngữ Giao diện (Strict UI Blacklist — Zero Tolerance)

**Cấm tuyệt đối** xuất hiện bất kỳ chuỗi nào sau đây trên toàn bộ UI hiển thị tới học sinh/giáo viên (bao gồm `LandingPage`, `Layout`, `SettingsDrawer`, `EngineBadge`, `StudyFocusBar`, `ExamRoomPage`, `LibraryPage`, tooltip, toast, `index.html` meta description):

| STT | Chuỗi CẤM tuyệt đối (Case-insensitive) | Lý do cấm | Cách thay thế thân thiện (User-facing) |
| :-: | :--- | :--- | :--- |
| 1 | `Argon2` | Thuật ngữ thuật toán băm mật khẩu | `"Bảo mật mật khẩu chuẩn công nghiệp"` hoặc bỏ hẳn |
| 2 | `JWT` | Thuật ngữ phiên đăng nhập kỹ thuật | `"Phiên đăng nhập an toàn"` |
| 3 | `Gemini Multi-Key Failover` | Kiến trúc hạ tầng gọi API AI | `"Trợ lý AI phản hồi ổn định"` hoặc bỏ hẳn |
| 4 | `Local-First IndexedDB` | Chi tiết lưu trữ trình duyệt | `"Tự động lưu nháp trên thiết bị"` |
| 5 | `BA TRỤ CỘT KỸ THUẬT` | Tiêu đề kiểu hồ sơ kỹ thuật, không hướng người học | `"Tính năng nổi bật"` |
| 6 | `performance.now()` | Tên API đo thời gian JavaScript | `"Đo thời gian làm bài chính xác"` |
| 7 | `iframe sandbox` | Thuộc tính bảo mật HTML | Bỏ hoàn toàn khỏi UI |
| 8 | `allow-same-origin` | Thuộc tính bảo mật iframe | Bỏ hoàn toàn khỏi UI |
| 9 | `(= + - @)` | Ghi chú chống CSV formula injection nội bộ | Bỏ hoàn toàn khỏi UI |
| 10 | `WASM Engine` | Tên runtime WebAssembly nội bộ | Bỏ hoàn toàn (hoặc chỉ hiện trạng thái mạng `Trực tuyến` / `Ngoại tuyến`) |
| 11 | `Hệ thống sẵn sàng` | Nhãn trạng thái máy móc không có giá trị thao tác | Bỏ khỏi thanh điều hướng/header |
| 12 | `Azota-Plus` | So sánh/vay mượn tên thương hiệu bên thứ ba | `"Hệ thống khảo thí MetaLearn AI"` |
| 13 | `Chuẩn Azota` | So sánh/vay mượn tên thương hiệu bên thứ ba | `"Chuẩn phiếu A50 Bộ GD&ĐT"` |
| 14 | `Local-First` | Thuật ngữ kiến trúc phần mềm | `"Lưu nháp tự động"` / `"Học được khi mất mạng"` |
| 15 | `Phòng thí nghiệm số trực quan 60FPS` | Câu dài lẫn chỉ số khung hình kỹ thuật | `"Thư viện mô hình tương tác"` |

> **Chuỗi kỹ thuật phụ cũng cần tránh trên UI học sinh/giáo viên**: `Mermaid`, `Zero-network`, `Lazy-loaded`, `Web Audio Synth`, `LMS`, `WASM`, `IndexedDB`.

---

### 2.4. Chính sách Không Dữ liệu Giả (Zero Mock Data Policy)

- **Cấm tuyệt đối**: Số liệu tiếp thị bịa đặt (`"99.9% hài lòng"`, `"50.000+ học sinh"`), biểu đồ chấm sẵn số ảo, đề thi mẫu giả mạo thành bài làm thật của người dùng, thông báo mẫu chưa từng phát sinh, tài khoản demo đăng nhập sẵn trên UI production.
- **4 Trạng thái Bắt buộc trên mọi màn hình dữ liệu**:
  1. `Loading`: `<Skeleton />` khớp đúng chiều cao/số cột thật (tránh nhảy layout).
  2. `Empty`: `<EmptyState />` gồm **1 icon/minh họa tối giản (`40–48px`) + Tiêu đề ngắn (3–6 từ) + 1 dòng hướng dẫn (`<= 12 từ`) + 1 nút CTA chính**.
  3. `Error`: Thông báo ngắn gọn bằng tiếng Việt tự nhiên (không lộ stack trace / mã lỗi thô) + nút `[Thử lại]`.
  4. `Default`: Dữ liệu thực từ API/DB của chính người dùng.

---

## 3. Frameworks & Libraries

Xác nhận trực tiếp từ [`frontend/package.json`](../frontend/package.json) và [`frontend/vite.config.ts`](../frontend/vite.config.ts):

| Lớp công nghệ | Thư viện & Phiên bản | Quy tắc sử dụng |
| :--- | :--- | :--- |
| **Core UI** | `react ^18.3.1`, `react-dom ^18.3.1`, `react-router-dom ^6.28.0`, `typescript ^5.7.2` | Functional components, strict TypeScript interfaces, `React.lazy` + `Suspense` cho module nặng |
| **Styling** | `tailwindcss ^3.4.17`, `postcss ^8.4.49`, `autoprefixer ^10.4.20` | Utility-first kết hợp semantic RGB variables; không thêm UI kit nặng bên ngoài |
| **Build Tool** | `vite ^6.0.5` | `manualChunks`: `vendor`, `charts`, `math`, `xlsx`; tách chunk động cho toàn bộ Labs, `mathlive`, `jsxgraph`, `ScratchpadCanvas` |
| **Toán & Biểu đồ** | `katex ^0.16.11`, `mathlive ^0.111.4` *(lazy)*, `jsxgraph ^1.14.4` *(lazy)*, `recharts ^2.15.0` *(lazy)* | Mọi biểu đồ đọc màu trực tiếp từ CSS variables (`rgb(var(--accent-600))`) để đồng bộ 6 theme |
| **Sơ đồ tư duy** | `InteractiveMindmap` *(JSON-Tree SVG/DOM)* | Thay thế cú pháp văn bản Mermaid dễ gãy; chỉ giữ fallback nếu gặp dữ liệu học liệu cũ |
| **Tiện ích & Validation** | `lucide-react ^0.468.0`, `zod ^4.6.7`, `xlsx ^0.18.5` *(lazy)*, `qrcode.react ^4.1.0` | Validate form/import bằng `zod`; thông báo lỗi hoàn toàn bằng tiếng Việt |
| **Tác vụ nền nội bộ** | `wasm-core/` qua `src/workers/wasm.worker.ts` | Tối ưu nội bộ ngoài main thread; **ẩn hoàn toàn** khỏi nhãn hiển thị người dùng |

---

## 4. Asset Management

- **PWA & Biểu tượng ứng dụng**: Lưu trong `frontend/public/` (`icon.svg`, `manifest.webmanifest`, `sw.js`). Cập nhật `manifest.webmanifest` dùng đúng tên **MetaLearn AI** và mô tả sạch ngôn ngữ blacklist.
- **Hình ảnh Đề thi & Bài học**: Lưu phía server và phục vụ qua `GET /api/media/{id}` với danh sách `Content-Type` cho phép nghiêm ngặt (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), `Cache-Control: immutable`, kèm `loading="lazy"` và `alt` có nghĩa trên thẻ `<img>`.
- **Tối ưu phân phối**: `assetsInlineLimit: 4096` trong `vite.config.ts`, nén Brotli/Gzip tại backend Axum (`STATIC_DIR=./static`), phông chữ Google Fonts nạp với `&display=swap` kèm hệ font fallback chuẩn tiếng Việt để hiển thị chữ ngay lập tức.

---

## 5. Icon System

- **Thư viện duy nhất**: `lucide-react` (`^0.468.0`), luôn import đích danh để tree-shaking (`import { BookOpen, Compass } from 'lucide-react'`).
- **Quy chuẩn kích thước & căn chỉnh**:
  - `h-3.5 w-3.5` (`14px`): Badge, nút phụ cỡ nhỏ, chỉ báo phụ.
  - `h-4 w-4` (`16px`): Nút chuẩn, mục Sidebar, trường nhập liệu.
  - `h-5 w-5` (`20px`): Mobile Bottom Bar, tiêu đề Card tính năng, nút đóng modal.
  - `h-6 w-6` đến `h-10 w-10` (`24–40px`): Minh họa trong `<EmptyState />` (stroke mảnh `strokeWidth={1.5}`).
- **Kỷ luật tiếp cận & Anti-Slop**:
  - Luôn gắn `shrink-0` khi đặt icon trong flex container chứa text tiếng Việt.
  - Icon trang trí đi kèm text gắn `aria-hidden="true"`; nút chỉ có icon **bắt buộc** có `aria-label` tiếng Việt rõ nghĩa.
  - Không lặp lại một kiểu khung vuông bo tròn đổ màu gradient cho mọi icon trên trang.

---

## 6. Styling Approach, Motion, Low-Spec Mode & In ấn

### 6.1. Kỷ luật Chuyển động (Motion Discipline)
- **Thao tác lặp tần suất cao** (`Ctrl+K` Command Palette, chuyển câu trên phiếu A50, gõ ô Part III, chuyển tab phím tắt): **0ms (không animation)** để phản hồi tức thời.
- **Tương tác thường**: Tổng thời lượng **< 300ms** (`100–160ms` cho nút bấm với phản hồi `active:scale-[0.98]`, `180–240ms` cho modal/drawer với `cubic-bezier(0.23, 1, 0.32, 1)`).
- **Thuộc tính GPU**: Chỉ animate `transform` và `opacity`; tránh `transition-all` hoặc animate `width`/`height`. Không bao giờ scale từ `0` (chỉ từ `0.96 → 1`).

### 6.2. Chế độ Máy cấu hình yếu (`Low-Spec Mode`) & Giảm chuyển động (`Reduce Motion`)
- Thuộc tính gốc: `html[data-low-spec='true']` và `html[data-reduce-motion='true']` (tự kích hoạt `reduceMotion` khi bật `lowSpecMode` hoặc hệ điều hành bật `prefers-reduced-motion: reduce`).
- Khi bật **Chế độ máy cấu hình yếu (`lowSpecMode = true`)**:
  1. Đưa toàn bộ `animation-duration` và `transition-duration` về `0.01ms !important`, tắt `scroll-behavior: smooth`.
  2. Tắt hoàn toàn `SeasonalEffects` (hiệu ứng hoa mai / tuyết rơi canvas).
  3. Loại bỏ `backdrop-filter: blur(...)` và giảm shadow phức tạp về viền mảnh `1px solid rgb(var(--color-border))`.
  4. Biểu đồ `recharts` đặt `isAnimationActive={false}`; mô hình 2D/3D giới hạn `devicePixelRatio = 1`, tạm dừng vòng lặp khi cuộn ra khỏi khung nhìn (`IntersectionObserver`), và cung cấp chế độ xem 2D nhẹ.

### 6.3. Responsive & Chuẩn In ấn (`@media print`)
- **Breakpoints chuẩn kiểm thử**: `375px` (Mobile), `768px` (Tablet), `1280px+` (Desktop). Vùng chạm trên thiết bị di động tối thiểu `44×44px`; cấm tràn ngang (`scrollWidth <= clientWidth`).
- **In đề thi & bài học**: `@media print` trong `frontend/src/index.css` ẩn toàn bộ sidebar, mobile bottom nav, nút bấm, thanh Pomodoro và hiệu ứng mùa; ép nền `#FFFFFF` và chữ/công thức KaTeX/SVG `#000000` sắc nét cho **cả 6 giao diện** (kể cả `dark`, `cattien`, `ocean`, `festive`, `high-contrast`).

---

## 7. Project Structure & Kiến trúc Điều hướng

### 7.1. Cấu trúc Thư mục Dự án (`metalearn-ai/`)

```text
metalearn-ai/
├── docs/
│   └── design-system-rules.md    # Tài liệu đặc tả Design System chính thức (canonical)
├── wasm-core/                    # Lõi xử lý nội bộ (Rust -> WebAssembly)
├── backend-rs/                   # Rust Axum + Tokio + MongoDB + Gemini AI
│   └── src/
│       ├── main.rs, config.rs, db.rs, state.rs, error.rs, cache.rs, singleflight.rs
│       ├── auth.rs, access.rs, rate_limit.rs, worker.rs
│       ├── models.rs, models_v2.rs, models_v25.rs
│       ├── scoring.rs, leaderboard.rs, matrix.rs, analytics.rs, matching.rs
│       ├── docx_parser.rs, extract.rs, gemini.rs, ai_grading.rs, labs.rs
│       └── routes/               # health, auth, admin, teacher, exams, learning, library, classroom, speed_focus, v2
└── frontend/
    ├── index.html                # Script chống FOUC cho 6 theme & 4 cỡ chữ
    ├── public/                   # icon.svg, manifest.webmanifest, sw.js
    └── src/
        ├── index.css             # 6 Theme RGB variables, 4-Level Font Scale, Print & Low-Spec CSS
        ├── App.tsx               # Định tuyến SPA (bao gồm /about, /guide, /terms, /privacy)
        ├── contexts/             # AuthContext, ThemeContext, ToastContext
        ├── lib/                  # api.ts, format.ts, export.ts, schemas.ts, indexedDb.ts, offlineQueue.ts
        ├── components/           # Primitives, Layout, MobileBottomNav, PartIIIA50Input, InteractiveMindmap, labs/*
        └── pages/                # Các màn hình nghiệp vụ & trang pháp lý/hướng dẫn
```

### 7.2. Kiến trúc Điều hướng (Navigation Architecture)

#### A. Desktop Sidebar — Tối đa 5 mục cấp 1 (`<= 5` Top-Level Items)
Cấm nhồi nhét 8–10 liên kết dài dọc sidebar. Desktop Sidebar (`hidden lg:flex w-64`) **chỉ hiển thị đúng 5 mục cấp 1** kèm nhóm đường dẫn con theo ngữ cảnh trang (tabs trong trang hoặc submenu gọn):

| # | Nhãn cấp 1 (Verbatim) | Icon (`lucide-react`) | Đường dẫn chính | Các tính năng con nằm trong nhóm |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Tổng quan** | `LayoutDashboard` | `/dashboard` *(hoặc `/` cho Khách)* | Bảng điều khiển cá nhân, tiến độ học thực tế, bài làm gần đây |
| 2 | **Học tập & Thư viện** | `BookOpen` | `/learn` | Lộ trình học thích ứng (`/learn`), Thư viện Mô hình Tương tác (`/library`), Sổ tay câu sai (`/mistakes`) |
| 3 | **Phòng thi & Đề thi** | `ClipboardCheck` | `/join` | Vào phòng thi (`/join`), Tạo đề (`/exams/new`), Ngân hàng & Ma trận (`/banks`), Quản lý đề GV (`/teacher`) |
| 4 | **Lớp học** | `Users` | `/classes` | Danh sách lớp, bài giao, bảng điểm lớp, học liệu lớp |
| 5 | **Cài đặt & Hướng dẫn** | `Settings` | Mở `SettingsDrawer` / `/guide` | 6 Giao diện, 4 Cỡ chữ, Chế độ cấu hình yếu, Hướng dẫn (`/guide`), Giới thiệu (`/about`), Điều khoản (`/terms`), Bảo mật (`/privacy`), Quản trị (`/admin` nếu role `ADMIN`) |

#### B. Mobile Bottom Navigation Bar (5 nút cố định)
- Hiển thị trên `< lg` (`fixed bottom-0 inset-x-0 z-50 lg:hidden`), chiều cao tối thiểu `64px` + `pb-[env(safe-area-inset-bottom)]`, nền `bg-surface/95 border-t border-line`.
- **Đúng 5 nút** ánh xạ 1-1 với 5 mục cấp 1, mỗi nút đạt vùng chạm tối thiểu `44×44px`, nhãn 1–2 từ chống xuống dòng:
  1. **Tổng quan** (`LayoutDashboard`)
  2. **Học tập** (`BookOpen`)
  3. **Phòng thi** (`ClipboardCheck`)
  4. **Lớp học** (`Users`)
  5. **Cài đặt** (`Settings`)
- Nút đang chọn hiển thị vạch nhấn `2px` phía trên (`bg-accent-600`) + màu icon/chữ `text-accent-600 font-semibold`. Nội dung `<main>` tự động thêm đệm đáy `pb-24 lg:pb-8` để không bị thanh điều hướng che khuất.

#### C. Command Palette (`Ctrl+K` / `Cmd+K`)
- Mở tức thời (`0ms`), đóng bằng `Esc` hoặc click nền ngoài, hỗ trợ mũi tên `↑ / ↓` + `Enter`.
- Cho phép tìm và nhảy nhanh tới: mọi màn hình chính/phụ, nhập nhanh mã phòng thi, chuyển đổi nhanh giữa 6 giao diện, đổi nhanh 4 cỡ chữ, bật/tắt Chế độ cấu hình yếu và khởi chạy nhanh Pomodoro.

---

## 8. Hợp đồng Giao diện Nghiệp vụ (v2.0 Production Ultra Domain UI Contracts)

### 8.1. Ô Điền Đáp án Ngắn Phần III Chuẩn A50 (`[ _ ][ _ ][ _ ][ _ ]`)

Component `PartIIIA50Input.tsx` mô phỏng chuẩn phiếu trả lời trắc nghiệm Phần III (tối đa **4 ký tự**):

```text
  ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐
  │  -  │ │  2  │ │  ,  │ │  5  │    (4 ô độc lập, căn giữa, font-mono, tabular-nums)
  └─────┘ └─────┘ └─────┘ └─────┘
  [ - ]  [ , ]   (Phím nhanh cảm ứng bổ trợ trên Mobile)
```

- **Quy chuẩn thị giác**:
  - 4 ô vuông độc lập (`gap-2`), kích thước `w-12 h-14` (`48×56px`) trên desktop và `w-11 h-12` (`44×48px`) trên mobile, bo góc `rounded-lg`, `font-mono text-xl font-bold text-center tabular-nums`.
  - Viền mặc định `border-line-strong`, đang nhập `border-accent-600 ring-2 ring-accent-500/30`, đã điền `border-accent-500/70 bg-accent-50/40`.
  - Trạng thái sau chấm bài: Đúng dùng `border-status-success bg-status-success/10 text-status-success`; Sai dùng `border-status-danger bg-status-danger/10 text-status-danger` kèm nhãn đáp án đúng bên cạnh.
- **Tập ký tự hợp lệ (Strict Validation)**:
  - Chỉ chấp nhận `0–9`, dấu trừ `-` (chỉ hợp lệ ở ô đầu tiên index `0`), dấu phẩy thập phân `,` (tự động chuyển `.` thành `,`, tối đa 1 dấu `,`, không đứng một mình hoặc ngay sau `-` mà thiếu chữ số khi chuẩn hóa).
  - Ký tự không hợp lệ bị chặn im lặng (không ghi vào ô, hiện dòng gợi ý ngắn: *"Chỉ nhập số 0–9, dấu trừ (-) và dấu phẩy (,)"*).
- **Hợp đồng Bàn phím & Dán (`Keyboard & Paste Spec`)**:
  - Nhập 1 ký tự hợp lệ vào ô `i` → tự động nhảy focus sang ô `i + 1` (nếu `i < 3`).
  - `Backspace`: Nếu ô `i` đang có ký tự → xóa ký tự tại ô `i`; nếu ô `i` đang rỗng và `i > 0` → lùi về ô `i - 1` và xóa ký tự tại đó.
  - `ArrowLeft` / `ArrowRight` / `Home` / `End`: Di chuyển mượt giữa 4 ô.
  - `Paste` (`Ctrl+V`): Trim khoảng trắng, đổi `.` → `,`, lọc chỉ giữ ký tự hợp lệ, cắt tối đa 4 ký tự và rải vào các ô `0..3`, đưa focus tới ô cuối cùng được điền.
  - Mobile UX: Đặt `inputMode="decimal"` và hiển thị 2 nút cảm ứng nhỏ `[ - ]` và `[ , ]` ngay dưới 4 ô vì bàn phím số trên một số dòng iOS/Android không có sẵn dấu trừ hoặc dấu phẩy.
- **Tiếp cận (A11y)**: Bọc trong `<div role="group" aria-label="Câu X — Đáp án ngắn tối đa 4 ký tự">`; mỗi ô có `maxLength={1}`, `autoComplete="off"`, `aria-label="Ký tự 1 trong 4"` … `"Ký tự 4 trong 4"`.

---

### 8.2. Kết quả Sau Nộp bài Tức thì, Bảng So khớp Đáp án & Nút AI Opt-in

- **Hiển thị tức thì (Instant Post-Submit)**:
  - Ngay khi yêu cầu nộp bài hoàn tất, chuyển sang `PostSubmitResultPanel` hiển thị lập tức mà không cần tải lại trang:
    1. **Khối tóm tắt điểm**: Điểm tổng (`tabular-nums`, cỡ chữ nổi bật), số câu Đúng / Sai / Bỏ trống, thời gian hoàn thành (ẩn giới hạn nếu `duration_minutes === 0`, hiển thị `"Không giới hạn thời gian"`).
    2. **Thanh lọc nhanh**: `Tất cả` · `Câu sai` · `Câu đúng` · `Chưa làm` · `Đã gắn cờ`.
    3. **Bảng So khớp Đáp án (Answer Diff Table)**:
       | Cột | Nội dung |
       | :--- | :--- |
       | `Câu` | Số câu (`font-mono tabular-nums`) + thẻ Phần (`I / II / III / IV`) |
       | `Bài làm của bạn` | Phương án/Đ-S/4 ô ngắn đã chọn (`"—"` nếu bỏ trống) |
       | `Đáp án đúng` | Đáp án chuẩn tô nổi `text-status-success font-semibold` |
       | `Kết quả` | Badge `Đúng` / `Sai` / `Đúng một phần` / `Chờ chấm` (với tự luận) |
       | `Giải thích` | Nút hành động opt-in cho từng câu |
- **Chính sách AI Opt-in (Không tự động gọi hàng loạt)**:
  - **Không bao giờ** tự động gọi AI giải thích cho toàn bộ đề khi vừa nộp bài để tránh chậm màn hình và lãng phí lượt gọi AI.
  - Mỗi câu trong bảng so khớp / thẻ chi tiết câu hỏi đặt đúng 1 nút opt-in nguyên văn:
    ```text
    ✨ Hỏi AI giải thích câu này
    ```
  - Khi người học bấm nút: mở khung giải thích ngay dưới câu hỏi (`Skeleton` khi đang tải → hiển thị lời giải có công thức KaTeX rõ ràng → lưu cache trong phiên để đóng/mở lại không gọi lại API).

---

### 8.3. Chế độ Học Tập trung (`Focus Study Mode`)

Component `StudyFocusBar.tsx` cung cấp công cụ tập trung gọn gàng ở chân Sidebar (desktop) hoặc thanh nổi gọn phía trên Mobile Bottom Bar (chỉ hiện khi đang học hoặc người dùng bật `showFocusBar`):

- **Đồng hồ Pomodoro**:
  - 4 mức đặt sẵn: `15/3`, `25/5` *(mặc định)*, `50/10`, `90/20`.
  - Hỗ trợ `Bắt đầu / Tạm dừng / Đặt lại`, hiển thị số giây `font-mono tabular-nums`, tùy chọn ẩn Sidebar (`Chế độ Tập trung sâu`) và cảnh báo rời tab tùy chọn.
- **Âm thanh nền Tùy chọn (Opt-in Ambient Sound — Mặc định: TẮT)**:
  - **Bắt buộc mặc định `off` khi mở ứng dụng** — tuyệt đối không tự động phát âm thanh.
  - Chỉ cung cấp đúng **3 không gian âm thanh dịu nhẹ** (tổng hợp cục bộ trên trình duyệt, không cần tải tệp âm thanh nặng):
    1. `rain` — **Mưa nhẹ**
    2. `forest` — **Rừng đêm**
    3. `lofi` — **Lo-fi không lời**
  - Kèm thanh trượt âm lượng (`5%–100%`) và nút `Tắt âm` nổi bật.
  - Nhãn hiển thị chỉ dùng `"Âm thanh nền"` (cấm dùng `"Zero-network audio"` hay `"Web Audio Synth"`).

---

### 8.4. Mô hình Tương tác 2D/3D Tải lười & Sơ đồ Tư duy JSON-Tree

#### A. Mô hình Tương tác 2D/3D (`React.lazy` + Suspense Skeleton)
- Toàn bộ mô hình trực quan (`MathInteractiveLab`, `PhysicsInteractiveLab`, `ChemistryPeriodicLab`, `AlgorithmStudioLab`, `InteractiveGraphBlock`, và các mô hình 3D Canvas/WebGL) **bắt buộc** nạp động bằng `React.lazy(() => import(...))` bọc trong `<ErrorBoundary>` + `<Suspense fallback={<LabSkeleton />}>`.
- `<LabSkeleton />` giữ cố định tỷ lệ khung (`min-h-[420px] aspect-[16/10]`) để không gây giật trang (`CLS = 0`).
- Phân loại rõ ràng theo môn học (`Toán học`, `Vật lý`, `Hóa học`, `Tin học`).
- Tự động dừng render loop khi tab ẩn hoặc khu vực mô hình nằm ngoài viewport (`IntersectionObserver`), và tự động giảm tải khi `lowSpecMode === true`.

#### B. Sơ đồ Tư duy Tương tác Dạng Cây JSON (`InteractiveMindmap.tsx`)
Thay thế hoàn toàn việc nhờ AI sinh mã văn bản Mermaid dễ lỗi cú pháp bằng **cấu trúc cây JSON có lược đồ chặt chẽ** (`MindmapNode`):

```ts
export interface MindmapNode {
  id: string;
  label: string;            // Hỗ trợ công thức KaTeX nội tuyến ($...$)
  summary?: string;         // 1 câu tóm tắt ngắn khi click vào nút
  level?: number;           // 0 = chủ đề gốc, 1 = nhánh chính, 2+ = ý chi tiết
  children?: MindmapNode[];
}
```

- **Quy chuẩn hiển thị**:
  - **Desktop (`>= lg`)**: Sơ đồ nhánh ngang từ trái sang phải, đường nối cong Bezier SVG mượt, màu phân tầng theo token `--accent-600`, `--secondary-600`, `--status-info` đảm bảo tương phản AA/AAA trên cả 6 theme.
  - **Mobile (`< lg`)**: Cây phân cấp dọc có thụt lề rõ ràng, đóng/mở từng nhánh dễ chạm (`min-h-[44px]`).
  - **Điều khiển trực quan**: Phóng to (`+`), Thu nhỏ (`-`), `Vừa màn hình`, `Thu gọn / Mở rộng tất cả`, và bảng tóm tắt nhỏ khi chọn một nút.
  - **Trạng thái lỗi / In ấn / Low-Spec**: Nếu nhánh rỗng, hiển thị `<EmptyState />` gọn; khi in (`@media print`) hoặc bật `lowSpecMode`, tự động kết xuất thành dàn ý phân cấp rõ ràng, không cần pan/zoom.

---

## 9. Quy ước Figma MCP & Checklist Nghiệm thu Frontend

### 9.1. Quy ước Figma MCP
- **Đặt tên Layer**: `Screen / <TenManHinh> / <TrangThai>`, `Section / <VaiTro>`, `<Loai>/<Ten>` (`Button/Accent`, `Input/PartIIIA50`), `Icon/20/<Ten>`. Cấm để `Frame 1234`, `Rectangle 5`.
- **Auto Layout bắt buộc**: Mọi nhóm `>= 2` phần tử phải dùng Auto Layout với spacing bội số `4px`; gán `appendChild` → `resize()` → `layoutSizing*` đúng thứ tự; text nhiều dòng đặt `textAutoResize = 'HEIGHT'`.
- **Variables & Scopes**: Tạo Figma Variables cho 6 Modes (`Light`, `Dark`, `CatTien`, `Ocean`, `Festive`, `HighContrast`) với `scopes` cụ thể (`FRAME_FILL`, `TEXT_FILL`, `STROKE_COLOR`), không để `ALL_SCOPES`.

### 9.2. Checklist Nghiệm thu Trước Khi Hoàn tất Mọi Tính năng UI
- [ ] **Thương hiệu & Bản quyền**: Khớp 100% nguyên văn 6 thông tin tại Mục 0.
- [ ] **Zero Blacklist**: Quét toàn bộ `frontend/src/**` và `frontend/index.html` xác nhận **0 kết quả** cho tất cả 15 chuỗi tại Mục 2.3.
- [ ] **Zero Mock Data**: Mọi màn hình khi chưa có dữ liệu hiển thị `<EmptyState />` sạch, không có số liệu/bài thi giả.
- [ ] **6 Giao diện & 4 Cỡ chữ**: Kiểm tra trực quan cả `light`, `dark`, `cattien`, `ocean`, `festive (tet & xmas)`, `high-contrast` ở cả 4 mức `15px / 16px / 18px / 20px` (đề thi `16px / 17.5px / 19.5px / 22px`).
- [ ] **Điều hướng & Responsive**: Desktop Sidebar `<= 5` mục cấp 1; Mobile Bottom Bar đúng 5 nút; không tràn ngang tại `375px`, `768px`, `1280px`; vùng chạm `>= 44×44px`.
- [ ] **Nghiệp vụ cốt lõi**: Part III 4 ô A50 hoạt động đủ bàn phím/paste; sau nộp bài hiện ngay bảng so khớp đáp án + nút `✨ Hỏi AI giải thích câu này`; âm thanh Pomodoro mặc định TẮT với 3 âm `Mưa nhẹ / Rừng đêm / Lo-fi không lời`; Low-Spec Mode tắt toàn bộ motion/blur/canvas; 2D/3D Labs tải lười kèm Skeleton; Mindmap dùng JSON-Tree tương tác.
- [ ] **In ấn (`Ctrl+P`)**: Đề thi, công thức KaTeX và bài học in ra đen trắng sắc nét từ mọi giao diện.
