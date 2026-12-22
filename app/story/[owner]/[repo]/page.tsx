import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChassisFooter, ConsoleHeader } from "../../../chassis/console";
import { StoryPlayer } from "../../story-player";
import { STORY_LINKS, StoryShelf } from "../../story-shelf";
import { findStory, storyPath } from "@/lib/story/catalog";
import { PAGE_ROBOTS } from "@/lib/site";
import { STORY_ORIGIN_WORDS, storyCount, storyDayText, storyLength, storyMomentAnchor, storyMomentsIn, storySourceWords } from "@/lib/story/words";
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

        <section className="story-read shell" aria-labelledby="read-title">
          <h2 id="read-title">How to read <em>the island</em></h2>
          <dl>
            <div><dt>The summit</dt><dd>is the first commit. The shore is the last day recorded, {storyDayText(recording.span.to)}.</dd></div>
            <div><dt>Each contour</dt><dd>is {recording.stepDays === 1 ? "one day" : `${recording.stepDays} days`} of history. Wide bands mean many files changed.</dd></div>
            <div><dt>Direction</dt><dd>is a place in the file tree. The coast bulges where the work went.</dd></div>
            <div><dt>A cliff</dt><dd>is silence: time passed and no file changed.</dd></div>
          </dl>
        </section>

        <section className="story-moments shell" id="moments" aria-labelledby="moments-title">
          <h2 id="moments-title">The moments, <em>with their sources</em></h2>
          <p className="story-lead">{about} Everything below comes from its Git history up to commit <code>{recording.head.slice(0, 10)}</code>.</p>
          <ol className="story-chapters">
            {recording.chapters.map((chapter) => (
              <li key={chapter.from}>
                <div className="story-chapter"><h3>{chapter.title}</h3><p>{chapter.line}</p></div>
                <ol>
                  {storyMomentsIn(recording, chapter).map((moment) => (
                    <li key={moment.id} data-origin={moment.origin}>
                      <time dateTime={moment.date}>{storyDayText(moment.date)}</time>
                      <div>
                        <h4><a href={`#${storyMomentAnchor(moment)}`}>{moment.title}</a></h4>
                        {moment.quote && <blockquote>{moment.quote}</blockquote>}
                        {moment.detail && <p>{moment.detail}</p>}
                        <p className="story-source"><span>{STORY_ORIGIN_WORDS[moment.origin]}</span> <a href={moment.url} target="_blank" rel="noreferrer">{storySourceWords(moment)} <span aria-hidden="true">↗</span></a></p>
                      </div>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
          <details className="story-limits">
            <summary>What this recording does not know</summary>
            <ul>{recording.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
          </details>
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
