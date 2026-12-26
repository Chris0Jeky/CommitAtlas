import { STORY_BINS, storyDate, storyDay, storyRingAt, storySummit, type StoryMark, type StoryMoment, type StoryRecording } from "@commit-atlas/core/story";
import { escapeXml, themes, type ThemeName } from "../theme.js";
import { buildStoryIsland, unplacedLand } from "./island.js";

/**
 * The still image of a story recording: one SVG chart of the island a history makes.
 *
 * Seen from straight above, like a page from a sea atlas redrawn for an instrument panel. It is
 * meant for an `<img>` in a README, so it holds no script, no filter and no external resource. Every
 * contour is drawn once in `<defs>` and shared with `<use>`.
 *
 * With `motion: "grow"` one small style sheet raises the island from its first commit to the shore,
 * twice, and then rests as the still chart, which is also what a viewer that ignores the style sheet
 * shows. The style sheet asks for a reader who accepts motion, but a browser need not pass that wish on
 * to an `<img>`: an embed should offer the still chart itself, with `<source media>`.
 */
export type StoryPlateLayout = "wide" | "tall";
export interface StoryPlateOptions {
  readonly theme?: ThemeName;
  readonly layout?: StoryPlateLayout;
  readonly motion?: "still" | "grow";
}

/** Two rounds of 22 seconds: a README picture comes to rest within 45. */
const GROW_SECONDS = 22;
const GROW_ROUNDS = 2;
/** The part of a round, in percent, in which the history passes. Every step of time takes the same share. */
const GROW_FROM = 6;
const GROW_TO = 64;

/** Collects what appears when, and writes the one style sheet for it. A still plate gets neither. */
export class Growth {
  private readonly keys = new Set<number>();
  constructor(readonly on: boolean, private readonly rings: number, private readonly origin: string) {}
  /** `markup` appears as the history reaches `ring`; land also swells out from the summit. */
  at(ring: number, markup: string, land = false): string {
    if (!this.on) return markup;
    const share = Math.min(1, Math.max(0, ring / Math.max(1, this.rings)));
    const key = Math.round((GROW_FROM + share * (GROW_TO - GROW_FROM)) * 10);
    this.keys.add(key);
    return `<g class="${land ? "l " : ""}t${key}">${markup}</g>`;
  }
  /** Names and other marks that belong to the finished island. */
  last(markup: string): string { return this.on ? `<g class="n">${markup}</g>` : markup; }
  /** The hand on the age strip. It is there only while the history passes, so the chart rests as the still one. */
  hand(x: number, y: number, width: number, colour: string): string {
    return this.on ? `<path class="h" d="M${num(x)} ${num(y - 4)}v15" stroke="${colour}" stroke-width="2" stroke-linecap="round" opacity="0" style="--w:${num(width)}px"/>` : "";
  }
  style(): string {
    if (!this.on) return "";
    const play = `${GROW_SECONDS}s linear ${GROW_ROUNDS}`;
    const appear = (name: string, from: number) => `@keyframes ${name}{0%,1.5%{opacity:1}4%,${num(from)}%{opacity:0;transform:var(--s,none)}${num(from + 2)}%,to{opacity:1;transform:none}}`;
    const keys = [...this.keys].sort((a, b) => a - b);
    return "<style>@media (prefers-reduced-motion:no-preference){" +
      `.l{--s:scale(.9);transform-origin:${this.origin}}` +
      keys.map((key) => `.t${key}{animation:t${key} ${play}}`).join("") + `.n{animation:n ${play}}.h{animation:h ${play}}}` +
      keys.map((key) => appear(`t${key}`, key / 10)).join("") + appear("n", GROW_TO + 2) +
      `@keyframes h{0%,3%{opacity:0;transform:none}4%,${GROW_FROM}%{opacity:1;transform:none}${GROW_TO}%,${GROW_TO + 2}%{opacity:1;transform:translateX(var(--w))}${GROW_TO + 5}%,to{opacity:0;transform:translateX(var(--w))}}</style>`;
  }
}

export type RGB = readonly [number, number, number];
export type Pt = readonly [number, number];
interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

export const SERIF = "Georgia,'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',serif";
export const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
export const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Shore (oldest contour drawn last in time) to summit, as given by the brief. */
const RAMP: readonly RGB[] = [[18, 69, 69], [51, 120, 97], [168, 176, 92], [237, 179, 84], [242, 120, 69], [255, 230, 194]];
/** The same walk through the same hues, deepened so it keeps its depth on a pale ground. */
const RAMP_PAPER: readonly RGB[] = [[14, 58, 62], [30, 106, 86], [128, 144, 44], [214, 146, 34], [196, 70, 34], [246, 214, 160]];

export interface Look {
  readonly dark: boolean;
  readonly sea: string;
  readonly glow: RGB;
  readonly glowAlpha: number;
  readonly water: RGB;
  readonly ramp: readonly RGB[];
  readonly shadow: RGB;
  readonly light: RGB;
  readonly text: string;
  readonly muted: string;
  readonly accent: string;
  readonly frame: string;
  readonly markerFill: string;
  readonly markerInk: string;
  readonly markerEdge: string;
}

export function lookFor(name: ThemeName): Look {
  const theme = themes[name] ?? themes.ember;
  const dark = theme.scheme === "dark";
  if (!dark) {
    return {
      dark, sea: "#e3e8d0", glow: [170, 200, 190], glowAlpha: 0.5, water: [24, 92, 92], ramp: RAMP_PAPER,
      shadow: [34, 28, 12], light: [255, 251, 236], text: theme.text, muted: theme.muted, accent: theme.accent,
      frame: "#55651a", markerFill: "#23261c", markerInk: "#fff8e6", markerEdge: "#fff8e6",
    };
  }
  const sea = name === "aurora" ? "#050f19" : name === "midnight" ? "#04060d" : "#080d12";
  const glow: RGB = name === "midnight" ? [34, 54, 130] : [16, 96, 104];
  return {
    dark, sea, glow, glowAlpha: 0.5, water: name === "midnight" ? [140, 160, 255] : [96, 210, 200], ramp: RAMP,
    shadow: [2, 8, 12], light: [255, 244, 222], text: theme.text, muted: theme.muted, accent: theme.accent,
    frame: theme.chrome, markerFill: "#fff3d6", markerInk: "#0a0f14", markerEdge: "#04080b",
  };
}

// ---- small helpers -------------------------------------------------------------------------

export const num = (value: number): string => {
  const text = (Math.round(value * 10) / 10).toFixed(1);
  const trimmed = text.endsWith(".0") ? text.slice(0, -2) : text;
  return trimmed === "-0" ? "0" : trimmed;
};
export const hex = (rgb: RGB): string => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function ramp(colors: readonly RGB[], u: number): RGB {
  const scaled = Math.min(1, Math.max(0, u)) * (colors.length - 1);
  const low = Math.min(colors.length - 2, Math.floor(scaled));
  return mix(colors[low]!, colors[low + 1]!, scaled - low);
}
// eslint-disable-next-line no-control-regex
export const clean = (value: unknown): string => String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();

