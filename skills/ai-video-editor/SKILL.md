---
name: ai-video-editor
description: "GATEWAY — the inbuilt AI video editor that agents connect to. Covers the MCP server (26 tools, stdio JSON-RPC), the HTTP/SSE API, the operator CLI, the project schema and revision discipline, motion-graphics clips and their plates, caption and grade controls, the deterministic FFmpeg render plan, and the review loop that keeps two agents from clobbering one timeline. Read this before editing any timeline programmatically."
metadata:
  internal: true
---

# The Inbuilt AI Video Editor

This repository ships an editor, not just an engine. `editor/` is a
dependency-free Node 22 program that holds a timeline as deterministic JSON,
exposes it as a tool surface for agents (MCP and HTTP), and compiles it to an
exact FFmpeg invocation. It does not render motion graphics itself: it *places*
recipes that the HyperFrames and Remotion engines own, and refuses to pretend
otherwise.

The point of the editor existing is a specific failure it removes: an agent that
edits video by writing a 900-line shell script cannot be reviewed, cannot be
resumed, and cannot be handed to a second agent. Here a timeline is a document
with a content hash, a revision and an operation log. Everything else follows.

## Route map

| You need to | Read |
| --- | --- |
| Call the editor from an agent | this file, then `references/tool-surface.md` |
| Understand the document | `references/project-schema.md` |
| Wire MCP into Claude, Codex, Cursor or a custom runner | `../agent-mcp-integration/SKILL.md` |
| Choose a model for a slot | `../frontier-model-router/SKILL.md` |
| Author the motion-graphics plates | `../motion-doctrine/SKILL.md`, `../cut-the-curve/SKILL.md` |
| Cut real footage, mix audio, grade | `../nle-video-editor-pro/SKILL.md` |
| Run a multi-step creative pipeline | `../supercomputer-workspace/SKILL.md` |

## 1. The three doors

All three call the same operation table (`editor/src/operations.mjs`). A tool
cannot mean one thing over MCP and another over HTTP.

```bash
# Door 1 — MCP over stdio (Claude Code, Codex, Cursor, any MCP client)
node editor/src/mcp.mjs

# Door 2 — HTTP + Server-Sent Events + the timeline UI
node editor/src/cli.mjs serve          # http://0.0.0.0:4317

# Door 3 — the operator CLI, which is also the debugger for doors 1 and 2
node editor/src/cli.mjs new --session promo --ratio 9:16 --fps 30 --title "Launch"
node editor/src/cli.mjs call add_clip --session promo --json '{"track":"V1","source":"/media/a.mp4","out":8}'
node editor/src/cli.mjs show --session promo
node editor/src/cli.mjs plan --session promo --out out/promo.mp4
```

The CLI's `call` subcommand takes any tool name and JSON arguments, so when an
MCP client misbehaves you can reproduce the exact call in one line.

## 2. The loop an agent should actually run

```text
create_project            → establish ratio, fps, loudness target, licence
add_clip × n              → place source ranges (in/out address the source, start is the timeline)
trim / split / move / remove → shape the cut
set_transition / set_speed   → seams and time
add_motion                → motion graphics as recipe clips
add_caption / set_captions   → caption rail
set_grade                 → look
attach_model              → record which model filled which slot
add_marker / annotate     → beats and notes for the next agent or human
get_render_plan           → read the argv, fix warnings, iterate
inspect                   → confirm the final state and hash
```

Rules that matter more than the order:

1. **Read the revision, pass the revision.** Every write accepts `revision`.
   If another agent advanced the session you get a conflict carrying both
   revisions instead of a silent overwrite.
2. **Inspect before and after a batch.** `inspect` returns every track, clip,
   caption, marker and recorded model. Compare hashes to prove what changed.
3. **Plan before you render.** `get_render_plan` is pure: no process, no writes.
   It returns argv, filtergraph, plates still missing, warnings, and a size
   estimate. Iterate there; render once.
4. **Never let a model author pixels it could author as a scene.** A motion
   recipe is re-editable; a generated clip is not.

## 3. Times, and the one mistake everyone makes

`in` and `out` address the **source file**. `start` is where the clip lands on
the **timeline**. Duration on the timeline is `(out - in) / speed`.

```json
{ "track": "V1", "source": "/media/interview.mp4", "in": 412.5, "out": 428.0, "start": 0 }
```

That is a 15.5-second clip taken from 6:52.5 in the source, placed at the head
of the timeline. If you meant "start the video at 412 seconds", you want
`in`, not `start`. The editor rejects `out` less than or equal to `in`, and
rejects overlaps rather than silently stacking clips.

## 4. Motion graphics are recipes, and recipes need plates

