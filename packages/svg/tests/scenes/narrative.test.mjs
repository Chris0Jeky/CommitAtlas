import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../../dist/index.js";
import { COVERAGE_WARNINGS } from "../../../core/dist/lens-projection.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../../dist/scene-svg.js";
import { sceneSentence, sceneTextBlock, sceneTextWidth, wrapSceneText } from "../../dist/scene-text.js";
import { assertSceneContract, stripSceneMotion } from "../scene-harness.mjs";
import { sceneContext, sceneInputs } from "../scene.fixture.mjs";
import { signatureInputs, signatureProjection } from "../signature.fixture.mjs";

const NOTE = "… marks text shortened to fit. The image description carries it in full.";
const definition = () => {
  const scene = svg.getScene("narrative");
  assert.ok(scene, "narrative scene is registered");
  return scene;
};
const render = (inputs = signatureInputs(), overrides = {}) =>
  svg.renderSceneDefinition(definition(), inputs, { ...sceneContext, ...overrides });
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).root.children.find(node => node.name === "desc"));
const wrapper = (document, target) => document.nodes.find(node => node.name === "g" && (node.attrs.id ?? "").endsWith(`-element-${target}`));
const containsText = node => node.name === "text" || (node.children ?? []).some(containsText);
/** Painted text elements, each with its rows joined back into the supplied string. */
const paintedBlocks = output => parseSceneXml(output).nodes.filter(node => node.name === "text").map(sceneXmlText);

function fill(pattern) {
  const value = length => pattern.repeat(length).slice(0, length);
  return projection => {
    projection.rangeLabel = value(40);
    projection.privacyNote = value(240);
    projection.coverage.warnings = Object.entries(COVERAGE_WARNINGS).map(([code, displayText]) => ({ code, displayText }));
    projection.narratives = [1, 2, 3].map(order => ({ order, title: value(80), body: value(280), limitation: value(200) }));
  };
}
function assertInsidePlate(output, context, limit = 1000) {
  const document = parseSceneXml(output);
  const [, , width, height] = document.root.attrs.viewBox.split(" ").map(Number);
  assert.ok(height <= limit, `${context}: height ${height}`);
  let rows = 0;
  for (const node of document.nodes.filter(item => item.name === "tspan")) {
    const x = Number(node.attrs.x), right = x + Number(node.attrs.textLength), y = Number(node.attrs.y);
    assert.ok(Number.isFinite(right) && x >= 24 && right <= width - 24 + 0.01, `${context}: horizontal ${x}..${right} ${sceneXmlText(node)}`);
    assert.ok(y >= 74 && y <= height - 30, `${context}: vertical ${y} of ${height}`);
    rows += 1;
  }
  assert.ok(rows > 0, `${context}: no wrapped rows`);
  return { width, height };
}

test("narrative is a signature-family lens scene with instrument budgets, survey pack, and none/ambient", () => {
  const scene = definition();
  assert.equal(scene.family, "signature");
  assert.equal(scene.budget, "instrument");
  assert.deepEqual(scene.supportedPacks, ["survey"]);
  assert.deepEqual(scene.supportedMotion, ["none", "ambient"]);
});

test("narrative passes the shared scene contracts on the vendored C0 fixture", () => {
  assertSceneContract(definition(), {
    ready: {
      inputs: signatureInputs(),
      textFields: [
        "lens.rangeLabel", "lens.privacyNote", "lens.coverage.warnings.0.displayText",
        ...[0, 1, 2].flatMap(index => ["title", "body", "limitation"].map(field => `lens.narratives.${index}.${field}`)),
      ],
      readings: [
        "DERIVED SIGNATURE", "Developer Lens", "not a productivity score", "3 derived statements",
        ...signatureProjection.narratives.flatMap(item => [`Statement ${item.order}: ${item.title} ${item.body} Limitation: ${item.limitation}`]),
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
      ],
      visibleReadings: [
        "DERIVED SIGNATURE · Developer Lens · coverage 100% · Synthetic showcase · no personal GitHub data",
        ...signatureProjection.narratives.flatMap(item => [`STATEMENT ${item.order}`, item.title, item.body, `LIMITATION · ${item.limitation}`]),
        "Coverage: 2 complete, 0 partial, 0 unavailable, 2 total. Coverage 100%.",
      ],
      encodings: ["Underlines are decorative and carry no reading", "Historical projections stay still"],
    },
    changed: { inputs: signatureInputs({ mutate(projection) { projection.narratives[2].limitation = "Another limitation."; } }) },
    unavailable: { inputs: sceneInputs() },
  });
});

