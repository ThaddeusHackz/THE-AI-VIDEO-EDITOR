# Job 1 — generating an original scene from text or an image

Scan date 2026-11-28. Prices are list, in USD, for 720p unless stated. Every duration is the **vendor's own ceiling**, not a demo length.

## 1. The field

| Model | Maker | Max clip | Native audio | Image→video | References | $/s at 720p | Tier |
|---|---|---|---|---|---|---|---|
| **Seedance 2.5** | ByteDance | **30 s** | yes | yes | up to 30 images; multi-round extension | ~$0.23–0.36 | A/D |
| **Seedance 2.5 Flash** | ByteDance | 30 s | yes | yes | as above, 4K by upscale | ~$0.24 | D |
| **Seedance 2.0 / 2.0 Fast / 2.0 Mini** | ByteDance | 15 s | yes | yes, first/last frame | reference-heavy | ~$0.15 / $0.12 / $0.076 | D |
| **Kling 4.0** | Kuaishou | **30 s**, multi-shot | yes, stereo | yes, start + end frame | ≤10 keyframes, ≤15 assets | **~$0.157** | A/D |
| **Kling 4.0 Flash** | Kuaishou | 20 s | yes | yes | fewer | ~$0.094 | D |
| **Kling 3.0 / 3.0 Omni** | Kuaishou | 15 s | optional | yes | start/end frame, element refs | ~$0.094 silent · $0.14 with audio | D |
| **Gemini Omni 1.2 Flash** | Google | 15 s (3–15, 1-second steps) | **yes, lip-synced dialogue** | yes | ≤10 images, ~3 s motion refs | **~$0.07** | A |
| **Veo 3.1 / Fast / Lite** | Google | 8 s, extendable | yes | yes | ≤3 reference images | $0.40 / $0.15 / — | A/D |
| **Wan 3.0** | Alibaba | 30 s | yes | yes | image/video/audio refs | below Kling, exact varies | D |
| **MiniMax H3** | MiniMax | ~15 s | yes | yes | reference consistency | varies | D |
| **Runway Gen-4.5** | Runway | 10 s | **no** | yes | Gen-4 image refs | 12 credits/s | A/D |
| **FLUX 3 Video / Max** | Black Forest Labs | 5–20 s | yes, default on, can be off | yes, start + optional end frame | — | varies | D |
| **LTX-2.5** | Lightricks | short-form | yes | yes | — | varies | D |
| **HappyHorse 1.1** | Alibaba | image→video tier | yes | yes | — | low | D |
| **Grok Imagine Video 1.5 / 1.5 Lite** | xAI | short-form | yes | yes | ≤7 image refs, native 1080p | low per second | B/D |
| **Adobe Firefly Video Model** | Adobe | **5 s**, ≤1080p | yes | yes | partner models add longer | plan-based | A/D |
| **Higgsfield Cinema Studio 4.0** | Higgsfield (aggregator) | 30 s | yes, in the same pass | yes, or extend an upload | ≤50 | **$0.2057–$0.4623** | A |
| **Higgsfield Ads Studio** | Higgsfield | image ads | — | — | brand profile | $0.084/image at 2K | A |
| **Genie 4** | Google DeepMind | **120 s sessions**, not deliverable | native, 48 kHz stereo | one 16:9 seed image | — | ~$0.10/s | A/B |

**Dead lanes.** Sora 2 was removed from the OpenAI API on **2026-09-24** and is out of the Higgsfield MCP roster. Do not plan around it.

## 2. What the numbers mean in practice

- **30 s is the hard ceiling** across Kling 4.0, Seedance 2.5 and Wan 3.0. Everything else is 15 s or less. A one-minute continuous shot therefore requires either extension chains or a code-rendered camera move.
- **Native audio is now normal**, which changes the edit: a generated plate arrives with sound you did not design. Either mute it and design your own (the house default in `pro-editor-kit/playbooks/sound-design.md`) or commit to its ambience and cut to it.
- **Text in generated frames is still the failure mode.** Brand names, prices, URLs and UI labels come back mangled. Put every glyph in the code layer and generate plates with negative space reserved for it.
- **Reference counts exploded** (50 in Cinema Studio, 30 in Seedance, 15 in Kling) but adherence is not linear. Test the reference set before you build a campaign on it.
- **The cheapest editable clip is Omni 1.2 Flash.** Multi-turn conversational editing means you can swap a product or relight a shot without re-prompting from scratch — the closest thing to an NLE in the generation lane.

## 3. Choosing in ten seconds

```text
Need a click that converts and must be cheap        → Omni 1.2 Flash, 3–15 s, native audio
Need 30 s with a real camera move and sound         → Kling 4.0
Need 30 s at 4K with heavy reference adherence      → Seedance 2.5
Need one perfect 8 s hero shot                      → Veo 3.1
Need a person saying exact words                    → do not generate it; job 3 (avatar) + job 4 (voice)
Need a walkable world for a pitch                   → Genie 4, 120 s, then screen-record it
Need a plate to track, roto or swap later           → Genjutsu Object Swap on footage you own, not a new generation
```

## 4. Prompt shape that survives the renderer

```text
SHOT:      <framing + lens, e.g. "85mm, low angle, waist up">
SUBJECT:   <who/what, with the reference ids you attached>
ACTION:    <one verb, present tense — "lifts", "turns", "settles">
LIGHT:     <direction, quality, time of day>
CAMERA:    <static | push-in | orbit | handheld — pick one>
SOUND:     <ambient bed | none>
NEGATIVE:  text, logos, watermarks, extra fingers, subtitles
HEADROOM:  <reserve left third for the headline we add in code>
```

The `HEADROOM` line is the one that makes a generated plate usable in this repo: it forces the composition to leave a hole for the type layer that the generator cannot produce.

## 5. Verification before you accept a plate

1. **Frame-check the first and last frame** at 100% — most failures are at the edges, not the middle.
2. **Check for invented text** on any surface (packaging, screens, signage). One legible wrong word kills the shot.
3. **Probe with ffprobe** and confirm fps, resolution and audio layout before it enters a timeline; Omni 1.2 Flash upscales 1080p/4K from 720p, so "4K" is not acquisition resolution.
4. **Log the cost per accepted take**, not per generation. A $0.07/s model that fails four times costs more than a $0.23/s model that lands first time.
