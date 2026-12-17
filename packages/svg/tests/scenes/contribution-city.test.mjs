import assert from "node:assert/strict";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, assertWellFormedXml, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";

const DATE = "2026-01-07";
const OBSERVED_AT = "2026-01-07T00:00:00.000Z";

function project(name, state = "passing", releaseState = "none") {
  const configured = state !== "unconfigured" && state !== "unavailable";
  const repo = `scene-demo/${name.toLowerCase()}`;
  return {
    repo, name, description: null, sourceUrl: `https://github.com/${repo}`, websiteUrl: null,
    lifecycle: "active", primaryLanguage: null, stars: 0, forks: 0, openIssuesAndPullRequests: 0,
    pushedAt: null, license: null,
    ci: {
      state, label: state, workflow: configured ? "ci.yml" : null, url: null,
      checkedAt: configured ? OBSERVED_AT : null, headSha: null,
    },
    releaseState,
    release: releaseState === "published"
      ? { tag: "v1.0.0", name: "Release", url: `https://github.com/${repo}/releases/tag/v1.0.0`, publishedAt: "2026-01-06T00:00:00Z", download: null }
      : null,
  };
}
function cityInputs() {
  const inputs = sceneInputs();
  inputs.snapshot.projects = {
    version: 1, owner: "scene-demo",
    projects: [
      project("Alpha", "passing", "published"),
      project("Bravo", "failing", "none"),
      project("Charlie", "unavailable", "none"),
    ],
    freshness: { generatedAt: OBSERVED_AT, source: "synthetic-demo", mode: "demo" },
  };
  return inputs;
}
function changedInputs() {
  const inputs = cityInputs();
  inputs.snapshot.contributions.days[1].count += 1;
  return inputs;
}
function unavailableInputs() {
  const inputs = cityInputs();
  inputs.snapshot.projects = null;
  inputs.snapshot.contributions.days = [];
  return inputs;
}
const definition = () => {
  const scene = svg.getScene("contribution-city");
  assert.ok(scene, "contribution-city scene is registered");
  return scene;
};
const render = (inputs = cityInputs(), overrides = {}) =>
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

test("contribution-city is a survey scene with scene budget and all four profiles", () => {
  const scene = definition();
  assert.equal(scene.family, "scene");
  assert.equal(scene.budget, "scene");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "subtle", "ambient", "cinematic"]);
});

test("contribution-city passes the seven shared scene contracts", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: cityInputs(),
      textFields: [
        "snapshot.freshness.generatedAt",
        "snapshot.projects.projects.0.name",
        "snapshot.projects.projects.0.repo",
      ],
      readings: [DATE, "SCENE"],
      visibleReadings: ["FAILING"],
      encodings: [
        "no intensity or count encoded",
        "published release adds a halo ring",
        "beacon shape and printed word",
        "Only pending beacons pulse",
        "acquisition-failure",
        "unavailable beacons stay unlit and steady",
        "Window-glow stagger is decorative",
        "parallax drift",
      ],
    },
    changed: { inputs: changedInputs() },
    unavailable: { inputs: unavailableInputs() },
  });
});

test("the frame prints SCENE and the seeded-from line with no other digit-bearing text", () => {
  const result = render();
  assert.match(result.svg, />SCENE</u);
  const document = assertWellFormedXml(result.svg);
  assert.ok(sceneVisibleText(document.root).includes(`SCENE · seeded from the ${DATE} snapshot`));
  assertNoForeignDigits(result.svg);
  assert.equal(result.seed, render(undefined, { seed: "ff".repeat(32) }).seed);
  assert.equal(result.svg, render(undefined, { seed: "ab".repeat(32) }).svg);
});

test("a one-field model change changes the seed and the seeded skyline", () => {
  const ready = render();
  const changed = render(changedInputs());
  assert.notEqual(ready.seed, changed.seed);
  assert.notEqual(changed.svg, ready.svg);
  assert.notEqual(changed.svg.replace(/ data-scene-seed="[^"]*"/u, ""), ready.svg.replace(/ data-scene-seed="[^"]*"/u, ""));
});

