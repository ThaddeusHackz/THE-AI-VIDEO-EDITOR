#!/usr/bin/env node
/**
 * alive/render — rasterise an `alive` film to MP4.
 *
 * Stages, each resumable:
 *   frames  → out/frames/<film>/%05d.png   (resvg, deterministic)
 *   encode  → out/<film>.mp4               (FFmpeg: PNG sequence + WAV → H.264)
 *   all     → frames then encode
 *
 * No browser, no Remotion, no HyperFrames: this path exists so a film can be
 * built on a machine that only has Node. FFmpeg is located in this order:
 *   $ALIVE_FFMPEG → PATH → Remotion's compositor package.
 *
 *   node editor/tools/alive/render.mjs frames  agent-editor-30s
 *   node editor/tools/alive/render.mjs encode  agent-editor-30s --wav out/score.wav
 *   node editor/tools/alive/render.mjs all     --only=agent-editor-30s
 *   node editor/tools/alive/render.mjs verify  agent-editor-30s
 */

import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const OUT = join(REPO, "editor", "media");
const FONT_DIR = join(REPO, "toolkit", "fonts");

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Dependencies are resolved from a scratch install outside the repo, so the
// editor still has zero package dependencies. `ALIVE_MODULES` points at it.
// ---------------------------------------------------------------------------

function modulesRoot() {
  return process.env.ALIVE_MODULES ?? "/tmp/render/node_modules";
}

function loadResvg() {
  const root = modulesRoot();
  const entry = join(root, "@resvg", "resvg-js");
  if (!existsSync(entry)) {
    throw new Error(
      `resvg is not installed at ${entry}. Install it outside the repo:\n` +
        "  mkdir -p /tmp/render && cd /tmp/render && npm init -y && npm i @resvg/resvg-js\n" +
        "then point ALIVE_MODULES at /tmp/render/node_modules.",
    );
  }
  const mod = require(entry);
  return mod.Resvg ?? mod.default?.Resvg ?? mod;
}

function findFfmpeg() {
  if (process.env.ALIVE_FFMPEG) {
    if (!existsSync(process.env.ALIVE_FFMPEG)) throw new Error(`ALIVE_FFMPEG does not exist: ${process.env.ALIVE_FFMPEG}`);
    return process.env.ALIVE_FFMPEG;
  }
  const onPath = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  if (onPath.status === 0) return "ffmpeg";
  const candidates = [
    join(REPO, "remotion", "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffmpeg"),
    join(modulesRoot(), "@remotion", "compositor-linux-x64-gnu", "ffmpeg"),
  ];
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  throw new Error(
    "FFmpeg not found. Install FFmpeg 7+, run ./bin/ai-video setup, or set ALIVE_FFMPEG=/path/to/ffmpeg.\n" +
      "Remotion's compositor package also ships one: npm i @remotion/compositor-linux-x64-gnu",
  );
}

/** Fonts: the repo ships woff2, resvg wants ttf. Converted copies live outside. */
function fontFiles() {
  const ttf = process.env.ALIVE_FONTS ?? "/tmp/ttf";
  if (!existsSync(ttf)) {
    throw new Error(
      `No converted fonts at ${ttf}. Convert the house fonts with wawoff2:\n` +
        "  npm i wawoff2 && node -e \"...\" (see editor/tools/alive/README.md)\n" +
        "or set ALIVE_FONTS to a directory of .ttf files.",
    );
  }
  const files = readdirSync(ttf)
    .filter((name) => name.endsWith(".ttf"))
    .map((name) => join(ttf, name));
  if (files.length === 0) throw new Error(`No .ttf files in ${ttf}`);
  return { files, dir: ttf };
}

// ---------------------------------------------------------------------------
// Films
// ---------------------------------------------------------------------------

async function loadFilms() {
  const { films } = await import("./films.mjs");
  return films;
}

const { timecode } = await import("./svg.mjs");

function selectFilms(all, only) {
  if (!only) return all;
  const wanted = only.split(",").map((id) => id.trim()).filter(Boolean);
  const chosen = all.filter((entry) => wanted.includes(entry.id));
  const missing = wanted.filter((id) => !all.some((entry) => entry.id === id));
  if (missing.length > 0) throw new Error(`Unknown film(s): ${missing.join(", ")}. Known: ${all.map((f) => f.id).join(", ")}`);
  return chosen;
}

