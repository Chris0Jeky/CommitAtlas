import assert from "node:assert/strict";
import test from "node:test";
import {
  renderAtlasCard, renderLanguagesCard, renderProfileCard, renderProjectBoard, renderReleasesCard,
} from "../dist/index.js";
import { estimateTextWidth, fitReleaseTag, fitText, textClusters } from "../dist/text-fit.js";

// Advances in hundredths of an em for U+0020 to U+007E: the wider of DejaVu Sans and Liberation Sans
// (Arial's widths), read from the fonts. They stand in for the reader's machine.
const MEASURED = {
  regular: "32 41 46 84 64 96 78 28 40 40 50 84 32 37 32 34 64 64 64 64 64 64 64 64 64 64 34 34 84 84 84 56 102 69 69 73 77 67 62 78 76 30 50 67 56 87 75 79 67 79 73 67 62 74 69 99 69 67 69 40 34 40 84 56 50 62 64 55 64 62 36 64 64 28 28 58 28 98 64 62 64 64 42 53 40 64 60 82 60 60 53 64 34 64 84",
  bold: "35 46 53 84 70 101 88 31 46 46 53 84 38 42 38 37 70 70 70 70 70 70 70 70 70 70 40 40 84 84 84 62 100 78 77 74 83 69 69 83 84 38 56 78 64 100 84 85 74 85 77 73 69 82 78 111 78 73 73 46 37 46 84 56 50 68 72 60 72 68 44 72 72 35 35 67 35 105 72 69 72 72 50 60 48 72 66 93 65 66 59 72 37 72 84",
};
const TABLES = Object.fromEntries(Object.entries(MEASURED).map(([name, row]) => [name, row.split(" ").map(Number)]));

/** Width a reader would see: real advances for ASCII, a full em for wide scripts and emoji. */
function painted(value, size, weight, tracking = 0) {
  const table = weight >= 600 ? TABLES.bold : TABLES.regular;
  return textClusters(value).reduce((sum, cluster) => {
    const code = cluster.normalize("NFD").codePointAt(0);
    return sum + size * (code >= 0x20 && code < 0x7f ? table[code - 0x20] / 100 : code < 0x1100 ? 0.75 : 1) + tracking;
  }, 0);
}

function texts(svg) {
  return [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"([^>]*)>([^<]*)<\/text>/g)].map(([, x, y, attrs, body]) => {
    const value = body.replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'");
    const attr = name => attrs.match(new RegExp(`${name}="([^"]*)"`))?.[1];
    const mono = /monospace/.test(attrs);
    const size = Number(attr("font-size"));
    const tracking = Number(attr("letter-spacing") ?? 0);
    const width = mono ? textClusters(value).length * (size * 0.602 + tracking) : painted(value, size, Number(attr("font-weight")), tracking);
    const anchor = attr("text-anchor");
    const left = Number(x) - (anchor === "end" ? width : anchor === "middle" ? width / 2 : 0);
    return { value, y: Number(y), size, left, right: left + width };
  });
}

const NAMES = [
  "Maria Fernanda Gonz\u00e1lez Rodr\u00edguez",
  "\u674e\u5c0f\u9f99\u7684\u5f00\u6e90\u9879\u76ee\u548c\u65e5\u5e38\u8bb0\u5f55\u4e0e\u5206\u4eab\u7a7a\u95f4\u7ad9\u70b9\u4ee5\u53ca\u5176\u4ed6\u6709\u8da3\u7684\u4e8b\u60c5",
  "W".repeat(60),
  "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}".repeat(20),
  "Bo",
];
const LONG_LOGIN = "a-login-name-that-is-39-characters-long";

const profile = (name, extra = {}) => ({ name, login: LONG_LOGIN, repositories: 12, followers: 3, following: 4, ...extra });
const atlas = name => ({
  profile: { name, login: LONG_LOGIN, repositories: 12, followers: 3, stars: 9 },
  total: 10, activeDays: 3, density: 1, averagePerDay: 0.1, currentStreak: 1, longestStreak: 2,
  window: { from: "2025-12-29", to: "2026-12-28", days: 365 }, activity: [{ date: "2026-12-28", count: 1, level: 1 }],
  breakdown: { commits: 1, pullRequests: 1, reviews: 1, issues: 1 }, breakdownBasis: "public-profile-percentages",
  trend: { buckets: [1, 2], recent28Days: 3, changePercent: null, direction: "unavailable" },
  rhythm: { score: 10, level: "starting", basis: "x" }, generatedAt: "2026-12-28T12:00:00.000Z", source: "public-profile",
  languages: [{ name: "Jupyter Notebook", percentage: 40 }, { name: "Visual Basic .NET", percentage: 30 }, { name: "Game Maker Language", percentage: 30 }],
});

test("the width estimate is never narrower than common system faces", () => {
  for (const [name, weight] of [["regular", 400], ["bold", 700]]) {
    TABLES[name].forEach((advance, index) => {
      const character = String.fromCharCode(0x20 + index);
      assert.ok(estimateTextWidth(character, { size: 100, weight }) >= advance, `${name} ${JSON.stringify(character)}`);
    });
  }
});

