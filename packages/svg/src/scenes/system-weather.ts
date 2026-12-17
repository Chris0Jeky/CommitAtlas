import { isRecord } from "@commit-atlas/github";
import type { PortfolioSnapshot } from "@commit-atlas/github";
import { escapeXml, themes } from "../index.js";
import type { SvgTheme } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { evidenceLabel, frame } from "../primitives/index.js";
import { coordinate } from "../primitives/common.js";
import { sceneSafeText } from "../scene-svg.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const STALE_MS = 72 * 3_600_000;
const MAX_FORWARD_SKEW_MS = 60_000;
const RELEASE_RECENT_MS = 12 * 7 * 86_400_000;
const SOURCES = ["github-rest", "github-graphql", "github-profile-html", "synthetic-demo"] as const;
const REPOSITORY = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.\.?$)[a-z\d._-]{1,100}$/iu;
const MAX_DAYS = 4_000;
const UNAVAILABLE_REASON = "Derived state is unavailable: no contribution trend basis.";

type BoardState = "ready" | "empty" | "unavailable";
interface Observation { readonly time: number; readonly source: string; readonly mode: "live" | "demo" | "partial"; readonly synthetic: boolean }
interface DayPoint { readonly date: string; readonly count: number }
interface WeatherLine { readonly id: "rhythm" | "release" | "concentration" | "breadth"; readonly label: string; readonly threshold: string }
interface ProjectTrend {
  readonly release: boolean;
  readonly language: string | null;
  readonly work: number;
  readonly publishedAt: number | null;
}
interface LensSummary {
  readonly activeDays: number;
  readonly activeWeeks: number;
  readonly mergedPullRequests: number;
  readonly reviews: number;
}
type LensBlock =
  | { readonly state: "fresh"; readonly rangeLabel: string; readonly summary: LensSummary;
      readonly lens: Pick<SceneLensProjection, "coverage" | "privacyNote" | "freshness"> }
  | { readonly state: "stale"; readonly ageDays: number }
  | { readonly state: "expired"; readonly ageDays: number }
  | { readonly state: "absent" }
  | { readonly state: "no-summary" };
interface WeatherModel {
  readonly generatedAtDate: string;
  readonly generatedAt: string;
  readonly source: string;
  readonly synthetic: boolean;
  readonly partial: boolean;
  readonly observedDays: number;
  readonly activeDays: number;
  readonly currentStreak: number;
  readonly board: BoardState;
  readonly projects: readonly ProjectTrend[];
  readonly lines: readonly WeatherLine[];
  readonly notices: readonly string[];
  readonly lens: LensBlock;
}

