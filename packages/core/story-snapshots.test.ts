import { describe, expect, it } from "vitest";
import { MAX_STORY_RECORDING_BYTES, STORY_BINS, storyDate, storyDay, type StoryRecording } from "./src/story.js";
import { addDeclaredStory } from "./src/story-declared.js";
import { parseStoryRecording } from "./src/story-recording.js";
import {
  buildSnapshotRecording, findStoryArrivals, planCounts, planSnapshots,
  type SeenCommit, type SnapshotBuildInput, type StoryComparison,
} from "./src/story-snapshots.js";

const FROM = "2020-01-01";
const HEAD = "a".repeat(40);
const sha = (n: number) => n.toString(16).padStart(40, "0");
const day = (offset: number) => storyDate(storyDay(FROM) + offset);
const commit = (n: number, offset: number, subject = `change ${n}`): SeenCommit => ({ sha: sha(n + 1), date: day(offset), subject });

/** `days` days of history with every commit listed. One tree is compared unless more are given. */
function listed(days: number, offsets: readonly number[], more: Partial<SnapshotBuildInput> & { merges?: readonly number[] } = {}): SnapshotBuildInput {
  const { merges = [], ...rest } = more;
  return {
    repo: "owner/name", head: HEAD, from: FROM, asOf: day(days - 1), stepDays: 10, calls: 9, short: false, tags: [],
    compared: [{ ring: 0, files: ["src/a.ts"] }],
    history: { every: true, commits: offsets.map((offset, n) => commit(n, offset)), merges: merges.map(day) },
    ...rest,
  };
}

/** A history that was only counted: one step of `stepDays` for each count. */
function counted(counts: readonly number[], stepDays: number, more: Partial<SnapshotBuildInput> & { numbered?: readonly { count: number; commit: SeenCommit }[] } = {}): SnapshotBuildInput {
  const { numbered = [], ...rest } = more;
  const days = counts.length * stepDays;
  return {
    repo: "owner/name", head: HEAD, from: FROM, asOf: day(days - 1), stepDays, calls: 30, short: false, tags: [],
    compared: [{ ring: 0, files: ["src/a.ts"] }],
    history: { every: false, counts, first: commit(0, 0), latest: commit(1, days - 1), numbered },
    ...rest,
  };
}

const marked = (recording: StoryRecording, mark: string) => recording.moments.filter((moment) => moment.mark === mark);
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

describe("planSnapshots", () => {
  const daily = Array.from({ length: 100 }, (_, n) => ({ date: day(n), tree: `t${n}` }));

  it("takes the shortest step that needs at most the trees asked for", () => {
    const ten = planSnapshots(FROM, day(99), daily, 10);
    expect(ten.stepDays).toBe(10);
    // The tree of a step is the one at its end.
    expect(ten.trees).toEqual(Array.from({ length: 10 }, (_, ring) => ({ ring, tree: `t${ring * 10 + 9}` })));
    // Eleven allowed: steps of nine days would need twelve.
    expect(planSnapshots(FROM, day(99), daily, 11).stepDays).toBe(10);
    expect(planSnapshots(FROM, day(99), daily, 12).stepDays).toBe(9);
    // Never finer than 92 rings can hold.
    expect(planSnapshots(FROM, day(99), daily, 1_000).stepDays).toBe(2);
  });

  it("asks for at least one tree even when none can be afforded", () => {
    for (const most of [1, 0, -7]) {
      const plan = planSnapshots(FROM, day(99), daily, most);
      expect(plan).toEqual({ stepDays: 100, trees: [{ ring: 0, tree: "t99" }] });
    }
  });

  it("does not read a step in which the tree did not change", () => {
    const line = daily.map(({ date }, n) => ({ date, tree: n < 50 ? "before" : "after" }));
    expect(planSnapshots(FROM, day(99), line, 2)).toEqual({ stepDays: 2, trees: [{ ring: 0, tree: "before" }, { ring: 25, tree: "after" }] });
  });

  it("keeps the line in order when a clock ran backwards", () => {
    const line = [[0, "a"], [10, "b"], [5, "c"], [12, "d"]].map(([offset, tree]) => ({ date: day(offset as number), tree: tree as string }));
    expect(planSnapshots(FROM, day(19), line, 26)).toEqual({ stepDays: 1, trees: [{ ring: 0, tree: "a" }, { ring: 10, tree: "c" }, { ring: 12, tree: "d" }] });
  });

  it("plans a history of one day", () => {
    const line = ["x", "y", "z"].map((tree) => ({ date: FROM, tree }));
    expect(planSnapshots(FROM, FROM, line, 26)).toEqual({ stepDays: 1, trees: [{ ring: 0, tree: "z" }] });
  });
});