test("names, logins, bios and places stay inside the Profile card in any script", () => {
  for (const width of [480, 720]) {
    for (const name of NAMES) {
      const drawn = texts(renderProfileCard(profile(name, { bio: `${name} ${name}`, location: name }), { width }));
      for (const item of drawn.filter(({ y }) => y < 140)) assert.ok(item.right <= width - 30, `${width}: ${item.value} ends at ${item.right}`);
      assert.ok(drawn.some(({ value }) => value === `@${LONG_LOGIN}`), "a GitHub login is never cut");
    }
  }
});

test("a full name that fits is printed whole", () => {
  const printed = (svg) => texts(svg).map(({ value }) => value);
  assert.ok(printed(renderProfileCard(profile(NAMES[0]))).includes(NAMES[0]));
  assert.ok(printed(renderAtlasCard(atlas(NAMES[0]))).includes(NAMES[0]));
});

test("the Atlas name and login leave the source label and window readable", () => {
  for (const width of [480, 620, 700, 860]) {
    for (const name of NAMES) {
      const drawn = texts(renderAtlasCard(atlas(name), { width }));
      const header = [[29, 28], [47, 45]];
      for (const [leftRow, rightRow] of header) {
        const left = drawn.find(({ y, left: x }) => y === leftRow && x === 56), right = drawn.find(({ y }) => y === rightRow);
        assert.ok(left.right < right.left, `${width}: ${left.value} meets ${right.value}`);
      }
      const languages = drawn.find(({ value }) => /40% · .*30% · .*30%$/.test(value));
      assert.ok(languages.right <= width - 20, languages.value);
    }
  }
});

test("the avatar letter is one whole character", () => {
  const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}", flag = "\u{1F1EC}\u{1F1E7}";
  for (const first of [family, flag, "e\u0301"]) {
    assert.ok(renderProfileCard(profile(`${first} Ann`)).includes(`>${first.toUpperCase()}</text>`));
    assert.ok(renderAtlasCard(atlas(`${first} Ann`)).includes(`>${first.toUpperCase()}</text>`));
  }
});

test("a project keeps its repository name and version inside its panel", () => {
  const projects = ["awesome-machine-learning-resources", "W".repeat(100), "x"].map((name, index) => ({
    name, lifecycle: "active", ci: "passing", stars: 123456,
    version: ["@changesets/cli@2.29.7-next.3", `@${"scope".repeat(20)}/pkg@12.0.1`, "v1"][index],
  }));
  for (const width of [480, 860]) {
    const drawn = texts(renderProjectBoard({ projects }, { width }));
    const panel = width === 480 ? 432 : 400;
    for (const item of drawn.filter(({ y }) => y > 60)) {
      const column = item.left > 24 + panel ? 1 : 0;
      assert.ok(item.right <= 24 + column * (panel + 12) + panel - 10, item.value);
    }
    const values = drawn.map(({ value }) => value);
    assert.ok(values.includes("awesome-machine-learning-resources"));
    assert.ok(values.includes("@changesets/cli@2.29.7-next.3"));
    assert.ok(values.some(value => value.endsWith("\u2026@12.0.1")), "the version survives a long package name");
    for (const version of drawn.filter(({ y, value }) => [114, 204, 294].includes(y) && !value.startsWith("\u2605"))) {
      const stars = drawn.find(({ y, value, left }) => y === version.y && value.startsWith("\u2605") && left > version.left);
      assert.ok(version.right < stars.left, `${version.value} meets ${stars.value}`);
    }
  }
});

test("a release row never lets its project and tag meet", () => {
  const releases = [
    { project: "awesome-machine-learning-resources", tag: "@changesets/cli@2.29.7-next.3" },
    { project: "W".repeat(100), tag: "W".repeat(255) },
    { project: "x", tag: "v2026.12.28-nightly.1234" },
  ].map(release => ({ ...release, publishedAt: "2026-12-20T00:00:00.000Z" }));
  for (const width of [480, 720]) {
    const svg = renderReleasesCard({ releases }, { width });
    const drawn = texts(svg);
    for (const y of [88, 122, 156]) {
      const [, project, tag] = drawn.filter(item => item.y === y);
      assert.ok(project.right < tag.left, `${width}: ${project.value} meets ${tag.value}`);
      assert.ok(tag.right <= width - 33);
    }
    assert.ok(drawn.some(({ value }) => value.endsWith("@2.29.7-next.3")), `${width}: the version is printed`);
    assert.ok(drawn.some(({ value }) => value === "v2026.12.28-nightly.1234"), `${width}: a tag beside a short name is whole`);
    assert.match(svg, /<desc>[^<]*awesome-machine-learning-resources @changesets\/cli@2\.29\.7-next\.3 on 2026-12-20/);
  }
});

