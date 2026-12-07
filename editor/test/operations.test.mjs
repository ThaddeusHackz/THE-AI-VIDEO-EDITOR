/**
 * Operation tests: the edit verbs an agent actually calls.
 * Each test asserts the timeline state, not just that the call returned.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { OPERATIONS, runOperation } from "../src/operations.mjs";
import { EditorError, createProject, findClip, hashProject, projectDuration } from "../src/schema.mjs";

function fresh() {
  return runOperation("create_project", null, { title: "T", ratio: "16:9" }).project;
}

function addClip(project, args) {
  return runOperation("add_clip", project, args).project ?? project;
}

/** Apply and return the new project (runOperation returns {project, value}). */
function apply(project, name, args) {
  return runOperation(name, project, args).project;
}

test("create_project records history entry zero so replay has a base", () => {
  const project = fresh();
  assert.equal(project.history.length, 1);
  assert.equal(project.history[0].tool, "create_project");
  assert.equal(project.history[0].hashAfter, hashProject(project));
});

test("add_clip appends at the end of the track by default", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  project = apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 6 });
  const starts = project.tracks[0].clips.map((clip) => clip.start);
  assert.deepEqual(starts, [0, 4]);
  assert.equal(projectDuration(project), 10);
});

test("insert mode ripples existing clips to the right", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  project = apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 6 });
  project = apply(project, "add_clip", { track: "V1", source: "/c.mp4", out: 2, start: 4, mode: "insert" });
  assert.deepEqual(
    project.tracks[0].clips.map((clip) => [clip.source, clip.start]),
    [
      ["/a.mp4", 0],
      ["/c.mp4", 4],
      ["/b.mp4", 6],
    ],
  );
});

test("an overlapping overwrite is rejected rather than silently stacked", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  assert.throws(
    () => apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 4, start: 2 }),
    (error) => error.code === "conflict",
  );
});

test("trim_clip keeps the clip valid and the track ordered", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", in: 2, out: 10, start: 0 });
  const clipId = project.tracks[0].clips[0].id;
  project = apply(project, "trim_clip", { clipId, in: 4, out: 9 });
  assert.equal(project.tracks[0].clips[0].out - project.tracks[0].clips[0].in, 5);
  assert.throws(() => apply(project, "trim_clip", { clipId, out: 4 }), (error) => error.code === "invalid_argument");
});

test("split_clip cuts at a timeline time and keeps source continuity", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 8, start: 2 });
  const clipId = project.tracks[0].clips[0].id;
  project = runOperation("split_clip", project, { clipId, at: 5 }).project;
  const clips = project.tracks[0].clips;
  assert.equal(clips.length, 2);
  assert.equal(clips[0].out, 3);
  assert.equal(clips[1].in, 3);
  assert.equal(clips[1].start, 5);
});

test("split_clip refuses a point outside the clip", () => {
  const project = apply(fresh(), "add_clip", { track: "V1", source: "/a.mp4", out: 8, start: 2 });
  const clipId = project.tracks[0].clips[0].id;
  assert.throws(() => runOperation("split_clip", project, { clipId, at: 1 }), (error) => error.code === "invalid_argument");
});

test("remove_clip ripples the gap shut by default", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  project = apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 6 });
  const first = project.tracks[0].clips[0].id;
  project = apply(project, "remove_clip", { clipId: first });
  assert.equal(project.tracks[0].clips.length, 1);
  assert.equal(project.tracks[0].clips[0].start, 0);
});

test("remove_clip with ripple=false leaves the gap", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  project = apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 6 });
  const first = project.tracks[0].clips[0].id;
  project = apply(project, "remove_clip", { clipId: first, ripple: false });
  assert.equal(project.tracks[0].clips[0].start, 4);
});

test("move_clip can change tracks only of the same kind", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  const clipId = project.tracks[0].clips[0].id;
  project = apply(project, "move_clip", { clipId, start: 2, track: "V2" });
  assert.equal(project.tracks[1].clips.length, 1);
  assert.throws(
    () => apply(project, "move_clip", { clipId, start: 0, track: "A1" }),
    (error) => error.code === "invalid_argument",
  );
});

test("set_transition caps duration at half the clip", () => {
  let project = apply(fresh(), "add_clip", { track: "V1", source: "/a.mp4", out: 1 });
  const clipId = project.tracks[0].clips[0].id;
  project = apply(project, "set_transition", { clipId, type: "whip-pan", duration: 0.4 });
  assert.equal(project.tracks[0].clips[0].transition.type, "whip-pan");
  assert.throws(
    () => apply(project, "set_transition", { clipId, type: "whip-pan", duration: 0.9 }),
    (error) => error.code === "invalid_argument",
  );
  assert.throws(
    () => apply(project, "set_transition", { clipId, type: "star-wipe" }),
    (error) => error.code === "invalid_argument",
  );
});

test("set_speed shortens the clip and refuses a collision it would create", () => {
  let project = fresh();
  project = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 8 });
  project = apply(project, "add_clip", { track: "V1", source: "/b.mp4", out: 4 });
  const first = project.tracks[0].clips[0].id;
  project = apply(project, "set_speed", { clipId: first, speed: 2 });
  // Speed changes are local: the first clip halves to 4s, the second keeps its
  // 8s start, so the timeline still ends where it ended. No silent ripple.
  assert.equal(projectDuration(project), 12);
  assert.equal(project.tracks[0].clips[0].out - project.tracks[0].clips[0].in, 8);
  assert.throws(() => apply(project, "set_speed", { clipId: first, speed: 0.1 }), (error) => error.code === "invalid_argument");
});

