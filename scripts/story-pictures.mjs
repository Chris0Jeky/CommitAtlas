/**
 * Photographs the playable scenes for the shelf and for link previews (public/islands), every moment
 * included, and makes the picture a shared link to each page shows (public/share).
 *
 *   node scripts/story-pictures.mjs --origin http://localhost:3000 \
 *     --playwright-cli PATH_TO_PLAYWRIGHT_CLI_JS [--browser-executable PATH] [--only owner/name | pages | moments] [--moment id]
 *
 * Run it against a local server after a recording or the scene changes. A drawing from a graphics
 * card is not byte for byte repeatable, so tests check only that the files exist and stay small.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  origin: { type: "string" }, only: { type: "string" }, moment: { type: "string" },
  "playwright-cli": { type: "string" }, "browser-executable": { type: "string" },
} });
if (!values.origin || !values["playwright-cli"]) throw new Error("Supply --origin and --playwright-cli PATH_TO_PLAYWRIGHT_CLI_JS");
const playwrightModule = await import(pathToFileURL(path.join(path.dirname(values["playwright-cli"]), "index.js")).href);
const { chromium } = playwrightModule.default ?? playwrightModule;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "islands");
const recordings = path.join(root, "lib", "story", "recordings");
const stories = (await Promise.all((await readdir(recordings)).map(async (file) => JSON.parse(await readFile(path.join(recordings, file), "utf8")))))
  .filter(({ repo }) => !values.only || values.only === "moments" || repo === values.only);

/** Two framings: the island alone for the shelf, and the island with its name for a link preview. */
const FRAMES = [
  { end: ".jpg", width: 800, height: 500, scale: 2, clip: { x: 105, y: 92, width: 600, height: 375 }, hide: ".isle-title, .isle-start, .isle-caption, .isle-overlay" },
  { end: "-share.jpg", width: 1200, height: 630, scale: 1, hide: ".isle-start, .isle-caption" },
];

/** A moment is read in a chat at a third of its size, so its words are set large and the small print is left to the page. */
const MOMENT = {
  width: 1200, height: 630, scale: 1, quality: 78, hide: ".isle-start, .isle-source, .isle-name, .isle-pin:not([data-now]), .isle-caption blockquote ~ .isle-detail",
  style: `.isle-title { top: 40px !important; } .isle-title p { font-size: 30px !important; color: #e9efe2 !important; } .isle-title h1 { display: none !important; }
    .isle-caption { left: 48px !important; bottom: 40px !important; width: 600px !important; }
    .isle-caption article { padding: 18px 100px 20px 28px !important; background: linear-gradient(90deg, rgba(5, 7, 10, 0.8) 30%, transparent) !important; text-shadow: 0 0 14px #05070a, 0 0 28px #05070a; } .isle-caption .isle-when { font-size: 24px !important; }
    .isle-caption h2 { font-size: 50px !important; line-height: 1.06 !important; } .isle-caption blockquote { font-size: 28px !important; line-height: 1.3 !important; }
    .isle-caption .isle-detail { font-size: 21px !important; }`,
};

