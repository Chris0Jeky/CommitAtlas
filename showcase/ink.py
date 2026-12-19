"""Shared drawing helpers: outlined type, smooth curves, seeded noise. Output is plain SVG, no fonts, no scripts."""
import math, os, random
from functools import lru_cache
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts", "")


@lru_cache(None)
def font(name):
    f = TTFont(FONTS + name + ".ttf")
    return f, f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm, kerning(f)


def kerning(f):
    """Flat pair-kerning lookup from GPOS. Enough for Latin display type."""
    subs = []
    if "GPOS" not in f:
        return lambda a, b: 0
    t = f["GPOS"].table
    wanted = {i for r in t.FeatureList.FeatureRecord if r.FeatureTag == "kern" for i in r.Feature.LookupListIndex}
    for i in wanted:
        for s in t.LookupList.Lookup[i].SubTable:
            s = getattr(s, "ExtSubTable", s)
            if s.LookupType == 2:
                subs.append((s, set(s.Coverage.glyphs)))

    @lru_cache(None)
    def k(a, b):
        for s, cov in subs:
            if a not in cov:
                continue
            if s.Format == 1:
                for p in s.PairSet[s.Coverage.glyphs.index(a)].PairValueRecord:
                    if p.SecondGlyph == b:
                        return (p.Value1.XAdvance if p.Value1 and hasattr(p.Value1, "XAdvance") else 0)
            else:
                v = s.Class1Record[s.ClassDef1.classDefs.get(a, 0)].Class2Record[s.ClassDef2.classDefs.get(b, 0)].Value1
                if v is not None and getattr(v, "XAdvance", 0):
                    return v.XAdvance
        return 0
    return k


def measure(name, size, s, track=0):
    f, gs, cmap, upm, k = font(name)
    names = [cmap.get(ord(c), ".notdef") for c in s]
    w = sum(gs[n].width for n in names) + sum(k(a, b) for a, b in zip(names, names[1:]))
    return w * size / upm + track * max(0, len(s) - 1)


def text(name, size, s, x, y, anchor="start", track=0, **attrs):
    f, gs, cmap, upm, k = font(name)
    names = [cmap.get(ord(c), ".notdef") for c in s]
    assert ".notdef" not in names, f"missing glyph in {s!r}"
    w = measure(name, size, s, track)
    x -= {"start": 0, "middle": w / 2, "end": w}[anchor]
    sc, out, prev = size / upm, [], None
    for n in names:
        if prev:
            x += k(prev, n) * sc + track
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        gs[n].draw(TransformPen(pen, (sc, 0, 0, -sc, x, y)))
        out.append(pen.getCommands())
        x += gs[n].width * sc
        prev = n
    return f'<path d="{"".join(out)}"{attr(attrs)}/>'


def wrap(name, size, s, width):
    lines, cur = [], ""
    for word in s.split():
        t = (cur + " " + word).strip()
        if cur and measure(name, size, t) > width:
            lines.append(cur); cur = word
        else:
            cur = t
    return lines + [cur]


def attr(a):
    return "".join(f' {k.rstrip("_").replace("_", "-")}="{v}"' for k, v in a.items())


def n1(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def poly(points, close=False):
    """Relative path in tenths, so use it inside a group scaled by 0.1."""
    px, py = round(points[0][0] * 10), round(points[0][1] * 10)
    d = [f"M{px} {py}l"]
    for x, y in points[1:]:
        X, Y = round(x * 10), round(y * 10)
        d.append(f"{X - px} {Y - py} "); px, py = X, Y
    return "".join(d).strip() + ("z" if close else "")


def smooth(a, b, v):
    k = min(1, max(0, (v - a) / (b - a)))
    return k * k * (3 - 2 * k)


def interp(vals, t):
    """Monotone-ish cubic through evenly spaced values, t from 0 to 1."""
    p = t * (len(vals) - 1); i = min(int(p), len(vals) - 2); u = p - i
    a, b = vals[max(0, i - 1)], vals[i]
    c, d = vals[i + 1], vals[min(len(vals) - 1, i + 2)]
    m1 = 0 if (b - a) * (c - b) <= 0 else (c - a) / 2
    m2 = 0 if (c - b) * (d - c) <= 0 else (d - b) / 2
    return (2 * u**3 - 3 * u**2 + 1) * b + (u**3 - 2 * u**2 + u) * m1 + (3 * u**2 - 2 * u**3) * c + (u**3 - u**2) * m2


def noise(seed):
    r = random.Random(seed); g = [r.uniform(-1, 1) for _ in range(512)]

    def one(x):
        i = math.floor(x); u = x - i; u = u * u * (3 - 2 * u)
        return g[i % 512] * (1 - u) + g[(i + 1) % 512] * u
    return lambda x, octaves=4: sum(one(x * 2**o + o * 37) / 2**o for o in range(octaves))


def mix(a, b, t):
    a, b = a.lstrip("#"), b.lstrip("#")
    return "#" + "".join(f"{round(int(a[i:i+2], 16) * (1 - t) + int(b[i:i+2], 16) * t):02x}" for i in (0, 2, 4))


def rosette(x, y, lo, hi, petals, weave, strands, depth=.14, steps=240, turn=0):
    d = ""
    for j in range(strands):
        line = []
        for i in range(steps):
            a = math.tau * i / steps; edge = math.cos(petals * a) * depth
            l, h = lo * (1 - edge * .6), hi * (1 + edge)
            r = (l + h) / 2 + (h - l) / 2 * math.sin(weave * a + math.tau * j / strands)
            line.append((x + r * math.cos(a + turn), y + r * math.sin(a + turn)))
        d += poly(line, True)
    return d


def svg(w, h, body, title, desc, css="", defs=""):
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="t d">'
            f'<title id="t">{esc(title)}</title><desc id="d">{esc(desc)}</desc>'
            + (f"<style>{css}</style>" if css else "") + (f"<defs>{defs}</defs>" if defs else "") + body + "</svg>\n")
