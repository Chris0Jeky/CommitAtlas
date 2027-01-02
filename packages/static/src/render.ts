import { calculateContributionMetrics, parseContributionCalendar, selectContributionDisplayCalendar } from "@commit-atlas/core";
import type {
  ContributionSnapshot,
  Freshness,
  PortfolioSnapshot,
  ProfileSnapshot,
  ProjectBoardSnapshot,
  ProjectSnapshot,
} from "@commit-atlas/github";
import {
  renderSceneDefinition, MOTION_BACKEND_DEFAULTS,
  renderActivityCard,
  renderComposition,
  renderAtlasCard,
  renderCadenceCard,
  renderContributionBreakdownCard,
  renderLanguagesCard,
  renderProfileCard,
  renderProjectBoard,
  renderReleasesCard,
  renderRhythmCard,
  renderStreakCard,
  type AtlasCardData,
  type CardDataState,
  type CardSource,
  type ProjectSignal,
  type SceneLensProjection,
} from "@commit-atlas/svg";
import { beaconSnapshot } from "./beacon-input.js";
import type { StaticCardName, StaticConfig } from "./config.js";
import { sceneArtifactName, sceneStillArtifactName, staticCompositions, staticSceneOptions, stillComposition, type SceneArtifactName, type SceneStillArtifactName } from "./scene-config.js";

export type StaticStillArtifactName = "atlas-still.svg" | "atlas-compact-still.svg" | "atlas-wide-still.svg" | "activity-still.svg" | SceneStillArtifactName;
export type StaticArtifactName = `${StaticCardName}.svg` | "atlas-compact.svg" | "atlas-wide.svg" | StaticStillArtifactName | SceneArtifactName;
export type StaticSvgArtifacts = Readonly<Partial<Record<StaticArtifactName, string>>>;

function toCardSource(freshness: Freshness): CardSource {
  if (freshness.mode === "demo" || freshness.source === "synthetic-demo") return "synthetic-demo";
  return freshness.source === "github-profile-html" ? "public-profile" : "public-github";
}

function toCardDataState(freshness: Freshness): CardDataState | undefined {
  return freshness.mode === "partial" || freshness.mode === "stale" || freshness.mode === "unavailable"
    ? freshness.mode
    : undefined;
}

function toCardEvidence(
  freshness: Freshness,
): { readonly source: CardSource; readonly dataState?: CardDataState } {
  const dataState = toCardDataState(freshness);
  return { source: toCardSource(freshness), ...(dataState ? { dataState } : {}) };
}

function worseCardState(contribution: string | undefined, board: string | undefined): CardDataState | undefined {
  const rank = (mode: string | undefined) => mode === "unavailable" ? 3 : mode === "stale" ? 2 : mode === "partial" ? 1 : 0;
  const winner = rank(board) > rank(contribution) ? board : contribution;
  return winner === "partial" || winner === "stale" || winner === "unavailable" ? winner : undefined;
}

export function assembleStaticPortfolio(
  profile: ProfileSnapshot,
  contributions: ContributionSnapshot,
  projects: ProjectBoardSnapshot,
  options: { readonly currentDay?: "closed" | "open" } = {},
): PortfolioSnapshot {
  if (profile.login.toLowerCase() !== contributions.login.toLowerCase()) {
    throw new Error("Portfolio sources refer to different GitHub users");
  }
  const calendar = parseContributionCalendar({ version: 1, days: contributions.days });
  const asOf = calendar.days.at(-1)?.date;
  if (!asOf) throw new Error("GitHub returned an empty contribution calendar");
  const metrics = calculateContributionMetrics(calendar, {
    asOf,
    currentDay: options.currentDay ?? "closed",
    days: calendar.days.length,
    commits: contributions.commits,
    issues: contributions.issues,
    pullRequests: contributions.pullRequests,
    reviews: contributions.reviews,
    breakdownBasis: contributions.breakdownBasis,
  });
  if (!metrics.window.complete) throw new Error("GitHub returned an incomplete contribution window");
  return {
    version: 1,
    profile,
    contributions: { ...contributions, days: calendar.days },
    metrics,
    projects,
    freshness: {
      generatedAt: contributions.freshness.generatedAt,
      source: contributions.freshness.source,
      mode: contributions.freshness.mode,
    },
  };
}

