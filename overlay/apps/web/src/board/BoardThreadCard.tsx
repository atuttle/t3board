import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  resolveThreadProviderStack,
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useMessages } from "gt-react";
import { EllipsisIcon, SquarePenIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, type MouseEvent, type ReactNode } from "react";

import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { sidebarProviderEntriesAtom } from "~/components/Sidebar";
import {
  draftPenClassName,
  draftSurfaceClassName,
  SidebarProviderStack,
} from "~/components/sidebar/SidebarThreadRow";
import { useThreadHasUnsentDraft } from "~/composerDraftStore";
import { discardComposerDraft } from "~/lib/discardComposerDraft";
import { resolveThreadStatusPill } from "~/components/Sidebar.logic";
import { toastManager } from "~/components/ui/toast";
import { useThreadActionMenu } from "~/hooks/useThreadActionMenu";
import { readLocalApi } from "~/localApi";
import { cn } from "~/lib/utils";
import { useEnvironmentMachines, useEnvironments } from "~/state/environments";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";

import { pullRequestAwaitingReview, type BoardColumnId } from "./boardColumns";
import { useBoardPullRequestBadge } from "./BoardPullRequestBadge";
import {
  markProject,
  markThread,
  projectKey,
  projectProfile,
  PROFILES,
  useProfileMarks,
  type Profile,
  type ProfileMarks,
} from "./profilesStore";

export interface ThreadMenuRequest {
  readonly id: number;
  readonly threadRef: ScopedThreadRef;
  readonly projectCwd: string | null;
  readonly projectKey: string;
  readonly projectTitle: string | null;
  readonly position: { readonly x: number; readonly y: number };
}

const PROFILE_ITEM = "t3board:profile:";

function profileTitle(profile: Profile) {
  return PROFILES.find((entry) => entry.id === profile)!.title;
}

/** The Work / Personal submenu appended to upstream's thread menu. */
function profileMenu(state: ProfileMarks, request: ThreadMenuRequest) {
  const own = state.threads.get(scopedThreadKey(request.threadRef)) ?? null;
  const ofProject = projectProfile(state, request.projectKey);
  return {
    id: `${PROFILE_ITEM}menu`,
    label: "Work / Personal",
    separatorBefore: true,
    children: [
      { id: `${PROFILE_ITEM}thread-header`, label: "This thread", header: true },
      ...PROFILES.map((profile) => ({
        id: `${PROFILE_ITEM}thread:${profile.id}`,
        label: profile.title,
        checked: own === profile.id,
      })),
      {
        id: `${PROFILE_ITEM}thread:project`,
        label: `Same as project (${profileTitle(ofProject)})`,
        checked: own === null,
      },
      {
        id: `${PROFILE_ITEM}project-header`,
        label: request.projectTitle ? `Project: ${request.projectTitle}` : "Project",
        header: true,
        separatorBefore: true,
      },
      ...PROFILES.map((profile) => ({
        id: `${PROFILE_ITEM}project:${profile.id}`,
        label: profile.title,
        checked: ofProject === profile.id,
      })),
    ],
  };
}

function runProfileItem(id: string, request: ThreadMenuRequest) {
  const [scope, value] = id.slice(PROFILE_ITEM.length).split(":");
  if (scope === "thread") {
    const profile = value === "work" || value === "personal" ? value : null;
    markThread(scopedThreadKey(request.threadRef), profile);
    toastManager.add({
      type: "success",
      title: profile ? `Thread moved to ${profileTitle(profile)}` : "Thread follows its project",
    });
  } else if (scope === "project" && (value === "work" || value === "personal")) {
    markProject(request.projectKey, value);
    toastManager.add({
      type: "success",
      title: `${request.projectTitle ?? "Project"} moved to ${profileTitle(value)}`,
      description: "Its threads follow, except ones marked on their own.",
    });
  }
}

/**
 * One instance of upstream's thread action menu (settle, snooze, pin, archive, ...) for the whole
 * board, retargeted per request, instead of one heavy hook per card.
 */
export function ThreadMenuHost({ request }: { readonly request: ThreadMenuRequest | null }) {
  const marks = useProfileMarks();
  const { readMenu } = useThreadActionMenu({
    threadRef: request?.threadRef ?? null,
    projectCwd: request?.projectCwd ?? null,
    canShareWithGuest: false,
  });
  // Runs after the render that retargeted the hook, so the menu is for the requested thread.
  // Upstream's own items plus the Work / Personal submenu, in one native menu.
  const open = useEffectEvent(async () => {
    const api = readLocalApi();
    const menu = readMenu();
    if (request === null || !api || !menu) return;
    let clicked: string | null;
    try {
      clicked = await api.contextMenu.show<string>(
        [...menu.items, profileMenu(marks, request)],
        request.position,
      );
    } catch (error) {
      console.error("[t3board] thread menu failed", error);
      return;
    }
    if (clicked === null) return;
    if (clicked.startsWith(PROFILE_ITEM)) runProfileItem(clicked, request);
    else await menu.run(clicked as Parameters<typeof menu.run>[0]);
  });
  const requestId = request?.id ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the native menu for the latest request once the hook targets its thread
  useEffect(() => {
    if (requestId !== null) void open();
  }, [requestId]);
  return null;
}

