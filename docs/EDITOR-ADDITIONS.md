# Editor additions — the inbuilt editor, the new skills, and the 2026 wave

**Added 2026-12-07.** This document is additive: it describes what is new and how
it attaches to what was already here. No existing file, package or skill was
modified to make room for it.

| Added | Path | What it is |
| --- | --- | --- |
| Inbuilt editor | `editor/` | Dependency-free Node 22 timeline editor with MCP + HTTP surfaces and an FFmpeg planner |
| 11 skills | `skills/<name>/` | Editor, MCP integration, model routing, motion design, Supercomputer, camera craft, mangaka, vertical pipelines, floorplan, NLE additions, November atlas |
| Capability catalog | `editor/catalog/models.json` | Every model, motion recipe, studio preset and tool from the late-2026 wave, with evidence tiers |
| MCP config | `.mcp.json` | Drop-in server definition for MCP-capable clients |
| CLI shim | `bin/ai-video-editor` | The editor from `PATH`, alongside `bin/ai-video` |
| Example | `editor/examples/agent-edit.jsonl` | A verified 23-message conversation that builds a 9:16 film |

## 1. Why an editor and not another skill

The repo already had engines (HyperFrames, Remotion, REA) and craft doctrine.
What it did not have was a **document** that an agent can hold: something with a
revision, a content hash, an operation log and a reviewable render plan. Without
that, agent video work is a shell script that nobody can review, resume or hand
over.

The editor is that document, plus three doors onto it:

- **MCP over stdio** — 26 tools, JSON-RPC 2.0, no dependencies.
- **HTTP + SSE** — the same tools for agents that cannot spawn a process.
- **CLI** — the operator's view, and the debugger for the other two.

```text
editor/
├── src/
│   ├── schema.mjs      project schema, canonical JSON, deterministic hash, validation
│   ├── operations.mjs  20 operations — the single tool table
│   ├── store.mjs       memory + file stores, revision control, atomic writes
│   ├── history.mjs     replay, undo, checkout
│   ├── plan.mjs        FFmpeg filtergraph + argv, capability probe, opt-in render
│   ├── captions.mjs    rail wrapping/pagination, SRT + WebVTT export
│   ├── catalog.mjs     model routing, motion recipes, plate resolution
│   ├── mcp.mjs         MCP server over stdio
│   ├── server.mjs      HTTP/SSE server
│   └── cli.mjs         operator CLI
├── ui/                 timeline UI (plain ES modules, no build step)
├── catalog/models.json the 2026 capability catalog
├── examples/           a verified end-to-end conversation
└── test/               114 node:test cases, zero dependencies
```

## 2. The contract, in one paragraph

A project is canonical JSON: sorted keys, numbers rounded to six places, so the
same content always produces the same SHA-256. Every write is
copy-on-write and records `{ tool, args, hashBefore, hashAfter }`. Writes take an
optional `revision`; a stale one returns `409` with both revisions instead of
overwriting another agent. Reads never bump the revision. Motion graphics are
`motion://<recipe>` clips that need pre-rendered plates; the planner lists them
rather than dropping them. Render is opt-in (`AI_VIDEO_EDITOR_ALLOW_RENDER=1`),
because authoring JSON and spawning FFmpeg are different risk classes.

## 3. The 114 tests, and what they defend

| File | Cases | Defends |
| --- | --- | --- |
| `schema.test.mjs` | 13 | Hash stability, canonical JSON, overlap and trim validation |
| `operations.test.mjs` | 27 | Every edit verb, including the refusals |
| `plan.test.mjs` | 13 | FFmpeg argv, decode-time trims, filtergraph structure, determinism |
| `captions.test.mjs` | 11 | Rail wrapping, pagination, SRT/VTT timestamps |
| `store.test.mjs` | 12 | Revision control, atomic writes, corrupt-document refusal, replay, undo |
| `catalog.test.mjs` | 14 | Catalog integrity, routing rules, restricted models |
| `mcp.test.mjs` | 11 | Handshake, discovery, tool errors, render guard |
| `http.test.mjs` | 13 | Routes, status codes, SSE, traversal guard, CORS |

```bash
cd editor && npm test          # or: node --test 'editor/test/*.test.mjs'
```

Two behaviours worth calling out because they are easy to get wrong:

- **Replay records generated ids.** Without that, an undo rebuilds a structurally
  identical timeline under new ids and every later operation that references a
  clip fails. The store records ids in history args.
- **Undo refuses a tampered document.** If the hash no longer matches the log,
  undo is lossy, so it returns a conflict rather than a guess.

## 4. The eleven skills

