# CommitAtlas expansion programme

**Status: partially implemented; source status reconciled 2026-10-26 after Signature/appearance
PR #449 (`d4c9075`) and the earlier appearance PR #448 (`c72c3b2`).** Originally
written 2026-08-29 from an owner brief and verified against the code at `2969032`.
The compiler, scene engine, fifteen built-in scenes, static/Action source delivery, four pack
geometries and synthetic gallery now exist. The C0 Lens reader and first Signature consumer are
implemented; [Signature's scoped C0 browser/bundle qualification](./SIGNATURE_EVIDENCE.md) is complete.
The full README motion matrix, finding projection reader and remaining catalogue are still open. Shipped state stays in
[PROJECT_STATE.md](./PROJECT_STATE.md); this document says where the product is going and why,
in enough detail that an agent can pick any seeded issue and start. Tracking issue:
[#111](https://github.com/Chris0Jeky/CommitAtlas/issues/111). Cross-project seams are specified in
[PROJECTION_CONTRACTS.md](./PROJECTION_CONTRACTS.md).

Read order for an implementing agent: this file → the issue → the files the issue names →
[DESIGN_CHASSIS.md](./DESIGN_CHASSIS.md) for the visual and motion vocabulary the work must speak.

## 1. The brief

The original 2026-08-29 brief asked for three things. This is historical motivation, not a
current deployment or profile observation:

1. **A profile that feels alive.** The cards on the live profile do not visibly animate.
2. **More to display**, including outputs whose purpose is aesthetic rather than metric.
3. **Developer Lens and Developer Lens Lab brought in** — their interpretations and research
   findings, rendered on a GitHub profile without breaking either project's privacy model.

The direction that fell out of the brainstorm, and which this document adopts, is that CommitAtlas
becomes **a deterministic, privacy-aware generative profile graphics engine** rather than another
statistics-card generator: GitHub facts in, verifiable projections beside them, and a scene grammar
plus a motion system that can render spectacle without ever letting the spectacle carry a claim.

## 2. Dissection of the brainstorm against the code

Every claim the brainstorm made was checked at `2969032`. This table retains that dated
reconciliation, including the then-current two-profile motion model; it is not a current API
inventory. Current source status is recorded in §5–§10 and PROJECT_STATE.

| Claim | Finding | Evidence |
| --- | --- | --- |
| The Atlas already animates, but only a 5px one-shot rise over ~0.4s, so nobody sees it. | **Partly right, and it hides the real problem.** `atlasMotionStyle` emits `atlas-rise` (5px, .32–.55s, one-shot) and the standalone cards emit `card-enter` (4px, .38s). But PR #77 recorded an empirical probe in which Chromium held an `<img>`-delivered SVG at its keyframe `from` state, and the code now carries the comment "Chromium never runs CSS animations inside an SVG rendered through `<img>`". Public README widgets (typing banners, contribution snakes) are widely reported to animate on github.com in Chromium — a report this repository has not verified itself. Both observations cannot be unconditionally true. | `packages/svg/src/index.ts` (`atlasMotionStyle`, `cardMotionStyle`); PROJECT_STATE "Post-release fix e17e866"; commit `16bc4e0` |
| The public motion model is only `none \| subtle`. | **True**, and it is enforced at four layers: `RenderOptions.motion`, `parseMotion`/`parseStandaloneMotion`, the static config schema, and Studio state. | `packages/svg/src/index.ts:108`, `lib/svg-routes.ts:179-189`, `packages/static/src/config.ts`, `app/studio/studio-client.tsx:146` |
| Atlas defaults to `subtle`; standalone cards default to `none`. | **True.** | `parseMotion` vs `parseStandaloneMotion`; `studio-urls.ts:117,124` |
| The web chassis already has richer motion (scan, plotter, breathe, beam, pulse, acquisition failure) that stops at the card boundary. | **True.** M1–M8 exist in `app/globals.css`; DESIGN_CHASSIS says "The card SVGs keep `motion=none\|subtle` … Nothing here changes them." | `app/globals.css:369-430`; DESIGN_CHASSIS "Motion" |
| The profile pipeline is a daily Action, SHA-256 manifest, commit-only-on-change. | **True**, and it also validates an *exact expected artifact list*, so every new output needs a consumer change. | `Chris0Jeky/Chris0Jeky/.github/workflows/commitatlas.yml` |
| Hosted routes canonicalize, ETag, short-cache, and enable inline styles only for animated output. | **True.** `inlineStyles: query.motion === "subtle"` flips CSP `style-src` from `'none'` to `'unsafe-inline'`. Any new animated profile must flip it too, and a SMIL backend needs no style at all. | `lib/http.ts:8,37`; `app/api/v1/cards/atlas.svg/route.ts:35` |
| Developer Lens's portable export already carries repositories with disclosure, six-axis DNA, archetype, themes, narratives, and coverage. | **True.** The field names in §8 and PROJECTION_CONTRACTS come from that file, not from memory. | `developer-lens/src/lib/portableExportPayload.ts` |
| "The Action can also export Developer Lens projections locally." | **Wrong.** Developer Lens is local-first, authenticates through the owner's `gh` session, scans only explicitly supplied local roots, and its roadmap rules out any hosted mode. Its export sink accepts only pre-redacted C0/C1 views and a local source requires an explicit redaction acknowledgement. The projection is therefore an **owner-run, reviewed export committed as a tracked file**; the Action only reads that file. | `developer-lens/README.md` "Headless export"; `docs/data-charter.md` "Sink contract"; `ROADMAP.md` "Not planned" |
| A research-finding projection with decisions like `baseline-retained`, `inconclusive`. | **Adjust to the Lab's vocabulary.** An EvaluationBundle decision is only `reject`, `revise_once`, or `benchmarked`; it can never say `ship`, and `benchmarked` is still research evidence, never promotion. Canonical presentation schemas are product-owned (Developer Lens) and the Lab exports into them — exactly the pattern the existing `DeveloperLensMethodTrialSummary.v1` bridge already follows. | `developer-lens-lab/docs/PRODUCT_BOUNDARY.md`, `docs/CONTRACTS.md`; `lib/research-bridge.ts` |
| Scene family names: Observatory, Surveyor, Spectral, Terminal. | **Rename the pack ids.** `Observatory` is already a web chassis theme. Scene packs are `orbital`, `survey`, `spectral`, `terminal` (§7). | DESIGN_CHASSIS "Themes" |
| Ship an animated GIF fallback. | **Defer and gate.** CommitAtlas has no rasterizer; adding one is a dependency and determinism decision, and if Phase 0 shows SVG animating reliably the GIF is unnecessary. | §14 D-09 |
| The Studio should compare Chromium/Firefox/WebKit captures. | **Split.** The Studio gets preview controls a person uses; CI gets a browser capture harness that proves motion. | §10 |
| Hosted endpoints can render Lens scenes. | **Only from the vendored C0 showcase fixture.** Developer Lens's `public` sink permits C0 only, and hosted routes must never accept a projection URL or body. | `developer-lens/shared/privacy.ts` (`SINK_CLASS_ALLOWLIST.public`) |

The single most important correction: **do not build the motion system on the assumption that CSS
animation works through `<img>` on github.com, and do not build it on the assumption that it does
not.** Phase 0 measures it under a controlled protocol, and the motion compiler is written with two
backends (CSS keyframes and SMIL) behind one primitive API so the measurement selects a backend
instead of forcing a rewrite.

## 3. Product thesis and vocabulary

> A generative visual identity system for software developers, powered by verifiable engineering
> signals.

"Card" stays the word for the eleven supported static card types (the default ten plus opt-in
Delivery). Everything new is one of five **families**,
and each family has a fixed relationship to the evidence ladder in DESIGN_CHASSIS:

| Family | What it is | Evidence rung and label rule |
| --- | --- | --- |
| **Instruments** | Compact factual modules: existing cards plus small new ones | `observed`/`derived` per reading, exactly as today |
| **Maps** | Large visualizations of relationships: terrain, lifecycle map, release train, chronograph | Geometry is `observed`; any band or threshold is printed as `hypothesis` |
| **Signatures** | Interpretations imported from Developer Lens: DNA, archetype, craft ring, delivery loop | Always `derived`, always stamped `DERIVED SIGNATURE · not a productivity score`, always carrying the projection's coverage and privacy note |
| **Scenes** | Aesthetic compositions that use observed data as a seed: nebula, city, reactor, river, weather | Stamped `SCENE` or a labelled hypothesis; no numeric claim is printed unless it is also printed as an instrument reading beside it |
| **Findings** | Research results from Developer Lens Lab via a product-owned projection | Data class (`C0` invented synthetic, `C1` aggregated) printed in the frame with limitations and unsupported claims, never as profile evidence |

Three **orthogonal axes** configure any output, and no axis may leak into another:

- **Theme** — colour and typography. The four card themes (`ember`, `aurora`, `midnight`,
  `paper`) and their dark/light pairing are unchanged.
- **Scene pack** — visual grammar: frame style, grid, marker vocabulary, default motion textures.
  `orbital`, `survey`, `spectral`, `terminal`. Default `survey`, because it is the chassis's own
  cartographic-instrument grammar.
- **Motion profile** — behaviour: `none`, `subtle`, `ambient`, `cinematic` (§5).

Invariants carried forward unchanged, because they are what make the product worth extending:

- Everything is readable at frame zero. Motion never carries the fact.
- An unknown, missing, stale, restricted, or unavailable signal is never displayed as healthy.
  `unavailable` never animates; `pending` is the only state that pulses.
- Renderers are deterministic: identical input produces byte-identical SVG.
- User text is schema-bounded and XML-escaped; no scripts, remote images, fonts, `foreignObject`,
  event attributes, or external CSS; outbound hosts stay GitHub-owned.
- Private data and tokens never enter fixtures, logs, query strings, or tracked files in this
  repository. The one place the programme touches that line is the owner's redacted C1 lens
  projection, which would live as a tracked file in the owner's *own* public profile repository:
  that is an owner-directed publication, irreversible once pushed (git history keeps it), and it
  is gated by Q-9 — never assumed, never a CommitAtlas fixture, never hosted.

## 4. Target architecture

This remains the target architecture. The GitHub-only scene path and the C0 Lens projection reader exist. The static config accepts a tracked Lens file; hosted adapters use only the vendored C0 fixture under explicit `demo=true`. The first Lens consumer, `signature`, is registered for static source generation and the Gallery; it has no hosted endpoint or Studio selection. Finding projection consumption remains open under #111. Owner C1 publication remains disabled under Q-9 No / #170.

```text
GitHub public evidence ─────► @commit-atlas/github ─────► PortfolioSnapshot ─────────────┐
                                                                                          │
Developer Lens (owner's machine) ──export-profile──► PublicLensProjection.v1 ──┐          │
   redacted C1 aggregates, acknowledged, tracked file    (validated, fresh?)    │          │
                                                                                ▼          ▼
Developer Lens Lab ──dllab export finding──► ResearchFindingProjection.v1 ──► scene engine (@commit-atlas/svg)
   C0 fixture, product-owned schema, vendored + pinned                        primitives · motion compiler (css|smil)
                                                                              scene registry · budgets · seeds
                                                                                          │
                                        ┌─────────────────────────────────────────────────┼──────────────────────┐
                                        ▼                                                 ▼                      ▼
                         static CLI / Node 24 Action                          hosted /api/v1/scenes/*.svg     Studio motion lab
                         scene-*.svg + manifest v1 (additive)                 GitHub-only scenes, demo lens   preview · replay · frame zero
```

The engine lives inside `packages/svg` until a second consumer needs it elsewhere (global law 8:
structure arrives with the second item):

```text
packages/svg/src/
  index.ts            existing renderers and public exports (unchanged surface, additive exports)
  seed.ts             stable hash + seeded PRNG (mulberry32 over SHA-256 of the canonical model)
  motion/
    profile.ts        MotionProfile enum, per-target defaults, budget constants
    compiler.ts       primitive → backend encoding, namespaced ids, reduced-motion handling
    css.ts  smil.ts   the two backends
  primitives/         Frame, Metric, Badge, EvidenceLabel, CoverageBar, Sparkline, Timeline, Orbit,
                      Radar, Terrain, ParticleField, Scanline, PlotterPath, ProjectNode, SignalPulse
  scene.ts            SceneDefinition, RenderContext, registry, budget enforcement
  scenes/<id>.ts      one file per scene
```

Adapters stay where they are: `lib/svg-adapters.ts` for the hosted app and
`packages/static/src/render.ts` for the generator both build scene inputs from the same snapshot.

## 5. Motion system

**Source status:** #125's `MotionPlan` compiler is exported with CSS and SMIL backends and
structural tests. Atlas and Activity compile real `ambient` density decoration with bounded README
playback and still companions, and the eight standalone instrument cards (Profile, Streak,
Breakdown, Rhythm, Languages, Projects, Cadence, Releases) compile one bounded decorative ambient
texture each, leaving stale, unavailable, empty, and inactive views still. Projects pulses only
`pending` CI lamps in one shared looping group. The Delivery evidence card retains its Subtle
compatibility output, while registered scenes declare their own supported profiles and textures.
The remaining #126 acceptance, browser/Studio behavior, and transport evidence remain tracked
individually. Backend defaults and budgets are explicitly provisional pending #113/#114, not proof
of browser playback.

### 5.1 Profiles

| Profile | Behaviour | Where allowed | Notes |
| --- | --- | --- | --- |
| `none` | No keyframes, no `<animate*>`, no `<style>` | everywhere | The reduced-motion twin of every other profile; byte-for-byte the geometry of frame zero |
| `subtle` | One-shot entrance only, ≤ 0.6s, transform-only | everywhere | Today's behaviour, kept for compatibility, unchanged: the whole-render guard from commit `16bc4e0` (no `both`/`backwards`, no opacity or scale `from` states) stays exactly as it is for this profile |
| `ambient` | Indefinitely repeating slow textures: breathe, scan, orbit, plotter glint, particle drift, pending pulse | hosted + static | Web and Studio may loop indefinitely; the `github-readme` target uses the bounded interval in D-15 |
| `cinematic` | Scene-defined acquisition/entry followed by decorative motion; Identity Beacon uses one-shot entry and a delayed 12-second beam cycle | static only in Phase 1; hosted after budgets are measured | Hero scenes only, never small instruments; the `github-readme` target uses the bounded interval in D-15 |

Hosted card/scene queries already accept `none|subtle|ambient`; static config accepts all four
profiles. A scene must also support the selected profile. Current hosted scenes use SMIL through
the provisional `github-readme` default; they also accept a closed trailing `target=studio`
parameter, which selects the CSS backend with indefinite loops for Studio previews. Copied
Markdown omits the parameter. Their CSP uses the renderer's actual inline-style flag.

The October 26 Identity Beacon scope clarification (#134) retains a completed, readable identity
after its one-shot introduction. It deliberately does not implement the original proposal to
restart the complete acquisition/entry sequence every 10–20 seconds. Only the decorative beam
repeats, within the existing 45-second README policy. The scene's 0/2/6-second browser receipt
qualifies those sampled intervals, not the 45-second termination boundary.

### 5.2 Two backends, one primitive API

| Primitive | Meaning | CSS encoding | SMIL encoding |
| --- | --- | --- | --- |
| `enter` | one-shot translate into place | offset entrance keyframe; final underlying/base geometry during delay; `fill-mode: none`, delay ≥ 60ms (the PR #77 lesson) | `animateTransform` with `begin` offset, `fill="remove"` |
| `stagger` | index-based delay | `animation-delay` per class | `begin` offsets |
| `breathe` | scale 1 → 1.045 loop | M4 | `animateTransform type="scale"` |
| `scan` / `sweep` | marker or gradient traverses a field | M3 / M6 | `animateTransform type="translate"` or `animate` on `x` |
| `rotate` / `orbit` | continuous rotation about a point | `transform-origin` + rotate | `animateTransform type="rotate"` |
| `plot` | stroke draws itself | `stroke-dashoffset` (M1) | `animate attributeName="stroke-dashoffset"` |
| `flow` | a mark travels along a path | `offset-path` (poorly supported in SVG-as-image; expect `unsupported`) | `animateMotion` (the native, best-supported form) |
| `pulse` | the signal-lamp idiom | M5 — `pending` lamps only; nothing else may pulse (chassis rule) | `animate attributeName="opacity"` |
| `twinkle` | slow opacity loop on pure decoration | `scene`-family decoration only (particles, stars); never on a lamp, socket, reading, or label; floor 0.35 so nothing vanishes at any frame | `animate attributeName="opacity"` |
| `acquisitionFailure` | needle hunts and falls back | M7 | `animateTransform` values list |
| `parallax` | decorative depth layers drift and return | M11: 0 → (x, y) → 0 over 16s, `cubic-bezier(.42,0,.58,1)` | `animateTransform type="translate"` with matching spline |

Rules the compiler enforces rather than documents:

- Every primitive has both encodings or declares itself `unsupported` for a backend, in which case
  it is omitted — never approximated with a different effect.
- A primitive that changes opacity or scale may only be attached to elements marked *decorative*;
  elements carrying text or a reading may only translate. For `enter`, the element's underlying or
  base state remains the finished geometry during the delay; the offset entrance keyframe starts
  only after that delay, with no `backwards` or `both` fill. The existing guard
  (`packages/svg/tests/svg.test.mjs`, a whole-render regex
  rejecting `both`/`backwards` and any opacity/scale `from` state, added in `16bc4e0` after the
  invisible-header defect on the live profile) is **not** loosened: it keeps applying verbatim to
  every instrument card under `subtle`. For `ambient`/`cinematic` output the compiler enforces the
  same intent structurally — opacity/scale keyframes may exist only in the `<style>`/`<animate*>`
  blocks it emitted for elements it marked decorative, never with a `from` below the 0.35 floor —
  and a test proves that stripping those blocks yields the `none` render (the frame-zero test).
- Every generated id, class, and keyframe name is prefixed by the validated caller-supplied
  `instanceNamespace` and the scene id so two instances inlined on one page cannot collide; the
  composition supplies stable, distinct namespaces for its scene slots.
- Reduced motion: the CSS backend emits the `prefers-reduced-motion: reduce` override. SMIL cannot
  read a media query, so for the SMIL backend the reduced-motion answer is the `none` twin, and the
  Studio Markdown offers it through `<picture><source media="(prefers-reduced-motion: reduce)">`
  if Phase 0 confirms GitHub's sanitizer keeps that media query.
- Per-scene budget counters: animated elements, concurrently looping groups, and UTF-8 bytes; a
  scene over budget fails the render (and its test), never silently truncates.

### 5.3 Discipline

One focal animation, one ambient texture, at most six concurrently looping groups, readable at
frame zero, reduced-motion path, no fact carried only by movement. The chassis's M-series stays
the reference vocabulary (M1–M9, where M9 is the survey parallax `app/globals.css` already
defines); scenes may add new refs (M10 onward) only through DESIGN_CHASSIS.

Target behavior is explicit: web and Studio previews may keep their loops indefinite and expose
replay and, where the embedding surface supports it, pause/resume controls. Renderer options accept
a `motionTarget` (`github-readme | web | studio`); hosted card and scene routes expose only the
closed trailing query value `target=studio`, which Studio preview and still-twin URLs append while
copied Markdown omits it. A `github-readme`
embed is an `<img>` with no pause/stop
control, so D-15 bounds `ambient` and `cinematic` to a default 45-second interval, encoded with
CSS `animation-iteration-count` and SMIL `repeatDur`; after the interval, the animation stops and
the fill-none/base state leaves the output at frame zero. The reduced-motion twin remains the
immediate static path for readers who request it.

### 5.4 Budgets (hypothesis until Phase 0 measures)

| Class | UTF-8 bytes | Animated elements | Looping groups |
| --- | --- | --- | --- |
| instrument (existing cards) | < 30,000 UTF-8 bytes (unchanged) | ≤ 24 | ≤ 3 |
| map / signature / finding | ≤ 80 KiB | ≤ 64 | ≤ 6 |
| scene / hero composition | ≤ 120 KiB | ≤ 96 | ≤ 6 |

The compiler retains the existing instrument test's stricter **<30,000-byte** gate; the map and
scene limits above use KiB. `MotionPlan.compile({ baseBytes })` checks total finished geometry
plus emitted motion nodes, with exact counters for distinct emitted targets and looping groups.
The additive compiler does not yet alter any existing card's renderer.

These are `hypothesis`-rung numbers and are printed as such in the plan until Phase 0 measures
README render cost and Camo behaviour; the constants live in `motion/profile.ts` with the test that
holds every scene to them.

## 6. Scene engine contract

```ts
interface SceneInputs {
  readonly snapshot: PortfolioSnapshot;               // always present
  readonly lens?: PublicLensProjection;               // Phase 2, validated and freshness-checked
  readonly findings?: readonly ResearchFindingProjection[]; // Phase 3, vendored and pinned
  readonly identity?: IdentityConfig;                 // static config only, schema-bounded text
}

interface RenderContext {
  readonly theme: ThemeName;
  readonly pack: ScenePack;                           // "orbital" | "survey" | "spectral" | "terminal"
  readonly motion: MotionProfile;                     // "none" | "subtle" | "ambient" | "cinematic"
  readonly backend: MotionBackend;                    // "css" | "smil", chosen per target from the matrix
  readonly motionTarget?: MotionTarget;               // "github-readme" | "web" | "studio"; built-ins default to bounded github-readme
  readonly layout: "wide" | "compact";
  readonly instanceNamespace: string;                 // caller-supplied XML-safe namespace, e.g. [A-Za-z][A-Za-z0-9_-]{0,31}
  readonly seed: string;                              // sha256 of the canonical model JSON
}

interface SceneDefinition<Model> {
  readonly id: string;                                // kebab-case, also the artifact and route name
  readonly family: "instrument" | "map" | "signature" | "scene" | "finding";
  readonly supportedPacks: readonly ScenePack[];
  readonly supportedMotion: readonly MotionProfile[];
  readonly budget: BudgetClass;
  buildModel(inputs: SceneInputs): Model | SceneUnavailable;   // unknown in → explicit unavailable model, never a blank card
  render(model: Model, context: RenderContext): string;
  accessibility(model: Model): { title: string; description: string };
}
```

Every `signature` scene requires a validated `lens` input and must carry the common
`lens.coverage` and `lens.privacyNote` fields into its model and rendered frame, even when its
scene-specific data uses only a subset of the projection. The accessibility contract covers every
nondecorative data encoding — printed text and readings, geometry, colour, position, stroke, and
motion state — not only the values printed as readings.

Contract tests every scene must pass, written once in a shared harness and run per scene:

1. Two renders of the same model and `RenderContext` are byte-identical; a one-field change in the
   model changes the seed and the output. A composition supplies stable, distinct
   `instanceNamespace` slots to each scene instance.
2. `motion: "none"` output equals the `ambient`/`cinematic` output with `<style>` and `<animate*>`
   nodes removed — the frame-zero guarantee, checked structurally.
3. Well-formed XML; the shared injection fixture in every text field; no `script`, `foreignObject`,
   `on*`, `href` to non-allowlisted hosts, `@import`, or external/unknown references. The only
   permitted `url(#...)` references are generated, validated targets in the same SVG and the same
   `instanceNamespace`; all other URL references are rejected.
4. Byte, animated-element, and looping-group budgets for the scene's class.
5. `<title>` and `<desc>` carry every nondecorative data encoding; the description of an
   unavailable state says so.
6. An "everything unavailable" fixture renders the explicit unavailable composition, not a blank
   or a healthy default.
7. No `Date.now`, `Math.random`, or `crypto.randomUUID` in `packages/svg/src` — an ESLint
   restriction, not a review convention.

The #128 implementation introduced the additive engine and shared contract harness. Fifteen built-ins
are now registered: `evidence-coverage`, `activity-terrain`, `chronograph`, `lifecycle-map`,
`identity-beacon`, `nebula`, `contribution-city`, `reactor`, `signature`, `constellation`, `craft-ring`,
`delivery-loop`, `narrative`, `quiet-craft`, and `system-weather`. Renderers compile one scoped motion plan with an explicit backend/target; final
SVG bytes and trusted emitted targets/groups enforce the provisional classes. The Signature scene requires the complete C0 Lens context, validated against the pinned producer contract, canonical hash and snapshot-clock freshness; legacy common context is insufficient for its six readings. C1 publication remains disabled. The finding
schema adapter remains reserved; #132 adds the bounded static identity adapter. See `packages/svg/README.md` for the public API and strict SVG subset.

## 7. Scene catalogue

Each row is one seeded issue. Data basis names the *only* inputs the scene may read.
The motion column records design intent, not completed acceptance. Source status in Notes comes
from the registry and scene tests: all fifteen built-ins support `survey`, and Reactor also supports
`orbital`, `spectral`, and `terminal` (the first pack-complete scene; its frame decorations use
dimmed pack grids so readings stay legible). "Open under #111" identifies remaining programme work without implying that its issue has been closed or
its browser behavior verified.

### Phase 1 — GitHub-only (no projection needed)

| Scene id | Family | Data basis | Focal motion / ambient texture | Notes |
| --- | --- | --- | --- | --- |
| *(atlas, ambient)* | instrument | existing `AtlasCardData` | M3 density scan / M6 survey beam and rotating compass ornament | Bounded README implementation added on 2026-10-29; the card-side two-column scan steps a one-cell marker down its single gutter rail (card reconciliation of #110, 2026-12-17). Studio previews request `target=studio` for CSS indefinite loops while copied README embeds stay bounded to 45 seconds; compass ornament rotation replaces reticle breathe/data-cell brightening because the fixed-data calendar has no project reticle and its cells carry readings. #126 remains open for transport and browser qualification |
| *(standalone cards, ambient)* | instrument | existing card data | one texture each: beam (profile), ruler + scan marker (streak), scan head (breakdown), dial halo + breathing ring (rhythm), bar glint (languages), pending-only pulse halos (projects), scan pointer (cadence), breathing release diamond (releases) | Implemented and merged in #474 for all eight non-activity standalone cards with one looping group, SMIL/CSS frame-zero tests, and 30,000-byte enforcement; stale, unavailable, empty and inactive views stay still. #127 closed; browser/Studio playback and transport evidence remain under #113/#180 and each card keeps its exact data geometry |
| `identity-beacon` | scene | `identity` config + configured projects + freshness | survey beam crossing the field / matched project bodies breathing | Qualified #134, static-only; bounded identity and up to three matched bodies; `none`, `ambient`, `cinematic`. [Receipt](./IDENTITY_BEACON_EVIDENCE.md): 864 measured layouts and 20 CSS/SMIL playback/control rows; one-shot cinematic introduction with a delayed 12-second beam cycle; #113 transport remains separate |
| `evidence-coverage` | instrument | contribution source and basis, per-project CI state, `releaseState`, freshness mode | scan illuminates available rows and leaves unavailable rows dark | Implemented #133, hosted + static; observed coverage and neutral unavailable rows |
| `activity-terrain` | map | contribution days, releases, streaks | survey line traverses the contours | Implemented #135, hosted + static; weekly activity → elevation, latest-release markers; no complete release-history claim |
| `chronograph` | map | contribution days, releases, streak | decorative rings turn at different rates; needle stays at the true streak angle | Implemented #136 scene, hosted + static. #344 is qualified by 576 measured layouts and six timed CSS/SMIL playback/control rows; see [receipt](./CHRONOGRAPH_EVIDENCE.md). Periods are 666/4662/19980 ms; each release keeps a numbered marker/legend row. Needle settle is deliberately absent to preserve the true reading; #113 transport qualification remains separate |
| `lifecycle-map` | map | configured lifecycle, CI, release, freshness | markers breathe; pending pulses | Implemented #137, hosted + static; lifecycle is labelled as an owner declaration |
| `release-train` | map | bounded release history per project (new fetch) | a packet moves along the track between stations | Open under #111, gated on Q-2/release-history fetch; prereleases are sidings; unavailable history is a blocked signal, not an empty track |

### Phase 2 — Developer Lens projection

The `signature` scene, the `constellation` lens field, the `craft-ring` theme iris, the
`delivery-loop` flow, and the `narrative` card are implemented in the static generator and bundled Action with `none | ambient`; the Signature
[CI receipt](./SIGNATURE_EVIDENCE.md) covers synthetic layout and direct-image playback. Other Signature
rows remain open under #111. The C0 reader supplies full producer-validated Lens contexts to static
and demo-only hosted adapters, and Evidence Coverage displays their derived coverage, warnings and
age. None of the Signature bench scenes has a hosted endpoint or Studio selection. Owner C1 publication
remains disabled under #170 / Q-9 No.

| Scene id | Family | Data basis | Focal motion / ambient texture | Notes |
| --- | --- | --- | --- | --- |
| `constellation` | signature | `lens.repositories` (attention, activeWeeks, momentum, disclosure, language) | slow orbital rotation; a survey beam crosses the selected body | Implemented #146, static-only, `survey`, `none \| ambient`, map budgets. One lens per render via optional `SceneInputs.lensBasis` (`attention`, `flow`, `continuity`; default `attention`), up to 12 numbered bodies in attentionShare order. Body size is relative to the largest supplied value and every exact value is printed in the ledger beside its bounded label and primary language; language colours come only from the active theme palette; private-alias or masked-alias bodies use dashed outlines; momentum satellites position by sign. Frame prints `DERIVED SIGNATURE · attention ≠ impact`, coverage, privacy, warnings and projection age (`sceneLensDescription`); stale projections keep the strip and stay still; expired or absent projections render `CONSTELLATION UNAVAILABLE` (expired prints `PROJECTION EXPIRED · N days`). Ambient rotates a decorative text-free orbital ring once per 120s and sweeps a decorative beam across the selected body (M16); body numbers and ledger text stay fixed |
| `signature` | signature | `lens.dna`, `lens.archetype`, `lens.coverage`, privacy and freshness | decorative radar overdraw / calibration ring; readings and base shape stay still | Implemented #147 in static source; `survey`, `none \| ambient`, two decorative groups, fresh only. Exact readings and top-two dimensions; neutral derived coverage; all warnings/privacy/age remain visible. Gallery evidence stays derived with separate stale state. [Guide and verification scope](./SIGNATURE_SCENE.md) |
| `craft-ring` | signature | `lens.themes` | segmented iris; travelling glint and breathing iris | Implemented #148, static-only, `survey`, `none \| ambient`, map budgets. Nine fixed registry roles (building/feat, repairing/fix, explaining/docs, proving/test, refining/refactor, maintaining/chore, optimising/perf, reverting/revert, explicit other) in registry order; supplied shares size hatched wedges over the circle after fixed thin empty slots, and every exact supplied share is printed beside its label in a legend. One ink with nine distinct hatch patterns plus labels keeps segments greyscale-readable; no colour literals. Missing theme roles keep a dashed empty slot and render `EMPTY`, never omitted. Frame stamp prints `DERIVED SIGNATURE · share of classified commits · coverage NN% · <privacyNote>`, and the footer carries `sceneLensDescription` (coverage counts, warnings, privacy, projection age). Ambient rotates a decorative text-free glint arc around the outer ring over 14s inside `craft-glint` and breathes the decorative text-free calibration iris (M4, 1 → 1.045, 4.5s) inside `craft-breathe`; wedges, labels and legend stay still. Stale projections keep the engine strip and stay still; expired or absent input renders `CRAFT RING UNAVAILABLE` (M17) |
| `delivery-loop` | signature | `lens.delivery`, `lens.summary` | particles ride the five-station loop; only merge is observed | Implemented #149, static-only, `survey`, `none \| ambient`, map budgets. Five stations in proposal → review → revision → merge → release order; only the merge socket is lit from `lens.delivery.mergedSamples` (validated equal to `lens.summary.mergedPullRequests`), while proposal, review, revision, and release stay hollow dashed sockets labelled `UNOBSERVED`. Observed readings print exactly: merged sample, open at range end, and median merge hours (explicit `NOT MEASURED` when the block carries no finite median); censoring text is `open work excluded` or `no open work at range end` and is checked against `openAtRangeEnd`. Frame prints `DERIVED SIGNATURE · delivery loop · coverage NN% · <privacyNote>`, and the footer carries `sceneLensDescription`. Ambient runs three decorative text-free flow particles around the track (SMIL `animateMotion`, 9s, staggered 2.8s, `fill=remove`, each README loop bounded at or below 45s); readings stay fixed. Stale projections keep the engine strip and stay still; expired or absent input renders `DELIVERY LOOP UNAVAILABLE` (M18) |
| `narrative` | signature | `lens.narratives` | plotter underline; nothing else | Implemented #150, static-only, `survey`, `none \| ambient`, instrument budgets. One to three statements in supplied order, each printing title, body, `LIMITATION · …` and the derived label; a statement without its limitation is never printed. Frame prints `DERIVED SIGNATURE · Developer Lens · coverage NN% · <privacyNote>`, and the footer carries `sceneLensDescription`. The longest admitted Latin text prints whole in both layouts at 9.5px or more; wider scripts can be shortened with `…` in compact, with a printed note and the full text in `<desc>`. Ambient plots only the three title underlines (9s, staggered 1.4s, one group). Stale projections keep the engine strip and stay still; zero statements, expired or absent input render `NARRATIVE UNAVAILABLE` (M19) |
| *(coverage, lens extension)* | instrument | `lens.coverage` and validated projection freshness | independent GitHub rows keep Phase 1 behavior; Lens rows are still | Implemented #151: visible SYNTHETIC label, derived score, age/state and complete registry warnings. Stale/expired scores are historical and neutral; absent Lens input adds no rows. See [display contract](./EVIDENCE_COVERAGE_SCENE.md) |

### Phase 3 — findings, aesthetic scenes, packs

Nebula (#157, static `none | ambient`), Contribution city (#162, static
`none | subtle | ambient | cinematic`), Reactor (#163, static `none | subtle | ambient`,
all four packs), and System weather (#159, static `none | subtle | ambient`, survey pack) are
registered from this scene list. Every other row remains open under #111, including the gated
data decisions named below.
The gallery's finding tile is the existing WB-C1 method-trial summary, not `research-instrument`.

| Scene id | Family | Data basis | Focal motion / ambient texture | Notes |
| --- | --- | --- | --- | --- |
| `research-instrument` | finding | a vendored `ResearchFindingProjection.v1` | two traces; motion and labels branch on `decision.outcome` — `reject`: the candidate trace fades while the retained baseline stays lit, `BASELINE RETAINED`; `revise_once`: both traces stay lit with a dashed revision marker, `REVISE ONCE`; `benchmarked`: both stay lit, `BENCHMARKED · research evidence, not promotion` | Data class, decision, limitations, and unsupported claims in the frame; frame zero already prints the outcome word |
| `nebula` | scene | contribution days, repositories, languages, releases; seed | twinkle on decorative stars only | Implemented #157, static-only, survey pack. Positions come from the canonical model hash. One decorative twinkle group (M10, opacity floor 0.35). A full year is drawn whole; an over-budget field fails closed |
| `spectrogram` | scene | per-project weekly commit series (new fetch, Q-7) plus daily totals | thin scan line | Bands per project, interference where projects overlap in a week; **parked** until Q-7 — the current snapshot has daily totals and category aggregates only, so no cross-project band can be observed today |
| `system-weather` | scene | derived from snapshot trends (and `lens` if present) | atmosphere drift | Implemented #159, static-only, survey pack (`none \| subtle \| ambient`). Trends seed at most four invented-threshold metaphor lines (`steady/quiet/shifting rhythm`, `steady/quiet shipping`, `high/even concentration`, `broad/narrow front`); each line carries a `HYPOTHESIS` stamp with dashed trim and dashed dot beside its exact threshold, and is never a signature or measurement. Output never contains productivity, performance, impact, or efficiency claims. Absent, stale (`STALE PROJECTION` strip with age) or expired (`LENS PROJECTION REFUSED` block) lens input falls back to snapshot-only trends. Ambient drifts two decorative text-free bands (M15); subtle staggers reading cards; an unavailable contribution basis renders a still `FORECAST UNAVAILABLE` composition |
| `pipeline-telemetry` | map | named-workflow CI plus its latest run's jobs (new fetch, Q-8) | packets through the observed job sequence; a failed job gets M7 | **Parked** until Q-8 — the snapshot records one overall workflow state, so stages cannot be drawn from it; the fallback composition is the single observed state, never invented stages |
| `branch-river` | scene | needs branch/merge evidence CommitAtlas does not fetch today | flow particles | Blocked on a data decision (§14 Q-5) |
| `contribution-city` | scene | projects, contribution days, releases, CI | windows light on active days; a beacon per release | Implemented #162, static-only, survey pack (`none \| subtle \| ambient \| cinematic`). Projects become districts, repositories their seeded buildings, each contribution day one lit-or-dark facade window (binary, never a count), a published release a halo ring, and CI a beacon shape plus printed state word. Subtle staggers buildings; ambient twinkles lit window bays (M12) and pulses only pending beacons; failing beacons use M7; cinematic adds M11 parallax on far/near depth layers. Over-budget fields fail closed; unavailable input renders an explicit empty plot |
| `reactor` | scene | projects, languages, releases, CI | particles converge; a controlled flare per release | Implemented #163, static-only, all four packs (`none \| subtle \| ambient`). One radial channel per project; stream ink comes from the theme language palette by primary language (no colour literals). Each project's particle share follows its observed open issues and pull requests, with a floor so every channel stays visible. Published releases add bounded seeded-phase core flares (M14); lit channels sweep converging packets (M13); pending beacons pulse; failing channels break and stay unlit with M7 and printed `FAILING`; missing CI states stay still. No counts, rates, or percentages printed |
| `quiet-craft` | signature | `lens.themes` (tests, docs, refactor, chore) | maintenance-bay idiom | Implemented #164, static-only, `survey`, `none \| ambient`, map budgets. Decided as a scene of its own, not a `craft-ring` option: static config selects scenes by id and names each artifact after it, so an option could not deliver both compositions in one run, and an unlisted theme means something different here (one of four bays is empty) than on the nine-role ring. It reuses craft-ring's role names. Four bays print the exact supplied `test`, `docs`, `refactor` and `chore` shares, with column height on one 0 to 1 scale; a theme that was not supplied stays dashed and prints `EMPTY`, never 0, and none of the four makes the scene unavailable. Frame prints `DERIVED SIGNATURE · not a productivity score · coverage NN% · <privacyNote>`, and the footer carries `sceneLensDescription`. Ambient moves only the bay light (14s, one group). Stale projections keep the engine strip and stay still; expired or absent input renders `QUIET CRAFT UNAVAILABLE` (M20) |

### Compositions

Implemented for static output (#165): `packages/svg/src/composition.ts` nests finished scene documents on
one of five named grids (`pair`, `hero-pair`, `quad`, `stack`, `column`), with distinct slot namespaces,
optional per-slot motion and pack, and one combined scene/hero budget. Config, artifact names and rules are in
[STATIC_GENERATOR_PLAN](./STATIC_GENERATOR_PLAN.md#scene-compositions). The Studio's composer panel lays out hosted scene
responses in the browser with the same `composition-document.ts`, so it needs neither a hosted composition
route nor a renderer in the client bundle.

### Scene packs

| Pack | Grammar | Default textures |
| --- | --- | --- |
| `survey` | bone-white plates, graphite grid, hazard-orange markers, cold-cyan telemetry, plotter traces | scan, plot, beam |
| `orbital` | deep ground, orbital rings, constellations, reticles | orbit, breathe, twinkle |
| `spectral` | theme-resolved ground and luminous-gradient roles (no literal palette) | flow, breathe |
| `terminal` | monospace, pixel structures, diagnostic displays | stagger, pulse, scan |

A pack never introduces a colour that fails the chassis contrast floors for the active theme; the
pack supplies geometry and motion defaults, the theme supplies ink. In particular, `spectral`
gradient roles resolve through the active theme tokens; a pack cannot embed a literal palette.
Shipped geometry is `packages/svg/src/packs.ts`: corner, grid pitch, and marker. The survey plate
stays the existing corner-18 frame and does not paint its grid, so survey SVG stays byte-stable.
Orbital, spectral, and terminal change that corner and paint a dimmed grid plus a stronger marker in
the theme's chrome ink so readings stay legible; Reactor is the first built-in accepting all four
packs.

This is implemented frame geometry (#156), covered by `packages/svg/tests/packs.test.mjs`.
It does not mean built-in scenes support every pack: their registry metadata currently permits
only `survey`. Broader scene/pack adoption remains open under #111.

## 8. Cross-project projections

**Lens C0 reader and first Signature qualified; C1 adoption remains disabled.** The reader pins the published Developer Lens contract and unchanged synthetic fixture, including coverage semantics, privacy and canonical hash. The registered `signature` consumes that complete context through the static source; its [C0 qualification](./SIGNATURE_EVIDENCE.md) records the bounded source, browser and bundled delivery scope. Static and hosted adapters reject C1 under the operative Q-9 No policy recorded in #170. No finding scene is registered. The finding projection remains a target seam; the pinned method-trial bridge is the current research input.

Ownership follows the two sibling repositories' own boundaries, not this repository's convenience:

| Seam | Producer (canonical schema) | Exporter | Consumer | Delivery |
| --- | --- | --- | --- | --- |
| `PublicLensProjection.v1` | Developer Lens (`research-contracts/lens-projection/v1/`) | Developer Lens `export-profile` through its export sink | CommitAtlas static generator via a tracked, contained, size-capped file; hosted/Studio via the vendored C0 showcase fixture only | Owner runs the export locally, reviews it, commits it to the profile repository |
| `ResearchFindingProjection.v1` | Developer Lens (product owns presentation contracts) | Developer Lens Lab `dllab export finding <run-id>` | CommitAtlas vendors pinned C0 fixtures under `research-contracts/research-finding/v1/` and validates them at build/test time | Same path as the existing `DeveloperLensMethodTrialSummary.v1` bridge, which it generalizes |

Freshness is a first-class part of the lens seam: a projection carries `generatedAt`; older than
`lens.maxAgeDays` (default 45) gives signature scenes a `STALE PROJECTION` strip and the age in
the description; older than twice that renders their explicit unavailable composition before
model construction. Evidence Coverage instead retains neutral historical score/state/warning
rows labelled STALE or EXPIRED, so it can explain why a projection is no longer current. Its
independent GitHub readings and the GitHub-only cards retain their own validity.
Findings are the opposite kind of artifact — immutable pinned evidence that prints its
`generatedAt` and producer commit and never ages; it is replaced only by vendoring a new one.

Field shapes, bounds, denied content, fixtures, tests, and the required merge order are in
[PROJECTION_CONTRACTS.md](./PROJECTION_CONTRACTS.md).

## 9. Delivery

**Source status:** the CLI and Node 24 Action generate registered scenes through
`packages/static/src/generate.ts` and `render.ts`, validate each scene's pack/profile support,
and report per-theme artifacts and manifests; the Action exposes ordinary paths through `scenes`.
Opt-in `reducedMotion` adds same-snapshot `scene-<id>.still.svg` companions and the separate
`scene-stills` output, preserving the original aggregate. Hosted
delivery currently allows only Evidence Coverage, Activity Terrain, Chronograph and Lifecycle
Map. The target model below does not establish profile adoption or hosted Lens support (#111).
Signature joins the shared static/Action source with its complete C0 projection requirement;
its rebuilt Action delivery is exercised with fresh, stale, expired and dry-run fixtures. Gallery marks it Derived
with a separate Stale state when historical, and does not invent a hosted Studio selection.

| Model | Use | Constraint |
| --- | --- | --- |
| Hosted endpoint (`/api/v1/scenes/<id>.svg`) | public adoption, previews, Studio | GitHub-only scenes and `demo=true` lens scenes; Camo caching; anonymous rate limits; CSP toggle for animated profiles |
| Committed asset (`assets/commitatlas/scene-<id>.svg`) | the owner's canonical profile and any consumer wanting reproducibility | manifest v1 stays additive; the profile workflow's expected-artifact list is a consumer contract and changes with a consumer PR |
| Hybrid | recommended | hosted for others and previews, committed for the owner, `<picture>` pairs for static output, a single `<img>` for an animated hero until Phase 0 says `<picture>` is safe |

Camo notes from GitHub's documentation: return a correct `image/svg+xml` content type and consider
`Cache-Control: no-cache` when a recently changed hosted image does not refresh. The stale strip
and its description must survive every scene and motion profile.

## 10. Studio motion lab and verification harness

**Source status:** Studio has hosted-scene selection, replay/still views, decoded-image approval
and renderer counters (`app/studio/studio-scene-preview*`, `lib/scene-metadata.ts`). #141 remains
open for remaining acceptance, including README round-trip qualification. `/gallery` groups
synthetic registered outputs and the existing finding tile. The complete scene playback harness
described below remains programme work under #111; the retained #113 probe matrix is incomplete.
These target lists are not claims that every control or browser/embedding combination ships.

The Gallery/Studio appearance change merged in [#448](https://github.com/Chris0Jeky/CommitAtlas/pull/448)
at `c72c3b2`. Its [quality gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40400659828)
passes 2030 tests, and its [browser receipt](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40400659546)
covers six Gallery layouts, 14 Studio scenarios, 48 control checks and 16 keyboard cases.
Signature is outside that receipt and has its own
[direct-browser evidence scope](./evidence/appearance-2026-10-26/README.md).

**Studio (a person's tool):** motion profile and pack selectors; replay (re-mount the preview);
pause/resume when the selected preview backend and embedding surface support it;
reduced-motion preview (renders the `none` twin); frame-zero view; byte size, animated-element and
looping-group counts read from the rendered SVG; a `<picture>`/single-`<img>` Markdown choice with
the reduced-motion source when supported; dark/light embedding preview; mobile width.

**CI (a machine's proof):** a Playwright harness (Chromium, Firefox, WebKit; two workers on this
Windows machine) that loads each scene through an `<img>` on a fixture page, captures at
≈500ms, 5s, 10s and under `prefers-reduced-motion: reduce`, and asserts (a) frames differ when
motion is on — animation actually occurs, (b) the reduced-motion capture equals the `none` render
— information survives without motion. For CSS, the reduced-motion capture exercises the
`prefers-reduced-motion` override. SMIL cannot read a media query, so the SMIL branch must load
the `none` twin through the `<picture>` selection (or an equivalent backend-specific fixture
branch) before making the same equality assertion; a directly loaded SMIL image is not expected
to honor the preference. The embedded SVG's clock starts when the image loads and cannot be
paused from outside, so a visual "t = 0" capture is not a reliable assertion; the frame-zero
guarantee is proven structurally instead (§6 test 2: the `none` render equals the animated render
with animation nodes removed), and the harness's earliest capture is only evidence that nothing
hides content, never a pass/fail gate. It runs nightly and on PRs labelled `motion` or `scene`,
not inside `npm run check`, so the proving gate stays fast.

## 11. Security and truth invariants added by this programme

- `identity` text: `name ≤ 40`, `tagline ≤ 80`, `focus ≤ 3 × 24`; static config only; XML-escaped
  at the renderer; a hosted request carrying identity text is rejected in v1.
- Projections: tracked file, contained path, ≤ 256 KiB, strict schema with unknown fields
  rejected, closed enums for every code, bounded prose, no URLs except allowlisted literal hosts
  in provenance, `generatedAt` mandatory, sums validated, freshness enforced. Never fetched.
- Pack, motion, backend are closed enums. No CSS, keyframe, colour, or path is ever accepted from
  a user.
- Budgets fail closed at render time and in tests.
- Chassis rules hold in every scene: `unavailable` is unlit and steady; only `pending` pulses; the
  two nothing-observed states carry no colour of their own.
- Hosted last-good keys include pack, motion, and scene id so variants cannot cross-serve.

## 12. The owner's profile at the end of the programme

Five flagship compositions replace "every card on the page"; the written project sections stay.
The phase in which each becomes available is stated so the profile consumer never expects an
artifact before it exists:

1. **Identity Beacon** (P1) — name, tagline, three current systems, survey beam, `ambient`.
2. **Developer Atlas** (P1) — the existing Atlas under `ambient` (density scan, beam, breathe).
3. **Project Constellation + Lifecycle Map** (P2; the lifecycle map alone is P1) — the ecosystem story.
4. **Developer Signature + Craft Ring** (P2) — the derived pair, labelled as derived.
5. **Research Instrument** (P3) — one Lab-backed finding: `BASELINE RETAINED · C0 · reproducible`.

Evidence Coverage sits under the Atlas as the honesty strip. Everything else stays available in the
Studio and in the "More public signals" disclosure.

Adoption is a consumer change each time: extend `.commitatlas.json`, extend the workflow's expected
artifact list, and commit the reviewed lens projection under `.commitatlas/` in the profile
repository. The Action never commits.

## 13. Phases, definitions of done, issue map

| Phase | Milestone | Done when |
| --- | --- | --- |
| P0 · Ground truth | [P0](https://github.com/Chris0Jeky/CommitAtlas/milestone/1) | `docs/MOTION_COMPATIBILITY.md` records the measured matrix and reconciles the PR #77 probe; budgets are measured; the §14 decisions are recorded as taken or declined |
| P1 · Alive | [P1](https://github.com/Chris0Jeky/CommitAtlas/milestone/2) | `ambient` ships on the hosted Atlas and on the profile; the scene engine, primitives, and at least Identity Beacon, Evidence Coverage, and Activity Terrain render from static config; the capture harness proves motion in three engines |
| P2 · Lens projections | [P2](https://github.com/Chris0Jeky/CommitAtlas/milestone/3) | `PublicLensProjection.v1` is produced and validated, the C0 Constellation/Signature path is qualified, and the Q-9 disposition is recorded; real-profile adoption requires a separately authorized Yes, as specified in #170 |
| P3 · Scenes, findings, packs | [P3](https://github.com/Chris0Jeky/CommitAtlas/milestone/4) | `ResearchFindingProjection.v1` replaces the pinned method-trial bridge; the four packs and the aesthetic scene family exist; a gallery shows them; gated extras have a recorded decision |

The complete dependency-ordered issue list is maintained in the tracking issue #111 (the issues
are the source of truth for scope; this document is the source of truth for intent).

Current source does not establish any phase's full definition of done. P0 still has #113/#114
evidence gates. P1 has the compiler, engine and initial scenes, but existing-card ambient adoption
(#126 and remaining card work under #111) and browser/profile acceptance remain open. P2 has the
C0 reader (#145), coverage display (#151) and first Signature (#147), including bundled delivery
and direct-browser verification. Further signature scenes remain open, and owner C1
publication is disabled by the operative Q-9 No policy recorded in #170. P3 has Nebula, frame-pack geometry and the synthetic
gallery; the finding projection reader and remaining scenes are open under #111.

## 14. Decisions and open questions

Decisions taken in this document (reversible unless stated):

| Id | Decision | Reason | Reversible by |
| --- | --- | --- | --- |
| D-01 | Measure animated-SVG behaviour on github.com before building on either belief | The repository's record and public evidence disagree | n/a — it is a measurement |
| D-02 | Motion compiler with `css` and `smil` backends behind one primitive API | Backend becomes a per-target selection instead of a rewrite | delete one backend after the matrix is stable |
| D-03 | Profiles `none \| subtle \| ambient \| cinematic`; hosted takes the first three | `cinematic` byte cost is unmeasured | one enum change plus route tests |
| D-04 | Scene engine lives in `packages/svg` | Law 8: no package until a second consumer exists | extract later |
| D-05 | Scene pack ids `orbital`, `survey`, `spectral`, `terminal`; default `survey` | Avoids colliding with the `Observatory` web theme | rename before any pack ships |
| D-06 | Hosted scenes under `/api/v1/scenes/<id>.svg`, additive within v1 | Nothing existing breaks | move to v2 if a breaking change appears |
| D-07 | Lens projection is an owner-run, acknowledged Developer Lens export, committed by the owner as a tracked file in the owner's profile repository; the Action only reads it | Developer Lens's sink contract and roadmap | the *mechanism* follows from the producer's boundary; the *publication* is irreversible (git history) and is therefore not decided here — Q-9 |
| D-08 | Findings are vendored C0 fixtures referenced by id in config (`findings: ["wbc1"]`) | Same path as the existing bridge; no path input to validate in v1 | add a `path` form later |
| D-09 | GIF export deferred and gated on Phase 0 | No rasterizer today; may be unnecessary | reopen if the matrix shows SVG motion is unreliable |
| D-10 | Capture harness is Playwright, nightly + labelled PRs, outside `npm run check` | Keeps the proving gate fast | fold into `check` when it is fast enough |
| D-11 | `identity` text is static-config only | A query string is an injection and caching surface | allow bounded hosted text after the sanitizer is tested |
| D-12 | Existing `DeveloperLensMethodTrialSummary.v1` bridge stays until the finding projection is vendored, then is retired in the same PR | No double-rendering window | keep both if a consumer needs it |
| D-13 | CommitAtlas pins one exact published schema (producer commit + fixture hash) per seam and re-pins deliberately; an additive change the producer makes under the same version is rejected until re-pinned | CommitAtlas's reader is strict; the Lab's CONTRACTS.md allows additive changes within a major, and that is the producer's policy to keep | re-pin |
| D-14 | One C-axis only: `classification`/`dataClass` is the sibling repositories' data class (C0 invented, C1 aggregated); there is no separate "evidence grade", and C2 (local identifiers and provenance) can never appear in an exported artifact | Both siblings define exactly one C-axis and mark C2 local-only; an invented second axis would let an agent print "C2" on a public profile | none — it matches the producers' policy |
| D-15 | `github-readme` `ambient` and `cinematic` motion runs for a bounded default 45-second interval, then rests at frame zero; web and Studio keep indefinite loops with replay and, where supported, pause/resume controls | A README `<img>` has no pause/stop control, and a reduced-motion twin serves only readers whose system preference requests it | change the target timing policy after measuring README behavior |

Open questions for the owner (each has a `needs-decision` issue):

| Id | Question | Default if unanswered |
| --- | --- | --- |
| Q-1 | Add Playwright as a dev dependency for the capture harness? | Yes, pinned, nightly only |
| Q-2 | Fetch bounded release history (up to 10 per project) for Release Train, at the extra REST cost? | Yes, 10, with `unavailable` semantics identical to `releaseState` |
| Q-3 | Should `cinematic` ever be hosted? | No until budgets are measured |
| Q-4 | Accept a GIF rasterizer dependency if Phase 0 shows SVG motion is unreliable? | Decide after Phase 0; static SVG twin is the fallback meanwhile |
| Q-5 | Fetch branch/merge evidence for Branch River (branches list + merged PR counts)? | No; the scene stays parked |
| Q-6 | Raise the static project cap above six for the lifecycle map and constellation? | Constellation reads the projection (up to 12); the config cap stays six |
| Q-7 | Fetch per-project weekly commit series (GitHub `stats/commit_activity`, public, cold responses return 202) for the spectrogram? | No; the scene stays parked |
| Q-8 | Fetch the latest run's jobs for each declared workflow (`actions/runs/{id}/jobs`) for pipeline telemetry? | No; the scene stays parked and its fallback is the single observed state |
| Q-9 | Publish an owner-reviewed, redacted C1 Developer Lens projection as a tracked file in the public profile repository? (Irreversible once pushed; aliases are not anonymity.) | No; lens scenes render only from the C0 showcase fixture, and the profile shows none of them |

**Q-9 disposition:** its operative policy is **No**, as reconciled in [#170 comment 6132999075](https://github.com/Chris0Jeky/CommitAtlas/issues/170#issuecomment-6132999075). The open issue is a policy record, not an unanswered invitation to publish C1. The C0 reader can satisfy #145 while #153 remains blocked. A future policy change requires separate owner instructions and a reviewed adapter change; current code rejects C1 publication.

## 15. Agent operating notes

- Work strictly in milestone order; inside a milestone, in the dependency order the tracking issue
  lists. One issue per PR, one PR per issue. Use `small-safe-slice`.
- Proving checks for a scene PR: `npm run typecheck && npm run lint`, `npm run test:svg`, the
  scene's contract tests, and `npm test` when the hosted surface changed. A PR that adds a static
  artifact also runs `npm run test:static` and `npm run test:action` and says which consumer change
  the profile needs.
- Never claim motion works from a screenshot; cite the capture harness or the Phase 0 matrix.
- Update the row of this document's catalogue and DESIGN_CHASSIS's M-series when a scene or a
  motion primitive ships; update PROJECT_STATE only with verified facts.
- Cross-repo work follows the `cross-repo-contract` skill: producer first, consumer second,
  synthetic fixtures only, both ends executed before either claims compatibility.
