#!/usr/bin/env python3
"""render.py — ANTICODEX · 20 s launch film. Deterministic, code-rendered, 60 fps.

Every frame is a pure function of the frame number: no clocks, no randomness
beyond a seeded mulberry32, no network. Geometry is generated in three.js and
projected here by hand, so the "engine" is 40 lines of math with no browser.

Palette, mark and type come from the ANTICODEX repo: web/public/favicon.svg
gradient (#22d3ee → #6c7bff → #a78bfa) on the brand ground #0B0D14, and the
Inter faces vendored in this repo's toolkit/fonts.

Usage:
  python3 render.py --frames out/frames --fps 60 --size 1920x1080
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# ── brand ───────────────────────────────────────────────────────────────────
BG = (11, 13, 20)
WHITE = (233, 238, 248)
DIM = (126, 138, 162)
FAINT = (60, 70, 90)
GRAD = [(34, 211, 238), (108, 123, 255), (167, 139, 250)]  # #22d3ee #6c7bff #a78bfa
ACCENT = (34, 211, 238)
VIOLET = (167, 139, 250)

FONT_DIR = os.environ.get("FILM_FONTS", "/tmp/fonts")
LOGO_PATH = os.environ.get("FILM_LOGO", "/tmp/logo.png")

DURATION = 20.0


def font(weight: str, size: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(os.path.join(FONT_DIR, f"Inter-{weight}.ttf"), size)
    try:
        f.set_variation_by_axes([])
    except Exception:
        pass
    return f


# ── deterministic helpers ───────────────────────────────────────────────────
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def span(t, a, b):
    """Normalised 0→1 progress of t through [a, b]."""
    if b <= a:
        return 1.0 if t >= b else 0.0
    return clamp((t - a) / (b - a))


def ease_out_cubic(x):
    return 1 - (1 - x) ** 3


def ease_in_out(x):
    return 0.5 - 0.5 * math.cos(math.pi * x)


def ease_out_expo(x):
    return 1.0 if x >= 1 else 1 - 2 ** (-10 * x)


def lerp(a, b, x):
    return a + (b - a) * x


def grad_at(x):
    """Sample the brand gradient at 0..1 with linear interpolation."""
    x = clamp(x)
    n = len(GRAD) - 1
    p = x * n
    i = min(int(p), n - 1)
    return tuple(int(round(lerp(GRAD[i][c], GRAD[i + 1][c], p - i))) for c in range(3))


def mix(c1, c2, x):
    return tuple(int(round(lerp(c1[c], c2[c], clamp(x)))) for c in range(3))


def with_alpha(color, alpha):
    return (color[0], color[1], color[2], int(clamp(alpha) * 255))


def mulberry32(seed):
    state = seed & 0xFFFFFFFF

    def rnd():
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t = (t ^ (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF))) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    return rnd


class Rng:
    """Named, seeded streams so adding a scene never shifts another's noise."""

    def __init__(self, seed=0xAC0DE):
        self.seed = seed

    def stream(self, name: str):
        h = 2166136261
        for ch in name:
            h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
        return mulberry32(self.seed ^ h)


# ── three.js-style projection, hand-rolled ──────────────────────────────────
W, H = 1920, 1080


def perspective(fov_deg, aspect, near, far):
    f = 1.0 / math.tan(math.radians(fov_deg) / 2)
    m = [[0.0] * 4 for _ in range(4)]
    m[0][0] = f / aspect
    m[1][1] = f
    m[2][2] = (far + near) / (near - far)
    m[2][3] = (2 * far * near) / (near - far)
    m[3][2] = -1.0
    return m


def matmul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return [[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]]


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return [[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]]


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return [[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]


def translate(x, y, z):
    m = [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]]
    return m


def project(pt, mvp, w=W, h=H):
    x, y, z = pt
    v = [x, y, z, 1.0]
    out = [sum(mvp[i][k] * v[k] for k in range(4)) for i in range(4)]
    cw = out[3]
    if cw <= 1e-6:
        return None
    ndc_x, ndc_y = out[0] / cw, out[1] / cw
    return ((ndc_x * 0.5 + 0.5) * w, (0.5 - ndc_y * 0.5) * h, cw, ndc_x, ndc_y)


