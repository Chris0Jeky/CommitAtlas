import assert from "node:assert/strict";
import test from "node:test";
import { encodeWorkflowMapComponent } from "./github/workflow-map";
import {
  parseActivityDays,
  parseAtlasLayout,
  parseMotion,
  parseMotionTarget,
  parseStandaloneMotion,
  parseSvgAtlasQuery,
  parseSvgSceneQuery,
  parseSvgActivityQuery,
  parseSvgLanguagesQuery,
  parseSvgProfileQuery,
  parseSvgProjectsQuery,
  parseSvgStreakQuery,
  parseTheme,
} from "./svg-routes";

test("accepts every SVG theme and defaults omitted theme to aurora", () => {
  assert.equal(parseTheme(null), "aurora");
  for (const theme of ["aurora", "midnight", "paper", "ember"] as const) {
    assert.equal(parseTheme(theme), theme);
  }
});

test("rejects invalid, non-ASCII, and empty themes", () => {
  for (const theme of ["", "Aurora", "aurora ", "áurora", "neon"]) {
    assert.throws(() => parseTheme(theme), /theme/);
  }
});

test("accepts the inclusive ASCII activity day boundaries and defaults to 365", () => {
  assert.equal(parseActivityDays(null), 365);
  assert.equal(parseActivityDays("7"), 7);
  assert.equal(parseActivityDays("365"), 365);
  assert.equal(parseActivityDays("366"), 366);
  assert.equal(parseActivityDays("730"), 730);
  assert.equal(parseActivityDays("auto"), "auto");
});

test("rejects signs, decimals, non-ASCII digits, and out-of-range activity days", () => {
  for (const value of ["6", "731", "+7", "-1", "7.0", "０７", "٧", "0070", "Auto", "automatic", " auto"]) {
    assert.throws(() => parseActivityDays(value), /days must be an integer from 7 to 730/);
  }
});

test("parses a canonical atlas query with optional project health and motion", () => {
  const query = parseSvgAtlasQuery(new URLSearchParams(
    "user=octocat&repos=atlas,quiet&states=atlas:active,quiet:maintenance&workflows=atlas:ci.yml&days=365&theme=ember&motion=none&layout=compact&demo=true",
  ));
  assert.deepEqual(query.projects, [
    { repository: "atlas", lifecycle: "active", workflow: "ci.yml" },
    { repository: "quiet", lifecycle: "maintenance", workflow: null },
  ]);
  assert.equal(query.motion, "none");
  assert.equal(query.layout, "compact");
  assert.equal(query.canonical, "user=octocat&repos=atlas%2Cquiet&states=atlas%3Aactive%2Cquiet%3Amaintenance&workflows=atlas%3Aci.yml&demo=true&theme=ember&days=365&motion=none&layout=compact");
  assert.equal(parseMotion(null), "subtle");
  assert.equal(parseStandaloneMotion(null), "none");
  assert.equal(parseStandaloneMotion("subtle"), "subtle");
  assert.equal(parseAtlasLayout(null), "wide");
  assert.throws(() => parseMotion("fast"), /motion/);
  assert.throws(() => parseStandaloneMotion("fast"), /motion/);
  assert.throws(() => parseAtlasLayout("fluid"), /layout/);
  assert.throws(() => parseSvgAtlasQuery(new URLSearchParams("user=octocat&states=atlas:active")), /require repos/);
});

