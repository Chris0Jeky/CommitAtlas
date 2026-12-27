import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { inspect } from "node:util";
import { storyDate, storyDay, type StoryRecording } from "@commit-atlas/core/story";
import { parseStoryRecording } from "@commit-atlas/core/story-recording";
import { MOST_CALLS, readStoryFromGitHub, settleTotals, StoryReadError, type StoryReader, type StoryStore, type StoryTrouble } from "./github";
import { readRepoName } from "./name";

/* A small GitHub: a made-up history that answers the paths the reader asks, and counts them. */

const FROM = "2020-01-01";
const API = "https://api.github.com/";
const RESET = 1_900_000_000;
const PEOPLE = ["Zelda Quimby", "zelda.quimby@private.invalid", "zq-login", "Octavian Pfeffer", "octavian@private.invalid", "op-login"] as const;
const [AUTHOR, AUTHOR_EMAIL, AUTHOR_LOGIN, COMMITTER, COMMITTER_EMAIL, COMMITTER_LOGIN] = PEOPLE;

const day = (offset: number) => storyDate(storyDay(FROM) + offset);
const hash = (text: string) => createHash("sha1").update(text).digest("hex");
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

type Files = ReadonlyMap<string, string>;
interface FakeCommit {
  readonly sha: string;
  readonly index: number;
  readonly at: string;
  readonly message: string;
  readonly parents: readonly string[];
  readonly files: Files;
  readonly tree: string;
  /** Against the first parent; null is a removal. */
  readonly changes: ReadonlyMap<string, string | null>;
}
interface CommitMore { readonly remove?: readonly string[]; readonly message?: string; readonly time?: string; /** The parent; null for the first commit of a history of its own. */ readonly from?: FakeCommit | null }

class History {
  readonly commits = new Map<string, FakeCommit>();
  readonly trees = new Map<string, Files>();
  readonly tags: { name: string; sha: string }[] = [];
  readonly releases: { tag: string; date: string; draft?: boolean }[] = [];
  head: FakeCommit | undefined;

  private add(offset: number, parents: readonly FakeCommit[], changes: ReadonlyMap<string, string | null>, more: CommitMore): FakeCommit {
    const files = new Map(parents[0]?.files ?? []);
    for (const [path, blob] of changes) { if (blob === null) files.delete(path); else files.set(path, blob); }
    const tree = hash(`tree:${JSON.stringify([...files].sort())}`);
    this.trees.set(tree, files);
    const index = this.commits.size;
    const commit: FakeCommit = {
      sha: hash(`commit:${index}`), index, tree, files, changes, parents: parents.map((parent) => parent.sha),
      at: `${day(offset)}T${more.time ?? "12:00:00"}Z`, message: more.message ?? `change ${index}`,
    };
    this.commits.set(commit.sha, commit);
    return commit;
  }
  private changesOf(write: readonly string[], more: CommitMore): Map<string, string | null> {
    return new Map<string, string | null>([...write.map((path) => [path, hash(`${path}:${this.commits.size}`)] as const), ...(more.remove ?? []).map((path) => [path, null] as const)]);
  }
  /** A commit on a branch beside the main one. */
  side(offset: number, write: readonly string[], more: CommitMore = {}): FakeCommit {
    const parent = more.from === undefined ? this.head : more.from;
    return this.add(offset, parent ? [parent] : [], this.changesOf(write, more), more);
  }
  commit(offset: number, write: readonly string[] = [], more: CommitMore = {}): FakeCommit {
    return (this.head = this.side(offset, write, more));
  }
  merge(offset: number, branch: FakeCommit, more: CommitMore = {}): FakeCommit {
    return (this.head = this.add(offset, [this.head!, branch], branch.changes, { message: "Merge branch 'side'", ...more }));
  }
  all(): readonly FakeCommit[] { return [...this.commits.values()]; }
  /** The files on the main line at the end of a day. */
  stateAt(date: string): Files {
    let at = this.head;
    while (at && at.at.slice(0, 10) > date) at = this.commits.get(at.parents[0] ?? "");
    return at?.files ?? new Map();
  }
}

/** How many paths differ between the main line at the end of two days. */
function differing(before: Files, after: Files): number {
  return new Set([...before.keys(), ...after.keys()].filter((path) => before.get(path) !== after.get(path))).size;
}

interface Request { readonly url: string; readonly init: RequestInit | undefined }

class FakeGitHub {
  name = "owner/name";
  /** Former names, which GitHub redirects. */
  readonly formerly: string[] = [];
  remaining = 60;
  /** After this many answers, the reader's other pages use up the rest of the hour. */
  takenByOthersAfter = Infinity;
  override: (path: string) => Response | "offline" | undefined = () => undefined;
  heedsSignal = true;
  /** A longer file list than this is cut short, as GitHub does with a very long one. */
  mostFiles = Infinity;
  /** GitHub does not say how many commits there were by a date when the history is very long. */
  countsByDate = true;
  /** GitHub gives up on a date that lies further back than this many commits. */
  patience = Infinity;
  /** And on a page of the list that does. */
  reach = Infinity;
  readonly requests: Request[] = [];
  /** Every question that counts against the hour, answered or refused. */
  readonly asked: string[] = [];
  readonly answered: string[] = [];
  private readonly listed = new Map<string, readonly FakeCommit[]>();
  constructor(readonly history: History) {}