test("budgets hold for the scene class and an over-budget field fails closed", () => {
  for (const motion of ["ambient", "cinematic"]) {
    for (const backend of ["css", "smil"]) {
      const result = render(undefined, { motion, backend });
      assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.scene.bytes);
      assert.ok(result.counters.animatedElements <= svg.MOTION_BUDGETS.scene.animatedElements);
      assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.scene.loopingGroups);
    }
  }
  const inputs = cityInputs();
  const start = Date.parse("2008-01-01T00:00:00.000Z");
  inputs.snapshot.contributions.days = Array.from({ length: 3500 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    count: index % 3,
  }));
  assert.throws(() => render(inputs, { motion: "ambient", backend: "smil" }), /byte budget/u);
});

test("ambient has no parallax layers and cinematic does, with identical frame zero", () => {
  for (const backend of ["css", "smil"]) {
    const still = render(undefined, { backend, motion: "none" });
    const subtle = render(undefined, { backend, motion: "subtle" });
    const ambient = render(undefined, { backend, motion: "ambient" });
    const cinematic = render(undefined, { backend, motion: "cinematic" });
    assert.equal(stripSceneMotion(subtle.svg), still.svg);
    assert.equal(stripSceneMotion(ambient.svg), still.svg);
    assert.equal(stripSceneMotion(cinematic.svg), still.svg);
    const ambientDocument = assertWellFormedXml(ambient.svg);
    const cinematicDocument = assertWellFormedXml(cinematic.svg);
    for (const layer of ["depth-far", "depth-near"]) {
      assert.equal(animated(ambientDocument, layer), false, `ambient animates ${layer}`);
      assert.equal(animated(cinematicDocument, layer), true, `cinematic misses ${layer}`);
    }
    assert.ok(ambient.counters.loopingGroups < cinematic.counters.loopingGroups);
    assert.equal(cinematic.counters.loopingGroups - ambient.counters.loopingGroups, 1);
  }
});

test("windows encode each contribution day byte-free of intensity, and releases crown beacons", () => {
  const inputs = cityInputs();
  const theme = svg.themes.aurora;
  const result = render(inputs);
  const active = inputs.snapshot.contributions.days.filter(day => day.count > 0).length;
  const inactive = inputs.snapshot.contributions.days.length - active;
  const litPattern = new RegExp(`<rect\\b[^>]*fill="${theme.warning}"/>`, "gu");
  const darkPattern = new RegExp(`<rect\\b[^>]*fill="${theme.track}"/>`, "gu");
  assert.equal((result.svg.match(litPattern) ?? []).length, active);
  assert.equal((result.svg.match(darkPattern) ?? []).length, inactive);
  assert.equal((result.svg.match(/stroke-dasharray="2 2"/gu) ?? []).length, 1);
  const noRelease = cityInputs();
  noRelease.snapshot.projects.projects[0].releaseState = "none";
  noRelease.snapshot.projects.projects[0].release = null;
  assert.equal((render(noRelease).svg.match(/stroke-dasharray="2 2"/gu) ?? []).length, 0);
});

test("a failing beacon uses M7 and prints FAILING; pending alone pulses; unavailable stays steady", () => {
  for (const backend of ["css", "smil"]) {
    const failing = render(undefined, { motion: "ambient", backend });
    const document = assertWellFormedXml(failing.svg);
    assert.ok(sceneVisibleText(document.root).includes("FAILING"));
    assert.ok(document.nodes.some(node => node.name === "text" && sceneXmlText(node) === "FAILING"));
    assert.equal(animated(document, "beacon0"), false, "passing beacon must be steady");
    assert.equal(animated(document, "beacon1"), true, "failing beacon must animate");
    assert.equal(animated(document, "beacon2"), false, "unavailable beacon must stay steady");
    if (backend === "smil") {
      const animations = motionChildren(wrapper(document, "beacon1"));
      assert.equal(animations.length, 1);
      assert.equal(animations[0].name, "animateTransform");
      assert.equal(animations[0].attrs.type, "rotate");
      assert.match(animations[0].attrs.values, /45 /u);
      assert.deepEqual(motionChildren(wrapper(document, "beacon2")), []);
    } else {
      const style = document.nodes.find(node => node.name === "style");
      assert.match(style.raw, /25%\{transform:rotate\(45deg\)\}/u);
      assert.equal(style.raw.includes(`.${wrapper(document, "beacon2").attrs.class}{`), false);
    }
    const pendingInputs = cityInputs();
    pendingInputs.snapshot.projects.projects[1].ci.state = "pending";
    pendingInputs.snapshot.projects.projects[1].ci.label = "pending";
    const pending = render(pendingInputs, { motion: "ambient", backend });
    const pendingDocument = assertWellFormedXml(pending.svg);
    assert.ok(pendingDocument.nodes.some(node => node.name === "text" && sceneXmlText(node) === "PENDING"));
    assert.equal(animated(pendingDocument, "beacon1"), true);
    if (backend === "smil") {
      const animations = motionChildren(wrapper(pendingDocument, "beacon1"));
      assert.equal(animations.length, 1);
      assert.equal(animations[0].name, "animate");
      assert.equal(animations[0].attrs.attributeName, "opacity");
    } else {
      const style = pendingDocument.nodes.find(node => node.name === "style");
      assert.match(style.raw, /opacity:1\}50%\{opacity:0\.45\}/u);
    }
  }
});

