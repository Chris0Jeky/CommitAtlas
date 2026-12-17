import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activityBarPercent,
  buildStudioGalleryCards,
  contributionMetricLabel,
  contributionWindowLabel,
  describeProjectActionUrl,
  findProjectDraft,
  safeProjectActionUrl,
  starterCiPresentation,
  studioCiTone,
  studioCardMotionSummary,
  studioDashboardProjectHeading,
  studioProjectCiReading,
  studioSourceLabel,
  visibleProfileStars,
} from "./studio-presentation";

test("a stale board does not paint its cached CI conclusion as current", () => {
  assert.deepEqual(studioProjectCiReading({ boardMode: "stale", state: "passing", label: "Passing" }), {
    state: "stale",
    label: "Stale result",
    tone: "warn",
  });
  assert.deepEqual(studioProjectCiReading({ boardMode: "stale", state: "failing", label: "Failing" }), {
    state: "stale",
    label: "Stale result",
    tone: "warn",
  });
  assert.equal(studioCiTone("passing"), "good");
  assert.deepEqual(studioProjectCiReading({ boardMode: "live", state: "passing", label: "Passing" }), {
    state: "passing",
    label: "Passing",
    tone: "good",
  });
  assert.deepEqual(studioProjectCiReading({ boardMode: "live", state: "failing", label: "Failing" }), {
    state: "failing",
    label: "Failing",
    tone: "bad",
  });
  assert.deepEqual(studioProjectCiReading({ boardMode: "demo", state: "unconfigured", label: "Not configured" }), {
    state: "unconfigured",
    label: "Not configured",
    tone: "unknown",
  });
});

test("an unavailable board does not report the cleared project list as zero", () => {
  assert.equal(studioDashboardProjectHeading({
    boardCount: null,
    visibleDeclaredCount: 0,
    typedCount: 2,
    boardWithheld: true,
  }), "2 declared · board unavailable");
  assert.equal(studioDashboardProjectHeading({
    boardCount: null,
    visibleDeclaredCount: 2,
    typedCount: 2,
    boardWithheld: false,
  }), "2 declared projects");
  assert.equal(studioDashboardProjectHeading({
    boardCount: 2,
    visibleDeclaredCount: 2,
    typedCount: 2,
    boardWithheld: false,
  }), "2 declared projects");
  assert.equal(studioDashboardProjectHeading({
    boardCount: 0,
    visibleDeclaredCount: 0,
    typedCount: 0,
    boardWithheld: false,
  }), "0 declared projects");
});

test("starter CI never invents a healthy state", () => {
  // Both rows are unknown, but they are not the *same* unknown: nothing to watch, versus something
  // to watch that has not been watched. The rack vocabulary has a distinct word for each.
  assert.deepEqual(starterCiPresentation("  "), {
    label: "Not configured",
    tone: "unknown",
    state: "unconfigured",
    workflowLabel: "Not configured",
  });
  assert.deepEqual(starterCiPresentation(" ci.yml "), {
    label: "Preview required",
    tone: "unknown",
    state: "unavailable",
    workflowLabel: "ci.yml",
  });
});

test("zero contribution days have no positive activity bar", () => {
  assert.equal(activityBarPercent(0, 8), 0);
  assert.equal(activityBarPercent(1, 8), 12.5);
  assert.equal(activityBarPercent(1, 100), 8);
  assert.equal(activityBarPercent(8, 8), 100);
});

test("contribution labels distinguish the total and activity windows", () => {
  assert.equal(contributionMetricLabel(120), "Contributions · 120d");
  assert.equal(contributionMetricLabel(null), "Contributions");
  assert.equal(contributionWindowLabel(120, 28), "28-day activity · 120-day total");
});

test("truncated repository profiles never expose partial star totals", () => {
  assert.equal(visibleProfileStars(999, true), null);
  assert.equal(visibleProfileStars(17, false), 17);
});

test("draft matching normalizes repository whitespace and case", () => {
  const drafts = [{ repo: " beta ", docs: "https://github.com/acme/beta" }];
  assert.equal(findProjectDraft(drafts, "Beta"), drafts[0]);
});

test("project actions use the shared host and credential boundary", () => {
  assert.equal(safeProjectActionUrl(" https://github.com/acme/atlas/docs "), "https://github.com/acme/atlas/docs");
  assert.equal(safeProjectActionUrl("https://docs.github.com/en/actions"), "https://docs.github.com/en/actions");
  assert.equal(safeProjectActionUrl("https://attacker.example/package"), null);
  assert.equal(safeProjectActionUrl("https://github.com.attacker.example/package"), null);
  assert.equal(safeProjectActionUrl("http://github.com/acme/atlas"), null);
  assert.equal(safeProjectActionUrl("https://token@github.com/acme/atlas"), null);
  assert.equal(safeProjectActionUrl("not a URL"), null);
});

test("plain-http project actions stay visible with field validation", () => {
  const presented = describeProjectActionUrl("http://example.com/guide");
  assert.equal(presented.href, null);
  assert.equal(presented.raw, "http://example.com/guide");
  assert.ok(presented.error, "http URL must surface a visible field message");
  assert.match(presented.error ?? "", /HTTPS/i);
});

test("non-allowlisted project actions stay visible with field validation", () => {
  const presented = describeProjectActionUrl("https://example.com/install.sh");
  assert.equal(presented.href, null);
  assert.equal(presented.raw, "https://example.com/install.sh");
  assert.ok(presented.error, "non-allowlisted host must surface a visible field message");
  assert.match(presented.error ?? "", /allowed host/i);
});

