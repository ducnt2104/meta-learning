# MetaLearn AI

Nền tảng học tập cá nhân hóa và tổ chức thi trắc nghiệm trực tuyến (**Azota-Plus**) được thiết kế tối ưu cho **Render Free/Starter (<256MB RAM runtime)** và **300–500+ học sinh thi đồng thời**, với kiến trúc **Monorepo hiệu năng cao**: **Rust/WebAssembly chạy trong Web Worker** + **PWA Local-First (React 18 / Vite / TailwindCSS)** + **Rust Axum / Tokio / moka Cache / Singleflight / MongoDB / Gemini Multi-Key Engine**.

---

## 1. Tổng quan tính năng

### Học tập cá nhân hóa & Thư viện Thí nghiệm ảo (`/learn`, `/library`)
- **Tải tài liệu học tập** (`.pdf`, `.docx`, `.txt`, ảnh `.png`/`.jpg`/`.webp`), trích xuất cục bộ bằng Rust (`lopdf`, `zip` + `quick-xml`) hoặc OCR/multimodal Gemini.
- **Bài kiểm tra chẩn đoán 5 phút** (8–10 câu phân tầng, đo thời gian làm từng câu để phát hiện **đoán mò** `< 3000ms` ở câu trung bình/khó hoặc `< 1500ms` ở mọi câu).
- **Báo cáo chẩn đoán 4 tầng**: Kiến thức nền (đã vững), Lỗ hổng kiến thức, Hiểu nhầm (*misconceptions* theo từng phương án nhiễu), và Cảnh báo đoán mò.
- **Lộ trình học theo Module** kết hợp KaTeX, sơ đồ SVG (được lọc qua `DOMParser` strict allowlist) / Mermaid, **Mini-Check** mở khóa bài tiếp theo và **Phòng thí nghiệm ảo tương tác (Virtual Lab)** được cache trong MongoDB (fallback về bộ template HTML5 Canvas/SVG chuẩn khi Key Pool rỗng hoặc cạn quota).
- **Thư viện Virtual Lab & Bài giảng dùng chung (`/library`) — Zero-Token Reuse Engine (Module 3)**:
  - Có sẵn **15 học liệu xác minh**: **12 mô phỏng HTML5 Canvas/SVG (`INTERACTIVE_LAB`)** + **3 bài giảng chuẩn KaTeX/Mermaid (`LESSON`)** bao phủ đủ 6 môn (Toán, Lý, Hóa, Sinh, Tin, Anh) — tự chứa 100%, không gọi URL ngoài, hỗ trợ `ResizeObserver` & cảm ứng.
  - **Tìm kiếm mờ & khớp tái sử dụng tiếng Việt không dấu** chạy off-main-thread qua **Rust/WASM Web Worker** (**11 exports**, gồm `fuzzy_search_library`, `normalize_vn_keywords`, `score_library_match` với ngưỡng `>= 80` cao / `50–79` trung bình / `< 50` thấp).
  - **Tái sử dụng trước khi gọi AI (Reuse-First) & Tự động lưu trữ (Auto-Archiving)**:
    - Khi sinh bài giảng hoặc thí nghiệm ảo, backend đối chiếu `shared_library` trước bằng bộ matcher tiếng Việt (`src/matching.rs`): **`>= 80%`** trả ngay học liệu có sẵn (**0 Gemini token**, gắn nhãn **`⚡ Tải tức thì từ Thư viện`**); **`50–79%`** gọi AI (Singleflight) đồng thời trả ngay thanh **`Thí nghiệm tương tác liên quan có sẵn`** để học sinh xem trước trong lúc chờ; **`< 50%`** tạo mới bằng AI. Học sinh vẫn luôn có nút **`Tạo phiên bản AI mới`** (`force_regenerate: true`).
    - Nội dung tươi do AI tạo (`source: "ai"`) được enqueue nền qua `BgJob::ArchiveLibraryAsset` (chống trùng lặp theo slug/normalized title, sanitize HTML trước khi lưu) để bồi đắp dần thư viện dùng chung.
  - **Kiểm duyệt & Xếp hạng (Teacher/Admin)**: lọc theo loại (`INTERACTIVE_LAB`/`LESSON`), môn học, khối lớp, trạng thái xác thực, sắp xếp (`recommended` ưu tiên bài đã `is_verified`), xem bài ẩn (`include_hidden`), nút **Xác thực chuẩn kiến thức** (`POST /api/library/{id}/verify`), **Sửa trực tiếp có live preview** (`PATCH /api/library/{id}`), **Ẩn/Hiện** (`POST /api/library/{id}/hide`), và **Xóa**.
  - **Offline Ready**: Mở Lab một lần sẽ cache toàn bộ HTML vào IndexedDB (`library_items`) để tương tác **100% ngoại tuyến**.
  - **Optimistic Upvote & Flag** (cập nhật giao diện tức thì, tự hoàn tác kèm toast báo lỗi nếu API thất bại).

