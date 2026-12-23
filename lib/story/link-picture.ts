import { STORY_BINS } from "@commit-atlas/core/story";
import { buildStoryIslandFromRadii, lookFor, mix, ramp, type StoryIsland } from "@commit-atlas/svg/story";
import { NAME_FONT, TEXT_FONT, type GlyphFont } from "./link-picture-glyphs";
import type { StoryOutline } from "./outline";
import { encodePng } from "./png";
import { circle, Raster, type Colour } from "./raster";

/**
 * The picture a shared link to any repository's story shows.
 *
 * A link can be written by hand, so the picture holds no number and no date: only the name in the
 * address, fixed words, and the shape the link carries.
 */
export const LINK_PICTURE = { width: 1200, height: 630 } as const;

const LOOK = lookFor("ember");
const SEA: Colour = [8, 13, 18];
const TEXT: Colour = [234, 241, 228];
const MUTED: Colour = [148, 166, 160];
const ACCENT: Colour = [242, 150, 86];
const WATER: Colour = [72, 176, 166];
const SHELF: Colour = [16, 96, 104];
const COAST: Colour = [128, 206, 160];
const SHADE: Colour = [3, 9, 12];
const PALE: Colour = [255, 244, 222];

/** The column of words, and the box the island is fitted into. */
const LEFT = 64;
const COLUMN = 436;
const BOX = { x0: 540, y0: 62, x1: 1146, y1: 566 };
/** The chart is seen at a slant, and each age stands higher than the one after it. */
const SQUASH = 0.7;
const LIFT = 0.34;
/** Fine contours drawn between two carried by the link. */
const BETWEEN = 2;

export async function drawLinkPicture({ repo, outline }: { readonly repo: string; readonly outline: StoryOutline | null }): Promise<Uint8Array<ArrayBuffer>> {
  const raster = new Raster(LINK_PICTURE.width, LINK_PICTURE.height, SEA);
  // The words' colours take their places in the palette before the drawing can fill it.
  for (const colour of [TEXT, MUTED, ACCENT]) for (let share = 1; share <= 4; share += 1) raster.colour(mix(SEA, colour, share / 4));
  if (outline) drawIsland(raster, repo, outline);
  else drawOpenSea(raster, repo);
  drawWords(raster, repo);
  return encodePng(raster.data, raster.width, raster.height, raster.palette);
}

/** Placing a point costs far more than smoothing between two, so only every second or third bin is placed. */
const POINTS = 48;
/** Each placed point becomes this many on screen. */
const SMOOTH = 4;

/** Points of one shore on the chart. */
function shoreOf(island: StoryIsland, ring: number): Float64Array {
  const points = new Float64Array(POINTS * 2);
  for (let point = 0; point < POINTS; point += 1) {
    const [x, y] = island.place(ring, (point * STORY_BINS) / POINTS);
    points[point * 2] = x;
    points[point * 2 + 1] = y;
  }
  return points;
}

function refine(points: Float64Array): Float64Array {
  const size = points.length / 2;
  const out = new Float64Array(size * SMOOTH * 2);
  for (let index = 0; index < size; index += 1) {
    for (let axis = 0; axis < 2; axis += 1) {
      const a = points[((index + size - 1) % size) * 2 + axis]!;
      const b = points[index * 2 + axis]!;
      const c = points[((index + 1) % size) * 2 + axis]!;
      const d = points[((index + 2) % size) * 2 + axis]!;
      for (let step = 0; step < SMOOTH; step += 1) {
        const t = step / SMOOTH;
        out[(index * SMOOTH + step) * 2 + axis] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)));
      }
    }
  }
  return out;
}

const toScreen = (points: Float64Array, ox: number, oy: number, scale: number, squash: number): Float64Array =>
  points.map((value, index) => (index % 2 === 0 ? ox + value * scale : oy + value * scale * squash));

/** A clockwise contour on screen with every point moved `by` pixels outward. */
function grown(points: Float64Array, by: number): Float64Array {
  const size = points.length;
  return points.map((value, index) => {
    const x = index - (index % 2);
    const before = (x + size - 2) % size;
    const after = (x + 2) % size;
    const dx = points[after]! - points[before]!;
    const dy = points[after + 1]! - points[before + 1]!;
    return value + ((index % 2 === 0 ? dy : -dx) / (Math.hypot(dx, dy) || 1)) * by;
  });
}

