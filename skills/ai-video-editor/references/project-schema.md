# Project schema — `ai-video-editor/project@1`

One JSON document per session. Deterministic: the same content always
canonicalises to the same bytes and hashes to the same digest.

```json
{
  "schema": "ai-video-editor/project@1",
  "id": "proj_cd466328f57c",
  "name": "Launch film",
  "format": {
    "width": 1920, "height": 1080, "fps": 30,
    "sampleRate": 48000, "lufsTarget": -16, "truePeak": -1.5
  },
  "tracks": [
    { "id": "V1", "kind": "video", "name": "A-Roll", "clips": [] },
    { "id": "V2", "kind": "video", "name": "B-Roll", "clips": [] },
    { "id": "OV1", "kind": "overlay", "name": "Graphics", "clips": [] },
    { "id": "A1", "kind": "audio", "name": "Program audio", "clips": [] }
  ],
  "captions": { "style": "rail", "maxCharsPerLine": 42, "safeArea": 0.08, "font": "Inter", "cues": [] },
  "grade": { "contrast": 1.02, "saturation": 1.0, "temperature": 0, "grain": 0, "lut": null },
  "models": {},
  "markers": [],
  "meta": { "title": "Launch film", "createdBy": "agent", "licence": null, "notes": [] },
  "history": []
}
```

## Fields

| Field | Rule |
| --- | --- |
| `format.width` / `height` | positive **even** integers (yuv420p) |
| `format.fps` | 0–240 |
| `format.lufsTarget` | integrated loudness; house default −16 |
| `tracks[].kind` | `video` · `audio` · `overlay` · `caption` |
| `captions.style` | `drop` · `rail` · `embed` |
| `models` | `{ slot: { model, vendor, role, restricted } }` |
| `meta.licence` | rights note; set at creation |
| `meta.notes` | append-only handover notes from `annotate` |

## Clip shape

```json
{
  "id": "clip_12ae195ef372",
  "source": "/media/a.mp4",
  "kind": "video",
  "in": 2.0, "out": 10.0, "start": 0,
  "speed": 1,
  "volume": null,
  "label": "hero",
  "motion": null,
  "transition": { "type": "cut-the-curve", "duration": 0.4, "direction": "left" },
  "speedRamp": null,
  "notes": null
}
```

- **`in` / `out`** address the source. **`start`** is the timeline position.
- **Timeline duration** is `(out - in) / speed`. The planner never reads a clip
  as "out minus start".
- **A clip cannot overlap its predecessor on the same track.** The store
  validates before it saves; a stacking overwrite is a `conflict`.
- **`motion`** clips are `source: "motion://<recipe>"` and need a plate file at
  render time.

## Caption cue

```json
{ "id": "cue_41dce71f10c6", "start": 0.4, "end": 2.1, "text": "…", "emph": ["one", "word"] }
```

`emph` words are the ones the caption engine escalates to an embed instead of
keeping on the rail.

## History entry

```json
{ "index": 3, "tool": "add_clip", "args": { "…": "…" },
  "hashBefore": "…", "hashAfter": "…" }
```

- Entry 0 is always `create_project`.
- `args` records every generated id (clip, cue, marker, project), because a
  random id that is not recorded cannot be replayed — and every later operation
  that references it would then fail.
- Any id the caller supplied is used as-is, so an agent can name its own clips
  (`clip_hero`) and address them in later calls.
- History is **excluded** from the content hash, so two editors can agree on the
  film while disagreeing about how they got there.

## Hashing

```js
hash = sha256(canonicalJson({ schema, format, tracks, captions, grade, models, markers, meta.title }))
```

`canonicalJson` sorts keys at every depth and rounds numbers to 6 decimal
places. Consequences worth knowing:

- key insertion order does not matter;
- `0.1 + 0.2` and `0.3` hash identically;
- reordering clips *within a track* does not change the hash (they are validated
  by start time, not array position), but changing a start does.

## Revision control

The store keeps `{ project, revision, updatedAt }` per session.

- writes increment `revision`; reads never do;
- `write(session, expectedRevision, fn)` refuses when the session has moved on,
  returning both numbers;
- the file store writes to a temp file and renames, so a crash never leaves a
  half-document.

Two agents can therefore work blind in parallel: the loser of a race gets a 409
and can re-read, re-apply and retry.
