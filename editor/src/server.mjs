#!/usr/bin/env node
/**
 * HTTP/SSE surface for the inbuilt editor, for agents that cannot speak MCP
 * stdio (browser-hosted agents, workflow runners, curl in a review loop).
 *
 * Endpoints
 *   GET  /health                     liveness + FFmpeg capability probe
 *   GET  /openapi.json               machine-readable API description
 *   GET  /sessions                   list sessions
 *   GET  /sessions/:id               read a session (project, revision, hash)
 *   POST /sessions/:id/tools/:tool   call one tool; body is the tool arguments
 *   GET  /sessions/:id/plan          FFmpeg render plan (read-only)
 *   POST /sessions/:id/undo          step back one operation
 *   GET  /sessions/:id/events        Server-Sent Events: revision changes
 *   GET  /                           the timeline UI (editor/ui)
 *
 * Every response is JSON; errors carry `{ error, message, ...details }` and a
 * matching HTTP status, so a client can branch on the code instead of a string.
 */

import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { EditorError, PROJECT_SCHEMA, summariseProject } from "./schema.mjs";
import { OPERATIONS } from "./operations.mjs";
import { FileStore, assertSessionId } from "./store.mjs";
import { buildRenderPlan, probeCapabilities } from "./plan.mjs";
import { captionBlocks, captionStyleFor } from "./captions.mjs";
import { TOOL_DEFS, callTool, toSrt, toVtt } from "./mcp.mjs";
import { undoProject } from "./history.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIR = resolve(HERE, "..", "ui");
const CATALOG = join(HERE, "..", "catalog", "models.json");
const MAX_BODY = 1_000_000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/**
 * @param {{port?: number, host?: string, stateDir?: string, corsOrigin?: string, allowRender?: boolean}} [options]
 */