export function renderStaticArtifacts(snapshot: PortfolioSnapshot, config: StaticConfig, lens?: SceneLensProjection): StaticSvgArtifacts {
  const scenes = staticSceneOptions(config);
  const compositions = staticCompositions(config);
  const selected = new Set(config.cards);
  const width = config.layout === "compact" ? 480 : 720;
  const dashboardWidth = config.layout === "compact" ? 480 : 860;
  const common = { theme: config.theme, motion: config.motion } as const;
  const { profile, contributions, metrics, projects } = snapshot;
  const sortedCalendarDays = [...contributions.days].sort((left, right) => left.date.localeCompare(right.date));
  const lastActive = [...sortedCalendarDays].reverse().find((day) => day.count > 0)?.date;
  const artifacts: Partial<Record<StaticArtifactName, string>> = {};

  if (selected.has("atlas")) {
    const atlas = toAtlasCard(snapshot);
    artifacts["atlas.svg"] = renderAtlasCard(atlas, { ...common, width: dashboardWidth });
    if (config.reducedMotion === true) {
      artifacts["atlas-still.svg"] = renderAtlasCard(atlas, { ...common, motion: "none", width: dashboardWidth });
    }
    if (config.responsiveAtlas) {
      const companion = config.layout === "compact" ? "atlas-wide.svg" : "atlas-compact.svg";
      const companionWidth = config.layout === "compact" ? 860 : 480;
      artifacts[companion] = renderAtlasCard(atlas, { ...common, width: companionWidth });
      if (config.reducedMotion === true) {
        const stillCompanion = config.layout === "compact" ? "atlas-wide-still.svg" : "atlas-compact-still.svg";
        artifacts[stillCompanion] = renderAtlasCard(atlas, { ...common, motion: "none", width: companionWidth });
      }
    }
  }
  if (selected.has("profile")) {
    artifacts["profile.svg"] = renderProfileCard({
      name: profile.name?.trim() || profile.login,
      login: profile.login,
      repositories: profile.publicRepositories,
      followers: profile.followers,
      following: profile.following,
      contributions: metrics.total,
      ...toCardEvidence(profile.freshness),
      ...(profile.repositoriesTruncated ? {} : { stars: profile.stars }),
    }, { ...common, width });
  }
  if (selected.has("streak")) {
    artifacts["streak.svg"] = renderStreakCard({
      current: metrics.streak.current,
      ...(metrics.streak.currentThrough ? { currentThrough: metrics.streak.currentThrough } : {}),
      asOf: metrics.window.to,
      longest: metrics.streak.longest,
      windowDays: metrics.window.days,
      boundary: metrics.streak.boundary,
      total: metrics.total,
      activeDays: metrics.activeDays,
      ...toCardEvidence(contributions.freshness),
      ...(lastActive ? { lastActive } : {}),
    }, { ...common, width });
  }
  if (selected.has("activity")) {
    const display = selectContributionDisplayCalendar({ version: 1, days: contributions.days });
    const activity = {
      days: display.days,
      total: display.days.reduce((total, day) => total + day.count, 0),
      periodLabel: `${display.days[0]!.date} → ${display.days.at(-1)!.date}`,
      ...toCardEvidence(contributions.freshness),
    };
    artifacts["activity.svg"] = renderActivityCard(activity, { ...common, width });
    if (config.reducedMotion === true) {
      artifacts["activity-still.svg"] = renderActivityCard(activity, { ...common, motion: "none", width });
    }
  }
  if (selected.has("breakdown")) {
    artifacts["breakdown.svg"] = renderContributionBreakdownCard({
      ...toCardEvidence(contributions.freshness),
      window: { from: metrics.window.from, to: metrics.window.to, days: metrics.window.days },
      breakdown: metrics.breakdown,
      basis: metrics.breakdownBasis,
    }, { ...common, width });
  }
  if (selected.has("rhythm")) {
    artifacts["rhythm.svg"] = renderRhythmCard({
      ...toCardEvidence(contributions.freshness),
      window: { from: metrics.window.from, to: metrics.window.to, days: metrics.window.days },
      activeDays: metrics.activeDays,
      density: metrics.density,
      currentStreak: metrics.streak.current,
      ...(metrics.streak.currentThrough ? { currentStreakThrough: metrics.streak.currentThrough } : {}),
      currentStreakBoundary: metrics.streak.boundary.current,
      trend: {
        buckets: metrics.trend.buckets.map((bucket) => bucket.total),
        recent28Days: metrics.trend.recent28Days,
        previous28Days: metrics.trend.previous28Days,
        changePercent: metrics.trend.changePercent,
        direction: metrics.trend.direction,
      },
      rhythm: metrics.rhythm,
    }, { ...common, width });
  }
  if (selected.has("languages") && !profile.repositoriesTruncated) {
    // Skip when truncated: an unknown language mix must not look like a real result.
    artifacts["languages.svg"] = renderLanguagesCard({
      ...toCardEvidence(profile.freshness),
      languages: profile.primaryLanguages.map((language) => ({ name: language.name, percentage: language.share })),
    }, { ...common, width });
  }
  if (selected.has("projects")) {
    artifacts["projects.svg"] = renderProjectBoard({
      ...toCardEvidence(projects?.freshness ?? snapshot.freshness),
      // Without a board nothing was read, which is not the same as having no projects.
      ...(projects ? {} : { dataState: "unavailable" as const }),
      projects: (projects?.projects ?? []).map(toProjectSignal),
    }, { ...common, width: dashboardWidth });
  }
  if (selected.has("cadence")) {
    artifacts["cadence.svg"] = renderCadenceCard({
      ...toCardEvidence(contributions.freshness),
      days: contributions.days,
    }, { ...common, width });
  }
  if (selected.has("releases")) {
    const projectStates = projects?.projects ?? [];
    const projectsWithReleaseEvidence = projectStates
      .filter((project) => project.releaseState !== "unavailable");
    artifacts["releases.svg"] = renderReleasesCard({
      ...toCardEvidence(projects?.freshness ?? snapshot.freshness),
      releases: projectsWithReleaseEvidence.flatMap((project) => project.release
        ? [{ project: project.name, tag: project.release.tag, publishedAt: project.release.publishedAt }]
        : []),
      projectsObserved: projectsWithReleaseEvidence.length,
      projectsUnavailable: projectStates.length - projectsWithReleaseEvidence.length,
    }, { ...common, width });
  }
  const sceneInputs = (id: string) => ({
    snapshot: id === "identity-beacon" && scenes.identity ? beaconSnapshot(snapshot, config.projects, scenes.identity.focus) : snapshot,
    ...(lens ? { lens } : {}), ...(scenes.identity ? { identity: scenes.identity } : {}),
  });
  const base = {
    theme: config.theme, pack: scenes.pack, motion: config.motion, backend: MOTION_BACKEND_DEFAULTS["github-readme"], instanceNamespace: "static",
  } as const;
  for (const definition of scenes.definitions) {
    const inputs = sceneInputs(definition.id);
    const context = { ...base, layout: config.layout, seed: "" } as const;
    artifacts[sceneArtifactName(definition.id)] = renderSceneDefinition(definition, inputs, context).svg;
    if (config.reducedMotion === true) {
      artifacts[sceneStillArtifactName(definition.id)] = renderSceneDefinition(definition, inputs, { ...context, motion: "none" }).svg;
    }
  }
  for (const composition of compositions) {
    artifacts[sceneArtifactName(composition.id)] = renderComposition(composition, sceneInputs, base).svg;
    if (config.reducedMotion === true) {
      artifacts[sceneStillArtifactName(composition.id)] = renderComposition(stillComposition(composition), sceneInputs, base).svg;
    }
  }
  return artifacts;
}

