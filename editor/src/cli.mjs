#!/usr/bin/env node
/**
 * `ai-video-editor` — the local operator CLI for the inbuilt editor.
 *
 * Doubles as the agent escape hatch: any tool in TOOL_DEFS can be called with
 * JSON arguments, which is handy when debugging an MCP client, because you get
 * the same result envelope with the same revision semantics.
 *
 *   node editor/src/cli.mjs serve            # HTTP + timeline UI on :4317
 *   node editor/src/cli.mjs mcp              # MCP over stdio
 *   node editor/src/cli.mjs new --session demo --ratio 9:16 --fps 30 --title "..."
 *   node editor/src/cli.mjs call add_clip --session demo --json '{"track":"V1","source":"./a.mp4","out":8}'
 *   node editor/src/cli.mjs plan --session demo --out out/promo.mp4
 *   node editor/src/cli.mjs models --slot everyday --budget 12
 *   node editor/src/cli.mjs doctor
 */

import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { EditorError, EDITOR_VERSION, PROJECT_SCHEMA, summariseProject } from "./schema.mjs";
import { TOOL_DEFS, callTool, defaultRuntime } from "./mcp.mjs";
import { buildRenderPlan, probeCapabilities, renderProject } from "./plan.mjs";
import { catalogSummary, routeModel } from "./catalog.mjs";
import { createEditorServer } from "./server.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgv(argv) {
  const [command = "help", ...rest] = argv;
  const options = {};
  const positional = [];
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[index + 1];
      if (next === undefined || next.startsWith("--")) options[key] = true;
      else {
        options[key] = next;
        index += 1;
      }
    } else positional.push(token);
  }
  return { command, options, positional };
}

