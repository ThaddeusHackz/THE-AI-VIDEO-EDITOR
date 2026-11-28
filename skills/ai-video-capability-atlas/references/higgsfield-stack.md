# The Higgsfield stack — the full surface, scanned

Scan date 2026-11-28. Higgsfield is an **aggregator with a post-production layer**: it does not train most of the models it sells, it wraps them in a studio, a timeline, a credit meter and a set of NLE plugins. That layer is the product, and it is also where the limits live.

## 1. The model roster (what the layer sits on)

| Family | Members | Notes |
|---|---|---|
| Video | Seedance 2.0 / 2.5, Kling 3.0 / 4.0, Veo 3.1, Wan 3.0, MiniMax, Grok Imagine Video, FLUX 3 Video | **Sora is gone** — removed from the MCP roster; OpenAI retired the API on 2026-09-24 |
| Image | Soul 2.0 / Soul ID / Soul HEX, Seedream 5.0 Pro, Nano Banana (Pro), Imagen, GPT Image 2 / 2.5, Ideogram Vector | Soul ID is the character-consistency primitive |
| Audio | **Seed Audio 1.0**, **Eleven v4**, Gemini TTS, Lyria | dialogue, cloning, dubbing, SFX in one pass |
| Upscale / restore | Topaz models, ByteDance upscaler, FLUX 3 Video Upscaler | plugin path reaches 4K/8K |
| 3D | **3D Jutsu** (Sept 2026), Blender plugin | editable scene → video |

## 2. Genjutsu — the flagship edit engine

Launched **2026-09-01**. Two modes, one purpose: re-render part of a clip you already have.

| Mode | What it keeps | What it changes | Inputs |
|---|---|---|---|
| **Motion Transfer** | motion, timing, camera, pacing, VFX | cast, location, look, style | reference video **4–30 s** + up to **30 reference images** |
| **Object Swap** | everything else in frame | one character, product, outfit, location or object | same, plus a short prompt naming the swap |

- Output **480p / 720p / 1080p** [A/B]. Credit cost scales with the ladder; a 15 s 720p reframe-class job sits around 71 credits (≈$3.48) for reference [B].
- **What it is, technically:** tracking + roto + inpainting presented as one workflow. That framing predicts its failure modes — motion blur, occlusion, and fast parallax are where it breaks.
- **Best use:** five product variants from one hero shot; a recast of a licensed ad; a location swap on footage you own.
- **Do not use it to** fix a fundamentally bad shot. If the framing does not work, no swap saves it.

## 3. Editing Room — the layer-based timeline editor (2026-11-21)

Six video-to-video tools on a single upload, with automatic shot splitting. Upload **up to 10 minutes**; every edit is scoped to a selected moment; edits combine, compare against the original, and export as one MP4.

| Tool | Effect | Spans multiple shots? | Segment length |
|---|---|---|---|
| **Swap person** (Genjutsu) | replaces a person in the segment, with optional reference images | yes | 2–30 s |
| **Change angle** | same moment from another camera: front, profile, top-down; wide / default / close | no (within one shot) | 2–15 s |
| **Change location** | moves the scene to a referenced setting | yes | 2–30 s |
| **Move camera** | adds a dolly, pan or orbit to a static shot | no | 2–15 s |
| **Relight** | presets ("Golden hard Rembrandt", "White overhead spot"…), custom sphere with colour/brightness/diffuse and additional lights, or a prompt | no | 2–15 s |
| **Edit with prompt** | brush-paint an area, describe the result | no | 2–30 s |

This is the closest thing to the brief's "layer-based AI video editor": angle, camera, light and object are separate operations on the same clip, so you change one without re-shooting or regenerating the whole piece.

## 4. Finishing passes (true same-frame operations)

