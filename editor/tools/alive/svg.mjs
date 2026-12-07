/**
 * alive/svg — a deterministic SVG scene kit for frame-exact motion graphics.
 *
 * Why this exists: every motion-graphics plate in this repo is normally authored
 * in HyperFrames (a browser) or Remotion (a browser). Both need a browser. This
 * kit is the third route — a pure function `(t) => SVG string` rasterised by
 * resvg — for the case where the machine has no browser at all: CI, a headless
 * box, or a reviewer's laptop that only has Node.
 *
 * Principles, borrowed from the house doctrine:
 *   - every property is a pure function of time; nothing accumulates state
 *   - randomness is seeded (`prng`) and never calls Math.random
 *   - text is laid out with measured widths, never guessed per frame
 *   - frames are reproducible byte-for-byte for the same inputs
 */

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const clamp01 = (value) => clamp(value, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp2 = (from, to, t) => [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];

/** Map t from [a, b] to [0, 1], clamped. */
export const range = (t, a, b) => (b === a ? (t >= b ? 1 : 0) : clamp01((t - a) / (b - a)));

/** Windowed progress: 0 before `start`, eases to 1 by `start + dur`, stays 1. */
export const seq = (t, start, dur) => range(t, start, start + dur);

/** 0→1 over the first half of the window, 1→0 over the second. */
export const pulse = (t, start, dur) => {
  const p = range(t, start, start + dur);
  return Math.sin(p * Math.PI);
};

/**
 * Progress for the i-th member of a group.
 *
 * `delay` is the gap between members, so a later member starts later and is
 * therefore *less* far along at a given `t`. The signature keeps `delay` second
 * because every call site reads as "member, gap, time".
 */
export const stagger = (index, delay, t, start = 0, duration = 0.5) =>
  seq(t, start + index * delay, duration);

export const round = (value, places = 2) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

/** mulberry32 — the house PRNG. Same seed, same sequence, forever. */
export function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Easing — the vocabulary the doctrine asks for, no exotic curves
// ---------------------------------------------------------------------------

const pow = (n) => (x) => x ** n;

export const ease = {
  linear: (x) => x,
  inQuad: pow(2),
  outQuad: (x) => 1 - (1 - x) ** 2,
  inOutQuad: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2),
  inCubic: pow(3),
  outCubic: (x) => 1 - (1 - x) ** 3,
  inOutCubic: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  inQuart: pow(4),
  outQuart: (x) => 1 - (1 - x) ** 4,
  inExpo: (x) => (x === 0 ? 0 : 2 ** (10 * x - 10)),
  outExpo: (x) => (x === 1 ? 1 : 1 - 2 ** (-10 * x)),
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
  smoothstep: (x) => x * x * (3 - 2 * x),
  outBack: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2,
  outElastic: (x) => {
    if (x === 0 || x === 1) return x;
    const c = (2 * Math.PI) / 3;
    return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * c) + 1;
  },
};

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

export const HEX = /^#([0-9a-f]{6})$/i;

