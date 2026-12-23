import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { STORY_HISTORY_COMMAND, STORY_HISTORY_FILE, readGitPath, readStoryHistory } from "./src/story-history.js";

const roots: string[] = [];
afterAll(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

/** Runs the exact command the page shows, in a real repository, through a shell as a person would. */
function realHistory(prepare: (git: (args: string[], day?: number) => string, write: (name: string, text: string) => void) => void) {
  const root = mkdtempSync(path.join(tmpdir(), "story-history-"));
  roots.push(root);
  const git = (args: string[], day = 0) => execFileSync("git", args, { cwd: root, encoding: "utf8", env: {
    ...process.env, GIT_CONFIG_GLOBAL: path.join(root, "no-config"), GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Ada Person", GIT_AUTHOR_EMAIL: "ada@example.test", GIT_COMMITTER_NAME: "Ada Person", GIT_COMMITTER_EMAIL: "ada@example.test",
    GIT_AUTHOR_DATE: `${1_600_000_000 + day * 86_400} +0000`, GIT_COMMITTER_DATE: `${1_600_000_000 + day * 86_400} +0000`,
  } });
  git(["init", "-q", "-b", "main"]);
  prepare(git, (name, text) => { writeFileSync(path.join(root, name), text); });
  execFileSync(STORY_HISTORY_COMMAND, { cwd: root, shell: true });
  return { text: readFileSync(path.join(root, STORY_HISTORY_FILE), "utf8"), git };
}

describe("readStoryHistory", () => {
  it("reads what the shown command writes: commits, merges, tags and awkward names, and no person", () => {
    const { text, git } = realHistory((run, write) => {
      const commit = (name: string, subject: string, day: number) => { write(name, subject); run(["add", "--", name]); run(["commit", "-q", "-m", subject], day); };
      commit("één bestand.txt", "Begin", 0);
      commit("b.txt", "\u001fnot a field", 3);
      run(["tag", "v1.0.0"]);
      run(["switch", "-q", "-c", "side"]);
      commit("c.txt", "On the side", 5);
      run(["switch", "-q", "main"]);
      commit("d.txt", "On main", 6);
      run(["merge", "-q", "--no-ff", "-m", "Bring it together", "side"], 7);
    });
    const recording = readStoryHistory(text, "owner/name");
    expect(recording).toMatchObject({ commits: 4, merges: 1, span: { from: "2020-09-13", to: "2020-09-20" }, head: git(["rev-parse", "HEAD"]).trim() });
    expect(recording.moments.some((moment) => moment.title === "Version 1.0.0")).toBe(true);
    expect(text).not.toMatch(/Ada|example\.test/u);
    expect(readStoryHistory(text.replace(/\n/gu, "\r\n"), "owner/name")).toEqual(recording);
  });

  it("ends on the day of the last commit, since the file cannot prove any silence after it", () => {
    const text = `\u001e${"a".repeat(40)} \u001f1600000000\u001f\u001fOnly one\n\nREADME.md\n`;
    expect(readStoryHistory(text, "owner/name").span.to).toBe("2020-09-13");
  });

  it("refuses a log with a commit repeated or an earlier one missing", () => {
    const block = (sha: string, parent: string) => `\u001e${sha.repeat(40)} ${parent && parent.repeat(40)}\u001f1600000000\u001f\u001fA step\n\nREADME.md\n`;
    expect(() => readStoryHistory(`${block("b", "a")}${block("b", "a")}`, "owner/name")).toThrow(/not the file/u);
    expect(() => readStoryHistory(block("b", "a"), "owner/name")).toThrow(/cut short/u);
    expect(() => readStoryHistory(`${block("a", "")}${block("b", "c")}${block("c", "b")}`, "owner/name")).toThrow(/not the file/u);
    expect(() => readStoryHistory(`${block("b", "")}${block("a", "")}`, "owner/name")).toThrow(/not the file/u);
    expect(readStoryHistory(`${block("b", "a")}${block("a", "")}`, "owner/name").commits).toBe(2);
  });

  it("keeps the first commit's files whatever the reader's own Git settings", () => {
    const { text } = realHistory((run, write) => {
      run(["config", "log.showRoot", "false"]);
      run(["config", "diff.relative", "true"]);
      write("a.txt", "a"); run(["add", "a.txt"]); run(["commit", "-q", "-m", "Begin"]);
    });
    expect(readStoryHistory(text, "owner/name").areas).toMatchObject([{ label: "(top level)", touches: 1 }]);
  });

  it("refuses a shallow clone and any other file, and says what to do", () => {
    const shallow = `\u001e${"a".repeat(40)} \u001f1600000000\u001fgrafted\u001fCut here\n\nREADME.md\n`;
    expect(() => readStoryHistory(shallow, "owner/name")).toThrow(/shallow.*--unshallow/u);
    for (const other of ["", "commit abc\n", "\u001ezz \u001f1\u001f\u001fx\n", `\u001e${"a".repeat(40)} \u001fyesterday\u001f\u001fx\n`]) {
      expect(() => readStoryHistory(other, "owner/name")).toThrow(/not the file/u);
    }
  });

  it("reads quoted paths, so a name can hold anything", () => {
    expect(readGitPath("plain.ts")).toBe("plain.ts");
    expect(readGitPath('"\\303\\251.ts"')).toBe("é.ts");
    expect(readGitPath('"a\\tb\\"c\\\\d\\036.ts"')).toBe('a\tb"c\\d\u001e.ts');
  });
});
