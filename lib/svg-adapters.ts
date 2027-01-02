import {
  calculateActivitySeries,
  calculateContributionMetrics,
  calculateStreaks,
  parseContributionCalendar,
  selectContributionDisplayCalendar,
  type ContributionCalendar,
} from "@/packages/core/src/index";
import type {
  ActivityCardData,
  CardDataState,
  CardSource,
  ContributionBreakdownCardData,
  LanguagesCardData,
  ProfileCardData,
  ProjectBoardData,
  ProjectSignal,
  RhythmCardData,
  SceneInputs,
  StreakCardData,
} from "@/packages/svg/src/index";
import { demoLensProjection } from "./lens-projection";
import { toSvgCiState, toSvgLifecycle } from "./github/adapters";
import { GitHubApiError } from "./github/client";
import type {
  ContributionSnapshot,
  Freshness,
  ProfileSnapshot,
  PortfolioSnapshot,
  ProjectBoardSnapshot,
  ProjectSnapshot,
} from "./github/types";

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

function contributionCurrentDay(snapshot: ContributionSnapshot, asOf: string): "closed" | "open" {
  return snapshot.freshness.generatedAt.slice(0, 10) === asOf ? "open" : "closed";
}

/** Convert the public profile contract without fabricating contribution data. */
export function toProfileCard(snapshot: ProfileSnapshot): ProfileCardData {
  return {
    name: snapshot.name?.trim() || snapshot.login,
    login: snapshot.login,
    repositories: snapshot.publicRepositories,
    followers: snapshot.followers,
    following: snapshot.following,
    ...toCardEvidence(snapshot.freshness),
    ...(snapshot.repositoriesTruncated ? {} : { stars: snapshot.stars }),
  };
}

/**
 * Parse and sort the validated contribution calendar once for both cards.
 * Keeping this at the adapter boundary makes out-of-order input deterministic
 * and ensures the latest valid UTC day, rather than the wall clock, is the
 * source of truth for streak and activity calculations.
 */
export function contributionCalendar(snapshot: ContributionSnapshot): ContributionCalendar {
  try {
    return parseContributionCalendar({ version: 1, days: snapshot.days });
  } catch {
    throw new GitHubApiError("invalid_response", "GitHub returned an invalid contribution calendar");
  }
}

export function toStreakCard(snapshot: ContributionSnapshot, expectedDays: number): StreakCardData {
  const calendar = contributionCalendar(snapshot);
  const asOf = latestContributionDate(calendar);
  const window = completeContributionWindow(calendar, asOf, expectedDays);
  const summary = calculateStreaks(window, { asOf, currentDay: contributionCurrentDay(snapshot, asOf) });
  const total = window.days.reduce((sum, day) => sum + day.count, 0);
  const activeDays = window.days.filter((day) => day.count > 0).length;
  const lastActive = [...window.days].reverse().find((day) => day.count > 0)?.date;
  return {
    current: summary.current,
    ...(summary.currentThrough ? { currentThrough: summary.currentThrough } : {}),
    asOf,
    longest: summary.longest,
    windowDays: expectedDays,
    boundary: summary.boundary,
    total,
    activeDays,
    lastActive,
    ...toCardEvidence(snapshot.freshness),
  };
}

export function toActivityCard(snapshot: ContributionSnapshot, days: number): ActivityCardData {
  const calendar = contributionCalendar(snapshot);
  const asOf = latestContributionDate(calendar);
  const window = completeContributionWindow(calendar, asOf, days);
  const display = selectContributionDisplayCalendar(window);
  const series = calculateActivitySeries(display, { asOf, days: display.days.length });
  return {
    days: series.points.map(({ date, count, level }) => ({ date, count, level })),
    total: series.total,
    periodLabel: `${series.from} → ${series.to}`,
    ...toCardEvidence(snapshot.freshness),
  };
}

export interface ContributionMetricsCards {
  readonly breakdown: ContributionBreakdownCardData;
  readonly rhythm: RhythmCardData;
}

/**
 * Build both standalone metric cards from one strictly complete daily window.
 * Core remains the only owner of density, streak, trend, and rhythm calculations.
 */
