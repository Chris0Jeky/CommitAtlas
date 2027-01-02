"use client";

import { useEffect, useMemo, useState, type SyntheticEvent } from "react";
import type { HostedMotionProfile } from "@/packages/svg/src/index";
import { SCENE_MOTION_BUDGET } from "@/packages/svg/src/motion/profile";
import { COMPOSITION_LAYOUTS, compositionSlotLayouts, type CompositionLayout } from "@/packages/svg/src/composition-document";
import {
  COMPOSER_LAYOUT_LABELS, COMPOSER_MOTIONS, composerConfig, composerIdIssue, composerMarkdown, composerMotionIssue, composerPacks, composerSceneUrls,
  composeStudioScenes, STARTER_COMPOSITION, withComposerLayout, withComposerSlot,
  type ComposedPreview, type ComposerDraft,
} from "./studio-composer";
import { STUDIO_SCENE_IDS, STUDIO_SCENE_LABELS, type StudioRouteOptions } from "./studio-urls";
import { StudioImageTools } from "./studio-svg-preview";
import type { ScenePreviewView } from "./studio-scene-preview";

const MOTION_LABELS: Readonly<Record<HostedMotionProfile, string>> = { none: "Still", subtle: "Subtle", ambient: "Ambient" };
interface PanelProps {
  /** The last validated preview's settings; the scene URLs are built from these. */
  readonly options: StudioRouteOptions;
  /** Changes with every new preview run, so the slots load again. */
  readonly revision: string;
  /** False while the form has moved on from that preview, or the preview is unconfirmed. */
  readonly current: boolean;
}

export function StudioComposer({ options, revision, current }: PanelProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ComposerDraft>(STARTER_COMPOSITION);
  const [view, setView] = useState<ScenePreviewView>("profile");
  const [attempt, setAttempt] = useState(0);
  const [approved, setApproved] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const idIssue = composerIdIssue(draft.id), motionIssue = composerMotionIssue(draft, options.motion);
  const urls = useMemo(() => composerSceneUrls(draft, options, view !== "profile"), [draft, options, view]);
  // The name reaches only the config and the file names, so typing it reloads nothing.
  const token = JSON.stringify([revision, urls, draft.layout, attempt]);
  const ready = current && !idIssue && !motionIssue && view === "profile" && approved === token;
  const config = composerConfig(draft, options), markdown = composerMarkdown(draft);
  // The image can load before the first Preview, so say what the boxes are really waiting for.
  const waiting = current ? "Appears once the composed image has loaded." : "Appears after you press Preview atlas, above.";

  function choose(next: ScenePreviewView) { setView(next); setAttempt(value => value + 1); }
  async function copy(text: string, name: string) {
    if (!ready) return;
    try { await navigator.clipboard.writeText(text); setNotice(`${name} copied to your clipboard.`); }
    catch { setNotice(`Clipboard access was unavailable. Select the ${name.toLowerCase()} and copy it by hand.`); }
  }

  return (
    <details className="studio-group studio-composer" onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
      <summary><strong>Compose several scenes into one image</strong><small>{draft.slots.length} slots</small></summary>
      <div className="studio-group-body">
        <p className="group-help">Put hosted scenes on a grid. The static generator writes the result into your repository, so there is no hosted link for it.</p>
        <div className="composer-fields">
          <label>Name
            <input value={draft.id} maxLength={48} autoComplete="off" autoCapitalize="none" spellCheck={false}
              aria-invalid={idIssue ? true : undefined} aria-describedby={idIssue ? "composer-id-message" : undefined}
              onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
              onChange={event => setDraft({ ...draft, id: event.target.value })} />
            {idIssue && <small className="field-error" id="composer-id-message">{idIssue}</small>}
          </label>
          <label>Grid
            <select aria-label="Grid" value={draft.layout} onChange={event => setDraft(withComposerLayout(draft, event.target.value as CompositionLayout))}>
              {COMPOSITION_LAYOUTS.map(layout => <option key={layout} value={layout}>{COMPOSER_LAYOUT_LABELS[layout]}</option>)}
            </select>
          </label>
        </div>
        {draft.slots.map((slot, index) => (
          <fieldset className="composer-slot" key={index}>
            <legend>Slot {index + 1} · {compositionSlotLayouts(draft.layout)[index]}</legend>
            <div className="composer-fields">
              <label>Scene
                <select aria-label={`Slot ${index + 1} scene`} value={slot.scene} onChange={event => setDraft(withComposerSlot(draft, index, { scene: event.target.value }))}>
                  {STUDIO_SCENE_IDS.map(id => <option key={id} value={id}>{STUDIO_SCENE_LABELS[id]}</option>)}
                </select>
              </label>
              <label>Motion
                <select aria-label={`Slot ${index + 1} motion`} value={slot.motion ?? ""} onChange={event => setDraft(withComposerSlot(draft, index, { motion: event.target.value === "" ? null : event.target.value as HostedMotionProfile }))}>
                  <option value="">Same as the Studio ({MOTION_LABELS[options.motion ?? "none"].toLowerCase()})</option>
                  {COMPOSER_MOTIONS.map(motion => <option key={motion} value={motion}>{MOTION_LABELS[motion]}</option>)}
                </select>
              </label>
              <label>Pack
                <select aria-label={`Slot ${index + 1} pack`} value={slot.pack} onChange={event => setDraft(withComposerSlot(draft, index, { pack: event.target.value as typeof slot.pack }))}>
                  {composerPacks(slot.scene).map(pack => <option key={pack} value={pack}>{pack[0]!.toUpperCase() + pack.slice(1)}</option>)}
                </select>
              </label>
            </div>
          </fieldset>
        ))}
        {open && <>
          <StudioImageTools title="Composition" view={view} choose={choose} />
          {motionIssue && view === "profile" ? <p className="scene-preview-status" role="status">{motionIssue}</p> :
          <ComposedImage key={token} draft={draft} urls={urls} token={token} view={view} onApproved={setApproved} />}
        </>}
        <div className="markdown-panel">
          <div><p>Config for .commitatlas.json</p><button type="button" disabled={!ready} onClick={() => copy(config, "Config")}>Copy config</button></div>
          <textarea aria-label="Generated composition config" readOnly value={ready ? config : ""} placeholder={waiting} />
          <div><p>README Markdown for the written files</p><button type="button" disabled={!ready} onClick={() => copy(markdown, "Markdown")}>Copy composition Markdown</button></div>
          <textarea aria-label="Generated composition Markdown" readOnly value={ready ? markdown : ""} placeholder={waiting} />
          <small>{!current ? "Press Preview atlas, above, so the composition uses those settings."
            : "Add these two fields to your own file. If it already has compositions, add this one to the list. The image is drawn in your file's own theme, and reducedMotion also writes a still copy of your other scenes."}</small>
          <small>The Markdown expects outputDir to be assets/commitatlas. If yours differs, change its paths.</small>
          {options.demo && <small>This preview uses made-up data. The generator draws your own.</small>}
          <small role="status">{notice}</small>
        </div>
      </div>
    </details>
  );
}

