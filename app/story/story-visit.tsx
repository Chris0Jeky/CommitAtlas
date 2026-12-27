"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { StoryRecording } from "@commit-atlas/core/story";
import type { StoryProgress, StoryTrouble } from "@/lib/story/github";
import { openStoryKeeper } from "@/lib/story/keep";
import { encodeStoryOutline } from "@/lib/story/outline";
import { storyPath } from "@/lib/story/pictures";
import { storyCount, storyDayText } from "@/lib/story/words";
import { StoryRaised } from "./story-raised";
import { StoryShare } from "./story-share";

type Stage =
  | { readonly at: "looking" }
  | { readonly at: "reading"; readonly progress: StoryProgress }
  | { readonly at: "trouble"; readonly trouble: StoryTrouble | "other"; readonly until: number | undefined; readonly done: number; /** It was a reading made again, over a kept one. */ readonly again: boolean }
  | { readonly at: "raised"; readonly recording: StoryRecording; readonly fresh: boolean };

/** GitHub renews the hour on the second; a few more keep two clocks from disagreeing. */
const GRACE_MS = 5_000;
/** A clock that runs ahead of GitHub's must not make this page ask again every few seconds. */
const LEAST_WAIT_MS = 60_000;
/** Up to about here a history can be listed, given a full hour (`lib/story/github.ts`). */
const LISTED_COMMITS = 2_400;

/**
 * The story of a repository this site holds no recording of. The reader's own browser asks GitHub, tells
 * how far it is, and keeps the result, so the next visit asks nothing.
 */
export function StoryVisit({ repo, at }: { repo: string; at?: string | undefined }) {
  const [stage, setStage] = useState<Stage>({ at: "looking" });
  const work = useRef<AbortController | null>(null);

  const read = useCallback(async (again: boolean) => {
    work.current?.abort();
    const own = new AbortController();
    work.current = own;
    const tell = (next: Stage) => { if (work.current === own) setStage(next); };
    try {
      const keeper = await openStoryKeeper();
      const kept = again ? null : await keeper.story(repo);
      if (kept) { tell({ at: "raised", recording: kept.recording, fresh: false }); return; }
      const { readStoryFromGitHub } = await import("@/lib/story/github");
      const { store, today } = await keeper.resume(repo);
      if (own.signal.aborted) return;
      tell({ at: "reading", progress: { done: 0, planned: 12, doing: "Asking GitHub" } });
      const recording = await readStoryFromGitHub(repo, {
        fetch: (...request) => window.fetch(...request), store, today, signal: own.signal, onProgress: (progress) => { tell({ at: "reading", progress }); },
      });
      if (own.signal.aborted) return;
      await keeper.keep(recording, repo);
      tell({ at: "raised", recording, fresh: true });
    } catch (error) {
      if (own.signal.aborted) return;
      const { StoryReadError } = await import("@/lib/story/github");
      tell(error instanceof StoryReadError ? { at: "trouble", trouble: error.trouble, until: error.until, done: error.done, again } : { at: "trouble", trouble: "other", until: undefined, done: 0, again });
    }
  }, [repo]);

  useEffect(() => {
    void read(false);
    return () => { work.current?.abort(); work.current = null; };
  }, [read]);

  const until = stage.at === "trouble" && stage.trouble === "hour" ? stage.until : undefined;
  const again = stage.at === "trouble" && stage.again;
  useEffect(() => {
    if (until === undefined) return;
    const timer = window.setTimeout(() => { void read(again); }, Math.max(LEAST_WAIT_MS, until - Date.now() + GRACE_MS));
    return () => { window.clearTimeout(timer); };
  }, [until, again, read]);

  if (stage.at === "raised") {
    return <Raised recording={stage.recording} asked={repo} fresh={stage.fresh} at={at} onAgain={() => { void read(true); }} onForget={async () => {
      await (await openStoryKeeper()).forget(stage.recording.repo);
    }} />;
  }
  return (
    <section className="story-wait" aria-label={`Reading ${repo}`} data-stage={stage.at}>
      <Rings repo={repo} progress={stage.at === "reading" ? stage.progress : null} />
      <div className="shell">
        <p>{stage.at === "trouble" ? repo.split("/")[0] : `The story of ${repo.split("/")[0]}`} /</p>
        <h1 data-long={repo.split("/")[1]!.length > 9 || undefined}><em>{repo.split("/")[1]}</em></h1>
        {stage.at === "trouble" ? <Trouble stage={stage} repo={repo} onAgain={() => { void read(stage.again); }} /> : (
          <>
            <p className="story-wait-doing" aria-live="polite">{stage.at === "looking" ? "Looking on this device first" : stage.progress.doing}</p>
            <p className="story-wait-count">{stage.at === "reading" && stage.progress.done > 0 ? `${stage.progress.done} of about ${stage.progress.planned} questions answered` : "\u00a0"}</p>
            <p className="story-wait-note">Your browser asks GitHub directly, with no sign-in and no key. This site got only the name.</p>
          </>
        )}
      </div>
    </section>
  );
}

