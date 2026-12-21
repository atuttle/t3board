# T3 Board

![T3 Board with Suggested tasks, Needs my attention, Working and Needs coworker attention columns](docs/preview.jpg)

A Kanban home screen for the T3 Code nightly desktop app on macOS. T3 Code loads it through **View → Use Custom Frontend**. Each nightly is rebuilt from T3 Code's source with the board added, so everything outside the board stays stock.

If the board breaks or the window goes blank, choose **View → Restore Bundled Frontend** from the macOS menu bar.

## Setup

### 1. Check the tools

Needed on `PATH`:

- `git`, `node` and `pnpm`. T3 Code sets its pnpm version in `packageManager`.
- `gh`, signed in (`gh auth status`), and `jq`. Both are for the Suggested tasks column.
- T3 Code Nightly installed at `/Applications/T3 Code (Nightly).app`. If it's somewhere else, set `T3BOARD_APP` (see [Settings](#settings)).

### 2. Create the settings files (optional)

Both live in `~/.t3board/`.

- `suggestions-repos.txt`: repos to check for Dependabot PRs and other open issues, one `owner/repo` per line. Step 4 creates an empty one if it's missing. See `SUGGESTIONS.md`.
- `new-thread-environments.txt`: T3 machine names, one per line, in order of preference for the **New thread** button on review requests and assigned issues. With no file, the button uses any machine that has the project, the primary one first. The build bakes this file in, so create it before the first build, or rebuild after editing it.

`#` starts a comment in both files.

### 3. Build and deploy once

```sh
scripts/tick.sh
```

This builds the board for the installed T3 Code version and deploys it to `~/.t3board/frontend`. The first build takes a few minutes. When it succeeds, `~/.t3board/frontend/t3board-version.txt` holds the installed version. If it fails, read `~/.t3board/logs/build-<version>.log`.

### 4. Schedule the background jobs

```sh
scripts/install-launchd.sh
```

This installs and starts two launchd agents in `~/Library/LaunchAgents/`:

| Agent | Runs | When |
|---|---|---|
| `com.t3board.pipeline` | `scripts/tick.sh` | Every minute, and whenever the app's `Info.plist` changes (an update) |
| `com.t3board.suggestions` | `scripts/suggestions.sh` | Every 15 minutes |

The installer checks the tools from step 1 and copies this shell's `PATH` and settings into the agents. Run it again after changing a setting, a tool's location, or the repo's location. To stop and remove both agents:

```sh
scripts/install-launchd.sh --remove
```

To confirm they're loaded: `launchctl print gui/$(id -u)/com.t3board.pipeline` (and the same for `com.t3board.suggestions`). Logs go to `~/.t3board/logs/tick.log` and `~/.t3board/logs/suggestions.log`.

### 5. Point T3 Code at the board

In T3 Code choose **View → Use Custom Frontend** and pick `~/.t3board/frontend`.

### 6. Allow notifications

The pipeline notifies through `osascript`, so macOS files the notifications under Script Editor. If none show up, allow Script Editor in **System Settings → Notifications**.

## Settings

Environment variables. The launchd agents pick them up when `scripts/install-launchd.sh` runs.

| Variable | Default |
|---|---|
| `T3BOARD_HOME` | `~/.t3board` |
| `T3BOARD_FRONTEND_DIR` | `$T3BOARD_HOME/frontend` |
| `T3BOARD_APP` | `/Applications/T3 Code (Nightly).app` |

## Keyboard shortcuts

| Keys | Where | Does |
|---|---|---|
| Ctrl+Opt+Shift+Cmd+/ | Board | Unfolds the Search column with the cursor in it, or folds it back into the rail |
| Ctrl+Opt+Shift+Cmd+W | Thread card | Closes the card, whatever has focus |
| Shift+Esc | Thread card | Closes the card. An open menu or dialog, the terminal, or the embedded browser page uses Shift+Esc first; press it again |
| Ctrl+Opt+Shift+Cmd+W or Shift+Esc | Board | Reopens the last thread card shown, without unsettling it |
| Cmd+Shift+S | Thread card | Settles the thread (T3 Code's shortcut) and closes the card. Snoozing from the thread menu closes it too |
| Cmd+B | Anywhere | Shows or hides T3 Code's sidebar (T3 Code's shortcut) |

