import type { HostedMotionProfile, ScenePack } from "@/packages/svg/src/index";
import { isValidStudioOwner, isValidStudioWorkflowInput } from "./studio-urls";

/** The slice of a project draft the first-screen rules read. */
export interface StudioDraftProject {
  id: number;
  repo: string;
  workflow: string;
}

export interface StudioFieldIssue {
  /** DOM id of the input that owns the message. */
  fieldId: string;
  message: string;
}

export const STUDIO_HANDLE_FIELD_ID = "studio-handle";
export const studioProjectFieldId = (id: number, field: "repo" | "workflow") => `studio-project-${id}-${field}`;
export const studioFieldMessageId = (fieldId: string) => `${fieldId}-message`;

/**
 * Persistent inline messages for the draft, in the order Preview refuses it: the handle, then every
 * repository, then every workflow. It reads only the draft, so the message stays on the field until
 * the value is fixed and needs no state of its own. A project with a blank repository is not part of
 * the preview and is never reported.
 */
export function studioFieldIssues(
  draft: { handle: string; projects: readonly StudioDraftProject[] },
  isRepository: (name: string) => boolean,
): StudioFieldIssue[] {
  const issues: StudioFieldIssue[] = [];
  if (!isValidStudioOwner(draft.handle.trim())) {
    issues.push({
      fieldId: STUDIO_HANDLE_FIELD_ID,
      message: "Enter a GitHub handle: letters, numbers and single hyphens, up to 39 characters.",
    });
  }
  const active = draft.projects.filter((project) => project.repo.trim());
  for (const project of active) {
    if (!isRepository(project.repo.trim())) {
      issues.push({
        fieldId: studioProjectFieldId(project.id, "repo"),
        message: "Use a repository name: letters, numbers, dots, hyphens and underscores, up to 100 characters.",
      });
    }
  }
  for (const project of active) {
    if (!isValidStudioWorkflowInput(project.workflow)) {
      issues.push({
        fieldId: studioProjectFieldId(project.id, "workflow"),
        message: "Use a file name or path such as ci.yml, without . or .. segments, or leave it blank.",
      });
    }
  }
  return issues;
}

/** Every setting the draft can restore. Mirrors the validated preview, nothing else. */
export interface StudioDraftSettings<Project extends StudioDraftProject> {
  owner: string;
  demo: boolean;
  theme: string;
  motion: HostedMotionProfile;
  layout: "wide" | "compact";
  pack: ScenePack;
  scenes: readonly string[];
  /** The projects as typed when the preview ran, before any were withheld for a failed board. */
  draftProjects: readonly Project[];
}

/** What "Restore last preview settings" writes back into the form. */
export function studioDraftFromPreview<Project extends StudioDraftProject>(preview: StudioDraftSettings<Project>) {
  return {
    handle: preview.owner,
    demo: preview.demo,
    theme: preview.theme,
    motion: preview.motion,
    layout: preview.layout,
    pack: preview.pack,
    scenes: new Set(preview.scenes),
    projects: preview.draftProjects.map((project) => ({ ...project })),
  };
}

/** The settings that decide what the large card looks like. */
export interface StudioStageConfig<Project extends { repo: string; lifecycle: string; workflow?: string }> {
  owner: string;
  projects: Project[];
  theme: string;
  demo: boolean;
  motion: HostedMotionProfile;
  layout: "wide" | "compact";
}

export type StudioStageBasis = "draft" | "preview" | "live-waiting" | "invalid-draft";

/**
 * Which configuration the large card draws. A synthetic draft renders at once because a demo render
 * costs no GitHub request. A live draft never does: the card keeps showing the last preview until
 * Preview runs. A draft with an invalid field would only 400, so it falls back to the last preview too.
 */
export function resolveStudioStage<Project extends { repo: string; lifecycle: string; workflow?: string }>(input: {
  draft: StudioStageConfig<Project>;
  preview: StudioStageConfig<Project>;
  issueCount: number;
}): { config: StudioStageConfig<Project>; basis: StudioStageBasis } {
  if (!input.draft.demo) return { config: input.preview, basis: "live-waiting" };
  if (input.issueCount > 0) return { config: input.preview, basis: "invalid-draft" };
  return { config: input.draft, basis: "draft" };
}

/** One plain line under the large card saying what it is and what the person can do next. */
export function studioStageNote(basis: StudioStageBasis, previewed: boolean): string {
  if (basis === "live-waiting") {
    return "Live data loads when you press Preview. This card is the last preview.";
  }
  if (basis === "invalid-draft") return "A field needs a valid value before this card updates. It shows the last preview.";
  return previewed
    ? "Matches the last preview."
    : "Synthetic draft. Press Preview to check it before copying Markdown.";
}
