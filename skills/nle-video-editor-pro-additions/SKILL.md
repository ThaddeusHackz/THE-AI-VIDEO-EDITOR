---
name: nle-video-editor-pro-additions
description: "Extensions to the NLE workflow for the region-level editing era: mask/change/move-area edits, subject-accurate background removal and alpha/black-matte export, region restyle and object swap as cut-ready pickups, native-audio shots, and the conform rules for bringing generated and region-edited material back into a real cut. Complements nle-video-editor-pro without changing it."
metadata:
  internal: true
---

# NLE additions: region edits, cutouts, generated pickups

`../nle-video-editor-pro/SKILL.md` covers tracks, J/L cuts, captions, LUFS and
encoding. This file covers what became possible when models learned to edit a
**region** instead of a whole frame, and where that work belongs in a real cut.

## 1. Region-level edits (mask / change / move)

FLUX 3.1 introduced mask area, change area and move object for stills; Seedance
2.5 and Kling 4.0 extended region editing to motion. Treat all of them as
**pickups**, not repairs.

| Operation | Use when | Do not use when |
| --- | --- | --- |
| Mask area | remove a logo, a stray cable, a reflection | the region moves for more than a second |
| Change area | swap a colour, a label, a surface | the new region must match a moving shadow |
| Move object | reposition a prop in a still | a hand is touching it |

Rules:

1. **Edit the plate, not the cut.** Region edits happen on the source before the
   clip enters the timeline. A region edit applied to a finished master changes
   every downstream grade.
2. **One region per pass.** Two overlapping masks produce seam artefacts that no
   grade can hide.
3. **Keep the original.** The unedited source stays on disk; the region edit is a
   new file with the edit logged (model, seed, region coordinates).
4. **Match the grain.** A clean region inside a grainy plate looks pasted. Match
   noise before you match colour.

## 2. Background removal and matte export

The standalone background remover tracks moving subjects in a single pass and
exports clean cutouts on black or alpha.

| Output | Use | Rule |
| --- | --- | --- |
| Alpha (ProRes 4444 / WebM VP9 α) | compositing in an NLE | check edge fringe against the *actual* background |
| Black matte | screen/add blending | requires a bright subject; verify no black in it |
| Luma matte | custom blending | export a paired matte, never a single frame |

Checks that catch most matte failures:

- **Hair and motion blur.** A hard edge on hair is the tell. Choose the model's
  soft-edge option for portraits.
- **Contact shadows.** Removing the subject also removes the shadow that proves
  they are standing on the floor. Re-add a shadow in comp.
- **Edge fringe.** Premultiplied mattes must be un-premultiplied before a colour
  grade, or the fringe darkens.

```bash
# Confirm the alpha really is alpha before you comp it
ffprobe -v error -select_streams v:0 -show_entries stream=pix_fmt,codec_name -of default=nw=1 cutout.mov
```

## 3. Generated pickups in a real cut

A generated shot is a pickup: it replaces or extends a moment, it does not become
the film.

1. **Cut the scene with real footage first.** The assembly defines the shots the
   pickup must match.
2. **Match the camera, not the style.** Focal length, height, and horizon must
   match the neighbouring shot; a beautiful pickup that breaks the axis is a
   defect.
3. **Record model, seed and references** in the shot document so the pickup can
   be regenerated (see `../supercomputer-workspace/SKILL.md`).
4. **Native audio is a trap.** A generation model that produces synchronised
   audio produces *some* synchronised audio. Mute it and mix in the scene's
   sound design unless the shot is a standalone.
5. **Cut on motion, both sides.** Generated shots often start and end at rest;
   trim into motion so the seam law holds.

## 4. Conform rules

| Situation | Conform |
| --- | --- |
| Mixed frame rates | conform to the project rate once, on the canvas (the editor does this) |
| Mixed resolutions | scale-to-cover then crop to the project frame; never letterbox mid-film |
| Mixed colour space | convert to Rec.709 on input; do not grade in a mismatch |
| HDR source | tone-map before the grade, then grade the SDR result |
| Variable frame rate (phone) | convert to constant rate before the cut, or audio drifts |

The editor's planner already forces the frame rate on the canvas; everything
else in that table is an input-side responsibility.

## 5. Motion-graphics placements that are not recipes

Not every overlay is a recipe. Title cards, lower thirds and captions are
editor-native; anything that needs a shader, a 3D scene or a particle system is
a plate:

| Overlay | Author as | Where it lands |
| --- | --- | --- |
| Kinetic type, cursor choreography | HyperFrames recipe | `add_motion` |
| Camera moves, 3D, particles | Remotion recipe | `add_motion` |
| Lower third, caption rail | Editor-native (`add_caption`, `set_captions`) | `OV1` / caption lane |
| Product/UI mock | Design file → plate | `add_motion` with a plate |
| Region-edited still | Region edit → plate | `add_clip` on an overlay track |

## 6. Audio additions

- **Dialogue from a voice model** is programme audio: normalise to −16 LUFS with
  the rest, do not ride it separately.
- **Ducking** (`set_volume` → `duck`) belongs on music, not on dialogue.
- **Room tone under generated dialogue** or the cut sounds like a slideshow.
- **Native generated audio** gets a listen before it gets a fader; if it carries
  a music bed nobody asked for, mute it and rebuild the scene.

## 7. Non-negotiables

1. **Region edits happen on the source, before the cut.**
2. **Every generated pickup records model + seed + references.**
3. **Un-premultiply before grading an alpha.**
4. **Mute unrequested native audio.**
5. **A matte is not done until the hair reads.**