Plain Esc is left alone, because T3 Code uses it to stop a running thread. The board's own shortcuts are set in `overlay/apps/web/src/board/constants.ts` and don't appear in T3 Code's shortcut settings.

## Staying current

- **New nightly:** the pipeline checks T3 Code's release tags every 15 minutes. When a new nightly appears, it builds the board for it and notifies you twice: "Nightly X is out. Rebuilding the board; don't restart T3 Code to update yet", then "Board for nightly X is ready; safe to restart T3 Code to update".
- **App updated:** the pipeline swaps in the matching build within 3 minutes of the restart, building it first if needed. A swap never reloads the window while you're working. If the build wasn't ready in time, you get one notification and the current board stays until T3 Code restarts or quits.
- **Offline:** the pipeline logs it once and tries again after the next successful tag check.

### Rebuilding by hand

After editing `overlay/`, `patches/` or `new-thread-environments.txt`, rebuild the version you run and swap it in:

```sh
scripts/build.sh v<version> && scripts/deploy.sh <version>
```

The version is in `~/.t3board/frontend/t3board-version.txt`.

### When a build fails

Expect this on roughly 10–20% of nightlies. The deployed board stays as it was, and you get "Board build failed for nightly X". Usual causes:

- The patch no longer applies, because T3 Code changed `routes/_chat.tsx` or `routes/_chat.index.tsx`. Regenerate `patches/t3board.patch` against the new tag.
- The typecheck fails in `src/board/`, because T3 Code renamed or reshaped a helper the board uses (`partitionThreadList`, `isThreadWorking`, `useThreadSearch`, snooze presets, and so on).

The pipeline retries a failed build after 3 hours. To retry now, after fixing it: `rm ~/.t3board/state/failed-<version>`, then `scripts/tick.sh`.

## What's on the board

- **Columns:** Needs my attention, Working, Needs coworker attention, and Suggested tasks. Cards show linked PRs and, for working threads, which machine they run on. See `SUGGESTIONS.md` for the Suggested tasks column.
- **Rail columns:** Search, Snoozed, Settled and Suggested tasks fold into the rail on the left. Click a rail button to unfold its column at the board's left edge; click the column's « to fold it back. Search, Snoozed and Settled start folded, Suggested tasks starts unfolded, and each stays the way you left it across restarts. An unfolded column stays put behind an open thread card, so closing the card leaves you where you were.
- **Work and Personal tabs:** the board opens on Work. Right-click a card, or use its … button, to mark the thread or its whole project as Work or Personal. A thread follows its project unless you mark it on its own, and unmarked projects count as Work. Suggested tasks follow the project for their repo. With no project for the repo, they follow its GitHub owner: Personal when every project under that owner is Personal. Marks are kept in this app's browser storage, so they don't sync between machines.
- **Unsent drafts:** a new-thread draft you haven't sent shows as a gold card at the top of Needs my attention. Click it to reopen, or press its X to discard. A thread card with unsent text in its composer turns gold and shows a pen; its hover X discards the text.
- **Usage meters:** the bottom of the rail shows a pair of bars for each account that reports limits: 5-hour on the left, weekly on the right. An account with neither, like a free monthly plan, shows the windows it has. The white line marks how far through the window you are, and usage above it turns red. Colors and initials match each account's badge in **Settings → Providers**. Hover for numbers; click for the Usage page. With a thread open, the same bars lie on their side in the strip above the card, filling left to right.
- **Update button:** with the sidebar closed, T3 Code's update button shows at the bottom of the rail during an update check, or when an update or update error is waiting. While an update runs, it widens over the board's bottom-left corner to show progress, as it does in the sidebar.
- **Sidebar:** the board closes T3 Code's sidebar once on first run and leaves it to Cmd+B after that.
- **Language:** board text is English only; it isn't wired into T3 Code's translations.

## How it's built

`scripts/build.sh` clones T3 Code at a tag, applies `patches/t3board.patch` and copies `overlay/` on top. The patch touches only two T3 Code files: `routes/_chat.tsx` and `routes/_chat.index.tsx`. Everything else is new files in `apps/web/src/board/`.
