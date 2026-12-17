import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { snoozeWakeLabel } from "@t3tools/client-runtime/state/thread-settled";
import { useMessages } from "gt-react";

import { useThreadActions } from "~/hooks/useThreadActions";
import { toastManager } from "~/components/ui/toast";

import { BoardRow, PanelHeading, SmallButton } from "../BoardRow";
import type { Suggestion } from "../suggestionsFile";
import { wakeSuggestion } from "../suggestionsStore";
import { threadShellKey, useMinuteClock, useOpenThread, type BoardData } from "../useBoardData";

/** Snoozed threads (upstream's `effectiveSnoozed`, via the partition) and snoozed suggestions. */
export function SnoozedPanel({
  data,
  snoozedSuggestions,
}: {
  readonly data: BoardData;
  readonly snoozedSuggestions: ReadonlyArray<{
    readonly suggestion: Suggestion;
    readonly until: string;
  }>;
}) {
  const m = useMessages();
  const { unsnoozeThread } = useThreadActions();
  const openThread = useOpenThread();
  const now = new Date(useMinuteClock()).toISOString();
  const wakeNote = (until: string) => {
    const label = snoozeWakeLabel(until, { now }, m);
    return label === "∞" ? "until woken" : `wakes in ${label}`;
  };
  const threads = data.partition.snoozedThreads;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
      <PanelHeading>Threads</PanelHeading>
      {threads.length === 0 ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">No snoozed threads.</p>
      ) : (
        <ul>
          {threads.map((thread) => (
            <BoardRow
              key={threadShellKey(thread)}
              project={data.projectOf(thread)}
              title={thread.title}
              note={thread.snoozedUntil ? wakeNote(thread.snoozedUntil) : ""}
              onOpen={() => openThread(thread)}
              action={
                <SmallButton
                  label="Wake now"
                  onClick={() => {
                    void unsnoozeThread(scopeThreadRef(thread.environmentId, thread.id)).then(
                      (result) => {
                        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
                          console.error(
                            "[t3board] could not wake thread",
                            squashAtomCommandFailure(result),
                          );
                          toastManager.add({ type: "error", title: "Couldn't wake thread" });
                        }
                      },
                    );
                  }}
                >
                  Wake
                </SmallButton>
              }
            />
          ))}
        </ul>
      )}

      <PanelHeading>Suggestions</PanelHeading>
      {snoozedSuggestions.length === 0 ? (
        <p className="px-2 py-1 text-xs text-muted-foreground">No snoozed suggestions.</p>
      ) : (
        <ul>
          {snoozedSuggestions.map(({ suggestion, until }) => (
            <BoardRow
              key={suggestion.id}
              project={null}
              title={suggestion.title}
              note={wakeNote(until)}
              action={
                <SmallButton label="Wake now" onClick={() => wakeSuggestion(suggestion.id)}>
                  Wake
                </SmallButton>
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}
