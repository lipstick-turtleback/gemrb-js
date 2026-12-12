# S1 — the spine, boot, IO/archive/media plugins, and the hosts

Wave 17, slice 1 (verification only). Branch `truthfulness-sweep`. **Tree state:** the audit started
at `44c07ab9` (r2175) with the uncommitted WIP the brief describes (`core/GUI/GameControl.js`,
`core/Scriptable/Scriptable.js` + four test files, `decisions.md`, `port-status.md`,
`port-manifest.json`); mid-audit that WIP was **committed by the concurrent session as `6e79864a`**
("AddAction's string overload, and the decision log put back together") and the tree went clean. Every
cite below was read against the working tree and is **unchanged by that commit** — the only two engine
files in it are `core/GUI/GameControl.js` and `core/Scriptable/Scriptable.js`, neither in this slice
(verified with `git diff --name-only 44c07ab9 6e79864a`). Oracle `_blobs_/gemrb-master/gemrb/` @
`cf82209` (read-only), cited relative to its `gemrb/` dir.

Prior waves read: 13/14/15 verdicts, wave 16's S1 slice
(`docs/engine/archive/audits/audit-parity-wave16-2026-12-06/01-spine-boot-io.md`), the open ledger
`docs/engine/found-issues.md` (rows touching this slice: DOC-7/8/12–17, SF-1/2/4/5, FA-* facade
family, ENC-1, DBG-1, GUI-5) and `found-issues-archive.md` (all 45 wave-16 rows). No row below
re-reports an open or archived item; where one is in this slice I say "confirmed fixed" / "confirmed
still open" in §5.

## Scope owned by this slice (every file, all read or censused)

- **core root (47):** `Core`, `Interface`, `InterfaceConfig`, `Resource`, `ResourceDesc`,
  `ResourceManager`, `ResourceMgr`, `ResourceSource`, `DataFileMgr`, `Cache`, `LRUCache`,
  `ServiceCache`, `SrcMgr`, `StringMgr`, `Plugin`, `PluginLoader`, `PluginMgr`, `Factory`,
  `FactoryObject`, `TypeID`, `Holder`, `VarFile`, `Compressor`, `Debug`, `ArchiveImporter`, `KeyMap`,
  `MoviePlayer`, `MurmurHash`, `RGBAColor`, `CircularBuffer`, `Geometry`, `Region`, `Polygon`,
  `Orientation`, `EnumFlags`, `EnumIndex`, `BucketPriorityQueue`, `RNG`, `Timer`, `Callback`,
  `SoundMgr`, `MusicMgr`, `MapReverb`, `errors`, `globals`, `ie_types`, `versions`
- **`core/Logging` (4):** `Logger`, `Logging`, `Loggers/Stdio`, `MainLogger`
- **`core/Resources` (6):** `base64`, `contracts`, `game-sources`, `memory-fs`, `resource-types`,
  `tilesets`
- **`core/Streams` (10):** `DataStream`, `File`, `FileCache`, `FileStream`, `MappedFileMemoryStream`,
  `MemoryStream`, `SlicedStream`, `PosixFile`, `ByteWriter`, `Encryption`
- **`core/Strings` (8):** `CString`, `Format`, `Iconv`, `String`, `StringConversion`, `StringMap`,
  `StringView`, `UTF8Comparison`
- **`core/System` (3):** `FileFilters`, `VFS`, `swab`
- **`core/Audio` (9):** `Ambient`, `AmbientMgr`, `AudioBackend`, `AudioSettings`, `BufferCache`,
  `MusicLoop`, `Playback`, `PlaybackConfig`, `SpatialMonitor`
- **`core/Video` (4):** `Video`, `Pixels`, `RLE`, `RgbaSurface`
- **`boot.js`** (8 211 lines, the whole service assembly)
- **plugins (18 dirs, all files):** `BIFImporter`, `KEYImporter`, `DirectoryImporter`,
  `ZLibManager`, `TLKImporter` (incl. `TlkOverride`), `INIImporter`, `ACMReader`, `OGGReader`
  (incl. `vorbisfile`, `decoder`, `unpacker`), `WAVReader`, `MUSImporter`, `BIKPlayer` (+ its
  `GetBitContext`/`dct`/`fft`/`mem`/`rational`/`rdft` helpers), `MVEPlayer` (+ its four decoders),
  `VLCPlayer`, `SDLAudio` (incl. `ChannelManager`), `SDLVideo` (incl. `SDL20Video`, `SDLVideo`,
  `SDLSurfaceSprite2D`, `SDLPixelIterator`, `GamepadControl`, `DPadSoftKeyboard`, `SDL`),
  `NullSound`, `NullSource`, `OpenALAudio`
- **hosts:** `packages/platform-node/**` (4), `packages/platform-web/**` (19), `packages/sdl/**`
  (15 src + `render/`), `apps/game/**` (main + lab + gui-window + shaders, `dist/` excluded),
  `apps/cli/**`

Out of this slice by assignment: `core/GameData.js`, `core/Table.js` (S4), `core/GlobalTimer.js`,
`core/GUI/**` (S5), `core/Video/AreaView.js`, `core/Video/AreaCensus.js` (S2),
`plugins/GUIScript/GUIScript.js` and `GUIScripts/**` (S6 — read here only as _consumers_ of the
boot facade).

## §1 Verdict

**The spine is still a faithful port, and every wave-16 fix I re-checked in this slice holds** (7 of
13 spot-verified in §5, including the FileCache counter, the double-speech row and the
Ctrl+Space hotkey). All 63 oracle `core/*.cpp` have a same-named JS module, and every oracle
`plugins/*` directory except `Tracy` (the profiler) exists under `packages/engine/src/plugins`, with a
same-named module for every `.cpp` in the 24 directories this slice owns; the method census (~796
oracle definitions, re-run this wave) has **no unexplained miss** — every raw miss collapses to a fold, a destructor, `std::` noise or a
ledger-declared replacement. The rule instruments are green on this slice: 0 stale cites, 0
bare-span suspects, 0 purity warnings, 0 unlogged refusals, 0 silent catches, 0 unbounded loops.

**One P2, and it is a rule-13 shape rather than a porting error:** the web host replaces the ported
`MoviePlayer` with a `<video>` element and then tells the SDL driver there is no movie player, so on
the **default** web backend (`videoBackend = "sdl"`, `apps/game/main.js:237`) `Interface::PlayingMovie`
is permanently false and the engine's own movie state machine is never exercised (W17-S1-01).

**The dominant failure class is truthfulness, not machinery.** `check-oracle-cites` reports "no stale
cites" over 21 137 cites, yet **83 named cites in 26 of this slice's files point 1–9 lines early**
(W17-S1-04) — the guard resolves a cite to _a_ line, never to the _named function's_ definition. The
open GUI-5 row claims the whole-tree backlog is down to 8 (all in the concurrent session's two
files); that claim is **disproven** for this slice, which alone holds 83.

**Residual risk** is concentrated where I could only census: the BIK/MVE/ACM bitstreams, the
`SDL20Video` event/blit bodies, `Interface.js`'s remaining ~2 500 lines, and the GUIScript facade
(whose key set cannot be censused statically — see §6.1).

**No P0 and no P1.** Nothing found breaks boot, the search path, the TLK/KEY/BIF readers, the audio
managers, the FileCache budget or the ADR-23 SDL split.

## §2 Coverage

Census method: every oracle `.cpp`/`.h` in scope had its `Class::method(` definitions extracted and
matched against the engine module's _full text_ (so a fold/rename counts); raw misses were
hand-triaged. Named cites were checked two ways: `node scripts/check-oracle-cites.mjs
--strict-names`, and a local scan that resolves each `Name (File.cpp:NNNN)` to the oracle function
that **encloses** line NNNN (§3 W17-S1-04). `up/miss` is the raw textual census.

