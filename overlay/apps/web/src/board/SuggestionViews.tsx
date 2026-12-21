import {
  pickSnoozePreset as pickSharedSnoozePreset,
  resolveSnoozePresets as resolveSharedSnoozePresets,
  type SnoozePreset,
} from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMessages } from "gt-react";
import { ExternalLinkIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useComposerDraftStore } from "~/composerDraftStore";
import { requestCustomSnooze } from "~/components/customSnoozeDialogStore";
import { pickSnoozePreset, resolveSnoozePresets } from "~/components/Sidebar.snooze";
import { toastManager } from "~/components/ui/toast";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useClientSettings } from "~/hooks/useSettings";
import { readLocalApi } from "~/localApi";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";

import { SuggestionReasonIcon } from "./SuggestionReasonIcon";
import type { Suggestion } from "./suggestionsFile";
import { useSuggestionThreadTarget } from "./suggestionThread";
import { dismissSuggestion, snoozeSuggestion } from "./suggestionsStore";
import { takeSuggestion } from "./takenSuggestions";
import { threadShellKey } from "./useBoardData";

function suggestionMeta(suggestion: Suggestion): string {
  return [suggestion.kind, suggestion.repo].filter(Boolean).join(" · ");
}

export function SuggestionCard({
  suggestion,
  onOpen,
}: {
  readonly suggestion: Suggestion;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const meta = suggestionMeta(suggestion);
  return (
    <li>
      <button
        type="button"
        className="w-full rounded-lg border border-border bg-card p-2.5 text-start shadow-xs outline-hidden hover:border-ring/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={onOpen}
      >
        {meta || suggestion.updatedAt || suggestion.reason ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <SuggestionReasonIcon reason={suggestion.reason} />
            <span className="min-w-0 truncate">{meta}</span>
            {suggestion.updatedAt ? (
              <span className="ms-auto shrink-0 tabular-nums">
                {formatRelativeTimeLabel(suggestion.updatedAt, m)}
              </span>
            ) : null}
          </div>
        ) : null}
        {suggestion.author ? (
          <div className="mt-1 truncate text-xs text-muted-foreground">by {suggestion.author}</div>
        ) : null}
        <div className="mt-1 truncate text-sm font-medium">{suggestion.title}</div>
        {suggestion.why ? (
          <div className="mt-1 truncate text-xs text-muted-foreground">{suggestion.why}</div>
        ) : null}
      </button>
    </li>
  );
}

/** Upstream's snooze presets, from the primary environment's settings. */
function useSuggestionSnooze() {
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const primaryEnvironmentId: EnvironmentId | null = usePrimaryEnvironmentId();
  return {
    resolve: (): ReadonlyArray<SnoozePreset> =>
      primaryEnvironmentId === null
        ? resolveSharedSnoozePresets(new Date(), {}, m)
        : resolveSnoozePresets(new Date(), timestampFormat, primaryEnvironmentId, m),
    pick: (shown: ReadonlyArray<SnoozePreset>, id: string): SnoozePreset | undefined =>
      primaryEnvironmentId === null
        ? pickSharedSnoozePreset({ shown, id, now: new Date(), resolve: m })
        : pickSnoozePreset(shown, id, timestampFormat, primaryEnvironmentId, m),
  };
}