| Tool | What it does | Cost signal |
|---|---|---|
| **Reframe** | auto-tracks the subject across 16:9 / 9:16 / 1:1 / 4:3; can reconstruct area outside the original frame | ~71 credits per 15 s at 720p (≈$3.48) |
| **Video Upscale** | Topaz-based; plugin path to **4K/8K** | per second, resolution-scaled |
| **Remove Background** | green-screen-free subject isolation on MP4/MOV | per second |
| **Relight** | standalone lighting pass | ~42 credits per 15 s at 720p (≈$2.06) |
| **SDR → HDR** | dynamic-range conversion | per second |
| **FPS Boost** | frame interpolation | per second |
| **Depth Map** | per-frame depth for isolation and DOF effects | per second |
| **Edit Video / Draw to Edit** | prompt or mark an area, re-render that area | per second |
| **Extend Video** (CS 4.0) | continue a clip forward or backward, building up to a 30 s scene | per second |

**The distinction that saves money:** Reframe, Upscale, Remove Background, Relight, FPS Boost, SDR→HDR and Depth Map **do not invent new content structure**, so they are cheap and repeatable. Everything in §3 does, so treat it as a generation with a preview attached.

## 5. Cinema Studio 4.0 — the virtual directing suite

| Spec | Value |
|---|---|
| Released | 2026-09-18 (announced Aug 12) |
| Controls | Director's Panel: camera body, lens, focal length, aperture, lighting, 30+ movement presets, 50+ colour templates |
| References | up to **50** per generation |
| Duration | **4–30 s** |
| Audio | **native**, generated in the same pass (SFX, speech, score) |
| Output | 1080p native per vendor prose; the open model listing quotes **480p–720p** at **$0.2057–$0.4623 / s** |
| API id | `higgsfield/cinema-studio/4.0` |
| Versions | 4.0 loads by default; selector goes back to 2.0. Use 3.5 for Claude-assisted directing and shared projects, 3.0 for physics-heavy motion |

The API listing and the marketing page disagree on resolution. **Quote 720p and verify at 1080p before promising a client a master.**

## 6. Agentic layer

| Surface | What it is | Limits stated by Higgsfield |
|---|---|---|
| **Supercomputer** | agent workspace: one brief → planned multi-step job → routed to models → assembled deliverable (ads, explainers, photo sets) | parallel chats 1 / 3 / 10 on Starter / Plus / Ultra; scheduled tasks 0 / 2 / 10; **not available on Starter** |
| **Canvas** | node-based infinite board; chain prompts and models, branch into aspect ratios, save as a reusable template | **every generation charges credits on every plan**, including "Unlimited" |
| **Apps / App Builder** | publishable generative mini-apps; also reachable through MCP | builds via the agent; credits per generation |
| **Shots** | nine camera angles of a character from one approved image | derived from an approved image, not a new character |
| **Angles 2.0** | 3D camera-positioning dial for another viewpoint | verify geography before adopting the result |
| **AI Employees 2.0** (June 2026) | persistent-memory teammates with connectors (Slack, Drive, Notion, Gmail, Figma +30), marketplace, importable skills/memory from Claude, Claude Code, Codex, ChatGPT | memory is per-Employee; instructions, files and memory are editable |
| **MCP / CLI / API** | same stack from Claude, ChatGPT, Codex, or your own code | **no native credit cap per session**; API is a separate balance |

## 7. Studios

| Studio | Job | Stated limits |
|---|---|---|
| **Ads Studio** | website → static + video ads from a one-time brand profile; video ads from a script, style (e.g. Micro drama), product, avatar; Meta publishing workflow | $0.084/image at 2K on the model listing |
| **Marketing Studio** | product photo or link → product video | **max 15 s per generation**; editing after generation only in the Posters category — other categories **regenerate**; not available through Supercomputer/MCP |
| **Ad Multiplier** | one approved ad → multiple versions (product/character swapped) | per-variation credits |
| **Drama Ads** | script + cast + product → short-form drama ad | preview-grade |
| **Shorts Studio** | preset-driven shorts with a chosen character, voice, style | preset-bound |
| **Short Drama Studio** | script → series: cast, locations, scenes, episodes | **early preview**, desktop; check cast and wardrobe across scene cuts before approving an episode |
| **Property Studio** | floor plan + room references → walkthrough | visualisation; verify against the plan before showing a client |
| **Mangaka** | story or script → cast, scenes, chapters of comics/manga | panel-level consistency needs review |
| **AI Motion Designer** | motion graphics → **editable After Effects layers** | AE required to finish |
| **Audio & Lipsync Studio** | multi-speaker dialogue, cloning, dubbing, SFX, score (Seed Audio 1.0, Eleven v4) | clone only voices you have permission to use |