test("every statement prints in supplied order with its own limitation and derived label", () => {
  for (const layout of ["wide", "compact"]) {
    const blocks = paintedBlocks(render(undefined, { layout }).svg);
    let cursor = -1;
    for (const item of signatureProjection.narratives) {
      for (const expected of [`STATEMENT ${item.order}`, "DERIVED", item.title, item.body, `LIMITATION · ${item.limitation}`]) {
        const next = blocks.indexOf(expected, cursor + 1);
        assert.ok(next > cursor, `${layout}: ${expected} is missing or out of order`);
        cursor = next;
      }
    }
    assert.equal(blocks.filter(block => block === "DERIVED").length, 3);
  }
});

test("one, two and gapped statement orders print exactly what was supplied", () => {
  for (const orders of [[1], [2], [1, 3], [2, 3]]) {
    const inputs = signatureInputs({ mutate(projection) { projection.narratives = projection.narratives.filter(item => orders.includes(item.order)); } });
    const result = render(inputs, { motion: "ambient", backend: "smil" });
    assert.equal(result.unavailable, false);
    assert.deepEqual(paintedBlocks(result.svg).filter(block => block.startsWith("STATEMENT ")), orders.map(order => `STATEMENT ${order}`));
    assert.equal(result.counters.animatedElements, orders.length);
    assert.ok(description(result.svg).includes(orders.length === 1 ? "1 derived statement in" : `${orders.length} derived statements in`));
  }
});

test("zero narratives, a missing lens and incomplete statements are unavailable, never an empty plate", () => {
  const zero = render(signatureInputs({ mutate(projection) { projection.narratives = []; } }), { motion: "ambient" });
  assert.equal(zero.unavailable, true);
  assert.ok(visible(zero.svg).includes("NARRATIVE UNAVAILABLE"));
  assert.ok(visible(zero.svg).includes("The projection supplies no narrative statements."));
  assert.ok(description(zero.svg).includes("The projection supplies no narrative statements."));
  assert.doesNotMatch(zero.svg, /<animate|<style|STATEMENT|LIMITATION/u);

  const inputs = signatureInputs();
  for (const [field, value] of [["limitation", " "], ["limitation", undefined], ["title", ""], ["body", 7], ["order", 1.5]]) {
    const lens = structuredClone(inputs.lens);
    lens.narratives[1][field] = value;
    const model = definition().buildModel({ snapshot: inputs.snapshot, lens });
    assert.equal(model.state, "unavailable", `${field}=${value}`);
    assert.match(model.reason, /missing its text or its limitation/u);
  }
  const four = structuredClone(inputs.lens);
  four.narratives.push({ ...four.narratives[0] });
  assert.equal(definition().buildModel({ snapshot: inputs.snapshot, lens: four }).state, "unavailable");

  const legacy = render(sceneInputs({ lens: svg.createPublicDemoLensContext({
    dataClass: "C0", scope: "public-demo", coverage: { complete: 1, partial: 0, unavailable: 0, total: 1, warnings: [] }, privacyNote: "Synthetic data.",
  }) }), { motion: "ambient" });
  for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const state of [legacy, render({ snapshot: inputs.snapshot }, { theme, layout, motion: "ambient" }), render(signatureInputs({ ageDays: 91 }), { theme, layout, motion: "ambient" })]) {
      assert.equal(state.unavailable, true);
      assert.ok(visible(state.svg).includes("NARRATIVE UNAVAILABLE"));
      assert.doesNotMatch(state.svg, /<animate|<style|STATEMENT/u);
      assertInsidePlate(state.svg, `${theme}/${layout} unavailable`, 400);
    }
  }
});

