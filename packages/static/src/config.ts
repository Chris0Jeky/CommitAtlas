import { execFile } from "node:child_process";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { devNull } from "node:os";
import { promisify } from "node:util";
import {
  parseHandle,
  parseManifest,
  type ProjectManifest,
} from "@commit-atlas/core";
import { COMPOSITION_LAYOUTS, type CompositionLayout, type IdentityConfig, type MotionProfile, type SceneComposition, type ScenePack } from "@commit-atlas/svg";
import { MAX_STATIC_COMPOSITIONS, MAX_STATIC_SCENES, STATIC_SCENE_PACKS, staticCompositions, staticSceneOptions } from "./scene-config.js";
import { z } from "zod";
import { configuredBeaconLabels } from "./beacon-input.js";

export const STATIC_CARD_NAMES = [
  "atlas", "profile", "streak", "activity", "breakdown", "rhythm", "languages", "projects",
  "cadence", "releases", "delivery",
] as const;
export type StaticCardName = (typeof STATIC_CARD_NAMES)[number];

const DEFAULT_STATIC_CARD_NAMES: readonly StaticCardName[] = [
  "atlas", "profile", "streak", "activity", "breakdown", "rhythm", "languages", "projects",
  "cadence", "releases",
];

export const STATIC_THEME_NAMES = ["aurora", "midnight", "paper", "ember"] as const;
export type StaticThemeName = (typeof STATIC_THEME_NAMES)[number];

const STATIC_THEME_SCHEMES: Readonly<Record<StaticThemeName, "dark" | "light">> = {
  aurora: "dark",
  midnight: "dark",
  paper: "light",
  ember: "dark",
};

const RelativePathSchema = z.string().trim().min(1).max(240).refine((value) => {
  if (path.isAbsolute(value) || value === ".") return false;
  return !value.replaceAll("\\", "/").split("/").some((part) => part === "." || part === ".." || part === "");
}, "Expected a contained relative path");

const MotionSchema = z.enum(["none", "subtle", "ambient", "cinematic"]);
const RawStaticConfigSchema = z.object({
  version: z.literal(1),
  user: z.string().trim().min(1).max(39),
  theme: z.enum(STATIC_THEME_NAMES).default("aurora"),
  themes: z.array(z.object({
    theme: z.enum(STATIC_THEME_NAMES),
    outputDir: RelativePathSchema,
  }).strict()).max(3).default([]),
  days: z.union([z.number().int().min(7).max(730), z.literal("auto")]).default(365),
  motion: MotionSchema.default("none"),
  layout: z.enum(["wide", "compact"]).default("wide"),
  responsiveAtlas: z.boolean().default(false),
  reducedMotion: z.boolean().default(false),
  outputDir: RelativePathSchema,
  cards: z.array(z.enum(STATIC_CARD_NAMES)).min(1).max(STATIC_CARD_NAMES.length).default([...DEFAULT_STATIC_CARD_NAMES]),
  projects: z.array(z.unknown()).min(1).max(6),
  scenes: z.array(z.string().max(48)).max(MAX_STATIC_SCENES).default([]),
  scenePack: z.enum(STATIC_SCENE_PACKS).default("survey"),
  compositions: z.array(z.object({
    id: z.string().max(48),
    layout: z.enum(COMPOSITION_LAYOUTS as readonly [CompositionLayout, ...CompositionLayout[]]),
    slots: z.array(z.object({
      scene: z.string().max(48),
      motion: MotionSchema.optional(),
      pack: z.enum(STATIC_SCENE_PACKS).optional(),
    }).strict()).min(1).max(8),
  }).strict()).max(MAX_STATIC_COMPOSITIONS).default([]),
  identity: z.unknown().optional(),
  lens: z.object({ path: RelativePathSchema, maxAgeDays: z.number().int().min(1).max(3650).default(45) }).strict().optional(),
  story: z.object({ repo: z.string().trim().min(3).max(140), path: RelativePathSchema }).strict().optional(),
}).strict();

export interface StaticConfig {
  readonly version: 1;
  readonly user: string;
  readonly theme: StaticThemeName;
  readonly themes: readonly StaticThemeVariant[];
  readonly days: number | "auto";
  readonly motion: MotionProfile;
  readonly layout: "wide" | "compact";
  readonly responsiveAtlas: boolean;
  /** Emit motion:none companions for selected Atlas, Activity and scene outputs. Defaults to false. */
  readonly reducedMotion?: boolean;
  readonly outputDir: string;
  readonly cards: readonly StaticCardName[];
  readonly projects: ProjectManifest["projects"];
  readonly scenes?: readonly string[];
  readonly scenePack?: ScenePack;
  /** Named grids of registered scenes, each written as `scene-<id>.svg`. */
  readonly compositions?: readonly SceneComposition[];
  readonly lens?: { readonly path: string; readonly maxAgeDays: number };
  /** Emit `story.json` and `story.html` for one configured project from a tracked history file. */
  readonly story?: { readonly repo: string; readonly path: string };
  readonly identity?: Pick<IdentityConfig, "name" | "tagline"> & { readonly focus?: readonly string[] };
}

export interface StaticThemeVariant {
  readonly theme: StaticThemeName;
  readonly outputDir: string;
}

export interface LoadedStaticConfig {
  readonly root: string;
  readonly configPath: string;
  readonly config: StaticConfig;
}

