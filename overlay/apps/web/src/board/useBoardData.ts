import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  partitionThreadList,
  type ThreadListPartition,
} from "@t3tools/client-runtime/state/thread-list";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { useSnoozeWakeClock } from "~/components/Sidebar.logic";
import { useDelegatedUnderParent, useProjects, useQuietThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";

import {
  projectKey,
  threadProfile,
  useActiveProfile,
  useProfileMarks,
  type Profile,
} from "./profilesStore";

export interface BoardData {
  readonly partition: ThreadListPartition<EnvironmentThreadShell>;
  /** Neither snoozed nor settled; each column picks its own with `boardColumnOf`. */
  readonly openThreads: ReadonlyArray<EnvironmentThreadShell>;
  readonly projectOf: (
    thread: Pick<EnvironmentThreadShell, "environmentId" | "projectId">,
  ) => EnvironmentProject | null;
  readonly snoozedKeys: ReadonlySet<string>;
  readonly settledKeys: ReadonlySet<string>;
  /** The open tab; everything above is already limited to it. */
  readonly profile: Profile;
  readonly profileOf: (
    thread: Pick<EnvironmentThreadShell, "environmentId" | "id" | "projectId">,
  ) => Profile;
  /** Every thread, either tab, by `threadShellKey`: is it still going, and when did it end. */
  readonly threadEnds: ReadonlyMap<string, ThreadEnd>;
  /** PR and issue URLs linked to threads, either tab, as `linkKey` gives them → those threads' keys. */
  readonly linkedUrls: ReadonlyMap<string, ReadonlyArray<string>>;
}

/** GitHub serves the same page with or without a trailing slash, in any letter case. */
export function linkKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

/** A suggestion that already has a thread is on the board; suggesting it again is noise. */
function threadLinkedUrls(
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const urls = new Map<string, string[]>();
  for (const thread of threads) {
    const key = threadShellKey(thread);
    const add = (url: string) => {
      const keys = urls.get(linkKey(url));
      if (!keys) urls.set(linkKey(url), [key]);
      else if (!keys.includes(key)) keys.push(key);
    };
    for (const link of thread.pullRequests) {
      if (link.source !== "stack-dismissed") add(link.url);
    }
    if (thread.branchPullRequest) add(thread.branchPullRequest.url);
    for (const link of thread.issues ?? []) add(link.url);
  }
  return urls;
}

/** `open` false once the thread is settled or archived; `endedAt` is when, if known. */
export interface ThreadEnd {
  readonly open: boolean;
  readonly endedAt: string | null;
}

// Settled is upstream's partition rule (`settledOverride === "settled"`), read off the shell here
// because delegated threads never reach the partition.
function threadEnd(thread: EnvironmentThreadShell): ThreadEnd {
  if (thread.archivedAt !== null) return { open: false, endedAt: thread.archivedAt };
  if (thread.settledOverride === "settled") return { open: false, endedAt: thread.settledAt };
  return { open: true, endedAt: null };
}

export function threadShellKey(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/**
 * Threads placed on the board. Snoozed and settled come from upstream's own partition (the same
 * one the sidebar uses), so the board never re-derives those rules.
 * `live` follows streaming updates, as the sidebar does while it searches. Only threads of the open
 * Work / Personal tab go in, so every column and panel follows the tab.
 */
export function useBoardData(live: boolean): BoardData {
  const allThreads = useQuietThreadShells(live);
  const marks = useProfileMarks();
  const profile = useActiveProfile();
  const profileOf: BoardData["profileOf"] = (thread) =>
    threadProfile(
      marks,
      threadShellKey(thread),
      projectKey({ environmentId: thread.environmentId, projectId: thread.projectId }),
    );
  const threads = allThreads.filter((thread) => profileOf(thread) === profile);
  const delegatedUnderParent = useDelegatedUnderParent();
  const projects = useProjects();
  // Advances exactly when a snooze passes, so a woken thread is placed again on time.
  const snoozeClockMs = useSnoozeWakeClock(threads);

  const partition = partitionThreadList({
    threads,
    now: new Date(snoozeClockMs).toISOString(),
    delegatedUnderParent,
    workingShelfEnabled: true,
  });

  const threadEnds = new Map(
    allThreads.map((thread) => [threadShellKey(thread), threadEnd(thread)] as const),
  );
  const projectByKey = new Map(
    projects.map(
      (project) =>
        [
          projectKey({ environmentId: project.environmentId, projectId: project.id }),
          project,
        ] as const,
    ),
  );
  return {
    partition,
    openThreads: [
      ...partition.pinnedThreads,
      ...partition.activeThreads,
      ...partition.workingThreads,
    ],
    projectOf: (thread) =>
      projectByKey.get(
        projectKey({ environmentId: thread.environmentId, projectId: thread.projectId }),
      ) ?? null,
    snoozedKeys: new Set(partition.snoozedThreads.map(threadShellKey)),
    settledKeys: new Set(partition.settledThreads.map(threadShellKey)),
    profile,
    profileOf,
    threadEnds,
    linkedUrls: threadLinkedUrls(allThreads),
  };
}

export function useOpenThread() {
  const navigate = useNavigate();
  return (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
  };
}

/** Wall-clock time that advances once a minute, for "wakes in" and "ago" labels. */
export function useMinuteClock(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a minute ticker keeps relative labels current
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return nowMs;
}
