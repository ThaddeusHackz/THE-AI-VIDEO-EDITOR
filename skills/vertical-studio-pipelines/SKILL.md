---
name: vertical-studio-pipelines
description: "Vertical-specific production pipelines: Short Drama Studio for serialised microdrama, Marketing Studio for turning one product URL into UGC-style reviews and up to 20 ad variants, and AI Influencer 2.0 for consistent virtual personas. Covers episode shape and cliffhanger cadence, variant matrices with a single controlled variable, hook timing for paid social, persona continuity, and the batch-render discipline that keeps twenty variants from costing twenty times one."
metadata:
  internal: true
---

# Vertical pipelines: microdrama, marketing variants, personas

Three pipelines that look different and share one engine: a fixed shape, a
controlled variable, and a batch that is cheaper than the sum of its parts.

## 1. Short Drama Studio — serialised microdrama

Microdrama is a retention format. The audience leaves in the first six seconds
if nothing is at stake, and at the end of every episode if nothing is unresolved.

### Episode shape (60–120 s)

```text
0.0-3.0    Cold hook — a line or image that raises a question
3.0-8.0    Context — who, where, what is threatened (no more than 5 s)
8.0-45.0   Escalation — two beats of pressure, one reversal
45.0-75.0  Turn — the pressure changes direction
75.0-end   Cliffhanger — the question changes shape, hard cut
```

Rules:

1. **Open mid-action.** No establishing shot, no logo, no music-only intro.
2. **A reversal every 25–35 s.** Flat stretches are where retention dies.
3. **Vertical-native framing.** 9:16 at 1080×1920, faces in the upper third,
   subtitles inside the safe area (`set_captions` → `safeArea`).
4. **Burn captions in.** Most of the audience watches muted.
5. **The cliffhanger is a cut, not a fade.** A fade says "finished".

### Series continuity

| Artefact | Locked per series | Varies per episode |
| --- | --- | --- |
| Cast sheet | face, hair, wardrobe, voice id | wardrobe only if the story changes it |
| Locations | plan, light direction, furniture | time of day, weather |
| Look | LUT, grain, lens family | shot choice |
| Score | motif | arrangement |

Keep the cast sheet and look in one file; a series that changes its grade between
episodes reads as a different show and the binge stops.

## 2. Marketing Studio — one URL to twenty variants

Marketing Studio turns a single product URL into UGC-style reviews and up to
twenty ad variants. Twenty variants is a testing matrix, not twenty ideas.

### The variant matrix — change one axis at a time

| Axis | Levels | Why |
| --- | --- | --- |
| Hook | 4 scripts | The hook is 80% of the outcome |
| Format | UGC review, unboxing, before/after, demo | Matches the buying moment |
| Length | 15 s, 30 s | Placement decides length |
| Creator | 2 personas | Same offer, different trust signal |

4 hooks × 2 formats × 2 lengths = 16; add a second persona for the remainder and
you are at 20. **One axis changes per variant.** If you change hook and format
together and a variant wins, you cannot tell the client why.

### The build

```bash
# One project per variant, from one template project
for hook in h1 h2 h3 h4; do
  node editor/src/cli.mjs new --session "ad-$hook" --ratio 9:16 --fps 30 --title "Halo $hook"
done
```

Then per variant: the same product footage, a different opening 3 seconds, the
same caption style, the same grade. Batch the render:

```bash
for hook in h1 h2 h3 h4; do node editor/src/cli.mjs plan --session "ad-$hook" --out "out/$hook.mp4"; done
```

Read every plan before rendering any of them. Twenty renders that all share the
same missing plate is twenty wasted renders.

### Paid-social specifics

1. **Hook in the first 1.5 s.** Frame one carries the claim; sound is optional.
2. **First frame readable at 1:1 scale** — it will be seen as a thumbnail.
3. **Captions inside the platform UI safe area** (top ~12%, bottom ~18% are
   covered by chrome).
4. **One call to action**, repeated once, late.
5. **Never vary price and offer between variants** — that is not a creative test.

## 3. AI Influencer 2.0 — consistent personas

A persona is built from a menu (age, build, ethnicity, hair) or from a real
photo, then held consistent without complex prompts.

```json
{
  "id": "persona_lina",
  "age": 29,
  "build": "slim, 168 cm",
  "hair": "shoulder-length, dark brown, soft wave",
  "wardrobe": ["cream knit", "denim jacket"],
  "referenceImages": ["refs/lina/front.png", "refs/lina/smile.png"],
  "voiceId": "voice-lina-v2",
  "locales": ["en-GH", "en-GB"],
  "disclosure": "AI-generated presenter; disclosed in caption and description",
  "avoid": ["logos", "sunglasses", "heavy makeup"]
}
```

Rules:

1. **Two references, front and expression.** A smile reference stops the persona
   from looking like a different person in every happy frame.
2. **A voice id per persona**, not per line. Per-line synthesis is how a persona
   acquires six accents in one video.
3. **Disclosure is part of the artefact**, not an afterthought. If the platform
   or the audience is told, the caption and the description must say it.
4. **A real person's photo needs a release.** A generated persona still must not
   imitate a real identifiable person.
5. **Menu first, prompt second.** The menu exists because prompt-only consistency
   fails at the third video; use it.

## 4. What all three share

| Requirement | Implementation |
| --- | --- |
| Fixed shape | A template project per format; variants clone it |
| One controlled variable | A variant matrix with one axis per test |
| Continuity | Cast/location/look files, versioned |
| Batch discipline | Plan all, read all warnings, then render |
| Retarget | Author once at 9:16, derive 1:1 and 16:9 from the same document |
| Cost control | Reuse generated shots by model + seed + references |

## 5. QA before publishing

- **Hook check**: pause at 1.5 s. Does a stranger know what is being sold?
- **Mute check**: watch with no audio. Are the captions doing the work?
- **Safe-area check**: overlay the platform's UI template; nothing important
  under it.
- **Variant check**: diff two variants. Exactly one axis should differ.
- **Disclosure check**: present, legible, and in the caption (not only in a
  frame).
- **Continuity check**: persona and set match the last published piece.

## 6. Non-negotiables

1. **No unresolved cliffhanger, no episode.** The next-episode reason is the
   product.
2. **One axis per variant.** Otherwise the test teaches nothing.
3. **One persona, one voice, one disclosure.**
4. **Rights first.** Product footage must be owned or licensed; a real
   likeness needs a release.
5. **Batch planning before batch rendering.**
