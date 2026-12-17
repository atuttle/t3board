import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";

import { useProjects } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";

import { NEW_THREAD_ENVIRONMENTS } from "./localSettings";
import { repoMatches } from "./profilesStore";
import type { Suggestion } from "./suggestionsFile";

export interface SuggestionThreadTarget {
  readonly project: EnvironmentProject;
  readonly environmentLabel: string;
}

/**
 * Where "New thread" starts a review-requested suggestion: the first environment in
 * `NEW_THREAD_ENVIRONMENTS` (or any, primary first, when that's empty) with an unarchived project
 * for the suggestion's repo. Null means no such project (or not a review request), and the card
 * keeps Copy prompt.
 */
export function useSuggestionThreadTarget(suggestion: Suggestion): SuggestionThreadTarget | null {
  const projects = useProjects();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { repo, prompt } = suggestion;
  if (suggestion.reason !== "review-requested" || repo === null || prompt === null) return null;
  const candidates =
    NEW_THREAD_ENVIRONMENTS.length > 0
      ? NEW_THREAD_ENVIRONMENTS.flatMap((name) =>
          environments.filter((candidate) => candidate.label.trim().toLowerCase() === name),
        )
      : environments.toSorted(
          (a, b) =>
            Number(b.environmentId === primaryEnvironmentId) -
            Number(a.environmentId === primaryEnvironmentId),
        );
  for (const environment of candidates) {
    const project = projects.find(
      (candidate) =>
        candidate.environmentId === environment.environmentId &&
        candidate.archivedAt == null &&
        repoMatches(candidate, repo),
    );
    if (project) return { project, environmentLabel: environment.label };
  }
  return null;
}
