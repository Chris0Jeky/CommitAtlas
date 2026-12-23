"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { openStoryKeeper, type KeptStory } from "@/lib/story/keep";
import { storyPath } from "@/lib/story/pictures";
import { storyCount, storyDayText, storyLength } from "@/lib/story/words";

interface Shown extends KeptStory { readonly picture: string }

/** The islands this reader has raised before, from this device alone. Nothing is shown when there are none. */
export function StoryYours() {
  const [shown, setShown] = useState<readonly Shown[]>([]);
  useEffect(() => {
    let here = true;
    const urls: string[] = [];
    void (async () => {
      const kept = await (await openStoryKeeper()).stories();
      if (kept.length === 0 || !here) return;
      const { renderStoryPlate } = await import("@commit-atlas/svg/story");
      const picture = (recording: StoryRecording) => {
        const url = URL.createObjectURL(new Blob([renderStoryPlate(recording, { theme: "ember", layout: "wide" })], { type: "image/svg+xml" }));
        urls.push(url);
        return url;
      };
      if (here) setShown(kept.map((story) => ({ ...story, picture: picture(story.recording) })));
    })();
    return () => { here = false; for (const url of urls) URL.revokeObjectURL(url); };
  }, []);
  if (shown.length === 0) return null;
  const forget = async (repo: string) => {
    await (await openStoryKeeper()).forget(repo);
    setShown((known) => known.filter(({ recording }) => recording.repo !== repo));
  };
  return (
    <section className="story-yours shell" aria-labelledby="yours-title">
      <h2 id="yours-title">Raised <em>by you</em></h2>
      <p className="story-lead">Kept on this device only. Opening one again asks GitHub nothing.</p>
      <ul className="story-shelf">
        {shown.map(({ recording, picture }) => {
          const [owner, name] = recording.repo.split("/") as [string, string];
          return (
            <li key={recording.repo}>
              <Link href={storyPath(recording.repo)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={picture} alt="" width={1200} height={630} />
                <span className="shelf-name"><small>{owner} /</small> <strong>{name}</strong></span>
                <span className="shelf-sum">{storyLength(recording.span)} · {storyCount(recording.commits)} commits · read {storyDayText(recording.span.to)}</span>
              </Link>
              <button type="button" onClick={() => { void forget(recording.repo); }} aria-label={`Remove ${recording.repo} from this device`}>Remove</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
