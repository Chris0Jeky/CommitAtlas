import { encodeWorkflowMapComponent, isWorkflowIdentity } from "@/lib/github/workflow-map";

/** One evidence window for collection, preview configuration, card URLs, and README output. */
export const STUDIO_PREVIEW_DAYS = 365;

export type StudioCardKind =
  | "atlas"
  | "profile"
  | "streak"
  | "breakdown"
  | "rhythm"
  | "activity"
  | "languages"
  | "projects";
export type StudioProjectSurface = "json" | "svg";

import type { HostedMotionProfile, ScenePack } from "@/packages/svg/src/index";

export interface StudioProjectInput {
  repo: string;
  lifecycle: string;
  workflow?: string;
}

/** Closed pack enum the hosted scene route accepts. Survey is the canonical default. */
export const STUDIO_SCENE_PACKS = ["survey", "orbital", "spectral", "terminal"] as const;

/** The public allowlist is shared without importing renderers into the browser. */
export { HOSTED_SCENE_IDS as STUDIO_SCENE_IDS, HOSTED_SCENE_LABELS as STUDIO_SCENE_LABELS,
  HOSTED_SCENE_PACKS as STUDIO_SCENE_SUPPORTED_PACKS, isDrawnScenePack } from "@/lib/hosted-scene-catalog";
import { HOSTED_SCENE_IDS as STUDIO_SCENE_IDS } from "@/lib/hosted-scene-catalog";

/** GitHub handle rule shared with the Studio preview gate. */
export const STUDIO_HANDLE_PATTERN = /^(?!.*--)[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;

export function isValidStudioOwner(owner: string): boolean {
  return STUDIO_HANDLE_PATTERN.test(owner.trim());
}

/**
 * Workflow form input: blank (after trim) means "not configured" and is sent as nothing;
 * anything else must satisfy the same identity rule the projects API enforces.
 */
export function isValidStudioWorkflowInput(workflow: string): boolean {
  const trimmed = workflow.trim();
  return trimmed === "" || isWorkflowIdentity(trimmed);
}

/** Pre-preview Source destination. Null when the owner handle is invalid. */
export function buildStudioSourceUrl(owner: string, repo: string): string | null {
  const login = owner.trim();
  const name = repo.trim();
  if (!login || !name) return null;
  if (!isValidStudioOwner(login)) return null;
  return `https://github.com/${login}/${encodeURIComponent(name)}`;
}

export interface StudioRouteOptions {
  owner: string;
  theme: string;
  demo: boolean;
  days?: number;
  motion?: HostedMotionProfile;
  layout?: "wide" | "compact";
  projects?: StudioProjectInput[];
  pack?: ScenePack;
  scenes?: readonly string[];
  /** Studio previews request the indefinite-loop Studio timing policy; README embeds keep the bounded default. */
  target?: "studio";
}

const STUDIO_QUERY_CARDS: readonly StudioCardKind[] = [
  "atlas", "profile", "streak", "breakdown", "rhythm", "activity", "languages", "projects",
];

/** Apply a gallery link only for cards and scenes the Studio checkboxes can select. */
export function studioSelectionFromQuery(search: string): { card: StudioCardKind | null; scene: string | null } {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const card = params.get("card");
  const scene = params.get("scene");
  return {
    card: card !== null && (STUDIO_QUERY_CARDS as readonly string[]).includes(card) ? card as StudioCardKind : null,
    scene: scene !== null && (STUDIO_SCENE_IDS as readonly string[]).includes(scene) ? scene : null,
  };
}

export function buildStudioConfigurationKey(options: StudioRouteOptions): string {
  return JSON.stringify({
    owner: options.owner.trim(),
    theme: options.theme,
    demo: options.demo,
    days: options.days ?? null,
    motion: options.motion ?? "subtle",
    layout: options.layout ?? "wide",
    pack: options.pack ?? "survey",
    scenes: [...(options.scenes ?? [])].sort(),
    projects: (options.projects ?? [])
      .filter((project) => project.repo.trim())
      .map((project) => ({
        repo: project.repo.trim(),
        lifecycle: project.lifecycle,
        workflow: project.workflow?.trim() ?? "",
      })),
  });
}

export function resolveStudioBaseUrl(
  currentConfigurationKey: string,
  validatedPreview: { key: string; origin: string } | null,
  placeholder: string,
): string {
  return isStudioPreviewCurrent(currentConfigurationKey, validatedPreview)
    ? validatedPreview.origin
    : placeholder;
}

export function isStudioPreviewCurrent<T extends { key: string }>(
  currentConfigurationKey: string,
  validatedPreview: T | null,
): validatedPreview is T {
  return validatedPreview?.key === currentConfigurationKey;
}

export function isCopyableStudioOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    const hostname = url.hostname.toLowerCase();
    return url.protocol === "https:"
      && !["localhost", "127.0.0.1", "[::1]"].includes(hostname)
      && !hostname.endsWith(".local");
  } catch {
    return false;
  }
}