  readonly fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    this.requests.push({ url, init });
    if (this.heedsSignal) init?.signal?.throwIfAborted();
    assert.ok(url.startsWith(API), `asked somewhere else: ${url}`);
    const path = url.slice(API.length);
    if (path === "rate_limit") return this.reply(200, { resources: { core: { limit: 60, remaining: this.remaining, reset: RESET } } });
    this.asked.push(path);
    const other = this.override(path);
    if (other === "offline") throw new TypeError("fetch failed");
    if (other) return other;
    if (this.answered.length >= this.takenByOthersAfter) this.remaining = 0;
    if (this.remaining <= 0) return this.reply(403, { message: "API rate limit exceeded" });
    this.remaining -= 1;
    const response = this.route(new URL(url));
    if (response.ok) this.answered.push(path);
    return response;
  };

  reply(status: number, body: unknown, more: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
      status, headers: { "content-type": "application/json", "x-ratelimit-remaining": String(this.remaining), "x-ratelimit-reset": String(RESET), ...more },
    });
  }

  private route(url: URL): Response {
    const [, root, owner, name, ...rest] = url.pathname.split("/");
    if (root !== "repos" || ![this.name, ...this.formerly].some((known) => known.toLowerCase() === `${owner}/${name}`.toLowerCase())) return this.reply(404, { message: "Not Found" });
    const route = rest.join("/");
    if (route === "commits") return this.commits(url);
    if (route === "tags") return this.page(url, this.history.tags.map(({ name: tag, sha }) => ({ name: tag, commit: { sha, url: `${API}repos/${this.name}/commits/${sha}` } })));
    if (route === "releases") {
      return this.page(url, this.history.releases.map(({ tag, date, draft }) => ({
        tag_name: tag, created_at: `${date}T09:00:00Z`, draft: draft === true, author: { login: AUTHOR_LOGIN, name: AUTHOR, email: AUTHOR_EMAIL }, body: `Thanks ${AUTHOR}`,
      })));
    }
    if (route.startsWith("git/trees/")) {
      const sha = route.slice("git/trees/".length);
      const files = this.history.trees.get(sha);
      if (!files || url.searchParams.get("recursive") !== "1") return this.reply(404, { message: "Not Found" });
      const folders = [...new Set([...files.keys()].filter((path) => path.includes("/")).map((path) => path.slice(0, path.indexOf("/"))))];
      return this.reply(200, {
        sha, truncated: files.size > this.mostFiles,
        tree: [...folders.map((path) => ({ path, type: "tree", sha: hash(path) })), ...[...files].slice(0, this.mostFiles).map(([path, blob]) => ({ path, type: "blob", sha: blob }))],
      });
    }
    return this.reply(404, { message: "Not Found" });
  }

  private reachable(head: string): readonly FakeCommit[] {
    let list = this.listed.get(head);
    if (!list) {
      // As git does: from the head on, the newest of the commits whose child has been listed.
      const found = new Set<FakeCommit>();
      const next = new Set([this.history.commits.get(head)!].filter(Boolean));
      while (next.size > 0) {
        const newest = [...next].reduce((best, commit) => (commit.at > best.at || (commit.at === best.at && commit.index > best.index) ? commit : best));
        next.delete(newest); found.add(newest);
        for (const sha of newest.parents) { const parent = this.history.commits.get(sha)!; if (!found.has(parent)) next.add(parent); }
      }
      list = [...found];
      this.listed.set(head, list);
    }
    return list;
  }

  private commits(url: URL): Response {
    const query = url.searchParams;
    const since = query.get("since");
    const until = query.get("until");
    const path = query.get("path");
    const asked = query.get("sha") ?? this.history.head?.sha ?? "";
    const start = asked.startsWith("refs/tags/") ? this.history.tags.find(({ name }) => name === asked.slice("refs/tags/".length))?.sha : asked;
    if (start === undefined) return this.reply(404, { message: "Not Found" });
    if (until && this.reachable(start).filter((commit) => Date.parse(commit.at) > Date.parse(until)).length > this.patience) return this.reply(500, { message: "Server Error" });
    if ((Number(query.get("page") ?? 1) - 1) * Number(query.get("per_page") ?? 30) > this.reach) return this.reply(500, { message: "Server Error" });
    const rows = this.reachable(start).filter((commit) => (!since || Date.parse(commit.at) >= Date.parse(since))
      && (!until || Date.parse(commit.at) <= Date.parse(until))
      && (!path || (commit.parents.length < 2 && [...commit.changes.keys()].some((file) => file === path || file.startsWith(`${path}/`)))));
    return this.page(url, rows, (commit) => ({
      sha: commit.sha,
      html_url: `https://github.com/${this.name}/commit/${commit.sha}`,
      commit: {
        message: commit.message,
        author: { name: AUTHOR, email: AUTHOR_EMAIL, date: commit.at },
        committer: { name: COMMITTER, email: COMMITTER_EMAIL, date: commit.at },
        tree: { sha: commit.tree },
      },
      author: { login: AUTHOR_LOGIN }, committer: { login: COMMITTER_LOGIN },
      parents: commit.parents.map((sha) => ({ sha })),
    }));
  }

  private page<T>(url: URL, rows: readonly T[], show: (row: T) => unknown = (row) => row): Response {
    const size = Number(url.searchParams.get("per_page") ?? 30);
    const at = Number(url.searchParams.get("page") ?? 1);
    const last = Math.max(1, Math.ceil(rows.length / size));
    const to = (page: number, rel: string) => { const link = new URL(url); link.searchParams.set("page", String(page)); return `<${link.toString()}>; rel="${rel}"`; };
    const links = [...(at > 1 ? [to(at - 1, "prev"), to(1, "first")] : []), ...(at < last ? [to(at + 1, "next"), ...(this.countsByDate || !url.searchParams.has("until") ? [to(last, "last")] : [])] : [])];
    return this.reply(200, rows.slice((at - 1) * size, at * size).map(show), links.length ? { link: links.join(", ") } : {});
  }
}

/** Copies on the way in and out, as a browser's database does: a map stays a map. */
class MemoryStore implements StoryStore {
  readonly kept = new Map<string, unknown>();
  async get(key: string): Promise<unknown> { return structuredClone(this.kept.get(key)); }
  async set(key: string, value: unknown): Promise<void> { this.kept.set(key, structuredClone(value)); }
}

const read = (fake: FakeGitHub, today: string, more: Partial<StoryReader> = {}, asked = fake.name) =>
  readStoryFromGitHub(asked, { fetch: fake.fetch, today, ...more });

async function troubleOf(reading: Promise<unknown>): Promise<StoryReadError> {
  try { await reading; } catch (error) {
    assert.ok(error instanceof StoryReadError, `not a StoryReadError: ${String(error)}`);
    return error;
  }
  return assert.fail("the reading did not fail");
}
const settle = async () => { for (let turn = 0; turn < 20; turn += 1) await new Promise((done) => setImmediate(done)); };

/* Histories. */

/** 250 commits, 10 of them merges, over 500 days. `docs/` comes on day 200. */
function shortHistory(): History {
  const history = new History();
  for (let n = 0; history.commits.size < 250; n += 1) {
    const offset = n * 2;
    const file = offset >= 200 && n % 3 === 0 ? `docs/page${n % 4}.md` : `src/file${n % 9}.ts`;
    if (n % 23 === 11 && history.commits.size <= 248) history.merge(offset, history.side(offset, [file]));
    else history.commit(offset, [file], { message: `step ${n}${n % 2 ? "\n" : "\n\n"}Co-authored-by: ${AUTHOR} <${AUTHOR_EMAIL}>` });
  }
  const all = history.all();
  history.tags.push({ name: "v1.0.0", sha: all[60]!.sha }, { name: "v2.0.0", sha: all[180]!.sha });
  return history;
}
const SHORT_TODAY = day(520);

/** 3,000 commits, 30 of them merges, two a day. Four folders arrive one after another. */
function longHistory(published: "releases" | "tags" = "releases"): History {
  const history = new History();
  const folders = ["core"];
  const arriving = new Map([[600, "docs"], [1_200, "tests"], [1_800, "web"], [2_400, "tools"]]);
  for (let n = 0; history.commits.size < 3_000; n += 1) {
    const offset = Math.floor(n / 2);
    const arrives = arriving.get(n);
    if (arrives) folders.push(arrives);
    const file = `${arrives ?? folders[n % folders.length]}/file${n % 5}.ts`;
    // Branch and merge on one day, so that the main line at the end of a day is never in doubt.
    if (n % 99 === 50 && history.commits.size <= 2_998) history.merge(offset, history.side(offset, [file], { time: "10:00:00" }), { time: "11:00:00" });
    else history.commit(offset, [file]);
  }
  const all = history.all();
  for (let version = 1; version <= 8; version += 1) {
    const at = all[version * 330]!;
    history.tags.push({ name: `v${version}.0.0`, sha: at.sha });
    if (published === "releases") history.releases.push({ tag: `v${version}.0.0`, date: at.at.slice(0, 10) });
  }
  return history;
}
const LONG_TODAY = day(1_520);

/** Every ring against the truth of the made-up history. */
function assertRings(recording: StoryRecording, history: History, countMerges: boolean) {
  let before: Files = new Map();
  let touched = 0;
  recording.rings.forEach((ring, index) => {
    const start = day(index * recording.stepDays);
    const end = day((index + 1) * recording.stepDays - 1);
    const commits = history.all().filter((commit) => commit.at.slice(0, 10) >= start && commit.at.slice(0, 10) <= end && (countMerges || commit.parents.length < 2));
    assert.equal(ring.commits, commits.length, `commits of ring ${index}`);
    const after = history.stateAt(end);
    assert.equal(sum(ring.touches), differing(before, after), `files of ring ${index}`);
    touched += sum(ring.touches);
    before = after;
  });
  assert.ok(touched > 0);
}
const commitUrl = (commit: FakeCommit, name = "owner/name") => `https://github.com/${name}/commit/${commit.sha}`;
const momentsOf = (recording: StoryRecording, mark: string) => recording.moments.filter((moment) => moment.mark === mark);

/* A history read whole. */

