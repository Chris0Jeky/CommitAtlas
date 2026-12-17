import assert from "node:assert/strict";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, assertWellFormedXml, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";

const DATE = "2026-01-07";

function nebulaInputs() {
  const inputs = sceneInputs();
  inputs.snapshot.projects = {
    version: 1,
    owner: "scene-demo",
    projects: [
      { repo: "scene-demo/alpha", primaryLanguage: "TypeScript", releaseState: "published", release: { tag: "v0.1.0", publishedAt: "2026-01-07T00:00:00.000Z" } },
      { repo: "scene-demo/beta", primaryLanguage: "Python", releaseState: "none", release: null },
    ],
    freshness: { generatedAt: "2026-01-07T00:00:00.000Z", source: "synthetic-demo", mode: "demo" },
  };
  return inputs;
}
function changedInputs() {
  const inputs = nebulaInputs();
  inputs.snapshot.contributions.days[0].count += 1;
  return inputs;
}
function unavailableInputs() {
  const inputs = nebulaInputs();
  inputs.snapshot.contributions.days = [];
  return inputs;
}
const definition = () => {
  const scene = svg.getScene("nebula");
  assert.ok(scene, "nebula scene is registered");
  return scene;
};
const render = (inputs = nebulaInputs(), overrides = {}) => svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
function textNodes(output) {
  const document = assertWellFormedXml(output);
  return document.nodes.filter(node => node.name === "text" || node.name === "title" || node.name === "desc").map(node => sceneXmlText(node));
}
function circles(output) {
  return [...output.matchAll(/<circle\b[^>]*\bcx="([^"]+)"\scy="([^"]+)"\sr="([^"]+)"\sfill="([^"]+)"/gu)].map(match => ({
    x: match[1], y: match[2], r: match[3], fill: match[4],
  }));
}
function assertNoForeignDigits(output) {
  for (const text of textNodes(output)) {
    const leftover = text.split(DATE).join("");
    assert.equal(/\d/u.test(leftover), false, `digit outside the snapshot date: ${text}`);
    if (/\d/u.test(text)) assert.ok(text.includes(DATE), text);
  }
}
function animatedHosts(output) {
  const document = assertWellFormedXml(output);
  const style = document.nodes.find(node => node.name === "style");
  const classes = new Set(style ? [...style.raw.matchAll(/\.([A-Za-z0-9_-]+)\{[^}]*animation-name\s*:/gu)].map(match => match[1]) : []);
  return document.nodes.filter(node => node.children.some(child => child.name === "animate" || child.name === "animateTransform" || child.name === "animateMotion") ||
    (node.attrs.class ?? "").split(/\s+/u).some(name => classes.has(name)));
}
function containsText(node) {
  return node.name === "text" || node.children.some(containsText);
}

test("nebula is a survey scene and not a hosted instrument", () => {
  const scene = definition();
  assert.equal(scene.family, "scene");
  assert.equal(scene.budget, "scene");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("nebula passes the shared scene contracts", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: nebulaInputs(),
      textFields: ["snapshot.freshness.generatedAt"],
      readings: [DATE, "SCENE"],
      encodings: ["Star position", "language palette", "large mark", "Twinkle"],
    },
    changed: { inputs: changedInputs() },
    unavailable: { inputs: unavailableInputs() },
  });
});

test("the frame names the snapshot date and no other text node carries a digit", () => {
  const result = render();
  assert.match(result.svg, />SCENE</u);
  assert.match(result.svg, new RegExp(`seeded from the ${DATE} snapshot`, "u"));
  assertNoForeignDigits(result.svg);
  assert.equal(result.seed, render(undefined, { seed: "ff".repeat(32) }).seed);
  assert.equal(result.svg, render(undefined, { seed: "ab".repeat(32) }).svg);
});