function charWidth(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code >= 0x2e80) return 1;
  if (character === " ") return 0.28;
  if ("iljtfI.,:;'|!()[]/\\-`".includes(character)) return 0.3;
  if ("mwMW@%".includes(character)) return 0.86;
  if (character >= "0" && character <= "9") return 0.56;
  if (character !== character.toLowerCase() && character === character.toUpperCase()) return 0.64;
  return 0.52;
}
export function measure(value: string, size: number, tracking = 0): number {
  let width = 0; let count = 0;
  for (const character of value) { width += charWidth(character); count += 1; }
  return (width + tracking * count) * size;
}
export function truncate(value: string, maxWidth: number, size: number, tracking = 0): string {
  if (measure(value, size, tracking) <= maxWidth) return value;
  const characters = Array.from(value);
  while (characters.length > 1 && measure(`${characters.join("")}…`, size, tracking) > maxWidth) characters.pop();
  return `${characters.join("").trimEnd()}…`;
}
function wrap(value: string, maxWidth: number, size: number, maxLines: number): string[] {
  const words = value.split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]!;
    const attempt = line ? `${line} ${word}` : word;
    if (measure(attempt, size) <= maxWidth) { line = attempt; continue; }
    if (line) {
      lines.push(line); line = "";
      if (lines.length === maxLines) return finish(lines, words.slice(index).join(" "), maxWidth, size);
    }
    line = word;
    if (measure(line, size) > maxWidth) { lines.push(truncate(line, maxWidth, size)); line = ""; if (lines.length === maxLines) return lines; }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}
function finish(lines: string[], rest: string, maxWidth: number, size: number): string[] {
  const last = lines.length - 1;
  lines[last] = truncate(`${lines[last]} ${rest}`, maxWidth, size);
  if (!lines[last]!.endsWith("…")) lines[last] = truncate(`${lines[last]}…`, maxWidth, size);
  return lines;
}

export function formatDate(date: string): string {
  if (!DATE_PATTERN.test(date)) return clean(date).slice(0, 12);
  const month = Number(date.slice(5, 7));
  return `${Number(date.slice(8, 10))} ${MONTHS[month - 1] ?? "?"} ${date.slice(0, 4)}`;
}
function formatMonth(date: string): string {
  if (!DATE_PATTERN.test(date)) return clean(date).slice(0, 12);
  return `${MONTHS[Number(date.slice(5, 7)) - 1] ?? "?"} ${date.slice(0, 4)}`;
}
function formatSpan(recording: StoryRecording): string {
  const days = Math.round(storyDay(recording.span.to) - storyDay(recording.span.from));
  if (!Number.isFinite(days) || days < 0) return "";
  if (days < 45) return `${days} ${days === 1 ? "day" : "days"}`;
  if (days < 700) {
    // Whole calendar months, never rounded up: the story page beside the chart counts them the same way.
    const [from, to] = [recording.span.from, recording.span.to].map((date) => date.split("-").map(Number));
    const months = Math.max(1, (to![0]! - from![0]!) * 12 + to![1]! - from![1]! - (to![2]! < from![2]! ? 1 : 0));
    return `${months} ${months === 1 ? "month" : "months"}`;
  }
  return `${(Math.round((days / 365.25) * 10) / 10).toFixed(1)} years`;
}
export const group = (value: number): string => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Closed or open smooth curve through control points, as quadratic B-spline segments (one `t` per point). */
class PathWriter {
  private out = "";
  private x = 0;
  private y = 0;
  private rx(value: number): number { return Math.round(value * 10) / 10; }
  private join(...values: number[]): string {
    return values.map((value, index) => { const text = num(value); return index > 0 && !text.startsWith("-") ? ` ${text}` : text; }).join("");
  }
  move(px: number, py: number): void { this.x = this.rx(px); this.y = this.rx(py); this.out += `M${num(this.x)} ${num(this.y)}`; }
  quad(cx: number, cy: number, px: number, py: number): void {
    const [a, b, c, d] = [this.rx(cx), this.rx(cy), this.rx(px), this.rx(py)];
    this.out += `q${this.join(a - this.x, b - this.y, c - this.x, d - this.y)}`; this.x = c; this.y = d;
  }
  smooth(px: number, py: number): void {
    const [c, d] = [this.rx(px), this.rx(py)];
    this.out += `t${this.join(c - this.x, d - this.y)}`; this.x = c; this.y = d;
  }
  line(px: number, py: number): void {
    const [c, d] = [this.rx(px), this.rx(py)];
    this.out += `l${this.join(c - this.x, d - this.y)}`; this.x = c; this.y = d;
  }
  close(): void { this.out += "z"; }
  toString(): string { return this.out; }
}
export function splinePath(points: readonly Pt[], closed: boolean): string {
  const writer = new PathWriter();
  const count = points.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (count < 2) return "";
  if (closed && count >= 3) {
    const m0 = mid(points[0]!, points[1]!);
    writer.move(m0[0], m0[1]);
    const m1 = mid(points[1]!, points[2 % count]!);
    writer.quad(points[1]![0], points[1]![1], m1[0], m1[1]);
    for (let index = 2; index < count; index += 1) { const m = mid(points[index]!, points[(index + 1) % count]!); writer.smooth(m[0], m[1]); }
    writer.smooth(m0[0], m0[1]);
    writer.close();
    return writer.toString();
  }
  writer.move(points[0]![0], points[0]![1]);
  if (count === 2) { writer.line(points[1]![0], points[1]![1]); return writer.toString(); }
  const first = mid(points[1]!, points[2]!);
  writer.quad(points[1]![0], points[1]![1], count === 3 ? points[2]![0] : first[0], count === 3 ? points[2]![1] : first[1]);
  for (let index = 2; index < count - 1; index += 1) { const m = mid(points[index]!, points[index + 1]!); writer.smooth(m[0], m[1]); }
  if (count > 3) writer.line(points[count - 1]![0], points[count - 1]![1]);
  return writer.toString();
}

export function blurCircle(values: readonly number[], sigma: number): number[] {
  const size = values.length;
  const span = Math.ceil(sigma * 3);
  const weights: number[] = [];
  let total = 0;
  for (let offset = -span; offset <= span; offset += 1) { const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma)); weights.push(weight); total += weight; }
  return values.map((_, index) => {
    let sum = 0;
    for (let offset = -span; offset <= span; offset += 1) sum += values[(index + offset + size * 8) % size]! * weights[offset + span]!;
    return sum / total;
  });
}

// ---- layout ---------------------------------------------------------------------------------

interface Frame {
  readonly layout: StoryPlateLayout;
  readonly width: number;
  readonly height: number;
  readonly inset: number;
  readonly keyMax: number;
  readonly markerR: number;
  /** Island is fitted into this box. */
  readonly island: Box;
  /** Rectangles the sea names and markers must stay out of. */
  readonly reserved: readonly Box[];
  readonly unit: number;
}

