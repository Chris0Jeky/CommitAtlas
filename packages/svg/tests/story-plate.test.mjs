import assert from "node:assert/strict";
import test from "node:test";
import { renderStoryPlate } from "../dist/story/index.js";
import { assertWellFormedXml } from "./scene-harness.mjs";

const BINS = 120;
const touches = (fn) => Array.from({ length: BINS }, (_, bin) => fn(bin));
const KIB = 1024;

function recording(over = {}) {
  return {
    schemaVersion: 1, kind: "commitatlas-story-recording", repo: "octo/atlas", head: "a".repeat(40), commits: 5, merges: 0,
    span: { from: "2024-01-01", to: "2024-03-01" }, stepDays: 20,
    areas: [
      { label: "src/", from: 0, to: 60, touches: 100, since: "2024-01-01" },
      { label: "docs/", from: 60, to: 120, touches: 40, since: "2024-01-02" },
    ],
    rings: [
      { commits: 3, touches: touches((bin) => 2 + (bin % 7)) },
      { commits: 0, touches: [] },
      { commits: 2, touches: touches((bin) => (bin > 40 && bin < 70 ? 30 : 1)) },
    ],
    moments: [
      { id: "m0", date: "2024-01-01", mark: "first", origin: "observed", title: "The first commit", url: "https://github.com/octo/atlas/commit/aaaa", bin: 0 },
      { id: "m1", date: "2024-02-20", mark: "busiest", origin: "derived", title: "The busiest stretch", url: "https://github.com/octo/atlas", bin: 50 },
      { id: "m2", date: "2024-03-01", mark: "latest", origin: "observed", title: "The latest commit", url: "https://github.com/octo/atlas", bin: null },
    ],
    chapters: [], limitations: [],
    ...over,
  };
}

/** A big, uneven history: 90 rings, 24 moments, 9 areas, long titles. The size budget is judged on this. */
function heavy(repo = "octo/heavy") {
  const rings = Array.from({ length: 90 }, (_, index) => (index % 17 === 9 ? { commits: 0, touches: [] }
    : { commits: 1 + (index % 5), touches: touches((bin) => 1 + ((bin * 7 + index * 13) % 23) * (index < 30 ? 6 : 1) + (bin > 20 && bin < 50 ? index : 0)) }));
  const areas = Array.from({ length: 9 }, (_, index) => ({ label: `area-number-${index}/subdirectory/`, from: Math.round((index * BINS) / 9), to: Math.round(((index + 1) * BINS) / 9), touches: 1000 - index * 90, since: "2010-01-01" }));
  const marks = ["first", "release", "area", "sweep", "busiest", "quiet", "return", "count", "latest", "declared"];
  const origins = ["observed", "derived", "declared"];
  const moments = Array.from({ length: 24 }, (_, index) => ({
    id: `m${index}`, date: new Date(Date.UTC(2010, 0, 1) + index * 230 * 86_400_000).toISOString().slice(0, 10), mark: marks[index % marks.length],
    origin: origins[index % 3], title: `A moderately long title for moment number ${index} that goes on for a while to test wrapping`, url: "https://github.com/octo/heavy", bin: index % 5 === 4 ? null : (index * 11) % BINS,
  }));
  return recording({ repo, commits: 61734, span: { from: "2010-01-01", to: "2026-12-22" }, stepDays: 69, areas, rings, moments });
}

const oneCommit = () => recording({
  commits: 1, span: { from: "2026-12-22", to: "2026-12-22" }, stepDays: 1,
  rings: [{ commits: 1, touches: touches(() => 1) }],
  moments: [{ id: "m0", date: "2026-12-22", mark: "first", origin: "observed", title: "The first commit", url: "https://github.com/octo/atlas", bin: 3 }],
});
const quietTail = () => recording({
  commits: 6, span: { from: "2020-01-01", to: "2026-12-22" }, stepDays: 30,
  rings: [{ commits: 6, touches: touches((bin) => 1 + (bin % 5)) }, ...Array.from({ length: 85 }, () => ({ commits: 0, touches: [] }))],
});
const steady = () => recording({
  commits: 80, span: { from: "2020-01-01", to: "2022-01-01" }, stepDays: 10,
  rings: Array.from({ length: 73 }, () => ({ commits: 1, touches: touches(() => 5) })),
});
const hostile = () => recording({
  repo: 'evil"><script>alert(1)</script>/x&y<z>',
  moments: [
    { id: "m0", date: "2024-01-01", mark: "first", origin: "observed", title: '</text><script>alert("x")</script> & "quotes" \u0007 ]]>', url: "https://github.com/o/r", bin: 0 },
    { id: "m1", date: "2024-02-20", mark: "busiest", origin: "derived", title: "<img src=x onerror=alert(1)> ".repeat(8), url: "https://github.com/o/r", bin: 50 },
    { id: "m2", date: "2024-03-01", mark: "latest", origin: "declared", title: "日本語のタイトル 🚀 \u202eevil", url: "https://github.com/o/r", bin: null },
  ],
  areas: [{ label: '<b onload="x">src&/', from: 0, to: 60, touches: 100, since: "2024-01-01" }, { label: "docs/", from: 60, to: 120, touches: 40, since: "2024-01-02" }],
});

