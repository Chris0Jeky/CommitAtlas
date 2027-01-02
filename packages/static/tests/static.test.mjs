import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { calculateContributionMetrics } from "@commit-atlas/core";
import {
  assembleStaticPortfolio,
  codeSpan,
  generateStatic,
  generateStaticFromSnapshot,
  loadStaticConfig,
  parseStaticConfig,
  renderProjectCatalogArtifacts,
  renderStaticArtifacts,
  resolveContainedPath,
} from "../dist/index.js";

const generatedAt = "2026-08-20T12:00:00.000Z";
/** A legal git ref name that `boundedText` trims away to nothing, unlike an ASCII space. */
const NON_BREAKING_SPACE = "\u00a0";

test("validates one contained config and rejects ambiguous projects or card selections", () => {
  const parsed = config();
  assert.equal(parsed.user, "octocat");
  assert.equal(parsed.cards.length, 10);
  assert.equal(parsed.responsiveAtlas, false);
  assert.equal(parsed.projects[0].repo, "octocat/atlas");
  assert.throws(() => parseStaticConfig({ ...rawConfig(), unknown: true }), /unrecognized_keys/i);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), outputDir: "../outside" }), /contained relative path/);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), cards: ["atlas", "atlas"] }), /duplicates/);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), cards: ["profile"], responsiveAtlas: true }), /requires atlas/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    projects: [{ ...rawConfig().projects[0], repo: "another/atlas" }],
  }), /owned by the configured user/);
});


test("accepts all four motion profiles, keeps the still default, and rejects unknown values", () => {
  for (const motion of ["none", "subtle", "ambient", "cinematic"]) {
    assert.equal(parseStaticConfig({ ...rawConfig(), motion }).motion, motion);
  }
  const withoutMotion = rawConfig();
  Reflect.deleteProperty(withoutMotion, "motion");
  assert.equal(parseStaticConfig(withoutMotion).motion, "none");
  assert.throws(() => parseStaticConfig({ ...rawConfig(), motion: "warp" }), /invalid|option/i);
});
test("accepts bounded opposite-scheme theme outputs and rejects ambiguous variants", () => {
  const paired = parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "assets/commitatlas/light" }],
  });
  assert.deepEqual(paired.themes, [{ theme: "paper", outputDir: "assets/commitatlas/light" }]);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "midnight", outputDir: "assets/commitatlas/other" }],
  }), /opposite colour scheme/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "assets/commitatlas" }],
  }), /unique outputDir/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "ASSETS/COMMITATLAS" }],
  }), /unique outputDir/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    outputDir: "assets/./commitatlas",
  }), /contained relative path/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "assets/./commitatlas" }],
  }), /contained relative path/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "assets/commitatlas/./light" }],
  }), /contained relative path/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: [{ theme: "paper", outputDir: "assets/commitatlas/light" }, { theme: "paper", outputDir: "assets/commitatlas/other" }],
  }), /duplicate themes/);
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    themes: Array.from({ length: 4 }, (_, index) => ({ theme: "paper", outputDir: `assets/commitatlas/${index}` })),
  }), /too_big|at most/i);
});

test("accepts two-year contribution windows and rejects wider ones", () => {
  assert.equal(parseStaticConfig({ ...rawConfig(), days: 366 }).days, 366);
  assert.equal(parseStaticConfig({ ...rawConfig(), days: 730 }).days, 730);
  assert.equal(parseStaticConfig({ ...rawConfig(), days: "auto" }).days, "auto");
  assert.throws(() => parseStaticConfig({ ...rawConfig(), days: 731 }), /too_big|at most/i);
  assert.throws(() => parseStaticConfig({ ...rawConfig(), days: "automatic" }), /invalid/i);
});

test("two-year history renders one year of activity within the compact viewBox", () => {
  const rendered = renderStaticArtifacts(snapshot(730), parseStaticConfig({
    ...rawConfig(),
    days: 730,
    layout: "compact",
    cards: ["activity"],
  }));
  const output = rendered["activity.svg"];
  const width = Number(/width="(\d+)"/.exec(output)?.[1]);
  assert.equal(width, 480);
  let right = 0;
  let cells = 0;
  // This fixture has counts 0..4, so every observed day remains a square. Batched
  // paths may move relatively between squares; measure their actual geometry.
  for (const path of output.matchAll(/<path\b[^>]*\bdata-cell-count="\d+"[^>]*\bd="([^"]+)"/g)) {
    let x = 0;
    for (const move of path[1].matchAll(/([Mm])(-?[\d.]+) (-?[\d.]+)h([\d.]+)v[\d.]+h-[\d.]+z/g)) {
      x = move[1] === "M" ? Number(move[2]) : x + Number(move[2]);
      cells += 1;
      right = Math.max(right, x + Number(move[4]));
    }
  }
  assert.equal(cells, 365);
  assert.ok(right < width, `compact grid overflows: ${right} of ${width}`);
});

test("renders wide and compact Atlas variants from one snapshot", () => {
  const rendered = renderStaticArtifacts(snapshot(), parseStaticConfig({
    ...rawConfig(),
    cards: ["atlas"],
    responsiveAtlas: true,
  }));
  assert.deepEqual(Object.keys(rendered).sort(), ["atlas-compact.svg", "atlas.svg"]);
  assert.match(rendered["atlas.svg"], /viewBox="0 0 860 380"/);
  assert.match(rendered["atlas-compact.svg"], /viewBox="0 0 480 608"/);
  const wideDescription = rendered["atlas.svg"].match(/<desc>(.*?)<\/desc>/s)?.[1];
  const compactDescription = rendered["atlas-compact.svg"].match(/<desc>(.*?)<\/desc>/s)?.[1];
  assert.equal(compactDescription, wideDescription);
});

test("reduced-motion companions are opt-in and validate their boolean config", () => {
  assert.equal(config().reducedMotion, false);
  assert.equal(parseStaticConfig({ ...rawConfig(), reducedMotion: true }).reducedMotion, true);
  for (const reducedMotion of ["true", 1, null]) {
    assert.throws(() => parseStaticConfig({ ...rawConfig(), reducedMotion }));
  }
});

