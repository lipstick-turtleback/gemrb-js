# Rendering pipeline and SDL proxy — performance audit (2026-12-19)

Owner request: recheck the whole rendering pipeline and the SDL shim for performance
bottlenecks. This report is written before any fix (AGENTS.md rule 20). The maintained
rules stay on [rendering](../../mechanics/presentation/rendering.md) and
[SDL compatibility](../../mechanics/runtime/sdl-compatibility.md).

## Method

- **Live probe.** BG2:EE in the dev host (`?game=/game&chargen=0`, area AR0602 with 36
  actors), `?shader=off`, Chrome in the desktop app's browser pane, ANGLE Metal on an
  Apple M4, DPR 2, a 1024×768 frame. Inspection only, through the page's own objects: the
  game canvas's WebGL2 context was wrapped to count every GL entry point per frame, rAF
  callbacks and `eng.updateGameLoop` were timed, `__grbDraw()` was timed with and without
  `gl.finish()`, and `performance.memory` was sampled. All wrappers were removed afterwards.
- **Static read.** `packages/sdl/src/render/webgl.js` (the WebGL2 backend and its command
  queue), `SDL_render.js` (`SDL_RenderCopyEx`, `SDL_RenderFillRects`, `pixelClip`),
  `SDL_blendmode.js`, the host frame loop (`apps/game/main.js` `frameBody`/`drawWorld`) and
  `apps/game/shader-post.js`.
- **Limits.** The browser pane gives no heap snapshot or CPU profile, so heap retention
  (PERF-6) is measured but not attributed. The `EXT_disjoint_timer_query_webgl2` timings
  were not plausible under ANGLE Metal (38 ms median at about 45 frames/s), so GPU cost
  is judged from `gl.finish()` drains instead.

## Measurements (per world frame, steady state)

| quantity                       | value                                                              |
| ------------------------------ | ------------------------------------------------------------------ |
| JS per drawn frame             | median 2.7 ms, p90 3.6 ms                                          |
| engine tick (15/s)             | median 4.5 ms, p90 5.1 ms, max 15 ms                               |
| GPU drain after one world draw | ~0 ms (`gl.finish()` right after `__grbDraw()`, 40 samples)        |
| GC-shaped spikes               | 22–42 ms, roughly one every 5–8 s once warm                        |
| JS heap                        | plateau 519–557 MB over 20 s (no growth); 20–40 MB churn per cycle |
| `drawArrays`                   | 321–340                                                            |
| `bindTexture`                  | 267–280                                                            |
| queue flushes (`runQueue`)     | 22–25 (`useProgram` + 3 uniforms each)                             |
| `bufferData`                   | 65–76 (3 per flush), ~140 KB of vertex data                        |
| `blendFuncSeparate` / `…Eq…`   | 96–106 each, with 134 `enable` calls                               |
| `bindFramebuffer`              | 24–28                                                              |
| texture uploads                | ~3.5 KB (`texSubImage2D` ≈ 1/frame)                                |
| GPU sync points                | none (no `getError`, `readPixels`, `getParameter` per frame)       |

Back-to-back `__grbDraw()` calls took 9–16 ms each, but that is Chrome throttling the
command buffer when nothing yields. With one draw per animation frame, JS takes 2 ms and
the GPU drain is ~0.

## Findings

