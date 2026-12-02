# Platform interface — the strict portability layer

Date: 2026-11-12 (round 206) · **Architecture law (user):** minimize changes to the
original GemRB logic. All platform-dependent operations (drawing primitives, file
read/write, sound, mouse/keyboard events, timing) go through a **strict interface**
— an outer compatibility layer above the ported GemRB logic + files. The same
engine code must run on any device (browser, Node, SDL, …) by **replacing only this
layer**.

This extends AGENTS.md rules 4–5: `packages/core` and `packages/sim` never import
`node:*` or touch DOM/canvas/audio globals; they receive platform services by
injection. The host (`apps/web`, `apps/cli`, future hosts) supplies the concrete
implementation.

## Layering

```
┌─────────────────────────────────────────────────────────┐
│ Host (apps/web, apps/cli, future SDL/Node host)          │  ← swaps per device
│   implements PlatformServices with browser/Node/SDL APIs │
├─────────────────────────────────────────────────────────┤
│ PlatformServices (strict interface — this doc)           │  ← the only seam
│   filesystem · compression · video · audio · input · time│
├─────────────────────────────────────────────────────────┤
│ packages/sim  (faithful GemRB logic: Game/Map/Actor/…)   │  ← portable, no I/O
│ packages/core (formats: KEY/BIF/CRE/ITM/SPL/… parsers)   │  ← portable, no I/O
└─────────────────────────────────────────────────────────┘
```

The engine asks the platform to _do_ things (blit this BAM frame, play this WAV,
read this resource, tell me the mouse state); it never calls a browser/Node API
directly. GemRB itself has this shape (`Video`/`Audio`/`Interface` plugins behind
`PluginMgr`); we mirror it with injected JS services.

## The interface (PlatformServices)

Typedefs live in `packages/engine/src/core/Resources/contracts.js`. A host passes a
`PlatformServices` object into the engine at boot.

### filesystem (synchronous — GemRB's read path)

The engine reads game files the way GemRB does: **synchronously, on first use**
(`ResourceManager::GetResourceStream` → `KEYImporter`/`BIFImporter`/`CachedDirectoryImporter`
→ `FileStream` → `PosixFile`). The platform supplies only the OS calls under `PosixFile` and
`VFS` (installed once with `setPlatformFilesystem`):

`GameFilesystem`: `openSync(path) → RandomAccessFile`, `existsSync(path)`,
`isDirectorySync(path)`, `listSync(dir)`; optional async `open/exists/list` for host tooling.
Optional `modificationTimeSync(path) → Date | epoch milliseconds | null` supplies local file
metadata for save-slot dates (`VFS.cpp:231–283`).
Optional **write seam** (save games, round 977): `makeDirectorySync`, `writeFileSync(path, bytes)`,
`unlinkSync`, `removeDirectorySync`, each returning success like mkdir/fopen/unlink/rmdir
(`VFS.cpp:439–498,637–655`), plus `renameDirectorySync` for quicksave aging. The engine reaches it
only through VFS `makeDirectory`/`delTree`/`unlinkFile`/`removeDirectory`/`renameDirectory` and
`PosixFile`, which buffers an `OpenNew`/`OpenRW` file and flushes it on close.
`MemoryFilesystem` and `platform-node/filesystem.js` implement it directly;
`platform-web/save-filesystem.js` provides the browser's persistent save overlay.
`RandomAccessFile`: `name`, `size`, `readSync(offset, length) → Uint8Array`, `close()`.
Case-insensitive resolution like GemRB `ResolveFilePath`. Implementations:
`platform-node/filesystem.js` (`fs.*Sync`), `platform-web/http-filesystem.js` (synchronous
XHR with 256 KiB range blocks; dev server `/game` mount, `/-/ls?long=1` listings),
`platform-web/filesystem.js` (File System Access picker) and `platform-web/cache-filesystem.js`
(OPFS byte cache) read synchronously **on the page** through `blob-sync.js`: a synchronous XHR of
a `blob:` URL made from `file.slice(a, b)` (Chromium: ~26 MB of random reads in ~180 ms). Their
async `prepareSync()` (awaited once by `createGameSources`) indexes the picked folder's / cache
namespace's `File` objects; every read after that is synchronous. Cache misses read the source
synchronously and are copied into OPFS in the background (async `open`), so a second session
reads from OPFS. (Synchronous XHR bypasses Service Workers in Chromium — verified — so a SW cannot
serve these reads; the engine stays on the page.)
All synchronous web reads go through one page-wide in-memory block cache of the **original files**
(`platform-web/block-cache.js`, 1 MiB blocks, LRU, 384 MiB budget, keyed per original file — not per
open, since KEYImporter reopens a BIF for every resource as upstream does). A small file is read whole
once; a BIF block by block as its resources are needed. EE boot: 5804 engine reads → 84 fetches (76 MB).
One-time import: `CachedFilesystem.importAll()` copies the whole install (except `movies/`,
`music/`) into OPFS and writes a `__tree.json` manifest (paths, types, sizes, source mtimes);
`ImportedFilesystem`
then serves a later session from OPFS alone — no folder, no network (host: "Copy game into browser"
→ "Play from browser copy"). The browser storage quota is the limit; files that do not fit are
reported as skipped and left out of the manifest.
Persistent caching of raw bytes is platform work (outside the engine copy).

