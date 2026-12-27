import { drawLinkPicture } from "@/lib/story/link-picture";
import { STORY_REPO } from "@/lib/story/name";
import { decodeStoryOutline } from "@/lib/story/outline";

/**
 * `/story/<owner>/<name>/picture.png?i=<outline>`: what a shared link to a story shows.
 *
 * It is drawn from the address alone. It calls neither GitHub nor anything else and stores nothing, so
 * the same address is always the same picture.
 */
export async function GET(request: Request, context: { params: Promise<{ owner: string; repo: string }> }): Promise<Response> {
  const { owner, repo } = await context.params;
  const name = `${owner}/${repo}`;
  if (!STORY_REPO.test(name)) {
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" } });
  }
  const outline = decodeStoryOutline(new URL(request.url).searchParams.get("i"));
  return new Response(await drawLinkPicture({ repo: name, outline }), {
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