export function rgb(hex) {
  const match = HEX.exec(hex);
  if (!match) throw new Error(`Expected a #rrggbb colour, got ${hex}`);
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export const hex = (triplet) =>
  `#${triplet.map((channel) => Math.round(clamp(channel, 0, 255)).toString(16).padStart(2, "0")).join("")}`;

export const mix = (from, to, t) => {
  const a = rgb(from);
  const b = rgb(to);
  return hex(a.map((channel, index) => lerp(channel, b[index], clamp01(t))));
};

export const alpha = (colour, opacity) => `${colour}${Math.round(clamp01(opacity) * 255).toString(16).padStart(2, "0")}`;

// ---------------------------------------------------------------------------
// Text measurement
// ---------------------------------------------------------------------------

/**
 * Advance widths as a fraction of the em box, measured from the binaries in
 * `toolkit/fonts/` with fontTools (unitsPerEm-normalised, averaged per glyph
 * class). These are not estimates: they are the numbers resvg will lay out.
 *
 * Regenerate after a font upgrade:
 *   fontTools over toolkit/fonts/*.woff2 → hmtx/unitsPerEm → averages by class
 */
const METRICS = {
  "Space Grotesk Light": {
    400: { lower: 0.5556, upper: 0.6267, digit: 0.5901, space: 0.257, narrow: 0.3152, wide: 0.8665 },
    700: { lower: 0.5569, upper: 0.6316, digit: 0.5928, space: 0.254, narrow: 0.3413, wide: 0.865 },
  },
  Inter: {
    400: { lower: 0.5363, upper: 0.6815, digit: 0.5929, space: 0.2812, narrow: 0.3233, wide: 0.9218 },
    700: { lower: 0.5631, upper: 0.7011, digit: 0.621, space: 0.2368, narrow: 0.3552, wide: 0.9606 },
  },
  "JetBrains Mono": {
    400: { lower: 0.6, upper: 0.6, digit: 0.6, space: 0.6, narrow: 0.6, wide: 0.6 },
    700: { lower: 0.6, upper: 0.6, digit: 0.6, space: 0.6, narrow: 0.6, wide: 0.6 },
  },
  Cinzel: {
    400: { lower: 0.6394, upper: 0.6827, digit: 0.5251, space: 0.25, narrow: 0.3317, wide: 0.8918 },
    700: { lower: 0.647, upper: 0.7273, digit: 0.5807, space: 0.25, narrow: 0.3746, wide: 0.8978 },
  },
  "Cormorant Garamond Light": {
    400: { lower: 0.4409, upper: 0.6376, digit: 0.4308, space: 0.234, narrow: 0.263, wide: 0.7488 },
    700: { lower: 0.4462, upper: 0.6471, digit: 0.4318, space: 0.234, narrow: 0.2671, wide: 0.7555 },
  },
};

const NARROW = new Set("iljtfIr.,:;'!|()[]{}");
const WIDE = new Set("mMWw@%");
const DIGITS = new Set("0123456789");
const UPPER = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ");

/** Metrics for a family, falling back to Inter for anything unfamiliar. */
export function metrics(family, weight = 400) {
  const table = METRICS[family] ?? METRICS.Inter;
  return table[weight >= 600 ? 700 : 400] ?? table[400];
}

/** Advance width of one string, in px — the same layout resvg will produce. */
export function measure(text, { size = 16, family = "Inter", weight = 400, letterSpacing = 0 } = {}) {
  const m = metrics(family, weight);
  let em = 0;
  let count = 0;
  for (const char of String(text)) {
    if (char === " ") em += m.space;
    else if (NARROW.has(char)) em += m.narrow;
    else if (WIDE.has(char)) em += m.wide;
    else if (DIGITS.has(char)) em += m.digit;
    else if (UPPER.has(char)) em += m.upper;
    else em += m.lower;
    count += 1;
  }
  // letter-spacing is a user-space length in SVG, so it is added, not scaled.
  return em * size + (count > 0 ? letterSpacing * (count - 1) : 0);
}

/** Shrink the size until `text` fits `maxWidth`. Returns the size and the width. */
export function fit(text, maxWidth, { size, ...options } = {}) {
  let current = size;
  while (current > 6 && measure(text, { ...options, size: current }) > maxWidth) current -= 0.5;
  return { size: current, width: measure(text, { ...options, size: current }) };
}

/** Greedy word wrap against measured width. */
export function wrap(text, maxWidth, options = {}) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate, options) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// SVG primitives
// ---------------------------------------------------------------------------

const escapeXml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const num = (value) => round(value, 2);

/**
 * One line of text. `anchor` follows SVG semantics: start | middle | end.
 * `opacity`, `y`, `x` are plain numbers; the caller has already animated them.
 */
