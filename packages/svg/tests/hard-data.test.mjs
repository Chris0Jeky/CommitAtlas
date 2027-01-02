import assert from "node:assert/strict";
import test from "node:test";
import * as svg from "../dist/index.js";
import { parseSceneXml, sceneXmlText } from "../dist/scene-svg.js";
import { demoContributions, demoProfile } from "../../github/dist/index.js";
import { calculateContributionMetrics } from "../../core/dist/index.js";
import { deliveryFixture } from "./delivery.fixture.mjs";
import { signatureInputs } from "./signature.fixture.mjs";

/** Cards and scenes with the data that breaks them: long names, big counts, full windows, nothing at all. */
const NOW = new Date("2026-12-28T12:00:00Z");
const window = { from: "2025-12-29", to: "2026-12-28", days: 365 };

/** About what a reader's fonts take: DejaVu Sans Mono and Menlo advance 0.602 em, Arial about half an em. */
function painted(value, size, mono, tracking) {
  return [...value].reduce((sum, character) => {
    const code = character.codePointAt(0);
    const em = /\p{M}/u.test(character) ? 0 : code >= 0x1100 && code !== 0x2026 ? 1 : mono ? 0.602 : /[MWm%@]/u.test(character) ? 0.87 : /[A-Z]/u.test(character) ? 0.68 : /[ijlt.,;:'| ·]/u.test(character) ? 0.28 : 0.55;
    return sum + em * size + (em ? tracking : 0);
  }, 0);
}
function nodes(output, name) {
  const found = [];
  const walk = (node, dx, dy) => {
    const moved = /translate\(([-\d.]+)[ ,]([-\d.]+)\)/u.exec(node.attrs.transform ?? "");
    if (moved) { dx += Number(moved[1]); dy += Number(moved[2]); }
    if (node.name === name) found.push({ node, dx, dy });
    for (const child of node.children) walk(child, dx, dy);
  };
  walk(parseSceneXml(output).root, 0, 0);
  return found;
}
/** Every line of text with the box it takes. */
function texts(output) {
  const inherited = parseSceneXml(output).root.attrs["font-family"] ?? "";
  const lines = nodes(output, "text").flatMap(({ node, dx, dy }) => {
    const spans = node.children.filter(child => child.name === "tspan");
    return (spans.length ? spans : [node]).map(line => ({ line, attrs: { ...node.attrs, ...line.attrs }, dx, dy }));
  });
  return lines.map(({ line, attrs, dx, dy }) => {
    const value = sceneXmlText(line), size = Number(attrs["font-size"]);
    const width = attrs.textLength ? Number(attrs.textLength) : painted(value, size, /mono/u.test(attrs["font-family"] ?? inherited), Number(attrs["letter-spacing"] ?? 0));
    const x = Number(attrs.x) + dx, y = Number(attrs.y) + dy;
    const left = attrs["text-anchor"] === "end" ? x - width : attrs["text-anchor"] === "middle" ? x - width / 2 : x;
    return { value, size, left, right: left + width, top: y - size * 0.75, bottom: y + size * 0.2, y };
  });
}
const found = (output, pattern) => {
  const line = texts(output).find(({ value }) => pattern.test(value));
  assert.ok(line, `no text like ${pattern}: ${texts(output).map(({ value }) => value).join(" | ")}`);
  return line;
};
function assertNoOverlap(output, label) {
  const all = texts(output);
  all.forEach((one, index) => all.slice(index + 1).forEach(other => {
    const across = Math.min(one.right, other.right) - Math.max(one.left, other.left);
    const down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
    assert.ok(across <= 1 || down <= 1, `${label}: "${one.value}" runs over "${other.value}"`);
  }));
}
const rects = output => nodes(output, "rect").map(({ node, dx, dy }) => ({
  ...node.attrs, left: Number(node.attrs.x ?? 0) + dx, top: Number(node.attrs.y ?? 0) + dy, width: Number(node.attrs.width), height: Number(node.attrs.height),
}));

test("the cadence pointer stands over the busiest day, in every motion profile", () => {
  const days = Array.from({ length: 28 }, (_, index) => ({ date: new Date(Date.UTC(2026, 10, 30 + index)).toISOString().slice(0, 10), count: index % 7 === 3 ? 9 : 1 }));
  for (const motion of ["none", "subtle", "ambient"]) for (const width of [420, 480, 720]) {
    const card = svg.renderCadenceCard({ days }, { width, motion });
    const pointers = [...card.matchAll(/<path d="M([\d.]+) ([\d.]+)l3\.5 (-?)6h-7z"/g)];
    assert.equal(pointers.length, 1, `${motion}/${width}`);
    const day = found(card, /^THU$/), share = found(card, /^60%$/);
    assert.ok(Math.abs(Number(pointers[0][1]) - (day.left + day.right) / 2) < 3, `${motion}/${width}: the pointer is not over Thursday`);
    assert.ok(Number(pointers[0][2]) <= share.top, `${motion}/${width}: the pointer covers the percentage`);
  }
  const level = svg.renderCadenceCard({ days: days.map(day => ({ ...day, count: 2 })) }, { motion: "ambient" });
  assert.doesNotMatch(level, /h-7z/, "a mark over every day would mark none");
  assert.equal(svg.measureCardMotion(level, "cadence").animatedElements, 0);
});

const rhythm = { rhythm: { score: 100, level: "relentless", basis: "x" }, currentStreak: 365, currentStreakBoundary: "open", currentStreakThrough: "2026-12-28", density: 100, activeDays: 365, window,
  trend: { buckets: [1, 2, 3], recent28Days: 148_446, changePercent: -1, direction: "down" } };

test("the Rhythm readings keep to their column and are said whole", () => {
  for (const width of [420, 480, 600, 720, 860]) {
    for (const data of [rhythm, { ...rhythm, currentStreakThrough: "2026-12-27" }, { ...rhythm, density: Number.NaN, activeDays: Number.NaN, currentStreak: Number.NaN },
      { ...rhythm, density: 33.3, activeDays: Number.NaN }, { ...rhythm, density: Number.NaN }]) {
      const card = svg.renderRhythmCard(data, { width });
      assertNoOverlap(card, `rhythm ${width}`);
      for (const line of texts(card)) assert.doesNotMatch(line.value, /…/u, `rhythm ${width} cuts "${line.value}"`);
      const bars = rects(card).filter(rect => rect.rx === "3");
      for (const line of texts(card).filter(({ left }) => left >= 160 && left < 200)) {
        assert.ok(bars.every(bar => line.right <= bar.left || line.bottom <= bar.top || line.top >= bar.top + bar.height), `rhythm ${width}: "${line.value}" runs under the bars`);
      }
    }
    const card = svg.renderRhythmCard(rhythm, { width });
    found(card, /^Current streak 365\+ days · OPEN$/);
    found(card, /^365-day window$/);
  }
  assert.equal(found(svg.renderRhythmCard(rhythm, { width: 480 }), /^WEEKLY RHYTHM$/).left, found(svg.renderRhythmCard(rhythm, { width: 480 }), /PERSONAL CONSISTENCY/).left);
});

test("a rhythm score of 0 draws no arc", () => {
  assert.match(svg.renderRhythmCard(rhythm), /stroke-linecap="round"/);
  assert.doesNotMatch(svg.renderRhythmCard({ ...rhythm, rhythm: { ...rhythm.rhythm, score: 0 } }), /stroke-linecap="round"/);
});

const breakdown = { commits: 70, issues: 5, pullRequests: 18, reviews: 7 };
function atlas(days, overrides = {}) {
  const total = days.reduce((sum, { count }) => sum + count, 0);
  return { profile: { name: "A", login: "a", repositories: 0, followers: 0, stars: 0 }, total, activeDays: 1, density: 1, averagePerDay: total / days.length, currentStreak: 0, longestStreak: 0,
    window, activity: days, breakdown, breakdownBasis: "public-profile-percentages", trend: rhythm.trend, rhythm: rhythm.rhythm, generatedAt: NOW.toISOString(), ...overrides };
}

test("the Atlas mix labels end before their bars, and one average is not two", () => {
  const days = Array.from({ length: 10 }, (_, index) => ({ date: `2026-12-${String(index + 1).padStart(2, "0")}`, count: index % 2 ? 1 : 2, level: 1 }));
  for (const width of [480, 860]) {
    const card = svg.renderAtlasCard(atlas(days), { width });
    const label = found(card, /^Pull requests$/);
    const bar = rects(card).find(rect => Math.abs(rect.top + 3 - label.y + 3) < 3 && rect.left > label.left && rect.width > 40);
    assert.ok(bar.left - label.right >= 2, `${width}: the label ends at ${label.right}, the bar starts at ${bar.left}`);
    found(card, /^1\.5$/);
    found(card, / · 1\.5 \/ day$/);
  }
  found(svg.renderAtlasCard(atlas(days, { languages: [] })), /^No languages observed$/);
  found(svg.renderAtlasCard(atlas(days, { languages: [], dataState: "unavailable" })), /^Languages unavailable$/);
});

test("a board without projects says so", () => {
  for (const width of [480, 860]) {
    found(svg.renderProjectBoard({ projects: [] }, { width }), /^No projects configured$/);
    for (const dataState of ["partial", "stale", "unavailable"]) found(svg.renderProjectBoard({ projects: [], dataState }, { width }), /^Project signals unavailable$/);
  }
});

test("the Atlas mix title stays on the card at in-between widths", () => {
  const days = [{ date: "2026-12-28", count: 1, level: 1 }];
  for (const width of [420, 480, 619, 620, 640, 680, 720, 860]) for (const line of texts(svg.renderAtlasCard(atlas(days), { width })).filter(({ value }) => /NOT WINDOW-SCOPED/u.test(value))) {
    assert.ok(line.right <= width - 16, `atlas ${width}: the title ends at ${line.right}`);
  }
});

test("the Breakdown scope and the snapshot state share their row", () => {
  for (const width of [420, 480, 560, 720]) for (const [source, dataState] of [["public-github", "partial"], ["public-github", "stale"], ["public-github", "unavailable"], ["synthetic-demo", undefined]])
    for (const [basis, days] of [["public-profile-percentages", 365], ["exact-counts", 365], ["exact-counts", Number.NaN]]) {
    const card = svg.renderContributionBreakdownCard({ breakdown, basis, window: { ...window, days }, source, dataState }, { width });
    const scope = texts(card).filter(({ value }) => basis === "exact-counts" ? / → /u.test(value) : /not window-scoped/iu.test(value))[0];
    const state = texts(card).find(({ value }) => /^(?:SYNTHETIC DEMO|DATA UNAVAILABLE|[A-Z]+ SNAPSHOT)$/u.test(value));
    assert.ok(state.left - scope.right >= 12, `${width}/${dataState}: ${state.left - scope.right} apart`);
  }
});

test("more languages than the card has rows for are counted", () => {
  const languages = Array.from({ length: 12 }, (_, index) => ({ name: `Language ${index}`, percentage: [20, 15, 12, 10, 8, 7, 6, 5, 5, 4, 4, 4][index] }));
  const card = svg.renderLanguagesCard({ languages });
  found(card, /^8 of 12 shown · 17% not shown$/);
  found(svg.renderLanguagesCard({ languages: languages.slice(0, 8) }), /^17% not shown$/);
  assert.doesNotMatch(svg.renderLanguagesCard({ languages: languages.slice(0, 7) }), /of \d+ shown|% not shown/);
  const short = svg.renderLanguagesCard({ languages }, { height: 190 });
  assertNoOverlap(short, "languages 190");
  for (const line of texts(short)) assert.ok(line.bottom <= 174, `languages 190: "${line.value}" leaves the panel`);
  const bar = rects(card).filter(rect => rect.top === 68 && rect.height === 12);
  assert.ok(Math.abs(Math.max(...bar.map(rect => rect.left + rect.width)) - (720 - 34)) < 1, "the bar reaches the edge");
});

test("the Delivery readings stay in their cells at every width", () => {
  const base = deliveryFixture();
  const big = { ...base, windows: base.windows.map(item => ({ ...item, opened: 123_456, merged: 98_765, mergedPerWeek: 98_765.4 })),
    lifetime: { authored: 1_234_567, merged: 1_123_456, closed: 1_200_000, open: 34_567, drafts: 12_345 }, derived: { ...base.derived, wipMergeWeeks: 12_345.67 } };
  const unread = { ...base, lifetime: { authored: null, merged: null, closed: null, open: null, drafts: null } };
  found(svg.renderDeliveryCard({ ...base, lifetime: { ...base.lifetime, drafts: 4 } }, { width: 720 }), / · 4 DRAFTS$/);
  for (const width of [420, 430, 480, 560, 619, 620, 680, 759, 760, 860, 1000]) for (const [name, data] of [["ordinary", base], ["large", big], ["unread", unread]]) {
    const card = svg.renderDeliveryCard(data, { width });
    assertNoOverlap(card, `delivery ${name} ${width}`);
    const cells = rects(card).filter(rect => rect.rx === "10");
    assert.equal(cells.length, 4);
    for (const line of texts(card)) {
      assert.ok(line.right <= width - 18, `delivery ${name} ${width}: "${line.value}" ends at ${line.right}`);
      const cell = cells.find(rect => line.left >= rect.left && line.left < rect.left + rect.width && line.y > rect.top && line.y < rect.top + rect.height);
      if (cell) assert.ok(line.right <= cell.left + cell.width, `delivery ${name} ${width}: "${line.value}" leaves its cell`);
    }
  }
  const one = { ...base, scope: { ...base.scope, repositories: base.scope.repositories.slice(0, 1) } };
  found(svg.renderDeliveryCard(one), /^1 CONFIGURED PUBLIC REPO$/);
});

test("Pulse names, states and warnings fit the narrow card whole", () => {
  const nowMs = NOW.getTime();
  const capsule = { source: "public-profile", dataState: "live", status: "live", generatedAt: "2026-12-28T11:00:00Z", expiresAt: "2026-12-28T18:00:00Z", windowStart: "2026-12-21", windowEnd: "2026-12-28", unmappedCount: 3,
    projects: ["A project with an extremely long human name", "W".repeat(40), "\u5f20\u4f1f\u7684\u5f00\u6e90\u4e16\u754c".repeat(4), "six"].map((displayName, index) => ({
      id: index === 1 ? "w".repeat(40) : `project-with-a-long-identifier-${index}`, displayName, state: "up", sampledGood: 1_234_567, sampledTotal: 2_345_678, checkedAt: "2026-12-28T10:45:00Z" })) };
  for (const width of [420, 480, 720]) {
    const card = svg.renderPulseCard(capsule, { nowMs, width });
    assertNoOverlap(card, `pulse ${width}`);
    for (const line of texts(card)) assert.ok(line.right <= width - 30, `pulse ${width}: "${line.value}" ends at ${line.right}`);
    assert.equal(texts(card).filter(({ value }) => /^Up · .*checked 2026-12-28 10:45 UTC$/u.test(value)).length, 4, `pulse ${width}: every row keeps its state and its time`);
    found(card, /SAMPLED CHECKS ARE NOT UPTIME/);
    for (const state of ["up", "down", "unknown", "stale"]) {
      const unread = svg.renderPulseCard({ ...capsule, projects: ["billing-api", "docs-site"].map(id => ({ id, displayName: null, state, sampledGood: 0, sampledTotal: 0, checkedAt: "2026-12-28T10:45:00Z" })) }, { nowMs, width });
      const rows = texts(unread).filter(({ value }) => /checked/u.test(value) && / · /u.test(value));
      assert.equal(new Set(rows.map(({ value }) => value)).size, 2, `pulse ${width}/${state}: two unmapped projects read the same`);
      for (const row of rows) assert.ok(row.right <= width - 30, `pulse ${width}/${state}: "${row.value}" ends at ${row.right}`);
    }
    const expired = texts(svg.renderPulseCard({ ...capsule, expiresAt: "2026-12-28T11:30:00Z" }, { nowMs, width })).map(({ value }) => value).join(" ");
    assert.match(expired, /Expired 2026-12-28 11:30 UTC[.;] probe states are not live evidence\./iu);
  }
});

function project(name, index, tag, publishedAt) {
  const repo = `scene-demo/repo-${index}`;
  return { repo, name, description: null, sourceUrl: `https://github.com/${repo}`, websiteUrl: null, lifecycle: "active", primaryLanguage: "TypeScript", stars: 1, forks: 0, openIssuesAndPullRequests: 0,
    pushedAt: "2026-12-27T00:00:00.000Z", license: null, ci: { state: "passing", label: "ci", workflow: "ci.yml", url: null, checkedAt: "2026-12-28T00:00:00.000Z", headSha: null },
    releaseState: "published", release: { tag, name: tag, url: `https://github.com/${repo}/releases`, publishedAt, download: null } };
}
function inputs(projects, { days = 365, mode = "live", counts = () => 1 } = {}) {
  const freshness = { generatedAt: "2026-12-28T12:00:00.000Z", source: "github-rest", mode };
  const contributions = demoContributions("scene-demo", days, NOW);
  contributions.days = contributions.days.map((day, index) => ({ ...day, count: counts(index) }));
  Object.assign(contributions, { commits: 71, pullRequests: 20, reviews: 6, issues: 3, breakdownBasis: "public-profile-percentages", freshness: { ...freshness, source: "github-profile-html" } });
  return { snapshot: { version: 1, profile: { ...demoProfile("scene-demo", NOW), freshness }, contributions,
    metrics: calculateContributionMetrics(contributions.days, { days, asOf: "2026-12-28", commits: 71, issues: 3, pullRequests: 20, reviews: 6, breakdownBasis: "public-profile-percentages" }),
    projects: { version: 1, owner: "scene-demo", projects, freshness }, freshness: { ...freshness, source: "github-profile-html" } } };
}
const scene = (id, value, overrides = {}) => svg.renderSceneDefinition(svg.getScene(id), value, {
  theme: "ember", pack: "survey", motion: "none", backend: "smil", layout: "wide", instanceNamespace: "hard", seed: "", ...overrides,
});
const releasesEvery = (step, count = 6) => Array.from({ length: count }, (_, index) => project(`p${index}`, index, `v${index}`, new Date(NOW - 864e5 * step * index).toISOString()));

test("release numbers on the terrain keep clear of each other and of every diamond", () => {
  for (const layout of ["wide", "compact"]) for (const days of [90, 365, 730]) for (const step of [0, 1, 7, 14, 30]) {
    const output = scene("activity-terrain", inputs(releasesEvery(step), { days }), { layout }).svg;
    const diamonds = nodes(output, "path").map(({ node }) => /^M([\d.]+) ([\d.]+)l5 5 -5 5 -5 -5Z$/u.exec(node.attrs.d ?? "")).filter(Boolean)
      .map(([, x, y]) => ({ left: Number(x) - 5, right: Number(x) + 5, top: Number(y), bottom: Number(y) + 10 }));
    const numbers = texts(output).filter(({ value, size }) => /^\d$/u.test(value) && size === 10);
    assert.equal(numbers.length, diamonds.length);
    const boxes = [...diamonds, ...numbers];
    boxes.forEach((one, index) => boxes.slice(index + 1).forEach(other => {
      const across = Math.min(one.right, other.right) - Math.max(one.left, other.left), down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
      assert.ok(across <= 0 || down <= 0, `${layout}/${days}/${step}: two markers meet`);
    }));
  }
});

test("chronograph numbers sit between the rings, apart, and in the order of the list", () => {
  const spread = (...ages) => ages.map((age, index) => project(`p${index}`, index, `v${index}`, new Date(NOW - 864e5 * age).toISOString()));
  for (const layout of ["wide", "compact"]) for (const releases of [releasesEvery(0), releasesEvery(1), releasesEvery(30), spread(0, 1, 2, 362, 363, 364), spread(5)]) {
    const output = scene("chronograph", inputs(releases), { layout }).svg;
    const rings = nodes(output, "circle").filter(({ node }) => node.attrs["stroke-width"] === "3").map(({ node, dx, dy }) => ({ x: Number(node.attrs.cx) + dx, y: Number(node.attrs.cy) + dy, r: Number(node.attrs.r) }));
    assert.equal(rings.length, 3);
    const numbers = texts(output).filter(({ value }) => /^\d$/u.test(value)).map(line => ({ ...line, x: (line.left + line.right) / 2, middle: line.y - line.size * 0.36 }));
    assert.equal(numbers.length, releases.length);
    for (const number of numbers) for (const ring of rings) {
      assert.ok(Math.abs(Math.hypot(number.x - ring.x, number.middle - ring.y) - ring.r) >= number.size / 2 + 2, `${layout}: number ${number.value} sits on a ring`);
    }
    // Number n belongs to the nth mark round the ring: same order, and never further off than the spread needs.
    const centre = rings[2], turn = (x, y) => (Math.atan2(y - centre.y, x - centre.x) * 180 / Math.PI + 450) % 360;
    const marks = nodes(output, "circle").filter(({ node }) => node.attrs.r === "4").map(({ node, dx, dy }) => turn(Number(node.attrs.cx) + dx, Number(node.attrs.cy) + dy));
    const off = numbers.map((number, index) => ((turn(number.x, number.middle) - marks[index] + 540) % 360) - 180);
    for (const [index, angle] of off.entries()) assert.ok(Math.abs(angle) <= 9.5 * (releases.length - 1) / 2 + 1, `${layout}: number ${index + 1} is ${angle} degrees from its mark`);
    const places = numbers.map(({ x, middle }) => turn(x, middle));
    assert.ok(places.filter((place, index) => place > places[(index + 1) % places.length]).length <= 1, `${layout}: the numbers are out of order`);
    numbers.forEach((one, index) => numbers.slice(index + 1).forEach(other => assert.ok(Math.hypot(one.x - other.x, one.middle - other.middle) >= 10, `${layout}: ${one.value} and ${other.value} meet`)));
  }
});

test("a streak that fills the window is at least that long on the chronograph too", () => {
  const open = scene("chronograph", inputs([])).svg;
  found(open, /^CURRENT STREAK 365\+$/);
  assert.match(open, /<desc>[^<]*CURRENT STREAK 365\+\. /);
  found(scene("chronograph", inputs([], { counts: index => index > 360 ? 1 : 0 })).svg, /^CURRENT STREAK 4$/);
});

test("a release with a very long tag is still a release on the lifecycle map", () => {
  const value = inputs([project("long", 0, `v${"1".repeat(230)}`, "2026-12-01T00:00:00.000Z")]);
  for (const id of ["chronograph", "activity-terrain", "evidence-coverage"]) assert.doesNotMatch(scene(id, value).svg, /RELEASE SIGNAL BLOCKED(?! 0)|releases? unavailable/iu, id);
  const { svg: output, unavailable } = scene("lifecycle-map", value);
  assert.equal(unavailable, false);
  found(output, /^RELEASE v1+… · 2026-12-01$/);
});

test("a scene that cannot be drawn keeps its theme, its width and its whole reason", () => {
  for (const theme of ["aurora", "paper"]) for (const layout of ["wide", "compact"]) {
    const width = layout === "compact" ? 480 : 720;
    for (const id of svg.listScenes().map(definition => definition.id)) {
      const { svg: output, unavailable } = scene(id, { ...inputs([], { mode: "unavailable" }), lens: {} }, { theme, layout });
      assert.equal(unavailable, true, id);
      const wide = Number(/viewBox="0 0 (\d+) /u.exec(output)[1]);
      if (["chronograph", "identity-beacon"].includes(id)) assert.equal(wide, width, `${id} is not as wide as its scene`);
      assert.ok(output.includes(`fill="${svg.themes[theme].background}"`), `${id} ignores the ${theme} theme`);
      assertNoOverlap(output, id);
      for (const line of texts(output)) assert.ok(line.right <= wide - 12, `${id}/${layout}: "${line.value}" ends at ${line.right}`);
      for (const { node } of nodes(output, "text")) assert.ok(node.attrs["font-family"], `${id} leaves the font to the browser`);
    }
    // The reason stands inside the dashed frame, clear of the empty core.
    const reactor = scene("reactor", inputs([], { mode: "unavailable" }), { theme, layout }).svg;
    const ring = nodes(reactor, "circle").map(({ node }) => Number(node.attrs.cy) - 72)[0];
    for (const line of texts(reactor).filter(({ y }) => y > 130 && y < 400)) assert.ok(line.left >= 30 && line.bottom < ring, `reactor/${layout}: "${line.value}" meets the frame or the core`);
  }
});

test("the city's skyline and glow stay inside the sky", () => {
  for (const layout of ["wide", "compact"]) for (let seed = 0; seed < 6; seed += 1) {
    const width = layout === "compact" ? 480 : 720;
    const output = scene("contribution-city", inputs(releasesEvery(30), { counts: index => (index + seed) % 5 }), { layout, theme: "aurora" }).svg;
    const skyline = rects(output).filter(rect => rect.opacity === "0.46");
    assert.ok(skyline.length > 5);
    for (const rect of skyline) assert.ok(rect.left >= 20 && rect.left + rect.width <= width - 20, `${layout}: a tower at ${rect.left} leaves the sky`);
    assert.equal(nodes(output, "ellipse").filter(({ node }) => Number(node.attrs.ry) > 20).length, 0, "a whole ellipse lights the labels below the ground");
  }
});

test("the delivery loop's station names stand clear of the track, and one day is one day", () => {
  for (const layout of ["wide", "compact"]) for (const ageDays of [1, 2]) {
    const output = scene("delivery-loop", signatureInputs({ ageDays }), { layout, theme: "aurora" }).svg;
    assertNoOverlap(output, `delivery loop ${layout}`);
    const all = parseSceneXml(output).nodes, lastTrack = all.findLastIndex(node => node.name === "ellipse");
    const plates = all.slice(lastTrack).filter(node => node.name === "rect" && node.attrs.fill === svg.themes.aurora.background);
    for (const station of ["PROPOSAL", "REVIEW", "RELEASE"]) {
      const word = found(output, new RegExp(`^${station}$`));
      assert.ok(plates.some(({ attrs }) => Number(attrs.x) <= word.left && Number(attrs.x) + Number(attrs.width) >= word.right && Number(attrs.y) <= word.top && Number(attrs.y) + Number(attrs.height) >= word.bottom - 1), `${layout}: the track runs through ${station}`);
    }
    const spoken = all.find(node => node.name === "desc");
    assert.match(sceneXmlText(spoken), ageDays === 1 ? /Projection age: 1 day\./ : /Projection age: 2 days\./);
  }
});