test("reduced-motion companions match still controls for both responsive Atlas layouts and Activity", () => {
  for (const layout of ["wide", "compact"]) {
    for (const motion of ["none", "subtle", "ambient", "cinematic"]) {
      const selected = {
        ...config(), layout, motion, cards: ["atlas", "activity", "profile"],
        responsiveAtlas: true, reducedMotion: true,
      };
      const base = snapshot(730);
      const rendered = renderStaticArtifacts(base, selected);
      const control = renderStaticArtifacts(base, { ...selected, motion: "none", reducedMotion: false });
      const companion = layout === "wide" ? "compact" : "wide";
      assert.deepEqual(Object.keys(rendered).sort(), [
        "activity-still.svg", "activity.svg", `atlas-${companion}-still.svg`, `atlas-${companion}.svg`,
        "atlas-still.svg", "atlas.svg", "profile.svg",
      ].sort());
      for (const [still, ordinary] of [
        ["atlas-still.svg", "atlas.svg"],
        [`atlas-${companion}-still.svg`, `atlas-${companion}.svg`],
        ["activity-still.svg", "activity.svg"],
      ]) {
        assert.equal(rendered[still], control[ordinary]);
        assert.doesNotMatch(rendered[still], /<(?:animate|animateTransform|set)\b|@keyframes/);
      }
      assert.equal(rendered["profile.svg"], renderStaticArtifacts(base, { ...selected, reducedMotion: false })["profile.svg"]);
    }
  }
  assert.deepEqual(
    Object.keys(renderStaticArtifacts(snapshot(), { ...config(), cards: ["profile"], reducedMotion: true })),
    ["profile.svg"],
  );
});

