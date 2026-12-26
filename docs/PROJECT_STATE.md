# CommitAtlas project state

Release/profile receipt last verified: 2026-12-17 (profile main `0e62a1b`; nightly refresh `49931669628` passed; pinned Chromium and Firefox profile evidence passed on reviewed source `db627c9`)

This is the authoritative checkpoint for the public demonstration. Git, hosted CI, Cloudflare
deployment state, and the live profile outrank this file after any ref or deployment moves.

## Project stories — 2026-12-22

`/story` and `/story/<owner>/<name>` play a repository's Git history as an island: summit = first commit,
shore = last day recorded, contour = a step of time, direction = a place in the file tree, silence = a
cliff. Any public repository opens by name: the visitor's own browser reads it from GitHub's public API in at most
48 questions, keeps it on the device, and says when a history was only partly read (`docs/STORY_RECORDING.md`, "Any public
repository"). A very large one (torvalds/linux) is counted to the present and its files are compared as far as GitHub hands over its file list whole. The islands a
reader raised lie together in one sea on `/story`, drawn on the device. An island's link carries an outline from which the Worker draws the preview picture. Ten recordings of public repositories (git, cpython, react, curl, redis, d3, jquery, excalidraw, kilo and this
one, all as of 2026-12-22) are tracked in `lib/story/recordings/`, made from full clones by `commitatlas
record`; the pages that play them call no API. A recording holds no author, committer or email. Moments are `observed`, `derived` or
`declared`, and each one from Git opens its source.

Charts and pictures are static files in `public/islands/`, so the Worker renders none of them. The `-grow` charts raise the
island from the first commit to the shore, twice in 44 seconds, and rest as the still chart; a reader who prefers less
motion sees only that.
The top of `/story` lays every story in one sea (`renderStoryArchipelago`, at most 12 projects): a colour is one date on
every island, breadth is the logarithm of the commits, and a place in the sea means nothing. "Raise your own" does the
same for the histories opened on one visit.
`npm run story:charts` redraws the charts (`test:story` fails when a tracked chart is not what its
recording draws); `scripts/story-pictures.mjs` retakes the pictures and needs a browser with WebGL.
`/story/<owner>/<name>?at=<moment id>` opens a story at one moment, and "Share this moment" hands on that link. A preview
of it shows the island as it stood that day (`public/islands/<owner>--<name>/<id>.jpg`). The other pages' previews are
`public/share/*.jpg`, from the same script (`--only pages`).
"Make a film" records the story in the reader's browser with `MediaRecorder`, about 33 seconds, 1080 x 1350 or 1920 x
1080, 7 to 9 MB; nothing is uploaded. `lib/story/film.ts` holds its pace and its choice of at most seven moments.
Without WebGL the page shows the chart in place of the scene. "Raise your own" reads one `git log` file in
the browser and sends nothing; a `commitatlas-story` export can then add the owner's words. The recorder is
in the source CLI only: no Action output and no npm release. Rules: `docs/STORY_RECORDING.md`.

The Studio's first screen now shows a card beside its controls at once, on a phone too (#493).

## Scene compositions — 2026-12-24

Issue #165, static part: the additive `compositions` config lays registered scenes into one
`scene-<id>.svg` on a named grid (`pair`, `hero-pair`, `quad`, `stack`, `column`). Each slot is the scene
engine's own output under its own namespace; bytes, animated elements and looping groups are summed against the
scene budget, and an overrun stops generation by name; the most looping groups the scenes can reach is
also checked when the config is read. Unavailable slots keep their place. Checked by
structural tests and, in Chromium, by `tests/signature-scenes-browser.mjs`. The Studio panel
composes the four hosted scenes in the browser with the same layout code, tested byte for byte against the
static renderer, and offers the config and Markdown only after the image has loaded. No hosted composition
route exists, which #165 leaves out. Lens scenes cannot be previewed there until #152.

## Quiet craft scene — 2026-12-24

Issue #164 adds the static-only `quiet-craft` signature scene (`survey`, `none | ambient`, map budgets):
four maintenance bays with the exact `test`, `docs`, `refactor` and `chore` shares from the validated Lens
`themes`, on one 0 to 1 scale. It is a scene of its own rather than a `craft-ring` option; EXPANSION_PLAN
§7 records why. A theme that was not supplied prints `EMPTY`, never 0. Ambient moves only the bay light
(M20). Expired or absent input, or none of the four themes, renders `QUIET CRAFT UNAVAILABLE`. Checked by
the structural tests and, for text layout and playback in Chromium, `tests/signature-scenes-browser.mjs`.
GitHub and Camo playback were not observed.

## Narrative card — 2026-12-24

Issue #150 adds the static-only `narrative` signature scene (`survey`, `none | ambient`, instrument
budgets). It prints the projection's one to three `lens.narratives` in supplied order, each with its
title, body, limitation and derived label; a statement that lacks its limitation makes the card
unavailable instead of printing half a finding. The longest admitted Latin text prints whole at 480 and
860px, never below 9.5px. Text in wider scripts can end in `…` in the compact layout; the card then prints
a note, and `<desc>` carries every word. The layout is chosen on the still image, so motion never changes
it, and rows never split a combining mark or a joined emoji. Ambient plots only the title underlines (M19). Zero statements,
expired and absent input render `NARRATIVE UNAVAILABLE`. Checked by the structural tests
and, for text layout and playback in Chromium, `tests/signature-scenes-browser.mjs`; GitHub and Camo were
not observed. `packages/svg/src/scene-text.ts` holds the wrapped-text helpers.

## Repository story export — 2026-12-20

The static generator's optional `story` config emits `story.json` (`commitatlas-story` v1) and a
script-free `story.html` viewer for one configured project, through the same render → validate →
manifest → owned-cleanup path as every other artifact. Input is a tracked, bounded
`commitatlas-story-history` v1 file; each event is labelled `declared` (owner text) or `observed`
(latest published release and latest push from the snapshot). The project block is the exact
catalog v2 entry. The viewer's CSP is `default-src 'none'; style-src 'unsafe-inline'`, and the
writer rejects HTML with scripts, frames, subresource attributes or style URLs. A golden fixture test
pins both files. No Action output, hosted route or Studio surface exists yet. See
`docs/STORY_EXPORT.md`.

## Delivery loop scene — 2026-12-17

Issue #149 adds the static-only `delivery-loop` signature scene (`survey`, `none | ambient`, map
budgets). It renders the validated Lens `delivery` block as a five-station racetrack in
proposal → review → revision → merge → release order. Only the merge socket is lit, from
`lens.delivery.mergedSamples`, which must equal `lens.summary.mergedPullRequests`; proposal, review,
revision, and release stay hollow dashed sockets labelled `UNOBSERVED`, and the panel prints
`No per-stage or release evidence is inferred.` Observed readings print exactly: merged sample, open
at range end, and median merge hours (an explicit null stays `NOT MEASURED`, never `0 h`). Censoring
text is `open work excluded` when `openAtRangeEnd > 0` and `no open work at range end` otherwise, and
the model rejects a censoring flag that disagrees. The frame stamp prints
`DERIVED SIGNATURE · delivery loop · coverage NN% · <privacyNote>`, and the footer carries
`sceneLensDescription` (coverage counts, warnings, privacy and projection age). Ambient runs three
decorative text-free flow particles around the track (SMIL `animateMotion`, 9s, staggered 2.8s,
`fill="remove"`, README loops bounded at or below 45s) inside one `delivery-flow` group (M18);
station sockets, readings and labels stay fixed. Stale projections keep the engine strip and stay
still; expired or absent input renders the explicit unlit `DELIVERY LOOP UNAVAILABLE` composition.
Static paired artifacts, scene still companions, Gallery derived state and the rebuilt Action bundle
carry the registry entry.

## Craft ring scene — 2026-12-17

Issue #148 adds the static-only `craft-ring` signature scene (`survey`, `none | ambient`, map
budgets). It renders the validated Lens `themes` as a nine-segment mechanical iris in fixed registry
order (building/feat, repairing/fix, explaining/docs, proving/test, refining/refactor,
maintaining/chore, optimising/perf, reverting/revert, explicit other). Supplied shares size wedges
over the circle after thin reserved empty slots; missing roles keep a dashed slot and print `EMPTY`
in the legend, never omitted. Every exact supplied share prints beside its role and key. One ink
with nine distinct hatch patterns plus labels keeps identity readable without hue, and all paint
comes from the active theme roles with no colour literals. The frame stamp prints
`DERIVED SIGNATURE · share of classified commits · coverage NN% · <privacyNote>`, and the footer
carries `sceneLensDescription` (coverage counts, warnings, privacy and projection age). Ambient
rotates only a decorative text-free glint arc around the outer ring (14s) and breathes the
decorative text-free calibration iris (M4, 4.5s) (M17). Stale projections keep the engine strip and
stay still; expired or absent projections render the explicit unlit `CRAFT RING UNAVAILABLE`
composition. Static paired artifacts, scene still companions, Gallery derived state and the rebuilt
Action bundle carry the registry entry.

## Constellation lens scene — 2026-12-17

Issue #146 adds the static-only `constellation` signature scene (`survey`, `none | ambient`, map
budgets). It renders up to twelve lens repositories as numbered orbital bodies sized by a selectable
`SceneInputs.lensBasis` (`attention`, `flow`, or `continuity`; default `attention`), with exact
values, bounded labels, language colours from the active theme, alias dashes, and momentum
satellites. Every reading sits in a printed ledger; the frame carries
`DERIVED SIGNATURE · attention ≠ impact` and the full coverage, privacy, warnings and age context.
Stale projections keep the engine strip and stay still; expired or absent projections render the
explicit unlit `CONSTELLATION UNAVAILABLE` composition (expired prints `PROJECTION EXPIRED · N days`).
Ambient rotates only a decorative text-free orbital ring (120s per turn) and sweeps a decorative beam
across the selected body (M16); rotate/orbit durations now admit up to 120s while other primitives
remain capped at 20s. Static paired artifacts, scene still companions and the rebuilt Action bundle
carry the same registry entry.

## Studio motion target — 2026-12-17

Hosted card and scene routes accept the closed trailing `target=studio` query. Renderer
`RenderOptions.motionTarget` and `RenderContext.motionTarget` select the timing target; Studio
preview and still-twin URLs append the parameter, receiving the CSS backend with indefinite loops
and a reduced-motion override. Default README requests and copied Studio Markdown omit the
parameter and retain bounded 45-second loops. Non-default card output carries `data-motion-target`
so measurement and Studio receipts reconstruct the exact compiler plan while default README bytes
stay unchanged. The fixed-data calendar has no project reticle and its contribution cells carry
readings, so ambient compass rotation substitutes for reticle breathe/data-cell brightening. This
advances #126; browser transport remains #113/#180.

## Profile scene adoption and browser acceptance — 2026-12-17

