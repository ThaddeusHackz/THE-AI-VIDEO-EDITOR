#!/usr/bin/env node
/**
 * Model Context Protocol server for the inbuilt AI video editor.
 *
 * Transport: newline-delimited JSON-RPC 2.0 over stdio (the MCP stdio transport).
 * No dependencies: a client only needs Node 22 and this file.
 *
 * What an agent can do through it:
 *   - author a timeline (clips, trims, splits, transitions, speed ramps)
 *   - place motion-graphics recipes that the HyperFrames/Remotion engines own
 *   - caption, grade, mark beats and annotate for the next agent
 *   - read back an exact FFmpeg render plan and, if the operator opts in, run it
 *
 * Safety: rendering spawns a local process, so it stays disabled unless
 * `AI_VIDEO_EDITOR_ALLOW_RENDER=1` is set. Everything else is pure file state.
 */

import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EditorError, EDITOR_VERSION, PROJECT_SCHEMA, summariseProject } from "./schema.mjs";
import { OPERATIONS, runOperation } from "./operations.mjs";
import { FileStore, assertSessionId, sessionEnvelope } from "./store.mjs";
import { buildRenderPlan, probeCapabilities, renderProject } from "./plan.mjs";
import { undoProject } from "./history.mjs";
import { captionBlocks, captionStyleFor } from "./captions.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

let stdoutClosed = false;
process.stdout.on("error", (error) => {
  if (error?.code === "EPIPE") stdoutClosed = true;
  else throw error;
});

const stateDir = process.env.AI_VIDEO_EDITOR_STATE ?? join(HERE, "..", ".state");
const allowRender = process.env.AI_VIDEO_EDITOR_ALLOW_RENDER === "1";

/**
 * Runtime a tool call executes against. The stdio server uses the default; the
 * HTTP server passes its own store so both surfaces write the same directory.
 * @type {{store: import("./store.mjs").FileStore | any, allowRender: boolean, stateDir: string}}
 */
const defaultRuntime = { store: new FileStore({ dir: stateDir }), allowRender, stateDir };

function log(...parts) {
  // stdout is the protocol channel; all human logging goes to stderr.
  process.stderr.write(`[editor-mcp] ${parts.join(" ")}\n`);
}

function text(value) {
  return { type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) };
}

// ---------------------------------------------------------------------------
// JSON Schema fragments, shared by tool definitions
// ---------------------------------------------------------------------------

const sessionSchema = {
  type: "string",
  description: "Session id. Same id = same timeline. Omit to use \"default\".",
  default: "default",
  pattern: "^[A-Za-z0-9._-]{1,64}$",
};

const revisionSchema = {
  type: "integer",
  description: "Revision you last read. If another agent has advanced the session you get a 409-style conflict instead of a silent overwrite.",
  minimum: 0,
};

const ratioSchema = {
  type: "string",
  enum: ["16:9", "9:16", "1:1", "4:5", "21:9", "4k-16:9"],
};

function schema(properties, required = []) {
  return { type: "object", properties, required, additionalProperties: false };
}