test("star positions follow the model hash and ignore theme", () => {
  const aurora = render(undefined, { theme: "aurora" });
  const paper = render(undefined, { theme: "paper" });
  assert.equal(aurora.seed, paper.seed);
  assert.deepEqual(circles(aurora.svg).map(star => [star.x, star.y, star.r]), circles(paper.svg).map(star => [star.x, star.y, star.r]));
  assert.notEqual(aurora.svg, paper.svg);
  const moved = circles(render(changedInputs()).svg);
  assert.notDeepEqual(circles(aurora.svg).map(star => [star.x, star.y]), moved.map(star => [star.x, star.y]));
});

test("languages colour stars from the theme palette and published releases are the large marks", () => {
  const theme = svg.themes.aurora;
  const ink = language => theme.languagePalette[Number.parseInt(svg.stableHash(language).slice(0, 8), 16) % theme.languagePalette.length];
  const stars = circles(render().svg);
  const large = stars.filter(star => Number(star.r) > 4);
  const small = stars.filter(star => Number(star.r) < 3);
  assert.equal(large.length, 1);
  assert.equal(large[0].fill, ink("TypeScript"));
  assert.equal(small.length, nebulaInputs().snapshot.contributions.days.length);
  assert.ok(small.every(star => star.fill === ink("TypeScript") || star.fill === ink("Python")));
});

test("each project cluster draws one seeded galaxy ornament and only a valid release carries a glint", () => {
  const orbits = (svg) => (svg.match(/<ellipse\b[^>]*stroke-dasharray="2 6"/gu) ?? []).length;
  const arms = (svg) => (svg.match(/<path\b[^>]*\bd="M[^"]* Q[^"]*"/gu) ?? []).length;
  const glints = (svg) => (svg.match(/<path\b[^>]*\bd="M[\d.-]+ [\d.-]+H[\d.-]+M[\d.-]+ [\d.-]+V[\d.-]+"/gu) ?? []).length;
  const result = render();
  assert.equal(orbits(result.svg), 2);
  assert.equal(arms(result.svg), 4);
  assert.equal(glints(result.svg), 1);
  assert.equal((result.svg.match(/<rect\b[^>]*opacity="0\.28"/gu) ?? []).length, 30);
  const geometry = (svg) => [...svg.matchAll(/<(?:ellipse|path)\b[^>]*>/gu)]
    .map(match => match[0].replace(/\b(?:fill|stroke)="[^"]*"/gu, "")).join("");
  assert.equal(
    geometry(render(undefined, { theme: "aurora" }).svg),
    geometry(render(undefined, { theme: "paper" }).svg),
  );
  const noRelease = nebulaInputs();
  noRelease.snapshot.projects.projects[0].releaseState = "none";
  noRelease.snapshot.projects.projects[0].release = null;
  assert.equal(glints(render(noRelease).svg), 0);
  const anonymous = nebulaInputs();
  delete anonymous.snapshot.projects;
  assert.equal(orbits(render(anonymous).svg), 1);
  assert.equal(arms(render(anonymous).svg), 2);
  assert.equal(glints(render(anonymous).svg), 0);
});

test("a full year stays whole inside the scene motion budget", () => {
  const inputs = nebulaInputs();
  const start = Date.parse("2015-01-01T00:00:00.000Z");
  inputs.snapshot.contributions.days = Array.from({ length: 366 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    count: index % 5,
  }));
  const result = render(inputs, { motion: "ambient", backend: "smil" });
  assert.equal(result.unavailable, false);
  assert.equal((result.svg.match(/<circle\b/gu) ?? []).length, 367);
  assert.equal(result.counters.animatedElements, 1);
  assert.equal(result.counters.loopingGroups, 1);
  assert.ok(result.counters.bytes <= 120 * 1024);
  assert.ok(result.counters.animatedElements <= 96);
  assert.ok(result.counters.loopingGroups <= 6);
});

