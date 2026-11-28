# Production recipes — five builds, end to end

Scan date 2026-11-28. Each recipe names the seven jobs it uses, the budget, and the handoff points into this repo. All output is delivered by `bin/ai-video verify`.

## Recipe 1 — 30 s product ad, one hero shot

| Step | Job | Tool | Cost |
|---|---|---|---|
| 1 | Plate | Cinema Studio 4.0, 30 s, 9:16, native audio off | ~$6.20–13.90 |
| 2 | Variants | Genjutsu Object Swap ×4, product colour/setting | ≈$13.90 |
| 3 | Type | HyperFrames: price, brand, CTA in DOM | $0 render |
| 4 | Voice | ElevenLabs, one 30 s read | plan |
| 5 | Sound | one recorded transient per cut + bed | $0 |
| 6 | Ratios | Reframe to 1:1 and 16:9 for placements | ≈$10.40 |
| 7 | Measure | holdout on the best two variants | media budget |

**Budget:** ≈$30–38 production. **Why it works:** the only generated pixels are photographed product; every glyph is code. **Handoff:** plates land in `build/ad/assets/`, composition in `build/ad/film/`, gate via `seam-gate.mjs`.

## Recipe 2 — 90 s explainer with an avatar cold open

| Step | Job | Tool | Cost |
|---|---|---|---|
| 1 | Voice | ElevenLabs v4, one file per paragraph | plan |
| 2 | Avatar | HeyGen Avatar V, first 12 s only, waist-up, neutral BG | ≈$0.46 in-app |
| 3 | Graphics | HyperFrames or Remotion, 78 s of type + diagrams | $0 |
| 4 | Plates | 3 × 6 s B-roll, Omni 1.2 Flash, no text in frame | ≈$1.26 |
| 5 | Music | Stable Audio 3.0 instrumental, 95 s, loopable | $12/mo |
| 6 | SFX | recorded transients on the 11 cut points | $0 |
| 7 | QA | `kit.py qa`, lint, seam gate, transcript diff | $0 |

**Budget:** ≈$3 of generation + one month of audio subscriptions. **Why it works:** 87% of the runtime is free to re-render, so the 14th revision costs nothing.

## Recipe 3 — 8 shorts from a 40-minute podcast

| Step | Job | Tool | Cost |
|---|---|---|---|
| 1 | Transcript | whisper.cpp / `npx hyperframes transcribe`, word-level | $0 |
| 2 | Selection | mark 12 windows by transcript, keep 8 | $0 |
| 3 | Cut | `kit.py autocut --render` on the winning windows | $0 |
| 4 | Vertical | one 9:16 template, keyframed speaker crop | $0 |
| 5 | Captions | burned in from the same words file, `captions-overlay` rail | $0 |
| 6 | Brand | logo + lower third from tokens | $0 |
| 7 | Measure | 3 publish, 5 hold for the next test batch | media |

**Budget:** $0 in tools if you own the footage. A clipper would charge per minute of source and still hand back a proposal you must review. **Handoff:** `cut-plan.json` is the audit trail.

## Recipe 4 — recast a licensed ad for a new market

| Step | Job | Tool | Cost |
|---|---|---|---|
| 1 | Rights check | licence covers derivative recasting, talent release on file | $0 |
| 2 | Swap cast | Genjutsu Motion Transfer, 24 s source, 6 reference images | ≈$5.60 |
| 3 | Swap location | Editing Room "Change location", 2 segments | credits |
| 4 | Language | HeyGen translation, Speed, lip-synced | $0.81/min |
| 5 | Copy | new supers in code, new price card | $0 |
| 6 | Ratios | Reframe 9:16 + 1:1 | ≈$10.40 |
| 7 | Verify | frame-check the swapped faces at 100%, one pass each | $0 |

**Budget:** ≈$20 + translation. **Gate:** if the licence or release is missing, stop at step 1. This is the job most likely to create a legal problem and the one where "we can do it technically" is not the question.

## Recipe 5 — 3D previz that a director will revise

| Step | Job | Tool | Cost |
|---|---|---|---|
| 1 | Blockout | 3D Jutsu: objects, layout, camera, light → editable scene | credits |
| 2 | Review | Claude watches the contact sheet and critiques framing | tokens |
| 3 | Revise | edit objects in the scene, re-render only changed shots | credits |
| 4 | Camera | Cinema Studio 4.0 for the two photographic shots | ≈$4 |
| 5 | Sound | temp score + scratch VO (Grok Voice 3.0 at $0.08/min) | cents |
| 6 | Pitch | screen-record the Genie 4 walkthrough if a playable world helps | ≈$6/min |

**Budget:** variable, but the point is that **previs is editable** — the director changes a chair, not a generation. **Do not** use Genie 4 for anything that must be delivered: 120 s, 16:9 only, no resumption, watermarked.

## Cross-recipe QA gate

Every recipe ends here, no exceptions:

```bash
hyperframes lint build/<project>
node scripts/seam-gate.mjs verify --ledger build/<project>/ledger.json --project build/<project>
python3 pro-editor-kit/tools/kit.py qa build/<project>
./bin/ai-video verify
```

If a render is delivered without a passing `qa-report.json`, it is not delivered — it is a draft that happened to leave the building.

## Cost cheat sheet

| Deliverable | House way | All-generated equivalent |
|---|---|---|
| 30 s ad | ~$30–38 | ~$18–25 generated, then unreadable text in every frame |
| 90 s explainer | ~$3 generation | ~$36 |
| 8 shorts from a podcast | $0 | ~$5–20 in clipper minutes |
| Recast ad | ~$20 + translation | new shoot |
| 3D previz | credits, editable | full regeneration per note |