### Nền tảng thi trực tuyến Azota-Plus (`/teacher`, `/exams/new`, `/join`, `/exam/:shareCode`)
- **Tạo đề 3+ cách**: **AI Generator**, **Tải file đề** (`.docx`/`.pdf`/`.txt`), **Dán văn bản (Word / Zalo / PDF)** phân tích tức thì qua **WASM Web Worker** (hiển thị badge thời gian `ms`, `< 50ms`), và **Trình soạn thảo thủ công** live preview KaTeX.
- **Quản lý lớp học & Chia sẻ Zalo**: Mã lớp 6 ký tự (`join_code`), mã đề 6 ký tự (`share_code`), ngân hàng câu hỏi, **Zalo-Ready Share Card** (`QrModal` gồm QR Code, nút **Copy tin nhắn Zalo 1-click**, và **tải ảnh PNG**).
- **Phòng thi Mobile-First & Chống mất bài Offline**:
  - Thanh chọn câu hỏi thu gọn thành **Bottom Sheet vuốt cảm ứng** dưới màn hình `lg`; nút chọn `A/B/C/D` đạt chuẩn chạm `min-h-[48px]`.
  - Đồng bộ đồng hồ server, đảo thứ tự câu/đáp án riêng cho từng thí sinh, chống chuyển tab (`visibilitychange` / `fullscreenchange`), phân tích nhịp làm bài cục bộ bằng WASM (`analyze_timing_local`).
  - **Phím tắt phòng thi (Keyboard Shortcuts)**: khi đang làm bài (tự động bỏ qua khi đang gõ trong `input`/`textarea`/`select`/`contenteditable` hoặc mở modal/Command Palette): **`1`–`4`** hoặc **`A`–`D`** chọn đáp án, **`←`/`→`** chuyển câu trước/sau, **`F`** cắm cờ/đánh dấu câu hỏi.
  - **Auto-save 0ms** vào IndexedDB; khi mất mạng lúc nộp bài, payload được nén không mất mát (`compress_json_payload`) và đưa vào **Offline Submission Queue** (`submission_queue`), tự động gửi lại khi có mạng (`online` event + Background Sync trong `sw.js`).
- **Phân tích sâu & Xuất điểm**: Bảng xếp hạng (`X-Cache: HIT|MISS`), Histogram, Item Analysis (`correct_rate` chuẩn `0..1`), hỏi AI giải thích câu hỏi (có Singleflight chống gọi trùng), và xuất **CSV/Excel UTF-8 BOM chống Formula Injection**.

### Trải nghiệm người dùng toàn cục, Tập trung học tập & In ấn (Module 2 & 3)
- **Command Palette (`Ctrl + K` / `Cmd + K`)**: Tìm nhanh Virtual Lab bằng WASM Worker, nhập mã phòng thi (`TOAN11`, `LY11PRO`, `ENG2026`, `TIN2026`) để vào thẳng phòng thi, mở Cài đặt giao diện và chuyển theme/giảm chuyển động.
- **Settings Drawer & Seasonal Theme Engine (`localStorage`, hỗ trợ cả Khách)**:
  - **Chế độ màu (`colorMode`)**: `Sáng (light)`, `Tối (dark)`, hoặc `Theo hệ thống (system)`.
  - **Gói chủ đề (`themePack`)**: `Modern Clean (default)`, `Christmas (xmas)` (đỏ trầm–xanh thông–tuyết rơi nhẹ), và `Tet Holiday (tet)` (đỏ son–vàng hoa mai–cánh hoa rơi nhẹ) qua canvas `SeasonalEffects` siêu nhẹ (`pointer-events-none`, ~28–36 hạt, tự tạm dừng khi ẩn tab hoặc in ấn).
  - **Khả năng tiếp cận & Typography**: công tắc **Tắt hiệu ứng động (`reduceMotion`)** mặc định tuân theo `prefers-reduced-motion`; chọn font **`Inter` / `Lexend` / `Merriweather` (Serif) / `JetBrains Mono`**, cỡ chữ gốc **`14–22px`**, và giãn dòng **`compact` (`1.4`) / `normal` (`1.6`) / `relaxed` (`1.85`)**.