test("over-length fields are refused by the reader and clamped with an ellipsis at the renderer boundary", () => {
  const limits = { title: 80, body: 280, limitation: 200 };
  for (const [field, limit] of Object.entries(limits)) {
    assert.throws(() => signatureInputs({ mutate(projection) { projection.narratives[0][field] = "a".repeat(limit + 1); } }), /LENS_INVALID_PROJECTION/u, field);
    const inputs = signatureInputs(), lens = structuredClone(inputs.lens);
    lens.narratives[0][field] = "a".repeat(limit + 1);
    const model = definition().buildModel({ snapshot: inputs.snapshot, lens });
    assert.equal(model.statements[0][field], `${"a".repeat(limit - 1)}…`);
    lens.narratives[0][field] = "a".repeat(limit);
    assert.equal(definition().buildModel({ snapshot: inputs.snapshot, lens }).statements[0][field], "a".repeat(limit), "the bound itself is not shortened");
  }
});

test("the longest admitted Latin statements print whole; wider scripts shorten visibly and stay whole in the description", () => {
  const sizes = [];
  for (const pattern of ["measured words ", "W", "界", "✨", "a&"]) for (const theme of Object.keys(svg.themes)) for (const layout of ["wide", "compact"]) {
    for (const motion of ["none", "ambient"]) for (const backend of ["css", "smil"]) {
      const context = `${pattern}/${theme}/${layout}/${motion}/${backend}`;
      const inputs = signatureInputs({ mutate: fill(pattern) });
      const result = render(inputs, { theme, layout, motion, backend });
      assert.equal(result.unavailable, false, context);
      assert.ok(result.counters.bytes < svg.MOTION_BUDGETS.instrument.bytes, `${context}: bytes ${result.counters.bytes}`);
      assert.ok(result.counters.loopingGroups <= svg.MOTION_BUDGETS.instrument.loopingGroups, context);
      assert.equal(assertInsidePlate(result.svg, context).width, layout === "compact" ? 480 : 860);
      const desc = description(result.svg), blocks = paintedBlocks(result.svg);
      assert.ok(desc.length <= 4000, `${context}: description ${desc.length}`);
      assert.ok(blocks.includes(svg.sceneLensDescription(inputs.lens)), `${context}: common context is never shortened`);
      for (const item of inputs.lens.narratives) assert.ok(desc.includes(item.limitation) && desc.includes(item.body) && desc.includes(item.title), `${context}: description`);
      const whole = inputs.lens.narratives.every(item => [item.title.trim(), item.body.trim(), `LIMITATION · ${item.limitation.trim()}`]
        .every(text => blocks.filter(block => block === text).length === 3));
      // The note appears exactly when something painted was shortened.
      assert.equal(blocks.includes(NOTE), !whole, `${context}: shortened-text note`);
      if (["measured words ", "W", "a&"].includes(pattern)) assert.equal(whole, true, `${context}: Latin text is printed whole`);
      const document = parseSceneXml(result.svg);
      const prose = document.nodes.filter(node => node.name === "text" && /^(?:LIMITATION · )?/u.test(sceneXmlText(node)) &&
        inputs.lens.narratives.some(item => [item.title, item.body, item.limitation].some(text => sceneXmlText(node).includes([...text].slice(0, 20).join("")))) &&
        !sceneXmlText(node).startsWith("Coverage:") && !sceneXmlText(node).startsWith("DERIVED SIGNATURE ·") && !sceneXmlText(node).startsWith("SYNTHETIC SHOWCASE"));
      assert.equal(prose.length, 9, `${context}: title, body and limitation of three statements`);
      sizes.push(...prose.map(node => Number(node.attrs["font-size"])));
    }
  }
  assert.ok(Math.min(...sizes) >= 9.5, `statement text fell to ${Math.min(...sizes)}px`);
});

