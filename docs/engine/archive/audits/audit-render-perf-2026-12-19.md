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

## Allocation profile — where the remaining churn comes from (r2182)

[decisions](../../decisions.md) Round 90. Answers PERF-6's question about the GC churn
(not its heap retention, which is stable and still unattributed).

### Method

- **Live split (browser pane, AR0602, `?shader=off`).** The host loop was paused with
  `grbDebug.pause()` and each part driven alone from `requestAnimationFrame`, while
  `performance.memory` was sampled (MB/s of heap growth). Results: normal frame loop 92,
  idle 0.3, world draw only 42 (on a frozen world), ticks only 2.5, draw plus ticks 80, and
  the HUD at 1.7 for 10 refreshes a second (an earlier 20 MB/s reading did not reproduce)
  plus 2.8 for `drawWindows` every frame. Heap-size sampling misses every young-generation
  collection between two samples, so these figures rank the parts but undercount them.
- **Sampling heap profile (headless).** A throwaway probe (`grb-tmp/alloc-probe/`, rule 16) boots BG2:EE as `tools/chu-live.mjs` does, enters AR0602 with three party members and
  the host's own HUD stack (`openHudCanvas`), and runs the host's `drawWorld` steps
  (`GameControl.willDraw`, `drawSelf`, the scaled blit, `WindowManager.drawWindows`) with a
  clock it advances. The SDL backend is a no-op stub, because the software reference
  rasterizer allocates per pixel and the browser never runs it; with it, a frame read as
  370 MB. Allocation is sampled every 4 KB through `node:inspector`
  (`HeapProfiler.startSampling`, objects freed by minor and major GCs included), after 240
  warm-up frames, under `mem:guard` (peak RSS 505 MB).

### Results (bytes allocated, per call)

| phase                             | per call | time    |
| --------------------------------- | -------- | ------- |
| world frame, frozen world         | 2.99 MB  | 2.7 ms  |
| world frame with a tick every 4th | 4.21 MB  | 4.6 ms  |
| HUD refresh (`hudCanvas.refresh`) | 41 KB    | 0.09 ms |
| `drawWindows` with clean windows  | 16 KB    | 0.01 ms |

At 60 frames and 15 ticks a second that is roughly 250 MB/s of short-lived objects, which
is the GC load behind the 22–42 ms pauses.

| id    | sev | site                                                                                                               | per frame                                           | what allocates                                                                                                                                                           | oracle                                                                                                                                                                                       |
| ----- | --- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ALC-1 | P3  | `core/FogRenderer.js` `drawVisibleCell`, `drawExploredCell`, `drawFogCellVertices`, `drawFogSmoothing`, `FogPoint` | 0.93 MB (of `drawFog`'s 1.54 MB)                    | Per fog cell: two closures and an `{x, y}` per neighbour test, a screen point, a new `baseColor`, and 12 new `Color` objects assigned over the reused `fogColors` array. | `fogVertices(24)` and `fogColors(12)` are member vectors written in place (`FogRenderer.cpp:40–41, 217–218`): no allocation per cell.                                                        |
| ALC-2 | P3  | `packages/sdl/src/SDL_render.js` `SDL_RenderGeometryRaw`                                                           | 0.61 MB                                             | Per call (one per fog cell): `Array.from(indices).slice(…)`, a new `Float32Array` and `Uint8Array`, and a 4-element temporary array per vertex for `col.set`.            | SDL copies into its own command-queue vertex storage (`SDL_RenderGeometryRaw` → `QueueCmdGeometry`); nothing per vertex.                                                                     |
| ALC-3 | P3  | `core/Sprite2D.js` `setPalette` via `Video.blitGameSpriteWithPalette`                                              | 0.70 MB                                             | Every paletted actor blit copies the palette (`pal.copy()`: 256 new `Color`s plus their array) and copies it again when it restores the old one.                         | Upstream copies too (`Sprite2D.cpp:110–111`, `MakeHolder<Palette>(*pal)`; `Video.cpp:207–211` restores), but a C++ copy is one 1 KB block. The port's cost is its 257-object representation. |
| ALC-4 | P3  | `core/Map.js` `exploreMapChunk` (from `updateFog`, each tick)                                                      | ~3.2 MB a tick (0.79 MB a frame at 4 frames a tick) | Each visibility-ray sample allocates a `Point` (`pos.add(…)`) and a `FogPoint`: perimeter × range × actors per tick.                                                     | `tile` and `fogTile` are locals declared once and reassigned (`Map.cpp:3034–3051`): no allocation.                                                                                           |
| ALC-5 | P5  | `Region`/`intersect`, `Video.clippedDrawingRect`, `BasePoint`/`Size`, `Door.hitTest`, `MurmurHash.feed`            | ~0.4 MB together                                    | Rects and points built per blit and per hit test.                                                                                                                        | Value types on the C++ stack. Spread thin; only worth doing after ALC-1…4.                                                                                                                   |

The HUD is not a source: about 41 KB per refresh (portrait flag text and level-up checks,
`PortraitWindow.refresh`) and 16 KB per frame for clean windows.

### Recommendation

ALC-1, ALC-2 and ALC-4 are allocation the oracle does not do, and can be removed without
changing behaviour: write into the existing `fogColors` objects, pass neighbour coordinates
as numbers, give `SDL_RenderGeometryRaw` grow-only scratch arrays like the WebGL queue, and
reuse a scratch `Point`/`FogPoint` across ray samples. Together they cover about 2.3 MB of
the 3.0 MB frozen frame and most of each tick. ALC-3 needs a design choice first: upstream's
copy semantics stay, but the copy should become one typed-array copy rather than 257
objects, which touches `Palette`'s representation and its consumers (texture cache keys,
`version`).

