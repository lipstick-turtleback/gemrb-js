# Platform interface — the strict portability layer

First written 2026-11-12 (round 206); rewritten 2026-12-12 (r2323) for today's packages.
**Architecture law (owner):** minimize changes to the original GemRB logic. Everything
platform-dependent (drawing, sound, mouse and keyboard, files, time) goes through a closed
boundary below the ported engine, so the same engine code runs on any device by replacing
only that boundary (AGENTS.md rules 4, 13, 14, 23).

## Layering

```
┌──────────────────────────────────────────────────────────────────────┐
│ Host: apps/game (browser), apps/cli + tests (Node), a native host later │  ← swaps per device
├──────────────────────────────────────────────────────────────────────┤
│ Platform: @gemrb-js/platform-web · @gemrb-js/platform-node · @gemrb-js/sdl (libSDL2)    │  ← the only seam
│   files · zlib · clock · SDL video/audio/input/events · pathfinder slots │
├──────────────────────────────────────────────────────────────────────┤
│ packages/engine: GemRB core/ + plugins/ (incl. SDLVideo, SDLAudio)      │  ← portable, no I/O
└──────────────────────────────────────────────────────────────────────┘
```

The engine never calls a browser or Node API; `npm run check:purity` enforces it. Like
GemRB, it reaches the machine in two ways:

- **The SDL library.** Drawing, sound, mouse, keyboard, touch, gamepads, clipboard and the
  window are GemRB's own SDL drivers (`plugins/SDLVideo`, `plugins/SDLAudio`), calling an
  injected SDL2 API object the way upstream links libSDL2. `@gemrb-js/sdl` is that library: one
  instance per page (`createSDL()`), fed by its web side
  (`@gemrb-js/sdl/web`) or run without hooks under Node. See
  [`mechanics/runtime/sdl-compatibility.md`](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md).
- **`PlatformServices`** (`core/Resources/contracts.js`): what upstream takes from the C
  library and the OS directly — the file seam, zlib, a clock.

Every host must answer the same engine call the same way. The filesystems are pinned
against each other by one conformance test
(`platform-web/test/r2323-filesystem-conformance.test.js`) and the zlib codecs by
`r2323-platform-portability.test.js`. The boundary's own surface — every capability the
seams below claim, on a hook-less `createSDL()`, each adapter's factory, both codecs,
both filesystems' write seam and the export map — is
[the platform-interface seams test](../../tests/integration/platform-interface.seams.test.js).

## The seams

### filesystem (synchronous — GemRB's read path)

The engine reads game files the way GemRB does: **synchronously, on first use**
(`ResourceManager::GetResourceStream` → `KEYImporter`/`BIFImporter`/`CachedDirectoryImporter`
→ `FileStream` → `PosixFile`). The platform supplies only the OS calls under `PosixFile` and
`VFS` (installed once with `setPlatformFilesystem`):