function instant(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u.test(value)) return null;
  const normalized = value.includes(".") ? value.replace(/\.(\d+)Z$/u, (_, digits: string) => `.${digits.padEnd(3, "0")}Z`) : value.replace(/Z$/u, ".000Z");
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === normalized ? time : null;
}
function utcDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
function dayTimestamp(value: string): number {
  return Date.parse(`${value}T00:00:00.000Z`);
}
function observation(value: unknown): Observation | null {
  if (!isRecord(value)) return null;
  const time = instant(value.generatedAt);
  if (time === null || typeof value.source !== "string" || !(SOURCES as readonly string[]).includes(value.source)) return null;
  if (value.mode !== "live" && value.mode !== "demo" && value.mode !== "partial") return null;
  if ((value.mode === "demo") !== (value.source === "synthetic-demo")) return null;
  return { time, source: value.source, mode: value.mode, synthetic: value.source === "synthetic-demo" };
}
function readDays(value: unknown): DayPoint[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_DAYS) return null;
  const days: DayPoint[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.date !== "string" || !utcDay(entry.date) || seen.has(entry.date)) return null;
    if (typeof entry.count !== "number" || !Number.isSafeInteger(entry.count) || entry.count < 0 || entry.count > 100_000) return null;
    seen.add(entry.date);
    days.push({ date: entry.date, count: entry.count });
  }
  days.sort((left, right) => left.date < right.date ? -1 : left.date > right.date ? 1 : 0);
  return days;
}
function currentStreak(days: readonly DayPoint[]): number {
  const latest = days[days.length - 1];
  if (!latest || latest.count === 0) return 0;
  const counts = new Map(days.map(day => [day.date, day.count]));
  let streak = 0;
  let cursor = dayTimestamp(latest.date);
  for (;;) {
    const date = new Date(cursor).toISOString().slice(0, 10);
    const count = counts.get(date);
    if (count === undefined || count === 0) break;
    streak += 1;
    cursor -= 86_400_000;
  }
  return streak;
}
function boundedName(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 400) return false;
  const clean = sceneSafeText(value).replace(/\s+/gu, " ").trim();
  const points = [...clean];
  return points.length > 0 && points.length <= 100;
}
function languageName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = sceneSafeText(value).trim();
  return trimmed !== "" && [...trimmed].length <= 80 ? trimmed : null;
}
function boundedToken(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 400) return false;
  let points = 0;
  for (const character of value) {
    if (++points > 160 || /[\s\p{Cc}\p{Cs}]/u.test(character)) return false;
  }
  return true;
}
function readWork(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 1_000_000) : 0;
}
function readBoard(value: unknown, root: Observation): { state: BoardState; projects: ProjectTrend[]; partial: boolean } {
  if (value === null || value === undefined) return { state: "unavailable", projects: [], partial: false };
  if (!isRecord(value)) return { state: "unavailable", projects: [], partial: false };
  const obs = observation(value.freshness);
  if (!obs || obs.synthetic !== root.synthetic || root.time - obs.time > STALE_MS || obs.time - root.time > MAX_FORWARD_SKEW_MS) {
    return { state: "unavailable", projects: [], partial: false };
  }
  if (!Array.isArray(value.projects) || value.projects.length > 6) return { state: "unavailable", projects: [], partial: obs.mode === "partial" };
  if (value.projects.length === 0) return { state: "empty", projects: [], partial: obs.mode === "partial" };
  const seen = new Set<string>();
  const projects: ProjectTrend[] = [];
  for (const row of value.projects) {
    if (!isRecord(row) || typeof row.repo !== "string" || row.repo.length > 140 || !REPOSITORY.test(row.repo)) {
      return { state: "unavailable", projects: [], partial: obs.mode === "partial" };
    }
    const repo = row.repo.toLowerCase();
    if (seen.has(repo) || !boundedName(row.name)) return { state: "unavailable", projects: [], partial: obs.mode === "partial" };
    seen.add(repo);
    const release = isRecord(row.release) ? row.release : null;
    const published = release ? instant(release.publishedAt) : null;
    const validRelease = row.releaseState === "published" && published !== null && published <= obs.time && release !== null && boundedToken(release.tag);
    projects.push({
      release: validRelease,
      language: languageName(row.primaryLanguage),
      work: readWork(row.openIssuesAndPullRequests),
      publishedAt: validRelease ? published : null,
    });
  }
  return { state: "ready", projects, partial: obs.mode === "partial" };
}
function readLensBlock(value: unknown): LensBlock {
  if (value === undefined) return { state: "absent" };
  if (!isRecord(value) || !("schemaVersion" in value) || !("summary" in value) || !("freshness" in value) || !("coverage" in value)) {
    return { state: "no-summary" };
  }
  const freshness = value.freshness;
  if (!isRecord(freshness) || !Number.isInteger(freshness.ageDays) || (freshness.ageDays as number) < 0) return { state: "no-summary" };
  const ageDays = freshness.ageDays as number;
  if (freshness.status === "expired") return { state: "expired", ageDays };
  if (freshness.status === "stale") return { state: "stale", ageDays };
  if (freshness.status !== "fresh") return { state: "no-summary" };
  const summary = value.summary;
  if (!isRecord(summary)) return { state: "no-summary" };
  const count = (key: string): number | null => {
    const number = summary[key];
    return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 ? number : null;
  };
  const activeDays = count("activeDays"), activeWeeks = count("activeWeeks");
  const mergedPullRequests = count("mergedPullRequests"), reviews = count("reviews");
  if (activeDays === null || activeWeeks === null || mergedPullRequests === null || reviews === null) return { state: "no-summary" };
  if (typeof value.rangeLabel !== "string" || typeof value.privacyNote !== "string") return { state: "no-summary" };
  if (!isRecord(value.coverage)) return { state: "no-summary" };
  return {
    state: "fresh",
    rangeLabel: sceneSafeText(value.rangeLabel),
    summary: { activeDays, activeWeeks, mergedPullRequests, reviews },
    lens: {
      coverage: value.coverage as unknown as SceneLensProjection["coverage"],
      privacyNote: value.privacyNote,
      freshness: freshness as unknown as SceneLensProjection["freshness"],
    },
  };
}
function buildWeather(inputs: { readonly snapshot: PortfolioSnapshot; readonly lens?: unknown }): WeatherModel | SceneUnavailable {
  const snapshot = inputs.snapshot;
  const root = observation(snapshot?.freshness);
  if (!root) return sceneUnavailable(UNAVAILABLE_REASON);
  const contribution = observation(snapshot?.contributions?.freshness);
  if (!contribution || contribution.synthetic !== root.synthetic ||
    root.time - contribution.time > STALE_MS || contribution.time - root.time > MAX_FORWARD_SKEW_MS) {
    return sceneUnavailable(UNAVAILABLE_REASON);
  }
  const days = readDays(snapshot.contributions.days);
  if (!days) return sceneUnavailable(UNAVAILABLE_REASON);
  const board = readBoard(snapshot.projects, root);
  const units = oscillationMetrics(days, board.projects, root.time);
  const lines: WeatherLine[] = [units.rhythm];
  const notices: string[] = [];
  if (board.state === "unavailable") {
    notices.push("PROJECT BOARD UNAVAILABLE · PROJECT-DERIVED LINES OMITTED");
  } else if (board.state === "empty") {
    notices.push("NO CONFIGURED PROJECTS · PROJECT-DERIVED LINES OMITTED");
  } else {
    lines.push(units.release, units.breadth);
    if (units.totalWork === 0) {
      notices.push("NO OBSERVED OPEN ISSUES OR PULL REQUESTS · CONCENTRATION LINE OMITTED");
    } else {
      lines.splice(2, 0, units.concentration);
    }
  }
  return {
    generatedAtDate: new Date(root.time).toISOString().slice(0, 10),
    generatedAt: new Date(root.time).toISOString(),
    source: root.source,
    synthetic: root.synthetic,
    partial: root.mode === "partial" || contribution.mode === "partial" || board.partial,
    observedDays: days.length,
    activeDays: days.filter(day => day.count > 0).length,
    currentStreak: units.streak,
    board: board.state,
    projects: board.projects,
    lines,
    notices,
    lens: readLensBlock(inputs.lens),
  };
}
function oscillationMetrics(days: readonly DayPoint[], projects: readonly ProjectTrend[], asOf: number): {
  rhythm: WeatherLine; release: WeatherLine; concentration: WeatherLine; breadth: WeatherLine;
  streak: number; totalWork: number;
} {
  const streak = currentStreak(days);
  const rhythm: WeatherLine = streak >= 3
    ? { id: "rhythm", label: "steady rhythm", threshold: "≥ 3 consecutive active contribution days ending on the latest observed day" }
    : streak === 0
      ? { id: "rhythm", label: "quiet interval", threshold: "0 consecutive active contribution days ending on the latest observed day" }
      : { id: "rhythm", label: "shifting rhythm", threshold: "1–2 consecutive active contribution days ending on the latest observed day" };
  const recent = projects.filter(project => project.release && project.publishedAt !== null && asOf - project.publishedAt <= RELEASE_RECENT_MS).length;
  const release: WeatherLine = recent >= 1
    ? { id: "release", label: "steady shipping", threshold: "≥ 1 configured project shows a published release within the last 12 weeks" }
    : { id: "release", label: "quiet shipping", threshold: "0 configured projects show a published release within the last 12 weeks" };
  const totalWork = projects.reduce((sum, project) => sum + project.work, 0);
  const topWork = projects.reduce((max, project) => Math.max(max, project.work), 0);
  const concentrated = totalWork > 0 && topWork / totalWork >= 0.5;
  const concentration: WeatherLine = concentrated
    ? { id: "concentration", label: "high concentration", threshold: "one project holds ≥ 50% of configured projects' observed open issues and pull requests" }
    : { id: "concentration", label: "even spread", threshold: "no single project holds ≥ 50% of configured projects' observed open issues and pull requests" };
  const languages = new Set(projects.map(project => project.language?.toLowerCase()).filter((value): value is string => !!value));
  const broad = projects.length >= 3 && languages.size >= 3;
  const breadth: WeatherLine = broad
    ? { id: "breadth", label: "broad front", threshold: "≥ 3 distinct primary languages across ≥ 3 configured projects" }
    : { id: "breadth", label: "narrow front", threshold: "fewer than 3 distinct primary languages or fewer than 3 configured projects" };
  return { rhythm, release, concentration, breadth, streak, totalWork };
}
function lensDescription(block: LensBlock): string {
  if (block.state === "fresh") {
    return `Lens summary for ${block.rangeLabel}: active days ${block.summary.activeDays}, active weeks ${block.summary.activeWeeks}, merged pull requests ${block.summary.mergedPullRequests}, reviews ${block.summary.reviews}. ` +
      `${sceneLensDescription(block.lens)}`;
  }
  if (block.state === "stale") return `STALE PROJECTION · ${block.ageDays} days old. Snapshot trends only; the stale lens summary was not used.`;
  if (block.state === "expired") return `Lens projection expired after ${block.ageDays} days and was refused; snapshot trends only.`;
  if (block.state === "no-summary") return "Lens projection summary unavailable; snapshot trends only.";
  return "Lens projection absent; snapshot trends only.";
}
function accessibility(model: WeatherModel): { title: string; description: string } {
  const lines = model.lines.map(line => `The ${line.label} line uses the invented threshold: ${line.threshold}; it is a hypothesis stamped HYPOTHESIS with a dashed trim and dashed dot, not a measurement`).join(". ");
  const notices = model.notices.length > 0 ? ` Notices: ${model.notices.join(". ")}.` : "";
  return {
    title: "System weather",
    description: `SCENE seeded from the ${model.generatedAtDate} snapshot. ${model.synthetic ? "Synthetic demo." : "Public GitHub evidence."} Source ${model.source}. ` +
      `${model.partial ? "Partial snapshot. " : ""}The trend basis has ${model.observedDays} observed contribution days with ${model.activeDays} active days and a current active streak of ${model.currentStreak}. ` +
      `${lines}. Each line is an invented band, never a claim about a person; line glyphs are decorative and carry no reading. All bands are hypotheses only. ` +
      `Project-derived lines cover ${model.projects.length} configured projects when available.${notices} ` +
      `${lensDescription(model.lens)} ` +
      "Ambient atmosphere drift is decorative parallax on two background bands with no text, opacity, or scale change; static output is complete.",
  };
}
function wrapLines(value: string, maxChars: number): string[] {
  const words = value.split(/\s+/u).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  const flush = () => {
    if (current) { lines.push(current); current = ""; }
  };
  for (const word of words) {
    const points = [...word];
    if (points.length > maxChars) {
      flush();
      for (let index = 0; index < points.length; index += maxChars) lines.push(points.slice(index, index + maxChars).join(""));
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if ([...candidate].length <= maxChars) current = candidate;
    else { flush(); current = word; }
  }
  flush();
  return lines.length > 0 ? lines : [""];
}
function text(x: number, y: number, value: string, ink: string, size: number, anchor = "start", family = MONO, weight?: number): string {
  return `<text x="${coordinate(x)}" y="${coordinate(y)}" fill="${ink}" font-family="${family}" font-size="${size}"${weight === undefined ? "" : ` font-weight="${weight}"`}${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${escapeXml(value)}</text>`;
}
interface RenderedLine { readonly line: WeatherLine; readonly top: number; readonly height: number; readonly thresholdLines: readonly string[] }
function layoutLines(model: WeatherModel, compact: boolean, width: number, start: number): { items: RenderedLine[]; bottom: number } {
  const items: RenderedLine[] = [];
  let cursor = start;
  for (const line of model.lines) {
    const wide = !compact;
    const contentX = wide ? 192 : 40;
    const maxChars = Math.max(16, Math.floor((width - 24 - contentX - 12) / 6.1));
    const thresholdLines = wrapLines(line.threshold, maxChars);
    const height = (wide ? 44 : 68) + thresholdLines.length * 13;
    items.push({ line, top: cursor, height, thresholdLines });
    cursor += height + 12;
  }
  return { items, bottom: cursor - 12 };
}
function lensBlockLines(block: LensBlock, compact: boolean, width: number): { heading: string; body: { value: string; ink: string; size: number }[]; strip: boolean } {
  const maxChars = Math.max(20, Math.floor((width - 80) / 5.8));
  if (block.state === "fresh") {
    const heading = wrapLines(`LENS SUMMARY · C0 SYNTHETIC · ${block.rangeLabel}`, maxChars).join(" ");
    const summary = wrapLines(`active days ${block.summary.activeDays} · active weeks ${block.summary.activeWeeks} · merged pull requests ${block.summary.mergedPullRequests} · reviews ${block.summary.reviews}`, maxChars);
    const coverage = block.lens.coverage;
    const score = coverage.scorePercent;
    const privacy = wrapLines(`${score === undefined ? "" : `coverage ${score}% · `}${block.lens.privacyNote}`, maxChars);
    return {
      heading,
      strip: false,
      body: [
        ...summary.map(value => ({ value, ink: "text" as const, size: 10 })),
        ...privacy.map(value => ({ value, ink: "muted" as const, size: 9 })),
      ],
    };
  }
  if (block.state === "stale") return { heading: wrapLines(`LENS PROJECTION STALE · ${block.ageDays} days old · SNAPSHOT TRENDS ONLY`, maxChars).join(" "), body: [], strip: true };
  if (block.state === "expired") return { heading: wrapLines(`LENS PROJECTION REFUSED · ${block.ageDays} days old · SNAPSHOT TRENDS ONLY`, maxChars).join(" "), body: [], strip: true };
  if (block.state === "no-summary") return { heading: wrapLines("LENS PROJECTION SUMMARY UNAVAILABLE · SNAPSHOT TRENDS ONLY", maxChars).join(" "), body: [], strip: true };
  return { heading: wrapLines("LENS PROJECTION ABSENT · SNAPSHOT TRENDS ONLY", maxChars).join(" "), body: [], strip: true };
}
function lineGlyph(line: WeatherLine, x: number, y: number, theme: SvgTheme): string {
  const lineAttrs = `fill="none" stroke="${theme.chrome}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"`;
  let marks = "";
  if (line.id === "rhythm") {
    marks = `<path d="M0 9H6l3-6 4 12 3-7 2 1h8" ${lineAttrs}/><circle cx="27" cy="9" r="1.4" fill="${theme.warning}"/>`;
  } else if (line.id === "release") {
    marks = `<path d="M1 16C8 16 16 12 23 4" ${lineAttrs}/><circle cx="24" cy="3" r="2" fill="${theme.warning}"/><path d="M1 12H7" ${lineAttrs} stroke-opacity="0.45"/>`;
  } else if (line.id === "concentration") {
    marks = `<circle cx="3" cy="3" r="1.4" fill="${theme.chrome}"/><circle cx="3" cy="9" r="1.4" fill="${theme.chrome}"/><circle cx="3" cy="15" r="1.4" fill="${theme.chrome}"/>` +
      `<path d="M4.4 3.6L17 8.4M4.5 9H16M4.4 14.4L17 9.6" ${lineAttrs}/>` +
      `<circle cx="20.5" cy="9" r="3.4" fill="none" stroke="${theme.chrome}" stroke-width="1.2"/><circle cx="20.5" cy="9" r="1.2" fill="${theme.warning}"/>`;
  } else {
    marks = `<circle cx="3" cy="9" r="2" fill="none" stroke="${theme.chrome}" stroke-width="1.2"/>` +
      `<path d="M5 9L23 2M5 9H24M5 9L23 16" ${lineAttrs}/>` +
      `<circle cx="24" cy="2" r="1.3" fill="${theme.chrome}"/><circle cx="25" cy="9" r="1.3" fill="${theme.chrome}"/><circle cx="24" cy="16" r="1.3" fill="${theme.chrome}"/>`;
  }
  return `<g transform="translate(${coordinate(x)} ${coordinate(y)})" aria-hidden="true" opacity="0.85">${marks}</g>`;
}
function renderWeather(model: WeatherModel, context: RenderContext, labels: { title: string; description: string }): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 720;
  const start = model.lens.state === "stale" ? 146 : 124;
  const { items } = layoutLines(model, compact, width, start);
  let cursor = (items[items.length - 1]?.top ?? start) + (items[items.length - 1]?.height ?? 0) + 18;
  const noticeLines = model.notices.flatMap(notice => wrapLines(notice, Math.max(24, Math.floor((width - 48) / 6.1))));
  const noticeTop = cursor;
  cursor += noticeLines.length > 0 ? noticeLines.length * 14 + 12 : 0;
  let lensLayout: { readonly top: number; readonly height: number; readonly strip: boolean; readonly heading: readonly string[];
    readonly body: readonly { readonly value: string; readonly ink: string; readonly size: number }[] } | null = null;
  if (model.lens.state !== "stale") {
    const lensText = lensBlockLines(model.lens, compact, width);
    const lensMaxChars = Math.max(20, Math.floor((width - 80) / 5.8));
    const lensHeadingLines = wrapLines(lensText.heading, lensMaxChars);
    const lensBodyLines = lensText.body.flatMap(entry => wrapLines(entry.value, Math.max(20, Math.floor((width - 80) / (entry.size === 9 ? 5.3 : 5.9)))).map(value => ({ value, ink: entry.ink, size: entry.size })));
    const lensTop = cursor;
    const lensHeight = 18 + lensHeadingLines.length * 14 + lensBodyLines.length * 14 + 10;
    cursor += lensHeight + 12;
    lensLayout = { top: lensTop, height: lensHeight, strip: lensText.strip, heading: lensHeadingLines, body: lensBodyLines };
  }
  const height = Math.max(460, Math.round(cursor + 46));

  const applications: MotionApplication[] = [];
  const lineTargets = items.map((_, index) => `line${index}`);
  if (context.motion === "subtle") {
    lineTargets.forEach((target, index) => {
      applications.push({ primitive: "stagger", target, decorative: true, params: { y: 4, index, staggerMs: 14 } });
    });
  }
  if (context.motion === "ambient") {
    applications.push({ primitive: "parallax", target: "drift-far", decorative: true, loopGroup: "weather-drift", params: { x: 18, y: 0, durationMs: 16000 } });
    applications.push({ primitive: "parallax", target: "drift-near", decorative: true, loopGroup: "weather-drift", params: { x: -10, y: 0, durationMs: 16000 } });
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const binding = (target: string) => motion.bindings.find(item => item.target === target);
  const wrap = (target: string, body: string, ariaHidden = false): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}"${ariaHidden ? ' aria-hidden="true"' : ""}>${body}${binding(target)?.children ?? ""}</g>`;
  let lensBlock = "";
  if (lensLayout) {
    let lensCard = `<rect x="24" y="${coordinate(lensLayout.top)}" width="${width - 48}" height="${coordinate(lensLayout.height)}" rx="6" fill="${theme.surface}" stroke="${theme.border}"${lensLayout.strip ? ' stroke-dasharray="4 3"' : ""}/>`;
    lensCard += `<rect x="30" y="${coordinate(lensLayout.top + 12)}" width="2" height="${coordinate(lensLayout.height - 24)}" rx="1" fill="${theme.chrome}" opacity="${lensLayout.strip ? "0.3" : "0.5"}"/>`;
    let lensCursor = lensLayout.top + 20;
    for (const line of lensLayout.heading) {
      lensCard += text(40, lensCursor, line, lensLayout.strip ? theme.muted : theme.text, 10);
      lensCursor += 14;
    }
    for (const entry of lensLayout.body) {
      lensCard += text(40, lensCursor, entry.value, entry.ink === "text" ? theme.text : theme.muted, entry.size);
      lensCursor += 14;
    }
    lensBlock = wrap("lens-block", lensCard);
  }

  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>${motion.style}`;
  out += frame(context, { title: "System weather", ref: "SKY / OUTLOOK", family: "scene", width, height });
  const bandTop = 84, bandBottom = height - 42;
  const far = `<path d="M46 ${bandTop + 36}C${coordinate(width * 0.3)} ${bandTop + 12} ${coordinate(width * 0.62)} ${bandTop + 66} ${width - 46} ${bandTop + 30}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.16" stroke-width="1.2"/>` +
    `<path d="M38 ${bandBottom - 18}C${coordinate(width * 0.24)} ${bandBottom - 44} ${coordinate(width * 0.52)} ${bandBottom - 38} ${coordinate(width * 0.72)} ${bandBottom - 22}S${coordinate(width * 0.9)} ${bandBottom - 28} ${width - 38} ${bandBottom - 46}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.08" stroke-dasharray="2 7"/>` +
    `<ellipse cx="${coordinate(width / 2)}" cy="${coordinate((bandTop + bandBottom) / 2)}" rx="${coordinate(width / 2 - 46)}" ry="${coordinate((bandBottom - bandTop) / 2 - 18)}" fill="${theme.chrome}" opacity="0.03"/>`;
  const near = `<path d="M46 ${bandBottom - 42}C${coordinate(width * 0.34)} ${bandBottom - 66} ${coordinate(width * 0.68)} ${bandBottom - 18} ${width - 46} ${bandBottom - 52}" fill="none" stroke="${theme.warning}" stroke-opacity="0.16" stroke-dasharray="5 5" stroke-width="1.2"/>` +
    `<path d="M46 ${bandTop + 58}C${coordinate(width * 0.28)} ${bandTop + 46} ${coordinate(width * 0.62)} ${bandTop + 82} ${width - 46} ${bandTop + 52}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.1" stroke-dasharray="2 6"/>`;
  out += wrap("drift-far", far, true);
  out += wrap("drift-near", near, true);
  out += text(24, 98, `${model.synthetic ? "SYNTHETIC SNAPSHOT" : "PUBLIC SNAPSHOT"} · SOURCE ${model.source.toUpperCase()}${model.partial ? " · PARTIAL" : ""}`, theme.muted, 10);
  if (!compact) out += text(width - 24, 98, "SCENE READING · NOT A MEASUREMENT", theme.muted, 10, "end");
  if (model.lens.state === "stale") {
    out += `<rect x="24" y="108" width="${width - 48}" height="26" rx="3" fill="${theme.surface}" stroke="${theme.muted}" stroke-dasharray="4 3"/>`;
    out += `<rect x="30" y="114" width="2" height="14" rx="1" fill="${theme.chrome}" opacity="0.35"/>`;
    out += text(40, 125, `STALE PROJECTION · ${model.lens.ageDays} days old · SNAPSHOT TRENDS ONLY`, theme.muted, 10);
  }

  items.forEach((item, index) => {
    let card = `<rect x="24" y="${coordinate(item.top)}" width="${width - 48}" height="${coordinate(item.height)}" rx="6" fill="${theme.surface}" stroke="${theme.border}"/>`;
    card += `<rect x="30" y="${coordinate(item.top + 12)}" width="2" height="${coordinate(item.height - 24)}" rx="1" fill="${theme.chrome}" opacity="0.5"/>`;
    card += lineGlyph(item.line, width - 62, item.top + 16, theme);
    if (compact) {
      card += evidenceLabel(context, "hypothesis", { x: 40, y: item.top + 12 });
      card += text(40, item.top + 54, item.line.label, theme.text, 16, "start", SANS, 600);
      const thresholdTop = item.top + 70;
      item.thresholdLines.forEach((value, lineIndex) => {
        card += text(40, thresholdTop + lineIndex * 13, value, theme.muted, 10);
      });
    } else {
      card += evidenceLabel(context, "hypothesis", { x: 40, y: item.top + 14 });
      card += text(192, item.top + 32, item.line.label, theme.text, 16, "start", SANS, 600);
      const thresholdTop = item.top + 50;
      item.thresholdLines.forEach((value, lineIndex) => {
        card += text(192, thresholdTop + lineIndex * 13, value, theme.muted, 10);
      });
    }
    out += wrap(`line${index}`, card);
  });
  noticeLines.forEach((notice, index) => {
    out += text(24, noticeTop + index * 14 + 10, notice, theme.muted, 10);
  });
  out += lensBlock;
  out += `<line x1="20" y1="${height - 34}" x2="${width - 20}" y2="${height - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, height - 14, `SCENE · seeded from the ${model.generatedAtDate} snapshot`, theme.muted, 11);
  return `${out}</svg>`;
}
function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 720;
  const height = 380;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "System weather", ref: "SKY / EMPTY", family: "scene", width, height });
  const bandTop = 84, bandBottom = height - 42;
  out += `<g aria-hidden="true"><path d="M46 ${bandTop + 36}C${coordinate(width * 0.3)} ${bandTop + 12} ${coordinate(width * 0.62)} ${bandTop + 66} ${width - 46} ${bandTop + 30}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.1" stroke-width="1.2"/>` +
    `<path d="M46 ${bandBottom - 42}C${coordinate(width * 0.34)} ${bandBottom - 66} ${coordinate(width * 0.68)} ${bandBottom - 18} ${width - 46} ${bandBottom - 52}" fill="none" stroke="${theme.muted}" stroke-opacity="0.14" stroke-dasharray="5 5" stroke-width="1.2"/></g>`;
  out += `<rect x="24" y="104" width="${width - 48}" height="${height - 150}" rx="6" fill="${theme.surface}" fill-opacity="0.6" stroke="${theme.muted}" stroke-dasharray="4 3"/>`;
  out += text(40, 142, "FORECAST UNAVAILABLE", theme.text, 15, "start", SANS, 600);
  out += text(40, 170, "UNAVAILABLE", theme.muted, 11);
  out += `<path d="M40 194C${coordinate(width * 0.3)} 174 ${coordinate(width * 0.64)} 216 ${width - 40} 192" fill="none" stroke="${theme.muted}" stroke-opacity="0.45" stroke-dasharray="4 4"/>`;
  const reasonLines = wrapLines(state.reason, Math.max(24, Math.floor((width - 80) / 6.1)));
  reasonLines.forEach((line, index) => {
    out += text(40, 224 + index * 14, line, theme.muted, 10);
  });
  const stationY = height - 78;
  let station = `<line x1="52" y1="${stationY}" x2="${width - 52}" y2="${stationY}" stroke="${theme.muted}" stroke-opacity="0.35" stroke-dasharray="2 5"/>`;
  for (let index = 0; index < 4; index += 1) {
    const x = 100 + index * ((width - 200) / 3);
    station += `<circle cx="${coordinate(x)}" cy="${stationY}" r="4" fill="${theme.surface}" stroke="${theme.muted}" stroke-opacity="0.55"/>`;
  }
  out += `<g aria-hidden="true">${station}</g>`;
  out += `<line x1="20" y1="${height - 34}" x2="${width - 20}" y2="${height - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, height - 14, "SCENE · no trend basis is shown", theme.muted, 11);
  return `${out}</svg>`;
}

/** Scene-family weather metaphor. Every line is an invented-threshold HYPOTHESIS, never a measurement. */
export const systemWeatherScene: SceneDefinition<WeatherModel> = {
  id: "system-weather",
  family: "scene",
  budget: "scene",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "subtle", "ambient"],
  buildModel: ({ snapshot, lens }) => buildWeather({ snapshot, lens }),
  accessibility,
  render: (model, context) => renderWeather(model, context, accessibility(model)),
  renderUnavailable: (state, context, labels) => renderUnavailable(state, context, labels),
};