- **Study Focus Bar (`src/components/StudyFocusBar.tsx`)**: Tiện ích góc màn hình có thể thu gọn trên `/learn`, `/learn/:pathId`, `/library` (hoặc bật toàn cục từ Settings Drawer): **Pomodoro Timer** (mặc định `25/5` phút, tùy chỉnh, đếm chu kỳ, chuông báo êm) + **Âm thanh tập trung tổng hợp 100% bằng Web Audio API** (không file ngoài, mặc định TẮT: *Tiếng mưa nhẹ*, *White Noise*, *Lo-fi êm dịu*, thanh âm lượng, giải phóng sạch `AudioContext` khi tắt/unmount).
- **Chế độ In / Lưu PDF ôn tập (`@media print`)**: Nút **"In / Lưu PDF ôn tập"** trên từng bài giảng (`LESSON`), module học và báo cáo chẩn đoán 4 tầng. Tự động ẩn thanh điều hướng, sidebar, particles, Focus Bar, nút bấm; ép chữ đen `#000` trên nền trắng `#fff` (bỏ nền Dark/Tet/Xmas); giữ sắc nét công thức KaTeX & sơ đồ SVG/Mermaid.
- **Skeleton Loading & Undo Toast**: Khung xương loading đồng bộ bố cục (thay spinner toàn trang) và Toast hỗ trợ nút hành động hoàn tác (`action`).
- **PWA (`manifest.webmanifest`, `icon.svg`, `sw.js`)**: Cài đặt như ứng dụng native, cache App Shell / `.wasm` / `.js` / `.css` và đồng bộ bài nộp nền.
- **Chế độ Khách (Local-First)** & **Quản trị Admin (`/admin`)**: KPI hệ thống, thẻ **"Token tiết kiệm được nhờ Thư viện"** (`estimated_tokens_saved = lesson_library_usage * 1200 + lab_library_usage * 2500`, ước tính), **Cache Stats** (`hits`, `misses`, `hit_rate`), **Nạp lại dữ liệu mẫu** (`POST /api/admin/seed-demo`), CRUD/import người dùng hàng loạt, và Live Monitor Gemini API Key Pool.

---

## 2. Kiến trúc hệ thống (Upgrade Module 2)

```mermaid
flowchart LR
    U["Người dùng (Desktop / Mobile PWA)"]
    FE["Frontend SPA (React 18 + Vite)\nCtrl+K Palette / 4 Themes / Bottom Sheet\nSkeletons / Undo Toast / Optimistic UI"]
    SW["Service Worker (sw.js)\nApp Shell + WASM Cache\nBackground Sync Queue"]
    WW["WASM Web Worker\nwasm-core (11 Rust->WASM exports)\nParse / Fuzzy & Match / Compress / Timing"]
    IDB["IndexedDB (Local-First)\nlibrary_manifest / library_items\nsubmission_queue / question_flags"]
    LAB["Virtual Lab Iframe\n(sandbox='allow-scripts')"]
    BE["Backend API (Rust / Axum + Tokio)\nBrotli + Gzip / Rate Limit / Argon2 + JWT\nGraceful SIGTERM Shutdown"]
    CACHE["moka Multi-Layer Cache\npublic_exams / leaderboards\nshared_library / ai_cache"]
    SF["Singleflight Coalescing\n(broadcast + RAII Drop guard)"]
    WK["tokio::mpsc Background Worker\n(cap 1024, audit ring buffer 50)"]
    DB["MongoDB Atlas\n(rustls-tls, pool min=2..max=20)"]
    POOL["Gemini Multi-Key Pool\nRound-Robin + Cooldown 60s\nAuto-Failover & Fallback Templates"]

    U --> FE
    FE <--> SW
    FE <--> WW
    FE <--> IDB
    FE --> LAB
    FE -->|"/api/* (REST JSON, br/gzip)"| BE
    BE <--> CACHE
    BE <--> SF
    BE -.->|"try_send (non-blocking)"| WK
    WK --> DB
    WK --> CACHE
    BE --> DB
    SF --> POOL
```

