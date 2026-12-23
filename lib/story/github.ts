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
 * a long one the first and latest commits are read, the number of commits at equal steps of time, and the files at
 * as many of them as their weight allows. A very large project has a file list that GitHub cuts short; then the files are
 * compared as far as the list is whole.
 *
 * Every answer is kept in `store` as soon as it arrives, without the names and addresses GitHub sends along,
 * so a reading that is cut off goes on where it stopped.
 */
export const GITHUB_HOUR = 60;
/** One story never takes more than this. The rest of the hour is left for the reader's other pages. */
export const MOST_CALLS = 48;
/** With fewer left in the hour the island would say too little. */
export const FEWEST_CALLS = 12;
/** What finding the first commit from halfway may ask, when both places are tried. */
const HALFWAY_CALLS = 7;
const MOST_TREES = 26;
const MOST_COUNTS = 19;
const FEWEST_COUNTS = 4;
const ARRIVALS = 4;
const DATED_TAGS = 5;
const GUESSED_TAGS = 2;
/** What all the file trees of one story may weigh on the way, and what one file weighs in one (measured, compressed). */
const TREE_BYTES = 12_000_000;
const FILE_BYTES = 56;
/** The fewest file trees worth reading, the latest among them. Of a project whose latest list is cut short, never more. */
const FEW_TREES = 6;
/**
 * Without a key GitHub works on a question for about two seconds (measured on 23 December 2026). Going back from the
 * newest commit of a longer history than this to an old date takes more, and then the answer is an error; for a
 * nearer date it leaves out how many commits there were. So there each date is asked from the commit found for the next.
 */
const FAR = 1_000_000;
/** From here on that can already happen to a single date, which is then not known. */
const SLOW = 300_000;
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
  /** Other limits than `FAR` and `SLOW`, for a test. */
  readonly far?: number;
  readonly slow?: number;
  readonly onProgress?: (progress: StoryProgress) => void;
}

export type StoryTrouble = "name" | "missing" | "empty" | "hour" | "large" | "refused" | "busy" | "offline";
export class StoryReadError extends Error {
  constructor(readonly trouble: StoryTrouble, message: string, /** When GitHub answers again, in milliseconds. */ readonly until?: number, readonly done = 0) {
    super(message);
    this.name = "StoryReadError";
  }
}

interface Row { readonly sha: string; readonly date: string; readonly subject: string; readonly tree: string; readonly parents: readonly string[] }
interface List {
  readonly rows: readonly Row[]; readonly last: number; readonly name: string | null;
  /** More pages follow and GitHub does not say how many, so `last` says nothing. */
  readonly open: boolean;
  /** GitHub failed on the question, so it says nothing at all. */
  readonly failed: boolean;
}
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
  const last = /[?&]page=(\d+)[^>]*>;\s*rel="last"/u.exec(link ?? "")?.[1];
  return { rows, name, last: Number(last ?? 1), open: last === undefined && /rel="next"/u.test(link ?? ""), failed: body === null };
}

/** Null when GitHub cut the list short: a part of it would look like a smaller project. */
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

/**
 * What may come back empty: nothing; the answer to a `guess`, where GitHub knowing nothing by this name is an answer
 * too; or that of an `extra`, which the story can do without when GitHub fails on it, as it does on old paths of the very largest projects.
; or that to a `second`, which is asked twice and has another way when it fails.
 */
