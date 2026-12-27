import assert from "node:assert/strict";
import test from "node:test";
import { buildStoryIsland } from "../dist/story/index.js";

const BINS = 120;
const ring = (fill) => ({ commits: fill ? 1 : 0, touches: fill ? Array.from({ length: BINS }, (_, bin) => fill(bin)) : [] });
const uneven = (bin) => (bin > 20 && bin < 45 ? 40 : bin === 80 ? 300 : 1);
const recording = (repo, rings) => ({ repo, rings });

test("each step adds land where files changed and a quiet step adds none", () => {
  const island = buildStoryIsland(recording("octocat/atlas", [ring(uneven), ring(null), ring(() => 3)]));
  assert.equal(island.rings, 3);
  for (let bin = 0; bin < BINS; bin += 1) {
    assert.ok(island.reach(1, bin) > 0);
    assert.equal(island.reach(2, bin), island.reach(1, bin));
    assert.ok(island.reach(3, bin) > island.reach(2, bin));
  }
  assert.ok(island.reach(1, 80) > island.reach(1, 100), "the place with more file changes grows further");
});

test("the bend never folds, so the field agrees with where a date's shore is drawn", () => {
  for (const repo of ["octocat/atlas", "git/git", "d3/d3", "a/b", "excalidraw/excalidraw", "some-owner/another-repository"]) {
    const island = buildStoryIsland(recording(repo, Array.from({ length: 24 }, (_, index) => ring((bin) => uneven((bin + index * 3) % BINS)))));
    const size = 360;
    const field = island.field(size);
    for (let at = 4; at < 24; at += 2.5) {
      for (let bin = 0; bin < BINS; bin += 3) {
        const [x, y] = island.place(at, bin);
        assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1, `${repo} stays on the chart`);
        const value = field[Math.floor(((y + 1) / 2) * size) * size + Math.floor(((x + 1) / 2) * size)];
        assert.ok(Math.abs(value - at) < 1.6, `${repo} ring ${at} bin ${bin} reads ${value}`);
      }
    }
  }
});

test("the same history always makes the same island", () => {
  const rings = [ring(uneven), ring(() => 2)];
  assert.deepEqual(buildStoryIsland(recording("a/b", rings)).field(64), buildStoryIsland(recording("a/b", rings)).field(64));
});

test("work whose place is not known raises land evenly, by its commits", () => {
  const rings = [ring(uneven), { ...ring(uneven), commits: 2 }, { commits: 0, touches: [] }, { commits: 2, touches: [] }, { commits: 4, touches: [] }, { commits: 0, touches: [] }];
  const cut = { ...recording("octocat/atlas", rings), span: { from: "2020-01-01", to: "2020-02-29" }, stepDays: 10, reading: { from: "github-api", on: "2020-02-29", calls: 1, every: false, compared: 2, short: false, filesTo: "2020-01-30" } };
  const island = buildStoryIsland(cut);
  const grown = (at) => Array.from({ length: BINS }, (_, bin) => island.reach(at, bin) - island.reach(at - 1, bin));
  assert.ok(grown(3).every((value) => value === 0), "the last step compared changed nothing, and that is known");
  for (const at of [4, 5]) assert.ok(grown(at).every((value) => value > 0 && Math.abs(value - grown(at)[0]) < 1e-9), `ring ${at} is even`);
  assert.ok(grown(5)[0] > grown(4)[0], "more commits, more land");
  assert.ok(grown(6).every((value) => value === 0), "no commit, no land");
  // Without the word of the reading, a step that changed no file raises none.
  assert.equal(buildStoryIsland({ ...cut, reading: undefined }).reach(5, 0), buildStoryIsland({ ...cut, reading: undefined }).reach(2, 0));
});
