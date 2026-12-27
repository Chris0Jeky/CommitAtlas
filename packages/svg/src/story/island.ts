import { STORY_BINS, storyDay, type StoryRecording } from "@commit-atlas/core/story";

/**
 * The island a project's history makes.
 *
 * The summit is the first commit and the shore is the last day recorded. Every step of history adds
 * a ring of land. Direction is a place in the file tree, and the width of the ring there grows with
 * the number of file changes in that place during that step. A quiet step adds no land, so a long
 * silence is a cliff and a steady project is an even slope. Of a very large project GitHub hands over the
 * file list only up to some day; land after it rises evenly on all sides, by its commits.
 *
 * One rendering liberty, stated wherever the island is explained: the plane is bent slightly so the
 * coast reads as land rather than as a radar chart. The bend never folds, so ring order, ring
 * nesting and each area's place around the summit survive it.
 */
export interface StoryIsland {
  readonly rings: number;
  readonly bins: number;
  /** Chart position of a direction (in bins, fractional allowed) on the shore as it stood at `ring`. */
  place(ring: number, bin: number): readonly [number, number];
  /** Unbent distance from the summit to the shore at `ring`, in chart units. */
  reach(ring: number, bin: number): number;
  /** The ring at which each cell of a square chart became land; above `rings` it is still sea. */
  field(size: number): Float32Array;
  /** The same, some rows at a time, so a page can fill a large field without freezing. */
  fillField(cells: Float32Array, size: number, fromRow: number, toRow: number): void;
  readonly bounds: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
}

const TAU = Math.PI * 2;
/** Land never quite reaches the chart's edge, so water always surrounds it. */
const REACH = 0.8;

export function buildStoryIsland(recording: Pick<StoryRecording, "repo" | "rings"> & Partial<Pick<StoryRecording, "reading" | "span" | "stepDays">>): StoryIsland {
  const bins = STORY_BINS;
  const rings = recording.rings.length;
  const unplaced = unplacedLand(recording);
  const radius: Float64Array[] = [new Float64Array(bins)];
  for (const [index, ring] of recording.rings.entries()) {
    const previous = radius[radius.length - 1]!;
    const next = Float64Array.from(previous);
    if (unplaced[index]! > 0) {
      for (let bin = 0; bin < bins; bin += 1) next[bin]! += unplaced[index]! ** 0.55;
    } else if (ring.touches.length === bins) {
      const mean = ring.touches.reduce((sum, value) => sum + value, 0) / bins;
      if (mean > 0) {
        // A step with only a few changes says little about direction, so its land is spread more evenly.
        const near = blurCircle(ring.touches, 2.2 + 7 / (1 + 8 * mean));
        const wide = blurCircle(ring.touches, 10);
        for (let bin = 0; bin < bins; bin += 1) next[bin]! += (0.34 * near[bin]! + 0.4 * wide[bin]! + 0.26 * mean) ** 0.55;
      }
    }
    radius.push(next);
  }
  const longest = Math.max(...radius[rings]!) || 1;
  for (const ring of radius) for (let bin = 0; bin < bins; bin += 1) ring[bin]! *= REACH / longest;
  return shapeIsland(recording.repo, radius);
}

/**
 * Changed files per direction for each step after the last file list GitHub handed over whole, as many for a commit
 * as before it. Where they fell is not known, so they raise land evenly on all sides. 0 for every other step.
 */
export function unplacedLand({ rings, reading, span, stepDays }: Parameters<typeof buildStoryIsland>[0]): readonly number[] {
  const none = rings.map(() => 0);
  if (!reading?.filesTo || !span || !stepDays) return none;
  const known = Math.floor((storyDay(reading.filesTo) - storyDay(span.from)) / stepDays) + 1;
  const files = rings.map(({ touches }) => touches.reduce((sum, value) => sum + value, 0));
  // The first files came all at once, so they say little about the files in a commit.
  const from = known > 1 ? 1 : 0;
  const commits = rings.slice(from, known).reduce((sum, ring) => sum + ring.commits, 0);
  const rate = files.slice(from, known).reduce((sum, value) => sum + value, 0) / Math.max(1, commits) / STORY_BINS;
  return rings.map((ring, index) => (index >= known ? ring.commits * rate : 0));
}

/**
 * The island of shores given outright, summit side first, each as STORY_BINS unbent distances from the
 * summit in chart units. They are used as given, except that no shore lies inside the one before it.
 */
export function buildStoryIslandFromRadii(repo: string, shores: readonly (readonly number[])[]): StoryIsland {
  const radius: Float64Array[] = [new Float64Array(STORY_BINS)];
  for (const shore of shores) {
    if (shore.length !== STORY_BINS) throw new RangeError(`a shore needs ${STORY_BINS} distances`);
    const previous = radius[radius.length - 1]!;
    radius.push(Float64Array.from(shore, (value, bin) => (value > previous[bin]! ? value : previous[bin]!)));
  }
  return shapeIsland(repo, radius);
}

