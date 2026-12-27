import assert from "node:assert/strict";
import { test } from "node:test";
import { STORY_BINS, storyRingAt, type StoryMoment, type StoryRecording } from "@commit-atlas/core/story";
import { buildStoryIsland } from "@commit-atlas/svg/story";
import { buildStoryScore, createStoryCamera, storyChapterAt, storyCommitsBy, storyDateAt, storyDateMarks } from "./score";

const touches = Array.from({ length: STORY_BINS }, (_, bin) => (bin % 7) + 1);
const moment = (id: string, date: string, bin: number | null = 10): StoryMoment => ({
  id, date, bin, mark: "release", origin: "observed", title: `Moment ${id}`, url: "https://github.com/octocat/atlas",
});
const recording = (moments: StoryMoment[], commits = [5, 0, 0, 90, 4, 0, 0, 0, 1, 2]): StoryRecording => ({
  schemaVersion: 1, kind: "commitatlas-story-recording", repo: "octocat/atlas", head: "0".repeat(40),
  commits: commits.reduce((sum, value) => sum + value, 0), merges: 0, span: { from: "2026-01-01", to: "2026-03-11" }, stepDays: 7,
  areas: [{ label: "src/", from: 0, to: STORY_BINS, touches: 1, since: "2026-01-01" }],
  rings: commits.map((value) => ({ commits: value, touches: value ? touches : [] })), moments,
  chapters: [
    { from: "2026-01-01", to: "2026-01-31", title: "Landfall", line: "Start.", commits: 95 },
    { from: "2026-02-01", to: "2026-03-11", title: "The present shore", line: "End.", commits: 7 },
  ],
  limitations: ["Synthetic."],
});
const three = recording([moment("a", "2026-01-01"), moment("b", "2026-01-24"), moment("c", "2026-01-24", null), moment("d", "2026-03-08", 90)]);

test("playback never runs backwards and covers the whole recording", () => {
  const score = buildStoryScore(three);
  let last = 0;
  for (let at = 0; at <= score.seconds; at += 0.05) {
    const ring = score.ringAt(at);
    assert.ok(ring >= last - 1e-9, `went back at ${at}`);
    last = ring;
  }
  assert.equal(score.ringAt(0), 0);
  assert.equal(score.ringAt(score.seconds), three.rings.length);
});

test("playback rests on every moment, at its own date, long enough to read it", () => {
  const score = buildStoryScore(three);
  assert.deepEqual(score.cues.map((cue) => cue.moment), [0, 1, 2, 3]);
  for (const cue of score.cues.slice(1)) {
    assert.ok(cue.end - cue.start >= 2);
    assert.equal(cue.ring, storyRingAt(three, three.moments[cue.moment]!.date));
    assert.equal(score.ringAt((cue.start + cue.end) / 2), cue.ring);
    assert.equal(score.cueAt((cue.start + cue.end) / 2), cue);
  }
  assert.equal(score.cueAt(0), null);
});

test("the island is on each moment's own day when it is reached, however close the moments are", () => {
  const close = recording([moment("a", "2026-01-01"), moment("b", "2026-01-01"), moment("c", "2026-01-02"), moment("d", "2026-01-05"), moment("e", "2026-03-08")]);
  const score = buildStoryScore(close);
  score.cues.forEach((cue, index) => {
    const own = storyRingAt(close, close.moments[index]!.date);
    assert.ok(Math.abs(score.ringAt(cue.start + 0.001) - own) < 0.01, close.moments[index]!.id);
    const next = close.moments[index + 1];
    if (next) assert.ok(score.ringAt(cue.end - 0.001) <= storyRingAt(close, next.date) + 1e-9, close.moments[index]!.id);
  });
  assert.ok(score.ringAt(score.cues[1]!.end) > 0, "land rises while the first day is read");
});

test("a story with many moments is told in about a minute and a half", () => {
  const many = recording(Array.from({ length: 24 }, (_, index) => moment(`m${index}`, storyDateAt(three, (index / 24) * 10))));
  assert.ok(buildStoryScore(many).seconds < 115);
});

test("scrubbing to a ring and reading it back agree", () => {
  const score = buildStoryScore(three);
  for (let ring = 0.1; ring < 10; ring += 0.37) assert.ok(Math.abs(score.ringAt(score.secondsAt(ring)) - ring) < 0.01, String(ring));
  assert.equal(score.ringAt(score.secondsAt(10)), 10);
});

test("the camera is a pure function of the second and stays above the water", () => {
  const score = buildStoryScore(three);
  const shot = createStoryCamera(three, buildStoryIsland(three), score);
  let last = shot(0);
  for (let at = 0; at <= score.seconds; at += 0.05) {
    const next = shot(at);
    assert.deepEqual(next, shot(at));
    assert.ok(next.tilt > 0.4 && next.tilt < 1.2 && next.distance > 0.7);
    assert.ok(Math.abs(next.turn - last.turn) < 0.2, `jump at ${at}`);
    last = next;
  }
});

test("a young island fills the frame nearly as well as the finished one", () => {
  const steady = recording([moment("a", "2026-01-01"), moment("b", "2026-03-08")], [5, 6, 5, 6, 5, 6, 5, 6, 5, 6]);
  const island = buildStoryIsland(steady);
  const score = buildStoryScore(steady);
  const shot = createStoryCamera(steady, island, score);
  const reach = (ring: number) => Math.max(...Array.from({ length: STORY_BINS }, (_, bin) => island.reach(ring, bin)));
  const fills = (ring: number) => reach(ring) / shot(score.secondsAt(ring)).distance;
  for (const ring of [4, 6, 8]) assert.ok(fills(ring) > 0.8 * fills(10), `${ring}: ${fills(ring) / fills(10)}`);
});

