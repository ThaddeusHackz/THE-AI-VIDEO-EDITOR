# Forensic Scan Addendum — 2026-11-28 (the November wave)

Additive to `2026-model-stack.md`, `2026-10-17-scan-addendum.md` and the four atlases. Nothing in those files was edited; read this alongside them and treat this file as the current snapshot.

Evidence tier in brackets, same scale as `skills/forensic-scan-protocol`: **A** primary spec · **B** vendor prose · **C** vendor demo · **D** independent test · **E** practitioner report · **X** rejected.

> **The one-line finding.** November's frontier releases are all *better code writers*, and **not one of them accepts video**. The video-relevant news is elsewhere: the Gemini 4 family grew three cheaper siblings that **do** ingest footage, the Gemini 4 prices **double on 1 December**, and the generation lane moved from 8–15 s clips to **30 s clips and playable worlds**.

---

## 1. What shipped, and what it means for video work

### OpenAI — GPT-6.2 Astra and GPT-6.2 Sol

Released **2026-11-17** in ChatGPT Work, Codex and the API (not in consumer Chat) [A].

| Spec | **GPT-6.2 Astra** | **GPT-6.2 Sol** |
|---|---|---|
| API id | `gpt-6.2-astra` | `gpt-6.2-sol` |
| Context / max output | 1,050,000 (922K input) / 128,000 | 1,050,000 (922K input) / 128,000 |
| Modalities | **text + image in, text out** — no audio, no video [A] | **text + image in, text out** [A] |
| Reasoning effort | low → max | low → max |
| Price in / cached / out | **$8 / $0.40 / $40** | **$2 / $0.10 / $10** |
| Batch | $4 / $20 | $1 / $5 |
| Knowledge cutoff | 2026-05-18 | 2026-06-01 |
| Sampling | omit `temperature`, `top_p`, `logprobs` [A] | omit `temperature`, `top_p` when reasoning is on |

- Astra took **ARC-AGI-2 at 95.8%** (GPT-6 Astra: 56.9) [D] and scores **62.1** on Artificial Analysis Intelligence Index v5; Sol scores **48** at max effort [D].
- Astra's claimed gains for this repo's work are exactly the ones that matter here: "cleaner code, better frontends and **3D models**, same results with fewer output tokens" [B]. A production HyperFrames pipeline (`richstargit/sea-openai`) already runs **`gpt-6.2-astra` as AI director** writing HTML + GSAP + Three.js scenes, with **`gpt-6.2-sol`** doing frame-space product localisation (10/12 boxes at IoU ≥ 0.5, no false positives in 6 absent-product cases) [E].
- Sol is the **computer-use** pick in this generation: **60.5% on OSWorld 2.0 offline at xhigh** [A/D]. That is the number that decides who drives DaVinci Resolve or Premiere through the GUI.
- Astra was **20% cheaper than GPT-6 Astra** ($10/$50 → $8/$40) and replaced it as the science/reasoning leader; the 272K and above input cliff (2× input, 1.5× output) is unchanged.

### Anthropic — Claude Fable 5.2, Mythos 5.2 (and the Opus 5.5 correction)

Released **2026-11-09** as `claude-fable-5-2` and `claude-mythos-5-2`. They are **the same model**; Mythos goes to organisations in Anthropic's verification programmes (security, biology) [A/B].

| Spec | Fable 5.2 / Mythos 5.2 |
|---|---|
| Context / max output | 1,000,000 / 128,000 |
| Modalities | **text + image in, text out** — video explicitly **not supported** on the Bedrock model card [A] |
| Thinking | adaptive, **always on**, cannot be disabled; `effort` low → max, **default high** |
| Price in / cache read / out | **$8 / $0.20 / $40** (was $10/$50) |
| Fast mode | $16/$80, up to 2.5× generation speed |
| Batch | 50% off |
| Knowledge cutoff | June 2026 |
| Retirement | not before 2027-11-09 |

- **Intelligence Index v5: 64.6–65, first of 74 models** [D] — ahead of GPT-6.2 Astra (62.1), Gemini 4 Neon (61.4), Carbon (60.0) and Opus 5.5 (59.1). **HLE 74.2% with tools** [B], vs Opus 5.5 67.7% and GPT-6 Astra 57.2%.
- The cost of that lead is measured: **~232 s to first token, ~98–103 tok/s, ~46 min and $26.54 per Index task — last of 73 on cost** [D]. Fable 5.2 is **2× Opus 5.5's per-token price** and roughly 4–5× the cost per finished task.
- Anthropic held back research-acceleration ability (kernel optimisation, LLM architecture work sit at **Opus 5.5 level**), and positions **Opus 5.5 as the default for ordinary production work**, Fable above it only for unusually hard, long-horizon jobs [B].