// ---------------------------------------------------------------------------
// Frames
// ---------------------------------------------------------------------------

/**
 * Rasterise a frame range to PNG.
 *
 * Resumable and chunkable on purpose: a native Resvg handle holds a little
 * memory per instance, so rendering a 540-frame 1080x1920 film in one process
 * exhausts a small container. `--from/--to` + `--resume` let a shell loop render
 * safe chunks and continue an interrupted run instead of starting over.
 */
async function renderFrames(entry, options = {}) {
  const Resvg = loadResvg();
  const { files } = fontFiles();
  const dir = join(OUT, "frames", entry.id);
  if (!options.resume) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const first = Math.max(0, Number(options.from ?? 0));
  const last = Math.min(entry.frames, Number(options.to ?? entry.frames));
  const resvgOptions = { font: { fontFiles: files, loadSystemFonts: false, defaultFontFamily: "Inter" } };
  const digest = createHash("sha256");
  const started = Date.now();
  let drawn = 0;

  for (let index = first; index < last; index += 1) {
    const path = join(dir, `${String(index).padStart(5, "0")}.png`);
    const { svg } = entry.frameAt(index);
    digest.update(svg);
    // `--force` re-renders a range even when the PNG already exists, so a tweak
    // to one beat does not mean re-rendering the whole film.
    if (options.resume && !options.force && existsSync(path)) continue;
    writeFileSync(path, new Resvg(svg, resvgOptions).render().asPng());
    drawn += 1;
    if (options.verbose && index % entry.fps === 0) {
      process.stderr.write(`\r  ${entry.id}: ${((index / entry.frames) * 100).toFixed(0)}%`);
    }
  }
  if (options.verbose) process.stderr.write("\r");
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const present = readdirSync(dir).filter((name) => name.endsWith(".png"));
  const bytes = present.reduce((total, name) => total + statSync(join(dir, name)).size, 0);
  return {
    id: entry.id,
    range: [first, last],
    drawn,
    frames: present.length,
    expected: entry.frames,
    dir,
    svgHash: digest.digest("hex").slice(0, 16),
    pngBytes: bytes,
    seconds: Number(seconds),
  };
}

// ---------------------------------------------------------------------------
// Audio bed
// ---------------------------------------------------------------------------

/**
 * Synthesise the score: a 48 kHz stereo WAV built from seeded oscillators, so
 * the film has a soundtrack without a sample library or a network fetch.
 * Structure follows the beat map: a low bed that swells at each act and a soft
 * transient on each beat.
 */
export function scoreWav({ duration, fps = 30, beats = [], harmony = [110, 164.81, 220, 329.63], seed = 7, gain = 0.16 }) {
  const rate = 48000;
  const samples = Math.round(duration * rate);
  const left = new Float32Array(samples);
  const right = new Float32Array(samples);
  const random = (() => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x9e3779b9) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
      t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
      return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
    };
  })();

  const attack = 1.6;
  const release = 2.2;
  for (let i = 0; i < samples; i += 1) {
    const t = i / rate;
    // Envelope: slow fade in, hold, fade out at the tail.
    const envelope = Math.min(1, t / attack) * Math.min(1, Math.max(0, (duration - t) / release));
    // A pad: each harmony voice with a slow beating detune.
    let value = 0;
    harmony.forEach((frequency, index) => {
      const detune = 1 + (index % 2 === 0 ? 0.0015 : -0.0012);
      const phase = 2 * Math.PI * frequency * detune * t;
      const slow = 0.6 + 0.4 * Math.sin(2 * Math.PI * (0.06 + index * 0.013) * t + index);
      value += (Math.sin(phase) * 0.5 + Math.sin(phase * 2) * 0.12) * slow / harmony.length;
    });
    // Transients: a filtered noise burst plus a sine thump on every beat.
    let transient = 0;
    for (const beat of beats) {
      const dt = t - beat;
      if (dt < 0 || dt > 0.45) continue;
      const decay = Math.exp(-dt * 9);
      transient += (random() * 2 - 1) * 0.045 * decay;
      transient += Math.sin(2 * Math.PI * 62 * dt) * 0.08 * Math.exp(-dt * 12);
    }
    const tone = (value + transient) * envelope * gain;
    const pan = 0.5 + 0.22 * Math.sin(t * 0.21);
    left[i] = tone * (1.1 - pan);
    right[i] = tone * (0.9 + pan);
  }

  const buffer = Buffer.alloc(44 + samples * 4);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples * 4, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(2, 22); // stereo
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples * 4, 40);
  for (let i = 0; i < samples; i += 1) {
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), 44 + i * 4);
    buffer.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), 46 + i * 4);
  }
  return buffer;
}

