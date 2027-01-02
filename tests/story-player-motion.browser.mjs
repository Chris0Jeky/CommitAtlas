/** Offline exercise of the actual WebGL story player. Supply the external browser as for Studio QA. */
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { launchWithWebGL } from "./webgl-browser.mjs";

const { values } = parseArgs({ options: { "playwright-cli": { type: "string" }, "browser-executable": { type: "string" } } });
if (!values["playwright-cli"]) throw new Error("Pass --playwright-cli PATH_TO_PLAYWRIGHT_CLI_JS");
const { chromium } = await import(pathToFileURL(path.join(path.dirname(values["playwright-cli"]), "index.js")).href).then(m => m.default ?? m);
const bundle = await build({ entryPoints: ["app/story/engine.ts"], bundle: true, write: false, format: "iife", globalName: "story", platform: "browser", tsconfig: "tsconfig.json" });
const browser = await launchWithWebGL(() => chromium.launch({ executablePath: values["browser-executable"], headless: true, args: ["--enable-unsafe-swiftshader"] }));
try {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1024, height: 600 } });
  await page.route("**/*", route => route.abort());
  await page.setContent('<main style="height:400px;width:640px"><canvas></canvas><time></time><output></output><input type="range"><div id="line"></div></main>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(async () => {
    const scene = document.querySelector("main"), canvas = scene.querySelector("canvas");
    let clock = 10, id = 0, draws = 0;
    const pending = new Map();
    window.requestAnimationFrame = fn => { pending.set(++id, fn); return id; };
    window.cancelAnimationFrame = key => { pending.delete(key); };
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function(...args) { draws++; return draw.apply(this, args); };
    const commits = [1, 0, 3], recording = {
      schemaVersion: 1, kind: "commitatlas-story-recording", repo: "example/fixture", head: "a".repeat(40),
      commits: 4, merges: 0, span: { from: "2026-01-01", to: "2026-01-21" }, stepDays: 7,
      areas: [], rings: commits.map(n => ({ commits: n, touches: [] })),
      moments: ["2026-01-01", "2026-01-17"].map((date, i) => ({ id: "moment-"+i, date, title: "Synthetic moment", mark: "first", bin: null, origin: "observed", source: "https://example.invalid/fixture" })),
      chapters: [{ from: "2026-01-01", to: "2026-01-21", title: "Synthetic chapter", line: "Example.", commits: 4 }], limitations: ["Synthetic."],
    };
    let state;
    const engine = new window.story.StoryEngine(recording, { scene, canvas, names: [], pins: [], date: scene.querySelector("time"), commits: scene.querySelector("output"), slider: scene.querySelector("input"), timeline: document.querySelector("#line") }, next => { state = next; }, () => {});
    const started = await engine.start();
    if (!started) throw new Error("WebGL2 context unavailable: this is not a passing test");
    // Registered after the player's own listener, so a change counted here has already reached the player.
    let changes = 0;
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => { changes++; });
    window.probe = { engine, changes: () => changes, draws: () => draws, state: () => state, step(n) {
      for (let t = 0; t < n; ++t) {
        clock += 1000 / 60; const current = [...pending.values()]; pending.clear();
        current.forEach(fn => fn(clock));
      }
      return { draws, state, date: scene.querySelector("time").textContent, count: scene.querySelector("output").textContent };
    } };
  });
  const result = await page.evaluate(() => {
    const p = window.probe; p.step(2); p.engine.play(); const first = p.step(2);
    const held = p.step(170); const next = p.step(100); p.engine.pause(); return { first, held, next };
  });
  console.log(JSON.stringify({ browser: browser.version(), sameSlideDraws: result.held.draws - result.first.draws, nextSlideDraws: result.next.draws - result.held.draws, first: result.first.state.cue, next: result.next.state.cue }));
  assert.equal(result.held.draws, result.first.draws, "4-second still slide should not repaint unchanged WebGL frames");
  assert.equal(result.held.date, result.first.date); assert.equal(result.held.count, result.first.count);
  assert.notEqual(result.next.state.cue, result.first.state.cue); assert.ok(result.next.draws > result.held.draws);
  const manual = await page.evaluate(() => {
    const p = window.probe; p.engine.show(0); const afterSeek = p.step(1);
    const afterRest = p.step(60); return { afterSeek, afterRest };
  });
  assert.equal(manual.afterSeek.state.cue, result.first.state.cue);
  assert.equal(manual.afterSeek.draws, manual.afterRest.draws, "a paused still cue stays asleep");
  const resized = await page.evaluate(async () => {
    const p = window.probe, scene = document.querySelector("main");
    p.engine.play(); const before = p.step(2).draws;
    scene.style.width = "500px";
    await new Promise(done => { new ResizeObserver((_, watch) => { watch.disconnect(); setTimeout(done); }).observe(scene); });
    const after = p.step(1).draws; return { before, after, settled: p.step(30).draws };
  });
  assert.ok(resized.after > resized.before, "a held picture is drawn again when its size changes");
  assert.equal(resized.settled, resized.after, "and then rests");
  const ended = await page.evaluate(() => window.probe.step(700));
  assert.equal(ended.state.mode, "ended", "the still story reaches its end");
  assert.equal(ended.count, "4");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // The query answers before its change event is sent: wait for the event, which is what the player acts on.
  await page.waitForFunction(() => window.probe.changes() === 1, null, { polling: 20 });
  const regular = await page.evaluate(() => { const p = window.probe; p.engine.play(); const before = p.draws(); p.step(30); return p.draws() - before; });
  assert.ok(regular >= 25, "normal playback still animates");
  // Asking for less motion during the opening rewind goes straight to the first moment, and the story still moves on.
  await page.evaluate(() => { const p = window.probe; p.engine.seek(1e9); p.step(1); p.engine.play(); p.step(400); p.engine.play(); p.step(5); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => window.probe.changes() === 2, null, { polling: 20 });
  const switched = await page.evaluate(() => { const p = window.probe; const now = p.step(2), held = p.step(120), later = p.step(150); return { now, held, later }; });
  assert.equal(switched.now.state.cue, 0); assert.equal(switched.held.draws, switched.now.draws);
  assert.notEqual(switched.later.state.cue, 0, "the next moment still arrives");
  await page.evaluate(() => window.probe.engine.dispose());
} finally { await browser.close(); }
