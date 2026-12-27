import assert from "node:assert/strict";
import test from "node:test";
import { parseLifecycleMap, parseRepositoryNames, parseWorkflowMap } from "@/lib/github/validation";
import { parseSvgAtlasQuery, parseSvgActivityQuery, parseSvgProfileQuery, parseSvgProjectsQuery, parseSvgSceneQuery } from "@/lib/svg-routes";
import { listScenes } from "@/packages/svg/src/index";
import {
  buildStudioConfigurationKey,
  buildStudioRouteUrl,
  buildStudioSceneUrl,
  buildStudioSourceUrl,
  isCopyableStudioOrigin,
  isValidStudioOwner,
  studioSelectionFromQuery,
  isStudioPreviewCurrent,
  resolveStudioBaseUrl,
  STUDIO_SCENE_IDS,
  STUDIO_SCENE_PACKS,
  STUDIO_SCENE_SUPPORTED_PACKS,
  isDrawnScenePack,
  type StudioCardKind,
} from "./studio-urls";

test("copies embeds only from a deployed HTTPS Studio origin", () => {
  assert.equal(isCopyableStudioOrigin("https://commit-atlas.example"), true);
  assert.equal(isCopyableStudioOrigin("https://preview.commit-atlas.example"), true);
  assert.equal(isCopyableStudioOrigin("http://commit-atlas.example"), false);
  assert.equal(isCopyableStudioOrigin("http://localhost:3000"), false);
  assert.equal(isCopyableStudioOrigin("https://localhost:3000"), false);
  assert.equal(isCopyableStudioOrigin("http://127.0.0.1:3000"), false);
  assert.equal(isCopyableStudioOrigin("http://[::1]:3000"), false);
  assert.equal(isCopyableStudioOrigin("https://atlas.local"), false);
  assert.equal(isCopyableStudioOrigin("not a URL"), false);
});

const projects = [
  { repo: "alpha", lifecycle: "active", workflow: "ci file.yml" },
  { repo: " beta ", lifecycle: "planned", workflow: " docs.yml " },
  { repo: "gamma", lifecycle: "paused", workflow: "  " },
];

test("builds all eight shipped card paths", () => {
  const paths: Record<StudioCardKind, string> = {
    atlas: "/api/v1/cards/atlas.svg",
    profile: "/api/v1/cards/profile.svg",
    streak: "/api/v1/cards/streak.svg",
    breakdown: "/api/v1/cards/breakdown.svg",
    rhythm: "/api/v1/cards/rhythm.svg",
    activity: "/api/v1/cards/activity.svg",
    languages: "/api/v1/cards/languages.svg",
    projects: "/api/v1/projects.svg",
  };

  for (const [kind, expectedPath] of Object.entries(paths) as [StudioCardKind, string][]) {
    const url = buildStudioRouteUrl(kind, { owner: "octocat", theme: "ember", demo: true, projects });
    assert.equal(new URL(`https://example.test${url}`).pathname, expectedPath);
  }
});

test("uses separate JSON and SVG project route paths", () => {
  const options = { owner: "octocat", theme: "paper", demo: false, projects };
  const json = new URL(`https://example.test${buildStudioRouteUrl("projects", options, "json")}`);
  const svg = new URL(`https://example.test${buildStudioRouteUrl("projects", options, "svg")}`);
  assert.equal(json.pathname, "/api/v1/projects");
  assert.equal(svg.pathname, "/api/v1/projects.svg");
  assert.equal(json.searchParams.has("theme"), false);
  assert.equal(json.searchParams.has("motion"), false);
  assert.equal(svg.searchParams.get("theme"), "paper");
  assert.equal(svg.searchParams.get("motion"), "none");
});

