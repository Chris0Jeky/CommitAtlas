import type { StoryRecording } from "@commit-atlas/core/story";
import commitAtlas from "./recordings/Chris0Jeky--CommitAtlas.json";
import kilo from "./recordings/antirez--kilo.json";
import curl from "./recordings/curl--curl.json";
import d3 from "./recordings/d3--d3.json";
import excalidraw from "./recordings/excalidraw--excalidraw.json";
import react from "./recordings/facebook--react.json";
import git from "./recordings/git--git.json";
import jquery from "./recordings/jquery--jquery.json";
import cpython from "./recordings/python--cpython.json";
import redis from "./recordings/redis--redis.json";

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
  { recording: cpython as unknown as StoryRecording, about: "The interpreter behind the python command, with its library and its manual." },
  { recording: react as unknown as StoryRecording, about: "The JavaScript library that builds a page out of components." },
  { recording: curl as unknown as StoryRecording, about: "The tool and library that move data from one address to another." },
  { recording: redis as unknown as StoryRecording, about: "A database that keeps its data in memory." },
  { recording: d3 as unknown as StoryRecording, about: "The JavaScript library behind a generation of charts on the web." },
  { recording: jquery as unknown as StoryRecording, about: "The JavaScript library that smoothed over the differences between browsers." },
  { recording: excalidraw as unknown as StoryRecording, about: "A whiteboard that draws like a hand." },
  { recording: kilo as unknown as StoryRecording, about: "A text editor in one C file, small enough to read in an evening." },
  { recording: commitAtlas as unknown as StoryRecording, about: "This project, telling its own story." },
];

/** Case-insensitive, like GitHub. */
export function findStory(owner: string, name: string): StoryEntry | null {
  const wanted = `${owner}/${name}`.toLowerCase();
  return STORIES.find((entry) => entry.recording.repo.toLowerCase() === wanted) ?? null;
}
