import { getScene, renderSceneDefinition } from "./scene.js";
import type { RenderContext, SceneInputs, ScenePack, SceneRenderResult } from "./scene.js";
import { SCENE_MOTION_BUDGET } from "./motion/profile.js";
import type { MotionProfile } from "./motion/profile.js";
import { parseSceneXml, sceneEscapeXml, sceneXmlText } from "./scene-svg.js";

/**
 * A composition places finished scene documents on a named grid. It draws nothing itself: every slot
 * is the scene engine's own validated output, so it adds no reading, claim or motion of its own.
 */
interface Cell { readonly row: number; readonly x: number; readonly width: number; readonly layout: RenderContext["layout"] }
interface Grid { readonly width: number; readonly cells: readonly Cell[] }
const GAP = 20;
const COMPACT = 480, WIDE = 860;
const compact = (row: number, column = 0): Cell => ({ row, x: column * (COMPACT + GAP), width: COMPACT, layout: "compact" });
const GRIDS = {
  /** Two compact scenes side by side. */
  pair: { width: 2 * COMPACT + GAP, cells: [compact(0), compact(0, 1)] },
  /** One wide scene over two compact ones. */
  "hero-pair": { width: 2 * COMPACT + GAP, cells: [{ row: 0, x: 0, width: 2 * COMPACT + GAP, layout: "wide" }, compact(1), compact(1, 1)] },
  /** Four compact scenes, two by two. */
  quad: { width: 2 * COMPACT + GAP, cells: [compact(0), compact(0, 1), compact(1), compact(1, 1)] },
  /** Two wide scenes, one above the other. */
  stack: { width: WIDE, cells: [{ row: 0, x: 0, width: WIDE, layout: "wide" }, { row: 1, x: 0, width: WIDE, layout: "wide" }] },
  /** Three compact scenes in one narrow column, for phones. */
  column: { width: COMPACT, cells: [compact(0), compact(1), compact(2)] },
} as const satisfies Record<string, Grid>;

export type CompositionLayout = keyof typeof GRIDS;
export const COMPOSITION_LAYOUTS = Object.freeze(Object.keys(GRIDS)) as readonly CompositionLayout[];
export function compositionSlotCount(layout: CompositionLayout): number {
  return GRIDS[layout].cells.length;
}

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
export interface CompositionSlotResult {
  readonly scene: string;
  readonly unavailable: boolean;
  readonly x: number; readonly y: number; readonly width: number; readonly height: number;
}
export interface CompositionRenderResult {
  readonly svg: string;
  readonly counters: SceneRenderResult["counters"];
  readonly inlineStyles: boolean;
  readonly reducedMotion: SceneRenderResult["reducedMotion"];
  readonly slots: readonly CompositionSlotResult[];
}

/** Checks everything a renderer would reject later, and names the slot at fault. */
export function validateComposition(composition: SceneComposition, defaults: { readonly motion: MotionProfile; readonly pack: ScenePack }): void {
  const { id, layout, slots } = composition;
  if (typeof id !== "string" || id.length > 48 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(id)) throw new Error("invalid composition id");
  if (getScene(id)) throw new Error(`composition id is a registered scene: ${id}`);
  if (typeof layout !== "string" || !Object.hasOwn(GRIDS, layout)) throw new Error(`unknown composition layout: ${id}`);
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
}

const round = (value: number): number => Number(value.toFixed(3));

/**
 * Renders each slot through the scene engine and nests the documents. Columns, order and cell widths
 * come from the layout alone, so an unavailable slot keeps its place; a row is as tall as its tallest slot.
 */
