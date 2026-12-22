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
interface StageShown extends StageLabels { url: string; objectUrl: string }

/**
 * The framed card on the workbench. `target` is a card route the page has already decided is safe
 * to request. The picture is fetched and decoded first, and the chip, caption and alt text switch
 * together with it, so a label never describes a picture that has not arrived. A live route is
 * requested only for a new Preview run (`run`); otherwise the live picture already held is shown.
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
  const [failed, setFailed] = useState(false);
  const adoptedRun = useRef<unknown>(null);
  const { url, login, demo, layout } = target;
  useEffect(() => {
    if (!studioStageMayRequest(demo, run, adoptedRun.current)) return;
    let active = true;
    let finished = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (!demo) adoptedRun.current = run;
      fetch(url, { signal: controller.signal, redirect: "error", cache: "no-cache" })
        .then((response) => {
          if (!response.ok) throw new Error("card request failed");
          return response.blob();
        })
        .then((blob) => {
          if (!active) return;
          if (!blob.type.startsWith("image/svg")) throw new Error("not an svg");
          const objectUrl = URL.createObjectURL(blob);
          const image = new Image();
          image.onload = () => {
            if (!active) { URL.revokeObjectURL(objectUrl); return; }
            finished = true;
            const next: StageShown = { url, objectUrl, login, demo, layout };
            setHeld((previous) => {
              const replaced = demo ? previous.demo : previous.live;
              if (replaced) URL.revokeObjectURL(replaced.objectUrl);
              return { demo: demo ? next : previous.demo, live: demo ? previous.live : next, last: next };
            });
            setFailed(false);
          };
          image.onerror = () => { finished = true; URL.revokeObjectURL(objectUrl); if (active) setFailed(true); };
          image.src = objectUrl;
        })
        .catch(() => { finished = true; if (active) setFailed(true); });
    }, 160);
    return () => {
      // A live card abandoned half way belongs to a Preview the person did ask for: let it finish later.
      if (!demo && !finished && adoptedRun.current === run) adoptedRun.current = null;
      active = false; clearTimeout(timer); controller.abort();
    };
  }, [url, run, login, demo, layout]);
  const shown = pickStudioStagePicture(target, held, held.last);
  const labels = shown ?? target;
  const state = studioStageState(labels.demo, studioStageRetention(retention, { newest: shown?.url === url, failed }));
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
          : <p className="stage-failed">{failed ? "The card could not be loaded." : "Loading the card…"}</p>}
      </div>
      {shown && failed && <p className="stage-failed" role="alert">The newest card could not be loaded. The picture above is the previous one.</p>}
      {shown && state.line && <p className="stage-held">{state.line}</p>}
      <p className="stage-note">{note}{waiting && shown?.demo ? " The card above is still synthetic." : ""}</p>
      {children}
    </figure>
  );
}
