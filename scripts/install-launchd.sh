#!/usr/bin/env bash
# Installs (or reinstalls) the launchd agents: com.t3board.pipeline runs tick.sh every minute;
# com.t3board.suggestions runs suggestions.sh every 15 minutes.
#   scripts/install-launchd.sh            install and start both
#   scripts/install-launchd.sh --remove   stop and remove both
set -euo pipefail
source "$(dirname "$0")/lib.sh"

labels=(com.t3board.pipeline com.t3board.suggestions)
domain="gui/$(id -u)"

for label in "${labels[@]}"; do
  launchctl bootout "$domain/$label" 2>/dev/null || true
done
if [[ "${1:-}" == "--remove" ]]; then
  for label in "${labels[@]}"; do
    rm -f "$HOME/Library/LaunchAgents/$label.plist"
    log "removed $label"
  done
  exit 0
fi

for tool in pnpm node gh jq; do
  command -v "$tool" >/dev/null || die "$tool isn't on PATH; the agents copy this shell's PATH"
done
gh auth status >/dev/null 2>&1 || die "gh isn't signed in; run gh auth login first"

# The Suggested tasks repo list. Never overwritten; edit it to change the repos.
repos_file="$T3BOARD_HOME/suggestions-repos.txt"
if [[ ! -f "$repos_file" ]]; then
  cat >"$repos_file" <<'LIST'
# Repos for the board's Suggested tasks column: Dependabot PRs and other open issues.
# One owner/repo per line. Review requests, your PRs and issues assigned to you come from
# everywhere regardless. Changes are picked up on the next run (every 15 minutes).
LIST
  log "created $repos_file; add owner/repo lines to it"
fi

xml_escape() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' <<<"$1"; }
sed_value() { xml_escape "$1" | sed -e 's/[|\\&]/\\&/g'; }

mkdir -p "$HOME/Library/LaunchAgents"
for label in "${labels[@]}"; do
  plist="$HOME/Library/LaunchAgents/$label.plist"
  sed -e "s|@REPO@|$(sed_value "$REPO")|g" \
    -e "s|@PATH@|$(sed_value "$PATH")|g" \
    -e "s|@T3BOARD_HOME@|$(sed_value "$T3BOARD_HOME")|g" \
    -e "s|@FRONTEND_DIR@|$(sed_value "$FRONTEND_DIR")|g" \
    -e "s|@APP_PATH@|$(sed_value "$APP_PATH")|g" \
    "$REPO/launchd/$label.plist.template" >"$plist"
  plutil -lint "$plist" >/dev/null
  launchctl bootstrap "$domain" "$plist"
  log "installed $label"
done
log "logs in $LOGS/tick.log and $LOGS/suggestions.log"
