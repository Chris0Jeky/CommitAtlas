import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";
import { signatureInputs } from "../signature.fixture.mjs";

const ROLE_ORDER = [
  ["feat", "building"],
  ["fix", "repairing"],
  ["docs", "explaining"],
  ["test", "proving"],
  ["refactor", "refining"],
  ["chore", "maintaining"],
  ["perf", "optimising"],
  ["revert", "reverting"],
  ["other", "other"],
];
const definition = () => {
  const scene = svg.getScene("craft-ring");
  assert.ok(scene, "craft-ring scene is registered");
  return scene;
};
const render = (inputs = signatureInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const wrapper = (document, target) => document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
const containsText = node => node.name === "text" || (node.children ?? []).some(containsText);

function maximumCraftProjection(glyph = "界") {
  return projection => {
    projection.rangeLabel = glyph.repeat(40);
    projection.privacyNote = glyph.repeat(240);
    projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
    projection.themes = ROLE_ORDER.map(([key], index) => ({ key, share: index === 0 ? 0.9999999999999999 : 0 }));
  };
}

test("craft-ring is a signature-family lens scene with map budgets, survey pack, and none/ambient", () => {
  const scene = definition();
  assert.equal(scene.id, "craft-ring");
  assert.equal(scene.family, "signature");
  assert.equal(scene.budget, "map");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("craft-ring passes the shared scene contracts on the vendored C0 fixture", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: signatureInputs(),
      textFields: [
        "lens.rangeLabel",
        "lens.privacyNote",
        "lens.coverage.warnings.0.displayText",
      ],
      readings: [
        "DERIVED SIGNATURE", "share of classified commits", "not a productivity score",
        "building (feat) share 0.171", "repairing (fix) share 0.162",
        "explaining (docs) share 0.17", "proving (test) share 0.156",
        "refining (refactor) share 0.166", "maintaining (chore) share 0.175",
        "optimising (perf) empty, not supplied",
        "reverting (revert) empty, not supplied",
        "other (other) empty, not supplied",
        "hatch patterns", "dashed empty slot", "breathing iris and travelling glint are decorative",
        "Historical projections stay still",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
        "Privacy: Synthetic showcase · no personal GitHub data",
      ],
      visibleReadings: [
        "DERIVED SIGNATURE", "share of classified commits", "coverage 100%", "not a productivity score",
        "Synthetic showcase · no personal GitHub data", "SYNTHETIC SHOWCASE · One-year lens",
        "building · feat", "0.171", "repairing · fix", "0.162", "optimising · perf", "EMPTY",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
      ],
      encodings: ["fixed registry order", "hatch patterns", "breathing iris", "Historical projections stay still"],
    },
    changed: { inputs: signatureInputs({ mutate(projection) { projection.themes[5].share = 0.155; } }) },
    unavailable: { inputs: sceneInputs() },
  });
});

test("craft-ring prints every exact supplied share, fixed role order, and missing roles as EMPTY", () => {
  const result = render();
  assert.equal(result.unavailable, false);
  const text = visible(result.svg);
  const desc = description(result.svg);
  for (const [key, role] of ROLE_ORDER) {
    assert.ok(text.includes(`${role} · ${key}`), `visible role ${role}`);
    assert.ok(desc.includes(`${role} (${key})`), `accessible role ${role}`);
    const at = text.indexOf(`${role} · ${key}`);
    const previous = ROLE_ORDER.findIndex(entry => entry[1] === role) - 1;
    if (previous >= 0) assert.ok(at > text.indexOf(`${ROLE_ORDER[previous][1]} · ${ROLE_ORDER[previous][0]}`), "legend follows registry order");
  }
  for (const share of ["0.171", "0.162", "0.17", "0.156", "0.166", "0.175"]) assert.ok(text.includes(share), share);
  assert.equal(text.match(/EMPTY/gu)?.length, 3, "three missing theme roles are explicit");
  assert.ok(text.includes("DERIVED SIGNATURE · share of classified commits · coverage 100% · Synthetic showcase · no personal GitHub data"));
  assert.ok(text.includes(svg.sceneLensDescription(signatureInputs().lens)));
  assert.ok(desc.includes(svg.sceneLensDescription(signatureInputs().lens)));

  const model = definition().buildModel(signatureInputs());
  assert.deepEqual(model.segments.map(segment => segment.key), ROLE_ORDER.map(([key]) => key));
  assert.deepEqual(model.segments.map(segment => segment.present), [true, true, true, true, true, true, false, false, false]);
  assert.deepEqual(model.segments.map(segment => segment.valueText), ["0.171", "0.162", "0.17", "0.156", "0.166", "0.175", "EMPTY", "EMPTY", "EMPTY"]);
});

