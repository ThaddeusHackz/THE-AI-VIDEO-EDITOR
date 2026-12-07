/**
 * HTTP surface tests: routing, tool calls, plan, conflicts, SSE and the static
 * UI. The server is started on port 0 so tests never collide.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEditorServer } from "../src/server.mjs";

async function withServer(run, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "aive-http-"));
  const server = createEditorServer({ stateDir: dir, ...options });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await run(base, dir);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    rmSync(dir, { recursive: true, force: true });
  }
}

async function call(base, session, tool, body = {}) {
  const response = await fetch(`${base}/sessions/${session}/tools/${tool}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test("health reports schema and capability probe", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.schema, "ai-video-editor/project@1");
    assert.equal(typeof body.capabilities.ffmpeg, "boolean");
  });
});

test("the timeline UI is served from disk with the right mime types", async () => {
  await withServer(async (base) => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(await page.text(), /AI Video Editor/);

    const js = await fetch(`${base}/app.js`);
    assert.match(js.headers.get("content-type"), /javascript/);

    const css = await fetch(`${base}/styles.css`);
    assert.match(css.headers.get("content-type"), /text\/css/);
  });
});

test("path traversal outside the UI directory is refused", async () => {
  await withServer(async (base) => {
    for (const path of ["/../src/mcp.mjs", "/..%2fsrc%2fplan.mjs", "/nope.html"]) {
      const response = await fetch(`${base}${path}`);
      assert.ok([403, 404].includes(response.status), `${path} -> ${response.status}`);
    }
  });
});

test("a session is created, edited and read back over HTTP", async () => {
  await withServer(async (base) => {
    const created = await call(base, "web", "create_project", { title: "Web", ratio: "9:16" });
    assert.equal(created.status, 200);
    assert.equal(created.body.format.height, 1920);

    const clip = await call(base, "web", "add_clip", { track: "V1", source: "/m/a.mp4", out: 4, revision: 1 });
    assert.equal(clip.status, 200);
    assert.equal(clip.body.revision, 2);

    const read = await fetch(`${base}/sessions/web`);
    const session = await read.json();
    assert.equal(session.project.tracks[0].clips.length, 1);

    const list = await (await fetch(`${base}/sessions`)).json();
    assert.deepEqual(list.sessions.map((entry) => entry.id), ["web"]);
  });
});

test("a revision conflict maps to HTTP 409 with both revisions", async () => {
  await withServer(async (base) => {
    await call(base, "c", "create_project", {});
    const conflict = await call(base, "c", "add_marker", { at: 1, label: "old", revision: 0 });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.error, "conflict");
    assert.equal(conflict.body.currentRevision, 1);
  });
});

test("unknown sessions are 404 and malformed bodies are 400", async () => {
  await withServer(async (base) => {
    const missing = await call(base, "ghost", "inspect");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error, "not_found");

    // The body is validated before the session is looked up, so a broken
    // request is reported as the client error it is.
    const bad = await fetch(`${base}/sessions/x/tools/add_clip`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, "invalid_argument");
  });
});

test("invalid arguments are 400, not 500", async () => {
  await withServer(async (base) => {
    await call(base, "v", "create_project", {});
    const bad = await call(base, "v", "add_clip", { track: "V1", source: "/m/a.mp4", in: 5, out: 1 });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error, "invalid_argument");
  });
});

test("the plan endpoint returns argv without rendering", async () => {
  await withServer(async (base) => {
    await call(base, "p", "create_project", {});
    await call(base, "p", "add_clip", { track: "V1", source: "/m/a.mp4", out: 3 });
    const response = await fetch(`${base}/sessions/p/plan`);
    const { plan } = await response.json();
    assert.ok(Array.isArray(plan.args));
    assert.equal(plan.duration, 3);
  });
});

test("undo over HTTP steps back one revision", async () => {
  await withServer(async (base) => {
    await call(base, "u", "create_project", {});
    await call(base, "u", "add_clip", { track: "V1", source: "/m/a.mp4", out: 3 });
    const undone = await fetch(`${base}/sessions/u/undo`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(undone.status, 200);
    const body = await undone.json();
    assert.equal(body.undone.tool, "add_clip");
    const session = await (await fetch(`${base}/sessions/u`)).json();
    assert.equal(session.project.tracks[0].clips.length, 0);
  });
});

test("SSE publishes a revision event after a write", async () => {
  await withServer(async (base) => {
    await call(base, "e", "create_project", {});
    const controller = new AbortController();
    const response = await fetch(`${base}/sessions/e/events`, { signal: controller.signal });
    assert.match(response.headers.get("content-type"), /event-stream/);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const readUntil = async (marker) => {
      while (!buffer.includes(marker)) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer;
    };
    await readUntil("event: open");
    await call(base, "e", "add_marker", { at: 2, label: "beat" });
    const text = await readUntil("event: revision");
    assert.ok(text.includes('"revision":2'));
    controller.abort();
  });
});

test("openapi describes every tool as a callable route", async () => {
  await withServer(async (base) => {
    const doc = await (await fetch(`${base}/openapi.json`)).json();
    assert.equal(doc.openapi, "3.1.0");
    const tools = await (await fetch(`${base}/tools`)).json();
    const enumIds = doc.paths["/sessions/{id}/tools/{tool}"].post.parameters[1].schema.enum;
    assert.equal(enumIds.length, tools.tools.length);
  });
});

test("CORS preflight is answered for browser-based agents", async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/sessions`, { method: "OPTIONS" });
    assert.equal(response.status, 204);
    assert.ok(response.headers.get("access-control-allow-origin"));
  });
});

test("the catalog endpoint serves the model snapshot", async () => {
  await withServer(async (base) => {
    const catalog = await (await fetch(`${base}/catalog`)).json();
    assert.equal(catalog.snapshot, "2026-12-07");
    assert.ok(catalog.models.length >= 20);
  });
});