test("reduced-motion companions share their snapshot and verified manifests across themes and dry runs", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-still-pairs-"));
  try {
    const selected = {
      ...config(), days: "auto", motion: "ambient", cards: ["atlas", "activity"],
      responsiveAtlas: true, reducedMotion: true,
      themes: [{ theme: "paper", outputDir: "assets/commitatlas/light" }],
    };
    const base = snapshot(731);
    const dry = await generateStaticFromSnapshot({ root, config: selected, snapshot: base, dryRun: true });
    assert.deepEqual(await readdir(root), []);
    const result = await generateStaticFromSnapshot({ root, config: selected, snapshot: base });
    assert.deepEqual(result.manifest, dry.manifest);
    assert.deepEqual(result.variants[0].manifest, dry.variants[0].manifest);
    const expected = [
      "activity-still.svg", "activity.svg", "atlas-compact-still.svg", "atlas-compact.svg", "atlas-still.svg", "atlas.svg",
    ];
    for (const target of [result, ...result.variants]) {
      assert.equal(target.manifest.window.days, 731);
      assert.equal(target.manifest.generatedAt, base.freshness.generatedAt);
      assert.deepEqual(target.manifest.artifacts.map(({ path }) => path).sort(), expected);
      for (const artifact of target.manifest.artifacts) {
        const bytes = await readFile(path.join(target.outputDir, artifact.path));
        assert.equal(bytes.byteLength, artifact.bytes);
        assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reduced-motion cleanup removes owned companions while preserving unowned still files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-still-cleanup-"));
  try {
    const selected = {
      ...config(), cards: ["atlas", "activity"], responsiveAtlas: true, reducedMotion: true,
    };
    const output = path.join(root, selected.outputDir);
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "atlas-wide-still.svg"), "caller-owned still image\n");
    await generateStaticFromSnapshot({ root, config: selected, snapshot: snapshot() });
    await generateStaticFromSnapshot({ root, config: { ...selected, reducedMotion: false }, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), [
      "activity.svg", "atlas-compact.svg", "atlas-wide-still.svg", "atlas.svg", "manifest.json",
    ]);
    assert.equal(await readFile(path.join(output, "atlas-wide-still.svg"), "utf8"), "caller-owned still image\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reduced-motion cleanup refuses a companion changed after its previous manifest", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-still-changed-"));
  try {
    const selected = { ...config(), cards: ["atlas"], reducedMotion: true };
    const first = await generateStaticFromSnapshot({ root, config: selected, snapshot: snapshot() });
    const manifestPath = path.join(first.outputDir, "manifest.json");
    const previousManifest = await readFile(manifestPath, "utf8");
    const stillPath = path.join(first.outputDir, "atlas-still.svg");
    await writeFile(stillPath, "a caller changed this still image\n");
    await assert.rejects(
      generateStaticFromSnapshot({ root, config: { ...selected, reducedMotion: false }, snapshot: snapshot() }),
      /stale artifact atlas-still\.svg no longer matches its prior manifest/,
    );
    assert.equal(await readFile(manifestPath, "utf8"), previousManifest);
    assert.equal(await readFile(stillPath, "utf8"), "a caller changed this still image\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("static refresh can recover a calendar 503 after the hosted twelve-second budget", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-retry-"));
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  let attempts = 0;
  try {
    await promisify(execFile)("git", ["init"], { cwd: root, windowsHide: true });
    await writeFile(path.join(root, ".commitatlas.json"), JSON.stringify({
      ...rawConfig(), days: 7, cards: ["profile"],
      projects: [{ repo: "octocat/atlas", label: "Atlas", lifecycle: "active" }],
    }));
    await promisify(execFile)("git", ["add", ".commitatlas.json"], { cwd: root, windowsHide: true });
    const fetchImpl = async (input) => {
      const url = new URL(input.toString());
      if (url.origin === "https://github.com") {
        attempts += 1;
        if (attempts === 1) {
          clock += 13_000;
          return new Response("Backend fetch failed", {
            status: 503, headers: { "retry-after": new Date(clock + 1_000).toUTCString() },
          });
        }
        const cells = Array.from({ length: 365 }, (_, index) => {
          const date = new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10);
          return `<td data-date="${date}" data-level="0"></td><tool-tip>No contributions on ${date}.</tool-tip>`;
        }).join("");
        return new Response(cells, { headers: { "content-type": "text/html" } });
      }
      if (url.pathname.endsWith("/releases/latest")) return new Response("{}", { status: 404 });
      const payload = url.pathname === "/repos/octocat/atlas"
        ? { name: "atlas", private: false, default_branch: "main", stargazers_count: 0, forks_count: 0, open_issues_count: 0 }
        : url.pathname.endsWith("/repos") ? []
        : { login: "octocat", public_repos: 0, followers: 0, following: 0 };
      return new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } });
    };
    const result = await generateStatic({ cwd: root, asOf: "2026-08-20", fetchImpl });
    assert.equal(result.manifest.window.to, "2026-08-20");
    assert.equal(result.written, true);
    assert.equal(attempts, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("loads only a tracked, non-symlinked repository config", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-config-"));
  try {
    await promisify(execFile)("git", ["init"], { cwd: root, windowsHide: true });
    await writeFile(path.join(root, ".commitatlas.json"), `${JSON.stringify(rawConfig(), null, 2)}\n`);
    await assert.rejects(loadStaticConfig(root), /tracked/);
    await promisify(execFile)("git", ["add", ".commitatlas.json"], { cwd: root, windowsHide: true });
    const loaded = await loadStaticConfig(root);
    assert.equal(loaded.config.user, "octocat");
    await assert.rejects(resolveContainedPath(root, "..\\escape", { mustExist: false, label: "output" }), /inside/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects missing intermediate and final components when mustExist is true", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-contained-"));
  try {
    await assert.rejects(resolveContainedPath(root, "no-such-dir/config.json", { mustExist: true, label: "config" }), /config path does not exist/);
    await assert.rejects(resolveContainedPath(root, "missing.json", { mustExist: true, label: "config" }), /config path does not exist/);
    assert.equal(await resolveContainedPath(root, "no-such-dir/config.json", { mustExist: false, label: "output" }), path.resolve(root, "no-such-dir/config.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("renders all rich widgets deterministically from one snapshot", () => {
  const first = renderStaticArtifacts(snapshot(), config());
  const second = renderStaticArtifacts(snapshot(), config());
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first).sort(), [
    "activity.svg", "atlas.svg", "breakdown.svg", "cadence.svg", "languages.svg", "profile.svg", "projects.svg", "releases.svg", "rhythm.svg", "streak.svg",
  ]);
  assert.match(first["cadence.svg"], /WEEKLY CADENCE/);
  assert.match(first["releases.svg"], /LATEST RELEASES/);
  assert.match(first["atlas.svg"], /PUBLIC PROFILE VIEW/);
  assert.match(first["atlas.svg"], /02 \/\/ PROFILE MIX · NOT WINDOW-SCOPED/);
  assert.match(first["atlas.svg"], /CONTRIBUTION CALENDAR/);
  assert.match(first["atlas.svg"], /RHYTHM/);
  assert.match(first["breakdown.svg"], /PUBLIC PROFILE %/);
  assert.match(first["breakdown.svg"], /Annual profile-view percentages · exact window counts unavailable/);
  assert.match(first["breakdown.svg"], /not scoped to the requested contribution-calendar window/);
  assert.match(first["rhythm.svg"], /PERSONAL CONSISTENCY/);
  assert.match(first["rhythm.svg"], /not a GitHub rank/);
  for (const svg of Object.values(first)) {
    assert.match(svg, /^<svg/);
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|<image\b/i);
    assert.doesNotMatch(svg, /SYNTHETIC DEMO|Synthetic demo:|Synthetic demonstration data/);
  }
});

test("static assembly distinguishes an open final UTC day from a closed historical snapshot", () => {
  const base = snapshot();
  const days = base.contributions.days.map((day, index, all) => (
    index === all.length - 1 ? { ...day, count: 0, level: 0 } : day
  ));
  const contributions = {
    ...base.contributions,
    days,
    totalContributions: days.reduce((sum, day) => sum + day.count, 0),
  };
  const open = assembleStaticPortfolio(base.profile, contributions, base.projects, { currentDay: "open" });
  const closed = assembleStaticPortfolio(base.profile, contributions, base.projects);
  assert.equal(open.metrics.streak.current, 3);
  assert.equal(open.metrics.streak.currentThrough, days.at(-2).date);
  assert.equal(closed.metrics.streak.current, 0);
  assert.equal(closed.metrics.streak.currentThrough, null);

  const rendered = renderStaticArtifacts(open, config());
  assert.match(rendered["streak.svg"], new RegExp(`through ${days.at(-2).date}`));
  assert.match(rendered["rhythm.svg"], new RegExp(`observed through ${days.at(-2).date}`));
  assert.match(rendered["atlas.svg"], new RegExp(`STREAK TO ${days.at(-2).date.slice(5)}`));
});

test("propagates synthetic source truth to every standalone static card", () => {
  const base = snapshot();
  const demoFreshness = { generatedAt, source: "synthetic-demo", mode: "demo" };
  const rendered = renderStaticArtifacts({
    ...base,
    profile: { ...base.profile, freshness: demoFreshness },
    contributions: { ...base.contributions, freshness: demoFreshness },
    projects: { ...base.projects, freshness: demoFreshness },
    freshness: demoFreshness,
  }, config());
  for (const name of ["profile.svg", "streak.svg", "activity.svg", "breakdown.svg", "rhythm.svg", "languages.svg", "projects.svg", "cadence.svg", "releases.svg"]) {
    const svg = rendered[name];
    assert.match(svg, />SYNTHETIC DEMO<\/text>/, name);
    assert.match(svg, /<title>Synthetic demo:/, name);
    assert.match(svg, /<desc>Synthetic demonstration data, not live GitHub data\./, name);
  }
});

test("atlas card uses the same source mapping as every sibling card", () => {
  const base = snapshot();
  const withFreshness = (freshness) => ({
    ...base,
    profile: { ...base.profile, freshness },
    contributions: { ...base.contributions, freshness },
    projects: { ...base.projects, freshness },
    freshness,
  });
  const live = renderStaticArtifacts(base, config());
  assert.match(live["atlas.svg"], />PUBLIC PROFILE VIEW</);
  assert.doesNotMatch(live["atlas.svg"], /SYNTHETIC PREVIEW/);
  assert.doesNotMatch(live["streak.svg"], /SYNTHETIC DEMO/);
  const githubRest = renderStaticArtifacts(withFreshness({ generatedAt, source: "github-rest", mode: "live" }), config());
  assert.match(githubRest["atlas.svg"], />PUBLIC GITHUB</);
  assert.doesNotMatch(githubRest["atlas.svg"], /SYNTHETIC PREVIEW/);
  assert.doesNotMatch(githubRest["streak.svg"], /SYNTHETIC DEMO/);
  const demoMode = renderStaticArtifacts(withFreshness({ generatedAt, source: "github-rest", mode: "demo" }), config());
  assert.match(demoMode["atlas.svg"], /SYNTHETIC PREVIEW/);
  assert.doesNotMatch(demoMode["atlas.svg"], />PUBLIC GITHUB</);
  assert.match(demoMode["streak.svg"], />SYNTHETIC DEMO<\/text>/);
  const syntheticSource = renderStaticArtifacts(withFreshness({ generatedAt, source: "synthetic-demo", mode: "live" }), config());
  assert.match(syntheticSource["atlas.svg"], /SYNTHETIC PREVIEW/);
  assert.doesNotMatch(syntheticSource["atlas.svg"], />PUBLIC GITHUB</);
  assert.match(syntheticSource["streak.svg"], />SYNTHETIC DEMO<\/text>/);
});

test("propagates degraded freshness truth to every static card", () => {
  const base = snapshot();
  const withFreshness = (freshness) => ({
    ...base,
    profile: { ...base.profile, freshness },
    contributions: { ...base.contributions, freshness },
    projects: { ...base.projects, freshness },
    freshness,
  });
  const cases = [
    { mode: "partial", marker: "PARTIAL SNAPSHOT", title: "Partial snapshot:", description: "Partially observed public GitHub data" },
    { mode: "stale", marker: "STALE SNAPSHOT", title: "Stale snapshot:", description: "Stale public GitHub data" },
    { mode: "unavailable", marker: "DATA UNAVAILABLE", title: "Data unavailable:", description: "Public GitHub data was unavailable" },
  ];
  const standalone = [
    "profile.svg", "streak.svg", "activity.svg", "breakdown.svg", "rhythm.svg",
    "languages.svg", "projects.svg", "cadence.svg", "releases.svg",
  ];

  for (const expected of cases) {
    const rendered = renderStaticArtifacts(withFreshness({
      generatedAt, source: "github-rest", mode: expected.mode,
    }), config());
    assert.match(rendered["atlas.svg"], new RegExp(`>${expected.marker}<`), expected.mode);
    assert.match(rendered["atlas.svg"], new RegExp(`<title>${expected.title}`), expected.mode);
    assert.match(rendered["atlas.svg"], new RegExp(`<desc>${expected.description}`), expected.mode);
    for (const name of standalone) {
      assert.match(rendered[name], new RegExp(`>${expected.marker}<`), `${expected.mode}: ${name}`);
      assert.match(rendered[name], new RegExp(`<title>${expected.title}`), `${expected.mode}: ${name}`);
      assert.match(rendered[name], new RegExp(`<desc>${expected.description}`), `${expected.mode}: ${name}`);
    }
  }
});

test("a truncated repository list marks the static atlas partial and omits the partial star total", () => {
  const base = snapshot();
  const rendered = renderStaticArtifacts({
    ...base,
    profile: { ...base.profile, repositoriesTruncated: true, stars: 999 },
  }, parseStaticConfig({ ...rawConfig(), cards: ["atlas"] }));
  assert.match(rendered["atlas.svg"], />PARTIAL SNAPSHOT</);
  assert.match(rendered["atlas.svg"], /Partially observed public GitHub data/);
  assert.doesNotMatch(rendered["atlas.svg"], />999</);
});

test("a snapshot without a project board says the signals are unavailable, not that there are no projects", () => {
  const rendered = renderStaticArtifacts({ ...snapshot(), projects: null }, parseStaticConfig({ ...rawConfig(), cards: ["projects"] }));
  assert.match(rendered["projects.svg"], />Project signals unavailable</);
  assert.doesNotMatch(rendered["projects.svg"], /No projects configured/);
});

test("a truncated repository list skips the languages card instead of aborting generation", async () => {
  const base = snapshot();
  const truncated = { ...base, profile: { ...base.profile, repositoriesTruncated: true } };
  const rendered = renderStaticArtifacts(truncated, config());
  assert.ok(!("languages.svg" in rendered), "truncated output must omit languages.svg");
  assert.ok("profile.svg" in rendered);
  assert.ok("activity.svg" in rendered);
  assert.ok("languages.svg" in renderStaticArtifacts(base, config()));
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-truncated-"));
  try {
    const dry = await generateStaticFromSnapshot({ root, config: config(), snapshot: truncated, dryRun: true });
    assert.ok(dry.manifest.artifacts.every((artifact) => artifact.path !== "languages.svg"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a stale contribution window stays stale when the repository list is truncated", () => {
  const base = snapshot();
  const rendered = renderStaticArtifacts({
    ...base,
    profile: { ...base.profile, repositoriesTruncated: true },
    contributions: { ...base.contributions, freshness: { ...base.contributions.freshness, mode: "stale" } },
    freshness: { ...base.freshness, mode: "stale" },
  }, parseStaticConfig({ ...rawConfig(), cards: ["atlas"] }));
  assert.match(rendered["atlas.svg"], />STALE SNAPSHOT</);
  assert.doesNotMatch(rendered["atlas.svg"], />PARTIAL SNAPSHOT</);
});

test("a partial project board marks the static atlas card partial and leaves contribution cards live", () => {
  const base = snapshot();
  const rendered = renderStaticArtifacts({
    ...base,
    projects: {
      ...base.projects,
      freshness: { ...base.projects.freshness, mode: "partial" },
      projects: [{
        ...base.projects.projects[0],
        ci: { ...base.projects.projects[0].ci, state: "unavailable", label: "CI unavailable" },
      }],
    },
  }, config());
  assert.match(rendered["atlas.svg"], />PARTIAL SNAPSHOT</);
  assert.match(rendered["atlas.svg"], /0\/1 CI passing · 0 attention · 1 unavailable/);
  assert.doesNotMatch(rendered["streak.svg"], />PARTIAL SNAPSHOT</);
  assert.doesNotMatch(rendered["activity.svg"], />PARTIAL SNAPSHOT</);
});

test("an unrecognized project CI state is counted as unavailable in the static atlas, not dropped from every bucket", () => {
  const base = snapshot();
  const rendered = renderStaticArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: [{
        ...base.projects.projects[0],
        ci: { ...base.projects.projects[0].ci, state: "bogus", label: "CI bogus" },
      }],
    },
  }, config());
  assert.match(rendered["atlas.svg"], /0\/1 CI passing · 0 attention · 1 unavailable/);
});

test("preserves the declared planned lifecycle in static project SVGs", () => {
  const base = snapshot();
  const rendered = renderStaticArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: base.projects.projects.map((project) => ({ ...project, lifecycle: "planned" })),
    },
  }, config());
  assert.match(rendered["projects.svg"], /Planned · CI Passing/);
  assert.doesNotMatch(rendered["projects.svg"], /Experimental/);
});

