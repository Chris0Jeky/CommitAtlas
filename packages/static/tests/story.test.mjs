import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { calculateContributionMetrics } from "@commit-atlas/core";
import {
  MAX_STORY_ARTIFACT_BYTES,
  MAX_STORY_EVENTS,
  MAX_STORY_HISTORY_BYTES,
  buildStory,
  generateStaticFromSnapshot,
  parseStaticConfig,
  parseStoryHistory,
  renderStoryArtifacts,
} from "../dist/index.js";

const fixtures = new URL("./fixtures/story/", import.meta.url);
const historyBytes = await readFile(new URL("history.json", fixtures), "utf8");
const history = () => parseStoryHistory(JSON.parse(historyBytes));
const generatedAt = "2026-08-20T12:00:00.000Z";

// Set UPDATE_STORY_GOLDEN=1 to rewrite the golden files after an intentional, documented shape change.
const GOLDEN = { "story.json": "expected.story.json", "story.html": "expected.story.html" };

test("story.json and story.html match the committed golden export byte for byte", async () => {
  const artifacts = renderStoryArtifacts(snapshot(), config(), history());
  assert.deepEqual(Object.keys(artifacts).sort(), ["story.html", "story.json"]);
  for (const [name, file] of Object.entries(GOLDEN)) {
    if (process.env.UPDATE_STORY_GOLDEN === "1") await writeFile(new URL(file, fixtures), artifacts[name]);
    assert.equal(artifacts[name], await readFile(new URL(file, fixtures), "utf8"), `${name} drifted from ${file}`);
  }
  // Deterministic: the same inputs always produce the same bytes.
  assert.deepEqual(renderStoryArtifacts(snapshot(), config(), history()), artifacts);
});

test("story.json keeps its documented v1 shape", () => {
  const story = JSON.parse(renderStoryArtifacts(snapshot(), config(), history())["story.json"]);
  assert.deepEqual(Object.keys(story), [
    "schemaVersion", "kind", "generator", "user", "repo", "generatedAt", "asOf", "title", "summary",
    "project", "span", "counts", "events", "limitations",
  ]);
  assert.equal(story.schemaVersion, 1);
  assert.equal(story.kind, "commitatlas-story");
  assert.deepEqual(Object.keys(story.span), ["from", "to"]);
  assert.deepEqual(Object.keys(story.counts), ["milestone", "release", "change", "note", "declared", "observed"]);
  assert.deepEqual(story.counts, { milestone: 2, release: 2, change: 2, note: 1, declared: 5, observed: 2 });
  for (const event of story.events) {
    assert.deepEqual(Object.keys(event).filter((key) => !["detail", "url"].includes(key)), ["date", "kind", "title", "origin"]);
    assert.ok(["declared", "observed"].includes(event.origin));
  }
  // Events are date-ordered, declared before observed on the same day, file order otherwise.
  assert.deepEqual(story.events.map((event) => [event.date, event.origin, event.kind]), [
    ["2025-09-02", "declared", "milestone"],
    ["2025-11-14", "declared", "change"],
    ["2026-02-03", "declared", "release"],
    ["2026-02-03", "declared", "note"],
    ["2026-05-20", "declared", "milestone"],
    ["2026-06-01", "observed", "release"],
    ["2026-08-20", "observed", "change"],
  ]);
  // The project block is the exact projects.json catalog entry, not a second derivation.
  assert.equal(story.project.repo, "octocat/atlas");
  assert.equal(story.project.ci.label, "Passing");
  assert.deepEqual(story.span, { from: "2025-09-02", to: "2026-08-20" });
});