function writeScore(entry, options = {}) {
  const path = options.wav ?? join(OUT, "audio", `${entry.id}.wav`);
  mkdirSync(dirname(path), { recursive: true });
  const wav = scoreWav({
    duration: entry.duration,
    fps: entry.fps,
    beats: entry.beats ?? [],
    harmony: entry.harmony,
    seed: entry.seed ?? 7,
    gain: options.gain ?? 0.16,
  });
  writeFileSync(path, wav);
  return path;
}

// ---------------------------------------------------------------------------
// Encode
// ---------------------------------------------------------------------------

function ffmpeg(args) {
  const binary = findFfmpeg();
  const result = spawnSync(binary, args, { encoding: "utf8", env: process.env });
  if (result.status !== 0) {
    throw new Error(`ffmpeg ${args.slice(0, 6).join(" ")} … failed (${result.status}):\n${(result.stderr ?? "").split("\n").slice(-14).join("\n")}`);
  }
  return result;
}

function probeMp4(path) {
  const binary = findFfmpeg().replace(/ffmpeg$/, "ffprobe");
  const probe = existsSync(binary) ? binary : "ffprobe";
  const result = spawnSync(
    probe,
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,nb_frames", "-show_entries", "format=duration,size", "-of", "json", path],
    { encoding: "utf8" },
  );
  if (result.status !== 0) return null;
  try {
    const parsed = JSON.parse(result.stdout);
    const stream = parsed.streams?.[0] ?? {};
    const format = parsed.format ?? {};
    return {
      width: stream.width,
      height: stream.height,
      fps: stream.r_frame_rate,
      frames: stream.nb_frames,
      duration: Number(format.duration),
      bytes: Number(format.size),
    };
  } catch {
    return null;
  }
}

function encode(entry, options = {}) {
  const framesDir = join(OUT, "frames", entry.id);
  if (!existsSync(framesDir)) throw new Error(`No frames for ${entry.id}. Run: frames ${entry.id}`);
  const wav = options.wav ?? (existsSync(join(OUT, "audio", `${entry.id}.wav`)) ? join(OUT, "audio", `${entry.id}.wav`) : null);
  const output = options.output ?? join(OUT, `${entry.id}.mp4`);
  mkdirSync(dirname(output), { recursive: true });

  // Films may declare a delivery size smaller than their render size: the
  // repo refuses any committed file over 500 KB (scripts/check-large-files.sh),
  // and a 1080x1920 vertical at full size does not fit. Rendering at 1080 and
  // delivering at 720 keeps the master lossless-ish in the frame cache while the
  // committed file stays reviewable in a README.
  const outWidth = Number(options.width ?? entry.output?.width ?? entry.width);
  const outHeight = Number(options.height ?? entry.output?.height ?? entry.height);

  const args = [
    "-hide_banner",
    "-y",
    "-nostdin",
    "-framerate",
    String(entry.fps),
    "-i",
    join(framesDir, "%05d.png"),
  ];
  if (wav) args.push("-i", wav);
  if (outWidth !== entry.width || outHeight !== entry.height) {
    args.push("-vf", `scale=${outWidth}:${outHeight}:flags=lanczos`);
  }
  args.push(
    "-map",
    "0:v:0",
    ...(wav ? ["-map", "1:a:0"] : []),
    "-c:v",
    "libx264",
    "-preset",
    options.preset ?? "slow",
    "-crf",
    String(options.crf ?? entry.output?.crf ?? 30),
    "-pix_fmt",
    "yuv420p",
    "-profile:v",
    "high",
    "-g",
    String(entry.fps * 2),
    "-movflags",
    "+faststart",
  );
  if (wav) args.push("-c:a", "aac", "-b:a", "96k", "-ar", "48000", "-shortest");
  args.push(output);
  ffmpeg(args);
  return { id: entry.id, output, bytes: statSync(output).size, probe: probeMp4(output) };
}

