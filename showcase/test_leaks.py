"""Proves the leak check fails when it should. Made-up projects only."""
import datetime as dt, json, os, re, subprocess, sys, tempfile, unittest
from unittest import mock
import check_leaks as C, example, publish, snapshot, update
HERE = os.path.dirname(os.path.abspath(__file__))
TODAY = dt.date(2026, 3, 1)


def repo(i, private, **k):
    return {"id": f"R_{i}", "name": f"proj-{i}", "isPrivate": private, "isFork": False, "isArchived": False, "createdAt": "2025-06-01T00:00:00Z", "pushedAt": "2026-02-01T00:00:00Z", "description": f"About thing {i}",
            "parent": None, "issues": {"totalCount": 3}, "closed": {"totalCount": 2}, "stargazerCount": 0, "releases": {"totalCount": 1, "nodes": [{"publishedAt": "2026-01-05T00:00:00Z", "isDraft": False, "tagName": f"v{i}-codename"}]},
            "languages": {"edges": [{"size": 5, "node": {"name": "Python"}}]}, **k}


class Leaks(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); self.raw = self.t.name; os.mkdir(os.path.join(self.raw, "repos"))
        self.repos = [repo(0, False)] + [repo(i, True) for i in range(1, 8)] + [repo(8, True, parent={"owner": {"login": "other-org"}})]
        self.save()
        self.levels = {"default": "counted", "excluded_owners": ["other-org"], "projects": {"R_1": {"level": "named", "name": "Shown", "line": "Approved line."}, "R_2": {"level": "card", "name": "Full", "line": "Also approved."}, "R_3": {"level": "hidden"}}}

    def save(self, at="2026-03-01T06:00:00Z", commits=4):
        def put(v, *p):
            with open(os.path.join(self.raw, *p), "w", encoding="utf-8") as f: json.dump(v, f)
        put({"version": 2, "collectedAt": at, "version": 2, "repos": self.repos, "login": "someone"}, "repos.json")
        for x in self.repos: put({"commits": [["2026-02-10T09:00:00Z", 0]] * commits, "merged": [["2026-02-10T08:00:00Z", "2026-02-10T09:00:00Z"]]}, "repos", x["id"] + ".json")

    def drawn(self, text, name="x.svg"):
        d = tempfile.mkdtemp(dir=self.raw); os.makedirs(os.path.join(d, "sub"))
        with open(os.path.join(d, "sub", name), "w", encoding="utf-8") as f: f.write(text)
        return d

    def tearDown(self): self.t.cleanup()
    def build(self, **k): return snapshot.build(self.raw, {**self.levels, **k}, TODAY)

    def test_clean_build_passes(self):
        self.assertEqual(C.swap_test(self.raw, self.levels, TODAY), []); self.assertEqual(C.shape_test(self.build(), {"version": 2, "repos": self.repos, "login": "someone"}, self.levels), [])

    def test_the_rest_is_one_rough_number(self):
        self.save(commits=1237); p = self.build(); self.assertEqual(p["unnamed"]["commits"], [0] * 12 + [6000]); self.assertEqual(p["totals"]["commits"], 8470)  # 2 x 1237 + 6000

    def test_fewer_than_three_projects_are_left_out_everywhere(self):
        self.levels["projects"].update({f"R_{i}": {"level": "hidden"} for i in (4, 5, 6)}); p = self.build(); self.assertIsNone(p["unnamed"]); self.assertEqual((p["totals"]["active"], p["totals"]["commits"]), (2, 8))
        self.assertEqual(C.swap_test(self.raw, self.levels, TODAY), [])

    def test_one_busy_project_does_not_show_in_the_rough_number(self):
        self.assertEqual([snapshot.together(x) for x in ([900], [900, 5], [900, 5, 5], [9000, 5, 5], [300, 300, 300], [0, 0, 0], [1, 1, 1])], [0, 0, 20, 20, 900, 0, 0])
        self.save(commits=5)
        with open(os.path.join(self.raw, "repos", "R_4.json"), "w") as f: json.dump({"commits": [["2026-02-10T09:00:00Z", 0]] * 9000, "merged": []}, f)
        self.assertEqual(self.build()["unnamed"]["commits"][-1], 40)  # four times five, and as much again

    def test_no_language_is_published(self): self.assertNotIn("Python", json.dumps(self.build()))

    def test_the_gate_stops_a_reducer_that_says_more_about_the_rest(self):
        """Each of these once was, or could be, on the page. A reader could take the public numbers away from it."""
        def told(raw, levels, what, which=("counted", "named")):
            with open(os.path.join(raw, "repos.json")) as f: meta = json.load(f)
            out = []
            for x in meta["repos"]:
                if x["isPrivate"] and snapshot.level_of(x, levels) in which:
                    with open(os.path.join(raw, "repos", x["id"] + ".json")) as f: out.append(json.load(f)[what])
            return out
        self.save(commits=1237)
        for i in (6, 7):  # two of the five worked long ago
            with open(os.path.join(self.raw, "repos", f"R_{i}.json"), "w") as f: json.dump({"commits": [["2025-06-10T09:00:00Z", 0]] * 50, "merged": []}, f)
        def exact(p, *a): p["totals"]["commits"] += sum(map(len, told(*a, "commits")))
        def hours(p, *a):
            for x in told(*a, "commits"):
                for s, _ in x: p["hours"][0][int(s[11:13])] += 1
        def lately(p, *a): p["totals"]["week"] += sum(s[1] >= "2026-02-23" for x in told(*a, "merged") for s in x)
        def busy(p, *a): p["totals"]["active30"] += sum(any(s[0] >= "2026-01-30" for s in x) for x in told(*a, "commits"))
        def empty(p, *a): p["totals"]["active"] += len(told(*a, "commits"))
        def hidden(p, *a): p["totals"]["active"] += len(told(*a, "commits", ("hidden",)))
        def hidden_lately(p, *a): p["totals"]["active30"] += sum(any(s[0] >= "2026-01-30" for s in x) for x in told(*a, "commits", ("hidden",)))
        for leak in (exact, hours, lately, busy, empty, hidden, hidden_lately):
            def bad(raw, levels, today): p = snapshot.build(raw, levels, today); leak(p, raw, levels); return p
            self.assertTrue(C.swap_test(self.raw, self.levels, TODAY, bad), leak.__name__)
        with open(os.path.join(self.raw, "repos.json")) as f: meta = json.load(f)
        p = snapshot.build(self.raw, self.levels, TODAY); self.assertEqual(C.enough_test(self.raw, meta, self.levels, p, {}), [])
        p["unnamed"]["commits"][3] = 100; self.assertTrue(C.enough_test(self.raw, meta, self.levels, p, {}))  # the two old projects alone
        self.save(); p = snapshot.build(self.raw, self.levels, TODAY); self.assertEqual(p["unnamed"]["merged"][-1], 0); p["unnamed"]["merged"][-1] = 10; self.assertTrue(C.enough_test(self.raw, meta, self.levels, p, {}))  # five projects, but five merged changes in all
        self.save(commits=1237); page = self.drawn("<svg/>"); real = self.build(); gate = lambda: C.gate(self.raw, self.levels, TODAY, real, page)
        self.assertEqual(gate(), [])
        with mock.patch.object(C, "enough_test", side_effect=lambda raw, m, lv, pub, sent: ["told"] if pub == real and sent == {} else []): self.assertEqual(gate(), ["told"])  # the gate asks, and listens
        with mock.patch.object(snapshot, "together", lambda parts: snapshot.rough(sum(parts), 1) if sum(map(bool, parts)) >= 3 else 0): self.assertTrue(C.swap_test(self.raw, self.levels, TODAY), "no limit for the largest")
        for name, v in (("BLOCK", 7), ("MIN_GROUP", 1), ("GRID", dt.date(2024, 1, 2))):
            with mock.patch.object(snapshot, name, v): self.assertTrue(C.swap_test(self.raw, self.levels, TODAY), name)
        p = self.build(); p["unnamed"]["commits"][-1] = 6185; shape = lambda: C.shape_test(p, {"version": 2, "repos": self.repos, "login": "someone"}, self.levels); self.assertTrue(shape())
        p = self.build(); self.assertEqual(shape(), []); p["unnamed"]["projects"] = 2; self.assertTrue(shape())

    def test_each_level(self):
        p = self.build(); self.assertEqual([c["name"] for c in p["named"]], ["Shown"]); self.assertEqual({c["name"] for c in p["cards"]}, {"proj-0", "Full"})
        self.assertEqual(p["unnamed"]["projects"], 5); self.assertEqual(p["totals"]["active"], 7); self.assertEqual(p["totals"]["commits"], 28)  # hidden and the other owner's add nothing

    def test_one_setting_never_moves_another_project(self):
        a = self.build(); self.levels["projects"]["R_4"] = {"level": "named", "name": "N4", "line": "L4"}; b = self.build()
        self.assertEqual(a["cards"], b["cards"]); self.assertEqual([x for x in b["named"] if x["name"] != "N4"], a["named"])

    def test_new_private_project_never_shows_a_name(self):
        self.repos.append(repo(99, True)); self.save(); self.assertNotIn("proj-99", json.dumps(self.build()))

    def test_named_without_approved_name_stops_everything(self):
        self.levels["projects"]["R_5"] = {"level": "named"}; self.assertRaises(ValueError, self.build)

    def test_missing_line_never_falls_back_to_github(self):
        self.levels["projects"]["R_5"] = {"level": "named", "name": "N5"}; self.assertNotIn("About thing 5", json.dumps(self.build()))

    def test_a_default_that_shows_names_stops_everything(self): self.assertRaises(ValueError, self.build, default="named")

    def test_missing_or_old_data_stops_everything(self):
        os.remove(os.path.join(self.raw, "repos", "R_4.json")); self.assertRaises(FileNotFoundError, self.build)
        self.save(at="2026-02-27T06:00:00Z"); self.assertRaises(ValueError, self.build)

    def test_unknown_level_stops_everything(self):
        self.levels["projects"]["R_4"] = {"level": "public"}; self.assertRaises(ValueError, self.build)

    def test_swap_catches_a_leaking_builder(self):
        for leak in (lambda m: m["repos"][4]["name"], lambda m: len(m["repos"][4]["name"]), lambda m: m["repos"][4]["description"], lambda m: m["repos"][2]["releases"]["nodes"][0]["tagName"], lambda m: m["repos"][3]["closed"]["totalCount"]):
            def bad(raw, levels, today):
                out = snapshot.build(raw, levels, today); out["x"] = leak(json.load(open(os.path.join(raw, "repos.json")))); return out
            self.assertTrue(C.swap_test(self.raw, self.levels, TODAY, bad))

    def test_scan_catches_text(self):
        for text in ("proj-4", "PROJ-4", "About thing 4", "C:/Users/someone/x", "src/main.py", "feat/secret-thing", "a" * 40, "R_4", "ghp_" + "a" * 30):
            f = os.path.join(self.raw, "x.svg"); open(f, "w").write(f"<svg><desc>{text}</desc></svg>"); self.assertTrue(C.scan([f], {"version": 2, "repos": self.repos, "login": "someone"}, self.levels), text)
        open(f, "w").write("<svg><desc>Shown. proj-0</desc></svg>"); self.assertEqual(C.scan([f], {"version": 2, "repos": self.repos, "login": "someone"}, self.levels), [])

    def test_scan_catches_withdrawn_text(self):
        meta = {"version": 2, "repos": self.repos, "login": "someone"}; self.levels["projects"]["R_1"]["level"] = "hidden"
        for text in ("Shown", "Approved line."): self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn(f"<svg>{text}</svg>")), text)
        self.levels["projects"]["R_2"]["name"] = "Full two"; self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("<svg>proj-2</svg>")))

    def test_gate(self):
        g = lambda folder, pub=None: C.gate(self.raw, self.levels, TODAY, pub or self.build(), folder)
        self.assertEqual(g(self.drawn("<svg>Shown</svg>")), [])
        self.assertTrue(g(tempfile.mkdtemp(dir=self.raw)), "no files"); self.assertTrue(g(self.drawn("x", "x.png")), "unknown kind"); self.assertTrue(g(self.drawn("proj-4")), "subfolder")
        old = self.build(); self.levels["projects"]["R_1"]["level"] = "hidden"; self.assertTrue(g(self.drawn("<svg/>"), old), "reduced before the level changed")

    def test_shape_rejects_unknown_fields_and_text(self):
        meta = {"version": 2, "repos": self.repos, "login": "someone"}
        for path, v in ((("days",), [1]), (("totals", "note"), 1), (("totals", "commits"), "proj-4"), (("unnamed", "names"), ["proj-4"]), (("cards", 0, "path"), "x"), (("cards", 0, "language"), "proj-4"), (("streak",), "x"), (("languages",), [["proj-4", 1]])):
            p = json.loads(json.dumps(self.build())); at = p
            for k in path[:-1]: at = at[k]
            at[path[-1]] = v; self.assertTrue(C.shape_test(p, meta, self.levels), path)

    def test_scan_catches_names_in_file_names_and_parts_of_texts(self):
        self.repos[4]["description"] = "The quick brown fox jumps over the lazy dog"; self.save(); meta = {"version": 2, "repos": self.repos, "login": "someone"}
        d = self.drawn("<svg/>", "proj-4.svg"); self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), d)); self.assertNotIn("proj-4", str(C.gate(self.raw, self.levels, TODAY, self.build(), d)))
        for text in ("a brown fox, jumps OVER it", "proj-4-v2", "x_proj-4", "other-org", "v4-codename", "roadmap.xlsx"): self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn(f"<svg>{text}</svg>")), text)
        self.assertEqual(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn('<svg xmlns="http://www.w3.org/2000/svg">A fox</svg>')), [])

    def test_shape_rejects_a_made_up_release_name(self):
        p = self.build(); next(c for c in p["cards"] if not c["private"])["latest"] = "proj-4"; self.assertTrue(C.shape_test(p, {"version": 2, "repos": self.repos, "login": "someone"}, self.levels))

    def test_swap_catches_hidden_release_and_merge_counts(self):
        def count(raw, what):
            if what == "releases": return json.load(open(os.path.join(raw, "repos.json")))["repos"][3]["releases"]["totalCount"]
            return len(json.load(open(os.path.join(raw, "repos", json.load(open(os.path.join(raw, "repos.json")))["repos"][3]["id"] + ".json")))[what])
        for what in ("releases", "commits", "merged"):
            def bad(raw, levels, today): out = snapshot.build(raw, levels, today); out["totals"]["releases"] += count(raw, what); return out
            self.assertTrue(C.swap_test(self.raw, self.levels, TODAY, bad), what)

    def test_drawing_code_cannot_read_the_private_side(self):
        pub, out = os.path.join(self.raw, "p.json"), os.path.join(self.raw, "out"); os.mkdir(out); secret = os.path.join(self.raw, "repos.json")
        with open(pub, "w", encoding="utf-8") as f: json.dump(self.build(), f)
        run = lambda way: subprocess.run([sys.executable, "-c", f"import os, pathlib, subprocess, socket, facts; p = {secret!r}; o = {out!r}; {way}"], cwd=HERE, env=publish.drawing_env(pub, out), capture_output=True, text=True).stderr
        for way in ("open(p)", "open(pathlib.Path(p))", "open(p.encode())", "os.open(p, 0)", "os.listdir(os.path.dirname(p))", "open(os.path.join(os.path.dirname(facts.__file__), 'README.md'))", "open(facts.__file__, 'a')", "open(facts.PUBLISHED, 'w')", "subprocess.run(['git'])", "socket.create_connection(('127.0.0.1', 9))"): self.assertIn("PermissionError", run(way), way)
        self.assertEqual(run("open(os.path.join(o, 'x.svg'), 'w').close(); open(facts.PUBLISHED).close()"), "")

    def test_drawing_code_gets_no_keys(self):
        for k in ("GH_TOKEN", "SSH_PRIVATE_KEY", "AWS_ACCESS_KEY_ID", "GOOGLE_APPLICATION_CREDENTIALS"):
            with mock.patch.dict(os.environ, {k: "made-up"}): self.assertNotIn(k, publish.drawing_env("a", "b"))

    def test_unapproved_line_is_caught(self):
        p = self.build(); p["named"][0]["line"] = "Something else"; self.assertTrue(C.shape_test(p, {"version": 2, "repos": self.repos, "login": "someone"}, self.levels))


    def test_links(self):
        self.levels["projects"]["R_2"]["link"] = "https://example.com/full"; p = self.build(); links = {c["name"]: c["link"] for c in p["cards"] + p["named"]}; meta = {"version": 2, "repos": self.repos, "login": "someone"}
        self.assertEqual(links, {"proj-0": "https://github.com/someone/proj-0", "Full": "https://example.com/full", "Shown": ""}); self.assertEqual(C.shape_test(p, meta, self.levels), [])
        for bad in ("https://github.com/someone/proj-4", "javascript:alert(1)", 'https://a"b'):
            q = json.loads(json.dumps(p)); q["cards"][0]["link"] = bad; self.assertTrue(C.shape_test(q, meta, self.levels), bad)
        q = json.loads(json.dumps(p)); q["profile"]["intro"] = "proj-4"; self.assertTrue(C.shape_test(q, meta, self.levels))

    def test_words_that_are_only_drawn_are_searched_too(self):
        for key in ("how", "lead", "intro", "place"):
            for word in ("proj-4", "About thing 4"):
                self.levels["profile"] = {key: f"Mostly {word} lately."}; self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("<svg/>")), (key, word))

    def test_escapes_do_not_hide_a_name(self):
        self.repos[4]["name"] = "my_app & co"; self.save()
        for text in (r"my\_app &amp; co", "my_app &amp;amp; co", "my_app & co"): self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn(text, "x.md")), text)

    def test_ordinary_words_do_not_stop_the_page(self):
        self.repos[2]["name"] = "full"; self.repos[4]["name"] = "showcase"; self.repos[5]["name"] = "projects"; self.save(); self.levels["projects"]["R_5"] = {"common_word": True}
        self.levels["projects"]["R_2"].update(name="Full Boats", line="Built with Next.js, for boats.", link="https://example.com/docs/intro")
        text = '<a href="https://example.com/docs/intro"><img src="assets/showcase/a.svg" alt="Full Boats: Built with Next.js, for boats."></a> 4 projects'
        self.assertEqual(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn(text, "x.md")), []); self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("main.js", "x.md")))

    def test_mistakes_in_the_levels_file_stop_everything(self):
        for id_, entry in (("R_4", {"level": ""}), ("R_4", {"levle": "hidden"}), ("R_44", {"level": "hidden"}), ("R_4", {"count_from": "1 Feb 2026"}), ("R_4", {"count_from": "2026-2-1"}), ("R_4", {"count_from": "20260201"})):
            old = self.levels["projects"]; self.levels["projects"] = {**old, id_: entry}; self.assertRaises(ValueError, self.build); self.levels["projects"] = old

    def test_a_wrong_setting_for_the_page_stops_everything(self):
        for extra in ({"timezon": "Europe/Rome"}, {"profile": {"intr": "x"}}, {"timezone": "Europe/Rome"}): self.assertRaises(ValueError, self.build, **extra)

    def test_a_project_with_only_merged_changes_worked(self):
        """The page once said: 47 merged changes in 0 projects."""
        self.levels["projects"] = {f"R_{i}": {"level": "hidden"} for i in range(8)}; self.levels["projects"]["R_2"] = {"level": "card", "name": "Full", "count_from": "2026-03-01"}; p = self.build()
        self.assertEqual({k: p["totals"][k] for k in ("commits", "merged", "active", "active30")}, {"commits": 0, "merged": 1, "active": 1, "active30": 1}); self.assertEqual(p["cards"][0]["quiet_days"], 18)
        with open(os.path.join(self.raw, "repos", "R_2.json"), "w") as f: json.dump({"commits": [["2026-01-02T09:00:00Z", 0]], "merged": [["2026-02-26T09:00:00Z"] * 2]}, f)
        self.levels["projects"]["R_2"].pop("count_from"); self.assertEqual(self.build()["cards"][0]["quiet_days"], 2)  # the later of the two
        with open(os.path.join(self.raw, "repos", "R_2.json"), "w") as f: json.dump({"commits": [], "merged": []}, f)
        p = self.build(); self.assertEqual((p["totals"]["active"], p["cards"][0]["quiet_days"]), (0, None))

    def test_the_page_does_not_count_its_own_uploads(self):
        before = self.build()["totals"]; self.repos.append(repo(50, False, name="Someone")); self.save(); self.assertNotEqual(self.build()["totals"], before)
        self.levels["send"] = {"repository": "https://github.com/someone/someone.git"}; p = self.build(); self.assertEqual(p["totals"], before); self.assertEqual(C.gate(self.raw, self.levels, TODAY, p, self.drawn("<svg/>")), [])

    def test_private_descriptions_in_any_alphabet_are_found(self):
        self.repos[4]["description"] = "Тайный склад старых карт"; self.save(); self.levels["profile"] = {"intro": "Тайный склад старых карт."}
        self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("<svg/>")))

    def test_a_public_project_the_owner_hid_is_searched_for(self):
        for text in ("proj-0", "About thing 0"):
            self.levels["projects"].pop("R_0", None); self.levels["profile"] = {"how": f", like {text}"}; self.assertEqual(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("<svg/>")), [])
            self.levels["projects"]["R_0"] = {"level": "hidden"}; self.assertTrue(C.gate(self.raw, self.levels, TODAY, self.build(), self.drawn("<svg/>")), text)

    def test_drafts_count_as_collected_and_missing_releases_stop_everything(self):
        self.repos[0]["releases"]["nodes"].append({"publishedAt": None, "isDraft": True, "tagName": "next"}); self.repos[0]["releases"]["totalCount"] = 2; self.save(); self.build()
        self.repos[0]["releases"]["totalCount"] = 3; self.save(); self.assertRaises(ValueError, self.build)

    def test_a_project_that_became_public_is_not_called_private(self):
        before = self.build()["unnamed"]["projects"]; self.repos[4]["isPrivate"] = False; self.levels["projects"]["R_4"] = {"level": "counted"}; self.save(); p = self.build()
        self.assertEqual((p["unnamed"]["projects"], p["totals"]["active"]), (before - 1, 7))

    def test_days_are_counted_in_the_owners_time(self):
        def put(*stamps):
            with open(os.path.join(self.raw, "repos", "R_0.json"), "w") as f: json.dump({"commits": [[s, 0] for s in stamps], "merged": []}, f)
        card = lambda: next(c for c in self.build()["cards"] if c["name"] == "proj-0")
        put("2026-03-01T05:00:00Z", "2026-02-20T09:00:00Z"); self.assertEqual((card()["commits"], card()["quiet_days"]), (1, 8))  # today is not over, so it does not count
        base = self.build()["totals"]["active30"]; put("2026-01-29T09:00:00Z"); self.assertEqual(self.build()["totals"]["active30"], base - 1); put("2026-01-30T09:00:00Z"); self.assertEqual(self.build()["totals"]["active30"], base)
        self.levels["timezone"] = "Australia/Brisbane"; self.levels["profile"] = {"place": "Brisbane"}; self.levels["projects"]["R_0"] = {"count_from": "2026-01-10"}; put("2026-01-09T13:00:00Z", "2026-01-09T15:00:00Z"); self.assertEqual(card()["commits"], 1)

    def test_collector_counts_only_the_owners_merges_and_reuses_only_its_own_version(self):
        fake = os.path.join(self.raw, "mock.mjs"); to = os.path.join(self.raw, "c")
        with open(fake, "w") as f: f.write("""globalThis.fetch = async (url, o) => { const q = JSON.parse(o.body).query; if (/\\b(message\\w*|title\\w*|body\\w*|headline|headRef\\w*|baseRef\\w*|path|oid|diff|files|object|url)\\b/i.test(q)) throw new Error("asks too much"); let data; const page = {hasNextPage: false};
            if (q.includes("viewer{id")) data = {viewer: {id: "U", login: "me"}};
            else if (q.includes("viewer{repositories")) data = {viewer: {repositories: {pageInfo: page, nodes: [{id: "A", name: "a", isFork: false, pushedAt: "x", releases: {totalCount: 2, pageInfo: {hasNextPage: true, endCursor: "c"}, nodes: [{tagName: "2"}]}}]}}};
            else if (q.includes("releases(")) data = {node: {releases: {pageInfo: page, nodes: [{tagName: "1"}]}}};
            else if (q.includes("history(")) { console.log("ASKED"); data = {node: {defaultBranchRef: {target: {history: {pageInfo: page, nodes: [{committedDate: "d", parents: {totalCount: 1}}]}}}}}; }
            else data = {node: {pullRequests: {pageInfo: page, nodes: [{createdAt: "1", mergedAt: "2", author: {login: "me"}}, {createdAt: "3", mergedAt: "4", author: {login: "dependabot"}}, {createdAt: "5", mergedAt: "6", author: null}]}}};
            return {status: 200, headers: new Headers(), json: async () => ({data})}; };""")
        run = lambda: subprocess.run(["node", "--import", "file:///" + fake.replace(os.sep, "/").lstrip("/"), os.path.join(HERE, "collect.mjs"), to], env={**os.environ, "SHOWCASE_TOKEN": "made-up"}, capture_output=True, text=True, check=True).stdout
        self.assertIn("ASKED", run()); self.assertEqual(json.load(open(os.path.join(to, "repos", "A.json"))), {"commits": [["d", 0]], "merged": [["1", "2"]]})
        meta = json.load(open(os.path.join(to, "repos.json"))); self.assertEqual(len(meta["repos"][0]["releases"]["nodes"]), 2); self.assertNotIn("ASKED", run())
        meta["readAllAt"] = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=7)).isoformat(); json.dump(meta, open(os.path.join(to, "repos.json"), "w")); self.assertIn("ASKED", run()); meta = json.load(open(os.path.join(to, "repos.json")))
        meta["version"] = 1; json.dump(meta, open(os.path.join(to, "repos.json"), "w")); self.assertIn("ASKED", run())


