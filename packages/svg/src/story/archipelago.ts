import { STORY_BINS, storyDate, storyDay, storySummit, type StoryRecording } from "@commit-atlas/core/story";
import { escapeXml, themes, type ThemeName } from "../theme.js";
import { buildStoryIsland } from "./island.js";
import { blurCircle, clean, formatDate, group, Growth, hex, lookFor, MONO, mix, num, ramp, SANS, SERIF, splinePath, truncate, measure, type Pt } from "./plate.js";

/**
 * Several projects in one sea, on one calendar.
 *
 * Each island is the one its own chart draws. What they share here is time: a colour is the same date
 * on every island, so an old project has a pale summit and a young one starts green. Breadth is the
 * number of commits on a logarithmic scale, so that a project with sixteen commits and one with sixty
 * thousand can lie side by side. Where an island lies means nothing.
 */
export interface StoryArchipelagoOptions {
  readonly theme?: ThemeName;
  readonly layout?: "wide" | "tall";
  readonly motion?: "still" | "grow";
  /** The words on the chart. Default: the number of projects. */
  readonly title?: string;
}
export interface StoryArchipelagoSpot {
  readonly repo: string;
  /** Centre and radius of the water around the island, as shares of the chart's width and height. */
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}
interface Spot { readonly repo: string; readonly x: number; readonly y: number; readonly r: number }

export const MAX_ARCHIPELAGO = 12;
/** Tall is for a phone: its words are twice as large against the page. */
interface Sheet {
  readonly width: number; readonly height: number; readonly edge: number;
  readonly sea: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  /** The title and the lines under it stand in the upper left corner, down to `foot`. */
  readonly title: { readonly room: number; readonly size: number; readonly foot: number };
  readonly name: number; readonly fact: number; readonly note: number; readonly mark: number;
  readonly strip: number; readonly dates: number;
}
const SHEETS: Readonly<Record<"wide" | "tall", Sheet>> = {
  wide: { width: 1200, height: 630, edge: 60, sea: { x0: 40, y0: 40, x1: 1160, y1: 528 }, title: { room: 330, size: 44, foot: 232 }, name: 21, fact: 13, note: 14.5, mark: 12, strip: 566, dates: 11 },
  tall: { width: 720, height: 1040, edge: 44, sea: { x0: 26, y0: 296, x1: 694, y1: 952 }, title: { room: 620, size: 58, foot: 296 }, name: 32, fact: 22, note: 22, mark: 19, strip: 966, dates: 5 },
};
/** Steps of the shared calendar. */
const STEPS = 44;

/** Radius in arbitrary units: one step wider for ten times the commits. */
const breadth = (recording: StoryRecording): number => 1 + Math.log10(Math.max(1, recording.commits));

interface Placed { readonly sheet: Sheet; readonly spots: readonly Spot[] }

/**
 * Places the islands: the widest first, each next one where it suits the others. The scale is the largest
 * at which all of them fit, so the same projects always give the same chart. Many projects get smaller
 * words before they get tiny islands.
 */
function place(recordings: readonly StoryRecording[], full: Sheet, title: string): Placed {
  if (recordings.length < 1 || recordings.length > MAX_ARCHIPELAGO) throw new Error(`An archipelago holds 1 to ${MAX_ARCHIPELAGO} projects`);
  if (new Set(recordings.map((recording) => recording.repo.toLowerCase())).size !== recordings.length) throw new Error("The same project is given twice");
  const mass = recordings.reduce((sum, recording) => sum + breadth(recording) ** 2, 0);
  let small: Placed | null = null;
  for (const words of [1, 0.8, 0.64]) {
    const sheet = { ...full, name: full.name * words, fact: full.fact * words };
    // No scale can cover more than the sea itself.
    let scale = Math.min(60, Math.sqrt(((sheet.sea.x1 - sheet.sea.x0) * (sheet.sea.y1 - sheet.sea.y0)) / (Math.PI * mass)));
    for (; scale > 3; scale *= 0.94) {
      const spots = arrange(recordings, sheet, title, scale);
      if (!spots) continue;
      if (scale >= 13) return { sheet, spots };
      if (!small || spots[0]!.r > small.spots[0]!.r) small = { sheet, spots };
      break;
    }
  }
  if (!small) throw new Error("These projects do not fit in one sea");
  return small;
}

