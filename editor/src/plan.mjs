/**
 * Render planning for the inbuilt editor.
 *
 * The planner is pure and testable: it turns a project document into an exact
 * FFmpeg argv array plus a human-readable warning list. Nothing is executed
 * here. `renderProject` is the only function that touches the machine, and it
 * is opt-in.
 *
 * Design rules:
 *   - Every input is trimmed at decode time (`-ss` before `-i`), never by a
 *     filter, so a 20-minute source costs only the seconds actually used.
 *   - Frame rate is forced once, on the canvas, not per input, so mixed-rate
 *     footage cannot drift.
 *   - Transitions render *inside* the clip's own boundary. Overlapping two
 *     streams would shorten the timeline and desync audio at every seam.
 *   - Motion-graphics clips are `motion://<recipe>`. FFmpeg cannot author them;
 *     they must arrive as pre-rendered plates from HyperFrames or Remotion.
 *     The planner says so instead of silently dropping them.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { EditorError, GRADE_PRESETS, clipDuration, clipEnd, projectDuration, round } from "./schema.mjs";
import { resolvePlates } from "./catalog.mjs";

const DEFAULT_GOP = 2; // keyframe every 2 s keeps scrubbing honest without bloating the file

function esc(value) {
  // FFmpeg filtergraph escapes: backslash, colon, comma, single quote, brackets.
  return String(value).replaceAll("\\", "\\\\").replaceAll(":", "\\:").replaceAll(",", "\\,").replaceAll("'", "\\'");
}

function clipStreamFilters(clip, format) {
  const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
  const filters = [`setpts=(PTS-STARTPTS)/${speed}`];
  if (clip.speedRamp) {
    // A ramp is a time remap; approximate with a per-frame pts expression that
    // eases between the two rates. Linear or smoothstep, both closed-form.
    const from = clip.speedRamp.from ?? speed;
    const to = clip.speedRamp.to ?? speed;
    const duration = Math.max(1e-3, (clip.out - clip.in) / speed);
    const curve = clip.speedRamp.curve === "smoothstep" ? "POW(SIN(PI*min(1\\,t/${duration})/2)\\,2)" : "min(1\\,t/${duration})";
    const rate = `${from}+(${to}-${from})*${curve}`;
    filters[0] = `setpts=(PTS-STARTPTS)/max(0.125\\,${rate.replaceAll("${duration}", String(round(duration, 3)))})`;
  }
  filters.push(`fps=${format.fps}`);
  return filters;
}

function transitionFilters(clip, format) {
  if (!clip.transition) return [];
  const d = clip.transition.duration;
  const out = [];
  switch (clip.transition.type) {
    case "dip-to-black":
      out.push(`fade=t=in:st=0:d=${d}`, `fade=t=out:st=${round(clipDuration(clip) - d)}:d=${d}`);
      break;
    case "crossfade":
      out.push(`fade=t=in:st=0:d=${d}:alpha=0`);
      break;
    case "zoom-through":
      out.push(`zoompan=z='min(1.28\\,1+0.28*on/${Math.max(1, Math.round(d * format.fps))})':d=1:s=${format.width}x${format.height}:fps=${format.fps}`);
      break;
    case "whip-pan":
    case "cut-the-curve":
    case "waterfall": {
      // Directional smear: a short blurred translate keyed off the clip head.
      out.push(
        `gblur=sigma=18:enable='lt(t,${d})'`,
        `crop=iw:ih:'if(lt(t,${d})\\,(1-t/${d})*8*min(1\\,iw/8)\\,0)':0`,
      );
      break;
    }
    default:
      break;
  }
  return out;
}

/**
 * Build a deterministic FFmpeg render plan.
 *
 * @param {object} project
 * @param {{plates?: Record<string, string>, crf?: number, preset?: string, encoder?: string, audioCodec?: string, burnCaptions?: boolean, output?: string}} [options]
 */