function frameFor(layout: StoryPlateLayout): Frame {
  if (layout === "tall") {
    return {
      layout, width: 900, height: 1200, inset: 22, keyMax: 10, markerR: 10, unit: 1.2,
      island: { x0: 60, y0: 412, x1: 840, y1: 898 },
      reserved: [{ x0: 30, y0: 30, x1: 870, y1: 384 }, { x0: 30, y0: 918, x1: 870, y1: 1170 }],
    };
  }
  return {
    layout, width: 1200, height: 630, inset: 20, keyMax: 7, markerR: 9, unit: 1,
    island: { x0: 384, y0: 62, x1: 876, y1: 568 },
    reserved: [{ x0: 30, y0: 30, x1: 372, y1: 600 }, { x0: 880, y0: 30, x1: 1170, y1: 600 }],
  };
}

const overlaps = (a: Box, b: Box): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const pad = (box: Box, amount: number): Box => ({ x0: box.x0 - amount, y0: box.y0 - amount, x1: box.x1 + amount, y1: box.y1 + amount });

// ---- moments --------------------------------------------------------------------------------

const MARK_RANK: Readonly<Record<StoryMark, number>> = {
  first: 0, declared: 1, latest: 2, release: 3, busiest: 4, quiet: 5, return: 6, sweep: 7, area: 8, count: 9,
};

interface Chosen {
  readonly moment: StoryMoment;
  readonly number: number;
  readonly at: Pt | null;
  readonly title: string;
}

function validBin(bin: number | null): bin is number {
  return typeof bin === "number" && Number.isFinite(bin) && bin >= 0 && bin < STORY_BINS;
}

// ---- the plate ------------------------------------------------------------------------------