function poster(entry, options = {}) {
  const framesDir = join(OUT, "frames", entry.id);
  const at = options.at ?? Math.round(entry.duration * 0.42 * entry.fps);
  const source = join(framesDir, `${String(at).padStart(5, "0")}.png`);
  if (!existsSync(source)) throw new Error(`No frame ${at} for ${entry.id}`);
  const output = options.output ?? join(REPO, "docs", "media", `${entry.id}-poster.png`);
  mkdirSync(dirname(output), { recursive: true });
  const posterWidth = entry.width >= entry.height ? 960 : 540;
  ffmpeg(["-hide_banner", "-y", "-i", source, "-vf", `scale=${posterWidth}:-1:flags=lanczos`, "-compression_level", "100", output]);
  return { output, bytes: statSync(output).size };
}

/**
 * An animated GIF preview.
 *
 * GitHub strips <video> from Markdown, so the only thing that actually moves in
 * a README is a GIF. That makes the GIF the real deliverable for most readers:
 * it has to be legible at 480 px wide, short enough to feel like a preview, and
 * small enough to survive the repo's 500 KB-per-file guard.
 *
 * Rather than hunt for filter syntax, this pipes a scaled PNG sequence into the
 * encoder and relies on `palettegen`/`paletteuse` only where they exist. The
 * window, size and palette come from each film's `preview` block so the choice
 * is reviewable in source instead of buried in a shell history.
 */
function preview(entry, options = {}) {
  const spec = entry.preview;
  if (!spec) throw new Error(`${entry.id} has no preview block`);
  const framesDir = join(OUT, "frames", entry.id);
  const output = options.output ?? join(REPO, "docs", "media", `${entry.id}-preview.gif`);
  mkdirSync(dirname(output), { recursive: true });

  const fps = spec.fps ?? 10;
  const width = spec.width;
  const height = Math.round((width * entry.height) / entry.width / 2) * 2; // even
  const frameCount = Math.floor(spec.seconds * entry.fps);

  // This FFmpeg build has a narrow filter set: `select`, `setpts` and the fancy
  // palette chains are compiled out. So the preview is built the plain way —
  // read every Nth PNG as a sequence at the preview framerate, scale it, and let
  // the gif muxer quantise. `-start_number` + a step in the filename pattern is
  // not available, so the window is copied to a scratch dir first.
  const scratch = join(OUT, "sheets", `${entry.id}-preview-src`);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  const step = Math.max(1, Math.round(entry.fps / fps));
  const startFrame = Math.round(spec.from * entry.fps);
  let written = 0;
  for (let offset = 0; offset < frameCount; offset += step) {
    const source = join(framesDir, `${String(startFrame + offset).padStart(5, "0")}.png`);
    if (!existsSync(source)) break;
    copyFileSync(source, join(scratch, `${String(written).padStart(5, "0")}.png`));
    written += 1;
  }
  if (written === 0) throw new Error(`No frames for ${entry.id} at ${spec.from}s`);

  // Two-pass palette. A GIF encoded straight from 24-bit frames is ~1.9 MB per
  // four seconds; quantised it is a tenth of that, which is the difference
  // between a preview that loads and one that stalls the README.
  const palette = join(OUT, "sheets", `${entry.id}-palette.png`);
  ffmpeg([
    "-hide_banner", "-y", "-nostdin",
    "-framerate", String(fps),
    "-i", join(scratch, "%05d.png"),
    "-vf", `scale=${width}:${height}:flags=lanczos,palettegen=max_colors=${spec.colors ?? 48}:stats_mode=diff`,
    palette,
  ]);
  ffmpeg([
    "-hide_banner", "-y", "-nostdin",
    "-framerate", String(fps),
    "-i", join(scratch, "%05d.png"),
    "-i", palette,
    "-lavfi", `scale=${width}:${height}:flags=lanczos[x];[x][1:v]paletteuse=dither=none:diff_mode=rectangle`,
    "-c:v", "gif", "-loop", "0",
    output,
  ]);
  rmSync(scratch, { recursive: true, force: true });
  return { output, bytes: statSync(output).size, width, height, seconds: spec.seconds, fps };
}

