# BG2 renderer migration: PixiJS v8

> **Historical (r2324).** The separate Pixi and canvas-2D drivers this plan describes were
> retired; the game draws only through GemRB's ported SDL driver on `@grb/sdl`, whose
> renderers are WebGL2 (default), PixiJS (`&sdl=pixi`) and software. See
> [`mechanics/runtime/sdl-compatibility.md`](../mechanics/runtime/sdl-compatibility.md) and the
> [retirement audit](audits/audit-host-input-drivers-2026-12-12.md). The text below is kept as a record.

Status: **verified against this repository (2026-11-28) — phases 1–2 in scope; higher-level
scene-graph phases (5–10) are future work for the host layer.** The original plan text
follows the verification section, verbatim.

---

## Verification against this repository (2026-11-28)

The plan was written as a general implementation specification ("not a repository
audit"). This section maps it onto the actual GemRB.js code so its names and seams
are not invented twice. Verdict: **the plan is adoptable as written**, with these
concretizations:

### The "SDL substitute" seam already exists — it is the engine `Video` driver bag

- The engine owns everything the plan's §3 assigns to it: buffer stack, stencil
  buffer, screen clip and the `BlitGameSprite`/`BlitSpriteClipped` flag
  bookkeeping live platform-free in
  [`packages/engine/src/core/Video/Video.js`](../../../packages/engine/src/core/Video/Video.js)
  (mirrors `Video.h:57–125`, `SDLVideo.cpp:368–482`).
- A host driver supplies only the SDL20VideoDriver native half as a services bag:
  `newVideoBuffer`, `createDriverDisplay`, `createSprite`,
  `blitSpriteNativeClipped` (the `BlitRGBA.glsl`/`RenderCopyShaded` copy),
  `blitVideoBuffer`, `draw{Rect,Line,Lines,Point,Points,Polygon,Ellipse,Circle}Imp`,
  `swapBuffersImp`, `getScreenshot`, `getMilliseconds`, `pollEvents`, `wait`.
- The current browser driver is
  `packages/platform-web/src/canvas-video.js` (since deleted)
  (`createCanvasVideo(canvas)`) — it **is** the plan's "Canvas reference backend".
  The Pixi renderer is therefore not a new architecture: it is a **second driver
  implementing the same services bag** (`createPixiVideo(canvas)` in
  `packages/platform-web/src/pixi-video.js`), selectable at boot, with Canvas kept
  as the reference until parity (plan §1 constraint).
- apps/game's world drawing already flows through the driver:
  `apps/game/main.js` `drawWorld()` → `map.drawMap(...)` → engine `VideoDriver`
  blits (terrain, actors, effects, fog via `FogRenderer`). A faithful driver
  swap picks all of it up without host changes.

### Corrections / concretizations of plan claims

| Plan item                                                                | Actual repo fact                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §2 audit "identify the current render entry point"                       | `apps/game/main.js` owns the rAF loop (`frame()`), simulation ticks, camera (`vp`), and calls `map.drawMap(gc.viewport, fogRenderer, dflags)`. No PixiJS anywhere today.                                                                                                                                          |
| §3 "renderer boundary" file list                                         | Mapped onto `packages/platform-web/src/pixi-video.js` (driver) + the existing engine `Video`. No `Renderer.js`/`AreaRenderer.js` split needed at the driver level — the engine's `Map.drawMap` already produces the ordered blit stream.                                                                          |
| §4 "use the low-level renderer because the engine already owns its loop" | Correct: `Video.swapBuffers` (`Video.cpp:121–146`) drives frame pacing; the driver must never install a Ticker.                                                                                                                                                                                                   |
| §6 terrain compositor                                                    | Already exists **in the engine**: `Map.drawMap` blits WED/TIS tiles through the driver each frame. Chunk-cached terrain upload is a later optimization behind the same blit stream, not a prerequisite.                                                                                                           |
| §7 BAM frames / anchors                                                  | The engine already computes frame placement (`spr.Frame.x/y` center offsets, `renderFlags` mirror bits are applied in `Video.blitSpriteClipped`). The driver receives final `src`/`dst`/flags — no per-actor scene containers required for parity; that is the plan's own §5–§10 host-side scene graph, deferred. |
| §9 WED occlusion                                                         | Ported already as engine drawing (walls clip sprites through the stencil-buffer path: `Video.setStencilBuffer` + `BlitFlags.STENCIL_*`). The Pixi driver must reproduce the canvas driver's scratch+mask behavior, not reinvent polygon logic.                                                                    |
| §11 camera math                                                          | The engine's `GameControl` viewport (clamped by `moveViewportTo`) is authoritative; the driver never transforms coordinates beyond buffer origin/rect, exactly like `SDL20VideoDriver`.                                                                                                                           |
| §14 milestone table                                                      | Phase 0 (audit) = this section. Phase 1 = `createPixiVideo` + boot-time backend selection in `apps/game/main.js` (`?video=pixi`). Phases 2–8 map onto driver fidelity increments (blend/stencil/shading parity), not new host subsystems.                                                                         |

### Known driver-behavior facts to preserve (from `canvas-video.js`)

- Deviations already recorded there and inherited: `SRC`/`DST` blends draw
  additively (no canvas/GL composite), brightness/contrast fixed at 1.0, dither
  parity uses top-left screen coordinates, browser `pollEvents` is a no-op
  (DOM listeners own input, decisions.md r1193), engine-side `wait` is a no-op
  because rAF paces frames.
- Sprite pixels arrive as RGBA bytes (or paletted 8-bit with `fmt.palette`, or an
  already-decoded canvas/ImageBitmap). GPU upload happens per unique
  (sprite, palette-version) pair; shaded variants (GREY/SEPIA) are CPU-composited
  (`shadeRGBA`) and cached — the plan's §8 phase-one palette strategy already
  matches this shape.
- `getScreenshot` must read back a buffer region as RGBA (`SDL20Video.cpp:732–754`).

### Definition of done for the driver phase in this repo

Same as plan §16, with these checkable gates: `npm test` green including new
headless unit tests for the flag→Pixi mapping laws (blend modes, tint/alpha,
mirror placement, stencil keep-mask); `GRB_TEST_EE=1 npm test` green (real BG2:EE
render paths exercise the driver only in-browser, so parity screenshots are
recorded manually via `?video=pixi` vs default); `npm run build:web` bundles the
new driver; Canvas remains the default backend.

---

## Original plan (verbatim)

# BG2 renderer migration: PixiJS v8

## 1. Objective and scope

Replace the existing Canvas world renderer incrementally with a GPU-accelerated PixiJS renderer. Preserve the existing Infinity Engine implementation, original assets, gameplay semantics and HTML/CSS interface. Prefer ordinary PixiJS sprites and containers over custom GPU infrastructure. WebGL2 is the production baseline; WebGPU is optional after parity.

This is an implementation specification, not a repository audit. Adapt proposed names and interfaces to the existing code. Do not rewrite working subsystems merely to match this document.

### Non-negotiable constraints

- Vanilla JavaScript, existing build system, one new major dependency: `pixi.js` v8, pinned to a tested version.
- Game state, scripting, combat, AI, pathfinding, resource parsing, animation timing, visibility and input semantics remain engine-owned.
- Inventory, dialogs, trading, character sheets and game log remain HTML/CSS. No PixiJS UI rewrite.
- Original TIS/WED/ARE/BAM/PVRZ resources and their metadata remain authoritative.
- Preserve Canvas as a selectable reference backend until visual and functional parity is established.
- No new ECS, physics framework, game framework, worker architecture or custom batching unless measured need justifies it.

## 2. First task: audit existing implementation

Before modifying code, identify the current render entry point, game loop, camera coordinates, resource cache, BAM frame representation, terrain compositor, draw-order rules, WED occlusion, fog, lighting, hit testing and area lifecycle. Record existing supported features and known defects separately. Capture screenshots and performance baselines in representative indoor, outdoor and combat scenes. Identify where the renderer currently mutates gameplay state; preserve behavior while moving such mutations into the engine.

Deliver an integration map of actual files and functions. Do not invent parallel resource decoders or duplicate existing caches.

## 3. Architecture and ownership

```text
Original resources -> existing resource manager / decoders
                              |
Existing game simulation -> visual state (read-only)
                              |
                       renderer boundary
                        /             \
                 Canvas reference    PixiJS
                                      |
                                 WebGL2 / WebGPU

Existing game simulation <-> HTML/CSS UI and input controller
```

Only renderer modules import PixiJS. The engine exposes existing state or lightweight visual descriptors; it never stores PixiJS objects. Avoid deep-copying state each frame. GPU resource handles and scene objects belong to the renderer. The UI issues existing engine commands.

Suggested files (merge with existing structure): `Renderer.js`, `PixiRenderer.js`, `TextureCache.js`, `AreaRenderer.js`, `ActorRenderer.js`, `OcclusionRenderer.js`, `FogRenderer.js`, `EffectRenderer.js`. Split further only when necessary. Do not wrap every PixiJS primitive.

### Renderer contract

```js
// Illustrative interface, adapt to current engine conventions.
await renderer.init(canvas, options);
await renderer.loadArea(area, resources);
renderer.render(state, camera, interpolation);
renderer.resize(width, height);
renderer.screenToWorld(x, y);
renderer.worldToScreen(x, y);
renderer.getStats();
renderer.unloadArea();
renderer.destroy();
```

Area loading must support cancellation or generation tokens so late asynchronous results cannot attach to a different area. Define ownership and error behavior for every lifecycle method. Backend switching recreates renderer resources; never transfer GPU handles between contexts.

## 4. Initialize PixiJS and integrate the loop

Install `pixi.js@8` and commit the lockfile. Use the low-level renderer because the engine already owns its loop. Verify exact API signatures against the pinned release.

```js
import { autoDetectRenderer, Container } from "pixi.js";

const gpu = await autoDetectRenderer({
  canvas,
  preference: "webgl",
  preferredWebGLVersion: 2,
  width: canvas.clientWidth,
  height: canvas.clientHeight,
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  autoDensity: true,
  antialias: false,
  backgroundAlpha: 1,
  background: 0x000000,
});
const stage = new Container();
const world = new Container({ isRenderGroup: true });
stage.eventMode = "none";
stage.interactiveChildren = false;
stage.addChild(world);
// Called by the existing render loop, not a second ticker:
gpu.render({ container: stage });
```

Verify the actual selected backend and expose it in diagnostics. Handle initialization failure with a clear error or the existing Canvas fallback (a fresh canvas may be needed because contexts cannot be freely switched on the same element). Preserve existing simulation ticks, pause behavior, animation clocks and interpolation. Rendering must not advance combat or scripts. Use ResizeObserver or existing resize logic; keep logical CSS dimensions separate from framebuffer resolution. Rebuild GPU resources after context loss if required; preserve simulation state.

## 5. Scene organization and ordering

Use one camera-transformed world container and a separate screen-space overlay. Suggested world passes, back to front:

| Pass                | Contents                                                               |
| ------------------- | ---------------------------------------------------------------------- |
| Static terrain      | Cached background chunks                                               |
| Animated terrain    | Water, lava, mutable WED overlays                                      |
| Ground effects      | Selection circles, decals and appropriate spell areas                  |
| Ordered world       | Actors, equipment, objects, doors, shadows and depth-sensitive effects |
| Above-world effects | Only effects explicitly above the world                                |
| Fog                 | Explored/unexplored visualization                                      |
| Screen overlay      | Selection rectangle and debug graphics, outside world transform        |

These are organizational defaults, not universal Infinity Engine ordering rules. Preserve existing per-object draw priorities, wall clipping, corpse ordering, equipment layering and effect semantics. Use a deterministic tie-breaker for equal depths. Sort by ground origin, not sprite bounds. Re-sort only when necessary; initially ordinary `sortableChildren` and `zIndex` are sufficient where they reproduce the existing order.

## 6. Terrain: reuse the existing compositor

Start with the existing Canvas terrain compositor, invoked at area load rather than each frame. Produce static 1024x1024 chunks (configurable; 512 is a useful alternative). Upload each as a texture and display it with a persistent sprite. Use actual edge dimensions where convenient. Keep animated tiles, door-dependent imagery and other mutable regions out of static chunks, or invalidate only affected chunks.

```js
const surface = new OffscreenCanvas(width, height);
// Existing compositor draws the static region into surface.
const texture = Texture.from(surface);
texture.source.scaleMode = "nearest";
const sprite = new Sprite(texture);
sprite.position.set(chunk.x, chunk.y);
terrain.addChild(sprite);
```

Provide a regular canvas fallback if OffscreenCanvas is unavailable. Do not use one enormous texture for the entire area. Respect device texture limits. Cull chunks by camera bounds with a small margin. Preload nearby chunks if streaming becomes necessary. Avoid uploading on camera movement. Check seams at fractional zoom, transparency and WED overlay composition. Existing BAM V2/PVRZ pages may be reused when the decoded format and sampling semantics permit it.

RGBA8 memory is width × height × 4 bytes, excluding CPU copies, padding and mipmaps. A 1024-square chunk is 4 MiB; a 2048-square atlas is 16 MiB. A 5120×3840 area is 75 MiB unpadded or 80 MiB with twenty full 1024-square chunks. Measure whether chunk caching or shared tile atlases use less memory for actual areas.

## 7. BAM frames, actors and equipment

Maintain persistent actor containers keyed by stable engine IDs. A container sits at the actor ground origin; body, weapon, shield, helmet and local effects are child sprites where appropriate. Their order must follow existing animation-type and direction rules. Keep shadows separate when original ordering requires it.

The engine selects sequence, direction and frame. Do not use AnimatedSprite as an independent gameplay clock. Preserve signed BAM center offsets, frame dimensions, mirror flags and original palette metadata.

```js
view.position.set(actor.x, actor.y);
view.zIndex = actor.y; // Replace with existing depth key if richer.
view.body.texture = frame.texture;
view.body.anchor.set(0, 0);
view.body.scale.x = frame.mirrored ? -1 : 1;
view.body.position.set(frame.mirrored ? frame.centerX : -frame.centerX, -frame.centerY);
```

The example assumes untrimmed textures, continuous coordinates and center offsets measured from the unmirrored top-left. Verify pixel-center conventions and mirrored offsets against existing decoded frames; do not apply mirroring twice. Test changing frame dimensions, all directions, equipment, attacks, casting, death and pause. Avoid generic bottom-center anchors. Update textures only when the selected frame changes. Create views on entry, remove on departure; never recreate all sprites per frame. Destroy views without destroying shared textures.

## 8. Texture atlases and palettes

Initially reuse existing decoded RGBA images and cache textures. Then pack related frames into 2048-square atlas pages, using simple shelf packing or existing packing utilities. Use 2-pixel padding, no rotation or trimming initially, nearest filtering and no mipmaps. If linear filtering is enabled, extrude border pixels to prevent bleeding. Respect GPU limits and split oversized pages.

```js
import { Texture, Rectangle } from "pixi.js";
const frameTexture = new Texture({
  source: atlas.source,
  frame: new Rectangle(x, y, width, height),
});
```

Frame textures share their atlas source. Upload pages once, preferably before first use; animation changes only the texture view. Reuse original PVRZ pages where possible. Cache keys include resource identity, palette variant, decode options and relevant resource revision. Avoid per-frame pixel conversion or texture creation.

### Palette strategy

Phase one: preserve existing CPU palette replacement, including transparency, false-color ranges and shadow semantics. Cache recolored frames or pages. Generate variants only when needed. Phase two, only if profiling demonstrates memory or recoloring pressure: indexed textures plus palette lookup shaders. Use nearest sampling and correct alpha/premultiplication; test exact output against CPU decoding. Do not attach a separate filter to every actor; it may cause additional render passes. Custom shader batching is a later optimization, not a prerequisite.

## 9. Wall and door occlusion

This is a correctness-critical migration, not a generic Y-sort problem. Original wall imagery is often baked into terrain. Port the existing WED polygon, baseline, wall-side and door-state logic rather than inventing new rules. Build or reuse a spatial index for nearby polygons. For each relevant actor/effect, determine the actual occluding region using its ground origin and existing rules.

Start with cached Graphics geometry and appropriate inverse masks or equivalent compositing. A normal inclusion mask alone is not sufficient to hide the interior of an occluding polygon. Verify inverse-mask support in the pinned PixiJS version. Preserve clipping of equipment and shadows as required. If masks are too costly, evaluate shared stencil geometry or a targeted custom pass. Do not globally redraw walls over all actors. Recompute only when position, relevant polygon membership or door state changes; account for camera transforms and animation bounds. Test overlapping polygons, doors, large creatures and actors on both sides of walls.

## 10. Fog, lighting and effects

The existing visibility grid is authoritative. Render unexplored, explored and currently visible cells through a low-resolution alpha texture or existing fog compositor. Update only on visibility revisions, not every frame. Preserve original edge smoothing, opacity and coordinate mapping. Hide actors according to engine visibility rules; darkening the scene alone must not reveal hidden enemies. Door changes and scripted visibility changes must invalidate fog correctly.

Use existing lightmap sampling and sprite tint where equivalent; preserve palette effects, blend modes and alpha semantics. Implement selection circles using cached sprites or Graphics. Render BAM spell effects, projectiles, shadows and decals as ordinary sprites with the original ordering. Use additive blending only for effects that require it. Pool short-lived visual objects if allocation profiling warrants it. ParticleContainer is optional for large homogeneous particle sets; it is not the default actor renderer. Do not introduce bloom, PBR, dynamic shadows or visual enhancements before original parity.

## 11. Camera and input

For an unrotated camera whose x/y represent the viewport top-left in world units:

```js
world.scale.set(camera.zoom);
world.position.set(-camera.x * camera.zoom, -camera.y * camera.zoom);
```

World to screen: `(world - cameraOrigin) * zoom`. Screen to world: `screen / zoom + cameraOrigin`. Use logical viewport coordinates. Convert pointer coordinates using the canvas bounding rectangle and logical viewport size; account for CSS scaling. Do not multiply by DPR again. Keep existing camera bounds, edge scrolling, minimap navigation, zoom anchor and selection behavior. Native pointer events and existing engine hit testing remain authoritative. HTML panels must intercept input so dragging inventory does not move the party. Use existing cursor and interaction rules rather than PixiJS sprite bounds for gameplay hit tests.

## 12. Resource lifecycle and memory

Centralize GPU resource ownership. Distinguish global, party, area and temporary resources. Track shared source references separately from frame views. Evict only unused sources; destroy texture views and sources according to the pinned API. Do not destroy shared atlas sources when removing a single actor. Keep enough CPU data or a reload path for context restoration. Cancel stale loading work and release partial resources on failure.

Start with a configurable estimated texture budget (256–512 MiB on desktop/laptop, lower on constrained devices). These are tuning defaults, not hardware guarantees. Track decoded CPU bytes separately from estimated GPU bytes. Use LRU eviction for unused resources, protect active resources, and report when the active working set exceeds budget. Avoid synchronous mass destruction or upload bursts during gameplay. Test repeated area transitions and renderer recreation.

## 13. Diagnostics and profiling

Expose an optional HTML debug overlay with actual backend, FPS, frame-time percentiles, simulation CPU time, renderer submission CPU time, visible/total actors and chunks, sprite counts, texture source counts, estimated texture bytes, uploads, mask counts and camera state. Draw-call and GPU-time metrics should be reported only when reliable instrumentation is available. `performance.now()` around render measures CPU submission, not GPU completion. Use supported GPU timer queries or browser profiling where appropriate.

Provide toggles for WED polygons/baselines, actor origins, BAM frame bounds, depth keys, fog cells, search maps, atlas pages and culling bounds. Disable diagnostic overhead in production.

Benchmark Canvas and PixiJS using the same game state, camera path, viewport, DPR and simulation workload. Include outdoor scrolling, indoor occlusion, large party combat, spell-heavy combat and repeated area transitions. Record warm-up separately from steady state. Compare screenshots at fixed simulation ticks and use original BG2 behavior where the Canvas reference is known to be wrong.

Initial targets (not guarantees): stable 60 FPS on representative hardware, 16.67 ms total frame budget, renderer CPU submission below 4 ms, GPU below 6 ms where measurable, zero repeated static texture uploads or BAM decoding during stable gameplay, no unbounded memory growth. Aim for effective batching; do not impose an arbitrary draw-call limit at the expense of correctness.

## 14. Migration milestones and acceptance gates

| Phase | Deliverable                             | Acceptance gate                                                        |
| ----- | --------------------------------------- | ---------------------------------------------------------------------- |
| 0     | Audit and baseline                      | Existing features, screenshots and measurements recorded               |
| 1     | Renderer boundary and backend selection | Canvas remains functional; no gameplay changes                         |
| 2     | Pixi initialization, terrain and camera | Static areas, scrolling, zoom and pointer coordinates match            |
| 3     | Actors and animations                   | Correct frame offsets, mirroring, equipment, depth and pause           |
| 4     | Mutable terrain, doors and occlusion    | Correct transitions and clipping on both sides of walls                |
| 5     | Fog, lighting, effects and selection    | Visual and interaction parity in representative scenes                 |
| 6     | Atlases, caching and lifecycle          | Stable memory; no repeated decoding/uploads in steady state            |
| 7     | Profiling and compatibility             | Recorded comparison across target browsers and hardware                |
| 8     | Optional WebGPU                         | Same visual tests pass; backend-specific shaders implemented if needed |

Each phase must be independently testable and reversible. Keep changes scoped, document assumptions, and do not proceed past a failed correctness gate. Add automated tests for coordinate conversion, frame placement, cache ownership, deterministic ordering and lifecycle cancellation. Add screenshot fixtures for rendering behavior. Preserve existing game regression tests.

## 15. WebGPU and configuration

Use WebGL2 by default. Expose backend, texture filtering, atlas/chunk size, DPR cap and memory budget as configuration. Standard sprites, containers and texture views should remain backend-neutral. Custom GLSL shaders require WGSL equivalents for WebGPU; raw GL calls, GPU timings and some masking/blending behavior require backend-specific verification. Recreate resources on backend change. WebGPU is not a requirement for shipping the initial renderer.

## 16. Definition of done

- [ ] Existing engine and HTML UI remain independent of PixiJS.
- [ ] Original terrain, animated overlays and door states match reference behavior.
- [ ] BAM offsets, mirroring, palettes and equipment ordering are correct.
- [ ] Actor ordering, shadows, WED occlusion, fog and lighting are correct.
- [ ] Effects, projectiles, selection, hit testing and pause work correctly.
- [ ] Resize, DPR, zoom and camera coordinate conversions are verified.
- [ ] No recurring static uploads, decoding or actor allocations in steady state.
- [ ] Area transitions, cancellation, shared resource cleanup and context recovery are tested.
- [ ] Canvas reference remains selectable; WebGL2 passes target browser tests.
- [ ] Performance results and remaining limitations are documented.

## 17. Implementation rules for coding agents

Work on one milestone at a time. Inspect actual code before choosing integration points. Reuse existing decoders and algorithms. Prefer the simplest working PixiJS primitives. Keep commits small and avoid unrelated refactors. For every milestone report changed files, tests run, screenshots or measurements where applicable, remaining defects and the next step. Do not claim parity or speed improvements without evidence. If an API differs from this document, use the pinned library documentation and record the deviation.

## 18. References

- PixiJS v8 documentation: https://pixijs.com/8.x/guides
- PixiJS API reference: https://pixijs.download/release/docs/index.html
- PixiJS repository: https://github.com/pixijs/pixijs
- Infinity Engine file format reference: https://gibberlings3.github.io/iesdp/
- GemRB reference implementation: https://github.com/gemrb/gemrb

The code snippets are illustrative and have not been executed against the existing engine or a pinned PixiJS installation. Confirm APIs and resource conventions during phase zero. The recommended architecture deliberately favors visual correctness and incremental migration over speculative GPU optimizations.
