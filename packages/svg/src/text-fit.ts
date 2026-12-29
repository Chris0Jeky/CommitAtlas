/**
 * Cut supplied text by the room it takes, not by a count of characters.
 *
 * An SVG inside an `<img>` cannot measure text, so widths here are upper estimates: about the
 * widest system faces a reader is likely to have (DejaVu Sans, then Arial). A narrower face leaves
 * a little space; a counted limit instead ran wide names off the card and cut narrow ones that fit.
 */
export interface TextFitStyle {
  readonly size: number;
  readonly weight?: number;
  /** Monospaced face. */
  readonly mono?: boolean;
  /** Letter spacing as a share of the size. */
  readonly tracking?: number;
}

/** Bounds the bytes a caller can add; well past every GitHub name, repository and useful tag. */
const MAX_SOURCE_CHARACTERS = 160;
/** A flag pair, or one character with its combining marks, skin tone and joined emoji: never split. */
const CLUSTER = /\p{Regional_Indicator}{2}|[^](?:[\p{M}\u{1F3FB}-\u{1F3FF}]|\u200D[^])*/gu;

export function textClusters(value: string): string[] {
  return value.match(CLUSTER) ?? [];
}

function advance(cluster: string, style: TextFitStyle): number {
  const base = String.fromCodePoint(cluster.normalize("NFD").codePointAt(0)!);
  const code = base.codePointAt(0)!;
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(base) && code > 0xff) return 1.3;
  if (code >= 0x1100 && !(code >= 0x1e00 && code < 0x2e80)) return 1.05;
  if (style.mono) return 0.62;
  const bold = (style.weight ?? 400) >= 600 ? 1 : 0.92;
  if (code > 0x24f) return (base === "…" ? 1 : 0.95) * bold;
  if (/[\sijlI|.,:;'!/()[\]-]/u.test(base)) return 0.46 * bold;
  if (/[frt]/u.test(base)) return 0.5 * bold;
  if (/[J"*`]/u.test(base)) return 0.58 * bold;
  if (/[mwMW@%]/u.test(base)) return 1.12 * bold;
  if (/[#+=<>~^]/u.test(base)) return 0.92 * bold;
  if (/[A-Z&]/u.test(base)) return 0.88 * bold;
  return 0.72 * bold;
}

/** An upper estimate of the painted width. */
export function estimateTextWidth(value: string, style: TextFitStyle): number {
  return textClusters(value).reduce((sum, cluster) => sum + (advance(cluster, style) + (style.tracking ?? 0)) * style.size, 0);
}

function prefix(clusters: readonly string[], width: number, style: TextFitStyle): string {
  let used = 0;
  let end = 0;
  while (end < clusters.length) {
    used += (advance(clusters[end]!, style) + (style.tracking ?? 0)) * style.size;
    if (used > width) break;
    end += 1;
  }
  return clusters.slice(0, end).join("");
}

/** The whole text when it fits, otherwise its start and an ellipsis, cut between whole characters. */
export function fitText(value: unknown, width: number, style: TextFitStyle): string {
  const source = String(value ?? "").trim();
  const bounded = [...source].slice(0, MAX_SOURCE_CHARACTERS).join("");
  if (bounded.length === source.length && estimateTextWidth(source, style) <= width) return source;
  return `${prefix(textClusters(bounded), width - estimateTextWidth("…", style), style).trimEnd()}…`;
}

/**
 * A release tag. When `name@1.2.3` is too long the package name gives way, because the version is
 * what the reader came for.
 */
export function fitReleaseTag(value: unknown, width: number, style: TextFitStyle): string {
  const source = String(value ?? "").trim();
  const fitted = fitText(source, width, style);
  const at = source.lastIndexOf("@");
  if (fitted === source || at < 1) return fitted;
  // Marks take no width, so a version is bounded by its length as well as by its room.
  const version = `…${source.slice(at)}`;
  const room = width - estimateTextWidth(version, style);
  if (version.length <= 2 || version.length > MAX_SOURCE_CHARACTERS || room < 0) return fitted;
  const name = [...source.slice(0, at)].slice(0, MAX_SOURCE_CHARACTERS).join("");
  return `${prefix(textClusters(name), room, style)}${version}`;
}

/** The largest listed size at which the whole text fits, or the smallest one. */
export function fitTextSize(value: string, width: number, sizes: readonly number[], style: Omit<TextFitStyle, "size">): number {
  return sizes.find(size => estimateTextWidth(value, { ...style, size }) <= width) ?? sizes[sizes.length - 1]!;
}
