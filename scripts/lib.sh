# Shared settings for the t3board scripts. Sourced, not run.
# Override any of these in the environment (or in the launchd plist).

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UPSTREAM="${T3BOARD_UPSTREAM:-https://github.com/pingdotgg/t3code.git}"
T3BOARD_HOME="${T3BOARD_HOME:-$HOME/.t3board}"
# The folder View → Use Custom Frontend points at. Its data/ survives every swap.
FRONTEND_DIR="${T3BOARD_FRONTEND_DIR:-$T3BOARD_HOME/frontend}"
APP_PATH="${T3BOARD_APP:-/Applications/T3 Code (Nightly).app}"

BUILDS="$T3BOARD_HOME/builds"   # finished builds, one folder per version
WORK="$T3BOARD_HOME/work"       # scratch clones, removed after each build
STATE="$T3BOARD_HOME/state"     # markers: failed builds, sent notifications
LOGS="$T3BOARD_HOME/logs"
VERSION_FILE="t3board-version.txt"
# A stalled connection gives up after 30s under 1 KB/s instead of holding the tick for minutes.
export GIT_HTTP_LOW_SPEED_LIMIT="${GIT_HTTP_LOW_SPEED_LIMIT:-1000}"
export GIT_HTTP_LOW_SPEED_TIME="${GIT_HTTP_LOW_SPEED_TIME:-30}"

mkdir -p "$BUILDS" "$WORK" "$STATE" "$LOGS"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "error: $*" >&2; exit 1; }

notify() {
  # AppleScript string: escape backslashes and quotes.
  local text="${1//\\/\\\\}"
  text="${text//\"/\\\"}"
  /usr/bin/osascript -e "display notification \"$text\" with title \"T3 Board\"" >/dev/null 2>&1 || true
}

installed_version() {
  # Empty while Info.plist is missing (mid-update). PlistBuddy prints that error to stdout, not
  # stderr, so only print what it read on success.
  local version
  version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$APP_PATH/Contents/Info.plist" 2>/dev/null)" || return 0
  printf '%s\n' "$version"
}

deployed_version() {
  cat "$FRONTEND_DIR/$VERSION_FILE" 2>/dev/null || true
}

is_release_tag() {
  [[ "$1" =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-nightly\.[0-9]+\.[0-9]+)?$ ]]
}
