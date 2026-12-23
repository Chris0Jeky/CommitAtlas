"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { makeStoryFiles, releaseStoryFiles, type StoryFile } from "@/lib/story/files";
import { SITE_ORIGIN } from "@/lib/site";
import { storyPath, storyVisitMarkdown } from "@/lib/story/pictures";
import { StoryCopy } from "./story-copy";
import { StoryFilm } from "./story-film";
import { StoryMoments, StoryReading } from "./story-moments";
import { StoryPlayer } from "./story-player";

/** A story read by the reader's own browser: the scene, what is known about it, the files, the film and the evidence. */
export function StoryRaised({ recording, start, outline, children }: { recording: StoryRecording; start?: number | undefined; outline: string; children: ReactNode }) {
  const [files, setFiles] = useState<readonly StoryFile[] | null>(null);
  useEffect(() => {
    let here = true;
    let made: readonly StoryFile[] = [];
    void makeStoryFiles(recording).then((next) => {
      if (!here) { releaseStoryFiles(next); return; }
      made = next;
      setFiles(next);
    });
    return () => { here = false; releaseStoryFiles(made); };
  }, [recording]);
  // Drawn only after the reading, so there is a window, and its address is the one the reader knows.
  const markdown = files ? storyVisitMarkdown(recording.repo, outline, window.location.origin) : "";
  return (
    <>
      <StoryPlayer key={`${recording.repo} ${start}`} recording={recording} poster={files?.[0]?.url} start={start} shared outline={outline} />
      {children}
      <StoryReading recording={recording} />
      <section className="story-moments shell" id="moments" aria-labelledby="moments-title">
        <h2 id="moments-title">The moments, <em>with their sources</em></h2>
        <StoryMoments recording={recording} />
      </section>
      <StoryFilm recording={recording} address={`${SITE_ORIGIN}${storyPath(recording.repo)}`.replace("https://", "")} />
      {files && (
        <section className="story-keep shell" aria-labelledby="keep-title">
          <h2 id="keep-title">Take it <em>with you</em></h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="story-raised-chart" src={files[0]!.url} alt="" />
          <p className="story-files">Save it: {files.map((item) => <a key={item.file} href={item.url} download={item.file}>{item.label}</a>)}</p>
          <div className="story-raised-readme">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${storyPath(recording.repo)}/picture.png?i=${outline}`} alt={`${recording.repo} as an island, as a README will show it`} width={1200} height={630} loading="lazy" />
            <div>
              <h3>For a README</h3>
              <p>The picture your link shows, as Markdown. A click on it opens the playable story. It keeps the shape from the day this was read. For a newer one, read it again and copy anew.</p>
              {/* A scrolling block has to be reachable by keyboard. */}
              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
              <pre tabIndex={0} aria-label="README Markdown"><code>{markdown}</code></pre>
              <StoryCopy text={markdown} label="Copy the Markdown" />
            </div>
          </div>
        </section>
      )}
    </>
  );
}
