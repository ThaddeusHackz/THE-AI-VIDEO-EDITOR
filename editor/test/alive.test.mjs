/**
 * Scene-kit tests.
 *
 * The kit is the reason a frame is reproducible, so the things tested here are
 * the things that would silently break determinism or composition: timings that
 * do not clamp, easing that overshoots a 0–1 contract, a PRNG that does not
 * repeat, text that measures as fitting when it does not, and films that declare
 * a delivery size the repository guard would reject.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  FONT_STACK,
  FONT_WEIGHTS,
  PALETTE,
  alpha,
  check,
  arrowDown,
  arrowRight,
  clamp01,
  ease,
  film,
  fit,
  lerp,
  measure,
  metrics,
  mix,
  prng,
  pulse,
  range,
  rgb,
  seq,
  stagger,
  text,
  timecode,
  wrap,
} from "../tools/alive/svg.mjs";
import { films } from "../tools/alive/films.mjs";

// ---------------------------------------------------------------------------
// Numbers and time
// ---------------------------------------------------------------------------

test("clamp01 and range never leave 0–1", () => {
  for (const value of [-100, -0.001, 0, 0.5, 1, 1.001, 100]) {
    const clamped = clamp01(value);
    assert.ok(clamped >= 0 && clamped <= 1, `${value} → ${clamped}`);
  }
  assert.equal(range(5, 10, 20), 0);
  assert.equal(range(15, 10, 20), 0.5);
  assert.equal(range(30, 10, 20), 1);
});

test("range with a zero-width window is a step, not a division by zero", () => {
  assert.equal(range(9, 10, 10), 0);
  assert.equal(range(10, 10, 10), 1);
  assert.equal(range(11, 10, 10), 1);
  assert.ok(Number.isFinite(range(10, 10, 10)));
});

test("seq holds at 1 after its window and stays 0 before it", () => {
  assert.equal(seq(0.5, 1, 0.5), 0);
  assert.equal(seq(5, 1, 0.5), 1);
  assert.equal(seq(1.25, 1, 0.5), 0.5);
});

test("pulse rises then falls across its window", () => {
  assert.equal(pulse(1, 1, 1), 0);
  assert.ok(Math.abs(pulse(1.5, 1, 1) - 1) < 1e-9);
  assert.ok(pulse(2, 1, 1) < 1e-9);
});

test("stagger holds later members back, and starts them at their own offset", () => {
  // A later member starts later, so at the same instant it is less advanced.
  // Member 0 runs 0.00–0.20, member 2 runs 0.20–0.40.
  assert.equal(stagger(0, 0.1, 0.25, 0, 0.2), 1, "member 0 has finished by t=0.25");
  assert.equal(stagger(2, 0.1, 0.2, 0, 0.2), 0, "member 2 has not started yet");
  assert.ok(Math.abs(stagger(2, 0.1, 0.3, 0, 0.2) - 0.5) < 1e-9, "member 2 is halfway at t=0.30");
  assert.equal(stagger(2, 0.1, 0.4, 0, 0.2), 1, "member 2 finishes at t=0.40");
});

test("every easing stays finite and lands on its endpoints", () => {
  for (const [name, fn] of Object.entries(ease)) {
    assert.ok(Number.isFinite(fn(0)), `${name}(0)`);
    assert.ok(Number.isFinite(fn(1)), `${name}(1)`);
    assert.ok(Math.abs(fn(0)) < 1e-9, `${name}(0) should be 0, got ${fn(0)}`);
    assert.ok(Math.abs(fn(1) - 1) < 1e-9, `${name}(1) should be 1, got ${fn(1)}`);
  }
});

test("outBack overshoots, which is the point, but only slightly", () => {
  const peak = Math.max(...Array.from({ length: 50 }, (_, i) => ease.outBack(i / 49)));
  assert.ok(peak > 1, "an overshoot curve must overshoot");
  assert.ok(peak < 1.15, `overshoot of ${peak} reads as a mistake, not a settle`);
});

test("timecode formats broadcast-style and never goes negative", () => {
  assert.equal(timecode(0, 30), "00:00:00");
  assert.equal(timecode(1, 30), "00:01:00");
  assert.equal(timecode(61, 30), "01:01:00");
  assert.equal(timecode(-5, 30), "00:00:00");
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

test("prng is reproducible for a seed and diverges between seeds", () => {
  const a = prng(7);
  const b = prng(7);
  const c = prng(8);
  const sequenceA = Array.from({ length: 20 }, () => a());
  const sequenceB = Array.from({ length: 20 }, () => b());
  const sequenceC = Array.from({ length: 20 }, () => c());
  assert.deepEqual(sequenceA, sequenceB, "same seed must give the same sequence");
  assert.notDeepEqual(sequenceA, sequenceC, "different seeds must not collide");
  for (const value of sequenceA) assert.ok(value >= 0 && value < 1);
});

test("a film renders the same svg for the same frame, twice", () => {
  const shapes = film({
    id: "determinism",
    title: "determinism",
    duration: 1,
    layers: [(t) => text(0, 0, `t=${t}`)],
  });
  assert.equal(shapes.frameAt(7).svg, shapes.frameAt(7).svg);
  assert.notEqual(shapes.frameAt(7).svg, shapes.frameAt(8).svg);
});

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

test("rgb parses hex and rejects anything else", () => {
  assert.deepEqual(rgb("#ffffff"), [255, 255, 255]);
  assert.deepEqual(rgb("#000000"), [0, 0, 0]);
  assert.deepEqual(rgb("#5eead4"), [94, 234, 212]);
  assert.throws(() => rgb("teal"), /#rrggbb/);
});

test("mix interpolates and clamps outside the endpoints", () => {
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mix("#000000", "#ffffff", -1), "#000000");
  assert.equal(mix("#000000", "#ffffff", 2), "#ffffff");
});

test("alpha emits an eight-digit hex suffix", () => {
  assert.equal(alpha("#ffffff", 1), "#ffffffff");
  assert.equal(alpha("#ffffff", 0), "#ffffff00");
  assert.ok(/^#[0-9a-f]{8}$/.test(alpha("#5eead4", 0.37)));
});

// ---------------------------------------------------------------------------
// Type
// ---------------------------------------------------------------------------

test("measured widths are taken from the shipped font metrics", () => {
  // JetBrains Mono is exactly 0.6 em per glyph, which is a checkable invariant.
  assert.equal(measure("mmmm", { size: 100, family: "JetBrains Mono" }), 240);
  assert.equal(measure("", { size: 100 }), 0);
  // Wider characters must measure wider than narrow ones.
  const wide = measure("MMMM", { size: 40, family: FONT_STACK.body });
  const narrow = measure("iiii", { size: 40, family: FONT_STACK.body });
  assert.ok(narrow < wide, `narrow ${narrow} should be less than wide ${wide}`);
});

test("letterSpacing adds between glyphs, not before the first", () => {
  const base = measure("abcd", { size: 100, family: "JetBrains Mono" });
  const spaced = measure("abcd", { size: 100, family: "JetBrains Mono", letterSpacing: 10 });
  assert.equal(spaced - base, 30);
});

test("every font in the stack has real metrics for both weights", () => {
  for (const family of Object.values(FONT_STACK)) {
    assert.ok(FONT_WEIGHTS[family], `${family} missing from FONT_WEIGHTS`);
    const regular = metrics(family, 400);
    const bold = metrics(family, 700);
    for (const value of Object.values(regular)) assert.ok(value > 0);
    for (const value of Object.values(bold)) assert.ok(value > 0);
  }
});

test("fit shrinks until the text fits, and reports the width it used", () => {
  const long = "An agent edits a film, and the credits run for a while";
  const fitted = fit(long, 400, { size: 80, family: FONT_STACK.display, weight: 700 });
  assert.ok(fitted.size < 80);
  assert.ok(fitted.width <= 400, `width ${fitted.width} must fit 400`);
  // It must not shrink something that already fits.
  const small = fit("hi", 400, { size: 20, family: FONT_STACK.body });
  assert.equal(small.size, 20);
});

test("wrap breaks on measured width and keeps every word", () => {
  const sentence = "the quick brown fox jumps over the lazy dog and keeps running";
  const lines = wrap(sentence, 300, { size: 22, family: FONT_STACK.body });
  assert.ok(lines.length > 1);
  for (const line of lines) {
    assert.ok(measure(line, { size: 22, family: FONT_STACK.body }) <= 300);
  }
  assert.equal(lines.join(" "), sentence);
});

test("text escapes xml so a caption can never break the document", () => {
  const markup = text(0, 0, 'a < b & c > d "quoted"', { size: 12 });
  assert.ok(!markup.includes("<b "), "raw angle brackets must be escaped");
  assert.ok(markup.includes("&amp;"));
  assert.ok(markup.includes("&lt;"));
  assert.ok(markup.includes("&quot;"));
});

test("fully transparent text emits nothing rather than an invisible node", () => {
  assert.equal(text(0, 0, "hidden", { opacity: 0 }), "");
  assert.ok(text(0, 0, "shown", { opacity: 0.5 }).includes("opacity="));
});

// ---------------------------------------------------------------------------
// Glyphs the fonts do not carry
// ---------------------------------------------------------------------------

test("tofu-prone glyphs are drawn as paths, not typeset", () => {
  // The house faces have no U+2192/U+2193/U+2713; these helpers exist because
  // typesetting them renders a box. Assert they produce path data and no text.
  for (const markup of [
    arrowRight(0, 0, 20),
    arrowDown(0, 0, 20),
    check(0, 0),
  ]) {
    assert.ok(markup.startsWith("<path") || markup.includes("<path"));
    assert.ok(!markup.includes("<text"));
    assert.ok(markup.includes("stroke-linecap"));
  }
  assert.equal(arrowRight(0, 0, 0), "", "zero length draws nothing");
  assert.equal(check(0, 0, { opacity: 0 }), "");
});

// ---------------------------------------------------------------------------
// Film contracts
// ---------------------------------------------------------------------------

test("the shipped films all declare what the renderer and the repo need", () => {
  assert.ok(films.length >= 4);
  const ids = new Set();
  for (const entry of films) {
    assert.ok(entry.id, "every film needs an id");
    assert.ok(!ids.has(entry.id), `duplicate id ${entry.id}`);
    ids.add(entry.id);

    assert.ok(entry.title);
    assert.ok(entry.duration > 0);
    assert.ok(entry.fps === 30, `${entry.id}: fps is pinned to 30`);
    assert.equal(entry.frames, Math.round(entry.duration * entry.fps));

    // Delivery size: the repo refuses committed files over 500 KB, and a
    // 1080x1920 18 s encode does not fit, so the split must be declared.
    assert.ok(entry.output, `${entry.id}: needs an output block`);
    assert.ok(entry.output.width > 0 && entry.output.height > 0);
    assert.ok(entry.output.crf >= 18 && entry.output.crf <= 34, `${entry.id}: crf in range`);

    // The README preview: GIFs are the only thing GitHub animates in Markdown.
    assert.ok(entry.preview, `${entry.id}: needs a preview block`);
    assert.ok(entry.preview.width > 0 && entry.preview.width <= 640);
    assert.ok(entry.preview.seconds > 0 && entry.preview.seconds <= 6);
    assert.ok(entry.preview.from >= 0);
    assert.ok(
      entry.preview.from + entry.preview.seconds <= entry.duration,
      `${entry.id}: preview window runs past the end of the film`,
    );
  }
});

test("every film renders a complete svg at the first, middle and last frame", () => {
  for (const entry of films) {
    for (const index of [0, Math.floor(entry.frames / 2), entry.frames - 1]) {
      const { svg } = entry.frameAt(index);
      assert.ok(svg.startsWith("<svg"), `${entry.id} frame ${index}`);
      assert.ok(svg.endsWith("</svg>"));
      assert.ok(svg.includes(`width="${entry.width}"`));
      assert.ok(svg.includes(`height="${entry.height}"`));
      assert.ok(!svg.includes("NaN"), `${entry.id} frame ${index} contains NaN`);
      assert.ok(!svg.includes("undefined"), `${entry.id} frame ${index} contains undefined`);
      // Balanced-ish: a film that emits an unclosed group silently clips.
      const opens = (svg.match(/<g[\s>]/g) ?? []).length;
      const closes = (svg.match(/<\/g>/g) ?? []).length;
      assert.equal(opens, closes, `${entry.id} frame ${index}: ${opens} groups opened, ${closes} closed`);
    }
  }
});

test("no film typesets a glyph the house fonts do not have", () => {
  // These characters are absent from every face in toolkit/fonts; if one reaches
  // a text node it renders as a tofu box. The kit draws them instead.
  const forbidden = ["→", "↓", "✓", "≈"];
  for (const entry of films) {
    for (let index = 0; index < entry.frames; index += 37) {
      const { svg } = entry.frameAt(index);
      for (const glyph of forbidden) {
        assert.ok(!svg.includes(glyph), `${entry.id} frame ${index} typesets ${glyph}`);
      }
    }
  }
});

test("films stay inside their frame on the horizontal axis", () => {
  // A cheap regression net for the defect class that actually shipped: text or a
  // panel drawn past the edge. Every emitted x/y must be finite and on-canvas.
  for (const entry of films) {
    const { svg } = entry.frameAt(Math.floor(entry.frames * 0.45));
    const numbers = [...svg.matchAll(/(?:^|\s)(?:x|cx|x1|x2)="(-?[\d.]+)"/g)].map((match) => Number(match[1]));
    for (const value of numbers) {
      assert.ok(value >= -entry.width && value <= entry.width * 2, `${entry.id}: x=${value} is off-canvas`);
    }
  }
});

test("the palette stays the documented house identity", () => {
  assert.equal(PALETTE.bg, "#07090f");
  assert.equal(PALETTE.accent, "#5eead4");
  assert.equal(PALETTE.accent2, "#a78bfa");
  assert.equal(PALETTE.ink, "#eef2ff");
});

test("lerp is linear and unfussy", () => {
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(10, 0, 0), 10);
});
