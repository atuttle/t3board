import {
  deriveThreadListShelves,
  resolveOlderSettledScopes,
  THREAD_LIST_SETTLED_PAGE_COUNT,
} from "@t3tools/client-runtime/state/thread-list";
import { useMessages } from "gt-react";
import { useState } from "react";

import { useServerConfigs } from "~/state/entities";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "~/state/olderSettledShelf";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";

import { BoardRow, SmallButton } from "../BoardRow";
import { threadShellKey, useOpenThread, type BoardData } from "../useBoardData";

/**
 * Settled threads, newest first. Older pages load through upstream's older-settled shelf, the
 * same one the sidebar's Settled shelf uses, so rows the shell leaves out still show up.
 */
export function SettledPanel({ data }: { readonly data: BoardData }) {
  const m = useMessages();
  const openThread = useOpenThread();
  const serverConfigs = useServerConfigs();
  const [visibleCount, setVisibleCount] = useState(THREAD_LIST_SETTLED_PAGE_COUNT);
  const { partition } = data;

  const shelf = useOlderSettledShelf({
    scopes: resolveOlderSettledScopes({ environmentIds: [...serverConfigs.keys()] }),
    expanded: true,
    visibleCount,
  });
  const shelves = deriveThreadListShelves({
    workingThreads: [],
    snoozedThreads: [],
    settledThreads: partition.settledThreads,
    workingShelfExpanded: false,
    snoozedShelfExpanded: false,
    settledShelfExpanded: true,
    workingRouteThreadKey: null,
    parkedRouteThreadKey: null,
    settledLimit: visibleCount,
    isListedSettled: shelf.isListed,
    unloadedSettledCount: shelf.unloadedCount(partition.visibleThreads),
  });
  const failedShort = useOlderSettledShelfGrowth(shelf, shelves.listedSettledThreads);
  // Older pages come from the server unfiltered; keep the open tab's.
  const rows = shelves.renderedSettledThreads.filter(
    (thread) => data.profileOf(thread) === data.profile,
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
      {rows.length === 0 && !shelf.loading ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">No settled threads.</p>
      ) : (
        <ul>
          {rows.map((thread) => (
            <BoardRow
              key={threadShellKey(thread)}
              project={data.projectOf(thread)}
              title={thread.title}
              note={formatRelativeTimeLabel(thread.settledAt ?? thread.updatedAt, m)}
              onOpen={() => openThread(thread)}
            />
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
        {shelf.loading ? <span>Loading…</span> : null}
        {failedShort ? (
          <>
            <span>Couldn't load older threads.</span>
            <SmallButton onClick={shelf.retry}>Retry</SmallButton>
          </>
        ) : null}
        {!shelf.loading && !failedShort && shelves.hiddenSettledCount > 0 ? (
          <SmallButton
            onClick={() => setVisibleCount((count) => count + THREAD_LIST_SETTLED_PAGE_COUNT)}
          >
            Show {Math.min(shelves.hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT)} more
          </SmallButton>
        ) : null}
      </div>
    </div>
  );
}
