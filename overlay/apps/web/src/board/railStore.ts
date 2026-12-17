import { useSyncExternalStore } from "react";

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

/** The search shortcut: always opens Search with the cursor in the box. */
export function openRailSearch() {
  publish({ ...state, panel: "search", focusSearch: state.focusSearch + 1 });
}

export function setRailQuery(query: string) {
  publish({ ...state, query });
}
