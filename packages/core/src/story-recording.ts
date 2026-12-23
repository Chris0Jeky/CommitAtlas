import { z } from "zod";
import {
  MAX_STORY_AREAS, MAX_STORY_CHAPTERS, MAX_STORY_MOMENTS, MAX_STORY_RINGS, STORY_BINS,
  STORY_MARKS, STORY_RECORDING_KIND, STORY_RECORDING_VERSION, storyDate, storyDay, type StoryRecording,
} from "./story.js";

/** Marks that reorder the text around them, so a title could read as something it is not. */
const DIRECTION_CONTROL = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const text = (max: number) => z.string().min(1).max(max).refine((value) => ![...value].some((character) => {
  const code = character.codePointAt(0)!;
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f) || DIRECTION_CONTROL.test(character);
}), "Expected text without control characters");
const HASH = "[0-9a-f]{40}(?:[0-9a-f]{24})?";
/** What a moment read from Git may open: the commit or the release it names, or the recorded history between two days. */
const COMMIT_SOURCE = new RegExp(`^/commit/${HASH}$`, "u");
const RELEASE_SOURCE = /^\/releases\/tag\/[^/?#]+$/u;
const RANGE_SOURCE = new RegExp(`^/commits/(${HASH})\\?since=(\\d{4}-\\d{2}-\\d{2})&until=(\\d{4}-\\d{2}-\\d{2})$`, "u");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).refine(
  (value) => { const day = storyDay(value); return Number.isFinite(day) && storyDate(day) === value; }, "Expected a real date");
const count = z.number().int().min(0).max(100_000_000);

