import assert from "node:assert/strict";
import test from "node:test";
import type {
  ContributionSnapshot,
  ProfileSnapshot,
  ProjectBoardSnapshot,
} from "./github/types";
import { GitHubApiError } from "./github/client";
import {
  contributionCalendar,
  toContributionMetricsCards,
  toActivityCard,
  toLanguagesCard,
  toProfileCard,
  toProjectBoard,
  toStreakCard,
} from "./svg-adapters";

const freshness = { generatedAt: "2026-08-20T00:00:00.000Z", source: "synthetic-demo" as const, mode: "demo" as const };

function contributions(days: ContributionSnapshot["days"]): ContributionSnapshot {
  return {
    version: 1,
    login: "octocat",
    totalContributions: days.reduce((sum, day) => sum + day.count, 0),
    commits: 0,
    issues: 0,
    pullRequests: 0,
    reviews: 0,
    breakdownBasis: "exact-counts",
    days,
    freshness,
  };
}

test("profile adapter falls back to login and preserves source-backed stars", () => {
  const snapshot: ProfileSnapshot = {
    version: 1,
    login: "octocat",
    name: null,
    profileUrl: "https://github.com/octocat",
    publicRepositories: 2,
    followers: 3,
    following: 4,
    stars: 17,
    forks: 5,
    primaryLanguages: [],
    latestPushAt: null,
    repositoriesTruncated: false,
    freshness,
  };
  assert.deepEqual(toProfileCard(snapshot), {
    name: "octocat", login: "octocat", repositories: 2, followers: 3, following: 4,
    source: "synthetic-demo", stars: 17,
  });
});

test("card adapters preserve degraded data state separately from source provenance", () => {
  const profileSnapshot: ProfileSnapshot = {
    version: 1, login: "octocat", name: "Octocat", profileUrl: "https://github.com/octocat",
    publicRepositories: 1, followers: 2, following: 3, stars: 4, forks: 0,
    primaryLanguages: [{ name: "TypeScript", repositories: 1, share: 100 }],
    latestPushAt: null, repositoriesTruncated: false, freshness,
  };
  const board: ProjectBoardSnapshot = {
    version: 1, owner: "octocat", freshness, projects: [],
  };
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 7, 14 + index)).toISOString().slice(0, 10),
    count: index % 2, level: index % 2,
  }));

  for (const mode of ["partial", "stale", "unavailable"] as const) {
    const degradedFreshness = { generatedAt: freshness.generatedAt, source: "github-rest" as const, mode };
    const degradedProfile = { ...profileSnapshot, freshness: degradedFreshness };
    const degradedContributions = { ...contributions(days), freshness: degradedFreshness };
    const degradedBoard = { ...board, freshness: degradedFreshness };

    for (const card of [
      toProfileCard(degradedProfile),
      toLanguagesCard(degradedProfile),
      toStreakCard(degradedContributions, 7),
      toActivityCard(degradedContributions, 7),
      toContributionMetricsCards(degradedContributions, 7).breakdown,
      toContributionMetricsCards(degradedContributions, 7).rhythm,
      toProjectBoard(degradedBoard),
    ]) {
      assert.equal(card.source, "public-github");
      assert.equal(card.dataState, mode);
    }
  }
});

test("contribution adapters sort leap-day input and use its latest UTC day as as-of", () => {
  const snapshot = contributions([
    { date: "2024-03-02", count: 3 },
    { date: "2024-02-29", count: 1 },
    { date: "2024-02-24", count: 10 },
    { date: "2024-02-25", count: 0 },
    { date: "2024-03-01", count: 0 },
    { date: "2024-02-28", count: 1 },
    { date: "2024-02-27", count: 0 },
    { date: "2024-02-26", count: 0 },
  ]);
  assert.deepEqual(toStreakCard(snapshot, 7), {
    current: 1, currentThrough: "2024-03-02", asOf: "2024-03-02",
    longest: 2, windowDays: 7, boundary: { current: "closed", longest: "closed" },
    total: 5, activeDays: 3, lastActive: "2024-03-02", source: "synthetic-demo",
  });
  const activity = toActivityCard(snapshot, 7);
  assert.equal(activity.source, "synthetic-demo");
  assert.equal(activity.periodLabel, "2024-02-25 → 2024-03-02");
  assert.deepEqual(activity.days.slice(-4), [
    { date: "2024-02-28", count: 1, level: 0 },
    { date: "2024-02-29", count: 1, level: 0 },
    { date: "2024-03-01", count: 0, level: 0 },
    { date: "2024-03-02", count: 3, level: 0 },
  ]);
});

