"""Direction A, "The range": every ridge is a project's year, every bird is merged work."""
import math, random
from ink import *
from facts import *

THEME = {
    "light": dict(sky=["#a9b4f0", "#dcbfe6", "#f9c6bd", "#fddcae"], disc="#fff4dc", far="#d9b3cf", near="#23204d", text="#1d1b45", soft="#3a3563",
                  bird="#2b2858", lamp="#fff0c2", on="#f6ecff", band="#2a2658"),
    "dark": dict(sky=["#060a1f", "#131640", "#3d2c5e", "#a55b5c"], disc="#f6ddb4", far="#5a4470", near="#05060f", text="#f4ecff", soft="#c9bfe6",
                 bird="#e9defa", lamp="#ffd98a", on="#efe6ff", band="#0b0c22"),
}
W = 846


def ridge_points(weeks, base, scale, seed, w=W, rough=1.0, step=3):
    nz = noise(seed); pts = []
    sm = [(weeks[max(0, i - 1)] + 2 * weeks[i] + weeks[min(51, i + 1)]) / 4 for i in range(52)]
    for x in range(0, w + step, step):
        v = math.sqrt(max(0, interp(sm, min(1, x / w)))) * scale
        crag = nz(x / 34, 5) * (2.2 + v * .13) * rough
        pts.append((x, base - v - crag - 4))
    return pts


def area(pts, h, w=W):
    return "M" + "L".join(f"{n1(x)} {n1(y)}" for x, y in pts) + f"L{w} {h}L0 {h}z"


def flock(count, cx, cy, rx, ry, color, moving, seed=5, dur=48, size=1.0):
    r = random.Random(seed); out = []
    K = 36
    def lead(t):
        a = math.tau * t
        return cx + rx * math.sin(a) + rx * .22 * math.sin(2 * a + 1), cy + ry * math.sin(2 * a + .6) + ry * .3 * math.cos(a)
    for i in range(count):
        ang, rad = r.uniform(0, math.tau), math.sqrt(r.random())
        ox, oy, lag, ph = math.cos(ang) * rad * 92, math.sin(ang) * rad * 36, r.uniform(0, .045), r.uniform(0, math.tau)
        pts = []
        for k in range(K + 1):
            t = k / K; x, y = lead(t - lag)
            squeeze = .62 + .38 * math.sin(math.tau * 2 * t + rad * 2.2); tilt = .7 * math.sin(math.tau * t + .8)
            dx = ox * squeeze + 7 * math.sin(math.tau * 3 * t + ph); dy = oy * (1.25 - squeeze * .5) + ox * tilt * .35 + 5 * math.cos(math.tau * 2 * t + ph)
            pts.append((x + dx, y + dy))
        s_ = size * r.uniform(.75, 1.25)
        wing = f"M{n1(-4.6*s_)} {n1(-1.9*s_)}Q{n1(-1.7*s_)} {n1(-2.3*s_)} 0 0Q{n1(1.7*s_)} {n1(-2.3*s_)} {n1(4.6*s_)} {n1(-1.9*s_)}"
        path = f'<path d="{wing}"' + (f' class="w" style="animation-delay:-{r.random():.2f}s"' if moving else "") + "/>"
        x0, y0 = pts[4]
        if moving:
            d = "M" + " ".join(f"{n1(x)} {n1(y)}" for x, y in pts)
            out.append(f'<g>{path}<animateMotion dur="{dur}s" begin="-{dur*4/K:.1f}s" repeatCount="indefinite" path="{d}"/></g>')
        else:
            out.append(f'<g transform="translate({n1(x0)} {n1(y0)})">{path}</g>')
    return f'<g fill="none" stroke="{color}" stroke-width="1.3" stroke-linecap="round">{"".join(out)}</g>'


CSS = "@keyframes f{50%{transform:scaleY(-.55)}}.w{animation:f .62s ease-in-out infinite}@keyframes t{50%{opacity:.35}}.l{animation:t 4s ease-in-out infinite}"


def sky(id_, stops):
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="0" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in zip((0, .38, .7, 1), stops)) + "</linearGradient>"


BIRDS = min(80, T["week"], max(12, round(T["week"] / 25)))