describe("planCounts", () => {
  it("cuts the days into equal steps, the last one short, and never more than asked", () => {
    const plan = planCounts(FROM, day(99), 19);
    expect(plan.stepDays).toBe(6);
    expect(plan.ends).toHaveLength(17);
    expect(plan.ends.slice(0, 2)).toEqual(["2020-01-06", "2020-01-12"]);
    expect(plan.ends.slice(-2)).toEqual([day(95), day(99)]);
    expect(planCounts(FROM, FROM, 19)).toEqual({ stepDays: 1, ends: [FROM] });
  });
});

describe("buildSnapshotRecording: rings", () => {
  it("adds the rings up to the commits, each commit in the step of its day", () => {
    const recording = buildSnapshotRecording(listed(40, [0, 9, 10, 10, 29, 39], { merges: [15, 16] }));
    expect(recording.rings.map((ring) => ring.commits)).toEqual([2, 2, 1, 1]);
    expect(recording.commits).toBe(6);
    expect(recording.merges).toBe(2);
  });

  it("takes the counts as given when commits were only counted", () => {
    const recording = buildSnapshotRecording(counted([4, 0, 7, 2], 10));
    expect(recording.rings.map((ring) => ring.commits)).toEqual([4, 0, 7, 2]);
    expect(recording.commits).toBe(13);
    expect(recording.merges).toBe(0);
  });

  it("touches exactly the files that differ, in the step and the area where they are", () => {
    const compared: StoryComparison[] = [
      { ring: 0, files: ["src/a.ts", "src/b.ts", "README.md"] },
      { ring: 2, files: ["docs/x.md", "docs/y.md", "src/a.ts"] },
      { ring: 3, files: [] },
    ];
    const recording = buildSnapshotRecording(listed(40, [0, 25, 35], { compared }));
    expect(recording.rings.map((ring) => sum(ring.touches))).toEqual([3, 0, 3, 0]);
    expect(recording.rings[1]!.touches).toEqual([]);
    expect(recording.rings[3]!.touches).toEqual([]);
    expect(recording.rings[0]!.touches).toHaveLength(STORY_BINS);
    const inArea = (ring: number, label: string) => {
      const area = recording.areas.find((entry) => entry.label === label)!;
      return sum(recording.rings[ring]!.touches.slice(area.from, area.to));
    };
    expect([inArea(0, "src/"), inArea(0, "(top level)"), inArea(2, "src/"), inArea(2, "docs/"), inArea(2, "(top level)")]).toEqual([2, 1, 1, 2, 0]);
    expect(Object.fromEntries(recording.areas.map((area) => [area.label, area.touches]))).toEqual({ "src/": 3, "(top level)": 1, "docs/": 2 });
    // The same file is the same direction every time it changes.
    const src = recording.areas.find((entry) => entry.label === "src/")!;
    const bins = (ring: number) => recording.rings[ring]!.touches.flatMap((count, bin) => (count && bin >= src.from && bin < src.to ? [bin] : []));
    expect(bins(0)).toContain(bins(2)[0]);
  });
});

