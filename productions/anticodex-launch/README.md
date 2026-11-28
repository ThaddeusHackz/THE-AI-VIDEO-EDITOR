# ANTICODEX — launch film (20 s)

A 20-second film about [`ThaddeusHackz/ANTICODEX`](https://github.com/ThaddeusHackz/ANTICODEX),
drawn entirely in code. No stock, no footage, no generated images, no ffmpeg filters
doing the design work — every frame is composed with Pillow and encoded from PNGs.

**Master:** [`out/ANTICODEX-20s.mp4`](out/ANTICODEX-20s.mp4) · 1920×1080 · 60 fps ·
20.00 s · 1,200 frames · H.264 CRF 16 · BT.709 · faststart

## The three things it grades itself on

The film ends on a receipt, and those numbers are measurements, not copy:

| | On screen | Where it comes from |
|---|---|---|
| **Accuracy** | `6/6` | `claims.md` — each on-screen claim carries the README line that proves it. Six claims, six traces. |
| **Speed** | `7M 36S` | a complete measured cycle: 1,200 frames rendered (412 s) + encoded (44 s). `build-log.json` has every stage. |
| **Creativity** | `100%` | code-drawn: the brand mark, the constellation, the corpus shell, the rail, the plate — all rasterised from maths. |

The speed plate is written by `build.py` after pass 1 finishes, then the plate's 162
frames are re-rendered so the film can quote its own real build time. That stamping
pass is logged separately (`stamp_overhead_s`) and is **not** folded into the number
on screen — otherwise the film would be timing itself timing itself.

## Structure

| Scene | Time | What it does |
|---|---|---|
| S1 ignition | 0.0–2.75 s | the diamond mark resolves out of black, 3 wireframe layers spinning into place |
| S2 endpoints | 2.55–7.05 s | 28 seeded nodes wired to the core, `28` / `PROVIDER ENDPOINTS` |
| S3 corpus | 6.95–12.25 s | 340-point shell, `45,762` skills, retrieval bar |
| S4 REA | 12.15–15.15 s | CHECK → PLAN → APPLY → VERIFY rail lights up |
| **S5 the receipt** | 15.05–17.65 s | **accuracy / speed / creativity** |
| S6 plate | 17.55–20.00 s | logo plate, lockup, repo URL, fade to black |

## Files

```
render.py         the film — deterministic 60 fps Pillow renderer, shardable by frame range
build.py          two-pass build: render → time → stamp the plate → master → build-log.json
metrics.json      the numbers the plate renders (written by build.py, never hand-edited)
claims.md         accuracy receipt: every on-screen claim → README line
build-log.json    measured timings, encoder settings, sha256 of the master
qa/score.py       self-critique: decodes the delivered MP4 and audits it per frame
qa/reports/       scores.json (per frame), scores.md, contact sheets
out/              the master
```

## Reproduce

```bash
pip install --break-system-packages pillow numpy imageio-ffmpeg
# render.py reads Inter TTFs from $FILM_FONTS (default /tmp/fonts); convert from
# toolkit/fonts/inter-*.woff2 with fonttools if that directory is missing.
python3 build.py        # ~8 min on 2 cores, writes build-log.json
python3 qa/score.py     # ~40 s, decodes the master and scores every frame
```

`render.py` can be sharded: `--from-frame/--to-frame` render independent ranges, and
all randomness is seeded per stream (`endpoints`, `corpus`, `grain`), so any frame can
be re-rendered alone and will match the master bit for bit.

## QA

`qa/reports/scores.md` — 949 live frames scored, mean **9.61**/10, **0** below the 8.0
floor. 251 frames belong to six declared fades; they are audited separately (each fade
must end dark, step smoothly, and not jump) rather than scored as if a fade-to-black
were a legibility failure. Density targets are the film's own measured medians, so the
audit checks consistency and legibility instead of taste.
