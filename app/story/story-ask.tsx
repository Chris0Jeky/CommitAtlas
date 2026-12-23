"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { readRepoName } from "@/lib/story/name";
import { storyPath } from "@/lib/story/pictures";
import "./story-ask.css";

/** Nothing to watch: the script is either here or not. */
const never = () => () => undefined;

/**
 * The way to any public repository: type its name, or paste its address. The next page does the reading.
 *
 * What is pasted may hold more than a name, and only the name may leave the browser. So the field has no
 * `name`, and the button waits for the script: a form cannot be sent while its button is disabled. The
 * browser keeps what was typed until then.
 */
export function StoryAsk({ another = false, children }: { another?: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [problem, setProblem] = useState(false);
  const id = useId();
  const go = (event: FormEvent) => {
    event.preventDefault();
    const repo = readRepoName(field.current!.value);
    setProblem(repo === null);
    if (repo) router.push(storyPath(repo));
  };
  return (
    <form className="story-ask" onSubmit={go} noValidate>
      <label htmlFor={id}>{another ? "Open another repository" : "Open any public repository"}</label>
      <div>
        <input id={id} ref={field} onChange={() => { setProblem(false); }} placeholder="owner/name or address" autoCapitalize="none" autoComplete="off" autoCorrect="off"
          enterKeyHint="go" spellCheck={false} aria-invalid={problem} aria-describedby={`${id}-says`} />
        <button type="submit" disabled={!ready}>Raise it</button>
      </div>
      <p id={`${id}-says`} role={problem ? "alert" : undefined} data-problem={problem || undefined}>
        {problem ? "Write it as owner/name, for example d3/d3, or paste its GitHub address." : children}
        <noscript> This needs JavaScript.</noscript>
      </p>
    </form>
  );
}
