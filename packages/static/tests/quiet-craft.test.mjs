import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { generateStaticFromSnapshot, generatedScenePaths, parseStaticConfig } from "../dist/index.js";
import { computeLensProjectionHash } from "../../core/dist/lens-projection.js";
import { signatureInputs, signatureProjection } from "../../svg/tests/signature.fixture.mjs";

async function temporary(run, projection = signatureProjection) {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-quiet-craft-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    await writeFile(path.join(root, "lens.json"), JSON.stringify(projection));
    execFileSync("git", ["-C", root, "add", "lens.json"]);
    await run(root);
  } finally { await rm(root, { recursive: true, force: true }); }
}
function configuration(extra = {}) {
  return parseStaticConfig({ version: 1, user: "scene-demo", cards: ["profile"], days: 7,
    projects: [{ repo: "scene-demo/atlas", label: "Atlas", lifecycle: "active" }],
    scenes: ["quiet-craft"], lens: { path: "lens.json" }, theme: "ember", outputDir: "output/dark",
    themes: [{ theme: "paper", outputDir: "output/light" }], ...extra });
}

for (const motion of ["none", "ambient"]) test(`static quiet craft ${motion} writes paired hashed artifacts`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion }), snapshot: signatureInputs().snapshot });
  assert.deepEqual(generatedScenePaths(result), ["output/dark/scene-quiet-craft.svg", "output/light/scene-quiet-craft.svg"]);
  const hashes = [];
  for (const output of [result, ...result.variants]) {
    const artifact = output.manifest.artifacts.find(item => item.path === "scene-quiet-craft.svg");
    assert.ok(artifact);
    const bytes = await readFile(path.join(output.outputDir, artifact.path));
    const body = bytes.toString();
    assert.equal(bytes.byteLength, artifact.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
    assert.match(body, /DERIVED SIGNATURE · not a productivity score · coverage 100%/u);
    for (const key of ["test", "docs", "refactor", "chore"]) {
      const { share } = signatureProjection.themes.find(item => item.key === key);
      assert.ok(body.includes(`>${key.toUpperCase()}</tspan>`), key);
      assert.ok(body.includes(`>${share}</tspan>`), `${key} ${share}`);
    }
    if (motion === "ambient") assert.match(body, /repeatDur="45s"/u);
    else assert.doesNotMatch(body, /<style|<animate/u);
    hashes.push(artifact.sha256);
  }
  assert.notEqual(hashes[0], hashes[1]);
}));

for (const ageDays of [55, 91]) test(`static quiet craft preserves ${ageDays}-day projection disclosure in both themes`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs({ ageDays }).snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-quiet-craft.svg"), "utf8");
    assert.match(image, new RegExp(`${ageDays} days`, "u"));
    assert.doesNotMatch(image, /<animate|<style/u);
    if (ageDays === 55) {
      assert.match(image, /STALE PROJECTION/u);
      assert.match(image, />REFACTOR</u);
    } else {
      assert.match(image, /EXPIRED PROJECTION · 91 days/u);
      assert.match(image, /QUIET CRAFT UNAVAILABLE/u);
      assert.doesNotMatch(image, />REFACTOR<|share of commits/u);
    }
  }
}));

test("static quiet craft without a lens produces the explicit unavailable composition", async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ lens: undefined }), snapshot: signatureInputs().snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-quiet-craft.svg"), "utf8");
    assert.match(image, /QUIET CRAFT UNAVAILABLE/u);
    assert.match(image, /UNAVAILABLE/u);
    assert.doesNotMatch(image, /<animate|<style|>REFACTOR<|share of commits/u);
  }
}));

test("static quiet craft with none of its four themes stays unavailable rather than printing empty bays", async () => {
  const projection = structuredClone(signatureProjection);
  projection.themes = projection.themes.filter(item => item.key === "feat" || item.key === "fix");
  projection.provenance.projectionHash = computeLensProjectionHash(projection);
  await temporary(async root => {
    const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs().snapshot });
    for (const output of [result, ...result.variants]) {
      const image = await readFile(path.join(output.outputDir, "scene-quiet-craft.svg"), "utf8");
      assert.match(image, /QUIET CRAFT UNAVAILABLE/u);
      assert.match(image, /The projection supplies no test, docs, refactor or chore share\./u);
      assert.doesNotMatch(image, /<animate|<style|>REFACTOR<|share of commits/u);
    }
  }, projection);
});
