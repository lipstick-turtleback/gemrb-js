# S1 — spine, boot, IO/media plugins, and the hosts (wave 18)

**Tree state:** `git rev-parse --short HEAD` = `c2a0dbe5` (r2199), branch `truthfulness-sweep`,
`git status --short` **empty** (clean). Oracle `_blobs_/gemrb-master/gemrb/` @
`cf82209b9b668ffb3ff888dc64080214044cc304`, read-only, cited relative to its `gemrb/` dir.
Verification only: no engine/test/docs/ledger file touched; my probes are under
`grb-tmp/audit18/s1/` (`census.mjs`, `blankcite.mjs`, `midbody.mjs`, `lowercite.mjs`, `fxctx.mjs`,
`boot.diff`, `webvideo.diff`, `streams.diff` + their outputs).

**Scope owned (this audit):** `packages/engine/src/boot.js`, `index.js`, `core/{Core, Interface,
InterfaceConfig, globals, ie_types, versions, errors, GameData, DataFileMgr, ResourceManager,
ResourceMgr, ResourceSource, Resource, ResourceDesc, ServiceCache, Cache, LRUCache, Factory,
FactoryObject, Plugin, PluginLoader, PluginMgr, SrcMgr, VarFile, Compressor, Table, TypeID,
MurmurHash, EnumFlags, EnumIndex}.js`, `core/FontManager.js` (video seam only),
`core/Logging/**`, `core/Strings/**`, `core/Streams/**`, `core/System/**`, `core/Video/**`
(`AreaView`/`AreaCensus` belong to S2), `core/Audio/**`, `plugins/{DirectoryImporter, BIFImporter,
KEYImporter, TLKImporter, 2DAImporter, INIImporter, MUSImporter, WAVReader, ACMReader, OGGReader,
BIKPlayer, MVEPlayer, VLCPlayer, SDLAudio, SDLVideo, OpenALAudio, NullSound, NullSource,
ZLibManager}/**`, `packages/sdl/**`, `packages/platform-node/**`, `packages/platform-web/**`,
`apps/game/**`, `apps/cli/**`.

Read before writing: the shared brief, wave-17's `01-spine-boot-io.md` (its §6 as the work list),
wave-17's consolidated verdict, `lessons-learned.md` headings + lessons 44–51, the open ledger rows
touching this slice (DOC-4/7/8/10, ENC-1, DBG-1, SF-1/2/5, GUI-5, FA-90, CIT-1), and the archived
wave-17 S1 rows (W17-S1-01…05).

## §1 Verdict

The spine is still a faithful port, and **all five wave-17 S1 rows are fixed and holding**
(§5: W17-S1-01…05, each re-derived from the oracle, not from the ledger text). Every instrument is
green on this slice (`check-oracle-cites` 21 326 cites / 7 875 named / 0 off-definition,
`check-bare-cites` 29 suspects at the 29 ceiling and only two inside this slice, `engine-purity` 0/0,
`port-depth` 0 drifted, `check-config-defaults` 0 missing/0 mismatch, catch/refusal/loop-bounds
0 findings), and the method census I re-ran over the 214 oracle files this slice owns
(4 619 `Class::method` definitions) leaves **no unexplained miss**: every raw miss is `std::`/`fmt::`
noise, a destructor, or a declared fold (`ACMReader/{decoder,unpacker}.js` → `ACMReader.js`,
`SDL12Video`/`GLSLProgram`/`OpenGLEnv`/`SDLSurfaceDrawing` → `replaced`,
`MappedFileMemoryStream` → `MemoryStream`, `INIImporter::begin/end`).

**Both P2s are the same shape, and it is the one the wave-17 round kept producing: a seam that exists
on `fxServices` and was never copied into the opcode context `fxctx`.** `fxctx` is a hand-written
object literal (`boot.js:2980–3122`, 75 keys) plus a hand-maintained fill-in list
(`boot.js:5109–5138`) that copies named `fxServices` keys; two names that the opcode handlers read are
on neither: `getGameControl` (so opcode `0x133 Reveal:Tracks` never calls `SetTracker`,
`handlers.js:3348` ≡ `FXOpcodes.cpp:7918–7922`) and `getListFrom2DA` (so IWD2's
`421 EntropyShield` always gets an empty projectile-immunity list through the builder's silent
`() => []` default, `IWDOpcodes.js:1663` ≡ `IWDOpcodes.cpp:2525–2528`). A census of the context —
75 supplied names against 74 `ctx.<name>` reads across the three opcode plugins — finds exactly these
two, plus two false positives with real fallbacks (W18-S1-01, W18-S1-02).

**The dominant failure class is still truthfulness, and it has moved into a blind spot of the new
instrument.** r2199 taught `check-oracle-cites` to resolve a named cite's start against its
definition line, which fixed W17-S1-04 — but its `NAMED` regex (`scripts/check-oracle-cites.mjs:233`)
only matches **capitalised** identifiers. Every cite whose name slot is a JS camelCase/lowercase
method is unchecked: in this slice alone 49 such cites resolve to an oracle definition, and **14
sites in 7 files are off it** (W18-S1-03). The movie round's own new cites (`MoviePlayer.cpp:56`,
`SDLVideo.cpp:136`, `SDL20Video.cpp:1061–1086`) have no name slot at all and are wrong too
(W18-S1-04).

**Residual risk** is unchanged in shape and now measured in §6: the bitstreams (BIK/MVE/ACM/OGG),
`SDL20Video`'s event/blit bodies, `Interface.js`'s remaining ~2 600 unread lines, and the ~600-line
GUIScript facade that cannot be censused statically. **No P0 and no P1**: nothing found breaks boot,
the search path, the TLK/KEY/BIF readers, the save pipeline or `PlayingMovie`.

## §2 Coverage

Census method: for every engine module in scope, read its `// Upstream:` metadata line, resolve each
named oracle file, extract every `Class::method(` definition, and match the **union** of all JS
modules that claim that oracle file (`grb-tmp/audit18/s1/census.mjs`). Cites were checked four ways:
the repo instrument, a blank/comment-line landing scan (`blankcite.mjs`, 5 715 cites), a mid-body
detector (`midbody.mjs`, 1 020 hits, sampled), and a lowercase-name resolver (`lowercite.mjs`, the
family the instrument cannot see). The opcode context got its own name-set census
(`fxctx.mjs`: 75 keys vs 74 `ctx.*` reads). `up/defs` = engine-covered definitions / oracle
definitions for that file.

### 2.1 core root

