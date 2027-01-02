import { escapeXml, themes } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneLensDescription, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { frame } from "../primitives/index.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

const STATIONS = [
  { key: "proposal", label: "PROPOSAL", observed: false, angle: -Math.PI / 2 },
  { key: "review", label: "REVIEW", observed: false, angle: -Math.PI / 10 },
  { key: "revision", label: "REVISION", observed: false, angle: 3 * Math.PI / 10 },
  { key: "merge", label: "MERGE", observed: true, angle: 7 * Math.PI / 10 },
  { key: "release", label: "RELEASE", observed: false, angle: 11 * Math.PI / 10 },
] as const;
const PARTICLE_START_DEGREES = [-54, 66, 186] as const;
const PARTICLE_SEGMENTS = 24;

interface DeliveryLoopModel {
  readonly mergedSamples: number;
  readonly summaryMerged: number;
  readonly medianHours: number | null;
  readonly medianText: string;
  readonly openAtRangeEnd: number;
  readonly censored: boolean;
  readonly censoringText: string;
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
  readonly node: number; readonly status: number; readonly statusLine: number;
  readonly hero: number;
  readonly rxWide: number; readonly ryWide: number;
  readonly rxCompact: number; readonly ryCompact: number;
  readonly rowGap: number; readonly panelGap: number; readonly boxPad: number; readonly footerGap: number;
}
const DENSITY: readonly Density[] = [
  { label: 11, labelLine: 14, value: 12, valueLine: 15, meta: 11, metaLine: 15, range: 10, rangeLine: 13,
    heading: 10, headingLine: 13, common: 10, commonLine: 13, node: 17, status: 9, statusLine: 11, hero: 32,
    rxWide: 140, ryWide: 120, rxCompact: 140, ryCompact: 106, rowGap: 6, panelGap: 18, boxPad: 10, footerGap: 22 },
  { label: 10, labelLine: 12, value: 11, valueLine: 13, meta: 10, metaLine: 13, range: 9, rangeLine: 11,
    heading: 9, headingLine: 11, common: 9, commonLine: 11, node: 15, status: 8, statusLine: 10, hero: 28,
    rxWide: 124, ryWide: 108, rxCompact: 122, ryCompact: 96, rowGap: 5, panelGap: 15, boxPad: 9, footerGap: 18 },
  { label: 9, labelLine: 10, value: 10, valueLine: 11, meta: 9, metaLine: 11, range: 8, rangeLine: 10,
    heading: 8, headingLine: 10, common: 8, commonLine: 10, node: 13, status: 7, statusLine: 9, hero: 24,
    rxWide: 110, ryWide: 94, rxCompact: 104, ryCompact: 82, rowGap: 4, panelGap: 12, boxPad: 8, footerGap: 14 },
];

function num(value: number): string {
  return String(Number(value.toFixed(3)));
}
function round2(value: number): number {
  return Number(value.toFixed(2));
}
function buildDeliveryLoop({ lens }: SceneInputs): DeliveryLoopModel | SceneUnavailable {
  if (!lens || !("schemaVersion" in lens)) {
    return sceneUnavailable("A complete validated synthetic Lens projection is unavailable.");
  }
  if (!lens.delivery || typeof lens.delivery !== "object") {
    return sceneUnavailable("The delivery sample block is unavailable.");
  }
  const delivery = lens.delivery as unknown as Record<string, unknown>;
  if (typeof delivery.mergedSamples !== "number" || !Number.isInteger(delivery.mergedSamples) || delivery.mergedSamples < 1 ||
    typeof delivery.openAtRangeEnd !== "number" || !Number.isInteger(delivery.openAtRangeEnd) || delivery.openAtRangeEnd < 0 ||
    typeof delivery.censored !== "boolean") {
    return sceneUnavailable("The delivery sample block is unavailable.");
  }
  if (lens.summary.mergedPullRequests !== delivery.mergedSamples) {
    return sceneUnavailable("The delivery sample and projection summary are inconsistent.");
  }
  if (delivery.censored !== (delivery.openAtRangeEnd > 0)) {
    return sceneUnavailable("The delivery censoring state is inconsistent.");
  }
  // Canonical v1 requires a finite non-negative number and omits the block when unavailable;
  // explicit null from the older nullable draft stays distinct as NOT MEASURED.
  let medianHours: number | null;
  if (delivery.medianMergeHours === null || delivery.medianMergeHours === undefined) medianHours = null;
  else if (typeof delivery.medianMergeHours === "number" && Number.isFinite(delivery.medianMergeHours) &&
    delivery.medianMergeHours >= 0 && delivery.medianMergeHours <= 100_000) medianHours = delivery.medianMergeHours;
  else return sceneUnavailable("The median merge interval is unavailable.");
  const censored = delivery.censored;
  return {
    mergedSamples: delivery.mergedSamples,
    summaryMerged: lens.summary.mergedPullRequests,
    medianHours,
    medianText: medianHours === null ? "NOT MEASURED" : `${String(medianHours)} h`,
    openAtRangeEnd: delivery.openAtRangeEnd,
    censored,
    censoringText: censored ? "open work excluded" : "no open work at range end",
    rangeLabel: lens.rangeLabel,
    generatedAt: lens.generatedAt,
    lens: { coverage: lens.coverage, privacyNote: lens.privacyNote, freshness: lens.freshness },
  };
}

