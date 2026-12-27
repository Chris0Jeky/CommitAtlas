/** Land colour by age, from today's shore to the first commit. The relief shader and the timeline share it. */
export const STORY_RAMP = [
  [0.06, 0.33, 0.33], [0.18, 0.53, 0.42], [0.66, 0.74, 0.33], [0.98, 0.72, 0.29], [0.96, 0.42, 0.24], [1, 0.91, 0.78],
] as const;

/** `age` runs from 0 (the shore) to 1 (the summit). */
export function storyRampColour(age: number): string {
  const at = Math.min(1, Math.max(0, age)) * (STORY_RAMP.length - 1);
  const low = Math.min(STORY_RAMP.length - 2, Math.floor(at));
  const channel = (index: 0 | 1 | 2) => Math.round((STORY_RAMP[low]![index] + (STORY_RAMP[low + 1]![index] - STORY_RAMP[low]![index]) * (at - low)) * 255);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}
