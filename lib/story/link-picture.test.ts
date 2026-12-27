import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, inflateSync } from "node:zlib";
import { STORY_BINS } from "@commit-atlas/core/story";
import { GET } from "../../app/story/[owner]/[repo]/picture.png/route";
import { findStory } from "./catalog";
import { drawLinkPicture } from "./link-picture";
import { NAME_FONT, TEXT_FONT } from "./link-picture-glyphs";
import { decodeStoryOutline, encodeStoryOutline } from "./outline";
import { deflate } from "./png";

const git = findStory("git", "git")!.recording;
const outline = decodeStoryOutline(encodeStoryOutline(git));

/** Checks every chunk's length and CRC and gives back the palette indices, row by row. */
function read(png: Uint8Array): { pixels: Buffer; palette: Buffer } {
  const bytes = Buffer.from(png);
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = new Map<string, Buffer>();
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    assert.equal(bytes.readUInt32BE(at + 8 + length), crc32(bytes.subarray(at + 4, at + 8 + length)), `${type} has a wrong CRC`);
    chunks.set(type, bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  assert.deepEqual([...chunks.keys()], ["IHDR", "PLTE", "IDAT", "IEND"]);
  const header = chunks.get("IHDR")!;
  assert.deepEqual([header.readUInt32BE(0), header.readUInt32BE(4), header[8], header[9], header[12]], [1200, 630, 8, 3, 0]);
  const pixels = inflateSync(chunks.get("IDAT")!);
  assert.equal(pixels.length, 630 * 1201);
  const colours = chunks.get("PLTE")!.length / 3;
  assert.ok(colours <= 256);
  for (let row = 0; row < 630; row += 1) assert.equal(pixels[row * 1201], 0, "rows are not filtered");
  assert.ok(pixels.every((index) => index < colours), "a pixel names a colour that is not there");
  return { pixels, palette: chunks.get("PLTE")! };
}

/** How many pixels of a region are as bright as words; water is always darker. */
function words({ pixels, palette }: { pixels: Buffer; palette: Buffer }, x0: number, x1: number, y0 = 0, y1 = 630): number {
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const at = pixels[y * 1201 + 1 + x]! * 3;
      if (0.2126 * palette[at]! + 0.7152 * palette[at + 1]! + 0.0722 * palette[at + 2]! > 135) count += 1;
    }
  }
  return count;
}

/** How many pixels of a region are not the sea behind everything. */
function drawn({ pixels }: { pixels: Buffer }, x0: number, x1: number, y0 = 0, y1 = 630): number {
  let count = 0;
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (pixels[y * 1201 + 1 + x] !== 0) count += 1;
  return count;
}

test("the picture of an island is a sound PNG of the right size, small enough to share", async () => {
  const png = await drawLinkPicture({ repo: git.repo, outline });
  const picture = read(png);
  assert.ok(png.length < 150_000, `${png.length} bytes`);
  assert.ok(drawn(picture, 600, 1100, 100, 520) > 150_000, "the island fills the right of the picture");
});

test("the same address is the same picture, also after another one was drawn", async () => {
  const first = await drawLinkPicture({ repo: git.repo, outline });
  await drawLinkPicture({ repo: "someone/else", outline: null });
  assert.deepEqual(await drawLinkPicture({ repo: git.repo, outline }), first);
});

test("without an outline there is sea and a name but no land", async () => {
  const bare = read(await drawLinkPicture({ repo: git.repo, outline: null }));
  const land = read(await drawLinkPicture({ repo: git.repo, outline }));
  assert.ok(drawn(bare, 600, 1100) > 1_000);
  assert.ok(drawn(bare, 600, 1100) < drawn(land, 600, 1100) / 2);
});