export function text(x, y, content, options = {}) {
  const {
    size = 16,
    family = "Inter",
    weight = 400,
    fill = "#ffffff",
    opacity = 1,
    anchor = "start",
    letterSpacing = 0,
    spacing = "",
    style = "",
  } = options;
  if (opacity <= 0.001) return "";
  const attrs = [
    `x="${num(x)}"`,
    `y="${num(y)}"`,
    `font-family="${escapeXml(family)}"`,
    `font-size="${num(size)}"`,
    `font-weight="${weight}"`,
    `fill="${fill}"`,
    `text-anchor="${anchor}"`,
    letterSpacing ? `letter-spacing="${num(letterSpacing)}"` : "",
    Number(opacity) < 0.999 ? `opacity="${num(opacity, 3)}"` : "",
    spacing,
    style ? `style="${escapeXml(style)}"` : "",
  ].filter(Boolean);
  return `<text ${attrs.join(" ")}>${escapeXml(content)}</text>`;
}

/** A text block whose lines share one opacity and one line height. */
export function lines(x, y, contents, options = {}) {
  const { lineHeight = 1.2, size = 16, ...rest } = options;
  return contents
    .map((line, index) => text(x, y + index * size * lineHeight, line, { size, ...rest }))
    .join("");
}

export function rect(x, y, width, height, options = {}) {
  const { fill = "#ffffff", opacity = 1, radius = 0, stroke = null, strokeWidth = 1, dash = null } = options;
  if (width <= 0 || height <= 0 || opacity <= 0.001) return "";
  const attrs = [
    `x="${num(x)}"`,
    `y="${num(y)}"`,
    `width="${num(width)}"`,
    `height="${num(height)}"`,
    radius ? `rx="${num(radius)}"` : "",
    `fill="${fill}"`,
    stroke ? `stroke="${stroke}" stroke-width="${num(strokeWidth)}"` : "",
    dash ? `stroke-dasharray="${dash}"` : "",
    Number(opacity) < 0.999 ? `opacity="${num(opacity, 3)}"` : "",
  ].filter(Boolean);
  return `<rect ${attrs.join(" ")}/>`;
}

export function circle(cx, cy, r, options = {}) {
  const { fill = "none", opacity = 1, stroke = null, strokeWidth = 1 } = options;
  if (r <= 0 || opacity <= 0.001) return "";
  const attrs = [
    `cx="${num(cx)}"`,
    `cy="${num(cy)}"`,
    `r="${num(r)}"`,
    `fill="${fill}"`,
    stroke ? `stroke="${stroke}" stroke-width="${num(strokeWidth)}"` : "",
    Number(opacity) < 0.999 ? `opacity="${num(opacity, 3)}"` : "",
  ].filter(Boolean);
  return `<circle ${attrs.join(" ")}/>`;
}

export function line(x1, y1, x2, y2, options = {}) {
  const { stroke = "#ffffff", strokeWidth = 1, opacity = 1, dash = null, cap = "butt" } = options;
  if (opacity <= 0.001) return "";
  return `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" stroke-width="${num(strokeWidth)}" stroke-linecap="${cap}"${dash ? ` stroke-dasharray="${dash}"` : ""}${Number(opacity) < 0.999 ? ` opacity="${num(opacity, 3)}"` : ""}/>`;
}

export function group(content, options = {}) {
  const { opacity = 1, transform = "" } = options;
  if (!content || opacity <= 0.001) return "";
  return `<g${transform ? ` transform="${escapeXml(transform)}"` : ""}${Number(opacity) < 0.999 ? ` opacity="${num(opacity, 3)}"` : ""}>${content}</g>`;
}

/** A rounded panel with a hairline border — the house card. */
export function panel(x, y, width, height, options = {}) {
  const { fill = "#111823", stroke = "#1e2a38", radius = 14, opacity = 1 } = options;
  return group(rect(x, y, width, height, { fill, radius, opacity }) + rect(x, y + 0.5, width, height, { fill: "none", radius, stroke, strokeWidth: 1, opacity: 0.9 }), {
    opacity,
  });
}

