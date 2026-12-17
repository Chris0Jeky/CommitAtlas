import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";
import { signatureInputs, signatureProjection } from "../signature.fixture.mjs";

const definition = () => {
  const scene = svg.getScene("constellation");
  assert.ok(scene, "constellation scene is registered");
  return scene;
};
const render = (inputs = signatureInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const wrapper = (document, target) => document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
const containsText = node => node.name === "text" || (node.children ?? []).some(containsText);

function maximumProjection(projection) {
  projection.rangeLabel = "界".repeat(40);
  projection.privacyNote = "秘".repeat(240);
  projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
  projection.repositories = Array.from({ length: 12 }, (_, index) => {
    const base = signatureProjection.repositories[index % signatureProjection.repositories.length];
    return {
      ...base,
      label: `${"界".repeat(38)}${String(index).padStart(2, "0")}`,
      disclosure: "synthetic",
      primaryLanguage: "语".repeat(32),
      attentionShare: index === 0 ? 0.0000010000000000000002 : 0,
      activeWeeks: 1_000_000,
      mergedPullRequests: 1_000_000,
      momentum: index % 3 === 0 ? 1 : index % 3 === 1 ? -1 : 0,
      reviews: 723456,
    };
  });
}

test("constellation is a signature-family lens scene with map budgets, survey pack, and none/ambient", () => {
  const scene = definition();
  assert.equal(scene.id, "constellation");
  assert.equal(scene.family, "signature");
  assert.equal(scene.budget, "map");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("constellation passes the shared scene contracts on the vendored C0 fixture", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: signatureInputs(),
      textFields: [
        "lens.rangeLabel",
        "lens.privacyNote",
        "lens.coverage.warnings.0.displayText",
        "lens.repositories.0.label",
        "lens.repositories.0.primaryLanguage",
      ],
      readings: [
        "DERIVED SIGNATURE", "attention ≠ impact", "not a productivity score", "attentionShare",
        "relay-api", "0.14", "Kotlin",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
        "Privacy: Synthetic showcase · no personal GitHub data",
      ],
      visibleReadings: [
        "DERIVED SIGNATURE", "attention ≠ impact", "REPOSITORIES · ATTENTION SHARE",
        "relay-api", "Kotlin", "0.14", "quiet-infra", "PowerShell", "0.132",
        "not a productivity score",
      ],
      encodings: [
        "Body size is relative to the largest",
        "dashed body outlines",
        "Momentum satellites",
        "dashed orbital ring and beam are decorative",
      ],
    },
    changed: {
      inputs: signatureInputs({ mutate(projection) { projection.repositories[7].attentionShare = 0.109; } }),
    },
    unavailable: { inputs: sceneInputs() },
  });
});

test("all three lens bases render, print their basis, and select the leading repository", () => {
  const cases = [
    ["attention", "ATTENTION SHARE", "attentionShare", 0, "0.14"],
    ["flow", "MERGED PULL REQUESTS", "mergedPullRequests", 0, "6"],
    ["continuity", "ACTIVE WEEKS", "activeWeeks", 2, "33"],
  ];
  for (const [basis, heading, field, selected, value] of cases) {
    const inputs = { ...signatureInputs(), lensBasis: basis };
    const result = render(inputs);
    assert.equal(result.unavailable, false, basis);
    const text = visible(result.svg);
    assert.ok(text.includes(`LENS BASIS · ${basis} → ${field}`), `${basis} visible basis`);
    assert.ok(text.includes(`REPOSITORIES · ${heading}`), `${basis} visible heading`);
    assert.ok(description(result.svg).includes(field), `${basis} field name in accessibility text`);
    assert.ok(description(result.svg).includes(`Lens basis ${basis}:`), `${basis} named in accessibility text`);
    assert.ok(text.includes(value), `${basis} leading exact value visible`);
    const model = definition().buildModel(inputs);
    assert.equal(model.basis, basis);
    assert.equal(model.selected, selected, `${basis} selected body`);
    assert.equal(model.nodes[selected].valueText, value);
    assert.match(description(result.svg), new RegExp(`Lens basis ${basis}: .* \\(${field}\\)`, "u"));
  }
  assert.throws(() => render({ ...signatureInputs(), lensBasis: "trend" }), /invalid lens basis/u);
});

