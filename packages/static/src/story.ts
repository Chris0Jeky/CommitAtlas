import { lstat, readFile } from "node:fs/promises";
import type { PortfolioSnapshot } from "@commit-atlas/github";
import { themes } from "@commit-atlas/svg";
import { z } from "zod";
import { assertTracked, resolveContainedPath, type StaticConfig } from "./config.js";
import { buildProjectCatalog, type ProjectCatalogEntry } from "./projects-catalog.js";

/**
 * The embeddable repository story: one configured public project's dated history, as
 * `story.json` (data) and `story.html` (a script-free viewer rendered from that same data).
 *
 * The history file is owner-declared and tracked; the project block and the observed events come
 * from the same validated snapshot as `projects.json`. Every event carries its origin, so a reader
 * can always tell what GitHub reported from what the owner wrote. Nothing here fetches anything.
 */
export const STORY_SCHEMA_VERSION = 1 as const;
export const STORY_HISTORY_KIND = "commitatlas-story-history" as const;
export const MAX_STORY_HISTORY_BYTES = 64 * 1024;
export const MAX_STORY_EVENTS = 120;
/**
 * Output budget for `story.json` and `story.html`, derived from the input cap rather than the
 * generic 64 KiB text limit. HTML escaping grows owner text at most 6x (`"` to `&quot;`) and JSON
 * at most 2x, plus bounded per-event markup, so a history within MAX_STORY_HISTORY_BYTES always
 * fits. A history the reader accepts must never fail the whole generation run on output size.
 */
export const MAX_STORY_ARTIFACT_BYTES = 512 * 1024;

export const STORY_EVENT_KINDS = ["milestone", "release", "change", "note"] as const;
export type StoryEventKind = (typeof STORY_EVENT_KINDS)[number];

export interface StoryEvent {
  readonly date: string;
  readonly kind: StoryEventKind;
  readonly title: string;
  readonly detail?: string;
  readonly url?: string;
  /** `declared`: written by the owner in the tracked history file. `observed`: read from the public snapshot. */
  readonly origin: "declared" | "observed";
}

export interface StoryExport {
  readonly schemaVersion: typeof STORY_SCHEMA_VERSION;
  readonly kind: "commitatlas-story";
  readonly generator: "CommitAtlas";
  readonly user: string;
  readonly repo: string;
  readonly generatedAt: string;
  readonly asOf: string;
  readonly title: string;
  readonly summary?: string;
  readonly project: ProjectCatalogEntry;
  readonly span: { readonly from: string; readonly to: string };
  readonly counts: Readonly<Record<StoryEventKind, number>> & { readonly declared: number; readonly observed: number };
  readonly events: readonly StoryEvent[];
  readonly limitations: readonly string[];
}

export interface StoryArtifacts {
  readonly "story.json": string;
  readonly "story.html": string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const NoControl = (max: number) => z.string().trim().min(1).max(max)
  .refine((value) => ![...value].some((character) => {
    const code = character.codePointAt(0)!;
    return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
  }), "Expected text without control characters");

const StoryHistorySchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal(STORY_HISTORY_KIND),
  repo: z.string().trim().min(3).max(140),
  title: NoControl(120),
  summary: NoControl(500).optional(),
  events: z.array(z.object({
    date: z.string().regex(DATE),
    kind: z.enum(STORY_EVENT_KINDS),
    title: NoControl(120),
    detail: NoControl(500).optional(),
    url: z.string().max(500).optional(),
  }).strict()).min(1).max(MAX_STORY_EVENTS),
}).strict();

export type StoryHistory = z.infer<typeof StoryHistorySchema>;

const LIMITATIONS = [
  "Declared events are written by the repository owner and are not verified against Git history.",
  "Observed events are limited to the latest published release and latest public push in the snapshot.",
  "This story is not a complete changelog and does not measure quality, effort or impact.",
] as const;

/** Read the tracked, contained history file named by `config.story`. No URL input is accepted. */
export async function loadStoryHistory(root: string, story: NonNullable<StaticConfig["story"]>): Promise<StoryHistory> {
  const file = await resolveContainedPath(root, story.path, { mustExist: true, label: "story" });
  await assertTracked(root, file).catch(() => { throw new Error("story history must be tracked by the current Git repository"); });
  const metadata = await lstat(file);
  if (!metadata.isFile() || metadata.size > MAX_STORY_HISTORY_BYTES) {
    throw new Error(`story history must be a regular JSON file of at most ${MAX_STORY_HISTORY_BYTES} bytes`);
  }
  const bytes = await readFile(file);
  if (bytes.length > MAX_STORY_HISTORY_BYTES) throw new Error("story history grew past its size limit");
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("story history must contain valid UTF-8 JSON");
  }
  return parseStoryHistory(input);
}

