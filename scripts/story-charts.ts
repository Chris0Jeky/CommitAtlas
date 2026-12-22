/**
 * Draws the still charts in public/islands from the tracked recordings: `npm run story:charts`.
 * `lib/story/catalog.test.ts` fails when a tracked chart is not what this writes.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STORIES } from "../lib/story/catalog";
import { drawStoryChart } from "../lib/story/charts";
import { STORY_CHARTS, storyPicturePath } from "../lib/story/pictures";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
for (const { recording } of STORIES) {
  for (const chart of STORY_CHARTS) {
    const file = path.join(root, storyPicturePath(recording.repo, chart));
    const svg = drawStoryChart(recording, chart);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, svg, "utf8");
    console.log(`${path.relative(root, file)} ${Buffer.byteLength(svg)} bytes`);
  }
}
