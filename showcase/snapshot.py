"""Private side, step 2: raw counts + the owner's levels -> published.json, the only file the drawings may read.

Levels: excluded (not the owner's work, dropped before anything is summed), hidden (no trace),
counted (adds to totals, no name and no row of its own), named (name + the owner's own line),
card (named, plus its own activity, languages, releases).
Public repositories are public already and count as card. An unknown private repository takes the default.
"""
import collections, datetime as dt, json, os, re, statistics
from zoneinfo import ZoneInfo

LEVELS = ("excluded", "hidden", "counted", "named", "card")
MIN_GROUP = 3  # fewer unnamed projects than this are folded into the total and never described as a group


def rough(v):
    """Two significant digits: enough for a picture, too coarse to read one quiet project out of a group."""
    return v if v < 100 else round(v, 2 - len(str(v)))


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


def build(raw, levels, today):
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    check_levels(meta, levels); tz = ZoneInfo(levels.get("timezone", "UTC"))
    when = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(tz)
    end = today - dt.timedelta(days=1)            # complete days only
    if when(meta["collectedAt"]).date() <= end: raise ValueError("the collected data is older than the window")
    start = end - dt.timedelta(days=363)          # 52 whole weeks
    day = lambda d: (d - start).days
    days = [0] * 364; hours = [[0] * 24 for _ in range(52)]
    touched = collections.defaultdict(set)
    langs = collections.Counter(); users = collections.Counter(); unnamed_in = collections.Counter(); cards, named = [], []
    group = {"projects": 0, "active": 0, "weeks": [0] * 52, "recent": [0] * 14, "merged": 0, "commits": 0, "month": 0, "week": 0}
    tot = collections.Counter(); spans = []; lanes = []
    for r in meta["repos"]:
        lv = level_of(r, levels)
        if lv in ("excluded", "hidden"):
            continue
        path = os.path.join(raw, "repos", r["id"] + ".json")
        with open(path, encoding="utf-8") as f: data = json.load(f)  # a missing file stops the run: unknown is not zero
        entry = levels["projects"].get(r["id"], {})
        # Commits made by a timer are not work: leave them out from before the date the owner's config gives.
        since = entry.get("count_from", ""); data["commits"] = [c for c in data["commits"] if not since or when(c[0]).date().isoformat() >= since]
        weeks = [0] * 52; recent = [0] * 14; n = 0; last = -1
        for stamp, _ in data["commits"]:
            t = when(stamp); i = day(t.date())
            if 0 <= i < 364:
                n += 1; last = max(last, i); days[i] += 1; weeks[i // 7] += 1; hours[i // 7][t.hour] += 1; touched[i].add(r["id"])
                if i >= 350: recent[i - 350] += 1
        merged = [(when(a), when(b)) for a, b in data["merged"]]
        year = [(a, b) for a, b in merged if 0 <= day(b.date()) < 364]
        week = sum(day(b.date()) >= 357 for _, b in year); month = sum(day(b.date()) >= 336 for _, b in year)
        rel = [when(x["publishedAt"]) for x in r["releases"]["nodes"] if x["publishedAt"] and not x["isDraft"]]
        if len(r["releases"]["nodes"]) < r["releases"]["totalCount"]: raise ValueError("more releases than were collected")
        rel_year = [x for x in rel if 0 <= day(x.date()) < 364]
        spans += [(b - a).total_seconds() / 3600 for a, b in year]; lanes += year
        tot.update(commits=n, merged=len(year), week=week, month=month, releases=len(rel_year), projects=1, active=bool(n),
                   active30=last >= 334, private=r["isPrivate"])
        edges = r["languages"]["edges"]
        if edges and n:
            langs[edges[0]["node"]["name"]] += n; users[edges[0]["node"]["name"]] += 1; unnamed_in[edges[0]["node"]["name"]] += r["isPrivate"] and lv in ("counted", "named")
        if lv == "counted" and not r["isPrivate"]: continue  # a public project without a card: in the totals, not in the private group
        if lv == "counted":
            group["projects"] += 1; group["active"] += bool(n); group["merged"] += len(year); group["commits"] += n
            group["month"] += month; group["week"] += week
            for key, own in (("weeks", weeks), ("recent", recent)): group[key] = [a + b for a, b in zip(group[key], own)]
            continue
        item = {"name": entry.get("name") or r["name"], "private": r["isPrivate"],
                # A private project shows only a line the owner wrote or approved here, never the one on GitHub.
                "line": entry.get("line") or ("" if r["isPrivate"] else r["description"] or ""), "link": link_of(r, meta["login"], levels)}
        if lv == "named":
            named.append(item); continue
        item.update(commits=n, merged=len(year), week=week, month=month, weeks=weeks, recent=recent,
                    language=edges[0]["node"]["name"] if edges else None, born=when(r["createdAt"]).date().isoformat(),
                    released=len(rel_year), release_weeks=sorted({day(x.date()) // 7 for x in rel_year}),
                    quiet_days=max(0, 363 - last) if n else None)
        if not r["isPrivate"]:
            tags = [x["tagName"] for x in r["releases"]["nodes"] if x["publishedAt"] and not x["isDraft"]]
            item["latest"] = tags[0] if tags else None
        cards.append(item)
    # A language that only one or two projects use would describe one that is unnamed, or named without a card.
    for name in [x for x in langs if unnamed_in[x] and users[x] < MIN_GROUP]: langs["Other"] += langs.pop(name)
    if group["projects"] < MIN_GROUP:
        group = None
    else:
        group = {k: [rough(x) for x in v] if isinstance(v, list) else v if k in ("projects", "active") else rough(v) for k, v in group.items()}
    ev = sorted([(a, 1) for a, _ in lanes] + [(b, -1) for _, b in lanes]); cur = top = 0
    for _, s in ev:
        cur += s; top = max(top, cur)
    per = sorted(len(touched[i]) for i in range(274, 364)); streak = 0
    for v in reversed(days):
        if not v: break
        streak += 1
    return {"schema": "commitatlas.showcase/0", "profile": profile_of(levels), "from": start.isoformat(), "to": end.isoformat(),
            "totals": {k: int(v) for k, v in tot.items()}, "hours": [[rough(x) for x in w] for w in hours],
            "streak": streak, "projects_per_day": per[len(per) // 2], "most_open_at_once": top,
            "median_hours_to_merge": round(statistics.median(spans), 1) if spans else None,
            "languages": langs.most_common(8), "cards": sorted(cards, key=lambda c: -c["commits"]), "named": named, "unnamed": group}

