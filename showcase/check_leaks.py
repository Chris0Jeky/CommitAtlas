"""Fails if anything private could have reached a published file. Prints counts and kinds, never the private text.

1. Swap test: every private string is replaced with nonsense, hidden or excluded projects get other numbers, and private
   projects without a card get another year of work that agrees only with the rough numbers on the page.
   published.json must come out byte for byte the same, so nobody can read more from it than those rough numbers. This also covers words drawn as outlines, which no text search sees.
2. Shape test: published.json may hold only known fields, and free text only in approved places.
3. Text scan of the finished files: private names, descriptions, paths, hashes, addresses and key-like strings.
"""
import copy, datetime as dt, functools, html, json, os, random, re, shutil, tempfile
from zoneinfo import ZoneInfo
import snapshot
dump = lambda o: json.dumps(o, sort_keys=True)


def swap(meta, levels, seed, recent):
    """The same projects with every private text and id replaced, and silent projects given other facts throughout."""
    r = random.Random(seed); junk = lambda: "zq" + "".join(r.choice("bcdfghjklmnpqrstvwxyz") for _ in range(14))
    out = copy.deepcopy(meta); lv2 = copy.deepcopy(levels); silent, ids = set(), {}
    for x in out["repos"]:
        lv = snapshot.level_of(x, levels)
        if not x["isPrivate"] and lv not in ("hidden", "excluded"): continue
        old = x["id"]; x["id"] = ids[old] = junk()
        if old in lv2["projects"]: lv2["projects"][x["id"]] = lv2["projects"].pop(old)
        x["name"], x["description"] = junk(), junk()
        if not x["isPrivate"]: lv2["projects"].setdefault(x["id"], {})["level"] = lv  # it may be silent because of its name
        for rel in x["releases"]["nodes"]: rel["tagName"] = junk()
        if lv != "card":
            if lv in ("hidden", "excluded"): silent.add(old)
            x["languages"]["edges"] = [{"size": 9, "node": {"name": junk()}}]; x["createdAt"] = x["pushedAt"] = "2001-01-01T00:00:00Z"
            x["releases"] = {"totalCount": x["releases"]["totalCount"] + 3, "nodes": [{"publishedAt": recent, "isDraft": False, "tagName": junk()}] * (len(x["releases"]["nodes"]) + 3)}
            for k in ("closed", "issues"): x[k]["totalCount"] += r.randint(1, 999)
            x["stargazerCount"] += r.randint(1, 999); x["isArchived"] = not x["isArchived"]
    return out, lv2, silent, ids


GRID, BLOCK, BLOCKS = dt.date(2024, 1, 1), 28, 13  # the agreed grid, written here again on purpose: a reducer with a finer one must fail