## 8. Plugin and integration surfaces

| Surface | Tools available | Notes |
|---|---|---|
| **DaVinci Resolve plugin** | generate video/image, **Reframe**, **Remove Background**, **Upscale**, **Draw to Edit**, **Edit Video**, AI LUT creator | lands in the Media Pool / timeline; the reason editors rate the suite |
| **Premiere Pro / After Effects plugin** | generate, reframe, key, upscale, edit | project-panel bin |
| **Photoshop plugin** | AI Image, Realtime AI, Mockup Studio, Layer Decompose, Angles, Shots, Character Swap, Remove Background, Face Swap, Upscale, Skin Enhancer, AI Stylist, Cinema + Marketing Studio | layer-level |
| **Figma / FigJam** | image generation, Vector Generation (SVG), Mockup Studio, Remove Background, Color Grading, Expand, Relight, Angles, Face Swap; FigJam adds canvas nodes | design-side |
| **Blender plugin** | 3D Jutsu assets and renders | geometry lane |
| **SDKs** | `higgsfield-client` (Python), `@higgsfield/client/v2` (server only) | subscribe API with polling |
| **Chrome extension** | Higgsfield Instant — reuse an image's look with a Soul character while browsing | reference capture |

## 9. The billing footnotes that invert the pitch

These are the lines that break naive plans, all stated by Higgsfield's own help centre [A]:

1. **"Unlimited" applies to higgsfield.ai manual use only**, in the standard queue. Anything through **MCP, CLI, Canvas, Supercomputer** charges credits at standard rates on every plan.
2. **The MCP surface has no native credit cap per session.** An agent loop can spend without limit; put a cap in your own harness.
3. **Marketing Studio is not available through Supercomputer, MCP or other agentic channels** — the automation will not find it.
4. **Marketing Studio cap is 15 s per generation**, and outside the Posters category results are **regenerated, not edited**.
5. **Supercomputer is not on the Starter plan.**
6. **Canvas is free to build, never free to run.**
7. **The video API is a separate product with its own balance** — a subscription does not include an API key's usage.
8. **Credits:** subscription credits do not roll over; purchased packs expire after 90 days.
9. **MCP tool names are auth-gated.** Enumerate `tools/list` after connecting; the documentation has shipped typo'd tool names before.

## 10. How to use the suite from this repo

```text
Pre-production   Supercomputer for the plan  ·  Canvas for the repeatable pipeline  ·  Shots/Angles for coverage
Generation       Cinema Studio 4.0 for directed takes  ·  Seedance 2.5 / Kling 4.0 for length  ·  Omni 1.2 Flash when cheap
Post             Genjutsu for swaps  ·  Editing Room for angle/camera/relight  ·  Reframe + Upscale + Remove BG to finish
Motion graphics  AI Motion Designer for AE layers  ·  3D Jutsu for editable 3D  →  otherwise write code (job 2)
Audio            Audio & Lipsync Studio for dialogue in the same pass
Handoff          Resolve/Premiere plugin → bin → grade → this repo's gates for anything code-rendered
```

The correct division of labour: **Higgsfield for pixels that must be photographed or replaced, this repo for everything that must be exact.**

## 11. Verdict

| It is | It is not |
|---|---|
| The most complete post-production layer available in one credit balance | A model lab |
| The only suite with a real Resolve panel that edits a clip, not just generates one | Free at automation scale |
| Genuinely strong at: motion transfer, object swap, relight, reframe, upscale, 30 s directed takes | Reliable at: legible text, long-form continuity, unlimited automation |
| The right home for previs, swaps, format transfer and coverage | The right home for brand typography or frame-exact timing |
