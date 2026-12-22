import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasDuplicateStudioRepository,
  pickStudioStagePicture,
  studioStageRetention,
  studioStageState,
  resolveStudioStage,
  studioDraftMatchesPreview,
  studioMotionHint,
  studioPreviewRetention,
  studioRetainedNote,
  studioStageMayRequest,
  studioDraftFromPreview,
  studioFieldIssues,
  studioProjectFieldId,
  studioStageNote,
  STUDIO_HANDLE_FIELD_ID,
} from "./studio-draft";

const REPOSITORY = /^(?!\.{1,2}$)(?!.*\.\.)[a-z\d._-]{1,100}$/i;
const isRepository = (name: string) => REPOSITORY.test(name);
const project = (id: number, repo: string, workflow = "") => ({ id, repo, workflow });

test("a valid draft has no issues and blank projects are ignored", () => {
  assert.deepEqual(studioFieldIssues({ handle: "octocat", projects: [project(1, "Hello-World"), project(2, "  ", "../x")] }, isRepository), []);
});

test("a handle with spaces around it is accepted, as Preview trims it", () => {
  assert.deepEqual(studioFieldIssues({ handle: " octocat ", projects: [] }, isRepository), []);
});

test("an empty or malformed handle is reported on the handle field", () => {
  for (const handle of ["", "   ", "-bad", "two--hyphens-", "a".repeat(40), "has space"]) {
    const [issue] = studioFieldIssues({ handle, projects: [] }, isRepository);
    assert.equal(issue?.fieldId, STUDIO_HANDLE_FIELD_ID, JSON.stringify(handle));
    assert.match(issue.message, /GitHub handle/);
  }
});

test("issues come in the order Preview refuses: handle, repositories, then workflows", () => {
  const issues = studioFieldIssues({
    handle: "",
    projects: [project(4, "ok", "../ci.yml"), project(5, "a,b"), project(6, "also bad!")],
  }, isRepository);
  assert.deepEqual(issues.map((issue) => issue.fieldId), [
    STUDIO_HANDLE_FIELD_ID,
    studioProjectFieldId(5, "repo"),
    studioProjectFieldId(6, "repo"),
    studioProjectFieldId(4, "workflow"),
  ]);
});

test("restoring puts back the projects as typed, not the sanitized list", () => {
  const typed = [project(1, "Hello-World", "ci.yml"), project(2, "Spoon-Knife")];
  const draft = studioDraftFromPreview({
    owner: "octocat", demo: true, theme: "paper", motion: "none", layout: "compact", pack: "orbital",
    scenes: ["lifecycle-map"], draftProjects: typed,
  });
  assert.equal(draft.handle, "octocat");
  assert.equal(draft.theme, "paper");
  assert.deepEqual([...draft.scenes], ["lifecycle-map"]);
  assert.deepEqual(draft.projects, typed);
  assert.notEqual(draft.projects[0], typed[0], "the restored rows are copies, so editing them cannot rewrite the receipt");
});

const stage = (theme: string, demo: boolean) => ({ owner: "octocat", projects: [], theme, demo, motion: "subtle" as const, layout: "wide" as const });

test("a synthetic draft renders itself; a live draft and an invalid one keep the last preview", () => {
  const draft = stage("paper", true);
  const preview = stage("ember", true);
  assert.deepEqual(resolveStudioStage({ draft, preview, issueCount: 0 }), { config: draft, basis: "draft" });
  const live = stage("paper", false);
  assert.deepEqual(resolveStudioStage({ draft: live, preview, issueCount: 0 }), { config: preview, basis: "live-waiting" });
  assert.deepEqual(resolveStudioStage({ draft, preview, issueCount: 1 }), { config: preview, basis: "invalid-draft" });
  assert.deepEqual(resolveStudioStage({ draft: live, preview, issueCount: 1 }), { config: preview, basis: "live-waiting" });
});

test("the card note never calls a draft confirmed", () => {
  assert.match(studioStageNote("draft", false), /Press Preview/);
  assert.match(studioStageNote("draft", true), /Matches the last preview/);
  assert.match(studioStageNote("live-waiting", false), /press Preview/);
  assert.match(studioStageNote("invalid-draft", false), /needs a valid value/);
  for (const basis of ["draft", "preview", "live-waiting", "invalid-draft"] as const) {
    assert.doesNotMatch(studioStageNote(basis, false), /[\u2013\u2014]/);
  }
});

test("the big card starts a live request only for a new Preview run", () => {
  const first = {}; const second = {};
  assert.equal(studioStageMayRequest(true, null, null), true, "synthetic is always free");
  assert.equal(studioStageMayRequest(false, first, first), false, "back to Live with no new run keeps the picture");
  assert.equal(studioStageMayRequest(false, null, null), false);
  assert.equal(studioStageMayRequest(false, second, first), true, "a finished Preview run may show its live card");
});

