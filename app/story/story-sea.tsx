import Link from "next/link";
import { placeStoryArchipelago } from "@commit-atlas/svg/story";
import { STORIES } from "@/lib/story/catalog";
import { STORY_SEAS, storyPath } from "@/lib/story/pictures";

/**
 * All the stories in one sea. Each island opens its story. The same links stand below with their
 * words, so a keyboard and a screen reader meet each of them once.
 */
export function StorySea() {
  const recordings = STORIES.map(({ recording }) => recording);
  const phone = "(max-width: 720px)";
  const calm = "(prefers-reduced-motion: reduce)";
  return (
    <div className="story-sea shell">
      <picture>
        <source media={`${phone} and ${calm}`} srcSet={STORY_SEAS.tall.path} width={STORY_SEAS.tall.width} height={STORY_SEAS.tall.height} />
        <source media={phone} srcSet={STORY_SEAS.tallGrow.path} width={STORY_SEAS.tallGrow.width} height={STORY_SEAS.tallGrow.height} />
        <source media={calm} srcSet={STORY_SEAS.wide.path} />
        <img src={STORY_SEAS.wideGrow.path} width={STORY_SEAS.wideGrow.width} height={STORY_SEAS.wideGrow.height}
          alt={`${recordings.length} projects as islands in one sea, on one calendar: ${recordings.map(({ repo }) => repo).join(", ")}.`} />
      </picture>
      {(["wide", "tall"] as const).map((layout) => (
        <div key={layout} data-layout={layout} aria-hidden="true">
          {placeStoryArchipelago(recordings, { layout }).map(({ repo, x, y, rx, ry }) => (
            <Link key={repo} href={storyPath(repo)} tabIndex={-1} title={`Play the story of ${repo}`}
              style={{ left: share(x - rx), top: share(y - ry), width: share(rx * 2), height: share(ry * 2) }} />
          ))}
        </div>
      ))}
    </div>
  );
}

const share = (value: number) => `${(value * 100).toFixed(2)}%`;
