/**
 * A story recording: what one public repository's Git history says about how the project grew.
 *
 * It is read from a full clone, so recording costs no rate limit and the page that plays it makes no
 * request at all; or, with less detail, by a visitor's own browser from GitHub's public API, and then
 * `reading` says how much was seen. It holds dates, paths, commit subjects and
 * counts. It never holds an author, an email or anything that would let a reader rank people.
 *
 * Three words say how each thing is known. `observed` was read from Git. `derived` follows from it
 * by a stated rule. `declared` was written by the repository owner (a `commitatlas-story` export).
 */
export const STORY_RECORDING_VERSION = 1 as const;
export const STORY_RECORDING_KIND = "commitatlas-story-recording" as const;
/** Directions around the island. Every file path has one, so a bump on the coast is a place in the tree. */
export const STORY_BINS = 120;
export const MAX_STORY_RINGS = 96;
export const MAX_STORY_AREAS = 9;
export const MAX_STORY_MOMENTS = 24;
export const MAX_STORY_CHAPTERS = 7;
export const MAX_STORY_RECORDING_BYTES = 256 * 1024;

export const STORY_MARKS = [
  "first", "release", "area", "sweep", "busiest", "quiet", "return", "count", "latest", "declared",
] as const;
export type StoryMark = (typeof STORY_MARKS)[number];
export type StoryOrigin = "observed" | "derived" | "declared";

export interface StoryArea {
  /** The path prefix as it is in the repository, `(top level)`, or `everything else`. */
  readonly label: string;
  /** First direction (inclusive) and last direction (exclusive) this area owns, clockwise from north. */
  readonly from: number;
  readonly to: number;
  /** File changes counted in this area over the whole recording. */
  readonly touches: number;
  /** First day a commit changed a file here. */
  readonly since: string;
}

export interface StoryRing {
  /** Commits that entered the history in this step. Zero is an observed quiet step, not a gap in the data. */
  readonly commits: number;
  /** File changes per direction; empty when the step had none. */
  readonly touches: readonly number[];
}

export interface StoryMoment {
  readonly id: string;
  readonly date: string;
  /** Last day of the moment, for a stretch of time (a quiet or a busy stretch). */
  readonly until?: string;
  readonly mark: StoryMark;
  readonly origin: StoryOrigin;
  /** One plain sentence or phrase. Never an estimate. */
  readonly title: string;
  /** The commit subject, exactly as written, when the moment is a commit. */
  readonly quote?: string;
  readonly detail?: string;
  /** Where to check it, inside this repository on github.com. Null only when an owner declared a moment without a source. */
  readonly url: string | null;
  /** Direction on the island, or null when the moment belongs to the whole project. */
  readonly bin: number | null;
}

export interface StoryChapter {
  readonly from: string;
  readonly to: string;
  readonly title: string;
  readonly line: string;
  readonly commits: number;
}

/** How much of the history a recording read through GitHub's public API has seen. */
export interface StoryReadingWay {
  readonly from: "github-api";
  readonly on: string;
  readonly calls: number;
  /** Every commit was listed. When false, commits were only counted at the end of each step, merges among them. */
  readonly every: boolean;
  /** At how many of the steps the number of commits is known, when not at all of them. */
  readonly counted?: number | undefined;
  /** How many file trees were compared. */
  readonly compared: number;
  /** Few questions were left in GitHub's hour, so the steps are coarser than they could have been. */
  readonly short: boolean;
  /** The last day whose files were compared, when GitHub cuts the file list of later days short. Nothing is known about where later work fell. */
  readonly filesTo?: string | undefined;
}

export interface StoryRecording {
  readonly schemaVersion: typeof STORY_RECORDING_VERSION;
  readonly kind: typeof STORY_RECORDING_KIND;
  readonly repo: string;
  /** Full hash of the commit the recording ends at. */
  readonly head: string;
  /** Commits counted; merge commits are left out because they change no file of their own. */
  readonly commits: number;
  readonly merges: number;
  readonly span: { readonly from: string; readonly to: string };
  /** Each ring is one step of this many days, starting at `span.from`. */
  readonly stepDays: number;
  readonly areas: readonly StoryArea[];
  readonly rings: readonly StoryRing[];
  readonly moments: readonly StoryMoment[];
  readonly chapters: readonly StoryChapter[];
  /** Present when the recording was read from GitHub's public API and not from a full clone. */
  readonly reading?: StoryReadingWay;
  readonly limitations: readonly string[];
}

const DAY = 86_400_000;
export function storyDay(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY;
}
export function storyDate(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}
/** Where a date falls in the recording, in rings from the first day. Clamped to the recording. */
export function storyRingAt(recording: Pick<StoryRecording, "span" | "stepDays" | "rings">, date: string): number {
  const ring = (storyDay(date) - storyDay(recording.span.from)) / recording.stepDays;
  return Math.min(recording.rings.length, Math.max(0, ring));
}

/** The title of the first moment when the reading could not tell that nothing is older. */
export const STORY_NEAR_FIRST = "The earliest commit found";
/** What the summit is: the first commit, or only the earliest one a reading found. */
export const storySummit = (recording: Pick<StoryRecording, "moments">) => (recording.moments.some(({ mark, title }) => mark === "first" && title === STORY_NEAR_FIRST) ? "the earliest commit found" : "the first commit");