test("a language name stops before its share", () => {
  const languages = ["Game Maker Language", "Jupyter Notebook", "W".repeat(40), "C"].map(name => ({ name, percentage: 25.5 }));
  for (const width of [480, 720]) {
    const drawn = texts(renderLanguagesCard({ languages }, { width }));
    const rows = drawn.filter(({ y }) => y >= 111);
    for (let index = 0; index < rows.length; index += 2) assert.ok(rows[index].right < rows[index + 1].left, `${width}: ${rows[index].value}`);
  }
});

test("fitting cuts between whole characters and bounds hostile input", () => {
  const style = { size: 10 };
  const flags = "\u{1F1EC}\u{1F1E7}".repeat(10);
  assert.equal(fitText(flags, 40, style), `${"\u{1F1EC}\u{1F1E7}".repeat(2)}\u2026`);
  assert.equal(fitText("  short  ", 400, style), "short");
  assert.equal(fitText(undefined, 400, style), "");
  assert.ok(fitText(`a${"\u0301".repeat(5000)}`, 400, style).length <= 121, "stacked marks are bounded");
  const marks = "\u0301".repeat(5000);
  for (const tag of [`package@v1${marks}`, `package${marks}@v1`, `${marks}@${marks}`]) {
    assert.ok(fitReleaseTag(tag, 60, style).length <= 241, "stacked marks are bounded on both sides of a version");
    const project = { name: "x", lifecycle: "active", ci: "passing", version: tag };
    assert.ok(renderProjectBoard({ projects: [project] }).length < 10_000);
    assert.ok(renderReleasesCard({ releases: [{ project: "x", tag, publishedAt: "2026-12-20T00:00:00.000Z" }] }).length < 10_000);
  }
  assert.equal(fitReleaseTag("v1.2.3", 400, style), "v1.2.3");
  assert.equal(fitReleaseTag("@leading", 20, style), fitText("@leading", 20, style));
  assert.equal(fitReleaseTag("package-name@", 30, style), fitText("package-name@", 30, style));
});

test("invisible characters cannot hide the width of a name", () => {
  // A joiner binds emoji only; between letters it draws nothing and every letter still takes room.
  for (const joiner of ["\u200d", "\u200c", "\u{E0100}"]) {
    const name = `W${joiner}`.repeat(40);
    const letters = value => [...value].filter(character => character === "W").length;
    for (const width of [480, 720]) {
      const shown = texts(renderProfileCard(profile(name), { width })).filter(({ value }) => value.includes("W"));
      assert.equal(letters(shown[0].value), 1, "the avatar holds one letter");
      assert.ok(letters(shown[1].value) * shown[1].size < width - 130, shown[1].value.length);
      const header = texts(renderAtlasCard(atlas(name), { width })).filter(({ value }) => value.includes("W"));
      assert.equal(letters(header[0].value), 1);
      assert.ok(letters(header[1].value) * header[1].size < width - 56);
    }
    const [, project, tag] = texts(renderReleasesCard({ releases: [{ project: "x", tag: name.repeat(3), publishedAt: "2026-12-20T00:00:00.000Z" }] }, { width: 480 })).filter(({ y }) => y === 88);
    assert.ok(tag.right - letters(tag.value) * tag.size * 0.6 > project.right, "a tag is cut too");
  }
});

test("joined emoji, tag flags and marks stay with their character", () => {
  const england = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
  const family = "\u{1F468}\u{1F3FD}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
  const heart = "\u2764\uFE0F\u200D\u{1F525}";
  const hindi = "\u0915\u094D\u200D\u0937";
  assert.deepEqual(textClusters(`${england}${family}${heart}e\u0301x`), [england, family, heart, "e\u0301", "x"]);
  assert.equal(textClusters(hindi).join(""), hindi);
  assert.equal(textClusters(`a${"\u0301".repeat(20)}`)[0].length, 7, "at most six marks belong to a letter");
  assert.ok(estimateTextWidth(family, { size: 10 }) >= 40, "a face without the joined picture draws four");
});

test("the Atlas card stays inside its byte budget with marks in every name", () => {
  const marked = `a${"\u{E0100}".repeat(300)}`;
  const days = Array.from({ length: 365 }, (_, index) => ({
    date: new Date(Date.UTC(2025, 11, 29) + index * 86_400_000).toISOString().slice(0, 10), count: 99_999, level: 4,
  }));
  const input = { ...atlas(marked), activity: days, languages: [40, 30, 30].map(percentage => ({ name: marked, percentage })) };
  input.profile = { ...input.profile, login: marked };
  for (const width of [480, 860]) {
    assert.ok(Buffer.byteLength(renderAtlasCard(input, { width, motion: "ambient" })) <= 30_000);
  }
});

test("a language keeps its name beside an unknown share", () => {
  for (const width of [480, 720]) {
    const values = texts(renderLanguagesCard({ languages: [{ name: "TypeScript" }, { name: "Rust" }] }, { width })).map(({ value }) => value);
    assert.ok(values.includes("TypeScript") && values.includes("Rust"), `${width}: ${values}`);
    assert.equal(values.filter(value => value === "unavailable").length, 2);
  }
});