/** `radius[0]` is the summit, a ring of zeros; the last entry is the shore. */
function shapeIsland(repo: string, radius: readonly Float64Array[]): StoryIsland {
  const bins = STORY_BINS;
  const rings = radius.length - 1;
  const bend = createBend(repo);
  const along = (ring: Float64Array, bin: number) => {
    const wrapped = ((bin % bins) + bins) % bins;
    const index = Math.floor(wrapped);
    const step = wrapped - index;
    const ease = step * step * (3 - 2 * step);
    return ring[index % bins]! * (1 - ease) + ring[(index + 1) % bins]! * ease;
  };
  const reach = (ring: number, bin: number) => {
    const clamped = Math.min(rings, Math.max(0, ring));
    const low = Math.min(rings, Math.floor(clamped));
    const high = Math.min(rings, low + 1);
    const start = along(radius[low]!, bin);
    return start + (along(radius[high]!, bin) - start) * (clamped - low);
  };
  const place = (ring: number, bin: number): readonly [number, number] => {
    const angle = (bin / bins) * TAU;
    const distance = reach(ring, bin);
    return bend.toChart(Math.sin(angle) * distance, -Math.cos(angle) * distance);
  };

  // Measured when first asked for: it places every bin of the shore, which not every caller needs.
  let measured: StoryIsland["bounds"] | undefined;
  const measure = () => {
    let left = 0; let right = 0; let top = 0; let bottom = 0;
    for (let bin = 0; bin < bins; bin += 1) {
      const [x, y] = place(rings, bin);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom };
  };

  const fillField = (cells: Float32Array, size: number, fromRow: number, toRow: number) => {
    for (let row = fromRow; row < Math.min(size, toRow); row += 1) {
      for (let column = 0; column < size; column += 1) {
        const [x, y] = bend.fromChart(((column + 0.5) / size) * 2 - 1, ((row + 0.5) / size) * 2 - 1);
        const distance = Math.hypot(x, y);
        const bin = ((Math.atan2(x, -y) / TAU) * bins + bins) % bins;
        const shore = along(radius[rings]!, bin);
        let value: number;
        if (distance >= shore) {
          value = rings + (distance - shore) * rings;
        } else {
          let low = 0; let high = rings;
          while (high - low > 1) {
            const middle = (low + high) >> 1;
            if (along(radius[middle]!, bin) <= distance) low = middle; else high = middle;
          }
          const inner = along(radius[low]!, bin);
          const outer = along(radius[high]!, bin);
          value = low + (outer > inner ? (distance - inner) / (outer - inner) : 1);
        }
        cells[row * size + column] = value;
      }
    }
  };
  const field = (size: number) => {
    const cells = new Float32Array(size * size);
    fillField(cells, size, 0, size);
    return cells;
  };

  return { rings, bins, place, reach, field, fillField, get bounds() { return (measured ??= measure()); } };
}

function blurCircle(values: readonly number[], sigma: number): Float64Array {
  const size = values.length;
  const span = Math.ceil(sigma * 3);
  const weights: number[] = [];
  let total = 0;
  for (let offset = -span; offset <= span; offset += 1) {
    const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
    weights.push(weight);
    total += weight;
  }
  return Float64Array.from({ length: size }, (_, index) => {
    let sum = 0;
    for (let offset = -span; offset <= span; offset += 1) sum += values[(index + offset + size) % size]! * weights[offset + span]!;
    return sum / total;
  });
}

/** A gentle, seeded, fold-free bend of the plane. `toChart` inverts `fromChart` by fixed-point iteration. */
function createBend(repo: string) {
  let seed = 7;
  for (const character of repo.toLowerCase()) seed = (Math.imul(seed, 31) + character.codePointAt(0)!) % 9973;
  const offset = (x: number, y: number): readonly [number, number] => {
    const distance = Math.hypot(x, y);
    const strength = Math.min(1, distance / 0.5);
    const gate = strength * strength * (3 - 2 * strength);
    return [
      gate * (0.15 * noise(x * 1.6 + 3.1, y * 1.6 + seed) + 0.03 * noise(x * 4.3 + seed, y * 4.3 + 1.3)),
      gate * (0.15 * noise(x * 1.6 + seed, y * 1.6 + 9.7) + 0.03 * noise(x * 4.3 + 7.7, y * 4.3 + seed)),
    ];
  };
  return {
    fromChart(x: number, y: number): readonly [number, number] {
      const [dx, dy] = offset(x, y);
      return [x + dx, y + dy];
    },
    toChart(x: number, y: number): readonly [number, number] {
      let cx = x; let cy = y;
      for (let step = 0; step < 24; step += 1) {
        const [dx, dy] = offset(cx, cy);
        cx = x - dx; cy = y - dy;
      }
      return [cx, cy];
    },
  };
}

function lattice(i: number, j: number): number {
  let hash = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, y: number): number {
  const i = Math.floor(x); const j = Math.floor(y);
  const ease = (value: number) => value * value * value * (value * (value * 6 - 15) + 10);
  const u = ease(x - i); const v = ease(y - j);
  const top = lattice(i, j) + (lattice(i + 1, j) - lattice(i, j)) * u;
  const bottom = lattice(i, j + 1) + (lattice(i + 1, j + 1) - lattice(i, j + 1)) * u;
  return (top + (bottom - top) * v) * 2 - 1;
}