test("ambient plots only the decorative underlines and frame zero equals the still image", () => {
  const none = render();
  assert.doesNotMatch(none.svg, /<animate|<style/u);
  for (const backend of ["smil", "css"]) for (const layout of ["wide", "compact"]) {
    const still = render(undefined, { layout });
    const moving = render(undefined, { motion: "ambient", backend, layout });
    assert.equal(moving.counters.animatedElements, 3);
    assert.equal(moving.counters.loopingGroups, 1);
    assert.equal(stripSceneMotion(moving.svg), still.svg, `${backend}/${layout} frame zero`);
    const document = parseSceneXml(moving.svg);
    for (let index = 0; index < 3; index += 1) {
      const underline = wrapper(document, `underline${index}`);
      assert.ok(underline);
      assert.equal(underline.attrs["aria-hidden"], "true");
      assert.equal(containsText(underline), false);
      const path = underline.children.find(node => node.name === "path");
      const [, x0, top, y, x1, end] = /^M([\d.]+) ([\d.]+)V([\d.]+)H([\d.]+)V([\d.]+)$/u.exec(path.attrs.d).map(Number);
      const length = (y - top) + (x1 - x0) + (y - end);
      assert.equal(path.attrs["stroke-dasharray"], `${length} ${length}`, "dash covers the whole path, so frame zero is fully drawn");
      if (backend === "smil") {
        const animation = underline.children.find(node => node.name === "animate");
        assert.equal(animation.attrs.attributeName, "stroke-dashoffset");
        assert.equal(animation.attrs.begin, ["0s", "1.4s", "2.8s"][index]);
        assert.equal(animation.attrs.repeatDur, ["45s", "43.6s", "42.2s"][index], "README loops end inside 45s");
      }
    }
    assert.equal(document.nodes.filter(node => /^animate/u.test(node.name)).length, backend === "smil" ? 3 : 0, "nothing else moves");
  }
});

test("a card near its byte budget lays out the same moving and still", () => {
  let shortened = 0;
  for (const pattern of ["&", '"', "a&", "界&"]) for (let length = 150; length <= 220; length += 10) for (const layout of ["wide", "compact"]) {
    const inputs = signatureInputs({ mutate(projection) {
      fill(pattern)(projection);
      for (const item of projection.narratives) for (const field of ["title", "body", "limitation"]) item[field] = item[field].slice(0, length);
    } });
    let still;
    // Statements that are almost all markup characters exceed the budget outright, in either profile.
    try { still = render(inputs, { layout }).svg; } catch (error) { assert.match(error.message, /byte budget exceeded/u); continue; }
    if (paintedBlocks(still).includes(NOTE)) shortened += 1;
    for (const backend of ["css", "smil"]) {
      let moving;
      try { moving = render(inputs, { layout, motion: "ambient", backend }).svg; } catch (error) { assert.match(error.message, /byte budget exceeded/u); continue; }
      assert.equal(stripSceneMotion(moving), still, `${pattern} x ${length}/${layout}/${backend}`);
    }
  }
  assert.ok(shortened > 0, "the sweep reaches cards shortened for bytes");
});

test("a stale projection keeps its strip and wording and stays still", () => {
  for (const layout of ["wide", "compact"]) for (const mutate of [undefined, fill("界")]) {
    const inputs = signatureInputs({ ageDays: 55, mutate });
    const stale = render(inputs, { motion: "ambient", backend: "smil", layout });
    assert.equal(stale.svg, render(inputs, { layout }).svg);
    assert.equal(stale.counters.animatedElements, 0);
    assert.ok(visible(stale.svg).includes("STALE PROJECTION · 55 days."));
    assert.ok(visible(stale.svg).includes("LAST DERIVED COVERAGE"));
    assert.ok(description(stale.svg).includes("STALE PROJECTION · 55 days."));
    const [x, y, width, height] = parseSceneXml(stale.svg).root.attrs.viewBox.split(" ").map(Number);
    assert.deepEqual([x, y, width], [0, -28, layout === "compact" ? 480 : 860]);
    assert.ok(height <= 1028);
    assert.doesNotMatch(stale.svg, /<animate|<style/u);
  }
});

