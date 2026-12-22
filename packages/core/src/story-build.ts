import {
  MAX_STORY_CHAPTERS, MAX_STORY_MOMENTS, MAX_STORY_RINGS, STORY_BINS, STORY_RECORDING_KIND, STORY_RECORDING_VERSION,
  storyDate, storyDay, type StoryArea, type StoryChapter, type StoryMark, type StoryMoment, type StoryOrigin,
  type StoryRecording, type StoryRing,
} from "./story.js";
import { parseStoryRecording } from "./story-recording.js";

/**
 * Builds a story recording from what a full Git clone says. Pure: no input or output, no clock.
 *
 * The rules (also written in docs/STORY_RECORDING.md) are deliberately plain: a step length, areas
 * of the file tree, moments chosen by a stated rule, chapters cut where the pace changes. Nothing
 * here reads or keeps an author, a committer or an email address.
 */

export interface RecordedCommit {
  /** Full commit hash. */
  readonly sha: string;
  /** Committer date, UTC, `YYYY-MM-DD`. */
  readonly date: string;
  readonly subject: string;
  /** Paths changed by this commit (renames appear as the old and the new path). */
  readonly files: readonly string[];
}
export interface RecordedTag {
  readonly name: string;
  /** The commit the tag points at. */
  readonly sha: string;
  /** Committer date of that commit, UTC. */
  readonly date: string;
}
export interface StoryBuildInput {
  /** `owner/name` on github.com. */
  readonly repo: string;
  /** Full hash of the commit the history ends at. */
  readonly head: string;
  /** Non-merge commits, oldest first as far as the caller knows; they are sorted by date here. */
  readonly commits: readonly RecordedCommit[];
  /** Committer dates (UTC) of merge commits. They are counted, and they end a silence, but they carry no files. */
  readonly merges: readonly string[];
  readonly tags: readonly RecordedTag[];
  /** The last day recorded. Silence after the last commit is recorded as empty steps. */
  readonly asOf: string;
}

const STEP_LENGTHS = [1, 2, 3, 7, 14, 28, 56, 91, 182, 365] as const;
const TARGET_RINGS = 92;
const REST = "everything else";
const TOP_LEVEL = "(top level)";
const SPLIT_SHARE = 0.4;
const MIN_AREA_SHARE = 0.008;
const MAX_NAMED_AREAS = 8;
const MIN_AREA_BINS = 3;
/** How much a change of place counts against a change of pace when the history is cut into chapters. */
const PLACE_WEIGHT = 2;
/** Points of share an area must gain over the chapter before for a chapter to be named after it. */
const MOVE_SHARE = 0.08;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/u;
const PRIORITY: readonly StoryMark[] = ["first", "release", "sweep", "return", "area", "count", "latest", "busiest", "quiet", "declared"];

export function formatStoryCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
}
const plural = (value: number, one: string, many = `${one}s`) => `${formatStoryCount(value)} ${value === 1 ? one : many}`;
const humanDate = (date: string) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
const monthYear = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const day = storyDay(value);
  return Number.isFinite(day) && storyDate(day) === value;
}

/** A string with no lone surrogate (in unicode mode a surrogate pair is one code point and does not match). */
const wellFormed = (text: string) => !/[\uD800-\uDFFF]/u.test(text);

/** A path label that may be shown: no control or format characters, no `@` (it could read as a mention), at most 80 characters. */
function showable(text: string): boolean {
  return text.length > 0 && text.length <= 80 && !text.includes("@") && wellFormed(text) && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text);
}

