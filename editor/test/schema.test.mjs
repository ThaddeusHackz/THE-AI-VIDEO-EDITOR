/**
 * Schema and deterministic-hash tests.
 * The hash is the contract between two agents, so it is tested harder than
 * anything else: key order, float noise and history must never change it.
 */

import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FORMAT,
  EditorError,
  clipDuration,
  clipEnd,
  canonicalJson,
  createProject,
  hashProject,
  projectDuration,
  summariseProject,
  validateProject,
  FORMAT_PRESETS,
} from "../src/schema.mjs";

test("createProject applies ratio presets and the default format", () => {
  const project = createProject({ ratio: "9:16", fps: 30 });
  assert.equal(project.format.width, 1080);
  assert.equal(project.format.height, 1920);
  assert.equal(project.format.sampleRate, DEFAULT_FORMAT.sampleRate);
  assert.deepEqual(project.tracks.map((track) => track.id), ["V1", "V2", "OV1", "A1"]);
  assert.equal(project.history.length, 0);
});

test("createProject rejects an unknown ratio with the allowed list", () => {
  assert.throws(
    () => createProject({ ratio: "3:2" }),
    (error) => error instanceof EditorError && error.code === "invalid_argument" && error.details.allowed.includes("16:9"),
  );
});

test("every preset is even-sized so yuv420p can encode it", () => {
  for (const [name, preset] of Object.entries(FORMAT_PRESETS)) {
    assert.equal(preset.width % 2, 0, `${name} width`);
    assert.equal(preset.height % 2, 0, `${name} height`);
  }
});

test("canonicalJson sorts keys at every depth", () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } }), '{"a":{"c":[3,{"e":5,"f":4}],"d":2},"b":1}');
});

test("canonicalJson normalises float noise to six places", () => {
  assert.equal(canonicalJson({ t: 0.1 + 0.2 }), canonicalJson({ t: 0.30000000000000004 }));
  assert.equal(canonicalJson({ t: 1 / 3 }), '{"t":0.333333}');
});

test("hash ignores key insertion order", () => {
  const a = createProject({ title: "Order" });
  const b = structuredClone(a);
  b.format = { fps: b.format.fps, width: b.format.width, height: b.format.height, sampleRate: b.format.sampleRate, lufsTarget: b.format.lufsTarget, truePeak: b.format.truePeak };
  assert.equal(hashProject(a), hashProject(b));
});

test("hash changes when content changes and not when history changes", () => {
  const project = createProject();
  const before = hashProject(project);
  project.history.push({ index: 0, tool: "noop", args: {} });
  assert.equal(hashProject(project), before, "history must not enter the content hash");
  project.tracks[0].clips.push({ id: "x", source: "a.mp4", kind: "video", in: 0, out: 2, start: 0, speed: 1 });
  assert.notEqual(hashProject(project), before);
});

test("clip duration respects speed and clipEnd is start plus duration", () => {
  const project = sample();
  const [first] = project.tracks[0].clips;
  assert.equal(clipDuration(first), 6);
  assert.equal(clipEnd(first), 6);
  first.speed = 2;
  assert.equal(clipDuration(first), 3);
  assert.equal(clipEnd(first), 3);
});

test("projectDuration is the longest track, not the sum", () => {
  const project = sample();
  assert.equal(projectDuration(project), 16);
});

test("validateProject reports overlap and off-by-one trim errors", () => {
  const project = sample();
  project.tracks[0].clips[1].start = 3; // c1 occupies 0-6
  const result = validateProject(project);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("overlapping")));

  project.tracks[0].clips[1].start = 6;
  project.tracks[0].clips[2].out = 0;
  const second = validateProject(project);
  assert.ok(second.errors.some((error) => error.includes("out must be greater than in")));
});

test("validateProject warns when a caption overflows the rail", () => {
  const project = sample();
  project.captions.cues = [
    { id: "q1", start: 0, end: 1, text: "x".repeat(60) },
  ];
  const result = validateProject(project);
  assert.equal(result.ok, true);
  assert.equal(result.warnings.length, 1);
});

test("validateProject rejects odd dimensions", () => {
  const project = sample();
  project.format.width = 1081;
  assert.ok(validateProject(project).errors.some((error) => error.includes("even")));
});

test("summariseProject is agent-friendly and stable", () => {
  const summary = summariseProject(sample());
  assert.equal(summary.duration, 16);
  assert.equal(summary.tracks.length, 4);
  assert.equal(summary.hash.length, 64);
});

function sample() {
  const project = createProject({ title: "Sample" });
  project.tracks[0].clips.push(
    { id: "c1", source: "/a.mp4", kind: "video", in: 0, out: 6, start: 0, speed: 1 },
    { id: "c2", source: "/b.mp4", kind: "video", in: 2, out: 8, start: 6, speed: 1 },
    { id: "c3", source: "/c.mp4", kind: "video", in: 0, out: 4, start: 12, speed: 1 },
  );
  project.tracks[3].clips.push({ id: "a1", source: "/vo.wav", kind: "audio", in: 0, out: 16, start: 0, speed: 1, volume: 1 });
  return project;
}