### compression (synchronous zlib)

`CompressionService`: `inflateSync(bytes) → Uint8Array` (zlib, for BIF/BIFC, BAMCV1, PVRZ —
the codec under `ZLibManager`), optional `deflateSync`; async `inflate/deflate` remain for host
tooling. Implementations: node `zlib.*Sync`, web `fflate` (`unzlibSync`/`zlibSync`).

### video (drawing primitives)

**Engine `Video` driver (the target contract, 2026-11-19).** World drawing moves into the
engine in milestones (decisions.md 2026-11-19). Engine code draws through
`core/Video/Video.js`, GemRB's `Video`. It owns the buffer stack, the stencil buffer,
clipping and the flag bookkeeping of `BlitGameSprite`/`BlitSpriteClipped`. A driver supplies
only the native half as `services`:

- `newVideoBuffer(region, format) → VideoBuffer` (subclass with `clearRegion`,
  `copyPixels`, `renderOnDisplay`), `createDriverDisplay()`, `createSprite(rgn, px, fmt)`
- `blitSpriteNativeClipped(sprite, src, dst, flags, tint)`: copies one Sprite2D honouring
  the `BlitFlags` (mirror, alpha/colour mod, half-trans, grey/sepia, blend modes, stencil
  channels with dither)
- `blitVideoBuffer(buf, p, flags, tint)`
- `drawRectImp`, `drawLineImp`, `drawLinesImp`, `drawPointImp`, `drawPointsImp`,
  `drawPolygonImp`, `drawEllipseImp`, `drawCircleImp`
- `swapBuffersImp(buffers)`, `getMilliseconds()`, `getVirtualRefreshCap()`,
  `canDrawRawGeometry()`

The browser implementation is `@grb/platform-web/canvas-video` (`createCanvasVideo(canvas)`).
It mirrors SDL20VideoDriver and the GL shader law of `Shaders/BlitRGBA.glsl`. The fog of war
already draws through it.

**SDL compatibility layer (2026-11-28).** The native half can instead be GemRB's own driver:
`plugins/SDLVideo/SDL20Video.js` is a mechanical port of `SDL20Video.cpp` (non-GL branch)
that calls an injected SDL2 API object, the way upstream links libSDL2. The platform
supplies that object: `@grb/sdl` (`createSDL()`) implements the SDL2 subset the plugin
uses, with a raw WebGL2 renderer (browser default), an opt-in PixiJS renderer and a software
renderer (Node, tests); the three are byte-identical on the parity probe. Hosts build it
with `@grb/platform-web/sdl-video` (`createSDLVideo(canvas)`, the `apps/game` default; `?video=canvas` / `?video=pixi` select the older drivers).
With this path the platform boundary is the SDL API itself. See
[`specs/sdl-compat.md`](specs/sdl-compat.md).