export function BoardThreadCard({
  thread,
  project,
  column,
  onOpen,
  onMenu,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly project: EnvironmentProject | null;
  readonly column: BoardColumnId;
  readonly onOpen: () => void;
  readonly onMenu: (request: Omit<ThreadMenuRequest, "id">) => void;
}) {
  const m = useMessages();
  const pill = resolveThreadStatusPill({ thread });
  const pr = column === "coworker" ? pullRequestAwaitingReview(thread) : null;
  const prBadge = useBoardPullRequestBadge(thread, onOpen);
  const working = column === "working";
  const environment = useThreadEnvironment(thread, working);
  const modelIcon = useThreadModelIcon(thread);
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  // Text typed into this thread's composer and not sent: upstream's sidebar tints the row gold.
  const hasUnsentDraft = useThreadHasUnsentDraft(threadRef);
  const menuAt = (position: { x: number; y: number }) =>
    onMenu({
      threadRef,
      projectCwd: project?.workspaceRoot ?? null,
      projectKey: projectKey({ environmentId: thread.environmentId, projectId: thread.projectId }),
      projectTitle: project?.title ?? null,
      position,
    });

  return (
    <li
      role="button"
      tabIndex={0}
      data-t3board-thread=""
      // isolate: upstream's model icon is z-30; keep it from painting over the open card and panels.
      className="group/card isolate cursor-default overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-xs outline-hidden hover:border-ring/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        menuAt({ x: event.clientX, y: event.clientY });
      }}
    >
      <div className={cn("p-2.5", hasUnsentDraft && draftSurfaceClassName)}>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {hasUnsentDraft ? (
            <SquarePenIcon aria-label="Unsent draft" role="img" className={draftPenClassName} />
          ) : null}
          {project ? <ProjectFavicon project={project} className="size-3.5" defer /> : null}
          <span className="min-w-0 truncate">{project?.title ?? ""}</span>
          {/* Working cards show the model icon on the bottom line instead. */}
          <span className="ms-auto flex shrink-0 items-center gap-1.5 tabular-nums">
            {working ? null : modelIcon}
            {formatRelativeTimeLabel(thread.updatedAt, m)}
          </span>
          {hasUnsentDraft ? (
            <button
              type="button"
              aria-label="Discard draft"
              className="-me-0.5 shrink-0 rounded p-0.5 opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                event.stopPropagation();
                discardComposerDraft(threadRef);
              }}
            >
              <XIcon className="size-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Thread actions"
            className="-me-1 shrink-0 rounded p-0.5 opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 hover:bg-accent focus-visible:opacity-100"
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              menuAt({ x: rect.left, y: rect.bottom + 4 });
            }}
          >
            <EllipsisIcon className="size-3.5" />
          </button>
        </div>
        <div className="mt-1 line-clamp-2 text-sm font-medium break-words">{thread.title}</div>
        {pill || pr || prBadge || environment || (working && modelIcon) ? (
          <div className="mt-1.5 flex items-center gap-1.5 text-xs">
            {/* Working: the model icon takes the status dot's place. */}
            {working ? modelIcon : null}
            {pill ? (
              <>
                {working && modelIcon ? null : (
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      pill.dotClass,
                      pill.pulse && "animate-pulse",
                    )}
                  />
                )}
                <span className={pill.colorClass}>{m(pill.label)}</span>
              </>
            ) : null}
            {environment ? (
              // As upstream's sidebar rows show it: the machine's icon, then its name.
              <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
                <EnvironmentMachineIcon
                  aria-hidden
                  kind={environment.machine}
                  className="size-3.5 shrink-0 text-icon-muted"
                />
                <span className="min-w-0 truncate">{environment.label}</span>
              </span>
            ) : null}
            <span className="ms-auto flex min-w-0 items-center gap-1.5">
              {pr ? <span className="truncate text-muted-foreground">awaiting review</span> : null}
              {prBadge}
            </span>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * The thread's model icon, with the ones it was handed off from, as upstream's sidebar rows show it.
 * Null until the thread's environment reports that provider.
 */
function useThreadModelIcon(thread: EnvironmentThreadShell): ReactNode {
  const entries = useAtomValue(sidebarProviderEntriesAtom).get(thread.environmentId);
  const current = resolveThreadProviderStack(thread).at(-1);
  if (entries === undefined || current === undefined || !entries.has(current)) return null;
  return <SidebarProviderStack thread={thread} providerEntryByInstanceId={entries} />;
}

/** Which machine a thread runs on, by the label and machine kind upstream's sidebar uses. */
function useThreadEnvironment(thread: EnvironmentThreadShell, shown: boolean) {
  const { environments } = useEnvironments();
  const machines = useEnvironmentMachines();
  if (!shown) return null;
  const label = environments.find(
    (environment) => environment.environmentId === thread.environmentId,
  )?.label;
  return label ? { label, machine: machines.get(thread.environmentId) ?? "server" } : null;
}
