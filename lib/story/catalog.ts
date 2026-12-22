import type { StoryRecording } from "@commit-atlas/core/story";
import commitAtlas from "./recordings/Chris0Jeky--CommitAtlas.json";
import kilo from "./recordings/antirez--kilo.json";
import d3 from "./recordings/d3--d3.json";
import excalidraw from "./recordings/excalidraw--excalidraw.json";
import git from "./recordings/git--git.json";

/**
 * The stories this site can play. Each is a tracked recording of a public repository's Git history,
 * so opening one makes no request to GitHub. `catalog.test.ts` validates every file.
 */
export interface StoryEntry {
  readonly recording: StoryRecording;
  /** What a stranger should know before pressing play. A description of the project, not a claim about the data. */
  readonly about: string;
}

export const STORIES: readonly StoryEntry[] = [
  { recording: git as unknown as StoryRecording, about: "The version control system that records everything else here." },
  { recording: d3 as unknown as StoryRecording, about: "The JavaScript library behind a generation of charts on the web." },
  { recording: excalidraw as unknown as StoryRecording, about: "A whiteboard that draws like a hand." },
  { recording: kilo as unknown as StoryRecording, about: "A text editor in one C file, small enough to read in an evening." },
  { recording: commitAtlas as unknown as StoryRecording, about: "This project, telling its own story." },
];

export function storyPath(repo: string): string {
  return `/story/${repo}`;
}

export function storySlug(repo: string): string {
  return repo.replace("/", "--");
}

/** Case-insensitive, like GitHub. */
export function findStory(owner: string, name: string): StoryEntry | null {
  const wanted = `${owner}/${name}`.toLowerCase();
  return STORIES.find((entry) => entry.recording.repo.toLowerCase() === wanted) ?? null;
}