`GameFilesystem`: `openSync(path) → RandomAccessFile`, `existsSync(path)`,
`isDirectorySync(path)`, `listSync(dir)`, optional `realNameSync(path)` (the stored name, whatever the case); optional async `open/exists/list` for host tooling.
Optional `modificationTimeSync(path) → Date | epoch milliseconds | null` supplies local file
metadata for save-slot dates (`VFS.cpp:235–287`).
Optional **write seam** (save games, round 977): `makeDirectorySync`, `writeFileSync(path, bytes)`,
`unlinkSync`, `removeDirectorySync`, each returning success like mkdir/fopen/unlink/rmdir
(`VFS.cpp:457–518`, `:668–686`), plus `renameDirectorySync` for quicksave aging. The engine reaches it
only through VFS `makeDirectory`/`delTree`/`unlinkFile`/`removeDirectory`/`renameDirectory` and
`PosixFile`, which buffers an `OpenNew`/`OpenRW` file and flushes it on close.
`MemoryFilesystem` and `platform-node/filesystem.js` implement it directly;
`platform-web/save-filesystem.js` provides the browser's persistent save overlay.
`RandomAccessFile`: `name`, `size`, `readSync(offset, length) → Uint8Array`, `close()`.
Case-insensitive resolution like GemRB `ResolveFilePath`. Every host splits a path with
the engine's `splitGamePath()` (`core/Resources/game-path.js`): empty and `.` components
are dropped and `..` removes the one before it (never above the root), as the OS does for
upstream's `access()`-first `ResolveCase` (`VFS.cpp:358–388`). `openSync` on a directory
throws ENOENT on every host, as `FileStream::Open` refuses it (`core/Streams/FileStream.cpp:50–67`). Implementations:
`platform-node/filesystem.js` (`fs.*Sync`), `platform-web/http-filesystem.js` (synchronous
XHR; a file over 4 MiB is read as ranged requests served from the block cache, a smaller
one is fetched whole under a 256 MiB LRU byte budget — `maxCacheBytes`, `block-cache.js`'s
`DEFAULT_BUDGET`; dev server `/game` mount, `/-/ls?long=1` listings; its asynchronous reads use
`cache: "no-store"`, or a synchronous read of the same file waits 20 s for Chromium's cache, HTTPLOCK-1),
`platform-web/filesystem.js` (File System Access picker) and `platform-web/cache-filesystem.js`
(OPFS byte cache) read synchronously **on the page** through `blob-sync.js`: a synchronous XHR of
a `blob:` URL made from `file.slice(a, b)` (Chromium: ~26 MB of random reads in ~180 ms). Their
async `prepareSync()` (awaited once by `createGameSources`) indexes the picked folder's / cache
namespace's `File` objects; every read after that is synchronous. Cache misses read the source
synchronously and are copied into OPFS in the background (async `open`), one file at a time so that
the game's own reads get a connection (COPYQUEUE-1), so a second session
reads from OPFS. (Synchronous XHR bypasses Service Workers in Chromium — verified — so a SW cannot
serve these reads; the engine stays on the page.)
All synchronous web reads go through one page-wide in-memory block cache of the **original files**
(`platform-web/block-cache.js`, 128 KiB blocks, LRU, 384 MiB budget, keyed per original file — not per
open). A synchronous read holds the frame, so a BIF is read only where its resources are needed:
missing blocks side by side come in one request, and a file read in order is read ahead, twice as far
each time, up to 1 MiB (READBLOCK-1).
An open file may offer `willNeed(offset, length)`, a hint as `POSIX_FADV_WILLNEED`: the engine will read this range soon. Both web
readers then bring its blocks into the block cache with an asynchronous read, and a read that comes sooner reads for itself.
The engine passes the hint from a resource name to the bytes of its archive (`ResourceManager.willNeed`, READAHEAD-1), never waits
for it, and works the same on a host without it. The browser's own copy of a file shares the blocks of the original (COPYBLOCKS-1).
`webCompression.unpackAhead(stream)` unpacks a zlib stream on a thread of the browser's own (`DecompressionStream`); the next `inflateSync` of
the same bytes takes the result. 32 MiB at most wait to be taken (UNPACKAHEAD-1).
One-time import: `CachedFilesystem.importAll()` copies the whole install (except `movies/`,
`music/`) into OPFS and writes a `__tree.json` manifest (paths, types, sizes, source mtimes);
`ImportedFilesystem`
then serves a later session from OPFS alone — no folder, no network (host: "Copy game into browser"
→ "Play from browser copy"). The browser storage quota is the limit; files that do not fit are
reported as skipped and left out of the manifest.
Persistent caching of raw bytes is platform work (outside the engine copy).
Copies go by the name of the source, and with `identity: "chitin.key"` another game under a taken name gets a store of its own. A copy whose original
has another size or a later date is made again (CACHENAME-1).

### compression (synchronous zlib)

`CompressionService`: `inflateSync(bytes) → Uint8Array` (zlib, for BIF/BIFC, BAMCV1, PVRZ —
the codec under `ZLibManager`), optional `deflateSync`; async `inflate/deflate` remain for host
tooling. Optional `inflateSyncInfo(bytes) → {out, consumed}` reports the input the zlib
stream used, so `ZLibManager` seeks a padded chunk's tail back like upstream
(`ZLibManager.cpp:67–68`); it is declared by `ZLibManager`'s codec type
(`plugins/ZLibManager/ZLibManager.js:22`) and by the two host codecs, not by the
`CompressionService` typedef in `contracts.js`. Implementations: node `zlib.*Sync` (consumed from the zlib
engine), web `fflate` (`unzlibSync`/`zlibSync`; consumed found from the stream's Adler-32
trailer). Both report the same `consumed` for the same input.

### video (drawing primitives)

**Engine `Video` driver (the target contract since 2026-11-19).** World drawing lives in the
engine now — the move that decision planned is finished, and the host no longer draws a
wall or a floor (the decision itself is archived: `archive/decisions/2026-11-19.md:461`;
the draw is `Map::drawMap`, `packages/engine/src/core/Map.js:2340`). Engine code draws
through `core/Video/Video.js`, GemRB's `Video`. It owns the buffer stack, the stencil buffer,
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

**The SDL driver (2026-11-28; the only driver since r2324).** The native half is GemRB's own driver:
`plugins/SDLVideo/SDL20Video.js` is a mechanical port of `SDL20Video.cpp` (non-GL branch)
that calls an injected SDL2 API object, the way upstream links libSDL2. The platform
supplies that object: `@gemrb-js/sdl` (`createSDL()`) implements the SDL2 subset the plugin
uses, with a raw WebGL2 renderer (browser default), an opt-in PixiJS renderer
(`createSDLVideo(canvas, { backend: "pixi" })`) and a software renderer (Node, tests). The
software one is the headless reference, pinned by `packages/sdl/test/sdl-render.test.js`;
**no committed test compares the three renderers' output** — that needs a GL context, so it
is a browser check, not a CI one. Hosts build the driver
with `createSDLVideo(canvas)` of `@gemrb-js/host`.
With this path the platform boundary is the SDL API itself. See
[`mechanics/runtime/sdl-compatibility.md`](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md).

**Proxy contract (AGENTS.md rule 23).** On the SDL path, the driver code is GemRB's and is
not edited for the web. `@gemrb-js/sdl` owns every input and output capability the driver
uses, and it emulates SDL2's semantics and data shapes, including the `SDL_Event` union.
The browser adapters feed it: video, mouse, keyboard, clipboard, touch, gamepad and
window state. A missing behaviour is fixed in the proxy, never in the driver.

The canvas-2D and Pixi drivers that once implemented this native half directly, with a
host-written input path of their own, were retired in r2324
([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-host-input-drivers-2026-12-12.md)); so was the round-206 `VideoService`.

### area films (optional)

`openAreaFilm(ref) → { read(moving) → { width, height, pixels } | null, close() } | null`: a repeating WBM film of an area. `read` gives each new
picture once, as RGBA, and lets the film stand while `moving` is false. A host without a decoder leaves it out, and such water stays dry. The browser's is
`@gemrb-js/platform-web/area-film`. See [map rendering](../../packages/engine-docs/mechanics/presentation/map-rendering.md#films-areafilm-1).

### audio

**SDL path (r1698, rule 23).** The audio boundary is SDL2 + SDL_mixer, as in GemRB. The
host passes an `@gemrb-js/sdl` API object as `bootEngine({ audio })`, and the engine's
`plugins/SDLAudio` (a literal port of `SDLAudio.cpp`, `ChannelManager.cpp`, `RingBuffer.h`)
is the `AudioBackend` driver. `@gemrb-js/sdl` supplies the device (`SDL_OpenAudioDevice`,
pull-driven), `SDL_AudioCVT` / `SDL_ConvertAudio`, `SDL_MixAudioFormat` and the `Mix_*`
subset (channels, fades, loops, `Mix_SetPosition`, `Mix_HookMusic`). The platform provides
only the "audio hardware" through `SDL.setAudioHost({ sampleRate, channels, open(spec, pull),
close() })`:

- Browser: `createSDLAudio()` of `@gemrb-js/sdl/web` — a Web Audio context at
  44100 Hz and a `ScriptProcessorNode` that pulls the device on the page thread (SDL2's
  Emscripten backend), the 25% host output gain, and `resume()` after a user gesture.
- Node / tests: no host = SDL's dummy driver; `SDL.audioDevicePull(id, len)` drives it.

Sounds and music are decoded by GemRB's own readers, synchronously (`createSoundMgr` in
boot: ACMReader, OGGReader over the `vorbisfile.js` shim, WAVReader). Specs and limits:
[`mechanics/runtime/sdl-compatibility.md`](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md) § Audio.

### input

Input is SDL's: `createSDLInput` of `@gemrb-js/sdl/web` turns DOM events into
`@gemrb-js/sdl` sender calls (`sendMouseMotion`, `sendKeyboardKey`, `sendKeyboardText`, …), and
`plugins/SDLVideo` reads them back through `SDL_PollEvent` exactly as upstream does: the
driver's `PollEvents` dequeues the SDL queue (`SDLVideo.cpp:41–55`, port
`plugins/SDLVideo/SDLVideo.js:235–247`); `Video::SwapBuffers` ends by returning
`PollEvents()`, so the frame path is also the input pump (`Video.cpp:145`). `EventMgr` is not handed to a driver — it is the static factory both
sides build events with (`EventMgr::CreateKeyEvent`, `SDL20Video.cpp:814`; port
`EventMgr.createKeyEvent`, `SDL20Video.js:815`). Gamepads come from `createGamepadPump`, pumped by
`SDL_PumpEvents`.
There is no other input path: the round-206 `InputService` (r2323) and the DOM key
translation of the retired drivers (r2324) are gone.

