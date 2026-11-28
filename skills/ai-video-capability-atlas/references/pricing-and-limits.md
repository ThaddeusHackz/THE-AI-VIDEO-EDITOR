# Unit-price master table and plan ladders

Scan date 2026-11-28. USD, list price. **Every number here carries a unit; a number without a unit is a rumour.**

## 1. Master unit table

### Text / reasoning models (per 1M tokens, input / cached / output)

| Model | In | Cached | Out | Context | Video in? |
|---|---|---|---|---|---|
| Claude Fable 5.2 / Mythos 5.2 | $8 | $0.20 | $40 | 1M | **no** |
| Claude Opus 5.5 | $4 | $0.20 | $20 | 1M | **no** |
| GPT-6.2 Astra | $8 | $0.40 | $40 | 1.05M | **no** |
| GPT-6.2 Sol | $2 | $0.10 | $10 | 1.05M | **no** |
| Gemini 4 Carbon | $2 → **$4 from 12-01** | $0.10 → $0.20 | $10 → **$20** | 1M | **yes** |
| Gemini 4 Argon | $2 → **$4 from 12-01** | $0.10 → $0.20 | $10 → **$20** | 1M | **yes** |
| Gemini 4 Neon | $3 | $0.15 | $15 | 1M | **yes** |
| Gemini 4 Hydrogen | $1.50 | $0.075 | $7.50 | 1M | **yes** |
| Grok 4.7 | $2 · $4 above 200K | $0.50 · $1 above 200K | $6 · $12 above 200K | 500K | **no** |
| DeepSeek V4 Pro | $1.32 peak / $0.66 off-peak | — | $3.96 / $1.98 | 1M | **no** |
| DeepSeek V4.1 Flash | $0.30 / $0.15 | — | $1.20 / $0.60 | 1M | **no** (vision yes) |
| Qwen4-Max | ~$1.50 | 95% discount on hits | ~$4.50 | 1M | **yes** |
| GLM-5.4 | not published | — | — | 1M | **yes** |

### Video generation (per second of output)

| Model | $/s | Duration | Audio |
|---|---|---|---|
| Omni 1.2 Flash | **$0.07** (720p) | 3–15 s | yes |
| Kling 4.0 Flash | $0.094 | 20 s | yes |
| Kling 3.0 | $0.094 silent / $0.14 audio | 15 s | optional |
| Kling 4.0 | $0.157 | 30 s | stereo |
| Seedance 2.0 Mini / Fast / base | $0.076 / $0.12 / $0.15 | 15 s | yes |
| Cinema Studio 4.0 | $0.2057–$0.4623 | 4–30 s | yes |
| Seedance 2.5 | $0.23–0.36 | 30 s | yes |
| Veo 3.1 Fast / full | $0.15 / $0.40 | 8 s | yes |
| Genie 4 | ~$0.10 | 120 s session | yes, 48 kHz |
| Genjutsu (class) | ≈$3.48 per 15 s @720p | 4–30 s | inherits |
| Reframe | ≈$3.48 per 15 s @720p | any | — |
| Relight | ≈$2.06 per 15 s @720p | any | — |

### Avatars (per minute of output)

| Product | Plan credits | API |
|---|---|---|
| Avatar III | 3 credits | $0.60–$0.99 |
| Avatar IV | 20 credits | $2.31–$4.83 |
| Avatar V | 48 credits ≈ $2.32 | **$7.20** |
| Video Agent | 20 credits | $5.82 |
| Translation + lip-sync | 6 (Speed) / 10 (Precision) credits | $0.81 / $1.50 |
| LiveAvatar | — | $0.09 (Avatar Only) / $0.18 (Full) |
| Synthesia | from ~$18–29/mo | enterprise |

### Audio

| Job | Price |
|---|---|
| ElevenLabs voice | from ~$5–6/mo, metered by characters; 5,000 chars per generation |
| ElevenLabs SFX | plan credits; **30 s cap per generation** |
| Suno v5.5 | from ~$8–10/mo; 20 downloads/mo Pro |
| Stable Audio 3.0 | $12/mo Solo; **open weights** |
| ElevenLabs Music | from $6/mo; 3 s–5 min per generation |
| Grok speech-to-speech | **$0.08/min** |
| Lyria 3 (Vertex) | usage-based |

### Clipping and finishing

| Job | Price |
|---|---|
| HeyGen clipping API | **$0.15/clip** |
| OpusClip | free 60 credits/mo; ~$15–29/mo |
| Vizard | free 60–120 min/mo; ~$23–29/mo; API on paid plans |
| Klap | from ~$14–29/mo |
| Reap | from ~$10–24/mo |
| `kit.py autocut` | **$0** |

## 2. Plan ladders worth knowing

| Product | Ladder | What the top tier actually unlocks |
|---|---|---|
| **Higgsfield** | Starter $9–15 · Plus ~$30–59 · Ultra ~$129 | Supercomputer (not on Starter), 10 parallel chats, 10 scheduled tasks, unlimited on web only |
| **Runway** | Standard $15 · Pro · Max $95 | HDR, frame-rate conversion, credit rollover, ProRes |
| **HeyGen** | Free · Creator $29 · Pro $49 · Business $149 | 4K, 30–60 min runtime, 175+ languages, proofreading; API and LiveAvatar are **separate products** |
| **LiveAvatar** | Free 10 credits · $19 · $99 · $475 | unlimited concurrency on paid, session caps 20 / 60 min |
| **ElevenLabs** | $5–99/mo | Professional Voice Clone from Creator; commercial music rights by tier |
| **Opus Clip** | Free 60 credits · Starter ~$15 · Pro ~$29 | XML export to Premiere/Resolve, scheduler, seats |

## 3. Eight ways a budget dies

1. **Avatar minutes at API rates.** $7.20/min vs $2.32/min in-app, same output.
2. **Re-generating instead of re-rendering.** A code-rendered change is free; a generated one is full price.
3. **Uncapped agent loops.** Higgsfield MCP has no per-session credit cap; neither does a naive OpenAI/Anthropic loop.
4. **The 272K cliff** (OpenAI) and the **200K re-rate** (Grok) — the whole request reprices, not the excess.
5. **The 1 December Gemini doubling.** Argon and Carbon double on input and output; review budgets built in November are wrong in December.
6. **"Unlimited" plans that do not cover automation** — Canvas, MCP, CLI and Supercomputer always charge.
7. **Credit expiry.** Higgsfield purchased packs expire after 90 days; subscription credits do not roll over.
8. **Retry blindness.** Four failed takes at $0.07/s can cost more than one at $0.23/s. Log cost per *accepted* take.

## 4. Converting everything to one number

```text
cost per finished minute =
      (generation $/s × generated seconds)
    + (avatar $/min × avatar minutes)
    + (voice characters ÷ 1000 × rate)
    + (music months ÷ finished pieces)
    + (edit hours × your hourly rate)
    + (model tokens for the build session)
    ÷ finished minutes
```

The term people forget is **edit hours**, and it is usually the largest one. That is the honest argument for code-rendered motion graphics: it trades a per-second bill for a per-render-free asset.

## 5. Re-verification

Prices in this file move monthly and several are introductory. Before quoting a client:

```bash
# the two that actually break budgets
# 1. has Gemini 4 repriced?
# 2. did any model in the plan retire?
```

Then re-run §1 against the vendor pages linked in `docs/forensics/2026-11-28-november-addendum.md` §8. If a number has moved, fix this file and the addendum in the same commit — a stale price table is worse than no table.
