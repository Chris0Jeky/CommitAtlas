import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoryRecording } from "@commit-atlas/core/story";
import { createStoryKeeper, forgiving, memoryShelf } from "./keep";
import { findStory } from "./catalog";

const HOUR = 3_600_000;
const START = Date.UTC(2026, 11, 23, 22);
function keeperAt() {
  const clock = { now: START };
  const shelf = memoryShelf();
  return { clock, shelf, keeper: createStoryKeeper(shelf, () => clock.now) };
}
const named = (repo: string): StoryRecording => {
  const from = findStory("antirez", "kilo")!.recording;
  return JSON.parse(JSON.stringify(from).replaceAll("github.com/antirez/kilo/", `github.com/${repo}/`).replace('"repo":"antirez/kilo"', `"repo":"${repo}"`)) as StoryRecording;
};

test("a finished story is found again under any spelling, and listed once, newest first", async () => {
  const { clock, keeper } = keeperAt();
  await keeper.keep(named("New/Name"), "old/name");
  clock.now += 1_000;
  await keeper.keep(named("d3/d3"), "d3/d3");
  for (const asked of ["new/name", "NEW/NAME", "Old/Name"]) assert.equal((await keeper.story(asked))?.recording.repo, "New/Name", asked);
  assert.equal(await keeper.story("new/other"), null);
  assert.deepEqual((await keeper.stories()).map(({ recording }) => recording.repo), ["d3/d3", "New/Name"]);
});

test("forgetting a story takes its older name along and leaves a longer name alone", async () => {
  const { keeper } = keeperAt();
  await keeper.keep(named("New/Name"), "old/name");
  await keeper.keep(named("New/Name-two"), "new/name-two");
  await keeper.forget("new/name");
  assert.equal(await keeper.story("old/name"), null);
  assert.equal(await keeper.story("new/name"), null);
  assert.equal((await keeper.story("new/name-two"))?.recording.repo, "New/Name-two");
});

test("a cut-off reading goes on with its answers and its own day, past midnight", async () => {
  const { clock, keeper } = keeperAt();
  const first = await keeper.resume("d3/d3");
  await first.store.set("a", new Map([["constructor", "1"]]));
  clock.now += 3 * HOUR;
  const second = await keeper.resume("D3/d3");
  assert.equal(second.today, first.today);
  assert.deepEqual(await second.store.get("a"), new Map([["constructor", "1"]]));
  assert.equal(await (await keeper.resume("d3/d3-array")).store.get("a"), undefined);
});

test("what another repository's cut-off reading left behind goes once it is too old", async () => {
  const { clock, shelf, keeper } = keeperAt();
  await (await keeper.resume("d3/d3")).store.set("a", 1);
  clock.now += 10 * HOUR;
  await (await keeper.resume("git/git")).store.set("b", 1);
  clock.now += 11 * HOUR;
  await keeper.resume("curl/curl");
  assert.deepEqual([...await shelf.keys("answers")].sort(), ["curl/curl begun", "git/git b", "git/git begun"]);
});

test("answers from yesterday are dropped, and so are those of a finished story", async () => {
  const { clock, keeper } = keeperAt();
  await (await keeper.resume("d3/d3")).store.set("a", 1);
  clock.now += 21 * HOUR;
  const later = await keeper.resume("d3/d3");
  assert.equal(await later.store.get("a"), undefined);
  assert.equal(later.today, "2026-12-24");
  await later.store.set("a", 2);
  await keeper.keep(named("d3/d3"), "d3/d3");
  assert.equal(await (await keeper.resume("d3/d3")).store.get("a"), undefined);
});

test("what an older version of the site kept, and can no longer draw, is no story", async () => {
  const { shelf, keeper } = keeperAt();
  await shelf.put("stories", "d3/d3", { key: "d3/d3", recording: { schemaVersion: "0" }, at: START, alias: false });
  assert.equal(await keeper.story("d3/d3"), null);
  assert.deepEqual(await keeper.stories(), []);
});

test("a browser that ran full lists a story once, as it was last read", async () => {
  const shelf = memoryShelf();
  let full = false;
  const clock = { now: START };
  const keeper = createStoryKeeper(forgiving({ ...shelf, put: (name, key, value) => full ? Promise.reject(new Error("QuotaExceededError")) : shelf.put(name, key, value) }), () => clock.now);
  await keeper.keep(named("d3/d3"), "d3/d3");
  full = true;
  clock.now += HOUR;
  await keeper.keep(named("d3/d3"), "d3/d3");
  assert.deepEqual((await keeper.stories()).map(({ recording, at }) => [recording.repo, at]), [["d3/d3", START + HOUR]]);
});
