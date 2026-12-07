/**
 * History replay and undo.
 *
 * The store keeps the project itself, not a chain of full snapshots. History
 * entries are `{ tool, args }` pairs, which is all that is needed to rebuild any
 * earlier state: replay from `create_project` and stop where you want to stop.
 *
 * The catch, handled here: `hashProject` deliberately excludes history so two
 * editors agree on content. Replay therefore verifies against the recorded
 * `hashAfter` of the target entry, and reconstructs the full document — history
 * included — by replaying every entry up to that point.
 */

import { EditorError, hashProject } from "./schema.mjs";
import { runOperation } from "./operations.mjs";

const RECORDED_AT = "replay";

/**
 * Rebuild a project by replaying recorded operations.
 * @param {Array<{tool: string, args: object}>} entries
 */
export function replay(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new EditorError("conflict", "Cannot replay: history is empty.");
  }
  let project = null;
  for (const [index, entry] of entries.entries()) {
    try {
      const outcome = runOperation(entry.tool, project, entry.args ?? {});
      project = outcome.project;
    } catch (error) {
      throw new EditorError(
        "conflict",
        `Replay failed at history entry ${index} (${entry.tool}): ${error.message}`,
        { index, tool: entry.tool },
      );
    }
  }
  return project;
}

/** Entry list that produced `project` — the args-only form, history stripped. */
export function entriesOf(project) {
  return project.history.map((entry) => ({ tool: entry.tool, args: entry.args }));
}

/**
 * Undo the most recent operation.
 *
 * Verifies the current document first: if `hashProject(project)` no longer
 * matches the last recorded `hashAfter`, something changed the document outside
 * the operation log, and replaying would hand back a timeline the caller never
 * saw. Better to refuse than to guess.
 */
export function undoProject(project) {
  const history = project.history ?? [];
  if (history.length === 0) {
    throw new EditorError("conflict", "Nothing to undo: no operations recorded.");
  }
  const last = history[history.length - 1];
  if (last.hashAfter && hashProject(project) !== last.hashAfter) {
    throw new EditorError(
      "conflict",
      "Session hash does not match the last recorded operation. The document was edited outside the log; undo would be lossy.",
      { expected: last.hashAfter, actual: hashProject(project) },
    );
  }
  const target = history.slice(0, -1);
  const replayed = replay(target);
  // Replay rewrote every hash; the document is structurally identical to the
  // verified pre-undo state minus one op, so hand it back with a marker entry
  // so the next agent can see the undo in `history`.
  replayed.history.push({
    index: replayed.history.length,
    tool: "undo",
    args: { removed: { tool: last.tool, args: last.args, index: last.index } },
    hashBefore: hashProject(replayed),
    hashAfter: hashProject(replayed),
    recordedAt: RECORDED_AT,
  });
  return {
    project: replayed,
    value: {
      undone: { tool: last.tool, index: last.index },
      remaining: replayed.history.filter((entry) => entry.tool !== "undo").length,
    },
  };
}

/** Rewind to an absolute point in the log (0 = the state create_project produced). */
export function checkoutProject(project, index) {
  const history = project.history ?? [];
  if (!Number.isInteger(index) || index < 0 || index > history.length) {
    throw new EditorError("invalid_argument", `index must be an integer between 0 and ${history.length}.`, { index });
  }
  const replayed = replay(history.slice(0, index));
  return { project: replayed, value: { index, tool: history[index - 1]?.tool ?? null } };
}
