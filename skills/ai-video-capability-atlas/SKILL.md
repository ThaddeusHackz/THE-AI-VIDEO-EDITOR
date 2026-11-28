---
name: ai-video-capability-atlas
description: "Forensic scan of every surviving lane that produces video in November 2026, organised by the seven jobs a video team actually buys: generating original scenes from text or images, motion graphics, talking avatars, voice cloning, music and sound effects, clipping long video into shorts, and tracking which cuts convert. Includes the full Higgsfield stack (Genjutsu, Editing Room, Cinema Studio 4.0, Supercomputer, Canvas, Ads/Property/Drama/Mangaka studios, Audio and Lipsync) with verified limits and per-second prices."
---

# AI video capability atlas — the seven jobs, scanned (`ai-video-capability-atlas`)

> **Scan date:** 2026-11-28 · **Supersedes nothing:** read alongside `docs/forensics/2026-model-stack.md`, `docs/forensics/2026-11-28-november-addendum.md` and the four original atlases.
> **Verdict up front:** there is no single "AI video editor". In November 2026 the field has split into **seven separable jobs** that fail in different ways and are priced in different units (per second, per minute, per clip, per credit, per task). Buy the job, not the platform.
> **Rule of this skill:** every claim carries an evidence tier; every price carries its unit and date; every limit is quoted from the vendor's own page where one exists.

---

## 1. Evidence tiers and how to read the tables

| Tier | Meaning | Example used below |
|---|---|---|
| **A** | Primary spec: vendor API/model page, model card, or pricing page | Kling 4.0 at 3–30 s; Avatar V at $7.20/min on the API |
| **B** | Vendor prose: blog, launch post, help-centre article | "Cinema Studio 4.0 takes up to 50 references" |
| **C** | Vendor demo with no cost, timing or eval | The 30 s Cinema Studio sizzle reel |
| **D** | Independent test or third-party measurement | Runway Gen-4.5 has no audio and tops out at 10 s |
| **E** | Practitioner report, single source | "Fable 5.2 wrote this in one pass" |
| **X** | Rejected: unverifiable, or a limit contradicted by the vendor's own page | "Unlimited" plans applying to automated channels |

**Units matter more than numbers.** A "$0.23 per second" video model and a "$7.20 per minute" avatar are not comparable until both are converted to **cost per finished deliverable minute**; §8 does that conversion.

---

## 2. The seven jobs, one line each

| # | Job | Who does it best (Nov 2026) | Real constraint | Reference |
|---|---|---|---|---|
| 1 | **Generate an original scene** from text or an image | Seedance 2.5 / Kling 4.0 (30 s, native audio); Gemini Omni 1.2 Flash (cheapest editable); Veo 3.1 (best 8 s shot) | Nothing generates beyond 30 s in one pass; text in generated frames is unreliable | [scene generation](references/scene-generation.md) |
| 2 | **Motion graphics** | Code, not pixels: Claude Fable 5.2 or GPT-6.2 Astra writing HyperFrames / Remotion / Three.js; AI Motion Designer for After Effects layers | The model never draws a frame; the renderer is yours | [motion graphics](references/motion-graphics.md) |
| 3 | **Talking avatars** | HeyGen Avatar V (15 s of footage to a twin), LiveAvatar for real time, TAVR inside HyperFrames | Consent, and a per-minute price 3–30× a generated plate | [talking avatars](references/talking-avatars.md) |
| 4 | **Voice cloning** | ElevenLabs (v4 + PVC), Seed Audio 1.0, Gemini 3.8 TTS, Grok Voice 3.0 for cheap scratch | Licensing: clone only voices you hold written permission for | [voice, music and SFX](references/voice-music-sfx.md) |
| 5 | **Music and SFX** | Suno v5.5 (songs with vocals), Stable Audio 3.0 (instrumental + SFX, open weights), ElevenLabs Music (voice-led), Lyria 3 | Udio downloads are still disabled; check export rights before you score | [voice, music and SFX](references/voice-music-sfx.md) |
| 6 | **Clip long video into shorts** | OpusClip (selection), Vizard (volume + API), Klap (per-upload economics), or this repo's `kit.py autocut` (deterministic, free) | Virality scores are heuristics, not predictions you can bank | [long to short](references/long-to-short.md) |
| 7 | **Track which cuts convert** | Holdout/lift studies over MTA; last-click is actively wrong at 20+ variants | You cannot attribute a creative change inside Advantage+ or PMax | [conversion tracking](references/conversion-tracking.md) |