test("a short history is read whole, with exact commit and merge counts", async () => {
  const fake = new FakeGitHub(shortHistory());
  const progress: { done: number; planned: number }[] = [];
  const recording = await read(fake, SHORT_TODAY, { store: new MemoryStore(), onProgress: (at) => progress.push(at) });

  assert.deepEqual(parseStoryRecording(recording), recording);
  assert.equal(recording.commits, 240);
  assert.equal(recording.merges, 10);
  assert.equal(recording.reading!.every, true);
  assert.equal(recording.repo, "owner/name");
  assert.equal(recording.head, fake.history.head!.sha);
  assert.deepEqual(recording.span, { from: FROM, to: SHORT_TODAY });
  assertRings(recording, fake.history, false);
  assert.doesNotMatch(recording.limitations.join(" "), /only partly read/iu);
  assert.equal(momentsOf(recording, "first")[0]!.url, commitUrl(fake.history.all()[0]!));
  assert.equal(momentsOf(recording, "latest")[0]!.url, commitUrl(fake.history.head!));
  assert.deepEqual(momentsOf(recording, "release").map((moment) => [moment.title, moment.date]), [
    ["Version 1.0.0", fake.history.all()[60]!.at.slice(0, 10)], ["Version 2.0.0", fake.history.all()[180]!.at.slice(0, 10)],
  ]);
  assert.deepEqual(fake.asked.filter((path) => /[?&]page=/u.test(path)).map((path) => /[?&]page=(\d+)/u.exec(path)![1]), ["2", "3"]);
  assert.ok(fake.asked.length <= MOST_CALLS);
  assert.ok(progress.every((at, index) => at.done <= at.planned && at.done >= (progress[index - 1]?.done ?? 0)));
});

/* A history that is counted. */

test("a long history is counted, within 48 questions, and its rings are the truth", async () => {
  const fake = new FakeGitHub(longHistory());
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() });

  assert.deepEqual(parseStoryRecording(recording), recording);
  assert.equal(recording.reading!.every, false);
  assert.equal(recording.commits, 3_000);
  assert.equal(recording.merges, 0);
  assert.ok(fake.asked.length <= MOST_CALLS, String(fake.asked.length));
  assert.ok(recording.rings.length >= 10, "a full hour buys a fine island");
  assertRings(recording, fake.history, true);
  assert.match(recording.limitations.join(" "), /Only partly read/u);
  const all = fake.history.all();
  assert.equal(momentsOf(recording, "first")[0]!.url, commitUrl(all[0]!));
  assert.equal(momentsOf(recording, "latest")[0]!.url, commitUrl(fake.history.head!));
  assert.deepEqual(momentsOf(recording, "count").map((moment) => [moment.id, moment.url]), [["count-100", commitUrl(all[99]!)], ["count-1000", commitUrl(all[999]!)]]);
  // Each folder's moment opens the first commit that changed a file in it.
  const appears = new Map(momentsOf(recording, "area").map((moment) => [moment.title, moment.url]));
  for (const folder of ["docs", "tests", "web", "tools"]) {
    const first = all.find((commit) => [...commit.changes.keys()].some((path) => path.startsWith(`${folder}/`)))!;
    assert.equal(appears.get(`${folder}/ appears`), commitUrl(first), folder);
  }
  assert.equal(momentsOf(recording, "release").length, 8);
  assert.ok(!fake.asked.some((path) => path.includes("/tags")), "releases carry their dates, so no tag is asked for");
  assert.deepEqual(momentsOf(recording, "return"), []);
});

test("without releases, a few tags are looked up for their day", async () => {
  const fake = new FakeGitHub(longHistory("tags"));
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() });
  const releases = momentsOf(recording, "release");
  assert.equal(releases.length, 5);
  for (const release of releases) {
    const tag = fake.history.tags.find((entry) => release.url!.endsWith(`/releases/tag/${entry.name}`))!;
    assert.equal(release.date, fake.history.commits.get(tag.sha)!.at.slice(0, 10), tag.name);
  }
  assert.ok(fake.asked.length <= MOST_CALLS, String(fake.asked.length));
});

test("a draft release is not a release", async () => {
  const history = longHistory();
  history.releases.push({ tag: "v9.0.0", date: day(1_450), draft: true });
  const recording = await read(new FakeGitHub(history), LONG_TODAY, { store: new MemoryStore() });
  assert.ok(!recording.moments.some((moment) => moment.title === "Version 9.0.0"));
});

/* What leaves the browser and what is kept. */

test("no author's or committer's name or address is stored or recorded", async () => {
  for (const [history, today] of [[shortHistory(), SHORT_TODAY], [longHistory(), LONG_TODAY], [longHistory("tags"), LONG_TODAY]] as const) {
    const fake = new FakeGitHub(history);
    const store = new MemoryStore();
    const recording = await read(fake, today, { store });
    const sent = await (await fake.fetch(`${API}repos/owner/name/commits?per_page=1`)).text();
    for (const person of PEOPLE) assert.ok(sent.includes(person), `the fake does send ${person}`);
    assert.ok(store.kept.size > 10);
    const everything = `${inspect(store.kept, { depth: Infinity, maxArrayLength: Infinity, maxStringLength: Infinity })}${JSON.stringify(recording)}`;
    for (const person of PEOPLE) assert.ok(!everything.includes(person), person);
    assert.ok(!everything.includes("@"));
  }
});

test("every question goes to api.github.com, without credentials", async () => {
  for (const [history, today] of [[shortHistory(), SHORT_TODAY], [longHistory("tags"), LONG_TODAY]] as const) {
    const fake = new FakeGitHub(history);
    await read(fake, today, { store: new MemoryStore() });
    assert.ok(fake.requests.length > 10);
    for (const { url, init } of fake.requests) {
      assert.ok(url.startsWith(API), url);
      assert.equal(init?.credentials, "omit", url);
      assert.equal(init?.referrerPolicy, "no-referrer", url);
      assert.deepEqual([...new Headers(init?.headers).keys()], ["accept"], url);
    }
  }
});

/* The hour. */

for (const [what, make, today, cut] of [["a listed", shortHistory, SHORT_TODAY, 12], ["a counted", longHistory, LONG_TODAY, 12]] as const) {
  test(`${what} history cut off by the hour goes on where it stopped`, async () => {
    const whole = new FakeGitHub(make());
    const expected = await read(whole, today, { store: new MemoryStore() });

    const store = new MemoryStore();
    const first = new FakeGitHub(make());
    first.takenByOthersAfter = cut;
    const trouble = await troubleOf(read(first, today, { store }));
    assert.equal(trouble.trouble, "hour");
    assert.equal(trouble.until, RESET * 1_000);
    const stopped = first.asked.length;
    await settle();
    assert.equal(first.asked.length, stopped, "nothing is asked after the reading has failed");
    assert.equal(first.answered.length, cut);
    assert.ok(stopped - cut >= 1 && stopped - cut <= 4, `only those already under way are refused, not ${stopped - cut}`);

    const second = new FakeGitHub(make());
    const recording = await read(second, today, { store });
    assert.deepEqual(recording, expected);
    assert.deepEqual(second.asked.filter((path) => first.answered.includes(path)), [], "nothing is asked twice");
    assert.deepEqual([...first.answered, ...second.asked].sort(), [...whole.asked].sort());
  });
}

test("fewer than 12 questions left refuses before spending any", async () => {
  const fake = new FakeGitHub(shortHistory());
  fake.remaining = 11;
  const trouble = await troubleOf(read(fake, SHORT_TODAY, { store: new MemoryStore() }));
  assert.equal(trouble.trouble, "hour");
  assert.equal(trouble.until, RESET * 1_000);
  assert.deepEqual(fake.asked, []);
});

test("with 12 questions left, a short history is still read within them", async () => {
  const fake = new FakeGitHub(shortHistory());
  fake.remaining = 12;
  const recording = await read(fake, SHORT_TODAY, { store: new MemoryStore() });
  assert.equal(recording.commits, 240);
  assert.ok(fake.asked.length <= 12, String(fake.asked.length));
});

