"use client";

import { useState } from "react";

/**
 * Hands on the link to one moment. A phone opens its own share sheet; elsewhere the link is copied.
 * When the browser refuses both, the link is put in the address bar, where it can always be taken.
 */
export function StoryShare({ path, title, onShare }: { path: string; title: string; onShare: () => void }) {
  const [said, setSaid] = useState<string | null>(null);
  const share = async () => {
    onShare();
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
    <span className="isle-share">
      <button type="button" onClick={() => { void share(); }}>Share this moment</button>
      <span role="status">{said}</span>
    </span>
  );
}