test("omits a blank project instead of leaving a repository hole", () => {
  const url = buildStudioRouteUrl("projects", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    projects: [
      { repo: "alpha", lifecycle: "active", workflow: "" },
      { repo: " ", lifecycle: "planned", workflow: "ci.yml" },
      { repo: "beta", lifecycle: "maintenance", workflow: "" },
    ],
  });
  const parsed = new URL(`https://example.test${url}`);
  assert.equal(parsed.searchParams.get("repos"), "alpha,beta");
  assert.equal(parsed.searchParams.get("states"), "alpha:active,beta:maintenance");
  assert.equal(parsed.searchParams.get("workflows"), null);
});

test("propagates only aligned, nonblank workflows with URL encoding", () => {
  const url = buildStudioRouteUrl("projects", { owner: "octocat", theme: "ember", demo: true, projects });
  const parsed = new URL(`https://example.test${url}`);
  assert.equal(parsed.searchParams.get("workflows"), "alpha:ci file.yml,beta:docs.yml");
  assert.match(url, /workflows=alpha%3Aci\+file\.yml%2Cbeta%3Adocs\.yml/);
});

test("round-trips workflow identities containing map delimiters", () => {
  const url = buildStudioRouteUrl("projects", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    projects: [{ repo: "alpha", lifecycle: "active", workflow: "ci,release:nightly.yml" }],
  });
  const value = new URL(`https://example.test${url}`).searchParams.get("workflows");
  assert.equal(value, "alpha:ci%2Crelease%3Anightly.yml");
  assert.equal(parseWorkflowMap(value, ["alpha"]).get("alpha"), "ci,release:nightly.yml");
});

test("keeps the full six-project UI contract parseable by the receiving route", () => {
  const longProjects = Array.from({ length: 6 }, (_, index) => ({
    repo: `${String.fromCharCode(97 + index)}${"x".repeat(99)}`,
    lifecycle: "maintenance",
    workflow: "ci,release.yml",
  }));
  const url = new URL(`https://example.test${buildStudioRouteUrl("projects", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    projects: longProjects,
  })}`);
  const repositories = parseRepositoryNames(url.searchParams.get("repos"));
  assert.equal(parseLifecycleMap(url.searchParams.get("states"), repositories).size, 6);
  assert.equal(parseWorkflowMap(url.searchParams.get("workflows"), repositories).size, 6);
});

test("omits workflows when every configured workflow is blank", () => {
  const url = buildStudioRouteUrl("projects", {
    owner: "octocat",
    theme: "midnight",
    demo: false,
    projects: [{ repo: "alpha", lifecycle: "active", workflow: " " }],
  });
  assert.equal(new URL(`https://example.test${url}`).searchParams.has("workflows"), false);
});

test("preserves user, theme, days, and demo query semantics", () => {
  const activity = new URL(`https://example.test${buildStudioRouteUrl("activity", {
    owner: "octocat",
    theme: "aurora",
    demo: false,
    days: 120,
  })}`);
  assert.equal(activity.searchParams.get("user"), "octocat");
  assert.equal(activity.searchParams.get("theme"), "aurora");
  assert.equal(activity.searchParams.get("days"), "120");
  assert.equal(activity.searchParams.get("demo"), "false");
  assert.equal(activity.searchParams.get("motion"), "none");

  const atlas = new URL(`https://example.test${buildStudioRouteUrl("atlas", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    days: 365,
    motion: "none",
    layout: "compact",
    projects,
  })}`);
  assert.equal(atlas.searchParams.get("user"), "octocat");
  assert.equal(atlas.searchParams.get("motion"), "none");
  assert.equal(atlas.searchParams.get("layout"), "compact");
  assert.equal(atlas.searchParams.get("repos"), "alpha,beta,gamma");

  const project = new URL(`https://example.test${buildStudioRouteUrl("projects", {
    owner: "octocat",
    theme: "paper",
    demo: true,
    projects: [{ repo: "alpha", lifecycle: "active" }],
  })}`);
  assert.equal(project.searchParams.get("theme"), "paper");
  assert.equal(project.searchParams.get("demo"), "true");
  assert.equal(project.searchParams.get("motion"), "none");
});

