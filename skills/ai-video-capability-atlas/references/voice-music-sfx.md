# Job 4 and 5 — voice cloning, music and sound effects

Scan date 2026-11-28. Two jobs in one file because in practice they share a mix bus and a licence file.

## 1. Voice

| Engine | Cloning | Languages | Limit worth knowing | Price | Tier |
|---|---|---|---|---|---|
| **ElevenLabs v4** | Instant clone from Starter; Professional Voice Clone from Creator | 90+ | **5,000 characters per generation**; multi-speaker dialogue; audio tags (whisper, laugh) | from $5–6/mo; metered by characters | A/D |
| **Seed Audio 1.0** | yes | multi | bundled inside Higgsfield | credits | B |
| **Gemini 3.8 TTS** | reference-based | wide | Gemini API surface; pairs with Omni/Lyria | token-priced | A |
| **Grok Voice 3.0 / speech-to-speech** | voice changes | multi | **$0.08/min** speech-to-speech — the cheap scratch lane | usage-based | B/D |
| **HeyGen voice clone** | yes, 1 on Free, unlimited on paid | 175+ on paid | tied to the avatar pipeline | included in plan | A |
| **Higgsfield Audio / Lipsync Studio** | yes | multi | dubbing and lip-sync in one pass | credits | B |

**House rule from `skills/master-editor-protocol/`:** the voice is recorded or generated **before** any visual work. Editing to a locked voice is cheap; re-timing visuals to a re-generated voice is not.

**Cloning ethics line.** Clone only voices you own or have written permission to use, keep the consent record beside the project file, and never route a cloned voice through a pipeline that implies the real person said it. This is the same line as `skills/forensic-scan-protocol/` §6.

## 2. Music

| Engine | Vocals | Best for | Export terms | Price | Tier |
|---|---|---|---|---|---|
| **Suno v5.5** | **yes**, plus singing-voice cloning and custom models | songs, demos, social | 20 downloads/mo Pro, 60 Premier; 7 lifetime on free | from ~$8–10/mo | D |
| **Stable Audio 3.0** | **no** | instrumental beds, SFX, **self-hosted** | no cap on generated audio; **open weights** (Small, Small SFX, Medium) + API | $12/mo Solo | D |
| **ElevenLabs Music** | yes | voice-led production with music in the same account | 3 s–5 min per generation, MP3/WAV; streaming distribution not permitted on Free/Starter | from $6/mo | D |
| **Google Lyria 3 / 3.5** | yes | teams already on Vertex; fastest path inside Gemini | Vertex AI preview terms; 30 s tracks, 3 min on Pro tier | usage-based | D |
| **Mubert** | limited | ambient beds inside a product | licence, not ownership; streaming/Content ID excluded on all plans | $14/mo | D |
| **Udio** | yes | vocal fidelity | **downloads disabled since October 2025, no vendor statement restoring them** — do not build on it | n/a | D |

**The decision is made by one question: does the bed need a vocal?** If yes, Suno or ElevenLabs Music. If no — and for scoring under narration it must be no — **Stable Audio 3.0** is the right answer, and it is the only one in the list whose weights you can run yourself.

## 3. Sound effects

| Source | Strength | Limit |
|---|---|---|
| **ElevenLabs SFX** | text-to-Foley, commercially safe, ambient beds | **30 s per generation** |
| **Stable Audio 3.0 (SFX)** | open weights, batchable offline | quality below ElevenLabs on complex scenes |
| **Adobe Firefly audio** | inside the Adobe lane | plan-gated |
| **Recorded library** (this repo's `pro-editor-kit/` SFX set) | exact, free, no licence question | you must place them |

For a 90 s piece the house pattern in `pro-editor-kit/playbooks/sound-design.md` is: **music bed at −20 dB, one SFX per cut, transients within 2 frames of the visual event, master to −16 LUFS**. Generated SFX are fine for texture; hard cuts still want a recorded transient.

## 4. Dubbing and translation

| Route | What it keeps | Price |
|---|---|---|
| **HeyGen translation, Speed** | your face, lip-synced | $0.81/min API, 6 credits/min |
| **HeyGen translation, Precision** | your face, better phrasing | $1.50/min API, 10 credits/min |
| **ElevenLabs Dubbing Studio** | voice + timing | plan-based |
| **Synthesia dubbing** | avatar | 70+ languages below Enterprise |

Translation is the cheapest way to multiply a finished asset: a $0.81/min Speed pass across four languages on a 90 s cut is under $5 and produces four more deliverables.

## 5. The mix chain this repo expects

```text
voice       → high-pass 80 Hz, de-ess, compress 3:1, target −16 LUFS integrated
music bed   → duck under voice by −20 dB, sidechain from the voice bus
SFX         → trim transient to the frame, no fades shorter than 4 ms
master      → true-peak −1.0 dBTP, integrated −16 LUFS for web, −14 for Spotify
stem export → voice / music / SFX separately, so a client can re-cut without you
```

## 6. Prompt shapes

**Voice (ElevenLabs v4):**
> Read this 380-word script as a documentary narrator: calm, unhurried, British. Sentence-final drops, no upward inflection. Pause 250 ms at every paragraph mark. One file, 44.1 kHz WAV, no music.

**Music (Stable Audio 3.0 — instrumental only):**
> 92 BPM, minimal electronic, warm analogue pads, no drums for the first 8 s, build a soft kick at 0:09, resolve at 0:38. Instrumental only, no vocals, no lyrics. 45 s, seamless loop point at 0:40.

**SFX (ElevenLabs):**
> Whoosh transition, 400 ms, soft, felt more than heard, no pitch sweep cliché. Mono, then I pan it.

## 7. Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Voice sounds "read" | long paragraphs, no punctuation cues | split at sentence boundaries, add explicit pauses |
| Music fights narration | bed too loud or too busy in 1–4 kHz | duck −20 dB, low-pass the bed at 8 kHz |
| Cloned voice drifts | short reference sample | 2+ minutes of clean speech; Professional Voice Clone |
| SFX sound cheap | pitch-ramped clichés | record 20 real transients; use generated only for texture |
| Client cannot re-cut | mixed master only | always export stems |
