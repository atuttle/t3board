import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  CheckCheckIcon,
  ChevronsLeftIcon,
  LightbulbIcon,
  MoonIcon,
  PanelLeftIcon,
  SearchIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";

import { SidebarUpdatePill } from "~/components/sidebar/SidebarUpdatePill";
import { useUpdateEverythingRun } from "~/components/sidebar/updateEverythingRun";
import { useSidebar } from "~/components/ui/sidebar";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { isElectron } from "~/env";
import { useProjects } from "~/state/entities";
import { cn } from "~/lib/utils";

import { BoardDraftCard, useBoardDrafts } from "./BoardDrafts";
import { useSuggestionWorkCheck } from "./takenSuggestions";
import { BoardErrorBoundary, BrokenPiece } from "./BoardErrorBoundary";
import { QuotaMeters } from "./QuotaMeters";
import { BoardThreadCard, ThreadMenuHost, type ThreadMenuRequest } from "./BoardThreadCard";
import { boardColumnOf, type BoardColumnId } from "./boardColumns";
import {
  isBoardCloseCardEscape,
  isBoardCloseCardShortcut,
  isBoardSearchShortcut,
} from "./constants";
import { readLastCard } from "./lastCard";
import {
  PROFILES,
  setActiveProfile,
  suggestionProfile,
  useActiveProfile,
  useProfileMarks,
} from "./profilesStore";
import { SearchPanel } from "./panels/SearchPanel";
import { SettledPanel } from "./panels/SettledPanel";
import { SnoozedPanel } from "./panels/SnoozedPanel";
import {
  closeRailPanel,
  setSuggestionsCollapsed,
  toggleRailPanel,
  useRailState,
  useSuggestionsCollapsed,
  type RailPanel,
} from "./railStore";
import type { Suggestion } from "./suggestionsFile";
import { isSuggestionSnoozed, useSuggestionChoices, useSuggestionsFile } from "./suggestionsStore";
import { SuggestionCard, SuggestionDetail } from "./SuggestionViews";
import { threadShellKey, useBoardData, useOpenThread, type BoardData } from "./useBoardData";

const PANEL_TITLES: Record<RailPanel, string> = {
  search: "Search",
  snoozed: "Snoozed",
  settled: "Settled",
};

const THREAD_COLUMNS: ReadonlyArray<{ readonly id: BoardColumnId; readonly title: string }> = [
  { id: "attention", title: "Needs my attention" },
  { id: "working", title: "Working" },
  { id: "coworker", title: "Needs coworker attention" },
];

/**
 * The board. `interactive` is false when it is drawn behind an open thread card: then it is inert
 * and the search shortcut doesn't listen.
 */
