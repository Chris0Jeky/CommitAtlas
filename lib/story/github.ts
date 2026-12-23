import {
  buildSnapshotRecording, findStoryArrivals, planCounts, planSnapshots, type SeenCommit, type StoryComparison,
} from "@commit-atlas/core/story-snapshots";
import { missingMajors, versionWeight } from "@commit-atlas/core/story-build";
import type { StoryRecording } from "@commit-atlas/core/story";
import { readRepoName, STORY_REPO } from "./name";

/**
 * Reads the story of any public repository from GitHub's public API, in the reader's own browser.
 *
 * GitHub answers sixty questions an hour to a visitor without an account, so there is no key here and no
 * server of ours in between. The questions are chosen for what they tell: a list names a hundred commits,
 * and one file tree holds every file of one day. A short history (up to about 2,400 commits) is read whole. Of
 * a long one the first and latest commits are read, and the number of commits and the files at equal steps of time.
 *
 * Every answer is kept in `store` as soon as it arrives, without the names and addresses GitHub sends along,
 * so a reading that is cut off goes on where it stopped.
 */
export const GITHUB_HOUR = 60;
/** One story never takes more than this. The rest of the hour is left for the reader's other pages. */
export const MOST_CALLS = 48;
/** With fewer left in the hour the island would say too little. */
export const FEWEST_CALLS = 12;
const MOST_TREES = 26;
const MOST_COUNTS = 19;
const FEWEST_COUNTS = 4;
const ARRIVALS = 4;
const DATED_TAGS = 5;
const GUESSED_TAGS = 2;
/** What all the file trees of one story may weigh on the way, and what one file weighs in one (measured, compressed). */
const TREE_BYTES = 12_000_000;
const FILE_BYTES = 56;
const AT_ONCE = 4;

export interface StoryStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}
export interface StoryProgress {
  readonly done: number;
  /** The best guess so far; it settles after the first answer. */
  readonly planned: number;
  readonly doing: string;
}
export interface StoryReader {
  readonly fetch: typeof fetch;
  readonly store?: StoryStore;
  /** Today in UTC, `YYYY-MM-DD`. */
  readonly today: string;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: StoryProgress) => void;
}

export type StoryTrouble = "name" | "missing" | "empty" | "hour" | "large" | "refused" | "offline";
export class StoryReadError extends Error {
  constructor(readonly trouble: StoryTrouble, message: string, /** When GitHub answers again, in milliseconds. */ readonly until?: number, readonly done = 0) {
    super(message);
    this.name = "StoryReadError";
  }
}

interface Row { readonly sha: string; readonly date: string; readonly subject: string; readonly tree: string; readonly parents: readonly string[] }
interface List { readonly rows: readonly Row[]; readonly last: number; readonly name: string | null }
/** Path to content hash. A map, because a file may be called `constructor`. */
type Tree = ReadonlyMap<string, string>;

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? value as Record<string, unknown> : {});
const items = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const day = (value: unknown) => { const at = Date.parse(text(value)); return Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : ""; };

/** Keeps hashes, days and subjects. The people GitHub names beside them are dropped here. */
function readList(body: unknown, link: string | null, today: string): List {
  const rows: Row[] = [];
  let name: string | null = null;
  for (const item of items(body)) {
    const { sha, commit, parents, html_url: page } = record(item);
    const { committer, message, tree } = record(commit);
    const date = day(record(committer).date);
    // Trailers name people, and some follow the subject without an empty line.
    const subject = text(message).split(/\r?\n(?:\s*\r?\n|(?=[A-Za-z-]+-by:))/iu)[0]!.replace(/\s*\r?\n\s*/gu, " ").trim().slice(0, 1_000);
    const treeSha = text(record(tree).sha);
    if (!SHA.test(text(sha)) || !SHA.test(treeSha) || !date) continue;
    name ??= /^https:\/\/github\.com\/([^/]+\/[^/]+)\/commit\//u.exec(text(page))?.[1] ?? null;
    rows.push({
      sha: text(sha), tree: treeSha,
      // A clock set ahead would put a commit after the last day there is.
      date: date > today ? today : date,
      // A subject with an address in it is never quoted, so it is not kept either.
      subject: subject.includes("@") ? "" : subject,
      parents: items(parents).map((parent) => text(record(parent).sha)),
    });
  }
  return { rows, name, last: Number(/[?&]page=(\d+)[^>]*>;\s*rel="last"/u.exec(link ?? "")?.[1] ?? 1) };
}