def hero(theme):
    c = THEME[theme]; H = 540
    small = [x for x in PUBLIC[7:] if x["commits"]]
    shown = PUBLIC[:7] + OWN[:4]; top = sorted(shown, key=lambda x: -x["commits"])
    layers = []
    if rest(4): layers.append(rest(4))
    if small: layers.append((f"{len(small)} smaller public projects", [sum(v) for v in zip(*[x["weeks"] for x in small])], []))
    layers += [(x["name"], x["weeks"], x["release_weeks"]) for x in top]

    def draw(moving):
        defs = sky("s", c["sky"]) + f'<radialGradient id="g"><stop offset="0" stop-color="{c["disc"]}" stop-opacity=".75"/><stop offset="1" stop-color="{c["disc"]}" stop-opacity="0"/></radialGradient><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath>'
        b = f'<rect width="{W}" height="{H}" fill="url(#s)"/>'
        if theme == "dark":
            r = random.Random(3)
            b += f'<g fill="#fff">' + "".join(f'<circle cx="{r.randint(8,W-8)}" cy="{n1(r.random()**1.5*250+6)}" r="{n1(r.uniform(.4,1.1))}" opacity="{r.uniform(.3,.9):.1f}"/>' for _ in range(110)) + "</g>"
        b += f'<circle cx="652" cy="236" r="130" fill="url(#g)"/><circle cx="652" cy="236" r="41" fill="{c["disc"]}"/>'
        peak = max([1] + [max(l[1]) for l in layers]); scale = 170 / math.sqrt(peak)
        labels = []; lamps = ""
        for i, (name, weeks, rel) in enumerate(layers):
            k = i / max(1, len(layers) - 1); base = 400 + 112 * k ** .85
            pts = ridge_points(weeks, base, scale, 11 + i, rough=.7 + .5 * k)
            col = mix(c["far"], c["near"], k ** .8); foot = mix(col, c["sky"][3], .34 * (1 - k))
            defs += f'<linearGradient id="r{i}" gradientUnits="userSpaceOnUse" x1="0" y1="{n1(min(y for _, y in pts))}" x2="0" y2="{H}"><stop offset="0" stop-color="{col}"/><stop offset="1" stop-color="{foot}"/></linearGradient>'
            b += f'<path d="{area(pts, H)}" fill="url(#r{i})"/>'
            for w in rel:
                x = (w + .5) / 52 * W; y = pts[min(len(pts) - 1, round(x / 3))][1] - 1.5
                lamps += f'<circle cx="{n1(x)}" cy="{n1(y)}" r="2"' + (f' class="l" style="animation-delay:-{(w*7+i*3)%40/10}s"' if moving else "") + "/>"
            labels.append((name, pts, k, base))
        b += f'<g fill="{c["lamp"]}">{lamps}</g>'
        b += flock(BIRDS, 560, 150, 175, 46, c["bird"], moving)
        # Names sit on their own slope, at the place where the slope is most exposed and no other name is near.
        placed = []
        for i, (name, pts, k, base) in enumerate(labels):
            wd = measure("cond-500", 13.5, name); best = None
            for x0 in range(16, int(W - wd - 12), 6):
                seg = range(x0 // 3, int(x0 + wd) // 3 + 1)
                top_y = max(pts[j][1] for j in seg) + 14
                low = min((labels[m][1][j][1] for m in range(i + 1, len(labels)) for j in seg), default=H - 26)
                room = low - top_y
                if any(abs(top_y - py) < 15 and x0 < px + pw + 12 and px < x0 + wd + 12 for px, py, pw in placed): continue
                score = min(room, 8) * 4 - sum(abs(pts[j][1] - pts[j - 1][1]) for j in seg if j) * .25 + x0 * .02
                if best is None or score > best[0]: best = (score, x0, top_y)
            if best:
                placed.append((best[1], best[2], wd)); labels[i] = (*labels[i], best)
        for lab in labels:
            if len(lab) > 4:
                _, x0, y0 = lab[4]; k = lab[2]
                tone = c["on"] if theme == "dark" or k > .25 else c["text"]
                b += text("cond-500", 13.5, lab[0], x0, y0, fill=tone)
        ticks = month_ticks()
        for w, m in ticks:
            x = w / 52 * W
            if 14 < x < W - 30: b += text("cond-500", 12.5, m, x, H - 10, fill=c["on"], opacity=".8")
        b += text("park-700", 43, "How much can one person", 34, 66, fill=c["text"]) + text("park-700", 43, "build in a year?", 34, 112, fill=c["text"])
        y = 146
        for ln in wrap("sofia-400", 17.5, f"{ABOUT}{n(T['merged'])} merged changes in {s(T['active'], 'project')}{WHO['how']}.", 350):
            b += text("sofia-400", 17.5, ln, 34, y, fill=c["text"]); y += 23
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "A year of work as a mountain range",
                   f"Each ridge is one project, its height the commits in each week up to {AS_OF}.{STEPS} {ABOUT}{n(T['commits'])} commits and {n(T['merged'])} merged changes in {T['active']} projects. "
                   f"Lamps mark releases. " + (f"Each bird stands for about {s(round(T['week'] / BIRDS), 'change')} of the {n(T['week'])} merged in the last seven days{ON_SHOW}." if BIRDS else ""), CSS if moving else "", defs)
    return draw


