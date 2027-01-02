import { MotionPlan } from "./motion/compiler.js";
import type { MotionBackend, MotionTarget } from "./motion/profile.js";
import type { CompiledMotionPlan } from "./motion/types.js";
import { motionNumber as n } from "./motion/types.js";
import type { SceneXmlDocument } from "./scene-svg.js";

export const CARD_MOTION_KINDS = [
  "profile", "streak", "breakdown", "rhythm", "languages", "projects", "cadence", "releases",
] as const;
export type CardMotionKind = typeof CARD_MOTION_KINDS[number];

export interface CardMotionGeometry {
  readonly kind: CardMotionKind;
  readonly namespace: string;
  readonly backend: MotionBackend;
  /** Defaults to the GitHub README target when omitted. */
  readonly target?: MotionTarget;
  readonly width: number;
  readonly height: number;
  readonly ink: string;
  readonly edge: string;
  /** Sorted zero-based project tile indices; only `projects` uses this field. */
  readonly pending?: readonly number[];
  /** Sorted zero-based weekday indices that share the largest total; only `cadence` uses this field. */
  readonly busiest?: readonly number[];
}

const IDENTITY = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/u;
const COLOR = /^#[0-9a-f]{6}$/iu;
const PROJECT_STATES = /^(?:[0-5](?:,[0-5])*)$/u;
const WEEKDAYS = /^(?:[0-6](?:,[0-6])*)$/u;

function sceneId(kind: CardMotionKind): string {
  return `card-${kind}`;
}

function validate(geometry: CardMotionGeometry): { pending: readonly number[]; busiest: readonly number[] } {
  if (!CARD_MOTION_KINDS.includes(geometry.kind)) throw new Error("Invalid card motion kind");
  if (typeof geometry.namespace !== "string" || !IDENTITY.test(geometry.namespace)) throw new Error("Invalid card motion namespace");
  if (geometry.backend !== "css" && geometry.backend !== "smil") throw new Error("Invalid card motion backend");
  for (const value of [geometry.width, geometry.height]) {
    if (!Number.isInteger(value) || value < 1 || value > 2000) throw new Error("Invalid card motion geometry");
  }
  if (!COLOR.test(geometry.ink) || !COLOR.test(geometry.edge)) throw new Error("Invalid card motion colour");
  const pending = geometry.pending ?? [];
  if (geometry.kind !== "projects" && pending.length > 0) throw new Error("Unexpected pending targets on card motion");
  if (geometry.kind === "projects") {
    for (let index = 0; index < pending.length; index += 1) {
      const value = pending[index]!;
      if (!Number.isInteger(value) || value < 0 || value > 5 || (index > 0 && value <= pending[index - 1]!)) {
        throw new Error("Invalid pending targets on card motion");
      }
    }
  }
  const busiest = geometry.busiest ?? [];
  if (geometry.kind !== "cadence" && busiest.length > 0) throw new Error("Unexpected busiest days on card motion");
  busiest.forEach((value, index) => {
    if (!Number.isInteger(value) || value < 0 || value > 6 || (index > 0 && value <= busiest[index - 1]!)) {
      throw new Error("Invalid busiest days on card motion");
    }
  });
  return { pending, busiest };
}

function cadencePointer(width: number, day: number) {
  const barWidth = (width - 68 - 14 * 6) / 7;
  return { cx: 34 + day * (barWidth + 14) + barWidth / 2, cy: 64 };
}

function breakdownGeometry(width: number) {
  const barX = Math.min(174, Math.max(136, width * 0.24));
  const barWidth = Math.max(40, width - barX - 106);
  return { barX, barWidth };
}

function rhythmGeometry(width: number) {
  const compact = width < 600;
  const radius = compact ? 42 : 43;
  return { radius, cx: compact ? 91 : 88, cy: compact ? 120 : 112 };
}

function projectsGeometry(width: number, index: number) {
  const columns = width >= 620 ? 2 : 1;
  const cardWidth = (width - 48 - (columns - 1) * 12) / columns;
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    cx: 24 + column * (cardWidth + 12) + cardWidth - 19,
    cy: 50 + row * 90 + 20,
  };
}