**Proxy contract (AGENTS.md rule 23).** On the SDL path, the driver code is GemRB's and is
not edited for the web. `@grb/sdl` owns every input and output capability the driver
uses, and it emulates SDL2's semantics and data shapes, including the `SDL_Event` union.
The browser adapters feed it: video, mouse, keyboard, clipboard, touch, gamepad and
window state. A missing behaviour is fixed in the proxy, never in the driver.

`VideoService` below is the older, simpler raster seam (GemRB `Video` plugin). It stays
until the remaining drawing milestones retire it:

- `createCanvas(w, h) → Surface` (offscreen RGBA target)
- `blit(src, dx, dy, opts?)` — draw a surface/frame (BAM frame, MOS, TIS tile)
- `blitScaled(src, dx, dy, dw, dh, opts?)`
- `fillRect(x, y, w, h, rgba)`, `drawLine(x0,y0,x1,y1,rgba)`, `drawRect(...)`
- `drawText(text, x, y, style)` — glyph raster (or a DOM-text seam, see below)
- `setPalette(pal)`, `setTint(rgba)`, `setClip(rect?)`
- `present()` — flush the frame to the screen
- `screenSize() → {w,h}`, `setScreenSize(w,h)`

`Surface`: `{ width, height, data: Uint8Array (RGBA) }` plus host handle. BAM/MOS/
TIS decode to `Surface` in core; the host only blits. **Pixels-vs-DOM law**
(AGENTS.md): world raster goes through `VideoService`; text/windows may use a DOM
overlay seam (`UiService`) — both are platform services, so a non-DOM host can
implement `UiService` with its own widget toolkit.

### audio

**SDL path (r1698, rule 23).** The audio boundary is SDL2 + SDL_mixer, as in GemRB. The
host passes an `@grb/sdl` API object as `bootEngine({ audio })`, and the engine's
`plugins/SDLAudio` (a literal port of `SDLAudio.cpp`, `ChannelManager.cpp`, `RingBuffer.h`)
is the `AudioBackend` driver. `@grb/sdl` supplies the device (`SDL_OpenAudioDevice`,
pull-driven), `SDL_AudioCVT` / `SDL_ConvertAudio`, `SDL_MixAudioFormat` and the `Mix_*`
subset (channels, fades, loops, `Mix_SetPosition`, `Mix_HookMusic`). The platform provides
only the "audio hardware" through `SDL.setAudioHost({ sampleRate, channels, open(spec, pull),
close() })`:

- Browser: `@grb/platform-web/sdl-audio` (`createSDLAudio()`) — a Web Audio context at
  22050 Hz and a `ScriptProcessorNode` that pulls the device on the page thread (SDL2's
  Emscripten backend), the 25% host output gain, and `resume()` after a user gesture.
- Node / tests: no host = SDL's dummy driver; `SDL.audioDevicePull(id, len)` drives it.

Sounds and music are decoded by GemRB's own readers, synchronously (`createSoundMgr` in
boot: ACMReader, OGGReader over the `vorbisfile.js` shim, WAVReader). Specs and limits:
[`specs/sdl-compat.md`](specs/sdl-compat.md) § Audio.

### input

`InputService` (GemRB `Interface` event pump):

- `pollEvents() → InputEvent[]` (mouse move/down/up/wheel, key down/up)
- `mouseState() → { x, y, buttons }`
- `setCursor(kind)` — the cursor-shape law (attack/talk/door/…)
- `keyState(code) → bool`
- video-side input seams live on the video service: `captureMouse(bool)`,
  `startTextInput()`/`stopTextInput()` (CHU text fields, H-2)
  The engine translates events into GemRB `GameControl` actions; the host only
  reports raw events.

### time

`TimeService` (GemRB `GlobalTimer`):