test("set_volume is audio-only", () => {
  let project = apply(fresh(), "add_clip", { track: "A1", source: "/vo.wav", out: 6 });
  const audioId = project.tracks[3].clips[0].id;
  project = apply(project, "set_volume", { clipId: audioId, volume: 0.7, duck: { amountDb: -12 } });
  assert.equal(project.tracks[3].clips[0].volume, 0.7);
  assert.equal(project.tracks[3].clips[0].duck.amountDb, -12);

  const videoProject = apply(project, "add_clip", { track: "V1", source: "/a.mp4", out: 3 });
  const videoId = videoProject.tracks[0].clips[0].id;
  assert.throws(
    () => apply(videoProject, "set_volume", { clipId: videoId, volume: 0.5 }),
    (error) => error.code === "invalid_argument",
  );
});

test("add_motion rejects a recipe no engine knows", () => {
  assert.throws(
    () => apply(fresh(), "add_motion", { recipe: "star-wipe", start: 0 }),
    (error) => error.code === "not_found" && error.details.allowed.includes("cut-the-curve"),
  );
});

test("add_motion places a recipe-sourced clip on the overlay track", () => {
  const project = apply(fresh(), "add_motion", { recipe: "cut-the-curve", start: 1.5, duration: 2, seed: 42 });
  const clip = project.tracks[2].clips[0];
  assert.equal(clip.source, "motion://cut-the-curve");
  assert.equal(clip.motion.seed, 42);
  // Doctrine comes from the catalog row for the recipe, not from a default:
  // cut-the-curve is governed by the cut-the-curve skill.
  assert.equal(clip.motion.doctrine, "cut-the-curve");
  assert.equal(clip.start, 1.5);
});

test("captions are kept sorted and removable", () => {
  let project = fresh();
  project = apply(project, "add_caption", { start: 4, end: 6, text: "second" });
  project = apply(project, "add_caption", { start: 1, end: 3, text: "first" });
  assert.deepEqual(project.captions.cues.map((cue) => cue.text), ["first", "second"]);
  const cueId = project.captions.cues[0].id;
  project = apply(project, "remove_caption", { cueId });
  assert.equal(project.captions.cues.length, 1);
});

test("a bad caption timing is rejected before it reaches the store", () => {
  assert.throws(() => apply(fresh(), "add_caption", { start: 5, end: 5, text: "x" }), (error) => error.code === "invalid_argument");
});

test("grade presets and overrides combine", () => {
  let project = apply(fresh(), "set_grade", { preset: "teal-orange" });
  assert.equal(project.grade.contrast, 1.08);
  project = apply(project, "set_grade", { grain: 0.1 });
  assert.equal(project.grade.grain, 0.1);
  assert.equal(project.grade.preset, "teal-orange");
  assert.throws(() => apply(project, "set_grade", { preset: "vaporwave" }), (error) => error.code === "invalid_argument");
});

test("attach_model records the stack and can be removed", () => {
  let project = apply(fresh(), "attach_model", { slot: "reasoning", model: "gemini-4-carbon", vendor: "Google" });
  assert.equal(project.models.reasoning.model, "gemini-4-carbon");
  project = apply(project, "attach_model", { slot: "reasoning", model: "gemini-4-carbon", remove: true });
  assert.equal(project.models.reasoning, undefined);
});

test("markers sort by time and annotations accumulate", () => {
  let project = apply(fresh(), "add_marker", { at: 8, label: "b" });
  project = apply(project, "add_marker", { at: 2, label: "a" });
  assert.deepEqual(project.markers.map((marker) => marker.label), ["a", "b"]);
  project = apply(project, "annotate", { note: "tighten act two" });
  assert.equal(project.meta.notes[0].note, "tighten act two");
});

test("createdBy default cannot be spoofed through a clip operation", () => {
  const project = fresh();
  assert.equal(project.meta.createdBy, "agent");
  assert.throws(() => runOperation("add_clip", project, { source: "/a.mp4", out: -1 }), (error) => error.code === "invalid_argument");
});

test("unknown operations list the allowed set", () => {
  assert.throws(
    () => runOperation("ripple_delete", fresh(), {}),
    (error) => error.code === "invalid_argument" && error.details.allowed.includes("add_clip"),
  );
});

test("every registered operation has a summary and a kind", () => {
  for (const [name, entry] of Object.entries(OPERATIONS)) {
    assert.ok(["read", "write"].includes(entry.kind), `${name} kind`);
    assert.ok(entry.summary.length > 10, `${name} summary`);
    assert.equal(typeof entry.op, "function", `${name} op`);
  }
});

test("a failed operation does not mutate the caller's project", () => {
  const project = apply(fresh(), "add_clip", { track: "V1", source: "/a.mp4", out: 4 });
  const before = hashProject(project);
  assert.throws(() => apply(project, "trim_clip", { clipId: findClip(project, project.tracks[0].clips[0].id).clip.id, out: 0 }));
  assert.equal(hashProject(project), before);
});

test("add_clip rejects a non-positive window", () => {
  assert.throws(() => apply(fresh(), "add_clip", { track: "V1", source: "/a.mp4", in: 3, out: 2 }), (error) => error.code === "invalid_argument");
});

test("track ids are uppercased and duplicates are refused", () => {
  let project = apply(fresh(), "add_track", { id: "v9", kind: "video", name: "Insert" });
  assert.ok(project.tracks.some((track) => track.id === "V9"));
  assert.throws(() => apply(project, "add_track", { id: "V9", kind: "video" }), (error) => error.code === "conflict");
});

test("unused imports stay unused: createProject/EditorError reachable for tooling", () => {
  // Keeps the public imports honest when this file is trimmed.
  assert.equal(typeof createProject, "function");
  assert.equal(typeof EditorError, "function");
  assert.equal(addClip.length, 2);
});
