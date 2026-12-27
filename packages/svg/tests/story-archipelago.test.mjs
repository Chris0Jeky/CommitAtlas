import assert from "node:assert/strict";
import test from "node:test";
import { MAX_ARCHIPELAGO, placeStoryArchipelago, renderStoryArchipelago } from "../dist/story/index.js";
import { assertWellFormedXml } from "./scene-harness.mjs";

const day = (offset) => new Date(Date.UTC(2010, 0, 1) + offset * 86_400_000).toISOString().slice(0, 10);
/** `rings` steps of 30 days from `start`; the last one is always worked in. */
function project(repo, { start = 0, rings = 24, commits = 500 } = {}) {
  return {
    schemaVersion: 1, kind: "commitatlas-story-recording", repo, head: "a".repeat(40), commits, merges: 0,
    span: { from: day(start), to: day(start + rings * 30 - 1) }, stepDays: 30,
    areas: [{ label: "src/", from: 0, to: 120, touches: 9, since: day(start) }],
    rings: Array.from({ length: rings }, (_, index) => (index % 7 === 3 ? { commits: 0, touches: [] } : { commits: 2, touches: Array.from({ length: 120 }, (_, bin) => 1 + ((bin + index) % 5)) })),
    moments: [], chapters: [], limitations: [],
  };
}
const three = [project("octo/old", { rings: 120, commits: 60000 }), project("octo/young", { start: 3000, rings: 20, commits: 900 }), project("octo/tiny", { start: 1500, rings: 1, commits: 1 })];
const crowd = (count) => Array.from({ length: count }, (_, index) => project(`octo/a-project-with-a-long-name-${index}`, { start: index * 90, commits: 10 ** (index % 6) }));

test("every number of projects fits, in both layouts, inside the chart and apart from each other", () => {
  for (const layout of ["wide", "tall"]) {
    const [width, height] = layout === "wide" ? [1200, 630] : [720, 1040];
    for (let count = 1; count <= MAX_ARCHIPELAGO; count += 1) {
      const spots = placeStoryArchipelago(crowd(count), { layout }).map((spot) => ({ x: spot.x * width, y: spot.y * height, r: spot.rx * width }));
      assert.equal(spots.length, count);
      for (const [index, spot] of spots.entries()) {
        assert.ok(spot.r > 3 && spot.x - spot.r > 20 && spot.x + spot.r < width - 20 && spot.y - spot.r > 20 && spot.y + spot.r < height - 64, `${layout} ${count}: ${JSON.stringify(spot)}`);
        for (const other of spots.slice(index + 1)) assert.ok(Math.hypot(spot.x - other.x, spot.y - other.y) > spot.r + other.r, `${layout} ${count}: two islands touch`);
      }
    }
  }
});

test("one island whose first commit is not certain changes what the summit is called", () => {
  const near = { ...three[0], moments: [{ id: "first", date: day(0), mark: "first", origin: "observed", title: "The earliest commit found", url: "https://github.com/octo/old", bin: null }] };
  assert.match(renderStoryArchipelago(three), /Summit: the first commit\./u);
  const svg = renderStoryArchipelago([near, three[1]]);
  assert.match(svg, /Summit: the earliest commit found\./u);
  assert.match(svg, /Its summit is the earliest commit found and/u);
  assert.doesNotMatch(svg, /the first commit/u);
});

test("ten times the commits is one step wider, whatever the age", () => {
  const spots = placeStoryArchipelago([project("octo/a", { commits: 10 }), project("octo/b", { commits: 100, rings: 60 }), project("octo/c", { commits: 1000 })]);
  const [a, b, c] = spots.map((spot) => spot.rx);
  assert.ok(Math.abs((b - a) - (c - b)) < 1e-9 && b > a);
});

test("a colour is the same date on every island", () => {
  const fills = (svg, which) => [...svg.matchAll(new RegExp(`<use href="#i${which}-(\\d+)" fill="(#[0-9a-f]{6})" stroke`, "g"))].map((match) => match[2]);
  // Two projects alive over the same years draw from the same colours, whatever they are called or did.
  const twins = renderStoryArchipelago([project("octo/a", { rings: 60 }), project("octo/b", { rings: 60, commits: 7 })]);
  const [large, small] = [fills(twins, 0), fills(twins, 1)];
  assert.ok(small.length >= 10 && small.every((colour) => large.includes(colour)));
  // A project that starts late has none of the colours of the early years.
  const svg = renderStoryArchipelago(three);
  const early = fills(svg, 0).slice(-8); const late = fills(svg, 1);
  assert.ok(early.length === 8 && late.length >= 10);
  assert.ok(late.every((colour) => !early.includes(colour)));
});