| Engine module (lines)                                                                                                                                                                                                                                                                             | Oracle                                   | up/defs                   | Depth                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Result                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boot.js` (8 340)                                                                                                                                                                                                                                                                                 | `GemRB.cpp`, `Interface.cpp`, `Core.cpp` | n/a (composition root)    | **medium-deep**: the whole r2177–r2199 delta (493 diff lines), the `fxctx` literal (`:2980–3122`) + its fill-in list (`:5109–5138`) + `fxctx.mjs` census, `fxServices` (`:3125–…`), `scriptCoreSeams` (`:6041–6062`), `createLooseTextReader` (`:2466–2478`), `setCachePath` (`:2606`) + `createGameSources` (`:2613`), TLK memo (`:1121–1311`), `saveServices().writeGame` (`:7337–7344`), `registry.init`/efftext (`:5196–5204`), `spellTableSeams` (`:3748–3760`), `getMoviePlayer`/`isPlayingMovie` (`:7861–7862`) | **2 P2** (the two `fxctx` seams), 4 cite drifts folded into W18-S1-04. The efftext, spellTable, movie, save, `timeOfDay` and CachePath wiring all verified live. The ~600-line facade body is censused, not read (§6.1) |
| `core/Interface.js` (4 711)                                                                                                                                                                                                                                                                       | `core/Interface.cpp`                     | 166/185                   | **medium-deep** on the delta and on the laws it touches: `writeGame` (`:1688–1710`), `createOutput` (`:507–514`), `playingMovie`/`getMoviePlayer`/`isPlayingMovie` (`:3886–3912`), `playMovie` (`:4033–4062`), `initializeSearchPath` tail (`:2466–2535`), `CachePath` consumers (`:1569`, `:1638`, `:1672`, `:2472`)                                                                                                                                                                                                  | faithful; W17-S1-01/02/03 fixes verified here (§5). 19 raw census misses are the documented folds (`Get*Bonus`→GameData, `RegisterOpcodes`→OpcodeRegistry, `Main`→boot, …). ~2 600 lines still unread (§6.4)            |
| `core/Core.js` (329)                                                                                                                                                                                                                                                                              | `core/Core.cpp`                          | 5/5                       | mechanical + the two touched lines                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | clean                                                                                                                                                                                                                   |
| `core/InterfaceConfig.js` (376)                                                                                                                                                                                                                                                                   | `core/InterfaceConfig.cpp`               | 2/4                       | **medium (cite spot-check)**: 3 of the 15 cite sites re-read — `CachePath="./Cache2"` (`:77`) matches `InterfaceConfig.h:48`, and `MaxPartySize = 6` (`:116` ≡ `InterfaceConfig.h:92`) is right; the other 12 are unchecked (§6.3); the loader half still has no production caller (open DOC-7/8 — not re-reported)                                                                                                                                                                                                    |
| `core/GameData.js` (1 842) / `core/Table.js` (110)                                                                                                                                                                                                                                                | `.cpp`                                   | 55/57                     | mechanical only (S4 owns the bodies)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | census clean                                                                                                                                                                                                            |
| `core/{ResourceManager, ResourceMgr, ResourceSource, Resource, ResourceDesc, SrcMgr, Factory, FactoryObject, Plugin, PluginMgr, PluginLoader, DataFileMgr, Cache, LRUCache, ServiceCache, Compressor, TypeID, MurmurHash, EnumFlags, EnumIndex, VarFile, versions, errors, globals, ie_types}.js` | matching `.cpp`/`.h`                     | 0–7 each, all folds       | mechanical + targeted: `globals.timeOfDay` (`:152–163`) and `TIMEOFDAY` (`:164–169`) read against `Triggers.cpp:3965–3979` (band law exact)                                                                                                                                                                                                                                                                                                                                                                            | clean                                                                                                                                                                                                                   |
| `core/FontManager.js` (28)                                                                                                                                                                                                                                                                        | `core/FontManager.cpp`                   | folded (BAM/TTF managers) | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | declared fold                                                                                                                                                                                                           |

### 2.2 Streams / Strings / System / Logging

| Engine module                                                                                                                                           | Oracle               | Depth                                                                                                                                                                   | Result                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Streams/FileCache.js` (270)                                                                                                                            | `FileCache.cpp`      | **deep**                                                                                                                                                                | `CachePath` default + `setCachePath` (`:95–120`) are the W17-S1-03 fix and are correct (`./Cache2` = `InterfaceConfig.h:48`, empty value refused + logged, trailing `/` stripped); the budget counter (W16-S1-01) still holds; `CachePathImporter`'s path join (`DirectoryImporter.js:185`) is fed **after** boot's `setCachePath` — ordering verified (`boot.js:2606` → `:2613` → `Interface.js:2472`) |
| `Streams/FileStream.js` (154)                                                                                                                           | `FileStream.cpp`     | **deep (cites)**                                                                                                                                                        | all 10 cites now exact (`clone` 32–35, `close` 37–42, `findLength` 44–48, `open` 50–66, `modify` 69–82, `create` 98–112, `read` 115–136, `write` 136–152, `seek` 154–182, `openFile` 184–192) — W17-S1-04 holds                                                                                                                                                                                         |
| `Streams/{DataStream(311), MemoryStream(88), SlicedStream(103), PosixFile(194), ByteWriter(66), Encryption(83), File(8), MappedFileMemoryStream(8)}.js` | matching `.cpp`      | medium (DataStream/SlicedStream before, the rest mechanical)                                                                                                            | clean; `MappedFileMemoryStream` is the declared `replaced` fold                                                                                                                                                                                                                                                                                                                                         |
| `Strings/CString.js` (253)                                                                                                                              | `CString.h`          | **deep (cites)**                                                                                                                                                        | **4 cite drifts** → W18-S1-03; bodies faithful (`strnicmp`/`stricmp`/`CstrHash` uint32 note documented)                                                                                                                                                                                                                                                                                                 |
| `Strings/StringView.js` (87)                                                                                                                            | `StringView.h`       | **deep (cites)**                                                                                                                                                        | **5 cite drifts** (3–4 lines early, uniformly in the accessor block) → W18-S1-03                                                                                                                                                                                                                                                                                                                        |
| `Strings/{String(145), StringMap(90), StringConversion(193), UTF8Comparison(86), Format(153), Iconv(8)}.js`                                             | matching `.h`/`.cpp` | mechanical + spot reads                                                                                                                                                 | census-faithful; ENC-1 is open there and not re-reported; `Iconv`/`Format` are declared replacement/addition                                                                                                                                                                                                                                                                                            |
| `System/VFS.js` (639)                                                                                                                                   | `VFS.cpp`/`VFS.h`    | **deep on the two halves wave 17 left unread**: `fileModificationTime` (`:226–263`), `DirectoryIterator` (`:539–639`), `pathAppend`/`pathJoin`/`pathJoinExt` (`:27–48`) | faithful: `PathAppend` ≡ `VFS.cpp:285–296`, `PathJoinExt` ≡ `VFS.h:101–112` (including the empty-dir `/base` case), `DirectoryIterator` ≡ `VFS.cpp:657–775` (inverse skip flags, `#skip` walk, `Rewind` opendir failure → rule-12 WARNING)                                                                                                                                                              |
| `System/{FileFilters(71), swab(41)}.js`                                                                                                                 | `.h`/`.cpp`          | mechanical                                                                                                                                                              | clean                                                                                                                                                                                                                                                                                                                                                                                                   |
| `Logging/Logger.js` (138)                                                                                                                               | `Logger.cpp`         | medium                                                                                                                                                                  | all 7 cites re-verified after the r2199 renumber (`LogMessage` 55–63, `LogWriter` 63–77, `AddLogWriter` 46–54, `LogMsg` 76–94, `ProcessMessages` 57–69, `Flush` 92–98) — exact; `StartProcessingThread` is the declared drop                                                                                                                                                                            |
| `Logging/{Logging(214), Loggers/Stdio(68), MainLogger(619)}.js`                                                                                         | `.cpp` / none        | mechanical                                                                                                                                                              | both opposite gate directions kept; `MainLogger` is a declared port addition                                                                                                                                                                                                                                                                                                                            |

