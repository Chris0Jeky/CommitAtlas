"use client";

import { lazy, Suspense, useEffect, useRef, useState, type DragEvent } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { storySlug } from "@/lib/story/pictures";
import { StoryCopy } from "./story-copy";
import { StoryMoments, StoryReading } from "./story-moments";

const StoryPlayer = lazy(async () => ({ default: (await import("./story-player")).StoryPlayer }));
/** A recording is at most 256 KiB; anything larger is some other file. */
const MOST_BYTES = 256 * 1024;

interface Opened { readonly recording: StoryRecording; readonly charts: readonly { label: string; url: string; file: string }[] }

const COMMANDS = `git clone https://github.com/OWNER/NAME
npx @commit-atlas/static record --repo OWNER/NAME --git-dir NAME --out story.json`;

/** Plays a recording from the reader's own computer. The file is read here and never leaves the page. */
export function StoryOpen({ commands = COMMANDS }: { commands?: string }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!opened) return;
    stage.current?.scrollIntoView({ block: "start" });
    stage.current?.focus({ preventScroll: true });
    return () => { for (const chart of opened.charts) URL.revokeObjectURL(chart.url); };
  }, [opened]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    try {
      if (file.size > MOST_BYTES) throw new Error("That file is too large to be a story recording.");
      const text = await file.text();
      let value: unknown;
      try { value = JSON.parse(text); } catch { throw new Error("That file is not JSON, so it is not a story recording."); }
      const [{ parseStoryRecording }, { renderStoryPlate }] = await Promise.all([
        import("@commit-atlas/core/story-recording"), import("@commit-atlas/svg/story"),
      ]);
      const recording = parseStoryRecording(value);
      const chart = (label: string, end: string, options: Parameters<typeof renderStoryPlate>[1]) => ({
        label, file: `${storySlug(recording.repo)}${end}`,
        url: URL.createObjectURL(new Blob([renderStoryPlate(recording, options)], { type: "image/svg+xml" })),
      });
      setOpened({ recording, charts: [
        chart("Chart, dark", ".svg", { theme: "ember", layout: "wide" }),
        chart("Chart, light", "-light.svg", { theme: "paper", layout: "wide" }),
        chart("Chart, tall", "-tall.svg", { theme: "ember", layout: "tall" }),
      ] });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That file could not be read.");
    }
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void open(event.dataTransfer.files[0]);
  };

  return (
    <>
      <section className="story-own shell" id="your-own" aria-labelledby="own-title">
        <div>
          <h2 id="own-title">Raise <em>your own</em></h2>
          <p className="story-lead">Record any repository you have cloned, private ones too. The command reads Git on your computer and asks GitHub nothing. Then open the file here: it stays in this page and is not uploaded.</p>
        </div>
        <div>
          {/* A scrolling block has to be reachable by keyboard. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <pre tabIndex={0} aria-label="Commands to record a repository"><code>{commands}</code></pre>
          <StoryCopy text={commands} label="Copy the commands" />
          {/* Dropping a file is a shortcut; the button inside does the same thing. */}
          <div className="story-drop" data-over={over || undefined} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <label className="story-button">Open a recording<input type="file" accept="application/json,.json" onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} /></label>
            <span>or drop the file here</span>
          </div>
          {problem && <p className="story-problem" role="alert">{problem}</p>}
        </div>
      </section>
      {opened && (
        <div className="story-opened" ref={stage} tabIndex={-1} aria-label={`Your recording of ${opened.recording.repo}`} role="region">
          <Suspense fallback={<p className="shell story-lead">Opening the recording</p>}>
            <StoryPlayer key={opened.charts[0]!.url} recording={opened.recording} poster={opened.charts[0]!.url} />
          </Suspense>
          <p className="shell story-files">Save the still chart: {opened.charts.map((chart) => <a key={chart.file} href={chart.url} download={chart.file}>{chart.label}</a>)}</p>
          <StoryReading recording={opened.recording} />
          <section className="story-moments shell" aria-labelledby="own-moments">
            <h2 id="own-moments">The moments, <em>with their sources</em></h2>
            <StoryMoments recording={opened.recording} />
          </section>
        </div>
      )}
    </>
  );
}
