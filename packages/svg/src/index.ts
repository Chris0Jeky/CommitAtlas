/**
 * CommitAtlas presentation primitives.
 *
 * This module is deliberately a pure function library: it has no network, clock, random,
 * DOM, or framework dependency. The caller owns data fetching and lifecycle semantics.
 */

export { canonicalJson, seededRandom, stableHash } from "./seed.js";
export { createIdentityConfig } from "./identity.js";
export {
  registerScene, getScene, listScenes, renderScene, renderSceneDefinition, sceneUnavailable,
  compileSceneMotion, sceneElementId, sceneClassName, createPublicDemoLensContext, createLensProjectionContext, sceneLensDescription,
} from "./scene.js";
export type {
  SceneInputs, RenderContext, SceneDefinition, SceneUnavailable, ScenePack, BudgetClass,
  SceneRenderResult, PublicLensProjection, PublicDemoLensContext, SceneLensProjection, PublicDemoCoverage, LensBasis, ResearchFindingProjection, IdentityConfig,
} from "./scene.js";
export { renderComposition, validateComposition } from "./composition.js";
export { COMPOSITION_LAYOUTS, compositionSlotCount } from "./composition-document.js";
export type { SceneComposition, CompositionSlot, CompositionContext, CompositionRenderResult } from "./composition.js";
export type { CompositionLayout, CompositionSlotResult } from "./composition-document.js";
export { MotionPlan } from "./motion/compiler.js";
export { MOTION_PRIMITIVES } from "./motion/types.js";
export type { MotionApplication, MotionParameterMap, MotionPlanOptions, MotionBinding, CompiledMotionPlan } from "./motion/types.js";
export {
  MOTION_BACKEND_DEFAULTS, MOTION_DEFAULTS_PROVISIONAL, MOTION_BUDGETS, MOTION_BUDGETS_PROVISIONAL,
  INSTRUMENT_MOTION_BUDGET, MAP_MOTION_BUDGET, SCENE_MOTION_BUDGET, MOTION_BUDGET_CLASS,
  README_MOTION_INTERVAL_MS, ENTRANCE_MIN_DELAY_MS, SUBTLE_MAX_DURATION_MS, MOTION_TIMINGS,
} from "./motion/profile.js";
export type { MotionProfile, MotionBackend, MotionTarget, MotionFamily, MotionBudgetClass } from "./motion/profile.js";
import { estimateTextWidth, isolated, fitReleaseTag, fitText, fitTextSize, textClusters } from "./text-fit.js";
import { cardMotion, measureCardAmbientMotion, type CardMotionKind } from "./card-motion.js";
import { escapeXml, themes, type SvgTheme, type ThemeName } from "./theme.js";
import type { MotionProfile, MotionBackend, MotionTarget } from "./motion/profile.js";
import { MOTION_BACKEND_DEFAULTS } from "./motion/profile.js";
import { parseSceneXml } from "./scene-svg.js";
import { stableHash } from "./seed.js";
import { densityMotion, measureDensityMotion } from "./density-motion.js";
import { CONTRIBUTION_DENSITY_BANDS, CONTRIBUTION_DENSITY_DESCRIPTION, contributionDensity, contributionFill, contributionShape, renderContributionCells } from "./density.js";

export { escapeXml, themes, type SvgTheme, type ThemeName };
export type HostedMotionProfile = Exclude<MotionProfile, "cinematic">;

export interface MotionRenderMetadata {
  readonly inlineStyles: boolean;
}

export function motionRenderMetadata(motion: MotionProfile | undefined, renderedSvg?: string): MotionRenderMetadata {
  if (renderedSvg !== undefined) return { inlineStyles: parseSceneXml(renderedSvg).nodes.some(node => node.name === "style") };
  return { inlineStyles: motion !== undefined && motion !== "none" };
}

export interface RenderOptions {
  readonly theme?: ThemeName;
  readonly width?: number;
  readonly height?: number;
  readonly title?: string;
  readonly description?: string;
  readonly motion?: MotionProfile;
  /** Atlas/activity ambient backend; defaults to the selected motion target's backend. */
  readonly motionBackend?: MotionBackend;
  /** Motion target policy; defaults to the bounded GitHub README target. */
  readonly motionTarget?: MotionTarget;
  /** Distinguish identical inline Atlas/activity instances; default is a deterministic model hash. */
  readonly instanceNamespace?: string;
}

export type CardSource = "public-github" | "public-profile" | "synthetic-demo" | "public-pulse";
export type CardDataState = "partial" | "stale" | "unavailable";

export interface SourceLabelledCardData {
  readonly source?: CardSource;
  /** Degraded observation state, kept separate from source provenance. */
  readonly dataState?: CardDataState;
}

export interface ProfileCardData extends SourceLabelledCardData {
  readonly name: string;
  readonly login: string;
  readonly bio?: string;
  readonly location?: string;
  readonly website?: string;
  readonly repositories: number;
  readonly followers: number;
  readonly following: number;
  readonly contributions?: number;
  /** Source-backed aggregate repository stars, when the adapter provides it. */
  readonly stars?: number;
}

export interface StreakCardData extends SourceLabelledCardData {
  readonly current: number;
  readonly currentThrough?: string;
  readonly asOf?: string;
  readonly longest: number;
  readonly total?: number;
  readonly activeDays?: number;
  readonly lastActive?: string;
  readonly windowDays?: number;
  readonly boundary?: {
    readonly current: "closed" | "open";
    readonly longest: "closed" | "open";
  };
}

export interface ActivityDay {
  readonly date: string;
  readonly count: number;
  /** Upstream intensity retained for compatibility; daily contribution bands use the exact count. */
  readonly level?: number;
}

export interface ActivityCardData extends SourceLabelledCardData {
  readonly days: readonly ActivityDay[];
  readonly total?: number;
  readonly periodLabel?: string;
}

export interface ContributionBreakdownCardData extends SourceLabelledCardData {
  readonly window: { readonly from: string; readonly to: string; readonly days: number };
  readonly breakdown: {
    readonly commits: number;
    readonly issues: number;
    readonly pullRequests: number;
    readonly reviews: number;
  };
  readonly basis: "exact-counts" | "public-profile-percentages";
}

export interface RhythmCardData extends SourceLabelledCardData {
  readonly window: { readonly from: string; readonly to: string; readonly days: number };
  readonly activeDays: number;
  readonly density: number;
  readonly currentStreak: number;
  readonly currentStreakThrough?: string;
  readonly currentStreakBoundary: "closed" | "open";
  readonly trend: {
    readonly buckets: readonly number[];
    readonly recent28Days: number;
    readonly previous28Days: number | null;
    readonly changePercent: number | null;
    readonly direction: "up" | "down" | "flat" | "new" | "unavailable";
  };
  readonly rhythm: {
    readonly score: number;
    readonly level: "starting" | "building" | "steady" | "strong" | "relentless";
    readonly basis: "70% active-day density (capped at 80%) + 30% current streak (capped at 30 days)";
  };
}

export interface LanguageStat {
  /** Human-readable label used by standalone SVG callers. */
  readonly name?: string;
  /** Canonical @commit-atlas/core aggregate field. */
  readonly language?: string;
  readonly bytes?: number;
  readonly percentage?: number;
  readonly color?: string;
}

export interface LanguagesCardData extends SourceLabelledCardData {
  readonly languages: readonly LanguageStat[];
  readonly totalBytes?: number;
}

export type Lifecycle = "planned" | "active" | "maintained" | "paused" | "archived" | "experimental";
export type CiState = "passing" | "failing" | "pending" | "stale" | "unavailable" | "unconfigured";

export interface ProjectLinks {
  readonly repository?: string;
  readonly docs?: string;
  readonly install?: string;
  readonly download?: string;
}

export interface ProjectSignal {
  readonly name: string;
  readonly lifecycle: Lifecycle;
  readonly ci: CiState;
  readonly description?: string;
  readonly version?: string;
  readonly stars?: number;
  readonly updatedAt?: string;
  readonly links?: ProjectLinks;
}

export interface ProjectBoardData extends SourceLabelledCardData {
  readonly projects: readonly ProjectSignal[];
}

export interface CadenceCardData extends SourceLabelledCardData {
  /** Contribution days for the window; entries with invalid dates or non-finite counts are dropped. */
  readonly days: readonly ActivityDay[];
}

export interface ReleaseSignal {
  /** Display name of the project the release belongs to. */
  readonly project: string;
  readonly tag: string;
  /** ISO 8601 timestamp; entries without a parseable date are dropped. */
  readonly publishedAt: string;
}

export interface ReleasesCardData extends SourceLabelledCardData {
  readonly releases: readonly ReleaseSignal[];
  /** How many curated projects were observed, so absence can be stated rather than implied. */
  readonly projectsObserved?: number;
  /** How many curated-project release lookups were unavailable and therefore cannot imply absence. */
  readonly projectsUnavailable?: number;
}

export interface DeliveryCardWindow {
  readonly days: number;
  readonly from: string;
  readonly to: string;
  readonly opened: number;
  readonly merged: number;
  readonly mergedPerWeek: number;
}

export interface DeliveryCardRepository {
  readonly repository: string;
  readonly opened30: number;
}

export interface DeliveryCardBenchmark {
  readonly version: 1;
  readonly id: string;
  readonly label: string;
  readonly publisher: string;
  readonly metric: string;
  readonly value: number;
  readonly unit: string;
  readonly sourceUrl: string;
  readonly publishedAt: string;
  readonly population: string;
  readonly cohort: string;
  readonly caveats: readonly string[];
}

/**
 * Structural delivery-evidence input for the delivery card.
 *
 * This mirrors the `@commit-atlas/github` DeliverySnapshot contract without importing it:
 * this package takes no runtime dependencies, and every other card input is likewise a
 * package-local structural type its adapter maps into. A validated DeliverySnapshot is
 * assignable directly; unknown, missing, or stale signals render as unknown, never healthy.
 */
export interface DeliveryCardData {
  readonly version: 1;
  readonly login: string;
  readonly scope: {
    readonly kind: string;
    readonly repositories: readonly string[];
  };
  readonly asOf: string;
  readonly generatedAt: string;
  readonly source: {
    readonly provider: string;
    readonly metric: string;
    readonly queryCount: number;
  };
  readonly lifetime: {
    readonly authored: number;
    readonly merged: number;
    readonly closed: number;
    readonly closedWithoutMerge: number;
    readonly open: number;
    readonly drafts: number;
  };
  readonly windows: readonly DeliveryCardWindow[];
  readonly repositories: readonly DeliveryCardRepository[];
  readonly derived: {
    readonly resolvedMergeConversion: number | null;
    readonly integrationBalance30: number | null;
    readonly wipMergeWeeks: number | null;
    readonly topTwoConcentration30: number | null;
    readonly topSixConcentration30: number | null;
    readonly benchmarkMultiple7: number | null;
  };
  readonly benchmark: DeliveryCardBenchmark | null;
  readonly formulas: Readonly<Record<string, string>>;
  readonly limitations: readonly string[];
}

export type PulseProbeState = "up" | "down" | "unknown" | "stale";

export interface PulseProjectRow {
  /** Producer project id (`/^[a-z0-9-]{1,64}$/`); always printed so a row is never anonymous. */
  readonly id: string;
  /** Catalogue display name from the operator mapping; null renders as an unmapped project. */
  readonly displayName: string | null;
  readonly state: PulseProbeState;
  /** ISO 8601 UTC check timestamp; anything else renders as an unavailable check time. */
  readonly checkedAt: string;
  readonly sampledGood: number;
  readonly sampledTotal: number;
}

/** Rendering time is supplied explicitly so this dependency-free renderer stays deterministic. */
export interface PulseRenderOptions extends RenderOptions {
  readonly nowMs: number;
}

export interface PulseCardData extends SourceLabelledCardData {
  /**
   * Expiry is enforced at this boundary, not just at parse time: "expired" renders an expired
   * panel instead of probe data, so a stale capsule can never read as live.
   */
  readonly status: "live" | "expired";
  /** ISO 8601 UTC timestamps bounding the capsule. */
  readonly generatedAt: string;
  readonly expiresAt: string;
  /** Observed window as ISO calendar dates; anything else renders as unavailable. */
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly projects: readonly PulseProjectRow[];
  /** Selected projects with no catalogue mapping; listed as unmapped, never dropped. */
  readonly unmappedCount?: number;
}

export interface AtlasCardData {
  readonly profile: {
    readonly name: string;
    readonly login: string;
    readonly repositories: number;
    readonly followers: number;
    readonly stars?: number;
  };
  readonly window: { readonly from: string; readonly to: string; readonly days: number };
  readonly total: number;
  readonly activeDays: number;
  readonly density: number;
  readonly averagePerDay: number;
  readonly currentStreak: number;
  readonly currentStreakThrough?: string;
  readonly longestStreak: number;
  readonly streakBasis: "returned-window";
  readonly streakBoundary?: {
    readonly current: "closed" | "open";
    readonly longest: "closed" | "open";
  };
  readonly peakDay: { readonly date: string; readonly count: number };
  readonly breakdown: {
    readonly commits: number;
    readonly issues: number;
    readonly pullRequests: number;
    readonly reviews: number;
  };
  readonly breakdownBasis?: "exact-counts" | "public-profile-percentages";
  readonly trend: {
    readonly buckets: readonly number[];
    readonly recent28Days: number;
    readonly previous28Days: number | null;
    readonly changePercent: number | null;
    readonly direction: "up" | "down" | "flat" | "new" | "unavailable";
  };
  readonly rhythm: {
    readonly score: number;
    readonly level: "starting" | "building" | "steady" | "strong" | "relentless";
  };
  readonly activity: readonly (ActivityDay & { readonly level?: number })[];
  readonly languages?: readonly LanguageStat[];
  readonly projects?: {
    readonly total: number;
    readonly passing: number;
    readonly attention: number;
    readonly unavailable: number;
  };
  readonly generatedAt: string;
  readonly source: CardSource;
  /** Degraded observation state, kept separate from source provenance. */
  readonly dataState?: CardDataState;
}

const DEFAULT_OPTIONS: Required<Pick<RenderOptions, "theme" | "width" | "height">> = {
  theme: "aurora", width: 720, height: 180,
};

const MIN_WIDTH = 420;
const MAX_WIDTH = 1_200;
const MAX_TITLE_LENGTH = 96;
const MAX_DESCRIPTION_LENGTH = 180;
const MAX_ACTIVITY_PERIOD_LENGTH = 32;
const MAX_ACTIVITY_DAYS = 731;
const MAX_DISPLAY_CALENDAR_DAYS = 365;
/**
 * Window boundary labels are ISO calendar dates (`YYYY-MM-DD`, 10 characters). The cap leaves
 * headroom for other bounded date spellings while stopping a direct caller from pushing an
 * unbounded string into the breakdown scope line, the atlas header, or an accessible
 * description. `truncateText` bounds code points, not escaped bytes, so the escaped worst case
 * is 24 apostrophes at `&apos;` each: 144 bytes per label.
 */
const MAX_WINDOW_LABEL_LENGTH = 24;
/** Accessible names keep a full GitHub display name, repository or tag; visible text is fitted. */
const MAX_NAME_LENGTH = 64;
/** Rhythm levels are a five-value enum whose longest member (`relentless`) is 10 characters. */
const MAX_RHYTHM_LEVEL_LENGTH = 24;
/** The canonical rhythm basis sentence is 79 characters; the cap leaves room without unbounded growth. */
const MAX_RHYTHM_BASIS_LENGTH = 120;
/**
 * `@commit-atlas/core` emits `ceil(min(days, trendWeeks * 7) / 7)` weekly buckets and caps
 * `trendWeeks` at 16, so a real momentum strip never exceeds 16 bars. The cap keeps headroom for
 * direct callers while staying inside the layout box — past roughly 48 bars the minimum bar width
 * makes the strip overflow its region — and keeps the card far below the 30KB output budget.
 */
const MAX_ATLAS_TREND_BUCKETS = 26;
/** Compact cadence summaries stay inside the right-aligned header at the minimum card width. */
const MAX_COMPACT_CADENCE_LABEL_LENGTH = 42;

/** Keep labels compact without splitting a surrogate pair. */
export function truncateText(value: unknown, maxLength: number): string {
  const text = String(value ?? "").trim();
  const limit = Math.max(1, Math.floor(maxLength));
  if ([...text].length <= limit) return text;
  if (limit <= 1) return "…";
  return `${[...text].slice(0, limit - 1).join("")}…`;
}

