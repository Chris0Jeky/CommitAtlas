import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildStoryRecording, stringifyStoryRecording, type RecordedCommit, type RecordedTag } from "@commit-atlas/core/story-build";
import { addDeclaredStory } from "@commit-atlas/core/story-declared";
import { MAX_STORY_RECORDING_BYTES, type StoryRecording } from "@commit-atlas/core/story";

/**
 * Reads a full Git clone and writes a story recording. Git is run with argument arrays, never a
 * shell, and its output is parsed as a stream: a mark that only this run knows opens each commit
 * and NUL separates every field, so no commit subject or file name can forge a boundary. No
 * author, committer or email is requested from Git at all.
 */

const MAX_TOKEN_BYTES = 4 * 1024 * 1024;
const MAX_COMMITS = 5_000_000;
const MAX_FILE_CHANGES = 40_000_000;
const MAX_STDERR = 4096;
const MAX_STORY_FILE_BYTES = 512 * 1024;
const USAGE = "Usage: commitatlas record --repo owner/name --git-dir PATH --out FILE [--as-of YYYY-MM-DD] [--story FILE]";

export interface RecordOptions {
  readonly repo: string;
  readonly gitDir: string;
  readonly out: string;
  readonly asOf?: string;
  /** A `commitatlas-story` export (or the history file behind it) whose entries join the moments as the owner's words. */
  readonly story?: string;
}

export function parseRecordArguments(argv: readonly string[]): RecordOptions {
  if (argv[0] !== "record") throw new Error(USAGE);
  const values = new Map<string, string>();
  for (let index = 1; index < argv.length; index += 1) {
    const key = argv[index]!;
    if (!["--repo", "--git-dir", "--out", "--as-of", "--story"].includes(key)) throw new Error(`Unknown argument: ${key}`);
    if (values.has(key)) throw new Error(`Duplicate argument: ${key}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${key}`);
    values.set(key, value);
    index += 1;
  }
  for (const key of ["--repo", "--git-dir", "--out"]) if (!values.has(key)) throw new Error(`Missing ${key}. ${USAGE}`);
  const asOf = values.get("--as-of");
  if (asOf !== undefined && !/^\d{4}-\d{2}-\d{2}$/u.test(asOf)) throw new Error("Expected --as-of as YYYY-MM-DD");
  const story = values.get("--story");
  return { repo: values.get("--repo")!, gitDir: values.get("--git-dir")!, out: values.get("--out")!, ...(asOf ? { asOf } : {}), ...(story ? { story } : {}) };
}

/** Splits a byte stream at NUL and hands each token over as text. Memory stays bounded by one token. */
class Tokenizer {
  private carry: Buffer[] = [];
  private carried = 0;
  constructor(private readonly onToken: (token: string) => void) {}
  push(chunk: Buffer): void {
    let start = 0;
    for (let at = chunk.indexOf(0, start); at !== -1; at = chunk.indexOf(0, start)) {
      this.emit(chunk.subarray(start, at));
      start = at + 1;
    }
    if (start < chunk.length) {
      this.carried += chunk.length - start;
      if (this.carried > MAX_TOKEN_BYTES) throw new Error("Git printed a field that is too long to record");
      this.carry.push(chunk.subarray(start));
    }
  }
  end(): void {
    if (this.carried > 0) this.emit(Buffer.alloc(0));
  }
  private emit(tail: Buffer): void {
    let token: Buffer = tail;
    if (this.carry.length > 0) {
      token = Buffer.concat([...this.carry, tail]);
      this.carry = [];
      this.carried = 0;
    }
    if (token.length > MAX_TOKEN_BYTES) throw new Error("Git printed a field that is too long to record");
    this.onToken(token.toString("utf8"));
  }
}

function gitEnvironment(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.toUpperCase().startsWith("GIT_")) env[key] = value;
  return { ...env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1" };
}

