import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import * as svg from "../dist/index.js";
import { SCENE_LOOPING_GROUPS } from "../dist/composition-document.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../dist/scene-svg.js";
import { assertWellFormedXml, SCENE_INJECTION, stripSceneMotion } from "./scene-harness.mjs";
import { sceneInputs } from "./scene.fixture.mjs";
import { demoContributions, demoProjects } from "../../github/dist/index.js";
import { calculateContributionMetrics } from "../../core/dist/index.js";
import { maximumSignatureProjection, signatureInputs } from "./signature.fixture.mjs";

const context = { theme: "ember", pack: "survey", motion: "none", backend: "smil", motionTarget: "github-readme", instanceNamespace: "test" };
const of = (layout, ...scenes) => ({ id: "profile-hero", layout, slots: scenes.map(scene => typeof scene === "string" ? { scene } : scene) });
const HERO = of("hero-pair", "constellation", "craft-ring", "quiet-craft");
const render = (composition = HERO, overrides = {}, inputs = signatureInputs()) => svg.renderComposition(composition, inputs, { ...context, ...overrides });
const slots = output => parseSceneXml(output).root.children.filter(node => node.name === "svg");
const text = (node, name) => sceneXmlText(node.children.find(child => child.name === name));

test("each slot is the scene engine's own output, moved into its cell", () => {
  const inputs = signatureInputs();
  const result = render(HERO, { motion: "ambient" }, inputs);
  const root = assertWellFormedXml(result.svg).root;
  assert.equal(root.attrs.role, "img");
  assert.equal(root.attrs.viewBox, `0 0 980 ${Math.ceil(Math.max(...result.slots.map(slot => slot.y + slot.height)))}`);
  assert.deepEqual([root.attrs.width, root.attrs.height], root.attrs.viewBox.split(" ").slice(2), "an <img> without a set size gets the real one");
  const nested = slots(result.svg);
  assert.equal(nested.length, 3);
  nested.forEach((node, index) => {
    const alone = svg.renderSceneDefinition(svg.getScene(HERO.slots[index].scene), inputs, {
      ...context, motion: "ambient", layout: index === 0 ? "wide" : "compact", instanceNamespace: `test-slot${index + 1}`, seed: "",
    }).svg;
    assert.equal(node.raw.slice(node.openEnd - node.start), alone.slice(parseSceneXml(alone).root.openEnd), "the drawing is untouched");
    assert.equal(node.attrs.viewBox, parseSceneXml(alone).root.attrs.viewBox);
    assert.equal(node.attrs["data-scene-seed"], parseSceneXml(alone).root.attrs["data-scene-seed"]);
    assert.equal(node.attrs.role, undefined, "only the outer image carries a role");
    const { x, y, width, height } = result.slots[index];
    assert.deepEqual([x, y, width, height].map(String), [node.attrs.x, node.attrs.y, node.attrs.width, node.attrs.height]);
    const [, , w, h] = node.attrs.viewBox.split(" ").map(Number);
    assert.ok(Math.abs(width / w - height / h) < 1e-3, "a slot is scaled, never stretched");
  });
});

test("every named layout keeps its slots inside the canvas and apart from each other", () => {
  assert.deepEqual([...svg.COMPOSITION_LAYOUTS], ["pair", "hero-pair", "quad", "stack", "column"]);
  for (const layout of svg.COMPOSITION_LAYOUTS) {
    const result = render(of(layout, ...["narrative", "delivery-loop", "signature", "quiet-craft"].slice(0, svg.compositionSlotCount(layout))));
    const [, , width, height] = parseSceneXml(result.svg).root.attrs.viewBox.split(" ").map(Number);
    assert.ok(Number.isInteger(height), `${layout} height ${height}`);
    result.slots.forEach((a, index) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height + 1e-6, `${layout} slot ${index + 1}`);
      for (const b of result.slots.slice(index + 1)) {
        assert.ok(a.x + a.width + 20 <= b.x || b.x + b.width + 20 <= a.x || a.y + a.height + 20 <= b.y + 1e-6 || b.y + b.height + 20 <= a.y + 1e-6, `${layout} slots overlap`);
      }
    });
  }
});

