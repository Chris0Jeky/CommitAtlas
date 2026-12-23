/**
 * A PNG of palette indices. The compressor is a small deflate with fixed codes. It looks for a repeat
 * where flat shapes have one, the byte before and the row above, and where neither gives a long one,
 * at the last place the next three bytes were seen.
 */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const reverse = (code: number, width: number): number => {
  let out = 0;
  for (let bit = 0; bit < width; bit += 1) out |= ((code >> bit) & 1) << (width - 1 - bit);
  return out;
};

/** Fixed Huffman code of each literal and length symbol, already bit reversed, and its width. */
const CODE = new Uint16Array(286);
const WIDTH = new Uint8Array(286);
for (let symbol = 0; symbol < 286; symbol += 1) {
  const [code, width] = symbol < 144 ? [0x30 + symbol, 8] : symbol < 256 ? [0x190 + symbol - 144, 9] : symbol < 280 ? [symbol - 256, 7] : [0xc0 + symbol - 280, 8];
  CODE[symbol] = reverse(code, width);
  WIDTH[symbol] = width;
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
/** For each match length, its symbol's code with the extra bits behind it. */
const LENGTH_BITS = new Uint32Array(259);
const LENGTH_WIDTH = new Uint8Array(259);
for (let length = 3; length <= 258; length += 1) {
  let index = LENGTH_BASE.length - 1;
  while (LENGTH_BASE[index]! > length) index -= 1;
  const symbol = 257 + index;
  LENGTH_BITS[length] = CODE[symbol]! | ((length - LENGTH_BASE[index]!) << WIDTH[symbol]!);
  LENGTH_WIDTH[length] = WIDTH[symbol]! + LENGTH_EXTRA[index]!;
}

const DISTANCE_CODE = Uint8Array.from({ length: 30 }, (_, code) => reverse(code, 5));

/** A distance's five bit code with its extra bits behind it; `distanceWidth` is the width of both. */
function distanceBits(distance: number): number {
  const d = distance - 1;
  if (d < 4) return DISTANCE_CODE[d]!;
  const extra = 30 - Math.clz32(d);
  return DISTANCE_CODE[extra * 2 + 2 + ((d >> extra) & 1)]! | ((d & ((1 << extra) - 1)) << 5);
}
const distanceWidth = (distance: number): number => (distance <= 4 ? 5 : 35 - Math.clz32(distance - 1));

/** A repeat this long is taken without looking further. */
const SHORT = 24;

/** Kept between pictures: compressing never waits, and the caller copies what it takes. */
let out = new Uint8Array(0);
const seen = new Int32Array(1 << 14);

/** A zlib stream of `data`, rows of `stride` bytes. The result is good until the next call. */
export function deflate(data: Uint8Array, stride: number): Uint8Array {
  const size = data.length;
  const most = Math.ceil(size * 1.2) + 64;
  if (out.length < most) out = new Uint8Array(most);
  seen.fill(-1);
  out[0] = 0x78;
  out[1] = 0x01;
  // One final block with the fixed codes: its three header bits are waiting to be written.
  let written = 2; let pending = 0b011; let held = 3;

  const view = new DataView(data.buffer, data.byteOffset, size);
  let at = 0;
  while (at < size) {
    const limit = Math.min(258, size - at);
    let up = 0;
    if (at >= stride) {
      // Most of a picture is long repeats of the row above, so four bytes are compared at a time.
      while (up + 4 <= limit && view.getInt32(at + up) === view.getInt32(at + up - stride)) up += 4;
      while (up < limit && data[at + up] === data[at + up - stride]) up += 1;
    }
    let run = 0;
    if (up < limit && at > 0) {
      const byte = data[at - 1];
      while (run < limit && data[at + run] === byte) run += 1;
    }
    let best = up >= run ? up : run;
    let distance = up >= run ? stride : 1;
    if (best < SHORT && at + 3 <= size) {
      const hash = ((data[at]! << 8) ^ (data[at + 1]! << 4) ^ data[at + 2]!) & 16383;
      const from = seen[hash]!;
      seen[hash] = at;
      if (from >= 0 && at - from <= 32768) {
        let length = 0;
        while (length < limit && data[at + length] === data[from + length]) length += 1;
        if (length > best && length > 3) { best = length; distance = at - from; }
      }
    }
    let bits: number; let width: number;
    if (best >= 3) {
      pending |= LENGTH_BITS[best]! << held;
      held += LENGTH_WIDTH[best]!;
      while (held >= 8) { out[written++] = pending & 255; pending >>>= 8; held -= 8; }
      bits = distanceBits(distance);
      width = distanceWidth(distance);
      at += best;
    } else {
      bits = CODE[data[at]!]!;
      width = WIDTH[data[at]!]!;
      at += 1;
    }
    pending |= bits << held;
    held += width;
    while (held >= 8) { out[written++] = pending & 255; pending >>>= 8; held -= 8; }
  }
  // The end-of-block symbol is seven zero bits.
  held += WIDTH[256]!;
  while (held > 0) { out[written++] = pending & 255; pending >>>= 8; held -= 8; }

  let a = 1; let b = 0;
  for (let from = 0; from < size;) {
    const to = Math.min(size, from + 5552);
    for (; from + 8 <= to; from += 8) {
      a += data[from]!; b += a; a += data[from + 1]!; b += a; a += data[from + 2]!; b += a; a += data[from + 3]!; b += a;
      a += data[from + 4]!; b += a; a += data[from + 5]!; b += a; a += data[from + 6]!; b += a; a += data[from + 7]!; b += a;
    }
    for (; from < to; from += 1) { a += data[from]!; b += a; }
    a %= 65521; b %= 65521;
  }
  out[written++] = b >>> 8; out[written++] = b & 255; out[written++] = a >>> 8; out[written++] = a & 255;
  return out.subarray(0, written);
}

/** `scanlines` holds, for each row, a zero filter byte and then `width` palette indices. */
export function encodePng(scanlines: Uint8Array, width: number, height: number, palette: readonly number[]): Uint8Array<ArrayBuffer> {
  const data = deflate(scanlines, width + 1);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 3; // indexed colour

  const chunks: readonly (readonly [string, ArrayLike<number>])[] = [["IHDR", header], ["PLTE", Uint8Array.from(palette)], ["IDAT", data], ["IEND", []]];
  const png = new Uint8Array(chunks.reduce((sum, [, body]) => sum + 12 + body.length, 8));
  const writer = new DataView(png.buffer);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  for (const [type, body] of chunks) {
    writer.setUint32(at, body.length);
    for (let index = 0; index < 4; index += 1) png[at + 4 + index] = type.charCodeAt(index);
    png.set(body, at + 8);
    let crc = 0xffffffff;
    for (let index = at + 4; index < at + 8 + body.length; index += 1) crc = CRC[(crc ^ png[index]!) & 255]! ^ (crc >>> 8);
    writer.setUint32(at + 8 + body.length, (crc ^ 0xffffffff) >>> 0);
    at += 12 + body.length;
  }
  return png;
}
