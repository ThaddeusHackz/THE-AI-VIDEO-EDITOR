# Job 7 — tracking which cuts actually convert

Scan date 2026-11-28. This is the job most video pipelines skip, and the one that decides whether the other six were worth doing.

## 1. The measurement ladder

| Method | What it answers | Weakness |
|---|---|---|
| **Platform-reported metrics** (Meta/TikTok Ads Manager) | per-ad CTR, hook rate, CPA | blends creative and audience effects; no cross-channel view |
| **Last-click attribution** | which ad got the final click | **actively wrong above ~20 variants** — over-credits retargeting, under-credits the hook that started consideration |
| **Multi-touch attribution (MTA)** — Northbeam, Triple Whale, Rockerbox, Cometly | credit distributed across the journey, creative-level | probabilistic, not experimental; good for tracking, not proof |
| **Holdout / lift study** — Meta Conversion Lift, TikTok Lift, geo tests via Measured or iSpot | **incremental** conversions caused by the creative | needs budget and time; the only method that proves causation |
| **Pre-launch prediction** — Dragonfly AI, Memorable, Incivus, Kantar LINK AI | attention, emotion, predicted CTR before spend | modelled, not measured; useful as a tie-breaker |

**The house position:** run one holdout per format per quarter to calibrate, then use MTA or platform data for day-to-day decisions. Never optimise a 20-variant program on last-click.

## 2. Creative-level metrics that survive scrutiny

| Metric | Definition | Rough bands for short-form video on Meta/TikTok |
|---|---|---|
| **Hook rate** | 3-second views ÷ impressions | <25% poor · 25–35% average · 35–45% strong · >45% exceptional |
| **Thumbstop ratio** | same as hook rate, used by TikTok-native teams | treat as directional; swings by category |
| **Hold rate** | average watch time ÷ length | use *your* baseline, not a published one |
| **CPA by variant** | spend ÷ conversions, per creative | the number that pays for the shoot |
| **Fatigue date** | day frequency-corrected CTR drops below baseline | flag at detect, not after the drop |

Bands are orientation, not law. The only defensible comparison is a variant against your own previous batch.

## 3. The variant naming scheme that makes analysis possible

Every rendered file carries its own experiment labels:

```text
<brand>_<concept>_<hook>_<length>_<ratio>_<v>.<ext>
acme_launch_h1-question_15s_9x16_v3.mp4
        │       │         │    │    └ revision of the same cell
        │       │         │    └ aspect (9x16 / 1x1 / 16x9)
        │       │         └ duration bucket
        │       └ hook family (h1 question, h2 stat, h3 demo, h4 testimonial)
        └ the single idea being tested
```

With that scheme, `airbyte`/`Supermetrics`/`Funnel.io` can roll creative data into BigQuery and you can compute **pattern-level CPA** — the table that shows "h2 stat hooks beat h1 question hooks by 31% on CPA" instead of "ad 7 did well".

## 4. Test design that produces a decision

```text
Phase 1 — hook (weeks 1–2):   hold script, avatar and CTA constant. 4–6 variants, different first 3–5 s.
Phase 2 — body (weeks 3–4):   keep the winning hook. Vary the proof: demo, stat, testimonial.
Phase 3 — close (week 5+):    keep hook + proof. Vary CTA and end card.
```

One variable per phase. Four to six variants per pattern per week; one variant per insight is anecdote farming.

**Do not run creative tests inside Advantage+ or Performance Max** if you need to attribute creative decisions — both recombine assets dynamically and make single-variant attribution impossible. Use standard campaigns with controlled delivery.

## 5. Connecting video work to revenue

```text
render  →  file name carries the experiment cell
publish →  ad platform + a UTM/tracking template per cell
collect →  platform API + MTA into a warehouse (single conversion definition everywhere)
join    →  creative cell  ⋈  spend  ⋈  revenue
decide  →  pattern table, ranked by cost per incremental conversion
feed    →  the winning cell becomes next week's template in HyperFrames
```

The last arrow is the one this repo can actually automate: once a cell wins, its composition becomes a parameterised template, and new variants cost **render time, not production time**.

## 6. Tools

| Layer | Tools | Entry price |
|---|---|---|
| Native | Meta Ads Manager, TikTok Ads Manager + Creative Center, Google Ads | free |
| Creative analytics | Segwise, Motion, Madgicx, Triple Whale Creative Cockpit, Superads, VidMob, CreativeX, Hawky | ~$125–750/mo |
| MTA | Northbeam, Triple Whale, Rockerbox, Cometly | $129–1,000+/mo |
| Incrementality | Meta/TikTok lift studies, Measured, iSpot | spend-gated |
| Pre-launch prediction | Dragonfly AI, Memorable, Incivus, Kantar LINK AI | quoted |
| Agent-integrated loop | Superscale AI, Omneky (generate → publish → score → iterate) | free tier / enterprise |

## 7. Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| "The AI video didn't work" | no control, no holdout | run a matched-cell test before crediting or blaming the creative |
| Retargeting looks like the hero | last-click | switch to MTA or lift for the decision |
| Nothing is learnable | every variant changed 4 things | one variable per cell |
| Winners cannot be remade | no template | promote the winning cell into code |
| Numbers do not reconcile | two conversion definitions | one north-star event, defined once, used everywhere |
