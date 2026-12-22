import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChassisFooter, ConsoleHeader } from "../../../chassis/console";
import { StoryPlayer } from "../../story-player";
import { StoryMoments, StoryReading } from "../../story-moments";
import { STORY_LINKS, StoryShelf } from "../../story-shelf";
import { findStory, storyPath } from "@/lib/story/catalog";
import { PAGE_ROBOTS } from "@/lib/site";
import { storyCount, storyLength } from "@/lib/story/words";
import "../../story.css";

type Props = { params: Promise<{ owner: string; repo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) return {};
  const { recording } = entry;
  const title = `The story of ${recording.repo}`;
  const description = `${storyLength(recording.span)} and ${storyCount(recording.commits)} commits of ${recording.repo}, played as an island growing out of the sea. Every moment opens its source.`;
  return { title, description, robots: PAGE_ROBOTS, alternates: { canonical: storyPath(recording.repo) } };
}

export default async function StoryPage({ params }: Props) {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) notFound();
  const { recording, about } = entry;
  const poster = `/api/v1/stories/${recording.repo}`;
  return (
    <>
      <a className="skip-link" href="#moments">Skip to the moments</a>
      <ConsoleHeader section="Story" reference={recording.head.slice(0, 7)} links={STORY_LINKS} />
      <main className="story-page">
        <StoryPlayer key={recording.repo} recording={recording} poster={poster} />

        <StoryReading recording={recording} />

        <section className="story-moments shell" id="moments" aria-labelledby="moments-title">
          <h2 id="moments-title">The moments, <em>with their sources</em></h2>
          <p className="story-lead">{about} Everything below comes from its Git history up to commit <code>{recording.head.slice(0, 10)}</code>.</p>
          <StoryMoments recording={recording} />
        </section>

        <section className="shell" aria-labelledby="others-title">
          <h2 className="story-heading" id="others-title">Other <em>islands</em></h2>
          <StoryShelf except={recording.repo} />
          <p className="story-lead"><Link href="/story">All stories</Link></p>
        </section>
      </main>
      <ChassisFooter note={`Recorded from public Git history · ${recording.repo}`} />
    </>
  );
}
