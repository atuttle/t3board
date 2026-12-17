import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import {
  resolveThreadListStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import {
  threadPullRequestsOf,
  visibleThreadPullRequests,
} from "@t3tools/client-runtime/thread-pull-requests";
import type { ThreadPullRequestLink } from "@t3tools/contracts";

export type BoardColumnId = "attention" | "working" | "coworker";

/**
 * The thread's open, non-draft pull request still waiting on a required review, if it has one.
 * Version 1 reads only the `reviewDecision` T3 already stores on PRs linked to the thread.
 */
export function pullRequestAwaitingReview(
  thread: Pick<EnvironmentThreadShell, "pullRequests" | "linkedPullRequest">,
): ThreadPullRequestLink | null {
  for (const link of visibleThreadPullRequests(threadPullRequestsOf(thread))) {
    const snapshot = link.snapshot;
    if (
      snapshot !== null &&
      snapshot.state === "open" &&
      !snapshot.isDraft &&
      snapshot.reviewDecision === "review-required"
    ) {
      return link;
    }
  }
  return null;
}

/**
 * Column for a thread that is neither snoozed nor settled (upstream's partition removed those).
 * First match: working -> Working; waiting on me or failed -> attention; open non-draft PR still
 * needing review -> coworker; anything else (finished, not settled) -> attention.
 */
export function boardColumnOf(thread: EnvironmentThreadShell): BoardColumnId {
  if (isThreadWorking(thread)) return "working";
  if (resolveThreadRequest(thread) !== null) return "attention";
  // A failed run whose runtime has gone away reads as "ready" upstream; it is still failed.
  const status = resolveThreadListStatus(thread);
  if (status === "failed" || status === "limited" || thread.latestRun?.status === "failed") {
    return "attention";
  }
  if (pullRequestAwaitingReview(thread) !== null) return "coworker";
  return "attention";
}
