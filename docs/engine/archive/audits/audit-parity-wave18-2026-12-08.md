# Parity verification wave 18 — the port vs the GemRB oracle (2026-12-08)

Owner request: a full 1:1 port-parity verification, run by six independent auditors, with a detailed
report of **missed files / methods / functionality** and of **other bugs and issues**. This file is the
consolidated record; the six per-slice reports hold the evidence
([`audit-parity-wave18-2026-12-08/`](../../audit-parity-wave18-2026-12-08)), and every row below is also in
[`found-issues.md`](../../found-issues.md) per AGENTS.md rule 18.

- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only).
- Tree: `truthfulness-sweep`, **HEAD `c2a0dbe5` (r2199), working tree clean** for every slice.
- Predecessor: [wave 17](audit-parity-wave17-2026-12-08.md) (r2175–r2177) — the same owner request, one
  wave earlier. Wave 18 is that wave's own §6 blind-spot list executed, plus a fresh census at the new
  tree state.
- **Scope of writes.** No engine, test, ledger or docs source changed except: the six slice reports,
  this file, and the wave-18 section appended to `found-issues.md`. Verification only — rule 20's
  "report first, fix later" is respected literally: **no finding in this wave has been fixed.**

## 1. Verdict

**The machinery is complete and the wiring still is not.** Measured rather than inherited: **0 missing
`.cpp` modules, 7 loader headers folded on purpose, 47/48 plugin directories (only `Tracy`, a profiler),
`includes/` 41/41, every BG2 / IWD2 / PST GUI page present, 1 259/1 259 methods, 189/189 file-scope
functions, opcode rows 375/375 · 113/113 · 25/25 active, link tables 426/629/139/14 — zero missing,
zero extra.** Nothing in this wave is missing _machinery_.

**34 rows: 0 P0 · 0 P1 · 9 P2 · 25 P3.** Kinds: `PARITY` 10 · `STALE` 11 · `DEAD` 5 ·
`SILENT-FAILURE` 3 · `GAP` 2 · `DEVIATION-UNDOCUMENTED` 2 · `BUG` 1.

- **The dominant P2 class is one object missing one name — `DEAD` 5 of 9 P2s.** Three service bags are
  each _nearly_ complete: the opcode context `fxctx` (`boot.js:2980–3122`) is filled from `fxServices`
  for 22 named keys but not for `getGameControl` or `getListFrom2DA`, so **opcode `0x133 Reveal:Tracks`
  never calls `SetTracker`** (`W18-S1-01`) and **IWD2 `421 EntropyShield` never gains its
  projectile-immunity list** (`W18-S1-02`) — both through a `?.` chain that swallows the miss. The
  `CharAnimations` bag (`boot.js:3449–3458`) lacks `exists`, and `if (!services.exists?.(…))` therefore
  fires on `!undefined`: **every `IE_ANI_TWENTYTWO` avatar's weapon type is forced to 1-handed**
  (`W18-S5-01`). The `GemRB.*` install object still lacks 8 names its own bodies read, 4 of them on no
  bag in the tree (`W18-S5-03`, the other 10 lines of the row wave 17 closed after fixing only 3).
- **Second is truthfulness debt again — `STALE` 11, and this time the instrument is the story.** Three
  gates cannot see the classes they are trusted to police: `check-oracle-cites`' `NAMED` regex matches
  only **capitalised** identifiers, so 14 camelCase-named cites resolve unchecked in S1 alone
  (`W18-S1-03`); its `definitionSpans` requires `Name(` on the line, so a `struct`/`class` declaration
  is invisible and the _constructor_ becomes "the definition" (`W18-S2-03`); and
  `report-unsupplied-services.mjs` does not recognise `x.services.<name>?.(` reads, which is why
  `W18-S5-01/02` survived three waves.
- **Two of wave 17's "fixes" are worse than the state they replaced.** `W17-S2-07` converted a bare
  _port_-line pointer into a **false oracle cite** (`AreaAnimation.cpp:114` is `Schedule`, `:119` is
  blank — the logs are at `:54` and `:60`), and `W17-S5-05`'s colour key is `0x00ff00ff`, which decodes
  to **magenta with alpha 0** in the layout the comment claims. `W17-S2-02` is half fixed at best, and
  r2199's cite re-anchoring moved **five grouped `A / B` cites onto `B` only** (`W18-S2-02`).
- **The oldest unfixed class is Python semantics leaking into JS.** `LEVELS[lucls-1]` loses Python's
  negative-index wrap (`W18-S6-06`), a TextEdit's Done action is treated as its Enter
  (`W18-S6-07`), and a class-level stat write is nested one brace too deep (`W18-S6-09`).
- **Genuinely missing functionality is narrow and named**: four action-bar row families
  (`W18-S6-03` — `SetupBookSelection`, `SetupSkillSelection`, the shapes/songs rows and
  `SetupModalFeats`/`SelectModalFeat`, whose engine half is already ported) and `Main.py`'s
  `FixRaceTable` (`W18-S6-08`, classic-BG2-only). Everything else the census calls "missing" resolves.

## 2. Method

Six auditors ran in parallel on disjoint, directory-level scopes, each following one shared brief
(`grb-tmp/audit18/BRIEF.md`) and the project's recheck method
([`parity-recheck-plan.md`](../../parity-recheck-plan.md) §2–§4):

1. **Inventory/census** — every oracle translation unit in the slice mapped to an engine module, then
   every upstream method definition resolved to a method, a documented fold, or a finding.
2. **Cite check** — every port comment's cited oracle range opened and compared; the range gate cannot
   see a right-range/wrong-function cite, a nameless cite, or a `struct` header.
3. **Deep read** — the largest and least-audited files, branch by branch.
4. **Trap sweep** — the families in [`lessons-learned.md`](../../lessons-learned.md), plus the two this wave
   added: a **service name supplied on a sibling bag**, and **Python iteration/comparison semantics**.
