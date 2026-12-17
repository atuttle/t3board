import { useSyncExternalStore } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";

import { STORAGE_KEYS } from "./constants";
import { readStorage, writeStorage } from "./storage";
import type { Suggestion } from "./suggestionsFile";
import { linkKey, type BoardData } from "./useBoardData";

// Hidden while its "New thread" draft or thread, or a thread linked to its URL, is still going.
// Back once all are done and a file made after the last one ended still lists it.
// Which thread came from which suggestion is browser storage only, like No and Snooze.

interface TakenSuggestion {
  readonly draftId: string;
  /** `threadShellKey` of the thread the draft becomes when sent. */
  readonly threadKey: string;
}

type TakenMap = ReadonlyMap<string, TakenSuggestion>;

function loadTaken(): TakenMap {
  const raw = readStorage(STORAGE_KEYS.takenSuggestions);
  const taken = new Map<string, TakenSuggestion>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return taken;
  for (const [id, entry] of Object.entries(raw)) {
    if (typeof entry !== "object" || entry === null) continue;
    const { draftId, threadKey } = entry as Record<string, unknown>;
    if (typeof draftId === "string" && typeof threadKey === "string") {
      taken.set(id, { draftId, threadKey });
    }
  }
  return taken;
}

let taken: TakenMap | null = null;
const listeners = new Set<() => void>();

function currentTaken(): TakenMap {
  taken ??= loadTaken();
  return taken;
}

function saveTaken(next: TakenMap) {
  taken = next;
  writeStorage(STORAGE_KEYS.takenSuggestions, Object.fromEntries(next));
  for (const listener of listeners) listener();
}

const onStorage = (event: StorageEvent) => {
  if (event.key !== null && event.key !== STORAGE_KEYS.takenSuggestions) return;
  taken = loadTaken();
  for (const listener of listeners) listener();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    taken = loadTaken();
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function takeSuggestion(id: string, draftId: string, threadKey: string) {
  saveTaken(new Map(currentTaken()).set(id, { draftId, threadKey }));
}

export interface SuggestionWorkInput {
  readonly suggestion: Pick<Suggestion, "id" | "url">;
  readonly taken: TakenMap;
  /** Draft ids that still exist. */
  readonly hasDraft: (draftId: string) => boolean;
  readonly threadEnds: BoardData["threadEnds"];
  readonly linkedUrls: BoardData["linkedUrls"];
  /** When the suggestions file was made (ISO), or null. */
  readonly generatedAt: string | null;
}

/** True while a draft or thread is acting on the suggestion, so the column leaves it out. */
export function isSuggestionBeingWorked(input: SuggestionWorkInput): boolean {
  const { suggestion, taken, threadEnds } = input;
  const threadKeys = [...(input.linkedUrls.get(linkKey(suggestion.url)) ?? [])];
  const entry = taken.get(suggestion.id);
  if (entry) {
    if (input.hasDraft(entry.draftId)) return true;
    threadKeys.push(entry.threadKey);
  }
  // A thread no longer listed was deleted (or its draft discarded unsent): done, time unknown.
  let lastEnd: number | null = null;
  for (const key of threadKeys) {
    const end = threadEnds.get(key);
    if (!end) continue;
    if (end.open) return true;
    const endedAt = end.endedAt === null ? Number.NaN : Date.parse(end.endedAt);
    if (!Number.isNaN(endedAt) && (lastEnd === null || endedAt > lastEnd)) lastEnd = endedAt;
  }
  if (lastEnd === null) return false;
  return input.generatedAt === null || Date.parse(input.generatedAt) <= lastEnd;
}

export function useSuggestionWorkCheck(
  data: Pick<BoardData, "threadEnds" | "linkedUrls">,
  generatedAt: string | null,
): (suggestion: Pick<Suggestion, "id" | "url">) => boolean {
  const taken = useSyncExternalStore(subscribe, currentTaken);
  const drafts = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  return (suggestion) =>
    isSuggestionBeingWorked({
      suggestion,
      taken,
      hasDraft: (draftId) => draftId in drafts,
      threadEnds: data.threadEnds,
      linkedUrls: data.linkedUrls,
      generatedAt,
    });
}
