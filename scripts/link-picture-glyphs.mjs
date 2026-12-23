/**
 * Writes lib/story/link-picture-glyphs.ts, the letter shapes of the link picture, and the licence
 * notice beside it. The font files are never committed. Fetch them into a new, empty folder from
 * https://github.com/google/fonts at commit ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9:
 *
 *   ofl/gelasio/Gelasio-Italic[wght].ttf  -> gelasio-italic.ttf
 *   ofl/gelasio/OFL.txt                   -> gelasio-OFL.txt
 *   ofl/geist/Geist[wght].ttf             -> geist.ttf
 *   ofl/geist/OFL.txt                     -> geist-OFL.txt
 *
 * then run `node scripts/link-picture-glyphs.mjs <that folder>`.
 *
 * Only the default instance (weight 400) of each variable font is read, with its pair kerning.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-/ …";
const EM = 1000;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const folder = process.argv[2];
if (!folder) throw new Error("usage: node scripts/link-picture-glyphs.mjs <folder with the fonts and licences>");

function readFont(file) {
  const data = readFileSync(file);
  const u16 = (at) => data.readUInt16BE(at);
  const s16 = (at) => data.readInt16BE(at);
  const u32 = (at) => data.readUInt32BE(at);
  const tables = new Map();
  for (let index = 0; index < u16(4); index += 1) {
    const at = 12 + index * 16;
    tables.set(data.toString("latin1", at, at + 4), u32(at + 8));
  }
  const table = (name) => {
    const at = tables.get(name);
    if (at === undefined) throw new Error(`${file} has no ${name} table`);
    return at;
  };

  const head = table("head");
  const unitsPerEm = u16(head + 18);
  const longOffsets = s16(head + 50) === 1;
  const metricCount = u16(table("hhea") + 34);
  const hmtx = table("hmtx");
  const advance = (glyph) => u16(hmtx + Math.min(glyph, metricCount - 1) * 4);
  const loca = table("loca");
  const glyf = table("glyf");
  const offsetOf = (glyph) => (longOffsets ? u32(loca + glyph * 4) : u16(loca + glyph * 2) * 2);

  const cmap = table("cmap");
  let glyphFor = null;
  for (let index = 0; index < u16(cmap + 2) && !glyphFor; index += 1) {
    const at = cmap + u32(cmap + 4 + index * 8 + 4);
    if (u16(at) !== 4) continue;
    const segments = u16(at + 6) / 2;
    const ends = at + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    glyphFor = (code) => {
      for (let segment = 0; segment < segments; segment += 1) {
        if (code > u16(ends + segment * 2)) continue;
        const start = u16(starts + segment * 2);
        if (code < start) return 0;
        const range = u16(ranges + segment * 2);
        if (range === 0) return (code + s16(deltas + segment * 2)) & 0xffff;
        const glyph = u16(ranges + segment * 2 + range + (code - start) * 2);
        return glyph === 0 ? 0 : (glyph + s16(deltas + segment * 2)) & 0xffff;
      }
      return 0;
    };
  }
  if (!glyphFor) throw new Error(`${file} has no format 4 character map`);

  /** Contours of [x, y, onCurve] points. */
  function contoursOf(glyph, depth = 0) {
    if (depth > 4) throw new Error("composite glyphs nest too deep");
    const start = offsetOf(glyph);
    if (offsetOf(glyph + 1) === start) return [];
    let at = glyf + start;
    const count = s16(at);
    at += 10;
    if (count < 0) {
      const contours = [];
      let flags;
      do {
        flags = u16(at);
        const part = u16(at + 2);
        at += 4;
        if (!(flags & 2)) throw new Error("composite glyph placed by point numbers");
        const words = flags & 1;
        const dx = words ? s16(at) : data.readInt8(at);
        const dy = words ? s16(at + 2) : data.readInt8(at + 1);
        at += words ? 4 : 2;
        const f2 = () => { const value = s16(at) / 16384; at += 2; return value; };
        let a = 1; let b = 0; let c = 0; let d = 1;
        if (flags & 8) { a = f2(); d = a; }
        else if (flags & 64) { a = f2(); d = f2(); }
        else if (flags & 128) { a = f2(); b = f2(); c = f2(); d = f2(); }
        for (const contour of contoursOf(part, depth + 1)) {
          contours.push(contour.map(([x, y, on]) => [a * x + c * y + dx, b * x + d * y + dy, on]));
        }
      } while (flags & 32);
      return contours;
    }
    const ends = Array.from({ length: count }, (_, index) => u16(at + index * 2));
    at += count * 2;
    at += 2 + u16(at);
    const points = count ? ends[count - 1] + 1 : 0;
    const flags = [];
    while (flags.length < points) {
      const flag = data[at++];
      flags.push(flag);
      if (flag & 8) for (let repeat = data[at++]; repeat > 0; repeat -= 1) flags.push(flag);
    }
    const axis = (short, same) => {
      let value = 0;
      return flags.map((flag) => {
        if (flag & short) { const step = data[at++]; value += flag & same ? step : -step; }
        else if (!(flag & same)) { value += s16(at); at += 2; }
        return value;
      });
    };
    const xs = axis(2, 16);
    const ys = axis(4, 32);
    let from = 0;
    return ends.map((end) => {
      const contour = [];
      for (let index = from; index <= end; index += 1) contour.push([xs[index], ys[index], flags[index] & 1]);
      from = end + 1;
      return contour;
    });
  }

  return { u16, s16, u32, table, unitsPerEm, advance, glyphFor, contoursOf };
}