### 2.1 core root spine

| Engine module (lines)                                                                                                                                                                                                                                                                                              | Oracle                             | up/miss                                         | Depth                                                                                                                                                                                                                                                                                                                                                                                                                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Interface.js` (4 678)                                                                                                                                                                                                                                                                                        | `core/Interface.cpp`               | 184/21 raw → 0 real                             | **medium-deep**: ctor-order region, `initializeSearchPath` (`:2466–2540`), `readEngineName` (`:399–417`) / `addGameOverrides` (`:429–505`), `loadInitialValues` (`:4129–4165`), `getString`/`getMBString`/`updateString` (`:1781–1815`), `writeGame` (`:1688–1710`), `writeWorldMap`/`compressSave`/`createOutput` (`:507–1610`), `swapoutArea` (`:1632–1660`), `playingMovie` (`:3884`), `getResourceDirectory` (`:349–400`) | faithful on all of the above; the 21 raw misses are folds (`Get*Bonus`→`GameData.js`, `ReadGameTimeTable`→`boot.js`, `RegisterOpcodes`→`boot.js`, `TranslateStat`/`ResolveStatBonus`→`GameData.js`, `InitItemTypes`→`:187`, `RegisterHotKeyCallback`→`boot.js:7793`) or `~Interface`/`std::` noise. **19 cite defects** → W17-S1-04. **1 dead guard** → W17-S1-02                                                                 |
| `boot.js` (8 211)                                                                                                                                                                                                                                                                                                  | `GemRB.cpp` + `Interface.cpp` ctor | n/a (composition root)                          | **medium**: header + `bootEngine` entry (`:2492–2600`), TLK string cache (`:1109–1295`), GameData-service factory (`:2021–2160`), audio/music assembly (`:2641–3800`), TLKImporter ctor (`:5425–5475`), save services (`:7185–7245`), `guiScriptSvc` head (`:5937–5990`), Ctrl+Space (`:7793–7802`); **service-bag census** run over every literal in the file (script)                                                       | faithful where read (`loadEncoding`, `initAudioSoundChannels`, `readResRefTable("defsound")`, `AudioPlayback`/`SpatialMonitor`/`AmbientMgr`/`MusicLoop`/`MUSImporter` wiring all match their ctor contracts); `setVFSConfig` (W16-S1-03) and the StupidityDetector note (W16-S1-04) are live. **1 unbounded cache family** → W17-S1-05; **1 unsupplied seam** → W17-S1-02. The ~500-line facade body is censused, not read (§6.1) |
| `core/Core.js` (329)                                                                                                                                                                                                                                                                                               | `core/Core.cpp`                    | 5/0                                             | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful; 1 cite off (W17-S1-04)                                                                                                                                                                                                                                                                                                                                                                                                  |
| `core/InterfaceConfig.js` (353)                                                                                                                                                                                                                                                                                    | `core/InterfaceConfig.cpp`         | 5/3 (`std::`)                                   | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | `CoreSettings` 66 fields incl. `CachePath="./Cache2"` (`:77`) and the DOC-8-corrected clamps match `InterfaceConfig.h:37–117`; `loadFromDictionary`/`loadFromCFG`/`loadFromArgs`/`sanityCheck` present but **no production caller** (§6.6, open DOC-7/8)                                                                                                                                                                          |
| `core/PluginMgr.js` (123) / `Plugin.js` (21) / `PluginLoader.js` (8)                                                                                                                                                                                                                                               | `.cpp`/`.h`                        | 12/0 · 1/0 · 1/1                                | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful; `PluginLoader` is the declared ES-module replacement                                                                                                                                                                                                                                                                                                                                                                    |
| `core/ResourceManager.js` (159) / `Resource.js` (18) / `ResourceDesc.js` (48) / `ResourceSource.js` (123) / `ResourceMgr.js` (141)                                                                                                                                                                                 | `.cpp`/`.h`                        | 8/3 (`std::`) · 4/0 · 5/0 · 0 · 0               | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful (add-source flags, descriptor-then-path order, `PrintPossibleFiles` miss text, abstract `ImporterBase` family)                                                                                                                                                                                                                                                                                                           |
| `core/Resources/{base64,contracts,game-sources,memory-fs,resource-types,tilesets}.js` (66–353)                                                                                                                                                                                                                     | _no oracle file_                   | n/a                                             | medium (`game-sources.js` deep; the other five mechanical)                                                                                                                                                                                                                                                                                                                                                                    | declared port additions; `game-sources.js` is the keyed-resource index + unhardcoded mount, the search-path assembly itself lives in `Interface.js:2466–2540` (faithful)                                                                                                                                                                                                                                                          |
| `core/Cache.js` (81) / `LRUCache.js` (125) / `ServiceCache.js` (39)                                                                                                                                                                                                                                                | `Cache.h`/`LRUCache.h` / none      | 2/0 · 1/0 / n/a                                 | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful incl. `SetAt`'s evict-before-duplicate and the predicate/last-item eviction walk; `ServiceCache` is a declared port addition, live (`EffectQueue.js:46`)                                                                                                                                                                                                                                                                 |
| `core/DataFileMgr.js` (8) / `Compressor.js` (28) / `ArchiveImporter.js` (46) / `Holder.js` (8) / `Callback.js` (8) / `EnumFlags.js` (8) / `PluginLoader.js`                                                                                                                                                        | `.h`                               | 0/0                                             | mechanical                                                                                                                                                                                                                                                                                                                                                                                                                    | declared seams/replacements, each with its ledger row                                                                                                                                                                                                                                                                                                                                                                             |
| `core/SrcMgr.js` (108) / `TypeID.js` (21) / `MurmurHash.js` (66) / `CircularBuffer.js` (53) / `RGBAColor.js` (123) / `EnumIndex.js` (74) / `Factory.js` (55) / `FactoryObject.js` (22) / `BucketPriorityQueue.js`                                                                                                  | `.cpp`/`.h`                        | 3/0 · 0/0 · 3/0 · 1/0 · 0/0 · 0/0 · 4/1 · – · – | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful (`Math.imul`/`>>> 0` at every uint32 seam in MurmurHash; `CircularBuffer` move-to-back)                                                                                                                                                                                                                                                                                                                                  |
| `core/Orientation.js` (117)                                                                                                                                                                                                                                                                                        | `Orientation.h`                    | 1/0                                             | **deep (cites)**                                                                                                                                                                                                                                                                                                                                                                                                              | laws faithful; **all six cites now exact** (16–50, 99–112, 114–134, 136–147, 151–154 — re-derived this wave) → W16-S1-09 confirmed fixed                                                                                                                                                                                                                                                                                          |
| `core/VarFile.js` (55) / `core/KeyMap.js` (147) / `core/MapReverb.js` (237) / `core/Polygon.js` (181) / `core/Geometry.js` / `core/Region.js` / `core/RNG.js` / `core/Timer.js` (65) / `core/Debug.js` (55) / `core/globals.js` (313) / `core/ie_types.js` (215) / `core/versions.js` (46) / `core/errors.js` (52) | `.cpp`/`.h`                        | 0/0 mostly                                      | medium (Timer/Debug/VarFile/KeyMap deep)                                                                                                                                                                                                                                                                                                                                                                                      | `Timer.h` and `Debug.h` match member-for-member (`fireDate <= time`, `repeats` countdown, all 12 `DebugMode` values); `VarFile`'s 44-byte record (`8+32+4`) matches `Interface.cpp:1870–1882`; 7 cite defects across `KeyMap` (2), `MapReverb` (2) and `Polygon` (3) → W17-S1-04                                                                                                                                                  |
| `core/StringMgr.js` (78) / `core/SoundMgr.js` (63) / `core/MusicMgr.js` (64)                                                                                                                                                                                                                                       | `.h` (SoundMgr `.cpp`)             | 0/0                                             | medium                                                                                                                                                                                                                                                                                                                                                                                                                        | faithful abstract contracts; `STRING_FLAGS` matches `StringMgr.h` bit-for-bit; MusicMgr's 9 pure virtuals all present                                                                                                                                                                                                                                                                                                             |
| `core/MoviePlayer.js` (504)                                                                                                                                                                                                                                                                                        | `MoviePlayer.cpp`                  | 15/3 (`std::`)                                  | **deep**                                                                                                                                                                                                                                                                                                                                                                                                                      | faithful state machine incl. `timerWait`'s non-positive guard (rule 21 note in-file); `services.sleep` is a documented no-op default. **The host bypasses it** → W17-S1-01                                                                                                                                                                                                                                                        |

### 2.2 Streams / Strings / System / Logging

| Engine module                                                                                                                                                                             | Oracle                       | up/miss                                     | Depth                   | Result                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Streams/FileCache.js` (242)                                                                                                                                                              | `FileCache.cpp/.h`           | 1/0                                         | **deep**                | `CacheCompressedStream` algorithm-identical (non-overwrite `seek(length)` arm, case-insensitive probe, `expectedSize` port addition); **the W16-S1-01 counter fix holds** (`CacheDirectory` overrides `set`/`delete`/`clear`). **1 stale constant** → W17-S1-03 |
| `Streams/MemoryStream.js` (88)                                                                                                                                                            | `MemoryStream.cpp`           | 6/1 (`~`)                                   | **deep**                | faithful incl. `Seek(END)=size-newpos` and the unsigned-wrap negative check (documented)                                                                                                                                                                        |
| `Streams/SlicedStream.js` (103)                                                                                                                                                           | `SlicedStream.cpp/.h`        | 6/1 (`~`)                                   | **deep**                | `Read`/`Seek` faithful (parent transport, 16384 threshold, zero-fill deviation documented). `write()` throws where upstream `error()` logs — noted §6.3, not raised                                                                                             |
| `Streams/DataStream.js` (304)                                                                                                                                                             | `DataStream.cpp`             | 15/0                                        | medium-deep             | scalars/endianness/`ReadLine`/`ReadRegion` read; **`writePoint` present** (`:197`) → W16-S1-08 confirmed fixed                                                                                                                                                  |
| `Streams/FileStream.js` (154)                                                                                                                                                             | `FileStream.cpp`             | 12/1 (`std::`)                              | medium                  | `Create`'s 3 overloads fold to `create(path)` with `pathJoinExt` at the call site (documented); the 8 cites are displaced → W17-S1-04                                                                                                                           |
| `Streams/PosixFile.js` (194) / `Streams/File.js` (8) / `Streams/ByteWriter.js` / `Streams/Encryption.js`                                                                                  | `.cpp` / none                | 12/2 (`~`,`swap`)                           | mechanical              | `File.js` is the declared platform seam; `ByteWriter`/`Encryption` are declared port additions                                                                                                                                                                  |
| `Streams/MappedFileMemoryStream.js` (8)                                                                                                                                                   | `MappedFileMemoryStream.cpp` | 7/6                                         | mechanical              | declared `replaced` (platform `readSync` into `MemoryStream`), ledger row present                                                                                                                                                                               |
| `Strings/CString.js` (253) / `String.js` (145) / `StringView.js` (87) / `UTF8Comparison.js` (86) / `StringConversion.js` (143) / `StringMap.js` (90) / `Iconv.js` (8) / `Format.js` (151) | `.h`/`.cpp`                  | 12/0 · 11/0 · 6/1 · 1/0 · 0/0 · 3/0 · – · – | mechanical + spot reads | census-faithful; `Iconv` declared replaced, `Format` declared port addition. **Not read line-by-line** (§6.3); ENC-1 (open) lives in `StringConversion.js`                                                                                                      |
| `System/VFS.js` (600+)                                                                                                                                                                    | `VFS.cpp`                    | 16/7 (`std::`)                              | mechanical + spot reads | `setVFSConfig` now has its caller (W16-S1-03 fixed); 1 cite defect → W17-S1-04; `FileModificationTime`/`DirectoryIterator` not re-read (§6.3)                                                                                                                   |
| `System/FileFilters.js` (71) / `swab.js` (41)                                                                                                                                             | `.h`/`.cpp`                  | 1/0 · 0/0                                   | mechanical              | faithful by census                                                                                                                                                                                                                                              |
| `Logging/Logger.js` (138)                                                                                                                                                                 | `Logger.cpp`                 | 10/3 (`move`,`~`,`StartProcessingThread`)   | medium                  | level gate + queue faithful; `StartProcessingThread` dropped (single-thread, declared); **4 cites displaced** → W17-S1-04; `@grb/core` claim gone → W16-S1-10 fixed                                                                                             |
| `Logging/Logging.js` (214)                                                                                                                                                                | `Logging.cpp`                | 3/2 (`fmt`)                                 | medium                  | both opposite gate directions kept verbatim; `addGemRBLog` sink ordering checked (`:150–165`)                                                                                                                                                                   |
| `Logging/Loggers/Stdio.js` (68) / `MainLogger.js` (619)                                                                                                                                   | `.cpp` / none                | 10/5 (`fmt`)                                | mechanical              | `Stdio` faithful by census; `MainLogger` declared port addition                                                                                                                                                                                                 |

