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
  const listed = new Set<string>();
  for (const project of active) {
    const name = project.repo.trim().toLowerCase();
    if (isRepository(project.repo.trim()) && listed.has(name)) {
      issues.push({ fieldId: studioProjectFieldId(project.id, "repo"), message: "This repository is already in the list. Use each one once." });
    }
    listed.add(name);
    if (!isRepository(project.repo.trim())) {
      issues.push({
        fieldId: studioProjectFieldId(project.id, "repo"),
        message: "Use a repository name: letters, numbers, dots, hyphens and underscores, up to 100 characters, without two dots in a row.",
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

/** GitHub ignores letter case in repository names, and the projects API refuses the same one twice. */
export function hasDuplicateStudioRepository(projects: readonly { repo: string }[]): boolean {
  const names = projects.map((project) => project.repo.trim().toLowerCase()).filter(Boolean);
  return new Set(names).size !== names.length;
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
    return "Live data loads only when you press Preview.";
  }
  if (basis === "invalid-draft") return "A field needs a valid value before this card updates.";
  return previewed
    ? "Matches the last preview."
    : "Synthetic draft. Press Preview to check it before copying Markdown.";
}

export type StudioRetention = "current" | "moved-on" | "unconfirmed";

/**
 * Whether the cards on screen still describe the draft. It compares against the key the last
 * successful run was requested with, not the stored configuration: a board that failed removes its
 * projects from the stored configuration, which would otherwise mark a fully current run as old.
 * "unconfirmed" is the same settings with a refresh that has not (or not yet) confirmed them.
 */
export function studioPreviewRetention(
  currentKey: string,
  validatedKey: string | null,
  previewKey: string,
  refreshUnresolved: boolean,
): StudioRetention {
  if (currentKey !== (validatedKey ?? previewKey)) return "moved-on";
  return refreshUnresolved ? "unconfirmed" : "current";
}

export function studioRetainedNote(retention: StudioRetention, loading: boolean, owner: string): string | null {
  if (retention === "moved-on") {
    return `These cards show the previous preview for @${owner}. Your draft is different, so they do not describe it yet.`;
  }
  if (retention === "unconfirmed") {
    return loading
      ? `Refreshing @${owner}. These cards stay as the last confirmed run until it finishes.`
      : `The latest refresh of these settings did not finish. These cards are the last confirmed run for @${owner}.`;
  }
  return null;
}

type MatchProject = { repo: string; lifecycle: string; workflow: string; docs: string; install: string; download: string };
export interface StudioComparableDraft {
  owner: string;
  demo: boolean;
  theme: string;
  motion: string;
  layout: string;
  pack: string;
  scenes: readonly string[];
  projects: readonly MatchProject[];
}

/** True when the draft equals the preview settings, links included, so Restore has nothing to undo. */
export function studioDraftMatchesPreview(draft: StudioComparableDraft, preview: StudioComparableDraft): boolean {
  const normal = (value: StudioComparableDraft) => JSON.stringify({
    owner: value.owner.trim(), demo: value.demo, theme: value.theme, motion: value.motion, layout: value.layout,
    pack: value.pack, scenes: [...value.scenes].sort(),
    projects: value.projects.filter((project) => project.repo.trim()).map((project) => [
      project.repo.trim(), project.lifecycle, project.workflow.trim(), project.docs.trim(), project.install.trim(), project.download.trim(),
    ]),
  });
  return normal(draft) === normal(preview);
}

/**
 * The big card may start a live request only as the result of a new Preview run. `run` is the token
 * of the newest successful run; `adoptedRun` the one the card last adopted. Synthetic is always free.
 */
export function studioStageMayRequest(demo: boolean, run: unknown, adoptedRun: unknown): boolean {
  return demo || run !== adoptedRun;
}

export type StudioStageRetention = StudioRetention | "refreshing";

/** A preview can be confirmed while its picture is not: until the newest card has arrived, the one on screen is older. */
export function studioStageRetention(retention: StudioStageRetention, picture: { newest: boolean; failed: boolean }): StudioStageRetention {
  if (retention !== "current") return retention;
  if (picture.failed) return "unconfirmed";
  return picture.newest ? "current" : "refreshing";
}

/** The chip and the extra line over the large card. A live card that nothing newer confirms never says "Live public" alone. */
export function studioStageState(shownDemo: boolean, retention: StudioStageRetention): { chip: string; tone: "demo" | "live" | "stale"; line: string | null } {
  if (shownDemo) return { chip: "Synthetic", tone: "demo", line: null };
  if (retention === "current") return { chip: "Live public", tone: "live", line: null };
  return {
    chip: "Previous live", tone: "stale",
    line: retention === "refreshing" ? "Refreshing. This is the last confirmed card."
      : retention === "unconfirmed" ? "The latest refresh did not finish. This is the last confirmed card, so its readings may be old."
        : "This is the previous live preview, not your current draft.",
  };
}

/**
 * Which held picture the large card shows. The newest synthetic picture must not stand in for a live
 * one the page still holds, so each kind is kept and the live one is matched by its exact address.
 */
export function pickStudioStagePicture<Picture extends { url: string }>(target: { url: string; demo: boolean }, held: { demo: Picture | null; live: Picture | null }, last: Picture | null): Picture | null {
  if (target.demo) return held.demo ?? last;
  return held.live?.url === target.url ? held.live : last;
}

export function studioMotionHint(motion: string): string {
  if (motion === "ambient") return "Adds a slow looping texture. It loops here and stops after 45 seconds in a README.";
  if (motion === "none") return "No animation at all. Best for a static export.";
  return "One short entrance animation, then the card holds still.";
}
