"use client";

import Link from "next/link";
import { useState } from "react";
import type { StoryArchipelagoSpot } from "@commit-atlas/svg/story";
import { STORY_SEAS, storyPath } from "@/lib/story/pictures";

/**
 * All the stories in one sea. Each island opens its story. The same links stand below with their
 * words, so a keyboard and a screen reader meet each of them once.
 */
export function StorySea({ alt, spots }: { alt: string; spots: Readonly<Record<"wide" | "tall", readonly StoryArchipelagoSpot[]>> }) {
  const [still, setStill] = useState(false);
  const phone = "(max-width: 720px)";
  const calm = "(prefers-reduced-motion: reduce)";
  const { tall, wide, tallGrow, wideGrow } = STORY_SEAS;
  return (
    <div className="story-sea shell">
      <div>
        <picture>
          {!still && <source media={`${phone} and ${calm}`} srcSet={tall.path} width={tall.width} height={tall.height} />}
          <source media={phone} srcSet={still ? tall.path : tallGrow.path} width={tall.width} height={tall.height} />
          {!still && <source media={calm} srcSet={wide.path} />}
          <img src={still ? wide.path : wideGrow.path} width={wide.width} height={wide.height} alt={alt} />
        </picture>
        {(["wide", "tall"] as const).map((layout) => (
          <div key={layout} data-layout={layout} aria-hidden="true">
            {spots[layout].map(({ repo, x, y, rx, ry }) => (
              <Link key={repo} href={storyPath(repo)} tabIndex={-1} title={`Play the story of ${repo}`}
                style={{ left: share(x - rx), top: share(y - ry), width: share(rx * 2), height: share(ry * 2) }} />
            ))}
          </div>
        ))}
      </div>
      <p className="story-sea-hold"><button type="button" onClick={() => setStill(!still)}>{still ? "Raise them again" : "Show the finished sea"}</button></p>
    </div>
  );
}

const share = (value: number) => `${(value * 100).toFixed(2)}%`;
