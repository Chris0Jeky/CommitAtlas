import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SCENE_METADATA_HEADER, sceneResponseMetadata } from "@/lib/scene-metadata";
import { isHostedSceneId } from "@/lib/hosted-scene-catalog";
import { fetchPortfolioSnapshot } from "@/lib/portfolio";
import { toSceneInputs } from "@/lib/svg-adapters";
import { parseSvgSceneQuery } from "@/lib/svg-routes";
import { COMPOSITION_LAYOUTS, compositionSlotCount, getScene, listScenes, MOTION_BACKEND_DEFAULTS, renderComposition, renderSceneDefinition } from "@/packages/svg/src/index";
import { compositionSlotLayouts, renameSceneNamespace } from "@/packages/svg/src/composition-document";
import { parseStaticConfig } from "@/packages/static/src/config";
import {
  COMPOSER_LAYOUT_LABELS, composerConfig, composerIdIssue, composerMarkdown, composerMotionIssue, composerPacks, composerSceneUrls, composeStudioScenes,
  REGISTERED_SCENE_IDS, STARTER_COMPOSITION, withComposerLayout, withComposerSlot, type ComposerDraft,
} from "./studio-composer";
import { STUDIO_SCENE_IDS, type StudioRouteOptions } from "./studio-urls";

const options: StudioRouteOptions = {
  owner: "octocat", theme: "ember", demo: true, days: 365, motion: "ambient",
  projects: [{ repo: "Hello-World", lifecycle: "active" }, { repo: "Spoon-Knife", lifecycle: "maintenance" }],
};
const snapshot = await fetchPortfolioSnapshot({ user: "octocat", days: 365, demo: true, token: undefined,
  repositories: ["Hello-World", "Spoon-Knife"], lifecycles: new Map([["hello-world", "active"], ["spoon-knife", "maintenance"]]), workflows: new Map() } as never);
const draftOf = (layout: ComposerDraft["layout"], ...scenes: string[]): ComposerDraft =>
  ({ id: "profile-hero", layout, slots: scenes.map(scene => ({ scene, motion: null, pack: "survey" as const })) });

/** What the hosted scene route answers for a Composer URL, without the server around it. */
function hosted(url: string, change: { svg?: string; headers?: Record<string, string> } = {}): Response {
  const parsed = new URL(url, "https://studio.example");
  const id = /^\/api\/v1\/scenes\/([a-z-]+)\.svg$/u.exec(parsed.pathname)![1]!;
  assert.ok(isHostedSceneId(id));
  const query = parseSvgSceneQuery(parsed.searchParams);
  assert.equal(query.motionTarget, undefined, "the Composer asks for the bounded README timing");
  const result = renderSceneDefinition(getScene(id)!, toSceneInputs(snapshot, { demo: true }), {
    theme: query.theme, pack: query.pack, motion: query.motion, backend: MOTION_BACKEND_DEFAULTS["github-readme"],
    layout: query.layout, instanceNamespace: "hosted", seed: "",
  });
  return new Response(change.svg ?? result.svg, { headers: { "content-type": "image/svg+xml", [SCENE_METADATA_HEADER]: JSON.stringify(sceneResponseMetadata(id, result)), ...change.headers } });
}
const compose = (draft: ComposerDraft, still = false) => composeStudioScenes(draft, composerSceneUrls(draft, options, still).map(url => hosted(url)));

test("the composed preview is byte for byte what the static renderer writes for the same data", async () => {
  for (const draft of [
    draftOf("hero-pair", "activity-terrain", "evidence-coverage", "lifecycle-map"),
    draftOf("pair", "evidence-coverage", "evidence-coverage"),
    withComposerSlot(draftOf("stack", "chronograph", "activity-terrain"), 0, { motion: "none" }),
    withComposerSlot(draftOf("column", "chronograph", "activity-terrain", "evidence-coverage"), 2, { motion: "subtle" }),
  ]) {
    const slots = draft.slots.map(({ scene, motion }) => ({ scene, ...(motion ? { motion } : {}) }));
    const context = { theme: "ember", pack: "survey", backend: MOTION_BACKEND_DEFAULTS["github-readme"], instanceNamespace: "static" } as const;
    const expected = renderComposition({ id: draft.id, layout: draft.layout, slots }, toSceneInputs(snapshot, { demo: true }), { ...context, motion: "ambient" });
    const composed = await compose(draft);
    assert.equal(composed.svg, expected.svg, draft.layout);
    assert.deepEqual(composed.counters, expected.counters);
    assert.equal(composed.state, "ready");
    const still = await compose(draft, true);
    assert.equal(still.svg, renderComposition({ id: draft.id, layout: draft.layout, slots: slots.map(({ scene }) => ({ scene, motion: "none" as const })) },
      toSceneInputs(snapshot, { demo: true }), { ...context, motion: "ambient" }).svg);
    assert.doesNotMatch(still.svg, /<animate/u);
  }
});

