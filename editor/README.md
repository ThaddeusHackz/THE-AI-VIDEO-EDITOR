# `editor/` — the inbuilt AI video editor

A non-linear editor that an agent can hold: a deterministic timeline document,
26 tools over MCP and HTTP, a caption track that exports SRT/VTT, and an exact
FFmpeg render plan. Node 22, **no dependencies**, nothing to install.

```bash
./bin/ai-video-editor doctor      # node, FFmpeg, encoders, state dir
./bin/ai-video-editor serve       # HTTP API + timeline UI on :4317
node editor/src/mcp.mjs           # MCP over stdio
cd editor && npm test             # 114 tests
```

## What it is for

Agent video work usually ends up as a long shell script: unreviewable,
unresumable, and impossible to hand to a second agent. Here a timeline is a
JSON document with a content hash, a revision, an operation log and a render
plan. Two agents can edit the same session without clobbering each other, and an
undo is a replay rather than a hope.

The editor does **not** author motion graphics. It places `motion://<recipe>`
clips that the HyperFrames and Remotion engines render, and it tells you which
plates are still missing instead of silently dropping them.

## Layout

| Path | Role |
| --- | --- |
| `src/schema.mjs` | Project schema, canonical JSON, deterministic hash, validation |
| `src/operations.mjs` | 20 operations — the single tool table |
| `src/store.mjs` | Memory and file stores, revision control, atomic writes |
| `src/history.mjs` | Replay, undo, checkout |
| `src/plan.mjs` | FFmpeg filtergraph and argv, capability probe, opt-in render |
| `src/captions.mjs` | Rail wrapping/pagination, SRT and WebVTT export |
| `src/catalog.mjs` | Model routing, motion recipes, plate resolution |
| `src/mcp.mjs` | MCP server over stdio (JSON-RPC 2.0) |
| `src/server.mjs` | HTTP + Server-Sent Events |
| `src/cli.mjs` | Operator CLI and the debugger for the two servers |
| `ui/` | Timeline UI — plain ES modules, no build step |
| `catalog/models.json` | The 2026 capability catalog, with evidence tiers |
| `examples/` | A verified 23-message MCP conversation |
| `test/` | 114 `node:test` cases |

## The five rules it enforces

1. **Times are unambiguous.** `in`/`out` address the source, `start` is the
   timeline, duration is `(out - in) / speed`.
2. **No silent overwrite.** Writes accept `revision`; a stale one is a `409`
   with both revisions.
3. **No silent omission.** Missing plates, missing sources and overflowing
   captions are warnings on the plan, never dropped.
4. **No silent state.** Undo refuses when the document hash no longer matches the
   log, because that edit is no longer explainable.
5. **Render is opt-in.** Authoring writes JSON; `render` spawns FFmpeg and needs
   `AI_VIDEO_EDITOR_ALLOW_RENDER=1`.

## Environment

| Variable | Default | Effect |
| --- | --- | --- |
| `AI_VIDEO_EDITOR_STATE` | `editor/.state` | Session directory |
| `AI_VIDEO_EDITOR_PORT` | `4317` | HTTP port |
| `AI_VIDEO_EDITOR_HOST` | `0.0.0.0` | HTTP bind address |
| `AI_VIDEO_EDITOR_ALLOW_RENDER` | unset | `1` enables the `render` tool |
| `AI_VIDEO_EDITOR_CORS` | `*` | CORS origin for the HTTP surface |

## Documentation

- `../skills/ai-video-editor/SKILL.md` — the operator skill
- `../skills/ai-video-editor/references/tool-surface.md` — all 26 tools
- `../skills/ai-video-editor/references/project-schema.md` — the document
- `../skills/agent-mcp-integration/SKILL.md` — wiring a client
- `../docs/EDITOR-ADDITIONS.md` — what was added and why
