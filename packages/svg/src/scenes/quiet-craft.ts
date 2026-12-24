import { escapeXml, themes } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { frame } from "../primitives/index.js";
import { sceneNumber as num, sceneTextBlock, sceneTextWidth } from "../scene-text.js";
import { CRAFT_ROLES } from "./craft-ring.js";

/**
 * A scene of its own rather than a craft-ring option: static configuration selects scenes by id and
 * names each artifact after it, so an option could never deliver both compositions in one run.
 */
const BAY_KEYS = ["test", "docs", "refactor", "chore"] as const;
type BayKey = typeof BAY_KEYS[number];
const HEIGHT_MAX = 1_000;

interface Bay { readonly key: BayKey; readonly role: string; readonly share: number | null }
interface QuietCraftModel {
  readonly bays: readonly Bay[];
  readonly rangeLabel: string;
  readonly generatedAt: string;
  readonly lens: Pick<SceneLensProjection, "coverage" | "privacyNote" | "freshness">;
}
interface Density {
  readonly meta: number; readonly metaLine: number;
  readonly common: number; readonly commonLine: number;
  readonly column: number; readonly gap: number;
}
const DENSITY: readonly Density[] = [
  { meta: 11, metaLine: 15, common: 10, commonLine: 13, column: 120, gap: 22 },
  { meta: 10, metaLine: 13, common: 9, commonLine: 12, column: 96, gap: 16 },
  { meta: 9, metaLine: 11, common: 8, commonLine: 10, column: 72, gap: 12 },
];
const BAY_GAP = 16;
const BAY_HEAD = 34;
const BAY_FOOT = 66;
const LAMP_WIDTH = 44;

function buildQuietCraft({ lens }: SceneInputs): QuietCraftModel | SceneUnavailable {
  if (!lens || !("schemaVersion" in lens) || !Array.isArray(lens.themes)) {
    return sceneUnavailable("A complete validated synthetic Lens projection is unavailable.");
  }
  const bays: Bay[] = [];
  for (const key of BAY_KEYS) {
    const supplied = lens.themes.find(item => item.key === key);
    if (supplied && (!Number.isFinite(supplied.share) || supplied.share < 0 || supplied.share > 1)) {
      return sceneUnavailable("The supplied lens theme shares are unavailable.");
    }
    bays.push({ key, role: CRAFT_ROLES.find(entry => entry.key === key)!.role, share: supplied ? supplied.share : null });
  }
  if (bays.every(bay => bay.share === null)) {
    return sceneUnavailable("The projection supplies no test, docs, refactor or chore share.");
  }
  return {
    bays, rangeLabel: lens.rangeLabel, generatedAt: lens.generatedAt,
    lens: { coverage: lens.coverage, privacyNote: lens.privacyNote, freshness: lens.freshness },
  };
}

function accessibility(model: QuietCraftModel): { title: string; description: string } {
  return {
    title: "Quiet craft",
    description: `DERIVED SIGNATURE · not a productivity score · coverage ${model.lens.coverage.scorePercent}%. ${model.rangeLabel}. ` +
      "Four maintenance bays show the lens shares of classified commits for " +
      `${model.bays.map(bay => `${bay.key} (${bay.role}) ${bay.share === null ? "empty, not supplied" : `share ${bay.share}`}`).join("; ")}. ` +
      "Column height runs from 0 at the floor to a share of 1 at the top mark, on the same scale in every bay. A bay with no supplied share stays dashed and is labelled EMPTY, which is not a share of 0. " +
      "The other five commit themes are not shown. A share describes commit labels, not effort or quality. " +
      "The bay light is decorative and carries no reading. Historical projections stay still. " +
      `Projection generated ${model.generatedAt}. ${sceneLensDescription(model.lens)}`,
  };
}

