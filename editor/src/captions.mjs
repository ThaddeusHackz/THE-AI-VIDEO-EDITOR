/**
 * Caption layout and export.
 *
 * Two jobs, deliberately kept apart from the planner:
 *   1. **Layout** — turn cues into display blocks that fit the rail. A cue that
 *      exceeds the rail is split at word boundaries, never mid-word, and never
 *      left as one overflowing line just because the author wrote it that way.
 *   2. **Export** — SRT and WebVTT, which is what a client, a platform or a
 *      human editor actually asks for.
 *
 * `embed` cues keep their emphasis words as inline markup only in the internal
 * block shape; the exported formats stay plain text so a platform cannot render
 * raw tags literally.
 */

import { EditorError } from "./schema.mjs";

export const CAPTION_STYLES = Object.freeze(["drop", "rail", "embed"]);

export function captionStyleFor(captions = {}) {
  const style = captions.style ?? "rail";
  if (!CAPTION_STYLES.includes(style)) {
    throw new EditorError("invalid_argument", `Unknown caption style "${style}".`, { allowed: CAPTION_STYLES });
  }
  return style;
}

/**
 * Split text into lines that fit `maxChars`, preferring existing line breaks,
 * then sentence ends, then the last space before the limit.
 * @param {string} text
 * @param {number} maxChars
 * @returns {string[]}
 */
export function wrapText(text, maxChars = 42) {
  const limit = Math.max(8, Math.round(maxChars));
  const out = [];
  for (const paragraph of String(text).split("\n")) {
    let remaining = paragraph.trim();
    while (remaining.length > limit) {
      let cut = remaining.lastIndexOf(" ", limit);
      if (cut <= 0) cut = limit; // a single long word: hard break, do not loop forever
      out.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining.length > 0) out.push(remaining);
  }
  return out.length > 0 ? out : [""];
}

/** How many wrapped lines stay on screen at once, per style. */
export const LINES_PER_BLOCK = Object.freeze({ drop: 1, rail: 2, embed: 2 });

/**
 * Turn cues into display blocks.
 *
 * A long cue is wrapped, then paginated: `rail` and `embed` show two lines at a
 * time, `drop` shows one. Each block owns a slice of its cue's time proportional
 * to the words it carries, so a paginated cue does not hold the first page for
 * the whole duration while the second flashes past.
 *
 * @param {{cues?: Array<{id: string, start: number, end: number, text: string, emph?: string[]}>, maxCharsPerLine?: number}} captions
 * @param {string} style
 * @returns {Array<{cueId: string, start: number, end: number, text: string, style: string, emphasis: string[]}>}
 */
export function captionBlocks(captions, style = "rail") {
  const perBlock = LINES_PER_BLOCK[style] ?? 2;
  const cues = [...(captions.cues ?? [])].sort((a, b) => a.start - b.start);
  const blocks = [];
  for (const cue of cues) {
    if (!(cue.end > cue.start)) {
      throw new EditorError("invalid_argument", `Caption cue ${cue.id} has end <= start.`, { cueId: cue.id });
    }
    const lines = wrapText(cue.text, captions.maxCharsPerLine ?? 42);
    const pages = [];
    for (let index = 0; index < lines.length; index += perBlock) {
      pages.push(lines.slice(index, index + perBlock));
    }
    const totalWords = String(cue.text).split(/\s+/).filter(Boolean).length || 1;
    const span = cue.end - cue.start;
    let cursor = cue.start;
    pages.forEach((page, index) => {
      const words = page.join(" ").split(/\s+/).filter(Boolean).length || 1;
      const end = index === pages.length - 1 ? cue.end : Math.min(cue.end, cursor + (words / totalWords) * span);
      blocks.push({
        cueId: cue.id,
        start: Number(cursor.toFixed(3)),
        end: Number(end.toFixed(3)),
        text: page.join("\n"),
        style,
        emphasis: (cue.emph ?? []).filter((word) => page.some((line) => line.includes(word))),
      });
      cursor = end;
    });
  }
  return blocks;
}