test("contribution adapters preserve a streak through yesterday while the final UTC day is open", () => {
  const snapshot = contributions([
    { date: "2026-08-18", count: 2, level: 1 },
    { date: "2026-08-19", count: 3, level: 2 },
    { date: "2026-08-20", count: 0, level: 0 },
  ]);
  const streak = toStreakCard(snapshot, 3);
  const cards = toContributionMetricsCards(snapshot, 3);
  assert.deepEqual(streak, {
    current: 2,
    currentThrough: "2026-08-19",
    asOf: "2026-08-20",
    longest: 2,
    windowDays: 3,
    boundary: { current: "open", longest: "open" },
    total: 5,
    activeDays: 2,
    lastActive: "2026-08-19",
    source: "synthetic-demo",
  });
  assert.equal(cards.rhythm.currentStreak, 2);
  assert.equal(cards.rhythm.currentStreakThrough, "2026-08-19");
});

test("the activity adapter caps its calendar and totals without capping streak history", () => {
  const days = Array.from({ length: 731 }, (_, index) => ({
    date: new Date(Date.UTC(2024, 2, 2 - (730 - index))).toISOString().slice(0, 10),
    count: index === 0 ? 0 : 1,
    level: index === 0 ? 0 : 2,
  }));
  const snapshot = contributions([...days].reverse());
  const activity = toActivityCard(snapshot, 731);
  const streak = toStreakCard(snapshot, 731);

  assert.equal(activity.days.length, 365);
  assert.equal(activity.periodLabel, "2023-03-04 → 2024-03-02");
  assert.equal(activity.total, 365);
  assert.deepEqual(activity.days.find(({ date }) => date === "2024-02-29"), {
    date: "2024-02-29", count: 1, level: 2,
  });
  assert.equal(streak.current, 730);
  assert.equal(streak.longest, 730);
  assert.equal(streak.windowDays, 731);
  assert.equal(snapshot.days.length, 731);
});

test("the activity display cap does not conceal a gap in fetched history", () => {
  const days = Array.from({ length: 731 }, (_, index) => ({
    date: new Date(Date.UTC(2024, 2, 2 - (730 - index))).toISOString().slice(0, 10),
    count: 1,
  })).filter((_, index) => index !== 20);
  assert.throws(
    () => toActivityCard(contributions(days), 731),
    (error: unknown) => error instanceof GitHubApiError && error.code === "invalid_response",
  );
});

test("an explicit all-zero calendar renders a zero streak rather than becoming unavailable", () => {
  const snapshot = contributions([
    { date: "2026-08-13", count: 0 },
    { date: "2026-08-14", count: 0 },
    { date: "2026-08-15", count: 0 },
    { date: "2026-08-16", count: 0 },
    { date: "2026-08-17", count: 0 },
    { date: "2026-08-18", count: 0 },
    { date: "2026-08-19", count: 0 },
  ]);
  assert.deepEqual(toStreakCard(snapshot, 7), {
    current: 0, asOf: "2026-08-19", longest: 0, windowDays: 7,
    boundary: { current: "closed", longest: "closed" },
    total: 0, activeDays: 0, lastActive: undefined, source: "synthetic-demo",
  });
});

test("short or gapped contribution windows fail closed instead of being zero-filled", () => {
  const incomplete = contributions([
    { date: "2024-02-25", count: 0 },
    { date: "2024-02-26", count: 0 },
    { date: "2024-02-27", count: 0 },
    { date: "2024-02-29", count: 1 },
    { date: "2024-03-01", count: 0 },
    { date: "2024-03-02", count: 3 },
  ]);
  for (const build of [
    () => toStreakCard(incomplete, 7),
    () => toActivityCard(incomplete, 7),
    () => toContributionMetricsCards(incomplete, 7),
  ]) {
    assert.throws(build, (error: unknown) => error instanceof GitHubApiError && error.code === "invalid_response");
  }
});