export function renderStoryPlate(recording: StoryRecording, options: StoryPlateOptions = {}): string {
  const themeName: ThemeName = options.theme !== undefined && options.theme in themes ? options.theme : "ember";
  const layout: StoryPlateLayout = options.layout === "tall" ? "tall" : "wide";
  const look = lookFor(themeName);
  const frame = frameFor(layout);
  const { width, height } = frame;
  const rings = recording.rings.length;
  const island = buildStoryIsland(recording);
  const tall = layout === "tall";

  // Fit the island into its box. The summit stays at the chart origin; bounds centre the picture.
  let { left, right, top, bottom } = island.bounds;
  if (!(right - left > 1e-6) || !(bottom - top > 1e-6)) { left = -0.12; right = 0.12; top = -0.12; bottom = 0.12; }
  const boxW = frame.island.x1 - frame.island.x0;
  const boxH = frame.island.y1 - frame.island.y0;
  const unplaced = unplacedLand(recording);
  const growing = recording.rings.filter((ring, index) => unplaced[index]! > 0 || ring.touches.some((value) => value > 0)).length;
  const presence = Math.min(1, 0.42 + 0.58 * Math.sqrt(Math.max(0, growing - 1) / 11));
  const scale = Math.min(boxW / (right - left), boxH / (bottom - top)) * presence;
  const ox = (frame.island.x0 + frame.island.x1) / 2 - ((left + right) / 2) * scale;
  const oy = (frame.island.y0 + frame.island.y1) / 2 - ((top + bottom) / 2) * scale;
  const px = (point: Pt): Pt => [ox + point[0] * scale, oy + point[1] * scale];
  const at = (ring: number, bin: number): Pt => px(island.place(ring, bin));
  const unit = frame.unit * Math.min(1.15, Math.max(0.8, scale / 330));

  // ---- contours: group rings into 20 to 40 bands, merge the ones a silence made coincide ----
  const step = rings <= 40 ? 1 : Math.max(1, Math.min(Math.ceil(rings / 40), Math.round(rings / 32)));
  const reach: number[][] = [];
  for (let ring = 0; ring <= rings; ring += 1) { const row: number[] = []; for (let bin = 0; bin < STORY_BINS; bin += 1) row.push(island.reach(ring, bin)); reach.push(row); }
  interface Band { readonly ring: number; readonly t: number; readonly heavy: boolean; readonly path: string }
  const bands: Band[] = [];
  const minThickness = 0.9 / scale;
  let inner = 0;
  const levels: number[] = [];
  for (let ring = step; ring < rings + step; ring += step) levels.push(Math.min(rings, ring));
  let heavyCounter = 0;
  for (let index = 0; index < levels.length; index += 1) {
    const ring = levels[index]!;
    heavyCounter += 1;
    let thickness = 0;
    for (let bin = 0; bin < STORY_BINS; bin += 1) thickness += reach[ring]![bin]! - reach[inner]![bin]!;
    thickness /= STORY_BINS;
    const last = index === levels.length - 1;
    if (thickness < minThickness && !last) continue;
    if (thickness < 1e-9) { inner = ring; continue; }
    const points: Pt[] = [];
    for (let bin = 0; bin < STORY_BINS; bin += 1) points.push(at(ring, bin));
    bands.push({ ring, t: ((inner + ring) / 2) / Math.max(1, rings), heavy: heavyCounter % 5 === 0, path: splinePath(points, true) });
    inner = ring;
  }
  const shoreOutline = rings > 0 ? Array.from({ length: STORY_BINS }, (_, bin) => at(rings, bin)) : [];

  // ---- cliffs: where many rings lie within a pixel or two of each other ----
  const delta = 1.5 / scale;
  interface Cliff { readonly ring: number; readonly d: string }
  const cliffStrokes = new Map<number, Cliff[]>();
  const hachures: Cliff[] = [];
  let hachureBudget = 700;
  for (let ring = 1; ring <= rings; ring += 1) {
    const strength: number[] = new Array(STORY_BINS).fill(0);
    let any = false;
    for (let bin = 0; bin < STORY_BINS; bin += 1) {
      const here = reach[ring]![bin]!;
      if (ring > 1 && here - reach[ring - 1]![bin]! < delta) continue;
      let up = ring;
      while (up < rings && reach[up + 1]![bin]! - here < delta) up += 1;
      if (up - ring >= 3 && here > 0) { strength[bin] = up - ring; any = true; }
    }
    if (!any) continue;
    const full = strength.every((value) => value > 0);
    const start = full ? 0 : (strength.findIndex((value, bin) => value > 0 && strength[(bin + STORY_BINS - 1) % STORY_BINS] === 0));
    const visit: number[][] = [];
    let current: number[] = [];
    for (let offset = 0; offset < STORY_BINS; offset += 1) {
      const bin = (start + offset) % STORY_BINS;
      if (strength[bin]! > 0) current.push(bin); else if (current.length) { visit.push(current); current = []; }
    }
    if (current.length) visit.push(current);
    for (const arc of visit) {
      if (arc.length < 3 && !full) continue;
      const top = Math.max(...arc.map((bin) => strength[bin]!));
      const strokeWidth = Math.round(Math.min(3.4, 1.2 + 0.6 * Math.log2(top)) * unit * 2.5) / 2.5;
      const points = arc.map((bin) => at(ring + strength[bin]! / 2, bin));
      const isFull = full && arc.length === STORY_BINS;
      const d = splinePath(isFull ? points : [...points], isFull);
      if (!d) continue;
      const list = cliffStrokes.get(strokeWidth) ?? [];
      list.push({ ring: ring + top, d }); cliffStrokes.set(strokeWidth, list);
      if (top >= 4 && hachureBudget > 0) {
        const writer: string[] = [];
        for (let index = 0; index < arc.length; index += 2) {
          const bin = arc[index]!;
          const [x, y] = points[index]!;
          const dx = x - ox; const dy = y - oy; const norm = Math.hypot(dx, dy) || 1;
          const length = (2.6 + strokeWidth * 0.8);
          const sx = Math.round(x * 10) / 10; const sy = Math.round(y * 10) / 10;
          writer.push(`M${num(sx)} ${num(sy)}l${num((dx / norm) * length)} ${num((dy / norm) * length)}`);
          void bin;
        }
        hachureBudget -= writer.length;
        hachures.push({ ring: ring + top, d: writer.join("") });
      }
    }
  }

  // ---- sea: waterlines follow the coast outward and relax towards circles ----
  const waterPaths: { readonly d: string; readonly alpha: number; readonly w: number }[] = [];
  if (rings > 0) {
    const shore = Array.from({ length: STORY_BINS }, (_, bin) => island.place(rings, bin));
    const radii = shore.map((point) => Math.hypot(point[0], point[1]));
    const directions = shore.map((point, bin) => {
      const length = Math.hypot(point[0], point[1]);
      if (length > 1e-6) return [point[0] / length, point[1] / length] as Pt;
      const angle = (bin / STORY_BINS) * Math.PI * 2;
      return [Math.sin(angle), -Math.cos(angle)] as Pt;
    });
    const lines = tall ? 10 : 9;
    for (let index = 0; index < lines; index += 1) {
      const offset = (0.014 + index * 0.0125 + index * index * 0.0016) * (tall ? 1.08 : 1);
      const blurred = blurCircle(radii, 1 + index * 1.4);
      const points: Pt[] = radii.map((radius, bin) => {
        const out = Math.max(blurred[bin]! + offset, radius + offset * 0.7);
        return px([directions[bin]![0] * out, directions[bin]![1] * out]);
      });
      waterPaths.push({ d: splinePath(points, true), alpha: 0.85 * (1 - index / (lines + 1)) ** 1.6, w: index % 4 === 3 ? 0.9 : 0.6 });
    }
  }

  // ---- moments ----
  const keyLimit = frame.keyMax;
  const candidates = recording.moments
    .filter((moment) => clean(moment.title) !== "")
    .map((moment, index) => ({ moment, index, rank: MARK_RANK[moment.mark] ?? 9 }))
    .sort((a, b) => a.rank - b.rank || (a.moment.date < b.moment.date ? -1 : a.moment.date > b.moment.date ? 1 : 0) || a.index - b.index);
  const safe: Box = { x0: frame.inset + 14, y0: frame.inset + 14, x1: width - frame.inset - 14, y1: height - frame.inset - 14 };
  const picked: { moment: StoryMoment; index: number; at: Pt | null }[] = [];
  const perMark = new Map<string, number>();
  const markerSpacing = frame.markerR * 2 + 7;
  for (const candidate of candidates) {
    if (picked.length >= keyLimit) break;
    const { moment } = candidate;
    if ((perMark.get(moment.mark) ?? 0) >= (moment.mark === "count" ? 2 : 3)) continue;
    let place: Pt | null = null;
    if (validBin(moment.bin) && rings > 0) {
      const ring = storyRingAt(recording, moment.date);
      if (Number.isFinite(ring)) {
        place = at(ring, moment.bin);
        const box: Box = { x0: place[0] - frame.markerR, y0: place[1] - frame.markerR, x1: place[0] + frame.markerR, y1: place[1] + frame.markerR };
        if (!(box.x0 >= safe.x0 && box.x1 <= safe.x1 && box.y0 >= safe.y0 && box.y1 <= safe.y1)) continue;
        if (picked.some((other) => other.at && Math.hypot(other.at[0] - place![0], other.at[1] - place![1]) < markerSpacing)) continue;
      }
    }
    picked.push({ moment, index: candidate.index, at: place });
    perMark.set(moment.mark, (perMark.get(moment.mark) ?? 0) + 1);
  }
  picked.sort((a, b) => (a.moment.date < b.moment.date ? -1 : a.moment.date > b.moment.date ? 1 : 0) || a.index - b.index);
  const chosen: Chosen[] = picked.map((entry, index) => ({ moment: entry.moment, number: index + 1, at: entry.at, title: clean(entry.moment.title) }));

  // ---- sea names ----
  const mask = rings > 0 ? island.field(176) : null;
  const MASK = 176;
  const isSea = (x: number, y: number): boolean => {
    if (!mask) return true;
    const cx = (x - ox) / scale; const cy = (y - oy) / scale;
    if (cx <= -1 || cx >= 1 || cy <= -1 || cy >= 1) return true;
    const value = mask[Math.floor(((cy + 1) / 2) * MASK) * MASK + Math.floor(((cx + 1) / 2) * MASK)]!;
    return value >= rings * 1.03 + 0.04;
  };
  const markerBoxes: Box[] = chosen.filter((entry) => entry.at).map((entry) => pad({ x0: entry.at![0], y0: entry.at![1], x1: entry.at![0], y1: entry.at![1] }, frame.markerR + 6));
  interface Name { readonly text: string; readonly x: number; readonly y: number; readonly anchor: "start" | "middle" | "end"; readonly size: number; readonly box: Box; readonly leader: string }
  const names: Name[] = [];
  if (rings > 0) {
    const fontSize = tall ? 14.5 : 12.5;
    const tracking = 0.14;
    const sorted = [...recording.areas].sort((a, b) => b.touches - a.touches || a.from - b.from);
    const placed: Box[] = [];
    for (const area of sorted) {
      const text = truncate(clean(area.label), 190, fontSize, tracking);
      if (!text) continue;
      const span = area.to >= area.from ? area.to - area.from : area.to + STORY_BINS - area.from;
      const centre = area.from + span / 2;
      const textW = measure(text, fontSize, tracking);
      const textH = fontSize * 1.05;
      let best: Name | null = null; let bestCost = Infinity;
      const reachOffsets = [0, 0.18, -0.18, 0.34, -0.34, 0.5, -0.5, 0.7, -0.7, 0.9, -0.9];
      for (const distance of [12, 20, 30, 42, 58, 78]) {
        for (const shift of reachOffsets) {
          const bin = ((centre + (shift * span) / 2) % STORY_BINS + STORY_BINS) % STORY_BINS;
          const anchor = at(rings, bin);
          const dx = anchor[0] - ox; const dy = anchor[1] - oy; const norm = Math.hypot(dx, dy) || 1;
          const ux = dx / norm; const uy = dy / norm;
          const ax = anchor[0] + ux * distance; const ay = anchor[1] + uy * distance;
          const mode: "start" | "middle" | "end" = ux > 0.4 ? "start" : ux < -0.4 ? "end" : "middle";
          const x0 = mode === "start" ? ax : mode === "end" ? ax - textW : ax - textW / 2;
          const y0 = uy > 0.4 ? ay : uy < -0.4 ? ay - textH : ay - textH / 2;
          const box: Box = { x0, y0, x1: x0 + textW, y1: y0 + textH };
          if (!(box.x0 >= safe.x0 && box.x1 <= safe.x1 && box.y0 >= safe.y0 && box.y1 <= safe.y1)) continue;
          const grown = pad(box, 5);
          if (frame.reserved.some((other) => overlaps(grown, other)) || markerBoxes.some((other) => overlaps(grown, other)) || placed.some((other) => overlaps(grown, pad(other, 4)))) continue;
          let clear = true;
          for (let sx = box.x0 - 5; sx <= box.x1 + 5 && clear; sx += 6) for (let sy = box.y0 - 4; sy <= box.y1 + 4; sy += 4) if (!isSea(sx, sy)) { clear = false; break; }
          if (!clear) continue;
          const cost = distance + Math.abs(shift) * 24;
          if (cost < bestCost) { bestCost = cost; best = { text, x: mode === "start" ? x0 : mode === "end" ? box.x1 : (x0 + box.x1) / 2, y: y0 + textH * 0.8, anchor: mode, size: fontSize, box, leader: distance >= 20 ? `M${num(anchor[0] + ux * 3.5)} ${num(anchor[1] + uy * 3.5)}L${num(ax - ux * 3)} ${num(ay - uy * 3)}` : "" }; }
        }
        if (best && bestCost < distance + 10) break;
      }
      if (best) { names.push(best); placed.push(best.box); }
    }
  }

  // ---- assemble ----
  const prefix = "p";
  const title = `${clean(recording.repo)}: ${recording.commits} commits from ${recording.span.from} to ${recording.span.to}, drawn as an island`;
  const keyed = chosen.map((entry) => `${entry.number}. ${formatDate(entry.moment.date)}, ${entry.title} (${entry.moment.origin}${entry.at ? "" : ", whole project"})`);
  const description = [
    `A chart of the Git history of ${clean(recording.repo)}, drawn as an island seen from above.`,
    `${recording.commits} commits from ${recording.span.from} to ${recording.span.to}, in ${rings} steps of ${recording.stepDays} days, drawn as ${bands.length} contours.`,
    `The summit is ${storySummit(recording)}, the shore is ${formatDate(recording.span.to)}, each contour is ${step * recording.stepDays} days, and a direction is a place in the file tree.`,
    recording.reading?.filesTo ? `The place is known up to ${formatDate(recording.reading.filesTo)}; later land rises evenly on all sides, by its commits.` : "",
    "A heavy dark edge with ticks is a cliff: a long silence in the history.",
    recording.areas.length ? `Areas around the coast: ${recording.areas.map((area) => clean(area.label)).join(", ")}.` : "",
    chosen.length ? `${chosen.length} moments are marked: ${keyed.join("; ")}.` : "No moments are marked.",
  ].filter(Boolean).join(" ");

  const defs: string[] = [];
  const body: string[] = [];
  const growth = new Growth(options.motion === "grow", rings, `${num(ox)}px ${num(oy)}px`);
  const inside: Box = { x0: frame.inset + 6, y0: frame.inset + 6, x1: width - frame.inset - 6, y1: height - frame.inset - 6 };
  defs.push(`<clipPath id="${prefix}c"><rect x="${inside.x0}" y="${inside.y0}" width="${inside.x1 - inside.x0}" height="${inside.y1 - inside.y0}"/></clipPath>`);
  const glowRadius = scale * 1.15;
  defs.push(`<radialGradient id="${prefix}g" gradientUnits="userSpaceOnUse" cx="${num(ox)}" cy="${num(oy)}" r="${num(glowRadius)}"><stop offset="0" stop-color="${hex(look.glow)}" stop-opacity="${look.glowAlpha}"/><stop offset=".55" stop-color="${hex(look.glow)}" stop-opacity="${look.glowAlpha * 0.28}"/><stop offset="1" stop-color="${hex(look.glow)}" stop-opacity="0"/></radialGradient>`);

  body.push(`<rect width="${width}" height="${height}" fill="${look.sea}"/>`);
  body.push(`<rect width="${width}" height="${height}" fill="url(#${prefix}g)"/>`);

  // graticule
  const gridStep = scale * 0.2;
  const grid: string[] = [];
  const strongGrid: string[] = [];
  for (let k = -12; k <= 12; k += 1) {
    const x = ox + k * gridStep; const y = oy + k * gridStep;
    const target = k % 5 === 0 ? strongGrid : grid;
    if (x > inside.x0 && x < inside.x1) target.push(`M${num(x)} ${inside.y0}V${inside.y1}`);
    if (y > inside.y0 && y < inside.y1) target.push(`M${inside.x0} ${num(y)}H${inside.x1}`);
  }
  const gridColor = hex(look.water);
  body.push(`<g clip-path="url(#${prefix}c)" fill="none" stroke="${gridColor}" stroke-linecap="butt"><path d="${grid.join("")}" stroke-opacity="${look.dark ? 0.06 : 0.1}" stroke-width=".6"/><path d="${strongGrid.join("")}" stroke-opacity="${look.dark ? 0.12 : 0.17}" stroke-width=".8"/>`);
  // waterlines
  for (const water of waterPaths) body.push(`<path d="${water.d}" stroke-opacity="${num(water.alpha * 100) === "0" ? 0 : Math.round(water.alpha * 100) / 100}" stroke-width="${water.w}"/>`);
  body.push("</g>");

  // land
  const darkInk = hex(look.shadow);
  if (bands.length) {
    const offset = Math.max(0.9, 1.25 * unit);
    body.push(`<g stroke-linejoin="round">`);
    for (let index = bands.length - 1; index >= 0; index -= 1) {
      const band = bands[index]!;
      const colour = ramp(look.ramp, 1 - band.t);
      defs.push(`<path id="${prefix}${index}" d="${band.path}"/>`);
      const dark = mix(colour, look.shadow, look.dark ? 0.66 : 0.55);
      const light = mix(colour, look.light, look.dark ? 0.34 : 0.55);
      body.push(growth.at(band.ring, `<use href="#${prefix}${index}" x="${num(offset)}" y="${num(offset)}" fill="${hex(dark)}"/>` +
        `<use href="#${prefix}${index}" x="${num(-offset * 0.9)}" y="${num(-offset * 0.9)}" fill="${hex(light)}"/>` +
        `<use href="#${prefix}${index}" fill="${hex(colour)}" stroke="${darkInk}" stroke-opacity="${band.heavy ? 0.78 : 0.36}" stroke-width="${num((band.heavy ? 1.15 : 0.5) * unit)}"/>`, true));
    }
    body.push("</g>");
  }
  // coastline
  if (shoreOutline.length) {
    defs.push(`<path id="${prefix}s" d="${splinePath(shoreOutline, true)}"/>`);
    body.push(growth.at(rings, `<use href="#${prefix}s" fill="none" stroke="${hex(mix(look.ramp[0]!, look.light, look.dark ? 0.3 : 0.1))}" stroke-opacity=".55" stroke-width="${num(0.9 * unit)}"/>`));
  }
  // cliffs
  if (cliffStrokes.size) {
    body.push(`<g fill="none" stroke="${darkInk}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".88">`);
    // One path for all the cliffs of one weight; a growing chart needs one for each silence as it ends.
    const draw = (list: readonly Cliff[], attributes: string) => {
      const byRing = new Map<number, string>();
      for (const cliff of list) { const ring = growth.on ? cliff.ring : 0; byRing.set(ring, (byRing.get(ring) ?? "") + cliff.d); }
      for (const [ring, d] of byRing) body.push(growth.at(ring, `<path d="${d}" ${attributes}/>`));
    };
    for (const [strokeWidth, list] of [...cliffStrokes.entries()].sort((a, b) => a[0] - b[0])) draw(list, `stroke-width="${num(strokeWidth)}"`);
    if (hachures.length) draw(hachures, `stroke-width="${num(0.8 * unit)}" stroke-opacity=".7"`);
    body.push("</g>");
  }

  // summit mark
  body.push(`<circle cx="${num(ox)}" cy="${num(oy)}" r="${num(2.2 * unit)}" fill="${hex(look.light)}" stroke="${darkInk}" stroke-width=".8"/>`);

  // contour labels: one ray of heavy contours, dated like spot heights on a chart
  {
    const spanYears = (storyDay(recording.span.to) - storyDay(recording.span.from)) / 365.25;
    const heavy = bands.filter((band) => band.heavy).sort((a, b) => b.ring - a.ring);
    const labelOf = (ring: number): string => {
      const date = storyDate(Math.min(storyDay(recording.span.to), storyDay(recording.span.from) + ring * recording.stepDays));
      return spanYears >= 3 ? date.slice(0, 4) : MONTHS[Number(date.slice(5, 7)) - 1] ?? "";
    };
    const size = 9 * Math.min(1.2, Math.max(0.9, unit));
    let bestBin = -1; let bestList: { x: number; y: number; text: string; band: Band }[] = [];
    for (let bin = 0; bin < STORY_BINS && heavy.length; bin += 1) {
      const list: typeof bestList = []; const boxes: Box[] = [];
      for (const band of heavy) {
        const text = labelOf(band.ring);
        const [x, y] = at(band.ring, bin);
        const w = measure(text, size) + 4;
        const box: Box = { x0: x - w / 2, y0: y - size * 0.62, x1: x + w / 2, y1: y + size * 0.62 };
        if (!(box.x0 >= safe.x0 && box.x1 <= safe.x1 && box.y0 >= safe.y0 && box.y1 <= safe.y1)) continue;
        if (markerBoxes.some((other) => overlaps(box, other)) || boxes.some((other) => overlaps(pad(box, 5), other)) || names.some((name) => overlaps(box, pad(name.box, 3)))) continue;
        boxes.push(box); list.push({ x, y, text, band });
      }
      if (list.length > bestList.length) { bestList = list; bestBin = bin; }
    }
    void bestBin;
    if (bestList.length) {
      body.push(`<g font-family="${MONO}" font-size="${num(size)}" font-weight="700" text-anchor="middle" stroke-linejoin="round" stroke-width="2.6" paint-order="stroke">`);
      for (const entry of bestList) {
        const colour = ramp(look.ramp, 1 - entry.band.t);
        const luminance = (0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]) / 255;
        body.push(growth.at(entry.band.ring, `<text x="${num(entry.x)}" y="${num(entry.y + size * 0.36)}" fill="${luminance > 0.42 ? darkInk : hex(look.light)}" stroke="${hex(colour)}">${escapeXml(entry.text)}</text>`));
      }
      body.push("</g>");
    }
  }

  // sea names
  if (names.length) {
    const leaders = names.map((name) => name.leader).filter(Boolean).join("");
    const named: string[] = [];
    if (leaders) named.push(`<path d="${leaders}" fill="none" stroke="${look.muted}" stroke-opacity=".45" stroke-width=".6"/>`);
    named.push(`<g font-family="${SERIF}" font-style="italic" fill="${look.muted}" fill-opacity=".92" letter-spacing="${num(names[0]!.size * 0.14)}">`);
    for (const name of names) named.push(`<text x="${num(name.x)}" y="${num(name.y)}" font-size="${name.size}"${name.anchor === "start" ? "" : ` text-anchor="${name.anchor}"`}>${escapeXml(name.text)}</text>`);
    named.push("</g>");
    body.push(growth.last(named.join("")));
  }

  // markers
  const r = frame.markerR;
  defs.push(`<circle id="${prefix}o" r="${r}" fill="${look.markerFill}" stroke="${look.markerEdge}" stroke-width="1.6"/>`);
  defs.push(`<circle id="${prefix}d" r="${r}" fill="${look.markerInk}" stroke="${look.markerFill}" stroke-width="1.6"/>`);
  defs.push(`<g id="${prefix}x"><circle r="${r + 3.4}" fill="none" stroke="${look.markerFill}" stroke-width="1" stroke-opacity=".85"/><use href="#${prefix}o"/></g>`);
  const glyph = (origin: StoryMoment["origin"]): string => (origin === "derived" ? "d" : origin === "declared" ? "x" : "o");
  const glyphInk = (origin: StoryMoment["origin"]): string => (origin === "derived" ? look.markerFill : look.markerInk);
  const markerBody: string[] = [];
  for (const entry of chosen) {
    if (!entry.at) continue;
    markerBody.push(growth.at(storyRingAt(recording, entry.moment.date), `<use href="#${prefix}${glyph(entry.moment.origin)}" x="${num(entry.at[0])}" y="${num(entry.at[1])}"/>`));
  }
  body.push(...markerBody);
  body.push(`<g font-family="${SANS}" font-weight="700" font-size="${num(r * 1.05)}" text-anchor="middle">`);
  for (const entry of chosen) {
    if (!entry.at) continue;
    body.push(growth.at(storyRingAt(recording, entry.moment.date), `<text x="${num(entry.at[0])}" y="${num(entry.at[1] + r * 0.37)}" fill="${glyphInk(entry.moment.origin)}">${entry.number}</text>`));
  }
  body.push("</g>");

  // neatline
  const nl = frame.inset;
  body.push(`<rect x="${nl}" y="${nl}" width="${width - nl * 2}" height="${height - nl * 2}" fill="none" stroke="${look.frame}" stroke-opacity=".55" stroke-width="1.2"/>`);
  body.push(`<rect x="${nl + 5}" y="${nl + 5}" width="${width - nl * 2 - 10}" height="${height - nl * 2 - 10}" fill="none" stroke="${look.frame}" stroke-opacity=".28" stroke-width=".6"/>`);

  // cartouche
  body.push(...cartouche(recording, look, frame, growth, step, chosen));
  // key
  body.push(...keyBlock(chosen, look, frame));

  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(title)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<title>${escapeXml(title)}</title><desc>${escapeXml(description)}</desc>${growth.style()}` +
    `<defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}

