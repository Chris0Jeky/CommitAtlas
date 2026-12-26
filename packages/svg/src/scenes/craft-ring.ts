import { escapeXml, themes } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { frame } from "../primitives/index.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

export const CRAFT_ROLES = [
  { key: "feat", role: "building" },
  { key: "fix", role: "repairing" },
  { key: "docs", role: "explaining" },
  { key: "test", role: "proving" },
  { key: "refactor", role: "refining" },
  { key: "chore", role: "maintaining" },
  { key: "perf", role: "optimising" },
  { key: "revert", role: "reverting" },
  { key: "other", role: "other" },
] as const;
type ThemeKey = typeof CRAFT_ROLES[number]["key"];
const HATCH = [
  { angle: 45, gap: 6, dash: "" },
  { angle: -45, gap: 6, dash: "3 2" },
  { angle: 0, gap: 5, dash: "" },
  { angle: 90, gap: 5, dash: "4 2" },
  { angle: 45, gap: 4, dash: "2 2" },
  { angle: -45, gap: 8, dash: "" },
  { angle: 0, gap: 4, dash: "6 3" },
  { angle: 90, gap: 7, dash: "2 3" },
  { angle: 45, gap: 7, dash: "1 3" },
] as const;

interface CraftSegment {
  readonly index: number;
  readonly key: ThemeKey;
  readonly role: string;
  readonly present: boolean;
  readonly share: number;
  readonly valueText: string;
}
interface CraftRingModel {
  readonly segments: readonly CraftSegment[];
  readonly rangeLabel: string;
  readonly generatedAt: string;
  readonly lens: Pick<SceneLensProjection, "coverage" | "privacyNote" | "freshness">;
}
interface TextBlock { readonly svg: string; readonly bottom: number; readonly lines: readonly string[] }
interface Density {
  readonly label: number; readonly labelLine: number;
  readonly value: number; readonly valueLine: number;
  readonly meta: number; readonly metaLine: number;
  readonly range: number; readonly rangeLine: number;
  readonly heading: number; readonly headingLine: number;
  readonly common: number; readonly commonLine: number;
  readonly ringWide: readonly [number, number];
  readonly ringCompact: readonly [number, number];
  readonly rowGap: number;
  readonly ledgerGap: number;
  readonly footerGap: number;
}
const DENSITY: readonly Density[] = [
  { label: 11, labelLine: 14, value: 11, valueLine: 14, meta: 11, metaLine: 15, range: 10, rangeLine: 13,
    heading: 10, headingLine: 13, common: 10, commonLine: 13, ringWide: [92, 148], ringCompact: [66, 108],
    rowGap: 6, ledgerGap: 16, footerGap: 22 },
  { label: 10, labelLine: 12, value: 10, valueLine: 12, meta: 10, metaLine: 13, range: 9, rangeLine: 11,
    heading: 9, headingLine: 11, common: 9, commonLine: 11, ringWide: [76, 122], ringCompact: [54, 88],
    rowGap: 5, ledgerGap: 13, footerGap: 17 },
  { label: 9, labelLine: 10, value: 9, valueLine: 10, meta: 9, metaLine: 11, range: 8, rangeLine: 10,
    heading: 8, headingLine: 10, common: 8, commonLine: 10, ringWide: [62, 100], ringCompact: [44, 72],
    rowGap: 4, ledgerGap: 10, footerGap: 13 },
];

function num(value: number): string {
  return String(Number(value.toFixed(3)));
}
function buildCraftRing({ lens }: SceneInputs): CraftRingModel | SceneUnavailable {
  if (!lens || !("schemaVersion" in lens) || !Array.isArray(lens.themes)) {
    return sceneUnavailable("A complete validated synthetic Lens projection is unavailable.");
  }
  for (const item of lens.themes) {
    if (!CRAFT_ROLES.some(entry => entry.key === item.key)) {
      return sceneUnavailable("The supplied lens theme registry is unavailable.");
    }
    if (!Number.isFinite(item.share) || item.share < 0 || item.share > 1) {
      return sceneUnavailable("The supplied lens theme shares are unavailable.");
    }
  }
  const segments: CraftSegment[] = CRAFT_ROLES.map((entry, index) => {
    const supplied = lens.themes.find(item => item.key === entry.key);
    if (!supplied) return { index, key: entry.key, role: entry.role, present: false, share: 0, valueText: "EMPTY" };
    return { index, key: entry.key, role: entry.role, present: true, share: supplied.share, valueText: String(supplied.share) };
  });
  return {
    segments,
    rangeLabel: lens.rangeLabel,
    generatedAt: lens.generatedAt,
    lens: { coverage: lens.coverage, privacyNote: lens.privacyNote, freshness: lens.freshness },
  };
}

