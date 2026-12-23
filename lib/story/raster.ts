/**
 * A small indexed-colour canvas: anti-aliased polygon filling into palette indices, laid out as the
 * scanlines of a PNG (one filter byte, then one byte a pixel).
 *
 * Coverage is the exact area each edge cuts from a pixel, rounded to STEPS levels. A partly covered
 * pixel takes a palette colour mixed from what was there and what is drawn. The loops are written
 * flat on purpose: a picture runs some hundred thousand edge pieces, on a Worker's CPU allowance.
 */
export type Colour = readonly [number, number, number];
/** A closed contour as x, y, x, y in pixels. */
export type Contour = ArrayLike<number>;

/** Steps of cover, so five levels with none. */
const STEPS = 4;
/** A mixed colour this close to one already in the palette uses that one. */
const NEAR = 4;
/** Mixed colours stop taking palette entries here, so the colours that are drawn plain always get their own. */
const MIXED_MOST = 184;

/**
 * Working memory shared by every canvas, so only the newest canvas is good: a picture is drawn and
 * encoded without waiting on anything, and two cannot meet in it. `cells` holds what the edges of one
 * fill add to the cover, `dirty` one bit for each column that was touched.
 */
let canvas = new Uint8Array(0);
let cells = new Float32Array(0);
let dirty = new Int32Array(0);

export class Raster {
  readonly data: Uint8Array;
  readonly stride: number;
  /** Red, green, blue for each index in use. */
  readonly palette: number[] = [];
  /** For each colour drawn, the mix already chosen over each palette index at each level. */
  private readonly mixes: Int16Array[] = [];
  /** Cells and words of `dirty` in a row. */
  private readonly span32: number;
  private readonly words: number;

  constructor(readonly width: number, readonly height: number, background: Colour) {
    this.stride = width + 1;
    const bytes = this.stride * height;
    if (canvas.length < bytes) canvas = new Uint8Array(bytes);
    this.data = canvas.subarray(0, bytes).fill(0);
    this.span32 = width + 2;
    this.words = (width + 33) >> 5;
    if (cells.length < this.span32 * height) cells = new Float32Array(this.span32 * height);
    if (dirty.length < this.words * height) dirty = new Int32Array(this.words * height);
    this.colour(background); // Index 0, which the canvas already holds everywhere.
  }

  /** The palette index of a colour, taking the nearest once there is no room. `within` above zero marks a mix. */
  colour(rgb: Colour, within = 0): number {
    const r = Math.round(rgb[0]); const g = Math.round(rgb[1]); const b = Math.round(rgb[2]);
    const palette = this.palette;
    const full = palette.length >= (within > 0 ? MIXED_MOST : 256) * 3;
    let best = 0; let distance = Infinity;
    for (let at = 0; at < palette.length; at += 3) {
      const dr = Math.abs(palette[at]! - r); const dg = Math.abs(palette[at + 1]! - g); const db = Math.abs(palette[at + 2]! - b);
      const near = dr <= within && dg <= within && db <= within;
      if (!near && !full) continue;
      const sum = dr * dr + dg * dg + db * db;
      if (sum < distance) { distance = sum; best = at / 3; }
      if (near && (within > 0 || sum === 0)) break;
    }
    if (distance !== Infinity) return best;
    palette.push(r, g, b);
    return palette.length / 3 - 1;
  }

  private table(colour: number): Int16Array {
    return (this.mixes[colour] ??= new Int16Array(256 * (STEPS + 1)).fill(-1));
  }

  private mix(mixed: Int16Array, under: number, over: number, level: number): number {
    const slot = under * (STEPS + 1) + level;
    let index = mixed[slot]!;
    if (index < 0) {
      const p = this.palette; const share = level / STEPS;
      const channel = (offset: number) => p[under * 3 + offset]! + (p[over * 3 + offset]! - p[under * 3 + offset]!) * share;
      index = under === over ? over : this.colour([channel(0), channel(1), channel(2)], NEAR);
      mixed[slot] = index;
    }
    return index;
  }

