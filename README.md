# retro-shader-video-maker

A free, self-contained Node.js CLI that procedurally generates short-form (9:16
vertical) retro-aesthetic animated videos and encodes them to a playable H.264
MP4. Everything runs locally: no paid APIs, no cloud, no system ffmpeg to
install. Rendering uses [node-canvas](https://github.com/Automattic/node-canvas)
for 2D framebuffers and a bundled static ffmpeg
([ffmpeg-static](https://www.npmjs.com/package/ffmpeg-static)) for encoding.

> This is the FEAT-001 skeleton: a complete end-to-end encoding pipeline that
> already produces a viewable video with an animated placeholder scene. Later
> features add the PS1/low-poly 3D and cartoon scenes plus the CRT/VHS shader
> stack.

## Requirements

- Node.js 18+ (developed and tested on Node 22)
- npm

No system ffmpeg is needed; the encoder uses the static binary shipped by
`ffmpeg-static`.

## Install

```bash
npm install
```

## Generate a video

One command produces a 9:16 H.264 MP4:

```bash
npm run render
```

The video lands at `output/video.mp4` (540x960, 24 fps, 6 seconds by default).
The command prints the absolute output path and a short summary when it finishes.

### Options

Run the CLI directly to customize output:

```bash
node src/cli.js [options]
```

| Flag           | Default            | Description                          |
| -------------- | ------------------ | ------------------------------------ |
| `--out`        | `output/video.mp4` | Output file path (directory for `frames`) |
| `--width`      | `540`              | Frame width in pixels                |
| `--height`     | `960`              | Frame height in pixels (9:16)        |
| `--fps`        | `24`               | Frames per second                    |
| `--duration`   | `6`                | Clip length in seconds               |
| `--format`     | `mp4`              | `mp4`, `gif`, or `frames`            |

Examples:

```bash
# A short GIF fallback
node src/cli.js --format gif --duration 2 --out output/demo.gif

# Dump raw PNG frames into a directory
node src/cli.js --format frames --duration 1 --out output/frames
```

## Verify the output

Probe the generated file with the bundled ffmpeg:

```bash
node -e "const{execFileSync}=require('child_process');try{execFileSync(require('ffmpeg-static'),['-i','output/video.mp4','-hide_banner'],{stdio:['ignore','pipe','pipe']})}catch(e){console.log((e.stderr||'').toString())}"
```

You should see a `Video: h264 ... yuv420p ... 540x960` stream with a non-zero
duration.

## Project layout

```
src/
  cli.js                     CLI entry point / argument parsing
  pipeline.js                render -> post-process -> encode orchestration
  encoder.js                 ffmpeg-static spawn + MJPEG stdin streaming (mp4/gif/png)
  render/
    scene-placeholder.js     minimal original animated scene
test/
  encoder.test.js            encodes + probes a real MP4, checks the GIF path
  pipeline.test.js           frame-count / callback-contract assertions
output/                      generated videos (sample.mp4 committed later)
```

## How it works

1. `pipeline.js` creates an offscreen node-canvas at the requested resolution.
2. For each frame it calls `renderFrame(ctx, canvas, i, total, t)` where `t` is
   the normalized timeline position in `[0, 1]`, then optionally runs a
   `postProcess(imageData, params)` pass on the raw pixels.
3. Each frame is converted to a JPEG buffer and streamed to ffmpeg over stdin as
   an MJPEG stream (`image2pipe`), avoiding thousands of temp PNGs.
4. ffmpeg encodes H.264 with `-pix_fmt yuv420p` and `-movflags +faststart` for
   broad playability.

## Test

```bash
npm test
```

Runs the built-in Node test runner (`node --test`). The encoder test actually
encodes ~12 synthetic frames to a temp MP4 inside the repo, probes it with the
ffmpeg binary, asserts an h264/yuv420p stream with the right dimensions and a
non-zero duration, then deletes the temp file.

## License

MIT