test("parses profile, streak, activity, and language contracts with canonical ordering", () => {
  const profile = parseSvgProfileQuery(new URLSearchParams("theme=paper&demo=true&user=octocat"));
  assert.deepEqual(profile, { user: "octocat", demo: true, theme: "paper", motion: "none", canonical: "user=octocat&demo=true&theme=paper&motion=none" });
  assert.deepEqual(parseSvgStreakQuery(new URLSearchParams("user=octocat")), {
    user: "octocat", demo: false, theme: "aurora", days: 365, motion: "none", canonical: "user=octocat&demo=false&theme=aurora&days=365&motion=none",
  });
  assert.deepEqual(parseSvgStreakQuery(new URLSearchParams("user=octocat&days=730")), {
    user: "octocat", demo: false, theme: "aurora", days: 730, motion: "none", canonical: "user=octocat&demo=false&theme=aurora&days=730&motion=none",
  });
  assert.deepEqual(parseSvgActivityQuery(new URLSearchParams("user=octocat&days=auto")), {
    user: "octocat", demo: false, theme: "aurora", days: "auto", motion: "none", canonical: "user=octocat&demo=false&theme=aurora&days=auto&motion=none",
  });
  assert.deepEqual(parseSvgLanguagesQuery(new URLSearchParams("user=octocat&theme=ember")), {
    user: "octocat", demo: false, theme: "ember", motion: "none", canonical: "user=octocat&demo=false&theme=ember&motion=none",
  });
  assert.deepEqual(parseSvgActivityQuery(new URLSearchParams("days=7&user=octocat&demo=false&theme=midnight&motion=subtle")), {
    user: "octocat", demo: false, theme: "midnight", days: 7, motion: "subtle",
    canonical: "user=octocat&demo=false&theme=midnight&days=7&motion=subtle",
  });
});


test("accepts ambient and rejects cinematic across every hosted SVG query", () => {
  const routes: readonly {
    readonly parse: (parameters: URLSearchParams) => { readonly motion: string; readonly canonical: string };
    readonly base: string;
  }[] = [
    { parse: parseSvgProfileQuery, base: "user=octocat&demo=true&theme=aurora" },
    { parse: parseSvgStreakQuery, base: "user=octocat&demo=true&theme=aurora" },
    { parse: parseSvgLanguagesQuery, base: "user=octocat&demo=true&theme=aurora" },
    { parse: parseSvgActivityQuery, base: "user=octocat&demo=true&theme=aurora&days=365" },
    { parse: parseSvgAtlasQuery, base: "user=octocat&demo=true&theme=aurora&days=365&layout=wide" },
    { parse: parseSvgProjectsQuery, base: "owner=octocat&repos=atlas&states=atlas:active&demo=true&theme=aurora" },
    { parse: parseSvgSceneQuery, base: "user=octocat&demo=true" },
  ];

  for (const { parse, base } of routes) {
    const ambient = parse(new URLSearchParams(`${base}&motion=ambient`));
    assert.equal(ambient.motion, "ambient");
    assert.match(ambient.canonical, /(?:^|&)motion=ambient(?:&|$)/);
    assert.throws(
      () => parse(new URLSearchParams(`${base}&motion=cinematic`)),
      /motion must be none, subtle, or ambient/,
    );
  }
});
test("accepts the studio target as a trailing canonical key and rejects other targets", () => {
  const routes: readonly {
    readonly parse: (parameters: URLSearchParams) => { readonly motionTarget?: "studio"; readonly canonical: string };
    readonly base: string;
    readonly canonicalBase?: string;
  }[] = [
    { parse: parseSvgProfileQuery, base: "user=octocat&demo=true&theme=aurora&motion=ambient" },
    { parse: parseSvgStreakQuery, base: "user=octocat&demo=true&theme=aurora&days=365&motion=ambient" },
    { parse: parseSvgLanguagesQuery, base: "user=octocat&demo=true&theme=aurora&motion=ambient" },
    { parse: parseSvgActivityQuery, base: "user=octocat&demo=true&theme=aurora&days=365&motion=ambient" },
    { parse: parseSvgAtlasQuery, base: "user=octocat&demo=true&theme=aurora&days=365&motion=ambient&layout=wide" },
    { parse: parseSvgProjectsQuery, base: "owner=octocat&repos=atlas&states=atlas:active&demo=true&theme=aurora&motion=ambient",
      canonicalBase: "owner=octocat&repos=atlas&states=atlas%3Aactive&demo=true&theme=aurora&motion=ambient" },
    { parse: parseSvgSceneQuery, base: "user=octocat&demo=true&motion=ambient" },
  ];
  for (const { parse, base, canonicalBase = base } of routes) {
    const studio = parse(new URLSearchParams(`${base}&target=studio`));
    assert.equal(studio.motionTarget, "studio");
    assert.equal(studio.canonical, `${canonicalBase}&target=studio`);
    const omitted = parse(new URLSearchParams(base));
    assert.equal(omitted.motionTarget, undefined);
    assert.equal(omitted.canonical, canonicalBase);
    const explicit = parse(new URLSearchParams(`${base}&target=github-readme`));
    assert.equal(explicit.motionTarget, undefined);
    assert.equal(explicit.canonical, canonicalBase);
    for (const bad of ["web", "cinema", "Studio", ""]) {
      assert.throws(() => parse(new URLSearchParams(`${base}&target=${bad}`)), /target must be github-readme or studio/u);
    }
  }
  assert.equal(parseMotionTarget(null), "github-readme");
  assert.equal(parseMotionTarget("github-readme"), "github-readme");
  assert.equal(parseMotionTarget("studio"), "studio");
});

