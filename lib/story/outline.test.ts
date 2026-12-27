import assert from "node:assert/strict";
import { test } from "node:test";
import { STORY_BINS } from "@commit-atlas/core/story";
import { buildStoryIsland, buildStoryIslandFromRadii } from "@commit-atlas/svg/story";
import { STORIES } from "./catalog";
import { decodeStoryOutline, encodeStoryOutline, STORY_OUTLINE_LENGTH } from "./outline";
import { storyVisitMarkdown } from "./pictures";

const ring = (touches: (bin: number) => number) => ({ commits: 1, touches: Array.from({ length: STORY_BINS }, (_, bin) => touches(bin)) });
const oneRing = { repo: "octocat/first-light", rings: [ring((bin) => (bin === 80 ? 300 : 1))] };

const nested = (contours: readonly (readonly number[])[]) => {
  assert.equal(contours.length, 7);
  contours.forEach((contour, index) => {
    assert.equal(contour.length, STORY_BINS);
    contour.forEach((value, bin) => {
      assert.ok(value >= (index ? contours[index - 1]![bin]! : 0), `contour ${index} crosses the one inside it at bin ${bin}`);
      assert.ok(value <= 0.8);
    });
  });
};

test("every story's outline is short, safe in a link and always the same", () => {
  assert.ok(STORY_OUTLINE_LENGTH <= 160);
  for (const { recording } of STORIES) {
    const code = encodeStoryOutline(recording);
    assert.equal(code.length, STORY_OUTLINE_LENGTH);
    assert.match(code, /^1[A-Za-z0-9_-]+$/u);
    assert.equal(encodeURIComponent(code), code);
    assert.equal(encodeStoryOutline(recording), code);
  }
});

test("the decoded outline is the island it came from, within what 24 directions can carry", () => {
  for (const { recording } of STORIES) {
    const island = buildStoryIsland(recording);
    const outline = decodeStoryOutline(encodeStoryOutline(recording));
    assert.ok(outline, recording.repo);
    nested(outline.contours);
    let error = 0;
    for (let contour = 1; contour <= 7; contour += 1) {
      for (let bin = 0; bin < STORY_BINS; bin += 1) error += Math.abs(outline.contours[contour - 1]![bin]! - island.reach((island.rings * contour) / 7, bin));
    }
    assert.ok(error / (7 * STORY_BINS) < 0.025, `${recording.repo} is off by ${error / (7 * STORY_BINS)}`);
  }
});

test("any well-formed code has nested contours, whatever it says", () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let seed = 11;
  const next = () => alphabet[(seed = (seed * 75 + 74) % 65537) % 64]!;
  for (let round = 0; round < 200; round += 1) {
    const outline = decodeStoryOutline(`1${Array.from({ length: STORY_OUTLINE_LENGTH - 1 }, next).join("")}`);
    assert.ok(outline);
    nested(outline.contours);
  }
  nested(decodeStoryOutline(`1${"_".repeat(STORY_OUTLINE_LENGTH - 1)}`)!.contours);
});

test("anything else gives null and never throws", () => {
  const code = encodeStoryOutline(oneRing);
  const empty = `1${"A".repeat(STORY_OUTLINE_LENGTH - 1)}`;
  for (const wrong of [null, undefined, "", "1", code.slice(0, -1), `${code}A`, `2${code.slice(1)}`, `${code.slice(0, -1)}+`, `${code.slice(0, -1)}.`, ` ${code.slice(1)}`, `${code.slice(0, -1)}é`, empty]) {
    assert.equal(decodeStoryOutline(wrong), null, String(wrong));
  }
});

test("an island of one ring works, and a history with no change is no island", () => {
  const outline = decodeStoryOutline(encodeStoryOutline(oneRing));
  assert.ok(outline);
  nested(outline.contours);
  assert.equal(decodeStoryOutline(encodeStoryOutline({ repo: "a/b", rings: [] })), null);
  assert.equal(decodeStoryOutline(encodeStoryOutline({ repo: "a/b", rings: [{ commits: 0, touches: [] }] })), null);
});

test("an island built from radii has the shores it was given, nested", () => {
  const shore = (radius: number) => Array.from({ length: STORY_BINS }, () => radius);
  const island = buildStoryIslandFromRadii("a/b", [shore(0.2), shore(0.1), shore(0.5)]);
  assert.equal(island.rings, 3);
  assert.equal(island.reach(1, 7), 0.2);
  assert.equal(island.reach(2, 7), 0.2);
  assert.equal(island.reach(3, 7), 0.5);
  assert.ok(island.bounds.right > 0.3 && island.bounds.left < -0.3);
  assert.throws(() => buildStoryIslandFromRadii("a/b", [[0.1, 0.2]]), RangeError);
});

test("the README picture of any repository carries a code the picture route can read, and no number", () => {
  const code = encodeStoryOutline(STORIES[0]!.recording);
  const markdown = storyVisitMarkdown("git/git", code, "https://example.test");
  assert.equal(markdown, `[![git/git as an island](https://example.test/story/git/git/picture.png?i=${code})](https://example.test/story/git/git?i=${code})`);
  assert.ok(decodeStoryOutline(new URL(/\((https:[^)]*picture[^)]*)\)/u.exec(markdown)![1]!).searchParams.get("i")));
});
