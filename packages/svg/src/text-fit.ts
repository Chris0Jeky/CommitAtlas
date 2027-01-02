/**
 * Cut supplied text by the room it takes, not by a count of characters.
 *
 * An SVG inside an `<img>` cannot measure text, so widths here are estimates on the wide side: for
 * ASCII never less than DejaVu Sans or Arial, for other scripts about their widest letters. A
 * narrower face leaves a little space; a counted limit instead ran wide names off the card and cut
 * narrow ones that fit.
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
const MAX_SOURCE_CHARACTERS = 120;
/**
 * One character as a reader sees it: a flag pair, an emoji with its joined parts and tags, or a
 * letter with its marks. A joiner binds only emoji, and at most six marks belong to one character:
 * whatever is left over counts as a character of its own, so nothing unlimited has no width.
 */
const MARKS = "[\\p{M}\\u{1F3FB}-\\u{1F3FF}\\u200C\\u200D]{0,6}";
const EMOJI = "\\p{Extended_Pictographic}[\\p{M}\\u{1F3FB}-\\u{1F3FF}\\u{E0020}-\\u{E007F}]{0,8}";
const CLUSTER = new RegExp(`\\p{Regional_Indicator}{2}|${EMOJI}(?:\\u200D${EMOJI}){0,4}|[^]${MARKS}`, "gu");

/** Marks, embeddings, overrides and isolates: one of these in a name can turn the text after it around. */
const DIRECTION_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

function plain(value: unknown): string {
  return String(value ?? "").replace(DIRECTION_CONTROLS, "").trim();
}

/** Keeps a right-to-left name from reordering the version or date printed beside it. */
export function isolated(value: string): string {
  return RIGHT_TO_LEFT.test(value) ? `\u2068${value}\u2069` : value;
}

export function textClusters(value: string): string[] {
  return value.match(CLUSTER) ?? [];
}

function advance(cluster: string, style: TextFitStyle): number {
  const base = String.fromCodePoint(cluster.normalize("NFD").codePointAt(0)!);
  const code = base.codePointAt(0)!;
  if (code >= 0x2066 && code <= 0x2069) return 0;
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(base) && code > 0xff) {
    // A face without the joined picture draws its parts side by side.
    return 1.3 * (cluster.match(/\p{Extended_Pictographic}/gu)?.length || 1);
  }
  if (code >= 0x1100 && !(code >= 0x1e00 && code < 0x2e80)) return 1.05;
  if (style.mono) return 0.62;
  const bold = (style.weight ?? 400) >= 600 ? 1 : 0.92;
  if (/[—…]/u.test(base)) return 1;
  if (/[ЖШЩЮ]/u.test(base)) return 1.25 * bold;
  if (/[жшщюмыфМФЫДЉЊљњω]/u.test(base)) return 1.12 * bold;
  if (code > 0x24f) return 0.95 * bold;
  if (/[\sijlI|.,:;'!/()[\]-]/u.test(base)) return 0.46 * bold;
  if (/[frt]/u.test(base)) return 0.5 * bold;
  if (/[J"*`]/u.test(base)) return 0.58 * bold;
  if (/[mwMW@%]/u.test(base)) return 1.12 * bold;
  if (/[#+=<>~^]/u.test(base)) return 0.92 * bold;
  if (/[A-Z&]/u.test(base)) return 0.88 * bold;
  return 0.72 * bold;
}

/** The painted width, estimated on the wide side. */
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
  const source = plain(value);
  const bounded = [...source].slice(0, MAX_SOURCE_CHARACTERS).join("");
  if (bounded.length === source.length && estimateTextWidth(source, style) <= width) return source;
  return `${prefix(textClusters(bounded), width - estimateTextWidth("…", style), style).trimEnd()}…`;
}

/**
 * A release tag. When `name@1.2.3` is too long the package name gives way, because the version is
 * what the reader came for.
 */
export function fitReleaseTag(value: unknown, width: number, style: TextFitStyle): string {
  const source = plain(value);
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

/**
 * `project tag` on one line, because a version alone does not say what was released. The version
 * comes first when room is short: the project keeps at least four letters' room beside a whole tag,
 * and a third of the line beside one that has to be cut anyway.
 */
export function fitRelease(project: string, tag: string, width: number, style: TextFitStyle): string {
  const name = plain(project), version = plain(tag);
  const named = version.toLowerCase().startsWith(name.toLowerCase()) && /^(?:$|[-_@./\s])/u.test(version.slice(name.length));
  if (!name || named) return isolated(fitReleaseTag(version, width, style));
  const room = width - estimateTextWidth(" ", style);
  const nameWidth = estimateTextWidth(name, style);
  const least = Math.min(nameWidth, estimateTextWidth("abc…", style));
  const fits = estimateTextWidth(version, style) <= room - least;
  const shown = fitReleaseTag(version, room - (fits ? least : Math.max(least, Math.min(nameWidth, room / 3))), style);
  return `${isolated(fitText(name, room - estimateTextWidth(shown, style), style))} ${isolated(shown)}`;
}

/** A name on one line when it fits, otherwise on two, broken after a `-`, `_`, `.`, `/` or space where it can be. */
export function fitNameLines(value: string, width: number, style: TextFitStyle): string[] {
  const source = plain(value);
  if (fitText(source, width, style) === source) return [source];
  const clusters = textClusters([...source].slice(0, MAX_SOURCE_CHARACTERS).join(""));
  const longest = textClusters(prefix(clusters, width, style)).length;
  let end = longest;
  while (end > 1 && !/[-_./\s]$/u.test(clusters[end - 1]!)) end -= 1;
  if (end <= 1) end = Math.max(1, longest);
  return [clusters.slice(0, end).join("").trimEnd(), fitText(source.slice(clusters.slice(0, end).join("").length), width, style)];
}

/** `49,600`: an exact count that can be read at a glance. */
export function groupedCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/gu, ",");
}

/** `1 WEEK`, `2 WEEKS`. */
export function countOf(value: number, noun: string): string {
  return `${groupedCount(value)} ${noun}${value === 1 ? "" : "S"}`;
}