test("emits card URLs in the public route canonical order", () => {
  assert.equal(buildStudioRouteUrl("profile", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    motion: "subtle",
  }), "/api/v1/cards/profile.svg?user=octocat&demo=true&theme=ember&motion=subtle");
  assert.equal(buildStudioRouteUrl("activity", {
    owner: "octocat",
    theme: "paper",
    demo: true,
    days: 90,
  }), "/api/v1/cards/activity.svg?user=octocat&demo=true&theme=paper&days=90&motion=none");
  assert.equal(buildStudioRouteUrl("breakdown", {
    owner: "octocat",
    theme: "paper",
    demo: true,
    days: 30,
  }), "/api/v1/cards/breakdown.svg?user=octocat&demo=true&theme=paper&days=30&motion=none");
  assert.equal(buildStudioRouteUrl("rhythm", {
    owner: "octocat",
    theme: "aurora",
    demo: false,
    days: 120,
  }), "/api/v1/cards/rhythm.svg?user=octocat&demo=false&theme=aurora&days=120&motion=none");
  assert.equal(buildStudioRouteUrl("atlas", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    days: 365,
    motion: "none",
    layout: "compact",
  }), "/api/v1/cards/atlas.svg?user=octocat&demo=true&theme=ember&days=365&motion=none&layout=compact");
});


test("emits ambient motion in hosted URLs and treats it as route-affecting configuration", () => {
  assert.equal(buildStudioRouteUrl("profile", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    motion: "ambient",
  }), "/api/v1/cards/profile.svg?user=octocat&demo=true&theme=ember&motion=ambient");

  const subtle = buildStudioConfigurationKey({ owner: "octocat", theme: "ember", demo: true, motion: "subtle" });
  const ambient = buildStudioConfigurationKey({ owner: "octocat", theme: "ember", demo: true, motion: "ambient" });
  assert.notEqual(ambient, subtle);
});
test("binds a successful origin to the exact route-affecting configuration", () => {
  const baseline = { owner: " octocat ", theme: "ember", demo: true, projects };
  const key = buildStudioConfigurationKey(baseline);

  assert.equal(key, buildStudioConfigurationKey({
    ...baseline,
    owner: "octocat",
    projects: projects.map((project) => ({ ...project, repo: project.repo.trim() })),
  }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, owner: "Octocat" }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, owner: "other" }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, theme: "paper" }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, demo: false }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, motion: "none" }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, layout: "compact" }));
  assert.notEqual(key, buildStudioConfigurationKey({
    ...baseline,
    projects: projects.map((project, index) => index === 0 ? { ...project, lifecycle: "paused" } : project),
  }));
  assert.notEqual(key, buildStudioConfigurationKey({
    ...baseline,
    projects: projects.map((project, index) => index === 0 ? { ...project, workflow: "other.yml" } : project),
  }));

  const validated = { key, origin: "https://atlas.example" };
  assert.equal(isStudioPreviewCurrent(key, validated), true);
  assert.equal(isStudioPreviewCurrent("changed", validated), false);
  assert.equal(isStudioPreviewCurrent(key, null), false);
  assert.equal(resolveStudioBaseUrl(key, validated, "https://placeholder.example"), "https://atlas.example");
  assert.equal(resolveStudioBaseUrl("changed", validated, "https://placeholder.example"), "https://placeholder.example");
});

test("the Studio preview window matches every date-window README embed", async () => {
  const urls = await import("./studio-urls");
  const { buildStudioMarkdown } = await import("./studio-markdown");
  assert.equal(urls.STUDIO_PREVIEW_DAYS, 365);
  const markdown = buildStudioMarkdown({
    renderedCardIds: new Set(["atlas", "profile", "streak", "breakdown", "rhythm", "activity", "languages", "projects"]),
    baseUrl: "https://studio.example", owner: "octocat", theme: "ember", demo: true,
    projects: [], selectedCards: new Set(["atlas", "activity", "breakdown", "rhythm"]),
    hasCurrentContributions: true, hasCurrentLanguages: true,
  });
  const embeds = [...markdown.matchAll(/(?:src|srcset)="([^"]+)"/g)];
  assert.equal(embeds.length, 12);
  for (const [, url] of embeds) {
    assert.equal(new URL(url!).searchParams.get("days"), String(urls.STUDIO_PREVIEW_DAYS));
  }
});

