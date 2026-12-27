import assert from "node:assert/strict";
import { test } from "node:test";
import { themes } from "@/packages/svg/src/index";
import { STUDIO_THEME_SWATCHES } from "./studio-theme-swatches";

test("the swatches are the four real card themes, colour for colour", () => {
  assert.deepEqual(STUDIO_THEME_SWATCHES.map((swatch) => swatch.id).sort(), Object.keys(themes).sort());
  for (const swatch of STUDIO_THEME_SWATCHES) {
    const real = themes[swatch.id];
    assert.deepEqual(
      { background: swatch.background, surface: swatch.surface, text: swatch.text, accent: swatch.accent, border: swatch.border },
      { background: real.background, surface: real.surface, text: real.text, accent: real.accent, border: real.border },
      swatch.id,
    );
  }
});
