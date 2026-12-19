"""Direction C, "The colony": trails from one nest to every project, with grains that run where work is landing now."""
import heapq, math, random
from ink import *
from facts import *

THEME = {
    "light": dict(bg="#eef2e2", bg2="#dfe8cf", trail="#4d6b45", glow="#8fae72", grain="#b4480a", node="#1f3b27", text="#16301f", soft="#4c6350", ghost="#9fb08f", lit="#d4631a"),
    "dark": dict(bg="#03110d", bg2="#0b2a20", trail="#2f7a5f", glow="#36a67c", grain="#ffd27a", node="#bff5d4", text="#e6fbee", soft="#93b9a5", ghost="#1d4a3a", lit="#ffcf73"),
}
W, H = 846, 590
NEST = (236, 402)
CSS = "@keyframes r{to{stroke-dashoffset:var(--l)}}.g{fill:none;stroke-linecap:round;animation:r var(--t) linear infinite}@keyframes p{0%,100%{opacity:.2}50%{opacity:.45}}.p{animation:p 3.4s ease-in-out infinite}"
CELL = 7


def field():
    nx, ny = W // CELL + 1, H // CELL + 1; a, b = noise(31), noise(77)
    return nx, ny, [[1 + 2.6 * abs(a(x / 7 + 60 * math.sin(y / 23), 3) + b(y / 6 + 40 * math.sin(x / 19), 3)) for x in range(nx)] for y in range(ny)]


def paths(targets):
    """Like ants: each new path is the cheapest way home, and walking makes a path cheaper for the next one."""
    nx, ny, cost = field(); s0 = (round(NEST[0] / CELL), round(NEST[1] / CELL)); out = []
    for tx, ty in targets:
        goal = (min(nx - 1, round(tx / CELL)), min(ny - 1, round(ty / CELL))); best = {s0: 0}; back = {}; q = [(0, s0)]
        while q:
            d, u = heapq.heappop(q)
            if u == goal: break
            if d > best[u]: continue
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    v = (u[0] + dx, u[1] + dy)
                    if (dx or dy) and 0 <= v[0] < nx and 0 <= v[1] < ny:
                        e = d + cost[v[1]][v[0]] * math.hypot(dx, dy)
                        if e < best.get(v, 1e9): best[v] = e; back[v] = u; heapq.heappush(q, (e, v))
        p = [goal]
        while p[-1] != s0: p.append(back[p[-1]])
        for x, y in p: cost[y][x] = min(cost[y][x], .42)
        out.append(p[::-1])
    return out


def soft(points, rounds=3):
    for _ in range(rounds):
        q = [points[0]]
        for (ax, ay), (bx, by) in zip(points, points[1:]): q += [(ax * .75 + bx * .25, ay * .75 + by * .25), (ax * .25 + bx * .75, ay * .25 + by * .75)]
        points = q + [points[-1]]
    return points


def relax(cells, n_=4):
    p = [(x * CELL, y * CELL) for x, y in cells]
    for _ in range(n_): p = [p[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4) for a, b, c in zip(p, p[1:], p[2:])] + [p[-1]]
    return p[::2] + ([p[-1]] if len(p) % 2 == 0 else [])


def layout():
    busy = lambda rows, k: sorted([c for c in rows if c["month"]], key=lambda c: -c["month"])[:k]
    own = busy(OWN, 6); pub = sorted(own + busy(PUBLIC, 13 - len(own)), key=lambda c: -c["month"])
    r = random.Random(12); spots = []
    # Busiest projects sit nearest the nest's open side; a name needs room, so spots keep their distance.
    for i, c in enumerate(pub):
        wd = max(measure("sofia-700", 14, c["name"]), measure("sofia-400", 12.5, f"{n(c['month'])} in four weeks")) + 24; best = None
        for _ in range(900):
            x, y = r.uniform(330, W - 40), r.uniform(44, H - 60)
            if y < 250 and x < 520: continue
            left = x + wd > W - 14
            box = (x - wd if left else x - 14, y - 20, x + 14 if left else x + wd, y + 30)
            if box[0] < 300: continue
            if any(box[0] < o[2] + 10 and o[0] < box[2] + 10 and box[1] < o[3] + 6 and o[1] < box[3] + 6 for *_, o in spots): continue
            far = math.hypot(x - NEST[0], y - NEST[1]); want = 190 + 34 * i
            near = min((math.hypot(x - a, y - b_) for _, a, b_, *_ in spots), default=200)
            sc = -abs(far - want) * .6 + min(near, 130) * 1.1
            if best is None or sc > best[0]: best = (sc, x, y, left, box)
        if best: spots.append((c, best[1], best[2], best[3], best[4]))
    quiet = []
    if U:
        for i in range(U["active"]):
            a = r.uniform(.12 * math.pi, 1.02 * math.pi); d = r.uniform(80, 340)
            quiet.append((min(W - 8, max(8, NEST[0] + 1.35 * d * math.cos(a))), min(H - 6, NEST[1] + 20 + d * .55 * math.sin(a))))
    return spots, quiet