5. One row per finding with severity, kind, port location, oracle cite, evidence and confidence; plus a
   coverage table naming what was read, how deep, and what was only censused.

| Slice | Scope                                                                                                                                                                    | Report                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| S1    | spine (`Core`, `Interface`, globals, resources/streams/strings/VFS/logging, video/audio core), `boot.js`, IO + media/archive plugins, `packages/{sdl,platform-*}`, hosts | [01-s1-spine.md](../../audit-parity-wave18-2026-12-08/01-s1-spine.md)           |
| S2    | `Game`, `Map`, world map, area formats (ARE/WED/TIS/WMP/GAM/SAV), pathfinding, spawns, persistence                                                                       | [02-s2-world.md](../../audit-parity-wave18-2026-12-08/02-s2-world.md)           |
| S3    | `Scriptable/*`, dialog/journal/display, chargen & progression, DLG + CRE importers                                                                                       | [03-s3-scriptable.md](../../audit-parity-wave18-2026-12-08/03-s3-scriptable.md) |
| S4    | effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles, `data/**`                                                                                  | [04-s4-effects.md](../../audit-parity-wave18-2026-12-08/04-s4-effects.md)       |
| S5    | `core/GUI` (all 26), animation/render, fonts/images/CHU/BAM/PLT/TTF/PVRZ/MOS plugins, the Python bridge surface                                                          | [05-s5-gui.md](../../audit-parity-wave18-2026-12-08/05-s5-gui.md)               |
| S6    | `GameScript` link tables + BCS compiler/engine, `ScriptEngine`, all 147 `GUIScripts`                                                                                     | [06-s6-scripts.md](../../audit-parity-wave18-2026-12-08/06-s6-scripts.md)       |

## 3. Gate baseline (coordinator, rule 22 guard, at `c2a0dbe5`, clean tree)

```
npm test
  Tests: 8280 passed, 0 failed, 211 skipped, 0 cancelled, 0 todo (129.05 s)
  mem-guard: test: peak tree RSS 1.42GiB (ceiling 4.00GiB)
```

The suite is green **on a tree that carries all 34 rows below**: none of them is reachable from the
current pins, which is the point — every P2 here is a limb that no test exercises. The instruments the
slices re-baselined themselves (all read-only, all clean):

| Instrument                                                                                                                          | Result at `c2a0dbe5`                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `check-oracle-cites`                                                                                                                | 21 326 cites · 7 875 named · 0 off their definition (170 at a branch inside it — accepted) · "no stale cites" |
| `check-bare-cites --check`                                                                                                          | 6 752 bare spans in 505 files · 3 past EOF · 26 on a blank line → 29 suspects (ceiling 29)                    |
| `engine-purity`                                                                                                                     | 0 errors · 0 host-vocabulary warnings in 505 engine files                                                     |
| `port-depth --check`                                                                                                                | 0 drifted · 0 unmeasured · 0 without a ratio · 0 unresolved rows                                              |
| `port-methods --audit`                                                                                                              | 1 259/1 259 methods present · 0 missing across 20 class-based partial files                                   |
| `check-spec-cites`, `check-found-issues`, `check-catch-logs`, `check-refusal-logs`, `check-loop-bounds`, `check-annotated-literals` | 0 problems                                                                                                    |

The three P3s in §7 are exactly the classes these six green lines cannot see.

## 4. What is actually missing (files, methods, functionality)

### 4.1 Files — nothing is missing that should exist

