# T3 Board

A Kanban home screen for T3 Code nightly, loaded through **View → Use Custom Frontend**. Each nightly is rebuilt with the board on top, so everything outside the board stays stock.

Escape hatch: **View → Restore Bundled Frontend** in the macOS menu bar. It works even if the window is blank.

## Layout

- `overlay/` – new files copied into the upstream checkout (`apps/web/src/board/`).
- `patches/t3board.patch` – the only edits to upstream files: `routes/_chat.tsx` (card frame around `ThreadRouteView`) and `routes/_chat.index.tsx` (board instead of a new draft).
- `scripts/build.sh <tag>` – clone upstream at a tag, apply the patch and overlay, `pnpm install --frozen-lockfile`, typecheck, `vp build`. Output goes to `~/.t3board/builds/<version>/`.
- `scripts/deploy.sh <version>` – swap a build into the Custom Frontend folder, keeping its `data/`.
- `scripts/tick.sh` – one pass of the pipeline: build new nightly tags, deploy the build matching the installed app, notify on failure.
- `scripts/install-launchd.sh` – run `tick.sh` every minute and whenever the app's `Info.plist` changes. It checks upstream tags every 15 minutes.
  It also runs `scripts/suggestions.sh` every 15 minutes, which fills the Suggested tasks column from GitHub (see `SUGGESTIONS.md`; repos for Dependabot and other open issues go in `~/.t3board/suggestions-repos.txt`).
- `SUGGESTIONS.md` – the contract for whatever writes `data/suggestions.json`, and how this repo's writer (`scripts/suggestions.sh`) picks items.

## Setup

Needs `git`, `node` and `pnpm` on `PATH` (upstream pins its pnpm version through `packageManager`), plus `gh` (signed in) and `jq` for Suggested tasks.

```sh
scripts/tick.sh                # builds the installed version and deploys it to ~/.t3board/frontend
scripts/install-launchd.sh     # keeps it current from now on
```

Then in T3 Code: **View → Use Custom Frontend** and pick `~/.t3board/frontend`.

Settings (environment variables, picked up by the launchd agent at install time):

| Variable | Default |
|---|---|
| `T3BOARD_HOME` | `~/.t3board` |
| `T3BOARD_FRONTEND_DIR` | `$T3BOARD_HOME/frontend` |
| `T3BOARD_APP` | `/Applications/T3 Code (Nightly).app` |

Logs: `~/.t3board/logs/tick.log` and `build-<version>.log`.

When a new nightly tag appears (checked every 15 minutes), the tick builds it and tells you: "Nightly X is out. Rebuilding the board; don't restart T3 Code to update yet", then "Board for nightly X is ready; safe to restart T3 Code to update" (or "Board build failed for nightly X"). A build takes a few minutes.

When the app updates, the tick (every minute) swaps the matching build in within 3 minutes of the restart, building it first if needed. If it wasn't ready in time you get one notification and the current board stays until T3 Code next restarts or quits, so a swap never reloads the window while you work. Offline, the tick logs once and retries after the next successful tag check.

After changing `overlay/` or `patches/` for the nightly you already run, rebuild and swap it in by hand: `scripts/build.sh v<version> && scripts/deploy.sh <version>` (the version is in `~/.t3board/frontend/t3board-version.txt`). The window reloads.

A failed build is retried after 3 hours. After fixing the patch or overlay, `rm ~/.t3board/state/failed-<version>` and run `scripts/tick.sh` to retry now.

Notifications come from `osascript`, so macOS files them under Script Editor. If they never show up, allow Script Editor in System Settings → Notifications.

## Expected breakage

Roughly 10–20% of nightlies. When a build fails, the folder is left alone and you get "Board build failed for nightly X". The usual causes:

- The patch no longer applies (upstream changed `_chat.tsx` or `_chat.index.tsx`). Regenerate it against the new tag.
- The typecheck fails in `src/board/`: upstream renamed or reshaped a thread helper the board reads (`partitionThreadList`, `isThreadWorking`, `resolveThreadRequest`, `useThreadSearch`, `useOlderSettledShelf`, snooze presets, ...).

## Notes

- The board uses upstream's own helpers for thread data and snooze state; it doesn't copy their logic.
- Search shortcut: Ctrl+Opt+Shift+Cmd+/ (`BOARD_SEARCH_SHORTCUT` in `overlay/apps/web/src/board/constants.ts`). It only listens while the board is in front and doesn't appear in T3's shortcut settings.
- Close-card shortcuts: Ctrl+Opt+Shift+Cmd+W (`BOARD_CLOSE_CARD_SHORTCUT`, same file) works whatever has focus. Shift+Esc also closes the card unless something focused uses it first (an open menu or dialog, the terminal, or the embedded browser page, where Shift+Esc means "leave the page"); press it again. On the board itself, either one reopens the last thread card shown, as it is (a settled thread stays settled). Plain Esc stays unbound (upstream uses it to stop a running thread).
- T3 remembers the sidebar's open state, so the board closes it once on first run and leaves it to Cmd+B after that. No `AppSidebarLayout.tsx` change needed.
- Subscription usage sits at the bottom of the rail: one pair of bars per account that reports limits (5-hour on the left, weekly on the right; an account with neither, like a free monthly plan, shows the windows it has). Usage fills from the bottom; the white line is how far through the window you are. Usage above the line is red; unused room below it is a lighter shade. Each account's color and initials match its badge in Settings → Providers (color edits show up right away; no color set means the provider's default). Hover for numbers, click for the Usage page.
- With the sidebar closed, upstream's update button (the sidebar footer's update pill, restart included) shows at the bottom of the board's rail. It's only there during an update check, or when there's an update or an update error. While a thread card is open it isn't shown; close the card or press Cmd+B for the sidebar's.
- Work / Personal tabs: the board opens on Work. Right-click a card (or its … button) → Work / Personal to mark the thread or its whole project. A thread follows its project unless marked on its own; unmarked projects are Work. Suggested tasks follow the project for their `repo`. Marks are stored in this app's browser storage (`t3board:profiles`), so they don't sync to other machines, and the menu exists only on board cards, not in T3's sidebar.
- Unsent drafts look the same as in the sidebar. A new-thread draft gets a gold card at the top of Needs my attention, filtered by project tab: click it to reopen, or press X to discard. A thread card whose composer holds unsent text turns gold and shows a pen. A hover X on that card discards the text.
- Personal settings stay outside the repo, in `~/.t3board/`: `suggestions-repos.txt` (see `SUGGESTIONS.md`) and `new-thread-environments.txt`, which lists machines in order of preference for a review request's New thread button. `scripts/build.sh` bakes the second into the build, so rebuild and deploy after editing it.
- Board copy is English only; it isn't wired into upstream's i18n.