const THEMES = ["ember", "midnight", "aurora", "paper"];
const LAYOUTS = { wide: [1200, 630], tall: [900, 1200] };
const marks = (document) => document.nodes.filter((node) => node.name === "use" && node.attrs.x !== undefined && /^#p[odx]$/.test(node.attrs.href ?? ""));
const textOf = (node) => node.parts.filter((part) => typeof part === "string").join("");

test("the same recording always draws the same plate, in every theme and layout", () => {
  for (const theme of THEMES) for (const layout of Object.keys(LAYOUTS)) {
    const first = renderStoryPlate(recording(), { theme, layout });
    assert.equal(renderStoryPlate(recording(), { theme, layout }), first);
    assert.equal(renderStoryPlate(structuredClone(recording()), { theme, layout }), first);
  }
  assert.notEqual(renderStoryPlate(recording(), { theme: "ember" }), renderStoryPlate(recording(), { theme: "paper" }));
  assert.notEqual(renderStoryPlate(recording(), { layout: "wide" }), renderStoryPlate(recording(), { layout: "tall" }));
  assert.equal(renderStoryPlate(recording()), renderStoryPlate(recording(), { theme: "ember", layout: "wide" }));
  assert.equal(renderStoryPlate(recording(), { theme: "nope" }), renderStoryPlate(recording(), { theme: "ember" }));
});

test("the plate is a well-formed, sized, accessible image with a real title and description", () => {
  for (const [layout, [width, height]] of Object.entries(LAYOUTS)) {
    const svg = renderStoryPlate(recording(), { layout });
    const document = assertWellFormedXml(svg);
    const root = document.root;
    assert.equal(root.name, "svg");
    assert.equal(root.attrs.role, "img");
    assert.equal(root.attrs.viewBox, `0 0 ${width} ${height}`);
    assert.equal(root.attrs.width, String(width));
    assert.equal(root.attrs.height, String(height));
    const title = document.nodes.find((node) => node.name === "title");
    const desc = document.nodes.find((node) => node.name === "desc");
    assert.ok(title && desc);
    assert.equal(root.attrs["aria-label"], textOf(title));
    assert.match(textOf(title), /octo\/atlas: 5 commits from 2024-01-01 to 2024-03-01/u);
    assert.ok(textOf(desc).length > 200);
    assert.deepEqual(document.nodes.filter((node) => node.name === "title" || node.name === "desc").length, 2);
    const ids = document.nodes.map((node) => node.attrs.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, "ids are unique");
  }
});

test("a first commit that may not be the first is not called so", () => {
  const plain = recording();
  const near = renderStoryPlate(recording({ moments: plain.moments.map((moment) => (moment.mark === "first" ? { ...moment, title: "The earliest commit found" } : moment)) }));
  assert.match(near, /Summit: the earliest commit found\./u);
  assert.match(near, /The summit is the earliest commit found,/u);
  assert.doesNotMatch(near, /the first commit/iu);
  assert.match(renderStoryPlate(plain), /Summit: the first commit\./u);
});

test("title, description and visible numbers match the recording exactly", () => {
  const svg = renderStoryPlate(heavy("git/git"), { layout: "tall" });
  const document = assertWellFormedXml(svg);
  const desc = textOf(document.nodes.find((node) => node.name === "desc"));
  assert.match(textOf(document.nodes.find((node) => node.name === "title")), /git\/git: 61734 commits from 2010-01-01 to 2026-12-22/u);
  assert.match(desc, /61734 commits from 2010-01-01 to 2026-12-22, in 90 steps of 69 days, drawn as \d+ contours/u);
  const contours = Number(/drawn as (\d+) contours/u.exec(desc)[1]);
  assert.ok(contours >= 20 && contours <= 40, `contours ${contours}`);
  const texts = document.nodes.filter((node) => node.name === "text").map(textOf);
  assert.ok(texts.includes("61,734 commits over 17.0 years"));
  assert.ok(texts.includes("2010 to 2026"));
  assert.ok(texts.includes("Summit: the first commit. Shore: 22 Dec 2026. Each contour: 207 days.") || texts.some((line) => /^Summit: the first commit\. Shore: 22 Dec 2026\. Each contour: \d+ days\.$/u.test(line)));
  assert.ok(texts.includes("drawn from Git history by CommitAtlas"));
  const marked = Number(/(\d+) moments are marked/u.exec(desc)[1]);
  assert.equal(marked, 10, "tall marks at most ten");
  assert.equal(Number(/(\d+) moments are marked/u.exec(renderStoryPlate(heavy(), { layout: "wide" }).match(/<desc>[^<]*<\/desc>/u)[0])[1]), 7, "wide marks at most seven");
  const wide = assertWellFormedXml(renderStoryPlate(recording(), { layout: "wide" })).nodes.filter((node) => node.name === "text").map(textOf);
  assert.ok(wide.includes("Each contour: 20 days."));
  assert.ok(wide.includes("5 commits over 2 months"));
  assert.ok(wide.includes("Shore: 1 Mar 2024."));
});

test("a span in months is never rounded up", () => {
  const over = (from, to) => /5 commits over ([^<]+)</u.exec(renderStoryPlate(recording({ span: { from, to } })))?.[1];
  assert.equal(over("2026-08-02", "2026-12-26"), "4 months");
  assert.equal(over("2026-08-02", "2027-01-01"), "4 months");
  assert.equal(over("2026-08-02", "2027-01-02"), "5 months");
  assert.equal(over("2026-01-31", "2026-03-20"), "1 month");
});

test("owner text is escaped everywhere and never becomes markup", () => {
  for (const layout of Object.keys(LAYOUTS)) {
    const svg = renderStoryPlate(hostile(), { layout, theme: "aurora" });
    const document = assertWellFormedXml(svg);
    assert.ok(!svg.includes("<script"));
    assert.ok(!svg.includes("<img"));
    assert.ok(document.nodes.every((node) => !["script", "style", "image", "foreignObject", "animate", "set"].includes(node.name)));
    assert.ok(document.nodes.every((node) => Object.keys(node.attrs).every((name) => !name.startsWith("on"))));
    assert.ok(svg.includes("&lt;img src=x"), "the quoted text survives as text");
    assert.ok(!svg.includes("\u0007"));
    assert.ok(!svg.includes("\u202e"));
  }
});

test("no script, style, animation, external reference or link ever enters the plate", () => {
  for (const theme of THEMES) for (const layout of Object.keys(LAYOUTS)) {
    const svg = renderStoryPlate(heavy(), { theme, layout });
    const document = assertWellFormedXml(svg);
    for (const node of document.nodes) {
      assert.ok(!["script", "style", "image", "foreignObject", "animate", "animateTransform", "animateMotion", "set", "a", "filter", "link"].includes(node.name), node.name);
      for (const [name, value] of Object.entries(node.attrs)) {
        assert.ok(!/^on/iu.test(name));
        if (name === "href" || name === "xlink:href") assert.match(value, /^#[A-Za-z0-9]+$/u);
        if (/url\(/iu.test(value)) assert.match(value, /^url\(#[A-Za-z0-9]+\)$/u);
      }
    }
    assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg")/u.test(svg), "no URL but the namespace");
    assert.ok(!svg.includes("@import") && !svg.includes("@font-face") && !svg.includes("javascript:"));
    assert.ok(!svg.includes("NaN") && !svg.includes("Infinity") && !svg.includes("undefined"));
  }
});

test("a growing plate is the still one with motion on top, and rests within 45 seconds", () => {
  for (const layout of Object.keys(LAYOUTS)) for (const input of [recording(), heavy(), oneCommit(), quietTail(), hostile()]) {
    const still = assertWellFormedXml(renderStoryPlate(input, { layout }));
    const svg = renderStoryPlate(input, { layout, motion: "grow" });
    const grown = assertWellFormedXml(svg);
    const count = (document, name) => document.nodes.filter((node) => node.name === name).length;
    for (const name of ["use", "text", "circle", "rect"]) assert.equal(count(grown, name), count(still, name), name);
    assert.equal(count(grown, "style"), 1);
    assert.equal(count(grown, "script"), 0);
    const css = textOf(grown.nodes.find((node) => node.name === "style"));
    assert.ok(!/url\(|@import|infinite/iu.test(css));
    const outside = css.replace(/@media \(prefers-reduced-motion:no-preference\)\{(?:[^{}]*\{[^{}]*\})*\}/u, "").replace(/@keyframes \w+\{(?:[^{}]*\{[^{}]*\})*\}/gu, "");
    assert.equal(outside, "", "nothing changes the picture for a reader who prefers no motion");
    for (const [, seconds, rounds] of css.matchAll(/animation:\w+ (\d+)s linear (\d+)/gu)) assert.ok(seconds * rounds <= 45);
    for (const node of grown.nodes) for (const name of (node.attrs.class ?? "").split(" ").filter((name) => name && name !== "l")) assert.ok(css.includes(`.${name}{animation:${name} `) && css.includes(`@keyframes ${name}{`), name);
    if (layout === "wide") {
      const hand = grown.nodes.find((node) => node.attrs.class === "h");
      assert.equal(hand.attrs.opacity, "0", "the hand is gone at rest, so the picture is the still one");
    }
    const shore = /4%,64%\{opacity:0/u;
    assert.ok(shore.test(css), "the shore appears no sooner than the hand reaches it");
    for (const [, from, to] of css.matchAll(/4%,([\d.]+)%\{opacity:0[^}]*\}([\d.]+)%/gu)) assert.ok(Number(from) >= 4 && Number(to) > Number(from) && Number(to) < 100, `${from} ${to}`);
    assert.ok(Buffer.byteLength(svg) <= 100 * KIB, `${Buffer.byteLength(svg)} bytes`);
  }
  assert.equal(renderStoryPlate(recording(), { motion: "still" }), renderStoryPlate(recording()));
});

test("every output stays within 90 KiB and uses one decimal at most", () => {
  for (const theme of THEMES) for (const layout of Object.keys(LAYOUTS)) {
    for (const input of [heavy(), heavy("a-much-longer-owner-name/a-much-longer-repository-name"), steady(), quietTail(), hostile()]) {
      const svg = renderStoryPlate(input, { theme, layout });
      assert.ok(Buffer.byteLength(svg) <= 90 * KIB, `${theme} ${layout} ${Buffer.byteLength(svg)} bytes`);
    }
  }
  const svg = renderStoryPlate(heavy(), { theme: "ember", layout: "wide" });
  const paths = [...svg.matchAll(/ d="([^"]+)"/gu)].map((match) => match[1]);
  assert.ok(paths.length > 20);
  for (const path of paths) assert.ok(!/\d\.\d\d/u.test(path), "path numbers carry at most one decimal");
  assert.ok(svg.includes("<use "), "contours are shared with use");
});

test("markers and text stay inside the canvas, and a null bin is listed but not drawn", () => {
  for (const theme of THEMES) for (const layout of Object.keys(LAYOUTS)) {
    const [width, height] = LAYOUTS[layout];
    for (const input of [recording(), heavy(), oneCommit(), quietTail(), steady(), hostile()]) {
      const document = assertWellFormedXml(renderStoryPlate(input, { theme, layout }));
      for (const node of marks(document)) {
        const x = Number(node.attrs.x); const y = Number(node.attrs.y);
        assert.ok(x >= 12 && x <= width - 12 && y >= 12 && y <= height - 12, `${layout} marker at ${x},${y}`);
      }
      for (const node of document.nodes.filter((entry) => entry.name === "text" && entry.attrs.x !== undefined)) {
        const x = Number(node.attrs.x); const y = Number(node.attrs.y);
        assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, `${layout} text at ${x},${y}`);
      }
    }
  }
  const document = assertWellFormedXml(renderStoryPlate(recording(), { layout: "wide" }));
  // three moments are listed; two have a place, so two chart markers and two key glyphs, plus one dashed key square
  assert.equal(marks(document).filter((node) => node.attrs.x !== undefined).length, 4);
  assert.equal(document.nodes.filter((node) => node.attrs["stroke-dasharray"] === "3 2").length, 2, "one in the key, one in the legend");
  const lines = document.nodes.filter((node) => node.name === "text").map(textOf);
  for (const title of ["The first commit", "The busiest stretch", "The latest commit"]) assert.ok(lines.includes(title), title);
});

test("observed and derived moments are drawn differently and the key says how", () => {
  const document = assertWellFormedXml(renderStoryPlate(recording(), { layout: "wide" }));
  const hrefs = new Set(marks(document).map((node) => node.attrs.href));
  assert.ok(hrefs.has("#po") && hrefs.has("#pd"));
  const lines = document.nodes.filter((node) => node.name === "text").map(textOf);
  assert.ok(lines.includes("Read from Git"));
  assert.ok(lines.includes("Worked out"));
  assert.ok(lines.includes("Whole project"));
});

test("one commit and an all-quiet tail still make a plate", () => {
  const single = assertWellFormedXml(renderStoryPlate(oneCommit(), { layout: "wide" }));
  const texts = single.nodes.filter((node) => node.name === "text").map(textOf);
  assert.ok(texts.includes("1 commit"), "no span clause for a single day");
  assert.ok(texts.includes("2026"));
  assert.ok(single.nodes.some((node) => node.name === "use" && /^#p\d+$/u.test(node.attrs.href)), "the island has land");
  const quiet = renderStoryPlate(quietTail(), { layout: "tall" });
  assertWellFormedXml(quiet);
  assert.match(quiet, /stroke-opacity="\.7"/u, "the long silence is drawn as a cliff with ticks");
  assert.ok(!renderStoryPlate(steady(), { layout: "wide" }).includes('stroke-opacity=".88"'), "a steady climb has no cliff");
  const empty = renderStoryPlate(recording({ rings: [], areas: [], moments: [], commits: 0 }), { layout: "wide" });
  assertWellFormedXml(empty);
  assert.match(empty, /No moments are marked\./u);
});

test("a very long repository name is split, scaled or cut, never left to run off the plate", () => {
  const long = "an-extremely-long-organisation-name/the-most-extraordinarily-long-repository-name-ever-seen-in-the-wild";
  for (const layout of Object.keys(LAYOUTS)) {
    const svg = renderStoryPlate(recording({ repo: long }), { layout });
    const document = assertWellFormedXml(svg);
    const big = document.nodes.filter((node) => node.name === "text" && Number(node.attrs["font-size"]) >= 17 && node.attrs["font-family"].startsWith("Georgia") && node.attrs["font-weight"] === "700");
    assert.ok(big.length >= 1 && big.length <= 3);
    const widest = Math.max(...big.map((node) => textOf(node).length * Number(node.attrs["font-size"]) * 0.45));
    assert.ok(widest <= (layout === "wide" ? 330 : 780), `name width ${widest}`);
    assert.match(textOf(document.nodes.find((node) => node.name === "title")), /an-extremely-long-organisation-name\/the-most-extraordinarily-long-repository-name-ever-seen-in-the-wild/u);
  }
});

test("bad moments never produce a bad coordinate", () => {
  const messy = recording({ moments: [
    { id: "a", date: "not-a-date", mark: "first", origin: "observed", title: "Bad date", url: "https://github.com/o/r", bin: 4 },
    { id: "b", date: "2024-02-01", mark: "release", origin: "observed", title: "Bad bin", url: "https://github.com/o/r", bin: 9999 },
    { id: "c", date: "2024-02-01", mark: "release", origin: "observed", title: "", url: "https://github.com/o/r", bin: 4 },
    { id: "d", date: "2023-01-01", mark: "area", origin: "observed", title: "Before the span", url: "https://github.com/o/r", bin: 4.5 },
  ] });
  const svg = renderStoryPlate(messy, { layout: "tall" });
  assertWellFormedXml(svg);
  assert.ok(!svg.includes("NaN"));
});

test("a plate says up to when a direction is a place", () => {
  const reading = { from: "github-api", on: "2024-03-01", calls: 40, every: false, compared: 1, short: false };
  const cut = renderStoryPlate(recording({ reading: { ...reading, filesTo: "2024-01-20" }, rings: [recording().rings[0], { commits: 4, touches: [] }, { commits: 2, touches: [] }] }));
  assertWellFormedXml(cut);
  assert.match(cut, /The place is known up to 20 Jan 2024; later land rises evenly/);
  assert.match(cut, /up to\s*(<\/text><text[^>]*>)?\s*Jan 2024\. Later land is even\./);
  assert.doesNotMatch(renderStoryPlate(recording({ reading })), /Later land|later land/);
});
