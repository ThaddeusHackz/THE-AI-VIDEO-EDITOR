---
name: frontier-model-router
description: "Route a video task to the right 2026 model and record the choice on the timeline. Covers Gemini 4 Carbon / Hydrogen / Neon / Argon (1M context, video ingest, free tier), Claude Fable 5.2, Opus 5.5, Sonnet 5.5 and the restricted Mythos 5.2, GPT-6.2 Astra / Sol and the restricted GPT-6 Cyber, Qwen4-Max, Kimi K3.1 Pro, GLM-5.4, Grok 4.7, plus the generation stack (Gemini Omni 1.2 Flash, Seedance 2.5, Kling 4.0, FLUX 3.1, Seedream 5.5, GPT Image 2.6, Eleven v4) and the open-weight embedders. Includes per-slot routing rules, cost traps, evidence tiers and the attach_model handoff."
metadata:
  internal: true
---

# Frontier model routing for video work

One rule decides most of it: **only a video-ingest model may look at footage.**
Everything else is text and image, and pretending otherwise produces confident
nonsense about shots it never saw.

The machine-readable version of this skill is `editor/catalog/models.json`,
readable by an agent with `list_catalog` and routable with
`cli models --slot <slot>`. This document is the reasoning behind those rows.

## 1. The routing table

| Slot | Job | Default | Why |
| --- | --- | --- | --- |
| `footage_review` | Watch a cut, flag takes, read a contact sheet timecode | **Gemini 4 Argon** | Video + audio input, 1M window, $2/$10 |
| `reasoning` | EDL planning, hard debug of a filtergraph | **Gemini 4 Carbon** | Reasoning flagship, 1M window, $2/$10 |
| `reasoning` (cost-is-no-object) | Long-horizon agentic build | **Claude Fable 5.2** | Strongest on composite indices, ~2× per-token price |
| `balanced` | Mixed workloads | **Gemini 4 Neon** | Enterprise workflows; highest intelligence-per-token among the three |
| `everyday` | Caption cleanup, metadata, small patches | **Gemini 4 Hydrogen** | $1.50/$7.50 with a free tier |
| `everyday` (OpenAI stack) | Same, if the org is standardised on OpenAI | **GPT-6.2 Sol** | $2/$10, cheaper cache |
| `image` | Stills, retouching, typography | **FLUX 3.1** (area tools) or **GPT Image 2.6** | 1K–4K in seconds; mask/change/move area |
| `video_generation` | Shots, restyle, motion transfer | **Kling 4.0** / **Seedance 2.5** | 30 s continuous, 4K, native audio |
| `voice` | Dialogue, narration | **Eleven v4** | Character voices with consistent timbre |
| `open_weight` | Auditable offline pipelines | **Kimi K3.1 Pro** / **Nemotron 3.5 Rerank** | Self-hosted, reproducible |
| `restricted` | Approved organisations only | **Mythos 5.2**, **GPT-6 Cyber** | Do not plan a public pipeline on them |

## 2. The Gemini 4 family, in one table

All four share **1,048,576-token context**, **text-only output**, and video +
audio + image + PDF input. Output is 64K by default and up to 1M through long
decode.

| | Hydrogen | Argon | Carbon | Neon |
| --- | --- | --- | --- | --- |
| Released | 2026-11-12 | 2026-10-13 | 2026-11-10 | 2026-11-18 |
| Input / output per 1M | **$1.50 / $7.50** | $2 / $10 | $2 / $10 | $3 / $15 |
| Cached input | $0.075 | $0.10 | $0.10 | $0.15 |
| Free tier | **yes** | no | no | no |
| Effort | low → xhigh | low → high | low → high | low → xhigh |
| Position | speed | efficient video review | strongest reasoning | frontier intelligence |

Two things in that table cost money if you ignore them:

1. **The November introductory pricing ends.** Argon and Carbon are at $2/$10
   only through 2026-11-30; from 2026-12-01 the rate doubles to $4/$20. Any
   footage-review budget written in November is now half what it claims. Re-run
   it.
2. **Neon is dearer per token and can be cheaper per task.** Google claims Neon
   at high effort costs 32% *less per task* than Carbon despite the higher
   per-token rate. That is a claim, not a law: measure it on your own traces
   before you route a production loop to it.

## 3. The rest of the stack, honestly labelled