class Reader(unittest.TestCase):
    """What a visitor can work out who keeps every page, knows every public number and does the sums. Made-up data."""
    def setUp(self):
        self.t = tempfile.TemporaryDirectory(ignore_cleanup_errors=True); self.addCleanup(self.t.cleanup); self.data = os.path.join(self.t.name, "a"); self.levels = example.make(self.data)
        with open(os.path.join(self.data, "raw", "repos.json"), encoding="utf-8") as f: self.meta = json.load(f)
        self.rest = [x["id"] for x in self.meta["repos"] if x["isPrivate"] and snapshot.level_of(x, self.levels) in ("counted", "named")]

    def year(self, id_, data=None):
        path = os.path.join(self.data, "raw", "repos", id_ + ".json")
        if data is None:
            with open(path, encoding="utf-8") as f: return json.load(f)
        with open(path, "w", encoding="utf-8") as f: json.dump(data, f)

    def pages(self, name, day=example.DAY):
        """Every file a visitor could get, by name."""
        pub = publish.publish(self.data, day); out = os.path.join(self.data, "out"); files = {}
        for f in os.listdir(out):
            with open(os.path.join(out, f), "rb") as h: files[f] = h.read()
        return pub, files

    def test_totals_minus_public_numbers_leave_only_the_rough_part(self):
        pub = snapshot.build(os.path.join(self.data, "raw"), self.levels, example.DAY); start = example.DAY - dt.timedelta(days=364); inside = lambda s: start <= dt.date.fromisoformat(s[:10]) < example.DAY
        for kind, at in (("commits", 0), ("merged", 1)):
            true = sum(inside(e[at]) for x in self.rest for e in self.year(x)[kind]); left = pub["totals"][kind] - sum(c[kind] for c in pub["cards"]); rough = sum(pub["unnamed"][kind])
            self.assertGreater(true, 0); self.assertLessEqual(abs(left - rough), 5); self.assertNotEqual(left, true)
        for x in self.rest: self.year(x, {"commits": [], "merged": []})  # the rest did nothing: only the rough part is gone
        idle = snapshot.build(os.path.join(self.data, "raw"), self.levels, example.DAY); self.assertIsNone(idle["unnamed"]); self.assertEqual({k: v for k, v in idle.items() if k not in ("unnamed", "totals")}, {k: v for k, v in pub.items() if k not in ("unnamed", "totals")})
        self.assertEqual({k: idle["totals"][k] for k in ("week", "releases", "active30")}, {k: pub["totals"][k] for k in ("week", "releases", "active30")}); self.assertEqual(idle["totals"]["active"], pub["totals"]["active"] - pub["unnamed"]["projects"])

    def test_every_file_is_the_same_when_other_private_projects_did_other_work(self):
        """Pictures, percentages, file names, the words for screen readers, metadata and the README, all at once."""
        import random
        pub, real = self.pages("a"); before = {x: self.year(x) for x in self.rest}
        for x, y in C.others(pub, self.rest, example.DAY, dt.timezone.utc, random.Random(7), {}).items(): self.year(x, y)
        self.assertNotEqual({x: len(self.year(x)["commits"]) for x in self.rest}, {x: len(before[x]["commits"]) for x in self.rest})
        pub2, other = self.pages("b"); self.assertEqual(pub, pub2); self.assertEqual(set(real), set(other)); self.assertEqual([f for f in real if real[f] != other[f]], [])
        self.year(self.rest[0], {"commits": self.year(self.rest[0])["commits"] + [["2026-02-10T09:00:00Z", 0]] * 4000, "merged": []})  # and the comparison does notice a change that is published
        self.assertNotEqual(self.pages("c")[1], real)

    def test_the_difference_between_two_days_says_nothing_about_the_rest(self):
        raw = os.path.join(self.data, "raw"); seen = []; sent = {}
        for i in range(28 * 2):
            day = example.DAY + dt.timedelta(days=i); self.meta["collectedAt"] = f"{day}T08:00:00Z"
            with open(os.path.join(raw, "repos.json"), "w", encoding="utf-8") as f: json.dump(self.meta, f)
            quiet = snapshot.build(raw, self.levels, day, sent); sent = snapshot.remember(quiet, sent); id_ = self.rest[i % len(self.rest)]; y = self.year(id_)
            y["commits"] += [[f"{day - dt.timedelta(days=1)}T0{i % 10}:00:00Z", 0]] * (i * 7 % 40); y["merged"] += [[f"{day - dt.timedelta(days=1)}T01:00:00Z"] * 2] * (i % 9)
            y["commits"] += [[f"{day - dt.timedelta(days=30 + i * 5)}T03:00:00Z", 0]] * 400; self.year(id_, y)  # and an old branch lands
            now = snapshot.build(raw, self.levels, day, sent); seen.append(now["unnamed"]); self.assertEqual(now, quiet)
            self.assertEqual(C.swap_test(raw, self.levels, day, sent=sent) if i % 9 == 0 else [], [])
        steps = [i for i in range(1, len(seen)) if seen[i] != seen[i - 1]]; self.assertEqual(len(steps), 2); self.assertEqual(steps[1] - steps[0], 28)
        for i in steps: self.assertEqual((seen[i]["commits"][:-1], seen[i]["merged"][:-1]), (seen[i - 1]["commits"][1:], seen[i - 1]["merged"][1:]))  # one new block; those already published stay as they were

    def test_two_days_in_one_week_do_not_give_the_hours_of_one_day(self):
        raw = os.path.join(self.data, "raw"); id_ = self.meta["repos"][0]["id"]; seen = []
        for day in [dt.date(2026, 3, 2) + dt.timedelta(days=i) for i in range(8)]:  # Monday to Monday
            self.meta["collectedAt"] = f"{day}T08:00:00Z"
            with open(os.path.join(raw, "repos.json"), "w", encoding="utf-8") as f: json.dump(self.meta, f)
            y = self.year(id_); y["commits"] += [[f"{day - dt.timedelta(days=1)}T07:00:00Z", 0]] * 30 if day.day > 2 else []; self.year(id_, y); seen.append(snapshot.build(raw, self.levels, day)["hours"])
        self.assertTrue(all(h == seen[0] for h in seen[:7])); self.assertNotEqual(seen[7], seen[0])

    def test_a_level_change_moves_no_published_number(self):
        raw = os.path.join(self.data, "raw"); before = snapshot.build(raw, self.levels, example.DAY); sent = snapshot.remember(before, {}); quarry = next(k for k, v in self.levels["projects"].items() if v.get("name") == "Quarry")
        for level in ("hidden", "excluded"):
            levels = json.loads(json.dumps(self.levels)); levels["projects"][quarry]["level"] = level; now = snapshot.build(raw, levels, example.DAY, sent); self.assertEqual((now["totals"], now["unnamed"], now["named"]), (before["totals"], before["unnamed"], []))
            self.assertEqual(C.swap_test(raw, levels, example.DAY, sent=sent), []); self.assertNotEqual(snapshot.build(raw, levels, example.DAY)["unnamed"], before["unnamed"])


