"use client";

import { lazy, Suspense, useEffect, useRef, useState, type DragEvent } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { storySlug } from "@/lib/story/pictures";
import { StoryCopy } from "./story-copy";
import { StoryFleet } from "./story-fleet";
import { StoryFilm } from "./story-film";
import { StoryMoments, StoryReading } from "./story-moments";

const StoryPlayer = lazy(async () => ({ default: (await import("./story-player")).StoryPlayer }));
/** The history of a very large project is a few hundred megabytes of text; past this a browser cannot hold it. */
const MOST_BYTES = 400 * 1024 * 1024;
/** As many as `renderStoryArchipelago` places. */
const MOST_ISLANDS = 12;
const NAME = /^(?!-)[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/u;

interface Opened { readonly recording: StoryRecording; readonly poster: string; readonly files: readonly { label: string; url: string; file: string }[] }

/** Raises an island from a file on the reader's own computer. The file is read here and never leaves the page. */
export function StoryOpen({ command }: { command: string }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [fleet, setFleet] = useState<readonly StoryRecording[]>([]);
  const [name, setName] = useState("");
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  useEffect(() => {
    if (!opened) return;
    stage.current?.scrollIntoView({ block: "start" });
    stage.current?.focus({ preventScroll: true });
    return () => { for (const item of opened.files) URL.revokeObjectURL(item.url); };
  }, [opened]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setReading(true);
    try {
      if (file.size > MOST_BYTES) throw new Error("That file is too large to open in a browser. The record command in this repository reads any size.");
      const text = await file.text();
      const [{ parseStoryRecording }, { addDeclaredStory, isDeclaredStory }, { readStoryHistory }, { stringifyStoryRecording }, { renderStoryPlate }] = await Promise.all([
        import("@commit-atlas/core/story-recording"), import("@commit-atlas/core/story-declared"), import("@commit-atlas/core/story-history"),
        import("@commit-atlas/core/story-build"), import("@commit-atlas/svg/story"),
      ]);
      let recording: StoryRecording;
      if (text.trimStart().startsWith("{")) {
        let value: unknown;
        try { value = JSON.parse(text); } catch { throw new Error("That file is not a history or a story recording."); }
        if (!isDeclaredStory(value)) recording = parseStoryRecording(value);
        else if (opened) recording = addDeclaredStory(opened.recording, value);
        else throw new Error("That file holds the owner's words. Open the history first, then add them to it.");
      } else {
        const repo = name.trim().replace(/^https:\/\/github\.com\//u, "").replace(/(?:\.git)?\/?$/u, "");
        if (!NAME.test(repo)) throw new Error("Write the repository as owner/name first, so that every moment can open its source.");
        recording = readStoryHistory(text, repo);
      }
      // The reader may have left while the file was read; nothing would release the links made below.
      if (gone.current) return;
      const save = (label: string, end: string, type: string, body: string) => ({
        label, file: `${storySlug(recording.repo)}${end}`, url: URL.createObjectURL(new Blob([body], { type })),
      });
      const chart = (options: Parameters<typeof renderStoryPlate>[1]) => renderStoryPlate(recording, options);
      const files = [
        save("Chart, dark", ".svg", "image/svg+xml", chart({ theme: "ember", layout: "wide" })),
        save("Chart, light", "-light.svg", "image/svg+xml", chart({ theme: "paper", layout: "wide" })),
        save("Chart, tall", "-tall.svg", "image/svg+xml", chart({ theme: "ember", layout: "tall" })),
        save("Growing chart, dark", "-grow.svg", "image/svg+xml", chart({ theme: "ember", layout: "wide", motion: "grow" })),
        save("Growing chart, light", "-grow-light.svg", "image/svg+xml", chart({ theme: "paper", layout: "wide", motion: "grow" })),
        save("The recording", ".json", "application/json", stringifyStoryRecording(recording)),
      ];
      // The same project opened again takes the place of its older self.
      setFleet((known) => [...known.filter(({ repo }) => repo.toLowerCase() !== recording.repo.toLowerCase()), recording].slice(-MOST_ISLANDS));
      setOpened({ recording, poster: files[0]!.url, files });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That file could not be read.");
    } finally {
      setReading(false);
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
          <p className="story-lead">Any repository you have cloned, private ones too. Git writes its history to a file, and this page draws the island from it. The file is read here, in your browser. It is not uploaded, and nothing asks GitHub.</p>
        </div>
        <ol>
          <li>
            <label htmlFor="own-name">Name it</label>
            <input id="own-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="owner/name" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </li>
          <li>
            <h3>Run this inside the clone</h3>
            {/* A scrolling block has to be reachable by keyboard. */}
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
            <pre tabIndex={0} aria-label="The command"><code>{command}</code></pre>
            <StoryCopy text={command} label="Copy the command" />
          </li>
          <li>
            <h3>Open the file it wrote</h3>
            {/* Dropping a file is a shortcut; the button inside does the same thing. */}
            <div className="story-drop" data-over={over || undefined} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
              <label className="story-button">{reading ? "Raising the island" : "Open history.txt"}<input type="file" accept=".txt,.json,text/plain,application/json" disabled={reading} onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} /></label>
              <span>or drop it here. A saved recording works too.</span>
            </div>
            {problem && !opened && <p className="story-problem" role="alert">{problem}</p>}
          </li>
        </ol>
      </section>
      {opened && (
        <div className="story-opened" ref={stage} tabIndex={-1} aria-label={`Your recording of ${opened.recording.repo}`} role="region">
          <Suspense fallback={<p className="shell story-lead">Opening the recording</p>}>
            <StoryPlayer key={opened.poster} recording={opened.recording} poster={opened.poster} />
          </Suspense>
          <p className="shell story-unchecked">Drawn from the file you opened. Nothing in it was compared with GitHub, so follow a source to check it.</p>
          <p className="shell story-files">Save it: {opened.files.map((item) => <a key={item.file} href={item.url} download={item.file}>{item.label}</a>)}</p>
          {!opened.recording.moments.some((moment) => moment.origin === "declared") && (
            <p className="shell story-words">
              <label className="story-button">Add your own words<input type="file" accept=".json,application/json" disabled={reading} onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} /></label>
              <span>Open the <code>story.json</code> that CommitAtlas writes for this repository. Its entries join the moments, marked as written by the owner.</span>
            </p>
          )}
          <StoryFleet recordings={fleet} most={MOST_ISLANDS} onClear={() => setFleet([])} />
          <StoryFilm key={`film-${opened.poster}`} recording={opened.recording} />
          {problem && <p className="shell story-problem" role="alert">{problem}</p>}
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