test("the longest names stay inside the canvas and left of the island", async () => {
  const widest = `${"W".repeat(39)}/${"W".repeat(100)}`;
  for (const repo of [widest, `a/${"m-".repeat(50)}`, `${"o".repeat(39)}/${"i".repeat(100)}`, "a/b"]) {
    // With no outline, the only bright things left of the island's place are words.
    const picture = read(await drawLinkPicture({ repo, outline: null }));
    assert.ok(words(picture, 56, 505) > 500, `${repo} has its name`);
    assert.equal(words(picture, 0, 56), 0, `${repo} reaches the left edge`);
    assert.equal(words(picture, 505, 700), 0, `${repo} reaches past the column of words`);
    assert.equal(words(picture, 56, 505, 0, 30), 0, `${repo} reaches the top`);
    assert.equal(words(picture, 56, 505, 600, 630), 0, `${repo} reaches the bottom`);
  }
});

test("an island of one ring is drawn", async () => {
  const touches = Array.from({ length: STORY_BINS }, (_, bin) => (bin === 80 ? 300 : 1));
  const code = encodeStoryOutline({ repo: "octocat/first-light", rings: [{ commits: 1, touches }] });
  const picture = read(await drawLinkPicture({ repo: "octocat/first-light", outline: decodeStoryOutline(code) }));
  assert.ok(drawn(picture, 600, 1100, 100, 520) > 50_000);
});

test("every character a repository name may hold has a shape in both fonts", () => {
  for (const character of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-/…") {
    for (const font of [NAME_FONT, TEXT_FONT]) assert.ok(font.glyphs[character]?.[1], `${character} has no shape`);
  }
});

test("the compressor's output inflates to what went in", () => {
  let seed = 5;
  const random = () => (seed = (seed * 75 + 74) % 65537);
  for (const size of [0, 1, 2, 3, 258, 259, 1201, 5000, 90_000]) {
    for (const data of [new Uint8Array(size), Uint8Array.from({ length: size }, () => random() & 255), Uint8Array.from({ length: size }, (_, at) => (at % 1201 < 40 || random() % 97 === 0 ? random() & 7 : (at / 300) & 255))]) {
      assert.deepEqual(new Uint8Array(inflateSync(deflate(data, 1201))), data);
    }
  }
});

const ask = (owner: string, repo: string, query = "") =>
  GET(new Request(`https://example.test/story/${owner}/${repo}/picture.png${query}`), { params: Promise.resolve({ owner, repo }) });

test("the route serves a lasting PNG and never fetches", async (context) => {
  context.mock.method(globalThis, "fetch", () => { throw new Error("the picture route must not fetch"); });
  const code = encodeStoryOutline(git);
  const response = await ask("git", "git", `?i=${code}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const body = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual(body, await drawLinkPicture({ repo: "git/git", outline: decodeStoryOutline(code) }));
  const extra = await ask("git", "git", `?utm_source=chat&i=${code}&x=1`);
  assert.deepEqual(new Uint8Array(await extra.arrayBuffer()), body);
});

test("an unreadable outline gives the picture without land, not an error", async () => {
  const bare = await drawLinkPicture({ repo: "git/git", outline: null });
  for (const query of ["", "?i=", "?i=nonsense", `?i=${"%3C".repeat(153)}`, `?i=2${encodeStoryOutline(git).slice(1)}`]) {
    const response = await ask("git", "git", query);
    assert.equal(response.status, 200, query);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bare, query);
  }
});

test("a name no repository can have is not found", async () => {
  for (const [owner, repo] of [["-git", "git"], ["git", ".."], ["git", "."], ["o".repeat(40), "a"], ["a", "r".repeat(101)], ["a b", "c"], ["a", "<svg>"], ["a_b", "c"], ["a", "b/c"], ["", "c"]] as const) {
    const refused = await GET(new Request("https://example.test/story/x/y/picture.png"), { params: Promise.resolve({ owner, repo }) });
    assert.equal(refused.status, 404, `${owner}/${repo}`);
    assert.equal(refused.headers.get("x-content-type-options"), "nosniff");
    assert.notEqual(refused.headers.get("content-type"), "image/png");
  }
});