test("story.html is a self-contained, inert viewer that escapes owner text", () => {
  const hostile = history();
  hostile.events[0].title = `<script>alert(1)</script> & "quotes"`;
  hostile.events[1].detail = "Rewrote the onboarding = flow; fixed url( parsing";
  const html = renderStoryArtifacts(snapshot(), config(), hostile)["story.html"];
  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'/);
  assert.doesNotMatch(html, /<script|<img|<link|<iframe|\ssrc=|@import|url\(\s*["']?http/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;quotes&quot;/);
  // Only absolute https://github.com links appear, as plain anchors.
  for (const [, href] of html.matchAll(/href="([^"]*)"/g)) assert.match(href, /^https:\/\/github\.com\/octocat\/atlas\//);

});

test("story.json carries owner text verbatim; only story.html escapes it", () => {
  // docs/STORY_EXPORT.md tells consumers to use textContent because the JSON is not HTML-escaped.
  const input = JSON.parse(historyBytes);
  input.events[0].title = `Fish & <b>chips</b> "quoted"`;
  const artifacts = renderStoryArtifacts(snapshot(), config(), parseStoryHistory(input));
  const story = JSON.parse(artifacts["story.json"]);
  assert.equal(story.events.find((event) => event.date === "2025-09-02").title, `Fish & <b>chips</b> "quoted"`);
  assert.doesNotMatch(artifacts["story.json"], /&amp;|&lt;|&quot;/);
  assert.match(artifacts["story.html"], /Fish &amp; &lt;b&gt;chips&lt;\/b&gt; &quot;quoted&quot;/);
});

test("owner history is validated before anything is rendered", () => {
  const reject = (mutate, pattern) => {
    const input = JSON.parse(historyBytes);
    mutate(input);
    assert.throws(() => buildStory(snapshot(), config(), parseStoryHistory(input)), pattern);
  };
  reject((h) => { h.events[0].date = "2026-08-21"; }, /after the snapshot date/);
  reject((h) => { h.events[0].date = "2026-02-30"; }, /invalid calendar date/);
  reject((h) => { h.events[0].url = "https://example.com/octocat/atlas/x"; }, /story repository on github\.com/);
  reject((h) => { h.events[0].url = "https://github.com/octocat/other/pull/1"; }, /story repository on github\.com/);
  reject((h) => { h.repo = "octocat/other"; }, /does not match the configured story repository/);
  reject((h) => { h.events[0].kind = "triumph"; }, /commitatlas-story-history v1/);
  reject((h) => { h.events[0].title = "line\nbreak"; }, /commitatlas-story-history v1/);
  reject((h) => { h.extra = true; }, /commitatlas-story-history v1/);
  reject((h) => { h.events = []; }, /commitatlas-story-history v1/);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), story: { repo: "octocat/missing", path: "story.json" } }), /configured project/);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), story: { repo: "octocat/atlas", path: "../story.json" } }), /contained relative path/);
});

