import type { HostedMotionProfile, ScenePack } from "@/packages/svg/src/index";
import {
  assembleComposition, compositionLoopingGroups, compositionSlotCount, compositionSlotLayouts, compositionSlotNamespace, isCompositionId, renameSceneNamespace,
  type AssembledComposition, type CompositionLayout,
} from "@/packages/svg/src/composition-document";
import { SCENE_MOTION_BUDGET } from "@/packages/svg/src/motion/profile";
import { HOSTED_SCENE_PACKS, isHostedSceneId } from "@/lib/hosted-scene-catalog";
import { buildStudioSceneUrl, type StudioRouteOptions } from "./studio-urls";
import { readStudioScenePreview, type ScenePreviewState } from "./studio-scene-preview";

/**
 * The Profile Composer lays out hosted scene responses in the browser. There is no hosted composition
 * route and no renderer here: the output is a config block for the static generator plus the Markdown for
 * the files that generator writes.
 */
export const COMPOSER_LAYOUT_LABELS: Readonly<Record<CompositionLayout, string>> = {
  pair: "Pair: two side by side",
  "hero-pair": "Hero pair: one wide over two",
  quad: "Quad: two by two",
  stack: "Stack: two wide, one above the other",
  column: "Column: three narrow, for phones",
};
export const COMPOSER_MOTIONS = ["none", "subtle", "ambient"] as const satisfies readonly HostedMotionProfile[];
/** The hosted route renders every scene under this namespace; the static generator uses the other one. */
const HOSTED_NAMESPACE = "hosted", STATIC_NAMESPACE = "static";
const OUTPUT_DIR = "assets/commitatlas";
/** Every registered scene id, because a composition may not take one. Registry parity is tested. */
export const REGISTERED_SCENE_IDS: readonly string[] = [
  "activity-terrain", "chronograph", "constellation", "contribution-city", "craft-ring", "delivery-loop", "evidence-coverage",
  "identity-beacon", "lifecycle-map", "narrative", "nebula", "quiet-craft", "reactor", "signature", "system-weather",
];

export interface ComposerSlot {
  readonly scene: string;
  /** Null follows the Studio's own motion choice. */
  readonly motion: HostedMotionProfile | null;
  readonly pack: ScenePack;
}
export interface ComposerDraft {
  readonly id: string;
  readonly layout: CompositionLayout;
  readonly slots: readonly ComposerSlot[];
}
const slot = (scene: string): ComposerSlot => ({ scene, motion: null, pack: "survey" });
const FILL = ["activity-terrain", "evidence-coverage", "chronograph", "lifecycle-map"] as const;
export const STARTER_COMPOSITION: ComposerDraft = {
  id: "profile-hero", layout: "hero-pair", slots: FILL.slice(0, compositionSlotCount("hero-pair")).map(slot),
};

/** Keeps the slots that still fit and fills new ones, so switching layouts loses no more than it must. */
export function withComposerLayout(draft: ComposerDraft, layout: CompositionLayout): ComposerDraft {
  return { ...draft, layout, slots: Array.from({ length: compositionSlotCount(layout) }, (_, index) => draft.slots[index] ?? slot(FILL[index]!)) };
}
export function withComposerSlot(draft: ComposerDraft, index: number, change: Partial<ComposerSlot>): ComposerDraft {
  return { ...draft, slots: draft.slots.map((current, position) => {
    if (position !== index) return current;
    const next = { ...current, ...change };
    return { ...next, pack: composerPacks(next.scene).includes(next.pack) ? next.pack : composerPacks(next.scene)[0]! };
  }) };
}
export function composerPacks(scene: string): readonly ScenePack[] {
  return isHostedSceneId(scene) ? HOSTED_SCENE_PACKS[scene] : ["survey"];
}
/** The reason this name cannot be used, or null. */
export function composerIdIssue(id: string): string | null {
  if (!isCompositionId(id)) return "Use lowercase letters, numbers and single hyphens, starting with a letter, up to 48 characters.";
  if (REGISTERED_SCENE_IDS.includes(id)) return `"${id}" is already the name of a scene.`;
  return null;
}

/** The generator refuses what its scenes could reach on a busier day, so the Studio says so first. */
export function composerMotionIssue(draft: ComposerDraft, motion: HostedMotionProfile = "none"): string | null {
  const loops = compositionLoopingGroups(draft.slots.map(item => ({ scene: item.scene, motion: item.motion ?? motion })));
  return loops > SCENE_MOTION_BUDGET.loopingGroups
    ? `Too much motion for one image: these scenes can reach ${loops} looping groups and the limit is ${SCENE_MOTION_BUDGET.loopingGroups}. Set a slot's motion to Still.`
    : null;
}

/** One hosted request per slot, for the README timing that the static generator also uses. */
export function composerSceneUrls(draft: ComposerDraft, options: StudioRouteOptions, still = false): readonly string[] {
  return compositionSlotLayouts(draft.layout).map((layout, index) => {
    const { scene, motion, pack } = draft.slots[index]!;
    return buildStudioSceneUrl(scene, { ...options, layout, pack, motion: still ? "none" : motion ?? options.motion ?? "none", target: undefined });
  });
}

export interface ComposedPreview extends AssembledComposition { readonly state: ScenePreviewState }

/**
 * Lays out the responses with the static generator's own code and names. For the same data the result is
 * byte for byte what the generator writes.
 */
export async function composeStudioScenes(draft: ComposerDraft, responses: readonly Response[], signal?: AbortSignal): Promise<ComposedPreview> {
  const loaded = await Promise.all(responses.map((response, index) => readStudioScenePreview(response, draft.slots[index]!.scene, signal)));
  const parts = await Promise.all(loaded.map(async ({ blob, metadata, state }, index) => ({
    scene: draft.slots[index]!.scene,
    svg: renameSceneNamespace(await blob.text(), HOSTED_NAMESPACE, compositionSlotNamespace(STATIC_NAMESPACE, index)),
    unavailable: state === "unavailable",
    counters: { animatedElements: metadata?.animatedElements ?? 0, loopingGroups: metadata?.loopingGroups ?? 0 },
  })));
  // The weakest slot speaks for the whole image.
  const state = (["unverified", "stale", "unavailable"] as const).find(value => loaded.some(item => item.state === value)) ?? "ready";
  return { ...assembleComposition(draft.id, draft.layout, parts), state };
}

/**
 * Fields to add to a working `.commitatlas.json`. Every slot states its own motion and pack, so the block
 * neither needs nor changes the file's `theme`, `motion`, `scenePack` or output folders: a file-wide motion
 * could stop another selected scene that does not support it.
 */
export function composerConfig(draft: ComposerDraft, options: { readonly motion?: HostedMotionProfile }): string {
  return JSON.stringify({
    reducedMotion: true,
    compositions: [{
      id: draft.id,
      layout: draft.layout,
      slots: draft.slots.map(item => ({ scene: item.scene, motion: item.motion ?? options.motion ?? "none", pack: item.pack })),
    }],
  }, null, 2);
}

/** Markdown for the files that block writes in the main output folder, still twin first as the static guide asks. */
export function composerMarkdown(draft: ComposerDraft): string {
  return [
    "<picture>",
    `  <source media="(prefers-reduced-motion: reduce)" srcset="${OUTPUT_DIR}/scene-${draft.id}.still.svg">`,
    `  <img alt="CommitAtlas composition ${draft.id}" src="${OUTPUT_DIR}/scene-${draft.id}.svg">`,
    "</picture>",
  ].join("\n");
}