### 2.3 Audio / Video

| Engine module                                                                                                                                                                    | Oracle                        | up/miss                     | Depth                     | Result                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Audio/AudioSettings.js` (271)                                                                                                                                                   | `AudioSettings.cpp`           | 23/0                        | mechanical (wave-16 deep) | unchanged since wave 16; not re-derived                                                                                                                                                                                                                                          |
| `Audio/Playback.js` (263)                                                                                                                                                        | `Playback.cpp`                | 16/1                        | **deep**                  | `services.currentAreaName`/`loadSoundResource` supplied by boot (`:3732–3739`); `#getMonitor` falls back to the **canonical** `getAudioSpatialMonitor()` store (not a silent default)                                                                                            |
| `Audio/AmbientMgr.js` (369) / `SpatialMonitor.js` (118) / `MusicLoop.js` (191) / `Ambient.js` (123) / `AudioBackend.js` (156) / `PlaybackConfig.js` (45) / `BufferCache.js` (74) | `.cpp`/`.h`                   | 20/3 · 6/0 · 13/2 · 4/0 · – | medium                    | seams (`game`, `loadSoundResource`, `currentAreaName`, `spatialMonitor`) all supplied by boot or falling back to the canonical store; 4 cite defects (AmbientMgr 1, MusicLoop 3) → W17-S1-04; bodies beyond the seams not branch-verified (§6.3)                                 |
| `Video/Video.js` (638)                                                                                                                                                           | `Video.cpp`                   | 29/2 (`~`,`find`)           | **deep (contract)**       | every seam is a `#host` lookup with a once-only rule-12 WARNING (`missingHostMethods`); `canDrawRawGeometry` default false matches `Video.h:145`; `blitSpriteNativeClipped` **is** implemented by the driver (`SDL20Video.js:525`) so the proxy resolves it — no dead seam found |
| `Video/Pixels.js` (408) / `RLE.js` (277) / `RgbaSurface.js` (100)                                                                                                                | `Pixels.cpp` / `RLE.h` / none | 10/1 · –                    | mechanical                | census-faithful; pixel loops not branch-verified (§6.3); 1 cite defect in Pixels → W17-S1-04                                                                                                                                                                                     |

### 2.4 Plugins