test("node count is capped at twelve, labels stay unique, and alias nodes carry the dashed disclosure flag", () => {
  const inputs = signatureInputs({ mutate(projection) {
    projection.repositories = Array.from({ length: 12 }, (_, index) => ({
      ...signatureProjection.repositories[index % signatureProjection.repositories.length],
      label: `extra-${String(index).padStart(2, "0")}`,
      disclosure: "synthetic",
      attentionShare: index < 8 ? signatureProjection.repositories[index].attentionShare : 0,
      activeWeeks: 10 + index,
      mergedPullRequests: index,
      momentum: index % 2 === 0 ? 0.2 : -0.2,
    }));
    projection.repositories[1].label = "secret-alias-a";
    projection.repositories[2].label = "secret-alias-b";
  } });
  const result = render(inputs);
  assert.equal(result.unavailable, false);
  const model = definition().buildModel(inputs);
  assert.equal(model.nodes.length, 12);
  assert.equal(model.nodes.filter(node => node.alias).length, 0, "C0 synthetic repositories stay publicly labelled");
  const text = visible(result.svg);
  for (const node of model.nodes) {
    assert.ok(text.includes(node.label), `visible label ${node.label}`);
    assert.ok(description(result.svg).includes(node.label), `accessible label ${node.label}`);
  }
  const aliasLens = structuredClone(signatureInputs().lens);
  aliasLens.repositoryRedaction = "private-aliases";
  aliasLens.repositories = aliasLens.repositories.map((repository, index) =>
    index === 0 ? { ...repository, disclosure: "private-alias", label: "private-alias-a" } :
      index === 1 ? { ...repository, disclosure: "public-name", label: "public-name-b" } : repository);
  const aliasModel = definition().buildModel({ snapshot: signatureInputs().snapshot, lens: aliasLens });
  assert.equal(aliasModel.nodes[0].alias, true);
  assert.equal(aliasModel.nodes[1].alias, false);

  // Exercise the renderer's alias outline branch without fabricating a C1 projection context.
  const authenticModel = definition().buildModel(signatureInputs());
  const aliasFixture = {
    ...definition(), id: "constellation-alias-fixture",
    buildModel: () => ({
      ...authenticModel,
      nodes: authenticModel.nodes.map((node, index) =>
        index === 0 ? { ...node, alias: true, disclosure: "private-alias" } : node),
    }),
  };
  const aliasRender = svg.renderSceneDefinition(aliasFixture, signatureInputs(), sceneContext);
  assert.equal(aliasRender.unavailable, false);
  const dashedBodies = parseSceneXml(aliasRender.svg).nodes.filter(node =>
    node.name === "circle" && node.attrs["stroke-dasharray"] === "4 3");
  assert.equal(dashedBodies.length, 1, "only the alias body uses the dashed outline");
});

