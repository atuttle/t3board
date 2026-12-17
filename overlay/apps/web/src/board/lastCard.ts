import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";

import { STORAGE_KEYS } from "./constants";
import { readStorage, writeStorage } from "./storage";

// The thread the card showed last, so the board can reopen it. Kept in browser storage so a
// reload (each deploy reloads the app) doesn't forget it.

let lastCard: ScopedThreadRef | null | undefined;

export function rememberCard(threadRef: ScopedThreadRef) {
  if (
    lastCard?.environmentId === threadRef.environmentId &&
    lastCard.threadId === threadRef.threadId
  ) {
    return;
  }
  lastCard = threadRef;
  writeStorage(STORAGE_KEYS.lastCard, {
    environmentId: threadRef.environmentId,
    threadId: threadRef.threadId,
  });
}

export function readLastCard(): ScopedThreadRef | null {
  if (lastCard === undefined) {
    const raw = readStorage(STORAGE_KEYS.lastCard);
    const { environmentId, threadId } =
      typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    lastCard =
      typeof environmentId === "string" && typeof threadId === "string"
        ? scopeThreadRef(environmentId as EnvironmentId, threadId as ThreadId)
        : null;
  }
  return lastCard;
}
