"""Fails if anything private could have reached a published file. Prints counts and kinds, never the private text.

1. Swap test: every private string is replaced with nonsense, and hidden or excluded projects also get other numbers.
   published.json must come out byte for byte the same. This also covers words drawn as outlines, which no text search sees.
2. Shape test: published.json may hold only known fields, and free text only in approved places.
3. Text scan of the finished files: private names, descriptions, paths, hashes, addresses and key-like strings.
"""
import collections, copy, datetime as dt, html, json, os, random, re, shutil, tempfile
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
        if lv in ("hidden", "excluded"):
            silent.add(old); x["languages"]["edges"] = [{"size": 9, "node": {"name": junk()}}]; x["createdAt"] = x["pushedAt"] = "2001-01-01T00:00:00Z"
            x["releases"] = {"totalCount": x["releases"]["totalCount"] + 3, "nodes": [{"publishedAt": recent, "isDraft": False, "tagName": junk()}] * (len(x["releases"]["nodes"]) + 3)}
            for k in ("closed", "issues"): x[k]["totalCount"] += r.randint(1, 999)
            x["stargazerCount"] += r.randint(1, 999); x["isArchived"] = not x["isArchived"]
    return out, lv2, silent, ids


def swap_test(raw, levels, today, build=snapshot.build):
    real = dump(build(raw, levels, today))
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    for seed in (1, 2):
        fake, lv2, silent, ids = swap(meta, levels, seed, f"{today - dt.timedelta(days=3)}T10:00:00Z")
        with tempfile.TemporaryDirectory() as t:
            os.mkdir(os.path.join(t, "repos"))
            with open(os.path.join(t, "repos.json"), "w", encoding="utf-8") as f: json.dump(fake, f)
            for x in meta["repos"]:
                src = os.path.join(raw, "repos", x["id"] + ".json"); dst = os.path.join(t, "repos", ids.get(x["id"], x["id"]) + ".json")
                if x["id"] in silent:
                    with open(dst, "w", encoding="utf-8") as f: json.dump({"commits": [[f"{today - dt.timedelta(days=3)}T10:00:00Z", 0]] * (777 + seed), "merged": [[f"{today - dt.timedelta(days=4)}T10:00:00Z", f"{today - dt.timedelta(days=3)}T10:00:00Z"]] * (77 + seed)}, f)
                elif os.path.exists(src): shutil.copy(src, dst)
            if dump(build(t, lv2, today)) != real: return ["swap test: published data changes when private text or a hidden project changes"]
    return []


INT, TEXT, DATE = "int", "text", "date"
CARD = {"name": TEXT, "line": TEXT, "link": "link", "private": "bool", "commits": INT, "merged": INT, "week": INT, "month": INT, "weeks": [INT, 52], "recent": [INT, 14], "language": "language",
        "born": DATE, "released": INT, "release_weeks": [INT, None], "quiet_days": "int?", "latest": "tag"}
SHAPE = {"schema": "const", "profile": {"intro": TEXT, "how": TEXT, "lead": TEXT, "place": TEXT, "links": [[TEXT, 2], None], "tiles": [TEXT, None]}, "from": DATE, "to": DATE, "streak": INT, "projects_per_day": INT, "most_open_at_once": INT, "median_hours_to_merge": "number",
         "totals": {k: INT for k in ("commits", "merged", "week", "month", "releases", "projects", "active", "active30", "private")}, "hours": [[INT, 24], 52],
         "languages": "languages", "cards": [CARD, None], "named": [{"name": TEXT, "line": TEXT, "link": "link", "private": "bool"}, None],
         "unnamed": {"projects": INT, "active": INT, "weeks": [INT, 52], "recent": [INT, 14], "merged": INT, "commits": INT, "month": INT, "week": INT}}


def fits(v, want, known):
    isint = type(v) is int and v >= 0
    if isinstance(want, dict): return isinstance(v, dict) and set(v) <= set(want) and all(fits(v[k], want[k], known) for k in v)
    if isinstance(want, list): return isinstance(v, list) and want[1] in (None, len(v)) and all(fits(x, want[0], known) for x in v)
    kinds = {"int": lambda: isint, "int?": lambda: v is None or isint, "number": lambda: v is None or type(v) in (int, float), "bool": lambda: type(v) is bool, "text": lambda: isinstance(v, str),
             "const": lambda: v == "commitatlas.showcase/0", "date": lambda: isinstance(v, str) and bool(re.fullmatch(r"\d{4}-\d\d-\d\d", v)), "link": lambda: isinstance(v, str) and (not v or bool(re.fullmatch(r"https://[^\s\"<>()\[\]\\]+", v))), "tag": lambda: v is None or isinstance(v, str),
             "language": lambda: v is None or (isinstance(v, str) and v in known),
             "languages": lambda: isinstance(v, (list, tuple)) and all(len(x) == 2 and (x[0] in known or x[0] == "Other") and type(x[1]) is int for x in v)}
    return kinds[want]()


def shape_test(pub, meta, levels):
    bad, ok, used = [], {}, []; tags = {y["tagName"] for x in meta["repos"] if not x["isPrivate"] for y in x["releases"]["nodes"]}
    for x in meta["repos"]:
        e = levels["projects"].get(x["id"], {}); lv = snapshot.level_of(x, levels)
        if lv in ("named", "card"): ok[(e["name"] if x["isPrivate"] else e.get("name") or x["name"], x["isPrivate"])] = (e.get("line") or ("" if x["isPrivate"] else x["description"] or ""), lv, snapshot.link_of(x, meta["login"], levels))
        if lv not in ("hidden", "excluded"): used += [(y["node"]["name"], lv == "card") for y in x["languages"]["edges"][:1]]
    count = collections.Counter(a for a, _ in used); known = {a for a, card in used if card or count[a] >= snapshot.MIN_GROUP}  # a rarer one would describe a project without a card
    if set(pub) != set(SHAPE) or not all(fits(v, SHAPE[k], known) for k, v in pub.items() if not (k == "unnamed" and v is None)): bad.append("shape: a field that is unknown or of the wrong kind")
    if pub["profile"] != snapshot.profile_of(levels) or any(not re.fullmatch(r"(?:https://|mailto:)[^\s\"<>()\[\]\\]+", b) for _, b in snapshot.profile_of(levels)["links"]): bad.append("shape: words or links on the page that the owner did not write")
    for where in ("cards", "named"):
        for c in pub[where]:
            want = ok.get((c["name"], c["private"]))
            if not want or c["line"] != want[0] or c.get("link") != want[2] or (want[1] == "card") != (where == "cards"): bad.append("shape: a name, line or level nobody approved")
            if c.get("latest") and not c["private"] and c["latest"] not in tags: bad.append("shape: a release name that is not public")
            if c["private"] and c.get("latest"): bad.append("shape: private release name")
    if pub["unnamed"] and pub["unnamed"]["projects"] < snapshot.MIN_GROUP: bad.append("shape: unnamed group too small")
    return bad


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


def gate(raw, levels, today, pub, folder):
    """folder must have been drawn from pub just now, into an empty folder: see publish.py."""
    with open(os.path.join(raw, "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    bad = [] if dump(snapshot.build(raw, levels, today)) == dump(pub) else ["the reduced file is not what the current levels produce"]
    files = [os.path.join(d, f) for d, _, fs in os.walk(folder) for f in fs]
    return bad + swap_test(raw, levels, today) + shape_test(json.loads(dump(pub)), meta, levels) + scan(files, meta, levels, folder, said_by_owner(pub))
