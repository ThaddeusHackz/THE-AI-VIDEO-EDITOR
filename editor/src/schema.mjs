/**
 * Project schema, canonicalisation and validation for the inbuilt editor.
 *
 * Everything in this module is pure: given the same project document it returns
 * the same bytes, the same hash and the same verdict. That is what lets an agent
 * make an edit, hand the hash to a second agent, and have both agree on what was
 * edited without diffing a binary.
 *
 * No timestamps are read here. Callers pass them in when they want them recorded.
 */

import { createHash, randomUUID } from "node:crypto";

export const PROJECT_SCHEMA = "ai-video-editor/project@1";
export const EDITOR_VERSION = "1.0.0";

/** @typedef {"video"|"audio"|"overlay"|"caption"} TrackKind */

export class EditorError extends Error {
  /**
   * @param {string} code machine-readable error code
   * @param {string} message human sentence
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = "EditorError";
    this.code = code;
    this.details = details;
    this.status = statusForCode(code);
  }
}

function statusForCode(code) {
  if (code === "not_found") return 404;
  if (code === "invalid_argument" || code === "validation_failed") return 400;
  if (code === "conflict") return 409;
  if (code === "unsupported") return 422;
  return 500;
}

export const DEFAULT_FORMAT = Object.freeze({
  width: 1920,
  height: 1080,
  fps: 30,
  sampleRate: 48000,
  lufsTarget: -16,
  truePeak: -1.5,
});

/** Formats the editor ships presets for, keyed by the name agents use. */
export const FORMAT_PRESETS = Object.freeze({
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "21:9": { width: 2560, height: 1080 },
  "4k-16:9": { width: 3840, height: 2160 },
});

/** Grade presets are canonical here so FFmpeg plans and agents cannot drift. */
export const GRADE_PRESETS = Object.freeze({
  "clean-studio": { contrast: 1.02, saturation: 1.0, temperature: 0, grain: 0, lut: null },
  "teal-orange": { contrast: 1.08, saturation: 1.12, temperature: 6, grain: 0.02, lut: null },
  "editorial-film": { contrast: 0.96, saturation: 0.94, temperature: -2, grain: 0.06, lut: null },
  "cyber-neon": { contrast: 1.16, saturation: 1.2, temperature: -4, grain: 0.03, lut: null },
});

export const DEFAULT_CAPTIONS = Object.freeze({ style: "rail", maxCharsPerLine: 42, safeArea: 0.08, font: "Inter" });

/** Round to millisecond precision so float noise never reaches a decision. */
export function round(value, places = 3) {
  const factor = 10 ** places;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

export function newId(prefix) {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

/**
 * Stable JSON: object keys sorted, numbers normalised. Two structurally equal
 * projects produce identical strings regardless of key insertion order.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(normaliseScalar(value));
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const keys = Object.keys(value).sort();
  const parts = keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${parts.join(",")}}`;
}

function normaliseScalar(value) {
  if (typeof value === "number" && Number.isFinite(value)) return round(value, 6);
  return value;
}

/** The semantic slice of a project: everything an edit can change except history. */
export function projectContent(project) {
  return {
    schema: project.schema,
    format: project.format,
    tracks: project.tracks,
    captions: project.captions,
    grade: project.grade ?? null,
    models: project.models ?? null,
    markers: project.markers ?? null,
    meta: project.meta?.title ?? null,
  };
}

export function hashProject(project) {
  return createHash("sha256").update(canonicalJson(projectContent(project))).digest("hex");
}

export function hashValue(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

/**
 * @param {{name?: string, ratio?: keyof typeof FORMAT_PRESETS, fps?: number, width?: number, height?: number, lufsTarget?: number, title?: string}} [options]
 */
export function createProject(options = {}) {
  const ratio = options.ratio ?? "16:9";
  const preset = FORMAT_PRESETS[ratio];
  if (!preset) {
    throw new EditorError("invalid_argument", `Unknown ratio "${ratio}".`, {
      allowed: Object.keys(FORMAT_PRESETS),
    });
  }
  const format = {
    ...DEFAULT_FORMAT,
    ...preset,
    ...(options.width ? { width: options.width } : {}),
    ...(options.height ? { height: options.height } : {}),
    ...(options.fps ? { fps: options.fps } : {}),
    ...(options.lufsTarget ? { lufsTarget: options.lufsTarget } : {}),
  };
  const project = {
    schema: PROJECT_SCHEMA,
    id: options.id ?? newId("proj"),
    name: options.name ?? options.title ?? "Untitled edit",
    format,
    tracks: [
      { id: "V1", kind: "video", name: "A-Roll", clips: [] },
      { id: "V2", kind: "video", name: "B-Roll", clips: [] },
      { id: "OV1", kind: "overlay", name: "Graphics", clips: [] },
      { id: "A1", kind: "audio", name: "Program audio", clips: [] },
    ],
    captions: { ...DEFAULT_CAPTIONS },
    grade: { ...GRADE_PRESETS["clean-studio"] },
    models: {},
    meta: {
      title: options.title ?? options.name ?? "Untitled edit",
      createdBy: options.createdBy ?? "agent",
      licence: options.licence ?? null,
      notes: [],
    },
    history: [],
  };
  assertProject(project);
  return project;
}

export function findTrack(project, trackId) {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) {
    throw new EditorError("not_found", `Track "${trackId}" does not exist.`, {
      tracks: project.tracks.map((candidate) => candidate.id),
    });
  }
  return track;
}

export function findClip(project, clipId) {
  for (const track of project.tracks) {
    const index = track.clips.findIndex((clip) => clip.id === clipId);
    if (index >= 0) return { track, clip: track.clips[index], index };
  }
  throw new EditorError("not_found", `Clip "${clipId}" does not exist.`, {
    clips: project.tracks.flatMap((track) => track.clips.map((clip) => clip.id)),
  });
}

/** Timeline length of a clip: source window divided by speed. */
export function clipDuration(clip) {
  const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
  return round((clip.out - clip.in) / speed);
}

export function clipEnd(clip) {
  return round(clip.start + clipDuration(clip));
}

export function trackDuration(track) {
  return round(track.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0));
}

export function projectDuration(project) {
  return round(project.tracks.reduce((max, track) => Math.max(max, trackDuration(track)), 0));
}

export function requireNumber(value, label, { min = -Infinity, max = Infinity } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EditorError("invalid_argument", `${label} must be a finite number.`, { value });
  }
  if (value < min || value > max) {
    throw new EditorError("invalid_argument", `${label} must be between ${min} and ${max}.`, { value });
  }
  return round(value);
}

export function requireString(value, label, { maxLength = 4096, allowEmpty = false } = {}) {
  if (typeof value !== "string") {
    throw new EditorError("invalid_argument", `${label} must be a string.`, { value });
  }
  const trimmed = value.trim();
  if (!allowEmpty && trimmed.length === 0) {
    throw new EditorError("invalid_argument", `${label} must not be empty.`, { value });
  }
  if (trimmed.length > maxLength) {
    throw new EditorError("invalid_argument", `${label} exceeds ${maxLength} characters.`, {
      length: trimmed.length,
    });
  }
  return trimmed;
}

/**
 * Structural validation. Returns errors instead of throwing so the MCP layer can
 * show an agent exactly what it broke and let it retry in the same turn.
 */
export function validateProject(project) {
  const errors = [];
  const warnings = [];

  if (!project || typeof project !== "object") {
    return { ok: false, errors: ["project must be an object"], warnings };
  }
  if (project.schema !== PROJECT_SCHEMA) {
    errors.push(`schema must be "${PROJECT_SCHEMA}" (got ${JSON.stringify(project.schema)})`);
  }
  const format = project.format ?? {};
  for (const key of ["width", "height"]) {
    if (!Number.isInteger(format[key]) || format[key] <= 0) errors.push(`format.${key} must be a positive integer`);
    else if (format[key] % 2 !== 0) errors.push(`format.${key} must be even for yuv420p output`);
  }
  if (!(format.fps > 0 && format.fps <= 240)) errors.push("format.fps must be between 0 and 240");
  if (!Array.isArray(project.tracks) || project.tracks.length === 0) errors.push("project.tracks must be a non-empty array");

  const seenClipIds = new Set();
  for (const track of project.tracks ?? []) {
    if (!["video", "audio", "overlay", "caption"].includes(track.kind)) {
      errors.push(`track ${track.id}: kind must be video|audio|overlay|caption`);
    }
    const clips = [...(track.clips ?? [])].sort((a, b) => a.start - b.start);
    let previousEnd = 0;
    for (const clip of clips) {
      if (seenClipIds.has(clip.id)) errors.push(`duplicate clip id ${clip.id}`);
      seenClipIds.add(clip.id);
      if (!(clip.in >= 0)) errors.push(`clip ${clip.id}: in must be >= 0`);
      if (!(clip.out > clip.in)) errors.push(`clip ${clip.id}: out must be greater than in`);
      if (!(clip.start >= 0)) errors.push(`clip ${clip.id}: start must be >= 0`);
      if (clip.start + 1e-6 < previousEnd) {
        errors.push(`clip ${clip.id} starts at ${clip.start}s, overlapping the previous clip ending at ${previousEnd}s`);
      }
      previousEnd = Math.max(previousEnd, clipEnd(clip));
      if (track.kind === "audio" && clip.volume !== undefined && (clip.volume < 0 || clip.volume > 4)) {
        errors.push(`clip ${clip.id}: volume must be between 0 and 4`);
      }
      if (clip.transition) {
        const max = Math.min(clipDuration(clip), 2) / 2;
        if (!(clip.transition.duration > 0)) errors.push(`clip ${clip.id}: transition duration must be > 0`);
        if (clip.transition.duration > max) {
          errors.push(`clip ${clip.id}: transition ${clip.transition.duration}s exceeds half the clip duration (${round(max)}s)`);
        }
      }
    }
  }

  const captions = project.captions ?? {};
  if (!["drop", "rail", "embed"].includes(captions.style ?? "rail")) {
    errors.push("captions.style must be drop|rail|embed");
  }
  for (const cue of captions.cues ?? []) {
    if (!(cue.end > cue.start)) errors.push(`caption cue ${cue.id}: end must be greater than start`);
    const longest = String(cue.text ?? "").split("\n").reduce((max, line) => Math.max(max, line.length), 0);
    if (longest > (captions.maxCharsPerLine ?? 42)) {
      warnings.push(`caption cue ${cue.id}: line is ${longest} characters, over the ${captions.maxCharsPerLine}-character rail`);
    }
  }

  // grade/models/history are required in the schema but their absence is not a
  // corruption: partial documents (fixtures, hand-written edits) are normalised
  // by the store, so only a wrong *type* is an error.
  if (project.grade !== undefined && (typeof project.grade !== "object" || project.grade === null)) {
    errors.push("project.grade must be an object");
  }
  if (project.models !== undefined && (typeof project.models !== "object" || project.models === null)) {
    errors.push("project.models must be an object");
  }
  if (project.history !== undefined && !Array.isArray(project.history)) errors.push("project.history must be an array");

  return { ok: errors.length === 0, errors, warnings };
}

export function assertProject(project) {
  const result = validateProject(project);
  if (!result.ok) {
    throw new EditorError("validation_failed", "Project failed validation.", { errors: result.errors });
  }
  return project;
}

/** Deep clone via structuredClone so every operation is copy-on-write. */
export function cloneProject(project) {
  return structuredClone(project);
}

/**
 * Record an operation and return the new project. Ops receive a private clone,
 * so a throwing op leaves the caller's document untouched.
 *
 * @template T
 * @param {object} project
 * @param {string} tool
 * @param {Record<string, unknown>} args
 * @param {(draft: any) => T} mutate
 */
export function applyOperation(project, tool, args, mutate) {
  const draft = cloneProject(project);
  const before = hashProject(project);
  const value = mutate(draft);
  assertProject(draft);
  const after = hashProject(draft);
  // Generated ids are random, so replay must be told them or it would rebuild a
  // structurally identical timeline under different ids — and every later
  // operation that references a clip id would then fail. Record them in the args.
  const recorded = structuredClone(args ?? {});
  for (const [key, valueKey] of [["id", "clip"], ["id", "cue"], ["id", "marker"], ["rightId", "right"]]) {
    const generated = value?.[valueKey]?.id;
    if (generated && recorded[key] === undefined) recorded[key] = generated;
  }
  draft.history.push({
    index: draft.history.length,
    tool,
    args: recorded,
    hashBefore: before,
    hashAfter: after,
  });
  assertProject(draft);
  return { project: draft, value };
}

export function summariseProject(project) {
  return {
    id: project.id,
    name: project.name,
    schema: project.schema,
    format: project.format,
    duration: projectDuration(project),
    hash: hashProject(project),
    tracks: project.tracks.map((track) => ({
      id: track.id,
      kind: track.kind,
      name: track.name,
      clips: track.clips.length,
      duration: trackDuration(track),
    })),
    captions: (project.captions?.cues ?? []).length,
    operations: project.history.length,
  };
}
