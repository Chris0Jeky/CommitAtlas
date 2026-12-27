import { storySummit, type StoryMoment, type StoryRecording } from "@commit-atlas/core/story";
import { STORY_ORIGIN_WORDS, storyDayText, storyMomentAnchor, storyMomentsIn, storySourceWords } from "@/lib/story/words";

export function StorySource({ moment }: { moment: StoryMoment }) {
  if (moment.url === null) return <span>{storySourceWords(moment)}</span>;
  return <a href={moment.url} target="_blank" rel="noreferrer">{storySourceWords(moment)} <span aria-hidden="true">↗</span></a>;
}

/** What each feature of the island stands for, with this recording's own numbers. */
export function StoryReading({ recording }: { recording: StoryRecording }) {
  return (
    <section className="story-read shell" aria-labelledby="read-title">
      <h2 id="read-title">How to read <em>the island</em></h2>
      <dl>
        <div><dt>The summit</dt><dd>is {storySummit(recording)}. The shore is the last day recorded, {storyDayText(recording.span.to)}.</dd></div>
        <div><dt>Each contour</dt><dd>is {recording.stepDays === 1 ? "one day" : `${recording.stepDays} days`} of history. A wider band means more files changed.</dd></div>
        <div><dt>Direction</dt><dd>is a place in the file tree. The coast bulges where the work went. The outline is bent a little so it reads as land. A pin for the whole project, such as a release, has a day but no direction.</dd></div>
        <div><dt>A cliff</dt><dd>is silence: time passed and no file changed.</dd></div>
      </dl>
    </section>
  );
}

/** The whole story as text: every chapter, every moment, every source. */
export function StoryMoments({ recording }: { recording: StoryRecording }) {
  return (
    <>
      <ol className="story-chapters">
        {recording.chapters.map((chapter) => (
          <li key={chapter.from}>
            <div className="story-chapter"><h3>{chapter.title}</h3><p>{chapter.line}</p></div>
            <ol>
              {storyMomentsIn(recording, chapter).map((moment) => (
                <li key={moment.id} id={storyMomentAnchor(moment)} data-origin={moment.origin}>
                  <time dateTime={moment.date}>{storyDayText(moment.date)}</time>
                  <div>
                    <h4><a href={`#${storyMomentAnchor(moment)}`}>{moment.title}</a></h4>
                    {moment.quote && <blockquote>{moment.quote}</blockquote>}
                    {moment.detail && <p>{moment.detail}</p>}
                    <p className="story-source"><span>{STORY_ORIGIN_WORDS[moment.origin]}</span> <StorySource moment={moment} /></p>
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
    </>
  );
}