test("lists exactly the hosted instrument and map scenes", () => {
  const hosted = listScenes()
    .filter((scene) => scene.family === "instrument" || scene.family === "map")
    .map((scene) => scene.id);
  assert.deepEqual([...STUDIO_SCENE_IDS], hosted);
  for (const id of STUDIO_SCENE_IDS) {
    const scene = listScenes().find((item) => item.id === id);
    assert.ok(scene);
    assert.deepEqual([...STUDIO_SCENE_SUPPORTED_PACKS[id]], [...scene.supportedPacks]);
  }
});

test("a pack is offered only when a hosted scene draws it", () => {
  const drawn = new Set(listScenes().filter((scene) => (STUDIO_SCENE_IDS as readonly string[]).includes(scene.id)).flatMap((scene) => [...scene.supportedPacks]));
  assert.ok(isDrawnScenePack("survey"), "the default pack always works");
  for (const pack of STUDIO_SCENE_PACKS) assert.equal(isDrawnScenePack(pack), drawn.has(pack), pack);
});

test("scene preview URLs are the route canonical query", () => {
  assert.deepEqual([...STUDIO_SCENE_PACKS], ["survey", "orbital", "spectral", "terminal"]);
  const defaults = buildStudioSceneUrl("evidence-coverage", {
    owner: "octocat",
    theme: "aurora",
    demo: true,
    days: 365,
    motion: "none",
    layout: "wide",
    pack: "survey",
  });
  assert.equal(defaults, "/api/v1/scenes/evidence-coverage.svg?user=octocat&demo=true");
  const selected = buildStudioSceneUrl("evidence-coverage", {
    owner: "octocat",
    theme: "ember",
    demo: true,
    days: 365,
    motion: "ambient",
    layout: "compact",
    pack: "orbital",
    projects,
  });
  const parsed = new URL(`https://example.test${selected}`);
  assert.equal(parsed.pathname, "/api/v1/scenes/evidence-coverage.svg");
  assert.equal(parsed.searchParams.get("pack"), "orbital");
  assert.equal(parsed.searchParams.get("motion"), "ambient");
  assert.equal(parsed.searchParams.get("layout"), "compact");
  assert.equal(parsed.searchParams.has("days"), false);
  const query = parseSvgSceneQuery(parsed.searchParams);
  assert.equal(query.canonical, parsed.search.slice(1));
  assert.equal(query.pack, "orbital");
  assert.throws(() => buildStudioSceneUrl("not-a-scene", {
    owner: "octocat", theme: "ember", demo: true,
  }), /unknown studio scene/);
});

