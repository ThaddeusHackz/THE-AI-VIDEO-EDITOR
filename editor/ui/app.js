/**
 * Timeline UI. Plain ES modules, no build step: the same HTTP surface an agent
 * uses is the one that paints this page, so what you see can never drift from
 * what an agent reads.
 */

const $ = (selector) => document.querySelector(selector);

const state = {
  session: null,
  session_data: null, // { project, revision, updatedAt }
  selectedClipId: null,
  playing: false,
  playhead: 0,
  lastFrame: 0,
  poller: null,
};

const LANE_PAD = 76; // must match .lane-head width in CSS
const KIND_ORDER = ["video", "overlay", "caption", "audio"];

function api(path, options = {}) {
  return fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  }).then(async (response) => {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message ?? `HTTP ${response.status}`);
    return body;
  });
}

function fmt(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
}

function duration(project) {
  let max = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      const speed = clip.speed > 0 ? clip.speed : 1;
      max = Math.max(max, clip.start + (clip.out - clip.in) / speed);
    }
  }
  return max;
}

function lanesFor(project) {
  const tracks = [...project.tracks];
  const captions = project.captions?.cues ?? [];
  if (captions.length > 0) {
    tracks.push({ id: "C1", kind: "caption", name: "Captions", clips: captions });
  }
  return tracks.filter((track) => track.kind !== "caption" || track.id.startsWith("C") || track.clips.length > 0);
}

/* ------------------------------- rendering ------------------------------- */

function renderRuler(total, width) {
  const ruler = $("#ruler");
  ruler.textContent = "";
  const targetTicks = Math.min(14, Math.max(3, Math.round(width / 90)));
  const step = niceStep(total / targetTicks);
  for (let t = 0; t <= total + 1e-6; t += step) {
    const tick = document.createElement("div");
    tick.className = "tick";
    tick.style.left = `${(t / total) * 100}%`;
    tick.textContent = `${t}s`;
    ruler.append(tick);
  }
}

function niceStep(raw) {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  return steps.find((step) => step >= raw) ?? 600;
}

function renderTimeline() {
  const project = state.session_data?.project;
  const lanes = $("#lanes");
  lanes.textContent = "";
  if (!project) return;

  const total = Math.max(duration(project), 1);
  const width = $("#timeline").clientWidth - LANE_PAD;
  renderRuler(total, width);

  const tracks = lanesFor(project).sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.id.localeCompare(b.id),
  );

  for (const track of tracks) {
    const lane = document.createElement("div");
    lane.className = "lane";

    const head = document.createElement("div");
    head.className = "lane-head";
    head.innerHTML = "";
    const id = document.createElement("b");
    id.textContent = track.id;
    const name = document.createElement("span");
    name.textContent = track.name ?? track.kind;
    head.append(id, name);

    const strip = document.createElement("div");
    strip.className = "lane-track";

    for (const item of track.clips) {
      strip.append(track.kind === "caption" ? captionChip(item, total) : clipChip(item, total, track.kind));
    }

    lane.append(head, strip);
    lanes.append(lane);
  }

  $("#duration").textContent = `${total.toFixed(2)}s`;
  const scrub = $("#scrub");
  scrub.max = String(total);
  setPlayhead(Math.min(state.playhead, total));
}

function clipChip(clip, total, kind) {
  const el = document.createElement("button");
  el.type = "button";
  const speed = clip.speed > 0 ? clip.speed : 1;
  const span = (clip.out - clip.in) / speed;
  el.className = `clip kind-${clip.kind ?? kind}${clip.id === state.selectedClipId ? " selected" : ""}`;
  el.style.left = `${(clip.start / total) * 100}%`;
  el.style.width = `${Math.max(0.4, (span / total) * 100)}%`;
  el.dataset.clipId = clip.id;

  const title = document.createElement("div");
  title.className = "clip-title";
  title.textContent = clip.label ?? basename(clip.source);

  const meta = document.createElement("div");
  meta.className = "clip-meta";
  const bits = [`${fmt(clip.start)}→${fmt(clip.start + span)}`];
  if (speed !== 1) bits.push(`${speed}x`);
  if (clip.transition) bits.push(clip.transition.type);
  meta.textContent = bits.join(" · ");

  el.append(title, meta);

  if (clip.transition) {
    const seam = document.createElement("span");
    seam.className = "seam";
    seam.style.setProperty("--seam", `${Math.min(60, clip.transition.duration * 40)}px`);
    el.append(seam);
  }

  el.addEventListener("click", () => selectClip(clip.id));
  return el;
}