| Engine module                                                                                                                                                                                | Oracle                                     | up/miss                        | Depth               | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TLKImporter/TLKImporter.js` (496) + `TlkOverride.js` (331)                                                                                                                                  | `TLKImporter.cpp/.h`, `TlkOverride.cpp/.h` | 20/2 · 13/1 (`ReleaseSegment`) | **deep**            | `HasAltTLK()` = `Boolean(language)` = `return Language` (`TLKImporter.cpp:426–430`) ✔; `getStringBlock`, `UpdateString`, `OpenAux`/`CloseAux` read; the 12-key ctor bag boot passes (`boot.js:5438–5456`) covers every `services.*` read. `TlkOverride`'s compact-snapshot deviation is recorded (r1823) and the free-list/segment walk is algorithmically equivalent; 2+1 cite defects → W17-S1-04                                                                                                             |
| `MUSImporter/MUSImporter.js` (342)                                                                                                                                                           | `MUSImporter.cpp`                          | 13/3 (`~`,`fmt`)               | **deep**            | token walk, `MUS_SIZE` cap, `Start`/`End`/`HardEnd`/`SwitchPlayList`/`PlayNext` compared statement-by-statement against `:136–235` — **incl. the `-1`→`0` unsigned wrap quirk** (documented); `openPlaylist`'s `ReadLine(line,5)` 4-char cap is fixed and documented (r1626 MP-D2/D6). 6 cite defects → W17-S1-04                                                                                                                                                                                               |
| `SDLAudio/ChannelManager.js` (74)                                                                                                                                                            | `ChannelManager.cpp`                       | 4/0                            | **deep**            | `emplace`-never-overwrites, `IsMyChannel`, `finishedCallback`, `Init` latch all identical; `shutdown()` is a declared port addition. 2 cite defects (off by one)                                                                                                                                                                                                                                                                                                                                                |
| `SDLAudio/SDLAudio.js` (529)                                                                                                                                                                 | `SDLAudio.cpp`                             | 41/5 (destructors)             | medium              | `IsMyChannel`/`Request` usage and the `Init` latch checked through ChannelManager; body not re-read (§6.3)                                                                                                                                                                                                                                                                                                                                                                                                      |
| `SDLVideo/SDLVideo.js` (555) / `SDL20Video.js` (1 161) / `SDLSurfaceSprite2D.js` (464) / `GamepadControl.js` (68) / `DPadSoftKeyboard.js` (119) / `SDLPixelIterator.js` (58) / `SDL.js` (18) | 8 oracle files                             | 20/6 · 50/4 · – · 5/0 · 10/0   | medium (driver)     | **ADR-23 respected**: no host branch, no `typeof` guard on an SDL call, no `?.` on a capability — the only `typeof` uses are the `driverSeams` proxy and the core seam. **Proxy census: 220 of 221 `SDL.*` symbols the driver reads exist in `@grb/sdl`** (the 221st is the `SDL.SDL_*` in a comment). The `BlitSprite`/`BlitGameSprite`/`SetSurfacePalette` "misses" are the deliberate base-class fold into `Video.js`. 7 cite defects → W17-S1-04; bodies of the event/blit paths not branch-verified (§6.2) |
| `KEYImporter.js` (442) / `DirectoryImporter.js` (198)                                                                                                                                        | `.cpp`                                     | 9/3 (`std::`) · 6/1            | medium              | header/entry decode + `RESREF\0type` index read; 4 + 6 cite defects → W17-S1-04                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `BIFImporter.js` (501)                                                                                                                                                                       | `.cpp`                                     | 8/1 (`~`)                      | medium              | `DecompressBIFC` incl. the r1684 progress guard; SF-4 (silent failure paths) is **open** and unchanged — not re-reported                                                                                                                                                                                                                                                                                                                                                                                        |
| `ZLibManager.js` (107)                                                                                                                                                                       | `.cpp`                                     | 2/0                            | medium              | one-window inflate + short-read refusal + `Z_STREAM_END` seek-back from `{out, consumed}`; the web codec still has no `inflateSyncInfo` — W16-S1-13 was **closed as a recorded latent deviation** and `decisions.md` carries it (confirmed, §5)                                                                                                                                                                                                                                                                 |
| `INIImporter.js` (222)                                                                                                                                                                       | `.cpp`                                     | 11/3 (`std::`)                 | mechanical          | `begin`/`end` absent (no consumer); 1 cite defect                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ACMReader.js` (426) + `decoder.js`/`unpacker.js` (8)                                                                                                                                        | 3 files                                    | 4/0                            | mechanical          | behaviour present under invented names (W16-S1-12, archived as a record row); bit-exactness not verified — §6.2                                                                                                                                                                                                                                                                                                                                                                                                 |
| `OGGReader.js` (233) + `vorbisfile.js`                                                                                                                                                       | `.cpp`                                     | 3/0                            | mechanical          | `vorbisfile.js` is a declared port-only decoder; not read                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `WAVReader.js` (234)                                                                                                                                                                         | `.cpp`                                     | 3/0                            | mechanical          | documented 8-bit split deviation; not re-read                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `BIKPlayer.js` (2 260) + 6 helpers (1 580)                                                                                                                                                   | 7 files                                    | 34/1 (`~`)                     | **mechanical only** | names complete; `services.movieBuffer`/`createAudioStream` are documented port additions with rule-12 refusals, not dead seams. Bitstreams not read — §6.2                                                                                                                                                                                                                                                                                                                                                      |
| `MVEPlayer.js` (804) + 4 decoders (1 868)                                                                                                                                                    | 5 files                                    | 18/0                           | **mechanical only** | names complete; decoders not read — §6.2                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `VLCPlayer.js` (530)                                                                                                                                                                         | `.cpp`                                     | 8/1 (`~`)                      | mechanical          | libVLC seam declared; not read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `NullSound.js` (153) / `NullSource.js` (8) / `OpenALAudio.js` (8)                                                                                                                            | `.cpp`                                     | 3/0 · 4/4 · 36/36              | mechanical          | `NullSound` faithful; `NullSource`/`OpenALAudio` are the two declared `replaced` stubs (W16-S1-11's ledger wording is the only issue, archived)                                                                                                                                                                                                                                                                                                                                                                 |

### 2.5 Hosts

| Path                                                                                                               | Depth                                      | Result                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/platform-node/src/filesystem.js` (472)                                                                   | medium                                     | **W15-08 holds**: `isDirectorySync` still logs every non-`ENOENT` stat failure (`:219–235`); `userProfilePath` env/XDG/App-Store logic present (`:23–125`)                                                               |
| `packages/platform-node/src/compression.js` (48)                                                                   | medium                                     | supplies **both** `inflateSync` and `inflateSyncInfo` (`:28`) — the node half of W16-S1-13                                                                                                                               |
| `packages/platform-node/src/{pathfinder-worker,pathfinder-worker-entry}.js`                                        | mechanical                                 | declared host worker seam                                                                                                                                                                                                |
| `packages/platform-web/src/video.js` (280)                                                                         | medium                                     | `createWebMovieFactory` (`:80–172`) is a `<video>`-element **shim**, not a `MoviePlayer` → W17-S1-01                                                                                                                     |
| `packages/platform-web/src/sdl-video.js`                                                                           | medium                                     | builds `createSDL(...)` with all host hooks and `new SDL20VideoDriver(SDL)`; leaves `video.core = {config}` and `apps/game` replaces it with the 7-member seam — the replacement always happens, so no partial-seam hole |
| `packages/platform-web/src/compression.js`                                                                         | medium                                     | still no `inflateSyncInfo` (W16-S1-13 latent, recorded)                                                                                                                                                                  |
| `packages/platform-web/src/{canvas-video,pixi-video,video-driver-seams}.js`                                        | mechanical                                 | alternative `Video` implementations; `blitSpriteNativeClipped`/`drawRectImp`/`swapBuffersImp` present, no engine mechanism re-implemented                                                                                |
| `packages/platform-web/src/{filesystem,http-filesystem,save-filesystem,cache-filesystem,block-cache,blob-sync}.js` | mechanical                                 | W15-08 web half present                                                                                                                                                                                                  |
| `packages/platform-web/src/{sdl-audio,sdl-input,sdl-gamepad,input,time}.js`                                        | medium                                     | input/audio go through `@grb/sdl` → the ported drivers (ADR-23); no host stand-in found                                                                                                                                  |
| `packages/sdl/src/**` (15 + `render/`)                                                                             | **deep (surface census)**                  | the libSDL2 proxy; 220/221 driver symbols present                                                                                                                                                                        |
| `apps/game/main.js` (≈3 000)                                                                                       | medium (video/movie/input/save seams only) | `videoBackend` defaults to `"sdl"` (`:237`); the driver seam at `:1234–1246` is complete except `getMoviePlayer` → W17-S1-01; W15-11 (`!hudCanvas` gate) holds                                                           |
| `apps/game/{lab,gui-window,random-hero}.js`, shaders                                                               | mechanical                                 | host UI only; the facade bags they pass are S6's consumer surface (FA-* rows)                                                                                                                                            |
| `apps/cli/index.js` (572)                                                                                          | mechanical                                 | data CLI (`find`/`ids`/`res`/`grep`/`2da`); no engine law                                                                                                                                                                |

## §3 Findings

| #         | Sev    | Kind           | Port (file:line)                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Oracle cite                                                                                                                                                                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Evidence                                                                                                                                                                                            | Conf. |
| --------- | ------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W17-S1-01 | **P2** | HOST-LEAK      | `apps/game/main.js:556–562` (`makeMoviePlayer: createWebMovieFactory(…)`), `:1235–1246` (`getMoviePlayer: () => null` at `:1238`), `packages/platform-web/src/video.js:80–172`; consumed at `plugins/SDLVideo/SDLVideo.js:196`                                                                                                                                                                                                                                               | `core/Interface.cpp:4278–4282` (`PlayingMovie` = `moviePlayer->IsPlaying()`), `plugins/SDLVideo/SDLVideo.cpp:136` (`… \|\| core->PlayingMovie())`), `core/MoviePlayer.cpp:41–94`                             | The host replaces the ported `MoviePlayer` with a `<video>`-element shim **and** tells the driver there is no movie player at all, so `PlayingMovie()` is permanently false and `BlocksEvents` never takes the movie branch on the **default** web backend; the engine's subtitle/frameskip/MoviePlayerControls law is never exercised while both implementations remain in place (rule 13's "leaving both in place is a bug"). The `// movies are skipped (boot-plan)` comment is stale (`boot.js:16` + archive S1-08/r1746)                                            | read both host files, the driver's `blocksEvents`, `Interface.playMovie` (`:3903–3975`), `MoviePlayer.js:145–180`; `grep makeMoviePlayer apps/game/main.js` → a real web movie factory is installed | high  |
| W17-S1-02 | P3     | DEAD           | `core/Interface.js:1694`; `boot.js:7212–7218`                                                                                                                                                                                                                                                                                                                                                                                                                                | `core/Interface.cpp:3821–3845`                                                                                                                                                                               | `const storedSize = services.getStoredFileSize?.(game) ?? 1` — boot's `writeGame` bag never supplies `getStoredFileSize`, so the `storedSize <= 0` refusal (upstream's `int size = gm->GetStoredFileSize(…); if (size > 0) … else Log(WARNING, "Internal error, game cannot be saved")`) can never fire: the write runs unconditionally and upstream's gate is dead code                                                                                                                                                                                                 | `grep -rn getStoredFileSize packages/engine/src` → declaration (`ResourceMgr.js:93,133`), abstract (`SaveGameMgr.js:28`), the read (`Interface.js:1694`) and **no supplier** in `boot.js`           | high  |
| W17-S1-03 | P3     | STALE + PARITY | `core/Streams/FileCache.js:87–88` (and its consumers `boot.js:2604,7191`, `core/Interface.js:508,1569`)                                                                                                                                                                                                                                                                                                                                                                      | `core/InterfaceConfig.h:48` (`path_t CachePath = "./Cache2";`)                                                                                                                                               | `export const CachePath = "Cache"`, commented "config.CachePath stand-in (Interface.cpp: CachePath defaults to `<home>/Cache`)" — both halves are wrong: the default is `./Cache2`, and the constant is not `config.CachePath` at all (the port's own `CoreSettings` has `./Cache2` at `InterfaceConfig.js:77`). A host-supplied `CachePath` is ignored and the value is handed to the save writers as `cachePath`; self-consistent today only because `createOutput` special-cases it into the in-memory map (`Interface.js:507–514`)                                   | read both files; `grep -n CachePath` in both                                                                                                                                                        | high  |
| W17-S1-04 | P3     | STALE          | **83 sites in 26 files** — worst: `core/Interface.js` (19), `core/Streams/FileStream.js` (8), `plugins/MUSImporter/MUSImporter.js` (6), `plugins/DirectoryImporter/DirectoryImporter.js` (6), `plugins/KEYImporter/KEYImporter.js` (4), `core/Logging/Logger.js` (4), `plugins/SDLVideo/{SDLVideo,SDL20Video}.js` (3+3), `plugins/MVEPlayer/MVEPlayer.js` (3), `core/Streams/SlicedStream.js` (3), `core/Polygon.js` (3), `core/Audio/MusicLoop.js` (3), + 15 files with 1–2 | e.g. `FileStream.cpp:37,44,50,69,115,136,154,184`; `Logger.cpp:46,71,57,92`; `MUSImporter.cpp:161,175,184,212,248`; `Interface.cpp:2870,2879,1287,1309,1315,1319,1329,1354,3505`; `ChannelManager.cpp:54,61` | Named cites are displaced **1–9 lines early**, consistently landing on the blank/comment line above the definition (the range length usually matches, so a human sees "right shape, wrong place"). Because `check-oracle-cites` resolves a cite to _any_ line and only compares the name loosely, it reports "no stale cites" and `--strict-names` flags 9 whole-tree — these 83 are invisible to both. GUI-5 is the open row for this family and claims the backlog is **8, all in `GameControl.js`/`Scriptable.js`**: that is disproven for this slice (83 here alone) | oracle line greps for every example in §4; plus a scan (recipe in §4) that resolves each `Name (File.cpp:NNNN)` against the function enclosing NNNN                                                 | high  |
| W17-S1-05 | P3     | LOOP-OOM       | `boot.js:1127–1129`, `:1193`, `:1199–1200`, `:1207`, `:1271`                                                                                                                                                                                                                                                                                                                                                                                                                 | `plugins/TLKImporter/TLKImporter.cpp:381–447` (upstream reads on demand, no cache)                                                                                                                           | The dialog.tlk memo is **four unbounded `Map`s** (`strings`, `soundRefs`, `entryFlags`, `altStrings`) keyed by a caller-supplied dword strref, one entry per distinct ref ever requested and never evicted — while the same file bounds its resource memos (`MEMO_LIMIT = 512` / 256, `boot.js:1550–1560`, `rememberBounded` at `:2007`). A script that asks for a sparse or adversarial strref range grows the maps without limit (rule 21)                                                                                                                             | read `createTlkStringCache` end-to-end; `grep -n "new Map()" boot.js` + `rememberBounded` usage                                                                                                     | high  |

Counts: **1 P2 · 4 P3 · 0 P0 · 0 P1** — kinds: `HOST-LEAK` 1, `STALE` 2, `DEAD` 1, `LOOP-OOM` 1.

## §4 Detail

### W17-S1-01 — the web host replaces the ported `MoviePlayer`, then denies it exists

The engine's movie path is fully ported (`core/MoviePlayer.js`, 504 lines; `BIKPlayer`/`MVEPlayer`/
`VLCPlayer` real ports per archive row S1-08/r1746), and `apps/game` installs a factory for it:

```js
// apps/game/main.js:556
makeMoviePlayer: createWebMovieFactory(
    canvas, gameFilesystem.inner ?? gameFilesystem, keyboard.signal,
    () => eng.dictionary.get("Volume Movie") ?? 100,
),
```

but that factory does not build a `MoviePlayer` — it returns an ad-hoc object with one member:

```js
// packages/platform-web/src/video.js:80–85
export function createWebMovieFactory(canvas, filesystem, signal, getVolume) {
    return (ref) => {
        if (!/^[a-z0-9_]{1,8}$/i.test(ref)) return null;
        const path = `movies/${ref.toLowerCase()}.wbm`;
        return { async play() { … doc.createElement("video") … } };
```

`Interface.playMovie` (`core/Interface.js:3903–3975`) then does
`moviePlayer.services ??= {}`, `enableSubtitles?.(…)`, `setSubtitles?.(…)` — every one of which is
`undefined` on this object, so the engine's `SubtitleSet.renderInBuffer`, `timerStart`/`timerWait`
frameskip accounting and `MoviePlayerControls` overlay never run. The same file's text confirms the
engine owns that law (`MoviePlayer.js:13–23`: "the state/accessors/timer/controls are ported, and
`Play` installs the `MoviePlayerControls` overlay").

The driver seam compounds it:

```js
// apps/game/main.js:1235–1246  (installed on the ?video=sdl path, which is the default,
//                                apps/game/main.js:237: videoParam === "canvas" || "pixi" ? … : "sdl")
gameVideo.core = {
    config: eng.config ?? {},
    getGameControl: () => gc,
    getMoviePlayer: () => null, // movies are skipped (boot-plan)
    …
```

and the driver's use of it is upstream's:

```js
// plugins/SDLVideo/SDLVideo.js:191–200  ≡  SDLVideo.cpp:131–145
blocksEvents(event, modState) {
    …
    if (isConsoleWindowOpen() || playingMovie(this.coreCall("getMoviePlayer"))) return false;
```

Upstream's `core->PlayingMovie()` (`Interface.cpp:4278–4282`) returns `moviePlayer->IsPlaying()`, so
during a cutscene movie upstream **stops blocking events**, so the movie's own input still reaches
`EventMgr` and the `MoviePlayerControls` overlay. In the port `playingMovie(null)` is `false` (`Interface.js:3885`), so events stay
blocked for the whole movie on the SDL backend. `Interface` also has no `moviePlayer` member to
consult — upstream's `MoviePlayer* moviePlayer` field has no home, which is _why_ the host had to
invent a null.

Consequence: on the default web surface a cutscene movie is drawn by the browser and the engine
neither knows it is playing nor gets the input. Neither implementation is deleted, and the comment
that justifies the null is stale (boot's own header, `boot.js:16`, says the movie path exists).

### W17-S1-02 — upstream's "internal error, game cannot be saved" branch is unreachable

Oracle (`core/Interface.cpp:3821–3845`):

```cpp
int size = gm->GetStoredFileSize(game.get());
if (size > 0) { … gm->PutGame(&str, game.get()) … }
else { Log(WARNING, "Core", "Internal error, game cannot be saved: {}", folder); return -1; }
```

Port (`core/Interface.js:1688–1710`):

```js
const storedSize = services.getStoredFileSize?.(game) ?? 1;
if (storedSize <= 0) {
  Log(LogLevel.ERROR, "Interface", "Internal error: no GAM data for {}", folder);
  return -1;
}
```

and the only caller (`boot.js:7212–7218`) passes
`{ gameNameResRef, hasEEEffects, scalePercent, hasFeature, log }` — no `getStoredFileSize`. The `?? 1`
therefore always wins and the guard is dead. (`GAMImporter::GetStoredFileSize`,
`GAMImporter.cpp:568–599`, has no JS counterpart either; the port moved the header/PCSize constants
into `GAMImporter.js:530–535` — that half belongs to S2 and is only noted here.) Secondary drift in
the same body: upstream logs at **WARNING** with owner `Core` and message
`Internal error, game cannot be saved: {}`; the port logs at **ERROR**, owner `Interface`, different
text — an unrecorded log drift, folded into this row.

### W17-S1-03 — `CachePath` is a hard-coded literal behind a false comment

```js
// core/Streams/FileCache.js:87–88
/** config.CachePath stand-in (Interface.cpp: CachePath defaults to "<home>/Cache"). */
export const CachePath = "Cache";
```

`Interface.cpp` has no such default; the field is `InterfaceConfig.h:48`:

```cpp
path_t CachePath = "./Cache2";
```

and the port's own `CoreSettings` carries it correctly (`InterfaceConfig.js:77`). Nothing wires
`config.CachePath` into `FileCache`, so a host or `gemrb.ini` that names a cache directory is
ignored, and `boot.js:2604,7191` hand `"Cache"` to the save pipeline as `config.CachePath`'s
stand-in. Today nothing breaks because `createOutput` (`Interface.js:507–514`) special-cases exactly
this value into the in-memory `CacheFileStream`, and the LoadGame purge filter
(`boot.js:7485`) uses the same constant — i.e. the port is internally consistent around a value
upstream does not have. It is a truthfulness row with a parity edge, not a save defect.

### W17-S1-04 — 83 named cites point at the wrong line, and the guard cannot see them

`node scripts/check-oracle-cites.mjs` reports **"21 137 cite(s) … no stale cites"**, and with
`--strict-names` only **9** whole-tree hits (none in this slice). A direct comparison against the
oracle shows why that is not the whole story: the tool asks whether a cited line _exists and is near
a definition_, not whether the cited range **is** the named function. Every example below was read
in the oracle:

| Port cite                                           | Port claims                                   | Oracle reality                                                                               | Shift                      |
| --------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------- |
| `core/Streams/FileStream.js:37`                     | `Close (FileStream.cpp:34–39)`                | `void FileStream::Close()` at **37**; 34 is `}` of `Clone`                                   | −3                         |
| `core/Streams/FileStream.js:115`                    | `Write (FileStream.cpp:130–146)`              | `strret_t FileStream::Write(…)` at **136**                                                   | −6                         |
| `core/Streams/FileStream.js:149`                    | `OpenFile (FileStream.cpp:178)`               | `FileStream* FileStream::OpenFile(…)` at **184**                                             | −6                         |
| `core/Logging/Logger.js:89`                         | `AddLogWriter (Logger.cpp:38)`                | `void Logger::AddLogWriter(WriterPtr)` at **46**                                             | −8                         |
| `core/Logging/Logger.js:125`                        | `ProcessMessages (Logger.cpp:48)`             | at **57**                                                                                    | −9                         |
| `plugins/MUSImporter/MUSImporter.js:219`            | `End (MUSImporter.cpp:159–172)`               | `void MUSImporter::End()` at **161–173**                                                     | −2                         |
| `plugins/MUSImporter/MUSImporter.js:262`            | `PlayNext (MUSImporter.cpp:204–235)`          | at **212**                                                                                   | −8                         |
| `plugins/DirectoryImporter/DirectoryImporter.js:56` | `HasResource (DirectoryImporter.cpp:36)`      | `bool DirectoryImporter::HasResource(…)` at **37**                                           | −1                         |
| `plugins/KEYImporter/KEYImporter.js:437`            | `GetResource (KEYImporter.cpp:242)`           | `KEYImporter::GetResource` at **246**                                                        | −4                         |
| `plugins/SDLAudio/ChannelManager.js:55`             | `IsMyChannel (ChannelManager.cpp:53)`         | `bool ChannelManager::IsMyChannel(…)` at **54**                                              | −1                         |
| `core/Interface.js:236`                             | `GetArmorFailure (Interface.cpp:2869–2876)`   | at **2870–2877**                                                                             | −1                         |
| `core/Interface.js:674`                             | `GetAudioDrv (Interface.cpp:1316–1319)`       | at **1319–1322**; 1316 is inside `GetAmbientManager`                                         | −3                         |
| `core/Interface.js:692`                             | `GetAmbientManager (Interface.cpp:1312–1315)` | at **1315–1318**; 1312 is `}` of `GetFogRenderer`                                            | −3                         |
| `core/Interface.js:701`                             | `GetAudioPlayback (Interface.cpp:1328–1331)`  | at **1329–1332**                                                                             | −1                         |
| `core/Interface.js:1769`                            | `GetString (Interface.cpp:1353–1372)`         | `String Interface::GetString(ieStrRef…)` at **1354–1373**                                    | −1                         |
| `core/Interface.js:1858`                            | `IsAvailable (Interface.cpp:2310)`            | `bool Interface::IsAvailable(SClass_ID)` at **1287**; 2310 is inside `InitializeVarsWithINI` | **−1 023, wrong function** |
| `core/Interface.js:2314`                            | `ClearScriptingRefs (View.cpp:37)`            | `void View::ClearScriptingRefs()` at **920**; 37 is the _call_ inside `~View`                | **−883, wrong function**   |
| `core/Interface.js:3048`                            | `LoadSprites (Interface.cpp:1192)`            | at **1193**                                                                                  | −1                         |

Sibling classes that are _not_ part of this row: bare `:NNNN` spans (DOC-9..DOC-22 family), the GUI
files (GUI-5), and intentional sub-line pointers into a function body (correct by construction).

Reproduce (read-only, no repo writes): walk `packages/engine/src/{core,plugins}`, for each
`/([A-Za-z_]\w*\.(?:cpp|h)):(\d+)/` occurrence take the identifier immediately before it on the line,
look up the oracle file by basename, and compare that identifier with the `Class::method` whose
definition line is the largest ≤ NNNN. My run: 1 545 name-adjacent cites checked → 171 suspects
tree-wide in `core/` + `plugins/`, **83 of them in this slice's 26 files** (per-file counts in the §3
row). The pattern (whole range shifted by the number of lines of the comment block above the
function) is consistent with cites counted against an earlier revision of each file, not with
random typos.

### W17-S1-05 — the TLK memo has no bound while its neighbours have one

```js
// boot.js:1127–1129
const strings = new Map();
const soundRefs = new Map();
const entryFlags = new Map(); // the TLK entry type bits (1 text, 2 sound, 4 tokens)
…
// boot.js:1193–1200
if (entry) entryFlags.set(strref, entry.flags);
…
strings.set(strref, text);
soundRefs.set(strref, soundRef);
…
// boot.js:1207 / 1271
const altStrings = new Map();
…
altStrings.set(strref, text);
```

Upstream has no cache at all: `TLKImporter::GetStringBlock`/`GetString` (`TLKImporter.cpp:381–447`)
seek and read on every call, so memory is O(1) in the number of distinct strrefs. In the port the key
is whatever dword a script or a 2DA supplies (`getString(strref)` is called from `Interface.getString`,
`getEntry`, `getSoundRef`), and nothing evicts. The same file's resource memos show the intended
instrument (`MEMO_LIMIT = 512`, `remember(map, key, value, limit = MEMO_LIMIT)` at `:1550–1560`,
`rememberBounded` at `:2007`), so this is an oversight rather than a policy. Fix shape: route these
four maps through `rememberBounded` with a TLK-sized cap.

## §5 Verified clean (wave 18 need not re-read)

**Wave-16 rows in this slice — spot-checked this wave (7 of 13):**

- **W16-S1-01** (FileCache budget counter) — **fixed and holding**: `CacheDirectory` now overrides
  `set`/`delete`/`clear` and maintains `cacheBytes` (`Streams/FileCache.js:46–70`), and both
  production delete sites go through it (`boot.js:7485`, `Interface.js:1640`). ✔
- **W16-S1-02** (`displaystringwait` double voice) — **fixed**: `grep -rn resolveSpeech
packages/engine/src` returns nothing; the speech limb has one home. ✔
- **W16-S1-03** (`setVFSConfig` dead) — **fixed**: `boot.js:2549–2560` calls it from a fresh
  `CoreSettings` before the plugin load, with the wave-16 note in place. ✔
- **W16-S1-04** (`StupidityDetector` never called) — **settled as a recorded deviation**:
  `boot.js:2562–2566` explains that the port's CachePath is the in-memory map, so there is no
  directory of alien files. Honest; not a finding. ✔
- **W16-S1-06** (Ctrl+Space console) — **fixed**: `boot.js:7793–7802` registers
  `events.registerHotKeyCallback(toggleConsole, 0x20, GEM_MOD.CTRL)`. ✔
- **W16-S1-08** (`WritePoint` missing) — **fixed**: `Streams/DataStream.js:194–199`. ✔
- **W16-S1-09** (`Orientation.js` cites) — **fixed and now exact**: `16–50`, `99–112`, `114–134`,
  `136–147`, `151–154` match `Orientation.h:16,50,99,112,114,134,136,147,151,154` (re-derived this
  wave, brace by brace). ✔
- **W16-S1-13** (ZLib web seek-back) — **confirmed closed as a recorded latent deviation**
  (`found-issues-archive.md:309`, r1766); `platform-web/src/compression.js` still has no
  `inflateSyncInfo` and `ZLibManager.js:52–58` still branches on it. Unchanged, correctly recorded.
- Not re-checked (owner's other slices or already obvious): W16-S1-05 (pathfinder scheduler),
  W16-S1-07 (`gemrb_path.txt`), W16-S1-11/12 (ledger wording rows).

**Read against the oracle, faithful (do not re-audit):**

- `core/Timer.js:43–64` ≡ `Timer.h:51–64` (`fireDate <= time`, `repeats != 0` → decrement-or-repeat,
  else `Invalidate`), and `SetInterval`'s `fireDate += i - interval`.
- `core/Debug.js:19–40` ≡ `Debug.h:14–28` — all 12 `DebugMode` values bit-identical.
- `core/VarFile.js:20–55` ≡ `Interface.cpp:1863–1882` — 44-byte record with the name at offset 8,
  32 bytes, dword at 40; `loadInitialValues` (`Interface.js:4129–4165`) also carries the
  `BeginsWith(buffer[0..6])` case-insensitive scope test and `MakeVariable`+`StringToGlobal`
  uppercasing.
- `core/Interface.js` `readEngineName` (`:399–417`) ≡ `Interface.cpp:235–243`
  (`find_first_of('"', 11)`, `substr(quote+1, len-quote-2)`), and the `"Infinity Engine - Enhanced