const RecordingSchema = z.object({
  schemaVersion: z.literal(STORY_RECORDING_VERSION),
  kind: z.literal(STORY_RECORDING_KIND),
  repo: z.string().regex(/^(?!-)[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/u),
  head: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u),
  commits: count.min(1),
  merges: count,
  span: z.object({ from: date, to: date }).strict(),
  stepDays: z.number().int().min(1).max(3_660),
  areas: z.array(z.object({
    label: text(80), from: z.number().int().min(0).max(STORY_BINS - 1), to: z.number().int().min(1).max(STORY_BINS),
    touches: count, since: date,
  }).strict()).min(1).max(MAX_STORY_AREAS),
  rings: z.array(z.object({
    commits: count,
    touches: z.array(count).refine((value) => value.length === 0 || value.length === STORY_BINS, "Expected one count per direction"),
  }).strict()).min(1).max(MAX_STORY_RINGS),
  moments: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]{1,60}$/u), date, until: date.optional(), mark: z.enum(STORY_MARKS),
    origin: z.enum(["observed", "derived", "declared"]), title: text(140), quote: text(200).optional(), detail: text(300).optional(),
    url: z.string().max(500).nullable(), bin: z.number().int().min(0).max(STORY_BINS - 1).nullable(),
  }).strict()).min(1).max(MAX_STORY_MOMENTS),
  chapters: z.array(z.object({ from: date, to: date, title: text(60), line: text(200), commits: count }).strict())
    .min(1).max(MAX_STORY_CHAPTERS),
  reading: z.object({
    from: z.literal("github-api"), on: date, calls: z.number().int().min(1).max(10_000), every: z.boolean(), compared: z.number().int().min(1).max(MAX_STORY_RINGS), short: z.boolean(), counted: z.number().int().min(1).max(MAX_STORY_RINGS).optional(), filesTo: date.optional(),
  }).strict().optional(),
  limitations: z.array(text(300)).min(1).max(16),
}).strict().superRefine((value, context) => {
  const fail = (message: string) => context.addIssue({ code: "custom", message });
  if (value.span.to < value.span.from) fail("The recording ends before it starts");
  const days = storyDay(value.span.to) - storyDay(value.span.from) + 1;
  if (Math.ceil(days / value.stepDays) !== value.rings.length) fail("Rings do not cover the recorded span");
  if (value.rings.reduce((sum, ring) => sum + ring.commits, 0) !== value.commits) fail("Ring commits do not add up to the recorded commits");
  value.areas.forEach((area, index) => {
    if (area.from !== (index === 0 ? 0 : value.areas[index - 1]!.to) || area.to <= area.from) fail("Areas must cover every direction once");
  });
  if (value.reading && value.reading.on !== value.span.to) fail("A reading ends on the day it was made");
  if (value.reading?.filesTo && (value.reading.filesTo < value.span.from || value.reading.filesTo >= value.span.to)) fail("The files are compared inside the recorded span");
  if (value.areas.at(-1)!.to !== STORY_BINS) fail("Areas must cover every direction once");
  const inside = (day: string) => day >= value.span.from && day <= value.span.to;
  const prefix = `https://github.com/${value.repo}`;
  const ids = new Set<string>();
  for (const [index, moment] of value.moments.entries()) {
    if (!inside(moment.date) || (moment.until && (!inside(moment.until) || moment.until < moment.date))) fail("A moment is outside the recorded span");
    if (index > 0 && moment.date < value.moments[index - 1]!.date) fail("Moments must be in date order");
    if (ids.has(moment.id)) fail("Moment ids must be unique");
    ids.add(moment.id);
    const words = [moment.url ?? "", moment.title, moment.quote ?? "", moment.detail ?? ""];
    // Any `@` could be a mention or an address.
    if (words.some((value) => value.includes("@"))) fail("A moment must not name a person or an address");
    if (moment.mark === "count") {
      const by = value.rings.slice(0, Math.floor((storyDay(moment.date) - storyDay(value.span.from)) / value.stepDays) + 1).reduce((sum, ring) => sum + ring.commits, 0);
      if (!(Number(/^count-(\d+)$/u.exec(moment.id)?.[1]) <= by)) fail("A counted commit comes before the recording holds that many");
    }
    if ((moment.origin === "declared") !== (moment.mark === "declared")) fail("Only the owner's words are declared");
    if (moment.url === null) {
      if (moment.origin !== "declared") fail("A moment read from Git must name its source");
      continue;
    }
    let canonical = "";
    try { canonical = new URL(moment.url).toString(); } catch { /* reported below */ }
    if (canonical !== moment.url || !(moment.url === prefix || moment.url.startsWith(`${prefix}/`))) fail("Moment sources must be inside the repository on github.com");
    if (moment.origin === "declared") continue;
    const source = moment.url.slice(prefix.length);
    const range = RANGE_SOURCE.exec(source);
    const fits = moment.mark === "release" ? RELEASE_SOURCE.test(source)
      : moment.mark === "busiest" || moment.mark === "quiet" ? range !== null && range[1] === value.head && range[2] === moment.date && range[3] === (moment.until ?? moment.date)
        : COMMIT_SOURCE.test(source);
    if (!fits) fail("A moment read from Git must open the commit, release or days it names");
  }
  if ([...value.areas.map((area) => area.label), ...value.chapters.flatMap((chapter) => [chapter.title, chapter.line]), ...value.limitations].some((words) => words.includes("@"))) fail("A recording must not name a person or an address");
  value.chapters.forEach((chapter, index) => {
    const expected = index === 0 ? value.span.from : storyDate(storyDay(value.chapters[index - 1]!.to) + 1);
    if (chapter.from !== expected || chapter.to < chapter.from) fail("Chapters must cover the recorded span without gaps");
  });
  if (value.chapters.at(-1)!.to !== value.span.to) fail("Chapters must cover the recorded span without gaps");
});

/** Validate untrusted input (a file the reader opened, or a tracked recording). Errors never echo the body. */
export function parseStoryRecording(input: unknown): StoryRecording {
  const parsed = RecordingSchema.safeParse(input);
  if (!parsed.success) {
    const custom = parsed.error.issues.find((issue) => issue.code === "custom" && issue.path.length === 0);
    throw new Error(custom ? `Not a usable story recording: ${custom.message}` : "Not a commitatlas-story-recording v1 file");
  }
  return parsed.data;
}
