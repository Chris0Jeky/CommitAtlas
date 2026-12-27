import {
  MAX_STORY_MOMENTS, STORY_BINS, STORY_RECORDING_KIND, STORY_RECORDING_VERSION, storyDate, STORY_NEAR_FIRST, storyDay,
  type StoryArea, type StoryMoment, type StoryRecording, type StoryRing,
} from "./story.js";
import {
  chooseVersions, formatStoryCount, humanDate, isRealDate, layOutAreas, plural, quoteSubject, REPO, settleMoments, SHA,
  storySlugOf, TARGET_RINGS, writeChapters, type DatedTag, type MomentCandidate,
} from "./story-parts.js";
import { parseStoryRecording } from "./story-recording.js";

/**
 * Builds a story recording from the little that GitHub's public API tells a visitor without an account.
 * Pure: no request, no clock.
 *
 * GitHub names no files in a list of commits, and one request per commit is out of reach. It does hand over
 * the whole file tree at any commit in one request, so the tree is read at the end of each step of time and
 * two neighbours are compared: that gives, exactly, the files that differ between the two days. What
 * happened in between and was undone again is not seen, and the recording says so.
 *
 * A short history has every commit listed. A long one is counted at the same dates instead, which GitHub also
 * answers exactly; then merge commits are among those counted.
 */
export interface SeenCommit {
  readonly sha: string;
  /** Committer date, UTC, `YYYY-MM-DD`. */
  readonly date: string;
  readonly subject: string;
}
export interface SnapshotBuildInput {
  readonly repo: string;
  readonly head: string;
  /** The day of the first commit. */
  readonly from: string;
  /** The day GitHub was asked, which is the last day recorded. */
  readonly asOf: string;
  readonly stepDays: number;
  readonly calls: number;
  readonly short: boolean;
  /** GitHub cuts the file list of every day after the last one compared short. */
  readonly cut?: boolean;
  readonly history:
    /** Every commit that is not a merge, and the day of every merge. */
    | { readonly every: true; readonly commits: readonly SeenCommit[]; readonly merges: readonly string[] }
    /** New commits in each step, merges among them, and a few commits looked up by their place in the count. */
    | { readonly every: false; /** Counted from older commits, so what was merged much later counts later. */ readonly byCommit?: boolean; /** Steps whose end was not counted; the counts beside it are shared out. */ readonly guessed?: readonly number[]; readonly counts: readonly number[]; /** `first` is the earliest that a commit about halfway leads to. */ readonly near?: boolean; readonly first: SeenCommit; readonly latest: SeenCommit; readonly numbered: readonly { readonly count: number; readonly commit: SeenCommit }[] };
  readonly tags: readonly DatedTag[];
  /** For each step after which the tree was read: the paths that differ from the tree before. In order of time. */
  readonly compared: readonly StoryComparison[];
  /** The first commit in a named area after the last day it was not there, by the area's label. */
  readonly arrivals?: ReadonlyMap<string, SeenCommit>;
}
export interface StoryComparison {
  readonly ring: number;
  readonly files: readonly string[];
  /** The steps this difference belongs to, `ring` the last of them, when the trees between were not read. */
  readonly over?: readonly number[];
}
export interface StoryArrival {
  readonly label: string;
  /** The last day on which the tree was read and the area was not in it. */
  readonly missing: string;
  /** The day on which the tree was read and the area was there. */
  readonly seen: string;
}

/** The longest step a recording may have. A history dated from 1970 gets more steps instead. */
const MAX_STEP_DAYS = 3_660;
const ringsIn = (from: string, asOf: string, stepDays: number) => Math.ceil((storyDay(asOf) - storyDay(from) + 1) / stepDays);

/**
 * The shortest step of time for which at most `most` trees have to be read. `line` is the main line of the
 * history, oldest first; a step in which its tree did not change needs no reading.
 */