function readTree(body: unknown): Tree | null {
  const { tree, truncated } = record(body);
  if (truncated !== false) return null;
  const files = new Map<string, string>();
  for (const entry of items(tree)) {
    const { path, type, sha } = record(entry);
    if ((type === "blob" || type === "commit") && typeof path === "string") files.set(path, text(sha));
  }
  return files;
}

class Questions {
  done = 0;
  planned = 12;
  doing = "Asking GitHub";
  private left = Infinity;
  private reset = 0;
  private readonly waiting: (() => void)[] = [];
  private busy = 0;
  /** The same tree can stand at the end of several steps, and is one question. */
  private readonly asked = new Map<string, Promise<unknown>>();
  /** The first failure ends the reading: nothing waiting is asked, and what is still on its way is kept without a word. */
  private failed: unknown = null;
  constructor(private readonly reader: StoryReader, private readonly now: () => number = Date.now) {}

  /** What the hour still holds. Asking for this is free. */
  async hour(): Promise<{ left: number; reset: number }> {
    const response = await this.send("rate_limit");
    const core = record(record(record(response.ok ? await response.json() : null).resources).core);
    this.left = typeof core.remaining === "number" ? core.remaining : GITHUB_HOUR;
    this.reset = typeof core.reset === "number" ? core.reset * 1_000 : this.now() + 3_600_000;
    return { left: this.left, reset: this.reset };
  }

  /** With `maybe`, that GitHub knows nothing by this name is an answer too, and is read as an empty one. */
  ask<T>(path: string, reduce: (body: unknown, link: string | null) => T, maybe = false): Promise<T> {
    const known = this.asked.get(path) ?? this.answer(path, reduce, maybe);
    this.asked.set(path, known);
    return known as Promise<T>;
  }

  private async answer<T>(path: string, reduce: (body: unknown, link: string | null) => T, maybe: boolean): Promise<T> {
    const kept = await this.reader.store?.get(path);
    if (this.failed) throw this.failed;
    if (kept !== undefined) { this.step(); return kept as T; }
    try {
      await this.turn();
      this.left -= 1;
      let response = await this.send(path);
      if (response.status >= 500 && this.left > 0 && !this.failed) response = await this.send(path);
      const absent = maybe && response.status === 404;
      if (!response.ok && !absent) throw this.refusal(response);
      const value = reduce(absent ? null : await this.body(response), response.headers.get("link"));
      await this.reader.store?.set(path, value);
      this.step();
      return value;
    } catch (error) {
      throw this.fail(error);
    } finally {
      this.busy -= 1;
      this.waiting.shift()?.();
    }
  }

  /** Remembers the first failure, which is the one to tell. */
  fail(error: unknown): unknown { return (this.failed ??= error); }

  tell(doing: string, planned: number) {
    if (this.failed) return;
    this.doing = doing;
    this.planned = Math.max(planned, this.done);
    this.reader.onProgress?.({ done: this.done, planned: this.planned, doing });
  }
  over(until = this.reset): StoryReadError {
    return new StoryReadError("hour", "The questions GitHub answers in one hour are used up.", until, this.done);
  }

