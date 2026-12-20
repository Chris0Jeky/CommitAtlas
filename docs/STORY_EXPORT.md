# Repository story export

The static generator can emit the history of one configured public repository as two files that a
plain static web page can embed: `story.json` (the data) and `story.html` (a script-free viewer
rendered from that same data). Both are written by the existing `commitatlas generate` pipeline into
`outputDir`, alongside the cards, and both are hashed in that directory's `manifest.json`. There is
no second pipeline, no server and no network call at view time.

## Enabling it

Add a `story` block to the tracked v1 `.commitatlas.json` and commit a history file:

```json
{
  "version": 1,
  "user": "octocat",
  "outputDir": "assets/commitatlas",
  "projects": [{ "repo": "octocat/atlas", "label": "Atlas", "lifecycle": "active" }],
  "story": { "repo": "octocat/atlas", "path": ".commitatlas/story.json" }
}
```

- `story.repo` must name one of the configured `projects`.
- `story.path` must be a contained, Git-tracked regular file of at most 64 KiB, reached without
  symlinks. URLs are not accepted.
- Theme variants (`themes`) each receive their own `story.html` in their theme's colours; `story.json`
  is identical in every variant.
- Removing the `story` block removes previously generated, unchanged `story.json`/`story.html` through
  the normal manifest-owned cleanup. Both names are reserved CommitAtlas-managed names in `outputDir`.

## History file (input): `commitatlas-story-history` v1

The owner writes the narrative. A synthetic example lives at
[`packages/static/tests/fixtures/story/history.json`](../packages/static/tests/fixtures/story/history.json).

| Field | Rule |
| --- | --- |
| `schemaVersion` | `1` |
| `kind` | `"commitatlas-story-history"` |
| `repo` | must equal `story.repo` (case-insensitive) |
| `title` | 1–120 characters, no control characters |
| `summary` | optional, 1–500 characters |
| `events` | 1–120 entries |
| `events[].date` | real UTC `YYYY-MM-DD`, not after the snapshot's last observed date |
| `events[].kind` | `milestone`, `release`, `change` or `note` |
| `events[].title` | 1–120 characters |
| `events[].detail` | optional, 1–500 characters |
| `events[].url` | optional; `https://github.com/<story repo>/...` only |

Unknown keys, empty or overlong text, line breaks, impossible dates, future-dated events and links
outside the story repository all fail generation before any file is written. Error messages never
echo the file body.

## Export (output): `story.json`, `commitatlas-story` v1

```text
schemaVersion   1
kind            "commitatlas-story"
generator       "CommitAtlas"
user            GitHub login from the snapshot
repo            canonical "owner/name"
generatedAt     snapshot generation time (ISO 8601)
asOf            last observed snapshot date (YYYY-MM-DD)
title           from the history file
summary?        from the history file
project         the exact projects.json (catalog v2) entry for this repository
span            { from: first event date, to: asOf }
counts          { milestone, release, change, note, declared, observed }
events[]        { date, kind, title, detail?, url?, origin }
limitations[]   fixed disclosure strings
```

`origin` separates what the owner wrote (`declared`) from what the public snapshot reported
(`observed`). Observed events are limited to the latest published release (only when the release
state is `published`) and the latest public push; an unavailable release adds nothing. Events are
ordered by date, then declared before observed, then file order. The output is deterministic: the
same config, history and snapshot produce the same bytes.

`project` reuses `buildProjectCatalog`, so its CI label, lifecycle, release and link `host`/`external`
fields carry the catalog's existing guarantees (an unknown CI state is labelled as such, never as
passing). A shape change must bump `schemaVersion`; the golden test below fails on any drift.

### Size

`story.json` and `story.html` have their own 512 KiB output budget instead of the generic 64 KiB
text-artifact limit. It is derived from the 64 KiB input cap: HTML escaping grows owner text at most
6× (`"` → `&quot;`), JSON at most 2×, plus bounded per-event markup. So any history the reader
accepts exports, and a long history cannot fail the other cards in the same run. Real histories
are a few KiB.

## Viewer: `story.html`

A complete HTML document with inline CSS from the selected card theme and no JavaScript. Its
Content-Security-Policy is `default-src 'none'; style-src 'unsafe-inline'`, so it cannot load any
subresource from any host. All owner and snapshot text is HTML-escaped. Event links are ordinary
anchors (`target="_blank" rel="noopener noreferrer"`) into the story repository on github.com. The
generator refuses to write an HTML artifact containing script, frame, form, media or link elements,
`src`/`srcset`/event-handler attributes, or `url(`/`@import` in its style block.

Hollow timeline markers are declared events; filled markers are observed ones. The footer restates
the counts, the snapshot time and the limitations.

## Embedding on a static page

Serve the generated directory as-is (GitHub Pages, any static host, or `file://` locally).

Frame the viewer — the simplest option, and safe in a fully sandboxed frame because it needs no
script:

```html
<iframe
  src="assets/commitatlas/story.html"
  title="Atlas: how the project came together"
  sandbox="allow-popups allow-popups-to-escape-sandbox"
  loading="lazy"
  style="width:100%;height:640px;border:0"></iframe>
```

`allow-popups` lets the reader open an event link in a new tab; omit it to make the frame inert.

Or render your own markup from the data, same origin, no third-party request:

```html
<ol id="story"></ol>
<script type="module">
  const story = await (await fetch("assets/commitatlas/story.json")).json();
  if (story.kind !== "commitatlas-story" || story.schemaVersion !== 1) throw new Error("unsupported story");
  const list = document.getElementById("story");
  for (const event of story.events) {
    const item = document.createElement("li");
    item.textContent = `${event.date} · ${event.title} (${event.origin})`;
    list.append(item);
  }
</script>
```

Check `kind` and `schemaVersion` before reading anything else, and use `textContent` (not
`innerHTML`) for every string: `story.json` carries owner text verbatim, so a title can hold `<`,
`&` or markup. Only `story.html` escapes that text, for its own markup.

## Proof

`packages/static/tests/story.test.mjs` renders the synthetic fixture and compares both files byte for
byte with `expected.story.json` and `expected.story.html` beside it, asserts the v1 key order, checks
the viewer is inert and escapes hostile text while `story.json` keeps it verbatim, exercises every
input rejection, and runs the full `generateStaticFromSnapshot` write/manifest/cleanup path in a
temporary Git repository. After an intentional, documented shape change, regenerate the golden
files with `UPDATE_STORY_GOLDEN=1 node --test tests/story.test.mjs` from `packages/static` (after
`npm run build`) and review the diff.

## Not included

- No Git commit history is fetched; declared events are not verified against Git.
- No Action output names the story paths yet; they are listed in the primary `manifest.json`.
- No hosted route, Studio preview or SVG rendering of the story.