Edition"` fallback at `Interface.cpp:245–247`.
- `core/Interface.js` `initializeSearchPath` (`:2466–2540`) — source order incl. `Movies i18n`
  (`:453`), `Sounds i18n` (`:476`), `Data`/`Data/Data`, `CDn`, `chitin.key` (`:2516`),
  `mountUnhardcoded`, and `CustomFonts` **last** (`:2534–2535`) ≡ `Interface.cpp:255–425`.
- `core/Interface.js` `getString` (`:1781–1806`) ≡ `Interface.cpp:1354–1374` — `Strref On` unless
  `STRREFOFF`, `ALL_STRINGS_TAGGED` ⇒ `RESOLVE_TAGS`, `ALTREF` ⇒ `strings2` with the `INVALID` guard;
  `ieStrRef.ALTREF = 0x0100000` / `INVALID = 0xffffffff` (`ie_types.js:23,29`) match `ie_types.h:36,42`,
  and `STRING_FLAGS` (`StringMgr.js:27–35`) matches `StringMgr.h` bit-for-bit.
- `core/Interface.js` `getResourceDirectory` (`:349–400`) ≡ `Interface.cpp:2267–2305` — all four
  `DIRECTORY_*` arms, the PNG `OrPredicate`, the `SOUNDFOLDERS` gate, the `BS`/`BCS` pair, the
  unknown-type `error()`; the `localized` parameter is a marked port addition.