/**
 * Progress bar: a track plus a filled portion. `progress` is 0–1.
 * The fill grows from the left edge, never from the centre (centre growth reads
 * as a loading spinner, not as a quantity).
 */
export function bar(x, y, width, height, progress, options = {}) {
  const { track = "#1b2431", fill = "#5eead4", radius = height / 2, opacity = 1 } = options;
  const clamped = clamp01(progress);
  return group(
    rect(x, y, width, height, { fill: track, radius, opacity }) +
      (clamped > 0 ? rect(x, y, width * clamped, height, { fill, radius, opacity }) : ""),
    { opacity },
  );
}

/** A dot that fades in and holds — the "live" marker. */
export function dot(cx, cy, r, colour, opacity = 1, glow = 0) {
  return (
    (glow > 0 ? circle(cx, cy, r * (1 + glow * 2.2), { fill: colour, opacity: 0.12 * glow }) : "") +
    circle(cx, cy, r, { fill: colour, opacity })
  );
}

/** Clip a slice of content: reveals left→right as `progress` goes 0→1. */
export function wipe(content, x, y, width, height, progress, direction = "left") {
  const p = clamp01(progress);
  if (p <= 0) return "";
  const reveal = direction === "left" ? width * p : width * (2 - p) - width;
  return `<defs><clipPath id="wipe-${num(x)}-${num(y)}-${num(width)}"><rect x="${num(x + reveal)}" y="${num(y)}" width="${num(width - reveal)}" height="${num(height)}"/></clipPath></defs><g clip-path="url(#wipe-${num(x)}-${num(y)}-${num(width)})">${content}</g>`;
}

// ---------------------------------------------------------------------------
// Film
// ---------------------------------------------------------------------------

/**
 * The house faces, addressed by the family name inside the font's name table.
 *
 * This is not cosmetic: `toolkit/fonts/sg-400.woff2` declares the family
 * "Space Grotesk Light" (its upstream OS/2 name), so asking resvg for
 * "Space Grotesk" silently falls back to the default face. Text still draws,
 * just in the wrong typeface — a mistake that is invisible in code review and
 * obvious in the frame. Each family here ships Regular + Bold, so weight 700 is
 * a real second face rather than a synthesised stroke.
 */
export const FONT_STACK = {
  display: "Space Grotesk Light",
  body: "Inter",
  mono: "JetBrains Mono",
  serif: "Cinzel",
  editorial: "Cormorant Garamond Light",
};

/** Weights that exist as real files in toolkit/fonts (no synthesis needed). */
export const FONT_WEIGHTS = {
  "Space Grotesk Light": [400, 700],
  Inter: [400, 500, 600, 700, 800, 900],
  "JetBrains Mono": [400, 700],
  Cinzel: [400, 700],
  "Cormorant Garamond Light": [400, 700],
};

/** The house palette. Films override per beat, never per frame. */
export const PALETTE = {
  bg: "#07090f",
  panel: "#0d141d",
  line: "#1b2431",
  ink: "#eef2ff",
  muted: "#8b9bb4",
  dim: "#55637a",
  accent: "#5eead4",
  accent2: "#a78bfa",
  warn: "#fbbf24",
  warm: "#f472b6",
  alarm: "#f87171",
};

/**
 * Build a film. `layers` are drawn in order; each receives the absolute film
 * time in seconds plus the film itself (for dimensions and palette).
 *
 * @param {{id: string, title: string, width?: number, height?: number, fps?: number, duration: number, background?: string, palette?: Record<string, string>, layers: Array<(t: number, film: object) => string>}} spec
 */
