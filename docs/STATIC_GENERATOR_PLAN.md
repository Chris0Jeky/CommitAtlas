# Static generator and Action contract

Status: implemented release-candidate architecture.

Last reconciled: 2026-08-21. Recheck GitHub Action runtime and token contracts before a future
release because platform behavior can change.

## Shipped design

```text
tracked .commitatlas.json
          │
          ▼
@commit-atlas/static ──> @commit-atlas/github ──> logged-out GitHub profile + public REST
          │                         │
          └──────── one validated PortfolioSnapshot
                                    │
                                    ▼
                             @commit-atlas/svg
                                    │
 atlas.svg · profile.svg · streak.svg · breakdown.svg · rhythm.svg · activity.svg · languages.svg · projects.svg
 atlas-compact.svg / atlas-wide.svg · projects.json · projects.md
                                    │
                              manifest.json
```

`@commit-atlas/github` owns bounded GitHub transport, response validation, public snapshot types,
and snapshot adapters. `@commit-atlas/static` owns tracked configuration, repository-contained path
policy, snapshot orchestration, rendering, manifest hashes, and filesystem writes. The root Action
is a small bundled Node 24 caller of the static package.

The generator and Action are credential-free and public-only. They do not accept a token input,
read `GITHUB_TOKEN`, commit, push, upload, deploy, or publish. A consumer workflow may separately use
its built-in token to commit already-generated public assets.

## Configuration

`.commitatlas.example.json` is the runnable v1 shape:

```json
{
  "version": 1,
  "user": "Chris0Jeky",
  "theme": "ember",
  "themes": [{ "theme": "paper", "outputDir": "assets/commitatlas/light" }],
  "days": 365,
  "motion": "subtle",
  "layout": "wide",
  "responsiveAtlas": true,
  "outputDir": "assets/commitatlas",
  "cards": ["atlas", "profile", "streak", "activity", "breakdown", "rhythm", "languages", "projects"],
  "projects": [
    {
      "repo": "Chris0Jeky/CommitAtlas",
      "label": "CommitAtlas",
      "lifecycle": "active",
      "workflow": "ci.yml",
      "links": {
        "docs": "https://github.com/Chris0Jeky/CommitAtlas#readme"
      }
    }
  ]
}
```

V1 deliberately limits a config to one GitHub owner, one primary output, and up to three explicitly
contained opposite-scheme theme variants. Each variant has a unique theme and explicit `outputDir`;
the primary output path is also unique. The config still allows one to six explicitly curated projects.
The config must be a tracked regular JSON file below 64 KiB. Unknown fields, token-shaped additions,
duplicate cards/projects, invalid GitHub handles, control characters, `.`/`..` workflow identities,
absolute or traversing paths, and symlinked path components fail closed.

Lifecycle is owner-declared. CI is read only from the named workflow; a missing or unconfigured
workflow is never reported as passing. Project links are validated data for adjacent HTML actions,
not independent links embedded inside the SVG.

## CLI

```text
commitatlas generate
  [--config .commitatlas.json]
  [--output-dir assets/commitatlas]
  [--as-of YYYY-MM-DD]
  [--dry-run]
```

There is no token, visibility, private-mode, or fixture argument. `--output-dir` and `--as-of`
explicitly override config/current-date values. `--dry-run` performs fetch, validation, metrics, and
rendering without filesystem writes.

Contribution history comes from GitHub's logged-out public profile view. That view may contain
anonymous aggregates the account owner elected to display, but it exposes no private repository
details to CommitAtlas. Activity type data from calendar-year profile views is carried as
public-profile percentages and labelled as not window-scoped unless an exact categorized source is
present; a percentage is never rendered as an exact count. Rhythm is a
within-window personal consistency summary, not a GitHub rank. Static configuration accepts
`motion: "none" | "subtle" | "ambient" | "cinematic"` and defaults to `none`. `none` produces no
animation keyframes. The other three profiles currently produce the same bounded load motion with a
reduced-motion override; differentiated ambient and cinematic compilation remains a later slice.
A malformed, incomplete, gapped, oversized, or unavailable response fails generation.

## Output semantics

The selected subset of these files is written:

```text
atlas.svg
atlas-compact.svg  # optional companion when a wide config enables responsiveAtlas
atlas-wide.svg     # optional companion when a compact config enables responsiveAtlas
profile.svg
streak.svg
activity.svg
breakdown.svg
rhythm.svg
languages.svg
projects.svg
projects.json      # emitted when projects is selected
projects.md        # emitted when projects is selected
```

`manifest.json` records the generator, user, source, exact date window, generation time, byte count,
and SHA-256 hash for every generated artifact. All upstream data, metrics, SVG/text contents, paths, and size
limits are validated before writing begins. Payloads are staged in the output directory and replaced
per file; unrelated sibling files are preserved. This is per-file atomic replacement, not a claim of
a cross-file filesystem transaction. After successful replacement, known CommitAtlas artifact names
that are absent from the new manifest are removed to prevent stale responsive or deselected cards.