describe("arrivals", () => {
  const compared: StoryComparison[] = [
    { ring: 0, files: ["src/a.ts", "src/b.ts"] },
    { ring: 2, files: ["src/a.ts"] },
    { ring: 5, files: ["docs/x.md", "docs/y.md"] },
  ];
  const input = listed(60, [0, 25, 52, 59], { compared });
  const arrival: SeenCommit = { sha: "d".repeat(40), date: day(52), subject: "Write the manual" };

  it("names the areas that came later, with the last day each was missing and the day it was seen", () => {
    expect(findStoryArrivals(input)).toEqual([{ label: "docs/", missing: day(29), seen: day(59) }]);
  });

  it("gives an area its moment only when its first commit is known, and says when it was still missing", () => {
    const without = buildSnapshotRecording(input);
    expect(marked(without, "area")).toEqual([]);
    expect(without.areas.find((area) => area.label === "docs/")!.since).toBe(day(59));

    const recording = buildSnapshotRecording({ ...input, arrivals: new Map([["docs/", arrival]]) });
    const docs = recording.areas.find((area) => area.label === "docs/")!;
    expect(docs.since).toBe("2020-02-22");
    const [moment] = marked(recording, "area");
    expect(moment).toMatchObject({
      date: "2020-02-22", title: "docs/ appears", quote: "Write the manual", origin: "derived",
      url: `https://github.com/owner/name/commit/${"d".repeat(40)}`,
      detail: "docs/ was not there on 30 Jan 2020. This is the first commit after that day that changed a file in it.",
    });
    expect(moment!.bin).toBeGreaterThanOrEqual(docs.from);
    expect(moment!.bin).toBeLessThan(docs.to);
  });

  it("says nothing of an area that was there from the start, even with a commit offered", () => {
    const recording = buildSnapshotRecording({ ...input, arrivals: new Map([["src/", arrival]]) });
    expect(marked(recording, "area")).toEqual([]);
  });
});

describe("silences when every commit is known", () => {
  it("finds a silence to the day and the commit that ends it", () => {
    const recording = buildSnapshotRecording(listed(200, [0, 40, 41, 180, 199]));
    expect(marked(recording, "quiet").map(({ date, until, title }) => [date, until, title])).toEqual([
      [day(1), day(39), "No commits for 39 days"],
      [day(42), day(179), "No commits for 138 days"],
    ]);
    expect(marked(recording, "return").map((moment) => [moment.date, moment.url])).toEqual([
      [day(40), `https://github.com/owner/name/commit/${sha(2)}`],
      [day(180), `https://github.com/owner/name/commit/${sha(4)}`],
    ]);
  });

  it("lets a merge commit break a silence", () => {
    const quietDays = (merges: number[]) => marked(buildSnapshotRecording(listed(62, [0, 61], { merges })), "quiet").map((moment) => [moment.date, moment.until]);
    expect(quietDays([])).toEqual([[day(1), day(60)]]);
    expect(quietDays([30])).toEqual([[day(1), day(29)], [day(31), day(60)]]);
  });

  it("starts at three weeks and no sooner", () => {
    const quiets = (gap: number) => marked(buildSnapshotRecording(listed(gap + 2, [0, gap + 1])), "quiet").length;
    expect(quiets(20)).toBe(0);
    expect(quiets(21)).toBe(1);
  });

  it("names the last working day when the silence runs to the end", () => {
    const [quiet] = marked(buildSnapshotRecording(listed(100, [0, 10])), "quiet");
    expect(quiet).toMatchObject({ date: day(11), until: day(99), title: "No commits since 11 Jan 2020" });
  });
});

describe("silences when commits were only counted", () => {
  it("finds them only as whole steps without a new commit, and names no return", () => {
    const recording = buildSnapshotRecording(counted([5, 1, 0, 0, 1, 3], 30));
    expect(marked(recording, "quiet").map(({ date, until, title, detail }) => ({ date, until, title, detail }))).toEqual([{
      date: day(60), until: day(119), title: "No commits for 60 days",
      detail: "GitHub counts as many commits at the end of these days as at the start. The silence may be longer at both ends.",
    }]);
    expect(marked(recording, "return")).toEqual([]);
    // Not even when the one commit that is dated falls on the first day after the gap.
    const history: SnapshotBuildInput["history"] = { every: false, counts: [5, 0, 0, 1], first: commit(0, 0), latest: commit(1, 90), numbered: [] };
    expect(marked(buildSnapshotRecording({ ...counted([5, 0, 0, 1], 30), history }), "return")).toEqual([]);
    // The same gap, with the commits listed, does have a return.
    expect(marked(buildSnapshotRecording(listed(180, [0, 45, 130, 179])), "return").length).toBeGreaterThan(0);
  });

  it("never calls a step with one commit silent, however long the step", () => {
    const recording = buildSnapshotRecording(counted([3, 1, 1, 3], 200));
    expect(marked(recording, "quiet")).toEqual([]);
    expect(recording.chapters.map((chapter) => chapter.line).join(" ")).not.toContain("No commits");
  });

  it("does not claim to know the last working day of a silence at the end", () => {
    const [quiet] = marked(buildSnapshotRecording(counted([4, 2, 0, 0], 30)), "quiet");
    expect(quiet).toMatchObject({ date: day(60), until: day(119), title: "No commits for 60 days" });
  });
});