test("a failed board does not make current cards look previous", () => {
  assert.equal(studioPreviewRetention("k1", "k1", "k1-without-projects", false), "current");
  assert.equal(studioPreviewRetention("k2", "k1", "k1-without-projects", false), "moved-on");
  assert.equal(studioPreviewRetention("k1", "k1", "k1-without-projects", true), "unconfirmed");
  assert.equal(studioPreviewRetention("s", null, "s", false), "current");
});

test("the retained note says what is true for each case", () => {
  assert.equal(studioRetainedNote("current", false, "octocat"), null);
  assert.match(studioRetainedNote("moved-on", false, "octocat") ?? "", /Your draft is different/);
  const loading = studioRetainedNote("unconfirmed", true, "octocat") ?? "";
  const failed = studioRetainedNote("unconfirmed", false, "octocat") ?? "";
  assert.match(loading, /Refreshing @octocat/);
  assert.match(failed, /did not finish/);
  for (const text of [loading, failed]) assert.doesNotMatch(text, /draft is different/);
});

const link = { repo: "Hello-World", lifecycle: "active", workflow: "", docs: "", install: "", download: "" };
const settings = (projects = [link]) => ({ owner: "octocat", demo: true, theme: "ember", motion: "subtle", layout: "wide", pack: "survey", scenes: [] as string[], projects });

test("Restore counts link edits as a change and ignores blank rows and whitespace", () => {
  assert.equal(studioDraftMatchesPreview(settings(), settings()), true);
  assert.equal(studioDraftMatchesPreview({ ...settings(), owner: " octocat " }, settings()), true);
  assert.equal(studioDraftMatchesPreview(settings([link, { ...link, repo: "  " }]), settings()), true);
  for (const field of ["docs", "install", "download"] as const) {
    assert.equal(studioDraftMatchesPreview(settings([{ ...link, [field]: "https://example.com" }]), settings()), false, field);
  }
  assert.equal(studioDraftMatchesPreview({ ...settings(), scenes: ["lifecycle-map"] }, settings()), false);
});

test("each motion choice has its own plain line", () => {
  const lines = ["subtle", "ambient", "none"].map(studioMotionHint);
  assert.equal(new Set(lines).size, 3);
  for (const line of lines) assert.doesNotMatch(line, /[\u2013\u2014]/);
});

test("everything the API refuses gets a message on its own field", () => {
  const at = (handle: string, repos: string[]) => studioFieldIssues(
    { handle, projects: repos.map((repo, id) => ({ id, repo, workflow: "" })) }, isRepository).map((issue) => issue.fieldId);
  assert.deepEqual(at("octo--cat", []), ["studio-handle"]);
  assert.deepEqual(at("octocat", ["foo..bar"]), [studioProjectFieldId(0, "repo")]);
  assert.deepEqual(at("octocat", ["Hello-World", "", "hello-world"]), [studioProjectFieldId(2, "repo")]);
  assert.deepEqual(at("octocat", ["Hello-World", "Spoon-Knife"]), []);
  assert.equal(hasDuplicateStudioRepository([{ repo: "a" }, { repo: " A " }]), true);
  assert.equal(hasDuplicateStudioRepository([{ repo: "" }, { repo: " " }]), false);
});

test("a live card that nothing newer confirms is called previous", () => {
  const newest = { newest: true, failed: false };
  assert.equal(studioStageState(false, studioStageRetention("current", newest)).chip, "Live public");
  for (const retention of ["unconfirmed", "moved-on", "refreshing"] as const) {
    const state = studioStageState(false, studioStageRetention(retention, newest));
    assert.equal(state.chip, "Previous live", retention);
    assert.ok(state.line, retention);
  }
  assert.equal(studioStageState(false, studioStageRetention("current", { newest: true, failed: true })).chip, "Previous live");
  assert.equal(studioStageState(false, studioStageRetention("current", { newest: false, failed: false })).chip, "Previous live");
  assert.equal(studioStageState(true, "unconfirmed").chip, "Synthetic");
});

test("returning to the live preview shows its own card, not the newest synthetic one", () => {
  const live = { url: "/live" }; const demo = { url: "/other" };
  assert.equal(pickStudioStagePicture({ url: "/live", demo: false }, { demo, live }, demo), live);
  assert.equal(pickStudioStagePicture({ url: "/new-live", demo: false }, { demo, live }, demo), demo);
  assert.equal(pickStudioStagePicture({ url: "/other", demo: true }, { demo, live }, live), demo);
  assert.equal(pickStudioStagePicture({ url: "/other", demo: true }, { demo: null, live }, live), live);
});
