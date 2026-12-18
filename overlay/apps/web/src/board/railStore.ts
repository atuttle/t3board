import { useSyncExternalStore } from "react";

import { STORAGE_KEYS } from "./constants";
import { readStorage, writeStorage } from "./storage";

export type RailPanel = "search" | "snoozed" | "settled";

interface RailState {
  readonly panel: RailPanel | null;
  readonly query: string;
  /** Bumped to move the cursor into the search box. */
  readonly focusSearch: number;
}

// Module state: the board remounts between home and the card frame, and an open search (with
// its query) should still be there after closing a thread opened from it.
let state: RailState = { panel: null, query: "", focusSearch: 0 };
const listeners = new Set<() => void>();

function publish(next: RailState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRailState(): RailState {
  return useSyncExternalStore(subscribe, () => state);
}

/** A rail button: opens its panel, or closes it when it's already open. */
export function toggleRailPanel(panel: RailPanel) {
  const opening = state.panel !== panel;
  publish({
    ...state,
    panel: opening ? panel : null,
    focusSearch: opening && panel === "search" ? state.focusSearch + 1 : state.focusSearch,
  });
}

export function closeRailPanel() {
  if (state.panel !== null) publish({ ...state, panel: null });
}

export function setRailQuery(query: string) {
  publish({ ...state, query });
}

// The suggestions column, folded into the rail or not. Unlike the panels, this persists: open
// until you collapse it, then collapsed across restarts and rebuilds until you open it again.
let suggestionsCollapsed = readStorage(STORAGE_KEYS.suggestionsCollapsed) === true;
const collapseListeners = new Set<() => void>();

function subscribeCollapse(listener: () => void) {
  collapseListeners.add(listener);
  return () => {
    collapseListeners.delete(listener);
  };
}

export function useSuggestionsCollapsed(): boolean {
  return useSyncExternalStore(subscribeCollapse, () => suggestionsCollapsed);
}

export function setSuggestionsCollapsed(collapsed: boolean) {
  if (collapsed === suggestionsCollapsed) return;
  suggestionsCollapsed = collapsed;
  writeStorage(STORAGE_KEYS.suggestionsCollapsed, collapsed);
  for (const listener of collapseListeners) listener();
}
