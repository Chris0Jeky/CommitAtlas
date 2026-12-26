// A closed test fixture, intentionally not an adapter for arbitrary output or CLI inputs.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openPublicationControlStore } from "../dist/publication-control-store.js";
import { classifyObservation, planPublicationRecoveryFromStatus } from "../dist/publication-protocol.js";
import { planPublicationShadow } from "../dist/publication-shadow.js";

const dirs = ["assets/dark", "assets/light"];
const names = ["atlas.svg", "profile.svg", "rhythm.svg", "manifest.json"];
const version = bytes => ({ bytes: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") });
const storeOptions = { directoryFlush: "report-unsupported" };
const identity = s => [s.dev, s.ino];
const stopped = new Error("synthetic stop");
const never = () => {};
const stopAt = wanted => tag => { if (tag === wanted) throw stopped; };

function generation(dir, which) {
  const payloads = new Map([["atlas.svg", Buffer.from(which + dir + "atlas")],
    [which === "old" ? "rhythm.svg" : "profile.svg", Buffer.from(which + dir + "second")]]);
  const manifest = Buffer.from(JSON.stringify({ version: 1, generator: "CommitAtlas",
    artifacts: [...payloads].map(([name, b]) => ({ path: name, ...version(b) })) }));
  return new Map([...payloads, ["manifest.json", manifest]]);
}

async function fixture(t) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), "commit-atlas-owned-")));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const old = dirs.map(dir => generation(dir, "old")), next = dirs.map(dir => generation(dir, "next"));
  for (const [i, dir] of dirs.entries()) {
    await fs.mkdir(path.join(root, dir), { recursive: true });
    for (const [name, bytes] of old[i]) await fs.writeFile(path.join(root, dir, name), bytes);
    // Deliberately managed-looking; the namespace is not an ownership receipt.
    await fs.writeFile(path.join(root, dir, "caller.svg"), "caller:" + dir);
  }
  const store = await openPublicationControlStore(root, storeOptions);
  const { transactionId: id } = await store.acquireLock();
  return { root, old, next, id, store };
}

// Every path is fixture-relative. Re-check ancestor and file kinds on every observation.
async function location(root, dir, name) {
  if (!dirs.includes(dir) || !names.includes(name)) throw new Error("outside fixture vocabulary");
  for (const parent of [root, path.join(root, "assets"), path.join(root, dir)]) {
    if (!(await fs.lstat(parent)).isDirectory() || await fs.realpath(parent) !== parent) throw new Error("unsafe directory");
  }
  return path.join(root, dir, name);
}
async function observe(root, target, dir, name) {
  const file = await location(root, dir, name);
  let st;
  try { st = await fs.lstat(file); }
  catch (e) { if (e.code === "ENOENT") return { target, name, kind: "missing" }; throw e; }
  if (!st.isFile() || st.nlink !== 1 || st.size > 4096) return { target, name, kind: "other" };
  const fh = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = await fh.stat();
    if (!opened.isFile() || opened.nlink !== 1 || opened.size > 4096 ||
      opened.dev !== st.dev || opened.ino !== st.ino) throw new Error("changed fixture entry");
    return { target, name, kind: "file", ...version(await fh.readFile()) };
  } finally { await fh.close(); }
}

