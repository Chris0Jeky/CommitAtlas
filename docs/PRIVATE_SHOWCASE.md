# Showing private work without leaking it

**Status: first implementation in [`showcase/`](../showcase/README.md), 2026-12-19.** It runs on the owner's
machine only. The hosted service and the Action still read public evidence only, without credentials.
This page is the contract the implementation must meet.

## The problem

A profile built only from public evidence understates anyone whose main work is private. The owner wants
visitors to see how much is being done, without showing code or anything internal.

## The rule

| May be shown, if the owner's level allows it | Never leaves the owner's machine |
| --- | --- |
| Number and timing of commits, merged pull requests, releases | Code and diffs |
| Main languages, sizes, project age | File and folder names, branch names |
| A project's name and one line, both approved by the owner | Commit messages, issue and pull request text |
| | Credentials, internal ids, release names of private projects |

## Three steps, one gate

1. **Collect**, on the owner's machine, with the owner's own sign-in. The collector asks for names,
   descriptions, dates, counts, sizes, languages and release tags. It never requests code, paths, branches,
   messages or issue and pull request text. What is never fetched cannot leak.
2. **Reduce** to one small file, `commitatlas.showcase/1`, using the owner's levels. The levels file holds
   private names, so it stays outside every public repository. Projects are keyed by GitHub's id, so a
   rename cannot reset a level.
3. **Draw.** The renderer reads the reduced file and its fonts. It is blocked from opening the
   collected data, starting a program or using the network. That block catches mistakes, not a hostile
   renderer; a real sandbox is better where one is available.

Every run draws from a freshly reduced file into an empty folder, so a picture from before a level change
cannot survive. The **gate** runs on that folder, before it replaces the old one and before anything is
committed or uploaded. The public service only ever
receives finished files. It never holds a token that can read a private repository.

## Levels

| Level | Visitors see | Adds to totals |
| --- | --- | --- |
| `excluded` | Nothing. For work that is not the owner's. | No |
| `hidden` | Nothing | No |
| `counted` | "One of N private projects" | Roughly, together with the others |
| `named` | Approved name and approved line | Roughly, together with the others |
| `card` | Also its own activity and release count | Exactly |

- The product default for a private project is `hidden`. An owner may set their own default to `counted`.
  No default may show a name.
- A level applies to one project. Changing it never changes another project's name, line or card. In the rough number it
  counts from the next block on.
- A private project has a link only if the owner lists one. The page's own words and links also come from the levels file.
- The public line is the text in the levels file. The description on GitHub is never copied.
- Merged changes are pull requests the owner opened. Those of other people and of bots are left out.
- An unknown level or setting, a listed project id that GitHub did not return, a named private project without an approved name, a missing file for a project that is
  counted or shown, or old data stops the run. A new project takes the default.
- Private projects without a card reach the page through one rough number only: see the next section. Fewer than
  three of them are left out of every number.
- The activity by hour is rounded to two significant digits and covers whole calendar weeks. No language is published.
- A repository forked from an excluded owner is excluded by rule. A re-uploaded copy has no such link, so it must be listed by hand.
- Commits made by a timer are not work. The owner's config can set the date from which a project's commits count.
  The profile repository itself is left out, because the daily upload would count as work.

## The one rough number

Exact totals undo the levels. With invented numbers: the page says 5,214 merged changes. The public projects say 3,100 on
GitHub and the private cards say 1,950, so 164 are left for the private projects without a card. If only one of them is
listed by name, those 164 are its own. If the next day's total is 5,221 and the open projects account for 4 of the 7
new ones, somebody merged 3 private changes that day. The same subtraction works on hours, weeks and percentages.

So every number on the page is a sum of two parts:

- **The open part**: public projects and private cards. Their numbers are on GitHub or on the page anyway.
- **The rest**: private projects that are `counted` or `named`, taken together. `pool()` in `snapshot.py` is the only way
  out for them. It publishes how many worked in the year, and their commits and merged changes in 13 blocks of four weeks.

