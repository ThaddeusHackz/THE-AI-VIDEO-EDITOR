---
name: november-2026-model-atlas
description: "The November-December 2026 release wave, scanned with evidence tiers: Gemini 4 Carbon / Hydrogen / Neon (1M context, video ingest), Gemini eyewear with Gentle Monster, Warby Parker and Samsung, Pixel 10 AI features, Gemini Live on CarPlay; Claude Fable 5.2 and restricted Mythos 5.2; GPT-6.2 Astra and Sol, restricted GPT-6 Cyber, GPT Image 2.6; Qwen4-Max, MAI Code 2, Muse Wonder, Grok 4.7, Kimi K3.1 Pro, Clipstral, Nemotron 3.5 Rerank; plus the Higgsfield surfaces and the FLUX 3.1 / Seedance 2.5 / Kling 4.0 / Seedream 5.5 / Eleven v4 generation stack. For each claim: what changed, what it means for a render decision, and what would falsify it."
metadata:
  internal: true
---

# The November–December 2026 wave

Snapshot **2026-12-07**. Every row carries an evidence tier; the machine-readable
version lives in `editor/catalog/models.json`, which is what the router and the
editor read.

| Tier | Source |
| --- | --- |
| **A** | Vendor API docs / model card |
| **B** | Vendor announcement or changelog |
| **C** | Press, aggregator, second party |
| **D** | Independent harness / measured trace |
| **E** | Single community report |

**Why the tiers matter here:** most of this wave was announced in blog posts and
changelogs (B/C). Only the model cards carry the numbers you can budget on (A).
A plan that treats a launch post as a datasheet is a plan that will be wrong by
December.

## 1. Google — the Gemini 4 family, and everything around it

### Models

| Model | API id | Released | Slot | Context | In / out per 1M | Free tier |
| --- | --- | --- | --- | --- | --- | --- |
| Gemini 4 Carbon | `gemini-4-carbon` | 2026-11-10 | reasoning, footage review | 1,048,576 | $2 / $10 → **$4 / $20 from 2026-12-01** | no |
| Gemini 4 Hydrogen | `gemini-4-hydrogen` | 2026-11-12 | everyday | 1,048,576 | **$1.50 / $7.50** | **yes** |
| Gemini 4 Neon | `gemini-4-neon` | 2026-11-18 | balanced, enterprise | 1,048,576 | $3 / $15 | no |
| Gemini 4 Argon | `gemini-4-argon` | 2026-10-13 | footage review | 1,048,576 | $2 / $10 → **$4 / $20 from 2026-12-01** | no |

All four: **text, image, video, audio and PDF in; text out**, 64K default
output, up to 1M through long decode. [A]

What each is actually for, in a video pipeline:

- **Carbon** — complex coding, debugging and research. The reasoning flagship;
  the model you hand a broken filtergraph to.
- **Hydrogen** — fast everyday use with a free tier. Caption cleanup, metadata,
  small patches. The default for loop work that will run a thousand times.
- **Neon** — balanced reasoning and enterprise workflows. Google claims 32% less
  cost per task than Carbon at high effort despite the higher per-token rate:
  a claim to measure, not to trust.
- **Argon** — the reference video-ingest model of this repo. Every footage
  review routes here.

**Deadline that has already passed:** Argon and Carbon were at introductory
pricing only through 2026-11-30. From 2026-12-01 the rate is $4/$20. Any budget
written in November for footage review is now understated by 2×. Re-run it. [B]

### Beyond the models

| Surface | Claim | Tier | Render consequence |
| --- | --- | --- | --- |
| Gemini-powered intelligent eyewear (with Gentle Monster, Warby Parker, Samsung) | First-person capture hardware | C | New footage source: wide, stabilised, first-person. Expect rolling shutter and mixed light |
| Pixel 10 AI features | On-device assist | C | Phone-shot source is now normal; conform VFR before cutting |
| Gemini Live on Apple CarPlay | Conversational agent in the car | C | Voice-first review loops: "cut the second beat" spoken, not typed |

None of these change what a renderer does. They change **where footage comes
from** and **how a review happens**, which changes your conform and your review
UI, not your filtergraph.

## 2. Anthropic

| Model | Slot | Note | Tier |
| --- | --- | --- | --- |
| **Claude Fable 5.2** | reasoning | Faster output, stronger coding and reasoning than 5.1 | B |
| **Mythos 5.2** | restricted | Approved organisations only | C |

Fable 5.2 validated this repo's thesis within a day of launch: creators posted
launch films, explainers and 3D scenes credited to it, and **none of it was
generated video** — every clip was code (HTML/Three.js/Remotion/HyperFrames)
that a browser plays and a recorder turns into MP4. The route is Claude Code plus
HyperFrames or Remotion, with Blender MCP for 3D.

Cost reality: Fable 5.2 is about 2× Opus 5.5 per token and 4–5× per finished
task. It is for jobs where a miss costs more than the tokens.

## 3. OpenAI

| Model | Slot | Note | Tier |
| --- | --- | --- | --- |
| **GPT-6.2 Astra** | reasoning | Deep reasoning; $10/$50, cache $1.00 | B |
| **GPT-6.2 Sol** | everyday | Faster, lower-cost; $2/$10, cache $0.10 | B |
| **GPT-6 Cyber** | restricted | Security model, not for creative pipelines | C |
| **GPT Image 2.6** | image | High-detail generation and photo editing; photorealism, typography, commercial assets | C |

The trap in this family is cache and tiering, not the sticker price: Astra's
cached input is 10× Sol's, and prompts above ~272K input are billed at a higher
tier.

## 4. Everyone else, briefly