---

## 3. Hiệu năng Backend & Chịu tải 300–500+ học sinh đồng thời

- **Multi-Layer Cache (`moka`)**: Cache `public_exams` & `exams_by_code` (TTL 120s, max 500), `leaderboards` (TTL 15s, max 500), `shared_library_manifest` (TTL 60s, max 20), `shared_library_item` (TTL 300s, max 200), và `ai_cache` (TTL 900s, max 200). Trả header `X-Cache: HIT|MISS` và thống kê `cache_stats: { hits, misses, hit_rate }` trên `/api/health` và `/api/admin/stats`.
- **Singleflight Request Coalescing (`src/singleflight.rs`)**: Dựa trên `tokio::sync::broadcast` kèm **RAII Drop guard** đảm bảo khi có lỗi, hủy request hoặc panic, mọi waiter đều được đánh thức và xóa key inflight (không deadlock). `N` request đồng thời cho cùng prompt Virtual Lab / AI Exam / AI Explain chỉ gửi **đúng 1 lần** tới Gemini.
- **Background Worker (`src/worker.rs`)**: Kênh `tokio::sync::mpsc` giới hạn `1024` job (`try_send` không chặn HTTP thread), xử lý tăng lượt dùng Lab, invalidate leaderboard, tính lại thống kê đề thi và lưu ring buffer 50 sự kiện audit gần nhất. Khi học sinh nộp bài, server lưu MongoDB rồi trả kết quả ngay lập tức.
- **Nén băng thông & Kết nối bền vững**: Bật toàn cục **Brotli + Gzip** (`CompressionLayer::new().br(true).gzip(true)`), pool MongoDB cấu hình qua `MONGODB_MIN_POOL_SIZE=2` / `MONGODB_MAX_POOL_SIZE=20`, xử lý tắt máy êm (**Graceful Shutdown**) cho cả `Ctrl+C` và `SIGTERM` trên Render (đợi drain worker).

---

## 4. Dữ liệu mẫu & Tài khoản Demo (Auto-Seed Idempotent)

Khi khởi động với DB trống, `src/seed.rs` tự động nạp dữ liệu mẫu đúng 1 lần (không bao giờ nhân bản). Admin có thể nạp/reset lại bất kỳ lúc nào qua nút **"Nạp lại dữ liệu mẫu"** (`POST /api/admin/seed-demo`).

- **15 học liệu xác minh** trong `shared_library`:
  - **12 Virtual Labs (`INTERACTIVE_LAB`)**: Vật lí (Định luật Ôm, Ném xiên, Con lắc đơn, Sóng cơ & giao thoa), Toán học (Parabol `y = ax^2 + bx + c`, Vòng tròn lượng giác), Hóa học (Tốc độ phản ứng, Chuẩn độ pH Axit–Bazơ), Sinh học (Chu kỳ tế bào & Nguyên phân), Tin học (Bubble/Quick Sort, Binary Search), Tiếng Anh (Trục thời gian 6 thì cốt lõi).
  - **3 bài giảng chuẩn (`LESSON`)**: Toán 10 (Hàm số bậc hai Parabol), Vật lí 11 (Định luật Ôm & mạch song song), Hóa học 10 (Tốc độ phản ứng) — kèm KaTeX & sơ đồ Mermaid/SVG.
- **4 đề thi mẫu đầy đủ KaTeX + lời giải**: `TOAN11` (12 câu), `LY11PRO` (12 câu), `ENG2026` (12 câu), `TIN2026` (10 câu).
- **38 bài nộp thực tế** (phân bố điểm tự nhiên ~4.5–10.0, thời gian & log chuyển tab thực tế để biểu đồ Histogram / Item Analysis hoạt động ngay).
- **2 lớp học mẫu**: `11A1 — Chuyên Toán Tin` (`join_code`: **`11A1PRO`**) và `11A9 — Nâng cao Vật lí` (`join_code`: **`11A9VIP`**).

### Bảng tài khoản Demo *(chỉ hiển thị nút điền nhanh khi `ENABLE_DEMO_LOGIN=true`)*