All ten renderers consume one `PortfolioSnapshot`, so every card, project catalog, and the manifest
share one window and provenance. `responsiveAtlas` renders the alternate wide/compact layout from
that same snapshot and records it as `atlas-compact.svg` or `atlas-wide.svg`; no second GitHub fetch
can make the pair drift. Configured `themes` variants likewise render from that snapshot, but write
to their explicit directories and retain an independent v1 manifest and cleanup boundary. The
primary `GenerateStaticResult` fields remain unchanged; its additive `variants` results and the
Action summary identify each secondary theme output. With all ten cards, responsive Atlas, and Projects selected, there are
13 payload artifacts plus `manifest.json` (14 output files total). SVG and text validation rejects
scripts, external images, `foreignObject` content, and forbidden control characters.

## Action

The repository-root [`action.yml`](../action.yml) exposes `config`, `output-dir`, `as-of`, and
`dry-run`, plus paths for the manifest, ten card types, `projects.json`, `projects.md`, and optional
Atlas companion outputs. It runs the checked-in
`action/dist/index.js` bundle using `node24`.

The bundle must be regenerated by `npm run build:action`. `npm run test:action` checks metadata,
credential absence, runtime behavior, and byte parity with source. Consumers should pin an immutable
commit until a signed release/tag policy exists.

## Proving commands

```powershell
npm.cmd run test:github
npm.cmd run test:static
npm.cmd run test:action
npm.cmd run pack:github
npm.cmd run pack:static
npm.cmd run check
```

The package tarballs contain compiled JavaScript, TypeScript declarations, README, package metadata,
and the canonical GPL-3.0-only licence. npm registry publication remains a separate, unclaimed step.

## Deliberately deferred

- private-data generation;
- multi-owner project configs;
- offline raw-HTTP fixture transport;
- a cross-file transactional store;
- npm publication and a stable moving Action tag.

Those are future product decisions, not behavior implied by v1.

## Registered scene delivery

Static config v1 accepts additive `scenes`, `scenePack`, and `identity` fields. Omitted
`scenes` means `[]`, so existing configs retain their artifact lists. `scenePack`
defaults to `survey`; the other recognized packs are `orbital`, `spectral`, and
`terminal`, but a selected definition must actually support the chosen pack and
motion profile. There are at most 32 selected, unique, registered scene IDs.
The first production definition is `evidence-coverage` (survey, none/subtle/ambient).
It is opt-in; the integration example remains test-only. See
[EVIDENCE_COVERAGE_SCENE.md](EVIDENCE_COVERAGE_SCENE.md) for its exact source mapping.

```json
{
  "scenes": [],
  "scenePack": "survey",
  "identity": {
    "name": "Synthetic owner",
    "tagline": "A static, owner-supplied introduction",
    "focus": ["Software", "Automation"]
  }
}
```

These fields extend an existing complete configuration; this fragment is not a
standalone config. Identity requires a nonempty name (at most 40 UTF-16 code units),
optional nonempty tagline (80), and up to three nonempty focus strings (24 each).
Omitted focus becomes an empty list. Unknown fields, accessors and sparse arrays
are rejected. The SVG adapter `createIdentityConfig` detaches and freezes the
validated value. Plain objects or clones passed directly to the scene engine do
not retain validation provenance. Identity is static input only, not a hosted
query parameter, projection authorization or additional GitHub data request.

Selecting `identity-beacon` requires this validated identity. Its focus strings match configured
`projects[].label` values exactly. The static adapter associates each label with its observed
project by the complete repository identity, using the existing case-insensitive GitHub slug
canonicalization. It copies the Beacon input without renaming the shared snapshot used by cards
or other scenes. Up to three matched projects become bodies; unmatched focus remains plain text.
A focus string naming more than one configured label is rejected as ambiguous. Duplicate labels
outside the selected focus do not prevent a unique match. Unknown, duplicate or malformed
observed repository identities make the Beacon unavailable rather than borrowing another
project's count. The [Beacon evidence guide](./IDENTITY_BEACON_EVIDENCE.md) separates these static
adapter regressions from synthetic direct-image browser qualification.

Each selected definition produces `scene-<id>.svg` from the **same portfolio
snapshot** in the primary output and every configured theme variant. Layout and
motion use the existing scene engine, size/accessibility checks and provisional
backend policies. Unsupported definitions fail before publication. All themes
are rendered before the first write; the existing writer's bounded failure and
crash-recovery limitations are unchanged. Manifests remain version 1 and hash the
scene bytes alongside cards. A dry-run lists the same artifacts without writing.

Opting into `reducedMotion: true` adds a `motion: "none"` twin for every selected scene in every
theme, named `scene-<id>.still.svg`. The ordinary and still render reuse the same validated inputs,
snapshot, pack, theme, layout, backend and namespace. Scene IDs cannot contain dots, so the new
namespace cannot collide with ordinary definitions whose ID ends in `-still`. The 48-character
ID limit still applies, giving a maximum companion filename length of 64 characters. Unsupported
`none` profiles fail before publication. Omitting or disabling `reducedMotion` keeps the prior
inventory; enabling it with no scenes adds no scene files. C0 validation, stale/unavailable
disclosures and the C1 publication prohibition are unchanged.