export function buildRenderPlan(project, options = {}) {
  const format = project.format;
  const duration = projectDuration(project);
  const warnings = [];
  const args = ["-hide_banner", "-y", "-nostdin"];
  const inputs = [];
  const inputIndexByKey = new Map();

  function addInput(spec) {
    const key = `${spec.kind}:${spec.source}:${spec.ss ?? ""}:${spec.t ?? ""}`;
    if (inputIndexByKey.has(key)) return inputIndexByKey.get(key);
    const index = inputs.length;
    if (spec.ss !== undefined) args.push("-ss", String(spec.ss));
    if (spec.t !== undefined) args.push("-t", String(spec.t));
    if (spec.kind === "audio") args.push("-vn");
    args.push("-i", spec.source);
    const record = { index, ...spec };
    inputs.push(record);
    inputIndexByKey.set(key, index);
    return index;
  }

  const W = format.width;
  const H = format.height;
  const FPS = format.fps;

  // --- canvas ---------------------------------------------------------------
  const filters = [`color=c=black:s=${W}x${H}:r=${FPS}:d=${round(Math.max(duration, 1 / FPS), 3)},setsar=1[base]`];
  let canvas = "base";
  let layer = 0;

  // --- video & overlay tracks ----------------------------------------------
  // One resolver for plates, shared with the catalog: if it changes, both the
  // planner and `cli models`-style tooling change together.
  const plateMap = resolvePlates(project, options.plates).plates;
  const motionClips = [];
  for (const track of project.tracks) {
    if (track.kind !== "video" && track.kind !== "overlay") continue;
    for (const clip of track.clips) {
      const isMotion = String(clip.source).startsWith("motion://");
      let source = clip.source;
      if (isMotion) {
        const recipe = String(clip.source).slice("motion://".length);
        const plate = plateMap[recipe] ?? plateMap[clip.id];
        if (!plate) {
          motionClips.push({ clipId: clip.id, recipe, start: clip.start, duration: clipDuration(clip) });
          continue;
        }
        source = plate;
      }
      if (!existsSync(source) && !/^[a-z][a-z0-9+.-]*:/i.test(source)) {
        warnings.push(`clip ${clip.id}: source "${source}" does not exist on disk; the render will fail at that input.`);
      }
      const index = addInput({
        kind: "video",
        source,
        ss: round(clip.in),
        t: round(clip.out - clip.in),
        clipId: clip.id,
      });
      const label = `v${layer}`;
      const chain = [
        ...clipStreamFilters(clip, format),
        `scale=${W}:${H}:force_original_aspect_ratio=increase`,
        `crop=${W}:${H}`,
        "setsar=1",
        ...transitionFilters(clip, format),
        `setpts=PTS-STARTPTS+${round(clip.start)}/TB`,
      ];
      filters.push(`[${index}:v]${chain.join(",")}[${label}]`);
      const next = `c${layer}`;
      filters.push(
        `[${canvas}][${label}]overlay=eof_action=pass:enable='between(t,${round(clip.start)},${round(clipEnd(clip))})'[${next}]`,
      );
      canvas = next;
      layer += 1;
    }
  }

  if (motionClips.length > 0) {
    warnings.push(
      `${motionClips.length} motion-graphics clip(s) need pre-rendered plates: ` +
        `${motionClips.map((entry) => `${entry.recipe}@${round(entry.start)}s`).join(", ")}. ` +
        "Render them with ./bin/ai-video-cli graphics render <recipe> or point their HyperFrames/Remotion " +
        "composition at --plate <recipe>=<file>. They are skipped, not silently dropped.",
    );
  }

  // --- grade ---------------------------------------------------------------
  const grade = project.grade ?? GRADE_PRESETS["clean-studio"];
  const gradeFilters = [];
  if (grade.contrast !== 1) gradeFilters.push(`eq=contrast=${round(grade.contrast, 3)}`);
  if (grade.saturation !== 1) gradeFilters.push(`eq=saturation=${round(grade.saturation, 3)}`);
  if (grade.temperature) {
    // Warm/cool bias via channel mix; ±10 ≈ a noticeable white-balance nudge.
    const warm = grade.temperature > 0;
    gradeFilters.push(
      `colorbalance=rs=${warm ? 0.04 : -0.03}:bs=${warm ? -0.03 : 0.04}:rm=${warm ? 0.02 : -0.02}:bm=${warm ? -0.02 : 0.02}`,
    );
  }
  if (grade.lut) gradeFilters.push(`lut3d=file=${esc(grade.lut)}`);
  if (grade.grain) {
    gradeFilters.push(`noise=alls=${Math.round(grade.grain * 100)}:allf=t+u`);
  }
  gradeFilters.push(`format=yuv420p`);
  filters.push(`[${canvas}]${gradeFilters.join(",")}[graded]`);

  // --- audio ---------------------------------------------------------------
  const audioClips = project.tracks
    .filter((track) => track.kind === "audio")
    .flatMap((track) => track.clips.map((clip) => ({ track, clip })));
  let audioOut = null;
  if (audioClips.length > 0) {
    const labels = [];
    for (const [position, { clip }] of audioClips.entries()) {
      const index = addInput({
        kind: "audio",
        source: clip.source,
        ss: round(clip.in),
        t: round(clip.out - clip.in),
        clipId: clip.id,
      });
      const label = `a${position}`;
      const chain = [
        `aresample=${format.sampleRate}`,
        `aformat=sample_fmts=fltp:channel_layouts=stereo`,
        `volume=${round(clip.volume ?? 1, 3)}`,
        `atrim=duration=${round(clip.out - clip.in)}`,
        `asetpts=PTS-STARTPTS`,
        `adelay=${Math.round(clip.start * 1000)}|${Math.round(clip.start * 1000)}`,
      ];
      filters.push(`[${index}:a]${chain.join(",")}[${label}]`);
      labels.push(label);
    }
    filters.push(`${labels.map((label) => `[${label}]`).join("")}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,apad[mixed]`);
    filters.push(`[mixed]atrim=duration=${round(duration)},loudnorm=I=${format.lufsTarget}:TP=${format.truePeak}:LRA=11[aout]`);
    audioOut = "aout";
  }

  args.push("-filter_complex", filters.join(";"));
  args.push("-map", "[graded]");
  if (audioOut) args.push("-map", `[${audioOut}]`);

  const encoder = options.encoder ?? "libx264";
  args.push("-c:v", encoder);
  if (encoder === "libx264") args.push("-preset", options.preset ?? "medium", "-crf", String(options.crf ?? 18));
  args.push("-g", String(Math.round(FPS * DEFAULT_GOP)), "-pix_fmt", "yuv420p", "-r", String(FPS));
  if (audioOut) {
    args.push("-c:a", options.audioCodec ?? "aac", "-b:a", "320k", "-ar", String(format.sampleRate));
  }
  args.push("-t", String(round(duration)), "-movflags", "+faststart");
  args.push(options.output ?? "out/edit.mp4");

  return {
    duration,
    inputs: inputs.map(({ index, kind, source, ss, t, clipId }) => ({ index, kind, source, ss, t, clipId })),
    filters: filters.length,
    graph: filters.join(";\n"),
    args,
    command: ["ffmpeg", ...args].map((part) => (/[\s;'"()]/.test(part) ? JSON.stringify(part) : part)).join(" "),
    motionPlates: motionClips,
    captionsBurnIn: Boolean(options.burnCaptions),
    warnings,
    estimate: {
      // Rough storage estimate at CRF 18 / 1080p30; useful for capacity checks.
      videoMbps: 8.0,
      megabytes: round(((duration * 8.0) / 8) * 1.05, 1),
    },
  };
}

/** Probe the local FFmpeg without throwing: agents need a machine-readable answer. */
export function probeCapabilities({ ffmpeg = "ffmpeg", ffprobe = "ffprobe" } = {}) {
  const run = (bin, argv) =>
    new Promise((resolve) => {
      const child = spawn(bin, argv, { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("error", (error) => resolve({ ok: false, error: error.code ?? String(error), stdout, stderr }));
      child.on("close", (code) => resolve({ ok: code === 0, code, stdout, stderr }));
    });

  return run(ffmpeg, ["-version"]).then(async (version) => {
    if (!version.ok) {
      return { ffmpeg: false, ffprobe: false, reason: version.error ?? "ffmpeg not found on PATH" };
    }
    const encoders = await run(ffmpeg, ["-hide_banner", "-encoders"]);
    const probe = await run(ffprobe, ["-version"]);
    const has = (name) => encoders.stdout.includes(name);
    return {
      ffmpeg: true,
      ffprobe: probe.ok,
      version: version.stdout.split("\n")[0].replace(/^ffmpeg version\s*/, "").split(" ")[0],
      encoders: {
        libx264: has("libx264"),
        libx265: has("libx265"),
        h264_videotoolbox: has("h264_videotoolbox"),
        h264_nvenc: has("h264_nvenc"),
        aac: has("aac"),
      },
      filters: {
        loudnorm: (await run(ffmpeg, ["-hide_banner", "-filters"])).stdout.includes("loudnorm"),
      },
    };
  });
}

/**
 * Execute a render plan. Streams progress as `{ frame, time, speed }`.
 * Rejects on a non-zero exit and includes the tail of stderr, because the
 * filtergraph error that matters is always the last line.
 */
export function renderProject(project, options = {}, onProgress = () => {}) {
  const plan = buildRenderPlan(project, options);
  if (options.dryRun) return Promise.resolve({ plan, dryRun: true });
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", plan.args, { stdio: ["ignore", "pipe", "pipe"] });
    const stderr = [];
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr.push(text);
      if (stderr.length > 200) stderr.shift();
      const match = /frame=\s*(\d+).*time=(\d+):(\d+):(\d+\.\d+)/.exec(text);
      if (match) {
        onProgress({
          frame: Number(match[1]),
          time: Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4]),
        });
      }
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ plan, output: options.output ?? "out/edit.mp4", duration: plan.duration });
      else {
        reject(
          new EditorError("render_failed", `FFmpeg exited with code ${code}.`, {
            tail: stderr.join("").split("\n").slice(-12),
            command: plan.command,
          }),
        );
      }
    });
  });
}
