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
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-narrative-"));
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
    scenes: ["narrative"], lens: { path: "lens.json" }, theme: "ember", outputDir: "output/dark",
    themes: [{ theme: "paper", outputDir: "output/light" }], ...extra });
}

for (const motion of ["none", "ambient"]) test(`static narrative ${motion} writes paired hashed artifacts`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion }), snapshot: signatureInputs().snapshot });
  assert.deepEqual(generatedScenePaths(result), ["output/dark/scene-narrative.svg", "output/light/scene-narrative.svg"]);
  const hashes = [];
  for (const output of [result, ...result.variants]) {
    const artifact = output.manifest.artifacts.find(item => item.path === "scene-narrative.svg");
    assert.ok(artifact);
    const bytes = await readFile(path.join(output.outputDir, artifact.path));
    const body = bytes.toString();
    assert.equal(bytes.byteLength, artifact.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
    assert.match(body, /DERIVED SIGNATURE · Developer Lens · coverage 100% · Synthetic showcase · no personal GitHub data/u);
    for (const item of signatureProjection.narratives) {
      assert.ok(body.includes(`>STATEMENT ${item.order}<`));
      assert.ok(body.includes(`Statement ${item.order}: ${item.title} ${item.body} Limitation: ${item.limitation}`));
    }
    assert.equal(body.match(/>LIMITATION · /gu)?.length, 3);
    if (motion === "ambient") assert.match(body, /repeatDur="45s"/u);
    else assert.doesNotMatch(body, /<style|<animate/u);
    hashes.push(artifact.sha256);
  }
  assert.notEqual(hashes[0], hashes[1]);
}));

for (const ageDays of [55, 91]) test(`static narrative preserves ${ageDays}-day projection disclosure in both themes`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs({ ageDays }).snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-narrative.svg"), "utf8");
    assert.match(image, new RegExp(`${ageDays} days`, "u"));
    assert.doesNotMatch(image, /<animate|<style/u);
    if (ageDays === 55) {
      assert.match(image, /STALE PROJECTION/u);
      assert.match(image, /STATEMENT 1/u);
    } else {
      assert.match(image, /EXPIRED PROJECTION · 91 days/u);
      assert.match(image, /NARRATIVE UNAVAILABLE/u);
      assert.doesNotMatch(image, /STATEMENT|LIMITATION/u);
    }
  }
}));

test("static narrative without a lens produces the explicit unavailable composition", async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ lens: undefined }), snapshot: signatureInputs().snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-narrative.svg"), "utf8");
    assert.match(image, /NARRATIVE UNAVAILABLE/u);
    assert.match(image, /UNAVAILABLE/u);
    assert.doesNotMatch(image, /<animate|<style|STATEMENT|LIMITATION/u);
  }
}));

test("static narrative with no supplied statements stays unavailable rather than printing an empty plate", async () => {
  const projection = structuredClone(signatureProjection);
  projection.narratives = [];
  projection.provenance.projectionHash = computeLensProjectionHash(projection);
  await temporary(async root => {
    const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs().snapshot });
    for (const output of [result, ...result.variants]) {
      const image = await readFile(path.join(output.outputDir, "scene-narrative.svg"), "utf8");
      assert.match(image, /NARRATIVE UNAVAILABLE/u);
      assert.match(image, /The projection supplies no narrative statements\./u);
      assert.doesNotMatch(image, /<animate|<style|STATEMENT|LIMITATION/u);
    }
  }, projection);
});
