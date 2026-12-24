import { escapeXml, themes, truncateText } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication, CompiledMotionPlan } from "../motion/types.js";
import { INSTRUMENT_MOTION_BUDGET } from "../motion/profile.js";
import { evidenceLabel, frame } from "../primitives/index.js";
import { sceneNumber as num, sceneSentence, sceneTextBlock } from "../scene-text.js";
import type { SceneTextBlock } from "../scene-text.js";

/** Field bounds of `PublicLensProjection.v1`; the reader rejects anything longer before it gets here. */
const TITLE_MAX = 80, BODY_MAX = 280, LIMITATION_MAX = 200, STATEMENTS_MAX = 3;
const HEIGHT_MAX = 1_000;
/**
 * Room for the seed marker, the stale strip and the longest underline motion. The composition is
 * chosen on the still image alone, so an animated card can never lay out differently from its still.
 */
const STILL_BYTES_MAX = INSTRUMENT_MOTION_BUDGET.bytes - 3_000;
const CLIPPED_NOTE = "… marks text shortened to fit. The image description carries it in full.";

interface Statement { readonly order: number; readonly title: string; readonly body: string; readonly limitation: string }
interface NarrativeModel {
  readonly statements: readonly Statement[];
  readonly rangeLabel: string;
  readonly generatedAt: string;
  readonly lens: Pick<SceneLensProjection, "coverage" | "privacyNote" | "freshness">;
}
interface Density {
  readonly title: number; readonly titleLine: number;
  readonly body: number; readonly bodyLine: number;
  readonly limitation: number; readonly limitationLine: number;
  readonly meta: number; readonly metaLine: number;
  readonly common: number; readonly commonLine: number;
  readonly gap: number;
}
/** Statement text never falls below 9.5px; past the last step rows are shortened instead. */
const DENSITY: readonly Density[] = [
  { title: 18, titleLine: 23, body: 13, bodyLine: 18, limitation: 11, limitationLine: 15, meta: 11, metaLine: 15, common: 10, commonLine: 13, gap: 26 },
  { title: 15, titleLine: 19, body: 11.5, bodyLine: 15, limitation: 10, limitationLine: 13, meta: 10, metaLine: 13, common: 9, commonLine: 11, gap: 18 },
  { title: 12, titleLine: 15, body: 9.5, bodyLine: 12, limitation: 9.5, limitationLine: 12, meta: 9, metaLine: 11, common: 8, commonLine: 10, gap: 12 },
];
interface Fit { readonly level: number; readonly titleRows?: number; readonly bodyRows?: number; readonly limitationRows?: number }
/** Full text at each density first, then fewer rows; the limitation is always shortened last. */
const FITS: readonly Fit[] = [
  { level: 0 }, { level: 1 }, { level: 2 },
  ...[8, 7, 6, 5, 4].map(bodyRows => ({ level: 2, bodyRows })),
  ...[3, 2].map(bodyRows => ({ level: 2, titleRows: 2, bodyRows })),
  ...[6, 5, 4, 3, 2].map(limitationRows => ({ level: 2, titleRows: 2, bodyRows: 2, limitationRows })),
];

function supplied(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? truncateText(value, max) : undefined;
}
function buildNarrative({ lens }: SceneInputs): NarrativeModel | SceneUnavailable {
  if (!lens || !("schemaVersion" in lens)) return sceneUnavailable("A complete validated synthetic Lens projection is unavailable.");
  if (!Array.isArray(lens.narratives) || lens.narratives.length > STATEMENTS_MAX) return sceneUnavailable("The narrative statements are unavailable.");
  if (lens.narratives.length === 0) return sceneUnavailable("The projection supplies no narrative statements.");
  const statements: Statement[] = [];
  for (const item of lens.narratives) {
    const title = supplied(item.title, TITLE_MAX), body = supplied(item.body, BODY_MAX), limitation = supplied(item.limitation, LIMITATION_MAX);
    // A statement without its limitation is not printed as a finding.
    if (!Number.isInteger(item.order) || title === undefined || body === undefined || limitation === undefined) {
      return sceneUnavailable("A narrative statement is missing its text or its limitation.");
    }
    statements.push({ order: item.order, title, body, limitation });
  }
  return {
    statements, rangeLabel: lens.rangeLabel, generatedAt: lens.generatedAt,
    lens: { coverage: lens.coverage, privacyNote: lens.privacyNote, freshness: lens.freshness },
  };
}