test("stale, expired, absent, and legacy lens contexts render truthful disclosures", () => {
  const staleInputs = signatureInputs({ ageDays: 55 });
  const stale = render(staleInputs, { motion: "ambient", backend: "smil" });
  assert.equal(stale.unavailable, false);
  assert.ok(visible(stale.svg).includes("STALE PROJECTION · 55 days."));
  assert.match(description(stale.svg), /STALE PROJECTION · 55 days\./u);
  assert.equal(stale.counters.animatedElements, 0);
  assert.equal(stale.counters.loopingGroups, 0);
  assert.equal(stale.svg, render(staleInputs, { motion: "none" }).svg);

  const expired = render(signatureInputs({ ageDays: 91 }), { motion: "ambient", backend: "smil" });
  assert.equal(expired.unavailable, true);
  const expiredText = visible(expired.svg);
  assert.ok(expiredText.includes("CONSTELLATION UNAVAILABLE"));
  assert.ok(expiredText.includes("PROJECTION EXPIRED · 91 days"));
  assert.match(description(expired.svg), /unavailable/iu);
  assert.match(description(expired.svg), /EXPIRED PROJECTION · 91 days/u);
  assert.equal(expired.counters.animatedElements, 0);
  assert.doesNotMatch(expired.svg, /<animate|<style|relay-api|0\.14/u);

  const absent = render({ snapshot: signatureInputs().snapshot }, { motion: "ambient", backend: "smil" });
  assert.equal(absent.unavailable, true);
  assert.ok(visible(absent.svg).includes("CONSTELLATION UNAVAILABLE"));
  assert.ok(visible(absent.svg).includes("UNAVAILABLE"));
  assert.match(description(absent.svg), /unavailable/iu);
  assert.doesNotMatch(absent.svg, /<animate|<style/u);

  const legacy = render(sceneInputs({
    lens: svg.createPublicDemoLensContext({
      dataClass: "C0", scope: "public-demo",
      coverage: { complete: 1, partial: 0, unavailable: 0, total: 1, warnings: [] },
      privacyNote: "Synthetic data.",
    }),
  }), { motion: "ambient" });
  assert.equal(legacy.unavailable, true);
  assert.equal(legacy.counters.animatedElements, 0);
  assert.doesNotMatch(visible(legacy.svg), /relay-api|0\.14/u);
});

test("ambient rotates only the decorative field and sweeps the beam across the selected body", () => {
  for (const backend of ["css", "smil"]) {
    const still = render(signatureInputs(), { backend, motion: "none" });
    const moving = render(signatureInputs(), { backend, motion: "ambient" });
    assert.equal(stripSceneMotion(moving.svg), still.svg);
    assert.equal(moving.counters.animatedElements, 2);
    assert.equal(moving.counters.loopingGroups, 2);
    const document = parseSceneXml(moving.svg);
    for (const target of ["constellation-orbit", "constellation-beam"]) {
      const node = wrapper(document, target);
      assert.ok(node, `animated wrapper ${target}`);
      assert.equal(node.attrs["aria-hidden"], "true");
      assert.equal(containsText(node), false, "animated wrappers never contain text");
    }
    const orbit = wrapper(document, "constellation-orbit");
    assert.ok(orbit.children.some(child => child.name === "circle" || child.name === "path"));
    const beam = wrapper(document, "constellation-beam");
    assert.ok(beam.children.some(child => child.name === "path" && child.attrs.d.includes("V")));
    if (backend === "smil") {
      assert.match(orbit.raw, /dur="120s"[^>]*repeatCount="indefinite"[^>]*repeatDur="45s"/u);
      assert.match(beam.raw, /dur="7s"[^>]*repeatCount="indefinite"[^>]*repeatDur="45s"/u);
      assert.match(orbit.raw, /values="0 [\d.]+ [\d.]+;360/u);
    } else {
      const style = document.nodes.find(node => node.name === "style");
      assert.match(style.raw, /animation-duration:120000ms/u);
      assert.match(style.raw, /animation-duration:7000ms/u);
      assert.ok(style.raw.includes(`.${wrapper(document, "constellation-orbit").attrs.class}{`));
      assert.ok(style.raw.includes(`.${wrapper(document, "constellation-beam").attrs.class}{`));
      assert.match(style.raw, /prefers-reduced-motion:reduce/u);
    }
  }
});

test("maximum admitted text, twelve bodies, themes, layouts, and motion stay within map budgets and bounds", () => {
  for (const basis of ["attention", "flow", "continuity"]) {
    const inputs = signatureInputs({ mutate: maximumProjection });
    inputs.lensBasis = basis;
    const expectedValue = basis === "attention" ? "0.0000010000000000000002" : "1000000";
    for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
      for (const motion of ["none", "ambient"]) for (const backend of ["css", "smil"]) {
        const result = render(inputs, { theme, layout, motion, backend });
        const context = `${basis}/${theme}/${layout}/${motion}/${backend}`;
        assert.equal(result.unavailable, false, context);
        assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.map.bytes, `${context}: bytes`);
        assert.ok(result.counters.animatedElements <= svg.MOTION_BUDGETS.map.animatedElements);
        assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.map.loopingGroups);
        const desc = description(result.svg);
        assert.ok(desc.length <= 4000, `${context}: description ${desc.length}`);
        const document = parseSceneXml(result.svg);
        const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
        assert.equal(width, layout === "compact" ? 480 : 860);
        assert.ok(height <= 1000, `${context}: height ${height}`);
        for (const node of document.nodes.filter(item => item.name === "text")) {
          if (node.children.some(child => child.name === "tspan")) {
            for (const child of node.children.filter(item => item.name === "tspan")) {
              const x = Number(child.attrs.x), y = Number(child.attrs.y), length = Number(child.attrs.textLength);
              assert.ok(Number.isFinite(x) && x >= 20 && x + length <= width - 20,
                `${context}: tspan horizontal ${sceneXmlText(child)} ${x}+${length}`);
              assert.ok(Number.isFinite(y) && y >= 0 && y <= height - 24,
                `${context}: tspan vertical ${sceneXmlText(child)} ${y}`);
            }
          } else if (node.attrs.x !== undefined && node.attrs.textLength !== undefined) {
            const x = Number(node.attrs.x), y = Number(node.attrs.y), length = Number(node.attrs.textLength);
            assert.ok(Number.isFinite(x) && x >= 20 && x + length <= width - 20,
              `${context}: text horizontal ${sceneXmlText(node)}`);
            assert.ok(Number.isFinite(y) && y >= 0 && y <= height - 24,
              `${context}: text vertical ${sceneXmlText(node)} ${y}`);
          }
        }
        const text = visible(result.svg);
        assert.ok(text.includes(svg.sceneLensDescription(inputs.lens)), `${context}: common context`);
        for (const node of modelNodes(inputs)) {
          assert.ok(text.includes(node.label), `${context}: label ${node.label}`);
          assert.ok(text.includes(node.language), `${context}: language ${node.language}`);
          assert.ok(desc.includes(node.label), `${context}: desc label`);
        }
        assert.ok(text.includes(expectedValue), `${context}: exact long value`);
      }
    }
  }
});