test("contribution metric adapter maps both cards from one complete window", () => {
  const days = Array.from({ length: 56 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 5, index + 1)).toISOString().slice(0, 10),
    count: index >= 26 ? 1 : index % 9 === 0 ? 2 : index % 3 === 0 ? 1 : 0,
  }));
  const snapshot = contributions(days);
  snapshot.commits = 10;
  snapshot.issues = 2;
  snapshot.pullRequests = 3;
  snapshot.reviews = 1;
  const cards = toContributionMetricsCards(snapshot, 30);
  assert.deepEqual(cards.breakdown.breakdown, { commits: 10, issues: 2, pullRequests: 3, reviews: 1 });
  assert.equal(cards.breakdown.basis, "exact-counts");
  assert.equal(cards.breakdown.window.days, 30);
  assert.equal(cards.rhythm.window.from, "2026-06-27");
  assert.equal(cards.rhythm.window.to, "2026-07-26");
  assert.equal(cards.rhythm.currentStreakBoundary, "open");
  assert.equal(cards.rhythm.rhythm.basis, "70% active-day density (capped at 80%) + 30% current streak (capped at 30 days)");
});

test("invalid or duplicate contribution days fail as bounded upstream data errors", () => {
  assert.throws(
    () => contributionCalendar(contributions([
      { date: "2026-08-19", count: 1 },
      { date: "2026-08-19", count: 2 },
    ])),
    (error: unknown) => error instanceof GitHubApiError && error.code === "invalid_response",
  );
  assert.throws(
    () => contributionCalendar(contributions([])),
    (error: unknown) => error instanceof GitHubApiError && error.code === "invalid_response",
  );
});

test("language and project adapters preserve explicit semantics and omit SVG actions", () => {
  const profile: ProfileSnapshot = {
    version: 1,
    login: "octocat",
    name: "Octocat",
    profileUrl: "https://github.com/octocat",
    publicRepositories: 3,
    followers: 1,
    following: 2,
    stars: 0,
    forks: 0,
    primaryLanguages: [{ name: "TypeScript", repositories: 2, share: 66.7 }],
    latestPushAt: null,
    repositoriesTruncated: false,
    freshness,
  };
  assert.deepEqual(toLanguagesCard(profile), {
    source: "synthetic-demo", languages: [{ name: "TypeScript", percentage: 66.7 }],
  });

  const board: ProjectBoardSnapshot = {
    version: 1,
    owner: "acme",
    projects: [{
      repo: "acme/atlas",
      name: "atlas",
      description: null,
      sourceUrl: "https://github.com/acme/atlas",
      websiteUrl: null,
      lifecycle: "planned",
      primaryLanguage: "TypeScript",
      stars: 2,
      forks: 0,
      openIssuesAndPullRequests: 0,
      pushedAt: null,
      license: null,
      ci: { state: "unavailable", label: "CI unavailable", workflow: null, url: null, checkedAt: null, headSha: null },
      releaseState: "none",
      release: null,
    }],
    freshness,
  };
  assert.deepEqual(toProjectBoard(board), {
    source: "synthetic-demo",
    projects: [{ name: "atlas", lifecycle: "planned", ci: "unavailable", stars: 2 }],
  });
});

test("truncated profile repositories never render partial stars or language distributions", () => {
  const truncated: ProfileSnapshot = {
    version: 1,
    login: "octocat",
    name: "Octocat",
    profileUrl: "https://github.com/octocat",
    publicRepositories: 101,
    followers: 1,
    following: 2,
    stars: 999,
    forks: 0,
    primaryLanguages: [{ name: "TypeScript", repositories: 100, share: 100 }],
    latestPushAt: null,
    repositoriesTruncated: true,
    freshness,
  };
  assert.equal("stars" in toProfileCard(truncated), false);
  // A list under 500 fits in one profile read, so it was cut off and can be whole again; from 500 on it cannot be known to be.
  for (const [publicRepositories, code] of [[101, "github_unavailable"], [499, "github_unavailable"], [500, "invalid_response"], [501, "invalid_response"]] as const) {
    assert.throws(
      () => toLanguagesCard({ ...truncated, publicRepositories }),
      (error: unknown) => error instanceof GitHubApiError && error.code === code && error.status === 502,
      String(publicRepositories),
    );
  }
});
