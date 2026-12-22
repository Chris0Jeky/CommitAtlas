import type { StoryRecording } from "@commit-atlas/core/story";
import { renderStoryPlate } from "@commit-atlas/svg/story";
import { STORY_PICTURES, type STORY_CHARTS } from "./pictures";

/** The chart for one of the tracked chart files. */
export function drawStoryChart(recording: StoryRecording, chart: (typeof STORY_CHARTS)[number]): string {
  const { theme, layout, ...more } = STORY_PICTURES[chart];
  return renderStoryPlate(recording, { theme, layout, motion: "motion" in more ? more.motion : "still" });
}