  /** Fills the contours together, by the non-zero rule, shifted down by `dy` pixels. */
  fill(contours: readonly Contour[], colour: number, dy = 0): void {
    const { width, height, span32, words } = this;
    let first = height; let final = -1;
    let leftmost = width; let rightmost = 0;
    for (const contour of contours) {
      const size = contour.length;
      for (let index = 0; index < size; index += 2) {
        const to = index + 2 === size ? 0 : index + 2;
        let x0 = contour[index]!; let y0 = contour[index + 1]! + dy;
        let x1 = contour[to]!; let y1 = contour[to + 1]! + dy;
        let way = 1;
        if (y0 > y1) { way = x0; x0 = x1; x1 = way; way = y0; y0 = y1; y1 = way; way = -1; }
        const top = y0 < 0 ? 0 : y0;
        const bottom = y1 > height ? height : y1;
        if (top >= bottom) continue;
        const slope = (x1 - x0) / (y1 - y0);
        const from = top | 0;
        if (from < first) first = from;
        for (let row = from; row < bottom; row += 1) {
          const upper = row > top ? row : top;
          const lower = row + 1 < bottom ? row + 1 : bottom;
          let left = x0 + slope * (upper - y0);
          let right = x0 + slope * (lower - y0);
          if (left > right) { const swap = left; left = right; right = swap; }
          left = left < 0 ? 0 : left > width ? width : left;
          right = right < 0 ? 0 : right > width ? width : right;
          const signed = (lower - upper) * way;
          const at = row * span32;
          const bits = row * words;
          let column = left | 0;
          if (column < leftmost) leftmost = column;
          if (right <= column + 1) {
            const middle = (left + right) / 2 - column;
            cells[at + column]! += signed * (1 - middle);
            cells[at + column + 1]! += signed * middle;
            dirty[bits + (column >> 5)]! |= 1 << (column & 31);
            column += 1;
            dirty[bits + (column >> 5)]! |= 1 << (column & 31);
          } else {
            const each = signed / (right - left);
            for (; column < right; column += 1) {
              const a = left > column ? left : column;
              const b = right < column + 1 ? right : column + 1;
              const middle = (a + b) / 2 - column;
              cells[at + column]! += each * (b - a) * (1 - middle);
              cells[at + column + 1]! += each * (b - a) * middle;
              dirty[bits + (column >> 5)]! |= 1 << (column & 31);
            }
            dirty[bits + (column >> 5)]! |= 1 << (column & 31);
          }
          if (column > rightmost) rightmost = column;
          if (row > final) final = row;
        }
      }
    }
    if (final < 0) return;

    const mixed = this.table(colour);
    for (let row = first; row <= final; row += 1) {
      const offset = row * this.stride + 1;
      let cover = 0; let level = 0; let start = 0;
      for (let word = leftmost >> 5; word <= rightmost >> 5; word += 1) {
        let bits = dirty[row * words + word]!;
        if (bits === 0) continue;
        dirty[row * words + word] = 0;
        while (bits !== 0) {
          const low = bits & -bits;
          bits ^= low;
          const column = (word << 5) + 31 - Math.clz32(low);
          if (level !== 0) this.span(offset + start, offset + (column < width ? column : width), colour, level, mixed);
          cover += cells[row * span32 + column]!;
          cells[row * span32 + column] = 0;
          level = ((cover < 0 ? -cover : cover) * STEPS + 0.5) | 0;
          if (level > STEPS) level = STEPS;
          start = column;
        }
      }
      if (level !== 0 && start < width) this.span(offset + start, offset + width, colour, level, mixed);
    }
  }

