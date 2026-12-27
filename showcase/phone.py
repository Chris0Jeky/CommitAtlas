"""Phone versions of the six wide pictures: 480 units wide, so on a phone nothing is smaller than about 11 px."""
import math, random
import range as A, engraving as B, colony as C
from ink import *
from facts import *
W = 480


def range_hero(theme):
    c = A.THEME[theme]; H = 660
    shown = PUBLIC[:4] + OWN[:2]; names = {x["name"] for x in shown}
    small = [x for x in PUBLIC if x["commits"] and x["name"] not in names]; layers = []
    if rest(2): layers.append(rest(2))
    if small: layers.append((f"{len(small)} more public projects", [sum(v) for v in zip(*[x["weeks"] for x in small])], []))
    layers += [(x["name"], x["weeks"], x["release_weeks"]) for x in sorted(shown, key=lambda x: -x["commits"])]

    def draw(moving):
        defs = A.sky("s", c["sky"]) + f'<radialGradient id="g"><stop offset="0" stop-color="{c["disc"]}" stop-opacity=".75"/><stop offset="1" stop-color="{c["disc"]}" stop-opacity="0"/></radialGradient><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath>'
        b = f'<rect width="{W}" height="{H}" fill="url(#s)"/>'
        if theme == "dark":
            r = random.Random(3); b += '<g fill="#fff">' + "".join(f'<circle cx="{r.randint(6,W-6)}" cy="{n1(r.random()**1.3*330+6)}" r="{n1(r.uniform(.6,1.4))}" opacity="{r.uniform(.3,.9):.1f}"/>' for _ in range(80)) + "</g>"
        b += f'<circle cx="352" cy="300" r="120" fill="url(#g)"/><circle cx="352" cy="300" r="40" fill="{c["disc"]}"/>'
        scale = 165 / math.sqrt(max([1] + [max(l[1]) for l in layers])); got = []; lamps = ""
        for i, (name, weeks, rel) in enumerate(layers):
            k = i / max(1, len(layers) - 1); pts = A.ridge_points(weeks, 462 + 150 * k ** .9, scale, 11 + i, W, .7 + .5 * k)
            col = mix(c["far"], c["near"], k ** .8); foot = mix(col, c["sky"][3], .34 * (1 - k))
            defs += f'<linearGradient id="r{i}" gradientUnits="userSpaceOnUse" x1="0" y1="{n1(min(y for _, y in pts))}" x2="0" y2="{H}"><stop offset="0" stop-color="{col}"/><stop offset="1" stop-color="{foot}"/></linearGradient>'
            b += f'<path d="{A.area(pts, H, W)}" fill="url(#r{i})"/>'; got.append((name, pts, k))
            for w in rel:
                x = (w + .5) / 52 * W; lamps += f'<circle cx="{n1(x)}" cy="{n1(pts[min(len(pts)-1, round(x/3))][1]-1.5)}" r="2.4"' + (f' class="l" style="animation-delay:-{(w*7+i*3)%40/10}s"' if moving else "") + "/>"
        b += f'<g fill="{c["lamp"]}">{lamps}</g>' + A.flock(min(60, A.BIRDS), 300, 252, 96, 30, c["bird"], moving, size=1.15)
        placed = []
        for i, (name, pts, k) in enumerate(got):
            wd = measure("cond-500", 18, name); best = None
            for x0 in range(16, int(W - wd - 12), 5):
                seg = range(x0 // 3, int(x0 + wd) // 3 + 1); y = max(pts[j][1] for j in seg) + 18
                low = min((g[1][j][1] for g in got[i + 1:] for j in seg), default=H - 32)
                if any(abs(y - q) < 20 and x0 < p + pw + 12 and p < x0 + wd + 12 for p, q, pw in placed): continue
                score = min(low - y, 8) * 4 - sum(abs(pts[j][1] - pts[j - 1][1]) for j in seg if j) * .25
                if best is None or score > best[0]: best = (score, x0, y)
            if best: placed.append((best[1], best[2], wd)); b += text("cond-500", 18, name, best[1], best[2], fill=c["on"] if theme == "dark" or k > .25 else c["text"])
        for w, m in month_ticks()[::2]:
            x = w / 52 * W
            if 14 < x < W - 34: b += text("cond-500", 16, m, x, H - 12, fill=c["on"], opacity=".85")
        y = 62
        for ln in wrap("park-700", 36, "How much can one person build in a year?", W - 48): b += text("park-700", 36, ln, 24, y, fill=c["text"]); y += 41
        for ln in wrap("sofia-400", 20, f"{ABOUT}{n(T['merged'])} merged changes in {s(T['active'], 'project')}{WHO['how']}.", W - 60): b += text("sofia-400", 20, ln, 24, y, fill=c["text"]); y += 26
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "A year of work as a mountain range", f"Each ridge is a project, its height the commits in each week up to {AS_OF}.{STEPS} {ABOUT}{n(T['merged'])} merged changes in {T['active']} projects.", A.CSS if moving else "", defs)
    return draw


