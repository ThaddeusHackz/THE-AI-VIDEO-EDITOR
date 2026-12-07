# Tool surface reference

26 tools, one operation table (`editor/src/operations.mjs`). Every write accepts
`session` (default `default`) and `revision` (optional; a mismatch is a
conflict). Read tools never bump the revision.

## Project

### create_project

Starts a timeline. **Resets the session it targets**; every later tool is additive.

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `title` | string | `Untitled edit` | Also the project name |
| `ratio` | `16:9` · `9:16` · `1:1` · `4:5` · `21:9` · `4k-16:9` | `16:9` | Sets width/height |
| `fps` | number | 30 | 23.976, 24, 25, 29.97, 30, 50, 59.94, 60 |
| `lufsTarget` | number | −16 | Integrated loudness |
| `licence` | string | null | Record it now, not after delivery |

Returns `{ id, format, tracks: ["V1","V2","OV1","A1"], summary }`. History entry 0
is the creation itself, which is what makes replay possible.

### set_format

`ratio`, `width`, `height`, `fps`, `lufsTarget`. Odd dimensions are refused:
yuv420p needs even numbers, and a render that fails at the encoder is a render
you waited for nothing.

### add_track

`id` (uppercased), `kind` (`video` · `audio` · `overlay` · `caption`), `name`.
Duplicate ids are a conflict, not a merge.

### attach_model

`slot`, `model`, `vendor`, `role`, `restricted`, `remove`. Records which model
filled a pipeline slot so the render is reproducible. Ids come from
`list_catalog(kind="models")`.

## Caller-supplied ids

`add_clip`, `add_motion`, `add_caption`, `add_marker` and `split_clip`
(`rightId`) accept an explicit `id`. An agent that supplies ids can chain calls
without parsing replies, and replay stays exact because the history records the
id either way. A duplicate id on the same track is a `conflict`.

```json
{ "name": "add_clip", "arguments": {
    "session": "promo", "track": "V1", "id": "clip_hero",
    "source": "/media/a.mp4", "out": 8 } }
```

## Clips

### add_clip

`track` (default `V1`), `source` (path or URL), `in` (default 0), `out`
(required), `start` (default: end of track), `speed` (0.125–8), `volume`,
`label`, `mode` (`overwrite` | `insert`). Insert mode ripples later clips right.

### trim_clip

`clipId`, plus any of `in`, `out`, `start`. Refuses a trim that empties the clip
or pushes it into its neighbour.

### move_clip

`clipId`, `start`, optional `track`. Only same-kind moves: a video clip cannot
land on an audio track.

### split_clip

`clipId`, `at` (timeline seconds). Refuses a point outside the clip. Returns both
halves; the right half receives the source continuity (`in` = split point).

### remove_clip

`clipId`, `ripple` (default true). Rippling closes the gap on that track only.

### set_transition

`clipId`, `type` (`crossfade` · `whip-pan` · `zoom-through` · `cut-the-curve` ·
`waterfall` · `dip-to-black`), `duration` (0.04–2 s, capped at half the clip),
`direction`, `remove`.

### set_speed

`clipId`, `speed`, optional `ramp` (`{ from, to, curve: linear|smoothstep }`).
Speed changes are local; they do not ripple the track, so a downshift can open a
gap. That is deliberate — a silent ripple after a speed change moves every later
cut, and nobody notices until the audio drifts.

### set_volume

`clipId` (audio tracks only), `volume` (0–4), optional `duck`
(`{ amountDb, attack, release }`).

### add_motion

`recipe`, `start`, `duration` (0.2–120 s), `params`, `seed`, `doctrine`, `track`
(default `OV1`). Writes `source: "motion://<recipe>"`. Recipe ids are validated
by the catalog, not by the editor, so check `list_catalog(kind="motion")` first.

## Captions, grade, markers

### add_caption

`start`, `end`, `text`, `emph[]`. Cues are kept sorted. `end` must exceed
`start`.

### remove_caption

`cueId`.

### set_captions

`style` (`drop` · `rail` · `embed`), `maxCharsPerLine` (12–80), `safeArea`
(0–0.25), `font`.

### set_grade

`preset` (`clean-studio` · `teal-orange` · `editorial-film` · `cyber-neon`) plus
optional overrides: `contrast`, `saturation`, `temperature` (−1–1), `grain`
(0–1), `lut` (path or null).

### add_marker

`at`, `label`, `kind` (`beat` · `cue` · `review` · `sync`), `note`. Sorted by
time.

### annotate

`note`, `author`, `ref` (clip id, marker id or timecode). Notes survive every
later edit; they are the handover channel.

## Inspection, planning, render

### inspect

Full timeline state: tracks, clips, captions, markers, grade, models, history
length. Read-only.

### get_captions

`format`: `blocks` (default) · `srt` · `vtt`. Blocks are already wrapped and
paginated for the active style, each with its own time slice, so the UI and the
export agree. SRT/VTT are ready for a client or a platform.

### get_render_plan

`plates` (map recipe or clip id to a plate file), `crf` (0–51, default 18),
`preset`, `output`. Returns `{ plan: { duration, inputs, graph, args, command,
motionPlates, warnings, estimate } }`. Never spawns a process.

### render

`plates`, `output`, `crf`. Requires `AI_VIDEO_EDITOR_ALLOW_RENDER=1`. Rejects
with `unsupported` otherwise.

### undo

Steps back one operation by replaying history minus the last entry. Refuses when
the document hash no longer matches the log.

### list_sessions

Every session on this machine with revision, update time and duration.

### list_catalog

`kind`: `models` · `motion` · `studios` · `tools` · `all`. Carries price,
context, evidence tier and the restricted set.

### capabilities

Schema version, editor version, whether render is enabled, state directory, and
the local FFmpeg probe (version, encoders, `loudnorm`).

## Error codes

| Code | HTTP | Meaning |
| --- | --- | --- |
| `invalid_argument` | 400 | A value is out of range or the wrong type |
| `validation_failed` | 400 | The document would not satisfy the schema |
| `not_found` | 404 | Session, clip, cue or track does not exist |
| `conflict` | 409 | Stale revision, overlapping clip, duplicate id, or a log that no longer matches the document |
| `unsupported` | 422 | The action needs an operator opt-in (render) |
| `render_failed` | 500 | FFmpeg exited non-zero; the details carry the last lines of stderr |

## HTTP equivalents

```text
GET  /health
GET  /openapi.json
GET  /tools
GET  /catalog
GET  /sessions
GET  /sessions/:id
POST /sessions/:id/tools/:tool      body = tool arguments
GET  /sessions/:id/plan?plates=<json>&crf=18
GET  /sessions/:id/captions.srt
GET  /sessions/:id/captions.vtt
POST /sessions/:id/undo
GET  /sessions/:id/events           Server-Sent Events, `revision` frames
GET  /                              timeline UI
```