  /**
   * A thin closed line `thickness` pixels thick, shifted down by `dy`. It walks each piece along its
   * longer axis and takes a pixel's cover from its distance to the piece, which costs far less than
   * filling the line's outline. `near` keeps to the side that faces down the picture, for a contour that
   * runs clockwise, and thins the line away as the side turns.
   */
  stroke(points: Contour, colour: number, thickness: number, dy = 0, near = false): void {
    const { data, stride, width, height } = this;
    const mixed = this.table(colour);
    const size = points.length;
    const isSteep = (index: number) => {
      const from = (index + size) % size;
      const to = (from + 2) % size;
      return Math.abs(points[to + 1]! - points[from + 1]!) > Math.abs(points[to]! - points[from]!);
    };
    for (let index = 0; index < size; index += 2) {
      const to = index + 2 === size ? 0 : index + 2;
      let wide = thickness;
      if (near) {
        const dx = points[to]! - points[index]!;
        if (dx >= 0) continue;
        wide *= Math.min(1, (-1.6 * dx) / Math.hypot(dx, points[to + 1]! - points[index + 1]!));
        if (wide < 0.2) continue;
      }
      const reach = wide / 2 + 0.5;
      const most = wide < 1 ? wide : 1;
      const steep = isSteep(index);
      // Where the next piece runs along the other axis, each reaches a little past the joint, or a pixel is missed.
      let before = isSteep(index - 2) === steep ? 0 : 0.5;
      let after = isSteep(index + 2) === steep ? 0 : 0.5;
      // `u` runs along the longer axis and `v` across it.
      let u0 = steep ? points[index + 1]! + dy : points[index]!;
      let v0 = steep ? points[index]! : points[index + 1]! + dy;
      let u1 = steep ? points[to + 1]! + dy : points[to]!;
      let v1 = steep ? points[to]! : points[to + 1]! + dy;
      if (u0 > u1) {
        let swap = u0; u0 = u1; u1 = swap;
        swap = v0; v0 = v1; v1 = swap;
        swap = before; before = after; after = swap;
      }
      if (u1 - u0 <= 0) continue;
      const slope = (v1 - v0) / (u1 - u0);
      const lean = Math.sqrt(1 + slope * slope);
      const shrink = 1 / lean;
      const spread = reach * lean;
      const uLimit = steep ? height : width;
      const vLimit = steep ? width : height;
      // A pixel belongs to the piece that holds its centre along `u`, so joints are not drawn twice.
      const end = Math.min(uLimit, Math.ceil(u1 + after - 0.5));
      for (let u = Math.max(0, Math.ceil(u0 - before - 0.5)); u < end; u += 1) {
        const v = v0 + slope * (u + 0.5 - u0);
        const last = Math.min(vLimit - 1, Math.floor(v + spread - 0.5));
        for (let across = Math.max(0, Math.ceil(v - spread - 0.5)); across <= last; across += 1) {
          let cover = reach - Math.abs(across + 0.5 - v) * shrink;
          if (cover > most) cover = most;
          const level = (cover * STEPS + 0.5) | 0;
          if (level <= 0) continue;
          const at = steep ? u * stride + 1 + across : across * stride + 1 + u;
          data[at] = level === STEPS ? colour : this.mix(mixed, data[at]!, colour, level);
        }
      }
    }
  }

  private span(from: number, to: number, colour: number, level: number, mixed: Int16Array): void {
    const data = this.data;
    if (level === STEPS) {
      if (to - from > 24) data.fill(colour, from, to);
      else for (let at = from; at < to; at += 1) data[at] = colour;
      return;
    }
    for (let at = from; at < to; at += 1) data[at] = this.mix(mixed, data[at]!, colour, level);
  }
}

export function circle(x: number, y: number, radius: number, ry = radius): Float64Array {
  const steps = Math.max(16, Math.ceil(radius * 1.6));
  const points = new Float64Array(steps * 2);
  for (let step = 0; step < steps; step += 1) {
    const angle = (step / steps) * Math.PI * 2;
    points[step * 2] = x + Math.cos(angle) * radius;
    points[step * 2 + 1] = y + Math.sin(angle) * ry;
  }
  return points;
}