The Action output `scenes` is a JSON array of repository-relative paths, ordered
by the primary output then variants and each manifest's artifact ordering.
It is `[]` for legacy configurations and also works in dry-run. Programmatic
consumers can use `generatedScenePaths(result)` for the identical path contract.
This existing output excludes still twins. The separate `scene-stills` output and
`generatedSceneStillPaths(result)` follow the same ordering and containment checks for companions,
returning `[]` when they are absent. The Action also declares `atlas-still`, `atlas-compact-still`,
`atlas-wide-still`, and `activity-still` for the corresponding primary-theme card paths; each is
an empty string when absent. Dry-run reports planned output paths without writing or deleting.

Canonical `scene-<id>.svg` and `scene-<id>.still.svg` filenames are reserved generated names within an output
directory. Stale cleanup never scans a wildcard: the prior CommitAtlas manifest
must claim that exact canonical name with a bounded byte length and SHA-256.
This also handles a retired scene no longer in the registry. Unclaimed files,
malformed scene entries and traversal names do not authorize scene deletion.
Existing symlink/containment and cross-theme preflight checks still apply.

**Profile consumers with an exact artifact allowlist must add the selected
`scene-<id>.svg` and opted-in `scene-<id>.still.svg` entries before enabling scenes.** Merely enabling a broad wildcard
is not a substitute for reviewing the chosen definitions. Source tests and static
rendering are not evidence that GitHub/Camo supports a motion backend.

Scene delivery uses `MOTION_BACKEND_DEFAULTS["github-readme"]` rather than
forcing the web/CSS backend. That policy is still provisional; it is not
browser qualification, and consumers remain responsible for the existing
reduced-motion/none-twin delivery requirements. Validated scene artifacts
use the engine's scene byte ceiling (currently 120 KiB); individual scene
definitions may impose smaller budgets. Existing fixed-card and text
limits are unchanged. Prior scene ownership entries use the same ceiling
so a valid large scene or still companion remains eligible for cleanup when disabled.

The inactive publication-v2 planner and recovery codec accept the same canonical companion names.
A complete turnover now requires 149 operations per theme: the fixed inventory, 32 retired and
32 new scenes, their still twins, and the manifest. Its bound is 160 operations and 256 KiB per
four-theme journal, with a separate 96-entry bound on each declared generation. These are test-only
planning limits; production continues to use the existing integrity-aware v1 publisher.

## Scene compositions

The optional `compositions` list (at most eight) places several registered scenes in one image, written
as `scene-<id>.svg` beside the ordinary scenes:

```json
{
  "motion": "ambient",
  "compositions": [
    {
      "id": "profile-hero",
      "layout": "hero-pair",
      "slots": [
        { "scene": "constellation" },
        { "scene": "craft-ring" },
        { "scene": "quiet-craft", "motion": "none" }
      ]
    }
  ]
}
```

| Layout | Slots, in order | Canvas width |
| --- | --- | --- |
| `pair` | two compact scenes side by side | 980 |
| `hero-pair` | one wide scene over two compact ones | 980 |
| `quad` | four compact scenes, two by two | 980 |
| `stack` | two wide scenes, one above the other | 860 |
| `column` | three compact scenes in one narrow column | 480 |

- A slot names a scene and may override `motion` and `pack`. The theme is the output's own, and the
  layout picks each scene's wide or compact form, so the top-level `layout` does not apply here.
- The id must not be a registered scene id. An unknown scene, a pack or motion the scene does not
  support, a wrong number of slots or a repeated id fails config validation and names the slot.
- Every slot is the scene engine's own output with its own ids, so the same scene can appear twice.
  Each frame keeps its stamp, and the outer `<title>` and `<desc>` carry every slot's text.
- An unavailable scene draws its own unavailable plate in its slot. Columns, order and widths never
  change; a row is as tall as its tallest slot.
- One budget covers the whole image: 120 KiB, 96 animated elements and 6 looping groups. Going over
  stops generation with an error that names the total. Setting `"motion": "none"` on a slot frees its share.
- Looping groups are also checked when the config is read, at the most each scene can use. Some scenes move
  less on some days (a stale Lens projection stands still), so a config that could go over is refused at once
  and never stops a later scheduled run for that reason.
- `reducedMotion: true` adds `scene-<id>.still.svg`. The Action's `scenes` and `scene-stills` outputs
  list compositions with the scenes.

**Profile consumers with an exact artifact allowlist must add `scene-<composition-id>.svg`** and, when
enabled, its still twin. There is no hosted composition route.

The Studio's **Compose several scenes into one image** panel writes this block for you. It loads the four
hosted scenes, lays them out in the browser with the generator's own layout code, and shows the totals
against the budget. Once the image has loaded it offers the config block and `<picture>` Markdown for the
files, with the still twin first. The block states each slot's own motion, so adding it leaves the file's
`motion`, `theme` and output folders alone, and the image takes the file's theme. Scenes without a hosted route, such as the Lens ones, can be added to
the config by hand; the Studio cannot preview them.
