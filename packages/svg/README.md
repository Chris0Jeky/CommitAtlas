# @commit-atlas/svg

Small, dependency-free SVG renderers for GitHub portfolio cards. Renderers return a
complete SVG string and are safe to put in a README or a static site: user text is XML
escaped, links are restricted to `http`/`https`, and no scripts, images, or remote assets are
emitted. Subtle motion uses a bounded inline presentation style; Atlas and Activity support
compiler-backed ambient density motion, and the eight non-activity standalone instrument cards
(Profile, Streak, Breakdown, Rhythm, Languages, Projects, Cadence, Releases) compile one bounded
ambient texture each with a static twin. The Delivery evidence card retains the compatibility
entrance.

The package includes eleven renderers: a rich developer Atlas, profile, streak, contribution breakdown,
personal rhythm, activity, language, project signal-board (up to six projects), weekly cadence, and
latest releases, and delivery evidence (scoped pull-request flow with a dated benchmark comparison). The hosted service exposes the first eight; Cadence, Releases, and Delivery are static-only.
Choose one of
the four built-in themes (`aurora`, `midnight`, `paper`, or `ember`) and provide plain presentation
data from your own GitHub adapter. The breakdown renderer preserves its basis: exact categorized
counts are rendered as window-scoped counts, while GitHub calendar-year public-profile activity
percentages remain visibly labelled as percentages and not window-scoped. Rhythm is a personal
within-window consistency summary, never a GitHub rank.

All renderers accept the shared `MotionProfile` vocabulary: `none`, `subtle`, `ambient`, and
`cinematic`. `none` emits no animation nodes or styles. Atlas and Activity distinguish `ambient`
from the brief `subtle` entrance: a 5.6-second marker steps between calendar columns (or down the
single gutter rail of a two-column calendar) and a 12-second compass ornament turns beside the
grid. Atlas also sweeps a bright 70px beam along its
header separator every seven seconds. Readings and contribution cells stay still. These two or
three decorative groups stop at 45 seconds and return to the finished static base. Stale,
unavailable, empty, and entirely unobserved calendars never animate; an all-zero calendar is still.

The eight standalone instrument cards also differentiate `ambient` from `subtle`: Profile sweeps a
56px gradient beam, Streak sweeps a stepped marker along a 16-tick ruler, Breakdown moves a
vertical scan head over its bars, Rhythm breathes a dashed outer ring inside a 24-tick halo,
Languages sweeps a 44px gradient glint over the share bar, Projects pulse opacity halos only around
`pending` CI lamps (all sharing one looping group; zero animations when none are pending), Cadence
steps a pointer above the weekday bars, and Releases breathes a diamond marker on the newest row.
Each uses one looping decorative group at most, stays inside the instrument budget, and stops at
45 seconds. Stale, unavailable, empty, and inactive views remain still. Atlas and Activity
ambient use density scan/beam/ornament motion; stale, unavailable, empty, and entirely unobserved
calendars never animate; an all-zero calendar is still.

Every named card renderer accepts `motionBackend: "smil" | "css"` for ambient output, defaulting to
SMIL for README delivery. `RenderOptions.motionTarget` defaults to `github-readme`; `studio` (or
`web`) selects the target's backend default (CSS) and keeps ambient loops indefinite. Non-default
targets emit `data-motion-target`, which `measureCardMotion` uses to reconstruct the exact compiler
plan; default README bytes are unchanged. SMIL needs a separate `motion: "none"` twin selected by
the embedding page's reduced-motion `<picture>` source; CSS emits its own
`prefers-reduced-motion: reduce` override. Removing the compiler's style/animation nodes produces
the exact `none` twin. An optional `instanceNamespace` distinguishes identical cards inlined into
one document; the default namespace is a deterministic hash of kind, geometry, theme, and displayed
observations. It does not use a clock or randomness. The Delivery evidence card retains the
compatibility entrance for every non-`none` profile; other cards retain it for `subtle` and package
`cinematic`.

