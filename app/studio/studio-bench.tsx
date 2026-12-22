"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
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

/** A value that follows `value` after it has stopped changing, so typing does not request a card per key. */
function useSettled<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/**
 * The framed card on the workbench. `url` is a card route the page has already decided is safe to
 * request; this component only shows it, labels what it is, and reports a load failure.
 */
export function StudioBenchStage({ url, login, demo, layout, note, children }: {
  url: string;
  login: string;
  demo: boolean;
  layout: "wide" | "compact";
  note: string;
  children?: ReactNode;
}) {
  const shown = useSettled(url, 160);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === shown;
  return (
    <figure className="bench-stage">
      <figcaption className="stage-bar">
        <span className="stage-title">Atlas card <span aria-hidden="true">/</span> @{login}</span>
        <span className={`mode-chip ${demo ? "demo" : "live"}`}><i />{demo ? "Synthetic" : "Live public"}</span>
      </figcaption>
      <div className={`stage-canvas ${layout}`}>
        {failed
          ? <p className="stage-failed" role="alert">The card could not be loaded. Check the handle and try Preview.</p>
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={shown} alt={`CommitAtlas atlas card for @${login}, ${demo ? "synthetic data" : "live public data"}`} onError={() => setFailedUrl(shown)} />}
      </div>
      <p className="stage-note">{note}</p>
      {children}
    </figure>
  );
}
