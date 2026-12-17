import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { useSyncExternalStore } from "react";

import { STORAGE_KEYS } from "./constants";
import { readStorage, writeStorage } from "./storage";
import type { Suggestion } from "./suggestionsFile";

/**
 * Work / Personal tabs. A thread's profile is its own mark if it has one, else its project's,
 * else Work. Marks live in browser storage under `t3board:profiles`; the open tab doesn't persist,
 * so the board always opens on Work.
 */
export type Profile = "work" | "personal";

export const PROFILES: ReadonlyArray<{ readonly id: Profile; readonly title: string }> = [
  { id: "work", title: "Work" },
  { id: "personal", title: "Personal" },
];

export interface ProfileMarks {
  /** Keyed by `projectKey`. Work is the default and isn't stored. */
  readonly projects: ReadonlyMap<string, Profile>;
  /** Keyed by thread key. Present only where the thread differs from following its project. */
  readonly threads: ReadonlyMap<string, Profile>;
}

export function projectKey(ref: {
  readonly environmentId: string;
  readonly projectId: string;
}): string {
  return `${ref.environmentId}:${ref.projectId}`;
}

function isProfile(value: unknown): value is Profile {
  return value === "work" || value === "personal";
}

function readMarkMap(raw: unknown): Map<string, Profile> {
  const map = new Map<string, Profile>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return map;
  for (const [key, value] of Object.entries(raw)) if (isProfile(value)) map.set(key, value);
  return map;
}

function loadMarks(): ProfileMarks {
  const raw = readStorage(STORAGE_KEYS.profiles);
  const record = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return { projects: readMarkMap(record.projects), threads: readMarkMap(record.threads) };
}

let marks: ProfileMarks | null = null;
let activeProfile: Profile = "work";
const listeners = new Set<() => void>();

function currentMarks(): ProfileMarks {
  marks ??= loadMarks();
  return marks;
}

function publish() {
  for (const listener of listeners) listener();
}

function saveMarks(next: ProfileMarks) {
  writeStorage(STORAGE_KEYS.profiles, {
    projects: Object.fromEntries(next.projects),
    threads: Object.fromEntries(next.threads),
  });
  marks = next;
  publish();
}

const onStorage = (event: StorageEvent) => {
  if (event.key === null || event.key === STORAGE_KEYS.profiles) {
    marks = loadMarks();
    publish();
  }
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    // Another window of the app may have changed them while none was listening.
    marks = loadMarks();
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useProfileMarks(): ProfileMarks {
  return useSyncExternalStore(subscribe, currentMarks);
}

export function useActiveProfile(): Profile {
  return useSyncExternalStore(subscribe, () => activeProfile);
}

export function setActiveProfile(profile: Profile) {
  if (profile === activeProfile) return;
  activeProfile = profile;
  publish();
}

export function projectProfile(state: ProfileMarks, key: string | null): Profile {
  return (key === null ? undefined : state.projects.get(key)) ?? "work";
}

export function threadProfile(state: ProfileMarks, threadKey: string, project: string | null) {
  return state.threads.get(threadKey) ?? projectProfile(state, project);
}

/** `null` makes the thread follow its project again. */
export function markThread(threadKey: string, profile: Profile | null) {
  const current = currentMarks();
  const threads = new Map(current.threads);
  if (profile === null) threads.delete(threadKey);
  else threads.set(threadKey, profile);
  saveMarks({ ...current, threads });
}

export function markProject(key: string, profile: Profile) {
  const current = currentMarks();
  const projects = new Map(current.projects);
  if (profile === "work") projects.delete(key);
  else projects.set(key, profile);
  saveMarks({ ...current, projects });
}

export function repoMatches(project: EnvironmentProject, repo: string): boolean {
  const identity = project.repositoryIdentity;
  if (!identity) return false;
  const wanted = repo.toLowerCase();
  if (identity.owner && identity.name) {
    if (`${identity.owner}/${identity.name}`.toLowerCase() === wanted) return true;
  }
  // Canonical keys look like `github.com/owner/repo`; a fork's origin is the upstream repo.
  return [identity.canonicalKey, identity.origin?.canonicalKey].some((key) =>
    key?.toLowerCase().endsWith(`/${wanted}`),
  );
}

/** The GitHub owner of the project's own repo, lowercase, or null. */
function projectOwner(project: EnvironmentProject): string | null {
  const identity = project.repositoryIdentity;
  if (!identity) return null;
  if (identity.owner) return identity.owner.toLowerCase();
  // Canonical keys look like `github.com/owner/repo`.
  const parts = identity.canonicalKey?.split("/") ?? [];
  return parts.length >= 3 ? (parts.at(-2)?.toLowerCase() ?? null) : null;
}

/**
 * A suggestion follows the project for its `repo`: Personal when a matching project is marked
 * Personal. With no project for the repo, it follows the repo's owner: Personal when every project
 * under that owner is Personal. Otherwise Work (including no `repo`).
 */
export function suggestionProfile(
  state: ProfileMarks,
  suggestion: Suggestion,
  projects: ReadonlyArray<EnvironmentProject>,
): Profile {
  const repo = suggestion.repo;
  if (repo === null) return "work";
  const isPersonal = (project: EnvironmentProject) =>
    projectProfile(
      state,
      projectKey({ environmentId: project.environmentId, projectId: project.id }),
    ) === "personal";
  const sameRepo = projects.filter((project) => repoMatches(project, repo));
  if (sameRepo.length > 0) return sameRepo.some(isPersonal) ? "personal" : "work";
  const owner = repo.split("/")[0]?.toLowerCase();
  const sameOwner = projects.filter((project) => projectOwner(project) === owner);
  return sameOwner.length > 0 && sameOwner.every(isPersonal) ? "personal" : "work";
}
