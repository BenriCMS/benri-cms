#!/usr/bin/env bash
set -euo pipefail
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd -- "$repo"
prepare_only=false
if [[ ${1:-} == --prepare-only ]]; then
  prepare_only=true
  shift
fi
if [[ $# -gt 1 ]]; then
  echo "Usage: scripts/build-release.sh [--prepare-only] [output-directory]" >&2
  exit 1
fi
if [[ -n $(git status --porcelain --untracked-files=normal) ]]; then
  echo "Commit the intended release changes first; releases use a clean tracked source snapshot." >&2
  exit 1
fi
revision=$(git rev-parse HEAD)
short_revision=$(git rev-parse --short=12 HEAD)
out=${1:-"$repo/../benri-cms-release-artifacts/benri-cms-$short_revision-linux-amd64"}
if [[ -e $out ]]; then
  echo "Output already exists: $out" >&2
  exit 1
fi
mkdir -p -- "$out"
out=$(cd -- "$out" && pwd)
git archive --format=tar.gz HEAD > "$out/source.tar.gz"
(cd -- "$out" && sha256sum source.tar.gz > source.tar.gz.sha256)
printf 'benri-cms:self-hosted-%s\n' "$short_revision" > "$out/IMAGE"
printf '%s\n' "$revision" > "$out/REVISION"
cp deploy/docker-compose.image.yml "$out/compose.yaml"
cp deploy/Caddyfile.postgres "$out/Caddyfile"
cp deploy/install-image.sh "$out/install.sh"
cp deploy/build-image.sh "$out/build-image.sh"
cp docs/docker-image-install.md "$out/INSTALL.md"
cp LICENSE "$out/LICENSE"
cp THIRD_PARTY_NOTICES.md "$out/THIRD_PARTY_NOTICES.md"
cp -R licenses "$out/licenses"
chmod +x "$out/install.sh" "$out/build-image.sh"
if [[ $prepare_only == true ]]; then
  echo "Source and installer bundle prepared: $out"
  echo "No image has been built. Run $out/build-image.sh on a machine with Docker access."
else
  "$out/build-image.sh"
fi
