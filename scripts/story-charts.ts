/**
 * Draws the charts in public/islands from the tracked recordings: `npm run story:charts`.
 * `lib/story/catalog.test.ts` fails when a tracked chart is not what this writes.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STORIES } from "../lib/story/catalog";
import { drawStoryChart, drawStorySea } from "../lib/story/charts";
import { STORY_CHARTS, STORY_SEAS, storyPicturePath, type StorySea } from "../lib/story/pictures";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
const save = async (address: string, svg: string) => {
  const file = path.join(root, address);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, svg, "utf8");
  console.log(`${path.relative(root, file)} ${Buffer.byteLength(svg)} bytes`);
};
for (const { recording } of STORIES) for (const chart of STORY_CHARTS) await save(storyPicturePath(recording.repo, chart), drawStoryChart(recording, chart));
const all = STORIES.map(({ recording }) => recording);
for (const sea of Object.keys(STORY_SEAS) as StorySea[]) await save(STORY_SEAS[sea].path, drawStorySea(all, sea));
