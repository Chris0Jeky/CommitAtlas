import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS, computeLensProjectionHash } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, assertWellFormedXml, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";

const DATE = "2026-01-07";
const OBSERVED_AT = "2026-01-07T00:00:00.000Z";
const THRESHOLDS = {
  "steady rhythm": "≥ 3 consecutive active contribution days ending on the latest observed day",
  "quiet interval": "0 consecutive active contribution days ending on the latest observed day",
  "shifting rhythm": "1–2 consecutive active contribution days ending on the latest observed day",
  "steady shipping": "≥ 1 configured project shows a published release within the last 12 weeks",
  "quiet shipping": "0 configured projects show a published release within the last 12 weeks",
  "high concentration": "one project holds ≥ 50% of configured projects' observed open issues and pull requests",
  "even spread": "no single project holds ≥ 50% of configured projects' observed open issues and pull requests",
  "broad front": "≥ 3 distinct primary languages across ≥ 3 configured projects",
  "narrow front": "fewer than 3 distinct primary languages or fewer than 3 configured projects",
};
const lensFixture = JSON.parse(await readFile(
  new URL("../../../../research-contracts/lens-projection/v1/showcase.fixture.json", import.meta.url), "utf8",
));

function project(name, { language = "TypeScript", work = 1, releaseState = "none", publishedAt = "2026-01-06T00:00:00Z" } = {}) {
  const repo = `scene-demo/${name.toLowerCase()}`;
  return {
    repo, name, description: null, sourceUrl: `https://github.com/${repo}`, websiteUrl: null,
    lifecycle: "active", primaryLanguage: language, stars: 0, forks: 0, openIssuesAndPullRequests: work,
    pushedAt: null, license: null,
    ci: {
      state: "passing", label: "passing", workflow: "ci.yml", url: null,
      checkedAt: OBSERVED_AT, headSha: null,
    },
    releaseState,
    release: releaseState === "published"
      ? { tag: "v1.0.0", name: "Release", url: `https://github.com/${repo}/releases/tag/v1.0.0`, publishedAt, download: null }
      : null,
  };
}
function board(projects, generatedAt = OBSERVED_AT) {
  return {
    version: 1, owner: "scene-demo", projects,
    freshness: { generatedAt, source: "synthetic-demo", mode: "demo" },
  };
}
function weatherInputs() {
  const inputs = sceneInputs();
  inputs.snapshot.freshness = { generatedAt: OBSERVED_AT, source: "synthetic-demo", mode: "demo" };
  inputs.snapshot.contributions.freshness = { generatedAt: OBSERVED_AT, source: "synthetic-demo", mode: "demo" };
  inputs.snapshot.contributions.days = [
    { date: "2026-01-01", count: 0 },
    { date: "2026-01-02", count: 0 },
    { date: "2026-01-03", count: 0 },
    { date: "2026-01-04", count: 2 },
    { date: "2026-01-05", count: 1 },
    { date: "2026-01-06", count: 1 },
    { date: "2026-01-07", count: 3 },
  ];
  inputs.snapshot.projects = board([
    project("Alpha", { language: "TypeScript", work: 1, releaseState: "published" }),
    project("Bravo", { language: "Rust", work: 1 }),
    project("Charlie", { language: "Python", work: 1 }),
  ]);
  return inputs;
}
function lensInputs({ ageDays = 0, maxAgeDays = 45, mutate } = {}) {
  const projection = structuredClone(lensFixture);
  mutate?.(projection);
  projection.provenance.projectionHash = computeLensProjectionHash(projection);
  const inputs = weatherInputs();
  const stamp = new Date(Date.parse(lensFixture.generatedAt) + ageDays * 86_400_000).toISOString();
  inputs.snapshot.freshness.generatedAt = stamp;
  inputs.snapshot.contributions.freshness.generatedAt = stamp;
  inputs.snapshot.projects.freshness.generatedAt = stamp;
  inputs.lens = svg.createLensProjectionContext(projection, inputs.snapshot, maxAgeDays);
  return inputs;
}
const definition = () => {
  const scene = svg.getScene("system-weather");
  assert.ok(scene, "system-weather scene is registered");
  return scene;
};
const render = (inputs = weatherInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const wrapper = (document, target) => document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
const motionChildren = node => node.children.filter(child => ["animate", "animateTransform", "animateMotion"].includes(child.name));
function animated(document, target) {
  const node = wrapper(document, target);
  assert.ok(node, `missing target wrapper ${target}`);
  const style = document.nodes.find(item => item.name === "style");
  const selector = `.${node.attrs.class}{`;
  return (style?.raw.includes(selector) ?? false) || motionChildren(node).length > 0;
}
function stampCount(output) {
  return (visible(output).match(/\bHYPOTHESIS\b/gu) ?? []).length;
}
function assertThresholdsAndStamps(result) {
  const document = assertWellFormedXml(result.svg);
  const model = definition().buildModel(result.inputs ?? weatherInputs());
  assert.notEqual(model.state, "unavailable");
  const printed = visible(result.svg);
  assert.equal(stampCount(result.svg), model.lines.length, "N state lines yield N HYPOTHESIS stamps");
  for (const line of model.lines) {
    assert.ok(printed.includes(line.label), `visible output omits line ${line.label}`);
    assert.ok(printed.includes(line.threshold), `visible output omits threshold for ${line.label}`);
    assert.equal(line.threshold, THRESHOLDS[line.label]);
    assert.ok(description(result.svg).includes(line.label));
    assert.ok(description(result.svg).includes(line.threshold));
  }
  const cards = document.nodes.filter(node => node.name === "g" && /-element-line\d+$/u.test(node.attrs.id ?? ""));
  assert.equal(cards.length, model.lines.length);
  for (const card of cards) {
    const texts = card.children.flatMap(child => child.name === "g" ? child.children.filter(item => item.name === "text") : child.name === "text" ? [child] : []);
    assert.equal(texts.filter(node => sceneXmlText(node) === "HYPOTHESIS").length, 1, "each line carries one HYPOTHESIS stamp");
    const rung = card.children.find(child => child.name === "g" && child.children.some(item => item.attrs["stroke-dasharray"] === "4 3"));
    assert.ok(rung, "hypothesis dashed trim");
    const dot = rung.children.find(child => child.name === "circle");
    assert.ok(dot && dot.attrs.fill === "none" && dot.attrs["stroke-dasharray"] === "2 2", "hypothesis dashed dot fill");
  }
  return model;
}

test("system-weather is a scene with scene budget, survey pack, and none/subtle/ambient", () => {
  const scene = definition();
  assert.equal(scene.id, "system-weather");
  assert.equal(scene.family, "scene");
  assert.equal(scene.budget, "scene");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "subtle", "ambient"]);
});

