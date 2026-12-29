"use client";

import type { HostedMotionProfile, ScenePack } from "@/packages/svg/src/index";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { ChassisFooter, ConsoleHeader, STUDIO_LINKS } from "../chassis/console";
import { WorkflowMap } from "../chassis/workflow-map";
import {
  isStudioCardAvailable,
  projectsForValidatedPreview,
  resolveStudioLiveEvidence,
} from "./studio-card-availability";
import { buildStudioMarkdown, STUDIO_CARD_KINDS, STUDIO_CARD_LABELS } from "./studio-markdown";
import {
  configurationChangedNotice,
  contributionUnavailableNotice,
  previewLoadedNotice,
  retainedPreviewNotice,
  unconfirmedEvidenceNotice,
} from "./studio-messages";
import {
  buildStudioGalleryCards,
  describeProjectActionUrl,
  findProjectDraft,
  starterCiPresentation,
  studioDashboardProjectHeading,
  studioProjectCiReading,
  studioSourceLabel,
} from "./studio-presentation";
import {
  buildStudioConfigurationKey,
  buildStudioRouteUrl,
  buildStudioSceneUrl,
  buildStudioSourceUrl,
  isValidStudioOwner,
  isValidStudioWorkflowInput,
  STUDIO_PREVIEW_DAYS,
  STUDIO_SCENE_IDS,
  STUDIO_SCENE_LABELS,
  STUDIO_SCENE_PACKS,
  isCopyableStudioOrigin,
  isDrawnScenePack,
  isStudioPreviewCurrent,
  resolveStudioBaseUrl,
  studioSelectionFromQuery,
  type StudioCardKind,
} from "./studio-urls";
import {
  pulseboardCardTheme,
  pulseboardEvent,
  pulseboardRepoCountBucket,
  pulseboardSmallCount,
  whenPulseboardReady,
} from "@/lib/pulseboard";
import { fetchJson } from "./studio-fetch";
import { StudioBenchStage, StudioThemeSwatches } from "./studio-bench";
import {
  resolveStudioStage,
  studioDraftFromPreview,
  hasDuplicateStudioRepository,
  studioFieldIssues,
  studioFieldMessageId,
  studioProjectFieldId,
  studioDraftMatchesPreview,
  studioMotionHint,
  studioPreviewRetention,
  studioRetainedNote,
  studioStageNote,
  STUDIO_HANDLE_FIELD_ID,
} from "./studio-draft";
import { StudioCardPreview } from "./studio-card-preview-image";
import { StudioComposer } from "./studio-composer-panel";
import { StudioScenePreview } from "./studio-scene-preview-image";
import { StudioPreviewButtons } from "./studio-svg-preview";
import { scenePreviewToken, sceneReceiptMatches, type SceneImageReceipt, type ScenePreviewView } from "./studio-scene-preview";

type Lifecycle = "planned" | "active" | "maintenance" | "paused" | "archived";
type CardKind = StudioCardKind;

interface ProjectDraft {
  id: number;
  repo: string;
  lifecycle: Lifecycle;
  workflow: string;
  docs: string;
  install: string;
  download: string;
}

interface Freshness {
  generatedAt: string;
  source: string;
  mode: string;
}

interface ProfileSnapshot {
  login: string;
  name: string | null;
  profileUrl: string;
  publicRepositories: number;
  followers: number;
  stars: number;
  forks: number;
  repositoriesTruncated: boolean;
  freshness: Freshness;
}

interface ContributionSnapshot {
  totalContributions: number;
  commits: number;
  issues: number;
  pullRequests: number;
  reviews: number;
  days: Array<{ date: string; count: number; level?: number }>;
  freshness: Freshness;
}

interface ProjectSnapshot {
  repo: string;
  name: string;
  description: string | null;
  sourceUrl: string;
  websiteUrl: string | null;
  lifecycle: Lifecycle;
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  openIssuesAndPullRequests: number;
  ci: { state: string; label: string; url: string | null; checkedAt: string | null };
  releaseState: "published" | "none" | "unavailable";
  release: { tag: string; url: string; download: { name: string; url: string } | null } | null;
}

interface ProjectBoardSnapshot {
  projects: ProjectSnapshot[];
  freshness: Freshness;
}

interface PreviewConfiguration {
  owner: string;
  projects: ProjectDraft[];
  theme: string;
  demo: boolean;
  motion: HostedMotionProfile;
  layout: "wide" | "compact";
  pack: ScenePack;
  scenes: readonly string[];
  hasContributions: boolean;
  hasLanguages: boolean;
  /** The projects exactly as typed when this preview ran, which "Restore last preview settings" writes back. */
  draftProjects: ProjectDraft[];
}

const starterProjects: ProjectDraft[] = [
  { id: 1, repo: "Hello-World", lifecycle: "active", workflow: "", docs: "", install: "", download: "" },
  { id: 2, repo: "Spoon-Knife", lifecycle: "maintenance", workflow: "", docs: "", install: "", download: "" },
];

const starterProfile: ProfileSnapshot = {
  login: "octocat",
  name: "Synthetic preview",
  profileUrl: "https://github.com/octocat",
  publicRepositories: 24,
  followers: 312,
  stars: 487,
  forks: 96,
  repositoriesTruncated: false,
  freshness: { generatedAt: "", source: "synthetic-demo", mode: "demo" },
};

const starterContributionDays = Array.from(
  { length: STUDIO_PREVIEW_DAYS },
  (_, index) => ({ date: `demo-${index}`, count: (index * 5) % 8 }),
);

const starterContributions: ContributionSnapshot = {
  totalContributions: starterContributionDays.reduce((total, day) => total + day.count, 0),
  commits: 284,
  issues: 23,
  pullRequests: 61,
  reviews: 74,
  days: starterContributionDays,
  freshness: { generatedAt: "", source: "synthetic-demo", mode: "demo" },
};