test("an over-budget star field fails the render instead of dropping stars", () => {
  const inputs = nebulaInputs();
  const start = Date.parse("2008-01-01T00:00:00.000Z");
  inputs.snapshot.contributions.days = Array.from({ length: 3500 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    count: 1,
  }));
  assert.throws(() => render(inputs, { motion: "ambient" }), /byte budget/u);
});

test("zero contribution days render an unlit steady field", () => {
  const result = render(unavailableInputs(), { motion: "ambient", backend: "smil" });
  assert.equal(result.unavailable, true);
  assert.equal(result.counters.animatedElements, 0);
  assert.doesNotMatch(result.svg, /<animate|<style/u);
  assert.match(result.svg, />EMPTY FIELD</u);
  assert.match(result.svg, />UNAVAILABLE</u);
  assert.equal((result.svg.match(/<circle\b/gu) ?? []).length, 0);
  const description = textNodes(result.svg).join(" ");
  assert.match(description, /contribution history is unavailable/iu);
  assertNoForeignDigits(result.svg);
});

test("twinkle attaches only to decorative marks and frame zero keeps the same stars", () => {
  for (const backend of ["css", "smil"]) {
    const still = render(undefined, { backend });
    const moving = render(undefined, { backend, motion: "ambient" });
    assert.equal(stripSceneMotion(moving.svg), still.svg);
    assert.equal(still.counters.animatedElements, 0);
    assert.equal(moving.counters.animatedElements, 1);
    assert.doesNotMatch(still.svg, /<animate|<style/u);
    assert.equal(moving.reducedMotion === "not-needed", false);
    for (const host of animatedHosts(moving.svg)) {
      assert.equal(containsText(host), false, host.name);
      assert.equal(host.name, "g");
    }
    if (backend === "css") assert.match(moving.svg, /opacity:0\.35/u);
    assertNoForeignDigits(moving.svg);
  }
});

test("stale or missing contribution history is unavailable rather than a dark healthy field", () => {
  for (const mode of ["stale", "unavailable"]) {
    const inputs = nebulaInputs();
    inputs.snapshot.freshness.mode = mode;
    const result = render(inputs, { motion: "ambient" });
    assert.equal(result.unavailable, true);
    assert.equal(result.counters.animatedElements, 0);
    assert.doesNotMatch(result.svg, /<circle\b/u);
  }
});

const invalidProjectEvidence = [
  ["missing board", value => { delete value.snapshot.projects; }],
  ["missing board freshness", value => { delete value.snapshot.projects.freshness; }],
  ["unavailable board", value => { value.snapshot.projects.freshness.mode = "unavailable"; }],
  ["stale board", value => { value.snapshot.projects.freshness.mode = "stale"; }],
  ["partial board", value => { value.snapshot.projects.freshness.mode = "partial"; }],
  ["unknown board mode", value => { value.snapshot.projects.freshness.mode = "ready"; }],
  ["unknown board source", value => { value.snapshot.projects.freshness.source = "invented"; }],
  ["mixed public and synthetic observations", value => { value.snapshot.projects.freshness = { generatedAt: "2026-01-07T00:00:00Z", source: "github-rest", mode: "live" }; }],
  ["live board with synthetic provenance", value => { value.snapshot.projects.freshness.mode = "live"; }],
  ["invalid board instant", value => { value.snapshot.projects.freshness.generatedAt = "2026-01-07Tnot-a-time"; }],
  ["impossible board date", value => { value.snapshot.projects.freshness.generatedAt = "2026-02-30T00:00:00Z"; }],
  ["old board still labelled live", value => { value.snapshot.projects.freshness.generatedAt = "2026-01-01T00:00:00Z"; }],
  ["over-cap board", value => { value.snapshot.projects.projects = Array.from({ length: 7 }, (_, i) => ({ ...value.snapshot.projects.projects[0], repo: `scene-demo/repo${i}` })); }],
  ["duplicate repository", value => { value.snapshot.projects.projects.push({ ...value.snapshot.projects.projects[0], repo: "SCENE-DEMO/ALPHA" }); }],
];
for (const [name, change] of invalidProjectEvidence) {
  test(`nebula keeps the contribution field neutral for ${name}`, () => {
    const value = nebulaInputs();
    change(value);
    for (const backend of ["css", "smil"]) {
      const result = render(value, { backend, motion: "ambient" });
      const stars = circles(result.svg);
      assert.equal(result.unavailable, false);
      assert.equal(stars.length, value.snapshot.contributions.days.length);
      assert.ok(stars.every(star => star.r === "1.6" && star.fill === svg.themes.aurora.chrome));
    }
  });
}

