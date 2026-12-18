# suggestions.json contract

This is the contract for whatever writes the board's **Suggested tasks** column (a skill plus a scheduled task, built separately). The board only reads the file.

## Where the file goes

`<Custom Frontend folder>/data/suggestions.json`

With the default setup that's `~/.t3board/frontend/data/suggestions.json`.

- It must be a real file. The desktop app refuses to serve a file that resolves outside the Custom Frontend folder, so a symlink to somewhere else fails.
- The rebuild keeps `data/` when it swaps in a new build. Don't write anywhere else in the folder; everything else is replaced on the next nightly.

## How to write it

- Write a temp file in the same folder (`data/suggestions.json.tmp`), then rename it over `data/suggestions.json`. A rename is atomic, so the board never reads half a file. If the rename fails (the board's folder is swapped during an update, which takes a moment), try again on the next run.
- Replace the whole list on every run. Don't append. An item left out of the file disappears from the board.
- Write whenever you like. The board re-reads the file every 60 seconds and whenever the window regains focus. It doesn't reload the app.

## Shape

```json
{
  "version": 1,
  "generatedAt": "2026-12-17T15:00:00Z",
  "items": [
    {
      "id": "gh:org/repo#123",
      "title": "Fix flaky login test",
      "url": "https://github.com/org/repo/issues/123",
      "why": "Blocking release; assigned to you",
      "kind": "issue",
      "repo": "org/repo",
      "updatedAt": "2026-12-17T14:10:00Z",
      "prompt": "Investigate and fix the flaky login test in org/repo#123"
    }
  ]
}
```

| Field | Required | Notes |
|---|---|---|
| `version` | yes | Always `1` for now |
| `generatedAt` | yes | When the list was written, as an ISO time |
| `items[].id` | yes | Stable and unique. No and Snooze are tied to it. Use `gh:owner/repo#number` for GitHub items |
| `items[].title` | yes | One line |
| `items[].url` | yes | Opened by **Open link**. Must be `http` or `https` |
| `items[].why` | no | One line on why it's suggested |
| `items[].kind` | no | `issue`, `pr` or `other` |
| `items[].reason` | no | Why it's suggested, for the card's top-left icon: `review-requested` (green PR icon), `merge-conflict` (amber alert; GitHub has no conflict icon), `assigned` (green issue icon). Also understood, without an icon yet: `changes-requested`, `checks-failing`, `dependabot`, `open-issue`. Anything else is ignored |
| `items[].author` | no | Account name of whoever opened it, shown on its own line on the card as "by …". This repo's writer sets it for PRs (`dependabot` on Dependabot cards) |
| `items[].repo` | no | `owner/repo`. Also decides the board tab: the item shows on Personal when a T3 project for that repo is marked Personal. With no project for the repo, it shows on Personal when every project under the same GitHub owner is Personal. Otherwise Work (also when `repo` is missing) |
| `items[].updatedAt` | no | ISO time, shown on the card |
| `items[].prompt` | no | Turns on **Copy prompt**. For a `review-requested` or `assigned` item with a `repo`, the board instead offers **New thread on …**: it opens a draft (not sent) with this prompt in a project for that repo, on the first machine listed in `~/.t3board/new-thread-environments.txt` that has one (one T3 environment name per line, in order of preference; any case). With no file, any machine with such a project, the primary first. The build bakes the list in, so rebuild after editing it. The suggestion leaves the column while that draft or its thread is still going. It comes back once the draft is discarded unsent, or the thread is settled, archived or deleted, and a later run of the writer still lists it. With no such project it falls back to Copy prompt. This repo's writer sends `code review <PR url>` for review requests, and for assigned issues asks for the issue to be implemented in a new worktree (full stop, council 9.0), first checking whether it's already done and, if so, closing it with a comment and settling the thread |

The board shows items in file order. The writer decides priority.

## Limits and bad data

- 50 items at most. The board ignores the rest, and any fields it doesn't know.
- An item missing `id`, `title` or a valid `url` is skipped, and the column shows a small "N skipped" note. If two items share an `id`, the first wins.
- If the file is missing, the column is empty.
- If the file isn't valid JSON, or `version`, `generatedAt` or `items` is wrong, the board keeps showing the last good list with a small warning.

## What the writer can't see

Which items the user said **No** to, snoozed, or started a thread from. Those choices live in the board's browser storage (keys starting `t3board:`), not in the file.

- Re-sending an item with the same `id` is fine and won't bring it back. To suggest it again after a No, use a new `id`.
- A snoozed item comes back when its snooze ends, if it's still in the file.
- The board also hides any item whose `url` is a PR or issue linked to a T3 thread (in either tab) that's still going; that thread is on the board already. Once every such thread is settled or archived, the item comes back if a later run of the writer still lists it.

## The writer in this repo

`scripts/suggestions.sh` is one writer that follows this contract. The `com.t3board.suggestions` launch agent runs it every 15 minutes (`scripts/install-launchd.sh` installs it). It needs `gh` (signed in) and `jq`, makes one GitHub GraphQL request, and logs to `~/.t3board/logs/suggestions.log`. If the request fails (offline, signed out, a repo name that doesn't exist), it keeps the current file.

What it suggests, in this order (the first 50 win; newest first within each group):

1. PRs where your review is requested, except Dependabot's.
2. Your own open PRs with changes requested, failing checks or a merge conflict, updated in the last 90 days.
3. Open issues assigned to you.
4. Open Dependabot PRs in the listed repos, as one card per repo (`dependabot:owner/repo:<newest PR number>`, linking to that repo's Dependabot PR list). A new bump gives the card a new `id`, so it comes back after a No.
5. Other open issues in the listed repos.

Groups 1–3 search all of GitHub. Groups 4 and 5 use the repos in `~/.t3board/suggestions-repos.txt`, one `owner/repo` per line (`#` starts a comment). Edits are picked up on the next run. To run it now: `scripts/suggestions.sh`.
