import assert from "node:assert/strict";
import test from "node:test";
import * as svg from "../dist/index.js";
import { parseSceneXml } from "../dist/scene-svg.js";
import { stripSceneMotion, assertWellFormedXml } from "./scene-harness.mjs";

const URL_SAFE = "https://example.com/ada";
const rhythmFixture = {
  window: { from: "2026-01-01", to: "2026-02-25", days: 56 },
  activeDays: 20,
  density: 35.7,
  currentStreak: 3,
  currentStreakBoundary: "closed",
  currentStreakThrough: "2026-02-25",
  trend: { buckets: [1, 2], recent28Days: 3, previous28Days: 2, changePercent: 50, direction: "up" },
  rhythm: { score: 42, level: "steady", basis: "70% active-day density (capped at 80%) + 30% current streak (capped at 30 days)" },
};
const activityDays = Array.from({ length: 28 }, (_, index) => ({
  date: `2026-02-${String(index + 1).padStart(2, "0")}`,
  count: index % 5,
}));
const cadenceDays = Array.from({ length: 28 }, (_, index) => ({
  date: `2026-01-${String(index + 1).padStart(2, "0")}`,
  count: (index * 3) % 7,
}));
const projectsData = {
  projects: [
    { name: "Passing", lifecycle: "active", ci: "passing" },
    { name: "Pending", lifecycle: "active", ci: "pending" },
    { name: "Unconfigured", lifecycle: "planned", ci: "unconfigured" },
    { name: "Unavailable", lifecycle: "planned", ci: "unavailable" },
  ],
};
const CASES = [
  {
    kind: "activity", animated: 2, loops: 2, data: { days: activityDays },
    render: svg.renderActivityCard,
    layouts: [{ width: 480, height: 180 }, { width: 720, height: 220 }],
  },
  {
    kind: "profile", animated: 1, loops: 1,
    data: { name: "Ada Lovelace", login: "ada", bio: "Analytical engine notes", location: "London", website: URL_SAFE, repositories: 12, followers: 34, following: 5, contributions: 420, stars: 180 },
    render: svg.renderProfileCard,
    layouts: [{ width: 420, height: 190 }, { width: 720, height: 220 }],
  },
  {
    kind: "streak", animated: 1, loops: 1,
    data: { current: 12, longest: 44, total: 860, activeDays: 121, lastActive: "2026-08-18", windowDays: 365, currentThrough: "2026-08-18", asOf: "2026-08-19", boundary: { current: "open", longest: "closed" } },
    render: svg.renderStreakCard,
    layouts: [{ width: 480, height: 150 }, { width: 720, height: 220 }],
  },
  {
    kind: "breakdown", animated: 1, loops: 1,
    data: { window: { from: "2026-01-01", to: "2026-03-31", days: 90 }, breakdown: { commits: 120, issues: 12, pullRequests: 18, reviews: 7 }, basis: "exact-counts" },
    render: svg.renderContributionBreakdownCard,
    layouts: [{ width: 420, height: 220 }, { width: 720, height: 280 }],
  },
  {
    kind: "rhythm", animated: 1, loops: 1, data: rhythmFixture,
    render: svg.renderRhythmCard,
    layouts: [{ width: 480, height: 300 }, { width: 720, height: 220 }],
  },
  {
    kind: "languages", animated: 1, loops: 1,
    data: { languages: [{ name: "TypeScript", percentage: 60, color: "#3178c6" }, { name: "Rust", percentage: 25 }, { name: "Python", percentage: 15 }] },
    render: svg.renderLanguagesCard,
    layouts: [{ width: 420, height: 190 }, { width: 720, height: 230 }],
  },
  {
    kind: "projects", animated: 1, loops: 1, data: projectsData,
    render: svg.renderProjectBoard,
    layouts: [{ width: 480 }, { width: 720 }],
  },
  {
    kind: "cadence", animated: 1, loops: 1, data: { days: cadenceDays },
    render: svg.renderCadenceCard,
    layouts: [{ width: 480, height: 190 }, { width: 720, height: 224 }],
  },
  {
    kind: "releases", animated: 1, loops: 1,
    data: { releases: [{ project: "Atlas", tag: "v1.2.0", publishedAt: "2026-08-15T12:00:00Z" }, { project: "Harbor", tag: "v0.4.0", publishedAt: "2026-08-10T09:30:00Z" }], projectsObserved: 5, projectsUnavailable: 1 },
    render: svg.renderReleasesCard,
    layouts: [{ width: 480 }, { width: 720 }],
  },
];