function modelNodes(inputs) {
  return definition().buildModel(inputs).nodes;
}

test("maximum stale projection preserves the strip and stays bounded", () => {
  const inputs = signatureInputs({ ageDays: 55, mutate: maximumProjection });
  for (const layout of ["wide", "compact"]) {
    const result = render(inputs, { layout, motion: "ambient", backend: "smil" });
    const document = parseSceneXml(result.svg);
    const [, top, width, height] = document.root.attrs.viewBox.split(" ").map(Number);
    assert.equal(top, -28);
    assert.equal(width, layout === "compact" ? 480 : 860);
    assert.ok(height + top <= 1000, `${layout}: stale body height`);
    assert.ok(visible(result.svg).includes("STALE PROJECTION · 55 days."));
    assert.equal(result.counters.animatedElements, 0);
  }
});

test("escaped projection text stays well-formed and the module uses no clocks, randomness, or colour literals", async () => {
  const phrase = 'Invented <&> "print"';
  const inputs = signatureInputs({ mutate(projection) {
    projection.rangeLabel = phrase;
    projection.privacyNote = phrase;
    projection.repositories[0].label = phrase;
    projection.repositories[0].primaryLanguage = phrase;
  } });
  const result = render(inputs);
  assert.equal(result.unavailable, false);
  assert.ok(visible(result.svg).includes(phrase));
  assert.match(result.svg, /&lt;&amp;&gt;/u);
  assert.ok(parseSceneXml(result.svg).nodes.every(node => !["script", "image", "foreignObject"].includes(node.name)));
  assert.ok(description(result.svg).includes(phrase));

  const source = await readFile(new URL("../../src/scenes/constellation.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});
