"""Private side, step 2: raw counts + the owner's levels -> published.json, the only file the drawings may read.

Levels: excluded (not the owner's work, dropped before anything is summed), hidden (no trace),
counted (adds to totals, no name and no row of its own), named (name + the owner's own line),
card (named, plus its own activity and releases).
Public repositories are public already and count as card. An unknown private repository takes the default.

Every number is a sum of two parts. The open part comes from public projects and private cards, whose own numbers are on
the page anyway. The rest, private projects that are counted or named, comes in through pool() and nowhere else. Whatever
a reader subtracts from whatever, all that is left of the rest is what pool() published.
"""
import collections, datetime as dt, json, os, re
from zoneinfo import ZoneInfo

LEVELS = ("excluded", "hidden", "counted", "named", "card")
MIN_GROUP = 3   # fewer projects than this never make a number together
BLOCK, BLOCKS = 28, 13  # the rest is published in four-week blocks, 52 weeks of them
GRID = dt.date(2024, 1, 1)  # every block starts a whole number of blocks from here, so its number does not move from day to day


def rough(v, digits):
    """Only so many significant digits, the others zero. A half goes up."""
    unit = 10 ** max(0, len(str(v)) - digits); return (v + unit // 2) // unit * unit


def together(parts):
    """One number for several projects: nothing unless three took part, the largest counts for no more than all the others,
    one digit is left, and nothing below ten is said: a three would mean three projects with one each."""
    parts = sorted(x for x in parts if x)
    if len(parts) < MIN_GROUP: return 0
    total = sum(parts[:-1]) + min(parts[-1], sum(parts[:-1])); return rough(total, 1) if total >= 10 else 0


def block_ends(end):
    """The last days of the 13 whole blocks before `end`, oldest first."""
    last = GRID + dt.timedelta(days=((end - GRID).days + 1) // BLOCK * BLOCK - 1)
    return [last - dt.timedelta(days=BLOCK * i) for i in range(BLOCKS - 1, -1, -1)]


def pool(rest, end, sent):
    """The only way out for private projects without a card. `rest`: the commit days and the merge days of each one.
    A block is worked out once, when it is over, and then stays as it was sent (`sent`, see remember()). So neither old commits
    that arrive late nor a project that joins or leaves can move a number that a reader has already seen."""
    ends = block_ends(end); last = ends[-1]; keep = [sent.get(d.isoformat(), {}) for d in ends]
    def blocks(kind):
        per = [[0] * BLOCKS for _ in rest]
        for own, x in zip(per, rest):
            for d in x[kind]:
                i = BLOCKS - 1 - (last - d).days // BLOCK
                if d <= last and i >= 0: own[i] += 1
        for i, own in enumerate(per):
            if any(own): active.add(i)
        return [k.get(kind, together(x)) for k, x in zip(keep, zip(*per) if per else [()] * BLOCKS)]
    active = set(); out = {"to": last.isoformat(), "commits": blocks("commits"), "merged": blocks("merged")}
    out["projects"] = keep[-1].get("projects", len(active)); return out if out["projects"] >= MIN_GROUP else None


def remember(pub, sent):
    """What the page says about the rest, block by block, for the next runs. It holds nothing that is not on the page."""
    ends = [d.isoformat() for d in block_ends(dt.date.fromisoformat(pub["to"]))]; u = pub["unnamed"]
    now = {d: {k: u[k][i] if u else 0 for k in ("commits", "merged")} for i, d in enumerate(ends)}; now[ends[-1]]["projects"] = u["projects"] if u else 0
    return {**now, **sent}


def check_levels(meta, levels):
    """Fail closed. Messages never say which project."""
    if levels["default"] not in ("excluded", "hidden", "counted"): raise ValueError("the default level may not show a name")
    if meta.get("version") != 2: raise ValueError("the data was collected by another version")
    if set(levels) - {"default", "excluded_owners", "projects", "profile", "timezone", "send"} or set(levels.get("profile", {})) - {"intro", "how", "lead", "place", "links", "tiles"}: raise ValueError("levels.json has an unknown setting")
    if levels.get("timezone", "UTC") != "UTC" and not levels.get("profile", {}).get("place"): raise ValueError("levels.json sets a timezone but no place, so the page would name the wrong one")
    if set(levels["projects"]) - {r["id"] for r in meta["repos"]}: raise ValueError("levels.json lists a project id that GitHub did not return")
    for e in levels["projects"].values():
        if set(e) - {"level", "name", "line", "link", "count_from", "common_word"} or ("level" in e and e["level"] not in LEVELS): raise ValueError("levels.json has an unknown setting or level")
        if "count_from" in e and dt.date.fromisoformat(e["count_from"]).isoformat() != e["count_from"]: raise ValueError("a date in levels.json is not written as YYYY-MM-DD")
    for r in meta["repos"]:
        if r["isPrivate"] and level_of(r, levels) in ("named", "card") and not (levels["projects"].get(r["id"], {}).get("name") or "").strip():
            raise ValueError("a named private project has no approved name")


def level_of(repo, levels):
    parent = (repo.get("parent") or {}).get("owner", {}).get("login")
    if parent in levels["excluded_owners"]:
        return "excluded"
    if not repo["isPrivate"] and repo["name"].lower() == re.sub(r"(\.git)?/*$", "", levels.get("send", {}).get("repository", "")).split("/")[-1].lower():
        return "hidden"  # the page itself: its daily upload is not work
    entry = levels["projects"].get(repo["id"], {})
    lv = entry.get("level") or ("card" if not repo["isPrivate"] else levels["default"])
    if lv not in LEVELS:
        raise ValueError("unknown level")  # fail closed, and say nothing about which project
    return "hidden" if repo["isFork"] and lv != "excluded" else lv


def profile_of(levels):
    """The owner's own words for the page. Everything here is public by choice."""
    p = levels.get("profile", {})
    return {"intro": p.get("intro", ""), "how": p.get("how", ""), "lead": p.get("lead", ""), "place": p.get("place", "UTC"),
            "links": [[str(a), str(b)] for a, b in p.get("links", [])], "tiles": [str(x) for x in p.get("tiles", [])]}


def link_of(repo, login, levels):
    """A public project opens its repository. A private one opens only a page the owner listed."""
    return levels["projects"].get(repo["id"], {}).get("link") or ("" if repo["isPrivate"] else f"https://github.com/{login}/{repo['name']}")


def build(raw, levels, today, sent=None):
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    check_levels(meta, levels); tz = ZoneInfo(levels.get("timezone", "UTC"))
    when = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(tz)
    end = today - dt.timedelta(days=1)            # complete days only
    if when(meta["collectedAt"]).date() <= end: raise ValueError("the collected data is older than the window")
    start = end - dt.timedelta(days=363)          # 52 whole weeks
    day = lambda d: (d - start).days
    monday = end - dt.timedelta(days=(end.weekday() + 1) % 7 + 363)  # the hours: 52 whole calendar weeks, so two days in a row do not give the hours of one day
    hours = [[0] * 24 for _ in range(52)]; cards, named, rest = [], [], []
    tot = collections.Counter({k: 0 for k in ("commits", "merged", "week", "releases", "active", "active30")})
    for r in meta["repos"]:
        lv = level_of(r, levels)
        if lv in ("excluded", "hidden"):
            continue
        path = os.path.join(raw, "repos", r["id"] + ".json")
        with open(path, encoding="utf-8") as f: data = json.load(f)  # a missing file stops the run: unknown is not zero
        entry = levels["projects"].get(r["id"], {})
        # Commits made by a timer are not work: leave them out from before the date the owner's config gives.
        since = entry.get("count_from", ""); data["commits"] = [c for c in data["commits"] if not since or when(c[0]).date().isoformat() >= since]
        item = {"name": entry.get("name") or r["name"], "private": r["isPrivate"],
                # A private project shows only a line the owner wrote or approved here, never the one on GitHub.
                "line": entry.get("line") or ("" if r["isPrivate"] else r["description"] or ""), "link": link_of(r, meta["login"], levels)}
        if lv == "named": named.append(item)
        if r["isPrivate"] and lv != "card":
            rest.append({"commits": [when(c[0]).date() for c in data["commits"]], "merged": [when(b).date() for _, b in data["merged"]]}); continue
        weeks = [0] * 52; recent = [0] * 14; n = 0; last = -1
        for stamp, _ in data["commits"]:
            t = when(stamp); i = day(t.date())
            if 0 <= i < 364:
                n += 1; last = max(last, i); weeks[i // 7] += 1
                if i >= 350: recent[i - 350] += 1
            if 0 <= (h := (t.date() - monday).days) < 364: hours[h // 7][t.hour] += 1
        year = [i for i in (day(when(b).date()) for _, b in data["merged"]) if 0 <= i < 364]
        week = sum(i >= 357 for i in year); month = sum(i >= 336 for i in year)
        rel = [when(x["publishedAt"]) for x in r["releases"]["nodes"] if x["publishedAt"] and not x["isDraft"]]
        if len(r["releases"]["nodes"]) < r["releases"]["totalCount"]: raise ValueError("more releases than were collected")
        rel_year = [x for x in rel if 0 <= day(x.date()) < 364]
        last = max([last, *year])  # work is a commit or a merged change, here and in pool(): a page that counts the one must count the project
        tot.update(commits=n, merged=len(year), week=week, releases=len(rel_year), active=last >= 0, active30=last >= 334)
        if lv != "card": continue  # a public project the owner gave no card: only in the totals
        item.update(commits=n, merged=len(year), week=week, month=month, weeks=weeks, recent=recent,
                    born=when(r["createdAt"]).date().isoformat(),
                    released=len(rel_year), release_weeks=sorted({day(x.date()) // 7 for x in rel_year}),
                    quiet_days=363 - last if last >= 0 else None)
        cards.append(item)
    group = pool(rest, end, sent or {})
    if group:
        for k in ("commits", "merged"): tot[k] = rough(tot[k] + sum(group[k]), 3)
        tot["active"] += group["projects"]
    return {"schema": "commitatlas.showcase/1", "profile": profile_of(levels), "from": start.isoformat(), "to": end.isoformat(),
            "totals": dict(tot), "hours": [[rough(x, 2) for x in w] for w in hours],
            "cards": sorted(cards, key=lambda c: -c["commits"]), "named": sorted(named, key=lambda c: c["name"].lower()), "unnamed": group}