const TOOL_DEFS = [
  {
    name: "create_project",
    description:
      "Create a new timeline. Call this first. Wipes the session it targets: every later tool is additive.",
    inputSchema: schema(
      {
        session: sessionSchema,
        title: { type: "string", maxLength: 200, description: "Working title, also used as the name." },
        ratio: { ...ratioSchema, default: "16:9" },
        fps: { type: "integer", enum: [23.976, 24, 25, 29.97, 30, 50, 59.94, 60], default: 30 },
        lufsTarget: { type: "number", description: "Integrated loudness target in LUFS. House default -16.", default: -16 },
        licence: { type: "string", description: "Rights note for the footage. Record it now, not after delivery." },
      },
      [],
    ),
  },
  {
    name: "set_format",
    description: "Change ratio, resolution, frame rate or loudness target. Re-validate before any long render.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        ratio: ratioSchema,
        width: { type: "integer", minimum: 16, maximum: 7680 },
        height: { type: "integer", minimum: 16, maximum: 4320 },
        fps: { type: "number", exclusiveMinimum: 0, maximum: 240 },
        lufsTarget: { type: "number", minimum: -30, maximum: -5 },
      },
      [],
    ),
  },
  {
    name: "add_clip",
    description:
      "Place a source range on a track. Times are seconds. `in`/`out` address the source file; `start` is where it lands on the timeline. mode=insert ripples later clips right.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        track: { type: "string", default: "V1", description: "Track id. Defaults: V1 A-Roll, V2 B-Roll, OV1 Graphics, A1 Program audio." },
        source: { type: "string", description: "Absolute path or URL of the media file." },
        in: { type: "number", minimum: 0, default: 0 },
        out: { type: "number", minimum: 0, description: "Source out point in seconds. Must be greater than in." },
        start: { type: "number", minimum: 0, description: "Timeline position. Defaults to the end of the track." },
        speed: { type: "number", minimum: 0.125, maximum: 8, default: 1 },
        volume: { type: "number", minimum: 0, maximum: 4, description: "Audio gain for audio-track clips." },
        label: { type: "string", maxLength: 200 },
        mode: { type: "string", enum: ["overwrite", "insert"], default: "overwrite" },
      },
      ["source", "out"],
    ),
  },
  {
    name: "trim_clip",
    description: "Move a clip's in point, out point or timeline start without touching the source file.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        in: { type: "number", minimum: 0 },
        out: { type: "number", minimum: 0 },
        start: { type: "number", minimum: 0 },
      },
      ["clipId"],
    ),
  },
  {
    name: "move_clip",
    description: "Reposition a clip on its track, or move it to another track of the same kind.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        start: { type: "number", minimum: 0 },
        track: { type: "string" },
      },
      ["clipId", "start"],
    ),
  },
  {
    name: "split_clip",
    description: "Split a clip at a timeline time. Returns both halves' ids.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        at: { type: "number", minimum: 0, description: "Timeline seconds, strictly inside the clip." },
      },
      ["clipId", "at"],
    ),
  },
  {
    name: "remove_clip",
    description: "Delete a clip. Ripples the gap shut unless ripple=false.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        ripple: { type: "boolean", default: true },
      },
      ["clipId"],
    ),
  },
  {
    name: "set_transition",
    description:
      "Set the transition on a clip head. Duration is capped at half the clip so a seam can never swallow a shot.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        type: {
          type: "string",
          enum: ["crossfade", "whip-pan", "zoom-through", "cut-the-curve", "waterfall", "dip-to-black"],
        },
        duration: { type: "number", minimum: 0.04, maximum: 2, default: 0.4 },
        direction: { type: "string", enum: ["left", "right", "up", "down", "forward", "back"], default: "left" },
        remove: { type: "boolean", description: "Set true to clear the transition." },
      },
      ["clipId"],
    ),
  },
  {
    name: "set_speed",
    description: "Set playback speed, or a ramp that eases from one rate to another.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        speed: { type: "number", minimum: 0.125, maximum: 8 },
        ramp: {
          type: ["object", "null"],
          properties: {
            from: { type: "number", minimum: 0.125, maximum: 8 },
            to: { type: "number", minimum: 0.125, maximum: 8 },
            curve: { type: "string", enum: ["linear", "smoothstep"] },
          },
          additionalProperties: false,
        },
      },
      ["clipId", "speed"],
    ),
  },
  {
    name: "set_volume",
    description: "Set gain on an audio clip and optionally its ducking envelope against the voice track.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        clipId: { type: "string" },
        volume: { type: "number", minimum: 0, maximum: 4 },
        duck: {
          type: ["object", "null"],
          properties: {
            amountDb: { type: "number", minimum: -30, maximum: 0 },
            attack: { type: "number", minimum: 0.01, maximum: 2 },
            release: { type: "number", minimum: 0.05, maximum: 3 },
          },
          additionalProperties: false,
        },
      },
      ["clipId", "volume"],
    ),
  },
  {
    name: "add_motion",
    description:
      "Place a motion-graphics recipe on an overlay track. Recipe ids come from list_catalog(kind=motion). FFmpeg cannot author these: render the plate with the owning engine and register it with get_render_plan's plates argument.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        track: { type: "string", default: "OV1" },
        recipe: { type: "string", description: "e.g. kinetic-type, cut-the-curve, dolly-zoom, lower-third." },
        start: { type: "number", minimum: 0 },
        duration: { type: "number", minimum: 0.2, maximum: 120, default: 2 },
        params: { type: "object", description: "Recipe-specific values (text, colours, easing)." },
        seed: { type: "integer", minimum: 0, description: "Seed for deterministic randomness." },
        doctrine: { type: "string", description: "Skill that governs the motion. Default motion-doctrine." },
      },
      ["recipe", "start"],
    ),
  },
  {
    name: "add_caption",
    description: "Add a timed caption cue. Keep lines under the configured rail width.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        start: { type: "number", minimum: 0 },
        end: { type: "number", minimum: 0 },
        text: { type: "string", maxLength: 600 },
        emph: { type: "array", items: { type: "string" }, description: "Words to escalate to an embed." },
      },
      ["start", "end", "text"],
    ),
  },
  {
    name: "remove_caption",
    description: "Remove one caption cue by id.",
    inputSchema: schema(
      { session: sessionSchema, revision: revisionSchema, cueId: { type: "string" } },
      ["cueId"],
    ),
  },
  {
    name: "set_captions",
    description: "Set caption style (drop | rail | embed), rail width, safe area or font.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        style: { type: "string", enum: ["drop", "rail", "embed"] },
        maxCharsPerLine: { type: "integer", minimum: 12, maximum: 80 },
        safeArea: { type: "number", minimum: 0, maximum: 0.25 },
        font: { type: "string", maxLength: 64 },
      },
      [],
    ),
  },
  {
    name: "set_grade",
    description: "Apply a grade preset, or override individual values.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        preset: { type: "string", enum: ["clean-studio", "teal-orange", "editorial-film", "cyber-neon"] },
        contrast: { type: "number", minimum: 0, maximum: 4 },
        saturation: { type: "number", minimum: 0, maximum: 4 },
        temperature: { type: "number", minimum: -1, maximum: 1 },
        grain: { type: "number", minimum: 0, maximum: 1 },
        lut: { type: ["string", "null"], description: "Path to a .cube LUT, or null to clear." },
      },
      [],
    ),
  },
  {
    name: "attach_model",
    description:
      "Record which model filled a pipeline slot so the render is reproducible. Ids come from list_catalog(kind=models).",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        slot: { type: "string", description: "e.g. reasoning, everyday, footage_review, voice, music." },
        model: { type: "string", description: "Catalog id, e.g. gemini-4-neon." },
        vendor: { type: "string" },
        role: { type: "string" },
        restricted: { type: "boolean" },
        remove: { type: "boolean" },
      },
      ["slot", "model"],
    ),
  },
  {
    name: "add_marker",
    description: "Drop a beat, cue or review marker on the timeline.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        at: { type: "number", minimum: 0 },
        label: { type: "string", maxLength: 160 },
        kind: { type: "string", enum: ["beat", "cue", "review", "sync"], default: "beat" },
        note: { type: "string", maxLength: 2000 },
      },
      ["at", "label"],
    ),
  },
  {
    name: "annotate",
    description: "Leave a note for the next agent or human editor. Notes survive every later edit.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        note: { type: "string", maxLength: 2000 },
        author: { type: "string", maxLength: 80 },
        ref: { type: "string", maxLength: 200, description: "Clip id, marker id or timecode this note is about." },
      },
      ["note"],
    ),
  },
  {
    name: "inspect",
    description: "Read the full timeline: every track, clip, caption, marker and recorded model.",
    inputSchema: schema({ session: sessionSchema }, []),
  },
  {
    name: "get_captions",
    description:
      "Read the caption track as timed display blocks (already wrapped and paginated for the active style), or as SRT / WebVTT text ready to hand to a platform.",
    inputSchema: schema(
      {
        session: sessionSchema,
        format: { type: "string", enum: ["blocks", "srt", "vtt"], default: "blocks" },
      },
      [],
    ),
  },
  {
    name: "get_render_plan",
    description:
      "Return the exact FFmpeg argv and filtergraph that would render this timeline, without running it. Includes plates for motion clips, warnings, and a size estimate.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        plates: {
          type: "object",
          description: "Map a motion recipe id (or clip id) to a pre-rendered plate file path.",
          additionalProperties: { type: "string" },
        },
        crf: { type: "integer", minimum: 0, maximum: 51, default: 18 },
        preset: { type: "string", default: "medium" },
        output: { type: "string", default: "out/edit.mp4" },
      },
      [],
    ),
  },
  {
    name: "render",
    description:
      "Render the timeline with FFmpeg. Disabled unless the operator set AI_VIDEO_EDITOR_ALLOW_RENDER=1. Prefer get_render_plan in a review loop, then render once.",
    inputSchema: schema(
      {
        session: sessionSchema,
        revision: revisionSchema,
        plates: { type: "object", additionalProperties: { type: "string" } },
        output: { type: "string", default: "out/edit.mp4" },
        crf: { type: "integer", minimum: 0, maximum: 51, default: 18 },
      },
      [],
    ),
  },
  {
    name: "undo",
    description: "Step back one operation by replaying history minus the last entry. Refuses if the session was not started by create_project.",
    inputSchema: schema({ session: sessionSchema, revision: revisionSchema }, []),
  },
  {
    name: "list_sessions",
    description: "List session ids on this machine with their revision and duration.",
    inputSchema: schema({}, []),
  },
  {
    name: "list_catalog",
    description:
      "Read the capability catalog: models (with context, price and evidence tier), motion recipes, studio presets and tools. Filter by kind.",
    inputSchema: schema(
      {
        kind: { type: "string", enum: ["models", "motion", "studios", "tools", "all"], default: "all" },
      },
      [],
    ),
  },
  {
    name: "capabilities",
    description: "Report the local FFmpeg build, available encoders, the schema version and whether rendering is enabled.",
    inputSchema: schema({}, []),
  },
];

