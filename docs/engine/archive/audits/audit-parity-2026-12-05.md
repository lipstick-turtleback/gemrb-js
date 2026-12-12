# Parity verification wave 13 — the port vs the GemRB oracle (2026-12-05)

Owner request: a full 1:1 port-parity verification run by six independent auditors, with a
detailed report of **missed files / methods / functionality** and of **other bugs and issues**.
This file is the consolidated record; the six per-slice reports hold the evidence
(`docs/engine/archive/audits/audit-parity-2026-12-05/`), and the per-row ledger entries are in
[`found-issues.md`](../../found-issues.md).

Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`.
Branch: `truthfulness-sweep`. **No engine, test or ledger file was modified by this wave** —
it is a verification wave; fixes are scoped in [§8](#8-recommended-fix-order).

**Fix status (updated as work lands): closed.** All **97** rows are fixed and archived, in the batch
order of [§8](#8-recommended-fix-order) — the P0 `S3-01` and the three P1s first (r1709–r1712), then
the P2 and P3 batches through r1746 (the movie plugins, `S1-08`). Each row lives verbatim with its
fix, its pinning test and its commit in [`found-issues-archive.md`](../../found-issues-archive.md);
`found-issues.md` carries no wave-13 row. The table in §5 and the per-slice reports stay as the
audit snapshot, so a row's claim should be read there and its outcome in the archive.

## 1. Verdict

**The ported machinery is essentially complete; the record of it is not truthful everywhere.**

- Every one of the 132 GemRB `core/**/*.cpp` files has a same-named engine module
  (`0` missed files at this level), 46 of the 47 upstream plugin directories exist (`Tracy`, a
  profiler, is the only absentee, and no engine plugin directory lacks an upstream counterpart),
  and the opcode set is fully bound (the ledger's 324/324 BG2 opcodes; S4 verified the whole
  registration surface: 375 FX + 113 IWD + 25 PST names, zero missing, zero invented).
- Method-name coverage is **98.0 %** once the three GameScript link-table files are excluded
  (2377 upstream definitions, 48 names absent — each classified below); inside those three the
  right census is the registered-name census, which S6 found **exact**: 629 actions / 426 triggers /
  139 object selectors / 14 IDS targets, zero missing names, zero flag mismatches.
- **97 findings: 1 P0 · 3 P1 · 21 P2 · 72 P3.** The dominant class is **truthfulness debt, not
  missing behavior**: `STALE` 32 (wrong cites, stale docs, self-contradicting ledger rows) and
  `DEVIATION-UNDOCUMENTED` 14 together are 47 % of all findings.
- Real missing machinery is concentrated and small: the BG2:EE user-profile source arm, 12 members
  of the canvas `Video` contract, `terrain.2da` never consulted, 95 Python-facing `GemRB` bindings,
  `PrepareSpontaneousCast`, the ARE tiled-object writer, `STORV9.0`, the BAM deferred-RLE branch,
  the font glyph atlas, movies (declared), and the IWD2 `PCStats` layout (declared).
- The single largest **residual risk** is not a finding: ~250 of `Actor.js`'s ~297 methods were
  censused, not read (S3 §5). The combat/stat surface deserves a dedicated second pass.

## 2. Method

Six auditors ran in parallel on disjoint, directory-level scopes, each following one shared brief
(`grb-tmp/audit/BRIEF.md`, reproduced in §2.1) and the project's own recheck method
([`parity-recheck-plan.md`](../../parity-recheck-plan.md) §2–§4). Scopes:

| Slice | Scope                                                                                                                                                                          | Report                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| S1    | engine spine: `Interface`, `Core`, globals, timers, resources/streams/strings/video, audio, `boot.js`, media + archive plugins, `packages/platform-{node,web}`, `packages/sdl` | [01-spine-platform.md](../../audit-parity-2026-12-05/01-spine-platform.md)                         |
| S2    | `Game`, `Map`, world map, persistence, area/map formats, pathfinding, spawns                                                                                                   | [02-map-campaign-persistence.md](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)     |
| S3    | `Scriptable/*` (Actor 11 k loc, Scriptable, Movable, entities), dialog/display/journal, DLG                                                                                    | [03-scriptable-entities-dialog.md](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S4    | effects & opcodes, rules/tables, items/inventory/stores, spellbooks, projectiles, chargen, importers                                                                           | [04-rules-effects-items-spells.md](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S5    | GUI engine (controls/windows/fonts/events), animation & render law, CHU/BAM/PLT/TTF, GUIScript bridge                                                                          | [05-gui-render-animation.md](../../audit-parity-2026-12-05/05-gui-render-animation.md)             |
| S6    | the scripting layer: BCS links, `ScriptEngine`, and all 82 `GUIScripts`                                                                                                        | [06-script-layer-guiscripts.md](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)       |

### 2.1 Per-slice method (the shared brief, in brief)

Per file, in order: (1) inventory against the oracle (missing file / missing method / invented
export / registration-name diff); (2) cite check (`scripts/check-oracle-cites.mjs` plus a hand
check that the cited lines say what the comment claims); (3) deep read of the largest and
least-audited files, branch by branch; (4) the sentence-level trap families from
[`lessons-learned.md`](../../lessons-learned.md) (signed vs unsigned reads, `| 0` vs `>>> 0`,
`Math.imul`, sentinels, iterator off-by-one, silent catches, unbounded loops/caches, host
vocabulary, unresolved promises); (5) a row per finding with severity, kind, port location, oracle
cite, evidence and confidence. Classification vocabulary is the plan's (`PARITY`, `QUIRK`,
`DEVIATION`, `DEAD`, `GAP`, `STALE`). Files that were not read are named as `mechanical only`
rather than declared clean.

Depth is stated honestly per slice: **S1** deep-read 18 files and census-checked the rest (73-row
coverage table); **S2** deep-read the whole boot/gameplay spine it owns; **S3** deep-read 12 of its
13 files and _censused_ `Actor.js` (297-method census + targeted deep read of the stat/damage core);
**S4** deep-read 8 files, medium 8, mechanical 5; **S5** deep-read 14, mechanical + targeted on 10
(including `GameControl.js` and `CharAnimations.js`); **S6** read 7 files line-by-line, ran exact
name-table censuses over the rest, and function-checked 20 of the 82 `GUIScripts` bodies.

## 3. Gate baseline and whole-engine mechanical evidence

Run by the coordinator before the slices reported (working tree at `9b7bc138`):

| Gate                                                           | Result                                                                                                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm test` (BG2:EE real data, 4 GiB tree guard, concurrency 4) | **5828 passed, 0 failed, 211 skipped** · 67 s · peak tree RSS 2.14 GiB                                                  |
| `scripts/check-oracle-cites.mjs`                               | 16 303 cites, **no stale ranges**                                                                                       |
| `scripts/engine-purity.mjs`                                    | 0 errors, 0 host-vocabulary warnings, 437 files                                                                         |
| `scripts/port-methods.mjs --audit`                             | 1015/1015 methods present — but only over the 21 class-based _partial_ ledger files, so it is not a whole-engine census |

Whole-engine censuses run for this wave (scripts in `grb-tmp/audit/`, not committed):

| Census                                           | Result                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Oracle `core/*.cpp` → same-named engine module   | 132 / 132 present, **0 missing**                                                                                                                                                                                                                                     |
| Plugin directories                               | 47 upstream, 46 ported (only `Tracy` absent); no port-only plugin dir                                                                                                                                                                                                |
| `includes/*.h`                                   | 41 upstream, 17 ported; the 24 others are C++ plumbing whose content lives in `ie_types.js`, `RGBAColor.js`, `BucketPriorityQueue.js`, `Streams/*`, `includes/fmt/*`                                                                                                 |
| `GUIScripts/*.py`                                | 208 upstream, **50 with no JS counterpart** (§6.1)                                                                                                                                                                                                                   |
| Method names, whole `core`                       | 3404 definitions → 2331 present as-written (68.5 %); **excluding** the 3 link-table files **2377/2329 = 98.0 %**, 48 absent (all classified in §7.2)                                                                                                                 |
| Exported symbol cite coverage                    | 2386 exports; **508 (21 %) carry no `File.cpp:NNNN` cite** within ±6 lines — concentrated in `Interface.js` (74/251), `ActionsWindow.js` (21/33), `Spellbook.js` (18/37), `OGGReader/vorbisfile.js` (13/13, third-party), `MainLogger.js` (12/15), `boot.js` (11/16) |
| Empty `catch {}` blocks                          | **0** in 437 files (rule 12's mechanical half is clean)                                                                                                                                                                                                              |
| Unconditional loops (`while(true)` / `for(;;)`)  | 17 in 13 files — each owning slice proved termination or filed it (`Map.js` 3, `TextContainer.js` 2, `2DAImporter.js` 2, …)                                                                                                                                          |
| Engine modules never named in any test           | 38 files / 436 lines: all but `core/ResourceMgr.js` are 8-line metadata-only placeholders with a documented `Readiness: seam                                                                                                                                         | replaced` |
| Engine modules never directly imported by a test | 134 / 437 (16 475 lines) — mostly GUIScripts reached transitively via `boot.js`; the direct-import census is a proxy, not proof of untested behavior                                                                                                                 |

## 4. Findings at a glance

| slice   | scope                                    | P0    | P1    | P2     | P3     | total  |
| ------- | ---------------------------------------- | ----- | ----- | ------ | ------ | ------ |
| S1      | spine, boot, platform, media             | 0     | 2     | 3      | 16     | **21** |
| S2      | game/map/persistence/formats             | 0     | 1     | 5      | 12     | **18** |
| S3      | scriptable entities, dialog/display      | 1     | 0     | 5      | 9      | **15** |
| S4      | effects, rules, items, spells, importers | 0     | 0     | 1      | 14     | **15** |
| S5      | GUI, fonts, animation/render             | 0     | 0     | 4      | 15     | **19** |
| S6      | script layer, GUIScripts                 | 0     | 0     | 3      | 6      | **9**  |
| **all** |                                          | **1** | **3** | **21** | **72** | **97** |

| kind                     | count | reading                                                                                    |
| ------------------------ | ----- | ------------------------------------------------------------------------------------------ |
| `STALE`                  | 32    | cites/docs/ledger rows that no longer describe the code — the biggest single defect family |
| `BUG`                    | 22    | behavioral divergences, nearly all edge/rare path                                          |
| `DEVIATION-UNDOCUMENTED` | 14    | real deviations with no `decisions.md` entry (rule 1 violation)                            |
| `MISSING-FEATURE`        | 8     | upstream functionality with no port anchor                                                 |
| `MISSING-METHOD`         | 6     | named upstream methods with no JS body                                                     |
| `SILENT-FAILURE`         | 6     | a refusal/default that logs nothing (rule 12)                                              |
| `TEST-GAP`               | 3     | a law with no pin, so it can regress silently                                              |
| `MISSING-FILE`           | 2     | movie players (declared) and the null audio driver                                         |
| `HOST-LEAK`              | 2     | host vocabulary or a dead host seam                                                        |
| `LOOP-OOM`               | 1     | unbounded memo maps                                                                        |
| `QUIRK`                  | 1     | an upstream quirk the port "fixed" without recording it                                    |

## 5. Master findings table

Every row links to the slice that carries the quoted upstream code, the grep/script evidence and
the suggested fix. Severity: **P0** boot/unplayable · **P1** wrong gameplay result on the BG2:EE
path · **P2** rare path or doc/cite drift · **P3** future-game gap, cosmetic, housekeeping.

| id    | sev | kind                   | port location                                                                              | oracle                                                       | finding                                                                                                                                                                                                                      | slice                                                                |
| ----- | --- | ---------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| S3-01 | P0  | BUG                    | packages/engine/src/core/DisplayMessage.js:314–317                                         | core/DisplayMessage.cpp:194–198                              | `DisplayMessage.displayStringRef` never resolves a `GUIColors` index, so `format()` calls `color.packed()` on a number                                                                                                       | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S1-11 | P1  | MISSING-FEATURE        | core/Interface.js:2362–2380                                                                | core/Interface.cpp:208–253 (AddGameOverrides(true, config))… | `AddGameOverrides(home=true)` (the EE user-profile arm) is almost entirely missing, and its one hook no host supplies                                                                                                        | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-14 | P1  | MISSING-METHOD         | packages/platform-web/src/canvas-video.js                                                  | core/Video/Video.h:118,134,140,142,144,146,162–165,198 (all… | `createCanvasVideo` is not a conforming `Video` driver: 12 contract members missing, two of them on the live drawing path                                                                                                    | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S2-12 | P1  | BUG                    | core/Searchmap.js:120–138 (+ core/Video/AreaView.js:509)                                   | plugins/AREImporter/AREImporter.cpp:89–111,250; unhardcoded… | `terrain.2da` is never consulted; the built-in table disagrees with it                                                                                                                                                       | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S1-01 | P2  | MISSING-METHOD         | core/Interface.js:4435                                                                     | core/Interface.cpp:676–699 (:678–679 the two cursor statics… | `destroyInterface` omits two `~Interface` resets: `Spellbook::ReleaseMemory` and the two `WindowManager` cursor statics                                                                                                      | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-13 | P2  | BUG                    | plugins/SDLAudio/SDLAudio.js:58                                                            | plugins/SDLAudio/SDLAudio.cpp:27                             | `SetChannelPosition` truncates the angle before dividing by π (spatial audio off by up to 1°)                                                                                                                                | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-15 | P2  | MISSING-METHOD         | core/Interface.js:772                                                                      | core/Interface.cpp:1083–1092 (InitVideo), :1095–1105 (InitA… | `initVideo`/`initAudio` are dead laws: `bootEngine` hand-rolls a weaker version                                                                                                                                              | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S2-01 | P2  | BUG                    | plugins/MOSImporter/MOSImporter.js:88                                                      | plugins/MOSImporter/MOSImporter.cpp:120–170                  | MOS V1 block palettes are channel-swapped                                                                                                                                                                                    | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-02 | P2  | BUG                    | plugins/AREImporter/AREImporter.js:232–236; plugins/AREImporter/AREFormat.js:118,177       | AREImporter.cpp:301–320,1482                                 | `AreaDifficulty` is 1 for ARE V1.0 areas                                                                                                                                                                                     | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-04 | P2  | BUG                    | plugins/AREImporter/AREImporter.js:417                                                     | plugins/AREImporter/AREImporter.cpp:1170                     | an empty area dialog does not clear the CRE dialog                                                                                                                                                                           | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-08 | P2  | STALE                  | docs/engine/specs/map-load-referee.md §A                                                   | AREImporter.cpp:1475–1636, Map.js:266–353,273                | `map-load-referee.md` §A is stale                                                                                                                                                                                            | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-18 | P2  | STALE                  | core/Game.js (16 doc-comments), core/Map.js (11), core/Region.js, core/PathFinder.js       | the named functions they cite                                | doc-comment line numbers were written against an older oracle snapshot                                                                                                                                                       | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S3-02 | P2  | MISSING-FEATURE        | packages/engine/src/core/Scriptable/Actor.js:3242–3256                                     | core/Scriptable/Actor.cpp:5080–5136                          | `Actor::SetMap`'s first-area block drops `ApplyFeats()` and `ApplyExtraSettings()`; the JS comment asserts a `third` gate that upstream does not have                                                                        | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-03 | P2  | STALE                  | packages/engine/src/core/Scriptable/Actor.js                                               |                                                              | 27 cites in `Actor.js` (lines 1437–2541) point at the wrong `Actor.cpp` limbs                                                                                                                                                | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-05 | P2  | STALE                  | DisplayMessage.js:193                                                                      |                                                              | all eight `DisplayMessage.cpp` cites in `DisplayMessage.js` are shifted by 4–14 lines                                                                                                                                        | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-09 | P2  | STALE                  | port-manifest.json entry target: packages/engine/src/core/Scriptable/Actor.js              |                                                              | the manifest claims `Actor.js` is simultaneously `partial 68%` (active) and `verified 100%` (done)                                                                                                                           | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-10 | P2  | STALE                  | packages/engine/src/core/Journal.js                                                        |                                                              | `core/Journal.js` has no manifest entry in any of the three ledger files                                                                                                                                                     | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S4-10 | P2  | DEVIATION-UNDOCUMENTED | plugins/ITMImporter/ITMImporter.js:472 (thac0Bonus: ms.readWordSigned())                   | core/Item.h:135 + core/Scriptable/Actor.cpp:6994             | The port reads the ITM extended header's THAC0Bonus signed; upstream declares it ieWord THAC0Bonus = 0 (unsigned) and consumes it as int THAC0Bonus = hittingheader->THAC0Bonus + wi.launcherTHAC0Bonus; negated only when … | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S5-01 | P2  | MISSING-FEATURE        | plugins/GUIScript/GUIScript.js, boot.js:5177–5495 (guiScriptSvc), boot.js:5712+ (guiScrip… | plugins/GUIScript/GUIScript.cpp:12811–13136                  | 95 of 278 Python-facing bindings have no counterpart                                                                                                                                                                         | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-02 | P2  | DEVIATION-UNDOCUMENTED | same as S5-01                                                                              | same                                                         | no recorded deviation for the Python-GUI replacement                                                                                                                                                                         | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-03 | P2  | STALE                  | port-manifest.done.json GUIScript entry ("loc":13588,"functions":13,"kind":"replaced","st… | —                                                            | ledger row for GUIScript.cpp is stale and self-contradictory                                                                                                                                                                 | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-08 | P2  | DEVIATION-UNDOCUMENTED | core/GUI/TextSystem/TextContainer.js:205–212                                               | TextContainer.cpp:199–214                                    | exclusion zones: port jumps rows upstream leaves blank                                                                                                                                                                       | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S6-01 | P2  | BUG                    | core/GameScript/StatTriggerLinks.js:1431-1444                                              | core/GameScript/GameScript.cpp:187, core/GameScript/Trigger… | hasinnateability is bound to a JS copy of HasInnateAbility, a function upstream never registers: the trigger table binds the name to GameScript::HaveSpell with the comment "these must be the same". Behaviour delta: the … | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-03 | P2  | BUG                    | core/GameScript/GSUtils.js:2016                                                            | core/GameScript/GSUtils.cpp:2521-2524                        | AddXPCore's XP message reuses the display seam in single-argument form, which the host special-cases into the literal string Experience: <strref>; upstream resolves the strref through the TLK and prints it with GUIColor… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-05 | P2  | MISSING-FEATURE        | GUIScripts/ActionsWindow.js:1090-1107                                                      | plugins/GUIScript/GUIScript.cpp:11148-11172, GUIScripts/Act… | The BG2:EE shift-cast / spontaneous casting path is missing: GemRB.PrepareSpontaneousCast has no engine implementation, so a shift-click on a spell button falls back to a plain SpellPressed. Upstream depletes the memori… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S1-02 | P3  | STALE                  | core/Streams/Encryption.js:27–30                                                           | core/Streams/DataStream.cpp:19–39, plugins/IDSImporter/IDSI… | `core/Streams/Encryption.js` header describes a decryption policy the code no longer uses                                                                                                                                    | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-03 | P3  | SILENT-FAILURE         | core/Streams/SlicedStream.js:78–92                                                         | core/Streams/SlicedStream.cpp:82–99                          | `sliceStream` turns a failed parent read into a silently short `MemoryStream`                                                                                                                                                | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-04 | P3  | BUG                    | core/LRUCache.js:40                                                                        | core/LRUCache.h + core/Audio/BufferCache.h:32                | the generic `LRUCache` is dead and its one upstream user is a hand-written duplicate                                                                                                                                         | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-05 | P3  | BUG                    | core/InterfaceConfig.js:329–335                                                            | core/InterfaceConfig.cpp:35–40                               | `sanityCheck` throws where upstream logs and continues                                                                                                                                                                       | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-06 | P3  | SILENT-FAILURE         | core/InterfaceConfig.js:198–232                                                            | core/InterfaceConfig.cpp:249–281 (Log(WARNING, "Interface",… | `loadFromDictionary` drops upstream's `Invalid GamePath` warning                                                                                                                                                             | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-07 | P3  | HOST-LEAK              | core/MoviePlayer.js:120                                                                    | core/MoviePlayer.cpp:102–126 (steady_clock::now, std::this_… | `MoviePlayer`'s `getMicroseconds` seam is supplied by no host (latent frozen-clock law)                                                                                                                                      | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-08 | P3  | MISSING-FILE           | plugins/BIKPlayer/*.js                                                                     | plugins/BIKPlayer/BIKPlayer.cpp (1468 lines) + GetBitContex… | movies: BIK/MVE/VLC players are metadata-only stubs, so `PlayMovie` cannot play anything                                                                                                                                     | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-09 | P3  | MISSING-FILE           | plugins/NullSound/NullSound.js                                                             | plugins/NullSound/NullSound.cpp:11–24 (CreatePlaybackSource… | `plugins/NullSound` (the SDL `"none"` audio driver) has no counterpart; the port uses a null driver                                                                                                                          | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-10 | P3  | DEVIATION-UNDOCUMENTED | core/Streams/MemoryStream.js:41–46                                                         | core/Streams/MemoryStream.cpp:25–30                          | `MemoryStream.clone()` copies the encryption/big-endian flags upstream drops                                                                                                                                                 | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-12 | P3  | STALE                  | core/ResourceMgr.js:14–17                                                                  | n/a (AGENTS rule 4: "The former @grb/core package has been … | three in-scope comments still describe the deleted `@grb/core` package as live                                                                                                                                               | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-16 | P3  | DEVIATION-UNDOCUMENTED | plugins/WAVReader/WAVReader.js:172–198                                                     | plugins/WAVReader/WAVReader.cpp:81–110                       | WAV `ReadSamplesIntoChannels` returns a different frame count than upstream (undocumented fix)                                                                                                                               | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-17 | P3  | MISSING-FEATURE        | core/Logging/Logging.js                                                                    | core/Logging/Logging.cpp:98–118 (addGemRBLog, registered PL… | no `GemRB.log` writer: upstream always attaches one                                                                                                                                                                          | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-18 | P3  | BUG                    | core/Interface.js:4322–4340                                                                | core/Interface.cpp:1029–1039 (the loop's time is assigned *… | `mainLoopFrame` sweeps timers with the _current_ clock; `Interface::Main` uses the sample from the previous frame                                                                                                            | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-19 | P3  | LOOP-OOM               | boot.js:1058–1105                                                                          | n/a — the port-invented cache layer                          | resource-cache memo maps have no bound (each entry bounded by content, not by count)                                                                                                                                         | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-20 | P3  | SILENT-FAILURE         | boot.js:3177                                                                               | n/a (adapter contract): openSync is documented to _throw_ E… | one uncaught `filesystem.openSync` on the music path can abort a track load                                                                                                                                                  | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S1-21 | P3  | HOST-LEAK              | core/Video/AreaView.js:34                                                                  | AGENTS rule 14 ("must not reference, assume, or even mentio… | browser vocabulary inside `core/`: the raster buffer is called `canvas`                                                                                                                                                      | [S1](../../audit-parity-2026-12-05/01-spine-platform.md)             |
| S2-03 | P3  | BUG                    | core/Map.js:296; plugins/AREImporter/AREFormat.js:165                                      | AREImporter.cpp:292,1481                                     | ARE `LastSave` is decoded and dropped                                                                                                                                                                                        | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-05 | P3  | DEVIATION-UNDOCUMENTED | plugins/AREImporter/AREImporter.js:330,525                                                 | AREImporter.cpp:928–960; core/TileMap.cpp:54–65              | ARE doors lose their WED indices / `closedIndex`                                                                                                                                                                             | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-06 | P3  | BUG                    | plugins/AREImporter/AREImporter.js:404                                                     | AREImporter.cpp:1128–1132                                    | ignoredFields.origScriptName is never stored under AF_NAME_OVERRIDE; a save loses the CRE's original scripting name                                                                                                          | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-07 | P3  | BUG                    | plugins/AREImporter/AREImporter.js:415                                                     | AREImporter.cpp:1163–1166                                    | ignoredFields.altName is stored only when non-empty; upstream stores it unconditionally for AREVersion::V1_0                                                                                                                 | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-09 | P3  | QUIRK                  | plugins/WMPImporter/WMPImporter.js:56–64                                                   | WMPImporter.cpp:96–100                                       | WMP dual-stream offset quirk not reproduced                                                                                                                                                                                  | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-10 | P3  | BUG                    | plugins/TISImporter/TISImporter.js:200–215                                                 | TISImporter.cpp:147–166                                      | TIS corrupt-tile error repeats per tile                                                                                                                                                                                      | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-11 | P3  | BUG                    | plugins/WEDImporter/WEDImporter.js:385                                                     | WEDImporter.cpp:302–346                                      | 4-vertex HOVER wall polygon dropped                                                                                                                                                                                          | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-13 | P3  | MISSING-FEATURE        | plugins/AREImporter/AREImporter.js:539 (exportArea)                                        | AREImporter.cpp:1790–1792,2493–2511                          | ARE writer omits tiled objects                                                                                                                                                                                               | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-14 | P3  | STALE                  | docs/engine/specs/feature-audit.md:319                                                     | AREImporter.cpp:970–983,795–798; Map.js:800                  | the row claims door scripts "remain unslotted", infopoint scripts are "data-only" and containers "do not run a script slot", and links to the archived packages/sim/src/…; all four ARE implemented                          | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-15 | P3  | STALE                  | plugins/AREImporter/AREFormat.js:508                                                       | AREImporter.cpp:970–983                                      | the comment calls the empty-open/close-sound default fallback "unported"; AREImporter.js:361–366 implements it                                                                                                               | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-16 | P3  | DEVIATION-UNDOCUMENTED | core/Game.js:411, :902,:936,:967                                                           | Game.cpp:685–715,1429–1513,1920–2025                         | two port additions lack a decisions entry                                                                                                                                                                                    | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S2-17 | P3  | MISSING-FEATURE        | plugins/GAMImporter/GAMImporter.js:823–831                                                 | GAMImporter.cpp:357–421                                      | IWD2/GemRB GAM `PCStats` layout unported                                                                                                                                                                                     | [S2](../../audit-parity-2026-12-05/02-map-campaign-persistence.md)   |
| S3-04 | P3  | STALE                  | Actor.js:1436–1437                                                                         | Actor::ForceScriptCheck is Actor.cpp:8390–8400. Actor.cpp:1… | `Actor.js` carries two consecutive doc comments for `forceScriptCheck`, the second stale and stamped "verified"                                                                                                              | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-06 | P3  | STALE                  | OverHeadText.js:235                                                                        | void OverHeadText::FixPos                                    | `OverHeadText.js` cites `FixPos`/`GetHeightOffset` twelve lines past their real positions                                                                                                                                    | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-07 | P3  | STALE                  | packages/engine/src/core/Scriptable/Scriptable.js:642.                                     | Scriptable.cpp:577 is void Scriptable::LeftDialog            | `Scriptable.js:642` cites `LeftDialog` at `Scriptable.cpp:1338–1341`, the real position is `:577–580`                                                                                                                        | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-08 | P3  | STALE                  | packages/engine/src/plugins/DLGImporter/DLGImporter.js:79                                  | plugins/DLGImporter/DLGImporter.cpp:18:                      | `DLGImporter.js` cites the signature check at line 92, it is line 18                                                                                                                                                         | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-11 | P3  | MISSING-METHOD         | packages/engine/src/core/Scriptable/CombatInfo.js                                          | core/Scriptable/CombatInfo.cpp:172–182                       | `ArmorClass::dump` and `ToHitStats::dump` are not ported                                                                                                                                                                     | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-12 | P3  | SILENT-FAILURE         | packages/engine/src/core/Scriptable/PCStatStruct.js:180                                    | core/Scriptable/PCStatStruct.cpp:118–119                     | `PCStatsStruct.initQuickSlot`'s default arm dropped upstream's `Log(DEBUG)` and kept only a comment                                                                                                                          | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-13 | P3  | DEVIATION-UNDOCUMENTED | packages/engine/src/core/Scriptable/PCStatStruct.js:236–245                                | PCStatStruct.cpp:151–152 — default: error                    | `PCStatsStruct.getSlotAndIndex`'s invalid-slot arm logs and then returns `undefined` values where upstream is `[[noreturn]]`                                                                                                 | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-15 | P3  | TEST-GAP               | packages/engine/test/rest-interrupt.test.js:65                                             |                                                              | the message-window display path is never exercised against the real `DisplayMessage`                                                                                                                                         | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S3-16 | P3  | DEVIATION-UNDOCUMENTED | packages/engine/src/core/Journal.js:86                                                     | core/Game.cpp:1029 —                                         | `Journal.addJournalEntry` grew a sixth `entryChapter` parameter that upstream does not have                                                                                                                                  | [S3](../../audit-parity-2026-12-05/03-scriptable-entities-dialog.md) |
| S4-01 | P3  | STALE                  | core/EffectQueue.js:611,623,633,646,655,986,1515                                           | core/EffectQueue.cpp                                         | Seven cites point at the wrong line: RollDispelChance cites :2167–2183, function is at 1713; DispelEffects cites :2185–2198, actual 1697; AffectAllInRange cites :2200–2224, actual 2307; GetSavedEffectsCount cites :2226–… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-02 | P3  | STALE                  | core/GameData.js:1151,1360,1734,1743                                                       | core/GameData.cpp, .h                                        | getColor cites GetColor (GameData.cpp:1010–1017) — actual 564–571; modifyColor cites ModifyColor (:1019–1022) — actual 573–577; preloadColors cites PreloadColors (:999–1008) — actual 554–562; getSpecialSpells cites GetS… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-03 | P3  | STALE                  | core/Inventory.js:394                                                                      | core/Interface.cpp                                           | // Interface::CheckItemType (Interface.cpp:3011–3014) — the function is at 3019.                                                                                                                                             | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-04 | P3  | STALE                  | core/Item.js:257                                                                           | core/Item.h                                                  | GetWieldedGradient (Item.h:189–192) — declaration is at Item.h:224.                                                                                                                                                          | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-05 | P3  | STALE                  | core/Spellbook.js:484,928                                                                  | core/Spellbook.cpp                                           | DepleteLevel (Spellbook.cpp:838–848) — actual 894; SetCustomSpellInfo (:1077–1098) — actual 1082.                                                                                                                            | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-06 | P3  | STALE                  | core/Projectile.js:191,203,212; core/ProjectileServer.js:32                                | core/Projectile.h, core/Interface.cpp, core/ProjectileServe… | ProHeights (Projectile.h:14–20) — enum is at 35; ProjectileState (:22–31) — actual 43; Interface::Setup (Interface.cpp:322) — no such function exists (only SetupLoadGame at 2500; Interface.cpp:322 is inside Interface::I… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-07 | P3  | STALE                  | core/CharGen.js:10,59,436                                                                  | core/Scriptable/Actor.cpp                                    | Three cites send InitActorTables to Actor.cpp:1977–2060 (twice) and Actor.cpp:1676–1768; the function is defined once, at 1654 (forward-declared at 170, called at 274). Two different ranges for one function is itself th… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-08 | P3  | STALE                  | core/Effect.js:255; core/GameData.js:1484                                                  | core/Effect.cpp                                              | HasDuration (Effect.cpp:142–155) — actual 135–144. Separately core/GameData.js:1484 holds an orphaned JSDoc block (GetItemUse (GameData.cpp:962–993) …) immediately above resolveTableValue, while getItemUse() itself (Gam… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-09 | P3  | BUG                    | core/EffectQueue.js:1225–1232                                                              | core/EffectQueue.cpp:1242–1245                               | The Protection:String display guard adds a second, invented condition: !s.hasEffectWithParamPair(target, fx.Parameter1, 0). Upstream suppresses the effect-name line only when target->fxqueue.HasEffectWithParamPair(fx_pr… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-11 | P3  | BUG                    | plugins/ITMImporter/ITMImporter.js:493                                                     | plugins/ITMImporter/ITMImporter.cpp:243–250,279              | Upstream reads the ext header's projectile-type byte into an ieWord local whose high byte is never initialised (ieWord ProjectileType; str->Read(&ProjectileType, 1);), then uses it in the BG1 "practicing arrows" hack pq… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-12 | P3  | MISSING-FEATURE        | plugins/STOImporter/STOImporter.js:66–70                                                   | plugins/STOImporter/STOImporter.cpp:30–32,92–99              | STORV9.0 (IWD/IWD2 stores, with the Capacity dword + 80-byte unknown3 block) is rejected outright; only STORV1.0, STORV1.1 and STORV0.0 parse. The code comment states the deferral ("STORV9.0 (IWD) has a different header… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-13 | P3  | STALE                  | plugins/EFFImporter/EFFImporter.js:20–22,36–38,110                                         | plugins/EFFImporter/EFFImporter.cpp                          | Three JSDoc/const claims are wrong: (a) the record doc says resource @20 … (upper-cased ResRef) but readRTrimString preserves case (DataStream.h:36 = ReadRTrimString), and the port's own reader preserves it; (b) "Standa… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-14 | P3  | BUG                    | core/Spellbook.js:663–672                                                                  | core/Spellbook.cpp:660–676                                   | bonusSpells adds bonuses[i] for i < getSpellLevelCount(type) with no length check. Upstream asserts level <= bonuses.size() (debug-only; release reads out of bounds). In JS a row narrower than the book's level count yie… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S4-15 | P3  | STALE                  | core/GameData.js:1484–1517                                                                 | core/GameData.cpp:962–993                                    | The GetItemUse JSDoc block is attached to resolveTableValue (see S4-08) and the function it describes (getItemUse, line 1519) carries none — so the ItemUse law is uncited at its own definition (rule 1) while a different… | [S4](../../audit-parity-2026-12-05/04-rules-effects-items-spells.md) |
| S5-04 | P3  | STALE                  | plugins/TTFImporter/FNT.js:1–6                                                             | _(none)_                                                     | `FNT.js` is an invented module with a false upstream claim                                                                                                                                                                   | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-05 | P3  | MISSING-METHOD         | plugins/TTFImporter/TTFFontManager.js                                                      | TTFFontManager.cpp:37,79,87                                  | `TTFFontManager` is reduced to one function                                                                                                                                                                                  | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-06 | P3  | MISSING-METHOD         | core/GUI/TextSystem/Font.js                                                                | Font.cpp:68,114,124,169,182                                  | glyph atlas not ported                                                                                                                                                                                                       | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-07 | P3  | BUG                    | core/GUI/TextSystem/Font.js:123–128                                                        | Font.cpp:235–244                                             | `getGlyph` fallback picks a different glyph                                                                                                                                                                                  | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-09 | P3  | DEVIATION-UNDOCUMENTED | core/GUI/TextSystem/TextContainer.js:183–187                                               | TextContainer.cpp:135–145                                    | exclusion intersect guard changes control flow                                                                                                                                                                               | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-10 | P3  | BUG                    | core/GUI/Label.js:96–100                                                                   | Label.cpp:39,61                                              | `LOWER_LABEL_TEXT` is read through a window path                                                                                                                                                                             | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-11 | P3  | SILENT-FAILURE         | core/GUI/EventMgr.js:362                                                                   | EventMgr.cpp:328–332                                         | silent hotkey refusal                                                                                                                                                                                                        | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-12 | P3  | STALE                  | plugins/BAMImporter/BAMImporter.js:210–257                                                 | BAMImporter.cpp:143–175,279; BAMImporter.h:47,52             | BAM importer: three upstream limbs unported                                                                                                                                                                                  | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-13 | P3  | STALE                  | plugins/CHUImporter/CHUImporter.js:176–235                                                 | CHUImporter.cpp:283,345                                      | Linked-control id read as dword (IESDP) where GemRB reads a word; outcome identical because of the 0xffff mask                                                                                                               | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-14 | P3  | STALE                  | plugins/CHUImporter/CHUImporter.js:172–173                                                 | CHUImporter.cpp:267–281                                      | CHU textarea font order: port follows GemRB (0x0e = main), IESDP disagrees                                                                                                                                                   | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-15 | P3  | BUG                    | core/GUI/View.js:838–841                                                                   | View.cpp:237–252                                             | `willDraw() === false` dead branch                                                                                                                                                                                           | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-16 | P3  | DEVIATION-UNDOCUMENTED | core/GUI/ViewInterfaces.js                                                                 | core/GUI/ViewInterfaces.h                                    | `ViewInterfaces.js` is a metadata header only                                                                                                                                                                                | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-17 | P3  | TEST-GAP               | plugins/GUIScript/GUIScript.js                                                             | —                                                            | no test pins the binding-name surface                                                                                                                                                                                        | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-18 | P3  | STALE                  | core/GUI/WindowManager.js:461–487 doc block                                                | WindowManager.cpp:476–497                                    | `WindowManager` cursor-comment precision                                                                                                                                                                                     | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S5-19 | P3  | STALE                  | core/GUI/Console.js:51                                                                     | Console.cpp:14 (ctor at :13)                                 | `Console.cpp:98` names the wrong limb                                                                                                                                                                                        | [S5](../../audit-parity-2026-12-05/05-gui-render-animation.md)       |
| S6-02 | P3  | DEVIATION-UNDOCUMENTED | core/GameScript/ActionLinks.js:807-829                                                     | core/GameScript/Actions.cpp:7884-7890,7947-7952, :6697-6702  | Six action names are registered that upstream deliberately leaves unbound: continuegame, disableai, waitforvoicechannel, playsoundthroughvoice, followpath, playdeadinterruptible. The first five make GemRB print "Couldn'… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-04 | P3  | SILENT-FAILURE         | core/GameScript/GameScript.js:201, ActionLinks.js:5204-5212, VariableLinks.js:113-120      | core/GameScript/Actions.cpp:131-136,113-125                  | runtime.roll is not a declared ScriptRuntime member (the constructor only declares rand); the two dice limbs call runtime.roll?.(…) ?? 0. Boot patches the property afterwards (boot.js:4589), so the live path works — but… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-06 | P3  | STALE                  | GUIScripts/ActionsWindow.js:1096                                                           | plugins/GUIScript/GUIScript.cpp:11148-11172                  | The comment cites GUIScript.cpp:10585–10620 for PrepareSpontaneousCast, but that range is GemRB_HasResource (:10598-10620); the real function is :11148-11172 (doc string :11131). The cite checker cannot catch this (the … | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-07 | P3  | DEVIATION-UNDOCUMENTED | core/GameScript/ParseText.js:170                                                           | core/GameScript/ParseText.cpp:288-296                        | The merged-string ("s:…,s:…" context+name) path caps the value at 34 characters, which silently encodes upstream's buffer overflow: the C++ writes 6 * bytes and then up to 40 more into a 40-byte StringParam, i.e. 46 byt… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-08 | P3  | DEVIATION-UNDOCUMENTED | GUIScripts/ (no file) + core/Resources/game-sources.js:96-111                              | GUIScripts/AutodetectCommon.py, GUIScripts/bg2/Autodetect.p… | The eight Autodetect*.py modules have no JS counterpart. Their role lives in detectGameType (game-sources.js), which replaces upstream's resource probing with "engine.lua present → bg2ee, else bg2". That is a real devia… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |
| S6-09 | P3  | TEST-GAP               | packages/engine/test/r1336-gamescript-links-census.test.js:56-62                           | core/GameScript/GameScript.cpp:487-1120                      | The pinned link census only asserts upstream→port coverage ("every upstream symbol resolves"); it never asserts the reverse, so port-only spellings are invisible to the gate. That is exactly how the six invented names o… | [S6](../../audit-parity-2026-12-05/06-script-layer-guiscripts.md)    |

## 6. Per-slice summaries

### 6.1 S1 — spine, boot, platform, media (21 findings)

Deep-read branch-by-branch: `Interface` (4502 loc) member contract and source ordering,
`DataStream`/Encryption/MemoryStream/PosixFile/SlicedStream, `Pixels`/`RLE`, `GlobalTimer`,
`KeyMap`, `ResourceManager`, `SDLAudio` + `RingBuffer`, `core/Logging/*`, and the SDL proxy
(**167/167** `SDL.*` names the driver calls exist on `createSDL()`, 19/19 proxy functions the web
adapters call exist). No P0: the boot spine checks out.

P1s: **S1-11** the `AddGameOverrides(home=true)` EE user-profile arm mounts 2 of 7 sources and
`userProfilePath` is supplied by no host, so a BG2:EE profile's `override`/`sounds`/`movies` and the
profile portrait/character dirs are invisible; **S1-14** `createCanvasVideo` fails 12 pure-virtual
`Video.h` members, including `blitVideoBufferFully`, which `GUI/Window.js:260` calls for every
window with a `scaleBuffer` — on `?video=canvas` scaled windows are never composited.

Could not verify: ACM's bit-exact decode (tables + synthesis loop), PNG/BMP per-bit-depth output,
the `SDL20Video` stencil/blit loop bodies, `AreaView`/`RgbaCanvas` runtime behaviour.

### 6.2 S2 — game/map/persistence/formats (18 findings)

Deep-read: `Game::UpdateScripts`/`AdvanceTime`/`DelMap`/`LoadMap`/`GetMap`, the whole
`Map::UpdateScripts` chain, travel/`UseExit`/`ResolveEntrance`, the spawn + rest-interrupt law, and
the GAM/SAV/WMP/WED/TIS/PVRZ headers with the ARE/GAM actor byte layouts — function-for-function
match; every `?.` seam they call is supplied by `boot.js`. P0: none.

P1: **S2-12** `terrain.2da` is never consulted (`parseSearchmap`'s `terrainTable` parameter has no
caller) and the built-in defaults are the C++ _fallback_ array, which disagrees with the table
GemRB ships at terrain ids 0 (`SIDEWALL` vs `NO_SEE` — line of sight crosses the map border),
11 (`PASSABLE` vs `IMPASSABLE` — walkable terrain becomes a wall) and 13.

Could not verify: `Searchmap` consumers' runtime behavior; WED/TIS exotic overlays beyond the
sampled ones; the PVRZ block geometry beyond header checks.

### 6.3 S3 — scriptable entities, dialog, display (15 findings; the wave's only P0)

Deep-read 12 of 13 files (bit-block-for-bit-block for `Scriptable.h`'s `SF/TRAP/IF/CT/SCR`,
`DF_*`, `IE_DLG_*`; all of `Movable.doStep`'s float32 discipline, `Door`, `Container`,
`InfoPoint`, `Highlightable`, `CombatInfo`, `PCStatStruct`, `DialogHandler`, `Journal`,
`DLGImporter`), plus a 297-method census of `Actor.js` and a targeted deep read of its
stat/damage core.

P0: **S3-01** `DisplayMessage.displayStringRef` never converts a numeric `GUIColors` to a `Color`
(the sibling `displayStringName` does), so once a MsgSys sink resolves — the stock CHU message
window, wired at `boot.js:3280` — `format(color, text)` calls `color.packed()` on a number and
throws `TypeError` inside `ProcessActions`/`updateScripts`, where nothing catches it. Every
`DisplayString` action with a numeric colour (`ActionLinks.js:354,468`) hits this. Verified
independently by the coordinator (§10).

Could not verify (the wave's biggest residual risk): ~250 `Actor.js` methods
(`PerformAttack`, `Die`, `CheckOnDeath`, `RefreshEffects`, `RefreshPCStats`, `GetDefense`,
`GetSavingThrow`, `LuckyRoll`, `Resurrect`, `UseItem`, the ~60 `pcf_*` functions, the memorization
accessors and the saved-CRE field block) — census + cite check only. The slice's ratio census names
where a second pass should start (`UpdateDrawingState` 0.16, `Unusable` 0.48, `LuckyRoll` 0.54,
`Resurrect` 0.56, `SetMap` 0.56, `TouchAttack` 0.53, `AdvanceAnimations` 0.67 JS/C++ body ratio).

### 6.4 S4 — effects, rules, items, spells, importers (15 findings)

Registration surface is at parity: **513/513** opcode names with identical flags, **247/247**
`opcode_params`, **301/301** vendored `unhardcoded` files and **16/16** `override` files
byte-identical to the oracle, and the whole `EffectQueue`/`Store`/`StoreSession`/`Spell`/
`Spellbook`/`Projectile` method surface present. No P0, no P1. 14 of its 15 findings are cite
drift; the one P2 is **S4-10**, the ITM `THAC0Bonus` read as signed where upstream is unsigned —
explained in the code header but absent from `decisions.md`.

Could not verify: `ie_types.js` semantics (mechanical), `CREImporter` v1/v2.2/v9 offsets and write
path, TLK/INI/PRO layouts, and ~363 of the 375 FX handler bodies (a sample of 12 was read).

### 6.5 S5 — GUI engine, fonts, animation/render (19 findings)

Deep-read `WindowManager`, `EventMgr`, `Console`, `Progressbar`, `Label`, `Control`, `Font`
(metrics/glyph law), `TextContainer`, `GemMarkup`, `View` (draw), `Window` (dispatch),
`CHUImporter`, `BAMImporter`. No P0/P1.

P2s: **S5-01** 95 of the 278 Python-facing `GemRB` bindings (`GUIScript.cpp:12811–13136`) exist
nowhere in the port (mitigated at two call sites by reading object seams directly, unmitigated
elsewhere — a console/mod call to an upstream name is a `TypeError`); **S5-02** the Python-module
replacement has no `decisions.md` entry or equivalence contract; **S5-03** the `GUIScript.cpp`
ledger row is stale and self-contradictory (`kind: replaced` + `status: not-started`,
`portPercent: 0`, 70 exported entry points); **S5-08** `TextContainer` exclusion handling jumps the
layout cursor past a fully-excluded row where upstream advances one line and stops, so text is laid
where upstream leaves it blank.

Could not verify: `GameControl.js` (2818 loc) and `CharAnimations.js` (2598 loc) beyond mechanical

- targeted spot checks (named limb by limb in the slice's table).

### 6.6 S6 — script layer and GUIScripts (9 findings)

The name tables match the oracle **exactly** (629 actions, 426 triggers, 139 object selectors,
14 IDS targets; zero missing, zero flag mismatches), and the seven core script files read
line-by-line reproduce upstream's branch structure including quirks. No P0/P1.

P2s: **S6-01** `hasinnateability` is bound to a JS copy of a function upstream never registers
(upstream binds it to `GameScript::HaveSpell`, which reads the **Sender**'s spellbook and honours
`LastMarkedSpell`; the port reads the _trigger object_'s), so `HasInnateAbility([PC])` tests a
different actor; **S6-03** `AddXPCore`'s XP message uses the display seam in single-argument form,
which the host special-cases into the literal string `Experience: <number>` — no TLK line, no
`XPCHANGE` colour, no sound; **S6-05** `PrepareSpontaneousCast` (EE shift-cast) is unported, so a
shift-click falls back to a plain cast.

Could not verify: ~600 action handlers' parameter plumbing, L3 branch depth in `ActionLinks`/
`StatTriggerLinks`, and 62 of the 82 `GUIScripts` bodies (the level-up family, `Start2`,
`PaperDoll`, `InventoryCommon`, `GUIREC*`) — unknown, not clean.

## 7. Cross-cutting analysis

### 7.1 The dominant defect family is truthfulness, not machinery

`STALE` (32) + `DEVIATION-UNDOCUMENTED` (14) = 46 of 97 findings. Two mechanisms produce them:

1. **Cite drift that the mechanical gate structurally cannot see.** `check-oracle-cites.mjs`
   proves the cited file exists and the range fits; it cannot prove the range holds the named
   function. S2-18 (16 wrong doc-comments in `Game.js`, 11 in `Map.js`), S3-03 (27 wrong cites in
   one `Actor.js` span), S4-01…08 (7 + 4 + 1 + 1 + 2 + 4 + 3 + 2 wrong cites), S5-19, S6-06 all
   pass the gate. One slice built a working detector — resolve the _named symbol's_ definition line
   and require it inside the cited range (`grb-tmp/audit/s3/cite-name-check.mjs`) — and it should
   become a permanent check (`scripts/`) in the next round.
2. **Deviations recorded in a code comment but not in `decisions.md`.** Fourteen rows, including
   the Python-GUI replacement itself (S5-02), the ITM signed `THAC0Bonus` (S4-10), the
   parse-text 34-byte cap that encodes an upstream overflow (S6-07), the game-type autodetection
   replacing eight `Autodetect*.py` modules (S6-08), and the `TextContainer` exclusion jump (S5-08).
   Rule 1 requires the `decisions.md` entry; the ledger is where a future round looks.

### 7.2 Missed machinery: the complete list, ranked

**Missing files (2 rows):** the BIK/MVE/VLC movie players (metadata-only stubs, ~3.2 kloc,
declared) and `NullSound`'s faithful body (S1-08/09). At the `GUIScripts` level, **50 upstream
`.py` files have no JS counterpart**: 8 `Autodetect*` (role now in `detectGameType` — a real,
undocumented deviation, S6-08), the bg1/iwd/iwd2/pst packs (P3, later targets per rule 15), the
`ie_*` table modules (`ieRestype.js` is the one ported), `GUIDefines`/`Main`/`MetaClasses`
(Python-only infrastructure), and the demo pack.

**Six `MISSING-METHOD` rows:** the canvas `Video` driver's 12 contract members (S1-14),
`~Interface`'s two missing resets (S1-01), `initVideo`/`initAudio` never called (S1-15),
`ArmorClass::dump`/`ToHitStats::dump` (S3-11), `TTFFontManager`'s `Import`/`Close`/`GetFont`
(S5-05) and `Font`'s glyph-atlas family (S5-06).

**48 method names from the coordinator's whole-`core` census that do not appear in the JS**, each
classified against the code rather than assumed missing:

- **Folded into another module and verified present:** `Interface::Get*Bonus`/`Read*Table`/
  `TranslateStat`/`ResolveStatBonus`/`RegisterOpcodes` (`GameData.js`, `Core.js`, `boot.js`);
  `SaveGameIterator::GetGame/GetGameDate/GetPortrait/GetPreview/GetWmap` (`core/SaveGame.js`);
  `DialogHandler::GetLocalActorByGlobalID` (inlined at `DialogHandler.js:479`, same body);
  `Globals::ResolveEffectRefImp` (the `resolveEffect` path); `Window::PerformAction`/
  `SupportsAction` and `TextArea::InsertText`/`KeyEvent` (`grep` finds 25/10/4/5 uses).
- **C++ plumbing or scaffolding with no JS duty:** `Palette::cbegin/cend`,
  `TraversabilityCache::reserve/emplace_back`, `Logger::StartProcessingThread`,
  `PathFinderScheduler`'s worker-thread family (the port is single-threaded and schedules inline),
  `MappedFileMemoryStream`'s `Read`/`Write`/`Seek`/`Clone`/`isOk` (the whole class is a documented
  `Readiness: replaced` placeholder — host-backed reads replace mmap).
- **Genuine functional absences found by the census:** **`Interface::QuerySlottip`** — no slot-tip
  law anywhere in the port (`grep -rn "slottip" packages/engine/src` → 0 hits); and the dump/atlas
  methods already filed as rows S3-11 / S5-05 / S5-06.

**Missing functionality (8 rows + declared deferrals):** the EE user-profile source arm (S1-11);
`terrain.2da` (S2-12); the ARE writer's tiled-object section (S2-13); the IWD2 `PCStats` layout
(S2-17); `STORV9.0` (S4-12); `PrepareSpontaneousCast` (S6-05); `Actor::SetMap`'s first-area
`ApplyFeats`/`ApplyExtraSettings` (S3-02); the 95 `GUIScript` bindings (S5-01).

### 7.3 Recurring error families this wave confirms

- **Invented symbols posing as ports**: `plugins/TTFImporter/FNT.js` (no oracle counterpart, no
  consumer, false `Upstream:` claim, S5-04), `ReadSpecialSpells` (never existed, S4-02),
  `Interface::Setup` (never existed, S4-06), six unbound action names (S6-02), the
  `hasinnateability` copy (S6-01). The link census only asserts upstream→port, never port→upstream
  (S6-09) — which is exactly how `numcreatures`/`setarmourlevel`/`setapparentname` survived until
  r1708.
- **Silent defaults standing in for a law**: undeclared `runtime.roll` (S6-04: a second runtime
  silently starts timers with value 0), a NaN slot count from a short 2DA row (S4-14), a failed
  parent read silently shortened (S1-03), a hotkey refusal with no log (S5-11).
- **Host seams that are declared but unfed**: `getMicroseconds` (S1-07), the movie clock, and the
  canvas driver's missing pure-virtuals (S1-14) — a contract that only fails in the browser, which
  is precisely the class rule 13/rule 23 exist to prevent.
- **Ledger self-deception**: `meta.round` still says 1617 while the repo is at r1708 (the
  generated `port-status.md` header prints "Round 1617 · 2026-11-29"); `meta.census` is frozen at
  round 863 and still claims "350 truly absent functions / 60 missing opcodes", contradicting the
  same page's "324/324" claim; `GUIScript.cpp`'s row is self-contradictory (S5-03); `Actor.js` is
  listed as both `partial 68 %` and `verified 100 %` (S3-09); `Journal.js` appears in none of the
  three ledger files (S3-10); `core/ResourceMgr.js` claims `Readiness: 100 % (verified)` while no
  test names it.

## 8. Recommended fix order

Not performed in this wave (owner asked for verification + report; rule 20 requires the report
first). Ordered so each batch is independently verifiable:

**Batch 0 — truthfulness (cheap, high leverage, one round).**
Bump `port-manifest.json meta.round`/`updated` and refresh `meta.census` or delete it; fix the
self-contradicting ledger rows (S5-03, S3-09, S3-10, and `ResourceMgr`'s claim); re-point the
stale cites (S2-18, S3-03/05/06/07/08, S4-01…08, S5-19, S6-06, S1-02/12); add the 14
`decisions.md` entries; add the reverse assertion to `r1336-gamescript-links-census.test.js`
(S6-09) with an allow-list for the six documented deviations; promote a semantic cite check
(named-symbol-inside-cited-range) from `grb-tmp/audit/s3/cite-name-check.mjs` into `scripts/`.

**Batch 1 — P0 and P1 (one or two rounds, each with a pin).**
S3-01 (colour conversion in `displayStringRef` + a test that drives the real `DisplayMessage`
through a `getMessageTextArea` stub); S2-12 (`terrain.2da` wired and the fallback table replaced);
S1-14 (canvas `Video` contract completed, especially `blitVideoBufferFully`); S1-11 (the EE
user-profile source arm + a host-supplied `userProfilePath`, with `GameProfile` from `engine.lua`).

**Batch 2 — P2 (planned rounds).** S2-01 MOS palette order, S2-02 ARE V1.0 `AreaDifficulty`,
S2-04 empty area dialog, S2-08 `map-load-referee` §A; S3-02 `SetMap` gates; S5-01/02 GUIScript
binding surface + its decisions entry; S5-08 exclusion-zone layout; S6-01 `hasinnateability`,
S6-03 XP message, S6-05 spontaneous cast; S4-10 ITM signed read.

**Batch 3 — P3 (opportunistic, by subsystem).** Cite/doc nits, future-game gaps (STORV9.0, IWD2
`PCStats`, bg1/iwd2/pst GUIScripts), and the two loop/OOM notes.

**Batch 4 (not a fix, a re-audit) — `Actor.js`'s remaining ~250 methods.** This is the largest
unverified surface in the engine and sits on the combat/stat path; it should be the next wave's
single deep scope.

## 9. Limitations of this wave

- **No live probes.** Per the brief, no auditor booted the engine, ran the suite or drove a browser;
  every impact statement is a code-path argument. Where a slice could not close a question it says
  so (ACM decode, PNG/BMP depth, `SDL20Video` loops, `GameControl`/`CharAnimations` bodies, ~62
  `GUIScripts` bodies, ~363 FX handler bodies, ~600 action-handler parameter plumbings).
- **Depth is uneven by design.** ~14 files were read branch-by-branch per slice; the rest were
  censused or spot-checked. The slices name what they did not read rather than implying coverage.
- **The baseline is the tree at `9b7bc138`.** Three files that were dirty when the wave started
  (`GameScript/ActionLinks.js`, `StatTriggerLinks.js`, `test/stat-trigger-links.test.js`) were
  committed mid-wave by another party as `9b7bc138 "fast prgoress"`; the auditors audited the files
  as they then stood and reported on that state.
- **Two of the six runs died of an infrastructure error** (HTTP 520) near their end
  (`entities-auditor-2`, `scripts-auditor`); both slice reports were already written incrementally
  and are complete on disk (coverage tables, counts, verified-clean and could-not-verify sections),
  which is why the incremental-write instruction was added after the first failure.

## 10. Coordinator verifications of the highest-severity claims

- **S3-01 (the P0) re-derived independently**: `DisplayMessage.js:314–317` passes `color` straight
  to `displayString`, which at `:270`/`:275`/`:284` calls `format(color, text)`, and `format` at
  `:79` calls `hex(color)` → `color.packed()`. The sibling `displayStringName` at `:266` has the
  numeric guard. Oracle `DisplayMessage.cpp:194–198` converts through `GetColor(color)` before the
  call. Confirmed as written.
- **The absent-method census** (48 names) was produced by the coordinator's own script, not taken
  from a slice; each name is classified in §7.2.
- **The `STALE` ledger claims** (round 1617 vs r1708, the round-863 census block) were read
  directly from `port-manifest.json`'s `meta` and the generated `port-status.md` header.