- `core/Streams/{FileCache,MemoryStream,SlicedStream}.js` — algorithm-identical including the
  `overwrite || !FileExists` arm, the case-insensitive `ResolveCase` probe, `Seek(END) = size - newpos`,
  the 16 384-byte `SliceStream` threshold and the "no partial reads" refusals.
- `plugins/MUSImporter/MUSImporter.js` — `init`/`openPlaylist`/`start`/`end`/`hardEnd`/
  `switchPlayList`/`playNext`/`playMusic` compared against `MUSImporter.cpp:30–263`, including the
  `PLnext = -1` ⇒ unsigned-wrap-to-0 quirk and the `mx9000`/`mx0000`/`SPC` filename law.
- `plugins/SDLAudio/ChannelManager.js` ≡ `ChannelManager.cpp:19–64` (`emplace` semantics, latch,
  finished callback).
- `plugins/TLKImporter/TLKImporter.js:241–253` `hasAltTLK()` ≡ `TLKImporter.cpp:426–431`
  (`return Language`), with a once-only rule-12 WARNING when no language is wired.
- `plugins/TLKImporter/TlkOverride.js` — `init` (20-byte header, signature, defective-`.tot`
  discard), `getLength`/`getString` segment walk (524-byte records, final-segment NUL), and
  `getNextStrRef` all match `TlkOverride.cpp:19–266`; the in-memory/compact-rewrite deviation is
  recorded against r1823 with its "why the law survives" argument.