test("every standalone card keeps frame-zero equivalence across themes, layouts and backends", () => {
  for (const entry of CASES) {
    for (const layout of entry.layouts) {
      for (const theme of Object.keys(svg.themes)) {
        const base = { ...layout, theme };
        const still = entry.render(entry.data, { ...base, motion: "none" });
        assert.equal(svg.measureCardMotion(still, entry.kind).animatedElements, 0);
        assert.equal(svg.measureCardMotion(still, entry.kind).loopingGroups, 0);
        for (const backend of ["smil", "css"]) {
          const ambient = entry.render(entry.data, { ...base, motion: "ambient", motionBackend: backend });
          const strippedStill = entry.render(entry.data, { ...base, motion: "none", motionBackend: backend });
          const label = `${entry.kind}/${theme}/${layout.width}/${backend}`;
          assertWellFormedXml(ambient);
          assert.equal(stripSceneMotion(ambient), strippedStill, `${label}: stripping motion must restore the none render`);
          const measured = svg.measureCardMotion(ambient, entry.kind);
          assert.deepEqual(
            { animated: measured.animatedElements, loops: measured.loopingGroups, bytes: measured.bytes },
            { animated: entry.animated, loops: entry.loops, bytes: Buffer.byteLength(ambient) },
            label,
          );
          assert.ok(measured.loopingGroups <= 3, `${label}: looping group budget`);
          assert.ok(measured.bytes < 30_000, `${label}: instrument byte budget`);
          if (backend === "css") {
            assert.match(ambient, /<style>/, label);
            assert.doesNotMatch(ambient, /<animate(?:Transform|Motion)?\b/, label);
          } else {
            assert.doesNotMatch(ambient, /<style>/, label);
            assert.match(ambient, /<animate(?:Transform|Motion)?\b/, label);
          }
        }
      }
    }
  }
});

test("studio target keeps indefinite card loops while README output remains bounded", () => {
  for (const entry of CASES) {
    for (const layout of entry.layouts) {
      const base = { ...layout, theme: "ember" };
      for (const backend of ["smil", "css"]) {
        const studioOptions = { ...base, motion: "ambient", motionBackend: backend, motionTarget: "studio" };
        const ambient = entry.render(entry.data, studioOptions);
        const still = entry.render(entry.data, { ...base, motion: "none", motionBackend: backend, motionTarget: "studio" });
        const readme = entry.render(entry.data, { ...base, motion: "ambient", motionBackend: backend });
        const label = `${entry.kind}/${layout.width}/${backend}`;
        assert.equal(stripSceneMotion(ambient), still, `${label}: studio frame zero must match its none twin`);
        const measured = svg.measureCardMotion(ambient, entry.kind);
        assert.equal(measured.animatedElements, entry.animated, label);
        assert.equal(measured.loopingGroups, entry.loops, label);
        assert.match(ambient, /data-motion-target="studio"/, label);
        assert.doesNotMatch(still, /<animate|<style|repeatDur|animation-iteration-count/u, label);
        assert.equal(svg.measureCardMotion(still, entry.kind).animatedElements, 0, label);
        if (backend === "css") {
          assert.match(ambient, /animation-iteration-count:[^;]*infinite/u, label);
          assert.match(ambient, /prefers-reduced-motion:reduce/u, label);
          assert.match(readme, /animation-iteration-count:[0-9.]/u, label);
          assert.doesNotMatch(readme, /animation-iteration-count:[^;]*infinite/u, label);
        } else {
          assert.match(ambient, /repeatCount="indefinite"/u, label);
          assert.doesNotMatch(ambient, /repeatDur=/u, label);
          assert.match(readme, /repeatDur="45s"/u, label);
        }
        assert.throws(() => svg.measureCardMotion(ambient.replace('data-motion-target="studio"', 'data-motion-target="cinema"'), entry.kind), /target/u, label);
      }
    }
  }
});

test("only pending project lamps carry pulse and no unavailable or unconfigured group animates", () => {
  const output = svg.renderProjectBoard(projectsData, { theme: "ember", motion: "ambient" });
  const document = parseSceneXml(output);
  const container = document.nodes.find((node) => node.attrs["data-card-motion"] === "projects");
  assert.ok(container);
  assert.equal(container.attrs["data-motion-pending"], "1");
  const animations = document.nodes.filter((node) => /^(?:animate|set)/u.test(node.name));
  assert.equal(animations.length, 1);
  assert.equal(animations[0].attrs.attributeName, "opacity");
  const wrapper = document.nodes.find((node) => node.attrs.id?.includes("-element-lamp1"));
  assert.ok(wrapper?.children.includes(animations[0]));
  for (const index of [0, 2, 3]) {
    assert.equal(document.nodes.some((node) => node.attrs.id?.includes(`-element-lamp${index}`)), false, `lamp${index} must not animate`);
  }
  for (const state of ["unconfigured", "unavailable"]) {
    const group = document.nodes.find((node) => node.attrs["data-ci-state"] === state);
    assert.ok(group, `${state} group exists`);
    const stack = [...group.children];
    while (stack.length) {
      const child = stack.pop();
      assert.doesNotMatch(child.name, /^(?:animate|set)$/u, `animated element inside ${state} group`);
      stack.push(...child.children);
    }
  }
  for (const entry of CASES.filter((item) => item.kind !== "projects")) {
    const card = entry.render(entry.data, { motion: "ambient", theme: "ember" });
    assert.doesNotMatch(card, /attributeName="opacity"/, `${entry.kind} must not reuse the pending pulse`);
  }
});