test("a cut-off reading with no question left refuses, and with one left goes on", async () => {
  const store = new MemoryStore();
  const first = new FakeGitHub(shortHistory());
  first.takenByOthersAfter = 12;
  await troubleOf(read(first, SHORT_TODAY, { store }));

  const none = new FakeGitHub(shortHistory());
  none.remaining = 0;
  assert.equal((await troubleOf(read(none, SHORT_TODAY, { store }))).trouble, "hour");
  assert.deepEqual(none.asked, []);

  const one = new FakeGitHub(shortHistory());
  one.remaining = 1;
  assert.equal((await troubleOf(read(one, SHORT_TODAY, { store }))).trouble, "hour");
  assert.equal(one.answered.length, 1, "the one question left is used");
});

test("a long history with 12 questions left is either read within them or refused before any is spent", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.remaining = 12;
  const outcome = await read(fake, LONG_TODAY, { store: new MemoryStore() }).then(() => "read", (error: StoryReadError) => error.trouble);
  assert.ok(outcome === "read" || fake.asked.length === 0, `ended in "${outcome}" after ${fake.answered.length} answers were spent`);
});

test("a reading begun with part of an hour goes on with the same questions", async () => {
  const whole = new FakeGitHub(longHistory());
  whole.remaining = 30;
  const expected = await read(whole, LONG_TODAY, { store: new MemoryStore() });

  const store = new MemoryStore();
  const first = new FakeGitHub(longHistory());
  first.remaining = 30;
  first.takenByOthersAfter = 12;
  assert.equal((await troubleOf(read(first, LONG_TODAY, { store }))).trouble, "hour");

  const second = new FakeGitHub(longHistory());
  const recording = await read(second, LONG_TODAY, { store });
  assert.deepEqual(second.asked.filter((path) => !whole.asked.includes(path)), [], "questions the reading never needed");
  assert.deepEqual(recording, expected);
});

test("the recording says how many questions GitHub was really asked", async () => {
  const fake = new FakeGitHub(shortHistory());
  const recording = await read(fake, SHORT_TODAY, { store: new MemoryStore() });
  assert.equal(recording.reading!.calls, fake.asked.length);
});

test("without a store, a reading asks no question twice", async () => {
  const fake = new FakeGitHub(shortHistory());
  await read(fake, SHORT_TODAY);
  assert.deepEqual(fake.asked.filter((path, index) => fake.asked.indexOf(path) !== index), []);
});

test("without a store, a reading still takes at most 48 questions", async () => {
  const fake = new FakeGitHub(longHistory("tags"));
  await read(fake, LONG_TODAY);
  assert.ok(fake.asked.length <= MOST_CALLS, `${fake.asked.length} questions`);
});

test("after the first failure a reading says nothing more, while answers on their way are still kept", async () => {
  for (const fail of ["offline", "hour"] as const) {
    const history = shortHistory();
    for (let n = 0; n < 900; n += 1) history.commit(510, ["src/a.ts"]);
    const fake = new FakeGitHub(history);
    const store = new MemoryStore();
    let ended = false; let asked = 0;
    const late: string[] = [];
    const release: (() => void)[] = [];
    const slow: typeof fetch = async (input, init) => {
      const path = String(input);
      if (!/[?&]page=/u.test(path)) return fake.fetch(input, init);
      asked += 1;
      if (asked === 4) {
        if (fail === "offline") throw new TypeError("fetch failed");
        return fake.reply(403, {}, { "retry-after": "60" });
      }
      await new Promise<void>((go) => { release.push(go); });
      return fake.fetch(input, init);
    };
    const trouble = await troubleOf(readStoryFromGitHub(fake.name, { fetch: slow, today: SHORT_TODAY, store, onProgress: ({ doing }) => { if (ended) late.push(doing); } }));
    ended = true;
    assert.equal(trouble.trouble, fail);
    const before = store.kept.size; const known = asked;
    release.forEach((go) => { go(); });
    await settle();
    assert.deepEqual(late, [], fail);
    assert.equal(asked, known, "nothing more is asked");
    assert.ok(release.length > 0 && store.kept.size === before + release.length, "what was on its way is kept");
  }
});

test("a reading with few questions left says that it is coarser, and only then", async () => {
  for (const [make, today] of [[shortHistory, SHORT_TODAY], [longHistory, LONG_TODAY]] as const) {
    for (const [left, short] of [[14, true], [60, false]] as const) {
      const fake = new FakeGitHub(make());
      fake.remaining = left;
      assert.equal((await read(fake, today)).reading!.short, short, `${left} left`);
    }
  }
});

test("a small repository that loses nothing to a short hour is not called coarse", async () => {
  const history = new History();
  for (let n = 0; n < 4; n += 1) history.commit(n * 30, ["src/a.ts"]);
  const fake = new FakeGitHub(history);
  fake.remaining = 12;
  assert.equal((await read(fake, day(100))).reading!.short, false);
});

test("a subject with an address in it is not kept, not even for resuming", async () => {
  const history = shortHistory();
  history.commit(504, ["src/a.ts"], { message: "Ask jane@example.invalid first" });
  history.commit(505, ["src/a.ts"], { message: "Ask\rjane@example.invalid\u2028first" });
  const store = new MemoryStore();
  const recording = await read(new FakeGitHub(history), SHORT_TODAY, { store });
  assert.doesNotMatch(inspect([store.kept, recording], { depth: Infinity, maxArrayLength: Infinity }), /jane/u);
});

test("the first of each older major version is found by its name, and one that never was costs nothing but the question", async () => {
  const history = longHistory("tags");
  const all = history.all();
  // GitHub lists the newest hundred releases, all of the ninth and tenth major version.
  for (let minor = 0; minor < 100; minor += 1) history.releases.push({ tag: `v${minor < 50 ? 10 : 9}.${minor % 50}.0`, date: day(1_500 - minor) });
  history.tags.splice(4, 1); // no v5.0.0
  const fake = new FakeGitHub(history);
  const store = new MemoryStore();
  const recording = await read(fake, LONG_TODAY, { store });
  const named = fake.asked.filter((path) => path.includes("refs/tags/")).map((path) => /refs\/tags\/([^&]+)/u.exec(path)![1]);
  assert.deepEqual(named, ["v1.0.0", "v2.0.0", "v4.0.0", "v5.0.0", "v7.0.0"]);
  const versions = momentsOf(recording, "release").map(({ title }) => title);
  for (const version of ["1.0.0", "2.0.0", "4.0.0", "7.0.0"]) assert.ok(versions.includes(`Version ${version}`), `${version} in ${versions.join()}`);
  assert.ok(!versions.includes("Version 5.0.0"));
  assert.equal(momentsOf(recording, "release").find(({ title }) => title === "Version 1.0.0")!.date, all[330]!.at.slice(0, 10));
  assert.ok(fake.asked.length <= MOST_CALLS);
});

test("versions that are listed are told, however many older ones never were", async () => {
  const history = longHistory("tags");
  history.tags.splice(0, 5);
  assert.deepEqual(history.tags.map(({ name }) => name), ["v6.0.0", "v7.0.0", "v8.0.0"]);
  const recording = await read(new FakeGitHub(history), LONG_TODAY, { store: new MemoryStore() });
  assert.deepEqual(momentsOf(recording, "release").map(({ title }) => title), ["Version 6.0.0", "Version 7.0.0", "Version 8.0.0"]);
  // With one place left for a tag, it goes to one that exists.
  const short = new FakeGitHub(history);
  short.remaining = 25;
  assert.equal(momentsOf(await read(short, LONG_TODAY), "release").length, 1);
});

/* What GitHub may answer. */

const refusals: readonly [string, number, Record<string, string>, StoryTrouble][] = [
  ["no such repository", 404, {}, "missing"],
  ["an empty repository", 409, {}, "empty"],
  ["a repository taken down", 451, {}, "refused"],
  ["a repository GitHub will not show", 403, {}, "refused"],
  ["another error", 422, {}, "offline"],
];
for (const [what, status, headers, expected] of refusals) {
  test(`${what} (${status}) is reported as "${expected}"`, async () => {
    const fake = new FakeGitHub(shortHistory());
    fake.override = () => fake.reply(status, { message: "no" }, headers);
    assert.equal((await troubleOf(read(fake, SHORT_TODAY))).trouble, expected);
    assert.equal(fake.asked.length, 1);
  });
}

