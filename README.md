# retro-shader-video-maker

A free, self-contained Node.js CLI that procedurally generates short-form (9:16
vertical) retro-aesthetic animated videos and encodes them to a playable H.264
MP4. Everything runs locally: no paid APIs, no cloud, no system ffmpeg to
install. Rendering uses [node-canvas](https://github.com/Automattic/node-canvas)
for 2D framebuffers, a small built-in CPU 3D rasterizer for the low-poly look,
and a bundled static ffmpeg
([ffmpeg-static](https://www.npmjs.com/package/ffmpeg-static)) for encoding.

## Originality and IP

Everything this tool renders is **original procedural and hand-authored art**.
It replicates the retro *aesthetic* of old game consoles and CRT/VHS playback
(low color depth, dithering, vertex wobble, texture swim, scanlines, chroma
fringing, film grain), but it contains **no trademarked characters, logos, or
game IP**. The scenes are generic procedural geometry (a faceted crystal, a
bouncing blob character) authored from scratch. Use the output freely; the
"PS1 style" here is a visual technique, not any company's assets.

## Requirements

- **Node.js 22+** and **npm**. (Developed and tested on Node 22.)
- **No system ffmpeg needed.** The encoder spawns the static binary shipped by
  `ffmpeg-static` (bundled ffmpeg with libx264).
- **No native build toolchain needed.** `node-canvas` installs a prebuilt
  binary for Node 22, so `npm install` does not compile Cairo from source.

## Quick start

```bash
npm install
npm run render
```

The video lands at **`output/video.mp4`** (540x960, 24 fps, 6 seconds, the
`ps1` preset by default). The command prints the absolute output path and a
short summary when it finishes.

### Watch the sample right now

A pre-rendered clip is committed at **`output/sample.mp4`** so you can watch a
video without running anything. It is the `ps1` preset at 540x960 / 24 fps / 6s.

## CLI reference

Run the CLI directly to customize output:

```bash
node src/cli.js [options]
```

| Flag           | Default            | Description                                                        |
| -------------- | ------------------ | ------------------------------------------------------------------ |
| `--preset`     | `ps1`              | Style preset: `ps1`, `vhs`, or `cartoon` (scene + shader chain)    |
| `--scene`      | *(preset default)* | Override the preset's scene: `lowpoly`, `cartoon`, or `placeholder` |
| `--out`        | `output/video.mp4` | Output file path (treated as a directory when `--format frames`)   |
| `--width`      | `540`              | Frame width in pixels                                              |
| `--height`     | `960`              | Frame height in pixels (keep 9:16 for vertical short-form)         |
| `--fps`        | `24`               | Frames per second                                                  |
| `--duration`   | `6`                | Clip length in seconds                                            |
| `--format`     | `mp4`              | Output format: `mp4`, `gif`, or `frames` (PNG sequence)            |
| `--story`      | *(off)*            | Overlay the built-in original caption story (timed lower-third text) |
| `--story-file` | *(none)*           | Overlay captions from a custom JSON story file (implies `--story`) |
| `-h`, `--help` | –                  | Print the usage summary                                           |

Examples:

```bash
# PS1 low-poly look (default), 6 seconds
npm run render

# VHS look: heavier fringing, strong scanlines + grain
node src/cli.js --preset vhs --duration 8 --out output/vhs.mp4

# 2D cartoon scene
node src/cli.js --preset cartoon --duration 4 --out output/cartoon.mp4

# Mix: run the cartoon scene through the ps1 shader chain
node src/cli.js --preset ps1 --scene cartoon --out output/mix.mp4

# With captions: the built-in original micro-narrative
node src/cli.js --story --duration 6 --out output/story.mp4

# With captions from your own story JSON
node src/cli.js --story-file my-story.json --out output/story.mp4

# Animated GIF fallback
node src/cli.js --format gif --duration 2 --out output/demo.gif

# Dump raw PNG frames into a directory
node src/cli.js --format frames --duration 1 --out output/frames
```

## Story / captions

By default the tool renders no captions. Pass `--story` to overlay a built-in,
fully original micro-narrative (a tiny unnamed drifting spark on a small
journey) as timed lower-third text, or `--story-file <path>` to supply your own.

A **story** is an ordered list of timed caption **segments**. Each segment is a
`{ start, end, text }` object where `start` and `end` are times in **seconds**
(the `[start, end)` window is half-open: a caption shows while the clip time is
at or past `start` and before `end`). The segments are drawn over the clip's
timeline, which is scaled to `--duration`, so a story authored for 6 seconds
still spreads across a longer or shorter clip.

Captions are drawn as a **late overlay AFTER the shader chain**, directly on the
final CRT/VHS frame. The retro distortion (posterize, dither, warp, chroma
fringing, scanlines, grain) applies to the scene underneath, but the text sits
on top with a rounded backing bar, a dark outline, and a light fill, so it stays
legible and is never warped or dithered.

Supply a custom story with a JSON file shaped like this:

```json
{
  "title": "My Tiny Tale",
  "segments": [
    { "start": 0,   "end": 2, "text": "Once, on a very small hill," },
    { "start": 2,   "end": 4, "text": "a round little cloud rolled by," },
    { "start": 4,   "end": 6, "text": "and waved on its way to the sea." }
  ]
}
```

```bash
node src/cli.js --story-file my-story.json --duration 6 --out output/story.mp4
```

The file is validated on load: `segments` must be a non-empty array and each
segment needs numeric `start`/`end` (with `end > start`) and a non-empty `text`
string. Segments may overlap or be listed out of order; every segment active at
a given time is shown, so overlapping windows stack into one combined caption.
`--story-file` implies `--story`, so you do not need to pass both.

Keep any story content you author **original** (see
[Originality and IP](#originality-and-ip)): no franchise names, copyrighted
dialogue, or song lyrics.

**Default behavior is unchanged.** Running `npm run render` (or any command
without `--story` / `--story-file`) renders exactly as before, with no caption
overlay.

```bash
# Default built-in story, 6 seconds
node src/cli.js --story --duration 6 --out output/story.mp4
```

## Style parameters

Each preset in [`src/presets.js`](src/presets.js) bundles a **scene** plus an
ordered **post-processing chain**. The chain runs over the raw RGBA pixels of
every frame. To tune a look, edit the `effects` array for a preset (or add your
own preset) and change each effect's `options`. Order matters: color reduction
comes first, optical artifacts next, scanlines / grain / vignette last so they
sit on top of everything.

The available shader passes (all in [`src/shaders/`](src/shaders)):

| Effect                | Key options                     | What it does                                                                 |
| --------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| `posterize`           | `levels`                        | Reduces color depth by quantizing each channel to `levels` steps (bit-crush).|
| `dither`              | `levels`, `strength`            | Ordered 4x4 Bayer dithering; hides banding from low color depth.             |
| `vertexJitter`        | `grid`                          | Whole-frame pixel-position snap/quantize (the 2D analog of PS1 vertex wobble; the 3D scene snaps vertices inside the rasterizer itself). |
| `affineWarp`          | `amplitude`, `waves`, `phase`   | Per-scanline horizontal UV-style warp; the PS1 "texture swim".               |
| `chromaticAberration` | `strength`                      | Shifts the red and blue channels radially for CRT color fringing.            |
| `scanlines`           | `strength`, `period`, `pulse`   | Darkens alternate rows (CRT lines); optional brightness `pulse`.             |
| `grain`               | `strength`                      | Animated film/VHS noise, deterministic per frame index (no `Math.random`).   |
| `vignette`            | `strength`                      | Darkens the frame toward the edges.                                         |

The three built-in presets:

- **`ps1`** — low-poly 3D scene + posterize, dither, affine warp, chromatic
  aberration, scanlines, grain, vignette.
- **`vhs`** — low-poly 3D scene + heavier warp and fringing, strong scanlines
  (with pulse) and grain, deeper vignette.
- **`cartoon`** — 2D cartoon scene kept clean: light posterize, subtle
  scanlines, light grain.

Tune by editing the relevant `options` in `src/presets.js`. For example, raise
`posterize.levels` for less aggressive color crushing, or raise
`grain.strength` for a noisier VHS feel.

## How it works

The pipeline is **render → post-process → encode**:

1. [`pipeline.js`](src/pipeline.js) creates an offscreen node-canvas at the
   requested resolution and loops `round(fps * durationSec)` frames.
2. For each frame it calls the scene's
   `renderFrame(ctx, canvas, i, total, t)` (where `t` is the normalized
   timeline position in `[0, 1]`, so animations loop), then runs the preset's
   post-processing chain over the raw `ImageData` via
   [`postchain.js`](src/postchain.js) and writes the result back to the canvas.
   If a story overlay is active (`--story` / `--story-file`), it is drawn here,
   AFTER the shader chain, so captions stay crisp over the retro distortion.
3. Each frame is converted to a JPEG buffer and streamed to ffmpeg over stdin
   as an MJPEG stream (`image2pipe`), avoiding thousands of temp PNG files.
4. [`encoder.js`](src/encoder.js) spawns the `ffmpeg-static` binary and encodes
   H.264 with `-pix_fmt yuv420p` and `-movflags +faststart` for broad
   playability.

**Why a CPU software rasterizer for the 3D look?** Headless WebGL is
unavailable in the target sandbox (no GPU / OSMesa, and the `gl` package cannot
create a context), so Three.js / WebGL are not an option. Instead
[`render/raster3d.js`](src/render/raster3d.js) is a small self-contained CPU
rasterizer (vector/matrix math, perspective projection, a z-buffered triangle
filler, flat lighting). Its "retro mode" deliberately snaps projected vertices
to a coarse integer grid (PS1 vertex jitter) and interpolates attributes in
screen space without perspective correction (PS1 texture warp). These are the
same artifacts real PS1 hardware produced, reproduced on purpose.

## Project layout

```
src/
  cli.js                     CLI entry point / argument parsing
  pipeline.js                render -> post-process -> encode orchestration
  postchain.js               runs an ordered list of shader passes per frame
  presets.js                 named style presets (ps1 / vhs / cartoon)
  encoder.js                 ffmpeg-static spawn + MJPEG stdin streaming (mp4/gif/png)
  story.js                   optional timed caption overlay (--story / --story-file)
  render/
    raster3d.js              CPU software 3D rasterizer (low-poly / PS1 look)
    scene-lowpoly.js         original procedural low-poly 3D scene
    scene-cartoon.js         original 2D cartoon scene
    scene-placeholder.js     minimal original animated scene (--scene placeholder)
  shaders/                   pure RGBA post-processing passes (see table above)
test/                        node:test unit tests (encoder, pipeline, shaders, raster3d)
output/
  sample.mp4                 committed pre-rendered clip (ps1, 6s)
  video.mp4                  default render target (generated, gitignored)
```

## Test

```bash
npm test
```

Runs the built-in Node test runner (`node --test`, which auto-discovers
`test/`). The encoder test actually encodes synthetic frames to a temp MP4
inside the repo, probes it with the ffmpeg binary, asserts an h264/yuv420p
stream with the right dimensions and a non-zero duration, then deletes the temp
file. The shader and rasterizer tests exercise the real effect and projection
logic (they fail if that logic is reverted).

## Troubleshooting

- **MP4 won't play / want a different container.** Use the fallbacks:
  `--format gif` writes an animated GIF (ffmpeg palettegen/paletteuse so colors
  stay accurate), and `--format frames` dumps a numbered PNG sequence into the
  directory given by `--out` (useful for importing into an editor or
  re-encoding yourself). GIF files are large; keep `--duration` short (a couple
  of seconds) and expect a bigger file than the MP4.
- **Memory use of the `gif` / `frames` fallbacks.** The default `mp4` path
  streams each frame to ffmpeg as it is produced and never holds more than one
  frame in memory, so it is flat regardless of duration. The `gif` and `frames`
  fallbacks instead buffer every encoded frame in memory before writing (the
  GIF palette pass needs the whole sequence), so their peak memory grows with
  the frame count (`fps × duration`). This is fine at the documented short
  durations; for long clips prefer `--format mp4`, or render `--format frames`
  in short segments.
- **For `--format frames`, `--out` is a directory,** not a file. It is created
  if missing and filled with `frame_0000.png`, `frame_0001.png`, … (the
  zero-padding widens automatically if there are more than 9999 frames).
- **Verify any output** by probing it with the bundled ffmpeg:

  ```bash
  node -e "const{execFileSync}=require('child_process');console.log(execFileSync(require('ffmpeg-static'),['-i','output/sample.mp4','-hide_banner'],{stdio:['ignore','pipe','pipe']}).toString())"
  ```

  You should see a `Video: h264 ... yuv420p ... 540x960` stream with a non-zero
  duration.
- **Rendering feels slow.** Everything is CPU-side. Lower `--width`/`--height`,
  `--fps`, or `--duration` for quick iterations, then render at full size once
  the look is dialed in.

## License

MIT
