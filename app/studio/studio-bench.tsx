"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { pickStudioStagePicture, studioStageMayRequest, studioStageRetention, studioStageState, type StudioStageRetention } from "./studio-draft";
import { STUDIO_THEME_SWATCHES } from "./studio-theme-swatches";

/** The four card themes as radio swatches painted in each theme's own colours. */
export function StudioThemeSwatches({ value, onChange }: { value: string; onChange: (theme: string) => void }) {
  return (
    <fieldset className="bench-themes">
      <legend>Card theme</legend>
      {STUDIO_THEME_SWATCHES.map((swatch) => (
        <label key={swatch.id}>
          <input type="radio" name="theme" value={swatch.id} checked={value === swatch.id} onChange={() => onChange(swatch.id)} />
          <span
            className="theme-swatch"
            style={{
              "--sw-bg": swatch.background, "--sw-surface": swatch.surface, "--sw-text": swatch.text,
              "--sw-accent": swatch.accent, "--sw-border": swatch.border,
            } as CSSProperties}
          >
            <i aria-hidden="true"><b /><u /><s /></i>
            <strong>{swatch.label}</strong>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

interface StageLabels { login: string; demo: boolean; layout: "wide" | "compact" }
/** A picture the stage holds: what it shows, and which Preview run asked for it. */
interface StageShown extends StageLabels { url: string; objectUrl: string; run: unknown }

/** Fetches a card and resolves once the browser has decoded it, so nothing is labelled before it can be seen. */
async function loadCard(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal, redirect: "error", cache: "no-cache" });
  if (!response.ok) throw new Error("card request failed");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/svg")) throw new Error("not an svg");
  const objectUrl = URL.createObjectURL(blob);
  try {
    await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = resolve;
      image.onerror = () => reject(new Error("card did not decode"));
      image.src = objectUrl;
    });
    signal.throwIfAborted();
    return objectUrl;
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * The framed card on the workbench. `target` is a card route the page has already decided is safe
 * to request. The chip, caption and alt text switch together with the picture, so a label never
 * describes a picture that has not arrived.
 *
 * A synthetic card is redrawn whenever the draft changes. A live card is requested exactly once per
 * Preview run (`run`): leaving for a synthetic draft neither cancels nor repeats that request.
 */
export function StudioBenchStage({ target, run, note, waiting, retention, children }: {
  target: StageLabels & { url: string };
  run: unknown;
  note: string;
  /** The draft is live and has not been previewed: say that live data waits for the button. */
  waiting: boolean;
  /** Whether the last live preview still stands for the draft. */
  retention: StudioStageRetention;
  children?: ReactNode;
}) {
  const [held, setHeld] = useState<{ demo: StageShown | null; live: StageShown | null; last: StageShown | null }>({ demo: null, live: null, last: null });
  const [failed, setFailed] = useState({ demo: false, live: false });
  const adoptedRun = useRef<unknown>(null);
  const liveRequest = useRef<AbortController | null>(null);
  const objectUrls = useRef<{ demo?: string; live?: string }>({});
  const { url, login, demo, layout } = target;
  useEffect(() => {
    const urls = objectUrls.current;
    return () => {
      liveRequest.current?.abort();
      adoptedRun.current = null;
      for (const objectUrl of Object.values(urls)) URL.revokeObjectURL(objectUrl);
    };
  }, []);
  useEffect(() => {
    if (!studioStageMayRequest(demo, run, adoptedRun.current)) return;
    const kind = demo ? "demo" : "live";
    const controller = new AbortController();
    const load = () => {
      loadCard(url, controller.signal).then((objectUrl) => {
        const replaced = objectUrls.current[kind];
        objectUrls.current[kind] = objectUrl;
        const next: StageShown = { url, objectUrl, login, demo, layout, run };
        setHeld((previous) => ({ ...previous, [kind]: next, last: next }));
        setFailed((previous) => ({ ...previous, [kind]: false }));
        if (replaced) URL.revokeObjectURL(replaced);
      }, () => { if (!controller.signal.aborted) setFailed((previous) => ({ ...previous, [kind]: true })); });
    };
    if (!demo) {
      adoptedRun.current = run;
      liveRequest.current?.abort();
      liveRequest.current = controller;
      load();
      return;
    }
    const timer = setTimeout(load, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, run, login, demo, layout]);
  const shown = pickStudioStagePicture(target, held, held.last);
  const labels = shown ?? target;
  const missed = failed[demo ? "demo" : "live"];
  const state = studioStageState(labels.demo, studioStageRetention(retention, { newest: shown?.url === url && shown.run === run, failed: missed }));
  return (
    <figure className="bench-stage">
      <figcaption className="stage-bar">
        <span className="stage-title">Atlas card <span aria-hidden="true">/</span> @{labels.login}</span>
        <span className={`mode-chip ${state.tone}`}><i />{state.chip}</span>
      </figcaption>
      <div className={`stage-canvas ${labels.layout}`}>
        {shown
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={shown.objectUrl} alt={`CommitAtlas atlas card for @${shown.login}, ${shown.demo ? "synthetic data" : state.tone === "stale" ? "previous live public data" : "live public data"}`} />
          : <p className="stage-failed">{missed ? "The card could not be loaded." : "Loading the card…"}</p>}
      </div>
      {shown && missed && <p className="stage-failed" role="alert">The newest card could not be loaded. The picture above is the previous one.</p>}
      {shown && state.line && <p className="stage-held">{state.line}</p>}
      <p className="stage-note">{note}{waiting && shown?.demo ? " The card above is still synthetic." : ""}</p>
      {children}
    </figure>
  );
}