def range_day(theme):
    H = 250; stops = [(0, "#0b1030"), (.2, "#1c1f55"), (.27, "#c98fb0"), (.33, "#f9d3a8"), (.5, "#a9cdf2"), (.68, "#bcd0f0"), (.78, "#f7b48f"), (.85, "#5d3f7a"), (1, "#0b1030")]

    def draw(moving):
        defs = '<linearGradient id="h">' + "".join(f'<stop offset="{o}" stop-color="{q}"/>' for o, q in stops) + f'</linearGradient><linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141743" stop-opacity=".9"/><stop offset=".45" stop-color="#141743" stop-opacity=".62"/><stop offset=".8" stop-color="#ffd9b0" stop-opacity=".16"/></linearGradient><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath>'
        b = f'<rect width="{W}" height="{H}" fill="url(#h)"/><rect width="{W}" height="{H}" fill="url(#u)"/>'; nz = noise(21); ring = HOURS + HOURS[:1]; m = max(HOURS) or 1
        pts = [(x, H - 40 - interp(ring, min(1, x / W)) / m * 84 - nz(x / 30, 5) * 2.4) for x in range(0, W + 3, 3)]
        b += f'<path d="{A.area(pts, H, W)}" fill="#14132f"/>'
        for h in range(0, 24, 6): b += text("cond-500", 17, f"{h:02d}:00", h / 24 * W + (14 if h == 0 else 0), H - 13, anchor="start" if h == 0 else "middle", fill="#e9e2ff")
        b += text("park-700", 27, f"{NIGHT}% of it happens at night.", 24, 46, fill="#fff") + "".join(text("sofia-400", 19, ln, 24, 74 + 23 * i, fill="#fff") for i, ln in enumerate(wrap("sofia-400", 19, f"Commits by hour{ON_SHOW}, {WHO['place']} time, all year.", W - 48)))
        x = BUSIEST / 24 * W; lab = f"busiest at {BUSIEST:02d}:00"; right = x + 12 + measure("cond-500", 18, lab) < W - 12
        b += f'<circle cx="{n1(x)}" cy="{H-40-84-8}" r="3.5" fill="#ffd98a"' + (' class="l"' if moving else "") + "/>" + text("cond-500", 18, lab, x + (10 if right else -10), H - 40 - 84 - 5, anchor="start" if right else "end", fill="#fff")
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "When the work happens", f"{NIGHT}% of commits{ON_SHOW} fall between 22:00 and 06:00, {WHO['place']} time.", A.CSS if moving else "", defs)
    return draw