function accessibility(model: NarrativeModel): { title: string; description: string } {
  const count = model.statements.length;
  return {
    title: "Narrative",
    description: `DERIVED SIGNATURE · Developer Lens · not a productivity score. ${model.rangeLabel}. ` +
      `${count} derived ${count === 1 ? "statement" : "statements"} in the supplied order, each with its limitation. ` +
      model.statements.map(item => `Statement ${item.order}: ${sceneSentence(item.title)} ${sceneSentence(item.body)} Limitation: ${sceneSentence(item.limitation)} `).join("") +
      "Underlines are decorative and carry no reading. Historical projections stay still. " +
      `Projection generated ${model.generatedAt}. ${sceneLensDescription(model.lens)}`,
  };
}

function columns(context: RenderContext) {
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const textX = compact ? 24 : 192;
  return { compact, width, textX, textWidth: width - 24 - textX };
}
/** One plotted line under each title: a short tick, the run, a short tick. */
const UNDERLINE_TICK = 4;
function underlinePath(x: number, y: number, width: number): string {
  return `M${num(x)} ${num(y - UNDERLINE_TICK)}V${num(y)}H${num(x + width)}V${num(y - UNDERLINE_TICK)}`;
}

function compose(model: NarrativeModel, context: RenderContext, motion: Pick<CompiledMotionPlan, "style" | "bindings">, fit: Fit): { svg: string; height: number } {
  const theme = themes[context.theme], d = DENSITY[fit.level]!;
  const fresh = model.lens.freshness.status === "fresh";
  const { compact, width, textX, textWidth } = columns(context);
  const contentWidth = width - 48;
  const length = textWidth + UNDERLINE_TICK * 2;
  const signalInk = fresh ? theme.chrome : theme.muted;
  const a = accessibility(model);

  const stamp = sceneTextBlock(`DERIVED SIGNATURE · Developer Lens · coverage ${model.lens.coverage.scorePercent}% · ${model.lens.privacyNote}`,
    24, 98, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.chrome });
  const range = sceneTextBlock(`SYNTHETIC SHOWCASE · ${model.rangeLabel}`,
    24, stamp.bottom + d.metaLine + 2, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.muted });
  let body = stamp.svg + range.svg;
  let y = range.bottom + d.gap;
  let clipped = false;

  model.statements.forEach((item, index) => {
    if (index > 0) body += `<path d="M24 ${num(y - d.gap / 2)}H${width - 24}" fill="none" stroke="${theme.border}"/>`;
    const badgeX = compact ? width - 24 - 136 : 24;
    // Compact keeps ordinal and badge on one row above the text; wide keeps them in a left rail.
    const ordinal = sceneTextBlock(`STATEMENT ${item.order}`, 24, y + (compact ? 17 : d.title), compact ? 200 : 144,
      { size: 11, lineHeight: 14, ink: signalInk });
    const badgeY = compact ? y : y + d.title + 10;
    body += ordinal.svg + evidenceLabel(context, "derived", { x: badgeX, y: badgeY });
    const titleTop = compact ? y + 26 + d.title + 6 : y + d.title;
    const title = sceneTextBlock(item.title, textX, titleTop, textWidth,
      { size: d.title, lineHeight: d.titleLine, ink: theme.text, sans: true, maxRows: fit.titleRows });
    const underlineY = title.bottom + 10;
    const line = underlinePath(textX, underlineY, textWidth);
    const target = `underline${index}`;
    const prose = sceneTextBlock(item.body, textX, underlineY + d.body + 7, textWidth,
      { size: d.body, lineHeight: d.bodyLine, ink: theme.text, sans: true, maxRows: fit.bodyRows });
    const limitationX = textX + 12;
    const limitationTop = prose.bottom + d.limitation + 10;
    const limitation = sceneTextBlock(`LIMITATION · ${item.limitation}`, limitationX, limitationTop, textWidth - 12,
      { size: d.limitation, lineHeight: d.limitationLine, ink: theme.muted, maxRows: fit.limitationRows });
    body += title.svg +
      `<path d="${line}" fill="none" stroke="${theme.border}"/>` +
      `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}" aria-hidden="true">` +
      `<path d="${line}" fill="none" stroke="${signalInk}" stroke-width="1.5" stroke-dasharray="${num(length)} ${num(length)}"/>` +
      `${motion.bindings.find(binding => binding.target === target)?.children ?? ""}</g>` +
      prose.svg +
      `<path d="M${num(textX)} ${num(limitationTop - d.limitation)}V${num(limitation.bottom + 3)}" fill="none" stroke="${theme.muted}" stroke-width="2"/>` +
      limitation.svg;
    clipped ||= [title, prose, limitation].some((block: SceneTextBlock) => block.clipped);
    const railBottom = compact ? 0 : badgeY + 26;
    y = Math.max(limitation.bottom + 4, railBottom) + d.gap;
  });

  let footer = y - d.gap + 4;
  if (clipped) {
    const note = sceneTextBlock(CLIPPED_NOTE, 24, footer + d.metaLine, contentWidth, { size: d.meta, lineHeight: d.metaLine, ink: theme.text });
    body += note.svg;
    footer = note.bottom + 4;
  }
  const dividerY = footer + d.gap / 2;
  const heading = sceneTextBlock(`${fresh ? "" : "LAST "}DERIVED COVERAGE · PRIVACY · PROJECTION`, 24, dividerY + d.common + 7, contentWidth,
    { size: d.common, lineHeight: d.commonLine, ink: theme.muted });
  const common = sceneTextBlock(sceneLensDescription(model.lens), 24, heading.bottom + d.commonLine + 3, contentWidth,
    { size: d.common, lineHeight: d.commonLine, ink: theme.muted });
  body += `<path d="M24 ${num(dividerY)}H${width - 24}" fill="none" stroke="${theme.border}"/>${heading.svg}${common.svg}`;

  // An overfull attempt is discarded by the caller, so only its frame has to stay drawable.
  const height = Math.ceil(common.bottom + 38);
  return {
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}` +
      `${frame(context, { title: "Narrative", ref: "LENS / 05", family: "signature", width, height: Math.min(height, HEIGHT_MAX) })}${body}</svg>`,
  };
}

function renderNarrative(model: NarrativeModel, context: RenderContext): string {
  const length = columns(context).textWidth + UNDERLINE_TICK * 2;
  const applications: MotionApplication[] = model.lens.freshness.status === "fresh" && context.motion === "ambient"
    ? model.statements.map((_, index) => ({
      primitive: "plot", target: `underline${index}`, decorative: true, loopGroup: "narrative-underline",
      params: { length, durationMs: 9_000, delayMs: index * 1_400 },
    }))
    : [];
  const fit = FITS.find(candidate => {
    const { svg, height } = compose(model, context, { style: "", bindings: [] }, candidate);
    return height <= HEIGHT_MAX && new TextEncoder().encode(svg).length <= STILL_BYTES_MAX;
  }) ?? FITS.at(-1)!;
  return compose(model, context, compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" }), fit).svg;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const { compact, width } = columns(context);
  const heading = sceneTextBlock("NARRATIVE UNAVAILABLE", 24, 112, width - 48, { size: 11, lineHeight: 15, ink: theme.muted });
  const reason = sceneTextBlock(state.reason, 24, heading.bottom + 21, width - 48, { size: 15, lineHeight: 19, ink: theme.text, sans: true });
  // Three empty statement slots, dashed and unlit.
  let slots = "";
  for (let index = 0; index < STATEMENTS_MAX; index += 1) {
    const y = reason.bottom + 32 + index * 26;
    slots += `<path d="${underlinePath(24, y, compact ? width - 48 : 420)}" fill="none" stroke="${theme.muted}" stroke-dasharray="3 5" stroke-opacity="0.6"/>`;
  }
  const height = Math.max(240, reason.bottom + 32 + (STATEMENTS_MAX - 1) * 26 + 48);
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>` +
    `${frame(context, { title: "Narrative", ref: "LENS / 05", family: "signature", width, height })}${heading.svg}${reason.svg}<g aria-hidden="true">${slots}</g></svg>`;
}

/** Lens signature scene: up to three derived statements, each printed with its own limitation. */
export const narrativeScene: SceneDefinition<NarrativeModel> = {
  id: "narrative",
  family: "signature",
  budget: "instrument",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "ambient"],
  buildModel: buildNarrative,
  accessibility,
  render: renderNarrative,
  renderUnavailable,
};
