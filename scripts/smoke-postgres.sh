#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to an isolated PostgreSQL database}"

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
port="${CMS_SMOKE_PORT:-18082}"
base_url="http://127.0.0.1:${port}"
setup_token="smoke-test-setup-token-1234567890abcdef"
cookie_file="$(mktemp)"
response_file="$(mktemp)"
log_file="$(mktemp)"
uploads_dir="$(mktemp -d)"
server_pid=""

cleanup() {
  if [[ -n "$server_pid" ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -f "$cookie_file" "$response_file" "$log_file"
  rm -rf "$uploads_dir"
}
trap cleanup EXIT

cd "$repo_dir/core"
cargo build
cargo run -- postgres-migrate

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
  TRUNCATE audit_log, password_recoveries, login_attempts, user_invitations,
    sessions, users, settings, plugin_records, plugin_tables, collection_items,
    collections, plugins, pages RESTART IDENTITY CASCADE
"

start_server() {
  CMS_PORT="$port" \
  CMS_SETUP_TOKEN="$setup_token" \
  CMS_PLUGINS_DIR="$repo_dir/plugins" \
  CMS_THEMES_DIR="$repo_dir/themes" \
  CMS_UPLOADS_DIR="$uploads_dir" \
  target/debug/benri-core >"$log_file" 2>&1 &
  server_pid="$!"
  for _ in $(seq 1 60); do
    if curl --fail --silent "$base_url/api/health/ready" >/dev/null; then
      return
    fi
    sleep 0.5
  done
  cat "$log_file"
  return 1
}

stop_server() {
  kill "$server_pid"
  wait "$server_pid" 2>/dev/null || true
  server_pid=""
}

start_server
curl --fail --silent --cookie-jar "$cookie_file" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@example.test\",\"password\":\"SmokeTestPassword!123\",\"setup_token\":\"$setup_token\"}" \
  "$base_url/api/auth/setup" >"$response_file"
csrf_token="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["csrf_token"])' "$response_file")"

curl --fail --silent --cookie "$cookie_file" \
  -H "X-CSRF-Token: $csrf_token" \
  -H "Content-Type: application/json" \
  -d '{"id":"smoke-page","path":"/smoke","layout":{"root":{"type":"container","id":"root","flex":{"display":"flex","flexDirection":"column","justifyContent":"flex-start","alignItems":"stretch","flexWrap":"nowrap"},"children":[]}}}' \
  "$base_url/api/pages" >/dev/null
curl --fail --silent --cookie "$cookie_file" \
  --output "$response_file" \
  "$base_url/api/pages/smoke-page"
grep -q '"id":"smoke-page"' "$response_file"
curl --fail --silent --output "$response_file" "$base_url/smoke"
grep -q '<!DOCTYPE html>' "$response_file"

stop_server
start_server
curl --fail --silent --cookie-jar "$cookie_file" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.test","password":"SmokeTestPassword!123"}' \
  "$base_url/api/auth/login" >/dev/null
curl --fail --silent --cookie "$cookie_file" \
  --output "$response_file" \
  "$base_url/api/pages/smoke-page"
grep -q '"id":"smoke-page"' "$response_file"
curl --fail --silent --output "$response_file" "$base_url/api/health/ready"
grep -q '"ready"' "$response_file"

echo "PostgreSQL HTTP and restart smoke test passed."