test("valid project actions still normalize and empty values stay quiet", () => {
  const valid = describeProjectActionUrl(" https://github.com/acme/atlas/docs ");
  assert.equal(valid.href, "https://github.com/acme/atlas/docs");
  assert.equal(valid.raw, "https://github.com/acme/atlas/docs");
  assert.equal(valid.error, null);

  const empty = describeProjectActionUrl("   ");
  assert.equal(empty.href, null);
  assert.equal(empty.raw, "");
  assert.equal(empty.error, null);
});

test("project rows keep invalid actions visible instead of dropping them", () => {
  const source = readFileSync(new URL("./studio-client.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("describeProjectActionUrl"), "rows must describe draft URLs instead of filtering them silently");
  assert.ok(source.includes("project-action-invalid"), "rows must keep the typed value visible");
  assert.ok(source.includes('role="alert"'), "rows must surface an inline field message");
});

test("gallery exposes only selected, currently available cards", () => {
  const selectedCards = new Set([
    "atlas",
    "profile",
    "streak",
    "breakdown",
    "rhythm",
    "activity",
    "languages",
    "projects",
  ] as const);
  const cards = buildStudioGalleryCards({
    selectedCards,
    availability: { demo: false, hasCurrentContributions: false, hasCurrentLanguages: true },
    projectCount: 3,
  });

  assert.deepEqual(cards.map((card) => card.kind), ["profile", "languages", "projects"]);
  assert.equal(cards.find((card) => card.kind === "projects")?.dimensions, "720 × 248");
  assert.equal(cards.find((card) => card.kind === "profile")?.compact, false);
});

test("gallery pairs the two insight cards with truthful presentation metadata", () => {
  const cards = buildStudioGalleryCards({
    selectedCards: new Set([
      "atlas",
      "profile",
      "streak",
      "breakdown",
      "rhythm",
      "activity",
      "languages",
      "projects",
    ] as const),
    availability: { demo: true, hasCurrentContributions: false, hasCurrentLanguages: false },
    projectCount: 2,
  });

  assert.deepEqual(cards.map((card) => card.kind), [
    "atlas",
    "profile",
    "streak",
    "breakdown",
    "rhythm",
    "activity",
    "languages",
    "projects",
  ]);
  assert.deepEqual(cards.map((card) => card.span), ["full", "full", "full", "full", "full", "full", "full", "full"]);
  assert.equal(cards.find((card) => card.kind === "breakdown")?.dimensions, "720 × 220");
  assert.match(cards.find((card) => card.kind === "breakdown")?.purpose ?? "", /exact categorized counts.*public-profile percentages/i);
  assert.match(cards.find((card) => card.kind === "rhythm")?.purpose ?? "", /transparent personal consistency.*not a GitHub rank/i);
});

test("gallery selection and empty projects independently remove their previews", () => {
  const cards = buildStudioGalleryCards({
    selectedCards: new Set(["atlas", "projects"] as const),
    availability: { demo: true, hasCurrentContributions: false, hasCurrentLanguages: false },
    projectCount: 0,
  });

  assert.deepEqual(cards.map((card) => card.kind), ["atlas"]);
  assert.equal(cards[0]?.span, "full");
});

test("gallery source labels do not overstate unknown provenance", () => {
  assert.equal(studioSourceLabel("synthetic-demo"), "Synthetic demo");
  assert.equal(studioSourceLabel("public-profile"), "Public profile");
  assert.equal(studioSourceLabel("github-profile-html"), "Public profile");
  assert.equal(studioSourceLabel("public-github"), "Public GitHub");
  assert.equal(studioSourceLabel("github-rest"), "Public GitHub");
  assert.equal(studioSourceLabel("github-graphql"), "Public GitHub");
  assert.equal(studioSourceLabel("unexpected"), "Source unavailable");
});

test("Studio text inputs retain an explicit keyboard focus treatment", () => {
  // Asserted as a property rather than as a byte string: the previous version pinned one exact
  // declaration, which made it fail the moment the ring changed colour and pass for a selector
  // whose element no longer existed. What has to stay true is that a text field shows focus, and
  // shows it *inside* its wrapper where it cannot be mistaken for a thicker border.
  const css = readFileSync(new URL("../globals.css", import.meta.url), "utf8");
  const rule = /\.text-field input:focus-visible[^{]*\{([^}]*)\}/.exec(css);
  assert.ok(rule, "text inputs have no focus-visible rule of their own");
  assert.match(rule[1], /outline:\s*2px solid/);
  assert.match(rule[1], /outline-offset:\s*-\d/);
  assert.match(css, /\.text-field:focus-within \{ border-color:/);
});

test("Studio exposes exactly the three hosted motion profiles", () => {
  const source = readFileSync(new URL("./studio-client.tsx", import.meta.url), "utf8");
  for (const profile of ["none", "subtle", "ambient"]) {
    assert.ok(source.includes(`setMotion("${profile}")`), `missing ${profile} selector`);
  }
  assert.ok(!source.includes('setMotion("cinematic")'));
});

test("Studio card counter copy acknowledges bounded ambient loops instead of denying them", () => {
  assert.equal(studioCardMotionSummary(null), null);
  assert.equal(studioCardMotionSummary({ animatedElements: 0, loopingGroups: 0 }), "No animation nodes or styles are in this render.");
  assert.equal(studioCardMotionSummary({ animatedElements: 1, loopingGroups: 0 }), "One-shot entrance motion only; no looping groups are present.");
  assert.equal(studioCardMotionSummary({ animatedElements: 1, loopingGroups: 1 }), "Decorative ambient texture with 1 looping group; Studio previews loop indefinitely and README embeds stop at 45 seconds.");
  assert.equal(studioCardMotionSummary({ animatedElements: 3, loopingGroups: 2 }), "Decorative ambient texture with 2 looping groups; Studio previews loop indefinitely and README embeds stop at 45 seconds.");
});
