import { useSyncExternalStore } from "react";

import { STORAGE_KEYS } from "./constants";
import { readStorage, writeStorage } from "./storage";

/**
 * The columns on the board's left that fold into the rail. Folded, each is a rail button;
 * unfolded, a column with a button to fold it back. Search, Snoozed and Settled start folded;
 * Suggested tasks starts unfolded. Either way, the choice persists across restarts and rebuilds.
 */
export type RailColumn = "search" | "snoozed" | "settled" | "suggestions";

const PANEL_COLUMNS: ReadonlyArray<RailColumn> = ["search", "snoozed", "settled"];

interface RailState {
  readonly expanded: ReadonlySet<RailColumn>;
  readonly query: string;
  /** Bumped to move the cursor into the search box. */
  readonly focusSearch: number;
}

function readExpanded(): ReadonlySet<RailColumn> {
  const expanded = new Set<RailColumn>();
  const stored = readStorage(STORAGE_KEYS.railColumnsExpanded);
  if (Array.isArray(stored)) {
    for (const column of PANEL_COLUMNS) if (stored.includes(column)) expanded.add(column);
  }
  // Suggested tasks keeps its older key, which records the opposite: folded or not.
  if (readStorage(STORAGE_KEYS.suggestionsCollapsed) !== true) expanded.add("suggestions");
  return expanded;
}

function saveExpanded(expanded: ReadonlySet<RailColumn>) {
  writeStorage(
    STORAGE_KEYS.railColumnsExpanded,
    PANEL_COLUMNS.filter((column) => expanded.has(column)),
  );
  writeStorage(STORAGE_KEYS.suggestionsCollapsed, !expanded.has("suggestions"));
}

// Module state: the board remounts between home and the card frame, and an open search (with
// its query) should still be there after closing a thread opened from it.
let state: RailState = { expanded: readExpanded(), query: "", focusSearch: 0 };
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

function setExpanded(column: RailColumn, open: boolean) {
  if (state.expanded.has(column) === open) return;
  const expanded = new Set(state.expanded);
  if (open) expanded.add(column);
  else expanded.delete(column);
  saveExpanded(expanded);
  publish({
    ...state,
    expanded,
    focusSearch: open && column === "search" ? state.focusSearch + 1 : state.focusSearch,
  });
}

/** A rail button: unfolds its column onto the board. */
export function expandRailColumn(column: RailColumn) {
  setExpanded(column, true);
}

/** A column's fold button: tucks it back into the rail. */
export function collapseRailColumn(column: RailColumn) {
  setExpanded(column, false);
}

/** The search shortcut: unfolds Search with the cursor in it, or folds it when it's open. */
export function toggleRailSearch() {
  setExpanded("search", !state.expanded.has("search"));
}

export function setRailQuery(query: string) {
  publish({ ...state, query });
}
