<div align="center">

# CommitAtlas

### Your GitHub work, mapped clearly.

CommitAtlas turns public GitHub activity into SVG cards for a profile README: contributions, streaks, languages and project status. Pick your cards in the Studio, preview them, and copy the Markdown. No sign-in is needed. Old or missing data is labelled, and nobody is ranked.

[![CI](https://github.com/Chris0Jeky/CommitAtlas/actions/workflows/ci.yml/badge.svg)](https://github.com/Chris0Jeky/CommitAtlas/actions/workflows/ci.yml)
[![License: GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-ff7a45.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-ffc857.svg)](tsconfig.json)

[Open the live Studio](https://commit-atlas.commit-atlas.workers.dev/studio) ·
[Play a project's story](https://commit-atlas.commit-atlas.workers.dev/story) ·
[Run the demonstration](docs/DEMO_GUIDE.md) ·
[Product direction](docs/PRODUCT_DIRECTION.md) ·
[Live project state](docs/PROJECT_STATE.md)

<a href="https://commit-atlas.commit-atlas.workers.dev/story/git/git">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: light)" srcset="public/islands/git--git-light.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="public/islands/git--git.svg">
    <source media="(prefers-color-scheme: light)" srcset="public/islands/git--git-grow-light.svg">
    <img src="public/islands/git--git-grow.svg" alt="The history of git/git drawn as an island: the summit is the first commit in 2005, each contour is a step of time, and the shore is December 2026." width="900">
  </picture>
</a>

<sub>A story: the history of <code>git/git</code> drawn as an island. The summit is the first commit, and the shore is December 2026.</sub>

</div>

## What CommitAtlas is

CommitAtlas is an open-source toolkit for showing your public GitHub work in a README or on a web page. Use the hosted cards by URL, or have the CLI or GitHub Action write the same cards as files.

- It reads public GitHub data, plus the project status you declare yourself, and draws SVG cards, project lists and portfolio views. The same input gives the same output.
- It states where every reading came from, what window it covers, how fresh it is, and what is unavailable.
- When GitHub is unavailable, a hosted card can show its last good copy for up to seven days, clearly marked as stale.
- It does not infer private work, language proficiency, productivity, project success, or a universal developer rank.
- It complements **Developer Lens**, which owns private/local interpretation; **Pulseboard**, which owns private operational evidence; and the GitHub profile repository, which owns final publication choices.

The product direction is a deterministic, privacy-aware generative profile graphics engine: factual instruments today; evidence-labelled maps, signatures, scenes, and findings only when their contracts and rendering behavior are proven.

## Current product boundary

**Released:** [v0.4.0](https://github.com/Chris0Jeky/CommitAtlas/releases/tag/v0.4.0) (28 August 2026): the Studio, eight hosted card routes, and ten static card types through the CLI and Action.

**On `main` since then, not in a tagged release:** the scenes, `/gallery`, `/story`, the Delivery card, ambient and cinematic motion, the absolute contribution density bands, and the Pulseboard SDK. The live site is deployed from `main`, so it is ahead of v0.4.0. The list below describes `main`.

- This checkout provides eight hosted card routes, four hosted scene routes, the Studio, and a synthetic `/gallery`.
- Hosted URLs and the Studio accept `none | subtle | ambient`; the package and static generator also accept `cinematic`, subject to each scene's supported profiles. Atlas and Activity (`#126`, `#452`) use compiler-backed ambient density motion, and the eight non-activity standalone instrument cards (Profile, Streak, Breakdown, Rhythm, Languages, Projects, Cadence, Releases; `#127`, `#474`) compile one bounded ambient texture each. Studio previews request the closed `target=studio` query for indefinite CSS loops, while copied README embeds omit it and stop at 45 seconds. Stale, unavailable, empty, and inactive views stay still; the Delivery evidence card retains compatible load motion, and registered scenes use the motion compiler for their own textures.
- The source CLI and bundled Node 24 Action support eleven card types: the hosted eight plus static Cadence, Releases, and opt-in Delivery. The ten ordinary types share one public portfolio snapshot; Delivery requires a GitHub token and separate public PR-flow evidence.
- The current source exports the CSS/SMIL motion compiler, deterministic scene engine, and fifteen registered scenes, including the first Developer Signature, Project constellation, Craft ring, Delivery loop, Narrative, Quiet craft, Contribution city, Reactor, and System weather. All fifteen support the `survey` pack, and Reactor also supports `orbital`, `spectral`, and `terminal`; pack grids render dimmed behind readings.
- [Developer Signature](docs/SIGNATURE_SCENE.md) renders the complete validated synthetic C0 Lens projection through the static generator. It supports `none | ambient`, prints every exact axis reading and the complete coverage/privacy/freshness context, and stays still when stale. Its Gallery evidence is Derived with a separate Stale state. The rebuilt Action delivers the same paired artifacts. Signature has no hosted endpoint or selectable Studio scene. The [CI receipt](docs/SIGNATURE_EVIDENCE.md) records its merged source, 312 geometry cases, 14 playback/control rows and verified delivery.
- [Stories](docs/STORY_RECORDING.md) play a repository's real Git history as an island that grows: the summit is the first commit, a contour is a step of time, a direction is a place in the file tree and a silence is a cliff. Type the name of any public repository and your own browser reads it from GitHub, with no sign-in and no key, and says so when a long history is only partly read; the link you send shows its island. Ten histories are recorded in full, from CPython's 1990 to this project's 2026; the page can also raise an island from a clone on your own computer, and nothing is uploaded. Every moment from Git opens its source.
- Dark and light bundles can be rendered from one fetch, with exact artifact validation and SHA-256 manifests.
- The optional design fascia, rack, and evidence ladder explain the visual system; they are not additional cards or a monitoring service.
- A bounded, pinned Developer Lens C0 method-trial summary can appear on the landing page. It is invented research evidence with explicit limitations, not a person-level signal.
- The Studio and landing pages load the Pulseboard SDK 3.2.0 with a visible **Beta** bar and a choice of categories; SVG cards and JSON routes never load it. See [Usage measurement](#usage-measurement).
- npm registry publication and a GitHub Marketplace listing are not claimed. Packages are built and pack-verified from source only.

**Open:** remaining Atlas ambient acceptance (#126) and the remaining card work under #111, the complete GitHub/browser motion matrix (#113) and measured budgets (#114), further Lens scenes, research-finding scenes and the remaining catalogue under #111. The C0 projection reader (#145), standalone card ambient adoption (#127, merged in #474), and Chronograph's scoped browser acceptance (#344) are complete. Owner C1/profile publication remains disabled under #170 / Q-9 No. The implementation programme and source status are in [EXPANSION_PLAN.md](docs/EXPANSION_PLAN.md).

After successful CI for a `main` push, the deployment workflow attempts Cloudflare publication when its credentials are configured, then verifies the returned origin. A source or CI receipt alone is not a deployment receipt.

## The evidence model

CommitAtlas keeps four kinds of information visibly separate:

1. **Observed facts** — values obtained directly from the declared public source.
2. **Derived readings** — transparent calculations over those facts, such as density, momentum, or the personal rhythm summary.
3. **Configured intent** — owner-declared lifecycle, named workflow, or approved project links.
4. **Missing or stale evidence** — unavailable, restricted, expired, unsupported, or temporarily served from a marked last-good snapshot.

The rhythm score summarizes consistency and breadth inside the displayed window. It is not a GitHub rank and is never compared across people.

Registered scenes use their canonical model as a deterministic visual seed, but spectacle must never carry an unstated claim. Everything remains readable at frame zero; unavailable never animates as healthy; identical inputs must produce byte-identical output.

## Surfaces in source

| Surface | What it shows | Hosted route / static file |
| --- | --- | --- |
| Atlas | Density, heatmap, streaks, collaboration mix, momentum, rhythm, languages, project health | `/api/v1/cards/atlas.svg` / `atlas.svg` |
| Profile | Public repositories, followers, following, stars, contribution total | `/api/v1/cards/profile.svg` / `profile.svg` |
| Streak | Current and longest-in-window streak, active days, last activity | `/api/v1/cards/streak.svg` / `streak.svg` |
| Breakdown | Exact window counts when available; otherwise explicitly labelled public-profile percentages | `/api/v1/cards/breakdown.svg` / `breakdown.svg` |
| Rhythm | Personal consistency from density, streak, and momentum — not a rank | `/api/v1/cards/rhythm.svg` / `rhythm.svg` |
| Activity | Bounded daily contribution graph and exact date window | `/api/v1/cards/activity.svg` / `activity.svg` |
| Languages | Repository-language share, never guessed proficiency | `/api/v1/cards/languages.svg` / `languages.svg` |
| Projects | Up to six curated projects with lifecycle, named-workflow CI, release, and freshness | `/api/v1/projects.svg` / `projects.svg`, `projects.json`, `projects.md` |
| Evidence coverage | Calendar, activity-mix, CI, release, and collection-scope coverage for one public snapshot | `/api/v1/scenes/evidence-coverage.svg` / `scene-evidence-coverage.svg` |
| Activity terrain | Weekly contribution terrain, supplied streak, and latest-release markers | `/api/v1/scenes/activity-terrain.svg` / `scene-activity-terrain.svg` |
| Chronograph | Day/week/month coverage, supplied streak, and latest-release markers with separate numbered labels | `/api/v1/scenes/chronograph.svg` / `scene-chronograph.svg` |
| Lifecycle map | Declared project lifecycle with independent CI, release, and freshness signals | `/api/v1/scenes/lifecycle-map.svg` / `scene-lifecycle-map.svg` |
| Identity beacon | Bounded configured identity and project bodies sized by observed open issues/PRs | static-only `scene-identity-beacon.svg` |
| Nebula | Deterministic aesthetic field seeded by public observations, labelled as a scene | static-only `scene-nebula.svg` |
| Contribution city | Seeded skyline: project districts, active-day windows, release halos, CI beacons | static-only `scene-contribution-city.svg` |
| Reactor | Seeded reactor: project channels, converging streams, release flares, CI beacons | static-only `scene-reactor.svg` |
| System weather | Snapshot trends seeded into invented-threshold hypotheses, never a measurement or signature | static-only `scene-system-weather.svg` |
| Developer Signature | Synthetic Lens DNA and archetype, exact readings, derived coverage, warnings, privacy and age | static-only `scene-signature.svg`; [scene guide](docs/SIGNATURE_SCENE.md) |
| Project constellation | Up to 12 lens repositories as numbered orbital bodies sized by a selectable basis, with exact ledger readings and language colours | static-only `scene-constellation.svg` |
| Craft ring | Classified commit themes as a nine-segment hatched iris with exact shares, labelled empty roles, and derived coverage/privacy context | static-only `scene-craft-ring.svg` |
| Delivery loop | Five-station delivery loop with only the merged sample observed, censoring stated, and four unobserved sockets labelled | static-only `scene-delivery-loop.svg` |
| Narrative | Up to three Developer Lens statements, each printed with its own limitation and a derived label | static-only `scene-narrative.svg` |
| Quiet craft | Exact test, docs, refactor and chore commit shares as four maintenance bays on one 0 to 1 scale | static-only `scene-quiet-craft.svg` |
| Cadence | Contribution share by UTC weekday, window-scoped | static-only `cadence.svg` |
| Releases | Latest published release per curated project, absence stated | static-only `releases.svg` |
| Delivery | Scoped public PR-flow evidence with unavailable benchmarks stated | static-only `delivery.svg`, `delivery.json` |

The primary Atlas combines a calendar of the latest 365 observed days with full-window streaks and history readings in an `860 × 380` SVG (`480 × 608` compact). `days=730` or `days=auto` extends the fetched history up to two years without extending the grid. The calendar prints its own date range and readings; history totals, streaks, public collaboration mix, momentum, rhythm, languages and project health retain their stated evidence window.

Daily contribution density uses copper at 1–200, gold at 201–700 and violet at 701–1500, with four ordered shades per band. Days above 1500 receive one of six stable vector glyphs. Numeric ranges and distinct cell shapes accompany the colours. Atlas, Activity, and the eight standalone instrument cards render bounded decorative ambient textures under `motion=ambient` (the standalone set adds a profile beam, streak ruler/scan marker, breakdown scan head, rhythm dial halo, language-bar glint, pending-only project pulses, cadence pointer, and release-row diamond); static generation can emit matching still companions with `reducedMotion: true`. See the [density and motion guide](docs/CONTRIBUTION_DENSITY.md). The Studio emits a `<picture>` pair for dark and light readers and keeps independent project actions in accessible HTML because a README-embedded SVG is one linked image.

## v0.4.0 highlights

- **Truthful last-good resilience.** Eligible public hosted responses may reuse a validated representation for seven days during a supported anonymous-GitHub failure. The response is visibly stale, timestamped, and short-cached. Cold, expired, token-backed, synthetic, or mismatched requests never borrow it.
- **Contribution fidelity.** GitHub’s Sunday-row dates and supplied intensity levels are preserved, and an open final UTC day no longer erases a continuing streak. The absolute count bands came after this release.
- **One snapshot, two schemes.** Static dark/light outputs share the same source time and window while keeping independent manifests.
- **Readability and product clarity.** The landing page distinguishes hosted routes, static cards, source distribution, and optional design explanations.
- **Bounded research bridge.** A pinned Developer Lens C0 trial records a baseline/candidate result and unsupported claims without turning research into profile evidence.

## Try it

The deterministic examples make no GitHub request and separate renderer behavior from upstream availability:

- [Animated Atlas demo](https://commit-atlas.commit-atlas.workers.dev/api/v1/cards/atlas.svg?user=octocat&demo=true&theme=ember&days=365&motion=ambient&layout=wide)
- [Ambient Profile demo](https://commit-atlas.commit-atlas.workers.dev/api/v1/cards/profile.svg?user=octocat&demo=true&theme=aurora&motion=ambient)
- [Ambient Rhythm demo](https://commit-atlas.commit-atlas.workers.dev/api/v1/cards/rhythm.svg?user=octocat&demo=true&theme=aurora&days=365&motion=ambient)
- [Profile demo](https://commit-atlas.commit-atlas.workers.dev/api/v1/cards/profile.svg?user=octocat&demo=true&theme=paper&motion=none)
- [Project board demo](https://commit-atlas.commit-atlas.workers.dev/api/v1/projects.svg?owner=octocat&repos=Hello-World,Spoon-Knife&states=Hello-World:active,Spoon-Knife:maintenance&demo=true&theme=paper)

The [live public Atlas](https://commit-atlas.commit-atlas.workers.dev/api/v1/cards/atlas.svg?user=Chris0Jeky&demo=false&theme=ember&days=365&motion=subtle&layout=wide) depends on anonymous GitHub availability. During an eligible upstream failure, a retained representation carries a visible `STALE SNAPSHOT` strip and freshness headers. A cold or expired route returns the original bounded error.

## Run locally

Requirements: Node.js 22.19 or newer and npm.

```bash
git clone https://github.com/Chris0Jeky/CommitAtlas.git
cd CommitAtlas
npm ci
npm run dev
```

Open the address it prints, normally `http://localhost:5173`. Run the complete local gate with:

```bash
npm run check
```

## Generate dependable profile assets

Default static generation is credential-free. It reads GitHub’s logged-out public profile view and public REST endpoints, renders the ordinary cards and selected scenes from one snapshot, and writes a SHA-256 manifest. Opt-in Delivery collects separate public PR-flow evidence with a GitHub token. Selecting Projects also writes source/config-labelled catalogues.

```bash
cp .commitatlas.example.json .commitatlas.json
git add .commitatlas.json
npm run build:static
node packages/static/dist/cli.js generate --config .commitatlas.json
```

The v1 config is one-owner and public-only. It rejects unknown fields, credentials, absolute/traversing/symlinked paths, untracked config, duplicate outputs, and invalid workflow identities. Generation validates variants before staged per-file replacement and preserves unrelated files in the output directory.

The repository-root `action.yml` runs on Node 24 and only generates files. It never commits, pushes, or uploads; its optional `github-token` input supports Delivery collection. Pin it to an immutable CommitAtlas commit; let the consumer workflow own checkout and any reviewed commit/push step. A failed refresh leaves the last committed assets available.

See [STATIC_GENERATOR_PLAN.md](docs/STATIC_GENERATOR_PLAN.md) and [DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full contracts.

## Deploy your own

The hosted cards and scene routes work without credentials. Hosted last-good resilience additionally uses a Workers KV namespace.

```bash
npx wrangler login
npm run deploy
```

The deployment script builds, publishes, obtains the real origin from Wrangler output, and probes health, the landing page, Studio, all eight deterministic cards, CSP paths, bounded invalid queries, `robots.txt`, `sitemap.xml`, and structured data. The origin is not hard-coded.

## Public-data and privacy boundary

Credential-free cards use GitHub’s logged-out public profile and public REST evidence. That view may include anonymous aggregate private-contribution counts a user elected to display, but CommitAtlas requests no private repository names, commits, URLs, or details.

Some activity-type values come from calendar-year public-profile percentages rather than exact counts in the requested contribution window. CommitAtlas labels that distinction and never converts a percentage into a count.

A signed-in owner may see different totals because GitHub exposes a different evidence boundary. Compare public parity against a logged-out profile.

Hosted requests may optionally use a server-side classic public-only token, but the client requires positive scope evidence and rejects broader, fine-grained, Actions, App, unknown, or restricted-data credentials. Never place a token in a URL, browser setting, generated file, committed fixture, or tracked config.

### Usage measurement

The HTML pages (`/`, `/studio`, and the rest, such as `/gallery`, `/story` and the 404 page, recorded together as `other`) load a first-party copy of the [Pulseboard](https://github.com/Chris0Jeky/Pulseboard) SDK. A one-line **Beta** bar says CommitAtlas collects usage and diagnostics to improve it, with no names, emails or IPs; **Choose** opens three switches:

- **Usage counts** — daily aggregate counts per route bucket (`home`, `studio`, `other`) and product event, with coarse device, referral and colour-scheme totals. On by default.
- **Diagnostics** — web-vital timings, JavaScript error summaries, visible time and scroll depth. On by default outside the EEA; in the EEA, or when the region is unknown, off until you click OK.
- **Journeys and product data** — a random id for one browser tab session and ordered product events (`studio.opened`, `profile.loaded` with a bucketed repository count, `card.exported` with its format and theme). Same default as Diagnostics.

Global Privacy Control or Do Not Track turns every category off without showing the bar. The GitHub handle, repository names and URLs you type are never sent. Pulseboard keeps detailed data for 90 days and aggregate counts currently for 14 days, and stores no IP address, user agent, page URL or cross-site identifier. README SVG cards (including camo-proxied images) never load the SDK. Details: [observatory/README.md](observatory/README.md).

Developer Lens projections follow a separate publication boundary. Private/local evidence is never fetched by the hosted product. Any future owner projection must be explicitly redacted, reviewed, committed by the owner, freshness-checked, and labelled as a derived signature—not silently inferred from GitHub.

## Direction

Near-term work is evidence-gated:

1. finish proving which SVG motion backend works through GitHub README `<img>` rendering before differentiating the compatibility motion profiles;
2. extend adoption of the shipped CSS/SMIL compiler while preserving frame-zero and reduced-motion invariants (#126 and remaining card work under #111);
3. qualify and extend the fifteen registered instruments, maps, signatures and scenes without letting aesthetics imply facts (#111);
4. keep Developer Lens C1 publication blocked on owner decision Q-9; when authorized, accept only product-owned schemas with visible coverage, privacy class, limitations, and freshness or expiry;
5. accept Lab research findings only through product-owned schemas with pinned provenance, decision vocabulary, limitations, and unsupported claims; do not invent coverage or expiry fields that the finding contract does not define;
6. keep hosted data public-only, keep usage measurement to the Pulseboard SDK's disclosed categories on the HTML pages only, and never send typed handles, repository names or URLs;
7. extend static/profile publication only after artifact lists, manifests, budgets, and consumer workflows are updated together.

Read [PRODUCT_DIRECTION.md](docs/PRODUCT_DIRECTION.md) for the concise map and [EXPANSION_PLAN.md](docs/EXPANSION_PLAN.md) for implementation-level decisions and seeded work.

## Documentation

- [Product direction](docs/PRODUCT_DIRECTION.md)
- [Architecture and security boundaries](docs/ARCHITECTURE.md)
- [Live project state](docs/PROJECT_STATE.md)
- [Expansion programme](docs/EXPANSION_PLAN.md)
- [Projection contracts](docs/PROJECTION_CONTRACTS.md)
- [Developer Signature scene](docs/SIGNATURE_SCENE.md)
- [Design chassis and evidence ladder](docs/DESIGN_CHASSIS.md)
- [Competitive research and product gap](docs/RESEARCH.md)
- [Demonstration guide](docs/DEMO_GUIDE.md)
- [Studio production QA](docs/STUDIO_QA_2026-08-20.md)

CommitAtlas does not invent a global developer rank, language proficiency, CI result, project lifecycle, release, download URL, or private evidence. It shows source-backed facts, explicitly configured intent, transparent derivations, availability, and freshness.

### Static scene configuration

Static config v1 accepts `scenes: []`, `scenePack: "survey"`, and optional
bounded `identity` text. Defaults preserve existing card artifacts. The registered
scenes are `evidence-coverage`, `activity-terrain`, `chronograph`, `lifecycle-map`,
`identity-beacon`, `nebula`, `contribution-city`, `reactor`, `signature`, `constellation`, `craft-ring`, `delivery-loop`, `narrative`, `quiet-craft`, and `system-weather`. All currently require `scenePack: "survey"`.
The first four accept `none | subtle | ambient`; Identity Beacon accepts
`none | ambient | cinematic` and requires `identity`; Nebula, Signature, Constellation, Craft ring, Delivery loop, Narrative, and Quiet craft accept `none | ambient`;
Contribution city accepts all four profiles; Reactor accepts `none | subtle | ambient` and also
renders under `orbital`, `spectral`, and `terminal` packs; System weather accepts `none | subtle | ambient`.
Signature, Constellation, Craft ring, Delivery loop, Narrative, and Quiet craft require a complete validated C0 projection through a tracked `lens.path`;
Constellation optionally selects its basis with `SceneInputs.lensBasis` (`attention`, `flow`, or
`continuity`; default `attention`). Missing or expired input yields an explicit unavailable composition.
C1 input remains rejected under Q-9 No.
Beacon focus entries match configured project labels exactly; an ambiguous selected label is
rejected, and unmatched focus stays plain text.
Selected scenes render from one
snapshot for every configured theme, with hashes in the existing manifest.
With `reducedMotion: true`, each selected scene also produces a `motion: "none"` companion named
`scene-<id>.still.svg` in every theme, from the same snapshot and with its own manifest integrity
entry. The Action's `scenes` output remains a JSON array of ordinary generated paths; the separate
`scene-stills` output lists the companions. Each is `[]` when no matching artifacts are selected,
and both report planned paths during dry-run. See the [static package guide](packages/static/README.md)
for the four named Atlas/Activity still outputs and reduced-motion `<picture>` source ordering.
The Signature path is implemented in the shared static/Action source; its
[integration receipt](docs/SIGNATURE_EVIDENCE.md) includes the rebuilt bundle and executed paired-output checks.

```json
{ "scenes": ["evidence-coverage"], "scenePack": "survey" }
```

Several scenes can also share one image. `compositions` places registered scenes on a named layout
(`pair`, `hero-pair`, `quad`, `stack` or `column`) and writes `scene-<composition-id>.svg`; see
[Scene compositions](docs/STATIC_GENERATOR_PLAN.md#scene-compositions).

Add these fields to an existing complete config. Update any exact consumer
artifact allowlist with selected `scene-<id>.svg` names and, when `reducedMotion` is enabled,
`scene-<id>.still.svg` names before enabling them.
See [the scene delivery contract](docs/STATIC_GENERATOR_PLAN.md#registered-scene-delivery)
for identity limits, ownership rules and paired-theme behavior. The
[evidence coverage guide](docs/EVIDENCE_COVERAGE_SCENE.md) documents the input-to-row
mapping, unavailable states and opt-in requirements. The [Signature guide](docs/SIGNATURE_SCENE.md)
documents its C0 input, truthful historical state, bounded layouts and qualification scope.

## License

CommitAtlas is licensed under [GPL-3.0-only](LICENSE).
