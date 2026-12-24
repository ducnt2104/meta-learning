# ==============================================================================
# MetaLearn AI v2.0 Production Ultra — Multi-stage Dockerfile
# © 2026 MetaLearn AI — Phát triển bởi Đội ngũ DNT. Bảo lưu mọi quyền.
# Stage 1: Build Rust -> WebAssembly (wasm-core)
# Stage 2: Build React + Vite + TailwindCSS + Three.js (lazy chunk) frontend
# Stage 3: Build Rust Axum backend (calamine, lettre rustls, ws — zero OpenSSL)
# Stage 4: Minimal Debian bookworm-slim non-root runtime (<256MB RAM)
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: wasm-builder
# ------------------------------------------------------------------------------
FROM rust:1-slim-bookworm AS wasm-builder

ARG WASM_PACK_VERSION=v0.15.1
ENV CARGO_BUILD_JOBS=2

WORKDIR /app/wasm-core

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && rustup target add wasm32-unknown-unknown \
    && case "$(uname -m)" in \
         x86_64)  WP_ARCH="x86_64-unknown-linux-musl" ;; \
         aarch64) WP_ARCH="aarch64-unknown-linux-musl" ;; \
         *) echo "Unsupported architecture: $(uname -m)" && exit 1 ;; \
       esac \
    && curl -fsSL "https://github.com/wasm-bindgen/wasm-pack/releases/download/${WASM_PACK_VERSION}/wasm-pack-${WASM_PACK_VERSION}-${WP_ARCH}.tar.gz" -o /tmp/wasm-pack.tar.gz \
    && tar -xzf /tmp/wasm-pack.tar.gz -C /tmp \
    && install -m 0755 "/tmp/wasm-pack-${WASM_PACK_VERSION}-${WP_ARCH}/wasm-pack" /usr/local/bin/wasm-pack \
    && rm -rf /tmp/wasm-pack.tar.gz "/tmp/wasm-pack-${WASM_PACK_VERSION}-${WP_ARCH}" \
    && wasm-pack --version

# Cache WASM dependencies first
COPY wasm-core/Cargo.toml wasm-core/Cargo.lock* ./
RUN mkdir -p src \
    && echo "pub fn _cache_deps() {}" > src/lib.rs \
    && cargo build --release --target wasm32-unknown-unknown --lib \
    && rm -rf src

# Build real WASM bundle (--no-opt prevents wasm-opt download & OOM on Render Free)
COPY wasm-core/src ./src
RUN touch src/lib.rs \
    && wasm-pack build --target web --out-dir pkg --release --no-opt

# ------------------------------------------------------------------------------
# Stage 2: frontend-builder
# ------------------------------------------------------------------------------
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend
ENV NODE_OPTIONS="--max-old-space-size=2048"

COPY frontend/package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY frontend/ ./
# Inject compiled Rust WASM package where src/lib/wasm.ts imports it
COPY --from=wasm-builder /app/wasm-core/pkg ./src/wasm-pkg

RUN npm run build

# ------------------------------------------------------------------------------
# Stage 3: backend-builder
# ------------------------------------------------------------------------------
FROM rust:1-slim-bookworm AS backend-builder

ENV CARGO_BUILD_JOBS=2

WORKDIR /app/backend-rs

# Pure rustls everywhere (lettre, reqwest, mongodb) — zero OpenSSL dev libs needed
RUN apt-get update \
    && apt-get install -y --no-install-recommends pkg-config ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Cache backend Rust dependencies first (including calamine, lettre, dashmap, axum/ws)
COPY backend-rs/Cargo.toml backend-rs/Cargo.lock* ./
RUN mkdir -p src \
    && echo "fn main() {}" > src/main.rs \
    && cargo build --release \
    && rm -rf src

# Build real backend binary and strip symbols for minimal runtime footprint
COPY backend-rs/src ./src
RUN touch src/main.rs \
    && cargo build --release \
    && (strip target/release/metalearn-backend || true)

# ------------------------------------------------------------------------------
# Stage 4: runtime (debian:bookworm-slim, non-root, persistent /app/media)
# ------------------------------------------------------------------------------
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system metalearn \
    && useradd --system --gid metalearn --home-dir /app --shell /usr/sbin/nologin metalearn \
    && mkdir -p /app/static /app/media \
    && chown -R metalearn:metalearn /app

WORKDIR /app

COPY --from=backend-builder --chown=metalearn:metalearn /app/backend-rs/target/release/metalearn-backend /app/metalearn-backend
COPY --from=frontend-builder --chown=metalearn:metalearn /app/frontend/dist /app/static

USER metalearn

ENV PORT=8080 \
    STATIC_DIR=/app/static \
    MEDIA_STORAGE_DIR=/app/media \
    RUST_LOG=info

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/healthz" || exit 1

CMD ["/app/metalearn-backend"]
