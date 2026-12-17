import { useSyncExternalStore } from "react";

import { STORAGE_KEYS, SUGGESTIONS_POLL_MS, SUGGESTIONS_URL } from "./constants";
import { readStorage, writeStorage } from "./storage";
import { parseSuggestionsFile, type Suggestion } from "./suggestionsFile";

// The file is read every minute and on window focus while a board is mounted. Module state, so
// the board remounting between home and the card frame keeps the last good list.

export interface SuggestionsFileState {
  /** The last good list, in file order. */
  readonly items: ReadonlyArray<Suggestion>;
  /** When the writer made that list (ISO); null before the first good read or with no file. */
  readonly generatedAt: string | null;
  /** Shown small under the column: the file is unreadable, or some items were skipped. */
  readonly warning: string | null;
}

let fileState: SuggestionsFileState = { items: [], generatedAt: null, warning: null };
const fileListeners = new Set<() => void>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastFetchAt = 0;
let inFlight: Promise<void> | null = null;

function publishFile(next: SuggestionsFileState) {
  if (
    next.warning === fileState.warning &&
    next.generatedAt === fileState.generatedAt &&
    sameItems(next.items, fileState.items)
  ) {
    return;
  }
  fileState = next;
  for (const listener of fileListeners) listener();
}

// Each poll parses a fresh list; an unchanged file shouldn't re-render the board.
function sameItems(a: SuggestionsFileState["items"], b: SuggestionsFileState["items"]) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

async function readSuggestionsFile(): Promise<void> {
  lastFetchAt = Date.now();
  let response: Response;
  try {
    response = await fetch(SUGGESTIONS_URL, { cache: "no-store" });
  } catch (error) {
    console.warn("[t3board] could not read suggestions.json", error);
    publishFile({ ...fileState, warning: "Couldn't read suggestions.json" });
    return;
  }
  // No file means no suggestions. A dev server may answer a missing file with the app's page.
  const contentType = response.headers.get("content-type") ?? "";
  if (response.status === 404 || (response.ok && contentType.includes("text/html"))) {
    publishFile({ items: [], generatedAt: null, warning: null });
    return;
  }
  if (!response.ok) {
    publishFile({ ...fileState, warning: `suggestions.json answered ${response.status}` });
    return;
  }
  const result = parseSuggestionsFile(await response.text());
  if (!result.ok) {
    console.warn(`[t3board] ${result.error}; keeping the last good list`);
    publishFile({ ...fileState, warning: result.error });
    return;
  }
  publishFile({
    items: result.items,
    generatedAt: result.generatedAt,
    warning:
      result.skipped > 0
        ? `${result.skipped} suggestion${result.skipped === 1 ? "" : "s"} skipped (bad id, title or url)`
        : null,
  });
}

function refreshSuggestions(minAgeMs = 0) {
  if (inFlight !== null || Date.now() - lastFetchAt < minAgeMs) return;
  inFlight = readSuggestionsFile().finally(() => {
    inFlight = null;
  });
}

const onFocus = () => refreshSuggestions();
const onVisibility = () => {
  if (document.visibilityState === "visible") refreshSuggestions();
};