test("studio preview target URLs are canonical while copied Markdown stays bounded", async () => {
  const options = { owner: "octocat", theme: "ember", demo: true, days: 365, motion: "ambient" as const,
    projects: [{ repo: "alpha", lifecycle: "active" }], target: "studio" as const };
  const parsers: Record<Exclude<StudioCardKind, "projects">, typeof parseSvgProfileQuery> = {
    atlas: parseSvgAtlasQuery as unknown as typeof parseSvgProfileQuery,
    profile: parseSvgProfileQuery,
    streak: parseSvgActivityQuery as unknown as typeof parseSvgProfileQuery,
    breakdown: parseSvgActivityQuery as unknown as typeof parseSvgProfileQuery,
    rhythm: parseSvgActivityQuery as unknown as typeof parseSvgProfileQuery,
    activity: parseSvgActivityQuery as unknown as typeof parseSvgProfileQuery,
    languages: parseSvgProfileQuery,
  };
  for (const kind of Object.keys(parsers) as (keyof typeof parsers)[]) {
    const url = new URL(`https://example.test${buildStudioRouteUrl(kind, options)}`);
    assert.equal(url.searchParams.get("target"), "studio", kind);
    const parsed = parsers[kind](url.searchParams);
    assert.equal(parsed.canonical, url.search.slice(1), kind);
    assert.equal((parsed as { readonly motionTarget?: string }).motionTarget, "studio", kind);
  }
  const projectsUrl = new URL(`https://example.test${buildStudioRouteUrl("projects", options)}`);
  assert.equal(projectsUrl.searchParams.get("target"), "studio");
  const parsedProjects = parseSvgProjectsQuery(projectsUrl.searchParams);
  assert.equal(parsedProjects.canonical, projectsUrl.search.slice(1));
  assert.equal(parsedProjects.motionTarget, "studio");
  const jsonUrl = new URL(`https://example.test${buildStudioRouteUrl("projects", options, "json")}`);
  assert.equal(jsonUrl.searchParams.has("target"), false);
  for (const id of STUDIO_SCENE_IDS) {
    const sceneUrl = new URL(`https://example.test${buildStudioSceneUrl(id, { ...options, motion: "ambient", pack: "survey" })}`);
    assert.equal(sceneUrl.searchParams.get("target"), "studio", id);
    const parsedScene = parseSvgSceneQuery(sceneUrl.searchParams);
    assert.equal(parsedScene.canonical, sceneUrl.search.slice(1), id);
    assert.equal(parsedScene.motionTarget, "studio", id);
  }
  const { buildStudioMarkdown } = await import("./studio-markdown");
  const markdown = buildStudioMarkdown({
    baseUrl: "https://studio.example", owner: "octocat", theme: "ember", demo: true,
    projects: options.projects, selectedCards: new Set(["profile"]), renderedCardIds: new Set(["profile"]),
    hasCurrentContributions: true, hasCurrentLanguages: true, motion: "ambient",
    selectedScenes: new Set(["chronograph"]), renderedSceneIds: new Set(["chronograph"]),
  });
  assert.ok(markdown.includes("profile.svg"));
  assert.ok(markdown.includes("chronograph.svg"));
  assert.doesNotMatch(markdown, /(?:^|[?&])target=/u);
});

test("gallery query preselects only hosted cards and scenes", () => {
  assert.deepEqual(studioSelectionFromQuery("?card=atlas&scene=chronograph"), { card: "atlas", scene: "chronograph" });
  assert.deepEqual(studioSelectionFromQuery("?card=cadence&scene=nebula"), { card: null, scene: null });
  assert.deepEqual(studioSelectionFromQuery("?card=identity-beacon&scene=identity-beacon"), { card: null, scene: null });
  assert.deepEqual(studioSelectionFromQuery(""), { card: null, scene: null });
});

test("pack and scene selection change the preview configuration key", () => {
  const baseline = { owner: "octocat", theme: "ember", demo: true };
  const key = buildStudioConfigurationKey(baseline);
  assert.equal(key, buildStudioConfigurationKey({ ...baseline, pack: "survey", scenes: [] }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, pack: "orbital" }));
  assert.notEqual(key, buildStudioConfigurationKey({ ...baseline, scenes: ["evidence-coverage"] }));
});

test("the pre-preview Source link needs a valid handle", () => {
  assert.equal(isValidStudioOwner("foo bar"), false);
  assert.equal(buildStudioSourceUrl("foo bar", "Hello-World"), null);
  assert.equal(buildStudioSourceUrl("octocat", " "), null);
  assert.equal(isValidStudioOwner("octocat"), true);
  assert.equal(buildStudioSourceUrl("octocat", "Hello World"), "https://github.com/octocat/Hello%20World");
});
