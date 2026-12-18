# MetaLearn AI

Nền tảng học tập cá nhân hóa và tổ chức thi trắc nghiệm trực tuyến (**Azota-Plus**) được thiết kế tối ưu cho **Render Free/Starter (<256MB RAM runtime)** với kiến trúc **Monorepo hiệu năng cao**: **Rust/WebAssembly** ở trình duyệt + **React 18 / Vite / TailwindCSS** + **Rust Axum / Tokio / MongoDB / Gemini Multi-Key Engine** ở backend.

---

## 1. Tổng quan tính năng

- **Học tập cá nhân hóa bằng AI**:
  - Tải tài liệu học tập (`.pdf`, `.docx`, `.txt`, ảnh `.png`/`.jpg`/`.webp`), trích xuất nội dung cục bộ bằng Rust (`lopdf`, `zip` + `quick-xml`) hoặc OCR/multimodal Gemini.
  - **Bài kiểm tra chẩn đoán 5 phút** (8–10 câu phân tầng, đo thời gian làm từng câu để phát hiện **đoán mò** `< 3000ms` ở câu trung bình/khó hoặc `< 1500ms` ở mọi câu).
  - **Báo cáo chẩn đoán 4 tầng**: Kiến thức nền (đã vững), Lỗ hổng kiến thức, Hiểu nhầm (*misconceptions* theo từng phương án nhiễu), và Cảnh báo đoán mò.
  - **Lộ trình học theo Module** kết hợp KaTeX, sơ đồ SVG/Mermaid, **Mini-Check** mở khóa bài tiếp theo và **Phòng thí nghiệm ảo tương tác (Virtual Lab)** được cache trong MongoDB (fallback về bộ template HTML5 Canvas/SVG chuẩn khi Key Pool rỗng hoặc cạn quota).
- **Nền tảng thi trực tuyến Azota-Plus**:
  - Tạo đề 3 cách: **AI Generator**, **Tải file đề** (parse trực tiếp trên trình duyệt qua **Rust/WASM** với fallback backend), và **Trình soạn thảo thủ công** có live preview KaTeX.
  - Quản lý lớp học, mã tham gia 6 ký tự (`join_code`), ngân hàng câu hỏi, chia sẻ đề thi qua mã 6 ký tự (`share_code`) & **QR Code**.
  - Phòng thi công khai không bắt buộc đăng nhập (nếu đề không bật `require_login`): đồng bộ đồng hồ server, đảo thứ tự câu/đáp án riêng cho từng thí sinh, tự động lưu nháp trên IndexedDB/localStorage, chống gian lận chuyển tab (`visibilitychange` / `fullscreenchange`), chấm điểm server-side.
  - Bảng xếp hạng, **Biểu đồ phân bố điểm (Histogram)**, **Item Analysis** (câu sai nhiều nhất, phương án nhiễu phổ biến), giải thích câu hỏi bằng AI và xuất **CSV chuẩn Excel (UTF-8 BOM, chống CSV Formula Injection)**.
- **Chế độ Khách (Local-First)**: Học và lưu nháp ngoại tuyến qua **IndexedDB**, đồng bộ toàn bộ lên MongoDB khi đăng ký/đăng nhập (`POST /api/auth/sync-guest`).
- **Trang Quản trị (Admin)**: Theo dõi KPI hệ thống, quản lý người dùng (tạo hàng loạt từ CSV/Excel), và **Live Monitor Gemini API Key Pool** (thêm/xóa nóng, kiểm tra kết nối từng key, reset cooldown).

---

## 2. Kiến trúc hệ thống

