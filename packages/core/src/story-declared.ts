import { z } from "zod";
import { parseStoryRecording } from "./story-recording.js";
import { MAX_STORY_MOMENTS, type StoryMark, type StoryMoment, type StoryRecording } from "./story.js";

/**
 * Adds what a repository's owner wrote about it to what Git says. The input is a `commitatlas-story`
 * export or the `commitatlas-story-history` file it is made from. Every entry keeps the word
 * `declared`, so a reader can always tell the owner's account from the history.
 */
const EVENT_KINDS = ["milestone", "release", "change", "note"] as const;
/** Leaves room for the history itself: at most half of the moments are the owner's. */
export const MAX_DECLARED_MOMENTS = MAX_STORY_MOMENTS / 2;
/** What gives way first when the owner's entries need room. */
const GIVES_WAY: readonly StoryMark[] = ["count", "area", "quiet", "return", "busiest", "sweep", "release"];

const DeclaredSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.enum(["commitatlas-story", "commitatlas-story-history"]),
  repo: z.string().max(140),
  events: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u), kind: z.enum(EVENT_KINDS), title: z.string().trim().min(1).max(120),
    detail: z.string().trim().min(1).max(500).optional(), url: z.string().max(500).optional(),
    origin: z.enum(["declared", "observed"]).optional(),
  })).min(1).max(130),
});

export function isDeclaredStory(input: unknown): boolean {
  const kind = typeof input === "object" && input !== null ? (input as { kind?: unknown }).kind : undefined;
  return kind === "commitatlas-story" || kind === "commitatlas-story-history";
}

function cut(text: string, most: number): string {
  if (text.length <= most) return text;
  const space = text.lastIndexOf(" ", most - 1);
  return `${text.slice(0, space > most / 2 ? space : most - 1).replace(/[\uD800-\uDBFF]$/u, "").trimEnd()}\u2026`;
}

export function addDeclaredStory(recording: StoryRecording, input: unknown): StoryRecording {
  const parsed = DeclaredSchema.safeParse(input);
  if (!parsed.success) throw new Error("Not a commitatlas-story v1 file");
  if (parsed.data.repo.trim().toLowerCase() !== recording.repo.toLowerCase()) throw new Error(`That story is not about ${recording.repo}`);
  if (recording.moments.some((moment) => moment.origin === "declared")) throw new Error("This recording already holds the owner's words");
  // An observed entry came from the same public record that Git holds, so only the owner's own words are added.
  const written = parsed.data.events.filter((event) => event.origin !== "observed");
  const inside = written.filter((event) => event.date >= recording.span.from && event.date <= recording.span.to
    // A recording names nobody, and any `@` could be a mention or an address, so such an entry is left out and counted.
    && !`${event.title}${event.detail ?? ""}${event.url ?? ""}`.includes("@"));
  const shown = inside.map((event, index) => ({ event, index }))
    .sort((a, b) => EVENT_KINDS.indexOf(a.event.kind) - EVENT_KINDS.indexOf(b.event.kind) || a.index - b.index)
    .slice(0, MAX_DECLARED_MOMENTS).sort((a, b) => (a.event.date < b.event.date ? -1 : a.event.date > b.event.date ? 1 : a.index - b.index));
  if (shown.length === 0) throw new Error("No entry the owner wrote can be shown: each is outside the recorded days or holds an @");

  const prefix = `https://github.com/${parsed.data.repo.trim()}`.toLowerCase();
  let kept = [...recording.moments];
  const declared = shown.map(({ event }, index): StoryMoment => {
    // The export writes the repository in its own letter case; a recording's sources use the recording's.
    const url = event.url === undefined ? null : event.url.toLowerCase().startsWith(prefix)
      ? `https://github.com/${recording.repo}${event.url.slice(prefix.length)}` : event.url;
    // When both tell of the same commit or release, the owner's words are the better telling.
    const same = url === null ? undefined : kept.find((moment) => moment.url === url && moment.mark !== "first" && moment.mark !== "latest");
    if (same) kept = kept.filter((moment) => moment !== same);
    return {
      id: `declared-${index + 1}`, date: event.date, mark: "declared", origin: "declared", title: event.title,
      ...(event.detail ? { detail: cut(event.detail, 300) } : {}), url, bin: same?.bin ?? null,
    };
  });
  for (const mark of GIVES_WAY) {
    for (let at = kept.length - 1; at >= 0 && kept.length + declared.length > MAX_STORY_MOMENTS; at -= 1) {
      if (kept[at]!.mark === mark) kept.splice(at, 1);
    }
  }
  const order = (moment: StoryMoment) => (moment.mark === "first" ? 0 : moment.mark === "latest" ? 2 : 1);
  const moments = [...kept, ...declared].map((moment, index) => ({ moment, index }))
    .sort((a, b) => (a.moment.date < b.moment.date ? -1 : a.moment.date > b.moment.date ? 1 : order(a.moment) - order(b.moment) || a.index - b.index))
    .map(({ moment }) => moment);
  const left = written.length - shown.length;
  return parseStoryRecording({
    ...recording, moments,
    limitations: [
      ...recording.limitations,
      `${declared.length === 1 ? "One moment was" : `${declared.length} moments were`} written by the repository's owner and not checked against Git.${
        left > 0 ? ` ${left} more ${left === 1 ? "entry is" : "entries are"} not shown.` : ""}`,
    ],
  });
}
