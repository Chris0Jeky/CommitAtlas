"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { breathe } from "@/lib/story/files";
import { storySeaAlt } from "@/lib/story/pictures";

interface Drawn { readonly of: readonly StoryRecording[]; readonly wide: string; readonly tall: string; readonly files: readonly { label: string; url: string; file: string }[] }

/** As many as `renderStoryArchipelago` places. */
export const MOST_ISLANDS = 12;

/** Two to twelve histories together in one sea, drawn in the browser. `recordings` has to stay the same array between renders. */
export function StoryFleet({ recordings, title, lead, children }: { recordings: readonly StoryRecording[]; title: ReactNode; lead: string; children?: ReactNode }) {
  const id = useId();
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  /** The islands that could not be drawn together: the next ones may well do. */
  const [failed, setFailed] = useState<readonly StoryRecording[] | null>(null);
  const problem = failed === recordings;
  // A picture of the sea before this one says nothing true, and its files are already released.
  const ready = drawn?.of === recordings ? drawn : null;
  const several = recordings.length > 1;

  useEffect(() => {
    if (!several) return;
    let here = true;
    const urls: string[] = [];
    void import("@commit-atlas/svg/story").then(async ({ renderStoryArchipelago }) => {
      const save = async (label: string, end: string, options: Parameters<typeof renderStoryArchipelago>[1]) => {
        // Twelve islands take a moment, so the page gets its turn before every chart.
        await breathe();
        if (!here) return null;
        const url = URL.createObjectURL(new Blob([renderStoryArchipelago(recordings, options)], { type: "image/svg+xml" }));
        urls.push(url);
        return { label, url, file: `my-islands${end}.svg` };
      };
      const files = [
        await save("Dark", "", {}), await save("Light", "-light", { theme: "paper" }), await save("Tall", "-tall", { layout: "tall" }),
        await save("Growing, dark", "-grow", { motion: "grow" }), await save("Growing, light", "-grow-light", { theme: "paper", motion: "grow" }),
      ].filter((file) => file !== null);
      if (!here) return;
      setDrawn({ of: recordings, wide: files[0]!.url, tall: files[2]!.url, files });
    }).catch(() => { if (here) setFailed(recordings); });
    return () => { here = false; for (const url of urls) URL.revokeObjectURL(url); };
  }, [recordings, several]);

  if (!several) return null;
  return (
    <section className="story-fleet shell" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="story-lead">{lead}</p>
      {problem && <p className="story-problem" role="alert">These islands could not be drawn together.</p>}
      {ready && !problem && (
        <>
          <picture>
            <source media="(max-width: 720px)" srcSet={ready.tall} width={720} height={1040} />
            <img src={ready.wide} alt={storySeaAlt(recordings)} width={1200} height={630} />
          </picture>
          <p className="story-files">Save it: {ready.files.map((item) => <a key={item.file} href={item.url} download={item.file}>{item.label}</a>)}</p>
        </>
      )}
      {children}
    </section>
  );
}