async function plan(f, prior = f.old) {
  const targets = [], observations = [];
  for (const [i, dir] of dirs.entries()) {
    // Only the separately pinned synthetic manifest is evidence; never infer its ownership from
    // the candidate bytes. All digests below were issued by this fixture, not a live publisher.
    const manifest = prior[i].get("manifest.json");
    const { artifacts } = JSON.parse(manifest);
    const previous = [...artifacts.map(({ path: name, ...v }) => ({ name, ...v })),
      { name: "manifest.json", ...version(manifest) }];
    const next = [...f.next[i]].map(([name, bytes]) => ({ name, ...version(bytes) }));
    targets.push({ outputDir: dir, previous, next });
    for (const name of new Set([...previous, ...next].map(item => item.name))) {
      observations.push(await observe(f.root, i, dir, name));
    }
  }
  return planPublicationShadow({ transactionId: f.id, createdAt: "2026-10-26T12:00:00.000Z", targets }, observations);
}
async function prepare(f) {
  const result = await plan(f);
  assert.equal(result.kind, "planned");
  const { journal } = result;
  await f.store.createTransaction(journal);
  for (const [i, target] of journal.targets.entries()) for (const op of target.operations) {
    if (op.next) await f.store.writeArtifact(f.id, i, op.name, "staged", f.next[i].get(op.name));
  }
  await f.store.advanceStatus(f.id, "prepared");
  for (const [i, target] of journal.targets.entries()) for (const op of target.operations) {
    if (op.previous) await f.store.writeArtifact(f.id, i, op.name, "backup",
      await fs.readFile(await location(f.root, target.outputDir, op.name)));
  }
  await f.store.advanceStatus(f.id, "backed-up");
  return journal;
}

async function apply(f, i, dir, op, want) {
  const file = await location(f.root, dir, op.name);
  const current = () => observe(f.root, i, dir, op.name).then(o => classifyObservation(op, o));
  const expected = want === "next" ? "previous" : "next";
  async function check() { if (await current() !== expected) throw new Error("fixture destination changed"); }
  await check();
  if (!op[want]) return fs.unlink(file);
  const bytes = await f.store.readArtifact(f.id, i, op.name, want === "next" ? "staged" : "backup");
  // This single-owner fixture never exposes a write target or runs competing writers.
  // It does not model durability, races inside rename/unlink, or failures inside primitives.
  const temp = path.join(path.dirname(file), ".candidate-" + randomUUID());
  await fs.writeFile(temp, bytes, { flag: "wx" });
  try { await check(); await fs.rename(temp, file); }
  finally { await fs.rm(temp, { force: true }); }
}

async function publish(f, journal, checkpoint = never) {
  await f.store.advanceStatus(f.id, "installing");
  for (const [i, { outputDir, operations }] of journal.targets.entries()) {
    for (const op of operations.filter(o => o.name !== "manifest.json")) await apply(f, i, outputDir, op, "next");
  }
  await f.store.advanceStatus(f.id, "installed");
  await f.store.advanceStatus(f.id, "committing");
  for (const [i, { outputDir, operations }] of journal.targets.entries()) {
    checkpoint("before-manifest-" + i);
    await apply(f, i, outputDir, operations.find(o => o.name === "manifest.json"), "next");
    checkpoint("after-manifest-" + i);
  }
  checkpoint("before-committed");
  await f.store.advanceStatus(f.id, "committed");
  checkpoint("after-committed");
}

// Re-open with no in-memory journal, plans, staged bytes or ownership claims from preparation.
// Explicit release simulates an operator-resolved lock; a stale production lock is NOT stolen.
async function reopen(f) {
  await f.store.releaseLock();
  const store = await openPublicationControlStore(f.root, storeOptions);
  await store.acquireLock(f.id);
  return { root: f.root, id: f.id, store };
}
async function recover(f, checkpoint = never) {
  const j = await f.store.readJournal(f.id), s = await f.store.readStatus(f.id);
  const obs = [];
  for (const [i, target] of j.targets.entries()) for (const op of target.operations) {
    obs.push(await observe(f.root, i, target.outputDir, op.name));
  }
  // All destinations classified before the first write; one conflict blocks both themes.
  const p = planPublicationRecoveryFromStatus(j, s, obs);
  for (const [n, step] of p.steps.entries()) {
    const target = j.targets[step.target], op = target.operations.find(o => o.name === step.name);
    await apply(f, step.target, target.outputDir, op, p.direction === "rollback" ? "previous" : "next");
    checkpoint("recovery-step-" + n);
  }
  return p;
}
async function verify(f, which) {
  for (const [i, dir] of dirs.entries()) {
    const output = path.join(f.root, dir);
    assert.deepEqual((await fs.readdir(output)).sort(), [...f[which][i].keys(), "caller.svg"].sort());
    const manifest = await fs.readFile(path.join(output, "manifest.json"));
    assert.deepEqual(manifest, f[which][i].get("manifest.json"));
    for (const { path: name, ...record } of JSON.parse(manifest).artifacts) {
      assert.deepEqual(version(await fs.readFile(path.join(output, name))), record);
    }
    assert.equal(await fs.readFile(path.join(output, "caller.svg"), "utf8"), "caller:" + dir);
  }
}