- `core/Video/Video.js` seam contract — every host method is a `#host` lookup with a once-only
  WARNING; all of `blitSpriteNativeClipped`, `newVideoBuffer`, `destroyVideoBuffer`,
  `canDrawRawGeometry` resolve on the real driver (`SDL20Video.js:427,450,525,1095`), so no seam in
  this file is dead. `Video.h:145`'s `return false` default is reproduced.
- **ADR-23** — the driver is a literal port: no host branch, no `?.` on an SDL capability, no
  `typeof` guard on an SDL call (the only `typeof` uses are the `driverSeams` Proxy and the
  `coreCall` seam). `@grb/sdl` supplies **220 of the 221** `SDL.*` symbols the driver textually
  references.
- `core/MoviePlayer.js:149–172` `timerWait` — frameskip accounting matches `MoviePlayer.cpp:113–126`
  and the non-positive-`frameWait` spin (an upstream hazard) is refused with a rule-12 log.
- `boot.js` audio assembly (`:2641–2800`, `:3695–3800`) — every `services.*` the audio classes read
  (`loadSoundResource`, `currentAreaName`, `game`, `musicLoop`, `audioDriverName`,
  `openPlaylist`, `getSound`) is supplied at the construction site; `Playback`/`AmbientMgr`'s
  `services.spatialMonitor` falls back to the **canonical** `getAudioSpatialMonitor()` store (not a
  silent default) after `setAudioSpatialMonitor` (`:3741`).
