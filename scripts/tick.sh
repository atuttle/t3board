#!/usr/bin/env bash
# One pass of the rebuild pipeline. launchd runs it every minute (so a restart is caught within
# JUST_STARTED_SEC) and whenever the installed app's Info.plist changes (see launchd/ and
# scripts/install-launchd.sh). Upstream tags are checked every TAG_CHECK_MIN minutes.
#
#   1. The installed app's version changed -> build it unless it's staged, then swap it in if the
#      app isn't running or has only just started, so the reload doesn't interrupt anyone.
#   2. The build failed, or the app has been up too long to reload under you -> leave the folder
#      alone and notify once. A later pass swaps it in once the app is quiet.
#      Reverting meanwhile: View -> Restore Bundled Frontend.
#   3. A new nightly tag upstream -> build it, so it's staged before the app updates.
set -uo pipefail
source "$(dirname "$0")/lib.sh"

RETRY_FAILED_AFTER_MIN=180
JUST_STARTED_SEC=180
TAG_CHECK_MIN=15
KEEP_BUILDS=4

# The lock records its owner; only a lock whose owner is gone (reboot, kill -9) is taken over,
# however long a build runs.
lock="$STATE/tick.lock"
take_lock() { mkdir "$lock" 2>/dev/null && echo $$ >"$lock/pid"; }
# Alive and still a tick: after a reboot the old pid may belong to something else.
owner_alive() { [[ -n "$1" ]] && ps -o command= -p "$1" 2>/dev/null | grep -q 'tick\.sh'; }
if ! take_lock; then
  owner="$(cat "$lock/pid" 2>/dev/null || true)"
  if owner_alive "$owner"; then
    log "another tick (pid $owner) is running"
    exit 0
  fi
  # No pid yet may mean the owner is between mkdir and writing it; give it a moment.
  [[ -z "$owner" ]] && sleep 2 && owner="$(cat "$lock/pid" 2>/dev/null || true)"
  owner_alive "$owner" && exit 0
  rm -rf "$lock"
  take_lock || exit 0
fi
# Release only our own lock, in case a manual run took over a stale one at the same moment.
trap '[[ "$(cat "$lock/pid" 2>/dev/null)" == "$$" ]] && rm -rf "$lock"' EXIT

notify_once() { # <kind> <version> <message>; once per kind and version. 1 if already sent.
  local marker="$STATE/notified-$1-$2"
  [[ -e "$marker" ]] && return 1
  touch "$marker"
  notify "$3"
}

# Offline, ticks run every minute; say so in the log once, not every minute.
offline() { # <message>
  [[ -e "$STATE/offline" ]] || { touch "$STATE/offline"; log "$1"; }
}

has_build() { [[ -f "$BUILDS/$1/index.html" ]]; }

app_pid() { # the app's main process, if running
  # pgrep takes a regex and the app path has parentheses; escape it.
  local pattern
  pattern="$(sed 's/[][\.*^$()+?{}|]/\\&/g' <<<"$APP_PATH/Contents/MacOS/")"
  # The bare executable: the `t3` CLI runs the same binary with a script path after it.
  # -a: count it even when this script runs under the app (macOS pgrep skips ancestors).
  pgrep -aof -- "^$pattern[^/]*\$" 2>/dev/null
}

