import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";
import { signatureInputs } from "../signature.fixture.mjs";

const definition = () => {
  const scene = svg.getScene("delivery-loop");
  assert.ok(scene, "delivery-loop scene is registered");
  return scene;
};
const render = (inputs = signatureInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const wrapper = (document, target) => document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
const containsText = node => node.name === "text" || (node.children ?? []).some(containsText);

function maximumProjection(glyph) {
  return projection => {
    projection.rangeLabel = glyph.repeat(40);
    projection.privacyNote = glyph.repeat(240);
    projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
    projection.summary.mergedPullRequests = 1_000_000;
    projection.summary.commits = 1_000_000;
    projection.delivery = {
      mergedSamples: 1_000_000,
      medianMergeHours: 100_000,
      openAtRangeEnd: 1_000_000,
      censored: true,
    };
  };
}

test("delivery-loop is a signature-family lens scene with map budgets, survey pack, and none/ambient", () => {
  const scene = definition();
  assert.equal(scene.id, "delivery-loop");
  assert.equal(scene.family, "signature");
  assert.equal(scene.budget, "map");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("delivery-loop passes the shared scene contracts on the vendored C0 fixture", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: signatureInputs(),
      textFields: [
        "lens.rangeLabel",
        "lens.privacyNote",
        "lens.coverage.warnings.0.displayText",
      ],
      readings: [
        "DERIVED SIGNATURE", "delivery loop", "not a productivity score",
        "merged sample 41 merged pull requests", "projection summary agrees: 41",
        "open at range end 6", "median merge hours 96 h (96 hours)",
        "censoring: open work excluded",
        "unobserved sockets", "no per-stage or release evidence is inferred",
        "Flow particles around the loop are decorative",
        "Historical projections stay still",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
        "Privacy: Synthetic showcase · no personal GitHub data",
      ],
      visibleReadings: [
        "DERIVED SIGNATURE · delivery loop · coverage 100% · Synthetic showcase · no personal GitHub data",
        "MERGED SAMPLE", "41", "OPEN AT RANGE END", "6", "MEDIAN MERGE HOURS", "96 h",
        "PROPOSAL", "REVIEW", "REVISION", "MERGE", "RELEASE", "OBSERVED", "UNOBSERVED",
        "open work excluded", "No per-stage or release evidence is inferred.",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
      ],
      encodings: [
        "unobserved sockets", "no per-stage or release evidence is inferred",
        "Flow particles around the loop are decorative", "Historical projections stay still",
      ],
    },
    changed: { inputs: signatureInputs({ mutate(projection) { projection.delivery.medianMergeHours = 97; } }) },
    unavailable: { inputs: sceneInputs() },
  });
});

test("observed readings print exactly while all four unobserved sockets stay hollow and labelled", () => {
  const result = render();
  assert.equal(result.unavailable, false);
  const text = visible(result.svg);
  assert.ok(text.includes(svg.sceneLensDescription(signatureInputs().lens)));
  assert.ok(description(result.svg).includes(svg.sceneLensDescription(signatureInputs().lens)));
  for (const phrase of [
    "MERGED SAMPLE", "OPEN AT RANGE END", "MEDIAN MERGE HOURS", "96 h",
    "PROJECTION SUMMARY · 41 merged pull requests",
    "CENSORING · open work excluded",
    "Open work stays incomplete; it is excluded from the median.",
    "UNOBSERVED SOCKETS", "1 proposal · 2 review · 3 revision · 5 release",
    "No per-stage or release evidence is inferred.",
  ]) assert.ok(text.includes(phrase), phrase);
  const document = parseSceneXml(result.svg);
  const statusLabels = document.nodes
    .filter(node => node.name === "text" && ["OBSERVED", "UNOBSERVED"].includes(sceneXmlText(node)))
    .map(node => sceneXmlText(node));
  assert.equal(statusLabels.filter(label => label === "UNOBSERVED").length, 4, "four sockets carry UNOBSERVED");
  assert.equal(statusLabels.filter(label => label === "OBSERVED").length, 1, "only merge carries OBSERVED status");
  const model = definition().buildModel(signatureInputs());
  assert.deepEqual({
    mergedSamples: model.mergedSamples, summaryMerged: model.summaryMerged, medianHours: model.medianHours,
    medianText: model.medianText, openAtRangeEnd: model.openAtRangeEnd, censored: model.censored,
    censoringText: model.censoringText,
  }, {
    mergedSamples: 41, summaryMerged: 41, medianHours: 96, medianText: "96 h",
    openAtRangeEnd: 6, censored: true, censoringText: "open work excluded",
  });

  const observedNodes = document.nodes.filter(node => node.name === "circle" && node.attrs.fill === svg.themes.aurora.chrome && node.attrs.r === "17");
  assert.equal(observedNodes.length, 1, "one lit merge node");
  const unobservedNodes = document.nodes.filter(node => node.name === "circle" && node.attrs["stroke-dasharray"] === "3 3" && node.attrs.fill === svg.themes.aurora.background && node.attrs.r === "17");
  assert.equal(unobservedNodes.length, 4, "four hollow dashed sockets");
  assert.ok(description(result.svg).includes("Proposal, review, revision, and release are unobserved sockets"));
  assert.ok(description(result.svg).includes("no per-stage or release evidence is inferred"));
});