- Instruments on this slice: `check-oracle-cites` 0 stale (see W17-S1-04 for what it cannot see),
  `check-bare-cites` **0 suspects in this slice**, `engine-purity` 0/0, `check-refusal-logs` 0
  unlogged, `check-catch-logs` 0 silent, `check-loop-bounds` 0 unannotated, `port-depth --check`
  0 drifted, `port-methods --audit` `core/Interface.cpp` 153/153.

## §6 Blind spots

1. **The GUIScript facade cannot be censused statically, and neither instrument does it.** `svc`
   (`boot.js:5937–6450`) starts from a spread (`...dialogGuiSvc()`) and keeps accumulating keys via
   later assignments, while `report-unsupplied-services.mjs` only knows literal keys and the
   consumers call with `?.`. My own attempt to enumerate `svc.X` vs the bag produced 190 "unsupplied"
   names (`Control_SetText`, `Button_SetState`, `GetString`, `GetVar`, …) that are mostly the other
   facade (`plugins/GUIScript/GUIScript.js`, S6) reached through a different object — i.e. an
   unresolvable answer, not a list of bugs. Whoever owns S6 should census it **at runtime** (boot a
   headless engine with a recording Proxy on `svc` and on the GUIScript module) rather than by grep;
   this is the same shape as the wave-16 `gs.getGame` failure and the open FA-25/FA-39 family.
2. **Bitstreams not read:** `BIKPlayer` (2 260) + `GetBitContext`/`dct`/`fft`/`mem`/`rational`/`rdft`
   (1 580); `MVEPlayer` (804) + its four decoders (1 868); `ACMReader`'s tables and synthesis;
   `OGGReader/vorbisfile`. Names complete, bodies unverified; needs real-media fixtures and a
   byte-exact decode vector (archive S1-08 claims differential tests exist — nobody re-read the
   loops since r1746).
3. **Read only mechanically:** all 8 `core/Strings/*` (855 lines — `CString`'s 35 members,
   `StringConversion`'s code-page maths, `Format`'s fmt shim; ENC-1 is open there); `System/VFS.js`
   beyond write/read/path (the `FileModificationTime`/`DirectoryIterator`/host-dispatch half, plus
   its 1 displaced cite); `Video/Pixels.js`/`RLE.js` per-pixel loops; `SDLAudio.js` (529) beyond
   `ChannelManager`; `Audio/{AmbientMgr,MusicLoop,SpatialMonitor}` bodies beyond the seams;
   `Logging/{Stdio,MainLogger}`; `plugins/{INIImporter,ACMReader,OGGReader,WAVReader,VLCPlayer,
SDL20Video}` bodies.
4. **`Interface.js` still has ~2 500 unread lines** (`Init*`/`Load*` beyond the ones listed,
   `QuerySlot*` beyond the tip, `GetToken*`, `SaveGameIterator` glue, `PlayMovie` beyond
   `moviePlayer.play`). The 45.5 % measured depth in the manifest matches what I read.
5. **`boot.js` outside the mandated areas** — the ~500-line facade body, the `fxServices`/
   `actorServices`/`projectileServices` literals in full, and the combat/opcode glue were swept for
   _names_ only. My bag-membership scan over those bags is **not trustworthy** (Actor.js reads 134
   `services.*` names, 90 of which appear absent — but they are reads of other service objects and
   of keys added by later `bag.x = …` assignments; the noise is too high to report).
6. **`InterfaceConfig`'s loader pipeline has no production caller** in the tree
   (`loadFromDictionary`/`loadFromCFG`/`loadFromArgs`/`sanityCheck` are reached only from tests and
   `index.js`), because the host supplies `config` directly. That is arguably the real shape of open
   DOC-7/DOC-8 (config defaults + LoadFromDictionary) — worth the coordinator deciding whether the
   missing caller is a finding or the intended host boundary before wave 18 re-reads it as one.
7. **not raised as a row:**
   - `SlicedStream.write()` throws a JS `Error` where upstream `error(...)` logs and falls through
     (`SlicedStream.cpp:54–57`); the port's header documents "upstream errors out", and no caller
     writes to a slice today, so it is a recorded shape rather than a live defect.
   - `FileStream::Create`'s three overloads fold to `create(path)`; every caller pre-joins with
     `pathJoinExt`, so the fold is safe, but the fold itself is not stated in the file header.
   - `port-manifest*.json` still has **no row for `GemRB.cpp`**, so `boot.js` (8 211 lines, the
     composition root) has no ledger home at all (wave 16's §6.12; still true).