  private step() { this.done += 1; this.tell(this.doing, this.planned); }
  private async turn() {
    if (this.busy >= AT_ONCE) await new Promise<void>((go) => { this.waiting.push(go); });
    // Taken before anything can fail, and given back by the caller whatever happens.
    this.busy += 1;
    this.reader.signal?.throwIfAborted();
    if (this.failed) throw this.failed;
    if (this.left <= 0 && this.now() < this.reset) throw this.over();
  }
  private async body(response: Response): Promise<unknown> {
    try { return await response.json(); } catch {
      this.reader.signal?.throwIfAborted();
      throw new StoryReadError("offline", "GitHub's answer broke off.", undefined, this.done);
    }
  }
  private async send(path: string): Promise<Response> {
    let response: Response;
    try {
      response = await this.reader.fetch(`https://api.github.com/${path}`, {
        headers: { Accept: "application/vnd.github+json" }, credentials: "omit", referrerPolicy: "no-referrer",
        ...(this.reader.signal ? { signal: this.reader.signal } : {}),
      });
    } catch {
      this.reader.signal?.throwIfAborted();
      throw new StoryReadError("offline", "GitHub could not be reached.", undefined, this.done);
    }
    const left = response.headers.get("x-ratelimit-remaining");
    const reset = response.headers.get("x-ratelimit-reset");
    if (left !== null && /^\d+$/u.test(left)) this.left = Number(left);
    if (reset !== null && /^\d+$/u.test(reset)) this.reset = Number(reset) * 1_000;
    return response;
  }
  private refusal(response: Response): StoryReadError {
    const again = Number(response.headers.get("retry-after"));
    if (response.status === 429 || response.status === 403) {
      if (again > 0) return this.over(this.now() + again * 1_000);
      if (response.status === 429 || this.left === 0) return this.over(this.reset || this.now() + 3_600_000);
      return new StoryReadError("refused", "GitHub does not show this repository.", undefined, this.done);
    }
    if (response.status === 404) return new StoryReadError("missing", "GitHub shows no public repository by this name.", undefined, this.done);
    if (response.status === 409) return new StoryReadError("empty", "This repository has no commit yet.", undefined, this.done);
    if (response.status === 451) return new StoryReadError("refused", "GitHub does not show this repository.", undefined, this.done);
    return new StoryReadError("offline", `GitHub answered with an error (${response.status}).`, undefined, this.done);
  }
}

const seen = ({ sha, date, subject }: Row): SeenCommit => ({ sha, date, subject });