def hero(theme, state={}):
    c = THEME[theme]
    if not state:
        spots, quiet = layout(); cells = paths([(x, y) for _, x, y, *_ in spots] + quiet)
        flow = [max(1, s_[0]["month"]) for s_ in spots] + [max(1, (U or {}).get("month", 0) / max(1, len(quiet)))] * len(quiet)
        edges = {}
        for p, f in zip(cells, flow):
            for a, b in zip(p, p[1:]): edges[(a, b)] = edges.get((a, b), 0) + f
        state.update(spots=spots, quiet=quiet, cells=cells, flow=flow, edges=edges, big=max([1] + flow), lines=[relax(p) for p in cells])
    S = state; spots, lines = S["spots"], S["lines"]

    def draw(moving):
        r = random.Random(8)
        defs = f'<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="{NEST[0]+120}" cy="{NEST[1]-60}" r="560"><stop offset="0" stop-color="{c["bg2"]}"/><stop offset="1" stop-color="{c["bg"]}"/></radialGradient><filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset=".72" stop-color="{c["bg"]}" stop-opacity="0"/><stop offset="1" stop-color="{c["bg"]}"/></linearGradient>'
        b = f'<rect width="{W}" height="{H}" fill="url(#b)"/>'; np_ = len(spots); wide = lambda f: .9 + 5.2 * math.sqrt(f / S["big"])
        full = [poly(l) for l in lines]
        # Private trails: present and busy, but they carry no name and end in the dark.
        b += f'<g transform="scale(.1)" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="{c["ghost"]}">' + "".join(f'<path d="{d}" stroke-width="{n1(10*wide(S["flow"][np_+i]))}"/>' for i, d in enumerate(full[np_:])) + "</g>"
        b += f'<g stroke="{c["glow"]}" opacity=".35" filter="url(#f)">' + "".join(f'<path d="{d}" stroke-width="{n1(34*wide(S["flow"][i]))}"/>' for i, d in enumerate(full[:np_])) + "</g>"
        b += f'<g stroke="{c["trail"]}">' + "".join(f'<path d="{d}" stroke-width="{n1(10*wide(S["flow"][i]))}"/>' for i, d in enumerate(full[:np_])) + "</g></g>"
        b += f'<rect width="{W}" height="{H}" fill="url(#v)"/>'
        g = ""
        for i, d in enumerate(full):
            named = i < np_; week = spots[i][0]["week"] if named else (U["week"] / max(1, len(S["quiet"])))
            if week < 1: continue
            gap = max(90, min(1600, 5200 / math.sqrt(week))); gaps = [round(gap * r.uniform(.45, 1.6)) for _ in range(5)]
            g += f'<path{" class=" + chr(34) + "g" + chr(34) if moving else ""} d="{d}" fill="none" stroke-linecap="round" stroke="{c["grain"] if named else c["glow"]}" stroke-width="{27 if named else 18}" stroke-dasharray="{" ".join(f"0 {v}" for v in gaps)}" style="--l:{-sum(gaps)};--t:{n1(sum(gaps)/r.uniform(210,300))}s"/>'
        b += f'<g transform="scale(.1)">{g}</g>'
        for i, (p, x, y, left, _) in enumerate(spots):
            R = 3.5 + 7 * math.sqrt(p["month"] / S["big"])
            b += f'<circle cx="{n1(x)}" cy="{n1(y)}" r="{n1(R*2.5)}" fill="{c["lit"]}" opacity=".28"' + (f' class="p" style="animation-delay:-{r.uniform(0,3.4):.1f}s"' if moving else "") + f'/><circle cx="{n1(x)}" cy="{n1(y)}" r="{n1(R)}" fill="{c["node"]}"/>'
            dx, an = (-R * 2.5 - 4, "end") if left else (R * 2.5 + 4, "start")
            halo = dict(stroke=c["bg"], stroke_width=4, stroke_linejoin="round", paint_order="stroke", fill=c["text"])
            b += text("sofia-700", 14, p["name"], x + dx, y + 1, anchor=an, **halo) + text("sofia-400", 12.5, f"{n(p['month'])} in four weeks", x + dx, y + 16, anchor=an, **{**halo, "fill": c["soft"]})
        x, y = NEST
        b += "".join(f'<circle cx="{x}" cy="{y}" r="{q}" fill="none" stroke="{c["node"]}" stroke-width="{w}" opacity="{o}"/>' for q, w, o in ((11, 1.2, .9), (17, .9, .6), (24, .7, .35))) + f'<circle cx="{x}" cy="{y}" r="6" fill="{c["lit"]}"/>'
        halo = dict(stroke=c["bg"], stroke_width=5, stroke_linejoin="round", paint_order="stroke")
        yy = 64
        for ln in wrap("bric-700", 41, f"How does one person keep {T['active30']} projects moving?", 440): b += text("bric-700", 41, ln, 34, yy, fill=c["text"]); yy += 44
        yy -= 8
        for ln in wrap("sofia-400", 16.5, f"{WHO['lead']}{n(T['week'])} changes were merged in the last seven days.", 330): b += text("sofia-400", 16.5, ln, 34, yy, fill=c["text"], **{**halo}); yy += 21
        if U: b += text("sofia-400", 14, f"{U['active']} {'more ' if OWN else ''}private projects work in the dark below: {n(U['month'])} changes in four weeks.", 34, H - 20, fill=c["soft"], **halo)
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "Trails from one person to every active project",
                   "Trail width is changes merged in the last four weeks; running dots show the last seven days. " + "; ".join(f"{q[0]['name']}, {n(q[0]['month'])}" for q in spots) + (f"; {U['active']} private projects together, {n(U['month'])}." if U else "."), CSS if moving else "", defs)
    return draw


