/** Optional synthetic browser QA. A pinned Playwright driver is supplied outside npm run check. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const require = createRequire(path.resolve(process.env.PLAYWRIGHT_PREFIX ?? ".", "driver.cjs"));
const { chromium } = require("playwright");
assert.equal(require("playwright/package.json").version, "1.57.0", "use the pinned external browser driver");
const sourceFiles = {};
for (const file of ["app/studio/studio-card-preview-image.tsx", "app/studio/studio-scene-preview-image.tsx",
  "app/studio/studio-svg-preview.tsx", "app/studio/studio-client.tsx", "app/studio/studio-composer.ts", "app/studio/studio-composer-panel.tsx", "app/globals.css",
  "tests/studio-scene-browser.mjs", "tests/studio-browser-server.mjs"]) {
  sourceFiles[file] = createHash("sha256").update(await readFile(file)).digest("hex");
}
const production = process.env.STUDIO_QA_MODE === "production";
const origin = production ? "https://commit-atlas.commit-atlas.workers.dev" : "https://studio.example.test";
const backend = "http://127.0.0.1:3471";
const out = path.resolve(process.env.STUDIO_QA_OUTPUT ?? ".studio-qa");
await mkdir(out, { recursive: true });
const browserExecutable = process.env.CHROME_BIN ?? chromium.executablePath();
const browser = await chromium.launch({ executablePath: browserExecutable, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [], requests = [], scenarios = [], layoutMeasurements = [], focusChecks = [], toolMeasurements = [], groupMeasurements = [];
let fault = "none", cardFault = "none", releaseDelayed, releaseCard;
let cardDelay = Promise.resolve();
let delayed = Promise.resolve();
let focusRequest;
page.on("pageerror", error => errors.push(error.message));
try {
  if (process.env.EXPECTED_BROWSER_VERSION) assert.equal(browser.version(), process.env.EXPECTED_BROWSER_VERSION, "selected browser must match the qualification pin");
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) { await route.abort(); return; }
    if (url.pathname.startsWith("/api/v1/")) assert.equal(url.searchParams.get("demo"), "true", "QA must never request live GitHub evidence");
    const response = await route.fetch({ url: production ? url.href : `${backend}${url.pathname}${url.search}`, timeout: 30_000 });
    if (focusRequest?.pathname === url.pathname) {
      const pending = focusRequest;
      pending.started();
      await pending.response;
    }
    if (url.pathname.startsWith("/api/v1/cards/") || url.pathname === "/api/v1/projects.svg") {
      if (url.pathname === "/api/v1/cards/profile.svg") {
        if (cardFault === "broken") {
          const body = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 200"><broken></svg>';
          const metadata = { version: 1, card: "profile", bytes: Buffer.byteLength(body), animatedElements: 0, loopingGroups: 0, state: "ready" };
          await route.fulfill({ status: 200, contentType: "image/svg+xml", body, headers: { "X-CommitAtlas-Card-Metadata": JSON.stringify(metadata) } }); return;
        }
        if (cardFault === "stale") {
          await route.fulfill({ response, headers: { ...response.headers(), "x-commitatlas-data-state": "stale" } }); return;
        }
        if (cardFault === "delay" && url.searchParams.get("motion") === "ambient") await cardDelay;
      }
    }
    if (url.pathname.startsWith("/api/v1/scenes/")) {
      requests.push(`${url.pathname}${url.search}`);
      if (fault === "broken") {
        const body = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 200"><broken></svg>';
        const metadata = { version: 1, scene: "evidence-coverage", bytes: Buffer.byteLength(body), animatedElements: 0, loopingGroups: 0, unavailable: false };
        await route.fulfill({ status: 200, contentType: "image/svg+xml", body, headers: { "X-CommitAtlas-Scene-Metadata": JSON.stringify(metadata) } }); return;
      }
      if (fault === "html") { await route.fulfill({ status: 200, contentType: "text/html", body: "<html>not an image</html>" }); return; }
      if (fault === "delay" && url.searchParams.get("motion") === "ambient") await delayed;
    }
    try { await route.fulfill({ response }); } catch (error) {
      if (!/closed|handled|interception|invalid/i.test(String(error))) throw error;
    }
  });
  await page.goto(`${origin}/studio`, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForFunction(() => [...document.querySelectorAll("input")].some(element => Object.keys(element).some(key => key.startsWith("__reactProps"))));
  // Scene, card and project settings sit in disclosure groups below the workbench.
  await page.evaluate(() => document.querySelectorAll(".studio-more details.studio-group").forEach(group => { group.open = true; }));
  const runPreview = async () => {
    await page.locator('button[type="submit"]').click();
    // Old images remain visible while JSON refresh is pending and must not approve copying.
    // Wait for the new configuration commit before observing its keyed image resources.
    await page.waitForFunction(() => !document.querySelector('button[type="submit"]').disabled);
  };
  await page.getByLabel("Evidence coverage", { exact: true }).check();
  await page.getByLabel("Ambient", { exact: false }).check();
  await runPreview();
  const scene = page.locator('[data-scene-preview="evidence-coverage"]');
  const allTools = page.locator("fieldset.preview-tools");
  const markdown = page.getByRole("textbox", { name: "Generated README Markdown" });
  const loaded = () => scene.getByText("Image loaded. Compiler counters", { exact: false }).waitFor({ timeout: 30_000 });
  const assertLayout = async () => {
    const groups = await page.locator("fieldset.segmented-field, fieldset.card-picker").evaluateAll(elements => elements.map(element => {
      const legend = element.querySelector("legend").getBoundingClientRect();
      return { label: element.querySelector("legend").textContent,
        gapFromPrevious: legend.top - element.previousElementSibling.getBoundingClientRect().bottom,
        gapToChoices: element.querySelector("label").getBoundingClientRect().top - legend.bottom };
    }));
    for (const group of groups) {
      assert.ok(group.gapFromPrevious >= 16, `${group.label} visually attaches to the previous control`);
      assert.ok(group.gapToChoices >= 8, `${group.label} overlaps its choices`);
    }
    groupMeasurements.push({ viewport: page.viewportSize(), groups });
    const boxes = await page.locator("[data-scene-preview], [data-card-preview]").evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      const gallery = element.parentElement;
      const style = getComputedStyle(gallery);
      const available = gallery.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const image = element.querySelector("img");
      const imageRect = image?.getBoundingClientRect();
      return { id: element.getAttribute("data-scene-preview") ?? element.getAttribute("data-card-preview"), width: rect.width, available,
        imageWidth: imageRect?.width ?? 0, imageHeight: imageRect?.height ?? 0,
        naturalWidth: image?.naturalWidth ?? 0, naturalHeight: image?.naturalHeight ?? 0,
        overflow: element.scrollWidth > element.clientWidth + 1 };
    }));
    for (const box of boxes) {
      assert.ok(box.width >= box.available - 2, `scene ${box.id} is not full-width: ${JSON.stringify(box)}`);
      assert.ok(box.imageWidth >= Math.min(160, box.available - 64) && box.imageHeight > 0, `scene ${box.id} is unreadably small`);
      assert.ok(Math.abs(box.imageHeight - box.imageWidth * box.naturalHeight / box.naturalWidth) < 2, `image aspect ratio changed: ${JSON.stringify(box)}`);
      assert.equal(box.overflow, false, `scene ${box.id} contents overflow`);
    }
    layoutMeasurements.push({ viewport: page.viewportSize(), boxes });
    const buttons = await page.locator(".preview-tools button, .scene-image-tools button").evaluateAll(elements => elements.map(element => ({
      name: element.textContent, height: element.getBoundingClientRect().height, border: getComputedStyle(element).borderTopStyle,
    })));
    for (const button of buttons) {
      assert.ok(button.height >= 44, `${button.name} has a small interaction target`);
      assert.notEqual(button.border, "none", `${button.name} has no visible button boundary`);
    }
    toolMeasurements.push({ viewport: page.viewportSize(), buttons });
  };
  const copiedScene = async () => (await markdown.inputValue()).includes("/scenes/evidence-coverage.svg");
  const checkKeyboardFocus = async (panel, kind, pathname, copied) => {
    // Keep the real SVG response pending so a fast local fetch cannot skip the loading assertion.
    // Retaining the original DOM node catches a remount even if a replacement steals focus back.
    for (const name of ["Replay", "Reduced-motion view", "Frame zero", "Profile view"]) {
      for (const key of ["Enter", "Space"]) {
        let started, release, requestTimeout;
        const requested = new Promise((resolve, reject) => {
          requestTimeout = setTimeout(() => reject(new Error(`${kind} ${name} did not request an image`)), 15_000);
          started = () => { clearTimeout(requestTimeout); resolve(); };
        });
        const response = new Promise(resolve => { release = resolve; });
        focusRequest = { pathname, response, started, release };
        const button = await panel.getByRole("button", { name, exact: true }).elementHandle();
        const before = await panel.locator("img").getAttribute("src");
        try {
          await button.focus();
          await page.keyboard.press(key);
          await requested;
          await panel.getByText(`Loading the ${kind} image…`, { exact: true }).waitFor();
          const loading = await button.evaluate(element => ({ connected: element.isConnected, focused: document.activeElement === element }));
          assert.equal(await copied(), false, `${kind} copying remained approved during ${name}`);
          if (name === "Replay" && key === "Enter") await panel.screenshot({ path: path.join(out, `${kind}-keyboard-loading.png`) });
          release();
          const profileView = name === "Replay" || name === "Profile view";
          await panel.getByText(profileView ? "Image loaded." : "Still twin loaded.", { exact: false }).waitFor();
          const complete = await button.evaluate(element => ({ connected: element.isConnected, focused: document.activeElement === element }));
          assert.equal(await copied(), profileView, `${kind} copy approval does not match ${name}`);
          assert.notEqual(await panel.locator("img").getAttribute("src"), before, `${kind} ${name} did not reload its image`);
          focusChecks.push({ kind, name, key, loading, complete });
        } finally {
          clearTimeout(requestTimeout); release(); focusRequest = undefined;
          await button.dispose();
        }
      }
    }
  };
  await loaded(); assert.equal(await copiedScene(), true);
  assert.equal(await page.locator(".gallery-heading h3").innerText(), "3 previews", "preview count must include the selected scene");
  assert.match(await scene.locator("img").getAttribute("src"), /^blob:/);
  assert.doesNotMatch(await scene.locator("dl").innerText(), /Unavailable/);
  scenarios.push("one validated response supplies the decoded Blob and compiler counters");
  await checkKeyboardFocus(scene, "scene", "/api/v1/scenes/evidence-coverage.svg", copiedScene);
  await allTools.getByRole("button", { name: "Reduced-motion view", exact: true }).click();
  await scene.getByText("Still twin loaded.", { exact: false }).waitFor();
  assert.equal(await copiedScene(), false);
  await allTools.getByRole("button", { name: "Profile view", exact: true }).click();
  await loaded(); assert.equal(await copiedScene(), true);
  await allTools.getByRole("button", { name: "Frame zero", exact: true }).click();
  await scene.getByText("Still twin loaded.", { exact: false }).waitFor();
  assert.equal(await copiedScene(), false);
  await allTools.getByRole("button", { name: "Replay", exact: true }).click();
  await loaded(); assert.equal(await copiedScene(), true);
  scenarios.push("profile, reduced-motion, frame-zero and replay are reversible without stale copy approval");

  fault = "delay";
  delayed = new Promise(resolve => { releaseDelayed = resolve; });
  const beforeDelay = requests.length;
  await allTools.getByRole("button", { name: "Replay", exact: true }).click();
  await page.waitForTimeout(150);
  await allTools.getByRole("button", { name: "Reduced-motion view", exact: true }).click();
  await scene.getByText("Still twin loaded.", { exact: false }).waitFor();
  releaseDelayed(); fault = "none";
  await page.waitForTimeout(150);
  assert.equal(await copiedScene(), false); assert.ok(requests.length > beforeDelay);
  scenarios.push("late profile fetch cannot authorize a still-twin preview");

  for (const mode of ["broken", "html"]) {
    fault = mode;
    await allTools.getByRole("button", { name: "Replay", exact: true }).click();
    await scene.getByText("UNAVAILABLE. The scene image could not be validated and loaded.", { exact: true }).waitFor();
    assert.equal(await copiedScene(), false);
    assert.match(await scene.locator("dl").innerText(), /Unavailable/);
    await scene.screenshot({ path: path.join(out, `scene-${mode}-rejected.png`) });
  }
  scenarios.push("malformed SVG image decode and HTML-200 responses cannot authorize copying");
  fault = "none";
  await page.getByLabel("Orbital", { exact: false }).check();
  const beforeUnsupported = requests.length;
  await runPreview();
  await scene.getByText("This scene does not support the orbital pack.", { exact: false }).waitFor();
  assert.equal(requests.length, beforeUnsupported); assert.equal(await copiedScene(), false);
  scenarios.push("unsupported packs do not fetch or silently substitute survey");
  await page.getByLabel("Survey", { exact: false }).check();
  await page.getByLabel("Activity terrain", { exact: true }).check();
  await page.getByLabel("Lifecycle map", { exact: true }).check();
  await runPreview();
  for (const id of ["evidence-coverage", "activity-terrain", "lifecycle-map"]) {
    await page.locator(`[data-scene-preview="${id}"]`).getByText("Image loaded. Compiler counters", { exact: false }).waitFor({ timeout: 30_000 });
    assert.ok((await markdown.inputValue()).includes(`/scenes/${id}.svg`));
  }
  const terrain = page.locator('[data-scene-preview="activity-terrain"] img');
  const terrainSource = await terrain.getAttribute("src");
  await scene.getByRole("button", { name: "Reduced-motion view", exact: true }).click();
  await scene.getByText("Still twin loaded.", { exact: false }).waitFor();
  assert.equal(await copiedScene(), false);
  assert.equal(await terrain.getAttribute("src"), terrainSource);
  assert.ok((await markdown.inputValue()).includes("/scenes/activity-terrain.svg"));
  await scene.getByRole("button", { name: "Profile view", exact: true }).click();
  await loaded(); assert.equal(await copiedScene(), true);
  scenarios.push("all three scenes are selectable and per-image controls leave other images untouched");
  // Exercise the new card contract independently of the already-shipped scene receipt.
  for (const label of ["Atlas", "Profile", "Streak", "Breakdown", "Rhythm", "Activity", "Languages", "Projects"])
    await page.getByRole("checkbox", { name: label, exact: true }).check();
  await runPreview();
  const cards = ["atlas", "profile", "streak", "breakdown", "rhythm", "activity", "languages", "projects"];
  const cardPanel = id => page.locator(`[data-card-preview="${id}"]`);
  const cardLoaded = id => cardPanel(id).getByText("Image loaded. Renderer counters", { exact: false }).waitFor({ timeout: 30_000 });
  for (const id of cards) {
    await cardLoaded(id);
    assert.match(await cardPanel(id).locator("img").getAttribute("src"), /^blob:/);
    assert.doesNotMatch(await cardPanel(id).locator("dl").innerText(), /Unavailable/);
    assert.ok((await markdown.inputValue()).includes(id === "projects" ? "/api/v1/projects.svg" : `/cards/${id}.svg`), `loaded ${id} is absent from Markdown: ${await markdown.inputValue()}`);
  }
  scenarios.push("all eight cards require decoded profile images and display exact response counters");
  const profile = cardPanel("profile");
  const copyProfile = async () => (await markdown.inputValue()).includes("/cards/profile.svg");
  await checkKeyboardFocus(profile, "card", "/api/v1/cards/profile.svg", copyProfile);
  assert.deepEqual(focusChecks.filter(check => !check.loading.connected || !check.loading.focused || !check.complete.connected || !check.complete.focused), [],
    "local preview controls must stay mounted and focused through loading and completion");
  scenarios.push("Enter and Space retain the original card and scene tool buttons through loading and completion, with copy approval withheld until profile decode");
  const atlasSource = await cardPanel("atlas").locator("img").getAttribute("src");
  await profile.getByRole("button", { name: "Reduced-motion view", exact: true }).click();
  await profile.getByText("Still twin loaded.", { exact: false }).waitFor();
  assert.equal(await copyProfile(), false);
  assert.equal(await cardPanel("atlas").locator("img").getAttribute("src"), atlasSource);
  await profile.getByRole("button", { name: "Replay", exact: true }).click();
  await cardLoaded("profile"); assert.equal(await copyProfile(), true);
  scenarios.push("per-card still/replay invalidates only that card, never another image");
  for (const mode of ["broken", "stale"]) {
    cardFault = mode;
    await profile.getByRole("button", { name: "Replay", exact: true }).click();
    await profile.getByText(mode === "broken" ? "UNAVAILABLE. The card image could not be validated and loaded." : "STALE SNAPSHOT. Card copying is unavailable.", { exact: true }).waitFor();
    assert.equal(await copyProfile(), false);
    assert.match(await profile.locator("dl").innerText(), /Unavailable/);
  }
  scenarios.push("broken-card decode and last-good stale responses cannot authorize copying");
  cardFault = "delay";
  cardDelay = new Promise(resolve => { releaseCard = resolve; });
  await profile.getByRole("button", { name: "Replay", exact: true }).click();
  await profile.getByText("Loading the card image…", { exact: true }).waitFor();
  assert.equal(await copyProfile(), false);
  await page.getByRole("checkbox", { name: "Profile", exact: true }).uncheck();
  releaseCard(); cardFault = "none";
  await page.getByRole("checkbox", { name: "Profile", exact: true }).check();
  await cardLoaded("profile"); assert.equal(await copyProfile(), true);
  scenarios.push("deselection and reselection cannot revive a disposed request's image approval");
  await page.getByRole("radio", { name: "Compact" }).check();
  await runPreview();
  for (const id of cards) await cardLoaded(id);
  assert.equal(await cardPanel("atlas").locator("img").evaluate(image => image.naturalWidth), 480);
  assert.match(await cardPanel("atlas").locator("footer a").getAttribute("href"), /layout=compact/);
  assert.match(await markdown.inputValue(), /layout=compact/);
  await page.getByRole("radio", { name: "Wide" }).check();
  await runPreview();
  for (const id of cards) await cardLoaded(id);
  for (const id of ["evidence-coverage", "activity-terrain", "lifecycle-map"])
    await page.locator(`[data-scene-preview="${id}"]`).getByText("Image loaded. Compiler counters", { exact: false }).waitFor();
  assert.equal(await cardPanel("atlas").locator("img").evaluate(image => image.naturalWidth), 860);
  scenarios.push("Atlas displays and approves the actual selected 480/860 layout without responsive substitution");
  await cardPanel("atlas").screenshot({ path: path.join(out, "card-atlas-loaded.png") });
  const targets = page.locator(".preview-tools button, .scene-image-tools button");
  const expectedControls = await targets.count();
  await targets.evaluateAll(elements => elements.forEach((element, index) => element.setAttribute("data-qa-focus", String(index))));
  const visited = new Set();
  await page.locator("#studio-handle").focus();
  let tabPresses = 0;
  for (; tabPresses < 200 && visited.size < expectedControls; tabPresses++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => document.activeElement?.getAttribute("data-qa-focus"));
    if (id !== null) visited.add(id);
  }
  assert.equal(visited.size, expectedControls);
  scenarios.push(`all ${expectedControls} enabled card/scene tool buttons reached by Tab (${tabPresses} presses from handle)`);
  await assertLayout();
  await scene.screenshot({ path: path.join(out, "scene-loaded.png") });
  await page.screenshot({ path: path.join(out, "studio-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await assertLayout();
  await cardPanel("atlas").screenshot({ path: path.join(out, "card-atlas-mobile.png") });
  await scene.screenshot({ path: path.join(out, "scene-mobile.png") });
  await page.screenshot({ path: path.join(out, "studio-mobile.png"), fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, "mobile Studio has horizontal overflow");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await scene.getByRole("button", { name: "Replay", exact: true }).focus();
  const reducedMotionChrome = await scene.evaluate(panel => {
    const selected = panel.querySelector('button[aria-pressed="true"]');
    const unselected = panel.querySelector('button[aria-pressed="false"]');
    const focused = document.activeElement;
    return {
      transform: getComputedStyle(panel).transform,
      transition: getComputedStyle(focused).transitionDuration,
      focusOutline: getComputedStyle(focused).outlineStyle,
      selectedBackground: getComputedStyle(selected).backgroundColor,
      unselectedBackground: getComputedStyle(unselected).backgroundColor,
    };
  });
  assert.equal(reducedMotionChrome.transform, "none", "keyboard focus should not move the preview panel");
  assert.ok(reducedMotionChrome.transition.split(",").every(value => parseFloat(value) <= 0.001), "reduced-motion preview controls still animate");
  assert.notEqual(reducedMotionChrome.focusOutline, "none", "keyboard focus has no visible outline");
  assert.notEqual(reducedMotionChrome.selectedBackground, reducedMotionChrome.unselectedBackground, "selected view has no treatment separate from focus");
  scenarios.push("44px preview tools stay bounded at desktop/mobile widths; reduced-motion UI keeps a stationary panel and distinct selected/focus treatments");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  const composer = page.locator("details.studio-composer");
  const composition = composer.locator("[data-composition-preview]");
  const config = composer.getByRole("textbox", { name: "Generated composition config" });
  const composedMarkdown = composer.getByRole("textbox", { name: "Generated composition Markdown" });
  const composed = () => composer.getByText("Composed image loaded.", { exact: false }).waitFor({ timeout: 30_000 });
  const composerRequests = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/v1/scenes/")) composerRequests.push(request.url()); });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    if (!await composer.evaluate(element => element.open)) {
      assert.equal(composerRequests.length, 0, "a closed Composer asks for nothing");
      await composer.locator("summary").click();
    }
    await composed();
    const box = await composition.locator("img").evaluate(image => ({ natural: [image.naturalWidth, image.naturalHeight], shown: [image.clientWidth, image.clientHeight] }));
    assert.equal(box.natural[0], 980);
    assert.ok(Math.abs(box.shown[1] / box.shown[0] - box.natural[1] / box.natural[0]) < 0.01, "the composed image keeps its shape");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Composer overflows at ${width}px`);
    const heights = await composer.locator("select, input, .scene-image-tools button").evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
    assert.ok(heights.every(height => height >= 44), "Composer controls keep a 44px target");
    await composer.screenshot({ path: path.join(out, `composer-${width}.png`) });
  }
  assert.equal(composerRequests.length, 3, "one request per slot");
  assert.ok(composerRequests.every(url => !new URL(url).searchParams.has("target")), "the Composer previews README timing");
  assert.equal(JSON.parse(await config.inputValue()).compositions[0].id, "profile-hero");
  assert.match(await composedMarkdown.inputValue(), /assets\/commitatlas\/scene-profile-hero\.still\.svg/);
  assert.equal(await composer.getByRole("button", { name: "Copy config" }).isEnabled(), true);

  const name = composer.getByRole("textbox", { name: "Name" });
  await name.fill("quiet-craft");
  await composer.getByText("already the name of a scene", { exact: false }).waitFor();
  assert.equal(await config.inputValue(), "", "a refused name withholds the config");
  await name.fill("my-hero");
  assert.equal(JSON.parse(await config.inputValue()).compositions[0].id, "my-hero");
  assert.equal(composerRequests.length, 3, "typing a name reloads nothing");
  await composer.getByRole("button", { name: "Reduced-motion view" }).click();
  await composer.getByText("Still twin loaded.", { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(await config.inputValue(), "", "a still twin does not approve the animated image");
  assert.ok(composerRequests.slice(3).every(url => !new URL(url).searchParams.has("motion")));
  await composer.getByRole("button", { name: "Profile view" }).click();
  await composed();
  assert.notEqual(await config.inputValue(), "");
  scenarios.push("Composer lays out hosted scenes at desktop/mobile widths, withholds output for a taken name or a still twin, and approves the loaded profile image");

  // Change a slot and change it back before the first change has loaded, then let that reload fail.
  const firstScene = composer.getByLabel("Slot 1 scene");
  const originalScene = await firstScene.inputValue();
  fault = "delay";
  delayed = new Promise(resolve => { releaseDelayed = resolve; });
  await firstScene.selectOption("lifecycle-map");
  fault = "html";
  await firstScene.selectOption(originalScene);
  await composer.getByText("UNAVAILABLE. One of the scenes", { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(await config.inputValue(), "", "an earlier load of the same settings does not approve a failed one");
  for (const button of ["Copy config", "Copy composition Markdown"]) assert.equal(await composer.getByRole("button", { name: button }).isEnabled(), false, button);
  releaseDelayed(); fault = "none";
  await composer.getByRole("button", { name: "Replay" }).click();
  await composed();
  assert.notEqual(await config.inputValue(), "");
  scenarios.push("Composer withholds copying when a reload of already approved settings fails");

  await composer.getByLabel("Grid", { exact: true }).selectOption("column");
  for (const slot of [1, 2, 3]) await composer.getByLabel(`Slot ${slot} scene`).selectOption("chronograph");
  await composer.getByLabel("Slot 1 motion").selectOption("ambient");
  await composer.getByLabel("Slot 2 motion").selectOption("ambient");
  await composer.getByLabel("Slot 3 motion").selectOption("ambient");
  await composer.getByText("these scenes can reach 9 looping groups", { exact: false }).waitFor({ timeout: 30_000 });
  assert.equal(await composition.count(), 0, "a refused composition shows no image");
  assert.equal(await config.inputValue(), "");
  await composer.getByLabel("Slot 1 motion").selectOption("none");
  await composed();
  assert.equal(await composition.locator("dd").nth(2).textContent(), "6 of 6");
  assert.equal(JSON.parse(await config.inputValue()).compositions[0].slots.length, 3);
  scenarios.push("Composer shows the same scene three times without id collisions, names an over-budget total and recovers when a slot is stilled");
  assert.deepEqual(errors, []);
  const receipt = { source: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    sourceWorkingTreeDirty: Boolean(execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim()), sourceFiles,
    browser: browser.version(), browserExecutable, driver: require("playwright/package.json").version,
    origin, mode: production ? "production-synthetic" : "built-worker-synthetic-https-proxy",
    observedAt: new Date().toISOString(), scenarios, requests, pageErrors: errors, layoutMeasurements, toolMeasurements, groupMeasurements,
    keyboard: { expectedControls, reachedControls: visited.size, tabPresses, focusChecks },
    reducedMotionChrome,
    timedMotionOrCamoQualification: false };
  await writeFile(path.join(out, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(JSON.stringify(receipt, null, 2));
} catch (error) {
  await page.screenshot({ path: path.join(out, "failure.png"), fullPage: true }).catch(() => {});
  await writeFile(path.join(out, "failure.json"), JSON.stringify({ error: String(error), stack: error.stack, errors, scenarios, requests, focusChecks }, null, 2));
  throw error;
} finally { releaseDelayed?.(); releaseCard?.(); focusRequest?.release(); await browser.close(); }