function subscribeFile(listener: () => void) {
  fileListeners.add(listener);
  if (fileListeners.size === 1) {
    // A remount between home and the card frame shouldn't refetch.
    refreshSuggestions(5_000);
    pollTimer = setInterval(() => refreshSuggestions(), SUGGESTIONS_POLL_MS);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    fileListeners.delete(listener);
    if (fileListeners.size === 0) {
      if (pollTimer !== null) clearInterval(pollTimer);
      pollTimer = null;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

export function useSuggestionsFile(): SuggestionsFileState {
  return useSyncExternalStore(subscribeFile, () => fileState);
}

// No and Snooze live in browser storage only. The writer never sees them.

export interface SuggestionChoices {
  /** Ids the user said No to; hidden for good. */
  readonly dismissed: ReadonlySet<string>;
  /** Snoozed ids and when each wakes (ISO). May include passed times; compare with `clockMs`. */
  readonly snoozed: ReadonlyMap<string, string>;
  /** Advances when a snooze passes, so readers re-place woken items. */
  readonly clockMs: number;
}

function loadChoices(clockMs: number): SuggestionChoices {
  const dismissedRaw = readStorage(STORAGE_KEYS.dismissedSuggestions);
  const snoozedRaw = readStorage(STORAGE_KEYS.snoozedSuggestions);
  const dismissed = new Set(
    Array.isArray(dismissedRaw) ? dismissedRaw.filter((id) => typeof id === "string") : [],
  );
  const snoozed = new Map<string, string>();
  if (typeof snoozedRaw === "object" && snoozedRaw !== null && !Array.isArray(snoozedRaw)) {
    for (const [id, until] of Object.entries(snoozedRaw)) {
      if (typeof until === "string" && !Number.isNaN(Date.parse(until))) snoozed.set(id, until);
    }
  }
  return { dismissed, snoozed, clockMs };
}

let choices: SuggestionChoices | null = null;
const choiceListeners = new Set<() => void>();
let wakeTimer: ReturnType<typeof setTimeout> | null = null;

function currentChoices(): SuggestionChoices {
  choices ??= loadChoices(Date.now());
  return choices;
}

/** Re-arms one timer for the next snooze to pass. */
function armWakeTimer() {
  if (wakeTimer !== null) clearTimeout(wakeTimer);
  wakeTimer = null;
  const state = currentChoices();
  let next = Number.POSITIVE_INFINITY;
  for (const until of state.snoozed.values()) {
    const at = Date.parse(until);
    if (at > state.clockMs && at < next) next = at;
  }
  if (!Number.isFinite(next)) return;
  // setTimeout overflows past ~24.8 days; wake early and re-check.
  const delay = Math.min(Math.max(0, next - Date.now()) + 50, 2 ** 31 - 1);
  wakeTimer = setTimeout(() => publishChoices({ ...currentChoices(), clockMs: Date.now() }), delay);
}

function publishChoices(next: SuggestionChoices) {
  choices = next;
  armWakeTimer();
  for (const listener of choiceListeners) listener();
}

function saveChoices(next: Omit<SuggestionChoices, "clockMs">) {
  const now = Date.now();
  // Passed snoozes are history; drop them so storage doesn't grow.
  const snoozed = new Map([...next.snoozed].filter(([, until]) => Date.parse(until) > now));
  writeStorage(STORAGE_KEYS.dismissedSuggestions, [...next.dismissed]);
  writeStorage(STORAGE_KEYS.snoozedSuggestions, Object.fromEntries(snoozed));
  publishChoices({ dismissed: next.dismissed, snoozed, clockMs: now });
}

const onStorage = (event: StorageEvent) => {
  if (
    event.key === null ||
    event.key === STORAGE_KEYS.dismissedSuggestions ||
    event.key === STORAGE_KEYS.snoozedSuggestions
  ) {
    publishChoices(loadChoices(Date.now()));
  }
};

function subscribeChoices(listener: () => void) {
  choiceListeners.add(listener);
  if (choiceListeners.size === 1) {
    // Another window of the app may have changed them while none was listening.
    publishChoices(loadChoices(Date.now()));
    window.addEventListener("storage", onStorage);
  }
  return () => {
    choiceListeners.delete(listener);
    if (choiceListeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      if (wakeTimer !== null) clearTimeout(wakeTimer);
      wakeTimer = null;
    }
  };
}

export function useSuggestionChoices(): SuggestionChoices {
  return useSyncExternalStore(subscribeChoices, currentChoices);
}

export function isSuggestionSnoozed(choicesState: SuggestionChoices, id: string): boolean {
  const until = choicesState.snoozed.get(id);
  return until !== undefined && Date.parse(until) > choicesState.clockMs;
}

export function dismissSuggestion(id: string) {
  const state = currentChoices();
  const snoozed = new Map(state.snoozed);
  snoozed.delete(id);
  saveChoices({ dismissed: new Set(state.dismissed).add(id), snoozed });
}

export function snoozeSuggestion(id: string, snoozedUntil: string) {
  const state = currentChoices();
  saveChoices({
    dismissed: state.dismissed,
    snoozed: new Map(state.snoozed).set(id, snoozedUntil),
  });
}

export function wakeSuggestion(id: string) {
  const state = currentChoices();
  const snoozed = new Map(state.snoozed);
  snoozed.delete(id);
  saveChoices({ dismissed: state.dismissed, snoozed });
}
