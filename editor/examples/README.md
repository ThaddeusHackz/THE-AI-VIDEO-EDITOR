# Editor examples

| File | What it is |
| --- | --- |
| `agent-edit.jsonl` | A complete MCP conversation: one 9:16 launch film built tool by tool, ending with a render plan. Newline-delimited JSON-RPC, exactly what a client writes to stdin. |

## Run the full conversation

```bash
cd /path/to/THE-AI-VIDEO-EDITOR

# In a throwaway state dir so the example cannot touch real sessions
AI_VIDEO_EDITOR_STATE=/tmp/aive-example node editor/src/mcp.mjs < editor/examples/agent-edit.jsonl \
  > /tmp/aive-example.out

# One reply per request; failures are `"isError": true` with a JSON body
python3 - <<'PY'
import json
for line in open("/tmp/aive-example.out"):
    message = json.loads(line)
    if "result" in message and "content" in message["result"]:
        body = json.loads(message["result"]["content"][0]["text"])
        print(message["id"], "ERROR" if message["result"].get("isError") else "ok",
              body.get("error") or body.get("summary", {}).get("duration") or "")
PY
```

Verified: 23 messages, **0 errors**, 18 recorded operations, a 14.533 s timeline
and a render plan with both plates resolved.

## Notes on the example

- **Ids are supplied, not guessed.** `add_clip` accepts an `id`, so the example
  can reference `clip_hands` and `clip_macro` in later calls without parsing
  every reply. A real client can equally read the returned `clip.id`; both are
  supported and both are recorded in history for replay.
- **Notes survive.** The `annotate` at id 20 is still on the timeline after every
  later edit; `inspect` returns it under `meta.notes`.
- **`plates`** points the two motion recipes at pre-rendered files. Without
  plates, `get_render_plan` still succeeds and lists them under
  `plan.motionPlates` with a warning.
- **Nothing renders.** The example stops at the plan; run the render only after
  reading `plan.args`, `plan.warnings` and `plan.motionPlates`. See
  `../../skills/ai-video-editor/SKILL.md` §6.

## Inspect the result

```bash
AI_VIDEO_EDITOR_STATE=/tmp/aive-example node editor/src/cli.mjs show --session launch-demo
AI_VIDEO_EDITOR_STATE=/tmp/aive-example node editor/src/cli.mjs plan --session launch-demo --graph
AI_VIDEO_EDITOR_STATE=/tmp/aive-example node editor/src/cli.mjs serve   # or open the timeline UI
```