test("system-weather passes the seven shared scene contracts", () => {
  const ready = weatherInputs();
  assertSceneContract(definition(), {
    ready: {
      inputs: ready,
      textFields: [
        "snapshot.freshness.generatedAt",
        "snapshot.projects.projects.0.name",
        "snapshot.projects.projects.0.repo",
        "snapshot.projects.projects.0.primaryLanguage",
      ],
      readings: [
        DATE, "SCENE", "steady rhythm", "steady shipping", "even spread", "broad front",
        THRESHOLDS["steady rhythm"], THRESHOLDS["steady shipping"],
        THRESHOLDS["even spread"], THRESHOLDS["broad front"], "HYPOTHESIS",
      ],
      visibleReadings: ["steady rhythm", "steady shipping", "even spread", "broad front", "HYPOTHESIS", THRESHOLDS["even spread"]],
      encodings: [
        "invented threshold",
        "HYPOTHESIS",
        "dashed trim",
        "dashed dot",
        "line glyphs are decorative",
        "decorative parallax on two background bands with no text, opacity, or scale change",
      ],
    },
    changed: {
      inputs: (() => {
        const changed = weatherInputs();
        changed.snapshot.contributions.days[6].count = 0;
        return changed;
      })(),
    },
    unavailable: {
      inputs: (() => {
        const inputs = weatherInputs();
        inputs.snapshot.contributions.days = [];
        return inputs;
      })(),
    },
  });
});