export function createEditorServer(options = {}) {
  const stateDir = options.stateDir ?? process.env.AI_VIDEO_EDITOR_STATE ?? join(HERE, "..", ".state");
  const store = new FileStore({ dir: stateDir });
  const runtime = { store, allowRender: options.allowRender ?? process.env.AI_VIDEO_EDITOR_ALLOW_RENDER === "1", stateDir };
  const corsOrigin = options.corsOrigin ?? process.env.AI_VIDEO_EDITOR_CORS ?? "*";
  const subscribers = new Map(); // session id -> Set<res>
  let capabilities = null;

  function json(res, status, body) {
    const payload = JSON.stringify(body, null, 2);
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": corsOrigin,
      "access-control-allow-headers": "content-type, x-request-id",
      "access-control-allow-methods": "GET, POST, OPTIONS",
    });
    res.end(payload);
  }

  function publish(id, revision) {
    const listeners = subscribers.get(id);
    if (!listeners) return;
    const frame = `event: revision\ndata: ${JSON.stringify({ session: id, revision })}\n\n`;
    for (const listener of listeners) listener.write(frame);
  }

  function serveStatic(res, pathname) {
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const target = resolve(UI_DIR, relative);
    // Path traversal guard: the resolved file must stay inside the UI dir.
    if (target !== UI_DIR && !target.startsWith(UI_DIR + sep)) {
      json(res, 403, { error: "forbidden", message: "Path escapes the UI directory." });
      return;
    }
    if (!existsSync(target) || !statSync(target).isFile()) {
      json(res, 404, { error: "not_found", message: `No such file: ${relative}` });
      return;
    }
    const body = readFileSync(target);
    res.writeHead(200, {
      "content-type": MIME[extname(target)] ?? "application/octet-stream",
      "content-length": body.length,
      "cache-control": "no-store",
    });
    res.end(body);
  }

  async function readBody(req) {
    return new Promise((resolveBody, rejectBody) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          rejectBody(new EditorError("invalid_argument", `Request body exceeds ${MAX_BODY} bytes.`));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8").trim();
        if (!text) return resolveBody({});
        try {
          resolveBody(JSON.parse(text));
        } catch {
          rejectBody(new EditorError("invalid_argument", "Request body must be JSON."));
        }
      });
      req.on("error", rejectBody);
    });
  }

  const routes = [
    {
      method: "GET",
      pattern: /^\/health$/,
      handler: async (_req, res) => {
        if (!capabilities) capabilities = await probeCapabilities();
        json(res, 200, { ok: true, schema: PROJECT_SCHEMA, capabilities, sessions: store.list().length });
      },
    },
    {
      method: "GET",
      pattern: /^\/openapi\.json$/,
      handler: async (_req, res) => json(res, 200, openapi()),
    },
    {
      method: "GET",
      pattern: /^\/tools$/,
      handler: async (_req, res) => json(res, 200, { tools: TOOL_DEFS }),
    },
    {
      method: "GET",
      pattern: /^\/catalog$/,
      handler: async (_req, res) => json(res, 200, JSON.parse(readFileSync(CATALOG, "utf8"))),
    },
    {
      method: "GET",
      pattern: /^\/sessions$/,
      handler: async (_req, res) =>
        json(res, 200, {
          sessions: store.list().map((id) => {
            const session = store.read(id);
            const summary = summariseProject(session.project);
            return { id, revision: session.revision, updatedAt: session.updatedAt, duration: summary.duration, hash: summary.hash };
          }),
        }),
    },
    {
      method: "GET",
      pattern: /^\/sessions\/([^/]+)$/,
      handler: async (_req, res, [id]) => json(res, 200, store.read(assertSessionId(decodeURIComponent(id)))),
    },
    {
      method: "POST",
      pattern: /^\/sessions\/([^/]+)\/tools\/([^/]+)$/,
      handler: async (req, res, [rawId, tool]) => {
        const id = assertSessionId(decodeURIComponent(rawId));
        const body = await readBody(req);
        const result = await callTool(tool, { ...body, session: id }, runtime);
        publish(id, result?.revision ?? null);
        json(res, 200, result);
      },
    },
    {
      method: "GET",
      pattern: /^\/sessions\/([^/]+)\/captions\.(srt|vtt)$/,
      handler: async (_req, res, [rawId, format]) => {
        const id = assertSessionId(decodeURIComponent(rawId));
        const project = store.read(id).project;
        const blocks = captionBlocks(project.captions ?? {}, captionStyleFor(project.captions ?? {}));
        const body = format === "vtt" ? toVtt(blocks) : toSrt(blocks);
        res.writeHead(200, {
          "content-type": format === "vtt" ? "text/vtt; charset=utf-8" : "application/x-subrip; charset=utf-8",
          "cache-control": "no-store",
          "access-control-allow-origin": corsOrigin,
        });
        res.end(body);
      },
    },
    {
      method: "GET",
      pattern: /^\/sessions\/([^/]+)\/plan$/,
      handler: async (req, res, [rawId]) => {
        const id = assertSessionId(decodeURIComponent(rawId));
        const url = new URL(req.url, "http://localhost");
        const plates = url.searchParams.get("plates");
        const plan = buildRenderPlan(store.read(id).project, {
          plates: plates ? JSON.parse(plates) : undefined,
          crf: url.searchParams.has("crf") ? Number(url.searchParams.get("crf")) : undefined,
        });
        json(res, 200, { session: id, plan });
      },
    },
    {
      method: "POST",
      pattern: /^\/sessions\/([^/]+)\/undo$/,
      handler: async (req, res, [rawId]) => {
        const id = assertSessionId(decodeURIComponent(rawId));
        const body = await readBody(req);
        const result = await callTool("undo", { ...body, session: id }, runtime);
        publish(id, result?.revision ?? null);
        json(res, 200, result);
      },
    },
    {
      method: "GET",
      pattern: /^\/sessions\/([^/]+)\/events$/,
      handler: async (req, res, [rawId]) => {
        const id = assertSessionId(decodeURIComponent(rawId));
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store",
          connection: "keep-alive",
          "access-control-allow-origin": corsOrigin,
        });
        res.write(`event: open\ndata: ${JSON.stringify({ session: id })}\n\n`);
        if (!subscribers.has(id)) subscribers.set(id, new Set());
        subscribers.get(id).add(res);
        const heartbeat = setInterval(() => res.write(": ping\n\n"), 15000);
        req.on("close", () => {
          clearInterval(heartbeat);
          subscribers.get(id)?.delete(res);
        });
      },
    },
  ];

  const server = createServer(async (req, res) => {
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "access-control-allow-origin": corsOrigin,
          "access-control-allow-headers": "content-type, x-request-id",
          "access-control-allow-methods": "GET, POST, OPTIONS",
        });
        res.end();
        return;
      }
      const url = new URL(req.url, "http://localhost");
      for (const route of routes) {
        if (route.method !== req.method) continue;
        const match = route.pattern.exec(url.pathname);
        if (!match) continue;
        await route.handler(req, res, match.slice(1));
        return;
      }
      if (req.method === "GET" && !url.pathname.startsWith("/sessions")) {
        serveStatic(res, url.pathname);
        return;
      }
      json(res, 404, { error: "not_found", message: `No route for ${req.method} ${url.pathname}` });
    } catch (error) {
      if (error instanceof EditorError) {
        json(res, error.status, { error: error.code, message: error.message, ...error.details });
      } else {
        process.stderr.write(`[editor-http] ${error?.stack ?? error}\n`);
        json(res, 500, { error: "internal", message: String(error?.message ?? error) });
      }
    }
  });

  server.on("close", () => {
    for (const listeners of subscribers.values()) for (const listener of listeners) listener.end();
    subscribers.clear();
  });

  return server;
}

