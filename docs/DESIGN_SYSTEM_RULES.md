# MetaLearn AI — Design System Rules (Figma MCP & Frontend Guide)

> Analyzed from live codebase (`frontend/`, TailwindCSS v3.4 + CSS Variables + React 18 + Vite 6).

## 1. Token Definitions

Design tokens are defined as RGB space-separated CSS custom properties in [index.css](file:///C:/Users/ADMIN/Projects/meta-learning/frontend/src/index.css#L7-L35) and mapped into Tailwind's color scale in [tailwind.config.js](file:///C:/Users/ADMIN/Projects/meta-learning/frontend/tailwind.config.js#L11-L25) so Tailwind opacity modifiers (`bg-accent-500/20`) work dynamically across all theme packs.

- **Core Surface & Text Tokens** (`:root` / `html.dark` / `html.theme-tet` / `html.theme-xmas`):
  - `--color-canvas`, `--color-surface`, `--color-border`, `--color-text`
  - `--accent-50` through `--accent-950` (Indigo/Slate default, Vermilion/Gold for Tết, Pine/Cranberry for Noel)
- **Typography & Accessibility Tokens**:
  - `--app-font-family`: `'Inter' | 'Lexend' | 'Merriweather' | 'JetBrains Mono'`
  - `--app-line-height`: `1.4` (`compact`), `1.6` (`normal`), `1.85` (`relaxed`)
  - Base font size adjusted on `html` (`14–22px`) via `ThemeContext`
- **Motion Tokens**:
  - `html[data-reduce-motion='true']` and `@media (prefers-reduced-motion: reduce)` collapse durations to `0.01ms`.
  - Keyframes: `fade-in`, `scale-in`, `sheet-up`.

```css
/* frontend/src/index.css */
:root {
  --color-canvas: 248 250 252;
  --color-surface: 255 255 255;
  --accent-600: 79 70 229;
}
```

```js
// frontend/tailwind.config.js
accent: {
  500: 'rgb(var(--accent-500) / <alpha-value>)',
  600: 'rgb(var(--accent-600) / <alpha-value>)',
}
```

## 2. Component Library

Reusable UI primitives live in `frontend/src/components/`:

- **Layout & Navigation**: `Layout.tsx`, `BrandLogo.tsx`, `CommandPalette.tsx` (`Ctrl+K`), `SettingsDrawer.tsx`, `ProtectedRoute.tsx`, `StudyFocusBar.tsx`
- **Feedback & States**: `EmptyState.tsx`, `Skeleton.tsx`, `ConfirmModal.tsx`, `ToastContext.tsx` (supports Undo actions)
- **Academic & Interactive**: `MathText.tsx` (KaTeX), `MermaidBlock.tsx` (lazy Mermaid), `MarkdownRichBlock.tsx` (tables, callouts, sanitized SVG), `VirtualLabSandbox.tsx` (sandboxed iframe), `ExamQuestionEditor.tsx`, `QrModal.tsx`, `EngineBadge.tsx`
- **Planned Exam Engine v2 Primitives**: `A50AnswerSheet.tsx`, `TrueFalseGroupInput.tsx`, `ShortAnswerInput.tsx`, `EssayEditorInput.tsx`, `MathLiveInput.tsx` (lazy), `InteractiveGraphBlock.tsx` (lazy JSXGraph), `ScratchpadCanvas.tsx` (lazy), `ImportPreviewModal.tsx`, `ExamAnalyticsRadar.tsx`, `LeaderboardPanel.tsx`

No Storybook is currently configured; components use functional React 18 + explicit TypeScript prop interfaces + Tailwind `@layer components` helper classes (`.card`, `.card-muted`, `.btn-primary`, `.btn-accent`, `.btn-secondary`, `.btn-danger`, `.btn-ghost`, `.input`, `.label`, `.badge*`).

## 3. Frameworks & Libraries

- **UI**: React `18.3.1`, React Router DOM `6.28.0`, TypeScript `5.7.2`
- **Styling**: Tailwind CSS `3.4.17`, PostCSS `8.4.49`, Autoprefixer
- **Build & Bundler**: Vite `6.0.5` with `manualChunks` (`vendor`, `charts`, `math`, `mermaid`, `xlsx`) in [vite.config.ts](file:///C:/Users/ADMIN/Projects/meta-learning/frontend/vite.config.ts#L25-L34)
- **Data Viz & Math**: `katex`, `mermaid` (lazy imported), `recharts`, `xlsx`, `qrcode.react` (v2 adds `zod`, `mathlive`, `jsxgraph` lazy-loaded)
- **Off-Main-Thread Compute**: Rust/WASM (`wasm-core/`) synced into `src/wasm-pkg/` via `scripts/sync-wasm.mjs` and executed in `src/workers/wasm.worker.ts`

## 4. Asset Management

- **Static PWA Assets**: `frontend/public/` (`icon.svg`, `manifest.webmanifest`, `sw.js`).
- **Extracted Exam Images (v2)**: Stored server-side in MongoDB `exam_media` collection and served via `GET /api/media/{id}` with strict `Content-Type` allowlist (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), immutable `Cache-Control`, and size caps.
- **Optimization**: `assetsInlineLimit: 4096`, Brotli/Gzip compression served by Axum `CompressionLayer`, lazy-loading for heavy interactive chunks (`mermaid`, `mathlive`, `jsxgraph`, `ScratchpadCanvas`).
- **CDN**: Self-hosted SPA inside single Docker container (`STATIC_DIR=./static`, no external CDN required for core math/labs).

## 5. Icon System

- **Library**: `lucide-react` (`^0.468.0`), tree-shaken named imports.
- **Convention**: Standard sizes `h-3.5 w-3.5` (compact buttons/badges), `h-4 w-4` (nav/inputs), `h-5 w-5` (mobile topbar), paired with `shrink-0` in flex containers.

```tsx
import { CheckCircle2, Clock, Bookmark } from 'lucide-react';
<Clock className="h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
```

## 6. Styling Approach

- **Methodology**: Utility-first TailwindCSS with semantic component classes inside `@layer components` in `src/index.css`.
- **Dark Mode**: Class-based (`darkMode: 'class'`), paired with theme pack classes (`theme-tet`, `theme-xmas`) on `<html>`.
- **Responsive Design**: Mobile-first (`sm:`, `md:`, `lg:` breakpoints). Desktop sidebar (`hidden lg:flex w-64`) collapses to a mobile slide-over drawer. Exam Room uses a right-hand sticky A50 Answer Sheet sidebar on `lg+` and a touch-swipeable bottom sheet on `< lg`.
- **Numeric Precision**: Apply `.tabular-nums` + `font-mono` to scores, ranks, countdown timers, and share codes.
- **Print Styles**: `@media print` in `src/index.css` strips dark/festive backgrounds, hides nav/canvas/buttons, and forces crisp `#000` KaTeX and SVG rendering.

## 7. Project Structure

```text
meta-learning/
├── wasm-core/                # Rust -> WebAssembly (parser, codec, fuzzy search, timing analytics)
├── backend-rs/               # Rust Axum + Tokio + moka + Singleflight + MongoDB
│   └── src/
│       ├── models.rs         # Backward-compatible serde/BSON contracts
│       ├── scoring.rs        # (v2) Integer centi-point ScoringService (A50 4 question types)
│       ├── leaderboard.rs    # (v2) 4-tier tie-breaker & Competition Ranking (1,2,2,4)
│       ├── access.rs         # (v2) Password Argon2 tokens, schedule window, RBAC & ownership
│       ├── matrix.rs         # (v2) QuestionBank matrix generator, static/dynamic sub-exams, snapshot
│       ├── docx_parser.rs    # (v2) XML parser (red/bold/underline/highlight/tbl/media/OMML->LaTeX)
│       ├── ai_grading.rs     # (v2) Gemini Text/Vision Essay Grader + strict JSON rubric schema
│       └── routes/           # HTTP route handlers (health, auth, admin, teacher, exams, v2...)
└── frontend/
    └── src/
        ├── contexts/         # AuthContext, ThemeContext, ToastContext
        ├── lib/              # api.ts, indexedDb.ts, offlineQueue.ts, wasm.ts, export.ts, schemas.ts
        ├── components/       # Shared UI & lazy interactive widgets
        └── pages/            # Route-level pages (App.tsx)
```
