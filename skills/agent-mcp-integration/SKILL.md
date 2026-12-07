---
name: agent-mcp-integration
description: "Connect an AI agent to the inbuilt video editor. Covers Model Context Protocol over stdio (client configs for Claude Code, Codex CLI, Cursor, Gemini CLI and a raw JSON-RPC loop), the HTTP/SSE surface for agents that cannot spawn a process, session and revision discipline across two agents, the render opt-in, and the failure modes that look like transport bugs but are not. Use when wiring an editor into an agent host or debugging a client that cannot reach it."
metadata:
  internal: true
---

# Connecting an agent to the editor

The editor speaks **MCP over stdio** and **HTTP/SSE**. Both expose the same 26
tools against the same state directory. Pick one per host; there is no reason to
run both for the same agent unless you are bridging a browser-based agent to a
local file writer.

## 1. What the client gets

```text
initialize        → protocolVersion (2025-06-18 negotiated), serverInfo
tools/list        → 26 tools, each with a JSON Schema input
tools/call        → { content: [{ type: "text", text: "<json>" }], isError }
ping              → {}
```

Results are **JSON inside a text block**, not a schema-typed response. That is
deliberate: an agent can read the envelope and recover from an `isError`
without a client that understands custom result shapes. Parse
`JSON.parse(result.content[0].text)` and branch on `error` when `isError` is
true.

Errors come in two flavours and they mean different things:

| Layer | Shape | Means |
| --- | --- | --- |
| JSON-RPC | `{ error: { code, message } }` | The method does not exist (`-32601`), the frame is not JSON (`-32700`), or the server failed (`-32603`) |
| Tool | `{ isError: true, content: [{ text: "{\"error\":\"conflict\",…}" }] }` | The call is understood but refused. **Retryable after a re-read.** |

A client that treats tool errors as transport errors will abort a whole session
on a stale revision. Don't.

## 2. Client configurations

All of them run the same command. Use an absolute path: an MCP host's working
directory is frequently not the repo root.

```json
{
  "mcpServers": {
    "ai-video-editor": {
      "command": "node",
      "args": ["/absolute/path/to/THE-AI-VIDEO-EDITOR/editor/src/mcp.mjs"],
      "env": {
        "AI_VIDEO_EDITOR_STATE": "/absolute/path/to/.aive-state"
      }
    }
  }
}
```

- **Claude Code** — add to the project's MCP config (or `claude mcp add`).
- **Codex CLI / Cursor / Gemini CLI** — same `mcpServers` map; each host reads
  its own config file but the shape is identical.
- **Workflow runners** (n8n, custom orchestrators) — spawn the process, write one
  JSON object per line, read one JSON object per line. Newline-delimited JSON is
  the whole transport; there is no framing header.

Environment variables:

| Variable | Default | Effect |
| --- | --- | --- |
| `AI_VIDEO_EDITOR_STATE` | `editor/.state` | Where sessions live. One dir per team. |
| `AI_VIDEO_EDITOR_ALLOW_RENDER` | unset | `1` enables the `render` tool (spawns FFmpeg) |
| `AI_VIDEO_EDITOR_PORT` / `_HOST` | 4317 / `0.0.0.0` | HTTP bind |

## 3. HTTP for agents that cannot spawn

Sandboxed or browser-hosted agents talk to the same tools:

```bash
node editor/src/cli.mjs serve

curl -s localhost:4317/health
curl -s -X POST localhost:4317/sessions/promo/tools/create_project \
  -H 'content-type: application/json' -d '{"title":"Launch","ratio":"9:16"}'
curl -s -X POST localhost:4317/sessions/promo/tools/add_clip \
  -H 'content-type: application/json' -d '{"track":"V1","source":"/media/a.mp4","out":8,"revision":1}'
curl -s localhost:4317/sessions/promo/plan
```

`GET /sessions/:id/events` is a Server-Sent Events stream that emits a
`revision` frame after every write. That is how a review UI (or a supervising
agent) notices a change without polling.

**Never** point browser JavaScript at `localhost` to reach a *different*
service. The UI in `editor/ui/` uses relative URLs precisely so that a proxy,
preview host or tunnel in front of the server still works.

## 4. Two agents, one timeline

The protocol is designed for this and it only works if you follow it:

1. `inspect` → note `revision` and `summary.hash`.
2. Send `revision` with every write.
3. On `conflict`: re-read, re-apply your intent to the *new* document, retry.
   Do not replay a stale batch blind; clip ids may have changed.
4. When handing over, `annotate` with what you did and what is still open.

```text
agent A: inspect (r7) → add_clip(revision 7) → r8
agent B: inspect (r7) → set_grade(revision 7) → CONFLICT {currentRevision: 8}
agent B: inspect (r8) → set_grade(revision 8) → r9      ✅ both edits survive
```

Without the revision argument, B silently overwrites A. The argument is not
ceremony; it is the only thing standing between two parallel agents and lost
work.

## 5. The render opt-in, and why it exists

Authoring writes JSON. Rendering spawns FFmpeg on the host. Those are different
risk classes, so `render` returns `unsupported` unless the operator set
`AI_VIDEO_EDITOR_ALLOW_RENDER=1`. The intended pattern:

```text
agent   → get_render_plan      (pure, unlimited, cheap)
human   → reads argv + warnings, approves
operator→ restarts the server with ALLOW_RENDER=1, or runs the CLI render
agent   → render               (once)
```

`get_render_plan` returns the exact `args` array, the `filtergraph`, the plates
still missing, warnings, and a size estimate. In a review loop, iterate there.

## 6. Failure modes that are not transport bugs

| Symptom | Cause | Fix |
| --- | --- | --- |
| Every call returns `conflict` | You are reusing a revision captured several writes ago | `inspect`, take the new revision |
| `not_found` for a clip you just made | `create_project` reset the session mid-run | Create first, then build; never interleave two creators |
| `render` says unsupported | Render opt-in not set | `AI_VIDEO_EDITOR_ALLOW_RENDER=1` |
| Overlay missing from the MP4 | Motion clip had no plate | Read `plan.motionPlates`, render the plate, resubmit with `plates` |
| Server exits on client close | Expected: stdin close ends the process | Nothing to fix |
| Tool result is a string, not an object | Results are JSON-in-text by design | `JSON.parse(content[0].text)` |
| Two hosts see different timelines | Different `AI_VIDEO_EDITOR_STATE` directories | Point both at one directory |

## 7. Minimum viable smoke test

Before blaming the host, prove the server:

```bash
printf '%s\n' \
'{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}' \
'{"jsonrpc":"2.0","id":2,"method":"tools/list"}' |
node editor/src/mcp.mjs
```

Two JSON replies and nothing on stdout that is not JSON: the server is fine and
the problem is in the client's framing, its cwd, or its env.
