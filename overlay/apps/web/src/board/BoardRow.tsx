import type { ReactNode } from "react";

import { ProjectFavicon, type ProjectFaviconProject } from "~/components/ProjectFavicon";

/**
 * A row in the Search, Snoozed or Settled column: project icon, title, and a short trailing note
 * (when it settled or wakes).
 */
export function BoardRow({
  project,
  title,
  note,
  onOpen,
  action,
}: {
  readonly project: ProjectFaviconProject | null;
  readonly title: string;
  readonly note: string;
  readonly onOpen?: (() => void) | undefined;
  readonly action?: ReactNode;
}) {
  const body = (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center">
        {project ? <ProjectFavicon project={project} className="size-3.5" /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate text-start">{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{note}</span>
    </>
  );
  return (
    <li className="group flex items-center gap-1 rounded-md hover:bg-accent">
      {onOpen ? (
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-sm outline-hidden rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={onOpen}
        >
          {body}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-sm">{body}</div>
      )}
      {action ? <span className="shrink-0 pe-1.5">{action}</span> : null}
    </li>
  );
}

export function PanelHeading({ children }: { readonly children: ReactNode }) {
  return (
    <h3 className="px-2 pt-3 pb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  );
}

export function SmallButton({
  children,
  onClick,
  label,
}: {
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly label?: string | undefined;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className="rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-background hover:text-foreground"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}
