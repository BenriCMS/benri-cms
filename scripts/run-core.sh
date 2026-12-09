#!/usr/bin/env bash
set -euo pipefail

CMS_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$CMS_ROOT"

if [[ "${1:-}" == "--website" ]]; then
    shift
    exec python3 "$CMS_ROOT/scripts/run-website.py" "$@"
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
    # Match docker-compose.local.yml, including values loaded from .env.
    compose=(docker compose -f docker-compose.local.yml -f docker-compose.dev.yml)
    config="$("${compose[@]}" config --format json)"
    DATABASE_URL="$(printf '%s' "$config" | node -e '
        let input = "";
        process.stdin.on("data", chunk => input += chunk);
        process.stdin.on("end", () => {
            const service = JSON.parse(input).services.postgres;
            const env = service.environment;
            const port = service.ports.find(port => Number(port.target) === 5432).published;
            process.stdout.write(`postgres://cms:${encodeURIComponent(env.POSTGRES_PASSWORD)}@127.0.0.1:${port}/cms`);
        });
    ')"
    if docker_error="$(docker info 2>&1)"; then
        "${compose[@]}" up -d --wait postgres
    elif [[ "$docker_error" == *"permission denied"* && "$docker_error" == *"docker.sock"* ]]; then
        if ! command -v sudo >/dev/null 2>&1; then
            echo "Docker socket access denied. Ask your administrator for Docker access, or set DATABASE_URL to an existing database." >&2
            exit 1
        fi
        echo "Docker socket access denied. Using sudo for PostgreSQL startup only (Core stays under your user)." >&2
        sudo -v
        # Resolve configuration before sudo so .env and exported overrides agree
        # with DATABASE_URL. Pass it through stdin, never command-line arguments.
        printf '%s' "$config" | sudo docker compose --project-directory "$CMS_ROOT" -f - up -d --wait postgres
    else
        printf '%s\n' "$docker_error" >&2
        exit 1
    fi
    unset config docker_error
fi

export DATABASE_URL
export CMS_PLUGINS_DIR="${CMS_PLUGINS_DIR:-$CMS_ROOT/plugins}"
cd "$CMS_ROOT/core"
exec cargo run "$@"