test("markup in title, body and limitation renders as text", () => {
  const inputs = signatureInputs({ mutate(projection) {
    Object.assign(projection.narratives[0], { title: 'Title <&> "quoted"', body: "Body <b>bold & 'single'", limitation: "Limit <script>x &amp;" });
  } });
  const result = render(inputs), blocks = paintedBlocks(result.svg);
  for (const text of ['Title <&> "quoted"', "Body <b>bold & 'single'", "LIMITATION · Limit <script>x &amp;"]) assert.ok(blocks.includes(text), text);
  assert.ok(description(result.svg).includes('Statement 1: Title <&> "quoted". Body <b>bold & \'single\'. Limitation: Limit <script>x &amp;.'));
  assert.doesNotMatch(result.svg, /<script|<b>|<foreignObject|<image/iu);
});

test("wrapped scene text keeps every character until a row limit, and an ellipsis stays inside its column", () => {
  const source = "Observed intervals describe  recorded events, 界界界 and ✨ marks alike.";
  for (const width of [60, 95, 140, 400]) for (const sans of [true, false]) {
    const rows = wrapSceneText(source, width, 11, sans);
    assert.equal(rows.join(""), source);
    for (const row of rows) assert.ok(sceneTextWidth(row, 11, sans) <= width);
    const style = { size: 11, lineHeight: 14, ink: "currentColor", sans };
    const whole = sceneTextBlock(source, 0, 0, width, style);
    assert.deepEqual([whole.rows, whole.clipped, whole.bottom], [rows.length, false, (rows.length - 1) * 14]);
    if (rows.length < 2) continue;
    const short = sceneTextBlock(source, 0, 0, width, { ...style, maxRows: rows.length - 1 });
    assert.deepEqual([short.rows, short.clipped], [rows.length - 1, true]);
    const lengths = [...short.svg.matchAll(/textLength="([\d.]+)"/gu)].map(match => Number(match[1]));
    assert.ok(lengths.every(length => length <= width));
    assert.match(short.svg, /…<\/tspan><\/text>$/u);
    assert.equal((short.svg.match(/…/gu) ?? []).length, 1);
  }
  assert.throws(() => wrapSceneText("W", 2, 11), /too narrow/u);
});

test("rows never split a combining mark, a skin tone, a joined emoji or a flag", () => {
  for (const cluster of ["e\u0301", "\u{1F44D}\u{1F3FD}", "\u{1F469}\u200D\u{1F4BB}", "\u{1F3F3}\uFE0F\u200D\u{1F308}", "\u{1F1EE}\u{1F1F9}", "स्"]) {
    const source = cluster.repeat(30);
    for (const width of [40, 61, 95]) {
      const rows = wrapSceneText(source, width, 11, true);
      assert.ok(rows.length > 1);
      assert.equal(rows.join(""), source);
      for (const row of rows) assert.equal(row, cluster.repeat(row.length / cluster.length), `${JSON.stringify(cluster)} at ${width}`);
      const short = sceneXmlText(parseSceneXml(`<svg>${sceneTextBlock(source, 0, 0, width, { size: 11, lineHeight: 14, ink: "currentColor", sans: true, maxRows: 1 }).svg}</svg>`).root);
      assert.equal(short, `${cluster.repeat((short.length - 1) / cluster.length)}…`);
    }
  }
  assert.equal(sceneTextWidth("e\u0301", 10, true), sceneTextWidth("e", 10, true), "a combining mark adds no width");
});

test("the description closes every field as its own sentence", () => {
  assert.deepEqual(["Done", "Done.", "Done?", "Done…", "完了。"].map(sceneSentence), ["Done.", "Done.", "Done?", "Done…", "完了。"]);
  const inputs = signatureInputs({ mutate(projection) { Object.assign(projection.narratives[0], { title: "Steady upkeep", body: "Tests came first", limitation: "One window" }); } });
  assert.ok(description(render(inputs).svg).includes("Statement 1: Steady upkeep. Tests came first. Limitation: One window. Statement 2:"));
});

test("the module uses no clock, randomness or colour literals", async () => {
  for (const file of ["scenes/narrative.ts", "scene-text.ts"]) {
    const source = await readFile(new URL(`../../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|performance\.now|new Date\(/u);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u);
  }
});
