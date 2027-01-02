import { isRecord } from "@commit-atlas/github";
import type { PortfolioSnapshot } from "@commit-atlas/github";
import { escapeXml, themes } from "../index.js";
import type { SvgTheme } from "../index.js";
import { compileSceneMotion, sceneClassName, sceneElementId, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneUnavailable } from "../scene.js";
import type { MotionApplication } from "../motion/types.js";
import { frame } from "../primitives/index.js";
import { coordinate } from "../primitives/common.js";
import { seededRandom, stableHash } from "../seed.js";
import { estimateTextWidth, fitNameLines } from "../text-fit.js";
import { sceneSafeText } from "../scene-svg.js";
import { sceneTextBlock } from "../scene-text.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const STALE_MS = 72 * 3_600_000;
const MAX_FORWARD_SKEW_MS = 60_000;
const SOURCES = ["github-rest", "github-graphql", "github-profile-html", "synthetic-demo"] as const;
const CI_STATES = ["passing", "failing", "pending", "stale", "unconfigured", "unavailable"] as const;
const REPOSITORY = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.\.?$)[a-z\d._-]{1,100}$/iu;
const GROUND_Y = 326;
const HEIGHT = 460;
type CiState = typeof CI_STATES[number];

interface DayPoint { readonly date: string; readonly count: number }
interface District {
  readonly name: string;
  readonly repo: string;
  readonly ci: CiState;
  readonly release: boolean;
}
interface CityModel {
  readonly generatedAtDate: string;
  readonly source: string;
  readonly synthetic: boolean;
  readonly partial: boolean;
  readonly projectsUnavailable: boolean;
  readonly contributionsUnavailable: boolean;
  readonly days: readonly DayPoint[];
  readonly districts: readonly District[];
}
interface Observation { readonly time: number; readonly source: string; readonly mode: "live" | "demo" | "partial"; readonly synthetic: boolean }
interface BuildingLayout {
  readonly index: number;
  readonly district: District | null;
  readonly x: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly beaconX: number;
  readonly beaconY: number;
  readonly roofVariant: number;
  readonly seam: number;
  readonly band: number;
  readonly wingLeft: number;
  readonly wingTop: number;
  readonly wingWidth: number;
  readonly wingHeight: number;
  readonly windows: readonly FacadeWindow[];
}
interface FacadeWindow { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly lit: boolean; readonly band: 0 | 1 }

function utcDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
function instant(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u.test(value)) return null;
  const normalized = value.includes(".") ? value.replace(/\.(\d+)Z$/u, (_, digits: string) => `.${digits.padEnd(3, "0")}Z`) : value.replace(/Z$/u, ".000Z");
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === normalized ? time : null;
}
function observation(value: unknown): Observation | null {
  if (!isRecord(value)) return null;
  const time = instant(value.generatedAt);
  if (time === null || typeof value.source !== "string" || !(SOURCES as readonly string[]).includes(value.source)) return null;
  if (value.mode !== "live" && value.mode !== "demo" && value.mode !== "partial") return null;
  if ((value.mode === "demo") !== (value.source === "synthetic-demo")) return null;
  return { time, source: value.source, mode: value.mode, synthetic: value.source === "synthetic-demo" };
}
function boundedName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 400) return null;
  const clean = sceneSafeText(value).replace(/\s+/gu, " ").trim();
  const points = [...clean];
  return points.length > 0 && points.length <= 100 ? clean : null;
}
function boundedToken(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 400) return null;
  let points = 0;
  for (const character of value) {
    if (++points > 160 || /[\s\p{Cc}\p{Cs}]/u.test(character)) return null;
  }
  return value;
}
function readDays(value: unknown): DayPoint[] | null {
  if (!Array.isArray(value)) return null;
  const days: DayPoint[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.date !== "string" || !utcDay(entry.date) || seen.has(entry.date)) return null;
    if (typeof entry.count !== "number" || !Number.isSafeInteger(entry.count) || entry.count < 0 || entry.count > 100_000) return null;
    seen.add(entry.date);
    days.push({ date: entry.date, count: entry.count });
  }
  days.sort((left, right) => left.date < right.date ? -1 : left.date > right.date ? 1 : 0);
  return days;
}
function readCi(project: Record<string, unknown>, asOf: number): CiState {
  const ci = isRecord(project.ci) ? project.ci : null;
  if (!ci || typeof ci.state !== "string" || !(CI_STATES as readonly string[]).includes(ci.state)) return "unavailable";
  const state = ci.state as CiState;
  if (state === "stale" || state === "unconfigured" || state === "unavailable") return state;
  const checked = instant(ci.checkedAt);
  if (checked === null || checked > asOf) return "unavailable";
  if (asOf - checked > STALE_MS) return "stale";
  return state;
}
function readRelease(project: Record<string, unknown>, boardTime: number): boolean {
  if (project.releaseState !== "published" || !isRecord(project.release)) return false;
  const published = instant(project.release.publishedAt);
  const tag = boundedToken(project.release.tag);
  return published !== null && published <= boardTime && tag !== null;
}
function readDistricts(snapshot: PortfolioSnapshot, root: Observation): { districts: District[]; unavailable: boolean; partial: boolean } {
  const unavailable = { districts: [] as District[], unavailable: true, partial: false };
  const board = snapshot?.projects;
  if (!isRecord(board)) return unavailable;
  const obs = observation(board.freshness);
  if (!obs || obs.synthetic !== root.synthetic || root.time - obs.time > STALE_MS || obs.time - root.time > MAX_FORWARD_SKEW_MS) return unavailable;
  if (!Array.isArray(board.projects) || board.projects.length > 6) return unavailable;
  const asOf = Math.max(root.time, obs.time);
  const districts: District[] = [];
  const seen = new Set<string>();
  for (const row of board.projects) {
    if (!isRecord(row) || typeof row.repo !== "string" || row.repo.length > 140 || !REPOSITORY.test(row.repo)) return unavailable;
    const repo = row.repo.toLowerCase();
    if (seen.has(repo)) return unavailable;
    seen.add(repo);
    const name = boundedName(row.name);
    if (!name) return unavailable;
    districts.push({ name, repo: row.repo, ci: readCi(row, asOf), release: readRelease(row, obs.time) });
  }
  return { districts, unavailable: false, partial: obs.mode === "partial" || root.mode === "partial" };
}
function buildCity(snapshot: PortfolioSnapshot): CityModel | SceneUnavailable {
  const root = observation(snapshot?.freshness);
  if (!root) return sceneUnavailable("Current snapshot is unavailable.");
  const projects = readDistricts(snapshot, root);
  let days: DayPoint[] = [];
  let contributionsUnavailable = true;
  let contributionsPartial = false;
  const contribution = snapshot?.contributions;
  if (isRecord(contribution)) {
    const obs = observation(contribution.freshness);
    if (obs && obs.synthetic === root.synthetic && root.time - obs.time <= STALE_MS && obs.time - root.time <= MAX_FORWARD_SKEW_MS) {
      const read = readDays(contribution.days);
      if (read !== null && read.length > 0) {
        days = read;
        contributionsUnavailable = false;
        contributionsPartial = obs.mode === "partial" || root.mode === "partial";
      }
    }
  }
  const hasProjects = !projects.unavailable && projects.districts.length > 0;
  if (!hasProjects && contributionsUnavailable) return sceneUnavailable("No projects and no contribution days are available.");
  return {
    generatedAtDate: new Date(root.time).toISOString().slice(0, 10),
    source: root.source,
    synthetic: root.synthetic,
    partial: root.mode === "partial" || projects.partial || contributionsPartial,
    projectsUnavailable: projects.unavailable,
    contributionsUnavailable,
    days,
    districts: projects.districts,
  };
}
function accessibility(model: CityModel): { title: string; description: string } {
  const names = model.districts.map(district => district.name).join(", ");
  const projectClause = model.projectsUnavailable
    ? "Configured project districts are unavailable."
    : model.districts.length > 0
      ? `Configured projects form districts: ${names}.`
      : "No project districts are configured; contribution windows sit on a public terrace.";
  const windowClause = model.contributionsUnavailable
    ? "Contribution-day windows are unavailable."
    : "Contribution days are windows; active days are lit and inactive days are dark, with no intensity or count encoded.";
  return {
    title: "Contribution city",
    description: `SCENE seeded from the ${model.generatedAtDate} snapshot. ${model.synthetic ? "Synthetic demo." : "Public GitHub evidence."} Source ${model.source}. ` +
      `${model.partial ? "Partial snapshot. " : ""}${projectClause} ${windowClause} ` +
      "Building heights, skyline placement and facade detail come from the snapshot seed and never encode size, importance, or effort. " +
      "Each project building carries a beacon; a published release adds a halo ring. The beacon shape and printed word carry CI state: " +
      "a disc is passing, a diamond is failing, a half-disc is pending, a frozen clock is stale, a dashed socket is unconfigured, and an unlit plate is unavailable. " +
      "Only pending beacons pulse; failing beacons use the acquisition-failure motion; unavailable beacons stay unlit and steady. " +
      "Window-glow stagger is decorative. Cinematic adds decorative parallax drift between the far depth silhouette and the district layer. " +
      "No count, rate, ranking, or per-repository statistic is printed.",
  };
}
function text(x: number, y: number, value: string, ink: string, size: number, anchor = "start"): string {
  return `<text x="${coordinate(x)}" y="${coordinate(y)}" fill="${ink}" font-family="${MONO}" font-size="${size}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${escapeXml(value)}</text>`;
}
function ciWord(state: CiState): string {
  return state.toUpperCase();
}
function ciInk(state: CiState, theme: SvgTheme): string {
  if (state === "passing") return theme.positive;
  if (state === "failing") return theme.negative;
  if (state === "pending") return theme.warning;
  return theme.muted;
}
function beaconShape(state: CiState, theme: SvgTheme, x: number, y: number): string {
  if (state === "passing") {
    return `<circle cx="${coordinate(x)}" cy="${coordinate(y)}" r="5.5" fill="${theme.positive}"/>` +
      `<path d="M${coordinate(x - 2.4)} ${coordinate(y)}l1.7 1.7 3.3-3.4" fill="none" stroke="${theme.background}" stroke-width="1.3"/>`;
  }
  if (state === "failing") {
    return `<path d="M${coordinate(x)} ${coordinate(y - 6)}l6 6-6 6-6-6Z" fill="${theme.negative}"/>` +
      `<path d="M${coordinate(x - 2)} ${coordinate(y - 2)}l4 4m0-4-4 4" stroke="${theme.background}" stroke-width="1.2"/>`;
  }
  if (state === "pending") {
    return `<circle cx="${coordinate(x)}" cy="${coordinate(y)}" r="5.5" fill="none" stroke="${theme.warning}"/>` +
      `<path d="M${coordinate(x)} ${coordinate(y - 5.5)}a5.5 5.5 0 0 1 0 11Z" fill="${theme.warning}"/>`;
  }
  if (state === "stale") {
    return `<circle cx="${coordinate(x)}" cy="${coordinate(y)}" r="5.5" fill="none" stroke="${theme.muted}" stroke-dasharray="2 2"/>` +
      `<path d="M${coordinate(x)} ${coordinate(y - 3.5)}v3.5h3" fill="none" stroke="${theme.muted}"/>`;
  }
  if (state === "unconfigured") {
    return `<rect x="${coordinate(x - 5.5)}" y="${coordinate(y - 5.5)}" width="11" height="11" fill="none" stroke="${theme.muted}" stroke-dasharray="3 2"/>`;
  }
  return `<path d="M${coordinate(x - 6)} ${coordinate(y - 2.5)}l12-1v6l-12 1Z" fill="${theme.socket}" stroke="${theme.muted}"/>` +
    `<path d="M${coordinate(x - 3)} ${coordinate(y)}h6" stroke="${theme.muted}"/>`;
}
function placeWindows(building: Omit<BuildingLayout, "windows">, assigned: readonly DayPoint[]): FacadeWindow[] {
  if (assigned.length === 0) return [];
  const padX = Math.max(4, building.width * 0.13);
  const padTop = 12;
  const padBottom = 8;
  const availableWidth = Math.max(4, building.width - padX * 2);
  const availableHeight = Math.max(6, building.height - padTop - padBottom);
  const count = assigned.length;
  const ratio = availableWidth / availableHeight;
  const columns = Math.max(1, Math.min(count, Math.ceil(Math.sqrt(count * ratio * 1.15))));
  const rows = Math.ceil(count / columns);
  const stepX = Math.min(availableWidth / columns, 12);
  const stepY = Math.min(availableHeight / rows, 14);
  const winW = Math.min(Math.max(stepX * 0.55, 0.8), 7);
  const winH = Math.min(Math.max(stepY * 0.55, 0.8), 8);
  const gridWidth = stepX * columns;
  const gridHeight = stepY * rows;
  const gridLeft = building.x + building.width / 2 - gridWidth / 2;
  const gridTop = building.top + padTop + Math.max(0, availableHeight - gridHeight) * 0.35;
  return assigned.map((day, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      x: gridLeft + column * stepX + (stepX - winW) / 2,
      y: gridTop + row * stepY + (stepY - winH) / 2,
      width: winW,
      height: winH,
      lit: day.count > 0,
      band: (row < rows / 2 ? 0 : 1) as 0 | 1,
    };
  });
}
function layoutCity(model: CityModel, width: number, seed: string): BuildingLayout[] {
  const random = seededRandom(seed);
  const left = 24;
  const right = width - 24;
  const count = model.districts.length > 0 ? model.districts.length : 1;
  const slot = (right - left) / count;
  const days = model.days;
  const assignments: DayPoint[][] = Array.from({ length: count }, () => []);
  for (let index = 0; index < days.length; index += 1) assignments[index % count]!.push(days[index]!);
  const buildings: BuildingLayout[] = [];
  for (let index = 0; index < count; index += 1) {
    const district = model.districts[index] ?? null;
    const widthFactor = random();
    const heightFactor = random();
    const jitter = random();
    const roofVariant = Math.floor(random() * 3);
    const seam = random();
    const band = random();
    const wingSide = random();
    const wingScale = random();
    let buildingWidth: number;
    let buildingHeight: number;
    let centerX: number;
    const slotLeft = left + index * slot;
    const slotRight = slotLeft + slot;
    if (district) {
      buildingWidth = Math.min(132, Math.max(18, slot * (0.42 + widthFactor * 0.22)));
      buildingHeight = 70 + heightFactor * 112;
      centerX = Math.min(slotLeft + slot - buildingWidth / 2 - 3, Math.max(slotLeft + buildingWidth / 2 + 3,
        slotLeft + slot / 2 + (jitter - 0.5) * slot * 0.22));
    } else {
      buildingWidth = Math.min(260, Math.max(120, (right - left) * (0.34 + widthFactor * 0.12)));
      buildingHeight = 106 + heightFactor * 52;
      centerX = (left + right) / 2 + (jitter - 0.5) * 40;
    }
    const top = GROUND_Y - buildingHeight;
    const x = centerX - buildingWidth / 2;
    const wingWidth = Math.min(18, Math.max(7, buildingWidth * 0.2));
    const wingHeight = buildingHeight * (0.26 + wingScale * 0.22);
    const preferredWing = wingSide < 0.5 ? x - wingWidth + 2 : x + buildingWidth - 2;
    const wingLeft = Math.min(
      (district ? slotRight : right - 24) - wingWidth - 3,
      Math.max((district ? slotLeft : left + 24) + 3, preferredWing),
    );
    const base = {
      index, district, x, top, width: buildingWidth, height: buildingHeight,
      centerX, beaconX: centerX, beaconY: top - 21, roofVariant, seam, band,
      wingLeft, wingTop: GROUND_Y - wingHeight, wingWidth, wingHeight,
    };
    buildings.push({ ...base, windows: placeWindows(base, assignments[index] ?? []) });
  }
  return buildings;
}
function depthLayer(seed: string, width: number, theme: SvgTheme): string {
  const random = seededRandom(stableHash(`${seed}:depth`));
  let shapes = "";
  for (let index = 0; index < 18; index += 1) {
    const x = 30 + random() * (width - 60);
    const y = 100 + random() * 120;
    const radius = 0.5 + random() * 0.8;
    shapes += `<circle cx="${coordinate(x)}" cy="${coordinate(y)}" r="${coordinate(radius)}" fill="${theme.muted}" opacity="${coordinate(0.14 + random() * 0.16)}"/>`;
  }
  // The far skyline and the glow stay inside the sky panel, 20 from either edge.
  let x = 22;
  while (x < width - 28) {
    const w = 16 + random() * 26;
    const h = 20 + random() * 66;
    const y = GROUND_Y - h;
    shapes += `<rect x="${coordinate(x)}" y="${coordinate(y)}" width="${coordinate(Math.min(w, width - x - 22))}" height="${coordinate(h)}" fill="${theme.border}" opacity="0.46"/>`;
    x += w + 2 + random() * 7;
  }
  return shapes;
}
/** City light stands on the ground line. A whole ellipse would also light the labels under it. */
function glow(width: number, rx: number, ry: number): string {
  return `M${coordinate(width / 2 - rx)} ${GROUND_Y}A${coordinate(rx)} ${ry} 0 0 1 ${coordinate(width / 2 + rx)} ${GROUND_Y}Z`;
}
function buildingMarkup(building: BuildingLayout, theme: SvgTheme): string {
  const { x, top, width, height } = building;
  const right = x + width;
  let out = `<ellipse cx="${coordinate(building.centerX)}" cy="${coordinate(GROUND_Y - 4)}" rx="${coordinate(width * 0.75)}" ry="9" fill="${theme.warning}" opacity="0.06"/>`;
  out += `<rect x="${coordinate(x - 5)}" y="${coordinate(GROUND_Y - 2)}" width="${coordinate(width + 10)}" height="4" fill="${theme.border}"/>`;
  out += `<rect x="${coordinate(building.wingLeft)}" y="${coordinate(building.wingTop)}" width="${coordinate(building.wingWidth)}" height="${coordinate(building.wingHeight)}" fill="${theme.surface}" stroke="${theme.border}"/>`;
  out += `<path d="M${coordinate(building.wingLeft)} ${coordinate(building.wingTop + 2.5)}H${coordinate(building.wingLeft + building.wingWidth)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.28"/>`;
  out += `<rect x="${coordinate(x)}" y="${coordinate(top)}" width="${coordinate(width)}" height="${coordinate(height)}" fill="${theme.surface}" stroke="${theme.border}"/>`;
  if (building.roofVariant === 0) {
    out += `<rect x="${coordinate(x + width * 0.18)}" y="${coordinate(top - 5)}" width="${coordinate(width * 0.34)}" height="5" fill="${theme.surface}" stroke="${theme.border}"/>`;
  } else if (building.roofVariant === 1) {
    out += `<path d="M${coordinate(x)} ${coordinate(top)}h${coordinate(width * 0.2)}v-4h${coordinate(width * 0.26)}v4h${coordinate(width * 0.2)}v-3h${coordinate(width * 0.18)}v3h${coordinate(width * 0.16)}Z" fill="${theme.surface}" stroke="${theme.border}"/>`;
  } else {
    out += `<path d="M${coordinate(x)} ${coordinate(top)}L${coordinate(x + width * 0.2)} ${coordinate(top - 7)}H${coordinate(right - width * 0.2)}L${coordinate(right)} ${coordinate(top)}Z" fill="${theme.surface}" stroke="${theme.border}"/>`;
  }
  out += `<path d="M${coordinate(x)} ${coordinate(top + 3)}H${coordinate(right)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.4"/>`;
  const seamA = x + width * (0.22 + building.seam * 0.14);
  const seamB = right - width * (0.2 + building.band * 0.14);
  const floorA = top + height * 0.34;
  const floorB = top + height * 0.66;
  out += `<path d="M${coordinate(seamA)} ${coordinate(top + 6)}V${coordinate(GROUND_Y - 4)}M${coordinate(seamB)} ${coordinate(top + 6)}V${coordinate(GROUND_Y - 4)}M${coordinate(x + 4)} ${coordinate(floorA)}H${coordinate(right - 4)}M${coordinate(x + 4)} ${coordinate(floorB)}H${coordinate(right - 4)}" fill="none" stroke="${theme.border}" stroke-opacity="0.52"/>`;
  return out;
}

