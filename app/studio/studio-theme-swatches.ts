/**
 * The four card themes as the swatches the first screen draws.
 *
 * The colours are the real `themes` from `packages/svg`, repeated here because the Studio must not
 * import the renderer into the browser bundle. `studio-theme-swatches.test.ts` compares every value
 * with the renderer, so a redrawn theme fails there instead of drifting on screen.
 */
export const STUDIO_THEME_SWATCHES = [
  { id: "ember", label: "Ember", background: "#121310", surface: "#191a15", text: "#edf0e2", accent: "#ff7a45", border: "#2a2c24" },
  { id: "aurora", label: "Aurora", background: "#09131f", surface: "#0e1b2b", text: "#f6fbff", accent: "#58e6be", border: "#1d3348" },
  { id: "midnight", label: "Midnight", background: "#05070d", surface: "#0d1017", text: "#f8fafc", accent: "#b89bff", border: "#1e2434" },
  { id: "paper", label: "Paper", background: "#dfe4c9", surface: "#e8ecd6", text: "#23261c", accent: "#9c3d0d", border: "#c2c9a8" },
] as const;

export type StudioThemeId = (typeof STUDIO_THEME_SWATCHES)[number]["id"];