def rings_hero(theme):
    c = B.THEME[theme]; H = 770; cx, cy, r1 = 224, 436, 182; rings, centre = B.clock(cx, cy, 14, r1)

    def draw(moving):
        b = f'<rect width="{W}" height="{H}" rx="14" fill="{c["paper"]}"/><g transform="scale(.1)" fill="{c["ink"]}"><path d="{"".join(rings[:51])}"/><path fill="{c["hot"]}" d="{rings[51]}"/></g>'
        if moving:
            r = random.Random(4); g = ""
            for k in range(9, 52, 3):
                dash, total = B.grains(r, (170, 900)); hot = k == 51
                g += f'<path class="g" d="{poly(centre[k], True)}" stroke="{c["hot"] if hot else c["paper"]}" stroke-width="{40 if hot else 22}" stroke-dasharray="{dash}" style="--l:{total*(1 if k%2 else -1)};--t:{n1(abs(total)/r.uniform(60,110))}s"/>'
            b += f'<g transform="scale(.1)">{g}</g>'
        for h in range(24):
            a = math.tau * h / 24 - math.pi / 2; R = r1 + 12; l = 7 if h % 6 == 0 else 3
            b += f'<path d="M{n1(cx+R*math.cos(a))} {n1(cy+R*math.sin(a))}L{n1(cx+(R+l)*math.cos(a))} {n1(cy+(R+l)*math.sin(a))}" stroke="{c["soft"]}" stroke-width="1.2"/>'
        for lab, x, y, an in (("midnight", cx, cy - r1 - 25, "middle"), ("6 am", cx + r1 + 23, cy + 6, "start"), ("noon", cx, cy + r1 + 37, "middle")): b += text("sofia-400", 17, lab, x, y, anchor=an, fill=c["soft"])
        y = 62
        for ln in wrap("besley-600", 37, "What does a year of work look like?", W - 48): b += text("besley-600", 37, ln, 24, y, fill=c["ink"]); y += 42
        for x, v, lab in ((24, T["merged"], "changes merged"), (184, T["active"], "projects"), (330, T["releases"], "releases")): b += text("besley-450", 32, n(v), x, 168, fill=c["ink"]) + text("sofia-400", 18, lab, x, 190, fill=c["soft"])
        y = 694
        for ln in wrap("sofia-400", 18.5, f"Each ring is one week{ON_SHOW}, the newest in orange at the edge. Heavier line, more commits at that hour.", W - 48): b += text("sofia-400", 18.5, ln, 24, y, fill=c["soft"]); y += 24
        return svg(W, H, b, "A year of work, engraved as rings", f"One ring for each of the last 52 whole weeks, round a 24-hour clock. {ABOUT}{n(T['merged'])} merged changes, {T['active']} projects, {T['releases']} releases{ON_SHOW}.", B.CSS if moving else "")
    return draw


def rings_ledger(theme):
    c = B.THEME[theme]; lines = [(x["name"], x["weeks"], x["merged"], x["week"]) for x in sorted([x for x in P["cards"] if x["merged"]], key=lambda x: -x["merged"])[:8]]
    if U: lines = sorted(lines + [(UN, UWEEKS, UMERGED, None)], key=lambda l: -l[2])
    H = 100 + 66 * len(lines) + (84 if U else 62); top = math.sqrt(max([1] + [max(l[1]) for l in lines]))

    def draw(moving):
        b = f'<rect width="{W}" height="{H}" rx="14" fill="{c["paper"]}"/>' + text("besley-600", 28, "Where the year went", 24, 50, fill=c["ink"])
        for lab, x in (("merged", 366), ("7 days", 456)): b += text("sofia-400", 17, lab, x, 86, anchor="end", fill=c["soft"])
        y = 100
        for i, (name, weeks, merged, week) in enumerate(lines):
            hot = U and name == UN; up = []
            for j in range(208):
                v = math.sqrt(max(0, interp(weeks, j / 207))) / top * 13
                if v > .25: up.append(f"M{n1(24+j*432/208)} {n1(y+47-v)}v{n1(2*v)}")
            b += f'<path d="M24 {y}H456" stroke="{c["rule"]}"/><path d="{"".join(up)}" stroke="{c["hot"] if hot else c["ink"]}" stroke-width="1.1"/>'
            b += text("besley-600" if hot else "besley-450", 19, name, 24, y + 25, fill=c["hot"] if hot else c["ink"]) + text("besley-450", 20, n(merged) if merged else "–", 366, y + 25, anchor="end", fill=c["ink"]) + text("besley-450", 20, n(week) if week else "–", 456, y + 25, anchor="end", fill=c["ink"]); y += 66
        y += 22
        for ln in wrap("sofia-400", 17.5, "Each band is the last 52 weeks, wider where there were more commits." + (f" Private projects without a card are one rough number, up to {U_DAY}." if U else ""), W - 48): b += text("sofia-400", 17.5, ln, 24, y, fill=c["soft"]); y += 22
        return svg(W, H, b, "Where the year went", "; ".join(f"{l[0]}, " + (f"{n(l[2])} merged, {n(l[3])} in the last seven days" if l[3] is not None else f"about {n(l[2])} merged" if l[2] else "no number given") for l in lines) + ".")
    return draw