function compose(model: QuietCraftModel, context: RenderContext, level: number) {
  const theme = themes[context.theme], d = DENSITY[level]!;
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const contentWidth = width - 48;
  const perRow = compact ? 2 : 4;
  const bayWidth = (contentWidth - BAY_GAP * (perRow - 1)) / perRow;
  const bayHeight = BAY_HEAD + d.column + BAY_FOOT;
  const fresh = model.lens.freshness.status === "fresh";
  const signalInk = fresh ? theme.chrome : theme.muted;

  const stamp = sceneTextBlock(`DERIVED SIGNATURE · not a productivity score · coverage ${model.lens.coverage.scorePercent}% · ${model.lens.privacyNote}`,
    24, 98, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.chrome });
  const range = sceneTextBlock(`SYNTHETIC SHOWCASE · ${model.rangeLabel}`,
    24, stamp.bottom + d.metaLine + 2, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.muted });
  const basis = sceneTextBlock("SHARE OF CLASSIFIED COMMITS · four of nine themes · one scale in every bay",
    24, range.bottom + d.metaLine, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.muted });
  let body = stamp.svg + range.svg + basis.svg;

  const baysTop = basis.bottom + d.gap;
  const railYs: number[] = [];
  model.bays.forEach((bay, index) => {
    const x = 24 + (index % perRow) * (bayWidth + BAY_GAP);
    const top = baysTop + Math.floor(index / perRow) * (bayHeight + BAY_GAP + 6);
    if (index % perRow === 0) railYs.push(top);
    const floor = top + BAY_HEAD + d.column;
    const ink = bay.share === null ? theme.muted : theme.text;
    const dash = bay.share === null ? ' stroke-dasharray="4 4"' : "";
    // Plate with one cut corner, header rule and floor, in the survey vocabulary.
    body += `<path d="M${num(x)} ${num(top)}H${num(x + bayWidth - 10)}L${num(x + bayWidth)} ${num(top + 10)}V${num(top + bayHeight)}H${num(x)}Z" fill="none" stroke="${theme.border}"${dash}/>`;
    body += sceneTextBlock(bay.key.toUpperCase(), x + 12, top + 22, bayWidth - 24, { size: 12, lineHeight: 15, ink }).svg;
    const role = sceneTextWidth(bay.role, 10);
    body += sceneTextBlock(bay.role, x + bayWidth - 14 - role, top + 22, role + 1, { size: 10, lineHeight: 13, ink: theme.muted }).svg;

    // Column socket: 0 at the floor, 1 at the top mark, quarter marks between.
    const columnX = x + 34, columnWidth = bayWidth - 34 - 16;
    body += `<rect x="${num(columnX)}" y="${num(floor - d.column)}" width="${num(columnWidth)}" height="${d.column}" fill="none" stroke="${theme.border}"${dash}/>`;
    for (const mark of [0.25, 0.5, 0.75]) {
      body += `<path d="M${num(columnX)} ${num(floor - d.column * mark)}h6" fill="none" stroke="${theme.muted}"/>`;
    }
    body += sceneTextBlock("1", x + 20, floor - d.column + 8, 10, { size: 10, lineHeight: 12, ink: theme.muted }).svg;
    body += sceneTextBlock("0", x + 20, floor - 1, 10, { size: 10, lineHeight: 12, ink: theme.muted }).svg;
    if (bay.share !== null && bay.share > 0) {
      const height = d.column * bay.share;
      body += `<rect x="${num(columnX + 10)}" y="${num(floor - height)}" width="${num(columnWidth - 20)}" height="${num(height)}" fill="${signalInk}" fill-opacity="0.28"/>` +
        `<path d="M${num(columnX + 10)} ${num(floor - height)}h${num(columnWidth - 20)}" fill="none" stroke="${signalInk}" stroke-width="2"/>`;
    }
    body += `<path d="M${num(columnX)} ${num(floor)}h${num(columnWidth)}" fill="none" stroke="${theme.muted}"/>`;
    // The reading is the exact supplied number; long decimals drop to a smaller size and wrap.
    const reading = bay.share === null ? "EMPTY" : String(bay.share);
    const large = sceneTextWidth(reading, 22) <= bayWidth - 24;
    body += sceneTextBlock(reading, x + 12, floor + (large ? 28 : 22), bayWidth - 24,
      large ? { size: 22, lineHeight: 26, ink: bay.share === null ? theme.muted : signalInk } : { size: 11, lineHeight: 13, ink: signalInk }).svg;
    body += sceneTextBlock(bay.share === null ? "share not supplied" : "share of commits", x + 12, floor + 52, bayWidth - 24, { size: 10, lineHeight: 13, ink: theme.muted }).svg;
  });

  const rows = Math.ceil(model.bays.length / perRow);
  const baysBottom = baysTop + rows * bayHeight + (rows - 1) * (BAY_GAP + 6);
  const dividerY = baysBottom + d.gap;
  const heading = sceneTextBlock(`${fresh ? "" : "LAST "}DERIVED COVERAGE · PRIVACY · PROJECTION`, 24, dividerY + d.common + 7, contentWidth,
    { size: d.common, lineHeight: d.commonLine, ink: theme.muted });
  const common = sceneTextBlock(sceneLensDescription(model.lens), 24, heading.bottom + d.commonLine + 3, contentWidth,
    { size: d.common, lineHeight: d.commonLine, ink: theme.muted });
  body += `<path d="M24 ${num(dividerY)}H${width - 24}" fill="none" stroke="${theme.border}"/>${heading.svg}${common.svg}`;
  return { body, railYs, width, contentWidth, signalInk, height: Math.ceil(common.bottom + 38) };
}