describe("counted commits", () => {
  const numbered = (offset: number) => [{ count: 100, commit: commit(7, offset, "the hundredth") }];
  const counts = (offset: number) => marked(buildSnapshotRecording(counted([60, 40, 60], 30, { numbered: numbered(offset) })), "count");

  it("keeps a numbered commit that the dates can hold", () => {
    expect(counts(45).map((moment) => [moment.id, moment.date, moment.title])).toEqual([["count-100", day(45), "The 100th commit"]]);
  });

  it("drops a numbered commit that contradicts the dates", () => {
    // Only 60 commits are counted by the end of the first step, so the 100th cannot be in it.
    expect(counts(15)).toEqual([]);
    expect(counts(-1)).toEqual([]);
    expect(counts(90)).toEqual([]);
  });

  it("counts the listed commits itself, merge commits left out", () => {
    const recording = buildSnapshotRecording(listed(150, Array.from({ length: 120 }, (_, n) => n), { merges: [0, 1, 2] }));
    expect(marked(recording, "count").map((moment) => [moment.id, moment.url])).toEqual([["count-100", `https://github.com/owner/name/commit/${sha(100)}`]]);
  });
});

describe("what a recording says about how it was read", () => {
  it("says only partly read exactly when commits were counted", () => {
    const whole = buildSnapshotRecording(listed(40, [0, 39]));
    const part = buildSnapshotRecording(counted([4, 4], 30));
    expect(whole.reading).toEqual({ from: "github-api", on: day(39), calls: 9, every: true, compared: 1, short: false });
    expect(part.reading).toEqual({ from: "github-api", on: day(59), calls: 30, every: false, compared: 1, short: false });
    expect(whole.limitations.join(" ")).not.toMatch(/only partly read/iu);
    expect(whole.limitations).toContain("Every commit was read: its date and its subject.");
    expect(whole.limitations).toContain("Merge commits are not counted.");
    expect(part.limitations).toContain("Only partly read: the commits were not listed, and GitHub was asked how many there were at 2 dates.");
    expect(part.limitations).toContain("Merge commits are counted, because GitHub's own count includes them.");
    expect(part.limitations.join(" ")).not.toContain("Every commit was read");
    expect(part.limitations.join(" ")).not.toContain("Few questions");
    expect(buildSnapshotRecording({ ...counted([4, 4], 30), short: true }).limitations.join(" ")).toContain("Few questions were left");
  });

  it("holds no address, mention or at sign, whatever the source says", () => {
    const subjects = ["thanks jane.doe@example.invalid", "ping @someone", "plain words"];
    const commits = Array.from({ length: 60 }, (_, n) => commit(n, n * 2, subjects[n % 3]!));
    const files = ["@scope/pkg/index.ts", "src/jane@example.invalid.ts", "src/a.ts"];
    const recording = buildSnapshotRecording(listed(120, [], {
      history: { every: true, commits, merges: [] },
      compared: [{ ring: 0, files }, { ring: 5, files: ["@late/area/x.ts", "docs/a.md"] }],
      arrivals: new Map([["docs/", commit(100, 55, "by @someone")]]),
      tags: [{ name: "pkg@1.0.0", date: day(50), sha: sha(26) }, { name: "v2.0.0", date: day(80), sha: sha(41) }],
    }));
    expect(JSON.stringify(recording)).not.toContain("@");
    expect(marked(recording, "release").map((moment) => moment.title)).toEqual(["Version 2.0.0"]);
    expect(marked(recording, "area")).toHaveLength(1);
  });

  it("passes the recording check, covers the span with chapters and takes the owner's words", () => {
    const offsets = Array.from({ length: 300 }, (_, n) => (n < 200 ? n : 600 + n));
    const compared: StoryComparison[] = [{ ring: 0, files: ["src/a.ts"] }, { ring: 8, files: ["docs/a.md", "src/b.ts"] }];
    for (const input of [listed(920, offsets, { compared }), counted([80, 90, 0, 0, 0, 40, 120, 3, 1, 60], 92, { compared })]) {
      const recording = buildSnapshotRecording(input);
      expect(parseStoryRecording(JSON.parse(JSON.stringify(recording)))).toEqual(recording);
      expect(JSON.stringify(recording).length).toBeLessThan(MAX_STORY_RECORDING_BYTES);
      expect(recording.chapters.length).toBeGreaterThan(1);
      expect(recording.chapters[0]!.from).toBe(recording.span.from);
      expect(recording.chapters.at(-1)!.to).toBe(recording.span.to);
      recording.chapters.slice(1).forEach((chapter, index) => expect(storyDay(chapter.from)).toBe(storyDay(recording.chapters[index]!.to) + 1));
      expect(sum(recording.chapters.map((chapter) => chapter.commits))).toBe(recording.commits);

      const added = addDeclaredStory(recording, {
        schemaVersion: 1, kind: "commitatlas-story", repo: "owner/name",
        events: [{ date: day(100), kind: "milestone", title: "The reason it began" }],
      });
      expect(marked(added, "declared").map((moment) => moment.title)).toEqual(["The reason it began"]);
      expect(added.reading).toEqual(recording.reading);
      expect(added.limitations.slice(0, -1)).toEqual(recording.limitations);
    }
  });
});

