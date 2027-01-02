import { cardSvgResponse } from "@/lib/card-response";
import { apiErrorResponse, canonicalSvgRedirect, optionsResponse } from "@/lib/http";
import { fetchPortfolioSnapshot, toAtlasCard } from "@/lib/portfolio";
import { getGitHubToken } from "@/lib/runtime-env";
import { parseSvgAtlasQuery } from "@/lib/svg-routes";
import { motionRenderMetadata, renderAtlasCard } from "@/packages/svg/src/index";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const query = parseSvgAtlasQuery(new URL(request.url).searchParams);
    const token = getGitHubToken();
    const publicData = query.demo || !token;
    const redirect = canonicalSvgRedirect(request, query.canonical, publicData);
    if (redirect) return redirect;
    const snapshot = await fetchPortfolioSnapshot({
      user: query.user,
      days: query.days,
      demo: query.demo,
      token,
      repositories: query.repos,
      lifecycles: query.states,
      workflows: query.workflows,
    });
    const card = toAtlasCard(snapshot);
    const body = renderAtlasCard(card, {
      theme: query.theme,
      motion: query.motion,
      motionTarget: query.motionTarget,
      width: query.layout === "compact" ? 480 : 860,
      title: `${query.user} · CommitAtlas developer atlas`,
      description: "Public GitHub contribution rhythm, density, collaboration mix, languages, and configured project health.",
    });
    return await cardSvgResponse(request, body, {
      edgeSeconds: 300,
      publicData,
      inlineStyles: motionRenderMetadata(query.motion).inlineStyles,
    }, "atlas", card.dataState ?? snapshot.freshness.mode);
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export function OPTIONS(): Response {
  return optionsResponse();
}