function renderQuietCraft(model: QuietCraftModel, context: RenderContext): string {
  let layout = compose(model, context, 0);
  for (let level = 1; level < DENSITY.length && layout.height > HEIGHT_MAX; level += 1) layout = compose(model, context, level);
  const { body, railYs, width, height, contentWidth, signalInk } = layout;
  const a = accessibility(model);
  const applications: MotionApplication[] = model.lens.freshness.status === "fresh" && context.motion === "ambient"
    ? [{ primitive: "sweep", target: "bay-light", decorative: true, loopGroup: "bay-light", params: { x: contentWidth - LAMP_WIDTH, y: 0, durationMs: 14_000 } }]
    : [];
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const lamps = railYs.map(y => `<path d="M24 ${num(y - 5)}h${LAMP_WIDTH}" fill="none" stroke="${signalInk}" stroke-width="3"/>`).join("");
  const rails = railYs.map(y => `<path d="M24 ${num(y - 5)}H${width - 24}" fill="none" stroke="${themes[context.theme].border}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}` +
    `${frame(context, { title: "Quiet craft", ref: "LENS / 06", family: "signature", width, height })}${body}${rails}` +
    `<g id="${sceneElementId(context, "bay-light")}" class="${sceneClassName(context, "bay-light")}" aria-hidden="true">${lamps}` +
    `${motion.bindings.find(binding => binding.target === "bay-light")?.children ?? ""}</g></svg>`;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const width = context.layout === "compact" ? 480 : 860;
  const heading = sceneTextBlock("QUIET CRAFT UNAVAILABLE", 24, 112, width - 48, { size: 11, lineHeight: 15, ink: theme.muted });
  const reason = sceneTextBlock(state.reason, 24, heading.bottom + 21, width - 48, { size: 15, lineHeight: 19, ink: theme.text, sans: true });
  // Four unlit bays: dashed plates with no column and no light.
  const top = reason.bottom + 26, bayWidth = 96;
  const bays = BAY_KEYS.map((_, index) =>
    `<path d="M${24 + index * (bayWidth + 12)} ${num(top)}h${bayWidth}v72h-${bayWidth}Z" fill="none" stroke="${theme.muted}" stroke-dasharray="3 5" stroke-opacity="0.6"/>`).join("");
  const height = Math.ceil(top + 72 + 50);
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>` +
    `${frame(context, { title: "Quiet craft", ref: "LENS / 06", family: "signature", width, height })}${heading.svg}${reason.svg}<g aria-hidden="true">${bays}</g></svg>`;
}

/** Lens signature scene: test, docs, refactor and chore shares as four maintenance bays. */
export const quietCraftScene: SceneDefinition<QuietCraftModel> = {
  id: "quiet-craft",
  family: "signature",
  budget: "map",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "ambient"],
  buildModel: buildQuietCraft,
  accessibility,
  render: renderQuietCraft,
  renderUnavailable,
};