function addApplications(plan: MotionPlan, geometry: CardMotionGeometry, pending: readonly number[], busiest: readonly number[]): void {
  const g = geometry;
  if (g.kind === "profile") {
    plan.add({ primitive: "sweep", target: "beam", decorative: true, params: { x: Math.max(0, g.width - 100) } });
  } else if (g.kind === "streak") {
    plan.add({ primitive: "scan", target: "marker", decorative: true, params: { x: Math.max(0, g.width / 2 - 22 - 34), steps: 15 } });
  } else if (g.kind === "breakdown") {
    plan.add({ primitive: "sweep", target: "scanner", decorative: true, params: { x: Math.max(0, breakdownGeometry(g.width).barWidth - 1.5) } });
  } else if (g.kind === "rhythm") {
    const { cx, cy } = rhythmGeometry(g.width);
    plan.add({ primitive: "breathe", target: "halo", decorative: true, params: { cx, cy } });
  } else if (g.kind === "languages") {
    plan.add({ primitive: "sweep", target: "glint", decorative: true, params: { x: Math.max(0, g.width - 112) } });
  } else if (g.kind === "projects") {
    for (const index of pending) {
      plan.add({
        primitive: "pulse", target: `lamp${index}`, decorative: true, loopGroup: "pending",
        params: { state: "pending", minOpacity: 0.45 },
      });
    }
  } else if (g.kind === "cadence") {
    // A mark over a day says something about that day, so it stands on the busiest and never travels.
    for (const day of busiest) {
      plan.add({ primitive: "breathe", target: `pointer${day}`, decorative: true, loopGroup: "busiest", params: cadencePointer(g.width, day) });
    }
  } else {
    plan.add({ primitive: "breathe", target: "latest", decorative: true, params: { cx: 114, cy: 84 } });
  }
}

function staticShapes(geometry: CardMotionGeometry): string {
  const { width, height, edge } = geometry;
  if (geometry.kind === "streak") {
    const left = 34;
    const right = width / 2 - 22;
    const span = Math.max(0, right - left);
    const top = Math.max(124, height - 34);
    const bottom = height - 22;
    const range = Math.max(0.75, bottom - top);
    let major = `M${n(left)} ${n(bottom)}V${n(bottom - range)}`;
    let minor = "";
    for (let index = 1; index < 16; index += 1) {
      const x = left + span * index / 15;
      if (index % 4 === 0) major += `M${n(x)} ${n(bottom)}V${n(bottom - range)}`;
      else minor += `M${n(x)} ${n(bottom)}V${n(bottom - Math.max(2, range * 0.55))}`;
    }
    return `<g aria-hidden="true"><path d="M${n(left)} ${n(bottom + 0.5)}H${n(right)}" stroke="${edge}" stroke-width="0.75" opacity="0.8"/>` +
      `<path d="${major}" stroke="${edge}" stroke-width="1" opacity="0.9"/><path d="${minor}" stroke="${edge}" stroke-width="0.75" opacity="0.6"/></g>`;
  }
  if (geometry.kind === "rhythm") {
    const { radius, cx, cy } = rhythmGeometry(width);
    let major = "";
    let minor = "";
    for (let index = 0; index < 24; index += 1) {
      const angle = index / 24 * Math.PI * 2 - Math.PI / 2;
      const isMajor = index % 6 === 0;
      const inner = radius + 10.5;
      const outer = inner + (isMajor ? 4 : 2.5);
      const segment = `M${n(cx + Math.cos(angle) * inner)} ${n(cy + Math.sin(angle) * inner)}L${n(cx + Math.cos(angle) * outer)} ${n(cy + Math.sin(angle) * outer)}`;
      if (isMajor) major += segment;
      else minor += segment;
    }
    return `<g aria-hidden="true"><path d="${major}" stroke="${edge}" stroke-width="1" opacity="0.85"/><path d="${minor}" stroke="${edge}" stroke-width="0.75" opacity="0.55"/></g>`;
  }
  return "";
}

