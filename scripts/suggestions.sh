#!/usr/bin/env bash
# Fills the board's Suggested tasks column: one GitHub GraphQL request, written atomically to
# <Custom Frontend folder>/data/suggestions.json (the contract is in SUGGESTIONS.md).
# Run by the com.t3board.suggestions launch agent every 15 minutes; safe to run by hand.
#
# Order (first match wins; 50 items at most):
#   1. PRs where your review is requested (Dependabot's aren't; they're group 4)
#   2. your open PRs with changes requested, failing checks or a merge conflict, touched in the
#      last 90 days (older ones are usually abandoned)
#   3. open issues assigned to you
#   4. open Dependabot PRs in the listed repos, one card per repo
#   5. other open issues in the listed repos
# Newest first within each group. The board hides anything already linked to a T3 thread.
#
# Repos for 4 and 5 come from $T3BOARD_HOME/suggestions-repos.txt: one owner/repo per line,
# # for comments. Needs gh (signed in) and jq.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

REPOS_FILE="${T3BOARD_SUGGESTION_REPOS:-$T3BOARD_HOME/suggestions-repos.txt}"
DATA_DIR="$FRONTEND_DIR/data"
OUT="$DATA_DIR/suggestions.json"
MAX_ITEMS=50
# GitHub rejects search queries over 256 characters; repo qualifiers go in chunks under this.
MAX_REPO_CHARS=180

if [[ ! -d "$DATA_DIR" ]]; then
  # Missing before the first deploy, and for a moment while deploy.sh swaps folders.
  log "suggestions: $DATA_DIR isn't there; trying again next run"
  exit 0
fi

