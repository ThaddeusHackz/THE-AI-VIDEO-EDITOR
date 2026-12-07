# `alive` — films with no browser and no dependencies

The rest of this repository renders through browsers: HyperFrames drives Chromium
and GSAP, Remotion drives React in a headless Chrome. Both are the right tools
when the machine has a browser and the film is a composition.

`alive` is the third path. It exists for the case that keeps coming up on CI, on
a fresh laptop, and in a sandbox with no Chrome at all: **render a real motion
graphic with nothing but Node and FFmpeg.**

It does that by treating a frame as a pure function of time. Every film is
`(t) => SVG string`; `resvg` rasterises the string; `ffmpeg` joins the frames.
There is no runtime, no bundler, no `package.json` entry, and no network call.
The four films in [`docs/media/`](../../../docs/media) are the output.

```text
editor/tools/alive/
├── svg.mjs        the scene kit: easing, colour, measured type, SVG primitives
├── films.mjs      the four films, each a pure function of time
├── render.mjs     frames → mp4 (and posters, GIF previews, contact sheets)
└── test/          unit tests for the kit and the scene contracts
```

## Why it is built this way

**Frames are pure.** Nothing accumulates between frames — no `requestAnimationFrame`
state, no physics step, no mutable timeline cursor. `frameAt(120)` and the 120th
frame of an encode are the same image, on any machine, forever. That is what lets
a render be incremental (`--from/--to`, `--resume`), reviewable (contact sheets),
and diffable in review.

**Type is measured, not estimated.** `measure()` reads per-glyph advance widths
that were extracted from the actual binaries in `toolkit/fonts/` with fontTools.
`fit()` and `wrap()` use those numbers, so a headline cannot silently overflow the
frame. An earlier revision guessed at ±2% and produced a caption rail that ran
34 px past its panel — the kind of error that only shows up in the picture.

**Fonts are addressed by the name in the font.** `sg-400.woff2` declares its family
as *Space Grotesk Light*, not *Space Grotesk*. Asking resvg for the wrong name does
not fail; it falls back to Inter and everything renders in the wrong typeface. The
family names are therefore constants in `svg.mjs`, with the reason written down.

**Glyphs that the fonts do not have are drawn.** None of the house faces carries
`→`, `↓`, `✓` or `≈`. Typesetting them produces tofu boxes, so `arrowRight()`,
`arrowDown()` and `check()` draw vector paths instead.

**Chrome is never gated by an act.** The first cut of these films tied the frame
furniture to each act's opacity, which meant every act handoff flashed a bare
stage. The chrome layer is now first in the stack and lives for the whole runtime.

## Rendering

`alive` is intentionally not a dependency of `@ai-video-editor/core`. It needs two
things from outside the repository:

```bash
# 1. resvg (rasteriser) and wawoff2 (font conversion), installed OUTSIDE the repo
mkdir -p /tmp/alive && cd /tmp/alive && npm init -y
npm i @resvg/resvg-js wawoff2

# 2. the house woff2 faces, converted to ttf (resvg does not read woff2)
node -e '
  const { readdirSync, writeFileSync } = require("fs");
  const { decompress } = require("wawoff2");
  const dir = process.argv[1];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".woff2"))) {
    decompress(require("fs").readFileSync(`${dir}/${f}`))
      .then((buf) => writeFileSync(`/tmp/ttf/${f.replace(/\.woff2$/, ".ttf")}`, buf));
  }
' toolkit/fonts
```

Then:

```bash
export ALIVE_MODULES=/tmp/alive/node_modules
export ALIVE_FONTS=/tmp/ttf
export ALIVE_FFMPEG=/path/to/ffmpeg        # optional; PATH and Remotion are also probed

node editor/tools/alive/render.mjs list
node editor/tools/alive/render.mjs all                    # frames → score → encode → verify
node editor/tools/alive/render.mjs preview                # the README GIFs
node editor/tools/alive/render.mjs sheet agent-editor-30s # a contact sheet for review
node editor/tools/alive/render.mjs frames mcp-loop-18s --from 0 --to 90 --resume
```

### Memory, and why there are chunks

resvg's native handle retains a little memory per instance. A 540-frame
1080×1920 film exhausts a 4 GB container in one process. Render large films in
chunks — the frames are cheap to append and the run resumes:

```bash
for start in 0 90 180 270 360 450; do
  node editor/tools/alive/render.mjs frames mcp-loop-18s \
    --from $start --to $((start + 90)) --resume
done
```

### Delivery sizes

The repository refuses any committed file over 500 KB
([`scripts/check-large-files.sh`](../../../scripts/check-large-files.sh)) and Git LFS
is not assumed. A 1080×1920 vertical at 18 s does not fit at full size, so each
film declares a delivery size in its `output` block: the frame cache stays at
render resolution, the committed MP4 is smaller. This is the same masters-vs-review
split the gallery already uses, applied to the files in Git.

## The films

| id | runtime | delivery | what it argues |
|---|---|---|---|
| `agent-editor-30s` | 24 s · 1280×720 | 409 KB | An agent edits a document, not a script: timeline, craft, plan, receipt |
| `november-wave-20s` | 20 s · 1280×720 | 386 KB | The 2026 model catalog is a router — priced, tiered, and queryable |
| `mcp-loop-18s` | 18 s · 720×1280 | 303 KB | 26 MCP tools applied one at a time, with a revision per operation |
| `motion-doctrine-10s` | 10 s · 1280×720 | 177 KB | The motion rules, demonstrated on the frame that states them |

Every claim on screen is one this repository implements. The counts, commands,
operation names and hashes are read from `editor/`, not invented for the film.

## Adding a film

```js
import { film, FONT_STACK, PALETTE, seq, ease, text } from "./svg.mjs";

export const myFilm = film({
  id: "my-film-12s",
  title: "What it says",
  width: 1280,
  height: 720,
  fps: 30,
  duration: 12,
  output: { width: 1280, height: 720, crf: 30 },
  preview: { from: 4, seconds: 4, width: 480, colors: 48 },
  layers: [
    (t) => text(96, 200, "Hello", { size: 64, family: FONT_STACK.display, fill: PALETTE.ink, opacity: seq(t, 0, 0.4) }),
  ],
});
```

Register it in `films`, then run `all`. Before opening a PR, look at the contact
sheet — every defect these films had (empty stage, text past a panel edge, tofu
glyphs) was visible in one look at a sheet and invisible in the source.