for (const [tag, expectedSteps] of [["before-manifest-0", 6], ["after-manifest-0", 7],
  ["before-manifest-1", 7], ["after-manifest-1", 8], ["before-committed", 8], ["after-committed", 0]]) {
  test("two-theme restart: " + tag, async t => {
    const f = await fixture(t), j = await prepare(f);
    await assert.rejects(publish(f, j, stopAt(tag)), e => e === stopped);
    const a = await reopen(f), first = await recover(a), isNew = tag === "after-committed";
    assert.equal(first.direction, isNew ? "roll-forward" : "rollback");
    assert.equal(first.steps.length, expectedSteps);
    await verify(f, isNew ? "next" : "old");
    const b = await reopen(a);
    assert.deepEqual((await recover(b)).steps, []);
    await verify(f, isNew ? "next" : "old");
    await b.store.releaseLock();
  });
}

test("repeated interruption during rollback converges without replaying restored entries", async t => {
  const f = await fixture(t), j = await prepare(f);
  await assert.rejects(publish(f, j, stopAt("after-manifest-1")), e => e === stopped);
  const a = await reopen(f);
  await assert.rejects(recover(a, stopAt("recovery-step-0")), e => e === stopped);
  const b = await reopen(a);
  assert.equal((await recover(b)).steps.length, 7);
  const c = await reopen(b);
  assert.deepEqual((await recover(c)).steps, []);
  await verify(f, "old");
  await c.store.releaseLock();
});

test("committed transaction repairs only known previous bytes and manifests last", async t => {
  const f = await fixture(t), j = await prepare(f);
  await publish(f, j);
  for (const name of ["atlas.svg", "manifest.json"]) {
    await fs.writeFile(await location(f.root, dirs[1], name), f.old[1].get(name));
  }
  const a = await reopen(f);
  assert.deepEqual((await recover(a)).steps.map(o => [o.target, o.name, o.action]),
    [[1, "atlas.svg", "install-next"], [1, "manifest.json", "install-next"]]);
  const b = await reopen(a);
  assert.deepEqual((await recover(b)).steps, []);
  await verify(f, "next"); await b.store.releaseLock();
});

test("unowned file with candidate bytes and tampered manifest block both themes before journaling", async t => {
  const f = await fixture(t), dir = dirs[1];
  await fs.writeFile(await location(f.root, dir, "profile.svg"), f.next[1].get("profile.svg"));
  await fs.writeFile(await location(f.root, dir, "manifest.json"), "{}");
  assert.deepEqual(await plan(f), { kind: "blocked", conflicts: [
    { target: 1, name: "profile.svg", reason: "unowned-file" },
    { target: 1, name: "manifest.json", reason: "ownership-drift" }] });
  assert.deepEqual(await fs.readdir(path.join(f.root, ".commitatlas/transactions")), []);
  assert.equal(await fs.readFile(await location(f.root, dir, "manifest.json"), "utf8"), "{}");
  await f.store.releaseLock();
});

test("legacy name-only evidence does not grant an ownership claim", async t => {
  const f = await fixture(t), prior = f.old.map(v => new Map(v));
  const legacy = Buffer.from(JSON.stringify({ version: 1, generator: "CommitAtlas", artifacts: [{ path: "atlas.svg" }] }));
  prior[1].set("manifest.json", legacy);
  await fs.writeFile(await location(f.root, dirs[1], "manifest.json"), legacy);
  await assert.rejects(plan(f, prior), /version|digest|field|byte|sha256/);
  assert.deepEqual(await fs.readdir(path.join(f.root, ".commitatlas/transactions")), []);
  assert.deepEqual(await fs.readFile(await location(f.root, dirs[1], "atlas.svg")), f.old[1].get("atlas.svg"));
  await f.store.releaseLock();
});

