"use client";

import { useState } from "react";

/**
 * Hands on a link. A phone opens its own share sheet; elsewhere the link is copied.
 * When the browser refuses both, the link is put in the address bar, where it can always be taken.
 */
export function StoryShare({ path, title, label = "Share this moment", button = false, onShare }: {
  path: string; title: string; label?: string;
  /** Drawn as a button of its own, not as a link in a line of small print. */
  button?: boolean; onShare?: () => void;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const share = async () => {
    onShare?.();
    const url = new URL(path, window.location.origin).href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ title, url }); return; } catch (error) {
        // Closing the sheet is an answer, not a failure.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Link copied");
    } catch {
      window.history.replaceState(window.history.state, "", path);
      setSaid("The link is in the address bar");
    }
  };
  return (
    <span className={button ? "story-send" : "isle-share"}>
      <button type="button" className={button ? "story-button" : undefined} onClick={() => { void share(); }}>{label}</button>
      <span role="status">{said}</span>
    </span>
  );
}