test("uncensored zero-open projections and high-precision medians stay exact", () => {
  const zero = signatureInputs({ mutate(projection) {
    projection.delivery.openAtRangeEnd = 0;
    projection.delivery.censored = false;
    projection.delivery.medianMergeHours = 0.1234567890123456;
  } });
  const result = render(zero);
  assert.equal(result.unavailable, false);
  const text = visible(result.svg);
  assert.ok(text.includes("no open work at range end"));
  assert.ok(text.includes("No open work was excluded from the median."));
  assert.ok(!text.includes("open work excluded"), "uncensored copy cannot claim work was excluded");
  assert.ok(text.includes("median 0.1234567890123456 h"));
  assert.ok(text.includes("0.1234567890123456 h"));
  assert.ok(description(result.svg).includes("median merge hours 0.1234567890123456 h (0.1234567890123456 hours)"));
  assert.ok(description(result.svg).includes("censoring: no open work at range end"));
  assert.ok(description(result.svg).includes("No open work was excluded from the median."));
  assert.doesNotMatch(result.svg, /NaN|Infinity/u);

  const zeroMedian = render(signatureInputs({ mutate(projection) { projection.delivery.medianMergeHours = 0; } }));
  assert.ok(visible(zeroMedian.svg).includes("0 h"));
  assert.ok(!visible(zeroMedian.svg).includes("NOT MEASURED"));
});

test("absent delivery, missing lens, and explicit null median render distinctly and truthfully", () => {
  const missing = render(signatureInputs({ mutate(projection) { delete projection.delivery; } }), { motion: "ambient" });
  assert.equal(missing.unavailable, true);
  const missingText = visible(missing.svg);
  assert.ok(missingText.includes("DELIVERY LOOP UNAVAILABLE"));
  assert.ok(missingText.includes("The delivery sample block is unavailable."));
  assert.ok(!missingText.includes("MERGED SAMPLE"));
  assert.ok(!missingText.includes("96 h"));
  assert.equal(missing.counters.animatedElements, 0);
  assert.doesNotMatch(missing.svg, /<animate|<style/u);

  // Canonical v1 omits the whole block when unavailable and rejects null;
  // the model still treats an explicit null median distinctly as NOT MEASURED.
  assert.throws(() => signatureInputs({ mutate(projection) { projection.delivery.medianMergeHours = null; } }), /LENS_INVALID_PROJECTION/u);
  const rawInputs = signatureInputs();
  const rawLens = structuredClone(rawInputs.lens);
  rawLens.delivery.medianMergeHours = null;
  const nullModel = definition().buildModel({ snapshot: rawInputs.snapshot, lens: rawLens });
  assert.equal(nullModel.medianHours, null);
  assert.equal(nullModel.medianText, "NOT MEASURED");
  const nullDefinition = { ...definition(), id: "delivery-loop-null-fixture", buildModel: () => nullModel };
  const nullRendered = svg.renderSceneDefinition(nullDefinition, rawInputs, sceneContext);
  assert.equal(nullRendered.unavailable, false);
  const nullText = visible(nullRendered.svg);
  assert.ok(nullText.includes("median NOT MEASURED"));
  assert.ok(nullText.includes("MEDIAN MERGE HOURS"));
  assert.ok(nullText.includes("NOT MEASURED"));
  assert.ok(!nullText.includes("96 h"));
  assert.ok(!nullText.includes("NOT MEASURED h"));
  assert.ok(description(nullRendered.svg).includes("median merge hours NOT MEASURED"));

  assert.throws(() => signatureInputs({ mutate(projection) {
    projection.summary.mergedPullRequests = 42;
    projection.delivery.mergedSamples = 41;
  } }), /LENS_INVALID_PROJECTION/u);
  const mismatchModel = definition().buildModel({ snapshot: rawInputs.snapshot, lens: { ...rawInputs.lens, summary: { ...rawInputs.lens.summary, mergedPullRequests: 42 } } });
  assert.equal(mismatchModel.state, "unavailable");
  assert.match(mismatchModel.reason, /inconsistent/u);
});