| Model | Vendor | Slot | Why it matters | Tier |
| --- | --- | --- | --- | --- |
| Qwen4-Max | Alibaba | balanced | 1M-token context; cheap long-context reader for scripts and transcripts | C |
| MAI Code 2 | Microsoft | everyday | Composition patches | C |
| Muse Wonder | Meta | image, video | Creative generation; frame text still unreliable | C |
| Grok 4.7 | xAI | everyday | General reasoning; not in any render path here | C |
| Kimi K3.1 Pro | Moonshot | open weight | Auditable offline pipeline | C |
| Mistral Multimodal Embed (Clipstral) | Mistral | open weight | Embeddings for shot/asset retrieval, not generation | C |
| Nemotron 3.5 Rerank 1B | NVIDIA | open weight | 1B reranker for asset search; runs on a laptop | C |

## 5. The Higgsfield surfaces

| Surface | What it is | Pipeline stage |
| --- | --- | --- |
| **Supercomputer** | Agentic workspace orchestrating character creation, scriptwriting and video generation through one conversation. Backends: GLM-5.4, Claude Sonnet/Opus 5.5, GPT-6.2 Astra, Gemini 4 Neon | orchestration |
| **Cinema Studio 4.0** | Tighter camera controls, storyboard **Keyframes**, contest workspaces for long-form or continuous-shot work | previz |
| **Mangaka** | Multi-chapter comics, scripts, character/location consistency via references and templates | comics |
| **Short Drama Studio** | Serialised microdrama pipeline | series |
| **Marketing Studio** | One product URL → UGC-style reviews and up to 20 ad variants | performance |
| **AI Influencer 2.0** | Menu-driven persona builder: age, build, ethnicity, hair, or a real photo | character |
| **3D Floor Plan Walkthrough** | Recognises a plan, builds the layout room by room, generates a narrated tour | property |

Craft skills for four of them live in this repo:
`../supercomputer-workspace/SKILL.md`,
`../cinema-studio-4-camera-craft/SKILL.md`,
`../mangaka-panels/SKILL.md`,
`../vertical-studio-pipelines/SKILL.md`, and
`../floorplan-walkthrough/SKILL.md`.

### Generation stack

| Model | Released | Spec | Use |
| --- | --- | --- | --- |
| FLUX 3.1 Image | 2026-12 | 1K–4K in seconds; mask area, change area, move object; multi-reference consistency | Stills, keyframes, region edits |
| Seedance 2.5 | 2026-12 | 30 s continuous, 4K, region editing, native synchronised audio | Long shots |
| Kling 4.0 | 2026-12 | 30 s, 4K, region editing, native audio | Motion transfer, long shots |
| GPT Image 2.6 | 2026-11 | High-detail generation and photo editing | Commercial stills |
| Seedream 5.5 | 2026-12 | Photoreal, typography | Ad assets |
| Eleven v4 | 2026 | Integrated voice and audio generation | Character dialogue, narration |

### Workflow and developer surfaces

| Tool | What it does | Honest limit |
| --- | --- | --- |
| AI Motion Designer + After Effects | Prompt → native layers and keyframes | The output is a plan a human or bridge executes; it is not an `.aep` |
| Premiere Pro plugin | Round-trips an edit | Frame-accurate only if you go through JSON, not the GUI |
| Higgsfield API + Python/TS SDKs | Pay-per-generation access to 50+ models | Price per generation, not per second of finished film |
| Model Context Protocol surface | Trigger generation tools inside MCP-capable clients | Tool lists vary by auth; enumerate after connecting |
| Standalone background remover | Single-pass subject tracking; black or alpha mattes | Hair, contact shadows and motion blur are still the failure points |

## 6. What this wave changes for a render decision

1. **Video ingest got cheap, then doubled.** Argon/Carbon at $2/$10 made
   frame-by-frame review affordable; from 2026-12-01 it is $4/$20. Budget at the
   new number.
2. **1M context is table stakes.** Four Gemini 4 models, Qwen4-Max and both
   Anthropic flagships sit at or near a million tokens. Long-form work is now a
   context-budgeting exercise, not a chunking exercise.
3. **Region editing replaced "regenerate the whole frame".** FLUX 3.1, Seedance
   2.5 and Kling 4.0 all edit areas. That is a post-production capability, which
   is why this repo's `nle-video-editor-pro-additions` exists.
4. **30-second shots did not become minute-long shots.** The ceiling moved; it
   did not disappear. A minute still needs a cut.
5. **Text inside generated frames is still unreliable.** Every legible word in a
   delivered film should be vector type from HyperFrames or Remotion.

## 7. How to falsify a row

Each claim above can be tested:

- **Price** — one 1K-token call, read the invoice, compare. Vendors publish
  intro rates that expire.
- **Context** — send a 900K-token document and ask for a token near the end.
  Models that truncate silently fail this.
- **Video ingest** — send a 10-second clip with a countdown burned in and ask for
  the number at 00:07. Models without video input hallucinate a plausible one.
- **Restricted access** — attempt a call with a normal key. A 403 is the answer.
- **Native audio** — generate two shots with dialogue and check whether the lips
  and the phonemes actually agree, not whether audio exists.

## 8. Non-negotiables

1. **Tier every claim.** C-tier numbers never enter a budget.
2. **Re-price before you plan.** Two rows in this file changed price inside six
   weeks.
3. **Restricted models never enter a public pipeline.**
4. **Route footage to a video-ingest model.** Everything else is blind to it.
5. **A surface is not a finished film.** Supercomputer, Cinema Studio, Mangaka
   and the studios produce artefacts; the edit is still where a film is made.