function targetShapes(geometry: CardMotionGeometry, target: string, bindingId: string): string {
  const { width, height, ink } = geometry;
  const { kind } = geometry;
  if (kind === "profile") {
    const gradient = `${bindingId}-fill`;
    return `<defs><linearGradient id="${gradient}"><stop stop-color="${ink}" stop-opacity="0"/><stop offset="0.5" stop-color="${ink}" stop-opacity="0.16"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient></defs>` +
      `<rect x="22" y="24" width="56" height="${n(Math.max(20, height - 48))}" fill="url(#${gradient})"/>`;
  }
  if (kind === "streak") {
    const bottom = height - 22;
    return `<rect x="30" y="${n(bottom + 2)}" width="8" height="2" rx="1" fill="${ink}"/>`;
  }
  if (kind === "breakdown") {
    const { barX } = breakdownGeometry(width);
    return `<line x1="${n(barX)}" y1="82" x2="${n(barX)}" y2="170" stroke="${ink}" stroke-width="1.2" opacity="0.7"/>`;
  }
  if (kind === "rhythm") {
    const { radius, cx, cy } = rhythmGeometry(width);
    return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(radius + 8)}" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="2 5" opacity="0.65"/>`;
  }
  if (kind === "languages") {
    const gradient = `${bindingId}-fill`;
    return `<defs><linearGradient id="${gradient}"><stop stop-color="${ink}" stop-opacity="0"/><stop offset="0.5" stop-color="${ink}" stop-opacity="0.28"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient></defs>` +
      `<rect x="34" y="68" width="44" height="12" fill="url(#${gradient})"/>`;
  }
  if (kind === "projects") {
    const { cx, cy } = projectsGeometry(width, Number(target.slice(4)));
    return `<circle cx="${n(cx)}" cy="${n(cy)}" r="8.5" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="2 2" opacity="0.85"/>`;
  }
  if (kind === "cadence") {
    const { cx, cy } = cadencePointer(width, Number(target.slice(7)));
    return `<path d="M${n(cx)} ${n(cy + 3)}l3.5 -6h-7z" fill="${ink}" opacity="0.85"/>`;
  }
  return `<path d="M114 79l5 5-5 5-5-5z" fill="none" stroke="${ink}" stroke-width="1" opacity="0.9"/><circle cx="114" cy="84" r="1.5" fill="${ink}"/>`;
}

/** One bounded decorative ambient texture for a standalone instrument card. */
export function cardMotion(geometry: CardMotionGeometry, active: boolean): {
  readonly fragment: string;
  readonly compiled: CompiledMotionPlan;
  readonly plan: MotionPlan;
} {
  const { pending, busiest } = validate(geometry);
  const target = geometry.target ?? "github-readme";
  const plan = new MotionPlan({
    instanceNamespace: geometry.namespace,
    sceneId: sceneId(geometry.kind),
    family: "instrument",
    profile: active ? "ambient" : "none",
    target,
    backend: geometry.backend,
  });
  addApplications(plan, geometry, pending, busiest);
  const compiled = plan.compile();
  let fragment = `<g data-card-motion="${geometry.kind}" data-motion-namespace="${geometry.namespace}" data-motion-backend="${geometry.backend}"` +
    (target !== "github-readme" ? ` data-motion-target="${target}"` : "") +
    ` data-motion-width="${geometry.width}" data-motion-height="${geometry.height}" data-motion-ink="${geometry.ink}" data-motion-edge="${geometry.edge}"` +
    (geometry.kind === "projects" && pending.length > 0 ? ` data-motion-pending="${pending.join(",")}"` : "") +
    (geometry.kind === "cadence" ? ` data-motion-busiest="${busiest.join(",")}"` : "") + ">";
  fragment += staticShapes(geometry);
  for (const binding of compiled.bindings) {
    fragment += `<g id="${binding.id}" class="${binding.className}" aria-hidden="true">${binding.children}${targetShapes(geometry, binding.target, binding.id)}</g>`;
  }
  return { fragment: `${fragment}</g>`, compiled, plan };
}

function integerAttribute(raw: string | undefined, name: string): number {
  if (!raw || !/^[1-9]\d*$/u.test(raw)) throw new Error(`Unsupported card motion ${name}`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 2000 || String(value) !== raw) throw new Error(`Unsupported card motion ${name}`);
  return value;
}

function colorAttribute(raw: string | undefined, name: string): string {
  if (!raw || !COLOR.test(raw)) throw new Error(`Unsupported card motion ${name}`);
  return raw;
}

