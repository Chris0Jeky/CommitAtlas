import assert from "node:assert/strict";
import test from "node:test";
import * as svg from "../dist/index.js";
import { parseSceneXml, sceneVisibleText, sceneXmlText } from "../dist/scene-svg.js";
import { countOf, estimateTextWidth, fitNameLines, fitRelease, fitText, groupedCount } from "../dist/text-fit.js";
import { demoContributions, demoProfile } from "../../github/dist/index.js";
import { calculateContributionMetrics } from "../../core/dist/index.js";

const NOW = new Date("2026-12-28T12:00:00Z");
const freshness = { generatedAt: "2026-12-28T12:00:00.000Z", source: "github-rest", mode: "live" };
const CI = ["passing", "pending", "stale", "failing", "unavailable", "passing"];

function project(name, index, tag) {
  const repo = `scene-demo/repo-${index}`;
  return {
    repo, name, description: null, sourceUrl: `https://github.com/${repo}`, websiteUrl: null,
    lifecycle: index % 2 ? "maintenance" : "active", primaryLanguage: "TypeScript", stars: 1, forks: 0, openIssuesAndPullRequests: 0,
    pushedAt: "2026-12-27T00:00:00.000Z", license: null,
    ci: { state: CI[index], label: "ci", workflow: "build-and-publish-release.yml", url: null, checkedAt: "2026-12-28T00:00:00.000Z", headSha: null },
    releaseState: tag ? "published" : "none",
    release: tag ? { tag, name: tag, url: `https://github.com/${repo}/releases`, publishedAt: `2026-0${index + 3}-20T00:00:00.000Z`, download: null } : null,
  };
}
function inputs(projects, counts = index => index % 3) {
  const contributions = demoContributions("scene-demo", 365, NOW);
  contributions.days = contributions.days.map((day, index) => ({ ...day, count: counts(index) }));
  Object.assign(contributions, { commits: 71, pullRequests: 20, reviews: 6, issues: 3, breakdownBasis: "public-profile-percentages",
    freshness: { ...freshness, source: "github-profile-html" } });
  return { snapshot: {
    version: 1, profile: { ...demoProfile("scene-demo", NOW), freshness }, contributions,
    metrics: calculateContributionMetrics(contributions.days, { days: 365, asOf: "2026-12-28", commits: 71, issues: 3, pullRequests: 20, reviews: 6, breakdownBasis: "public-profile-percentages" }),
    projects: { version: 1, owner: "scene-demo", projects, freshness }, freshness: { ...freshness, source: "github-profile-html" },
  } };
}
const render = (id, value, overrides = {}) => {
  const result = svg.renderSceneDefinition(svg.getScene(id), value, {
    theme: "ember", pack: "survey", motion: "none", backend: "smil", layout: "wide", instanceNamespace: "names", seed: "", ...overrides,
  });
  assert.equal(result.unavailable, false, id);
  return result.svg;
};
const visible = output => sceneVisibleText(parseSceneXml(output).root);
const description = output => sceneXmlText(parseSceneXml(output).nodes.find(node => node.name === "desc"));

/** Width a reader would see: 0.602 em is the advance of DejaVu Sans Mono and Menlo; wide scripts and emoji take a full em. */
function painted(value, size) {
  return [...value].reduce((sum, character) => {
    const code = character.codePointAt(0);
    return sum + size * (/\p{M}|\u200d/u.test(character) ? 0 : code < 0x1100 || code === 0x2026 ? 0.602 : 1);
  }, 0);
}
/** Every text with its place on the picture, translations included. */
function texts(output) {
  const found = [];
  const walk = (node, x, y) => {
    const moved = /translate\(([-\d.]+)[ ,]([-\d.]+)\)/u.exec(node.attrs.transform ?? "");
    if (moved) { x += Number(moved[1]); y += Number(moved[2]); }
    if (node.name === "text" && node.attrs.x !== undefined) {
      const value = sceneXmlText(node), size = Number(node.attrs["font-size"]);
      const width = node.attrs.textLength ? Number(node.attrs.textLength) : painted(value, size);
      const at = x + Number(node.attrs.x), anchor = node.attrs["text-anchor"];
      const left = at - (anchor === "end" ? width : anchor === "middle" ? width / 2 : 0);
      found.push({ value, size, left, right: left + width, y: y + Number(node.attrs.y) });
    }
    for (const child of node.children) walk(child, x, y);
  };
  walk(parseSceneXml(output).root, 0, 0);
  return found;
}

