# Private showcase

Draws a GitHub profile page that also counts private work, without showing any of it by accident.
It runs on your own machine. Only finished, checked pictures and one README leave it.
The rules are in [docs/PRIVATE_SHOWCASE.md](../docs/PRIVATE_SHOWCASE.md).
The steps for the first upload, and the way back, are in [docs/SHOWCASE_GO_LIVE.md](../docs/SHOWCASE_GO_LIVE.md).

The page has three looks that take turns, one a day: a mountain range, engraved rings and living trails.
The other two fold out below. Every picture has light, dark, phone and still versions.

## Try it with made-up data

Needs Python 3.12 or newer.

```
pip install -r showcase/requirements.txt
python showcase/example.py demo
python showcase/publish.py demo 2026-03-01
```

The result is in `demo/out`. `python showcase/test_leaks.py` runs the tests.

## Use it

Make a private folder outside every repository, with a `levels.json`. `example.py` writes a complete one to copy from.

- `default`: the level of a private project you have not listed. It may not show a name.
- `projects`: by GitHub id, `level` (`excluded`, `hidden`, `counted`, `named` or `card`), and the public `name`, `line` and `link`.
  `common_word: true` says a private project's own name is an ordinary word, such as "archive", that may appear on the page.
  `count_from` leaves out commits before a date, for example commits made by a timer.
- `excluded_owners`: forks of these owners' projects are left out.
- `profile`: the words, links and first cards on the page. `send`: where to put it, and the public identity to commit with.

| Step | Command |
| --- | --- |
| Collect, with your own `gh` sign-in | `node showcase/collect.mjs FOLDER/raw` |
| Reduce, draw and check | `python showcase/publish.py FOLDER YYYY-MM-DD` |
| All of it, then upload | `python showcase/update.py FOLDER --send` |

The upload keeps the rough private numbers it sent in `FOLDER/sent.json`. Keep that file with the folder: they must never change later.

Run the last one once a day. Without `--send` it stops before the upload. The page changes in the rough private number only every four weeks. Any problem stops the run, the live
page stays as it was, and `FOLDER/status.json` says why. Each day uploads about 4 MB (measured), so a year of daily updates can reach 1.4 GB; refresh less often if that matters.

The fonts are under the SIL Open Font License; the licences are next to them.