/** Format counts consistently across renderers; no locale-dependent decimals are emitted. */
export function formatNumber(value: number | undefined, compact = true): string {
  const number = Number.isFinite(value) ? Math.max(0, Math.round(value as number)) : 0;
  if (!compact || number < 1_000) return number.toLocaleString("en-US");
  if (number < 1_000_000) {
    const compactThousands = (number / 1_000).toFixed(number >= 10_000 ? 0 : 1).replace(/\.0$/, "");
    return Number(compactThousands) >= 1_000 ? "1M" : `${compactThousands}k`;
  }
  if (number < 1_000_000_000) {
    const compactMillions = (number / 1_000_000).toFixed(number >= 10_000_000 ? 0 : 1).replace(/\.0$/, "");
    return Number(compactMillions) >= 1_000 ? "1B" : `${compactMillions}M`;
  }
  return `${(number / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
}

/** `1 day`, `2 days`: the noun follows the number, so a first contribution reads as one. */
function counted(value: number, noun: string, compact = false, plural = `${noun}s`): string {
  return `${formatNumber(value, compact)} ${Math.round(finite(value)) === 1 ? noun : plural}`;
}

function finite(value: number | undefined, fallback = 0): number {
  return Number.isFinite(value) ? Math.max(0, value as number) : fallback;
}

function themeFor(options?: RenderOptions): SvgTheme {
  return themes[options?.theme ?? DEFAULT_OPTIONS.theme] ?? themes.aurora;
}

function dimension(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  const candidate = Number.isFinite(value) && (value as number) > 0 ? Math.round(value as number) : fallback;
  return Math.min(maximum, Math.max(minimum, candidate));
}

function safeHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const safeProtocol = url.protocol === "https:" || url.protocol === "http:";
    return safeProtocol && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function safeColor(value: string | undefined, fallback: string): string {
  return value && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : fallback;
}

function boundedLabel(value: unknown, fallback: string, maxLength: number): string {
  const text = String(value ?? "").trim();
  return truncateText(text || fallback, maxLength);
}

function optionsFor(
  options: RenderOptions | undefined,
  defaultHeight: number,
  defaultTitle: string,
  defaultDescription: string,
  minimumHeight: number,
  maximumHeight: number,
): { theme: SvgTheme; width: number; height: number; title: string; description: string } {
  return {
    theme: themeFor(options), width: dimension(options?.width, DEFAULT_OPTIONS.width, MIN_WIDTH, MAX_WIDTH),
    height: dimension(options?.height, defaultHeight, minimumHeight, maximumHeight),
    title: boundedLabel(options?.title, defaultTitle, MAX_TITLE_LENGTH),
    description: boundedLabel(options?.description, defaultDescription, MAX_DESCRIPTION_LENGTH),
  };
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth[month - 1];
}

interface CalendarGridCell {
  readonly day: ActivityDay;
  readonly column: number;
  readonly row: number;
}

/**
 * Place contribution days on GitHub-compatible Sunday-to-Saturday week rows.
 *
 * Chunking an arbitrary 365-day window into groups of seven makes row zero inherit the weekday
 * of the window's first date. The data stays current, but the visual pattern cannot be compared
 * with GitHub's calendar and therefore looks stale. Anchoring the first column to its preceding
 * Sunday gives the same weekday geometry while retaining the exact requested date window.
 */
function calendarGrid(days: readonly ActivityDay[]): { readonly cells: readonly CalendarGridCell[]; readonly columns: number } {
  const first = days[0];
  if (!first) return { cells: [], columns: 1 };
  const millisecondsPerDay = 86_400_000;
  const firstTimestamp = Date.parse(`${first.date}T00:00:00Z`);
  const gridStart = firstTimestamp - new Date(firstTimestamp).getUTCDay() * millisecondsPerDay;
  const cells = days.map((day) => {
    const timestamp = Date.parse(`${day.date}T00:00:00Z`);
    const offset = Math.round((timestamp - gridStart) / millisecondsPerDay);
    return { day, column: Math.floor(offset / 7), row: new Date(timestamp).getUTCDay() };
  });
  return { cells, columns: Math.max(1, (cells.at(-1)?.column ?? 0) + 1) };
}

/** Visual dates are independent of the full observation window used for streaks and totals. */
function displayCalendarDays(input: readonly ActivityDay[]): readonly ActivityDay[] {
  const seen = new Set<string>();
  const days = input.filter(day => isValidIsoDate(day.date)).sort((left, right) => left.date.localeCompare(right.date)).filter(day => {
    if (seen.has(day.date)) return false;
    seen.add(day.date);
    return true;
  });
  const latest = days.at(-1);
  if (!latest) return [];
  const cutoff = Date.parse(`${latest.date}T00:00:00Z`) - (MAX_DISPLAY_CALENDAR_DAYS - 1) * 86_400_000;
  return days.filter(day => Date.parse(`${day.date}T00:00:00Z`) >= cutoff);
}

function calendarReading(days: readonly ActivityDay[]) {
  const known = days.filter(day => Number.isSafeInteger(day.count) && day.count >= 0);
  const complete = known.length > 0 && known.length === days.length;
  const sum = known.reduce((total, day) => total + day.count, 0);
  const total = complete && Number.isSafeInteger(sum) ? sum : null;
  const active = complete ? known.filter(day => day.count > 0).length : null;
  const peak = complete ? known.reduce((highest, day) => day.count > highest.count ? day : highest, known[0]!) : null;
  const monthCounts = new Map<string, string[]>();
  for (const day of days) {
    const month = day.date.slice(0, 7);
    const values = monthCounts.get(month) ?? [];
    values.push(`${day.date.slice(8)}=${Number.isSafeInteger(day.count) && day.count >= 0 ? day.count : "unavailable"}`);
    monthCounts.set(month, values);
  }
  return {
    from: days[0]?.date ?? "unavailable", to: days.at(-1)?.date ?? "unavailable",
    observed: known.length, total, active, peak,
    density: active === null ? null : active / days.length * 100,
    average: total === null ? null : total / days.length,
    description: days.map(day => `${day.date} ${Number.isSafeInteger(day.count) && day.count >= 0 ? formatNumber(day.count, false) : "unavailable"}`).join("; "),
    compactDescription: [...monthCounts.entries()].map(([month, values]) => `${month}: ${values.join(", ")}`).join("; "),
  };
}

function calendarNamespace(kind: "atlas" | "activity", days: readonly ActivityDay[], width: number, theme: SvgTheme, options?: RenderOptions): string {
  return options?.instanceNamespace ?? `card${stableHash(JSON.stringify([kind, width, theme.background, days.map(day => [day.date, day.count])])).slice(0, 12)}`;
}

function densityCardMotionEnabled(data: SourceLabelledCardData, days: readonly ActivityDay[]): boolean {
  return data.dataState !== "stale" && data.dataState !== "unavailable" && days.some(day => Number.isSafeInteger(day.count) && day.count > 0);
}

/** Inherit the unchanged mono font once to keep a year of shapes and exact readings under 30KB. */
function finishDensityCard(output: string, motion: ReturnType<typeof densityMotion>): string {
  const result = output.replaceAll(` font-family="${MONO}"`, "").replaceAll(' font-weight="500"', "").replaceAll(' text-anchor="start"', "").replace(' fill="none">', ` fill="none" font-family="${MONO}" font-weight="500">`);
  motion.plan.compile({ baseBytes: new TextEncoder().encode(result).length - motion.compiled.counters.bytesAdded });
  return result;
}

function svgStart(
  width: number,
  height: number,
  theme: SvgTheme,
  title: string,
  description: string,
  accessibleDescription = description,
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(title)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" fill="none">` +
    `<title>${escapeXml(title)}</title><desc>${escapeXml(accessibleDescription)}</desc>` +
    plate(width, height, theme);
}

function svgEnd(): string { return "</svg>"; }

/**
 * Type stacks.
 *
 * System faces only, and not by preference. These cards render as SVG inside an `<img>` on
 * GitHub, where no webfont can load and an embedded `@font-face` would spend the entire 30,000 UTF-8-byte
 * budget before any data was drawn. Geist is the chassis face on the web surface; here the design
 * has to survive substitution on whatever machine renders it, so it is drawn at the stack that
 * actually paints. `Inter` is deliberately absent — it is almost never installed, so naming it
 * only added a failed lookup before the same fallback.
 */
// Single quotes inside the family list, never double. These land in a double-quoted XML
// attribute, so a double quote here closes `font-family="` early and the whole tag becomes
// malformed — which is exactly what `assertWellFormedXml` caught on the first attempt.
// Multi-word families are the only ones that need quoting at all, so the two here are the
// only two that matter.
const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace";

function text(x: number, y: number, value: unknown, size: number, fill: string, weight = 400, anchor = "start"): string {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${SANS}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
}

/**
 * A chassis label: mono, tracked out, upper case.
 *
 * `letter-spacing` is what makes these read as instrument chrome rather than as small body copy,
 * and it is the one type property the chassis uses consistently across both surfaces.
 */
function mono(x: number, y: number, value: unknown, size: number, fill: string, weight = 500, anchor = "start", tracking = 0.13): string {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${MONO}" font-size="${size}" font-weight="${weight}" letter-spacing="${(size * tracking).toFixed(2)}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
}

/** A section numeral — `01 //` — the chassis's way of ordering panels without a heading. */
function numeral(x: number, y: number, index: number, label: string, theme: SvgTheme, size = 10): string {
  return mono(x, y, `${String(index).padStart(2, "0")} // ${label}`, size, theme.chrome);
}

function panel(x: number, y: number, width: number, height: number, theme: SvgTheme): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${theme.surface}" stroke="${theme.border}"/>`;
}

/**
 * The corner-cut card plate and its hazard strip — the two marks that say "instrument".
 *
 * A `path` rather than a `rect` because the top-right corner is cut at 45°, which is the chassis
 * panel shape. The strip is drawn as a clipped group of diagonals rather than a pattern fill:
 * `<pattern>` would work, but every card would then carry a `defs` block and an id, and ids are
 * what collide when two cards are inlined into one document.
 */
function plate(width: number, height: number, theme: SvgTheme, cut = 22): string {
  const d = `M0 0H${width - cut}L${width} ${cut}V${height}H0Z`;
  let out = `<path d="${d}" fill="${theme.background}"/>`;
  // Deliberately faint. On the web fascia this strip is one element among many across 1440px;
  // on a 720px card repeated eight times down a README it was the loudest thing on screen while
  // carrying no information at all. It earns its place as edge texture, not as a feature.
  const bars: string[] = [];
  for (let y = -8; y < height; y += 11) {
    bars.push(`M0 ${y}l4 0l-4 11l0 -11Z`);
  }
  out += `<g aria-hidden="true" opacity="0.18"><path d="${bars.join("")}" fill="${theme.chrome}"/></g>`;
  return out;
}

/** Numeric ranges and silhouettes explain the three hues without relying on colour alone. */
function densityKey(x: number, y: number, width: number, theme: SvgTheme, labelSize = 8): string {
  const readings = [contributionDensity(0, "2026-01-01"), ...CONTRIBUTION_DENSITY_BANDS.map(band => contributionDensity(band.max, "2026-01-01")), { band: "special", step: 0, glyph: "spark" }] as const;
  const labels = ["0", ...CONTRIBUTION_DENSITY_BANDS.map(band => band.label), "1501+"];
  const offsets = [0, 31, 104, 188, 282];
  const scale = Math.min(1, width / 342);
  return `<g aria-hidden="true">` + readings.map((reading, index) => {
    const left = x + offsets[index]! * scale;
    return `<path fill="${contributionFill(reading, theme)}" d="M${left} ${y}${contributionShape(reading, 6)}"/>` + mono(left + 10, y + 6, labels[index], labelSize, theme.muted, 500, "start", 0);
  }).join("") + "</g>";
}

function statusColor(state: CiState, theme: SvgTheme): string {
  if (state === "passing") return theme.positive;
  if (state === "failing") return theme.negative;
  if (state === "pending" || state === "stale") return theme.warning;
  return theme.muted;
}

function statusLabel(state: CiState): string {
  return ({ passing: "Passing", failing: "Failing", pending: "Pending", stale: "Stale", unavailable: "Unavailable", unconfigured: "Unconfigured" } as Record<string, string>)[state] ?? "Unknown";
}

function lifecycleLabel(state: Lifecycle): string {
  return state[0].toUpperCase() + state.slice(1);
}

function link(textValue: string, href: string | undefined, x: number, y: number, theme: SvgTheme): string {
  const safe = safeHref(href);
  const label = escapeXml(textValue);
  const body = text(x, y, textValue, 11, theme.accent, 600);
  return safe ? `<a href="${escapeXml(safe)}" target="_blank" rel="noopener" aria-label="${label}">${body}</a>` : body;
}

type EffectiveDataState = CardDataState | "synthetic-demo";

function effectiveDataState(
  source: CardSource | undefined,
  dataState: CardDataState | undefined,
): EffectiveDataState | null {
  if (source === "synthetic-demo") return "synthetic-demo";
  return dataState === "partial" || dataState === "stale" || dataState === "unavailable"
    ? dataState
    : null;
}

function sourceDescriptionLead(state: EffectiveDataState | null): string | null {
  if (state === "synthetic-demo") return "Synthetic demonstration data, not live GitHub data.";
  if (state === "partial") return "Partially observed public GitHub data; some signals may be missing.";
  if (state === "stale") return "Stale public GitHub data; this snapshot may no longer reflect current state.";
  if (state === "unavailable") return "Public GitHub data was unavailable when this snapshot was generated; displayed signals may be incomplete or absent.";
  return null;
}

function sourceMetadata(
  source: CardSource | undefined,
  dataState: CardDataState | undefined,
  title: string,
  description: string,
): { title: string; description: string } {
  const state = effectiveDataState(source, dataState);
  const lead = sourceDescriptionLead(state);
  if (!state || !lead) return { title, description };
  const titlePrefix = state === "synthetic-demo" ? "Synthetic demo"
    : state === "partial" ? "Partial snapshot"
      : state === "stale" ? "Stale snapshot" : "Data unavailable";
  return {
    title: boundedLabel(`${titlePrefix}: ${title}`, `${titlePrefix} card`, MAX_TITLE_LENGTH),
    description: boundedLabel(`${lead} ${description}`, lead, MAX_DESCRIPTION_LENGTH),
  };
}

function sourceMarker(
  source: CardSource | undefined,
  dataState: CardDataState | undefined,
  x: number,
  y: number,
  theme: SvgTheme,
  anchor: "start" | "end" = "end",
): string {
  const state = effectiveDataState(source, dataState);
  const label = state === "synthetic-demo" ? "SYNTHETIC DEMO"
    : state === "partial" ? "PARTIAL SNAPSHOT"
      : state === "stale" ? "STALE SNAPSHOT"
        : state === "unavailable" ? "DATA UNAVAILABLE" : null;
  if (!label) return "";
  const color = state === "unavailable" ? theme.muted : theme.warning;
  return `<g aria-hidden="true">${text(x, y, label, 10, color, 750, anchor)}</g>`;
}

function cardMotionStyle(motion: RenderOptions["motion"]): string {
  if (!motionRenderMetadata(motion).inlineStyles) return "";
  // Fill-mode none with a delay, for the same reason as atlasMotionStyle: a renderer that never
  // runs CSS animations (SVG through <img>) must show the finished card, not a frozen keyframe.
  return `<style>
@keyframes card-enter{from{transform:translateY(4px)}to{transform:translateY(0)}}
.card-enter{transform-box:fill-box;transform-origin:center;animation:card-enter .38s ease-out .06s}
@media (prefers-reduced-motion:reduce){.card-enter{animation:none!important}}
</style>`;
}

function cardAmbientActive(data: SourceLabelledCardData): boolean {
  return data.dataState !== "stale" && data.dataState !== "unavailable";
}

function cardCompatibilityStyle(options: RenderOptions | undefined): string {
  return options?.motion === "ambient" ? "" : cardMotionStyle(options?.motion);
}

function motionTargetFor(options: RenderOptions | undefined): { target: MotionTarget; backend: MotionBackend } {
  const target = options?.motionTarget ?? "github-readme";
  return { target, backend: options?.motionBackend ?? MOTION_BACKEND_DEFAULTS[target] };
}

function standaloneCardMotion(
  kind: CardMotionKind,
  width: number,
  height: number,
  theme: SvgTheme,
  seed: unknown,
  options: RenderOptions | undefined,
  active: boolean,
  marked?: readonly number[],
) {
  const namespace = options?.instanceNamespace ??
    `card${stableHash(JSON.stringify([kind, width, height, theme.background, seed])).slice(0, 12)}`;
  const { target, backend } = motionTargetFor(options);
  return cardMotion({
    kind,
    namespace,
    backend,
    target,
    width,
    height,
    ink: theme.chrome,
    edge: theme.border,
    ...(kind === "projects" ? { pending: marked ?? [] } : {}),
    ...(kind === "cadence" ? { busiest: marked ?? [] } : {}),
  }, options?.motion === "ambient" && active);
}

function finishCardMotion(output: string, motion: ReturnType<typeof cardMotion> | undefined): string {
  if (!motion) return output;
  motion.plan.compile({ baseBytes: new TextEncoder().encode(output).length - motion.compiled.counters.bytesAdded });
  return output;
}