const NAMES = ["awesome-machine-learning-resources", "kubernetes-operator-playground", "Local-Asset-Studio", "x", "\u754c".repeat(40), "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}".repeat(12)];
const TAGS = ["@changesets/cli@2.29.7-next.3", "v2026.12.28-nightly.1234", "v1.0.0", "1", "W".repeat(90), "\u754c".repeat(60)];
const awkward = () => inputs(NAMES.map((name, index) => project(name, index, TAGS[index])), index => index % 5 * 97);

test("a release says which project it belongs to", () => {
  const value = inputs(["taskdeck", "estate-console"].map((name, index) => project(name, index, ["v1.4.0", "v0.9.2"][index])));
  for (const layout of ["wide", "compact"]) {
    const terrain = render("activity-terrain", value, { layout });
    assert.ok(visible(terrain).includes("1. taskdeck v1.4.0 \u00b7 2026-03-20"), layout);
    assert.ok(visible(terrain).includes("2. estate-console v0.9.2 \u00b7 2026-04-20"), layout);
    assert.match(description(terrain), /Release taskdeck v1\.4\.0 on 2026-03-20, week column \d+\./);
    const dial = render("chronograph", value, { layout });
    assert.ok(visible(dial).includes("1. taskdeck v1.4.0"), layout);
    assert.match(visible(dial), layout === "wide" ? /2\. estate-console v0\.9\.2/ : /2\. estate-co[a-z]*\u2026 v0\.9\.2/);
    assert.match(description(dial), /Releases: taskdeck v1\.4\.0, estate-console v0\.9\.2\./);
  }
});

test("a release without a usable project name is still listed by its tag", () => {
  for (const name of [null, 42, "   ", "\u0000"]) {
    const value = inputs([project("x", 0, "v1.4.0")]);
    value.snapshot.projects.projects[0].name = name;
    assert.ok(visible(render("activity-terrain", value)).includes("1. v1.4.0 \u00b7 2026-03-20"), String(name));
    assert.ok(visible(render("chronograph", value)).includes("1. v1.4.0"), String(name));
  }
});

test("a repository name that fits is printed whole on the Lifecycle map", () => {
  const output = visible(render("lifecycle-map", awkward()));
  for (const whole of [...NAMES.slice(0, 4), "RELEASE @changesets/cli@2.29.7-next.3 \u00b7 2026-03-20", "RELEASE v2026.12.28-nightly.1234 \u00b7 2026-04-20"]) assert.ok(output.includes(whole), whole);
});

test("a long name takes a second line in Contribution city and Reactor", () => {
  const value = inputs(["awesome-machine-learning", "kubernetes-operator", "Local-Asset-Studio", "x", "dotfiles", "notes"].map((name, index) => project(name, index)));
  for (const id of ["contribution-city", "reactor"]) {
    const drawn = texts(render(id, value));
    for (const [first, second] of [["awesome-machine-", "learning"], ["kubernetes-", "operator"], ["Local-Asset-", "Studio"]]) {
      const top = drawn.find(item => item.value === first), bottom = drawn.find(item => item.value === second);
      assert.ok(top && bottom, `${id}: ${first}${second}`);
      assert.equal(bottom.y - top.y, 12);
    }
    const states = drawn.filter(({ value: word }) => /^(?:PASSING|PENDING|STALE|FAILING|UNAVAILABLE)$/.test(word));
    assert.equal(new Set(states.map(({ y }) => y)).size, 1, "the state words stay on one line");
  }
});

