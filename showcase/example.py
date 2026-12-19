"""Makes a folder of made-up data to try the showcase with: python example.py FOLDER, then python publish.py FOLDER 2026-03-01."""
import datetime as dt, json, os, random, sys
DAY = dt.date(2026, 3, 1)
PUBLIC = [("tidepool", "Simulates a rock pool, one snail at a time.", "Rust"), ("paper-kite", "Folds maps into printable kites.", "TypeScript"), ("slow-radio", "Plays one song an hour.", "Python"), ("moth-atlas", "Field notes on moths, with sketches.", "Python"), ("tin-orchestra", "Music from kitchen sounds.", "Rust")]
PRIVATE = [("harbour", "card"), ("lantern", "card"), ("quarry", "named"), ("gravel", "counted"), ("thicket", "counted"), ("ember", "counted"), ("sealed-box", "hidden")]
SAY = {"harbour": ("Harbour", "Plans boat trips around the tide."), "lantern": ("Lantern", "Reads old letters aloud."), "quarry": ("Quarry", "Sorts stones by sound.")}


def make(folder, day=DAY):
    r = random.Random(4); repos = []; projects = {}; os.makedirs(os.path.join(folder, "raw", "repos"), exist_ok=True)
    stamp = lambda ago: (dt.datetime.combine(day, dt.time(r.choice((9, 11, 14, 20, 22, 23)), r.randrange(60))) - dt.timedelta(days=ago)).isoformat() + "Z"
    for i, (name, line, lang) in enumerate(PUBLIC + [(a, f"Internal words about {a} that nobody may see", "Go") for a, _ in PRIVATE]):
        private = i >= len(PUBLIC); born = r.randrange(120, 340); size = r.choice((60, 140, 320)); id_ = f"EX_{i}"
        days = sorted((min(born, int(r.triangular(1, born, 12))) for _ in range(size)), reverse=True)
        merged = [[stamp(d + 1), stamp(d)] for d in days[::3]]
        tags = [{"publishedAt": stamp(d), "isDraft": False, "tagName": f"v{k}.0" if not private else f"{name}-secret-{k}"} for k, d in enumerate(days[5::70])]
        repos.append({"id": id_, "name": name, "isPrivate": private, "isFork": False, "isArchived": False, "createdAt": stamp(born), "pushedAt": stamp(1), "description": line, "parent": None, "issues": {"totalCount": 4}, "closed": {"totalCount": 2},
                      "stargazerCount": 0, "releases": {"totalCount": len(tags), "nodes": tags}, "languages": {"edges": [{"size": 10, "node": {"name": lang}}]}})
        with open(os.path.join(folder, "raw", "repos", id_ + ".json"), "w", encoding="utf-8") as f: json.dump({"commits": [[stamp(d), 0] for d in days], "merged": merged}, f)
        if private:
            level = PRIVATE[i - len(PUBLIC)][1]; projects[id_] = {"level": level, **(dict(zip(("name", "line"), SAY[name])) if name in SAY else {})}
    projects["EX_5"]["link"] = "https://example.com/harbour"; projects["EX_0"] = {"name": "Tidepool"}
    levels = {"default": "counted", "excluded_owners": ["other-org"], "timezone": "UTC", "projects": projects,
              "profile": {"intro": "I’m Robin, and I build small odd things.", "links": [["Website", "https://example.com/"]], "tiles": ["Tidepool", "paper-kite", "slow-radio", "moth-atlas"], "place": "UTC", "how": ", on evenings and weekends", "lead": ""}}
    for name, data in (("levels.json", levels), (os.path.join("raw", "repos.json"), {"version": 2, "collectedAt": f"{day}T08:00:00Z", "login": "example", "repos": repos})):
        with open(os.path.join(folder, name), "w", encoding="utf-8") as f: json.dump(data, f, indent=1, ensure_ascii=False)
    return levels


if __name__ == "__main__": make(sys.argv[1])
