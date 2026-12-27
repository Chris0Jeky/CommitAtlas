import {
  MAX_STORY_RINGS, STORY_BINS, STORY_RECORDING_KIND, STORY_RECORDING_VERSION,
  storyDate, storyDay, type StoryArea, type StoryMark, type StoryMoment, type StoryOrigin,
  type StoryRecording, type StoryRing,
} from "./story.js";
import {
  chooseVersions, formatStoryCount, humanDate, isRealDate, layOutAreas, plural, quoteSubject, REPO, settleMoments, SHA,
  storySlugOf, TARGET_RINGS, writeChapters, type MomentCandidate,
} from "./story-parts.js";
import { parseStoryRecording } from "./story-recording.js";

/**
 * Builds a story recording from what a full Git clone says. Pure: no input or output, no clock.
 *
 * The rules (also written in docs/STORY_RECORDING.md) are deliberately plain: a step length, areas
 * of the file tree, moments chosen by a stated rule, chapters cut where the pace changes. Nothing
 * here reads or keeps an author, a committer or an email address.
 */

export { formatStoryCount, missingMajors, quoteSubject, versionWeight } from "./story-parts.js";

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
  const { areas, fileBin, areaOfBin, late } = layOutAreas(commits, storyDate(fromDay + stepDays));

  // Rings, days ---------------------------------------------------------------------------------
  const ringCommits = new Array<number>(ringCount).fill(0);
  const ringTouches: (number[] | undefined)[] = new Array<number[] | undefined>(ringCount).fill(undefined);
  const dayCommits = new Uint32Array(days);
  const dayAny = new Uint8Array(days);
  const dayAreaTouches = new Uint32Array(days * areas.length);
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
  const candidates: MomentCandidate[] = [];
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

  for (const entry of chooseVersions(input.tags, repo, from, days)) {
    add(`release-${storySlugOf(entry.tag.name)}`, "release", "observed", undefined, {
      date: entry.tag.date, title: `Version ${entry.version}`, detail: `Git tag ${entry.tag.name}.`,
      url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(entry.tag.name)}`, bin: null, ...(entry.tag.sha ? { sha: entry.tag.sha } : {}),
    });
  }

  for (const { area, index } of late) {
    const commit = commits[index]!;
    add(`area-${storySlugOf(area.label)}`, "area", "derived", commit, {
      title: `${area.label} appears`, detail: `The first commit that changed a file in ${area.label}`, bin: strongestBin(commit, area),
    });
  }

  const sweepFloor = Math.ceil(days * 0.02);
  let sweep: RecordedCommit | undefined;
  for (const commit of commits) {
    if (dayOf(commit.date) < sweepFloor || commit.files.length < 30) continue;
    if (!sweep || commit.files.length > sweep.files.length) sweep = commit;
  }
  const meanFiles = areas.reduce((sum, area) => sum + area.touches, 0) / commits.length;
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
  const moments = settleMoments(candidates);
  const chapters = writeChapters({ from, days, stepDays, ringCount, commits: commits.length, areas, silences, dayCommits, dayAreaTouches });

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
