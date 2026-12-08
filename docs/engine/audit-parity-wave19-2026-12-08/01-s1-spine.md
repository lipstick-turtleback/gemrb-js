# S1 — spine, boot, IO/media plugins, platform + hosts (wave 19)

**Tree state.** `git rev-parse --short HEAD` = `56df0800` (r2202), branch `truthfulness-sweep`,
`git status --short` **empty** (clean). Oracle `_blobs_/gemrb-master/gemrb/` @
`cf82209b9b668ffb3ff888dc64080214044cc304`, read-only, cited relative to its `gemrb/` dir.
Verification only: no engine/test/docs/ledger file touched. My probes are under `grb-tmp/audit19/`
(`bagkeys.mjs`, `readcensus.mjs`, `fxorder.mjs`, `gamedata-bag2.mjs`, `gfflags.mjs`, `gameflags.mjs`,
`lowercite.mjs`, `acm-synth3.mjs`, `openrows.mjs` + their outputs) and were run with
`node --max-old-space-size=1024`.

**Scope owned (this audit):** `packages/engine/src/boot.js`, `core/{Core, Interface, InterfaceConfig,
GameData, DataFileMgr, Cache, LRUCache, Compressor, PluginMgr, PluginLoader, Factory, GlobalTimer,
Calendar, MoviePlayer}.js`, `core/{Logging,Strings,Streams,VFS (System/),Video,Audio}/**`,
`plugins/{DirectoryImporter, BIFImporter, KEYImporter, TLKImporter, INIImporter, IDSImporter,
2DAImporter, PROImporter, BIKPlayer, MVEPlayer, ACMReader, OGGReader, WAVReader, WAVWriter,
MUSImporter, SDLVideo, SDLAudio, PNGImporter, ZLibManager, VLCPlayer, NullSound}/**`, `apps/game/**`,
`apps/cli/**`, `packages/sdl/**`, `packages/platform-node/**`, `packages/platform-web/**`.

## §1 Verdict

The spine is still a faithful port at the _code_ level — but **wave 18's headline fix does not work**,
and that is this wave's first row. r2201 added `getGameControl`, `getListFrom2DA` and `getEffect` to
the `fxctx` fill-in list; the list lives at `boot.js:5149–5190`, and `buildFxOpcodes(fxctx)` — which
**snapshots** the context (`…ctx` into a new literal, `FXOpcodes/handlers.js:5837–5875`) — is called at
`boot.js:5134`, i.e. **15 lines earlier** (W19-S1-01). So `W18-S1-01` (opcode `0x133 Reveal:Tracks`
never calls `SetTracker`) is **still live**, `getEffect`'s three FX sites fall through to a fallback
that drops both the `level → Power` override and `effect->Pos = p` (`Interface.cpp:3728–3734`), and
`useAsLibrary` is shadowed by the builder's stub `false`. `W18-S1-02` (IWD2 `EntropyShield`) _is_
fixed, because the IWD/PST builders are registered after the loop (`boot.js:5232–5233`).

The second P2 is a data-loss path no wave had read: **`Interface::SaveConfig` creates and truncates
`gem-<INIConfig>.ini`, then writes nothing**, because the defaults list upstream opens for itself
(`Interface.cpp:2400–2420`) is a parameter **no caller supplies** — and it still returns `true`. Every
finished movie calls it (`Interface.js:4028–4029` ≡ `Interface.cpp:2246`).

Everything else is truthfulness debt (7 P3s): the cite gate accepts a named **range** whose text merely
_contains_ the name (`scripts/check-oracle-cites.mjs:303–305`), so eight range cites in this slice
start in the previous symbol; the CFG reader drops upstream's invalid-line WARNING and mislabels a
missing seam as a missing file; `InterfaceConfig`'s auto-detect returns 1 where upstream clamps to
2–8; `IESubtitles`' "upper_bound" scans a `Map` in insertion order; and ACM's synthesis generalises a
law whose only survivable domain is `subblocks == 1`.

Every instrument is green on this slice (`check-oracle-cites` 21 605 cites / 7 921 named / 0
off-definition, `check-bare-cites` 28 suspects against a 29 ceiling, `engine-purity` 0/0,
`check-catch-logs` 0 silent, `check-refusal-logs` 0 unlogged, `check-loop-bounds` 0 unannotated,
`check-config-defaults` 0 missing/0 mismatch, `port-methods --audit` 1 259/1 259) — **which is the
point: none of them can see either P2.** Residual risk: the MVE/BIK pixel decoders (~5 700 port
lines), ~2 500 unread `Interface.js` lines, and the ~600-line GUIScript façade.

## §2 Coverage

Census method: each engine module's `// Upstream:` line was resolved against the oracle, and
`Class::method(` definitions were compared with the module's methods (tree baseline
`port-methods --audit` = 1 259/1 259 at this HEAD; only `Tracy` lacks a port dir among the 48 oracle
plugin directories). Service bags were censused by brace-matching every literal **and** every
`bag.key =` / `Object.assign(bag, x)` assignment in `boot.js` (`grb-tmp/audit19/bagkeys.mjs`) and
diffing against the consumer's `bag.<name>` reads — **and, this wave, against the line at which the
consumer snapshots the bag**. Cites were checked four ways: the repo instrument, my lowercase-name
resolver (`lowercite.mjs`: 18 240 in-slice cites resolve to an oracle definition), targeted line
reads, and two numeric probes for the ACM synthesis.

### 2.1 core root

