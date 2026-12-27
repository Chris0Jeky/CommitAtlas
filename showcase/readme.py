"""Writes the profile README for one day. The three directions take turns; the other two fold out below.
GitHub shows a README without scripts, so the turn is decided when the file is made, once a day."""
import html, os, re
from facts import *
ORDER = "abc"
NAME = {"a": "a mountain range", "b": "engraved rings", "c": "living trails"}
HERO = {"a": "A year of work as a mountain range: each ridge is a project", "b": "A year of work as engraved rings, one for each week", "c": "Trails from one person to the busiest projects"}
SECOND = {"a": ("day", "When the work happens, by hour"), "b": ("ledger", "Where the year went, project by project"), "c": ("fortnight", "The last fourteen days")}


def turn(day): return ORDER[day.toordinal() % 3]


def picture(name, alt, width, phone=True, root="assets/showcase/"):
    """Every mix of phone or wide, light or dark, moving or still. The first source that fits wins."""
    out = ""
    for small in ((True, False) if phone else (False,)):
        for still in (True, False):
            for theme in ("dark", "light"):
                q = [m for m, on in (("(max-width: 600px)", small), ("(prefers-reduced-motion: reduce)", still), ("(prefers-color-scheme: dark)", theme == "dark")) if on]
                if q: out += f'<source media="{" and ".join(q)}" srcset="{root}{name}{".phone" if small else ""}.{theme}{".still" if still else ""}.svg?v={P["to"]}">'
    return f'<picture>{out}<img src="{root}{name}.light.svg?v={P["to"]}" width="{width}" alt="{html.escape(alt)}"></picture>'


def md(t):
    """Plain words in, plain words out: nothing a person types in a description may turn into markup."""
    t = re.sub(r"([\\`*_\[\]()#|~!])", r"\\\1", html.escape(" ".join(t.split()), quote=False))
    return re.sub(r"^(\d*)([-+=.])", r"\1\\\2", t)  # a list or a heading line


def tile(k, i, p, root):
    pic = picture(f"{k}-tile-{i + 1}", f'{p["name"]}: {p["line"]}', 415, False, root)
    return f'<a href="{html.escape(p["link"])}">{pic}</a>' if p["link"] else pic


def readme(k, root="assets/showcase/"):
    tiles = "\n".join(f'{tile(k, i, p, root)}' for i, p in enumerate(TILE))
    cards = [tile(k, len(TILE) + i, p, root) for i, p in enumerate(OWN)]; first, later = cards[:6], cards[6:]
    names = [f'- **{md(c["name"])}**: {md(c["line"])}' for c in P["named"] if c["private"]]
    opens = [md(c["name"]) for c in OWN if c["link"]]; both = " and ".join([", ".join(opens[:-1])] * (len(opens) > 1) + opens[-1:])
    click = f" {both} {'has a public page' if len(opens) == 1 else 'have public pages'}: click {'its card' if len(opens) == 1 else 'their cards'}." if opens else ""
    own = f"### Private work\n\nThe code of these projects is private.{click}\n\n" + "\n".join(first) if first or names else ""
    if later or names: own += f"\n\n<details><summary>See {len(later) + len(names)} more private projects</summary><br>\n\n" + "\n".join(later) + "\n\n" + "\n".join(names) + "\n\n</details>"
    if own: own += "\n\n"
    others = [x for x in ORDER[ORDER.index(k) + 1:] + ORDER[:ORDER.index(k)]]
    more = "\n\n".join(f'<details><summary>See the same work as {NAME[x]}</summary><br>\n\n{picture(x + "-hero", HERO[x], 846, root=root)}\n\n{picture(f"{x}-{SECOND[x][0]}", SECOND[x][1], 846, root=root)}\n\n</details>' for x in others)
    # Says only what is true of the page whoever else is behind it: a private project that is left out is not hinted at.
    if U: count = f" It also counts private projects, {'named only where I chose to' if any(c['private'] for c in P['cards'] + P['named']) else 'without naming them'}. Those without a card add only a rough, cautious number to the year."
    elif OWN: count = " Of the private projects, only those with a card here are in the numbers."
    else: count = " Private projects are not in the numbers." if names else ""
    links = " · ".join(f"[{md(a)}]({b})" for a, b in WHO["links"]); words = "".join(x + "\n\n" for x in (md(WHO["intro"]), links) if x)
    public = "\n".join(f'- [**{md(c["name"])}**]({c["link"]}): {md(c["line"])}' for c in P["named"] if not c["private"])
    work = "### Open the work\n\n" + "".join(x + "\n\n" for x in (tiles, public) if x) if tiles or public else ""
    return f'''{picture(k + "-hero", HERO[k], 846, root=root)}

{words}{work}{own}{picture(f"{k}-{SECOND[k][0]}", SECOND[k][1], 846, root=root)}

{more}

<sub>This page changes its look every day. Counted up to {AS_OF}.{count} Drawn by <a href="https://github.com/Chris0Jeky/CommitAtlas">CommitAtlas</a>.</sub>
'''


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "README.md"), "w", encoding="utf-8", newline="\n") as f: f.write(readme(turn(END + dt.timedelta(days=1))))
