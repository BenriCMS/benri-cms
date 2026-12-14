#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
with_postgres=false
with_wasm=false
cargo_args=()
for argument in "$@"; do
  case "$argument" in
    --with-postgres) with_postgres=true ;;
    --with-wasm) with_wasm=true ;;
    *) cargo_args+=("$argument") ;;
  esac
done
if ! cargo llvm-cov --version >/dev/null 2>&1; then
  echo 'Install coverage tooling: rustup component add llvm-tools-preview --toolchain 1.88.0' >&2
  echo 'Then run: cargo install cargo-llvm-cov --version 0.9.4 --locked' >&2
  exit 1
fi
if "$with_postgres"; then
  : "${CMS_TEST_POSTGRES_URL:?Set CMS_TEST_POSTGRES_URL to a disposable database; contracts truncate its tables}"
fi

manifest=core/Cargo.toml
# Test modules live in separate files. Never exclude application handlers,
# startup, PostgreSQL repositories or native renderers from the report.
ignore='(^|/)([^/]*_tests|tests|test_support)\.rs$'
cargo llvm-cov clean --manifest-path "$manifest" --workspace "${cargo_args[@]}"
cargo llvm-cov test --manifest-path "$manifest" --locked --bin benri-core \
  --no-report "${cargo_args[@]}"
# --no-report accumulates profiles; do not combine it with --no-clean.
if "$with_postgres"; then
  cargo llvm-cov test --manifest-path "$manifest" --locked --bin benri-core \
    --no-report "${cargo_args[@]}" postgres_ -- --ignored --test-threads=1
fi
if "$with_wasm"; then
  cargo llvm-cov test --manifest-path "$manifest" --locked --bin benri-core \
    --no-report "${cargo_args[@]}" builtin_tests -- --ignored
fi
mkdir -p core/coverage
cargo llvm-cov report --manifest-path "$manifest" --ignore-filename-regex "$ignore" \
  --json --summary-only --output-path core/coverage/summary.json
cargo llvm-cov report --manifest-path "$manifest" --ignore-filename-regex "$ignore" \
  --html --output-dir core/coverage --fail-under-lines 85
