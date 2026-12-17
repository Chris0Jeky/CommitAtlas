import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { generateStaticFromSnapshot, generatedScenePaths, parseStaticConfig } from "../dist/index.js";
import { signatureInputs, signatureProjection } from "../../svg/tests/signature.fixture.mjs";

async function temporary(run) {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-craft-ring-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    await writeFile(path.join(root, "lens.json"), JSON.stringify(signatureProjection));
    execFileSync("git", ["-C", root, "add", "lens.json"]);
    await run(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}
function configuration(extra = {}) {
  return parseStaticConfig({ version: 1, user: "scene-demo", cards: ["profile"], days: 7,
    projects: [{ repo: "scene-demo/atlas", label: "Atlas", lifecycle: "active" }],
    scenes: ["craft-ring"], lens: { path: "lens.json" }, theme: "ember", outputDir: "output/dark",
    themes: [{ theme: "paper", outputDir: "output/light" }], ...extra });
}

for (const motion of ["none", "ambient"]) test(`static craft ring ${motion} writes paired hashed artifacts`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion }), snapshot: signatureInputs().snapshot });
  assert.deepEqual(generatedScenePaths(result), ["output/dark/scene-craft-ring.svg", "output/light/scene-craft-ring.svg"]);
  const hashes = [];
  for (const output of [result, ...result.variants]) {
    const artifact = output.manifest.artifacts.find(item => item.path === "scene-craft-ring.svg");
    assert.ok(artifact);
    const bytes = await readFile(path.join(output.outputDir, artifact.path));
    const body = bytes.toString();
    assert.equal(bytes.byteLength, artifact.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
    assert.match(body, /Craft ring/u);
    assert.match(body, /DERIVED SIGNATURE · share of classified commits · coverage 100% · Synthetic showcase · no personal GitHub data/u);
    assert.match(body, /building · feat/u);
    assert.match(body, /0\.171/u);
    assert.match(body, /optimising · perf/u);
    assert.match(body, /EMPTY/u);
    assert.match(body, /Synthetic showcase data; these statistics do not describe a person/u);
    if (motion === "ambient") assert.match(body, /repeatDur="45s"/u);
    else assert.doesNotMatch(body, /<style|<animate/u);
    hashes.push(artifact.sha256);
  }
  assert.notEqual(hashes[0], hashes[1]);
}));

for (const ageDays of [55, 91]) test(`static craft ring preserves ${ageDays}-day projection disclosure in both themes`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs({ ageDays }).snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-craft-ring.svg"), "utf8");
    assert.match(image, new RegExp(`${ageDays} days`, "u"));
    assert.doesNotMatch(image, /<animate|<style/u);
    if (ageDays === 55) assert.match(image, /STALE PROJECTION/u);
    else {
      assert.match(image, /EXPIRED PROJECTION · 91 days/u);
      assert.match(image, /CRAFT RING UNAVAILABLE/u);
      assert.doesNotMatch(image, /building · feat|0\.171|EMPTY/u);
    }
  }
}));

test("static craft ring without a lens produces the explicit unavailable composition", async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ lens: undefined }), snapshot: signatureInputs().snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-craft-ring.svg"), "utf8");
    assert.match(image, /CRAFT RING UNAVAILABLE/u);
    assert.match(image, /UNAVAILABLE/u);
    assert.doesNotMatch(image, /<animate|<style|building · feat|0\.171/u);
  }
}));
