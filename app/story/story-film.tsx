"use client";

import { useEffect, useRef, useState } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import { STORY_FILMS, type StoryFilmShape } from "@/lib/story/film";
import { storySlug } from "@/lib/story/pictures";

interface Made { readonly file: File; readonly url: string; readonly shape: StoryFilmShape; readonly seconds: number; readonly common: boolean }
type Stage = { readonly at: "idle" } | { readonly at: "filming"; readonly done: number; readonly whole: number } | { readonly at: "made"; readonly film: Made };

/** Films the story in the reader's own browser, shows the film while it is made, and hands over the file. */
export function StoryFilm({ recording, address }: { recording: StoryRecording; address?: string }) {
  const [able, setAble] = useState<boolean | null>(null);
  const [shape, setShape] = useState<StoryFilmShape>("tall");
  const [stage, setStage] = useState<Stage>({ at: "idle" });
  const [problem, setProblem] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<AbortController | null>(null);
  const url = useRef<string | null>(null);
  const actions = useRef<HTMLParagraphElement>(null);
  /** The keyboard was on a button that the next stage replaces. */
  const held = useRef(false);
  const release = () => { if (url.current) URL.revokeObjectURL(url.current); url.current = null; };
  const go = (next: Stage) => { held.current = actions.current?.contains(document.activeElement) ?? false; setStage(next); };

  useEffect(() => {
    let here = true;
    void import("./film").then(({ storyFilmKind }) => { if (here) setAble(storyFilmKind() !== null); }, () => { if (here) setAble(false); });
    return () => { here = false; work.current?.abort(); work.current = null; release(); };
  }, []);
  useEffect(() => {
    if (held.current) actions.current?.querySelector<HTMLElement>("a, button:not(:disabled)")?.focus();
    held.current = false;
  }, [stage.at]);
  const made = stage.at === "made" ? stage.film : null;

  const film = async () => {
    const own = new AbortController();
    work.current?.abort();
    work.current = own;
    setProblem(null);
    release();
    go({ at: "filming", done: 0, whole: 0 });
    try {
      const { filmStory } = await import("./film");
      let told = -1;
      const result = await filmStory({
        recording, shape, canvas: canvas.current!, signal: own.signal, ...(address ? { address } : {}),
        progress: (done, whole) => { if (Math.floor(done) !== told) { told = Math.floor(done); setStage({ at: "filming", done: told, whole: Math.round(whole) }); } },
      });
      if (work.current !== own) return;
      if (!result) { go({ at: "idle" }); return; }
      const file = new File([result.blob], `${storySlug(recording.repo)}-film-${shape}.${result.end}`, { type: result.blob.type });
      url.current = URL.createObjectURL(file);
      go({ at: "made", film: { file, url: url.current, shape, seconds: Math.round(result.seconds), common: result.common } });
    } catch (error) {
      if (work.current !== own) return;
      setProblem(error instanceof Error ? error.message : "The film could not be made.");
      go({ at: "idle" });
    }
  };

  const filming = stage.at === "filming";
  const sharable = made !== null && typeof navigator.canShare === "function" && navigator.canShare({ files: [made.file] });
  const { width, height } = STORY_FILMS[made?.shape ?? shape];
  return (
    <section className="story-film shell" aria-labelledby="film-title" data-stage={stage.at}>
      <div>
        <h2 id="film-title">Make <em>a film</em></h2>
        <p className="story-lead">About half a minute, from the first commit to the shore, with the moments that say most. Your browser films it as it plays, so it takes as long as it lasts. Nothing is uploaded.</p>
        {able === false && <p className="story-problem">This browser cannot record a film. The charts and the picture are still yours to take.</p>}
        {!made && able !== false && (
          <>
            <fieldset disabled={filming}>
              <legend className="sr-only">Shape of the film</legend>
              {(Object.keys(STORY_FILMS) as StoryFilmShape[]).map((item) => (
                <label key={item}><input type="radio" name="story-film" checked={shape === item} onChange={() => setShape(item)} /><span>{STORY_FILMS[item].words}</span></label>
              ))}
            </fieldset>
            <p className="story-film-size">{shape === "tall" ? "For a phone" : "For a page or a slide"}, {width} x {height}.</p>
          </>
        )}
        <p className="story-film-do" ref={actions}>
          {filming ? <button type="button" className="story-button" onClick={() => work.current?.abort()}>Stop</button>
            : !made && able !== false && <button type="button" className="story-button story-film-go" disabled={able === null} onClick={() => { void film(); }}>Make the film</button>}
          {made && <a className="story-button story-film-go" href={made.url} download={made.file.name}>Save the film</a>}
          {sharable && <button type="button" className="story-button" onClick={() => { void navigator.share({ files: [made.file], title: `The story of ${recording.repo}` }).catch(() => undefined); }}>Share it</button>}
          {made && <button type="button" className="story-button" onClick={() => { release(); go({ at: "idle" }); }}>Make another</button>}
        </p>
        <p className="story-film-size" role="status">
          {filming ? (stage.whole ? `Filming: ${stage.done} of ${stage.whole} seconds. Keep this page in view.` : "Raising the island")
            : made ? `${made.seconds} seconds, ${(made.file.size / 1_000_000).toFixed(1)} MB, ${made.file.type === "video/mp4" ? "MP4" : "WebM"}.${made.common ? "" : " Some phones cannot open the kind this browser writes."}` : ""}
        </p>
        {problem && <p className="story-problem" role="alert">{problem}</p>}
      </div>
      <div className="story-film-frame" data-shape={made?.shape ?? shape} hidden={stage.at === "idle"}>
        <canvas ref={canvas} hidden={!filming} role="img" aria-label="The film while it is made" />
        {/* The film has no sound, and its words are all in the list of moments on this page. */}
        {made && <video src={made.url} controls playsInline loop muted aria-label={`The story of ${recording.repo}, a silent film`} />}
      </div>
    </section>
  );
}