export function Board({ interactive }: { readonly interactive: boolean }) {
  const rail = useRailState();
  const suggestionsCollapsed = useSuggestionsCollapsed();
  // Live only while searching on the board in front; the copy behind a card stays quiet.
  const data = useBoardData(interactive && rail.panel === "search" && rail.query.trim().length > 0);
  const openThread = useOpenThread();
  const [menuRequest, setMenuRequest] = useState<ThreadMenuRequest | null>(null);
  const [openSuggestionId, setOpenSuggestionId] = useState<string | null>(null);

  // The close-card shortcuts reopen the last card shown, as it is: a settled thread stays settled.
  // A thread that's gone (deleted) is skipped.
  const reopenLastCard = useEffectEvent(() => {
    const last = readLastCard();
    if (last === null || !data.threadEnds.has(threadShellKey({ ...last, id: last.threadId }))) {
      return false;
    }
    setOpenSuggestionId(null);
    openThread({ environmentId: last.environmentId, id: last.threadId });
    return true;
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the board's shortcuts only while the board is in front
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isBoardCloseCardShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        reopenLastCard();
        return;
      }
      if (!isBoardSearchShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpenSuggestionId(null);
      toggleRailPanel("search");
    };
    // Bubble phase, as on the card: an open menu or dialog uses Shift+Esc first.
    const onEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isBoardCloseCardEscape(event)) return;
      if (
        event.target instanceof Element &&
        event.target.closest('[role="dialog"],[role="menu"]')
      ) {
        return;
      }
      if (reopenLastCard()) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keydown", onEscape);
    };
  }, [interactive]);

  const suggestions = useSuggestionsFile();
  const choices = useSuggestionChoices();
  const marks = useProfileMarks();
  const projects = useProjects();
  const isBeingWorked = useSuggestionWorkCheck(data, suggestions.generatedAt);
  const tabSuggestions = suggestions.items.filter(
    (item) => suggestionProfile(marks, item, projects) === data.profile && !isBeingWorked(item),
  );
  const visibleSuggestions = tabSuggestions.filter(
    (item) => !choices.dismissed.has(item.id) && !isSuggestionSnoozed(choices, item.id),
  );
  const snoozedSuggestions = tabSuggestions.flatMap((suggestion) =>
    !choices.dismissed.has(suggestion.id) && isSuggestionSnoozed(choices, suggestion.id)
      ? [{ suggestion, until: choices.snoozed.get(suggestion.id)! }]
      : [],
  );
  const openSuggestion = visibleSuggestions.find((item) => item.id === openSuggestionId) ?? null;

  return (
    <div className="flex h-full min-h-0 w-full flex-col" data-t3board="">
      <WorkspacePageHeader electron={isElectron}>
        <ProfileTabs />
      </WorkspacePageHeader>
      <div className="relative flex min-h-0 flex-1">
        <Rail
          openPanel={rail.panel}
          interactive={interactive}
          collapsedSuggestions={suggestionsCollapsed ? visibleSuggestions.length : null}
        />
        <div className="relative flex min-h-0 min-w-0 flex-1 gap-2 overflow-x-auto px-2 pb-3">
          {suggestionsCollapsed ? null : (
            <Column title="Suggested tasks">
              <ColumnTitle
                title="Suggested tasks"
                count={visibleSuggestions.length}
                action={
                  <button
                    type="button"
                    aria-label="Collapse suggested tasks into the rail"
                    title="Collapse into the rail"
                    className="-my-1 ms-auto rounded-md p-1 outline-hidden hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    onClick={() => {
                      setOpenSuggestionId(null);
                      setSuggestionsCollapsed(true);
                    }}
                  >
                    <ChevronsLeftIcon className="size-3.5" />
                  </button>
                }
              />
              <SuggestionsColumn
                items={visibleSuggestions}
                warning={suggestions.warning}
                onOpen={setOpenSuggestionId}
              />
            </Column>
          )}
          {THREAD_COLUMNS.map((column) => (
            <Column key={column.id} title={column.title}>
              <ThreadColumn
                id={column.id}
                title={column.title}
                data={data}
                onOpen={openThread}
                onMenu={(request) =>
                  setMenuRequest((previous) => ({ ...request, id: (previous?.id ?? 0) + 1 }))
                }
              />
            </Column>
          ))}
        </div>
        {rail.panel !== null ? (
          // Clicking outside the panel closes it without also opening whatever is under it.
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 left-10 z-10"
            onClick={closeRailPanel}
          />
        ) : null}
        <RailPanelSheet panel={rail.panel}>
          {(panel) => (
            <BoardErrorBoundary
              key={panel}
              name={`${PANEL_TITLES[panel]} panel`}
              fallback={<BrokenPiece name={`${PANEL_TITLES[panel]} panel`} />}
            >
              {panel === "search" ? (
                <SearchPanel data={data} />
              ) : panel === "snoozed" ? (
                <SnoozedPanel data={data} snoozedSuggestions={snoozedSuggestions} />
              ) : (
                <SettledPanel data={data} />
              )}
            </BoardErrorBoundary>
          )}
        </RailPanelSheet>
        {openSuggestion ? (
          <SuggestionDetail suggestion={openSuggestion} onClose={() => setOpenSuggestionId(null)} />
        ) : null}
      </div>
      {interactive ? <ThreadMenuHost request={menuRequest} /> : null}
    </div>
  );
}