// ---------------------------------------------------------------------------
// Tool dispatch
// ---------------------------------------------------------------------------

function sessionOf(args) {
  return assertSessionId(args?.session ?? "default");
}

function stripSession(args) {
  const { session: _session, revision: _revision, ...rest } = args ?? {};
  return rest;
}

function withSession(id, payload) {
  return { session: id, ...payload };
}

async function callTool(name, rawArgs, runtime = defaultRuntime) {
  const { store, allowRender: canRender, stateDir: runtimeStateDir } = runtime;
  const args = rawArgs ?? {};
  const id = sessionOf(args);

  if (name === "create_project") {
    const result = store.write(id, undefined, (project) => {
      const outcome = runOperation("create_project", project, stripSession(args));
      return outcome;
    });
    return withSession(id, {
      revision: result.revision,
      created: true,
      ...result.value,
      summary: summariseProject(result.project),
    });
  }

  if (name === "inspect") {
    const session = store.read(id);
    return withSession(id, {
      revision: session.revision,
      updatedAt: session.updatedAt,
      ...runOperation("inspect", session.project, {}).value,
      summary: summariseProject(session.project),
    });
  }

  if (name === "undo") {
    const result = store.write(id, args.revision, (project) => undoProject(project));
    return withSession(id, { revision: result.revision, ...result.value });
  }

  if (name === "list_sessions") {
    return {
      sessions: store.list().map((sessionId) => {
        const session = store.read(sessionId);
        return { id: sessionId, revision: session.revision, updatedAt: session.updatedAt, duration: summariseProject(session.project).duration };
      }),
    };
  }

  if (name === "list_catalog") {
    const catalog = JSON.parse(readFileSync(join(HERE, "..", "catalog", "models.json"), "utf8"));
    const kind = args.kind ?? "all";
    return {
      snapshot: catalog.snapshot,
      evidenceTiers: catalog.evidenceTiers,
      models: kind === "all" || kind === "models" ? catalog.models : undefined,
      motionRecipes: kind === "all" || kind === "motion" ? catalog.motionRecipes : undefined,
      studios: kind === "all" || kind === "studios" ? catalog.studios : undefined,
      tools: kind === "all" || kind === "tools" ? catalog.tools : undefined,
    };
  }

  if (name === "capabilities") {
    return {
      schema: PROJECT_SCHEMA,
      editorVersion: EDITOR_VERSION,
      renderEnabled: allowRender,
      stateDir: runtimeStateDir,
      protocols: SUPPORTED_PROTOCOLS,
      runtime: await probeCapabilities(),
    };
  }

  if (name === "get_captions") {
    const session = store.read(id);
    const style = captionStyleFor(session.project.captions ?? {});
    const blocks = captionBlocks(session.project.captions ?? {}, style);
    const format = args.format ?? "blocks";
    if (format === "blocks") {
      return withSession(id, { revision: session.revision, style, blocks });
    }
    const text =
      format === "vtt" ? toVtt(blocks) : toSrt(blocks);
    return withSession(id, { revision: session.revision, style, format, text, blocks: blocks.length });
  }

  if (name === "get_render_plan") {
    const session = store.read(id);
    const plan = buildRenderPlan(session.project, {
      plates: args.plates,
      crf: args.crf,
      preset: args.preset,
      output: args.output,
      burnCaptions: true,
    });
    return withSession(id, { revision: session.revision, plan });
  }

  if (name === "render") {
    if (!canRender) {
      throw new EditorError(
        "unsupported",
        "Rendering is disabled. Set AI_VIDEO_EDITOR_ALLOW_RENDER=1 when starting the server, or call get_render_plan and render outside the agent.",
      );
    }
    const session = store.read(id);
    const result = await renderProject(session.project, {
      plates: args.plates,
      output: args.output,
      crf: args.crf,
    });
    return withSession(id, { revision: session.revision, output: result.output, duration: result.duration });
  }

  const entry = OPERATIONS[name];
  if (!entry || entry.kind !== "write") {
    throw new EditorError("invalid_argument", `Unknown tool "${name}".`, {
      allowed: TOOL_DEFS.map((def) => def.name),
    });
  }
  const result = store.write(id, args.revision, (project) => runOperation(name, project, stripSession(args)));
  return withSession(id, {
    revision: result.revision,
    ...result.value,
    summary: summariseProject(result.project),
  });
}

