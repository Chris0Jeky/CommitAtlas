import { SCENE_MOTION_BUDGET } from "./motion/profile.js";
import type { SceneRenderResult } from "./scene.js";
import { parseSceneXml, sceneEscapeXml, sceneXmlText } from "./scene-svg.js";

/**
 * A composition places finished scene documents on a named grid. It draws nothing itself: every slot
 * is the scene engine's own validated output, so it adds no reading, claim or motion of its own.
 *
 * This half never imports a renderer, so the Studio can lay out hosted scene responses in the browser
 * with the same code that `renderComposition` uses.
 */
interface Cell { readonly row: number; readonly x: number; readonly width: number; readonly layout: "wide" | "compact" }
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
export function isCompositionLayout(value: unknown): value is CompositionLayout {
  return typeof value === "string" && Object.hasOwn(GRIDS, value);
}
export function compositionSlotCount(layout: CompositionLayout): number {
  return GRIDS[layout].cells.length;
}
/** The form each slot's scene has to be rendered in, in slot order. */
export function compositionSlotLayouts(layout: CompositionLayout): readonly ("wide" | "compact")[] {
  return GRIDS[layout].cells.map(cell => cell.layout);
}
export function isCompositionId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value);
}
/** Slot `index` counts from 0; every renderer of one composition has to use the same names. */
export function compositionSlotNamespace(instanceNamespace: string, index: number): string {
  return `${instanceNamespace}-slot${index + 1}`;
}

/**
 * The most looping groups each built-in scene can use. The real number depends on the day's data: a stale
 * Lens projection stands still and a pending build adds a pulse. `ambient` and `cinematic` are the only
 * looping profiles. A test holds this table against the scene sources and their rendered counters.
 */
export const SCENE_LOOPING_GROUPS: Readonly<Record<string, Readonly<{ ambient: number; cinematic: number }>>> = Object.freeze({
  "activity-terrain": { ambient: 1, cinematic: 0 }, chronograph: { ambient: 3, cinematic: 0 }, constellation: { ambient: 2, cinematic: 0 },
  "contribution-city": { ambient: 2, cinematic: 3 }, "craft-ring": { ambient: 2, cinematic: 0 }, "delivery-loop": { ambient: 1, cinematic: 0 },
  "evidence-coverage": { ambient: 1, cinematic: 0 }, "identity-beacon": { ambient: 2, cinematic: 1 }, "lifecycle-map": { ambient: 2, cinematic: 0 },
  narrative: { ambient: 1, cinematic: 0 }, nebula: { ambient: 1, cinematic: 0 }, "quiet-craft": { ambient: 1, cinematic: 0 },
  reactor: { ambient: 3, cinematic: 0 }, signature: { ambient: 2, cinematic: 0 }, "system-weather": { ambient: 1, cinematic: 0 },
});
/**
 * The looping groups these slots can reach together. Checked before any data is read, so a composition
 * that would pass today and stop the generator tomorrow is refused on day one. A scene registered by a
 * caller counts 0 here and is still checked after it renders.
 */
export function compositionLoopingGroups(slots: readonly { readonly scene: string; readonly motion: string }[]): number {
  return slots.reduce((total, { scene, motion }) => total +
    (motion === "ambient" || motion === "cinematic" ? SCENE_LOOPING_GROUPS[scene]?.[motion] ?? 0 : 0), 0);
}

/** One finished scene document, rendered in its slot's layout and namespace. */
export interface CompositionPart {
  readonly scene: string;
  readonly svg: string;
  readonly unavailable: boolean;
  readonly counters: Pick<SceneRenderResult["counters"], "animatedElements" | "loopingGroups">;
}
export interface CompositionSlotResult {
  readonly scene: string;
  readonly unavailable: boolean;
  readonly x: number; readonly y: number; readonly width: number; readonly height: number;
}
export interface AssembledComposition {
  readonly svg: string;
  readonly counters: SceneRenderResult["counters"];
  readonly slots: readonly CompositionSlotResult[];
}

/**
 * Moves a finished scene document to another instance namespace. Only names change: ids, classes, the
 * references to them, and the selectors and keyframes in its style.
 */