A block's number is zero unless three projects took part, counts the largest project for no more than all the others
together, and keeps one significant digit; below ten it is zero. Blocks lie on a fixed grid and appear only when they are over.
A project worked in the year when it has a commit or a merged change in it; the same rule holds for the open part.
A block that was sent is kept in `sent.json` beside the levels and used again as it was, so nothing about the rest changes from one
day to the next until a new block appears: not when old commits arrive late, not when a level changes. Without that
file, or with one older than the page that was sent last, the upload stops, also when the page was replaced or taken back since: the
commits in the profile repository tell. When a push fails, the next run looks whether its commit arrived. If not, nobody saw
the new block and it is worked out again with the levels of that day. The rest is left out of the hours, the
percentage at night, the last seven and fourteen days, the releases and the projects active lately; the page says so.
Totals that contain the rough part are rounded to three digits.

What a reader can still work out about the rest is therefore exactly this: the number of projects that worked in the year
and 26 one-digit numbers, for all of them together. The swap test below checks it on every run. A project larger than all the
others together counts only in part, so the total for the year can be too low. With only three projects in the rest, a number above zero says that all three worked in that block.

## The gate

Text search alone is not enough, because the drawings turn words into outlines. Three checks, all required:

1. **Swap test.** Replace every private name, description, id and release tag that the levels do not
   approve with nonsense, and give `hidden` and `excluded` projects different numbers everywhere. Give the projects behind the rough
   number another year: other projects do the work, in other amounts, on other days and hours, so that only the published
   one-digit numbers still fit, and blocks sent before hold anything at all. One time the silent projects are not there, and a new
   empty project is. Reduce again. The result must be byte for byte the same.
2. **Shape test.** The reduced file may hold only known fields of known types, and free text only where
   the owner approved it or it is already public.
3. **Text scan** of every finished file, including its file name, titles, descriptions and the README, for private
   names, any four words in a row of a private description, private release names, ids, drive and home paths, commit hashes, branch names, file names and key-like strings.
   Names and lines of projects that are no longer shown count as private. No files, or a kind of file the
   scan cannot read, is a failure.

Words drawn as outlines cannot be searched. They are covered because the drawing code reads only the
reduced file, which has passed checks 1 and 2, and whose names, lines and page words the scan also reads.

The gate reports the kind of problem and the file, never the private text. Its own tests use made-up
projects and include a reducer that leaks on purpose, so a gate that stops working fails the suite.

## What this does not prevent

- **Subtraction, of the amount.** Totals minus public work and cards gives the rough amount of the other private work
  together. That is the point of the feature.
- **Cards.** A private project with a card shows exact numbers for each day of the last fourteen. Totals and hours minus public
  numbers give what the cards do together, and in a whole week when only one of them was active its hours of the day.
  Someone who keeps every page has the numbers for every day since the first one.
- **Level changes.** A project that gets a name, a card or no place at all does so on a day everybody can see. Its work moves no
  block that was sent. It does count, or stop counting, in the next block, together with everything else that happened in it,
  and the number of projects can go up or down by one then. Giving a card to one project of a group of three leaves two:
  whoever keeps the old pages can take its exact numbers from the old rough ones. Work that was sent stays in the total for the
  year, so a project that is hidden later still counts in it, and one that gets a card or becomes public is counted twice until
  those blocks are a year old.
- **GitHub's own count.** With "Include private contributions on my profile" switched on, GitHub shows visitors an exact number of
  private contributions for each month, and counts them in each day of the calendar, hidden and excluded projects included.
  Take the cards away from that and the rest is much less rough than on this page. Only the owner can switch it off, in GitHub's settings.
- **Rhythm.** Activity by hour and by week shows roughly when the owner is awake or away.
- **The time of the upload.** The commit carries only the day, but GitHub shows when it was pushed.
- **History.** Git and caches keep old pictures. Moving a project from `named` to `hidden` stops new
  pictures from naming it and does not erase the old ones.
- **Arithmetic mistakes.** The gate proves that no private text gets out and that hidden projects change nothing. It does
  not check sums of projects that are meant to count. The unit tests do that.
- **The owner's own words.** An approved name or line is published as written, whatever it mentions. A private version
  number such as `v1.2` is not searched for, because such numbers are everywhere; the swap test covers it.
- **Local logs.** `status.json` and the run's output stay on the owner's machine and can hold an internal id.

## Before the first publication

Two reviews of the private-data path, one from another vendor. Then the owner approves the first published set.

The Developer Lens C1 projections (Q-9) are a separate contract and stay off.