## Follow-up — ALC-1…4 landed (r2190)

[decisions](../../decisions.md) Round 92 · pins: `packages/engine/test/r2190-alloc-reuse.test.js`
(each mutation-checked: putting the allocation back fails its test).

- **ALC-1.** `FogRenderer` keeps one scratch cell, neighbour probe and screen point, calls
  the neighbour test directly instead of through a closure per cell, and writes the 12
  `fogColors` entries in place (`FogRenderer.cpp:70, 218, 270`).
- **ALC-2.** `SDL_RenderGeometryRaw` fills grow-only scratch arrays on the renderer, reads
  the index list in place and writes colours without a temporary per vertex.
- **ALC-3.** `Palette.copy()` builds its 256 entries once and carries the version; the old
  path also built and hashed a default set first, so each copy made 512 colours and a
  hash. `SDL_SetPaletteColors` copies into the palette's existing slots. The copy itself
  stays (upstream copies too, `Sprite2D.cpp:110–111`), at about 330 KB a frame: making it one
  typed-array copy would change `Palette`'s representation, which 544 call sites read
  directly. That residual was ALC-6, fixed in r2186 (below).
- **ALC-4.** `exploreMapChunk` reassigns one `tile` and one `fogTile` per sample
  (`Map.cpp:3034–3050`), with the `FogPoint(SearchmapPoint)` arithmetic written out
  (truncating, so negative samples near an edge land where they did).

| measurement (same probe as above)     | before                     | after                    |
| ------------------------------------- | -------------------------- | ------------------------ |
| frozen world frame, headless          | 2.99 MB, 2.7 ms            | 1.23 MB, 1.5 ms          |
| world frame with a tick every 4th     | 4.21 MB, 4.6 ms            | 1.64 MB, 2.6 ms          |
| live churn, A/B in one session (30 s) | 101.7 MB/s, 164 heap drops | 64.2 MB/s, 84 heap drops |
| live frames over 30 ms (30 s)         | 5 (max 53 ms)              | 4 (max 42 ms)            |
| live p95 frame time                   | 23.7 ms                    | 24.3 ms                  |

GC load roughly halved. The p95 frame time did not move: at this load the occasional long
frame is not GC-bound, and the remaining churn is spread thin (ALC-5's rects and points, the
palette copy, `Door.hitTest`, `MurmurHash.feed`).

## Follow-up — ALC-6 landed (r2186)

[decisions](../../decisions.md) Round 93 · pins: `packages/engine/test/r2186-palette-block.test.js`
(mutation-checked).

`Palette` now stores what upstream stores, one `std::array<Color, 256>` (`Palette.h:34, 73`): a
1024-byte `rgba` block, r g b a per entry. `copy()` is one `slice()`, `ColorData()` returns the
block (`Palette.cpp:68–71`), and `SDL_SetPaletteColors` reads it as the `const SDL_Color*` GemRB
hands it (`SDLSurfaceSprite2D.cpp:247`). `colors` stays an array of `Color` for its readers;
each entry's r/g/b/a read and write the block, built on first read and frozen so a whole-entry
replacement throws instead of detaching. `ShadePalette` shades from the block into one reused
buffer, as upstream shades into a stack array (`SDLSurfaceSprite2D.cpp:163–188`); before, it
read the fresh copy's entries one by one, and a first version of this change made that build 256
entry views per tinted blit (caught by the profile, pinned).

Correction: "544 call sites" above counted every `.colors` property in the tree. Palette readers
are 20 engine files, and only two wrote whole palette entries.

| measurement (same probe)          | after ALC-1…4 | after ALC-6 |
| --------------------------------- | ------------- | ----------- |
| frozen world frame, headless      | 1.23 MB       | 0.84 MB     |
| world frame with a tick every 4th | 1.64 MB       | 1.34 MB     |
| palette copies per frame          | about 330 KB  | about 4 KB  |

What remains in a frame is ALC-5's rects and points, `Door.hitTest`, the ACM decoder's sample
slices and the version hash.

## ALC-5 broken down — site list before the fix (r2187)

