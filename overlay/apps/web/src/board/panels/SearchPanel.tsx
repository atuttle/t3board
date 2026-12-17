import { searchThreadList } from "@t3tools/client-runtime/state/thread-list";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import { snoozeWakeLabel } from "@t3tools/client-runtime/state/thread-settled";
import { useMessages } from "gt-react";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useConnectedEnvironmentIds } from "~/state/environments";
import { useThreadSearch } from "~/state/queries";
import { formatRelativeTimeLabel } from "~/timestampFormat";

import { BoardRow, PanelHeading } from "../BoardRow";
import { setRailQuery, useRailState } from "../railStore";
import { threadShellKey, useMinuteClock, useOpenThread, type BoardData } from "../useBoardData";

/**
 * Upstream's thread search: titles (ranked as the sidebar ranks them) plus message hits from the
 * server, which also brings in older settled threads this client hasn't loaded.
 */
export function SearchPanel({ data }: { readonly data: BoardData }) {
  const m = useMessages();
  const { query, focusSearch } = useRailState();
  const inputRef = useRef<HTMLInputElement>(null);
  const openThread = useOpenThread();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const search = useThreadSearch(connectedEnvironmentIds, query);
  const nowMs = useMinuteClock();
  const now = new Date(nowMs).toISOString();

  const focusedFor = useRef<number | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves the cursor into the box when the panel opens or the shortcut asks again
  useEffect(() => {
    if (focusedFor.current === focusSearch) return;
    focusedFor.current = focusSearch;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusSearch]);

  const { titleMatches, contentMatches } = searchThreadList(
    data.partition.searchableThreads,
    query,
    new Set(search.matches.map(threadSearchMatchKey)),
    nowMs,
    {
      projectTitleOf: (thread) => data.projectOf(thread)?.title ?? null,
      titleLimit: 50,
    },
  );
  const results = [...titleMatches, ...contentMatches];
  const trimmed = query.trim();
  const renderRow = (thread: (typeof results)[number]) => {
    const key = threadShellKey(thread);
    const note = data.snoozedKeys.has(key)
      ? `wakes in ${snoozeWakeLabel(thread.snoozedUntil ?? now, { now }, m)}`
      : data.settledKeys.has(key)
        ? `settled ${formatRelativeTimeLabel(thread.settledAt ?? thread.updatedAt, undefined, m)}`
        : formatRelativeTimeLabel(thread.updatedAt, undefined, m);
    return (
      <BoardRow
        key={key}
        project={data.projectOf(thread)}
        title={thread.title}
        note={note}
        onOpen={() => openThread(thread)}
      />
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search threads and messages"
          className="min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
          onChange={(event) => setRailQuery(event.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {trimmed.length === 0 ? null : results.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            {search.isPending ? "Searching…" : search.failed ? "Search failed." : "No matches."}
          </p>
        ) : (
          <>
            {titleMatches.length > 0 && contentMatches.length > 0 ? (
              <PanelHeading>Titles</PanelHeading>
            ) : null}
            <ul>{titleMatches.map(renderRow)}</ul>
            {contentMatches.length > 0 ? <PanelHeading>Messages</PanelHeading> : null}
            <ul>{contentMatches.map(renderRow)}</ul>
            {search.isPending ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">Searching…</p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
