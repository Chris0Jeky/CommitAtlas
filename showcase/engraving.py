"""Direction B, "The engraving": the year as fifty-two rings round a 24-hour clock, cut like a banknote."""
import math, random
from ink import *
from facts import *

THEME = {
    "light": dict(paper="#f5efe1", ink="#12352c", soft="#4b6258", rule="#c9c2ae", hot="#c2560c", wash="#e9e2cf"),
    "dark": dict(paper="#0c1a16", ink="#d5e6d6", soft="#9db5a6", rule="#2c4238", hot="#ff9a4d", wash="#12251f"),
}
W = 846
CSS = "@keyframes r{to{stroke-dashoffset:var(--l)}}.g{fill:none;stroke-linecap:round;animation:r var(--t) linear infinite}@keyframes s{to{transform:rotate(360deg)}}.s{animation:s 160s linear infinite}.b{animation:s 110s linear infinite reverse}"


def grains(r, seed):
    """Uneven gaps for dots in a dashed line. The loop has no seam because the offset moves by their exact sum."""
    g = [r.randint(*seed) for _ in range(5)]
    return " ".join(f"0 {v}" for v in g), -sum(g)


def clock(cx, cy, r0, r1, steps=168):
    top = math.sqrt(max(max(w) for w in P["hours"]) or 1); gap = (r1 - r0) / 52
    rings, centre = [], []
    for k, row in enumerate(P["hours"]):
        prev, nxt = P["hours"][max(0, k - 1)], P["hours"][min(51, k + 1)]
        v = [(prev[h] + 2 * row[h] + nxt[h]) / 4 for h in range(24)]
        loop = v + v[:1]; outer, inner, mid = [], [], []
        for i in range(steps):
            t = i / steps; a = math.tau * t - math.pi / 2
            q = math.sqrt(max(0, interp(loop, t))) / top
            r = r0 + gap * (k + .5) + gap * 1.5 * q + .5 * math.sin(a * 9 + k * .55)
            half = .16 + gap * .5 * min(1, q * 1.12)
            c, s_ = math.cos(a), math.sin(a)
            outer.append((cx + (r + half) * c, cy + (r + half) * s_)); inner.append((cx + (r - half) * c, cy + (r - half) * s_)); mid.append((cx + r * c, cy + r * s_))
        rings.append(poly(outer, True) + poly(inner[::-1], True)); centre.append(mid)
    return rings, centre


def hero(theme):
    c = THEME[theme]; H = 590; cx, cy, r0, r1 = 542, 296, 16, 236
    rings, centre = clock(cx, cy, r0, r1)

    def draw(moving):
        b = f'<rect width="{W}" height="{H}" rx="14" fill="{c["paper"]}"/>'
        b += f'<g transform="scale(.1)" fill="{c["ink"]}"><path d="{"".join(rings[:51])}"/><path fill="{c["hot"]}" d="{rings[51]}"/></g>'
        if moving:
            r = random.Random(4); g = ""
            for k in range(9, 52, 3):
                dash, total = grains(r, (170, 900)); hot = k == 51
                g += f'<path class="g" d="{poly(centre[k], True)}" stroke="{c["hot"] if hot else c["paper"]}" stroke-width="{42 if hot else 24}" stroke-dasharray="{dash}" style="--l:{total*(1 if k%2 else -1)};--t:{n1(abs(total)/r.uniform(70,130))}s"/>'
            b += f'<g transform="scale(.1)">{g}</g>'
        for h in range(24):
            a = math.tau * h / 24 - math.pi / 2; R = r1 + 14; l = 7 if h % 6 == 0 else 3
            b += f'<path d="M{n1(cx+R*math.cos(a))} {n1(cy+R*math.sin(a))}L{n1(cx+(R+l)*math.cos(a))} {n1(cy+(R+l)*math.sin(a))}" stroke="{c["soft"]}" stroke-width="1"/>'
        for lab, x, y, an in (("midnight", cx, cy - r1 - 26, "middle"), ("6 am", cx + r1 + 25, cy + 5, "start"), ("noon", cx, cy + r1 + 37, "middle")):
            b += text("sofia-400", 13.5, lab, x, y, anchor=an, fill=c["soft"])
        y = 74
        for ln in ("What does", "a year of", "work look", "like?"): b += text("besley-600", 42, ln, 34, y, fill=c["ink"]); y += 45
        y = 284
        for v, lab in ((n(T["merged"]) if T["merged"] or not U else "–", "changes merged"), (n(T["active"]), "projects worked on"), (n(T["releases"]), "releases")):
            b += text("besley-450", 33, v, 34, y, fill=c["ink"]) + text("sofia-400", 15, lab, 34, y + 19, fill=c["soft"]); y += 66
        y = 506
        for ln in wrap("sofia-400", 14.5, f"Each ring is one week{ON_SHOW}, the newest in orange at the edge. Heavier line, more commits at that hour.", 250): b += text("sofia-400", 14.5, ln, 34, y, fill=c["soft"]); y += 19
        return svg(W, H, b, "A year of work, engraved as rings", f"Fifty-two rings round a 24-hour clock, one for each of the last 52 whole weeks. Line weight is commits at that hour{ON_SHOW}. {tally('commits', 'merged')}. {s(T['releases'], 'release')}{ON_SHOW}.", CSS if moving else "")
    return draw


