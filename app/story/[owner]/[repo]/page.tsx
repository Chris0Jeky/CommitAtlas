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
import { StoryAsk } from "../../story-ask";
import { StoryVisit } from "../../story-visit";
import { findStory } from "@/lib/story/catalog";
import { STORY_REPO } from "@/lib/story/name";
import { decodeStoryOutline } from "@/lib/story/outline";
import { STORY_PICTURES, storyMomentPath, storyMomentPicturePath, storyPath, storyPictureAlt, storyPicturePath } from "@/lib/story/pictures";
import { PAGE_ROBOTS, SITE_NAME, SITE_ORIGIN } from "@/lib/site";
import { storyCount, storyLength, storyMomentTitle } from "@/lib/story/words";
import "../../story.css";

type Props = { params: Promise<{ owner: string; repo: string }>; searchParams: Promise<{ at?: string | string[]; i?: string | string[] }> };

/** The moment a shared link names. Anything else is the whole story, never an error. */
function momentAt(recording: StoryRecording, at: string | string[] | undefined): number | undefined {
  const index = recording.moments.findIndex((moment) => moment.id === at);
  return index < 0 ? undefined : index;
}

/** What a link to any other repository shows. The shape comes from the link itself, so no number is claimed here. */
function visitMetadata(repo: string, given: string | string[] | undefined, at: string | string[] | undefined): Metadata {
  if (!STORY_REPO.test(repo)) return {};
  const title = `The story of ${repo}`;
  const description = `Open it and watch ${repo} rise out of the sea as an island: the first commit is the summit, today is the shore. Your own browser reads its public history from GitHub.`;
  const outline = typeof given === "string" && decodeStoryOutline(given) ? given : null;
  // Which moment it is cannot be told from here, but a link followed from its preview still has to open there.
  const query = [typeof at === "string" && /^[a-z0-9-]{1,60}$/u.test(at) ? `at=${at}` : "", outline ? `i=${outline}` : ""].filter(Boolean).join("&");
  const url = `${storyPath(repo)}${query ? `?${query}` : ""}`;
  const { width, height } = STORY_PICTURES.share;
  const picture = { url: `${storyPath(repo)}/picture.png${outline ? `?i=${outline}` : ""}`, width, height, alt: `${repo} as an island in a dark sea.` };
  return {
    // Any name leads to such a page, whether or not the repository exists, so none of them belongs in a search engine.
    title, description, robots: { index: false, follow: true }, alternates: { canonical: storyPath(repo) },
    openGraph: { type: "website", siteName: SITE_NAME, url, title, description, images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture] },
  };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { owner, repo } = await params;
  const entry = findStory(owner, repo);
  if (!entry) { const { i, at } = await searchParams; return visitMetadata(`${owner}/${repo}`, i, at); }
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
  if (!entry) {
    // Not one of ours: the reader's own browser asks GitHub. This server never does, so it cannot know whether it exists.
    const name = `${owner}/${repo}`;
    if (!STORY_REPO.test(name)) notFound();
    const { at } = await searchParams;
    return (
      <>
        <ConsoleHeader section="Story" reference="READ BY YOU" links={STORY_LINKS} />
        <main className="story-page">
          <StoryVisit key={name} repo={name} at={typeof at === "string" ? at : undefined} />
          <noscript><p className="shell story-lead">Your own browser reads this repository from GitHub, and that needs JavaScript. The stories below work without it.</p></noscript>
          <section className="shell" aria-labelledby="others-title">
            <StoryAsk another>Any public repository on GitHub, yours too.</StoryAsk>
            <h2 className="story-heading" id="others-title">Ready <em>to watch</em></h2>
            <StoryShelf />
          </section>
        </main>
        <ChassisFooter note="Read from GitHub by your own browser" />
      </>
    );
  }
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
          <StoryAsk another>Any public repository on GitHub, yours too.</StoryAsk>
          <h2 className="story-heading" id="others-title">Other <em>islands</em></h2>
          <StoryShelf except={recording.repo} />
          <p className="story-lead"><Link href="/story">All stories</Link></p>
        </section>
      </main>
      <ChassisFooter note={`Recorded from public Git history · ${recording.repo}`} />
    </>
  );
}