def day_strip(theme):
    c = THEME[theme]; H = 214
    stops = [(0, "#0b1030"), (.2, "#1c1f55"), (.27, "#c98fb0"), (.33, "#f9d3a8"), (.5, "#a9cdf2"), (.68, "#bcd0f0"), (.78, "#f7b48f"), (.85, "#5d3f7a"), (1, "#0b1030")]

    def draw(moving):
        defs = '<linearGradient id="h">' + "".join(f'<stop offset="{o}" stop-color="{col}"/>' for o, col in stops) + f'</linearGradient><linearGradient id="u" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141743" stop-opacity=".78"/><stop offset=".75" stop-color="#ffd9b0" stop-opacity=".16"/></linearGradient><clipPath id="k"><rect width="{W}" height="{H}" rx="14"/></clipPath>'
        b = f'<rect width="{W}" height="{H}" fill="url(#h)"/><rect width="{W}" height="{H}" fill="url(#u)"/>'
        m = max(HOURS) or 1; r = random.Random(9)
        for i in range(90):
            x = r.choice([r.uniform(0, .2), r.uniform(.87, 1)]) * W
            b += f'<circle cx="{n1(x)}" cy="{n1(r.uniform(6, 120))}" r="{n1(r.uniform(.4,1.1))}" fill="#fff" opacity="{r.uniform(.3,.9):.1f}"/>'
        nz = noise(21); pts = []
        ring = HOURS + HOURS[:1]
        for x in range(0, W + 3, 3):
            v = interp(ring, min(1, x / W)) / m
            pts.append((x, H - 34 - v * 82 - nz(x / 30, 5) * 2.4))
        b += f'<path d="{area(pts, H)}" fill="#14132f"/>'
        for h in range(0, 24, 3):
            b += text("cond-500", 13, f"{h:02d}:00", h / 24 * W + (14 if h == 0 else 0), H - 11, anchor="start" if h == 0 else "middle", fill="#e9e2ff", opacity=".85")
        day = "#fff"
        b += text("park-700", 25, f"{NIGHT}% of it happens at night.", 26, 42, fill=day)
        b += text("sofia-400", 15.5, f"Commits by hour{ON_SHOW}, {WHO['place']} time, all year.", 26, 65, fill=day)
        x, y = BUSIEST / 24 * W, H - 34 - 82
        b += f'<circle cx="{n1(x)}" cy="{n1(y-5)}" r="3" fill="#ffd98a"' + (' class="l"' if moving else "") + "/>"
        b += text("cond-500", 14, f"busiest at {BUSIEST:02d}:00", min(x + 9, W - 110), y - 2, fill="#fff" if BUSIEST < 6 or BUSIEST > 19 else "#1d1b45")
        return svg(W, H, f'<g clip-path="url(#k)">{b}</g>', "When the work happens", f"Commits by hour of day{ON_SHOW}, in {WHO['place']} time. {NIGHT}% fall between 22:00 and 06:00; the busiest hour starts at {BUSIEST}:00.", CSS if moving else "", defs)
    return draw


def tile(theme, p, i):
    c = THEME[theme]; w, H = 415, 172

    def draw(moving):
        defs = sky("s", c["sky"]) + f'<clipPath id="k"><rect width="{w}" height="{H}" rx="12"/></clipPath>'
        b = f'<rect width="{w}" height="{H}" fill="url(#s)"/>'
        m = math.sqrt(max(p["weeks"]) or 1)
        for j, (f, col) in enumerate(((.55, mix(c["far"], c["sky"][2], .35)), (1, mix(c["near"], c["far"], .12)))):
            pts = ridge_points(p["weeks"], H - 22 - 10 * (1 - j), 62 * f / m, 60 + i * 2 + j, w)
            b += f'<path d="{area(pts, H, w)}" fill="{col}"/>'
        for k in p["release_weeks"]:
            x = (k + .5) / 52 * w
            b += f'<circle cx="{n1(x)}" cy="{n1(pts[min(len(pts)-1, round(x/3))][1]-1.5)}" r="2" fill="{c["lamp"]}"' + (f' class="l" style="animation-delay:-{k%4}s"' if moving else "") + "/>"
        b += text("park-700", 23, p["name"], 18, 34, fill=c["text"])
        for j, ln in enumerate(wrap("sofia-400", 14.5, p["line"], w - 40)[:2]): b += text("sofia-400", 14.5, ln, 18, 56 + j * 18, fill=c["text"])
        stat = f"{n(p['merged'])} changes merged" + (f"  ·  {s(p['released'], 'release')}" if p["released"] else "") + f"  ·  {last_change(p)}"
        b += text("cond-500", 13.5, stat, 18, H - 11, fill=c["on"])
        return svg(w, H, f'<g clip-path="url(#k)">{b}</g>', p["name"], f"{p['line']} {stat}. The ridge shows commits per week over the last year.", CSS if moving else "", defs)
    return draw


if __name__ == "__main__":
    write("a-hero", hero("light"), hero("dark"))
    write("a-day", day_strip("light"), day_strip("dark"))
    for i, p in enumerate(TILE + OWN): write(f"a-tile-{i+1}", tile("light", p, i), tile("dark", p, i))