function openapi() {
  return {
    openapi: "3.1.0",
    info: {
      title: "AI Video Editor",
      version: "1.0.0",
      description: "Inbuilt non-linear editor. Same tool surface as the MCP server.",
    },
    paths: {
      "/health": { get: { summary: "Liveness and FFmpeg capability probe" } },
      "/sessions": { get: { summary: "List sessions" } },
      "/sessions/{id}": { get: { summary: "Read a session" } },
      "/sessions/{id}/tools/{tool}": {
        post: {
          summary: "Call one editor tool",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "tool", in: "path", required: true, schema: { type: "string", enum: TOOL_DEFS.map((def) => def.name) } },
          ],
          requestBody: { content: { "application/json": { schema: { type: "object" } } } },
        },
      },
      "/sessions/{id}/plan": { get: { summary: "FFmpeg render plan without rendering" } },
      "/sessions/{id}/undo": { post: { summary: "Undo the last operation" } },
      "/sessions/{id}/events": { get: { summary: "Server-Sent Events stream of revision changes" } },
      "/catalog": { get: { summary: "Model, motion, studio and tool catalog" } },
      "/sessions/{id}/captions.srt": { get: { summary: "SubRip captions for the timeline" } },
      "/sessions/{id}/captions.vtt": { get: { summary: "WebVTT captions for the timeline preview" } },
      "/tools": { get: { summary: "Tool definitions with JSON Schema inputs" } },
    },
    "x-operations": Object.keys(OPERATIONS),
  };
}

async function main() {
  const port = Number(process.env.AI_VIDEO_EDITOR_PORT ?? process.argv[2] ?? 4317);
  const host = process.env.AI_VIDEO_EDITOR_HOST ?? "0.0.0.0";
  if (process.env.AI_VIDEO_EDITOR_ALLOW_RENDER === "1") {
    process.stderr.write("[editor-http] render via MCP tool enabled\n");
  }
  const server = createEditorServer();
  server.listen(port, host, () => {
    process.stderr.write(`[editor-http] listening on http://${host}:${port} (state: ${process.env.AI_VIDEO_EDITOR_STATE ?? "editor/.state"})\n`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (import.meta.url === `file://${process.argv[1]}`) void main();

export { openapi };
