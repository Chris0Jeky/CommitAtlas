"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { studioStageMayRequest } from "./studio-draft";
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
interface StageShown extends StageLabels { objectUrl: string }

/**
 * The framed card on the workbench. `target` is a card route the page has already decided is safe
 * to request. The picture is fetched and decoded first, and the chip, caption and alt text switch
 * together with it, so a label never describes a picture that has not arrived. A live route is
 * requested only for a new Preview run (`run`); otherwise the picture already on screen stays.
 */
export function StudioBenchStage({ target, run, note, waiting, children }: {
  target: StageLabels & { url: string };
  run: unknown;
  note: string;
  /** The draft is live and has not been previewed: say that live data waits for the button. */
  waiting: boolean;
  children?: ReactNode;
}) {
  const [shown, setShown] = useState<StageShown | null>(null);
  const [failed, setFailed] = useState(false);
  const adoptedRun = useRef<unknown>(null);
  const { url, login, demo, layout } = target;
  useEffect(() => {
    if (!studioStageMayRequest(demo, run, adoptedRun.current)) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      adoptedRun.current = run;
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
            setShown((previous) => {
              if (previous) URL.revokeObjectURL(previous.objectUrl);
              return { objectUrl, login, demo, layout };
            });
            setFailed(false);
          };
          image.onerror = () => { URL.revokeObjectURL(objectUrl); if (active) setFailed(true); };
          image.src = objectUrl;
        })
        .catch(() => { if (active) setFailed(true); });
    }, 160);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [url, run, login, demo, layout]);
  const labels = shown ?? target;
  return (
    <figure className="bench-stage">
      <figcaption className="stage-bar">
        <span className="stage-title">Atlas card <span aria-hidden="true">/</span> @{labels.login}</span>
        <span className={`mode-chip ${labels.demo ? "demo" : "live"}`}><i />{labels.demo ? "Synthetic" : "Live public"}</span>
      </figcaption>
      <div className={`stage-canvas ${labels.layout}`}>
        {shown
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={shown.objectUrl} alt={`CommitAtlas atlas card for @${shown.login}, ${shown.demo ? "synthetic data" : "live public data"}`} />
          : <p className="stage-failed">{failed ? "The card could not be loaded." : "Loading the card…"}</p>}
      </div>
      {shown && failed && <p className="stage-failed" role="alert">The newest card could not be loaded. The picture above is the previous one.</p>}
      <p className="stage-note">{note}{waiting && shown?.demo ? " The card above is still synthetic." : ""}</p>
      {children}
    </figure>
  );
}