/** Work / Personal. The board always opens on Work. */
function ProfileTabs() {
  const active = useActiveProfile();
  return (
    <div role="tablist" aria-label="Profile" className="flex items-center gap-1">
      {PROFILES.map((profile) => (
        <button
          key={profile.id}
          type="button"
          role="tab"
          aria-selected={active === profile.id}
          className={cn(
            "rounded-md px-2.5 py-1 text-sm text-muted-foreground outline-hidden [-webkit-app-region:no-drag] hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            active === profile.id && "bg-accent font-medium text-foreground",
          )}
          onClick={() => setActiveProfile(profile.id)}
        >
          {profile.title}
        </button>
      ))}
    </div>
  );
}

function Rail({
  openPanel,
  interactive,
  collapsedSuggestions,
}: {
  readonly openPanel: RailPanel | null;
  readonly interactive: boolean;
  /** The suggestion count while the column is folded into the rail; null while it's open. */
  readonly collapsedSuggestions: number | null;
}) {
  const { toggleSidebar, open: sidebarOpen } = useSidebar();
  return (
    <nav
      aria-label="Board rail"
      className="flex w-10 shrink-0 flex-col items-center gap-1.5 pb-3 ps-1.5"
    >
      <RailButton
        icon={SearchIcon}
        label="Search"
        active={openPanel === "search"}
        onClick={() => toggleRailPanel("search")}
      />
      <RailButton
        icon={MoonIcon}
        label="Snoozed"
        active={openPanel === "snoozed"}
        onClick={() => toggleRailPanel("snoozed")}
      />
      <RailButton
        icon={CheckCheckIcon}
        label="Settled"
        active={openPanel === "settled"}
        onClick={() => toggleRailPanel("settled")}
      />
      <RailButton
        icon={PanelLeftIcon}
        label="Sidebar"
        active={sidebarOpen}
        onClick={toggleSidebar}
      />
      {collapsedSuggestions === null ? null : (
        <RailButton
          icon={LightbulbIcon}
          label={`Suggested ${collapsedSuggestions}`}
          active={false}
          onClick={() => setSuggestionsCollapsed(false)}
        />
      )}
      {interactive ? (
        <div className="mt-auto flex w-8 flex-col items-center gap-2">
          <BoardErrorBoundary name="Usage bars" fallback={null}>
            <QuotaMeters layout="rail" />
          </BoardErrorBoundary>
          {/* Upstream's update button lives in the sidebar footer; with the sidebar closed it
              sits here. Renders nothing unless there's an update, an update check or an error. */}
          {sidebarOpen ? null : (
            <BoardErrorBoundary name="Update button" fallback={null}>
              <RailUpdateButton />
            </BoardErrorBoundary>
          )}
        </div>
      ) : null}
    </nav>
  );
}

/**
 * Upstream's update button. While an update runs it turns into a capsule that shows progress, but
 * only at 5rem wide or more, so during a run it hangs off the rail over the board's bottom-left
 * corner. The elements stay the same either way, so the button keeps its state when a run starts.
 */
function RailUpdateButton() {
  const running = useUpdateEverythingRun() !== null;
  return (
    <div className={cn("relative w-8", running && "h-8")}>
      <ul
        className={
          running
            ? "absolute bottom-0 left-0 z-10 flex w-52"
            : "flex w-8 flex-col items-center gap-1.5"
        }
      >
        <SidebarUpdatePill />
      </ul>
    </div>
  );
}

function RailButton({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "flex w-8 flex-col items-center gap-2 rounded-md py-3 text-xs text-muted-foreground outline-hidden hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        active && "bg-accent text-foreground",
      )}
      onClick={onClick}
    >
      <Icon className="size-4 shrink-0" />
      <span className="[writing-mode:vertical-rl]">{label}</span>
    </button>
  );
}

