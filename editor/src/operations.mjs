/**
 * Deterministic editing operations.
 *
 * Every operation is `(project, args) => { project, value }` and is registered
 * once in `OPERATIONS`. The MCP server, the HTTP API and the CLI all read this
 * table, so a tool can never mean two different things depending on which door
 * the agent came through.
 */

import { randomUUID } from "node:crypto";
import { findMotionRecipe } from "./catalog.mjs";
import {
  EditorError,
  GRADE_PRESETS,
  FORMAT_PRESETS,
  applyOperation,
  clipDuration,
  createProject,
  findClip,
  findTrack,
  hashProject,
  hashValue,
  newId,
  projectDuration,
  requireNumber,
  requireString,
  round,
} from "./schema.mjs";

const EPSILON = 1e-6;

export function registerCatalog(module) {
  catalogModule = module;
}

function cloneClip(clip) {
  return structuredClone(clip);
}

/**
 * Shift every clip on a track that starts at or after `from` by `delta`,
 * compressing the gap when delta is negative. Used by ripple and lift edits.
 */
function rippleTrack(track, from, delta, exceptClipId = null) {
  for (const clip of track.clips) {
    if (clip.id === exceptClipId) continue;
    if (clip.start + EPSILON >= from) clip.start = round(Math.max(0, clip.start + delta));
  }
}