export function renameSceneNamespace(svg: string, from: string, to: string): string {
  const before = `ca-${from.length}-${from}-`, after = `ca-${to.length}-${to}-`;
  const rename = (value: string): string => value.replaceAll(before, after);
  return svg.replace(/<style\b[^>]*>[\s\S]*?<\/style>|<[A-Za-z][^>]*>/gu, tag => tag.startsWith("<style")
    ? rename(tag)
    : tag.replace(/\s(?:id|class|href|aria-labelledby|aria-describedby)="[^"]*"|="url\(#[^"]*\)"/gu, rename));
}

const round = (value: number): number => Number(value.toFixed(3));

/**
 * Nests the documents on the grid. Columns, order and cell widths come from the layout alone, so an
 * unavailable slot keeps its place; a row is as tall as its tallest slot.
 */
export function assembleComposition(id: string, layout: CompositionLayout, parts: readonly CompositionPart[]): AssembledComposition {
  const grid: Grid = GRIDS[layout];
  if (parts.length !== grid.cells.length) throw new Error(`composition ${id} needs exactly ${grid.cells.length} slots for layout ${layout}`);
  const placed = grid.cells.map((cell, index) => {
    const part = parts[index]!;
    const { root } = parseSceneXml(part.svg);
    const box = root.attrs.viewBox?.trim().split(/[ ,]+/u).map(Number) ?? [];
    if (box.length !== 4 || !box.every(Number.isFinite) || box[2]! <= 0 || box[3]! <= 0) throw new Error(`composition slot ${index + 1} has no usable viewBox`);
    const text = (name: string): string => {
      const node = root.children.find(child => child.name === name);
      if (!node) throw new Error(`composition slot ${index + 1} has no ${name}`);
      return sceneXmlText(node);
    };
    return { cell, part, root, height: round(cell.width * box[3]! / box[2]!), title: text("title"), description: text("desc") };
  });

  const rows = Math.max(...grid.cells.map(cell => cell.row)) + 1;
  const tops: number[] = [];
  let bottom = 0;
  for (let row = 0; row < rows; row += 1) {
    tops.push(bottom);
    // Whole pixels, so the image has a whole intrinsic height.
    bottom += Math.ceil(Math.max(...placed.filter(({ cell }) => cell.row === row).map(({ height }) => height))) + GAP;
  }
  const height = bottom - GAP;
  const slots = placed.map(({ cell, part, height: slotHeight }) => ({
    scene: part.scene, unavailable: part.unavailable, x: cell.x, y: tops[cell.row]!, width: cell.width, height: slotHeight,
  }));
  // Only the root tag changes: the outer document carries the role and name, the slot its place.
  const body = placed.map(({ part, root }, index) => {
    const { x, y, width, height: slotHeight } = slots[index]!;
    const kept = Object.entries(root.attrs).filter(([name]) => !["xmlns", "role", "x", "y", "width", "height"].includes(name) && !name.startsWith("aria-"));
    return `<svg x="${x}" y="${y}" width="${width}" height="${slotHeight}"${kept.map(([name, value]) => ` ${name}="${sceneEscapeXml(value)}"`).join("")}>${part.svg.slice(root.openEnd)}`;
  }).join("");
  const title = `Composition: ${placed.map(item => item.title).join(" · ")}`;
  const description = placed.map((item, index) => `Slot ${index + 1} of ${placed.length}, ${item.title}. ${item.description}`).join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${sceneEscapeXml(title)}" width="${grid.width}" height="${height}" viewBox="0 0 ${grid.width} ${height}">` +
    `<title>${sceneEscapeXml(title)}</title><desc>${sceneEscapeXml(description)}</desc>${body}</svg>`;

  const ids = parseSceneXml(svg).nodes.map(node => node.attrs.id).filter(value => value !== undefined);
  if (new Set(ids).size !== ids.length) throw new Error(`composition ${id}: duplicate SVG id across slots`);
  const sum = (pick: (counters: CompositionPart["counters"]) => number): number => placed.reduce((total, { part }) => total + pick(part.counters), 0);
  const counters = {
    bytes: new TextEncoder().encode(svg).length,
    animatedElements: sum(item => item.animatedElements), loopingGroups: sum(item => item.loopingGroups),
  };
  for (const [name, label] of [["bytes", "byte"], ["animatedElements", "animated element"], ["loopingGroups", "looping group"]] as const) {
    if (counters[name] > SCENE_MOTION_BUDGET[name]) throw new Error(`composition ${id}: ${label} budget exceeded (${counters[name]} of ${SCENE_MOTION_BUDGET[name]})`);
  }
  return Object.freeze({ svg, counters: Object.freeze(counters), slots: Object.freeze(slots.map(slot => Object.freeze(slot))) });
}
