/**
 * Test helpers: isolated state dirs, sample clips, and an in-process MCP client.
 * Nothing here touches the network or the repo's media; fixtures are generated.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryStore } from "../src/store.mjs";
import { callTool } from "../src/mcp.mjs";
import { createProject } from "../src/schema.mjs";

export function tempStateDir() {
  const dir = mkdtempSync(join(tmpdir(), "aive-state-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** A runtime wired to an in-memory store, for fast tool-level tests. */
export function memoryRuntime() {
  return { store: new MemoryStore(), allowRender: false, stateDir: ":memory:" };
}

export function call(name, args, runtime) {
  return callTool(name, args, runtime);
}

/** Deterministic project with a three-clip A-roll and a voice track. */
export function sampleProject(overrides = {}) {
  const project = createProject({ title: "Sample", ratio: "16:9", fps: 30, ...overrides });
  project.history.push({ index: 0, tool: "create_project", args: {}, hashBefore: null, hashAfter: null });
  project.tracks[0].clips.push(
    clip("c1", "/media/a.mp4", 0, 6, 0),
    clip("c2", "/media/b.mp4", 2, 8, 6),
    clip("c3", "/media/c.mp4", 0, 4, 10),
  );
  project.tracks[3].clips.push({ ...clip("a1", "/media/vo.wav", 0, 14, 0), kind: "audio", volume: 1 });
  return project;
}

export function clip(id, source, inPoint, outPoint, start, extra = {}) {
  return {
    id,
    source,
    kind: "video",
    in: inPoint,
    out: outPoint,
    start,
    speed: 1,
    volume: null,
    label: null,
    motion: null,
    transition: null,
    notes: null,
    ...extra,
  };
}

/** Run a JSON-RPC exchange against the real stdio process; returns parsed replies. */
export async function rpc(messages, { env = {} } = {}) {
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const child = spawn(process.execPath, [fileURLToPath(new URL("../src/mcp.mjs", import.meta.url))], {
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));
  for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
  child.stdin.end();
  await new Promise((resolveExit) => child.on("close", resolveExit));
  const replies = stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { replies, stderr };
}