type Need = "must" | "guess" | "extra" | "second";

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

  ask<T>(path: string, reduce: (body: unknown, link: string | null) => T, need: Need = "must"): Promise<T> {
    const known = this.asked.get(path) ?? this.answer(path, reduce, need);
    this.asked.set(path, known);
    return known as Promise<T>;
  }

  private async answer<T>(path: string, reduce: (body: unknown, link: string | null) => T, need: Need): Promise<T> {
    const kept = await this.reader.store?.get(path);
    if (this.failed) throw this.failed;
    if (kept !== undefined) { this.step(); return kept as T; }
    try {
      await this.turn();
      this.left -= 1;
      let response = await this.send(path);
      // The plan holds no second try, and for an extra it is not worth another answer's place.
      if (response.status >= 500 && need !== "extra" && this.left > 0 && !this.failed) response = await this.send(path);
      const failed = (need === "extra" || need === "second") && response.status >= 500;
      const absent = failed || (need === "guess" && response.status === 404);
      if (!response.ok && !absent) throw this.refusal(response);
      const value = reduce(absent ? null : await this.body(response), response.headers.get("link"));
      // A failure says nothing about the project, so it is not kept.
      if (!failed) await this.reader.store?.set(path, value);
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

  /** What GitHub still answers in this hour, as far as it said. */
  get rest(): number { return this.left; }
  /** Counts a question whose failure is remembered, so that the plan stays the same. */
  pass() { this.step(); }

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
    return new StoryReadError(response.status >= 500 ? "busy" : "offline", `GitHub answered with an error (${response.status}).`, undefined, this.done);
  }
}

const seen = ({ sha, date, subject }: Row): SeenCommit => ({ sha, date, subject });

/**
 * How many commits there were at the end of each step. GitHub may not say (null), and a count up to a commit on a
 * side branch can be smaller than the one before it, although there was work: then it is not known, and the next
 * increase is shared among these steps.
 */
export function settleTotals(steps: readonly { readonly count: number | null; readonly sha: string | undefined; readonly sure: boolean }[]): { readonly totals: readonly number[]; /** The steps whose total is only shared out. */ readonly guessed: readonly number[] } {
  const end = steps.at(-1)!.count ?? 0;
  const totals: number[] = [];
  const guessed: number[] = [];
  let sofar = 0;
  let waiting = 0;
  steps.forEach(({ count, sha, sure }, at) => {
    const same = at > 0 && sha !== undefined && sha === steps[at - 1]!.sha;
    // Shared among many steps, a very small rise would leave some of them with nothing, which is a silence.
    const unknown = count === null || (!sure && (count <= sofar || count > end)) || (waiting > 0 && at < steps.length - 1 && count - sofar <= waiting);
    if (unknown && !(same && waiting === 0)) { waiting += 1; guessed.push(at); return; }
    const reached = unknown ? sofar : Math.min(end, Math.max(sofar, count));
    for (let part = 1; part <= waiting; part += 1) totals.push(sofar + Math.floor(((reached - sofar) * part) / (waiting + 1)));
    totals.push(reached);
    waiting = 0;
    sofar = reached;
  });
  return { totals, guessed };
}