test("two pending project lamps share one looping group without animating other states", () => {
  const twoPending = {
    projects: [
      { name: "Passing", lifecycle: "active", ci: "passing" },
      { name: "Pending A", lifecycle: "active", ci: "pending" },
      { name: "Failing", lifecycle: "active", ci: "failing" },
      { name: "Pending B", lifecycle: "maintenance", ci: "pending" },
      { name: "Stale", lifecycle: "paused", ci: "stale" },
      { name: "Unconfigured", lifecycle: "planned", ci: "unconfigured" },
    ],
  };
  const output = svg.renderProjectBoard(twoPending, { motion: "ambient", theme: "midnight", width: 720 });
  const measured = svg.measureCardMotion(output, "projects");
  assert.equal(measured.animatedElements, 2);
  assert.equal(measured.loopingGroups, 1);
  const document = parseSceneXml(output);
  assert.equal(document.nodes.find((node) => node.attrs["data-card-motion"] === "projects").attrs["data-motion-pending"], "1,3");
  assert.equal(document.nodes.filter((node) => /^animate$/u.test(node.name)).length, 2);
});

test("stale, unavailable, zero and empty states remain still", () => {
  for (const entry of CASES) {
    for (const dataState of ["stale", "unavailable"]) {
      const data = { ...entry.data, dataState };
      const ambient = entry.render(data, { ...entry.layouts[0], theme: "aurora", motion: "ambient" });
      const still = entry.render(data, { ...entry.layouts[0], theme: "aurora", motion: "none" });
      assert.equal(ambient, still, `${entry.kind}/${dataState} must stay still`);
      assert.doesNotMatch(ambient, /<style>|<animate/u, `${entry.kind}/${dataState} must not emit motion`);
      assert.equal(svg.measureCardMotion(ambient, entry.kind).animatedElements, 0);
    }
  }
  const inactive = [
    ["breakdown", (options) => svg.renderContributionBreakdownCard({ window: { from: "2026-01-01", to: "2026-01-31", days: 31 }, breakdown: { commits: 0, issues: 0, pullRequests: 0, reviews: 0 }, basis: "exact-counts" }, options)],
    ["rhythm", (options) => svg.renderRhythmCard({ ...rhythmFixture, rhythm: { ...rhythmFixture.rhythm, score: Number.NaN } }, options)],
    ["languages", (options) => svg.renderLanguagesCard({ languages: [] }, options)],
    ["languages", (options) => svg.renderLanguagesCard({ languages: [{ name: "Idle", percentage: 0 }] }, options)],
    ["projects", (options) => svg.renderProjectBoard({ projects: [{ name: "Idle", lifecycle: "active", ci: "passing" }] }, options)],
    ["cadence", (options) => svg.renderCadenceCard({ days: [{ date: "2026-01-01", count: 0 }] }, options)],
    ["releases", (options) => svg.renderReleasesCard({ releases: [], projectsObserved: 2, projectsUnavailable: 1 }, options)],
  ];
  for (const [kind, render] of inactive) {
    const ambient = render({ motion: "ambient" });
    const still = render({ motion: "none" });
    assert.equal(ambient, still, `${kind} inactive view must match none`);
    assert.doesNotMatch(ambient, /<style>|<animate/u, `${kind} inactive view must not emit motion`);
    assert.equal(svg.measureCardMotion(ambient, kind).animatedElements, 0);
  }
});

test("card motion measurement rejects tampered animations, pending targets and stylesheets", () => {
  const smil = svg.renderProfileCard(CASES[1].data, { motion: "ambient" });
  assert.equal(svg.measureCardMotion(smil, "profile").loopingGroups, 1);
  assert.throws(() => svg.measureCardMotion(smil.replace('dur="7s"', 'dur="70s"'), "profile"), /motion.*contract/i);
  assert.throws(() => svg.measureCardMotion(svg.renderProjectBoard(projectsData, { motion: "ambient" }).replace('data-motion-pending="1"', 'data-motion-pending="0,1"'), "projects"), /motion.*contract/i);
  const css = svg.renderProfileCard(CASES[1].data, { motion: "ambient", motionBackend: "css" });
  assert.match(css, /7000ms/u);
  assert.throws(() => svg.measureCardMotion(css.replace("7000ms", "70000ms"), "profile"), /motion.*contract/i);
  const subtle = svg.renderProfileCard(CASES[1].data, { motion: "subtle" });
  assert.deepEqual(svg.measureCardMotion(subtle, "profile"), { bytes: Buffer.byteLength(subtle), animatedElements: 1, loopingGroups: 0 });
  assert.throws(() => svg.measureCardMotion(svg.renderProfileCard(CASES[1].data), "delivery"), /Unknown card motion contract/u);
});