Hosted routes expose `none | subtle | ambient` and a closed trailing `target=studio` query for
Studio previews; default README requests and copied Markdown omit it and stay on the bounded SMIL
target. `motionRenderMetadata(motion, renderedSvg)` reports
inline styles from actual SVG nodes; the one-argument form remains compatible with legacy callers.
`measureCardMotion()` verifies the exact density/standalone ambient compiler grammar and the
legacy compatibility grammar, reporting actual targets, looping groups, and UTF-8 bytes; it fails
closed on tampered stylesheets, animation targets, pending lists, or placement. Card response
receipts accept up to 3 looping groups for Atlas, 2 for Activity, and 1 for each standalone card.
Browser playback and GitHub/Camo transport need separate evidence.

```ts
import { renderProfileCard } from "@commit-atlas/svg";

const svg = renderProfileCard({
  name: "Ada Lovelace",
  login: "ada",
  repositories: 12,
  followers: 420,
  following: 18,
}, { theme: "aurora" });
```

## Contribution calendar and count bands

Atlas and Activity display at most the latest **365 calendar days**, including the latest observed
date. The cap is a date span, not the last 365 rows. Invalid dates and duplicate observations are
excluded; missing dates stay missing. Atlas's overall contributions, active days, average, density,
and streak statistics retain the full supplied history and are labelled **OBSERVED HISTORY**.
The calendar has its own displayed date range, total, active days, density, average, and peak,
computed only from its displayed observations. A streak longer than a year is never shortened to
fit the visual grid.

| Daily contributions | Presentation |
| --- | --- |
| 0 | Neutral square |
| 1–200 | Copper square; four ascending shades |
| 201–700 | Gold square with one cut corner; four ascending shades |
| 701–1500 | Violet square with two cut corners; four ascending shades |
| 1501+ | A date-selected spark, diamond, crest, comet, crown, or bolt |
| Unknown or invalid count | Neutral dashed outline, described as unavailable |

These are absolute count bands; upstream GitHub `level` values cannot override them. On dark
themes each band's steps get brighter; on Paper they get darker. Every active band swatch meets
3:1 against its theme's surface. The numeric key and distinct silhouettes preserve meaning without
depending on hue. The six original vector glyphs are built into the renderer. An ISO date chooses
one deterministically, so changing theme or raising an already-special day's count does not change
its glyph. Glyph variety carries no additional rank, and contribution counts make no productivity
or quality claim.

The outer SVG description contains exact dates and counts: Activity uses chronological ISO dates;
Atlas uses explicit month headings followed by exact `day=count` entries to preserve the same
information within the instrument byte budget. Repeated geometry and the plate's edge texture are
batched. Both calendar cards enforce the existing **less than 30,000 UTF-8 bytes** budget, including
ambient motion. Atlas layouts are 860×380 by default and 480×608 in compact static generation.

## Deterministic scene seeds

Procedural presentation code can derive stable placement from the exact model it renders:

```ts
import { canonicalJson, seededRandom, stableHash } from "@commit-atlas/svg";

const seed = stableHash(canonicalJson({
  card: "atlas",
  snapshot: { days: 365, theme: "paper" },
}));
const random = seededRandom(seed);
const x = random(); // always in [0, 1), and repeatable for the same seed
```

`canonicalJson` recursively sorts plain-object keys, preserves array order, emits no optional
whitespace, and rejects values that would make the model ambiguous: non-finite numbers,
`undefined`, functions, symbols, bigints, accessors, sparse arrays, cycles, and non-plain objects.
`stableHash` returns the lowercase SHA-256 digest of the exact UTF-8 text. `seededRandom` consumes
a 64-character SHA-256 digest and runs Mulberry32 from its first 32 bits. The hash uses Node's
synchronous crypto implementation, which is also available in the deployed Worker through the
repository's pinned `nodejs_compat` flag.

