import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { generateStaticFromSnapshot, generatedScenePaths, generatedSceneStillPaths, parseStaticConfig, renderStaticArtifacts } from "../dist/index.js";
import { computeLensProjectionHash } from "../../core/dist/lens-projection.js";
import { demoProjects } from "../../github/dist/index.js";
import { stripSceneMotion } from "../../svg/tests/scene-harness.mjs";
import { signatureInputs, signatureProjection } from "../../svg/tests/signature.fixture.mjs";

const HERO = { id: "profile-hero", layout: "hero-pair", slots: [{ scene: "constellation" }, { scene: "craft-ring" }, { scene: "quiet-craft", motion: "none" }] };
const raw = (extra = {}) => ({ version: 1, user: "scene-demo", cards: ["profile"], days: 7,
  projects: [{ repo: "scene-demo/atlas", label: "Atlas", lifecycle: "active" }],
  lens: { path: "lens.json" }, theme: "ember", motion: "ambient", outputDir: "output/dark",
  themes: [{ theme: "paper", outputDir: "output/light" }], compositions: [HERO], ...extra });
const configuration = extra => parseStaticConfig(raw(extra));
async function temporary(run, projection = signatureProjection) {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-compositions-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    await writeFile(path.join(root, "lens.json"), JSON.stringify(projection));
    execFileSync("git", ["-C", root, "add", "lens.json"]);
    await run(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}

test("a composition is written, hashed and listed with the scenes in every theme, with a still twin on request", async () => temporary(async root => {
  const { snapshot } = signatureInputs();
  const result = await generateStaticFromSnapshot({ root, config: configuration({ scenes: ["craft-ring"], reducedMotion: true }), snapshot });
  assert.deepEqual(generatedScenePaths(result), ["dark", "light"].flatMap(theme => ["craft-ring", "profile-hero"].map(id => `output/${theme}/scene-${id}.svg`)));
  assert.deepEqual(generatedSceneStillPaths(result), ["dark", "light"].flatMap(theme => ["craft-ring", "profile-hero"].map(id => `output/${theme}/scene-${id}.still.svg`)));
  for (const output of [result, ...result.variants]) {
    const bodies = {};
    for (const name of ["scene-profile-hero.svg", "scene-profile-hero.still.svg"]) {
      const artifact = output.manifest.artifacts.find(item => item.path === name), bytes = await readFile(path.join(output.outputDir, name));
      assert.equal(bytes.byteLength, artifact.bytes);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
      bodies[name] = bytes.toString();
    }
    assert.match(bodies["scene-profile-hero.svg"], /repeatDur="45s"/u);
    assert.doesNotMatch(bodies["scene-profile-hero.still.svg"], /<animate|<style/u);
    assert.equal(stripSceneMotion(bodies["scene-profile-hero.svg"]), bodies["scene-profile-hero.still.svg"]);
    assert.equal(bodies["scene-profile-hero.svg"].match(/<svg /gu).length, 4);
  }

  // Dropping the composition removes only the files the previous manifest claimed.
  const next = await generateStaticFromSnapshot({ root, config: configuration({ scenes: ["craft-ring"], compositions: [] }), snapshot });
  assert.deepEqual(generatedScenePaths(next), ["output/dark/scene-craft-ring.svg", "output/light/scene-craft-ring.svg"]);
  await assert.rejects(readFile(path.join(root, "output/dark/scene-profile-hero.svg")), { code: "ENOENT" });
}));

test("a config without compositions parses and generates exactly as before", () => {
  const plain = raw({ scenes: ["evidence-coverage"], lens: undefined });
  delete plain.compositions;
  const config = parseStaticConfig(plain);
  assert.deepEqual(config.compositions, []);
  const { snapshot } = signatureInputs(), older = { ...config };
  delete older.compositions;
  assert.deepEqual(Object.keys(renderStaticArtifacts(snapshot, config)).sort(), ["profile.svg", "scene-evidence-coverage.svg"]);
  assert.deepEqual(renderStaticArtifacts(snapshot, config), renderStaticArtifacts(snapshot, older), "a programmatic config may omit the field");
});

test("identity beacon in a slot uses the configured identity and project labels", () => {
  const slots = [{ scene: "identity-beacon" }, { scene: "chronograph" }, { scene: "quiet-craft" }];
  const beacon = { lens: undefined, compositions: [{ ...HERO, slots }] };
  assert.throws(() => configuration(beacon), /profile-hero: identity-beacon requires a static identity/u);
  const identity = { name: "Synthetic owner", tagline: "Public signals", focus: ["Atlas"] };
  const { snapshot } = signatureInputs();
  snapshot.projects = demoProjects("scene-demo", ["atlas"], new Map([["atlas", "active"]]), new Map(), new Date(snapshot.freshness.generatedAt));
  const image = renderStaticArtifacts(snapshot, configuration({ ...beacon, identity }))["scene-profile-hero.svg"];
  assert.match(image, /Synthetic owner/u);
  assert.match(image, /QUIET CRAFT UNAVAILABLE/u);
  const twice = [1, 2].map(index => ({ repo: `scene-demo/atlas-${index}`, label: "Atlas", lifecycle: "active" }));
  assert.throws(() => configuration({ ...beacon, identity, projects: twice }), /ambiguous|label/iu, "the same focus rule as the standalone beacon");
});

test("invalid compositions fail config validation, parsed or programmatic", () => {
  const change = value => ({ compositions: [{ ...HERO, ...value }] });
  const slot = value => change({ slots: [HERO.slots[0], HERO.slots[1], value] });
  for (const [extra, error] of [
    [slot({ scene: "no-such-scene" }), /composition profile-hero slot 3: unknown scene/u],
    [slot({ scene: "quiet-craft", pack: "orbital" }), /slot 3: unsupported pack for quiet-craft/u],
    [slot({ scene: "quiet-craft", motion: "subtle" }), /slot 3: unsupported motion for quiet-craft/u],
    [slot({ scene: "quiet-craft", motion: "wobble" }), /motion/u],
    [slot({ scene: "quiet-craft", theme: "paper" }), /theme/u],
    [change({ slots: HERO.slots.slice(0, 2) }), /needs exactly 3 slots/u],
    [change({ layout: "mosaic" }), /layout/u],
    [change({ id: "quiet-craft" }), /composition id is a registered scene/u],
    [change({ id: "../hero" }), /invalid composition id/u],
    [{ compositions: [HERO, HERO] }, /must not repeat an id: profile-hero/u],
    [{ compositions: new Array(9).fill(0).map((_, index) => ({ ...HERO, id: `hero-${index}` })) }, /compositions/u],
  ]) assert.throws(() => configuration(extra), error);
  const { snapshot } = signatureInputs();
  for (const [extra, error] of [
    [slot({ scene: "no-such-scene" }), /slot 3: unknown scene/u], [change({ id: "../hero" }), /invalid composition id/u],
    [{ compositions: {} }, /invalid static compositions list/u], [{ compositions: [null] }, /invalid static composition/u],
  ]) assert.throws(() => renderStaticArtifacts(snapshot, { ...configuration(), ...extra }), error);
});

test("a composition that could pass the looping limit is refused when the config is read", () => {
  const slots = ["constellation", "craft-ring", "signature", "quiet-craft"].map(scene => ({ scene }));
  const wall = extra => ({ compositions: [{ id: "wall", layout: "quad", slots }], ...extra });
  assert.throws(() => configuration(wall()), /composition wall: looping group budget exceeded \(its scenes can reach 7 of 6\)/u);
  assert.doesNotThrow(() => configuration(wall({ motion: "none" })));
  assert.doesNotThrow(() => configuration({ compositions: [{ id: "wall", layout: "quad", slots: [{ ...slots[0], motion: "none" }, ...slots.slice(1)] }] }));
});

test("a combined byte overrun stops generation before anything is written", async () => {
  const text = length => "&界".repeat(length / 2), projection = structuredClone(signatureProjection);
  projection.privacyNote = text(240);
  projection.narratives = [1, 2, 3].map(order => ({ order, title: text(80), body: text(280), limitation: text(200) }));
  projection.provenance.projectionHash = computeLensProjectionHash(projection);
  await temporary(async root => {
    const config = configuration({ compositions: [{ id: "wall", layout: "quad", slots: Array.from({ length: 4 }, () => ({ scene: "narrative" })) }] });
    await assert.rejects(generateStaticFromSnapshot({ root, config, snapshot: signatureInputs().snapshot }), /composition wall: byte budget exceeded \(\d+ of 122880\)/u);
    await assert.rejects(readFile(path.join(root, "output/dark/manifest.json")), { code: "ENOENT" });
  }, projection);
});
