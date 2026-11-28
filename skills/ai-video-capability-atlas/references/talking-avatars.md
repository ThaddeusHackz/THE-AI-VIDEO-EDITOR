# Job 3 — talking avatars

Scan date 2026-11-28. Per-minute prices are list, USD.

## 1. The lanes

| Product | What it produces | Input needed | Price | Tier |
|---|---|---|---|---|
| **HeyGen Avatar V** | Digital twin with changeable outfits and settings | **15 s of footage** | 48 credits/min ≈ **$2.32** on Creator; **$7.20/min on the API** | A |
| **HeyGen Avatar IV** | Twin or studio avatar, photorealism workhorse | 2–5 min of footage | 20 credits/min; API $4.83 (twin/studio) or $2.31 (photo avatar) | A |
| **HeyGen Avatar III** | Cheap avatar tier | photo or footage | 3 credits/min; API $0.99 (studio/photo) or $0.60 (twin) | A |
| **HeyGen Video Agent** | Prompt → finished video | a prompt | 20 credits/min; API $5.82/min | A |
| **HeyGen Avatar Shots (Cinematic)** | Multi-angle avatar coverage | avatar + script | $7.32 per video at 720p, $17.70 at 1080p | A |
| **HeyGen video translation** | Same speaker, new language, lip-synced | your video | 6 credits/min Speed, 10 Precision; API $0.81 / $1.50 per min | A |
| **HeyGen LiveAvatar** | Realtime conversational avatar | your LLM + voice (Avatar Only) or none (Full) | $0.09/min Avatar Only, ≈$0.18/min Full; <300 ms to first frame, ≤1080p over WebRTC | A |
| **HeyGen TAVR / HyperFrames avatar skills** | Talking avatar from a video reference, wired into a composition | reference video | see `skills/heygen-github-forensic-atlas/` | B |
| **Synthesia** | Enterprise presenter avatars | avatar + script | from ~$18–29/mo; dubbing into 70+ languages below Enterprise | D |
| **D-ID** | Cheap developer avatars | photo | from $5.90/mo (watermarked tier) | D |
| **Tavus** | Realtime persona agents | footage | enterprise | D |
| **Higgsfield Lipsync Studio** | Lip-sync an existing face to audio, plus dubbing | video + audio | credits; bundled with Seed Audio / Eleven v4 | B |
| **Higgsfield Short Drama Studio** | Series cast, generated episodes | script | credits; early preview on desktop | B |

## 2. The economics that decide the build

Avatar minutes are the **most expensive pixels in the whole stack**:

| Pixel source | Cost per finished minute |
|---|---|
| Code-rendered motion graphics | ≈$0 |
| Omni 1.2 Flash plate at 720p | $4.20 |
| Kling 4.0 plate | $9.42 |
| Avatar V on a plan | **$2.32** |
| Avatar V on the API | **$7.20** |
| Avatar Shots Cinematic at 1080p | $17.70 per video |
| LiveAvatar session | $0.09–0.18 |

Three conclusions follow:

1. **Use the plan, not the API, for volume.** Avatar V is 3× cheaper inside the app than through the API. Automate with plan credits where the integration allows it (HeyGen now lets Zapier/Make/n8n/Clay/HubSpot spend plan credits).
2. **Record the avatar once, at the top of the funnel.** A 90 s cold open on Avatar V costs about $3.50; twenty exploratory takes cost $70 and buy nothing.
3. **LiveAvatar is a different product with a different bill.** It is not part of a web plan; an always-on conversational avatar realistically starts near $99/mo.

## 3. When not to use an avatar

| Situation | Better move |
|---|---|
| The script will change after approval | Film a human once, or use code-rendered type over B-roll |
| The shot needs hands, movement, or interaction | Generated plate (job 1), not an avatar |
| The person must be a specific real human | You need that person's footage and written consent, or you use a licensed clone |
| The content is a weekly series with small changes | Build a template in HyperFrames and swap the script; render is free |
| Language count is the goal | One shoot + HeyGen translation at $0.81/min beats 12 avatar renders |

## 4. Consent and rights — non-negotiable

- **Avatar V and voice clones require the subject's written permission**, and HeyGen's own policies require verification during cloning. Keep the record with the project.
- **Face replacement in existing footage** (Genjutsu Object Swap on a person, Aleph 2.0 person edits) is a likeness use: licences, union rules and disclosure obligations apply.
- **Do not clone a voice you do not own.** ElevenLabs and HeyGen both gate this; circumventing it is out of scope for this repo and is an automatic reject under `skills/forensic-scan-protocol/` §6.
- **Disclose synthetic presenters** where the platform requires it (paid social, political content, health claims).

## 5. Integration into this repo

```text
1  Voice first (job 4)        → 44.1 kHz WAV, one file per paragraph
2  Avatar take (job 3)        → 1080p MP4, locked-off framing, no graphics
3  Import into HyperFrames    → <video> element inside the composition, muted
4  Type + callouts in DOM     → lower thirds, stat chips, chapter cards
5  Mix in post                → avatar audio as the sync reference, SFX on cut points
6  QA                          → lip-sync offset < 1 frame at 30 fps, transcript diff
```

Locking the avatar take first and building graphics around it is the reliable order: generating graphics first forces you to re-time the avatar, which means paying for it again.

## 6. Prompt shape (HeyGen Video Agent / Avatar V)

> Presenter: Avatar V, look `[reference_look_id]`, same group as the last three videos. Script attached, one paragraph per scene, 12 s average. Framing: waist-up, centred, neutral background — I add the background and type in code. No captions, no music, no lower thirds. Output 1080p H.264, one file per paragraph, named `scene-01.mp4` and so on.

One file per paragraph is the detail that saves the edit: a single 4-minute render has to be re-rendered entirely when sentence three is wrong.
