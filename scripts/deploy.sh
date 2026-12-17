#!/usr/bin/env bash
# Swaps a finished build into the Custom Frontend folder, keeping its data/.
# The desktop app notices the new index.html and reloads the window.
#
#   scripts/deploy.sh 0.1.17-nightly.20261217.6360
set -euo pipefail
source "$(dirname "$0")/lib.sh"

version="${1:-}"
src="$BUILDS/$version"
[[ -n "$version" && -f "$src/index.html" ]] || die "no finished build for '$version' in $BUILDS"

parent="$(dirname "$FRONTEND_DIR")"
name="$(basename "$FRONTEND_DIR")"
incoming="$parent/.$name.incoming"
previous="$parent/.$name.previous"
mkdir -p "$parent"

# Same parent folder, so every move below is a rename on one filesystem. The folder path itself
# never changes: the app saved its real path and refuses one that resolves elsewhere, so this
# swaps real folders, never a symlink.
rm -rf "$incoming"
cp -R "$src" "$incoming"
rm -rf "$incoming/data"

if [[ -d "$FRONTEND_DIR/data" ]]; then
  mv "$FRONTEND_DIR/data" "$incoming/data"
else
  mkdir "$incoming/data" # first deploy: somewhere for suggestions.json to go
fi

rm -rf "$previous"
if [[ -e "$FRONTEND_DIR" ]]; then
  if ! mv "$FRONTEND_DIR" "$previous"; then
    [[ -d "$incoming/data" ]] && mv "$incoming/data" "$FRONTEND_DIR/data"
    die "could not move the old frontend aside"
  fi
fi
if ! mv "$incoming" "$FRONTEND_DIR"; then
  # Put the old one back, with its data, rather than leave the app with no folder.
  [[ -d "$previous" ]] && mv "$previous" "$FRONTEND_DIR"
  [[ -d "$incoming/data" ]] && mv "$incoming/data" "$FRONTEND_DIR/data"
  die "could not move the new frontend into place"
fi
if [[ -d "$previous" ]]; then
  log "deployed $version to $FRONTEND_DIR (previous kept at $previous)"
else
  log "deployed $version to $FRONTEND_DIR"
fi
