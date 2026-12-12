# S2 — engine spine and platform seam (wave 14)

Audit: parity wave 14 (2026-12-05) · branch `truthfulness-sweep` · tree `12a4416d` (r1747) ·
oracle `_blobs_/gemrb-master/gemrb/` (pin `cf82209b9b668ffb3ff888dc64080214044cc304`) ·
method `grb-tmp/audit/wave14/BRIEF.md` (inventory → cite check → deep read → sentence rules → report).

Scope owner: **S2**. Finding ids are `S2-nn`. Severity: **P0** boot/unplayable · **P1** wrong
gameplay result on the BG2:EE path · **P2** rare path or doc/cite drift · **P3** future-game gap,
cosmetic, housekeeping. Depth legend: **deep** = read line-by-line against the C++;
**sweep** = whole file read, spot branches compared; **mechanical** = export/name census + cite
grep only. Anything I did not read is named in "Could not verify", never called clean.

## 0. Scope

| group                                | paths (`packages/engine/src/` unless noted)                                                                                                                                                                                                                                                                                                                                                                      | lines   | oracle                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------- |
| interface + boot                     | `core/Interface.js` (4614), `core/boot.js` (7381), `core/index.js` (1491), `includes/{Platform,CocoaWrapper,win32def}.js`                                                                                                                                                                                                                                                                                        | 13 560  | `core/Interface.cpp`, `GemRB.cpp`, `includes/*.h`                     |
| core spine                           | `Core.js`, `globals.js`, `errors.js`, `ie_types.js`, `versions.js`, `Timer.js`, `GlobalTimer.js`, `Plugin*.js`, `Resource*.js`, `Cache.js`, `LRUCache.js`, `ServiceCache.js`, `Compressor.js`, `DataFileMgr.js`, `SrcMgr.js`, `TypeID.js`, `VarFile.js`, `SymbolMgr.js`, `Callback.js`, `CircularBuffer.js`, `Enum*.js`, `Factory*.js`, `Holder.js`, `MurmurHash.js`, `RNG.js`, `Table.js`, `ArchiveImporter.js` | ~4 300  | same-named `.cpp`/`.h`                                                |
| streams / strings / system / logging | `core/{Streams,Strings,System,Logging,Resources}/**`                                                                                                                                                                                                                                                                                                                                                             | 4 590   | `core/Streams/*`, `core/Strings/*`, `core/System/*`, `core/Logging/*` |
| video seam                           | `core/Video/{Video,Pixels,RLE,AreaView,RgbaSurface}.js`                                                                                                                                                                                                                                                                                                                                                          | 1 962   | `core/Video/Video.cpp/.h`, `plugins/SDLVideo/*`                       |
| audio + media                        | `core/Audio/**` (1606), `SoundMgr.js`, `MusicMgr.js`, `MapReverb.js`, `MoviePlayer.js`                                                                                                                                                                                                                                                                                                                           | 2 400   | `core/Audio/*`, `SoundMgr/MusicMgr/MapReverb/MoviePlayer.cpp`         |
| plugins                              | `DirectoryImporter`, `KEYImporter`, `BIFImporter`, `ZLibManager`, `INIImporter`, `TLKImporter`, `ACMReader`, `WAVReader`, `OGGReader`, `MUSImporter`, `SDLAudio`, `OpenALAudio`, `NullSound`, `NullSource`, `SDLVideo`, `BIKPlayer`, `MVEPlayer`, `VLCPlayer`                                                                                                                                                    | ~14 000 | the same-named `plugins/*`                                            |
| hosts                                | `packages/platform-node/**`, `packages/platform-web/**`, `packages/sdl/**`                                                                                                                                                                                                                                                                                                                                       | —       | SDL2 + `docs/engine/mechanics/runtime/sdl-compatibility.md`           |

## 1. Verdict

**The spine holds and every wave-13 S1 fix is present and matches its oracle limb; the residual
defects are in the fixes' own peripheries, not in their laws.** Re-checking the closed loop
(`Interface::Main` → `GSUpdate` → `GlobalTimer::Update` → `Game::UpdateScripts`,
`Interface.cpp:1029–1083,1892–1913,2466–2474` + `GlobalTimer.cpp:119–184`) found the port
faithful branch-for-branch, including the earlier-frame timer sample the r1738–r1746 batch
landed (`mainLoopFrame` now sweeps with `time` from the previous iteration, `Interface.cpp:1024`
vs `:1052`). 12 findings: **0 × P0, 0 × P1, 2 × P2, 10 × P3**. The two P2s are both in code the
wave-13 fixes _created_: the `GemRB.log` sink (S1-17) buffers the whole session in one string and
rewrites the file on every log message (`S2-01`), and the new movie base class left
`MoviePlayerControls` — the only way to skip a movie or toggle subtitles — never installed
(`S2-02`). The rule-21 audit of the memo layer confirms the S1-19 bound is real but found two
memo maps the batch missed (`S2-03`), and the update-order re-check found two sample/return
shortcuts the same batch missed (`S2-04`, `S2-05`). No P1: nothing in this slice changes a
BG2:EE gameplay result.

## 2. Findings

### Findings at a glance