test("never counts an unavailable release lookup as an observed absence", () => {
  const base = snapshot();
  const known = {
    ...base.projects.projects[0],
    releaseState: "published",
    release: {
      tag: "v1.0.0",
      name: "Version 1.0.0",
      url: "https://github.com/octocat/atlas/releases/tag/v1.0.0",
      publishedAt: generatedAt,
      download: null,
    },
  };
  const unavailableProject = {
    ...base.projects.projects[0],
    repo: "octocat/unknown-release",
    name: "unknown-release",
    releaseState: "unavailable",
    release: null,
  };
  const partial = {
    ...base,
    projects: {
      ...base.projects,
      freshness: { ...base.projects.freshness, mode: "partial" },
      projects: [known, unavailableProject],
    },
  };
  const rendered = renderStaticArtifacts(partial, config());
  assert.match(rendered["releases.svg"], /v1\.0\.0/);
  assert.match(rendered["releases.svg"], /1 OF 2 RELEASE LOOKUPS UNAVAILABLE/);

  const allUnavailable = renderStaticArtifacts({
    ...base,
    projects: { ...partial.projects, projects: [unavailableProject] },
  }, config())["releases.svg"];
  assert.match(allUnavailable, /Release evidence unavailable/);
  assert.match(allUnavailable, /1 of 1 curated project was not observed/);
  assert.doesNotMatch(allUnavailable, /No published releases observed for the curated projects/);

  const mixedEmpty = renderStaticArtifacts({
    ...base,
    projects: {
      ...partial.projects,
      projects: [base.projects.projects[0], unavailableProject],
    },
  }, config())["releases.svg"];
  assert.match(mixedEmpty, /No published releases in observed projects/);
  assert.match(mixedEmpty, /1 of 2 release lookups unavailable/);

});

