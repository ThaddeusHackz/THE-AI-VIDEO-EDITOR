/**
 * Catalog integrity and model routing.
 *
 * The catalog is the only place a model's specs are written down, so it is
 * tested like source: ids unique, slots real, every claim tiered, prices sane.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { catalogSummary, findMotionRecipe, loadCatalog, resolvePlates, routeModel } from "../src/catalog.mjs";
import { runOperation } from "../src/operations.mjs";

const catalog = loadCatalog();

test("catalog has the November/December 2026 models the brief names", () => {
  const ids = new Set(catalog.models.map((model) => model.id));
  for (const id of [
    "gemini-4-carbon",
    "gemini-4-hydrogen",
    "gemini-4-neon",
    "claude-fable-5-2",
    "claude-mythos-5-2",
    "gpt-6-2-astra",
    "gpt-6-2-sol",
    "gpt-6-cyber",
    "gpt-image-2-6",
    "qwen4-max",
    "mai-code-2",
    "muse-wonder",
    "grok-4-7",
    "kimi-k3-1-pro",
    "glm-5-4",
    "seedance-2-5",
    "kling-4-0",
    "flux-3-1",
    "seedream-5-5",
    "eleven-v4",
    "clipstral",
    "nemotron-3-5-rerank-1b",
  ]) {
    assert.ok(ids.has(id), `missing ${id}`);
  }
});

test("every model id is unique and every slot is declared", () => {
  const ids = catalog.models.map((model) => model.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const model of catalog.models) {
    for (const slot of model.slot ?? []) {
      assert.ok(catalog.slots[slot], `${model.id} uses undeclared slot ${slot}`);
    }
    assert.ok(model.evidence, `${model.id} has no evidence tier`);
    assert.ok(Array.isArray(model.inputs) && model.inputs.length > 0, `${model.id} inputs`);
    assert.ok(Array.isArray(model.outputs) && model.outputs.length > 0, `${model.id} outputs`);
  }
});

test("prices are positive and the restricted set is explicit", () => {
  for (const model of catalog.models) {
    if (!model.price) continue;
    assert.ok(model.price.output > 0, `${model.id} output price`);
    assert.ok(model.price.input > 0, `${model.id} input price`);
    assert.ok(model.price.output >= model.price.input, `${model.id} output should not be cheaper than input`);
  }
  const restricted = catalog.models.filter((model) => model.restricted).map((model) => model.id).sort();
  assert.deepEqual(restricted, ["claude-mythos-5-2", "gpt-6-cyber"]);
});

test("the Gemini 4 family shares a 1M-token window", () => {
  for (const id of ["gemini-4-carbon", "gemini-4-hydrogen", "gemini-4-neon"]) {
    const model = catalog.models.find((candidate) => candidate.id === id);
    assert.equal(model.context, 1048576, id);
    assert.deepEqual(model.inputs.includes("video"), true, `${id} must ingest video`);
  }
  const hydrogen = catalog.models.find((model) => model.id === "gemini-4-hydrogen");
  assert.equal(hydrogen.freeTier, true);
});

test("routing to everyday picks the cheapest model that fits", () => {
  const routed = routeModel({ slot: "everyday" });
  assert.equal(routed.model.id, "gemini-4-hydrogen");
  assert.equal(routed.withinBudget, true);
});

test("a budget ceiling is respected, and an impossible one is flagged", () => {
  const tight = routeModel({ slot: "everyday", maxOutputPrice: 8 });
  assert.equal(tight.model.id, "gemini-4-hydrogen");
  const impossible = routeModel({ slot: "footage_review", maxOutputPrice: 1 });
  assert.equal(impossible.withinBudget, false);
  assert.ok(impossible.rationale.includes("overrun"));
});

test("only video-ingest models can fill a footage-review query that demands video", () => {
  const routed = routeModel({ slot: "reasoning", requireVideoInput: true });
  assert.ok(routed.model.inputs.includes("video"));
});

test("restricted models stay hidden outside their own slot", () => {
  const normal = routeModel({ slot: "reasoning" });
  assert.equal(normal.model.restricted, undefined);
  const restricted = routeModel({ slot: "restricted" });
  assert.equal(restricted.model.restricted, true);
});

test("open-weight filtering and exclusions work", () => {
  const open = routeModel({ slot: "balanced", requireOpenWeights: true });
  assert.equal(open.model.id, "kimi-k3-1-pro");
  const excluded = routeModel({ slot: "everyday", exclude: ["gemini-4-hydrogen"] });
  assert.notEqual(excluded.model.id, "gemini-4-hydrogen");
});

test("unknown slots fail with the allowed list", () => {
  assert.throws(() => routeModel({ slot: "vibes" }), (error) => error.code === "invalid_argument" && error.details.allowed.includes("reasoning"));
});

test("motion recipes cover the house doctrines and name an engine", () => {
  const ids = catalog.motionRecipes.map((recipe) => recipe.id);
  for (const id of ["kinetic-type", "cut-the-curve", "waterfall-entry", "oversized-cursor", "dolly-zoom", "bullet-time", "lower-third", "storyboard-keyframes", "comic-panel", "floorplan-walkthrough"]) {
    assert.ok(ids.includes(id), `missing recipe ${id}`);
  }
  for (const recipe of catalog.motionRecipes) {
    assert.ok(["hyperframes", "remotion"].includes(recipe.engine), `${recipe.id} engine`);
    assert.ok(recipe.doctrine.length > 2, `${recipe.id} doctrine`);
  }
  assert.throws(() => findMotionRecipe("star-wipe"), (error) => error.code === "not_found");
});

test("studio presets describe the Supercomputer-era surfaces", () => {
  const ids = catalog.studios.map((studio) => studio.id).sort();
  assert.deepEqual(ids, ["ai-influencer-2", "cinema-studio-4", "floorplan-walkthrough", "mangaka", "marketing-studio", "short-drama", "supercomputer"]);
  const supercomputer = catalog.studios.find((studio) => studio.id === "supercomputer");
  for (const backend of ["glm-5-4", "claude-sonnet-5-5", "claude-opus-5-5", "gpt-6-2-astra", "gemini-4-neon"]) {
    assert.ok(supercomputer.backends.includes(backend), backend);
  }
});

test("resolvePlates maps supplied plates and lists what is still missing", () => {
  let project = runOperation("create_project", null, {}).project;
  project = runOperation("add_motion", project, { recipe: "whip-pan", start: 0, duration: 2 }).project;
  project = runOperation("add_motion", project, { recipe: "lower-third", start: 3, duration: 2 }).project;

  const none = resolvePlates(project);
  assert.equal(none.required.length, 2);
  assert.equal(none.missing.length, 2);

  const some = resolvePlates(project, { "whip-pan": "/plates/whip.mp4" });
  assert.deepEqual(Object.keys(some.plates), ["whip-pan"]);
  assert.equal(some.missing.length, 1);
});

test("catalogSummary groups models by slot", () => {
  const summary = catalogSummary();
  assert.equal(summary.snapshot, "2026-12-07");
  assert.ok(summary.bySlot.reasoning.length >= 3);
  assert.ok(summary.restricted.includes("gpt-6-cyber"));
});