/**
 * Slides over the board next to the rail. Keeps showing the last panel while it slides closed.
 */
function RailPanelSheet({
  panel,
  children,
}: {
  readonly panel: RailPanel | null;
  readonly children: (panel: RailPanel) => ReactNode;
}) {
  const [shown, setShown] = useState<RailPanel | null>(panel);
  if (panel !== null && panel !== shown) setShown(panel);
  const open = panel !== null;
  return (
    <aside
      aria-label={shown ? PANEL_TITLES[shown] : undefined}
      inert={!open}
      className={cn(
        "absolute top-0 bottom-3 left-10 z-20 flex w-[min(24rem,calc(100%-3rem))] flex-col overflow-hidden rounded-e-xl border border-s-0 border-border bg-popover text-popover-foreground shadow-xl transition-[translate,opacity] duration-200 ease-out",
        open ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-4 opacity-0",
      )}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && !open) setShown(null);
      }}
    >
      {shown ? (
        <>
          <div className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
            {PANEL_TITLES[shown]}
          </div>
          {children(shown)}
        </>
      ) : null}
    </aside>
  );
}

/** A column and its crash boundary. Placement runs inside it, so bad thread data breaks one column. */
function Column({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section
      className="flex min-h-0 w-72 min-w-60 flex-1 flex-col rounded-xl bg-muted/40"
      aria-label={title}
    >
      <BoardErrorBoundary
        name={`${title} column`}
        fallback={
          <>
            <ColumnTitle title={title} count={null} />
            <BrokenPiece name={`${title} column`} />
          </>
        }
      >
        {children}
      </BoardErrorBoundary>
    </section>
  );
}

function ColumnTitle({
  title,
  count,
  action,
}: {
  readonly title: string;
  readonly count: number | null;
  readonly action?: ReactNode;
}) {
  return (
    <h2 className="flex items-center gap-2 px-3 pt-2.5 pb-1.5 text-xs font-medium text-muted-foreground">
      {title}
      {count === null ? null : <span className="tabular-nums">{count}</span>}
      {action}
    </h2>
  );
}

function ThreadColumn({
  id,
  title,
  data,
  onOpen,
  onMenu,
}: {
  readonly id: BoardColumnId;
  readonly title: string;
  readonly data: BoardData;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onMenu: (request: Omit<ThreadMenuRequest, "id">) => void;
}) {
  const threads = data.openThreads.filter((thread) => boardColumnOf(thread) === id);
  // Unsent new-thread drafts wait on you too; they lead the column, as in upstream's sidebar.
  const allDrafts = useBoardDrafts();
  const drafts = id === "attention" ? allDrafts : [];
  return (
    <>
      <ColumnTitle title={title} count={drafts.length + threads.length} />
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {drafts.map((draft) => (
          <BoardDraftCard
            key={draft.draftId}
            draft={draft}
            project={data.projectOf(draft.session)}
          />
        ))}
        {threads.map((thread) => (
          <BoardThreadCard
            key={threadShellKey(thread)}
            thread={thread}
            project={data.projectOf(thread)}
            column={id}
            onOpen={() => onOpen(thread)}
            onMenu={onMenu}
          />
        ))}
      </ul>
    </>
  );
}

function SuggestionsColumn({
  items,
  warning,
  onOpen,
}: {
  readonly items: ReadonlyArray<Suggestion>;
  readonly warning: string | null;
  readonly onOpen: (id: string) => void;
}) {
  return (
    <>
      {warning ? (
        <p className="mx-2 mb-2 flex items-center gap-1.5 text-2xs text-warning-foreground">
          <TriangleAlertIcon className="size-3 shrink-0" />
          <span className="min-w-0 break-words">{warning}</span>
        </p>
      ) : null}
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {items.map((item) => (
          <SuggestionCard key={item.id} suggestion={item} onOpen={() => onOpen(item.id)} />
        ))}
      </ul>
    </>
  );
}