function renderCity(model: CityModel, context: RenderContext, a: { title: string; description: string }): string {
  const theme = themes[context.theme];
  const width = context.layout === "compact" ? 480 : 720;
  const buildings = layoutCity(model, width, context.seed);
  const districtBuildings = buildings.filter(building => building.district !== null);
  const hasLit = (building: BuildingLayout, band: 0 | 1): boolean => building.windows.some(window => window.lit && window.band === band);
  const applications: MotionApplication[] = [];
  if (context.motion === "subtle") {
    buildings.forEach((building, index) => {
      applications.push({ primitive: "stagger", target: `district${index}`, decorative: true, params: { y: 4, index, staggerMs: 14 } });
    });
  }
  if (context.motion === "ambient" || context.motion === "cinematic") {
    buildings.forEach((building, index) => {
      if (hasLit(building, 0)) {
        applications.push({ primitive: "twinkle", target: `windows${index}a`, decorative: true, loopGroup: "city-windows",
          params: { minOpacity: 0.35, durationMs: 7000, delayMs: index * 240 } });
      }
      if (hasLit(building, 1)) {
        applications.push({ primitive: "twinkle", target: `windows${index}b`, decorative: true, loopGroup: "city-windows",
          params: { minOpacity: 0.35, durationMs: 7000, delayMs: index * 240 + 840 } });
      }
    });
    districtBuildings.forEach((building) => {
      if (!building.district) return;
      if (building.district.ci === "pending") {
        applications.push({ primitive: "pulse", target: `beacon${building.index}`, decorative: true, loopGroup: "city-pending",
          params: { state: "pending", minOpacity: 0.45 } });
      } else if (building.district.ci === "failing") {
        applications.push({ primitive: "acquisitionFailure", target: `beacon${building.index}`, decorative: true,
          params: { cx: building.beaconX, cy: building.beaconY } });
      }
    });
    if (context.motion === "cinematic") {
      applications.push({ primitive: "parallax", target: "depth-far", decorative: true, loopGroup: "city-parallax",
        params: { x: 14, y: 0, durationMs: 16000 } });
      applications.push({ primitive: "parallax", target: "depth-near", decorative: true, loopGroup: "city-parallax",
        params: { x: -7, y: 0, durationMs: 16000 } });
    }
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const binding = (target: string) => motion.bindings.find(item => item.target === target);
  const wrap = (target: string, body: string, ariaHidden = false): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}"${ariaHidden ? ' aria-hidden="true"' : ""}>${body}${binding(target)?.children ?? ""}</g>`;

  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${HEIGHT}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}`;
  out += frame(context, { title: "Contribution city", ref: "CITY / SKYLINE", family: "scene", width, height: HEIGHT });
  out += text(24, 100, `${model.synthetic ? "SYNTHETIC SNAPSHOT" : "PUBLIC SNAPSHOT"} · SOURCE ${model.source.toUpperCase()}${model.partial ? " · PARTIAL" : ""}`, theme.muted, 10);
  out += `<rect x="20" y="84" width="${width - 40}" height="${HEIGHT - 140}" fill="${theme.chrome}" opacity="0.035"/>`;
  out += `<rect x="20" y="${GROUND_Y - 120}" width="${width - 40}" height="122" fill="${theme.warning}" opacity="0.045"/>`;
  out += `<path d="${glow(width, (width - 84) / 2, 104)}" fill="${theme.warning}" opacity="0.035"/>`;
  out += `<path d="${glow(width, width * 0.29, 78)}" fill="${theme.warning}" opacity="0.04"/>`;
  out += `<path d="${glow(width, width * 0.16, 54)}" fill="${theme.warning}" opacity="0.045"/>`;
  out += wrap("depth-far", depthLayer(context.seed, width, theme), true);
  out += `<line x1="16" y1="${GROUND_Y}" x2="${width - 16}" y2="${GROUND_Y}" stroke="${theme.border}"/>`;
  out += `<path d="M20 ${GROUND_Y + 4}H${width - 20}" stroke="${theme.border}" stroke-opacity="0.35" stroke-dasharray="10 8"/>`;

  let near = "";
  for (const building of buildings) {
    let inner = buildingMarkup(building, theme);
    const dark = building.windows.filter(window => !window.lit);
    for (const window of dark) {
      inner += `<rect x="${coordinate(window.x)}" y="${coordinate(window.y)}" width="${coordinate(window.width)}" height="${coordinate(window.height)}" fill="${theme.track}"/>`;
    }
    for (const band of [0, 1] as const) {
      if (building.windows.length === 0) continue;
      const lit = building.windows.filter(window => window.lit && window.band === band);
      let rects = "";
      for (const window of lit) {
        rects += `<rect x="${coordinate(window.x)}" y="${coordinate(window.y)}" width="${coordinate(window.width)}" height="${coordinate(window.height)}" fill="${theme.warning}"/>`;
      }
      inner += wrap(`windows${building.index}${band === 0 ? "a" : "b"}`, rects, true);
    }
    if (building.district) {
      inner += `<line x1="${coordinate(building.beaconX)}" y1="${coordinate(building.top - 4)}" x2="${coordinate(building.beaconX)}" y2="${coordinate(building.beaconY + 7)}" stroke="${theme.muted}" stroke-opacity="0.7"/>`;
      if (building.district.release) {
        inner += `<circle cx="${coordinate(building.beaconX)}" cy="${coordinate(building.beaconY)}" r="9.5" fill="none" stroke="${theme.chrome}" stroke-opacity="0.55" stroke-dasharray="2 2"/>` +
          `<path d="M${coordinate(building.beaconX)} ${coordinate(building.beaconY - 14)}l3 4-3 4-3-4Z" fill="none" stroke="${theme.chrome}" stroke-opacity="0.8"/>`;
      }
      inner += wrap(`beacon${building.index}`, beaconShape(building.district.ci, theme, building.beaconX, building.beaconY));
    }
    near += wrap(`district${building.index}`, inner);
  }
  out += wrap("depth-near", near);
  const slot = (width - 48) / buildings.length;
  const names = buildings.map(building => building.district ? fitNameLines(building.district.name, slot - 6, { size: 10, mono: true }) : []);
  const ciLine = GROUND_Y + (names.some(lines => lines.length > 1) ? 52 : 40);
  for (const building of buildings) {
    if (!building.district) continue;
    // Buildings stand off centre in their plots; a wide name leans back into its own plot.
    const plot = 24 + building.index * slot;
    names[building.index]!.forEach((line, row) => {
      const half = estimateTextWidth(line, { size: 10, mono: true }) / 2;
      const x = Math.min(Math.max(building.centerX, plot + 3 + half), plot + slot - 3 - half);
      out += text(x, GROUND_Y + 24 + row * 12, line, theme.muted, 10, "middle");
    });
    out += text(building.centerX, ciLine, ciWord(building.district.ci), ciInk(building.district.ci, theme), 9, "middle");
  }
  const notice = model.contributionsUnavailable
    ? "CONTRIBUTION WINDOWS UNAVAILABLE"
    : model.projectsUnavailable
      ? "PROJECT DISTRICTS UNAVAILABLE · PUBLIC TERRACE"
      : model.districts.length === 0 ? "NO CONFIGURED PROJECT DISTRICTS · PUBLIC TERRACE" : "";
  if (notice) out += text(24, ciLine + 22, notice, theme.muted, 10);
  out += `<line x1="20" y1="${HEIGHT - 34}" x2="${width - 20}" y2="${HEIGHT - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, HEIGHT - 14, `SCENE · seeded from the ${model.generatedAtDate} snapshot`, theme.muted, 11);
  return `${out}</svg>`;
}

