/**
 * Caption layout and export. The rail width is a promise to the viewer, so it is
 * tested at the boundary: exactly at the limit, one over, and a long unbroken word.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { LINES_PER_BLOCK, captionBlocks, captionStyleFor, wrapText } from "../src/captions.mjs";
import { toSrt, toVtt } from "../src/mcp.mjs";

test("wrapText keeps lines at or under the limit", () => {
  const lines = wrapText("The only editor an agent can hold a conversation with.", 24);
  for (const line of lines) assert.ok(line.length <= 24, `"${line}" is ${line.length}`);
  assert.equal(lines.join(" "), "The only editor an agent can hold a conversation with.");
});

test("wrapText prefers a space and hard-breaks a word longer than the limit", () => {
  assert.deepEqual(wrapText("short supercalifragilisticexpialidocious tail", 12), [
    "short",
    "supercalifra",
    "gilisticexpi",
    "alidocious",
    "tail",
  ]);
});

test("wrapText honours explicit line breaks", () => {
  assert.deepEqual(wrapText("one\n\ntwo", 20), ["one", "two"]);
});

test("a rail block holds two lines and a drop block holds one", () => {
  assert.equal(LINES_PER_BLOCK.rail, 2);
  assert.equal(LINES_PER_BLOCK.drop, 1);
  const captions = { maxCharsPerLine: 20, cues: [{ id: "c", start: 0, end: 6, text: "One two three four five six seven eight nine ten" }] };
  const rail = captionBlocks(captions, "rail");
  for (const block of rail) assert.ok(block.text.split("\n").length <= 2);
  const drop = captionBlocks(captions, "drop");
  for (const block of drop) assert.equal(block.text.split("\n").length, 1);
  assert.ok(drop.length > rail.length, "single-line pages need more blocks than two-line pages");
});

test("blocks tile their cue's time without gaps or overlap", () => {
  const captions = { maxCharsPerLine: 12, cues: [{ id: "c", start: 2, end: 8, text: "alpha beta gamma delta epsilon zeta" }] };
  const blocks = captionBlocks(captions, "drop");
  assert.equal(blocks[0].start, 2);
  assert.equal(blocks.at(-1).end, 8);
  for (let index = 1; index < blocks.length; index += 1) {
    assert.equal(blocks[index].start, blocks[index - 1].end, `gap before block ${index}`);
  }
  for (const block of blocks) assert.ok(block.end >= block.start);
});

test("emphasis words travel with the page they land on", () => {
  const captions = { maxCharsPerLine: 12, cues: [{ id: "c", start: 0, end: 4, text: "nothing here then climax", emph: ["climax"] }] };
  const blocks = captionBlocks(captions, "drop");
  assert.ok(blocks.at(-1).emphasis.includes("climax"));
  assert.equal(blocks[0].emphasis.length, 0);
});

test("a cue with end <= start is refused", () => {
  assert.throws(() => captionBlocks({ cues: [{ id: "bad", start: 2, end: 2, text: "x" }] }), (error) => error.code === "invalid_argument");
});

test("captionStyleFor validates the style", () => {
  assert.equal(captionStyleFor({}), "rail");
  assert.equal(captionStyleFor({ style: "embed" }), "embed");
  assert.throws(() => captionStyleFor({ style: "banner" }), (error) => error.code === "invalid_argument");
});

test("SRT export is numbered, comma-timestamped and newline-terminated", () => {
  const blocks = [
    { start: 0, end: 1.5, text: "first" },
    { start: 1.5, end: 3.25, text: "second line" },
  ];
  const srt = toSrt(blocks);
  const lines = srt.trimEnd().split("\n");
  assert.equal(lines[0], "1");
  assert.equal(lines[1], "00:00:00,000 --> 00:00:01,500");
  assert.equal(lines[2], "first");
  assert.ok(srt.endsWith("\n"));
  assert.ok(srt.includes("00:00:01,500 --> 00:00:03,250"));
});

test("WebVTT export starts with the header and uses dot timestamps", () => {
  const vtt = toVtt([{ start: 0.5, end: 2, text: "hello" }]);
  assert.ok(vtt.startsWith("WEBVTT\n\n"));
  assert.ok(vtt.includes("00:00:00.500 --> 00:00:02.000"));
});

test("timestamps survive an hour of runtime", () => {
  const srt = toSrt([{ start: 3661.25, end: 3662.5, text: "late" }]);
  assert.ok(srt.includes("01:01:01,250 --> 01:01:02,500"));
});
