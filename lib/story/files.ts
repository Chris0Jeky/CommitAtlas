import type { StoryRecording } from "@commit-atlas/core/story";
import { storySlug } from "./pictures";

export interface StoryFile { readonly label: string; readonly url: string; readonly file: string }

/** The charts and the recording of a story that this site holds no files for, made in the browser. The caller releases them. */
export async function makeStoryFiles(recording: StoryRecording): Promise<readonly StoryFile[]> {
  const [{ stringifyStoryRecording }, { renderStoryPlate }] = await Promise.all([import("@commit-atlas/core/story-build"), import("@commit-atlas/svg/story")]);
  const save = (label: string, end: string, type: string, body: string): StoryFile => ({
    label, file: `${storySlug(recording.repo)}${end}`, url: URL.createObjectURL(new Blob([body], { type })),
  });
  const chart = (label: string, end: string, options: Parameters<typeof renderStoryPlate>[1]) => save(label, end, "image/svg+xml", renderStoryPlate(recording, options));
  return [
    chart("Chart, dark", ".svg", { theme: "ember", layout: "wide" }),
    chart("Chart, light", "-light.svg", { theme: "paper", layout: "wide" }),
    chart("Chart, tall", "-tall.svg", { theme: "ember", layout: "tall" }),
    chart("Growing chart, dark", "-grow.svg", { theme: "ember", layout: "wide", motion: "grow" }),
    chart("Growing chart, light", "-grow-light.svg", { theme: "paper", layout: "wide", motion: "grow" }),
    save("The recording", ".json", "application/json", stringifyStoryRecording(recording)),
  ];
}

/** Lets the page answer the reader between two heavy drawings. */
export const breathe = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });

export function releaseStoryFiles(files: readonly StoryFile[]): void {
  for (const { url } of files) URL.revokeObjectURL(url);
}