Built package artifacts contain compiled JavaScript and TypeScript declarations in `dist`. The
package is source-installable but is not currently published to npm.

## Motion compiler

`MotionPlan` is a primitive compiler used by scenes and the Atlas/Activity ambient profiles.
It performs no DOM edits, fetches, timers, or model generation. A scene binds
each returned `id` and `className` to an **identity-transform wrapper** around its finished base
geometry, with wrapper base opacity 1, adds `style` once, and inserts `children` inside the matching wrapper. Keep those bindings
in the `none` twin too: removing only `<style>` and `<animate*>` nodes then reproduces that twin
byte-for-byte. Put existing positioning transforms on a child, and use a zero-origin SVG viewBox.

```ts
import { MotionPlan } from "@commit-atlas/svg";

const motion = new MotionPlan({
  instanceNamespace: "profileHero", // stable and distinct for every inline scene slot
  sceneId: "survey",
  family: "scene",
  profile: "ambient",
  target: "github-readme",
  backend: "smil", // optional; selects the provisional per-target default when absent
}).add({
  primitive: "breathe", target: "reticle", decorative: true,
  params: { cx: 120, cy: 80 },
});
const bindings = motion.compile().bindings;
// Render finished geometry with these bindings, then measure its exact UTF-8 size.
const compiled = motion.compile({ baseBytes: finishedGeometryBytes });
// Return compiled.style + bound base geometry with each binding.children inserted.
```

Every generated wrapper ID, class, keyframe, and animation ID has a length-delimited namespace
and scene prefix. `instanceNamespace` accepts `[A-Za-z][A-Za-z0-9_-]{0,31}`; scene IDs accept
lowercase kebab case up to 48 characters. Logical target and loop-group keys accept the same
identifier alphabet up to 64 characters. Caller namespaces must be distinct when inlining multiple
instances. Reusing the same namespace, scene, options, and ordered applications is deterministic.

| Primitive | CSS | SMIL | Defaults and restrictions |
| --- | --- | --- | --- |
| `enter` | translate keyframe | `animateTransform` translate | 400 ms, delay at least 60 ms; finished base during delay; fill none/remove |
| `stagger` | delayed translate keyframe | delayed `animateTransform` | M3: 400 ms, 14 ms per index, plus the 60 ms entrance delay |
| `breathe` | scale about an explicit origin | compensated translate plus additive scale | M4: 4.5 s, 1 → 1.045 → 1; decorative |
| `scan` | translate marker with `steps(N,end)` | discrete `animateTransform` translate | 5.6 s; default x offset 100; `steps` integer 1–96, default 2; holds the base position until the first step ends |
| `sweep` | translate beam | `animateTransform` translate | M6: 7 s; default x offset 70 |
| `rotate` / `orbit` | rotation with viewBox origin | rotation with user-coordinate center | 12 s; decorative |
| `plot` | stroke-dashoffset | `animate` stroke-dashoffset | M1: 9 s; caller supplies the dash array and an already-visible underlying trace |
| `flow` | **unsupported**, omitted and reported | `animateMotion` with plot's `.4 0 .2 1` spline over total path length | 9 s; decorative; 2–32 bounded numeric coordinate pairs, no raw path/CSS input |
| `twinkle` | opacity keyframe | `animate` opacity | 7 s; scene-family decoration only; minimum opacity 0.35 |
| `pulse` | opacity keyframe | `animate` opacity | M5: 2.4 s; decorative lamp with explicit `state: "pending"`; default floor 0.45 |
| `acquisitionFailure` | relative needle rotation sequence | `animateTransform` values list | M7: 1.2 s one-shot hunt/stutter/return; decorative needle, steady NO SIGNAL base |
| `parallax` | scene-only depth translate loop | 0 → (x, y) → 0 over 16 s, `cubic-bezier(.42,0,.58,1)` | `animateTransform` translate with matching spline; M11: decorative, `cinematic` only |