test("renders a truthful deterministic catalog from observed and explicitly configured links", () => {
  const catalogConfig = parseStaticConfig({
    ...rawConfig(),
    projects: [{
      ...rawConfig().projects[0],
      links: {
        docs: "https://docs.github.com/en/repositories",
        install: "https://www.npmjs.com/package/atlas",
        download: "https://github.com/octocat/atlas/releases",
      },
    }],
  });
  const richSnapshot = {
    ...snapshot(),
    projects: {
      ...snapshot().projects,
      projects: [{
        ...snapshot().projects.projects[0],
        websiteUrl: "https://atlas.example.com",
        ci: { ...snapshot().projects.projects[0].ci, url: "https://github.com/octocat/atlas/actions/runs/42" },
        release: {
          tag: "v1.2.3",
          name: "Atlas 1.2.3",
          url: "https://github.com/octocat/atlas/releases/tag/v1.2.3",
          publishedAt: generatedAt,
          download: { name: "atlas.zip", url: "https://github.com/octocat/atlas/releases/download/v1.2.3/atlas.zip" },
        },
        releaseState: "published",
      }],
    },
  };
  const first = renderProjectCatalogArtifacts(richSnapshot, catalogConfig);
  const second = renderProjectCatalogArtifacts(richSnapshot, catalogConfig);
  assert.deepEqual(first, second);
  const parsed = JSON.parse(first["projects.json"]);
  // Version 2 carries the renamed combined issue/PR key. A version-1 consumer
  // must be turned away by the version gate rather than shown a shape it
  // cannot validate.
  assert.equal(parsed.version, 2);
  // Catalog v2 is a strict cross-repository contract. Release observation state belongs to the
  // source snapshot until a coordinated catalog version introduces it.
  assert.equal("releaseState" in parsed.projects[0], false);
  assert.deepEqual(parsed.projects[0].actions.map((action) => [action.kind, action.origin]), [
    ["source", "snapshot"], ["website", "snapshot"], ["ci", "snapshot"], ["release", "snapshot"],
    ["release-download", "snapshot"], ["docs", "config"], ["install", "config"], ["download", "config"],
  ]);
  assert.match(first["projects.md"], /\[Docs\]\(https:\/\/docs.github.com\/en\/repositories\)/);
  assert.match(first["projects.md"], /2 open issues\/PRs/);
  assert.match(first["projects.md"], /42 stars · 8 forks · 2 open issues\/PRs/);
  // Zero-valued vanity counts stay in the JSON but out of the prose; open work is always stated.
  const humbleSnapshot = structuredClone(richSnapshot);
  humbleSnapshot.projects.projects[0].stars = 0;
  humbleSnapshot.projects.projects[0].forks = 0;
  const humble = renderProjectCatalogArtifacts(humbleSnapshot, catalogConfig);
  assert.match(humble["projects.md"], /- \*\*Stats:\*\* 2 open issues\/PRs/);
  assert.doesNotMatch(humble["projects.md"], /0 stars|0 forks/);
  assert.equal(JSON.parse(humble["projects.json"]).projects[0].stars, 0);
  // GitHub's open_issues_count is issues plus pull requests, so the catalog key
  // must name the combined metric rather than claim an issue-only total.
  assert.equal(parsed.projects[0].openIssuesAndPullRequests, 2);
  assert.equal("openIssues" in parsed.projects[0], false);
  assert.doesNotMatch(first["projects.md"], /#readme|\/docs\/|releases\/latest/);
});

test("fails closed for unsafe observed URLs and control-bearing labels while escaping Markdown text", () => {
  const base = snapshot();
  assert.throws(() => renderProjectCatalogArtifacts({
    ...base,
    projects: { ...base.projects, projects: [{ ...base.projects.projects[0], sourceUrl: "https://user:pass@github.com/octocat/atlas" }] },
  }, config()), /safe HTTPS URL/);
  const escapedConfig = parseStaticConfig({
    ...rawConfig(),
    projects: [{ ...rawConfig().projects[0], label: "Atlas [stable]" }],
  });
  assert.match(renderProjectCatalogArtifacts(base, escapedConfig)["projects.md"], /## Atlas \\\[stable\\\]/);
  const controlConfig = parseStaticConfig({
    ...rawConfig(),
    projects: [{ ...rawConfig().projects[0], label: "Atlas\nstable" }],
  });
  assert.throws(() => renderProjectCatalogArtifacts(base, controlConfig), /invalid or overlong text/);
});

test("writes selected SVGs and a hash manifest while preserving unrelated siblings", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-output-"));
  try {
    const selected = parseStaticConfig({
      ...rawConfig(),
      cards: ["atlas", "projects"],
      responsiveAtlas: true,
    });
    const output = path.join(root, "assets", "commitatlas");
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "keep.txt"), "belongs to caller\n");
    const first = await generateStaticFromSnapshot({ root, config: selected, snapshot: snapshot() });
    const second = await generateStaticFromSnapshot({ root, config: selected, snapshot: snapshot() });
    assert.equal(first.written, true);
    assert.deepEqual(first.manifest, second.manifest);
    assert.deepEqual((await readdir(output)).sort(), [
      "atlas-compact.svg", "atlas.svg", "keep.txt", "manifest.json", "projects.json", "projects.md", "projects.svg",
    ]);
    assert.equal(await readFile(path.join(output, "keep.txt"), "utf8"), "belongs to caller\n");
    const manifest = JSON.parse(await readFile(path.join(output, "manifest.json"), "utf8"));
    assert.equal(manifest.artifacts.length, 5);
    assert.ok(manifest.artifacts.every((artifact) => /^[a-f0-9]{64}$/.test(artifact.sha256)));
    for (const artifact of manifest.artifacts) {
      const body = await readFile(path.join(output, artifact.path));
      assert.equal(body.byteLength, artifact.bytes);
      assert.equal(createHash("sha256").update(body).digest("hex"), artifact.sha256);
    }

    const switched = parseStaticConfig({
      ...rawConfig(),
      cards: ["atlas"],
      layout: "compact",
      responsiveAtlas: true,
    });
    await generateStaticFromSnapshot({ root, config: switched, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), ["atlas-wide.svg", "atlas.svg", "keep.txt", "manifest.json"]);

    const narrowed = parseStaticConfig({ ...rawConfig(), cards: ["atlas"], layout: "compact" });
    await generateStaticFromSnapshot({ root, config: narrowed, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), ["atlas.svg", "keep.txt", "manifest.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("writes theme variants from one snapshot with an independent v1 manifest per directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-theme-pairs-"));
  try {
    const paired = parseStaticConfig({
      ...rawConfig(),
      cards: ["atlas"],
      themes: [{ theme: "paper", outputDir: "assets/commitatlas/light" }],
    });
    const result = await generateStaticFromSnapshot({ root, config: paired, snapshot: snapshot() });
    assert.equal(result.outputDir, path.join(root, "assets", "commitatlas"));
    assert.equal(result.variants.length, 1);
    assert.equal(result.variants[0].theme, "paper");
    assert.equal(result.variants[0].outputDir, path.join(root, "assets", "commitatlas", "light"));
    assert.equal(result.manifest.version, 1);
    assert.equal(result.variants[0].manifest.version, 1);
    assert.deepEqual(result.manifest.window, result.variants[0].manifest.window);
    assert.equal(result.manifest.generatedAt, result.variants[0].manifest.generatedAt);
    assert.notEqual(
      await readFile(path.join(result.outputDir, "atlas.svg"), "utf8"),
      await readFile(path.join(result.variants[0].outputDir, "atlas.svg"), "utf8"),
    );
    for (const outputDir of [result.outputDir, result.variants[0].outputDir]) {
      const manifest = JSON.parse(await readFile(path.join(outputDir, "manifest.json"), "utf8"));
      assert.deepEqual(manifest.artifacts.map((artifact) => artifact.path), ["atlas.svg"]);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("validates every theme output before writing the primary directory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-theme-preflight-"));
  try {
    const configWithUnsafeVariant = {
      ...config(),
      themes: [{ theme: "paper", outputDir: "../outside" }],
    };
    await assert.rejects(
      generateStaticFromSnapshot({ root, config: configWithUnsafeVariant, snapshot: snapshot() }),
      /inside the repository/,
    );
    await assert.rejects(readFile(path.join(root, "assets", "commitatlas", "manifest.json")), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects duplicate resolved theme output directories before writing anything", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-theme-collision-"));
  try {
    const parsedConfigWithPaperVariantAt = (outputDir) => parseStaticConfig({
      ...rawConfig(),
      themes: [{ theme: "paper", outputDir }],
    });
    const colliding = {
      ...parsedConfigWithPaperVariantAt("assets/commitatlas/light"),
      outputDir: "assets/commitatlas/light",
    };
    await assert.rejects(
      generateStaticFromSnapshot({ root, config: colliding, snapshot: snapshot() }),
      /unique outputDir/,
    );
    assert.deepEqual(await readdir(root), [], "nothing may be created under the root");
    await assert.rejects(
      generateStaticFromSnapshot({ root, config: colliding, snapshot: snapshot(), dryRun: true }),
      /unique outputDir/,
    );
    const caseOnly = {
      ...parsedConfigWithPaperVariantAt("assets/commitatlas/light"),
      outputDir: "ASSETS/commitatlas/light",
    };
    await assert.rejects(
      generateStaticFromSnapshot({ root, config: caseOnly, snapshot: snapshot() }),
      /unique outputDir/,
    );
    assert.deepEqual(await readdir(root), [], "nothing may be created under the root");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("wraps untrusted release tags and workflow names in delimiter-safe code spans", () => {
  const hostileTags = [
    "v1.0-`code`",
    "v2 ``` x ` y",
    "`leading",
    "trailing`",
    "``",
    "a` [pwned](https://evil.example) `b",
    "v3 | piped",
  ];
  for (const tag of hostileTags) {
    const md = renderProjectCatalogArtifacts(withRelease(tag), config())["projects.md"];
    const line = markdownLine(md, "- **Release:**");
    assert.deepEqual(scanCodeSpans(line).map((span) => span.content), [tag], `tag ${JSON.stringify(tag)}`);
    assert.doesNotMatch(outsideCodeSpans(line), /\]\(|`/, `tag ${JSON.stringify(tag)} escaped its code span`);
  }

  const hostileWorkflow = "ci`x`|`` evil.yml";
  const workflowConfig = parseStaticConfig({
    ...rawConfig(),
    projects: [{ ...rawConfig().projects[0], workflow: hostileWorkflow }],
  });
  const base = snapshot();
  const md = renderProjectCatalogArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: [{ ...base.projects.projects[0], ci: { ...base.projects.projects[0].ci, workflow: hostileWorkflow } }],
    },
  }, workflowConfig)["projects.md"];
  const ciLine = markdownLine(md, "- **CI:**");
  assert.deepEqual(scanCodeSpans(ciLine).map((span) => span.content), [hostileWorkflow]);
  assert.doesNotMatch(outsideCodeSpans(ciLine), /`/);

  assert.equal(codeSpan("plain"), "`plain`");
  assert.equal(codeSpan("has ` one"), "``has ` one``");
  assert.equal(codeSpan("`edge`"), "`` `edge` ``");
  assert.throws(() => codeSpan(""), /empty value as a Markdown code span/);

  // The spec's "entirely spaces" exemption is U+0020 only. trim() also strips tab and NBSP, which
  // would skip the padding here and lose a space at each end when the reader applies the rule.
  assert.equal(codeSpan(" \t "), "`  \t  `");
  assert.deepEqual(scanCodeSpans(codeSpan(" \t ")).map((span) => span.content), [" \t "]);
  assert.equal(codeSpan(" "), "` `");
  assert.equal(codeSpan(NON_BREAKING_SPACE), "`\u00a0`");
  assert.equal(codeSpan("   "), "`   `");

  // A tag of nothing but non-ASCII whitespace trims to empty: drop the parenthetical, do not throw.
  const blank = renderProjectCatalogArtifacts(withRelease(NON_BREAKING_SPACE), config())["projects.md"];
  assert.equal(markdownLine(blank, "- **Release:**"), "- **Release:** Atlas release");
  assert.equal(JSON.parse(renderProjectCatalogArtifacts(withRelease(NON_BREAKING_SPACE), config())["projects.json"]).projects[0].release.tag, "");
});

test("emits no Markdown table rows, so a pipe can never break a cell", () => {
  const hostile = withRelease("v4 | x");
  const md = renderProjectCatalogArtifacts({
    ...hostile,
    projects: {
      ...hostile.projects,
      projects: [{ ...hostile.projects.projects[0], description: "Ships | fast | always" }],
    },
  }, config())["projects.md"];
  for (const line of md.split("\n")) {
    assert.doesNotMatch(line, /^\s*\|/, `table row emitted: ${line}`);
    assert.doesNotMatch(line, /^\s{0,3}\|?[\s:-]*-{3,}[\s:|-]*$/, `table delimiter row emitted: ${line}`);
    assert.doesNotMatch(outsideCodeSpans(line).replaceAll("\\|", ""), /\|/, `unescaped pipe outside a code span: ${line}`);
  }
  assert.match(md, /Ships \\\| fast \\\| always/);
});

test("names every non-GitHub destination without dropping legitimate project websites", () => {
  const linked = parseStaticConfig({
    ...rawConfig(),
    projects: [{
      ...rawConfig().projects[0],
      links: {
        docs: "https://docs.github.com/en/repositories",
        install: "https://www.npmjs.com/package/atlas",
      },
    }],
  });
  const base = snapshot();
  const rendered = renderProjectCatalogArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: [{
        ...base.projects.projects[0],
        websiteUrl: "https://atlas.example.com/docs",
        ci: { ...base.projects.projects[0].ci, url: "https://github.com/octocat/atlas/actions/runs/42" },
      }],
    },
  }, linked);
  const actions = JSON.parse(rendered["projects.json"]).projects[0].actions;
  assert.deepEqual(actions.map((action) => [action.kind, action.host, action.external]), [
    ["source", "github.com", false],
    ["website", "atlas.example.com", true],
    ["ci", "github.com", false],
    ["docs", "docs.github.com", false],
    ["install", "www.npmjs.com", true],
  ]);
  const md = rendered["projects.md"];
  assert.match(md, /- \[Website\]\(https:\/\/atlas\.example\.com\/docs\) — observed · external host `atlas\.example\.com`/);
  assert.match(md, /- \[Install\]\(https:\/\/www\.npmjs\.com\/package\/atlas\) — configured · external host `www\.npmjs\.com`/);
  assert.match(md, /- \[Source\]\(https:\/\/github\.com\/octocat\/atlas\) — observed\n/);
  assert.doesNotMatch(md, /- \[CI\][^\n]*external host/);

  // Configured links are restricted, not merely disclosed: a project's own domain never parses.
  assert.throws(() => parseStaticConfig({
    ...rawConfig(),
    projects: [{ ...rawConfig().projects[0], links: { docs: "https://atlas.example.com/docs" } }],
  }), /allowed host/);

  const lookalike = renderProjectCatalogArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: [{ ...base.projects.projects[0], websiteUrl: "https://github.com.evil.example/octocat/atlas" }],
    },
  }, config());
  const website = JSON.parse(lookalike["projects.json"]).projects[0].actions.find((action) => action.kind === "website");
  assert.deepEqual([website.host, website.external], ["github.com.evil.example", true]);
  assert.match(lookalike["projects.md"], /external host `github\.com\.evil\.example`/);

  // The rule is about the hostname, not who authored what it serves. A Pages hostname is chosen by
  // its owner, so it is disclosed; a release asset on a fixed GitHub hostname is not, even though
  // the binary behind it is entirely owner-supplied.
  const pages = renderProjectCatalogArtifacts({
    ...base,
    projects: {
      ...base.projects,
      projects: [{
        ...base.projects.projects[0],
        websiteUrl: "https://octocat.github.io/atlas",
        releaseState: "published",
        release: {
          tag: "v1",
          name: "Atlas 1",
          url: "https://github.com/octocat/atlas/releases/tag/v1",
          publishedAt: generatedAt,
          download: { name: "atlas.zip", url: "https://objects.githubusercontent.com/octocat/atlas.zip" },
        },
      }],
    },
  }, config());
  const classified = JSON.parse(pages["projects.json"]).projects[0].actions
    .map((action) => [action.kind, action.host, action.external]);
  assert.deepEqual(classified, [
    ["source", "github.com", false],
    ["website", "octocat.github.io", true],
    ["release", "github.com", false],
    ["release-download", "objects.githubusercontent.com", false],
    ["docs", "github.com", false],
  ]);
  assert.match(pages["projects.md"], /- \[Website\][^\n]*external host `octocat\.github\.io`/);
  assert.doesNotMatch(pages["projects.md"], /- \[Release download\][^\n]*external host/);
});

test("never removes a projects catalog file CommitAtlas did not write", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-owned-"));
  try {
    const output = path.join(root, "assets", "commitatlas");
    await mkdir(output, { recursive: true });
    const preExistingJson = '{"mine":true}\n';
    const preExistingMarkdown = "# my own project notes\n";
    await writeFile(path.join(output, "projects.json"), preExistingJson);
    await writeFile(path.join(output, "projects.md"), preExistingMarkdown);

    const withoutCatalog = parseStaticConfig({ ...rawConfig(), cards: ["atlas"] });
    await generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), ["atlas.svg", "manifest.json", "projects.json", "projects.md"]);
    assert.equal(await readFile(path.join(output, "projects.json"), "utf8"), preExistingJson);
    assert.equal(await readFile(path.join(output, "projects.md"), "utf8"), preExistingMarkdown);

    const withCatalog = parseStaticConfig({ ...rawConfig(), cards: ["atlas", "projects"] });
    await generateStaticFromSnapshot({ root, config: withCatalog, snapshot: snapshot() });
    assert.notEqual(await readFile(path.join(output, "projects.json"), "utf8"), preExistingJson);
    await generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), ["atlas.svg", "manifest.json"]);

    await writeFile(path.join(output, "projects.md"), preExistingMarkdown);
    await writeFile(path.join(output, "manifest.json"), "not json at all\n");
    await generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() });
    assert.equal(await readFile(path.join(output, "projects.md"), "utf8"), preExistingMarkdown);

    await generateStaticFromSnapshot({ root, config: withCatalog, snapshot: snapshot() });
    await writeFile(path.join(output, "manifest.json"), `${JSON.stringify({
      version: 1,
      generator: "SomethingElse",
      artifacts: [{ path: "projects.md" }],
    })}\n`);
    await generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() });
    assert.ok((await readdir(output)).includes("projects.md"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps the ownership record recoverable when cleanup is interrupted", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "commitatlas-resume-"));
  try {
    const output = path.join(root, "assets", "commitatlas");
    await mkdir(output, { recursive: true });
    const withCatalog = parseStaticConfig({ ...rawConfig(), cards: ["atlas", "projects"] });
    const withoutCatalog = parseStaticConfig({ ...rawConfig(), cards: ["atlas"] });
    await generateStaticFromSnapshot({ root, config: withCatalog, snapshot: snapshot() });
    const ownedManifest = await readFile(path.join(output, "manifest.json"), "utf8");
    const ownedMarkdown = await readFile(path.join(output, "projects.md"));

    // Interrupt cleanup for real: a non-recursive rm over a directory throws, so the run aborts
    // partway through stale collection. The manifest must still be the one that records ownership.
    await rm(path.join(output, "projects.md"), { force: true });
    await mkdir(path.join(output, "projects.md"));
    await writeFile(path.join(output, "projects.md", "blocker.txt"), "makes rm throw\n");
    await assert.rejects(generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() }));
    assert.equal(await readFile(path.join(output, "manifest.json"), "utf8"), ownedManifest);

    // Restoring the exact recorded bytes makes the interrupted cleanup safe to retry.
    await rm(path.join(output, "projects.md"), { recursive: true, force: true });
    await writeFile(path.join(output, "projects.md"), ownedMarkdown);
    await generateStaticFromSnapshot({ root, config: withoutCatalog, snapshot: snapshot() });
    assert.deepEqual((await readdir(output)).sort(), ["atlas.svg", "manifest.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function withRelease(tag) {
  const base = snapshot();
  return {
    ...base,
    projects: {
      ...base.projects,
      projects: [{
        ...base.projects.projects[0],
        releaseState: "published",
        release: {
          tag,
          name: "Atlas release",
          url: "https://github.com/octocat/atlas/releases/tag/latest",
          publishedAt: generatedAt,
          download: null,
        },
      }],
    },
  };
}

function markdownLine(markdown, prefix) {
  const line = markdown.split("\n").find((candidate) => candidate.startsWith(prefix));
  assert.ok(line, `no line starting with ${prefix}`);
  return line;
}

/**
 * Independent CommonMark 0.31 §6.1 code-span scanner, written from the spec rather than from the
 * renderer: an opening backtick run is closed by the next run of exactly the same length, and a
 * single U+0020 is stripped from each end when the content begins and ends with one without
 * consisting entirely of them. An opener with no matching closer is literal text.
 *
 * Limitation: this scans one raw line for backticks only. A real parser resolves link destinations
 * before code spans, so a backtick smuggled into a URL as `%60` looks line-destroying here while
 * rendering correctly in practice. That direction is a false positive, never a false negative, so
 * the scanner stays sound for what these tests assert.
 */
function scanCodeSpans(line) {
  const runs = [...line.matchAll(/`+/g)];
  const spans = [];
  let index = 0;
  while (index < runs.length) {
    const open = runs[index];
    let closing = index + 1;
    while (closing < runs.length && runs[closing][0].length !== open[0].length) closing += 1;
    if (closing >= runs.length) {
      index += 1;
      continue;
    }
    const close = runs[closing];
    let content = line.slice(open.index + open[0].length, close.index);
    if (content.startsWith(" ") && content.endsWith(" ") && !/^ *$/.test(content)) content = content.slice(1, -1);
    spans.push({ content, start: open.index, end: close.index + close[0].length });
    index = closing + 1;
  }
  return spans;
}

function outsideCodeSpans(line) {
  let remainder = "";
  let cursor = 0;
  for (const span of scanCodeSpans(line)) {
    remainder += line.slice(cursor, span.start);
    cursor = span.end;
  }
  return remainder + line.slice(cursor);
}

function rawConfig() {
  return {
    version: 1,
    user: "OctoCat",
    theme: "ember",
    days: 365,
    motion: "subtle",
    layout: "wide",
    outputDir: "assets/commitatlas",
    projects: [{
      repo: "OctoCat/atlas",
      label: "Atlas",
      lifecycle: "active",
      workflow: "ci.yml",
      links: { docs: "https://github.com/octocat/atlas#readme" },
    }],
  };
}

function config() {
  return parseStaticConfig(rawConfig());
}

function snapshot(dayCount = 365) {
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(Date.UTC(2025, 7, 21 + index)).toISOString().slice(0, 10);
    const count = index % 5;
    return { date, count, level: count };
  });
  const contributions = {
    version: 1,
    login: "octocat",
    totalContributions: days.reduce((sum, day) => sum + day.count, 0),
    commits: 78,
    issues: 7,
    pullRequests: 12,
    reviews: 3,
    breakdownBasis: "public-profile-percentages",
    days,
    freshness: { generatedAt, source: "github-profile-html", mode: "live" },
  };
  const metrics = calculateContributionMetrics({ version: 1, days }, {
    asOf: days.at(-1).date,
    days: days.length,
    commits: contributions.commits,
    issues: contributions.issues,
    pullRequests: contributions.pullRequests,
    reviews: contributions.reviews,
    breakdownBasis: contributions.breakdownBasis,
  });
  return {
    version: 1,
    profile: {
      version: 1,
      login: "octocat",
      name: "The Octocat",
      profileUrl: "https://github.com/octocat",
      publicRepositories: 24,
      followers: 312,
      following: 48,
      stars: 487,
      forks: 96,
      primaryLanguages: [
        { name: "TypeScript", repositories: 9, share: 60 },
        { name: "Python", repositories: 6, share: 40 },
      ],
      latestPushAt: generatedAt,
      repositoriesTruncated: false,
      freshness: { generatedAt, source: "github-rest", mode: "live" },
    },
    contributions,
    metrics,
    projects: {
      version: 1,
      owner: "octocat",
      projects: [{
        repo: "octocat/atlas",
        name: "atlas",
        description: "Maps public GitHub signals.",
        sourceUrl: "https://github.com/octocat/atlas",
        websiteUrl: null,
        lifecycle: "active",
        primaryLanguage: "TypeScript",
        stars: 42,
        forks: 8,
        openIssuesAndPullRequests: 2,
        pushedAt: generatedAt,
        license: "GPL-3.0-only",
        ci: { state: "passing", label: "Passing", workflow: "ci.yml", url: null, checkedAt: generatedAt, headSha: null },
        releaseState: "none",
        release: null,
      }],
      freshness: { generatedAt, source: "github-rest", mode: "live" },
    },
    freshness: { generatedAt, source: "github-profile-html", mode: "live" },
  };
}