function cartouche(recording: StoryRecording, look: Look, frame: Frame, growth: Growth, step: number, chosen: readonly Chosen[]): string[] {
  const out: string[] = [];
  const tall = frame.layout === "tall";
  const repo = clean(recording.repo);
  const slash = repo.indexOf("/");
  const owner = slash > 0 ? repo.slice(0, slash) : "";
  const name = slash > 0 ? repo.slice(slash + 1) : repo;
  const maxW = tall ? 760 : 296;
  const x = tall ? frame.width / 2 : 54;
  const anchor = tall ? ` text-anchor="middle"` : "";
  const baseSize = tall ? 92 : 56;
  // name: one line scaled to fit; else up to three lines split at separators; else truncated
  const fit = (value: string): number => Math.min(baseSize, (maxW / Math.max(1, measure(value, 1))) * 0.97);
  let lines = [name]; let size = fit(name);
  for (let count = 2; count <= 3 && size < baseSize * 0.55; count += 1) {
    const candidate = splitName(name, count);
    const candidateSize = Math.min(...candidate.map(fit));
    if (candidateSize > size * 1.2 || count === 3) { lines = candidate; size = candidateSize; }
  }
  size = Math.max(size, baseSize * 0.3);
  lines = lines.map((line) => truncate(line, maxW, size));
  let y = tall ? 98 : 80;
  if (owner) {
    out.push(`<text x="${x}" y="${y}" font-family="${SANS}" font-size="${tall ? 13 : 11}" letter-spacing="${tall ? 4 : 3}" font-weight="600" fill="${look.accent}"${anchor}>${escapeXml(truncate(owner.toUpperCase(), maxW, tall ? 13 : 11, tall ? 0.31 : 0.27))}</text>`);
    y += tall ? 22 : 12;
  }
  for (const line of lines) {
    y += size * 0.86;
    out.push(`<text x="${x}" y="${num(y)}" font-family="${SERIF}" font-size="${num(size)}" font-weight="700" fill="${look.text}"${anchor}>${escapeXml(line)}</text>`);
    y += size * 0.12;
  }
  y += tall ? 18 : 16;
  out.push(`<path d="M${tall ? frame.width / 2 - 70 : x} ${num(y)}h${tall ? 140 : 72}" stroke="${look.accent}" stroke-width="2" stroke-linecap="round"/>`);
  y += tall ? 40 : 38;
  const years = recording.span.from.slice(0, 4) === recording.span.to.slice(0, 4) ? recording.span.to.slice(0, 4) : `${recording.span.from.slice(0, 4)} to ${recording.span.to.slice(0, 4)}`;
  const span = formatSpan(recording);
  out.push(`<text x="${x}" y="${num(y)}" font-family="${SERIF}" font-size="${tall ? 34 : 30}" fill="${look.text}"${anchor}>${escapeXml(years)}</text>`);
  y += tall ? 28 : 26;
  out.push(`<text x="${x}" y="${num(y)}" font-family="${SANS}" font-size="${tall ? 19 : 15.5}" fill="${look.text}"${anchor}>${escapeXml(`${group(recording.commits)} ${recording.commits === 1 ? "commit" : "commits"}${span && span !== "0 days" ? ` over ${span}` : ""}`)}</text>`);
  y += tall ? 34 : 38;
  const how = [
    `Summit: ${storySummit(recording)}.`,
    `Shore: ${formatDate(recording.span.to)}.`,
    `Each contour: ${step * recording.stepDays} ${step * recording.stepDays === 1 ? "day" : "days"}.`,
  ];
  const howSize = tall ? 17 : 14.5;
  if (tall) {
    out.push(`<text x="${x}" y="${num(y)}" font-family="${SANS}" font-size="${howSize}" fill="${look.muted}" text-anchor="middle">${escapeXml(how.join(" "))}</text>`);
    y += 22;
  } else {
    for (const line of how) { out.push(`<text x="${x}" y="${num(y)}" font-family="${SANS}" font-size="${howSize}" fill="${look.muted}">${escapeXml(line)}</text>`); y += 20; }
    y += 4;
  }
  if (!tall) {
    // age strip: summit (oldest) to shore (newest)
    const sameYear = recording.span.from.slice(0, 4) === recording.span.to.slice(0, 4);
    const stripW = 220;
    const sx = x;
    const cells = 22;
    const cell = stripW / cells;
    const swatches: string[] = [];
    for (let index = 0; index < cells; index += 1) swatches.push(`<rect x="${num(sx + index * cell)}" y="${num(y)}" width="${num(cell + 0.3)}" height="7" fill="${hex(ramp(look.ramp, 1 - index / (cells - 1)))}"/>`);
    out.push(`<g>${swatches.join("")}</g>`);
    if (growth.on) out.push(growth.hand(sx, y, stripW, look.text));
    out.push(`<text x="${num(sx)}" y="${num(y + 21)}" font-family="${MONO}" font-size="12" fill="${look.muted}">${escapeXml(sameYear ? formatMonth(recording.span.from) : recording.span.from.slice(0, 4))}</text>`);
    out.push(`<text x="${num(sx + stripW)}" y="${num(y + 21)}" font-family="${MONO}" font-size="12" fill="${look.muted}" text-anchor="end">${escapeXml(sameYear ? formatMonth(recording.span.to) : recording.span.to.slice(0, 4))}</text>`);
  }
  // how to read the marks, in the empty half of the left column
  if (!tall) {
    let ry = y + 60;
    const note = (glyph: string, value: string) => {
      const lines = wrap(value, 252, 13, 2);
      if (ry + lines.length * 17 > frame.height - 74) return;
      out.push(glyph);
      lines.forEach((line, index) => out.push(`<text x="98" y="${num(ry + 4 + index * 17)}" font-family="${SANS}" font-size="13" fill="${look.muted}">${escapeXml(line)}</text>`));
      ry += lines.length * 17 + 12;
    };
    note(`<g transform="translate(0 ${num(ry)})" stroke="${look.text}" stroke-opacity=".8" fill="none" stroke-linecap="round"><path d="M56 0h30" stroke-width="3"/><path d="M60 3v5M66 3v5M72 3v5M78 3v5M84 3v5" stroke-width=".9"/></g>`, "A heavy edge with ticks is a cliff: a long silence.");
    note(`<g transform="translate(71 ${num(ry + 6)})" stroke="${look.muted}" fill="none"><circle r="12" stroke-width=".7" stroke-opacity=".7"/><path d="M0-12V12M-12 0H12" stroke-width=".6" stroke-opacity=".6"/><path d="M0-12L3 0L0 12L-3 0Z" fill="${look.accent}" stroke="none"/></g>`, recording.reading?.filesTo
      ? `A direction is a place in the file tree, up to ${formatMonth(recording.reading.filesTo)}. Later land is even.` : "A direction is a place in the file tree, clockwise from the top.");
    const marks = legendMarks(chosen, look);
    if (ry + Math.ceil(marks.length / 2) * 26 <= frame.height - 58) marks.forEach((mark, index) => {
      const mx = index % 2 === 0 ? 71 : 222; const my = ry + 6 + Math.floor(index / 2) * 27;
      out.push(`<g transform="translate(${mx} ${num(my)})">${mark.glyph}<text x="17" y="4.5" font-family="${SANS}" font-size="13" fill="${look.muted}">${mark.words}</text></g>`);
    });
  }
  // credit
  const creditY = tall ? frame.height - 38 : frame.height - 46;
  const { reading } = recording;
  const credit = !reading ? "drawn from Git history by CommitAtlas"
    : `${reading.every ? "read" : "partly read"} from GitHub on ${formatDate(reading.on)}, drawn by CommitAtlas`;
  out.push(`<text x="${tall ? frame.width / 2 : x}" y="${creditY}" font-family="${SERIF}" font-style="italic" font-size="${tall ? 13.5 : 12}" fill="${look.muted}"${anchor}>${credit}</text>`);
  return out;
}