/** Rebuild the exact compiler output from renderer-owned geometry; mutations fail closed. */
export function measureCardAmbientMotion(document: SceneXmlDocument, kind: string): CompiledMotionPlan | undefined {
  const containers = document.nodes.filter(node => node.attrs["data-card-motion"] !== undefined);
  if (!containers.length) return undefined;
  if (containers.length !== 1 || !CARD_MOTION_KINDS.includes(kind as CardMotionKind)) throw new Error("Unsupported card motion contract");
  const container = containers[0]!;
  if (container.name !== "g" || container.attrs["data-card-motion"] !== kind) throw new Error("Unsupported card motion contract");
  const parent = document.nodes.find(node => node.children.includes(container));
  if (parent?.attrs.class !== "card-enter" || !document.root.children.includes(parent)) {
    throw new Error("Unsupported card motion placement");
  }
  if (document.nodes.some(node => node.name === "use")) throw new Error("Unsupported cloned card motion target");
  const attrs = container.attrs;
  const namespace = attrs["data-motion-namespace"];
  if (!namespace || !IDENTITY.test(namespace)) throw new Error("Unsupported card motion namespace");
  const backend = attrs["data-motion-backend"];
  if (backend !== "css" && backend !== "smil") throw new Error("Unsupported card motion backend");
  const rawTarget = attrs["data-motion-target"];
  if (rawTarget !== undefined && rawTarget !== "web" && rawTarget !== "studio") throw new Error("Unsupported card motion target");
  const target = rawTarget ?? "github-readme";
  const width = integerAttribute(attrs["data-motion-width"], "width");
  const height = integerAttribute(attrs["data-motion-height"], "height");
  const ink = colorAttribute(attrs["data-motion-ink"], "ink");
  const edge = colorAttribute(attrs["data-motion-edge"], "edge");
  let pending: number[] | undefined;
  if (kind === "projects") {
    const rawPending = attrs["data-motion-pending"];
    pending = [];
    if (rawPending !== undefined && rawPending !== "") {
      if (!PROJECT_STATES.test(rawPending)) throw new Error("Unsupported card motion pending targets");
      pending = rawPending.split(",").map(Number);
    }
  } else if (attrs["data-motion-pending"] !== undefined) throw new Error("Unsupported card motion pending targets");
  let busiest: number[] | undefined;
  const rawBusiest = attrs["data-motion-busiest"];
  if (kind === "cadence") {
    if (rawBusiest === undefined || (rawBusiest !== "" && !WEEKDAYS.test(rawBusiest))) throw new Error("Unsupported card motion busiest days");
    busiest = rawBusiest === "" ? [] : rawBusiest.split(",").map(Number);
  } else if (rawBusiest !== undefined) throw new Error("Unsupported card motion busiest days");
  const styles = document.nodes.filter(node => node.name === "style");
  const animations = document.nodes.filter(node => /^(?:animate|set)/u.test(node.name));
  const sid = sceneId(kind as CardMotionKind);
  const prefix = `ca-${namespace.length}-${namespace}-${sid.length}-${sid}-`;
  const hasCompilerStyle = styles.some(node => node.raw.includes(prefix));
  const active = animations.length > 0 || hasCompilerStyle;
  const rebuilt = cardMotion({ kind: kind as CardMotionKind, namespace, backend, target, width, height, ink, edge, ...(pending ? { pending } : {}), ...(busiest ? { busiest } : {}) }, active);
  if (container.raw !== rebuilt.fragment) throw new Error("Unsupported card motion contract or wrapper");
  if (active) {
    if (styles.length !== (rebuilt.compiled.style ? 1 : 0) || styles.some(node => node.raw !== rebuilt.compiled.style)) {
      throw new Error("Unsupported card motion contract or stylesheet");
    }
    if (animations.map(node => node.raw).join("") !== rebuilt.compiled.bindings.map(binding => binding.children).join("")) {
      throw new Error("Unsupported card motion contract or animation");
    }
  }
  for (const binding of rebuilt.compiled.bindings) {
    if (document.nodes.filter(node => node.attrs.id === binding.id).length !== 1 ||
        document.nodes.filter(node => node.attrs.class?.split(/\s+/u).includes(binding.className)).length !== 1) {
      throw new Error("Unsupported duplicate card motion binding");
    }
  }
  return rebuilt.compiled;
}
