# Build stage for Core
FROM rust:1.88-bookworm AS core-builder
WORKDIR /app/core
COPY core/Cargo.toml core/Cargo.lock ./
COPY core/src ./src
COPY core/migrations ./migrations
COPY crates /app/crates
COPY wit /app/wit
COPY plugins /app/plugins
COPY themes/default/theme.json /app/themes/default/theme.json
COPY themes/dark-theme/theme.json /app/themes/dark-theme/theme.json
RUN cargo build --release --locked

# Build the WebAssembly components. Generated .wasm files are intentionally not
# committed, so a release image must produce them from the source checkout.
FROM rust:1.88-bookworm AS plugin-builder
RUN cargo install cargo-component --version 0.21.1 --locked \
    && rustup target add wasm32-wasip2
WORKDIR /app
COPY plugins ./plugins
COPY crates ./crates
COPY wit ./wit
RUN set -eux; \
    for manifest in plugins/*/plugin.json; do \
      plugin_dir="$(dirname "$manifest")"; \
      [ -f "$plugin_dir/Cargo.toml" ] || continue; \
      cargo component build --manifest-path "$plugin_dir/Cargo.toml" --target wasm32-wasip2 --release --target-dir /app/plugin-target; \
      wasm_file="$(sed -n 's/.*"wasm"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$manifest")"; \
      lib_name="$(sed -n '/^\[lib\]/,/^\[/s/^name[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$plugin_dir/Cargo.toml")"; \
      if [ -z "$lib_name" ]; then \
        lib_name="$(sed -n '/^\[package\]/,/^\[/s/^name[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$plugin_dir/Cargo.toml" | tr '-' '_')"; \
      fi; \
      test -n "$lib_name"; \
      cp "/app/plugin-target/wasm32-wasip1/release/$lib_name.wasm" "$plugin_dir/$wasm_file"; \
    done

# Build stage for Builder
FROM node:22-bookworm AS builder-builder
WORKDIR /app/builder
RUN npm install --global pnpm@10.33.2
COPY builder/package.json builder/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY builder ./
# TypeScript checks tests that import plugin and theme fixtures.
COPY plugins /app/plugins
COPY themes /app/themes
RUN pnpm run build

# Build the reusable documentation starter from canonical repository guides.
FROM python:3.12-slim-bookworm AS docs-builder
WORKDIR /app
COPY documentation/requirements.txt ./documentation/requirements.txt
RUN pip install --no-cache-dir -r documentation/requirements.txt
COPY documentation ./documentation
COPY docs ./docs
COPY plugins ./plugins
COPY wit ./wit
COPY README.md CONTRIBUTING.md SECURITY.md AGENTS.md ./
COPY scripts/build-docs-site.py ./scripts/build-docs-site.py
RUN python3 scripts/build-docs-site.py --output /app/docs-site

# Runtime stage
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y \
    ca-certificates \
    imagemagick \
    bubblewrap \
    util-linux \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy Core binary
COPY --from=core-builder /app/core/target/release/benri-core /app/benri-core

# Copy Builder static files
COPY --from=builder-builder /app/builder/dist /app/builder/dist

# Copy plugins
COPY --from=plugin-builder /app/plugins /app/plugins
COPY themes /app/themes
COPY --from=docs-builder /app/docs-site /app/documentation/site
COPY LICENSE THIRD_PARTY_NOTICES.md /app/
COPY licenses /app/licenses

# Create directories
RUN mkdir -p /app/uploads

ENV CMS_ADMIN_DIR=/app/builder/dist \
    CMS_PLUGINS_DIR=/app/plugins \
    CMS_THEMES_DIR=/app/themes \
    CMS_UPLOADS_DIR=/app/uploads

EXPOSE 8080

CMD ["./benri-core"]