test("the strip names each day's colour as the islands wear it", () => {
  const strip = (svg) => [...svg.matchAll(/<rect x="[\d.]+" y="566" [^>]*fill="(#[0-9a-f]{6})"/g)].map((match) => match[1]);
  const fills = (svg, which) => [...svg.matchAll(new RegExp(`<use href="#i${which}-(\\d+)" fill="(#[0-9a-f]{6})" stroke`, "g"))].map((match) => match[2]);
  // One day of work, on the first of 44 days: only the first cell's colour.
  const oneDay = { ...project("octo/day", { rings: 1 }), stepDays: 1, span: { from: day(0), to: day(0) } };
  const long = { ...project("octo/long", { rings: 44 }), stepDays: 1, span: { from: day(0), to: day(43) } };
  const svg = renderStoryArchipelago([oneDay, long]);
  assert.equal(strip(svg).length, 44);
  assert.deepEqual([...new Set(fills(svg, 0))], [strip(svg)[0]]);
  for (const colour of fills(svg, 1)) assert.ok(strip(svg).includes(colour));
});

test("a last ring of few days fills in those days", () => {
  // 43 days in rings of 30: the last ring is 13 days long, so just before the end it is nearly whole.
  const short = { ...project("octo/short", { rings: 2 }), span: { from: day(0), to: day(42) } };
  const outline = (index) => new RegExp(`<path id="i0-${index}" d="M(-?[\\d.]+) (-?[\\d.]+)`, "u").exec(renderStoryArchipelago([short])).slice(1).map(Number);
  const count = (renderStoryArchipelago([short]).match(/<path id="i0-/gu) ?? []).length;
  const [end, before, earlier] = [count - 1, count - 2, count - 3].map(outline);
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  assert.ok(gap(end, before) < gap(before, earlier) * 2, "no jump at the shore");
});

test("names stay in their room, and twins are told apart", () => {
  const named = (svg) => [...svg.matchAll(/font-style="italic" font-size="[\d.]+" fill="[^"]+"([^>]*)>([^<]+)<\/text>/gu)].map((match) => [match[2], match[1]]);
  const twins = named(renderStoryArchipelago([project("alice/api"), project("bob/api"), project(`octo/${"I".repeat(100)}`)])).filter(([text]) => !text.includes("in one sea"));
  assert.deepEqual(twins.slice(0, 2).map(([text]) => text), ["alice/api", "bob/api"]);
  assert.match(twins[2][1], /textLength="\d/u);
});

test("a history without a changed file, an early end and a short calendar are said in words", () => {
  const empty = { ...project("octo/empty", { rings: 1, commits: 1 }), rings: [{ commits: 1, touches: [] }] };
  assert.match(renderStoryArchipelago([empty, project("octo/b")]), />2010, 1 commit, no file changed</u);
  assert.match(renderStoryArchipelago([project("octo/ended", { rings: 30 }), project("octo/alive", { rings: 90 })]), />2010 to 2012, 500 commits</u);
  const week = { ...project("octo/week", { rings: 1 }), stepDays: 7, span: { from: "2026-04-01", to: "2026-04-07" } };
  assert.match(renderStoryArchipelago([week]), />1 Apr 2026<.*>7 Apr 2026</su);
});

test("the picture is safe, stands alone and says what it shows", () => {
  const hostile = [project('octo/<script>alert("x")</script>&'), project("octo/b")];
  for (const options of [{}, { layout: "tall" }, { theme: "paper", motion: "grow" }, { title: '<img src=x onerror="1">' }]) {
    const svg = renderStoryArchipelago(hostile, options);
    assertWellFormedXml(svg);
    assert.doesNotMatch(svg, /<script|<img|<foreignObject|<filter|href="(?!#)|url\((?!#)/u);
  }
  const svg = renderStoryArchipelago(three);
  assert.match(svg, /<desc>[^<]*A colour is the same date on every island[^<]*octo\/tiny: 1 commit, /u);
  assert.match(svg, />Three projects</u);
  assert.equal(svg, renderStoryArchipelago(three));
});

test("the growing picture rests as the still one", () => {
  const still = renderStoryArchipelago(three); const grow = renderStoryArchipelago(three, { motion: "grow" });
  const bare = grow.replace(/<style>.*?<\/style>/su, "").replace(/<path class="h"[^>]*\/>/u, "").replace(/<g class="[^"]*">/gu, "<g>");
  assert.equal((bare.match(/<g>/gu) ?? []).length > 20, true);
  assert.equal(bare.replace(/<\/?g[^>]*>/gu, ""), still.replace(/<\/?g[^>]*>/gu, ""));
  assert.doesNotMatch(still, /<style|class=/u);
});

test("it refuses what it cannot draw honestly", () => {
  assert.throws(() => renderStoryArchipelago([]), /1 to 12/u);
  assert.throws(() => renderStoryArchipelago(crowd(MAX_ARCHIPELAGO + 1)), /1 to 12/u);
  assert.throws(() => renderStoryArchipelago([project("octo/a"), project("Octo/A")]), /twice/u);
});