export function parseStoryHistory(input: unknown): StoryHistory {
  const parsed = StoryHistorySchema.safeParse(input);
  // Never echo the body or schema diagnostics: the file is owner text, and the error is logged.
  if (!parsed.success) throw new Error("story history does not match commitatlas-story-history v1");
  return parsed.data;
}

export function buildStory(snapshot: PortfolioSnapshot, config: StaticConfig, history: StoryHistory): StoryExport {
  if (!config.story) throw new Error("story export requires a story configuration");
  const repoKey = config.story.repo.toLowerCase();
  if (history.repo.toLowerCase() !== repoKey) throw new Error("story history repository does not match the configured story repository");
  // Reuse the catalog's validated, bounded project entry rather than re-deriving project fields.
  const project = buildProjectCatalog(snapshot, config).projects.find((entry) => entry.repo.toLowerCase() === repoKey);
  if (!project) throw new Error("story repository is not a configured project");
  const asOf = snapshot.metrics.window.to;
  const repoPrefix = `https://github.com/${project.repo.toLowerCase()}/`;

  const declared: StoryEvent[] = history.events.map((event) => {
    assertRealDate(event.date);
    // A story cannot run ahead of its evidence: a future-dated event is rejected, never shown.
    if (event.date > asOf) throw new Error("story history contains an event after the snapshot date");
    let url: string | undefined;
    if (event.url !== undefined) {
      url = canonicalGitHubUrl(event.url) ?? undefined;
      if (!url || !(url.toLowerCase().startsWith(repoPrefix) || `${url.toLowerCase()}/` === repoPrefix)) {
        throw new Error("story event links must point into the story repository on github.com");
      }
    }
    return {
      date: event.date, kind: event.kind, title: event.title,
      ...(event.detail ? { detail: event.detail } : {}), ...(url ? { url } : {}), origin: "declared",
    };
  });

  const observed: StoryEvent[] = [];
  const snapshotProject = snapshot.projects?.projects.find((entry) => entry.repo.toLowerCase() === repoKey);
  if (snapshotProject?.releaseState === "published" && project.release && snapshotProject.release) {
    const date = snapshotProject.release.publishedAt.slice(0, 10);
    if (DATE.test(date) && date <= asOf) {
      observed.push({
        date, kind: "release", title: `Latest release ${project.release.name || project.release.tag}`.trim(),
        ...(project.release.tag ? { detail: `Tag ${project.release.tag}` } : {}),
        url: project.release.url, origin: "observed",
      });
    }
  }
  if (project.pushedAt) {
    const date = project.pushedAt.slice(0, 10);
    if (DATE.test(date) && date <= asOf) {
      observed.push({ date, kind: "change", title: "Latest public push", origin: "observed" });
    }
  }

  // Stable order: date, then declared before observed, then file order.
  const events = [...declared, ...observed]
    .map((event, index) => ({ event, index }))
    .sort((left, right) => left.event.date.localeCompare(right.event.date) || left.index - right.index)
    .map(({ event }) => event);
  const counts = { milestone: 0, release: 0, change: 0, note: 0, declared: declared.length, observed: observed.length };
  for (const event of events) counts[event.kind] += 1;

  return {
    schemaVersion: STORY_SCHEMA_VERSION,
    kind: "commitatlas-story",
    generator: "CommitAtlas",
    user: snapshot.profile.login,
    repo: project.repo,
    generatedAt: snapshot.freshness.generatedAt,
    asOf,
    title: history.title,
    ...(history.summary ? { summary: history.summary } : {}),
    project,
    span: { from: events[0]!.date, to: asOf },
    counts,
    events,
    limitations: [...LIMITATIONS],
  };
}

export function renderStoryArtifacts(snapshot: PortfolioSnapshot, config: StaticConfig, history: StoryHistory): StoryArtifacts {
  const story = buildStory(snapshot, config, history);
  return {
    "story.json": `${JSON.stringify(story, null, 2)}\n`,
    "story.html": renderStoryHtml(story, config.theme),
  };
}

/**
 * A complete, script-free HTML document. Its CSP forbids every fetch (`default-src 'none'`), so it
 * works from any static host or `file://`, inside a sandboxed iframe, and cannot load anything.
 * Links are ordinary anchors the reader may choose to follow; they open outside the frame.
 */
