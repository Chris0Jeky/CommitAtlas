"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { readRepoName } from "@/lib/story/github";
import { storyPath } from "@/lib/story/pictures";

/** The way to any public repository: type its name, or paste its address. The next page does the reading. */
export function StoryAsk({ children }: { children?: React.ReactNode }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState(false);
  const id = useId();
  const go = (event: FormEvent) => {
    event.preventDefault();
    const repo = readRepoName(name);
    setProblem(repo === null);
    if (repo) router.push(storyPath(repo));
  };
  return (
    <form className="story-ask" onSubmit={go} noValidate>
      <label htmlFor={id}>Open any public repository</label>
      <div>
        <input id={id} value={name} onChange={(event) => { setName(event.target.value); setProblem(false); }} placeholder="owner/name or its address" autoCapitalize="none" autoComplete="off" autoCorrect="off"
          enterKeyHint="go" spellCheck={false} aria-invalid={problem} aria-describedby={`${id}-says`} />
        <button type="submit">Raise it</button>
      </div>
      <p id={`${id}-says`} role={problem ? "alert" : undefined} data-problem={problem || undefined}>
        {problem ? "Write it as owner/name, for example d3/d3, or paste its GitHub address." : children}
      </p>
    </form>
  );
}
