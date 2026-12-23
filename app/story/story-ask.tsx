"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { readRepoName } from "@/lib/story/name";
import { storyPath } from "@/lib/story/pictures";
import "./story-ask.css";

/**
 * The way to any public repository: type its name, or paste its address. The next page does the reading.
 * Sent before the script has arrived, the form goes to `/story?open=`, which leads to the same place.
 */
export function StoryAsk({ another = false, typed = "", children }: { another?: boolean; /** What was sent before this page could answer by itself. */ typed?: string; children?: React.ReactNode }) {
  const router = useRouter();
  const [name, setName] = useState(typed);
  const [problem, setProblem] = useState(typed !== "" && readRepoName(typed) === null);
  const id = useId();
  const go = (event: FormEvent) => {
    event.preventDefault();
    const repo = readRepoName(name);
    setProblem(repo === null);
    if (repo) router.push(storyPath(repo));
  };
  return (
    <form className="story-ask" action="/story" onSubmit={go} noValidate>
      <label htmlFor={id}>{another ? "Open another repository" : "Open any public repository"}</label>
      <div>
        <input id={id} name="open" value={name} onChange={(event) => { setName(event.target.value); setProblem(false); }} placeholder="owner/name or address" autoCapitalize="none" autoComplete="off" autoCorrect="off"
          enterKeyHint="go" spellCheck={false} aria-invalid={problem} aria-describedby={`${id}-says`} />
        <button type="submit">Raise it</button>
      </div>
      <p id={`${id}-says`} role={problem ? "alert" : undefined} data-problem={problem || undefined}>
        {problem ? "Write it as owner/name, for example d3/d3, or paste its GitHub address." : children}
      </p>
    </form>
  );
}