/** Horizontal pair kerning from GPOS: a function of two glyph numbers, in font units. */
function kerning({ u16, s16, u32, table }) {
  const gpos = table("GPOS");
  const features = gpos + u16(gpos + 6);
  const lookupList = gpos + u16(gpos + 8);
  const wanted = new Set();
  for (let index = 0; index < u16(features); index += 1) {
    const record = features + 2 + index * 6;
    if (u32(record) !== 0x6b65726e) continue; // "kern"
    const feature = features + u16(record + 4);
    for (let lookup = 0; lookup < u16(feature + 2); lookup += 1) wanted.add(u16(feature + 4 + lookup * 2));
  }
  const coverage = (at, glyph) => {
    if (u16(at) === 1) {
      for (let index = 0; index < u16(at + 2); index += 1) if (u16(at + 4 + index * 2) === glyph) return index;
      return -1;
    }
    for (let index = 0; index < u16(at + 2); index += 1) {
      const range = at + 4 + index * 6;
      if (glyph >= u16(range) && glyph <= u16(range + 2)) return u16(range + 4) + glyph - u16(range);
    }
    return -1;
  };
  const classOf = (at, glyph) => {
    if (u16(at) === 1) {
      const first = u16(at + 2);
      return glyph >= first && glyph < first + u16(at + 4) ? u16(at + 6 + (glyph - first) * 2) : 0;
    }
    for (let index = 0; index < u16(at + 2); index += 1) {
      const range = at + 4 + index * 6;
      if (glyph >= u16(range) && glyph <= u16(range + 2)) return u16(range + 4);
    }
    return 0;
  };
  const bits = (value) => value.toString(2).replace(/0/g, "").length;
  const pair = (subtable, left, right) => {
    const covered = coverage(subtable + u16(subtable + 2), left);
    if (covered < 0) return null;
    const first = u16(subtable + 4);
    const second = u16(subtable + 6);
    const size = (bits(first) + bits(second)) * 2;
    const xAdvance = (at) => (first & 4 ? s16(at + bits(first & 3) * 2) : 0);
    if (u16(subtable) === 1) {
      const set = subtable + u16(subtable + 10 + covered * 2);
      for (let index = 0; index < u16(set); index += 1) {
        const record = set + 2 + index * (2 + size);
        if (u16(record) === right) return xAdvance(record + 2);
      }
      return null;
    }
    const classes = classOf(subtable + u16(subtable + 8), left) * u16(subtable + 14) + classOf(subtable + u16(subtable + 10), right);
    return xAdvance(subtable + 16 + classes * size);
  };
  const lookups = [...wanted].sort((a, b) => a - b).map((index) => {
    const lookup = lookupList + u16(lookupList + 2 + index * 2);
    const type = u16(lookup);
    return Array.from({ length: u16(lookup + 4) }, (_, sub) => {
      const at = lookup + u16(lookup + 6 + sub * 2);
      if (type === 2) return at;
      return type === 9 && u16(at + 2) === 2 ? at + u32(at + 4) : null;
    }).filter((at) => at !== null);
  });
  return (left, right) => lookups.reduce((sum, subtables) => {
    for (const subtable of subtables) {
      const value = pair(subtable, left, right);
      if (value !== null) return sum + value;
    }
    return sum;
  }, 0);
}

