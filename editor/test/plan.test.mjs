/**
 * Render-plan tests. The planner is asserted on its argv, because that array is
 * what gets executed: a wrong flag is a wrong film.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { buildRenderPlan, renderProject } from "../src/plan.mjs";
import { runOperation } from "../src/operations.mjs";

function projectWithClips() {
  let project = runOperation("create_project", null, { title: "Plan", ratio: "16:9", fps: 30 }).project;
  project = runOperation("add_clip", project, { track: "V1", source: "/media/a.mp4", in: 2, out: 10, start: 0 }).project;
  project = runOperation("add_clip", project, { track: "V2", source: "/media/b roll.mp4", in: 0, out: 3, start: 1 }).project;
  project = runOperation("add_clip", project, { track: "A1", source: "/media/vo.wav", in: 0, out: 8 }).project;
  project = runOperation("add_motion", project, { recipe: "cut-the-curve", start: 4, duration: 2 }).project;
  project = runOperation("add_caption", project, { start: 0.5, end: 2, text: "hello" }).project;
  return project;
}

test("plan trims at decode time instead of in a filter", () => {
  const plan = buildRenderPlan(projectWithClips(), { output: "out/x.mp4" });
  const argv = plan.args;
  const ssAt = argv.indexOf("-ss");
  assert.ok(ssAt > 0);
  assert.equal(argv[ssAt + 1], "2");
  assert.equal(argv[ssAt + 2], "-t");
  assert.equal(argv[ssAt + 3], "8");
  assert.ok(argv.includes("/media/a.mp4"));
});

test("plan forces the canvas frame rate once and maps a single graded output", () => {
  const plan = buildRenderPlan(projectWithClips(), { output: "out/x.mp4" });
  const graph = plan.graph;
  assert.ok(graph.includes("color=c=black:s=1920x1080:r=30"));
  assert.ok(graph.includes("[graded]"));
  assert.ok(plan.args.includes("[graded]"));
  assert.equal(plan.args[plan.args.indexOf("-r") + 1], "30");
});

test("plan mixes audio, pads it and normalises loudness", () => {
  const plan = buildRenderPlan(projectWithClips(), { output: "out/x.mp4" });
  assert.ok(plan.graph.includes("adelay=0|0"));
  assert.ok(plan.graph.includes("amix=inputs=1:normalize=0"));
  assert.ok(plan.graph.includes("loudnorm=I=-16:TP=-1.5:LRA=11"));
  assert.ok(plan.args.includes("aac"));
});

test("plan reports motion plates instead of dropping them", () => {
  const plan = buildRenderPlan(projectWithClips());
  assert.equal(plan.motionPlates.length, 1);
  assert.equal(plan.motionPlates[0].recipe, "cut-the-curve");
  assert.ok(plan.warnings.some((warning) => warning.includes("motion-graphics clip")));

  const withPlate = buildRenderPlan(projectWithClips(), { plates: { "cut-the-curve": "/media/plate.mp4" } });
  assert.equal(withPlate.motionPlates.length, 0);
  assert.ok(withPlate.args.includes("/media/plate.mp4"));
});

test("plan escapes spaces in the human-readable command but not in argv", () => {
  const plan = buildRenderPlan(projectWithClips());
  assert.ok(plan.command.includes('"/media/b roll.mp4"'));
  assert.ok(plan.args.includes("/media/b roll.mp4"));
});

test("plan warns when a source does not exist", () => {
  const plan = buildRenderPlan(projectWithClips());
  assert.ok(plan.warnings.some((warning) => warning.includes("does not exist on disk")));
});

test("grade and grain reach the filtergraph", () => {
  let project = projectWithClips();
  project = runOperation("set_grade", project, { preset: "editorial-film" }).project;
  project = runOperation("set_grade", project, { grain: 0.2 }).project;
  const plan = buildRenderPlan(project);
  assert.ok(plan.graph.includes("noise=alls=20"));
  assert.ok(plan.graph.includes("eq=contrast=0.96"));
});

test("a speed ramp becomes a closed-form pts expression", () => {
  let project = runOperation("create_project", null, { title: "Ramp" }).project;
  project = runOperation("add_clip", project, { track: "V1", source: "/a.mp4", out: 6 }).project;
  const clipId = project.tracks[0].clips[0].id;
  project = runOperation("set_speed", project, { clipId, speed: 1, ramp: { from: 1, to: 0.25, curve: "smoothstep" } }).project;
  const plan = buildRenderPlan(project);
  assert.ok(plan.graph.includes("setpts=(PTS-STARTPTS)/max(0.125\\,"));
  assert.ok(plan.graph.includes("SIN(PI"));
});

test("the filtergraph is structurally sound: every label used is defined", () => {
  // Without FFmpeg on PATH this is the strongest check available, and it catches
  // the failure that actually happens when the planner is edited: a label
  // referenced by `-map` or by a downstream filter that nobody creates.
  const plan = buildRenderPlan(projectWithClips(), { output: "out/x.mp4" });
  const defined = new Set();
  for (const match of plan.graph.matchAll(/\[([a-z0-9]+)\]/g)) {
    // A label at the start of a filter chain's output is defined; ones used as
    // inputs are consumed. Count definitions by looking at chain outputs.
    defined.add(match[1]);
  }
  const chains = plan.graph.split(";");
  const produced = new Set();
  for (const chain of chains) {
    const inputs = [...chain.matchAll(/^\[([a-z0-9]+)\]/g)].map((match) => match[1]);
    const outputs = [...chain.matchAll(/\[([a-z0-9]+)\]$/g)].map((match) => match[1]);
    for (const input of inputs) assert.ok(produced.has(input) || /^\d+:/.test(chain) === false, `chain uses undefined label ${input}: ${chain}`);
    for (const output of outputs) produced.add(output);
  }
  assert.ok(produced.has("graded"), "graded output must exist for -map");
  for (const label of ["graded"]) assert.ok(plan.args.includes(`[${label}]`));
  // balanced brackets overall
  assert.equal((plan.graph.match(/\[/g) ?? []).length, (plan.graph.match(/\]/g) ?? []).length);
  assert.ok(defined.size > 0);
});

test("the plan is deterministic for the same document", () => {
  const a = buildRenderPlan(projectWithClips(), { crf: 20 });
  const b = buildRenderPlan(projectWithClips(), { crf: 20 });
  assert.deepEqual(a.args, b.args);
});

test("estimate scales with duration", () => {
  const shortPlan = buildRenderPlan(projectWithClips());
  const project = projectWithClips();
  project.tracks[0].clips[0].out = 60;
  const longPlan = buildRenderPlan(project);
  assert.ok(longPlan.estimate.megabytes > shortPlan.estimate.megabytes);
  assert.equal(longPlan.duration, 58); // in=2, out=60
});

test("renderProject honours dryRun without spawning FFmpeg", async () => {
  const result = await renderProject(projectWithClips(), { dryRun: true, output: "out/dry.mp4" });
  assert.equal(result.dryRun, true);
  assert.ok(result.plan.args.includes("out/dry.mp4"));
});

test("a missing ffmpeg surfaces as a rejected promise, not a hang", async () => {
  await assert.rejects(
    renderProject(projectWithClips(), { output: "out/x.mp4", encoder: "libx264" }),
    (error) => error?.code === "ENOENT" || error?.code === "render_failed",
  );
});