/** The coast pushed `offset` chart units out to sea, rounder the further it goes. */
function offshore(coast: Float64Array, offset: number, blur: number): Float64Array {
  const size = coast.length / 2;
  const radii = Array.from({ length: size }, (_, point) => Math.hypot(coast[point * 2]!, coast[point * 2 + 1]!));
  const span = Math.ceil((blur * 2 * size) / STORY_BINS);
  const out = new Float64Array(size * 2);
  for (let point = 0; point < size; point += 1) {
    let sum = 0; let total = 0;
    for (let step = -span; step <= span; step += 1) {
      const weight = span + 1 - Math.abs(step);
      sum += radii[(point + step + size) % size]! * weight;
      total += weight;
    }
    const radius = radii[point]!;
    const distance = Math.max(sum / total + offset, radius + offset * 0.7);
    const angle = (point / size) * Math.PI * 2;
    const ux = radius > 1e-6 ? coast[point * 2]! / radius : Math.sin(angle);
    const uy = radius > 1e-6 ? coast[point * 2 + 1]! / radius : -Math.cos(angle);
    out[point * 2] = ux * distance;
    out[point * 2 + 1] = uy * distance;
  }
  return out;
}

function drawIsland(raster: Raster, repo: string, outline: StoryOutline): void {
  const island = buildStoryIslandFromRadii(repo, outline.contours);
  const count = island.rings;
  const shores = Array.from({ length: count }, (_, index) => shoreOf(island, index + 1));
  const coast = shores[count - 1]!;
  const summit = new Float64Array(POINTS * 2);
  const all = [summit, ...shores];
  /** Height of a contour above the sea, in chart units: `level` 0 is the summit, `count` the shore. */
  const height = (level: number) => LIFT * (1 - level / count);

  let left = Infinity; let right = -Infinity; let top = -LIFT; let bottom = -Infinity;
  for (let level = 1; level <= count; level += 1) {
    const points = all[level]!;
    for (let point = 0; point < POINTS; point += 1) {
      const x = points[point * 2]!;
      const y = points[point * 2 + 1]! * SQUASH - height(level);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  const scale = Math.min((BOX.x1 - BOX.x0) / (right - left), (BOX.y1 - BOX.y0) / (bottom - top));
  const ox = (BOX.x0 + BOX.x1) / 2 - ((left + right) / 2) * scale;
  const oy = (BOX.y0 + BOX.y1) / 2 - ((top + bottom) / 2) * scale;
  const sea = (points: Float64Array) => refine(toScreen(points, ox, oy, scale, SQUASH));

  // Sea: three shelves of lighter water, then contours that fade as they leave the coast.
  for (const [offset, blur, share] of [[0.2, 9, 0.1], [0.11, 5, 0.19], [0.05, 2, 0.3]] as const) {
    raster.fill([sea(offshore(coast, offset, blur))], raster.colour(mix(SEA, SHELF, share)));
  }
  for (let index = 0; index < 9; index += 1) {
    const offset = 0.028 + index * 0.026 + index * index * 0.0028;
    const colour = raster.colour(mix(SEA, WATER, 0.34 * (1 - index / 10) ** 1.3));
    raster.stroke(sea(offshore(coast, offset, 1 + index * 1.4)), colour, 1.1);
  }

  const shore = sea(coast);
  // A glow round the coast: the coast grown a little, which the land then covers all but the rim of.
  raster.fill([grown(shore, 4.5)], raster.colour(mix(SEA, COAST, 0.3)));

  // Land, from the shore up to the summit, each step standing on a dark wall.
  const screen = all.map((points) => refine(toScreen(points, ox, oy, scale, SQUASH)));
  const wall = Math.min(4, ((LIFT * scale) / (count * BETWEEN)) * 0.8);
  for (let level = count; level >= 1; level -= 1) {
    const outer = screen[level]!;
    const inner = screen[level - 1]!;
    for (let step = 0; step < BETWEEN; step += 1) {
      const share = step / BETWEEN;
      const at = level - share;
      const lift = height(at) * scale;
      const layer = outer.map((value, index) => value + (inner[index]! - value) * share - (index % 2 === 0 ? 0 : lift));
      // The shore takes the first colour of the ramp and the highest layer its last.
      const land = ramp(LOOK.ramp, (count - at) / (count - 1 / BETWEEN)) as Colour;
      // The wall is a line just under the layer's edge; the layer then covers all but its near side.
      raster.stroke(layer, raster.colour(mix(land, SHADE, 0.5)), wall + 0.7, wall / 2, true);
      raster.fill([layer], raster.colour(land));
      // A bright line at the shore, under everything that stands on it, and a dark one around the other
      // contours the link carries. The finer layers show only their wall.
      if (step === 0) {
        if (level === count) raster.stroke(layer, raster.colour(COAST), 1.8);
        else raster.stroke(layer, raster.colour(mix(land, SHADE, 0.4)), 1.2);
      }
    }
  }
  // On the highest layer, which stands a little under the true summit.
  const peak = oy - height(1 / BETWEEN) * scale;
  raster.fill([circle(ox, peak, 8.5)], raster.colour(SHADE));
  raster.fill([circle(ox, peak, 6)], raster.colour(PALE));
  raster.fill([circle(ox, peak, 2.4)], raster.colour(SHADE));
}

/** No outline came with the link: water where the island will rise, ringed as the repository's own bend has it. */
function drawOpenSea(raster: Raster, repo: string): void {
  const rings = Array.from({ length: 9 }, (_, index) => {
    const radius = 0.09 + index * 0.078 + index * index * 0.004;
    return Array.from({ length: STORY_BINS }, () => radius);
  });
  const island = buildStoryIslandFromRadii(repo, rings);
  const ox = 850;
  const oy = 320;
  const sea = (ring: number) => refine(toScreen(shoreOf(island, ring), ox, oy, 370, SQUASH));
  for (const [ring, share] of [[5, 0.1], [3, 0.18], [1, 0.3]] as const) raster.fill([sea(ring)], raster.colour(mix(SEA, SHELF, share)));
  for (let ring = 1; ring <= rings.length; ring += 1) {
    raster.stroke(sea(ring), raster.colour(mix(SEA, WATER, 0.72 * (1 - (ring - 1) / 11) ** 1.2)), 1.4);
  }
  raster.stroke(circle(ox, oy, 9, 9 * SQUASH), raster.colour(mix(SEA, PALE, 0.7)), 1.6);
}

// ---- words ------------------------------------------------------------------------------------

function drawWords(raster: Raster, repo: string): void {
  const slash = repo.indexOf("/");
  const owner = slash > 0 ? repo.slice(0, slash) : "";
  const name = printable(NAME_FONT, slash > 0 ? repo.slice(slash + 1) : repo);
  const { lines, size } = fitName(name);
  const leading = size * 0.98;

  const ownerSize = owner ? Math.max(22, Math.min(32, (COLUMN / Math.max(1, measure(TEXT_FONT, `${owner} /`, 1))))) : 0;
  const block = (owner ? ownerSize + 18 : 0) + size * 0.8 + leading * (lines.length - 1) + 128;
  let y = Math.round((LINK_PICTURE.height - block) / 2) - 10;
  if (owner) {
    y += ownerSize;
    text(raster, TEXT_FONT, `${truncate(TEXT_FONT, printable(TEXT_FONT, owner), ownerSize, COLUMN - measure(TEXT_FONT, " /", ownerSize))} /`, LEFT, y, ownerSize, raster.colour(MUTED));
    y += 18;
  }
  y += size * 0.8;
  lines.forEach((line, index) => text(raster, NAME_FONT, line, LEFT - size * 0.02, y + index * leading, size, raster.colour(TEXT)));
  y += leading * (lines.length - 1) + Math.max(48, size * 0.36);
  raster.fill([[LEFT, y, LEFT + 64, y, LEFT + 64, y + 4, LEFT, y + 4]], raster.colour(ACCENT));
  y += 52;
  text(raster, TEXT_FONT, "Open it and watch it rise", LEFT, y, 29, raster.colour(mix(MUTED, TEXT, 0.7)));
  text(raster, TEXT_FONT, "CommitAtlas", LEFT, LINK_PICTURE.height - 46, 22, raster.colour(MUTED));
}

/** The largest size at which the name fits: one line while large, up to three as it shrinks. */
function fitName(name: string): { lines: string[]; size: number } {
  const smallest = 42;
  for (let size = 136; size > smallest; size -= 4) {
    const lines = wrap(name, size);
    if (lines.length <= (size >= 80 ? 1 : size >= 58 ? 2 : 3)) return { lines, size };
  }
  const lines = wrap(name, smallest);
  if (lines.length <= 3) return { lines, size: smallest };
  return { lines: [...lines.slice(0, 2), truncate(NAME_FONT, lines.slice(2).join(""), smallest, COLUMN)], size: smallest };
}

/** Breaks after `-`, `_` or `.` where that still fills most of the line, and anywhere otherwise. */
function wrap(name: string, size: number): string[] {
  const lines: string[] = [];
  let rest = name;
  while (rest && measure(NAME_FONT, rest, size) > COLUMN) {
    let fits = 1;
    while (fits < rest.length && measure(NAME_FONT, rest.slice(0, fits + 1), size) <= COLUMN) fits += 1;
    let cut = fits;
    for (let index = fits; index > fits * 0.45; index -= 1) {
      if ("-_.".includes(rest[index - 1]!)) { cut = index; break; }
    }
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) lines.push(rest);
  return lines;
}

function truncate(font: GlyphFont, value: string, size: number, maxWidth: number): string {
  if (measure(font, value, size) <= maxWidth) return value;
  let kept = value;
  while (kept.length > 1 && measure(font, `${kept}…`, size) > maxWidth) kept = kept.slice(0, -1);
  return `${kept}…`;
}

/** Only the characters whose shapes were taken from the font; a repository name has no others. */
const printable = (font: GlyphFont, value: string): string => Array.from(value).filter((character) => Object.hasOwn(font.glyphs, character)).join("");

const kerningOf = new Map<GlyphFont, Map<string, number>>();
function kern(font: GlyphFont, left: string, right: string): number {
  let pairs = kerningOf.get(font);
  if (!pairs) {
    pairs = new Map();
    for (const [first, list] of Object.entries(font.kerning)) {
      for (const entry of list.split(",")) pairs.set(first + entry[0], Number(entry.slice(1)));
    }
    kerningOf.set(font, pairs);
  }
  return pairs.get(left + right) ?? 0;
}

function measure(font: GlyphFont, value: string, size: number): number {
  let width = 0; let previous = "";
  for (const character of value) {
    width += (font.glyphs[character]?.[0] ?? 0) + (previous ? kern(font, previous, character) : 0);
    previous = character;
  }
  return (width * size) / 1000;
}

type Point = readonly [number, number, boolean];
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const outlines = new Map<string, readonly (readonly Point[])[]>();

/** Unpacks an outline written by scripts/link-picture-glyphs.mjs. */
function contoursOf(packed: string): readonly (readonly Point[])[] {
  const known = outlines.get(packed);
  if (known) return known;
  let at = 0; let x = 0; let y = 0;
  const read = () => {
    let value = 0; let place = 1; let digit: number;
    do {
      digit = DIGITS.indexOf(packed[at++]!);
      value += (digit % 32) * place;
      place *= 32;
    } while (digit >= 32);
    return value;
  };
  const signed = (value: number) => (value % 2 === 0 ? value / 2 : -(value + 1) / 2);
  const contours: Point[][] = [[]];
  while (at < packed.length) {
    if (packed[at] === "!") { contours.push([]); at += 1; continue; }
    const first = read();
    x += signed(Math.floor(first / 2));
    y += signed(read());
    contours[contours.length - 1]!.push([x, y, first % 2 === 1]);
  }
  const whole = contours.filter((contour) => contour.length > 1);
  outlines.set(packed, whole);
  return whole;
}

/** One TrueType contour as a polygon: two off-curve points in a row have an on-curve point between them. */
function flatten(points: readonly Point[], x: number, y: number, scale: number, steps: number): number[] {
  const size = points.length;
  const out: number[] = [];
  const between = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true];
  const startAt = points.findIndex((point) => point[2]);
  const start = startAt >= 0 ? points[startAt]! : between(points[0]!, points[1]!);
  const from = startAt >= 0 ? startAt + 1 : 1;
  let pen = start;
  let control: Point | null = null;
  const emit = (px: number, py: number) => { out.push(x + px * scale, y - py * scale); };
  const to = (end: Point) => {
    if (control) {
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps; const u = 1 - t;
        emit(u * u * pen[0] + 2 * u * t * control[0] + t * t * end[0], u * u * pen[1] + 2 * u * t * control[1] + t * t * end[1]);
      }
    } else {
      emit(end[0], end[1]);
    }
    pen = end;
    control = null;
  };
  for (let index = 0; index < size; index += 1) {
    const point = points[(from + index) % size]!;
    if (point[2]) to(point);
    else {
      if (control) to(between(control, point));
      control = point;
    }
  }
  if (control) to(start);
  return out;
}

function text(raster: Raster, font: GlyphFont, value: string, x: number, baseline: number, size: number, colour: number): void {
  const scale = size / 1000;
  const steps = Math.min(10, Math.max(3, Math.ceil(size / 14)));
  const shapes: number[][] = [];
  let pen = x; let previous = "";
  for (const character of value) {
    const glyph = font.glyphs[character];
    if (!glyph) continue;
    if (previous) pen += kern(font, previous, character) * scale;
    for (const contour of contoursOf(glyph[1])) shapes.push(flatten(contour, pen, baseline, scale, steps));
    pen += glyph[0] * scale;
    previous = character;
  }
  raster.fill(shapes, colour);
}