test("supplied shares size wedge arcs, zero shares stay explicit, and missing roles never disappear", () => {
  const base = render();
  const baseDoc = parseSceneXml(base.svg);
  assert.equal(baseDoc.nodes.filter(node => node.name === "pattern").length, 9, "nine hatch definitions");
  const wedgePaths = baseDoc.nodes.filter(node => node.name === "path" && (node.attrs.fill ?? "").startsWith("url(#"));
  assert.equal(wedgePaths.length, 6, "six supplied themes render wedges");
  const emptySlots = baseDoc.nodes.filter(node => node.name === "path" && node.attrs["stroke-dasharray"] === "3 3");
  assert.equal(emptySlots.length, 3, "three missing themes keep dashed empty slots");
  const swatches = baseDoc.nodes.filter(node => node.name === "rect" && node.attrs.width === "18" && node.attrs.height === "12");
  assert.equal(swatches.filter(node => (node.attrs.fill ?? "").startsWith("url(#")).length, 6);
  assert.equal(swatches.filter(node => node.attrs.fill === "none" && node.attrs["stroke-dasharray"] === "2 2").length, 3);

  const full = render(signatureInputs({ mutate(projection) { projection.themes = [{ key: "feat", share: 1 }]; } }));
  assert.equal(full.unavailable, false);
  const fullDoc = parseSceneXml(full.svg);
  const fullWedges = fullDoc.nodes.filter(node => node.name === "path" && (node.attrs.fill ?? "").startsWith("url(#"));
  assert.equal(fullWedges.length, 1);
  assert.match(fullWedges[0].attrs.d, /^M[\d.]+ [\d.]+A[\d.]+ [\d.]+ 0 1 1 /u, "share 1 sweeps the large available arc");
  assert.equal(fullDoc.nodes.filter(node => node.name === "path" && node.attrs["stroke-dasharray"] === "3 3").length, 8);

  const zero = render(signatureInputs({ mutate(projection) { projection.themes = [{ key: "feat", share: 0 }, { key: "fix", share: 0 }]; } }));
  assert.equal(zero.unavailable, false);
  const zeroModel = definition().buildModel(signatureInputs({ mutate(projection) { projection.themes = [{ key: "feat", share: 0 }, { key: "fix", share: 0 }]; } }));
  assert.deepEqual(zeroModel.segments.slice(0, 2).map(segment => [segment.present, segment.share, segment.valueText]), [[true, 0, "0"], [true, 0, "0"]]);
  const zeroDoc = parseSceneXml(zero.svg);
  assert.equal(zeroDoc.nodes.filter(node => node.name === "path" && (node.attrs.fill ?? "").startsWith("url(#")).length, 0);
  assert.equal(zeroDoc.nodes.filter(node => node.name === "rect" && (node.attrs.fill ?? "").startsWith("url(#")).length, 2);
  assert.ok(visible(zero.svg).includes("EMPTY"));
  assert.doesNotMatch(zero.svg, /NaN|Infinity/u);
});

