import type { Metadata } from "next";
import type { StoryRecording } from "@commit-atlas/core/story";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChassisFooter, ConsoleHeader } from "../../../chassis/console";
import { StoryFilm } from "../../story-film";
import { StoryKeep } from "../../story-keep";
import { StoryPlayer } from "../../story-player";
import { StoryMoments, StoryReading } from "../../story-moments";
import { STORY_LINKS, StoryShelf } from "../../story-shelf";
import { findStory } from "@/lib/story/catalog";
import { STORY_PICTURES, storyMomentPath, storyMomentPicturePath, storyPath, storyPictureAlt, storyPicturePath } from "@/lib/story/pictures";
import { PAGE_ROBOTS, SITE_NAME, SITE_ORIGIN } from "@/lib/site";
import { storyCount, storyLength, storyMomentTitle } from "@/lib/story/words";
import "../../story.css";

type Props = { params: Promise<{ owner: string; repo: string }>; searchParams: Promise<{ at?: string | string[] }> };

/** The moment a shared link names. Anything else is the whole story, never an error. */
function momentAt(recording: StoryRecording, at: string | string[] | undefined): number | undefined {
  const index = recording.moments.findIndex((moment) => moment.id === at);
  return index < 0 ? undefined : index;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) return {};
  const { recording } = entry;
  const start = momentAt(recording, (await searchParams).at);
  const moment = start === undefined ? null : recording.moments[start]!;
  const title = moment ? storyMomentTitle(recording.repo, moment) : `The story of ${recording.repo}`;
  const whole = `${storyLength(recording.span)} and ${storyCount(recording.commits)} commits of ${recording.repo}, played as an island growing out of the sea. Every moment opens its source.`;
  const words = moment?.quote ? `“${moment.quote}”` : moment?.detail;
  const description = words ? `${words} ${whole}` : whole;
  // A preview is fetched again from this address, so a shared moment has to name itself. Search engines get one page.
  const url = moment ? storyMomentPath(recording.repo, moment) : storyPath(recording.repo);
  const { width, height } = STORY_PICTURES.share;
  const picture = moment
    ? { url: storyMomentPicturePath(recording.repo, moment), width, height, alt: `The island of ${recording.repo} as it stood then. ${title}.` }
    : { url: storyPicturePath(recording.repo, "share"), width, height, alt: storyPictureAlt(recording) };
  return {
    title, description, robots: PAGE_ROBOTS, alternates: { canonical: storyPath(recording.repo) },
    openGraph: { type: "website", siteName: SITE_NAME, url, title, description, images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture] },
  };
}

export default async function StoryPage({ params, searchParams }: Props) {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) notFound();
  const { recording, about } = entry;
  const start = momentAt(recording, (await searchParams).at);
  return (
    <>
      <a className="skip-link" href="#moments">Skip to the moments</a>
      <ConsoleHeader section="Story" reference={recording.head.slice(0, 7)} links={STORY_LINKS} />
      <main className="story-page">
        {/* A canvas whose scene was released cannot be drawn on again, so another opening moment is another player. */}
        <StoryPlayer key={`${recording.repo} ${start}`} recording={recording} poster={storyPicturePath(recording.repo, "chart")} start={start} shared />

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
