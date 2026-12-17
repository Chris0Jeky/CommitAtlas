import {
  calculateContributionMetrics,
  parseContributionCalendar,
  selectContributionDisplayCalendar,
} from "@/packages/core/src/index";
import { GitHubClient, GitHubApiError } from "./github/client";
import { demoContributions, demoProfile, demoProjects } from "./github/demo";
import type {
  PortfolioSnapshot,
  ProfileSnapshot,
  ContributionSnapshot,
  ProjectBoardSnapshot,
  ProjectLifecycle,
  ProjectWorkflow,
} from "./github/types";
import type { AtlasCardData, CardDataState, CardSource } from "@/packages/svg/src/index";

export interface PortfolioRequest {
  user: string;
  days: number | "auto";
  demo: boolean;
  token?: string;
  repositories?: readonly string[];
  lifecycles?: ReadonlyMap<string, ProjectLifecycle>;
  workflows?: ReadonlyMap<string, ProjectWorkflow>;
}

/**
 * Build the credential-free synthetic snapshot synchronously so page shells can
 * finish in one render pass instead of waiting on a resolved promise boundary.
 */
export function buildDemoPortfolioSnapshot(
  request: Omit<PortfolioRequest, "demo" | "token">,
): PortfolioSnapshot {
  const repositories = request.repositories ?? [];
  const lifecycles = request.lifecycles ?? new Map<string, ProjectLifecycle>();
  const workflows = request.workflows ?? new Map<string, ProjectWorkflow>();
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date(`${today}T00:00:00.000Z`);
  return assemblePortfolioSnapshot(
    demoProfile(request.user, now),
    demoContributions(request.user, request.days, now),
    repositories.length > 0 ? demoProjects(request.user, repositories, lifecycles, workflows, now) : null,
    { currentDay: "open" },
  );
}

export async function fetchPortfolioSnapshot(request: PortfolioRequest): Promise<PortfolioSnapshot> {
  if (request.demo) return buildDemoPortfolioSnapshot(request);
  const repositories = request.repositories ?? [];
  const lifecycles = request.lifecycles ?? new Map<string, ProjectLifecycle>();
  const workflows = request.workflows ?? new Map<string, ProjectWorkflow>();

  const client = new GitHubClient({ token: request.token });
  const [profile, contributions, projects] = await Promise.all([
    client.fetchProfile(request.user),
    request.token
      ? client.fetchContributions(request.user, request.days)
      : client.fetchPublicProfileContributions(request.user, request.days),
    repositories.length > 0
      ? client.fetchProjects(request.user, repositories, lifecycles, workflows)
      : Promise.resolve(null),
  ]);
  return assemblePortfolioSnapshot(profile, contributions, projects, { currentDay: "open" });
}

export function assemblePortfolioSnapshot(
  profile: ProfileSnapshot,
  contributions: ContributionSnapshot,
  projects: ProjectBoardSnapshot | null = null,
  options: { readonly currentDay?: "closed" | "open" } = {},
): PortfolioSnapshot {
  if (profile.login.toLowerCase() !== contributions.login.toLowerCase()) {
    throw new GitHubApiError("invalid_response", "Portfolio sources refer to different GitHub users");
  }
  let calendar: ReturnType<typeof parseContributionCalendar>;
  try {
    calendar = parseContributionCalendar({ version: 1, days: contributions.days });
  } catch {
    throw new GitHubApiError("invalid_response", "GitHub returned an invalid contribution calendar");
  }
  const asOf = calendar.days.at(-1)?.date;
  if (!asOf) throw new GitHubApiError("invalid_response", "GitHub returned an empty contribution calendar");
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
  if (!metrics.window.complete) {
    throw new GitHubApiError("invalid_response", "GitHub returned an incomplete contribution window");
  }
  return {
    version: 1,
    profile,
    contributions,
    metrics,
    projects,
    freshness: {
      generatedAt: contributions.freshness.generatedAt,
      source: contributions.freshness.source,
      mode: contributions.freshness.mode,
    },
  };
}

function toCardEvidence(
  freshness: PortfolioSnapshot["freshness"],
): { readonly source: CardSource; readonly dataState?: CardDataState } {
  const source: CardSource = freshness.mode === "demo" || freshness.source === "synthetic-demo"
    ? "synthetic-demo"
    : freshness.source === "github-profile-html" ? "public-profile" : "public-github";
  const dataState = degradedMode(freshness.mode);
  return { source, ...(dataState ? { dataState } : {}) };
}

function degradedMode(mode: string | undefined): CardDataState | undefined {
  return mode === "partial" || mode === "stale" || mode === "unavailable" ? mode : undefined;
}

/** Atlas draws project CI on the same card as the contribution window, so a worse board must show. */
function worseCardState(contribution: string | undefined, board: string | undefined): CardDataState | undefined {
  const rank = (mode: string | undefined) => mode === "unavailable" ? 3 : mode === "stale" ? 2 : mode === "partial" ? 1 : 0;
  return degradedMode(rank(board) > rank(contribution) ? board : contribution);
}

export function toAtlasCard(snapshot: PortfolioSnapshot): AtlasCardData {
  const { profile, contributions, metrics, projects } = snapshot;
  const projectStates = projects?.projects ?? [];
  const evidence = toCardEvidence(snapshot.freshness);
  const dataState = worseCardState(
    worseCardState(snapshot.freshness.mode, projects?.freshness.mode),
    profile.repositoriesTruncated ? "partial" : undefined,
  );
  const passing = projectStates.filter((project) => project.ci.state === "passing").length;
  const attention = projectStates.filter((project) => project.ci.state === "failing" || project.ci.state === "pending" || project.ci.state === "stale").length;
  const unavailable = projectStates.length - passing - attention;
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
    ...(projects ? { projects: { total: projectStates.length, passing, attention, unavailable } } : {}),
    generatedAt: snapshot.freshness.generatedAt,
    source: evidence.source,
    ...(dataState ? { dataState } : {}),
  };
}