### 2.3 Video / Audio

| Engine module                                                                                                                                                         | Oracle                      | Depth                        | Result                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Video/Video.js` (644)                                                                                                                                                | `Video.cpp`                 | medium (contract re-check)   | every seam is a `#host` lookup with a once-only WARNING; 28/29 census, the miss is `std::find`                                                                |
| `Video/{Pixels(433), RLE(277), RgbaSurface(100)}.js`                                                                                                                  | `Pixels.cpp`, `RLE.h`, none | mechanical                   | pixel loops not re-read (§6.3)                                                                                                                                |
| `Audio/Playback(263), AmbientMgr(369), MusicLoop(191), SpatialMonitor(119), Ambient(123), AudioBackend(156), AudioSettings(271), BufferCache(75), PlaybackConfig(45)` | matching `.cpp`/`.h`        | mechanical (wave-16/17 deep) | seam names re-checked against `boot.js` suppliers (`loadSoundResource`, `currentAreaName`, `game`, `spatialMonitor`, `musicLoop`) — unchanged, still supplied |

### 2.4 Plugins

| Engine module                                                                                                                                                | Oracle                              | Depth                                               | Result                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WAVReader/WAVReader.js` (234)                                                                                                                               | `WAVReader.cpp` (184)               | **deep, statement-by-statement**                    | faithful: RIFF/fmt/data walk incl. the `fact` skip, the zero-filled short `fmt` chunk, `samples = data_hdr.length`; 8-bit unsigned→signed conversion identical (`(b−0x80)<<8` sign-extended); chunk geometry (`4096 / (2·bpc)` frames) and the double-counted `totalSamples` quirk kept; the wave-14 S2-09 split deviation is recorded in-file. **1 cite drift** → W18-S1-03 |
| `INIImporter/INIImporter.js` (222)                                                                                                                           | `INIImporter.cpp` + `DataFileMgr.h` | **deep**                                            | `open` loop ≡ `:12–58` (comment/blank skip, `find_first_of(']')` with `npos`, empty-section pop, `AddLine` false → ERROR), `KeyValueGroup` ≡ `DataFileMgr.h:31–149` (`stricmp`, atoi/atof/unquoted-`true`), all four `GetKeyAs*` folds + case-insensitive `find`. **1 cite drift** → W18-S1-03                                                                               |
| `SDLAudio/ChannelManager.js` (74)                                                                                                                            | `ChannelManager.cpp`                | **deep**                                            | `IsMyChannel`/`finishedCallback`/`Init` latch/`emplace` semantics identical. **1 cite drift** → W18-S1-03                                                                                                                                                                                                                                                                    |
| `SDLAudio/{SDLAudio(529), RingBuffer(111)}.js`                                                                                                               | `.cpp`                              | mechanical (43/44 census)                           | clean by census; body not re-read (§6.3)                                                                                                                                                                                                                                                                                                                                     |
| `ACMReader/ACMReader.js` (426) + `decoder.js`/`unpacker.js` (8 each)                                                                                         | 3 files                             | mechanical + the cite                               | the two 8-line files declare "moved to `ACMReader.js`" (W16-S1-12 archived); **1 cite drift** → W18-S1-03; bit-exactness not verified (§6.2)                                                                                                                                                                                                                                 |
| `OGGReader/OGGReader.js` (233) + `vorbisfile.js` (156)                                                                                                       | `.cpp`                              | mechanical + the cite                               | **1 cite drift** → W18-S1-03; the decoder is a declared port-only module                                                                                                                                                                                                                                                                                                     |
| `TLKImporter/TLKImporter.js` (496) + `TlkOverride.js` (331)                                                                                                  | 4 files                             | medium (wave-17 deep, spot-checked)                 | 19/20 + 12/13 census; `ReleaseSegment` is the declared fold; `hasAltTLK` = `return Language` still exact                                                                                                                                                                                                                                                                     |
| `MUSImporter/MUSImporter.js` (342)                                                                                                                           | `MUSImporter.cpp`                   | medium (wave-17 deep)                               | 11/13, both misses `~`/`fmt`; unchanged                                                                                                                                                                                                                                                                                                                                      |
| `BIFImporter` (501), `KEYImporter` (442), `DirectoryImporter` (198), `2DAImporter`, `ZLibManager` (107)                                                      | 5 files                             | medium (wave-17) + census re-run                    | unchanged; `2DAImporter`'s three "misses" are my probe clipping the leading `2` of the class name, not drift                                                                                                                                                                                                                                                                 |
| `BIKPlayer/` (2 260 + `GetBitContext` 509, `binkdata` 561, `dct` 130, `dsputil` 172, `fft` 500, `mem` 132, `rational` 153, `rdft` 156)                       | 8 files                             | **mechanical only**                                 | names complete; bitstreams not read (§6.2); `GetBitContext` has 1 cite suspect that needs a decode fixture to settle                                                                                                                                                                                                                                                         |
| `MVEPlayer/` (804 + 4 decoders 1 919)                                                                                                                        | 5 files                             | **mechanical only**                                 | names complete (§6.2)                                                                                                                                                                                                                                                                                                                                                        |
| `VLCPlayer` (530), `NullSound` (153)                                                                                                                         | `.cpp`                              | mechanical                                          | clean by census                                                                                                                                                                                                                                                                                                                                                              |
| `NullSource` (8), `OpenALAudio` (8), `SDLVideo/{GLSLProgram, OpenGLEnv, SDL12Video, SDL12GamepadMappings, SDLSpriteRendererRLE, SDLSurfaceDrawing}` (8 each) | —                                   | mechanical                                          | every one carries `Readiness: replaced`; census "misses" are the fold, verified header-by-header                                                                                                                                                                                                                                                                             |
| `SDLVideo/{SDLVideo(555), SDL20Video(1 161), SDLSurfaceSprite2D(464), GamepadControl(68), DPadSoftKeyboard(119), SDLPixelIterator(58), SDL(18)}.js`          | 8 files                             | medium (unflagged surface), **`blocksEvents` deep** | 39/40 + 17/20 census (`BlitGameSprite`/`SetSurfacePalette` are the base-class fold into `Video.js`); ADR-23 holds; **1 cite drift** (`blocksEvents` span) → W18-S1-04                                                                                                                                                                                                        |
| `plugins/{FXOpcodes,IWDOpcodes,PSTOpcodes}` (**read only as consumers** of the boot context)                                                                 | 3 files                             | **census** (`fxctx.mjs`)                            | the two `ctx` reads with no supplier → W18-S1-01/-02                                                                                                                                                                                                                                                                                                                         |

### 2.5 Hosts

| Path                                                                                                                                                                                              | Depth                                                                   | Result                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/game/main.js` (2 597)                                                                                                                                                                       | medium (movie / wide-screen / filesystem seams + the r2177–r2199 delta) | `getMoviePlayer: () => eng.getMoviePlayer?.() ?? null` (`:1247`) — W17-S1-01's host half holds; `hasWideScreenMod: hasWideScreenMod(eng.guiScriptSvc())` (`:902`) is an engine-law call, no host policy; 1 cite drift (`:1243`) → W18-S1-04                                                                                                                                                         |
| `packages/platform-web/src/video.js` (336)                                                                                                                                                        | **deep (whole file)**                                                   | `BrowserMoviePlayer extends MoviePlayer` (`:95`) — the `<video>` element is the codec seam and the ported state machine, `Stop`, `SetSubtitles`/`EnableSubtitles` and the controls law are inherited; `isPlaying`/`Stop`/controls semantics match `MoviePlayer.cpp:36–39,68,96–101,128–141`; subtitle rasterisation is the recorded deviation (`decisions.md:10616`). **2 cite drifts** → W18-S1-04 |
| `packages/platform-web/src/{save-filesystem, cache-filesystem, filesystem, http-filesystem}.js`                                                                                                   | targeted                                                                | `openSync`/`readSync`/`size` contract present and non-save paths fall through to `base` (`save-filesystem.js:288–304`) — the new `readTextFile` seam resolves `weidu.log`                                                                                                                                                                                                                           |
| `packages/platform-web/src/{canvas-video, pixi-video, video-driver-seams, sdl-video, sdl-audio, sdl-input, sdl-gamepad, input, time, blob-sync, block-cache, compression, pathfinder-worker*}.js` | mechanical                                                              | unchanged since wave 17; `compression.js` still has no `inflateSyncInfo` (W16-S1-13, recorded, not re-reported)                                                                                                                                                                                                                                                                                     |
| `packages/platform-node/src/{filesystem, compression, pathfinder-worker*}.js`                                                                                                                     | targeted + mechanical                                                   | `openSync` returns `{size, readSync}` (`:204–213`); `inflateSyncInfo` still supplied (`:28`); W15-08's `isDirectorySync` logging holds                                                                                                                                                                                                                                                              |
| `packages/sdl/src/**` (10 files, 3 379 lines)                                                                                                                                                     | **surface census re-run**                                               | no change since wave 17; the driver's `SDL.*` reads still resolve                                                                                                                                                                                                                                                                                                                                   |
| `apps/cli/index.js` (573)                                                                                                                                                                         | mechanical                                                              | data CLI only, no engine law; calls `createGameSources` directly (`:64`), which is fine (CachePath keeps its module default there)                                                                                                                                                                                                                                                                  |
| `packages/engine/src/index.js` (1 503)                                                                                                                                                            | mechanical                                                              | new exports (`getMoviePlayer`/`isPlayingMovie`, `hasWideScreenMod`) resolve                                                                                                                                                                                                                                                                                                                         |

