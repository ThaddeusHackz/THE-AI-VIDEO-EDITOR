/**
 * Session storage for the editor.
 *
 * Two implementations behind one interface:
 *   - `MemoryStore`  — the default for tests and ephemeral agent runs.
 *   - `FileStore`    — one JSON document per session under a state directory.
 *
 * A session is `{ project, revision, updatedAt }`. Writes are copy-on-write and
 * guarded by an `expectedRevision` check so two agents editing at once cannot
 * silently clobber each other: the loser gets a 409 with the winning revision.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { EditorError, canonicalJson, createProject, hashProject, validateProject } from "./schema.mjs";

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

export function assertSessionId(id) {
  if (typeof id !== "string" || !SAFE_ID.test(id) || id.startsWith(".")) {
    throw new EditorError("invalid_argument", "Session id must be 1-64 characters of A-Z a-z 0-9 . _ -", { id });
  }
  return id;
}

function nowIso(clock) {
  return new Date(clock()).toISOString();
}

class BaseStore {
  constructor({ clock = () => Date.now() } = {}) {
    this.clock = clock;
  }

  /**
   * Read a session. Read-only tools never bump the revision.
   * @returns {{project: object, revision: number, updatedAt: string}}
   */
  read(id) {
    const session = this.load(assertSessionId(id));
    if (!session) throw new EditorError("not_found", `Session "${id}" does not exist.`);
    return session;
  }

  /**
   * Apply a mutation under revision control.
   * @param {string} id
   * @param {number|undefined} expectedRevision
   * @param {(project: object) => {project: object, value: unknown}} mutate
   */
  write(id, expectedRevision, mutate) {
    assertSessionId(id);
    const current = this.load(id);
    const next = this.commit(id, current, expectedRevision, mutate);
    return next;
  }
}

export class MemoryStore extends BaseStore {
  constructor(options = {}) {
    super(options);
    this.sessions = new Map();
  }

  load(id) {
    const session = this.sessions.get(id);
    return session ? structuredClone(session) : null;
  }

  save(id, session) {
    this.sessions.set(id, structuredClone(session));
  }

  commit(id, current, expectedRevision, mutate) {
    const base = current ?? this.newSession();
    if (current && expectedRevision !== undefined && expectedRevision !== current.revision) {
      throw new EditorError("conflict", `Session "${id}" is at revision ${current.revision}, not ${expectedRevision}.`, {
        currentRevision: current.revision,
        expectedRevision,
      });
    }
    const { project, value } = mutate(base.project);
    const session = {
      project: structuredClone(project),
      revision: (current?.revision ?? 0) + 1,
      updatedAt: nowIso(this.clock),
    };
    this.save(id, session);
    return { ...session, value, created: !current };
  }

  list() {
    return [...this.sessions.keys()].sort();
  }

  remove(id) {
    return this.sessions.delete(assertSessionId(id));
  }

  newSession() {
    return { project: createProject(), revision: 0, updatedAt: nowIso(this.clock) };
  }
}

export class FileStore extends BaseStore {
  constructor({ dir, ...options }) {
    super(options);
    this.dir = dir;
    mkdirSync(this.dir, { recursive: true });
  }

  pathFor(id) {
    return join(this.dir, `${assertSessionId(id)}.json`);
  }

  load(id) {
    const path = this.pathFor(id);
    if (!existsSync(path)) return null;
    const raw = readFileSync(path, "utf8");
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new EditorError("conflict", `Session file ${path} is not valid JSON.`, { cause: String(error) });
    }
    const check = validateProject(parsed.project);
    if (!check.ok) {
      throw new EditorError("validation_failed", `Session "${id}" on disk is corrupt.`, { errors: check.errors });
    }
    return parsed;
  }

  save(id, session) {
    const path = this.pathFor(id);
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, `${JSON.stringify(session, null, 2)}\n`, "utf8");
    renameSync(temp, path); // atomic replace: a crash never leaves half a file
  }

  commit(id, current, expectedRevision, mutate) {
    const base = current ?? this.newSession();
    if (current && expectedRevision !== undefined && expectedRevision !== current.revision) {
      throw new EditorError("conflict", `Session "${id}" is at revision ${current.revision}, not ${expectedRevision}.`, {
        currentRevision: current.revision,
        expectedRevision,
      });
    }
    const { project, value } = mutate(base.project);
    const session = {
      project: structuredClone(project),
      revision: (current?.revision ?? 0) + 1,
      updatedAt: nowIso(this.clock),
    };
    this.save(id, session);
    return { ...session, value, created: !current };
  }

  list() {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length))
      .sort();
  }

  remove(id) {
    const path = this.pathFor(id);
    if (!existsSync(path)) return false;
    unlinkSync(path);
    return true;
  }

  newSession() {
    return { project: createProject(), revision: 0, updatedAt: nowIso(this.clock) };
  }
}

/** A compact, agent-readable view of a stored session. */
export function sessionEnvelope(id, session) {
  return {
    session: id,
    revision: session.revision,
    updatedAt: session.updatedAt,
    hash: hashProject(session.project),
    contentHash: hashProject(session.project).slice(0, 16),
    project: session.project,
    canonicalBytes: canonicalJson(session.project).length,
  };
}
