import { SUGGESTIONS_MAX_ITEMS } from "./constants";

/** Why an item is suggested. Unknown values read as null, so a writer can add reasons freely. */
export const SUGGESTION_REASONS = [
  "review-requested",
  "changes-requested",
  "checks-failing",
  "merge-conflict",
  "assigned",
  "dependabot",
  "open-issue",
] as const;
export type SuggestionReason = (typeof SUGGESTION_REASONS)[number];

/** One item of `data/suggestions.json`. See SUGGESTIONS.md in the t3board repo for the contract. */
export interface Suggestion {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly why: string | null;
  readonly kind: "issue" | "pr" | "other" | null;
  readonly reason: SuggestionReason | null;
  /** Account name of whoever opened it (a PR's author), shown as "by …". */
  readonly author: string | null;
  readonly repo: string | null;
  readonly updatedAt: string | null;
  readonly prompt: string | null;
}

export type SuggestionsParseResult =
  | {
      readonly ok: true;
      /** When the writer made the file (ISO). */
      readonly generatedAt: string;
      readonly items: ReadonlyArray<Suggestion>;
      /** Items within the first 50 that were dropped for a missing or bad required field. */
      readonly skipped: number;
    }
  | { readonly ok: false; readonly error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/** Only http(s) links open; anything else would hand a writer-chosen scheme to the OS. */
function webUrl(value: unknown): string | null {
  const text = requiredText(value);
  if (text === null) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function isoTime(value: unknown): string | null {
  const text = optionalText(value);
  return text !== null && !Number.isNaN(Date.parse(text)) ? text : null;
}

function parseItem(raw: unknown): Suggestion | null {
  if (!isRecord(raw)) return null;
  const id = requiredText(raw.id);
  const title = requiredText(raw.title);
  const url = webUrl(raw.url);
  if (id === null || title === null || url === null) return null;
  const kind = raw.kind === "issue" || raw.kind === "pr" || raw.kind === "other" ? raw.kind : null;
  return {
    id,
    // One line: a writer's stray newline must not grow the card.
    title: title.replace(/\s+/g, " "),
    url,
    why: optionalText(raw.why)?.replace(/\s+/g, " ") ?? null,
    kind,
    reason: SUGGESTION_REASONS.find((reason) => reason === raw.reason) ?? null,
    author: optionalText(raw.author)?.replace(/\s+/g, " ") ?? null,
    repo: optionalText(raw.repo),
    updatedAt: isoTime(raw.updatedAt),
    prompt: typeof raw.prompt === "string" && raw.prompt.trim().length > 0 ? raw.prompt : null,
  };
}

/**
 * Parses the file's text. A bad top level fails the whole file (the board keeps its last good
 * list); a bad item is skipped. Only the first 50 items count, unknown fields are ignored, and a
 * repeated `id` keeps its first item.
 */
export function parseSuggestionsFile(text: string): SuggestionsParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "suggestions.json is not valid JSON" };
  }
  if (!isRecord(json)) return { ok: false, error: "suggestions.json is not an object" };
  if (json.version !== 1) return { ok: false, error: "suggestions.json version is not 1" };
  const generatedAt = isoTime(json.generatedAt);
  if (generatedAt === null) {
    return { ok: false, error: "suggestions.json generatedAt is missing or not a time" };
  }
  if (!Array.isArray(json.items))
    return { ok: false, error: "suggestions.json items is not a list" };

  const seen = new Set<string>();
  const items: Suggestion[] = [];
  let skipped = 0;
  for (const raw of json.items.slice(0, SUGGESTIONS_MAX_ITEMS)) {
    const item = parseItem(raw);
    if (item === null) {
      skipped += 1;
      continue;
    }
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return { ok: true, generatedAt, items, skipped };
}