/** A commit subject as a quote, or undefined when it must not be quoted. */
export function quoteSubject(subject: string): string | undefined {
  const text = subject.trim();
  if (!text || text.includes("@") || !wellFormed(text) || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)) return undefined;
  if (text.length <= 200) return text;
  let end = 199;
  if (/[\uD800-\uDBFF]/u.test(text[end - 1]!)) end -= 1;
  const cut = text.slice(0, end);
  const space = cut.lastIndexOf(" ");
  const kept = (space >= 40 ? cut.slice(0, space) : cut).trimEnd().replace(/[,;:\-({[]+$/u, "").trimEnd();
  return `${kept}\u2026`;
}

interface VersionTag { readonly tag: RecordedTag; readonly version: string; readonly tier: 0 | 1 | 2; readonly day: number }
const VERSION = /^[vV]?((?:0|[1-9]\d{0,3})(?:([._])(?:0|[1-9]\d{0,3})(?:\2(?:0|[1-9]\d{0,3})){0,2})?)$/u;
/**
 * Whether a tag name looks like a release version (no pre-release suffix), and how weighty it is: 0 major, 1 minor, 2 patch.
 * It may start with the project's own name or the word release, and after that, or after a v, it may be spelt with underscores: `curl-8_10_0`.
 * Bare underscores are more often a date than a version.
 */
export function versionWeight(name: string, project = ""): { version: string; tier: 0 | 1 | 2 } | undefined {
  const lead = [project.toLowerCase(), "release"].find((word) => word !== "" && name.toLowerCase().startsWith(word) && /^[-_]/u.test(name.slice(word.length)));
  const match = VERSION.exec(lead ? name.slice(lead.length + 1) : name);
  if (!match || (match[2] === "_" && !lead && !/^v/iu.test(name))) return undefined;
  const version = match[1]!.replaceAll("_", ".");
  const parts = version.split(".").map(Number);
  if (parts.length === 1 && parts[0]! > 99) return undefined;
  const rest = parts.slice(1);
  if (parts[0] === 0 && parts[1] === 1 && rest.slice(1).every((part) => part === 0)) return { version, tier: 0 };
  if (parts[0]! >= 1 && rest.every((part) => part === 0)) return { version, tier: 0 };
  if (parts.length >= 2 && parts[1]! > 0 && parts.slice(2).every((part) => part === 0)) return { version, tier: 1 };
  return { version, tier: 2 };
}

/** Variance-minimising cut of `rows` into runs of at least `minLength`, each extra run costing `penalty`. Returns run starts. */
function segment(rows: readonly (readonly number[])[], minLength: number, penalty: number): number[] {
  const n = rows.length;
  if (n < minLength * 2) return [0];
  const width = rows[0]!.length;
  const sums = [new Array<number>(width).fill(0)];
  const squares = [0];
  for (const row of rows) {
    const before = sums.at(-1)!;
    sums.push(row.map((value, index) => before[index]! + value));
    squares.push(squares.at(-1)! + row.reduce((sum, value) => sum + value * value, 0));
  }
  const cost = (from: number, to: number) => {
    let explained = 0;
    for (let index = 0; index < width; index += 1) explained += (sums[to]![index]! - sums[from]![index]!) ** 2;
    return squares[to]! - squares[from]! - explained / (to - from);
  };
  const best = new Array<number>(n + 1).fill(Infinity);
  const back = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let end = minLength; end <= n; end += 1) {
    for (let start = 0; start <= end - minLength; start += 1) {
      if (!Number.isFinite(best[start]!)) continue;
      const total = best[start]! + cost(start, end) + penalty;
      if (total < best[end]!) { best[end] = total; back[end] = start; }
    }
  }
  const starts: number[] = [];
  for (let end = n; end > 0; end = back[end]!) starts.unshift(back[end]!);
  return starts;
}

function sqrtShares(weights: readonly number[], total: number, minimum: number): number[] {
  const free = total - minimum * weights.length;
  const roots = weights.map(Math.sqrt);
  const sum = roots.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map((_, index) => minimum + (index === 0 ? free : 0));
  const exact = roots.map((root) => (free * root) / sum);
  const widths = exact.map((value) => Math.floor(value));
  let left = free - widths.reduce((a, b) => a + b, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) { if (left <= 0) break; widths[index]! += 1; left -= 1; }
  return widths.map((width) => width + minimum);
}

export function buildStoryRecording(input: StoryBuildInput): StoryRecording {
  const { repo, head, asOf } = input;
  if (!REPO.test(repo)) throw new Error("Expected a repository as owner/name");
  if (!SHA.test(head)) throw new Error("Expected the head as a full commit hash");
  if (!isRealDate(asOf)) throw new Error("Expected the as-of day as a real YYYY-MM-DD date");
  if (input.commits.length === 0) throw new Error("A story recording needs at least one commit that is not a merge");
  input.commits.forEach((commit) => {
    if (!SHA.test(commit.sha) || !isRealDate(commit.date)) throw new Error("Expected each commit with a full hash and a real date");
  });
  const order = input.commits.map((commit, index) => index)
    .sort((a, b) => (input.commits[a]!.date < input.commits[b]!.date ? -1 : input.commits[a]!.date > input.commits[b]!.date ? 1 : a - b));
  const commits = order.map((index) => input.commits[index]!);
  const first = commits[0]!;
  const last = commits.at(-1)!;
  if (last.date > asOf) {
    const late = commits.filter((commit) => commit.date > asOf).length;
    throw new Error(`${late} commits are dated after ${asOf}, the last day of the recording; choose a later as-of day`);
  }
  if (input.merges.some((merge) => merge > asOf)) throw new Error(`A merge is dated after ${asOf}, the last day of the recording; choose a later as-of day`);
  const from = first.date;
  const fromDay = storyDay(from);
  const days = storyDay(asOf) - fromDay + 1;
  const stepDays = STEP_LENGTHS.find((length) => Math.ceil(days / length) <= TARGET_RINGS);
  if (!stepDays || Math.ceil(days / stepDays) > MAX_STORY_RINGS) throw new Error("The history is too long to record");
  const ringCount = Math.ceil(days / stepDays);
  const dayOf = (date: string) => storyDay(date) - fromDay;

  // Areas -------------------------------------------------------------------------------------
  const topOf = (file: string) => (file.includes("/") ? `${file.slice(0, file.indexOf("/"))}/` : TOP_LEVEL);
  const topTally = new Map<string, number>();
  let totalTouches = 0;
  for (const commit of commits) for (const file of commit.files) { topTally.set(topOf(file), (topTally.get(topOf(file)) ?? 0) + 1); totalTouches += 1; }
  const split = new Set([...topTally].filter(([key, value]) => key.endsWith("/") && value > totalTouches * SPLIT_SHARE).map(([key]) => key));
  const keyOf = (file: string) => {
    const key = topOf(file);
    if (!split.has(key)) return key;
    const rest = file.slice(key.length);
    return rest.includes("/") ? `${key}${rest.slice(0, rest.indexOf("/"))}/` : key;
  };
  const touchesByKey = new Map<string, number>();
  const firstByKey = new Map<string, number>();
  const filesByKey = new Map<string, Set<string>>();
  commits.forEach((commit, index) => {
    for (const file of commit.files) {
      const key = keyOf(file);
      touchesByKey.set(key, (touchesByKey.get(key) ?? 0) + 1);
      if (!firstByKey.has(key)) firstByKey.set(key, index);
      let set = filesByKey.get(key);
      if (!set) { set = new Set(); filesByKey.set(key, set); }
      set.add(file);
    }
  });
  const named = [...touchesByKey].filter(([key, value]) => showable(key) && value > totalTouches * MIN_AREA_SHARE)
    .sort((a, b) => b[1] - a[1]).slice(0, MAX_NAMED_AREAS).map(([key]) => key)
    .sort((a, b) => firstByKey.get(a)! - firstByKey.get(b)!);
  const isNamed = new Set(named);
  const labels = [...named];
  const hasRest = [...touchesByKey.keys()].some((key) => !isNamed.has(key));
  if (hasRest) labels.push(REST);
  if (labels.length === 0) labels.push(TOP_LEVEL);
  const restKeys = [...touchesByKey.keys()].filter((key) => !isNamed.has(key));
  const touchesOf = labels.map((label) => (label === REST ? restKeys.reduce((sum, key) => sum + touchesByKey.get(key)!, 0) : touchesByKey.get(label) ?? 0));
  const widths = sqrtShares(touchesOf, STORY_BINS, MIN_AREA_BINS);
  const firstIndexOf = (label: string) => (label === REST
    ? Math.min(...restKeys.map((key) => firstByKey.get(key)!)) : firstByKey.get(label) ?? 0);
  let cursor = 0;
  const areas: StoryArea[] = labels.map((label, index) => {
    const area = { label, from: cursor, to: cursor + widths[index]!, touches: touchesOf[index]!, since: commits[firstIndexOf(label)]!.date };
    cursor = area.to;
    return area;
  });
  const fileBin = new Map<string, number>();
  labels.forEach((label, index) => {
    const files = (label === REST ? restKeys.flatMap((key) => [...filesByKey.get(key)!]) : [...(filesByKey.get(label) ?? [])]).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const width = areas[index]!.to - areas[index]!.from;
    files.forEach((file, position) => fileBin.set(file, areas[index]!.from + Math.min(width - 1, Math.floor((position / files.length) * width))));
  });

  // Rings, days ---------------------------------------------------------------------------------
  const ringCommits = new Array<number>(ringCount).fill(0);
  const ringTouches: (number[] | undefined)[] = new Array<number[] | undefined>(ringCount).fill(undefined);
  const dayCommits = new Uint32Array(days);
  const dayAny = new Uint8Array(days);
  const dayAreaTouches = new Uint32Array(days * areas.length);
  const areaOfBin = new Array<number>(STORY_BINS).fill(0);
  areas.forEach((area, index) => { for (let bin = area.from; bin < area.to; bin += 1) areaOfBin[bin] = index; });
  const binsOf = (commit: RecordedCommit) => commit.files.map((file) => fileBin.get(file)!);
  for (const commit of commits) {
    const day = dayOf(commit.date);
    const ring = Math.floor(day / stepDays);
    ringCommits[ring]! += 1;
    dayCommits[day]! += 1;
    dayAny[day] = 1;
    for (const file of commit.files) {
      const bin = fileBin.get(file)!;
      const touches = (ringTouches[ring] ??= new Array<number>(STORY_BINS).fill(0));
      touches[bin]! += 1;
      dayAreaTouches[day * areas.length + areaOfBin[bin]!]! += 1;
    }
  }
  for (const merge of input.merges) {
    if (!isRealDate(merge)) throw new Error("Expected each merge date to be a real date");
    const day = dayOf(merge);
    if (day >= 0 && day < days) dayAny[day] = 1;
  }
  const rings: StoryRing[] = ringCommits.map((count, index) => ({ commits: count, touches: ringTouches[index] ?? [] }));

  // Silences -------------------------------------------------------------------------------------
  const silences: { start: number; length: number; trailing: boolean }[] = [];
  for (let day = 0; day < days;) {
    if (dayAny[day]) { day += 1; continue; }
    let end = day;
    while (end < days && !dayAny[end]) end += 1;
    silences.push({ start: day, length: end - day, trailing: end === days });
    day = end;
  }
  const quietFloor = Math.max(21, Math.ceil(days * 0.03));
  const quietPick = silences.filter((silence) => silence.length >= quietFloor)
    .sort((a, b) => b.length - a.length || a.start - b.start).slice(0, 2).sort((a, b) => a.start - b.start);

  // Moments --------------------------------------------------------------------------------------
  interface Candidate { moment: StoryMoment; sha?: string }
  const candidates: Candidate[] = [];
  const commitUrl = (sha: string) => `https://github.com/${repo}/commit/${sha}`;
  const rangeUrl = (since: string, until: string) => `https://github.com/${repo}/commits/${head}?since=${since}&until=${until}`;
  const strongestBin = (commit: RecordedCommit, within?: StoryArea) => {
    const tally = new Map<number, number>();
    for (const bin of binsOf(commit)) if (!within || (bin >= within.from && bin < within.to)) tally.set(bin, (tally.get(bin) ?? 0) + 1);
    let best: number | null = null;
    let most = 0;
    for (const [bin, value] of [...tally].sort((a, b) => a[0] - b[0])) if (value > most) { best = bin; most = value; }
    return best;
  };
  const add = (id: string, mark: StoryMark, origin: StoryOrigin, commit: RecordedCommit | undefined, fields: {
    date?: string; until?: string; title: string; detail?: string; url?: string; bin?: number | null; sha?: string;
  }) => {
    const quote = commit ? quoteSubject(commit.subject) : undefined;
    const moment: StoryMoment = {
      id, date: fields.date ?? commit!.date, ...(fields.until ? { until: fields.until } : {}), mark, origin, title: fields.title,
      ...(quote ? { quote } : {}), ...(fields.detail ? { detail: fields.detail } : {}),
      url: fields.url ?? commitUrl(commit!.sha), bin: fields.bin === undefined ? (commit ? strongestBin(commit) : null) : fields.bin,
    };
    candidates.push({ moment, ...(fields.sha ?? commit?.sha ? { sha: fields.sha ?? commit!.sha } : {}) });
  };

  add("first", "first", "observed", first, { title: "The first commit" });

  const span = days;
  const versions: VersionTag[] = [];
  for (const tag of input.tags) {
    const weight = versionWeight(tag.name, repo.split("/")[1]);
    if (!weight || !SHA.test(tag.sha) || !isRealDate(tag.date)) continue;
    const day = dayOf(tag.date);
    if (day < 0 || day >= days) continue;
    versions.push({ tag, version: weight.version, tier: weight.tier, day });
  }
  const chosenTags: VersionTag[] = [];
  const available = (tier: number) => versions.filter((entry) => entry.tier === tier);
  const gap = Math.max(1, Math.ceil(span * 0.02));
  const tiers = available(0).length + available(1).length > 0 ? [0, 1] : [2];
  for (const tier of tiers) {
    for (;;) {
      if (chosenTags.length >= 8) break;
      let pick: VersionTag | undefined;
      let reach = -1;
      for (const entry of available(tier)) {
        if (chosenTags.includes(entry) || chosenTags.some((other) => Math.abs(other.day - entry.day) < gap)) continue;
        const near = Math.min(entry.day + 1, span - entry.day, ...chosenTags.map((other) => Math.abs(other.day - entry.day)));
        if (near > reach) { pick = entry; reach = near; }
      }
      if (!pick) break;
      chosenTags.push(pick);
    }
  }
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 40);
  for (const entry of chosenTags.sort((a, b) => a.day - b.day || (a.tag.name < b.tag.name ? -1 : 1))) {
    add(`release-${slug(entry.tag.name)}`, "release", "observed", undefined, {
      date: entry.tag.date, title: `Version ${entry.version}`, detail: `Git tag ${entry.tag.name}.`,
      url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(entry.tag.name)}`, bin: null, sha: entry.tag.sha,
    });
  }

  // The first commit in a named area that did not exist in the first step. A split folder's own area
  // holds only the files directly inside it, so it is left out when a subfolder came first.
  const firstUnder = (label: string) => Math.min(...[...firstByKey].filter(([key]) => key.startsWith(label)).map(([, index]) => index));
  const lateAreas = areas.map((area, index) => ({ area, index })).filter(({ area }) => area.label !== REST && area.label !== TOP_LEVEL && firstUnder(area.label) === firstIndexOf(area.label)
    && dayOf(area.since) >= stepDays).sort((a, b) => b.area.touches - a.area.touches || a.index - b.index).slice(0, 4);
  for (const { area } of lateAreas) {
    const commit = commits[firstIndexOf(area.label)]!;
    add(`area-${slug(area.label)}`, "area", "derived", commit, {
      title: `${area.label} appears`, detail: `The first commit that changed a file in ${area.label}`, bin: strongestBin(commit, area),
    });
  }

  const sweepFloor = Math.ceil(days * 0.02);
  let sweep: RecordedCommit | undefined;
  for (const commit of commits) {
    if (dayOf(commit.date) < sweepFloor || commit.files.length < 30) continue;
    if (!sweep || commit.files.length > sweep.files.length) sweep = commit;
  }
  const meanFiles = totalTouches / commits.length;
  if (sweep && sweep.files.length >= meanFiles * 10) {
    add("sweep", "sweep", "observed", sweep, {
      title: `One commit changes ${formatStoryCount(sweep.files.length)} files`, detail: "Counted as changed paths: a renamed file counts twice, as its old and its new path.",
    });
  }

  const busiestRing = ringCommits.reduce((best, value, index) => (value > ringCommits[best]! ? index : best), 0);
  if (ringCount > 1 && ringCommits[busiestRing]! >= 3 && ringCommits[busiestRing]! >= 1.5 * (commits.length / ringCount)) {
    const start = storyDate(fromDay + busiestRing * stepDays);
    const end = storyDate(Math.min(fromDay + (busiestRing + 1) * stepDays - 1, fromDay + days - 1));
    add("busiest", "busiest", "derived", undefined, {
      date: start, ...(end > start ? { until: end } : {}), bin: null,
      title: `The busiest ${stepDays === 1 ? "day" : `${stepDays} days`}: ${plural(ringCommits[busiestRing]!, "commit")}`,
      detail: `Counted in steps of ${plural(stepDays, "day")}. Merge commits are not counted, though the source lists them.`, url: rangeUrl(start, end),
    });
  }

  quietPick.forEach((silence, index) => {
    const start = storyDate(fromDay + silence.start);
    const end = storyDate(fromDay + silence.start + silence.length - 1);
    const title = silence.trailing ? `No commits since ${humanDate(storyDate(fromDay + silence.start - 1))}` : `No commits for ${plural(silence.length, "day")}`;
    add(`quiet-${index + 1}`, "quiet", "derived", undefined, {
      date: start, until: end, title, bin: null, url: rangeUrl(start, end),
      detail: `${plural(silence.length, "day")} with no commit, merge commits included${silence.trailing ? ", up to the last day recorded" : ""}.`,
    });
    if (!silence.trailing) {
      const resume = commits.find((commit) => dayOf(commit.date) === silence.start + silence.length);
      if (resume) {
        add(`return-${index + 1}`, "return", "derived", resume, {
          title: "Work resumes", detail: `The first commit after ${plural(silence.length, "day")} without one.`,
        });
      }
    }
  });

  const milestones = [100, 1000, 10000, 50000].filter((count) => count <= commits.length).slice(-2);
  for (const count of milestones) {
    add(`count-${count}`, "count", "derived", commits[count - 1]!, {
      title: `The ${formatStoryCount(count)}th commit`, detail: "Commits are counted by committer date. Merge commits are not counted.",
    });
  }

  add("latest", "latest", "observed", last, { title: "The latest commit recorded" });

  // One moment per commit: keep the most telling.
  const rank = (mark: StoryMark) => PRIORITY.indexOf(mark);
  const byCommit = new Map<string, Candidate>();
  const kept: Candidate[] = [];
  for (const candidate of candidates) {
    const sha = candidate.sha;
    if (!sha) { kept.push(candidate); continue; }
    const held = byCommit.get(sha);
    if (!held) { byCommit.set(sha, candidate); kept.push(candidate); continue; }
    if (rank(candidate.moment.mark) < rank(held.moment.mark)) {
      kept[kept.indexOf(held)] = candidate;
      byCommit.set(sha, candidate);
    }
  }
  const usedIds = new Set<string>();
  const moments = kept.map((candidate) => candidate.moment).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
    : rank(a.mark) - rank(b.mark) || (a.id < b.id ? -1 : 1))).map((moment) => {
    let id = moment.id;
    for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${moment.id.slice(0, 56)}-${suffix}`;
    usedIds.add(id);
    return id === moment.id ? moment : { ...moment, id };
  }).slice(0, MAX_STORY_MOMENTS);

  // Chapters --------------------------------------------------------------------------------------
  const bigSilences = silences.filter((silence) => silence.length > days * 0.12)
    .sort((a, b) => b.length - a.length || a.start - b.start).slice(0, 3).sort((a, b) => a.start - b.start);
  const parts: { start: number; end: number; quiet: boolean }[] = [];
  let at = 0;
  for (const silence of bigSilences) {
    if (silence.start > at) parts.push({ start: at, end: silence.start - 1, quiet: false });
    parts.push({ start: silence.start, end: silence.start + silence.length - 1, quiet: true });
    at = silence.start + silence.length;
  }
  if (at < days) parts.push({ start: at, end: days - 1, quiet: false });
  const minLength = Math.max(1, Math.ceil(ringCount * 0.06));
  // Each step is described by its pace and by where in the tree its changes fell. A chapter ends where
  // either of them changes, so a project that never slows down still has chapters.
  const perPart = parts.map((part) => {
    const values: number[][] = [];
    if (part.quiet) return { part, values };
    let shares = new Array<number>(areas.length).fill(1 / areas.length);
    for (let day = part.start; day <= part.end; day += stepDays) {
      let sum = 0;
      const touched = new Array<number>(areas.length).fill(0);
      for (let inner = day; inner <= Math.min(part.end, day + stepDays - 1); inner += 1) {
        sum += dayCommits[inner]!;
        for (let area = 0; area < areas.length; area += 1) touched[area]! += dayAreaTouches[inner * areas.length + area]!;
      }
      const total = touched.reduce((all, value) => all + value, 0);
      if (total > 0) shares = touched.map((value) => value / total);
      values.push([Math.log(1 + sum), ...shares.map((share) => share * PLACE_WEIGHT)]);
    }
    return { part, values };
  });
  const cutAt = (penalty: number) => perPart.flatMap(({ part, values }) => {
    if (part.quiet) return [part];
    const starts = segment(values, minLength, penalty);
    return starts.map((start, index) => ({
      start: part.start + start * stepDays,
      end: index + 1 < starts.length ? part.start + starts[index + 1]! * stepDays - 1 : part.end,
      quiet: false,
    }));
  });
  const allValues = perPart.flatMap((entry) => entry.values);
  const mean = (allValues[0] ?? []).map((_, index) => allValues.reduce((sum, row) => sum + row[index]!, 0) / allValues.length);
  const spread = allValues.reduce((sum, row) => sum + row.reduce((all, value, index) => all + (value - mean[index]!) ** 2, 0), 0);
  const wanted = Math.min(5, Math.round(ringCount / 16));
  let penalty = Math.max(1, 0.04 * spread);
  let cuts = cutAt(penalty);
  for (let attempt = 0; attempt < 16 && cuts.length < wanted; attempt += 1) { penalty *= 0.8; cuts = cutAt(penalty); }
  for (let attempt = 0; attempt < 40 && cuts.length > MAX_STORY_CHAPTERS; attempt += 1) { penalty *= 1.25; cuts = cutAt(penalty); }
  const meanPace = commits.length / days;
  const counters = new Map<string, number>();
  const VOCABULARY: Record<string, readonly string[]> = {
    quiet: ["The long quiet", "A second long quiet", "A third long quiet"],
    first: ["Landfall"],
    back: ["The return", "A second return", "A third return"],
    present: ["The present shore"],
    surge: ["The surge", "A second surge", "A third surge", "A fourth surge", "A fifth surge"],
    slack: ["Slack water", "More slack water", "Yet more slack water", "Slack water again", "Slack water, once more"],
    steady: ["Steady ground", "More steady ground", "Yet more steady ground", "Still steady ground", "Steady ground, once more"],
  };
  let before: readonly number[] | null = null;
  const chapters: StoryChapter[] = cuts.map((cut, index) => {
    const length = cut.end - cut.start + 1;
    let count = 0;
    const touches = new Array<number>(areas.length).fill(0);
    for (let day = cut.start; day <= cut.end; day += 1) {
      count += dayCommits[day]!;
      for (let area = 0; area < areas.length; area += 1) touches[area]! += dayAreaTouches[day * areas.length + area]!;
    }
    const pace = count / length;
    let kind: string;
    if (cut.quiet || (count > 0 && pace <= meanPace * 0.05 && length > 21) || count === 0) kind = "quiet";
    else if (index === 0) kind = "first";
    else if (cuts[index - 1]!.quiet) kind = "back";
    else if (index === cuts.length - 1) kind = "present";
    else if (pace >= meanPace * 1.8) kind = "surge";
    else if (pace <= meanPace * 0.35) kind = "slack";
    else kind = "steady";
    const total = touches.reduce((sum, value) => sum + value, 0);
    const shares = total > 0 ? touches.map((value) => value / total) : null;
    const placeOf = (area: number) => (areas[area]!.label === TOP_LEVEL ? "the top level" : areas[area]!.label);
    let moved: { area: number; from: number; to: number } | null = null;
    if (kind === "steady" && shares && before) {
      const old = before;
      const area = shares.reduce((most, value, index) => (areas[index]!.label !== REST && value - old[index]! > shares[most]! - old[most]! ? index : most), 0);
      if (areas[area]!.label !== REST && shares[area]! - old[area]! >= MOVE_SHARE && placeOf(area).length <= 40) moved = { area, from: old[area]!, to: shares[area]! };
    }
    if (shares) before = shares;
    let title: string | null = null;
    if (moved) {
      const place = placeOf(moved.area);
      const used = counters.get(`to ${place}`) ?? 0;
      counters.set(`to ${place}`, used + 1);
      const lead = ["Work", "More work", "Yet more work", "Still more work", "Even more work"][used];
      // A long name does not always leave room to say that this is another move.
      if (lead && `${lead} moves to ${place}`.length <= 60) title = `${lead} moves to ${place}`;
    }
    if (title === null) {
      const used = counters.get(kind) ?? 0;
      counters.set(kind, used + 1);
      const names = VOCABULARY[kind]!;
      title = names[Math.min(used, names.length - 1)]!;
    }
    const fromDate = storyDate(fromDay + cut.start);
    const toDate = storyDate(fromDay + cut.end);
    const a = monthYear(fromDate);
    const b = monthYear(toDate);
    const when = a === b ? a : `${a} to ${b}`;
    let line: string;
    if (count === 0) line = `${when}. No commits for ${plural(length, "day")}.`;
    else {
      line = `${when}. ${plural(count, "commit")}`;
      const top = touches.reduce((best, value, area) => (value > touches[best]! ? area : best), 0);
      const percent = (share: number) => Math.round(share * 100);
      if (moved) line += `. ${areas[moved.area]!.label === TOP_LEVEL ? "The top level" : areas[moved.area]!.label} takes ${percent(moved.to)}% of the change, up from ${percent(moved.from)}%.`;
      else if (total > 0 && areas[top]!.label !== REST) {
        const place = areas[top]!.label === TOP_LEVEL ? "the top level of the repository" : areas[top]!.label;
        line += touches[top]! * 2 > total ? `, most of the change in ${place}.` : `, the largest share of change in ${place} (${Math.round((touches[top]! / total) * 100)}%).`;
      } else line += ".";
    }
    return { from: fromDate, to: toDate, title, line, commits: count };
  });

  const recording: StoryRecording = {
    schemaVersion: STORY_RECORDING_VERSION,
    kind: STORY_RECORDING_KIND,
    repo, head,
    commits: commits.length,
    merges: input.merges.length,
    span: { from, to: asOf },
    stepDays,
    areas, rings, moments, chapters,
    limitations: [
      `Read from Git history up to ${head.slice(0, 7)} on ${asOf}.`,
      "Merge commits are not counted.",
      "Dates are committer dates, so rebased or imported history can sit later than it was written.",
      "File changes measure where work happened, not quality, effort or impact.",
      "A rename counts as a change in both places.",
      "No author, committer or email is read or kept.",
    ],
  };
  return parseStoryRecording(recording);
}

/** The recording as JSON with one ring, area, moment and chapter per line, so a diff of two recordings reads. */
export function stringifyStoryRecording(recording: StoryRecording): string {
  const lines = (items: readonly unknown[]) => `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(",\n")}\n  ]`;
  const fields: string[] = [];
  for (const [key, value] of Object.entries(recording)) {
    const list = ["areas", "rings", "moments", "chapters", "limitations"].includes(key);
    fields.push(`  ${JSON.stringify(key)}: ${list ? lines(value as unknown[]) : JSON.stringify(value)}`);
  }
  return `{\n${fields.join(",\n")}\n}\n`;
}