```mermaid
flowchart LR
    U["Người dùng (Trình duyệt / Mobile)"]
    FE["Frontend SPA\nReact 18 + Vite + TailwindCSS\nKaTeX / Recharts / Mermaid"]
    WASM["wasm-core (Rust -> WASM)\nParse đề / Chấm nháp / Thống kê\nNén văn bản / CSV / Guess Detect"]
    IDB["IndexedDB\n(Guest Mode & Auto-save nháp)"]
    LAB["Virtual Lab Iframe\n(sandbox='allow-scripts')"]
    BE["Backend API (Rust / Axum + Tokio)\nPhục vụ REST /api/* & SPA /app/static\nRate Limit + Argon2 + JWT"]
    DB["MongoDB Atlas\n(rustls-tls, pool max=10)"]
    POOL["Gemini Multi-Key Pool\nRound-Robin + Cooldown 60s\nAuto-Failover & Fallback Templates"]
    GM["Google Gemini API"]

    U --> FE
    FE --> WASM
    FE --> IDB
    FE --> LAB
    FE -->|"/api/* (REST JSON)"| BE
    BE --> DB
    BE --> POOL
    POOL --> GM
```

---

## 3. Cấu trúc Monorepo

```text
metalearn-ai/
├── wasm-core/          # Crate Rust biên dịch ra WebAssembly (wasm-pack -> wasm-core/pkg/)
│   ├── Cargo.toml
│   └── src/
├── backend-rs/         # Rust Axum + Tokio + MongoDB + Gemini Multi-Key Engine (rustls, không cần OpenSSL)
│   ├── Cargo.toml
│   └── src/
│       ├── main.rs     # Router, Middleware (Rate Limit, CORS, Compression, SPA fallback)
│       ├── config.rs   # Đọc biến môi trường & fallback an toàn
│       ├── db.rs       # Kết nối MongoDB, tạo index, auto-seed Super Admin
│       ├── auth.rs     # Argon2 + JWT (24h) + Axum extractors
│       ├── gemini.rs   # Thread-safe Multi-Key Rotation Engine + Anti-Prompt-Injection
│       ├── labs.rs     # Curated HTML5 Canvas/SVG Virtual Lab fallback templates + sanitizer
│       ├── extract.rs  # Trích xuất PDF/DOCX/TXT cục bộ (magic-byte check, max 10MB)
│       └── routes/     # health, auth, admin, teacher, exams, learning
├── frontend/           # React 18 + TypeScript + Vite + TailwindCSS
│   ├── scripts/sync-wasm.mjs  # Tự động đồng bộ ../wasm-core/pkg -> src/wasm-pkg khi dev/build
│   ├── package.json
│   └── src/
├── Dockerfile          # Multi-stage build (wasm-builder -> frontend-builder -> backend-builder -> debian-slim)
├── render.yaml         # Render Blueprint triển khai 1-click
├── .env.example        # Mẫu biến môi trường local
├── .dockerignore
├── .gitignore
└── README.md
```

---

## 4. Hướng dẫn chạy Local Development

### Yêu cầu môi trường
- **Rust** (`rustup`), target `wasm32-unknown-unknown` và **`wasm-pack`** (`>= 0.13`, khuyến nghị `0.15.1`)
- **Node.js** `>= 20` và `npm`
- (Khuyến nghị) **MongoDB** local hoặc URI **MongoDB Atlas** miễn phí (nếu chưa cấu hình, backend vẫn khởi động và trả `db_connected: false` ở `/api/health`)

### Bước 1: Tạo file `.env` ở thư mục gốc (hoặc trong `backend-rs/`)
```bash
cp .env.example .env
```
Sau đó điền `MONGODB_URI`, `GEMINI_API_KEYS` (tùy chọn), `JWT_SECRET`, và `ADMIN_INIT_PASSWORD`.

### Bước 2: Build Rust WebAssembly (`wasm-core`)
```bash
cd wasm-core
cargo test
wasm-pack build --target web --out-dir pkg --release
```
*(Nếu máy chưa có `wasm-opt` hoặc không muốn tải thêm, thêm cờ `--no-opt`.)*

### Bước 3: Chạy Rust Backend (`backend-rs`)
```bash
cd backend-rs
cargo test
cargo run --release
```
Backend lắng nghe mặc định tại `http://localhost:8080` và kiểm tra sức khỏe ở `http://localhost:8080/api/health`.