interface ImageProps {
  readonly draft: ComposerDraft; readonly urls: readonly string[]; readonly token: string; readonly view: ScenePreviewView;
  readonly onApproved: (token: string | null) => void;
}
/** Keyed by its token: each configuration, view and replay loads once and owns its object URL. */
function ComposedImage({ draft, urls, token, view, onApproved }: ImageProps) {
  const [composed, setComposed] = useState<{ readonly preview: ComposedPreview; readonly objectUrl: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [decoded, setDecoded] = useState(false);
  // Fixed for this mount: a new name must not start the requests again.
  const [request] = useState({ draft, urls });
  useEffect(() => {
    // Approval belongs to one load. The same settings can come back after a change, so the last one ends here.
    onApproved(null);
    let objectUrl: string | undefined;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    void Promise.all(request.urls.map(url => fetch(url, { signal: controller.signal, redirect: "error", cache: "no-cache" })))
      .then(responses => composeStudioScenes(request.draft, responses, controller.signal))
      .then(preview => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([preview.svg], { type: "image/svg+xml" }));
        setComposed({ preview, objectUrl });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted && controller.signal.reason === "unmounted") return;
        const reason = error instanceof Error ? error.message : "";
        // Only the layout's own budget message is written for the reader; anything else stays general.
        setFailure(/budget exceeded/u.test(reason)
          ? `Too much for one image: ${reason.replace(/^composition [^:]*: /u, "")}. Set a slot's motion to Still, or use fewer scenes.`
          : "UNAVAILABLE. One of the scenes could not be loaded, so nothing was composed.");
      })
      .finally(() => clearTimeout(timeout));
    return () => { onApproved(null); clearTimeout(timeout); controller.abort("unmounted"); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [onApproved, request]);
  const preview = composed?.preview;
  function loaded(event: SyntheticEvent<HTMLImageElement>) {
    if (!(event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalHeight > 0)) { setFailure("UNAVAILABLE. The composed image did not decode."); return; }
    setDecoded(true);
    if (preview?.state === "ready" && view === "profile") onApproved(token);
  }
  const counters = decoded && !failure ? preview?.counters : undefined;
  const reading = (value: number | undefined, limit: number) => value === undefined ? "Unavailable" : `${value} of ${limit}`;
  const note = failure ?? (!decoded ? "Composing the image…"
    : preview?.state === "stale" ? "STALE SNAPSHOT. A slot shows old data, so copying is off."
      : preview?.state === "unverified" ? "A slot loaded without its renderer receipt, so copying is off."
        : preview?.state === "unavailable" ? "UNAVAILABLE. A slot has no evidence to show, so copying is off."
          : view === "profile" ? "Composed image loaded. These totals cover every slot."
            : "Still twin loaded. Return to Profile view to copy.");
  return (
    <div className="studio-preview-resource" data-composition-preview={decoded && !failure ? "loaded" : failure ? "failed" : "loading"}>
      <div className="card-preview-media" aria-busy={!decoded && !failure}>
        {!decoded && <div className="preview-media-placeholder" aria-hidden="true"><span>{failure ? "Preview unavailable" : "Preparing preview"}</span></div>}
        {composed && !failure && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={composed.objectUrl} alt={`CommitAtlas composition preview: ${request.draft.slots.map(slot => slot.scene).join(", ")}`}
            onLoad={loaded} onError={() => setFailure("UNAVAILABLE. The composed image did not decode.")} />
        )}
      </div>
      <div className="preview-readout">
        <p className="scene-preview-status" role="status">{note}</p>
        <dl className="scene-motion-counters" aria-label="Totals for the composed image">
          <div><dt>Bytes</dt><dd>{reading(counters?.bytes, SCENE_MOTION_BUDGET.bytes)}</dd></div>
          <div><dt>Animated elements</dt><dd>{reading(counters?.animatedElements, SCENE_MOTION_BUDGET.animatedElements)}</dd></div>
          <div><dt>Looping groups</dt><dd>{reading(counters?.loopingGroups, SCENE_MOTION_BUDGET.loopingGroups)}</dd></div>
        </dl>
      </div>
    </div>
  );
}
