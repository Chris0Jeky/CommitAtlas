"""Step 2: publish.py DATA DAY. Reduce, draw into an empty folder, run the gate, and only then replace DATA/out.

DATA is a private folder with levels.json and raw/ (see collect.mjs). Nothing is uploaded here.
"""
import datetime as dt, json, os, re, shutil, subprocess, sys, tempfile
import check_leaks, snapshot
HERE = os.path.dirname(os.path.abspath(__file__)); DRAW = ("range.py", "engraving.py", "colony.py", "phone.py", "readme.py")


def drawing_env(published, folder):
    env = {k: v for k, v in os.environ.items() if not re.search("TOKEN|SECRET|PASS|KEY|CREDENTIAL|AUTH|_PAT$", k, re.I)}
    return {**env, "SHOWCASE_PUBLISHED": published, "SHOWCASE_OUT": folder, "PYTHONIOENCODING": "utf-8"}


def draw(published, folder):
    """Each drawing runs on its own and sees only the reduced file."""
    runs = [subprocess.Popen([sys.executable, os.path.join(HERE, f)], env=drawing_env(published, folder), cwd=HERE, stdout=subprocess.DEVNULL) for f in DRAW]
    if any([r.wait() for r in runs]): raise SystemExit("a drawing failed; nothing was published")


def already_sent(data):
    """The blocks of private work that are on the live page: they never change again. Empty before the first upload."""
    path = os.path.join(data, "sent.json")
    if not os.path.exists(path): return {}
    with open(path, encoding="utf-8") as f: return json.load(f)


def publish(data, today, levels_file="levels.json"):
    raw = os.path.join(data, "raw")
    with open(os.path.join(data, levels_file), encoding="utf-8") as f: levels = json.load(f)
    sent = already_sent(data); pub = snapshot.build(raw, levels, today, sent)
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, "published.json"); new = os.path.join(t, "out")
        with open(p, "w", encoding="utf-8") as f: json.dump(pub, f)
        os.mkdir(new); draw(p, new)
        bad = check_leaks.gate(raw, levels, today, pub, new, sent)
        if bad: raise SystemExit("stopped, nothing was published: " + "; ".join(sorted(set(re.sub(r" in (the name of )?file \d+", r" in \1a file", b) for b in bad))))
        out = os.path.join(data, "out"); shutil.rmtree(out, ignore_errors=True); shutil.copytree(new, out)  # old drawings never survive a level change
        with open(os.path.join(data, "published.json"), "w", encoding="utf-8") as f: json.dump(pub, f, indent=1)
    return pub


if __name__ == "__main__":
    pub = publish(os.path.abspath(sys.argv[1]), dt.date.fromisoformat(sys.argv[2]), *sys.argv[3:4])
    print(f"clean: {len(os.listdir(os.path.join(sys.argv[1], 'out')))} files from {pub['totals']['active']} active projects")