export async function readStoryFromGitHub(asked: string, reader: StoryReader): Promise<StoryRecording> {
  const wanted = readRepoName(asked);
  if (!wanted) throw new StoryReadError("name", "Write the repository as owner/name.");
  const questions = new Questions(reader);
  const list = (path: string, maybe = false) => questions.ask(path, (body, link) => readList(body, link, reader.today), maybe);

  // A reading that was cut off goes on with the plan it began with, or the answers it has would not fit.
  const { left } = await questions.hour();
  const begun = await reader.store?.get("budget");
  if (typeof begun !== "number" && left < FEWEST_CALLS) throw questions.over();
  const budget = typeof begun === "number" ? begun : Math.min(MOST_CALLS, left);
  if (budget !== begun) await reader.store?.set("budget", budget);

  questions.tell("Finding the first page of its history", 12);
  const newest = await list(`repos/${wanted}/commits?per_page=100`);
  const head = newest.rows[0];
  if (!head) throw new StoryReadError("empty", "This repository has no commit yet.");
  const repo = newest.name && STORY_REPO.test(newest.name) ? newest.name : wanted;
  const at = `repos/${repo}`;
  const commits = `${at}/commits?sha=${head.sha}`;
  const asOf = reader.today;
  const tree = async (sha: string) => {
    const files = await questions.ask(`${at}/git/trees/${sha}?recursive=1`, readTree);
    if (!files) throw questions.fail(new StoryReadError("large", "This project holds more files than GitHub hands over in one piece.", undefined, questions.done));
    return files;
  };
  const lastTree = await tree(head.tree);
  const affordable = Math.max(6, Math.floor(TREE_BYTES / (Math.max(1, lastTree.size) * FILE_BYTES)));

  const tagList = () => questions.ask(`${at}/tags?per_page=100`, (body) => items(body)
    .map((item) => ({ name: text(record(item).name), sha: text(record(record(item).commit).sha) })).filter(({ sha }) => SHA.test(sha)));

  const compare = async (wantedTrees: readonly { readonly ring: number; readonly tree: string }[]): Promise<readonly StoryComparison[]> => {
    const all = await Promise.all(wantedTrees.map(async ({ ring, tree: sha }) => ({ ring, files: await tree(sha) })));
    // A project that loses more than half its files and has them back a step later did not: that commit came
    // from another project, merged in with its own history.
    const trees = all.filter(({ files }, index) => index === 0 || index === all.length - 1 || files.size * 2 >= Math.min(all[index - 1]!.files.size, all[index + 1]!.files.size));
    return trees.map(({ ring, files }, index) => {
      const before: Tree = trees[index - 1]?.files ?? new Map();
      return { ring, files: [...[...files.keys()].filter((path) => files.get(path) !== before.get(path)), ...[...before.keys()].filter((path) => !files.has(path))] };
    });
  };
  const arrivalsOf = async (from: string, stepDays: number, compared: readonly StoryComparison[], most: number) => {
    const found = new Map<string, SeenCommit>();
    questions.tell("Looking up what appeared when", questions.planned);
    const late = findStoryArrivals({ from, asOf, stepDays, compared }).slice(0, ARRIVALS);
    await Promise.all(late.slice(0, most).map(async ({ label, missing, seen: until }) => {
      const since = new Date(Date.parse(`${missing}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      const { rows, last } = await list(`${commits}&path=${encodeURIComponent(label.replace(/\/$/u, ""))}&since=${since}T00:00:00Z&until=${until}T23:59:59Z&per_page=100`);
      // On a second page there would be an earlier one.
      const oldest = last > 1 ? undefined : rows.reduce<Row | undefined>((best, row) => (!best || row.date <= best.date ? row : best), undefined);
      if (oldest && oldest.date >= since && oldest.date <= until) found.set(label, seen(oldest));
    }));
    return { arrivals: found, passedOver: late.length > most };
  };

  // Listing every commit costs one question a hundred; counting costs one for every tree. Take what leaves more trees.
  if (newest.last <= budget / 2) {
    questions.tell("Reading every commit", newest.last + 24);
    const pages = await Promise.all(Array.from({ length: newest.last - 1 }, (_, index) => list(`${commits}&per_page=100&page=${index + 2}`)));
    const rows = new Map([newest, ...pages].flatMap(({ rows: page }) => page.map((row) => [row.sha, row] as const)));
    const tags = await tagList();
    const every = [...rows.values()];
    const from = every.reduce((first, { date }) => (date < first ? date : first), asOf);
    const line: Row[] = [];
    const walked = new Set<string>();
    for (let row: Row | undefined = head; row && !walked.has(row.sha); row = rows.get(row.parents[0] ?? "")) { walked.add(row.sha); line.unshift(row); }
    const spare = budget - questions.done;
    const lookups = Math.min(ARRIVALS, Math.floor(spare / 3));
    // The tree of the last step is the one read already.
    const most = Math.min(MOST_TREES, affordable);
    const plan = planSnapshots(from, asOf, line, Math.min(most, spare - lookups + 1));
    questions.tell("Comparing the files, step by step", questions.done + plan.trees.length - 1 + lookups);
    const compared = await compare(plan.trees);
    const { arrivals, passedOver } = await arrivalsOf(from, plan.stepDays, compared, lookups);
    return buildSnapshotRecording({
      repo, head: head.sha, from, asOf, stepDays: plan.stepDays, calls: questions.done, compared, arrivals,
      short: budget < MOST_CALLS && (passedOver || planSnapshots(from, asOf, line, Math.min(most, MOST_CALLS - newest.last - 1 - ARRIVALS)).stepDays < plan.stepDays),
      // GitHub lists the newest first.
      history: { every: true, commits: every.reverse().filter(({ parents }) => parents.length < 2).map(seen), merges: every.filter(({ parents }) => parents.length > 1).map(({ date }) => date) },
      tags: tags.flatMap(({ name, sha }) => { const row = rows.get(sha); return row ? [{ name, sha, date: row.date }] : []; }),
    });
  }

  questions.tell("Finding the first commit", budget);
  const oldest = await list(`${commits}&per_page=100&page=${newest.last}`);
  const total = (newest.last - 1) * 100 + oldest.rows.length;
  const first = oldest.rows.reduceRight<Row | undefined>((best, row) => (!best || row.date < best.date ? row : best), undefined);
  if (!first) throw new StoryReadError("offline", "GitHub's answer broke off.", undefined, questions.done);
  const from = head.date < first.date ? head.date : first.date;
  const weigh = (name: string) => versionWeight(name, repo.split("/")[1]);
  const releases = await questions.ask(`${at}/releases?per_page=100`, (body) => items(body).flatMap((item) => {
    const { tag_name: name, created_at: made, draft } = record(item);
    return draft === true || !day(made) ? [] : [{ name: text(name), date: day(made) }];
  }));
  // A tag has no date of its own in GitHub's list, so only a few are looked up: the first of each older major
  // version by its name, and others only when there are no releases. Those others exist for certain, so a guess
  // never takes more than two of their places, nor the first one when the hour is short.
  const versions = releases.some(({ name }) => weigh(name)) ? []
    : (await tagList()).flatMap((tag) => { const weight = weigh(tag.name); return weight ? [{ ...tag, tier: weight.tier }] : []; });
  const best = versions.filter(({ tier }) => tier === Math.min(...versions.map((version) => version.tier)));
  const wantedNumbers = [100, 1_000, 10_000, 50_000].filter((count) => count < total).slice(-2);
  const older = missingMajors([...releases, ...versions].map(({ name }) => name), repo.split("/")[1]);
  const spread = <T,>(all: readonly T[], most: number) => Array.from({ length: Math.min(most, all.length) }, (_, index) => all[Math.floor(index * (all.length / Math.min(most, all.length)))]!);
  const wantedMajors = spread(older, best.length > 0 ? GUESSED_TAGS : DATED_TAGS).map((name) => ({ name, at: `refs/tags/${encodeURIComponent(name)}`, guessed: true }));
  const wantedTags = [...spread(best, DATED_TAGS - wantedMajors.length).map(({ name, sha }) => ({ name, at: sha, guessed: false })), ...wantedMajors];
  const wantedDates = wantedTags.length;
  const stepsFor = (questionsHeld: number, singles: number) => Math.max(FEWEST_COUNTS, Math.min(MOST_COUNTS, affordable, Math.floor((questionsHeld - singles) / 2) + 1));
  const full = stepsFor(MOST_CALLS, questions.done + wantedDates + wantedNumbers.length + ARRIVALS);
  // The island comes first: with few questions left, at most half of what four steps leave over goes to single commits.
  let extra = Math.max(0, Math.floor((budget - questions.done - (FEWEST_COUNTS - 1) * 2) / 2));
  const take = (most: number) => { const taken = Math.min(most, extra); extra -= taken; return taken; };
  const numbers = wantedNumbers.slice(wantedNumbers.length - take(wantedNumbers.length));
  const lookups = take(ARRIVALS);
  const dating = take(wantedDates);
  const tagged = spread(wantedTags, dating);
  const spent = questions.done + tagged.length + numbers.length + lookups;
  const { stepDays, ends } = planCounts(from, asOf, stepsFor(budget, spent));
  // With a full hour a history this short would have been listed.
  const fewer = newest.last <= MOST_CALLS / 2 || numbers.length < wantedNumbers.length || dating < wantedDates || stepsFor(budget, spent) < full;
  questions.tell("Counting its commits, step by step", spent + (ends.length - 1) * 2);
  const [steps, dates, numbered] = await Promise.all([
    Promise.all(ends.slice(0, -1).map((end) => list(`${commits}&until=${end}T23:59:59Z&per_page=1`))),
    Promise.all(tagged.map(async ({ name, at: tag, guessed }) => { const row = (await list(`${at}/commits?sha=${tag}&per_page=1`, guessed)).rows[0]; return row ? [{ name, sha: row.sha, date: row.date }] : []; })),
    Promise.all(numbers.map(async (count) => ({ count, row: (await list(`${commits}&per_page=1&page=${total - count + 1}`)).rows[0] }))),
  ]);
  const totals = [...steps.map(({ rows, last }) => (rows.length === 0 ? 0 : last)), total];
  const trees: { ring: number; tree: string }[] = [];
  [...steps.map(({ rows }) => rows[0]), head].forEach((row, ring) => { if (row && row.tree !== trees.at(-1)?.tree) trees.push({ ring, tree: row.tree }); });
  questions.tell("Comparing the files, step by step", questions.done + trees.length - 1 + lookups);
  const compared = await compare(trees);
  const { arrivals, passedOver } = await arrivalsOf(from, stepDays, compared, lookups);
  return buildSnapshotRecording({
    repo, head: head.sha, from, asOf, stepDays, calls: questions.done, compared, arrivals, short: fewer || passedOver,
    history: {
      every: false, first: seen(first), latest: seen(head),
      counts: totals.map((count, ring) => Math.max(0, count - (totals[ring - 1] ?? 0))),
      numbered: numbered.flatMap(({ count, row }) => (row ? [{ count, commit: seen(row) }] : [])),
    },
    tags: [...releases, ...dates.flat()],
  });
}
