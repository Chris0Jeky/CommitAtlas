import type { StoryRecording } from "@commit-atlas/core/story";
import { STORY_PICTURES, storyMarkdown, storyPictureAlt, storyPicturePath, storySlug } from "@/lib/story/pictures";
import { StoryCopy } from "./story-copy";

/** The still of the story: the chart as it will look in a README, the Markdown for it, and the files. */
export function StoryKeep({ recording }: { recording: StoryRecording }) {
  const markdown = storyMarkdown(recording);
  const { width, height } = STORY_PICTURES.chart;
  const file = (picture: keyof typeof STORY_PICTURES) => ({
    href: storyPicturePath(recording.repo, picture), download: `${storySlug(recording.repo)}${STORY_PICTURES[picture].suffix}`,
  });
  return (
    <section className="story-keep shell" id="keep" aria-labelledby="keep-title">
      <h2 id="keep-title">Take it <em>with you</em></h2>
      <p className="story-lead">The same island as a still chart. It is one small SVG file, it follows the reader&apos;s light or dark setting, and it opens the playable story when clicked.</p>
      <picture>
        <source media="(prefers-color-scheme: light)" srcSet={storyPicturePath(recording.repo, "chartLight")} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={storyPicturePath(recording.repo, "chart")} alt={storyPictureAlt(recording)} width={width} height={height} loading="lazy" />
      </picture>
      <div className="story-keep-row">
        <div>
          <h3>For a README</h3>
          {/* A scrolling block has to be reachable by keyboard. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <pre tabIndex={0} aria-label="README Markdown"><code>{markdown}</code></pre>
          <StoryCopy text={markdown} label="Copy the Markdown" />
        </div>
        <div>
          <h3>The files</h3>
          <ul>
            <li><a {...file("chart")}>Chart, dark</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chartLight")}>Chart, light</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chartTall")}>Chart, tall</a> <small>SVG, 900 x 1200</small></li>
            <li><a {...file("share")}>The scene</a> <small>JPG, 1200 x 630</small></li>
          </ul>
        </div>
      </div>
    </section>
  );
}