Cross-cutting: **Higgsfield** is the only suite that sells five of these seven jobs behind one credit balance, and its own pages state the limits that break naive plans — see [the Higgsfield stack](references/higgsfield-stack.md).

---

## 3. The pipeline this repo already implements

```text
  JOB 1  generate plates        → Higgsfield / Omni 1.2 Flash / Kling 4.0 / Seedance 2.5
  JOB 2  build the actual film  → code: HyperFrames (HTML+GSAP+Three) or Remotion (React)
  JOB 3  put a person on screen → HeyGen Avatar V, or LiveAvatar for sessions
  JOB 4  voice                   → ElevenLabs v4 / Seed Audio, never a synthetic clone of a real person
  JOB 5  score and design sound  → Suno v5.5 music bed + ElevenLabs SFX, mixed to −16 LUFS
  JOB 6  cut the shorts          → kit.py autocut for owned footage; a clipper only for archive
  JOB 7  prove it worked         → named variants + lift test, not a virality score
  RENDER                         → free, deterministic, seam-gated, re-runnable
```

The order is deliberate: **jobs 1 and 3 are the only ones that cost real money per attempt**, so they run last and least; jobs 2, 6 and 7 are free to re-run and run first and often. That inversion is what makes the economics in `pro-editor-kit/` work.

---

## 4. Hard rules that survived the scan

1. **Code before pixels, for anything with text on screen.** No generated model renders a legible brand name reliably; type belongs in HTML or React. See [motion graphics](references/motion-graphics.md).
2. **Nothing generates a minute in one pass.** 30 s is the ceiling (Kling 4.0, Seedance 2.5, Wan 3.0); 15 s is the common ceiling; Veo 3.1 is 8 s. Plan shots, not scenes.
3. **Every "edit" tool is a re-generation wearing a different name.** Genjutsu, Aleph 2.0, Edit Video and Prompt to Edit all re-render pixels; only Reframe, Upscale, Remove Background, Relight, FPS Boost and Depth Map are true finishing passes on the same frames. Price and verify accordingly.
4. **Avatar minutes are the most expensive pixels you can buy.** Avatar V is $7.20/min on the API against roughly $0.09–$0.23/s for generated video; a 90 s avatar cut can cost more than ten minutes of B-roll.
5. **Clip selections are proposals.** A virality score is a model output; review the transcript yourself before publishing. This repo's `autocut` uses a word-level transcript and a deterministic rule, and you can read every decision.
6. **Consent and licence are part of the spec.** Voice cloning, face replacement, motion transfer and "recast this ad" all require rights you can produce on request. The ethics line in `skills/forensic-scan-protocol/` applies unchanged.
7. **Measure lift, not clicks.** Last-click attribution systematically over-credits the retargeting variant at the bottom of the funnel and under-credits the hook that started the consideration. See [conversion tracking](references/conversion-tracking.md).

---

## 5. Higgsfield in one screen

The suite is a **post-production layer with generators attached**, and its own documentation states the limits that matter [A/B]:

| Surface | What it actually does | Stated limit |
|---|---|---|
| **Genjutsu** | Motion Transfer (keep motion, recast cast/location/look) and Object Swap (replace one element) | 4–30 s source, up to 30 reference images, 480p/720p/1080p |
| **Editing Room** (2026-11-21) | Six video-to-video tools on one upload: swap person, change angle, change location, move camera, relight, prompt-paint an area | Upload up to 10 min, auto shot-split; 2–30 s per edit, 2–15 s for angle/camera/relight |
| **Layers + Relight + Reframe + Upscale** | Finish an existing clip: change light, ratio, resolution, isolate subject | Reframe ≈ 71 credits per 15 s at 720p; Relight ≈ 42 credits |
| **Cinema Studio 4.0** | Director's Panel: body, lens, aperture, lighting, 30+ move presets, native audio | 4–30 s per take, up to 50 references; API lists 480p–720p at $0.2057–$0.4623/s |
| **Supercomputer** | Agent that plans a multi-step job from one brief and routes it to models | Parallel chats 1 / 3 / 10 by tier; not on Starter; scheduled tasks |
| **Canvas + Apps + Shots + Angles** | Node graph, publishable mini-apps, 9-shot coverage of one character, 3D camera dial | Canvas generations **always** charge credits, on every plan |
| **Studios** | Ads Studio, Ad Multiplier, Drama Ads, Shorts Studio, Short Drama Studio (preview), Property Studio, Mangaka | Marketing Studio caps at 15 s per generation and regenerates rather than edits outside Posters |
| **Audio and Lipsync Studio** | Multi-speaker dialogue, cloning, dubbing, SFX, score | Seed Audio 1.0 and Eleven v4 inside the same account |