describe("bad input", () => {
  const good = listed(40, [0, 39], { compared: [{ ring: 0, files: ["a"] }, { ring: 2, files: ["b"] }] });
  const commits = (list: SeenCommit[]): SnapshotBuildInput => ({ ...good, history: { every: true, commits: list, merges: [] } });

  it("is a usable input to begin with", () => {
    expect(() => buildSnapshotRecording(good)).not.toThrow();
  });

  it("refuses trees out of order, twice over, outside the steps or missing", () => {
    for (const compared of [
      [{ ring: 2, files: ["a"] }, { ring: 0, files: ["b"] }],
      [{ ring: 1, files: ["a"] }, { ring: 1, files: ["b"] }],
      [{ ring: 4, files: ["a"] }],
      [{ ring: -1, files: ["a"] }],
      [],
    ]) expect(() => buildSnapshotRecording({ ...good, compared })).toThrow("compared trees in order of time");
  });

  it("refuses the wrong number of counts and counts that are none", () => {
    const base = counted([1, 2, 3], 10);
    for (const counts of [[1, 2], [1, 2, 3, 4], [1, -1, 3], [1, 1.5, 3]]) {
      const history = { ...(base.history as Extract<SnapshotBuildInput["history"], { every: false }>), counts };
      expect(() => buildSnapshotRecording({ ...base, history })).toThrow("one count for each step");
    }
  });

  it("refuses a commit outside the days or without a full hash", () => {
    expect(() => buildSnapshotRecording(commits([commit(0, -1)]))).toThrow("inside the recording");
    expect(() => buildSnapshotRecording(commits([commit(0, 40)]))).toThrow("inside the recording");
    expect(() => buildSnapshotRecording(commits([{ sha: "abc1234", date: FROM, subject: "x" }]))).toThrow("inside the recording");
    expect(() => buildSnapshotRecording(commits([{ sha: sha(1), date: "2020-02-30", subject: "x" }]))).toThrow("inside the recording");
    expect(() => buildSnapshotRecording(commits([]))).toThrow("inside the recording");
    const base = counted([1, 2], 10);
    const history = { ...(base.history as Extract<SnapshotBuildInput["history"], { every: false }>), latest: commit(1, 20) };
    expect(() => buildSnapshotRecording({ ...base, history })).toThrow("inside the recording");
  });

  it("refuses a bad name, head or span", () => {
    expect(() => buildSnapshotRecording({ ...good, repo: "owner" })).toThrow("owner/name");
    expect(() => buildSnapshotRecording({ ...good, head: "abc" })).toThrow("full commit hash");
    expect(() => buildSnapshotRecording({ ...good, asOf: "2019-12-31" })).toThrow("real first and last days");
    expect(() => buildSnapshotRecording({ ...good, from: "2020-13-01" })).toThrow("real first and last days");
  });
});