function varint(value) {
  let out = "";
  do {
    const low = value % 32;
    value = Math.floor(value / 32);
    out += ALPHABET[low + (value > 0 ? 32 : 0)];
  } while (value > 0);
  return out;
}
const zigzag = (value) => (value >= 0 ? value * 2 : -value * 2 - 1);

function build(file) {
  const font = readFont(file);
  const scale = EM / font.unitsPerEm;
  const kern = kerning(font);
  const glyphs = {};
  const pairs = {};
  for (const character of CHARACTERS) {
    const glyph = font.glyphFor(character.codePointAt(0));
    if (!glyph) throw new Error(`${file} has no ${JSON.stringify(character)}`);
    let x = 0; let y = 0;
    const outline = font.contoursOf(glyph).map((contour) => contour.map(([px, py, on]) => {
      const nx = Math.round(px * scale); const ny = Math.round(py * scale);
      const text = varint(zigzag(nx - x) * 2 + on) + varint(zigzag(ny - y));
      x = nx; y = ny;
      return text;
    }).join("")).join("!");
    glyphs[character] = [Math.round(font.advance(glyph) * scale), outline];
    const rights = [];
    for (const other of CHARACTERS) {
      const value = Math.round(kern(glyph, font.glyphFor(other.codePointAt(0))) * scale);
      if (Math.abs(value) >= 8) rights.push(`${other}${value}`);
    }
    if (rights.length) pairs[character] = rights.join(",");
  }
  return { glyphs, pairs };
}

const licence = (name) => readFileSync(path.join(folder, name), "utf8").replace(/\r\n/g, "\n");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const constant = (name, font) => `export const ${name}: GlyphFont = {\n  glyphs: {\n${
  Object.entries(font.glyphs).map(([character, [width, outline]]) => `    ${JSON.stringify(character)}: [${width}, "${outline}"],`).join("\n")
}\n  },\n  kerning: {\n${
  Object.entries(font.pairs).map(([character, rights]) => `    ${JSON.stringify(character)}: ${JSON.stringify(rights)},`).join("\n")
}\n  },\n};\n`;

const source = `/* Generated by scripts/link-picture-glyphs.mjs. Do not edit by hand.
 * Letter outlines from Gelasio Italic and Geist, both under the SIL Open Font License 1.1.
 * See link-picture-glyphs.OFL.txt beside this file. */

export interface GlyphFont {
  /** Advance width in thousandths of an em, and the outline as packed point steps. */
  readonly glyphs: Readonly<Record<string, readonly [number, string]>>;
  /** For a left character, \`<right><adjustment>\` entries joined by commas. */
  readonly kerning: Readonly<Record<string, string>>;
}

${constant("NAME_FONT", build(path.join(folder, "gelasio-italic.ttf")))}
${constant("TEXT_FONT", build(path.join(folder, "geist.ttf")))}`;

const [gelasio, geist] = [licence("gelasio-OFL.txt"), licence("geist-OFL.txt")];
const firstLine = (text) => text.split("\n")[0].trim();
const body = gelasio.slice(gelasio.indexOf("This Font Software is licensed"));
const notice = `The letter outlines in link-picture-glyphs.ts are taken from two fonts:

Gelasio Italic. ${firstLine(gelasio)}
Geist. ${firstLine(geist)}

Both are licensed under the SIL Open Font License, Version 1.1, which follows.
The font files themselves are not part of this repository.

${body}`;

writeFileSync(path.join(root, "lib/story/link-picture-glyphs.ts"), source, "utf8");
writeFileSync(path.join(root, "lib/story/link-picture-glyphs.OFL.txt"), notice, "utf8");
console.log(`link-picture-glyphs.ts ${Buffer.byteLength(source)} bytes`);