| Skill | Tier | Read it when |
| --- | --- | --- |
| `ai-video-editor` | gateway | Editing a timeline programmatically |
| `agent-mcp-integration` | integration | Wiring the editor into Claude, Codex, Cursor, Gemini CLI or a runner |
| `frontier-model-router` | decision | Choosing a model per slot, and recording it |
| `ai-motion-designer` | craft | Prompt → native layers in AE / Premiere / HyperFrames / Remotion |
| `supercomputer-workspace` | orchestration | Character → script → keyframes → shots → edit → QA |
| `cinema-studio-4-camera-craft` | craft | Camera moves, keyframes, long takes and cut budgets |
| `mangaka-panels` | craft | Comic pages, lettering, chapter continuity |
| `vertical-studio-pipelines` | pipelines | Microdrama, ad variants, AI personas |
| `floorplan-walkthrough` | pipelines | 2D plan → narrated 3D tour |
| `nle-video-editor-pro-additions` | craft | Region edits, mattes, generated pickups, conform |
| `november-2026-model-atlas` | evidence | What shipped in Nov–Dec 2026, tiered |

Each is mirrored into `.claude/skills/` and `.agents/skills/` as a symlink, the
same way the existing 62 skills are. `scripts/check-skill-mirror.mjs` passes.

## 5. The capability catalog

`editor/catalog/models.json` is the machine-readable form of
`november-2026-model-atlas`. It is what `list_catalog`, `cli models` and the
timeline UI's Catalog tab read.

- **Models** — Gemini 4 Carbon / Hydrogen / Neon / Argon, Claude Fable 5.2, Opus
  5.5, Sonnet 5.5, Mythos 5.2 (restricted), GPT-6.2 Astra / Sol, GPT-6 Cyber
  (restricted), GPT Image 2.6, Qwen4-Max, MAI Code 2, Muse Wonder, Grok 4.7,
  Kimi K3.1 Pro, GLM-5.4, Gemini Omni 1.2 Flash, Seedance 2.5, Kling 4.0,
  FLUX 3.1, Seedream 5.5, Eleven v4, Clipstral, Nemotron 3.5 Rerank 1B.
- **Slots** — `reasoning`, `everyday`, `balanced`, `footage_review`, `image`,
  `video_generation`, `voice`, `music`, `open_weight`, `restricted`.
- **Motion recipes** — 19, each naming the engine (HyperFrames or Remotion) and
  the doctrine skill that governs it.
- **Studios** — Supercomputer, Cinema Studio 4.0, Mangaka, Short Drama,
  Marketing Studio, AI Influencer 2.0, 3D Floor Plan Walkthrough.
- **Tools** — AI Motion Designer, Premiere plugin, Higgsfield API/SDKs, MCP
  surface, standalone background remover.
- **Evidence tiers** A–E on every model row, because a launch post is not a
  datasheet.

```bash
./bin/ai-video-editor models --slot everyday --budget 10
./bin/ai-video-editor models --slot footage_review --video
./bin/ai-video-editor catalog
```

## 6. Connecting an agent

```json
{
  "mcpServers": {
    "ai-video-editor": {
      "command": "node",
      "args": ["editor/src/mcp.mjs"],
      "env": { "AI_VIDEO_EDITOR_STATE": "editor/.state" }
    }
  }
}
```

That block is checked in as `.mcp.json`. The smoke test — two JSON replies and
nothing else on stdout — is in `skills/agent-mcp-integration/SKILL.md` §7.

## 7. Running it

```bash
./bin/ai-video-editor doctor                     # node, ffmpeg, encoders, state dir
./bin/ai-video-editor new --session demo --ratio 9:16 --title "Launch"
./bin/ai-video-editor call add_clip --session demo --json '{"track":"V1","source":"./a.mp4","out":8}'
./bin/ai-video-editor show --session demo
./bin/ai-video-editor plan --session demo --out out/demo.mp4
./bin/ai-video-editor serve                      # timeline UI on :4317
```

FFmpeg is required only for `render`. On a machine without it, authoring,
planning, the API and the UI all work, and `doctor` says so in one line instead
of failing at the encoder.

## 8. What was deliberately not done

- **No existing file touched.** Not the README, not `package.json`, not
  `skills-manifest.json`, not any of the 62 existing skills.
- **No new npm dependency.** Node 22 built-ins only, so the editor cannot break
  someone else's `bun install`.
- **No package workspace.** `editor/` is a standalone private package rather than
  a member of `packages/*`, so the repo's workspace contracts and build order are
  untouched.
- **No vendored binaries.** FFmpeg comes from the machine or from
  `./bin/ai-video setup`.
