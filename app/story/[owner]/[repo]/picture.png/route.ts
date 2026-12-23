import { drawLinkPicture } from "@/lib/story/link-picture";
import { decodeStoryOutline } from "@/lib/story/outline";

/**
 * `/story/<owner>/<name>/picture.png?i=<outline>`: what a shared link to a story shows.
 *
 * It is drawn from the address alone. It calls neither GitHub nor anything else and stores nothing, so
 * the same address is always the same picture.
 */
/** The rule for `repo` in a story recording (packages/core/src/story-recording.ts). */
const REPO = /^(?!-)[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/u;

export async function GET(request: Request, context: { params: Promise<{ owner: string; repo: string }> }): Promise<Response> {
  const { owner, repo } = await context.params;
  const name = `${owner}/${repo}`;
  if (!REPO.test(name)) {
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