| Vai trò | Username | Mật khẩu mặc định | Ghi chú |
|---|---|---|---|
| `ADMIN` | `admin` *(hoặc `ADMIN_INIT_USERNAME`)* | `Admin@123456` *(hoặc `ADMIN_INIT_PASSWORD`)* | Quản trị hệ thống, Key Pool, Seed Demo |
| `TEACHER` | `gv_toan` | `Teacher@123` | Thầy Trần Minh Tuấn (phụ trách `11A1`, `TOAN11`, `TIN2026`) |
| `TEACHER` | `gv_ly` | `Teacher@123` | Cô Nguyễn Lan Hương (phụ trách `11A9`, `LY11PRO`, `ENG2026`) |
| `STUDENT` | `hs_an` *(kèm `hs_binh`..`hs_em`)* | `Student@123` | Học sinh lớp `11A1` |

> **Khuyến nghị bảo mật Production:** Đặt **`ENABLE_DEMO_LOGIN=false`** và đổi `ADMIN_INIT_PASSWORD` mạnh khi triển khai chính thức. Khi `ENABLE_DEMO_LOGIN=false`, `GET /api/auth/demo-accounts` trả `[]` và các nút điền nhanh ở trang `/login` tự ẩn hoàn toàn.

---

## 5. Cấu trúc Monorepo

```text
metalearn-ai/
├── wasm-core/          # Crate Rust -> WASM (11 exports, unit test 24/24)
│   ├── Cargo.toml
│   └── src/
├── backend-rs/         # Rust Axum + Tokio + moka + Singleflight + MongoDB (rustls, không cần OpenSSL)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs         # Router, Brotli/Gzip, Rate Limit, SPA fallback, SIGTERM drain
│       ├── config.rs       # Đọc env (pool size, ENABLE_DEMO_LOGIN, Gemini, JWT...)
│       ├── cache.rs        # Multi-layer moka cache + hit/miss metrics
│       ├── singleflight.rs # Broadcast request coalescing + RAII Drop guard
│       ├── worker.rs       # Bounded tokio::mpsc worker (ArchiveLibraryAsset, audit ring buffer 50)
│       ├── matching.rs     # Vietnamese diacritic folding & Reuse-First score_match (0..100)
│       ├── seed.rs         # Idempotent auto-seed (users, classes, 4 exams, 38 submissions, 3 lessons)
│       ├── seed_labs.rs    # 10 verified self-contained HTML5 Canvas/SVG Virtual Labs
│       ├── db.rs / auth.rs / gemini.rs / labs.rs / extract.rs / analytics.rs
│       └── routes/         # health, auth, admin, teacher, exams, learning, library
├── frontend/           # React 18 + TypeScript + Vite + TailwindCSS + PWA
│   ├── public/         # manifest.webmanifest, icon.svg, sw.js
│   ├── scripts/sync-wasm.mjs
│   └── src/
│       ├── workers/    # wasm.worker.ts (off-main-thread WASM engine)
│       ├── lib/        # wasmClient.ts, indexedDb.ts, offlineQueue.ts, api.ts, export.ts
│       ├── components/ # CommandPalette, SettingsDrawer, SeasonalEffects, StudyFocusBar, VirtualLabSandbox, QrModal, Skeleton, MarkdownRichBlock...
│       └── pages/      # Landing, Library, Learn, LearningPath, ExamRoom, ExamCreator, Admin...
├── Dockerfile          # Multi-stage build (wasm-builder -> frontend-builder -> backend-builder -> debian-slim)
├── render.yaml         # Render Blueprint triển khai 1-click
├── .env.example        # Mẫu biến môi trường local
├── .dockerignore
├── .gitignore
└── README.md
```

---

## 6. Hướng dẫn chạy Local Development

### Yêu cầu môi trường
- **Rust** (`rustup`), target `wasm32-unknown-unknown` và **`wasm-pack`** (`>= 0.13`, khuyến nghị `0.15.1`)
- **Node.js** `>= 20` và `npm`
- **MongoDB** local hoặc **MongoDB Atlas** miễn phí (nếu chưa cấu hình, server vẫn khởi động ở chế độ degraded và báo `db_connected: false` ở `/api/health`)

### Bước 1: Tạo `.env`
```bash
cp .env.example .env
```
Điền `MONGODB_URI`, `GEMINI_API_KEYS` (tùy chọn), `JWT_SECRET`, `ADMIN_INIT_PASSWORD`.

