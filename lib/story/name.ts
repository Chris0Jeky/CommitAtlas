/** `owner/name` as GitHub allows it, and as a story recording holds it (packages/core/src/story-recording.ts). */
export const STORY_REPO = /^(?!-)[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/u;

/** `owner/name` from what a person types or pastes, or null. */
export function readRepoName(text: string): string | null {
  const name = text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//iu, "").replace(/^git@github\.com:/iu, "")
    .split(/[?#]/u)[0]!.split("/").slice(0, 2).join("/").replace(/\.git$/iu, "");
  return STORY_REPO.test(name) ? name : null;
}
