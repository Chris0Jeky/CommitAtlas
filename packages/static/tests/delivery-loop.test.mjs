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
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-delivery-loop-"));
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
    scenes: ["delivery-loop"], lens: { path: "lens.json" }, theme: "ember", outputDir: "output/dark",
    themes: [{ theme: "paper", outputDir: "output/light" }], ...extra });
}

for (const motion of ["none", "ambient"]) test(`static delivery loop ${motion} writes paired hashed artifacts`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion }), snapshot: signatureInputs().snapshot });
  assert.deepEqual(generatedScenePaths(result), ["output/dark/scene-delivery-loop.svg", "output/light/scene-delivery-loop.svg"]);
  const hashes = [];
  for (const output of [result, ...result.variants]) {
    const artifact = output.manifest.artifacts.find(item => item.path === "scene-delivery-loop.svg");
    assert.ok(artifact);
    const bytes = await readFile(path.join(output.outputDir, artifact.path));
    const body = bytes.toString();
    assert.equal(bytes.byteLength, artifact.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
    assert.match(body, /Delivery loop/u);
    assert.match(body, /DERIVED SIGNATURE · delivery loop · coverage 100% · Synthetic showcase · no personal GitHub data/u);
    assert.match(body, /MERGED SAMPLE/u);
    assert.match(body, />41</u);
    assert.match(body, /OPEN AT RANGE END/u);
    assert.match(body, />6</u);
    assert.match(body, /MEDIAN MERGE HOURS/u);
    assert.match(body, /96 h/u);
    assert.match(body, /UNOBSERVED SOCKETS/u);
    assert.match(body, /1 proposal · 2 review · 3 revision · 5 release/u);
    assert.match(body, /open work excluded/u);
    assert.match(body, /Flow particles around the loop are decorative/u);
    if (motion === "ambient") assert.match(body, /repeatDur="45s"/u);
    else assert.doesNotMatch(body, /<style|<animate/u);
    hashes.push(artifact.sha256);
  }
  assert.notEqual(hashes[0], hashes[1]);
}));

for (const ageDays of [55, 91]) test(`static delivery loop preserves ${ageDays}-day projection disclosure in both themes`, async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs({ ageDays }).snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-delivery-loop.svg"), "utf8");
    assert.match(image, new RegExp(`${ageDays} days`, "u"));
    assert.doesNotMatch(image, /<animate|<style/u);
    if (ageDays === 55) {
      assert.match(image, /STALE PROJECTION/u);
      assert.match(image, /MERGED SAMPLE/u);
    } else {
      assert.match(image, /EXPIRED PROJECTION · 91 days/u);
      assert.match(image, /DELIVERY LOOP UNAVAILABLE/u);
      assert.doesNotMatch(image, /MERGED SAMPLE|96 h|open work excluded/u);
    }
  }
}));

test("static delivery loop without a lens produces the explicit unavailable composition", async () => temporary(async root => {
  const result = await generateStaticFromSnapshot({ root, config: configuration({ lens: undefined }), snapshot: signatureInputs().snapshot });
  for (const output of [result, ...result.variants]) {
    const image = await readFile(path.join(output.outputDir, "scene-delivery-loop.svg"), "utf8");
    assert.match(image, /DELIVERY LOOP UNAVAILABLE/u);
    assert.match(image, /UNAVAILABLE/u);
    assert.doesNotMatch(image, /<animate|<style|MERGED SAMPLE|96 h/u);
  }
}));

test("static delivery loop without the delivery block stays unavailable rather than inventing readings", async () => {
  const projection = structuredClone(signatureProjection);
  delete projection.delivery;
  projection.provenance.projectionHash = computeLensProjectionHash(projection);
  await temporary(async root => {
    const result = await generateStaticFromSnapshot({ root, config: configuration({ motion: "ambient" }), snapshot: signatureInputs().snapshot });
    for (const output of [result, ...result.variants]) {
      const image = await readFile(path.join(output.outputDir, "scene-delivery-loop.svg"), "utf8");
      assert.match(image, /DELIVERY LOOP UNAVAILABLE/u);
      assert.match(image, /The delivery sample block is unavailable\./u);
      assert.doesNotMatch(image, /<animate|<style|MERGED SAMPLE|96 h|open work excluded/u);
    }
  }, projection);
});