const cardPaths: Record<Exclude<StudioCardKind, "projects">, string> = {
  atlas: "/api/v1/cards/atlas.svg",
  profile: "/api/v1/cards/profile.svg",
  streak: "/api/v1/cards/streak.svg",
  breakdown: "/api/v1/cards/breakdown.svg",
  rhythm: "/api/v1/cards/rhythm.svg",
  activity: "/api/v1/cards/activity.svg",
  languages: "/api/v1/cards/languages.svg",
};

export function buildStudioRouteUrl(
  kind: StudioCardKind,
  options: StudioRouteOptions,
  projectSurface: StudioProjectSurface = "svg",
): string {
  const query = new URLSearchParams();
  const owner = options.owner.trim();
  const projects = options.projects ?? [];

  if (kind === "projects" || kind === "atlas") {
    query.set(kind === "projects" ? "owner" : "user", owner);
    const named = projects.filter((project) => project.repo.trim());
    if (kind === "projects" || named.length > 0) {
      query.set("repos", named.map((project) => project.repo.trim()).join(","));
      query.set("states", named.map((project) => `${project.repo.trim()}:${project.lifecycle}`).join(","));
    }
    const workflows = named
      .map((project) => {
        const repo = project.repo.trim();
        const workflow = project.workflow?.trim() ?? "";
        return repo && workflow ? `${repo}:${encodeWorkflowMapComponent(workflow)}` : null;
      })
      .filter((workflow): workflow is string => Boolean(workflow));
    if (workflows.length > 0) query.set("workflows", workflows.join(","));
  } else {
    query.set("user", owner);
  }

  query.set("demo", String(options.demo));
  if (kind !== "projects" || projectSurface === "svg") query.set("theme", options.theme);
  if (kind === "atlas") {
    if (options.days !== undefined) query.set("days", String(options.days));
    query.set("motion", options.motion ?? "subtle");
    query.set("layout", options.layout ?? "wide");
  }
  if ((kind === "streak" || kind === "activity" || kind === "breakdown" || kind === "rhythm") && options.days !== undefined) {
    query.set("days", String(options.days));
  }
  if (kind !== "atlas" && (kind !== "projects" || projectSurface === "svg")) {
    query.set("motion", options.motion ?? "none");
  }
  if (options.target === "studio" && (kind !== "projects" || projectSurface === "svg")) query.set("target", "studio");

  const path = kind === "projects"
    ? projectSurface === "json" ? "/api/v1/projects" : "/api/v1/projects.svg"
    : cardPaths[kind];
  return `${path}?${query.toString()}`;
}

/** Canonical scene URL. Defaults the route omits stay omitted so the preview does not redirect. */
export function buildStudioSceneUrl(id: string, options: StudioRouteOptions): string {
  if (!(STUDIO_SCENE_IDS as readonly string[]).includes(id)) throw new Error(`unknown studio scene: ${id}`);
  const query = new URLSearchParams();
  const owner = options.owner.trim();
  const projects = (options.projects ?? [])
    .map((project) => ({
      repo: project.repo.trim(),
      lifecycle: project.lifecycle,
      workflow: project.workflow?.trim() ?? "",
    }))
    .filter((project) => project.repo);
  query.set("user", owner);
  if (projects.length > 0) {
    query.set("repos", projects.map((project) => project.repo).join(","));
    query.set("states", projects.map((project) => `${project.repo}:${project.lifecycle}`).join(","));
    const workflows = projects
      .filter((project) => project.workflow)
      .map((project) => `${project.repo}:${encodeWorkflowMapComponent(project.workflow)}`);
    if (workflows.length > 0) query.set("workflows", workflows.join(","));
  }
  query.set("demo", String(options.demo));
  if (options.theme !== "aurora") query.set("theme", options.theme);
  if (options.days !== undefined && options.days !== 365) query.set("days", String(options.days));
  if ((options.motion ?? "none") !== "none") query.set("motion", options.motion ?? "none");
  if ((options.layout ?? "wide") !== "wide") query.set("layout", options.layout ?? "wide");
  if ((options.pack ?? "survey") !== "survey") query.set("pack", options.pack ?? "survey");
  if (options.target === "studio") query.set("target", "studio");
  return `/api/v1/scenes/${id}.svg?${query.toString()}`;
}