def colony_layout():
    """The same trails, grown downwards: named projects beside the nest, private ones below it."""
    C.W, C.H, C.NEST = W, 800, (58, 470); r = random.Random(5); spots = []
    busy = lambda rows, k: sorted([x for x in rows if x["month"]], key=lambda x: -x["month"])[:k]
    own = busy(OWN, 3)
    for i, p in enumerate(sorted(own + busy(PUBLIC, 7 - len(own)), key=lambda x: -x["month"])):
        wd = max(measure("sofia-700", 18.5, p["name"]), measure("sofia-400", 16, f"{n(p['month'])} in four weeks")) + 32; best = None
        for _ in range(1500):
            x, y = r.uniform(120, W - 24), r.uniform(272, 640); left = x + wd > W - 12; box = (x - wd if left else x - 22, y - 24, x + 22 if left else x + wd, y + 34)
            if box[0] < 100 or any(box[0] < o[2] + 8 and o[0] < box[2] + 8 and box[1] < o[3] + 6 and o[1] < box[3] + 6 for *_, o in spots): continue
            near = min((math.hypot(x - a, y - q) for _, a, q, *_ in spots), default=160); sc = min(near, 150) - abs(math.hypot(x - 58, y - 470) - 130 - 34 * i) * .5
            if best is None or sc > best[0]: best = (sc, x, y, left, box)
        if best: spots.append((p, *best[1:]))
    quiet = []
    for _ in range(U["projects"] if U else 0):
        a = r.uniform(.02, .62) * math.pi; d = r.uniform(90, 400); quiet.append((min(W - 8, max(8, 58 + d * 1.1 * math.cos(a))), min(770, 500 + d * .8 * math.sin(a) + r.uniform(0, 40))))
    cells = C.paths([(q[1], q[2]) for q in spots] + quiet)
    flow = [max(1, q[0]["month"]) for q in spots] + [max(1, UMONTH / max(1, len(quiet)))] * len(quiet)
    return spots, [poly(C.relax(p)) for p in cells], flow, max([1] + flow)


def colony_hero(theme, got=[]):
    if not got: got.extend(colony_layout())
    c = C.THEME[theme]; H = 800; spots, full, flow, big = got; k_ = len(spots); X, Y = 58, 470

    def draw(moving):
        r = random.Random(8); wide = lambda f: 1.1 + 5.6 * math.sqrt(f / big)
        defs = f'<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="200" cy="470" r="420"><stop offset="0" stop-color="{c["bg2"]}"/><stop offset="1" stop-color="{c["bg"]}"/></radialGradient><filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset=".78" stop-color="{c["bg"]}" stop-opacity="0"/><stop offset=".95" stop-color="{c["bg"]}"/></linearGradient>'
        lines = lambda a, z, q, col, extra="": f'<g stroke="{col}"{extra}>' + "".join(f'<path d="{full[i]}" stroke-width="{n1(q*wide(flow[i]))}"/>' for i in range(a, z)) + "</g>"
        b = f'<rect width="{W}" height="{H}" fill="url(#b)"/><g transform="scale(.1)" fill="none" stroke-linecap="round" stroke-linejoin="round">' + lines(k_, len(full), 10, c["ghost"]) + lines(0, k_, 34, c["glow"], ' opacity=".35" filter="url(#f)"') + lines(0, k_, 10, c["trail"]) + f'</g><rect width="{W}" height="{H}" fill="url(#v)"/>'; g = ""
        for i, d in enumerate(full):
            week = spots[i][0]["week"] if i < k_ else 0
            if week < 1: continue
            gap = max(90, min(1600, 5200 / math.sqrt(week))); gaps = [round(gap * r.uniform(.45, 1.6)) for _ in range(5)]
            g += f'<path{" class=" + chr(34) + "g" + chr(34) if moving else ""} d="{d}" fill="none" stroke-linecap="round" stroke="{c["grain"] if i < k_ else c["glow"]}" stroke-width="{32 if i < k_ else 22}" stroke-dasharray="{" ".join(f"0 {v}" for v in gaps)}" style="--l:{-sum(gaps)};--t:{n1(sum(gaps)/r.uniform(180,260))}s"/>'
        b += f'<g transform="scale(.1)">{g}</g>'
        for p, x, y, left, _ in spots:
            R = 4.5 + 7 * math.sqrt(p["month"] / big); dx, an = (-R * 2.2 - 5, "end") if left else (R * 2.2 + 5, "start")
            b += f'<circle cx="{n1(x)}" cy="{n1(y)}" r="{n1(R*2.2)}" fill="{c["lit"]}" opacity=".28"' + (f' class="p" style="animation-delay:-{r.uniform(0,3.4):.1f}s"' if moving else "") + f'/><circle cx="{n1(x)}" cy="{n1(y)}" r="{n1(R)}" fill="{c["node"]}"/>'
            halo = dict(stroke=c["bg"], stroke_width=5, stroke_linejoin="round", paint_order="stroke")
            b += text("sofia-700", 18.5, p["name"], x + dx, y + 2, anchor=an, fill=c["text"], **halo) + text("sofia-400", 16, f"{n(p['month'])} in four weeks", x + dx, y + 21, anchor=an, fill=c["soft"], **halo)
        b += "".join(f'<circle cx="{X}" cy="{Y}" r="{q}" fill="none" stroke="{c["node"]}" stroke-width="{w}" opacity="{o}"/>' for q, w, o in ((13, 1.4, .9), (20, 1, .6), (28, .8, .35))) + f'<circle cx="{X}" cy="{Y}" r="7.5" fill="{c["lit"]}"/>'; y = 62
        for ln in wrap("bric-700", 38, f"How does one person keep {T['active30']} projects moving?", W - 48): b += text("bric-700", 38, ln, 24, y, fill=c["text"]); y += 41
        for ln in wrap("sofia-400", 20, f"{WHO['lead']}{n(T['week'])} changes were merged in the last seven days{ON_SHOW}.", W - 56): b += text("sofia-400", 20, ln, 24, y, fill=c["text"]); y += 26
        if U:
            y = H - 42
            for ln in wrap("sofia-400", 18, f"{UN} work in the dark below" + (f": about {n(UMONTH)} changes in the four weeks to {U_DAY}." if UMONTH else "."), W - 48): b += text("sofia-400", 18, ln, 24, y, fill=c["soft"], stroke=c["bg"], stroke_width=5, stroke_linejoin="round", paint_order="stroke"); y += 23
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "Trails from one person to every active project", "Trail width is changes merged in the last four weeks. " + "; ".join(f"{q[0]['name']}, {n(q[0]['month'])}" for q in spots) + ".", C.CSS if moving else "", defs)
    return draw