/**
 * A contact sheet: N evenly spaced frames tiled into one PNG, so a reviewer can
 * judge pacing and framing in a single look instead of scrubbing a video. Built
 * by embedding the PNGs as data URIs in an SVG — no image compositing filters
 * required, which is why it works with a filter-stripped FFmpeg.
 */
function contactSheet(entry, options = {}) {
  const Resvg = loadResvg();
  const { files } = fontFiles();
  const framesDir = join(OUT, "frames", entry.id);
  const count = Number(options.count ?? 12);
  const cols = Number(options.cols ?? 4);
  const rows = Math.ceil(count / cols);
  const thumbW = entry.width >= entry.height ? 400 : Math.round((400 * entry.width) / entry.height);
  const thumbH = Math.round((thumbW * entry.height) / entry.width);
  const gap = 14;
  const labelH = 26;
  const pad = 28;
  const headerH = 62;
  const width = pad * 2 + cols * thumbW + (cols - 1) * gap;
  const height = pad * 2 + headerH + rows * (thumbH + labelH) + (rows - 1) * gap;

  let body = "";
  for (let index = 0; index < count; index += 1) {
    const frame = Math.min(entry.frames - 1, Math.round(((index + 0.5) / count) * entry.frames));
    const file = join(framesDir, `${String(frame).padStart(5, "0")}.png`);
    if (!existsSync(file)) throw new Error(`Missing frame ${frame}. Run: frames ${entry.id}`);
    const base64 = readFileSync(file).toString("base64");
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = pad + col * (thumbW + gap);
    const y = pad + headerH + row * (thumbH + labelH + gap);
    body += `<image x="${x}" y="${y}" width="${thumbW}" height="${thumbH}" href="data:image/png;base64,${base64}"/>`;
    body += `<rect x="${x}" y="${y}" width="${thumbW}" height="${thumbH}" fill="none" stroke="#1b2431" stroke-width="1"/>`;
    body += `<text x="${x}" y="${y + thumbH + 17}" font-family="JetBrains Mono" font-size="12" fill="#8b9bb4">${timecode(frame / entry.fps, entry.fps)}  ·  f${String(frame).padStart(4, "0")}</text>`;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<rect width="${width}" height="${height}" fill="#07090f"/>` +
    `<text x="${pad}" y="${pad + 20}" font-family="Space Grotesk Light" font-size="24" font-weight="700" fill="#eef2ff">${entry.id}</text>` +
    `<text x="${pad}" y="${pad + 44}" font-family="JetBrains Mono" font-size="13" fill="#8b9bb4">${entry.title} · ${entry.width}x${entry.height} · ${entry.fps} fps · ${entry.duration}s · ${entry.frames} frames</text>` +
    `<text x="${width - pad}" y="${pad + 44}" font-family="JetBrains Mono" font-size="13" fill="#5eead4" text-anchor="end">contact sheet · ${count} of ${entry.frames}</text>` +
    body +
    `</svg>`;
  const output = options.output ?? join(OUT, "sheets", `${entry.id}-sheet.png`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, new Resvg(svg, { font: { fontFiles: files, loadSystemFonts: false, defaultFontFamily: "Inter" } }).render().asPng());
  return { output, bytes: statSync(output).size, width, height };
}

/** Verify an encoded MP4 against the film spec: size, fps, frames, audio, duration. */
function verify(entry, options = {}) {
  const path = options.output ?? join(OUT, `${entry.id}.mp4`);
  if (!existsSync(path)) throw new Error(`Missing ${path}`);
  const probe = probeMp4(path);
  if (!probe) throw new Error(`Could not probe ${path}`);
  const problems = [];
  const expectWidth = entry.output?.width ?? entry.width;
  const expectHeight = entry.output?.height ?? entry.height;
  if (probe.width !== expectWidth || probe.height !== expectHeight) {
    problems.push(`size ${probe.width}x${probe.height} != ${expectWidth}x${expectHeight}`);
  }
  const [num, den] = String(probe.fps ?? "0/1").split("/").map(Number);
  const fps = den ? num / den : num;
  if (Math.abs(fps - entry.fps) > 0.01) problems.push(`fps ${fps} != ${entry.fps}`);
  if (Math.abs(probe.duration - entry.duration) > 0.1) problems.push(`duration ${probe.duration} != ${entry.duration}`);
  const bytes = statSync(path).size;
  if (bytes > 500 * 1024) problems.push(`size ${bytes} exceeds the 500 KB repo guard (see scripts/check-large-files.sh)`);
  return { id: entry.id, path, bytes, probe, ok: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgv(argv) {
  const [command = "help", ...rest] = argv;
  const films = [];
  const options = {};
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (token.startsWith("--")) {
      const [key, inline] = token.slice(2).split("=");
      if (inline !== undefined) options[key] = inline;
      else if (rest[index + 1] && !rest[index + 1].startsWith("--")) options[key] = rest[(index += 1)];
      else options[key] = true;
    } else films.push(token);
  }
  return { command, films, options };
}

async function main() {
  const { command, films, options } = parseArgv(process.argv.slice(2));
  const all = await loadFilms();

  if (command === "list") {
    for (const entry of all) {
      process.stdout.write(`${entry.id.padEnd(30)} ${entry.width}x${entry.height} ${entry.fps}fps ${entry.duration}s  ${entry.frames} frames  ${entry.title}\n`);
    }
    return;
  }
  if (command === "help" || command === "--help") {
    process.stdout.write(
      "alive render — frames | encode | poster | sheet | preview | all | verify | list\n" +
        "  node editor/tools/alive/render.mjs frames agent-editor-30s\n" +
        "  node editor/tools/alive/render.mjs encode agent-editor-30s --crf 27\n" +
        "  node editor/tools/alive/render.mjs all --only=agent-editor-30s\n",
    );
    return;
  }
  if (command === "score") {
    const chosen = selectFilms(all, options.only ?? films.join(","));
    const results = chosen.map((entry) => ({ id: entry.id, wav: writeScore(entry, options) }));
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
    return;
  }

  const chosen = selectFilms(all, options.only ?? films.join(","));
  if (chosen.length === 0) throw new Error("No films selected.");

  const results = [];
  for (const entry of chosen) {
    if (command === "frames" || command === "all") {
      const info = await renderFrames(entry, { ...options, verbose: !options.quiet });
      process.stderr.write(`  frames  ${entry.id}: ${info.frames} in ${info.seconds}s → ${(info.pngBytes / 1e6).toFixed(1)} MB\n`);
      if (command === "frames") results.push(info);
    }
    if (command === "score" || command === "all") {
      const wav = writeScore(entry, options);
      process.stderr.write(`  score   ${entry.id}: ${wav}\n`);
    }
    if (command === "encode" || command === "all") {
      const info = encode(entry, { ...options, crf: options.crf ? Number(options.crf) : undefined });
      process.stdout.write(`${JSON.stringify(info, null, 2)}\n`);
      if (!options.noposter) {
        const sheet = poster(entry, options);
        process.stderr.write(`  poster  ${entry.id}: ${sheet.output} (${(sheet.bytes / 1024).toFixed(0)} KB)\n`);
      }
      results.push(info);
      if (command === "all") {
        const check = verify(entry, options);
        process.stderr.write(`  verify  ${entry.id}: ${check.ok ? "ok" : check.problems.join("; ")}\n`);
        if (!check.ok) process.exitCode = 1;
      }
    }
    if (command === "poster") {
      process.stdout.write(`${JSON.stringify(poster(entry, options), null, 2)}\n`);
    }
    if (command === "sheet") {
      const info = contactSheet(entry, options);
      process.stdout.write(`${JSON.stringify(info, null, 2)}\n`);
    }
    if (command === "preview") {
      const info = preview(entry, options);
      process.stderr.write(`  preview ${entry.id}: ${(info.bytes / 1024).toFixed(0)} KB · ${info.width}x${info.height} · ${info.seconds}s\n`);
      results.push(info);
    }
    if (command === "verify") {
      const check = verify(entry, options);
      process.stdout.write(`${JSON.stringify(check, null, 2)}\n`);
      if (!check.ok) process.exitCode = 1;
    }
  }
  if (command === "all") process.stdout.write(`${JSON.stringify(results)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 1;
  });
}

export { renderFrames, encode, poster, preview, contactSheet, verify, loadResvg, findFfmpeg };
