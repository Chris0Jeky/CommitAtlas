import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, assertWellFormedXml, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";

const DATE = "2026-01-07";
const OBSERVED_AT = "2026-01-07T00:00:00.000Z";
const PACKS = ["survey", "orbital", "spectral", "terminal"];

function project(name, options = {}) {
  const state = options.state ?? "passing";
  const releaseState = options.releaseState ?? "none";
  const language = options.language === undefined ? "TypeScript" : options.language;
  const configured = state !== "unconfigured" && state !== "unavailable";
  const repo = options.repo ?? `scene-demo/${name.toLowerCase()}`;
  return {
    repo, name, description: null, sourceUrl: `https://github.com/${repo}`, websiteUrl: null,
    lifecycle: "active", primaryLanguage: language, stars: 0, forks: 0,
    openIssuesAndPullRequests: options.work ?? 2,
    pushedAt: null, license: null,
    ci: {
      state, label: state, workflow: configured ? "ci.yml" : null, url: null,
      checkedAt: options.checkedAt === undefined ? (configured ? OBSERVED_AT : null) : options.checkedAt,
      headSha: null,
    },
    releaseState,
    release: releaseState === "published"
      ? { tag: "v1.0.0", name: "Release", url: `https://github.com/${repo}/releases/tag/v1.0.0`,
        publishedAt: options.publishedAt ?? "2026-01-06T00:00:00Z", download: null }
      : null,
  };
}
function reactorInputs() {
  const inputs = sceneInputs();
  inputs.snapshot.projects = {
    version: 1, owner: "scene-demo",
    projects: [
      project("Alpha", { state: "passing", releaseState: "published", language: "TypeScript", work: 5 }),
      project("Bravo", { state: "failing", language: "Rust", work: 3 }),
      project("Charlie", { state: "pending", language: "Python", work: 0 }),
      project("Delta", { state: "unavailable", language: null, work: 1 }),
    ],
    freshness: { generatedAt: OBSERVED_AT, source: "synthetic-demo", mode: "demo" },
  };
  return inputs;
}
function changedInputs() {
  const inputs = reactorInputs();
  inputs.snapshot.projects.projects[0].openIssuesAndPullRequests += 1;
  return inputs;
}
function noProjectsInputs() {
  const inputs = reactorInputs();
  inputs.snapshot.projects = null;
  return inputs;
}
function unavailableRootInputs() {
  const inputs = reactorInputs();
  inputs.snapshot.projects = null;
  inputs.snapshot.freshness = { generatedAt: OBSERVED_AT, source: "synthetic-demo", mode: "unavailable" };
  return inputs;
}
const definition = () => {
  const scene = svg.getScene("reactor");
  assert.ok(scene, "reactor scene is registered");
  return scene;
};
const render = (inputs = reactorInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });

function textNodes(output) {
  const document = assertWellFormedXml(output);
  return document.nodes.filter(node => ["text", "title", "desc"].includes(node.name)).map(node => sceneXmlText(node));
}
function assertNoForeignDigits(output) {
  for (const text of textNodes(output)) {
    const leftover = text.split(DATE).join("");
    assert.equal(/\d/u.test(leftover), false, `digit outside the snapshot date: ${text}`);
    if (/\d/u.test(text)) assert.ok(text.includes(DATE), text);
  }
}
function wrapper(document, target) {
  return document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
}
function motionChildren(node) {
  return node.children.filter(child => ["animate", "animateTransform", "animateMotion"].includes(child.name));
}
function animated(document, target) {
  const node = wrapper(document, target);
  assert.ok(node, `missing target wrapper ${target}`);
  const style = document.nodes.find(item => item.name === "style");
  const selector = `.${node.attrs.class}{`;
  return (style?.raw.includes(selector) ?? false) || motionChildren(node).length > 0;
}
function languageInk(theme, language) {
  const palette = theme.languagePalette;
  return palette[Number.parseInt(svg.stableHash(language).slice(0, 8), 16) % palette.length];
}

test("reactor is a scene with scene budget, all four packs, and none/subtle/ambient", () => {
  const scene = definition();
  assert.equal(scene.id, "reactor");
  assert.equal(scene.family, "scene");
  assert.equal(scene.budget, "scene");
  assert.deepEqual([...scene.supportedPacks].sort(), [...PACKS].sort());
  assert.deepEqual(scene.supportedMotion, ["none", "subtle", "ambient"]);
});

test("reactor passes the seven shared scene contracts across all packs and profiles", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: reactorInputs(),
      textFields: [
        "snapshot.freshness.generatedAt",
        "snapshot.projects.projects.0.name",
        "snapshot.projects.projects.0.primaryLanguage",
        "snapshot.projects.projects.1.repo",
      ],
      readings: [DATE, "SCENE"],
      visibleReadings: ["PASSING", "FAILING", "PENDING", "UNAVAILABLE"],
      encodings: [
        "language palette",
        "share of the particle field",
        "published release adds a decorative flare ring",
        "acquisition-failure motion",
        "only pending beacons pulse",
        "Converging stream packets",
        "No count, rate, percentage, or ranking is printed",
      ],
    },
    changed: { inputs: changedInputs() },
    unavailable: { inputs: noProjectsInputs() },
  });
});

