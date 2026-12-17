import { cn } from "~/lib/utils";

import type { SuggestionReason } from "./suggestionsFile";

/**
 * GitHub's own Octicons (MIT, github.com/primer/octicons), 16px paths. GitHub has no merge-conflict
 * icon; it flags conflicts with `alert`, so that's used here too.
 */
const ICONS: Partial<
  Record<
    SuggestionReason,
    { readonly label: string; readonly tone: string; readonly paths: string[] }
  >
> = {
  "review-requested": {
    label: "Your review is requested",
    tone: "text-success-foreground",
    paths: [
      "M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z",
    ],
  },
  "merge-conflict": {
    label: "Merge conflict",
    tone: "text-warning-foreground",
    paths: [
      "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
    ],
  },
  assigned: {
    label: "Assigned to you",
    tone: "text-success-foreground",
    paths: [
      "M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
      "M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z",
    ],
  },
};

/** The card's top-left mark for why it's suggested. Reasons without an icon render nothing. */
export function SuggestionReasonIcon({ reason }: { readonly reason: SuggestionReason | null }) {
  const icon = reason === null ? undefined : ICONS[reason];
  if (!icon) return null;
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={icon.label}
      className={cn("size-3.5 shrink-0 fill-current", icon.tone)}
    >
      {icon.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