/** The pages, each with its own headline, colours and type. `from` finds the drawings that stand beside the words. */
const PAGES = [
  { name: "home", at: "/", title: "#hero-title", from: [".hero-story img"] },
  { name: "studio", at: "/studio", title: "h1", from: ['main img[src*="atlas"]', "main img"] },
  { name: "gallery", at: "/gallery", title: "h1", from: ["languages", "nebula", "breakdown", "atlas", "reactor", "streak", "activity-terrain"]
    .map((id) => `article:has(#gallery-title-${id}) .gallery-specimen-stage svg`) },
  { name: "stories", at: "/story", from: [".story-sea img"] },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(values["browser-executable"] ? { executablePath: values["browser-executable"] } : {}),
  args: ["--use-angle=default", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  for (const { repo, moments } of stories) {
    const slug = repo.replace("/", "--");
    await mkdir(path.join(out, slug), { recursive: true });
    const frames = [
      ...(values.only === "moments" ? [] : FRAMES).map((frame) => ({ ...frame, at: "", file: `${slug}${frame.end}` })),
      ...moments.filter(({ id }) => !values.moment || id === values.moment).map(({ id, title }) => ({ ...MOMENT, title, at: `?at=${id}`, file: path.join(slug, `${id}.jpg`) })),
    ];
    for (const frame of frames) {
      const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height + 200 }, deviceScaleFactor: frame.scale, reducedMotion: "reduce" });
      await page.goto(`${values.origin}/story/${repo}${frame.at}`, { waitUntil: "load" });
      await page.addStyleTag({ content: `.isle-scene { height: ${frame.height}px !important; } :is(${frame.hide}) { display: none !important; } ${frame.style ?? ""}` });
      await page.locator('.isle[data-drawn="live"]').waitFor({ timeout: 60_000 });
      // A server that does not know the moment would show the finished island in its place.
      if (frame.title) await page.locator('.isle[data-mode="paused"] .isle-caption h2', { hasText: frame.title }).waitFor({ timeout: 10_000 });
      await page.waitForTimeout(1_200);
      const file = path.join(out, frame.file);
      const box = await page.locator(".isle-scene").boundingBox();
      const clip = frame.clip ? { ...frame.clip, x: box.x + frame.clip.x, y: box.y + frame.clip.y } : box;
      const picture = await page.screenshot({ type: "jpeg", quality: frame.quality ?? 84, clip });
      // Bare sea is 11 KB: the page was still drawing, or was reloaded by an edit.
      if (picture.length < 20_000) throw new Error(`${path.relative(root, file)} came out empty. Take it again.`);
      await writeFile(file, picture);
      console.log(path.relative(root, file));
      await page.close();
    }
  }
  if (!values.only || values.only === "pages") await photographPages();
} finally {
  await browser.close();
}

async function photographPages() {
  const share = path.join(root, "public", "share");
  await mkdir(share, { recursive: true });
  for (const { name, at, title, from } of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
    await page.goto(`${values.origin}${at}`, { waitUntil: "networkidle" });
    // The page lends its fonts, its colours and its own headline; everything else makes room for one picture.
    await page.evaluate(({ title, from, name }) => {
      const words = title && document.querySelector(title).innerHTML;
      const drawings = from.map((selector) => document.querySelector(selector)).filter(Boolean);
      if (drawings.length === 0) throw new Error(`${name}: nothing to draw`);
      const style = document.createElement("style");
      style.textContent = `body > * { display: none !important; } body > .share { display: block !important; }
        .share { position: fixed; inset: 0; overflow: hidden; background: #05070a; color: #e9efe2; }
        .share :is(img, svg) { position: absolute; display: block; height: auto; }
        .share b { position: absolute; left: 56px; top: 48px; font-size: 30px; letter-spacing: -0.03em; }
        .share h1 { position: absolute; left: 56px; bottom: 56px; margin: 0; font-size: 84px; line-height: 0.98; letter-spacing: -0.055em; font-weight: 640; text-shadow: 0 0 30px #05070a, 0 0 60px #05070a; }
        .share h1 em { font: italic 400 1em/1 Georgia, "Times New Roman", serif; letter-spacing: -0.06em; color: var(--chrome); }
        .share[data-page="stories"] img { inset: 0; width: 100%; height: 100%; }
        .share[data-page="home"] img { right: -70px; top: -50px; width: 1010px; mask-image: linear-gradient(90deg, transparent, #000 34%); }
        .share[data-page="studio"] img { left: 540px; top: 92px; width: 1010px; }
        .share div { position: absolute; left: 590px; top: -46px; width: 660px; columns: 2; column-gap: 14px; }
        .share div svg { position: static; width: 100%; margin-bottom: 14px; break-inside: avoid; }`;
      document.head.append(style);
      const board = document.createElement("div");
      board.className = "share";
      board.dataset.page = name;
      const chosen = drawings.map((drawing) => drawing.currentSrc);
      const wall = drawings.length > 1 && name === "gallery" ? board.appendChild(document.createElement("div")) : board;
      wall.append(...(wall === board ? drawings.slice(0, 1) : drawings));
      for (const [index, drawing] of drawings.entries()) {
        // Outside its <picture> an image forgets which file the page chose for a reader who wants no motion.
        if (chosen[index]) drawing.src = chosen[index];
        drawing.removeAttribute("style");
        drawing.removeAttribute("class");
      }
      if (words) board.insertAdjacentHTML("beforeend", `<b>CommitAtlas</b><h1>${words}</h1>`);
      document.body.append(board);
      return Promise.all([...board.querySelectorAll("img")].map((image) => image.decode()));
    }, { title, from, name });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(share, `${name}.jpg`), type: "jpeg", quality: 86 });
    console.log(`public/share/${name}.jpg`);
    await page.close();
  }
}