/** One try at one scale: spread over the sea if that fits, else close together, else in rows. */
function arrange(recordings: readonly StoryRecording[], sheet: Sheet, title: string, scale: number): readonly Spot[] | null {
  const { sea, edge } = sheet;
  const gap = 10;
  // Room below each island for its name and its facts.
  const name = 5 + (sheet.name + sheet.fact) * 1.16;
  const titleEdge = edge + Math.max(300, measure(title, sheet.title.size) * 1.08);
  const centre = { x: (sea.x0 + sea.x1) / 2 + (sea.y0 < sheet.title.foot ? 90 : 0), y: (sea.y0 + sea.y1 - name) / 2 };
  const flat = Math.max(1, (sea.x1 - sea.x0) / (sea.y1 - sea.y0) / 1.5);
  const words = wordsFor(recordings);
  const isles = recordings.map((recording, index) => {
    const r = breadth(recording) * scale;
    return { repo: recording.repo, commits: recording.commits, r, half: Math.max(r, (Math.max(measure(words[index]!.label, sheet.name), measure(words[index]!.fact, sheet.fact)) + 12) / 2) };
  }).sort((a, b) => b.commits - a.commits || (a.repo < b.repo ? -1 : 1));
  type Isle = Spot & { readonly half: number };
  /** A name is a box under its island, and no other island may touch it. */
  const under = (a: Isle, b: Isle) => Math.abs(a.x - b.x) < a.half + b.half + gap && b.y + b.r + name > a.y + a.r && b.y - b.r < a.y + a.r + name;
  for (const way of ["apart", "close", "rows"] as const) {
    const placed: Isle[] = [];
    for (const { repo, r, half } of isles) {
      let best: Isle | null = null; let cost = Infinity;
      for (let y = sea.y0 + r; y <= sea.y1 - r - name; y += 8) {
        for (let x = sea.x0 + half; x <= sea.x1 - half; x += 8) {
          if (x - half < titleEdge && y - r < sheet.title.foot) continue;
          const isle = { repo, x, y, r, half };
          if (placed.some((other) => Math.hypot(other.x - x, other.y - y) < other.r + r + gap || under(other, isle) || under(isle, other))) continue;
          const middle = Math.hypot((x - centre.x) / flat, y - centre.y);
          let worth = way === "rows" ? y * 10 + x / 100 : middle;
          if (way === "apart" && placed.length > 0) worth = placed.reduce((sum, other) => sum + 9000 / Math.max(60, Math.hypot(other.x - x, other.y - y) - other.r - r), middle * 0.3);
          if (worth < cost - 1e-9) { cost = worth; best = isle; }
        }
      }
      if (!best) break;
      placed.push(best);
    }
    if (placed.length < isles.length) continue;
    // Under the title rather than beside it, the group can stand in the middle of its sea.
    const free = sea.y0 >= sheet.title.foot;
    const dx = free ? (sea.x0 + sea.x1 - Math.min(...placed.map((isle) => isle.x - isle.half)) - Math.max(...placed.map((isle) => isle.x + isle.half))) / 2 : 0;
    const dy = free ? (sea.y0 + sea.y1 - Math.min(...placed.map((isle) => isle.y - isle.r)) - Math.max(...placed.map((isle) => isle.y + isle.r + name))) / 2 : 0;
    return recordings.map((recording) => { const isle = placed.find((item) => item.repo === recording.repo)!; return { repo: isle.repo, x: isle.x + dx, y: isle.y + dy, r: isle.r }; });
  }
  return null;
}

/** Where each island lies, for a page that lays links over the chart. */
export function placeStoryArchipelago(recordings: readonly StoryRecording[], options: Pick<StoryArchipelagoOptions, "layout" | "title"> = {}): readonly StoryArchipelagoSpot[] {
  const sheet = SHEETS[options.layout ?? "wide"];
  return place(recordings, sheet, titleOf(recordings, sheet, options.title)).spots
    .map(({ repo, x, y, r }) => ({ repo, x: x / sheet.width, y: y / sheet.height, rx: r / sheet.width, ry: r / sheet.height }));
}

const titleOf = (recordings: readonly StoryRecording[], sheet: Sheet, given?: string) => truncate(
  clean(given ?? "") || (recordings.length === 1 ? "One project" : `${NUMBERS[recordings.length] ?? "No"} projects`), sheet.title.room, sheet.title.size);
