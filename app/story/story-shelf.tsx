import Link from "next/link";
import { STORIES } from "@/lib/story/catalog";
import { STORY_PICTURES, storyPath, storyPicturePath } from "@/lib/story/pictures";
import { SOURCE_REPOSITORY } from "@/lib/site";
import { storyCount, storyLength } from "@/lib/story/words";

export const STORY_LINKS = [
  { href: "/", label: "Overview" },
  { href: "/story", label: "Stories" },
  { href: "/gallery", label: "Gallery" },
  { href: "/studio", label: "Studio" },
  { href: SOURCE_REPOSITORY, label: "GitHub", external: true },
] as const;

/** Every island is a portrait, so the shelf shows the islands and very little else. */
export function StoryShelf({ except }: { except?: string }) {
  return (
    <ul className="story-shelf">
      {STORIES.filter(({ recording }) => recording.repo !== except).map(({ recording, about }) => {
        const [owner, name] = recording.repo.split("/") as [string, string];
        return (
          <li key={recording.repo}>
            <Link href={storyPath(recording.repo)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={storyPicturePath(recording.repo, "scene")} alt="" width={STORY_PICTURES.scene.width} height={STORY_PICTURES.scene.height} loading="lazy" />
              <span className="shelf-name"><small>{owner} /</small> <strong>{name}</strong></span>
              <span className="shelf-about">{about}</span>
              <span className="shelf-sum">{storyLength(recording.span)} · {storyCount(recording.commits)} commits</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
