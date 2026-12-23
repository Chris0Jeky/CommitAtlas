import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_STORY_RECORDING_BYTES, STORY_BINS, storyDate, storyDay } from "./src/story.js";
import { buildStoryRecording, quoteSubject, missingMajors, stringifyStoryRecording, versionWeight, type RecordedCommit } from "./src/story-build.js";
import { parseStoryRecording } from "./src/story-recording.js";

const HEAD = "a".repeat(40);
const sha = (n: number) => n.toString(16).padStart(40, "0");
const plus = (date: string, days: number) => storyDate(storyDay(date) + days);
function commit(n: number, date: string, subject = `change ${n}`, files: string[] = [`src/file${n % 7}.ts`]): RecordedCommit {
  return { sha: sha(n + 1), date, subject, files };
}
function history(count = 200): RecordedCommit[] {
  return Array.from({ length: count }, (_, n) => commit(n, plus("2020-01-01", n * 3), `change ${n}`,
    [`${["src", "docs", "tests"][n % 3]}/file${n % 11}.ts`, ...(n % 5 === 0 ? ["README.md"] : [])]));
}
const build = (commits: RecordedCommit[], more: { merges?: string[]; asOf?: string; tags?: { name: string; sha: string; date: string }[] } = {}) =>
  buildStoryRecording({ repo: "owner/name", head: HEAD, commits, merges: more.merges ?? [], tags: more.tags ?? [], asOf: more.asOf ?? "2021-12-31" });