test("stale, expired, absent, and legacy lens contexts keep truthful disclosures and stay still", () => {
  const staleInputs = signatureInputs({ ageDays: 55 });
  const stale = render(staleInputs, { motion: "ambient", backend: "smil" });
  assert.equal(stale.unavailable, false);
  assert.ok(visible(stale.svg).includes("STALE PROJECTION · 55 days."));
  assert.ok(visible(stale.svg).includes("LAST DERIVED COVERAGE"));
  assert.ok(description(stale.svg).includes("STALE PROJECTION · 55 days."));
  assert.equal(stale.counters.animatedElements, 0);
  assert.equal(stale.counters.loopingGroups, 0);
  assert.equal(stale.svg, render(staleInputs).svg);
  assert.doesNotMatch(stale.svg, /<style|<animate/u);

  let built = false;
  const spy = {
    ...definition(),
    buildModel() { built = true; throw new Error("expired inputs reached the model"); },
  };
  const expired = svg.renderSceneDefinition(spy, signatureInputs({ ageDays: 91 }), { ...sceneContext, motion: "ambient", backend: "smil" });
  assert.equal(built, false, "expired projections never build a model");
  assert.equal(expired.unavailable, true);
  assert.equal(expired.counters.animatedElements, 0);
  assert.match(visible(expired.svg), /DELIVERY LOOP UNAVAILABLE/u);
  assert.match(visible(expired.svg), /EXPIRED PROJECTION · 91 days\./u);
  assert.match(description(expired.svg), /unavailable/iu);
  assert.doesNotMatch(visible(expired.svg), /MERGED SAMPLE|96 h|open work excluded/u);
  assert.doesNotMatch(expired.svg, /<style|<animate/u);

  const absentInputs = { snapshot: signatureInputs().snapshot };
  const absent = render(absentInputs, { motion: "ambient" });
  assert.equal(absent.unavailable, true);
  assert.match(visible(absent.svg), /DELIVERY LOOP UNAVAILABLE/u);
  assert.match(visible(absent.svg), /Validated lens coverage and privacy context is unavailable\./u);
  assert.doesNotMatch(absent.svg, /<style|<animate/u);

  const legacy = render(sceneInputs({
    lens: svg.createPublicDemoLensContext({
      dataClass: "C0", scope: "public-demo",
      coverage: { complete: 1, partial: 0, unavailable: 0, total: 1, warnings: [] },
      privacyNote: "Synthetic data.",
    }),
  }), { motion: "ambient" });
  assert.equal(legacy.unavailable, true);
  assert.equal(legacy.counters.animatedElements, 0);
  assert.doesNotMatch(visible(legacy.svg), /MERGED SAMPLE|96 h|100%/u);

  const missingRender = render(signatureInputs({ mutate(projection) { delete projection.delivery; } }), { motion: "ambient" });
  assert.equal(missingRender.unavailable, true);
  assert.match(visible(missingRender.svg), /DELIVERY LOOP UNAVAILABLE/u);
  assert.match(visible(missingRender.svg), /The delivery sample block is unavailable\./u);
  assert.doesNotMatch(missingRender.svg, /<animate|<style/u);

  for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const state of [expired, absent, missingRender]) {
      const alt = render(state === expired ? signatureInputs({ ageDays: 91 }) :
        state === absent ? absentInputs : signatureInputs({ mutate(projection) { delete projection.delivery; } }),
      { theme, layout, motion: "ambient" });
      assert.equal(alt.unavailable, true);
      const document = parseSceneXml(alt.svg);
      const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
      assert.equal(width, layout === "compact" ? 480 : 860);
      assert.ok(height <= 400, `${theme}/${layout} unavailable height`);
      assert.doesNotMatch(alt.svg, /<animate|<style/u);
      for (const node of document.nodes.filter(item => item.name === "text" || item.name === "tspan")) {
        if (node.attrs.x === undefined || node.attrs.textLength === undefined) continue;
        assert.ok(Number(node.attrs.x) >= 20 && Number(node.attrs.x) + Number(node.attrs.textLength) <= width - 20,
          `${theme}/${layout}: horizontal ${sceneXmlText(node)}`);
        assert.ok(Number(node.attrs.y) >= 0 && Number(node.attrs.y) <= height - 24);
      }
    }
  }
});