test("any history within the 64 KiB input limit exports without failing generation", async () => {
  // Escape-heavy owner text is the worst case: `"` is 2 bytes in the input JSON, 6 in the HTML.
  const quotes = (length) => '"'.repeat(length);
  const worst = { schemaVersion: 1, kind: "commitatlas-story-history", repo: "octocat/atlas", title: quotes(120), summary: quotes(500), events: [] };
  for (let index = 0; index < MAX_STORY_EVENTS; index += 1) {
    const candidate = { date: "2026-01-01", kind: "note", title: quotes(120), detail: quotes(500), url: `https://github.com/octocat/atlas/issues/${index}?q=${"&".repeat(200)}` };
    if (Buffer.byteLength(JSON.stringify({ ...worst, events: [...worst.events, candidate] }, null, 2)) > MAX_STORY_HISTORY_BYTES) break;
    worst.events.push(candidate);
  }
  const bytes = `${JSON.stringify(worst, null, 2)}\n`;
  assert.ok(Buffer.byteLength(bytes) <= MAX_STORY_HISTORY_BYTES);
  assert.ok(worst.events.length > 20);
  const artifacts = renderStoryArtifacts(snapshot(), config(), parseStoryHistory(worst));
  for (const body of Object.values(artifacts)) assert.ok(Buffer.byteLength(body) <= MAX_STORY_ARTIFACT_BYTES);
  assert.ok(Buffer.byteLength(artifacts["story.html"]) > 64 * 1024, "fixture must exceed the generic text limit to prove the story limit applies");

  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-story-max-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    await mkdir(path.join(root, ".commitatlas"));
    await writeFile(path.join(root, ".commitatlas", "story.json"), bytes);
    execFileSync("git", ["-C", root, "add", ".commitatlas/story.json"]);
    const result = await generateStaticFromSnapshot({ root, config: config(), snapshot: snapshot() });
    assert.ok(result.manifest.artifacts.some((artifact) => artifact.path === "story.html"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("unobserved release evidence adds no observed release event", () => {
  const unavailable = snapshot();
  Object.assign(unavailable.projects.projects[0], { releaseState: "unavailable", release: null });
  const story = buildStory(unavailable, config(), history());
  assert.equal(story.counts.observed, 1);
  assert.equal(story.events.some((event) => event.origin === "observed" && event.kind === "release"), false);
});

test("generation writes the story through the shared manifest pipeline from a tracked history", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-story-"));
  try {
    execFileSync("git", ["init", "-q", root]);
    await mkdir(path.join(root, ".commitatlas"));
    await writeFile(path.join(root, ".commitatlas", "story.json"), historyBytes);
    const untracked = generateStaticFromSnapshot({ root, config: config(), snapshot: snapshot() });
    await assert.rejects(untracked, /must be tracked/);
    await assert.rejects(readFile(path.join(root, "assets", "commitatlas", "manifest.json")), /ENOENT/);

    execFileSync("git", ["-C", root, "add", ".commitatlas/story.json"]);
    const result = await generateStaticFromSnapshot({ root, config: config(), snapshot: snapshot() });
    const expected = renderStoryArtifacts(snapshot(), config(), history());
    for (const name of ["story.json", "story.html"]) {
      const body = await readFile(path.join(result.outputDir, name), "utf8");
      assert.equal(body, expected[name]);
      const entry = result.manifest.artifacts.find((artifact) => artifact.path === name);
      assert.deepEqual(entry, { path: name, bytes: Buffer.byteLength(body), sha256: createHash("sha256").update(body).digest("hex") });
    }

    // Removing the story from the config removes the files it owned, and only those.
    const withoutStory = parseStaticConfig({ ...rawConfig(), story: undefined });
    const second = await generateStaticFromSnapshot({ root, config: withoutStory, snapshot: snapshot() });
    assert.equal(second.manifest.artifacts.some((artifact) => artifact.path.startsWith("story.")), false);
    await assert.rejects(readFile(path.join(result.outputDir, "story.html")), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function rawConfig() {
  return {
    version: 1,
    user: "octocat",
    theme: "ember",
    outputDir: "assets/commitatlas",
    cards: ["projects"],
    projects: [{ repo: "octocat/atlas", label: "Atlas", lifecycle: "active", workflow: "ci.yml" }],
    story: { repo: "octocat/atlas", path: ".commitatlas/story.json" },
  };
}

function config() {
  return parseStaticConfig(rawConfig());
}

function snapshot() {
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 7, 21 + index)).toISOString().slice(0, 10);
    return { date, count: index % 3, level: index % 3 };
  });
  const freshness = { generatedAt, source: "github-rest", mode: "live" };
  const contributions = {
    version: 1, login: "octocat", totalContributions: days.reduce((sum, day) => sum + day.count, 0),
    commits: 70, issues: 10, pullRequests: 15, reviews: 5, breakdownBasis: "public-profile-percentages", days,
    freshness: { ...freshness, source: "github-profile-html" },
  };
  const metrics = calculateContributionMetrics({ version: 1, days }, {
    asOf: days.at(-1).date, days: days.length, commits: 70, issues: 10, pullRequests: 15, reviews: 5,
    breakdownBasis: "public-profile-percentages",
  });
  return {
    version: 1,
    profile: {
      version: 1, login: "octocat", name: "The Octocat", profileUrl: "https://github.com/octocat",
      publicRepositories: 3, followers: 1, following: 1, stars: 4, forks: 1, primaryLanguages: [],
      latestPushAt: generatedAt, repositoriesTruncated: false, freshness,
    },
    contributions,
    metrics,
    projects: {
      version: 1,
      owner: "octocat",
      projects: [{
        repo: "octocat/atlas", name: "atlas", description: "Maps public GitHub signals.",
        sourceUrl: "https://github.com/octocat/atlas", websiteUrl: null, lifecycle: "active",
        primaryLanguage: "TypeScript", stars: 4, forks: 1, openIssuesAndPullRequests: 2, pushedAt: generatedAt,
        license: "GPL-3.0-only",
        ci: { state: "passing", label: "Passing", workflow: "ci.yml", url: null, checkedAt: generatedAt, headSha: null },
        releaseState: "published",
        release: {
          tag: "v1.1.0", name: "Atlas 1.1.0", url: "https://github.com/octocat/atlas/releases/tag/v1.1.0",
          publishedAt: "2026-06-01T09:00:00Z", download: null,
        },
      }],
      freshness,
    },
    freshness,
  };
}
