import { buildStoryRecording, type RecordedCommit, type RecordedTag } from "./story-build.js";
import { storyDate, type StoryRecording } from "./story.js";

/**
 * Turns the text of one `git log` into a story recording, so a person can play any repository they
 * have cloned without installing anything. Pure: the page reads the file and nothing leaves it.
 *
 * Git writes one block per commit: a record separator, the fields split by unit separators, then
 * one changed path per line. Git quotes any path that holds a control character, so a path can never
 * open a block, and the subject is the last field of a one-line header, so it cannot forge one.
 */
export const STORY_HISTORY_FILE = "history.txt";
/**
 * Asks Git for hashes, parents, committer dates, tags, subjects and paths. It never asks for a person.
 * The switches undo personal Git settings that would hide the first commit's files or shorten paths.
 */
export const STORY_HISTORY_COMMAND =
  `git -c log.showRoot=true log --no-show-signature --no-relative --no-renames --name-only --decorate=full --decorate-refs=refs/tags --format="%x1e%H %P%x1f%ct%x1f%D%x1f%s" --output=${STORY_HISTORY_FILE}`;

const RECORD = "\u001e";
const UNIT = "\u001f";
const HASH = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const NOT_A_HISTORY = "This is not the file that command writes";
const ESCAPES: Readonly<Record<string, number>> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92 };

/** A path as Git prints it: plain, or in quotes with C escapes and octal bytes. */
export function readGitPath(line: string): string {
  if (!line.startsWith('"') || !line.endsWith('"') || line.length < 2) return line;
  const bytes: number[] = [];
  const inner = line.slice(1, -1);
  const encoder = new TextEncoder();
  for (let at = 0; at < inner.length;) {
    const octal = /^\\([0-3][0-7]{2})/u.exec(inner.slice(at, at + 4));
    if (octal) { bytes.push(Number.parseInt(octal[1]!, 8)); at += 4; continue; }
    if (inner[at] === "\\" && ESCAPES[inner[at + 1]!] !== undefined) { bytes.push(ESCAPES[inner[at + 1]!]!); at += 2; continue; }
    const character = String.fromCodePoint(inner.codePointAt(at)!);
    bytes.push(...encoder.encode(character));
    at += character.length;
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

/** The recording ends on the day of the last commit: the file cannot prove how long the silence after it was. */
export function readStoryHistory(history: string, repo: string): StoryRecording {
  const text = history.startsWith("\ufeff") ? history.slice(1) : history;
  if (!text.startsWith(RECORD)) throw new Error(NOT_A_HISTORY);
  const commits: RecordedCommit[] = [];
  const merges: string[] = [];
  const tags: RecordedTag[] = [];
  const paths = new Map<string, string>();
  const parentsOf = new Map<string, readonly string[]>();
  let head: string | null = null;
  let latest = "";
  for (let start = 0; start !== -1;) {
    const next = text.indexOf(`\n${RECORD}`, start);
    const lines = text.slice(start + 1, next === -1 ? undefined : next).split(/\r?\n/u);
    start = next === -1 ? -1 : next + 1;
    const [ids, seconds, names, ...subject] = lines[0]!.split(UNIT);
    const [sha, ...parents] = (ids ?? "").trim().split(" ");
    if (!sha || !HASH.test(sha) || !/^\d{1,11}$/u.test(seconds ?? "") || names === undefined || subject.length === 0 || !parents.every((parent) => HASH.test(parent))) throw new Error(NOT_A_HISTORY);
    const decorations = names.split(", ");
    if (decorations.includes("grafted")) throw new Error("This clone is shallow, so its history is cut short and would look like a young project. Run git fetch --unshallow, then the command again.");
    const date = storyDate(Math.floor(Number(seconds) / 86_400));
    if (parentsOf.has(sha)) throw new Error(NOT_A_HISTORY);
    parentsOf.set(sha, parents);
    head ??= sha;
    // A clock can be wrong, so the newest commit is not always the one with the latest date.
    if (date > latest) latest = date;
    for (const name of decorations) if (name.startsWith("tag: refs/tags/")) tags.push({ name: name.slice(15), sha, date });
    if (parents.length > 1) { merges.push(date); continue; }
    const files: string[] = [];
    for (const line of lines.slice(1)) {
      if (line === "") continue;
      const path = readGitPath(line);
      const known = paths.get(path);
      if (known === undefined) paths.set(path, path);
      files.push(known ?? path);
    }
    commits.push({ sha, date, subject: subject.join(UNIT), files });
  }
  // Git lists the head and all its ancestors, so walking back from the head has to meet every commit, and no other.
  const reached = new Set([head!]);
  for (const sha of reached) for (const parent of parentsOf.get(sha) ?? []) reached.add(parent);
  if ([...parentsOf.keys()].some((sha) => !reached.has(sha))) throw new Error(NOT_A_HISTORY);
  if (reached.size !== parentsOf.size) throw new Error("This history is cut short: it names an earlier commit that it does not hold. Run the command again in a full clone.");
  tags.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return buildStoryRecording({ repo, head: head!, commits: commits.reverse(), merges, tags, asOf: latest });
}