function accessibility(model: CraftRingModel): { title: string; description: string } {
  const listing = model.segments.map(segment =>
    `${segment.role} (${segment.key}) ${segment.present ? `share ${segment.valueText}` : "empty, not supplied"}`).join("; ");
  return {
    title: "Craft ring",
    description: `DERIVED SIGNATURE · share of classified commits · not a productivity score. ${model.rangeLabel}. ` +
      "A segmented iris shows the lens theme shares in the fixed registry order: " + listing + ". " +
      "Present shares set wedge arc lengths over the circle after the fixed empty slots. Missing roles keep a small dashed empty slot and are labelled EMPTY in the legend. " +
      "One ink and hatch patterns distinguish roles, and every role name, registry key and exact supplied share is printed in the legend. " +
      "The outer calibration ring, breathing iris and travelling glint are decorative and carry no reading; the wedges and legend stay fixed at frame zero. Historical projections stay still. " +
      `Projection generated ${model.generatedAt}. ${sceneLensDescription(model.lens)}`,
  };
}

function advance(character: string, size: number, sans: boolean): number {
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(character)) return size * 1.3;
  if (character.codePointAt(0)! > 0x024f) return size * 1.05;
  if (!sans) return size * 0.62;
  return size * (/\s/u.test(character) ? 0.33 : /[MW@]/u.test(character) ? 0.92 : /[A-Z]/u.test(character) ? 0.7 : /[il.,'!:;]/u.test(character) ? 0.32 : 0.6);
}
function textWidth(value: string, size: number, sans = false): number {
  return [...value].reduce((sum, character) => sum + advance(character, size, sans), 0);
}
function wrapLines(value: string, width: number, size: number, sans: boolean, wrapWords: boolean): string[] {
  const characters = [...value];
  const result: string[] = [];
  for (let start = 0; start < characters.length;) {
    let end = start, used = 0;
    while (end < characters.length && used + advance(characters[end]!, size, sans) <= width) {
      used += advance(characters[end]!, size, sans);
      end += 1;
    }
    if (end === start) end = start + 1;
    if (wrapWords && end < characters.length) {
      for (let boundary = end - 1; boundary > start + (end - start) / 2; boundary -= 1) {
        if (characters[boundary] === " ") { end = boundary + 1; break; }
      }
    }
    result.push(characters.slice(start, end).join(""));
    start = end;
  }
  return result;
}
function tspan(row: string, x: number, y: number, size: number, sans: boolean): string {
  return `<tspan x="${num(x)}" y="${num(y)}" textLength="${num(textWidth(row, size, sans))}" lengthAdjust="spacingAndGlyphs">${escapeXml(row)}</tspan>`;
}
function rowsText(rows: readonly string[], x: number, y: number, size: number, lineHeight: number, ink: string, sans: boolean): string {
  return `<text fill="${ink}" font-family="${sans ? SANS : MONO}" font-size="${size}">${rows.map((row, index) =>
    tspan(row, x, y + index * lineHeight, size, sans)).join("")}</text>`;
}
function rightRowsText(rows: readonly string[], right: number, y: number, size: number, lineHeight: number, ink: string): string {
  return `<text fill="${ink}" font-family="${MONO}" font-size="${size}">${rows.map((row, index) =>
    tspan(row, right - textWidth(row, size), y + index * lineHeight, size, false)).join("")}</text>`;
}
function centeredRowsText(rows: readonly string[], center: number, y: number, size: number, lineHeight: number, ink: string): string {
  return `<text fill="${ink}" font-family="${MONO}" font-size="${size}">${rows.map((row, index) =>
    tspan(row, center - textWidth(row, size) / 2, y + index * lineHeight, size, false)).join("")}</text>`;
}
function textBlock(value: string, x: number, y: number, width: number, ink: string, size: number, lineHeight: number, sans = false, wrapWords = true): TextBlock {
  const lines = wrapLines(value, width, size, sans, wrapWords);
  return {
    svg: rowsText(lines, x, y, size, lineHeight, ink, sans),
    bottom: y + Math.max(0, lines.length - 1) * lineHeight,
    lines,
  };
}
function polar(cx: number, cy: number, radius: number, angle: number): readonly [number, number] {
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
}
function segmentPath(cx: number, cy: number, inner: number, outer: number, start: number, end: number): string {
  const sweep = Math.min(Math.max(0, end - start), Math.PI * 2 - 0.001);
  const finish = start + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const [x0, y0] = polar(cx, cy, outer, start);
  const [x1, y1] = polar(cx, cy, outer, finish);
  const [x2, y2] = polar(cx, cy, inner, finish);
  const [x3, y3] = polar(cx, cy, inner, start);
  return `M${num(x0)} ${num(y0)}A${num(outer)} ${num(outer)} 0 ${large} 1 ${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}A${num(inner)} ${num(inner)} 0 ${large} 0 ${num(x3)} ${num(y3)}Z`;
}
function arcPath(cx: number, cy: number, radius: number, start: number, end: number): string {
  const [x0, y0] = polar(cx, cy, radius, start);
  const [x1, y1] = polar(cx, cy, radius, end);
  return `M${num(x0)} ${num(y0)}A${num(radius)} ${num(radius)} 0 0 1 ${num(x1)} ${num(y1)}`;
}

interface RowLayout {
  readonly segment: CraftSegment;
  readonly top: number;
  readonly height: number;
  readonly labelLines: readonly string[];
  readonly valueLines: readonly string[];
  readonly labelX: number;
  readonly labelWidth: number;
  readonly valueRight: number;
  readonly valueWidth: number;
  readonly swatchY: number;
}
function craftRingLayout(model: CraftRingModel, context: RenderContext, level: number) {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const contentWidth = width - 48;
  const d = DENSITY[level]!;
  const stamp = textBlock(`DERIVED SIGNATURE · share of classified commits · coverage ${model.lens.coverage.scorePercent}% · ${model.lens.privacyNote}`,
    24, 98, contentWidth, theme.chrome, d.meta, d.metaLine, false, true);
  const range = textBlock(`SYNTHETIC SHOWCASE · ${model.rangeLabel}`,
    24, stamp.bottom + 17, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const basis = textBlock("SHARE BASIS · classified commit themes · hatch and label identify every role",
    24, range.bottom + 15, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const contentTop = basis.bottom + 18;
  const [inner, outer] = compact ? d.ringCompact : d.ringWide;
  const pad = Math.ceil(outer * 0.06) + 24;
  const cx = compact ? width / 2 : 24 + 200;
  const cy = contentTop + outer + pad;
  const fieldBottom = cy + outer + pad;
  const ledgerX = compact ? 24 : 452;
  const ledgerWidth = compact ? contentWidth : width - 24 - ledgerX;
  const ledgerTop = compact ? fieldBottom + d.ledgerGap : contentTop;
  const ledgerHeading = textBlock("ROLE LEGEND · SHARES AS SUPPLIED",
    ledgerX, ledgerTop + d.heading, ledgerWidth, theme.muted, d.heading, d.headingLine, false, true);
  let cursor = ledgerHeading.bottom + d.label + 2;
  const maxValueWidth = Math.max(0, ...model.segments.map(segment => textWidth(segment.valueText, d.value)));
  const valueWidth = Math.min(Math.max(1, maxValueWidth), Math.floor(ledgerWidth * 0.4));
  const swatchWidth = 18;
  const labelX = ledgerX + swatchWidth + 8;
  const labelWidth = Math.max(40, ledgerWidth - swatchWidth - 8 - valueWidth - 8);
  const valueRight = ledgerX + ledgerWidth;
  const rows: RowLayout[] = model.segments.map(segment => {
    const labelLines = wrapLines(`${segment.role} · ${segment.key}`, labelWidth, d.label, false, true);
    const valueLines = wrapLines(segment.valueText, valueWidth, d.value, false, false);
    const mainLines = Math.max(labelLines.length, valueLines.length, 1);
    const height = mainLines * d.labelLine + d.rowGap;
    const row: RowLayout = {
      segment, top: cursor, height, labelLines, valueLines, labelX, labelWidth, valueRight, valueWidth,
      swatchY: cursor + Math.max(1, d.labelLine - 12) / 2,
    };
    cursor += height;
    return row;
  });
  const ledgerBottom = cursor;
  const bodyBottom = Math.max(fieldBottom, ledgerBottom);
  const dividerY = bodyBottom + d.footerGap;
  const contextHeading = textBlock(`${model.lens.freshness.status === "fresh" ? "" : "LAST "}DERIVED COVERAGE · PRIVACY · PROJECTION`,
    24, dividerY + 18, contentWidth, theme.muted, d.heading, d.headingLine, false, true);
  const common = textBlock(sceneLensDescription(model.lens),
    24, contextHeading.bottom + d.common + 7, contentWidth, theme.muted, d.common, d.commonLine, false, true);
  const height = Math.max(compact ? 460 : 520, Math.ceil(common.bottom + 38));
  return {
    width, height, compact, d, theme, stamp, range, basis, contentTop, inner, outer, cx, cy, fieldBottom,
    ledgerX, ledgerWidth, ledgerTop, ledgerHeading, rows, ledgerBottom, dividerY, contextHeading, common,
  };
}

function renderCraftRing(model: CraftRingModel, context: RenderContext): string {
  const fresh = model.lens.freshness.status === "fresh";
  const a = accessibility(model);
  let layout = craftRingLayout(model, context, 0);
  for (let level = 1; level < DENSITY.length && layout.height > 1_000; level += 1) {
    layout = craftRingLayout(model, context, level);
  }
  const theme = themes[context.theme];
  const valueInk = fresh ? theme.chrome : theme.muted;
  const { width, height, d, inner, outer, cx, cy } = layout;
  const applications: MotionApplication[] = [];
  if (fresh && context.motion === "ambient") {
    applications.push({ primitive: "rotate", target: "glint", decorative: true, loopGroup: "craft-glint", params: { cx, cy, durationMs: 14_000 } });
    applications.push({ primitive: "breathe", target: "iris", decorative: true, loopGroup: "craft-breathe", params: { cx, cy } });
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const wrap = (target: string, body: string): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}" aria-hidden="true">${body}${motion.bindings.find(binding => binding.target === target)?.children ?? ""}</g>`;
  const patternIds = CRAFT_ROLES.map(entry => sceneElementId(context, `hatch-${entry.key}`));
  let defs = "<defs>";
  CRAFT_ROLES.forEach((_, index) => {
    const hatch = HATCH[index]!;
    defs += `<pattern id="${patternIds[index]}" width="${hatch.gap}" height="${hatch.gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${hatch.angle})">` +
      `<path d="M0 0V${hatch.gap}" fill="none" stroke="${theme.muted}" stroke-width="0.9" stroke-opacity="0.85"${hatch.dash ? ` stroke-dasharray="${hatch.dash}"` : ""}/></pattern>`;
  });
  defs += "</defs>";

  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}${defs}`;
  out += frame(context, { title: "Craft ring", ref: "LENS / 03", family: "signature", width, height });
  out += layout.stamp.svg + layout.range.svg + layout.basis.svg;

  const emptyAngle = Math.PI * 2 * 0.018;
  const emptyCount = model.segments.filter(segment => !segment.present).length;
  const available = Math.PI * 2 - emptyCount * emptyAngle;
  let cursorAngle = -Math.PI / 2;
  let wedges = `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num((inner + outer) / 2)}" fill="none" stroke="${theme.border}" stroke-width="${outer - inner}" stroke-opacity="0.55"/>`;
  model.segments.forEach((segment, index) => {
    if (!segment.present) {
      const end = cursorAngle + emptyAngle;
      wedges += `<path d="${segmentPath(cx, cy, inner, outer, cursorAngle, end)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.5" stroke-dasharray="3 3" stroke-width="1"/>`;
      cursorAngle = end;
      return;
    }
    const span = segment.share * available;
    if (span > 0) {
      const path = segmentPath(cx, cy, inner, outer, cursorAngle, cursorAngle + span);
      wedges += `<path d="${path}" fill="${theme.chrome}" fill-opacity="0.08" stroke="${theme.muted}" stroke-width="1"/>`;
      wedges += `<path d="${path}" fill="url(#${patternIds[index]})" stroke="none"/>`;
    }
    cursorAngle += span;
  });
  wedges += `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(inner - 9)}" fill="none" stroke="${theme.border}" stroke-dasharray="1 6"/>`;
  wedges += centeredRowsText(["CLASSIFIED", "COMMIT", "SHARES"], cx, cy - 10, 9, 11, theme.muted);
  out += `<g>${wedges}</g>`;

  const ringRadius = outer + 14;
  let iris = `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(ringRadius)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.4" stroke-dasharray="2 7"/>`;
  for (let index = 0; index < 36; index += 1) {
    const angle = index * Math.PI * 2 / 36;
    const [x1, y1] = polar(cx, cy, ringRadius - 2, angle);
    const [x2, y2] = polar(cx, cy, ringRadius + (index % 3 === 0 ? 5 : 2), angle);
    iris += `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.3"/>`;
  }
  out += wrap("iris", iris);
  out += wrap("glint", `<path d="${arcPath(cx, cy, outer + 7, -Math.PI / 2 - 0.16, -Math.PI / 2 + 0.16)}" fill="none" stroke="${theme.chrome}" stroke-width="2.5" stroke-linecap="round" stroke-opacity="0.75"/>`);

  out += layout.ledgerHeading.svg;
  layout.rows.forEach(row => {
    const { segment } = row;
    if (segment.present) {
      out += `<rect x="${num(layout.ledgerX)}" y="${num(row.swatchY)}" width="18" height="12" rx="1" fill="url(#${patternIds[segment.index]})" stroke="${theme.muted}" stroke-width="0.8"/>`;
    } else {
      out += `<rect x="${num(layout.ledgerX)}" y="${num(row.swatchY)}" width="18" height="12" rx="1" fill="none" stroke="${theme.muted}" stroke-dasharray="2 2" stroke-width="0.8"/>`;
    }
    out += rowsText(row.labelLines, row.labelX, row.top + d.label, d.label, d.labelLine, segment.present ? theme.text : theme.muted, false);
    out += rightRowsText(row.valueLines, row.valueRight, row.top + d.value, d.value, d.valueLine, segment.present ? valueInk : theme.muted);
  });
  out += `<path d="M24 ${num(layout.dividerY)}H${width - 24}" fill="none" stroke="${theme.border}"/>`;
  out += layout.contextHeading.svg + layout.common.svg;
  return `${out}</svg>`;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const textWidthMax = compact ? width - 48 : Math.min(width - 48, 520);
  const heading = textBlock("CRAFT RING UNAVAILABLE", 24, 112, textWidthMax, theme.muted, 11, 15, false, true);
  const reason = textBlock(state.reason, 24, heading.bottom + 21, textWidthMax, theme.text, 15, 19, false, true);
  const [inner, outer] = compact ? [26, 54] : [34, 70];
  let unlit = `<circle cx="0" cy="0" r="${(inner + outer) / 2}" fill="none" stroke="${theme.border}" stroke-width="${outer - inner}" stroke-opacity="0.6"/>`;
  for (let index = 0; index < 9; index += 1) {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / 9;
    const [x1, y1] = polar(0, 0, inner, angle);
    const [x2, y2] = polar(0, 0, outer, angle);
    unlit += `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.4" stroke-dasharray="2 3"/>`;
  }
  unlit += `<circle cx="0" cy="0" r="${inner - 7}" fill="none" stroke="${theme.border}" stroke-dasharray="1 6"/>`;
  const ringCx = compact ? width / 2 : width - 170;
  const ringCy = compact ? reason.bottom + 84 : 184;
  const height = compact ? Math.max(300, ringCy + outer + 46) : Math.max(320, reason.bottom + 80);
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "Craft ring", ref: "LENS / 03", family: "signature", width, height });
  out += `<g transform="translate(${num(ringCx)} ${num(ringCy)})" aria-hidden="true">${unlit}</g>`;
  out += heading.svg + reason.svg;
  return `${out}</svg>`;
}

/** Lens signature scene: classified commit themes as a hatched mechanical iris. */
export const craftRingScene: SceneDefinition<CraftRingModel> = {
  id: "craft-ring",
  family: "signature",
  budget: "map",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "ambient"],
  buildModel: buildCraftRing,
  accessibility,
  render: renderCraftRing,
  renderUnavailable,
};
