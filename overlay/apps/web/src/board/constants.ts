/** T3 Board: shared constants. Everything the board owns lives under `src/board/`. */

/**
 * Ctrl+Opt+Shift+Cmd+/ unfolds the Search column, or folds it. Matched on `code`, because Shift
 * turns `/` into `?` in `key`. The chord can't type anything, so it fires even while a text box
 * has focus.
 */
export const BOARD_SEARCH_SHORTCUT = {
  code: "Slash",
  ctrlKey: true,
  altKey: true,
  shiftKey: true,
  metaKey: true,
} as const;

/**
 * Ctrl+Opt+Shift+Cmd+W closes the open thread card (back to the board), whatever has focus.
 * Shift+Esc does too, unless something focused used it first. Plain Esc stays unbound.
 */
export const BOARD_CLOSE_CARD_SHORTCUT = { ...BOARD_SEARCH_SHORTCUT, code: "KeyW" } as const;

function matchesChord(
  event: KeyboardEvent,
  chord: typeof BOARD_SEARCH_SHORTCUT | typeof BOARD_CLOSE_CARD_SHORTCUT,
) {
  return (
    event.code === chord.code &&
    event.ctrlKey === chord.ctrlKey &&
    event.altKey === chord.altKey &&
    event.shiftKey === chord.shiftKey &&
    event.metaKey === chord.metaKey
  );
}

export function isBoardSearchShortcut(event: KeyboardEvent): boolean {
  return matchesChord(event, BOARD_SEARCH_SHORTCUT);
}

export function isBoardCloseCardShortcut(event: KeyboardEvent): boolean {
  return matchesChord(event, BOARD_CLOSE_CARD_SHORTCUT);
}

export function isBoardCloseCardEscape(event: KeyboardEvent): boolean {
  return (
    event.key === "Escape" &&
    event.shiftKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    !event.isComposing
  );
}

/** Browser storage keys. Stock and custom frontends share the `t3code://` origin. */
export const STORAGE_KEYS = {
  dismissedSuggestions: "t3board:suggestions:dismissed",
  snoozedSuggestions: "t3board:suggestions:snoozed",
  takenSuggestions: "t3board:suggestions:taken",
  sidebarDefaultApplied: "t3board:sidebar-default-closed",
  profiles: "t3board:profiles",
  lastCard: "t3board:last-card",
  suggestionsCollapsed: "t3board:suggestions:collapsed",
  railColumnsExpanded: "t3board:rail:expanded",
} as const;

/** Served from the Custom Frontend folder; the rebuild keeps `data/`. */
export const SUGGESTIONS_URL = "/data/suggestions.json";
export const SUGGESTIONS_POLL_MS = 60_000;
export const SUGGESTIONS_MAX_ITEMS = 50;