repos=()
if [[ -f "$REPOS_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line//[[:space:]]/}"
    [[ -z "$line" ]] && continue
    if [[ "$line" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
      repos+=("$line")
    else
      log "suggestions: skipping '$line' in $REPOS_FILE (want owner/repo)"
    fi
  done <"$REPOS_FILE"
fi

# Repo qualifiers in chunks, each short enough for one search.
chunks=()
chunk=""
for repo in ${repos[@]+"${repos[@]}"}; do
  if [[ -n "$chunk" && $((${#chunk} + ${#repo} + 6)) -gt $MAX_REPO_CHARS ]]; then
    chunks+=("$chunk")
    chunk=""
  fi
  chunk+="${chunk:+ }repo:$repo"
done
[[ -n "$chunk" ]] && chunks+=("$chunk")

open="is:open archived:false sort:updated-desc"
recent="updated:>=$(date -v-90d +%Y-%m-%d)"
# alias|how many|query. Dependabot reads 100 so the per-repo counts are right in busy repos.
searches=(
  "review|50|$open is:pr review-requested:@me -author:app/dependabot"
  "mine|50|$open is:pr author:@me $recent"
  "assigned|50|$open is:issue assignee:@me"
)
for i in ${chunks[@]+"${!chunks[@]}"}; do
  searches+=("dependabot$i|100|$open is:pr author:app/dependabot ${chunks[$i]}")
  searches+=("other$i|50|$open is:issue ${chunks[$i]}")
done

# One request: an aliased search per entry, each with its own query variable.
params=()
fields=""
args=()
for entry in "${searches[@]}"; do
  IFS='|' read -r alias first search <<<"$entry"
  params+=("\$$alias: String!")
  fields+="  $alias: search(query: \$$alias, type: ISSUE, first: $first) { nodes { ...pr ...issue } }"$'\n'
  args+=(-f "$alias=$search")
done
query="query($(IFS=,; echo "${params[*]}")) {
$fields}
fragment pr on PullRequest {
  __typename number title url updatedAt isDraft reviewDecision mergeable
  author { login }
  repository { nameWithOwner }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}
fragment issue on Issue {
  __typename number title url updatedAt
  repository { nameWithOwner }
  assignees(first: 5) { nodes { login } }
}"

if ! response="$(gh api graphql -f query="$query" "${args[@]}" 2>&1)"; then
  # Offline, signed out, or a repo in the list that doesn't exist. Keep the last good file.
  log "suggestions: GitHub request failed; keeping the current list: ${response:0:300}"
  exit 0
fi

tmp="$OUT.tmp"
if ! /usr/bin/env jq --argjson max "$MAX_ITEMS" '
  def ref: "\(.repository.nameWithOwner)#\(.number)";
  def checks: (.commits.nodes[0].commit.statusCheckRollup.state // null);
  def item($reason; $why; $prompt): {
    id: "gh:\(ref)", title, url, reason: $reason, why: $why,
    author: (if .__typename == "PullRequest" then .author.login // null else null end),
    kind: (if .__typename == "PullRequest" then "pr" else "issue" end),
    repo: .repository.nameWithOwner, updatedAt, prompt: $prompt
  };
  def group($prefix):
    [to_entries[] | select(.key | startswith($prefix)) | .value.nodes[] | select(. != {})]
    | sort_by(.updatedAt) | reverse | .[];
  def issue_prompt: "Work on issue \(ref) (\(.url)): \(.title)";
  .data | [
    (group("review") | item("review-requested";
      "Your review is requested" + (if .isDraft then " (draft)" else "" end);
      "code review \(.url)")),
    (group("mine")
      | [ (if .reviewDecision == "CHANGES_REQUESTED" then "changes requested" else empty end),
          (if checks == "FAILURE" or checks == "ERROR" then "checks failing" else empty end),
          (if .mergeable == "CONFLICTING" then "merge conflict" else empty end) ] as $needs
      | select($needs | length > 0)
      # The card shows one reason; a conflict wins, since nothing else can merge until it is fixed.
      | item({"merge conflict": "merge-conflict", "changes requested": "changes-requested",
              "checks failing": "checks-failing"}[$needs | if index("merge conflict") then "merge conflict" else .[0] end];
          "Your PR: \($needs | join(", "))";
          "Fix the \($needs | join(" and ")) on my pull request \(ref) (\(.url)): \(.title)")),
    (group("assigned") | item("assigned"; "Assigned to you";
      "implement \(.url) in a new worktree full stop with council 9.0. But first check: is this already completed? If so, close the issue with a relevant comment and settle this thread. If not then proceed with implementation.")),
    # One card per repo. The id carries the newest PR number, so a new bump brings back a card
    # you said No to.
    ([group("dependabot")] | group_by(.repository.nameWithOwner) | .[]
      | (map(checks) | {failing: map(select(. == "FAILURE" or . == "ERROR")) | length,
          running: map(select(. == "PENDING" or . == "EXPECTED")) | length}) as $c
      | (.[0].repository.nameWithOwner) as $repo
      | "https://github.com/\($repo)/pulls?q=is%3Apr+is%3Aopen+author%3Aapp%2Fdependabot" as $url
      | {
          id: "dependabot:\($repo):\(map(.number) | max)",
          title: "\(length) Dependabot PR\(if length == 1 then "" else "s" end) in \($repo)",
          url: $url, reason: "dependabot", author: "dependabot",
          why: ([ (if $c.failing > 0 then "\($c.failing) failing" else empty end),
                  (if $c.running > 0 then "\($c.running) running" else empty end) ]
                | if length == 0 then "Checks passing" else join(", ") end),
          kind: "pr", repo: $repo, updatedAt: (map(.updatedAt) | max),
          prompt: "Go through the open Dependabot pull requests in \($repo) (\($url)) and tell me which are safe to merge."
        }),
    (group("other") | item("open-issue";
      if (.assignees.nodes | length) == 0 then "Open issue, unassigned"
      else "Open issue, assigned to \([.assignees.nodes[].login] | join(", "))" end;
      issue_prompt))
  ]
  | reduce .[] as $i ({seen: {}, items: []};
      if .seen[$i.id] then . else .seen[$i.id] = true | .items += [$i] end)
  | {version: 1, generatedAt: (now | todate), items: .items[:$max]}
' <<<"$response" >"$tmp"; then
  /bin/rm -f "$tmp"
  log "suggestions: couldn't read GitHub's answer; keeping the current list"
  exit 1
fi

# Atomic: the board never reads half a file. Fails only mid-swap; the next run tries again.
if ! mv -f "$tmp" "$OUT" 2>/dev/null; then
  /bin/rm -f "$tmp" 2>/dev/null || true
  log "suggestions: couldn't replace $OUT (folder being swapped?); trying again next run"
  exit 0
fi
log "suggestions: wrote $(/usr/bin/env jq '.items | length' "$OUT") items (${#repos[@]} listed repos)"
