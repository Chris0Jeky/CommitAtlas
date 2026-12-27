import type { StoryRecording } from "@commit-atlas/core/story";
import { renderStoryArchipelago, renderStoryPlate } from "@commit-atlas/svg/story";
import { STORY_PICTURES, STORY_SEAS, type STORY_CHARTS, type StorySea } from "./pictures";

/** The chart for one of the tracked chart files. */
export function drawStoryChart(recording: StoryRecording, chart: (typeof STORY_CHARTS)[number]): string {
  const { theme, layout, ...more } = STORY_PICTURES[chart];
  return renderStoryPlate(recording, { theme, layout, motion: "motion" in more ? more.motion : "still" });
}

/** All the stories in one sea, for one of the tracked files. */
export function drawStorySea(recordings: readonly StoryRecording[], sea: StorySea): string {
  const { theme, layout, motion } = STORY_SEAS[sea];
  return renderStoryArchipelago(recordings, { theme, layout, motion });
}
