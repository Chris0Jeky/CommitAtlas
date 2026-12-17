import { isRecord } from "@commit-atlas/github";
import type { PortfolioSnapshot } from "@commit-atlas/github";
import { escapeXml, themes } from "../index.js";
import type { SvgTheme } from "../index.js";
import { compileSceneMotion, sceneUnavailable } from "../scene.js";
import type { RenderContext, SceneDefinition, SceneUnavailable } from "../scene.js";
import { coordinate, MONO } from "../primitives/common.js";
import { frame } from "../primitives/index.js";
import { seededRandom, stableHash } from "../seed.js";

interface Cluster {
  readonly language: string | null;
  readonly release: boolean;
  readonly publishedAt: string | null;
  readonly tag: string | null;
}
interface DayPoint { readonly date: string; readonly count: number }
interface NebulaModel {
  readonly generatedAtDate: string;
  readonly clusters: readonly Cluster[];
  readonly days: readonly DayPoint[];
}
interface Placed { readonly x: number; readonly y: number; readonly release: boolean; readonly cluster: number }
interface Cloud { readonly x: number; readonly y: number; readonly radius: number; readonly tilt: number; readonly ink: string }

const USABLE = new Set(["live", "demo", "partial"]);
const SOURCES = new Set(["github-rest", "github-graphql", "github-profile-html", "synthetic-demo"]);
const STALE_MS = 72 * 3_600_000;
// Collectors finish independently, but must belong to the same bounded refresh.
const MAX_FORWARD_SKEW_MS = 60_000;
const REPOSITORY = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.\.?$)[a-z\d._-]{1,100}$/iu;
interface Observation { readonly time: number; readonly source: string; readonly mode: string }
const ANONYMOUS: Cluster = { language: null, release: false, publishedAt: null, tag: null };
const REASON = "Contribution history is unavailable.";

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
  if (!isRecord(value) || typeof value.mode !== "string" || !USABLE.has(value.mode) || typeof value.source !== "string" || !SOURCES.has(value.source)) return null;
  if ((value.mode === "demo") !== (value.source === "synthetic-demo")) return null;
  const time = instant(value.generatedAt);
  return time === null ? null : { time, source: value.source, mode: value.mode };
}
function languageName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed !== "" && trimmed.length <= 80 ? trimmed : null;
}
/** Tags are opaque seed-only identities, never markup. Match the collector's 200-code-point bound. */
function boundedToken(value: unknown): string | null {
  // A valid code point uses at most two UTF-16 units. Reject huge input before scanning it.
  if (typeof value !== "string" || value.length === 0 || value.length > 400) return null;
  let codePoints = 0;
  for (const character of value) {
    if (++codePoints > 200 || /[\s\p{Cc}\p{Cs}]/u.test(character)) return null;
  }
  return value;
}
function readDays(value: unknown): DayPoint[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const days: DayPoint[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const day: unknown = value[index];
    if (!isRecord(day) || typeof day.date !== "string" || !utcDay(day.date) || seen.has(day.date)) return null;
    if (typeof day.count !== "number" || !Number.isSafeInteger(day.count) || day.count < 0 || day.count > 100_000) return null;
    seen.add(day.date);
    days.push({ date: day.date, count: day.count });
  }
  return days;
}
function readClusters(projects: unknown, root: Observation, contributionTime: number): Cluster[] {
  if (!isRecord(projects) || !Array.isArray(projects.projects) || projects.projects.length === 0 || projects.projects.length > 6) return [ANONYMOUS];
  const board = observation(projects.freshness);
  if (!board || board.mode === "partial" || (root.source === "synthetic-demo") !== (board.source === "synthetic-demo") ||
    Math.max(root.time, contributionTime) - board.time > STALE_MS ||
    board.time - Math.min(root.time, contributionTime) > MAX_FORWARD_SKEW_MS) return [ANONYMOUS];
  const clusters: Cluster[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < projects.projects.length; index += 1) {
    const project: unknown = projects.projects[index];
    if (!isRecord(project) || typeof project.repo !== "string" || !REPOSITORY.test(project.repo)) continue;
    const repository = project.repo.toLowerCase();
    if (seen.has(repository)) return [ANONYMOUS];
    seen.add(repository);
    const releaseRecord = isRecord(project.release) ? project.release : null;
    const published = instant(releaseRecord?.publishedAt);
    const tag = boundedToken(releaseRecord?.tag);
    const release = project.releaseState === "published" && published !== null && published <= board.time && tag !== null;
    clusters.push({
      language: languageName(project.primaryLanguage),
      release,
      publishedAt: release && published !== null ? new Date(published).toISOString().slice(0, 10) : null,
      tag: release ? tag : null,
    });
  }
  return clusters.length > 0 ? clusters : [ANONYMOUS];
}
function buildNebula(snapshot: PortfolioSnapshot): NebulaModel | SceneUnavailable {
  const root = observation(snapshot?.freshness);
  const contribution = observation(snapshot?.contributions?.freshness);
  if (!root || !contribution || (root.source === "synthetic-demo") !== (contribution.source === "synthetic-demo")) return sceneUnavailable(REASON);
  // The root is the deterministic as-of clock for the contribution field too.
  if (root.time - contribution.time > STALE_MS || contribution.time - root.time > MAX_FORWARD_SKEW_MS) return sceneUnavailable(REASON);
  const days = readDays(snapshot.contributions.days);
  if (days === null) return sceneUnavailable(REASON);
  return { generatedAtDate: new Date(root.time).toISOString().slice(0, 10), clusters: readClusters(snapshot.projects, root, contribution.time), days };
}
function accessibility(model: NebulaModel): { title: string; description: string } {
  return {
    title: "Nebula",
    description: `SCENE seeded from the ${model.generatedAtDate} snapshot. Star position comes from the snapshot seed. Colour uses the language palette. A large mark is a published release. Twinkle is decorative. No count, rate, or ranking is drawn.`,
  };
}
function languageInk(theme: SvgTheme, language: string | null): string {
  if (language === null) return theme.chrome;
  const index = Number.parseInt(stableHash(language).slice(0, 8), 16) % theme.languagePalette.length;
  return theme.languagePalette[index]!;
}
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
function dimensions(context: RenderContext): { width: number; height: number } {
  return { width: context.layout === "compact" ? 480 : 720, height: 420 };
}
/**
 * Lay out one seeded spiral nebula per validated project cluster. Every
 * contribution day stays a star (radius 1.6) and every published release a
 * large mark (radius 5.5); the seed, never the clock or theme, places them.
 */
