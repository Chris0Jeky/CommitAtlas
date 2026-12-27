# Story recording

A story recording (`commitatlas-story-recording` v1) is what one public repository's Git history says
about how the project grew, kept as a small JSON file. A player draws it as an island: the summit is the
first commit, each ring is one step of time, a direction is a place in the file tree, and a silence is
a cliff. The contract is `packages/core/src/story.ts`; the validator is `parseStoryRecording`.

The ten tracked recordings are read from full clones, so they cost no rate limit and the pages that play
them make no request. Any other public repository is read by the visitor's own browser from GitHub's public
API ([below](#any-public-repository)). A recording holds dates, paths, commit subjects and counts. It never holds an author,
committer, email, co-author or `@` mention. A quoted commit subject is kept word for word, so it can still
contain a name its author wrote there.

## Make one from your own clone

```text
git clone https://github.com/owner/name.git      # a full clone; a shallow one is refused
npm run build --workspace packages/static
commitatlas record --repo owner/name --git-dir ./name --out name.json [--as-of YYYY-MM-DD] [--story story.json]
```

`--as-of` is the last day recorded and defaults to the latest commit day in the history. Silence after the last
commit is recorded as empty rings. A commit dated after the as-of day is an error, not a guess. The
same clone and options give the same bytes. Git is run with argument arrays (no shell) and read as a
stream, so an 83,000-commit history needs no large buffer. Tracked recordings live in
`lib/story/recordings/`, made with `--as-of 2026-12-22`.

## Rules

The step is the smallest of 1, 2, 3, 7, 14, 28, 56, 91, 182 or 365 days that gives at most 92 steps.
Dates are UTC days of the committer date. Merge commits are not counted, but they end a silence.
Renames are read as a delete and an add, so a rename counts in both places.

Areas are top-level folders. A folder holding more than 40% of all changes is split by its second level.
At most 8 are named (each over 0.8% of changes); the rest is `everything else`. Names with an `@`,
a control character or more than 80 characters are never shown, so they fall into `everything else`.
Areas run clockwise in order of first appearance, each at least 3 of the 120 directions wide, together
exactly 0 to 120, with width growing with the square root of its changes. Files sit in their area in
path order.

Moments (at most 24, in date order; each opens its source on github.com; `observed` is read from Git,
`derived` follows from a rule stated in its detail):

| Mark | Rule |
| --- | --- |
| first | the first commit |
| release | tags that look like versions (no pre-release suffix), also after the project's own name or `release-`, where `_` may stand for `.` as in `curl-8_10_0`; x.0.0 and 0.1 before x.y.0; at most 8, never two within 2% of the span, spread in time |
| area | the first commit in a named area that did not exist in the first step; the 4 largest; not a split folder whose subfolder came first |
| sweep | the commit that changed the most paths after the first 2% of the span, if at least 30 and 10 times the average |
| busiest | the step with the most commits, if at least 3 and 1.5 times the average |
| quiet | up to 2 longest stretches with no commit, merges included, of at least 21 days and 3% of the span |
| return | the first commit after such a stretch |
| count | the 100th, 1,000th, 10,000th or 50,000th commit; the 2 largest |
| latest | the last commit |

A subject with an `@`, a control or format character, or a lone surrogate is not quoted (the moment stays).
A subject over 200 characters is cut at a word and ends in an ellipsis. Moments on one commit merge into
the most telling: first, release, sweep, return, area, count, latest.

Chapters (1 to 7, no gaps) describe each step by its pace, `log(1 + commits)`, and by where in the
file tree its changes fell, then cut the steps into runs that are alike in both, by dynamic programming.
Each run is at least 6% of the steps and each extra run costs a penalty; the penalty falls until a long
history has about one chapter per 16 steps, five at most. A silence longer than 12% of the span is its
own chapter.

Titles come from fixed rules: Landfall (first), The long quiet (almost no commits), The return (after
it), The present shore (last), The surge (at least 1.8 times the project's mean pace), Slack water (at
most 0.35 times). Any other chapter is named after the area whose share of the changes grew most since
the chapter before, when it grew by 8 points or more ("Work moves to docs/"), and is Steady ground
otherwise. A repeat takes a qualifier, such as "A second surge" or "More work moves to docs/". When no such title fits in 60 characters, the chapter is named by its pace. The line under a title states only
dates, a commit count and shares of change.

## Without installing anything

The Stories page can also raise an island from one plain Git command, run inside a full clone:

```
git -c log.showRoot=true log --no-show-signature --no-relative --no-renames --name-only --decorate=full --decorate-refs=refs/tags --format="%x1e%H %P%x1f%ct%x1f%D%x1f%s" --output=history.txt
```

The page reads `history.txt` in the browser and sends it nowhere. `packages/core/src/story-history.ts`
parses it and calls the same builder, so both ways make the same recording, except that this one ends on the day of the last commit: a file cannot
prove how long the silence after it was. A log with a commit missing or repeated is refused. The file holds hashes,
dates, tags, subjects and paths, and no author or email. An opened file is taken at its word: the checks bound its
form and its links, and the page says that nothing in it was compared with GitHub.

## Any public repository

`/story/<owner>/<name>` opens a repository that has no tracked recording. The visitor's browser asks
`api.github.com` directly, without a key or a sign-in; this site's server never asks GitHub for it and gets
only the name in the address. GitHub answers 60 such questions an hour for one internet address, and one story takes
at most 48 (`lib/story/github.ts`):

| What | Questions |
| --- | --- |
| the newest 100 commits, which also say how many pages there are | 1 |
| a history of up to 24 pages (about 2,400 commits): the other pages | up to 23 |
| a longer one: the first page of all, then the count and the last commit at up to 19 equal steps of time | up to 19 |
| the whole file tree at the end of each step, where it changed | up to 26 |
| the first commit in each of the 4 largest late areas | up to 4 |
| releases, or tags where no release is a version; up to 5 tags for their day; the two numbered commits | up to 9 |

GitHub lists only the newest 100 releases, which for a busy project are all of one or two major versions. So the first
version of each older major number is asked for by the name it would have (`v2.0.0` when the newest is `v8.4.0`), at
most 5 of them, spread evenly, or 2 where tags without a release need their day looked up too. A name that does not exist is an answer too, and tells nothing on the page.

Two neighbouring file trees are compared, which gives exactly the files that differ between the two dates and
nothing of what happened in between. Such a recording has a `reading` block: `on` (the day), `calls`, `every`
(false when commits were only counted), `compared` (how many trees), `short` (few questions were left, so the steps are coarser) and,
when GitHub cuts the file list short, `filesTo` (the last day whose files were compared). With `every: false` merge commits are
among those counted, there is no `sweep` or `return`, and a silence is told only as "at least". The page says "Only partly
read" and the chart's credit line says "partly read from GitHub". At the end of a step GitHub names the newest commit on
any branch merged since, so a comparison can meet work that was merged later; a tree that loses more than half
its files and has them back a step later is left out, because it came from another project's history, and what the two steps changed is shared between them.

With fewer than 12 questions left in the hour nothing is asked, and the page says when GitHub answers again
and goes on by itself. Between 12 and 48 the steps get coarser and the page says so. Every answer is kept in the browser
(IndexedDB, `commitatlas-stories`) as hashes, days, subjects and paths, without the names and addresses
GitHub sends along, so a reading that is cut off goes on with the plan it began with, for 20 hours. A finished
recording stays on the device, is listed under "Raised by you" (two or more also lie together in one sea, the twelve read last), and asks nothing when it is opened again. 

A very large project is told as far as GitHub tells it (measured on 23 December 2026 with torvalds/linux, 1.5 million commits):

- File trees are weighed: at most about 12 MB of them, and never fewer than 6. With fewer trees than steps, what differs
  between two of them is spread over the steps between, by their commits.
- GitHub cuts a file list short from roughly 50,000 to 75,000 entries. A list cut short is never compared. The reader looks for the last day
  whose list is whole (`filesTo`), and no place is named after it: the rings keep their commits, have no `touches`, and
  `buildStoryIsland` raises that land evenly on all sides, with as many files for a commit as before. When not even the
  first list is whole, the page ends in a sentence.
- Without a key GitHub works on a question for about two seconds. Past a million commits it cannot go back from the newest one to
  an old date in that time and answers 500, so each date is asked from the commit found for the date after it. That also gives the
  count, except near the end, where the found commit is counted from in a second question. A commit that leads into
  another project's short history is noticed by the sudden drop, and the date is asked again from the one before. In such a
  history work merged much later counts later, so no step is called the busiest.
- The first commit can lie too far back as well: the last page of torvalds/linux came at one hour and was a 500 at the next. Then it is
  asked for from a commit about halfway, which takes four questions more, and the numbered commits are left out. An
  older history merged in after that commit would not be seen, so the moment is called "The earliest commit found" and the limitations say why. When that fails too, the page says that GitHub did not finish.
- A token gives GitHub more time, so try such a reading without one.
- Where GitHub gives no count, or a smaller one than before because that commit stood on a side branch, the next rise is shared
  between the steps, `counted` says how many steps have a count of their own, a chapter that begins or ends on a shared one
  says "About", and no such step is called the busiest. Only the same newest commit at both ends makes a silence.
- A search for an area's first commit can fail there (chromium/chromium answers 500 after 8 seconds). The story is then told without that moment.
- A commit dated on the first day of 1970 comes from a clock that was never set (mozilla-firefox/firefox has two), so the story begins with the next one.

"Send this island" hands on `/story/<owner>/<name>?i=<code>`. The code (153 characters, `lib/story/outline.ts`) is the
outline of the island and nothing else. The preview picture, `/story/<owner>/<name>/picture.png?i=<code>`, is drawn by the
Worker from the address alone, with no request to GitHub. Anybody can write such a link by hand, so the picture
holds no number and no date. The same picture is offered as Markdown for a README; it keeps the shape of the day the repository was read. The page itself always reads the repository again. These pages are `noindex`,
because the server cannot know whether a repository exists.

## The owner's words

`--story FILE` (or "Add your own words" on the page, once an island is open) adds the entries of a
`commitatlas-story` export, or of the `commitatlas-story-history` file behind it
([STORY_EXPORT.md](./STORY_EXPORT.md)). They become moments with the origin `declared` and are shown as
"Written by the owner". `packages/core/src/story-declared.ts` holds the rules:

- The story must name the same repository, and a source must be inside it. An entry without one is shown
  without a link. Entries the export marks `observed` are left out: Git already tells them.
- At most 12 are shown, milestones first, then releases, changes and notes. Entries outside the recorded
  days, or holding an `@`, are not shown. The recording says how many were added and how many were left out.
- An entry that opens the same commit or release as a moment from Git takes its place, except for the
  first and the latest commit. If the 24 moments are full, counts, areas and silences give way first.
- Rings, areas, chapters and counts never change: the owner's words are not evidence of work.

## Limitations

Each recording says them: read from Git up to the head on the as-of day; merge commits are not counted;
committer dates mean rebased or imported history can sit later than it was written; file changes measure
where work happened, not quality, effort or impact; a rename counts in both places.

## Proof

`packages/core/story-build.test.ts` covers the builder and checks every tracked recording against the
schema and size budget. `packages/static/tests/story-record.test.mjs` builds temporary Git repositories
with fixed dates.