export function toContributionMetricsCards(
  snapshot: ContributionSnapshot,
  expectedDays = snapshot.days.length,
): ContributionMetricsCards {
  const calendar = contributionCalendar(snapshot);
  const asOf = latestContributionDate(calendar);
  const window = completeContributionWindow(calendar, asOf, expectedDays);
  if (window.days.length !== expectedDays) {
    throw new GitHubApiError("invalid_response", "GitHub returned an incomplete contribution window");
  }
  const metrics = calculateContributionMetrics(window, {
    asOf,
    currentDay: contributionCurrentDay(snapshot, asOf),
    days: expectedDays,
    commits: snapshot.commits,
    issues: snapshot.issues,
    pullRequests: snapshot.pullRequests,
    reviews: snapshot.reviews,
    breakdownBasis: snapshot.breakdownBasis,
  });
  if (!metrics.window.complete || metrics.window.observedDays !== expectedDays) {
    throw new GitHubApiError("invalid_response", "GitHub returned an incomplete contribution window");
  }
  const evidence = toCardEvidence(snapshot.freshness);
  return {
    breakdown: {
      ...evidence,
      window: { from: metrics.window.from, to: metrics.window.to, days: metrics.window.days },
      breakdown: metrics.breakdown,
      basis: metrics.breakdownBasis,
    },
    rhythm: {
      ...evidence,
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
    },
  };
}

/** A profile read takes at most five pages of a hundred repositories, and from here on the list cannot be known to be whole. */
const MOST_LISTED_REPOSITORIES = 500;

/** Profile language signals are a repository-count distribution, not proficiency. */
export function toLanguagesCard(snapshot: ProfileSnapshot): LanguagesCardData {
  if (snapshot.repositoriesTruncated) {
    if (snapshot.publicRepositories < MOST_LISTED_REPOSITORIES) {
      // The list fits, so GitHub gave less than it holds. That usually passes, and a saved card may stand in meanwhile.
      throw new GitHubApiError(
        "github_unavailable",
        "GitHub did not finish the repository list; language distribution is unavailable",
        502,
      );
    }
    throw new GitHubApiError(
      "invalid_response",
      "GitHub returned a truncated repository list; language distribution is unavailable",
    );
  }
  return {
    ...toCardEvidence(snapshot.freshness),
    languages: snapshot.primaryLanguages.map((language) => ({
      name: language.name,
      percentage: language.share,
    })),
  };
}

/** Hosted projection input is the vendored C0 fixture, enabled only by an explicit demo flag. */
export function toSceneInputs(snapshot: PortfolioSnapshot, options: { readonly demo?: boolean } = {}): SceneInputs {
  const lens = options.demo === true ? demoLensProjection(snapshot) : undefined;
  return { snapshot, ...(lens ? { lens } : {}) };
}

export function toProjectBoard(snapshot: ProjectBoardSnapshot): ProjectBoardData {
  return { ...toCardEvidence(snapshot.freshness), projects: snapshot.projects.map(toProjectSignal) };
}

function toProjectSignal(project: ProjectSnapshot): ProjectSignal {
  const signal: ProjectSignal = {
    name: project.name,
    lifecycle: toSvgLifecycle(project.lifecycle),
    ci: toSvgCiState(project.ci.state),
    stars: project.stars,
    ...(project.description ? { description: project.description } : {}),
    ...(project.release?.tag ? { version: project.release.tag } : {}),
    ...(project.pushedAt ? { updatedAt: project.pushedAt } : {}),
  };
  // Project actions deliberately stay in HTML; README SVGs are portable
  // summaries and must not imply interactive install/download controls.
  return signal;
}

function latestContributionDate(calendar: ContributionCalendar): string {
  const latest = calendar.days.at(-1)?.date;
  if (!latest) throw new GitHubApiError("invalid_response", "GitHub returned an empty contribution calendar");
  return latest;
}

function completeContributionWindow(
  calendar: ContributionCalendar,
  asOf: string,
  expectedDays: number,
): ContributionCalendar {
  if (!Number.isInteger(expectedDays) || expectedDays < 1 || expectedDays > 731) {
    throw new GitHubApiError("invalid_response", "CommitAtlas received an invalid contribution window");
  }
  const available = new Set(calendar.days.map((day) => day.date));
  const first = shiftUtcDate(asOf, -(expectedDays - 1));
  for (let offset = 0; offset < expectedDays; offset += 1) {
    if (!available.has(shiftUtcDate(first, offset))) {
      throw new GitHubApiError("invalid_response", "GitHub returned an incomplete contribution window");
    }
  }
  return {
    version: calendar.version,
    days: calendar.days.filter((day) => day.date >= first && day.date <= asOf),
  };
}

function shiftUtcDate(date: string, offset: number): string {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return shifted.toISOString().slice(0, 10);
}
