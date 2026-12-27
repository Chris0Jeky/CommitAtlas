"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { storyRingAt, type StoryRecording } from "@commit-atlas/core/story";
import { storyRampColour } from "@/lib/story/ramp";
import { storyChapterAt, storyDateMarks } from "@/lib/story/score";
import { storyMomentPath } from "@/lib/story/pictures";
import {
  STORY_ORIGIN_WORDS, storyCount, storyDayText, storyLength, storyMomentAnchor, storyMomentTitle,
} from "@/lib/story/words";
import { StoryEngine, type StoryNow } from "./engine";
import { StorySource } from "./story-moments";
import { StoryShare } from "./story-share";

const SPEEDS = [1, 2, 0.5] as const;

/**
 * The playable scene. The server sends the finished chart, the words and the timeline, so the page
 * is complete before any script runs; the relief replaces the chart when the browser can draw it.
 */
export function StoryPlayer({ recording, poster, start, shared = false, outline }: {
  recording: StoryRecording;
  /** The finished chart. Undefined while the browser is still drawing it. */
  poster: string | undefined;
  /** The moment to open at, when a link names one. */
  start?: number | undefined;
  /** This site has a page for the story, so a moment has a link to share. */
  shared?: boolean;
  /** The shape of the island, for a story whose preview picture has to be drawn from its link. */
  outline?: string;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLElement>(null);
  const commits = useRef<HTMLElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const engine = useRef<StoryEngine | null>(null);
  const [drawn, setDrawn] = useState<"waiting" | "live" | "flat">("waiting");
  const [now, setNow] = useState<StoryNow>(() => start === undefined ? { mode: "cover", cue: null, chapter: recording.chapters.length - 1 }
    : { mode: "paused", cue: start, chapter: storyChapterAt(recording, recording.moments[start]!.date) });
  const [speed, setSpeed] = useState<number>(1);

  useEffect(() => {
    const parts = {
      scene: scene.current!, canvas: canvas.current!, date: date.current!, commits: commits.current!,
      slider: slider.current!, timeline: timeline.current!,
      pins: [...overlay.current!.querySelectorAll<HTMLElement>("[data-pin]")],
      names: [...overlay.current!.querySelectorAll<HTMLElement>("[data-name]")],
    };
    let ready = false;
    const running = new StoryEngine(recording, parts, setNow, () => {
      ready = false;
      if (engine.current === running) setDrawn("flat");
    });
    engine.current = running;
    // Without the scene a moment's link leads to its place in the list, as the browser does by itself.
    const follow = (hash = window.location.hash) => {
      const index = recording.moments.findIndex((moment) => `#${storyMomentAnchor(moment)}` === hash);
      if (index < 0 || !ready) return;
      running.show(index);
      parts.scene.scrollIntoView({ block: "nearest" });
    };
    void running.start(start).then((live) => {
      if (engine.current !== running) return;
      ready = live;
      setDrawn(live ? "live" : "flat");
      follow();
    }, () => { if (engine.current === running) setDrawn("flat"); });
    const changed = () => { follow(); };
    // Choosing the same moment twice changes no address, so the click itself is followed.
    const chosen = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (link && link.hash === window.location.hash) window.setTimeout(() => { follow(link.hash); });
    };
    window.addEventListener("hashchange", changed);
    document.addEventListener("click", chosen);
    return () => {
      window.removeEventListener("hashchange", changed);
      document.removeEventListener("click", chosen);
      ready = false;
      engine.current = null;
      running.dispose();
    };
  }, [recording, start]);

  const keys = useCallback((event: KeyboardEvent<HTMLElement>) => {
    const running = engine.current;
    if (!running || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (event.key === " " && target.tagName !== "BUTTON" && target.tagName !== "A") { event.preventDefault(); running.toggle(); }
    else if (target.tagName === "INPUT") return;
    else if (event.key === "ArrowRight") { event.preventDefault(); running.step(1); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); running.step(-1); }
  }, []);

  const [owner, name] = recording.repo.split("/") as [string, string];
  const moment = now.cue === null ? null : recording.moments[now.cue]!;
  const chapter = recording.chapters[now.chapter]!;
  const playing = now.mode === "playing";
  const cover = now.mode === "cover";
  const rings = recording.rings.length;
  const most = Math.max(1, ...recording.rings.map((ring) => ring.commits));
  const place = (day: string) => `${((storyRingAt(recording, day) / rings) * 100).toFixed(3)}%`;
  const bars = recording.rings.map((ring, index) => {
    const height = ring.commits === 0 ? 0 : 6 + 94 * Math.sqrt(ring.commits / most);
    return ring.commits === 0 ? null : <rect key={index} x={index + 0.12} width={0.76} y={100 - height} height={height} fill={storyRampColour(1 - (index + 0.5) / rings)} />;
  });

  return (
    // The keys work anywhere inside the player; every one of them also has a visible control.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section className="isle" data-mode={now.mode} data-drawn={drawn} aria-label={`The story of ${recording.repo}`} onKeyDown={keys}>
      <div className="isle-scene" ref={scene}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {poster && <img className="isle-poster" src={poster} alt={`Chart of ${recording.repo} as an island: ${storyLength(recording.span)} of history, ${storyCount(recording.commits)} commits.`} />}
        <canvas ref={canvas} aria-hidden="true" />
        <div className="isle-overlay" ref={overlay} aria-hidden="true">
          {recording.areas.map((area) => <span key={area.label} data-name="" className="isle-name">{area.label}</span>)}
          {recording.moments.map((item) => <i key={item.id} data-pin="" className="isle-pin" data-origin={item.origin} />)}
        </div>

        <header className="isle-title">
          <p>{cover || now.mode === "ended" ? `The story of ${owner} /` : `${owner} / ${name}`}</p>
          {cover || now.mode === "ended"
            ? <h1 data-long={name.length > 9 || undefined}><span className="sr-only">{owner} / </span><em>{name}</em></h1>
            : <h1 className="isle-chapter" key={chapter.title}>{chapter.title}</h1>}
          {cover && <p className="isle-sum">{storyLength(recording.span)} and {storyCount(recording.commits)} commits, rising out of the sea.</p>}
          {now.mode === "ended" && <p className="isle-sum">{storyLength(recording.span)}, {storyCount(recording.commits)} commits. The shore is where it stands on {storyDayText(recording.span.to)}.</p>}
        </header>

        {(cover || now.mode === "ended") && drawn !== "flat" && (
          <button className="isle-start" type="button" onClick={() => engine.current?.play()} disabled={drawn === "waiting"}>
            <PlayMark /> {drawn === "waiting" ? "Raising the island" : cover ? "Play the story" : "Play again"}
          </button>
        )}

        <div className="isle-caption" aria-live="polite" data-shown={moment !== null || (!cover && now.mode !== "ended")}>
          {moment ? (
            <article key={moment.id}>
              <p className="isle-when"><time dateTime={moment.date}>{storyDayText(moment.date)}</time>{moment.until && <> to <time dateTime={moment.until}>{storyDayText(moment.until)}</time></>}</p>
              <h2>{moment.title}</h2>
              {moment.quote && <blockquote>{moment.quote}</blockquote>}
              {moment.detail && <p className="isle-detail">{moment.detail}</p>}
              <p className="isle-source" data-origin={moment.origin}><span>{STORY_ORIGIN_WORDS[moment.origin]}</span><StorySource moment={moment} />
                {shared && <StoryShare path={storyMomentPath(recording.repo, moment, outline)} title={storyMomentTitle(recording.repo, moment)} onShare={() => engine.current?.pause()} />}
              </p>
            </article>
          ) : !cover && now.mode !== "ended" && (
            <article key={chapter.title} className="isle-between"><p>{chapter.line}</p></article>
          )}
        </div>
      </div>

      <div className="isle-deck">
        <div className="isle-buttons">
          <button type="button" onClick={() => engine.current?.step(-1)} aria-label="Previous moment" disabled={drawn !== "live"}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15 4v12L7 10zM5 4h1.8v12H5z" /></svg></button>
          <button type="button" className="isle-play" onClick={() => engine.current?.toggle()} aria-label={playing ? "Pause" : "Play"} disabled={drawn !== "live"}>
            {playing ? <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h3.4v12H5zM11.6 4H15v12h-3.4z" /></svg> : <PlayMark />}
          </button>
          <button type="button" onClick={() => engine.current?.step(1)} aria-label="Next moment" disabled={drawn !== "live"}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4l8 6-8 6zM13.2 4H15v12h-1.8z" /></svg></button>
        </div>
        <div className="isle-timeline" ref={timeline}>
          <div className="isle-chapters" aria-hidden="true">
            {recording.chapters.map((item, index) => (
              <span key={item.from} data-now={!cover && index === now.chapter} data-late={storyRingAt(recording, item.from) > rings * 0.6 || undefined} style={{ left: place(item.from), width: `calc(${place(index === recording.chapters.length - 1 ? recording.span.to : item.to)} - ${place(item.from)})` }}>{item.title}</span>
            ))}
          </div>
          <div className="isle-bars" aria-hidden="true">
            <svg viewBox={`0 0 ${rings} 100`} preserveAspectRatio="none">{bars}</svg>
            <svg className="isle-played" viewBox={`0 0 ${rings} 100`} preserveAspectRatio="none">{bars}</svg>
            {recording.moments.map((item, index) => <i key={item.id} data-now={now.cue === index} style={{ left: place(item.date) }} />)}
            <b />
          </div>
          <input ref={slider} type="range" min={0} max={rings} step="any" defaultValue={rings} aria-label="Position in the history" aria-valuetext={storyDayText(recording.span.to)}
            disabled={drawn !== "live"} onInput={(event) => engine.current?.seek(Number(event.currentTarget.value))} />
          <div className="isle-years" aria-hidden="true">{storyDateMarks(recording, { from: 0, to: 0.97 }).map((mark) => <span key={mark.text} style={{ left: `${(mark.at * 100).toFixed(3)}%` }}>{mark.text}</span>)}</div>
        </div>
        <div className="isle-clock">
          <strong ref={date}>{storyDayText(recording.span.to)}</strong>
          <span><b ref={commits}>{storyCount(recording.commits)}</b> commits</span>
          <button type="button" aria-label={`Speed: ${speed} times. Change speed`} onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
            setSpeed(next);
            engine.current?.setSpeed(next);
          }}>{speed}x</button>
        </div>
      </div>
      {drawn === "flat" && <p className="isle-flat">This browser cannot draw the moving scene, so this is the finished chart. Every moment is listed below with its source.</p>}
    </section>
  );
}

function PlayMark() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5v13l10.5-6.5z" /></svg>;
}