function subtitleTimestamp(seconds, separator) {
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor((ms % 3_600_000) / 60_000))}:${pad(Math.floor((ms % 60_000) / 1000))}${separator}${pad(ms % 1000, 3)}`;
}

export function toSrt(blocks) {
  return `${blocks
    .map((block, index) => `${index + 1}\n${subtitleTimestamp(block.start, ",")} --> ${subtitleTimestamp(block.end, ",")}\n${block.text}`)
    .join("\n\n")}\n`;
}

export function toVtt(blocks) {
  return `WEBVTT\n\n${blocks
    .map((block, index) => `${index + 1}\n${subtitleTimestamp(block.start, ".")} --> ${subtitleTimestamp(block.end, ".")}\n${block.text}`)
    .join("\n\n")}\n`;
}

// ---------------------------------------------------------------------------
// JSON-RPC loop
// ---------------------------------------------------------------------------

function send(message) {
  // A client that closes stdin mid-response must not crash the server: EPIPE is
  // a clean shutdown, not an internal error.
  if (stdoutClosed) return;
  try {
    process.stdout.write(`${JSON.stringify(message)}\n`);
  } catch (error) {
    if (error?.code === "EPIPE") stdoutClosed = true;
    else throw error;
  }
}

function reply(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function fail(id, code, message, data) {
  send({ jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } });
}

async function handle(message, runtime = defaultRuntime) {
  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  try {
    switch (method) {
      case "initialize": {
        const requested = params?.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0];
        reply(id, {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: "ai-video-editor",
            version: EDITOR_VERSION,
            title: "AI Video Editor",
            websiteUrl: "https://github.com/ThaddeusHackz/THE-AI-VIDEO-EDITOR",
          },
          instructions: [
            "Inbuilt non-linear video editor. Start with create_project, then add_clip per source range.",
            "Times are seconds; `in`/`out` address the source, `start` is the timeline position.",
            "Pass the revision you read back with every write. A mismatch returns a conflict instead of overwriting another agent's edit.",
            "Motion graphics are recipes owned by the HyperFrames and Remotion engines; get_render_plan lists the plates still needed.",
            "Read list_catalog before choosing a model: it carries price, context, evidence tier and the restricted set.",
            "Call inspect before and after a batch of edits, and get_render_plan before any render.",
          ].join("\n"),
        });
        return;
      }
      case "notifications/initialized":
      case "notifications/cancelled":
        return;
      case "ping":
        reply(id, {});
        return;
      case "tools/list":
        reply(id, { tools: TOOL_DEFS });
        return;
      case "tools/call": {
        const name = params?.name;
        if (!name) {
          fail(id, -32602, "tools/call requires a name");
          return;
        }
        try {
          const result = await callTool(name, params.arguments ?? {}, runtime);
          reply(id, { content: [text(result)], isError: false });
        } catch (error) {
          if (error instanceof EditorError) {
            reply(id, {
              content: [text({ error: error.code, message: error.message, ...error.details })],
              isError: true,
            });
          } else {
            log("tool error", name, error?.stack ?? String(error));
            reply(id, { content: [text({ error: "internal", message: String(error?.message ?? error) })], isError: true });
          }
        }
        return;
      }
      case "resources/list":
        reply(id, { resources: [] });
        return;
      case "prompts/list":
        reply(id, { prompts: [] });
        return;
      default:
        if (!isNotification) fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (error) {
    log("rpc error", error?.stack ?? String(error));
    if (!isNotification) fail(id, -32603, error?.message ?? "internal error");
  }
}

function start() {
  log(`ready — schema ${PROJECT_SCHEMA}, render ${defaultRuntime.allowRender ? "enabled" : "disabled"}, state ${defaultRuntime.stateDir}`);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      fail(null, -32700, "Parse error");
      return;
    }
    void handle(message, defaultRuntime);
  });
  rl.on("close", () => {
    log("stdin closed, exiting");
    process.exit(0);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) start();

export { TOOL_DEFS, callTool, handle, defaultRuntime };
