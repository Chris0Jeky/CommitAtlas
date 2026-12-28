"""Step 3, once a day: update.py DATA [--send]. Collect, reduce, draw, check, then put the result in the profile repository.

levels.json names the profile repository and the public identity to commit with:
"send": {"repository": "https://github.com/NAME/NAME", "name": "...", "email": "...@users.noreply.github.com"}.
Without --send nothing is uploaded. Any problem stops the run and leaves the live page as it was. DATA/status.json says how the last run ended.
"""
import datetime as dt, json, os, re, shutil, subprocess, sys, tempfile
from zoneinfo import ZoneInfo
import check_leaks, publish, snapshot
HERE = os.path.dirname(os.path.abspath(__file__))


def git(where, *a, at=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_AUTHOR", "GIT_COMMITTER"))}  # these would win over the identity set below
    if at: env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = f"{at}T00:00:00+0000"  # not the minute of the run or the clock of this machine
    r = subprocess.run(["git", "-C", where, *a], env={**env, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}, stdin=subprocess.DEVNULL, timeout=600, capture_output=True, text=True, encoding="utf-8")
    if r.returncode: raise RuntimeError(f"git {a[0]} failed")
    return r.stdout.strip()


SAID = "chore(profile): showcase up to "


def clone_of(levels, folder, *a):
    """The whole list of commits, but only the files of the newest: old pictures stay on the server."""
    git(folder, "clone", "-q", "--filter=blob:none", "--single-branch", "--branch", "main", *a, levels["send"]["repository"], "page"); return os.path.join(folder, "page")


def last_sent(clone):
    """The newest day the profile repository ever showed, from the commits this tool made and from the page itself. So a README
    written by hand, or a page that was taken back, does not hide that numbers were sent. None before the first upload."""
    days = re.findall("^" + re.escape(SAID) + r"(\d{4}-\d\d-\d\d)$", git(clone, "log", "--format=%s"), re.M); page = os.path.join(clone, "README.md")
    if os.path.exists(page):
        with open(page, encoding="utf-8") as f: days += re.findall(r"assets/showcase/[\w.-]+\.svg\?v=(\d{4}-\d\d-\d\d)", f.read())
    return max(days, default=None)


def settle(data, levels):
    """The last upload ended before we knew whether it arrived. Its numbers count as sent only if its commit is there: otherwise
    nobody saw them, and they are worked out again with today's levels."""
    path = os.path.join(data, "sending.json")
    if not os.path.exists(path): return
    with open(path, encoding="utf-8") as f: last = json.load(f)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t: arrived = last["commit"] in git(clone_of(levels, t, "--no-checkout"), "log", "--format=%H").split()
    if arrived: keep(data, last["sent"])
    os.remove(path)


def keep(data, sent, name="sent.json"):
    with open(os.path.join(data, name + ".new"), "w", encoding="utf-8") as f: json.dump(sent, f, indent=1)
    os.replace(os.path.join(data, name + ".new"), os.path.join(data, name))


def put(data, day, levels):
    """A fresh clone each time, so a failed run leaves nothing behind. Checks exactly what git is about to commit."""
    if os.path.exists(os.path.join(data, "sending.json")): raise RuntimeError("it is not settled whether the last upload arrived")
    to = levels["send"]; out = os.path.join(data, "out")
    if not to["email"].endswith("@users.noreply.github.com"): raise RuntimeError("the commit would publish a personal email address")
    with open(os.path.join(data, "raw", "repos.json"), encoding="utf-8") as f: meta = json.load(f)
    with open(os.path.join(data, "published.json"), encoding="utf-8") as f: pub = json.load(f); words = check_leaks.said_by_owner(pub)
    with open(os.path.join(out, "README.md"), encoding="utf-8") as f: used = sorted(set(re.findall(r"assets/showcase/([\w.-]+\.svg)", f.read())))  # a third of the cards: the rest wait for their day
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        clone = clone_of(levels, t); pics = os.path.join(clone, "assets", "showcase")
        for k, v in (("user.name", to["name"]), ("user.email", to["email"]), ("author.email", to["email"]), ("committer.email", to["email"]), ("author.name", to["name"]), ("committer.name", to["name"]), ("core.autocrlf", "false"), ("commit.gpgsign", "false"), ("core.hooksPath", os.path.join(t, "none"))): git(clone, "config", k, v)
        live = last_sent(clone)
        if live and snapshot.block_ends(dt.date.fromisoformat(live))[-1].isoformat() not in publish.already_sent(data): raise RuntimeError("sent.json is missing or older than the page that was sent last: copy it from where the page was sent last, or published numbers would change")
        shutil.rmtree(pics, ignore_errors=True); os.makedirs(pics); shutil.copy(os.path.join(out, "README.md"), clone)
        for f in used: shutil.copy(os.path.join(out, f), pics)
        git(clone, "add", "-A", "--", "README.md", "assets/showcase")
        if not git(clone, "diff", "--cached", "--name-only"): return "nothing changed"
        if check_leaks.scan([os.path.join(pics, f) for f in used] + [os.path.join(clone, "README.md")], meta, levels, clone, words): raise RuntimeError("the check of the copied files failed")
        git(clone, "commit", "-q", "-m", f"{SAID}{day - dt.timedelta(days=1)}", at=day)
        if set(git(clone, "log", "-1", "--format=%ae %ce").split()) != {to["email"]}: raise RuntimeError("the commit carries another email address")
        sent = snapshot.remember(pub, publish.already_sent(data)); keep(data, {"commit": git(clone, "rev-parse", "HEAD"), "sent": sent}, "sending.json")
        git(clone, "push", "-q", "origin", "main")  # refused if someone else pushed meanwhile; the next run settles it and starts fresh
        keep(data, sent); os.remove(os.path.join(data, "sending.json"))
    return "sent"


def run(data, send):
    with open(os.path.join(data, "levels.json"), encoding="utf-8") as f: levels = json.load(f)
    settle(data, levels)
    if subprocess.run(["node", os.path.join(HERE, "collect.mjs"), os.path.join(data, "raw")], stdin=subprocess.DEVNULL, timeout=3 * 3600).returncode: raise RuntimeError("collecting failed")
    day = dt.datetime.now(ZoneInfo(levels.get("timezone", "UTC"))).date(); publish.publish(data, day)
    return put(data, day, levels) if send else "checked, not sent"


if __name__ == "__main__":
    data = os.path.abspath(sys.argv[1]); status = {"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
    try: status["result"] = run(data, "--send" in sys.argv[2:])
    except (Exception, SystemExit) as e: status["failed"] = f"{type(e).__name__}: {e}"[:600]
    with open(os.path.join(data, "status.json"), "w", encoding="utf-8") as f: json.dump(status, f)
    print(status); sys.exit("failed" in status)
