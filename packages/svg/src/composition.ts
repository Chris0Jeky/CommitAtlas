import { getScene, renderSceneDefinition } from "./scene.js";
import type { RenderContext, SceneInputs, ScenePack, SceneRenderResult } from "./scene.js";
import {
  assembleComposition, compositionLoopingGroups, compositionSlotCount, compositionSlotLayouts, compositionSlotNamespace, isCompositionId, isCompositionLayout,
} from "./composition-document.js";
import type { AssembledComposition, CompositionLayout } from "./composition-document.js";
import { SCENE_MOTION_BUDGET } from "./motion/profile.js";
import type { MotionProfile } from "./motion/profile.js";

export interface CompositionSlot {
  readonly scene: string;
  /** Overrides the composition's motion profile for this slot. */
  readonly motion?: MotionProfile;
  /** Overrides the composition's pack for this slot. */
  readonly pack?: ScenePack;
}
export interface SceneComposition {
  readonly id: string;
  readonly layout: CompositionLayout;
  readonly slots: readonly CompositionSlot[];
}
export type CompositionContext = Omit<RenderContext, "layout" | "seed">;
export interface CompositionRenderResult extends AssembledComposition {
  readonly inlineStyles: boolean;
  readonly reducedMotion: SceneRenderResult["reducedMotion"];
}

/** Checks everything a renderer would reject later, and names the slot at fault. */
export function validateComposition(composition: SceneComposition, defaults: { readonly motion: MotionProfile; readonly pack: ScenePack }): void {
  const { id, layout, slots } = composition;
  if (!isCompositionId(id)) throw new Error("invalid composition id");
  if (getScene(id)) throw new Error(`composition id is a registered scene: ${id}`);
  if (!isCompositionLayout(layout)) throw new Error(`unknown composition layout: ${id}`);
  const expected = compositionSlotCount(layout);
  if (!Array.isArray(slots) || slots.length !== expected) throw new Error(`composition ${id} needs exactly ${expected} slots for layout ${layout}`);
  // An index loop also visits holes in a sparse array.
  for (let index = 0; index < expected; index += 1) {
    const slot = slots[index] as CompositionSlot | undefined, at = `composition ${id} slot ${index + 1}`;
    if (!slot || typeof slot !== "object") throw new Error(`${at}: a scene is required`);
    const definition = typeof slot.scene === "string" ? getScene(slot.scene) : undefined;
    if (!definition) throw new Error(`${at}: unknown scene`);
    if (!definition.supportedPacks.includes(slot.pack ?? defaults.pack)) throw new Error(`${at}: unsupported pack for ${definition.id}`);
    if (!definition.supportedMotion.includes(slot.motion ?? defaults.motion)) throw new Error(`${at}: unsupported motion for ${definition.id}`);
  }
  const loops = compositionLoopingGroups(slots.map(slot => ({ scene: slot.scene, motion: slot.motion ?? defaults.motion })));
  if (loops > SCENE_MOTION_BUDGET.loopingGroups) {
    throw new Error(`composition ${id}: looping group budget exceeded (its scenes can reach ${loops} of ${SCENE_MOTION_BUDGET.loopingGroups}); set a slot's motion to none`);
  }
}

/** Renders each slot through the scene engine, then lays the finished documents out. */
export function renderComposition(
  composition: SceneComposition,
  inputs: SceneInputs | ((scene: string) => SceneInputs),
  context: CompositionContext,
): CompositionRenderResult {
  validateComposition(composition, context);
  const rendered = compositionSlotLayouts(composition.layout).map((layout, index) => {
    const slot = composition.slots[index]!;
    return { scene: slot.scene, ...renderSceneDefinition(getScene(slot.scene)!, typeof inputs === "function" ? inputs(slot.scene) : inputs, {
      ...context, pack: slot.pack ?? context.pack, motion: slot.motion ?? context.motion,
      layout, instanceNamespace: compositionSlotNamespace(context.instanceNamespace, index), seed: "",
    }) };
  });
  return Object.freeze({
    ...assembleComposition(composition.id, composition.layout, rendered),
    inlineStyles: rendered.some(({ inlineStyles }) => inlineStyles),
    reducedMotion: rendered.find(({ reducedMotion }) => reducedMotion !== "not-needed")?.reducedMotion ?? "not-needed",
  });
}