## §3 Findings

| #         | Sev    | Kind                  | Port (file:line)                                                                                                                                                                                                                                                                           | Oracle cite                                                                                                                                                                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                           | Conf. |
| --------- | ------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W18-S1-01 | **P2** | DEAD                  | `plugins/FXOpcodes/handlers.js:3348` (`ctx.getGameControl?.()?.setTracker?.(…)`); supplier present only at `boot.js:3155` (inside `fxServices`), absent from the `fxctx` literal (`boot.js:2980–3122`) and from the fill-in list (`boot.js:5109–5138`)                                     | `plugins/FXOpcodes/FXOpcodes.cpp:7918–7922` (`GameControl* gc = core->GetGameControl(); if (gc) gc->SetTracker(target, fx->Parameter1);`)                                                                                                          | Opcode `0x133 Reveal:Tracks` (`fx_reveal_tracks`, `FXOpcodes.cpp:7900–7924`) loses its whole `SetTracker` limb on every non-IWD2 install: `ctx.getGameControl` is `undefined`, the two `?.` links swallow it, and the handler still returns `FX_RESULT.APPLIED` — so nothing is logged and the tracker highlight never appears. `getGameControl` is supplied to `fxServices` (`:3155`), `actorServices` (`:4006`), `mapServices` (`:5024`), the GUIScript bags (`:6754`, `:6767`) — every bag but the one the opcode handlers read                                                                                    | `fxctx.mjs`: 75 keys on the literal + the copied list, 74 distinct `ctx.<name>` reads in the three opcode plugins → 4 unsupplied, of which this one has no fallback; `grep -c "^\tfxctx\.[A-Za-z]* =" boot.js` → 19 post-literal assignments, none of them `getGameControl`; `GameControl.js:427` has `setTracker`                                                                 | high  |
| W18-S1-02 | **P2** | DEAD + SILENT-FAILURE | `plugins/IWDOpcodes/IWDOpcodes.js:1663` (`ctx.getListFrom2DA(fx.Resource)`), satisfied only by the builder's silent default `getListFrom2DA: () => []` (`:2583`); the real supplier is `boot.js:3190` (inside `fxServices`), absent from `fxctx`/the fill-in list                          | `plugins/IWDOpcodes/IWDOpcodes.cpp:2525–2528` (`const auto EntropyProjectileList = core->GetListFrom2DA(fx->Resource); for (auto pro : *EntropyProjectileList) target->AddProjectileImmunity(pro);`), `Interface.cpp:4143–4148` (`GetListFrom2DA`) | IWD2 opcode `421 EntropyShield` never gains its projectile-immunity list: the builder's `() => []` default answers, the `for` loop body never runs, and the rest of the effect (spell state, portrait icon, overlay, colour mod) applies normally — a wrong-but-plausible shield that nothing reports. Same root cause as W18-S1-01: a name supplied to `fxServices` and never copied into `fxctx`                                                                                                                                                                                                                    | `fxctx.mjs` (the same 4-name diff); `IWDOpcodes.js:2563–2602` shows the default literal and `...ctx`; `grep -n getListFrom2DA boot.js` → `:172` (import), `:3190` (fxServices), `:3767` (GameData impl) — never on `fxctx`                                                                                                                                                         | high  |
| W18-S1-03 | P3     | STALE                 | `core/Strings/CString.js:26,219,225,230`; `core/Strings/StringView.js:29,38,43,48,53`; `plugins/INIImporter/INIImporter.js:179`; `plugins/WAVReader/WAVReader.js:128`; `plugins/ACMReader/ACMReader.js:282`; `plugins/OGGReader/OGGReader.js:175`; `plugins/SDLAudio/ChannelManager.js:60` | `CString.h:50–54,246–249,251–254,256–259`; `StringView.h:69–72,74–77,79–82,114–117,119–126`; `INIImporter.cpp:71–76`; `WAVReader.cpp:55–77`; `ACMReader.cpp:64–76`; `OGGReader.cpp:95–120`; `ChannelManager.cpp:61–65`                             | **14 named cites are off their own definition, and no instrument sees them**: `check-oracle-cites`'s `NAMED` regex (`scripts/check-oracle-cites.mjs:233–234`) requires a **capitalised** identifier, so a cite whose name slot is a JS camelCase/lowercase method is never resolved. Drifts range from −1 (CString's accessor trio) to −19 (`tolower`, pointing at `namespace GemRB {`/`NoTransform`), and two spans run into the following function (`StringView.js:43` points at `begin`; `OGGReader.js:175` ends inside `ReadSamplesIntoChannels`). The wave-17 report declared this family closed after r2199     | `node scripts/check-oracle-cites.mjs` → "21 326 cite(s) … 0 off their definition"; `grb-tmp/audit18/s1/lowercite.mjs` → 49 lowercase-named cites resolve to a definition in this slice; 11 of its 17 flagged rows are real, two more (`StringView.js:29`, `:48`) came from reading the file, 6 flagged rows are dismissed below; every one of the 14 was read in the oracle (§4.3) | high  |
| W18-S1-04 | P3     | STALE                 | `packages/platform-web/src/video.js:12`, `:108`; `core/Interface.js:3890`, `:4037`; `boot.js:7859`; `apps/game/main.js:1243`; `plugins/SDLVideo/SDLVideo.js:188`                                                                                                                           | `SDL20Video.cpp:1078–1103`; `MoviePlayer.cpp:68`; `SDLVideo.cpp:135`; `SDLVideo.cpp:130–141`                                                                                                                                                       | The movie round's own new/rewritten cites point beside their subject and have **no name slot**, so neither instrument can check them: `SDL20Video.cpp:1061–1086` is `CanDrawRawGeometry`+`SetGamma`+the head of `SetFullscreenMode` (1078–1103); `MoviePlayer.cpp:56` is a **blank line** (the `isPlaying = true` is `:68`), repeated in `decisions.md:10609`'s fix record as the cite for `isPlaying`; `SDLVideo.cpp:136` is the comment line above the `PlayingMovie` gate (`:135`), cited at four sites; `BlocksEvents (SDLVideo.cpp:131–147)` starts one line late and ends 6 lines past the function (`130–141`) | each line read in the oracle (§4.4); `node scripts/check-oracle-cites.mjs` → "0 off their definition" (the cites carry no identifier)                                                                                                                                                                                                                                              | high  |