interface Words { readonly label: string; readonly fact: string }
/** The two lines under each island. Two projects of one name are told apart by their owners. */
function wordsFor(recordings: readonly StoryRecording[]): readonly Words[] {
  const nameOf = (recording: StoryRecording) => clean(recording.repo.slice(recording.repo.indexOf("/") + 1));
  const now = recordings.reduce((last, recording) => (recording.span.to > last ? recording.span.to : last), "").slice(0, 4);
  return recordings.map((recording) => {
    const own = nameOf(recording);
    const shared = recordings.some((other) => other !== recording && nameOf(other).toLowerCase() === own.toLowerCase());
    const from = recording.span.from.slice(0, 4); const to = recording.span.to.slice(0, 4);
    const land = recording.rings.some((ring) => ring.touches.some((value) => value > 0));
    return {
      label: truncate(shared ? clean(recording.repo) : own, 190, 21),
      fact: `${from}${to === now || to === from ? "" : ` to ${to}`}, ${group(recording.commits)} ${recording.commits === 1 ? "commit" : "commits"}${land ? "" : ", no file changed"}`,
    };
  });
}

/** The ring that a day has reached. The last ring is as long as the days it really covers. */
function ringOn(recording: StoryRecording, day: number): number {
  const rings = recording.rings.length;
  const past = day - storyDay(recording.span.from);
  const whole = (rings - 1) * recording.stepDays;
  if (past <= whole) return Math.max(0, past / recording.stepDays);
  return Math.min(rings, rings - 1 + (past - whole) / Math.max(1, storyDay(recording.span.to) + 1 - storyDay(recording.span.from) - whole));
}