### Bước 4: Chạy React Frontend (`frontend`)
```bash
cd frontend
npm install
npm run dev
```
Script `predev` (`scripts/sync-wasm.mjs`) sẽ tự sao chép `../wasm-core/pkg` vào `src/wasm-pkg/` nếu có; nếu chưa build WASM, frontend vẫn chạy mượt bằng bộ **TypeScript fallback engine**. Vite proxy toàn bộ request `/api/*` sang `http://localhost:8080`.

---

## 5. Tổng quan API (`backend-rs`)

| Nhóm | Method & Endpoint | Quyền | Chức năng |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | Trạng thái server, uptime, `db_connected`, tình trạng `gemini_pool` |
| **Auth** | `POST /api/auth/register` | Public | Đăng ký tài khoản (ép vai trò `STUDENT`) |
| | `POST /api/auth/login` | Public | Đăng nhập, trả JWT (hết hạn 24h) |
| | `GET /api/auth/me` | Auth | Thông tin user hiện tại |
| | `POST /api/auth/change-password` | Auth | Đổi mật khẩu |
| | `POST /api/auth/sync-guest` | Auth | Nhập `learning_paths` & `local_submissions` từ IndexedDB khách |
| **Admin** | `GET /api/admin/stats` | `ADMIN` | Thống kê tổng quan hệ thống |
| | `GET/POST /api/admin/users`, `POST /api/admin/users/bulk` | `ADMIN` | Danh sách, tạo mới & import hàng loạt người dùng |
| | `PATCH/DELETE /api/admin/users/:id`, `POST /api/admin/users/:id/reset-password` | `ADMIN` | Khóa/mở khóa, sửa, xóa, đặt lại mật khẩu |
| | `GET/POST /api/admin/keys`, `DELETE /api/admin/keys/:id` | `ADMIN` | Quản lý nóng Gemini API Key Pool |
| | `POST /api/admin/keys/:id/test`, `POST /api/admin/keys/:id/reset` | `ADMIN` | Kiểm tra key & reset trạng thái cooldown/dead |
| **Lớp học & Ngân hàng** | `GET/POST /api/classes`, `GET/PATCH/DELETE /api/classes/:id` | Auth / `TEACHER` | Quản lý lớp học & mã `join_code` |
| | `POST /api/classes/join` | Auth | Học sinh tham gia lớp bằng `join_code` |
| | `DELETE /api/classes/:id/students/:student_id`, `POST .../reset-password` | `TEACHER` / `ADMIN` | Quản lý học sinh trong lớp (có kiểm tra quyền sở hữu) |
| | `GET/POST /api/question-bank`, `PATCH/DELETE /api/question-bank/:id` | `TEACHER` / `ADMIN` | CRUD ngân hàng câu hỏi |
| **Đề thi & Chấm điểm** | `GET/POST /api/exams`, `GET/PATCH/DELETE /api/exams/:id`, `POST /api/exams/:id/duplicate` | `TEACHER` / `ADMIN` | CRUD & nhân bản đề thi |
| | `POST /api/exams/parse-file`, `POST /api/exams/generate-ai` | `TEACHER` / `ADMIN` | Parse đề từ PDF/DOCX/TXT hoặc tạo đề bằng AI |
| | `GET /api/public/exams/:share_code` | Public | Lấy thông tin đề công khai (đã ẩn `correct_index` & `explanation`) |
| | `POST /api/public/exams/:share_code/start` | Public/Auth | Tạo lượt làm bài có đồng hồ server & đảo câu/đáp án |
| | `POST /api/public/exams/:share_code/submit` | Public/Auth | Nộp bài, kiểm tra quá giờ, chấm điểm & lưu `tab_switch_count` |
| | `GET /api/exams/:id/leaderboard`, `GET /api/exams/:id/analytics`, `GET /api/exams/:id/export-csv` | `TEACHER` / `ADMIN` | Bảng xếp hạng, thống kê sâu & xuất CSV Excel-safe |
| | `GET /api/submissions/mine`, `POST /api/ai/explain-question` | Auth / Public | Lịch sử làm bài cá nhân & hỏi AI giải thích câu hỏi |
| **Học tập AI** | `POST /api/learning/extract-document` | Public/Auth | Trích xuất văn bản tài liệu học tập (tối đa 10MB) |
| | `POST /api/learning/onboarding-diagnostic` | Public/Auth | Tạo bài chẩn đoán 5 phút (không lộ đáp án đúng) |
| | `POST /api/learning/diagnostic/:path_id/submit` | Public/Auth | Chấm, phát hiện đoán mò, xuất báo cáo 4 tầng & lộ trình |
| | `POST /api/learning/paths/:path_id/modules/:module_id/generate-lab` | Public/Auth | Sinh & cache Virtual Lab tương tác |
| | `POST /api/learning/paths/:path_id/modules/:module_id/complete` | Public/Auth | Hoàn thành Mini-Check & mở khóa module kế tiếp |
| | `GET /api/learning/paths`, `GET/DELETE /api/learning/paths/:path_id` | Public/Auth | Danh sách, xem chi tiết, xóa lộ trình (theo `user_id` hoặc `guest_session_id`) |