test("unavailable renders an explicit labelled empty plot with no animation", () => {
  for (const backend of ["css", "smil"]) {
    const result = render(unavailableInputs(), { motion: "cinematic", backend });
    assert.equal(result.unavailable, true);
    assert.equal(result.counters.animatedElements, 0);
    assert.doesNotMatch(result.svg, /<animate|<style/u);
    assert.match(result.svg, />EMPTY PLOT</u);
    assert.match(result.svg, />UNAVAILABLE</u);
    const description = textNodes(result.svg).join(" ");
    assert.match(description, /unavailable/iu);
    assert.match(description, /no projects and no contribution days/iu);
    assertNoForeignDigits(result.svg);
  }
});

test("stale or unavailable project evidence degrades explicitly instead of claiming health", () => {
  const noProjects = cityInputs();
  noProjects.snapshot.projects = null;
  const terrace = render(noProjects, { motion: "ambient", backend: "smil" });
  assert.equal(terrace.unavailable, false);
  assert.ok(sceneVisibleText(assertWellFormedXml(terrace.svg).root).includes("PROJECT DISTRICTS UNAVAILABLE"));
  assert.ok(sceneVisibleText(assertWellFormedXml(terrace.svg).root).includes("PUBLIC TERRACE"));
  assert.match(terrace.svg, />SCENE</u);
  for (const state of ["passing", "failing", "passing"]) assert.ok(!terrace.svg.includes(`>${state.toUpperCase()}<`));

  const noDays = cityInputs();
  noDays.snapshot.contributions.days = [];
  const city = render(noDays, { motion: "ambient", backend: "smil" });
  assert.equal(city.unavailable, false);
  const cityDocument = assertWellFormedXml(city.svg);
  assert.ok(sceneVisibleText(cityDocument.root).includes("CONTRIBUTION WINDOWS UNAVAILABLE"));
  assert.ok(sceneVisibleText(cityDocument.root).includes("FAILING"));
  assert.equal(city.counters.loopingGroups, 0);
  assert.match(sceneXmlText(cityDocument.nodes.find(node => node.name === "desc")), /Contribution-day windows are unavailable/u);

  const staleCi = cityInputs();
  staleCi.snapshot.projects.projects[1].ci.checkedAt = "2026-01-01T00:00:00Z";
  const stale = render(staleCi, { motion: "ambient", backend: "smil" });
  const staleDocument = assertWellFormedXml(stale.svg);
  assert.ok(staleDocument.nodes.some(node => node.name === "text" && sceneXmlText(node) === "STALE"));
  assert.equal(animated(staleDocument, "beacon1"), false);
  assert.ok(!sceneVisibleText(staleDocument.root).includes("FAILING"));
});

test("a compact layout keeps the skyline within the frame and theme changes keep geometry", () => {
  const compact = render(undefined, { layout: "compact", theme: "paper", motion: "cinematic" });
  assert.match(compact.svg, /viewBox="0 0 480 460"/u);
  assertWellFormedXml(compact.svg);
  assert.match(compact.svg, new RegExp(svg.themes.paper.background, "u"));
  const geometry = (output) => [...output.matchAll(/<(?:rect|path)\b[^>]*>/gu)]
    .map(match => match[0].replace(/\b(?:fill|stroke|opacity|stop-color|stop-opacity)="[^"]*"/gu, "")).join("");
  assert.equal(geometry(render(undefined, { theme: "aurora" }).svg), geometry(render(undefined, { theme: "paper" }).svg));
  for (const theme of Object.keys(svg.themes)) {
    assert.equal(render(undefined, { theme }).seed, render().seed);
    assertWellFormedXml(render(undefined, { theme }).svg);
  }
});
