/** Text layout and timed playback of the newer Lens scenes and of a composition, in a real browser.
 * Synthetic C0 fixtures only; this says nothing about GitHub, Camo or a published profile.
 * Run from the repository root after `npm ci` and `npm --prefix packages/svg run build`, with the same
 * external Playwright pin as signature-browser.mjs. LENS_SCENES_QA_OUTPUT must be a fresh absolute path.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as svg from '../packages/svg/dist/index.js';
import { stripSceneMotion } from '../packages/svg/tests/scene-harness.mjs';
import { signatureInputs } from '../packages/svg/tests/signature.fixture.mjs';
import { decodePng, motionPixelThreshold, pixelDifference } from './motion-probes/capture.mjs';

const require = createRequire(path.resolve(process.env.PLAYWRIGHT_PREFIX ?? '.', 'driver.cjs'));
const { chromium } = require('playwright');
assert.equal(require('playwright/package.json').version, '1.57.0', 'use the existing external Playwright pin');
const expectedBrowserVersion = process.env.SIGNATURE_EXPECTED_BROWSER_VERSION ?? '143.0.7499.4';
const out = process.env.LENS_SCENES_QA_OUTPUT;
assert.ok(out && path.isAbsolute(out), 'LENS_SCENES_QA_OUTPUT must be a fresh absolute directory');
await mkdir(out);

/** The groups each scene may move under ambient. Everything outside them has to stay pixel-identical. */
const MOVING = {
  narrative: ['underline0', 'underline1', 'underline2'],
  'quiet-craft': ['bay-light'],
  composition: ['underline0', 'underline1', 'underline2', 'bay-light'],
};
/** One scene twice, so the browser also resolves two namespaces of the same drawing. */
const COMPOSITION = { wide: ['hero-pair', 'narrative', 'quiet-craft', 'quiet-craft'], compact: ['column', 'quiet-craft', 'narrative', 'quiet-craft'] };
const LAYOUTS = ['wide', 'compact'], THEMES = ['ember', 'paper'], FONTS = ['native', 'serif', 'monospace'];
const FRAME_TIMES = [0, 2_500, 6_000, 46_000], MAXIMUM_LATE_MS = 1_500;
const fill = pattern => projection => {
  const value = length => pattern.repeat(length).slice(0, length);
  projection.rangeLabel = value(40);
  projection.privacyNote = value(240);
  projection.narratives = [1, 2, 3].map(order => ({ order, title: value(80), body: value(280), limitation: value(200) }));
};
const SCENARIOS = {
  fresh: {}, stale: { ageDays: 55 }, expired: { ageDays: 91 },
  words: { mutate: fill('measured words ') }, latin: { mutate: fill('W') }, cjk: { mutate: fill('界') }, marks: { mutate: fill('नमस्ते e\u0301 \u{1F469}\u200D\u{1F4BB} ') }, 'cjk-stale': { ageDays: 55, mutate: fill('界') },
  decimals: { mutate(projection) { projection.themes = [['chore', 0.1 + 0.2], ['docs', 0.1234567890123456], ['refactor', 1e-7]].map(([key, share]) => ({ key, share })); } },
};
const inputs = Object.fromEntries(Object.entries(SCENARIOS).map(([name, options]) => [name, signatureInputs(options)]));
const render = (id, scenario, options) => {
  const { layout, ...context } = { theme: 'ember', pack: 'survey', motion: 'none', backend: 'smil', layout: 'wide', instanceNamespace: 'evidence', ...options };
  if (id !== 'composition') return svg.renderSceneDefinition(svg.getScene(id), inputs[scenario], { ...context, layout, seed: '' });
  const [grid, ...scenes] = COMPOSITION[layout];
  return svg.renderComposition({ id: 'evidence-hero', layout: grid, slots: scenes.map(scene => ({ scene })) }, inputs[scenario], context);
};
const frame = body => {
  const [x, y, width, height] = /viewBox="([^"]+)"/u.exec(body)[1].split(' ').map(Number);
  return { x, y, width, height };
};
const dataUri = body => `data:image/svg+xml;base64,${Buffer.from(body).toString('base64')}`;
const report = {
  scope: 'direct-image playback and text layout of synthetic C0 fixtures; no GitHub, Camo or profile claim',
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), expectedBrowserVersion, browserVersion: null,
  frameTimes: FRAME_TIMES, layout: [], playback: [], pageErrors: [], complete: false,
};
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN ?? chromium.executablePath(), headless: true });
  report.browserVersion = browser.version();
  assert.equal(report.browserVersion, expectedBrowserVersion, 'use the explicitly pinned Chromium build');
  const newPage = async options => {
    const page = await (await browser.newContext({ deviceScaleFactor: 1, ...options })).newPage();
    page.on('pageerror', error => report.pageErrors.push(error.message));
    await page.route('**/*', route => route.abort());
    return page;
  };

  const page = await newPage();
  for (const id of Object.keys(MOVING)) for (const scenario of Object.keys(SCENARIOS)) for (const theme of THEMES) for (const layout of LAYOUTS) for (const font of FONTS) {
    const { svg: body } = render(id, scenario, { theme, layout }), size = frame(body), key = `${id}-${scenario}-${theme}-${layout}-${font}`;
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.setContent(`<style>body{margin:0}body>svg{display:block;width:${size.width}px;height:${size.height}px}${font === 'native' ? '' : `svg text,svg tspan{font-family:${font}!important}`}</style>${body}`);
    const lines = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.querySelectorAll('svg text')].flatMap(node => node.querySelector('tspan') ? [...node.querySelectorAll('tspan')] : [node]).map(node => {
        const { x, y, right, bottom } = node.getBoundingClientRect();
        return { text: node.textContent, x, y, right, bottom };
      });
    });
    const outside = lines.filter(line => line.x < -0.25 || line.y < -0.25 || line.right > size.width + 0.25 || line.bottom > size.height + 0.25);
    const collisions = lines.flatMap((a, index) => lines.slice(index + 1)
      .filter(b => Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.25 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.25).map(b => [a, b]));
    report.layout.push({ key, size, lines: lines.length, outside, collisions });
    if (outside.length || collisions.length || (font === 'native' && theme === 'ember')) await page.screenshot({ path: path.join(out, `layout-${key}.png`) });
  }
  await page.context().close();
  const broken = report.layout.filter(entry => entry.outside.length || entry.collisions.length);
  for (const { key, outside, collisions } of broken) {
    const box = ({ text, x, y, right, bottom }) => `"${text.slice(0, 24)}" ${[x, y, right, bottom].map(value => value.toFixed(1)).join(' ')}`;
    console.error(key, [...outside.slice(0, 2).map(line => `outside ${box(line)}`), ...collisions.slice(0, 2).map(pair => pair.map(box).join(' overlaps '))].join('; '), `(${outside.length} outside, ${collisions.length} overlaps)`);
  }
  assert.deepEqual(broken.map(entry => entry.key), [], 'rendered text leaves its frame or overlaps');

  // Every row owns its document and image clock, so the rows of one subject can be watched at once.
  const rows = [];
  for (const id of Object.keys(MOVING)) for (const layout of LAYOUTS) for (const state of ['smil', 'css', 'none', 'stale', 'reduced']) {
    const backend = state === 'css' ? 'css' : 'smil', scenario = state === 'stale' ? 'stale' : 'fresh';
    const { svg: body } = render(id, scenario, { layout, backend, motion: state === 'none' ? 'none' : 'ambient' });
    const { svg: still } = render(id, scenario, { layout, backend });
    assert.equal(stripSceneMotion(body), still, 'frame zero must equal the still twin');
    const size = frame(body), reduced = state === 'reduced', key = `${id}-${layout}-${state}`;
    const view = await newPage({ viewport: { width: size.width, height: size.height }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    // Where the moving groups sit, read from the inline still before the page is reused for the image.
    await view.setContent(`<style>body{margin:0}body>svg{display:block;width:${size.width}px;height:${size.height}px}</style>${still}`);
    const bands = await view.evaluate(targets => targets.flatMap(target => [...document.querySelectorAll(`g[id$="-element-${target}"] > path`)].map(node => {
      const { y, bottom } = node.getBoundingClientRect();
      return { top: Math.floor(y) - 3, bottom: Math.ceil(bottom) + 3 };
    })), MOVING[id]);
    assert.ok(bands.length >= MOVING[id].length, `${key} is missing a moving group`);
    await view.setContent(`<style>body{margin:0}img{display:block;width:${size.width}px;height:${size.height}px}</style>${reduced ? '<picture><source media="(prefers-reduced-motion: reduce)">' : ''}<img id="plate" alt="">${reduced ? '</picture>' : ''}`);
    rows.push({ id, key, state, view, body, still, reduced, bands, captures: [], images: [], entry: { key, svgSha256: createHash('sha256').update(body).digest('hex'), frames: [] } });
  }
  // One subject at a time: more pages at once than this and the screenshots fall behind the clock.
  for (const id of Object.keys(MOVING)) {
    const batch = rows.filter(row => row.id === id);
    await Promise.all(batch.map(row => row.view.evaluate(({ source, twin }) => new Promise((resolve, reject) => {
      const image = document.querySelector('#plate');
      image.onload = () => { window.loadedAt = performance.now(); resolve(); };
      image.onerror = () => reject(new Error('the SVG failed to decode'));
      if (twin) document.querySelector('source').srcset = twin;
      image.src = source;
    }), { source: dataUri(row.body), twin: row.reduced ? dataUri(row.still) : null })));
    for (const requestedMs of FRAME_TIMES) await Promise.all(batch.map(async row => {
      await row.view.waitForFunction(target => performance.now() - window.loadedAt >= target, requestedMs, { timeout: 60_000 });
      const png = await row.view.locator('#plate').screenshot({ path: path.join(out, `${row.key}-${requestedMs}.png`), animations: 'allow' });
      const lateMs = await row.view.evaluate(target => performance.now() - window.loadedAt - target, requestedMs);
      row.entry.frames.push({ requestedMs, lateMs });
      row.captures.push(png);
    }));
  }
  for (const row of rows) row.images = row.captures.map(decodePng);
  for (const row of rows) {
    const control = rows.find(other => other.key === row.key.replace(/-(?:smil|css|reduced)$/u, '-none'));
    row.entry.differences = row.images.slice(1).map(image => pixelDifference(row.images[0], image));
    row.entry.versusStill = row.images.map(image => row === control || row.state === 'stale' ? null : pixelDifference(control.images[0], image));
    row.entry.strayPixels = ['smil', 'css'].includes(row.state) ? row.images.reduce((sum, image) => {
      for (let index = 0; index < image.rgba.length; index += 4) {
        const y = Math.floor(index / 4 / image.width);
        if (!row.bands.some(band => y >= band.top && y < band.bottom) && !image.rgba.subarray(index, index + 4).equals(control.images[0].rgba.subarray(index, index + 4))) sum += 1;
      }
      return sum;
    }, 0) : null;
    report.playback.push(row.entry);
  }
  for (const row of rows) {
    const { key, frames, differences, versusStill, strayPixels } = row.entry;
    assert.ok(frames.every(item => item.lateMs < MAXIMUM_LATE_MS), `${key} was captured too late`);
    if (row.state === 'smil' || row.state === 'css') {
      assert.ok(differences.some(delta => delta.changedPixels >= motionPixelThreshold.changedPixels && delta.totalChannelDelta >= motionPixelThreshold.totalChannelDelta), `${key} never moved`);
      assert.equal(strayPixels, 0, `${key} moved something outside its decorative groups`);
      assert.equal(versusStill.at(-1).changedPixels, 0, `${key} did not come to rest on the still image after 45 seconds`);
    } else {
      assert.ok(differences.every(delta => delta.changedPixels === 0), `${key} moved`);
      if (row.reduced) assert.equal(versusStill[0].changedPixels, 0, `${key} is not the still image`);
    }
  }
  assert.deepEqual(report.pageErrors, []);
  report.complete = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  await browser?.close();
  await writeFile(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
}
// Pixels that differ from the still image at each frame time: a moving row starts and ends near 0.
for (const { key, frames, versusStill } of report.playback) if (versusStill[0]) console.log(key, versusStill.map((delta, index) => `${frames[index].requestedMs}ms:${delta.changedPixels}`).join(' '));
console.log(JSON.stringify({ browser: report.browserVersion, layoutCases: report.layout.length, playbackRows: report.playback.length, framesPerRow: FRAME_TIMES.length, complete: report.complete }));