describe("buildStoryRecording", () => {
  it("adds the rings up to the commits and covers every direction with areas", () => {
    const recording = build(history());
    expect(parseStoryRecording(recording)).toEqual(recording);
    expect(recording.rings.reduce((sum, ring) => sum + ring.commits, 0)).toBe(200);
    expect(recording.areas[0]!.from).toBe(0);
    expect(recording.areas.at(-1)!.to).toBe(STORY_BINS);
    for (const area of recording.areas) expect(area.to - area.from).toBeGreaterThanOrEqual(3);
    const touched = recording.rings.reduce((sum, ring) => sum + ring.touches.reduce((a, b) => a + b, 0), 0);
    expect(touched).toBe(recording.areas.reduce((sum, area) => sum + area.touches, 0));
  });

  it("records silence after the last commit as empty rings up to the as-of day", () => {
    const recording = build(history(20), { asOf: "2022-06-30" });
    expect(recording.span.to).toBe("2022-06-30");
    expect(recording.rings.at(-1)).toEqual({ commits: 0, touches: [] });
    expect(recording.chapters.at(-1)!.to).toBe("2022-06-30");
    expect(recording.moments.some((moment) => moment.mark === "quiet" && moment.title.startsWith("No commits since"))).toBe(true);
  });

  it("refuses a merge dated after the last day, as it refuses a commit", () => {
    expect(() => build([commit(1, "2020-01-01")], { merges: ["2020-04-01"], asOf: "2020-03-31" })).toThrow(/merge is dated after 2020-03-31/u);
  });

  it("accepts from an opened file only a source that fits the moment, and no address", () => {
    const recording = build(history(20), { asOf: "2022-06-30" });
    const change = (mark: string, fields: object) => ({ ...recording, moments: recording.moments.map((moment) => (moment.mark === mark ? { ...moment, ...fields } : moment)) });
    expect(() => parseStoryRecording(change("first", { url: "https://github.com/owner/name/issues/new" }))).toThrow(/must open the commit/u);
    expect(() => parseStoryRecording(change("quiet", { url: "https://github.com/owner/name/commits?since=2020-01-01&until=2020-01-02" }))).toThrow(/must open the commit/u);
    expect(() => parseStoryRecording(change("first", { origin: "declared" }))).toThrow(/declared/u);
    expect(() => parseStoryRecording(change("latest", { mark: "count", id: "count-50000" }))).toThrow(/before the recording holds/u);
    expect(() => parseStoryRecording(change("latest", { mark: "count", id: "count-soon" }))).toThrow(/before the recording holds/u);
    expect(() => parseStoryRecording(change("first", { mark: "count", id: "count-20" }))).toThrow(/before the recording holds/u);
    for (const field of ["title", "quote", "detail"]) {
      expect(() => parseStoryRecording(change("first", { [field]: "Thanks to someone@example.invalid" }))).toThrow(/person or an address/u);
    }
  });

  it("is deterministic and independent of the input order of equal days", () => {
    expect(stringifyStoryRecording(build(history()))).toBe(stringifyStoryRecording(build(history())));
    expect(build([...history()].reverse())).toEqual(build(history()));
  });

  it("builds a one-commit repository and a history that is all on one day", () => {
    const one = build([commit(1, "2021-03-04")], { asOf: "2021-03-04" });
    expect(one.rings).toHaveLength(1);
    expect(one.moments.map((moment) => moment.mark)).toEqual(["first"]);
    expect(one.chapters).toHaveLength(1);
    const sameDay = build(Array.from({ length: 30 }, (_, n) => commit(n, "2021-03-04")), { asOf: "2021-03-04" });
    expect(sameDay.rings).toEqual([{ commits: 30, touches: sameDay.rings[0]!.touches }]);
    expect(sameDay.chapters).toHaveLength(1);
  });

  it("handles commits that change no file", () => {
    const recording = build([commit(1, "2021-03-04", "empty", []), commit(2, "2021-03-05", "empty", [])], { asOf: "2021-03-05" });
    expect(recording.areas).toHaveLength(1);
    expect(recording.rings.every((ring) => ring.touches.length === 0)).toBe(true);
  });

  it("refuses a commit dated after the as-of day and an empty history", () => {
    expect(() => build([commit(1, "2022-01-01")], { asOf: "2021-12-31" })).toThrow(/after 2021-12-31/u);
    expect(() => build([])).toThrow(/at least one commit/u);
  });

  it("quotes a subject only when it is safe to show", () => {
    expect(quoteSubject("Fix the thing")).toBe("Fix the thing");
    expect(quoteSubject("Thanks to someone@example.com")).toBeUndefined();
    expect(quoteSubject("cc @someone")).toBeUndefined();
    expect(quoteSubject("bell\u0007")).toBeUndefined();
    expect(quoteSubject("flip \u202Ethis")).toBeUndefined();
    expect(quoteSubject("lone \uD800 surrogate")).toBeUndefined();
    expect(quoteSubject('say "hi", <b>&amp; \u00e9\u{1F600}')).toBe('say "hi", <b>&amp; \u00e9\u{1F600}');
    const long = quoteSubject(`${"word ".repeat(80)}end`)!;
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith("\u2026")).toBe(true);
    expect(long).not.toMatch(/ \u2026$/u);
  });

  it("keeps the moment but drops the quote for a subject with an at sign, and survives hostile text", () => {
    const hostile = ["a@b.c", '"quoted" \\ back', "line\u2028break", "\u{1F600}".repeat(150), "<script>alert(1)</script>", "</moment>|\u0001\u0002"];
    const commits = history(20).map((entry, index) => ({ ...entry, subject: hostile[index % hostile.length]! }));
    const recording = build(commits, { asOf: "2020-03-01" });
    const text = JSON.stringify(recording);
    expect(recording.moments.find((moment) => moment.mark === "first")!.quote).toBeUndefined();
    expect(text).not.toContain("a@b.c");
    expect(text).not.toContain("\u2028");
    expect(parseStoryRecording(JSON.parse(stringifyStoryRecording(recording)))).toEqual(recording);
  });

  it("keeps paths with an at sign or control characters out of the area labels", () => {
    const commits = history(40).map((entry, index) => ({ ...entry, files: index % 2 ? ["@scope/pkg/index.ts"] : ["bad\u0001dir/file.ts", "src/a.ts"] }));
    const recording = build(commits);
    expect(recording.areas.map((area) => area.label).join("|")).not.toMatch(/@|\p{Cc}/u);
  });

  it("does not say a split folder appears when only a first file directly inside it does", () => {
    const recording = build(Array.from({ length: 60 }, (_, n) => commit(n, plus("2020-01-01", n * 10), "step", [n < 30 ? `src/lib/f${n}.ts` : n % 2 ? "src/index.ts" : "docs/a.md"])));
    const appeared = recording.moments.filter((moment) => moment.mark === "area").map((moment) => moment.title);
    expect(recording.areas.map((area) => area.label)).toEqual(expect.arrayContaining(["src/", "src/lib/"]));
    expect(appeared).toEqual(["docs/ appears"]);
    const late = build(Array.from({ length: 60 }, (_, n) => commit(n, plus("2020-01-01", n * 10), "step", [n < 20 ? "README.md" : "src/index.ts"])));
    expect(late.moments.filter((moment) => moment.mark === "area").map((moment) => moment.title)).toEqual(["src/ appears"]);
  });

  it("chooses releases by weight, spread in time, at most eight, with the tag url encoded", () => {
    const commits = history(300);
    const tags = commits.filter((_, n) => n % 10 === 0).map((entry, n) => ({ name: n % 5 === 0 ? `v${n / 5}.0.0` : `v1.${n}.0`, sha: entry.sha, date: entry.date }));
    tags.push({ name: "v2.0.0-rc1", sha: commits[1]!.sha, date: commits[1]!.date }, { name: "not-a-version", sha: commits[2]!.sha, date: commits[2]!.date });
    const recording = build(commits, { tags, asOf: "2022-12-31" });
    const releases = recording.moments.filter((moment) => moment.mark === "release");
    expect(releases.length).toBeLessThanOrEqual(8);
    expect(releases.length).toBeGreaterThan(2);
    expect(releases.some((moment) => /rc|not-a/u.test(moment.url ?? ""))).toBe(false);
    for (const moment of releases) expect(moment.title).toMatch(/^Version \d/u);
    const days = releases.map((moment) => storyDay(moment.date)).sort((a, b) => a - b);
    for (let index = 1; index < days.length; index += 1) expect(days[index]! - days[index - 1]!).toBeGreaterThanOrEqual(0.02 * 1095);
    expect(versionWeight("v4.0.0")).toEqual({ version: "4.0.0", tier: 0 });
    expect(versionWeight("v0.1")?.tier).toBe(0);
    expect(versionWeight("2.3.0")?.tier).toBe(1);
    expect(versionWeight("v2.3.4")?.tier).toBe(2);
    expect(versionWeight("v2.0.0-rc1")).toBeUndefined();
    expect(versionWeight("curl-8_10_0", "curl")).toEqual({ version: "8.10.0", tier: 1 });
    expect(versionWeight("release-3.0", "curl")).toEqual({ version: "3.0", tier: 0 });
    expect(versionWeight("v8_10_0")).toEqual({ version: "8.10.0", tier: 1 });
    const tagged = build(history(), { tags: [{ name: "name-3_0_0", sha: sha(60), date: plus("2020-01-01", 180) }] });
    expect(tagged.moments.filter((moment) => moment.mark === "release").map((moment) => [moment.title, moment.detail])).toEqual([["Version 3.0.0", "Git tag name-3_0_0."]]);
    for (const name of ["rc-8_24_0", "tiny-curl-8_4_0", "curl-8_10_0-pre1", "curl8_10_0", "8_10.0", "curl-8_10.0", "2026_12_22"]) expect(versionWeight(name, "curl"), name).toBeUndefined();
  });

  it("spells the older major versions like the newest one, and leaves out those it has", () => {
    expect(missingMajors(["v4.2.1", "v4.0.0", "v2.0.0", "nightly"])).toEqual(["v1.0.0", "v3.0.0"]);
    expect(missingMajors(["curl-8_10_0"], "curl").slice(0, 2)).toEqual(["curl-1_0_0", "curl-2_0_0"]);
    expect(missingMajors(["release-3.1"])).toEqual(["release-1.0", "release-2.0", "release-3.0"]);
    expect(missingMajors(["12"])).toHaveLength(11);
    expect(missingMajors(["v3.1.1.2", "v3.1.0"])).toEqual(["v1.0.0", "v2.0.0", "v3.0.0"]);
    for (const names of [[], ["nightly"], ["v0.9.0"], ["2024.1.0"], ["v1.0.0", "v1.4.0"]]) expect(missingMajors(names)).toEqual([]);
  });

  it("finds quiet stretches, counting merges as commits, and the return after one", () => {
    const early = Array.from({ length: 30 }, (_, n) => commit(n, plus("2020-01-01", n)));
    const late = Array.from({ length: 30 }, (_, n) => commit(100 + n, plus("2021-01-01", n)));
    const recording = build([...early, ...late], { merges: ["2020-06-01"], asOf: "2021-01-30" });
    const quiet = recording.moments.filter((moment) => moment.mark === "quiet");
    expect(quiet.map((moment) => moment.title)).toEqual(["No commits for 122 days", "No commits for 213 days"]);
    expect(quiet).toHaveLength(2);
    expect(recording.moments.some((moment) => moment.title === "Work resumes")).toBe(true);
    expect(recording.chapters.map((chapter) => chapter.title)).toContain("The long quiet");
  });

  it("tells a second move to the same place from the first", () => {
    // docs/ grows from a tenth of the work to a half, and then to nearly all of it.
    const stage = (base: number, start: string, docs: number) => Array.from({ length: 300 }, (_, n) =>
      commit(base + n, plus(start, n), `change ${base + n}`, [n % 10 < docs ? `docs/file${n % 5}.md` : `src/file${n % 9}.ts`]));
    const titles = build([...stage(0, "2018-01-01", 1), ...stage(1000, "2018-10-28", 5), ...stage(2000, "2019-08-24", 9)], { asOf: "2020-06-18" })
      .chapters.map((chapter) => chapter.title);
    expect(titles).toContain("Work moves to docs/");
    expect(titles).toContain("More work moves to docs/");
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("keeps every title different and within its limit, however often work moves to a folder with a long name", () => {
    for (const [folder, third] of [["docs", "Yet more work moves to docs/"], ["a-folder-with-a-rather-long-name-indeed", "Steady ground"]] as const) {
      const commits = Array.from({ length: 5 }, (_, step) => Array.from({ length: 270 }, (_, n) =>
        commit(step * 1000 + n, plus("2018-01-01", step * 90 + Math.floor(n / 3)), "change", [n % 10 < 1 + 2 * step ? `${folder}/file${n % 5}.md` : `src/file${n % 9}.ts`]))).flat();
      const recording = build(commits, { asOf: "2019-03-26" });
      const titles = recording.chapters.map((chapter) => chapter.title);
      expect(parseStoryRecording(recording)).toEqual(recording);
      expect(titles).toEqual(["Landfall", `Work moves to ${folder}/`, `More work moves to ${folder}/`, third, "The present shore"]);
    }
  });

  it("gives every chapter in a recording a different title and covers the span without gaps", () => {
    const burst = (start: string, count: number, base: number) => Array.from({ length: count }, (_, n) => commit(base + n, plus(start, Math.floor(n / 4))));
    const recording = build([...burst("2018-01-01", 400, 0), ...burst("2019-03-01", 40, 1000), ...burst("2020-06-01", 400, 2000), ...burst("2021-09-01", 30, 3000)], { asOf: "2022-03-01" });
    const titles = recording.chapters.map((chapter) => chapter.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles[0]).toBe("Landfall");
    expect(recording.chapters.length).toBeGreaterThan(1);
    for (const chapter of recording.chapters) expect(chapter.line).not.toMatch(/[\u2013\u2014]/u);
  });

  it("carries no at sign anywhere in a recording", () => {
    expect(JSON.stringify(build(history()))).not.toContain("@");
  });
});

describe("tracked recordings", () => {
  const dir = new URL("../../lib/story/recordings/", import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith(".json"));
  it("includes the five published repositories", () => {
    expect(files).toEqual(expect.arrayContaining(["git--git.json", "d3--d3.json", "excalidraw--excalidraw.json", "antirez--kilo.json", "Chris0Jeky--CommitAtlas.json"]));
  });
  for (const name of files) {
    it(`${name} parses, fits the size budget and re-serialises identically`, () => {
      const bytes = readFileSync(new URL(name, dir), "utf8");
      expect(Buffer.byteLength(bytes)).toBeLessThanOrEqual(MAX_STORY_RECORDING_BYTES);
      const recording = parseStoryRecording(JSON.parse(bytes));
      expect(stringifyStoryRecording(recording)).toBe(bytes.replaceAll("\r\n", "\n"));
      expect(bytes).not.toMatch(/@/u);
      expect(recording.span.to).toBe("2026-12-22");
    });
  }
});
