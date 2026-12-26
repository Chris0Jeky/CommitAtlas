import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { assertSceneContract, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";
import { signatureInputs, signatureProjection } from "../signature.fixture.mjs";

const BAYS = [["test", "proving"], ["docs", "explaining"], ["refactor", "refining"], ["chore", "maintaining"]];
const definition = () => {
  const scene = svg.getScene("quiet-craft");
  assert.ok(scene, "quiet-craft scene is registered");
  return scene;
};
const render = (inputs = signatureInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const paintedBlocks = output => parseSceneXml(output).nodes.filter(node => node.name === "text").map(sceneXmlText);
const themes = entries => signatureInputs({ mutate(projection) {
  projection.themes = Object.entries(entries).map(([key, share]) => ({ key, share })).sort((a, b) => b.share - a.share);
} });
/** Filled columns only: the indicator rects are the ones with a translucent fill. */
const columns = output => parseSceneXml(output).nodes.filter(node => node.name === "rect" && node.attrs["fill-opacity"] === "0.28");
const sockets = output => parseSceneXml(output).nodes.filter(node => node.name === "rect" && node.attrs.fill === "none" && node.attrs.height === "120");

test("quiet-craft is a signature-family lens scene with map budgets, survey pack, and none/ambient", () => {
  const scene = definition();
  assert.equal(scene.family, "signature");
  assert.equal(scene.budget, "map");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("quiet-craft passes the shared scene contracts on the vendored C0 fixture", () => {
  const share = key => signatureProjection.themes.find(item => item.key === key).share;
  assertSceneContract(definition(), {
    ready: {
      inputs: signatureInputs(),
      textFields: ["lens.rangeLabel", "lens.privacyNote", "lens.coverage.warnings.0.displayText"],
      readings: [
        "DERIVED SIGNATURE · not a productivity score · coverage 100%",
        ...BAYS.map(([key, role]) => `${key} (${role}) share ${share(key)}`),
        "The other five commit themes are not shown", "not effort or quality",
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
      ],
      visibleReadings: [
        "DERIVED SIGNATURE · not a productivity score · coverage 100%",
        "TEST", "DOCS", "REFACTOR", "CHORE", "0.156", "0.17", "0.166", "0.175",
        ...signatureProjection.coverage.warnings.map(item => item.displayText),
      ],
      encodings: ["Column height runs from 0 at the floor to a share of 1 at the top mark", "The bay light is decorative", "Historical projections stay still"],
    },
    changed: { inputs: themes({ chore: 0.175, docs: 0.17, refactor: 0.166, test: 0.157 }) },
    unavailable: { inputs: sceneInputs() },
  });
});

test("each bay prints its exact share and draws it on the same 0 to 1 scale", () => {
  const supplied = { chore: 0.5, docs: 0.25, refactor: 0.0625, test: 0 };
  for (const layout of ["wide", "compact"]) {
    const output = render(themes(supplied), { layout }).svg, blocks = paintedBlocks(output);
    let cursor = -1;
    for (const [key, role] of BAYS) {
      for (const expected of [key.toUpperCase(), role, String(supplied[key]), "share of commits"]) {
        const next = blocks.indexOf(expected, cursor + 1);
        assert.ok(next > cursor, `${layout}: ${key} ${expected}`);
        cursor = next;
      }
    }
    assert.ok(!blocks.includes("EMPTY"), "a supplied share of 0 is a reading, not an empty bay");
    const frames = sockets(output), filled = columns(output);
    assert.equal(frames.length, 4);
    assert.deepEqual(filled.map(node => Number(node.attrs.height)), [30, 7.5, 60], "docs, refactor, chore; a zero share has no column");
    filled.forEach((node, index) => {
      const socket = frames[index + 1];
      assert.equal(Number(node.attrs.y) + Number(node.attrs.height), Number(socket.attrs.y) + 120, "columns stand on the floor");
      assert.ok(Number(node.attrs.x) >= Number(socket.attrs.x) && Number(node.attrs.x) + Number(node.attrs.width) <= Number(socket.attrs.x) + Number(socket.attrs.width));
    });
  }
  const full = render(themes({ docs: 1 })).svg;
  assert.equal(columns(full)[0].attrs.height, "120");
  assert.equal(columns(full)[0].attrs.y, sockets(full)[1].attrs.y);
});

test("a theme that was not supplied prints EMPTY, never 0, and none of the four is unavailable", () => {
  const partial = render(themes({ feat: 0.6, docs: 0.3 }), { motion: "ambient" });
  const blocks = paintedBlocks(partial.svg);
  assert.equal(blocks.filter(block => block === "EMPTY").length, 3);
  assert.equal(blocks.filter(block => block === "share not supplied").length, 3);
  assert.equal(columns(partial.svg).length, 1);
  assert.equal(sockets(partial.svg).filter(node => node.attrs["stroke-dasharray"] === "4 4").length, 3);
  assert.ok(description(partial.svg).includes("test (proving) empty, not supplied; docs (explaining) share 0.3;"));
  // Scale marks print 0 beside each column; the readings themselves are never 0 here.
  assert.equal(blocks.filter(block => block === "0").length, 4);

  for (const entries of [{}, { feat: 0.6, other: 0.2 }]) {
    const none = render(themes(entries), { motion: "ambient" });
    assert.equal(none.unavailable, true);
    assert.ok(visible(none.svg).includes("QUIET CRAFT UNAVAILABLE"));
    assert.ok(visible(none.svg).includes("The projection supplies no test, docs, refactor or chore share."));
    assert.doesNotMatch(none.svg, /<animate|<style|EMPTY/u);
  }
  const inputs = signatureInputs(), lens = structuredClone(inputs.lens);
  lens.themes.find(item => item.key === "docs").share = 1.2;
  assert.equal(definition().buildModel({ snapshot: inputs.snapshot, lens }).state, "unavailable");
});

test("long decimals print every digit inside their bay", () => {
  const exact = { docs: 0.1 + 0.2, chore: 0.1234567890123456, test: 1.23456789012345e-10, refactor: 0.05 };
  for (const layout of ["wide", "compact"]) {
    const output = render(themes(exact), { layout }).svg, blocks = paintedBlocks(output);
    for (const share of Object.values(exact)) assert.ok(blocks.includes(String(share)), `${layout}: ${share}`);
    const frames = sockets(output);
    for (const [index, [key]] of BAYS.entries()) {
      const node = parseSceneXml(output).nodes.find(item => item.name === "text" && sceneXmlText(item) === String(exact[key]));
      const right = Number(frames[index].attrs.x) + Number(frames[index].attrs.width);
      for (const row of node.children) assert.ok(Number(row.attrs.x) + Number(row.attrs.textLength) <= right + 4, `${layout}: ${key}`);
    }
  }
});

test("no repository name, narrative or other theme reaches the output", () => {
  for (const layout of ["wide", "compact"]) {
    const { svg: output } = render(undefined, { layout, motion: "ambient" });
    for (const repository of signatureProjection.repositories) assert.ok(!output.includes(repository.label), repository.label);
    for (const item of signatureProjection.narratives) assert.ok(!output.includes(item.title));
    assert.ok(!output.includes(signatureProjection.archetype.name));
    assert.doesNotMatch(visible(output), /\bfeat\b|\bfix\b|\bperf\b/iu);
  }
});

test("stale projections keep the strip and stay still; expired and absent ones never build a model", () => {
  for (const layout of ["wide", "compact"]) {
    const inputs = signatureInputs({ ageDays: 55 });
    const stale = render(inputs, { motion: "ambient", backend: "smil", layout });
    assert.equal(stale.svg, render(inputs, { layout }).svg);
    assert.equal(stale.counters.animatedElements, 0);
    assert.ok(visible(stale.svg).includes("STALE PROJECTION · 55 days."));
    assert.ok(visible(stale.svg).includes("LAST DERIVED COVERAGE"));
    assert.ok(description(stale.svg).includes("STALE PROJECTION · 55 days."));
  }
  const spy = { ...definition(), buildModel() { throw new Error("unusable input reached the model"); } };
  for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const [inputs, reason] of [[signatureInputs({ ageDays: 91 }), "EXPIRED PROJECTION · 91 days."], [{ snapshot: signatureInputs().snapshot }, "Validated lens coverage and privacy context is unavailable."]]) {
      const result = svg.renderSceneDefinition(spy, inputs, { ...sceneContext, theme, layout, motion: "ambient", backend: "smil" });
      assert.equal(result.unavailable, true);
      assert.ok(visible(result.svg).includes("QUIET CRAFT UNAVAILABLE"));
      assert.ok(visible(result.svg).includes(reason));
      assert.ok(description(result.svg).includes(reason), "the description says why");
      assert.doesNotMatch(result.svg, /<animate|<style/u);
      assert.equal(columns(result.svg).length, 0);
    }
  }
});

test("ambient moves only the bay light, inside the rail, and frame zero equals the still image", () => {
  for (const backend of ["smil", "css"]) for (const layout of ["wide", "compact"]) {
    const still = render(undefined, { layout });
    const moving = render(undefined, { motion: "ambient", backend, layout });
    assert.deepEqual([moving.counters.animatedElements, moving.counters.loopingGroups], [1, 1]);
    assert.equal(stripSceneMotion(moving.svg), still.svg);
    const document = parseSceneXml(moving.svg);
    const light = document.nodes.find(node => (node.attrs.id ?? "").endsWith("-element-bay-light"));
    assert.equal(light.attrs["aria-hidden"], "true");
    assert.ok(light.children.every(node => node.name !== "text"));
    assert.equal(light.children.filter(node => node.name === "path").length, layout === "compact" ? 2 : 1, "one light per row of bays");
    if (backend === "smil") {
      const animation = light.children.find(node => node.name === "animateTransform");
      const travel = Number(/;([\d.]+) 0$/u.exec(animation.attrs.values)[1]);
      assert.equal(24 + 44 + travel, (layout === "compact" ? 480 : 860) - 24, "the light stops at the end of the rail");
      assert.equal(animation.attrs.repeatDur, "45s");
    }
  }
});

test("maximum admitted text stays inside every plate, palette, layout and budget", () => {
  for (const pattern of ["measured words ", "W", "界", "✨"]) for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    const value = length => pattern.repeat(length).slice(0, length);
    const inputs = signatureInputs({ mutate(projection) {
      projection.rangeLabel = value(40);
      projection.privacyNote = value(240);
      projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
    } });
    const result = render(inputs, { theme, layout, motion: "ambient", backend: "smil" }), context = `${pattern}/${theme}/${layout}`;
    assert.ok(result.counters.bytes <= svg.MOTION_BUDGETS.map.bytes, context);
    const document = parseSceneXml(result.svg);
    const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
    assert.equal(width, layout === "compact" ? 480 : 860);
    assert.ok(height <= 1000, `${context}: height ${height}`);
    for (const node of document.nodes.filter(item => item.name === "tspan")) {
      const x = Number(node.attrs.x), right = x + Number(node.attrs.textLength), y = Number(node.attrs.y);
      assert.ok(x >= 24 && right <= width - 24 + 0.01, `${context}: ${sceneXmlText(node)} ${x}..${right}`);
      assert.ok(y >= 74 && y <= height - 30, `${context}: ${sceneXmlText(node)} y ${y}`);
    }
    assert.ok(visible(result.svg).includes(svg.sceneLensDescription(inputs.lens)));
    for (const text of Object.values(COVERAGE_WARNINGS)) assert.ok(visible(result.svg).includes(text), `${context}: ${text}`);
  }
});

test("the module uses no clock, randomness or colour literals", async () => {
  const source = await readFile(new URL("../../src/scenes/quiet-craft.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|performance\.now|new Date\(/u);
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
});
