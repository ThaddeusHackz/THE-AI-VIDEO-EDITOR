# Job 2 — motion graphics, and why the best tool is a text model

Scan date 2026-11-28.

## 1. The finding

Every viral "AI made this video" clip from November 2026 was **code**, not generation. When Claude Fable 5.2 launched on 9 November, creators posted launch films, explainers, product ads and 3D scenes within a day; one tracked collection logged **173 works, median 30 s, maximum 10 m 15 s** [D/E]. Not one frame was drawn by the model. The model wrote HTML, Three.js, Remotion or HyperFrames projects, and a headless browser plus a recorder turned them into MP4.

Anthropic's own description is deliberately narrow: Fable 5.2 "creates simulations, animations, and educational videos with sound in code." Text and images in, text out. **The renderer is you.**

That is an advantage, not a limitation:

| Property | Generated clip | Code-rendered motion graphic |
|---|---|---|
| Re-render cost | full price again | **$0** |
| Text legibility | mangled | exact |
| Brand tokens | approximated | enforced from `pro-editor-kit/tokens/` |
| Revision | new generation, new randomness | edit one line, same output |
| Determinism | none | frame-exact, seam-gated |
| Duration | ≤30 s per pass | any length |

## 2. Who writes the code

| Model | Best for | Watch out |
|---|---|---|
| **Claude Fable 5.2** | Hero pieces, long multi-act builds, the November wave's default | ~$26.54 per index task, ~230 s to first token; 2× Opus 5.5 per token |
| **Claude Opus 5.5** | Ordinary production work, shader and camera math, cheaper at equal quality on most tasks | $4/$20 |
| **GPT-6.2 Astra** | Frontend-heavy compositions, real UI surfaces, 3D scenes | $8/$40, 272K input cliff |
| **GPT-6.2 Sol** | 50-turn iteration, mechanical scene edits, NLE driving | 60.5% OSWorld 2.0 at xhigh — use it to *drive* Resolve, not to art-direct |
| **Gemini 4 Carbon / Neon** | The critic that can also watch the rendered file | Text out only; no pixels |

Specs and effort ladders live in `skills/opus-5-5-sol-6-1-director/` and `docs/forensics/2026-11-28-november-addendum.md`.

## 3. The two engines in this repo

### HyperFrames (HTML + CSS + GSAP + Three.js)

- Render path: headless Chrome → frames → FFmpeg. Deterministic because the timeline is paused and driven by frame number.
- House invariants: `window.__timelines["main"]`, no CSS transitions, no `Date.now()`, opaque `#root` so seams never flash white, `hyperframes lint` clean.
- Strengths: type, layout, kinetic copy, real DOM for UI mock-ups, shaders via WebGL, tiny re-render cost.
- Install: `claude plugin marketplace add heygen-com/hyperframes` then `claude plugin install hyperframes@hyperframes`, or `npx skills add heygen-com/hyperframes`.

### Remotion (React + TypeScript)

- Same determinism rule, expressed as pure functions of `useCurrentFrame()`.
- Strengths: component reuse, `@remotion/three`, the 237-primitive motion library in this repo, Lambda for parallel renders.
- Watch the current API: `<Video>` from `@remotion/media`, `trimBefore`, `trimAfter` deprecated, `createEffect()` for Canvas2D/WebGL2/WebGPU passes.

Both engines consume the same **motion tokens** and the same **seam ledger**, which is why a scene can move between them without re-timing.

## 4. Editable-output lanes outside the code path

| Tool | Output | When |
|---|---|---|
| **Higgsfield AI Motion Designer** | Editable **After Effects** layers | A human motion designer will finish the piece |
| **Higgsfield 3D Jutsu** | Editable 3D scene: objects, layout, lighting, cameras, animation → video | Previz that must be revised per object, not re-generated |
| **Blender via MCP** | `.blend` scene + render | Geometry, volumetrics, physics, camera moves that must be re-editable |
| **Higgsfield Cinema Studio 4.0** | 30 s take with camera and lighting set before generation | A photographic shot where you want lens and light control |
| **Lottie / SVG** | Vector animation | Icons, logos, product diagrams |

Rule: **if the client will ask for a change to the words, the words must live in code.** If they will ask for a change to the physics, the physics must live in a scene file.

## 5. Build order that produces a good motion graphic

```text
1  Scene plan          one line per beat: motion verb, camera value, exit direction
2  Motion tokens       pull durations and easings from pro-editor-kit/tokens/
3  Type layer          headline, kicker, callouts — all in DOM, never generated
4  Plate layer         generated or photographed background, type-safe headroom
5  Motion              one persistent object morphing between ideas, not slides
6  Seam gate           every cut matches axis + direction; run seam-gate.mjs
7  Sound               SFX on cuts, music bed at −20 dB, mix to −16 LUFS
8  QA                  lint, seam stamp, frame check, transcript diff
```

Step 1 is the one that separates a motion graphic from a slideshow. Every line needs a **verb** ("morphs", "pushes", "tracks", "orbits"), a **camera value**, and an **exit direction**. If a line says "shows", it is not a shot.

## 6. Prompt shapes

**Hero build (Fable 5.2 in Claude Code):**
> Build a 45-second launch film as a HyperFrames project in `build/film/`. Read `skills/motion-doctrine/SKILL.md` and `pro-editor-kit/tokens/motion-tokens.json` first. Every beat needs a motion verb and a camera value. Type lives in the DOM; plates go in `assets/plates/` with the left third clear. Register one paused GSAP timeline at `window.__timelines["main"]`. Run `hyperframes lint` and fix every error before you tell me it's done.

**Multi-scene Remotion build (GPT-6.2 Astra):**
> Build six scenes as React components under `remotion/src/scenes/`, each a pure function of `useCurrentFrame()`. Reuse the primitives in `remotion/src/components/`. Keep the working prefix under 200K tokens. After building, render stills at every scene midpoint and check them yourself; list any frame where type collides with the subject before I review.

**Revision (Sol, cheap loop):**
> Only change the exit direction of scene 4 to match scene 5's entry, and re-run the seam gate. Touch nothing else. Show me the diff of the patch, not the file.

## 7. Failure modes seen in the wild

| Symptom | Cause | Fix |
|---|---|---|
| Slideshow feel | Scenes disconnected, each with its own hero | One object that morphs across the whole film |
| White flash at cuts | Transparent stage | Opaque `#root` / `<AbsoluteFill>` background (`skills/seam-craft/`) |
| Type drifts at the seam | Different type layer per scene | One persistent type layer, content swapped by keyframes |
| Motion feels weightless | Linear easing everywhere | House easings from the token file; springs for anything with mass |
| Render differs from preview | `Date.now()`, CSS transitions, network fetch at render | Ban all three; assert in CI |
