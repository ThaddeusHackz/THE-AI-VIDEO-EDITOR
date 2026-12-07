---
name: floorplan-walkthrough
description: "Turn a 2D floor plan into a narrated 3D walkthrough: plan parsing and scale normalisation, room graph construction, wall and opening extraction, camera path planning room by room, lighting per room type, narration timed to the path, and the render contract that hands the result back to the editor as a plate. Covers both the real-estate tour and the interior-visualisation variants."
metadata:
  internal: true
---

# Floor-plan → 3D walkthrough

Input: a floor plan (raster or vector). Output: a 3D layout built room by room,
with a camera path that a viewer can follow and narration timed to it. The work
splits into four contracts, and skipping any one produces a walkthrough that
looks like a fly-through of a diagram.

## 1. Contract one: the plan

```json
{
  "source": "plans/apartment-3b.png",
  "scale": { "pixelsPerMetre": 64, "confidence": 0.92, "reference": "3.2 m wall annotated" },
  "units": "metric",
  "status": "normalised"
}
```

Rules:

1. **Never proceed without scale.** A dimension string, a door width (0.8 m), or
   a known counter (0.6 m) will do. Without it every room is the wrong size and
   every camera move feels like a dollhouse.
2. **Rectify first.** Perspective in a photographed plan costs you hours of wall
   detection; warp it flat before extracting anything.
3. **Record confidence.** Low-confidence plans need a human check before the
   walkthrough is sold as accurate; an inaccurate tour of a property is a
   liability, not a creative choice.

## 2. Contract two: the room graph

Extract walls and openings, then build a graph — rooms are nodes, openings are
edges.

```json
{
  "rooms": [
    { "id": "living", "area": 24.5, "ceiling": 2.7, "light": "north", "type": "living" },
    { "id": "kitchen", "area": 9.2, "ceiling": 2.4, "light": "east", "type": "kitchen" }
  ],
  "openings": [
    { "from": "living", "to": "kitchen", "type": "door", "width": 0.9 },
    { "from": "living", "to": "hall", "type": "arch", "width": 1.6 }
  ]
}
```

Rules:

1. **Openings decide the path.** A walkthrough that passes through a wall is the
   fastest way to lose the viewer's trust.
2. **Ceiling height per room.** A flat ceiling across a whole flat is the tell
   that the model was extruded from a single number.
3. **Window orientation → light.** "North light" is a fact about the plan that
   drives every lighting decision downstream; capture it here, not in the
   lighting pass.

## 3. Contract three: the camera path

Plan the path on the graph, then generate geometry.

| Rule | Value |
| --- | --- |
| Eye height | 1.55–1.65 m (a person, not a drone) |
| Speed | 0.9–1.3 m/s; slow in small rooms, faster in corridors |
| Turn radius | ≥ 0.6 m; do not pivot on a point |
| Room dwell | 4–8 s per room, ≥ 2 s on the feature wall |
| Cut or continuous | Continuous for a tour; cut per room for a listing reel |
| Look-at | A focal point per room (window, fireplace, island), not the far wall |

```text
entry → hall (through) → living (dwell 6s) → kitchen (through, dwell 5s)
      → bedroom (door, dwell 5s) → window reveal (final)
```

A continuous path must never reverse direction without a cut — reversing the
camera reads as a mistake more reliably than any other motion error.

## 4. Contract four: light, narration, and the plate

**Lighting per room type:**

| Room | Key light | Fill | Note |
| --- | --- | --- | --- |
| Living | window (directional) | bounce from floor | warm, 3000–3500 K |
| Kitchen | under-cabinet + window | ambient | neutral, 4000 K |
| Bedroom | soft, low | minimal | never a hard shadow on the bed |
| Bathroom | overhead + mirror bounce | high | cool, 4500 K |

**Narration** is timed to the path, not to the plan:

```json
{ "cues": [
  { "at": 0.0, "text": "A three-bedroom flat, south-facing, twenty-four square metres of living space." },
  { "at": 6.4, "text": "The kitchen opens onto the living room through a full-height arch." }
] }
```

One sentence per room, spoken at the dwell. If a sentence runs longer than the
dwell, cut the sentence, not the camera.

**The plate handoff** — the walkthrough renders as a motion plate and lands in
the timeline as a clip:

```bash
node editor/src/cli.mjs call add_motion --session listing --json \
  '{"recipe":"floorplan-walkthrough","start":0,"duration":38,"seed":4,
    "params":{"plan":"plans/apt-3b.json","path":"tour-continuous","narrator":"voice-lena-v1"}}'
node editor/src/cli.mjs call get_render_plan --session listing --json \
  '{"plates":{"floorplan-walkthrough":"out/plates/walkthrough.mp4"}}'
```

## 5. Deliverable variants

| Variant | Ratio | Runtime | Use |
| --- | --- | --- | --- |
| Full tour | 16:9 | 45–90 s | listing page, YouTube |
| Vertical reel | 9:16 | 20–30 s | social |
| Room clip | 1:1 or 9:16 | 6–10 s | carousel, per-room posts |
| Still set | — | — | keyframes at the dwell points |

Author once, derive the rest. The path is the source; the crops are outputs.

## 6. QA

- **Wall check**: play the path at 4× and watch for any wall intersection.
- **Scale check**: a 0.8 m door next to a 1.6 m person.
- **Light check**: no room lit from the wrong side.
- **Audio check**: narration never describes a room the camera has left.
- **Accuracy check**: room count, count of bedrooms and stated areas match the
  plan. A walkthrough is a factual claim about a property.

## 7. Non-negotiables

1. **No scale, no tour.**
2. **Openings, not through-walls.**
3. **Eye height is human.** Drones are a different product.
4. **Narration follows the camera, never leads it.**
5. **Accuracy is a legal claim**, not an aesthetic one — verify room counts and
   areas before delivery.
