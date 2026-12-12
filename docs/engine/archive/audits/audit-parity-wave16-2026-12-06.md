# Parity verification wave 16 — the port vs the GemRB oracle (2026-12-06)

Owner request: a full 1:1 port-parity verification run by six independent auditors, with a detailed
report of **missed files / methods / functionality** and of **other bugs and issues**. This file is
the consolidated record; the six per-slice reports hold the evidence
([`audit-parity-wave16-2026-12-06/`](../../audit-parity-wave16-2026-12-06)), and every row below is also
in [`found-issues.md`](../../found-issues.md).

- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only).
- Tree: `truthfulness-sweep` at `6c98bad5` (r1763) when the wave started; `c5339b1c` (r1764) by the
  time it closed — r1764 is a **concurrent** live-boot fix (see §3.3), not part of this wave.
- **Verification only.** This wave changed no engine, test or ledger source; its only writes are the
  six slice reports, this file and the ledger rows in §5.

## 1. Verdict

**The machinery is complete and the census is now exact; what is broken is the wiring that carries
the law, and the record of it.**

- **51 raw rows → 48 unique** (three were filed independently by two slices) **→ 3 closed by r1764**
  (the two GUIOPT defects and their pin gap) **→ 45 open: 0 P0 · 0 P1 · 9 P2 · 36 P3.**
- **Missing machinery: essentially none.** Every oracle `core/*.cpp`/`.h` has a same-named engine
  module except seven abstract loader headers, all ledgered with a concrete fold (§7.1); 46 of 47
  upstream plugin directories exist (`Tracy`, a profiler, is the only absentee); the method censuses
  are exact per slice (Actor 290/290, GUI 448 + 129, S1 758, link tables 629/426/139/14, opcodes
  375/113/25) and `port-methods --audit` reports 1 305/1 305 across the 22 class-based partial files.
- **The dominant failure class is dead wiring** — a correct law attached to a seam nobody supplies:
  `DEAD` 9 · `GAP` 5 · `MISSING-FEATURE` 1. Second is **truthfulness debt** — `STALE` 16 ·
  `DEVIATION-UNDOCUMENTED` 5. Real behavior defects: `BUG` 5 · `PARITY` 5 · `SILENT-FAILURE` 1.