**This is the release that validated this repo's thesis.** Within a day of launch, creators posted launch films, explainers and 3D scenes credited to Fable 5.2. **None of it was generated video** — every clip is code (HTML/Three.js/Remotion/HyperFrames) that a browser plays and a recorder turns into MP4. One tracked collection lists **173 works, median duration 30 s, max 10 m 15 s**, with zero-external-asset shader-plus-synthesised-score pieces [D/E]. The documented routes are **Claude Code + HyperFrames** (`claude plugin marketplace add heygen-com/hyperframes`) and **Claude Code + Remotion**, with Blender MCP for 3D [E]. That is the pipeline in `skills/opus-gpt-director/`, unchanged.

> **Correction to the brief:** Opus 5.5 shipped **2026-09-22**, not October 2026. See `2026-model-stack.md` §1.

### Google — the Gemini 4 family widens, and video ingest gets cheap

Four models now share the same **video + audio + image + PDF input, text-only output** shape, a **1,048,576-token unified window** and **64K default / up to 1M output via long decode** [A]:

| | **Gemini 4 Hydrogen** | **Gemini 4 Argon** | **Gemini 4 Carbon** | **Gemini 4 Neon** |
|---|---|---|---|---|
| API id | `gemini-4-hydrogen` | `gemini-4-argon` | `gemini-4-carbon` | `gemini-4-neon` |
| Released | 2026-11-12 | 2026-10-13 (GA) | 2026-11-10 | 2026-11-18 |
| Effort levels | low → xhigh (default high) | low → high (default medium) | low → high (default medium) | low → xhigh (default high) |
| Price in / out (per 1M) | **$1.50 / $7.50** | $2 / $10 → **$4 / $20 from 2026-12-01** | $2 / $10 → **$4 / $20 from 2026-12-01** | $3 / $15 |
| Cached input | $0.075 | $0.10 → $0.20 | $0.10 → $0.20 | $0.15 |
| Batch / Flex | $0.75 / $3.75 | 50% off | 50% off | $1.50 / $7.50 |
| Free tier | **yes** | no | no | no |
| Position | everyday coding/agents, speed | efficient reasoning, fewer tokens/turn than Carbon | **strongest reasoning**, long-horizon SWE + security | frontier intelligence, fastest end-to-end |

- Carbon is the new reasoning flagship of the family and is scored **level with Claude Fable 5.2** on one composite index [D]; Google claims **Neon at high thinking costs 32% less per task than Carbon** [B] — measure it on your own traces, because per-token Neon is dearer.
- **Deadline:** Argon and Carbon are at introductory pricing **only through 2026-11-30**. Every footage-review budget in `skills/gemini-4-argon-forensic-atlas/` should be re-run at **double** the input and output rate from 1 December.

#### The video model: Gemini Omni 1.2 Flash

GA **2026-11-05** as `gemini-omni-1.2-flash` [A]:

| Spec | Value |
|---|---|
| Input | text, image (**≤10 per prompt**), video (edit input, short motion refs ~3 s), audio where allowlisted |
| Output | **video with native synchronised audio** (+ text on some surfaces) |
| Length | **3–15 s** per generation/edit, 1-second steps; extension supported (10 s lookback) |
| Resolution | 360p / 720p / 1080p / **4K** (1080p and 4K upscaled from 720p), 24 fps |
| Ratios | 16:9 and 9:16 |
| Editing | **multi-turn conversational edits** — swap a product, change lighting, change ratio without re-prompting from scratch |
| Audio | dialogue with lip-sync, multiple speakers, natural prosody |
| Price | **~$0.07 per second at 720p**; **30% cheaper than Omni 1.1 Flash** |

#### The world model: Genie 4

Project Genie rollout **2026-11-18**, Gemini API + AI Studio **2026-11-19** [A/B]:

- **1280×720 at 24 fps, 48 kHz stereo audio**, generated live; WASD to move, arrows for camera, **mid-session text steering** (weather, lighting, new characters).
- **Hard cap 120 s per session**, no resumption, **no 9:16**, no microphone input, no function calling or search grounding.
- ~**$0.10 per second (≈$6 per minute)**; streamed through the **Interactions API (v1beta)** over WebRTC or WebSocket with a short-lived session token.
- Watermarked with **SynthID** on video *and* audio.
- Use here: **previs and blockout**, not delivery. Two minutes, fixed 16:9, visible drift, no seedable output — it is a pitch tool, not a shot.

