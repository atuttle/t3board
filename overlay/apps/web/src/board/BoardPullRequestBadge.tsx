import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import { useMessages } from "gt-react";
import type { MouseEvent, ReactElement } from "react";

import {
  prStatusIndicator,
  ThreadPullRequestBadgeControl,
  useLinkedThreadPullRequestWithSupport,
} from "~/components/ThreadStatusIndicators";
import { InlineButton } from "~/components/ui/button";
import { useSupportsMultiplePullRequests } from "~/hooks/useSupportsMultiplePullRequests";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { useRightPanelStore } from "~/rightPanelStore";
import { useSharedThreadPullRequestBadge } from "~/state/pullRequests";

/**
 * The linked-PR badge from upstream's sidebar rows (number, open/merged/closed state, stack
 * count), wired the same way: the badge opens the PR, and a PR picked from its list, or the list
 * itself, opens in the thread's right panel, which opens the thread's card first.
 */
export function useBoardPullRequestBadge(
  thread: EnvironmentThreadShell,
  onOpenThread: () => void,
): ReactElement | null {
  const messages = useMessages();
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const supportsMultiple = useSupportsMultiplePullRequests(thread.environmentId);
  const linked = useLinkedThreadPullRequestWithSupport(
    thread.environmentId,
    thread.linkedPullRequest,
    true,
    thread.pullRequests,
    thread.branchPullRequest,
    thread.projectId,
    supportsMultiple,
  );
  const badge = useSharedThreadPullRequestBadge(
    thread.environmentId,
    thread.projectId,
    supportsMultiple ? thread.pullRequests : undefined,
  );
  const openPrLink = useOpenPrLink();
  const pr = linked?.pr ?? null;
  const current = supportsMultiple
    ? resolveThreadCurrentPullRequestLink(thread.pullRequests)
    : null;
  if (badge?.kind !== "stack" && !pr && !current) return null;

  // The sidebar opens the right panel only from inside a thread; the board never is.
  const openPullRequest = (event: MouseEvent<HTMLElement>, targetUrl?: string) => {
    const url = targetUrl ?? pr?.url ?? current?.url;
    if (!url) return;
    const inPanel = targetUrl !== undefined;
    if (openPrLink(event, url, inPanel ? threadRef : undefined) && inPanel) onOpenThread();
  };
  const openList = () => {
    useRightPanelStore.getState().open(threadRef, "pull-requests");
    onOpenThread();
  };

  return (
    // The card opens on click; the badge's own clicks must not reach it.
    <span
      className="inline-flex min-w-0 shrink-0"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <ThreadPullRequestBadgeControl
        render={<InlineButton />}
        badge={badge}
        environmentId={thread.environmentId}
        projectId={thread.projectId}
        pullRequests={thread.pullRequests}
        number={pr?.number ?? current?.number}
        url={pr?.url ?? current?.url}
        status={prStatusIndicator(pr, linked?.sourceControlProvider, messages)}
        onOpenList={openList}
        onOpenPullRequest={openPullRequest}
        side="right"
      />
    </span>
  );
}
