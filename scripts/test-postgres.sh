#!/usr/bin/env bash
set -euo pipefail

: "${CMS_TEST_POSTGRES_URL:?Set CMS_TEST_POSTGRES_URL to an isolated PostgreSQL database}"

cd "$(dirname "$0")/../core"

# Include repository, starter initialization and application startup contracts.
# Serial execution keeps fixtures that truncate tables from overlapping.
cargo test --locked postgres_ -- --ignored --test-threads=1