### xAI — Grok 4.7

**Released 2026-09-21**, still xAI's flagship in November [A]. 500K context, text + image in, text out, effort low → xhigh, **$2 / $0.50 cached / $6** per 1M below 200K prompt tokens, **$4 / $1 / $12 at 200K and above — the whole request is re-rated, not just the excess** [A].

Its video relevance is indirect but real: **Grok Imagine Video 1.5** generates text- and image-to-video at native 1080p with up to seven image references, and **Voice 3.0 / speech-to-speech from $0.08/min** covers the scratch-voiceover lane [B/D]. Treat Grok as the **second opinion** in a critic round — deliberately unhedged, which is useful for "does this cut actually work" and useless without verification.

### Open-weight and regional

| Model | Vendor | Facts that matter here | Tier |
|---|---|---|---|
| **DeepSeek V4 Pro** (`deepseek-v4-pro`, V4-Pro-0813) | DeepSeek | 1M context, **384K output**, MIT weights, text/code in only (no vision), **$1.32/$3.96 peak · $0.66/$1.98 off-peak** | A |
| **DeepSeek V4.1 Flash** (`deepseek-flash`, V4.1-Flash-1017) | DeepSeek | 552B MoE, 8B/16B active, **native vision** (images, not footage), MIT, **$0.30/$1.20 peak · $0.15/$0.60 off-peak**, DeepSWE v1.1 **74.2** vs V4-Pro 62.7 | A/D |
| **Qwen4-Max** (`qwen4-max`) | Alibaba | Released **2026-11-16**; 2.4T/71B active; **1M context**; **native vision including video input**; 262,144 max output; free-tier absent, **weights closed**; ~**$1.50/$4.50** with 95% cache-hit discount | A/B |
| **GLM-5.4** | Zhipu / Z.ai | November flagship; **text, image and video input**, 1M context, 128K output; **no public per-token price and no downloadable weights yet** | A/B |
| **Muse Ember** (`muse-ember-1.0`) | Meta | **2026-11-09**; 1M context, **512K output**, tuned for repetitive coding/tool loops; vision present | A |
| **Muse Wonder** | Meta | October 2026; **text, image, audio, video, documents in**, 1M context, adjustable effort; computer use and long-running agents; via Meta Model API, Muse Code, OpenRouter | A |

Notes that stop bad decisions:
- **DeepSeek V4.1 Flash is not a November release.** It shipped **2026-09-10**, with the `-1017` refresh on 17 October. It is still the best value-per-token in this table and the only cheap model here that reads images.
- **GLM-5.4 has no API price and no weights published.** It cannot enter a budget or a local pipeline yet; it is a "watch", not a "use". Treat any claim that it is generally available as tier **E**.
- DeepSeek and Qwen4-Max are **self-host / API** options, not drop-in replacements for a frontier coding session. Their value here is **bulk mechanical passes** over the composition tree and **offline transcription-adjacent reasoning**, where a 4–20× price gap beats a 3-point index gap.

---

## 2. Fact-check of the brief

Every claim that arrived in the request, checked against the record. Corrections are the point of this table.