/** The small view a suggestion opens: Open link, Copy prompt, Snooze, No. */
export function SuggestionDetail({
  suggestion,
  onClose,
}: {
  readonly suggestion: Suggestion;
  readonly onClose: () => void;
}) {
  const snooze = useSuggestionSnooze();
  const threadTarget = useSuggestionThreadTarget(suggestion);
  const handleNewThread = useNewThreadHandler();
  const [presets, setPresets] = useState<ReadonlyArray<SnoozePreset> | null>(null);
  const [copied, setCopied] = useState(false);

  const openLink = () => {
    const api = readLocalApi();
    if (!api) return;
    api.shell.openExternal(suggestion.url).catch((error: unknown) => {
      toastManager.add({
        type: "error",
        title: "Couldn't open link",
        description: error instanceof Error ? error.message : suggestion.url,
      });
    });
  };
  const copyPrompt = () => {
    if (suggestion.prompt === null) return;
    navigator.clipboard.writeText(suggestion.prompt).then(
      () => setCopied(true),
      (error: unknown) =>
        toastManager.add({
          type: "error",
          title: "Couldn't copy prompt",
          description: error instanceof Error ? error.message : undefined,
        }),
    );
  };
  // Opens a draft in that project with the prompt filled in; nothing is sent.
  const startThread = () => {
    if (!threadTarget || suggestion.prompt === null) return;
    const { project } = threadTarget;
    onClose();
    const { prompt } = suggestion;
    handleNewThread(scopeProjectRef(project.environmentId, project.id), { prompt })
      .then((opened) => {
        // A draft that already held your text keeps it; then this suggestion wasn't started.
        if (!opened) return;
        const draft = useComposerDraftStore.getState().getComposerDraft(opened.draftId);
        if (!draft?.prompt.includes(prompt)) return;
        takeSuggestion(
          suggestion.id,
          opened.draftId,
          threadShellKey({ environmentId: project.environmentId, id: opened.threadId }),
        );
      })
      .catch((error: unknown) => {
        toastManager.add({
          type: "error",
          title: "Couldn't start a thread",
          description: error instanceof Error ? error.message : undefined,
        });
      });
  };
  const snoozeUntil = (snoozedUntil: string) => {
    snoozeSuggestion(suggestion.id, snoozedUntil);
    onClose();
  };

  return (
    <div
      className="absolute inset-0 z-30 flex items-start justify-center bg-black/20 pt-24"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={suggestion.title}
        className="relative w-[min(26rem,calc(100%-2rem))] rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close"
          className="absolute top-2 right-2 rounded p-1 text-muted-foreground hover:bg-accent"
          onClick={onClose}
        >
          <XIcon className="size-4" />
        </button>
        <div className="pe-6 text-sm font-semibold">{suggestion.title}</div>
        {suggestion.why ? (
          <p className="mt-1 text-xs text-muted-foreground">{suggestion.why}</p>
        ) : null}
        {suggestionMeta(suggestion) ? (
          <p className="mt-1 text-xs text-muted-foreground">{suggestionMeta(suggestion)}</p>
        ) : null}
        {suggestion.author ? (
          <p className="mt-1 text-xs text-muted-foreground">by {suggestion.author}</p>
        ) : null}
        <p className="mt-1 truncate text-xs text-muted-foreground">{suggestion.url}</p>

        {presets === null ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <DetailButton onClick={openLink} primary>
              <ExternalLinkIcon className="size-3.5" /> Open link
            </DetailButton>
            {threadTarget ? (
              <DetailButton onClick={startThread}>
                New thread on {threadTarget.environmentLabel}
              </DetailButton>
            ) : suggestion.prompt !== null ? (
              <DetailButton onClick={copyPrompt}>{copied ? "Copied" : "Copy prompt"}</DetailButton>
            ) : null}
            <DetailButton onClick={() => setPresets(snooze.resolve())}>Snooze</DetailButton>
            <DetailButton
              onClick={() => {
                dismissSuggestion(suggestion.id);
                onClose();
              }}
            >
              No
            </DetailButton>
          </div>
        ) : (
          <div className="mt-3">
            <div className="text-xs text-muted-foreground">Snooze until</div>
            <ul className="mt-1">
              {presets.map((preset) => (
                <li key={preset.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                    onClick={() => {
                      const picked = snooze.pick(presets, preset.id);
                      if (picked) snoozeUntil(picked.snoozedUntil);
                      else setPresets(snooze.resolve());
                    }}
                  >
                    <span>{preset.label}</span>
                    <span className="text-xs text-muted-foreground">{preset.whenLabel}</span>
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  className="flex w-full rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                  onClick={() => {
                    void requestCustomSnooze().then((choice) => {
                      if (choice) snoozeUntil(choice.snoozedUntil);
                    });
                  }}
                >
                  Custom…
                </button>
              </li>
            </ul>
            <button
              type="button"
              className="mt-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setPresets(null)}
            >
              Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailButton({
  children,
  onClick,
  primary = false,
}: {
  readonly children: React.ReactNode;
  readonly onClick: () => void;
  readonly primary?: boolean;
}) {
  return (
    <button
      type="button"
      className={
        primary
          ? "inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          : "inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
      }
      onClick={onClick}
    >
      {children}
    </button>
  );
}