test("the frame prints SCENE and the seeded snapshot date, and ignores caller seed", () => {
  const result = render();
  const document = assertWellFormedXml(result.svg);
  const text = visible(result.svg);
  assert.ok(document.nodes.some(node => node.name === "text" && sceneXmlText(node) === "SCENE"));
  assert.ok(text.includes(`SCENE · seeded from the ${DATE} snapshot`));
  assert.ok(text.includes("SYNTHETIC SNAPSHOT · SOURCE SYNTHETIC-DEMO"));
  assert.ok(text.includes("SCENE READING · NOT A MEASUREMENT"));
  assert.ok(description(result.svg).includes("SCENE seeded from the 2026-01-07 snapshot"));
  assert.equal(render(undefined, { seed: "ff".repeat(32) }).seed, result.seed);
  assert.equal(render(undefined, { seed: "ff".repeat(32) }).svg, result.svg);
});

test("a one-field model change changes the seed and visible state line", () => {
  const ready = render();
  const changedInputs = weatherInputs();
  changedInputs.snapshot.contributions.days[6].count = 0;
  const changed = render(changedInputs);
  assert.notEqual(ready.seed, changed.seed);
  assert.notEqual(changed.svg.replace(/ data-scene-seed="[^"]*"/u, ""), ready.svg.replace(/ data-scene-seed="[^"]*"/u, ""));
  assert.ok(visible(ready.svg).includes("steady rhythm"));
  assert.ok(visible(changed.svg).includes("quiet interval"));
  assert.ok(visible(changed.svg).includes(THRESHOLDS["quiet interval"]));
});

test("every closed state line prints its exact invented threshold with one HYPOTHESIS stamp", () => {
  const ready = render(weatherInputs());
  const readyModel = assertThresholdsAndStamps({ ...ready, inputs: weatherInputs() });
  assert.deepEqual(readyModel.lines.map(line => line.label), ["steady rhythm", "steady shipping", "even spread", "broad front"]);

  const noWork = weatherInputs();
  for (const row of noWork.snapshot.projects.projects) row.openIssuesAndPullRequests = 0;
  const noWorkModel = assertThresholdsAndStamps({ ...render(noWork), inputs: noWork });
  assert.deepEqual(noWorkModel.lines.map(line => line.label), ["steady rhythm", "steady shipping", "broad front"]);
  assert.ok(visible(render(noWork).svg).includes("NO OBSERVED OPEN ISSUES OR PULL REQUESTS · CONCENTRATION LINE OMITTED"));

  const noBoard = weatherInputs();
  noBoard.snapshot.projects = null;
  const noBoardModel = assertThresholdsAndStamps({ ...render(noBoard), inputs: noBoard });
  assert.deepEqual(noBoardModel.lines.map(line => line.label), ["steady rhythm"]);
  assert.ok(visible(render(noBoard).svg).includes("PROJECT BOARD UNAVAILABLE · PROJECT-DERIVED LINES OMITTED"));

  const concentrated = weatherInputs();
  concentrated.snapshot.projects.projects[0].openIssuesAndPullRequests = 8;
  concentrated.snapshot.projects.projects[1].primaryLanguage = "Rust";
  concentrated.snapshot.projects.projects[2].primaryLanguage = "Rust";
  for (const row of concentrated.snapshot.projects.projects) {
    row.releaseState = "none";
    row.release = null;
  }
  const concentratedModel = assertThresholdsAndStamps({ ...render(concentrated), inputs: concentrated });
  assert.deepEqual(concentratedModel.lines.map(line => line.label), ["steady rhythm", "quiet shipping", "high concentration", "narrow front"]);

  const projectDays = [
    [0, "quiet interval"],
    [1, "shifting rhythm"],
    [2, "shifting rhythm"],
    [3, "steady rhythm"],
  ];
  for (const [active, label] of projectDays) {
    const inputs = weatherInputs();
    inputs.snapshot.contributions.days = inputs.snapshot.contributions.days.map((day, index) => ({
      ...day, count: index >= inputs.snapshot.contributions.days.length - active ? 1 : 0,
    }));
    const model = assertThresholdsAndStamps({ ...render(inputs), inputs });
    assert.equal(model.lines[0].label, label, `${active} active trailing days`);
  }
});