function toAtlasCard(snapshot: PortfolioSnapshot): AtlasCardData {
  const { profile, contributions, metrics, projects } = snapshot;
  const projectStates = projects?.projects ?? [];
  const evidence = toCardEvidence(snapshot.freshness);
  const dataState = worseCardState(
    worseCardState(snapshot.freshness.mode, projects?.freshness.mode),
    profile.repositoriesTruncated ? "partial" : undefined,
  );
  const passing = projectStates.filter((project) => project.ci.state === "passing").length;
  const attention = projectStates.filter((project) => ["failing", "pending", "stale"].includes(project.ci.state)).length;
  return {
    profile: {
      name: profile.name?.trim() || profile.login,
      login: profile.login,
      repositories: profile.publicRepositories,
      followers: profile.followers,
      ...(profile.repositoriesTruncated ? {} : { stars: profile.stars }),
    },
    window: { from: metrics.window.from, to: metrics.window.to, days: metrics.window.days },
    total: metrics.total,
    activeDays: metrics.activeDays,
    density: metrics.density,
    averagePerDay: metrics.averagePerDay,
    currentStreak: metrics.streak.current,
    ...(metrics.streak.currentThrough ? { currentStreakThrough: metrics.streak.currentThrough } : {}),
    longestStreak: metrics.streak.longest,
    streakBasis: metrics.streak.basis,
    streakBoundary: metrics.streak.boundary,
    peakDay: metrics.peakDay,
    breakdown: metrics.breakdown,
    breakdownBasis: metrics.breakdownBasis,
    trend: {
      buckets: metrics.trend.buckets.map((bucket) => bucket.total),
      recent28Days: metrics.trend.recent28Days,
      previous28Days: metrics.trend.previous28Days,
      changePercent: metrics.trend.changePercent,
      direction: metrics.trend.direction,
    },
    rhythm: metrics.rhythm,
    activity: selectContributionDisplayCalendar({ version: 1, days: contributions.days }).days,
    ...(profile.repositoriesTruncated ? {} : {
      languages: profile.primaryLanguages.map((language) => ({ name: language.name, percentage: language.share })),
    }),
    projects: {
      total: projectStates.length,
      passing,
      attention,
      // The complement, as `toAtlasCard` in lib/portfolio.ts computes it: anything that is not
      // passing or needing attention, including a state this build does not recognize, is unavailable.
      unavailable: projectStates.length - passing - attention,
    },
    generatedAt: snapshot.freshness.generatedAt,
    source: evidence.source,
    ...(dataState ? { dataState } : {}),
  };
}

function toProjectSignal(project: ProjectSnapshot): ProjectSignal {
  return {
    name: project.name,
    lifecycle: project.lifecycle === "maintenance" ? "maintained"
      : project.lifecycle,
    ci: project.ci.state,
    stars: project.stars,
    ...(project.description ? { description: project.description } : {}),
    ...(project.release?.tag ? { version: project.release.tag } : {}),
    ...(project.pushedAt ? { updatedAt: project.pushedAt } : {}),
  };
}