def colony_fortnight(theme):
    c = C.THEME[theme]; rows = [(x["name"], x["recent"]) for x in sorted([x for x in P["cards"] if sum(x["recent"])], key=lambda x: -sum(x["recent"]))[:8]]
    H = 100 + 60 * len(rows) + 10; top = math.sqrt(max([1] + [max(q[1]) for q in rows])); X = lambda j: 38 + j * 31

    def draw(moving):
        b = f'<rect width="{W}" height="{H}" rx="14" fill="{c["bg"]}"/>' + text("bric-700", 28, "The last fourteen days", 24, 48, fill=c["text"])
        for j in range(0, 14): b += text("sofia-400", 16.5, str((END - dt.timedelta(days=13 - j)).day), X(j), 84, anchor="middle", fill=c["soft"])
        for i, (name, rec) in enumerate(rows):
            y = 100 + i * 60
            b += text("sofia-700", 18.5, name, 24, y + 20, fill=c["text"]) + f'<path d="M{X(0)} {y+42}H{X(13)}" stroke="{c["ghost"]}"/>'
            for j, v in enumerate(rec):
                if not v: continue
                R = 2.4 + 9 * math.sqrt(v) / top
                b += f'<circle cx="{X(j)}" cy="{y+42}" r="{n1(R*1.35)}" fill="{c["lit"]}" opacity=".3"' + (f' class="p" style="animation-delay:{n1(j*.17-3.4)}s"' if moving else "") + f'/><circle cx="{X(j)}" cy="{y+42}" r="{n1(R*.75)}" fill="{c["lit"]}"/>'
        return svg(W, H, b, "The last fourteen days", f"Commits per day{ON_SHOW}. " + "; ".join(f"{a}: {', '.join(map(str, v))}" for a, v in rows) + ".", C.CSS if moving else "")
    return draw


if __name__ == "__main__":
    for name, f in (("a-hero", range_hero), ("a-day", range_day), ("b-hero", rings_hero), ("b-ledger", rings_ledger), ("c-hero", colony_hero), ("c-fortnight", colony_fortnight)): write(name + ".phone", f("light"), f("dark"))
