import assert from "node:assert/strict";
import test from "node:test";
import { launchWithWebGL } from "./webgl-browser.mjs";

function launcher(...contexts) {
  const browsers = [];
  return { browsers, launch: async () => {
    const context = contexts[browsers.length];
    const browser = { closed: 0, close: async () => { browser.closed += 1; }, newPage: async () => ({
      evaluate: async () => { if (context instanceof Error) throw context; return context; }, close: async () => {},
    }) };
    browsers.push(browser);
    return browser;
  } };
}

test("a browser without WebGL2 is closed, reported and replaced", async () => {
  const { browsers, launch } = launcher(false, true, true), lines = [];
  assert.equal(await launchWithWebGL(launch, { report: line => lines.push(line) }), browsers[1]);
  assert.deepEqual(browsers.map(({ closed }) => closed), [1, 0]);
  assert.deepEqual(lines, ["Browser 1 of 3 gave no WebGL2 context"]);
});

test("no WebGL2 in any browser is a failure, not a skip", async () => {
  const { browsers, launch } = launcher(false, false, false);
  await assert.rejects(launchWithWebGL(launch, { report: () => {} }), /WebGL2 context unavailable in 3 browsers/);
  assert.deepEqual(browsers.map(({ closed }) => closed), [1, 1, 1]);
});

test("any other fault of the browser is passed on at once", async () => {
  const { browsers, launch } = launcher(new Error("page crashed"), true);
  await assert.rejects(launchWithWebGL(launch, { report: () => {} }), /page crashed/);
  assert.deepEqual(browsers.map(({ closed }) => closed), [1]);
});