test("the output never contains forbidden productivity or performance claims", () => {
  const forbidden = /productivity|performance|impact|efficiency/iu;
  for (const result of [render(weatherInputs()), render(lensInputs()), render(lensInputs({ ageDays: 55 })), render(lensInputs({ ageDays: 91 }))]) {
    assert.doesNotMatch(result.svg, forbidden);
  }
  assert.doesNotMatch(render(weatherInputs(), { layout: "compact", theme: "paper" }).svg, forbidden);
});

test("lens input is optional and proves absent, fresh, stale, and refused branches", () => {
  const absent = render(weatherInputs());
  assert.equal(absent.unavailable, false);
  const absentText = visible(absent.svg);
  assert.ok(absentText.includes("LENS PROJECTION ABSENT · SNAPSHOT TRENDS ONLY"));
  assert.match(description(absent.svg), /Lens projection absent; snapshot trends only\./u);
  assert.equal(stampCount(absent.svg), 4);

  const freshInputs = lensInputs();
  const fresh = render(freshInputs);
  assert.equal(fresh.unavailable, false);
  const freshText = visible(fresh.svg);
  assert.ok(freshText.includes("LENS SUMMARY · C0 SYNTHETIC · One-year lens"));
  assert.ok(freshText.includes("active days 243 · active weeks 53 · merged pull requests 41 · reviews 72"));
  assert.ok(freshText.includes("coverage 100%"));
  assert.ok(freshText.includes(lensFixture.privacyNote));
  assert.ok(description(fresh.svg).includes("Lens summary for One-year lens: active days 243, active weeks 53, merged pull requests 41, reviews 72."));
  assert.ok(description(fresh.svg).includes(svg.sceneLensDescription(freshInputs.lens)));
  assert.ok(!freshText.includes("DERIVED SIGNATURE"));
  assert.equal(stampCount(fresh.svg), 4);

  for (const [days, expected] of [[45, "LENS SUMMARY"], [46, "STALE PROJECTION"], [90, "STALE PROJECTION"], [91, "LENS PROJECTION REFUSED"]]) {
    const inputs = lensInputs({ ageDays: days });
    const result = render(inputs, { motion: "ambient", backend: "smil" });
    assert.equal(result.unavailable, false, `age ${days} keeps the snapshot trend basis`);
    const text = visible(result.svg);
    if (expected === "LENS SUMMARY") assert.ok(text.includes("LENS SUMMARY"), `age ${days}`);
    else if (expected === "STALE PROJECTION") {
      assert.ok(text.includes(`STALE PROJECTION · ${days} days old · SNAPSHOT TRENDS ONLY`), `age ${days} stale strip`);
      assert.match(description(result.svg), new RegExp(`STALE PROJECTION · ${days} days old\\.`, "u"));
      assert.equal(wrapper(assertWellFormedXml(result.svg), "lens-block"), undefined, "stale projection is not used as a lens block");
      assert.ok(!text.includes("LENS SUMMARY"));
      assert.ok(!text.includes("active days 243"));
    } else {
      assert.ok(text.includes(`LENS PROJECTION REFUSED · ${days} days old · SNAPSHOT TRENDS ONLY`), `age ${days} refused block`);
      assert.match(description(result.svg), new RegExp(`expired after ${days} days and was refused`, "u"));
      assert.ok(!text.includes("LENS SUMMARY"));
      assert.ok(!text.includes("active days 243"));
      assert.ok(!description(result.svg).includes("active days 243"));
    }
    assert.equal(stampCount(result.svg), 4, `age ${days} keeps every HYPOTHESIS stamp`);
  }

  const staleInputs = lensInputs({ ageDays: 55 });
  const stale = render(staleInputs, { motion: "ambient", backend: "smil" });
  const staleText = visible(stale.svg);
  assert.ok(staleText.includes("STALE PROJECTION · 55 days old · SNAPSHOT TRENDS ONLY"));
  const staleDocument = assertWellFormedXml(stale.svg);
  const staleTextNode = staleDocument.nodes.find(node => node.name === "text" && sceneXmlText(node).includes("STALE PROJECTION · 55 days old"));
  const driftNode = wrapper(staleDocument, "drift-near");
  assert.ok(staleTextNode && driftNode, "stale text and drift band are present");
  assert.ok(staleDocument.nodes.indexOf(staleTextNode) > staleDocument.nodes.indexOf(driftNode), "stale strip sits above background bands");
  assert.equal(stampCount(stale.svg), 4);
});

