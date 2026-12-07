/**
 * Catalog queries and model routing.
 *
 * The catalog is data; this module is the only place that reads it, and it
 * answers the questions an agent actually asks:
 *   - which model fills this slot, cheapest first, without a restricted one
 *   - which motion recipe belongs to which engine and doctrine
 *   - is every motion clip on a timeline backed by a real plate file
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EditorError } from "./schema.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

export function loadCatalog(path = join(HERE, "..", "catalog", "models.json")) {
  const catalog = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(catalog.models) || !Array.isArray(catalog.motionRecipes)) {
    throw new EditorError("internal", `Catalog at ${path} is malformed.`);
  }
  return catalog;
}

/** Price per 1M output tokens, or Infinity when the vendor publishes none. */
function outputPrice(model) {
  return model.price?.output ?? Infinity;
}

/**
 * Pick a model for a slot.
 *
 * @param {{slot: string, maxOutputPrice?: number, allowRestricted?: boolean, requireOpenWeights?: boolean, requireVideoInput?: boolean, exclude?: string[]}} query
 */
export function routeModel(query, catalog = loadCatalog()) {
  const {
    slot,
    maxOutputPrice = Infinity,
    allowRestricted = false,
    requireOpenWeights = false,
    requireVideoInput = false,
    exclude = [],
  } = query;

  if (!slot) throw new EditorError("invalid_argument", "slot is required.");
  if (catalog.slots && !catalog.slots[slot]) {
    throw new EditorError("invalid_argument", `Unknown slot "${slot}".`, { allowed: Object.keys(catalog.slots) });
  }

  // Asking for the restricted slot is itself the request to see restricted
  // models; for every other slot they stay hidden unless explicitly allowed.
  const restrictedOk = allowRestricted || slot === "restricted";
  const candidates = catalog.models
    .filter((model) => (model.slot ?? []).includes(slot))
    .filter((model) => !exclude.includes(model.id))
    .filter((model) => restrictedOk || !model.restricted)
    .filter((model) => !requireOpenWeights || model.openWeights)
    .filter((model) => !requireVideoInput || (model.inputs ?? []).includes("video"))
    .sort((a, b) => outputPrice(a) - outputPrice(b) || a.id.localeCompare(b.id));

  if (candidates.length === 0) {
    throw new EditorError("not_found", `No model fills slot "${slot}" under those constraints.`, { slot });
  }
  const affordable = candidates.filter((model) => outputPrice(model) <= maxOutputPrice);
  const chosen = affordable[0] ?? candidates[0];
  return {
    slot,
    model: chosen,
    considered: candidates.length,
    withinBudget: affordable.length > 0,
    alternatives: candidates.slice(0, 4).map((model) => ({
      id: model.id,
      outputPrice: model.price?.output ?? null,
      context: model.context ?? null,
      evidence: model.evidence,
    })),
    rationale:
      affordable.length > 0
        ? `Cheapest catalog model that fills "${slot}" within the output-price ceiling.`
        : `No model fits the ceiling; returning the cheapest option and flagging the overrun.`,
  };
}

export function findMotionRecipe(id, catalog = loadCatalog()) {
  const recipe = catalog.motionRecipes.find((entry) => entry.id === id);
  if (!recipe) {
    throw new EditorError("not_found", `Unknown motion recipe "${id}".`, {
      allowed: catalog.motionRecipes.map((entry) => entry.id),
    });
  }
  return recipe;
}

/**
 * Resolve every motion clip on a project to a plate file.
 * Returns the plates map plus the list of recipes still missing one.
 */
export function resolvePlates(project, supplied = {}) {
  const required = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!String(clip.source).startsWith("motion://")) continue;
      const recipe = String(clip.source).slice("motion://".length);
      required.push({ clipId: clip.id, recipe, start: clip.start, duration: clip.out - clip.in });
    }
  }
  const plates = {};
  const missing = [];
  for (const entry of required) {
    const plate = supplied[entry.recipe] ?? supplied[entry.clipId];
    if (plate) plates[entry.recipe] = plate;
    else missing.push(entry);
  }
  return { required, plates, missing };
}

export function catalogSummary(catalog = loadCatalog()) {
  const bySlot = {};
  for (const model of catalog.models) {
    for (const slot of model.slot ?? ["unassigned"]) (bySlot[slot] ??= []).push(model.id);
  }
  return {
    snapshot: catalog.snapshot,
    models: catalog.models.length,
    bySlot,
    motionRecipes: catalog.motionRecipes.length,
    studios: catalog.studios.length,
    restricted: catalog.models.filter((model) => model.restricted).map((model) => model.id),
    openWeights: catalog.models.filter((model) => model.openWeights).map((model) => model.id),
  };
}