function reflowTrack(track) {
  track.clips.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

function assertNoOverlap(track, ignoreClipId = null) {
  const clips = [...track.clips].sort((a, b) => a.start - b.start);
  let previous = null;
  for (const clip of clips) {
    if (clip.id === ignoreClipId) continue;
    if (previous && clip.start + EPSILON < previous.end) {
      throw new EditorError(
        "conflict",
        `Clip ${clip.id} would overlap ${previous.id} on track ${track.id}.`,
        { track: track.id, clip: clip.id, previous: previous.id, previousEnd: previous.end, start: clip.start },
      );
    }
    previous = { id: clip.id, end: round(clip.start + clipDuration(clip)) };
  }
}

function touch(draft) {
  draft.revision = (draft.revision ?? 0) + 1;
  return draft;
}

// ---------------------------------------------------------------------------
// Project-level operations
// ---------------------------------------------------------------------------

function createProjectOp(_project, args) {
  // `create_project` ignores any incoming project: it is the only operation
  // that starts from nothing, which is what makes it safe for an agent to call.
  const project = createProject(args);
  project.revision = 1;
  // The creation is history entry 0. Without it, replay has no base document and
  // undo cannot rebuild anything.
  project.history.push({
    index: 0,
    tool: "create_project",
    args: { ...structuredClone(args ?? {}), id: project.id },
    hashBefore: null,
    hashAfter: hashProject(project),
  });
  return {
    project,
    value: {
      id: project.id,
      name: project.name,
      ratio: args.ratio ?? "16:9",
      format: project.format,
      tracks: project.tracks.map((track) => track.id),
    },
  };
}

function setFormatOp(project, args) {
  return applyOperation(project, "set_format", args, (draft) => {
    const preset = args.ratio ? FORMAT_PRESETS[args.ratio] : null;
    if (args.ratio && !preset) {
      throw new EditorError("invalid_argument", `Unknown ratio "${args.ratio}".`, {
        allowed: Object.keys(FORMAT_PRESETS),
      });
    }
    draft.format = {
      ...draft.format,
      ...(preset ?? {}),
      ...(args.width ? { width: args.width } : {}),
      ...(args.height ? { height: args.height } : {}),
      ...(args.fps ? { fps: args.fps } : {}),
      ...(args.lufsTarget ? { lufsTarget: args.lufsTarget } : {}),
    };
    if (draft.format.width % 2 !== 0 || draft.format.height % 2 !== 0) {
      throw new EditorError("invalid_argument", "Width and height must be even for yuv420p delivery.");
    }
    touch(draft);
    return { format: draft.format };
  });
}

function addTrackOp(project, args) {
  return applyOperation(project, "add_track", args, (draft) => {
    const id = requireString(args.id ?? newId("TRK"), "id", { maxLength: 32 }).toUpperCase();
    if (draft.tracks.some((track) => track.id === id)) {
      throw new EditorError("conflict", `Track "${id}" already exists.`);
    }
    const kind = args.kind ?? "video";
    if (!["video", "audio", "overlay", "caption"].includes(kind)) {
      throw new EditorError("invalid_argument", "kind must be video|audio|overlay|caption.");
    }
    const track = { id, kind, name: args.name ?? id, clips: [] };
    draft.tracks.push(track);
    touch(draft);
    return { track: track.id };
  });
}

function setGradeOp(project, args) {
  return applyOperation(project, "set_grade", args, (draft) => {
    let grade;
    if (args.preset) {
      const preset = GRADE_PRESETS[args.preset];
      if (!preset) {
        throw new EditorError("invalid_argument", `Unknown grade preset "${args.preset}".`, {
          allowed: Object.keys(GRADE_PRESETS),
        });
      }
      grade = { ...preset };
    } else {
      grade = { ...draft.grade };
    }
    for (const key of ["contrast", "saturation", "temperature", "grain"]) {
      if (args[key] !== undefined) grade[key] = requireNumber(args[key], key, { min: -1, max: 4 });
    }
    if (args.lut !== undefined) {
      grade.lut = args.lut === null ? null : requireString(args.lut, "lut", { maxLength: 512 });
    }
    draft.grade = { ...grade, preset: args.preset ?? grade.preset ?? null };
    touch(draft);
    return { grade: draft.grade };
  });
}

function setCaptionsOp(project, args) {
  return applyOperation(project, "set_captions", args, (draft) => {
    if (args.style !== undefined) {
      if (!["drop", "rail", "embed"].includes(args.style)) {
        throw new EditorError("invalid_argument", "style must be drop|rail|embed.");
      }
      draft.captions.style = args.style;
    }
    if (args.maxCharsPerLine !== undefined) {
      draft.captions.maxCharsPerLine = Math.round(requireNumber(args.maxCharsPerLine, "maxCharsPerLine", { min: 12, max: 80 }));
    }
    if (args.safeArea !== undefined) {
      draft.captions.safeArea = requireNumber(args.safeArea, "safeArea", { min: 0, max: 0.25 });
    }
    if (args.font !== undefined) draft.captions.font = requireString(args.font, "font", { maxLength: 64 });
    touch(draft);
    return { captions: { ...draft.captions } };
  });
}

/**
 * Attach a generation/reasoning model to the project so renders can record the
 * exact stack that produced them. Model ids come from `catalog/models.json`.
 */
function attachModelOp(project, args) {
  return applyOperation(project, "attach_model", args, (draft) => {
    const slot = requireString(args.slot, "slot", { maxLength: 32 });
    const model = requireString(args.model, "model", { maxLength: 120 });
    if (args.remove === true) {
      delete draft.models[slot];
    } else {
      draft.models[slot] = {
        model,
        vendor: args.vendor ?? null,
        role: args.role ?? null,
        restricted: Boolean(args.restricted),
      };
    }
    touch(draft);
    return { models: { ...draft.models } };
  });
}

// ---------------------------------------------------------------------------
// Clip operations
// ---------------------------------------------------------------------------

function addClipOp(project, args) {
  return applyOperation(project, "add_clip", args, (draft) => {
    const track = findTrack(draft, args.track ?? "V1");
    const source = requireString(args.source, "source", { maxLength: 1024 });
    const inPoint = requireNumber(args.in ?? 0, "in", { min: 0 });
    const outPoint = requireNumber(args.out, "out", { min: 0 });
    if (outPoint <= inPoint) {
      throw new EditorError("invalid_argument", "out must be greater than in.", { in: inPoint, out: outPoint });
    }
    const start = requireNumber(
      args.start ?? Math.max(0, ...track.clips.map((clip) => round(clip.start + clipDuration(clip)))),
      "start",
      { min: 0 },
    );
    if (args.mode === "insert") {
      rippleTrack(track, start, round((outPoint - inPoint) / (args.speed ?? 1)));
    }
    if (args.id !== undefined && track.clips.some((candidate) => candidate.id === args.id)) {
      throw new EditorError("conflict", `Clip id "${args.id}" is already used on track ${track.id}.`);
    }
    const clip = {
      id: args.id !== undefined ? requireString(args.id, "id", { maxLength: 64 }) : newId("clip"),
      source,
      kind: track.kind,
      in: inPoint,
      out: outPoint,
      start,
      speed: args.speed === undefined ? 1 : requireNumber(args.speed, "speed", { min: 0.125, max: 8 }),
      volume: args.volume === undefined ? (track.kind === "audio" ? 1 : null) : requireNumber(args.volume, "volume", { min: 0, max: 4 }),
      label: args.label ?? null,
      motion: args.motion ?? null,
      transition: null,
      notes: args.notes ?? null,
    };
    track.clips.push(clip);
    reflowTrack(track);
    assertNoOverlap(track);
    touch(draft);
    return { clip: cloneClip(clip), track: track.id };
  });
}

/** Find the track for a clip, so operations can re-validate the right track. */
function owningTrack(draft, clipId) {
  const { track, clip, index } = findClip(draft, clipId);
  return { track, clip, index };
}

function trimClipOp(project, args) {
  return applyOperation(project, "trim_clip", args, (draft) => {
    const { track, clip } = owningTrack(draft, args.clipId);
    if (args.in !== undefined) clip.in = requireNumber(args.in, "in", { min: 0 });
    if (args.out !== undefined) clip.out = requireNumber(args.out, "out", { min: 0 });
    if (args.start !== undefined) clip.start = requireNumber(args.start, "start", { min: 0 });
    if (!(clip.out > clip.in)) {
      throw new EditorError("invalid_argument", "trim would leave out <= in.", { in: clip.in, out: clip.out });
    }
    reflowTrack(track);
    assertNoOverlap(track, clip.id);
    touch(draft);
    return { clip: cloneClip(clip), duration: clipDuration(clip) };
  });
}

function moveClipOp(project, args) {
  return applyOperation(project, "move_clip", args, (draft) => {
    const { track, clip } = owningTrack(draft, args.clipId);
    const target = args.track ? findTrack(draft, args.track) : track;
    if (target.kind !== track.kind) {
      throw new EditorError("invalid_argument", `Cannot move a ${track.kind} clip onto a ${target.kind} track.`);
    }
    const start = requireNumber(args.start, "start", { min: 0 });
    if (target.id !== track.id) {
      track.clips = track.clips.filter((candidate) => candidate.id !== clip.id);
      clip.start = start;
      target.clips.push(clip);
      reflowTrack(target);
      reflowTrack(track);
      assertNoOverlap(target, clip.id);
    } else {
      clip.start = start;
      reflowTrack(track);
      assertNoOverlap(track, clip.id);
    }
    touch(draft);
    return { clip: cloneClip(clip), track: target.id };
  });
}

function splitClipOp(project, args) {
  return applyOperation(project, "split_clip", args, (draft) => {
    const { track, clip, index } = owningTrack(draft, args.clipId);
    const at = requireNumber(args.at, "at", { min: 0 });
    const speed = clip.speed ?? 1;
    const offset = round((at - clip.start) * speed);
    const sourcePoint = round(clip.in + offset);
    if (offset <= EPSILON || sourcePoint >= clip.out - EPSILON) {
      throw new EditorError("invalid_argument", "Split point must fall strictly inside the clip.", {
        clipStart: clip.start,
        clipEnd: round(clip.start + clipDuration(clip)),
        at,
      });
    }
    const right = {
      ...cloneClip(clip),
      id: args.rightId ?? newId("clip"),
      in: sourcePoint,
      start: at,
    };
    clip.out = sourcePoint;
    track.clips.splice(index + 1, 0, right);
    reflowTrack(track);
    assertNoOverlap(track);
    touch(draft);
    return { left: cloneClip(clip), right: cloneClip(right) };
  });
}

function removeClipOp(project, args) {
  return applyOperation(project, "remove_clip", args, (draft) => {
    const { track, clip } = owningTrack(draft, args.clipId);
    const removed = cloneClip(clip);
    track.clips = track.clips.filter((candidate) => candidate.id !== clip.id);
    if (args.ripple !== false) {
      const duration = clipDuration(removed);
      rippleTrack(track, removed.start, -duration, null);
    }
    reflowTrack(track);
    assertNoOverlap(track);
    touch(draft);
    return { removed, rippled: args.ripple !== false };
  });
}

function setTransitionOp(project, args) {
  return applyOperation(project, "set_transition", args, (draft) => {
    const { clip } = owningTrack(draft, args.clipId);
    if (args.remove === true) {
      clip.transition = null;
      touch(draft);
      return { clip: cloneClip(clip) };
    }
    const type = args.type ?? "crossfade";
    const known = ["crossfade", "whip-pan", "zoom-through", "cut-the-curve", "waterfall", "dip-to-black"];
    if (!known.includes(type)) {
      throw new EditorError("invalid_argument", `Unknown transition "${type}".`, { allowed: known });
    }
    const duration = requireNumber(args.duration ?? 0.4, "duration", { min: 0.04, max: 2 });
    const ceiling = round(Math.min(clipDuration(clip), 2) / 2);
    if (duration > ceiling) {
      throw new EditorError("invalid_argument", `Transition of ${duration}s exceeds half the clip (${ceiling}s).`, {
        clipDuration: clipDuration(clip),
        ceiling,
      });
    }
    clip.transition = { type, duration, direction: args.direction ?? "left" };
    touch(draft);
    return { clip: cloneClip(clip) };
  });
}

function setSpeedOp(project, args) {
  return applyOperation(project, "set_speed", args, (draft) => {
    const { track, clip } = owningTrack(draft, args.clipId);
    clip.speed = requireNumber(args.speed, "speed", { min: 0.125, max: 8 });
    if (args.ramp !== undefined) {
      clip.speedRamp = args.ramp
        ? {
            from: requireNumber(args.ramp.from ?? clip.speed, "ramp.from", { min: 0.125, max: 8 }),
            to: requireNumber(args.ramp.to ?? clip.speed, "ramp.to", { min: 0.125, max: 8 }),
            curve: args.ramp.curve ?? "linear",
          }
        : null;
    }
    reflowTrack(track);
    assertNoOverlap(track, clip.id);
    touch(draft);
    return { clip: cloneClip(clip), duration: clipDuration(clip) };
  });
}

function setVolumeOp(project, args) {
  return applyOperation(project, "set_volume", args, (draft) => {
    const { track, clip } = owningTrack(draft, args.clipId);
    if (track.kind !== "audio") {
      throw new EditorError("invalid_argument", `Clip ${clip.id} is on a ${track.kind} track; volume applies to audio only.`);
    }
    clip.volume = requireNumber(args.volume, "volume", { min: 0, max: 4 });
    if (args.duck !== undefined) {
      clip.duck = args.duck
        ? {
            amountDb: requireNumber(args.duck.amountDb ?? -12, "duck.amountDb", { min: -30, max: 0 }),
            attack: requireNumber(args.duck.attack ?? 0.25, "duck.attack", { min: 0.01, max: 2 }),
            release: requireNumber(args.duck.release ?? 0.6, "duck.release", { min: 0.05, max: 3 }),
          }
        : null;
    }
    touch(draft);
    return { clip: cloneClip(clip) };
  });
}

/**
 * Motion graphics on an overlay clip. The recipe id is checked against the local
 * catalog so an agent can't invent a motion type the renderer won't honour.
 */
function addMotionOp(project, args) {
  return applyOperation(project, "add_motion", args, (draft) => {
    const track = findTrack(draft, args.track ?? "OV1");
    if (track.kind !== "overlay" && track.kind !== "video") {
      throw new EditorError("invalid_argument", "Motion graphics belong on an overlay or video track.");
    }
    const start = requireNumber(args.start, "start", { min: 0 });
    const duration = requireNumber(args.duration ?? 2, "duration", { min: 0.2, max: 120 });
    const recipe = requireString(args.recipe, "recipe", { maxLength: 120 });
    // Validated against the catalog so an agent cannot place a recipe that no
    // engine knows how to render. `catalog.mjs` only imports `schema.mjs`, so
    // this stays acyclic.
    const known = findMotionRecipe(recipe);
    const clip = {
      id: args.id !== undefined ? requireString(args.id, "id", { maxLength: 64 }) : newId("motion"),
      source: `motion://${recipe}`,
      kind: "overlay",
      in: 0,
      out: duration,
      start,
      speed: 1,
      volume: null,
      label: args.label ?? recipe,
      motion: {
        recipe,
        params: args.params ?? {},
        seed: args.seed === undefined ? null : Math.trunc(requireNumber(args.seed, "seed", { min: 0 })),
        doctrine: args.doctrine ?? known.doctrine,
      },
      transition: null,
      notes: null,
    };
    track.clips.push(clip);
    reflowTrack(track);
    assertNoOverlap(track);
    touch(draft);
    return { clip: cloneClip(clip) };
  });
}

// ---------------------------------------------------------------------------
// Captions, markers, queries
// ---------------------------------------------------------------------------

function addCaptionOp(project, args) {
  return applyOperation(project, "add_caption", args, (draft) => {
    const start = requireNumber(args.start, "start", { min: 0 });
    const end = requireNumber(args.end, "end", { min: 0 });
    if (end <= start) throw new EditorError("invalid_argument", "Caption end must be after start.");
    const text = requireString(args.text, "text", { maxLength: 600 });
    const cues = draft.captions.cues ?? [];
    cues.push({
      id: args.id ?? newId("cue"),
      start,
      end,
      text,
      emph: Array.isArray(args.emph) ? args.emph.map((word) => String(word)) : [],
    });
    cues.sort((a, b) => a.start - b.start);
    draft.captions.cues = cues;
    touch(draft);
    return { cue: cues.find((cue) => cue.start === start && cue.text === text) };
  });
}

function removeCaptionOp(project, args) {
  return applyOperation(project, "remove_caption", args, (draft) => {
    const cues = draft.captions.cues ?? [];
    const index = cues.findIndex((cue) => cue.id === args.cueId);
    if (index < 0) throw new EditorError("not_found", `Caption cue "${args.cueId}" does not exist.`);
    const [removed] = cues.splice(index, 1);
    touch(draft);
    return { removed };
  });
}

function addMarkerOp(project, args) {
  return applyOperation(project, "add_marker", args, (draft) => {
    draft.markers = draft.markers ?? [];
    const marker = {
      id: args.id !== undefined ? requireString(args.id, "id", { maxLength: 64 }) : newId("mark"),
      at: requireNumber(args.at, "at", { min: 0 }),
      label: requireString(args.label, "label", { maxLength: 160 }),
      kind: args.kind ?? "beat",
      note: args.note ?? null,
    };
    draft.markers.push(marker);
    draft.markers.sort((a, b) => a.at - b.at);
    touch(draft);
    return { marker };
  });
}

function annotateOp(project, args) {
  return applyOperation(project, "annotate", args, (draft) => {
    const note = requireString(args.note, "note", { maxLength: 2000 });
    draft.meta.notes.push({ note, author: args.author ?? "agent", ref: args.ref ?? null });
    touch(draft);
    return { notes: draft.meta.notes.length };
  });
}

function inspectOp(project) {
  // Read-only: returns the same project object with no mutation recorded.
  return {
    project,
    value: {
      duration: projectDuration(project),
      format: project.format,
      grade: project.grade,
      captions: project.captions,
      markers: project.markers ?? [],
      tracks: project.tracks,
      models: project.models,
      history: project.history.length,
    },
  };
}

/**
 * The tool registry. `kind` tells the MCP layer whether the call changes the
 * document; read tools are always safe to call in parallel.
 */
export const OPERATIONS = Object.freeze({
  create_project: { kind: "write", op: createProjectOp, summary: "Start a new project at a ratio and frame rate." },
  set_format: { kind: "write", op: setFormatOp, summary: "Change resolution, ratio, fps or loudness target." },
  add_track: { kind: "write", op: addTrackOp, summary: "Add a video, audio, overlay or caption track." },
  add_clip: { kind: "write", op: addClipOp, summary: "Place a source range on a track; insert mode ripples." },
  trim_clip: { kind: "write", op: trimClipOp, summary: "Move in/out/start points without re-encoding." },
  move_clip: { kind: "write", op: moveClipOp, summary: "Reposition a clip, optionally onto another track." },
  split_clip: { kind: "write", op: splitClipOp, summary: "Split a clip at a timeline time." },
  remove_clip: { kind: "write", op: removeClipOp, summary: "Delete a clip, rippling the gap shut by default." },
  set_transition: { kind: "write", op: setTransitionOp, summary: "Set a seam transition on a clip head." },
  set_speed: { kind: "write", op: setSpeedOp, summary: "Set speed, or a speed ramp from one rate to another." },
  set_volume: { kind: "write", op: setVolumeOp, summary: "Set audio gain and ducking on a clip." },
  add_motion: { kind: "write", op: addMotionOp, summary: "Place a motion-graphics recipe on an overlay track." },
  add_caption: { kind: "write", op: addCaptionOp, summary: "Add a timed caption cue." },
  remove_caption: { kind: "write", op: removeCaptionOp, summary: "Remove a caption cue." },
  set_captions: { kind: "write", op: setCaptionsOp, summary: "Set caption style, rail width and safe area." },
  set_grade: { kind: "write", op: setGradeOp, summary: "Apply a grade preset or override grade values." },
  attach_model: { kind: "write", op: attachModelOp, summary: "Record which model filled a pipeline slot." },
  add_marker: { kind: "write", op: addMarkerOp, summary: "Drop a beat, cue or review marker." },
  annotate: { kind: "write", op: annotateOp, summary: "Leave a note for the next agent or editor." },
  inspect: { kind: "read", op: inspectOp, summary: "Read the full timeline state." },
});

export function runOperation(name, project, args = {}) {
  const entry = OPERATIONS[name];
  if (!entry) {
    throw new EditorError("invalid_argument", `Unknown operation "${name}".`, {
      allowed: Object.keys(OPERATIONS),
    });
  }
  return entry.op(project, args);
}

/** A stable fingerprint of a tool call, used for idempotent retries. */
export function operationFingerprint(name, args) {
  const { requestId: _ignored, ...rest } = args ?? {};
  return hashValue({ name, args: rest });
}

export { randomUUID };
