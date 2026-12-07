---
name: cinema-studio-4-camera-craft
description: "Cinema Studio 4.0 craft: tighter camera controls, storyboard Keyframes, and continuous-shot competition workflows. Covers the camera grammar that separates a film from a slideshow — lens and subject-scale bookkeeping, the ten DoP moves and when each earns its place, keyframe-first previsualisation, long-take choreography with a cut budget, and the numeric gates a camera plan must pass before a single frame is rendered."
metadata:
  internal: true
---

# Cinema Studio 4.0 — camera craft, keyframes, long takes

Cinema Studio 4.0 is an upgraded filmmaking environment: **tighter camera
controls**, **storyboard Keyframes**, and **contest workspaces** for long-form or
continuous-shot storytelling. In this repo its grammar lives in code —
`remotion/src/engine/cameraRig.tsx` (seeded projection + ten DoP presets) and
`remotion/src/engine/cinemaStudio4.tsx` (stage, portal vortex, plasma lightning,
Agamemnon rig) — and its presets are listed in `../cinema-studio-4-presets/SKILL.md`.

## 1. The four numbers every shot must carry

A camera move is not a vibe; it is four values and a reason.

| Value | Meaning | Why it matters |
| --- | --- | --- |
| **Lens** | focal length (mm, 35mm-equivalent) | Sets compression and how faces read |
| **Subject scale** | how much of the frame the subject fills | The continuity unit across a cut |
| **Camera path** | the move itself (dolly, orbit, crane, push) | The verb of the shot |
| **Horizon** | locked, dutched, or absent | Locked reads calm; a dutch reads wrongness |

A cut that keeps subject scale continuous and changes lens reads as a deliberate
lens change. A cut that changes both reads as a different film.

## 2. The ten moves, and what each buys

| Preset | Move | Earns its place when |
| --- | --- | --- |
| `slow-push` | dolly in, 2–6% per second | attention should narrow |
| `dolly-zoom` | push + focal-length compensation | the world shifts, the subject does not |
| `orbit-360` | constant-radius orbit | the subject should be examined, not entered |
| `bullet-time` | near-frozen time, moving camera | a single instant deserves a paragraph |
| `crash-zoom` | fast push, hard stop | a detail is the punchline |
| `whip-pan` | fast lateral blur | a hard seam between two subjects |
| `crane-up` | vertical rise | a conclusion rises above the evidence |
| `handheld-drift` | seeded low-amplitude noise | documentary pressure, never decoration |
| `robot-arm` | programmed multi-axis sweep | product choreography |
| `locked-off` | static | the frame must not compete with the performance |

Rules:

1. **One move per shot.** Two moves in one shot need a motivation at the
   inflection, and a motivation costs a beat.
2. **A locked-off shot is not a failure.** A film of constant movement has no
   climax; stillness is what makes the last push land.
3. **Whip-pan is a seam, not a shot.** Use it at a boundary, with the incoming
   side already in motion.

## 3. Keyframes before movement

Storyboard **Keyframes** generate one still per beat — each still *is* a camera
decision, not an illustration. Author the sheet before any motion:

```text
beat → framing → lens → light → subject scale
```

Gate, checked on the contact sheet:

- no two adjacent beats share the same shot size;
- subject scale never jumps more than one step between cuts (macro → medium is a
  jump; medium → medium-close is a step);
- the light direction is consistent within a scene unless a cut motivates a
  change;
- at least one beat is quieter than its neighbour — the film needs a floor.

Cheap to fix here. Expensive to fix after 4K generation.

## 4. Long takes and the cut budget

Continuous-shot storytelling is a constraint, so budget it:

| Format | Cut budget | Notes |
| --- | --- | --- |
| 15 s promo | 3–5 cuts | one hero move, two seams |
| 30 s film | 5–9 cuts | a long take can eat half the runtime |
| 60–90 s | 10–18 cuts | long take as act one, cut act two |
| Microdrama episode | 20+ cuts | paced for retention, not for cinema |

A long take needs a **reason to keep moving** (a reveal, a follow, a
transformation) and an **exit that matches the next entry** — the seam law still
applies, it just moves inside the shot.

For 3D, the camera path is a spline: author waypoints in a seeded table, not
per-frame hand values, so the move is retimable and reproducible:

```tsx
const waypoints = [
  { t: 0.0, pos: [0, 1.6, 6.0], target: [0, 1.2, 0] },
  { t: 0.5, pos: [1.8, 2.2, 3.2], target: [0, 1.1, 0] },
  { t: 1.0, pos: [0, 1.4, 1.4], target: [0, 1.2, 0.4] },
];
```

## 5. Competition / contest workspaces

A contest workspace is a long-form or continuous-shot deliverable with a fixed
brief, a runtime cap and a submission deadline. Treat it as a pipeline with a
hard gate, not a mood:

1. Lock runtime and ratio from the brief (§1 of
   `../supercomputer-workspace/SKILL.md`).
2. Storyboard keyframes, review, freeze.
3. Render a **previz** at 480p from the same camera code — the same move, cheap.
4. Fix the previz until the camera plan is right, then render once at delivery
   resolution.
5. Keep `qa.json` from the critic in the submission folder; it is the only proof
   the film was reviewed.

## 6. Numbers, not adjectives

Before a camera plan is accepted, it should be checkable:

- subject scale change per cut ≤ 1 step;
- no shot longer than 8 s without internal motion;
- no two consecutive moves on the same axis;
- at least one static beat per 20 s;
- horizon locked in ≥80% of shots unless the brief says otherwise.

These live in `../motion-quality-gates/SKILL.md` with pass/fail thresholds. A
plan that fails them is not "a bit long"; it is unshipped.

## 7. Wiring into the editor

Camera decisions belong in the timeline as motion clips, so the cut and the
camera plan are one document:

```json
{ "name": "add_motion", "arguments": {
    "session": "halo",
    "recipe": "dolly-zoom",
    "start": 4.5,
    "duration": 4.5,
    "seed": 12,
    "params": { "lens": 85, "subjectScale": 0.42, "horizon": "locked" }
  } }
```

Render the plate with Remotion (`Cinema Studio 4.0` presets), then register it
in `get_render_plan` under `plates`. The editor keeps the intent; the engine
keeps the pixels.

## 8. Non-negotiables

1. **Seeded camera paths only.** A hand-tuned spline that cannot be re-derived is
   a shot you cannot fix later.
2. **Previz before 4K.** Always.
3. **One move per shot.**
4. **A film needs a floor** — at least one still beat.
5. **The seam law does not pause for long takes.**