| Claim | Record | Verdict |
|---|---|---|
| GPT-6.2 Astra and Sol released **mid-November 2026** | **2026-11-17**, ChatGPT Work + Codex + API | ✅ (date exact) |
| Astra = deep reasoning; Sol = speed, browser control, computer use | Astra: ARC-AGI-2 95.8%, Index 62.1. Sol: OSWorld 2.0 **60.5%** at xhigh, $2/$10 | ✅ |
| Claude Fable 5.2 and Mythos 5.2 launched November 2026, **alongside Claude Opus 5.5 (October 2026)** | Fable/Mythos **2026-11-09**. **Opus 5.5 shipped 2026-09-22** | ⚠️ date corrected |
| Fable 5.2 tops reasoning and coding leaderboards for long-running autonomous work | Index v5 **64.6–65 (#1 of 74)**; also **last of 73 on cost per task** ($26.54) | ✅ with the cost caveat |
| Gemini 4 rolled out **Carbon, Hydrogen, Neon** in late Oct/Nov | Carbon **11-10**, Hydrogen **11-12**, Neon **11-18** | ✅ |
| **Genie 4** for world simulation | **11-18** in Project Genie, API **11-19** | ✅ |
| **Gemini Omni 1.2 Flash** for video | GA **11-05**, 3–15 s, native audio, $0.07/s at 720p | ✅ |
| **Grok 4.7** is xAI's current flagship | Released **2026-09-21**, still flagship in November | ✅ (not new in Nov) |
| **DeepSeek V4 Pro** shipped **late November 2026** | V4-Pro GA **2026-08-13**; V4.1-Flash **2026-09-10** (+`-1017`) | ❌ corrected |
| **Qwen4-Max** released November 2026, native vision, 1M context | **2026-11-16**, 2.4T/71B, text+image+video in, 1M ctx, weights closed | ✅ |
| **GLM-5.4** shipped late November, "open-weight" | Listed November; **no public API price, no downloadable weights** | ⚠️ unverified (E) |
| **Muse Ember & Muse Wonder**, Meta late 2026 | **Ember 11-09**; **Wonder October 2026** | ⚠️ Wonder predates November |
| Implied: these models improve *video* work | All six frontier text models are **text+image in, text out**. None ingests video | ❌ — route footage to the Gemini 4 family (Carbon / Neon / Hydrogen / Argon) |

---

## 3. Snapshot — the field on 2026-11-28

| | **Fable 5.2** | **Opus 5.5** | **GPT-6.2 Astra** | **GPT-6.2 Sol** | **Gemini 4 Carbon** | **Grok 4.7** |
|---|---|---|---|---|---|---|
| Released | 11-09 | 09-22 | 11-17 | 11-17 | 11-10 | 09-21 |
| Context | 1M | 1M | 1.05M | 1.05M | 1M (unified) | 500K |
| Max output | 128K | 128K (300K batch) | 128K | 128K | 64K / 1M long decode | "no limit" |
| **Video input** | **no** | **no** | **no** | **no** | **yes (+audio)** | **no** |
| Image input | yes | yes | yes | yes | yes | yes |
| Price in / out | $8 / $40 | $4 / $20 | $8 / $40 | **$2 / $10** | $2 / $10 → $4 / $20 | $2 / $6 |
| Cached in | $0.20 | $0.20 | $0.40 | $0.10 | implicit only | $0.50 |
| Index v5 | **64.6** | 59.1 | 62.1 | 48 | 60.0 | — |
| Cliff | none stated | none | >272K: 2×/1.5× | >272K: 2×/1.5× | none | ≥200K: 2× flat |

**What the table does not show.** Index points are not deliverables. The measured cost of one Index run spans **$4.00 (Astra) → $26.54 (Fable 5.2)** [D]; that ratio, not the 2.5-point gap, is what decides which model writes your 40th revision of a scene.

---

## 4. Routing for video work, November edition

| Job | Model | Why | Changed from October? |
|---|---|---|---|
| Understand footage, build an EDL, log takes | **Gemini 4 Carbon** (hard) / **Hydrogen** (volume) | Both ingest video + audio; Carbon is the family's strongest reasoner; Hydrogen has a free tier | **Yes** — Argon is no longer the only choice, and from 12-01 it is no longer the cheap one |
| Review 40 min of rushes weekly | **Gemini 4 Hydrogen** + `media_resolution` low | 66 tokens/frame instead of 258; ~4× the footage per window at the lowest list price | **Yes** |
| Critique a render adversarially | **Claude Fable 5.2** (high) or **Opus 5.5** | Fable leads the index; Opus matches it on most work at half the token price | Yes — but keep the critic in a fresh context |
| Author the hardest shader / geometry / camera math | **Opus 5.5** at `high`, **Fable 5.2** if it keeps failing | Fable's edge is long-horizon autonomy, not ordinary authoring | No |
| Write motion graphics as code (the proven lane) | **Fable 5.2** in Claude Code + HyperFrames/Remotion | The November wave is exactly this: 173 code-rendered clips in a week | **Yes** — new default for hero pieces |
| Iterate 50 cheap turns on one composition | **GPT-6.2 Sol** medium, cached prefix | $2/$10 with a $0.10 cache read | **Yes** — Sol 6.2 is the volume machine now |
| Drive Resolve / Premiere / a browser NLE | **GPT-6.2 Sol** at xhigh | 60.5% OSWorld 2.0 offline | **Yes** — this is Sol's headline job |
| Frontend-heavy UI-in-video (real product surfaces) | **GPT-6.2 Astra** | Explicitly better frontends and 3D output; same context as Sol | Yes |
| Bulk mechanical refactors across the engine | **DeepSeek V4 Pro** off-peak / **V4.1 Flash** | 4–20× cheaper for a 3-point index gap; V4.1 Flash reads images | Yes |
| Research / live X data for a topic film | **Grok 4.7** | Live X + web, $2/$6, unhedged second opinion | No |
| Generate a plate (no text in frame) | **Gemini Omni 1.2 Flash** (≤15 s) · **Kling 4.0** (≤30 s) · **Seedance 2.5** (≤30 s, 4K) | Omni is cheapest and editable turn-by-turn; Kling/Seedance go twice as long | **Yes** |
| Previs / blockout you can walk through | **Genie 4** | 720p24 + stereo, $0.10/s, 120 s cap | **New** |
| Voiceover, score | **Gemini 3.8 TTS · Lyria 3.5**; **Grok Voice 3.0** for scratch | Unchanged; Grok adds cheap speech-to-speech | Partly |
| Render the deliverable | **This repo** | $0 per re-render, deterministic, seam-gated | No |

**Hard rules that survive the update**

1. **No new frontier text model watches video.** Fable 5.2, Astra, Sol, Grok 4.7 and DeepSeek V4 Pro are all text(+image)-in. Only the **Gemini 4 family**, **Qwen4-Max**, **GLM-5.4** and **Muse Wonder** accept footage. Contact sheets remain the bridge for everything else.
2. **Code before pixels.** Fable 5.2's launch week is the strongest evidence yet: what looked like a video model was 173 browser-rendered programs. Re-renders are free; re-generations are not.
3. **Two models, two prices, one job.** A **$26.54** Index task and a **$4.00** Index task produce the same 30-second MP4. Spend the expensive one on the shot that fails review twice, not on the first pass.
4. **Read the cliff.** Astra/Sol re-rate above **272K** input; Grok re-rates the whole request at **200K**; Gemini doubles on **1 December**.

---

## 5. Cost math for one 90-second explainer

Assumptions: 6 generated plates, ~4 minutes of source footage for review, a 200K-token stable prefix (doctrine + engine sources + scene plan) and 20K output per build turn. Prices as published 2026-11-28.

**A build turn (200K in / 20K out):**

| Model | Uncached | 90% prefix cached |
|---|---|---|
| Gemini 4 Hydrogen | $0.45 | implicit caching only |
| GPT-6.2 Sol | $0.60 | **$0.26** |
| Gemini 4 Carbon (to 11-30) | $0.60 | implicit only |
| Gemini 4 Carbon (from 12-01) | $1.20 | implicit only |
| Gemini 4 Neon | $0.90 | implicit only |
| Claude Opus 5.5 | $1.20 | $0.52 |
| **Claude Fable 5.2** | **$2.40** | **$1.00** |
| GPT-6.2 Astra | $2.40 | $1.03 |
| Grok 4.7 (at 200K, long-context rate) | $1.04 | $0.50 |

**Footage review (4 min, 1 fps):** ~240 frames · 258 tokens/frame = **62K tokens** at default resolution, or **16K** at low resolution.

| Reviewer | 62K tokens (default) | 16K tokens (low `media_resolution`) |
|---|---|---|
| Gemini 4 Hydrogen | **$0.09** | **$0.02** |
| Gemini 4 Carbon (to 11-30) | $0.12 | $0.03 |
| Gemini 4 Carbon (from 12-01) | $0.25 | $0.06 |
| Gemini 4 Neon | $0.19 | $0.05 |

Derived arithmetic from A-tier token and price tables — re-measure on your own traces.

**Plates:**

| Route | 8 s of 720p | 6 shots |
|---|---|---|
| Gemini Omni 1.2 Flash | $0.56 | **$3.36** (+4K upscale pass) |
| Kling 4.0 | $1.26 | $7.54 |
| Seedance 2.5 | $2.88 | $17.28 |
| Veo 3.1 with audio | $3.20 | $19.20 |
| Genie 4 (previz only, 120 s cap) | $0.80 | $4.80 per session |

**Total for the film, code-first:** review **$0.12** + ~10 build turns on Sol **$2.60** + 3 hero-shot turns on Fable 5.2 **$7.20** + plates **$3.36** + one adversarial critic round on Carbon **$0.25** ≈ **$13.50**, plus **$0** for every re-render.
Same film, every one of the 13 turns on Fable 5.2: **$31.20** in turns alone, and 40 minutes of wall-clock waiting per turn.

---

## 6. Calendar — what breaks when

| Date | Event | Action |
|---|---|---|
| 2026-11-30 | Gemini 4 **Argon and Carbon** introductory pricing ends; Claude **Sonnet 4.5** retires | Re-baseline every footage-review budget at 2× rates; migrate Sonnet 4.5 callers |
| 2026-12-01 | Gemini 4 Argon/Carbon → **$4 / $20** ($0.20 cached); **Gemini 2.5 Pro and Flash shut down** | Move bulk review to Hydrogen or Neon |
| 2026-12-11 | OpenAI shuts down **GPT-5, o3** and related API models | Pin `gpt-6.2-sol` / `gpt-6.2-astra` in any scripted agent call |
| Already dead | **Sora 2 removed from the OpenAI API on 2026-09-24**; Sora is out of the Higgsfield MCP roster | Do not plan a Sora lane; use Omni 1.2 Flash, Kling 4.0 or Seedance 2.5 |
| Watch | **GLM-5.4** pricing/weights, **Grok 4.8** (in RL, no date), **Claude Mythos 5.2** access, smaller open-weight **Qwen4** tiers | Re-scan, do not pre-build |

---

## 7. Gaps and what is still unverified

- **No independent video-quality benchmark exists for Omni 1.2 Flash or Genie 4.** All quality claims above are vendor prose (B) or hands-on practitioner posts (E). Frame-level judgement requires your own A/B against the current plate.
- **Astra's computer-use number is not published separately.** Only Sol's OSWorld 2.0 figure (60.5%) is stated; assume Astra is at least that, and test if it matters.
- **GLM-5.4's "open-weight" framing could not be confirmed.** No weights, no API price, no model card found.
- **Qwen4-Max pricing is reported, not confirmed on a price page**; the $1.50/$4.50 figure carries a single-source caveat.
- **Fable 5.2's creator corpus is self-reported.** 173 works, median 30 s — credible and consistent, but it is a selections bias, not a benchmark.
- **Genie 4 cannot be delivered from.** 120 s, 16:9 only, no resumption, watermarked. Previs and pitching only.

---

## 8. Sources

Primary (A): [Gemini 4 model pages](https://ai.google.dev/gemini-api/docs) · [Gemini Omni 1.2 Flash](https://ai.google.dev/gemini-api/docs/omni) · [Claude Fable 5.2 model card, Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-fable-5-2.html) · [GPT-6.2 Astra](https://kie.ai/gpt-6-2-astra) · [GPT-6.2 Sol](https://emergent.sh/learn/what-is-gpt-6-2-sol) · [DeepSeek V4 family](https://deepseekai.guide/models/deepseek-v4/) · [Qwen4-Max](https://www.honeyhive.ai/learn/qwen4-max) · [Grok 4.7](https://agenthelp.ai/blogs/grok-4-7)

Independent (D): [Artificial Analysis readings via felloai](https://felloai.com/best-ai-models/) · [Fable 5.2 first independent read](https://medium.com/@leucopsis/fable-5-2-the-first-independent-read-on-anthropics-new-frontier-model-acd8e98a0236) · [Gemini 4 pricing comparison](https://promptsrush.com/blog/gemini-4-neon-carbon-hydrogen-argon) · [GPT-6.2 Sol vs Astra](https://atomicagent.io/blog/gpt-6-2-sol-vs-astra/) · [AI video models ranked by $/s](https://www.teamday.ai/blog/best-ai-video-models-2026)

Practitioner (E): [Fable 5.2 motion-graphics routes](https://orkas.ai/blog/fable-5-2-motion-graphics/) · [Videos as code](https://dev.to/abdul_hannan_988ba9fed43c/videos-as-code-making-your-first-clip-with-claude-fable-52-287b) · [Astra/Sol HyperFrames production pipeline](https://github.com/richstargit/sea-openai) · [Genie 4 limits](https://piyushai.com/genie-4-explained/)

Adjacent atlases in this repo: [`2026-model-stack.md`](2026-model-stack.md) · [`2026-10-17-scan-addendum.md`](2026-10-17-scan-addendum.md) · [`skills/gemini-4-argon-forensic-atlas`](../../skills/gemini-4-argon-forensic-atlas/SKILL.md) · [`skills/opus-5-5-sol-6-1-director`](../../skills/opus-5-5-sol-6-1-director/SKILL.md) · [`skills/higgsfield-forensic-atlas`](../../skills/higgsfield-forensic-atlas/SKILL.md) · [`pro-editor-kit/models`](../../pro-editor-kit/models/)