Method: the Round 90 sampling heap profile, frozen AR0602 frame after r2186 (0.84 MB a frame),
grouped by allocating function and its two callers. Every site is a value upstream keeps on
the C++ stack, passes by value, or keeps in a register.

| site | port location                                              | KB/frame | what it allocates                                                            | oracle                                                         |
| ---- | ---------------------------------------------------------- | -------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A5-1 | `Polygon.pointIn` (door hover via `TileMap.getDoor`)       | ~93      | two `Point`s and a `find` closure per call                                   | `Polygon.cpp:121–136` (`Point relative` on the stack)          |
| A5-2 | `Video.clippedDrawingRect`                                 | ~80      | a buffer `Region` plus one `Region` per `intersect` (3 objects each)         | `Video.cpp:54–69` (returns by value)                           |
| A5-3 | `Video.blitGameSprite`                                     | ~60      | `srect`, `drect` (6 objects) and a default `new Color()` tint                | `SDLVideo.cpp:376–381`, `Video.h:156` (`Color tint = Color()`) |
| A5-4 | `SDLVideo.blitSpriteClipped`                               | ~50      | two `Region` copies of `src` used only for the trim test                     | `SDLVideo.cpp:406–483` (`Region src`, `originalSrc` by value)  |
| A5-5 | `SDL20Video` `RectFromRegion` in `blitSpriteNativeClipped` | ~45      | two `SDL_Rect` objects per native blit                                       | `SDL20Video.cpp:384–441` (stack `SDL_Rect`)                    |
| A5-6 | `TileOverlay.draw`                                         | ~45      | a `Point` per tile                                                           | `TileOverlay.cpp:46` (`Point p` on the stack)                  |
| A5-7 | `MurmurHash3_32.feed` (palette `updateVersion`)            | ~40      | a boxed number per feed: the uint32 `state` exceeds V8's small-integer range | `MurmurHash.cpp:27–37` (a `uint32_t` member)                   |

Smaller sites, left as they are (each under 11 KB a frame): `AreaAnimation.drawingRegion`,
`Actor.updateDrawingRegion`, `FogRenderer.fillFog`, `View.draw`'s `setScreenClip`.

Not ALC-5: the ACM decoder's sample slices (audio, ~130 KB, outside the frame path) and
`resetStats`/`GameData.svc` during ticks.

## Follow-up — ALC-5 landed (r2187)

[decisions](../../decisions.md) Round 94 · pins: `packages/engine/test/r2187-blit-stack-values.test.js`
(each mutation-checked; the allocation pins measure with the sampling heap profiler).

- **A5-1 fixed.** `Polygon.pointIn` uses locals and an index loop (`Polygon.cpp:121–136`).
- **A5-2 fixed.** `clippedDrawingRect` folds its three intersections into numbers and fills an
  optional output Region; the result is unchanged against the chained `Intersect` on 500 random cases.
- **A5-3 fixed.** `blitGameSprite` refills the driver's `blitRects`; the `Color tint = Color()`
  default is one frozen `NO_TINT` (drivers copy a tint they keep, `SDLSurfaceSprite2D.js:303`).
- **A5-4 fixed.** `SDLVideo.blitSpriteClipped` runs the trim test on two numbers and passes the
  caller's src on, which is what `originalSrc` was (`SDLVideo.cpp:417`).
- **A5-5 fixed.** `blitSpriteNativeClipped` fills the driver's two `SDL_Rect`s; `SDL_RenderCopyEx`
  and `SDL_RenderFillRect` copy rect values, so nothing keeps them.
- **A5-6 fixed.** `TileOverlay.draw` refills one Point per draw.
- **A5-7 disproven.** Measured directly, a warm `MurmurHash3_32.feed` allocates nothing, in the old
  form too. The ~40 KB in the profile is interpreter boxing of intermediate uint32 values before the
  JIT optimizes `feed`. A `Uint32Array` state was tried and reverted: it allocated more per hasher
  (519 KB against 119 KB over 2000 palette hashes) and did not remove the cold boxing.

| measurement (same probe)            | after ALC-6              | after ALC-5              |
| ----------------------------------- | ------------------------ | ------------------------ |
| frozen world frame, headless        | 0.84 MB, 1.41 ms         | 0.39 MB, 1.16 ms         |
| world frame with a tick every 4th   | 1.33 MB, 2.56 ms         | 0.83 MB, 2.23 ms         |
| live churn, 15 s visible, 40 actors | 47.1 MB/s, 28 heap drops | 35.5 MB/s, 17 heap drops |
| live p95 frame time                 | 24.8 ms                  | 25.2 ms                  |

The live rows are one run each, not an A/B in one session. Across ALC-1…6 a frozen frame went
from 2.99 MB to 0.39 MB. The p95 frame time has not moved at any step: the long frames at this
load are not garbage collection. What a frame still allocates is spread thin: the cold-hash boxing,
`AreaAnimation.drawingRegion`, `Actor.updateDrawingRegion`, `fillViewRects`'s argument array.