- `now() → ms` (monotonic)
- `schedule(cb, ms) → id`, `cancel(id)` — the host drives the tick loop; the sim
  exposes `advanceTicks(n)` so the engine is also drivable headlessly (tests).

### pathfinding workers (optional)

The direct engine accepts a `PathFinderScheduler` through the
`Game` service `pathFinderScheduler`. Construct it with
`{ createWorker, workerCount, mode }`. The factory is called once per slot
and returns `{ run(job): Promise<result>, stop(): void }`. A slot accepts one
job at a time. It receives a request and, when needed, a snapshot of the
area. It returns a path and the final search flags. The worker entry
supplies its own monotonic clock to the route solver. The scheduler owns
priority, cancellation, expiration, and result publication.

Node provides `createPathFinderWorker` from
`@grb/platform-node/pathfinder-worker`. Browser hosts can call
`pathFinderWorkerFactory(workerURL)` from `@grb/platform-web/pathfinder-worker`
with their absolute or page-relative URL to the built
`dist/pathfinder-worker.js` module. Both use the same portable route solver.
Call `scheduler.stop()` when the host tears down the game. A host without a
worker factory can select zero-worker `"immediate"` (default) or
`"queued"` mode.

### ui (optional, deferred)

`UiService` — windows/text/widgets (the DOM overlay today). A headless or SDL host
can supply a no-op or native implementation. The sim never requires it.

### logging (engine-owned events, host-owned filter)

Logging is not a platform service. The engine produces every line as one
**LogEvent** `{time, level, levelName, category, owner, message, data?, text}`
through GemRB's `Log(LEVEL, "Owner", fmt)` (`core/Logging/Logging.js`, routed into
`createLogger`). The host only decides where lines go: the injected `sink`, the
console in the browser. It also sets which categories and levels pass:
`window.__grbLog` and Debug tools › Log filter in `apps/game`, saved in
localStorage. The fixed categories, owner mapping, DebugMode sync and every log
site are in [`specs/logging.md`](./specs/logging.md).

## Rules

1. **No platform imports in core/sim.** Enforced by review + the zero-dep rule.
2. **Services are injected, not global.** The engine receives `PlatformServices`;
   tests inject fakes (a fake video/audio/input) to run headlessly.
3. **One implementation per device.** Browser host = browser APIs; a future Node
   CLI = fs + a software rasterizer; SDL = native. The engine code is identical.
4. **Faithful logic stays in the engine.** The platform layer only _renders/plays/
   reads/reports_ — it never decides game behavior (rule 5).

## Migration status

- filesystem + compression: ✅ injected (node/web/http implementations exist).
- video: 🟡 `platform-web/video.js` `createVideoService(canvas)` implements the
  contract (blit/blitScaled/fillRect/drawLine/drawText/setClip/present/screenSize)
  with a recording-canvas unit test; the host still draws directly — wiring it in
  is the next migration step.
- time: 🟡 `platform-web/time.js` `createTimeService(deps?)` (performance.now +
  setTimeout, injectable for tests) + unit test.
- input: 🟡 `platform-web/input.js` `createInputService(target, keyTarget?)` queues
  raw DOM pointer/key events, tracks mouse/keyboard state, sets the cursor + unit
  test. The engine interprets; the service only reports.
- audio: ✅ (r1698) GemRB's `plugins/SDLAudio` on `@grb/sdl` SDL_mixer; the browser output
  is `platform-web/sdl-audio.js` (`createSDLAudio`, ScriptProcessorNode pull). The old
  Web Audio `AudioService` stand-in (`platform-web/audio.js`) is deleted.
- **Host wiring (in progress):** `apps/web/platform.js` `createPlatformServices`
  assembles the full PlatformServices object; main.js builds it at boot
  (`window.__grbPlatform`) and the hover cursor now goes through
  `platform.input.setCursor`. The remaining direct canvas/audio/clock calls in
  main.js are being moved onto the seams incrementally.
- The sim already runs headlessly (tests drive `advanceTicks`), proving the logic
  is platform-free; the remaining work is routing the host's I/O through services.