### time

`TimeService` (`createTimeService()` in `@gemrb-js/platform-web/time`): `now()` monotonic
milliseconds, `schedule(cb, ms)` / `cancel(id)`. The host drives the tick loop with it;
tests drive the engine tick by tick instead. Inside the engine, time is SDL's
(`SDL_GetTicks`, which `@gemrb-js/sdl` takes from an injectable `now`).

### pathfinding workers (optional)

The direct engine accepts a `PathFinderScheduler` through the
`Game` service `pathFinderScheduler`. Construct it with
`{ createWorker, workerCount, mode }`. The factory is called once per slot
and returns `{ run(job): Promise<result>, stop(): void }`. A slot accepts one
job at a time. It receives a request and, when needed, a snapshot of the
area. It returns a path and the final search flags. The worker entry
supplies its own monotonic clock to the route solver. The scheduler owns
priority, cancellation, expiration, and result publication.

On Node, call `pathFinderWorkerFactory(module)` of
`@gemrb-js/platform-node/pathfinder-worker` with
`import.meta.resolve("@gemrb-js/engine/core/PathFinderWorker.js")`. Browser hosts can call
`pathFinderWorkerFactory(workerURL)` from `@gemrb-js/platform-web/pathfinder-worker`
with the absolute or page-relative URL of a module bundle made from
`@gemrb-js/platform-web/pathfinder-worker-entry` (the page's is `apps/game/dist/path-worker.js`). Both sides use the
same portable route solver.
`bootEngine` takes the factory as `createPathFinderWorker`, with `PathfinderThreadsCount` in its config, and `close()` stops the threads. The page
starts two, GemRB's least number: each keeps a copy of the map, where GemRB's threads share one. A host without a
worker factory can select zero-worker `"immediate"` (default) or
`"queued"` mode.

### logging (engine-owned events, host-owned filter)

Logging is not a platform service. The engine produces every line as one
**LogEvent** `{time, level, levelName, category, owner, message, data?, text}`
through GemRB's `Log(LEVEL, "Owner", fmt)` (`core/Logging/Logging.js`, routed into
`createLogger`). The host only decides where lines go: the injected `sink`, the
console in the browser. It also sets which categories and levels pass:
`window.__grbLog` and Debug tools › Log in `apps/game`, saved in
localStorage. The fixed categories, owner mapping, DebugMode sync and every log
site are in [`mechanics/runtime/logging.md`](../../packages/engine-docs/mechanics/runtime/logging.md).

## Rules

1. **No platform API in the engine.** `packages/engine` imports no `node:*` module and
   names no browser concept (rules 4, 14; `npm run check:purity`).
2. **Services are injected.** The SDL library and `PlatformServices` are handed to the
   engine at boot; tests inject fakes or run SDL without hooks.
3. **One answer on every host.** A host may be slower or lack a capability (and then fails
   like SDL or the OS would, logged — rule 12), but it never answers the same call
   differently. A new host or adapter joins the conformance tests.
4. **The platform renders, plays, reads and reports.** It never decides game behaviour
   (rule 5), and it never stands in for an engine mechanism (rule 13).

## Outline fonts

The optional video method `loadOutlineFont(name)` returns a density and a glyph rasterizer or null.
See [outline letters](../../packages/engine-docs/mechanics/interface/fonts.md#outline-letters-for-picture-fonts)
for the bitmap metrics and fallback.