Full detail, per-tool prices, plugin surfaces and the billing footnotes that invert the marketing: [the Higgsfield stack](references/higgsfield-stack.md).

---

## 6. Where each job routes when you already own this repo

| You have | Do this here | Do not |
|---|---|---|
| A script and no footage | Job 1 for 6–10 plates with **no text in frame**, then job 2 for everything with type | Ask a generator to render your headline |
| A founder and a script | Job 3 for one avatar take, then job 2 for lower-thirds and callouts | Shoot 20 avatar minutes to find one good one |
| 40 minutes of rushes | `kit.py autocut` + word-level transcript, then job 6 for repurposing | Pay a clipper per minute for footage you already own |
| A winning ad | Job 7 holdout first, then Genjutsu or Ad Multiplier for variants | Multiply a variant that never proved lift |
| A brand system | Job 2 with tokens from `pro-editor-kit/tokens/`, then Reframe for ratios | Let a reframe model invent the layout |

---

## 7. Cost per finished minute (the only comparison that holds)

Derived from the unit prices in the reference files; recompute before you quote.

| Route | Cost per finished minute | Notes |
|---|---|---|
| Generated plates, Omni 1.2 Flash at 720p | **$4.20** | $0.07/s; 4K is an upscale pass |
| Generated plates, Kling 4.0 | $9.42 | $0.157/s, native stereo audio |
| Generated plates, Seedance 2.5 at 4K | $21.60 | $0.36/s |
| Generated plates, Veo 3.1 with audio | $24.00 | $0.40/s |
| Code-rendered motion graphics | **$0.00 render + model tokens** | Re-renders are free; the only cost is the authoring session |
| Talking avatar, Avatar V via plan credits | ≈$2.32 | 48 credits/min on Creator |
| Talking avatar, Avatar V via API | **$7.20** | Same output, 3× the price |
| LiveAvatar, Avatar Only mode | $0.09 | Realtime session, not a deliverable |
| Clipping, HeyGen API | $2.25 | $0.15 per clip, ~15 clips/min |
| Clipping, owned pipeline | **$0.00** | `kit.py autocut` runs in under a second |

A 90 s explainer built the house way — 8 s of plates, 82 s of code-rendered graphics, one avatar cold-open, free re-renders — lands near **$9–14** all in, against roughly **$36** for the same runtime generated end to end.

---

## 8. Reference index

| File | Covers |
|---|---|
| [scene generation](references/scene-generation.md) | Every surviving text/image-to-video model, per-second prices, durations, audio, reference limits |
| [motion graphics](references/motion-graphics.md) | Code-first authoring with Fable 5.2 and GPT-6.2 Astra, HyperFrames / Remotion / Blender, AI Motion Designer, 3D Jutsu |
| [talking avatars](references/talking-avatars.md) | Avatar V and IV, Video Agent, Avatar Shots, LiveAvatar, TAVR, Synthesia / D-ID / Tavus, consent gates |
| [voice, music and SFX](references/voice-music-sfx.md) | ElevenLabs v4 and Music, Seed Audio, Gemini TTS, Lyria 3, Suno v5.5, Stable Audio 3.0, Udio's export problem |
| [long to short](references/long-to-short.md) | OpusClip, Vizard, Klap, HeyGen clipping, Reap, Descript, and the deterministic alternative |
| [conversion tracking](references/conversion-tracking.md) | Attribution models, lift testing, hook-rate bands, creative analytics tools, the variant naming scheme |
| [the Higgsfield stack](references/higgsfield-stack.md) | Every tool in the suite, verified limits, credits, plugins, MCP/CLI, billing footnotes |
| [pricing and limits](references/pricing-and-limits.md) | Unit-price master table, plan ladders, what each tier actually withholds |
| [production recipes](references/production-recipes.md) | Five end-to-end builds with shot budgets and handoffs into HyperFrames / Remotion |

Related in this repo: `skills/master-editor-protocol/` for the operating loop, `skills/motion-quality-gates/` for the pass/fail bar, `pro-editor-kit/` for the tested tools, `docs/forensics/2026-11-28-november-addendum.md` for the model layer.