test("a commit count is the least the recording can prove, and says when it is not exact", () => {
  assert.deepEqual(storyCommitsBy(three, 0.99), { least: 0, exact: false });
  assert.deepEqual(storyCommitsBy(three, 1), { least: 5, exact: true });
  assert.deepEqual(storyCommitsBy(three, 3.5), { least: 5, exact: false });
  assert.deepEqual(storyCommitsBy(three, 2.5), { least: 5, exact: true });
  assert.deepEqual(storyCommitsBy(three, 10), { least: 102, exact: true });
  const marked = recording([
    { ...moment("first", "2026-01-01"), mark: "first" }, { ...moment("count-100", "2026-02-28"), mark: "count" },
  ]);
  assert.deepEqual(storyCommitsBy(marked, 0), { least: 1, exact: false });
  assert.deepEqual(storyCommitsBy(marked, storyRingAt(marked, "2026-02-28")), { least: 100, exact: false });
});

test("dates stay inside the recording", () => {
  assert.equal(storyDateAt(three, 0), "2026-01-01");
  assert.equal(storyDateAt(three, 10), "2026-03-11");
  assert.equal(storyChapterAt(three, "2026-01-31"), 0);
  assert.equal(storyChapterAt(three, "2026-02-01"), 1);
});

test("a one-commit repository still plays", () => {
  const one = { ...recording([moment("a", "2026-01-01")], [1]), span: { from: "2026-01-01", to: "2026-01-01" }, stepDays: 1 };
  const score = buildStoryScore(one);
  assert.equal(score.ringAt(score.seconds), 1);
  createStoryCamera(one, buildStoryIsland(one), score)(1);
});

test("a date under the timeline stands where the playhead is on that day", () => {
  // The last ring is a week, and the recording ends two days into it.
  const marks = storyDateMarks({ ...three, span: { from: "2026-01-01", to: "2026-03-06" } }, { from: 0, to: 1 });
  assert.deepEqual(marks.map((mark) => mark.text), ["Feb 2026", "Mar 2026"]);
  assert.deepEqual(marks.map((mark) => storyDateAt(three, mark.at * 10 + 1e-6)), ["2026-02-01", "2026-03-01"]);
  for (const { text, at } of storyDateMarks({ ...three, stepDays: 91, span: { from: "2024-02-10", to: "2026-05-20" } }, { from: 0, to: 1 })) {
    assert.equal(storyDateAt({ stepDays: 91, span: { from: "2024-02-10", to: "2026-05-20" } }, at * 10 + 1e-6), `${text}-01-01`);
  }
});

test("frame counter prepares an immutable recording once and keeps same-head recordings separate", () => {
  let dateReads = 0, commitReads = 0;
  const marked = recording([{ ...moment("count-100", "2026-02-28"), mark: "count" }]);
  const measured: StoryRecording = { ...marked,
    rings: marked.rings.map(ring => ({ ...ring, get commits() { commitReads++; return ring.commits; } })),
    moments: marked.moments.map(item => ({ ...item, get date() { dateReads++; return item.date; } })),
  };
  storyCommitsBy(measured, 0);
  for (let i = 0; i < 2_000; i++) storyCommitsBy(measured, ((i * 31) % 1_001) / 100);
  assert.equal(dateReads, 1, "a held count marker is not reparsed on every animation frame");
  assert.equal(commitReads, measured.rings.length, "historical rings are not reread as the camera moves or scrubs");
  const other = { ...marked, commits: marked.commits - 3, moments: [],
    rings: [{ ...marked.rings[0]!, commits: 2 }, ...marked.rings.slice(1)] };
  assert.deepEqual(storyCommitsBy(other, 1), { least: 2, exact: true });
  assert.equal(storyCommitsBy(measured, 1).least, 5);
});

test("indexed and direct journal counts agree across nonmonotone seeks, epsilon boundaries and tied milestones", () => {
  const marked = recording([
    { ...moment("count-7", "2026-02-28"), mark: "count" },
    { ...moment("count-100", "2026-02-28"), mark: "count" },
    { ...moment("first", "2026-01-01"), mark: "first" },
    { ...moment("count-not-a-number", "2026-01-05"), mark: "count" },
    { ...moment("count-20", "2026-01-19"), mark: "count" },
    { ...moment("count-500", "2026-02-07"), mark: "latest" },
  ]);
  const direct = (at: number) => {
    const complete = marked.rings.slice(0, Math.floor(at)).reduce((sum, ring) => sum + ring.commits, 0);
    const known = marked.moments.reduce((n, item) => {
      if (storyRingAt(marked, item.date) > at + 1e-6) return n;
      return Math.max(n, item.mark === "first" ? 1 : item.mark === "count" ? Number(/^count-(\d+)$/u.exec(item.id)?.[1] ?? 0) : 0);
    }, complete);
    return { least: known, exact: known === complete && !(at % 1 && marked.rings[Math.floor(at)]!.commits) };
  };
  const limit = marked.rings.length;
  const positions = Array.from({ length: 4097 }, (_, i) => (((i * 619) % 4097) / 4096) * limit);
  for (const m of marked.moments) for (const delta of [-2e-6, -1e-6, -0.5e-6, 0, 1e-6]) {
    positions.push(Math.max(0, Math.min(limit, storyRingAt(marked, m.date) + delta)));
  }
  for (const ring of positions) assert.deepEqual(storyCommitsBy(marked, ring), direct(ring), String(ring));
});