export function renderStoryHtml(story: StoryExport, themeName: StaticConfig["theme"]): string {
  const theme = themes[themeName];
  const years = new Map<string, StoryEvent[]>();
  for (const event of story.events) {
    const year = event.date.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), event]);
  }
  const project = story.project;
  const facts = [
    `Lifecycle ${project.lifecycle}`,
    `CI ${project.ci.label}`,
    ...(project.release ? [`Latest release ${project.release.tag || project.release.name}`] : []),
    `${project.openIssuesAndPullRequests} open issues/PRs`,
  ];
  const sections = [...years].map(([year, events]) => [
    `<section aria-labelledby="y${year}"><h2 id="y${year}">${year}</h2><ol>`,
    ...events.map((event) => {
      const title = event.url
        ? `<a href="${escapeHtml(event.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(event.title)}</a>`
        : escapeHtml(event.title);
      return `<li class="${event.kind} ${event.origin}"><time datetime="${event.date}">${event.date}</time>`
        + `<span class="tag">${event.kind} · ${event.origin}</span><strong>${title}</strong>`
        + (event.detail ? `<p>${escapeHtml(event.detail)}</p>` : "") + "</li>";
    }),
    "</ol></section>",
  ].join("\n"));

  return [
    "<!doctype html>",
    `<html lang="en" data-commitatlas-story="${STORY_SCHEMA_VERSION}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<meta name="color-scheme" content="${theme.scheme}">`,
    `<title>${escapeHtml(story.title)} · ${escapeHtml(project.label)}</title>`,
    "<style>",
    `:root{--bg:${theme.background};--surface:${theme.surface};--text:${theme.text};--muted:${theme.muted};--accent:${theme.accent};--rule:${theme.border};--chrome:${theme.chrome}}`,
    "*{box-sizing:border-box}body{margin:0;padding:16px;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif}",
    "main{max-width:760px;margin:0 auto}header{border-bottom:1px solid var(--rule);padding-bottom:12px;margin-bottom:8px}",
    "h1{font-size:1.4rem;margin:0 0 4px}h2{font:600 .85rem/1 ui-monospace,monospace;letter-spacing:.08em;color:var(--chrome);margin:20px 0 8px}",
    ".meta,.facts,footer{color:var(--muted);font-size:.85rem}.facts{display:flex;flex-wrap:wrap;gap:4px 12px;padding:0;list-style:none;margin:8px 0 0}",
    "ol{list-style:none;margin:0;padding:0 0 0 14px;border-left:2px solid var(--rule)}ol>li{position:relative;margin:0 0 12px;padding:8px 10px;background:var(--surface);border-radius:6px}",
    "ol>li::before{content:'';position:absolute;left:-21px;top:14px;width:10px;height:10px;border-radius:50%;background:var(--bg);border:2px solid var(--accent)}",
    "ol>li.observed::before{background:var(--accent)}time{font:.8rem ui-monospace,monospace;color:var(--muted);margin-right:8px}",
    ".tag{font:.72rem ui-monospace,monospace;color:var(--chrome);text-transform:uppercase}strong{display:block;font-weight:600}",
    "ol>li p{margin:4px 0 0;color:var(--muted)}a{color:var(--accent)}footer{border-top:1px solid var(--rule);margin-top:16px;padding-top:8px}",
    "</style>",
    "</head>",
    "<body>",
    "<main>",
    "<header>",
    `<h1>${escapeHtml(story.title)}</h1>`,
    `<div class="meta">${escapeHtml(project.label)} · <code>${escapeHtml(story.repo)}</code> · ${story.span.from} → ${story.asOf}</div>`,
    ...(story.summary ? [`<p>${escapeHtml(story.summary)}</p>`] : []),
    `<ul class="facts">${facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>`,
    "</header>",
    ...sections,
    "<footer>",
    `<p>${story.counts.declared} declared and ${story.counts.observed} observed events. Hollow markers are owner-declared; filled markers were observed in the public GitHub snapshot generated at <time datetime="${escapeHtml(story.generatedAt)}">${escapeHtml(story.generatedAt)}</time>.</p>`,
    `<p>${story.limitations.map(escapeHtml).join(" ")}</p>`,
    "</footer>",
    "</main>",
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

function canonicalGitHubUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username || url.password || url.port) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function assertRealDate(value: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("story history contains an invalid calendar date");
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!
  ));
}