function runGit(gitDir: string, args: readonly string[], onChunk: (chunk: Buffer) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["-C", gitDir, "-c", "core.quotepath=false", "-c", "i18n.logOutputEncoding=UTF-8", ...args], {
      env: gitEnvironment() as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, shell: false,
    });
    let stderr = "";
    let failure: Error | undefined;
    child.stderr.on("data", (chunk: Buffer) => { if (stderr.length < MAX_STDERR) stderr += chunk.toString("utf8").slice(0, MAX_STDERR - stderr.length); });
    child.stdout.on("data", (chunk: Buffer) => {
      if (failure) return;
      try { onChunk(chunk); } catch (error) { failure = error instanceof Error ? error : new Error("Could not read Git output"); child.kill(); }
    });
    child.on("error", (error) => reject(new Error(`Could not run git: ${error.message}`)));
    child.on("close", (code) => {
      if (failure) reject(failure);
      else if (code !== 0) reject(new Error(`git failed in ${gitDir}: ${stderr.trim().split("\n")[0] ?? `exit ${code}`}`));
      else resolve();
    });
  });
}

async function gitText(gitDir: string, args: readonly string[]): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  await runGit(gitDir, args, (chunk) => { size += chunk.length; if (size > 1 << 20) throw new Error("Git printed more than expected"); chunks.push(chunk); });
  return Buffer.concat(chunks).toString("utf8").trim();
}

export function utcDay(seconds: string): string {
  if (!/^\d{1,11}$/u.test(seconds)) throw new Error("Git printed a commit date that is not a number");
  return new Date(Number(seconds) * 1000).toISOString().slice(0, 10);
}

/** Reads every non-merge commit with its changed paths, oldest first. */
async function readCommits(gitDir: string): Promise<RecordedCommit[]> {
  const mark = randomBytes(16).toString("hex");
  const commits: RecordedCommit[] = [];
  const paths = new Map<string, string>();
  let phase = 0;
  let sha = "";
  let date = "";
  let subject = "";
  let files: string[] = [];
  let firstFile = true;
  let changes = 0;
  const finish = () => { if (phase >= 4) commits.push({ sha, date, subject, files }); };
  const tokens = new Tokenizer((token) => {
    if (token === mark) {
      finish();
      if (commits.length >= MAX_COMMITS) throw new Error("The history has too many commits to record");
      phase = 1; files = []; firstFile = true;
      return;
    }
    if (phase === 0) { if (token !== "") throw new Error("Unexpected output from git log"); return; }
    if (phase === 1) { if (!/^[0-9a-f]{40,64}$/u.test(token)) throw new Error("Unexpected output from git log"); sha = token; phase = 2; return; }
    if (phase === 2) { date = utcDay(token); phase = 3; return; }
    if (phase === 3) { subject = token; phase = 4; return; }
    let file = token;
    if (firstFile) { firstFile = false; if (file.startsWith("\n")) file = file.slice(1); }
    if (file === "") return;
    changes += 1;
    if (changes > MAX_FILE_CHANGES) throw new Error("The history changes too many files to record");
    let held = paths.get(file);
    if (held === undefined) { paths.set(file, file); held = file; }
    files.push(held);
  });
  await runGit(gitDir, ["-c", "log.showRoot=true", "log", "--no-merges", "--no-relative", "--no-renames", "--name-only", "-z", `--format=tformat:%x00${mark}%x00%H%x00%ct%x00%s`, "HEAD"],
    (chunk) => tokens.push(chunk));
  tokens.end();
  finish();
  // Git prints the newest commit first; callers sort by date, and equal dates keep oldest first.
  return commits.reverse();
}

async function readMerges(gitDir: string): Promise<{ dates: Map<string, string> }> {
  const dates = new Map<string, string>();
  let held: string | undefined;
  const tokens = new Tokenizer((token) => {
    if (held === undefined) { held = token; return; }
    if (!/^[0-9a-f]{40,64}$/u.test(held)) throw new Error("Unexpected output from git log");
    dates.set(held, utcDay(token));
    held = undefined;
  });
  await runGit(gitDir, ["log", "--merges", "-z", "--format=tformat:%H%x00%ct", "HEAD"], (chunk) => tokens.push(chunk));
  tokens.end();
  return { dates };
}

