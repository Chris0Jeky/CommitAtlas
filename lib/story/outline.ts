import { STORY_BINS, type StoryRecording } from "@commit-atlas/core/story";
import { buildStoryIsland } from "@commit-atlas/svg/story";

/**
 * The outline of an island, small enough to travel in a link (`?i=<code>`).
 *
 * The code is a version character and then base64url bits: the shore in 24 directions at 8 bits each,
 * and six contours inside it, nearest the shore first, each distance written as a 5 bit share of the
 * contour around it. A share cannot exceed one, so every code that decodes has nested contours.
 */
export interface StoryOutline {
  /** Contours from the summit side to the shore, each STORY_BINS unbent distances in chart units. */
  readonly contours: readonly (readonly number[])[];
}

const VERSION = "1";
const CONTOURS = 7;
const DIRECTIONS = 24;
const STEP = STORY_BINS / DIRECTIONS;
/** No island reaches further from its summit than this, in chart units. */
const REACH = 0.8;
const SHORE_BITS = 8;
const SHARE_BITS = 5;
const SHORE_MAX = (1 << SHORE_BITS) - 1;
const SHARE_MAX = (1 << SHARE_BITS) - 1;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BODY = Math.ceil((DIRECTIONS * (SHORE_BITS + (CONTOURS - 1) * SHARE_BITS)) / 6);
export const STORY_OUTLINE_LENGTH = 1 + BODY;
const PATTERN = new RegExp(`^${VERSION}[A-Za-z0-9_-]{${BODY}}$`, "u");

export function encodeStoryOutline(recording: Pick<StoryRecording, "repo" | "rings">): string {
  const island = buildStoryIsland(recording);
  // Each direction stands for its neighbourhood, so a spike between two of them is not simply lost.
  const sample = (ring: number, direction: number) => {
    let sum = 0;
    for (let offset = 1 - STEP; offset < STEP; offset += 1) sum += island.reach(ring, direction * STEP + offset) * (STEP - Math.abs(offset));
    return sum / (STEP * STEP);
  };
  let bits = "";
  let pending = 0;
  let held = 0;
  const write = (value: number, width: number) => {
    pending = (pending << width) | value;
    held += width;
    while (held >= 6) {
      held -= 6;
      bits += ALPHABET[(pending >> held) & 63];
    }
    pending &= (1 << held) - 1;
  };

  const outer: number[] = [];
  for (let direction = 0; direction < DIRECTIONS; direction += 1) {
    const value = Math.min(SHORE_MAX, Math.max(0, Math.round((sample(island.rings, direction) / REACH) * SHORE_MAX)));
    write(value, SHORE_BITS);
    outer.push((value / SHORE_MAX) * REACH);
  }
  for (let contour = CONTOURS - 1; contour >= 1; contour -= 1) {
    for (let direction = 0; direction < DIRECTIONS; direction += 1) {
      const around = outer[direction]!;
      const inside = sample((island.rings * contour) / CONTOURS, direction);
      const share = around > 0 ? Math.min(SHARE_MAX, Math.max(0, Math.round((inside / around) * SHARE_MAX))) : 0;
      write(share, SHARE_BITS);
      outer[direction] = around * (share / SHARE_MAX);
    }
  }
  if (held > 0) bits += ALPHABET[(pending << (6 - held)) & 63];
  return VERSION + bits;
}

export function decodeStoryOutline(code: string | null | undefined): StoryOutline | null {
  if (typeof code !== "string" || code.length !== STORY_OUTLINE_LENGTH || !PATTERN.test(code)) return null;
  let at = 1;
  let pending = 0;
  let held = 0;
  const read = (width: number) => {
    while (held < width) {
      pending = (pending << 6) | ALPHABET.indexOf(code[at++]!);
      held += 6;
    }
    held -= width;
    const value = pending >> held;
    pending &= (1 << held) - 1;
    return value;
  };

  let outer = Array.from({ length: DIRECTIONS }, () => (read(SHORE_BITS) / SHORE_MAX) * REACH);
  if (!outer.some((value) => value > 0)) return null;
  const coarse: number[][] = [outer];
  for (let contour = CONTOURS - 1; contour >= 1; contour -= 1) {
    outer = outer.map((around) => around * (read(SHARE_BITS) / SHARE_MAX));
    coarse.unshift(outer);
  }

  const contours = coarse.map(smooth);
  // The curve through the points may overshoot where the points themselves nest.
  for (let contour = CONTOURS - 2; contour >= 0; contour -= 1) {
    for (let bin = 0; bin < STORY_BINS; bin += 1) contours[contour]![bin] = Math.min(contours[contour]![bin]!, contours[contour + 1]![bin]!);
  }
  return { contours };
}

/** A closed Catmull-Rom curve through the directions, read at every bin. */
function smooth(values: readonly number[]): number[] {
  return Array.from({ length: STORY_BINS }, (_, bin) => {
    const index = Math.floor(bin / STEP);
    const t = bin / STEP - index;
    const at = (offset: number) => values[(index + offset + DIRECTIONS) % DIRECTIONS]!;
    const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
    const value = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)));
    return Math.min(REACH, Math.max(0, value));
  });
}
