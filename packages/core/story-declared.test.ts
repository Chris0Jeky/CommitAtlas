import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_DECLARED_MOMENTS, addDeclaredStory, isDeclaredStory } from "./src/story-declared.js";
import { parseStoryRecording } from "./src/story-recording.js";
import { MAX_STORY_MOMENTS } from "./src/story.js";

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const kilo = parseStoryRecording(read("../../lib/story/recordings/antirez--kilo.json"));
const d3 = parseStoryRecording(read("../../lib/story/recordings/d3--d3.json"));
const story = (events: object[], repo = "d3/d3") => ({ schemaVersion: 1, kind: "commitatlas-story", repo, title: "How it came together", events });

describe("addDeclaredStory", () => {
  it("reads both shapes the static generator writes and reads", () => {
    const fixtures = "../static/tests/fixtures/story/";
    for (const file of ["expected.story.json", "history.json"]) {
      const input = read(`${fixtures}${file}`);
      expect(isDeclaredStory(input)).toBe(true);
      const own = { ...kilo, repo: "octocat/atlas", moments: kilo.moments.map((moment) => ({ ...moment, url: moment.url!.replace(kilo.repo, "octocat/atlas") })) };
      const added = addDeclaredStory(own, input).moments.filter((moment) => moment.origin === "declared");
      expect(added.map((moment) => moment.title)).toContain("First prototype renders one card");
      expect(added.map((moment) => moment.title)).not.toContain("Latest public push");
    }
    expect(isDeclaredStory(d3)).toBe(false);
  });

  it("marks every entry as the owner's, keeps the history, and says so in the limits", () => {
    const result = addDeclaredStory(d3, story([
      { date: "2012-05-05", kind: "note", title: "A note without a source", origin: "declared" },
      { date: "2012-06-06", kind: "change", title: "Seen by the snapshot", origin: "observed" },
      { date: "1999-01-01", kind: "milestone", title: "Before the history began", origin: "declared" },
    ]));
    expect(result.moments.filter((moment) => moment.origin === "declared")).toEqual([
      { id: "declared-1", date: "2012-05-05", mark: "declared", origin: "declared", title: "A note without a source", url: null, bin: null },
    ]);
    expect(result.moments.filter((moment) => moment.origin !== "declared").length).toBe(Math.min(d3.moments.length, MAX_STORY_MOMENTS - 1));
    expect(result.limitations.at(-1)).toBe("One moment was written by the repository's owner and not checked against Git. 1 more entry is not shown.");
    expect(result).toMatchObject({ rings: d3.rings, areas: d3.areas, chapters: d3.chapters, commits: d3.commits });
  });

  it("lets the owner's words take the place of a release Git also names, whatever the letter case", () => {
    const release = d3.moments.find((moment) => moment.mark === "release")!;
    const result = addDeclaredStory(d3, story([{ date: release.date, kind: "release", title: "The one that changed everything", url: release.url!.replace("d3/d3", "D3/d3") }], "D3/d3"));
    expect(result.moments.filter((moment) => moment.url === release.url).map((moment) => moment.title)).toEqual(["The one that changed everything"]);
  });

  it("never lets the owner's words crowd out the first and the latest commit", () => {
    const events = Array.from({ length: 40 }, (_, index) => ({ date: `2012-0${1 + (index % 9)}-15`, kind: index < 5 ? "milestone" : "note", title: `Entry ${index}`, detail: "word ".repeat(99) }));
    const result = addDeclaredStory(d3, story(events));
    const declared = result.moments.filter((moment) => moment.origin === "declared");
    expect(result.moments.length).toBeLessThanOrEqual(MAX_STORY_MOMENTS);
    expect(declared.length).toBe(MAX_DECLARED_MOMENTS);
    expect(declared.map((moment) => moment.title)).toEqual(expect.arrayContaining(["Entry 0", "Entry 4"]));
    expect(result.moments[0]!.mark).toBe("first");
    expect(result.moments.at(-1)!.mark).toBe("latest");
  });

  it("refuses another repository's story, a source outside the repository, hidden characters and a second helping", () => {
    const entry = { date: "2012-05-05", kind: "note", title: "Fine" };
    expect(() => addDeclaredStory(d3, story([entry], "someone/else"))).toThrow("not about d3/d3");
    for (const url of ["https://example.com/d3/d3", "https://github.com/d3/d3-other/issues/1", "javascript:alert(1)"]) {
      expect(() => addDeclaredStory(d3, story([{ ...entry, url }]))).toThrow("inside the repository");
    }
    expect(() => addDeclaredStory(d3, story([{ ...entry, title: "abc\u202edef" }]))).toThrow();
    expect(() => addDeclaredStory(d3, story([{ ...entry, date: "1999-01-01" }]))).toThrow("No entry");
    expect(() => addDeclaredStory(d3, story([{ ...entry, detail: "Thanks @example" }]))).toThrow("holds an @");
    expect(() => addDeclaredStory(d3, story([{ ...entry, url: "https://github.com/d3/d3/issues?q=reader@example.test" }]))).toThrow("holds an @");
    expect(addDeclaredStory(d3, story([entry, { ...entry, title: "me@localhost" }])).limitations.at(-1)).toContain("1 more entry is not shown");
    expect(() => addDeclaredStory(addDeclaredStory(d3, story([entry])), story([entry]))).toThrow("already");
    expect(() => addDeclaredStory(d3, { kind: "commitatlas-story" })).toThrow("Not a commitatlas-story v1 file");
  });
});