test("repeat renders are byte-identical and a changed input changes the output", () => {
  assert.deepEqual(render(), render());
  assert.notEqual(render().svg, render(HERO, {}, signatureInputs({ mutate(projection) { projection.rangeLabel = "Another range"; } })).svg);
});

test("frame zero of an animated composition is its still image, on both backends", () => {
  for (const backend of ["css", "smil"]) {
    const moving = render(HERO, { motion: "ambient", backend });
    assert.ok(moving.counters.animatedElements > 0 && moving.counters.loopingGroups > 0);
    assert.equal(stripSceneMotion(moving.svg), render(HERO, { backend }).svg);
    assert.equal(moving.inlineStyles, backend === "css");
    assert.equal(moving.reducedMotion, backend === "css" ? "css-media-query" : "none-twin-required");
  }
  const still = render();
  assert.deepEqual([still.counters.animatedElements, still.counters.loopingGroups, still.reducedMotion, still.inlineStyles], [0, 0, "not-needed", false]);
});

test("the same scene in two slots shares no id, class or keyframe, and references stay in their slot", () => {
  for (const backend of ["css", "smil"]) for (const scene of ["craft-ring", "constellation"]) {
    const result = render(of("pair", scene, scene), { motion: "ambient", backend });
    const names = slots(result.svg).map((node, index) => {
      const found = new Set([...node.raw.matchAll(/\b(?:id|class)="([^"]*)"|@keyframes\s+([\w-]+)/gu)].flatMap(match => (match[1] ?? match[2]).split(/\s+/u)));
      assert.ok(found.size > 0);
      for (const name of found) assert.ok(name.includes(`-test-slot${index + 1}-`), name);
      for (const [, reference] of node.raw.matchAll(/url\(#([^)]+)\)/gu)) assert.ok(found.has(reference), reference);
      return found;
    });
    for (const name of names[0]) assert.ok(!names[1].has(name), name);
  }
});

test("the title names every slot, the description carries every reading, and each frame keeps its stamp", () => {
  const result = render();
  const { root } = parseSceneXml(result.svg);
  assert.equal(text(root, "title"), "Composition: Project constellation · Craft ring · Quiet craft");
  assert.equal(root.attrs["aria-label"], text(root, "title"));
  const nested = slots(result.svg), description = text(root, "desc");
  let cursor = -1;
  nested.forEach((node, index) => {
    const next = description.indexOf(`Slot ${index + 1} of 3, ${text(node, "title")}. ${text(node, "desc")}`);
    assert.ok(next > cursor, `slot ${index + 1}`);
    cursor = next;
    assert.match(sceneVisibleText(node), /DERIVED SIGNATURE[\s\S]*not a productivity score/u);
  });
});

test("an unavailable slot shows its own unavailable plate and keeps every cell in place", () => {
  const mixed = of("quad", "craft-ring", { scene: "chronograph", motion: "none" }, "activity-terrain", "quiet-craft");
  const ready = render(mixed), missing = render(mixed, { motion: "ambient" }, sceneInputs());
  assert.deepEqual(ready.slots.map(slot => slot.unavailable), [false, false, false, false]);
  assert.deepEqual(missing.slots.map(slot => slot.unavailable), [true, false, false, true]);
  assert.deepEqual(missing.slots.map(({ scene, x, width }) => [scene, x, width]), ready.slots.map(({ scene, x, width }) => [scene, x, width]));
  assert.ok(missing.slots[0].y === missing.slots[1].y && missing.slots[2].y === missing.slots[3].y && missing.slots[2].y > missing.slots[0].y);
  for (const index of [0, 3]) {
    const plate = slots(missing.svg)[index];
    assert.match(sceneVisibleText(plate), /UNAVAILABLE/u);
    assert.doesNotMatch(plate.raw, /<animate|<style/u);
  }

  const nothing = render(HERO, { motion: "ambient" }, sceneInputs());
  assert.ok(nothing.slots.every(slot => slot.unavailable));
  assert.equal(nothing.counters.animatedElements, 0);
  assert.equal(sceneVisibleText(parseSceneXml(nothing.svg).root).match(/UNAVAILABLE/gu).length, 3);
  assert.match(text(parseSceneXml(nothing.svg).root, "desc"), /Slot 1 of 3[\s\S]*unavailable[\s\S]*Slot 3 of 3[\s\S]*unavailable/iu);
});

test("a stale projection keeps the strip in every Lens slot and stays still", () => {
  const stale = render(HERO, { motion: "ambient" }, signatureInputs({ ageDays: 55 }));
  assert.equal(stale.counters.animatedElements, 0);
  for (const node of slots(stale.svg)) assert.ok(sceneVisibleText(node).includes("STALE PROJECTION · 55 days."));
});

test("slot overrides change only their slot", () => {
  const result = render(of("pair", { scene: "craft-ring", motion: "none" }, "quiet-craft"), { motion: "ambient" });
  const [still, moving] = slots(result.svg);
  assert.doesNotMatch(still.raw, /<animate/u);
  assert.match(moving.raw, /<animate/u);
  const packed = render(of("pair", { scene: "reactor", pack: "orbital" }, "chronograph"));
  assert.equal(packed.slots.length, 2);
});

test("the combined budget is summed over slots and overruns fail by name, dropping nothing", () => {
  const four = of("quad", "constellation", "craft-ring", "signature", "quiet-craft");
  // Refused whatever today's data is: fresh, stale and missing projections all give the same answer.
  for (const inputs of [signatureInputs(), signatureInputs({ ageDays: 55 }), signatureInputs({ ageDays: 91 }), sceneInputs()]) {
    assert.throws(() => render(four, { motion: "ambient" }, inputs), /^Error: composition profile-hero: looping group budget exceeded \(its scenes can reach 7 of 6\); set a slot's motion to none$/u);
  }
  assert.doesNotThrow(() => render(four));
  const fits = render({ ...four, slots: [{ scene: "constellation", motion: "none" }, ...four.slots.slice(1)] }, { motion: "ambient" });
  assert.equal(fits.counters.loopingGroups, 5);
  assert.equal(fits.counters.bytes, new TextEncoder().encode(fits.svg).length);
  assert.equal(fits.counters.animatedElements, four.slots.slice(1).reduce((total, { scene }) => total +
    svg.renderSceneDefinition(svg.getScene(scene), signatureInputs(), { ...context, motion: "ambient", layout: "compact", seed: "" }).counters.animatedElements, 0));

  // Text that takes many bytes keeps each scene inside its own budget while four of them overrun the shared one.
  const heavy = signatureInputs({ mutate(projection) {
    maximumSignatureProjection(projection);
    projection.privacyNote = "&界".repeat(120);
    projection.narratives = [1, 2, 3].map(order => ({ order, title: "&界".repeat(40), body: "&界".repeat(140), limitation: "&界".repeat(100) }));
  } });
  assert.ok(render(of("pair", "narrative", "narrative"), {}, heavy).counters.bytes < svg.SCENE_MOTION_BUDGET.bytes);
  assert.throws(() => render(of("quad", "narrative", "narrative", "narrative", "narrative"), {}, heavy), /^Error: composition profile-hero: byte budget exceeded \(\d+ of 122880\)$/u);
});

test("the looping limits are exactly what each scene reaches, and count every loop its source names", async () => {
  const names = ["one", "two", "three", "four"], full = sceneInputs(), now = new Date(full.snapshot.freshness.generatedAt);
  const contributions = demoContributions("scene-demo", 365, now);
  full.snapshot.contributions = contributions;
  full.snapshot.metrics = calculateContributionMetrics(contributions.days, { commits: contributions.commits, issues: contributions.issues,
    pullRequests: contributions.pullRequests, reviews: contributions.reviews, days: 365, asOf: "2026-01-07" });
  full.snapshot.projects = demoProjects("scene-demo", names, new Map(names.map(name => [name, "active"])), new Map(names.map(name => [name, "ci.yml"])), now);
  assert.deepEqual(full.snapshot.projects.projects.map(({ ci }) => ci.state), ["passing", "pending", "stale", "failing"]);
  full.identity = svg.createIdentityConfig({ name: "Ada", focus: ["one", "two"] });

  const directory = new URL("../src/scenes/", import.meta.url);
  assert.deepEqual(Object.keys(SCENE_LOOPING_GROUPS).sort(), svg.listScenes().map(({ id }) => id));
  assert.equal((await readdir(directory)).filter(name => name.endsWith(".ts")).length, svg.listScenes().length);
  for (const scene of svg.listScenes()) {
    const limits = SCENE_LOOPING_GROUPS[scene.id];
    for (const motion of ["none", "subtle", "ambient", "cinematic"]) {
      const counts = scene.supportedMotion.includes(motion) ? [full, signatureInputs()].flatMap(inputs => ["wide", "compact"].flatMap(layout => ["css", "smil"].map(backend =>
        svg.renderSceneDefinition(scene, inputs, { ...context, motion, layout, backend, seed: "" }).counters.loopingGroups))) : [0];
      assert.equal(Math.max(...counts), limits[motion] ?? 0, `${scene.id}/${motion}`);
    }
    const source = await readFile(new URL(`${scene.id}.ts`, directory), "utf8");
    const named = new Set([...source.matchAll(/loopGroup: ["']([\w-]+)["']/gu)].map(match => match[1]));
    if (scene.id === "chronograph") for (const [, name] of /RING_GROUPS = \[([^\]]+)\]/u.exec(source)[1].matchAll(/["']([\w-]+)["']/gu)) named.add(name);
    assert.equal(Math.max(limits.ambient, limits.cinematic), named.size, `${scene.id}: every loop group in its source is counted`);
  }
});

test("invalid compositions fail with an error that names the slot", () => {
  const cases = [
    [{ ...HERO, id: "Hero" }, /invalid composition id/u],
    [{ ...HERO, id: "craft-ring" }, /composition id is a registered scene: craft-ring/u],
    [{ ...HERO, layout: "toString" }, /unknown composition layout/u],
    [of("pair", "craft-ring"), /needs exactly 2 slots for layout pair/u],
    [{ ...HERO, slots: new Array(3) }, /slot 1: a scene is required/u],
    [of("pair", "craft-ring", "no-such-scene"), /slot 2: unknown scene/u],
    [of("pair", "craft-ring", { scene: "quiet-craft", pack: "orbital" }), /slot 2: unsupported pack for quiet-craft/u],
    [of("pair", { scene: "craft-ring", motion: "subtle" }, "quiet-craft"), /slot 1: unsupported motion for craft-ring/u],
    [of("pair", { scene: "craft-ring", motion: "wobble" }, "quiet-craft"), /slot 1: unsupported motion for craft-ring/u],
  ];
  for (const [composition, error] of cases) assert.throws(() => render(composition), error);
});

test("hostile text in a slot stays text in the composed document", () => {
  const inputs = sceneInputs();
  inputs.snapshot.profile.name = SCENE_INJECTION;
  inputs.snapshot.profile.login = SCENE_INJECTION;
  const document = assertWellFormedXml(render(of("stack", "evidence-coverage", "nebula"), { motion: "ambient" }, inputs).svg);
  for (const node of document.nodes) {
    assert.ok(!["script", "foreignObject", "image", "img"].includes(node.name));
    for (const name of Object.keys(node.attrs)) assert.doesNotMatch(name, /^on/iu);
  }
});

test("the module uses no clock, randomness or colour literals", async () => {
  const source = await readFile(new URL("../src/composition.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Date\.now|Math\.random|crypto\.randomUUID|performance\.now|new Date\(|#[0-9a-fA-F]{3,8}\b|rgba?\(/u);
});