test("unavailable input renders the explicit forecast-unavailable composition without motion", () => {
  for (const inputs of [
    (() => { const value = weatherInputs(); value.snapshot.contributions.days = []; return value; })(),
    (() => { const value = weatherInputs(); value.snapshot.freshness.mode = "unavailable"; return value; })(),
    (() => { const value = weatherInputs(); value.snapshot.contributions.freshness.mode = "unavailable"; return value; })(),
  ]) {
    for (const backend of ["css", "smil"]) for (const layout of ["wide", "compact"]) {
      const result = render(inputs, { backend, layout, motion: "ambient" });
      assert.equal(result.unavailable, true);
      assert.equal(result.counters.animatedElements, 0);
      assert.equal(result.counters.loopingGroups, 0);
      assert.doesNotMatch(result.svg, /<animate|<style/u);
      const text = visible(result.svg);
      assert.ok(text.includes("FORECAST UNAVAILABLE"));
      assert.ok(text.includes("UNAVAILABLE"));
      const desc = description(result.svg);
      assert.match(desc, /Derived state is unavailable/iu);
      assert.match(desc, /no contribution trend basis/iu);
      assert.doesNotMatch(text, /HYPOTHESIS|STALE PROJECTION|LENS SUMMARY/u);
      assert.doesNotMatch(result.svg, /productivity|performance|impact|efficiency/iu);
    }
  }
});

test("ambient drifts only decorative background bands and leaves frame zero identical", () => {
  for (const backend of ["css", "smil"]) {
    const still = render(weatherInputs(), { backend, motion: "none" });
    const subtle = render(weatherInputs(), { backend, motion: "subtle" });
    const ambient = render(weatherInputs(), { backend, motion: "ambient" });
    assert.equal(stripSceneMotion(subtle.svg), still.svg);
    assert.equal(stripSceneMotion(ambient.svg), still.svg);
    assert.equal(subtle.counters.animatedElements, 4);
    assert.equal(subtle.counters.loopingGroups, 0);
    assert.equal(ambient.counters.animatedElements, 2);
    assert.equal(ambient.counters.loopingGroups, 1);
    const subtleDocument = assertWellFormedXml(subtle.svg);
    const ambientDocument = assertWellFormedXml(ambient.svg);
    for (const target of ["line0", "line1", "line2", "line3"]) assert.equal(animated(subtleDocument, target), true);
    for (const target of ["drift-far", "drift-near"]) assert.equal(animated(subtleDocument, target), false);
    for (const target of ["line0", "line1", "line2", "line3"]) assert.equal(animated(ambientDocument, target), false);
    for (const target of ["drift-far", "drift-near"]) {
      const node = wrapper(ambientDocument, target);
      assert.equal(animated(ambientDocument, target), true);
      assert.equal(node.attrs["aria-hidden"], "true");
      assert.ok(node.children.every(child => ["path", "ellipse", "animateTransform"].includes(child.name)), "drift wrappers carry only decorative marks");
      assert.ok(!node.children.some(child => child.name === "text" || child.children.some(inner => inner.name === "text")));
    }
    if (backend === "smil") {
      const motion = motionChildren(wrapper(ambientDocument, "drift-far"));
      assert.equal(motion.length, 1);
      assert.equal(motion[0].name, "animateTransform");
      assert.equal(motion[0].attrs.type, "translate");
      assert.match(motion[0].attrs.values, /0 0;18 0;0 0/u);
      assert.match(motion[0].attrs.repeatDur, /45s/u);
    } else {
      const style = ambientDocument.nodes.find(node => node.name === "style");
      assert.match(style.raw, /animation-duration:16000ms/u);
      assert.match(style.raw, /prefers-reduced-motion:reduce/u);
      const drift = wrapper(ambientDocument, "drift-far");
      assert.ok(style.raw.includes(`.${drift.attrs.class}{`));
      assert.ok(!style.raw.includes(`.${wrapper(ambientDocument, "line0").attrs.class}{`));
    }
  }
});