Counts: **0 P0 · 0 P1 · 2 P2 · 2 P3** — kinds: `DEAD` 2 (one with `SILENT-FAILURE`), `STALE` 2.

## §4 Detail

### 4.1 W18-S1-01 — `Reveal:Tracks` never calls `SetTracker`

Oracle (`plugins/FXOpcodes/FXOpcodes.cpp:7900–7924`, the tail):

```cpp
	GameControl* gc = core->GetGameControl();
	if (gc) {
		//highlight all living creatures (not in party, but within range)
		gc->SetTracker(target, fx->Parameter1);
	}
	return FX_APPLIED;
```

Port (`plugins/FXOpcodes/handlers.js:3338–3350`):

```js
function fxRevealTracks(_o, target, fx, ctx) {
	…
	if (ctx.hasFeature?.(GFFlags.IWD2_SCRIPTNAME)) return FX_RESULT.NOT_APPLIED;
	ctx.getGameControl?.()?.setTracker?.(target, fx.Parameter1);
	return FX_RESULT.APPLIED;
}
```

`GetGameControl` is a `core->` member, so modelling it as a seam is right — and boot does supply it,
five times, to five different bags (`boot.js:3155` fxServices, `:4006` actorServices, `:5024`
mapServices, `:6754`/`:6767` the GUI-script bags). The opcode handlers do not read `fxServices`: they
read `c = { …defaults, …ctx }` where `ctx` is `fxctx` (`FXOpcodes/handlers.js:5837–5875`), and `fxctx`
(`boot.js:2980–3122`) has no `getGameControl`; the fill-in loop that could copy it
(`boot.js:5109–5138`) names 22 keys and not this one. So both `?.` links short-circuit.

**Consequence.** On BG2/BG2:EE — every target the `IWD2_SCRIPTNAME` guard does not exclude — a
`Reveal:Tracks` effect writes its `tracks.2da` row (that limb works, `map.displayTrackString`) but
never highlights the creatures, which is the visible half of the opcode. No log: the `?.` chain is a
silent default (lessons 30 and 46). Fix shape: add `"getGameControl"` to the `boot.js:5109–5138`
list — the loop's own ERROR line already exists for a name that has no `fxServices` implementation.

### 4.2 W18-S1-02 — IWD2 `EntropyShield` gets an empty projectile list

Oracle (`plugins/IWDOpcodes/IWDOpcodes.cpp:2525–2528`):

```cpp
	//immunity to certain projectiles
	const auto EntropyProjectileList = core->GetListFrom2DA(fx->Resource);
	for (auto pro : *EntropyProjectileList) {
		target->AddProjectileImmunity(pro);
	}
```

Port (`plugins/IWDOpcodes/IWDOpcodes.js:1659–1674`):

```js
function fx_entropy_shield(_owner, target, fx, ctx) {
	if (target.setSpellState(OpcodeParams.SS_ENTROPY)) return FX_RESULT.APPLIED;
	if (!fx.Resource) fx.Resource = "ENTROPY";
	// immunity to certain projectiles
	const entropyProjectileList = ctx.getListFrom2DA(fx.Resource);
	for (const pro of entropyProjectileList) {
		target.addProjectileImmunity(pro);
	}
```

`ctx.getListFrom2DA` is a **plain call**, so it cannot answer `undefined` — and it does not: the
builder's default bag supplies `getListFrom2DA: () => []` (`IWDOpcodes.js:2583`), which `...ctx` does
not override because `fxctx` lacks the name. The real implementation is on `fxServices`
(`boot.js:3190`: `getListFrom2DA: (ref) => interfaceGetListFrom2DA(gameData, ref)`, ≡
`Interface.cpp:4143–4148`).

**Consequence.** Opcode `421 EntropyShield`, on IWD2, never grants the projectile immunity the spell
is named for; the shield looks present (spell state, portrait icon, overlay, colour) while its
immunity limb is empty. Nothing logs. This is the "silent default that hides a real error" shape
(P2), narrower than W18-S1-01 because IWD2-only.

**Family note.** Both rows are the same wiring gap and a single fix covers both (add the two names to
`boot.js:5109–5138`). The census that finds them is cheap and repeatable — `fxctx.mjs` — and the
loop's own structure is what makes the omission invisible: a name is only checked if someone
remembers to list it. A stronger instrument would compare the `ctx.<name>` reads of the three opcode
plugins against the `fxctx` key set, which is exactly what my probe does and what would have caught
this pair before either round.

### 4.3 W18-S1-03 — the cite gate only sees capitalised names, and 14 lowercase ones are wrong

`scripts/check-oracle-cites.mjs:233–234`:

```js
const NAMED =
  /\b([A-Z][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)?) \(([A-Za-z0-9_./-]+\.(?:cpp|h|py)):(\d+)…/g;
```

A port module's own method names are camelCase (`clone`, `read_samples`, `getAsInt`), so the shape the
wave-17 fix was built for — `Identifier (File:N)` — matches only the _upstream_ spelling. r2199's
`--strict-names` therefore reports 0 for this whole family. My resolver
(`grb-tmp/audit18/s1/lowercite.mjs`) keeps a cite only when the name slot is an identifier the oracle
file actually **defines** (so prose like "the lazy read path (ResourceManager.cpp:166)" is excluded,
which is why 705 raw candidates collapse to 49), then compares the cited start with that definition:

| Port site                                | Claim                                         | Oracle reality                                                                                      | Δ             |
| ---------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------- |
| `core/Strings/CString.js:26`             | `tolower (CString.h:31–34)`                   | `inline int tolower(int ch)` at **50–54**; 31–34 is `namespace GemRB {` + `NoTransform`             | −19           |
| `core/Strings/CString.js:219`            | `string (CString.h:247–250)`                  | `explicit operator std::string()` at **246–249**                                                    | +1            |
| `core/Strings/CString.js:225`            | `begin (CString.h:252–255)`                   | `const_iterator begin()` at **251–254**                                                             | +1            |
| `core/Strings/CString.js:230`            | `end (CString.h:257–259)`                     | `const_iterator end()` at **256–259**                                                               | +1            |
| `core/Strings/StringView.js:29`          | `c_str (StringView.h:73–76)`                  | at **69–72**                                                                                        | +4            |
| `core/Strings/StringView.js:38`          | `length (StringView.h:78–81)`                 | `length()` at **74–77**; 78–81 is `empty`'s body                                                    | +4            |
| `core/Strings/StringView.js:43`          | `empty (StringView.h:83–86)`                  | at **79–82**; 83–86 is `begin`                                                                      | +4            |
| `core/Strings/StringView.js:48`          | `operator[] (StringView.h:111–114)`           | at **114–117**                                                                                      | −3            |
| `core/Strings/StringView.js:53`          | `operator== (StringView.h:115–122)`           | at **119–126**                                                                                      | −4            |
| `plugins/INIImporter/INIImporter.js:179` | `find (INIImporter.cpp:60–65)`                | `INIImporter::find` at **71–76**; 60–65 is `begin()`/`end()`                                        | −11           |
| `plugins/WAVReader/WAVReader.js:128`     | `read_samples (WAVReader.cpp:57–76)`          | at **55–77**                                                                                        | +2            |
| `plugins/ACMReader/ACMReader.js:282`     | `make_new_samples (ACMReader.cpp:63–76)`      | at **64–76**                                                                                        | −1            |
| `plugins/OGGReader/OGGReader.js:175`     | `read_samples (OGGReader.cpp:113–135)`        | `read_samples` is **95–120**; 113 is inside its loop and 124–135 is `ReadSamplesIntoChannels`' head | −18 / overrun |
| `plugins/SDLAudio/ChannelManager.js:60`  | `finishedCallback (ChannelManager.cpp:60–64)` | at **61–65**                                                                                        | −1            |

Two shapes, not the uniform shift of W17-S1-04: `StringView.js`'s whole accessor block is 4 early,
`CString.js`'s is 1 late (an inserted/removed line inside each header), and the rest are single
landing errors. Cheap to fix mechanically, and cheap to prevent: lower `NAMED` to any identifier and
require the name to appear inside the cited range — the tool already computes `definitionSpans`.

Six rows my probe flagged are **not** drift, recorded so wave 19 does not chase them:
`core/Interface.js:3061`/`:3565` cite branches inside `WindowManager::DrawCursor` (sub-line
pointers); `core/Interface.js:3827` cites `std::move(TooltipBG)` at `Interface.cpp:1979`, which is
what that line holds; `apps/game/main.js:1819` cites the `viewport` **field** in `GameControl`'s
member-init list (`GameControl.cpp:101` — the type/field form of lesson 49.2);
`apps/game/main.js:1874` cites the `DrawOverheadText()` _call_ at `Map.cpp:1173` inside
`Map::DrawMap` (920); and `boot.js:7781`'s `init` is the word "init", not a symbol.

### 4.4 W18-S1-04 — the movie round's new cites point beside their subject

```js
// packages/platform-web/src/video.js:12
/** SDL20Video.cpp:1061–1086 — transition the host display from a user gesture. */
```

`SDL20Video.cpp:1061` is blank, 1062–1069 is `CanDrawRawGeometry`, 1071–1076 is `SetGamma`; the
fullscreen transition is `SDL20VideoDriver::SetFullscreenMode` at **1078–1103**.

```js
// packages/platform-web/src/video.js:108
this.isPlaying = true; // MoviePlayer.cpp:56
```

`MoviePlayer.cpp:56` is a **blank line** (between `VideoBufferPtr vb = …` and `if (subtitles) {`);
`isPlaying = true` is `:68`. The same number is repeated as the authority in the round's own record
(`docs/engine/decisions.md:10609`: "`isPlaying` across playback (MoviePlayer.cpp:56)").

```js
// core/Interface.js:3890 · core/Interface.js:4037 · boot.js:7859 · apps/game/main.js:1243
… (SDLVideo.cpp:136) …
```

`SDLVideo.cpp:135` is the gate (`if (core->IsConsoleWindowOpen() || core->PlayingMovie()) return
false;`); `:136` is the comment below it. And

```js
// plugins/SDLVideo/SDLVideo.js:188
 * BlocksEvents (SDLVideo.cpp:131–147) — in cutscenes: disable everything but cursor
```

the function is `SDLVideo.cpp:130–141`; `:143–147` is `ProcessEvent`'s head.

**Consequence.** No behavior is wrong here — the fixes themselves are right (§5) — but the record that
justifies them cites the wrong lines, which is the debt rules 1/10 exist for, and it is invisible to
both instruments because none of the five sites carries an identifier in a name slot.

## §5 Verified clean (wave 19 need not re-read)

**Wave-17 rows in this slice — all five re-checked, all fixed:**

- **W17-S1-01** (host replaced `MoviePlayer`, `getMoviePlayer: () => null`) — **fixed and holding, both
  halves.** `core/Interface.js:3893` restores the `Interface.h:358` member (`currentMoviePlayer`) with
  `getMoviePlayer()`/`isPlayingMovie()` (`:3896`/`:3901`), `playMovie` sets it before `play()` and
  clears it on the sync value, the promise and the error path (`:4039–4043`); `boot.js:7861–7862`
  re-exports both; `apps/game/main.js:1247` answers `eng.getMoviePlayer?.() ?? null`. The host's
  decoder is now `class BrowserMoviePlayer extends MoviePlayer`
  (`packages/platform-web/src/video.js:95`) so `isPlaying` (`MoviePlayer.cpp:36–39`), `Stop`
  (`:96–101`), `SetSubtitles`/`EnableSubtitles` (`:21–29`) and the controls law (`:128–141`,
  `MoviePlayer.h:104–122`) are inherited; `SDLVideo.js:196`'s
  `playingMovie(coreCall("getMoviePlayer"))` ≡ `SDLVideo.cpp:135`. Subtitle _rasterisation_ has no web
  path and is recorded at `decisions.md:10616` — not a finding.
