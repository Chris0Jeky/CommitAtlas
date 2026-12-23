import type { Metadata } from "next";
import { ChassisFooter, ConsoleHeader } from "../chassis/console";
import Link from "next/link";
import { StoryAsk } from "./story-ask";
import { StoryOpen } from "./story-open";
import { StorySea } from "./story-sea";
import { STORY_LINKS, StoryShelf } from "./story-shelf";
import { StoryYours } from "./story-yours";
import { STORY_HISTORY_COMMAND } from "@commit-atlas/core/story-history";
import { placeStoryArchipelago } from "@commit-atlas/svg/story";
import { PAGE_ROBOTS, SITE_NAME, sharePicture } from "@/lib/site";
import { STORIES } from "@/lib/story/catalog";
import { storyPath } from "@/lib/story/pictures";
import { storySeaAlt } from "@/lib/story/pictures";
import "./story.css";

const title = "Every project is an island";
const description = "Watch a project's real Git history rise out of the sea as an island. Pick one and press play.";
const picture = sharePicture("stories", storySeaAlt(STORIES.map(({ recording }) => recording)));

export const metadata: Metadata = {
  title: "Stories",
  description,
  robots: PAGE_ROBOTS,
  alternates: { canonical: "/story" },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_GB", url: "/story", title, description, images: [picture] },
  twitter: { card: "summary_large_image", title, description, images: [picture] },
};

/** Opening one is a reading from GitHub, so nothing of it is fetched before it is chosen. */
const TryLink = ({ repo }: { repo: string }) => <Link href={storyPath(repo)} prefetch={false}>{repo}</Link>;

export default function StoriesPage() {
  const recordings = STORIES.map(({ recording }) => recording);
  return (
    <>
      <a className="skip-link" href="#stories">Skip to the stories</a>
      <ConsoleHeader section="Stories" reference="ATL/ISLES" links={STORY_LINKS} />
      <main className="story-page">
        <header className="story-intro shell">
          <h1>Every project <em>is an island.</em></h1>
          <p>The first commit is the summit. Each stretch of work adds a ring of land, and each silence leaves a cliff. Pick one and watch it rise.</p>
          <StoryAsk>Your own browser reads it from GitHub: no sign-in and no key. This site gets only the name.</StoryAsk>
          <p className="story-try">Try <TryLink repo="vitejs/vite" />, <TryLink repo="rust-lang/rust" /> or <TryLink repo="torvalds/linux" />. A large one takes about a minute.</p>
        </header>
        <StorySea alt={storySeaAlt(recordings)} spots={{ wide: placeStoryArchipelago(recordings), tall: placeStoryArchipelago(recordings, { layout: "tall" }) }} />
        <StoryYours />
        <section className="shell" id="stories" aria-label="Stories"><StoryShelf /></section>
        <StoryOpen command={STORY_HISTORY_COMMAND} />
      </main>
      <ChassisFooter note="Recorded from public Git history" />
    </>
  );
}
