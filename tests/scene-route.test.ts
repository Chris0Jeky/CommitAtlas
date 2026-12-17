import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "@/app/api/v1/scenes/[id]/route";
import { GitHubClient } from "@/lib/github/client";
import { demoContributions, demoProfile } from "@/lib/github/demo";
import { withWorkerEnv } from "@/lib/runtime-env";

const scene = (id: string, query: string) =>
  new Request(`https://example.test/api/v1/scenes/${id}.svg?${query}`);

function call(id: string, query: string) {
  return GET(scene(id, query), { params: Promise.resolve({ id: `${id}.svg` }) });
}

test("hosts the evidence-coverage scene from the public snapshot", async () => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    const response = await call("evidence-coverage", "user=octocat&demo=true");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/svg+xml; charset=utf-8");
    assert.match(response.headers.get("etag") ?? "", /^W\/"[a-f\d]{64}"$/);
    assert.equal(response.headers.get("cache-control"), "public, max-age=60, s-maxage=300");
    assert.match(response.headers.get("content-security-policy") ?? "", /style-src 'none'/);
    assert.doesNotMatch(response.headers.get("content-security-policy") ?? "", /unsafe-inline/);
    const body = await response.text();
    assert.match(body, /^<svg [^>]*role="img"/);
    assert.match(body, /<title>Evidence coverage<\/title>/);
    assert.doesNotMatch(body, /<script|foreignObject|onload=/i);

    const ambient = await call("evidence-coverage", "user=octocat&demo=true&motion=ambient");
    assert.equal(ambient.status, 200);
    const ambientBody = await ambient.text();
    const csp = ambient.headers.get("content-security-policy") ?? "";
    if (ambientBody.includes("<style")) assert.match(csp, /style-src 'unsafe-inline'/);
    else assert.match(csp, /style-src 'none'/);
  });
});

test("rejects an unknown scene, cinematic motion, and an unknown pack", async () => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    const missing = await call("not-a-scene", "user=octocat&demo=true");
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    assert.equal((await missing.json()).error.code, "github_not_found");

    const cinematic = await call("evidence-coverage", "user=octocat&demo=true&motion=cinematic");
    assert.equal(cinematic.status, 400);
    assert.equal((await cinematic.json()).error.code, "invalid_input");

    const pack = await call("evidence-coverage", "user=octocat&demo=true&pack=nebula");
    assert.equal(pack.status, 400);
    assert.equal((await pack.json()).error.code, "invalid_input");

    const nope = await call("evidence-coverage", "user=octocat&demo=true&pack=nope");
    assert.equal(nope.status, 400);
    assert.equal((await nope.json()).error.code, "invalid_input");
  });
});

test("hosted scenes honor the studio timing target with CSS indefinite loops", async () => {
  await withWorkerEnv({ GITHUB_TOKEN: "" }, async () => {
    for (const id of ["evidence-coverage", "activity-terrain", "chronograph", "lifecycle-map"]) {
      const query = "user=octocat&repos=atlas&states=atlas%3Aactive&workflows=atlas%3Aci.yml&demo=true&motion=ambient&target=studio";
      const response = await call(id, query);
      assert.equal(response.status, 200, `${id} studio status`);
      assert.equal(response.headers.get("location"), null, `${id} studio canonical redirect`);
      assert.match(response.headers.get("content-security-policy") ?? "", /style-src 'unsafe-inline'/, `${id} studio CSP`);
      const body = await response.text();
      assert.match(body, /prefers-reduced-motion:reduce/u, `${id} studio reduced motion`);
      assert.match(body, /animation-iteration-count:[0-9.,]*infinite/u, `${id} studio infinite loop`);
      assert.doesNotMatch(body, /repeatDur=/u, `${id} studio bound`);
      const metadata = JSON.parse(response.headers.get("x-commitatlas-scene-metadata") ?? "null");
      assert.equal(metadata.bytes, new TextEncoder().encode(body).length, `${id} metadata bytes`);
      assert.ok(metadata.animatedElements > 0, `${id} metadata animated elements`);
      const still = await call(id, "user=octocat&repos=atlas&states=atlas%3Aactive&workflows=atlas%3Aci.yml&demo=true&target=studio");
      assert.equal(still.status, 200, `${id} studio still status`);
      assert.match(still.headers.get("content-security-policy") ?? "", /style-src 'none'/, `${id} studio still CSP`);
      const stillBody = await still.text();
      assert.doesNotMatch(stillBody, /<style|<animate|repeatDur/u, `${id} studio still motion`);
      const stillMetadata = JSON.parse(still.headers.get("x-commitatlas-scene-metadata") ?? "null");
      assert.equal(stillMetadata.animatedElements, 0, `${id} studio still animated elements`);
      assert.equal(stillMetadata.loopingGroups, 0, `${id} studio still looping groups`);
      const invalid = await call(id, "user=octocat&demo=true&target=cinema");
      assert.equal(invalid.status, 400, `${id} invalid target`);
      assert.equal(invalid.headers.has("x-commitatlas-scene-metadata"), false);
    }
  });
});

test("token-backed scene plates are never marked publicly cacheable", async (t) => {
  let sourceCalls = 0;
  t.mock.method(GitHubClient.prototype, "fetchProfile", async (login: string) => {
    sourceCalls += 1;
    return demoProfile(login);
  });
  t.mock.method(GitHubClient.prototype, "fetchContributions", async (login: string, days: number | "auto") => {
    sourceCalls += 1;
    return demoContributions(login, days === "auto" ? 7 : days);
  });
  await withWorkerEnv({ GITHUB_TOKEN: "test-token-not-real" }, async () => {
    // Canonical parser form (demo=false), so the request is not redirected before the cache header.
    const response = await call("evidence-coverage", "user=octocat&demo=false");
    assert.equal(response.status, 200);
    assert.equal(sourceCalls, 2, "token-backed scene must use the authenticated sources");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });
});
