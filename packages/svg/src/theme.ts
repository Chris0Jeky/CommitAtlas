/**
 * The card themes and the escaping rule, on their own so that a renderer meant for the browser can
 * use them without the rest of the package (its scene seeds need Node's crypto).
 */
export type ThemeName = "aurora" | "midnight" | "paper" | "ember";

export interface SvgTheme {
  readonly background: string;
  readonly surface: string;
  readonly text: string;
  readonly muted: string;
  readonly accent: string;
  readonly positive: string;
  readonly warning: string;
  readonly negative: string;
  readonly border: string;
  /** Chassis chrome: mono labels, section numerals, rules. */
  readonly chrome: string;
  /**
   * The legacy scene density ramp: one hue at four ascending steps.
   * Atlas/Activity use the separate absolute daily count bands in density.ts.
   *
   * Never four different hues. Hue carries no order — nothing about orange, green and yellow
   * says "more" — and the previous ramp additionally borrowed `accent`, `positive` and `warning`,
   * which are the same three colours the contribution mix prints beside it, so a square's colour
   * named a category it did not mean. `svg.test.mjs` asserts monotonic luminance and a ≥1.25×
   * separation at every step, in both directions, so the scale survives greyscale.
   */
  readonly density: readonly [string, string, string, string];
  /**
   * A day with nothing observed. Neutral, and deliberately not a faint tint of the ramp: a pale
   * ember square reads as a little activity, and a day with none had none.
   */
  readonly socket: string;
  /**
   * The single ink every contribution-mix bar is drawn in.
   *
   * The bar's LENGTH is the variable, so its colour is free to stay constant — which is what
   * stops the mix competing with the density grid for the reader's colour vocabulary.
   */
  readonly mixInk: string;
  /** Unfilled bar track. */
  readonly track: string;
  /** Scenes pick from these by a hash, so their number is part of every scene's picture. */
  readonly languagePalette: readonly string[];
  /** The sixth to eighth language of the Languages card, so no two of its rows share a colour. */
  readonly languageExtras: readonly string[];
  /** Which colour scheme this theme is for, and its partner in the other one. */
  readonly scheme: "dark" | "light";
  readonly pair: ThemeName;
}

/**
 * The four card themes, drawn in the Fieldline chassis vocabulary.
 *
 * Every theme is a dark/light PAIR with another: `paper` is the light partner for all three dark
 * themes, and `ember` is the dark partner for `paper`. `buildStudioMarkdown` uses that pairing to
 * emit a `<picture>` block, so a README serves whichever card matches the reader's colour scheme
 * instead of pinning one and being wrong for half the audience.
 */
export const themes: Readonly<Record<ThemeName, SvgTheme>> = {
  aurora: {
    background: "#09131f", surface: "#0e1b2b", text: "#f6fbff", muted: "#a9c1d5",
    accent: "#58e6be", positive: "#79f2c0", warning: "#ffd166", negative: "#ff7b9c",
    border: "#1d3348", chrome: "#8fd8d2",
    density: ["#123f3a", "#1a6b60", "#2f9e8c", "#58e6be"], socket: "#101e2c",
    mixInk: "#6cc6ff", track: "#16283a",
    languagePalette: ["#58e6be", "#6cc6ff", "#c4a7ff", "#ffd166", "#ff9f68"],
    languageExtras: ["#ff8fb8", "#b9e06a", "#a9b8c9"],
    scheme: "dark", pair: "paper",
  },
  midnight: {
    background: "#05070d", surface: "#0d1017", text: "#f8fafc", muted: "#b5c1d5",
    accent: "#b89bff", positive: "#6ee7b7", warning: "#fbbf24", negative: "#fb7185",
    border: "#1e2434", chrome: "#d9caff",
    density: ["#2b1f52", "#4a3585", "#7a5cc4", "#b89bff"], socket: "#101420",
    mixInk: "#8da4ff", track: "#161b28",
    languagePalette: ["#b89bff", "#8da4ff", "#6ee7b7", "#fbbf24", "#fb7185"],
    languageExtras: ["#5fd4f4", "#d3e27a", "#aab4c5"],
    scheme: "dark", pair: "paper",
  },
  paper: {
    // Limestone, not white. A card on a pale ground still needs to read as a card, and the
    // chassis has one light ground rather than a bleached version of a dark one.
    background: "#dfe4c9", surface: "#e8ecd6", text: "#23261c", muted: "#5b6150",
    accent: "#9c3d0d", positive: "#186b3c", warning: "#6b4f08", negative: "#8f1c1c",
    border: "#c2c9a8", chrome: "#55651a",
    // The ramp inverts with the ground: on a pale card more activity is DARKER, not brighter.
    density: ["#f0a878", "#dd7440", "#b84f1e", "#82300a"], socket: "#c9cfb2",
    mixInk: "#0f5f50", track: "#cdd3b6",
    languagePalette: ["#9c3d0d", "#0f5f50", "#4d3494", "#6b4f08", "#8f1c1c"],
    languageExtras: ["#1f5a94", "#8a2a78", "#3a3d33"],
    scheme: "light", pair: "ember",
  },
  ember: {
    background: "#121310", surface: "#191a15", text: "#edf0e2", muted: "#9aa08c",
    accent: "#ff7a45", positive: "#75d69b", warning: "#ffd166", negative: "#ff7b7b",
    border: "#2a2c24", chrome: "#d9ff4a",
    density: ["#5c2a17", "#97431f", "#d05e2f", "#ff7a45"], socket: "#1c1f19",
    mixInk: "#58e6be", track: "#23261e",
    languagePalette: ["#ff7a45", "#ffd166", "#75d69b", "#58e6be", "#b89bff"],
    languageExtras: ["#6db8ff", "#ff8fc0", "#b3b7a4"],
    scheme: "dark", pair: "paper",
  },
};

/** Escape text and attribute values before they enter an SVG document. */
export function escapeXml(value: unknown): string {
  const xmlSafe = [...String(value ?? "")].map((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    const allowed = codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d ||
      (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
      (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
      (codePoint >= 0x10000 && codePoint <= 0x10ffff);
    return allowed ? character : "�";
  }).join("");
  return xmlSafe
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