let nextProjectId = 3;
const PLACEHOLDER_BASE_URL = "https://your-commitatlas-host.example";
// Client-side mirror of the shared REPOSITORY rule in packages/github/src/validation.ts.
const REPOSITORY = /^(?!\.{1,2}$)(?!.*\.\.)[a-z\d._-]{1,100}$/i;

/** Moves focus to a refused field once the render that opens its group has committed. */
function focusStudioField(fieldId: string | undefined) {
  if (!fieldId) return;
  globalThis.setTimeout(() => {
    if (typeof document === "undefined") return;
    const field = document.getElementById(fieldId);
    if (!field) return;
    // A group the person closed by hand must not swallow the focus: open every panel around the field.
    for (let panel = field.closest("details"); panel; panel = panel.parentElement?.closest("details") ?? null) panel.open = true;
    field.focus();
  }, 0);
}

export default function StudioClient() {
  const [handle, setHandle] = useState("octocat");
  const [demo, setDemo] = useState(true);
  const [theme, setTheme] = useState("ember");
  const [motion, setMotion] = useState<HostedMotionProfile>("subtle");
  const [pack, setPack] = useState<ScenePack>("survey");
  const gallerySearch = useSyncExternalStore(() => () => {}, () => window.location.search, () => "");
  const gallerySelection = studioSelectionFromQuery(gallerySearch);
  const [sceneOverride, setSceneOverride] = useState<Set<string> | null>(null);
  const [cardOverride, setCardOverride] = useState<Set<CardKind> | null>(null);
  const selectedScenes = useMemo(
    () => sceneOverride ?? new Set<string>(gallerySelection.scene ? [gallerySelection.scene] : []),
    [gallerySelection.scene, sceneOverride],
  );
  const selectedCards = useMemo(
    () => cardOverride ?? new Set<CardKind>(gallerySelection.card ? [gallerySelection.card] : ["atlas", "projects"]),
    [cardOverride, gallerySelection.card],
  );
  const [sceneView, setSceneView] = useState<ScenePreviewView>("profile");
  const [sceneReplay, setSceneReplay] = useState(0);
  const [renderedCards, setRenderedCards] = useState<ReadonlyMap<string, SceneImageReceipt>>(() => new Map());
  const [renderedScenes, setRenderedScenes] = useState<ReadonlyMap<string, SceneImageReceipt>>(() => new Map());
  const [layout, setLayout] = useState<"wide" | "compact">("wide");
  const [projects, setProjects] = useState<ProjectDraft[]>(starterProjects);
  const [profile, setProfile] = useState<ProfileSnapshot>(starterProfile);
  const [contributions, setContributions] = useState<ContributionSnapshot | null>(starterContributions);
  const [board, setBoard] = useState<ProjectBoardSnapshot | null>(null);
  const [phase, setPhase] = useState<"ready" | "loading" | "error">("ready");
  const [notice, setNotice] = useState("Synthetic starter data. Run Preview to refresh it through the API.");
  const [previewCanvas, setPreviewCanvas] = useState<"auto" | "dark" | "light">("auto");
  const [validatedPreview, setValidatedPreview] = useState<{ key: string; origin: string } | null>(null);
  // Configuration keys whose preview request has not produced a validated result.
  // A key is added when a run starts and removed only when that same key succeeds,
  // so it survives a failed refresh of an unchanged configuration. This is a set
  // rather than one key because a run for a different configuration must not
  // overwrite — and thereby forget — an earlier configuration left unconfirmed.
  const [unresolvedRefreshKeys, setUnresolvedRefreshKeys] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [previewConfiguration, setPreviewConfiguration] = useState<PreviewConfiguration>({
    owner: "octocat",
    projects: starterProjects,
    theme: "ember",
    demo: true,
    motion: "subtle",
    layout: "wide",
    pack: "survey",
    scenes: [],
    hasContributions: true,
    hasLanguages: true,
    draftProjects: starterProjects,
  });

  // Usage signal for the Studio itself: no props, and a no-op when the SDK is absent or blocked.
  useEffect(() => whenPulseboardReady(() => { pulseboardEvent({ name: "studio.opened", props: {} }); }), []);

  const activeProjects = useMemo(() => projects.filter((project) => project.repo.trim()), [projects]);
  const configurationKey = useMemo(() => buildStudioConfigurationKey({
    owner: handle,
    projects: activeProjects,
    theme,
    demo,
    days: STUDIO_PREVIEW_DAYS,
    motion,
    layout,
    pack,
    scenes: [...selectedScenes].sort(),
  }), [activeProjects, demo, handle, layout, motion, pack, selectedScenes, theme]);
  const previewConfigurationKey = useMemo(() => buildStudioConfigurationKey({
    owner: previewConfiguration.owner,
    projects: previewConfiguration.projects,
    theme: previewConfiguration.theme,
    demo: previewConfiguration.demo,
    days: STUDIO_PREVIEW_DAYS,
    motion: previewConfiguration.motion,
    layout: previewConfiguration.layout,
    pack: previewConfiguration.pack,
    scenes: previewConfiguration.scenes,
  }), [previewConfiguration]);
  const configurationIsValidated = isStudioPreviewCurrent(configurationKey, validatedPreview);
  const visibleBoard = configurationIsValidated ? board : null;
  const visibleProjectDrafts = configurationIsValidated ? previewConfiguration.projects : activeProjects;
  const boardWithheld = configurationIsValidated && visibleBoard === null && activeProjects.length > 0 && previewConfiguration.projects.length === 0;
  const dashboardHeading = studioDashboardProjectHeading({
    boardCount: visibleBoard ? visibleBoard.projects.length : null,
    visibleDeclaredCount: visibleProjectDrafts.length,
    typedCount: activeProjects.length,
    boardWithheld,
  });
  const visibleNotice = phase === "ready" && validatedPreview && !configurationIsValidated
    ? configurationChangedNotice()
    : notice;
  const { refreshUnresolved, hasCurrentContributions, hasCurrentLanguages } = resolveStudioLiveEvidence({
    demo,
    currentConfigurationKey: configurationKey,
    validatedConfigurationKey: validatedPreview?.key ?? null,
    unresolvedRefreshKeys,
    contributionsPresent: contributions !== null,
    repositoriesTruncated: profile.repositoriesTruncated,
  });
  // The gallery keeps rendering the last validated payload, so it is labelled
  // retained whenever the configuration moved on *or* the newest run for this
  // configuration has not confirmed it yet.
  const retention = studioPreviewRetention(configurationKey, validatedPreview?.key ?? null, previewConfigurationKey, refreshUnresolved);
  const previewIsRetained = retention !== "current";
  const retainedNote = studioRetainedNote(retention, phase === "loading", previewConfiguration.owner);
  // Inline field feedback reads the draft, so it persists until the value is fixed and adds no state.
  const fieldIssues = studioFieldIssues({ handle, projects }, (name) => REPOSITORY.test(name));
  const shownIssues = phase === "error" ? fieldIssues : [];
  const issueFor = (fieldId: string) => shownIssues.find((issue) => issue.fieldId === fieldId)?.message;
  const fieldProps = (fieldId: string) => {
    const message = issueFor(fieldId);
    return {
      id: fieldId,
      "aria-invalid": message ? true : undefined,
      "aria-describedby": message ? studioFieldMessageId(fieldId) : undefined,
    };
  };
  // Synthetic drafts draw at once (a demo render costs no GitHub request); live drafts wait for Preview.
  const stage = resolveStudioStage({
    draft: { owner: handle.trim(), projects: activeProjects, theme, demo, motion, layout },
    preview: {
      owner: previewConfiguration.owner, projects: previewConfiguration.projects, theme: previewConfiguration.theme,
      demo: previewConfiguration.demo, motion: previewConfiguration.motion, layout: previewConfiguration.layout,
    },
    issueCount: fieldIssues.length,
  });
  const stageUrl = buildStudioRouteUrl("atlas", {
    owner: stage.config.owner,
    projects: stage.config.projects,
    theme: stage.config.theme,
    demo: stage.config.demo,
    days: STUDIO_PREVIEW_DAYS,
    motion: stage.config.motion,
    layout: stage.config.layout,
    target: "studio",
  });
  // Restore only exists once a real preview succeeded, and links count: they are part of the draft too.
  const canRestore = validatedPreview !== null && !studioDraftMatchesPreview(
    { owner: handle, demo, theme, motion, layout, pack, scenes: [...selectedScenes], projects },
    { ...previewConfiguration, projects: previewConfiguration.draftProjects },
  );
  const baseUrl = resolveStudioBaseUrl(configurationKey, validatedPreview, PLACEHOLDER_BASE_URL);
  const galleryAvailability = {
    demo: previewConfiguration.demo,
    hasCurrentContributions: previewConfiguration.hasContributions,
    hasCurrentLanguages: previewConfiguration.hasLanguages,
  };
  const galleryCards = buildStudioGalleryCards({
    selectedCards,
    availability: galleryAvailability,
    projectCount: previewConfiguration.projects.length,
  });
  const galleryScenes = STUDIO_SCENE_IDS.filter((id) => previewConfiguration.scenes.includes(id));
  const previewCount = galleryCards.length + galleryScenes.length;
  const previewUrls = useMemo(() => Object.fromEntries(STUDIO_CARD_KINDS.map((kind) => [kind, buildStudioRouteUrl(kind, {
    owner: previewConfiguration.owner,
    projects: previewConfiguration.projects,
    theme: previewConfiguration.theme,
    demo: previewConfiguration.demo,
    days: STUDIO_PREVIEW_DAYS,
    motion: previewConfiguration.motion,
    layout: previewConfiguration.layout,
    target: "studio",
  })])) as Record<CardKind, string>, [previewConfiguration]);
  const markdown = useMemo(() => {
    return buildStudioMarkdown({
      baseUrl,
      owner: previewConfiguration.owner,
      projects: previewConfiguration.projects,
      theme: previewConfiguration.theme,
      demo: previewConfiguration.demo,
      selectedCards,
      renderedCardIds: new Set(STUDIO_CARD_KINDS.filter(id => sceneReceiptMatches(
        renderedCards.get(id), scenePreviewToken(previewConfigurationKey, id, sceneView, sceneReplay),
        previewUrls[id], renderedCards.get(id)?.view ?? sceneView))),
      hasCurrentContributions,
      hasCurrentLanguages,
      motion: previewConfiguration.motion,
      layout: previewConfiguration.layout,
      pack: previewConfiguration.pack,
      selectedScenes,
      renderedSceneIds: new Set(STUDIO_SCENE_IDS.filter((id) => sceneReceiptMatches(
        renderedScenes.get(id), scenePreviewToken(previewConfigurationKey, id, sceneView, sceneReplay),
        buildStudioSceneUrl(id, { owner: previewConfiguration.owner, projects: previewConfiguration.projects,
          theme: previewConfiguration.theme, demo: previewConfiguration.demo, days: STUDIO_PREVIEW_DAYS,
          motion: previewConfiguration.motion, layout: previewConfiguration.layout, pack: previewConfiguration.pack,
          target: "studio" }), renderedScenes.get(id)?.view ?? sceneView))),
    });
  }, [baseUrl, hasCurrentContributions, hasCurrentLanguages, previewConfiguration, previewConfigurationKey, previewUrls, renderedCards, renderedScenes, sceneView, sceneReplay, selectedCards, selectedScenes]);
  const markSceneRendered = useCallback((id: string, token: string, receipt: SceneImageReceipt | null) => {
    setRenderedScenes((current) => {
      if (receipt === null && current.get(id)?.token !== token) return current;
      const next = new Map(current);
      if (receipt) next.set(id, receipt); else next.delete(id);
      return next;
    });
  }, []);
  const markCardRendered = useCallback((id: string, token: string, receipt: SceneImageReceipt | null) => {
    setRenderedCards((current) => {
      if (receipt === null && current.get(id)?.token !== token) return current;
      const next = new Map(current);
      if (receipt) next.set(id, receipt); else next.delete(id);
      return next;
    });
  }, []);
  function changeSceneView(view: ScenePreviewView) {
    setSceneView(view);
    setSceneReplay(current => current + 1);
  }
  const sceneRouteOptions = {
    owner: previewConfiguration.owner,
    projects: previewConfiguration.projects,
    theme: previewConfiguration.theme,
    demo: previewConfiguration.demo,
    days: STUDIO_PREVIEW_DAYS,
    layout: previewConfiguration.layout,
    pack: previewConfiguration.pack,
    target: "studio" as const,
  };
  const previewIsValidated = configurationIsValidated && !refreshUnresolved;
  const markdownReady = previewIsValidated && isCopyableStudioOrigin(baseUrl);
  const visibleMarkdown = markdownReady
    ? markdown || "Select an image and wait for its profile preview to load before copying Markdown."
    : previewIsValidated
      ? "Preview validated. README copying is available from a deployed HTTPS Studio; local previews remain local."
      : "Run Preview to validate this configuration and bind its card URLs before copying Markdown.";

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const login = handle.trim();
    if (!isValidStudioOwner(login)) {
      setPhase("error");
      setNotice(retainedPreviewNotice("Enter a valid GitHub handle before previewing.", profile.login));
      focusStudioField(fieldIssues[0]?.fieldId);
      return;
    }

    const invalidRepo = activeProjects.find((project) => !REPOSITORY.test(project.repo.trim()));
    if (invalidRepo) {
      setPhase("error");
      setNotice(retainedPreviewNotice("Enter a valid repository name before previewing.", profile.login));
      focusStudioField(fieldIssues[0]?.fieldId);
      return;
    }

    if (hasDuplicateStudioRepository(activeProjects)) {
      setPhase("error");
      setNotice(retainedPreviewNotice("List each repository once before previewing.", profile.login));
      focusStudioField(fieldIssues[0]?.fieldId);
      return;
    }

    if (activeProjects.some((project) => !isValidStudioWorkflowInput(project.workflow))) {
      setPhase("error");
      setNotice(retainedPreviewNotice("Enter a valid workflow before previewing: a file name or path such as ci.yml without . or .. segments or control characters, or leave it blank", profile.login));
      focusStudioField(fieldIssues[0]?.fieldId);
      return;
    }

    const requestedConfigurationKey = buildStudioConfigurationKey({
      owner: login,
      projects: activeProjects,
      theme,
      demo,
      days: STUDIO_PREVIEW_DAYS,
      motion,
      layout,
      pack,
      scenes: [...selectedScenes].sort(),
    });

    setPhase("loading");
    setUnresolvedRefreshKeys((current) => new Set(current).add(requestedConfigurationKey));
    setNotice(`Loading ${demo ? "synthetic" : "live public"} GitHub signals for @${login}…`);
    try {
      const common = `user=${encodeURIComponent(login)}&demo=${demo}`;
      const contributionPromise = fetchJson<ContributionSnapshot>(`/api/v1/contributions?${common}&days=${STUDIO_PREVIEW_DAYS}`)
        .then((value) => ({ value, error: null }))
        .catch((error: unknown) => ({ value: null, error }));
      const boardPromise = (activeProjects.length
        ? fetchJson<ProjectBoardSnapshot>(buildStudioRouteUrl("projects", {
            owner: login,
            projects: activeProjects,
            theme,
            demo,
          }, "json"))
        : Promise.resolve(null))
        .then((value) => ({ value, error: null }))
        .catch((error: unknown) => ({ value: null, error }));
      const [nextProfile, contributionResult, boardResult] = await Promise.all([
        fetchJson<ProfileSnapshot>(`/api/v1/profile?${common}`),
        contributionPromise,
        boardPromise,
      ]);

      setProfile(nextProfile);
      setContributions(contributionResult.value);
      setBoard(boardResult.value);
      setSceneReplay(current => current + 1);
      setPreviewConfiguration({
        owner: login,
        projects: projectsForValidatedPreview(activeProjects, !boardResult.error),
        theme,
        demo,
        motion,
        layout,
        pack,
        scenes: [...selectedScenes].sort(),
        hasContributions: contributionResult.value !== null,
        hasLanguages: !nextProfile.repositoriesTruncated,
        draftProjects: projects,
      });
      setValidatedPreview({ key: requestedConfigurationKey, origin: window.location.origin });
      // Resolve only this run's key; any other configuration left unconfirmed stays so.
      setUnresolvedRefreshKeys((current) => {
        const next = new Set(current);
        next.delete(requestedConfigurationKey);
        return next;
      });
      setPhase("ready");
      // Only a bucketed repository count, the data source and small counts: never the handle,
      // repository names or URLs typed into the form.
      pulseboardEvent({
        name: "profile.loaded",
        props: {
          repoCountBucket: pulseboardRepoCountBucket(nextProfile.publicRepositories),
          source: demo ? "synthetic" : "live",
          projects: pulseboardSmallCount(activeProjects.length),
          contributions: contributionResult.value !== null,
        },
      });
      setNotice(
        contributionResult.error
          ? contributionUnavailableNotice()
          : boardResult.error
            ? "Available public signals loaded. Project board is unavailable for this preview and was omitted; no value was guessed."
            : previewLoadedNotice(demo),
      );
    } catch (error) {
      setPhase("error");
      const reason = error instanceof Error ? error.message : "The preview could not be loaded.";
      setNotice(retainedPreviewNotice(reason, profile.login));
    }
  }

  function restoreLastPreview() {
    const restored = studioDraftFromPreview(previewConfiguration);
    setHandle(restored.handle);
    setDemo(restored.demo);
    setTheme(restored.theme);
    setMotion(restored.motion);
    setLayout(restored.layout);
    setPack(restored.pack);
    setSceneOverride(restored.scenes);
    setProjects(restored.projects);
    setPhase("ready");
    setNotice("Restored the settings from your last preview.");
    focusStudioField(STUDIO_HANDLE_FIELD_ID);
  }

  function updateProject(id: number, patch: Partial<ProjectDraft>) {
    setProjects((current) => current.map((project) => project.id === id ? { ...project, ...patch } : project));
  }

  function toggleCard(kind: CardKind) {
    setRenderedCards(current => { const next = new Map(current); next.delete(kind); return next; });
    setCardOverride((current) => {
      const next = new Set(current ?? selectedCards);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  async function copyMarkdown() {
    if (!markdownReady) {
      setNotice("Run Preview on the deployed Studio before copying README Markdown.");
      return;
    }
    if (!markdown) {
      setNotice("Select at least one card before copying Markdown.");
      return;
    }
    try {
      await navigator.clipboard.writeText(markdown);
      setNotice("README Markdown copied to your clipboard.");
      pulseboardEvent({
        name: "card.exported",
        props: { format: "markdown", theme: pulseboardCardTheme(theme), cards: pulseboardSmallCount(selectedCards.size) },
      });
    } catch {
      setNotice("Clipboard access was unavailable. Select the Markdown and copy it manually.");
    }
  }

  return (
    <>
      <a className="skip-link" href="#configure">Skip to the configuration</a>
      <div className="survey" aria-hidden="true" />
      <ConsoleHeader section="Studio" reference="ATL/CH-REV-B" links={STUDIO_LINKS} />

      <main className="studio-page">
      <form className="studio-workspace shell" onSubmit={preview} id="configure" tabIndex={-1} noValidate>
        <section className="studio-bench" aria-labelledby="bench-title">
          <header className="bench-head">
            <p className="eyebrow"><span aria-hidden="true" /> Interactive Studio</p>
            <h1 id="bench-title">Build a card.<br /><em>See it first.</em></h1>
            <p>Pick a handle and a theme. Synthetic mode makes no GitHub request.</p>
          </header>

          <div className="bench-handle">
            <label className="field-label" htmlFor={STUDIO_HANDLE_FIELD_ID}>GitHub handle</label>
            <div className="text-field prefixed">
              <span aria-hidden="true">@</span>
              <input {...fieldProps(STUDIO_HANDLE_FIELD_ID)} value={handle} onChange={(event) => setHandle(event.target.value)} maxLength={39} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
            </div>
            {issueFor(STUDIO_HANDLE_FIELD_ID) && <p className="field-error" id={studioFieldMessageId(STUDIO_HANDLE_FIELD_ID)}>{issueFor(STUDIO_HANDLE_FIELD_ID)}</p>}
          </div>

          {/*
            This `disabled` is load-bearing for the unresolved-evidence invariant, not
            just a double-submit guard. It is the only thing keeping two preview runs
            from overlapping: with two in flight for the same configuration, the first
            to resolve would delete a key the second still owns and re-confirm evidence
            the second has not returned. Comparing keys would not help — both runs share
            one. Allowing concurrent runs requires a monotonic run id, so that a
            resolving run clears the marker only if it is still the newest for its key.
          */}
          <div className="bench-action">
            <button className="preview-button" type="submit" disabled={phase === "loading"}>{phase === "loading" ? "Loading…" : "Preview atlas"}<span aria-hidden="true">→</span></button>
          </div>

          <StudioThemeSwatches value={theme} onChange={setTheme} />

          <StudioBenchStage target={{ url: stageUrl, login: stage.config.owner, demo: stage.config.demo, layout: stage.config.layout }} run={validatedPreview} retention={phase === "loading" && retention === "unconfirmed" ? "refreshing" : retention} waiting={!demo && stage.basis === "live-waiting"} note={studioStageNote(stage.basis, configurationIsValidated && !refreshUnresolved)}>
            <div className="bench-options">
              <fieldset>
                <legend>Layout</legend>
                <label><input type="radio" name="layout" checked={layout === "wide"} onChange={() => setLayout("wide")} /><span>Wide</span></label>
                <label><input type="radio" name="layout" checked={layout === "compact"} onChange={() => setLayout("compact")} /><span>Compact</span></label>
              </fieldset>
              <fieldset>
                <legend>Motion</legend>
                <label><input type="radio" name="motion" checked={motion === "subtle"} onChange={() => setMotion("subtle")} /><span>Subtle</span></label>
                <label><input type="radio" name="motion" checked={motion === "ambient"} onChange={() => setMotion("ambient")} /><span>Ambient</span></label>
                <label><input type="radio" name="motion" checked={motion === "none"} onChange={() => setMotion("none")} /><span>Still</span></label>
                <p className="options-hint">{studioMotionHint(motion)}</p>
              </fieldset>
            </div>
          </StudioBenchStage>

          <fieldset className="bench-source">
            <legend>Data source</legend>
            <label><input type="radio" name="mode" checked={demo} onChange={() => setDemo(true)} /><span><strong>Synthetic</strong></span></label>
            <label><input type="radio" name="mode" checked={!demo} onChange={() => setDemo(false)} /><span><strong>Live public</strong></span></label>
            <p>{demo ? "Made-up numbers. No request goes to GitHub." : "Public GitHub data. It is requested only when you press Preview."}</p>
          </fieldset>

          <div className="bench-note">
            <p className={`studio-notice ${phase}`} role="status" aria-live="polite">{visibleNotice}</p>
            {canRestore && (
              <button className="restore-button" type="button" onClick={restoreLastPreview} disabled={phase === "loading"}>Restore last preview settings</button>
            )}
          </div>

        </section>

        <section className="studio-more" aria-labelledby="more-title">
          <div className="panel-heading"><span>01</span><div><p>Optional</p><h2 id="more-title">More settings</h2></div></div>

          {/* Arriving from the Gallery with a card or scene chosen: show the group that holds the choice. */}
          <details className="studio-group" open={gallerySelection.scene ? true : undefined}>
            <summary><strong>Scene pack and scenes</strong><small>{selectedScenes.size} scene{selectedScenes.size === 1 ? "" : "s"} · {pack}</small></summary>
            <div className="studio-group-body">
              <p className="group-help">Scenes are extra plates drawn from the same data. Pick a pack for their geometry.</p>
              <fieldset className="segmented-field">
                <legend>Scene pack</legend>
                {STUDIO_SCENE_PACKS.map((value) => (
                  <label key={value}>
                    <input type="radio" name="pack" checked={pack === value} disabled={!isDrawnScenePack(value)} onChange={() => setPack(value)} />
                    <span><strong>{value[0].toUpperCase() + value.slice(1)}</strong><small>{!isDrawnScenePack(value) ? "No scene here draws it yet" : value === "survey" ? "Default geometry" : "Alternate geometry"}</small></span>
                  </label>
                ))}
              </fieldset>

              <fieldset className="card-picker">
                <legend>Scenes to show &amp; copy</legend>
                {STUDIO_SCENE_IDS.map((id) => (
                  <label key={id}>
                    <input type="checkbox" checked={selectedScenes.has(id)} onChange={() => setSceneOverride((current) => {
                      const next = new Set(current ?? selectedScenes);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    })} />
                    <span>{STUDIO_SCENE_LABELS[id]}</span>
                  </label>
                ))}
              </fieldset>
            </div>
          </details>

          <details className="studio-group" open={gallerySelection.card ? true : undefined}>
            <summary><strong>Cards and preview views</strong><small>{selectedCards.size} card{selectedCards.size === 1 ? "" : "s"}</small></summary>
            <div className="studio-group-body">
              <p className="group-help">Choose which cards appear below and go into the README Markdown.</p>
              <fieldset className="card-picker">
                <legend>Cards to show &amp; copy</legend>
                {STUDIO_CARD_KINDS.map((kind) => {
                  const available = isStudioCardAvailable(kind, { demo, hasCurrentContributions, hasCurrentLanguages });
                  return (
                    <label key={kind}>
                      <input type="checkbox" checked={selectedCards.has(kind)} disabled={!available} onChange={() => toggleCard(kind)} />
                      <span>{STUDIO_CARD_LABELS[kind]}</span>
                    </label>
                  );
                })}
                {!demo && refreshUnresolved && (
                  <p className="card-availability-note">{unconfirmedEvidenceNotice()}</p>
                )}
                {!demo && !refreshUnresolved && !hasCurrentContributions && (
                  <p className="card-availability-note">Atlas, Streak, Breakdown, Rhythm, and Activity are omitted until this live preview has contribution history.</p>
                )}
                {!demo && !refreshUnresolved && !hasCurrentLanguages && (
                  <p className="card-availability-note">Languages stays selected but is omitted until this live preview has a complete public repository list.</p>
                )}
              </fieldset>

              <fieldset className="preview-tools">
                <legend>Preview tools</legend>
                <p>Apply to the card and scene previews below. Each image also has its own controls.</p>
                <StudioPreviewButtons view={sceneView} choose={changeSceneView} disabled={selectedScenes.size === 0 && selectedCards.size === 0} />
              </fieldset>
            </div>
          </details>

          <details className="studio-group">
            <summary><strong>Projects</strong><small>{projects.length} of 6</small></summary>
            <div className="studio-group-body">
              <p className="field-help">Declare lifecycle yourself. CommitAtlas never guesses it from commit recency.</p>
              <div className="project-config-list">
                {projects.map((project, index) => {
                  const repoId = studioProjectFieldId(project.id, "repo");
                  const workflowId = studioProjectFieldId(project.id, "workflow");
                  const repoIssue = issueFor(repoId);
                  const workflowIssue = issueFor(workflowId);
                  return (
                    <details key={project.id} open={index === 0}>
                      <summary><span>{String(index + 1).padStart(2, "0")}</span><strong>{project.repo || "New project"}</strong><small>{project.lifecycle}</small></summary>
                      <div className="project-fields">
                        <label>Repository<input {...fieldProps(repoId)} aria-label={`Project ${index + 1} repository`} value={project.repo} onChange={(event) => updateProject(project.id, { repo: event.target.value })} maxLength={100} placeholder="repository-name" />{repoIssue && <small className="field-error" id={studioFieldMessageId(repoId)}>{repoIssue}</small>}</label>
                        <label>Lifecycle<select aria-label={`Project ${index + 1} lifecycle`} value={project.lifecycle} onChange={(event) => updateProject(project.id, { lifecycle: event.target.value as Lifecycle })}><option value="planned">Planned</option><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="paused">Paused</option><option value="archived">Archived</option></select></label>
                        <label>Workflow (optional)<input {...fieldProps(workflowId)} aria-label={`Project ${index + 1} workflow (optional)`} value={project.workflow} onChange={(event) => updateProject(project.id, { workflow: event.target.value })} maxLength={120} placeholder="ci.yml" />{workflowIssue && <small className="field-error" id={studioFieldMessageId(workflowId)}>{workflowIssue}</small>}</label>
                        <label>Docs URL (optional)<input aria-label={`Project ${index + 1} docs URL (optional)`} type="text" value={project.docs} onChange={(event) => updateProject(project.id, { docs: event.target.value })} maxLength={500} placeholder="https://…" inputMode="url" /></label>
                        <label>Install URL (optional)<input aria-label={`Project ${index + 1} install URL (optional)`} type="text" value={project.install} onChange={(event) => updateProject(project.id, { install: event.target.value })} maxLength={500} placeholder="https://…" inputMode="url" /></label>
                        <label>Download URL (optional)<input aria-label={`Project ${index + 1} download URL (optional)`} type="text" value={project.download} onChange={(event) => updateProject(project.id, { download: event.target.value })} maxLength={500} placeholder="https://…" inputMode="url" /></label>
                        <button className="remove-project" type="button" aria-label={`Remove ${project.repo || "project"}, project ${index + 1}`} onClick={() => setProjects((current) => current.filter((item) => item.id !== project.id))}>Remove {project.repo || "project"}</button>
                      </div>
                    </details>
                  );
                })}
              </div>
              <button className="add-project" type="button" aria-label={`Add project (${projects.length} of 6 configured)`} onClick={() => projects.length < 6 && setProjects((current) => [...current, { id: nextProjectId++, repo: "", lifecycle: "planned", workflow: "", docs: "", install: "", download: "" }])} disabled={projects.length >= 6}>+ Add project</button>
            </div>
          </details>
        </section>

        <section className="studio-preview-panel" id="preview" aria-labelledby="preview-title">
          <div className="panel-heading preview-heading"><span>02</span><div><p>Evidence preview</p><h2 id="preview-title">@{profile.login}</h2></div><div className={`mode-chip ${profile.freshness.mode}`}><i />{profile.freshness.mode === "demo" ? "Synthetic" : profile.freshness.mode}</div></div>
          {retainedNote && <p className="retained-note">{retainedNote}</p>}

          <div className="gallery-heading">
            <div><p>Selected cards &amp; scenes</p><h3>{previewCount} preview{previewCount === 1 ? "" : "s"}</h3></div>
            <fieldset className="preview-canvas-control">
              <legend>Preview canvas</legend>
              {(["auto", "dark", "light"] as const).map((canvas) => (
                <label key={canvas}>
                  <input type="radio" name="preview-canvas" checked={previewCanvas === canvas} onChange={() => setPreviewCanvas(canvas)} />
                  <span>{canvas[0].toUpperCase() + canvas.slice(1)}</span>
                </label>
              ))}
            </fieldset>
          </div>

          <div className={`studio-card-gallery canvas-${previewCanvas}`}>
            {galleryCards.map((card) => (
              <StudioCardPreview
                key={scenePreviewToken(previewConfigurationKey, card.kind, sceneView, sceneReplay)}
                card={card}
                url={previewUrls[card.kind]}
                stillUrl={buildStudioRouteUrl(card.kind, { ...sceneRouteOptions, motion: "none" })}
                view={sceneView}
                token={scenePreviewToken(previewConfigurationKey, card.kind, sceneView, sceneReplay)}
                onRendered={markCardRendered}
                login={profile.login}
                source={studioSourceLabel(card.kind === "profile" || card.kind === "languages"
                  ? profile.freshness.source
                  : card.kind === "projects"
                    ? board?.freshness.source ?? (previewConfiguration.demo ? "synthetic-demo" : "")
                    : contributions?.freshness.source ?? (previewConfiguration.demo ? "synthetic-demo" : ""))}
                retained={previewIsRetained}
              />
            ))}
            {previewCount === 0 && (
              <div className="empty-gallery">
                <strong>No previews selected</strong>
                <span>Select an available card or scene in Configuration, then run Preview to validate it for Markdown.</span>
              </div>
            )}
            {galleryScenes.map((id) => (
              <StudioScenePreview
                key={scenePreviewToken(previewConfigurationKey, id, sceneView, sceneReplay)}
                id={id}
                title={STUDIO_SCENE_LABELS[id]}
                pack={previewConfiguration.pack}
                url={buildStudioSceneUrl(id, { ...sceneRouteOptions, motion: previewConfiguration.motion })}
                stillUrl={buildStudioSceneUrl(id, { ...sceneRouteOptions, motion: "none" })}
                view={sceneView}
                token={scenePreviewToken(previewConfigurationKey, id, sceneView, sceneReplay)}
                onRendered={markSceneRendered}
                retained={previewIsRetained}
              />
            ))}
          </div>

          <StudioComposer
            options={{ ...sceneRouteOptions, motion: previewConfiguration.motion }}
            revision={scenePreviewToken(previewConfigurationKey, "composer", "profile", sceneReplay)}
            current={previewIsValidated}
          />

          <div className="dashboard-heading"><div><p>Project dashboard</p><h3>{dashboardHeading}</h3></div><span>Open links below</span></div>
          <div className="dashboard-list">
            {visibleBoard ? visibleBoard.projects.map((project) => <ProjectRow key={project.repo} project={project} draft={findProjectDraft(projects, project.name)} boardMode={visibleBoard.freshness.mode} />) : null}
            {!visibleBoard && visibleProjectDrafts.map((project) => <StarterProjectRow key={project.id} project={project} owner={handle.trim() || "octocat"} />)}
            {!visibleProjectDrafts.length && <div className="empty-projects"><strong>No project board available</strong><span>Add repositories or run Preview again to build a project-health dashboard.</span></div>}
          </div>

          <div className="markdown-panel">
            <div><p>README Markdown</p><button type="button" onClick={copyMarkdown} disabled={!markdownReady || !markdown}>Copy Markdown</button></div>
            <textarea aria-label="Generated README Markdown" readOnly value={visibleMarkdown} />
            {/*
              The withheld-evidence explanation also lives beside the card picker, in the
              other column. Repeat it here: this is where the short Markdown is read and
              copied, so the reason it is short has to be legible without looking away.
            */}
            {!demo && refreshUnresolved && (
              <small>{unconfirmedEvidenceNotice()}</small>
            )}
            {!markdownReady && (
              <small>{previewIsValidated
                ? "This preview is valid, but local URLs remain preview-only. Open the deployed Studio to copy portable README Markdown."
                : "Copy stays disabled until Preview validates this exact configuration on a deployed Studio. Local URLs remain preview-only."}</small>
            )}
          </div>
        </section>
      </form>

      <WorkflowMap compact />
      </main>
      <ChassisFooter note="Unknown stays unknown · Stale stays stale · Your work stays yours" />
    </>
  );
}

function ProjectRow({ project, draft, boardMode }: { project: ProjectSnapshot; draft?: ProjectDraft; boardMode: string }) {
  const docs = describeProjectActionUrl(draft?.docs);
  const install = describeProjectActionUrl(draft?.install);
  const download = describeProjectActionUrl(draft?.download);
  const ci = studioProjectCiReading({ boardMode, state: project.ci.state, label: project.ci.label });
  // An invalid typed download stays visible instead of being masked by the release fallback.
  const downloadHref = download.href ?? (download.raw ? null : project.release?.download?.url ?? null);
  const actions = [
    ["Source", project.sourceUrl], ["Website", project.websiteUrl], ["Docs", docs.href],
    ["Install", install.href], ["Download", downloadHref],
    ["Release", project.release?.url], ["CI", project.ci.url],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  const invalid = [
    { label: "Docs", presentation: docs },
    { label: "Install", presentation: install },
    { label: "Download", presentation: download },
  ].filter((item) => item.presentation.error);
  return (
    <article className="dashboard-project">
      <div className="project-title"><span className="signal-mark" data-state={ci.state} aria-hidden="true" /><div><h4>{project.name}</h4><p>{project.description || "No repository description supplied."}</p></div><span className="lifecycle-chip">{project.lifecycle}</span></div>
      <dl><div><dt>CI</dt><dd className={ci.tone}>{ci.label}</dd></div><div><dt>Release</dt><dd className={project.releaseState === "unavailable" ? "unknown" : undefined}>{releaseLabel(project)}</dd></div><div><dt>Language</dt><dd>{project.primaryLanguage || "Unavailable"}</dd></div><div><dt>Stars</dt><dd>{formatNumber(project.stars)}</dd></div></dl>
      {(actions.length > 0 || invalid.length > 0) && <div className="project-actions">{actions.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label}<span aria-hidden="true">↗</span></a>)}{invalid.map(({ label, presentation }) => <span key={label} className="project-action-invalid">{label}: {presentation.raw} <small role="alert">{presentation.error}</small></span>)}</div>}
    </article>
  );
}

function releaseLabel(project: ProjectSnapshot): string {
  if (project.release) return project.release.tag;
  return project.releaseState === "none" ? "None observed" : "Unavailable";
}

function StarterProjectRow({ project, owner }: { project: ProjectDraft; owner: string }) {
  const ci = starterCiPresentation(project.workflow);
  const docs = describeProjectActionUrl(project.docs);
  const install = describeProjectActionUrl(project.install);
  const download = describeProjectActionUrl(project.download);
  const trimmedOwner = owner.trim();
  const ownerValid = isValidStudioOwner(trimmedOwner);
  const sourceHref = buildStudioSourceUrl(trimmedOwner, project.repo);
  const sourceInvalid = !ownerValid && project.repo.trim()
    ? { raw: `${trimmedOwner}/${project.repo.trim()}`, error: "Enter a valid GitHub handle before following the Source link." }
    : null;
  const actions = [["Source", sourceHref], ["Docs", docs.href], ["Install", install.href], ["Download", download.href]].filter((item): item is [string, string] => Boolean(item[1]));
  const invalid = [
    { label: "Docs", presentation: docs },
    { label: "Install", presentation: install },
    { label: "Download", presentation: download },
    ...(sourceInvalid ? [{ label: "Source", presentation: { raw: sourceInvalid.raw, href: null, error: sourceInvalid.error } }] : []),
  ].filter((item) => item.presentation.error);
  return <article className="dashboard-project synthetic"><div className="project-title"><span className="signal-mark" data-state={ci.state} aria-hidden="true" /><div><h4>{project.repo}</h4><p>Synthetic project preview — run Preview to load the API.</p></div><span className="lifecycle-chip">{project.lifecycle}</span></div><dl><div><dt>CI</dt><dd className={ci.tone}>{ci.label}</dd></div><div><dt>Release</dt><dd>Unavailable</dd></div><div><dt>Workflow</dt><dd>{ci.workflowLabel}</dd></div><div><dt>Source</dt><dd>Synthetic</dd></div></dl><div className="project-actions">{actions.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label}<span aria-hidden="true">↗</span></a>)}{invalid.map(({ label, presentation }) => <span key={label} className="project-action-invalid">{label}: {presentation.raw} <small role="alert">{presentation.error}</small></span>)}</div></article>;
}

function formatNumber(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value)
    : "—";
}