- **W17-S1-02** (`getStoredFileSize` unsupplied ⇒ upstream's refusal unreachable) — **fixed.**
  `Interface.js:1693–1697` now computes the size before creating any stream, `??`-defaults to the
  canonical writer (`gamStoredFileSize(g, services)`), and refuses with upstream's own text
  (`Log(WARNING, "Interface", "Internal error, game cannot be saved: {}", folder)`) — matching
  `Interface.cpp:3828–3845`, including the branch order (size → `Create` → `PutGame` → `Game cannot
be saved`). `putGame` still refuses `GAMVersion.GemRB` (a fresh game, `Game.js:226`) and
  `BG`/`IWD`/`IWD2`, which upstream's writer covers — a pre-existing writer gap owned by S2, not a
  regression of this fix (§6.7).
- **W17-S1-03** (`CachePath = "Cache"` behind a false comment) — **fixed.** `Streams/FileCache.js:95`
  is `export let CachePath = "./Cache2"` = `InterfaceConfig.h:48`, with `setCachePath` (`:103–120`)
  refusing an empty value with a rule-12 WARNING, and `boot.js:2606`
  (`setCachePath(config.CachePath ?? new CoreSettings().CachePath)`) runs **before** the search path
  is mounted (`createGameSources` at `:2613` → `Interface.js:2472` adds the `Cache` source with the
  then-current value) and before the two `cachePath: CachePath` reads (`:2651`, `:7315`).
  `createOutput` (`Interface.js:508`) compares the live binding, so the in-memory special case
  follows the new default.
- **W17-S1-04** (83 named cites displaced 1–9 lines early) — **fixed by instrument + renumbering.**
  `check-oracle-cites` now requires the cite's START to _be_ the definition line
  (`scripts/check-oracle-cites.mjs:262–270`) and reports "7 875 named cite(s), 0 off their definition
  (170 more point at a branch inside it — accepted)". Spot-read this wave: `FileStream.js`'s 10
  renumbered cites are exact (`FileStream.cpp:32,37,44,50,69,98,115,136,154,184`); `Interface.js`'s
  item-type block (`2870–2877`, `2879–2886`, `2888–2895`, `2897–2904`),
  `getAudioDrv`/`getAmbientManager`/`getAudioPlayback` (`1319–1322`, `1314–1317`, `1329–1332`),
  `getCurrentStore` (`3505–3508`), `getString` (`1354–1373`), `LoadSprites` (`1193–1245`);
  `Logger.js`'s 7 (`46–54`, `57–69`, `76–94`, `92–98`, `55–63`, `63–77`); `SlicedStream`'s 4 and
  `DataStream`'s 2. The residual blind spot is W18-S1-03/04, not the row.
- **W17-S1-05** (four unbounded TLK memos) — **fixed.** `boot.js:1126–1141` bounds all four maps
  through `remember()`/`TLK_MEMO_LIMIT` (4096, `memoLimit` option) and `cacheSizes()` (`:1304–1311`)
  exposes the sizes for a pin; re-reads on eviction are harmless because `getString` recomputes from
  the importer.

**Read against the oracle this wave, faithful (do not re-audit):**

- **`COND_TIMEOFDAY` is correctly wired** — checked because the wave-17 S4-11 round rewrote it, and it
  is the shape my W18-S1-01/-02 rows are about: `timeOfDay` sits **inside** the `fxctx` literal
  (`boot.js:3060`, literal `:2980–3122`), so `ctx.timeOfDay` (`FXOpcodes/handlers.js:4572`) resolves,
  and the band law (`core/globals.js:152–169`) is `Triggers.cpp:3965–3979` exactly, over
  `timeStruct.getHour(game.gameTime)`. `mapServices`' 0-argument `timeOfDay` (`boot.js:5001`) is a
  different, also-correct law (`Map.cpp:2239`'s DAY test). Not a finding.
- `core/System/VFS.js` `pathAppend`/`pathJoin`/`pathJoinExt` (`:27–48`) ≡ `VFS.cpp:285–296` /
  `VFS.h:82–98` / `VFS.h:101–112`, including `PathJoinExt`'s literal `dir + "/" + base` (an empty dir
  yields `/base`, as upstream) and the `ext[0] != '\0'` test.
- `core/System/VFS.js` `DirectoryIterator` (`:539–639`) ≡ `VFS.cpp:657–775`: inverse
  `entrySkipFlags` (`SetFlags` :684–689), `SetFilterPredicate`'s `chain` AND-composition (:691–699),
  the `#skip` walk order Files→Directories→Hidden→predicate (:731–742), `Rewind`'s opendir-failure
  path (:764–775, where the port logs and upstream's log is commented out), single `listSync`
  snapshot as the documented open/readdir fold.
- `core/System/VFS.js` `fileModificationTime` (`:226–263`) ≡ `VFS.cpp:270–283` — the `std::tm` shape
  incl. `tm_yday` from a UTC day diff and `tm_isdst` from the standard-vs-date offset comparison.
- `plugins/WAVReader/WAVReader.js` (whole file) ≡ `WAVReader.cpp:44–178` — header walk (`fact` skip,
  `fmt_hdr.length > sizeof(cWAVEFORMATEX)` refusal, zero-filled short `fmt`), `read_samples`' clamp +
  8-bit `(b−0x80)<<8` sign extension, `ReadSamplesIntoChannels`' 4096-**byte** chunk
  (`channelSplitFrames` = 1024/2048 frames) and the double-counted `totalSamples` quirk
  (`:194–198`, wave-13 S1-16) kept verbatim; the 8-bit split deviation is documented in-file and in
  wave-14 S2-09.
- `plugins/INIImporter/INIImporter.js` `open`/`KeyValueGroup` ≡ `INIImporter.cpp:12–58` +
  `DataFileMgr.h:31–149` (empty-section pop, `find_first_of(']')` npos behaviour, `RTrim` key,
  `FindLastNotOf` value, `StringMap` case-insensitive `Set` keeping the first spelling,
  atoi/atof/`stricmp("true")` semantics).
- `plugins/SDLAudio/ChannelManager.js` ≡ `ChannelManager.cpp:19–65` (emplace-never-overwrites,
  `IsMyChannel`, `finishedCallback` under the recursive mutex — single-threaded here — `Init` latch).
- `boot.js`'s new `createLooseTextReader` (`:2466–2478`) + `readTextFile` (`:6182`): the platform
  filesystems really do carry `openSync`/`readSync`/`size` (`platform-node/src/filesystem.js:204–213`,
  `platform-web/src/save-filesystem.js:288–304` with a `base` fall-through for non-save paths), so
  `GameCheck.HasMod` (`GameCheck.js:181–194`) is live rather than dead; a missing file and a failed
  read are distinguished by log level (DEBUG vs WARNING).
- `boot.js`'s efftext wiring (`:5196–5204`): `gameData.loadTable("efftext", true)` then
  `registry.init(…, { hasFeature: hf, efftext })`, and `OpcodeRegistry.init` really consumes it
  (`OpcodeRegistry.js:112`, `:143` → `lookupEffText`), with upstream's silence on a missing table
  upgraded to a named WARNING (rule 12).
- `boot.js`'s `spellTableSeams` (`:3748–3760`): `pstflags`/`spellfocus`/`spldurat` are exactly the
  names `Spell.getEffectBlock` destructures (`Spell.js:326–329`) and `EffectQueue` reads
  (`EffectQueue.js:1151,1159,1364`), assigned to **both** `fxServices` and `actorServices`, and the
  three names are in the `fxctx` list (`:5134–5136`) — reachable from the opcode builders too.
- `boot.js`'s `scriptCoreSeams` (`:6041–6062`) → `guiScriptSvc()` (`:6061`) and `guiScript`
  (`:6786`): the names are the ones the `GUIScript`-side bodies read (`gameControl`, `itemTypes`,
  `generateAction`, `setCurrentContainer`, `getCurrentContainer`, `log`, `setEventFlag`, `getPlt`,
  `getPalette256`, `getTranslucentShadows`), and the duplicates were removed from `guiScript` rather
  than left in two homes.
- `boot.js`'s `saveServices().writeGame` bag (`:7337–7344`) supplies what `exportGame`/`putGame` read
  (`exportGame` itself defaults `putActor`, `width`, `height`, `hasEEEffects`); `doSaveGame` passes
  the _save folder_ (`SaveGameIterator.js:660`), which is `WriteGame`'s `folder`, so the plain
  `FileStream` (not the cache) is the correct analogue of
  `FileStream::Create(folder, name, IE_GAM_CLASS_ID)` → `FileStream.cpp:91–113`.
- **ADR-23 (SDL is a literal driver)** still holds in `plugins/SDLVideo/**`: no host branch, no
  `typeof` guard on an SDL call, no `?.` on a capability — the only defensive lookups are the
  `driverSeams` proxy, `coreCall`, and the two `ctx` rows above (which are engine seams, not SDL).
- Instruments on this slice: `check-oracle-cites` 0 stale (and 0 named off-definition),
  `check-bare-cites` 2 suspects inside this slice (`OGGReader.js:186` ×2, both already covered by the
  open DOC-10 row), `engine-purity` 0/0, `port-depth --check` 0 drifted, `check-config-defaults`
  0 missing / 0 mismatch / 12 port-only, `check-catch-logs` 0 silent (4 marked),
  `check-refusal-logs` 37 sites 0 unlogged, `check-loop-bounds` 20 loops 0 unannotated,
  `check-spec-cites` 0 unresolvable, `check-found-issues` 170 live rows 0 problems,
  `port-methods --audit` 1 259/1 259, my own census 214 oracle files / 4 619 definitions / 0
  unexplained misses.

## §6 Blind spots

1. **The ~600-line GUIScript facade still cannot be censused statically** (`boot.js:6061–7140`): it
   starts from spreads (`...dialogGuiSvc()`, `...scriptCoreSeams`) and keeps accumulating keys, while
   `report-unsupplied-services.mjs` only knows literal keys and every consumer calls with `?.`. My
   spot check of this wave's new keys passed, but the settling method is the one wave 17 named: boot a
   headless engine with a recording `Proxy` on `svc` and on the `GUIScript` module and diff the reads
   against the bag. Re-confirmed not doable by grep. **The `fxctx` census in §2.4/§4.2 is the tractable
   version of the same idea and should be extended to `actorServices`, `projectileServices`,
   `mapServices` and `gameData.services` — each is a plain literal with a known consumer file, so the
   same 75-vs-74 comparison applies; only the facade is genuinely out of reach.**
2. **Bitstreams, still unread by any wave:** `BIKPlayer` (2 260) + `GetBitContext` (509) + `dct`
   (130) + `dsputil` (172) + `fft` (500) + `mem` (132) + `rational` (153) + `rdft` (156);
   `MVEPlayer` (804) + `gstmvedemux` (171) + `mve` (52) + `mveaudiodec` (119) + `mvevideodec16` (815)
   - `mvevideodec8` (764); `ACMReader.js:1–426` (tables + synthesis, with `decoder`/`unpacker` folded
     in); `OGGReader/vorbisfile.js` (156). Names are complete; verification needs real-media fixtures and
     a byte-exact decode vector. `GetBitContext.js:15` has one cite suspect
     (`merge (GetBitContext.cpp:85–147)`, the name lives at 127) that needs a fixture-side read to
     settle.
3. **Read only mechanically:** all of `core/Video/{Pixels(433), RLE(277)}.js`'s per-pixel loops;
   `plugins/SDLAudio/SDLAudio.js` (529) beyond `ChannelManager`; `Audio/{AmbientMgr, MusicLoop,
Ambient, SpatialMonitor, BufferCache}` bodies beyond their seams; `Logging/{Stdio, MainLogger}`;
   `plugins/{VLCPlayer, NullSound, ZLibManager}` bodies; `2DAImporter`/`KEYImporter`/`BIFImporter`
   bodies (unchanged since wave 17, spot-read only through census); the remaining 12
   `core/InterfaceConfig.js` cite sites (`InterfaceConfig.h:18,20,24,26,28`, `:91`,
   `InterfaceConfig.cpp:35,42,154,362,406`, `Interface.cpp:1546`, `GUIScript.cpp:13204`).
4. **`core/Interface.js` still has ~2 600 unread lines**: the `Init*`/`Load*` bodies beyond
   `initializeSearchPath`/`LoadSprites`/`LoadFonts`, `QuerySlot*` past the tip, `GetToken*`,
   `SaveConfig`'s INI writer beyond the first two `create` calls, and `PlayMovie` past
   `moviePlayer.play` (the `IESubtitles` palette-row skip, `:4064–4100`). The manifest's measured
   depth (≈46 %) matches what I read.
5. **`InterfaceConfig`'s loader pipeline** (`loadFromDictionary`/`loadFromCFG`/`loadFromArgs`/
   `sanityCheck`) still has **no production caller** — only tests and `index.js` reach it, because
   hosts pass `config` directly. That is the live shape of open DOC-7/DOC-8 and needs a coordinator
   decision (host boundary vs missing caller) before wave 19 reads it as a finding for the third time.
6. **`boot.js` outside the mandated areas** — the ~600-line facade body (see 1), the `fxServices`
   literal beyond the names the ctx census covers, and the combat/opcode glue: swept for _names_ only.
7. **Not raised as rows (evidence insufficient or documented):**
   - `GAMImporter.gamStoredFileSize` sizes the GAM by **serialising it**, then `putGame` serialises
     again (two full exports per save). Correct, but O(save) twice; and its `width`/`height` default
     640×480 is what `exportGame` writes into each PC's `viewPos`, where `GAMImporter.cpp:872–878` uses
     `core->config.Width/Height` **and** honours `UseAsLibrary` by writing the actor's stored value.
     `viewPos` lands in `ignoredFields` on load (`GAMImporter.cpp:497`), so the impact is cosmetic —
     but the `UseAsLibrary` branch is not reproduced at all. S2's file; flagging here.
   - `TextDecoder("latin1")` in `createLooseTextReader` is, per the WHATWG Encoding Standard, an alias
     for **windows-1252**, not ISO-8859-1 (`GameCheck.py:98`'s `encoding='latin-1'`). Only the ASCII
     subset is compared, so nothing changes today; the comment claims latin-1.
   - `Interface.writeGame` uses a plain `FileStream`, so a `folder === CachePath` call would write to
     the real filesystem — unreachable today (`doSaveGame` passes the save folder), the same shape
     wave 17 recorded for `createOutput`.
   - `apps/game/dist/**` carries compiled copies of every cite above; it is regenerated build output
     and is excluded from the instrument, so I did not audit it.