class WholeRun(unittest.TestCase):
    """Made-up data from start to finish, into a made-up profile repository."""
    @classmethod
    def setUpClass(cls):
        cls.t = tempfile.TemporaryDirectory(ignore_cleanup_errors=True); cls.data = os.path.join(cls.t.name, "data"); cls.levels = example.make(cls.data); cls.pub = publish.publish(cls.data, example.DAY); cls.out = os.path.join(cls.data, "out")

    @classmethod
    def tearDownClass(cls): cls.t.cleanup()

    def test_every_direction_gets_its_turn_and_every_picture_exists(self):
        code = "import readme, datetime as dt, json; d = dt.date(2026, 12, 30); print(json.dumps([[readme.turn(d + dt.timedelta(days=i)) for i in range(6)], {k: readme.readme(k) for k in 'abc'}]))"
        r = subprocess.run([sys.executable, "-c", code], cwd=HERE, env=publish.drawing_env(os.path.join(self.data, "published.json"), self.out), capture_output=True, text=True, encoding="utf-8"); turns, pages = json.loads(r.stdout)
        self.assertEqual(set(turns[:3]), set("abc")); self.assertEqual(turns[:3], turns[3:]); have = set(os.listdir(self.out))
        for k, t in pages.items():
            want = set(re.findall(r"assets/showcase/([\w.-]+)", t)); self.assertEqual(want - have, set(), k); self.assertTrue(all(f"{x}-hero.light.svg" in t for x in "abc"))
            for text in ("Harbour", "https://example.com/harbour", "Quarry", "https://github.com/example/tidepool"): self.assertIn(text, t)

    def test_nothing_private_is_in_any_file(self):
        for f in os.listdir(self.out):
            with open(os.path.join(self.out, f), encoding="utf-8") as h: t = h.read().lower()
            for word in ("gravel", "thicket", "ember ", "sealed", "secret", "internal words", "ex_"): self.assertNotIn(word, t, f)

    def test_words_cannot_become_markup(self):
        code = "import readme; print(readme.md('[a](javascript:x) <b> `c` *d*'), readme.md('- a'), readme.md('12. a'))"
        r = subprocess.run([sys.executable, "-c", code], cwd=HERE, env=publish.drawing_env(os.path.join(self.data, "published.json"), self.out), capture_output=True, text=True); self.assertEqual(r.stdout.strip(), r"\[a\]\(javascript:x\) &lt;b&gt; \`c\` \*d\* \- a 12\. a")

    def test_a_quiet_year_still_draws(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
            levels = example.make(t); levels["default"] = "hidden"; levels["projects"] = {}
            for f in os.listdir(os.path.join(t, "raw", "repos")):
                with open(os.path.join(t, "raw", "repos", f), "w") as h: h.write('{"commits": [], "merged": []}')
            with open(os.path.join(t, "levels.json"), "w", encoding="utf-8") as h: json.dump(levels, h)
            self.assertEqual(publish.publish(t, example.DAY)["totals"]["commits"], 0)

    def test_publishing_runs_the_gate_and_keeps_the_old_page(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
            levels = example.make(t); levels["profile"]["how"] = ", mostly on gravel"; os.mkdir(os.path.join(t, "out")); open(os.path.join(t, "out", "old.svg"), "w").close()
            with open(os.path.join(t, "levels.json"), "w", encoding="utf-8") as h: json.dump(levels, h)
            with mock.patch.object(publish, "draw", lambda p, new: open(os.path.join(new, "x.svg"), "w").close()), self.assertRaisesRegex(SystemExit, "private name"): publish.publish(t, example.DAY)
            self.assertEqual(os.listdir(os.path.join(t, "out")), ["old.svg"]); self.assertFalse(os.path.exists(os.path.join(t, "published.json")))

    def test_only_a_clean_run_that_was_asked_to_send_sends(self):
        for code, gate, send, sent in ((0, None, True, 1), (0, None, False, 0), (1, None, True, 0), (0, SystemExit("stopped"), True, 0)):
            with mock.patch.object(update.subprocess, "run", return_value=mock.Mock(returncode=code)), mock.patch.object(publish, "publish", side_effect=gate), mock.patch.object(update, "put", return_value="sent") as put:
                try: update.run(self.data, send)
                except (RuntimeError, SystemExit): self.assertEqual(sent, 0)
                self.assertEqual(put.call_count, sent)

    def test_one_project_still_draws(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
            levels = example.make(t); levels["default"] = "hidden"; levels["projects"] = {f"EX_{i}": {"level": "hidden"} for i in range(1, 5)}; levels["profile"]["tiles"] = []
            with open(os.path.join(t, "levels.json"), "w", encoding="utf-8") as h: json.dump(levels, h)
            self.assertEqual(publish.publish(t, example.DAY)["totals"]["active"], 1)

    def test_no_sentence_joins_counts_that_do_not_fit(self):
        """One private card, none, only hidden ones, or a group without cards; with every mix of commits, merged changes and releases."""
        words = "import json, facts as F, readme; print(json.dumps([F.tally('merged'), F.tally('commits', 'merged'), F.MOVING, F.WHO['lead'] + F.WEEK, F.NIGHT_SAID, F.DARK, str((F.rest(0) or [''])[0]), readme.readme('a'), *[F.last_change(c) for c in F.P['cards']]]))"
        run = lambda t: json.loads(subprocess.run([sys.executable, "-c", words], cwd=HERE, env=publish.drawing_env(os.path.join(t, "p.json"), t), capture_output=True, text=True, encoding="utf-8", check=True).stdout)
        wrong = re.compile(r"\b0 (?:commits?|projects?|merged|changes?|private)\b|About (?:0|no)\b|\b1 (?:commits|projects|changes|releases|merged changes)\b", re.I)
        for private in ("card", "none", "hidden", "group"):
            for some in ((), ("commits",), ("merged",), ("releases",), ("commits", "merged", "releases")):
                with self.subTest(private=private, some=some), tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
                    levels = example.make(t); raw = os.path.join(t, "raw"); levels["profile"]["tiles"] = []; path = os.path.join(raw, "repos.json")
                    with open(path, encoding="utf-8") as f: meta = json.load(f)
                    if private == "none": meta["repos"] = [x for x in meta["repos"] if not x["isPrivate"]]; levels["projects"] = {"EX_0": {"name": "Tidepool"}}
                    for x in meta["repos"]:
                        i = int(x["id"][3:]); level = "card" if not x["isPrivate"] or i == 5 and private == "card" else "named" if i == 7 and private == "group" else "counted" if i > 7 and private == "group" else "hidden"
                        if x["isPrivate"] or private in ("card", "group"): levels["projects"].setdefault(x["id"], {})["level"] = level if x["isPrivate"] else "hidden"  # no public work beside the private
                        if "releases" not in some: x["releases"] = {"totalCount": 0, "nodes": []}
                        with open(os.path.join(raw, "repos", x["id"] + ".json"), encoding="utf-8") as f: y = json.load(f)
                        with open(os.path.join(raw, "repos", x["id"] + ".json"), "w", encoding="utf-8") as f: json.dump({k: v if k in some else [] for k, v in y.items()}, f)
                    with open(path, "w", encoding="utf-8") as f: json.dump(meta, f)
                    p = snapshot.build(raw, levels, example.DAY); T = p["totals"]; did = bool({"commits", "merged"} & set(some))
                    self.assertEqual(C.swap_test(raw, levels, example.DAY), []); self.assertEqual(bool(T["active"]), did); self.assertFalse(T["week"] and not T["active30"]); self.assertEqual(bool(p["unnamed"]), did and private == "group")
                    self.assertTrue(all((c["quiet_days"] is None) == (not c["commits"] and not c["merged"]) for c in p["cards"]))
                    with open(os.path.join(t, "p.json"), "w", encoding="utf-8") as f: json.dump(p, f)
                    said = run(t); self.assertEqual([x for x in said if wrong.search(x)], []); page = said[7]
                    self.assertEqual("only those with a card here" in page, private == "card"); self.assertEqual("also counts private" in page, bool(p["unnamed"])); self.assertEqual("Private projects are not in" in page, private == "group" and not did)
                    if private in ("none", "hidden"): self.assertNotIn("rivate", page)
                    if some == ("merged",) and private in ("card", "group"):  # and every word for screen readers in the pictures
                        os.mkdir(os.path.join(t, "o")); publish.draw(os.path.join(t, "p.json"), os.path.join(t, "o"))
                        for f in os.listdir(os.path.join(t, "o")):
                            with open(os.path.join(t, "o", f), encoding="utf-8") as h: self.assertIsNone(wrong.search(" ".join(re.findall(r"<(?:title|desc)[^>]*>([^<]*)", h.read()))), f)

    def test_sending(self):
        git = lambda where, *a: subprocess.run(["git", "-C", where, *a], check=True, capture_output=True, text=True).stdout
        far, seed = os.path.join(self.t.name, "far.git"), os.path.join(self.t.name, "seed"); git(self.t.name, "init", "-q", "--bare", "-b", "main", far); git(self.t.name, "init", "-q", "-b", "main", seed); os.makedirs(os.path.join(seed, "assets", "showcase"))
        for f in ("other.txt", "assets/showcase/old.svg"): open(os.path.join(seed, f), "w").close()
        path = os.path.join(self.data, "raw", "repos.json")  # a private project may be called like our own folder
        with open(path, encoding="utf-8") as f: meta = json.load(f)
        meta["repos"].append({**meta["repos"][-1], "id": "EX_99", "name": "showcase"})
        with open(path, "w", encoding="utf-8") as f: json.dump(meta, f)
        git(seed, "add", "."); git(seed, "-c", "user.name=Robin", "-c", "user.email=r@users.noreply.github.com", "commit", "-q", "-m", "x"); git(seed, "push", "-q", far, "main")
        self.levels["send"] = {"repository": far, "name": "Robin", "email": "robin@example.com"}; os.environ["GIT_AUTHOR_EMAIL"] = "robin@example.com"; self.addCleanup(os.environ.pop, "GIT_AUTHOR_EMAIL"); send = lambda: update.put(self.data, example.DAY, self.levels)
        with self.assertRaisesRegex(RuntimeError, "personal email"): send()
        self.levels["send"]["email"] = "1+robin@users.noreply.github.com"; hooks = os.path.join(self.t.name, "hooks"); os.mkdir(hooks)
        with open(os.path.join(hooks, "commit-msg"), "w", newline="\n") as f: f.write('#!/bin/sh\necho from-a-hook >> "$1"\n')
        os.chmod(os.path.join(hooks, "commit-msg"), 0o755); conf = os.path.join(self.t.name, "gitconfig")
        with open(conf, "w") as f: f.write(f"[core]\n\thooksPath = {hooks.replace(os.sep, '/')}\n[commit]\n\tgpgsign = true\n[user]\n\tsigningkey = none\n")
        os.environ["GIT_CONFIG_GLOBAL"] = conf; self.addCleanup(os.environ.pop, "GIT_CONFIG_GLOBAL"); real = update.git
        asked = os.path.join(self.data, "sending.json"); settle = lambda: update.settle(self.data, self.levels)
        for k, v in (("commit.gpgsign", "false"), ("core.hooksPath", os.path.join(self.t.name, "none"))): git(seed, "config", k, v)  # the owner's own changes by hand, below
        def no_push(where, *a, **k):
            if a[0] == "push": self.assertEqual(json.load(asked_file := open(asked))["sent"], snapshot.remember(self.pub, {})); asked_file.close(); raise RuntimeError("push refused")
            return real(where, *a, **k)
        with mock.patch.object(update, "git", no_push), self.assertRaisesRegex(RuntimeError, "push refused"): send()
        self.assertEqual(publish.already_sent(self.data), {})  # nobody saw it
        with self.assertRaisesRegex(RuntimeError, "not settled"): send()
        settle(); self.assertFalse(os.path.exists(asked)); self.assertEqual(publish.already_sent(self.data), {})  # so a project hidden now is not in the blocks of the next run
        def cut_off(where, *a, **k):
            out = real(where, *a, **k)
            if a[0] == "push": raise RuntimeError("no answer")
            return out
        with mock.patch.object(update, "git", cut_off), self.assertRaisesRegex(RuntimeError, "no answer"): send()
        settle(); self.assertFalse(os.path.exists(asked)); self.assertEqual(publish.already_sent(self.data), snapshot.remember(self.pub, {})); self.assertEqual(send(), "nothing changed")  # it did arrive
        git(seed, "pull", "-q", far, "main"); git(seed, "-c", "user.name=Robin", "-c", "user.email=r@users.noreply.github.com", "revert", "--no-edit", "HEAD"); git(seed, "push", "-q", far, "main")
        self.assertEqual(send(), "sent"); self.assertEqual(send(), "nothing changed"); self.assertNotIn("from-a-hook", git(far, "log", "-1", "--format=%B", "main"))
        kept = os.path.join(self.data, "sent.json"); self.assertEqual(publish.already_sent(self.data), snapshot.remember(self.pub, {})); os.rename(kept, kept + ".x")
        with self.assertRaisesRegex(RuntimeError, "sent.json is missing or older"): send()
        for f, text in (("README.md", "By hand"), (None, "")):  # a page made by hand, or one that was taken back, does not hide what was sent
            git(seed, "pull", "-q", far, "main")
            if f:
                with open(os.path.join(seed, f), "w") as h: h.write(text)
            else: git(seed, "rm", "-r", "-q", "assets/showcase")
            git(seed, "add", "-A"); git(seed, "-c", "user.name=Robin", "-c", "user.email=r@users.noreply.github.com", "commit", "-q", "-m", "by hand"); git(seed, "push", "-q", far, "main")
            with self.assertRaisesRegex(RuntimeError, "missing or older"): send()
        with open(kept, "w") as f: f.write('{"2025-11-30": {"commits": 0, "merged": 0, "projects": 3}}')
        with self.assertRaisesRegex(RuntimeError, "older than the page"): send()
        os.replace(kept + ".x", kept); self.assertEqual(send(), "sent")
        names = set(git(far, "ls-tree", "-r", "--name-only", "main").split()); self.assertTrue({"other.txt", "README.md", "assets/showcase/a-hero.light.svg"} <= names); self.assertNotIn("assets/showcase/old.svg", names); self.assertEqual({x for x in names if "showcase/" in x}, set(re.findall(r"assets/showcase/[\w.-]+\.svg", git(far, "show", "main:README.md"))))
        self.assertEqual(git(far, "log", "-1", "--format=%ae %ce", "main").strip(), "1+robin@users.noreply.github.com 1+robin@users.noreply.github.com")
        self.assertEqual({n.split("/")[-1][0] for n in names if "-tile-" in n}, {open(os.path.join(self.out, "README.md"), encoding="utf-8").read().split("assets/showcase/")[1][0]})
        self.assertEqual(git(far, "log", "-1", "--date=raw", "--format=%ad|%cd", "main").strip(), "1772323200 +0000|1772323200 +0000")  # the day, never the minute or this machine's clock
        head = git(far, "rev-parse", "main"); hero = os.path.join(self.out, "a-hero.light.svg")
        with open(hero, encoding="utf-8") as f: good = f.read()
        with open(hero, "w", encoding="utf-8") as f: f.write("<svg>gravel</svg>")
        with self.assertRaisesRegex(RuntimeError, "copied files"): send()
        with open(hero, "w", encoding="utf-8") as f: f.write(good)
        self.assertEqual(git(far, "rev-parse", "main"), head)


if __name__ == "__main__": unittest.main()