| id    | sev | kind                     | port location                                                                  | oracle                                            | one-line finding                                                                                       |
| ----- | --- | ------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| S2-01 | P2  | `LOOP-OOM`               | `boot.js:1963–1972`, `Logging/Logger.js:125–132`                               | `Logging.cpp:98–118`, `Logger.cpp:48–60`          | the `GemRB.log` sink keeps the whole session in one string and rewrites the file on every message      |
| S2-02 | P2  | `MISSING-FEATURE`        | `MoviePlayer.js:176–219`                                                       | `MoviePlayer.cpp:41–94,128–141`                   | `MoviePlayerControls` is never installed: no key skips a movie, `s` never toggles subtitles            |
| S2-03 | P3  | `LOOP-OOM`               | `boot.js:1592,5047`                                                            | rule 21 (port-invented cache)                     | `wrapped` and `guiFamilyProbeCache` grow unbounded; `wrapped` defeats the new 256-table cap            |
| S2-04 | P3  | `BUG`                    | `Interface.js:2085–2089`                                                       | `Interface.cpp:2466–2474`                         | a missing timer seam makes `GSUpdate` report "clock advanced" and run script updates on a frozen clock |
| S2-05 | P3  | `BUG`                    | `boot.js:6093–6106,6115–6129`                                                  | `Interface.cpp:1052,1060`                         | `lastGameUpdate` is a fresh sample, not Main's own `time`; the in-frame write is dead                  |
| S2-06 | P3  | `MISSING-FEATURE`        | `InterfaceConfig.js:57,185` (no mount)                                         | `Interface.cpp:425`                               | `CustomFontPath` is parsed but the `CustomFonts` source is never added                                 |
| S2-07 | P3  | `MISSING-FEATURE`        | `Interface.js:912,932,947`                                                     | `Interface.cpp:1095–1148`                         | three of the five `initAudio*` laws split out by r1736 have no caller                                  |
| S2-08 | P3  | `STALE`                  | `NullSound.js:5`, `port-manifest.done.json:4707–4726`, `port-files.md:519–520` | `NullSound.cpp/.h`                                | a real 1:1 port still labelled `replaced`                                                              |
| S2-09 | P3  | `DEVIATION-UNDOCUMENTED` | `WAVReader.js:172–198`                                                         | `WAVReader.cpp:81–110`, `OpenALAudio.cpp:617–625` | the 8-bit split path converts instead of copying raw bytes; undocumented                               |
| S2-10 | P3  | `BUG`                    | `MoviePlayer.js:198`                                                           | `MoviePlayer.cpp:91`, `Video.cpp:121–140`         | `swapBuffers()` loses upstream's `0` (refresh cap → 30) and an absent seam counts as success           |
| S2-11 | P3  | `STALE`                  | `SlicedStream.js:88–97`, `decisions.md`                                        | `SlicedStream.cpp:82–99`                          | the fix's comment says the short-read tail "stays zeroed"; upstream is uninitialized                   |
| S2-12 | P3  | `BUG`                    | `Audio/Playback.js:250–254`                                                    | `Audio/Playback.cpp:211–220`                      | `housekeeping` copies the live-source set on every play instead of erasing in place                    |

### S2-01 — the `GemRB.log` sink is an unbounded string rewritten whole on every message

- **Severity/kind:** P2 · `LOOP-OOM`
- **Port:** `boot.js:1963–1972` (`gemrbLogWriter`, `openLogFileSink`), `core/Logging/Logger.js:125–132`
  (`processMessages` flushes after every message), `core/Logging/Logging.js:150–171` (`addGemRBLog`).
- **Oracle:** `core/Logging/Logging.cpp:98–118` (the `tmp/file logger` initializer) + `Logger.cpp:48–60`
  (`ProcessMessages` → `Flush`, i.e. `fflush` of a _bounded_ stdio buffer).
- **Finding:** the sink accumulates `text += chunk` for the whole session and `flush` re-encodes and
  re-writes that entire string with `writeFileSync`, which truncates and rewrites the file. Because
  `Logger::ProcessMessages` flushes after every message, every single log line costs a full-file
  rewrite — O(n²) synchronous I/O over a boot, and the session's whole log is retained in one
  unbounded JS string. Upstream's `FILE*` streams a `BUFSIZ` window and never keeps the file.
- **Evidence:** `boot.js:1969` `text += chunk;` (never reset, no cap) and `boot.js:1971`
  `sink.flush = () => writeFileSync(path, new TextEncoder().encode(text));`;
  `Logger.js:127–132` flushes every writer at the end of `processMessages()`; the boot log route is
  `Log()` → `Logging.log` (`msg.level >= LL`, `LL` defaults to `FATAL(0)` so **every** level passes,
  `Logging.cpp:22`) → the writer. `packages/platform-node/src/filesystem.js:308–319` confirms
  `fs.writeFileSync` (truncate, not append). `openLogFileSink` is not exported, so
  `r1740-gemrblog.test.js` (which drives fake sinks) cannot see this.
- **Fix:** keep the byte offset written so far and write only the new suffix (`fs.appendFileSync`
  semantics on the adapter), or flush in bounded chunks; pin it with a test that logs N lines and
  asserts the file is opened/written O(N) bytes total.
- **Confidence:** high.

### S2-02 — `MoviePlayerControls` is never installed: a movie cannot be skipped or subtitled

- **Severity/kind:** P2 · `MISSING-FEATURE`
- **Port:** `core/MoviePlayer.js:176–205` (`play`), `:208–219` (`MoviePlayerControls`, dead).
- **Oracle:** `core/MoviePlayer.cpp:41–94` (`Play` adds `mpc` as a window subview, `win->Focus()`,
  removes it after the loop) and `:128–141` (`OnKeyPress`: `'s'` toggles subtitles, any other key
  stops) plus `MoviePlayer.h:104–122` (`OnMouseDown` stops).
- **Finding:** `play(_win)` ignores its window and creates no `MoviePlayerControls`, and nothing
  anywhere instantiates the class (`grep -rn "new MoviePlayerControls" packages/engine/src` → 0).
  So the only input a movie accepts is none: 's' never toggles subtitles, no other key and no mouse
  click ever calls `Stop()`, and a playing movie can only end by itself.
- **Evidence:** port `play` loop `core/MoviePlayer.js:178–199` handles only decode + subtitle
  buffer + swap; `MoviePlayerControls` is referenced by the tests only
  (`batch47-movieplayer.test.js:56`, `vlc-player.test.js:391`) and never by engine code — no
  `new MoviePlayerControls` exists outside `test/`.