| Engine file (lines)                                                                                                                                   | Oracle                                   | Method census                 | Depth                                                                                                                                                                                                                                                                                                                                                                                            | Result                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `boot.js` (8 423)                                                                                                                                     | `GemRB.cpp`, `Interface.cpp`, `Core.cpp` | n/a (composition root)        | **deep on the assembly order**: every bag literal + assignment (`fxctx` 53 literal keys + 25 fill-in, `fxServices` 43, `actorServices` 131, `projectileServices` 60, `gameData.services` 28 + 15 post-writes), all four `registerOpcodes` call sites, `loadGemRBFeatures`, `game_flags`, `saveConfig` suppliers, movie seams                                                                     | **2 P2** (W19-S1-01 is a `boot.js` ordering defect), 1 P3 (the `report-unsupplied` prose row at `:6723`). Bags themselves clean |
| `core/Interface.js` (4 711)                                                                                                                           | `Interface.cpp` (4 292)                  | 166/185 (19 documented folds) | **deep on wave 18's §6.4 list**: `saveConfig` (`:1714–1765`), `playMovie` tail (`:3924–4056`), `IESubtitles` (`:4057–4100`), `loadGemRBFeatures` (`:2683–2714`), `loadGemRBINIScalars` (`:2720–2745`), `game_flags` (`:2571–2660`), `setFeature`/`clearFeature`/`hasFeature` (`:2862–2884`), `getEffect`/`applyEffect*`/`getListFrom2DA` (`:2781–2870`), `QuerySlot*`/`GetToken*` (`:1048–1098`) | **2 P2** (one route, W19-S1-02), 2 P3 (W19-S1-06, W19-S1-03). `Init*`/`Load*` remain (§6.2)                                     |
| `core/InterfaceConfig.js` (376)                                                                                                                       | `InterfaceConfig.cpp` (417) / `.h` (128) | 2/4 (folded loader)           | **deep on the loader half** (never read before): `loadFromDictionary` `:143–298`, `loadFromStream` `:301–312`, `loadFromCFG` `:315–322`, `loadFromArgs` `:324–359`, `sanityCheck` `:362–376`                                                                                                                                                                                                     | 2 P3 (W19-S1-04, -05)                                                                                                           |
| `core/{Core(329), DataFileMgr(8), Compressor(28), PluginMgr(123), PluginLoader(8), Factory(55), GlobalTimer(337), Calendar(67), MoviePlayer(504)}.js` | matching `.cpp`/`.h`                     | 0–7 each, all folds           | mechanical + cite spot reads (`MoviePlayer.js:268/280`)                                                                                                                                                                                                                                                                                                                                          | clean; one drifted cite folded into W19-S1-03                                                                                   |
| `core/Cache.js` (81) / `core/LRUCache.js` (125)                                                                                                       | `Cache.h` / `LRUCache.h` (185)           | 5/5 + 8/8                     | **deep, line by line** (evict-before-emplace, emplace-never-overwrites, `Touch`, `Remove`, the predicate bypass, `evictionNotice`)                                                                                                                                                                                                                                                               | bodies faithful; **4 drifted cites** → W19-S1-03                                                                                |
| `core/GameData.js` (1 842)                                                                                                                            | `GameData.cpp`                           | 55/57                         | targeted: the `services.` read set vs the boot literal (`gamedata-bag2.mjs`), `getScriptedAnimation`, `getVEFObject`, `getEffect`                                                                                                                                                                                                                                                                | clean (the one unsupplied name, `services.time`, falls back to the oracle's own constant — §5)                                  |

### 2.2 Streams / Strings / System / Logging

| Engine file(s)                                                                                                                                         | Oracle                                                 | Depth                                                                                                               | Result                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Streams/DataStream.js` (311)                                                                                                                          | `DataStream.cpp`                                       | **deep on `readLine`** (`:224–263`)                                                                                 | faithful incl. the `maxlen-1` underflow quirk, `\r` peek/seek-back, `\t`→space; one EOF edge in §6.4                                                                       |
| `Streams/FileStream.js` (154)                                                                                                                          | `FileStream.cpp`                                       | medium (`create`/`read`/`write`/`seek`)                                                                             | faithful; `create` → `openNew` truncates, which is what makes W19-S1-02 destructive                                                                                        |
| `Streams/{FileCache(270), MemoryStream(88), SlicedStream(103), PosixFile(194), ByteWriter(66), Encryption(83), File(8), MappedFileMemoryStream(8)}.js` | matching `.cpp`                                        | mechanical + the `CachePath` path                                                                                   | unchanged; `CachePath` = `./Cache2` still `InterfaceConfig.h:48`                                                                                                           |
| `Strings/{CString(253), StringView(87), String(145), StringMap(90), StringConversion(193), UTF8Comparison(86), Format(153), Iconv(8)}.js`              | `CString.h`, `StringView.h`, `String.h`, `StringMap.h` | **deep on cites**: all 26 `CString.h` + 9 `StringView.h` + 12 `String.h` + 6 `StringMap.h` cites read in the oracle | W18-S1-03's nine sites **fixed**; 2 new range drifts (`erase`, `FindFirstNotOf`) → W19-S1-03                                                                               |
| `System/VFS.js` (639)                                                                                                                                  | `VFS.cpp`/`.h`                                         | spot (path helpers, `DirectoryIterator` unchanged since wave 18)                                                    | clean                                                                                                                                                                      |
| `Logging/{Logger(138), Logging(214), Loggers/Stdio(68)}.js`                                                                                            | `Logger.h/.cpp`, `Logging.h`, `Stdio.cpp`              | **deep on cites**                                                                                                   | `Logger.js`'s 9 cites exact; `Stdio.js:60` drifted → W19-S1-03; `Logging.js:205` `error (Logging.h:38–43)` is one line early but 38 is part of the declaration → not a row |

### 2.3 Video / Audio (core side)

| Engine file(s)                                                                                                                                                             | Oracle                             | Depth                                                                    | Result                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------- |
| `Video/Video.js` (644), `Video/{Pixels(433), RLE(277), RgbaSurface(100)}.js`                                                                                               | `Video.cpp`, `Pixels.cpp`, `RLE.h` | mechanical (wave-17/18 deep)                                             | clean                                                   |
| `Audio/{Playback(263), AmbientMgr(369), MusicLoop(191), SpatialMonitor(119), Ambient(123), AudioBackend(156), AudioSettings(271), BufferCache(75), PlaybackConfig(45)}.js` | matching `.cpp`/`.h`               | medium (seam names against `boot.js` suppliers) + `BufferCache.js` cites | one drifted cite → W19-S1-03; every seam still supplied |

### 2.4 Plugins

| Engine file(s)                                                                                                                                          | Oracle                                                                      | Depth                                                                                                                                                                                                  | Result                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **`ACMReader/ACMReader.js`** (442) + `decoder.js`/`unpacker.js` (8 each)                                                                                | `ACMReader.cpp` (132), `decoder.cpp` (175), `unpacker.cpp` (429), 3 headers | **deep, table by table**, plus a two-sided numeric probe (`acm-synth3.mjs`)                                                                                                                            | fillers/tables **exact**; `synthesize` exact for `subblocks == 1`; 1 P3 (W19-S1-07) + 1 P3 cite (W19-S1-09) |
| **`BIKPlayer/`** (4 603)                                                                                                                                | 8 files (3 815)                                                             | **deep on the container + primitives**: `ReadHeader` (`:518–666`) vs `BIKPlayer.cpp:88–185`, the frame-table loop, `avLog2` (`:250–261`), `ff_log2_tab`, `bink_rlelens`, `init_lengths` (`:1470–1490`) | clean; the wave-18 `merge` cite suspicion settled (not drift — §5). Decode loops unread (§6.1)              |
| **`MVEPlayer/`** (2 725)                                                                                                                                | 5 files (2 252)                                                             | **deep on the container**: `InitializeVideo` (`:340–376`) vs `MVEPlayer.cpp:150–177`, `CopyFrame` (`:400–430`) vs `:179–193`, the `ProcessChunk`/`ProcessSegment` dispatch                             | clean, incl. `back_buf2 = backBufSize/2/2` and `((h-7)*w-8)>>>0`; the 4 decoders unread (§6.1)              |
| `OGGReader/OGGReader.js` (233) + `vorbisfile.js` (156)                                                                                                  | `OGGReader.cpp` (166) / `.h`                                                | medium                                                                                                                                                                                                 | the two bare cites at `:186` still land in `ReadSamplesIntoChannels` → **DOC-10 confirmed still open**      |
| `WAVReader/WAVReader.js` (234)                                                                                                                          | `WAVReader.cpp` (184)                                                       | medium (wave-18 deep, re-spot)                                                                                                                                                                         | clean                                                                                                       |
| `INIImporter/INIImporter.js` (222)                                                                                                                      | `INIImporter.cpp` + `DataFileMgr.h`                                         | medium                                                                                                                                                                                                 | clean                                                                                                       |
| `TLKImporter` (831), `KEYImporter` (442), `BIFImporter` (552), `2DAImporter` (371), `IDSImporter` (240), `PROImporter` (351), `DirectoryImporter` (198) | 12 files                                                                    | mechanical (census re-run) + a cite spot                                                                                                                                                               | clean (unchanged since wave 17/18)                                                                          |
| `SDLVideo/**` (2 494), `SDLAudio/**` (714)                                                                                                              | 8 + 5 files                                                                 | medium (surface census, `BlocksEvents` re-read)                                                                                                                                                        | ADR-23 holds; wave-18's `SDLVideo.js:188` cite **fixed**                                                    |
| `PNGImporter` (614), `ZLibManager` (107), `VLCPlayer` (530), `NullSound` (153), `MUSImporter` (342), `WAVWriter`                                        | matching `.cpp`                                                             | mechanical                                                                                                                                                                                             | clean by census                                                                                             |

### 2.5 Hosts

| Path                                                                              | Depth                                                      | Result                                                                                                             |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `apps/game/**` (6 993)                                                            | medium (movie seam `:1243`, wide-screen, filesystem seams) | the `getMoviePlayer` host half holds; the `saveConfig` suppliers (`boot.js:6173`, `:8019`) are the W19-S1-02 route |
| `packages/platform-web/src/video.js` (336)                                        | **deep**                                                   | wave-18's two cites (`:12`, `:108`) now exact — W18-S1-04 fixed                                                    |
| `packages/platform-web/src/*.js` (4 872), `packages/platform-node/src/*.js` (570) | targeted (fs/compression contracts)                        | `openSync`/`readSync`/`size`, `inflateSyncInfo` still supplied; no engine law in the host                          |
| `packages/sdl/**` (3 720), `apps/cli/**` (573)                                    | surface census                                             | unchanged                                                                                                          |

## §3 Findings

| #         | Sev    | Kind                             | Port (file:line)                                                                                                                                                                                                                                              | Oracle cite                                                                                                                                                                                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                | Conf.                                                                                                              |
| --------- | ------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| W19-S1-01 | **P2** | DEAD + SILENT-FAILURE            | `boot.js:5134` (`registry.registerOpcodes(buildFxOpcodes(fxctx))`) vs the fill-in loop at `boot.js:5149–5190`; snapshot at `plugins/FXOpcodes/handlers.js:5837–5875`; consumers `handlers.js:3348`, `:3682`, `:3820`, `:3873`, `:3892`, `:4090`, `:5712–5713` | `FXOpcodes.cpp:7918–7922` (`GetGameControl`→`SetTracker`), `Interface.cpp:3721–3736` (`GetEffect`'s Power/Pos override), `FXOpcodes.cpp:4983`-family dictionary write, `TileMap.cpp:228`/`Interface.cpp` `UseAsLibrary`  | **The wave-18 `fxctx` fix is inert for the plugin that needed it.** `buildFxOpcodes(fxctx)` **copies** the context (`const c = { …stubs, ...ctx }`) at `boot.js:5134`, and the loop that adds `getGameControl`/`getEffect`/`setDictionaryValue`/`useAsLibrary`/… to `fxctx` runs at `:5149`. So four names the FX handlers read never reach them: (a) `getGameControl` → **W18-S1-01 is still live** and opcode `0x133 Reveal:Tracks` still never calls `SetTracker`; (b) `getEffect` → the three sub-effect sites fall to `?? ctx.gameData?.getEffect(ref)`, which drops both the `level → effect->Power` override and `effect->Pos = p`; (c) `setDictionaryValue` (`:4090`) → the RESOURCE dictionary write is skipped; (d) `useAsLibrary` is shadowed by the builder's stub `false`, so `UseAsLibrary` mode is read as off at `:3682`/`:5712`/`:5713`. The IWD/PST builders (`boot.js:5232–5233`) _are_ registered after the loop, so W18-S1-02 is genuinely fixed | `grb-tmp/audit19/fxorder.mjs` — the 25 fill-in names ∩ FX `ctx.<name>` reads ∩ not-supplied-before-`:5134` = exactly `getGameControl`, `getEffect`, `setDictionaryValue`, `useAsLibrary`; `grep -n 'registerOpcodes(build' boot.js` → 5134 / 5232 / 5233; the wave-18 pin (`test/wave18-seam-census.test.js:98–101`) only asserts `supplied.has(name)` on the _set_, never on the snapshot or the order | high                                                                                                               |
| W19-S1-02 | **P2** | SILENT-FAILURE + MISSING-FEATURE | `core/Interface.js:1714–1765` (`saveConfig`), the empty write at `:1753–1755`, the truncating `create` at `:1728–1736`; callers `boot.js:6173`, `boot.js:8019`, `Interface.js:4028–4029`                                                                      | `core/Interface.cpp:2384–2425` (`SaveConfig`), `:2400–2401` (it opens `defaults` itself), `:2418` (writes), `:2246` (called after a movie)                                                                               | `saveConfig` takes the defaults list as a **parameter no caller in the tree supplies**, so it always logs "Unable to open GemRB defaults" and writes **0 bytes** — after `FileStream.create()` has already truncated the target. The created `gem-<INIConfig>.ini` (default `gem-baldur.ini`, `Interface.js:2668`) is zeroed in `GamePath` (or `SavePath` if that fails), the movie-seen variables (`Interface.cpp:2245`) never persist, and it still returns `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `grep -rn 'saveConfig('` → 3 sites, none passes `defaults`; `grep -n defaults Interface.js` → only the parameter (`:1717`) and the guard (`:1737`); `FileStream.create` (`Streams/FileStream.js:81–91`) → `openNew` (truncate)                                                                                                                                                                          | high                                                                                                               |
| W19-S1-03 | P3     | STALE                            | `core/LRUCache.js:48,92,108,116`; `core/Strings/CString.js:152`; `core/Strings/String.js:32`; `core/Logging/Loggers/Stdio.js:60`; `core/Audio/BufferCache.js:27`; `core/MoviePlayer.js:268`                                                                   | `core/LRUCache.h:71–100,140–157,159–167,169–185`; `core/Strings/CString.h:147–151`; `core/Strings/String.h:61–70`; `core/Logging/Loggers/Stdio.cpp:115–121`; `core/Audio/BufferCache.h:22`; `core/MoviePlayer.h:120–121` | **Nine named _range_ cites start in the previous symbol and still pass the gate**, because `check-oracle-cites` accepts a named cite when the identifier appears _anywhere_ in the cited range (`scripts/check-oracle-cites.mjs:303–305`). `SetAt (LRUCache.h:55–82)` vs 71–100; `evict (137–152)` vs 140–157; `moveToBack (154–162)` vs 159–167; `unlink (164–180)` vs 169–185; `erase (CString.h:142–148)` vs 147–151; `FindFirstNotOf (String.h:52–62)` vs 61–70; `createStreamLogWriter (Stdio.cpp:126–133)` vs 115–121; `evictionNotice (BufferCache.h:19)` vs 22; `MoviePlayerControls (MoviePlayer.h:104–122)` vs 120–121                                                                                                                                                                                                                                                                                                                                      | each cited line read in the oracle (§4.3 table); `node scripts/check-oracle-cites.mjs` → "0 off their definition"; `grb-tmp/audit19/lowercite.mjs` flags the same set                                                                                                                                                                                                                                   | high                                                                                                               |
| W19-S1-04 | P3     | SILENT-FAILURE                   | `core/InterfaceConfig.js:307–309` (`loadFromStream`), `:316–321` (`loadFromCFG`)                                                                                                                                                                              | `core/InterfaceConfig.cpp:58–62` (`Log(WARNING, "Config", "Invalid line {}: {}", lineno, line)`), `:406–414` (`FlushLogs()` before the throw)                                                                            | The CFG reader drops upstream's per-line WARNING — a line without `=` is skipped silently, and the line counter is gone too — and `loadFromCFG` drops `FlushLogs()`. Worse, when no `readFile` seam is supplied the `?.` read answers `undefined`, so a **missing seam is reported as "File not found: &lt;file&gt;"**: nothing supplies `readFile` in production, so the first time the loader is wired every `-c` argument will claim the file does not exist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | both files read end to end; oracle lines quoted in §4.4                                                                                                                                                                                                                                                                                                                                                 | high                                                                                                               |
| W19-S1-05 | P3     | PARITY                           | `core/InterfaceConfig.js:151` (`detectThreads` default `() => 1`), `:270–272` (silent clamp)                                                                                                                                                                  | `core/InterfaceConfig.cpp:28–36` (`DetectPathfinderThreadsCount` = `Clamp(hw-1, 2, 8)`), `:306–318` (MESSAGE on detect, WARNING on clamp)                                                                                | The auto-detect is the constant **1** where upstream clamps to **2…8** workers (its comment: "a single worker can fall behind in NPC-heavy scenes"), and the 65535 clamp is silent where upstream logs a WARNING. `loadFromDictionary` still has **no production caller** (open DOC-7/DOC-8), so the row is P3 by reachability, not by the size of the wrong number                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | oracle quoted in §4.5; `grep -rn loadFromDictionary/loadFromArgs` → tests only; the port's own test pins 65535 (`test/batch32-interfaceconfig.test.js:117`) but nothing pins the floor                                                                                                                                                                                                                  | high                                                                                                               |
| W19-S1-06 | P3     | PARITY                           | `core/Interface.js:4080–4094` (`IESubtitles.subtitleAtFrame`), `:4090` (`it ?? Math.max(...this.subs.keys())`)                                                                                                                                                | `core/Interface.cpp:2180–2187` (`subs.upper_bound(frameNum)` over a `std::map<size_t, ieStrRef>`)                                                                                                                        | The port's "upper_bound" is a linear scan over a JS `Map`, i.e. **insertion (2DA row) order**, not key order, so "next frame" is the first _inserted_ key above `frameNum`; `idx-1` then picks the wrong neighbour for an unsorted table. It also substitutes `Math.max(...keys)` for upstream's `it == end()` dereference (UB) without logging, which lands on the **second-to-last** row                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | code and oracle quoted in §4.6; the map is built in row order at `Interface.js:4064–4072`                                                                                                                                                                                                                                                                                                               | medium (identical while a `.mov` table is ascending; the implementation diverges from the law it cites either way) |
| W19-S1-07 | P3     | DEVIATION-UNDOCUMENTED + QUIRK   | `plugins/ACMReader/ACMReader.js:141–172` (`synthesize`), `:348–353` (`amplitude`)                                                                                                                                                                             | `plugins/ACMReader/decoder.cpp:21–44` (level-1 stride `block_size>>1`), `unpacker.cpp:110–126` (`buff_middle` fill), `:127–130`                                                                                          | Two undocumented generalisations: (a) the first synthesis pass is `bands>>1` wide × `2*subblocks` rows where upstream is `block_size>>1` wide × 2 rows — identical for `subblocks == 1` (the only domain upstream survives: at `subblocks > 1` its `blocks == 4` branch reads `4*sb_size = 2*block_size`, past the block), divergent above it; (b) `amplitude` refuses `value < -bound` / `value >= bound` where upstream indexes `buff_middle` outside its filled `[-(count-1), count-1]` (stale heap). Upstream is UB in both; the port is deterministic but says so nowhere, and its only fixture (`test/acm.test.js:16–38`, geometry `0x21` = subblocks 2) exercises **only** the divergent domain                                                                                                                                                                                                                                                                | `grb-tmp/audit19/acm-synth3.mjs`: `rows=1` → 25/25 identical for bands 2/4/16; `rows≥2` → 0/25, on a faithful transcription of `decode_data` incl. the short-packed level-1 state (`decoder.cpp:46`)                                                                                                                                                                                                    | high for the divergence; the _choice_ is defensible — the **silence** is the finding                               |
| W19-S1-08 | P3     | DEAD + TEST-GAP                  | `scripts/report-unsupplied-services.mjs:40–52` (scans raw text incl. comments; `defined` is tree-global)                                                                                                                                                      | n/a (instrument)                                                                                                                                                                                                         | The unsupplied-service baseline (17 names at this HEAD) contains **five prose rows** (`Game.js:2007`, `BIKPlayer.js:23/62/733/820`, `boot.js:6723`, `GameControl.js:733`, `Interface.js:2339` are comment text), and because "defined" means "appears as a key/assignment/getter **anywhere** in engine+hosts", the per-bag miss that wave 18 filed twice (W18-S1-01/-02) is invisible to it by construction — including the one this wave proves is still live                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ran at HEAD and triaged all 17 against the oracle (§5); no ledger row mentions this instrument                                                                                                                                                                                                                                                                                                          | high                                                                                                               |
| W19-S1-09 | P3     | STALE                            | `plugins/ACMReader/ACMReader.js:369` (`/** ACMReader.cpp:104 — the channel-split scratch size */`)                                                                                                                                                            | `plugins/ACMReader/ACMReader.cpp:97` (`static constexpr size_t CHANNEL_SPLIT_SAMPLE_SIZE = 2048;`)                                                                                                                       | The value is right, the cite is 7 lines late and points into `ReadSamplesIntoChannels` (`:99–120`). A bare `:104`, so no instrument sees it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `ACMReader.cpp:97` read                                                                                                                                                                                                                                                                                                                                                                                 | high                                                                                                               |

Counts: **0 P0 · 0 P1 · 2 P2 · 7 P3** — kinds: `SILENT-FAILURE` 3 (one with `DEAD`, one with
`MISSING-FEATURE`), `DEAD` 2 (the second with `TEST-GAP`), `STALE` 2, `PARITY` 2,
`DEVIATION-UNDOCUMENTED` 1 (with `QUIRK`).

## §4 Detail

### 4.1 W19-S1-01 — the `fxctx` fill-in runs after the FX builder already copied the context

Port, in order (`boot.js`):

```js
5134:	registry.registerOpcodes(buildFxOpcodes(fxctx));      // ← the snapshot
…
5149:	for (const key of [                                    // ← the fill-in, 15 lines too late
…
5182:		if (fxctx[key] === undefined) {
5183:			if (fxServices[key] === undefined) { Log(ERROR, …); continue; }
5185:			fxctx[key] = fxServices[key];
…
5232:	registry.registerOpcodes(buildIwdOpcodes(fxctx));      // ← these two are fine
5233:	registry.registerOpcodes(buildPstOpcodes(fxctx));
```

and the builder copies (`plugins/FXOpcodes/handlers.js:5836–5875`):

```js
export function buildFxOpcodes(ctx = {}) {
	const c = { hasFeature: () => false, …, useAsLibrary: false, game: null, time: null, gameData: null, ...ctx };
	const wrap = (fn) => (owner, target, fx) => fn(owner, target, fx, c);
```

`...ctx` is evaluated at call time, so every later `fxctx[key] = …` is invisible to `c`. The fill-in
loop's own header comment states the intent precisely — _"both builders copy fxctx at registration"_
(`boot.js:5141–5142`) — which is exactly why the order matters.

The four names the FX handlers read that the snapshot lacks (`grb-tmp/audit19/fxorder.mjs`):

| Name                 | FX read                                                                                                         | What the handler gets today                                                               | Oracle                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `getGameControl`     | `handlers.js:3348` `ctx.getGameControl?.()?.setTracker?.(target, fx.Parameter1)`                                | `undefined` → both `?.` short-circuit, `FX_RESULT.APPLIED` returned                       | `FXOpcodes.cpp:7918–7922` `GameControl* gc = core->GetGameControl(); if (gc) gc->SetTracker(target, fx->Parameter1);` |
| `getEffect`          | `:3820`, `:3873`, `:3892` `ctx.getEffect?.(fx.Resource, level, fx.Pos) ?? ctx.gameData?.getEffect(fx.Resource)` | the fallback answers with **no level and no position**                                    | `Interface.cpp:3721–3736`: `if (level != -1) { if (!level) level = 1; effect->Power = level; } effect->Pos = p;`      |
| `setDictionaryValue` | `:4090` `ctx.setDictionaryValue?.("RESOURCE", name)`                                                            | skipped silently                                                                          | the FXOpcodes dictionary write the seam names                                                                         |
| `useAsLibrary`       | `:3682`, `:5712`, `:5713` `ctx.useAsLibrary`                                                                    | the builder's **stub `false`**, which shadows the real value (so the miss looks supplied) | `TileMap.cpp:228` / `core->UseAsLibrary`                                                                              |

**Consequences.** (1) `W18-S1-01` — _reported fixed by r2201, still live_: `0x133 Reveal:Tracks` writes
its `tracks.2da` row but never highlights anybody, on every non-IWD2 install, with no log. (2) The
sub-effect reads at `:3820/3873/3892` produce effects with the EFF file's own `Power` and `Pos` instead
of the calling effect's — a wrong-but-plausible sub-effect, again silent. (3) The `RESOURCE` dictionary
variable is never set. (4) `UseAsLibrary` is read as off, so the two opcodes that branch on it take the
non-library path in library mode.

**Why every gate missed it.** `test/wave18-seam-census.test.js:63–101` builds the _set_ of names boot
"puts on `fxctx`" from three textual sources (the literal, the fill-in list, later writes) and asserts
`supplied.has("getGameControl")`. It never asks what the builder captured, and no test pins the order
of `boot.js`'s statements — the same blind shape wave 18 filed against `report-unsupplied-services`.
**Fix shape (not applied):** move the fill-in loop above `boot.js:5134` (one hunk), and pin it with a
test that calls `buildFxOpcodes` on a spied context and asserts the captured object carries the four
names — or, cheaper and stronger, that `Object.keys(fxctx).length` is identical before and after every
`registerOpcodes` call.

### 4.2 W19-S1-02 — `SaveConfig` truncates the INI and writes nothing

Oracle (`core/Interface.cpp:2400–2421`) — the defaults list is the function's **own** input:

```cpp
	PluginHolder<DataFileMgr> defaultsINI = MakePluginHolder<DataFileMgr>(IE_INI_CLASS_ID);
	DataStream* INIStream = gamedata->GetResourceStream("defaults", IE_INI_CLASS_ID);
	if (INIStream && defaultsINI->Open(std::unique_ptr<DataStream> { INIStream })) {
		std::string contents;
		for (auto& group : *defaultsINI) { … fs->Write(contents.c_str(), contents.size()); }
	} else {
		Log(ERROR, "Core", "Unable to open GemRB defaults. Cannot determine what values to write to {}.", ini_path);
	}
```

Port (`core/Interface.js:1714–1765`):

```js
export function saveConfig({ config, dictionary = getGuiDictionary(), defaults = null, fileStream = FileStream } = {}) {
	…
	let iniPath = pathJoin(config.GamePath, gemrbINI);
	const stream = new fileStream();
	if (!stream.create(iniPath)) { iniPath = pathJoin(config.SavePath, gemrbINI); if (!stream.create(iniPath)) { … return false; } }
	try {
		if (defaults?.tags) { … stream.write(bytes) … }
		else { Log(LogLevel.ERROR, "Interface", "Unable to open GemRB defaults for {}", iniPath); }
	} finally { stream.close(); }
	return true;
}
```

`defaults` has **no supplier**: the three call sites are `boot.js:6173`
(`saveConfig: guiHooks.windowServices?.saveConfig ?? (() => saveConfig({ config, dictionary }))`),
`boot.js:8019` and `Interface.js:4029`, and `apps/game` never overrides `windowServices.saveConfig`.

**Consequence.** `FileStream.create` → `openNew` (`Streams/FileStream.js:81–91`) truncates the file
_before_ the branch is chosen, so on every finished movie — `playMovie`'s `finish()` is the only
shipped caller (`Interface.js:4028–4029` ≡ `Interface.cpp:2244–2246`) — a **zero-byte**
`gem-baldur.ini` is written into `GamePath` (writable on the node host: a real install's file is
destroyed) or `SavePath`, nothing is persisted, and the function answers `true`. Two distinct losses:
(a) the movie-seen variables never reach disk, so upstream's "make the movie available in the movies
list immediately" does nothing across sessions; (b) a user INI carrying other keys is truncated to
nothing. Rule 12 is _technically_ satisfied — the else-branch logs — which is why nothing caught it:
the log fires on a configuration the code treats as normal, 20 lines after the damage.

**Fix shape (not applied):** resolve the list inside `saveConfig` from the game data as upstream does,
or supply `defaults` from `boot.js` and `return false` **before** `create`.

### 4.3 W19-S1-03 — range cites pass when the name merely appears inside the range

The gate (`scripts/check-oracle-cites.mjs:295–305`):

```js
const mentions = known.some((c) =>
  c.text.slice(Math.max(0, start - 3), end).some((l) => l.includes(ident)),
);
```

so a _range_ cite is clean as soon as the identifier occurs on **any** line of the range. Confirmed
sites (each read line by line):

| Port site                          | Claim                                         | Oracle reality                                             | Δ         |
| ---------------------------------- | --------------------------------------------- | ---------------------------------------------------------- | --------- |
| `core/LRUCache.js:48`              | `SetAt (LRUCache.h:55–82)`                    | `void SetAt(…)` at **71**, `}` at 100                      | −16 / −18 |
| `core/LRUCache.js:92`              | `evict (LRUCache.h:137–152)`                  | `void evict()` at **140–157**                              | −3 / −5   |
| `core/LRUCache.js:108`             | `moveToBack (LRUCache.h:154–162)`             | at **159–167**                                             | −5 / −5   |
| `core/LRUCache.js:116`             | `unlink (LRUCache.h:164–180)`                 | at **169–185**                                             | −5 / −5   |
| `core/Strings/CString.js:152`      | `erase (CString.h:142–148)`                   | `FixedSizeString& erase(…)` at **147–151**                 | −5 / −3   |
| `core/Strings/String.js:32`        | `FindFirstNotOf (String.h:52–62)`             | at **61–70** (52–59 is `FindNotOf`)                        | −9 / −8   |
| `core/Logging/Loggers/Stdio.js:60` | `createStreamLogWriter (Stdio.cpp:126–133)`   | at **115–121** (126 is inside `createStdioLogWriter`)      | +11 / +12 |
| `core/Audio/BufferCache.js:27`     | `evictionNotice (BufferCache.h:19)`           | `void evictionNotice() const { /* No need. */ }` at **22** | −3        |
| `core/MoviePlayer.js:268`          | `MoviePlayerControls (MoviePlayer.h:104–122)` | the class is **120–121**                                   | −16       |

Not a uniform shift (as in W18-S1-03), so this is per-site rot, not a renumbering artefact — and the
neighbouring cites are exact (`LRUCache.js`'s other six, `CString.js`'s other 24, `String.js`'s other
10), which is what makes the wrong ones cheap to miss. **Fix shape:** require a range cite to _start_
on the definition line — the tool already computes `definitionSpans`.

### 4.4 W19-S1-04 — the CFG reader's silent skip and the mislabelled missing seam

Oracle (`core/InterfaceConfig.cpp:58–62`):

```cpp
		auto parts = Explode<std::string, std::string>(line, '=', 1);
		if (parts.size() < 2) {
			Log(WARNING, "Config", "Invalid line {}: {}", lineno, line);
			continue;
		}
```

Port (`core/InterfaceConfig.js:303–310`):

```js
export function loadFromStream(text) {
	const settings = new StringMap();
	for (const line of text.split(/\r?\n/)) {
		const pos = line.search(/\S/);
		if (pos === -1 || line[pos] === "#") continue;
		const eq = line.indexOf("=");
		if (eq === -1) continue; // invalid line (< 2 parts)
```

No warning, and no line counter. Separately (`:316–321`): `const text = services.readFile?.(file); if
(text == null) throw new CoreInitializationException(\`File not found: ${file}\`)`— a **missing`readFile`seam** is indistinguishable from a missing file, and nothing supplies`readFile`in
production either. Upstream also calls`FlushLogs()` before throwing (`:409`), which the port drops.

### 4.5 W19-S1-05 — the pathfinder-worker auto-detect is the constant 1

Oracle (`core/InterfaceConfig.cpp:28–36`, `:306–318`):

```cpp
static int DetectPathfinderThreadsCount()
{
	const unsigned int hardwareThreads = std::thread::hardware_concurrency();
	const unsigned int workerThreads = hardwareThreads > 0 ? hardwareThreads - 1 : 0;
	return static_cast<int>(Clamp<unsigned int>(workerThreads, 2, 8));
}
…
	if (config.PathfinderThreadsCount < 0) { config.PathfinderThreadsCount = DetectPathfinderThreadsCount(); Log(MESSAGE, …); }
	if (config.PathfinderThreadsCount > maxPathfinderThreadsCount) { Log(WARNING, …); config.PathfinderThreadsCount = maxPathfinderThreadsCount; }
```

Port (`core/InterfaceConfig.js:151`, `:270–272`):

```js
	const detectThreads = services.detectPathfinderThreadsCount ?? (() => 1);
	…
	configInt("PathfinderThreadsCount", "PathfinderThreadsCount");
	if (config.PathfinderThreadsCount < 0) config.PathfinderThreadsCount = detectThreads();
	if (config.PathfinderThreadsCount > 65535) config.PathfinderThreadsCount = 65535;
```

Upstream's law has a **floor of 2** (`InterfaceConfig.cpp:24`: "a single worker can fall behind in
NPC-heavy scenes") and two log lines; the port has 1 and none, and the clamp is silent (rule 12). The
port's own test pins the ceiling (`test/batch32-interfaceconfig.test.js:117`) but not the floor, which
is why the divergence survived.

### 4.6 W19-S1-06 — `subtitleAtFrame` is not an `upper_bound`

Oracle (`core/Interface.cpp:2180–2187`):

```cpp
			if (frameNum >= NextSubtitleFrame()) {
				FrameMap::const_iterator it;
				it = subs.upper_bound(frameNum);
				nextSubFrame = it->first;
				if (it != subs.begin()) { --it; }
				cachedSub = core->GetString(it->second);
			}
```

Port (`core/Interface.js:4080–4094`):

```js
	subtitleAtFrame(frameNum) {
		if (frameNum >= this.nextSubtitleFrame()) {
			let it = null;
			for (const key of this.subs.keys()) { if (key > frameNum) { it = key; break; } }
			this.nextSubFrame = it ?? Math.max(...this.subs.keys());
			const keys = [...this.subs.keys()];
			const idx = keys.indexOf(this.nextSubFrame);
			const useKey = idx > 0 ? keys[idx - 1] : (keys[0] ?? -1);
			this.cachedSub = getString(this.subs.get(useKey) ?? -1) ?? "";
```

`this.subs` is a `Map` filled in row order (`:4064–4072`), and a `Map` iterates in **insertion** order;
`std::map` iterates in key order. While a `.mov` table is ascending the two agree; with one row out of
order the scan returns the first _inserted_ greater key instead of the smallest, and `idx-1` then shows
another frame's line. The `it == end()` case is UB upstream (dereferencing `end()`); the port
substitutes `Math.max(...keys)` silently, which lands on the **second-to-last** row. P3: no shipped
`.mov` table is known to be unsorted, and the port's comment already records upstream's own
"forward-only" FIXME.

### 4.7 W19-S1-07 — ACM synthesis is exact for `subblocks == 1` and a generalisation beyond it

`grb-tmp/audit19/acm-synth3.mjs` transcribes `CSubbandDecoder::decode_data`
(`plugins/ACMReader/decoder.cpp:21–137`, including the `short[2]`-per-column packing of the first level
at `:46`) and the port's `synthesize` (`ACMReader.js:141–172`), then compares 25 synthetic blocks per
geometry:

```
rows=1 bands=2: same=25 diff=0
rows=1 bands=4: same=25 diff=0
rows=1 bands=16: same=25 diff=0
rows=2 bands=2: same=0 diff=25     block [-11,0,11,-1]: C [-10,-20,-42,-65] port [-10,-21,1,24]
rows=2 bands=4: same=0 diff=25
```

For `subblocks == 1` the port is **bit-identical**, including the `+1` bias on the first level's first
column and the short truncation of the carried state. For `subblocks > 1` it diverges because it keeps
the oracle's _width_ while changing the _height_: upstream's level 1 is `block_size>>1` columns × 2
rows, the port's is `bands>>1` columns × `2*subblocks` rows — and upstream cannot run there at all
(the `blocks == 4` branch reads `buffer[i + 3*sb_size]` with `4*sb_size = 2*block_size`). A defensible
generalisation, but a behavioural choice with no comment and no test. Same in `amplitude`
(`:348–353`): upstream has no bounds check and indexes `buff_middle` outside its filled
`[-(count-1), count-1]` for `value == -bound`, which `linear_fill` reaches on a 1-in-`2^ind` sample;
the port throws `BinaryFormatError` where upstream plays garbage.

### 4.8 W19-S1-08 — the unsupplied-service instrument reads prose

`scripts/report-unsupplied-services.mjs:40–52` scans every raw line of every engine/host file:

```js
	for (const m of line.matchAll(/\bservices\??\.([A-Za-z_$][\w$]*)/g)) {
		if (!defined.has(m[1])) { … }
```

with `defined` collected from **the whole tree**, not from the bag the consumer is handed. At this HEAD
it prints 17 names; five exist only inside comments (`BIKPlayer.js:23/62/733/820` — the header's
"Audio" note and a JSDoc `@param`; `boot.js:6723`; `GameControl.js:733`; `Interface.js:2339`;
`Game.js:2007`). The other twelve are either supplied (my per-bag census) or documented optional seams
with an inline fallback. It also cannot express the defect W19-S1-01 describes, because that one is
about _when_ a name reaches a bag, not whether it exists somewhere.

### 4.9 W19-S1-09 — a constant's cite points past its line

`ACMReader.js:369`: `/** ACMReader.cpp:104 — the channel-split scratch size (frames per read). */`
`export const CHANNEL_SPLIT_SAMPLE_SIZE = 2048;` — the oracle declares it at
`plugins/ACMReader/ACMReader.cpp:97`; line 104 is inside `ReadSamplesIntoChannels` (99–120). Same
value, wrong line, no name slot → no gate.

## §5 Verified clean — wave 20 need not re-read this

**Wave-18 rows in this slice — three fixed, one NOT:**

- **W18-S1-01 (`fxctx` lacked `getGameControl`) — NOT FIXED. The fix is inert.** Reported as
  W19-S1-01 above: the name is on `fxctx` after `boot.js:5149`, but `buildFxOpcodes(fxctx)` copied the
  context at `:5134`, so `ctx.getGameControl` is still `undefined` in `handlers.js:3348`. The wave-18
  archive entry must be corrected.
- **W18-S1-02 (IWD2 `EntropyShield` had no projectile list) — confirmed fixed.** `getListFrom2DA` is in
  the fill-in list (`boot.js:5180`), and `buildIwdOpcodes(fxctx)` / `buildPstOpcodes(fxctx)` are
  registered at `:5232`/`:5233`, **after** the loop, so the IWD/PST snapshots do carry it. (Verified by
  the same ordering probe that found W19-S1-01.)
- **W18-S1-03 (14 lowercase-named cites off their definition) — confirmed fixed for exactly those 14,
  not for the class.** All nine `CString.js`/`StringView.js` sites and the five plugin sites now land on
  their definitions (`CString.h:51–54,246–249,251–254,256–259`; `StringView.h:69–72,74–77,79–82,`
  `114–117,119–126`; `INIImporter.cpp:71–76`; `WAVReader.cpp:55–77`; `ACMReader.cpp:64–76`;
  `OGGReader.cpp:95–120`; `ChannelManager.cpp:61–65`). The **class** is still live in the _range_ form
  (W19-S1-03) and in the rest of `CString.h`/`String.h`.
- **W18-S1-04 (the movie round's nameless cites) — confirmed fixed.** `platform-web/src/video.js:12` →
  `SDL20Video.cpp:1078–1103` (`SDL20VideoDriver::SetFullscreenMode`); `:108` → `MoviePlayer.cpp:68`
  (`isPlaying = true`); `Interface.js:3890`/`:4037` and `apps/game/main.js:1243` → `SDLVideo.cpp:135`
  (the gate `if (core->IsConsoleWindowOpen() || core->PlayingMovie()) return false;`); `SDLVideo.js:188`
  → `SDLVideo.cpp:130–141` (the function is 130–141); `Interface.js:4037`'s `Interface.cpp:1995` is
  `moviePlayer->Stop()`.
- **W18-S1-05 family (`CharAnimations` bag)** is S5's, untouched by this slice.

**Ledger rows re-checked:** **DOC-10 confirmed still open** — `OGGReader.js:186`'s two bare cites
(`:123`, `:130`) point into `ReadSamplesIntoChannels` (`OGGReader.cpp:124–135`), not into
`read_samples` (95–120); `check-bare-cites` still lists them. **CIT-1 open, unchanged**
(`port-depth --cite-outside`). **FA-90 / DOC-4 open** (manifest), untouched. **SF-4 (BIFImporter's
silent failures) still fixed** — `openArchive`/`readBIF` log on every path (re-spot-checked by census).

**Read against the oracle this wave and found faithful (do not re-audit):**

- **`GFFlags` and `game_flags` are 1:1.** `core/globals.js:25–117` carries all **91** oracle
  enumerators with the oracle's exact bit values (compared index-by-index against
  `includes/globals.h:38–128`; 0 mismatches; the only extra key is `COUNT = 91`, upstream's `count`).
  `Interface.js:2571–2660`'s `game_flags` string table is **91/91 identical, in order**, to
  `Interface.cpp:1402–1494`, so `loadGemRBFeatures`' `for (flag < game_flags.length)` is
  `EnumIterator<GFFlags>()` exactly; the oracle's `else ClearFeature(flag)` is equivalent because
  `setGameFeatures` replaces the whole set.
- **`gameData.services` is complete for its consumer.** 28 literal keys + 15 later writes against the
  15 `services.<name>` reads in `core/GameData.js`; the only unsupplied name is `time`
  (`GameData.js:1684`), whose consumer `VEFObject` falls back to `{ defaultTicksPerSec: 15 }`
  (`VEFObject.js:54`) and `Interface.h:101` is `const unsigned int defaultTicksPerSec = 15` — the
  fallback _is_ the oracle constant, so that seam is harmless dead code.
- **`fxctx`'s contents are complete; only the timing is wrong.** The literal (`boot.js:2990–3132`, 53
  keys after assignments) plus the 25-name fill-in covers **78 supplied names against 75 distinct
  `ctx.<name>` reads** across the three opcode plugins; the only two reads outside the set are a
  comment (`PSTOpcodes.js:443`) and `ctx.makeQueue ?? ctx.makeEffectQueue` (`IWDOpcodes.js:820/875`,
  `PSTOpcodes.js:463`), which has a builder default and a logged refusal when both are absent.
- **`ACMReader`'s tables and fillers are exact.** `Table1`/`Table2`/`Table3`'s radix-3/5/11 packing is
  reproduced by base-radix decomposition (`SPARSE`/`GROUPED`, `ACMReader.js:60–172`): all 13 oracle
  fillers (`unpacker.cpp:145–429`) were diffed including each branch's bit order (`k1_3bits`' double
  zero, `k2_4bits`' sign in `&4` / magnitude in `&8`, `k3_5bits`' `val>=2 → val+=3`, `t1_5bits`/
  `t2_7bits`/`t3_7bits`' widths 5/7/7 and `Table1[i]` = the base-4 packing of `i`'s base-3 digits).
  `END_BLOCK_MODES = {1,2,25,28,30,31}` is exactly the `return0` set, treated as end-of-stream with a
  comment (`ACMReader.cpp:66–68`), not as a corrupt block.
- **`BIKPlayer`'s container is line-faithful.** `ReadHeader` (`:518–666`) ≡ `BIKPlayer.cpp:88–185`:
  `filesize += 8`, the `framecount > 1000000` and `maxframesize > filesize` refusals, the double
  `Seek(4)` for `fps`/`tracks`, the `4*tracks` skips around `samplerate`/`audioflag`, the frame-table
  loop's order-of-instructions law (`frame.pos`, `keyframe`, then `pos = next & ~1`, `size = pos -
frame.pos`, the `maxframesize` clamp) and the trailing `Seek(4)`. `avLog2` (`:250–261`) ≡
  `BIKPlayer.cpp:454–468`; `ff_log2_tab` (`:242–243`) ≡ `:443–452`; `init_lengths` (`:1470–1490`) ≡
  `:831–854` with the same four formulas. Wave 18's suspicion about `merge (GetBitContext.cpp:85–147)`
  is **not** drift: `read_tree`'s doc block starts at 85, the function at 90, `merge` at 127–147 — the
  span is the pair the comment names.
- **`MVEPlayer`'s container is line-faithful.** `InitializeVideo` (`:340–376`) ≡ `MVEPlayer.cpp:150–177`
  including `format = version > 1 ? LE16(buf+6) : 0`, `width/height << 3`,
  `backBufSize = 2*w*h*(format?2:1)`, the `MAX_BACKBUFSIZE` refusal, the zeroed back buffer,
  `back_buf2 = backBufSize/2/2` (the `guint16*` element conversion) and
  `max_block_offset = ((h-7)*w-8) >>> 0`; `CopyFrame`'s `unsigned(s.w - w) >> 1` cast is kept
  (`:406–409`). `MAX_BACKBUFSIZE` 12 300 000 / `MAX_SEGMENTSIZE` 65 000 match `:24`/`:27`.
- **`DataStream.readLine` (`:224–263`) ≡ `DataStream.cpp:110–146`**: `Pos >= size → Error`, the
  `maxlen-1` underflow (documented in the port), `\r` peek → `\n` consumes both / otherwise `Seek(-1)`
  - `i--`, lone `\n`, `\t → ' '`.
- **`LRUCache`'s bodies ≡ `LRUCache.h:20–185`**: evict-before-emplace, `emplace` never overwriting,
  `Lookup` → null, `Touch`→`moveToBack`, `Remove`→`unlink`+erase, and `evict`'s "last item is always
  evictable" predicate bypass with `evictionNotice()` before the erase. Only the cites are wrong
  (W19-S1-03). `RCCache` (`Cache.js`) keeps `Cache.h`'s refcount law, including the upstream
  `RefCount()` typo note; neither cache is port-capped because upstream's is not either — eviction is
  refcount-driven and `Cache.h` has no size (rule 21 does not bite).
- **`playMovie` (`:3924–4056`) ≡ `Interface.cpp:2100–2250`**, branch by branch: the `*` refusal, the
  `mvesnd` override + `sound_override` column, `music->HardEnd` / `ambientManager->Deactivate` /
  `strrefHandle->Stop` else `audioPlayback->StopSpeech`, `makeMoviePlayer` + the injected
  `getMicroseconds`, the three subtitle dictionary keys, the `Frame`-column test with the BGEE cream
  default, `SetCutSceneMode(true)` and the restore-if-not-already, the borderless modal with the cursor
  round trip, `vars.Set(ref, 1)` then `SaveConfig()`. The only defect on this path is the SaveConfig it
  calls (W19-S1-02).
- **`boot.js`'s two movie seams** (`:7861–7862` `getMoviePlayer`/`isPlayingMovie`, `:7940` the façade's
  `getMoviePlayer`) and the host's (`apps/game/main.js:1247`) are unchanged and still resolve.
- **`Graphic`/`Audio`/`VFS`/`Logging` seam names** are all still supplied by the bags that carry them
  (`loadSoundResource`, `currentAreaName`, `game`, `spatialMonitor`, `musicLoop`,
  `getMoviePlayer`, `pathAppend` family, the seven `Logger.js` laws).
- **Instruments, re-baselined at `56df0800`** (never inherited): `check-oracle-cites` 21 605 cites /
  7 921 named / 0 off-definition (171 accepted sub-line pointers); `check-bare-cites` 6 815 bare spans,
  28 suspects (ceiling 29) — 2 in this slice, both DOC-10; `engine-purity` 0 error / 0 host-vocabulary;
  `port-depth --check` 0 drifted; `check-config-defaults` 54 oracle fields / 66 port / 0 missing /
  0 mismatch / 12 port-only; `check-catch-logs` 148 bodies / 0 silent / 4 marked; `check-refusal-logs`
  37 sites / 0 unlogged; `check-loop-bounds` 20 loops / 0 unannotated; `check-spec-cites` 2 650 cites /
  0 unresolvable; `check-found-issues` 170 live rows / 7 open / 0 problems; `port-methods --audit`
  1 259/1 259. Tree: only `Tracy` has no port dir among the 48 oracle plugin directories.
- **The 17 `report-unsupplied-services` rows, all triaged** (the coordinator's list): prose, not reads —
  `createAudioStream` (`BIKPlayer.js:23`), `movieBuffer` (`:62`, `:733`; `:820` is JSDoc),
  `ignoreEvents` (`boot.js:6723`, `GameControl.js:733`), `audioDrv` (`Game.js:2007`). Documented
  optional seams with inline defaults, no finding — `createAudioStream`/`movieBuffer`
  (`BIKPlayer.js:828`, `:903`; the plugin header records the deviation and both log once),
  `detectPathfinderThreadsCount`/`pathListSeparator`/`readFile`/`loadDefaultCFG`
  (`InterfaceConfig.js:151/152/317/355` — the last two folded into W19-S1-04/-05), `gameDataMgr`/
  `globalTimer` (`GameScript.js:205/208`), `createActor` (`Actor.js:5827`), `applyNPCBump`/`smallMap`/
  `honourCoverAnims`/`walkToFromNewPath` (`Map.js:939/329/2576/1008`), `getSelectedPC` (`Store.js:178`)
  — all `services.x ?? fallback` **with the fallback in the same expression**, i.e. dead aliases by
  construction (S2/S3/S6's files; referred, not filed). `savePath`
  (`SaveGameIterator.js:195/302`) is S2's and is **not** filed here.

## §6 Blind spots

1. **The MVE and BIK _pixel_ decoders are still unverified** (wave 18's ranked item 7, unchanged):
   `MVEPlayer/mvevideodec16.js` (815) / `mvevideodec8.js` (764) / `mveaudiodec.js` (119) /
   `gstmvedemux.js` (171), and `BIKPlayer/BIKPlayer.js`'s decode half (`:900–2200`: `read_packet`,
   `decode_frame`, `get_vlc2`, the bundle readers, the IDCT and `dct.js` 130 / `dsputil.js` 172 /
   `fft.js` 500 / `rdft.js` 156 / `rational.js` 153 / `mem.js` 132). I verified the containers and
   every shared primitive they call (`av_log2`, `init_lengths`, the bit context) but not one decode
   loop. What is needed: one known-good `.bik`/`.mve` frame digest, the way `test/acm.test.js:41–60`
   does it for ACM — and that ACM vector is still `skip`-gated on `GRB_TEST_DATA=1`, so on CI it
   proves nothing.
2. **`core/Interface.js` still has ~2 500 unread lines**: `initVideo` (`:837–865`), `initAudio`'s six
   sub-inits (`:886–971`), `initializeVarsWithINI` (`:1853–1948`), `initializeSearchPath`'s
   `mountUnhardcoded` half (`:2552–2682`), `loadSprites` past the driver call (`:3068–3121`),
   `loadFonts` (`:3151–3208`), `summonCreature` (`:3209–3329`), `readItem`/`readItemServices`
   (`:3330–3402`), the whole drag-item cluster (`:3435–3623`), `handleFlags` (`:3676–3747`),
   `handleGUIBehaviour` (`:3748–3796`), `loadInitialValues` (`:4162–4207`), `stupidityDetector`
   (`:4311–4351`), `handleEvents` (`:4372–4463`), `mainLoopFrame` (`:4512–4566`), `writeCharacter`
   (`:4567–4635`). `QuerySlot*`/`GetToken*` (`:1048–1098`) _were_ read this wave and are clean.
3. **The ~600-line GUIScript façade remains statically uncensusable** (`boot.js:6061–7140`): it starts
   from spreads (`...dialogGuiSvc()`, `...scriptCoreSeams`) and keeps accumulating keys while every
   consumer calls with `?.`. My spot check of this wave's keys passed; the settling method is still a
   recording `Proxy` over `svc` on a headless boot. **The `fxctx` ordering defect (W19-S1-01) is the
   cheap, general lesson: a bag census must also record _when_ each key lands relative to every
   snapshot.** The remaining plain literals worth that treatment are `actorServices` (131 keys),
   `projectileServices` (60) and the `mapServices` literal (`boot.js:5007–5099`) — I built the key
   extractor (`bagkeys.mjs`) but did not run the read side for those three.
4. **`readLine`'s EOF edge** (`DataStream.js:243–252`): when the char after `\r` cannot be read,
   upstream seeks back one and decrements `i`; the port `break`s without the seek. Only reachable for a
   file whose last line ends in a bare `\r`; no row, but untested.
5. **`InterfaceConfig`'s loader still has no production caller** (`DOC-7`/`DOC-8` open). W19-S1-04/-05
   are P3 _because of that_; if a future round wires it, both become live defects (silent line drops, a
   single pathfinder worker, `-c` reporting "File not found" for a missing seam).
6. **Not raised as rows (evidence insufficient or deliberate):**
   - `Interface.saveConfig` writes `dictionary.get(key)` where upstream writes `*vars.Get(key)` (an
     `ieDword`): a string-valued GUI variable would be written verbatim. Moot until W19-S1-02 is fixed,
     then worth one line.
   - `IESubtitles`' `Math.max(...this.subs.keys())` spreads every key into one call; a `.mov` table
     large enough to exhaust the argument limit would throw inside a subtitle lookup. No such table is
     known.
   - `apps/game/dist/**` carries compiled copies of every cite above; it is regenerated build output,
     excluded from the instruments, and was not audited.
   - `BIFImporter` / `KEYImporter` / `TLKImporter` bodies were re-censused only; they are unchanged
     since wave 17 and open `SF-4` covers their failure paths.