// Record every visible leaf in the two fixture output directories without following links.
async function snapshot(root) {
  const result = [];
  for (const dir of dirs) {
    const absolute = path.join(root, dir);
    if ((await fs.lstat(absolute)).isSymbolicLink()) {
      result.push([dir, "directory-link", await fs.readlink(absolute)]); continue;
    }
    for (const name of (await fs.readdir(absolute)).sort()) {
      const file = path.join(absolute, name), stat = await fs.lstat(file);
      if (stat.isSymbolicLink()) result.push([dir, name, "link", await fs.readlink(file)]);
      else if (stat.nlink !== 1) result.push([dir, name, "linked-inode", ...identity(stat)]);
      else result.push([dir, name, version(await fs.readFile(file))]);
    }
  }
  return result;
}

for (const kind of ["drift", "symlink", "hardlink", "linked-directory"]) {
  test("recovery leaves both themes untouched on " + kind, async t => {
    const f = await fixture(t), j = await prepare(f);
    await assert.rejects(publish(f, j, stopAt("after-manifest-0")), e => e === stopped);
    const disk = path.join(f.root, dirs[1]), bad = path.join(disk, "atlas.svg");
    const outside = await fs.mkdtemp(path.join(tmpdir(), "commit-atlas-caller-"));
    t.after(() => fs.rm(outside, { recursive: true, force: true }));
    const sentinel = path.join(outside, "caller.svg");
    await fs.writeFile(sentinel, "untouched");
    if (kind === "drift") await fs.writeFile(bad, "unrecognised caller bytes");
    else if (kind === "linked-directory") {
      await fs.rename(disk, disk + "-real");
      await fs.symlink(outside, disk, process.platform === "win32" ? "junction" : "dir");
    } else {
      await fs.unlink(bad);
      if (kind === "hardlink") await fs.link(sentinel, bad);
      else {
        try { await fs.symlink(sentinel, bad, "file"); }
        catch (e) { if (process.platform === "win32" && e.code === "EPERM")
          { await f.store.releaseLock(); t.skip("file symlinks require Windows privileges"); return; } throw e; }
      }
    }
    const before = await snapshot(f.root);
    const a = await reopen(f);
    await assert.rejects(recover(a), /drift|unsafe|link|director|contain/i);
    assert.deepEqual(await snapshot(f.root), before);
    assert.deepEqual(await fs.readFile(path.join(f.root, dirs[0], "atlas.svg")), f.next[0].get("atlas.svg"));
    assert.deepEqual(await fs.readFile(path.join(f.root, dirs[0], "manifest.json")), f.next[0].get("manifest.json"));
    assert.equal(await fs.readFile(sentinel, "utf8"), "untouched");
    if (kind === "drift") assert.equal(await fs.readFile(bad, "utf8"), "unrecognised caller bytes");
    if (kind === "symlink") assert.equal((await fs.lstat(bad)).isSymbolicLink(), true);
    if (kind === "hardlink") assert.deepEqual(identity(await fs.lstat(bad)), identity(await fs.lstat(sentinel)));
    if (kind === "linked-directory") assert.equal((await fs.lstat(disk)).isSymbolicLink(), true);
    if (kind === "linked-directory") {
      // The real store latches containment failure; cleanup cannot clear someone else's lock.
      await assert.rejects(a.store.releaseLock(), /containment failed/);
      assert.equal((await fs.lstat(path.join(f.root, ".commitatlas/publication.lock"))).isFile(), true);
    } else await a.store.releaseLock();
  });
}

test("paths outside the closed fixture are never accepted as observations", async t => {
  const f = await fixture(t);
  for (const [dir, name] of [["../outside", "atlas.svg"], [".commitatlas", "manifest.json"],
    [dirs[0], "../caller.svg"], [dirs[1], "/caller.svg"], [dirs[0], "caller.svg"]]) {
    await assert.rejects(observe(f.root, 0, dir, name), /outside fixture/);
  }
  await verify(f, "old");
  await f.store.releaseLock();
});