test("the frame prints SCENE and the seeded-from line with no other digit-bearing text", () => {
  const result = render();
  assert.match(result.svg, />SCENE</u);
  const document = assertWellFormedXml(result.svg);
  assert.ok(sceneVisibleText(document.root).includes(`SCENE · seeded from the ${DATE} snapshot`));
  assertNoForeignDigits(result.svg);
  const reseeded = render(undefined, { seed: "ff".repeat(32) });
  assert.equal(reseeded.seed, result.seed);
  assert.equal(reseeded.svg, result.svg);
});

test("a one-field model change changes the seed and the seeded reactor layout", () => {
  const ready = render();
  const changed = render(changedInputs());
  assert.notEqual(ready.seed, changed.seed);
  assert.notEqual(changed.svg, ready.svg);
  assert.notEqual(changed.svg.replace(/ data-scene-seed="[^"]*"/u, ""), ready.svg.replace(/ data-scene-seed="[^"]*"/u, ""));
});

test("budgets hold in the scene class, flares are bounded, and an over-budget render fails closed", () => {
  const inputs = reactorInputs();
  inputs.snapshot.projects.projects = Array.from({ length: 6 }, (_, index) =>
    project(`Project${String.fromCharCode(65 + index)}`, { state: "passing", releaseState: "published", work: index * 4 }));
  for (const pack of PACKS) {
    for (const backend of ["css", "smil"]) {
      const result = render(inputs, { motion: "ambient", backend, pack });
      assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.scene.bytes);
      assert.ok(result.counters.animatedElements <= svg.MOTION_BUDGETS.scene.animatedElements);
      assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.scene.loopingGroups);
      const document = assertWellFormedXml(result.svg);
      const flares = document.nodes.filter(node => (node.attrs.id ?? "").includes("-element-flare"));
      assert.equal(flares.length, 6);
    }
  }
  const padded = {
    ...definition(),
    render(model, context) {
      return definition().render(model, context).replace("</svg>", `${" ".repeat(124 * 1024)}</svg>`);
    },
  };
  assert.throws(() => svg.renderSceneDefinition(padded, reactorInputs(), { ...sceneContext, motion: "ambient", backend: "smil" }), /byte budget/u);
});

test("ambient matches frame zero, converges streams, pulses only pending, and phases release flares", () => {
  for (const backend of ["css", "smil"]) {
    const still = render(undefined, { backend, motion: "none" });
    const subtle = render(undefined, { backend, motion: "subtle" });
    const ambient = render(undefined, { backend, motion: "ambient" });
    assert.equal(stripSceneMotion(subtle.svg), still.svg);
    assert.equal(stripSceneMotion(ambient.svg), still.svg);
    const subtleDocument = assertWellFormedXml(subtle.svg);
    const ambientDocument = assertWellFormedXml(ambient.svg);
    assert.equal(animated(subtleDocument, "channel0"), true);
    assert.equal(animated(subtleDocument, "packet0a"), false);
    assert.equal(animated(ambientDocument, "packet0a"), true);
    assert.equal(animated(ambientDocument, "beacon0"), false);
    assert.equal(animated(ambientDocument, "beacon1"), false);
    assert.equal(animated(ambientDocument, "beacon2"), true, "pending beacon must pulse");
    assert.equal(animated(ambientDocument, "beacon3"), false, "unavailable beacon must stay steady");
    assert.equal(animated(ambientDocument, "flare0"), true);
    assert.equal(animated(ambientDocument, "break1"), true);
    assert.equal(ambient.counters.loopingGroups, 3);
    if (backend === "smil") {
      const stream = motionChildren(wrapper(ambientDocument, "packet0a"));
      assert.equal(stream.length, 1);
      assert.equal(stream[0].name, "animateTransform");
      assert.equal(stream[0].attrs.type, "translate");
      const pulse = motionChildren(wrapper(ambientDocument, "beacon2"));
      assert.equal(pulse.length, 1);
      assert.equal(pulse[0].attrs.attributeName, "opacity");
      const breakMotion = motionChildren(wrapper(ambientDocument, "break1"));
      assert.equal(breakMotion.length, 1);
      assert.equal(breakMotion[0].name, "animateTransform");
      assert.match(breakMotion[0].attrs.values, /45 /u);
      const flare = motionChildren(wrapper(ambientDocument, "flare0"));
      assert.equal(flare.length, 1);
      assert.equal(flare[0].attrs.attributeName, "opacity");
      assert.notEqual(flare[0].attrs.begin, "0s");
    } else {
      const style = ambientDocument.nodes.find(node => node.name === "style");
      assert.match(style.raw, /25%\{transform:rotate\(45deg\)\}/u);
      assert.equal(style.raw.includes(`.${wrapper(ambientDocument, "beacon3").attrs.class}{`), false);
      assert.equal(style.raw.includes(`.${wrapper(ambientDocument, "beacon0").attrs.class}{`), false);
    }
  }
});