[Profile #23](https://github.com/Chris0Jeky/Chris0Jeky/pull/23) merged as
`7eb8a0251e7ca5cc21961b284f3755a0de264a84` after all 166 consumer tests, complete paired preview
validation and independent review. It replaces the external header with Identity Beacon, places
Evidence Coverage under the Atlas, and adds Activity Terrain to the generated-signals details.
The existing written profile remains. Dark/light pictures select explicit still companions for
reduced motion, and every owned SVG URL includes its manifest-derived fingerprint. The complete
47-file preview was committed before merge, so a failed first refresh could not leave missing
image sources.

The pinned profile commit is `8514e608468d7062c4769cd7b961da62a400c904` (it was `0e62a1b` until
2026-12-23). Its automatic [Refresh 51061232473](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/51061232473)
passed on 2026-12-22 and holds the paired `2026-12-22T12:47:32.471Z` snapshot for the `2025-03-13` to
`2026-12-22` window. Between the two commits lie generated refreshes and one merged edit of the
flagship notes (profile #24). The profile refreshes by itself, so the pin has to move again whenever
the browser evidence is next needed.
The Atlas grid remains the latest 365 cells while observed history stays longer; the current streak
was open at 644+ days on 2026-12-16, and Activity Terrain prints its open-window boundary footer. The manifest
lists all 22 artifacts per theme. The existing fail-before-commit refresh ordering and
last-good-snapshot preservation remain in place and have consumer regression coverage.

[Producer #454](https://github.com/Chris0Jeky/CommitAtlas/pull/454), merged as `2177748`, retains
validated public issue/PR counts while visibly disclosing a partial project board; no matched counts
are distinguished explicitly. CI/release health is not inferred from those counts. All source,
timestamp, age/skew and count guards remain.

The read-only `profile-adoption-browser-evidence.yml` workflow qualifies the actual logged-out
profile in pinned Chromium 143.0.7499.4 and Firefox 144.0.2. Its checked-in target binds the exact
published profile commit and successful refresh named above, and checks selected URL/body hashes,
semantic readings, responsive geometry, stable DOM identity, measured ambient movement and exact still frames. The receipt
below is from the pin before this one (`0e62a1b`, refresh `49931669628`). On reviewed source
`db627c9393f8854d79002de9da3814e761d99972`, [Profile evidence 49961367124](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/49961367124)
passed both browsers with 16 accepted rows, 48 timed frames and 32 adjacent-frame comparisons; every
ambient row moves, every reduced-motion row is pixel-identical, and maximum screenshot lateness was
106.9 ms (Chromium) and 157 ms (Firefox), under the unchanged 1,000 ms bound. Every selected final
SVG body matched the manifest pinned then, through GitHub raw redirect to `raw.githubusercontent.com`.
Artifacts: [Chromium 17074756658](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/49961367124/artifacts/17074756658),
[Firefox 17074780428](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/49961367124/artifacts/17074780428).
The same source passed [Quality gate 49961367146](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/49961367146)
and 15 focused provenance/guard tests. The read-only workflow token is attached only to the
`api.github.com` origin; raw and non-GitHub requests stay anonymous. This receipt covers dark
desktop profile adoption; #113/#180 transport matrix, mobile/light playback, continuous 45-second
playback and Lens/C1 publication remain outside this scope.

## Static scene still companions — 2026-10-29

[Producer #453](https://github.com/Chris0Jeky/CommitAtlas/pull/453), merged as `1f08d12`, extends
opt-in `reducedMotion` to every selected registered scene in each theme.
`scene-<id>.still.svg` shares the ordinary scene's snapshot and validated presentation inputs with
`motion: "none"`; the dot separates companions from legal IDs ending in `-still`. The Action keeps
`scenes` unchanged and exposes a separate `scene-stills` aggregate plus four explicit Atlas/Activity
still outputs. Both enabled and disabled output contracts are exercised against the rebuilt Action,
including planned paths during dry-run. All nine built-ins registered at that time matched their exact none controls across
themes, layouts and supported profiles. Ownership checks preserve foreign or changed companions,
and a scene without none support fails before publication.

The inactive publication-v2 planner and codec also recognize the strict companion namespace.
Their 160-operation / 256 KiB journal bounds cover a complete 149-operation scene-and-still turnover
in four themes; the per-generation inventory bound stays 96. Production remains on the v1 writer.
The [static delivery contract](./STATIC_GENERATOR_PLAN.md#registered-scene-delivery) records the
filename, Action output and consumer-allowlist changes. This source checkpoint advances the
producer prerequisite for #144; profile scene adoption and browser qualification remain separate.
C1 publication stays disabled under Q-9 No. The uninterrupted [exact-head gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40811434261)
passes 2,118 tests and both zero-finding audits; [main CI](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40811789100)
and [Deploy 40812215014](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40812215014) also pass,
including 21/21 checks against expected build `1f08d12`.

## Profile calendar, density and refresh work — 2026-10-29

The profile freeze was traced to its committed-asset workflow: it still pinned producer
`5cb95cd` and seven scheduled runs failed after the successful Sunday snapshot of 25 October.
[Profile #21](https://github.com/Chris0Jeky/Chris0Jeky/pull/21) now pins merged producer `2c2a1af`,
adopts its bounded public-calendar retry and static 30-second deadline, and removes the public
PushEvent gate. The automatic [refresh 40809039152](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/40809039152)
passed generation, complete paired validation and publication. Commit `08de8a2` carries the
`2026-10-29T02:54:02.646Z` snapshot: 730 observed days, a 365-day grid and a 596-day current/longest
streak. Failed generation continues to preserve the last committed assets. The new failure
regression checks the executed Action bundle and its classified, sanitized diagnostics.

Live profile inspection separately found the old Sunday SVG still displayed behind its unchanged
image URL; a content-versioned URL immediately displayed the new snapshot. The follow-up
[profile #22](https://github.com/Chris0Jeky/Chris0Jeky/pull/22) versions owned URLs from manifest
hashes and checks README reproducibility. That observation establishes a stale image cache key,
not a cache TTL or a completed GitHub/Camo transport qualification.

Atlas and Activity separate the latest 365-day display window from full observed history.
The display includes its actual end date and annual readings; the header and streaks retain the
longer history. Copper, gold and violet tiers use absolute daily thresholds, increasing contrast
and distinct shapes. Six deterministic original vector glyphs distinguish days above 1,500.
Atlas compiles three bounded ambient decorative groups and Activity two, using SMIL by default;
Studio previews and their still twins request `target=studio` for CSS indefinite loops while copied
README embeds omit it and stay bounded to 45 seconds. A two-column calendar steps its scan marker
down the single gutter rail, and compass ornament rotation replaces reticle breathe/data-cell
brightening because the fixed-data calendar has no project reticle and its cells carry readings.
`none`, stale, unavailable and zero-activity outputs remain still. Opt-in `reducedMotion` static
companions share each snapshot and its integrity manifest. The [density guide](./CONTRIBUTION_DENSITY.md)
records the design and the direct-image browser harness's scope.

Independent source review found and resolved a cropped-calendar partial-total error, verified
80 exact still-geometry comparisons and 72 rejected motion mutations, and found no remaining
blocking issue. [#452](https://github.com/Chris0Jeky/CommitAtlas/pull/452) merged as `2c2a1af` after
the complete 2,090-test gate and exact-head [CI 40807674405](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40807674405).
The [density browser run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40807674398) at
`b9099fb` passes 64 measured layouts and 24 playback/control rows in pinned Chromium 143.0.7499.4.
All 72 pixel comparisons and 160 PNG/SVG hashes were independently recomputed; eight ambient rows
move and return exactly to their still controls, and all reduced-motion frames match the still
control. The [canonical receipt](./evidence/profile-density-2026-10-29/README.md) records provenance
and limits. The merged [main CI](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40808392149)
passes; [Deploy 40808696362](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40808696362)
then passes all 21 deployed-origin checks with expected build `2c2a1af`.
This work advances #126, #127 and #144; it does not complete their broader acceptance criteria or
the #113/#180 transport matrix.

[Dependency repair #451](https://github.com/Chris0Jeky/CommitAtlas/pull/451) merged as `6ef6666`,
closing #447. Its complete local gate passed 2,058 tests and
[PR CI 40806311483](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40806311483) passed.
Both full-toolchain and production audits report zero findings at the recorded observation.
The [audit evidence](./evidence/dependency-audit-2026-10-29/README.md) preserves before/after reports,
paths and digests. CI now also checks the full installed toolchain for high-severity advisories
and explicitly checks out the immutable PR head; successful main pushes remain the deployment gate.

## Appearance integration and Developer Signature — 2026-10-26

**Gallery and Studio appearance.** [#448](https://github.com/Chris0Jeky/CommitAtlas/pull/448)
merged as `c72c3b2`. Its [quality gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40400659828)
passes 2030 tests. The separate [browser run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40400659546)
passes six Gallery layouts, 14 Studio scenarios, 48 control checks and 16 keyboard cases. These
receipts qualify that appearance change; they do not establish Signature playback, a completed
GitHub/Camo matrix or profile adoption. The merged build then passed all 21 deployed-origin checks
in [Deploy 40401782765](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40401782765).
Live inspection confirmed the redesigned Gallery and Replay retaining focus through image decode.

**Developer Signature (#147).** [#449](https://github.com/Chris0Jeky/CommitAtlas/pull/449) merged
as `d4c9075`, completing the bounded C0 scene acceptance. The first `signature` family scene
consumes the complete validated synthetic C0 Lens projection, with a six-axis
radar, exact readings, producer archetype, top-two dimensions, and complete derived coverage,
warnings, privacy and freshness. Both widths and all themes support `survey` with `none | ambient`.
Historical projections stay still; expired inputs become unavailable before model construction.
Gallery evidence stays Derived while freshness is separately Ready, Stale or Unavailable.
The [scene guide](./SIGNATURE_SCENE.md) records the layout, interpretation and capture contract.
The initial feature tree `13492df` passed typecheck, lint, 685 SVG tests, 361 static tests, 107 chassis tests,
100 built-product tests and 23 discovery tests. The range-spacing follow-up `1dd7339` clears measured
emoji ink boxes and passes all 686 SVG tests, typecheck and lint. Static paired artifacts carry
verified bytes and SHA-256 manifests. The rebuilt Action is independently exercised for fresh
ambient, stale, expired and dry-run paired outputs. Its 950189-byte bundle has SHA-256
`0531a45effe483dfe656760015ed688503465448b2b53ab1714473c741e6b889`.
The final [quality gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40403676106) passes
2,058 tests, the clean Action rebuild comparison and a zero-vulnerability production audit.
The clean native-head [Signature browser run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40403676250)
passes 312 measured layouts and 14 CSS/SMIL playback/control rows, including exact equality with
the still control at the final observation requested for 46s. Its report binds 22 source and 37
built-module hashes; all 50 pixel comparisons and 108 PNG/SVG/WebM hashes were independently
checked. The [canonical receipt](./SIGNATURE_EVIDENCE.md) preserves actual font selections, times,
archive identities and scope. The earlier [visual references](./evidence/appearance-2026-10-26/README.md)
retain their own development provenance.
No hosted Signature route or Studio selection is enabled. C1/profile
publication remains disabled under #170 / Q-9 No.

**Appearance follow-up.** The clean native-head
[appearance run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40403676093) passes six
Gallery layouts with 18 tiles and 14 Studio scenarios. All 48 preview controls are reached by Tab;
16 keyboard cases retain focus through loading and completion. Twelve group measurements confirm
20px from preceding controls and 9px from legends to choices at desktop/mobile widths. Gallery
captures wait for finite theme transitions to settle, and historical cards carry a Stale badge.
The [768px Limestone capture](./evidence/appearance-2026-10-26/README.md#current-gallery-after-signature)
is retained with its clean-head provenance and hash.

The merged [main CI](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40404357062) passes.
[Deploy 40404740015](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40404740015/job/121859468441)
then passed all 21 deployed-origin checks at `2026-10-26T21:29:47.5524278Z`, with merge `d4c9075`
declared as the expected build at `https://commit-atlas.commit-atlas.workers.dev`. Subsequent live
inspection found 18 Gallery outputs and a still, derived Signature labelled Stale (54 days at that
observation), retaining the September 1 fixture timestamp. Studio's six configuration groups kept
the 20px/9px spacing, and Enter on Replay retained the original button's focus after image decode.

## Projection reader, browser evidence and publication planning — 2026-10-26

**Chronograph acceptance (#344).** [#441](https://github.com/Chris0Jeky/CommitAtlas/pull/441)
fixes a real Unicode legend overflow while preserving all six independent release markers and
rows. The controlled [browser run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40266669682)
uses clean source, Playwright 1.57.0 and its explicitly selected Chromium 143.0.7499.4. All 576
measured layouts and six CSS/SMIL playback/control rows pass. Ambient output returns exactly to
its still control at 46 seconds; no-motion and stale controls remain pixel-identical. Five source
hashes, 30 PNGs, 26 pixel comparisons and six WebM hashes/container signatures were independently
verified. The tracked [receipt](./CHRONOGRAPH_EVIDENCE.md) preserves actual frame times; the first
capture is not claimed as exact animation frame zero. The final
[quality gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40267106020) passes the merged
tree with a fresh Action bundle. This closes #344, not the separate #113 transport matrix.

**Validated C0 Lens reader (#145).** [#442](https://github.com/Chris0Jeky/CommitAtlas/pull/442)
pins the published producer contract and unchanged synthetic showcase to
`bae3bddf7295b767d57196887bd648ba1cfe2ab3`. Strict schema, privacy, canonical-hash, snapshot-clock
and alias checks precede static/scene consumption. Static input must be tracked, contained, a
regular UTF-8 file and at most 256 KiB; observed symlinks, ancestor changes, foreign Git-index
overrides and literal-pathspec spoofing are rejected. Rechecks are detection, not atomic protection
against hostile swap-and-restore races. The hosted adapter accepts only the vendored fixture with
an explicit synthetic demo snapshot. The fixture retains its September 1 timestamp and ages
normally; it is never refreshed to look current. Fresh/stale/expired boundaries, invalid-input
failures before writes and existing no-Lens configurations are covered by regression tests.
The parser understands C1 semantics, while publishing adapters reject C1: the operative Q-9
answer is **No**, as [recorded by the owner](https://github.com/Chris0Jeky/CommitAtlas/issues/170#issuecomment-6132999075).
The C0 reader does not authorize #153 profile publication or register a signature scene.
The [exact merged-tree gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40267565012)
passes 657 SVG tests, 341 static tests, 368 GitHub source tests and 100 built-product tests,
alongside all other repository gates and the Action rebuild check. #145 is closed.

**Lens coverage display (#151).** The existing Evidence Coverage instrument appends the validated
synthetic projection's derived score, age/state and every supplied registry warning. These rows
remain neutral, text-only and excluded from observed counts and scan targets. Historical scores
say STALE or EXPIRED; independent GitHub observations retain their own validity. No-Lens and legacy
common-context output remain byte-identical, while unavailable roots withhold the Lens section.
The [display contract](./EVIDENCE_COVERAGE_SCENE.md) records the rejection cases, paired static
outputs and local browser geometry scope. All eight warning texts fit within the unchanged
instrument budget and 1000px frame bound. This does not register a signature scene or authorize
real projection publication.

**Publication shadow planner (#256).** [#440](https://github.com/Chris0Jeky/CommitAtlas/pull/440)
adds a test-only planner over explicit ownership and a complete observation set. It plans all
themes before mutation, preserves foreign siblings, emits canonical payloads with manifests last,
and bounds scope and operation bytes. Sixteen planner tests include real v1 manifests, multiple
themes, retirement, retries and dry runs; four deliberate mutations were caught. Its
[full quality gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40265309834) passes.
The planner performs no I/O and is not exported or activated in production. Ownership migration,
the executor/recovery policy and native platform/crash qualification remain under #256; v1 is
still the publishing path.

## Maintenance integration proof — 2026-10-26

**WebKit selector/layout gate (#180).** A read-only [metadata observation](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40264555209)
at `907e38f` observed Playwright 1.57.0 / WebKit 26.0 and byte-identical pinned raw, fixture and
Worker SVGs, with natural `400x133` and rendered `400x133.328125` geometry. It did not reproduce the
September zero-width failure. It did observe GitHub replacing the selected server-rendered image
before the containing React app acquired `loaded`. The bounded harness repair synchronizes target
selection to that marker, retains exact URL/MIME/body and positive bounded geometry checks, and
binds load timing through every frame to the same DOM node. The compact receipt and explicit limits
are in [MOTION_COMPATIBILITY.md](./MOTION_COMPATIBILITY.md). The one authorized [seven-row run](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40265885569)
at reviewed head `662097d` accepted seven discoveries and completed three raw rows: `css-enter`
animates in img/picture, and the reduced picture is static. The first Camo row then failed closed
at 447 ms against the 250 ms sample's unchanged 440 ms completion limit. All completed artifacts
were independently rehashed and their pixel differences recomputed. No Camo or positive-control
recording verdict, seven-row completion, retry, or unfiltered matrix is claimed. #180 and #113
remain open for the complete bounded diagnostic and subsequent matrix.
The merged source follow-up [#443](https://github.com/Chris0Jeky/CommitAtlas/pull/443) separates
screenshot, post-capture check and file-write durations, and retains rejected-row diagnostics
through setup, cleanup and video finalization. The first post-screenshot browser clock remains a
conservative upper bound; the 250 ms target and unrounded 440 ms limit are unchanged. All 44
motion-probe tests pass independently, and the
[exact merged-tree gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40268044755) passes.
No additional hosted capture or revised verdict is claimed.

The integrated follow-ups in [#434](https://github.com/Chris0Jeky/CommitAtlas/pull/434) and
[#435](https://github.com/Chris0Jeky/CommitAtlas/pull/435), together with the #423/#427 repairs below,
pass the complete `npm run check` using hosted CI's exact Node 22.13.0 and npm 10.9.2. The gate
includes 42 deployment checks, 365 GitHub source/route tests, 651 SVG tests, 313 static tests,
five Action tests with a clean rebuilt-bundle comparison, 26 packaging checks, and 100 built-product
tests. Type generation, typecheck, lint and the remaining gate stages also pass.

**Served build identity (#345).** The Worker embeds the validated source checkout SHA and exposes
`buildSha` from uncached health. The resolver ignores inherited Git repository/config overrides,
rejects archives and enclosing repositories as identity sources, and supports linked worktrees.
Runtime SHA claims cannot replace the compiled value. Deployment verification requires the served
identity to match the expected checkout; standalone status-only checks remain explicit. Comparison
occurs after upload and does not automatically roll back. HEAD identifies a commit, not uncommitted
edits. The exact-head hosted [#434 gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40251103221)
also passes, including 100 product tests, bundle freshness and a zero-vulnerability production audit.
This source/CI receipt does not establish a live deployment identity or refresh profile adoption.

**Deployment convergence follow-up (#345).** The first strict live checks exposed two additional
boundaries. [Deployment 40252357031](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40252357031)
received a pre-identity response; [deployment 40252641422](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40252641422)
expected `f9b533b` but initially received the preceding release `e1c4a65`. Each passed the other
20 probes and correctly failed identity qualification. Health identity propagation now shares
the existing five-attempt transport budget, with at most 50 seconds of scheduled backoff plus
request time. A successful check still requires the exact expected SHA; unrelated HTTP, status,
JSON and body-read failures remain immediate. The deploy script also drains stdout and stderr
before synchronous verification and forced exits, preserving verbose Wrangler output and the
commit/Worker-version receipt. Slow-pipe regressions cover successful and failing verification.
These repairs do not turn the two failed deployments into passing receipts; the subsequent
hosted deployment result is the live acceptance evidence recorded under #345.

**Production stale-file protection (#256).** The v1 writer retains the previous manifest's size
and SHA-256 and checks each stale file's current contents and single-link file identity before any
theme deletes or replaces published output. Changed bytes or substituted links stop publication.
Missing files are skipped. Legacy name-only, invalid-integrity and duplicate ownership records
preserve files; selected current outputs retain their overwrite contract. Fourteen individual
regressions failed before repair; the repaired publication suite passes 24/24 in both implementation
and independent review. The Action bundle includes this production repair. The v2 store remains
test-only; concurrent-writer isolation, path-based race windows, crash atomicity and native Windows
qualification remain outside this receipt and #256 stays open.

**Studio status correction (#141).** [#336](https://github.com/Chris0Jeky/CommitAtlas/pull/336) already
extended #334's bounded SVG response and decoded-image approval lifecycle to all eight cards.
Cards and scenes share reversible global/per-image Replay, Reduced-motion and Frame-zero tools
and renderer-owned counters. Still views use `motion=none` twins and cannot approve an unseen
animated configuration. #336 records built-Worker browser evidence at its reviewed head; current
production qualification and the actual GitHub README round-trip remain under #141. The separate
#113 raw/Camo matrix remains incomplete. The October 7 receipt below describes its earlier scope.

## Issue #427 remaining boundaries, verified 2026-10-26

The remaining slice merged in [#433](https://github.com/Chris0Jeky/CommitAtlas/pull/433) (`e32b50e`),
closing #427 after the full [exact-head hosted gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40250393731).

All four public `GitHubClient` operations validate handles before credential proof or transport.
Project batches validate their entire dense array before scheduling any request. Valid identifiers
are trimmed with casing preserved, valid empty boards remain supported, and direct nonempty calls
now share the public/static maximum of six unique repositories. Sparse slots, malformed containers,
invalid later entries and duplicate names fail as bounded `invalid_input`, with zero upstream I/O.

Built-Worker tests cover all twelve hosted SVG routes (seven cards, projects and four scenes) with
a synthetic configured token. Successful and conditional responses remain `private, no-store`,
reordered URLs remain direct, failures remain bounded and public LAST_GOOD receives no reads or
writes. Tests drain deferred `waitUntil` work. Synthetic demos remain public and make no GitHub
calls even when a token is configured. Mutating the compiled cache decision to public made all
twelve token-route cases fail; the mutation was restored before the final gate.

The installed Vinext image parser already rejects remote and recursive targets before `ASSETS`.
Nine built-Worker target cases pin that existing boundary, including backslash and normalized-path
variants. No new remote-fetch behavior or redundant worker URL parser was introduced. This does
not claim that every internally caught dependency transform error is sanitized.

The final local `npm run check` passes on Node 22.13.0, including 364 GitHub source/route tests,
651 SVG tests, 294 static tests, five Action tests with a clean rebuilt-bundle comparison, and
99 built-product tests. The focused client/parser suite passes 119 tests. This is synthetic local
evidence; live credential setup and the 730-day token verification remain #307/#338.

The Delivery quota slice merged as #430 (`60d28bf`) after independent review and full hosted
quality gate [40222022282](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40222022282).
Its subsequent main-branch CI [40249703863](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40249703863)
also passes. The dated Delivery receipt below retains its earlier local-only scope.

## Issue #423 lock-release recovery, local proof 2026-10-26

The repair merged in [#432](https://github.com/Chris0Jeky/CommitAtlas/pull/432), closing #423 after
the full [exact-head hosted gate](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40249961044).
Its subsequent [main CI](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/40250522112) also passes.

The test-only publication control store can finish releasing an owned lock when an unlink
persisted before reporting failure. A missing original and quarantine path permit only the
final directory flush; replacement files still require ownership verification. Ownership state
is retained until that flush succeeds. Windows sharing errors use the existing bounded retry
deadline, rechecking containment and ownership on every attempt.

The acquisition contract now documents release after a quarantine scan fails following lock
creation. Regression fixtures also preserve foreign quarantines and replacement locks.
The focused control-store suite passes 122 tests; `npm run test:static` passes 294/294 with no
skips, and typecheck and lint pass. These are real temporary-directory tests on Linux, with
synthetic Windows platform/error/clock faults; native Windows sharing and power-loss durability
are not claimed. The v1 writer remains the production path and #256's v2 activation stays open.

## Current source inventory, reconciled 2026-10-26

This inventory includes the merged Signature and appearance follow-up in #449, the rebuilt Action,
and the earlier appearance change in #448; the verification scope is stated above. Deployment and profile
adoption require their own dated receipts. The older receipts below retain their original scope;
branch-only and "not shipped" statements in those receipts are historical, not the current source
boundary.

- **Compiler and engine ship in source.** `packages/svg/src/index.ts` exports `MotionPlan`, the
  scene registry/render APIs, deterministic seed helpers, and provisional backend/budget policy.
  `motion/compiler.ts`, `motion/css.ts`, `motion/smil.ts`, and `scene.ts` implement that surface;
  `tests/motion.test.mjs` and `tests/scene.test.mjs` in the SVG package cover its structural contracts.
  Atlas and Activity compile ambient density motion; the eight non-activity standalone instrument
  cards compile one ambient texture each (#127, merged in #474); Studio previews and still twins
  request `target=studio` for CSS indefinite loops while copied README embeds stay bounded to 45
  seconds; Delivery retains compatibility motion. Remaining Atlas adoption (#126), the complete
  compatibility matrix (#113, with #180's WebKit diagnostic), and measured budgets (#114) remain
  open.
- **Fifteen built-ins are registered** in `packages/svg/src/scene.ts`: `evidence-coverage` (#133),
  `activity-terrain` (#135), `chronograph` (#136), `lifecycle-map` (#137), `identity-beacon` (#134),
  `nebula` (#157), `contribution-city` (#162), `reactor` (#163), `signature` (#147),
  `constellation` (#146), `craft-ring` (#148), `delivery-loop` (#149), `narrative` (#150), `quiet-craft` (#164), and `system-weather` (#159). The hosted catalogue and `app/api/v1/scenes/[id]/route.ts` expose only the
  first four. Identity Beacon, Nebula, Contribution City, Reactor, Signature, Constellation, Craft Ring, Delivery Loop, Narrative, Quiet Craft and System Weather are static scenes with no hosted SVG endpoints. All fifteen
  support `survey`, while Reactor supports `orbital`, `spectral`, and `terminal` as well; `packs.ts`
  implements the four frame geometries (#156), with pack grids dimmed behind readings.
- **Static/Action source delivery is implemented.** The CLI calls `generateStatic`; the static renderer
  selects registered scenes and writes `scene-<id>.svg` artifacts with per-theme manifests.
  The Action calls the same generator and reports generated paths through its `scenes` output.
  Identity Beacon requires validated static identity and accepts `none | ambient | cinematic`;
  Nebula and Signature accept `none | ambient`; Contribution City accepts all four profiles and
  keeps its frame zero identical across them; Reactor accepts `none | subtle | ambient` across all
  four packs; System Weather accepts `none | subtle | ambient` on `survey`; Constellation,
  Craft Ring, Delivery Loop, Narrative, and Quiet Craft accept `none | ambient`. Signature, Constellation, Craft Ring,
  Delivery Loop, Narrative, and Quiet Craft require a complete validated C0 Lens projection; the hosted four accept `none | subtle | ambient`.
  Static paired-output tests, scene still companions and executed-bundle tests verify fresh, stale, expired and dry-run delivery.
  SVG scene tests, static scene/identity tests, and `action/action.test.mjs` cover the existing seams.
- **Chronograph layout and local-browser playback are qualified.** Its decorative rings encode
  666/4662/19980 ms periods; coincident releases keep separate numbered markers and bounded legend
  rows. The needle remains fixed at its true reading. The structural regressions and actual
  browser receipt in [CHRONOGRAPH_EVIDENCE.md](./CHRONOGRAPH_EVIDENCE.md) complete #344. The separate
  GitHub raw/Camo matrix remains open.
- **Identity Beacon text bounds and direct-image playback are qualified.** Its complete bounded
  identity text, matched bodies and unmatched focus labels fit both widths under the measured
  native/serif/monospace substitutions. Static focus labels are associated with the complete
  configured repository identity without renaming shared card/scene inputs. The
  [receipt](./IDENTITY_BEACON_EVIDENCE.md) records 864
  geometry cases and 20 CSS/SMIL playback/control rows at requested 0/2/6-second offsets, with
  actual observation times. Cinematic acquisition and body entry run once, followed by a delayed
  12-second beam cycle; the whole introduction does not restart each cycle. Reduced controls use
  explicit picture/none twins, not a claimed direct-CSS image media-query result. This completes
  the clarified #134 scene acceptance without qualifying profile adoption or the #113 transport
  matrix.
- **The first C0 Signature consumer is qualified and merged.** The registered `signature` requires
  an immutable producer-validated C0 projection with snapshot-clock freshness; the legacy common
  context cannot supply its six readings. The [scene](./SIGNATURE_SCENE.md) retains all supplied
  text and exact values, with two decorative motion groups only when fresh. Its Gallery evidence
  is derived even when historical; the separate stale state remains visible. The
  [CI receipt](./SIGNATURE_EVIDENCE.md) records its source, browser and bundled delivery checks. Evidence Coverage
  also consumes the full context's synthetic derived score, warnings and age without reinterpreting
  them as GitHub observations. Further Signature scenes remain under #111. C1 publication stays
  disabled by #170 / Q-9 No. Findings inputs
  still produce explicit unavailable output. The gallery's WB-C1 tile uses the existing pinned
  method-trial summary, not a `research-instrument` scene or a shipped finding projection reader.
  Those scenes and the remaining catalogue are tracked under #111. Studio preview tooling exists,
  but #141's README round-trip and remaining acceptance are not established by source inspection.

Exports, registry metadata, hosted routes and static/Action source entry points match this inventory.
The linked receipts above distinguish source checks, timed browser evidence and remaining gates.

## Issue #427 slice: Delivery quota refusals, 2026-10-25

Delivery collection preserves primary and secondary quota refusals as `github_rate_limited`
(429), including bounded HTTP 403 messages and HTTP 200 GraphQL errors. It shares the general
client's validated retry guidance and keeps upstream bodies out of returned errors. Successful
counts with an exhausted-quota header remain valid; non-quota refusals keep their existing behavior.
The focused Delivery tests cover HTTP and GraphQL refusal forms (20/20 pass). Review reproduced
raw stream-cancellation errors replacing HTTP 403/429 quota refusals; discarding a failed body
now preserves the bounded quota error. Both new cancellation regressions failed before that guard.
The prebuilt Action bundle is rebuilt from this source.

`npm run typecheck:worker`, `npm run typecheck`, `npm run lint`, `npm run test:github` and `npm test`
pass locally. The GitHub gate passes 41 package, one discovery and 348 source/route tests; the
built product passes 74/74. Full `npm run check` is not claimed: two static tests and two executed
Action tests require Git-writing fixtures, excluded under this session's no-Git-writes constraint.
All other permitted gate stages pass, including 265 static tests (one existing Windows skip)
and three Action metadata checks.
The Action bundle freshness check against committed content also awaits the permitted commit.
No live token-backed quota exhaustion, hosted CI or deployment is claimed.
No human-action file is declared. The remaining client identifier-validation claim stays open under #427.

## Issue #427 image failure boundary, local proof 2026-10-25

The Worker awaits image optimization inside its error boundary. Escaping asset-binding
exceptions now return the standard 500 `internal_error` JSON with `no-store` and security
headers. The error passed to the shared response helper has a fixed message, so escaping
binding details enter neither that helper's log nor the response.

Built-Worker regressions cover a synchronous asset-fetch throw, a rejected fetch promise,
and a failed refetch after a transform consumes the source. All three failed against the
original bundle; the existing successful unbound PNG passthrough remains green. `npm test`
passes 74/74; `npm run typecheck:worker`, `npm run typecheck`, and `npm run lint` pass.
This is local Node harness evidence with synthetic binding faults; deployed Cloudflare
bindings remain unverified. The other #427 claims remain open. No human-action file is declared.

## Issue #256 slice 2: repository control store, 2026-10-22

`packages/static/src/publication-control-store.ts` adds repository-contained transaction storage
behind the slice-1 protocol and codec. Only tests import it; the package entry point, v1 writer,
CLI defaults and Action remain unchanged. Journal and artifact files use exclusive creation,
staged/backup bytes are digest-checked, status replacements flush and close their temporary file
before rename, and incomplete/corrupt transactions block another generation.

The four open design decisions remain explicit in `PUBLICATION_CONTROL_POLICY`: destination
mutation is disabled pending ownership migration; status stays under the control root; stale
locks require explicit recovery and are never automatically reclaimed; directory flush is required
unless tests explicitly select `directoryFlush: "report-unsupported"`. Unsupported directory flush
is reported as weaker durability, and file flush failures remain fatal.

The temp-directory tests cover containment (including Windows junctions), entry kinds, exclusive
creation, digests, locking, durability, all slice-2 named storage checkpoints and interruption after
each transaction-creation storage operation. Destination installation and on-disk rollback or
roll-forward belong to the later publication engine; their existing slice-1 tests remain pure.
This is local source work, with no production v2 activation or Action bundle rebuild.
Local proving: `npm run test:static` passes 244/245 tests (one existing Windows file-symlink
skip); `npm run typecheck`, `npm run lint`, and `node --test tests/test-discovery.test.mjs`
pass. A restart regression proves readable bytes left by a failed flush are flushed again before
preparation advances. Native directory flush reports unsupported on this Windows host; Linux,
macOS and actual power-loss durability are not verified here. No human-action file is declared.

## Gallery route, local proof 2026-10-16

`/gallery` serves the synthetic demo snapshot. With fetch stubbed to throw, the built Worker
returns the five family headings and one tile per registered card, registered scene, and the
vendored WB-C1 finding. The printed count equals that registry. Each tile prints its id, family,
evidence rung, pack, and motion, plus one `SYNTHETIC DEMO` marker. An identity beacon without an
identity is unavailable. The finding prints C0 and reject, and the page does not contain
`promoted`. Two requests are byte-identical and share a weak ETag; a matching If-None-Match
returns 304. This route keeps `cache-control: no-store, must-revalidate`. The sitemap and the
landing and Studio nav include `/gallery`. Studio query preselect applies after hydration, and
only for a hosted card or hosted scene. This note is local source proof. It is not a deployment
or a browser playback claim.



The release path is in [V0_1_PLAN.md](./V0_1_PLAN.md), the static contract is in
[STATIC_GENERATOR_PLAN.md](./STATIC_GENERATOR_PLAN.md), the walkthrough is in
[DEMO_GUIDE.md](./DEMO_GUIDE.md), and the complete evidence matrix is in
[RELEASE_CANDIDATE_QA_2026-08-20.md](./RELEASE_CANDIDATE_QA_2026-08-20.md).

## Issue #338 source repair, 2026-10-15

The working-tree repair separates GitHub authentication, permission, quota, deadline and
availability errors without changing the v1 envelope. Public LAST_GOOD eligibility now follows
a separate matching-304 validation timestamp, while original storage/observation evidence stays
unchanged. This fixes the 200 at day 0 -> matching 304 at day 6 -> upstream failure at day 8 case;
it does not establish the cause of the deployed October 8 outage. See
[the error and retention contract](ARCHITECTURE.md#hosted-delivery-and-caching).

Deployment, KV binding/key contents and owner token setup remain separate. The driver's
2026-10-15 measurement reports no Worker secrets; no secret was accessed or configured by this
repair. Token-backed requests continue to bypass the public fallback by design.

Local evidence: the original focused suites passed 99/99; the regression-first run failed
10/104 tests for the expected error-classification and retention defects. The repaired focused
suites pass 105/105; `npm run test:github` passes its 41 package checks, discovery check and
303 source/route tests. `npm test` passes 65/65 built-output checks, including all three reported
SVG routes across upstream failure classes. Typecheck, lint, Action rebuild and five executed
Action checks pass. No commit, push, deployment or full `npm run check` is claimed. Local command
logs are retained under ignored `work/issue-338/`.

## Scene delivery checkpoint, 2026-10-07

#333 completes the lifecycle map (#137): bounded declared rows, distinct CI words and
geometry, independent partial signals, provenance/freshness and paired static/Action
output. #334 adds the Studio scene-preview slice: all three accepted scenes,
reversible global/per-image views, actual decoded-image approval and renderer-owned
counters. Existing card previews and private-data collection are unchanged.

Both exact-head gates and combined main `bb3c1d659ab703c83b7a15fbd731e1c3140aeb39`
pass. A real built-Worker Chrome keyboard traversal reached 16/16 tool buttons in
46 Tab presses; synthetic error, stale-attempt, unsupported-pack and desktop/mobile
layout cases also passed. The corrected scene panels were visually inspected.

[Retained verification and remaining acceptance](evidence/2026-10-07-scene-delivery.md)
records exact source, CI, artifact hashes, deployment attempts and browser scope.
Consult that dated receipt for production qualification; source/browser checks are
not a blanket deployment or README/Camo verdict. #141 remains open for card-tool
parity and actual README round-trip qualification. #113 and owner gates are unchanged.

The checkpoints below remain historical, not claims about this newer source.

## Public checkpoint

### QA sweep and scene-merge window (2026-10-04)

An independent seven-lane audit (correctness, gates, visual QA, GitHub triage,
security/privacy, invariants) plus headless-Chrome visual QA (13/13 checks,
all eight cards and both pages inspected) produced PR #301: health-route param
rejection and dynamic rendering, unbound image-optimizer passthrough, honest
Studio notices, non-blocking project URL inputs, corrected Studio social-image
dimensions, the orphaned board-isolation suite wired into `test:studio`, and an
`eol=lf` pin for the action bundle. Full `npm run check` is green.

In the same window, #299 (evidence-coverage scene, closes #133) and its stacked
follow-up #300 (publication/scene capacity reconciliation) were each
independently reviewed and merged with green Quality gates; #256 stays open for
durable storage/ownership/fault tests. Draft #186 stays parked with recorded
next steps (ledger refresh, September-receipt test pin, harness clip fix). New:
#302 (untested core exports) and #303 (stale decision/scene backlog triage).

### Source-only scene foundation (2026-10-03)

PRs #295–#298 added geometric/field primitives, static scene delivery and pure recovery
record hardening. The #133 implementation adds opt-in `evidence-coverage`, including
paired static/Action output, explicit provenance/coverage and neutral unavailable rows.
The hosted route `/api/v1/scenes/<id>.svg` serves GitHub-snapshot families only
(`instrument` and `map`); evidence-coverage is the first. Production deployment of
that route is not part of this checkpoint.
See [EVIDENCE_COVERAGE_SCENE.md](EVIDENCE_COVERAGE_SCENE.md) for its contract. The
release/deployment checkpoint below is historical and is not updated by these source
changes. #186 remains browser-evidence gated; #256 still requires production recovery
policy, storage and platform interruption work. No P1 completion or profile adoption
is claimed.

### Delivery producer maintenance (2026-09-25, PR #227)

The draft producer supports scoped public PR-flow JSON/SVG and paired manifests, with
one-request repository-visibility validation and shared static/SVG presentation. No built-in
external reference is enabled: ordinary output marks the benchmark and multiple unavailable
while retaining observed counts. Benchmark verification remains in #245; profile adoption and
manual-refresh evidence remain in #226. Neither feature completion nor release publication is
implied by this producer checkpoint.

- **Released: [v0.4.0](https://github.com/Chris0Jeky/CommitAtlas/releases/tag/v0.4.0).** The
  release is tagged at merge `87bc329`, marked latest, and is neither a draft nor a prerelease. The
  private root package version is `0.4.0`; the workspace packages remain `0.1.0` because they are
  still source-installed and their standalone public API versions did not move. Reliability,
  contribution fidelity, cadence and releases, one-snapshot theme variants, product clarity, the
  bounded Developer Lens bridge, and the standalone-card readability floor are all included. npm
  registry and GitHub Marketplace publication remain explicitly outside this release.
- **The current released executable checkpoint is `87bc329`.** Main CI run
  [33131396554](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33131396554)
  passed, Deploy run
  [33131465188](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33131465188)
  published that exact merge and passed its 17 deterministic probes, and the same 17/17 verifier
  passed independently from this checkout. Browser inspection confirmed the landing workflow map,
  Studio entry point, and the optional research bridge on the Workers origin after deployment.
- **The real profile consumes the final readable renderer.** Profile PR
  [#9](https://github.com/Chris0Jeky/Chris0Jeky/pull/9) merged at `d9b6f23`, pins the single
  CommitAtlas invocation to `5b6b38c`, and refresh run
  [33130748322](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/33130748322)
  generated bot commit `9107b81`. Both 13-artifact manifests have the same
  `2026-08-28T00:45:58.115Z` generation time and `2025-08-29..2026-08-28` window; every SVG theme
  hash differs while the two catalogs are identical. The live Atlas reports 29,313 public
  contributions, 201 active days, and a 38-day current streak, matching GitHub's logged-out public
  total at inspection. Breakdown, Rhythm, Cadence, and Releases were opened on the rendered profile;
  their larger text is readable and the cadence footer is not clipped.
- **Developer Lens is integrated as a research source, not as an inflated feature claim.** Producer
  PR [#303](https://github.com/Chris0Jeky/developer-lens/pull/303) owns the versioned summary at
  `425708e`; CommitAtlas PR [#101](https://github.com/Chris0Jeky/CommitAtlas/pull/101) vendors and
  semantically validates one pinned C0 artifact without a runtime fetch. The page says exactly what
  the invented offline trial supports: equal measured detection, higher candidate false alerts,
  both selections nonviable, reject BOCPD, retain rolling median/MAD. It also prints the unsupported
  real-repository, person-level, model-promotion, and online-PELT claims.

- **Hosted public snapshots now fail honestly and retain confirmed last-good evidence.** PR #86
  added a public-only, seven-day Workers KV fallback for validated canonical JSON/SVG responses;
  quota and availability failures can reuse that evidence with explicit stale headers, timestamps,
  accessible SVG marking, and a short cache lifetime. Cold, expired, corrupt, synthetic,
  token-backed, and cross-key requests keep their original bounded response. A matching public
  `304 Not Modified` now refreshes only KV retention when the request, response, canonical key, and
  stored ETag agree, while preserving the original stored/observed timestamps. Missing or
  mismatched evidence is never revived and KV failures cannot replace the route response. This
  closes the retention gap tracked in #87 without presenting cache survival as fresher GitHub data.
- **Contribution freshness and calendar fidelity are fixed, deployed, and live on the profile.**
  [PR #83](https://github.com/Chris0Jeky/CommitAtlas/pull/83) merged as `1062a87`; the exact reviewed
  producer head was `63278f5`. An in-progress final day is now explicit rather than silently treated
  as a closed zero, so a scheduled run during the UTC day no longer resets an otherwise continuing
  streak to zero. The contribution grid is Sunday-aligned and preserves GitHub's supplied intensity
  levels instead of grouping the arbitrary 365-day start into row zero and recalculating quartiles.
  Hosted CI, [Deploy run 33119202170](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33119202170),
  and an independent post-deploy 17/17 endpoint probe are green at the merged SHA.
- **The public boundary and profile composition now match the shipped product.** The landing page
  distinguishes eight available hosted routes, ten static card types, source-only distribution,
  and an optional design explainer that is collapsed by default. The profile leads with the
  full-width Atlas and Project radar; the four secondary views are full-width, purpose-labelled,
  and collapsed under `More public signals`. [Profile PR #6](https://github.com/Chris0Jeky/Chris0Jeky/pull/6)
  merged as `3a14cbe`, pinned both generation passes to `63278f5`, and dispatched
  [refresh run 33119356827](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/33119356827).
  The run passed every generation, validation, catalog, and commit step and produced bot snapshot
  `ce59d76`: 29,217 contributions, 200 active days, and a 37-day current streak through
  2026-08-27. Chrome inspection confirmed that GitHub's own total was also 29,217 at that checkpoint.

- **Two new card types shipped and are live on the profile: `cadence` and `releases`**
  ([PR #80](https://github.com/Chris0Jeky/CommitAtlas/pull/80), merged as `4a6b1c4`, hosted CI green
  at every head). Weekly cadence shows contribution share by day of week (Monday-first, UTC
  boundaries, window-scoped, busiest day named, empty windows stated); Latest releases lists the
  most recent published release per curated project, newest first, with unreleased projects counted
  rather than hidden. Both are static-only — no hosted route — drawn from data the snapshot already
  fetches, and covered by the frozen-motion, well-formedness, and 30,000 UTF-8-byte gates. Review: one
  fresh-context adversarial pass plus eight Codex P2s triaged (six fixed across `a6e5551`/`7e44801`,
  two declined on-thread with reasons). Profile wiring landed via
  [Chris0Jeky/Chris0Jeky#5](https://github.com/Chris0Jeky/Chris0Jeky/pull/5): pin moved to
  `4a6b1c4`, both configs select ten cards, both validations expect 13 artifacts, and dispatched
  [run 32762878305](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/32762878305) passed every
  step and committed the bot snapshot `3a914a9`. Both cards were then verified rendering on the
  live profile in Chrome.
- **Post-release fix `e17e866` (PR #77) is merged, deployed, and proven on the profile.** The
  v0.3.0 atlas motion faded in from `opacity:0` / `scaleY(.08)` with fill-mode `both`; Chromium
  never runs CSS animations inside an SVG delivered through `<img>` and pins such a card to its
  `from` state, so on GitHub the redesigned atlas rendered with an invisible header, density grid,
  and momentum row. This was measured empirically (a three-rect probe embedded via `<img>`: no
  delay froze off-position, `both` froze off-position, only fill-mode none plus a delay showed
  final geometry), and subtle motion is now delayed fill-none translation with tests rejecting
  `both`/`backwards` and any opacity or scale keyframe. The same PR drops `★ 0` from the projects
  card and `0 stars · 0 forks` from the Markdown catalog while keeping both keys in
  `projects.json` at any value. One Codex finding was fixed in `cedded1` (frozen bars misaligned
  against static tracks); a second, post-merge suggestion to remove the delay was declined with
  the probe evidence — the delay is what keeps GitHub correct. Deploy published `e17e866` and
  [issue #78](https://github.com/Chris0Jeky/CommitAtlas/issues/78) tracks rendering a theme pair
  from one snapshot fetch.
- **The public profile now serves every card as a dark/light pair from the fixed renderer.**
  [Chris0Jeky/Chris0Jeky#4](https://github.com/Chris0Jeky/Chris0Jeky/pull/4) pinned the refresh
  workflow to `e17e866`, added a paper-theme pass into `assets/commitatlas/light/` with its own
  manifest validation, wrapped all eight README cards in `<picture>` with `prefers-color-scheme`
  sources, retired the last `chatgpt.site` links, and omitted zero-valued star/fork counts from
  the generated table. The dispatched refresh run
  ([32758988123](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/32758988123)) generated and
  validated both bundles and committed them, and the rendered profile was inspected in Chrome
  afterwards: density grid, momentum bars, and header all present.
- **Released: [v0.3.0](https://github.com/Chris0Jeky/CommitAtlas/releases/tag/v0.3.0)**, tagged at
  `4ec77d7724dd22637a85cc3c89b8dc417091778a` on `main` — the merge of PR #75, marked latest, not a
  draft and not a prerelease. Hosted CI concluded success at that commit, the Deploy workflow
  published it, and its post-deploy probes reported 17/17 against the origin Wrangler returned. The
  probes were re-run independently from this checkout afterwards: 17/17 again.
- **v0.3.0 is verified on the live origin, not just deployed.** The served atlas card was fetched
  from production and checked directly: all four single-hue ramp steps present, the neutral socket
  present, exactly four mix bars in one ink, both section numerals, the density key, no `Inter` in
  any font stack, and every `font-family` value free of the double quote that produced malformed
  XML on the first attempt. Tag structure is balanced at 54 open / 54 close / 72 self-closing.
- All eight cards measured against the 30,000 UTF-8-byte budget on the live origin: atlas 19,987, activity
  24,321, rhythm 5,527, breakdown 5,273, languages 4,164, profile 3,764, projects 3,371, streak
  3,332. The largest has 5,679 bytes (5.5 KiB) of headroom.
- **Released: [v0.2.0](https://github.com/Chris0Jeky/CommitAtlas/releases/tag/v0.2.0)**, tagged at
  `5fea6e625616a0df9ecd8e14a75f9eae74ea8500` on `main` — the merge of PR #72, with the branch's five
  commits intact and nothing squashed. Not a draft, not a prerelease, and marked latest. No package
  tarballs are attached and npm publication is still not claimed.
- **The web surface is rebuilt on the shared chassis.** The design handoff in
  `design_handoff_shared_chassis/` is implemented on the landing page and the Studio: four chassis
  themes with a persisted switch, an instrument fascia whose four readings come from the same
  `fetchPortfolioSnapshot` call the SVG routes use, a six-bay CI state rack, and a new evidence
  layer. The contract is recorded in [DESIGN_CHASSIS.md](./DESIGN_CHASSIS.md). No SVG card, route,
  package, or response contract changed; the four workspace packages stay at `0.1.0` because none of
  their public APIs moved.
- **v0.2.0 is deployed and self-proved.** Hosted CI concluded success at `5fea6e6`, the Deploy
  workflow published from that exact commit, and its post-deploy probes reported 17/17 against the
  origin Wrangler returned. Re-run independently afterwards from this checkout against
  `https://commit-atlas.commit-atlas.workers.dev`: 17/17 again. The live landing page was then
  probed directly and serves the chassis it was built to serve — ten wired evidence readings and a
  printed count that matches, the four-theme switch and its pre-paint bootstrap, all six state
  words, the real synthetic readings (88, 77.8%, 1.1k, 284, 731), the honest
  `0/2 CI PASSING · 0 ATTENTION · 2 UNCONFIGURED` line, and the drawer as a real `<dialog>`.
- **Released: [v0.1.0](https://github.com/Chris0Jeky/CommitAtlas/releases/tag/v0.1.0)**, tagged at
  `ee24f80c19642232e6914efe163dbeb230ec2f99` on `main` — 235 commits with the merge history intact,
  nothing squashed. Hosted CI concluded success at that exact commit, the Deploy workflow published
  it, and the post-deploy probe set reported 17/17 against the live origin.
- The release is not a draft and is not a prerelease. **No package tarballs are attached and npm
  publication is not claimed**; the packages are built and pack-verified but are not on the registry.
- Not yet done, and it is the one thing an agent cannot do: listing the Action on the GitHub
  Marketplace. `action.yml` satisfies every requirement — name, description, and `branding` icon and
  colour — and the repository is public with a README, but publication requires accepting the
  Marketplace Developer Agreement and ticking a checkbox on the release page. No API exposes either.
- **Push-to-deploy is live and demonstrated by real runs, not just reviewed.** `CLOUDFLARE_API_TOKEN`
  and `CLOUDFLARE_ACCOUNT_ID` are configured as repository secrets, and the Deploy workflow has
  published from `main` several times: it checks out the exact commit whose `CI` push run concluded
  successfully, builds, deploys, and then runs the post-deploy probes against the origin Wrangler
  reported, all green.
- The gated-skip path is demonstrated too, from before the secrets were installed:
  [run 32718000929](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/32718000929) resolved
  credentials as absent, skipped all seven deploying steps, emitted a notice, and concluded
  **success**. An unconfigured fork gets a clean skip, not a red workflow.
- The fork-provenance guard is still evidence-free by construction: no fork has opened a pull
  request, so the four-clause `if` that checks `head_repository.full_name` has never been exercised
  by a real fork event. It is reviewed, not demonstrated.
- The preceding Sites checkpoint was `1cdabfa37981866cfedad5571fb2221e9cb9d67e` on `main`.
- Latest executable/static-producer checkpoint: `5b6b38cd6b1c8d60260f86dcfbbd0c4e6199c39a`
  (PR #104), proven by main CI, Workers deployment, the profile consumer test/refresh chain,
  manifest reconciliation, and live browser inspection recorded in the current checkpoint above.
  The older `e17e866` and `ff9a836` checkpoints are superseded historical evidence.
- **Production: [commit-atlas.commit-atlas.workers.dev](https://commit-atlas.commit-atlas.workers.dev),
  including the [interactive Studio](https://commit-atlas.commit-atlas.workers.dev/studio).**
  Cloudflare Workers, free plan. Configuration is reproducible from
  [`wrangler.jsonc`](../wrangler.jsonc); the path is documented in [DEPLOYMENT.md](./DEPLOYMENT.md).
- The retired OpenAI Sites mirror `commitatlas.jeky-tck.chatgpt.site` (project
  `appgprj_6a872d3f98c481919ed37186cb4d0c30`, version 8, deployment
  `appgdep_6a878b5c6cf081918fa41544eec87638`, archive bound to `1cdabfa` with content hash
  `sha256:1a01930041b32ee65f2347cd47f85fbfcf10ffaad3f0f3c1c48c084e9d40d3bb`) still answers but is
  **no longer canonical**. It is not reproducible from this repository. The dated QA records name it
  because that is the origin those observations were actually made against.
- Public profile repository head: `9107b81` — the bot commit produced by final-renderer refresh
  [33130748322](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/33130748322).
- The preceding checkpoints, both superseded the same day: paired-theme bot head `d9f03f1` from
  [run 32758988123](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/32758988123) (both
  generation passes, both bundle validations, catalog, commit, and push all passing), and before
  that `4651009` from
  [run 32429850680](https://github.com/Chris0Jeky/Chris0Jeky/actions/runs/32429850680).
- Repository description, GPL-3.0-only licence, and 20 focused topics are published. The homepage
  now points at the Workers origin; it previously still named the retired Sites mirror.
- The public surface is discoverable and self-describing: `/robots.txt`, `/sitemap.xml`, schema.org
  JSON-LD on the landing page, per-page canonical URLs, a favicon, and a theme colour. The
  canonical origin is a Wrangler `vars` entry rather than a constant, so a fork advertises itself
  rather than this deployment.
- `/robots.txt` is served by the Worker alone. Before the route existed, Cloudflare's edge answered
  that path itself with a 1248-byte managed Content Signals Policy block, and the documented
  behaviour for a 200 from the origin is that the managed block is prepended to it. Measured after
  the first deploy, it is not: the body is 253 bytes and is exactly the Worker's output. The
  synthesised block appears only when the origin serves no robots.txt of its own.
- There is no `HUMAN_TODO.md`; `.agent-harness/tier.json` declares `human_todo: null`.

## What now exists

- A chassis theme is a user-facing setting on the web surface: Fieldline (default), Observatory,
  Midline, and Limestone. It persists in `localStorage` and is applied before first paint by an
  inline bootstrap that only ever writes a value from a bounded allowlist. It is deliberately not a
  cookie, so the served HTML stays identical for every visitor and therefore cacheable. The SVG card
  `theme=` query parameter is a separate setting and is unchanged.
- The landing page renders no typed-in numbers. `landingSnapshot()` calls the same
  `fetchPortfolioSnapshot` the SVG routes use, in demo mode, so the front page costs no GitHub
  request and cannot drift from what the routes render. `lib/evidence.test.ts` pins the readings the
  design was measured against: 1,142 contributions, 284 active days, 77.8% density, rhythm 72, 88
  over the recent 28 days, −1.1% against the prior 28.
- The hero's fourth instrument reports the portfolio honestly. Both declared demo projects have no
  named workflow, so both lamps are empty sockets and the tile reads `0/2 CI PASSING · 0 ATTENTION ·
  2 UNCONFIGURED — shown dark, never green`. Configuring a workflow would have lit two lamps green;
  the front page is where that shortcut most needed refusing.
- An evidence layer. Every printed metric is a button that opens one shared drawer carrying the
  reading's tier, basis, formula, and caveat. Three rungs — observed, derived, hypothesis — and a
  tier is not fixed per metric: the activity mix is observed when GitHub returns exact categorised
  counts and a hypothesis when the only source is the annual public-profile percentages, and the
  star total demotes from derived to hypothesis when the repository list came back truncated. The
  rhythm *score* is derived; the rhythm *level* is a hypothesis, because CommitAtlas chose the
  thresholds and nothing in GitHub's data draws them.
- Contrast is now a tested property rather than a taste. `lib/chassis.test.ts` measures every ink
  role against every theme's own ground and plate, at 4.5:1 where the role prints small text and
  3:1 where it only strokes or fills, and asserts that a per-theme override exists only where the
  shared value genuinely failed.

- Eight selectable SVG card surfaces: Atlas, Profile, Streak, Breakdown, Rhythm, Activity, Languages,
  and Projects, plus four hosted scenes and three static-only scenes listed in the current source
  inventory above. The synthetic `/gallery` groups registered outputs by family.
- Atlas and Activity display at most the latest 365 civil dates ending at the actual observed date;
  missing or future dates never become invented zero-count days. Density totals, active days,
  density, average and peak describe that grid. The Atlas history summary and current/longest
  streaks retain the full requested history (7–730 days or `auto`, default 365), alongside
  contribution mix, 28-day momentum, public-repository languages, project health, and the
  transparent Rhythm score.
- Breakdown distinguishes exact categorized counts from GitHub public-profile percentages. Public
  percentages are visibly and accessibly labelled as annual profile-view data, not requested-window
  counts. Rhythm is explicitly a personal consistency signal, not a GitHub rank.
- Wide 860x380 and compact 480x608 Atlas layouts plus responsive focused cards. Ember, Aurora,
  Midnight, and Paper themes support hosted `motion=none|subtle|ambient`; package and static
  callers additionally accept `cinematic`. Atlas and Activity use compiler-backed ambient density
  motion with SMIL by default, and the eight non-activity standalone cards (Profile, Streak,
  Breakdown, Rhythm, Languages, Projects, Cadence, Releases) compile one bounded decorative
  ambient texture each with SMIL by default. Only pending project lamps carry pulse; stale,
  unavailable, empty, zero-activity, and inactive views remain still. `none` keeps exact
  frame-zero geometry and package callers still get the compatibility entrance outside `ambient`.
  `measureCardMotion()` measures Atlas/Activity density, standalone card ambient, and legacy
  compatibility output; card receipts allow the bounded loops (Atlas 3, Activity 2, standalone 1).
  Defaults remain Atlas `subtle`, other hosted cards `none`, and static generation `none`.
  Studio previews and still twins append the closed `target=studio` query so hosted CSS output
  keeps its ambient loops indefinite with a reduced-motion override; copied Markdown omits the
  parameter and stays on the bounded 45-second README target. Registered scenes also use the
  CSS/SMIL compiler. Remaining motion criteria (#126), browser/Studio acceptance, and the
  GitHub/WebKit evidence gates (#113/#180) remain unfinished; these source changes do not complete
  the broader #143 Phase 1 acceptance.
- Responsive landing page and interactive Studio with synthetic and supported live-public modes,
  theme/layout/motion controls, bounded six-project configuration, lazy selected-card previews,
  provenance, errors, and copyable README Markdown.
- Studio contribution collection, preview identity, gallery URLs, and emitted README image URLs
  share the 365-day window. Atlas wide/compact previews and their links derive from the same
  accepted preview configuration as the other cards, including partial synthetic refreshes.
- Studio live evidence is confirmed per preview run, not per configuration. While a retry of an
  unchanged live configuration is in flight, and after that retry fails, the prior preview stays
  visible and labelled retained, but contribution- and language-backed cards are withheld from the
  card picker and from copyable README Markdown until a run confirms them. Synthetic mode is
  unaffected.
- Versioned JSON/SVG endpoints with bounded validation, canonical queries, cache separation, stable
  ETags, accessible XML-safe SVG metadata, and strict script/object/frame blocking headers.
- Curated lifecycle and named-workflow CI signals. Source, Website, CI, Release, Release download,
  Docs, Install, and Download destinations appear only when observed or explicitly configured;
  individual action links remain in HTML/Markdown because an embedded README SVG cannot reliably
  expose multiple click targets.
- `@commit-atlas/static` CLI and Node 24 GitHub Action. The default ten card types use one
  credential-free public portfolio snapshot. Opt-in Delivery is the eleventh type and needs a
  GitHub token for separate public PR-flow evidence. Selected registered scenes, responsive Atlas
  variants, catalogues and Delivery JSON add artifacts to the byte/SHA-256 manifest; the former
  14-file ceiling no longer describes the source. Cleanup preserves unrelated output files. Optional
  bounded `themes` entries render opposite-scheme outputs into explicit directories from that same
  snapshot; each directory retains its own v1 manifest and ownership-aware cleanup boundary.
- Generated catalog boundaries are pinned by adversarial fixtures: untrusted release tags and
  workflow names use delimiter-safe CommonMark code spans (fence grown past the longest backtick
  run, padded at backtick edges) and `projects.md` emits no Markdown table, so no upstream value can
  open a link, a cell, or a row. `projects.json`/`projects.md` are reserved managed names, and
  cleanup deletes a known filename only when the previous `manifest.json` recorded CommitAtlas as its
  writer, so a pre-existing unowned file survives. Cleanup runs before the new manifest is installed,
  so an interrupted run leaves the ownership record intact and the next run finishes the collection.
  Observed repository homepages are disclosed rather than restricted, while configured `links` stay
  on the core `ALLOWED_LINK_HOSTS` allowlist: every action carries `host` and `external`, and
  `projects.md` labels any non GitHub-owned host, which keeps legitimate project websites working
  without presenting them as GitHub-owned.
- Buildable `@commit-atlas/core`, `@commit-atlas/github`, `@commit-atlas/svg`, and
  `@commit-atlas/static` packages with canonical GPL-3.0-only package metadata and clean-consumer
  pack/import proof.
- Four separated upstream failure meanings. A missing public resource returns `github_not_found`
  with HTTP 404 and one message that never says whether the resource is absent or private; a rate
  limit stays `github_rate_limited` with HTTP 429 and retry guidance; every other upstream failure
  stays `github_unavailable` with HTTP 502. Optional release and workflow lookups treat only 404 as
  absence, so a throttled optional lookup can no longer read as "no release" or a clean CI signal.
- The [Chris0Jeky profile](https://github.com/Chris0Jeky) now leads with the responsive Atlas, then
  Taskdeck, the Project radar, and the marker-bounded six-project catalog. Breakdown, Rhythm,
  Cadence, and Releases remain available as full-width focused views under one collapsed,
  purpose-labelled disclosure; Profile, Streak, Activity, and Languages are omitted from the README
  because the Atlas already carries those signals. Its daily workflow invokes CommitAtlas once;
  that one snapshot renders the primary and opposite-scheme variant directories, then the consumer
  validates 13 payload artifacts, matching manifest time/windows, and every hash before updating
  README/assets. A failed refresh leaves the previous committed assets intact.

## Verified

- **2026-08-27: freshness, product-boundary, and profile-consumer rollout is closed.**
  `npm.cmd run check` passed at producer head `63278f5` (all 332 focused tests plus typecheck, lint,
  four package builds, Action parity, and production build). A fresh-context adversarial review and
  the Codex connector found no blocker. Main CI and deployment are green at merge `1062a87`; the
  deployed origin passed 17/17 probes. The profile consumer passed 10/10 focused tests and its
  hosted test, merged at `3a14cbe`, then regenerated and hash-validated both colour schemes in
  `ce59d76`. Browser inspection verified the landing boundary, the profile hierarchy, the collapsed
  secondary views, and exact agreement with GitHub's 29,217 contribution total at the checkpoint.

- 2026-08-24: `npm.cmd run check` passes at the chassis head — TypeScript, ESLint, deploy tooling 5,
  core 20, chassis 46, GitHub/API 93, Studio 49, SVG 30, static 14, Action 2, packaging 3, and
  rendered product/API 47, plus four package builds and Action bundle parity.
- 2026-08-24: the reduced-motion path was verified by reading computed styles with animations
  disabled, not by inspection. Every instrument rests in its final state: the plotter trace at
  `stroke-dashoffset: 0`, the pen dot at `offset-distance: 100%`, the rhythm needle at its settled
  39.6°, every density column at opacity 1, the pending lamp at full opacity, the survey grid
  untransformed, the beam removed, and the acquisition gauge at its −90° rest stop with the plate
  still reading NO SIGNAL.
- 2026-08-24: the 390-wide layout was measured in a same-origin frame, because the available browser
  window would not shrink below 1440. `scrollWidth` equals `clientWidth` at 371 CSS pixels with no
  element extending past the viewport, so there is no document-level horizontal overflow.
- 2026-08-24: all four chassis themes were inspected on the running surface, including the light
  theme, which is what exposed the ink-role problem below.
- **2026-08-24: keyboard QA is closed on both pages, against production.** Landing page: 51
  reachable controls, Studio: 60. On both, every reachable control resolves a non-empty accessible
  name, no element carries a positive `tabindex` (so DOM order *is* tab order), and there are zero
  non-native widgets — 32 links, 15 buttons and 4 radios on the landing page; links, buttons,
  radios, text and url inputs, selects, a textarea, and disclosure summaries on the Studio. That
  last point is the one that matters: because every control is a native element, Enter and Space
  are handled by the browser rather than by a handler that could implement only one of them.
- 2026-08-24: focus order follows reading order. Six DOM-order against geometry inversions were
  measured and every one falls inside a multi-column grid — the three-column specimen tray, whose
  compact plate spans two rows, and the two-column evidence grid. That is column-major order, not
  a fault.
- 2026-08-24: both skip links move focus, not just scroll position. `#main` on the landing page and
  `#configure` on the Studio each report as `document.activeElement` after activation, which is
  what the added `tabindex="-1"` buys.
- 2026-08-24: every reachable control resolves a visible focus indicator. The first Studio
  measurement reported 58 controls without one; that was the measurement, not the page. Chrome
  matches `:focus-visible` on programmatic focus only when the last interaction was a keypress, and
  after one real Tab the same probe reported 53 of 60. The remaining seven are inside a *collapsed*
  disclosure and the browser refused to focus them at all — correctly unreachable until it opens.
- 2026-08-24: Enter inside a Studio text field submits the intended action. All five in-form
  buttons declare an explicit `type`, and the first submit in DOM order is Preview atlas — not
  Remove, which is what an implicit type on a destructive button would have caused.
- **2026-08-24: the two card defects are fixed and the eight cards are redesigned.** The density
  ramp is one hue at four steps plus a neutral socket, asserted monotonic with a ≥1.25× separation
  at every step so it survives greyscale, and `densityFill` resolves a non-finite level to the
  socket rather than to the maximum. The contribution mix is one ink with bar length as the only
  variable. Every theme names a partner in the opposite colour scheme, and the Studio emits a
  `<picture>` block so a README serves the reader's own scheme. Verified by rendering all eight
  cards as `<img>` on both GitHub grounds, which is how they are actually consumed.
- 2026-08-24: two faults were caught by looking rather than by testing. The font stacks first
  shipped with double quotes around multi-word families, which closed `font-family="` early and
  produced malformed XML — `assertWellFormedXml` failed five suites at once, exactly as designed.
  And the hazard strip, fine on a 1440px fascia, was the loudest element on a 720px card repeated
  down a README while carrying no information; it is edge texture now.
- **2026-08-24: the 1440x900 pair is captured, on production.** This machine's display is 1440x810
  with 762 usable, so a native 1440x900 viewport cannot exist here — which is why this stayed
  unverified rather than being quietly claimed. Measured in a true 1440x900 same-origin frame
  against the live origin: scrollWidth equals clientWidth, nothing overflowing, and every desktop
  breakpoint resolving (fascia four-up at 390/312/312/312, stations two-up at 652.5, tray three-up
  at 429.7, rack six-up at 209.8).
- 2026-08-24: two fresh-context reviews ran independently against the chassis branch — one
  adversarial correctness pass, one accessibility pass. Neither found a CRITICAL. Both found the
  same defect: the evidence drawer declared `role="dialog" aria-modal="true"` with no focus trap
  and nothing inert behind it, so a screen-reader user was confined while a keyboard user could Tab
  straight out under the scrim. It is now a native `<dialog>` opened with `showModal()`, verified in
  a browser: `:modal` matches and focusing an element outside it is refused.
- 2026-08-24: the drawer's three exit paths were each exercised in a browser after that change —
  Escape, the close button, and pressing the open trigger a second time. All three close the dialog
  and return focus to the trigger. The first attempt did not: focus was restored while the document
  was still inert and was silently dropped to `<body>`, which is why restoration now runs after
  `dialog.close()`.

- 2026-08-23: `main` was red because a test fixture pinned a workflow observation at
  `2026-08-18T23:00:00Z` while `calculateCiState` applies a 72-hour freshness window, so the fixture
  correctly decayed into `stale`. The rule was right and the fixture was wrong; PR #51 made the
  fixture relative and `main` is green again. No product behavior changed.
- 2026-08-23: the Cloudflare Workers deployment answers on every probed surface —
  `node scripts/verify-deployment.mjs https://commit-atlas.commit-atlas.workers.dev` passes 18/18,
  covering health, the landing page, the Studio (matched on its own title), robots and sitemap
  consistency, structured data honesty, all eight synthetic cards asserted script-free, the
  `motion=none` CSP branch, the fixed production motion probe, and two distinct bounded-`400`
  rejection paths.
- Final `npm.cmd run check` passed at `1cdabfa`: core 20, GitHub/API 79, Studio 34, SVG 25,
  static generator 9, Action 2, packaging 3, rendered product/API 28, plus TypeScript, ESLint, four
  package builds/packs, Action bundle parity, and the production Vinext build.
- Two bounded review rounds closed the misleading public-percentage scope defects. A separate
  catalog security/truth review and exact-head profile consumer review found no remaining
  CRITICAL/HIGH blocker.
- Sites version 8 returned 200 for health and all eight deterministic synthetic SVG routes. Every
  exercised SVG returned the intended cache policy and CSP; an unknown query returned bounded 400
  with `Cache-Control: no-store`. That evidence is dated 2026-08-20 against the retired mirror; the
  Cloudflare Worker was re-proved independently on 2026-08-23 (see above).
- The production landing page exposes all eight real SVG responses. The Studio exposes eight
  selected previews, all controls, project evidence, and eight-line Markdown. Breakdown/Rhythm,
  Atlas, and the Studio gallery were visually inspected on the deployed site with no clipping at the
  available 798-pixel browser width.
- The public GitHub profile was inspected after the hosted refresh. GitHub wrapped the focused cards
  cleanly in the narrow profile column, loaded the Atlas and Project radar, and rendered the dynamic
  six-row action catalog with working destinations and no document-level horizontal overflow.
- Profile consumer tests pass 4/4; catalog replacement is idempotent and fail-closed; the final
  manifest contains exactly 11 expected artifacts whose committed byte counts and SHA-256 hashes
  match. All nine SVGs parse as XML and contain no script, `foreignObject`, event handlers, external
  resources, credentials, or private-data strings.
- The final QA pass corrected GitHub REST `open_issues_count` labelling to `open issues/PRs` in both
  generator and profile consumer. Static tests pass 9/9, Action tests 2/2, TypeScript and ESLint pass,
  and the public profile DOM exposes the corrected label.

## NOT verified or published

- Every individual Tab keypress, observed as a keypress. The extension's synthetic Tab does not
  produce native focus traversal in this browser, so the sequence itself is unobserved. What was
  proved instead is the set of properties that *make* traversal correct — see Verified below. That
  is a stronger check than watching twenty-five presses, but it is a different one, and it is
  recorded as what it is.
- Token-backed private contribution history. The service and profile intentionally use public
  evidence and never request private repository details.
- A formal cold-load Core Web Vitals trace. Direct browser, keyboard, responsive, contrast, and
  visual checks are recorded, but this environment did not expose the Chrome DevTools performance
  connector needed for a reproducible LCP/INP/CLS trace.
- npm registry publication or GitHub Marketplace listing. Packages and the Action are built and
  used from immutable commits, but registry and Marketplace availability are not claimed.

## Residual risk and next slice


- Two review findings were triaged as non-blocking and left as they are, on purpose. The portfolio
  reticle SVG stays `aria-hidden`: its per-project breakdown is printed in full in the health-rack
  headline, so nothing is lost page-wide and announcing it twice would be noise. And three readings
  render two triggers each — the same reading shown in the fascia and again on the evidence ladder —
  so opening one visibly marks both. That is what they are: one reading, shown twice.
- **The Languages surface never computed byte share.** The README, `ARCHITECTURE.md`, and the design
  handoff all described it as a repository-language *byte* share. `toLanguagesCard` is fed by the
  profile snapshot, whose `share` is `repositories / total` — a distribution over repositories. The
  labels are corrected rather than the code, because moving to byte share needs a per-repository
  `/languages` call and that is a rate-limit cost belonging to its own slice. `@commit-atlas/svg`
  already renders byte share when given `bytes`, and `@commit-atlas/core` already computes it in
  `aggregateLanguages`; nothing currently supplies either. The dated QA record from 2026-08-20 still
  says "byte-share" and is deliberately left alone, because it records what was observed then.
- The survey-grid parallax uses a scroll-driven CSS timeline, so it is inert in engines without
  `animation-timeline: scroll()`. That degrades to a static grid, which is the reduced-motion state
  anyway, so there is nothing to fall back to.

- Anonymous request-time GitHub availability remains bounded but intermittent. During final QA,
  live Profile returned 429 and live Breakdown returned 502 twice, while live Languages and every
  synthetic route succeeded. The scheduled, hash-checked profile snapshot is the deliberate
  last-known-good surface. Do not install a private-capable personal token merely to hide anonymous
  rate limits.
- GitHub Actions emits a non-failing warning that pinned Node 20 JavaScript actions are forced onto
  Node 24. The exact hosted gates pass; update those immutable pins only in a reviewed slice.
- The reviewed hardening slice is closed in full. #49 closed the direct package-renderer bounds,
  #50 the generated catalog boundaries, #33/#34 the response-contract gaps, #48 the same-key
  Studio refresh evidence window, and #55 the same bounds class on `renderAtlasCard`: breakdown
  window labels and rhythm level/basis truncate at the `@commit-atlas/svg` boundary, valid
  adapter inputs render byte-identically, a preview run confirms live card evidence per
  configuration rather than only for the newest one, and on the atlas card the momentum strip is
  bucket-bounded while non-finite `window.days`, `trend.changePercent`, and `projects.*` values
  can no longer reach visible text. A negative `projects.*` count is bounded there too, because
  `finite()` clamps it to a plausible zero and would otherwise render corrupt input as a clean
  tally. Do not reopen the completed demonstration review loop unless release-impact evidence
  promotes an item.
- #33 and #34 close the reviewed response-contract gaps. Two of those five items were already
  satisfied on `main` and are now regression-covered rather than reimplemented: the contribution
  window was already inclusive and exactly the requested UTC day count, and synthetic category
  totals were already bounded by the requested window in `8cb53ab`.
- The token-backed GraphQL path needed its own not-found handling. GitHub answers an unknown login
  with HTTP 200 carrying both `data.user: null` and a `NOT_FOUND` entry in `errors`, so the generic
  payload-error path claimed it as an outage first. GraphQL now classifies its own payload and
  emits the shared not-found contract, proven with a fixture matching that live shape.
- The previous 403 conflation is closed by PR #88. GitHub `403` responses are classified as rate
  limits only when retry/reset headers or an explicit rate-limit/abuse message support that meaning;
  other 403s remain unavailable, and optional release/workflow evidence cannot become observed
  absence or healthy state through that path.
- That slice renames one public JSON field. `ProjectSnapshot.openIssues` and the generated
  `projects.json` entry key are now `openIssuesAndPullRequests`, because GitHub REST
  `open_issues_count` counts pull requests too; `projects.md` already said `open issues/PRs` and is
  unchanged. `PROJECT_CATALOG_VERSION` is therefore `2`. The consumer's only compatibility gate is
  that number, so leaving it at `1` would let a version-1 reader accept a shape it cannot validate.
  Version 2 covers the combined shape change: #53's added `host`/`external` action keys landed
  first, then #57 bumped the version once for both, so there is no second bump to make.
  The consumer in the profile repository accepted version 2 before the pinned Action SHA advanced;
  #60 is closed, and refresh run 33119356827 proves the producer/consumer contract end to end.
- Operational resilience and response-boundary follow-ups #85, #62, #58, and #82 are complete.
  The static dark/light fetch duplication tracked by #78 is addressed by the config-level theme
  variants described above, and profile PR #7 completed the atomic consumer migration. npm
  publication and Marketplace listing remain separate owner decisions. v0.4.0 is released and the
  release path tracked by #102 is complete.

## Next programme (dated planning receipts; current source inventory above)

- **2026-09-10: hosting preparation is recorded but inactive.** [`.hosting/manifest.json`](../.hosting/manifest.json)
  preserves the existing Worker, static assets, and `LAST_GOOD` KV boundary. The resumable queue is
  CA1 (separate canonical and deployment-probe origins), CA2 (preserve the build-before-deploy
  contract), and CA3 (retain public/private fallback boundaries and stable embed routes). CA1 is
  blocked until a hostname is selected and ownership is verified; no task authorizes deployment,
  activation, namespace deletion, credential publication, or replacement of the existing service.
  Use [`.hosting/README.md`](../.hosting/README.md) for the bounded acceptance notes.
- **2026-09-26: `public/pulseboard.js` is rebuilt at Pulseboard SDK 3.2.0** (Pulseboard `3a882cc`): a
  focus fix for removed notices, a scroll-container option, and a registered `utm_campaign` allowlist. The
  boundary below is unchanged; `node observatory/check.mjs` pins the new hash and version.
- **2026-09-26: the Pulseboard SDK 3.1.0 replaces the inert observer (Pulseboard#105).**
  `public/pulseboard.js` loads deferred from the root layout (HTML pages only) with a reserved Beta-bar
  placeholder; the route bridge forwards `home | studio | other`, and the Studio records `studio.opened`,
  `profile.loaded` and `card.exported` with enum and count props only. The collector stores nothing for
  `commitatlas` until the owner admits it in Pulseboard. `observatory/README.md` holds the boundary;
  `npm run test:observatory` is the focused proof. The entry below is superseded.
- **2026-09-10: the Observatory adapter is staged but inactive.** The local, hash-locked
  `public/observatory.js` loads with an empty endpoint, so it creates no consent storage, timers,
  or collector requests. Activation remains a separate reviewed slice requiring an isolated
  collector, product notice and CSP review, regenerated endpoint-specific bytes, and consent,
  withdrawal, failure, and offline verification. `observatory/README.md` holds that boundary;
  `node observatory/check.mjs` is the focused inactive-artifact proof.
- **2026-08-29: the expansion programme is documented and seeded.** [EXPANSION_PLAN.md](./EXPANSION_PLAN.md)
  reconciles the owner's brief against the code, fixes the motion model, scene engine, delivery
  path, and cross-project projection seams, and records fourteen decisions plus nine owner questions.
  It was merged in PR #112 as `680886d`, with successful main CI run
  [33261722057](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33261722057) and successful
  Deploy run [33261802287](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33261802287).
  Eighteen accepted post-merge review corrections then landed in PR #173 as `1da5fde`, with
  successful main CI run
  [33264954687](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33264954687) and successful
  Deploy run [33265011752](https://github.com/Chris0Jeky/CommitAtlas/actions/runs/33265011752).
  [PROJECTION_CONTRACTS.md](./PROJECTION_CONTRACTS.md) is the consumer-side specification of
  `PublicLensProjection.v1` and `ResearchFindingProjection.v1`. Tracking issue
  [#111](https://github.com/Chris0Jeky/CommitAtlas/issues/111) holds the dependency-ordered issue
  map across four milestones (P0 ground truth → P1 alive → P2 lens projections → P3 scenes,
  findings, packs). Issue #174's fixed synthetic Worker/CSP probe route is merged and deployed.
  The #113 checkpoint now retains five-frame captures and recordings for all 51 direct-Worker rows,
  plus 14 completed Chromium/Firefox GitHub-raw and Camo diagnostic rows. WebKit hosted delivery is
  explicitly not tested: discovery stopped on a `400x133` versus `360x120` intrinsic-size guard, so
  #113 is parked at the three-attempt ceiling on [#180](https://github.com/Chris0Jeky/CommitAtlas/issues/180).
  Issue #183's browser-free hardening is complete: the normal gate runs the evidence tests, both
  capture CLIs fail closed on unsafe output and arguments, direct hosted assets require exact
  synthetic identity before capture, and static results require a verified frame-zero reference to
  claim `frozen at frame zero`. Resume with #180 by proving WebKit asset identity independently of presentation size, rerunning its
  seven-row diagnostic once, then running #113's unfiltered three-engine raw/Camo matrix. The owner
  gates in #115–#122 and #170 remain open, and no motion behaviour from the programme is on `main`.

## Motion compiler development checkpoint — 2026-10-02

The #125 branch adds a dependency-free `MotionPlan` compiler for twelve primitives, with CSS and
SMIL encodings and explicit unsupported CSS flow. Existing renderers and hosted defaults retain
their compatibility output. Generated namespaces are deterministic, base geometry survives
animation-node removal, content motion is constrained, and README loops encode a 45-second bound.
Named budgets remain hypotheses; a scene can select a stricter class without increasing limits.

Windows Node 22.13.0 source checks and 137 SVG tests pass. A full `npm run check` passed before the
final stricter-budget option; that option has the complete focused proving gate. A synthetic inline
Chromium 153.0.8010.12 check exercised both backends' centered breathe, delayed entrance and finite
endpoint with controlled animation clocks, plus CSS reduced motion. System.Xml accepted all 24
primitive/backend fixture documents. These do not qualify GitHub raw/Camo, SVG-as-image playback,
Firefox/WebKit, or render-cost budgets. #113/#114 remain the acceptance gates; #126 remains dependent
on #113 before renderer adoption. This is development evidence, not a deployment or main-state claim.

## Scene engine development checkpoint - 2026-10-02

The #128 stack on #125 adds the §6 scene interfaces, immutable registry/model seeds, explicit
unavailable composition, scoped compiler accounting and shared XML/scene contracts. No real scene,
route, config entry or backend default is activated. Signature tests use an invented C0 common
coverage/privacy context; raw Lens artifacts, C1 contexts and unresolved coverage scores are rejected.
Finding/identity schema adapters remain reserved and produce explicit unavailable output.

Windows Node 22.13.0 typecheck, lint and 150 SVG tests passed during focused qualification. Independent
review reproduced and corrected hidden-caption, invalid XML whitespace and animated-clone counter
defects. A planted Math.random failed the real lint command and was removed. Full local qualification
is coordinated separately; no browser pixel, GitHub raw/Camo, Firefox/WebKit or producer compatibility
claim is implied by this structural engine/harness checkpoint. The public demonstration remains unchanged.

## Clean resume commands (from checkout root)

```powershell
git fetch --all --prune
git status --short --branch
git rev-parse HEAD
git rev-parse origin/main
gh run list --repo Chris0Jeky/CommitAtlas --workflow ci.yml --limit 5
npm.cmd ci
npm.cmd run check
```

Open the [public Studio](https://commit-atlas.commit-atlas.workers.dev/studio), then the
[published GitHub profile](https://github.com/Chris0Jeky). Follow
[DEMO_GUIDE.md](./DEMO_GUIDE.md), beginning with synthetic `octocat` for deterministic visual QA
and using `Chris0Jeky` to inspect the honest live-public success, partial, rate-limited, or
unavailable state.
