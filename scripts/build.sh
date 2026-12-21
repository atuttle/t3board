#!/usr/bin/env bash
# Builds the board for one upstream release tag into $T3BOARD_HOME/builds/<version>/.
# Never touches the Custom Frontend folder; deploy.sh does that.
#
#   scripts/build.sh v0.1.17-nightly.20261217.6360
set -euo pipefail
source "$(dirname "$0")/lib.sh"

tag="${1:-}"
is_release_tag "$tag" || die "usage: build.sh <tag>, e.g. v0.1.17-nightly.20261217.6360"
version="${tag#v}"
work="$WORK/$version"
out="$BUILDS/$version"
staging="$BUILDS/.$version.partial"

cleanup() { rm -rf "$work" "$staging"; }
trap cleanup EXIT
cleanup

log "build $version: clone"
# The tag exists (tick.sh saw it), so a failed clone means no network: exit 75 (EX_TEMPFAIL) so the
# tick retries quietly instead of reporting a failed build.
git clone --quiet --depth 1 --single-branch --branch "$tag" "$UPSTREAM" "$work" || exit 75
cd "$work"

log "build $version: patch + overlay"
# -C1: match one line of context, not three, so upstream editing a neighboring import doesn't
# break the patch. The typecheck below catches a hunk that lands somewhere wrong.
for patch in "$REPO"/patches/*.patch; do
  git apply --check -C1 "$patch" || die "patch no longer applies: $(basename "$patch")"
  git apply -C1 "$patch"
done
cp -R "$REPO/overlay/." "$work/"

# Personal settings live outside the repo; bake them into this build.
environments_file="$T3BOARD_HOME/new-thread-environments.txt"
if [[ -f "$environments_file" ]]; then
  names="$(/usr/bin/env jq -R -s -c \
    '[split("\n")[] | sub("#.*$"; "") | gsub("^\\s+|\\s+$"; "") | select(length > 0) | ascii_downcase]' \
    "$environments_file")" || die "couldn't read $environments_file"
  printf 'export const NEW_THREAD_ENVIRONMENTS: ReadonlyArray<string> = %s;\n' "$names" \
    >apps/web/src/board/localSettings.ts
fi

log "build $version: install"
pnpm install --frozen-lockfile

# Catches upstream renaming or reshaping the thread helpers the board reads; vp build doesn't.
log "build $version: typecheck"
node_modules/.bin/effect-tsgo tsc --noEmit -p apps/web/tsconfig.json

# Nightly tags aren't picked up by upstream's tagged-version lookup (stable tags only), so pass
# the version explicitly, as the desktop packager does. A wrong version trips the skew check.
log "build $version: vp build"
(cd apps/web && APP_VERSION="$version" "$work/node_modules/.bin/vp" build)

[[ -f apps/web/dist/index.html ]] || die "build produced no index.html"
cp -R apps/web/dist "$staging"
# data/ belongs to the Custom Frontend folder, never to a build.
rm -rf "$staging/data"
printf '%s\n' "$version" > "$staging/$VERSION_FILE"
rm -rf "$out"
mv "$staging" "$out"
log "build $version: done -> $out"
