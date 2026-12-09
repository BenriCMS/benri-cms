#!/usr/bin/env bash
set -euo pipefail

: "${CMS_TEST_POSTGRES_URL:?Set CMS_TEST_POSTGRES_URL to an isolated PostgreSQL database}"

cd "$(dirname "$0")/../core"

for contract in \
  postgres_security_contract \
  postgres_content_contract \
  postgres_plugin_contract \
  postgres_settings_contract
do
  cargo test "$contract" -- --ignored --test-threads=1
done
