"use client";

import { useState } from "react";

/** Copies text, and says plainly when the browser refuses. The text stays selectable beside it. */
export function StoryCopy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid("Copied");
    } catch {
      setSaid("The browser refused. Select the text and copy it.");
    }
  };
  return (
    <p className="story-copy">
      <button type="button" onClick={() => { void copy(); }}>{label}</button>
      <span role="status">{said}</span>
    </p>
  );
}
