"""Step 3, once a day: update.py DATA [--send]. Collect, reduce, draw, check, then put the result in the profile repository.

levels.json names the profile repository and the public identity to commit with:
"send": {"repository": "https://github.com/NAME/NAME", "name": "...", "email": "...@users.noreply.github.com"}.
Without --send nothing is uploaded. Any problem stops the run and leaves the live page as it was. DATA/status.json says how the last run ended.
"""
import datetime as dt, io, json, os, re, shutil, subprocess, sys, tempfile
from zoneinfo import ZoneInfo
import check_leaks, publish, snapshot
HERE = os.path.dirname(os.path.abspath(__file__))


def git(where, *a, at=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_AUTHOR", "GIT_COMMITTER"))}  # these would win over the identity set below
    if at: env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = f"{at}T00:00:00+0000"  # not the minute of the run or the clock of this machine
    r = subprocess.run(["git", "-C", where, *a], env={**env, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}, stdin=subprocess.DEVNULL, timeout=600, capture_output=True, text=True, encoding="utf-8")
    if r.returncode: raise RuntimeError(f"git {a[0]} failed")
    return r.stdout.strip()


def put(data, day, levels):
    """A fresh clone each time, so a failed run leaves nothing behind. Checks exactly what git is about to commit."""
    to = levels["send"]; out = os.path.join(data, "out")
    if not to["email"].endswith("@users.noreply.github.com"): raise RuntimeError("the commit would publish a personal email address")
    with open(os.path.join(data, "raw", "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    with open(os.path.join(data, "published.json"), encoding="utf-8") as f: pub = json.load(f); words = check_leaks.said_by_owner(pub)
    with open(os.path.join(out, "README.md"), encoding="utf-8") as f: used = sorted(set(re.findall(r"assets/showcase/([\w.-]+\.svg)", f.read())))  # a third of the cards: the rest wait for their day
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        git(t, "clone", "-q", "--depth", "1", "--branch", "main", to["repository"], "page"); clone = os.path.join(t, "page"); pics = os.path.join(clone, "assets", "showcase")
        for k, v in (("user.name", to["name"]), ("user.email", to["email"]), ("author.email", to["email"]), ("committer.email", to["email"]), ("author.name", to["name"]), ("committer.name", to["name"]), ("core.autocrlf", "false"), ("commit.gpgsign", "false"), ("core.hooksPath", os.path.join(t, "none"))): git(clone, "config", k, v)
        with open(os.path.join(clone, "README.md"), encoding="utf-8") if os.path.exists(os.path.join(clone, "README.md")) else io.StringIO() as f: live = re.search(r"assets/showcase/[\w.-]+\.svg\?v=(\d{4}-\d\d-\d\d)", f.read())
        if live and snapshot.block_ends(dt.date.fromisoformat(live[1]))[-1].isoformat() not in publish.already_sent(data): raise RuntimeError("sent.json is missing or older than the live page: copy it from where the page was sent last, or published numbers would change")
        shutil.rmtree(pics, ignore_errors=True); os.makedirs(pics); shutil.copy(os.path.join(out, "README.md"), clone)
        for f in used: shutil.copy(os.path.join(out, f), pics)
        git(clone, "add", "-A", "--", "README.md", "assets/showcase")
        if not git(clone, "diff", "--cached", "--name-only"): return "nothing changed"
        if check_leaks.scan([os.path.join(pics, f) for f in used] + [os.path.join(clone, "README.md")], meta, levels, clone, words): raise RuntimeError("the check of the copied files failed")
        git(clone, "commit", "-q", "-m", f"chore(profile): showcase up to {day - dt.timedelta(days=1)}", at=day)
        if set(git(clone, "log", "-1", "--format=%ae %ce").split()) != {to["email"]}: raise RuntimeError("the commit carries another email address")
        with open(os.path.join(data, "sent.json.new"), "w", encoding="utf-8") as f: json.dump(snapshot.remember(pub, publish.already_sent(data)), f, indent=1)
        os.replace(os.path.join(data, "sent.json.new"), os.path.join(data, "sent.json"))  # before the push: better kept and not sent than sent and not kept
        git(clone, "push", "-q", "origin", "main")  # refused if someone else pushed meanwhile; tomorrow's run starts fresh
    return "sent"


def run(data, send):
    with open(os.path.join(data, "levels.json"), encoding="utf-8") as f: levels = json.load(f)
    if subprocess.run(["node", os.path.join(HERE, "collect.mjs"), os.path.join(data, "raw")], stdin=subprocess.DEVNULL, timeout=3 * 3600).returncode: raise RuntimeError("collecting failed")
    day = dt.datetime.now(ZoneInfo(levels.get("timezone", "UTC"))).date(); publish.publish(data, day)
    return put(data, day, levels) if send else "checked, not sent"


if __name__ == "__main__":
    data = os.path.abspath(sys.argv[1]); status = {"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
    try: status["result"] = run(data, "--send" in sys.argv[2:])
    except (Exception, SystemExit) as e: status["failed"] = f"{type(e).__name__}: {e}"[:600]
    with open(os.path.join(data, "status.json"), "w", encoding="utf-8") as f: json.dump(status, f)
    print(status); sys.exit("failed" in status)
