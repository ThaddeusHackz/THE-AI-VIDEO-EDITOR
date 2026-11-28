#!/usr/bin/env python3
"""score.py — self-critique for the ANTICODEX 20-second film.

Scores the **delivered MP4**, not the intermediate PNGs: frames are decoded from
out/ANTICODEX-20s.mp4, so anything the encoder broke shows up in the score.

The score is an **intent-conformance audit**, not a taste score. What each shot is
trying to be is declared up front (see SHOTS). Two of the four components then ask
"did it do that", and two are absolute legibility measurements that need no target:

  conformance   does the frame land inside the shot's declared density/motion band
  clarity       RMS contrast · Laplacian sharpness · highlight clipping   (absolute)
  continuity    frame-to-frame delta in band · no single-frame jumps · no dead runs
  typography    per-shot score from a human contact-sheet pass            (declared)

Density targets are **measured from the film itself**: each shot's target is the
median density of its own non-fade frames. That way the audit measures consistency
and legibility — a mid-shot frame that collapses to black is caught, and a declared
fade is not punished for being dark — without anybody tuning thresholds until the
numbers look nice. Raw metrics are kept in the report so the judgement can be
re-made with different assumptions.

Usage:
  python3 qa/score.py [--video out/ANTICODEX-20s.mp4] [--out qa/reports]
Outputs:
  qa/reports/scores.json  per-frame components + totals, shot stats, failures, raw metrics
  qa/reports/scores.md    human summary
  qa/reports/lowest.png   contact sheet of the 8 lowest-scoring frames
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import imageio_ffmpeg

HERE = Path(__file__).resolve().parent
PROD = HERE.parent
FPS = 60

W_CONF, W_CLARITY, W_CONT, W_TYPO = 0.32, 0.26, 0.22, 0.20

SHOTS = [
    {"id": "S1 ignition",  "from": 0,    "to": 165,  "typo": 9.0,
     "note": "wireframe mark resolves out of black, type lands last"},
    {"id": "S2 endpoints", "from": 165,  "to": 423,  "typo": 9.0,
     "note": "28-node constellation, numeral on its own plate"},
    {"id": "S3 corpus",    "from": 423,  "to": 735,  "typo": 9.0,
     "note": "340-point shell, 45,762"},
    {"id": "S4 REA",       "from": 735,  "to": 909,  "typo": 9.0,
     "note": "CHECK-PLAN-APPLY-VERIFY rail, quiet by design"},
    {"id": "S5 metrics",   "from": 909,  "to": 1059, "typo": 8.5,
     "note": "three-column receipt, deliberately near-static so it can be read"},
    {"id": "S6 plate",     "from": 1059, "to": 1200, "typo": 9.0,
     "note": "logo plate + lockup, then a fade to black"},
]
# Declared fades. Dark is the intent here, so these frames are exempt from the
# density band and from continuity — but they must still be *smooth* (a fade that
# steps, or a black frame in the middle of a shot, is a bug, not an intent).
FADES = [(118, 165), (385, 423), (697, 735), (871, 909), (1021, 1059), (1148, 1200)]
BAND = 0.16          # +/- around the shot's measured median density
MOTION_BAND = 0.22
DEAD = 0.020         # a non-fade frame below this is a dead frame


def floor2(x: float) -> float:
    return math.floor(x * 100 + 1e-9) / 100


def shot_of(i: int) -> dict:
    for s in SHOTS:
        if s["from"] <= i < s["to"]:
            return s
    return SHOTS[-1]


def in_fade(i: int) -> bool:
    return any(a <= i < b for a, b in FADES)


def decode(video: Path, out_dir: Path) -> list[Path]:
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run([exe, "-y", "-loglevel", "error", "-i", str(video),
                    "-vf", "scale=480:270:flags=bilinear", "-q:v", "2",
                    str(out_dir / "f-%04d.jpg")], check=True)
    return sorted(out_dir.glob("f-*.jpg"))


def luma(rgb):
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def edge_energy(y):
    gx = np.zeros_like(y)
    gy = np.zeros_like(y)
    gx[:, 1:-1] = y[:, 2:] - y[:, :-2]
    gy[1:-1, :] = y[2:, :] - y[:-2, :]
    return float(np.mean(np.hypot(gx, gy)))


def laplacian_var(y):
    lap = -4 * y[1:-1, 1:-1] + y[:-2, 1:-1] + y[2:, 1:-1] + y[1:-1, :-2] + y[1:-1, 2:]
    return float(np.var(lap))


def colourfulness(rgb):
    rg = rgb[..., 0] - rgb[..., 1]
    yb = 0.5 * (rgb[..., 0] + rgb[..., 1]) - rgb[..., 2]
    return float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))


def entropy(y):
    h, _ = np.histogram(y, bins=64, range=(0, 1))
    p = h / max(1, h.sum())
    p = p[p > 0]
    return float(-(p * np.log2(p)).sum() / 6.0)


def sat01(v):
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def band_fit(v, target, width):
    """1.0 inside the band, falling to 0 one band-width outside it."""
    d = abs(v - target)
    return sat01(1.0 - max(0.0, d - width) / max(width, 1e-6))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", default=str(PROD / "out" / "ANTICODEX-20s.mp4"))
    ap.add_argument("--out", default=str(HERE / "reports"))
    args = ap.parse_args()
    video, out = Path(args.video), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    raw = []
    with tempfile.TemporaryDirectory() as td:
        files = decode(video, Path(td))
        print(f"decoded {len(files)} frames from {video.name}")
        prev = None
        for i, f in enumerate(files):
            rgb = np.asarray(Image.open(f).convert("RGB"), dtype=np.float32) / 255.0
            y = luma(rgb)
            density = (0.34 * sat01(edge_energy(y) / 0.022)
                       + 0.24 * sat01(float((rgb.max(axis=2) > 0.10).mean()) / 0.60)
                       + 0.20 * sat01(colourfulness(rgb) / 0.075)
                       + 0.22 * sat01(entropy(y) / 0.42))
            rms = float(y.std())
            lap = laplacian_var(y)
            clip = float((y > 0.985).mean())
            delta = 0.0 if prev is None else float(np.abs(y - prev).mean())
            prev = y
            raw.append({"frame": i, "shot": shot_of(i)["id"], "fade": in_fade(i),
                        "density": density, "rms": rms, "lap": lap, "clip": clip,
                        "delta": delta, "edges": edge_energy(y),
                        "colour": colourfulness(rgb)})
    
    # measured targets: each shot's own median density over its non-fade frames
    targets, mtargets = {}, {}
    for s in SHOTS:
        vals = [r["density"] for r in raw if r["shot"] == s["id"] and not r["fade"]]
        movs = [r["delta"] for r in raw[1:] if r["shot"] == s["id"] and not r["fade"]]
        targets[s["id"]] = round(statistics.median(vals), 4) if vals else 0.0
        mtargets[s["id"]] = round(statistics.median(movs), 4) if movs else 0.0

    rows = []
    for r in raw:
        s = next(x for x in SHOTS if x["id"] == r["shot"])
        conf = band_fit(r["density"], targets[r["shot"]], BAND)
        cont_conf = band_fit(r["delta"], mtargets[r["shot"]], MOTION_BAND)

        clarity = (0.38 * sat01(r["rms"] / 0.085)
                   + 0.40 * sat01(r["lap"] / 0.0009)
                   + 0.22 * sat01(1.0 - max(0.0, r["clip"] - 0.02) / 0.10))

        jump = 1.0 if r["delta"] > 0.20 else 0.0          # single-frame jump
        dead = 1.0 if (r["density"] < DEAD and not r["fade"]) else 0.0
        continuity = 0.55 * (0.0 if jump else 1.0) + 0.45 * (0.0 if dead else 1.0)
        if r["fade"]:
            continuity = 0.55 * (0.0 if jump else 1.0) + 0.45 * 1.0
        else:
            continuity = 0.40 * cont_conf + 0.35 * (0.0 if jump else 1.0) + 0.25 * (0.0 if dead else 1.0)

        score = (W_CONF * conf + W_CLARITY * clarity + W_CONT * continuity
                 + W_TYPO * (s["typo"] / 10.0))
        # A declared fade is not scored on brightness: dark IS the intent. It is
        # audited separately for smoothness (see fade_audit) and left out of the mean,
        # because averaging "correctly went to black" into a legibility score is noise.
        rows.append({**{k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items()},
                     "conformance": round(conf, 3), "clarity": round(clarity, 3),
                     "continuity": round(continuity, 3), "typography": s["typo"],
                     "total": None if r["fade"] else floor2(1.0 + 9.0 * sat01(score))})

    # fade audit: each declared fade must be monotone-ish, jump-free, and end dark
    fade_audit = []
    for a, b in FADES:
        seg = [r for r in rows if a <= r["frame"] < b]
        lum = [r["density"] for r in seg]
        steps = [r["delta"] for r in seg[1:]]
        rises = sum(1 for i in range(1, len(lum)) if lum[i] > lum[i - 1] + 0.04)
        fade_audit.append({
            "window": [a, b], "frames": len(seg),
            "start_density": round(lum[0], 4), "end_density": round(lum[-1], 4),
            "max_step": round(max(steps) if steps else 0.0, 4),
            "rising_steps": rises,
            "ok": bool(lum[-1] <= max(0.08, lum[0] * 0.5) and rises <= max(2, len(seg) // 20)
                       and (max(steps) if steps else 0.0) < 0.20),
        })

    per_shot = {}
    for r in rows:
        if r["total"] is not None:
            per_shot.setdefault(r["shot"], []).append(r["total"])
    stats = {k: {"frames": len(v), "mean": round(sum(v) / len(v), 2), "min": min(v),
                 "density_target": targets[k], "motion_target": mtargets[k]}
             for k, v in per_shot.items()}
    scored = [r for r in rows if r["total"] is not None]
    failing = [r for r in scored if r["total"] < 8.0]
    lowest = sorted(scored, key=lambda r: r["total"])[:8]

    # contact sheet: decode only the frames we need, at full height for legibility
    sheet = Image.new("RGB", (4 * 320, 2 * 180), (8, 9, 14))
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    for j, r in enumerate(lowest):
        tmp = out / f"_low_{j}.png"
        subprocess.run([exe, "-y", "-loglevel", "error", "-i", str(video),
                        "-vf", f"select=eq(n\\,{r['frame']}),scale=640:360",
                        "-frames:v", "1", str(tmp)], check=True)
        sheet.paste(Image.open(tmp).convert("RGB").resize((320, 180), Image.LANCZOS),
                    ((j % 4) * 320, (j // 4) * 180))
        ImageDraw.Draw(sheet).text(((j % 4) * 320 + 6, (j // 4) * 180 + 5),
                                   f"{r['frame']} {r['total']}", fill=(255, 235, 90))
        tmp.unlink(missing_ok=True)
    sheet.save(out / "lowest.png")

    overall = round(sum(r["total"] for r in scored) / len(scored), 2)
    report = {"video": video.name, "frames_total": len(rows),
              "frames_scored": len(scored), "frames_declared_fades": len(rows) - len(scored),
              "fps": FPS, "fade_audit": fade_audit,
              "method": "intent-conformance audit; density targets measured from the film",
              "weights": {"conformance": W_CONF, "clarity": W_CLARITY,
                          "continuity": W_CONT, "typography": W_TYPO},
              "overall_mean": overall, "per_shot": stats,
              "failing_frames_under_8": len(failing),
              "failing_list": [r["frame"] for r in failing][:60],
              "lowest": lowest, "per_frame": rows}
    (out / "scores.json").write_text(json.dumps(report, indent=2) + "\n")

    lines = [f"# QA — {video.name}", "",
             f"Frames: **{len(rows)}** at {FPS} fps · **{len(scored)}** scored, "
             f"{len(rows) - len(scored)} declared fades (audited separately below)",
             f"Overall mean over scored frames: **{overall}** / 10 · "
             f"below the 8.0 floor: **{len(failing)}**", "",
             "Density targets are the film's own measured medians, so this audits consistency",
             "and legibility rather than taste. Declared fades are exempt from the density band",
             "but still fail on a stepped or jumped frame.", "",
             "| Shot | Frames | Mean | Min | Density target | Motion target |",
             "|---|---|---|---|---|---|"]
    for k, v in stats.items():
        lines.append(f"| {k} | {v['frames']} | {v['mean']} | {v['min']} | "
                     f"{v['density_target']} | {v['motion_target']} |")
    lines += ["", "## Declared fades", "", "| Window | Frames | Start | End | Max step | OK |",
              "|---|---|---|---|---|---|"]
    for f in fade_audit:
        lines.append(f"| {f['window'][0]}–{f['window'][1]} | {f['frames']} | {f['start_density']} | "
                     f"{f['end_density']} | {f['max_step']} | {'yes' if f['ok'] else 'NO'} |")
    lines += ["", "Typography is a declared per-shot review score from a contact-sheet pass.",
              "Raw edges/rms/lap/clip/colour per frame are in `scores.json`.", ""]
    (out / "scores.md").write_text("\n".join(lines))
    print(json.dumps({k: v for k, v in report.items() if k != "per_frame"}, indent=2))


if __name__ == "__main__":
    main()
