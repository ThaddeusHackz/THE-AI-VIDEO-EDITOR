---
name: supercomputer-workspace
description: "Run a multi-step creative production from one conversation: character creation, scriptwriting, storyboard keyframes, shot generation, edit and delivery, with a typed artefact between every stage. Covers the orchestration contract, stage gates, model routing per stage (GLM-5.4, Claude Sonnet/Opus 5.5, GPT-6.2 Astra, Gemini 4 Neon), continuity locks for characters and locations, and how to resume a run after a failure without redoing paid work."
metadata:
  internal: true
---

# Supercomputer: one conversation, many steps

An agentic workspace that orchestrates a creative pipeline — character, script,
storyboard, shots, edit, delivery — through a single conversational interface.
The interface is a convenience. The **artefacts** are the product: every stage
emits a typed document that the next stage reads, and that a human can inspect,
diff and correct.

If a pipeline stage exists only as "the agent remembered it", the pipeline does
not exist. It cannot be resumed, audited, re-run cheaper, or handed to a second
agent.

## 1. The stage contract

```text
brief.json → characters.json → script.json → beats.json → keyframes.json
          → shots.json → timeline (editor project) → render plan → qa.json
```

| Stage | Artefact | Owner | Gate to pass |
| --- | --- | --- | --- |
| Brief | `brief.json` | human + agent | runtime, ratio, audience, licence, must-say lines |
| Characters | `characters.json` | agent | every character has a locked reference and a voice id |
| Script | `script.json` | agent | every line has a speaker, beat, and on-screen duration estimate |
| Beats | `beats.json` | agent | total beat duration within ±5% of brief runtime |
| Keyframes | `keyframes.json` | agent | one camera decision per beat, no two beats share a shot size |
| Shots | `shots.json` | agent | each shot names its model, seed, references and cost |
| Edit | editor project | agent | passes `inspect` validation, revision recorded |
| Render | plan + MP4 | operator | plan warnings resolved or justified |
| QA | `qa.json` | critic | ≥3 named flaws, or the round failed |

Each stage is a file with a schema, and each file carries `producedBy`,
`model`, `seed` and `cost` so a resumption knows what it can reuse.

## 2. Stage 1 — brief

```json
{
  "title": "Launch film — Halo lamp",
  "runtimeSeconds": 30,
  "ratio": "16:9",
  "secondaryRatios": ["9:16", "1:1"],
  "audience": "design-led buyers, 25-45",
  "tone": ["quiet", "material", "confident"],
  "mustSay": ["Halo", "warms in four seconds"],
  "licence": "owned + licensed stock; no generated likeness"
}
```

The brief is the only place a runtime is decided. Everything downstream is
scheduled against it, and a script that lands 20% over is a gate failure, not a
surprise at render time.

## 3. Stage 2 — characters with continuity locks

Consistency is a data problem before it is a model problem.

```json
{
  "id": "char_ama",
  "name": "Ama",
  "age": 34,
  "build": "athletic",
  "hair": "short coiled, natural black",
  "wardrobe": ["olive overshirt", "charcoal tee"],
  "referenceImages": ["refs/ama/front.png", "refs/ama/profile.png"],
  "voiceId": "voice-ama-v3",
  "locks": ["face", "hair", "wardrobe"],
  "avoid": ["sunglasses", "hat", "red clothing"]
}
```

Rules that keep a cast from drifting:

1. **Two reference images minimum**, front and three-quarter. A single reference
   is a suggestion; two are a constraint.
2. **An explicit `avoid` list.** Models drift toward what they are not told to
   avoid far more than toward what they are.
3. **One voice id per character**, reused in every line. Re-synthesising with a
   new take for each line is how a cast acquires six accents.
4. **Lock only what must not change.** Locking everything makes every shot
   expensive and stiff; lock face, hair and wardrobe, and let framing move.

AI Influencer 2.0-style menu building (age, build, ethnicity, hair, or a real
photo) is the fast path to a first draft of this document; the document is what
the pipeline actually uses.

## 4. Stage 3 — script, then beats

The script is dialogue and intent. Beats are time. Keep them separate.

```json
{ "beats": [
  { "id": "b1", "start": 0.0, "end": 4.5, "intent": "cold open on the lamp, unlit",
    "shotSize": "macro", "camera": "slow push", "audio": "room tone only" },
  { "id": "b2", "start": 4.5, "end": 9.0, "intent": "warmth arrives",
    "shotSize": "medium", "camera": "dolly-zoom 0.4", "audio": "score enters, low" }
] }
```