- **The nine open P2 rows are what changes the game today**: the file-cache budget leak (`W16-S1-01`,
  the `delete` sibling of wave-15's fixed `clear`), the doubled speech limb (`W16-S1-02`), five
  unsupplied `CFGCache` audio/feedback options (`W16-S3-01`), the unreachable existence sounds
  (`W16-S3-02`), the dropped `MeleeAnimation` words (`W16-S4-01`, every armed actor swings with a
  JAB), the unported IWD2 `RULES_3ED` actor block (`W16-S2-01`), the absent IWD2/PST unhardcoded
  tables (`W16-S4-02`), and two in the Python surface: `gs.feats` (feat callbacks always "Callback
  failed") and `gs.getGame` (20 non-optional reads, which throw).
- **Residual risk is concentration, not breadth:** `Actor.js`'s ~250 censused methods, `Matching.js`
  (528 lines, no body read), `CharAnimations.js` + `GameControl.js` past their entry points,
  `ScriptedAnimation.js` (711 lines, never read by any wave), the IWD2/PST opcode bodies (5 of 138
  hand-read) and 78 of the 82 GUIScript bodies.

## 2. Method

Six auditors ran in parallel on disjoint, directory-level scopes, each following one shared brief
(`grb-tmp/audit16/BRIEF.md`) and the project's recheck method
([`parity-recheck-plan.md`](../../parity-recheck-plan.md) §2–§4):

1. **Inventory/census** — every oracle translation unit in the slice mapped to an engine module,
   then every upstream method definition resolved to a method, a documented fold, or a finding.
2. **Cite check** — every port comment's cited oracle range opened and compared (`check-oracle-cites`
   is range-only, so it cannot see a right-range/wrong-function cite; three slices found those).
3. **Deep read** — the largest and least-audited files, branch by branch against the oracle.
4. **Trap sweep** — the families in [`lessons-learned.md`](../../lessons-learned.md) (dropped seam
   arguments, `| 0` vs `>>> 0`, `Math.imul`, sentinels, iterator off-by-one, silent catches,
   unbounded loops/caches, host vocabulary, unresolved promises, optional calls to misspelt seams).
5. One row per finding with severity, kind, port location, oracle cite, evidence, confidence; plus a
   coverage table naming what was read, how deep, and what was only censused.

| Slice | Scope                                                                                                                                                              | Report                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| S1    | spine (`Core`, `Interface`, globals, resources/streams/strings/VFS/logging, video/audio core), `boot.js`, IO + media/archive plugins, `packages/platform-*`, hosts | [01-spine-boot-io.md](../../audit-parity-wave16-2026-12-06/01-spine-boot-io.md)                         |
| S2    | `Game`, `Map`, world map, area formats (ARE/WED/TIS/WMP/GAM/SAV), pathfinding, spawns, persistence                                                                 | [02-world-map-persistence.md](../../audit-parity-wave16-2026-12-06/02-world-map-persistence.md)         |
| S3    | `Scriptable/*`, dialog/journal/display, chargen & progression, DLG + CRE importers                                                                                 | [03-scriptable-dialog-chargen.md](../../audit-parity-wave16-2026-12-06/03-scriptable-dialog-chargen.md) |
| S4    | effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles, unhardcoded tables                                                                   | [04-rules-effects-items.md](../../audit-parity-wave16-2026-12-06/04-rules-effects-items.md)             |
| S5    | `core/GUI` (26 files), animation/render law, fonts/images/CHU/BAM/PLT/TTF/PVRZ plugins, the Python bridge surface                                                  | [05-gui-render-animation.md](../../audit-parity-wave16-2026-12-06/05-gui-render-animation.md)           |
| S6    | the scripting layer: `GameScript` link tables + BCS compiler/engine, `ScriptEngine`, all 82 `GUIScripts`                                                           | [06-script-layer-guiscripts.md](../../audit-parity-wave16-2026-12-06/06-script-layer-guiscripts.md)     |

## 3. Gate baseline and whole-engine mechanical evidence

### 3.1 Gate (run by the coordinator, rule 22 guard, at `c5339b1c`)

```
npm test   →  6096 passed · 0 failed · 211 skipped · 84.50 s · exit 0 · peak tree RSS 1.77 GiB
check          → biome check exit 0 (146 warnings / 41 infos, all pre-existing); prettier --check
                  "**/*.md" clean; check-oracle-cites 17 560 cites / no stale; engine-purity
                  0 errors, 0 host-vocabulary warnings (436 engine files); annotated literals none
npm run build:web → exit 0
```

Two notes on the gate, both environmental:

- **The rule-22 guard aborts on `ps` sampling under load.** `scripts/mem-guard.mjs:180–183` samples
  with `spawnSync("/bin/ps", …, { timeout: 1000 })`; with six auditors running tools, `ps` exceeded
  1 s and the guard reported `RSS sampling failed … ETIMEDOUT` and `SIGKILL`ed the (healthy) run,
  exiting **70**, three times. The green run above was taken alone. This is a tooling fragility, not
  a port finding: a 1 s `ps` timeout turns a loaded machine into a false breach.
- A clean detached worktree (`grb-tmp/w16-gate`) was used first to get a HEAD-pure baseline; its
  `apps/game/hud-entergame.test.js` cannot run there (it needs the built `apps/game/dist` tree), so
  the numbers above are from the checkout itself.

### 3.2 Whole-engine inventory (coordinator, independent of the slices)

| Measure                                               | Result                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Oracle `core/**` translation units → engine module    | **301 / 308** have a same-named module; the 7 are abstract `*Mgr.h` loader contracts, each ledgered to a concrete target |
| Oracle plugin directories → engine plugin directory   | **46 / 47** (`Tracy`, a profiler, is the recorded absentee; no engine plugin lacks an oracle twin)                       |
| Oracle `includes/*.h` → engine module                 | 35 / 41; the 6 are header-only files relocated under `core/` (documented core absorption)                                |
| `scripts/port-methods.mjs --audit`                    | **1 305 / 1 305** methods present, 0 missing, across the 22 class-based partial files                                    |
| Global `Class::Method` identifier census (202 `.cpp`) | 3 571 / 4 012 resolved; the 441 residual is 253 link-table names generated in JS + internal C helpers + documented folds |
| Registered script names (S6, re-derived)              | **629 actions / 426 triggers / 139 object selectors / 14 IDS targets**, zero missing, zero invented, zero flag diffs     |
| Opcode registrations (S4, re-derived)                 | **375 FX / 113 IWD / 25 PST**, 0 missing, 0 invented, 0 flag diffs over 513 rows                                         |
| `GUIScripts`                                          | **82 ports** = 45 root + 37 `bg2/`, against 208 oracle `.py` (125 unique basenames) — classification in §7.3             |
| Python bridge surface (S5, re-derived)                | **278 / 278** names exact (219/218 public + 60 internal); 70 / 70 aliases resolve                                        |

### 3.3 The tree moved during the wave (r1764)

A **concurrent live-boot session** fixed the two GUIOPT defects this wave's S5/S6 slices found
independently, and committed them as `c5339b1c` **r1764** ("the hidden-options window opens without
killing boot"): `showOptionsDialog` guards the help write, `viewSetBackground` mirrors
`GUIScript.cpp:2242–2266`, `GUIOPTExtra` passes the colour in the colour slot, and
`r1460-guioptextra.test.js` drops the `helpControl: 15` fixture that hid the defect. The coordinator
verified the committed hunks against the oracle and re-ran the gate on that tree (§3.1).
Consequence for this report: `W16-S5-01`, `W16-S5-02`, `W16-S5-10` (≡ `W16-S6-02`, `S6-01`, `S6-07`)
are recorded as **fixed r1764**, not open, and the archive rows `LB-01`/`LB-02` are their record.

## 4. Wave-15 rows, re-checked

| Wave-15 row                                                                                    | Verdict                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W15-04 (`VFS.appendFileSync` refusal), W15-05 (speech read), W15-06 (`FileCache.clear` budget) | **Fixed and holding** (S1), but W15-06's sibling `delete` path is still unfixed → `W16-S1-01`                                                                 |
| W15-07 (`installPythonBindings` alias logging)                                                 | **Fixed** — all 70 aliases resolve and log (S5, S6)                                                                                                           |
| W15-08 (`isDirectorySync` silent catch)                                                        | **Fixed**; caveat: the web half logs at `debug`, below the default warning threshold                                                                          |
| W15-11..W15-14 (host stand-ins in `apps/game`)                                                 | **Fixed and engine-owned**; no second clock in input/render (S5)                                                                                              |
| W15-17 (PST record size)                                                                       | Still the recorded known issue — unchanged                                                                                                                    |
| W15-23/W15-24 (`takeitemlistpartynum`, `evaluateTrigger`)                                      | **Fixed** against `GameScript.cpp:2074–2084` (S6)                                                                                                             |
| W15-29 (`Actions/Triggers/Objects.js` redirect target)                                         | **Still open** — stubs and manifest still say `ScriptLinks.js` while the tables are `ActionLinks.js`/`StatTriggerLinks.js`; already an open row, not re-filed |
| W15-01..03 (feat arms, signed accumulator)                                                     | **Fixed**; `Feat.SpellImprovedEvasion=31` / `SpellPenetration=64` re-derived from `ie_feats.h` (S4)                                                           |
| r1762 glyph-atlas fix (lesson 48)                                                              | **Holding** — `#grow` drops the sheet, `addGlyph` wraps the lock, `#makeSheet` goes through the driver (S5)                                                   |

## 5. Findings — all 48 unique rows

51 filings are listed below: the three pairs S5-01≡S6-02, S5-02≡S6-01 and S5-10≡S6-07 were found
independently by two slices and are marked `≡`; they count once each. `✓` = closed by r1764.

Severity: P2 = wrong behavior in a narrower path / silent failure / OOM risk; P3 = truthfulness,
dead code, test gap, undocumented deviation.

| #           | Sev | Kind                   | Port                                                                                           | Oracle                                                                                               | Finding (detail in the slice report)                                                                                                                                                                                                                         |
| ----------- | --- | ---------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W16-S1-01   | P2  | BUG                    | `core/Streams/FileCache.js:39–70`; `boot.js:6819–6821`; `core/Interface.js:1626–1627`          | `core/Streams/FileCache.cpp:20–43` (budget is the port's own deviation)                              | the 1 GiB budget counter has a second owner: two sites delete entries straight out of the exported `cacheDirectory`, so `cacheBytes` counts gone bytes and later over-evicts live BIF entries (`openCacheFile` → `null`)                                     |
| W16-S1-02   | P2  | BUG                    | `boot.js:2814–2843` + `:2467` + `:4762`; called from `ActionLinks.js:678`                      | `core/GameScript/GSUtils.cpp:521–556`; `Actions.cpp:1780`                                            | the speech limb runs twice: `displayStringCore` already plays the voice and sets the wait, then `resolveSpeech` stops and re-enqueues the same sound with a different preset — `displaystringwait` speaks twice                                              |
| W16-S1-03   | P3  | DEAD                   | `core/System/VFS.js:186–190`, used `:99,:312`                                                  | `core/Interface.cpp:281`; `InterfaceConfig.h:69`                                                     | `setVFSConfig` has no caller anywhere, so `vfsConfig` keeps its defaults and `CaseSensitive`/`ResolveCase` from `gemrb.ini` never apply                                                                                                                      |
| W16-S1-04   | P3  | DEAD                   | `core/Interface.js:4239–4250`                                                                  | `core/Interface.cpp:309`, `:3084–3114`                                                               | `StupidityDetector` is ported and tested but boot never calls it, so a cache directory holding alien files still feeds the resource manager                                                                                                                  |
| W16-S1-05   | P3  | DEAD                   | `core/PathFinderScheduler.js:87–92,111–122`; `core/InterfaceConfig.js:113–114`                 | `core/Interface.cpp:673` (`Start`), `:678` (`Stop`)                                                  | the scheduler is constructed but never started; `PathfinderThreadsCount`/`PathfinderMainThreadMode` are parsed and consumed by nobody                                                                                                                        |
| W16-S1-06   | P3  | GAP                    | _no counterpart_                                                                               | `core/Interface.cpp:665–672`                                                                         | the Ctrl+Space console hotkey is never registered and no host supplies it, so `GUIScripts/Console.js:108–117` is unreachable                                                                                                                                 |
| W16-S1-07   | P3  | GAP                    | _no counterpart_                                                                               | `core/Interface.cpp:655–662`                                                                         | the `gemrb_path.txt` writer (what WeiDU reads to learn the search paths) does not exist                                                                                                                                                                      |
| W16-S1-08   | P3  | GAP                    | `core/Streams/DataStream.js` (no `writePoint`; `readPoint` at `:187`)                          | `core/Streams/DataStream.cpp:84–90`                                                                  | the symmetric writer of `ReadPoint` is absent; callers hand-write two words, so a big-endian/32-bit point writer has no canonical home                                                                                                                       |
| W16-S1-09   | P3  | STALE                  | `core/Orientation.js:20,70,91,104,114`                                                         | `core/Orientation.h` ranges                                                                          | five of six cites are stale (e.g. `orient_t` cited 18–47, defined 16–50; `GetOrient` 107–120 vs 99–112)                                                                                                                                                      |
| W16-S1-10   | P3  | STALE                  | `core/Logging/Logger.js:21–23`                                                                 | n/a (rule 4: `@grb/core` deleted)                                                                    | present-tense claim that "the behavioral law is also ported in `@grb/core/logging.js`" — a deleted package                                                                                                                                                   |
| W16-S1-11   | P3  | STALE                  | `port-manifest.done.json` → `plugins/NullSource/NullSource.cpp`                                | `plugins/NullSource/NullSource.h:12`, used `core/Interface.cpp:344,397`                              | the ledger calls it a null **video** source and marks it `replaced`/0 %; it is a _resource_ source, unneeded only because the port always detects a game type                                                                                                |
| W16-S1-12   | P3  | DEVIATION-UNDOCUMENTED | `plugins/ACMReader/ACMReader.js:22–174,341–368`                                                | `plugins/ACMReader/decoder.cpp`, `unpacker.cpp` (23 functions, 2 classes)                            | the ACM decoder/unpacker is re-implemented under invented names; the share of reimplementation vs port is in a code comment only, no `decisions.md` entry                                                                                                    |
| W16-S1-13   | P3  | DEVIATION-UNDOCUMENTED | `plugins/ZLibManager/ZLibManager.js:66–73`                                                     | `plugins/ZLibManager/ZLibManager.cpp:65–72`                                                          | upstream's `Seek(-avail_in)` at `Z_STREAM_END` is dead on the web host (no `inflateSyncInfo`), so padding would advance the stream; latent only because callers pass exact block lengths                                                                     |
| W16-S2-01   | P2  | GAP                    | `plugins/AREImporter/AREImporter.js:433–444`                                                   | `AREImporter.cpp:1138–1161`                                                                          | `GetActor`'s `RULES_3ED` block is unported: no `MC_SEENPARTY`/`MC_INVULNERABLE`/`MC_ENABLED`, no `EA_EVILCUTOFF`, no `difficultyMargin & AreaDifficulty` filter (every per-difficulty variant spawns), no `ar6104`/`Troll_11` hack                           |
| W16-S2-02   | P3  | PARITY                 | `plugins/GAMImporter/GAMImporter.js:1248,1287,1333`                                            | `GAMImporter.cpp:653–658,820–824`                                                                    | GAM `SavedLocOffset` is written as the section cursor for every non-PST version; upstream writes `HOFMode` for IWD2 and `0` for an empty BG/IWD save                                                                                                         |
| W16-S2-03   | P3  | PARITY                 | `plugins/AREImporter/AREFormat.js:1393`                                                        | `Map.h:470`; `AREImporter.cpp:2523–2527`                                                             | the song list defaults to `0xffffffff` per missing entry where upstream's `std::array SongList {}` is zero-initialised                                                                                                                                       |
| W16-S2-04   | P3  | STALE                  | `AREImporter.js:576`; `AREFormat.js:237`                                                       | `AREImporter.cpp:483–520`, `:301–320`                                                                | two self-contradicting comments: "ambients … are not ported" over the ported ambient path; "the port dropped the dword as phase C" over the restored read                                                                                                    |
| W16-S2-05   | P3  | PARITY                 | `plugins/TISImporter/TISImporter.js:320–324`                                                   | `TISImporter.cpp:29–49,144–148`                                                                      | a paletted tile whose `TilesSectionLen` is not `0x1400` is refused; upstream only reads the field to detect the PVR variant and strides by `1024+4096`                                                                                                       |
| W16-S2-06   | P3  | STALE                  | `core/Game.js:5`, `Map.js:5`, `PathFinder.js:5`, `TileMap.js:5`                                | `port-methods` census + ledger                                                                       | generated `Readiness:` headers still print superseded percentages (81/90/85/92 % where the census says 100 %)                                                                                                                                                |
| W16-S3-01   | P2  | DEAD                   | `core/Scriptable/Actor.js:5700,8262,8500,8630,10192,10608` vs the `svc()` literal `:2955–3132` | `Actor.cpp:1572–1585` → `:3749,3796,3817,7966,9914,11806`                                            | five `CFGCache` options (`commandSndFreq`, `selectionSndFreq`, `warCries`, `footstepSnds`, `critHitShake`) are read through the services bag, which never exposes any: war cries never play, command/selection gating is lost, footsteps and crit shake dead |
| W16-S3-02   | P2  | DEAD                   | `core/Scriptable/Actor.js:8362,8369`                                                           | `Actor.cpp:3901,3904`                                                                                | `getListenerPosition` and `withinAudibleRange` are optional and unsupplied, so non-party NPC existence sounds never fire (the timer is just re-armed)                                                                                                        |
| W16-S3-03   | P3  | PARITY                 | `core/CharGen.js:868`                                                                          | `GUIScripts/LUCommon.py:378`                                                                         | the HP law reads `hpconbon` row `String(CON)` by name where the cited oracle reads row `CON-1`; the tree's other copy (`GUIScripts/LUCommon.js:250`) uses `CON-1` — the two HP implementations disagree                                                      |
| W16-S3-04   | P3  | DEVIATION-UNDOCUMENTED | `core/CharGen.js:900–906`                                                                      | `GUIScripts/LUCommon.py:435–436`                                                                     | `setupHP` drops `not (GameCheck.IsBG1() and LowLevel == 0)`; no deviation note and no `opts.isBG1`, so a BG1 target would roll HP where upstream forces maximum                                                                                              |
| W16-S3-05   | P3  | STALE                  | `core/Scriptable/Actor.js:10158–10167`                                                         | `Actor.cpp:11572–11578`                                                                              | the comment claims its stance fallback is "documented in decisions.md"; no such entry exists                                                                                                                                                                 |
| W16-S3-06   | P3  | SILENT-FAILURE         | `core/Scriptable/Actor.js:3565–3572`                                                           | `Actor.cpp:5480–5486,5494–5499`                                                                      | `resurrect` drops both upstream `Log(ERROR)` arms for a script name too long for `_DEAD`, and always builds `name_DEAD`, so a 30+ char name writes a different locals/kaputz key with no trace                                                               |
| W16-S4-01   | P2  | BUG                    | `plugins/ITMImporter/ITMImporter.js:28–80` (`importExtHeader`); `core/Inventory.js:1996,2016`  | `ITMImporter.cpp:314–346`; `Inventory.cpp:1982`; `Movable.cpp:78–82`                                 | the three `MeleeAnimation` words are decoded (`:503`) but never copied into `ITMExtHeader`, so `MeleeAnimation` stays `[0,0,0]` → `AttackMovements` zeroed → every armed actor always uses `IE_ANI_ATTACK_JAB`                                               |
| W16-S4-02   | P2  | MISSING-FEATURE        | `data/unhardcoded/` (3 files); `core/Resources/game-sources.js:163–166`                        | `unhardcoded/iwd2/` (474 files), `pst/` (305), `bg1/` (163), `bgee/` (183), `iwd/` (387), `how/` (…) | only `bg2`/`bg2ee`/`shared` are vendored, so `UNHARDCODED_BY_TYPE` is `null` for IWD2/PST and those games mount **no** engine tables (no `effects.ids`, `gemprjtl.ids`, `classes.2da`); the deferral is a code comment, not a decision                       |
| W16-S4-03   | P3  | STALE                  | `core/EffectQueue.js:514,574,582,667,680,856`                                                  | `EffectQueue.cpp:2069,2145,2229,2340,1823/1841,2173`                                                 | six named cites land on a _different_ function (e.g. `GetEffectOrder` cites `GetSavedEffectsCount`'s body; `HasHostileEffects` cites `HasAnyDispellableEffect`'s)                                                                                            |
| W16-S4-04   | P3  | STALE                  | `core/Table.js:35,40,51,66`                                                                    | `2DAImporter.cpp:82,87,102,116`                                                                      | four cites shifted +5/+6 against the definition ranges                                                                                                                                                                                                       |
| W16-S4-05   | P3  | STALE                  | `plugins/STOImporter/STOImporter.js:70,216,236`                                                | `STOImporter.cpp:22,264,316`                                                                         | `Open` cites 38–155 (def 22–46), `PutHeader` cites 315–321 (def 264–312), `PutItems` likewise                                                                                                                                                                |
| W16-S4-06   | P3  | STALE                  | `core/RNG.js:229,236`                                                                          | `RNG.h:82,90`                                                                                        | `RandomPoint` cites 88–94 (def 82–86), `RandomFlip` cites 96–99 (def 90–92)                                                                                                                                                                                  |
| W16-S4-07   | P3  | STALE                  | `core/Effect.js:269`                                                                           | `Effect.cpp:150–177`                                                                                 | `Persistent` cites 157–183: starts 7 lines into the body and ends 6 lines past the closing brace                                                                                                                                                             |
| W16-S4-08   | P3  | STALE                  | `plugins/ITMImporter/ITMImporter.js:410–440`                                                   | `ITMImporter.cpp:129–215`                                                                            | the main-header hex offsets in the decode comments are uniformly **+8** wrong (e.g. `itemType` "0x1c" vs real 0x14)                                                                                                                                          |
| W16-S4-09   | P3  | STALE                  | `port-manifest.json` → `plugins/IWDOpcodes/IWDOpcodes.js`                                      | `IWDOpcodes.cpp` (3 372 lines, 112 `fx_` definitions, 113 registrations)                             | the ledger row carries `"functions": 0` against a 3 372-line source, which makes the "coverage" figure meaningless for that file                                                                                                                             |
| W16-S5-01 ✓ | P2  | BUG                    | `GUIScripts/GUIOPTExtra.js:287` + `core/GUI/View.js:456–478`                                   | `GUIScript.cpp:2255–2266`; `View.cpp:49–55`                                                          | a `Color` in the _sprite_ slot: a dict is the flat-fill form (`SetBackground(nullptr,&color)`) — the port blitted the Color and threw per frame. **Fixed r1764**                                                                                             |
| W16-S5-02 ✓ | P2  | BUG                    | `GUIScripts/GUIOPTControls.js:120`                                                             | `GUIOPTControls.py:109–131,133–164`; `GUIOPTExtra.py:76–87`                                          | `showOptionsDialog` wrote `svc.helpControl` unconditionally; `OptDone`/`OptCancel` never touch help and `OptHelpText` is per page → `null.setText` on every GUIOPTExtra page. **Fixed r1764**                                                                |
| W16-S5-03   | P2  | DEAD                   | `plugins/GUIScript/GUIScript.js:3756`                                                          | `GUIScript.cpp:13106–13119`                                                                          | `CheckFeatCondition(pc,"<cb>")` resolves `gs.feats?.["Check_"+cb]`; nothing supplies `feats`, so every feat callback returns "Callback failed" (IWD2/PST limb dead)                                                                                          |
| W16-S5-04   | P2  | DEAD                   | `plugins/GUIScript/GUIScript.js` (20 sites)                                                    | `GUIScript.cpp:12811–13136` + the `GET_GAME()` sites                                                 | the non-alias half of the Python surface reads seams the facade lacks — **20 non-optional `gs.getGame()`** plus `variables`/`worldMapSeams`/`clearMessageLabel` — so those names throw where the aliases now log (W15-07 one layer down)                     |
| W16-S5-05   | P3  | DEAD                   | `plugins/GUIScript/GUIScript.js:4230`                                                          | `GUIScript.cpp:10717`                                                                                | `gs.resetActionBar?.()` has no provider, so upstream's `core->ResetActionBar()` never runs for a window with no equipment                                                                                                                                    |
| W16-S5-06   | P3  | GAP + STALE            | `core/GUI/Tooltip.js:173`                                                                      | `core/GUI/Tooltip.cpp:102–105`                                                                       | `Tooltip::TextSize()` is unported — an orphan doc comment documents a method with no body (callers read `textSize` directly, so behavior matches)                                                                                                            |
| W16-S5-07   | P3  | STALE                  | `core/GUI/WindowManager.js:454`                                                                | `WindowManager.cpp:476–497`                                                                          | the `DrawMouse` cite starts at `#undef HIT_TEST` (:476) instead of the definition (:478) — invisible to the range-only cite gate                                                                                                                             |
| W16-S5-08   | P3  | DEVIATION-UNDOCUMENTED | `plugins/TTFImporter/TTFFontManager.js:100`                                                    | `TTFFontManager.cpp:146–148`                                                                         | the non-scalable branch forwards the family index to `face.setPixelSize(index)` where upstream calls `FT_Set_Pixel_Sizes(height, width)`; no provider implements the seam, so unexercised today                                                              |
| W16-S5-09   | P3  | STALE                  | `plugins/TTFImporter/TTFFont.js:18`                                                            | `core/Interface.cpp:1628`; `TTFFont.cpp:187`                                                         | calls `zeroSpace` "the FONT.2DA zero-space row"; the source is gemrb.ini `[encoding] NoSpaces`                                                                                                                                                               |
| W16-S5-10 ✓ | P3  | TEST-GAP               | `test/r1460-guioptextra.test.js:112`                                                           | —                                                                                                    | the fixture supplied `helpControl: 15`, which production never passes, hiding W16-S5-02, and no case asserted the `setBackground` argument shape. **Fixed r1764**                                                                                            |
| W16-S6-01 ✓ | P2  | BUG (≡ W16-S5-02)      | `GUIScripts/GUIOPTControls.js:119–121`                                                         | `GUIOPTControls.py:109–140`                                                                          | duplicate filing of the help-control defect; same fix. **Fixed r1764**                                                                                                                                                                                       |
| W16-S6-02 ✓ | P2  | BUG (≡ W16-S5-01)      | `GUIScripts/GUIOPTExtra.js:287`                                                                | `GUIScript.cpp:2242–2266`                                                                            | duplicate filing of the background-colour defect; same fix. **Fixed r1764**                                                                                                                                                                                  |
| W16-S6-03   | P3  | STALE                  | `GameScript/ActionLinks.js:807–812`; `found-issues-archive.md:261`                             | `GameScript.cpp` five EE-unbound names                                                               | both cite a `decisions.md` r1744/S6-02 entry for the five unbound EE action names; no such entry exists (0 grep hits)                                                                                                                                        |
| W16-S6-04   | P3  | DEAD                   | `ActionLinks.js:742,832,839,846` vs `:988–992`; `VariableLinks.js:91`                          | `Actions.cpp:3428–3433,438,452,501`                                                                  | four action names are registered twice; `findLink` keeps the first, and the two `incrementglobal` bodies differ (`(value ?? 0)+i` vs `value+i` → `NaN` if a dedup reorders them)                                                                             |
| W16-S6-05   | P3  | PARITY                 | `ActionLinks.js:7064,7637–7639,7691`; `StatTriggerLinks.js:2956`                               | `GameScript.cpp:605–607,899,901,414–417` (bound `nullptr`) + `:2078–2083,2288–2295`                  | the nine oracle names bound to `nullptr` are silent no-ops here, suppressing upstream's one-shot `Unknown Action:` / `Unhandled trigger code` line — a rule-12 hole                                                                                          |
| W16-S6-06   | P3  | DEVIATION-UNDOCUMENTED | `ScriptFlags.js:47–49`, `GameScript.js:658`, `ActionLinks.js` 5 sites, `TravelLinks.js:117`    | `Actions.cpp:646–651,663–696,1538–1558`                                                              | `ACTION_DEFERRED` is a port-invented third flow-control outcome, marked "Host-loading deviation" in its own definition but with no `decisions.md` entry                                                                                                      |
| W16-S6-07 ✓ | P3  | TEST-GAP (≡ W16-S5-10) | `test/r1460-guioptextra.test.js:112`                                                           | —                                                                                                    | duplicate filing of the fixture gap; same fix. **Fixed r1764**                                                                                                                                                                                               |

**Counts:** 48 unique (51 filings − 3 double-filed) · **P2 11 · P3 37** · of which **3 closed by
r1764** (2 P2 + 1 P3) → **open: 45 — 0 P0 · 0 P1 · 9 P2 · 36 P3.**
Kinds: `STALE` 16 · `DEAD` 9 · `BUG` 5 · `GAP` 5 · `DEVIATION-UNDOCUMENTED` 5 · `PARITY` 5 ·
`SILENT-FAILURE` 1 · `MISSING-FEATURE` 1 · `TEST-GAP` 1.

## 6. What this wave verified clean (wave 17 need not re-read)

- **`ParseBCS.js`** is a limb-for-limb port of `ParseBCS.cpp`, including the quirks: `ParseInt`'s
  unconditional delimiter consume, the `0.0.0.0 ` hack, `TF_MISSING_OBJECT` stamping, the 8-line
  action record walk, `NextTriggerObject`. Its two additions (EOF break, empty response set) are
  commented port additions.
- **`GameScript.js` runtime** — `Condition::Evaluate`, `Trigger::Evaluate`, `ResponseSet::Execute`,
  `Response::Execute` (incl. `iwd2Continue`), `GameScript::Update`, `EvaluateAllBlocks`,
  `ExecuteAction`, `HandleActionOverride` all match the oracle's order and branches
  (`GameScript.cpp:1859–2316`). `ScriptEngine.js` is complete bar the recorded `ScriptingClass()`.
- **`ScriptTables.js findLink`** equivalence with upstream's prefix scan; `GameScript.h` constants
  (MAX_TRIGGERS/ACTIONS/OBJECTS/NESTING/OBJECT_FIELDS/STRING_PARAM_SIZE, MAX_SCRIPTS, AI_SCRIPT_LEVEL)
  match.
- **Opcode surface** — 375/113/25 registrations exact; BG2:EE's real `effects.ids` binds every name;
  a comments-stripped sweep over all 513 rows found **zero handlers ignoring a `Parameter1..6` that
  upstream reads**; the 30-number `_APPLY_EFFECT_EE_OPS` list re-derived digit by digit identical.
- **Python surface** — 278/278 names exact, 70/70 aliases resolve, `callAlias` logs (W15-07 fixed);
  all 82 GUIScript modules import cleanly under Node (ESM proves the cross-module names exist).
- **Actor stat/get/set/clamp + damage family** (continuing wave 14/15's clean verdicts), the PCF
  registry (51 slots exact vs `post_change_functions`), `DecreaseParam3OfEffect`'s by-value amount.
- **Map/area law** — field offsets re-derived by summing the oracle's own writers (actor stub 0x110,
  infopoint 0xC4, container 0xC0, door 0xC8, spawn 0xC8, ambient 0xD4, variable 0x54, tile 0x6C,
  note 0x34, trap 0x1C, song block 144, rest 228, GAM familiar 400) — all match both directions;
  ARE V9.1, PST automap dword + 52-byte tail, always-written section offsets, `FixIWD2DoorFlags`,
  `AdjustPSTFlags` all hold.
- **GUI/render** — 26/26 `core/GUI` modules with the same class; `WindowManager::DrawWindows/
DrawCursor/DrawTooltip` bodies verified in waves 13/15; `View`, `Control`, `TextArea`,
  `TextContainer`, `ScrollBar/Slider/Progressbar`, `EventMgr` dispatch and consumption; CHU/BAM/PLT/
  TTF/MOS/PVRZ decoders re-read where the wave-14 fixes landed; `r1762`'s glyph atlas holds.
- **Spine** — `Interface`, `Core`, `ResourceManager`, the stream classes, `Strings`, `VFS`, logging,
  audio (`Audio/*`, `SoundMgr`, `MusicMgr`), the archive/media plugins and the SDL proxy/driver split
  (rule 23) are faithful at method level; `boot.js`'s service assembly matches the providers except
  where §5 says otherwise. W15-04/05/06/08/11..14 hold.
- **Mechanical sweeps** — 17 560 cites clean, purity 0/0, annotated literals none, 1 305/1 305
  methods, 301/308 core modules, 46/47 plugin dirs, 6096 tests green.

## 7. Missed files / methods / functionality (the owner's first ask)

### 7.1 Files

| Level                               | Result                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/**` translation units         | **301 / 308** same-named module. The 7 absent are the abstract loader headers `ActorMgr.h`, `AnimationMgr.h`, `EffectMgr.h`, `SpellMgr.h`, `StoreMgr.h`, `WorldMapMgr.h` (all ledgered to `core/ResourceMgr.js`, the loader registry — `functions: 0`, "abstract loader contract; concrete decode in the engine plugin parsers") and `TableMgr.h` (→ `core/Table.js`). **No behavioral file is missing.**                                           |
| Plugin directories                  | **46 / 47**. `Tracy` (a profiler) is the only absentee, recorded as replaced. No engine plugin directory lacks an oracle twin.                                                                                                                                                                                                                                                                                                                      |
| `includes/*.h`                      | 35 / 41 same-named; the 6 (`CircularBuffer`, `RGBAColor`, `errors`, `globals`, `ie_types`, `versions`) live under `core/` per the core-absorption audit — documented, not missing.                                                                                                                                                                                                                                                                  |
| `GUIScripts`                        | 82 ports vs 208 oracle `.py` (125 unique basenames): 45 root + 37 `bg2/`. The 13 absent root modules are the recorded Python-only support set (no window: `Actor`, `Main`, `MetaClasses`, `GUIDefines`, `AutodetectCommon`, `maze_defs`, 7 of 8 `ie_*.py`); `bg2/Autodetect.py` is the recorded wave-13 S6-08 deviation; the 112 bg1/iwd/iwd2/pst/demo/test files are the rule-15 deferrals. **No undocumented missing screen on the BG2:EE path.** |
| `data/unhardcoded/`                 | **A real gap**: only `bg2` (102 tables), `bg2ee` (89) and `shared` (110) are vendored; upstream `iwd2` (474 files), `pst` (305), `bg1` (163), `bgee` (183), `iwd` (387), `how` (…) are absent → `W16-S4-02`.                                                                                                                                                                                                                                        |
| `GemRB.cpp` / `boot.js` ledger home | The bootstrap (`GemRB.cpp`) has no ledger row and `boot.js` has no ledger home; the boot sequence is covered only indirectly by `Interface::Main`'s fold. Doc-scope gap, not a behavior gap.                                                                                                                                                                                                                                                        |

### 7.2 Methods

| Slice | Census result                                                                                                                                                                                                                                                                                                                                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1    | 758 in-class upstream definitions, **0 unexplained misses**; 145 raw name misses are folds (`Get*Bonus`/`Read*Table` → `GameData`, `InitItemTypes` → `Interface`, `Main` → `mainLoopFrame`) or documented renames (`IDSImporter.GetValue` → `valueOf`, `DataStream::Size` → `getSize`). One genuine hole: ACM's decoder/unpacker (23 functions) is re-implemented under invented names → `W16-S1-12`. |
| S2    | No method holes; ARE/WED/TIS/WMP/GAM/SAV readers+writers complete; the gap is one _block_ inside `GetActor` (`RULES_3ED`) → `W16-S2-01`.                                                                                                                                                                                                                                                              |
| S3    | Actor **290/290**, Scriptable 65, Movable 28, Door 23, Container 13, InfoPoint 12, Highlightable 12, CombatInfo 23, PCStatStruct 10, DialogHandler 14, DisplayMessage 21, DLG 9, CRE 45. `CharGen`/`LevelUp`/`DualClass` deliberately have no upstream `.cpp` — they are `GUIScripts` folds, and `Journal` is a `Game.cpp:1009–1127` fold (now ledgered).                                             |
| S4    | Registration surface exact (375/113/25, 0 missing/invented/flag-diff). No missing handler; the deficit is _behavioral depth_ in IWD2/PST bodies (5 of 138 hand-read).                                                                                                                                                                                                                                 |
| S5    | 448 GUI + 129 core oracle definitions, **zero missing names** after documented folds; one genuine hole `Tooltip::TextSize()` → `W16-S5-06`.                                                                                                                                                                                                                                                           |
| S6    | 629/426/139/14 exact; `ScriptEngine` complete; every GUIScript entry point present.                                                                                                                                                                                                                                                                                                                   |

### 7.3 Functionality (laws present in the oracle, absent or dead here)

1. The IWD2 `RULES_3ED` actor import block — MC flags, `EA_EVILCUTOFF`, per-difficulty spawn filter,
   the `ar6104` hack (`W16-S2-01`).
2. The IWD2/PST engine tables — the whole `unhardcoded/iwd2` + `pst` set (`W16-S4-02`).
3. The five `CFGCache` audio/feedback options — war cries, command/selection frequency, footsteps,
   critical-hit screen shake (`W16-S3-01`).
4. Actor existence sounds (listener position + audible range seams) (`W16-S3-02`).
5. The item ext header's `MeleeAnimation[3]` (`W16-S4-01`).
6. `CheckFeatCondition`'s feat callbacks (`W16-S5-03`) and the Python bindings that need `gs.getGame`
   (`W16-S5-04`).
7. `ResetActionBar` from the Python surface (`W16-S5-05`).
8. Ctrl+Space console toggle, the `gemrb_path.txt` writer, the `DataStream::WritePoint` writer, the
   boot's `StupidityDetector` call, and pathfinder scheduler start/stop (`W16-S1-04..08`).
9. `Tooltip::TextSize` (`W16-S5-06`) — a method-name hole with no behavioral difference today.

## 8. Other bugs and issues, by kind

- **`BUG` (5)** — cache-budget leak (`S1-01`), doubled speech (`S1-02`), dropped `MeleeAnimation`
  (`S4-01`), and the two GUIOPT crashes (`S5-01`/`S5-02`, fixed r1764).
- **`DEAD` (9)** — laws wired to seams nobody supplies: the five CFGCache options, the two audio
  range functions, `gs.feats`, `gs.getGame`, `resetActionBar`, `setVFSConfig`, `StupidityDetector`,
  the pathfinder scheduler, the double-registered action names, the `setPixelSize` contract.
- **`GAP` (5)** / **`MISSING-FEATURE` (1)** — the ARE `RULES_3ED` block; the IWD2/PST tables; the
  Ctrl+Space hotkey; `gemrb_path.txt`; `DataStream::WritePoint`; `Tooltip::TextSize`.
- **`STALE` (16)** — 13 wrong or shifted cites/comments (`Orientation`, `EffectQueue` ×6, `Table` ×4,
  `STOImporter` ×3, `RNG` ×2, `Effect`, `ITMImporter`'s +8 hex offsets, `WindowManager`,
  `TTFFont`), plus three ledger/doc contradictions (`Logger.js` naming the deleted `@grb/core`; the
  `NullSource` ledger row; the `IWDOpcodes` `functions: 0` row) and two self-contradicting ARE
  comments, one superseded `Readiness:` header set, and one `decisions.md` reference that resolves to
  nothing (`S6-03`).
- **`DEVIATION-UNDOCUMENTED` (5)** — ACM re-implementation, ZLib seek-back latency, the TTF
  `setPixelSize` contract, `ACTION_DEFERRED`, and the BG1 HP gate.
- **`PARITY` (5)** — GAM `SavedLocOffset`, ARE song-list default, TIS tile-length refusal, `hpconbon`
  row index, and the nine `nullptr` script names that no longer warn.
- **`SILENT-FAILURE` (1)** — `resurrect`'s missing long-name logs.
- **`TEST-GAP` (1)** — the GUIOPTExtra fixture that hid the crash (fixed r1764).

## 9. Residual risk — what is still censused, not read

1. `Actor.js`'s ~250 methods outside the stat/damage core (S3 §6 lists them with ordering).
2. `Matching.js` (528 lines) — the object-selection law; highest-value next read in S6.
3. `CharAnimations.js` (2 598) and `GameControl.js` (2 833) past their entry points.
4. `ScriptedAnimation.js` (711) — no wave has ever read it.
5. `GSUtils.js`'s ~60 `*Core` bodies and ~6 600 lines of action/trigger handler plumbing.
6. 78 of the 82 GUIScript bodies (import-proven + name-censused only).
7. `Projectile.js` (2 358) and the IWD2/PST opcode bodies (5 of 138 hand-read).
8. `Map.js` debug rasters, `DisplayMessage.getSpeakerColor`, `Movable::DoStep`, `LevelUp`/`DualClass`
   laws, `CREImporter`'s write path per version.
9. Live-only behavior: the two GUIOPT defects were argued from code paths and then confirmed by the
   concurrent session's live trace; the rest of the UI has not been exercised live this wave.

## 10. Recommended fix order

| Batch               | Rows                                                                                               | Why here                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **B1 live laws**    | `S1-01`, `S1-02`, `S3-01`, `S3-02`, `S4-01`                                                        | five small, high-consequence fixes (cache budget, double voice, five dead config reads, existence sounds, attack animation); each needs its pin |
| **B2 IWD2 surface** | `S2-01`, `S4-02`, `S5-03`, `S5-04`, `S5-05`                                                        | the rule-15 genericity debt: the RULES_3ED actor block, the unhardcoded tables, and the Python seams                                            |
| **B3 records**      | `S1-09..13`, `S2-02..06`, `S3-03..06`, `S4-03..09`, `S5-06..09`, `S6-03..06`                       | rule 1/7 truthfulness: 16 stale cites, 5 undocumented deviations, 1 dead redirect target (W15-29)                                               |
| **B4 tooling**      | the `check-oracle-cites` blind spot (name-inside-range drift) and the `mem-guard` 1 s `ps` timeout | both cost real audit time this wave; §11 lists the evidence                                                                                     |

## 11. Artifacts

- Per-slice reports: [`audit-parity-wave16-2026-12-06/`](../../audit-parity-wave16-2026-12-06)
  (`01` spine/boot/IO, `02` world/map/persistence, `03` scriptable/dialog/chargen, `04`
  rules/effects/items, `05` GUI/render/animation, `06` script layer/GUIScripts).
- Coordinator evidence (gitignored, `grb-tmp/audit16/`): `BRIEF.md`, `inventory.mjs` +
  `method-census.mjs` (the two censuses in §3.2), `port-methods.txt`, `gate-main.log` (the green run),
  `gate-test*.log` (the three guard-aborted worktree runs), `patches/agent-inflight*.diff` (the
  r1764 fix as three in-flight states — committed as `c5339b1c` by the live-boot session).
- Ledger: [`found-issues.md`](../../found-issues.md) wave-16 section (45 open rows; the three r1764 rows are
  recorded once, in `found-issues-archive.md` as `LB-01`/`LB-02`).