/** The marker shapes that this plate really uses, each with what it means. */
function legendMarks(chosen: readonly Chosen[], look: Look): { glyph: string; words: string }[] {
  const has = (origin: StoryMoment["origin"]) => chosen.some((entry) => entry.at !== null && entry.moment.origin === origin);
  const marks: { glyph: string; words: string }[] = [];
  if (has("observed")) marks.push({ glyph: '<use href="#po"/>', words: "Read from Git" });
  if (has("derived")) marks.push({ glyph: '<use href="#pd"/>', words: "Worked out" });
  if (has("declared")) marks.push({ glyph: '<use href="#px"/>', words: "By the owner" });
  if (chosen.some((entry) => entry.at === null)) marks.push({ glyph: `<rect x="-8" y="-8" width="16" height="16" rx="3" fill="none" stroke="${look.markerFill}" stroke-width="1.4" stroke-dasharray="3 2"/>`, words: "Whole project" });
  return marks;
}

function splitName(name: string, count: number): string[] {
  const characters = Array.from(name);
  const lines: string[] = [];
  let from = 0;
  for (let cut = 1; cut < count; cut += 1) {
    const target = Math.round((characters.length * cut) / count);
    let best = target; let cost = Infinity;
    for (let index = Math.max(from + 1, target - Math.ceil(characters.length / count / 2)); index < Math.min(characters.length - 1, target + Math.ceil(characters.length / count / 2)); index += 1) {
      if ("-_.".includes(characters[index - 1]!) && Math.abs(index - target) < cost) { cost = Math.abs(index - target); best = index; }
    }
    lines.push(characters.slice(from, best).join("")); from = best;
  }
  lines.push(characters.slice(from).join(""));
  return lines.filter(Boolean);
}

