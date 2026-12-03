#!/usr/bin/env node
'use strict';

/**
 * CLI entry point for the retro shader video maker.
 *
 * Wires a selected style preset (scene + post-processing chain) through the
 * pipeline + encoder and writes a playable 9:16 H.264 MP4 (or a GIF / PNG
 * frame sequence fallback).
 *
 * Usage:
 *   node src/cli.js [--out path] [--width 540] [--height 960]
 *                   [--fps 24] [--duration 6] [--format mp4|gif|frames]
 *                   [--preset ps1|vhs|cartoon] [--scene lowpoly|cartoon|placeholder]
 *                   [--story] [--story-file path]
 */

const fs = require('node:fs');
const path = require('node:path');
const { runPipeline } = require('./pipeline');
const { resolvePreset, presetNames } = require('./presets');
const { makePostProcess } = require('./postchain');

const DEFAULTS = {
  out: 'output/video.mp4',
  width: 540,
  height: 960,
  fps: 24,
  duration: 6,
  format: 'mp4',
  preset: 'ps1',
  scene: null,
  story: false,
  storyFile: null,
};

function parseArgs(argv) {
  const opts = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--story') {
      opts.story = true;
      continue;
    }
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const value = argv[i + 1];
    switch (key) {
      case 'story-file':
        if (value === undefined || value.startsWith('--')) {
          throw new Error('--story-file requires a path argument');
        }
        opts.storyFile = value;
        opts.story = true;
        i++;
        break;
      case 'out':
      case 'format':
      case 'preset':
      case 'scene':
        opts[key] = value;
        i++;
        break;
      case 'width':
      case 'height':
      case 'fps':
        opts[key] = Number(value);
        i++;
        break;
      case 'duration':
        opts.duration = Number(value);
        i++;
        break;
      default:
        // ignore unknown flags
        break;
    }
  }
  return opts;
}

function printHelp() {
  process.stdout.write(
    [
      'retro-shader-video-maker',
      '',
      'Usage: node src/cli.js [options]',
      '',
      'Options:',
      '  --out <path>        Output file path (default output/video.mp4)',
      '  --width <px>        Frame width (default 540)',
      '  --height <px>       Frame height (default 960, 9:16)',
      '  --fps <n>           Frames per second (default 24)',
      '  --duration <sec>    Clip duration in seconds (default 6)',
      '  --format <fmt>      mp4 | gif | frames (default mp4)',
      `  --preset <name>     ${presetNames().join(' | ')} (default ps1)`,
      '  --scene <name>      lowpoly | cartoon | placeholder (override preset scene)',
      '  --story             Overlay the built-in original caption story',
      '  --story-file <path> Overlay captions from a JSON story file (implies --story)',
      '  -h, --help          Show this help',
      '',
    ].join('\n'),
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  // Resolve the style preset (scene + post-processing chain).
  const preset = resolvePreset(opts.preset, opts.scene);
  const postProcess = makePostProcess(preset.effects);

  // For the 'frames' format, outPath is treated as a directory.
  const outPath = path.resolve(opts.out);
  const outDir = opts.format === 'frames' ? outPath : path.dirname(outPath);
  fs.mkdirSync(outDir, { recursive: true });

  // Optional caption overlay (story layer). Only active when --story or
  // --story-file is passed, so default behavior is unchanged.
  let overlay = null;
  if (opts.story || opts.storyFile) {
    const { resolveStory, makeCaptionOverlay } = require('./story');
    const story = resolveStory({ storyFile: opts.storyFile });
    overlay = makeCaptionOverlay(story, { durationSec: opts.duration });
  }

  const started = Date.now();
  const summary = await runPipeline({
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    durationSec: opts.duration,
    renderFrame: preset.scene.renderFrame,
    postProcess,
    overlay,
    outPath,
    format: opts.format,
  });
  summary.preset = preset.name;
  summary.scene = preset.sceneName;

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const abs = path.resolve(summary.outPath);
  process.stdout.write(
    [
      '',
      `✓ Rendered ${summary.frames} frames in ${elapsed}s`,
      `  Output:     ${abs}`,
      `  Preset:     ${summary.preset} (scene: ${summary.scene})`,
      `  Format:     ${summary.format}`,
      `  Dimensions: ${summary.width}x${summary.height} (9:16)`,
      `  FPS:        ${summary.fps}`,
      `  Duration:   ${summary.durationSec}s`,
      '',
    ].join('\n') + '\n',
  );
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { parseArgs, DEFAULTS };