def ledger(theme):
    c = THEME[theme]
    rows = sorted([x for x in P["cards"] if x["merged"]], key=lambda x: -x["merged"])[:11]
    lines = [(x["name"], x["weeks"], x["merged"], x["week"], x["released"]) for x in rows]
    if U: lines = sorted(lines + [(UN, UWEEKS, UMERGED, None, None)], key=lambda l: -l[2])
    H = 92 + 38 * len(lines) + 30; top = math.sqrt(max([1] + [max(l[1]) for l in lines])); x0, x1 = 262, 628

    def draw(moving):
        b = f'<rect width="{W}" height="{H}" rx="14" fill="{c["paper"]}"/>' + text("besley-600", 25, "Where the year went", 34, 46, fill=c["ink"])
        for lab, x in (("merged", 712), ("last 7 days", 812)): b += text("sofia-400", 13.5, lab, x, 72, anchor="end", fill=c["soft"])
        for w, m in month_ticks():
            x = x0 + w / 52 * (x1 - x0)
            if x < x1 - 14: b += text("sofia-400", 12.5, m, x, 72, fill=c["soft"])
        y = 92
        for i, (name, weeks, merged, week, rel) in enumerate(lines):
            private = U and name == UN
            b += f'<path d="M34 {y}H812" stroke="{c["rule"]}" stroke-width="1"/>'
            # Hairlines, four to the week: a tone made only from lines.
            up = []; step = (x1 - x0) / 208
            for j in range(208):
                v = math.sqrt(max(0, interp(weeks, j / 207))) / top * 14.5
                if v > .25: up.append(f"M{n1(x0+j*step)} {n1(y+19-v)}v{n1(2*v)}")
            b += f'<path d="{"".join(up)}" stroke="{c["hot"] if private else c["ink"]}" stroke-width=".95"/>'
            b += text("besley-450" if not private else "besley-600", 16, name, 34, y + 24.5, fill=c["hot"] if private else c["ink"])
            b += text("besley-450", 17, n(merged) if merged else "–", 712, y + 25, anchor="end", fill=c["ink"]) + text("besley-450", 17, n(week) if week else "–", 812, y + 25, anchor="end", fill=c["ink"])
            y += 38
        b += text("sofia-400", 13.5, "Width of each band is commits per week, on one shared scale." + (f" Private projects without a card are one rough number, up to {U_DAY}." if U else ""), 34, y + 18, fill=c["soft"])
        return svg(W, H, b, "Where the year went", "Commits per week and merged changes: " + ("; ".join(f"{l[0]}, " + (f"{n(l[2])} merged, {n(l[3])} in the last seven days" if l[3] is not None else f"about {n(l[2])} merged" if l[2] else "no number given") for l in lines) or "nothing merged yet") + ".")
    return draw


def months_old(p):
    d = dt.date.fromisoformat(p["born"]); return (END.year - d.year) * 12 + END.month - d.month


def seal(p, x, y, R, c, moving):
    petals = max(3, min(24, months_old(p) + 1)); strands = max(3, min(9, round(math.log2(p["merged"] + 2)) - 2))
    a = rosette(0, 0, R * .56, R * .95, petals, petals + 5, strands, .1, 300); d = rosette(0, 0, R * .2, R * .5, max(3, petals // 2 + 1), 7, max(3, strands - 1), .2, 200)
    k = lambda cl: f' class="{cl}"' if moving else ""
    return (f'<g transform="translate({x} {y}) scale(.1)" fill="none" stroke="{c["ink"]}" stroke-width="7"><g{k("s")}><path d="{a}"/></g><g{k("b")}><path d="{d}" stroke="{c["hot"]}"/></g></g>')


def tile(theme, p, i):
    c = THEME[theme]; w, H = 415, 172

    def draw(moving):
        b = f'<rect width="{w}" height="{H}" rx="12" fill="{c["paper"]}"/>' + seal(p, 70, 80, 54, c, moving)
        x = 144; b += text("besley-600", 20.5, p["name"], x, 42, fill=c["ink"]); y = 65
        for ln in wrap("sofia-400", 14.5, p["line"], w - x - 18)[:3]: b += text("sofia-400", 14.5, ln, x, y, fill=c["ink"]); y += 18
        stat = f"{n(p['merged'])} merged" + (f", {s(p['released'], 'release')}" if p["released"] else "")
        b += text("sofia-700", 13.5, stat, x, 136, fill=c["hot"]) + text("sofia-400", 13.5, last_change(p)[0].upper() + last_change(p)[1:], x, 154, fill=c["soft"])
        return svg(w, H, b, p["name"], f"{p['line']} {stat}; {last_change(p)}. The seal has one petal for each month since the project began and more strands for more merged work.", CSS if moving else "")
    return draw


if __name__ == "__main__":
    write("b-hero", hero("light"), hero("dark"))
    write("b-ledger", ledger("light"), ledger("dark"))
    for i, p in enumerate(TILE + OWN): write(f"b-tile-{i+1}", tile("light", p, i), tile("dark", p, i))