| id     | sev  | where                                            | finding                                                                                                                                                                                                                                                                                                                                                                      |
| ------ | ---- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PERF-1 | P3   | `SDL_render.js` `SDL_RenderCopyEx`, `pixelClip`  | Every copy allocates about 8 short-lived objects (`full`, the intersected `src`, the viewport, `px()`'s point, `dst`, `mod`, the size, `pixelClip`'s spread copy and result). At ~340 copies a frame that is ~2 700 objects a frame. That is one of the churn sources behind the 22–42 ms GC spikes, the only visible hitch measured. SDL itself allocates nothing per copy. |
| PERF-2 | P4   | `render/webgl.js` `begin`                        | A new command clones its clip (`{ ...clip }`), and the clip it is given is already a fresh object from `pixelClip`. That is a second allocation per command.                                                                                                                                                                                                                 |
| PERF-3 | P4   | `render/webgl.js` `runQueue`                     | Each flush uploads three separate buffers with `bufferData`, which reallocates GPU storage (65–76 calls, ~140 KB a frame). SDL's GLES2 renderer uploads one vertex buffer per flush (`GLES2_RunCommandQueue`). One interleaved, grow-only buffer updated with `bufferSubData` matches SDL and saves two thirds of the calls.                                                 |
| PERF-4 | P5   | `render/webgl.js` `runQueue`, `blend`, `scissor` | Bound state is forgotten at every flush: blend factors, the blend enable, scissor enable, program and uniforms are re-sent 22–25 times a frame even when unchanged. SDL tracks its draw state across commands (`GLES2_SetupCopy` / `data->drawstate`). A backend-level state cache removes about 200 redundant calls a frame.                                                |
| PERF-5 | info | world draw                                       | Draws barely merge (321 draws for 267 texture binds), because each TIS tile and BAM frame is its own SDL texture. That is SDL semantics; an atlas would be a deviation (rule 23) and is not needed, since submission is ~2 ms and the GPU is idle.                                                                                                                           |
| PERF-6 | P4   | engine resource caches (unattributed)            | The JS heap holds ~530 MB in one area. It is stable, so not a leak, but a big old generation makes every major GC longer. Candidates: decoded CPU-side pixel copies kept after the GPU upload (SDL frees a surface's pixels once a texture is made, unless the caller keeps the surface), and per-area caches. Needs a heap snapshot outside the pane.                       |
| PERF-7 | info | `apps/game/shader-post.js`                       | The post chain costs one 1024×768 canvas-to-texture copy plus its passes per frame. FSR keeps a 60 fps median with p95 17.2 ms. NNEDI3 keeps a 60 fps median, but p95 is 33 ms on the M4: it is correctly labelled high-end.                                                                                                                                                 |
| PERF-8 | info | engine tick                                      | A tick takes 4.5 ms median at 15 ticks a second (max 15 ms). It fits inside a 60 fps frame. Not a bottleneck in this area; AI-heavy areas were not probed.                                                                                                                                                                                                                   |

## Recommendation

The pipeline is not GPU- or submission-bound at 1024×768. The one visible cost is GC
pauses. In order:

1. **PERF-1 + PERF-2:** remove the per-copy allocations in the proxy (reused scratch
   rects, a clip that is only copied when it changes). SDL-faithful, local to
   `@grb/sdl`, provable with an allocation-count test.
2. **PERF-3 + PERF-4:** one interleaved vertex buffer per flush and a GL state cache in the
   WebGL2 backend. This is closer to SDL's GLES2 renderer than the current code, with
   identical pixels, provable with the existing backend tests plus call counts.
3. **PERF-6:** attribute the 530 MB with a heap snapshot (Chrome DevTools or
   `node --heapsnapshot-signal` on a headless boot) before changing any cache. Per rule 19,
   assume retention until proven otherwise.

## Follow-up — PERF-1…4 landed (r2181)

[decisions](../../decisions.md) Round 89 · pins: `packages/sdl/test/r2181-webgl-queue-perf.test.js`.

- **Fixes.** `SDL_RenderCopyEx` and `pixelClip` write per-renderer scratch rects; the
  backend's commands are pooled; each flush uploads one 20-byte interleaved vertex buffer
  from an 8-buffer ring (`bufferSubData` once a slot is sized), as
  `GLES2_RunCommandQueue` does; and the backend caches the GL state it last sent, dropping
  the cache on a context shared through `opts.gl` and on a deleted texture or framebuffer
  name.
- **GL calls, live in AR0602 (same probe as above).** Vertex uploads went from 65–76
  `bufferData` to 20–25 `bufferSubData` (0–1 `bufferData`) for the same ~138 KB; `enable`
  from 134 to 1; `useProgram` from 22–25 to 0. Blend (94), `viewport`/`uniform2f` (22) and
  `bindFramebuffer` (24) remain: those are real changes between render targets and blend
  modes, not re-sends.
- **GC, A/B in one session (30 s each, pane visible).** The old proxy churned 106.8 MB/s
  (182 heap drops over 1 MB, p95 frame 21.4 ms, 3 frames over 30 ms); the new proxy
  churned 101.7 MB/s (163 drops, p95 21.6 ms, 3 frames over 30 ms).
- **Correction to PERF-1.** The proxy's per-copy objects were real but only about 5% of
  the churn. The ~100 MB/s comes from elsewhere — engine-side per-frame or per-tick
  allocation — and is not attributed yet. PERF-6's heap snapshot should become an
  allocation profile (allocation sampling on a headless boot) before any further GC work.