test("all themes, layouts, backgrounds, and maximum lens text stay within the scene frame and budget", () => {
  const inputs = lensInputs({
    mutate(projection) {
      projection.rangeLabel = "R".repeat(40);
      projection.privacyNote = "P".repeat(240);
      projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
    },
  });
  for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) for (const motion of ["none", "ambient"]) {
    for (const backend of ["css", "smil"]) {
      const result = render(inputs, { theme, layout, motion, backend });
      assert.equal(result.unavailable, false);
      assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.scene.bytes, `${theme}/${layout}/${motion}/${backend}: bytes`);
      assert.ok(result.counters.animatedElements <= svg.MOTION_BUDGETS.scene.animatedElements);
      assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.scene.loopingGroups);
      assert.ok(description(result.svg).length <= 4000);
      const document = assertWellFormedXml(result.svg);
      const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
      assert.equal(width, layout === "compact" ? 480 : 720);
      assert.ok(height <= 1000, `${theme}/${layout}/${motion}: height ${height}`);
      for (const node of document.nodes.filter(node => node.name === "text")) {
        const x = Number(node.attrs.x), y = Number(node.attrs.y);
        assert.ok(Number.isFinite(x) && x >= 20 && x <= width - 20, `${theme}/${layout}: text x ${x}`);
        assert.ok(Number.isFinite(y) && y >= 0 && y <= height - 10, `${theme}/${layout}: text y ${y}`);
      }
      assert.ok(visible(result.svg).includes("R".repeat(40)));
      assert.ok(description(result.svg).includes(`Privacy: ${"P".repeat(240)}`));
    }
  }
});

test("escaped lens text stays well-formed, forged lens contexts are unavailable, and the module is clock/random/colour-literal free", async () => {
  const phrase = 'Invented <&> "print"';
  const inputs = lensInputs({
    mutate(projection) {
      projection.rangeLabel = phrase;
      projection.privacyNote = phrase;
    },
  });
  const result = render(inputs);
  assert.equal(result.unavailable, false);
  assert.ok(visible(result.svg).includes(phrase));
  assert.match(result.svg, /&lt;&amp;&gt;/u);
  assert.ok(parseSceneXml(result.svg).nodes.every(node => !["script", "image", "foreignObject"].includes(node.name)));

  const forged = structuredClone(weatherInputs());
  forged.lens = { dataClass: "C0", scope: "public-demo", coverage: {}, privacyNote: "invented" };
  const rejected = render(forged);
  assert.equal(rejected.unavailable, true);
  assert.match(description(rejected.svg), /unavailable/iu);

  const cloned = structuredClone(inputs);
  assert.equal(render(cloned).unavailable, true, "a cloned lens context is not authentic");
  const valid = render(inputs);
  assert.equal(valid.unavailable, false);

  const source = await readFile(new URL("../../src/scenes/system-weather.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});
