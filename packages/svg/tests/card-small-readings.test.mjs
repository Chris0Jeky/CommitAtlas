import assert from "node:assert/strict";
import test from "node:test";
import {
  renderActivityCard, renderAtlasCard, renderCadenceCard, renderContributionBreakdownCard, renderLanguagesCard,
  renderProfileCard, renderReleasesCard, renderRhythmCard, renderStreakCard, themes,
} from "../dist/index.js";

const window = { from: "2025-12-29", to: "2026-12-28", days: 365 };
const trend = { buckets: [0, 1], recent28Days: 1, changePercent: null, direction: "new" };
const rhythm = { rhythm: { score: 1, level: "starting", basis: "x" }, currentStreak: 1, currentStreakBoundary: "closed", density: 0.3, activeDays: 1, window, trend };
const breakdown = { breakdown: { commits: 1, issues: 1, pullRequests: 1, reviews: 1 }, basis: "exact-counts", window };

test("one of anything reads as one", () => {
  const cards = [
    renderStreakCard({ current: 1, longest: 1, total: 1, activeDays: 1, windowDays: 365, boundary: { current: "closed" }, asOf: "2026-12-28", currentThrough: "2026-12-28" }),
    renderStreakCard({ current: 1, longest: 1, total: 1, activeDays: 1, windowDays: 365, boundary: { current: "closed" }, asOf: "2026-12-28", currentThrough: "2026-12-27" }),
    renderActivityCard({ days: [{ date: "2026-12-28", count: 1, level: 1 }], total: 1 }),
    renderRhythmCard(rhythm),
    renderAtlasCard({
      profile: { name: "A", login: "a", repositories: 1, followers: 1, stars: 1 }, total: 1, activeDays: 1, density: 0.3, averagePerDay: 0, currentStreak: 1, longestStreak: 1,
      window: { from: "2026-12-28", to: "2026-12-28", days: 1 }, activity: [{ date: "2026-12-28", count: 1, level: 1 }], breakdown: breakdown.breakdown, breakdownBasis: "exact-counts", trend, rhythm: rhythm.rhythm, generatedAt: "2026-12-28T12:00:00.000Z",
    }),
    renderReleasesCard({ releases: [], projectsObserved: 1, projectsUnavailable: 0 }),
    renderReleasesCard({ releases: [], projectsObserved: 0, projectsUnavailable: 1 }),
    renderReleasesCard({ releases: [], projectsObserved: 1, projectsUnavailable: 1 }),
    renderCadenceCard({ days: [{ date: "2026-12-28", count: 1 }] }),
  ];
  for (const card of cards) {
    // "1 day", but also "1 contribution across": a plural is one of the nouns the cards count.
    assert.doesNotMatch(card, /(?<![\d.,])1 (?:[a-z]+ ){0,2}(?:days|contributions|repos|followers|stars|projects|lookups|commits|requests|reviews|issues)\b/i, card.match(/<desc>.*?<\/desc>/)?.[0]);
  }
  assert.match(cards[0], />day current</);
  assert.match(cards[1], />day · through 2026-12-27</);
  assert.match(cards[5], /1 OF 1 OBSERVED PROJECT HAS NO PUBLISHED RELEASE/);
});

test("more than one, and none, keep the plural", () => {
  const streak = renderStreakCard({ current: 0, longest: 21, total: 1001, activeDays: 11, windowDays: 365 });
  assert.match(streak, />21 days</);
  assert.match(streak, /Total 1k · 11 active days/);
  assert.match(renderActivityCard({ days: [{ date: "2026-12-28", count: 0, level: 0 }], total: 0 }), />0 contributions</);
});