for (const [status, headers] of [[429, { "retry-after": "120" }], [403, { "retry-after": "120" }]] as const) {
  test(`${status} with retry-after says when to come back`, async () => {
    const fake = new FakeGitHub(shortHistory());
    fake.override = () => fake.reply(status, { message: "slow down" }, headers);
    const before = Date.now();
    const trouble = await troubleOf(read(fake, SHORT_TODAY));
    assert.equal(trouble.trouble, "hour");
    assert.ok(trouble.until! >= before + 120_000 && trouble.until! <= Date.now() + 120_000);
  });
}

test("429 without retry-after waits for the hour's reset", async () => {
  const fake = new FakeGitHub(shortHistory());
  fake.override = () => fake.reply(429, { message: "slow down" });
  const trouble = await troubleOf(read(fake, SHORT_TODAY));
  assert.deepEqual([trouble.trouble, trouble.until], ["hour", RESET * 1_000]);
});

test("a tree GitHub cuts short is too large, not a small project", async () => {
  const fake = new FakeGitHub(shortHistory());
  fake.override = (path) => (path.includes("/git/trees/") ? fake.reply(200, { truncated: true, tree: [{ path: "a", type: "blob", sha: "b" }] }) : undefined);
  assert.equal((await troubleOf(read(fake, SHORT_TODAY, { store: new MemoryStore() }))).trouble, "large");
});

/** The rings up to the last whole file list, step by step or shared out between two lists, and none after it. */
function assertCut(recording: StoryRecording, history: History, countMerges: boolean) {
  const { filesTo } = recording.reading!;
  assert.ok(filesTo && filesTo < recording.span.to);
  let touched = 0;
  recording.rings.forEach((ring, index) => {
    const start = day(index * recording.stepDays); const end = day((index + 1) * recording.stepDays - 1);
    const commits = history.all().filter((commit) => commit.at.slice(0, 10) >= start && commit.at.slice(0, 10) <= end && (countMerges || commit.parents.length < 2));
    assert.equal(ring.commits, commits.length, `commits of ring ${index}`);
    if (end > filesTo) assert.deepEqual(ring.touches, [], `nothing is claimed about ring ${index}`);
    touched += sum(ring.touches);
  });
  // At least the files there are on the last day, and no more than every change there was.
  assert.ok(touched >= history.stateAt(filesTo).size);
  assert.ok(touched <= sum(history.all().filter((commit) => commit.at.slice(0, 10) <= filesTo).map((commit) => commit.changes.size)));
  for (const chapter of recording.chapters) if (chapter.to > filesTo) assert.doesNotMatch(chapter.line, /change/u);
  assert.match(recording.limitations.join(" "), /longer than GitHub hands over in one piece/u);
}

test("a project whose file list is cut short today is compared as far as the list was whole", async () => {
  const { size } = longHistory().head!.files;
  for (const mostFiles of [5, 9, size - 4, size - 1]) {
    const fake = new FakeGitHub(longHistory());
    fake.mostFiles = mostFiles;
    const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() });
    assert.deepEqual(parseStoryRecording(recording), recording);
    assert.equal(recording.commits, 3_000);
    assert.equal(recording.rings.length, 19, "every step is counted, though few file lists are read");
    assertCut(recording, fake.history, true);
    const lists = fake.asked.filter((path) => path.includes("/git/trees/")).length;
    assert.ok(lists <= 6, `${lists} file lists`);
    assert.ok(fake.asked.length <= MOST_CALLS);
    // The last whole list that was found stands close to the day the list grew too long.
    const grown = fake.history.all().find((commit) => commit.files.size > mostFiles)!.at.slice(0, 10);
    const { filesTo } = recording.reading!;
    assert.ok(filesTo! < grown && storyDay(grown) - storyDay(filesTo!) <= 3 * recording.stepDays, `${filesTo} for ${grown}`);
  }
});

test("a listed history with a file list cut short keeps every commit", async () => {
  const history = shortHistory();
  history.commit(511, Array.from({ length: 40 }, (_, n) => `vendor/file${n}.ts`));
  const fake = new FakeGitHub(history);
  fake.mostFiles = 39;
  const recording = await read(fake, SHORT_TODAY, { store: new MemoryStore() });
  assert.deepEqual(parseStoryRecording(recording), recording);
  assert.equal(recording.reading!.every, true);
  assertCut(recording, history, false);
});

test("where GitHub does not count by date, the commits are counted up to the newest of that date", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.countsByDate = false;
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() });
  assert.equal(recording.commits, 3_000);
  const { counted } = recording.reading!;
  assert.ok(counted! >= 10 && counted! < recording.rings.length, String(counted));
  // The steps that were counted are the truth; the others share what lies between.
  let sofar = 0; let truths = 0;
  recording.rings.forEach((ring, index) => {
    sofar += ring.commits;
    if (sofar === fake.history.all().filter((commit) => commit.at.slice(0, 10) <= day((index + 1) * recording.stepDays - 1)).length) truths += 1;
    assert.ok(ring.commits > 0, "no silence is made up");
  });
  assert.ok(truths >= counted!);
  assert.ok(fake.asked.length <= MOST_CALLS, "the second question for each date is taken from the file lists");
  assert.match(recording.limitations.join(" "), /does not count a history this long by date/u);
});

test("whatever is left of the hour, a very large project is read within it", async () => {
  for (const history of [shortHistory(), longHistory()]) {
    for (let left = 12; left <= 48; left += 3) {
      const fake = new FakeGitHub(history);
      fake.remaining = left; fake.mostFiles = history.head!.files.size - 1;
      const trouble = await read(fake, history.commits.size > 1_000 ? LONG_TODAY : SHORT_TODAY).then(() => null, (error: StoryReadError) => error.trouble ?? error.stack);
      assert.equal(trouble, null, `${left} left`);
      assert.ok(fake.asked.length <= left, `${fake.asked.length} of ${left}`);
    }
  }
});

test("a very large project ends within the hour, also without totals and with failing searches", async () => {
  const history = longHistory();
  const { size } = history.head!.files;
  for (const far of [Infinity, 1_000]) for (const mostFiles of [Infinity, size - 1]) for (let left = 12; left <= 60; left += 4) {
    const fake = new FakeGitHub(history);
    fake.remaining = left; fake.mostFiles = mostFiles; fake.countsByDate = false;
    fake.override = (path) => {
      if (!path.includes("&path=")) return undefined;
      if (fake.remaining <= 0) return fake.reply(403, { message: "API rate limit exceeded" });
      fake.remaining -= 1;
      return fake.reply(500, { message: "Server Error" });
    };
    const recording = await read(fake, LONG_TODAY, { far });
    assert.equal(recording.commits, 3_000);
    assert.ok(fake.asked.length <= Math.min(left, MOST_CALLS), `${fake.asked.length} of ${left}`);
    assert.ok(recording.rings.every(({ commits }) => commits > 0), "no silence is made up");
  }
});

test("a network failure is reported as offline, at the start or in the middle", async () => {
  for (const broken of ["per_page=100", "/git/trees/", "page=2"]) {
    const fake = new FakeGitHub(shortHistory());
    fake.override = (path) => (path.includes(broken) ? "offline" : undefined);
    assert.equal((await troubleOf(read(fake, SHORT_TODAY))).trouble, "offline", broken);
  }
  const fake = new FakeGitHub(shortHistory());
  const down: typeof fetch = async () => { throw new TypeError("fetch failed"); };
  assert.equal((await troubleOf(readStoryFromGitHub(fake.name, { fetch: down, today: SHORT_TODAY }))).trouble, "offline");
});

