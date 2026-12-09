#!/usr/bin/env bash
# Runs inside a generated release bundle, on a machine with Docker access.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
docker info >/dev/null
sha256sum --check source.tar.gz.sha256
image=$(cat IMAGE)
docker build --platform linux/amd64 --tag "$image" - < source.tar.gz
docker image inspect "$image" --format '{{.Id}}' > IMAGE_ID
archive_tmp=$(mktemp ./image.tar.gz.XXXXXX)
trap 'rm -f -- "$archive_tmp"' EXIT
docker image save "$image" | gzip > "$archive_tmp"
mv -- "$archive_tmp" image.tar.gz
sha256sum image.tar.gz > image.tar.gz.sha256
echo "Image exported. Copy this entire directory to the new server and follow INSTALL.md."