export function planSnapshots(from: string, asOf: string, line: readonly { readonly date: string; readonly tree: string }[], most: number): {
  readonly stepDays: number; readonly trees: readonly { readonly ring: number; readonly tree: string }[];
} {
  const days = storyDay(asOf) - storyDay(from) + 1;
  for (let stepDays = Math.max(1, Math.ceil(days / TARGET_RINGS)); ; stepDays += 1) {
    const last = new Map<number, string>();
    let ring = 0;
    for (const { date, tree } of line) {
      // A clock that ran backwards does not move the line back in time.
      ring = Math.max(ring, Math.floor((storyDay(date) - storyDay(from)) / stepDays));
      last.set(ring, tree);
    }
    let before = "";
    const trees = [...last].filter(([, tree]) => { const changed = tree !== before; before = tree; return changed; }).map(([at, tree]) => ({ ring: at, tree }));
    if (trees.length <= Math.max(1, most) || stepDays >= Math.min(days, MAX_STEP_DAYS)) return { stepDays, trees };
  }
}

/** The step for a history that is only counted: `steps` equal ones, the last of them perhaps cut short. */
export function planCounts(from: string, asOf: string, steps: number): { readonly stepDays: number; readonly ends: readonly string[] } {
  const stepDays = Math.min(MAX_STEP_DAYS, Math.max(1, Math.ceil((storyDay(asOf) - storyDay(from) + 1) / steps)));
  const rings = ringsIn(from, asOf, stepDays);
  return { stepDays, ends: Array.from({ length: rings }, (_, ring) => endOf(from, asOf, stepDays, ring)) };
}
function endOf(from: string, asOf: string, stepDays: number, ring: number): string {
  return storyDate(Math.min(storyDay(asOf), storyDay(from) + (ring + 1) * stepDays - 1));
}

const dated = ({ from, asOf, stepDays, compared }: Pick<SnapshotBuildInput, "from" | "asOf" | "stepDays" | "compared">) =>
  compared.map(({ ring, files }, index) => ({ date: index === 0 ? from : endOf(from, asOf, stepDays, ring), files }));
/**
 * Shares out what differs between two dates over the steps between them, by the commits in each. Whole
 * files only, and every file once. The places where the rounding falls differ from one direction to the next.
 */
function spreadOver(touches: readonly number[], commits: readonly number[]): readonly number[][] {
  const total = commits.reduce((sum, value) => sum + value, 0);
  let sofar = 0;
  let before = touches.map(() => 0);
  return commits.map((value, at) => {
    sofar += value;
    const share = at === commits.length - 1 ? 1 : total > 0 ? sofar / total : 0;
    const reached = touches.map((count, bin) => (share === 1 ? count : Math.min(count, Math.floor(count * share + (bin * 0.618_034) % 1))));
    const now = share === 0 ? before : reached;
    const part = now.map((count, bin) => count - before[bin]!);
    before = now;
    return part;
  });
}
const lateFrom = (from: string, stepDays: number) => storyDate(storyDay(from) + stepDays);

/** The areas whose arrival is worth one more question, so that the moment can open its commit. */
export function findStoryArrivals(input: Pick<SnapshotBuildInput, "from" | "asOf" | "stepDays" | "compared">): readonly StoryArrival[] {
  const { from, asOf, stepDays, compared } = input;
  return layOutAreas(dated(input), lateFrom(from, stepDays)).late.filter(({ index }) => index > 0).map(({ area, index }) => ({
    label: area.label, missing: endOf(from, asOf, stepDays, compared[index - 1]!.ring), seen: endOf(from, asOf, stepDays, compared[index]!.ring),
  }));
}