### Bước 2: Build Rust WebAssembly (`wasm-core` — 11 exports)
```bash
cd wasm-core
cargo test
wasm-pack build --target web --out-dir pkg --release
```
*(Nếu không muốn tải `wasm-opt`, thêm cờ `--no-opt`. Trong `Dockerfile` đã bật sẵn `--no-opt` và `CARGO_BUILD_JOBS=2` để build nhẹ trên Render Free.)*

### Bước 3: Chạy Rust Backend (`backend-rs`)
```bash
cd backend-rs
cargo test
cargo run --release
```
Mặc định lắng nghe ở `http://localhost:8080` (`GET /api/health`).

### Bước 4: Chạy React Frontend (`frontend`)
```bash
cd frontend
npm install
npm run dev
```
`predev` / `prebuild` (`scripts/sync-wasm.mjs`) tự sao chép `../wasm-core/pkg` vào `src/wasm-pkg/`. Khi build production (`npm run build`), Vite đóng gói kèm WASM Web Worker, `sw.js`, `manifest.webmanifest` và `icon.svg` vào `dist/`.

---

## 7. Tổng quan API (`backend-rs`)

| Nhóm | Method & Endpoint | Quyền | Chức năng |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | Trạng thái server, `uptime_seconds`, `db_connected`, `demo_login_enabled`, `cache_stats`, `gemini_pool` |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login` | Public | Đăng ký (ép `STUDENT`), đăng nhập (JWT 24h) |
| | `GET /api/auth/demo-accounts` | Public | Trả danh sách tài khoản Demo khi `ENABLE_DEMO_LOGIN=true` (ngược lại trả `[]`) |
| | `GET /api/auth/me`, `POST /api/auth/change-password`, `POST /api/auth/sync-guest` | Auth | Thông tin user, đổi mật khẩu, đồng bộ dữ liệu IndexedDB khách |
| **Admin** | `GET /api/admin/stats` | `ADMIN` | KPI, `total_library_labs`, `total_library_usage`, `lesson_library_usage`, `lab_library_usage`, `verified_library_assets`, `hidden_library_assets`, `estimated_tokens_saved`, `cache_stats`, `recent_events` |
| | `POST /api/admin/seed-demo` | `ADMIN` | Nạp/reset dữ liệu mẫu (`{ reset?: bool }`) và xóa cache |
| | `GET/POST /api/admin/users`, `POST /api/admin/users/bulk`, `PATCH/DELETE /api/admin/users/:id`, `POST .../reset-password` | `ADMIN` | Quản lý & import người dùng hàng loạt |
| | `GET/POST /api/admin/keys`, `DELETE /api/admin/keys/:id`, `POST .../test`, `POST .../reset` | `ADMIN` | Quản lý nóng Gemini API Key Pool |
| **Thư viện Lab & Bài giảng** | `GET /api/library/manifest?include_hidden=` | Public | Metadata nhẹ cho IndexedDB + WASM fuzzy search (`X-Cache: HIT\|MISS`) |
| | `GET /api/library?asset_type=&subject=&grade_level=&q=&verified=&sort=&include_hidden=` | Public | Danh sách học liệu có lọc & xếp hạng (`recommended` ưu tiên `is_verified`) |
| | `GET /api/library/match?q=&asset_type=&subject=&grade_level=&limit=` | Public | Khớp Reuse-First 0-token (`high >= 80` / `medium 50–79` / `low < 50`) |
| | `GET /api/library/:id` | Public | Chi tiết học liệu (`html_content` / `content_markdown`) theo `id` hoặc `slug` |
| | `POST /api/library/:id/upvote`, `POST /api/library/:id/flag` | Public/Auth | Bình chọn & báo lỗi (hỗ trợ `guest_session_id` / `X-Guest-Session-Id`) |
| | `POST /api/library`, `PATCH /api/library/:id`, `DELETE /api/library/:id` | `TEACHER` / `ADMIN` | Tạo, sửa (sanitize HTML/SVG server-side) & xóa học liệu |
| | `POST /api/library/:id/verify`, `POST /api/library/:id/hide` | `TEACHER` / `ADMIN` | Xác thực chuẩn kiến thức (`verified_by`) & Ẩn/Hiện học liệu |
| **Lớp học & Ngân hàng** | `GET/POST /api/classes`, `GET/PATCH/DELETE /api/classes/:id`, `POST /api/classes/join` | Auth / `TEACHER` | Quản lý lớp & mã `join_code` |
| | `DELETE /api/classes/:id/students/:student_id`, `POST .../reset-password` | `TEACHER` / `ADMIN` | Quản lý học sinh trong lớp (kiểm tra quyền sở hữu) |
| | `GET/POST /api/question-bank`, `PATCH/DELETE /api/question-bank/:id` | `TEACHER` / `ADMIN` | CRUD ngân hàng câu hỏi |
| **Đề thi & Chấm điểm** | `GET /api/public/featured-exams` | Public | Danh sách đề nổi bật (`TOAN11`, `LY11PRO`, `ENG2026`, `TIN2026`) |
| | `GET/POST /api/exams`, `GET/PATCH/DELETE /api/exams/:id`, `POST .../duplicate`, `POST .../parse-file`, `POST .../generate-ai` | `TEACHER` / `ADMIN` | CRUD, parse đề & sinh đề AI (Singleflight) |
| | `GET /api/public/exams/:share_code` | Public | Meta đề công khai đã ẩn đáp án (`X-Cache: HIT\|MISS`) |
| | `POST /api/public/exams/:share_code/start`, `POST .../submit` | Public/Auth | Tạo lượt làm bài, chấm server-side, đẩy audit/invalidate vào worker nền |
| | `GET /api/exams/:id/leaderboard`, `GET .../analytics`, `GET .../export-csv` | `TEACHER` / `ADMIN` | Bảng xếp hạng (`X-Cache: HIT\|MISS`), phân tích sâu, xuất CSV Excel-safe |
| | `GET /api/submissions/mine`, `POST /api/ai/explain-question` | Auth / Public | Lịch sử nộp bài & giải thích AI (Singleflight + cache) |
| **Học tập AI** | `POST /api/learning/extract-document`, `POST .../onboarding-diagnostic`, `POST .../diagnostic/:path_id/submit` | Public/Auth | Trích xuất tài liệu, chẩn đoán 5 phút & báo cáo 4 tầng |
| | `POST /api/learning/paths/:path_id/modules/:module_id/generate-lab`, `POST .../complete` | Public/Auth | Sinh Virtual Lab (Singleflight + cache DB) & hoàn thành Mini-Check |
| | `GET /api/learning/paths`, `GET/DELETE /api/learning/paths/:path_id` | Public/Auth | Quản lý lộ trình cá nhân (`user_id` / `guest_session_id`) |

> Endpoint `/api/*` không tồn tại luôn trả JSON `404`; mọi route giao diện SPA (`/learn`, `/library`, `/exam/TOAN11`, `/admin`...) đều được `ServeDir::fallback(ServeFile("index.html"))` trả `200 OK`.

---

## 8. Bảng biến môi trường

| Biến môi trường | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `PORT` | Không | `8080` | Cổng lắng nghe HTTP của backend Axum |
| `MONGODB_URI` | Có (để lưu dữ liệu) | — | Chuỗi kết nối MongoDB / MongoDB Atlas |
| `MONGODB_DB_NAME` | Không | Tự tách từ URI / `metalearn_ai` | Tên database MongoDB (tùy chọn) |
| `MONGODB_MIN_POOL_SIZE` | Không | `2` | Số kết nối tối thiểu trong MongoDB pool (`1..50`) |
| `MONGODB_MAX_POOL_SIZE` | Không | `20` | Số kết nối tối đa trong MongoDB pool (`min..200`) |
| `ENABLE_DEMO_LOGIN` | Không | `true` | Bật/tắt API & nút điền nhanh tài khoản Demo (đặt **`false`** khi production nghiêm ngặt) |
| `GEMINI_API_KEYS` | Khuyến nghị | *(trống)* | Danh sách Gemini API keys phân tách bằng `;` (vd `key1;key2;key3`) |
| `GEMINI_MODEL` | Không | `gemini-2.5-flash` | Tên model Gemini mặc định |
| `JWT_SECRET` | Có (production) | Ngẫu nhiên ephemeral | Khóa ký JWT (tối thiểu 16 ký tự; thiếu/ngắn thì sinh CSPRNG tạm) |
| `ADMIN_INIT_USERNAME` | Không | `admin` | Username Super Admin tự động seed nếu DB chưa có `ADMIN` |
| `ADMIN_INIT_PASSWORD` | Khuyến nghị | `Admin@123456` | Mật khẩu khởi tạo Super Admin (đổi ngay khi deploy!) |
| `CORS_ORIGIN` | Không | `*` | `*` hoặc danh sách origin phân tách bằng dấu phẩy `,` |
| `STATIC_DIR` | Không | `./static` (fallback `../frontend/dist`) | Thư mục chứa bản build frontend (Docker dùng `/app/static`) |
| `RUST_LOG` | Không | `info,metalearn_backend=info,tower_http=info` | Mức log `tracing-subscriber` |

---

## 9. Deploy lên Render trong 3 bước

### Bước 1: Chuẩn bị MongoDB Atlas & Gemini API Keys
1. Tạo cụm **MongoDB Atlas M0 (Free)** → **Network Access → Add IP Address → Allow Access From Anywhere (`0.0.0.0/0`)** vì IP outbound của Render thay đổi động.
2. Lấy URI `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/metalearn_ai?retryWrites=true&w=majority`.
3. Tạo 1 hoặc nhiều **Gemini API Keys** và ghép bằng dấu **chấm phẩy `;`**: `AIzaSyKey1;AIzaSyKey2;AIzaSyKey3`.

### Bước 2: Triển khai Blueprint từ `render.yaml`
1. Đẩy source code lên GitHub/GitLab (đảm bảo **không** commit `.env`).
2. Vào **Render Dashboard → New → Blueprint**, chọn repository vừa đẩy. Render tự dựng multi-stage Docker image (`Dockerfile` với `CARGO_BUILD_JOBS=2` và `--no-opt` chống OOM).
3. Điền các biến `sync: false`:
   - `MONGODB_URI`
   - `GEMINI_API_KEYS` (có thể quản lý nóng sau ở `/admin`)
   - `ADMIN_INIT_PASSWORD`
   - *(Tùy chọn bảo mật)* Đặt **`ENABLE_DEMO_LOGIN=false`** khi dùng thật cho trường học.
   *(Biến `JWT_SECRET` được Render tự sinh bằng `generateValue: true`; `MONGODB_MIN_POOL_SIZE=2` & `MONGODB_MAX_POOL_SIZE=20` đã cấu hình sẵn.)*

### Bước 3: Kiểm tra & giữ ấm dịch vụ Free (Keep-Alive)
1. Truy cập `https://<ten-service>.onrender.com/api/health` xác nhận `"status": "ok"`, `"db_connected": true`, `cache_stats`, `demo_login_enabled` và `gemini_pool`.
2. **Chống ngủ trên Render Free:** Tạo HTTP monitor miễn phí trên **UptimeRobot** (hoặc cron-job.org) ping `https://<ten-service>.onrender.com/api/health` mỗi **10–14 phút**.

---

## 10. Điểm nhấn bảo mật

- **Argon2 & JWT (HS256, 24h)**: Kiểm tra `is_active`, sinh khóa CSPRNG ngẫu nhiên nếu thiếu `JWT_SECRET`, phân quyền chặt `ADMIN`/`TEACHER`/`STUDENT` và kiểm tra quyền sở hữu (chống IDOR).
- **Bảo vệ nội dung hiển thị**: SVG bài học được sanitize bằng `DOMParser('image/svg+xml')` strict tag/attribute allowlist và hiển thị qua `<img src="data:image/svg+xml;...">`; toàn bộ Virtual Lab chạy trong `<iframe sandbox="allow-scripts">` (không cấp `allow-same-origin`).
- **Gemini Multi-Key Rotation & Anti-Prompt-Injection**: Che ~80% ký tự key, cooldown 60s khi gặp HTTP `429`/`503`, đánh dấu `DEAD` khi `403`, cô lập dữ liệu người dùng bằng `<UNTRUSTED_USER_INPUT>...</UNTRUSTED_USER_INPUT>`.
- **An toàn file, API & Container**: Giới hạn body `10MB`, kiểm tra magic bytes PDF/DOCX/ảnh, per-IP rate limiter, đề công khai ẩn hoàn toàn `correct_index`/`explanation`, CSV/XLSX vô hiệu hóa Formula Injection (`=`, `+`, `-`, `@`), và container runtime `debian:bookworm-slim` chạy user non-root `metalearn`.