> **Lưu ý:** Các endpoint `/api/learning/*` chấp nhận `guest_session_id` qua JSON body, query `?guest_session_id=...`, hoặc header `X-Guest-Session-Id`. Mọi endpoint `/api/*` không tồn tại đều trả JSON `404` thay vì `index.html`.

---

## 6. Bảng biến môi trường

| Biến môi trường | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `PORT` | Không | `8080` | Cổng lắng nghe HTTP của backend Axum |
| `MONGODB_URI` | Có (để lưu dữ liệu) | — | Chuỗi kết nối MongoDB / MongoDB Atlas |
| `MONGODB_DB_NAME` | Không | Tự tách từ URI / `metalearn_ai` | Tên database MongoDB (tùy chọn) |
| `GEMINI_API_KEYS` | Khuyến nghị | *(trống)* | Danh sách Gemini API keys phân tách bằng dấu `;` (vd `key1;key2;key3`) |
| `GEMINI_MODEL` | Không | `gemini-2.5-flash` | Tên model Gemini mặc định |
| `JWT_SECRET` | Có (production) | Ngẫu nhiên ephemeral | Khóa ký JWT (tối thiểu 16 ký tự; nếu thiếu/ngắn server sinh CSPRNG tạm khi khởi động) |
| `ADMIN_INIT_USERNAME` | Không | `admin` | Tên đăng nhập Super Admin tự động seed nếu DB chưa có `ADMIN` |
| `ADMIN_INIT_PASSWORD` | Khuyến nghị | `Admin@123456` | Mật khẩu khởi tạo Super Admin (hãy đổi ngay khi deploy production!) |
| `CORS_ORIGIN` | Không | `*` | `*` hoặc danh sách origin phân tách bằng dấu phẩy `,` |
| `STATIC_DIR` | Không | `./static` (fallback `../frontend/dist`) | Thư mục chứa bản build frontend static (Docker dùng `/app/static`) |
| `RUST_LOG` | Không | `info,metalearn_backend=info,tower_http=info` | Mức log của `tracing-subscriber` |

---

## 7. Deploy lên Render trong 3 bước

### Bước 1: Chuẩn bị MongoDB Atlas & Gemini API Keys
1. Tạo cụm **MongoDB Atlas M0 (Free)**, vào **Network Access → Add IP Address → Allow Access From Anywhere (`0.0.0.0/0`)** để Render có thể kết nối (IP outbound của Render thay đổi động).
2. Lấy chuỗi kết nối dạng `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/metalearn_ai?retryWrites=true&w=majority`.
3. Tạo 1 hoặc nhiều **Gemini API Keys** từ Google AI Studio và ghép bằng dấu **chấm phẩy `;`**: `AIzaSyKey1;AIzaSyKey2;AIzaSyKey3`.

