import { escapeXml, themes } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { LensBasis, RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { frame } from "../primitives/index.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const BASES = ["attention", "flow", "continuity"] as const;

interface BasisMeta {
  readonly field: string;
  readonly label: string;
  readonly heading: string;
  readonly value: (repository: ConstellationRepository) => number;
}
type ConstellationRepository = SceneLensProjection["repositories"][number];
const BASIS: Readonly<Record<LensBasis, BasisMeta>> = {
  attention: {
    field: "attentionShare", label: "attention share", heading: "ATTENTION SHARE",
    value: repository => repository.attentionShare,
  },
  flow: {
    field: "mergedPullRequests", label: "merged pull requests", heading: "MERGED PULL REQUESTS",
    value: repository => repository.mergedPullRequests,
  },
  continuity: {
    field: "activeWeeks", label: "active weeks", heading: "ACTIVE WEEKS",
    value: repository => repository.activeWeeks,
  },
};

interface ConstellationNode {
  readonly index: number;
  readonly label: string;
  readonly disclosure: ConstellationRepository["disclosure"];
  readonly alias: boolean;
  readonly language: string | null;
  readonly value: number;
  readonly valueText: string;
  readonly normalized: number;
  readonly momentum: -1 | 0 | 1;
}
interface ConstellationModel {
  readonly basis: LensBasis;
  readonly nodes: readonly ConstellationNode[];
  readonly selected: number;
  readonly rangeLabel: string;
  readonly generatedAt: string;
  readonly lens: Pick<SceneLensProjection, "coverage" | "privacyNote" | "freshness">;
}
interface TextBlock { readonly svg: string; readonly bottom: number; readonly lines: readonly string[] }
interface Density {
  readonly label: number; readonly labelLine: number;
  readonly small: number; readonly smallLine: number;
  readonly value: number; readonly valueLine: number;
  readonly meta: number; readonly metaLine: number;
  readonly range: number; readonly rangeLine: number;
  readonly heading: number; readonly headingLine: number;
  readonly common: number; readonly commonLine: number;
  readonly ringCompact: readonly [number, number, number];
  readonly ringWide: readonly [number, number, number];
  readonly bodyCompact: readonly [number, number];
  readonly bodyWide: readonly [number, number];
  readonly satGap: number;
  readonly bodyPad: number;
  readonly rowGap: number;
  readonly ledgerGap: number;
  readonly footerGap: number;
}
// Compact maximum admitted text first tries regular, then dense, then the tightest bounded layout.
const DENSITY: readonly Density[] = [
  {
    label: 11, labelLine: 14, small: 9, smallLine: 12, value: 11, valueLine: 14,
    meta: 11, metaLine: 15, range: 10, rangeLine: 13, heading: 10, headingLine: 13, common: 10, commonLine: 13,
    ringCompact: [46, 80, 110], ringWide: [58, 104, 148], bodyCompact: [10, 19], bodyWide: [13, 27],
    satGap: 7, bodyPad: 14, rowGap: 6, ledgerGap: 16, footerGap: 22,
  },
  {
    label: 10, labelLine: 12, small: 8, smallLine: 10, value: 10, valueLine: 12,
    meta: 10, metaLine: 13, range: 9, rangeLine: 11, heading: 9, headingLine: 11, common: 9, commonLine: 11,
    ringCompact: [40, 70, 94], ringWide: [50, 90, 126], bodyCompact: [9, 16], bodyWide: [11, 22],
    satGap: 6, bodyPad: 12, rowGap: 5, ledgerGap: 13, footerGap: 17,
  },
  {
    label: 9, labelLine: 10, small: 8, smallLine: 9, value: 9, valueLine: 10,
    meta: 9, metaLine: 11, range: 8, rangeLine: 10, heading: 8, headingLine: 10, common: 8, commonLine: 10,
    ringCompact: [34, 58, 78], ringWide: [42, 76, 108], bodyCompact: [8, 13], bodyWide: [9, 18],
    satGap: 5, bodyPad: 9, rowGap: 4, ledgerGap: 10, footerGap: 13,
  },
];

function num(value: number): string {
  return String(Number(value.toFixed(3)));
}
function buildConstellation({ lens, lensBasis }: SceneInputs): ConstellationModel | SceneUnavailable {
  if (!lens || !("schemaVersion" in lens) || !Array.isArray(lens.repositories)) {
    return sceneUnavailable("A complete validated synthetic Lens projection is unavailable.");
  }
  const basis = lensBasis ?? "attention";
  if (!(BASES as readonly string[]).includes(basis) || !Object.hasOwn(BASIS, basis)) {
    return sceneUnavailable("The requested lens basis is unavailable.");
  }
  const meta = BASIS[basis];
  const repositories = lens.repositories.slice(0, 12);
  const values = repositories.map(repository => meta.value(repository));
  if (values.some(value => !Number.isFinite(value) || value < 0)) {
    return sceneUnavailable("Lens repository context is unavailable.");
  }
  const peak = Math.max(0, ...values);
  let selected = -1;
  values.forEach((value, index) => {
    if (selected < 0 || value > values[selected]!) selected = index;
  });
  const nodes: ConstellationNode[] = repositories.map((repository, index) => ({
    index,
    label: repository.label,
    disclosure: repository.disclosure,
    alias: repository.disclosure === "private-alias" || repository.disclosure === "masked-alias",
    language: repository.primaryLanguage ?? null,
    value: values[index]!,
    valueText: String(values[index]!),
    normalized: peak > 0 ? values[index]! / peak : 0,
    momentum: repository.momentum > 0 ? 1 : repository.momentum < 0 ? -1 : 0,
  }));
  return {
    basis,
    nodes,
    selected,
    rangeLabel: lens.rangeLabel,
    generatedAt: lens.generatedAt,
    lens: { coverage: lens.coverage, privacyNote: lens.privacyNote, freshness: lens.freshness },
  };
}

function momentumWords(sign: -1 | 0 | 1): string {
  return sign > 0 ? "positive, satellite ahead" : sign < 0 ? "negative, satellite behind" : "zero, open satellite outward";
}
function accessibility(model: ConstellationModel): { title: string; description: string } {
  const meta = BASIS[model.basis];
  const chosen = model.selected >= 0 ? model.nodes[model.selected] : undefined;
  const nodeText = model.nodes.length === 0 ? "no repository bodies are supplied" : model.nodes.map(node =>
    `Body ${node.index + 1}: ${node.label}, ${node.alias ? "aliased, " : ""}${node.language ?? "language not supplied"}, ${meta.field} ${node.valueText}, momentum ${momentumWords(node.momentum)}`,
  ).join("; ");
  return {
    title: "Project constellation",
    description: `DERIVED SIGNATURE · attention ≠ impact · not a productivity score. ${model.rangeLabel}. ` +
      `Lens basis ${model.basis}: ${meta.label} (${meta.field}); repositories stay in attentionShare order and are numbered 1 to ${model.nodes.length}. ` +
      `Body size is relative to the largest supplied ${meta.label}; every exact value is printed in the ledger beside its label and language. ` +
      `Selected body: ${chosen ? `${chosen.index + 1} ${chosen.label} (${meta.field} ${chosen.valueText})` : "none"}; the decorative beam sweeps across it. ` +
      `Bodies: ${nodeText}. Aliased repositories use dashed body outlines; colour repeats by primary language and every language is printed. ` +
      "Momentum satellites sit ahead of the body for positive momentum, behind it for negative momentum, and directly outward as an open dot for zero momentum. " +
      "The dashed orbital ring and beam are decorative and carry no reading; repository bodies, labels and readings stay fixed at frame zero. Historical projections stay still. " +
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
/** Preserve every character, including soft-break spaces, so visible text reconstructs input. */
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
function textBlock(value: string, x: number, y: number, width: number, ink: string, size: number, lineHeight: number, sans = false, wrapWords = true): TextBlock {
  const lines = wrapLines(value, width, size, sans, wrapWords);
  return {
    svg: rowsText(lines, x, y, size, lineHeight, ink, sans),
    bottom: y + Math.max(0, lines.length - 1) * lineHeight,
    lines,
  };
}
function singleLine(value: string, x: number, y: number, size: number, ink: string): string {
  return `<text x="${num(x)}" y="${num(y)}" fill="${ink}" font-family="${MONO}" font-size="${size}" textLength="${num(textWidth(value, size))}" lengthAdjust="spacingAndGlyphs">${escapeXml(value)}</text>`;
}

interface NodeLayout {
  readonly node: ConstellationNode;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly angle: number;
  readonly satelliteX: number;
  readonly satelliteY: number;
  readonly satelliteAngle: number;
}
interface RowLayout {
  readonly node: ConstellationNode;
  readonly top: number;
  readonly height: number;
  readonly labelLines: readonly string[];
  readonly valueLines: readonly string[];
  readonly languageLines: readonly string[];
  readonly labelX: number;
  readonly labelWidth: number;
  readonly valueX: number;
  readonly valueWidth: number;
  readonly languageX: number;
  readonly languageWidth: number;
  readonly languageText: string;
}
function constellationLayout(model: ConstellationModel, context: RenderContext, level: number) {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const contentWidth = width - 48;
  const d = DENSITY[level]!;
  const meta = BASIS[model.basis];
  const stamp = textBlock(`DERIVED SIGNATURE · attention ≠ impact · coverage ${model.lens.coverage.scorePercent}%`,
    24, 98, contentWidth, theme.chrome, d.meta, d.metaLine, false, true);
  const range = textBlock(`SYNTHETIC SHOWCASE · ${model.rangeLabel}`,
    24, stamp.bottom + 17, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const basisBlock = textBlock(`LENS BASIS · ${model.basis} → ${meta.field} · size relative to largest`,
    24, range.bottom + 15, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const contentTop = basisBlock.bottom + d.bodyPad + 4;
  const rings = compact ? d.ringCompact : d.ringWide;
  const [minRadius, maxRadius] = compact ? d.bodyCompact : d.bodyWide;
  const pad = maxRadius + d.satGap + 4;
  const cx = compact ? width / 2 : 24 + 200;
  const cy = contentTop + rings[2] + pad;
  const fieldBottom = cy + rings[2] + pad;
  const ringCounts = [0, 1, 2].map(index => model.nodes.filter((_, position) => position % 3 === index).length);
  const ringSeen = [0, 0, 0];
  const nodes: NodeLayout[] = model.nodes.map((node, index) => {
    const ringIndex = index % 3;
    const slot = ringSeen[ringIndex]!;
    ringSeen[ringIndex] = slot + 1;
    const angle = -Math.PI / 2 + ringIndex * 0.62 + slot * (Math.PI * 2) / Math.max(1, ringCounts[ringIndex]!);
    const x = cx + Math.cos(angle) * rings[ringIndex]!;
    const y = cy + Math.sin(angle) * rings[ringIndex]!;
    const radius = minRadius + (maxRadius - minRadius) * Math.sqrt(Math.max(0, Math.min(1, node.normalized)));
    const satelliteAngle = angle + node.momentum * 0.55;
    return {
      node, x, y, radius, angle, satelliteAngle,
      satelliteX: x + Math.cos(satelliteAngle) * (radius + d.satGap),
      satelliteY: y + Math.sin(satelliteAngle) * (radius + d.satGap),
    };
  });
  const ledgerX = compact ? 24 : 452;
  const ledgerWidth = compact ? contentWidth : width - 24 - ledgerX;
  const ledgerTop = compact ? fieldBottom + d.ledgerGap : contentTop;
  const ledgerHeading = textBlock(`REPOSITORIES · ${meta.heading}`,
    ledgerX, ledgerTop + d.heading, ledgerWidth, theme.muted, d.heading, d.headingLine, false, true);
  let cursor = ledgerHeading.bottom + d.label + 3;
  const maxValueWidth = Math.max(0, ...model.nodes.map(node => textWidth(node.valueText, d.value)));
  const valueWidth = Math.min(Math.max(1, maxValueWidth), Math.floor(ledgerWidth * 0.34));
  const labelX = ledgerX + 16;
  const labelWidth = Math.max(40, ledgerWidth - 16 - valueWidth - 8);
  const valueX = ledgerX + ledgerWidth - valueWidth;
  const languageX = ledgerX + 16;
  const languageWidth = ledgerWidth - 16;
  const rows: RowLayout[] = model.nodes.map(node => {
    const labelLines = wrapLines(node.label, labelWidth, d.label, false, true);
    const valueLines = wrapLines(node.valueText, valueWidth, d.value, false, false);
    const languageText = `${node.language ?? "language not supplied"}${node.alias ? " · ALIAS" : ""}`;
    const languageLines = wrapLines(languageText, languageWidth, d.small, false, true);
    const mainLines = Math.max(labelLines.length, valueLines.length, 1);
    const height = mainLines * d.labelLine + languageLines.length * d.smallLine + d.rowGap;
    const row: RowLayout = {
      node, top: cursor, height, labelLines, valueLines, languageLines,
      labelX, labelWidth, valueX, valueWidth, languageX, languageWidth, languageText,
    };
    cursor += height;
    return row;
  });
  const ledgerBottom = cursor;
  const bodyBottom = Math.max(fieldBottom, ledgerBottom);
  const dividerY = bodyBottom + d.footerGap;
  const contextHeading = textBlock("DERIVED COVERAGE · PRIVACY · PROJECTION",
    24, dividerY + 18, contentWidth, theme.muted, d.heading, d.headingLine, false, true);
  const common = textBlock(sceneLensDescription(model.lens),
    24, contextHeading.bottom + d.common + 7, contentWidth, theme.muted, d.common, d.commonLine, false, true);
  const height = Math.max(compact ? 460 : 520, Math.ceil(common.bottom + 38));
  return {
    width, height, compact, d, theme, stamp, range, basisBlock, contentTop, rings, cx, cy, fieldBottom,
    nodes, ledgerX, ledgerWidth, ledgerTop, ledgerHeading, rows, ledgerBottom, dividerY, contextHeading, common,
  };
}

function renderConstellation(model: ConstellationModel, context: RenderContext): string {
  const fresh = model.lens.freshness.status === "fresh";
  const a = accessibility(model);
  let layout = constellationLayout(model, context, 0);
  for (let level = 1; level < DENSITY.length && layout.height > 1_000; level += 1) {
    layout = constellationLayout(model, context, level);
  }
  const { width, height, d, theme } = layout;
  const palette = theme.languagePalette;
  const languages = [...new Set(model.nodes.flatMap(node => node.language ? [node.language] : []))].sort();
  const languageInk = (node: ConstellationNode): string => node.language ? palette[languages.indexOf(node.language) % palette.length]! : theme.muted;
  const selected = model.selected >= 0 ? layout.nodes[model.selected] : undefined;
  const applications: MotionApplication[] = [];
  if (fresh && context.motion === "ambient") {
    applications.push({ primitive: "rotate", target: "constellation-orbit", decorative: true, loopGroup: "constellation-orbit", params: { cx: layout.cx, cy: layout.cy, durationMs: 120_000 } });
    if (selected) {
      const travel = Math.max(20, (selected.radius + 10) * 2);
      applications.push({ primitive: "sweep", target: "constellation-beam", decorative: true, loopGroup: "constellation-beam", params: { x: travel, y: 0 } });
    }
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const wrap = (target: string, body: string): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}" aria-hidden="true">${body}${motion.bindings.find(binding => binding.target === target)?.children ?? ""}</g>`;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}`;
  out += frame(context, { title: "Constellation", ref: "LENS / 02", family: "signature", width, height });
  out += layout.stamp.svg + layout.range.svg + layout.basisBlock.svg;

  // Orbital field: static guides first, then the decorative rotating ring, then attached bodies.
  let guides = "";
  for (const radius of layout.rings.slice(0, 2)) {
    guides += `<circle cx="${num(layout.cx)}" cy="${num(layout.cy)}" r="${num(radius)}" fill="none" stroke="${theme.border}" stroke-width="1"/>`;
  }
  out += `<g aria-hidden="true">${guides}</g>`;
  const outerRing = layout.rings[2];
  let orbit = `<circle cx="${num(layout.cx)}" cy="${num(layout.cy)}" r="${num(outerRing)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.35" stroke-dasharray="2 8"/>`;
  const tickCount = 24;
  for (let index = 0; index < tickCount; index += 1) {
    const angle = index * Math.PI * 2 / tickCount;
    const x1 = layout.cx + Math.cos(angle) * (outerRing - 3);
    const y1 = layout.cy + Math.sin(angle) * (outerRing - 3);
    const x2 = layout.cx + Math.cos(angle) * (outerRing + 3);
    const y2 = layout.cy + Math.sin(angle) * (outerRing + 3);
    orbit += `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.28"/>`;
  }
  out += wrap("constellation-orbit", orbit);

  const numberSize = Math.max(7, d.label - 2);
  layout.nodes.forEach(position => {
    const { node, x, y, radius } = position;
    const ink = languageInk(node);
    const label = String(node.index + 1);
    let body = `<circle cx="${num(x)}" cy="${num(y)}" r="${num(radius)}" fill="${ink}" fill-opacity="0.18" stroke="${ink}" stroke-width="2"${node.alias ? ' stroke-dasharray="4 3"' : ""}/>`;
    body += `<path d="M${num(x + Math.cos(position.satelliteAngle) * radius)} ${num(y + Math.sin(position.satelliteAngle) * radius)}L${num(position.satelliteX)} ${num(position.satelliteY)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.55"/>`;
    const satelliteFill = node.momentum > 0 ? theme.chrome : node.momentum < 0 ? theme.muted : theme.background;
    body += `<circle cx="${num(position.satelliteX)}" cy="${num(position.satelliteY)}" r="2.2" fill="${satelliteFill}" stroke="${node.momentum === 0 ? theme.muted : satelliteFill}" stroke-width="1"/>`;
    body += singleLine(label, x - textWidth(label, numberSize) / 2, y + numberSize * 0.34, numberSize, theme.text);
    out += `<g>${body}</g>`;
  });
  if (selected) {
    const travel = Math.max(20, (selected.radius + 10) * 2);
    const beamX = selected.x - travel / 2;
    out += wrap("constellation-beam",
      `<path d="M${num(beamX)} ${num(selected.y - selected.radius - 9)}V${num(selected.y + selected.radius + 9)}" fill="none" stroke="${theme.chrome}" stroke-width="1.5" stroke-opacity="0.6"/>`);
    out += `<circle cx="${num(selected.x)}" cy="${num(selected.y)}" r="${num(selected.radius + 6)}" fill="none" stroke="${theme.chrome}" stroke-width="1" stroke-dasharray="3 4" aria-hidden="true"/>`;
  }

  // Ledger: the printed reading for every body, its language and alias disclosure.
  out += layout.ledgerHeading.svg;
  layout.rows.forEach(row => {
    const { node } = row;
    const ink = languageInk(node);
    const isSelected = node.index === model.selected;
    if (isSelected) {
      out += `<rect x="${num(layout.ledgerX)}" y="${num(row.top)}" width="${num(layout.ledgerWidth)}" height="${num(row.height - d.rowGap)}" rx="3" fill="${theme.surface}" stroke="${theme.border}"/>`;
    }
    out += `<circle cx="${num(layout.ledgerX + 5)}" cy="${num(row.top + d.label - 3)}" r="${num(d.label >= 10 ? 3.5 : 3)}" fill="${ink}"${node.alias ? ` fill-opacity="0.25" stroke="${ink}" stroke-dasharray="2 2"` : ""}/>`;
    out += rowsText(row.labelLines, row.labelX, row.top + d.label, d.label, d.labelLine, theme.text, false);
    out += rightRowsText(row.valueLines, row.valueX + row.valueWidth, row.top + d.value, d.value, d.valueLine, isSelected ? theme.chrome : theme.muted);
    const languageTop = row.top + Math.max(row.labelLines.length, row.valueLines.length, 1) * d.labelLine;
    out += rowsText(row.languageLines, row.languageX, languageTop + d.small, d.small, d.smallLine, theme.muted, false);
  });

  out += `<path d="M24 ${num(layout.dividerY)}H${width - 24}" fill="none" stroke="${theme.border}"/>`;
  out += layout.contextHeading.svg + layout.common.svg;
  return `${out}</svg>`;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const expired = /^EXPIRED PROJECTION · (\d+ days)\.?$/u.exec(state.reason);
  const reasonText = expired ? `PROJECTION EXPIRED · ${expired[1]}` : state.reason;
  const textWidthMax = compact ? width - 48 : Math.min(width - 48, 520);
  const heading = textBlock("CONSTELLATION UNAVAILABLE", 24, 112, textWidthMax, theme.muted, 11, 15, false, true);
  const reason = textBlock(reasonText, 24, heading.bottom + 21, textWidthMax, theme.text, 15, 19, false, true);
  const rings: readonly [number, number, number] = compact ? [28, 48, 68] : [34, 58, 84];
  let ringSvg = "";
  const sockets = compact ? 5 : 7;
  for (const [index, radius] of rings.entries()) {
    ringSvg += `<circle cx="0" cy="0" r="${radius}" fill="none" stroke="${theme.border}" stroke-dasharray="${index === 2 ? "4 5" : "1 6"}"/>`;
  }
  for (let index = 0; index < sockets; index += 1) {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / sockets;
    const radius = rings[1]! + (index % 2 === 0 ? 0 : 12);
    ringSvg += `<circle cx="${num(Math.cos(angle) * radius)}" cy="${num(Math.sin(angle) * radius)}" r="3" fill="${theme.surface}" stroke="${theme.muted}" stroke-dasharray="2 2"/>`;
  }
  const ringCx = compact ? width / 2 : width - 170;
  const ringCy = compact ? reason.bottom + 94 : 190;
  const height = compact ? Math.max(300, ringCy + rings[2] + 46) : Math.max(320, reason.bottom + 80);
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "Constellation", ref: "LENS / 02", family: "signature", width, height });
  out += `<g transform="translate(${num(ringCx)} ${num(ringCy)})" aria-hidden="true">${ringSvg}</g>`;
  out += heading.svg + reason.svg;
  return `${out}</svg>`;
}

/** Lens signature scene: repositories as numbered orbital bodies with a printed reading ledger. */
export const constellationScene: SceneDefinition<ConstellationModel> = {
  id: "constellation",
  family: "signature",
  budget: "map",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "ambient"],
  buildModel: buildConstellation,
  accessibility,
  render: renderConstellation,
  renderUnavailable,
};