test("text stays inside the picture and off its neighbours with awkward names", () => {
  for (const layout of ["wide", "compact"]) {
    const width = layout === "wide" ? 720 : 480;
    for (const id of ["activity-terrain", "chronograph", "lifecycle-map", "contribution-city", "reactor", "evidence-coverage"]) {
      const drawn = texts(render(id, awkward(), { layout }));
      for (const item of drawn) assert.ok(item.left >= 19.9 && item.right <= width - 19.9, `${id} ${layout}: ${item.value} spans ${item.left} to ${item.right}`);
      for (const [index, one] of drawn.entries()) for (const other of drawn.slice(index + 1)) {
        // The dial's own numbers have a test of their own.
        if (id === "chronograph" && /^\d$/.test(one.value + other.value)) continue;
        const across = Math.min(one.right, other.right) - Math.max(one.left, other.left);
        const down = Math.min(one.y, other.y) - Math.max(one.y - one.size * 0.75, other.y - other.size * 0.75);
        assert.ok(across <= 0.5 || down <= 0.5, `${id} ${layout}: ${one.value} meets ${other.value}`);
      }
    }
    // A name on the Lifecycle map stops before its own row of stations.
    const first = layout === "wide" ? 410 : 294;
    for (const item of texts(render("lifecycle-map", awkward(), { layout })).filter(({ value }) => /^\d\. /.test(value))) assert.ok(item.right < first - 9, item.value);
  }
});

test("counts in the Activity terrain are grouped, and one of anything reads as one", () => {
  const one = render("activity-terrain", inputs([], index => index === 364 ? 1 : 0));
  assert.match(visible(one), /1 CONTRIBUTION(?!S)/);
  assert.match(visible(one), /CURRENT STREAK 1 DAY(?!S)/);
  assert.doesNotMatch(one, /(?<![\d.,])1 (?:CONTRIBUTIONS|WEEKS|DAYS)\b/);
  assert.match(visible(render("activity-terrain", inputs([], () => 1000))), /365,000 CONTRIBUTIONS/);
  assert.equal(groupedCount(0), "0");
  assert.equal(groupedCount(999), "999");
  assert.equal(groupedCount(1_234_567), "1,234,567");
  assert.equal(countOf(0, "WEEK"), "0 WEEKS");
});

test("the stamps of Evidence coverage stand clear of the line above", () => {
  const stale = awkward();
  stale.snapshot.projects.freshness = { ...freshness, mode: "stale" };
  const output = render("evidence-coverage", stale);
  const stamps = [...output.matchAll(/<text x="0" y="([\d.]+)"[^>]*>[^<]*<\/text><g transform="translate\(0 ([\d.]+)\)">(<g transform="rotate\(-3 48 10\)">)?/g)]
    .filter(([whole, , , tilted]) => tilted || /NOT (?:OBSERVED|REQUESTED)/.test(whole));
  assert.equal(stamps.filter(([, , , tilted]) => tilted).length, 2, "CI and releases carry the tilted stamp");
  for (const [, baseline, top, tilted] of stamps) {
    // Turned by 3 degrees about x = 48, the right end of a 112 px box stands 3.4 px higher.
    const highest = Number(top) - (tilted ? Math.sin(3 * Math.PI / 180) * (112 - 48) : 0);
    assert.ok(highest >= Number(baseline) + 4, `${highest} is too close to the text at ${baseline}`);
  }
  assert.match(visible(render("evidence-coverage", awkward())), /2 PASSING · 1 FAILING · 1 PENDING · 1 STALE · 1 UNAVAILABLE/);
});