export async function readStoryFromGitHub(asked: string, reader: StoryReader): Promise<StoryRecording> {
  const wanted = readRepoName(asked);
  if (!wanted) throw new StoryReadError("name", "Write the repository as owner/name.");
  const questions = new Questions(reader);
  const list = (path: string, need?: Need) => questions.ask(path, (body, link) => readList(body, link, reader.today), need);

  // A reading that was cut off goes on with the plan it began with, or the answers it has would not fit.
  const { left } = await questions.hour();
  const begun = await reader.store?.get("budget");
  if (typeof begun !== "number" && left < FEWEST_CALLS) throw questions.over();
  let budget = typeof begun === "number" ? begun : Math.min(MOST_CALLS, left);
  if (budget !== begun) await reader.store?.set("budget", budget);

  questions.tell("Finding the first page of its history", 12);
  const newest = await list(`repos/${wanted}/commits?per_page=100`);
  const head = newest.rows[0];
  if (!head) throw new StoryReadError("empty", "This repository has no commit yet.");
  const repo = newest.name && STORY_REPO.test(newest.name) ? newest.name : wanted;
  const at = `repos/${repo}`;
  const commits = `${at}/commits?sha=${head.sha}`;
  const asOf = reader.today;
  const tree = (sha: string) => questions.ask(`${at}/git/trees/${sha}?recursive=1`, readTree);
  const tooLarge = () => questions.fail(new StoryReadError("large", "This project holds more than GitHub hands over in one piece.", undefined, questions.done));
  if (newest.open) throw tooLarge();
  const lastTree = await tree(head.tree);
  const affordable = lastTree ? Math.max(FEW_TREES, Math.floor(TREE_BYTES / (Math.max(1, lastTree.size) * FILE_BYTES))) : FEW_TREES;

  const tagList = () => questions.ask(`${at}/tags?per_page=100`, (body) => items(body)
    .map((item) => ({ name: text(record(item).name), sha: text(record(record(item).commit).sha) })).filter(({ sha }) => SHA.test(sha)));

  /** The trees at the end of the steps, each different from the one before; at most `most` of them are read, the last one included. */
  const compare = async (steps: readonly { readonly ring: number; /** Null when it is not known. */ readonly tree: string | null }[], most: number): Promise<{ readonly compared: readonly StoryComparison[]; readonly cut: boolean }> => {
    const known = steps.flatMap(({ tree: sha }, index) => (sha === null ? [] : [{ index, sha }]));
    const end = known.length - 1;
    const read = new Map<number, Tree>();
    const look = async (pick: number) => { const { index, sha } = known[pick]!; const files = await tree(sha); if (files) read.set(index, files); return files !== null; };
    const picks = known.length <= most ? [...known.keys()] : most < 2 ? [end] : Array.from({ length: most }, (_, index) => Math.round((index * end) / (most - 1)));
    if (lastTree) await Promise.all(picks.map(look));
    else {
      // Projects grow, so the lists are whole up to some day. Looking for that day from the front asks for few in vain.
      let left = most - 1;
      let whole = -1;
      let cut = end;
      // A commit with a wrong clock can put a late list first, so only a list after a whole one ends the walk.
      for (const index of picks.slice(0, -1)) {
        left -= 1;
        if (await look(index)) whole = index;
        else if (whole >= 0) { cut = index; break; }
      }
      while (left > 0 && whole >= 0 && cut - whole > 1) { const middle = (whole + cut) >> 1; left -= 1; if (await look(middle)) whole = middle; else cut = middle; }
      if (read.size === 0) throw tooLarge();
    }
    const all = [...read].sort(([a], [b]) => a - b).map(([index, files], at, those) => ({
      ring: steps[index]!.ring, files, over: steps.slice((those[at - 1]?.[0] ?? -1) + 1, index + 1).map(({ ring }) => ring),
    }));
    // A project that loses more than half its files and has them back a step later did not: that commit came
    // from another project, merged in with its own history.
    const trees: { ring: number; files: Tree; over: number[] }[] = [];
    let passed: number[] = [];
    all.forEach(({ ring, files, over }, index) => {
      if (index === 0 || index === all.length - 1 || files.size * 2 >= Math.min(all[index - 1]!.files.size, all[index + 1]!.files.size)) {
        trees.push({ ring, files, over: [...passed, ...over] });
        passed = [];
      } else passed.push(...over);
    });
    return { cut: !read.has(known[end]!.index), compared: trees.map(({ ring, files, over }, index) => {
      const before: Tree = trees[index - 1]?.files ?? new Map();
      return { ring, ...(over.length > 1 ? { over } : {}), files: [...[...files.keys()].filter((path) => files.get(path) !== before.get(path)), ...[...before.keys()].filter((path) => !files.has(path))] };
    }) };
  };
  const arrivalsOf = async (from: string, stepDays: number, compared: readonly StoryComparison[], most: number, startAt: (day: string) => string = () => head.sha) => {
    const found = new Map<string, SeenCommit>();
    questions.tell("Looking up what appeared when", questions.planned);
    const late = findStoryArrivals({ from, asOf, stepDays, compared }).slice(0, ARRIVALS);
    await Promise.all(late.slice(0, most).map(async ({ label, missing, seen: until }) => {
      const since = new Date(Date.parse(`${missing}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      const { rows, last, open } = await list(`${at}/commits?sha=${startAt(until)}&path=${encodeURIComponent(label.replace(/\/$/u, ""))}&since=${since}T00:00:00Z&until=${until}T23:59:59Z&per_page=100`, "extra");
      // On a second page there would be an earlier one.
      const oldest = last > 1 || open ? undefined : rows.reduce<Row | undefined>((best, row) => (!best || row.date <= best.date ? row : best), undefined);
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
    const { compared, cut } = await compare(plan.trees, most);
    const { arrivals, passedOver } = await arrivalsOf(from, plan.stepDays, compared, lookups);
    return buildSnapshotRecording({
      repo, head: head.sha, from, asOf, stepDays: plan.stepDays, calls: questions.done, compared, cut, arrivals,
      short: budget < MOST_CALLS && (passedOver || planSnapshots(from, asOf, line, Math.min(most, MOST_CALLS - newest.last - 1 - ARRIVALS)).stepDays < plan.stepDays),
      // GitHub lists the newest first.
      history: { every: true, commits: every.reverse().filter(({ parents }) => parents.length < 2).map(seen), merges: every.filter(({ parents }) => parents.length > 1).map(({ date }) => date) },
      tags: tags.flatMap(({ name, sha }) => { const row = rows.get(sha); return row ? [{ name, sha, date: row.date }] : []; }),
    });
  }

  questions.tell("Finding the first commit", budget);
  const slow = Math.min(reader.slow ?? SLOW, reader.far ?? SLOW);
  /** The list whose end is the beginning of the project, and its last page. */
  let whole = { path: commits, last: newest.last };
  // A reading that found this page out of reach goes on that way, or the answers it has would not fit.
  let oldest = await reader.store?.get("halfway") === true ? null
    : await list(`${commits}&per_page=100&page=${newest.last}`, newest.last * 100 > (reader.far ?? FAR) ? "extra" : newest.last * 100 > slow ? "second" : "must");
  let total = (newest.last - 1) * 100 + (oldest?.rows.length ?? 0);
  if (!oldest || oldest.failed) {
    if (!oldest) questions.pass();
    oldest = null;
    await reader.store?.set("halfway", true);
    // A plan too small for this way is made anew, now or in the next hour. None of its later questions were asked yet.
    const enough = () => budget - questions.done >= FEWEST_CALLS - 3 + HALFWAY_CALLS;
    if (!enough()) {
      budget = Math.min(MOST_CALLS, questions.done + questions.rest);
      await reader.store?.set("budget", enough() ? budget : null);
      if (!enough()) throw questions.fail(questions.over());
    }
    // Too far for one question, so it is asked again from a commit about halfway, which has a last page of its own.
    const all = await list(`${commits}&per_page=1`);
    total = all.last;
    for (const share of all.open ? [] : [0.5, 0.6]) {
      const [middle] = (await list(`${commits}&per_page=1&page=${Math.round(total * share)}`, "extra")).rows;
      if (!middle) continue;
      const path = `${at}/commits?sha=${middle.sha}`;
      const before = await list(`${path}&per_page=100`, "extra");
      // With far fewer commits before it, it belongs to another project, merged in with its own history.
      if (before.failed || before.open || before.last * 100 * 4 < total) continue;
      const end = await list(`${path}&per_page=100&page=${before.last}`, "extra");
      if (end.failed) continue;
      whole = { path, last: before.last };
      oldest = end;
      break;
    }
    if (!oldest) await reader.store?.set("halfway", false);
    if (!oldest) throw questions.fail(new StoryReadError("busy", "GitHub did not get as far back as the first commit.", undefined, questions.done));
  }
  // The first day of 1970 is what a computer writes that does not know the date, so it is no beginning.
  const withClock = (rows: readonly Row[]) => rows.filter(({ date }) => date > "1970-01-02");
  let clocked = withClock(oldest.rows);
  if (clocked.length === 0) clocked = withClock((await list(`${whole.path}&per_page=100&page=${Math.max(1, whole.last - 1)}`)).rows);
  const first = (clocked.length > 0 ? clocked : oldest.rows).reduceRight<Row | undefined>((best, row) => (!best || row.date < best.date ? row : best), undefined);
  if (!first) throw new StoryReadError("offline", "GitHub's answer broke off.", undefined, questions.done);
  const from = head.date < first.date ? head.date : first.date;
  const weigh = (name: string) => versionWeight(name, repo.split("/")[1]);
  const releases = await questions.ask(`${at}/releases?per_page=100`, (body) => items(body).flatMap((item) => {
    const { tag_name: name, created_at: made, draft } = record(item);
    return draft === true || !day(made) ? [] : [{ name: text(name), date: day(made) }];
  }));
  // A tag has no date of its own in GitHub's list, so only a few are looked up: the first of each older major
  // version by its name, and others only when there are no releases. Those others exist for certain, so a guess
  // takes two of their places at most besides the ones they leave free, nor the first one when the hour is short.
  const versions = releases.some(({ name }) => weigh(name)) ? []
    : (await tagList()).flatMap((tag) => { const weight = weigh(tag.name); return weight ? [{ ...tag, tier: weight.tier }] : []; });
  const best = versions.filter(({ tier }) => tier === Math.min(...versions.map((version) => version.tier)));
  // The early numbered commits lie nearly as far back as the first one. Out of its reach, they are too.
  const wantedNumbers = whole.path === commits ? [100, 1_000, 10_000, 50_000].filter((count) => count < total).slice(-2) : [];
  const older = missingMajors([...releases, ...versions].map(({ name }) => name), repo.split("/")[1]);
  const spread = <T,>(all: readonly T[], most: number) => Array.from({ length: Math.min(most, all.length) }, (_, index) => all[Math.floor(index * (all.length / Math.min(most, all.length)))]!);
  const wantedMajors = spread(older, Math.max(GUESSED_TAGS, DATED_TAGS - best.length)).map((name) => ({ name, at: `refs/tags/${encodeURIComponent(name)}`, guessed: true }));
  const wantedTags = [...spread(best, DATED_TAGS - wantedMajors.length).map(({ name, sha }) => ({ name, at: sha, guessed: false })), ...wantedMajors];
  const wantedDates = wantedTags.length;
  const far = total > (reader.far ?? FAR);
  /** The steps near the end still have as many commits before them, and take a second question. */
  const secondsOf = (steps: number) => Math.ceil((steps - 1) * Math.max(0, 1 - FAR / total));
  /** What so many steps ask: the count of all but the last, and the trees but the one read already. */
  const priceOf = (steps: number) => steps - 1 + secondsOf(steps) + Math.min(steps, affordable) - 1;
  const stepsFor = (questionsHeld: number, singles: number) => {
    let steps = MOST_COUNTS;
    while (steps > FEWEST_COUNTS && singles + priceOf(steps) > questionsHeld) steps -= 1;
    return steps;
  };
  const full = stepsFor(MOST_CALLS, questions.done + wantedDates + wantedNumbers.length + ARRIVALS);
  // The island comes first: with few questions left, at most half of what four steps leave over goes to single commits.
  let extra = Math.max(0, Math.floor((budget - questions.done - priceOf(FEWEST_COUNTS)) / 2));
  const take = (most: number) => { const taken = Math.min(most, extra); extra -= taken; return taken; };
  const numbers = wantedNumbers.slice(wantedNumbers.length - take(wantedNumbers.length));
  const lookups = take(ARRIVALS);
  const dating = take(wantedDates);
  const tagged = spread(wantedTags, dating);
  const spent = questions.done + tagged.length + numbers.length + lookups;
  const { stepDays, ends } = planCounts(from, asOf, stepsFor(budget, spent));
  // With a full hour a history this short would have been listed.
  const fewer = newest.last <= MOST_CALLS / 2 || numbers.length < wantedNumbers.length || dating < wantedDates || stepsFor(budget, spent) < full;
  questions.tell("Counting its commits, step by step", spent + priceOf(ends.length));
  // GitHub can leave a total out where it was not expected. Asking again may cost some file lists, never the last few.
  let again = budget - spent - (ends.length - 1) - (Math.min(ends.length, affordable, FEW_TREES) - 1);
  interface Step { readonly row: Row | undefined; readonly count: number | null; readonly open: boolean }
  const countTo = async (end: string, start = head.sha): Promise<Step> => {
    const { rows: [row], last, open, failed } = await list(`${at}/commits?sha=${start}&until=${end}T23:59:59Z&per_page=1`, total > slow ? "extra" : "must");
    if (failed) return { row: undefined, count: null, open: true };
    if (!row || !open) return { row, count: row ? last : 0, open };
    if (again <= 0) return { row, count: null, open };
    again -= 1;
    const upTo = await list(`${at}/commits?sha=${row.sha}&per_page=1`);
    // For the very longest histories GitHub sometimes gives neither.
    return { row, count: upTo.open ? null : upTo.last, open };
  };
  /** From the last date back to the first, each asked from the commit found for the one after it. */
  const walkBack = async (): Promise<readonly Step[]> => {
    const unknown: Step = { row: undefined, count: null, open: true };
    const found = ends.slice(0, -1).map(() => unknown);
    let start = { sha: head.sha, count: total };
    let before = start;
    let failures = 0;
    for (let index = found.length - 1; index >= 0 && failures < 2; index -= 1) {
      let step = await countTo(ends[index]!, start.sha);
      failures = step.row || !step.open ? 0 : failures + 1;
      // The newest commit of a date can belong to another project, merged in with its own short history. Going on
      // from there would lose this one, so a sudden drop is asked again from the commit before.
      const lost = (!step.row && !step.open) || (step.count !== null && step.count * 4 < start.count);
      if (lost && start.sha !== before.sha) {
        const second = again > 0 ? await countTo(ends[index]!, before.sha) : unknown;
        again -= 1;
        if (second.count === null) step = { ...second, count: null, open: true };
        else if (second.count > (step.count ?? 0) * 2) { step = second; start = before; }
      }
      found[index] = step;
      // A count up to the commit itself says whether it stands on a branch of its own.
      const own = step.open && step.count !== null && step.count * 2 < start.count;
      if (step.row && !own) { before = start; start = { sha: step.row.sha, count: step.count ?? start.count }; }
    }
    return found;
  };
  const [steps, dates, numbered] = await Promise.all([
    far ? walkBack() : Promise.all(ends.slice(0, -1).map((end) => countTo(end))),
    Promise.all(tagged.map(async ({ name, at: tag, guessed }) => { const row = (await list(`${at}/commits?sha=${tag}&per_page=1`, guessed ? "guess" : "must")).rows[0]; return row ? [{ name, sha: row.sha, date: row.date }] : []; })),
    Promise.all(numbers.map(async (count) => ({ count, row: (await list(`${commits}&per_page=1&page=${total - count + 1}`, far ? "extra" : "must")).rows[0] }))),
  ]);
  const { totals, guessed } = settleTotals([...steps.map(({ count, row, open }) => ({ count, sha: row?.sha, sure: !open })), { count: total, sha: head.sha, sure: true }]);
  const trees: { ring: number; tree: string | null }[] = [];
  [...steps, { row: head, count: total }].forEach(({ row, count }, ring) => {
    if (!row) { if (count === null) trees.push({ ring, tree: null }); } else if (row.tree !== trees.at(-1)?.tree) trees.push({ ring, tree: row.tree });
  });
  questions.tell("Comparing the files, step by step", questions.done + Math.min(trees.length, affordable) - 1 + lookups);
  const startAt = (until: string) => (far ? steps[ends.indexOf(until)]?.row?.sha : undefined) ?? head.sha;
  const { compared, cut } = await compare(trees, Math.min(affordable, Math.max(1, budget - lookups - questions.done + 1)));
  const { arrivals, passedOver } = await arrivalsOf(from, stepDays, compared, lookups, startAt);
  return buildSnapshotRecording({
    repo, head: head.sha, from, asOf, stepDays, calls: questions.done, compared, cut, arrivals, short: fewer || passedOver,
    history: {
      every: false, byCommit: far || steps.some(({ open, row }) => open && row !== undefined), guessed, near: whole.path !== commits, first: seen(first), latest: seen(head),
      counts: totals.map((count, ring) => count - (totals[ring - 1] ?? 0)),
      numbered: numbered.flatMap(({ count, row }) => (row ? [{ count, commit: seen(row) }] : [])),
    },
    tags: [...releases, ...dates.flat()],
  });
}
