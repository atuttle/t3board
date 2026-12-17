import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import { SquarePenIcon, XIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import {
  useComposerDraftStore,
  type ComposerThreadDraftState,
  type DraftId,
  type DraftSessionState,
} from "~/composerDraftStore";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import {
  draftTerminalLabel,
  useDraftTerminalLabels,
  useSidebarDrafts,
} from "~/components/sidebar/SidebarDraftBlock";
import { draftPenClassName, draftSurfaceClassName } from "~/components/sidebar/SidebarThreadRow";
import { discardComposerDraft } from "~/lib/discardComposerDraft";
import { terminalContextDisplayLabels } from "~/lib/terminalContext";
import { cn } from "~/lib/utils";

import { projectKey, projectProfile, useActiveProfile, useProfileMarks } from "./profilesStore";

export interface BoardDraft {
  readonly draftId: DraftId;
  readonly session: DraftSessionState;
  readonly composer: ComposerThreadDraftState | null;
  readonly terminalLabel: string | null;
}

/**
 * Unsent new-thread drafts, as upstream's sidebar lists them (newest first, kept while they have
 * text, an attachment or a terminal), limited to the open Work / Personal tab by their project.
 */
export function useBoardDrafts(): ReadonlyArray<BoardDraft> {
  const terminalLabels = useDraftTerminalLabels();
  const { draftIds } = useSidebarDrafts(null, null, terminalLabels);
  const sessions = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const composers = useComposerDraftStore(
    useShallow((store) =>
      Object.fromEntries(draftIds.map((id) => [id, store.draftsByThreadKey[id]] as const)),
    ),
  );
  const marks = useProfileMarks();
  const profile = useActiveProfile();
  return draftIds.flatMap((draftId) => {
    const session = sessions[draftId];
    if (!session) return [];
    const key = projectKey({ environmentId: session.environmentId, projectId: session.projectId });
    if (projectProfile(marks, key) !== profile) return [];
    return [
      {
        draftId,
        session,
        composer: composers[draftId] ?? null,
        terminalLabel: draftTerminalLabel(session, terminalLabels),
      },
    ];
  });
}

/** An unsent draft, styled like upstream's sidebar draft rows: gold tint and a pen. */
export function BoardDraftCard({
  draft,
  project,
}: {
  readonly draft: BoardDraft;
  readonly project: EnvironmentProject | null;
}) {
  const navigate = useNavigate();
  const preview = useDraftPreview(draft);
  const open = () => void navigate({ to: "/draft/$draftId", params: { draftId: draft.draftId } });
  return (
    <li
      role="button"
      tabIndex={0}
      aria-label={`Unsent draft: ${preview}`}
      className={cn(
        "group/card relative cursor-default overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-xs outline-hidden hover:border-ring/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
      )}
      onClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
    >
      <div className={cn("p-2.5", draftSurfaceClassName)}>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <SquarePenIcon aria-hidden className={draftPenClassName} />
          {project ? <ProjectFavicon project={project} className="size-3.5" defer /> : null}
          <span className="min-w-0 truncate">{project?.title ?? ""}</span>
          <span className="ms-auto shrink-0">Unsent draft</span>
          <button
            type="button"
            aria-label="Discard draft"
            className="-me-1 shrink-0 rounded p-0.5 opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
            onClick={(event) => {
              event.stopPropagation();
              discardComposerDraft(draft.draftId);
            }}
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
        <div className="mt-1 truncate text-sm font-medium">{preview}</div>
      </div>
    </li>
  );
}

/**
 * The draft's first line, with context chips and file links as plain text; else its attachment
 * count, else its terminal. The same helpers and order upstream's sidebar draft row uses.
 */
function useDraftPreview({ composer, terminalLabel }: BoardDraft): string {
  const resolve = useMessages();
  if (composer === null) return terminalLabel ?? "";
  const terminalLabels = terminalContextDisplayLabels(composer.terminalContexts, resolve);
  const firstLine =
    assistantCitationsToPlainText(
      composerFileLinksToPlainText(
        replaceComposerContextReferences(
          composer.prompt,
          (occurrence) =>
            (occurrence.kind === "terminal"
              ? terminalLabels.get(occurrence.contextId)
              : undefined) ?? occurrence.label,
        ),
      ),
    )
      .trim()
      .split("\n", 1)[0] ?? "";
  if (firstLine.length > 0) return firstLine;
  const attachments =
    Math.max(composer.images.length, composer.persistedAttachments.length) +
    composer.files.length +
    composer.terminalContexts.length +
    composer.previewAnnotations.length +
    composer.reviewComments.length;
  if (attachments === 0 && terminalLabel !== null) return terminalLabel;
  return `${attachments} attachment${attachments === 1 ? "" : "s"}`;
}
