"use client";

import { useEffect, useState } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";

interface Drawn { readonly wide: string; readonly tall: string; readonly files: readonly { label: string; url: string; file: string }[] }

/** The histories opened on this visit, together in one sea. Nothing is kept once the page is left. */
export function StoryFleet({ recordings, onClear }: { recordings: readonly StoryRecording[]; onClear: () => void }) {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [problem, setProblem] = useState(false);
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
      setDrawn({ wide: files[0]!.url, tall: files[2]!.url, files });
    }).catch(() => { if (here) setProblem(true); });
    return () => { here = false; for (const url of urls) URL.revokeObjectURL(url); };
  }, [recordings, several]);

  if (recordings.length === 0) return null;
  if (!several) return <p className="shell story-unchecked">Open a second history above and both islands lie in one sea.</p>;
  return (
    <section className="story-fleet shell" aria-labelledby="fleet-title">
      <h2 id="fleet-title">Your islands <em>in one sea</em></h2>
      <p className="story-lead">The {recordings.length} histories you opened, on one calendar: a colour is the same date on every island. It is drawn here and kept nowhere, so save it before you leave.</p>
      {problem && <p className="story-problem" role="alert">These islands could not be drawn together.</p>}
      {drawn && !problem && (
        <>
          <picture>
            <source media="(max-width: 720px)" srcSet={drawn.tall} />
            <img src={drawn.wide} alt={`Islands in one sea: ${recordings.map(({ repo }) => repo).join(", ")}.`} />
          </picture>
          <p className="story-files">Save it: {drawn.files.map((item) => <a key={item.file} href={item.url} download={item.file}>{item.label}</a>)}</p>
        </>
      )}
      <p className="story-copy"><button type="button" onClick={onClear}>Clear the sea</button></p>
    </section>
  );
}