test("one 502 is asked again; two are reported", async () => {
  const fine = await read(new FakeGitHub(shortHistory()), SHORT_TODAY, { store: new MemoryStore() });
  const once = new FakeGitHub(shortHistory());
  let failed = false;
  once.override = () => { if (failed) return undefined; failed = true; return once.reply(502, { message: "bad gateway" }); };
  assert.deepEqual(await read(once, SHORT_TODAY, { store: new MemoryStore() }), fine);
  assert.equal(once.asked[0], once.asked[1]);

  const twice = new FakeGitHub(shortHistory());
  twice.override = () => twice.reply(502, { message: "bad gateway" });
  assert.equal((await troubleOf(read(twice, SHORT_TODAY))).trouble, "busy");
  assert.equal(twice.asked.length, 2);
});

test("a renamed repository is told by GitHub's own spelling", async () => {
  for (const make of [shortHistory, longHistory]) {
    const fake = new FakeGitHub(make());
    fake.name = "New-Owner/NewName";
    fake.formerly.push("old-owner/old-name");
    const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() }, "old-owner/old-name");
    assert.equal(recording.repo, "New-Owner/NewName");
    assert.ok(recording.moments.every((moment) => moment.url!.startsWith("https://github.com/New-Owner/NewName/")));
    assert.ok(fake.asked.slice(1).every((path) => path.startsWith("repos/New-Owner/NewName/")));
  }
});

test("an aborted signal stops the reading before it asks anything that counts", async () => {
  const fake = new FakeGitHub(shortHistory());
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(read(fake, SHORT_TODAY, { signal: controller.signal }), { name: "AbortError" });
  assert.deepEqual(fake.asked, []);
});

test("a signal aborted on the way stops the reading, even if a request does not heed it", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.heedsSignal = false;
  const controller = new AbortController();
  const reading = read(fake, LONG_TODAY, { signal: controller.signal, onProgress: ({ done }) => { if (done === 6) controller.abort(); } });
  await assert.rejects(reading, { name: "AbortError" });
  await settle();
  assert.ok(fake.asked.length >= 6 && fake.asked.length <= 10, String(fake.asked.length));
  assert.ok(fake.requests.every(({ init }) => init?.signal === controller.signal));
});

/* Days. */

test("a clock set ahead does not put a commit after today", async () => {
  const history = new History();
  history.commit(0, ["src/a.ts"]);
  history.commit(400, ["src/b.ts"]);
  const recording = await read(new FakeGitHub(history), day(100), { store: new MemoryStore() });
  assert.deepEqual(recording.span, { from: FROM, to: day(100) });
  assert.equal(recording.moments.find((moment) => moment.url === commitUrl(history.head!))!.date, day(100));
});

/** 920 days, so a step is ten days. `docs/` arrives on the first day of step 30 and `tools/` on its last. */
function arrivingHistory(busyDocs: number) {
  const history = new History();
  history.commit(0, ["src/a.ts", "src/b.ts", "README.md"]);
  for (const offset of [100, 200, 290]) history.commit(offset, ["src/a.ts"]);
  const docs = history.commit(300, ["docs/x.md"], { time: "00:00:00" });
  history.commit(300, ["docs/y.md"], { time: "00:00:01" });
  for (let n = 0; n < busyDocs; n += 1) history.commit(301 + (n % 5), ["docs/x.md"], { time: `13:00:${String(n % 60).padStart(2, "0")}` });
  const tools = history.commit(309, ["tools/run.sh"], { time: "23:59:59" });
  for (const offset of [500, 700, 919]) history.commit(offset, ["src/b.ts"]);
  return { history, docs, tools };
}

test("an area's first commit is found on the first and the last day it can be on", async () => {
  const { history, docs, tools } = arrivingHistory(0);
  const recording = await read(new FakeGitHub(history), day(919), { store: new MemoryStore() });
  assert.equal(recording.stepDays, 10);
  const appears = Object.fromEntries(momentsOf(recording, "area").map((moment) => [moment.title, [moment.date, moment.url]]));
  assert.deepEqual(appears, { "docs/ appears": [day(300), commitUrl(docs)], "tools/ appears": [day(309), commitUrl(tools)] });
  assert.deepEqual(recording.areas.filter((area) => ["docs/", "tools/"].includes(area.label)).map((area) => area.since).sort(), [day(300), day(309)]);
});

test("an area whose first commit is on an unread page gets no moment", async () => {
  const { history, tools } = arrivingHistory(120);
  const recording = await read(new FakeGitHub(history), day(919), { store: new MemoryStore() });
  assert.deepEqual(momentsOf(recording, "area").map((moment) => moment.url), [commitUrl(tools)]);
  assert.equal(recording.areas.find((area) => area.label === "docs/")!.since, day(309));
});

test("a removed file is a changed file", async () => {
  const history = new History();
  history.commit(0, ["src/old.ts", "src/a.ts"]);
  history.commit(50, [], { remove: ["src/old.ts"] });
  const recording = await read(new FakeGitHub(history), day(50), { store: new MemoryStore() });
  assert.equal(sum(recording.rings.at(-1)!.touches), 1);
  assertRings(recording, history, false);
});

test("a removed file is a changed file, whatever it is called", async () => {
  const history = new History();
  history.commit(0, ["constructor", "src/a.ts"]);
  history.commit(50, [], { remove: ["constructor"] });
  const recording = await read(new FakeGitHub(history), day(50), { store: new MemoryStore() });
  assertRings(recording, history, false);
});

test("a counted history can meet a branch that is merged later, and says so", async () => {
  const history = new History();
  let branch: FakeCommit | undefined;
  // Two commits a day for 1,900 days; in each step of 100 days the main line changes one file of its own.
  for (let offset = 0; offset < 1_900; offset += 1) {
    for (let n = 0; n < 2; n += 1) history.commit(offset, [`core/step${Math.floor(offset / 100)}.ts`]);
    if (offset === 50) branch = history.head;
    // Work on a branch from day 50, committed on the last day of the fifth step and merged two days later.
    if (offset === 499) branch = history.side(499, ["core/feature.ts"], { from: branch, time: "23:00:00" });
    if (offset === 501) history.merge(501, branch!);
  }
  history.releases.push({ tag: "v1.0.0", date: day(1_000) });
  const recording = await read(new FakeGitHub(history), day(1_899), { store: new MemoryStore() });
  assert.equal(recording.stepDays, 100);
  assert.equal(recording.reading!.every, false);
  // GitHub answers with the newest commit of that day, and does not say which branch it stood on.
  assert.deepEqual([4, 5, 6].map((ring) => sum(recording.rings[ring]!.touches)), [5, 6, 1]);
  assert.ok(recording.limitations.some((line) => line.includes("a branch that was merged later")));
});

test("a commit that came from another project's history is no comparison", async () => {
  const history = new History();
  let other: FakeCommit | undefined;
  for (let offset = 0; offset < 1_900; offset += 1) {
    for (let n = 0; n < 2; n += 1) history.commit(offset, [`core/step${Math.floor(offset / 100)}.ts`, `docs/step${Math.floor(offset / 100)}.md`]);
    // The other project holds one file of its own, and none of these.
    if (offset === 1_099) other = history.side(1_099, ["viewer.tcl"], { time: "23:00:00", remove: [...history.head!.files.keys()] });
    if (offset === 1_101) history.merge(1_101, { ...other!, changes: new Map([["viewer.tcl", "0"]]) });
  }
  history.releases.push({ tag: "v1.0.0", date: day(1_000) });
  const recording = await read(new FakeGitHub(history), day(1_899), { store: new MemoryStore() });
  assert.equal(recording.reading!.compared, 18, "one of nineteen dates is left out");
  const [tenth, eleventh] = [10, 11].map((ring) => sum(recording.rings[ring]!.touches));
  assert.ok(tenth! + eleventh! > 0 && tenth! + eleventh! <= 5, "what the two steps changed is shared between them");
});