| Scope                             | Oracle   | Engine                              | Missing    | Disposition                                                                                                                                                                               |
| --------------------------------- | -------- | ----------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/*.cpp`                      | 132      | 132 modules                         | **0**      | —                                                                                                                                                                                         |
| `core/*.h`                        | 176      | 169                                 | 7          | all ledgered `verified`: `TableMgr.h` → `core/Table.js`; `EffectMgr`/`StoreMgr`/`WorldMapMgr`/`SpellMgr`/`AnimationMgr`/`ActorMgr` `.h` → `core/ResourceMgr.js` (abstract loader headers) |
| `plugins/*.cpp`                   | 70       | 70                                  | **0**      | —                                                                                                                                                                                         |
| `plugins/*.h`                     | 73       | 72                                  | 1          | `ACMReader/general.h` → `plugins/ACMReader/ACMReader.js` (ledger `ported`)                                                                                                                |
| plugin directories                | 47       | 46                                  | 1          | `Tracy` (upstream's profiler; no port surface)                                                                                                                                            |
| `includes/*.h`                    | 41       | 36 + 6 relocated                    | **0**      | `CircularBuffer`, `RGBAColor`, `errors`, `globals`, `ie_types`, `versions` live in `core/`                                                                                                |
| `GUIScripts/bg2` pages            | 38       | 38 (flattened into the engine root) | **0**      | every BG2:EE page resolves                                                                                                                                                                |
| `GUIScripts/iwd2` · `pst`         | 42 · 21  | 42 · 21                             | **0**      | —                                                                                                                                                                                         |
| `GUIScripts` root support modules | 58 `.py` | 84 `.js`                            | 13 by name | **12 are folds** (below); **1 is a real gap**: `FixRaceTable` (`W18-S6-08`)                                                                                                               |
| `GUIScripts/{bg1,iwd,demo,test}`  | 49 `.py` | —                                   | —          | out of target (compatibility references)                                                                                                                                                  |

The 13 root-level "missing" modules, accounted one by one in
[06-s6-scripts.md §5](../../audit-parity-wave18-2026-12-08/06-s6-scripts.md): `Main.Init` folds to
`boot.js:1972` + `GUIScripts/GUIClasses.js:36`; `MetaClasses`/`Actor` are Python-shape layers whose real
objects are `core/GUI/*` and `core/Scriptable/Actor.js`; the nine `ie_*.py` modules map to
`includes/ie_stats.js`, `ieRestype.js`, `Inventory.js:27`, `PCStatStruct.js:27`,
`includes/ie_feats.js:98`, `Actor.js:875` and `Spellbook.js:29–46`; `maze_defs.py`'s `MH_*` copy in
`pst/Maze.js:25` is acceptable (upstream keeps two homes itself).

### 4.2 Methods — complete, and now measured past the class scope

- **Class methods: 1 259/1 259**, 0 missing (`port-methods --audit`).
- **File-scope functions (outside that instrument's reach): 189 found in `core/*.cpp`, 3 with no name
  anywhere in engine source** — `DllEntryPoint` (`Core.cpp:22–23`, Windows DLL glue) and
  `IsMySymbol` (`GameScript/ParseText.cpp:17`), which S6 resolved as **folded, not lost**
  (`ParseText.js:92` excludes the same six characters with the same 63-char cap).
- **Opcode rows: `FXOpcodes` 375/375 · `IWDOpcodes` 113/113 · `PSTOpcodes` 25/25 active**, 0 extras,
  0 duplicates. The two rows a naive census reports as missing are **commented out upstream**
  (`Cure:ImprovedInvisible` at `FXOpcodes.cpp:496`, `PreventAISlowDown` at `IWDOpcodes.cpp:260`) — the
  port is right and the census is wrong; recorded here so wave 19 does not re-chase it.
- **BCS link tables: triggers 426/426 · actions 629/629 (after 24 aliases, 5 deliberate port-only
  names, all documented) · objects 139/139 · idstypes 14/14**; prefix-ordering verified safe for
  79 + 261 + 230 pairs.

### 4.3 Functionality — five named gaps, everything else is wiring or truthfulness

| Gap         | What is missing                                                                                                                                                                                                                                                                                       | Reach                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `W18-S6-03` | `SetupBookSelection`; `SetupSkillSelection` (IWD2 skills row); the shapes/songs rows; `Spellbook.SetupModalFeats`/`SelectModalFeat` — four whole action-bar row families, refused at `ActionsWindow.js:1429–1440` (logged) while the engine half (`boot.js:4057–4069` `featSpells`) is already ported | IWD2 / EE feat & song rows                        |
| `W18-S6-08` | `Main.FixRaceTable` (`Main.py:56–94`, the bad-`racetext.2da` repair)                                                                                                                                                                                                                                  | classic BG2 only (guarded by `GameCheck.IsBG2()`) |
| `W18-S1-01` | the `SetTracker` limb of opcode `0x133 Reveal:Tracks`                                                                                                                                                                                                                                                 | every install, silent                             |
| `W18-S1-02` | the projectile-immunity loop of IWD2 `421 EntropyShield`                                                                                                                                                                                                                                              | IWD2, silent                                      |
| `W18-S4-02` | the shopper argument of the store's conditional-stock triggers                                                                                                                                                                                                                                        | PST-style trigger stock                           |

## 5. Findings — all 34 rows

Severity and kind vocabulary per [`parity-recheck-plan.md`](../../parity-recheck-plan.md) §4. Every row's
evidence, oracle quote and confidence live in its slice report.

### S1 — spine, boot, IO, hosts (2 P2, 2 P3) · [report](../../audit-parity-wave18-2026-12-08/01-s1-spine.md)

| Id        | Sev | Kind                 | Port                                                                                                                                                                               | Oracle                                                                                                                                                      | Finding                                                                                                                                                                                                                                              |
| --------- | --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S1-01 | P2  | DEAD                 | `plugins/FXOpcodes/handlers.js:3348`                                                                                                                                               | `FXOpcodes.cpp:7918–7922`                                                                                                                                   | `0x133 Reveal:Tracks` never calls `SetTracker`: `getGameControl` is on `fxServices` (`boot.js:3155`) but not on the `fxctx` the handlers spread, nor in the 22-key fill-in list (`:5109–5138`)                                                       |
| W18-S1-02 | P2  | DEAD, SILENT-FAILURE | `plugins/IWDOpcodes/IWDOpcodes.js:1663`                                                                                                                                            | `IWDOpcodes.cpp:2525–2528`                                                                                                                                  | IWD2 `421 EntropyShield` never gains its projectile-immunity list: `ctx.getListFrom2DA` is only on `fxServices` (`boot.js:3190`); the builder's `() => []` answers                                                                                   |
| W18-S1-03 | P3  | STALE                | `core/Strings/CString.js:26,219,225,230`; `StringView.js:29,38,43,48,53`; `INIImporter.js:179`; `WAVReader.js:128`; `ACMReader.js:282`; `OGGReader.js:175`; `ChannelManager.js:60` | `CString.h:50–54,246–259`; `StringView.h:69–126`; `INIImporter.cpp:71`; `WAVReader.cpp:55`; `ACMReader.cpp:64`; `OGGReader.cpp:95`; `ChannelManager.cpp:61` | 14 camelCase-named cites are off their definition (−19 to +4, two spans running into the next function); `NAMED` (`check-oracle-cites.mjs:233`) only matches capitalised names                                                                       |
| W18-S1-04 | P3  | STALE                | `platform-web/src/video.js:12,108`; `core/Interface.js:3890,4037`; `boot.js:7859`; `apps/game/main.js:1243`; `SDLVideo.js:188`                                                     | `SDL20Video.cpp:1078–1103`; `MoviePlayer.cpp:68`; `SDLVideo.cpp:135`                                                                                        | nameless cites beside their subject: `MoviePlayer.cpp:56` is a blank line (`isPlaying = true` is `:68`, repeated in `decisions.md`), `SDLVideo.cpp:136` is a comment above the gate, `SDL20Video.cpp:1061–1086` is `CanDrawRawGeometry` + `SetGamma` |

### S2 — world, area formats, persistence (5 P3) · [report](../../audit-parity-wave18-2026-12-08/02-s2-world.md)

| Id        | Sev | Kind  | Port                                                                                                                                                                                                                                                                        | Oracle                                                                            | Finding                                                                                                                                                     |
| --------- | --- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S2-01 | P3  | STALE | `core/AreaAnimation.js:18–20`                                                                                                                                                                                                                                               | `AreaAnimation.cpp:114`, `:119`                                                   | wave-17's "fix" turned a port-line pointer into a **false oracle cite**: `:114` is `Schedule`, `:119` is blank — the two ERROR logs are at `:54` and `:60`  |
| W18-S2-02 | P3  | STALE | `core/Map.js:797,1513,1819,1826,1992`                                                                                                                                                                                                                                       | `Map.cpp:2701/2706`, `3012/3017`, `2314/2319`, `2325/2330`, `2525/2530`           | r2199 re-anchored five grouped `A / B` cites onto `B`'s definition; each names two functions and cites one, and `:1819` contradicts itself in a single line |
| W18-S2-03 | P3  | STALE | `core/FogRenderer.js:28,40,43,61,67,81,98,99`                                                                                                                                                                                                                               | `FogRenderer.h:20,44,56,74,88,89,96,97`                                           | 8 of 10 header cites are wrong; two were moved off their definitions by r2199 (`FogMapData` 20→21, `FogPoint` 44→54, landing on a field)                    |
| W18-S2-04 | P3  | STALE | `IniSpawn.js:30,79,238`; `OccupancyBitmap.js:50,101`; `WorldMap.js:46,144,156,583`; `AreaAnimation.js:81,93,172,191`; `Region.js:209,318`; `Calendar.js:17`; `Geometry.js:84`; `TileOverlay.js:25`; `SaveGame.js:23`; `SaveGameAREExtractor.js:34`; `PathFinder.js:665,803` | `IniSpawn.h:52,104,113`; `OccupancyBitmap.h:28,98`; `WorldMap.h:55,93,108,179`; … | one cross-slice family: 18 of 29 `Name (X.h:N)` cites land on the type's doc comment or a same-named constructor instead of the declaration                 |
| W18-S2-05 | P3  | STALE | `plugins/AREImporter/AREImporter.js:443–446`                                                                                                                                                                                                                                | `AREImporter.cpp:1137–1161`                                                       | the wave-17 correction left a self-contradicting sentence ("was stale — the body landed in r1766"), which contradicts `found-issues-archive.md:707`         |

### S3 — Scriptable, dialog, chargen (4 P3) · [report](../../audit-parity-wave18-2026-12-08/03-s3-scriptable.md)

| Id        | Sev | Kind           | Port                                         | Oracle                                  | Finding                                                                                                                                                                                                                                                                                           |
| --------- | --- | -------------- | -------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S3-01 | P3  | STALE          | `core/Scriptable/Actor.js:5471–5477`         | `Actor.cpp:5867–5876`                   | the `checkOnDeath` doc block still calls the method "known divergent", quotes the pre-fix body, cites a row the ledger closed at `r2190`, and withholds its tier marker — while `:5556` goes through the guard                                                                                    |
| W18-S3-02 | P3  | PARITY         | `core/LevelUp.js:344,353,362–375`            | `GUIScripts/LevelUp.py:532–533,545–548` | `reactivateBaseClass` reads `isBG2OrEE` from an `opts` flag its own caller (`boot.js:8176`) never passes, so a BG2 reactivation walks the 8 bg1-only `weapprof` rows and writes `setBase` instead of `ApplyEffect("Proficiency")` — the only one of the five seams there that fails without a log |
| W18-S3-03 | P3  | SILENT-FAILURE | `plugins/CREImporter/CREImporter.js:552–558` | `CREImporter.cpp:2078–2086`             | the APR fold is byte-faithful but upstream's `Log(DEBUG, "Detected creature … uncommon APR")` is dropped — on the **save path** (`boot.js:5948` → `Interface.js:4588`)                                                                                                                            |
| W18-S3-04 | P3  | STALE          | `core/StringMgr.js:18,53`                    | `StringMgr.h:27–38`, `:56–66`           | `StringBlock` cites `:33–43` (struct is 27–38, so the span starts at a constructor and ends in `STRING_FLAGS`); `StringMgr` cites `:55–66` (class is 56–66)                                                                                                                                       |

### S4 — effects, opcodes, items, stores (2 P2, 1 P3) · [report](../../audit-parity-wave18-2026-12-08/04-s4-effects.md)

| Id        | Sev | Kind   | Port                                                                                                                                     | Oracle                                                  | Finding                                                                                                                                                                                                                                                                                                                                                    |
| --------- | --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S4-01 | P2  | PARITY | `plugins/IWDOpcodes/IWDOpcodes.js:1949,2076,2079,2133,2138,2322,2365`                                                                    | `IWDOpcodes.cpp:331,1236,1391–1399,1779–1785,1835–1838` | eight IWD2 effects **clone** the source effect instead of `CreateEffect`, inheriting `Resistance`, `SourceRef` and `PrimaryType`: those `Death`/`Damage`/stat effects **roll magic resistance and become dispellable**, and can be blocked by a `Protection:Spell2(<parent>)`/`Protection:School(N)` upstream's empty `SourceRef`/zero `PrimaryType` skips |
| W18-S4-02 | P2  | DEAD   | `core/Store.js:166,180,251,267` + 12 call sites (`StoreSession.js:174,247,257,358,383,455,569`; `GUIScript.js:3963,3967,4000,4038,4469`) | `Store.cpp:50–77,162–197`                               | conditional stock is always evaluated against a **null shopper**: upstream reads `GetSelectedPCSingle()` from the process-wide `Game`, the port takes it from an injected bag that every caller omits                                                                                                                                                      |
| W18-S4-03 | P3  | PARITY | `core/Spellbook.js:862–893`                                                                                                              | `Spellbook.cpp:1040`, `:1079`                           | `addSpellInfo` never calls `freeSpell`: the spell-cache refcount only rises on every `generateSpellInfo()` — the class r2196 closed for `Inventory.js`, in a file that round never swept                                                                                                                                                                   |

### S5 — GUI, animation, render (2 P2, 7 P3) · [report](../../audit-parity-wave18-2026-12-08/05-s5-gui.md)

| Id        | Sev | Kind                   | Port                                                                                               | Oracle                                                               | Finding                                                                                                                                                                                                                                                                     |
| --------- | --- | ---------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S5-01 | P2  | SILENT-FAILURE         | `core/CharAnimations.js:623,1757`; supplier `boot.js:3449–3458`                                    | `CharAnimations.cpp:396`, `:1463–1471`                               | `services.exists` is unsupplied and `if (!this.services.exists?.(…)) w = 0` fires on `!undefined`: **every `IE_ANI_TWENTYTWO` avatar** (drider, elemental, monk, skeleton, demigorgon) is forced to a 1-handed weapon type; the PST head-turn probe dies at the second site |
| W18-S5-02 | P3  | SILENT-FAILURE         | `core/CharAnimations.js:1701,2169,2245`                                                            | `CharAnimations.cpp:1411,1839,1274`                                  | the same bag also lacks `randomFlip` and `rand`, so three `RandomFlip()`/`RAND(0,8)` draws are constants (PST head-turn always tries `sf2` first, VHR always takes `g18`, 0x0100 always gets cycle 0)                                                                       |
| W18-S5-03 | P2  | DEAD                   | `plugins/GUIScript/GUIScript.js:1355,1595,1602,2469,2593,4152–4155,4491`; bags `boot.js:6063,5749` | `GUIScript.cpp:923–935,1984–2116,2810–2823,2950–3005,4626,6726–6729` | the closed `W17-S5-02` fixed **3 of the 13** lines it cited: 8 names its binding bodies read are still absent, and 4 (`loadSymbol`, `getWorldMap`, `worldMapSeams`, `cache`) exist on no bag — `GemRB.LoadSymbol` is dead for PST `GUIREC.js:352`                           |
| W18-S5-04 | P3  | BUG                    | `plugins/PLTImporter/PLTImporter.js:72`; pin `test/wave17-s5-plt.test.js:50–54`                    | `PLTImporter.cpp:63–66`                                              | the r2195 `ColorKey` is the wrong word: `0x00ff00ff` decodes to r=255 g=0 b=255 **a=0** under `rgba32Bit`, not "green, alpha 0xff"; upstream's value is `green_mask` = `0x0000ff00`, and the new pin asserts the wrong constant                                             |
| W18-S5-05 | P3  | PARITY                 | `plugins/MOSImporter/MOSImporter.js:109–110`                                                       | `MOSImporter.cpp:146–170`                                            | MOS V1's colour key is folded into the decoder (palette alpha replaced by 0/255) where upstream copies `Col[bp].a` and publishes `HasColorKey`/`ColorKey` — the exact sibling of `W17-S5-05`, never applied                                                                 |
| W18-S5-06 | P3  | PARITY                 | `plugins/PVRZImporter/PVRZImporter.js:76–79`                                                       | `PVRZImporter.cpp:37–47`; default `PVRZImporter.h:40`                | `fmtHi` is hard-coded `0` in the little-endian branch, so a non-zero `rawFormat` high half decodes as DXT1/DXT5 where upstream leaves `format = UNSUPPORTED` and refuses                                                                                                    |
| W18-S5-07 | P3  | DEVIATION-UNDOCUMENTED | `plugins/PVRZImporter/PVRZImporter.js:74–75`                                                       | `PVRZImporter.cpp:76–78`                                             | a negative/overflown dimension logs ERROR and continues upstream; the port throws `BinaryFormatError` — a hardening that belongs in `decisions.md`                                                                                                                          |
| W18-S5-08 | P3  | DEAD                   | `core/GUI/ScrollBar.js:42,43,68–70`; writers `TextArea.js:305,796`, `CHUImporter.js:515`           | `core/GUI/ScrollBar.h:32–104`                                        | `textarea`/`setTextarea`/`textareaId` are invented members: four write sites, **zero** read sites in engine or tests                                                                                                                                                        |
| W18-S5-09 | P3  | STALE                  | `core/CharAnimations.js:987,1114,…,2342` (18 sites)                                                | `CharAnimations.cpp` (18 `error("CharAnimation", …)`)                | the log-owner string was renamed to `"CharAnimations"` at 17 of 18 fatal-stance sites, changing the port's own filter key (`:708` still keeps upstream's spelling)                                                                                                          |

### S6 — script layer, GUIScripts (3 P2, 6 P3) · [report](../../audit-parity-wave18-2026-12-08/06-s6-scripts.md)

| Id        | Sev | Kind                   | Port                                                        | Oracle                                                                 | Finding                                                                                                                                                                                                                                                    |
| --------- | --- | ---------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S6-01 | P2  | PARITY                 | `GUIScripts/ActionsWindow.js:1406–1411,1165–1170,1219–1222` | `Spellbook.py:221–223,236–239,312–313`                                 | the `UAW_ALLMAGE` row (Nahal's Reckless Dweomer) runs the generic mask loop with `-1`, so it lists **memorized** spells across 16 books instead of `GetKnownSpells(WIZARD)`, and leaves `Type = -1`: a Wild Mage cannot pick a known-but-unmemorized spell |
| W18-S6-02 | P2  | PARITY                 | `GUIScripts/ActionsWindow.js:1393–1416`                     | `ActionsWindow.py:463–536`                                             | every spell row hardcodes the BG2 book masks with no `isIWD2` arm (upstream's are 255/1280/1535), so on IWD2 the wizard/sorcerer row aggregates books 0–2 and bails to the standard row; `SetupBookSelection` (`:266`) is unported                         |
| W18-S6-03 | P2  | GAP                    | `GUIScripts/ActionsWindow.js:1429–1440` (refusal)           | `ActionsWindow.py:266,360–372,506–525,541–542`; `Spellbook.py:401–460` | four action-bar row families have no port at all: `SetupBookSelection`, `SetupSkillSelection`, the shapes/songs rows, and `Spellbook.SetupModalFeats`/`SelectModalFeat` — logged as a refusal while the engine half is already ported                      |
| W18-S6-04 | P3  | PARITY                 | `GUIScripts/ActionsWindow.js:261–273,321`                   | `ActionsWindow.py:825`                                                 | the stealth toggle plays `act_07` with no channel, so `playSound` falls to the host default preset instead of upstream's `CHAN_HITS` bus                                                                                                                   |
| W18-S6-05 | P3  | STALE                  | `core/GameScript/ScriptTables.js:172–177`                   | `GameScript.cpp:1373–1381,1435–1448,1483–1500,1535–1552`               | the retry-pass comment claims `printFunction` + a number; upstream's `CheckSynonym` is a plain two-string log naming the _link table_, and the neighbouring "couldn't assign" limb prints the masked id where upstream prints the raw value                |
| W18-S6-06 | P3  | PARITY                 | `GUIScripts/iwd2/GUIREC.js:737`                             | `iwd2/GUIREC.py:1286`                                                  | `LEVELS[lucls-1]` loses Python's negative-index wrap (`Levels[-1]` is the wizard level upstream, `undefined` here)                                                                                                                                         |
| W18-S6-07 | P3  | DEVIATION-UNDOCUMENTED | `GUIScripts/GUISTORE.js:284`                                | `GUISTORE.py:1329–1334`                                                | the amount field binds its **Done** action to the purchase (`ControlAction.CustomAction` _is_ the TextEdit's Done/Enter), so Enter confirms the amount where upstream binds nothing                                                                        |
| W18-S6-08 | P3  | GAP                    | _absent_; consumer `boot.js:4071–4080`                      | `GUIScripts/Main.py:56–94`                                             | `Main.FixRaceTable` has no port (no symbol anywhere in `packages/` or `apps/`); `Init` itself is folded correctly                                                                                                                                          |
| W18-S6-09 | P3  | PARITY                 | `GUIScripts/iwd2/GUIREC.js:686–697`                         | `iwd2/GUIREC.py:1475–1484`                                             | the class-level `SetPlayerStat` is nested inside the BAB-table `else` arm, so a missing 2DA silently loses the level write                                                                                                                                 |

## 6. The nine P2s, in detail

1. **`W18-S1-01` — opcode `0x133 Reveal:Tracks` has no tracker.** `fx_reveal_tracks`
   (`FXOpcodes.cpp:7900–7924`) branches on `HasFeature(IWD2_SCRIPTNAME)` and otherwise calls
   `GameControl::SetTracker(target, fx->Parameter1)`. The port reproduces both limbs
   (`handlers.js:3346–3349`) but reads `ctx.getGameControl`, and the `fxctx` literal the handlers spread
   carries no such key; `boot.js:3155` supplies it on `fxServices`, which opcode handlers never see.
   The two `?.` links make the miss invisible. A `Log` on the fill-in path (`boot.js:5126`) exists but
   only fires for keys in its 22-name list.
2. **`W18-S1-02` — IWD2 `421 EntropyShield` never becomes projectile-immune.** Same root cause, second
   seam: `getListFrom2DA` is supplied on `fxServices` (`boot.js:3190`) and defaulted to `() => []` in
   the IWD builder (`IWDOpcodes.js:2583`), so `for (auto pro : *EntropyProjectileList)
target->AddProjectileImmunity(pro)` (`IWDOpcodes.cpp:2525–2528`) is a loop over nothing while the
   rest of the effect applies.
3. **`W18-S4-01` — eight IWD2 effects inherit `Resistance`.** Upstream's `CreateEffect`
   (`EffectQueue.cpp:307–323`) starts from an all-zero `Effect` (`Effect.h:88–117`); the port clones the
   source effect in `applyDamageNearby`, `fx_rod_of_smithing`, `fx_mace_of_disruption`,
   `fx_soul_eater` and `fx_cloak_of_fear`. A probe through the real builder + `EffectQueue` shows the
   created effects carrying `Resistance=1 SourceRef="SPWI123" PrimaryType=3` where `CreateEffect` gives
   zeros — so the effects can be dispelled and can be eaten by a school/spell protection.
4. **`W18-S4-02` — conditional stock is evaluated against nobody.** `Store::IsItemAvailable` reads
   `core->GetGame()->GetSelectedPCSingle()`; the port's `isItemAvailable(item, services = {})` takes the
   shopper from the bag, and **all 12 call sites omit it** — `getRealStockSize()` inside `getItem`'s
   capacity guard (`Store.js:230`), the whole `StoreSession` transaction path and five `GUIScript`
   entry points. Inert on stock BG2:EE (`InfiniteSupply` 0/−1), live on PST-style trigger stock, where
   an item is counted out of the pane and the fill can throw.
5. **`W18-S5-01` — every `IE_ANI_TWENTYTWO` avatar is forced to a 1-handed weapon type.**
   `SetWeaponType` (`CharAnimations.cpp:396`) probes `Exists(BAM, IE_BAM_CLASS_ID, true)` before falling
   back to `w = 0`; the port writes `if (!this.services.exists?.(…)) w = 0` and the bag
   (`boot.js:3449–3458`) has no `exists`, so `!undefined === true` and the fallback **always** fires for
   drider, elemental, monk, skeleton and demigorgon animations. `report-unsupplied-services.mjs` cannot
   see this read shape; the same miss kills the PST head-turn probe (`:1757`).
6. **`W18-S5-03` — the Python bridge still installs bodies whose seams do not exist.** Eight names remain
   (`loadSymbol`, `getWorldMap`, `worldMapSeams`, `cache`, `createView`'s BAM factory and scrollbar
   template, `updateWorldMap`'s argument, `setHotKey`'s owner) — four on no bag at all, four on a
   sibling. `GemRB.LoadSymbol` is therefore dead exactly where PST `GUIREC.js:352` calls it, and
   `GemRB.CreateView` builds controls without the factory and template the facade _does_ carry
   (`boot.js:6133`, `gui-window.js:281`).
7. **`W18-S6-01` — the Wild Mage row lists memorized spells.** `BookType == -1` upstream takes
   `GetKnownSpells(WIZARD)` (`Spellbook.py:221–223`) and resets `Type` to 3 (`:236–239`); the port runs
   the generic mask loop with `-1` (all 16 books, memorized only) and leaves `Type = -1`, so the surge
   choice reads a dead mask.
8. **`W18-S6-02` — IWD2 spell rows are BG2-shaped.** Masks are hardcoded BG2 values with no `isIWD2`
   arm, so on IWD2 the wizard (book 6) and sorcerer (book 5) rows aggregate books 0–2 and fall through
   to the standard row.
9. **`W18-S6-03` — four action-bar row families are absent**, refused with a log at
   `ActionsWindow.js:1429–1440`; the engine-side spell list (`boot.js:4057–4069`) is already ported, so
   the missing half is purely the GUI script.

## 7. Failure families this wave isolates

1. **A seam supplied on the wrong bag** (the P2 cluster): `fxServices` vs `fxctx` (2 rows),
   `CharAnimations.services` vs the bag boot builds (2 rows), the `GemRB.*` install object vs the bag
   its bodies read (1 row), and the store bag nobody passes (1 row). The generic prevention is a
   **context census** — brace-match the object literal a consumer spreads and diff the names it reads
   against the keys the literal carries. S1 built one (`grb-tmp/audit18/s1/`) and it found both P2s; the
   same check applies to `actorServices`, `projectileServices`, `mapServices` and `gameData.services`.
2. **An instrument that cannot see its own class** (3 rows): capitalised-only `NAMED`
   (`check-oracle-cites.mjs:233`), `definitionSpans`' `Name(` requirement (`:169–219`), and
   `report-unsupplied-services.mjs`' missing `services.<name>?.(` shape. Two of the three are one regex
   each — the cheapest rows in this wave.
3. **Cite re-anchoring without re-reading** (6 rows): r2199 moved 637 cites to satisfy the new
   sub-10-line rule; in S2 it landed five grouped cites on `B` (`W18-S2-02`) and two header cites off
   their definitions (`W18-S2-03`), and one earlier "fix" produced a flatly wrong oracle cite
   (`W18-S2-01`). A grouped `A / B` cite needs one range per name.
4. **The fix record drifting from the fix** (4 rows): `W17-S2-07` regressed, `W17-S2-02` half-landed,
   `W17-S5-02` closed on 3 of 13 lines, `W17-S5-05` landed the wrong constant — and two doc blocks
   (`W18-S3-01`) still quote the pre-fix body and cite closed rows.
5. **Python semantics assumed to survive the translation** (3 rows): negative-index wrap
   (`W18-S6-06`), a control action aliasing Enter (`W18-S6-07`), and a write nested one brace deeper
   (`W18-S6-09`).
6. **A host-shaped convenience where upstream logs and continues** (`W18-S5-07`), and **invented
   members** (`W18-S5-08`) — both dead weight with zero readers.

## 8. Wave-17 disposition

Every wave-17 row was re-checked by the slice that owns it (not re-derived from the ledger text):

| Slice | Rows re-checked | Verdict                                                                                                                  |
| ----- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| S1    | 5/5             | all fixed and holding (movie member, `writeGame` gate, `CachePath`, the named-cite instrument, the bounded TLK memo)     |
| S2    | 8/8             | 6 holding · **1 regressed** (`W17-S2-07` → `W18-S2-01`) · **1 half** (`W17-S2-02` → `W18-S2-05`)                         |
| S3    | 4/4             | all fixed; `W17-S3-01`'s doc block left stale (`W18-S3-01`)                                                              |
| S4    | 12/12           | all fixed and holding, including the `defaultTicksPerSec`-as-value and the four effect-ref names                         |
| S5    | spot (3)        | `W17-S5-02` **partial** (3 of 13 lines → `W18-S5-03`) · `W17-S5-05` **wrong constant** (`W18-S5-04`) · `W17-S5-03` holds |
| S6    | spot (6)        | `W17-S6-01/‑02/‑11/‑12/‑13/‑14/‑20` confirmed fixed                                                                      |

## 9. Where the next wave should look (ranked blind spots)

Per-slice §6 lists are the full work list; these are the ten that matter most, in the order the
auditors themselves ranked them:

1. **`core/GUI/GameControl.js` — ~1 900 of 2 943 lines never read by any wave**, `tryToCast` /
   `#tryToCastActor` (`:2600–2715`) first (S5, P1-shaped).
2. **`Actor.PerformAttack`'s dependants and `pcf_*` residue** — the to-hit cluster is now verified, but
   `pcf_ea/reputation/state/extstate/xp/bounce/color/overlayPCF` are landmark-only and
   `levelChangePCFs`' extra `!third` gate is an unreachable-looking divergence (S3).
3. **`GSUtils.js` — ~2 300 of 2 469 lines still unread** (`MoveBetweenAreasCore`, `SpellCore`,
   `AttackCore`, `SetupWishCore`, `PolymorphCopyCore`) (S6).
4. **`Projectile.js` beyond `doStep`/`setup`** (~2 200 lines: payload, `endTravel`, explosion state,
   `setupWall`, `lineTarget`) (S4).
5. **`PathFinder.FindPath`'s body (`:700–974`) and `PathFinderScheduler.js`** — the thread model has
   never been read (S2).
6. **`Interface.js`'s ~2 600 unread lines** (`Init*`/`Load*`, `QuerySlot*`, `GetToken*`,
   `PlayMovie` past the driver call) (S1).
7. **The bitstreams** — `BIKPlayer` + 7 helpers, `MVEPlayer` + 4 decoders, `ACMReader`'s tables/synthesis,
   `vorbisfile`; no decode vector exists for any of them (S1).
8. **`putEffectV1`/`putEffectV2` and the 264-byte effect record** — the only save-corruption surface in
   S3; the round-trip tests feed it a stub `Cre`, never an `Actor`.
9. **`View`/`Window`'s draw + clip stack** (`View.cpp:180–500`) — three waves have stopped at the event
   machine (S5).
10. **`~130 GUI-script bodies`** (`pst/GUIREC` 1 708, `iwd2/Feats` 684, `iwd2/GUISPL` 662,
    `pst/NewLife` 661, `pst/FloatMenuWindow` 746, `DualClass` 853, `Spellbook` 755), plus
    `GUISTORE`'s price law now living in `core/StoreSession.js` (S6).

## 10. What this wave did not do

- **No fix.** All 34 rows are `open` in [`found-issues.md`](../../found-issues.md). Rule 20 is satisfied by
  this file existing first; the fix round is a separate, later round.
- **No data-shaped probes.** `W18-S4-01`'s frequency needs an IWD2 `ITM`/`SPL` census (how often an item
  effect sets `Resistance 1`), `W18-S4-02` needs a PST-style `STO` with `InfiniteSupply > 0`, and
  `W18-S6-01/‑02/‑03` want a booted BG2:EE Wild Mage / IWD2 wizard with an `svc` stub. Each is stated in
  its slice's §6 rather than guessed.
- **No test added.** A verification wave that adds pins would blur whether the pin or the law came
  first; every P2 above is cheap to pin once fixed.
- **No manifest/status change.** Rule 7's `pending` queue is generated into
  [`port-status.md`](../../port-status.md), so editing it here would leave the report stale until the next
  `npm run port:report`; the two `GAP` rows (`W18-S6-03`, `W18-S6-08`) and the three missing-limb rows
  (`W18-S1-01/02`, `W18-S4-02`) should enter the queue in the round that opens the fix work, together
  with that regeneration.

**Coordinator spot-checks** (independent of the slices, all confirmed): `fxctx` lacks
`getGameControl` while `fxServices:3155` has it and `handlers.js:3348` reads the former
(`W18-S1-01`); the `CharAnimations` bag at `boot.js:3449–3458` has no `exists` while
`CharAnimations.js:623` negates it (`W18-S5-01`); every `Store` caller omits the shopper bag
(`W18-S4-02`); `createEffectCopy` vs `CreateEffect` at `IWDOpcodes.js:2135` (`W18-S4-01`);
`BookType == -1` vs `setupSpellIcons(pc, -1, …)` (`W18-S6-01`); `FixRaceTable` absent from
`packages/` and `apps/` (`W18-S6-08`); `ColorKey = 0x00ff00ff` against upstream's `green_mask`
(`W18-S5-04`); and `AreaAnimation.cpp:114/119` really are `Schedule`/blank (`W18-S2-01`).

Probes parked under `grb-tmp/audit18/` (never committed, rule 16): `file-census.mjs`, `freefn-census.mjs`,
`census-links.mjs`, `census-final.mjs`, `api-diff*.mjs`, `control-ids.mjs`, `strrefs.mjs`,
`facade-census.mjs`, `oracle-links.json`, `s1/`, plus S2's `s2-cite-probe.mjs` and `s2-header-cites.mjs`.

## Fix round — r2201 / r2202: all 34 rows closed

Round 1 (`0e3cd067`, r2201) closed the five rows that were pure wiring: the `fxctx` fill-in gained
`getGameControl`/`getListFrom2DA`/`getEffect` (`W18-S1-01`, `W18-S1-02`), the `CharAnimations` bag
gained `exists`/`randomFlip`/`rand` (`W18-S5-01`, `W18-S5-02`), and every `Store` stock read hands a
shopper bag (`W18-S4-02`) — each with a census test (`wave18-seam-census.test.js`,
`wave18-store-shopper.test.js`) so the family cannot come back.

Round 2 (r2202) closed the remaining 29 (5 P2, 24 P3) across four fixer slices plus the
coordinator's facade work. Every fix was red-checked (revert the patch, confirm the pin fails) and
every cite was re-read against the blob while fixing. Three of this report's own numbers were
corrected in the process and the ledger rows carry the corrections:

- `W18-S5-09` — the singular owner string has **18** upstream sites (`CharAnimations.cpp`), not 17;
  the port now matches at all of them (`r1858`/`r1859` pins updated with the reason).
- `W18-S2-04` — the `Name (X.h:N)` family is **22** sites, not the 18 counted here; all 22 are
  re-anchored, and `check-oracle-cites`'s `definitionSpans` now recognises `struct`/`class`/`union`
  declarations so the family is gated.
- `W18-S2-01` — the two `AreaAnimation` ERROR logs are `:55`/`:61`; `:54`/`:60` are the `if` lines
  above them (the port's per-site cites were already right; the note is now too).

One row is a **kept** deviation rather than a match: `W18-S5-07` (PVRZ negative/overflown dimension)
refuses where upstream logs and continues, because continuing feeds `0xFFFFFFFF` into an allocation
(rule 21). The reason is in `decisions.md` and cited in the code.

Round 2 also produced the in-process memory caps described in `decisions.md` (2026-12-08):
`scripts/test-assert-bounds.mjs`, the `GRB_MEM_GUARDED` preflight in `scripts/test-env.mjs`, the
`GRB_TEST_MEM_HARD_MB` sampler in `scripts/test-memory-probe.mjs`, and the adaptive cadence in
`scripts/mem-guard.mjs`. The trigger was a genuine finding of this round's own fixing: a stale pin
(`bar.textarea`) compared `undefined` with a `TextArea`, and node's failure message for that
comparison grew two unguarded runs to **75 GB** and **120 GB**.