test("a failing channel is broken, unlit, uses M7, and prints FAILING; missing CI states stay steady", () => {
  const result = render(undefined, { motion: "ambient", backend: "smil" });
  const document = assertWellFormedXml(result.svg);
  assert.ok(sceneVisibleText(document.root).includes("FAILING"));
  assert.ok(document.nodes.some(node => node.name === "text" && sceneXmlText(node) === "FAILING"));
  const theme = svg.themes.aurora;
  assert.equal(wrapper(document, "packet1a"), undefined, "failing channel must not carry converging packets");
  assert.equal(result.counters.animatedElements <= svg.MOTION_BUDGETS.scene.animatedElements, true);
  assert.ok(result.svg.includes(`fill="${theme.negative}"/>`));

  const stale = reactorInputs();
  stale.snapshot.projects.projects[1].ci.checkedAt = "2026-01-01T00:00:00Z";
  const staleResult = render(stale, { motion: "ambient", backend: "css" });
  const staleDocument = assertWellFormedXml(staleResult.svg);
  assert.ok(staleDocument.nodes.some(node => node.name === "text" && sceneXmlText(node) === "STALE"));
  assert.ok(!sceneVisibleText(staleDocument.root).includes("FAILING"));
  assert.equal(animated(staleDocument, "break1"), false, "stale channel is not a failing M7 channel");
  assert.equal(staleResult.counters.loopingGroups, 3);

  const future = reactorInputs();
  future.snapshot.projects.projects[0].ci.checkedAt = "2026-01-09T00:00:00Z";
  const futureDocument = assertWellFormedXml(render(future, { motion: "ambient", backend: "css" }).svg);
  const words = futureDocument.nodes.filter(node => node.name === "text").map(node => sceneXmlText(node));
  assert.ok(words.includes("UNAVAILABLE"));
  assert.equal(animated(futureDocument, "channel0"), false);
  assert.equal(animated(futureDocument, "beacon0"), false);
});

test("channels use theme language palette ink and the scene module carries no colour literals", async () => {
  for (const name of Object.keys(svg.themes)) {
    const theme = svg.themes[name];
    const result = render(undefined, { theme: name });
    assert.ok(result.svg.includes(languageInk(theme, "TypeScript")), `${name} lacks TypeScript palette ink`);
    assert.ok(result.svg.includes(languageInk(theme, "Rust")), `${name} lacks Rust palette ink`);
    assert.ok(result.svg.includes(languageInk(theme, "Python")), `${name} lacks Python palette ink`);
    assert.equal(render(undefined, { theme: name }).seed, render().seed);
    assertWellFormedXml(result.svg);
  }
  const source = await readFile(new URL("../../src/scenes/reactor.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u, "reactor scene must not contain colour literals");
});

test("unavailable renders a dark labelled empty core with no animation", () => {
  for (const inputs of [noProjectsInputs(), unavailableRootInputs()]) {
    for (const backend of ["css", "smil"]) {
      const result = render(inputs, { motion: "ambient", backend });
      assert.equal(result.unavailable, true);
      assert.equal(result.counters.animatedElements, 0);
      assert.doesNotMatch(result.svg, /<animate|<style/u);
      assert.match(result.svg, />EMPTY CORE</u);
      assert.match(result.svg, />UNAVAILABLE</u);
      const description = textNodes(result.svg).join(" ");
      assert.match(description, /unavailable/iu);
      assertNoForeignDigits(result.svg);
    }
  }
  const noProjects = render(noProjectsInputs());
  assert.match(textNodes(noProjects.svg).join(" "), /no configured projects/iu);
});

test("a compact layout fits all themes, and release flares appear only for published releases", () => {
  const compact = render(undefined, { layout: "compact", theme: "paper", motion: "ambient" });
  assert.match(compact.svg, /viewBox="0 0 480 480"/u);
  assertWellFormedXml(compact.svg);
  const withRelease = assertWellFormedXml(render(undefined, { motion: "ambient" }).svg);
  assert.ok(wrapper(withRelease, "flare0"));
  const without = reactorInputs();
  for (const row of without.snapshot.projects.projects) {
    row.releaseState = "none";
    row.release = null;
  }
  const withoutResult = render(without, { motion: "ambient", backend: "css" });
  assert.equal(withoutResult.counters.loopingGroups, 2);
  const withoutDocument = assertWellFormedXml(withoutResult.svg);
  assert.equal(wrapper(withoutDocument, "flare0"), undefined);
  const late = reactorInputs();
  late.snapshot.projects.projects[0].release.publishedAt = "2026-01-08T00:00:00Z";
  const lateDocument = assertWellFormedXml(render(late, { motion: "ambient" }).svg);
  assert.equal(wrapper(lateDocument, "flare0"), undefined, "a release published after the board time is ignored");
});