Parameters are closed, bounded numbers; no arbitrary CSS, easing, markup, or path strings are
accepted. Durations are integer 60–20,000 ms, delays integer 0–44,999 ms (entrances ≥60 ms),
coordinates ±10,000, scale 1–1.1, and opacity 0.35–1. Inputs are copied; later caller mutations do
not alter the plan. Text/reading wrappers may only translate; `plot` animates the overlay of an
already-readable trace. Different properties may animate on one wrapper, but conflicting properties
and inconsistent decorative classification throw. `subtle` accepts only enter/stagger up to 600 ms;
`cinematic` requires the scene/hero budget class. Renderers remain responsible for declaring which
profiles their individual compositions support and for keeping unavailable signals steady.

README looping motion under `ambient` or `cinematic` ends at the exported
`README_MOTION_INTERVAL_MS` (45 seconds from document load), accounting for each application’s delay.
CSS uses a possibly fractional iteration count; SMIL uses `repeatDur`. Both remove the animation
effect afterward, returning to the finished base. Web and Studio loop indefinitely. One-shot
effects stay one-shot. The compiler rejects a README delay/duration that would overrun the interval.

CSS emits a reduced-motion media override and reports `inlineStyles: true` when a style is present.
SMIL reports `inlineStyles: false` and `reducedMotion: "none-twin-required"`: it cannot honor the
media preference itself. A consumer must select a static twin on a supported embedding surface.
No GitHub sanitizer, CSS/SMIL playback, or pause-control compatibility is implied by this compiler.
Until [#113](https://github.com/Chris0Jeky/CommitAtlas/issues/113) completes its matrix,
`MOTION_DEFAULTS_PROVISIONAL` stays true: `github-readme → smil`, `web/studio → css` are placeholders.

`MOTION_BUDGETS` names the provisional instrument/map/scene classes: respectively <30,000 / ≤80 KiB /
≤120 KiB total UTF-8 bytes, 24/64/96 animated elements, and 3/6/6 looping groups. Instrument retains
the stricter existing card gate. Map, signature, and finding families use map; scene and hero use
scene. An optional `budgetClass` may narrow the family's default limits, never increase them;
for example a compact signature scene may select instrument. `MOTION_BUDGETS_PROVISIONAL` remains
true pending measured render cost. `counters` count
distinct emitted targets, distinct emitted looping `loopGroup` keys (defaulting to each target),
and the exact UTF-8 bytes of emitted style/animation nodes. Stable binding attributes are part of
`baseBytes`, not bytes added relative to the `none` twin. Always supply the complete measured base
size at final compilation: the compiler cannot measure caller-owned geometry. Over-budget plans
throw instead of truncating. Unsupported applications emit no animation and contribute no counters.

Renderer inputs are bounded for portable README use: dimensions clamp to renderer-safe ranges,
accessible title and description labels are length-limited, and the visual contribution calendar
is capped to a 365-day span. Longer histories remain valid for summary/streak metrics; calendar
geometry does not expand to match them. Caller-supplied prose on
the insight cards is bounded the same way: breakdown `window.from` and `window.to` truncate to 24
characters, and rhythm `rhythm.level` and `rhythm.basis` truncate to 24 and 120 characters. The
atlas card shows `window.from` and `window.to` only when each is a valid `YYYY-MM-DD` calendar date and renders `unavailable` otherwise, bounds `rhythm.level` to 24 characters, and keeps
at most the 26 most recent `trend.buckets` in its momentum strip. Every truncation appends a
visible `…` rather than dropping text silently and never splits a surrogate pair. Non-finite
numerics never reach visible atlas text: a non-finite `window.days` renders `an unavailable window`,
a non-finite `trend.changePercent` renders `trend change unavailable`, and a `projects` tally with
any non-finite count renders `Project health unavailable` rather than a fabricated zero. Valid
GitHub/core adapter values are far below these limits, so bounded inputs render unchanged. Delivery evidence renders unknown ratios as `UNAVAILABLE` and unknown counts as `UNKNOWN`, never as healthy readings, and prints the literal `activity flow · not quality or impact` non-claim instead of any productivity, quality, effort, or impact claim.
Language cards use one
source basis per item: standalone inputs may use `name` plus bytes or percentages, while the
canonical `@commit-atlas/core` `aggregateLanguages()` result uses `language`, `bytes`, and the
derived `percentage` together and can be passed directly to `renderLanguagesCard`. Profile cards
render an optional source-backed aggregate `stars` value when supplied and leave it absent
otherwise. Partial bytes/percentage mixtures are rejected because their basis is ambiguous.

## Scene contract and registry

The additive scene API implements EXPANSION_PLAN §6. The lazy built-in registry contains fifteen
scenes: `evidence-coverage`, `activity-terrain`, `chronograph`, `lifecycle-map`, `identity-beacon`,
`nebula`, `contribution-city`, `reactor`, `signature`, `constellation`, `craft-ring`, `delivery-loop`, `narrative`, `quiet-craft`, and `system-weather`; the `example` composition lives only in tests. Every built-in
supports `survey`, and Reactor also supports `orbital`, `spectral`, and `terminal`. The first four
accept `none | subtle | ambient`, Identity Beacon accepts `none | ambient | cinematic`, Nebula,
Signature, Constellation, Craft Ring, Delivery Loop, Narrative, and Quiet Craft accept `none | ambient`, Contribution City accepts all four
(`none | subtle | ambient | cinematic`), Reactor accepts `none | subtle | ambient`, and System
weather accepts `none | subtle | ambient`. The hosted catalogue
still exposes only the first four; the other eleven are static source compositions.
`SceneInputs.lensBasis` optionally selects `attention | flow | continuity` for Constellation
(default `attention`) and rejects any other value at the render boundary.

Signature is the first registered scene in the `signature` family. It requires a complete validated
C0 Lens context, prints exact six-axis readings and the supplied archetype, and retains complete
coverage, warnings, privacy and freshness. Its neutral score track preserves the producer's derived
score; two decorative motion groups run only when fresh. Gallery evidence remains derived while
historical output has a separate stale state. The rebuilt Action delivers the same renderer;

Constellation, Craft ring, Delivery loop, Narrative, and Quiet craft extend the `signature` family. Constellation prints up to twelve
numbered lens repositories with a selectable `SceneInputs.lensBasis`; Craft ring prints all nine
fixed commit-theme roles as a hatched iris with exact shares and `EMPTY` for missing roles; Delivery
loop prints the five-station delivery loop with only the merge socket observed, exact merged/open/
median readings, censoring state, and four labelled `UNOBSERVED` sockets; Narrative prints up to three
supplied statements, each with its limitation, inside the instrument byte budget;
Quiet craft prints the exact test, docs, refactor and chore shares as four bays on one scale. All five
require the complete validated C0 Lens context, stamp their derived framing, keep coverage,
warnings, privacy and projection age visible, stay still when stale, and render an explicit
unavailable composition when the projection is expired or absent. None has a hosted endpoint.
[visual references](../../docs/evidence/appearance-2026-10-26/README.md) retain the measured browser scope. See [the Signature guide](../../docs/SIGNATURE_SCENE.md) and
[the evidence coverage guide](../../docs/EVIDENCE_COVERAGE_SCENE.md) for their opt-in contracts.

`SceneDefinition.renderUnavailable` is optional. It receives the validated unavailable record,
context and engine-owned accessible text, not unchecked source inputs. Final naming, markup,
visible UNAVAILABLE and budget checks still apply, and no motion can be requested. Definitions
without this callback retain the generic fallback.

`SceneInputs`, `RenderContext`, and `SceneDefinition<Model>` retain the documented interfaces.
`RenderContext.motionTarget` is optional and defaults to the bounded `github-readme` target in
built-in scene renders; `studio` keeps ambient loops indefinite and requires no other scene change.
`ScenePack` is `orbital | survey | spectral | terminal`; `BudgetClass` names the compiler's three
budget classes. The caller supplies every context option, including an explicit CSS/SMIL backend
and stable, distinct `instanceNamespace` for each inline slot. The `seed` field accepts a string
placeholder: the engine replaces it with `stableHash(canonicalJson(model))` before rendering.
It inserts or verifies the root `data-scene-seed` marker so a model change changes the output.

| Export | Contract |
| --- | --- |
| `registerScene(definition)` | Freezes the definition and copied metadata arrays, retaining its callbacks; duplicate kebab-case IDs throw. A scene may narrow its family's budget. |
| `getScene(id)` / `listScenes()` | Return the frozen registered definition or undefined, and a sorted frozen registry snapshot. |
| `renderScene(id, inputs, context)` | Returns the validated SVG string; unknown IDs, invalid contexts, unsafe markup and over-budget output throw. |
| `renderSceneDefinition(definition, inputs, context)` | Validates a definition without registering it; returns a frozen `SceneRenderResult` with SVG, computed seed, exact final UTF-8 bytes, animated targets/groups, unavailable state, inline-style and reduced-motion metadata. |
| `sceneUnavailable(reason)` | Creates the explicit unavailable model. The engine supplies its static readable composition and description, bypassing the scene renderer. |
| `sceneElementId(context, key)` / `sceneClassName(context, key)` | Produce validated, length-delimited IDs/classes within the active renderer's namespace. |
| `compileSceneMotion(context, applications, { target })` | Compiles exactly one plan per active render, with the definition's family/budget and the explicit context backend. `target` is mandatory. |

Inputs and models are canonical JSON copied and deeply frozen before callbacks and seeding.
Accessors and non-JSON models fail closed. A renderer returns complete SVG with one direct
`<title>` and `<desc>` matching `accessibility(model)`. Descriptions must explain all factual
text/readings, geometry, colour, position, stroke and motion state; the harness fixtures declare
those meanings explicitly. Caller-declared decorative motion still requires scene review.

Bind the compiler's IDs/classes to identity-transform, opacity-1 `<g>` wrappers, include its style
once at the root and each binding's animation children exactly once inside that wrapper. The
engine checks those fragments against the trusted compiler report and measures the complete SVG;
handwritten styles/animations, altered fragments, and animated reusable definitions/clones fail.
Static same-document references remain available. All IDs/classes and paint references must use
the same scene/instance namespace. External resources, unknown/cross-namespace references, namespace
overrides, event handlers, scripts, images and foreign objects are rejected. Only HTTPS links to
`github.com` on `<a>` are allowlisted. The dependency-free XML scanner accepts a strict subset:
double-quoted attributes, XML whitespace, and predefined/numeric entities; no DTD, comments or
processing instructions. It is shared by card, motion, delivery and scene tests. The decoded root
`aria-label` must match the scene's accessibility title. Optional root `aria-labelledby` and
`aria-describedby` references identify the direct title and description respectively.

`createPublicDemoLensContext({ dataClass: "C0", scope: "public-demo", coverage, privacyNote })`
creates an owned synthetic consumer context. `PublicDemoCoverage` contains integer complete,
partial, unavailable and total counts (each 0–1,000,000, counts sum to total), plus at most eight
bounded warning strings. Privacy text is nonempty and at most 240 characters.
`sceneLensDescription({ coverage, privacyNote })` provides the common caption. Signature models
must carry identical `model.lens.coverage` and `model.lens.privacyNote`, and expose the caption
both in visible text and their accessible description. Hidden or definition-only text cannot
satisfy that requirement. Named transparent paint, zero-alpha hex colors and zero-alpha numeric
CSS color functions also cannot satisfy it; these remain structural checks, not pixel proof.

This C0 factory is scaffolding for public synthetic scenes, not a `PublicLensProjection.v1`
artifact reader, producer schema validator, freshness check or export permission. Raw artifacts,
C1 contexts, score fields and schema versions are rejected; a serialized copy must be validated
through the factory again. No coverage score or conversion is inferred by this common-context helper.
The separate full-artifact adapter below validates the published producer score semantics.
`ResearchFindingProjection` remains reserved; `IdentityConfig` has its own bounded static adapter.
No real projection or private fixture is used.

`tests/scene-harness.mjs` exports `assertSceneContract(definition, fixtures)`. Supply ready,
one-field changed and unavailable input fixtures; declare each consumed text field path, printed
readings, and description tokens for every nondecorative encoding. It checks double renders,
seed/output changes, both explicit backends, supported packs/profiles, frame-zero twins,
namespaced instances, safe XML/injection, counters, accessibility and unavailable composition.
The package test script also checks the source-scoped ESLint clock/random restrictions. The
engine has no browser qualification claim; #113/#114 still govern backend and measured budgets.

## Scene compositions

`renderComposition(composition, inputs, context)` renders each slot through `renderSceneDefinition` and
nests the finished documents on a named grid (`COMPOSITION_LAYOUTS`). `inputs` is one `SceneInputs` or a
function from scene id to `SceneInputs`. Slot `n` renders under `<instanceNamespace>-slot<n>`, so the
namespace may be at most 26 characters here. The result has the SVG, the counters summed over all slots
and each slot's place. `validateComposition` runs the same checks without rendering. A total over
`SCENE_MOTION_BUDGET` throws; nothing is dropped or shortened.

## Manual public pulse capsules

`renderPulseCard(data, { nowMs, theme?, motion? })` renders the separately validated
public-pulse projection. Supply the current rendering time explicitly in epoch milliseconds.
A previously adapted `live` card is not proof that its capsule is still live: the renderer
rechecks the original generation and expiry bounds on every call. At expiry it removes
probe rows; a missing or invalid clock or invalid time bounds produces an unavailable panel.
The renderer does not read the process clock, open files, fetch URLs, or install a timer.
A saved SVG is a snapshot, not a self-expiring live widget, and must not be served as current
evidence after its source expiry without rerendering.

The server-side `lib/pulse-capsule.ts` adapter accepts only operator-reviewed local files.
Its cache validates and owns a deep copy of each stored capsule and returns isolated copies.
Consumers must preserve the original expiry and enforce it when publishing or caching output.
Sampled checks retain their numerator/denominator, remain separate from CI, and are never
reported as time-weighted uptime. This package does not add a hosted route or remote ingestion.

Delivery cards accept `benchmark: null`. An absent reference renders `BENCHMARK UNAVAILABLE`
even when a direct caller supplies a retained numeric multiple. No publisher, reference rate,
or comparison is invented; all independent flow readings remain visible.

### Full C0 Lens contexts

`createLensProjectionContext(input, snapshot, maxAgeDays = 45)` validates the pinned producer
`PublicLensProjection.v1` schema, semantics, privacy, canonical hash and snapshot-relative clock,
then returns a detached immutable C0 `SceneLensProjection` with the complete producer fields and
consumer `freshness`. C1 publication is disabled under the operative Q-9 No policy recorded in #170. The legacy
`createPublicDemoLensContext` remains a synthetic common-context test helper; it is not an artifact
reader. `SceneInputs.lens` accepts either authentic context, never a raw object or clone.

The engine rechecks full contexts against the render snapshot. Signature models preserve coverage,
privacy and freshness and render `sceneLensDescription(model.lens)` visibly and accessibly. A stale
signature receives a separate 28-unit header strip, extending its viewBox to avoid covering content.
An expired signature uses its unavailable composition before `buildModel`. The registered
`signature` scene consumes this full context; the legacy common-context helper yields unavailable
for that scene. The reader and synthetic scene do not authorize owner C1/profile publication.