export function renderStoryArchipelago(recordings: readonly StoryRecording[], options: StoryArchipelagoOptions = {}): string {
  const full = SHEETS[options.layout === "tall" ? "tall" : "wide"];
  const { width, height, edge } = full;
  const title = titleOf(recordings, full, options.title);
  const { sheet, spots } = place(recordings, full, title);
  const look = lookFor(options.theme !== undefined && options.theme in themes ? options.theme : "ember");
  const start = Math.min(...recordings.map((recording) => storyDay(recording.span.from)));
  const end = Math.max(...recordings.map((recording) => storyDay(recording.span.to)));
  const days = Math.max(1, end + 1 - start);
  const share = (day: number) => Math.min(1, Math.max(0, (day - start) / days));
  const growth = new Growth(options.motion === "grow", STEPS, "0 0");
  const ink = hex(look.shadow);
  const words = wordsFor(recordings);
  /** The colour of a step is the colour of its cell in the strip, on every island. */
  const colourOf = (step: number) => ramp(look.ramp, 1 - (Math.min(STEPS, Math.max(1, Math.ceil(step - 1e-6))) - 0.5) / STEPS);
  const defs: string[] = []; const water: string[] = []; const land: string[] = []; const names: string[] = [];
  const byName = [...recordings].sort((a, b) => (a.span.from < b.span.from ? -1 : a.span.from > b.span.from ? 1 : 0));

  recordings.forEach((recording, which) => {
    const spot = spots[which]!;
    const island = buildStoryIsland(recording);
    const rings = recording.rings.length;
    const { left, right, top, bottom } = island.bounds;
    const wide = Math.max(right - left, bottom - top);
    // The coast stays inside the circle that was kept free for it.
    const scale = wide > 1e-6 ? (spot.r * 1.72) / wide : 0;
    const cx = -((left + right) / 2) * scale; const cy = -((top + bottom) / 2) * scale;
    const at = (ring: number, bin: number): Pt => { const [x, y] = island.place(ring, bin); return [cx + x * scale, cy + y * scale]; };
    const coast = (ring: number, every: number): Pt[] => Array.from({ length: STORY_BINS / every }, (_, index) => at(ring, index * every));
    const every = spot.r > 130 ? 1 : 2;

    const shore = coast(rings, 1);
    const radii = shore.map(([x, y]) => Math.hypot(x - cx, y - cy));
    water.push(`<circle cx="${num(spot.x)}" cy="${num(spot.y)}" r="${num(spot.r * 1.5)}" fill="url(#g)" stroke="none"/>`);
    for (let line = 0; line < 6; line += 1) {
      const offset = spot.r * (0.03 + line * 0.028 + line * line * 0.004);
      const eased = blurCircle(radii, 1 + line * 2.2);
      const points = shore.map(([x, y], bin): Pt => {
        const length = radii[bin]! || 1; const out = Math.max(eased[bin]! + offset, radii[bin]! + offset * 0.7);
        const angle = (bin / STORY_BINS) * Math.PI * 2;
        return radii[bin]! > 1e-6 ? [cx + ((x - cx) / length) * out, cy + ((y - cy) / length) * out] : [cx + Math.sin(angle) * out, cy - Math.cos(angle) * out];
      }).filter((_, index) => index % 2 === 0);
      water.push(`<path transform="translate(${num(spot.x)} ${num(spot.y)})" d="${splinePath(points, true)}" stroke-opacity="${(0.62 * (1 - line / 7) ** 1.5).toFixed(2)}"/>`);
    }

    // A contour for each step of the shared calendar, and closer ones on an island too young for many of those.
    const born = share(storyDay(recording.span.from)) * STEPS;
    const died = share(storyDay(recording.span.to) + 1) * STEPS;
    const pitch = Math.min(1, (died - born) / 16);
    const bands: { step: number; ring: number; heavy: boolean }[] = [];
    let inner = 0;
    const room = (ring: number, from: number) => {
      let sum = 0;
      for (let bin = 0; bin < STORY_BINS; bin += 4) sum += island.reach(ring, bin) - island.reach(from, bin);
      return (sum / (STORY_BINS / 4)) * scale;
    };
    const levels = pitch < 1 ? Array.from({ length: 16 }, (_, index) => born + (index + 1) * pitch)
      : Array.from({ length: STEPS }, (_, index) => index + 1).filter((step) => step > born && step < died).concat(died);
    levels.forEach((step, index) => {
      const last = index === levels.length - 1;
      const ring = last ? rings : ringOn(recording, start + (step / STEPS) * days);
      const grown = room(ring, inner);
      if (grown < 1e-6 || (grown < 0.75 && room(rings, ring) > 1e-6)) return;
      bands.push({ step, ring, heavy: (pitch < 1 ? index + 1 : Math.round(step)) % 5 === 0 }); inner = ring;
    });
    const parts: string[] = [];
    for (let index = bands.length - 1; index >= 0; index -= 1) {
      const { step, ring, heavy } = bands[index]!;
      const colour = colourOf(step);
      const id = `i${which}-${index}`;
      defs.push(`<path id="${id}" d="${splinePath(coast(ring, every), true)}"/>`);
      const lift = Math.min(1.3, 0.6 + spot.r / 200);
      parts.push(growth.at(step, `<use href="#${id}" x="${num(lift)}" y="${num(lift)}" fill="${hex(mix(colour, look.shadow, look.dark ? 0.66 : 0.55))}"/>` +
        `<use href="#${id}" x="${num(-lift)}" y="${num(-lift)}" fill="${hex(mix(colour, look.light, look.dark ? 0.34 : 0.55))}"/>` +
        `<use href="#${id}" fill="${hex(colour)}" stroke="${ink}" stroke-opacity="${heavy ? 0.7 : 0.34}" stroke-width="${heavy ? 1 : 0.5}"/>`, true));
    }
    parts.push(growth.at(born, `<circle cx="${num(cx)}" cy="${num(cy)}" r="2" fill="${hex(look.light)}" stroke="${ink}" stroke-width=".8"/>`));
    land.push(`<g transform="translate(${num(spot.x)} ${num(spot.y)})">${parts.join("")}</g>`);
    const { label, fact } = words[which]!;
    // The width of a long name is a guess until a font draws it, so it is held to the room it was given.
    const held = label.length > 12 ? ` textLength="${num(measure(label, sheet.name))}" lengthAdjust="spacingAndGlyphs"` : "";
    names.push(growth.at(born, `<text x="${num(spot.x)}" y="${num(spot.y + spot.r + sheet.name * 0.86)}" font-family="${SERIF}" font-style="italic" font-size="${num(sheet.name)}" fill="${look.text}"${held}>${escapeXml(label)}</text>` +
      `<text x="${num(spot.x)}" y="${num(spot.y + spot.r + sheet.name * 0.92 + sheet.fact * 1.3)}" font-family="${SANS}" font-size="${num(sheet.fact)}" fill="${look.muted}">${escapeXml(fact)}</text>`));
  });

  const from = storyDate(start); const to = storyDate(end);
  const label = `${title}: ${byName.map((recording) => clean(recording.repo)).join(", ")}, drawn as islands in one sea, ${from} to ${to}`;
  // Of a very long history GitHub may not say which commit is the first; one such island is enough to say so.
  const summit = storySummit({ moments: byName.flatMap(({ moments }) => moments) });
  const description = [
    `Each island is the Git history of one project, seen from above. Its summit is ${summit} and its shore is the last day recorded. A project in which no file changed has no land.`,
    `A colour is the same date on every island, from ${formatDate(from)} to ${formatDate(to)}. An island is one step wider for ten times the commits. Its place in the sea means nothing.`,
    ...byName.map((recording) => `${clean(recording.repo)}: ${group(recording.commits)} ${recording.commits === 1 ? "commit" : "commits"}, ${recording.span.from} to ${recording.span.to}.`),
  ].join(" ");

  const strip = { x: edge, y: sheet.strip, w: width - edge * 2, h: 9 };
  const cell = strip.w / STEPS;
  const swatches = Array.from({ length: STEPS }, (_, index) => `<rect x="${num(strip.x + index * cell)}" y="${strip.y}" width="${num(cell + (index < STEPS - 1 ? 1 : 0))}" height="${strip.h}" fill="${hex(colourOf(index + 1))}"/>`).join("");
  const marks = calendar(start, days, sheet.dates).map((mark) => `<path d="M${num(strip.x + mark.at * strip.w)} ${strip.y + strip.h}v5" stroke="${look.muted}" stroke-width="1"/><text x="${num(strip.x + mark.at * strip.w)}" y="${strip.y + strip.h + 7 + sheet.mark}" text-anchor="${mark.at === 0 ? "start" : mark.at === 1 ? "end" : "middle"}">${mark.text}</text>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(label)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<title>${escapeXml(label)}</title><desc>${escapeXml(description)}</desc>${growth.style()}<defs><radialGradient id="g"><stop offset=".3" stop-color="${hex(look.glow)}" stop-opacity="${look.glowAlpha}"/><stop offset="1" stop-color="${hex(look.glow)}" stop-opacity="0"/></radialGradient>${defs.join("")}</defs>` +
    `<rect width="${width}" height="${height}" fill="${look.sea}"/>` +
    `<path d="${grid(sheet)}" fill="none" stroke="${hex(look.water)}" stroke-opacity="${look.dark ? 0.07 : 0.12}" stroke-width=".6"/>` +
    `<g fill="none" stroke="${hex(look.water)}" stroke-width=".7">${water.join("")}</g>` +
    `<g stroke-linejoin="round">${land.join("")}</g><g text-anchor="middle">${names.join("")}</g>` +
    `<rect x="20" y="20" width="${width - 40}" height="${height - 40}" fill="none" stroke="${look.frame}" stroke-opacity=".5" stroke-width="1.2"/>` +
    `<text x="${edge}" y="${num(54 + sheet.title.size)}" font-family="${SERIF}" font-size="${sheet.title.size}" font-weight="700" fill="${look.text}">${escapeXml(title)}</text>` +
    `<text x="${edge}" y="${num(54 + sheet.title.size * 1.73)}" font-family="${SERIF}" font-style="italic" font-size="${num(sheet.title.size / 2)}" fill="${look.text}">${from.slice(0, 4) === to.slice(0, 4) ? to.slice(0, 4) : `${from.slice(0, 4)} to ${to.slice(0, 4)}`}, in one sea</text>` +
    [`Summit: ${summit}.`, "Colour: when the land rose, as below.", "One step wider: ten times the commits."]
      .map((line, index) => `<text x="${edge}" y="${num(54 + sheet.title.size * 1.73 + sheet.note * (2.5 + index * 1.42))}" font-family="${SANS}" font-size="${sheet.note}" fill="${look.muted}">${line}</text>`).join("") +
    `${swatches}${growth.hand(strip.x, strip.y + 1, strip.w, look.text)}<g font-family="${MONO}" font-size="${sheet.mark}" fill="${look.muted}">${marks}</g>` +
    "</svg>";
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function grid({ width, height }: Sheet): string {
  let out = "";
  for (let x = 60; x < width - 20; x += 60) out += `M${x} 20V${height - 20}`;
  for (let y = 60; y < height - 20; y += 60) out += `M20 ${y}H${width - 20}`;
  return out;
}

/** Dates under the strip: years, or months for a short span. */
function calendar(start: number, days: number, most: number): readonly { text: string; at: number }[] {
  const [year, month] = storyDate(start).split("-").map(Number) as [number, number];
  const monthly = days < 800;
  const marks: { text: string; at: number }[] = [];
  for (let step = 1; step < 1200; step += 1) {
    const date = new Date(monthly ? Date.UTC(year, month - 1 + step, 1) : Date.UTC(year + step, 0, 1));
    const at = (date.getTime() / 86_400_000 - start) / days;
    if (at > 0.98) break;
    if (at > 0.02) marks.push({ at, text: monthly ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}` : String(date.getUTCFullYear()) });
  }
  // Too short for a month to begin in it: the first and the last day.
  if (marks.length === 0) return [{ at: 0, text: formatDate(storyDate(start)) }, { at: 1, text: formatDate(storyDate(start + days - 1)) }];
  const every = Math.max(1, Math.ceil(marks.length / most));
  return marks.filter((_, index) => index % every === 0);
}