test("a latest commit dated before the first one, and a first commit from 1970, still give a recording", async () => {
  for (const [first, last] of [[300, 100], [-18_000, 960]] as const) {
    const history = new History();
    history.commit(first, ["src/a.ts"]);
    for (let n = 0; n < 2_600; n += 1) history.commit(300 + Math.floor(n / 4), [`src/f${n % 40}.ts`]);
    history.commit(last, ["src/z.ts"]);
    const recording = await read(new FakeGitHub(history), day(1_000), { store: new MemoryStore() });
    assert.ok(recording.stepDays <= 3_660);
    assert.equal(recording.reading!.every, false);
  }
});

test("releases that name no version leave the tags to say which there were", async () => {
  const history = longHistory("tags");
  history.releases.push({ tag: "nightly", date: day(900) });
  const recording = await read(new FakeGitHub(history), LONG_TODAY, { store: new MemoryStore() });
  assert.ok(momentsOf(recording, "release").length >= 3);
});

test("whatever is left of the hour, a reading that begins also ends", async () => {
  for (const make of [() => shortHistory(), () => longHistory(), () => longHistory("tags")]) {
    const history = make();
    for (let left = 12; left <= 48; left += 1) {
      const fake = new FakeGitHub(history);
      fake.remaining = left;
      await read(fake, history.commits.size > 1_000 ? LONG_TODAY : SHORT_TODAY);
      assert.ok(fake.asked.length <= left, `${fake.asked.length} of ${left}`);
    }
  }
});

/* Names. */

test("a repository is read from a name, an address or a clone line", () => {
  for (const typed of [
    "owner/name", "  owner/name  ", "owner/name/", "owner/name.git", "owner/name.git/",
    "https://github.com/owner/name", "http://www.github.com/owner/name/", "github.com/owner/name", "HTTPS://GitHub.com/owner/name",
    "https://github.com/owner/name/tree/main/src?tab=readme#top", "https://github.com/owner/name?tab=readme", "https://github.com/owner/name#readme",
    "https://github.com/owner/name.git", "git@github.com:owner/name.git", "git@github.com:owner/name",
  ]) assert.equal(readRepoName(typed), "owner/name", typed);
  assert.equal(readRepoName("Some-Org/dot.files_2"), "Some-Org/dot.files_2");
});

test("hostile or unfinished input is no repository", () => {
  for (const typed of [
    "", "   ", "owner", "owner/", "/name", "https://github.com/", "https://github.com/owner", "owner/.", "owner/..", "../name", "owner/.git",
    "owner/name%2F..", "owner/na me", "own er/name", "-owner/name", `${"o".repeat(40)}/name`, `owner/${"n".repeat(101)}`,
    "https://evil.example/owner/name", "evil.example/owner", "github.com.evil.example/owner/name", "git@evil.example:owner/name",
    "javascript:alert(1)", "owner\\name", "owner/name\nHost: evil.example", "<script>/x", "owner/name@evil.example",
  ]) assert.equal(readRepoName(typed), null, JSON.stringify(typed));
});

test("a name that is none is refused without a single request", async () => {
  const fake = new FakeGitHub(shortHistory());
  assert.equal((await troubleOf(read(fake, SHORT_TODAY, {}, "https://evil.example/owner/name"))).trouble, "name");
  assert.deepEqual(fake.requests, []);
});

test("a story does without an area's first commit when GitHub fails to look for it", async () => {
  const fake = new FakeGitHub(longHistory());
  const store = new MemoryStore();
  fake.override = (path) => (path.includes("&path=docs") ? fake.reply(500, { message: "Server Error" }) : undefined);
  const recording = await read(fake, LONG_TODAY, { store });
  assert.deepEqual(momentsOf(recording, "area").map(({ title }) => title).sort(), ["tests/ appears", "tools/ appears", "web/ appears"]);
  assert.ok(![...store.kept.keys()].some((key) => key.includes("&path=docs")), "the failure is not kept as an answer");
});

/* Counts of a very long history. */

test("a history too long to go back from its end is asked from one date to the next", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.patience = 400;
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
  assertRings(recording, fake.history, true);
  assert.equal(recording.reading!.counted, undefined, "every date was counted");
  assert.ok(fake.asked.length <= MOST_CALLS);
  // An area's first commit is looked for from the date it was seen, not from the end.
  assert.ok(fake.asked.filter((path) => path.includes("&path=")).every((path) => !path.includes(fake.history.head!.sha) || path.includes(`until=${LONG_TODAY}`)));
  assert.equal(momentsOf(recording, "area").length, 4);
});

test("a first commit too far back for one question is found from a commit halfway", async () => {
  const history = longHistory();
  const fake = new FakeGitHub(history);
  fake.reach = 1_700;
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
  assertRings(recording, history, true);
  const plain = await read(new FakeGitHub(history), LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
  assert.equal(recording.span.from, plain.span.from);
  assert.equal(momentsOf(recording, "first")[0]!.title, "The earliest commit found");
  assert.ok(recording.limitations.some((line) => line.includes("about halfway")));
  assert.equal(momentsOf(plain, "first")[0]!.title, "The first commit");
  assert.equal(recording.commits, plain.commits);
  assert.ok(fake.asked.length <= MOST_CALLS);
  assert.equal(fake.asked.filter((path) => path.endsWith("&per_page=100&page=30")).length, 1, "the page that failed is not asked again");
  assert.deepEqual(fake.asked.filter((path) => path.includes("&per_page=1&page=")).map((path) => path.split("&page=")[1]), ["1500"], "nor the numbered commits beside it");
});

test("with few questions left the way over a commit halfway ends in the next hour", async () => {
  const history = longHistory();
  const store = new MemoryStore();
  const fake = new FakeGitHub(history);
  fake.reach = 1_700; fake.remaining = 12;
  const first = await read(fake, LONG_TODAY, { store, far: 1_000 }).catch((error: StoryReadError) => error);
  assert.equal((first as StoryReadError).trouble, "hour");
  assert.equal(fake.asked.length, 3, "it stops before it spends more");
  fake.remaining = 60;
  const recording = await read(fake, LONG_TODAY, { store, far: 1_000 });
  assert.equal(recording.commits, 3_000);
  assert.equal(recording.span.from, FROM);
  assert.equal(recording.reading!.short, false);
  assert.equal(fake.asked.filter((path) => path.endsWith("&per_page=100&page=30")).length, 1, "what was out of reach is not asked again");
});

test("cut off anywhere on the way over a commit halfway, a reading goes on with the same plan", async () => {
  const history = longHistory();
  for (const remaining of [41, 60]) {
    const github = () => { const fake = new FakeGitHub(history); fake.reach = 1_700; fake.remaining = remaining; return fake; };
    const whole = github();
    const straight = await read(whole, LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
    assert.ok(whole.answered.length > 30);
    for (let stop = 3; stop < whole.answered.length; stop += 1) {
      const store = new MemoryStore();
      const fake = github();
      fake.takenByOthersAfter = stop;
      assert.equal((await troubleOf(read(fake, LONG_TODAY, { store, far: 1_000 }))).trouble, "hour", `after ${stop}`);
      fake.takenByOthersAfter = Infinity; fake.remaining = 60;
      assert.deepEqual(await read(fake, LONG_TODAY, { store, far: 1_000 }), straight, `after ${stop} of ${remaining}`);
      assert.equal(new Set(fake.answered).size, fake.answered.length, "nothing answered is asked twice");
    }
  }
});

test("a small plan from an hour that has passed is made anew at once", async () => {
  const store = new MemoryStore();
  await store.set("budget", 15);
  const fake = new FakeGitHub(longHistory());
  fake.reach = 1_700;
  const recording = await read(fake, LONG_TODAY, { store, far: 1_000 });
  assert.equal(recording.reading!.short, false);
  assert.ok(fake.asked.length <= MOST_CALLS);
});

test("any number of questions left is enough for the way over a commit halfway, or waits for the hour", async () => {
  const history = longHistory("tags");
  for (const mostFiles of [Infinity, history.head!.files.size - 1]) for (const reach of [1_700, 1_300]) for (let left = 12; left <= 60; left += 1) {
    const fake = new FakeGitHub(history);
    fake.mostFiles = mostFiles; fake.reach = reach; fake.remaining = left;
    const trouble = await read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 }).then(() => null, (error: StoryReadError) => error.trouble ?? error.stack);
    assert.equal(trouble, reach === 1_300 ? (left < 19 ? "hour" : "busy") : left < 19 ? "hour" : null, `${left} left, reach ${reach}`);
    assert.ok(fake.asked.length <= Math.min(left, MOST_CALLS), `${fake.asked.length} of ${left}`);
  }
});

