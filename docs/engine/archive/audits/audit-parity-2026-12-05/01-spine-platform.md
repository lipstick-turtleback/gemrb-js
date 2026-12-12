# S1 — engine spine, boot, resource/stream/string plumbing, video/audio platform, media+archive plugins

Audit: parity wave 13 (2026-12-05) · branch `truthfulness-sweep` · oracle
`_blobs_/gemrb-master/gemrb/` (pin `cf82209b9b668ffb3ff888dc64080214044cc304`) ·
method: `grb-tmp/audit/BRIEF.md` (inventory → cite check → deep read → sentence rules → report).

Scope owner: **S1**. Finding ids are `S1-nn`. Severity per BRIEF: P0 boot/unplayable,
P1 wrong gameplay result on the BG2:EE path, P2 rare path or doc/cite drift, P3 future-game
gap / cosmetic / housekeeping.

Depth legend used in the coverage table:

- **deep** — read line-by-line against the C++ file, branch by branch.
- **sweep** — whole file read, spot branches compared, census-verified.
- **mechanical** — export-vs-upstream-method census + cite grep only (BRIEF's minimum).

Everything below was verified against the oracle in this session. Anything I could not read
is listed in "Could not verify" rather than guessed.

## Headline

**21 findings: 0 × P0, 2 × P1, 3 × P2, 16 × P3.** No boot-breaking defect was found in this slice;
the two P1s are the missing BG2:EE user-profile source arm (S1-11) and a selectable video driver that
fails 12 pure-virtual members of the `Video` contract (S1-14). Per-kind counts and the full table are in
[Summary](#summary) at the end; findings S1-01…S1-21 follow.

## Coverage table

Legend for verdict: ✅ parity · 🌀 quirk kept · ⚠️ documented deviation · ❌ gap · 🔧 stale.

| #   | JS file                                                                                                                      | oracle                                                                                                                         | verdict                                                                                                                                                                                                                                                                                                                | depth                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | `core/Interface.js`                                                                                                          | `core/Interface.cpp` + `Interface.h`                                                                                           | ✅ contract complete (135/173 upstream method names; the 38 rest are other classes in the same .cpp, folded into other modules, or renamed); ⚠️ documented deviations (warn-not-throw on a missing driver); ❌ S1-01, S1-11, S1-15, S1-18                                                                              | deep (member census + ctor/Main/HandleFlags/GSUpdate/timer tail)                                            |
| 2   | `core/InterfaceConfig.js`                                                                                                    | `core/InterfaceConfig.cpp` + `.h`                                                                                              | ✅ loaders faithful (field-by-field vs `LoadFromDictionary`); 🔧 S1-05, S1-06                                                                                                                                                                                                                                          | deep                                                                                                        |
| 3   | `core/Core.js`                                                                                                               | `core/Core.cpp`                                                                                                                | ✅ (TimeStruct tables + readGameTimeTable): the four `Core.cpp` free functions exist with the same names; manifest "verified"                                                                                                                                                                                          | sweep                                                                                                       |
| 4   | `core/globals.js`                                                                                                            | `includes/globals.h`                                                                                                           | ✅ enums/masks + `BitOp`; the header has no methods to miss (census 1/1 unmatched = a macro)                                                                                                                                                                                                                           | sweep                                                                                                       |
| 5   | `core/KeyMap.js`                                                                                                             | `core/KeyMap.cpp` + `.h`                                                                                                       | ✅ incl. the raw-value/LTrim quirk and the low-byte ResolveKey; message-level logs omitted (documented) — first audit of this file                                                                                                                                                                                     | deep                                                                                                        |
| 6   | `core/GlobalTimer.js`                                                                                                        | `core/GlobalTimer.cpp` + `.h`                                                                                                  | ✅ 11/11 methods; `startTime` remainder-keeping is a recorded deviation (decisions 2026-11-18)                                                                                                                                                                                                                         | deep                                                                                                        |
| 7   | `core/MoviePlayer.js`                                                                                                        | `core/MoviePlayer.cpp` + `.h`                                                                                                  | ✅ state machine/scheduler faithful; ❌ S1-07 (unsupplied clock), play loop is a host seam                                                                                                                                                                                                                             | deep                                                                                                        |
| 8   | `core/ResourceManager.js`                                                                                                    | `core/ResourceManager.cpp` + `.h`                                                                                              | ✅ 5/5; AddSource flags, the `!++it` empty-dir quirk and both Exists arms match                                                                                                                                                                                                                                        | deep                                                                                                        |
| 9   | `core/ResourceMgr.js`                                                                                                        | `core/{ItemMgr,SpellMgr,StoreMgr,EffectMgr,ActorMgr,AnimationMgr,WorldMapMgr}.h` (+ `ItemMgr.cpp`) — _file name is misleading_ | ✅ abstract loader contracts, throwing stubs as upstream; 🔧 S1-12                                                                                                                                                                                                                                                     | sweep                                                                                                       |
| 10  | `core/ResourceSource.js`                                                                                                     | `core/ResourceSource.h`                                                                                                        | ✅ base + typeExt map                                                                                                                                                                                                                                                                                                  | mechanical                                                                                                  |
| 11  | `core/LRUCache.js`                                                                                                           | `core/LRUCache.h`                                                                                                              | ✅ faithful; 💀 zero callers + duplicate → S1-04                                                                                                                                                                                                                                                                       | deep                                                                                                        |
| 12  | `core/Sprite2D.js`                                                                                                           | `core/Sprite2D.cpp` + `.h`                                                                                                     | ✅ 9/9 methods, iterator/ClipFrame region math                                                                                                                                                                                                                                                                         | sweep                                                                                                       |
| 13  | `boot.js` (7240 lines)                                                                                                       | `core/Interface.cpp` ctor + the plugin assembly (no upstream file)                                                             | ⚠️▸ the whole `Interface::Interface` ordering is reproduced step by step with cites; ❌ S1-11 (profile arm), ❌ S1-19 (unbounded memo maps), ⚠️ S1-15 (inline driver init)                                                                                                                                             | sweep of the ctor order + resource cache + audio/movie/keymap wiring; the GUI/script sections belong to S2+ |
| 14  | `index.js` (1472 lines)                                                                                                      | _port-only barrel_ (no upstream counterpart, documented)                                                                       | ✅ re-exports only                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 15  | `core/Logging/{Logger,Logging,MainLogger}.js`, `Loggers/Stdio.js`                                                            | `core/Logging/*`                                                                                                               | ✅ LogLevel enum + `msg.level >= LL` law + writer chain verified; Stdio's fmt calls are formatting only; MainLogger's category axis/`once()` are documented port additions with bounded caps (5000/4096/8192); ❌ S1-17 (no GemRB.log)                                                                                 | sweep                                                                                                       |
| 16  | `core/Resources/{base64,contracts,game-sources,memory-fs,resource-types,tilesets}.js`                                        | _no upstream counterpart_ (`core/Resources/` does not exist upstream)                                                          | ⚠️ host/DI seam layer (documented in `platform-interface.md`); `game-sources` carries the only decryption gate (S1-02)                                                                                                                                                                                                 | sweep                                                                                                       |
| 17  | `core/System/VFS.js`                                                                                                         | `core/System/VFS.cpp` + `.h`                                                                                                   | ✅ path/case/`DirectoryIterator` laws incl. the SetFlags inverse-mask; `DirectoryIterator` reads the whole listing per rewind (adapter contract)                                                                                                                                                                       | sweep                                                                                                       |
| 18  | `core/System/FileFilters.js`                                                                                                 | `core/System/FileFilters.h`                                                                                                    | ✅ ExtFilter/OrPredicate                                                                                                                                                                                                                                                                                               | mechanical                                                                                                  |
| 19  | `core/System/swab.js`                                                                                                        | `core/System/swab.cpp` + `.h`                                                                                                  | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 20  | `core/Streams/DataStream.js`                                                                                                 | `core/Streams/DataStream.cpp` + `.h`                                                                                           | ✅ scalars/sign-extension/`ReadLine` CRLF/`maxlen-1` quirk/`WriteFilling`; 🔧 S1-12 (key-origin comment)                                                                                                                                                                                                               | deep                                                                                                        |
| 21  | `core/Streams/Encryption.js`                                                                                                 | `DataStream.cpp:11–39`                                                                                                         | ✅ 64-byte key byte-identical, `(Pos+i)&63`; 🔧 S1-02                                                                                                                                                                                                                                                                  | deep                                                                                                        |
| 22  | `core/Streams/FileCache.js`                                                                                                  | `core/Streams/FileCache.cpp` + `.h`                                                                                            | ⚠️ in-memory CachePath with a documented 1 GiB byte budget + eviction (rule 21 satisfied)                                                                                                                                                                                                                              | sweep                                                                                                       |
| 23  | `core/Streams/File.js`                                                                                                       | `core/Streams/File.h`                                                                                                          | metadata-only stub; the contract is expressed as JSDoc typedefs in `Resources/contracts.js` (documented seam)                                                                                                                                                                                                          | mechanical                                                                                                  |
| 24  | `core/Streams/FileStream.js`                                                                                                 | `core/Streams/FileStream.cpp` + `.h`                                                                                           | ✅ 11/11 methods                                                                                                                                                                                                                                                                                                       | mechanical + spot                                                                                           |
| 25  | `core/Streams/MappedFileMemoryStream.js`                                                                                     | `core/Streams/MappedFileMemoryStream.cpp`                                                                                      | metadata-only stub, manifest `replaced` (a JS ArrayBuffer view replaces mmap — legitimate)                                                                                                                                                                                                                             | mechanical                                                                                                  |
| 26  | `core/Streams/MemoryStream.js`                                                                                               | `core/Streams/MemoryStream.cpp` + `.h`                                                                                         | ✅ read/write/seek incl. the `size - newpos` END quirk; +1 negative-position guard (documented); ⚠️ S1-10 (clone flags)                                                                                                                                                                                                | deep                                                                                                        |
| 27  | `core/Streams/PosixFile.js`                                                                                                  | `core/Streams/PosixFile.cpp` + `File.h`                                                                                        | ✅ stdio semantics (Length's seek-to-0, EINVAL on negative seek, short reads at EOF); buffer+flush write model is documented                                                                                                                                                                                           | deep                                                                                                        |
| 28  | `core/Streams/SlicedStream.js`                                                                                               | `core/Streams/SlicedStream.cpp` + `.h`                                                                                         | ✅ SlicedStream; ❌ S1-03 (`SliceStream` error path)                                                                                                                                                                                                                                                                   | deep                                                                                                        |
| 29  | `core/Streams/ByteWriter.js`                                                                                                 | _port-only_ (no upstream file; rule-1 header explains it)                                                                      | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 30  | `core/Strings/CString.js`                                                                                                    | `core/Strings/CString.h`                                                                                                       | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 31  | `core/Strings/Format.js`                                                                                                     | _no direct upstream file_ — replaces `fmt::format` (ported helper)                                                             | ✅ documented                                                                                                                                                                                                                                                                                                          | mechanical                                                                                                  |
| 32  | `core/Strings/Iconv.js`                                                                                                      | `core/Strings/Iconv.h`                                                                                                         | metadata-only, manifest `replaced` (TextDecoder/TextEncoder stand in)                                                                                                                                                                                                                                                  | mechanical                                                                                                  |
| 33  | `core/Strings/String.js`                                                                                                     | `core/Strings/String.h`                                                                                                        | ✅ RTrim/LTrim/Explode against `WHITESPACE_STRING`                                                                                                                                                                                                                                                                     | sweep                                                                                                       |
| 34  | `core/Strings/StringConversion.js`                                                                                           | `core/Strings/StringConversion.cpp` + `.h`                                                                                     | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 35  | `core/Strings/StringMap.js`                                                                                                  | `core/Strings/StringMap.cpp` + `.h`                                                                                            | ✅ (2/2)                                                                                                                                                                                                                                                                                                               | mechanical                                                                                                  |
| 36  | `core/Strings/StringView.js`                                                                                                 | `core/Strings/StringView.h`                                                                                                    | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 37  | `core/Strings/UTF8Comparison.js`                                                                                             | `core/Strings/UTF8Comparison.cpp` + `.h`                                                                                       | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 38  | `core/Video/Pixels.js`                                                                                                       | `core/Video/Pixels.cpp` + `.h`                                                                                                 | ✅ deep-verified: format descriptors, `ReadRGBA` expand/masks, `WriteRGBA`, `PixelIterator::Advance` (trunc/mod semantics), ShaderTint/Greyscale/Sepia/Blend/Additive, the three blenders, `RGBBlendingPipeline` shift law. The JS "no uint8 wrap" hazard is compensated by explicit `& 0xff` in every place C++ wraps | deep                                                                                                        |
| 39  | `core/Video/RLE.js`                                                                                                          | `core/Video/RLE.h`                                                                                                             | ⚠️ documented deviation (r1682 W10-UIC-13, decisions archive + found-issues-archive): literal pixels advance `dataPos` and a leftward step re-seeks, where upstream's `Advance` never advances a literal and has no bounded progress; `decodeRLEData` bounds a short stream                                            | deep                                                                                                        |
| 40  | `core/Video/Video.js`                                                                                                        | `core/Video/Video.cpp` + `.h`                                                                                                  | ✅ 26/26 methods; `#host` logs each missing seam once (bounded set)                                                                                                                                                                                                                                                    | sweep                                                                                                       |
| 41  | `core/Video/AreaView.js`                                                                                                     | _no upstream counterpart_ — WED/TIS drawing lives in `core/Map.cpp`; this is the port's area-view helper                       | ⚠️ verify ownership in the Map slice (S2/S3)                                                                                                                                                                                                                                                                           | mechanical                                                                                                  |
| 42  | `core/Video/RgbaCanvas.js`                                                                                                   | _port-only raster helper_                                                                                                      | ⚠️ same                                                                                                                                                                                                                                                                                                                | mechanical                                                                                                  |
| 43  | `core/Audio/{Ambient,AmbientMgr,AudioBackend,AudioSettings,BufferCache,MusicLoop,Playback,PlaybackConfig,SpatialMonitor}.js` | `core/Audio/*`                                                                                                                 | ✅ AudioSettings 19/19, Playback 15/15, SpatialMonitor 6/6, Ambient 3/3; `AmbientMgr::Play`/`MusicLoop::FillBuffers` are the C++ thread loops, replaced by host-driven `tick`/`#fillBuffers` (documented); ❌ S1-04 (BufferCache duplicate)                                                                            | sweep                                                                                                       |
| 44  | `plugins/ZLibManager/ZLibManager.js`                                                                                         | `plugins/ZLibManager/*`                                                                                                        | ✅ 2/2 (thin wrapper over the injected codec)                                                                                                                                                                                                                                                                          | mechanical                                                                                                  |
| 45  | `plugins/DirectoryImporter/DirectoryImporter.js`                                                                             | `plugins/DirectoryImporter/*`                                                                                                  | ✅ 8/9 (`SearchIn`→`searchIn` folded)                                                                                                                                                                                                                                                                                  | sweep                                                                                                       |
| 46  | `plugins/KEYImporter/KEYImporter.js`                                                                                         | `plugins/KEYImporter/*`                                                                                                        | ✅ Open/ReadBIF offsets (8-byte sig, BifCount/ResCount/BifOffset/ResOffset, 12-byte BIF entries, \\and: path fixes, ASCIIZLen tail, ResRef+type+locator 14-byte rows), first-wins map emplace, `&0xFFF00000>>20` bifnum, `&0xffff` synonym mask                                                                        | deep                                                                                                        |
| 47  | `plugins/BIFImporter/BIFImporter.js`                                                                                         | `plugins/BIFImporter/*`                                                                                                        | ✅ ReadBIF (16/20-byte entries), GetStream masks (`&0x3fff`, `&0xfc000`), cache-then-original open order, BIFC chunk loop with rule-21 guards                                                                                                                                                                          | deep                                                                                                        |
| 48  | `plugins/PNGImporter/PNGImporter.js`                                                                                         | `plugins/PNGImporter/*`                                                                                                        | ✅ 6/6 core methods (codec is host-injected per `platform-interface.md`)                                                                                                                                                                                                                                               | mechanical                                                                                                  |
| 49  | `plugins/BMPImporter/BMPImporter.js`                                                                                         | `plugins/BMPImporter/*`                                                                                                        | ✅/🟡 `Read4To8` folded into the header decoder (name census 2 unmatched); RLE4/RLE8 + 1/4/8/16/24/32 bpp paths                                                                                                                                                                                                        | sweep                                                                                                       |
| 50  | `plugins/BMPWriter/BMPWriter.js`                                                                                             | `plugins/BMPWriter/*`                                                                                                          | ✅ 1/1                                                                                                                                                                                                                                                                                                                 | mechanical                                                                                                  |
| 51  | `plugins/ACMReader/ACMReader.js` (+ stub shims `decoder.js`/`unpacker.js`)                                                   | `plugins/ACMReader/*`                                                                                                          | 🟡 restructured: `CValueUnpacker`/`CSubbandDecoder` become `BitReader` + module functions (`unpackBand`/`synthesize`/`sparseValue`) — 22 of 26 upstream method names have no counterpart; **table/branch parity NOT verified** (see "Could not verify")                                                                | sweep, tables unverified                                                                                    |
| 52  | `plugins/WAVReader/WAVReader.js`                                                                                             | `plugins/WAVReader/*`                                                                                                          | ✅ 4/4 (one renamed), ⚠️ S1-16                                                                                                                                                                                                                                                                                         | sweep                                                                                                       |
| 53  | `plugins/OGGReader/OGGReader.js` + `vorbisfile.js`                                                                           | `plugins/OGGReader/*` + libvorbisfile C API                                                                                    | ✅ 3/4 (`read_samples` → `readSamples`), OV_HOLE handling equivalent                                                                                                                                                                                                                                                   | sweep                                                                                                       |
| 54  | `plugins/MUSImporter/MUSImporter.js`                                                                                         | `plugins/MUSImporter/*`                                                                                                        | ✅ 10/11                                                                                                                                                                                                                                                                                                               | mechanical                                                                                                  |
| 55  | `plugins/BIKPlayer/*.js` (10 files)                                                                                          | `plugins/BIKPlayer/*`                                                                                                          | ❌ metadata-only stubs (`replaced`), manifest agrees → S1-08                                                                                                                                                                                                                                                           | mechanical                                                                                                  |
| 56  | `plugins/MVEPlayer/*.js` (6 files)                                                                                           | `plugins/MVEPlayer/*`                                                                                                          | ❌ metadata-only stubs → S1-08                                                                                                                                                                                                                                                                                         | mechanical                                                                                                  |
| 57  | `plugins/VLCPlayer/VLCPlayer.js`                                                                                             | `plugins/VLCPlayer/*`                                                                                                          | ❌ metadata-only stub → S1-08                                                                                                                                                                                                                                                                                          | mechanical                                                                                                  |
| 58  | `plugins/NullSound/NullSound.js`                                                                                             | `plugins/NullSound/*`                                                                                                          | ❌ metadata-only stub → S1-09                                                                                                                                                                                                                                                                                          | mechanical                                                                                                  |
| 59  | `plugins/NullSource/NullSource.js`                                                                                           | `plugins/NullSource/*`                                                                                                         | ❌ metadata-only stub (same class of gap; no live caller)                                                                                                                                                                                                                                                              | mechanical                                                                                                  |
| 60  | `plugins/OpenALAudio/OpenALAudio.js`                                                                                         | `plugins/OpenALAudio/*` (695 lines)                                                                                            | ❌ metadata-only stub; the SDL path replaces the driver, so only the OpenAL-specific spatial-stereo split is lost                                                                                                                                                                                                      | mechanical                                                                                                  |
| 61  | `plugins/SDLAudio/SDLAudio.js`                                                                                               | `plugins/SDLAudio/SDLAudio.cpp` + `.h`                                                                                         | ✅ 34/36 (the two misses are `std::fill`/`tuple`), Enqueue/ConfigChannel/volume math/loop law verified; ❌ S1-13 (angle)                                                                                                                                                                                               | deep                                                                                                        |
| 62  | `plugins/SDLAudio/ChannelManager.js`                                                                                         | `plugins/SDLAudio/ChannelManager.cpp`                                                                                          | ✅ 4/4                                                                                                                                                                                                                                                                                                                 | sweep                                                                                                       |
| 63  | `plugins/SDLAudio/RingBuffer.js`                                                                                             | `plugins/SDLAudio/RingBuffer.h`                                                                                                | ✅ literal port of Consume/Fill (round/offset runners), mutexes dropped (single-thread host, documented) — first audit of this file                                                                                                                                                                                    | deep                                                                                                        |
| 64  | `plugins/SDLVideo/SDLVideo.js`                                                                                               | `plugins/SDLVideo/SDLVideo.cpp` + `.h`                                                                                         | ✅ 11/14 (BlitGameSprite/SetSurfacePalette live in `Video.js`/`SDLSurfaceSprite2D.js`)                                                                                                                                                                                                                                 | sweep                                                                                                       |
| 65  | `plugins/SDLVideo/SDL20Video.js`                                                                                             | `plugins/SDLVideo/SDL20Video.cpp` + `.h`                                                                                       | ✅ 36/39 (SwapBuffers is `swapBuffersImp`, CalculateCustomFullscreen folded); manifest `partial 90%`                                                                                                                                                                                                                   | sweep                                                                                                       |
| 66  | `plugins/SDLVideo/SDLSurfaceSprite2D.js`                                                                                     | `plugins/SDLVideo/SDLSurfaceSprite2D.cpp` + `.h`                                                                               | ✅ 22/22                                                                                                                                                                                                                                                                                                               | mechanical                                                                                                  |
| 67  | `plugins/SDLVideo/SDLPixelIterator.js`                                                                                       | `plugins/SDLVideo/SDLPixelIterator.h`                                                                                          | ✅                                                                                                                                                                                                                                                                                                                     | mechanical                                                                                                  |
| 68  | `plugins/SDLVideo/GamepadControl.js`, `DPadSoftKeyboard.js`                                                                  | same names `.cpp`                                                                                                              | ✅ 4/4, 9/10                                                                                                                                                                                                                                                                                                           | mechanical                                                                                                  |
| 69  | `plugins/SDLVideo/SDL.js`                                                                                                    | _port-only injector_ (`setSDL`, mirrors the injected PluginMgr driver)                                                         | ✅ documented                                                                                                                                                                                                                                                                                                          | mechanical                                                                                                  |
| 70  | `plugins/SDLVideo/{GLSLProgram,OpenGLEnv,SDL12Video,SDL12GamepadMappings,SDLSpriteRendererRLE,SDLSurfaceDrawing}.js`         | same names `.cpp/.h`                                                                                                           | 💀 metadata-only, manifest `replaced`: the GL branch (`OPENGL_BACKEND=None`) and the SDL1.2 driver are dead on this path; the drawing primitives live in `SDL20Video.js` (`drawRectImp` etc.)                                                                                                                          | mechanical                                                                                                  |
| 71  | `packages/platform-node/src/{filesystem,compression,pathfinder-worker,pathfinder-worker-entry}.js`                           | host adapter (no oracle)                                                                                                       | ✅ all seven write seams + case-insensitive resolve + `EEXIST`-is-success law; `openSync` throws ENOENT (caught by `openRO`, one uncaught site → S1-20)                                                                                                                                                                | sweep                                                                                                       |
| 72  | `packages/platform-web/src/*` (18 files)                                                                                     | host adapter (no oracle)                                                                                                       | ✅ filesystem/compression/save-overlay seams complete; ❌ `canvas-video.js` S1-14; `sdl-*` adapters verified against the proxy (19/19 calls)                                                                                                                                                                           | sweep                                                                                                       |
| 73  | `packages/sdl/src/*` (13 files + 3 render backends)                                                                          | libSDL2 / SDL_mixer semantics                                                                                                  | ✅ **all 167 `SDL.*` names the driver calls exist on `createSDL()`'s api object** (0 missing), and all 19 proxy functions the web adapters call exist; SDL_mixer laws per `mechanics/runtime/sdl-compatibility.md` verified at the call sites used by `SDLAudio`/`SDL20Video`                                          | runtime key census + sweep                                                                                  |

### S1-01 — `destroyInterface` omits two `~Interface` resets: `Spellbook::ReleaseMemory` and the two `WindowManager` cursor statics

|            |                                                                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| severity   | **P2**                                                                                                                                                                                     |
| kind       | `MISSING-METHOD`                                                                                                                                                                           |
| port       | `core/Interface.js:4435` (`destroyInterface`), `core/Spellbook.js:192` (`releaseMemory`, zero callers), `core/GUI/WindowManager.js:64–65` (`CursorMouseUp`/`CursorMouseDown`, never reset) |
| oracle     | `core/Interface.cpp:676–699` (`:678–679` the two cursor statics, `:694` the spellbook)                                                                                                     |
| confidence | high                                                                                                                                                                                       |

`~Interface` performs two resets the port's hand-written replacement omits. (a) `:693–694`
`Spellbook::ReleaseMemory(); // reset for tests, so globals can get regenerated` — the only caller in
the tree (`grep -rn ReleaseMemory --include=*.cpp` → `Interface.cpp:694`, `Spellbook.h:153`,
`Spellbook.cpp:57`). The port keeps the method (`Spellbook.releaseMemory`) but
`grep -rn "releaseMemory" packages/engine/src` returns only its own definition: `destroyInterface()`,
the explicit port of `~Interface`, never calls it, and neither does `bootEngine`. (b) `:678–679`
`WindowManager::CursorMouseUp = nullptr; CursorMouseDown = nullptr;` — the port's statics
(`WindowManager.js:64–65`) are assigned by `loadSprites` (`Interface.js:2950–2951`) and never cleared,
so a second boot keeps the previous boot's two cursor sprites alive as the only remaining references
(the `cursors` array itself _is_ cleared).

Effect: `SBInitialized` stays true, so on the second `bootEngine()` in one JS realm (a mode the port
supports and explicitly cleans up for — see the `destroyInterface` header comment and
`bootEngine`'s `destroyInterface()` call at `boot.js:1916`) `Spellbook.initializeSpellbook` early-returns
and the new boot keeps the previous boot's `NUM_BOOK_TYPES` / `IWD2Style` (BG2 vs IWD2 book layout).
Upstream's own comment says exactly why the reset exists.

Fix: add both resets to `destroyInterface()` — `Spellbook.releaseMemory()` and
`WindowManager.CursorMouseUp = WindowManager.CursorMouseDown = null;`.

### S1-02 — `core/Streams/Encryption.js` header describes a decryption policy the code no longer uses

|            |                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                  |
| kind       | `STALE`                                                                                                                 |
| port       | `core/Streams/Encryption.js:27–30` (comment) vs `core/Resources/game-sources.js:70–71` (code)                           |
| oracle     | `core/Streams/DataStream.cpp:19–39`, `plugins/IDSImporter/IDSImporter.cpp:15`, `plugins/2DAImporter/2DAImporter.cpp:21` |
| confidence | high                                                                                                                    |

The module header says: _"GemRB calls `CheckEncrypted` inside each importer's `Open()`, so decryption is
per-importer; we apply it once at the `ResourceScheduler` byte boundary … which gives every consumer
(text and binary alike) the same transparent view."_ The code does not do that: `game-sources.js:70–71`
reads `// DataStream::CheckEncrypted runs only in IDSImporter::Open (:15) / 2DAImporter::Open (:21).
return type === IE_2DA || type === IE_IDS ? decryptIfEncrypted(bytes) : bytes;` — i.e. exactly the
upstream per-importer scope. The stale paragraph describes a strictly broader policy (every resource
type) that would corrupt any non-IDS/2DA asset starting `FF FF`. Fix: rewrite the paragraph to the
gated policy; the code itself is right.

### S1-03 — `sliceStream` turns a failed parent read into a silently short `MemoryStream`

|            |                                       |
| ---------- | ------------------------------------- |
| severity   | **P3**                                |
| kind       | `SILENT-FAILURE`                      |
| port       | `core/Streams/SlicedStream.js:78–92`  |
| oracle     | `core/Streams/SlicedStream.cpp:82–99` |
| confidence | high                                  |

Upstream mallocs `size` bytes and ignores `Read`'s return, so a corrupt offset yields `size` bytes of
uninitialised-but-present data and the slice still reports `size`. The port maps the error to
`new Uint8Array(0)` but still passes `size` as the stream length
(`new MemoryStream(str.originalfile, data === StreamError ? new Uint8Array(0) : data, size)`), so the
resulting stream claims `size` bytes while holding zero: `read(size)` passes the `Pos + length > size`
test and returns a **short array with no error and no log** (rule 12). Every consumer that trusts the
slice length (BIF entry slices, `SlicedStream`-backed importers) then reads `undefined` for the tail
bytes — the exact `NaN` class the same file's `decodeRLEData` was fixed for (r1682 W10-UIC-13).
Fix: return `null` (or throw) with a rule-12 log naming offset/size when the parent read fails.

### S1-04 — the generic `LRUCache` is dead and its one upstream user is a hand-written duplicate

|            |                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                  |
| kind       | `BUG` (AGENTS rule 4: "no duplicated implementations")                                                                  |
| port       | `core/LRUCache.js:40` (zero instantiation sites) vs `core/Audio/BufferCache.js:29–85`                                   |
| oracle     | `core/LRUCache.h` + `core/Audio/BufferCache.h:32` (`using AudioBufferCache = LRUCache<BufferCacheEntry, BufferInUse>;`) |
| confidence | high                                                                                                                    |

`grep -rn "LRUCache" packages/engine/src` outside `core/LRUCache.js` finds only the re-export in
`index.js:583` and comment cites in `core/Audio/BufferCache.js` — nothing ever constructs an
`LRUCache`. Upstream's only user in this scope, `AudioBufferCache`, is a template alias for
`LRUCache<BufferCacheEntry, BufferInUse>`; the port re-implements the whole recency/eviction law by
hand on a `Map` (`BufferCache.js:37–85`) instead of instantiating the ported class. The behaviour I
checked matches (one eviction before insert, duplicate key is a no-op, unreferenced tail always
evictable, `Disposable()` predicate), so this is structural, not behavioural — but it is two copies of
one law, and the generic class is untested by any caller. Fix: `class AudioBufferCache extends
LRUCache` (or a thin factory) and delete the duplicate.

### S1-05 — `sanityCheck` throws where upstream logs and continues

|            |                                   |
| ---------- | --------------------------------- |
| severity   | **P3**                            |
| kind       | `BUG`                             |
| port       | `core/InterfaceConfig.js:329–335` |
| oracle     | `core/InterfaceConfig.cpp:35–40`  |
| confidence | high                              |

Upstream `SanityCheck(ver)` calls `error("Core", "Version check failed: …")` — a log at ERROR level,
and control returns to the caller (GemRB keeps running with a mismatched plugin/core version; the whole
point of the check is a diagnostic, not a gate). The port `throw new Error(...)`. Any caller that
reaches this aborts the boot where upstream would continue. Fix: `Log(ERROR, "Core", …)` and return
false, per rule 12's "log, don't throw" convention.

### S1-06 — `loadFromDictionary` drops upstream's `Invalid GamePath` warning

|            |                                                                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                       |
| kind       | `SILENT-FAILURE`                                                                                                                             |
| port       | `core/InterfaceConfig.js:198–232`                                                                                                            |
| oracle     | `core/InterfaceConfig.cpp:249–281` (`Log(WARNING, "Interface", "Invalid GamePath detected ({}), guessing from the current dir!", testPath)`) |
| confidence | high                                                                                                                                         |

Upstream logs a WARNING naming the bad path before it starts guessing (`..`, `../..`, `demo`, …). The
port reproduces the guessing chain verbatim with no log at all on any of the four fallbacks, so a
mis-pointed `GamePath` silently runs against a different directory. Rule 12 requires the line. Fix:
port the `Log(WARNING, …)` at the head of the guess chain (and one at each fallback that succeeds is a
reasonable port addition).

### S1-07 — `MoviePlayer`'s `getMicroseconds` seam is supplied by no host (latent frozen-clock law)

|            |                                                                                     |
| ---------- | ----------------------------------------------------------------------------------- |
| severity   | **P3**                                                                              |
| kind       | `HOST-LEAK` (unsupplied DI seam)                                                    |
| port       | `core/MoviePlayer.js:120` (`services.getMicroseconds`), `:126` (`services.sleep`)   |
| oracle     | `core/MoviePlayer.cpp:102–126` (`steady_clock::now`, `std::this_thread::sleep_for`) |
| confidence | high                                                                                |

`node scripts/report-unsupplied-services.mjs` lists `getMicroseconds` with exactly two reads
(`MoviePlayer.js:18,120`) and **no definition anywhere in the engine, apps/game or platform-web**, so
`getCurrentTime()` always takes the refusal branch (returns 0 after one warning). With `time - lastTime
== 0`, `timerWait` sleeps `frameWait - 0` — i.e. the full frame — so a movie decoder that trusted the
clock would run at the sleep interval, never skipping. Today no decoder exists (BIK/MVE/VLC are stubs,
S1-08/S1-09), so nothing observable breaks; the law is dead rather than wrong. Fix: wire the seam in
`bootEngine` from the injected `time` service (or the same clock `setTimerClock` installs) when the
movie path lands.

### S1-08 — movies: BIK/MVE/VLC players are metadata-only stubs, so `PlayMovie` cannot play anything

|            |                                                                                                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3** (documented postponement; P1 the day a movie must play)                                                                                                                                                                          |
| kind       | `MISSING-FILE`                                                                                                                                                                                                                          |
| port       | `plugins/BIKPlayer/*.js` (10 files, 8 lines each), `plugins/MVEPlayer/*.js` (6), `plugins/VLCPlayer/VLCPlayer.js`                                                                                                                       |
| oracle     | `plugins/BIKPlayer/BIKPlayer.cpp` (1468 lines) + `GetBitContext/dct/fft/mem/rational/rdft` (1033), `plugins/MVEPlayer/MVEPlayer.cpp` (448) + `mvevideodec8/16` (1551) + `mveaudiodec.cpp` (65), `plugins/VLCPlayer/VLCPlayer.cpp` (161) |
| confidence | high                                                                                                                                                                                                                                    |

Every file is the generated 8-line metadata header with `Readiness: replaced`; the manifest agrees
(`not-started`, 0 %). `Interface::PlayMovie` is ported (`core/Interface.js:3760`, `playMovie`) but
`MoviePlayer.play`'s `decodeFrame()` returns `false` and `bootEngine` takes a `makeMoviePlayer` hook
that no host passes (`grep -rn makeMoviePlayer apps/game` → none). Consequences: `PlayMovie` walks its
ref-resolution and `SetEventFlag`/`goto` shell with a player that always ends immediately; BG2:EE's
chapter movies (the `PlayMovie` action, `GUIMOVIE`) can never render. This is the AGENTS "movies
skipped for now" decision, so it is a gap to record, not a regression — but the ~3.2 kloc of oracle
codec is the largest unported block in my scope by far.

### S1-09 — `plugins/NullSound` (the SDL `"none"` audio driver) has no counterpart; the port uses a null driver

|            |                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                            |
| kind       | `MISSING-FILE`                                                                                                                                    |
| port       | `plugins/NullSound/NullSound.js` (metadata-only), `boot.js:2042–2053` (`audioBackend = null`)                                                     |
| oracle     | `plugins/NullSound/NullSound.cpp:11–24` (`CreatePlaybackSource`/`CreateStreamable`/`LoadSound` returning null handles), `Interface.cpp:1095–1105` |
| confidence | medium                                                                                                                                            |

Upstream registers NullSound as a real driver named `none` (`PLUGIN_DRIVER(NullSound, "none")`,
`NullSound.cpp:30–32`); `config.AudioDriverName = "none"` (`-q`, `InterfaceConfig.cpp:30x`) then boots
the full audio object graph (`MusicMgr`, `AudioPlayback`, `AmbientMgr`, `MusicLoop`, `SpatialMonitor`)
with handles that are inert. The port instead sets the canonical `audioDriver` store to `null` and
leaves the wrappers to null-check. I did **not** find a crash on the null path (`core/Audio/Playback.js`
guards `this.source`, `PlaybackHandle.isPlaying` returns false at `:58`), so this is a structural gap
rather than a live bug: any future caller that assumes `getAudioDrv()` returns a driver (as upstream's
`GetAudioDrv()->SetupNewStream` does) has no inert object to talk to. Record and decide; do not port
NullSound merely for symmetry.

### S1-10 — `MemoryStream.clone()` copies the encryption/big-endian flags upstream drops

|            |                                       |
| ---------- | ------------------------------------- |
| severity   | **P3**                                |
| kind       | `DEVIATION-UNDOCUMENTED`              |
| port       | `core/Streams/MemoryStream.js:41–46`  |
| oracle     | `core/Streams/MemoryStream.cpp:25–30` |
| confidence | high                                  |

Upstream `Clone()` is `new MemoryStream(originalfile, copy, size)` — the new stream starts
`Encrypted = false`, `IsDataBigEndian = false`, and `size` is the _already decremented_ size of an
encrypted parent, so an upstream clone of an encrypted stream is subtly broken. The port copies both
flags onto the clone (arguably the sane reading) but does not say so in the comment, which claims plain
"deep copy". Under AGENTS rule 1/11 an intentional fix like this needs the deviation sentence and a
decisions.md line. Behavioural impact today: `SlicedStream`'s ctor clones the parent
(`SlicedStream.js:30`) and a BIF slice of an encrypted stream would now decrypt where upstream would
not — unreachable on BG2 (only IDS/2DA are encrypted and neither is sliced), hence P3.

### S1-11 — `AddGameOverrides(home=true)` (the EE user-profile arm) is almost entirely missing, and its one hook no host supplies

|            |                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| severity   | **P1**                                                                                                                                                                                                                         |
| kind       | `MISSING-FEATURE`                                                                                                                                                                                                              |
| port       | `core/Interface.js:2362–2380` (only 2 of 7 sources), `core/InterfaceConfig.js:85` (`GameProfile = "gemrb"`), `boot.js:1908` (`userProfilePath = ""` default) — no host passes it (`grep -rn userProfilePath apps/game` → none) |
| oracle     | `core/Interface.cpp:208–253` (`AddGameOverrides(true, config)`), called at `:353`                                                                                                                                              |
| confidence | high                                                                                                                                                                                                                           |

Upstream's home arm does, in this order: (1) `basePath = UserProfilePath()`, bail if empty; (2) read
`<GamePath>/engine.lua` for `engine_name` and set `config.GameProfile` from it (fallback
`"Infinity Engine - Enhanced Edition"`, then `MakeDirectory(basePath)`); (3) add, with `RM_SILENT`:
`<profile>/movies` (i18n), `<profile>/movies`, `<profile>/portraits`, `<profile>/sounds` (i18n),
`<profile>/sounds`, `<profile>/scripts`, `<profile>/override` — all _before_ the game-side arm. The
port adds only "Profile portraits" and "Profile scripts", gated on a truthy
`pathJoin(userProfilePath, config.GameProfile)`, and:

- `userProfilePath` is never supplied by the only shipping host (`boot.js:1908` defaults it to `""`,
  `apps/game/main.js:548` passes no `userProfilePath`), so even those two sources are dead code;
- `config.GameProfile` is never derived from `engine.lua` (the only `engine.lua` use in the tree is the
  EE-detection marker at `game-sources.js:113`), so it stays `"gemrb"` and could not name the EE
  profile folder even if the path were supplied;
- the profile `override`, `sounds` and `movies` sources have no counterpart at all.

On BG2:EE — the project's primary target (AGENTS "Default target and sequencing") — that is where the
engine writes and reads the user's `characters/`, `portraits/` and save overlays, so a player's own
portraits/characters are invisible to `getResourceDirectory(..., profile=true)` and any override
content in the profile folder is never found. Fix: port the engine.lua profile discovery + the seven
mounts, and have `createGameSources` derive `userProfilePath` from the filesystem it is given (or add it
to the `bootEngine` contract and pass it from `apps/game`).

### S1-12 — three in-scope comments still describe the deleted `@grb/core` package as live

|            |                                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                 |
| kind       | `STALE`                                                                                                                                |
| port       | `core/ResourceMgr.js:14–17`, `core/Streams/DataStream.js:21`, `core/Logging/Logger.js:21` (and `core/WorldMap.js:14` outside my scope) |
| oracle     | n/a (AGENTS rule 4: "The former `@grb/core` package has been **deleted** … Do not reintroduce a separate core package")                |
| confidence | high                                                                                                                                   |

`grep -rn "@grb/core" packages/engine/src` → 47 hits, mostly harmless provenance ("folded into the
engine from @grb/core"), but these claim code _is_ there now:

- `ResourceMgr.js:15` "concrete decode paths are already ported byte-exact in @grb/core (the importer plugins)" — contradicts the same file's own header ("concrete decode lives in the engine's own importer plugins") and the package does not exist.
- `DataStream.js:21` "The encryption key is reused from @grb/core … (encr.js)" — the key now lives in `core/Streams/Encryption.js`.
- `Logger.js:21` "The behavioral law is also ported in @grb/core/logging.js" — the law is `core/Logging/Logging.js`.

Fix: point them at the in-engine homes. (A `grep` gate in `scripts/port-metadata.test.js` style would
keep this from drifting back.)

### S1-13 — `SetChannelPosition` truncates the angle before dividing by π (spatial audio off by up to 1°)

|            |                                    |
| ---------- | ---------------------------------- |
| severity   | **P2**                             |
| kind       | `BUG`                              |
| port       | `plugins/SDLAudio/SDLAudio.js:58`  |
| oracle     | `plugins/SDLAudio/SDLAudio.cpp:27` |
| confidence | high                               |

Upstream: `int16_t angle = static_cast<int16_t>(AngleFromPoints(p1, p2) * 180 / M_PI + 90);` —
`AngleFromPoints` returns `float_t` (= `float`, `Geometry.h:17`), so the product `angle * 180` rounds to
float32, the `/ M_PI` and `+ 90` are double, and the single truncation is the `int16_t` cast.

The port writes `Math.trunc(Math.fround(angleFromPoints(p1, p2) * 180) / Math.PI + 90)`: the
`Math.fround` correctly models the float32 product, but the **`Math.trunc` around that product is not
in the oracle** — it quantises the angle to whole units _before_ the π division, i.e. a systematic
error of up to 1/π ≈ 0.32 in the pre-cast degrees, so the emitted int16 angle differs by 1° whenever
the true value falls inside that band (roughly a third of all angles). The adjacent comment
("`:27 int16_t(AngleFromPoints(p1, p2) * 180 / M_PI + 90): float × int, then double`") describes the
correct arithmetic, which is how the slip is visible.

Impact: `SDL.Mix_SetPosition(channel, angle, distance)`; stereo panning quantises by quadrant
(`effect_position.c`, per `mechanics/runtime/sdl-compatibility.md`), so most differences are inaudible, but the quadrant
boundaries are exactly where a 1° error flips the pan, and >2-channel hardware pans per degree. Every
spatial sound (footsteps, combat, voiced positions) goes through this call.

Fix: `let angle = Math.trunc((Math.fround(angleFromPoints(p1, p2)) * 180) / Math.PI + 90);` — fround the
float return value (not the product of the double 180), then a single truncation. Add a command-level
unit pin (the file has no numeric test for the angle).

### S1-14 — `createCanvasVideo` is not a conforming `Video` driver: 12 contract members missing, two of them on the live drawing path

|            |                                                                                                                                                          |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P1** (on the `?video=canvas` backend; the SDL driver is the default and is complete)                                                                   |
| kind       | `MISSING-METHOD`                                                                                                                                         |
| port       | `packages/platform-web/src/canvas-video.js` (seam object at `:445–481`)                                                                                  |
| oracle     | `core/Video/Video.h:118,134,140,142,144,146,162–165,198` (all pure virtual `= 0`), plus `docs/engine/platform-interface.md` "video (drawing primitives)" |
| confidence | high                                                                                                                                                     |

`core/Video/Video.js` dispatches every native operation through `#host(<name>)`; the 33 names it can ask
for are `newVideoBuffer, createDriverDisplay, setFullscreenMode, init, setWindowTitle, toggleGrabInput,
captureMouse, startTextInput, stopTextInput, inTextInput, touchInputEnabled, configurePointer, setGamma,
createSprite, blitSpriteNativeClipped, blitVideoBuffer, blitVideoBufferScaled, blitVideoBufferFully,
drawCircleImp, drawEllipseImp, drawLineImp, drawLinesImp, drawPointImp, drawPointsImp, drawPolygonImp,
drawRectImp, drawRawGeometry, getDisplayRefreshRate, getMilliseconds, getVirtualRefreshCap,
swapBuffersImp, wait, pollEvents` (+ `destroyVideoBuffer`, `canDrawRawGeometry`, `getScreenshot` as
optional `services.*` reads). A census of the three hosted drivers against that list:

| driver                                                             | missing seams                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `canvas-video.js` (default `apps/game` fallback + `?video=canvas`) | **12**: `init`, `setWindowTitle`, `toggleGrabInput`, `startTextInput`, `stopTextInput`, `inTextInput`, `touchInputEnabled`, `configurePointer`, `setGamma`, `blitVideoBufferFully`, `drawRawGeometry`, `getMilliseconds` |
| `pixi-video.js`                                                    | 10: the same list minus `init`/`blitVideoBufferFully`                                                                                                                                                                    |
| `video.js` (legacy `VideoService`)                                 | 33 (it implements the _older_ `VideoService`, not the `Video` driver contract — documented)                                                                                                                              |

Two matter on the live path:

1. **`blitVideoBufferFully`** — `core/GUI/Window.js:260` calls it for every window that owns a
   `scaleBuffer` (the upstream `Window.cpp:208` line, byte-for-byte). On the canvas backend the call
   reaches `#host`, logs `Missing video driver seam: blitVideoBufferFully` once, and the whole scaled
   window is never composited. That is a rendering hole, not a cosmetic gap.
2. **`startTextInput`/`stopTextInput`/`inTextInput`** — the CHU text-field focus path (`Video.h:140–142`,
   used by character naming/save naming). The canvas backend cannot open a host text field at all and
   `inTextInput()` is permanently false.
   `setGamma` (brightness/contrast from `gem-<ini>`, `Interface.cpp:459–466`) and `toggleGrabInput`
   (`Video.h:134`) are dropped the same way.

`init` is also missing, which is why the faithful `initVideo()` (S1-15) would _refuse_ this driver: its
guard logs `Cannot initialize video driver: Init method unavailable` and throws.

Fix: either complete the canvas driver (at minimum `blitVideoBufferFully`, the text-input trio and
`init`) or delete it and make the SDL driver the only video path (`mechanics/runtime/sdl-compatibility.md` already calls
the canvas/pixi drivers "the older drivers"); a driver that fails 12 pure-virtual members should not be
selectable.

### S1-15 — `initVideo`/`initAudio` are dead laws: `bootEngine` hand-rolls a weaker version

|            |                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| severity   | **P2**                                                                                                                   |
| kind       | `MISSING-METHOD` (dead seam)                                                                                             |
| port       | `core/Interface.js:772` (`initVideo`), `:821` (`initAudio`); `boot.js:2035–2053` (the inline version)                    |
| oracle     | `core/Interface.cpp:1083–1092` (`InitVideo`), `:1095–1105` (`InitAudio`), both called from the ctor at `:319` and `:580` |
| confidence | high                                                                                                                     |

`Interface::InitVideo` is a hard gate upstream: no driver → `ThrowException("No Video Driver
Available.")`; `Init() == GEM_ERROR` → `ThrowException("Cannot Initialize Video Driver.")`.
`Interface::InitAudio` likewise (`Failed to load/initialize sound driver.`). The port has one faithful
implementation of each (`initVideo`, `initAudio`) — and **nothing calls either** (`grep -rn initVideo`
→ only the definition and the `index.js` re-export). `bootEngine` instead does
`setVideoDriver(video)` with a WARNING when `video` is absent, and its own `new SDLAudioBackend(audio)`

- `driver.init()` with a log-only failure. That is a documented deviation for the headless harness
  (the boot comment says so and cites rule 12), so the _behaviour_ is legal — but the faithful pair is
  left in the tree as a trap: the day a host wires `initVideo()` it will throw on any driver that has no
  `init()` (see S1-13/S1-14) and abort a game the inline path boots fine. Two implementations of one law,
  one of them wrong for the shipped drivers.

Fix: make `bootEngine` call `initVideo`/`initAudio` with a `headless` flag that downgrades the throw to
the documented warning, and delete the inline duplicate.

### S1-16 — WAV `ReadSamplesIntoChannels` returns a different frame count than upstream (undocumented fix)

|            |                                          |
| ---------- | ---------------------------------------- |
| severity   | **P3**                                   |
| kind       | `DEVIATION-UNDOCUMENTED`                 |
| port       | `plugins/WAVReader/WAVReader.js:172–198` |
| oracle     | `plugins/WAVReader/WAVReader.cpp:81–110` |
| confidence | high                                     |

Upstream seeds `totalSamples = samplesRead` (the first chunk) and then, **inside** the loop, does
`totalSamples += samplesRead` _before_ reading the next chunk — so the first chunk is counted twice:
after one iteration `totalSamples == 2 * first`, and the loop bound
`totalSamples <= numSamples` is reached roughly twice as fast. The ACM (`ACMReader.cpp:99–131`) and OGG
(`OGGReader.cpp:124–165`) siblings instead add the _next_ read (the shape the port reproduces there), so
WAV is the outlier — a genuine upstream accounting bug. The port adds the next read for WAV too, which
is the sane behaviour but is not stated as a deviation (unlike the file's r1705 note about the 4096-byte
chunk size).

Blast radius: the return value is the frame count the caller uploads
(`OpenALAudio.cpp:617–621`: `alBufferData(..., actualSamples * 2, ...)` over a `numSamples*2`-byte
buffer) — upstream's inflated count over-reads the vector; the port's is exact. OpenALAudio is a stub
in the port, so nothing observable differs today. Fix: keep the corrected count, record it in
`decisions.md` and pin it with a unit test (`WAVReader` currently has no channel-split test).

### S1-17 — no `GemRB.log` writer: upstream always attaches one

|            |                                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                                                                                                            |
| kind       | `MISSING-FEATURE`                                                                                                                                                                                                                 |
| port       | `core/Logging/Logging.js` (`addLogWriter` exists; no production caller), `boot.js` (no log-file open)                                                                                                                             |
| oracle     | `core/Logging/Logging.cpp:98–118` (`addGemRBLog`, registered `PLUGIN_INITIALIZER(addGemRBLog)`: always opens `<GamePath>/GemRB.log`, falls back to `<CachePath>/GemRB.log`, else logs `"Could not create a log file, skipping!"`) |
| confidence | high                                                                                                                                                                                                                              |

GemRB unconditionally creates a log file at boot through a plugin initializer, regardless of
`config.Logging`; the port writes only to the host console/`sink` (`mainLogger`). `grep -rn "GemRB.log"`
finds nothing in `packages/` or `apps/`, and `addLogWriter` has test-only callers. The `Logging`
config field is honoured for the console filter but the on-disk artifact a support request needs is
absent. News-host work (a Node/Electron host) will want it. Fix: a `Logging.cpp:98–118` port behind the
host's filesystem write seam, since the browser has no `<GamePath>` write access — that is a
`platform-*` capability, so add it there and record the deviation.

### S1-18 — `mainLoopFrame` sweeps timers with the _current_ clock; `Interface::Main` uses the sample from the previous frame

|            |                                                                                                          |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                   |
| kind       | `BUG`                                                                                                    |
| port       | `core/Interface.js:4322–4340` (`const now = opts.getMilliseconds?.() ?? Date.now(); updateTimers(now);`) |
| oracle     | `core/Interface.cpp:1029–1039` (the loop's `time` is assigned _after_ the timer sweep, at `:1052`)       |
| confidence | high                                                                                                     |

In `Main`, `tick_t time = GetMilliseconds();` is taken once before the loop and then re-sampled at
`:1052`, _after_ the timer sweep and the flag/event handling. So each iteration's
`it->Update(time)` uses the timestamp from the previous iteration's mid-loop sample — one frame stale.
`mainLoopFrame` samples `now` at the top and sweeps the deque with it, so a timer set during the
previous frame's `GameLoop` fires up to one frame earlier than upstream. Anything that counts frames
through `Interface::SetTimer` (the `Control` action-repeat timer, `Timer` users) is affected by that
one-frame shift; nothing about the tick/game-state gate differs (`oneTick`, `lastGameUpdate`,
`drawWindows`, the FPS HUD all match line for line).

Fix: hoist the sample (`let time = opts.getMilliseconds?.() ?? Date.now()` outside the frame, pass it
in and return it), exactly as `Main` does.

### S1-19 — resource-cache memo maps have no bound (each entry bounded by content, not by count)

|            |                                                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                                                                          |
| kind       | `LOOP-OOM`                                                                                                                                                                                      |
| port       | `boot.js:1058–1105` (`tables`, `parsed`, `areas`, `searchmaps`, `ids`, `pros`, `bcs`, `dlgs`, `vvcs`, `bamFactories`)                                                                           |
| oracle     | n/a — the port-invented cache layer (GemRB re-decodes on every `GetResourceStream`, AGENTS rule 11's example; the only upstream caches are `AnimationFactory`'s and `MapCache`'s, both bounded) |
| confidence | medium                                                                                                                                                                                          |

Ten `Map`s memoise decoded resources for the life of the boot. Area/searchmap entries _are_ evicted
(`boot.js:1373–1406` mirrors `Game.cpp:817` `DelMap` and clears on game reset), which is the heaviest
class, but nothing bounds `tables`/`parsed`/`ids`/`bcs`/`dlgs`/`vvcs`/`bamFactories`: rule 21 asks for
"a bound or eviction" on every cache. In practice each is capped by the install's resource universe
(a few thousand small entries), so I found no provable leak — this is a rule-21 paperwork gap plus the
risk that a future host loops over a large map set. Fix: state the bounding argument in the file header
(or add an LRU with the `LRUCache` that is currently dead, S1-04).

### S1-20 — one uncaught `filesystem.openSync` on the music path can abort a track load

|            |                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                                        |
| kind       | `SILENT-FAILURE` / robustness                                                                                                                                 |
| port       | `boot.js:3177` (`const f = filesystem.openSync(p);` — no try/catch, only an `existsSync` guard)                                                               |
| oracle     | n/a (adapter contract): `openSync` is documented to _throw_ `ENOENT` (`platform-node/filesystem.js:142–151`), unlike the other three call sites which wrap it |
| confidence | high                                                                                                                                                          |

`bootEngine`'s `openPlaylist` callback (the `MUSImporter` seam) probes `existsSync(p)` and then opens
without a `try`. A permission error, a directory-shaped entry or a TOCTOU deletion throws out of the
engine's music loader instead of the rule-12 log the sibling sites use (`boot.js:714, 786, 3149` all
catch and log `TLK probe …` / `music playlist …`). Fix: wrap in `try/catch` and log
`music file unreadable: ${p}` at WARNING, returning null like the "not found" branch.

### S1-21 — browser vocabulary inside `core/`: the raster buffer is called `canvas`

|            |                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| severity   | **P3**                                                                                                                                                                                                                                |
| kind       | `HOST-LEAK` (naming only, no functional access)                                                                                                                                                                                       |
| port       | `core/Video/AreaView.js:34,113,290,303,336,346,368–369,379` (local `canvas = new RgbaCanvas(...)`), `core/Video/RgbaCanvas.js` (the class)                                                                                            |
| oracle     | AGENTS rule 14 ("must not reference, assume, or even mention the DOM, `document`/`window`/`navigator`, **canvas elements** … neither in code nor in comments") vs `core/Video/Video.h`'s own name for the same concept: `VideoBuffer` |
| confidence | high                                                                                                                                                                                                                                  |

A precise grep for real DOM access in `packages/engine/src` returns **0** hits
(`\bdocument\b|\bnavigator\b|localStorage|elementFromPoint|getContext(`) — the engine never touches a
browser API. But `AreaView.js` names its engine-side RGBA raster `canvas` and types it `RgbaCanvas`,
which is exactly the vocabulary rule 14 asks the engine not to carry (upstream calls the same object a
`VideoBuffer`, `core/Video/Video.h:36–60`). It costs nothing to align: `videoBuffer` / `RgbaVideoBuffer`.
Behavioural impact: none. Recorded because the rule is explicit and a grep gate could then be made exact.

## Summary

| kind                     | P0    | P1        | P2               | P3                      | total  |
| ------------------------ | ----- | --------- | ---------------- | ----------------------- | ------ |
| `MISSING-METHOD`         | 0     | 1 (S1-14) | 2 (S1-01, S1-15) | 0                       | 3      |
| `MISSING-FEATURE`        | 0     | 1 (S1-11) | 0                | 1 (S1-17)               | 2      |
| `MISSING-FILE`           | 0     | 0         | 0                | 2 (S1-08, S1-09)        | 2      |
| `BUG`                    | 0     | 0         | 1 (S1-13)        | 3 (S1-04, S1-05, S1-18) | 4      |
| `STALE`                  | 0     | 0         | 0                | 2 (S1-02, S1-12)        | 2      |
| `SILENT-FAILURE`         | 0     | 0         | 0                | 3 (S1-03, S1-06, S1-20) | 3      |
| `DEVIATION-UNDOCUMENTED` | 0     | 0         | 0                | 2 (S1-10, S1-16)        | 2      |
| `LOOP-OOM`               | 0     | 0         | 0                | 1 (S1-19)               | 1      |
| `HOST-LEAK`              | 0     | 0         | 0                | 2 (S1-07, S1-21)        | 2      |
| **total**                | **0** | **2**     | **3**            | **16**                  | **21** |

**No P0 finding.** The boot spine itself is sound: `Interface`'s construction order, the resource
search-path order (cache → mods → override → data → CD → chitin.key → language BIFs → unhardcoded), the
KEY/BIF/BIFC parsers, the stream/encryption layer, `Pixels`/`RLE`, `GlobalTimer`, `KeyMap`,
`ResourceManager` and the SDL proxy contract all check out line by line, and the manifest's "verified"
labels for them hold up. The two P1s are (a) a missing upstream _source path_ for BG2:EE
(`AddGameOverrides(home)`), and (b) a selectable video driver that fails 12 pure-virtual members of the
contract it implements.

## Verified clean (this session, with what was actually compared)

- `core/Streams/DataStream.js` — scalar sign extension (`readWordSigned`/`readByteSigned`), `>>> 0` on
  dwords, `ReadLine`'s lone-\r rewind and `maxlen-1` underflow quirk, `WriteFilling`'s 256-byte chunks,
  `readRegion(asPoints)`: all match `DataStream.cpp/h`. `checkEncrypted` + `readDecrypted` match
  `CheckEncrypted`/`ReadDecrypted` including the pre-increment `Pos`.
- `core/Streams/Encryption.js` — the 64 key bytes are byte-identical to `GEM_ENCRYPTION_KEY`.
- `core/Streams/MemoryStream.js`, `PosixFile.js`, `SlicedStream.js` (except S1-03), `LRUCache.js`,
  `core/Video/Pixels.js`, `plugins/SDLAudio/RingBuffer.js`, `core/Audio/BufferCache.js`,
  `core/ResourceManager.js`, `plugins/KEYImporter`, `plugins/BIFImporter`, `core/KeyMap.js`.
- `plugins/SDLAudio/SDLAudio.js` — `Enqueue`'s reserved/channel dance, `Mix_VolumeChunk`
  (`MIX_MAX_VOLUME * vol / 100` truncated), `ConfigChannel`, `Stop`/`StopLooping`/`SetVolume`,
  `hasFinishedPlaying`, `AudioPoint` config copy.
- `packages/sdl` — **167/167** `SDL.*` names called by `plugins/SDLVideo` exist on `createSDL()`'s api
  object; **19/19** proxy functions called by the four `platform-web/sdl-*` adapters exist; every
  `createSDL` hook the browser needs (`backend`, `canvas`, `createWebGLBackend`, `refreshRate`,
  `setFullscreen`, `captureMouse`, `pumpEvents`, `showCursor`, `setWindowTitle`, `log`, `audio`) is
  supplied by `sdl-video.js`/`sdl-audio.js`.
- `packages/platform-node/src/filesystem.js` / `platform-web/src/{save,cache,http,}-filesystem.js` —
  every `GameFilesystem` member named in `docs/engine/platform-interface.md` (`openSync`,
  `existsSync`, `isDirectorySync`, `listSync`, `modificationTimeSync`, `resolveAbsolutePathSync`; the
  write five `makeDirectorySync`, `writeFileSync`, `unlinkSync`, `removeDirectorySync`,
  `renameDirectorySync`) is implemented by the adapter that needs it; the write seams exist only where
  documented (`save-filesystem`, node).
- `core/Logging/*` — LogLevel values, the `msg.level >= LL` threshold, the writer chain and the
  `INTERNAL` special case; `MainLogger`'s additions are bounded.
- Rule 14 (no browser vocabulary): `grep -rn "\bdocument\b|\bnavigator\b|localStorage|elementFromPoint|getContext(" packages/engine/src`
  → **0 hits**. `window.` hits are all the engine's own `Window` GUI objects. The only DOM-worded
  identifiers are `canvas`/`RgbaCanvas` in `core/Video/AreaView.js` (an engine-side RGBA raster, no DOM
  access) — see S1-21 for the naming note.
- Rule 12 (no silent failures): `grep -rn "catch\s*{" packages/engine/src` → **5** bare-catch sites, and
  both in my scope are compliant: `boot.js:4628` logs inside the block, and `core/Strings/Format.js:142`
  carries the comment "Reporting the error through the logger would recurse into this formatter" (a
  documented, physical recursion exception). No `catch` in the S1 scope swallows without a line or a
  stated reason.

## Could not verify

- **`plugins/ACMReader`'s bit-exact decode** — the port restructures `CValueUnpacker`
  (18 methods) and `CSubbandDecoder` (4 methods) into `BitReader` + `unpackBand`/`synthesize`/
  `sparseValue` and the `SPARSE`/`GROUPED` maps. Verifying parity needs a byte-level comparison of
  `Table1[27]`/`Table2[125]`/`Table3[121]`, the 32-entry `Fillers` table and the subband/FFT math
  against the port's tables and its `synthesize` — that is a day of work, not a census, and the file
  is named by 13 prior docs. **Unverified: the ACM table contents and the synthesis loop.** A real-disc
  A/B (same .acm → same PCM hash) would settle it and is the recommended next step.
- **`plugins/PNGImporter`/`BMPImporter` pixel output** — the codec half is host-injected; I checked the
  method surface and header parsing only, not the per-bit-depth expansion. Prior audits claim byte
  parity; I did not re-derive it.
- **`core/Video/AreaView.js`, `core/Video/RgbaCanvas.js`, `core/Audio/*` runtime behaviour** — these are
  host-seam/rendering helpers whose oracle is spread over `Map.cpp`/`Video.cpp`/`Audio*`; they are in
  my file scope but their behaviour belongs to the Map/Video audit slices. I verified only that they
  have no uncontested upstream counterpart and no host vocabulary.
- **`SDL20Video.cpp`'s 1121 lines** — my pass was a 36/39 method census plus the `swapBuffersImp` /
  blit / draw-primitive sites that `Video.js` calls; the stencil/`BlitSpriteNativeClipped` pixel loop
  bodies were not re-derived (the `mechanics/runtime/sdl-compatibility.md` law is the reference and the three backends are
  pinned byte-identical by a prior probe).
- **Live/probe evidence** — none: per the BRIEF I ran no engine boot, no test suite, no browser probe.
  Every "impact" statement above is a code-path argument, not an observation.

## Inventory notes (whole scope)

- **Oracle files with no JS file in this scope:** `core/Logging/Loggers/*` other than `Stdio` — the
  oracle only ships `Stdio.cpp` (checked: `ls core/Logging/Loggers`), so nothing is missing;
  `core/Streams/File.h` is a pure interface (metadata stub + `Resources/contracts.js` typedefs);
  `plugins/BIKPlayer|MVEPlayer|VLCPlayer|NullSound|NullSource|OpenALAudio` are the documented stubs
  (S1-08/S1-09); `plugins/SDLVideo/{GLSLProgram,OpenGLEnv,SDL12*,SDLSpriteRendererRLE,SDLSurfaceDrawing}`
  are the dead GL/SDL1.2 branch (manifest `replaced`) with their drawing code folded into
  `SDL20Video.js`.
- **JS files with no oracle counterpart (host seams / invented modules, all documented):** `boot.js`,
  `index.js`, `core/Resources/*` (6), `core/Streams/ByteWriter.js`, `core/Video/{AreaView,RgbaCanvas}.js`,
  `core/Strings/Format.js`, `plugins/SDLVideo/SDL.js`. Each carries a rule-1 header; `Resources/*` is
  the layer `docs/engine/platform-interface.md` declares.
- **Relocations (behaviour present, different module than the oracle file):** `Interface::Get*Bonus`,
  `ReadRandomItems`, `ResolveRandomItem`, `ReadItemTable`, `ReadDamageTypeTable`, `TranslateStat`,
  `ResolveStatBonus` → `core/GameData.js`; `Interface::ReadGameTimeTable` → `core/Core.js`
  (`TimeStruct`); `Interface::Main` → `mainLoopFrame`; `Interface::LoadGemRBINI` → `boot.js`;
  `Interface::InitItemTypes` → the `ItemTypeTable` class in `core/Interface.js`;
  `Interface::LoadGame` → `boot.js loadSavedGame`; `Interface::RegisterOpcodes` →
  `boot.js` → `registry.registerOpcodes`; `SDLVideoDriver::SwapBuffers` → `swapBuffersImp`;
  `AmbientMgr::Play`/`MusicLoop::FillBuffers` → host-driven `tick`/`#fillBuffers`.
- **Manifest honesty:** every entry I touched matches the file's real state except the `MoviePlayer`
  "verified 100 %" (its `Play`/decode half is a seam — S1-07) and `core/ResourceMgr.js`'s
  "100 % verified" (its upstream is a _set_ of `.h` files, not one).