const invalidReleases = [
  ["empty release", project => { project.release = {}; }],
  ["null release", project => { project.release = null; }],
  ["array release", project => { project.release = []; }],
  ["missing tag", project => { delete project.release.tag; }],
  ["empty tag", project => { project.release.tag = ""; }],
  ["control-bearing tag", project => { project.release.tag = "bad\u0000tag"; }],
  ["overlong tag", project => { project.release.tag = "a".repeat(201); }],
  ["missing instant", project => { delete project.release.publishedAt; }],
  ["date-only instant", project => { project.release.publishedAt = "2026-01-07"; }],
  ["invalid time suffix", project => { project.release.publishedAt = "2026-01-07Tnot-a-time"; }],
  ["impossible date", project => { project.release.publishedAt = "2026-02-30T00:00:00Z"; }],
  ["non-UTC instant", project => { project.release.publishedAt = "2026-01-07T00:00:00+00:00"; }],
  ["future instant", project => { project.release.publishedAt = "2026-01-07T00:00:00.001Z"; }],
  ["missing repository", project => { delete project.repo; }],
  ["invalid repository", project => { project.repo = "scene-demo/../alpha"; }],
  ["unavailable release with residual object", project => { project.releaseState = "unavailable"; }],
  ["unknown release state", project => { project.releaseState = "ready"; }],
];
for (const [name, change] of invalidReleases) {
  test(`nebula never draws a release mark for ${name}`, () => {
    const value = nebulaInputs();
    change(value.snapshot.projects.projects[0]);
    for (const backend of ["css", "smil"]) {
      const result = render(value, { backend, motion: "ambient" });
      assert.equal(result.unavailable, false);
      assert.equal(circles(result.svg).length, value.snapshot.contributions.days.length);
      assert.ok(circles(result.svg).every(star => star.r === "1.6"));
    }
  });
}

test("nebula keeps valid no-release project languages without inventing a release", () => {
  const value = nebulaInputs();
  value.snapshot.projects.projects[0].releaseState = "none";
  value.snapshot.projects.projects[0].release = null;
  assert.equal(circles(render(value).svg).length, value.snapshot.contributions.days.length);
  assert.equal(definition().buildModel(value).clusters[0].language, "TypeScript");
});

test("nebula accepts independently completed public board observations", () => {
  const value = nebulaInputs();
  value.snapshot.freshness = { generatedAt: "2026-01-07T00:00:00Z", source: "github-graphql", mode: "live" };
  value.snapshot.contributions.freshness = { ...value.snapshot.freshness };
  value.snapshot.projects.freshness = { generatedAt: "2026-01-07T00:00:01.5Z", source: "github-rest", mode: "live" };
  value.snapshot.projects.projects[0].release.publishedAt = "2026-01-07T00:00:01.50Z";
  assert.equal(circles(render(value).svg).filter(star => star.r === "5.5").length, 1);
});

for (const part of ["freshness", "contributions"]) {
  for (const stamp of ["2026-01-07Tnot-a-time", "2026-02-30T00:00:00Z"]) {
    test(`nebula refuses malformed ${part} date ${stamp}`, () => {
      const value = nebulaInputs();
      const freshness = part === "freshness" ? value.snapshot.freshness : value.snapshot.contributions.freshness;
      freshness.generatedAt = stamp;
      assert.equal(render(value).unavailable, true);
    });
  }
}