test("one passing error on the last page of a long history changes nothing", async () => {
  const history = longHistory();
  const fine = await read(new FakeGitHub(history), LONG_TODAY, { store: new MemoryStore(), slow: 1_000 });
  assert.equal(momentsOf(fine, "first")[0]!.title, "The first commit");
  const once = new FakeGitHub(history);
  let failures = 0;
  once.override = (path) => (path.endsWith("&per_page=100&page=30") && (failures += 1) === 1 ? once.reply(502, { message: "bad gateway" }) : undefined);
  assert.deepEqual(await read(once, LONG_TODAY, { store: new MemoryStore(), slow: 1_000 }), fine);
  assert.equal(failures, 2);
});

test("a commit halfway that belongs to another project is passed over", async () => {
  const history = new History();
  let other: FakeCommit | undefined;
  history.commit(0, ["README.md"], { time: "08:00:00" });
  for (let n = 0; n < 3_000; n += 1) {
    history.commit(Math.floor(n / 2), [`core/f${n % 30}.ts`]);
    if (n === 1_499) other = history.side(749, ["viewer.tcl"], { from: null, time: "13:00:00" });
    if (n === 1_510) history.merge(755, other!);
  }
  const fake = new FakeGitHub(history);
  fake.reach = 1_900;
  // Exactly the commit in the middle of the list is the stranger.
  const listed = [...history.all()].sort((a, b) => (a.at < b.at || (a.at === b.at && a.index < b.index) ? 1 : -1));
  assert.equal(listed[Math.round(listed.length / 2) - 1]!.sha, other!.sha);
  const recording = await read(fake, day(1_499), { store: new MemoryStore(), far: 1_000 });
  assert.equal(recording.span.from, FROM);
  assert.equal(recording.commits, 3_003);
  assert.equal(recording.moments[0]!.date, FROM);
});

test("when the first commit is out of reach also from halfway, the reader is told that GitHub gave up", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.reach = 900;
  const trouble = await troubleOf(read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 }));
  assert.equal(trouble.trouble, "busy");
  assert.ok(fake.asked.length < 12, "it stops soon");
});

test("a date GitHub gives up on is not known, and is no silence", async () => {
  const fake = new FakeGitHub(longHistory());
  let dates = 0;
  fake.override = (path) => (path.includes("&until=") && !path.includes("&path=") && (dates += 1) % 5 === 3 ? fake.reply(500, { message: "Server Error" }) : undefined);
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
  assert.equal(recording.commits, 3_000);
  assert.ok(recording.reading!.counted! < recording.rings.length);
  assert.ok(recording.rings.every(({ commits, touches }) => commits > 0 && sum(touches) > 0), "its commits and its files are shared out");
  assert.deepEqual(momentsOf(recording, "quiet"), []);
});

test("when GitHub gives up on every date, the story still has its first, its last and its total", async () => {
  const fake = new FakeGitHub(longHistory());
  fake.override = (path) => (path.includes("&until=") ? fake.reply(500, { message: "Server Error" }) : undefined);
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore(), far: 1_000 });
  assert.equal(recording.commits, 3_000);
  assert.equal(recording.reading!.counted, 1);
  assert.ok(recording.rings.every(({ commits }) => commits > 0));
  assert.equal(fake.asked.filter((path) => path.includes("&until=")).length, 2, "it does not go on asking in vain");
});

test("a commit of another project on the way back does not lead the reading astray", async () => {
  const history = new History();
  let other: FakeCommit | undefined;
  for (let offset = 0; offset < 1_900; offset += 1) {
    for (let n = 0; n < 2; n += 1) history.commit(offset, [`core/f${offset % 30}.ts`]);
    // On the last day of a step stands the newest commit of a project with a history of its own, merged two days later.
    if (offset === 1_000) other = history.side(1_000, ["viewer.tcl"], { from: null });
    if (offset === 1_099) other = history.side(1_099, ["viewer.tcl"], { from: other!, time: "23:00:00" });
    if (offset === 1_101) history.merge(1_101, other!);
  }
  history.releases.push({ tag: "v1.0.0", date: day(1_000) });
  const recording = await read(new FakeGitHub(history), day(1_899), { store: new MemoryStore(), far: 1_000 });
  assert.equal(recording.stepDays, 100);
  recording.rings.forEach(({ commits }, ring) => { assert.ok(commits >= 200 && commits <= 205, `${commits} in ring ${ring}`); });
});

test("a count that is missing or fell back is no silence: the next rise is shared among its steps", () => {
  const steps = (...list: [number | null, string, boolean?][]) => settleTotals(list.map(([count, sha, sure = false]) => ({ count, sha, sure }))).totals;
  assert.deepEqual(steps([10, "a"], [4, "b"], [40, "c"], [50, "d", true]), [10, 25, 40, 50]);
  assert.deepEqual(steps([10, "a"], [null, "b"], [null, "c"], [100, "d", true]), [10, 40, 70, 100]);
  assert.deepEqual(steps([null, "a"], [30, "b"], [31, "c", true]), [15, 30, 31], "also at the start");
  assert.deepEqual(steps([10, "a"], [10, "a"], [40, "b"], [50, "c", true]), [10, 10, 40, 50], "the same newest commit is a silence");
  assert.deepEqual(steps([10, "a"], [null, "a"], [40, "b"], [50, "c", true]), [10, 10, 40, 50], "also when it was not counted again");
  assert.deepEqual(steps([10, "a"], [4, "b"], [11, "c"], [40, "d", true]), [10, 20, 30, 40], "a rise too small to share waits for the next");
  assert.deepEqual(steps([10, "a"], [60, "b"], [50, "c", true]), [10, 30, 50], "no step holds more than there is");
  // Counted by date, a smaller number cannot come, and an equal one is a silence.
  assert.deepEqual(steps([10, "a", true], [10, "b", true], [50, "c", true]), [10, 10, 50]);
});

test("a commit from a clock that was never set does not begin the story", async () => {
  const history = new History();
  history.commit(-storyDay(FROM), ["src/a.ts"]);
  for (let n = 0; n < 2_600; n += 1) history.commit(Math.floor(n / 4), [`src/f${n % 40}.ts`]);
  const recording = await read(new FakeGitHub(history), day(700), { store: new MemoryStore() });
  assert.equal(recording.span.from, FROM);
  assert.equal(recording.commits, 2_601);
  assert.equal(momentsOf(recording, "first")[0]!.date, FROM);
});

test("a late file list that a wrong clock puts first does not end the reading", async () => {
  const fake = new FakeGitHub(longHistory());
  // The list of the first step is cut short, those after it are whole, and the latest are cut short again.
  let trees = 0;
  fake.override = (path) => (path.includes("/git/trees/") && (trees += 1) === 2 ? fake.reply(200, { truncated: true, tree: [] }) : undefined);
  fake.mostFiles = fake.history.head!.files.size - 1;
  const recording = await read(fake, LONG_TODAY, { store: new MemoryStore() });
  assert.ok(recording.reading!.compared >= 2);
  assert.ok(sum(recording.rings[0]!.touches) > 0, "the first files are shared among the first steps");
});