def fortnight(theme):
    c = THEME[theme]; rows = sorted([x for x in P["cards"] if sum(x["recent"])], key=lambda x: -sum(x["recent"]))[:10]
    rows = [(x["name"], x["recent"]) for x in rows]
    if U: rows.append((UN, U["recent"]))
    h = 96 + 30 * len(rows) + 14; top = math.sqrt(max([1] + [max(r_[1]) for r_ in rows]))

    def draw(moving):
        b = f'<rect width="{W}" height="{h}" rx="14" fill="{c["bg"]}"/>' + text("bric-700", 25, "The last fourteen days", 34, 46, fill=c["text"])
        X = lambda j: 278 + j * 40
        for j in range(14):
            d = END - dt.timedelta(days=13 - j)
            b += text("sofia-400", 13, f"{d.strftime('%a')[:2]} {d.day}", X(j), 74, anchor="middle", fill=c["soft"])
        for i, (name, rec) in enumerate(rows):
            y = 102 + i * 30; private = U and i == len(rows) - 1
            b += text("sofia-700", 14.5, name, 34, y + 5, fill=c["soft"] if private else c["text"])
            b += f'<path d="M{X(0)} {y}H{X(13)}" stroke="{c["ghost"]}" stroke-width="1"/>'
            for j, v in enumerate(rec):
                if not v: continue
                R = 2 + 11 * math.sqrt(v) / top
                b += f'<circle cx="{X(j)}" cy="{y}" r="{n1(R*1.35)}" fill="{c["glow"] if private else c["lit"]}" opacity=".3"' + (f' class="p" style="animation-delay:{n1(j*.17-3.4)}s"' if moving else "") + f'/><circle cx="{X(j)}" cy="{y}" r="{n1(R*.72)}" fill="{c["trail"] if private else c["lit"]}"/>'
        return svg(W, h, b, "The last fourteen days", "Commits per day. " + "; ".join(f"{a}: {', '.join(map(str, v))}" for a, v in rows) + ".", CSS if moving else "")
    return draw


def tile(theme, p, i):
    c = THEME[theme]; w, h = 415, 172; nz = noise(90 + i); m = math.sqrt(max(p["weeks"]) or 1)
    pts = [(18 + k * (w - 36) / 51, 121 + 8 * math.sin(k / 6 + i) + nz(k / 6, 3) * 4) for k in range(52)]

    def draw(moving):
        b = f'<rect width="{w}" height="{h}" rx="12" fill="{c["bg"]}"/><g transform="scale(.1)" fill="none" stroke-linecap="round"><path d="{poly(pts)}" stroke="{c["ghost"]}" stroke-width="16"/></g>'
        for k, (x, y) in enumerate(pts):
            v = p["weeks"][k]
            if v: b += f'<circle cx="{n1(x)}" cy="{n1(y)}" r="{n1(1.1 + 6.4*math.sqrt(v)/m)}" fill="{c["trail"]}" opacity=".85"/>'
            if k in p["release_weeks"]: b += f'<circle cx="{n1(x)}" cy="{n1(y)}" r="2.4" fill="{c["lit"]}"' + (f' class="p" style="animation-delay:-{k%4}s"' if moving else "") + "/>"
        if moving and p["week"]: b += f'<g transform="scale(.1)"><path class="g" d="{poly(pts)}" stroke="{c["grain"]}" stroke-width="24" stroke-dasharray="0 900 0 1700 0 600" style="--l:-3200;--t:14s"/></g>'
        b += text("bric-700", 22, p["name"], 18, 35, fill=c["text"])
        for j, ln in enumerate(wrap("sofia-400", 14.5, p["line"], w - 40)[:2]): b += text("sofia-400", 14.5, ln, 18, 57 + j * 18, fill=c["text"])
        stat = f"{n(p['merged'])} merged" + (f"  ·  {s(p['released'], 'release')}" if p["released"] else "") + f"  ·  {last_change(p)}"
        b += text("sofia-400", 13.5, stat, 18, h - 13, fill=c["soft"])
        return svg(w, h, b, p["name"], f"{p['line']} {stat}. Beads show commits per week; bright ones mark releases.", CSS if moving else "")
    return draw


if __name__ == "__main__":
    write("c-hero", hero("light"), hero("dark"))
    write("c-fortnight", fortnight("light"), fortnight("dark"))
    for i, p in enumerate(TILE + OWN): write(f"c-tile-{i+1}", tile("light", p, i), tile("dark", p, i))
