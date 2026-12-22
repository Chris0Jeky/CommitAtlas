import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { parseStoryRecording } from "@commit-atlas/core/story-recording";
import { STORIES, findStory } from "./catalog";
import { drawStoryChart, drawStorySea } from "./charts";
import { INDEXABLE_PAGES } from "../site";
import { STORY_CHARTS, STORY_SEAS, type StorySea, storyMarkdown, storyMomentPicturePath, storyPath, storyPicturePath } from "./pictures";

const tracked = (path: string) => new URL(`../../public${path}`, import.meta.url);

for (const { recording, about } of STORIES) {
  test(`${recording.repo}: the recording is valid and holds no author or address`, () => {
    assert.deepEqual(parseStoryRecording(structuredClone(recording)), recording);
    assert.ok(about.length > 0);
    assert.doesNotMatch(JSON.stringify(recording), /[\w.+-]+@[\w-]+\.[a-z]{2,}|"(?:author|committer|email)"/iu);
  });
  test(`${recording.repo}: the tracked charts are what the recording draws today`, () => {
    for (const chart of STORY_CHARTS) {
      const path = storyPicturePath(recording.repo, chart);
      assert.equal(readFileSync(tracked(path), "utf8").replace(/\r\n/gu, "\n"), drawStoryChart(recording, chart), `${path} is stale: run npm run story:charts`);
    }
  });
  test(`${recording.repo}: the photographs exist and stay small enough for a phone`, () => {
    for (const picture of ["scene", "share"] as const) {
      const file = tracked(storyPicturePath(recording.repo, picture));
      assert.ok(existsSync(file), `${file.pathname} is missing: run scripts/story-pictures.mjs`);
      assert.ok(statSync(file).size < 260_000, `${file.pathname} is too heavy`);
      assert.ok(statSync(file).size > 20_000, `${file.pathname} is a picture of nothing`);
    }
  });
  test(`${recording.repo}: every moment has its photograph, and no photograph is left of a moment that is gone`, () => {
    const names = recording.moments.map((moment) => storyMomentPicturePath(recording.repo, moment).split("/").at(-1)!);
    const folder = tracked(storyMomentPicturePath(recording.repo, recording.moments[0]!).replace(/[^/]+$/u, ""));
    assert.deepEqual(readdirSync(folder).toSorted(), names.toSorted(), "run scripts/story-pictures.mjs --only moments");
    for (const name of names) {
      const { size } = statSync(new URL(name, folder));
      assert.ok(size > 20_000 && size < 120_000, `${name} is ${size} bytes: empty or too heavy`);
    }
  });
}

test("the tracked seas hold every story as it is recorded today", () => {
  for (const sea of Object.keys(STORY_SEAS) as StorySea[]) {
    const drawn = drawStorySea(STORIES.map(({ recording }) => recording), sea);
    assert.equal(readFileSync(tracked(STORY_SEAS[sea].path), "utf8").replace(/\r\n/gu, "\n"), drawn, `${STORY_SEAS[sea].path} is stale: run npm run story:charts`);
    assert.ok(gzipSync(drawn).length < 75_000, `${sea} is too heavy for a phone`);
  }
});

test("every story is listed for search engines, once", () => {
  const listed = INDEXABLE_PAGES.filter((page) => page.startsWith("/story/"));
  assert.deepEqual(listed.toSorted(), STORIES.map(({ recording }) => storyPath(recording.repo)).toSorted());
});

test("a story is found whatever the letter case, and an unknown one is not made up", () => {
  assert.equal(findStory("GIT", "Git")?.recording.repo, "git/git");
  assert.equal(findStory("octocat", "nothing"), null);
});

test("the README Markdown points at tracked files and at the playable story", () => {
  for (const readme of ["grow", "still"] as const) {
    const markdown = storyMarkdown(STORIES[0]!.recording, readme, "https://example.test");
    const urls = [...markdown.matchAll(/(?:href|src|srcset)="([^"]+)"/gu)].map((match) => new URL(match[1]!));
    assert.deepEqual(urls.map((url) => url.origin), Array(readme === "grow" ? 5 : 3).fill("https://example.test"));
    assert.equal(urls[0]!.pathname, "/story/git/git");
    for (const url of urls.slice(1)) assert.ok(existsSync(tracked(url.pathname)), url.pathname);
    const calm = [...markdown.matchAll(/<source media="[^"]*reduced-motion[^"]*" srcset="([^"]+)"/gu)].map((match) => match[1]);
    assert.equal(calm.length, readme === "grow" ? 2 : 0);
    assert.ok(calm.every((url) => !url!.includes("-grow")), "a reader who prefers less motion gets the still chart");
    assert.ok(markdown.lastIndexOf("reduced-motion") < markdown.indexOf("-grow") || readme === "still", "and it is offered first");
    assert.equal(markdown.includes("-grow"), readme === "grow");
  }
});