Gate: sum of beat durations within ±5% of `runtimeSeconds`, and the transition
between consecutive beats must obey the seam law (axis and direction match) —
see `../motion-doctrine/SKILL.md`. If beat 2 exits left and beat 3 enters from
below, the cut is a mirror, and a mirror reads as a mistake.

## 5. Stage 4 — keyframes before motion

Storyboard **Keyframes** turn a beat sheet into camera decisions, one frame per
beat, generated as stills (FLUX 3.1 with area tools, or Seedream 5.5 for
typography-heavy frames). Review the keyframes as a contact sheet:

```bash
ffmpeg -y -i keyframes/%03d.png -vf "scale=480:-1,tile=4x3" keyframes/sheet.png
```

You are looking for: does the film change shot size? Does the light arc match the
emotional arc? Are two adjacent beats the same framing (a tell that the story is
treading water)? Fix it here for the price of a still, not a shot.

## 6. Stage 5 — shots, with cost recorded

```json
{ "shot": "s2", "beat": "b2", "model": "kling-4-0", "seconds": 4.5,
  "seed": 88123, "references": ["keyframes/002.png"], "audio": "native",
  "cost": { "unit": "generation", "amount": 1 } }
```

- One model per shot class; do not mix four generators inside one scene.
- Record the seed. An unrecorded seed means the shot cannot be regenerated, only
  re-bought.
- Where a 30-second continuous shot is available, use it for a single take; a
  minute still needs a cut.

## 7. Stage 6 — the edit, through the editor

```bash
node editor/src/cli.mjs new --session halo --ratio 16:9 --fps 30 --title "Halo launch" --licence "owned + licensed"
node editor/src/cli.mjs call add_clip --session halo --json '{"track":"V1","source":"shots/s1.mp4","out":4.5}'
node editor/src/cli.mjs call add_motion --session halo --json '{"recipe":"lower-third","start":11,"duration":2.4}'
node editor/src/cli.mjs call attach_model --session halo --json '{"slot":"reasoning","model":"gemini-4-neon","role":"beat planning"}'
node editor/src/cli.mjs plan --session halo --out out/halo.mp4
```

The editor is the single source of truth for the cut. Shots are inputs; the
timeline is the film. Any change to timing goes through an operation, so it is
recorded, reversible and reviewable.

## 8. Stage 7 — critic, then delivery

Separate the critic from the writer. The critic sees only the output.

```json
{ "round": 3, "score": 7,
  "flaws": [
    "b2→b3 cut mirrors: exit left, enter up",
    "lower third overlaps the product face at 11.4s",
    "score peaks at 22s, three seconds before the visual climax"
  ],
  "verdict": "ship after seam fix and a 3s score shift" }
```

A 10/10 with no flaws is a failed round: it means the critic was not looking.
Require **at least three named flaws** per round until the score is honest, then
require the fixes to be visible in the next render.

## 9. Resuming without redoing paid work

Every artefact carries what produced it. On resume:

1. Read each stage file. Any stage whose inputs are unchanged is **reused**.
2. Only the stage that failed, and the stages downstream of it, re-run.
3. Generation calls are the expensive ones; check `shots.json` for an existing
   shot with the same model, seed and references before generating another.

That single rule is the difference between a $6 revision and a $60 one.

## 10. Model routing per stage

| Stage | Slot | Default | Why |
| --- | --- | --- | --- |
| Brief parsing | `everyday` | Gemini 4 Hydrogen | Cheap, structured output, free tier |
| Character sheet | `reasoning` | Gemini 4 Carbon | Consistency reasoning over references |
| Script | `reasoning` | Gemini 4 Neon / Opus 5.5 | Tone and subtext |
| Beats | `balanced` | Gemini 4 Neon | Structured, numeric, cheap enough to iterate |
| Keyframes | `image` | FLUX 3.1 | Area tools + multi-reference consistency |
| Shots | `video_generation` | Kling 4.0 / Seedance 2.5 | Long shots, native audio |
| Voice | `voice` | Eleven v4 | Consistent timbre per character |
| Critic | `footage_review` | Gemini 4 Argon | The only slot that can watch the cut |

Record every one of them on the timeline with `attach_model`. A film that cannot
name its stack cannot be reproduced.

## 11. Non-negotiables

1. **No stage without an artefact.** A chat message is not a deliverable.
2. **No unrecorded seed.** A shot you cannot regenerate is a shot you can only
   buy again.
3. **No mirrored seams.** The house gate catches them; fix them before render.
4. **No silent cost.** Every generation call writes its cost into the artefact.
5. **No restricted models** (`Mythos 5.2`, `GPT-6 Cyber`) in a public pipeline.
6. **Consent and licence first.** Reference edits need owned or licensed
   footage; a real person's likeness needs a release.
