/**
 * Store, revision control and history replay.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FileStore, MemoryStore, assertSessionId } from "../src/store.mjs";
import { EditorError, hashProject } from "../src/schema.mjs";
import { runOperation } from "../src/operations.mjs";
import { checkoutProject, replay, undoProject } from "../src/history.mjs";
import { tempStateDir } from "./helpers.mjs";

function seed(store) {
  store.write("s", undefined, (project) => runOperation("create_project", project, { title: "S" }));
  store.write("s", undefined, (project) => runOperation("add_clip", project, { track: "V1", source: "/a.mp4", out: 4 }));
  store.write("s", undefined, (project) => runOperation("add_clip", project, { track: "V1", source: "/b.mp4", out: 2 }));
}

test("session ids are validated against traversal and dotfiles", () => {
  assert.equal(assertSessionId("promo-v2"), "promo-v2");
  for (const bad of ["../escape", ".hidden", "a/b", "", "x".repeat(65), "sp ace"]) {
    assert.throws(() => assertSessionId(bad), (error) => error.code === "invalid_argument", bad);
  }
});

test("revisions advance on write and never on read", () => {
  const store = new MemoryStore();
  seed(store);
  const before = store.read("s").revision;
  store.read("s");
  assert.equal(store.read("s").revision, before);
  assert.equal(before, 3);
});

test("a stale expectedRevision is a conflict carrying both revisions", () => {
  const store = new MemoryStore();
  seed(store);
  assert.throws(
    () => store.write("s", 1, (project) => runOperation("add_marker", project, { at: 0, label: "x" })),
    (error) => error.code === "conflict" && error.details.currentRevision === 3 && error.details.expectedRevision === 1,
  );
});

test("reading an unknown session is a 404-shaped error", () => {
  assert.throws(() => new MemoryStore().read("ghost"), (error) => error.code === "not_found" && error.status === 404);
});

test("FileStore round-trips a session and leaves no temp files", () => {
  const { dir, cleanup } = tempStateDir();
  try {
    const store = new FileStore({ dir });
    seed(store);
    const session = new FileStore({ dir }).read("s"); // fresh instance, same disk
    assert.equal(session.revision, 3);
    assert.equal(session.project.tracks[0].clips.length, 2);
    assert.deepEqual(store.list(), ["s"]);
    assert.equal(existsSync(join(dir, "s.json")), true);
    assert.equal(existsSync(join(dir, `s.json.${process.pid}.tmp`)), false);
  } finally {
    cleanup();
  }
});

test("FileStore refuses a corrupt document instead of serving it", () => {
  const { dir, cleanup } = tempStateDir();
  try {
    const store = new FileStore({ dir });
    store.write("bad", undefined, (project) => runOperation("create_project", project, {}));
    // Simulate bit rot: a project with no tracks and no format.
    writeFileSync(join(dir, "bad.json"), JSON.stringify({ project: { schema: "ai-video-editor/project@1", format: {}, tracks: [] }, revision: 1 }));
    assert.throws(() => new FileStore({ dir }).read("bad"), (error) => error.code === "validation_failed");
  } finally {
    cleanup();
  }
});

test("replay rebuilds the exact document from args alone", () => {
  const store = new MemoryStore();
  seed(store);
  const session = store.read("s");
  const entries = session.project.history.map((entry) => ({ tool: entry.tool, args: entry.args }));
  const rebuilt = replay(entries);
  assert.equal(hashProject(rebuilt), hashProject(session.project));
  assert.deepEqual(rebuilt.tracks[0].clips.map((clip) => clip.source), ["/a.mp4", "/b.mp4"]);
});

test("undo removes the last operation and leaves a marker entry", () => {
  const store = new MemoryStore();
  seed(store);
  const session = store.read("s");
  const undone = undoProject(session.project);
  assert.equal(undone.value.undone.tool, "add_clip");
  assert.equal(undone.project.tracks[0].clips.length, 1);
  assert.equal(undone.project.history.at(-1).tool, "undo");
});

test("undo refuses when the document was edited outside the log", () => {
  const store = new MemoryStore();
  seed(store);
  const session = store.read("s");
  const tampered = structuredClone(session.project);
  tampered.tracks[0].clips[0].out = 99; // not in the history
  assert.throws(() => undoProject(tampered), (error) => error.code === "conflict");
});

test("undo with empty history is refused, not silently ignored", () => {
  const store = new MemoryStore();
  store.write("empty", undefined, (project) => {
    const created = runOperation("create_project", project, {});
    created.project.history = [];
    return created;
  });
  assert.throws(() => undoProject(store.read("empty").project), (error) => error.code === "conflict");
});

test("checkout rewinds to an absolute point in the log", () => {
  const store = new MemoryStore();
  seed(store);
  const session = store.read("s");
  const atOne = checkoutProject(session.project, 1);
  assert.equal(atOne.project.tracks[0].clips.length, 0);
  assert.throws(() => checkoutProject(session.project, 99), (error) => error.code === "invalid_argument");
});

test("replay reports which entry broke", () => {
  assert.throws(
    () => replay([{ tool: "add_clip", args: { source: "/a.mp4", out: 1 } }]),
    (error) => error instanceof EditorError && error.details.index === 0,
  );
});