export function buildSnapshotRecording(input: SnapshotBuildInput): StoryRecording {
  const { repo, head, from, asOf, stepDays, history, compared, calls } = input;
  if (!REPO.test(repo)) throw new Error("Expected a repository as owner/name");
  if (!SHA.test(head)) throw new Error("Expected the head as a full commit hash");
  if (!isRealDate(from) || !isRealDate(asOf) || asOf < from) throw new Error("Expected real first and last days");
  const fromDay = storyDay(from);
  const days = storyDay(asOf) - fromDay + 1;
  const ringCount = ringsIn(from, asOf, stepDays);
  const dayOf = (date: string) => storyDay(date) - fromDay;
  const known = history.every ? [...history.commits].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) : [history.first, history.latest];
  if (known.length === 0 || known.some((commit) => !SHA.test(commit.sha) || !isRealDate(commit.date) || commit.date < from || commit.date > asOf)) throw new Error("Expected each commit with a full hash and a day inside the recording");
  if (compared.length === 0 || compared.some(({ ring, over }, index) => ring >= ringCount || ring <= (compared[index - 1]?.ring ?? -1)
    || (over && (over.at(-1) !== ring || over.some((step, at) => step <= (over[at - 1] ?? compared[index - 1]?.ring ?? -1)))))) throw new Error("Expected the compared trees in order of time");

  // Rings ----------------------------------------------------------------------------------------
  const layout = layOutAreas(dated(input), lateFrom(from, stepDays));
  const arrivals = input.arrivals ?? new Map<string, SeenCommit>();
  const areas: readonly StoryArea[] = layout.areas.map((area) => ({ ...area, since: arrivals.get(area.label)?.date ?? area.since }));
  const dayCommits = new Uint32Array(days);
  const dayAny = new Uint8Array(days);
  const lastDayOf = Array.from({ length: ringCount }, (_, ring) => Math.min(days, (ring + 1) * stepDays) - 1);
  let counts: readonly number[];
  if (history.every) {
    const tally = new Array<number>(ringCount).fill(0);
    const busy = new Map<number, number>();
    for (const { date } of known) {
      const day = dayOf(date); const ring = Math.floor(day / stepDays);
      tally[ring]! += 1; dayCommits[day]! += 1; dayAny[day] = 1;
      busy.set(ring, Math.max(busy.get(ring) ?? 0, day));
    }
    for (const merge of history.merges) if (isRealDate(merge) && merge >= from && merge <= asOf) dayAny[dayOf(merge)] = 1;
    // What a step changed is told on its last working day, so that it falls in the chapter that did the work.
    for (const [ring, day] of busy) lastDayOf[ring] = day;
    counts = tally;
  } else {
    counts = history.counts;
    if (counts.length !== ringCount || counts.some((count) => !Number.isInteger(count) || count < 0)) throw new Error("Expected one count for each step");
    // Nothing is known inside a step, so a step with a commit in it is no silence.
    counts.forEach((count, ring) => {
      dayCommits[lastDayOf[ring]!] = count;
      if (count > 0) dayAny.fill(1, ring * stepDays, lastDayOf[ring]! + 1);
    });
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  const ringTouches = new Map<number, number[]>();
  const dayAreaTouches = new Uint32Array(days * areas.length);
  const comparedTouches = compared.map(({ files }) => {
    const touches = new Array<number>(STORY_BINS).fill(0);
    for (const file of files) touches[layout.fileBin.get(file)!]! += 1;
    return touches;
  });
  compared.forEach(({ ring, files, over = [ring] }, index) => {
    if (files.length === 0) return;
    spreadOver(comparedTouches[index]!, over.map((step) => counts[step]!)).forEach((touches, at) => {
      const step = over[at]!;
      if (touches.every((value) => value === 0)) return;
      ringTouches.set(step, touches);
      touches.forEach((value, bin) => { dayAreaTouches[lastDayOf[step]! * areas.length + layout.areaOfBin[bin]!]! += value; });
    });
  });
  const filesTo = input.cut && compared.at(-1)!.ring < ringCount - 1 ? endOf(from, asOf, stepDays, compared.at(-1)!.ring) : undefined;
  const rings: StoryRing[] = counts.map((commits, ring) => ({ commits, touches: ringTouches.get(ring) ?? [] }));

  // Silences ---------------------------------------------------------------------------------------
  const silences: { start: number; length: number; trailing: boolean }[] = [];
  for (let day = 0; day < days;) {
    if (dayAny[day]) { day += 1; continue; }
    let end = day;
    while (end < days && !dayAny[end]) end += 1;
    silences.push({ start: day, length: end - day, trailing: end === days });
    day = end;
  }

  // Moments ----------------------------------------------------------------------------------------
  const candidates: MomentCandidate[] = [];
  const commitUrl = (sha: string) => `https://github.com/${repo}/commit/${sha}`;
  const rangeUrl = (since: string, until: string) => `https://github.com/${repo}/commits/${head}?since=${since}&until=${until}`;
  const tell = (moment: Omit<StoryMoment, "date" | "url">, commit: SeenCommit) => {
    const quote = quoteSubject(commit.subject);
    candidates.push({ moment: { ...moment, date: commit.date, ...(quote ? { quote } : {}), url: commitUrl(commit.sha) }, sha: commit.sha });
  };
  tell({ id: "first", mark: "first", origin: "observed", title: !history.every && history.near ? STORY_NEAR_FIRST : "The first commit", bin: null }, known[0]!);

  for (const { tag, version } of chooseVersions(input.tags, repo, from, days)) {
    candidates.push({
      moment: {
        id: `release-${storySlugOf(tag.name)}`, date: tag.date, mark: "release", origin: "observed", title: `Version ${version}`,
        detail: `Git tag ${tag.name}.`, url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag.name)}`, bin: null,
      },
      ...(tag.sha ? { sha: tag.sha } : {}),
    });
  }

  for (const { area, index } of layout.late) {
    const commit = arrivals.get(area.label);
    if (!commit || index === 0) continue;
    const touches = comparedTouches[index]!;
    let bin = area.from;
    for (let at = area.from; at < area.to; at += 1) if (touches[at]! > touches[bin]!) bin = at;
    tell({
      id: `area-${storySlugOf(area.label)}`, mark: "area", origin: "derived", title: `${area.label} appears`, bin,
      detail: `${area.label} was not there on ${humanDate(endOf(from, asOf, stepDays, compared[index - 1]!.ring))}. This is the first commit after that day that changed a file in it.`,
    }, commit);
  }

  const merges = history.every ? "Merge commits are not counted, though the source lists them." : "Merge commits are counted.";
  const busiest = counts.reduce((best, value, index) => (value > counts[best]! ? index : best), 0);
  const guessed = history.every ? [] : history.guessed ?? [];
  // Counted by commit, a step also holds what was merged in it from long before, so it proves nothing.
  const swollen = guessed.includes(busiest) || guessed.includes(busiest - 1) || (!history.every && history.byCommit === true);
  if (ringCount > 1 && !swollen && counts[busiest]! >= 3 && counts[busiest]! >= 1.5 * (total / ringCount)) {
    const start = storyDate(fromDay + busiest * stepDays);
    const end = endOf(from, asOf, stepDays, busiest);
    candidates.push({ moment: {
      id: "busiest", mark: "busiest", origin: "derived", date: start, ...(end > start ? { until: end } : {}), bin: null,
      title: `The busiest ${stepDays === 1 ? "day" : `${stepDays} days`}: ${plural(counts[busiest]!, "commit")}`,
      detail: `Counted in steps of ${plural(stepDays, "day")}. ${merges}`, url: rangeUrl(start, end),
    } });
  }

  const quietFloor = Math.max(21, Math.ceil(days * 0.03));
  silences.filter((silence) => silence.length >= quietFloor).sort((a, b) => b.length - a.length || a.start - b.start).slice(0, 2)
    .sort((a, b) => a.start - b.start).forEach((silence, index) => {
      const start = storyDate(fromDay + silence.start);
      const end = storyDate(fromDay + silence.start + silence.length - 1);
      const length = plural(silence.length, "day");
      candidates.push({ moment: {
        id: `quiet-${index + 1}`, mark: "quiet", origin: "derived", date: start, until: end, bin: null, url: rangeUrl(start, end),
        title: silence.trailing && history.every ? `No commits since ${humanDate(storyDate(fromDay + silence.start - 1))}` : `No commits for ${length}`,
        detail: history.every ? `${length} with no commit, merge commits included${silence.trailing ? ", up to the last day recorded" : ""}.`
          : "GitHub counts as many commits at the end of these days as at the start. The silence may be longer at both ends.",
      } });
      const resume = history.every && !silence.trailing ? known.find((commit) => dayOf(commit.date) === silence.start + silence.length) : undefined;
      if (resume) tell({ id: `return-${index + 1}`, mark: "return", origin: "derived", title: "Work resumes", detail: `The first commit after ${length} without one.`, bin: null }, resume);
    });

  const numbered = history.every
    ? [100, 1000, 10000, 50000].filter((count) => count <= known.length).slice(-2).map((count) => ({ count, commit: known[count - 1]! }))
    : history.numbered;
  for (const { count, commit } of numbered) {
    // GitHub counts in the order of the history, which can run against the dates.
    const by = commit.date < from || commit.date > asOf ? 0 : counts.slice(0, Math.floor(dayOf(commit.date) / stepDays) + 1).reduce((sum, value) => sum + value, 0);
    if (by < count) continue;
    tell({
      id: `count-${count}`, mark: "count", origin: "derived", title: `The ${formatStoryCount(count)}th commit`, bin: null,
      detail: history.every ? "Commits are counted by committer date. Merge commits are not counted." : "Counted in the order GitHub lists them, merge commits included.",
    }, commit);
  }
  tell({ id: "latest", mark: "latest", origin: "observed", title: "The latest commit recorded", bin: null }, known.at(-1)!);

  const settled = settleMoments(candidates);
  const recording: StoryRecording = {
    schemaVersion: STORY_RECORDING_VERSION, kind: STORY_RECORDING_KIND, repo, head,
    commits: total, merges: history.every ? history.merges.length : 0,
    span: { from, to: asOf }, stepDays, areas, rings,
    moments: settled.slice(0, MAX_STORY_MOMENTS),
    chapters: writeChapters({ from, days, stepDays, ringCount, commits: total, areas, silences, dayCommits, dayAreaTouches, placedDays: filesTo ? storyDay(filesTo) - fromDay + 1 : days, guessed, perChapter: 5 }),
    reading: { from: "github-api", on: asOf, calls, every: history.every, ...(guessed.length > 0 ? { counted: ringCount - guessed.length } : {}), compared: compared.length, short: input.short, ...(filesTo ? { filesTo } : {}) },
    limitations: [
      `Read from GitHub's public API on ${asOf}, up to ${head.slice(0, 7)}, in ${plural(calls, "request")}.`,
      history.every ? "Every commit was read: its date and its subject."
        : `Only partly read: the commits were not listed, and GitHub was asked how many there were at ${plural(ringCount, "date")}.`,
      ...(input.short ? ["Few questions were left in GitHub's hour, so the steps are coarser than they could be."] : []),
      `The files were compared at ${plural(compared.length, "date")}. A change that was undone between two of them is not seen, and a file changed many times between them counts once.${history.every ? "" : " Each time it is the newest commit on that date, which can stand on a branch that was merged later."}`,
      ...(compared.some(({ over }) => over && over.length > 1) ? ["Fewer file lists were read than there are steps. What differs from one of them to the next, or is in the first, is spread over the steps up to it, by their commits."] : []),
      ...(filesTo ? [`After ${humanDate(filesTo)} its file list is longer than GitHub hands over in one piece. Where later work fell is not known, so that land rises evenly on all sides, by its commits.`] : []),
      ...(!history.every && history.byCommit ? ["GitHub does not count a history this long by date from its end, so it was asked from older commits. Work merged much later counts later, the latest in the last step. Where it gave no count, or a smaller one than before, the next rise is shared between the steps."] : []),
      ...(!history.every && history.near ? ["GitHub did not go back to the first commit from the end, so it was looked for from a commit about halfway. An older history that was merged in after that one is not seen."] : []),
      history.every ? "Merge commits are not counted." : "Merge commits are counted, because GitHub's own count includes them.",
      "Dates are committer dates, so rebased or imported history can sit later than it was written. A commit dated after the last day is shown on it.",
      "File changes measure where work happened, not quality, effort or impact. A rename counts in both places.",
      history.every ? "At most the newest 100 tags were looked at." : "At most the newest 100 releases or tags were looked at, and up to 5 older major versions were asked for by name.",
      "No author, committer or email is kept.",
    ],
  };
  return parseStoryRecording(recording);
}