describe("a project whose file list GitHub cuts short", () => {
  const src = Array.from({ length: 200 }, (_, n) => `src/f${n}.ts`);
  const docs = Array.from({ length: 300 }, (_, n) => `docs/f${n}.md`);
  const shared = (more: Partial<SnapshotBuildInput> = {}) => buildSnapshotRecording(counted([40, 10, 30, 0, 60, 50, 90], 100, {
    compared: [{ ring: 0, files: src }, { ring: 4, files: docs, over: [1, 2, 3, 4] }], cut: true, ...more,
  }));

  it("shares a difference out over the steps between, by their commits, and loses no file", () => {
    const { rings } = shared();
    expect(rings.map(({ touches }) => sum(touches)).slice(0, 4)).toEqual([200, expect.any(Number), expect.any(Number), 0]);
    const [one, two, , four] = rings.slice(1, 5).map(({ touches }) => sum(touches));
    expect(one! + two! + four!).toBe(300);
    // 10, 30 and 60 of 100 commits; a file is never split, so each direction may round by one.
    expect(Math.abs(one! - 30)).toBeLessThan(25);
    expect(Math.abs(two! - 90)).toBeLessThan(25);
    expect(Math.abs(four! - 180)).toBeLessThan(25);
  });

  it("claims nothing about a place after the last whole list, and says so", () => {
    const recording = shared();
    expect(parseStoryRecording(recording)).toEqual(recording);
    expect(recording.reading!.filesTo).toBe(day(499));
    expect(recording.rings.slice(5).map(({ commits, touches }) => [commits, touches])).toEqual([[50, []], [90, []]]);
    for (const { to, line } of recording.chapters) if (to > day(499)) expect(line).not.toMatch(/change/u);
    expect(recording.limitations.join(" ")).toMatch(/After 14 May 2021 its file list is longer/u);
    expect(recording.limitations.join(" ")).toMatch(/spread over the steps up to it/u);
    expect(shared({ cut: false }).reading).not.toHaveProperty("filesTo");
  });

  it("does not call the last step the busiest when late merges are counted in it", () => {
    const at = (byCommit: boolean, counts: readonly number[]) => {
      const base = counted(counts, 100);
      return marked(buildSnapshotRecording({ ...base, history: { ...base.history, byCommit } as SnapshotBuildInput["history"] }), "busiest").length;
    };
    expect([at(false, [10, 10, 10, 90]), at(true, [10, 10, 10, 90]), at(true, [10, 90, 10, 10])]).toEqual([1, 0, 1]);
  });

  it("does not state a shared number of commits as counted", () => {
    const base = counted([10, 10, 90, 10], 100);
    const at = (guessed: readonly number[]) => buildSnapshotRecording({ ...base, history: { ...base.history, guessed } as SnapshotBuildInput["history"] });
    expect(at([]).reading).not.toHaveProperty("counted");
    expect(at([0]).reading!.counted).toBe(3);
    // The third step begins at the end of the second one and ends at its own.
    expect([[], [0], [1], [2]].map((guessed) => marked(at(guessed), "busiest").length)).toEqual([1, 1, 0, 0]);
    const lines = (guessed: readonly number[]) => at(guessed).chapters.map(({ line }) => line).join(" ");
    expect(lines([])).not.toMatch(/About/u);
    const { chapters } = at([]);
    if (chapters.length > 1) expect(lines([0, 1, 2])).toMatch(/About \d/u);
    expect(chapters.length).toBeGreaterThan(1);
  });

  it("refuses steps that are not between the two lists", () => {
    for (const over of [[0, 4], [1, 2], [2, 1, 4], [1, 4, 5]]) {
      expect(() => shared({ compared: [{ ring: 0, files: src }, { ring: 4, files: docs, over }] })).toThrow("compared trees in order of time");
    }
  });
});