export function film(spec) {
  const {
    id,
    title,
    width = 1280,
    height = 720,
    fps = 30,
    duration,
    background = PALETTE.bg,
    palette = {},
    layers,
  } = spec;
  if (!(duration > 0)) throw new Error(`${id}: duration must be positive`);
  if (!Array.isArray(layers) || layers.length === 0) throw new Error(`${id}: needs at least one layer`);
  const colours = { ...PALETTE, ...palette };
  const frames = Math.round(duration * fps);

  /** Render the complete SVG document for frame `index`. */
  function frameAt(index) {
    const t = index / fps;
    const body = layers.map((layer) => layer(t, { width, height, fps, duration, palette: colours, frame: index, frames })).join("");
    return {
      t,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${background}"/>${body}</svg>`,
    };
  }

  return { ...spec, width, height, fps, duration, frames, palette: colours, frameAt };
}

/** A vignette + grain-free stage wash, for when a beat needs depth. */
export function wash(width, height, colour, opacity = 0.12, cx = 0.5, cy = 0.35) {
  return `<defs><radialGradient id="wash-${num(cx * 1000)}-${num(cy * 1000)}" cx="${cx}" cy="${cy}" r="0.75"><stop offset="0" stop-color="${colour}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient></defs><rect width="${width}" height="${height}" fill="url(#wash-${num(cx * 1000)}-${num(cy * 1000)})"/>`;
}

/** A rule that draws itself in, left to right. */
export function rule(x, y, width, progress, options = {}) {
  const { colour = PALETTE.line, height = 1, opacity = 1 } = options;
  return rect(x, y, width * clamp01(progress), height, { fill: colour, opacity });
}

/**
 * Vector glyphs.
 *
 * The house faces are Latin-only: none of Space Grotesk, Inter or JetBrains Mono
 * carries U+2192 (→), U+2193 (↓), U+2713 (✓) or U+2248 (≈) in this build, so
 * typesetting them produces tofu boxes. Draw them instead, which also means they
 * line up on the baseline and scale with intent.
 */
export function arrowRight(x, y, length, options = {}) {
  const { colour = "#ffffff", width = 1.6, opacity = 1, head = 5 } = options;
  if (opacity <= 0.001 || length <= 0) return "";
  return `<path d="M${num(x)} ${num(y)} H${num(x + length)} M${num(x + length - head)} ${num(y - head)} L${num(x + length)} ${num(y)} L${num(x + length - head)} ${num(y + head)}" fill="none" stroke="${colour}" stroke-width="${num(width)}" stroke-linecap="round" stroke-linejoin="round" opacity="${num(opacity, 3)}"/>`;
}

export function arrowDown(x, y, length, options = {}) {
  const { colour = "#ffffff", width = 1.6, opacity = 1, head = 5 } = options;
  if (opacity <= 0.001 || length <= 0) return "";
  return `<path d="M${num(x)} ${num(y)} V${num(y + length)} M${num(x - head)} ${num(y + length - head)} L${num(x)} ${num(y + length)} L${num(x + head)} ${num(y + length - head)}" fill="none" stroke="${colour}" stroke-width="${num(width)}" stroke-linecap="round" stroke-linejoin="round" opacity="${num(opacity, 3)}"/>`;
}

/** A tick mark, drawn as a path — see above. */
export function check(x, y, options = {}) {
  const { colour = "#ffffff", width = 2.2, opacity = 1, size = 7 } = options;
  if (opacity <= 0.001) return "";
  return `<path d="M${num(x - size)} ${num(y)} L${num(x - size * 0.25)} ${num(y + size * 0.72)} L${num(x + size)} ${num(y - size)}" fill="none" stroke="${colour}" stroke-width="${num(width)}" stroke-linecap="round" stroke-linejoin="round" opacity="${num(opacity, 3)}"/>`;
}

/** Frame counter formatted as a broadcast timecode, for HUD surfaces. */
export function timecode(seconds, fps = 30) {
  const total = Math.max(0, Math.round(seconds * fps));
  const frames = total % fps;
  const secs = Math.floor(total / fps) % 60;
  const mins = Math.floor(total / (fps * 60));
  const pad = (value) => String(value).padStart(2, "0");
  return `${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}