test("hatch, stroke and label distinguish segments without hue and all paint comes from the active theme", async () => {
  const patternsByTheme = new Map();
  for (const theme of Object.keys(svg.themes)) {
    const result = render(undefined, { theme });
    const document = parseSceneXml(result.svg);
    const patterns = document.nodes.filter(node => node.name === "pattern");
    assert.equal(patterns.length, 9);
    const signature = patterns.map(node => {
      const stroke = node.children.find(child => child.name === "path");
      return `${node.attrs.patternTransform}|${stroke?.attrs["stroke-dasharray"] ?? ""}`;
    });
    assert.equal(new Set(signature).size, 9, "each role keeps a distinct hatch pattern");
    assert.ok(patterns.every(node => node.children[0]?.attrs.stroke === svg.themes[theme].muted), "one ink for every hatch");
    patternsByTheme.set(theme, signature.join(","));
    const palette = new Set(Object.values(svg.themes[theme]).flatMap(value => Array.isArray(value) ? value : [value]));
    for (const node of document.nodes) {
      for (const attribute of ["fill", "stroke"]) {
        const paint = node.attrs[attribute];
        if (paint && paint.startsWith("#")) {
          assert.ok(palette.has(paint.toLowerCase()), `${theme}: ${paint} is a theme ink role`);
        }
      }
    }
  }
  assert.equal(new Set(patternsByTheme.values()).size, 1, "hatch identity is theme-independent");

  const source = await readFile(new URL("../../src/scenes/craft-ring.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});

test("stale, expired, absent, and legacy lens contexts render truthful disclosures and stay still", () => {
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
  assert.match(visible(expired.svg), /CRAFT RING UNAVAILABLE/u);
  assert.match(visible(expired.svg), /EXPIRED PROJECTION · 91 days\./u);
  assert.match(description(expired.svg), /unavailable/iu);
  assert.doesNotMatch(expired.svg, /<style|<animate|0\.171/u);

  const absentInputs = { snapshot: signatureInputs().snapshot };
  const absent = render(absentInputs, { motion: "ambient" });
  assert.equal(absent.unavailable, true);
  assert.match(visible(absent.svg), /CRAFT RING UNAVAILABLE/u);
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
  assert.doesNotMatch(visible(legacy.svg), /0\.171|building · feat|100%/u);
  for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const state of [expired, absent]) {
      const alt = render(state === expired ? signatureInputs({ ageDays: 91 }) : absentInputs, { theme, layout, motion: "ambient" });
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

test("ambient rotates a decorative glint and breathes the decorative iris while readings stay fixed", () => {
  for (const backend of ["css", "smil"]) {
    const moving = render(undefined, { motion: "ambient", backend });
    assert.equal(moving.unavailable, false);
    assert.equal(moving.counters.animatedElements, 2);
    assert.equal(moving.counters.loopingGroups, 2);
    const document = parseSceneXml(moving.svg);
    const iris = wrapper(document, "iris");
    const glint = wrapper(document, "glint");
    assert.ok(iris && glint);
    assert.equal(iris.attrs["aria-hidden"], "true");
    assert.equal(glint.attrs["aria-hidden"], "true");
    assert.equal(containsText(iris), false, "animated iris wrapper carries no text");
    assert.equal(containsText(glint), false, "animated glint wrapper carries no text");

    if (backend === "css") {
      const style = document.nodes.find(node => node.name === "style");
      assert.ok(style);
      assert.match(style.raw, /animation-duration:4500ms/u);
      assert.match(style.raw, /animation-duration:14000ms/u);
      assert.match(style.raw, /prefers-reduced-motion:reduce/u);
      assert.ok(style.raw.includes(`.${iris.attrs.class}{`));
      assert.ok(style.raw.includes(`.${glint.attrs.class}{`));
      const targets = new Set([...style.raw.matchAll(/target-([a-z0-9-]+)/gu)].map(match => match[1]));
      assert.deepEqual([...targets].sort(), ["glint", "iris"]);
    } else {
      const irisAnimations = iris.children.filter(node => node.name === "animateTransform");
      assert.equal(irisAnimations.length, 2, "breathe emits origin translate and scale");
      assert.ok(irisAnimations.some(node => node.attrs.type === "scale" && node.attrs.values === "1;1.045;1" &&
        node.attrs.dur === "4.5s" && node.attrs.repeatCount === "indefinite" && node.attrs.repeatDur === "45s" && node.attrs.fill === "remove"));
      const glintAnimation = glint.children.find(node => node.name === "animateTransform");
      assert.ok(glintAnimation);
      assert.equal(glintAnimation.attrs.type, "rotate");
      assert.match(glintAnimation.attrs.values, /^0 [\d.]+ [\d.]+;360 [\d.]+ [\d.]+$/u);
      assert.equal(glintAnimation.attrs.dur, "14s");
      assert.equal(glintAnimation.attrs.repeatCount, "indefinite");
      assert.equal(glintAnimation.attrs.repeatDur, "45s");
      assert.equal(glintAnimation.attrs.fill, "remove");
    }
    assert.equal(stripSceneMotion(moving.svg), render(undefined, { backend }).svg, "frame zero equals the none control");
  }
  const still = render(undefined, { motion: "none" });
  assert.equal(still.counters.animatedElements, 0);
  assert.equal(still.counters.loopingGroups, 0);
  assert.doesNotMatch(still.svg, /<style|<animate/u);
});

test("maximum admitted text, nine themes, all palettes and motion stay within map budgets and bounds", () => {
  for (const glyph of ["界", "✨"]) for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const motion of ["none", "ambient"]) for (const backend of ["css", "smil"]) {
      const inputs = signatureInputs({ mutate: maximumCraftProjection(glyph) });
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
      assert.ok(text.includes("0.9999999999999999"), `${context}: exact long share`);
      for (const [key, role] of ROLE_ORDER) {
        assert.ok(text.includes(`${role} · ${key}`), `${context}: full legend ${role}`);
        assert.ok(desc.includes(`${role} (${key})`), `${context}: description role ${role}`);
      }
      assert.match(text, new RegExp(`DERIVED SIGNATURE · share of classified commits · coverage 100%`, "u"));
    }
  }
});

test("maximum stale projection keeps the strip, stays still, and remains bounded", () => {
  for (const layout of ["wide", "compact"]) for (const motion of ["none", "ambient"]) {
    const inputs = signatureInputs({ ageDays: 55, mutate: maximumCraftProjection("界") });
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
    projection.themes[0].share = 0.174;
  } });
  const result = render(inputs);
  assert.equal(result.unavailable, false);
  const document = parseSceneXml(result.svg);
  assert.ok(document.nodes.some(node => node.name === "text"));
  const text = visible(result.svg);
  assert.ok(text.includes(phrase));
  assert.ok(text.includes(`SYNTHETIC SHOWCASE · ${phrase}`) || text.includes(phrase));
  assert.ok(description(result.svg).includes(phrase));
  assert.ok(description(result.svg).includes("Invented <&> \"print\""));
  assert.doesNotMatch(result.svg, /<script|<foreignObject|<image/iu);

  const forged = render({ snapshot: signatureInputs().snapshot, lens: signatureInputs().lens }, { motion: "ambient" });
  assert.equal(forged.unavailable, false, "cloned authentic contexts are revalidated by the engine");
  const legacyForged = render(sceneInputs({ lens: structuredClone(signatureInputs().lens) }));
  assert.equal(legacyForged.unavailable, true);

  const source = await readFile(new URL("../../src/scenes/craft-ring.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|performance\.now|new Date\(/u);
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});
