import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { GET as atlas } from "@/app/api/v1/cards/atlas.svg/route";
import { GET as languages } from "@/app/api/v1/cards/languages.svg/route";
import { withPublicLastGood } from "@/lib/last-good";
import { withWorkerEnv } from "@/lib/runtime-env";

/** Answers as GitHub does for an account whose repository list takes several pages, without any network. */
function github(context: TestContext, repositories: number, refuse: { later: boolean; workflow?: boolean }) {
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/users/octocat") {
      return Response.json({ login: "octocat", name: "Octo Cat", html_url: "https://github.com/octocat", public_repos: repositories, followers: 1, following: 2 });
    }
    if (url.pathname === "/users/octocat/repos") {
      const page = Number(url.searchParams.get("page") ?? 1);
      if (page > 1 && refuse.later) return new Response("", { status: 429 });
      const size = Math.max(0, Math.min(100, repositories - (page - 1) * 100));
      return Response.json(Array.from({ length: size }, () => ({ private: false, stargazers_count: 1, forks_count: 0, language: page === 1 ? "TypeScript" : "Rust" })));
    }
    if (url.pathname === "/users/octocat/contributions") return new Response(calendar(url), { headers: { "content-type": "text/html" } });
    if (url.pathname === "/repos/octocat/atlas") {
      return Response.json({ private: false, name: "atlas", html_url: "https://github.com/octocat/atlas", default_branch: "main", stargazers_count: 1, forks_count: 0, open_issues_count: 0 });
    }
    if (refuse.workflow && url.pathname === "/repos/octocat/atlas/branches/main") return new Response("", { status: 403 });
    return new Response("{}", { status: 404 });
  });
}

/** GitHub's public contribution calendar of the year asked for, one contribution a day up to today. */
function calendar(asked: URL): string {
  const today = new Date().toISOString().slice(0, 10);
  const year = Number((asked.searchParams.get("from") ?? today).slice(0, 4));
  const cells: string[] = [];
  for (let at = Date.UTC(year, 0, 1); at < Date.UTC(year + 1, 0, 1); at += 86_400_000) {
    const date = new Date(at).toISOString().slice(0, 10);
    const count = date > today ? 0 : 1;
    cells.push(`<td data-date="${date}" data-level="${count}"></td><tool-tip>${count ? "1 contribution" : "No contributions"} on ${date}.</tool-tip>`);
  }
  return `<div data-percentages="{&quot;Commits&quot;:100,&quot;Pull requests&quot;:0,&quot;Issues&quot;:0,&quot;Code review&quot;:0}">${cells.join("")}</div>`;
}

const card = "https://example.test/api/v1/cards/languages.svg?user=octocat&demo=false&theme=aurora&motion=none";

function hosted() {
  const saved = new Map<string, string>();
  return async (now: string) => {
    const pending: Promise<unknown>[] = [];
    const request = new Request(card);
    const response = await withPublicLastGood(request, () => languages(request), {
      publicOnly: true, now: () => new Date(now), waitUntil: (promise) => { pending.push(promise); },
      store: { get: async (key) => saved.get(key) ?? null, put: async (key, value) => { saved.set(key, value); } },
    });
    await Promise.all(pending);
    return response;
  };
}

test("a repository list that GitHub stops halfway falls back to the saved languages card", async (context) => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    const open = hosted();
    const now = Date.now();
    github(context, 150, { later: false });
    const whole = await open(new Date(now).toISOString());
    assert.equal(whole.status, 200);
    assert.match(await whole.text(), /Rust/u);

    context.mock.restoreAll();
    github(context, 150, { later: true });
    const saved = await open(new Date(now + 3_600_000).toISOString());
    assert.equal(saved.status, 200, "a picture, not an error that a README shows as a broken image");
    assert.equal(saved.headers.get("x-commitatlas-data-state"), "stale");
    const body = await saved.text();
    assert.match(body, /STALE SNAPSHOT/u);
    assert.match(body, /Rust/u);
  });
});

test("without a saved card an unfinished list is an error that can be tried again, never a partial distribution", async (context) => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    github(context, 150, { later: true });
    const response = await hosted()(new Date().toISOString());
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error.code, "github_unavailable");
  });
});

test("an account with more repositories than one request reads stays a lasting refusal", async (context) => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    for (const repositories of [500, 501]) {
      github(context, repositories, { later: false });
      const response = await hosted()(new Date().toISOString());
      assert.equal(response.status, 502, String(repositories));
      assert.equal((await response.json()).error.code, "invalid_response", String(repositories));
      context.mock.restoreAll();
    }
  });
});

test("the Atlas receipt says partial whenever the picture does", async (context) => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    const plain = "https://example.test/api/v1/cards/atlas.svg?user=octocat&demo=false&theme=aurora&days=30&motion=none&layout=wide";
    const board = "https://example.test/api/v1/cards/atlas.svg?user=octocat&repos=atlas&states=atlas%3Aactive&workflows=atlas%3Aci.yml&demo=false&theme=aurora&days=30&motion=none&layout=wide";
    for (const [name, url, repositories, refuse, state] of [
      ["everything read", plain, 3, { later: false }, "ready"],
      ["an unfinished repository list", plain, 150, { later: true }, "partial"],
      ["a build GitHub would not show", board, 3, { later: false, workflow: true }, "partial"],
    ] as const) {
      github(context, repositories, refuse);
      const response = await atlas(new Request(url));
      assert.equal(response.status, 200, `${name}: ${response.headers.get("location")}`);
      assert.equal(JSON.parse(response.headers.get("x-commitatlas-card-metadata")!).state, state, name);
      assert.equal(/PARTIAL/iu.test(await response.text()), state === "partial", name);
      context.mock.restoreAll();
    }
  });
});
