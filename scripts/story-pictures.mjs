/**
 * Photographs the playable scenes for the shelf and for link previews (public/islands/*.jpg).
 *
 *   node scripts/story-pictures.mjs --origin http://localhost:3000 \
 *     --playwright-cli PATH_TO_PLAYWRIGHT_CLI_JS [--browser-executable PATH] [--only owner/name]
 *
 * Run it against a local server after a recording or the scene changes. A drawing from a graphics
 * card is not byte for byte repeatable, so tests check only that the files exist and stay small.
 */
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  origin: { type: "string" }, only: { type: "string" },
  "playwright-cli": { type: "string" }, "browser-executable": { type: "string" },
} });
if (!values.origin || !values["playwright-cli"]) throw new Error("Supply --origin and --playwright-cli PATH_TO_PLAYWRIGHT_CLI_JS");
const playwrightModule = await import(pathToFileURL(path.join(path.dirname(values["playwright-cli"]), "index.js")).href);
const { chromium } = playwrightModule.default ?? playwrightModule;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "islands");
const repos = (await readdir(path.join(root, "lib", "story", "recordings")))
  .map((file) => file.replace(/\.json$/u, "").replace("--", "/")).filter((repo) => !values.only || repo === values.only);

/** Two framings: the island alone for the shelf, and the island with its name for a link preview. */
const FRAMES = [
  { end: ".jpg", width: 800, height: 500, scale: 2, clip: { x: 105, y: 92, width: 600, height: 375 }, hide: ".isle-title, .isle-start, .isle-caption, .isle-overlay" },
  { end: "-share.jpg", width: 1200, height: 630, scale: 1, hide: ".isle-start, .isle-caption" },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(values["browser-executable"] ? { executablePath: values["browser-executable"] } : {}),
  args: ["--use-angle=default", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  for (const repo of repos) {
    for (const frame of FRAMES) {
      const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height + 200 }, deviceScaleFactor: frame.scale, reducedMotion: "reduce" });
      await page.goto(`${values.origin}/story/${repo}`, { waitUntil: "load" });
      await page.addStyleTag({ content: `.isle-scene { height: ${frame.height}px !important; } :is(${frame.hide}) { display: none !important; }` });
      await page.locator('.isle[data-drawn="live"]').waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_200);
      const file = path.join(out, `${repo.replace("/", "--")}${frame.end}`);
      const box = await page.locator(".isle-scene").boundingBox();
      const clip = frame.clip ? { ...frame.clip, x: box.x + frame.clip.x, y: box.y + frame.clip.y } : box;
      await page.screenshot({ path: file, type: "jpeg", quality: 84, clip });
      console.log(path.relative(root, file));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
