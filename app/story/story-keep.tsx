import type { StoryRecording } from "@commit-atlas/core/story";
import { STORY_PICTURES, storyMarkdown, storyPicturePath, storySlug } from "@/lib/story/pictures";
import { StoryReadmeChart } from "./story-readme";

/** The story to take away: the chart as it will look in a README, the Markdown for it, and the files. */
export function StoryKeep({ recording }: { recording: StoryRecording }) {
  const file = (picture: keyof typeof STORY_PICTURES) => ({
    href: storyPicturePath(recording.repo, picture), download: `${storySlug(recording.repo)}${STORY_PICTURES[picture].suffix}`,
  });
  return (
    <section className="story-keep shell" id="keep" aria-labelledby="keep-title">
      <h2 id="keep-title">Take it <em>with you</em></h2>
      <p className="story-lead">The same island as a chart that grows, or as a still one. It is one small SVG file, it follows the reader&apos;s light or dark setting, and it opens the playable story when clicked.</p>
      <StoryReadmeChart recording={{ repo: recording.repo, span: recording.span, commits: recording.commits }}
        markdowns={{ grow: storyMarkdown(recording, "grow"), still: storyMarkdown(recording, "still") }}>
        <div>
          <h3>The files</h3>
          <ul>
            <li><a {...file("chartGrow")}>Growing, dark</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chartGrowLight")}>Growing, light</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chart")}>Chart, dark</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chartLight")}>Chart, light</a> <small>SVG, 1200 x 630</small></li>
            <li><a {...file("chartTall")}>Chart, tall</a> <small>SVG, 900 x 1200</small></li>
            <li><a {...file("share")}>The scene</a> <small>JPG, 1200 x 630</small></li>
          </ul>
        </div>
      </StoryReadmeChart>
    </section>
  );
}
