import { cardSvgResponse } from "@/lib/card-response";
import { demoProfile } from "@/lib/github/demo";
import { GitHubClient } from "@/lib/github/client";
import { parseSvgLanguagesQuery } from "@/lib/svg-routes";
import { toLanguagesCard } from "@/lib/svg-adapters";
import { apiErrorResponse, canonicalSvgRedirect, optionsResponse } from "@/lib/http";
import { getGitHubToken } from "@/lib/runtime-env";
import { motionRenderMetadata, renderLanguagesCard } from "@/packages/svg/src/index";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const query = parseSvgLanguagesQuery(new URL(request.url).searchParams);
    const token = getGitHubToken();
    const publicData = query.demo || !token;
    const redirect = canonicalSvgRedirect(request, query.canonical, publicData);
    if (redirect) return redirect;
    const snapshot = query.demo
      ? demoProfile(query.user)
      : await new GitHubClient({ token }).fetchProfile(query.user);
    const body = renderLanguagesCard(toLanguagesCard(snapshot), {
      theme: query.theme,
      motion: query.motion,
      motionTarget: query.motionTarget,
      title: `${snapshot.login} languages`,
      description: "Public repository-language distribution by repository count; this is not a measure of proficiency.",
    });
    return await cardSvgResponse(request, body, { edgeSeconds: 900, publicData, inlineStyles: motionRenderMetadata(query.motion).inlineStyles }, "languages", snapshot.freshness.mode);
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export function OPTIONS(): Response {
  return optionsResponse();
}