test("ambient flow particles follow the loop in SMIL while reading geometry stays fixed", () => {
  const none = render(undefined, { motion: "none" });
  const moving = render(undefined, { motion: "ambient", backend: "smil" });
  assert.equal(moving.unavailable, false);
  assert.equal(moving.counters.animatedElements, 3);
  assert.equal(moving.counters.loopingGroups, 1);
  const document = parseSceneXml(moving.svg);
  const starts = [];
  for (let index = 0; index < 3; index += 1) {
    const particle = wrapper(document, `particle${index}`);
    assert.ok(particle);
    assert.equal(particle.attrs["aria-hidden"], "true");
    assert.equal(containsText(particle), false, "decorative particles carry no text");
    const circle = particle.children.find(node => node.name === "circle");
    assert.ok(circle);
    starts.push(`${circle.attrs.cx},${circle.attrs.cy}`);
    const animation = particle.children.find(node => node.name === "animateMotion");
    assert.ok(animation);
    assert.equal(animation.attrs.path.startsWith("M0 0 "), true, "motion path is relative to the base circle");
    assert.equal(animation.attrs.path.match(/L/gu)?.length, 24, "closed 24-segment loop");
    assert.ok(animation.attrs.path.endsWith("L0 0"));
    assert.equal(animation.attrs.keyPoints, "0;1");
    assert.equal(animation.attrs.dur, "9s");
    assert.equal(animation.attrs.begin, ["0s", "2.8s", "5.6s"][index]);
    assert.equal(animation.attrs.fill, "remove");
    assert.equal(animation.attrs.repeatCount, "indefinite");
    assert.equal(animation.attrs.repeatDur, ["45s", "42.2s", "39.4s"][index], "delayed README loops stay inside 45s");
  }
  assert.equal(new Set(starts).size, 3, "base decorative particles sit at distinct loop points");
  assert.equal(stripSceneMotion(moving.svg), none.svg, "frame zero equals the none control");

  const css = render(undefined, { motion: "ambient", backend: "css" });
  assert.equal(css.unavailable, false);
  assert.equal(css.counters.animatedElements, 0, "flow is CSS-unsupported and silently stays static");
  assert.equal(css.counters.loopingGroups, 0);
  assert.equal(css.svg, none.svg);
  assert.equal(none.counters.animatedElements, 0);
  assert.equal(none.counters.loopingGroups, 0);
  assert.doesNotMatch(none.svg, /<style|<animate/u);
});