### Bước 2: Tạo Blueprint từ `render.yaml`
1. Đẩy source code lên GitHub/GitLab repository của bạn (đảm bảo **không** commit `.env`).
2. Vào **Render Dashboard → New → Blueprint**, chọn repository vừa đẩy. Render sẽ tự đọc `render.yaml`, dựng multi-stage Docker image (`Dockerfile`) với `CARGO_BUILD_JOBS=2` và cờ `--no-opt` để không bị OOM trong quá trình build.
3. Khi Render yêu cầu nhập các biến `sync: false`, điền:
   - `MONGODB_URI`: chuỗi kết nối MongoDB Atlas ở Bước 1.
   - `GEMINI_API_KEYS`: chuỗi các key nối bằng dấu `;` (có thể thêm/xóa sau trong trang `/admin`).
   - `ADMIN_INIT_PASSWORD`: mật khẩu mạnh cho tài khoản Super Admin (`admin`).
   *(Biến `JWT_SECRET` được Render tự sinh an toàn bằng `generateValue: true`.)*

### Bước 3: Kiểm tra & giữ ấm dịch vụ Free (Keep-Alive)
1. Sau khi deploy xanh, truy cập `https://<ten-service>.onrender.com/api/health` để xác nhận `"status": "ok"`, `"db_connected": true` và số key `healthy` trong `gemini_pool`.
2. **Mẹo chống ngủ trên gói Render Free:** Đăng ký miễn phí **UptimeRobot** (hoặc cron-job.org), tạo HTTP monitor ping `https://<ten-service>.onrender.com/api/health` mỗi **10–14 phút** để server không bị sleep sau 15 phút không có traffic.

---

## 8. Điểm nhấn bảo mật

- **Băm mật khẩu & xác thực**: Sử dụng **Argon2** cho toàn bộ mật khẩu và **JWT (HS256, 24h)** kèm kiểm tra `is_active`, từ chối ngay tài khoản đã bị khóa. Nếu quên `JWT_SECRET`, server tạo khóa ngẫu nhiên bằng CSPRNG thay vì dùng secret yếu cố định.
- **Phân quyền & chống IDOR**: Kiểm tra vai trò (`ADMIN` / `TEACHER` / `STUDENT`) và quyền sở hữu trên mọi lớp học, đề thi, câu hỏi, bài nộp và lộ trình học (`user_id` hoặc `guest_session_id`). Endpoint công khai `/api/public/exams/:share_code` loại bỏ hoàn toàn `correct_index` và `explanation`.
- **Multi-Key Rotation & Failover**: `GeminiPool` thread-safe tự chuyển vòng Round-Robin, che ~80% ký tự key trên UI quản trị, tự đưa key gặp HTTP `429`/`503` vào trạng thái `COOLDOWN` (60 giây tự phục hồi) và đánh dấu `DEAD` khi gặp `403`, tự động thử key lành mạnh kế tiếp mà không gián đoạn người dùng.
- **Chống Prompt Injection**: Mọi đầu vào người dùng gửi tới Gemini đều được cô lập trong delimiter `<UNTRUSTED_USER_INPUT>...</UNTRUSTED_USER_INPUT>` kết hợp System Prompt cưỡng chế ngữ cảnh giáo dục và schema JSON chặt chẽ.
- **Cô lập Virtual Lab HTML**: Render mô phỏng thí nghiệm trong `<iframe sandbox="allow-scripts">` (tuyệt đối không cấp `allow-same-origin`) kết hợp sanitize loại bỏ script src ngoài ở backend.
- **An toàn file & dữ liệu xuất**: Giới hạn upload `10MB` qua Axum `DefaultBodyLimit`, kiểm tra **magic bytes** cho PDF/DOCX/PNG/JPEG/WEBP, per-IP rate limiter bảo vệ endpoint nhạy cảm, và vô hiệu hóa **CSV Formula Injection** (chặn tiền tố `=`, `+`, `-`, `@`) khi xuất điểm Excel.
- **Container tối giản non-root**: Image runtime `debian:bookworm-slim` chỉ cài `ca-certificates` và `curl`, chạy dưới user không đặc quyền `metalearn`.
