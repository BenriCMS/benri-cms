#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ $# != 1 || ! $1 =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ || $1 != *.* || $1 == *..* ]]; then
  echo "Usage: ./install.sh cms.example.com (a hostname, without https:// or a path)" >&2
  exit 1
fi
domain=$1
if [[ $(uname -m) != x86_64 ]]; then
  echo "This release requires an Intel/AMD 64-bit Linux server." >&2
  exit 1
fi
docker info >/dev/null
docker compose version >/dev/null
if [[ ! -f image.tar.gz || ! -f image.tar.gz.sha256 || ! -f IMAGE_ID ]]; then
  echo "Image is missing. Run ./build-image.sh on a Docker build machine first." >&2
  exit 1
fi
sha256sum --check image.tar.gz.sha256
docker image load --input image.tar.gz
image=$(cat IMAGE)
[[ $(docker image inspect "$image" --format '{{.Id}}') == "$(cat IMAGE_ID)" ]] || {
  echo "Loaded image does not match IMAGE_ID." >&2
  exit 1
}
if [[ ! -e .env ]]; then
  umask 077
  # Hexadecimal secrets are safe in both Compose and a PostgreSQL URL.
  password=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
  token=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
  printf 'CMS_IMAGE=%s\nCMS_DOMAIN=%s\nPOSTGRES_PASSWORD=%s\nCMS_SETUP_TOKEN=%s\n' \
    "$image" "$domain" "$password" "$token" > .env
else
  # Never regenerate secrets for existing database volumes.
  if ! grep -Fxq "CMS_DOMAIN=$domain" .env || ! grep -Fxq "CMS_IMAGE=$image" .env; then
    echo "Existing .env uses a different domain or image. Review it before proceeding." >&2
    exit 1
  fi
fi
docker compose config --quiet
docker compose up -d --no-build --wait --wait-timeout 300
echo "Open https://$domain/admin/ to create your first administrator."
echo "Read CMS_SETUP_TOKEN from .env for setup; then follow INSTALL.md to remove it."