test("maximum admitted text, counts, all palettes and motion stay within map budgets and bounds", () => {
  for (const glyph of ["界", "✨"]) for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const motion of ["none", "ambient"]) for (const backend of ["css", "smil"]) {
      const inputs = signatureInputs({ mutate: maximumProjection(glyph) });
      const result = render(inputs, { theme, layout, motion, backend });
      const context = `${glyph}/${theme}/${layout}/${motion}/${backend}`;
      assert.equal(result.unavailable, false, context);
      assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.map.bytes, `${context}: bytes ${result.counters.bytes}`);
      assert.ok(result.counters.animatedElements <= svg.MOTION_BUDGETS.map.animatedElements);
      assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.map.loopingGroups);
      const desc = description(result.svg);
      assert.ok(desc.length <= 4000, `${context}: description ${desc.length}`);
      const document = parseSceneXml(result.svg);
      const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
      assert.equal(width, layout === "compact" ? 480 : 860);
      assert.ok(height <= 1000, `${context}: height ${height}`);
      for (const node of document.nodes.filter(item => item.name === "text" || item.name === "tspan")) {
        if (node.attrs.x === undefined || node.attrs.y === undefined || node.attrs.textLength === undefined) continue;
        const x = Number(node.attrs.x), right = x + Number(node.attrs.textLength), y = Number(node.attrs.y);
        assert.ok(x >= 20 && right <= width - 20, `${context}: horizontal ${sceneXmlText(node)} ${x}+${node.attrs.textLength}`);
        assert.ok(y >= 0 && y <= height - 24, `${context}: vertical ${sceneXmlText(node)} ${y}`);
      }
      const text = visible(result.svg);
      assert.ok(text.includes(svg.sceneLensDescription(inputs.lens)), `${context}: common context`);
      assert.ok(text.includes(glyph.repeat(40)), `${context}: range label`);
      assert.ok(text.includes("1000000"), `${context}: large merged count`);
      assert.ok(text.includes("100000 h"), `${context}: large median hours`);
      assert.ok(text.includes("median 100000 h"), `${context}: centre median`);
      assert.ok(text.includes("OPEN AT RANGE END · 1000000"), `${context}: centre open count`);
      for (const label of ["PROPOSAL", "REVIEW", "REVISION", "MERGE", "RELEASE", "OBSERVED", "UNOBSERVED", "UNOBSERVED SOCKETS"]) {
        assert.ok(text.includes(label), `${context}: ${label}`);
      }
      assert.ok(desc.includes(svg.sceneLensDescription(inputs.lens)), `${context}: accessible common context`);
      assert.ok(desc.includes("merged sample 1000000 merged pull requests"), `${context}: accessible merged`);
      assert.ok(desc.includes("open at range end 1000000"), `${context}: accessible open`);
    }
  }
});

test("maximum stale projection keeps the strip, stays still, and remains bounded", () => {
  for (const layout of ["wide", "compact"]) for (const motion of ["none", "ambient"]) {
    const inputs = signatureInputs({ ageDays: 55, mutate: maximumProjection("界") });
    const result = render(inputs, { theme: "paper", layout, motion, backend: "smil" });
    assert.equal(result.unavailable, false);
    assert.equal(result.counters.animatedElements, 0);
    assert.equal(result.counters.loopingGroups, 0);
    const document = parseSceneXml(result.svg);
    const [x, y, width, height] = document.root.attrs.viewBox.split(" ").map(Number);
    assert.deepEqual([x, y, width], [0, -28, layout === "compact" ? 480 : 860]);
    assert.ok(height <= 1028, `stale height ${height}`);
    const text = visible(result.svg);
    assert.ok(text.includes("STALE PROJECTION · 55 days."));
    assert.ok(text.includes("LAST DERIVED COVERAGE"));
    assert.ok(text.includes(svg.sceneLensDescription(inputs.lens)));
    assert.doesNotMatch(result.svg, /<animate|<style/u);
  }
});

test("escaped lens text stays well-formed, forged contexts are unavailable, and the module uses no clocks or randomness", async () => {
  const phrase = 'Invented <&> "print"';
  const inputs = signatureInputs({ mutate(projection) {
    projection.rangeLabel = phrase;
    projection.privacyNote = phrase;
  } });
  const result = render(inputs);
  assert.equal(result.unavailable, false);
  const document = parseSceneXml(result.svg);
  assert.ok(document.nodes.some(node => node.name === "text"));
  const text = visible(result.svg);
  assert.ok(text.includes(phrase));
  assert.ok(description(result.svg).includes(phrase));
  assert.ok(description(result.svg).includes("Invented <&> \"print\""));
  assert.doesNotMatch(result.svg, /<script|<foreignObject|<image/iu);

  const cloned = render({ snapshot: signatureInputs().snapshot, lens: signatureInputs().lens }, { motion: "ambient" });
  assert.equal(cloned.unavailable, false, "cloned authentic contexts are revalidated by the engine");
  const forged = render(sceneInputs({ lens: structuredClone(signatureInputs().lens) }));
  assert.equal(forged.unavailable, true);

  const source = await readFile(new URL("../../src/scenes/delivery-loop.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|performance\.now|new Date\(/u);
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});