function Trouble({ stage, repo, onAgain }: { stage: Extract<Stage, { at: "trouble" }>; repo: string; onAgain: () => void }) {
  const again = <button type="button" className="story-button" onClick={onAgain}>Try again</button>;
  const clone = <Link className="story-button" href="/story#your-own">Raise it from a clone</Link>;
  const other = <Link href="/story">Open another repository</Link>;
  const say = (title: string, body: ReactNode, actions: ReactNode) => <div role="alert"><h2>{title}</h2><p>{body}</p><p className="story-wait-do">{actions}</p></div>;
  switch (stage.trouble) {
    case "missing": return say("GitHub shows nobody a repository by this name", <>It may be private, renamed or misspelt. This page has no key, so it sees what any stranger sees. If it is yours, you can still raise it from a clone, and nothing leaves your computer.</>, <>{clone}{other}</>);
    case "empty": return say("No land yet", "This repository exists, but it has no commit. The island begins with the first one.", <>{again}{other}</>);
    case "refused": return say("GitHub does not show this repository", "It answers that access is blocked, and it does not tell this page more.", <>{other}</>);
    case "large": return say("Too large to read from here", "It holds more than GitHub hands over in one piece. A clone has all of it: one Git command writes the history to a file, and this site draws the island from that.", <>{clone}{other}</>);
    case "hour": {
      const when = stage.until === undefined ? null : new Date(stage.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      return say("This hour's questions are used up", <>GitHub answers sixty an hour to a visitor without an account.{" "}
        {when ? <>It answers again at <strong>{when}</strong>, and this page then goes on by itself.</> : "It answers again within the hour."}
        {stage.done > 0 && ` The ${stage.done === 1 ? "answer" : `${stage.done} answers`} so far ${stage.done === 1 ? "is" : "are"} kept on this device, so nothing is asked twice.`}</>, <><Link className="story-button" href="/story">Watch one that is ready</Link></>);
    }
    case "busy": return say("GitHub did not finish an answer", `It gave up on one question with an error of its own. That happens with very large projects, and the same question can work at another hour.${stage.done > 0 ? " What was read is kept, so the next try goes on from there." : ""}`, <>{again}{other}</>);
    case "offline": return say("GitHub could not be reached", `The connection broke off, or something in this browser blocks api.github.com.${stage.done > 0 ? " What was read is kept, so the next try goes on from there." : ""}`, <>{again}{other}</>);
    default: return say("This history could not be drawn", `Something in the history of ${repo} is not what this page expects. A clone may still work.`, <>{clone}{other}</>);
  }
}

function Raised({ recording, asked, fresh, at, onAgain, onForget }: { recording: StoryRecording; asked: string; fresh: boolean; at: string | undefined; onAgain: () => void; onForget: () => Promise<void> }) {
  const [forgotten, setForgotten] = useState(false);
  const outline = useMemo(() => encodeStoryOutline(recording), [recording]);
  const index = at === undefined ? -1 : recording.moments.findIndex(({ id }) => id === at);
  const link = `${storyPath(recording.repo)}?i=${outline}`;
  const reading = recording.reading!;
  // Whoever copies the address hands on the picture too.
  useEffect(() => {
    if (index < 0) window.history.replaceState(window.history.state, "", `${link}${window.location.hash}`);
  }, [link, index]);
  const dates = `${reading.compared} ${reading.compared === 1 ? "date" : "dates"}`;
  return (
    <StoryRaised recording={recording} outline={outline} start={index < 0 ? undefined : index}>
      <section className="story-told shell" aria-labelledby="told-title">
        <div>
          <h2 id="told-title">{reading.every ? <>Every commit, <em>fewer looks at the files</em></> : <>Only <em>partly read</em></>}</h2>
          <p className="story-lead">{reading.every
            ? `All ${storyCount(recording.commits)} commits were listed, and the files were compared at ${dates}${reading.filesTo ? `, up to ${storyDayText(reading.filesTo)}. After that day its file list is longer than GitHub hands over in one piece, so later land rises evenly on all sides, by its commits.` : "."} What was changed and changed back in between is not seen.`
            : `${recording.commits > LISTED_COMMITS ? "This history is too long to list from a browser." : "The commits were not listed one by one."} GitHub counted its commits at ${reading.counted ? `${reading.counted} of ` : ""}${recording.rings.length} dates, ${storyCount(recording.commits)} in all with merges, and the files were compared at ${dates}${reading.filesTo ? `, up to ${storyDayText(reading.filesTo)}. After that day its file list is longer than GitHub hands over in one piece, so later land rises evenly on all sides, by its commits.` : "."} What happened in between is not told.`}</p>
          <p className="story-lead">{fresh ? `Read just now, in ${reading.calls} questions to GitHub.` : `Read on ${storyDayText(reading.on)} and kept on this device, so this visit asked GitHub nothing.`}
            {reading.short && " Few questions were left in GitHub's hour then, so it was read less closely than it can be. Read it again for more."}
            {asked.toLowerCase() !== recording.repo.toLowerCase() && ` GitHub now calls ${asked} ${recording.repo}.`}</p>
        </div>
        <div className="story-told-do">
          <StoryShare path={link} title={`The story of ${recording.repo}`} label="Send this island" button />
          <p>Whoever opens the link has their own browser read {recording.repo} from GitHub.</p>
          <p className="story-told-more">
            <button type="button" onClick={onAgain}>Read it again</button>
            {forgotten ? <span role="status">Removed from this device</span> : <button type="button" onClick={() => { void onForget().then(() => { setForgotten(true); }); }}>Remove it from this device</button>}
          </p>
        </div>
      </section>
    </StoryRaised>
  );
}

/** Water rings around the place where the island will be: one more for every answer. */
function Rings({ repo, progress }: { repo: string; progress: StoryProgress | null }) {
  const paths = useMemo(() => {
    let seed = 7;
    for (const character of repo.toLowerCase()) seed = (Math.imul(seed, 31) + character.codePointAt(0)!) % 9973;
    return Array.from({ length: 24 }, (_, ring) => {
      const points = Array.from({ length: 72 }, (__, step) => {
        const angle = (step / 72) * Math.PI * 2;
        const reach = 14 + ring * 7.6;
        const wave = 1 + 0.16 * Math.sin(angle * 2 + seed) + 0.09 * Math.sin(angle * 3 + seed * 1.7) + 0.04 * Math.sin(angle * 5 + seed * 0.6 + ring * 0.05);
        return `${(200 + Math.sin(angle) * reach * wave).toFixed(1)} ${(200 - Math.cos(angle) * reach * wave).toFixed(1)}`;
      });
      return `M${points.join("L")}Z`;
    });
  }, [repo]);
  const share = progress ? progress.done / Math.max(1, progress.planned) : 0;
  return (
    <svg className="story-wait-rings" viewBox="0 0 400 400" aria-hidden="true">
      {paths.map((path, ring) => <path key={ring} d={path} data-lit={ring < Math.round(share * paths.length) || undefined} style={{ "--ring": 1 - ring / paths.length } as React.CSSProperties} />)}
    </svg>
  );
}
