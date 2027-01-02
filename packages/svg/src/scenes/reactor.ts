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
import { fitNameLines, fitText } from "../text-fit.js";
import { sceneSafeText } from "../scene-svg.js";
import { sceneTextBlock } from "../scene-text.js";

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const STALE_MS = 72 * 3_600_000;
const MAX_FORWARD_SKEW_MS = 60_000;
const SOURCES = ["github-rest", "github-graphql", "github-profile-html", "synthetic-demo"] as const;
const CI_STATES = ["passing", "failing", "pending", "stale", "unconfigured", "unavailable"] as const;
const REPOSITORY = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.\.?$)[a-z\d._-]{1,100}$/iu;
const HEIGHT = 480;
const MAX_FLARES = 6;
const MAX_FIELD_PARTICLES = 72;
type CiState = typeof CI_STATES[number];

interface ReactorProject {
  readonly name: string;
  readonly repo: string;
  readonly language: string | null;
  readonly ci: CiState;
  readonly release: boolean;
  readonly work: number;
}
interface ReactorModel {
  readonly generatedAtDate: string;
  readonly source: string;
  readonly synthetic: boolean;
  readonly partial: boolean;
  readonly projects: readonly ReactorProject[];
}
interface Observation { readonly time: number; readonly source: string; readonly mode: "live" | "demo" | "partial"; readonly synthetic: boolean }
interface Particle { readonly x: number; readonly y: number; readonly radius: number; readonly opacity: number }
interface Packet { readonly target: string; readonly x: number; readonly y: number; readonly dx: number; readonly dy: number; readonly delayMs: number }
interface ChannelLayout {
  readonly index: number;
  readonly project: ReactorProject;
  readonly ink: string;
  readonly lit: boolean;
  readonly broken: boolean;
  readonly dirX: number;
  readonly dirY: number;
  readonly nodeX: number;
  readonly nodeY: number;
  readonly innerX: number;
  readonly innerY: number;
  readonly outerX: number;
  readonly outerY: number;
  readonly breakX: number;
  readonly breakY: number;
  readonly particles: readonly Particle[];
  readonly packets: readonly Packet[];
}
interface FlareLayout {
  readonly index: number;
  readonly ink: string;
  readonly radius: number;
  readonly angle: number;
  readonly delayMs: number;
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
function languageName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = sceneSafeText(value).trim();
  return trimmed !== "" && [...trimmed].length <= 80 ? trimmed : null;
}
function boundedToken(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 400) return null;
  let points = 0;
  for (const character of value) {
    if (++points > 160 || /[\s\p{Cc}\p{Cs}]/u.test(character)) return null;
  }
  return value;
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
  return published !== null && published <= boardTime && boundedToken(project.release.tag) !== null;
}
function readWork(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 1_000_000) : 0;
}
function buildReactor(snapshot: PortfolioSnapshot): ReactorModel | SceneUnavailable {
  const root = observation(snapshot?.freshness);
  if (!root) return sceneUnavailable("Current snapshot is unavailable.");
  const board = snapshot?.projects;
  if (!isRecord(board)) return sceneUnavailable("No configured projects are available for the reactor.");
  const obs = observation(board.freshness);
  if (!obs || obs.synthetic !== root.synthetic || root.time - obs.time > STALE_MS || obs.time - root.time > MAX_FORWARD_SKEW_MS) {
    return sceneUnavailable("Configured projects are unavailable for the reactor.");
  }
  if (!Array.isArray(board.projects) || board.projects.length === 0) {
    return sceneUnavailable("No configured projects are available for the reactor.");
  }
  if (board.projects.length > 6) return sceneUnavailable("Configured project evidence is unavailable.");
  const asOf = Math.max(root.time, obs.time);
  const projects: ReactorProject[] = [];
  const seen = new Set<string>();
  for (const row of board.projects) {
    if (!isRecord(row) || typeof row.repo !== "string" || row.repo.length > 140 || !REPOSITORY.test(row.repo)) {
      return sceneUnavailable("Configured project evidence is unavailable.");
    }
    const repo = row.repo.toLowerCase();
    if (seen.has(repo)) return sceneUnavailable("Configured project evidence is unavailable.");
    seen.add(repo);
    const name = boundedName(row.name);
    if (!name) return sceneUnavailable("Configured project evidence is unavailable.");
    projects.push({
      name,
      repo: row.repo,
      language: languageName(row.primaryLanguage),
      ci: readCi(row, asOf),
      release: readRelease(row, obs.time),
      work: readWork(row.openIssuesAndPullRequests),
    });
  }
  return {
    generatedAtDate: new Date(root.time).toISOString().slice(0, 10),
    source: root.source,
    synthetic: root.synthetic,
    partial: root.mode === "partial" || obs.mode === "partial",
    projects,
  };
}
function accessibility(model: ReactorModel): { title: string; description: string } {
  const names = model.projects.map(project => project.name).join(", ");
  return {
    title: "Reactor",
    description: `SCENE seeded from the ${model.generatedAtDate} snapshot. ${model.synthetic ? "Synthetic demo." : "Public GitHub evidence."} Source ${model.source}. ` +
      `${model.partial ? "Partial snapshot. " : ""}Configured projects form channels into a core: ${names}. ` +
      "Channel colour comes from the active theme's language palette indexed by the project's primary language. " +
      "Each project's share of the particle field comes from its observed open issues and pull requests, with a floor so every configured project keeps a visible stream; density never encodes a rate, volume, effort, or ranking. " +
      "A published release adds a decorative flare ring at the core. Each channel beacon and printed word carries CI state: " +
      "a disc is passing, a diamond is failing, a half-disc is pending, a frozen clock is stale, a dashed socket is unconfigured, and an unlit plate is unavailable. " +
      "Failing channels are broken and unlit with acquisition-failure motion; only pending beacons pulse; stale, unconfigured, and unavailable channels stay still. " +
      "Converging stream packets, pending pulses, and release flares are decorative. " +
      "No count, rate, percentage, or ranking is printed.",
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
function languageInk(theme: SvgTheme, language: string | null): string {
  if (language === null) return theme.chrome;
  const index = Number.parseInt(stableHash(language).slice(0, 8), 16) % theme.languagePalette.length;
  return theme.languagePalette[index]!;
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
function distributeField(projects: readonly ReactorProject[]): number[] {
  const count = projects.length;
  const total = Math.min(MAX_FIELD_PARTICLES, count * 16);
  const minimum = Math.min(4, Math.floor(total / count));
  const weights = projects.map(project => 1 + Math.min(project.work, 50));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const remaining = total - minimum * count;
  const exact = weights.map(weight => remaining * weight / weightSum);
  const counts = exact.map(value => minimum + Math.floor(value));
  let leftover = total - counts.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (const entry of order) {
    if (leftover <= 0) break;
    counts[entry.index] = counts[entry.index]! + 1;
    leftover -= 1;
  }
  return counts;
}
function layoutChannels(model: ReactorModel, context: RenderContext, width: number, theme: SvgTheme): {
  channels: readonly ChannelLayout[];
  core: { x: number; y: number; radius: number };
} {
  const compact = context.layout === "compact";
  const core = { x: width / 2, y: compact ? 220 : 228, radius: compact ? 30 : 38 };
  const outerRadius = compact ? 96 : 118;
  const random = seededRandom(context.seed);
  const count = model.projects.length;
  const baseAngle = random() * Math.PI * 2;
  const particles = distributeField(model.projects);
  const channels = model.projects.map((project, index): ChannelLayout => {
    const angle = baseAngle + index * (Math.PI * 2 / count);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const perpX = -dirY;
    const perpY = dirX;
    const lit = project.ci === "passing" || project.ci === "pending";
    const broken = project.ci === "failing" || project.ci === "stale" || project.ci === "unconfigured" || project.ci === "unavailable";
    const ink = languageInk(theme, project.language);
    const nodeX = core.x + dirX * outerRadius;
    const nodeY = core.y + dirY * outerRadius;
    const innerRadius = core.radius + 7;
    const outerStart = outerRadius - 10;
    const breakRadius = core.radius + (outerRadius - core.radius) * (0.42 + random() * 0.16);
    const breakX = core.x + dirX * breakRadius;
    const breakY = core.y + dirY * breakRadius;
    const particleCount = particles[index] ?? 4;
    const trail: Particle[] = [];
    for (let item = 0; item < particleCount; item += 1) {
      const along = innerRadius + random() * (outerStart - innerRadius);
      const jitter = (random() - 0.5) * 5.2;
      if (broken && Math.abs(along - breakRadius) < 9) continue;
      const x = core.x + dirX * along + perpX * jitter;
      const y = core.y + dirY * along + perpY * jitter;
      trail.push({
        x, y,
        radius: 1.2 + random() * 1.7,
        opacity: lit ? 0.32 + random() * 0.58 : 0.16 + random() * 0.18,
      });
    }
    const packets: Packet[] = [];
    if (lit) {
      const startDelay = Math.floor(random() * 1700);
      const span = outerStart - innerRadius;
      const packetA = {
        target: `packet${index}a`,
        along: innerRadius + span * 0.8,
        travel: span * (0.8 - 0.2),
        delayMs: startDelay,
      };
      const packetB = {
        target: `packet${index}b`,
        along: innerRadius + span * 0.58,
        travel: span * (0.58 - 0.12),
        delayMs: startDelay + 1700,
      };
      for (const packet of [packetA, packetB]) {
        packets.push({
          target: packet.target,
          x: core.x + dirX * packet.along,
          y: core.y + dirY * packet.along,
          dx: -dirX * packet.travel,
          dy: -dirY * packet.travel,
          delayMs: packet.delayMs,
        });
      }
    }
    return {
      index, project, ink, lit, broken, dirX, dirY,
      nodeX, nodeY, breakX, breakY,
      innerX: core.x + dirX * innerRadius,
      innerY: core.y + dirY * innerRadius,
      outerX: core.x + dirX * outerStart,
      outerY: core.y + dirY * outerStart,
      particles: trail, packets,
    };
  });
  return { channels, core };
}
function layoutFlares(model: ReactorModel, context: RenderContext, theme: SvgTheme, coreRadius: number): FlareLayout[] {
  const random = seededRandom(stableHash(`${context.seed}:flares`));
  const flares: FlareLayout[] = [];
  model.projects.forEach((project, projectIndex) => {
    if (!project.release || flares.length >= MAX_FLARES) return;
    const slot = flares.length;
    flares.push({
      index: projectIndex,
      ink: languageInk(theme, project.language),
      radius: coreRadius + 9 + slot * 5.5,
      angle: random() * 360,
      delayMs: Math.floor(random() * 5000),
    });
  });
  return flares;
}
function packetMarkup(packet: Packet, dirX: number, dirY: number, ink: string): string {
  const dots = [[0, 0, 2.6], [dirX * 6, dirY * 6, 1.7], [dirX * 11.5, dirY * 11.5, 1.2]] as const;
  return dots.map(([dx, dy, radius]) =>
    `<circle cx="${coordinate(packet.x + dx)}" cy="${coordinate(packet.y + dy)}" r="${coordinate(radius)}" fill="${ink}" opacity="${radius > 2 ? "0.95" : "0.55"}"/>`,
  ).join("");
}
function channelMarkup(channel: ChannelLayout, core: { x: number; y: number; radius: number }, theme: SvgTheme, wrap: (target: string, body: string, ariaHidden?: boolean) => string): string {
  const { project, ink, lit, broken } = channel;
  let body = "";
  if (!broken) {
    body += `<path d="M${coordinate(channel.innerX)} ${coordinate(channel.innerY)}L${coordinate(channel.outerX)} ${coordinate(channel.outerY)}" fill="none" stroke="${ink}" stroke-opacity="0.3" stroke-width="1"/>`;
    body += `<path d="M${coordinate(channel.innerX)} ${coordinate(channel.innerY)}L${coordinate(channel.outerX)} ${coordinate(channel.outerY)}" fill="none" stroke="${ink}" stroke-opacity="0.16" stroke-width="4"/>`;
  } else {
    const gap = 5.5;
    const dx = channel.dirX, dy = channel.dirY;
    const innerEndX = channel.breakX - dx * gap;
    const innerEndY = channel.breakY - dy * gap;
    const outerEndX = channel.breakX + dx * gap;
    const outerEndY = channel.breakY + dy * gap;
    body += `<path d="M${coordinate(channel.innerX)} ${coordinate(channel.innerY)}L${coordinate(innerEndX)} ${coordinate(innerEndY)}M${coordinate(outerEndX)} ${coordinate(outerEndY)}L${coordinate(channel.outerX)} ${coordinate(channel.outerY)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="3 3"/>`;
    body += `<path d="M${coordinate(channel.innerX)} ${coordinate(channel.innerY)}L${coordinate(innerEndX)} ${coordinate(innerEndY)}M${coordinate(outerEndX)} ${coordinate(outerEndY)}L${coordinate(channel.outerX)} ${coordinate(channel.outerY)}" fill="none" stroke="${theme.muted}" stroke-opacity="0.12" stroke-width="4"/>`;
  }
  for (const particle of channel.particles) {
    body += `<circle cx="${coordinate(particle.x)}" cy="${coordinate(particle.y)}" r="${coordinate(particle.radius)}" fill="${lit ? ink : theme.muted}" opacity="${coordinate(particle.opacity)}"/>`;
  }
  if (broken) {
    const breakMark = `<path d="M${coordinate(channel.breakX - 4)} ${coordinate(channel.breakY - 4)}l8 8m0-8-8 8" fill="none" stroke="${theme.muted}" stroke-opacity="0.6" stroke-width="1"/>` +
      `<path d="M${coordinate(channel.breakX)} ${coordinate(channel.breakY - 9)}v7M${coordinate(channel.breakX)} ${coordinate(channel.breakY + 2)}v7" fill="none" stroke="${project.ci === "failing" ? theme.negative : theme.muted}" stroke-width="1.4"/>`;
    body += wrap(`break${channel.index}`, breakMark, true);
  }
  for (const packet of channel.packets) {
    body += wrap(packet.target, packetMarkup(packet, channel.dirX, channel.dirY, ink), true);
  }
  body += wrap(`beacon${channel.index}`, beaconShape(project.ci, theme, channel.nodeX, channel.nodeY), true);
  return wrap(`channel${channel.index}`, body);
}
function flareMarkup(flare: FlareLayout, core: { x: number; y: number }): string {
  const x = coordinate(core.x), y = coordinate(core.y);
  const radius = flare.radius;
  const rayStart = radius - 6;
  const rayEnd = radius + 16;
  return `<g transform="rotate(${coordinate(flare.angle)} ${x} ${y})">` +
    `<circle cx="${x}" cy="${y}" r="${coordinate(radius - 6)}" fill="${flare.ink}" opacity="0.05"/>` +
    `<circle cx="${x}" cy="${y}" r="${coordinate(radius)}" fill="none" stroke="${flare.ink}" stroke-opacity="0.52" stroke-width="1.4"/>` +
    `<circle cx="${x}" cy="${y}" r="${coordinate(radius + 5)}" fill="none" stroke="${flare.ink}" stroke-opacity="0.18" stroke-dasharray="2 4"/>` +
    `<path d="M${coordinate(core.x - rayEnd)} ${y}H${coordinate(core.x - rayStart)}M${coordinate(core.x + rayStart)} ${y}H${coordinate(core.x + rayEnd)}M${x} ${coordinate(core.y - rayEnd)}V${coordinate(core.y - rayStart)}M${x} ${coordinate(core.y + rayStart)}V${coordinate(core.y + rayEnd)}" fill="none" stroke="${flare.ink}" stroke-opacity="0.6" stroke-width="1.2"/>` +
    `<circle cx="${coordinate(core.x + rayEnd)}" cy="${y}" r="1.6" fill="${flare.ink}" opacity="0.8"/>` +
    `</g>`;
}
function renderReactor(model: ReactorModel, context: RenderContext, labels: { title: string; description: string }): string {
  const theme = themes[context.theme];
  const compact = context.layout === "compact";
  const width = compact ? 480 : 720;
  const layout = layoutChannels(model, context, width, theme);
  const { channels, core } = layout;
  const flares = layoutFlares(model, context, theme, core.radius);
  const applications: MotionApplication[] = [];
  if (context.motion === "subtle") {
    channels.forEach((channel, index) => {
      applications.push({ primitive: "stagger", target: `channel${channel.index}`, decorative: true, params: { y: 4, index, staggerMs: 14 } });
    });
  }
  if (context.motion === "ambient") {
    for (const channel of channels) {
      for (const packet of channel.packets) {
        applications.push({ primitive: "sweep", target: packet.target, decorative: true, loopGroup: "reactor-streams",
          params: { x: packet.dx, y: packet.dy, durationMs: 7000, delayMs: packet.delayMs } });
      }
      if (channel.project.ci === "pending") {
        applications.push({ primitive: "pulse", target: `beacon${channel.index}`, decorative: true, loopGroup: "reactor-pending",
          params: { state: "pending", minOpacity: 0.45 } });
      }
      if (channel.project.ci === "failing") {
        applications.push({ primitive: "acquisitionFailure", target: `break${channel.index}`, decorative: true,
          params: { cx: channel.breakX, cy: channel.breakY } });
      }
    }
    for (const flare of flares) {
      applications.push({ primitive: "twinkle", target: `flare${flare.index}`, decorative: true, loopGroup: "reactor-flares",
        params: { minOpacity: 0.35, durationMs: 7000, delayMs: flare.delayMs } });
    }
  }
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? "github-readme" });
  const binding = (target: string) => motion.bindings.find(item => item.target === target);
  const wrap = (target: string, body: string, ariaHidden = false): string =>
    `<g id="${sceneElementId(context, target)}" class="${sceneClassName(context, target)}"${ariaHidden ? ' aria-hidden="true"' : ""}>${body}${binding(target)?.children ?? ""}</g>`;

  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${HEIGHT}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>${motion.style}`;
  out += frame(context, { title: "Reactor", ref: "CORE / FUSION", family: "scene", width, height: HEIGHT });
  out += text(24, 96, `${model.synthetic ? "SYNTHETIC SNAPSHOT" : "PUBLIC SNAPSHOT"} · SOURCE ${model.source.toUpperCase()}${model.partial ? " · PARTIAL" : ""}`, theme.muted, 10);
  out += `<ellipse cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" rx="${coordinate(compact ? 196 : 286)}" ry="${coordinate(compact ? 112 : 130)}" fill="${theme.chrome}" opacity="0.035"/>`;
  out += `<ellipse cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" rx="${coordinate(compact ? 132 : 190)}" ry="${coordinate(compact ? 92 : 108)}" fill="${theme.warning}" opacity="0.035"/>`;
  out += `<ellipse cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" rx="${coordinate(core.radius + 44)}" ry="${coordinate(core.radius + 34)}" fill="${theme.warning}" opacity="0.045"/>`;
  for (const channel of channels) out += channelMarkup(channel, core, theme, wrap);

  let coreMarkup = "";
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="${coordinate(core.radius + 11)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.35" stroke-dasharray="2 5"/>`;
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="${coordinate(core.radius)}" fill="${theme.surface}" stroke="${theme.border}"/>`;
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="${coordinate(core.radius - 6)}" fill="none" stroke="${theme.border}" stroke-opacity="0.8"/>`;
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="${coordinate(core.radius * 0.66)}" fill="${theme.warning}" opacity="0.1"/>`;
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="${coordinate(core.radius * 0.4)}" fill="${theme.warning}" opacity="0.16"/>`;
  coreMarkup += `<circle cx="${coordinate(core.x)}" cy="${coordinate(core.y)}" r="3.4" fill="${theme.text}"/>`;
  coreMarkup += `<path d="M${coordinate(core.x - core.radius - 16)} ${coordinate(core.y)}h${coordinate(10)}M${coordinate(core.x + core.radius + 6)} ${coordinate(core.y)}h${coordinate(10)}M${coordinate(core.x)} ${coordinate(core.y - core.radius - 16)}v${coordinate(10)}M${coordinate(core.x)} ${coordinate(core.y + core.radius + 6)}v${coordinate(10)}" fill="none" stroke="${theme.chrome}" stroke-opacity="0.55"/>`;
  out += wrap("core", coreMarkup, true);
  for (const flare of flares) {
    out += wrap(`flare${flare.index}`, flareMarkup(flare, core), true);
  }

  const railTop = compact ? 336 : 368;
  const railLeft = 24;
  const railWidth = width - 48;
  out += `<line x1="${railLeft}" y1="${railTop - 14}" x2="${width - railLeft}" y2="${railTop - 14}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  const columns = compact ? (channels.length <= 3 ? channels.length : Math.ceil(channels.length / 2)) : channels.length;
  const columnWidth = railWidth / columns;
  const nameStyle = { size: 10, mono: true };
  // One row of channels has room for a second line of name; two rows do not.
  const names = channels.map(channel => channels.length <= columns
    ? fitNameLines(channel.project.name, columnWidth - 6, nameStyle)
    : [fitText(channel.project.name, columnWidth - 6, nameStyle)]);
  const twoLines = names.some(lines => lines.length > 1);
  for (const channel of channels) {
    const row = Math.floor(channel.index / columns);
    const column = channel.index % columns;
    const x = railLeft + (column + 0.5) * columnWidth;
    const y = railTop + row * 34;
    out += `<circle cx="${coordinate(x)}" cy="${coordinate(y - 2)}" r="2.5" fill="${channel.ink}" opacity="${channel.lit ? "0.9" : "0.45"}"/>`;
    names[channel.index]!.forEach((line, index) => { out += text(x, y + 12 + index * 12, line, theme.muted, 10, "middle"); });
    out += text(x, y + (twoLines ? 37 : 25), ciWord(channel.project.ci), ciInk(channel.project.ci, theme), 9, "middle");
  }
  out += `<line x1="20" y1="${HEIGHT - 34}" x2="${width - 20}" y2="${HEIGHT - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, HEIGHT - 14, `SCENE · seeded from the ${model.generatedAtDate} snapshot`, theme.muted, 11);
  return `${out}</svg>`;
}
function renderUnavailable(state: SceneUnavailable, context: RenderContext, labels: Readonly<{ title: string; description: string }>): string {
  const theme = themes[context.theme];
  const width = context.layout === "compact" ? 480 : 720;
  const cx = width / 2;
  const cy = 296;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(labels.title)}" viewBox="0 0 ${width} ${HEIGHT}"><title>${escapeXml(labels.title)}</title><desc>${escapeXml(labels.description)}</desc>`;
  out += frame(context, { title: "Reactor", ref: "CORE / EMPTY", family: "scene", width, height: HEIGHT });
  out += text(24, 112, "EMPTY CORE", theme.text, 15);
  out += `<rect x="24" y="128" width="${width - 48}" height="${HEIGHT - 206}" fill="none" stroke="${theme.muted}" stroke-dasharray="4 3"/>`;
  out += `<circle cx="${coordinate(cx)}" cy="${cy}" r="46" fill="none" stroke="${theme.muted}" stroke-opacity="0.5" stroke-dasharray="3 5"/>`;
  out += `<circle cx="${coordinate(cx)}" cy="${cy}" r="30" fill="${theme.surface}" stroke="${theme.muted}" stroke-dasharray="3 3"/>`;
  out += `<circle cx="${coordinate(cx)}" cy="${cy}" r="10" fill="none" stroke="${theme.muted}"/>`;
  for (const angle of [0, 60, 120, 180, 240, 300]) {
    const radians = angle * Math.PI / 180;
    const x1 = cx + Math.cos(radians) * 54, y1 = cy + Math.sin(radians) * 54;
    const x2 = cx + Math.cos(radians) * 72, y2 = cy + Math.sin(radians) * 72;
    out += `<path d="M${coordinate(x1)} ${coordinate(y1)}L${coordinate(x2)} ${coordinate(y2)}" fill="none" stroke="${theme.border}" stroke-dasharray="2 3"/>`;
  }
  out += text(36, 154, "UNAVAILABLE", theme.muted, 12);
  out += sceneTextBlock(state.reason, 36, 174, width - 72, { size: 11, lineHeight: 15, ink: theme.muted, maxRows: 3 }).svg;
  out += `<line x1="20" y1="${HEIGHT - 34}" x2="${width - 20}" y2="${HEIGHT - 34}" stroke="${theme.border}" stroke-opacity="0.7"/>`;
  out += text(24, HEIGHT - 14, "SCENE · no live snapshot is shown", theme.muted, 11);
  return `${out}</svg>`;
}

/** Flagship spectacle scene. Project channels, language colours, releases, and CI beacons print no counts or rankings. */
export const reactorScene: SceneDefinition<ReactorModel> = {
  id: "reactor",
  family: "scene",
  budget: "scene",
  supportedPacks: ["survey", "orbital", "spectral", "terminal"],
  supportedMotion: ["none", "subtle", "ambient"],
  buildModel: ({ snapshot }) => buildReactor(snapshot),
  accessibility,
  render: (model, context) => renderReactor(model, context, accessibility(model)),
  renderUnavailable: (state, context, labels) => renderUnavailable(state, context, labels),
};
