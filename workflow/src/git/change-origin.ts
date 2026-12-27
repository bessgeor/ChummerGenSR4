/**
 * The trailer every commit of the harness carries: the harness decided the change itself. A person's commits say
 * `explicit`, and `ci/change-origin.mjs` checks both.
 */
export const evolutionTrailer = "Change-Origin: evolution";
