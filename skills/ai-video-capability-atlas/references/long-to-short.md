# Job 6 — clipping long video into shorts

Scan date 2026-11-28.

## 1. Two different problems wearing one name

| You are starting from | The real job | Best tool |
|---|---|---|
| **Footage you shot**, with a word-level transcript you can read | Cut silences and bad takes on a rule | **`pro-editor-kit/tools/kit.py autocut`** — deterministic, free, sub-second |
| **An archive you do not control** (podcast, webinar, stream, VOD) | Find the moments, reframe, caption, publish | A clipper: OpusClip, Vizard, Klap or HeyGen |
| **A finished long-form edit** | Repurpose into 6–10 vertical units | Clipper for selection + this repo for the graphics |

The distinction matters because clippers are priced **per minute of source or per clip**, and they sell *selection* — a heuristic model's guess about what will travel. When you own the transcript, selection is a rule you can state and audit, and the whole job is free.

## 2. The clippers

| Tool | Best at | Mechanics | Price | Tier |
|---|---|---|---|---|
| **OpusClip** | Best-known one-click selection; "ClipAnything" multimodal highlights + virality score (0–100, marketed 90%+ accuracy) | Auto virality score; editor on paid plans only; Pro adds scheduler and **XML export for Premiere and Resolve** | Free 60 credits/mo (watermark); Starter ~$15/mo; Pro ~$29/mo | D |
| **Vizard** | Volume and teams; active-speaker framing | Auto highlight score, virality score, subtitles in 30+ languages, translation in 130+, brand kits, **API on every paid plan** at 1 credit/minute | Free 60–120 min/mo; ~$23–29/mo; uploads to 600 min on paid | D |
| **Klap** | Per-upload economics on podcasts | Long-video analysis, virality score, 9:16 auto-reframe, speaker tracking, prompt-based selection, sources up to 4 h | from ~$14/mo billed yearly ($29 monthly) | D |
| **HeyGen clipping** | Cheapest per clip on an API, and the same platform then translates or re-presents | API at **$0.15 per clip** | $0.15/clip | D |
| **Reap** | Lowest cost per hour, clip→publish in one place | speaker-aware reframing, captions, branding, publishing | from ~$10–24/mo | D |
| **Descript** | Transcript-based editing of your own footage | edit the text, the video follows | ~$16–24/mo | D |
| **quso.ai / Submagic / CapCut** | Caption styling and finishing | templates, auto-captions, reframe | $12–29/mo | D |
| **Munch** | Trend-matched selection | scores clips against live TikTok/Reels data | from $49/mo | D |
| **Loopdesk** | Directable archive clipping | describe the moments you want in plain English, batch across a catalogue | vendor pricing | D |

## 3. The deterministic alternative (this repo)

```bash
ffprobe -v error -show_streams -of json raw.mp4 > build/probe.json
# word-level transcript: whisper.cpp -ojf, faster-whisper word_timestamps, WhisperX, Deepgram, or `npx hyperframes transcribe`
python3 pro-editor-kit/tools/kit.py autocut build/words.json --fps 30 \
  --source build/raw.cfr.mp4 --out build/cut --render
```

What it does, in order: drop silences, drop retakes (prefix-matched against the previous attempt), keep 60 ms in / 100 ms out padding, emit `cut-plan.json` listing every removed word, then render. **Every decision is in the JSON**, which is the property no clipper gives you.

Then the vertical pass is a composition, not a guess: reframe is a keyframed crop driven by the transcript's speaker turns, captions come from the same words file, and the graphics are code. Re-running after a note costs nothing.

## 4. Turning one long edit into ten shorts

```text
1  Lock the long cut first. Never clip an unfinished edit.
2  Mark 10 candidate windows by transcript, 20–45 s each, each with a complete thought.
3  Score them yourself on three axes: hook strength, self-containment, payoff.
4  Build the vertical template once (9:16, caption rail, lower third, logo, safe zones).
5  Render all ten from the same template with different copy — free re-renders.
6  Publish 3, hold 7. The held ones are your next test batch.
```

Scoring yourself beats a virality score because you can name the reason. A clip that needs the previous 40 seconds of context is not a short, whatever it scores.

## 5. Platform specs that are not negotiable

| Format | Frame | Safe area | Loudness | Captions |
|---|---|---|---|---|
| YouTube Shorts | 1080×1920 | keep type 12% from top, 20% from bottom | −14 LUFS | burned in, 2 lines max |
| TikTok / Reels | 1080×1920 | 14% top, 25% bottom (UI chrome) | −14 LUFS | burned in, centre-safe |
| Feed (1:1) | 1080×1080 | 10% all sides | −14 LUFS | burned in |
| Landscape | 1920×1080 | 5% title-safe | −16 LUFS | optional |

Burned-in captions are still the right call for short-form: platform caption rendering varies per device, and a wrong line break on a punchline is expensive.

## 6. Reframing without breaking the shot

- **Follow the speaker, not the frame.** A 9:16 crop must track the face across the whole clip; test at 3 points (start, middle, end).
- **Recompose, do not crop.** A wide two-shot does not become a good vertical by cutting the sides off; use a stacked split or a push-in.
- **Generative reframe** (Higgsfield Reframe, ~71 credits per 15 s at 720p) reconstructs area outside the original frame — useful, but verify it has not invented a face or a logo.
- **Screen recordings** need a different layout entirely (screenshare top, talking head bottom); OpusClip and Klap both ship a gaming/screenshare layout, and it is worth templating in code instead.

## 7. Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Clips start mid-sentence | selection window on a model boundary | snap every in-point to the first word of a sentence in the transcript |
| Every clip sounds the same | model optimised on one style | supply 3 reference clips of the tone you want |
| Speaker cut off in vertical | static crop | keyframed crop from speaker turns |
| Captions unreadable on a bright shot | no backing plate | caption rail with a 40% scrim (house `captions-overlay` style) |
| Ten clips, no traffic | selection without a claim | write the hook first, then find the 25 s that proves it |