async function readTags(gitDir: string): Promise<{ name: string; sha: string }[]> {
  const lines: string[] = [];
  let rest = "";
  await runGit(gitDir, ["for-each-ref", "--format=%(refname)%00%(objecttype)%00%(objectname)%00%(*objecttype)%00%(*objectname)", "refs/tags"], (chunk) => {
    rest += chunk.toString("utf8");
    if (rest.length > 64 * 1024 * 1024) throw new Error("The clone has too many tags to record");
    const parts = rest.split("\n");
    rest = parts.pop() ?? "";
    lines.push(...parts);
  });
  if (rest) lines.push(rest);
  const tags: { name: string; sha: string }[] = [];
  for (const line of lines) {
    const [ref, type, object, innerType, inner] = line.split("\0");
    if (!ref?.startsWith("refs/tags/")) continue;
    const sha = type === "commit" ? object : type === "tag" && innerType === "commit" ? inner : undefined;
    if (sha && /^[0-9a-f]{40,64}$/u.test(sha)) tags.push({ name: ref.slice("refs/tags/".length), sha });
  }
  return tags;
}

/** Reads the clone and builds the recording, without writing anything. */
export async function recordStory(options: RecordOptions): Promise<StoryRecording> {
  const { repo, gitDir } = options;
  let shallow: string;
  try { shallow = await gitText(gitDir, ["rev-parse", "--is-shallow-repository"]); } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : "git failed"}. Pass the path of a full clone (--git-dir PATH).`);
  }
  if (shallow === "true") {
    throw new Error("This clone is shallow, so its history is cut short and would look like a young project. Run `git fetch --unshallow` in a copy, or clone it in full, and try again.");
  }
  const head = await gitText(gitDir, ["rev-parse", "--verify", "HEAD^{commit}"]);
  const headDate = utcDay(await gitText(gitDir, ["log", "-1", "--format=%ct", "HEAD"]));
  const commits = await readCommits(gitDir);
  const { dates: mergeDates } = await readMerges(gitDir);
  const commitDates = new Map(commits.map((commit) => [commit.sha, commit.date]));
  const tags: RecordedTag[] = [];
  for (const tag of await readTags(gitDir)) {
    const date = commitDates.get(tag.sha) ?? mergeDates.get(tag.sha);
    if (date) tags.push({ name: tag.name, sha: tag.sha, date });
  }
  tags.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  // A clock can be wrong, so the newest commit is not always the one with the latest date.
  const latest = [...commits.map((commit) => commit.date), ...mergeDates.values()].reduce((day, date) => (date > day ? date : day), headDate);
  const recording = buildStoryRecording({ repo, head, commits, merges: [...mergeDates.values()], tags, asOf: options.asOf ?? latest });
  if (options.story === undefined) return recording;
  const text = await readFile(options.story, "utf8");
  if (Buffer.byteLength(text, "utf8") > MAX_STORY_FILE_BYTES) throw new Error("The --story file is too large");
  let written: unknown;
  try { written = JSON.parse(text); } catch { throw new Error("The --story file is not JSON"); }
  return addDeclaredStory(recording, written);
}

export async function writeStoryRecording(options: RecordOptions): Promise<{ recording: StoryRecording; bytes: number }> {
  const recording = await recordStory(options);
  const json = stringifyStoryRecording(recording);
  const bytes = Buffer.byteLength(json, "utf8");
  if (bytes > MAX_STORY_RECORDING_BYTES) throw new Error(`The recording is ${bytes} bytes, over the ${MAX_STORY_RECORDING_BYTES} byte limit`);
  await mkdir(path.dirname(path.resolve(options.out)), { recursive: true });
  await writeFile(options.out, json, "utf8");
  return { recording, bytes };
}

export async function runRecord(argv: readonly string[]): Promise<string> {
  const options = parseRecordArguments(argv);
  const { recording, bytes } = await writeStoryRecording(options);
  return `${JSON.stringify({
    repo: recording.repo, out: options.out, commits: recording.commits, merges: recording.merges, span: recording.span,
    stepDays: recording.stepDays, moments: recording.moments.length, chapters: recording.chapters.length, bytes,
  }, null, 2)}\n`;
}
