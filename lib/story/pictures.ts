import type { StoryMoment, StoryRecording } from "@commit-atlas/core/story";
import { SITE_ORIGIN } from "@/lib/site";
import { storyCount, storyLength } from "./words";

/**
 * The pictures of each story. They are tracked files served as static assets, so an embed in
 * a README costs this site no render and GitHub no request.
 *
 * `chart*` is drawn by `renderStoryPlate` (`npm run story:charts`, checked by `catalog.test.ts`).
 * `scene` and `share` are photographs of the moving scene (`scripts/story-pictures.mjs`). So is the picture
 * of each moment: the island as it stood that day, shown where a link to the moment is shared.
 */
export const STORY_PICTURES = {
  chart: { suffix: ".svg", theme: "ember", layout: "wide", width: 1200, height: 630 },
  chartLight: { suffix: "-light.svg", theme: "paper", layout: "wide", width: 1200, height: 630 },
  chartTall: { suffix: "-tall.svg", theme: "ember", layout: "tall", width: 900, height: 1200 },
  chartGrow: { suffix: "-grow.svg", theme: "ember", layout: "wide", motion: "grow", width: 1200, height: 630 },
  chartGrowLight: { suffix: "-grow-light.svg", theme: "paper", layout: "wide", motion: "grow", width: 1200, height: 630 },
  scene: { suffix: ".jpg", width: 1200, height: 750 },
  share: { suffix: "-share.jpg", width: 1200, height: 630 },
} as const;
export type StoryPicture = keyof typeof STORY_PICTURES;
export const STORY_CHARTS = ["chart", "chartLight", "chartTall", "chartGrow", "chartGrowLight"] as const satisfies readonly StoryPicture[];

/** Every story of this site in one sea (`renderStoryArchipelago`), as tracked files too. */
export const STORY_SEAS = {
  wide: { path: "/islands/sea.svg", theme: "ember", layout: "wide", motion: "still", width: 1200, height: 630 },
  wideGrow: { path: "/islands/sea-grow.svg", theme: "ember", layout: "wide", motion: "grow", width: 1200, height: 630 },
  tall: { path: "/islands/sea-tall.svg", theme: "ember", layout: "tall", motion: "still", width: 720, height: 1040 },
  tallGrow: { path: "/islands/sea-tall-grow.svg", theme: "ember", layout: "tall", motion: "grow", width: 720, height: 1040 },
} as const;
export type StorySea = keyof typeof STORY_SEAS;

export function storySlug(repo: string): string {
  return repo.replace("/", "--");
}

export function storyPath(repo: string): string {
  return `/story/${repo}`;
}

export function storyPicturePath(repo: string, picture: StoryPicture): string {
  return `/islands/${storySlug(repo)}${STORY_PICTURES[picture].suffix}`;
}

/** The story opened at one of its moments. */
export function storyMomentPath(repo: string, moment: Pick<StoryMoment, "id">, outline?: string): string {
  return `${storyPath(repo)}?at=${encodeURIComponent(moment.id)}${outline ? `&i=${outline}` : ""}`;
}

/** The size is `STORY_PICTURES.share`. */
export function storyMomentPicturePath(repo: string, moment: Pick<StoryMoment, "id">): string {
  return `/islands/${storySlug(repo)}/${moment.id}.jpg`;
}

/** What the picture shows, for a reader who cannot see it. */
export function storyPictureAlt(recording: Pick<StoryRecording, "repo" | "span" | "commits">): string {
  return `The story of ${recording.repo} as an island: ${storyLength(recording.span)} of history, ${storyCount(recording.commits)} commits.`;
}

/** What a sea shows, for a reader who cannot see it. */
export function storySeaAlt(recordings: readonly Pick<StoryRecording, "repo" | "span" | "commits">[]): string {
  return `${recordings.length} projects as islands in one sea, coloured by one calendar. ${recordings.map(({ repo, span, commits }) =>
    `${repo}: ${span.from.slice(0, 4)} to ${span.to.slice(0, 4)}, ${storyCount(commits)} ${commits === 1 ? "commit" : "commits"}`).join(". ")}.`;
}

/**
 * README Markdown for a repository this site holds no files of: the preview picture, drawn from the outline in
 * its address, linked to the page that reads the story. It keeps the shape of the day the repository was read and holds
 * no number, so nothing in it can grow stale.
 */
export function storyVisitMarkdown(repo: string, outline: string, origin: string): string {
  const page = new URL(storyPath(repo), origin).href;
  return `[![${repo} as an island](${page}/picture.png?i=${outline})](${page}?i=${outline})`;
}

/** How the chart behaves in a README. Both end as the same picture. */
export const STORY_README = {
  grow: { label: "Growing", dark: "chartGrow", light: "chartGrowLight" },
  still: { label: "Still", dark: "chart", light: "chartLight" },
} as const;
export type StoryReadme = keyof typeof STORY_README;

/**
 * The other files a reader may be shown, first match wins. A browser need not tell a picture that its
 * reader prefers less motion, so the page around it chooses the still chart.
 */
export function storySources(repo: string, readme: StoryReadme): readonly { media: string; path: string }[] {
  const light = "(prefers-color-scheme: light)";
  const calm = "(prefers-reduced-motion: reduce)";
  return [
    ...(readme === "grow" ? [
      { media: `${calm} and ${light}`, path: storyPicturePath(repo, "chartLight") },
      { media: calm, path: storyPicturePath(repo, "chart") },
    ] : []),
    { media: light, path: storyPicturePath(repo, STORY_README[readme].light) },
  ];
}

/** README Markdown: the chart in the reader's own colour scheme, linked to the scene it is a still of. */
export function storyMarkdown(recording: Pick<StoryRecording, "repo" | "span" | "commits">, readme: StoryReadme = "grow", origin: string = SITE_ORIGIN): string {
  const at = (path: string) => new URL(path, origin).href;
  return [
    `<a href="${at(storyPath(recording.repo))}">`,
    "  <picture>",
    ...storySources(recording.repo, readme).map(({ media, path }) => `    <source media="${media}" srcset="${at(path)}">`),
    `    <img src="${at(storyPicturePath(recording.repo, STORY_README[readme].dark))}" alt="${storyPictureAlt(recording)}" width="100%">`,
    "  </picture>",
    "</a>",
  ].join("\n");
}