test("rejects unknown and duplicate SVG keys before query values are read", () => {
  for (const query of [
    "user=octocat&unknown=x",
    "user=octocat&user=other",
    "user=octocat&theme=aurora&theme=paper",
  ]) {
    assert.throws(() => parseSvgProfileQuery(new URLSearchParams(query)), /unknown|duplicate/);
  }
  assert.throws(() => parseSvgActivityQuery(new URLSearchParams("user=octocat&days=7&days=8")), /duplicate/);
});

test("preserves project order and aligns explicit lifecycle and optional workflow values", () => {
  const query = parseSvgProjectsQuery(new URLSearchParams(
    "theme=ember&demo=true&owner=acme&repos=Beta,alpha&states=alpha:planned,Beta:active&workflows=alpha:release.yml",
  ));
  assert.deepEqual(query.repos, ["Beta", "alpha"]);
  assert.deepEqual(query.projects, [
    { repository: "Beta", lifecycle: "active", workflow: null },
    { repository: "alpha", lifecycle: "planned", workflow: "release.yml" },
  ]);
  assert.equal(query.canonical, "owner=acme&repos=Beta%2Calpha&states=Beta%3Aactive%2Calpha%3Aplanned&workflows=alpha%3Arelease.yml&demo=true&theme=ember&motion=none");
});

test("canonicalizes escaped workflow delimiters without semantic collisions", () => {
  const workflow = "ci,release:nightly.yml";
  const query = parseSvgProjectsQuery(new URLSearchParams({
    owner: "acme",
    repos: "alpha",
    states: "alpha:active",
    workflows: `alpha:${encodeWorkflowMapComponent(workflow)}`,
    demo: "true",
    theme: "paper",
  }));
  assert.equal(query.workflows.get("alpha"), workflow);
  assert.equal(query.canonical, "owner=acme&repos=alpha&states=alpha%3Aactive&workflows=alpha%3Aci%252Crelease%253Anightly.yml&demo=true&theme=paper&motion=none");
});

test("omitted and survey packs share a canonical key and other packs stay distinct", () => {
  const base = "user=octocat&demo=false";
  const omitted = parseSvgSceneQuery(new URLSearchParams(base));
  const survey = parseSvgSceneQuery(new URLSearchParams(`${base}&pack=survey`));
  const orbital = parseSvgSceneQuery(new URLSearchParams(`${base}&pack=orbital`));
  assert.equal(omitted.pack, "survey");
  assert.equal(survey.pack, "survey");
  assert.equal(orbital.pack, "orbital");
  assert.equal(omitted.canonical, survey.canonical);
  assert.equal(omitted.canonical.includes("pack="), false);
  assert.equal(orbital.canonical.includes("pack=orbital"), true);
  assert.notEqual(omitted.canonical, orbital.canonical);
  assert.throws(() => parseSvgSceneQuery(new URLSearchParams(`${base}&pack=nope`)), /pack must be orbital, survey, spectral, or terminal/);
});

test("requires exact project inputs and rejects invalid workflow identities", () => {
  assert.throws(() => parseSvgProjectsQuery(new URLSearchParams("owner=acme&repos=alpha&states=alpha:active&workflows=other:ci.yml")), /requested repositories/);
  assert.throws(() => parseSvgProjectsQuery(new URLSearchParams("owner=acme&repos=alpha&states=alpha:active&workflows=alpha:ci.yml&workflows=alpha:docs.yml")), /duplicate/);
  for (const workflow of ["", ".", "..", ".github/../ci.yml", "ci.yml\u0000"]) {
    assert.throws(() => parseSvgProjectsQuery(new URLSearchParams(`owner=acme&repos=alpha&states=alpha:active&workflows=alpha:${encodeURIComponent(workflow)}`)), /invalid/);
  }
});
