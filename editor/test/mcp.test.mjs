/**
 * MCP transport tests against the real stdio process: handshake, discovery,
 * tool calls, revision conflicts and the render guard.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TOOL_DEFS, callTool } from "../src/mcp.mjs";
import { memoryRuntime } from "./helpers.mjs";
import { rpc } from "./helpers.mjs";

function withState(run) {
  const dir = mkdtempSync(join(tmpdir(), "aive-mcp-"));
  return Promise.resolve(run(dir)).finally(() => rmSync(dir, { recursive: true, force: true }));
}

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
};

test("handshake negotiates a supported protocol and returns instructions", async () => {
  await withState(async (dir) => {
    const { replies, stderr } = await rpc([INIT, { jsonrpc: "2.0", method: "notifications/initialized" }], {
      env: { AI_VIDEO_EDITOR_STATE: dir },
    });
    const init = replies.find((reply) => reply.id === 1);
    assert.equal(init.result.protocolVersion, "2025-06-18");
    assert.equal(init.result.serverInfo.name, "ai-video-editor");
    assert.ok(init.result.instructions.includes("create_project"));
    assert.equal(init.result.capabilities.tools.listChanged, false);
    assert.ok(stderr.includes("ready"));
  });
});

test("an unknown protocol version falls back to the newest supported", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc([{ ...INIT, params: { ...INIT.params, protocolVersion: "1999-01-01" } }], {
      env: { AI_VIDEO_EDITOR_STATE: dir },
    });
    assert.equal(replies[0].result.protocolVersion, "2025-06-18");
  });
});

test("tools/list serves every tool with a JSON Schema input", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc([{ jsonrpc: "2.0", id: 2, method: "tools/list" }], { env: { AI_VIDEO_EDITOR_STATE: dir } });
    const { tools } = replies[0].result;
    assert.equal(tools.length, TOOL_DEFS.length);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, "object", tool.name);
      assert.ok(tool.description.length > 20, tool.name);
    }
    assert.ok(tools.some((tool) => tool.name === "get_render_plan"));
    assert.ok(tools.some((tool) => tool.name === "list_catalog"));
  });
});

test("a full authoring loop over stdio: create, clip, plan", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc(
      [
        INIT,
        {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: { name: "create_project", arguments: { session: "s1", title: "Loop", ratio: "4:5" } },
        },
        {
          jsonrpc: "2.0",
          id: 11,
          method: "tools/call",
          params: { name: "add_clip", arguments: { session: "s1", track: "V1", source: "/m/a.mp4", out: 5 } },
        },
        {
          jsonrpc: "2.0",
          id: 12,
          method: "tools/call",
          params: { name: "get_render_plan", arguments: { session: "s1", output: "out/loop.mp4" } },
        },
      ],
      { env: { AI_VIDEO_EDITOR_STATE: dir } },
    );
    const created = JSON.parse(replies.find((reply) => reply.id === 10).result.content[0].text);
    assert.equal(created.format.width, 1080);
    assert.equal(created.format.height, 1350);

    const clip = JSON.parse(replies.find((reply) => reply.id === 11).result.content[0].text);
    assert.equal(clip.revision, 2);

    const plan = JSON.parse(replies.find((reply) => reply.id === 12).result.content[0].text);
    assert.ok(plan.plan.command.startsWith("ffmpeg "));
    assert.equal(plan.plan.duration, 5);
  });
});

test("a stale revision is an isError result, not a silent overwrite", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc(
      [
        INIT,
        { jsonrpc: "2.0", id: 20, method: "tools/call", params: { name: "create_project", arguments: { session: "c" } } },
        {
          jsonrpc: "2.0",
          id: 21,
          method: "tools/call",
          params: { name: "add_marker", arguments: { session: "c", at: 1, label: "stale", revision: 0 } },
        },
      ],
      { env: { AI_VIDEO_EDITOR_STATE: dir } },
    );
    const failed = replies.find((reply) => reply.id === 21).result;
    assert.equal(failed.isError, true);
    const detail = JSON.parse(failed.content[0].text);
    assert.equal(detail.error, "conflict");
    assert.equal(detail.currentRevision, 1);
  });
});

test("render is refused unless the operator opts in", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc(
      [
        INIT,
        { jsonrpc: "2.0", id: 30, method: "tools/call", params: { name: "create_project", arguments: { session: "r" } } },
        { jsonrpc: "2.0", id: 31, method: "tools/call", params: { name: "render", arguments: { session: "r" } } },
      ],
      { env: { AI_VIDEO_EDITOR_STATE: dir } },
    );
    const refused = JSON.parse(replies.find((reply) => reply.id === 31).result.content[0].text);
    assert.equal(refused.error, "unsupported");
    assert.ok(refused.message.includes("AI_VIDEO_EDITOR_ALLOW_RENDER"));
  });
});

test("unknown methods and unknown tools are distinguishable errors", async () => {
  await withState(async (dir) => {
    const { replies } = await rpc(
      [
        { jsonrpc: "2.0", id: 40, method: "no/such/method" },
        { jsonrpc: "2.0", id: 41, method: "tools/call", params: { name: "explode", arguments: {} } },
      ],
      { env: { AI_VIDEO_EDITOR_STATE: dir } },
    );
    const method = replies.find((reply) => reply.id === 40);
    assert.equal(method.error.code, -32601);
    const tool = replies.find((reply) => reply.id === 41);
    assert.equal(tool.result.isError, true);
    assert.equal(JSON.parse(tool.result.content[0].text).error, "invalid_argument");
  });
});

test("list_catalog filters by kind and capabilities reports the runtime", async () => {
  const runtime = memoryRuntime();
  const motion = await callTool("list_catalog", { kind: "motion" }, runtime);
  assert.ok(motion.motionRecipes.length >= 15);
  assert.equal(motion.models, undefined);

  const caps = await callTool("capabilities", {}, runtime);
  assert.equal(caps.schema, "ai-video-editor/project@1");
  assert.equal(caps.renderEnabled, false);
  assert.ok(Array.isArray(caps.protocols));
});

test("list_sessions summarises what is on disk", async () => {
  const runtime = memoryRuntime();
  await callTool("create_project", { session: "a", title: "A" }, runtime);
  await callTool("add_clip", { session: "a", track: "V1", source: "/m/a.mp4", out: 3 }, runtime);
  await callTool("create_project", { session: "b" }, runtime);
  const listed = await callTool("list_sessions", {}, runtime);
  assert.deepEqual(listed.sessions.map((session) => session.id), ["a", "b"]);
  assert.equal(listed.sessions[0].duration, 3);
});

test("inspect is read-only: it does not bump the revision", async () => {
  const runtime = memoryRuntime();
  await callTool("create_project", { session: "ro" }, runtime);
  const first = await callTool("inspect", { session: "ro" }, runtime);
  const second = await callTool("inspect", { session: "ro" }, runtime);
  assert.equal(first.revision, second.revision);
});

test("a session id with traversal characters is rejected at the tool boundary", async () => {
  const runtime = memoryRuntime();
  await assert.rejects(
    () => callTool("create_project", { session: "../../etc/passwd" }, runtime),
    (error) => error.code === "invalid_argument",
  );
});