function accessibility(model: DeliveryLoopModel): { title: string; description: string } {
  const median = model.medianHours === null
    ? "NOT MEASURED"
    : `${model.medianText} (${model.medianHours} hours)`;
  return {
    title: "Delivery loop",
    description: `DERIVED SIGNATURE · delivery loop · not a productivity score. ${model.rangeLabel}. ` +
      "The five-station loop shows proposal, review, revision, merge, and release. Only the merged sample and open-at-range-end readings are observed from lens.delivery and lens.summary: " +
      `merged sample ${model.mergedSamples} merged pull requests (projection summary agrees: ${model.summaryMerged}); ` +
      `open at range end ${model.openAtRangeEnd}; median merge hours ${median}; censoring: ${model.censoringText}. ` +
      "Proposal, review, revision, and release are unobserved sockets; no per-stage or release evidence is inferred. " +
      (model.censored
        ? "Open work at range end stays incomplete and is excluded from the median. "
        : "No open work was excluded from the median. ") +
      "Flow particles around the loop are decorative and carry no reading; station readings and sockets stay fixed at frame zero. Historical projections stay still. " +
      `Projection generated ${model.generatedAt}. ${sceneLensDescription(model.lens)}`,
  };
}

/** Explicit text lengths bound font substitution; non-Latin characters keep a wider advance. */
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
function centeredRowsText(rows: readonly string[], center: number, y: number, size: number, lineHeight: number, ink: string): string {
  return `<text fill="${ink}" font-family="${MONO}" font-size="${size}">${rows.map((row, index) =>
    tspan(row, center - textWidth(row, size) / 2, y + index * lineHeight, size, false)).join("")}</text>`;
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
function ellipsePoint(cx: number, cy: number, rx: number, ry: number, angle: number): readonly [number, number] {
  return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
}
function loopPoints(cx: number, cy: number, rx: number, ry: number, startAngle: number): readonly (readonly [number, number])[] {
  const points: (readonly [number, number])[] = [];
  for (let index = 0; index < PARTICLE_SEGMENTS; index += 1) {
    const [x, y] = ellipsePoint(cx, cy, rx, ry, startAngle + index * Math.PI * 2 / PARTICLE_SEGMENTS);
    points.push([round2(x), round2(y)]);
  }
  points.push(points[0]!);
  return points;
}

function deliveryLayout(model: DeliveryLoopModel, context: RenderContext, level: number) {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const contentWidth = width - 48;
  const d = DENSITY[level]!;
  const stamp = textBlock(`DERIVED SIGNATURE · delivery loop · coverage ${model.lens.coverage.scorePercent}% · ${model.lens.privacyNote}`,
    24, 98, contentWidth, theme.chrome, d.meta, d.metaLine, false, true);
  const range = textBlock(`SYNTHETIC SHOWCASE · ${model.rangeLabel}`,
    24, stamp.bottom + 17, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const basis = textBlock("OBSERVED · merged sample · open at range end · censoring",
    24, range.bottom + 15, contentWidth, theme.muted, d.range, d.rangeLine, false, true);
  const contentTop = basis.bottom + d.panelGap;
  const rx = compact ? d.rxCompact : d.rxWide;
  const ry = compact ? d.ryCompact : d.ryWide;
  const cx = compact ? width / 2 : 24 + 212;
  const aboveExtent = d.node + 6 + d.labelLine + d.status;
  const belowExtent = d.node + d.label + 2 + d.labelLine + 3;
  const cy = contentTop + aboveExtent + ry;
  const diagramBottom = cy + Math.sin(7 * Math.PI / 10) * ry + belowExtent;
  const panelX = compact ? 24 : 468;
  const panelWidth = compact ? contentWidth : width - 24 - panelX;
  const panelTop = compact ? diagramBottom + d.panelGap : contentTop;
  const panelHeading = textBlock("OBSERVED READINGS",
    panelX, panelTop + d.heading, panelWidth, theme.muted, d.heading, d.headingLine, false, true);
  let baseline = panelHeading.bottom + d.labelLine + 4;
  const specs = [
    { label: "MERGED SAMPLE", value: String(model.mergedSamples) },
    { label: "OPEN AT RANGE END", value: String(model.openAtRangeEnd) },
    { label: "MEDIAN MERGE HOURS", value: model.medianText },
  ];
  const rows = specs.map(spec => {
    const row = { ...spec, baseline, ruleY: baseline + 5 };
    baseline += d.labelLine + d.rowGap;
    return row;
  });
  const rowsBottom = rows[rows.length - 1]!.baseline + d.labelLine - 1;
  const summary = textBlock(`PROJECTION SUMMARY · ${model.summaryMerged} merged pull requests`,
    panelX, rowsBottom + d.range + 4, panelWidth, theme.muted, d.range, d.rangeLine, false, true);
  const boxInnerWidth = panelWidth - d.boxPad * 2;
  const noticeBody = model.censored
    ? "Open work stays incomplete; it is excluded from the median."
    : "No open work was excluded from the median.";
  const noticeTitleLines = wrapLines(`CENSORING · ${model.censoringText}`, boxInnerWidth, d.label, false, true);
  const noticeBodyLines = wrapLines(noticeBody, boxInnerWidth, d.range, false, true);
  const boxTop = summary.bottom + d.panelGap;
  const titleBaseline = boxTop + d.boxPad + d.label;
  const boxTitle = textBlock(`CENSORING · ${model.censoringText}`,
    panelX + d.boxPad, titleBaseline, boxInnerWidth, theme.text, d.label, d.labelLine, false, true);
  const bodyBaseline = titleBaseline + Math.max(0, noticeTitleLines.length - 1) * d.labelLine + 3 + d.range;
  const boxBody = textBlock(noticeBody,
    panelX + d.boxPad, bodyBaseline, boxInnerWidth, theme.muted, d.range, d.rangeLine, false, true);
  const boxBottom = bodyBaseline + Math.max(0, noticeBodyLines.length - 1) * d.rangeLine + 4 + d.boxPad;
  const boxHeight = boxBottom - boxTop;
  const unobservedHeading = textBlock("UNOBSERVED SOCKETS",
    panelX, boxBottom + d.panelGap + d.heading, panelWidth, theme.muted, d.heading, d.headingLine, false, true);
  const unobservedList = textBlock("1 proposal · 2 review · 3 revision · 5 release",
    panelX, unobservedHeading.bottom + d.label + 6, panelWidth, theme.text, d.label, d.labelLine, false, true);
  const unobservedNote = textBlock("No per-stage or release evidence is inferred.",
    panelX, unobservedList.bottom + d.range + 5, panelWidth, theme.muted, d.range, d.rangeLine, false, true);
  const panelBottom = unobservedNote.bottom;
  const bodyBottom = Math.max(diagramBottom, panelBottom);
  const dividerY = bodyBottom + d.footerGap;
  const contextHeading = textBlock(`${model.lens.freshness.status === "fresh" ? "" : "LAST "}DERIVED COVERAGE · PRIVACY · PROJECTION`,
    24, dividerY + 18, contentWidth, theme.muted, d.heading, d.headingLine, false, true);
  const common = textBlock(sceneLensDescription(model.lens),
    24, contextHeading.bottom + d.common + 7, contentWidth, theme.muted, d.common, d.commonLine, false, true);
  const height = Math.max(compact ? 500 : 560, Math.ceil(common.bottom + 38));
  return {
    width, height, compact, d, theme, stamp, range, basis, contentTop, rx, ry, cx, cy, diagramBottom,
    panelX, panelWidth, panelTop, panelHeading, rows, summary, boxTop, boxHeight, boxTitle, boxBody,
    unobservedHeading, unobservedList, unobservedNote, panelBottom, dividerY, contextHeading, common,
  };
}

function renderDeliveryLoop(model: DeliveryLoopModel, context: RenderContext): string {
  const fresh = model.lens.freshness.status === "fresh";
  const a = accessibility(model);
  let layout = deliveryLayout(model, context, 0);
  for (let level = 1; level < DENSITY.length && layout.height > 1_000; level += 1) {
    layout = deliveryLayout(model, context, level);
  }
  const { width, height, d, theme, rx, ry, cx, cy } = layout;
  const active = fresh ? theme.chrome : theme.muted;
  const startAngles = PARTICLE_START_DEGREES.map(degrees => degrees * Math.PI / 180);
  const particlePaths = startAngles.map(angle => loopPoints(cx, cy, rx, ry, angle));
  const applications: MotionApplication[] = [];
  if (fresh && context.motion === "ambient") {
    particlePaths.forEach((points, index) => {
      // animateMotion path coordinates translate the element, so keep the base circle
      // at its first loop point and express the path as deltas from that point.
      const [originX, originY] = points[0]!;
      applications.push({
        primitive: "flow", target: `particle${index}`, decorative: true, loopGroup: "delivery-flow",
        params: { points: points.map(([x, y]) => [round2(x - originX), round2(y - originY)] as const), delayMs: index * 2_800 },
      });
    });
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const wrap = (target: string, body: string): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}" aria-hidden="true">${body}${motion.bindings.find(binding => binding.target === target)?.children ?? ""}</g>`;

  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}`;
  out += frame(context, { title: "Delivery loop", ref: "LENS / 04", family: "signature", width, height });
  out += layout.stamp.svg + layout.range.svg + layout.basis.svg;

  // Static racetrack: two rails with a dashed centre line; decorative particles ride the centre.
  out += `<g>` +
    `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="none" stroke="${theme.border}" stroke-width="10"/>` +
    `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="none" stroke="${theme.background}" stroke-width="6"/>` +
    `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(rx)}" ry="${num(ry)}" fill="none" stroke="${theme.muted}" stroke-width="1" stroke-dasharray="2 7" stroke-opacity="0.6"/>` +
    `</g>`;
  particlePaths.forEach((points, index) => {
    const [px, py] = points[0]!;
    out += wrap(`particle${index}`, `<circle cx="${num(px)}" cy="${num(py)}" r="${layout.compact ? 2.8 : 3.2}" fill="${active}" stroke="${theme.background}" stroke-width="1"/>`);
  });

  STATIONS.forEach((station, index) => {
    const [x, y] = ellipsePoint(cx, cy, rx, ry, station.angle);
    const ink = station.observed ? active : theme.muted;
    if (station.observed) {
      out += `<circle cx="${num(x)}" cy="${num(y)}" r="${num(d.node + 5)}" fill="none" stroke="${active}" stroke-opacity="0.35"/>`;
    }
    out += station.observed
      ? `<circle cx="${num(x)}" cy="${num(y)}" r="${num(d.node)}" fill="${active}" stroke="${active}" stroke-width="1.5"/>`
      : `<circle cx="${num(x)}" cy="${num(y)}" r="${num(d.node)}" fill="${theme.background}" stroke="${theme.muted}" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    out += centeredRowsText([String(index + 1)], x, y + d.label * 0.36, d.label, d.labelLine, station.observed ? theme.background : theme.muted);
    const above = Math.sin(station.angle) < 0;
    const stageY = above ? y - d.node - 6 : y + d.node + d.label + 2;
    const statusY = above ? stageY - d.labelLine : stageY + d.labelLine;
    // The side stations stand where the track climbs, so their words get a plate to stand on.
    const status = station.observed ? "OBSERVED" : "UNOBSERVED";
    const plate = Math.max(textWidth(station.label, d.label), textWidth(status, d.status)) + 6;
    const plateTop = Math.min(stageY - d.label, statusY - d.status), plateBottom = Math.max(stageY, statusY) + 3;
    if (above) out += `<rect x="${num(x - plate / 2)}" y="${num(plateTop)}" width="${num(plate)}" height="${num(plateBottom - plateTop)}" fill="${theme.background}"/>`;
    out += centeredRowsText([station.label], x, stageY, d.label, d.labelLine, station.observed ? theme.text : theme.muted);
    out += centeredRowsText([status], x, statusY, d.status, d.statusLine, ink);
  });

  // Centre readout repeats the three observed readings; every socket label remains outside the track.
  const heroBase = cy + d.hero * 0.08;
  const headingY = heroBase - d.hero * 1.15;
  const medianY = heroBase + d.labelLine * 1.55;
  const separatorY = medianY + d.labelLine * 0.7;
  const openY = separatorY + d.labelLine * 1.25;
  const censorY = openY + d.labelLine * 1.05;
  out += `<g>` +
    centeredRowsText(["MERGED SAMPLE"], cx, headingY, d.heading, d.headingLine, theme.muted) +
    centeredRowsText([String(model.mergedSamples)], cx, heroBase, d.hero, d.labelLine, active) +
    centeredRowsText([`median ${model.medianText}`], cx, medianY, d.label, d.labelLine, theme.text) +
    `<path d="M${num(cx - 42)} ${num(separatorY)}H${num(cx + 42)}" fill="none" stroke="${theme.border}"/>` +
    centeredRowsText([`OPEN AT RANGE END · ${model.openAtRangeEnd}`], cx, openY, d.label, d.labelLine, theme.text) +
    centeredRowsText([model.censoringText], cx, censorY, d.status, d.statusLine, theme.muted) +
    `</g>`;

  // Panel: observed rows, censoring notice, unobserved sockets.
  out += layout.panelHeading.svg;
  layout.rows.forEach(row => {
    out += rowsText([row.label], layout.panelX, row.baseline, d.label, d.labelLine, theme.muted, false);
    out += rightRowsText([row.value], layout.panelX + layout.panelWidth, row.baseline, d.value, d.valueLine, theme.text);
    out += `<path d="M${num(layout.panelX)} ${num(row.ruleY)}H${num(layout.panelX + layout.panelWidth)}" fill="none" stroke="${theme.border}"/>`;
  });
  out += layout.summary.svg;
  out += `<rect x="${num(layout.panelX)}" y="${num(layout.boxTop)}" width="${num(layout.panelWidth)}" height="${num(layout.boxHeight)}" rx="2" fill="none" stroke="${theme.border}" stroke-dasharray="4 3"/>`;
  out += layout.boxTitle.svg + layout.boxBody.svg;
  out += layout.unobservedHeading.svg + layout.unobservedList.svg + layout.unobservedNote.svg;

  out += `<path d="M24 ${num(layout.dividerY)}H${width - 24}" fill="none" stroke="${theme.border}"/>`;
  out += layout.contextHeading.svg + layout.common.svg;
  return `${out}</svg>`;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 860;
  const textWidthMax = compact ? width - 48 : Math.min(width - 48, 480);
  const heading = textBlock("DELIVERY LOOP UNAVAILABLE", 24, 112, textWidthMax, theme.muted, 11, 15, false, true);
  const reason = textBlock(state.reason, 24, heading.bottom + 21, textWidthMax, theme.text, 15, 19, false, true);
  const rx = compact ? 118 : 84, ry = compact ? 42 : 64;
  const cx = compact ? width / 2 : width - 180;
  const cy = compact ? reason.bottom + 86 : 184;
  let unlit = `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="${theme.border}" stroke-width="8" stroke-opacity="0.5"/>` +
    `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="${theme.muted}" stroke-width="1" stroke-dasharray="2 6" stroke-opacity="0.5"/>`;
  for (const station of STATIONS) {
    const [x, y] = ellipsePoint(0, 0, rx, ry, station.angle);
    unlit += `<circle cx="${num(x)}" cy="${num(y)}" r="${compact ? 10 : 12}" fill="none" stroke="${theme.muted}" stroke-width="1.2" stroke-dasharray="2 3" stroke-opacity="0.6"/>`;
  }
  const height = compact ? Math.max(300, cy + ry + 46) : Math.max(320, reason.bottom + 80);
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "Delivery loop", ref: "LENS / 04", family: "signature", width, height });
  out += `<g transform="translate(${num(cx)} ${num(cy)})" aria-hidden="true">${unlit}</g>`;
  out += heading.svg + reason.svg;
  return `${out}</svg>`;
}

/** Lens signature scene: the five-station delivery loop with only the merge sample observed. */
export const deliveryLoopScene: SceneDefinition<DeliveryLoopModel> = {
  id: "delivery-loop",
  family: "signature",
  budget: "map",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "ambient"],
  buildModel: buildDeliveryLoop,
  accessibility,
  render: renderDeliveryLoop,
  renderUnavailable,
};