def behind(rough, people, r):
    """Made-up numbers for one block, one for each project, that must be published as `rough`: the others make half of it, and the
    largest makes the other half or any amount more. Zero stands for up to two projects with any amount of work."""
    if not rough: return {x: r.randint(1, 400) for x in r.sample(people, min(len(people), r.randint(0, 2)))}
    half = r.randint(-(-rough * 48 // 100), rough * 52 // 100); top, *who = r.sample(people, r.randint(3, min(len(people), half + 1))); own = dict.fromkeys(who, 1)
    for x in r.choices(who, k=half - len(who)): own[x] += 1
    return {**own, top: half + r.choice((0, r.randint(1, 9 * half)))}


def others(pub, rest, today, tz, r, sent):
    """Another year for the private projects without a card: other projects did the work, on other days and at other hours, in other
    amounts, and nobody knows what they did since the last published block. Only the new numbers the page gives for them are the
    same. In a block that was sent before, they did anything at all."""
    group = pub["unnamed"]; last = GRID + dt.timedelta(days=(today - GRID).days // BLOCK * BLOCK - 1); year = {x: {"commits": [], "merged": []} for x in rest}
    first = lambda i: last - dt.timedelta(days=BLOCK * (BLOCKS - i) - 1); done = lambda i: (first(i) + dt.timedelta(days=BLOCK - 1)).isoformat() in sent
    stamp = lambda first, days: dt.datetime.combine(first + dt.timedelta(days=r.randrange(days)), dt.time(r.randrange(24), r.randrange(60)), tz).astimezone(dt.timezone.utc).isoformat()
    def work(x, kind, count, first, days):
        for _ in range(count): at = stamp(first, days); year[x][kind].append([at, 0] if kind == "commits" else [at, at])
    free = done(BLOCKS - 1); people = r.sample(rest, r.randint(0, len(rest)) if free else group["projects"] if group else min(len(rest), r.randint(0, 2)))
    for _ in range(50):
        plan = {(k, i): {x: r.randint(1, 60) for x in r.sample(people, r.randint(0, len(people)))} if done(i) else behind(group[k][i] if group else 0, people, r) for k in ("commits", "merged") for i in range(BLOCKS)}
        if free or not group: break
        for x in people:  # everyone who counts as a project did something
            swap = [] if any(x in own for own in plan.values()) else [(own, y) for own in plan.values() for y in own if sum(y in o for o in plan.values()) > 1]
            if swap: own, y = r.choice(swap); own[x] = own.pop(y)
        if set().union(*plan.values()) == set(people): break
    else: raise ValueError("no other projects fit what is published")
    for (kind, i), own in plan.items():
        for x, count in own.items(): work(x, kind, count, first(i), BLOCK)
    for x in rest:
        for kind in ("commits", "merged"):
            if last < today: work(x, kind, r.choice((0, r.randint(1, 90))), last + dt.timedelta(days=1), (today - last).days)
            work(x, kind, r.randint(0, 90), last - dt.timedelta(days=BLOCK * BLOCKS + 400), 400)
    return year


def swap_test(raw, levels, today, build=snapshot.build, sent=None):
    build = functools.partial(build, sent=sent) if sent else build; pub = build(raw, levels, today); real = dump(pub); tz = ZoneInfo(levels.get("timezone", "UTC"))
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    rest = [x["id"] for x in meta["repos"] if x["isPrivate"] and snapshot.level_of(x, levels) in ("counted", "named")]
    for seed in (1, 2, 3):
        fake, lv2, silent, ids = swap(meta, levels, seed, f"{today - dt.timedelta(days=3)}T10:00:00Z")
        try: year = others(pub, rest, today, tz, random.Random(seed), sent or {})
        except ValueError as e: return [f"swap test: {e}"]
        for x in rest: lv2["projects"].get(ids[x], {}).pop("count_from", None)
        if seed == 1:  # as if the silent projects did not exist
            fake["repos"] = [x for x in fake["repos"] if x["id"] not in {ids[y] for y in silent}]
            for y in silent: lv2["projects"].pop(ids[y], None)
        quiet = {**copy.deepcopy(meta["repos"][0]), "id": f"zqquiet{seed}", "name": f"zqquiet{seed}", "isPrivate": True, "isFork": False, "parent": None}
        if seed == 2: fake["repos"].append(quiet); lv2["projects"][quiet["id"]] = {"level": "counted"}; year[quiet["id"]] = {"commits": [], "merged": []}  # and one new project where nothing happened yet
        with tempfile.TemporaryDirectory() as t:
            os.mkdir(os.path.join(t, "repos"))
            with open(os.path.join(t, "repos.json"), "w", encoding="utf-8") as f: json.dump(fake, f)
            for x in meta["repos"] + [quiet] * (seed == 2):
                src = os.path.join(raw, "repos", x["id"] + ".json"); dst = os.path.join(t, "repos", ids.get(x["id"], x["id"]) + ".json")
                if x["id"] in silent:
                    with open(dst, "w", encoding="utf-8") as f: json.dump({"commits": [[f"{today - dt.timedelta(days=3)}T10:00:00Z", 0]] * (777 * (seed == 3)), "merged": [[f"{today - dt.timedelta(days=4)}T10:00:00Z", f"{today - dt.timedelta(days=3)}T10:00:00Z"]] * (77 * (seed == 3))}, f)
                elif x["id"] in year:
                    with open(dst, "w", encoding="utf-8") as f: json.dump(year[x["id"]], f)
                elif os.path.exists(src): shutil.copy(src, dst)
            if dump(build(t, lv2, today)) != real: return ["swap test: published data changes when private text, a hidden project or the work inside the rough private numbers changes"]
    return []


INT, TEXT, DATE, ONE = "int", "text", "date", "one digit"
CARD = {"name": TEXT, "line": TEXT, "link": "link", "private": "bool", "commits": INT, "merged": INT, "week": INT, "month": INT, "weeks": [INT, 52], "recent": [INT, 14],
        "born": DATE, "released": INT, "release_weeks": [INT, None], "quiet_days": "int?"}
SHAPE = {"schema": "const", "profile": {"intro": TEXT, "how": TEXT, "lead": TEXT, "place": TEXT, "links": [[TEXT, 2], None], "tiles": [TEXT, None]}, "from": DATE, "to": DATE,
         "totals": {k: INT for k in ("commits", "merged", "week", "releases", "active", "active30")}, "hours": [[INT, 24], 52],
         "cards": [CARD, None], "named": [{"name": TEXT, "line": TEXT, "link": "link", "private": "bool"}, None],
         "unnamed": {"projects": INT, "to": DATE, "commits": [ONE, BLOCKS], "merged": [ONE, BLOCKS]}}


def fits(v, want):
    isint = type(v) is int and v >= 0
    if isinstance(want, dict): return isinstance(v, dict) and set(v) <= set(want) and all(fits(v[k], want[k]) for k in v)
    if isinstance(want, list): return isinstance(v, list) and want[1] in (None, len(v)) and all(fits(x, want[0]) for x in v)
    kinds = {"int": lambda: isint, "int?": lambda: v is None or isint, "one digit": lambda: isint and not str(v)[1:].strip("0"), "bool": lambda: type(v) is bool, "text": lambda: isinstance(v, str),
             "const": lambda: v == "commitatlas.showcase/1", "date": lambda: isinstance(v, str) and bool(re.fullmatch(r"\d{4}-\d\d-\d\d", v)), "link": lambda: isinstance(v, str) and (not v or bool(re.fullmatch(r"https://[^\s\"<>()\[\]\\]+", v)))}
    return kinds[want]()


def shape_test(pub, meta, levels):
    bad, ok = [], {}
    for x in meta["repos"]:
        e = levels["projects"].get(x["id"], {}); lv = snapshot.level_of(x, levels)
        if lv in ("named", "card"): ok[(e["name"] if x["isPrivate"] else e.get("name") or x["name"], x["isPrivate"])] = (e.get("line") or ("" if x["isPrivate"] else x["description"] or ""), lv, snapshot.link_of(x, meta["login"], levels))
    if set(pub) != set(SHAPE) or not all(fits(v, SHAPE[k]) for k, v in pub.items() if not (k == "unnamed" and v is None)): bad.append("shape: a field that is unknown or of the wrong kind")
    if pub["profile"] != snapshot.profile_of(levels) or any(not re.fullmatch(r"(?:https://|mailto:)[^\s\"<>()\[\]\\]+", b) for _, b in snapshot.profile_of(levels)["links"]): bad.append("shape: words or links on the page that the owner did not write")
    for where in ("cards", "named"):
        for c in pub[where]:
            want = ok.get((c["name"], c["private"]))
            if not want or c["line"] != want[0] or c.get("link") != want[2] or (want[1] == "card") != (where == "cards"): bad.append("shape: a name, line or level nobody approved")
    if pub["unnamed"] and pub["unnamed"].get("projects", 0) < 3: bad.append("shape: too few private projects behind one number")
    return bad


def enough_test(raw, meta, levels, pub, sent):
    """Counts again, from the collected data, who is behind each new rough number: at least three projects, and between them at least ten commits or merges."""
    u = pub["unnamed"]; tz = ZoneInfo(levels.get("timezone", "UTC")); who = {}; day = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(tz).date()
    if not u: return []
    for x in meta["repos"]:
        if not x["isPrivate"] or snapshot.level_of(x, levels) not in ("counted", "named"): continue
        with open(os.path.join(raw, "repos", x["id"] + ".json"), encoding="utf-8") as f: own = json.load(f)
        since = levels["projects"].get(x["id"], {}).get("count_from", "")
        for kind, at in (("commits", 0), ("merged", 1)):
            for e in own[kind]:
                d = day(e[at])
                if kind == "merged" or d.isoformat() >= since: who.setdefault((kind, (d - GRID).days // BLOCK), []).append(x["id"])
    last = (dt.date.fromisoformat(u["to"]) - GRID).days // BLOCK
    for kind in ("commits", "merged"):
        for i, v in enumerate(u[kind]):
            n = last - BLOCKS + 1 + i; behind = who.get((kind, n), [])
            if v and (GRID + dt.timedelta(days=BLOCK * (n + 1) - 1)).isoformat() not in sent and (len(set(behind)) < 3 or len(behind) < 10): return ["too little private work behind one rough number"]
    return []


PATTERNS = {"drive path": r"(?<![A-Za-z])[A-Za-z]:[\\/]{1,2}[A-Za-z]", "home path": r"/(?:Users|home)/", "commit hash": r"\b[0-9a-f]{40}\b", "key-like string": r"gh[pousr]_\w{20}|github_pat_|sk-[\w-]{20}|AKIA[0-9A-Z]{16}|-----BEGIN",
            "file name": r"\b[\w-]+\.(?:py|[jt]sx?|mjs|cs|rs|go|java|cpp|hpp|sql|env|ya?ml|toml|ps1|md|json|html|css|txt|csv|xlsx|docx|pdf|ipynb)\b", "branch name": r"\b(?:feat|fix|chore|codex|claude|docs)/[\w-]+"}


norm = lambda t: " ".join(re.findall(r"[^\W_]+", t.lower()))


def said_by_owner(pub):
    """Every word the page takes from a person. Some are only ever drawn as outlines, so they are searched here."""
    w = pub["profile"]; return [w["intro"], w["how"], w["lead"], w["place"], *w["tiles"], *sum(w["links"], [])] + [c[k] for c in pub["cards"] + pub["named"] for k in ("name", "line", "link")]


def scan(files, meta, levels, root="", said_words=()):
    bad = []; words = []
    if not files: return ["scan: no files to check"]
    shown = {(levels["projects"].get(x["id"], {}).get("name") or x["name"]).lower() for x in meta["repos"] if snapshot.level_of(x, levels) in ("named", "card")}
    tags = {y["tagName"] for x in meta["repos"] if not x["isPrivate"] for y in x["releases"]["nodes"]}
    said = [norm(levels["projects"].get(x["id"], {}).get("line") or ("" if x["isPrivate"] else x["description"] or "")) for x in meta["repos"] if snapshot.level_of(x, levels) in ("named", "card")]

    def phrases(kind, text):
        """Any four words in a row, or the whole text when it is shorter, unless an approved line says them too."""
        w = norm(text).split(); runs = {" ".join(w[i:i + 4]) for i in range(max(1, len(w) - 3))} - {""}
        return [(kind, re.compile(r"(?<![^\W_])" + re.escape(p).replace(r"\ ", r"[\W_]+") + r"(?![^\W_])", re.I)) for p in runs if not any(p in s for s in said)]
    whole = lambda t: re.compile(r"(?<![a-z0-9])" + re.escape(t) + r"(?![a-z0-9])", re.I)
    fine = " \n ".join(t for x in meta["repos"] if snapshot.level_of(x, levels) in ("named", "card") for e in [levels["projects"].get(x["id"], {})]
                       for t in (e.get("name") or ("" if x["isPrivate"] else x["name"]), e.get("line") or ("" if x["isPrivate"] else x["description"] or ""), snapshot.link_of(x, meta["login"], levels))) + " ".join(b for _, b in snapshot.profile_of(levels)["links"])
    for x in meta["repos"]:
        e = levels["projects"].get(x["id"], {}); withdrawn = e.get("level") in ("hidden", "excluded")  # also a public project the owner took off the page
        if not x["isPrivate"] and not withdrawn: continue
        seen = snapshot.level_of(x, levels) in ("named", "card")
        if x["name"].lower() not in shown and not e.get("common_word") and not (seen and whole(x["name"]).search(f'{e["name"]} {e.get("line", "")} {e.get("link", "")}')): words.append(("private name", whole(x["name"])))
        if not seen and e.get("name") and e["name"].lower() not in shown: words.append(("withdrawn name", whole(e["name"])))
        if not seen and e.get("line"): words += phrases("withdrawn line", e["line"])
        if x["description"]: words += phrases("private description", x["description"])
        words += [("private release name", whole(y["tagName"])) for y in x["releases"]["nodes"] if y["tagName"] not in tags and not re.fullmatch(r"v?[\d.]+", y["tagName"])]
        words.append(("private id", re.compile(re.escape(x["id"]))))
    words += [("excluded owner", whole(o)) for o in levels["excluded_owners"]] + [(k, re.compile(v)) for k, v in PATTERNS.items()]
    def found(t):
        """Looks at the text as written and as a reader sees it, without the escapes that hide a name from a search."""
        t = t.replace("assets/showcase/", ""); plain = html.unescape(html.unescape(re.sub(r"\\(?=[^A-Za-z0-9\s])", "", t)))
        return [kind for kind, rx in words if any(not (kind in ("file name", "branch name") and m.group() in fine) for s in {t, plain} for m in rx.finditer(s))]
    bad += [f"{kind} in the words on the page" for kind in found(" \n ".join(said_words))] if said_words else []
    for i, f in enumerate(sorted(files)):
        path = (os.path.relpath(f, root) if root else os.path.basename(f)).replace(os.sep, "/").replace("assets/showcase/", ""); bad += [f"{kind} in the name of file {i + 1}" for kind, rx in words if kind != "file name" and rx.search(path)]
        if not f.endswith((".svg", ".md")): bad.append("scan: a kind of file the check does not know"); continue
        with open(f, encoding="utf-8") as h: t = h.read()
        t = re.sub(r' (?:d|path)="[MmLlHhVvCcQqZz0-9 .,-]*"', "", t)  # outlines cannot be read here: the swap test and the fresh drawing cover them
        bad += [f"{kind} in file {i + 1}" for kind in found(t)]
    return bad


def gate(raw, levels, today, pub, folder, sent=None):
    """folder must have been drawn from pub just now, into an empty folder: see publish.py."""
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    bad = [] if dump(snapshot.build(raw, levels, today, sent)) == dump(pub) else ["the reduced file is not what the current levels produce"]
    files = [os.path.join(d, f) for d, _, fs in os.walk(folder) for f in fs]
    return bad + swap_test(raw, levels, today, sent=sent) + shape_test(json.loads(dump(pub)), meta, levels) + enough_test(raw, meta, levels, pub, sent or {}) + scan(files, meta, levels, folder, said_by_owner(pub))