function captionChip(cue, total) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "clip kind-caption";
  el.style.left = `${(cue.start / total) * 100}%`;
  el.style.width = `${Math.max(0.5, ((cue.end - cue.start) / total) * 100)}%`;
  const title = document.createElement("div");
  title.className = "clip-title";
  title.textContent = cue.text;
  el.append(title);
  el.addEventListener("click", () => showCaption(cue));
  return el;
}

function basename(path) {
  const clean = String(path).replace(/\/+$/, "");
  return clean.split("/").pop() || clean;
}

/* ------------------------------- interaction ------------------------------ */

function selectClip(clipId) {
  state.selectedClipId = clipId;
  renderTimeline();
  const project = state.session_data?.project;
  const found = project && findClip(project, clipId);
  if (found) showClip(found.track, found.clip);
}

function findClip(project, clipId) {
  for (const track of project.tracks) {
    const clip = track.clips.find((candidate) => candidate.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

function showClip(track, clip) {
  const panel = $("#panel-clip");
  panel.textContent = "";
  const speed = clip.speed > 0 ? clip.speed : 1;
  const rows = [
    ["id", clip.id],
    ["track", `${track.id} · ${track.kind}`],
    ["source", clip.source],
    ["source in/out", `${clip.in}s → ${clip.out}s`],
    ["timeline", `${fmt(clip.start)} → ${fmt(clip.start + (clip.out - clip.in) / speed)}`],
    ["duration", `${((clip.out - clip.in) / speed).toFixed(3)}s`],
    ["speed", `${speed}x${clip.speedRamp ? ` (${clip.speedRamp.from}→${clip.speedRamp.to}, ${clip.speedRamp.curve})` : ""}`],
    ["transition", clip.transition ? `${clip.transition.type} · ${clip.transition.duration}s · ${clip.transition.direction}` : "—"],
  ];
  if (clip.volume !== null && clip.volume !== undefined) rows.push(["volume", `${clip.volume}`]);
  if (clip.motion) rows.push(["motion", `${clip.motion.recipe} (${clip.motion.doctrine}) seed=${clip.motion.seed ?? "auto"}`]);

  const dl = document.createElement("dl");
  dl.className = "kv";
  for (const [key, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = key;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  panel.append(dl);

  if (clip.motion) {
    const note = document.createElement("p");
    note.className = "empty";
    note.textContent =
      "Motion clips need a plate file. Render the recipe with the HyperFrames or Remotion engine, then pass it as --plate recipe=path in the render plan.";
    panel.append(note);
  }
}

function showCaption(cue) {
  const panel = $("#panel-clip");
  panel.textContent = "";
  const dl = document.createElement("dl");
  dl.className = "kv";
  for (const [key, value] of [
    ["id", cue.id],
    ["timing", `${fmt(cue.start)} → ${fmt(cue.end)}`],
    ["text", cue.text],
    ["emphasis", (cue.emph ?? []).join(", ") || "—"],
  ]) {
    const dt = document.createElement("dt");
    dt.textContent = key;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  panel.append(dl);
}

function renderProjectPanel() {
  const panel = $("#panel-project");
  panel.textContent = "";
  const session = state.session_data;
  if (!session) return;
  const project = session.project;

  const dl = document.createElement("dl");
  dl.className = "kv";
  const rows = [
    ["title", project.meta?.title ?? project.name],
    ["id", project.id],
    ["format", `${project.format.width}×${project.format.height} @ ${project.format.fps}fps`],
    ["loudness", `${project.format.lufsTarget} LUFS / ${project.format.truePeak} dBTP`],
    ["duration", `${duration(project).toFixed(2)}s`],
    ["revision", `r${session.revision}`],
    ["grade", project.grade?.preset ?? `${project.grade?.contrast}c / ${project.grade?.saturation}s`],
    ["captions", `${project.captions?.style} · ${(project.captions?.cues ?? []).length} cues`],
    ["operations", `${project.history.length}`],
  ];
  for (const [key, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = key;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  panel.append(dl);

  const models = Object.entries(project.models ?? {});
  if (models.length > 0) {
    const heading = document.createElement("p");
    heading.className = "empty";
    heading.textContent = "Recorded model stack";
    panel.append(heading);
    const table = document.createElement("table");
    table.className = "models";
    table.innerHTML = "<thead><tr><th>slot</th><th>model</th><th>role</th></tr></thead>";
    const body = document.createElement("tbody");
    for (const [slot, value] of models) {
      const row = document.createElement("tr");
      row.innerHTML = `<td>${slot}</td><td>${value.model}</td><td>${value.role ?? "—"}</td>`;
      body.append(row);
    }
    table.append(body);
    panel.append(table);
  }

  const markers = project.markers ?? [];
  if (markers.length > 0) {
    const heading = document.createElement("p");
    heading.className = "empty";
    heading.textContent = "Markers";
    panel.append(heading);
    const list = document.createElement("dl");
    list.className = "kv";
    for (const marker of markers) {
      const dt = document.createElement("dt");
      dt.textContent = marker.kind;
      const dd = document.createElement("dd");
      dd.textContent = `${fmt(marker.at)} · ${marker.label}`;
      list.append(dt, dd);
    }
    panel.append(list);
  }

  const notes = project.meta?.notes ?? [];
  if (notes.length > 0) {
    const heading = document.createElement("p");
    heading.className = "empty";
    heading.textContent = "Notes";
    panel.append(heading);
    for (const entry of notes) {
      const note = document.createElement("p");
      note.className = "small";
      note.textContent = `${entry.author}: ${entry.note}`;
      panel.append(note);
    }
  }
}

async function renderCatalog() {
  const panel = $("#panel-catalog");
  const catalog = await api("/catalog");
  panel.textContent = "";

  const intro = document.createElement("p");
  intro.className = "empty";
  intro.textContent = `Snapshot ${catalog.snapshot}. Prices per 1M tokens. Evidence tier A = vendor API doc.`;
  panel.append(intro);

  const table = document.createElement("table");
  table.className = "models";
  table.innerHTML = "<thead><tr><th>model</th><th>ctx</th><th>out $</th><th>tier</th></tr></thead>";
  const body = document.createElement("tbody");
  for (const model of catalog.models) {
    const row = document.createElement("tr");
    const context = model.context ? `${Math.round(model.context / 1000)}k` : "—";
    const price = model.price?.output ?? "—";
    const badge = model.restricted ? "restricted" : (model.evidence ?? "");
    row.innerHTML = `<td>${model.name}${model.freeTier ? ' <span class="badge">free</span>' : ""}</td><td>${context}</td><td>${price}</td><td><span class="badge ${model.restricted ? "restricted" : ""}">${badge}</span></td>`;
    body.append(row);
  }
  table.append(body);
  panel.append(table);

  const recipes = document.createElement("p");
  recipes.className = "empty";
  recipes.textContent = `${catalog.motionRecipes.length} motion recipes · ${catalog.studios.length} studio presets · ${catalog.tools.length} tools`;
  panel.append(recipes);
}

/* ------------------------------- playhead -------------------------------- */

function setPlayhead(seconds) {
  const project = state.session_data?.project;
  if (!project) return;
  const total = Math.max(duration(project), 1);
  state.playhead = Math.min(seconds, total);
  const width = $("#timeline").clientWidth - LANE_PAD;
  $("#playhead").style.transform = `translateX(${(state.playhead / total) * width}px)`;
  $("#clock").textContent = fmt(state.playhead);
  $("#scrub").value = String(state.playhead);
}

function tick(now) {
  if (!state.playing) return;
  const dt = (now - (state.lastFrame || now)) / 1000;
  state.lastFrame = now;
  const project = state.session_data?.project;
  const total = project ? Math.max(duration(project), 0.5) : 0.5;
  const next = state.playhead + dt;
  if (next >= total) {
    setPlayhead(total);
    togglePlay(false);
    return;
  }
  setPlayhead(next);
  requestAnimationFrame(tick);
}

function togglePlay(force) {
  state.playing = force ?? !state.playing;
  $("#play").textContent = state.playing ? "Pause" : "Play";
  if (state.playing) {
    state.lastFrame = performance.now();
    requestAnimationFrame(tick);
  }
}

/* -------------------------------- loading -------------------------------- */

async function loadSessions() {
  const { sessions } = await api("/sessions");
  const picker = $("#session-picker");
  picker.textContent = "";
  if (sessions.length === 0) {
    const option = document.createElement("option");
    option.textContent = "no sessions yet";
    option.value = "";
    picker.append(option);
    state.session = null;
    state.session_data = null;
    $("#lanes").textContent = "";
    $("#panel-project").innerHTML = '<p class="empty">No sessions yet. Create one with <code>node editor/src/cli.mjs new --session demo</code> or the create_project tool.</p>';
    return;
  }
  for (const session of sessions) {
    const option = document.createElement("option");
    option.value = session.id;
    option.textContent = `${session.id} · r${session.revision} · ${session.duration.toFixed(1)}s`;
    picker.append(option);
  }
  if (!state.session || !sessions.some((session) => session.id === state.session)) {
    state.session = sessions[0].id;
  }
  picker.value = state.session;
  await loadSession();
}

async function loadSession() {
  if (!state.session) return;
  state.session_data = await api(`/sessions/${encodeURIComponent(state.session)}`);
  const project = state.session_data.project;
  $("#revision").textContent = `r${state.session_data.revision}`;
  $("#format").textContent = `${project.format.width}×${project.format.height} @ ${project.format.fps}`;
  $("#schema").textContent = project.schema.replace("ai-video-editor/", "");
  renderTimeline();
  renderProjectPanel();
  setPlayhead(state.playhead);
  if (state.selectedClipId) selectClip(state.selectedClipId);
  subscribe();
}

/** Live updates: SSE if the browser allows it, polling as the fallback. */
function subscribe() {
  if (!state.session) return;
  if (state.poller) clearInterval(state.poller);
  const badge = $("#live");
  const setBadge = (up) => {
    badge.textContent = up ? "live" : "polling";
    badge.classList.toggle("down", !up);
  };

  if (!("EventSource" in window)) {
    setBadge(false);
    state.poller = setInterval(() => void refreshIfChanged(), 2000);
    return;
  }
  const source = new EventSource(`/sessions/${encodeURIComponent(state.session)}/events`);
  source.addEventListener("revision", (event) => {
    const payload = JSON.parse(event.data);
    if (payload.session === state.session && payload.revision !== state.session_data?.revision) void refreshIfChanged();
  });
  source.addEventListener("error", () => {
    source.close();
    setBadge(false);
    state.poller = setInterval(() => void refreshIfChanged(), 2000);
  });
  source.addEventListener("open", () => setBadge(true));
  state.eventSource = source;
}

async function refreshIfChanged() {
  if (!state.session) return;
  const latest = await api(`/sessions/${encodeURIComponent(state.session)}`);
  if (!state.session_data || latest.revision !== state.session_data.revision) {
    state.session_data = latest;
    await loadSession();
  }
}

function hashFromProject() {
  // The server owns the canonical hash; the pill shows the revision + short id.
  return state.session_data ? `r${state.session_data.revision}` : "—";
}

/* --------------------------------- wiring --------------------------------- */

function init() {
  $("#session-picker").addEventListener("change", (event) => {
    state.session = event.target.value;
    state.session_data = null;
    state.selectedClipId = null;
    state.eventSource?.close();
    void loadSession();
  });
  $("#play").addEventListener("click", () => togglePlay());
  $("#scrub").addEventListener("input", (event) => {
    togglePlay(false);
    setPlayhead(Number(event.target.value));
  });
  $("#load-plan").addEventListener("click", async () => {
    if (!state.session) return;
    const out = $("#plan-out");
    out.textContent = "Building…";
    try {
      const { plan } = await api(`/sessions/${encodeURIComponent(state.session)}/plan`);
      const lines = [
        `duration ${plan.duration}s · ${plan.inputs.length} inputs · est ${plan.estimate.megabytes}MB`,
        "",
        plan.command,
      ];
      if (plan.motionPlates.length > 0) {
        lines.push("", "Motion plates needed:");
        for (const plate of plan.motionPlates) lines.push(`  ${plate.recipe} @ ${plate.start}s (${plate.duration}s)`);
      }
      if (plan.warnings.length > 0) {
        lines.push("", "Warnings:");
        for (const warning of plan.warnings) lines.push(`  - ${warning}`);
      }
      out.textContent = lines.join("\n");
    } catch (error) {
      out.textContent = `Plan failed: ${error.message}`;
    }
  });

  for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      for (const other of document.querySelectorAll(".tab")) other.classList.toggle("active", other === tab);
      for (const panel of document.querySelectorAll(".panel")) {
        panel.classList.toggle("active", panel.id === `panel-${tab.dataset.tab}`);
      }
      if (tab.dataset.tab === "catalog" && !$("#panel-catalog").dataset.loaded) {
        $("#panel-catalog").dataset.loaded = "1";
        void renderCatalog();
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      togglePlay();
    } else if (event.code === "ArrowRight") {
      event.preventDefault();
      setPlayhead(state.playhead + (event.shiftKey ? 1 : 1 / 30));
    } else if (event.code === "ArrowLeft") {
      event.preventDefault();
      setPlayhead(Math.max(0, state.playhead - (event.shiftKey ? 1 : 1 / 30)));
    }
  });

  window.addEventListener("resize", () => renderTimeline());

  $("#hash").textContent = hashFromProject();
  void loadSessions().catch((error) => {
    $("#panel-project").innerHTML = `<p class="empty">Could not load sessions: ${error.message}</p>`;
  });
  void renderCatalog().catch(() => {
    $("#panel-catalog").innerHTML = '<p class="empty">Catalog unavailable.</p>';
  });
}

init();