| Model | Vendor | Slot | Input | Note |
| --- | --- | --- | --- | --- |
| Claude Fable 5.2 | Anthropic | reasoning | text, image | Faster output, stronger coding than 5.1. **No video input.** |
| Claude Opus 5.5 | Anthropic | reasoning | text, image | Default production model for composition code |
| Claude Sonnet 5.5 | Anthropic | balanced | text, image | Supercomputer backend alongside Opus |
| Mythos 5.2 | Anthropic | restricted | text, image | Approved organisations only |
| GPT-6.2 Astra | OpenAI | reasoning | text, image | $10/$50; rate cliff above ~272K input |
| GPT-6.2 Sol | OpenAI | everyday | text, image | $2/$10, $0.10 cached |
| GPT-6 Cyber | OpenAI | restricted | text, image | Security model, not for creative pipelines |
| Qwen4-Max | Alibaba | balanced | text, image | 1M context, cheap long-context reader |
| MAI Code 2 | Microsoft | everyday | text | Patches, not creative direction |
| Muse Wonder | Meta | image, video | text, image | Generated frame text is still unreliable |
| Grok 4.7 | xAI | everyday | text, image | Not in any existing render path here |
| Kimi K3.1 Pro | Moonshot | open_weight | text, image | Reproducible offline option |
| GLM-5.4 | Zhipu | balanced | text, image | Supercomputer backend |
| Gemini Omni 1.2 Flash | Google | video_generation | text, image, video, audio | Editing-oriented; ≤10 reference images |

## 4. Generation models: what they are for

- **Gemini Omni 1.2 Flash** — editing, not origination. Up to 10 reference
  images per prompt and short motion references; good for restyling a plate you
  already own.
- **Seedance 2.5 / Kling 4.0** — 30-second continuous shots, 4K, region-level
  editing, native synchronised audio. The longest single-pass shot you can buy;
  a minute still needs a cut.
- **FLUX 3.1** — 1K–4K stills in seconds with targeted area tools: mask area,
  change area, move object, plus multi-reference consistency. This is the model
  to reach for when a graphic needs a real image rather than a generated frame.
- **Seedream 5.5** — photoreal and typography-heavy commercial stills.
- **GPT Image 2.6** — high-detail generation and photo editing.

**Never let a generated frame carry your only copy of a word.** No generation
model in this catalog renders long text reliably. Kinetic type belongs in the
HyperFrames or Remotion layer as vectors.

## 5. Costs that invert the marketing

1. **The cache cliff.** Astra's cached input is $1.00/1M against Sol's $0.10.
   A loop that re-sends the same 200K-token brief ten times costs ten times what
   the sticker suggests.
2. **Rate tiering.** Prompts above ~272K input on the OpenAI stack are billed at
   a higher tier. Compress a brief before it crosses the line, not after.
3. **Per-task vs per-token.** Fable 5.2 is ~2× Opus 5.5 per token and roughly
   4–5× per finished task. Reserve it for jobs where a miss costs more than the
   tokens.
4. **Intro pricing expiring.** See §2. This is the single most common stale
   number in a budget.
5. **Batch discounts are real.** 50% off on both main vendors for anything that
   can wait.

## 6. Evidence tiers

The catalog carries a tier on every row and so should any claim you repeat:

| Tier | Source | How to use it |
| --- | --- | --- |
| **A** | Vendor API docs or model card | Quote directly; safe to build on |
| **B** | Vendor announcement or changelog | Quote with attribution |
| **C** | Press, aggregator, second-party | Directional only; never a number in a budget |
| **D** | Independent harness or measured trace | The only tier that outranks marketing |
| **E** | Single community report | A lead, not a fact |

A vendor demo without cost, timing or an eval is C-tier. Do not launder it into
fact by repeating it in a plan.

## 7. Recording the choice

Routing is not a decision until it is on the timeline:

```json
{ "name": "attach_model", "arguments": {
    "session": "promo",
    "slot": "reasoning",
    "model": "gemini-4-carbon",
    "vendor": "Google",
    "role": "EDL planning + filtergraph debug"
  } }
```

Repeat per slot (`footage_review`, `voice`, `image`, `video_generation`). The
render plan then travels with the film, and a reviewer can answer "which model
made this decision, under what licence" without archaeology.

## 8. Non-negotiables

1. **Video in → Argon (or another video-ingest model).** Text models do not see
   footage. Contact sheets are the image-input bridge for the ones that do not.
2. **Restricted models never land in a public pipeline.**
3. **Prefer a scene over a pixel.** Remotion/HyperFrames/Three.js output is
   re-editable; a generated clip is a dead end.
4. **Re-price before every budget.** Two of the four Gemini 4 rows changed price
   inside six weeks.