export function renderProfileCard(data: ProfileCardData, options?: RenderOptions): string {
  const rawLogin = String(data.login ?? "").replace(/^@/, "").trim();
  const fullName = truncateText(String(data.name ?? "").trim() || rawLogin || "GitHub user", MAX_NAME_LENGTH);
  const hasDetails = Boolean(String(data.bio ?? "").trim() || String(data.location ?? "").trim() || data.website);
  const o = optionsFor(
    options, hasDetails ? 220 : 190, `${fullName} profile`, `GitHub profile for ${fullName}.`, 180, 320,
  ); const t = o.theme; const width = o.width;
  // Everything beside the avatar shares one column, from its right edge to the panel's inner margin.
  const column = width - 112 - 34;
  const nameSize = fitTextSize(fullName, column, [24, 21, 18, 16], { weight: 750 });
  const name = fitText(fullName, column, { size: nameSize, weight: 750 });
  const login = fitText(rawLogin, column - 13, { size: 13 });
  const bio = data.bio ? fitText(data.bio, column, { size: 13 }) : "";
  const compact = o.height < 200;
  const bioY = compact && data.location ? 94 : 103;
  const locationY = compact ? 110 : 127;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const ambient = standaloneCardMotion("profile", width, o.height, t,
    [login, name, data.bio ?? null, data.location ?? null, data.website ?? null, data.repositories, data.followers, data.following, data.contributions ?? null, data.stars ?? null],
    options, cardAmbientActive(data));
  let out = svgStart(width, o.height, t, metadata.title, metadata.description);
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += ambient.fragment;
  out += sourceMarker(data.source, data.dataState, 34, 31, t, "start");
  out += `<circle cx="64" cy="73" r="31" fill="${t.accent}"/><text x="64" y="82" fill="${t.background}" font-family="Inter,ui-sans-serif,system-ui,sans-serif" font-size="24" font-weight="800" text-anchor="middle">${escapeXml((textClusters(name)[0] ?? "?").toUpperCase())}</text>`;
  out += text(112, 54, name, nameSize, t.text, 750) + text(112, 77, `@${login}`, 13, t.muted);
  if (bio) out += text(112, bioY, bio, 13, t.text);
  if (data.location) out += text(112, locationY, `⌖ ${fitText(data.location, column - 20, { size: 12 })}`, 12, t.muted);
  const possibleStats: readonly (readonly [string, number | undefined])[] = [
    ["Repositories", data.repositories], ["Followers", data.followers], ["Following", data.following],
    ["Contributions", data.contributions], ["Stars", data.stars],
  ];
  const stats = possibleStats.filter((stat): stat is readonly [string, number] => {
    const value = stat[1];
    return value !== undefined && Number.isFinite(value) && value >= 0;
  });
  const statY = o.height - 31; const statWidth = (width - 64) / Math.max(1, stats.length);
  const labelSize = Math.min(11, ...stats.map(([label]) => fitTextSize(label, statWidth - 6, [11, 10], {})));
  stats.forEach(([label, value], index) => {
    const x = 32 + statWidth * index;
    out += text(x, statY - 13, formatNumber(finite(value)), 18, t.text, 750) + text(x, statY + 5, fitText(label, statWidth - 6, { size: labelSize }), labelSize, t.muted);
  });
  if (data.website) out += link("Website ↗", data.website, width - 93, 34, t);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

export function renderStreakCard(data: StreakCardData, options?: RenderOptions): string {
  const o = optionsFor(options, 180, "Contribution streak", "Current and longest GitHub contribution streaks in the returned window.", 150, 260); const t = o.theme; const width = o.width;
  const compact = o.height < 180;
  const personalBestY = compact ? 57 : 65;
  const longestY = compact ? 88 : 104;
  const statusY = compact ? 110 : 133;
  const lastActiveY = compact ? 128 : 153;
  const windowDays = Number.isFinite(data.windowDays)
    ? Math.max(1, Math.min(MAX_ACTIVITY_DAYS, Math.round(data.windowDays as number)))
    : null;
  const windowLabel = windowDays ? `${windowDays}-day window` : "returned window";
  const currentThrough = isValidIsoDate(data.currentThrough) ? data.currentThrough : null;
  const asOf = isValidIsoDate(data.asOf) ? data.asOf : null;
  const throughPriorDay = currentThrough && asOf && currentThrough !== asOf;
  const currentOpen = data.boundary?.current === "open";
  // finite() maps NaN and Infinity to 0. An unknown streak must not read as a measured zero.
  // Negatives stay finite and still clamp to 0.
  const currentKnown = Number.isFinite(data.current);
  const longestKnown = Number.isFinite(data.longest);
  const currentCount = finite(data.current);
  const currentValue = currentKnown ? `${formatNumber(currentCount, false)}${currentOpen ? "+" : ""}` : "unavailable";
  const longestText = longestKnown ? counted(finite(data.longest), "day") : "Longest unavailable";
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const currentClause = currentKnown
    ? `Current streak: ${currentOpen ? "at least " : ""}${counted(currentCount, "day")}${currentThrough ? ` through ${currentThrough}` : ""}`
    : "current streak unavailable";
  const longestClause = longestKnown
    ? `Longest observed in the ${windowLabel}: ${longestText}`
    : "Longest unavailable";
  const accessibleDescription = data.boundary
    ? `${metadata.description} ${currentClause}. ${longestClause}. History before this window is not observed.${data.lastActive ? ` Last active ${truncateText(data.lastActive, 22)}.` : ""}`
    : metadata.description;
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  const ambient = standaloneCardMotion("streak", width, o.height, t,
    [data.current, data.longest, data.total ?? null, data.activeDays ?? null, data.lastActive ?? null, windowDays, currentThrough, asOf, data.boundary ?? null],
    options, cardAmbientActive(data));
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += ambient.fragment;
  out += sourceMarker(data.source, data.dataState, width - 34, 31, t);
  out += numeral(34, 48, 1, "CONTRIBUTION STREAK", t);
  const dayNoun = currentCount === 1 ? "day" : "days";
  const currentLabel = !currentKnown
    ? "current streak unavailable"
    : currentCount <= 0
      ? "no current streak"
      : throughPriorDay ? `${dayNoun} · through ${currentThrough}`
        : currentOpen ? `${dayNoun} current · at least` : data.boundary ? `${dayNoun} current` : `${dayNoun} in returned window`;
  out += text(34, 94, currentValue, 46, t.accent, 800) + text(34, 116, currentLabel, throughPriorDay ? 10 : 12, t.text, 600);
  out += `<line x1="${width / 2}" y1="38" x2="${width / 2}" y2="${o.height - 38}" stroke="${t.border}"/>`;
  out += text(width / 2 + 28, personalBestY, `Longest in ${windowLabel}`, 12, t.muted) + text(width / 2 + 28, longestY, longestText, 24, t.text, 750);
  const totalLabel = Number.isFinite(data.total) ? `Total ${formatNumber(finite(data.total))}` : "Total unavailable";
  const activeDaysLabel = Number.isFinite(data.activeDays) ? counted(finite(data.activeDays), "active day", true) : "Active days unavailable";
  out += text(width / 2 + 28, statusY, `${totalLabel} · ${activeDaysLabel}`, 11, t.muted);
  const historyLabel = width < 560
    ? "Earlier history not observed"
    : `${data.lastActive ? `Last active ${truncateText(data.lastActive, 10)} · ` : ""}earlier history not observed`;
  out += text(width / 2 + 28, lastActiveY, historyLabel, 10, t.muted);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

export function renderActivityCard(data: ActivityCardData, options?: RenderOptions): string {
  const days = displayCalendarDays(data.days);
  const reading = calendarReading(days);
  const periodLabel = boundedLabel(data.periodLabel, "CONTRIBUTION CALENDAR", MAX_ACTIVITY_PERIOD_LENGTH);
  const o = optionsFor(options, 220, "Contribution activity", "A compact contribution activity map with text labels for accessible status.", 180, 280);
  const t = o.theme; const width = o.width;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const accessibleDescription = `${metadata.description} ${CONTRIBUTION_DENSITY_DESCRIPTION} Displayed calendar: ${reading.from} to ${reading.to}, ${counted(reading.observed, "observed day")}, at most the latest 365 calendar days. Contributions by date, chronologically: ${reading.description || "unavailable"}`;
  const grid = calendarGrid(days);
  const columns = grid.columns;
  const gap = 2;
  // Reserve the key and dated scope even when a caller requests the minimum height.
  const cell = Math.max(2, Math.min(11, Math.floor((width - 86 - gap * (columns - 1)) / columns), Math.floor((o.height - 112) / 7) - 2));
  const start = 40; const top = 66;
  const actualWidth = columns * cell + Math.max(0, columns - 1) * gap;
  const gridHeight = 7 * (cell + 2) - 2;
  const canMove = densityCardMotionEnabled(data, days);
  const activityMotionTarget = motionTargetFor(options);
  const ambient = densityMotion({ kind: "activity", namespace: calendarNamespace("activity", days, width, t, options), backend: activityMotionTarget.backend, target: activityMotionTarget.target, columns, pitch: cell + gap, left: start, top, height: gridHeight, width: actualWidth, frameWidth: width, ink: t.chrome }, options?.motion === "ambient" && canMove);
  const compatibility = options?.motion === "ambient" || !canMove ? "" : cardMotionStyle(options?.motion);
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += compatibility + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t) + numeral(34, 48, 1, periodLabel, t);
  out += sourceMarker(data.source, data.dataState, width - 34, 29, t);
  // Adapter totals already describe the displayed year. Direct callers with longer input get
  // the same annual sum, rather than labelling the shorter calendar with an older-history total.
  const cropped = data.days.some(day => isValidIsoDate(day.date) && day.date < reading.from);
  const suppliedTotalUnknown = data.total !== undefined && (!Number.isSafeInteger(data.total) || data.total < 0);
  const headlineTotal = suppliedTotalUnknown ? Number.NaN
    : data.total !== undefined && !cropped ? data.total
      : reading.total ?? Number.NaN;
  const contributionsLabel = Number.isFinite(headlineTotal) ? counted(headlineTotal, "contribution", true) : "Total unavailable";
  out += text(width - 34, 50, contributionsLabel, 12, t.text, 600, "end");
  out += `<g aria-hidden="true">${renderContributionCells(grid.cells.map(({ day, column, row }) => ({ date: day.date, count: day.count, x: start + column * (cell + gap), y: top + row * (cell + 2) })), cell, t, "activity-cell")}</g>`;
  out += ambient.fragment;
  const bottom = top + gridHeight;
  out += mono(start, bottom + 15, `${reading.from} — ${reading.to}`, 9.5, t.muted, 500, "start", 0);
  out += mono(width - 36, bottom + 15, counted(reading.observed, "observed day"), 9.5, t.muted, 500, "end", 0);
  out += densityKey(start, bottom + 25, width - 80, t, 9.5);
  return finishDensityCard(out + `</g>` + svgEnd(), ambient);
}

const breakdownLabels = [
  ["Commits", "commits"],
  ["Issues", "issues"],
  ["Pull requests", "pullRequests"],
  ["Reviews", "reviews"],
] as const;

function breakdownValue(value: number, basis: ContributionBreakdownCardData["basis"]): string {
  if (!Number.isFinite(value)) return "unavailable";
  const amount = finite(value);
  return basis === "public-profile-percentages"
    ? `${amount.toFixed(1).replace(/\.0$/, "")}%`
    : formatNumber(amount, false);
}

/** Render a source-labelled activity-type mix without turning percentages into counts. */
export function renderContributionBreakdownCard(
  data: ContributionBreakdownCardData,
  options?: RenderOptions,
): string {
  const publicProfileMix = data.basis === "public-profile-percentages";
  const o = optionsFor(
    options,
    220,
    "Contribution breakdown",
    publicProfileMix
      ? "GitHub public-profile activity percentages; not exact counts and not scoped to the requested contribution-calendar window."
      : "Exact categorized contribution activity for the selected window.",
    220,
    280,
  );
  const t = o.theme;
  const width = o.width;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const values = breakdownLabels.map(([, key]) => data.breakdown[key]);
  const total = values.reduce((sum, value) => sum + (Number.isFinite(value) ? finite(value) : 0), 0);
  const basisLabel = publicProfileMix ? "PUBLIC PROFILE %" : "EXACT COUNTS";
  // Window boundaries come from the caller, so bound them here rather than trusting the adapter.
  // An invalid calendar string is not a window edge. Days stay on their own finite check.
  const windowFromKnown = isValidIsoDate(data.window.from);
  const windowToKnown = isValidIsoDate(data.window.to);
  const windowFrom = windowFromKnown ? truncateText(data.window.from, MAX_WINDOW_LABEL_LENGTH) : "unavailable";
  const windowTo = windowToKnown ? truncateText(data.window.to, MAX_WINDOW_LABEL_LENGTH) : "unavailable";
  const windowDaysKnown = Number.isFinite(data.window.days);
  const windowDaysText = windowDaysKnown ? counted(data.window.days, "day") : "window unavailable";
  const basisDescription = publicProfileMix
    ? `GitHub public-profile percentages from calendar-year profile views; these are not exact counts and are not scoped to the requested ${windowDaysKnown ? `${formatNumber(data.window.days, false)}-day` : "unavailable"} contribution-calendar window`
    : `exact categorized counts for ${windowFrom} to ${windowTo}, ${windowDaysText}`;
  const accessibleDescription = `${metadata.description} Basis: ${basisDescription}. ${breakdownLabels.map(([label], index) => `${label}: ${breakdownValue(values[index], data.basis)}`).join(", ")}.`;
  const active = cardAmbientActive(data) && values.some((value) => Number.isFinite(value) && value > 0);
  const ambient = standaloneCardMotion("breakdown", width, o.height, t,
    [data.basis, data.window.from, data.window.to, data.window.days, values], options, active);
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += numeral(34, 48, 1, "CONTRIBUTION BREAKDOWN", t);
  const basisWidth = Math.ceil(estimateTextWidth(basisLabel, { size: 10, mono: true, tracking: 0.1 })) + 16;
  out += `<rect x="${width - 34 - basisWidth}" y="31" width="${basisWidth}" height="22" fill="${t.background}" stroke="${t.border}"/>`;
  out += mono(width - 34 - basisWidth / 2, 46, basisLabel, 10, data.basis === "public-profile-percentages" ? t.warning : t.positive, 600, "middle", 0.1);
  out += sourceMarker(data.source, data.dataState, width - 34, 70, t);
  // The snapshot state sits at the other end of this row.
  const markerRoom = effectiveDataState(data.source, data.dataState) ? 132 : 0;
  const fitsScope = (label: string) => estimateTextWidth(label, { size: 10, mono: true, tracking: 0.06 }) <= width - 68 - markerRoom;
  const scopeLabel = publicProfileMix
    ? ["GitHub profile activity mix · not window-scoped", "Profile activity mix · not window-scoped", "Not window-scoped"]
      .find(fitsScope)!
    : windowFromKnown || windowToKnown
      ? [`${windowFrom} → ${windowTo} · ${windowDaysText}`, `${windowFrom} → ${windowTo}`].find(fitsScope)!
      : windowDaysKnown
        ? `unavailable · ${windowDaysText}`
        : "unavailable";
  out += mono(34, 70, scopeLabel, 10, t.muted, 500, "start", 0.06);
  const barX = Math.min(174, Math.max(136, width * 0.24));
  const barWidth = Math.max(40, width - barX - 106);
  breakdownLabels.forEach(([label], index) => {
    const y = 82 + index * 26;
    const value = values[index];
    const amount = Number.isFinite(value) ? finite(value) : 0;
    const normalized = publicProfileMix
      ? Math.min(100, amount) / 100
      : total > 0 ? amount / total : 0;
    const fillWidth = barWidth * normalized;
    // One ink, four rows: the bar length is the variable, so the colour does not have to be.
    out += mono(34, y + 9, label, 10, t.muted, 500, "start", 0.08);
    out += `<rect x="${barX}" y="${y + 1}" width="${barWidth}" height="8" fill="${t.track}"/>`;
    if (fillWidth > 0) out += `<rect x="${barX}" y="${y + 1}" width="${fillWidth.toFixed(2)}" height="8" fill="${t.mixInk}"/>`;
    out += mono(width - 34, y + 9, breakdownValue(value, data.basis), 10, t.text, 600, "end", 0.04);
  });
  out += ambient.fragment;
  out += `<line x1="34" y1="181" x2="${width - 34}" y2="181" stroke="${t.border}"/>`;
  const footer = publicProfileMix
    ? width < 600 ? "Annual profile % · not window-scoped" : "Annual profile-view percentages · exact window counts unavailable"
    : width < 520 ? "Exact categorized counts · normalized bars" : "Categorized exact counts · bars normalized to categorized total";
  out += mono(34, 196, footer, 9.5, t.muted, 500, "start", 0.06);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

function rhythmTrendLabel(trend: RhythmCardData["trend"]): string {
  if (trend.direction === "unavailable") return "Trend unavailable";
  // formatNumber maps NaN and Infinity to 0. An unknown recent window is not zero contributions.
  const recent = Number.isFinite(trend.recent28Days)
    ? counted(trend.recent28Days, "recent contribution")
    : "recent contributions unavailable";
  if (trend.direction === "new") return `${recent} · new activity`;
  if (trend.direction === "flat") return `${recent} · flat vs prior 28 days`;
  if (!Number.isFinite(trend.changePercent)) return `${recent} · trend change unavailable`;
  const change = trend.changePercent as number;
  const sign = change > 0 ? "+" : "";
  return `${recent} · ${sign}${change.toFixed(1).replace(/\.0$/, "")}% vs prior 28 days`;
}

/** Render the personal, window-bounded contribution consistency card. */
export function renderRhythmCard(data: RhythmCardData, options?: RenderOptions): string {
  const normalizedWidth = dimension(options?.width, 720, MIN_WIDTH, MAX_WIDTH);
  const compact = normalizedWidth < 600;
  const o = optionsFor(
    { ...options, width: normalizedWidth },
    compact ? 300 : 220,
    "Personal contribution rhythm",
    "A personal consistency summary based on active-day density and current streak.",
    compact ? 300 : 220,
    compact ? 360 : 280,
  );
  const t = o.theme;
  const width = o.width;
  // finite() and formatNumber map NaN and Infinity to 0. A missing rhythm signal must not
  // look like a measured zero. Negatives stay finite and still clamp to 0.
  const scoreKnown = Number.isFinite(data.rhythm.score);
  const score = Math.min(100, finite(data.rhythm.score));
  // Level and basis are caller-supplied prose; bound them so a direct caller cannot inflate the card.
  const level = truncateText(data.rhythm.level, MAX_RHYTHM_LEVEL_LENGTH);
  const basis = truncateText(data.rhythm.basis, MAX_RHYTHM_BASIS_LENGTH);
  const streakKnown = Number.isFinite(data.currentStreak);
  const current = counted(finite(data.currentStreak), "day");
  const open = data.currentStreakBoundary === "open";
  const currentThrough = isValidIsoDate(data.currentStreakThrough) ? data.currentStreakThrough : null;
  const throughPriorDay = currentThrough && currentThrough !== data.window.to;
  const streakText = open ? `at least ${current} · OPEN` : `${current} · CLOSED`;
  const shortStreak = open ? `${formatNumber(finite(data.currentStreak), false)}+ days · OPEN` : streakText;
  const streakBoundedText = open ? "open at the returned-window boundary" : "closed within the returned window";
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const densityKnown = Number.isFinite(data.density);
  const activeDaysKnown = Number.isFinite(data.activeDays);
  const windowDaysKnown = Number.isFinite(data.window.days);
  const densityPercent = densityKnown ? finite(data.density).toFixed(1).replace(/\.0$/, "") : "";
  const scoreClause = scoreKnown
    ? `Personal consistency score ${Math.round(score)} out of 100`
    : "Personal consistency score is unavailable";
  // The band is a function of the score, so it is withheld with the score.
  const levelClause = scoreKnown ? `, ${level}` : "";
  const densityClause = densityKnown ? `Density ${densityPercent} percent` : "density unavailable";
  const activeDaysClause = activeDaysKnown
    ? counted(data.activeDays, "active day")
    : "active days unavailable";
  const windowClause = windowDaysKnown
    ? `${formatNumber(data.window.days, false)}-day window`
    : "window unavailable";
  const streakClause = streakKnown ? `Current streak: ${streakText}` : "current streak unavailable";
  const accessibleDescription = `${metadata.description} ${scoreClause}${levelClause}; this is not a GitHub rank. ${basis}. ${densityClause} across ${activeDaysClause} in a ${windowClause}. ${streakClause}${currentThrough ? ` through ${currentThrough}` : ""}; it is ${streakBoundedText}. ${rhythmTrendLabel(data.trend)}.`;
  const ambient = standaloneCardMotion("rhythm", width, o.height, t,
    [scoreKnown, score, level, basis, data.currentStreak, data.density, data.activeDays, data.window, data.trend.buckets.slice(-12)],
    options, cardAmbientActive(data) && scoreKnown);
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += ambient.fragment;
  out += numeral(34, 48, 1, "PERSONAL CONSISTENCY", t);
  out += sourceMarker(data.source, data.dataState, width - 34, 48, t);
  const radius = compact ? 42 : 43;
  const centerX = compact ? 91 : 88;
  const centerY = compact ? 120 : 112;
  const circumference = 2 * Math.PI * radius;
  const progress = circumference * score / 100;
  out += `<circle cx="${centerX}" cy="${centerY}" r="${radius}" stroke="${t.background}" stroke-width="10"/>`;
  // A round cap paints a dot even on a dash of no length, and a score of 0 has no arc.
  if (progress > 0) out += `<circle cx="${centerX}" cy="${centerY}" r="${radius}" stroke="${t.accent}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${progress.toFixed(2)} ${circumference.toFixed(2)}" transform="rotate(-90 ${centerX} ${centerY})"/>`;
  // The word does not fit the score ring at 28px, so only the unknown numeral shrinks.
  out += text(centerX, centerY + 7, scoreKnown ? `${Math.round(score)}` : "unavailable", scoreKnown ? 28 : 12, t.text, scoreKnown ? 800 : 700, "middle") + text(centerX, centerY + 24, "/ 100", 10, t.muted, 650, "middle");
  const infoX = compact ? 164 : 166;
  // The weekly bars start at 400 on the wide card, so these readings have a column, not the card.
  const infoWidth = (compact ? width - 34 : 392) - infoX;
  const infoTop = compact ? 89 : 86;
  const infoLine = (row: number, value: string, sizes: readonly number[], ink: string, weight: number) => {
    const size = fitTextSize(value, infoWidth, sizes, { weight });
    return text(infoX, infoTop + 4 + row * 17, fitText(value, infoWidth, { size, weight }), size, ink, weight);
  };
  out += text(infoX, infoTop, scoreKnown ? level.toUpperCase() : "UNAVAILABLE", 11, t.accent, 750);
  const densityLabel = !densityKnown && !activeDaysKnown ? "Density and active days unavailable" : `${densityKnown ? `${densityPercent}% density` : "density unavailable"} · ${activeDaysClause}`;
  const densityWeight = estimateTextWidth(densityLabel, { size: 9.5, weight: 600 }) <= infoWidth ? 600 : 550;
  out += infoLine(1, densityLabel, [11, 10, 9.5], t.text, densityWeight);
  out += infoLine(2, streakKnown ? `Current streak ${shortStreak}` : "Current streak unavailable", [10, 9.5], t.muted, 550);
  const boundaryLabel = throughPriorDay ? `Streak observed through ${currentThrough}` : open ? "Can continue beyond this window" : "Streak is bounded to this window";
  out += infoLine(3, boundaryLabel, [10, 9.5], t.muted, 550);
  out += infoLine(4, windowClause, [10], t.muted, 550);
  const trendX = compact ? 34 : 400;
  const trendTop = compact ? 187 : 76;
  const trendWidth = compact ? width - 68 : width - trendX - 34;
  const buckets = data.trend.buckets.slice(-12).map((value) => finite(value));
  const trendMax = Math.max(1, ...buckets);
  out += `<line x1="${compact ? 34 : 400}" y1="${compact ? 174 : 65}" x2="${width - 34}" y2="${compact ? 174 : 65}" stroke="${t.border}"/>`;
  out += text(trendX, trendTop, "WEEKLY RHYTHM", 10, t.muted, 700);
  const trendLabel = rhythmTrendLabel(data.trend);
  const trendStyle = { size: 10, weight: 550 };
  // Shorter wordings, never a number cut in half: the comparison outlives the count beside it.
  const shortTrend = trendLabel.replace("prior 28 days", "prior 28d");
  const visibleTrend = [trendLabel, shortTrend, shortTrend.replace(/ contributions?/, ""), shortTrend.split(" · ").at(-1)!]
    .find(label => estimateTextWidth(label, trendStyle) <= trendWidth) ?? shortTrend;
  out += text(trendX, trendTop + 17, fitText(visibleTrend, trendWidth, trendStyle), 10, t.text, 550);
  const baseline = compact ? 264 : 166;
  const gap = 4;
  const barWidth = Math.max(4, (trendWidth - Math.max(0, buckets.length - 1) * gap) / Math.max(1, buckets.length));
  buckets.forEach((value, index) => {
    // Divide before scaling: multiplying a huge finite value first can overflow to Infinity.
    const height = value > 0 ? Math.max(3, 48 * (value / trendMax)) : 2;
    const x = trendX + index * (barWidth + gap);
    out += `<rect x="${x.toFixed(2)}" y="${(baseline - height).toFixed(2)}" width="${barWidth.toFixed(2)}" height="${height.toFixed(2)}" rx="3" fill="${value > 0 ? t.accent : t.background}"/>`;
  });
  out += mono(34, o.height - 24, "COMMITATLAS CONSISTENCY · NOT A GITHUB RANK", 9.5, t.muted, 500, "start", 0.06);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

export function renderLanguagesCard(data: LanguagesCardData, options?: RenderOptions): string {
  const o = optionsFor(options, 230, "Languages", "Programming languages used across GitHub repositories.", 190, 320); const t = o.theme; const width = o.width;
  const languages = data.languages.slice(0, 8);
  const colours = [...t.languagePalette, ...t.languageExtras];
  const hasBytes = data.languages.some((item) => Number.isFinite(item.bytes));
  const hasPercentages = data.languages.some((item) => Number.isFinite(item.percentage));
  const everyByteItem = data.languages.length > 0 && data.languages.every((item) => Number.isFinite(item.bytes));
  const everyPercentageItem = data.languages.length > 0 && data.languages.every((item) => Number.isFinite(item.percentage));
  const canonicalBasis = everyByteItem && everyPercentageItem;
  const standaloneBasis = (everyByteItem && !hasPercentages) || (everyPercentageItem && !hasBytes);
  if ((hasBytes || hasPercentages) && !canonicalBasis && !standaloneBasis) {
    throw new RangeError("Language statistics must use all bytes, all percentages, or canonical bytes and percentages together.");
  }
  const sourceByteTotal = data.languages.reduce((sum, item) => sum + finite(item.bytes), 0);
  const byteTotal = finite(data.totalBytes) > 0 ? finite(data.totalBytes) : sourceByteTotal;
  // Neither a finite percentage nor finite bytes is an unknown share. `finite` would paint that as 0%.
  const percentageFor = (item: LanguageStat): number | null => {
    if (Number.isFinite(item.percentage)) return Math.min(100, finite(item.percentage));
    if (!Number.isFinite(item.bytes)) return null;
    return finite(item.bytes) / Math.max(1, byteTotal) * 100;
  };
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const active = cardAmbientActive(data) && languages.some((item) => (percentageFor(item) ?? 0) > 0);
  const ambient = standaloneCardMotion("languages", width, o.height, t,
    [data.totalBytes ?? null, languages.map((item) => [item.name ?? item.language ?? null, item.bytes ?? null, item.percentage ?? null, item.color ?? null])],
    options, active);
  // A bar and rows with nothing in them read as a card that failed to draw.
  const nothing = languages.length > 0 ? "" : data.dataState === "unavailable" ? "Languages unavailable" : "No languages observed";
  let out = svgStart(width, o.height, t, metadata.title, nothing ? `${metadata.description} ${nothing}.` : metadata.description);
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t) + numeral(34, 48, 1, "LANGUAGES", t);
  out += sourceMarker(data.source, data.dataState, width - 34, 48, t);
  const barX = 34; const barY = 68; const barW = width - 68; const barH = 12; let cursor = barX;
  languages.forEach((item, index) => {
    const raw = percentageFor(item);
    if (raw === null) return;
    const segment = barW * Math.max(0, Math.min(100, raw)) / 100;
    if (segment > 0) { out += `<rect x="${cursor.toFixed(2)}" y="${barY}" width="${segment.toFixed(2)}" height="${barH}" fill="${safeColor(item.color, colours[index]!)}"/>`; cursor += segment; }
  });
  if (nothing) out += text(34, o.height / 2 + 6, nothing, 13, t.muted, 550);
  out += ambient.fragment;
  // The bar stops short of the edge when the caller sent only its largest languages. Say so, if
  // there is a reading to compare with and a row left inside the panel.
  const shares = languages.map(percentageFor);
  const listed = shares.every((share): share is number => share !== null) ? shares.reduce((sum, share) => sum + share, 0) : 0;
  const rowY = (index: number) => 111 + Math.floor(index / 2) * 25;
  const saysRest = listed > 0 && 100 - listed >= 0.5 && languages.length < 8 && rowY(languages.length) <= o.height - 16 - 8;
  // With every row taken, the same reading goes in one line under the bar.
  const unlisted = data.languages.length - languages.length;
  const restNote = [unlisted > 0 ? `${languages.length} of ${data.languages.length} shown` : "", !saysRest && listed > 0 && 100 - listed >= 0.5 ? `${(100 - listed).toFixed(1).replace(/\.0$/, "")}% not shown` : ""].filter(Boolean).join(" · ");
  if (restNote) out += mono(width - 34, 92, restNote, 9.5, t.muted, 500, "end", 0.04);
  if (restNote && !saysRest) out += `<rect x="${cursor.toFixed(2)}" y="${barY}" width="${Math.max(0, barX + barW - cursor).toFixed(2)}" height="${barH}" fill="${t.track}"/>`;
  const rows: readonly { readonly label: string; readonly raw: number | null; readonly color: string }[] = [
    ...languages.map((item, index) => ({ label: item.name ?? item.language ?? "Unknown language", raw: shares[index]!, color: safeColor(item.color, colours[index]!) })),
    ...(saysRest ? [{ label: "Not shown", raw: 100 - listed, color: t.track }] : []),
  ];
  if (saysRest) out += `<rect x="${cursor.toFixed(2)}" y="${barY}" width="${(barX + barW - cursor).toFixed(2)}" height="${barH}" fill="${t.track}"/>`;
  // The shortest card closes the rows up rather than letting the last one out of the panel.
  const pitch = Math.min(25, (o.height - 16 - 10 - 111) / Math.max(1, Math.ceil(rows.length / 2) - 1));
  rows.forEach(({ label, raw, color }, index) => {
    const x = 34 + (index % 2) * (barW / 2); const y = 111 + Math.floor(index / 2) * pitch;
    const share = raw === null ? "unavailable" : `${raw.toFixed(1).replace(/\.0$/, "")}%`;
    const labelWidth = barW / 2 - 10 - 16 - 8 - estimateTextWidth(share, { size: 10, mono: true, tracking: 0.04 });
    // Square swatch, not a disc: it matches the density cell so the two surfaces read as one
    // system, and a square survives at the sizes a README actually renders at.
    out += `<rect x="${x + 1}" y="${y - 8}" width="8" height="8" fill="${color}"/>` + text(x + 16, y, fitText(label, labelWidth, { size: 11.5, weight: 600 }), 11.5, t.text, 600) + mono(x + barW / 2 - 10, y, share, 10, t.muted, 500, "end", 0.04);
  });
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

export function renderProjectBoard(data: ProjectBoardData, options?: RenderOptions): string {
  const projects = data.projects.slice(0, 6); const totalProjects = data.projects.length;
  const normalizedWidth = dimension(options?.width, DEFAULT_OPTIONS.width, MIN_WIDTH, MAX_WIDTH);
  const columns = normalizedWidth >= 620 ? 2 : 1; const rows = Math.max(1, Math.ceil(projects.length / columns));
  const o = optionsFor(options, 68 + rows * 90, "Project signals", "Project lifecycle and CI signals for selected GitHub repositories.", 68 + rows * 90, 700); const t = o.theme; const width = o.width;
  const height = o.height; const cardWidth = (width - 48 - (columns - 1) * 12) / columns;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const pending = projects.flatMap((project, index) => project.ci === "pending" ? [index] : []);
  const nothing = projects.length > 0 ? "" : data.dataState === "partial" || data.dataState === "stale" || data.dataState === "unavailable" ? "Project signals unavailable" : "No projects configured";
  const ambient = standaloneCardMotion("projects", width, height, t,
    [projects.map((project) => [project.name, project.lifecycle, project.ci, project.version ?? null, project.stars ?? null])],
    options, cardAmbientActive(data), pending);
  let out = svgStart(width, height, t, metadata.title, metadata.description);
  out += cardCompatibilityStyle(options) + ambient.compiled.style + `<g class="card-enter">`;
  out += sourceMarker(data.source, data.dataState, width - 24, 18, t);
  out += numeral(24, 34, 1, "PROJECT SIGNALS", t);
  if (projects.length < totalProjects) out += text(width - 24, 34, `${projects.length} of ${totalProjects} shown`, 11, t.muted, 500, "end");
  // A frame with nothing in it reads as a board that failed to draw.
  if (projects.length === 0) out += panel(24, 50, width - 48, 78, t) + text(38, 94, nothing, 13, t.muted, 550);
  projects.forEach((project, index) => {
    const col = index % columns; const row = Math.floor(index / columns); const x = 24 + col * (cardWidth + 12); const y = 50 + row * 90;
    const ciColor = statusColor(project.ci, t); const projectName = fitText(project.name, cardWidth - 14 - 34, { size: 15, weight: 700 });
    const ciState = ["passing", "failing", "pending", "stale", "unavailable", "unconfigured"].includes(project.ci) ? project.ci : "unknown";
    out += `<g data-ci-state="${ciState}">`;
    out += panel(x, y, cardWidth, 78, t);
    out += text(x + 14, y + 23, projectName, 15, t.text, 700);
    out += text(x + 14, y + 43, `${lifecycleLabel(project.lifecycle)} · CI ${statusLabel(project.ci)}`, 11, t.muted, 550);
    out += `<circle cx="${x + cardWidth - 19}" cy="${y + 20}" r="5" fill="${ciColor}"/>`;
    // A zero-star chip is noise, not signal — the corner stays empty until there is a count worth showing.
    const stars = Number.isFinite(project.stars) && (project.stars as number) > 0 ? `★ ${formatNumber(finite(project.stars))}` : "";
    if (project.version) out += text(x + 14, y + 64, fitReleaseTag(project.version, cardWidth - 28 - (stars ? 12 + estimateTextWidth(stars, { size: 11 }) : 0), { size: 11 }), 11, t.muted);
    if (stars) out += text(x + cardWidth - 14, y + 64, stars, 11, t.muted, 500, "end");
    out += `</g>`;
  });
  out += ambient.fragment;
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

function atlasMotionStyle(motion: RenderOptions["motion"]): string {
  if (!motionRenderMetadata(motion).inlineStyles) return "";
  // Image embedding can freeze or ignore CSS (as the earlier GitHub profile probe did), so the
  // card must be finished before any keyframe applies. That means fill-mode
  // none with a small delay, never "both": a renderer that ignores or freezes the animation sits
  // in the delay phase and shows the natural, final geometry, while an animating renderer still
  // gets the rise. Bars overlay static tracks, so their pre-run state must be exact, not close.
  return `<style>
@keyframes atlas-rise{from{transform:translateY(5px)}to{transform:translateY(0)}}
.atlas-enter{animation:atlas-rise .42s ease-out .06s}.atlas-delay{animation-delay:.16s}.atlas-bar{animation:atlas-rise .55s ease-out .06s}.atlas-cell{animation:atlas-rise .32s ease-out .06s}
@media (prefers-reduced-motion:reduce){.atlas-enter,.atlas-bar,.atlas-cell{animation:none!important}}
</style>`;
}

function atlasMetric(x: number, y: number, label: string, value: string, theme: SvgTheme): string {
  return text(x, y, value, 20, theme.text, 760) + text(x, y + 17, label.toUpperCase(), 9, theme.muted, 650);
}

function atlasRecentCount(value: number): string {
  // formatNumber maps a missing count to 0. An unknown recent window is not zero contributions.
  return Number.isFinite(value) ? formatNumber(value) : "recent unavailable";
}

function atlasTrendLabel(data: AtlasCardData): string {
  const recent = atlasRecentCount(data.trend.recent28Days);
  if (data.trend.direction === "unavailable") return `${recent} in latest 28 days`;
  if (data.trend.direction === "new") return `${recent} · new activity`;
  const change = data.trend.changePercent;
  if (change === null) return `${recent} in latest 28 days`;
  // A non-finite change is an unknown signal, not a zero one: say so instead of printing NaN.
  if (!Number.isFinite(change)) return `${recent} · trend change unavailable`;
  const sign = change > 0 ? "+" : "";
  return `${recent} · ${sign}${change.toFixed(1).replace(/\.0$/, "")}% vs prior 28d`;
}

function atlasBreakdownValue(value: number, basis: AtlasCardData["breakdownBasis"]): string {
  // A missing mix value is not a measured zero. Negatives stay finite and still clamp to 0.
  if (!Number.isFinite(value)) return "unavailable";
  if (basis === "public-profile-percentages") {
    return `${finite(value).toFixed(1).replace(/\.0$/, "")}%`;
  }
  return formatNumber(value);
}

const WEEKDAY_LABELS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export function renderCadenceCard(data: CadenceCardData, options?: RenderOptions): string {
  const days = data.days
    .filter((day) => isValidIsoDate(day.date) && Number.isFinite(day.count) && day.count >= 0)
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(-MAX_ACTIVITY_DAYS);
  // getUTCDay puts Sunday first; the chassis reads weeks Monday-first. Normalize against the
  // largest finite count before summing so several Number.MAX_VALUE observations cannot turn the
  // total into Infinity and make every share appear to be zero.
  const scale = days.reduce((maximum, day) => Math.max(maximum, day.count), 0);
  const totals = Array.from({ length: 7 }, () => 0);
  if (scale > 0) {
    for (const day of days) totals[(new Date(`${day.date}T00:00:00Z`).getUTCDay() + 6) % 7] += day.count / scale;
  }
  const normalizedTotal = totals.reduce((sum, value) => sum + value, 0);
  let total = 0;
  let totalOverflowed = false;
  for (const day of days) {
    if (totalOverflowed) continue;
    if (day.count > Number.MAX_VALUE - total) totalOverflowed = true;
    else total += day.count;
  }
  const o = optionsFor(options, 224, "Weekly cadence", "Contribution share by day of week for the returned window, on UTC day boundaries.", 190, 300); const t = o.theme; const width = o.width;
  const shares = totals.map((value) => (normalizedTotal > 0 ? (value / normalizedTotal) * 100 : 0));
  const maxShare = normalizedTotal > 0 ? Math.max(...shares) : 0;
  const busiestDays = normalizedTotal > 0
    ? shares.flatMap((share, index) => share === maxShare ? [index] : [])
    : [];
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const busiestDescription = busiestDays.length > 1
    ? ` Busiest days: ${busiestDays.map((index) => WEEKDAY_NAMES[index]).join(", ")} at ${maxShare.toFixed(1).replace(/\.0$/, "")}%.`
    : "";
  const normalizationDescription = totalOverflowed
    ? " Finite contribution counts were normalized to avoid total overflow."
    : "";
  const accessibleDescription = normalizedTotal > 0
    ? `${metadata.description}${normalizationDescription} ${WEEKDAY_NAMES.map((name, index) => `${name} ${shares[index]!.toFixed(1)}%`).join(", ")}.${busiestDescription}`
    : `${metadata.description} No contributions observed in this window.`;
  const ambient = normalizedTotal === 0 ? undefined : standaloneCardMotion("cadence", width, o.height, t,
    [days.map((day) => [day.date, day.count]), busiestDays], options, cardAmbientActive(data),
    // A mark over every day marks none.
    busiestDays.length < 7 ? busiestDays : []);
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += cardCompatibilityStyle(options) + (ambient?.compiled.style ?? "") + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  if (ambient) out += ambient.fragment;
  out += numeral(34, 48, 1, "WEEKLY CADENCE", t);
  out += sourceMarker(data.source, data.dataState, width - 34, 31, t);
  if (normalizedTotal === 0) {
    out += text(34, o.height / 2 + 6, "No contributions observed in this window", 13, t.muted, 550);
    return finishCardMotion(out + `</g>` + svgEnd(), ambient);
  }
  const shareLabel = maxShare.toFixed(1).replace(/\.0$/, "");
  const busiestLabel = busiestDays.length > 1
    ? width < 560 || busiestDays.length > 3
      ? `Busiest: ${busiestDays.length}-way tie · ${shareLabel}%`
      : `Busiest days: ${busiestDays.map((index) => WEEKDAY_NAMES[index]).join(", ")} carry ${shareLabel}%`
    : `${WEEKDAY_NAMES[busiestDays[0]!]} carries ${shareLabel}%`;
  out += text(width - 34, 50, truncateText(busiestLabel, width < 560 ? MAX_COMPACT_CADENCE_LABEL_LENGTH : 72), 12, t.text, 600, "end");
  const baseline = o.height - 62; const chartTop = 86;
  const gap = 14; const barWidth = (width - 68 - gap * 6) / 7;
  const chartMaxShare = Math.max(1, ...shares);
  shares.forEach((share, index) => {
    const x = 34 + index * (barWidth + gap);
    const barHeight = Math.max(2, (share / chartMaxShare) * (baseline - chartTop));
    const isBusiest = busiestDays.includes(index);
    out += `<rect x="${x.toFixed(2)}" y="${(baseline - barHeight).toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" rx="3" fill="${isBusiest ? t.accent : t.track}"/>`;
    out += mono(x + barWidth / 2, baseline - barHeight - 7, `${share.toFixed(1).replace(/\.0$/, "")}%`, 10, isBusiest ? t.text : t.muted, 550, "middle", 0.04);
    out += mono(x + barWidth / 2, baseline + 16, WEEKDAY_LABELS[index], 10, t.muted, 550, "middle");
  });
  const totalLabel = totalOverflowed ? "NORMALIZED FINITE COUNTS" : counted(total, "CONTRIBUTION", true, "CONTRIBUTIONS");
  const footerLabel = width < 560
    ? `SHARE OF ${totalLabel} · UTC · WINDOW-SCOPED`
    : `SHARE OF ${totalLabel} · UTC DAY BOUNDARIES · WINDOW-SCOPED`;
  out += mono(34, o.height - 26, footerLabel, 9.5, t.muted, 550, "start", 0.08);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

const RELEASE_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function renderReleasesCard(data: ReleasesCardData, options?: RenderOptions): string {
  const sorted = data.releases
    .map((release) => ({ release, timestamp: Date.parse(String(release.publishedAt ?? "")) }))
    .filter(({ release, timestamp }) => String(release.project ?? "").trim() && String(release.tag ?? "").trim()
      && RELEASE_TIMESTAMP_PATTERN.test(String(release.publishedAt ?? ""))
      && isValidIsoDate(String(release.publishedAt).slice(0, 10)) && Number.isFinite(timestamp))
    // Parse rather than compare strings: ".5Z" would sort before "Z" lexically despite being later.
    .sort((left, right) => right.timestamp - left.timestamp);
  // Keep only the newest release for each project before applying the six-row cap and absence
  // arithmetic. This pass is linear after sorting; trimming the identity also makes whitespace-
  // only presentation differences safe without the former quadratic findIndex scan.
  const seenProjects = new Set<string>();
  const valid = [];
  for (const { release } of sorted) {
    const project = String(release.project).trim();
    if (seenProjects.has(project)) continue;
    seenProjects.add(project);
    valid.push({ ...release, project });
  }
  const releases = valid.slice(0, 6);
  // The absence footer is computed from the pre-cap count: a release cut by the six-row display
  // cap still exists, and counting it as "no published release" would state a falsehood.
  const observed = Number.isFinite(data.projectsObserved)
    ? Math.max(valid.length, Math.max(0, Math.min(50, Math.round(data.projectsObserved as number))))
    : null;
  const unavailable = Number.isFinite(data.projectsUnavailable)
    ? Math.max(0, Math.min(50 - (observed ?? valid.length), Math.round(data.projectsUnavailable as number)))
    : null;
  const unavailableCount = unavailable ?? 0;
  const total = observed !== null || unavailable !== null
    ? Math.min(50, (observed ?? valid.length) + unavailableCount)
    : null;
  const absentCount = observed === null ? 0 : Math.max(0, observed - valid.length);
  const rows = releases.length > 0 ? releases.length : unavailableCount > 0 ? 2 : 1;
  // The minimum height scales with the rows actually drawn, so a caller-supplied height can
  // shrink margins but never clip a release row out of the panel.
  const rowsHeight = 92 + rows * 34 + 30;
  const o = optionsFor(options, rowsHeight, "Latest releases", "The most recent published release per curated project, newest first.", rowsHeight, 420); const t = o.theme; const width = o.width;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const absenceSentence = absentCount > 0
    ? ` ${absentCount} of ${counted(observed!, "observed curated project")} ${absentCount === 1 ? "has" : "have"} no published release observed.`
    : "";
  const unavailableSentence = unavailableCount > 0 && total !== null
    ? ` Release evidence was unavailable for ${unavailableCount} of ${counted(total, "curated project")}.`
    : "";
  const emptySentence = unavailableCount > 0 && observed === 0
    ? `Release evidence was unavailable for ${total === 1 ? "the one curated project" : `all ${total} curated projects`}.`
    : unavailableCount > 0
      ? `No published releases were observed for ${counted(observed ?? valid.length, "observed curated project")}.${unavailableSentence}`
      : observed !== null
        ? `No published releases were observed for ${counted(observed, "observed curated project")}.`
        : "No published releases observed for the curated projects.";
  const accessibleDescription = releases.length
    ? `${metadata.description} ${releases.map((release) => `${truncateText(release.project, MAX_NAME_LENGTH)} ${truncateText(release.tag, MAX_NAME_LENGTH)} on ${release.publishedAt.slice(0, 10)}`).join("; ")}.${absenceSentence}${unavailableSentence}`
    : `${metadata.description} ${emptySentence}`;
  const ambient = releases.length === 0 ? undefined : standaloneCardMotion("releases", width, o.height, t,
    [releases.map((release) => [release.project, release.tag, release.publishedAt]), data.projectsObserved ?? null, data.projectsUnavailable ?? null],
    options, cardAmbientActive(data));
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += cardCompatibilityStyle(options) + (ambient?.compiled.style ?? "") + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += numeral(34, 48, 1, "LATEST RELEASES", t);
  out += sourceMarker(data.source, data.dataState, width - 34, 31, t);
  if (!releases.length) {
    if (unavailableCount > 0) {
      const allUnavailable = observed === 0;
      out += text(34, 88, allUnavailable ? "Release evidence unavailable" : "No published releases in observed projects", 13, t.muted, 550);
      out += text(34, 112, allUnavailable
        ? `${unavailableCount} of ${counted(total!, "curated project")} ${unavailableCount === 1 ? "was" : "were"} not observed`
        : `${unavailableCount} of ${counted(total!, "release lookup")} unavailable`, 11, t.muted, 500);
    } else {
      out += text(34, 92, "No published releases observed for the curated projects", 13, t.muted, 550);
    }
    const footer = [
      absentCount > 0 ? `${absentCount} OF ${counted(observed!, "OBSERVED PROJECT", false, "OBSERVED PROJECTS")} ${absentCount === 1 ? "HAS" : "HAVE"} NO PUBLISHED RELEASE` : null,
      unavailableCount > 0 ? `${unavailableCount} OF ${counted(total!, "RELEASE LOOKUP", false, "RELEASE LOOKUPS")} UNAVAILABLE` : null,
    ].filter((part): part is string => part !== null).join(" · ");
    if (footer) out += mono(34, o.height - 28, width < 560 ? truncateText(footer, 54) : footer, 9.5, t.muted, 550, "start", 0.08);
    return finishCardMotion(out + `</g>` + svgEnd(), ambient);
  }
  if (releases.length < valid.length) out += text(width - 34, 50, `${releases.length} of ${valid.length} shown`, 11, t.muted, 500, "end");
  releases.forEach((release, index) => {
    const y = 88 + index * 34;
    if (index > 0) out += `<line x1="34" y1="${y - 22}" x2="${width - 34}" y2="${y - 22}" stroke="${t.border}"/>`;
    out += mono(34, y, release.publishedAt.slice(0, 10), 10, t.muted, 500, "start", 0.04);
    // The project gets what it needs down to about half the row; the tag takes the rest.
    const room = width - 34 - 128 - 16;
    const nameStyle = { size: 13.5, weight: 700 };
    const tagStyle = { size: 11, mono: true, tracking: 0.04 };
    const tag = fitReleaseTag(release.tag, Math.max(room * 0.45, room - estimateTextWidth(release.project, nameStyle)), tagStyle);
    out += text(128, y, fitText(release.project, room - estimateTextWidth(tag, tagStyle), nameStyle), 13.5, t.text, 700);
    out += mono(width - 34, y, tag, 11, t.accent, 600, "end", 0.04);
  });
  if (ambient) out += ambient.fragment;
  const footer = [
    absentCount > 0 ? `${absentCount} OF ${counted(observed!, "OBSERVED PROJECT", false, "OBSERVED PROJECTS")} ${absentCount === 1 ? "HAS" : "HAVE"} NO PUBLISHED RELEASE` : null,
    unavailableCount > 0 ? `${unavailableCount} OF ${counted(total!, "RELEASE LOOKUP", false, "RELEASE LOOKUPS")} UNAVAILABLE` : null,
  ].filter((part): part is string => part !== null).join(" · ");
  if (footer) out += mono(34, o.height - 28, width < 560 ? truncateText(footer, 54) : footer, 9.5, t.muted, 550, "start", 0.08);
  return finishCardMotion(out + `</g>` + svgEnd(), ambient);
}

const DELIVERY_WINDOW_ORDER = [7, 30, 90, 365] as const;
const DELIVERY_COMPACT_BREAKPOINT = 760;
const DELIVERY_WIDE_HEIGHT = 400;
const DELIVERY_COMPACT_HEIGHT = 580;
/** Caller-supplied handles stay compact in the card title. */
const MAX_DELIVERY_LOGIN_LENGTH = 32;
/** Benchmark publisher names stay on one provenance line. */
const MAX_DELIVERY_PUBLISHER_LENGTH = 48;
/** Repository names stay readable in the accessible repository list. */
const MAX_DELIVERY_REPOSITORY_LENGTH = 40;
/** Population, cohort, caveat, and limitation prose stays bounded in the description. */
const MAX_DELIVERY_EVIDENCE_PROSE_LENGTH = 240;
/** The literal non-claim every delivery card prints, visibly and accessibly. */
const DELIVERY_NON_CLAIM = "ACTIVITY FLOW · NOT QUALITY OR IMPACT";

/** A validated count, or null when the signal is unknown, missing, or stale. */
function deliveryCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Exact integer counts; an unknown count is stated, never zeroed into a false reading. */
function deliveryCountLabel(value: unknown): string {
  const count = deliveryCount(value);
  return count === null ? "UNKNOWN" : formatNumber(count, false);
}

function deliverySpokenCount(value: unknown): string {
  const count = deliveryCount(value);
  return count === null ? "unknown" : formatNumber(count, false);
}

/** Merged pull requests per week with one decimal; unknown stays unknown. */
function deliveryRateLabel(value: unknown): string {
  const rate = deliveryCount(value);
  return rate === null ? "UNKNOWN" : rate.toFixed(1);
}

/**
 * Evidence ratios as one-decimal percentages. The 30-day integration balance may exceed
 * 100% — merges in a period are not necessarily drawn from openings in the same period —
 * so the value is never capped. A zero denominator in the evidence is null, never zero.
 */
function deliveryRatioLabel(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "UNAVAILABLE";
  return `${(value * 100).toFixed(1)}%`;
}

function deliverySpokenRatio(value: unknown): string {
  const label = deliveryRatioLabel(value);
  return label === "UNAVAILABLE" ? "unavailable" : label.toLowerCase();
}

/** The dated benchmark comparison; an unreadable multiple is stated, never zeroed. */
function deliveryMultipleLabel(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "UNAVAILABLE";
  return `${value.toFixed(1)}×`;
}

function deliverySpokenMultiple(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "an unavailable multiple of";
  return `${value.toFixed(1)} times`;
}

/** Open-work merge-weeks with two decimals; a zero 7-day merge rate is null upstream. */
function deliveryWeeksLabel(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "UNAVAILABLE";
  return value.toFixed(2);
}

function deliveryWindowFor(
  windows: readonly DeliveryCardWindow[] | undefined,
  days: number,
): DeliveryCardWindow | null {
  if (!Array.isArray(windows)) return null;
  return windows.find((window) => window?.days === days) ?? null;
}

function deliveryShortRange(window: DeliveryCardWindow | null): string | null {
  if (!window || !isValidIsoDate(window.from) || !isValidIsoDate(window.to)) return null;
  return `${window.from.slice(5)} → ${window.to.slice(5)}`;
}

/** Render scoped public pull-request flow evidence on the shared card chassis. */
export function renderDeliveryCard(data: DeliveryCardData, options?: RenderOptions): string {
  const seven = deliveryWindowFor(data.windows, 7);
  if (!seven) throw new Error("Delivery card requires a 7-day window");
  const normalizedWidth = dimension(options?.width, 860, MIN_WIDTH, MAX_WIDTH);
  const compact = normalizedWidth < DELIVERY_COMPACT_BREAKPOINT;
  const defaultHeight = compact ? DELIVERY_COMPACT_HEIGHT : DELIVERY_WIDE_HEIGHT;
  const login = truncateText(data.login, MAX_DELIVERY_LOGIN_LENGTH) || "unknown user";
  const o = optionsFor(
    { ...options, width: normalizedWidth },
    defaultHeight,
    `Delivery evidence for ${login}`,
    `Scoped public pull-request flow for ${login}; activity flow, not quality or impact.`,
    defaultHeight,
    defaultHeight + 160,
  );
  const t = o.theme;
  const width = o.width;
  const height = o.height;

  const rateLabel = deliveryRateLabel(seven.mergedPerWeek);
  const benchmark = data.benchmark;
  const multipleLabel = deliveryMultipleLabel(benchmark == null ? null : data.derived.benchmarkMultiple7);
  const conversionLabel = deliveryRatioLabel(data.derived.resolvedMergeConversion);
  const balanceLabel = deliveryRatioLabel(data.derived.integrationBalance30);
  const concentrationLabel = deliveryRatioLabel(data.derived.topTwoConcentration30);
  const weeksLabel = deliveryWeeksLabel(data.derived.wipMergeWeeks);
  const openLabel = deliveryCountLabel(data.lifetime.open);
  const wipValue = openLabel === "UNKNOWN" ? "UNKNOWN" : `${openLabel} OPEN`;
  const wipNote = weeksLabel === "UNAVAILABLE"
    ? ["merge-weeks unavailable"]
    : [`${weeksLabel} merge-weeks at 7d rate`, `${weeksLabel} merge-weeks`];

  const sevenRange = isValidIsoDate(seven.from) && isValidIsoDate(seven.to)
    ? `${truncateText(seven.from, MAX_WINDOW_LABEL_LENGTH)} → ${truncateText(seven.to, MAX_WINDOW_LABEL_LENGTH)}`
    : "DATES UNKNOWN";
  const repositories = Array.isArray(data.scope.repositories) ? data.scope.repositories : null;
  const scopeLabel = repositories === null
    ? "SCOPE UNKNOWN"
    : `${formatNumber(repositories.length, false)} CONFIGURED PUBLIC REPO${repositories.length === 1 ? "" : "S"}`;
  const queryCount = deliveryCount(data.source.queryCount);
  const provider = truncateText(String(data.source.provider ?? "").replaceAll("-", " ").toUpperCase(), 16) || "UNKNOWN SOURCE";
  const refreshed = /^\d{4}-\d{2}-\d{2}/.test(String(data.generatedAt ?? ""))
    ? String(data.generatedAt).slice(0, 10)
    : truncateText(data.generatedAt, MAX_WINDOW_LABEL_LENGTH) || "UNKNOWN";
  const benchmarkValue = typeof benchmark?.value === "number" && Number.isFinite(benchmark.value) && benchmark.value > 0
    ? String(benchmark.value)
    : "UNKNOWN";
  const benchmarkDate = /^\d{4}-\d{2}-\d{2}$/.test(String(benchmark?.publishedAt ?? ""))
    ? String(benchmark?.publishedAt)
    : "UNDATED";
  const publisher = truncateText(
    benchmark?.publisher ?? "",
    compact && width < 560 ? 20 : MAX_DELIVERY_PUBLISHER_LENGTH,
  ) || "UNKNOWN PUBLISHER";

  const accessibleDescription = deliveryAccessibleDescription(data, {
    login, rateLabel, sevenRange, scopeLabel, conversionLabel, balanceLabel,
    openLabel, weeksLabel, concentrationLabel, provider, refreshed, benchmarkValue, benchmarkDate,
  });
  let out = svgStart(width, height, t, o.title, o.description, accessibleDescription);
  out += cardMotionStyle(options?.motion) + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, height - 32, t);
  out += numeral(34, 48, 1, "DELIVERY EVIDENCE", t);
  out += mono(width - 34, 48, "PUBLIC GRAPHQL COUNTS", 10, t.muted, 500, "end", 0.1);
  out += `<line x1="34" y1="62" x2="${width - 34}" y2="62" stroke="${t.border}"/>`;

  out += mono(34, 88, "7-DAY MERGED RATE", 10, t.muted);
  out += text(34, 136, rateLabel, 44, t.accent, 800);
  out += text(34, 156, "PRS / WEEK", 12, t.text, 700);
  const pillLabel = benchmark == null ? "BENCHMARK UNAVAILABLE" : `${multipleLabel} DATED BENCHMARK`;
  const benchmarkLine = benchmark == null
    ? "BENCHMARK UNAVAILABLE · NO EXTERNAL REFERENCE"
    : `BENCHMARK ${publisher.toUpperCase()} · ${benchmarkValue}/WK · ${benchmarkDate}`;
  const pillWidth = Math.min(compact ? width - 68 : 300, 26 + Math.ceil([...pillLabel].length * 7.3));
  out += `<rect x="34" y="166" width="${pillWidth}" height="26" rx="13" fill="${t.track}" stroke="${t.border}"/>`;
  out += mono(34 + pillWidth / 2, 183, pillLabel, 11, t.chrome, 700, "middle", 0.06);
  if (compact) {
    out += mono(width - 34, 156, scopeLabel, 9.5, t.muted, 500, "end", 0.06);
    out += mono(width - 34, 183, sevenRange, 10, t.muted, 500, "end", 0.06);
  } else {
    out += mono(34, 208, sevenRange, 10, t.muted, 500, "start", 0.06);
    out += mono(34, 226, scopeLabel, 10, t.muted, 500, "start", 0.06);
  }

  const metricCells: ReadonlyArray<readonly [string, string, readonly string[]]> = [
    ["MERGE CONVERSION", conversionLabel, ["merged / closed"]],
    ["30D INTEGRATION", balanceLabel, ["merged / opened"]],
    ["OPEN WIP", wipValue, wipNote],
    ["TOP-2 FOCUS", concentrationLabel, ["share of 30d openings", "of 30d openings"]],
  ];
  if (compact) {
    const cardWidth = (width - 36 - 12) / 2;
    metricCells.forEach(([label, value, note], index) => {
      const x = 18 + (index % 2) * (cardWidth + 12);
      const y = 202 + Math.floor(index / 2) * 88;
      out += deliveryMetricCell(x, y, cardWidth, 80, label, value, note, t);
    });
    out += `<line x1="18" y1="384" x2="${width - 18}" y2="384" stroke="${t.border}"/>`;
    out += mono(34, 406, "PR FLOW · OPENED → MERGED · RATE / WEEK", 9.5, t.muted, 500, "start", 0.08);
    const columnWidth = (width - 68 - 12) / 2;
    DELIVERY_WINDOW_ORDER.forEach((days, index) => {
      const x = 34 + (index % 2) * (columnWidth + 12);
      const y = 424 + Math.floor(index / 2) * 38;
      out += deliveryWindowCell(x, y, days, deliveryWindowFor(data.windows, days), t);
    });
    out += deliveryLifetimeLine(504, data.lifetime, width - 68, t);
    out += mono(34, 522, benchmarkLine, 9.5, t.muted, 500, "start", 0.06);
    const footer = `${provider} · ${queryCount === null ? "QUERY COUNT UNKNOWN" : `${formatNumber(queryCount, false)} QUERIES`} · REFRESHED ${refreshed}`;
    out += mono(34, 540, footer, 9.5, t.muted, 500, "start", 0.04);
    out += mono(width / 2, 560, DELIVERY_NON_CLAIM, 9.5, t.warning, 700, "middle", 0.06);
  } else {
    const metricsX = 352;
    const metricsWidth = width - metricsX - 34;
    const columnWidth = (metricsWidth - 12) / 2;
    metricCells.forEach(([label, value, note], index) => {
      const x = metricsX + (index % 2) * (columnWidth + 12);
      const y = 80 + Math.floor(index / 2) * 92;
      out += deliveryMetricCell(x, y, columnWidth, 80, label, value, note, t);
    });
    out += `<line x1="34" y1="264" x2="${width - 34}" y2="264" stroke="${t.border}"/>`;
    out += mono(34, 286, "PR FLOW · OPENED → MERGED · RATE / WEEK", 9.5, t.muted, 500, "start", 0.08);
    const columnWidthWide = (width - 68) / 4;
    DELIVERY_WINDOW_ORDER.forEach((days, index) => {
      out += deliveryWindowCell(34 + index * columnWidthWide, 304, days, deliveryWindowFor(data.windows, days), t);
    });
    out += deliveryLifetimeLine(348, data.lifetime, width - 68, t);
    out += mono(34, 360, benchmarkLine, 9.5, t.muted, 500, "start", 0.06);
    const footer = `${provider} · ${queryCount === null ? "QUERY COUNT UNKNOWN" : `${formatNumber(queryCount, false)} QUERIES`} · REFRESHED ${refreshed}`;
    out += mono(34, height - 26, footer, 9.5, t.muted, 500, "start", 0.04);
    out += mono(width - 34, height - 26, DELIVERY_NON_CLAIM, 9.5, t.warning, 700, "end", 0.06);
  }
  return out + `</g>` + svgEnd();
}

/** Exact counts when they fit the row, otherwise fewer of them, then shortened ones: never half a word. */
function deliveryLifetimeLine(y: number, lifetime: DeliveryCardData["lifetime"], room: number, theme: SvgTheme): string {
  const line = (compactCounts: boolean, withDrafts: boolean) => {
    const label = (value: unknown) => {
      const count = deliveryCount(value);
      return count === null ? compactCounts ? "?" : "UNKNOWN" : formatNumber(count, compactCounts);
    };
    const drafts = withDrafts ? deliveryCount(lifetime.drafts) : null;
    return `LIFETIME ${label(lifetime.authored)} AUTHORED · ${label(lifetime.merged)} MERGED · ${label(lifetime.closed)} CLOSED · ${label(lifetime.open)} OPEN` +
      (drafts !== null && drafts > 0 ? ` · ${label(drafts)} DRAFTS` : "");
  };
  const none = [lifetime.authored, lifetime.merged, lifetime.closed, lifetime.open].every(value => deliveryCount(value) === null);
  const fits = (value: string) => estimateTextWidth(value, { size: 9.5, mono: true, tracking: 0.06 }) <= room;
  const shown = [line(false, true), line(false, false)].find(fits) ?? (none ? "LIFETIME COUNTS UNKNOWN" : line(true, false));
  return mono(34, y, shown, 9.5, theme.muted, 500, "start", fits(shown) ? 0.06 : 0);
}

function deliveryMetricCell(
  x: number,
  y: number,
  cellWidth: number,
  cellHeight: number,
  label: string,
  value: string,
  notes: readonly string[],
  theme: SvgTheme,
): string {
  const room = cellWidth - 14 - 6;
  const note = notes.find(wording => estimateTextWidth(wording, { size: 9.5, mono: true, tracking: 0.03 }) <= room) ?? notes.at(-1)!;
  let out = `<rect x="${x}" y="${y}" width="${cellWidth}" height="${cellHeight}" rx="10" fill="${theme.surface}" stroke="${theme.border}"/>`;
  out += mono(x + 14, y + 22, label, 9.5, theme.muted, 500, "start", 0.08);
  out += text(x + 14, y + 50, value, fitTextSize(value, room, [19, 16, 13], { weight: 760 }), theme.text, 760);
  out += mono(x + 14, y + 68, note, 9.5, theme.muted, 500, "start", 0.03);
  return out;
}

function deliveryWindowCell(
  x: number,
  y: number,
  days: number,
  window: DeliveryCardWindow | null,
  theme: SvgTheme,
): string {
  const opened = window ? deliveryCount(window.opened) : null;
  const merged = window ? deliveryCount(window.merged) : null;
  const rate = window ? deliveryCount(window.mergedPerWeek) : null;
  const range = deliveryShortRange(window);
  if (opened === null || merged === null || rate === null) {
    return mono(x, y, `${days}D · UNKNOWN`, 9.5, theme.muted, 500, "start", 0.08) +
      text(x, y + 18, "not observed", 12, theme.muted, 550);
  }
  return mono(x, y, range ? `${days}D · ${range}` : `${days}D`, 9.5, theme.muted, 500, "start", 0.08) +
    text(x, y + 18, `${formatNumber(opened, false)}→${formatNumber(merged, false)} · ${rate.toFixed(1)}/wk`, 12, theme.text, 650);
}

function deliveryAccessibleDescription(
  data: DeliveryCardData,
  readings: {
    readonly login: string;
    readonly rateLabel: string;
    readonly sevenRange: string;
    readonly scopeLabel: string;
    readonly conversionLabel: string;
    readonly balanceLabel: string;
    readonly openLabel: string;
    readonly weeksLabel: string;
    readonly concentrationLabel: string;
    readonly provider: string;
    readonly refreshed: string;
    readonly benchmarkValue: string;
    readonly benchmarkDate: string;
  },
): string {
  const rateSpoken = readings.rateLabel === "UNKNOWN" ? "an unknown rate of" : `${readings.rateLabel}`;
  const benchmark = data.benchmark;
  const label = truncateText(benchmark?.label ?? "", MAX_DELIVERY_EVIDENCE_PROSE_LENGTH) || "unknown reference";
  const population = truncateText(benchmark?.population ?? "", MAX_DELIVERY_EVIDENCE_PROSE_LENGTH) || "unknown population";
  const cohort = truncateText(benchmark?.cohort ?? "", MAX_DELIVERY_EVIDENCE_PROSE_LENGTH) || "unknown cohort";
  const caveats = Array.isArray(benchmark?.caveats) && benchmark.caveats.length > 0
    ? benchmark.caveats.map((caveat) => truncateText(caveat, MAX_DELIVERY_EVIDENCE_PROSE_LENGTH)).join(" ")
    : "No caveats recorded.";
  const limitations = Array.isArray(data.limitations) && data.limitations.length > 0
    ? data.limitations.map((limitation) => truncateText(limitation, MAX_DELIVERY_EVIDENCE_PROSE_LENGTH)).join(" ")
    : "No limitations recorded.";
  const repositories = Array.isArray(data.scope.repositories) ? data.scope.repositories : null;
  const repositoryList = repositories === null
    ? "unknown scope"
    : repositories.length === 0
      ? "no configured repositories"
      : repositories.map((repository) => truncateText(repository, MAX_DELIVERY_REPOSITORY_LENGTH)).join(", ");
  const windowReadings = DELIVERY_WINDOW_ORDER.map((days) => {
    const window = deliveryWindowFor(data.windows, days);
    const opened = window ? deliverySpokenCount(window.opened) : "unknown";
    const merged = window ? deliverySpokenCount(window.merged) : "unknown";
    return `${days}-day ${opened} opened and ${merged} merged`;
  }).join("; ");
  const drafts = deliveryCount(data.lifetime.drafts);
  const sourceUrl = truncateText(benchmark?.sourceUrl ?? "", MAX_DELIVERY_EVIDENCE_PROSE_LENGTH);
  const comparison = benchmark == null
    ? "No external benchmark is configured; the comparison is unavailable. "
    : `${deliverySpokenMultiple(data.derived.benchmarkMultiple7)} the dated ${label} reference of ` +
      `${readings.benchmarkValue} merged pull requests per engineer-week, published ${readings.benchmarkDate}. ` +
      `Population: ${population} Cohort: ${cohort} Benchmark source: ${sourceUrl || "not recorded"}. Caveats: ${caveats} `;
  return `${rateSpoken} merged pull requests per week during ${readings.sevenRange}. ` +
    comparison +
    `Resolved merge conversion ${deliverySpokenRatio(data.derived.resolvedMergeConversion)}; ` +
    `30-day integration balance ${deliverySpokenRatio(data.derived.integrationBalance30)}; ` +
    `open work in progress ${deliverySpokenCount(data.lifetime.open)}` +
    `${readings.weeksLabel === "UNAVAILABLE" ? " with unavailable merge-weeks" : ` at ${readings.weeksLabel} merge-weeks`}; ` +
    `top-two repository concentration ${deliverySpokenRatio(data.derived.topTwoConcentration30)}; ` +
    `top-six repository concentration ${deliverySpokenRatio(data.derived.topSixConcentration30)}; ` +
    `lifetime ${deliverySpokenCount(data.lifetime.authored)} authored, ` +
    `${deliverySpokenCount(data.lifetime.merged)} merged, ` +
    `${deliverySpokenCount(data.lifetime.closed)} closed, ` +
    `${deliverySpokenCount(data.lifetime.open)} open` +
    `${drafts !== null && drafts > 0 ? `, including ${formatNumber(drafts, false)} drafts` : ""}; ` +
    `${windowReadings}. ` +
    `Scope: ${readings.scopeLabel.toLowerCase()} for ${readings.login}: ${repositoryList}. ` +
    `Source: ${readings.provider} aggregate pull-request search counts, refreshed ${readings.refreshed}; ` +
    `as of ${truncateText(data.asOf, MAX_WINDOW_LABEL_LENGTH) || "an unknown date"}. ` +
    `Limitations: ${limitations} ` +
    `Pull-request flow is activity flow, not quality or impact.`;
}

const PULSE_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
/** Six rows like the releases card; anything beyond prints as an "N of M shown" line. */
const PULSE_MAX_ROWS = 6;

function pulseStateLabel(state: PulseProbeState): string {
  return { up: "Up", down: "Down", unknown: "Unknown", stale: "Stale" }[state];
}

function pulseStateColor(state: PulseProbeState, theme: SvgTheme): string {
  if (state === "up") return theme.positive;
  if (state === "down") return theme.negative;
  if (state === "stale") return theme.warning;
  return theme.muted;
}

function pulseTimestampValue(value: unknown): number | null {
  if (typeof value !== "string" || !PULSE_TIMESTAMP_PATTERN.test(value)) return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  // Date.parse normalizes impossible calendar dates; do not present those as evidence.
  return new Date(milliseconds).toISOString().slice(0, 19) === value.slice(0, 19)
    ? milliseconds : null;
}

function pulseTimestampLabel(value: unknown): string {
  if (typeof value !== "string" || pulseTimestampValue(value) === null) return "an unknown time";
  return `${value.slice(0, 10)} ${value.slice(11, 16)} UTC`;
}

function pulseCheckedLabel(checkedAt: unknown): string {
  if (typeof checkedAt !== "string" || pulseTimestampValue(checkedAt) === null) {
    return "check time unavailable";
  }
  return `checked ${checkedAt.slice(0, 10)} ${checkedAt.slice(11, 16)} UTC`;
}

/**
 * Render the compact operator-reviewed public-pulse panel.
 *
 * One row per selected project: the catalogue name (or an explicit unmapped label), the probe
 * state in words, and the sampled fraction with its denominator always printed. The fraction
 * is never relabelled as time-weighted uptime, and CI health never enters this card, so the
 * two availability claims cannot merge into one score. An expired capsule renders an expired
 * panel instead of probe data.
 */
export function renderPulseCard(data: PulseCardData, options: PulseRenderOptions): string {
  const nowMs = options?.nowMs;
  const generatedAt = pulseTimestampValue(data.generatedAt);
  const expiresAt = pulseTimestampValue(data.expiresAt);
  const validBounds = Number.isSafeInteger(nowMs) && nowMs >= 0 && nowMs <= 8_640_000_000_000_000
    && generatedAt !== null && expiresAt !== null && expiresAt > generatedAt && generatedAt <= nowMs;
  const status = !validBounds ? "unavailable"
    : data.status === "expired" || nowMs >= expiresAt! ? "expired"
    : data.status === "live" ? "live" : "unavailable";
  const validStates: readonly PulseProbeState[] = ["up", "down", "unknown", "stale"];
  const rows = status === "live"
    ? data.projects.filter((row) => String(row.id ?? "").trim() && validStates.includes(row.state))
    : [];
  const shown = rows.slice(0, PULSE_MAX_ROWS);
  const totalRows = status === "live" ? data.projects.length : 0;
  const unmapped = Number.isFinite(data.unmappedCount)
    ? Math.max(0, Math.trunc(data.unmappedCount as number)) : 0;
  const rowsHeight = Math.max(162, 96 + shown.length * 44 + 34);
  const o = optionsFor(options, rowsHeight, "Public pulse",
    "Operator-reviewed Pulseboard probe capsule. Sampled checks, not time-weighted uptime; CI health is shown separately.",
    rowsHeight, 420);
  const t = o.theme; const width = o.width;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const windowLabel = isValidIsoDate(data.windowStart) && isValidIsoDate(data.windowEnd)
    ? `${data.windowStart} → ${data.windowEnd}` : null;
  const rowSentence = (row: PulseProjectRow): string => {
    const name = truncateText(String(row.displayName ?? "").trim() || "Unmapped project", 25);
    const good = Math.trunc(finite(row.sampledGood));
    const total = Math.trunc(finite(row.sampledTotal));
    return `${name} (${truncateText(String(row.id), 30)}): ${pulseStateLabel(row.state)}, ` +
      `${good}/${total} sampled checks, ${pulseCheckedLabel(row.checkedAt)}${total <= 0 ? ", no samples observed" : ""}.`;
  };
  const accessibleDescription = status === "unavailable"
    ? `${metadata.description} Capsule time bounds or rendering time are unavailable. Probe states are not live evidence.`
    : status === "expired"
    ? `${metadata.description} Capsule generated ${pulseTimestampLabel(data.generatedAt)}; ` +
      `expired at ${pulseTimestampLabel(data.expiresAt)}. Probe states are not live evidence.`
    : `${metadata.description} Observed window ${windowLabel ?? "unavailable"}. ` +
      `Generated ${pulseTimestampLabel(data.generatedAt)}; expires ${pulseTimestampLabel(data.expiresAt)}. ` +
      `${shown.map(rowSentence).join(" ")}` +
      `${totalRows > shown.length ? ` ${shown.length} of ${totalRows} selected projects shown.` : ""}` +
      `${unmapped > 0 ? ` ${unmapped} of ${totalRows} selected projects have no catalogue mapping.` : ""}`;
  let out = svgStart(width, o.height, t, metadata.title, metadata.description, accessibleDescription);
  out += cardMotionStyle(options?.motion) + `<g class="card-enter">`;
  out += panel(16, 16, width - 32, o.height - 32, t);
  out += numeral(34, 48, 1, "PUBLIC PULSE", t);
  out += sourceMarker(data.source, data.dataState, width - 34, 31, t);
  if (windowLabel) out += mono(width - 34, 64, windowLabel, 10, t.muted, 500, "end", 0.04);
  if (status !== "live") {
    out += text(34, 100, status === "expired" ? "Pulse capsule expired" : "Pulse capsule unavailable", 16, t.muted, 700);
    const why = status === "expired" ? `Expired ${pulseTimestampLabel(data.expiresAt)}` : "Time bounds unavailable";
    const whole = `${why}; probe states are not live evidence.`;
    // The warning is the sentence's second half, so a narrow card takes two lines instead of cutting it.
    (estimateTextWidth(whole, { size: 12 }) <= width - 68 ? [whole] : [`${why}.`, "Probe states are not live evidence."])
      .forEach((line, index) => { out += text(34, 122 + index * 17, line, 12, t.muted); });
    return out + `</g>` + svgEnd();
  }
  if (!shown.length) {
    out += text(34, 100, "No probe rows to display", 13, t.muted, 550);
    return out + `</g>` + svgEnd();
  }
  if (totalRows > shown.length) out += text(width - 34, 82, `${shown.length} of ${totalRows} shown`, 11, t.muted, 500, "end");
  shown.forEach((row, index) => {
    const y = 100 + index * 44;
    if (index > 0) out += `<line x1="34" y1="${y - 26}" x2="${width - 34}" y2="${y - 26}" stroke="${t.border}"/>`;
    const name = String(row.displayName ?? "").trim() || "Unmapped project";
    const good = Math.trunc(finite(row.sampledGood));
    const total = Math.trunc(finite(row.sampledTotal));
    const sampled = `${good}/${total} sampled`;
    const nameRoom = width - 68 - 12 - estimateTextWidth(sampled, { size: 11, mono: true, tracking: 0.04 });
    out += text(34, y, fitText(name, nameRoom, { size: 13.5, weight: 700 }), 13.5, t.text, 700);
    out += mono(width - 34, y, sampled, 11, t.muted, 600, "end", 0.04);
    out += `<rect x="34" y="${y + 8}" width="8" height="8" fill="${pulseStateColor(row.state, t)}"/>`;
    // The state and the time of the check are the reading; the identifier between them gives way.
    const detailStyle = { size: 9.5, mono: true, tracking: 0.08 };
    const before = `${pulseStateLabel(row.state)} · `;
    const checked = ` · ${pulseCheckedLabel(row.checkedAt)}`;
    const idRoom = (after: string) => width - 34 - 48 - estimateTextWidth(before + after, detailStyle);
    // Never without the identifier: two unmapped projects have nothing else to tell them apart. The
    // count above already reads `0/0 sampled`, so a narrow row leaves the sentence about it out.
    const noSamples = total <= 0 && idRoom(`${checked} · no samples observed`) >= Math.min(90, estimateTextWidth(String(row.id), detailStyle));
    const after = noSamples ? `${checked} · no samples observed` : checked;
    const detail = before + isolated(fitText(row.id, idRoom(after), detailStyle)) + after;
    out += mono(48, y + 15, detail, 9.5, t.muted, 550, "start", 0.08);
  });
  const notUptime = "SAMPLED CHECKS ARE NOT UPTIME", separate = "CI SHOWN SEPARATELY";
  const unmappedNote = unmapped > 0 ? `${unmapped} UNMAPPED · ` : "";
  const footer = [`${unmappedNote}${notUptime} · ${separate}`, `${unmappedNote}${notUptime}`]
    .find(label => estimateTextWidth(label, { size: 9.5, mono: true, tracking: 0.08 }) <= width - 68) ?? notUptime;
  out += mono(34, o.height - 26, footer, 9.5, t.muted, 550, "start", 0.08);
  return out + `</g>` + svgEnd();
}

/** Room for the longest mix label, `Pull requests`, and a gap before its bar. */
const ATLAS_MIX_LABEL = 84;

/** Render the compact, source-labelled CommitAtlas overview card. */
export function renderAtlasCard(data: AtlasCardData, options?: RenderOptions): string {
  const normalizedWidth = dimension(options?.width, 860, MIN_WIDTH, MAX_WIDTH);
  const narrow = normalizedWidth < 620;
  const defaultHeight = narrow ? 608 : 380;
  const o = optionsFor(
    { ...options, width: options?.width ?? 860 },
    defaultHeight,
    "CommitAtlas developer atlas",
    "A source-labelled overview of public GitHub contribution rhythm, activity, collaboration, languages, and project health.",
    defaultHeight,
    narrow ? 640 : 460,
  );
  const t = o.theme;
  const width = o.width;
  const height = o.height;
  const days = displayCalendarDays(data.activity);
  const calendar = calendarReading(days);
  const heatmapTop = narrow ? 191 : 154;
  const heatmapLeft = 24;
  const heatmapWidth = narrow ? width - 48 : Math.floor(width * .61) - 34;
  const grid = calendarGrid(days);
  const columns = grid.columns;
  const columnGap = 2;
  const cell = Math.max(2, Math.min(7, Math.floor((heatmapWidth - Math.max(0, columns - 1) * columnGap) / columns)));
  const heatmapActualWidth = columns * cell + Math.max(0, columns - 1) * columnGap;
  const canMove = densityCardMotionEnabled(data, days);
  const atlasMotionTarget = motionTargetFor(options);
  const ambient = densityMotion({ kind: "atlas", namespace: calendarNamespace("atlas", days, width, t, options), backend: atlasMotionTarget.backend, target: atlasMotionTarget.target, columns, pitch: cell + columnGap, left: heatmapLeft, top: heatmapTop, height: 7 * (cell + 2) - 2, width: heatmapActualWidth, frameWidth: width, ink: t.chrome }, options?.motion === "ambient" && canMove);
  const effectiveState = effectiveDataState(data.source, data.dataState);
  const sourceLabel = effectiveState === "synthetic-demo" ? "SYNTHETIC PREVIEW"
    : effectiveState === "partial" ? "PARTIAL SNAPSHOT"
      : effectiveState === "stale" ? "STALE SNAPSHOT"
        : effectiveState === "unavailable" ? "DATA UNAVAILABLE"
          : data.source === "public-profile" ? "PUBLIC PROFILE VIEW"
            : data.source === "public-github" ? "PUBLIC GITHUB" : "SOURCE UNKNOWN";
  const breakdownQualifier = data.breakdownBasis === "public-profile-percentages"
    ? "Public profile activity percentage mix from calendar-year views, not scoped to this contribution window"
    : "Breakdown";
  const currentStreakOpen = data.streakBoundary?.current === "open";
  // Window boundaries, the rhythm level, and the window length come from the caller, so bound and
  // clamp them here rather than trusting the adapter that normally supplies them.
  // truncateText keeps a bad string. A window label is a date only when it is a real calendar day.
  const windowFromKnown = isValidIsoDate(data.window.from);
  const windowToKnown = isValidIsoDate(data.window.to);
  const windowFrom = windowFromKnown ? truncateText(data.window.from, MAX_WINDOW_LABEL_LENGTH) : "unavailable";
  const windowTo = windowToKnown ? truncateText(data.window.to, MAX_WINDOW_LABEL_LENGTH) : "unavailable";
  // formatNumber maps a missing length to 0. The header and the description share this gate.
  const windowDaysKnown = Number.isFinite(data.window.days);
  const windowDays = windowDaysKnown ? formatNumber(data.window.days, false) : "";
  const windowSpan = windowDaysKnown ? counted(data.window.days, "day") : "an unavailable window";
  const windowHeader = windowDaysKnown
    ? windowFromKnown && windowToKnown ? `OBSERVED HISTORY · ${windowDays}D` : "OBSERVED HISTORY · dates unavailable"
    : windowToKnown ? `unavailable · ${windowTo}` : "unavailable";
  // The name shares its row with the source label, and the login with the observed window.
  const headerRoom = (label: string, weight: number) => width - 22 - 56 - 14 - estimateTextWidth(label, { size: 9, weight });
  const fullName = truncateText(data.profile.name || data.profile.login || "GitHub user", MAX_NAME_LENGTH);
  const nameSize = fitTextSize(fullName, headerRoom(sourceLabel, 700), [18, 16, 14], { weight: 760 });
  const name = fitText(fullName, headerRoom(sourceLabel, 700), { size: nameSize, weight: 760 });
  const login = fitText(String(data.profile.login ?? "").replace(/^@/, ""), headerRoom(windowHeader, 550) - 11, { size: 10, weight: 550 });
  const rhythmLevel = truncateText(data.rhythm.level, MAX_RHYTHM_LEVEL_LENGTH);
  const currentStreakThrough = isValidIsoDate(data.currentStreakThrough) ? data.currentStreakThrough : null;
  const currentStreakLabel = currentStreakThrough && currentStreakThrough !== data.window.to
    ? `Streak to ${currentStreakThrough.slice(5)}`
    : "Current streak";
  const contributionText = Number.isFinite(data.total)
    ? counted(data.total, "contribution")
    : "Total unavailable";
  const activeDayText = Number.isFinite(data.activeDays)
    ? counted(data.activeDays, "active day")
    : "Active days unavailable";
  const densityText = Number.isFinite(data.density)
    ? `${finite(data.density).toFixed(1).replace(/\.0$/, "")}% density`
    : "density unavailable";
  const currentStreakText = Number.isFinite(data.currentStreak)
    ? `${currentStreakOpen ? "at least " : ""}${formatNumber(data.currentStreak, false)} day current streak${currentStreakThrough ? ` through ${currentStreakThrough}` : ""}`
    : "current streak unavailable";
  const longestStreakText = Number.isFinite(data.longestStreak)
    ? `${formatNumber(data.longestStreak, false)} day longest streak in the observed history`
    : "longest streak unavailable";
  const calendarSummary = calendar.total === null ? "Calendar summary unavailable" : `${counted(calendar.total, "contribution")}, ${counted(calendar.active!, "active day")}, ${calendar.density!.toFixed(1)}% active-day density, ${calendar.average!.toFixed(1)} average per observed day, peak ${formatNumber(calendar.peak!.count, false)} on ${calendar.peak!.date}`;
  const contributionType = (value: number, noun: string) => data.breakdownBasis === "exact-counts" && Number.isFinite(value)
    ? counted(value, noun, true)
    : `${atlasBreakdownValue(value, data.breakdownBasis)} ${noun}s`;
  const accessibleDescription = `${o.description} Observed history ${windowFrom} to ${windowTo}: ${contributionText} across ${windowSpan}; ${activeDayText}; ${densityText}; ${currentStreakText} and ${longestStreakText}. Earlier streak history is not observed. ${breakdownQualifier}: ${contributionType(data.breakdown.commits, "commit")}, ${contributionType(data.breakdown.pullRequests, "pull request")}, ${contributionType(data.breakdown.reviews, "review")}, and ${contributionType(data.breakdown.issues, "issue")}. Rhythm is a CommitAtlas consistency score, not a GitHub rank. Displayed calendar ${calendar.from} to ${calendar.to}, ${counted(calendar.observed, "observed day")}, at most the latest 365 calendar days: ${calendarSummary}. ${CONTRIBUTION_DENSITY_DESCRIPTION} Contributions by month, with exact day=count readings: ${calendar.compactDescription || "unavailable"}`;
  const metadata = sourceMetadata(data.source, data.dataState, o.title, o.description);
  const stateLead = sourceDescriptionLead(effectiveState);
  const accessibleWithState = stateLead ? `${stateLead} ${accessibleDescription}` : accessibleDescription;
  let out = svgStart(width, height, t, metadata.title, metadata.description, accessibleWithState);
  out += (options?.motion === "ambient" || !canMove ? "" : atlasMotionStyle(options?.motion)) + ambient.compiled.style;
  out += `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="17" stroke="${t.border}"/>`;
  out += `<g class="atlas-enter"><circle cx="30" cy="32" r="16" fill="${t.accent}"/>`;
  out += text(30, 38, (textClusters(name)[0] ?? "?").toUpperCase(), 16, t.background, 800, "middle");
  out += text(56, 29, name, nameSize, t.text, 760) + text(56, 47, `@${login}`, 10, t.muted, 550);
  const sourceColor = effectiveState === "synthetic-demo" || effectiveState === "partial" || effectiveState === "stale"
    ? t.warning
    : effectiveState === "unavailable"
      ? t.muted
      : data.source === "public-github" || data.source === "public-profile" ? t.positive : t.muted;
  out += text(width - 22, 28, sourceLabel, 9, sourceColor, 700, "end");
  out += text(width - 22, 45, windowHeader, 9, t.muted, 550, "end");
  out += `</g><line x1="22" y1="62" x2="${width - 22}" y2="62" stroke="${t.border}"/>`;

  // Same rule as the streak totals and project tallies: a non-finite headline is unavailable.
  // The label already names the stat, so the value stays the shared word rather than a new metric.
  // A real zero still renders as zero.
  const metricValues = [
    ["Contributions", Number.isFinite(data.total) ? formatNumber(data.total) : "unavailable"],
    ["Active days", Number.isFinite(data.activeDays) ? formatNumber(data.activeDays, false) : "unavailable"],
    ["Density", Number.isFinite(data.density) ? `${finite(data.density).toFixed(1).replace(/\.0$/, "")}%` : "unavailable"],
    ["Average / day", Number.isFinite(data.averagePerDay) ? finite(data.averagePerDay).toFixed(1) : "unavailable"],
    [currentStreakLabel, Number.isFinite(data.currentStreak) ? `${formatNumber(data.currentStreak, false)}${currentStreakOpen ? "+" : ""}d` : "unavailable"],
    ["Longest in history", Number.isFinite(data.longestStreak) ? `${formatNumber(data.longestStreak, false)}d` : "unavailable"],
  ] as const;
  if (narrow) {
    const metricWidth = (width - 44) / 3;
    metricValues.forEach(([label, value], index) => {
      out += `<g class="atlas-enter atlas-delay">${atlasMetric(22 + (index % 3) * metricWidth, index < 3 ? 91 : 135, label, value, t)}</g>`;
    });
    out += `<line x1="22" y1="160" x2="${width - 22}" y2="160" stroke="${t.border}"/>`;
  } else {
    const metricWidth = (width - 44) / metricValues.length;
    metricValues.forEach(([label, value], index) => {
      out += `<g class="atlas-enter atlas-delay">${atlasMetric(22 + index * metricWidth, 94, label, value, t)}</g>`;
    });
    out += `<line x1="22" y1="122" x2="${width - 22}" y2="122" stroke="${t.border}"/>`;
  }

  out += numeral(heatmapLeft, heatmapTop - 14, 1, "CONTRIBUTION CALENDAR", t, 9);
  const peakLabel = calendar.peak ? `${formatNumber(calendar.peak.count, false)} PEAK` : "peak unavailable";
  out += mono(heatmapLeft + heatmapWidth, heatmapTop - 14, peakLabel, 8.5, t.muted, 500, "end", 0.1);
  out += `<g aria-hidden="true">${renderContributionCells(grid.cells.map(({ day, column, row }) => ({ date: day.date, count: day.count, x: heatmapLeft + column * (cell + columnGap), y: heatmapTop + row * (cell + 2) })), cell, t, "atlas-cell")}</g>`;
  out += ambient.fragment;
  const heatmapBottom = heatmapTop + 7 * (cell + 2);
  out += mono(heatmapLeft, heatmapBottom + 11, calendar.from, 8, t.muted, 500, "start", 0.08);
  out += mono(heatmapLeft + heatmapWidth, heatmapBottom + 11, calendar.to, 8, t.muted, 500, "end", 0.08);
  const compactCalendarSummary = calendar.total === null ? "Calendar summary unavailable" : `${formatNumber(calendar.total)} total · ${calendar.active} active · ${calendar.density!.toFixed(1)}% · ${calendar.average! < 1_000 ? calendar.average!.toFixed(1) : formatNumber(calendar.average!)} / day`;
  out += mono(heatmapLeft, heatmapBottom + 25, compactCalendarSummary, 8, t.muted, 500, "start", 0);
  out += densityKey(heatmapLeft, heatmapBottom + 35, heatmapWidth, t);

  const breakdownX = narrow ? 24 : Math.floor(width * .64);
  const breakdownY = narrow ? 322 : 144;
  const breakdownWidth = width - breakdownX - 24;
  // One ink for all four rows. The bar's LENGTH is the variable, so its colour is free to stay
  // constant — and holding it constant is what stops this panel handing the reader a second,
  // contradictory colour vocabulary next to the density grid.
  const breakdown = [
    ["Commits", data.breakdown.commits],
    ["Pull requests", data.breakdown.pullRequests],
    ["Reviews", data.breakdown.reviews],
    ["Issues", data.breakdown.issues],
  ] as const;
  const breakdownMax = Math.max(1, ...breakdown.map(([, value]) => finite(value)));
  const mixTitle = data.breakdownBasis === "public-profile-percentages" ? "PROFILE MIX · NOT WINDOW-SCOPED" : "CONTRIBUTION MIX";
  out += estimateTextWidth(`02 // ${mixTitle}`, { size: 9, mono: true, tracking: 0.13 }) <= breakdownWidth
    ? numeral(breakdownX, breakdownY, 2, mixTitle, t, 9)
    : mono(breakdownX, breakdownY, `02 // ${mixTitle}`, 8.5, t.chrome, 500, "start", 0);
  breakdown.forEach(([label, value], index) => {
    const y = breakdownY + 18 + index * 24;
    const trackWidth = Math.max(1, breakdownWidth - ATLAS_MIX_LABEL - 28);
    // A missing value keeps the track and skips the bar. A real zero still draws the 2px stub.
    const valueKnown = Number.isFinite(value);
    const barWidth = valueKnown ? Math.max(2, trackWidth * (finite(value) / breakdownMax)) : 0;
    out += mono(breakdownX, y + 8, label, 8.5, t.muted, 500, "start", 0.08);
    out += `<rect x="${breakdownX + ATLAS_MIX_LABEL}" y="${y + 1}" width="${trackWidth}" height="6" fill="${t.track}"/>`;
    if (valueKnown) out += `<rect class="atlas-bar" x="${breakdownX + ATLAS_MIX_LABEL}" y="${y + 1}" width="${barWidth.toFixed(2)}" height="6" fill="${t.mixInk}"/>`;
    out += mono(width - 24, y + 8, atlasBreakdownValue(value, data.breakdownBasis), 9, t.text, 600, "end", 0.04);
  });

  const footerTop = narrow ? 440 : 282;
  out += `<line x1="22" y1="${footerTop - 12}" x2="${width - 22}" y2="${footerTop - 12}" stroke="${t.border}"/>`;
  const trendX = 24;
  const trendWidth = narrow ? Math.floor((width - 60) * .58) : Math.floor(width * .34);
  const trendBaseline = footerTop + 48;
  // Bound the strip the way renderRhythmCard does: keep the most recent buckets, drop the rest.
  const trendBuckets = data.trend.buckets.slice(-MAX_ATLAS_TREND_BUCKETS);
  const trendMax = Math.max(1, ...trendBuckets.map((value) => finite(value)));
  out += text(trendX, footerTop + 2, "RECENT MOMENTUM", 10, t.muted, 700);
  out += text(trendX, footerTop + 18, atlasTrendLabel(data), 9, t.text, 550);
  const trendGap = 3;
  const trendBarWidth = Math.max(3, (trendWidth - Math.max(0, trendBuckets.length - 1) * trendGap) / Math.max(1, trendBuckets.length));
  trendBuckets.forEach((value, index) => {
    // A missing bucket is not a measured stub. A real zero keeps the 2px bar.
    if (!Number.isFinite(value)) return;
    const barHeight = Math.max(2, 22 * (finite(value) / trendMax));
    out += `<rect class="atlas-bar" x="${(trendX + index * (trendBarWidth + trendGap)).toFixed(2)}" y="${(trendBaseline - barHeight).toFixed(2)}" width="${trendBarWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" rx="2" fill="${t.accent}"/>`;
  });

  const rhythmX = narrow ? trendX + trendWidth + 22 : Math.floor(width * .40);
  // finite() maps a missing score to 0. The rhythm card already says unavailable; this footer must agree.
  // A finite negative still clamps to 0. Values above 100 stay unclamped, as this footer already did.
  const rhythmScoreKnown = Number.isFinite(data.rhythm.score);
  out += text(rhythmX, footerTop + 2, "RHYTHM", 10, t.muted, 700);
  out += text(rhythmX, footerTop + 27, rhythmScoreKnown ? `${Math.round(finite(data.rhythm.score))}/100` : "unavailable", rhythmScoreKnown ? 23 : 12, t.text, rhythmScoreKnown ? 780 : 700);
  // The band is a function of the score, so it is withheld with it, as the evidence record withholds its band.
  const rhythmBand = rhythmScoreKnown ? rhythmLevel.toUpperCase() : "UNAVAILABLE";
  out += mono(rhythmX, footerTop + 43, rhythmBand, 7.5, t.muted, 600, "start", 0.08);
  out += mono(rhythmX, footerTop + 54, "PERSONAL CONSISTENCY", 7.5, t.muted, 600, "start", 0.08);

  const detailX = narrow ? 24 : Math.floor(width * .60);
  const detailY = narrow ? footerTop + 78 : footerTop;
  const languages = (data.languages ?? []).slice(0, 3);
  const languageLines = Array.from({ length: 24 }, (_, step) => 160 - step * 5).map(room => languages.map((language) => {
    const name = fitText(truncateText(language.name ?? language.language ?? "Other", 40), room, { size: 9, weight: 550 });
    const share = Number.isFinite(language.percentage) ? `${finite(language.percentage).toFixed(0)}%` : "unavailable";
    return `${name} ${share}`;
  }).join(" · "));
  const languageLine = languageLines.find(line => estimateTextWidth(line, { size: 9, weight: 550 }) <= width - 22 - detailX) ?? languageLines.at(-1)!;
  out += text(detailX, detailY + 2, "PORTFOLIO SIGNALS", 10, t.muted, 700);
  out += languages.length > 0
    ? text(detailX, detailY + 21, languageLine, 9, t.text, 550)
    : text(detailX, detailY + 21, data.languages && effectiveState !== "unavailable" ? "No languages observed" : "Languages unavailable", 9, t.muted, 550);
  const repositorySignal = Number.isFinite(data.profile.repositories)
    ? counted(data.profile.repositories as number, "repo")
    : "repos unavailable";
  const followerSignal = Number.isFinite(data.profile.followers)
    ? counted(data.profile.followers as number, "follower", true)
    : "followers unavailable";
  const profileSignal = `${repositorySignal} · ${followerSignal}${Number.isFinite(data.profile.stars) ? ` · ${counted(data.profile.stars as number, "star", true)}` : " · stars unavailable"}`;
  out += text(detailX, detailY + 37, profileSignal, 9, t.text, 550);
  const projectCounts = data.projects;
  // A non-finite or negative count is an unknown project signal. Never render it as a real tally,
  // and never let `NaN`/`Infinity` reach visible text. Negative has to be rejected here rather than
  // left to `finite()`: that clamps to zero, so `attention: -1` would otherwise print a confident
  // `0 attention` in the muted healthy style — corrupt input presented as a clean signal, which is
  // exactly what the never-show-an-unknown-as-healthy rule forbids.
  const projectCountsKnown = projectCounts
    ? [projectCounts.total, projectCounts.passing, projectCounts.attention, projectCounts.unavailable]
      .every((count) => Number.isFinite(count) && (count as number) >= 0)
    : false;
  out += !projectCounts
    ? text(detailX, detailY + 53, "Project health not configured", 9, t.muted, 550)
    : projectCountsKnown
      ? text(detailX, detailY + 53, `${finite(projectCounts.passing)}/${finite(projectCounts.total)} CI passing · ${finite(projectCounts.attention)} attention · ${finite(projectCounts.unavailable)} unavailable`, 9, finite(projectCounts.attention) > 0 ? t.warning : t.muted, 550)
      : text(detailX, detailY + 53, "Project health unavailable", 9, t.muted, 550);
  // pulseTimestampValue rejects a non-timestamp and an impossible calendar day. Do not print the raw string.
  const generatedLabel = pulseTimestampValue(data.generatedAt) !== null ? truncateText(data.generatedAt, 25) : "unavailable";
  out += text(width - 22, height - 10, `Generated ${generatedLabel} · longest streak is history-bounded · rhythm is not a GitHub rank`, 8, t.muted, 500, "end");
  return finishDensityCard(out + svgEnd(), ambient);
}

export const renderProfile = renderProfileCard;
export const renderStreak = renderStreakCard;
export const renderActivity = renderActivityCard;
export const renderLanguages = renderLanguagesCard;
export const renderProjectSignalBoard = renderProjectBoard;
export const renderDelivery = renderDeliveryCard;
export const renderContributionBreakdown = renderContributionBreakdownCard;
export const renderRhythm = renderRhythmCard;
export const renderAtlas = renderAtlasCard;


/** Inspect the renderer's compiler and compatibility motion grammars, not browser playback.
 * Unknown motion fails closed so a future renderer change must update its receipt contract too.
 * No SVG bytes are changed, and multiple matching classes on one node count as one target.
 */
export function measureCardMotion(output: string, kind: string): {
  readonly bytes: number; readonly animatedElements: number; readonly loopingGroups: number;
} {
  if (!["atlas", "profile", "streak", "activity", "breakdown", "rhythm", "languages", "projects", "cadence", "releases"].includes(kind)) {
    throw new Error("Unknown card motion contract");
  }
  const document = parseSceneXml(output);
  if (document.root.name !== "svg") throw new Error("Card motion contract requires SVG");
  if (document.nodes.some(node => /(?:animation|transition)/iu.test(node.attrs.style ?? ""))) throw new Error("Unsupported card motion contract or stylesheet");
  const density = measureDensityMotion(document, kind);
  if (density && density.counters.animatedElements > 0) return {
    bytes: new TextEncoder().encode(output).length,
    animatedElements: density.counters.animatedElements,
    loopingGroups: density.counters.loopingGroups,
  };
  const card = measureCardAmbientMotion(document, kind);
  if (card && card.counters.animatedElements > 0) return {
    bytes: new TextEncoder().encode(output).length,
    animatedElements: card.counters.animatedElements,
    loopingGroups: card.counters.loopingGroups,
  };
  const styles = document.nodes.filter(node => node.name === "style");
  const expectedStyle = kind === "atlas" ? atlasMotionStyle("subtle") : cardMotionStyle("subtle");
  if (styles.length > 1 || styles.some(node => node.raw !== expectedStyle) ||
      document.nodes.some(node => /^(?:animate|set)/u.test(node.name) ||
        /(?:animation|transition)/iu.test(node.attrs.style ?? ""))) {
    throw new Error("Unsupported card motion contract or stylesheet");
  }
  const targets = new Set(kind === "atlas" ? ["atlas-enter", "atlas-bar", "atlas-cell"] : ["card-enter"]);
  const animatedElements = styles.length === 0 ? 0 : document.nodes.filter(node =>
    (node.attrs.class ?? "").split(/\s+/u).some(name => targets.has(name))).length;
  return { bytes: new TextEncoder().encode(output).length, animatedElements, loopingGroups: 0 };
}
