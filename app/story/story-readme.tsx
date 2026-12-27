"use client";

import { useState, type ReactNode } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { STORY_PICTURES, STORY_README, storyPictureAlt, storyPicturePath, storySources, type StoryReadme } from "@/lib/story/pictures";
import { StoryCopy } from "./story-copy";

/** The chart as it will look in a README, with its Markdown: one that grows from the first commit, or a still one. */
export function StoryReadmeChart({ recording, markdowns, children }: {
  recording: Pick<StoryRecording, "repo" | "span" | "commits">;
  /** Written by the server, which alone knows the address this site is served from. */
  markdowns: Readonly<Record<StoryReadme, string>>;
  children: ReactNode;
}) {
  const [readme, setReadme] = useState<StoryReadme>("grow");
  const { dark } = STORY_README[readme];
  const { width, height } = STORY_PICTURES[dark];
  const markdown = markdowns[readme];
  return (
    <>
      <picture key={readme}>
        {storySources(recording.repo, readme).map(({ media, path }) => <source key={media} media={media} srcSet={path} />)}
        <img src={storyPicturePath(recording.repo, dark)} alt={storyPictureAlt(recording)} width={width} height={height} loading="lazy" />
      </picture>
      <div className="story-keep-row">
        <div className="story-readme">
          <h3>For a README</h3>
          <fieldset>
            <legend className="sr-only">How the chart behaves</legend>
            {(Object.keys(STORY_README) as StoryReadme[]).map((key) => (
              <label key={key}><input type="radio" name="story-readme" value={key} checked={key === readme} onChange={() => setReadme(key)} /><span>{STORY_README[key].label}</span></label>
            ))}
          </fieldset>
          <p>{readme === "grow" ? "It grows from the first commit to the shore, twice in 44 seconds, then rests. A reader who prefers less motion sees the still chart." : "It never moves."}</p>
          {/* A scrolling block has to be reachable by keyboard. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <pre tabIndex={0} aria-label="README Markdown"><code>{markdown}</code></pre>
          <StoryCopy key={markdown} text={markdown} label="Copy the Markdown" />
        </div>
        {children}
      </div>
    </>
  );
}