export function renderComposition(
  composition: SceneComposition,
  inputs: SceneInputs | ((scene: string) => SceneInputs),
  context: CompositionContext,
): CompositionRenderResult {
  validateComposition(composition, context);
  const grid: Grid = GRIDS[composition.layout];
  const rendered = grid.cells.map((cell, index) => {
    const slot = composition.slots[index]!;
    const result = renderSceneDefinition(getScene(slot.scene)!, typeof inputs === "function" ? inputs(slot.scene) : inputs, {
      ...context, pack: slot.pack ?? context.pack, motion: slot.motion ?? context.motion,
      layout: cell.layout, instanceNamespace: `${context.instanceNamespace}-slot${index + 1}`, seed: "",
    });
    const { root } = parseSceneXml(result.svg);
    const box = root.attrs.viewBox?.trim().split(/[ ,]+/u).map(Number) ?? [];
    if (box.length !== 4 || !box.every(Number.isFinite) || box[2]! <= 0 || box[3]! <= 0) throw new Error(`composition slot ${index + 1} has no usable viewBox`);
    const text = (name: string): string => sceneXmlText(root.children.find(node => node.name === name)!);
    return { cell, slot, result, root, height: round(cell.width * box[3]! / box[2]!), title: text("title"), description: text("desc") };
  });

  const rows = Math.max(...grid.cells.map(cell => cell.row)) + 1;
  const tops: number[] = [];
  let bottom = 0;
  for (let row = 0; row < rows; row += 1) {
    tops.push(bottom);
    // Whole pixels, so the image has a whole intrinsic height.
    bottom += Math.ceil(Math.max(...rendered.filter(({ cell }) => cell.row === row).map(({ height }) => height))) + GAP;
  }
  const height = bottom - GAP;
  const slots = rendered.map(({ cell, slot, result, height: slotHeight }) => ({
    scene: slot.scene, unavailable: result.unavailable, x: cell.x, y: tops[cell.row]!, width: cell.width, height: slotHeight,
  }));
  // Only the root tag changes: the outer document carries the role and name, the slot its place.
  const body = rendered.map(({ result, root }, index) => {
    const { x, y, width, height: slotHeight } = slots[index]!;
    const kept = Object.entries(root.attrs).filter(([name]) => !["xmlns", "role", "x", "y", "width", "height"].includes(name) && !name.startsWith("aria-"));
    return `<svg x="${x}" y="${y}" width="${width}" height="${slotHeight}"${kept.map(([name, value]) => ` ${name}="${sceneEscapeXml(value)}"`).join("")}>${result.svg.slice(root.openEnd)}`;
  }).join("");
  const title = `Composition: ${rendered.map(item => item.title).join(" · ")}`;
  const description = rendered.map((item, index) => `Slot ${index + 1} of ${rendered.length}, ${item.title}. ${item.description}`).join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${sceneEscapeXml(title)}" width="${grid.width}" height="${height}" viewBox="0 0 ${grid.width} ${height}">` +
    `<title>${sceneEscapeXml(title)}</title><desc>${sceneEscapeXml(description)}</desc>${body}</svg>`;

  const ids = parseSceneXml(svg).nodes.map(node => node.attrs.id).filter(value => value !== undefined);
  if (new Set(ids).size !== ids.length) throw new Error(`composition ${composition.id}: duplicate SVG id across slots`);
  const sum = (pick: (counters: SceneRenderResult["counters"]) => number): number => rendered.reduce((total, { result }) => total + pick(result.counters), 0);
  const counters = {
    bytes: new TextEncoder().encode(svg).length,
    animatedElements: sum(item => item.animatedElements), loopingGroups: sum(item => item.loopingGroups),
  };
  for (const [name, label] of [["bytes", "byte"], ["animatedElements", "animated element"], ["loopingGroups", "looping group"]] as const) {
    if (counters[name] > SCENE_MOTION_BUDGET[name]) throw new Error(`composition ${composition.id}: ${label} budget exceeded (${counters[name]} of ${SCENE_MOTION_BUDGET[name]})`);
  }
  const reduced = rendered.map(({ result }) => result.reducedMotion);
  return Object.freeze({
    svg, counters: Object.freeze(counters), slots: Object.freeze(slots.map(slot => Object.freeze(slot))),
    inlineStyles: rendered.some(({ result }) => result.inlineStyles),
    reducedMotion: reduced.find(value => value !== "not-needed") ?? "not-needed",
  });
}