function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const width = context.layout === "compact" ? 480 : 720;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${HEIGHT}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "Contribution city", ref: "CITY / EMPTY", family: "scene", width, height: HEIGHT });
  out += text(24, 112, "EMPTY PLOT", theme.text, 15);
  out += `<rect x="24" y="128" width="${width - 48}" height="196" fill="none" stroke="${theme.muted}" stroke-dasharray="4 3"/>`;
  for (let index = 0; index < 5; index += 1) {
    const boxWidth = 34 + index % 2 * 12;
    const x = 42 + index * ((width - 112) / 5);
    out += `<rect x="${coordinate(x)}" y="${coordinate(GROUND_Y - 28 - index % 3 * 18)}" width="${boxWidth}" height="${28 + index % 3 * 18}" fill="none" stroke="${theme.border}" stroke-dasharray="2 2"/>`;
  }
  out += `<line x1="32" y1="${GROUND_Y}" x2="${width - 32}" y2="${GROUND_Y}" stroke="${theme.muted}" stroke-dasharray="2 4"/>`;
  out += text(36, 154, "UNAVAILABLE", theme.muted, 12);
  out += sceneTextBlock(state.reason, 36, 174, width - 72, { size: 11, lineHeight: 15, ink: theme.muted, maxRows: 4 }).svg;
  out += `<line x1="20" y1="${HEIGHT - 34}" x2="${width - 20}" y2="${HEIGHT - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, HEIGHT - 14, "SCENE · no live snapshot is shown", theme.muted, 11);
  return `${out}</svg>`;
}

/** Flagship aesthetic scene. Districts, windows, releases and CI beacons carry no printed counts or rankings. */
export const contributionCityScene: SceneDefinition<CityModel> = {
  id: "contribution-city",
  family: "scene",
  budget: "scene",
  supportedPacks: ["survey"],
  supportedMotion: ["none", "subtle", "ambient", "cinematic"],
  buildModel: ({ snapshot }) => buildCity(snapshot),
  accessibility,
  render: (model, context) => renderCity(model, context, accessibility(model)),
  renderUnavailable: (state, context, labels) => renderUnavailable(state, context, labels),
};
