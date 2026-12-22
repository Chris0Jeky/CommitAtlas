import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseStoryRecording } from "@commit-atlas/core/story-recording";
import { MAX_STORY_RECORDING_BYTES } from "@commit-atlas/core/story";
import { parseRecordArguments, recordStory, writeStoryRecording } from "../dist/story-record.js";

const emptyConfig = path.join(os.tmpdir(), `commitatlas-empty-gitconfig-${process.pid}`);
await writeFile(emptyConfig, "");
test.after(() => rm(emptyConfig, { force: true }));
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const PERSON = { GIT_AUTHOR_NAME: "Zed Authorson", GIT_AUTHOR_EMAIL: "zed.authorson@example.invalid", GIT_COMMITTER_NAME: "Cora Committer", GIT_COMMITTER_EMAIL: "cora@example.invalid" };

function git(cwd, args, date) {
  const env = { ...process.env, ...PERSON, GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: "1", ...(date ? { GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` } : {}) };
  return execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd, env, encoding: "utf8", windowsHide: true }).trim();
}
async function makeRepo(prefix) {
  const dir = await mkdtemp(path.join(os.tmpdir(), `commitatlas-${prefix}-`));
  git(dir, ["init", "-q", "-b", "main"]);
  return dir;
}
async function commit(dir, date, subject, files) {
  for (const file of files) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), `${subject}\n${date}\n${file}\n`);
  }
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "--allow-empty", "-m", subject], date);
}
const remove = (dir) => rm(dir, { recursive: true, force: true });

async function threeYears() {
  const dir = await makeRepo("record");
  await commit(dir, "2023-01-02", "Initial commit", ["README.md", "src/main.c"]);
  await commit(dir, "2023-01-09", 'Quote "this", back\\slash <b>&amp; caf\u00e9 \u{1F600}', ["src/util.c", "docs/guide.md"]);
  await commit(dir, "2023-02-01", "Thanks to zed@example.invalid for the fix", ["src/main.c"]);
  git(dir, ["tag", "v1.0.0"]);
  git(dir, ["tag", "-a", "v1.1.0", "-m", "annotated"], "2023-02-02");
  await commit(dir, "2023-02-03", "\u202Eevil|\u0001 subject", ["docs/guide.md"]);
  git(dir, ["switch", "-q", "-c", "topic"]);
  await commit(dir, "2023-02-10", "Topic work", ["src/topic.c"]);
  git(dir, ["switch", "-q", "main"]);
  git(dir, ["merge", "-q", "--no-ff", "-m", "Merge topic", "topic"], "2023-02-12");
  await commit(dir, "2023-06-30", "A later change", ["src/main.c"]);
  return dir;
}

test("a recording of a real repository passes the schema and names no person", async () => {
  const dir = await threeYears();
  try {
    const recording = await recordStory({ repo: "owner/name", gitDir: dir, out: "unused", asOf: "2023-12-31" });
    assert.deepEqual(parseStoryRecording(recording), recording);
    assert.equal(recording.commits, 6);
    assert.equal(recording.merges, 1);
    assert.equal(recording.span.to, "2023-12-31");
    assert.equal(recording.rings.reduce((sum, ring) => sum + ring.commits, 0), 6);
    assert.deepEqual(recording.rings.at(-1), { commits: 0, touches: [] });
    assert.equal(recording.areas[0].from, 0);
    assert.equal(recording.areas.at(-1).to, 120);
    const text = JSON.stringify(recording);
    for (const forbidden of ["Zed", "Cora", "Authorson", "example.invalid", "@"]) assert.equal(text.includes(forbidden), false, forbidden);
    assert.ok(recording.moments.some((moment) => moment.mark === "release" && moment.url.endsWith("/releases/tag/v1.0.0")));
    assert.ok(recording.moments.some((moment) => moment.mark === "quiet" && moment.title.startsWith("No commits since")));
    const quoted = recording.moments.filter((moment) => moment.quote).map((moment) => moment.quote);
    // eslint-disable-next-line no-control-regex
    assert.ok(quoted.every((quote) => !/[@\u0001\u202E]/u.test(quote)));
  } finally { await remove(dir); }
});

test("the same clone and options give the same bytes, and the default as-of is the head's date", async () => {
  const dir = await threeYears();
  const out = await mkdtemp(path.join(os.tmpdir(), "commitatlas-out-"));
  try {
    const a = path.join(out, "a", "one.json");
    const b = path.join(out, "b.json");
    const first = await writeStoryRecording({ repo: "owner/name", gitDir: dir, out: a });
    await writeStoryRecording({ repo: "owner/name", gitDir: dir, out: b });
    const bytes = await readFile(a);
    assert.deepEqual(bytes, await readFile(b));
    assert.equal(first.recording.span.to, "2023-06-30");
    assert.ok(bytes.length < MAX_STORY_RECORDING_BYTES);
    assert.ok(bytes.toString("utf8").split("\n").length > 20, "one ring per line");
    assert.deepEqual(parseStoryRecording(JSON.parse(bytes.toString("utf8"))), first.recording);
  } finally { await remove(dir); await remove(out); }
});

test("a one-commit repository and a history on a single day record", async () => {
  const one = await makeRepo("one");
  const same = await makeRepo("same");
  try {
    await commit(one, "2022-05-05", "Only", ["a.txt"]);
    const single = await recordStory({ repo: "owner/one", gitDir: one, out: "x" });
    assert.equal(single.rings.length, 1);
    assert.deepEqual(single.moments.map((moment) => moment.mark), ["first"]);
    for (const n of [1, 2, 3]) await commit(same, "2022-05-05", `Change ${n}`, [`f${n}.txt`]);
    const day = await recordStory({ repo: "owner/same", gitDir: same, out: "x" });
    assert.equal(day.rings[0].commits, 3);
    assert.equal(day.chapters.length, 1);
  } finally { await remove(one); await remove(same); }
});

test("a shallow clone is refused with a clear message", async () => {
  const dir = await threeYears();
  const target = await mkdtemp(path.join(os.tmpdir(), "commitatlas-shallow-"));
  try {
    git(target, ["clone", "-q", "--depth", "1", pathToFileURL(dir).href, "clone"]);
    await assert.rejects(recordStory({ repo: "owner/name", gitDir: path.join(target, "clone"), out: "x" }), /shallow/u);
  } finally { await remove(dir); await remove(target); }
});

test("a path that is not a repository fails without a stack", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "commitatlas-none-"));
  try {
    await assert.rejects(recordStory({ repo: "owner/name", gitDir: dir, out: "x" }), /full clone/u);
  } finally { await remove(dir); }
});

test("a merge with a later clock than every other commit sets the default last day", async () => {
  const dir = await makeRepo("late-merge");
  try {
    await commit(dir, "2023-01-01", "Begin", ["a.txt"]);
    git(dir, ["switch", "-q", "-c", "side"]);
    await commit(dir, "2023-01-02", "Side", ["b.txt"]);
    git(dir, ["switch", "-q", "main"]);
    git(dir, ["merge", "-q", "--no-ff", "-m", "Merge side", "side"], "2023-03-01");
    await commit(dir, "2023-01-05", "After, by a slow clock", ["c.txt"]);
    const recording = await recordStory({ repo: "owner/name", gitDir: dir, out: "x" });
    assert.equal(recording.span.to, "2023-03-01");
    assert.equal(recording.merges, 1);
  } finally { await remove(dir); }
});

test("as-of before the newest commit is refused", async () => {
  const dir = await threeYears();
  try {
    await assert.rejects(recordStory({ repo: "owner/name", gitDir: dir, out: "x", asOf: "2023-03-01" }), /dated after 2023-03-01/u);
  } finally { await remove(dir); }
});

test("arguments are validated", () => {
  const ok = ["record", "--repo", "a/b", "--git-dir", "g", "--out", "o.json"];
  assert.deepEqual(parseRecordArguments(ok), { repo: "a/b", gitDir: "g", out: "o.json" });
  assert.equal(parseRecordArguments([...ok, "--as-of", "2026-12-22"]).asOf, "2026-12-22");
  assert.throws(() => parseRecordArguments([...ok, "--nope", "1"]), /Unknown argument: --nope/u);
  assert.throws(() => parseRecordArguments([...ok, "--repo", "c/d"]), /Duplicate argument: --repo/u);
  assert.throws(() => parseRecordArguments(["record", "--repo", "a/b", "--git-dir"]), /Missing value for --git-dir/u);
  assert.throws(() => parseRecordArguments(["record", "--repo", "a/b"]), /Missing --git-dir/u);
  assert.throws(() => parseRecordArguments([...ok, "--as-of", "yesterday"]), /YYYY-MM-DD/u);
  assert.throws(() => parseRecordArguments(["recordx"]), /Usage/u);
});

test("commitatlas record runs from the command line and rejects unknown arguments", async () => {
  const dir = await threeYears();
  const out = await mkdtemp(path.join(os.tmpdir(), "commitatlas-cli-"));
  try {
    const file = path.join(out, "r.json");
    const good = spawnSync(process.execPath, [cli, "record", "--repo", "owner/name", "--git-dir", dir, "--out", file, "--as-of", "2023-07-01"], { encoding: "utf8", timeout: 60_000, windowsHide: true });
    assert.equal(good.status, 0, good.stderr);
    assert.equal(JSON.parse(good.stdout).commits, 6);
    parseStoryRecording(JSON.parse(await readFile(file, "utf8")));
    const story = path.join(out, "story.json");
    await writeFile(story, JSON.stringify({ schemaVersion: 1, kind: "commitatlas-story", repo: "owner/name", events: [{ date: "2023-06-01", kind: "note", title: "In my own words", origin: "declared" }] }));
    const told = spawnSync(process.execPath, [cli, "record", "--repo", "owner/name", "--git-dir", dir, "--out", file, "--as-of", "2023-07-01", "--story", story], { encoding: "utf8", timeout: 60_000, windowsHide: true });
    assert.equal(told.status, 0, told.stderr);
    const declared = parseStoryRecording(JSON.parse(await readFile(file, "utf8"))).moments.filter((moment) => moment.origin === "declared");
    assert.deepEqual(declared.map((moment) => [moment.title, moment.url]), [["In my own words", null]]);
    const bad = spawnSync(process.execPath, [cli, "record", "--repo", "owner/name", "--git-dir", dir, "--out", file, "--bogus", "1"], { encoding: "utf8", timeout: 60_000, windowsHide: true });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Unknown argument: --bogus/u);
  } finally { await remove(dir); await remove(out); }
});