# Not running, or started within the last few minutes (the restart into the new version).
app_quiet() {
  local pid etime days=0 h=0 m=0 sec
  pid="$(app_pid)"
  [[ -z "$pid" ]] && return 0
  etime="$(ps -o etime= -p "$pid" 2>/dev/null | tr -d ' ')"
  [[ -z "$etime" ]] && return 0
  [[ "$etime" == *-* ]] && days="${etime%%-*}" && etime="${etime#*-}"
  IFS=: read -r -a parts <<<"$etime"
  case "${#parts[@]}" in
    3) h="${parts[0]}" m="${parts[1]}" sec="${parts[2]}" ;;
    *) m="${parts[0]}" sec="${parts[1]:-0}" ;;
  esac
  ((10#$days * 86400 + 10#$h * 3600 + 10#$m * 60 + 10#$sec < JUST_STARTED_SEC))
}

build_version() { # <version> -> 0 when a finished build exists afterwards
  local version="$1" failed="$STATE/failed-$1"
  has_build "$version" && return 0
  if [[ -n "$(find "$failed" -maxdepth 0 -mmin -"$RETRY_FAILED_AFTER_MIN" 2>/dev/null)" ]]; then
    return 1
  fi
  # Offline: wait for the next successful tag check (step 3) before cloning again.
  [[ -e "$STATE/offline" ]] && return 1
  log "building $version"
  "$REPO/scripts/build.sh" "v$version" >"$LOGS/build-$version.log" 2>&1
  local status=$?
  if ((status == 0)); then
    rm -f "$failed"
    log "built $version"
    return 0
  fi
  if ((status == 75)); then # no network; not the build's fault, so retry next tick
    offline "build $version couldn't clone upstream; retrying while offline"
    return 1
  fi
  touch "$failed"
  log "build $version failed; see $LOGS/build-$version.log"
  notify_once failed "$version" "Board build failed for nightly $version" || true
  return 1
}

deploy() { # <version>
  if "$REPO/scripts/deploy.sh" "$1"; then
    rm -f "$STATE/notified-"*"-$1"
  else
    notify_once deploy "$1" "Board deploy failed for nightly $1" || true
  fi
}

installed="$(installed_version)"
# An update replaces the app bundle; Info.plist can be missing for a moment.
for _ in 1 2 3 4 5; do
  [[ -n "$installed" ]] && break
  sleep 3
  installed="$(installed_version)"
done
[[ -n "$installed" ]] || die "can't read the installed version from $APP_PATH"
deployed="$(deployed_version)"

# 1 and 2. Match the board to the installed app. This runs first so an update swaps at once.
match_installed() {
  [[ "$installed" != "$deployed" ]] || return 0
  build_version "$installed" || return 0 # a failed build has already notified
  # First setup swaps at once: nothing is being served from the folder yet.
  if [[ -z "$deployed" ]] || app_quiet; then
    deploy "$installed"
  else
    notify_once waiting "$installed" \
      "Board for nightly $installed wasn't ready in time; keeping the current board until T3 Code restarts again" &&
      log "build $installed is ready; swapping in when T3 Code restarts or isn't running"
  fi
}
match_installed

# 3. Newest nightly tag upstream, remembered between checks. No network just means no new builds
#    this pass; the next tick tries again.
latest_file="$STATE/latest-nightly"
if [[ -n "$(find "$latest_file" -maxdepth 0 -mmin -"$TAG_CHECK_MIN" 2>/dev/null)" ]]; then
  latest="$(cat "$latest_file")"
else
  latest="$(git ls-remote --tags --refs "$UPSTREAM" 2>/dev/null |
    sed -n 's|.*refs/tags/v\([0-9][0-9.]*-nightly\.[0-9]*\.[0-9]*\)$|\1|p' |
    sort -t. -k1,1n -k2,2n -k3,3n -k4,4n -k5,5n | tail -n 1)"
  if [[ -n "$latest" ]]; then
    echo "$latest" >"$latest_file"
    rm -f "$STATE/offline"
  else
    offline "couldn't list upstream tags; retrying while offline"
    latest="$(cat "$latest_file" 2>/dev/null || true)"
  fi
fi
# T3 Code may offer this update before its board is built; a restart then keeps the old board.
if [[ -n "$latest" && "$latest" != "$installed" ]] && ! has_build "$latest"; then
  notify_once building "$latest" \
    "Nightly $latest is out. Rebuilding the board; don't restart T3 Code to update yet." || true
  # Skip "safe to restart" if the restart already happened; match_installed below takes over.
  if build_version "$latest" && [[ "$(installed_version)" != "$latest" ]]; then
    notify_once ready "$latest" "Board for nightly $latest is ready; safe to restart T3 Code to update." || true
  fi
fi

# The app may have updated while step 3 was building; launchd doesn't run a second tick meanwhile.
now_installed="$(installed_version)"
if [[ -n "$now_installed" && "$now_installed" != "$installed" ]]; then
  installed="$now_installed"
  deployed="$(deployed_version)"
  match_installed
fi

# Keep the deployed, installed and latest builds plus a few recent ones.
deployed="$(deployed_version)"
keep="$(printf '%s\n' "$installed" "$deployed" "$latest" |
  cat - <(ls -t "$BUILDS" 2>/dev/null | grep -v '^\.' | head -n "$KEEP_BUILDS"))"
for dir in "$BUILDS"/*/; do
  [[ -d "$dir" ]] || continue
  version="$(basename "$dir")"
  grep -qxF "$version" <<<"$keep" || { rm -rf "$dir"; log "pruned build $version"; }
done
# Markers for versions that are neither installed nor the latest (skipped past or superseded).
# Without the tag list (offline) the latest is unknown, so keep everything.
for marker in "$STATE"/notified-* "$STATE"/failed-*; do
  [[ -n "$latest" && -e "$marker" ]] || continue
  version="$(sed -E 's/.*-([0-9][0-9.]*-nightly\..*)$/\1/' <<<"${marker##*/}")"
  [[ "$version" == "$installed" || "$version" == "$latest" ]] || rm -f "$marker"
done
exit 0