test("the notes at the foot of Breakdown and Rhythm stay inside the panel", () => {
  const cards = [
    ...[480, 720].flatMap(width => [renderContributionBreakdownCard(breakdown, { width }), renderRhythmCard(rhythm, { width })]),
    renderContributionBreakdownCard({ ...breakdown, basis: "public-profile-percentages" }, { height: 280 }),
    renderRhythmCard(rhythm, { height: 280 }),
  ];
  for (const card of cards) {
    const panel = card.match(/<rect x="16" y="16" width="[\d.]+" height="([\d.]+)" rx="14"/);
    const bottom = 16 + Number(panel[1]);
    const lowest = Math.max(...[...card.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map(([, y]) => Number(y)));
    assert.ok(lowest <= bottom - 6, `text at ${lowest} reaches the border at ${bottom}`);
  }
});

test("the Rhythm trend keeps its whole comparison at every width", () => {
  const readings = [
    [3520, -1.1, "down", "-1\\.1% vs prior"], [12_345, 123.4, "up", "\\+123\\.4% vs prior"], [98_765_432, 12_345.6, "up", "\\+12345\\.6% vs prior"],
    [12_345, 0, "flat", "flat vs prior"], [12_345, null, "new", "new activity"], [12_345, null, "up", "trend change unavailable"],
  ];
  for (const [recent28Days, changePercent, direction, clause] of readings) {
    const busy = { ...rhythm, trend: { ...trend, recent28Days, changePercent, direction } };
    for (const width of [420, 480, 560, 599, 600, 620, 660, 700, 720, 1200]) {
      const card = renderRhythmCard(busy, { width });
      assert.match(card, new RegExp(`>(?:[^<\u2026]* )?${clause}(?: 28 ?d(?:ays)?)?</text>`), `${width}: ${card.match(/>[^<]*(?:recent|vs|\u2026)[^<]*</g)}`);
    }
  }
  const usual = { ...rhythm, trend: { ...trend, recent28Days: 3520, changePercent: -1.1, direction: "down" } };
  assert.match(renderRhythmCard(usual), />3,520 recent contributions · -1\.1% vs prior 28 ?d(?:ays)?</);
  assert.match(renderRhythmCard(usual, { width: 1200 }), />3,520 recent contributions · -1\.1% vs prior 28 days</);
});

test("the basis label fits its box on the Breakdown card", () => {
  for (const [basis, label] of [["exact-counts", "EXACT COUNTS"], ["public-profile-percentages", "PUBLIC PROFILE %"]]) {
    const card = renderContributionBreakdownCard({ ...breakdown, basis });
    const [, x, width] = card.match(/<rect x="([\d.]+)" y="31" width="([\d.]+)" height="22"/);
    const [, centre] = card.match(new RegExp(`<text x="([\\d.]+)" y="46"[^>]*>${label}<`));
    // 0.602 em is the advance of DejaVu Sans Mono and Menlo; the label is tracked out by 0.1 em.
    const half = label.length * 10 * 0.702 / 2;
    assert.ok(centre - half >= Number(x) + 4 && Number(centre) + half <= Number(x) + Number(width) - 4, label);
    assert.equal(Number(x) + Number(width), 720 - 34);
  }
});

test("the narrow Profile card prints its five labels whole", () => {
  const card = renderProfileCard({ name: "A", login: "a", repositories: 1, followers: 1, following: 1, contributions: 1, stars: 1 }, { width: 480 });
  for (const label of ["Repositories", "Followers", "Following", "Contributions", "Stars"]) assert.ok(card.includes(`>${label}</text>`), label);
});

const swatches = card => [...card.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="8" height="8" fill="([^"]+)"/g)].map(([, fill]) => fill);

test("every language on the card has its own colour in every theme", () => {
  const languages = Array.from({ length: 8 }, (_, index) => ({ name: `L${index}`, percentage: 12.5 }));
  for (const theme of Object.keys(themes)) {
    const colours = swatches(renderLanguagesCard({ languages }, { theme }));
    assert.equal(colours.length, 8);
    assert.equal(new Set(colours).size, 8, `${theme}: ${colours}`);
  }
});

test("a list that leaves languages out says how much is not shown", () => {
  const card = percentages => renderLanguagesCard({ languages: percentages.map((percentage, index) => ({ name: `L${index}`, percentage })) });
  const partial = card([40, 20, 10, 5, 5, 5]);
  assert.match(partial, />Not shown<\/text>/);
  assert.match(partial, />15%<\/text>/);
  assert.doesNotMatch(card([33.3, 33.3, 33.3]), /Not shown/, "rounding is not a missing language");
  assert.doesNotMatch(card([]), /Not shown/);
  assert.doesNotMatch(card([0]), /Not shown/, "a card without a reading has nothing to compare with");
  assert.doesNotMatch(renderLanguagesCard({ languages: [{ name: "Rust", bytes: 0 }] }), /Not shown/);
  assert.doesNotMatch(renderLanguagesCard({ languages: [{ name: "Rust", percentage: Number.NaN }] }), /Not shown/);
});

test("the row for what is not shown never leaves the panel", () => {
  for (const height of [190, 200, 210, 230]) {
    for (const count of [1, 2, 3, 4, 5, 6, 7]) {
      const card = renderLanguagesCard({ languages: Array.from({ length: count }, (_, index) => ({ name: `L${index}`, percentage: 10 })) }, { height });
      const row = card.match(/y="([\d.]+)"[^>]*>Not shown</);
      if (row) assert.ok(Number(row[1]) <= height - 16 - 8, `${count} at ${height}: ${row[1]}`);
      if (height === 230) assert.ok(row, `${count} languages leave room at the usual height`);
    }
  }
});

test("a Languages card with no language says so", () => {
  for (const options of [{}, { height: 190, width: 420 }]) assert.match(renderLanguagesCard({ languages: [] }, options), />No languages observed<\/text>/);
  assert.doesNotMatch(renderLanguagesCard({ languages: [{ name: "Rust", percentage: 0 }] }), /No languages observed/);
  const unavailable = renderLanguagesCard({ languages: [], source: "public-github", dataState: "unavailable" });
  assert.match(unavailable, />Languages unavailable<\/text>/, "an unknown list is not an observed absence");
  assert.match(unavailable, / Languages unavailable\.<\/desc>/);
});
