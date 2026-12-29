import { escapeXml } from "./index.js";

/** Wrapped, width-bounded text shared by scenes that print supplied prose. */
export const SCENE_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
export const SCENE_SANS = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

export interface SceneTextStyle {
  readonly size: number;
  readonly lineHeight: number;
  readonly ink: string;
  readonly sans?: boolean;
  /** Drop rows past this count and end the last kept row with an ellipsis. */
  readonly maxRows?: number;
}
export interface SceneTextBlock {
  readonly svg: string;
  /** Baseline of the last row. */
  readonly bottom: number;
  readonly rows: number;
  readonly clipped: boolean;
}

export function sceneNumber(value: number): string {
  return String(Number(value.toFixed(3)));
}
/** Joins fields that may lack closing punctuation, so a spoken description never runs them together. */
export function sceneSentence(value: string): string {
  return /[.!?…。！？]$/u.test(value) ? value : `${value}.`;
}
/** A flag pair, or one character with its combining marks, skin tone and joined emoji: never split. */
const CLUSTER = /\p{Regional_Indicator}{2}|[^](?:[\p{M}\u{1F3FB}-\u{1F3FF}]|\u200D[^])*/gu;
function clusters(value: string): string[] {
  return value.match(CLUSTER) ?? [];
}
/** Explicit text lengths bound font substitution; non-Latin characters keep a wider advance. */
function advance(cluster: string, size: number, sans: boolean): number {
  const character = String.fromCodePoint(cluster.codePointAt(0)!);
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(character)) return size * 1.3;
  if (character.codePointAt(0)! > 0x024f) return size * 1.05;
  if (!sans) return size * 0.62;
  return size * (/\s/u.test(character) ? 0.33 : /[MW@]/u.test(character) ? 0.92 : /[A-Z]/u.test(character) ? 0.7 : /[il.,'!:;]/u.test(character) ? 0.32 : 0.6);
}
export function sceneTextWidth(value: string, size: number, sans = false): number {
  return clusters(value).reduce((sum, cluster) => sum + advance(cluster, size, sans), 0);
}
/** Keeps every character, including the space at a soft break, so joined rows equal the source. */
export function wrapSceneText(value: string, width: number, size: number, sans = false): string[] {
  const characters = clusters(value);
  const rows: string[] = [];
  for (let start = 0; start < characters.length;) {
    let end = start, used = 0;
    while (end < characters.length && used + advance(characters[end]!, size, sans) <= width) {
      used += advance(characters[end]!, size, sans);
      end += 1;
    }
    if (end === start) throw new Error("scene text column is too narrow");
    if (end < characters.length) {
      for (let boundary = end - 1; boundary > start + (end - start) / 2; boundary -= 1) {
        if (characters[boundary] === " ") { end = boundary + 1; break; }
      }
    }
    rows.push(characters.slice(start, end).join(""));
    start = end;
  }
  return rows;
}
function endWithEllipsis(row: string, width: number, size: number, sans: boolean): string {
  const characters = clusters(row.trimEnd());
  while (characters.length > 0 && sceneTextWidth(`${characters.join("")}…`, size, sans) > width) characters.pop();
  return `${characters.join("").trimEnd()}…`;
}
export function sceneTextBlock(value: string, x: number, y: number, width: number, style: SceneTextStyle): SceneTextBlock {
  const sans = style.sans ?? false;
  const all = wrapSceneText(value, width, style.size, sans);
  const limit = Math.max(1, style.maxRows ?? all.length);
  const clipped = all.length > limit;
  const rows = clipped ? [...all.slice(0, limit - 1), endWithEllipsis(all[limit - 1]!, width, style.size, sans)] : all;
  return {
    svg: `<text fill="${style.ink}" font-family="${sans ? SCENE_SANS : SCENE_MONO}" font-size="${style.size}">${rows.map((row, index) =>
      `<tspan x="${sceneNumber(x)}" y="${sceneNumber(y + index * style.lineHeight)}" textLength="${sceneNumber(sceneTextWidth(row, style.size, sans))}" lengthAdjust="spacingAndGlyphs">${escapeXml(row)}</tspan>`).join("")}</text>`,
    bottom: y + Math.max(0, rows.length - 1) * style.lineHeight,
    rows: rows.length,
    clipped,
  };
}
