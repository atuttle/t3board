// scripts/build.sh replaces this file in the build with the names in
// $T3BOARD_HOME/new-thread-environments.txt, so personal machine names stay out of the repo.

/**
 * Where a review-requested or assigned suggestion's "New thread" button opens its draft: the first
 * of these T3 environments (lowercase names) that has a project for the item's repo. Empty means any
 * environment, the primary one first.
 */
export const NEW_THREAD_ENVIRONMENTS: ReadonlyArray<string> = [];