- **Fix:** construct `new MoviePlayerControls(this)` in `play`, attach it to `win` as a subview (the
  port's `View`/`window.addSubviewInFrontOfView` seam), remove it in the `finally`, and pin a test
  that a `session`-style key press during `play` reaches `enableSubtitles`/`stop`.
- **Confidence:** high.

### S2-03 — two more memo maps in `boot.js` are unbounded (siblings of S1-19)

- **Severity/kind:** P3 · `LOOP-OOM`
- **Port:** `boot.js:5047,5054` (`guiFamilyProbeCache`), `boot.js:1592,1643` (`wrapped`).
- **Oracle:** n/a — port-invented cache layer (rule 21, `AGENTS.md`).
- **Finding:** the r1739 batch routed every _resource_ memo through `remember()` (cap 512/256,
  `boot.js:1134–1141`) but two per-boot memo maps in the same file still grow without a bound:
  `guiFamilyProbeCache` (one boolean per `{type}:{REF}` probed by MWinBG/SetMWSize on every redraw)
  and `wrapped` (the `Table` wrapper per 2DA, `createGameDataServices`). `wrapped` also defeats the
  new 256-entry `tables` cap: the memo drops the parsed table, but the wrapper object in `wrapped`
  keeps it reachable, so the table set still grows with every table the game ever reads.
- **Evidence:** `grep -n "\.set(" boot.js` shows both maps written with no eviction; neither is in
  `createResourceCache`'s `dispose()` list (`boot.js:1467–1484`) and `guiFamilyProbeCache` has no
  clear at all. `r1739-memo-bounds.test.js` only exercises `tables`.
- **Fix:** route both through `remember()` (or clear them in `dispose()`), and extend the pin to the
  `parsed`/`areas`/`weds`/`tilesets` maps the current test skips.
- **Confidence:** high.

### S2-04 — `gsUpdate` answers "the clock advanced" when no timer seam exists

- **Severity/kind:** P3 · `BUG`
- **Port:** `core/Interface.js:2085–2089`.
- **Oracle:** `core/Interface.cpp:2466–2474` (`if (update) return timer.Update(); else { timer.Freeze(); return false; }`).
- **Finding:** `if (update) return timer?.update?.() ?? true;` — with no (or a non-returning) timer
  seam the call reports success, so `gameLoop` runs `game.updateScripts()` on every tick while
  `GlobalTimer` never ticks: the game state advances with a frozen clock. Upstream cannot reach
  this state (`timer` is a member object).
- **Evidence:** both boot call sites pass a real `GlobalTimer` (`boot.js:6101,6123`
  `gameLoopSeams: { game, gameControl, timer }`), so the path is latent — but it is the same
  "silently dead law" shape wave 13 filed for `initVideo`/`initAudio` (S1-15).
- **Fix:** `if (!timer) Log(ERROR, …)` and return `false` (rule 12), or drop the `?.` and require
  the seam.
- **Confidence:** high (code fact); medium on ever firing (both callers supply it).

### S2-05 — `lastGameUpdate` is re-sampled after the frame, not Main's own `time`

- **Severity/kind:** P3 · `BUG`
- **Port:** `boot.js:6093–6106` and `:6115–6129` (`if (advanced) frameState.lastGameUpdate = getMilliseconds();`).
- **Oracle:** `core/Interface.cpp:1052` (`time = GetMilliseconds();`) and `:1060`
  (`lastGameUpdate = time;`) — the same sample that decided the tick.
- **Finding:** `mainLoopFrame` computes `time`, decides `doGameStateUpdate = time - lastGameUpdate >=
oneTick`, then writes `opts.lastGameUpdate = time` into the _temporary_ options object (a dead
  store, `Interface.js:4449`); the driver threads the value itself by calling `getMilliseconds()`
  again a few statements later. The gate therefore measures from a later instant than upstream,
  so a tick can slide by one frame whenever the second sample crosses a tick boundary.
- **Evidence:** the r1740 fix corrected the _timer sweep_'s sample (`Interface.js:4426–4428`) but
  left this sibling; `interface-mainframe.test.js` pins the gate with a fixed clock, so it cannot
  show the drift.
- **Fix:** have `mainLoopFrame` return/accept the frame state (`frameState.lastGameUpdate = time`
  inside the function) and delete the second `getMilliseconds()` call.
- **Confidence:** high (code fact); low impact (<1 ms per tick, one frame at most).

### S2-06 — `config.CustomFontPath` is parsed but never mounted as a search-path source

- **Severity/kind:** P3 · `MISSING-FEATURE`
- **Port:** `core/InterfaceConfig.js:57` (`CustomFontPath = "/usr/share/fonts/TTF"`), `:185`
  (config reader); the source is never added — `initializeSearchPath` (`core/Interface.js:2432–2482`)
  and `mountUnhardcoded` are the whole path builder.
- **Oracle:** `core/Interface.cpp:425` — `if (config.CustomFontPath[0]) gamedata->AddSource(config.CustomFontPath, "CustomFonts", PLUGIN_RESOURCE_DIRECTORY);`, added _last_ (lowest priority) right after the unhardcoded re-set.
- **Finding:** no JS anchor for the source at all: `grep -rn "CustomFonts" packages/engine` → 0 hits,
  and no host supplies system fonts through the VFS. A TTF the game references by name but ships
  only in the system font dir is therefore unresolvable, where upstream finds it.
- **Evidence:** the field is read into `CoreSettings` and never consumed; `TTFImporter` resolves
  fonts only through the resource manager.
- **Fix:** add the source at the end of `initializeSearchPath` with a plain `DirectoryImporter`
  when `config.CustomFontPath` is non-empty (upstream warns on a missing dir — no `RM_SILENT`).
- **Confidence:** high.

### S2-07 — three of the five `initAudio*` laws r1736 split out are dead

- **Severity/kind:** P3 · `MISSING-FEATURE` (dead law)
- **Port:** `core/Interface.js:912` (`initAudioMusicManager`), `:932` (`initAudioResdata`),
  `:947` (`initAudioSoundChannels`); only `initAudioDriver` (`boot.js:2141`) and
  `initAudioMusicList` (`boot.js:3242`) are called, and `initAudio` itself (`:878–889`) has no caller
  outside its test.
- **Oracle:** `core/Interface.cpp:1095–1148` (the single `InitAudio` body, in the split's order).
- **Finding:** the _behavior_ is present (boot performs the steps inline: `readSoundChannelsTable`
  at `boot.js:3194`, the resdata INI for avatars in `loadAvatarRows`, `MusicLoop`/`AmbientMgr`
  construction at `:3199–3250`), but the named laws are un-reachable, so the next edit to either
  side drifts silently — exactly the defect wave 13 filed as S1-15. `initAudioResdata` also reads
  the module `hasFeature` instead of the sibling steps' `seams.hasFeature`, so it cannot be driven
  by injection at all.
- **Evidence:** `grep -rn "initAudioSoundChannels\|initAudioResdata\|initAudioMusicManager"
packages apps` → definitions + the `initAudio` body only.
- **Fix:** have boot call the wrappers with its seams (or delete them and keep one inline path) and
  add a test that boots and asserts all five steps ran in `InitAudio` order.
- **Confidence:** high.

### S2-08 — `NullSound` is a real port now, but its ledger rows still say "replaced"

- **Severity/kind:** P3 · `STALE`
- **Port:** `plugins/NullSound/NullSound.js:5` (`Readiness: replaced`); `port-manifest.done.json:4707–4726`
  (`"kind": "replaced"` + `"status": "done"`, `portPercent: 100`); `docs/engine/port-files.md:519–520`
  (`replaced`).
- **Oracle:** `plugins/NullSound/NullSound.cpp:11–24` + `plugins/NullSound/NullSound.h:12–68` — the
  port matches member-for-member (verified below).
- **Finding:** the S1-09 fix shipped a 1:1 port but left the "replaced" taxonomy, unlike the same
  round's movie plugins, which were converted to `port`/`ported`/100 % (`port-files.md:318–327`).
  The file's own header calls it a 1:1 port two lines below `Readiness: replaced`.
- **Evidence:** `NullSound.js:16` "1:1 port of GemRB's NullSound plugin"; manifest `kind: "replaced"`.
- **Fix:** `kind: "port"`, `Readiness: 100% (verified)`; regenerate `port-files.md`.
- **Confidence:** high.

### S2-09 — `readSamplesIntoChannels` keeps the frame count but not the byte path (8-bit)

- **Severity/kind:** P3 · `DEVIATION-UNDOCUMENTED`
- **Port:** `plugins/WAVReader/WAVReader.js:172–198`.
- **Oracle:** `plugins/WAVReader/WAVReader.cpp:81–110` (raw `str->Read` bytes copied straight into
  the channel buffers) + `plugins/OpenALAudio/OpenALAudio.cpp:617–625`
  (`alBufferData(..., GetFormatEnum(1, 16), actualSamples * 2, …)` — the split path is _always_
  declared 16-bit).
- **Finding:** the port routes the split through `readSamples()`, which applies the 8-bit
  unsigned→signed-16 conversion (`WAVReader.cpp:57–76`, the `ReadSamples` law). For a 16-bit WAV the
  two are identical; for an 8-bit WAV upstream copies raw bytes into a buffer announced as 16-bit
  (garbage, an upstream defect), while the port copies correctly converted 16-bit samples. r1740
  restored the _double-counted return_ but not this, and `decisions.md` records only the return.
- **Evidence:** `WAVReader.js:177` `this.readSamples(scratch, perChunk)` vs the oracle's
  `str->Read(buffer.data(), CHANNEL_SPLIT_BUFFER_SIZE)`; `channelSplitFrames` (`:91`) keeps the
  chunk geometry identical.
- **Fix:** either log+document the deviation (port addition: 8-bit split is decoded, not copied) or
  read raw bytes in the split path like upstream.
- **Confidence:** high (code fact); low impact (8-bit WAVs are not BG2:EE content).

### S2-10 — `MoviePlayer.play` drops the `fpscap` argument and trusts an absent swap seam

- **Severity/kind:** P3 · `BUG`
- **Port:** `core/MoviePlayer.js:198` — `} while (this.services.swapBuffers?.() !== false && this.isPlaying);`
- **Oracle:** `core/MoviePlayer.cpp:91` — `while ((VideoDriver->SwapBuffers(0) == GEM_OK) && isPlaying);`
  with `Video.cpp:121–140` (`fpscap == 0` ⇒ use `GetVirtualRefreshCap()`), port
  `core/Video/Video.js:615` (`swapBuffers(fpscap = 30)`).
- **Finding:** calling the seam with no argument passes the _default_ 30, so the movie is capped at
  30 fps where upstream caps at the device refresh rate (0 = "refresh cap"); and a host that omits
  `swapBuffers` entirely gets `undefined !== false` = "keep playing" instead of upstream's loud
  driver failure, so a codec that never ends spins forever (rule 21).
- **Evidence:** grep of both sides; `Video.swapBuffers` default is 30 while `MoviePlayer.cpp:91`
  passes 0. Only visible for >30 fps movies, hence P3.
- **Fix:** `this.services.swapBuffers?.(0)`; if the seam is missing, log once and `stop()`.
- **Confidence:** high.

### S2-11 — `sliceStream`'s documented short-read shape says "zeroed" where upstream is uninitialized

- **Severity/kind:** P3 · `STALE` (comment vs oracle semantics)
- **Port:** `core/Streams/SlicedStream.js:88–97` (the r1738 fix comment) and
  `docs/engine/decisions.md` "sliceStream keeps upstream's full-size stream".
- **Oracle:** `core/Streams/SlicedStream.cpp:82–99` — `malloc(size)` then `str->Read(data, size)` with
  the return value ignored, so the tail of a short read is **indeterminate**, not zero.
- **Finding:** the code comment and the decision entry both assert "the rest stays zeroed"; upstream
  has no such guarantee (the port's deterministic zero fill is a _port addition_ that happens to be
  the friendliest behaviour). The observable size and the rule-12 log are faithful; only the
  justification mis-states the oracle.
- **Evidence/fix:** oracle quoted above; the port fills `new Uint8Array(size)` — reword to
  "uninitialized upstream; the port fills zeros deterministically and logs".
- **Confidence:** high.

### S2-12 — `housekeeping` copies the whole live-source set on every play

- **Severity/kind:** P3 · `BUG` (allocation, no behaviour change)
- **Port:** `core/Audio/Playback.js:250–254`.
- **Oracle:** `core/Audio/Playback.cpp:211–220` — iterates `activeSources` in place and erases with
  `it = erase(it)`.
- **Finding:** `for (const source of [...this.activeSources])` allocates a fresh array on every
  `Play`/`PlayDefaultSound` (the two hot paths call `housekeeping()` first,
  `Playback.js:126,169`). Behaviour is identical; the per-sound allocation is the kind of
  per-tick garbage rule 21 asks about.
- **Evidence/fix:** the set is pruned correctly (`hasFinishedPlaying` ⇒ delete); iterate the `Set`
  directly and delete inside (safe for a `Set`'s iterator when the deleted entry is the current one).
- **Confidence:** high.

## 3. Coverage table (every file in scope)

Wave-13 row column = the S1 row that touched the file (wave 13's slice was S1, this slice's
predecessor). "—" means no wave-10..13 report names it (brief item (d), the untouched remainder).

| file (`packages/engine/src/`)                                                                                                                                                                                                                                                        | lines                                                                          | oracle                                                                                                   | verdict / deepest check                                                                                                                                                                                                                                                                                                                                                | w13 row           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `core/Interface.js`                                                                                                                                                                                                                                                                  | 4614                                                                           | `core/Interface.cpp/.h`                                                                                  | deep: `Main`/`mainLoopFrame`/`GameLoop`/`GSUpdate`/`HandleFlags`/`addGameOverrides`/`readEngineName`/`initVideo`/`initAudio*`/`PlayMovie`/`setTimer`/`updateTimers`/`SaveConfig`/`destroyInterface`/`initializeSearchPath`; dead-export census (258 exports, 4 un-referenced) → S2-04, S2-06, S2-07                                                                    | S1-01, 11, 15, 18 |
| `core/InterfaceConfig.js`                                                                                                                                                                                                                                                            | 353                                                                            | `core/InterfaceConfig.cpp`                                                                               | deep on `sanityCheck` + `loadFromDictionary`'s GamePath guess/`CustomFontPath` reader → S2-06; rest sweep                                                                                                                                                                                                                                                              | S1-05, S1-06      |
| `core/Core.js`                                                                                                                                                                                                                                                                       | 329                                                                            | `core/Core.cpp`                                                                                          | deep (range/`feet2Pixels`/`within*`/`EA`/`Roll` chain) — `float_t` discipline and `Math.trunc` match                                                                                                                                                                                                                                                                   | —                 |
| `core/globals.js`                                                                                                                                                                                                                                                                    | 313                                                                            | `includes/globals.h`                                                                                     | deep on the enum registry: script-diffed `GFFlags` (91 oracle entries, 92 JS incl. `count`, **0 value/order mismatches**); rest sweep                                                                                                                                                                                                                                  | —                 |
| `core/GlobalTimer.js`                                                                                                                                                                                                                                                                | 308                                                                            | `core/GlobalTimer.cpp/.h`                                                                                | deep: every method vs the C++ incl. the `fadeToCounter`-vs-`fadeFromMax` upstream bug kept, the documented `startTime` remainder deviation, `svc()` default clock `() => 0`                                                                                                                                                                                            | —                 |
| `core/Timer.js`                                                                                                                                                                                                                                                                      | 65                                                                             | `core/Timer.h`                                                                                           | deep — identical member-for-member (incl. `nextFireDate` sampling the clock, not the frame)                                                                                                                                                                                                                                                                            | —                 |
| `core/MoviePlayer.js`                                                                                                                                                                                                                                                                | 428                                                                            | `core/MoviePlayer.cpp/.h`                                                                                | deep → S2-02, S2-10; `timerWait`/`SubtitleSet`/`onKeyPress`/`get_current_time` match                                                                                                                                                                                                                                                                                   | S1-07, S1-08      |
| `core/LRUCache.js`                                                                                                                                                                                                                                                                   | 125                                                                            | `core/LRUCache.h`                                                                                        | deep — `setAt`/`lookup`/`touch`/`remove`/`evict`/`moveToBack`/`unlink` line-identical                                                                                                                                                                                                                                                                                  | S1-04             |
| `core/Audio/BufferCache.js`                                                                                                                                                                                                                                                          | 74                                                                             | `core/Audio/BufferCache.h`                                                                               | deep — typed wrapper over `LRUCache`, `evictionNotice` no-op, capacity 40/60; pre-insert evict + duplicate no-op verified                                                                                                                                                                                                                                              | S1-04             |
| `core/RNG.js`                                                                                                                                                                                                                                                                        | 239                                                                            | `core/RNG.cpp/.h` (+ `Interface.cpp:2250–2265`)                                                          | deep — `mt19937_64` constants/tempering, `timeSeed`, libstdc++ `uniform_int_distribution` downscale, `rand` quirks, `randPct` one-draw canonical, `roll` imul wrap                                                                                                                                                                                                     | —                 |
| `core/Cache.js`                                                                                                                                                                                                                                                                      | 81                                                                             | `core/Cache.h`                                                                                           | deep — `getResource`/`setAt`/`decRef`/`refCount` incl. the upstream `RefCount` typo footnote                                                                                                                                                                                                                                                                           | —                 |
| `core/ServiceCache.js`                                                                                                                                                                                                                                                               | 39                                                                             | n/a (port addition, documented)                                                                          | deep — invalidation on services identity + key/value diff, no unbounded growth                                                                                                                                                                                                                                                                                         | —                 |
| `core/ResourceManager.js`                                                                                                                                                                                                                                                            | 159                                                                            | `core/ResourceManager.cpp:72–229`                                                                        | deep — `addSource` (incl. `RM_REPLACE_SAME_SOURCE` drops an unmatched source), `exists`/`getResourceStream`/`getResource` log shapes and the preferred-type reorder                                                                                                                                                                                                    | S1-12             |
| `core/Resources/game-sources.js`                                                                                                                                                                                                                                                     | 317                                                                            | `core/Interface.cpp:322–401`, `System/VFS.cpp`                                                           | deep — search-path order/count/flags vs `:328–401`, the keyless re-mount, `engine.lua` read                                                                                                                                                                                                                                                                            | S1-11             |
| `core/Streams/SlicedStream.js`                                                                                                                                                                                                                                                       | 102                                                                            | `core/Streams/SlicedStream.cpp`                                                                          | deep → S2-11; `read`/`seek`/`clone`/16384 threshold verified                                                                                                                                                                                                                                                                                                           | S1-03             |
| `core/Streams/MemoryStream.js`                                                                                                                                                                                                                                                       | 88                                                                             | `core/Streams/MemoryStream.cpp`                                                                          | deep — `clone` flags, `read` +2 encryption offset, `write`, `seek` END subtraction                                                                                                                                                                                                                                                                                     | S1-10             |
| `core/Streams/DataStream.js`                                                                                                                                                                                                                                                         | 304                                                                            | `core/Streams/DataStream.cpp/.h`                                                                         | sweep (wave 13 deep-read it; re-spot-checked sign extension + `readDecrypted`)                                                                                                                                                                                                                                                                                         | S1-02             |
| `core/Streams/Encryption.js`                                                                                                                                                                                                                                                         | 83                                                                             | `core/Streams/Encryption.cpp`                                                                            | sweep — header now states the real seam (2DA/IDS callers); 64 key bytes unchanged                                                                                                                                                                                                                                                                                      | S1-02             |
| `core/Streams/FileCache.js`                                                                                                                                                                                                                                                          | 213                                                                            | `core/Streams/FileCache.cpp`                                                                             | sweep — bounded by CachePath contract; no growth found                                                                                                                                                                                                                                                                                                                 | —                 |
| `core/Streams/{File,FileStream,MappedFileMemoryStream,PosixFile,ByteWriter}.js`                                                                                                                                                                                                      | 8/154/8/194/66                                                                 | same-named `.cpp`                                                                                        | mechanical + spot: `File.js`/`MappedFileMemoryStream.js` are documented metadata stubs (host seam); `FileStream`/`PosixFile` reads are short-read-safe                                                                                                                                                                                                                 | —                 |
| `core/Strings/{CString,String,Format,StringConversion,StringMap,StringView,UTF8Comparison,Iconv}.js`                                                                                                                                                                                 | 253/145/151/143/90/87/86/8                                                     | `core/Strings/*`                                                                                         | sweep of `CString.js` (`strnicmp`/`stricmp`/`strncmp`/`cstrHash`) and `Format.js` (the `catch` exception is the documented formatter-recursion case); mechanical census of the other six                                                                                                                                                                               | —                 |
| `core/System/VFS.js`                                                                                                                                                                                                                                                                 | 571                                                                            | `core/System/VFS.cpp/.h`                                                                                 | partial: `pathAppend`/`pathJoin`/`pathJoinExt`/`exactPathExists`/`writeFileSync`/home paths read; the rest mechanical. `writeFileSync` logs and returns false on a read-only host (rule 12)                                                                                                                                                                            | S1-11             |
| `core/System/{FileFilters,swab}.js`                                                                                                                                                                                                                                                  | 71/41                                                                          | `core/System/*`                                                                                          | mechanical only                                                                                                                                                                                                                                                                                                                                                        | —                 |
| `core/Logging/{Logger,Logging,MainLogger}.js` + `Loggers/Stdio.js`                                                                                                                                                                                                                   | 138/214/619/68                                                                 | `core/Logging/*`                                                                                         | deep → S2-01; `addGemRBLog` both arms + WARNING verified; MainLogger bounds (`8192` text, `5000` history, `4096` once-keys) verified                                                                                                                                                                                                                                   | S1-17             |
| `core/Video/Video.js`                                                                                                                                                                                                                                                                | 638                                                                            | `core/Video/Video.cpp/.h`                                                                                | sweep — 37/37 `Video.h` virtual member names present; `swapBuffers(fpscap = 30)` + cap math match `Video.cpp:121–140`                                                                                                                                                                                                                                                  | S1-14             |
| `core/Video/AreaView.js`, `RgbaSurface.js`                                                                                                                                                                                                                                           | 539/100                                                                        | n/a host/engine raster                                                                                   | mechanical — rule-14 rename verified (no `RgbaCanvas`, no `.canvas` in `core/`)                                                                                                                                                                                                                                                                                        | S1-21             |
| `core/Video/{Pixels,RLE}.js`                                                                                                                                                                                                                                                         | 408/277                                                                        | `core/Video/*`                                                                                           | sweep (wave 13 deep-read) — not re-derived                                                                                                                                                                                                                                                                                                                             | —                 |
| `core/Audio/{Ambient,AmbientMgr,AudioBackend,AudioSettings,MusicLoop,Playback,PlaybackConfig,SpatialMonitor}.js`                                                                                                                                                                     | 1606 total                                                                     | `core/Audio/*`                                                                                           | partial: `Playback.js` (play/`housekeeping`/presets → S2-12) and `AudioSettings.js` (channels/`updateChannel`/presets/volume math vs `AudioSettings.cpp:180–230`) read; `Ambient`/`AmbientMgr`/`MusicLoop`/`SpatialMonitor`/`AudioBackend`/`PlaybackConfig` mechanical only                                                                                            | —                 |
| `core/{SoundMgr,MusicMgr,MapReverb}.js`                                                                                                                                                                                                                                              | 63/64/237                                                                      | same-named `.cpp`                                                                                        | mechanical — export-vs-method census + cite scan (`SoundMgr.js:36` abstract `readSamplesIntoChannels` matches `SoundMgr.h:28`); bodies not read                                                                                                                                                                                                                        | —                 |
| `core/{Plugin,PluginMgr,PluginLoader,Factory,FactoryObject,Holder,Resource,ResourceDesc,ResourceMgr,ResourceSource,TypeID,Compressor,SrcMgr,Table,VarFile,SymbolMgr,MurmurHash,CircularBuffer,EnumFlags,EnumIndex,Callback,DataFileMgr,ArchiveImporter,errors,ie_types,versions}.js` | 21/123/8/55/22/8/18/48/141/123/21/28/108/110/55/65/66/53/8/74/8/8/46/52/215/46 | `core/*.h` + `includes/*.h`                                                                              | mechanical census + targeted reads (`Cache`/`CircularBuffer`/`EnumIndex`/`MurmurHash` deep); 8-line files are documented metadata stubs (`Readiness: replaced`/`seam`); `ArchiveImporter`'s abstract methods have **no subclass** — the SAV writer is exposed as free functions (`SAVImporter.js`, used at `Interface.js:1535,1590`), behaviour present, shape differs | —                 |
| `core/boot.js`                                                                                                                                                                                                                                                                       | 7381                                                                           | n/a (host assembly, documented)                                                                          | deep on the resource-cache/memo layer, `readMusicBytes`, `openLogFileSink`, `addGemRBLog` wiring, `initVideo`/`initAudioDriver`/`readSoundChannelsTable`, the two `mainLoopFrame` drivers, `GlobalTimer` construction; rest sweep → S2-01, S2-03, S2-05, S2-07                                                                                                         | S1-19, S1-20      |
| `core/index.js`                                                                                                                                                                                                                                                                      | 1491                                                                           | n/a (public surface)                                                                                     | mechanical (barrel; `flushLogs` re-exported)                                                                                                                                                                                                                                                                                                                           | —                 |
| `includes/{Platform,CocoaWrapper,win32def}.js`                                                                                                                                                                                                                                       | 8 each                                                                         | `includes/*.h`                                                                                           | mechanical — documented metadata stubs, no behaviour                                                                                                                                                                                                                                                                                                                   | —                 |
| `plugins/DirectoryImporter` (198) `KEYImporter` (442) `BIFImporter` (501) `ZLibManager` (107) `INIImporter` (222) `TLKImporter` (815)                                                                                                                                                | 2285                                                                           | same-named `.cpp`                                                                                        | mechanical this wave (wave 13 deep-read `KEYImporter`/`BIFImporter`); `TLKImporter`'s `dlg`/`dialogf` seek paths re-checked only; no new finding                                                                                                                                                                                                                       | —                 |
| `plugins/ACMReader` (442, 3 files) `OGGReader` (387) `MUSImporter` (342) `WAVReader` (227)                                                                                                                                                                                           | 1398                                                                           | same-named `.cpp`                                                                                        | `WAVReader` deep → S2-09; `MUSImporter`'s `readMusicBytes` path verified; ACM/OGG sweep (ACM tables still unverified — wave 13's own caveat)                                                                                                                                                                                                                           | S1-16, S1-20      |
| `plugins/SDLAudio` (714, 3 files)                                                                                                                                                                                                                                                    | 714                                                                            | `plugins/SDLAudio/*`                                                                                     | deep on `setChannelPosition` (S1-13 disposition confirmed) + `Mix_VolumeChunk`/`Mix_Volume` volume math; `ChannelManager`/`RingBuffer` sweep                                                                                                                                                                                                                           | S1-13             |
| `plugins/NullSound/NullSound.js`                                                                                                                                                                                                                                                     | 153                                                                            | `plugins/NullSound/*`                                                                                    | deep — member-for-member match → S2-08 (metadata only)                                                                                                                                                                                                                                                                                                                 | S1-09             |
| `plugins/{NullSource,OpenALAudio}/*.js`                                                                                                                                                                                                                                              | 8 each                                                                         | same-named `.cpp`                                                                                        | mechanical — documented metadata stubs, `kind: replaced` in the manifest; `OpenALAudio` has no port anchor (audio goes through SDLAudio/the injected `audio` API)                                                                                                                                                                                                      | S1-09             |
| `plugins/SDLVideo` (2424, 13 files)                                                                                                                                                                                                                                                  | 2424                                                                           | `plugins/SDLVideo/*`                                                                                     | mechanical + targeted: `SDL20Video` method census, the host-name dispatch list (`SDL.js`) and `blit*` call names vs the drivers; pixel loops not re-derived                                                                                                                                                                                                            | S1-14             |
| `plugins/BIKPlayer` (4603, 10 files) `MVEPlayer` (2724, 6) `VLCPlayer` (530)                                                                                                                                                                                                         | 7857                                                                           | same-named `.cpp` + `GetBitContext/dct/fft/rdft/mem/rational/binkdata`, `mvevideodec8/16`, `mveaudiodec` | census: `Class::method` definitions → **0 absent** in all four (30/16/8/10); bodies **not** re-derived (see §6) — the modules self-register and boot imports them (verified by grep)                                                                                                                                                                                   | S1-08             |
| `packages/platform-web/src/*` (18 incl. `canvas-video.js`, `video-driver-seams.js`)                                                                                                                                                                                                  | —                                                                              | `core/Video/Video.h` contract                                                                            | contract census: all 37 `Video.h` virtual members reachable (11 through the shared `video-driver-seams.js`); `blitVideoBufferFully` present → S1-14 verified                                                                                                                                                                                                           | S1-14             |
| `packages/platform-node/src/*`, `packages/sdl/src/*`                                                                                                                                                                                                                                 | —                                                                              | SDL2 + `mechanics/runtime/sdl-compatibility.md`                                                          | mechanical only this wave: `filesystem.js:308–319` `writeFileSync` semantics read for S2-01; the 167/19/19-name SDL census is wave 13's, not re-run                                                                                                                                                                                                                    | —                 |

## 4. Verified clean (this session, with what was actually compared)

- **Closed loop, full chain.** `mainLoopFrame` (`core/Interface.js:4421–4464`) vs
  `Interface.cpp:1029–1083`: timer sweep on the previous sample → flag drain while quitting →
  events only with a game control → `time = GetMilliseconds()` → tick gate `1000/ticksPerSec` →
  `GameLoop` → `GlobalColorCycle.AdvanceTime` → `DrawWindows` → FPS block; `gameLoop`
  (`:2099–2108`) vs `:1892–1913` (`update_scripts` from `DF_FREEZE_SCRIPTS`, `ChangeMap` of the
  first selected PC, `UpdateScripts` only when the clock advanced); `gsUpdate` vs `:2466–2474`;
  `GlobalTimer::Update` (`:119–184`) branch-for-branch including the fade/shake early return that
  suppresses script updates and the `checkPartyBanter → checkAreaComment → checkBored` order.
- **`Timer.h`** — identical (`repeats`/`setInterval`/`update`/`invalidate`/`isRunning`).
- **`GFFlags`** — 91 oracle entries, 0 name/value/order mismatches (script:
  `grb-tmp/audit/wave14/s2/census-gfflags.mjs`).
- **`RNG`** — `mt19937_64` seed/twist/temper constants, `TimeSeed`'s 257-hash, `rand`'s three
  quirks, `bernoulli` one-draw canonical, `Roll`'s `dice*size/2` imul wrap.
- **`Cache.h`**, **`LRUCache.h`**, **`CircularBuffer.h`**, **`EnumIndex.h`**, **`MurmurHash`** —
  port matches header; `RefCount`'s upstream typo is documented as intent.
- **`NullSound.h/.cpp`** — every member: `Equals`→true, `GetPosition` static null point,
  `HasFinishedPlaying`→true, `IsSpatial`→false, `StreamMode::POLLING`, `HasOcclusionFeature`→false.
- **`addGameOverrides`** — both arms (5 profile sources with `RM_SILENT` and no i18n; 7 game
  sources with i18n, `Portraits/Scripts/Override` cached) vs `Interface.cpp:208–283`; the
  `engine_name` quote-at-11 walk and the `"Infinity Engine - Enhanced Edition"` mkdir fallback.
- **`ResourceManager::AddSource/Exists/GetResourceStream/GetResource`** — including the
  `RM_REPLACE_SAME_SOURCE`-drops-an-unmatched-source quirk and the `DirectoryIterator` "0 or 1
  entries" emptiness law.
- **`SanityCheck`** (logs, does not throw) and **`loadFromDictionary`**'s two `Invalid GamePath`
  warnings — both re-read against `InterfaceConfig.cpp:35–40,249–281`.
- **`initVideo`** — faithful, incl. the port's integer-result addition; **`readSoundChannelsTable`
  is live at boot** (`boot.js:3194`) so `AudioSettings.channels` is _not_ left at 0 (checked both
  ends: `sdl_audio` multiplies by `channelVolume`/`masterVolume`, `SDLAudio.js:145,190`).
- **Rule 14** — `grep -rn "RgbaCanvas\|\.canvas\b" packages/engine/src/core` → 0 hits.
- **Cite check** — `node scripts/check-oracle-cites.mjs`: 17 309 cites, no stale ranges (per the
  brief's baseline; not re-derived line by line beyond the files I quote above).

## 5. Wave-13 fix-verification tally (21 S1 rows)

| disposition                                | rows        | notes                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fix present and correct at its oracle limb | **21 / 21** | S1-01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13 (disproven, expression now exact), 14, 15, 16, 17, 18, 19, 20, 21                                                                                                                                                                       |
| fix wrong or missing                       | **0**       | —                                                                                                                                                                                                                                                                                             |
| test inadequate                            | **2**       | **S1-19**: `r1739-memo-bounds.test.js` exercises only the `tables` cap (256) and never the 512 maps, `setSearchmap`, or `dispose()` → S2-03 survived it. **S1-17**: `r1740-gemrblog.test.js` drives _fake_ sinks, so the real `openLogFileSink` (unexported) is untested → S2-01 survived it. |
| fix correct but left a sibling defect      | **4**       | S1-17 → S2-01; S1-08 → S2-02, S2-10; S1-18 → S2-05; S1-19 → S2-03                                                                                                                                                                                                                             |
| behavioural fix exact, doc/ledger drift    | **2**       | S1-09 → S2-08; S1-03 → S2-11                                                                                                                                                                                                                                                                  |

Verification detail worth recording: **S1-04's** `AudioBufferCache` is genuinely the generic
`LRUCache` now (`BufferCache.js:1–74`), and the delicate pre-insert-evict/duplicate-refusal path
is pinned (`r1619-wave2-fixes.test.js:197–220`); **S1-13**'s disposition ("disproven") holds — the
rewritten `Math.fround(af * 180) / Math.PI + 90` with the two int16 wraps is the C++ expression
(`SDLAudio.cpp:22–33`); **S1-14**'s 12 missing members are all reachable, 11 of them from the new
shared `video-driver-seams.js`.

## 6. Could not verify

- **The movie decoders' bodies** (`BIKPlayer.js` 2254 lines + `GetBitContext/dct/fft/rdft/mem/
rational/binkdata`, `MVEPlayer.js` + the two video decoders + `mveaudiodec`, `VLCPlayer.js`):
  the census says 0 of 64 oracle methods are absent, and the archive claims byte-exact differential
  tests against the compiled oracle (`bik-player.test.js` 915 lines, `mve-player.test.js` 545,
  `vlc-player.test.js` 486), but I did not re-derive the bitstream walk, the IDCT or the YV12
  frame order. **Unverified: decode fidelity.**
- **`plugins/ACMReader`'s tables and synthesis** — unchanged from wave 13's caveat; still the one
  large unverified block in this slice's plugin set.
- **`plugins/SDLVideo/SDL20Video.js`'s 1121 lines** — method census + the host-dispatch name list
  only; the stencil/blit-sprite pixel loop bodies were not re-derived.
- **`core/Video/AreaView.js` / `RgbaSurface.js` runtime behaviour** — the oracle is spread over
  `Map.cpp`/`Video.cpp` and the render law belongs to the GUI/render slice; only rule-14 vocabulary
  and the rename were checked here.
- **`core/index.js`'s 1491 lines of re-exports** — name census by eye, not each symbol resolved.
- **`packages/sdl/**`** — not re-audited this wave (wave 13 verified 167/167 `SDL.*` names, 19/19
  adapter functions); `mechanics/runtime/sdl-compatibility.md` deviations not re-read.
- **No live/probe evidence** — per the BRIEF I ran no engine boot, no test suite, no browser probe,
  no chu tool. Every impact statement is a code-path argument.

## 7. Note on the scope list

`plugins/ArchiveImporter` in the task's PLUGINS list has **no upstream directory**
(`_blobs_/gemrb-master/gemrb/plugins/` holds 46 dirs; `ArchiveImporter` is `core/ArchiveImporter.h`
plus the SAV importer). The port has `core/ArchiveImporter.js` (46 lines, abstract base) and no
`plugins/ArchiveImporter` — nothing is missing. Plugin directory diff this wave: 46/46 (+ `Tracy`
absent, a profiler), 0 port-only directories.