`add_motion` writes a clip whose `source` is `motion://<recipe>`. The recipe ids
live in `editor/catalog/models.json` (`motionRecipes`), and each one names the
engine and the doctrine that governs it:

| Recipe | Engine | Doctrine |
| --- | --- | --- |
| `kinetic-type`, `waterfall-entry`, `cut-the-curve`, `oversized-cursor`, `zoom-through` | HyperFrames | `motion-doctrine`, `cut-the-curve`, `oversized-cursor` |
| `dolly-zoom`, `orbit-360`, `bullet-time`, `crash-zoom`, `whip-pan` | Remotion | `higgsfield-camera-dop` |
| `bullet-time-shatter`, `godrays` | Remotion | `cinematic-3d-vfx-cgi` |
| `lower-third`, `caption-rail`, `product-ad-variants` | Remotion | `nle-video-editor-pro`, `captions-overlay` |
| `storyboard-keyframes` | HyperFrames | `cinema-studio-4-presets` |
| `comic-panel` | Remotion | `mangaka-panels` |
| `floorplan-walkthrough` | Remotion | `cinematic-3d-vfx-cgi` |

FFmpeg cannot author these. Author the plate with the owning engine, then hand
the file to the planner:

```json
{ "name": "get_render_plan", "arguments": {
    "session": "promo",
    "plates": { "cut-the-curve": "out/plates/cut-the-curve.mp4" }
  } }
```

Until a plate exists the clip is listed in `plan.motionPlates` and a warning is
raised. It is never dropped silently, because a missing overlay that nobody
noticed is how a delivered film loses its title card.

## 5. Captions, grade, audio

- **Captions** are cues with `start`, `end`, `text` and optional `emph` words
  that escalate to an embed. `set_captions` picks the style (`drop`, `rail`,
  `embed`), the rail width and the safe area. A long cue is wrapped at word
  boundaries and paginated — one line for `drop`, two for `rail`/`embed` — and
  `get_captions` returns the pages with their times, or `format: "srt"` /
  `"vtt"` for a platform handoff. The validator warns when a cue overflows the
  rail; it does not block, because a deliberate long line is a style choice.
- **Grade** is a preset plus overrides. The planner maps it to `eq`, a
  `colorbalance` warm/cool bias, `lut3d` when a `.cube` is set, and temporal
  `noise` for grain. Presets are canonical in `editor/src/schema.mjs`; do not
  invent a look in a filtergraph that is not representable in the document.
- **Audio** clips carry `volume` and an optional ducking envelope
  (`amountDb`, `attack`, `release`). The planner mixes with `normalize=0`,
  pads to the timeline, then runs `loudnorm` to the project's target. House
  default is −16 LUFS integrated with a −1.5 dBTP ceiling.

## 6. What the planner guarantees

`buildRenderPlan` is tested on its argv, because the argv is what executes:

- every input is trimmed at decode time (`-ss` before `-i`), so a 20-minute
  source costs only the seconds used;
- frame rate is forced once on the canvas, so mixed-rate footage cannot drift;
- transitions render inside the clip's own boundary — overlapping streams would
  shorten the timeline and desync audio at every seam;
- a single `[graded]` output is mapped, `yuv420p`, `+faststart`, GOP at 2 s.

Render is opt-in. The MCP `render` tool returns an error unless the server was
started with `AI_VIDEO_EDITOR_ALLOW_RENDER=1`, because an agent that can spawn
processes on your machine is a different risk class from one that writes JSON.

## 7. Verification before you call it done

```bash
node --test 'editor/test/*.test.mjs'      # 114 tests, no dependencies
node editor/src/cli.mjs doctor            # node, ffmpeg, encoders, state dir
node editor/src/cli.mjs plan --session X --graph   # argv plus the filtergraph
```

Then, and only then, render and check the output:

```bash
ffprobe -v error -show_format -show_streams out/edit.mp4
ffmpeg -v error -i out/edit.mp4 -f null -          # zero errors or it is not done
```

## 8. Non-negotiables

1. **No unrecorded state.** If you edit the JSON by hand, the hash no longer
   matches the log and `undo` will refuse. That refusal is correct: it is
   telling you the document is no longer explainable.
2. **No silent omissions.** Warnings from the planner go into your report.
   A render that succeeded while skipping an overlay is a failed render.
3. **No restricted models in a public pipeline.** `claude-mythos-5-2` and
   `gpt-6-cyber` are limited to approved organisations; the router hides them
   outside the `restricted` slot.
4. **No licence amnesia.** Set `licence` on the project when it is created.
   Reference edits need owned or licensed footage, and a likeness needs a
   release.
5. **Determinism.** Same document in, same argv out, same bytes. If a plan is
   not reproducible, the edit is not finished.
