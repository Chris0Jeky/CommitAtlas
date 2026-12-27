import type { StoryRecording } from "@commit-atlas/core/story";
import { parseStoryRecording } from "@commit-atlas/core/story-recording";
import type { StoryStore } from "./github";

/**
 * What was read from GitHub, kept in the reader's own browser: the finished recordings, so that a second
 * visit asks nothing, and the answers of a reading that was cut off, so that it goes on where it stopped.
 * A browser that keeps nothing (some private windows) gets the same page with a memory that ends with it.
 */
const NAME = "commitatlas-stories";
/** A reading that stopped longer ago starts afresh, because the project has moved on. */
const RESUME_MS = 20 * 3_600_000;

export interface KeptStory { readonly recording: StoryRecording; readonly at: number }
export interface StoryKeeper {
  story(repo: string): Promise<KeptStory | null>;
  /** The newest first. */
  stories(): Promise<readonly KeptStory[]>;
  /** `asked` is the name the reader used, which may be an older name of the same repository. */
  keep(recording: StoryRecording, asked: string): Promise<void>;
  forget(repo: string): Promise<void>;
  /** The answers so far, and the day this reading counts as today. */
  resume(repo: string): Promise<{ readonly store: StoryStore; readonly today: string }>;
}

interface Row { readonly key: string; readonly recording: unknown; readonly at: number; readonly alias: boolean }
interface Shelf {
  get(name: "stories" | "answers", key: string): Promise<unknown>;
  put(name: "stories" | "answers", key: string, value: unknown): Promise<void>;
  all(name: "stories"): Promise<readonly unknown[]>;
  keys(name: "answers"): Promise<readonly string[]>;
  remove(name: "stories" | "answers", key: string): Promise<void>;
  /** Removes every key that starts with this. */
  drop(name: "stories" | "answers", prefix: string): Promise<void>;
}

export function memoryShelf(): Shelf {
  const shelves = { stories: new Map<string, unknown>(), answers: new Map<string, unknown>() };
  return {
    get: async (name, key) => shelves[name].get(key),
    put: async (name, key, value) => { shelves[name].set(key, value); },
    all: async (name) => [...shelves[name].values()],
    keys: async (name) => [...shelves[name].keys()],
    remove: async (name, key) => { shelves[name].delete(key); },
    drop: async (name, prefix) => { for (const key of shelves[name].keys()) if (key.startsWith(prefix)) shelves[name].delete(key); },
  };
}

function finished<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => { resolve(request.result); };
    request.onerror = () => { reject(request.error ?? new Error("The browser could not keep this")); };
  });
}

async function browserShelf(): Promise<Shelf> {
  const opening = indexedDB.open(NAME, 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore("stories"); opening.result.createObjectStore("answers"); };
  const database = await finished(opening);
  const store = (name: string, mode: IDBTransactionMode) => database.transaction(name, mode).objectStore(name);
  return {
    get: (name, key) => finished(store(name, "readonly").get(key)),
    put: async (name, key, value) => { await finished(store(name, "readwrite").put(value, key)); },
    all: (name) => finished(store(name, "readonly").getAll()),
    keys: async (name) => (await finished(store(name, "readonly").getAllKeys())).map(String),
    remove: async (name, key) => { await finished(store(name, "readwrite").delete(key)); },
    drop: async (name, prefix) => { await finished(store(name, "readwrite").delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))); },
  };
}

/** Keeping is a kindness, never a condition: when the browser refuses, the story is told all the same. */
export function forgiving(shelf: Shelf): Shelf {
  const spare = memoryShelf();
  return {
    get: async (name, key) => await spare.get(name, key) ?? await shelf.get(name, key).catch(() => undefined),
    put: (name, key, value) => shelf.put(name, key, value).catch(() => spare.put(name, key, value)),
    all: async (name) => [...await shelf.all(name).catch(() => []), ...await spare.all(name)],
    keys: async (name) => [...await shelf.keys(name).catch(() => []), ...await spare.keys(name)],
    remove: async (name, key) => { await spare.remove(name, key); await shelf.remove(name, key).catch(() => undefined); },
    drop: async (name, prefix) => { await spare.drop(name, prefix); await shelf.drop(name, prefix).catch(() => undefined); },
  };
}

function readRow(value: unknown): (KeptStory & { key: string; alias: boolean }) | null {
  const { key, recording, at, alias } = (typeof value === "object" && value !== null ? value : {}) as Partial<Row>;
  if (typeof at !== "number" || typeof key !== "string") return null;
  // An older version of this site may have kept something it can no longer draw.
  try { return { key, recording: parseStoryRecording(recording), at, alias: alias === true }; } catch { return null; }
}

export function createStoryKeeper(shelf: Shelf, now: () => number = Date.now): StoryKeeper {
  const id = (repo: string) => repo.toLowerCase();
  // No repository name holds a space, so one name is never the start of another's answers.
  const answers = (repo: string) => `${id(repo)} `;
  return {
    async story(repo) { return readRow(await shelf.get("stories", id(repo))); },
    async stories() {
      const rows = (await shelf.all("stories")).flatMap((value) => { const row = readRow(value); return row && !row.alias ? [row] : []; }).sort((a, b) => b.at - a.at);
      // A browser that ran full keeps an older reading beside the newer one in memory.
      return rows.filter(({ key }, at) => rows.findIndex((row) => row.key === key) === at);
    },
    async keep(recording, asked) {
      const at = now();
      for (const key of new Set([id(recording.repo), id(asked)])) {
        await shelf.put("stories", key, { key, recording, at, alias: key !== id(recording.repo) } satisfies Row);
      }
      await shelf.drop("answers", answers(asked));
    },
    async forget(repo) {
      for (const value of await shelf.all("stories")) {
        const row = readRow(value);
        if (row && id(row.recording.repo) === id(repo)) await shelf.remove("stories", row.key);
      }
      await shelf.drop("answers", answers(repo));
    },
    async resume(repo) {
      const prefix = answers(repo);
      const current = (begun: unknown): begun is number => typeof begun === "number" && now() - begun < RESUME_MS && now() >= begun;
      // What other readings left behind goes too, once it is too old to go on with.
      for (const key of await shelf.keys("answers")) {
        if (key.endsWith(" begun") && !current(await shelf.get("answers", key))) await shelf.drop("answers", key.slice(0, -"begun".length));
      }
      const begun = await shelf.get("answers", `${prefix}begun`);
      let start = current(begun) ? begun : null;
      if (start === null) {
        await shelf.drop("answers", prefix);
        start = now();
        await shelf.put("answers", `${prefix}begun`, start);
      }
      return {
        today: new Date(start).toISOString().slice(0, 10),
        store: { get: (key) => shelf.get("answers", `${prefix}${key}`), set: (key, value) => shelf.put("answers", `${prefix}${key}`, value) },
      };
    },
  };
}

let shared: Promise<StoryKeeper> | null = null;
export function openStoryKeeper(): Promise<StoryKeeper> {
  shared ??= browserShelf().then(forgiving, memoryShelf).then((shelf) => createStoryKeeper(shelf));
  return shared;
}