function keyBlock(chosen: readonly Chosen[], look: Look, frame: Frame): string[] {
  const out: string[] = [];
  if (!chosen.length) return out;
  const tall = frame.layout === "tall";
  const r = frame.markerR;
  const columns = tall ? 2 : 1;
  const colW = tall ? 380 : 262;
  const x0 = tall ? 60 : 892;
  const top = tall ? 950 : 92;
  const perColumn = Math.ceil(chosen.length / columns);
  const pitch = tall ? 41 : Math.round(Math.min(76, Math.max(54, 500 / chosen.length)));
  out.push(`<text x="${x0}" y="${top - (tall ? 22 : 30)}" font-family="${SANS}" font-size="${tall ? 13 : 11.5}" font-weight="600" letter-spacing="2.6" fill="${look.accent}">MOMENTS</text>`);
  chosen.forEach((entry, index) => {
    const column = Math.floor(index / perColumn);
    const row = index % perColumn;
    const x = x0 + column * (colW + 40);
    const y = top + row * pitch;
    const placed = entry.at !== null;
    const glyph = entry.moment.origin === "derived" ? "d" : entry.moment.origin === "declared" ? "x" : "o";
    const inkOn = entry.moment.origin === "derived" ? look.markerFill : look.markerInk;
    if (placed) out.push(`<use href="#p${glyph}" x="${num(x + r)}" y="${num(y + 5)}"/>`);
    else out.push(`<rect x="${num(x + 1)}" y="${num(y + 5 - r + 1)}" width="${r * 2 - 2}" height="${r * 2 - 2}" rx="3" fill="none" stroke="${look.markerFill}" stroke-width="1.4" stroke-dasharray="3 2"/>`);
    out.push(`<text x="${num(x + r)}" y="${num(y + 5 + r * 0.37)}" font-family="${SANS}" font-size="${num(r * 1.05)}" font-weight="700" text-anchor="middle" fill="${placed ? inkOn : look.markerFill}">${entry.number}</text>`);
    const first = formatMonth(entry.moment.date);
    const last = entry.moment.until ? formatMonth(entry.moment.until) : "";
    const date = !last ? formatDate(entry.moment.date) : last === first ? first : `${first} to ${last}`;
    const tx = x + r * 2 + 11;
    const size = tall ? 17 : 16;
    out.push(`<text x="${num(tx)}" y="${num(y)}" font-family="${MONO}" font-size="12.5" fill="${look.muted}">${escapeXml(date)}</text>`);
    const lines = wrap(entry.title, colW - (tx - x), size, tall ? 1 : 2);
    lines.forEach((line, lineIndex) => out.push(`<text x="${num(tx)}" y="${num(y + 18 + lineIndex * 19)}" font-family="${SANS}" font-size="${size}" fill="${look.text}">${escapeXml(line)}</text>`));
  });
  // legend
  if (tall) {
    const marks = legendMarks(chosen, look);
    const w = 152;
    marks.forEach((mark, index) => out.push(`<g transform="translate(${num(frame.width / 2 - (marks.length * w) / 2 + index * w + 12)} 352)">${mark.glyph}<text x="17" y="4.5" font-family="${SANS}" font-size="14" fill="${look.muted}">${mark.words}</text></g>`));
  }
  return out;
}

