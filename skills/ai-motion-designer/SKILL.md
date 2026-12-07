---
name: ai-motion-designer
description: "Turn a prompt or a timeline into native motion-graphics layers: After Effects layer-and-keyframe plans, a Premiere Pro round-trip, and the same motion authored natively in HyperFrames (GSAP) or Remotion (frame-pure React). Covers prompt-to-keyframe decomposition, rig selection, easing and seam law, export contracts, and how to hand an agent's motion recipe to a human editor without baking it to pixels."
metadata:
  internal: true
---

# AI motion designer

The job: take a sentence ("make the logo snap in, ripple, and hand off to the
product shot") and produce **native keyframes in a real NLE or a deterministic
composition** — not a generated video clip. Native layers keep the motion
editable, retargetable to another aspect ratio, and reviewable line by line.

## 1. Pick the target before you author

| Target | Author as | Deterministic | Best for |
| --- | --- | --- | --- |
| **Remotion** | React, every value a pure function of `useCurrentFrame()` | Yes | Renders in CI, per-frame QA, 3D via `@remotion/three` |
| **HyperFrames** | HTML/CSS/GSAP on a paused timeline in `window.__timelines["main"]` | Yes | Designer-friendly, shader work, fast iteration |
| **After Effects** | Native shape/text layers + keyframes (via the AI Motion Designer bridge) | Editable, not bit-exact | A human will finish the comp |
| **Premiere Pro** | Sequence with adjustment layers and effect keyframes | Editable | A human will finish the cut, not the graphics |

If the answer to "will a human retime this?" is yes, author in AE or Premiere.
If the answer is "will this render 200 times a week", author in Remotion or
HyperFrames. Do not generate an MP4 and call it motion design; that is a
screenshot of motion design.

## 2. Prompt → keyframe decomposition

A prompt is not a spec. Decompose it into five slots before writing code:

```text
subject      what moves            logo, cursor, lower third, camera
property     what changes          x, scale, rotation, opacity, blur, focal length
curve        how it changes        engine, easing family, overshoot or none
time         when                  start frame, duration, stagger
cause        why it moves          a click, a cut, a beat, a reveal
```

If `cause` is missing, the motion is arbitrary and will read as decoration. In
this house, arbitrary motion is a defect: see `../motion-doctrine/SKILL.md`.

| Intent word | Property | Curve | Typical duration |
| --- | --- | --- | --- |
| "snap" | scale 0.9 → 1.0, opacity 0 → 1 | `power4.out` | 6–10 frames |
| "ripple" | scale 1 → 1.06 → 1, opacity pulse | `sine.inOut` | 18–30 frames |
| "hand off" | x translate + matched exit velocity | `power4.in` → `power4.out` | 12 frames each side |
| "settle" | 1–2% drift, no full stop | `sine.out` | 40+ frames |
| "whip" | translate + directional blur | `expo.in` | 8 frames |
| "breathe" | — | — | **Do not.** See the idle-motion ban |

## 3. Remotion authoring rules

```tsx
const frame = useCurrentFrame();
const { fps } = useVideoConfig();
const enter = interpolate(frame, [0, 10], [0, 1], {
  easing: Easing.out(Easing.poly(4)),
  extrapolateRight: "clamp",
});
const scale = 0.9 + 0.1 * enter;
```

- Every visual property is a pure function of `frame`. No CSS transitions, no
  `@keyframes`, no `requestAnimationFrame`.
- Randomness comes from a seeded PRNG (`mulberry32(seed)` in
  `remotion/src/engine/cameraRig.tsx`), never `Math.random()`.
- No `Date.now()` anywhere in render code.
- Camera work uses the DoP presets in `../higgsfield-camera-dop/SKILL.md` rather
  than hand-rolled transforms, so two shots in the same film share a grammar.

## 4. HyperFrames authoring rules

```html
<script>
  const state = { x: -240, opacity: 0 };
  const tl = gsap.timeline({ paused: true });
  tl.to(state, { x: 0, opacity: 1, duration: 0.4, ease: "power4.out" }, 0);
  tl.to(state, { x: 24, duration: 0.12, ease: "power4.in" }, 1.6);
  window.__timelines["main"] = tl;
</script>
```

- One paused timeline named `main`; the renderer drives `tl.time()`.
- WebGL/Three draws inside the timeline's `onUpdate`, not in a separate rAF loop.
- Opaque background on `#root` so a cross-scene transition never flashes white.
- Vendor libraries from `toolkit/vendor/`, fonts from `toolkit/fonts/` — zero
  network at render time.

## 5. After Effects layer plan (the export contract)

When the target is AE, emit a plan document — not an `.aep` — that a bridge or a
human can execute:

```json
{
  "comp": { "width": 1920, "height": 1080, "fps": 30, "durationFrames": 90 },
  "layers": [
    { "name": "logo", "type": "shape", "startFrame": 0,
      "keyframes": [
        { "frame": 0,  "transform": { "scale": [90, 90], "opacity": 0 }, "ease": "power4.out" },
        { "frame": 10, "transform": { "scale": [100, 100], "opacity": 100 } }
      ] },
    { "name": "grain", "type": "adjustment", "effect": "noise", "amount": 4 }
  ],
  "audio": [{ "file": "voice.wav", "startFrame": 0 }]
}
```

Rules for the plan:

1. **Frames, not seconds.** AE work is frame-addressed; seconds invite rounding
   drift between two editors.
2. **Transform values in the comp's own units** (percent for scale, 0–100 for
   opacity).