- **No claim of a rendered film.** Rendering could not be executed in the
  environment where this was written (no FFmpeg, and binary downloads blocked).
  The planner is verified structurally — argv, decode-time trims, filtergraph
  label integrity, determinism — and the MCP surface was exercised end to end
  through the real stdio process. A first real render is the remaining step, and
  `doctor` is the check that will tell you whether the machine can do it.

## 9. Related files

- `skills/ai-video-editor/SKILL.md` — the editor skill
- `skills/ai-video-editor/references/tool-surface.md` — all 26 tools
- `skills/ai-video-editor/references/project-schema.md` — the document
- `editor/examples/README.md` — the verified conversation
- `docs/forensics/2026-11-28-november-addendum.md` — the existing November scan
  this catalog is consistent with (pricing and evidence rules)

---

## 10. Addendum, 2026-12-07 — the first real renders, and `alive`

§8 above recorded an honest limitation: *"No claim of a rendered film."* That is
now out of date, and this section supersedes it rather than rewriting it.

### 10.1 Rendering was executed

Four films now ship in the repository and were produced end to end in this
environment: [§0 of the README](../README.md#0--the-editor-in-four-films). The
encode path the planner describes is the path that built them — PNG sequence in,
H.264 out, `-crf`, `-pix_fmt yuv420p`, `+faststart`.

### 10.2 What was actually blocked, and the workaround

The limitation was real: **GitHub release assets are unreachable from this
sandbox**, so `ffmpeg-static` and every distribution tarball fail. What works is
the encoder bundled inside `@remotion/compositor-linux-x64-gnu` on npm — a
complete FFmpeg 7.1, but built with **most filters disabled**. Verified absent:
`testsrc`/`color` synthetic sources, `overlay`, `fade`, `eq`, `zoompan`, `select`,
`setpts`. Verified present: `scale`, `palettegen`, `paletteuse`, `concat`, and the
`libx264`/`aac` encoders.

That shape rules out the usual "make a frame with lavfi" recipe. The answer is to
treat the frame as data: generate each image as SVG, rasterise with resvg, and let
FFmpeg only encode. Which is what `alive` is.

### 10.3 `alive` — a browserless film renderer

`editor/tools/alive/` renders motion graphics with Node and FFmpeg and nothing
else. It is the third engine in the repo, and the only one that works with no
browser installed.

| Module | Role |
|---|---|
| `svg.mjs` | Scene kit: easing, colour, **measured** type, SVG primitives, vector glyphs |
| `films.mjs` | Four films, each a pure function of time |
| `render.mjs` | `frames` · `encode` · `poster` · `preview` · `sheet` · `verify` · `list` |
| `test/alive.test.mjs` | 27 tests over determinism, type metrics, frame contracts |

It has **no dependencies**, adds nothing to `editor/package.json`, and ships no
binaries. resvg and the converted fonts are resolved from outside the repo via
`ALIVE_MODULES` and `ALIVE_FONTS`.

### 10.4 Four defects worth recording

Each of these was found by looking at a rendered frame, not by reading code, and
each is now covered by a test or a comment in the source:

1. **Wrong typeface, silently.** `sg-400.woff2` declares the family *Space Grotesk
   Light*. Asking resvg for *Space Grotesk* does not fail — it falls back to Inter.
   Every headline was in the wrong font and the source looked correct.
2. **Tofu glyphs.** No house face carries `→`, `↓`, `✓` or `≈`. Typesetting them
   draws a box. They are vector paths now, and a test scans every film for them.
3. **Chrome gated by act opacity.** The frame furniture was multiplied by each
   act's fade, so every act handoff flashed a bare stage. Chrome is now its own
   permanent layer.
4. **Text past the panel edge.** A caption rail overflowed by 34 px because the
   type was measured with an estimate. The metrics now come from the font binaries
   (fontTools, `hmtx`/`unitsPerEm`), and `fit()` refuses to return an overflowing
   size.

### 10.5 Delivery discipline

`scripts/check-large-files.sh` refuses committed files over 500 KB and Git LFS is
not assumed, so each film declares an `output` size smaller than its render size:
the vertical film renders at 1080×1920 and delivers at 720×1280. All four MP4s
are 177–409 KB, and `render.mjs verify` fails the build if one grows past the
guard. The README previews are GIFs at 34–122 KB, because GitHub strips `<video>`
from Markdown and a GIF is the only thing that moves there.

### 10.6 Related files

- `editor/tools/alive/README.md` — setup, chunked rendering, adding a film
- `editor/tools/alive/{svg,films,render}.mjs` — the implementation
- `editor/test/alive.test.mjs` — 27 tests
- `docs/media/` — the four MP4s, four GIFs, four posters
- `docs/VIDEO-GALLERY.md` §4b — the same films in the gallery, with specs