test("displayed totals match the composed SVG", async () => {
  const { svg, counters } = await compose(draftOf("pair", "activity-terrain", "evidence-coverage"));
  assert.equal(counters.bytes, new TextEncoder().encode(svg).length);
  assert.ok(counters.animatedElements > 0 && counters.loopingGroups > 0);
  const animated = new Set([...svg.matchAll(/<g id="([^"]+)"[^>]*>(?:(?!<\/g>)[\s\S])*?<animate/gu)].map(match => match[1]));
  assert.equal(counters.animatedElements, animated.size, "one per animated group in these two scenes");
});

test("an overrun is reported by name and a weak slot is never approved", async () => {
  await assert.rejects(() => compose(draftOf("column", "chronograph", "chronograph", "activity-terrain")), /looping group budget exceeded \(7 of 6\)/u);
  const draft = draftOf("pair", "activity-terrain", "evidence-coverage"), urls = composerSceneUrls(draft, options);
  for (const [headers, state] of [[{ "x-commitatlas-data-state": "stale" }, "stale"], [{ [SCENE_METADATA_HEADER]: "" }, "unverified"]] as const) {
    assert.equal((await composeStudioScenes(draft, [hosted(urls[0]!), hosted(urls[1]!, { headers })])).state, state);
  }
  await assert.rejects(() => composeStudioScenes(draft, [hosted(urls[0]!), new Response("no", { status: 502 })]), /SVG/u);
  await assert.rejects(() => composeStudioScenes(draft, [hosted(urls[0]!), hosted(urls[0]!)]), /metadata/u, "a slot only accepts its own scene");
});

test("moving a scene to another namespace changes names and never text", () => {
  const svg = '<svg id="ca-6-hosted-1-a-x" class="ca-6-hosted-1-a-y" aria-label="ca-6-hosted-1-a"><style>.ca-6-hosted-1-a-y{animation:ca-6-hosted-1-a-k 1s}</style><path fill="url(#ca-6-hosted-1-a-p)" d="M0 0"/><text>ca-6-hosted-1-a</text></svg>';
  assert.equal(renameSceneNamespace(svg, "hosted", "static-slot1"),
    '<svg id="ca-12-static-slot1-1-a-x" class="ca-12-static-slot1-1-a-y" aria-label="ca-6-hosted-1-a"><style>.ca-12-static-slot1-1-a-y{animation:ca-12-static-slot1-1-a-k 1s}</style><path fill="url(#ca-12-static-slot1-1-a-p)" d="M0 0"/><text>ca-6-hosted-1-a</text></svg>');
});

const base = { version: 1, user: "octocat", outputDir: "assets/commitatlas", projects: [{ repo: "octocat/Hello-World", label: "Hello", lifecycle: "active" }] };

test("the copied block works in any file that already works, and leaves its other settings alone", () => {
  const block = JSON.parse(composerConfig(STARTER_COMPOSITION, { motion: "subtle" })) as Record<string, unknown>;
  assert.deepEqual(Object.keys(block), ["reducedMotion", "compositions"]);
  let files = 0;
  for (const scene of listScenes()) for (const motion of scene.supportedMotion) for (const scenePack of scene.supportedPacks) {
    const file = { ...base, theme: "midnight", motion, scenePack, scenes: [scene.id], themes: [{ theme: "paper", outputDir: "out/light" }],
      ...(scene.id === "identity-beacon" ? { identity: { name: "Someone" } } : {}) };
    const before = parseStaticConfig(file), after = parseStaticConfig({ ...file, ...block });
    assert.deepEqual({ ...after, reducedMotion: before.reducedMotion, compositions: before.compositions }, before, `${scene.id}/${motion}/${scenePack}`);
    assert.equal(after.compositions?.length, 1);
    files += 1;
  }
  assert.ok(files > listScenes().length);
});

test("the copied block draws exactly the slots that were previewed, and the Markdown names its files", async () => {
  const draft = withComposerSlot(withComposerSlot(STARTER_COMPOSITION, 1, { motion: "none" }), 2, { motion: "subtle" });
  const config = parseStaticConfig({ ...base, theme: "ember", motion: "cinematic", ...JSON.parse(composerConfig(draft, { motion: "ambient" })) as object });
  assert.deepEqual(config.compositions![0]!.slots.map(item => item.motion), ["ambient", "none", "subtle"]);
  const context = { theme: "ember", pack: config.scenePack!, motion: config.motion, backend: MOTION_BACKEND_DEFAULTS["github-readme"], instanceNamespace: "static" } as const;
  assert.equal(renderComposition(config.compositions![0]!, toSceneInputs(snapshot, { demo: true }), context).svg, (await compose(draft)).svg);
  const files = [...composerMarkdown(draft).matchAll(/(?:srcset|src)="([^"]+)"/gu)].map(match => match[1]!);
  assert.deepEqual(files, [`${config.outputDir}/scene-profile-hero.still.svg`, `${config.outputDir}/scene-profile-hero.svg`]);
});

test("the Studio and the generator refuse the same motion", () => {
  for (const layout of COMPOSITION_LAYOUTS) for (const motion of ["none", "subtle", "ambient"] as const) for (const scene of STUDIO_SCENE_IDS) {
    const draft = withComposerSlot(withComposerLayout(STARTER_COMPOSITION, layout), 0, { scene });
    const parse = () => parseStaticConfig({ ...base, ...JSON.parse(composerConfig(draft, { motion })) as object });
    if (composerMotionIssue(draft, motion) === null) assert.doesNotThrow(parse, `${layout}/${motion}/${scene}`);
    else assert.throws(parse, /looping group budget exceeded/u, `${layout}/${motion}/${scene}`);
  }
  assert.match(composerMotionIssue(withComposerLayout(STARTER_COMPOSITION, "quad"), "ambient")!, /can reach 7 looping groups and the limit is 6/u);
});

test("layout and scene changes keep a valid draft", () => {
  let draft = withComposerSlot(STARTER_COMPOSITION, 0, { scene: "lifecycle-map", motion: "subtle" });
  for (const layout of COMPOSITION_LAYOUTS) {
    draft = withComposerLayout(draft, layout);
    assert.equal(draft.slots.length, compositionSlotCount(layout));
    assert.deepEqual(draft.slots[0], { scene: "lifecycle-map", motion: "subtle", pack: "survey" });
    assert.ok(COMPOSER_LAYOUT_LABELS[layout]);
    const urls = composerSceneUrls(draft, options);
    urls.forEach((url, index) => assert.equal(new URL(url, "https://x.example").searchParams.get("layout") ?? "wide", compositionSlotLayouts(layout)[index]));
  }
  for (const scene of STUDIO_SCENE_IDS) assert.deepEqual([...composerPacks(scene)], [...getScene(scene)!.supportedPacks]);
  assert.equal(withComposerSlot(draft, 0, { pack: "orbital" }).slots[0]!.pack, "survey", "an unsupported pack is not kept");
});

test("a composition name must be usable as a file name and not belong to a scene", () => {
  assert.deepEqual([...REGISTERED_SCENE_IDS], listScenes().map(({ id }) => id));
  assert.equal(composerIdIssue("profile-hero"), null);
  for (const id of ["", "Hero", "a--b", "../a", "9a", "a".repeat(49)]) assert.match(composerIdIssue(id)!, /lowercase letters/u);
  assert.match(composerIdIssue("quiet-craft")!, /already the name of a scene/u);
});

test("the browser half of the Composer pulls in no renderer", () => {
  for (const file of ["../../packages/svg/src/composition-document.ts", "studio-composer.ts", "studio-composer-panel.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const [statement, from] of source.matchAll(/^import (?!type)[\s\S]*?from "([^"]+)"/gmu)) assert.doesNotMatch(from!, /svg\/src\/index|\/scene(?:\.js)?$|packages\/static/u, statement);
  }
});

test("before the first Preview the Composer says what its config boxes wait for, and its notes do not run together", async () => {
  // The image can load from the page's starting settings before any Preview, so a box that says
  // "Appears once the composed image has loaded" under a loaded image tells the visitor nothing.
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { StudioComposer } = await import("./studio-composer-panel");
  const before = renderToStaticMarkup(createElement(StudioComposer, { options, revision: "r1", current: false }));
  assert.equal(before.match(/placeholder="Appears after you press Preview atlas, above\."/gu)?.length, 2);
  assert.match(before, /Press Preview atlas, above, so the composition uses those settings\./u);
  const after = renderToStaticMarkup(createElement(StudioComposer, { options, revision: "r1", current: true }));
  assert.equal(after.match(/placeholder="Appears once the composed image has loaded\."/gu)?.length, 2);
  // Several notes sit side by side under the boxes; inline, they read as one run-on line.
  const css = readFileSync(new URL("../globals.css", import.meta.url), "utf8");
  const rules = [...css.matchAll(/\n\.markdown-panel small \{([^}]*)\}/gu)].map(match => match[1]!);
  assert.ok(rules.length, "the Markdown panel's notes have no rule of their own");
  assert.ok(rules.some(body => /display:\s*block/u.test(body)), "the Markdown panel's notes are still inline");
});