function composeField(model: NebulaModel, seed: string, width: number, height: number, theme: SvgTheme): { clouds: readonly Cloud[]; placed: readonly Placed[] } {
  const random = seededRandom(seed);
  const left = 36;
  const right = width - 36;
  const top = 108;
  const bottom = height - 36;
  const count = model.clusters.length;
  const centreX = (left + right) / 2;
  const centreY = (top + bottom) / 2;
  const halfWidth = (right - left) / 2;
  const halfHeight = (bottom - top) / 2;
  // One cluster owns the field; two sit across it; three or more form a ring.
  // Radius is solved per count so spiral arms and faded clouds stay inside the frame.
  const spreadX = count <= 1 ? 0 : (right - left) * (count === 2 ? 0.30 : 0.27);
  const spreadY = count <= 1 ? 0 : (bottom - top) * (count === 2 ? 0.20 : 0.18);
  let radius = Math.min(150, halfWidth / 1.28, halfHeight / 0.68);
  if (count > 1) {
    const neighbour = Math.hypot(
      spreadX * (1 - Math.cos(Math.PI * 2 / count)),
      spreadY * Math.sin(Math.PI * 2 / count),
    );
    const cap = count === 2 ? 128 : count === 3 ? 112 : count === 4 ? 100 : count === 5 ? 86 : 80;
    radius = Math.min(
      cap,
      (halfWidth - spreadX - 4) / 1.22,
      (halfHeight - spreadY - 4) / 0.68,
      neighbour * 0.82,
    );
  }
  const boundX = radius * 1.24;
  const boundY = radius * 0.68;
  const baseAngle = count <= 1 ? 0 : count === 2 ? (random() - 0.5) * 0.7 : random() * Math.PI * 2;
  const clouds: Cloud[] = model.clusters.map((cluster, index) => {
    const angle = baseAngle + index * (Math.PI * 2 / count);
    const rawX = count === 1 ? centreX + (random() - 0.5) * 18 : centreX + Math.cos(angle) * spreadX;
    const rawY = count === 1 ? centreY + (random() - 0.5) * 12 : centreY + Math.sin(angle) * spreadY;
    return {
      x: clamp(rawX, left + boundX, right - boundX),
      y: clamp(rawY, top + boundY, bottom - boundY),
      radius,
      tilt: (random() - 0.5) * 0.9,
      ink: languageInk(theme, cluster.language),
    };
  });
  const placed: Placed[] = [];
  for (let index = 0; index < model.days.length; index += 1) {
    const cluster = index % count;
    const cloud = clouds[cluster]!;
    let dx: number;
    let dy: number;
    if (random() < 0.78) {
      // Spiral arms: inner stars are tight, outer stars scatter outward.
      const arm = index % 2;
      const distance = 0.12 + random() * 0.88;
      const angle = cloud.tilt + arm * Math.PI + distance * Math.PI * 2.1;
      const armRadius = cloud.radius * (0.16 + 0.84 * distance);
      const scatter = 0.4 + distance;
      dx = Math.cos(angle) * armRadius * 1.22 + (random() - 0.5) * cloud.radius * 0.15 * scatter;
      dy = Math.sin(angle) * armRadius * 0.62 + (random() - 0.5) * cloud.radius * 0.12 * scatter;
    } else {
      // Halo stars fill the elliptical cloud around the arms.
      const angle = cloud.tilt + random() * Math.PI * 2;
      const haloRadius = cloud.radius * Math.sqrt(random()) * 1.02;
      dx = Math.cos(angle) * haloRadius * 1.12;
      dy = Math.sin(angle) * haloRadius * 0.66;
    }
    // Softly compress offsets near the frame so stars never stack on a hard edge.
    const roomX = dx < 0 ? cloud.x - (left + 4) : (right - 4) - cloud.x;
    const roomY = dy < 0 ? cloud.y - (top + 4) : (bottom - 4) - cloud.y;
    placed.push({
      cluster, release: false,
      x: cloud.x + roomX * Math.tanh(dx / roomX),
      y: cloud.y + roomY * Math.tanh(dy / roomY),
    });
  }
  model.clusters.forEach((cluster, index) => {
    if (!cluster.release) return;
    const cloud = clouds[index]!;
    const angle = cloud.tilt + (index % 2) * Math.PI + 0.35;
    placed.push({
      cluster: index, release: true,
      x: clamp(cloud.x + Math.cos(angle) * cloud.radius * 0.16, left + 8, right - 8),
      y: clamp(cloud.y + Math.sin(angle) * cloud.radius * 0.1, top + 8, bottom - 8),
    });
  });
  return { clouds, placed };
}
function spiralPath(cloud: Cloud, arm: number, left: number, right: number, top: number, bottom: number): string {
  const points: { x: number; y: number }[] = [];
  for (let step = 0; step <= 22; step += 1) {
    const distance = 0.06 + step / 22 * 0.94;
    const angle = cloud.tilt + arm * Math.PI + distance * Math.PI * 2.1;
    const armRadius = cloud.radius * (0.12 + 0.88 * distance);
    points.push({
      x: clamp(cloud.x + Math.cos(angle) * armRadius * 1.22, left, right),
      y: clamp(cloud.y + Math.sin(angle) * armRadius * 0.62, top, bottom),
    });
  }
  // Quadratic midpoints flow through the sampled spiral like a hand-drawn arm;
  // the closing line continues the same tangent to the final sample.
  let path = `M${coordinate(points[0]!.x)} ${coordinate(points[0]!.y)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const control = points[index]!;
    const next = points[index + 1]!;
    path += ` Q${coordinate(control.x)} ${coordinate(control.y)} ${coordinate((control.x + next.x) / 2)} ${coordinate((control.y + next.y) / 2)}`;
  }
  const last = points[points.length - 1]!;
  return `${path} L${coordinate(last.x)} ${coordinate(last.y)}`;
}
function dustField(seed: string, width: number, height: number, theme: SvgTheme): string {
  const random = seededRandom(stableHash(`${seed}:dust`));
  let dust = "";
  for (let index = 0; index < 30; index += 1) {
    const x = 42 + random() * (width - 84);
    const y = 114 + random() * (height - 154);
    const size = 0.9 + random() * 1.1;
    const ink = random() < 0.3 ? theme.chrome : theme.muted;
    dust += `<rect x="${coordinate(x)}" y="${coordinate(y)}" width="${coordinate(size)}" height="${coordinate(size)}" fill="${ink}" opacity="0.28"/>`;
  }
  return dust;
}
function text(x: number, y: number, content: string, ink: string, size: number): string {
  return `<text x="${x}" y="${y}" fill="${ink}" font-family="${MONO}" font-size="${size}">${escapeXml(content)}</text>`;
}
function root(context: RenderContext, labels: { title: string; description: string }, width: number, height: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>${body}</svg>`;
}
function renderNebula(model: NebulaModel, context: RenderContext, labels: { title: string; description: string }): string {
  const { width, height } = dimensions(context);
  const theme = themes[context.theme];
  const motion = compileSceneMotion(context, [{
    primitive: "twinkle", target: "stars", decorative: true, loopGroup: "nebula-stars",
    params: { minOpacity: 0.35, durationMs: 7000 },
  }], { target: context.motionTarget ?? "github-readme" });
  const stars = motion.bindings[0];
  if (!stars) throw new Error("nebula star motion binding missing");
  const left = 36, right = width - 36, top = 108, bottom = height - 36;
  const field = composeField(model, context.seed, width, height, theme);
  const clouds = field.clouds.map(cloud => {
    const rotation = coordinate(cloud.tilt * 180 / Math.PI);
    const x = coordinate(cloud.x), y = coordinate(cloud.y);
    return `<g transform="rotate(${rotation} ${x} ${y})">` +
      `<ellipse cx="${x}" cy="${y}" rx="${coordinate(cloud.radius * 1.04)}" ry="${coordinate(cloud.radius * 0.54)}" fill="${cloud.ink}" opacity="0.06"/>` +
      `<ellipse cx="${x}" cy="${y}" rx="${coordinate(cloud.radius * 0.78)}" ry="${coordinate(cloud.radius * 0.4)}" fill="${cloud.ink}" opacity="0.08"/>` +
      `<ellipse cx="${x}" cy="${y}" rx="${coordinate(cloud.radius * 0.48)}" ry="${coordinate(cloud.radius * 0.24)}" fill="${cloud.ink}" opacity="0.11"/>` +
      `<ellipse cx="${x}" cy="${y}" rx="${coordinate(cloud.radius * 1.16)}" ry="${coordinate(cloud.radius * 0.63)}" fill="none" stroke="${cloud.ink}" stroke-opacity="0.26" stroke-dasharray="2 6"/>` +
      `<path d="${spiralPath(cloud, 0, left, right, top, bottom)}" fill="none" stroke="${cloud.ink}" stroke-opacity="0.24" stroke-width="1.1"/>` +
      `<path d="${spiralPath(cloud, 1, left, right, top, bottom)}" fill="none" stroke="${cloud.ink}" stroke-opacity="0.18" stroke-width="1"/>` +
      `</g>`;
  }).join("");
  let glints = "";
  const circles = field.placed.map(star => {
    const ink = languageInk(theme, model.clusters[star.cluster]?.language ?? null);
    if (star.release) {
      const x = coordinate(star.x), y = coordinate(star.y);
      glints += `<path d="M${coordinate(star.x - 12)} ${y}H${coordinate(star.x + 12)}M${x} ${coordinate(star.y - 12)}V${coordinate(star.y + 12)}" fill="none" stroke="${ink}" stroke-opacity="0.55"/>` +
        `<path d="M${x} ${coordinate(star.y - 9)}L${coordinate(star.x + 9)} ${y}L${x} ${coordinate(star.y + 9)}L${coordinate(star.x - 9)} ${y}Z" fill="none" stroke="${ink}" stroke-opacity="0.45"/>`;
    }
    return `<circle cx="${coordinate(star.x)}" cy="${coordinate(star.y)}" r="${star.release ? "5.5" : "1.6"}" fill="${ink}"/>`;
  }).join("");
  const body = `${motion.style}${frame(context, { title: "Nebula", ref: "PUBLIC FIELD", family: "scene", width, height })}` +
    `<g aria-hidden="true">${clouds}${dustField(context.seed, width, height, theme)}</g>` +
    `<g id="${stars.id}" class="${stars.className}" aria-hidden="true">${glints}${circles}${stars.children}</g>` +
    text(20, height - 18, `SCENE · seeded from the ${model.generatedAtDate} snapshot`, theme.muted, 12);
  return root(context, labels, width, height, body);
}
function renderEmpty(context: RenderContext, labels: { title: string; description: string }): string {
  const { width, height } = dimensions(context);
  const theme = themes[context.theme];
  const body = `${frame(context, { title: "Empty field", ref: "NO HISTORY", family: "scene", width, height })}` +
    `<rect x="36" y="108" width="${width - 72}" height="${height - 156}" fill="none" stroke="${theme.muted}" stroke-dasharray="4 3"/>` +
    text(48, 148, "EMPTY FIELD", theme.muted, 13) +
    text(48, 172, "UNAVAILABLE", theme.muted, 13);
  return root(context, labels, width, height, body);
}

/** Aesthetic field. It prints no count, rate, or ranking. */
export const nebulaScene: SceneDefinition<NebulaModel> = {
  id: "nebula", family: "scene", budget: "scene",
  supportedPacks: ["survey"], supportedMotion: ["none", "ambient"],
  buildModel: ({ snapshot }) => buildNebula(snapshot),
  accessibility,
  render: (model, context) => renderNebula(model, context, accessibility(model)),
  renderUnavailable: (_state, context, labels) => renderEmpty(context, labels),
};