3. **Easing by name from the standard set** (`power4.out`, `sine.inOut`,
   `expo.in`), so the bridge maps to a curve rather than a guess.
4. **No expressions** unless the plan says so explicitly; expressions do not
   survive a round trip.
5. **One adjustment layer for grade/grain**, so a human can disable it in one
   click.

## 6. Premiere round-trip

The editor's project JSON maps to a Premiere sequence as:

| Editor | Premiere |
| --- | --- |
| `V1`..`Vn` video tracks | Video tracks, bottom-up |
| `OV1` overlay | Top video track with adjustment layers |
| `A1` program audio | A1 audio track |
| `clip.in` / `clip.out` | Source in/out points |
| `clip.start` | Sequence position |
| `clip.transition` | Transition at the cut point, duration carried |
| `captions.cues` | Caption track (SRT handoff) |
| `grade` | Lumetri look, or a `.cube` if `lut` is set |

Export the interchange as JSON from this editor and let the plugin build the
sequence. Do not transcribe an edit by hand into a GUI: that is where cut
durations acquire a frame of error per seam.

## 7. QA the motion, don't admire it

Before delivery, run the numeric gates in
`../motion-quality-gates/SKILL.md` and, at minimum:

- **Seam law** — exit and entry share axis and direction (`../cut-the-curve/SKILL.md`).
- **Stillness before climax** — the biggest moment is preceded by the calmest
  beat; constant motion means nothing moves.
- **No idle wobble** — every moving element has a `cause`.
- **Type legibility** — render the worst frame (busiest background) at 1:1 and
  read it.
- **Retarget** — render 9:16 and 1:1 versions from the same source; if the motion
  only works in 16:9, the design is not finished.

## 8. Handing over

```json
{ "name": "add_motion", "arguments": {
    "session": "promo",
    "recipe": "lower-third",
    "start": 4.2,
    "duration": 2.4,
    "seed": 7,
    "params": { "text": "Ama Boateng", "role": "Director" }
  } }
```

Then render the plate with the owning engine and register it:

```bash
node editor/src/cli.mjs call get_render_plan --session promo \
  --json '{"plates":{"lower-third":"out/plates/lower-third.mp4"}}'
```

The editor records *what* motion belongs where; the engine owns *how* it looks.
Keeping those separate is what lets a designer change the ease without an agent
re-cutting the film.