function readJsonOption(options, key) {
  if (!options[key]) return {};
  try {
    return JSON.parse(String(options[key]));
  } catch (error) {
    throw new EditorError("invalid_argument", `--${key} must be valid JSON: ${error.message}`);
  }
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

const HELP = `
ai-video-editor ${EDITOR_VERSION} — inbuilt non-linear editor for HyperFrames + Remotion projects

  serve                       HTTP API + timeline UI (0.0.0.0:4317)
  mcp                         MCP server over stdio (for Claude, Codex, Cursor, any MCP client)
  new                         create a session   --session --ratio --fps --title --lufs
  call <tool>                 call any editor tool --session --json '{"...":...}' --revision N
  show                        print the timeline  --session
  plan                        print the FFmpeg render plan (no render) --session --out --crf
  render                      render the timeline (needs ffmpeg) --session --out --crf
  undo                        step back one operation --session
  models                      route a model to a slot --slot --budget --video --open
  catalog                     print the capability catalog
  tools                       list every tool with its JSON Schema
  doctor                      check Node, FFmpeg, encoders, state dir

Environment:
  AI_VIDEO_EDITOR_STATE           state directory (default: editor/.state)
  AI_VIDEO_EDITOR_PORT / _HOST    HTTP bind (default 4317 / 0.0.0.0)
  AI_VIDEO_EDITOR_ALLOW_RENDER=1  enable the render tool over MCP/HTTP
`;

async function main() {
  const { command, options, positional } = parseArgv(process.argv.slice(2));
  const session = String(options.session ?? "default");

  switch (command) {
    case "help":
    case "--help":
    case "-h":
      process.stdout.write(HELP);
      return;

    case "serve": {
      const server = createEditorServer();
      const port = Number(options.port ?? process.env.AI_VIDEO_EDITOR_PORT ?? 4317);
      const host = String(options.host ?? process.env.AI_VIDEO_EDITOR_HOST ?? "0.0.0.0");
      await new Promise((resolveListen) => server.listen(port, host, resolveListen));
      process.stderr.write(`ai-video-editor listening on http://${host}:${port}\n`);
      return;
    }

    case "mcp": {
      await import("./mcp.mjs");
      return;
    }

    case "new": {
      const result = await callTool("create_project", {
        session,
        title: options.title ?? "Untitled edit",
        ratio: options.ratio ?? "16:9",
        fps: options.fps ? Number(options.fps) : 30,
        lufsTarget: options.lufs ? Number(options.lufs) : undefined,
        licence: options.licence,
      });
      print(result);
      return;
    }

    case "call": {
      const tool = positional[0];
      if (!tool) throw new EditorError("invalid_argument", "call needs a tool name. Run `ai-video-editor tools`.");
      const args = { ...readJsonOption(options, "json"), session };
      if (options.revision !== undefined) args.revision = Number(options.revision);
      print(await callTool(tool, args));
      return;
    }

    case "show": {
      print(await callTool("inspect", { session }));
      return;
    }

    case "plan": {
      const stored = defaultRuntime.store.read(session);
      const project = stored.project;
      const plan = buildRenderPlan(project, {
        crf: options.crf ? Number(options.crf) : undefined,
        output: options.out ?? "out/edit.mp4",
      });
      print({
        session,
        revision: stored.revision,
        duration: plan.duration,
        inputs: plan.inputs,
        estimate: plan.estimate,
        motionPlates: plan.motionPlates,
        warnings: plan.warnings,
        command: plan.command,
      });
      if (options.graph) process.stdout.write(`\n${plan.graph}\n`);
      return;
    }

    case "render": {
      const project = defaultRuntime.store.read(session).project;
      const output = resolve(String(options.out ?? "out/edit.mp4"));
      mkdirSync(dirname(output), { recursive: true });
      const total = project.tracks
        .flatMap((track) => track.clips)
        .reduce((max, clip) => Math.max(max, clip.start + (clip.out - clip.in) / (clip.speed ?? 1)), 0);
      const result = await renderProject(
        project,
        { output, crf: options.crf ? Number(options.crf) : undefined, dryRun: Boolean(options.dryRun) },
        (progress) => {
          if (options.quiet || options.dryRun) return;
          process.stderr.write(`\rrender ${progress.time.toFixed(1)}s / ${total.toFixed(1)}s`);
        },
      );
      const bytes = existsSync(output) ? statSync(output).size : 0;
      print({ output: result.output, duration: result.duration, bytes, dryRun: Boolean(result.dryRun) });
      return;
    }

    case "undo": {
      print(await callTool("undo", { session, revision: options.revision ? Number(options.revision) : undefined }));
      return;
    }

    case "models": {
      const routed = routeModel({
        slot: String(options.slot ?? "reasoning"),
        maxOutputPrice: options.budget ? Number(options.budget) : Infinity,
        allowRestricted: Boolean(options.restricted),
        requireOpenWeights: Boolean(options.open),
        requireVideoInput: Boolean(options.video),
      });
      print(routed);
      return;
    }

    case "catalog": {
      print(catalogSummary());
      return;
    }

    case "tools": {
      print({ schema: PROJECT_SCHEMA, tools: TOOL_DEFS.map(({ name, description }) => ({ name, description })) });
      return;
    }

    case "doctor": {
      const capabilities = await probeCapabilities();
      print({
        editor: EDITOR_VERSION,
        schema: PROJECT_SCHEMA,
        node: process.version,
        stateDir: defaultRuntime.stateDir,
        sessions: defaultRuntime.store.list(),
        renderEnabled: defaultRuntime.allowRender,
        ffmpeg: capabilities,
        note: capabilities.ffmpeg
          ? "Rendering is available."
          : "FFmpeg is not on PATH. Authoring, planning and the API all work; rendering does not. Install FFmpeg 7+ or run ./bin/ai-video setup.",
      });
      return;
    }

    case "watch": {
      // Replay a session's revisions as they change, for a terminal review loop.
      const known = new Map();
      const tick = async () => {
        for (const id of defaultRuntime.store.list()) {
          const current = defaultRuntime.store.read(id).revision;
          if (known.get(id) !== current) {
            known.set(id, current);
            const summary = summariseProject(defaultRuntime.store.read(id).project);
            process.stdout.write(`${new Date().toISOString()} ${id} r${current} ${summary.duration}s ${summary.hash.slice(0, 12)}\n`);
          }
        }
      };
      await tick();
      const timer = setInterval(() => void tick(), 1000);
      createInterface({ input: process.stdin }).on("close", () => {
        clearInterval(timer);
        process.exit(0);
      });
      return;
    }

    default:
      process.stderr.write(`Unknown command "${command}".\n${HELP}`);
      process.exitCode = 2;
  }
}

void main().catch((error) => {
  if (error instanceof EditorError) {
    process.stderr.write(`${error.code}: ${error.message}\n${JSON.stringify(error.details, null, 2)}\n`);
    process.exitCode = error.status >= 500 ? 1 : 2;
    return;
  }
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exitCode = 1;
});

export { parseArgv };
