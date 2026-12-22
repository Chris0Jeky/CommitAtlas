import type { StoryRecording } from "@commit-atlas/core/story";
import { renderStoryPlate } from "@commit-atlas/svg/story";
import { STORY_PICTURES, type STORY_CHARTS } from "./pictures";

/** The still chart for one of the tracked chart files. */
export function drawStoryChart(recording: StoryRecording, chart: (typeof STORY_CHARTS)[number]): string {
  const { theme, layout } = STORY_PICTURES[chart];
  return renderStoryPlate(recording, { theme, layout });
}
