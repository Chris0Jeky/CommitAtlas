"use client";

import { useEffect, useState } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { storySeaAlt } from "@/lib/story/pictures";

interface Drawn { readonly of: readonly StoryRecording[]; readonly wide: string; readonly tall: string; readonly files: readonly { label: string; url: string; file: string }[] }

/** The histories opened on this visit, together in one sea. Nothing is kept once the page is left. */
export function StoryFleet({ recordings, most, onClear }: { recordings: readonly StoryRecording[]; most: number; onClear: () => void }) {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [problem, setProblem] = useState(false);
  // A picture of the sea before this one says nothing true, and its files are already released.
  const ready = drawn?.of === recordings ? drawn : null;
  const several = recordings.length > 1;

  useEffect(() => {
    if (!several) return;
    let here = true;
    const urls: string[] = [];
    void import("@commit-atlas/svg/story").then(({ renderStoryArchipelago }) => {
      if (!here) return;
      const save = (label: string, end: string, options: Parameters<typeof renderStoryArchipelago>[1]) => {
        const url = URL.createObjectURL(new Blob([renderStoryArchipelago(recordings, options)], { type: "image/svg+xml" }));
        urls.push(url);
        return { label, url, file: `my-islands${end}.svg` };
      };
      const files = [
        save("Dark", "", {}), save("Light", "-light", { theme: "paper" }), save("Tall", "-tall", { layout: "tall" }),
        save("Growing, dark", "-grow", { motion: "grow" }), save("Growing, light", "-grow-light", { theme: "paper", motion: "grow" }),
      ];
      setProblem(false);
      setDrawn({ of: recordings, wide: files[0]!.url, tall: files[2]!.url, files });
    }).catch(() => { if (here) setProblem(true); });
    return () => { here = false; for (const url of urls) URL.revokeObjectURL(url); };
  }, [recordings, several]);

  if (recordings.length === 0) return null;
  if (!several) return <p className="shell story-unchecked">Open a second history above and both islands lie in one sea.</p>;
  return (
    <section className="story-fleet shell" aria-labelledby="fleet-title">
      <h2 id="fleet-title">Your islands <em>in one sea</em></h2>
      <p className="story-lead">{recordings.length < most ? `The ${recordings.length} histories you opened` : `The last ${most} histories you opened, as many as a sea holds`}, on one calendar: a colour is the same date on every island. It is drawn here and kept nowhere, so save it before you leave.</p>
      {problem && <p className="story-problem" role="alert">These islands could not be drawn together.</p>}
      {ready && !problem && (
        <>
          <picture>
            <source media="(max-width: 720px)" srcSet={ready.tall} />
            <img src={ready.wide} alt={storySeaAlt(recordings)} />
          </picture>
          <p className="story-files">Save it: {ready.files.map((item) => <a key={item.file} href={item.url} download={item.file}>{item.label}</a>)}</p>
        </>
      )}
      <p className="story-copy"><button type="button" onClick={onClear}>Clear the sea</button></p>
    </section>
  );
}
