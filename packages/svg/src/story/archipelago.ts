import { STORY_BINS, storyDate, storyDay, type StoryRecording } from "@commit-atlas/core/story";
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
  readonly motion?: "still" | "grow";
  /** The words on the chart. Default: the number of projects. */
  readonly title?: string;
}
export interface StoryArchipelagoSpot {
  readonly repo: string;
  /** Centre and radius of the water around the island, in chart units of 1200 by 630. */
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export const MAX_ARCHIPELAGO = 12;
const WIDTH = 1200;
const HEIGHT = 630;
const SEA = { x0: 40, y0: 40, x1: 1160, y1: 520 } as const;
/** The title and the three lines under it stand in the upper left corner of the sea. */
const TITLE = { width: 330, size: 44, foot: 232 } as const;
/** Steps of the shared calendar. */
const STEPS = 44;

/** Radius in arbitrary units: one step wider for ten times the commits. */
const breadth = (recording: StoryRecording): number => 1 + Math.log10(Math.max(1, recording.commits));

/**
 * Places the islands: the widest first, each next one as near to the others as it fits. The scale is the
 * largest at which all of them fit, so the same projects always give the same chart.
 */
export function placeStoryArchipelago(recordings: readonly StoryRecording[], title = titleOf(recordings)): readonly StoryArchipelagoSpot[] {
  if (recordings.length < 1 || recordings.length > MAX_ARCHIPELAGO) throw new Error(`An archipelago holds 1 to ${MAX_ARCHIPELAGO} projects`);
  if (new Set(recordings.map((recording) => recording.repo.toLowerCase())).size !== recordings.length) throw new Error("The same project is given twice");
  const order = [...recordings].sort((a, b) => b.commits - a.commits || (a.repo < b.repo ? -1 : 1));
  // Room below each island for its name.
  const gap = 10; const name = 44;
  const titleEdge = 60 + Math.max(300, measure(title, TITLE.size) * 1.08);
  /** `apart` spreads the islands over the sea; without it they lie close, which fits larger ones. */
  const attempt = (scale: number, apart: boolean): StoryArchipelagoSpot[] | null => {
    const placed: StoryArchipelagoSpot[] = [];
    for (const recording of order) {
      const r = breadth(recording) * scale;
      const wide = Math.max(r, nameWidth(recording) / 2);
      let best: StoryArchipelagoSpot | null = null; let cost = Infinity;
      for (let y = SEA.y0 + r; y <= SEA.y1 - r - name; y += 8) {
        for (let x = SEA.x0 + wide; x <= SEA.x1 - wide; x += 8) {
          if (x - wide < titleEdge && y - r < TITLE.foot) continue;
          if (placed.some((other) => {
            const own = Math.max(other.r, nameWidth(recordings.find((item) => item.repo === other.repo)!) / 2);
            const near = Math.hypot(other.x - x, other.y - y) < other.r + r + gap;
            // A name is a box under its island, and no other island may touch it.
            const under = (a: { x: number; y: number; r: number }, half: number, b: { x: number; y: number; r: number }, reach: number) =>
              Math.abs(a.x - b.x) < half + reach + gap && b.y + b.r + name > a.y + a.r && b.y - b.r < a.y + a.r + name;
            return near || under(other, own, { x, y, r }, wide) || under({ x, y, r }, wide, other, own);
          })) continue;
          const middle = Math.hypot((x - 690) / 1.5, y - 262);
          const spread = placed.reduce((sum, other) => sum + 9000 / Math.max(60, Math.hypot(other.x - x, other.y - y) - other.r - r), 0);
          const worth = placed.length === 0 || !apart ? middle : middle * 0.3 + spread;
          if (worth < cost - 1e-9) { cost = worth; best = { repo: recording.repo, x, y, r }; }
        }
      }
      if (!best) return null;
      placed.push(best);
    }
    return placed;
  };
  let found: StoryArchipelagoSpot[] | null = null;
  for (let scale = 44; !found && scale > 4; scale *= 0.94) found = attempt(scale, true) ?? attempt(scale, false);
  if (!found) throw new Error("These projects do not fit in one sea");
  return recordings.map((recording) => found.find((spot) => spot.repo === recording.repo)!);
}

const titleOf = (recordings: readonly StoryRecording[], given?: string) => truncate(
  clean(given ?? "") || (recordings.length === 1 ? "One project" : `${NUMBERS[recordings.length] ?? "No"} projects`), TITLE.width, TITLE.size);
const nameOf = (recording: StoryRecording) => clean(recording.repo.slice(recording.repo.indexOf("/") + 1));
const labelOf = (recording: StoryRecording) => truncate(nameOf(recording), 190, 21);
const factOf = (recording: StoryRecording) => `${recording.span.from.slice(0, 4)}, ${group(recording.commits)} ${recording.commits === 1 ? "commit" : "commits"}`;
const nameWidth = (recording: StoryRecording) => Math.max(measure(labelOf(recording), 21), measure(factOf(recording), 13)) + 12;

export function renderStoryArchipelago(recordings: readonly StoryRecording[], options: StoryArchipelagoOptions = {}): string {
  const title = titleOf(recordings, options.title);
  const spots = placeStoryArchipelago(recordings, title);
  const look = lookFor(options.theme !== undefined && options.theme in themes ? options.theme : "ember");
  const start = Math.min(...recordings.map((recording) => storyDay(recording.span.from)));
  const end = Math.max(...recordings.map((recording) => storyDay(recording.span.to)));
  const days = Math.max(1, end + 1 - start);
  const share = (day: number) => Math.min(1, Math.max(0, (day - start) / days));
  const growth = new Growth(options.motion === "grow", STEPS, "0 0");
  const ink = hex(look.shadow);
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
    const every = spot.r > 90 ? 1 : 2;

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
      const ring = last ? rings : Math.min(rings, (start + (step / STEPS) * days - storyDay(recording.span.from)) / recording.stepDays);
      const grown = room(ring, inner);
      if (grown < 1e-6 || (grown < 0.75 && room(rings, ring) > 1e-6)) return;
      bands.push({ step, ring, heavy: (pitch < 1 ? index + 1 : Math.round(step)) % 5 === 0 }); inner = ring;
    });
    const parts: string[] = [];
    for (let index = bands.length - 1; index >= 0; index -= 1) {
      const { step, ring, heavy } = bands[index]!;
      const colour = ramp(look.ramp, 1 - (step - pitch / 2) / STEPS);
      const id = `i${which}-${index}`;
      defs.push(`<path id="${id}" d="${splinePath(coast(ring, every), true)}"/>`);
      const lift = Math.min(1.3, 0.6 + spot.r / 200);
      parts.push(growth.at(step, `<use href="#${id}" x="${num(lift)}" y="${num(lift)}" fill="${hex(mix(colour, look.shadow, look.dark ? 0.66 : 0.55))}"/>` +
        `<use href="#${id}" x="${num(-lift)}" y="${num(-lift)}" fill="${hex(mix(colour, look.light, look.dark ? 0.34 : 0.55))}"/>` +
        `<use href="#${id}" fill="${hex(colour)}" stroke="${ink}" stroke-opacity="${heavy ? 0.7 : 0.34}" stroke-width="${heavy ? 1 : 0.5}"/>`, true));
    }
    parts.push(growth.at(born, `<circle cx="${num(cx)}" cy="${num(cy)}" r="2" fill="${hex(look.light)}" stroke="${ink}" stroke-width=".8"/>`));
    land.push(`<g transform="translate(${num(spot.x)} ${num(spot.y)})">${parts.join("")}</g>`);
    names.push(growth.at(born, `<text x="${num(spot.x)}" y="${num(spot.y + spot.r + 18)}" font-family="${SERIF}" font-style="italic" font-size="21" fill="${look.text}">${escapeXml(labelOf(recording))}</text>` +
      `<text x="${num(spot.x)}" y="${num(spot.y + spot.r + 36)}" font-family="${SANS}" font-size="13" fill="${look.muted}">${escapeXml(factOf(recording))}</text>`));
  });

  const from = storyDate(start); const to = storyDate(end);
  const label = `${title}: ${byName.map((recording) => clean(recording.repo)).join(", ")}, drawn as islands in one sea, ${from} to ${to}`;
  const description = [
    "Each island is the Git history of one project, seen from above. Its summit is the first commit and its shore is the last day recorded.",
    `A colour is the same date on every island, from ${formatDate(from)} to ${formatDate(to)}. An island is one step wider for ten times the commits. Its place in the sea means nothing.`,
    ...byName.map((recording) => `${clean(recording.repo)}: ${group(recording.commits)} ${recording.commits === 1 ? "commit" : "commits"}, ${recording.span.from} to ${recording.span.to}.`),
  ].join(" ");

  const strip = { x: 60, y: 566, w: WIDTH - 120, h: 9 };
  const cell = strip.w / STEPS;
  const swatches = Array.from({ length: STEPS }, (_, index) => `<rect x="${num(strip.x + index * cell)}" y="${strip.y}" width="${num(cell + (index < STEPS - 1 ? 1 : 0))}" height="${strip.h}" fill="${hex(ramp(look.ramp, 1 - (index + 0.5) / STEPS))}"/>`).join("");
  const marks = calendar(start, days).map((mark) => `<path d="M${num(strip.x + mark.at * strip.w)} ${strip.y + strip.h}v5" stroke="${look.muted}" stroke-width="1"/><text x="${num(strip.x + mark.at * strip.w)}" y="${strip.y + strip.h + 19}" text-anchor="middle">${mark.text}</text>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(label)}" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}">` +
    `<title>${escapeXml(label)}</title><desc>${escapeXml(description)}</desc>${growth.style()}<defs><radialGradient id="g"><stop offset=".3" stop-color="${hex(look.glow)}" stop-opacity="${look.glowAlpha}"/><stop offset="1" stop-color="${hex(look.glow)}" stop-opacity="0"/></radialGradient>${defs.join("")}</defs>` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${look.sea}"/>` +
    `<path d="${grid()}" fill="none" stroke="${hex(look.water)}" stroke-opacity="${look.dark ? 0.07 : 0.12}" stroke-width=".6"/>` +
    `<g fill="none" stroke="${hex(look.water)}" stroke-width=".7">${water.join("")}</g>` +
    `<g stroke-linejoin="round">${land.join("")}</g><g text-anchor="middle">${names.join("")}</g>` +
    `<rect x="20" y="20" width="${WIDTH - 40}" height="${HEIGHT - 40}" fill="none" stroke="${look.frame}" stroke-opacity=".5" stroke-width="1.2"/>` +
    `<text x="60" y="98" font-family="${SERIF}" font-size="44" font-weight="700" fill="${look.text}">${escapeXml(title)}</text>` +
    `<text x="60" y="130" font-family="${SERIF}" font-style="italic" font-size="22" fill="${look.text}">${from.slice(0, 4) === to.slice(0, 4) ? to.slice(0, 4) : `${from.slice(0, 4)} to ${to.slice(0, 4)}`}, in one sea</text>` +
    ["Summit: the first commit.", "Colour: when the land rose, as below.", "One step wider: ten times the commits."]
      .map((line, index) => `<text x="60" y="${166 + index * 21}" font-family="${SANS}" font-size="14.5" fill="${look.muted}">${line}</text>`).join("") +
    `${swatches}${growth.hand(strip.x, strip.y + 1, strip.w, look.text)}<g font-family="${MONO}" font-size="12" fill="${look.muted}">${marks}</g>` +
    "</svg>";
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function grid(): string {
  let out = "";
  for (let x = 60; x < WIDTH - 20; x += 60) out += `M${x} 20V${HEIGHT - 20}`;
  for (let y = 60; y < HEIGHT - 20; y += 60) out += `M20 ${y}H${WIDTH - 20}`;
  return out;
}

/** Up to about ten dates under the strip: years, or months for a short span. */
function calendar(start: number, days: number): readonly { text: string; at: number }[] {
  const [year, month] = storyDate(start).split("-").map(Number) as [number, number];
  const monthly = days < 800;
  const marks: { text: string; at: number }[] = [];
  for (let step = 1; step < 1200; step += 1) {
    const date = new Date(monthly ? Date.UTC(year, month - 1 + step, 1) : Date.UTC(year + step, 0, 1));
    const at = (date.getTime() / 86_400_000 - start) / days;
    if (at > 0.98) break;
    if (at > 0.02) marks.push({ at, text: monthly ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}` : String(date.getUTCFullYear()) });
  }
  const every = Math.max(1, Math.ceil(marks.length / 11));
  return marks.filter((_, index) => index % every === 0);
}