export function parseStaticConfig(input: unknown): StaticConfig {
  const raw = RawStaticConfigSchema.parse(input);
  const sceneOptions = staticSceneOptions(raw);
  const compositions = staticCompositions(raw);
  const cards = [...new Set(raw.cards)];
  if (cards.length !== raw.cards.length) throw new Error("cards must not contain duplicates");
  if (raw.responsiveAtlas && !cards.includes("atlas")) {
    throw new Error("responsiveAtlas requires atlas in cards");
  }
  const outputDir = raw.outputDir.replaceAll("\\", "/");
  const themes: StaticThemeVariant[] = [];
  const seenThemes = new Set<StaticThemeName>([raw.theme]);
  const seenOutputDirs = new Set<string>([outputDir.toLowerCase()]);
  for (const variant of raw.themes) {
    if (seenThemes.has(variant.theme)) throw new Error("themes must not contain duplicate themes");
    if (STATIC_THEME_SCHEMES[variant.theme] === STATIC_THEME_SCHEMES[raw.theme]) {
      throw new Error("themes must use the opposite colour scheme");
    }
    const variantOutputDir = variant.outputDir.replaceAll("\\", "/");
    const outputKey = variantOutputDir.toLowerCase();
    if (seenOutputDirs.has(outputKey)) throw new Error("themes must use unique outputDir paths");
    seenThemes.add(variant.theme);
    seenOutputDirs.add(outputKey);
    themes.push({ theme: variant.theme, outputDir: variantOutputDir });
  }
  const user = parseHandle({ version: 1, handle: raw.user }).handle;
  const manifest = parseManifest({ version: 1, projects: raw.projects });
  if (manifest.projects.some((project) => project.repo.split("/")[0]?.toLowerCase() !== user)) {
    throw new Error("Every v1 static project must be owned by the configured user");
  }
  let story: StaticConfig["story"];
  if (raw.story) {
    const configured = manifest.projects.find((project) => project.repo.toLowerCase() === raw.story!.repo.toLowerCase());
    if (!configured) throw new Error("story.repo must name a configured project");
    story = { repo: configured.repo, path: raw.story.path.replaceAll("\\", "/") };
  }
  const selectedScenes = [...sceneOptions.definitions.map(({ id }) => id), ...compositions.flatMap(({ slots }) => slots.map(({ scene }) => scene))];
  if (sceneOptions.identity && selectedScenes.includes("identity-beacon")) {
    configuredBeaconLabels(manifest.projects, sceneOptions.identity.focus);
  }
  return {
    version: 1,
    user,
    theme: raw.theme,
    themes,
    days: raw.days,
    motion: raw.motion,
    layout: raw.layout,
    responsiveAtlas: raw.responsiveAtlas,
    reducedMotion: raw.reducedMotion,
    outputDir,
    cards,
    projects: manifest.projects,
    scenes: sceneOptions.definitions.map(({ id }) => id),
    scenePack: sceneOptions.pack,
    compositions,
    ...(raw.lens ? { lens: { path: raw.lens.path.replaceAll("\\", "/"), maxAgeDays: raw.lens.maxAgeDays } } : {}),
    ...(story ? { story } : {}),
    ...(sceneOptions.identity ? { identity: sceneOptions.identity } : {}),
  };
}

export async function loadStaticConfig(cwd: string, configPath = ".commitatlas.json"): Promise<LoadedStaticConfig> {
  const root = await realpath(cwd);
  const resolved = await resolveContainedPath(root, configPath, { mustExist: true, label: "config" });
  await assertTracked(root, resolved);
  const metadata = await stat(resolved);
  if (!metadata.isFile() || metadata.size > 64 * 1024) throw new Error("config must be a regular JSON file below 64 KiB");
  let input: unknown;
  try {
    input = JSON.parse(await readFile(resolved, "utf8"));
  } catch {
    throw new Error("config must contain valid UTF-8 JSON");
  }
  return { root, configPath: resolved, config: parseStaticConfig(input) };
}

export async function resolveContainedPath(
  root: string,
  relativePath: string,
  options: { readonly mustExist: boolean; readonly label: string },
): Promise<string> {
  if (path.isAbsolute(relativePath)) throw new Error(`${options.label} path must be relative`);
  const normalized = relativePath.replaceAll("\\", "/");
  if (normalized === "." || normalized.split("/").some((part) => part === "." || part === ".." || part === "")) {
    throw new Error(`${options.label} path must stay inside the repository`);
  }
  const target = path.resolve(root, relativePath);
  assertInside(root, target, options.label);
  await assertNoSymlinkComponents(root, target, options.mustExist, options.label);
  return target;
}

function assertInside(root: string, target: string, label: string): void {
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) {
    throw new Error(`${label} path must stay inside the repository`);
  }
}

async function assertNoSymlinkComponents(root: string, target: string, mustExist: boolean, label: string): Promise<void> {
  const relative = path.relative(root, target);
  const parts = relative.split(path.sep);
  let current = root;
  for (let index = 0; index < parts.length; index += 1) {
    current = path.join(current, parts[index]!);
    try {
      const metadata = await lstat(current);
      if (metadata.isSymbolicLink()) throw new Error("Repository paths must not traverse symbolic links");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        if (!mustExist) return;
        throw new Error(`${label} path does not exist`);
      }
      throw error;
    }
  }
}

export async function assertTracked(root: string, file: string): Promise<void> {
  const relative = path.relative(root, file).replaceAll("\\", "/");
  try {
    // A caller's alternate index/repository/config cannot prove this worktree's tracking.
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) if (key.toUpperCase().startsWith("GIT_")) delete env[key];
    env.GIT_CONFIG_NOSYSTEM = "1";
    // Git for Windows rejects the Win32 device namespace form Node returns (`\\.\nul`).
    env.GIT_CONFIG_GLOBAL = process.platform === "win32" ? "NUL" : devNull;
    await promisify(execFile)("git", ["-C", root, "--literal-pathspecs", "ls-files", "--error-unmatch", "--", relative], {
      windowsHide: true, env,
    });
  } catch {
    throw new Error("config must be tracked by the current Git repository");
  }
}