test("fitting a release keeps the version, and a name breaks between words", () => {
  const style = { size: 10, mono: true };
  assert.equal(fitRelease("taskdeck", "v1.4.0", 400, style), "taskdeck v1.4.0");
  assert.equal(fitRelease("commitatlas", "commitatlas-v1.4.0", 400, style), "commitatlas-v1.4.0", "a tag that names its project is not doubled");
  assert.equal(fitRelease("v", "v1.4.0", 400, style), "v v1.4.0", "a name that only starts like the tag is still printed");
  assert.equal(fitRelease("Go", "golang-1.2", 400, style), "Go golang-1.2");
  assert.match(fitRelease("a-very-long-project-name-indeed", "@scope/package@2.29.7", 100, style), /^a-v[^ ]*\u2026 @?s?[^ ]*\u2026@2\.29\.7$/);
  for (const width of [30, 60, 100, 200]) for (const name of NAMES) for (const tag of TAGS) {
    assert.ok(estimateTextWidth(fitRelease(name, tag, width, style), style) <= width + 1e-9 || width < 40, `${width} ${name} ${tag}`);
  }
  assert.deepEqual(fitNameLines("estate-console", 200, style), ["estate-console"]);
  assert.deepEqual(fitNameLines("estate-console", 60, style), ["estate-", "console"]);
  assert.deepEqual(fitNameLines("commitatlasstudio", 70, style), ["commitatlas", "studio"]);
  for (const name of NAMES) for (const width of [50, 66, 106]) {
    const lines = fitNameLines(name, width, style);
    assert.ok(lines.length <= 2 && lines.every(line => line && estimateTextWidth(line, style) <= width), `${width}: ${lines}`);
  }
  assert.ok(fitNameLines(`a${"\u0301".repeat(5000)}`, 60, style).join("").length <= 260);
});

test("the narrow Chronograph gives a version its room before the project", () => {
  const tags = ["v2026.12.28", "v1.0.0-rc.1", "release-2.1.0", "2.29.7-next.3"];
  const drawn = visible(render("chronograph", inputs(tags.map((tag, index) => project("estate-console", index, tag))), { layout: "compact" }));
  for (const [index, tag] of tags.entries()) assert.match(drawn, new RegExp(`${index + 1}\\. est[a-z-]*\u2026 ${tag.replaceAll(".", "\\.")}`));
});

test("a long package tag keeps its version in the Activity terrain, picture and description", () => {
  const output = render("activity-terrain", inputs([project("design", 0, "@my-organisation/design-system-components@2.29.7")]));
  assert.ok(visible(output).includes("design @my-organisation/design-system-components@2.29.7 \u00b7 2026-03-20"));
  assert.ok(description(output).includes("@my-organisation/design-system-components@2.29.7 on 2026-03-20"));
});

test("right-to-left text and direction controls never reorder a version or a date", () => {
  const hebrew = "\u05e9\u05dc\u05d5\u05dd", arabic = "\u0625\u0635\u062f\u0627\u0631";
  const value = inputs([project(hebrew, 0, "1.4.0"), project("evil\u202e", 1, "v0.4.1"), project("x", 2, arabic), project("y", 3, "v1.4.0\u202e\u2067")]);
  for (const layout of ["wide", "compact"]) {
    const terrain = visible(render("activity-terrain", value, { layout })), dial = visible(render("chronograph", value, { layout }));
    for (const drawn of [terrain, dial]) {
      assert.ok(drawn.includes(`1. \u2068${hebrew}\u2069 1.4.0`), "a right-to-left name stands in an isolate");
      assert.ok(drawn.includes("2. evil v0.4.1"));
      assert.ok(drawn.includes(`3. x \u2068${arabic}\u2069`));
      assert.ok(drawn.includes("4. y v1.4.0"));
      assert.doesNotMatch(drawn, /[\u202a-\u202e\u2066\u2067]/u);
    }
    assert.ok(terrain.includes(`\u2069 \u00b7 2026-05-20`));
    assert.ok(visible(render("lifecycle-map", value, { layout })).includes(`RELEASE \u2068${arabic}\u2069 \u00b7 2026-05-20`));
  }
  assert.equal(fitText("Ann\u202e", 100, { size: 10 }), "Ann");
});

test("a second line of names moves the notice of Contribution city down with it", () => {
  const value = inputs([project("awesome-machine-learning-resources-and-more", 0)]);
  value.snapshot.projects.projects = Array.from({ length: 6 }, (_, index) => project(`awesome-machine-learning-${index}`, index));
  value.snapshot.contributions.freshness = { ...value.snapshot.contributions.freshness, mode: "stale" };
  const drawn = texts(render("contribution-city", value));
  const notice = drawn.find(item => item.value === "CONTRIBUTION WINDOWS UNAVAILABLE"), state = drawn.find(item => item.value === "PASSING");
  assert.ok(notice && notice.y - state.y >= 20);
});
