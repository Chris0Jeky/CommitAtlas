import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function workerConfig() {
  const source = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  return JSON.parse(source.replace(/^\s*\/\/.*$/gm, ""));
}

test("the Worker enables redirect: error before the runtime default date", () => {
  const config = workerConfig();
  const client = readFileSync(new URL("../packages/github/src/client.ts", import.meta.url), "utf8");
  assert.match(client, /redirect: "error"/, "public profile collection still relies on redirect: error");
  assert.match(config.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  if (config.compatibility_date < "2026-12-22") {
    assert.ok(
      config.compatibility_flags.includes("fetch_redirect_error"),
      "compatibility_flags must include fetch_redirect_error so Workers sends the public-profile request instead of rejecting it locally",
    );
  }
  assert.ok(config.compatibility_flags.includes("nodejs_compat"), "node compatibility remains enabled");
});