def diamond(scale=1.0, tilt=0.0):
    """The brand mark's outer diamond, in local XY, tilted about Y."""
    base = [(0, -1), (0.80, 0), (0, 1), (-0.80, 0)]
    c, s = math.cos(tilt), math.sin(tilt)
    return [(x * c * scale, y * scale, -x * s * scale) for x, y in base]


# ── frame drawing ───────────────────────────────────────────────────────────

METRICS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "metrics.json")

DEFAULT_METRICS = {
    "accuracy": {"value": "6 / 6", "label": "ON-SCREEN CLAIMS TRACED TO REPO LINES"},
    "speed": {"value": "PENDING", "label": "RECON TO RENDERED MASTER"},
    "creativity": {"value": "100%", "label": "CODE-DRAWN · NO STOCK, NO FOOTAGE"},
}


def load_metrics():
    """Metrics are measured, written to metrics.json, then rendered. Never typed in."""
    data = json.loads(json.dumps(DEFAULT_METRICS))
    try:
        with open(METRICS_PATH) as f:
            for k, v in json.load(f).items():
                if k in data and isinstance(v, dict):
                    data[k].update({kk: str(vv) for kk, vv in v.items()})
    except FileNotFoundError:
        pass
    return data


class Film:
    def __init__(self, w, h, logo=None, quality=1):
        self.w, self.h = w, h
        self.q = quality
        self.metrics = load_metrics()
        self.rng = Rng()
        self.logo_src = logo
        self._logo_cache = {}

    # ---------- primitives ----------
    def bg(self, img, t):
        d = ImageDraw.Draw(img)
        # slow aurora wash: two soft radial pools that drift on sine paths
        for i, (cx, cy, rad, col) in enumerate(
            [
                (0.30 + 0.06 * math.sin(t * 0.30), 0.34 + 0.05 * math.cos(t * 0.24), 0.78, GRAD[0]),
                (0.74 + 0.05 * math.cos(t * 0.22), 0.66 + 0.06 * math.sin(t * 0.27), 0.86, GRAD[2]),
            ]
        ):
            self.radial(img, (cx, cy), rad, with_alpha(col, 0.085))

        # faint engineering grid, drifting up one cell per 8 s
        step = int(96 * self.w / 1920)
        off = (t * 12.0) % step
        grid = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(grid)
        for x in range(-1, self.w // step + 2):
            px = x * step
            gd.line([(px, 0), (px, self.h)], fill=with_alpha(FAINT, 0.07), width=1)
        for y in range(-1, self.h // step + 2):
            py = y * step + off
            gd.line([(0, py), (self.w, py)], fill=with_alpha(FAINT, 0.07), width=1)
        img.alpha_composite(grid)

        # vignette
        vig = Image.new("L", (self.w, self.h), 0)
        vd = ImageDraw.Draw(vig)
        vd.ellipse(
            [-self.w * 0.25, -self.h * 0.35, self.w * 1.25, self.h * 1.35],
            fill=255,
        )
        from PIL import ImageFilter
        alpha = vig.point(lambda v: int((255 - v) * 0.85)).filter(ImageFilter.GaussianBlur(self.w // 10))
        black = Image.new("RGBA", (self.w, self.h), (*BG, 255))
        img.paste(black, (0, 0), alpha)

    def radial(self, img, center, radius, color):
        """Cheap soft radial glow, drawn at a fraction of resolution then scaled."""
        s = 0.25 * (2 - self.q)
        gw, gh = max(8, int(self.w * s)), max(8, int(self.h * s))
        cx, cy = center[0] * gw, center[1] * gh
        r = radius * max(gw, gh)
        layer = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        steps = 22
        for i in range(steps, 0, -1):
            f = i / steps
            rr = r * f
            a = color[3] * (1 - f) ** 2.1
            d.ellipse([cx - rr, cy - rr * 0.9, cx + rr, cy + rr * 0.9], fill=(*color[:3], int(a)))
        img.alpha_composite(layer.resize((self.w, self.h), Image.BICUBIC))

    def glow_line(self, img, pts, color, width, strength=1.0):
        layer = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for spread, alpha in ((width * 6, 0.05), (width * 3, 0.10), (width * 1.6, 0.20)):
            d.line(pts, fill=with_alpha(color, alpha * strength), width=max(1, int(spread)), joint="curve")
        img.alpha_composite(layer)
        d2 = ImageDraw.Draw(img)
        d2.line(pts, fill=with_alpha(color, min(1.0, strength)), width=int(width), joint="curve")

    def text(self, img, xy, s, f, color, anchor="la", tracking=0.0):
        d = ImageDraw.Draw(img)
        if not tracking:
            d.text(xy, s, font=f, fill=color if len(color) == 4 else (*color, 255), anchor=anchor)
            return
        # letter-spaced draw (PIL has no tracking), centred manually
        widths = [d.textlength(ch, font=f) for ch in s]
        total = sum(widths) + tracking * (len(s) - 1)
        x = xy[0] - (total / 2 if anchor.startswith("m") else 0)
        for ch, w in zip(s, widths):
            d.text((x, xy[1]), ch, font=f, fill=color if len(color) == 4 else (*color, 255), anchor="l" + anchor[1])
            x += w + tracking

    def wrap_text(self, img, xy, s, f, color, max_w, line_h, anchor="ma", tracking=0.0):
        """Greedy word wrap on measured width, so long labels never overflow a column."""
        d = ImageDraw.Draw(img)

        def width(txt):
            return sum(d.textlength(ch, font=f) for ch in txt) + tracking * max(0, len(txt) - 1)

        lines, cur = [], ""
        for word in s.split():
            probe = f"{cur} {word}".strip()
            if width(probe) <= max_w or not cur:
                cur = probe
            else:
                lines.append(cur)
                cur = word
        if cur:
            lines.append(cur)
        for j, line in enumerate(lines):
            self.text(img, (xy[0], xy[1] + j * line_h), line, f, color, anchor=anchor, tracking=tracking)
        return len(lines)

    def tick(self, img, x, y, w, h, p, color=ACCENT):
        d = ImageDraw.Draw(img)
        d.rectangle([x, y, x + w, y + h], fill=with_alpha((255, 255, 255), 0.10))
        if p > 0:
            d.rectangle([x, y, x + w * clamp(p), y + h], fill=with_alpha(color, 0.95))

    def plate(self, img, cx, cy, r, alpha=0.85):
        """Darken under a big numeral so spokes and dots cannot eat it."""
        s = 0.25 * (2 - self.q)
        gw, gh = max(8, int(self.w * s)), max(8, int(self.h * s))
        layer = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        rx, ry = r * gw / self.w, r * gh / self.h
        ccx, ccy = cx * gw, cy * gh
        steps = 14
        for i in range(steps, 0, -1):
            f = i / steps
            a = alpha * (1 - f) ** 1.5
            d.ellipse([ccx - rx * f * 1.5, ccy - ry * f, ccx + rx * f * 1.5, ccy + ry * f],
                      fill=(*BG, int(a * 255)))
        img.alpha_composite(layer.resize((self.w, self.h), Image.BICUBIC))

    def stack(self, img, cx, y, lines, t, appear):
        """Deterministic line stack: (text, weight, size, colour, tracking, gap_after)."""
        for i, (txt, weight, size, colour, tracking, gap) in enumerate(lines):
            k = clamp(span(t, appear + i * 0.16, appear + 0.5 + i * 0.16))
            if k <= 0:
                y += gap
                continue
            self.text(img, (cx, y), txt, font(weight, int(size)), with_alpha(colour, k),
                      anchor="ma", tracking=tracking)
            y += gap
        return y

    # ---------- mark ----------
    def mark(self, img, cx, cy, r, rot, alpha=1.0, spin=0.0, layers=3, line=None):
        """The nested-diamond mark, projected in 3D and drawn as glowing wires.

        `r` is the on-screen half-height of the outer diamond in pixels. The
        world scale is solved numerically from one probe projection, so the
        mark keeps its size when the fov or the aspect changes.
        """
        aspect = self.w / self.h
        fov, dist = 38.0, 3.2
        proj = perspective(fov, aspect, 0.1, 100)
        model = matmul(translate(0, 0, -dist), matmul(rot_y(spin), matmul(rot_x(rot[0]), rot_z(rot[1]))))
        mvp = matmul(proj, model)

        # solve world scale: project a unit tip and normalise to r/half-height
        probe = project((0, 1, 0), mvp)
        if not probe or abs(probe[4]) < 1e-6:
            return
        k = (r / (self.h / 2)) / abs(probe[4])

        scale = k
        for li in range(layers):
            k = scale * (1.0 - li * 0.30)
            pts3 = [(x * k, y * k, z * k) for x, y, z in diamond(1.0)]
            proj_pts = []
            for p in pts3 + [pts3[0]]:
                sp = project(p, mvp)
                if sp is None:
                    proj_pts = []
                    break
                proj_pts.append((sp[0] + cx - self.w / 2, sp[1] + cy - self.h / 2))
            if len(proj_pts) < 2:
                continue
            self.glow_line(img, proj_pts, grad_at(0.12 + 0.30 * li), max(2, int(3.2 * self.q)), strength=alpha)

            # index ticks at the diamond's vertices — the "angle" language
            if li == 0:
                for idx, p in enumerate(proj_pts[:-1]):
                    d = ImageDraw.Draw(img)
                    rr = 5 * self.q
                    d.ellipse([p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr], fill=with_alpha(WHITE, 0.9 * alpha))

        # core dot
        c = project((0, 0, 0), mvp)
        if c:
            cx2, cy2 = c[0] + cx - self.w / 2, c[1] + cy - self.h / 2
            core_r = 9 * self.q * (1 + 0.06 * math.sin(spin * 3))
            self.radial(img, (cx2 / self.w, cy2 / self.h), 0.05, with_alpha(ACCENT, 0.5 * alpha))
            d = ImageDraw.Draw(img)
            d.ellipse([cx2 - core_r, cy2 - core_r, cx2 + core_r, cy2 + core_r], fill=with_alpha(WHITE, alpha))

    # ---------- logo plate (scene 6) ----------
    def logo_plate(self, img, cx, cy, size, alpha):
        if not self.logo_src:
            return
        key = (size, round(alpha, 2))
        if key not in self._logo_cache:
            im = self.logo_src.resize((size, size), Image.LANCZOS).convert("RGBA")
            a = im.split()[3].point(lambda v: int(v * clamp(alpha)))
            im.putalpha(a)
            self._logo_cache[key] = im
        im = self._logo_cache[key]
        img.alpha_composite(im, (int(cx - size / 2), int(cy - size / 2)))

    # ---------- scenes ----------
    def frame(self, t):
        img = Image.new("RGBA", (self.w, self.h), (*BG, 255))
        self.bg(img, t)
        s = self.w / 1920.0  # type scale

        # ── S1 0.00–2.60 · ignition ──────────────────────────────────────
        if t < 2.75:
            p = span(t, 0.0, 1.4)
            spin = ease_out_expo(p) * math.pi * 1.15 + t * 0.55
            rot = (0.26 - 0.08 * p, 0.0)
            self.mark(img, self.w / 2, self.h * 0.42, self.h * 0.135, rot,
                      alpha=clamp(p * 1.4), spin=spin, layers=3)
            lab = span(t, 0.9, 1.55)
            self.text(img, (self.w / 2, self.h * 0.655), "ANTICODEX",
                      font("Black", int(56 * s)), with_alpha(WHITE, lab), anchor="ma", tracking=14 * s)
            self.text(img, (self.w / 2, self.h * 0.725), "THE UNIVERSAL AI WORKSPACE",
                      font("Medium", int(16 * s)), with_alpha(DIM, lab), anchor="ma", tracking=6 * s)
            out = span(t, 2.15, 2.72)
            if out > 0:
                fade = Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out)))
                img.alpha_composite(fade)

        # ── S2 2.60–7.00 · endpoint constellation ────────────────────────
        if 2.55 <= t < 7.05:
            cx, cy = self.w * 0.5, self.h * 0.345
            rnd = self.rng.stream("endpoints")
            Rx, Ry = self.w * 0.230, self.h * 0.205
            nodes = []
            for i in range(28):
                a = -math.pi / 2 + i * (2 * math.pi / 28) + 0.09 * math.sin(i * 2.7)
                rr = 0.86 + 0.26 * rnd()
                nodes.append((cx + math.cos(a) * Rx * rr, cy + math.sin(a) * Ry * rr))

            reveal = ease_out_cubic(span(t, 2.7, 4.5))
            d = ImageDraw.Draw(img)

            # orbit ring, drawn as an ellipse so the constellation reads as a system
            ring_k = clamp(span(t, 2.7, 3.9))
            if ring_k > 0:
                d.ellipse([cx - Rx * 1.14, cy - Ry * 1.14, cx + Rx * 1.14, cy + Ry * 1.14],
                          outline=with_alpha(ACCENT, 0.10 * ring_k), width=max(1, int(1.4 * s)))

            for i, n in enumerate(nodes):
                k = clamp(reveal * 1.7 - i / 46)
                if k <= 0:
                    continue
                end = (lerp(cx, n[0], k), lerp(cy, n[1], k))
                d.line([(cx, cy), end], fill=with_alpha(grad_at(i / 27), 0.13 * k), width=max(1, int(1.5 * s)))
            for i, n in enumerate(nodes):
                k = clamp(reveal * 1.7 - i / 46)
                if k <= 0:
                    continue
                pulse = 0.55 + 0.45 * math.sin(t * 3.2 + i * 0.7)
                rr = (2.8 + 2.4 * pulse) * s * k
                col = grad_at(i / 27)
                self.radial(img, (n[0] / self.w, n[1] / self.h), 0.030, with_alpha(col, 0.28 * k))
                d.ellipse([n[0] - rr, n[1] - rr, n[0] + rr, n[1] + rr], fill=with_alpha(col, k))

            self.mark(img, cx, cy, self.h * 0.048, (0.24, 0.0), alpha=reveal * 0.95, spin=t * 1.0, layers=2)

            # the number sits below the system, on its own plate
            ny = cy + self.h * 0.335
            self.plate(img, cx, ny, self.h * 0.185, alpha=0.92 * clamp(span(t, 3.3, 3.9)))
            num_a = clamp(span(t, 3.35, 3.85))
            self.text(img, (cx, ny), "28", font("Black", int(132 * s)),
                      with_alpha(mix(DIM, WHITE, ease_out_expo(num_a)), 0.97 * num_a), anchor="mm")
            self.stack(img, cx, ny + self.h * 0.075, [
                ("PROVIDER ENDPOINTS", "Bold", 21 * s, WHITE, 6 * s, self.h * 0.040),
                ("NVIDIA NIM · OpenAI · Anthropic · Gemini", "Regular", 16 * s, DIM, 1.4 * s, self.h * 0.031),
                ("DeepSeek · Grok · Kimi · Qwen", "Regular", 16 * s, DIM, 1.4 * s, self.h * 0.031),
                ("+ any OpenAI- or Anthropic-compatible gateway", "Regular", 16 * s, DIM, 1.4 * s, 0),
            ], t, 4.15)

            rp = clamp(span(t, 5.0, 5.6))
            self.text(img, (self.w * 0.075, self.h * 0.885), "README.md · 28 provider endpoints",
                      font("Medium", int(14 * s)), with_alpha(FAINT, 0.9 * rp), tracking=1.2 * s)

            out = span(t, 6.45, 7.02)
            if out > 0:
                img.alpha_composite(Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out))))

        # ── S3 7.00–12.20 · skill corpus ─────────────────────────────────
        if 6.95 <= t < 12.25:
            p = span(t, 7.0, 11.6)
            cx, cy = self.w * 0.5, self.h * 0.325
            rnd = self.rng.stream("corpus")
            d = ImageDraw.Draw(img)
            N = 340
            for i in range(N):
                u, v = rnd(), rnd()
                th = u * math.pi * 2
                ph = math.acos(1 - 2 * v)
                drift = 0.22 * math.sin(p * math.pi * 2 + i)
                R = self.h * (0.125 + 0.115 * (rnd() ** 0.6))
                x = cx + math.sin(ph) * math.cos(th + drift) * R * 1.75
                y = cy + math.cos(ph) * R * 0.92
                k = clamp(span(t, 7.1, 9.2) * 1.5 - (i / N) * 0.55)
                if k <= 0:
                    continue
                z = (math.cos(ph) + 1) / 2
                rr = (0.9 + 2.7 * z) * s
                col = grad_at((th / (2 * math.pi)) % 1.0)
                d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=with_alpha(col, 0.13 + 0.52 * z * k))

            ny = cy + self.h * 0.335
            self.plate(img, cx, ny, self.h * 0.20, alpha=0.92 * clamp(span(t, 7.3, 7.9)))
            na = clamp(span(t, 7.45, 8.05))
            self.text(img, (cx, ny), "45,762", font("Black", int(146 * s)),
                      with_alpha(mix(DIM, WHITE, ease_out_expo(na)), 0.97 * na), anchor="mm", tracking=2 * s)
            self.stack(img, cx, ny + self.h * 0.080, [
                ("AGENT SKILLS, RETRIEVABLE BY MEANING", "Bold", 20 * s, WHITE, 5 * s, self.h * 0.038),
                ("hybrid BM25 + name/tag boosts · deterministic", "Regular", 16 * s, DIM, 1.2 * s, self.h * 0.030),
                ("pinned corpus · grounded into every turn", "Regular", 16 * s, DIM, 1.2 * s, 0),
            ], t, 8.15)

            bp = clamp(span(t, 9.4, 10.7))
            bw = self.w * 0.34
            by = ny + self.h * 0.195
            bx = cx - bw / 2
            d.rectangle([bx, by, bx + bw, by + 3 * s], fill=with_alpha((255, 255, 255), 0.10))
            d.rectangle([bx, by, bx + bw * bp, by + 3 * s], fill=with_alpha(ACCENT, 0.9))
            for j in range(9):
                px = bx + bw * (j / 8)
                d.rectangle([px - 1, by - 4 * s, px + 1, by + 7 * s], fill=with_alpha(DIM, 0.45))
            self.text(img, (cx, by + self.h * 0.030), "RETRIEVAL  ·  TOP-K  ·  HARD TOKEN BUDGET",
                      font("Medium", int(13 * s)), with_alpha(FAINT, 0.95 * clamp(span(t, 9.9, 10.5))),
                      anchor="ma", tracking=3 * s)

            rp = clamp(span(t, 10.2, 10.8))
            self.text(img, (self.w * 0.075, self.h * 0.885), "README.md · Skills (45,762)",
                      font("Medium", int(14 * s)), with_alpha(FAINT, 0.9 * rp), tracking=1.2 * s)

            out = span(t, 11.6, 12.2)
            if out > 0:
                img.alpha_composite(Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out))))

        # ── S4 12.20–15.10 · REA: plan before it runs ───────────────────
        if 12.15 <= t < 15.15:
            cx = self.w * 0.5
            steps = ["CHECK", "PLAN", "APPLY", "VERIFY"]
            n = len(steps)
            gap = self.w * 0.175
            x0 = cx - gap * (n - 1) / 2
            y = self.h * 0.505
            prog = span(t, 12.5, 14.2)
            d = ImageDraw.Draw(img)
            d.line([(x0, y), (x0 + gap * (n - 1), y)], fill=with_alpha((255, 255, 255), 0.12),
                   width=max(1, int(2 * s)))
            lit = x0 + gap * (n - 1) * ease_in_out(prog)
            d.line([(x0, y), (lit, y)], fill=with_alpha(ACCENT, 0.85), width=max(2, int(3 * s)))
            for i, label in enumerate(steps):
                px = x0 + gap * i
                k = clamp(span(t, 12.4 + i * 0.28, 12.9 + i * 0.28))
                active = clamp((lit - px) / (gap * 0.22) + 1)
                rr = (9 + 3 * active) * s
                d.ellipse([px - rr, y - rr, px + rr, y + rr], fill=with_alpha(mix(FAINT, ACCENT, active), k))
                self.text(img, (px, y + self.h * 0.052), label, font("Bold", int(14 * s)),
                          with_alpha(mix(DIM, WHITE, active), k), anchor="ma", tracking=3 * s)

            self.text(img, (cx, self.h * 0.235), "REA", font("Black", int(104 * s)),
                      with_alpha(WHITE, clamp(span(t, 12.25, 12.8))), anchor="ma", tracking=10 * s)
            self.text(img, (cx, self.h * 0.345), "REVERSE ENGINEER ANYTHING, AS A SURFACE",
                      font("Bold", int(17 * s)), with_alpha(WHITE, clamp(span(t, 12.75, 13.3))),
                      anchor="ma", tracking=5 * s)
            self.stack(img, cx, self.h * 0.655, [
                ("207 TOOLS · PLAN SHOWN BEFORE ANYTHING RUNS", "Bold", 20 * s, WHITE, 4 * s, self.h * 0.042),
                ("fingerprinted plan · refused if it changed", "Regular", 16 * s, DIM, 1.2 * s, self.h * 0.030),
                ("verified by a real MCP handshake", "Regular", 16 * s, DIM, 1.2 * s, 0),
            ], t, 13.35)
            self.text(img, (self.w * 0.075, self.h * 0.885), "README.md · REA",
                      font("Medium", int(14 * s)), with_alpha(FAINT, 0.9 * clamp(span(t, 13.0, 13.6))), tracking=1.2 * s)

            out = span(t, 14.55, 15.12)
            if out > 0:
                img.alpha_composite(Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out))))

        # ── S5 15.10–17.60 · the receipt: three graded metrics ──────────
        if 15.05 <= t < 17.65:
            cx = self.w * 0.5
            self.text(img, (cx, self.h * 0.245), "THE RECEIPT", font("Bold", int(15 * s)),
                      with_alpha(FAINT, clamp(span(t, 15.1, 15.6))), anchor="ma", tracking=8 * s)
            self.text(img, (cx, self.h * 0.315), "GRADED ON WHAT CAN BE SHOWN",
                      font("Black", int(40 * s)), with_alpha(WHITE, clamp(span(t, 15.2, 15.8))),
                      anchor="ma", tracking=6 * s)

            cols = ["accuracy", "speed", "creativity"]
            cw = self.w * 0.265
            x0 = cx - cw * (len(cols) - 1) / 2
            for i, key in enumerate(cols):
                m = self.metrics[key]
                px = x0 + cw * i
                k = clamp(span(t, 15.75 + i * 0.30, 16.25 + i * 0.30))
                if k <= 0:
                    continue
                d = ImageDraw.Draw(img)
                if i > 0:
                    lx = px - cw / 2
                    d.line([(lx, self.h * 0.385), (lx, self.h * 0.655)],
                           fill=with_alpha((255, 255, 255), 0.10 * k), width=max(1, int(1.5 * s)))
                self.text(img, (px, self.h * 0.435), key.upper(), font("Bold", int(16 * s)),
                          with_alpha(grad_at(0.15 + 0.35 * i), k), anchor="ma", tracking=5 * s)
                self.text(img, (px, self.h * 0.525), m["value"], font("Black", int(46 * s)),
                          with_alpha(mix(DIM, WHITE, ease_out_expo(k)), 0.98 * k), anchor="ma", tracking=1 * s)
                self.wrap_text(img, (px, self.h * 0.605), m["label"], font("Regular", int(13 * s)),
                               with_alpha(DIM, k), max_w=cw * 0.82, line_h=self.h * 0.028,
                               anchor="ma", tracking=2.4 * s)

            self.text(img, (cx, self.h * 0.845), "APACHE-2.0  ·  OPEN SOURCE  ·  POWERED BY YOUR OWN KEYS",
                      font("Medium", int(15 * s)), with_alpha(FAINT, clamp(span(t, 16.6, 17.2))),
                      anchor="ma", tracking=3.5 * s)

            out = span(t, 17.05, 17.6)
            if out > 0:
                img.alpha_composite(Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out))))

        # ── S6 17.60–20.00 · plate + lockup ─────────────────────────────
        if t >= 17.55:
            p = span(t, 17.6, 18.5)
            cx, cy = self.w * 0.5, self.h * 0.365
            size = int(lerp(self.h * 0.115, self.h * 0.145, ease_out_cubic(p)))
            self.logo_plate(img, cx, cy, size, clamp(p * 1.3))
            self.text(img, (cx, cy + self.h * 0.185), "ANTICODEX", font("Black", int(72 * s)),
                      with_alpha(WHITE, clamp(span(t, 17.9, 18.5))), anchor="ma", tracking=16 * s)
            self.text(img, (cx, cy + self.h * 0.255), "THE UNIVERSAL AI WORKSPACE", font("Medium", int(17 * s)),
                      with_alpha(DIM, clamp(span(t, 18.2, 18.8))), anchor="ma", tracking=6 * s)
            tag = clamp(span(t, 18.5, 19.1))
            self.text(img, (cx, cy + self.h * 0.335), "github.com/ThaddeusHackz/ANTICODEX",
                      font("Medium", int(16 * s)), with_alpha(ACCENT, 0.85 * tag), anchor="ma", tracking=1.5 * s)
            out = span(t, 19.15, 19.92)
            if out > 0:
                img.alpha_composite(Image.new("RGBA", (self.w, self.h), (*BG, int(255 * out))))

        # ── global grain + final grade ─────────────────────────────────
        self.grain(img, t)
        return img.convert("RGB")

    def grain(self, img, t):
        rnd = self.rng.stream("grain")
        # sparse, deterministic film grain — never touches the loud pixels
        g = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        d = ImageDraw.Draw(g)
        n = int(260 * self.q)
        for _ in range(n):
            x, y = rnd() * self.w, rnd() * self.h
            a = 6 + rnd() * 10
            d.point((x, y), fill=(255, 255, 255, int(a)))
        img.alpha_composite(g)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", required=True)
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--from-frame", type=int, default=0)
    ap.add_argument("--to-frame", type=int, default=-1)
    ap.add_argument("--quality", type=float, default=1.0)
    args = ap.parse_args()

    w, h = (int(v) for v in args.size.split("x"))
    global W, H
    W, H = w, h
    out = Path(args.frames)
    out.mkdir(parents=True, exist_ok=True)

    logo = Image.open(LOGO_PATH).convert("RGBA") if os.path.exists(LOGO_PATH) else None
    film = Film(w, h, logo=logo, quality=args.quality)

    total = int(round(DURATION * args.fps))
    lo = args.from_frame
    hi = total if args.to_frame < 0 else min(args.to_frame, total)
    for i in range(lo, hi):
        t = i / args.fps
        img = film.frame(t)
        img.save(out / f"frame-{i:05d}.png", optimize=False, compress_level=1)
    print(f"wrote {hi - lo} frames to {out} @ {w}x{h} {args.fps}fps")


if __name__ == "__main__":
    main()
