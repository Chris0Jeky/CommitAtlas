"""Loads the published data (nothing else) and turns it into the sentences and series the drawings use."""
import json, os, sys, datetime as dt
HERE = os.path.dirname(os.path.abspath(__file__))
_real = lambda p: os.path.normcase(os.path.realpath(p))
PUBLISHED, OUT = os.environ["SHOWCASE_PUBLISHED"], os.environ["SHOWCASE_OUT"]
_HERE, _PUB, _OUT = _real(HERE), _real(PUBLISHED), _real(OUT)
_PYTHON = tuple({_real(p) for p in [sys.prefix, sys.base_prefix, *sys.path] if p and _real(p) != _HERE and _real(p) != _real(os.getcwd())})


def _under(p, root): return p == root or p.startswith(root.rstrip(os.sep) + os.sep)


def _only_published(event, args):
    """Drawing code may read the reduced file, its own code and fonts, and Python itself. It may write only to the output folder.
    It may not start a program or use the network. Deleting and renaming are not
    watched. This catches mistakes; it is not a sandbox against hostile code."""
    if event in ("subprocess.Popen", "socket.connect", "os.system", "os.exec", "os.posix_spawn", "os.startfile"): raise PermissionError("drawing code may not do this")
    if event not in ("open", "os.listdir", "os.scandir") or not isinstance(args[0], (str, bytes, os.PathLike)): return
    p = _real(os.fsdecode(args[0])); writing = event == "open" and bool((args[2] or 0) & (os.O_WRONLY | os.O_RDWR | os.O_CREAT))
    if _under(p, _OUT) or ("__pycache__" in p.split(os.sep) and any(_under(p, root) for root in (_HERE, *_PYTHON))): return
    if not writing:
        own = _under(p, _HERE) and (p == _HERE or p.endswith(".py") or _under(p, os.path.join(_HERE, "fonts")))
        if p == _PUB or own or any(_under(p, root) for root in _PYTHON): return
    raise PermissionError("drawing code may not open this")


sys.addaudithook(_only_published)
with open(PUBLISHED, encoding="utf-8") as _f: P = json.load(_f)
T, U, WHO = P["totals"], P["unnamed"], P["profile"]
CARD = {c["name"]: c for c in P["cards"]}
TILE = [CARD[n] for n in WHO["tiles"] if n in CARD and not CARD[n]["private"]]
START = dt.date.fromisoformat(P["from"]); END = dt.date.fromisoformat(P["to"])
n = lambda v: f"{v:,}"
s = lambda v, word: f"{v:,} {word}" + ("" if v == 1 else "s")


def last_change(c):
    q = c["quiet_days"]
    return ("no other change this year" if c["released"] else "no change this year") if q is None else "changed yesterday" if q == 0 else f"changed {q + 1} days ago" if q < 60 else f"quiet for {round(q / 30)} months"


def month_ticks():
    """(week position 0..51, short month name) at each month start inside the window."""
    out, d = [], dt.date(START.year, START.month, 1)
    while True:
        d = (d.replace(day=28) + dt.timedelta(days=7)).replace(day=1)
        if d > END: return out
        out.append(((d - START).days / 7, d.strftime("%b")))


worked = lambda c: c["commits"] or c["merged"]  # the same rule as the number of projects in the totals
HOURS = [sum(w[h] for w in P["hours"]) for h in range(24)]
NIGHT = round(100 * sum(HOURS[h] for h in (22, 23, 0, 1, 2, 3, 4, 5)) / max(1, sum(HOURS)))
BUSIEST = max(range(24), key=lambda h: HOURS[h])
NIGHT_SAID = f"{NIGHT}% of it happens at night." if any(HOURS) else "No commits to place in the day yet."
PUBLIC = [c for c in P["cards"] if not c["private"]]
OWN = sorted([c for c in P["cards"] if c["private"]], key=lambda c: -c["merged"])  # private projects the owner gave a full card
UN = f"{U['projects']} {'more ' if OWN else ''}private projects" if U else ""  # those without a card, named or not
U_TO = dt.date.fromisoformat(U["to"]) if U else END; U_DAY = f"{U_TO.day} {U_TO.strftime('%B')}"; LATE = -(-(END - U_TO).days // 7)
UWEEKS = ([v / 4 for v in U["commits"] for _ in range(4)] + [0] * LATE)[LATE:] if U else []  # four-week steps up to U_DAY; nothing is said about the days since
UMERGED, UMONTH = (sum(U["merged"]), U["merged"][-1]) if U else (0, 0)
ABOUT = "About " if U else ""  # a sum with a rough part in it is rough
ON_SHOW = " in the projects on show" if U else ""  # hours, days and weeks leave the others out
STEPS = f" Private projects without a card are drawn together, in rough four-week steps up to {U_DAY}." if U else ""


def tally(*kinds):
    """How much, and in how many projects. A count of zero is left out: with a rough part in it, zero can also mean too little to say."""
    if not T["active"]: return "No commits or merged changes counted this year"
    said = [s(T[k], {"commits": "commit", "merged": "merged change"}[k]) for k in kinds if T[k]]; where = s(T["active"], "project")
    return f"{ABOUT}{' and '.join(said)} in {where}" if said else f"Work in {where}"


MOVING = f"How does one person keep {s(T['active30'], 'project')} moving?" if T["active30"] else "How does one person keep it all moving?"
WEEK = f"{n(T['week']) if T['week'] else 'no' if WHO['lead'] else 'No'} {'change was' if T['week'] == 1 else 'changes were'} merged in the last seven days{ON_SHOW}."
DARK = f"{UN} worked in the dark this year" + (f", with about {n(UMONTH)} changes merged in the four weeks to {U_DAY}." if UMONTH else ".") if U else ""


def rest(k):
    """The private projects a picture does not name: those without a card and the full cards after the first k."""
    more = [c for c in OWN[k:] if worked(c)]; count = (U["projects"] if U else 0) + len(more)
    return (f"{count} {'more ' if OWN else ''}private project{'' if count == 1 else 's'}", [sum(v) for v in zip(*([UWEEKS] if U else []), *[c["weeks"] for c in more])], []) if count else None


AS_OF = f"{END.day} {END.strftime('%B %Y')}"


def write(name, light, dark):
    """Each drawing is a function of (theme, moving). Writes the four files a README picture needs."""
    os.makedirs(OUT, exist_ok=True)
    for theme, f in (("light", light), ("dark", dark)):
        for moving in (True, False):
            p = os.path.join(OUT, f"{name}.{theme}{'' if moving else '.still'}.svg")
            data = f(moving)
            open(p, "w", encoding="utf-8", newline="\n").write(data)
        print(name, theme, round(len(data) / 1024), "KB")
