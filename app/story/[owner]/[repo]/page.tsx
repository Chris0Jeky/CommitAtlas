import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChassisFooter, ConsoleHeader } from "../../../chassis/console";
import { StoryFilm } from "../../story-film";
import { StoryKeep } from "../../story-keep";
import { StoryPlayer } from "../../story-player";
import { StoryMoments, StoryReading } from "../../story-moments";
import { STORY_LINKS, StoryShelf } from "../../story-shelf";
import { findStory } from "@/lib/story/catalog";
import { STORY_PICTURES, storyPath, storyPictureAlt, storyPicturePath } from "@/lib/story/pictures";
import { PAGE_ROBOTS, SITE_NAME, SITE_ORIGIN } from "@/lib/site";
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
  const { width, height } = STORY_PICTURES.share;
  const picture = { url: storyPicturePath(recording.repo, "share"), width, height, alt: storyPictureAlt(recording) };
  return {
    title, description, robots: PAGE_ROBOTS, alternates: { canonical: storyPath(recording.repo) },
    openGraph: { type: "website", siteName: SITE_NAME, url: storyPath(recording.repo), title, description, images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture] },
  };
}

export default async function StoryPage({ params }: Props) {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) notFound();
  const { recording, about } = entry;
  return (
    <>
      <a className="skip-link" href="#moments">Skip to the moments</a>
      <ConsoleHeader section="Story" reference={recording.head.slice(0, 7)} links={STORY_LINKS} />
      <main className="story-page">
        <StoryPlayer key={recording.repo} recording={recording} poster={storyPicturePath(recording.repo, "chart")} />

        <StoryReading recording={recording} />

        <section className="story-moments shell" id="moments" aria-labelledby="moments-title">
          <h2 id="moments-title">The moments, <em>with their sources</em></h2>
          <p className="story-lead">{about} Everything below comes from its Git history up to commit <code>{recording.head.slice(0, 10)}</code>.</p>
          <StoryMoments recording={recording} />
        </section>

        <StoryFilm recording={recording} address={`${SITE_ORIGIN}${storyPath(recording.repo)}`.replace("https://", "")} />
        <StoryKeep recording={recording} />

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
