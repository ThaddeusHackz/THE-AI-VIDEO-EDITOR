---
name: mangaka-panels
description: "Comic and manga page construction with character and location consistency: panel grids and reading flow, page-turn and gutter timing, balloon placement and lettering, reference-image locking for recurring cast and sets, multi-chapter continuity bibles, and the conversion from a panel page to a timed motion clip. Use for Mangaka-style multi-chapter comic creation, comic-to-video, or any panel work where the same character must survive forty pages."
metadata:
  internal: true
---

# Mangaka — panels, lettering, continuity

Mangaka generates multi-chapter comics, writes scripts, and keeps characters and
locations consistent across panels using reference images and templates. The
craft rules below are what makes those outputs a comic rather than a pile of
consistent drawings.

## 1. The page is a clock

A reader's eye does not scan a page; it walks a path. Design the walk.

| Grid | Cells | Reads as | Use |
| --- | --- | --- | --- |
| 4-koma | 4 stacked | beat, beat, beat, punchline | humour, social |
| 2×2 | 4 | equal weight, argument | dialogue exchange |
| 2×3 | 6 | standard serialisation rhythm | chapter pages |
| 3×3 | 9 | dense, eventful | information-dense pages |
| 1 wide + 3 | 4 | establishing, then detail | location turns |

Rules:

1. **Right-to-left or left-to-right is a decision, made once.** Mixed direction
   is the single most common cause of a page that "reads wrong".
2. **Reading order is top→bottom, then against the binding.** Vertical gutters
   carry more weight than horizontal ones; a wide vertical gutter splits a page
   into two acts.
3. **Panel size is emphasis, not decoration.** The panel that must hurt is the
   one with the least in it and the most space.
4. **The page turn is a beat.** Whatever is on the right-hand page before the
   turn must not resolve; the left-hand page after it must.

## 2. Gutters are time

| Gutter | Duration felt | Use |
| --- | --- | --- |
| 4–6 mm | continuous | within one action |
| 8–10 mm | a beat | between exchanges |
| 14–20 mm | a held pause | before a reveal |
| Bleed (none) | instantaneous | impact, a shout |

When a page becomes a motion clip, gutter width becomes time in seconds: roughly
**1 mm ≈ 0.04 s**. That mapping is the whole trick of comic-to-video — the
page already contains the timing; you are not inventing it.

## 3. Camera language in panels

A panel is a shot. Use the same vocabulary as
`../cinema-studio-4-camera-craft/SKILL.md`:

- **Establishing** — wide, horizon locked, subject small.
- **Medium** — the workhorse; two people, readable faces.
- **Close** — reaction; background can die.
- **Extreme close** — a detail that carries meaning (an eye, a hand, a word).
- **Silhouette** — withheld information.

Never open a chapter with a close-up of an unestablished character. The reader
has no one to attach it to.

## 4. Lettering

| Element | Rule |
| --- | --- |
| Balloon tail | Points at the speaker's mouth, never at the body |
| Balloon order | Top-to-bottom, then binding direction; never zig-zag |
| Shout | Spiked balloon, **never** all caps *and* italics *and* bold together |
| Whisper | Dotted border, smaller text, same weight |
| Thought | Cloud or bracket, distinct from speech |
| Caption box | Narration only; no dialogue sneaks into a box |
| SFX | Drawn as art, not typed as text |

Type rules that survive any style: one family per voice register (narration,
dialogue, SFX), minimum 8 pt at print size, maximum ~12 words per balloon, and
never let a balloon cover a face or the panel's focal point.

## 5. Continuity locks (the part that breaks at scale)

A character is a document, not a memory:

```json
{
  "id": "char_ama",
  "referenceImages": ["refs/ama/front.png", "refs/ama/three-quarter.png"],
  "invariants": ["short coiled hair", "left eyebrow scar", "olive overshirt"],
  "variables": ["pose", "expression", "lighting"],
  "avoid": ["hat", "glasses", "red clothing"]
}
```

Rules:

1. **Two references minimum.** One reference is a suggestion.
2. **`invariants` vs `variables`.** Lock the invariants; let the variables move.
   Locking a pose across forty pages produces a mannequin.
3. **`avoid` is not optional.** Models drift toward what they are not told to
   avoid.
4. **Locations get the same treatment** — a plan, a façade, a room, with a
   consistent light direction and furniture layout.

For a chaptered work, keep a **continuity bible**: one file per character and
location, versioned with the chapter that last changed it. Every new chapter
reads the bible before it generates a panel.

## 6. Chapter structure

A serialised chapter has a shape, and it is not a short story:

```text
1. Cold open      — a question, no context             (1-2 pages)
2. Establish      — who, where, what is at stake       (2-3 pages)
3. Escalate       — the obstacle acquires teeth        (4-6 pages)
4. Turn           — someone learns something           (2-3 pages)
5. Cliffhanger    — the question changes shape         (1 page)
```

End on the cliffhanger, not after it. A resolved chapter has no reason to be
opened again.

## 7. Page → motion clip

To use a page in a film:

1. **Slice** each panel to its own layer, keeping the gutter as padding.
2. **Time the panels** by gutter width (1 mm ≈ 0.04 s) and balloon word count
   (≈ 0.35 s per word).
3. **Animate the camera, not the drawings** — a slow push inside a panel reads as
   motion; a wobbling drawing reads as a mistake.
4. **Reveal in reading order**, never all at once.
5. **Hold the final panel** at least one beat, or the clip ends before the joke.

Author it as a recipe clip so the timing stays editable:

```json
{ "name": "add_motion", "arguments": {
    "session": "chapter-1",
    "recipe": "comic-panel",
    "start": 0,
    "duration": 8.5,
    "params": { "page": "pages/ch01-p04.png", "reading": "right-to-left", "gutterSeconds": 0.4 }
  } }
```

## 8. QA a page

- Read it at thumbnail size: does the eye still walk the intended path?
- Cover the balloons: is the sequence still legible?
- Check every face against the continuity bible.
- Check that no balloon tail points at a crowd.
- Read the page's dialogue aloud: if it needs two breaths per balloon, split it.

## 9. Non-negotiables

1. **One reading direction, decided once.**
2. **A character with one reference is not locked.** Two, or it drifts.
3. **No dialogue in a caption box.**
4. **The page turn is a beat; do not resolve before it.**
5. **Consent and licence.** Real people, real brands and existing characters
   need rights; generated likenesses need a release.
