# Parity verification wave 19 — the port vs the GemRB oracle (2026-12-08)

Owner request: a full 1:1 port-parity verification, run by six independent auditors, with a detailed
report of **missed files / methods / functionality** and of **other bugs and issues**. This file is the
consolidated record; the six per-slice reports hold the evidence
([`audit-parity-wave19-2026-12-08/`](../../audit-parity-wave19-2026-12-08)), and every row below is also in
[`found-issues.md`](../../found-issues.md) per AGENTS.md rule 18.

- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only).
- Tree: `truthfulness-sweep`, **HEAD `56df0800` (r2202), working tree clean** for every slice.
- Predecessor: [wave 18](audit-parity-wave18-2026-12-08.md) (opened r2199, all 34 rows closed by
  r2201/r2202). Wave 19 is that wave's **§9 ranked blind-spot list executed**, plus a fresh census at the
  new tree state — the same owner request, one wave later.
- **Scope of writes.** No engine, test, ledger or docs source changed except: the six slice reports,
  this file, and the wave-19 section appended to `found-issues.md`. Verification only — rule 20's
  "report first, fix later" is respected literally: **no finding in this wave has been fixed.**

## 1. Verdict

**There is still no missing machinery — and the wave-18 fix round left one of its own fixes inert, in the
file every effect funnels through.** Measured, not inherited:

- **Files:** 0 missing `.cpp` modules (132 core + 70 plugins, each with a same-named engine module); seven
  abstract `*Mgr.h` loader headers folded on purpose; 47/48 plugin directories (only `Tracy`, a profiler);
  `includes/` 41 oracle headers → 36 JS modules, with all six same-named misses located
  (`CircularBuffer.h`→`core/CircularBuffer.js`, `RGBAColor.h`→`core/RGBAColor.js`,
  `errors.h`→`core/errors.js`, `globals.h`→`core/globals.js`, `versions.h`→`GEMRB_VERSION` in
  `core/InterfaceConfig.js`, `ie_types.h`→ the C typedefs JS does not need).
- **Data:** every vendored `unhardcoded`/`override` table byte-identical (1 079 files, 0 drift). The one
  oracle file not vendored, `unhardcoded/pst/source/baldur.baf`, is skipped on purpose by
  `scripts/vendor-unhardcoded.mjs:66–72` — a directory entry is not a mountable resref.
- **Tables:** opcode rows 375/113/25; link tables 426/629/139/14 with **0 name and 0 flag mismatches**
  (the flags were diffed for the first time this wave); `port-methods --audit` **1 259/1 259** — over 20 of
  177 oracle TUs, a denominator `CO-2` now records.

**42 rows (40 slice rows + 2 coordinator): 0 P0 · 0 P1 · 14 P2 · 28 P3** — one P2, `W19-S4-01`, is the
same finding as `W19-S1-01` found independently by a second slice, so **13 distinct P2 findings**. Kinds:
`PARITY` 15 · `STALE` 10 · `DEAD` 6 · `SILENT-FAILURE` 6 · `GAP` 5 · `BUG` 2 (plus `DEVIATION-UNDOCUMENTED`
1, `QUIRK` 1, `TEST-GAP` 1 as secondary tags).

- **The dominant class is "a seam supplied after its consumer captured it" — `W19-S1-01` (≡`W19-S4-01`,
  found independently by two slices), P2 and the wave's headline.** `boot.js:5134` calls
  `buildFxOpcodes(fxctx)`, which **snapshots** the bag (`handlers.js:5837–5875`: `const c = { …defaults,
...ctx }`); the 25-name fill-in loop r1708/r2201 extended runs at `boot.js:5149–5190`. So for all 375 FX
  opcodes, four names the handlers read — `getGameControl` (1 site), `getEffect` (3), `setDictionaryValue`
  (1), `useAsLibrary` (3) — arrive **never**. Consequence: **wave-18's headline fix `W18-S1-01` is not
  fixed** (opcode `0x133 Reveal:Tracks` still never calls `SetTracker`), and the r2201 pin
  (`test/wave18-seam-census.test.js:98–101`) only asserts the name is on `fxctx`, never on the snapshot.
  IWD/PST are fine: they register at `boot.js:5232–5233`, after the fill.
- **Second: one object missing the names its own bodies read — `SILENT-FAILURE` 6.** `GameControl`'s bag
  (`boot.js:4482–4653`) carries **none** of `endDialog`, `inCutSceneMode`, `checkVariable`,
  `setDictionary`, so an area change never ends the dialogue (`W19-S5-03`), `!undefined` inverts the
  cutscene guard and every map change re-centers the viewport, `ShouldTriggerWorldMap` dies on
  `undefined === 1` and takes PST's whitelist travel with it (`W19-S5-02`), and "Always Run"/"Center" are
  inert (`W19-S5-04`). `DisplayMessage.enableRollFeedback` reads a `getDictionary` its only bag lacks
  (`W19-S3-02`); `Interface.saveConfig` writes **0 bytes into a truncated file and returns true**
  (`W19-S1-02`); `Store`'s four-arm shopper chain has three dead arms and wave 18's fix is still
  incomplete at 4 call sites (`W19-S4-04`/`-05`).
- **Third: constants named correctly and masked wrongly — `W19-S5-01`.** `SpecialSpell::AreaTarget` is
  **32** (`GameData.h:59`) and the port's own `GameData.js:98` agrees, yet both click-to-cast gates mask
  with the literal `1` (`GameControl.js:2388`, `:2855`) — that is `Identify`. Knock-class spells take the
  ground-cast path, Identify-flagged ones do not, in the path wave 18 ranked its #1 blind spot.
  The cousin: `Projectile.js:1245/1246/1250/2333` write `flags |= 1` where upstream writes
  `Animation::Flags::Once` = **8** (`W19-S4-02`) — the port's own enum has `Once: 8`.
- **Missing functionality, in the parts that matter: `GAP` 4.** `CREImporter::FindSpellType` is absent, so
  every multi-book IWD2 spell learning silently files the spell in the **bard** page — and `0` is a valid
  answer, so the `?? 0` fallback hides it (`W19-S3-01`). `config.SavePath` never reaches persistence
  (`W19-S2-01`, the row I flagged as coordinator and S2 proved). r2202's four action-bar rows landed with
  **no setter for any of them** (`W19-S6-01`). A classic BG GAM can be read but not written (`W19-S2-02`).
- **The instruments are the third of the wave's story, and each one is one regex from seeing its class.**
  `report-unsupplied-services` cannot see `this.services.<name>?.(` and does not strip comments (it
  reported 17 names; 5 are prose, and **none** of this wave's six dead reads appear) — `W19-S5-09`,
  `W19-S1-08`. `check-oracle-cites` accepts a name appearing _anywhere_ in a cited range, so nine
  **range** cites that begin in the previous symbol pass the gate — `W19-S1-03`. `port-methods` censuses
  only `kind === "port"` entries (`port-methods.mjs:130`), i.e. 20 of 177 oracle TUs, and its 1 259/1 259
  therefore says nothing about the 53 `seam` and 65 `parser` ledger entries — `CO-1` records the
  consequence: **six `seam/not-started` rows whose target module is implemented, imported and verified**
  (`Slider.js`, `GemMarkup.js`, `TTFFont.js`, `TTFFontManager.js`, `GUIFactory.js`, `ViewInterfaces.js`).

## 2. Method

Six auditors ran in parallel on disjoint, directory-level scopes, each following one shared brief
(`grb-tmp/audit19/BRIEF.md`) and the project's recheck method
([`parity-recheck-plan.md`](../../parity-recheck-plan.md) §2–§4):

1. **Inventory/census** — every oracle translation unit in the slice mapped to an engine module, then
   every upstream method definition resolved to a method, a documented fold, or a finding.
2. **Cite check** — every port comment's cited oracle range opened and compared; the range gate cannot
   see a right-range/wrong-function cite, a nameless cite, or a range that starts in the previous symbol.
3. **Deep read** — the largest and least-audited files, branch by branch, executing wave 18's §9 list.
4. **Trap sweep** — the families in [`lessons-learned.md`](../../lessons-learned.md), plus the one this wave
   added: **a seam filled after the consumer captured it**.
5. One row per finding with severity, kind, port location, oracle cite, evidence and confidence; plus a
   coverage table naming what was read, how deep, and what was only censused.

| Slice | Scope                                                                                                                                                                    | Report                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| S1    | spine (`Core`, `Interface`, globals, resources/streams/strings/VFS/logging, video/audio core), `boot.js`, IO + media/archive plugins, `packages/{sdl,platform-*}`, hosts | [01-s1-spine.md](../../audit-parity-wave19-2026-12-08/01-s1-spine.md)           |
| S2    | `Game`, `Map`, world map, area formats (ARE/WED/TIS/WMP/GAM/SAV), pathfinding, spawns, persistence                                                                       | [02-s2-world.md](../../audit-parity-wave19-2026-12-08/02-s2-world.md)           |
| S3    | `Scriptable/*`, dialog/journal/display, chargen & progression, DLG + CRE importers                                                                                       | [03-s3-scriptable.md](../../audit-parity-wave19-2026-12-08/03-s3-scriptable.md) |
| S4    | effects & opcodes, rules/tables, items/inventory/stores, spells, projectiles, `data/**`                                                                                  | [04-s4-effects.md](../../audit-parity-wave19-2026-12-08/04-s4-effects.md)       |
| S5    | `core/GUI` (all 26), animation/render, fonts/images/CHU/BAM/PLT/TTF/PVRZ/MOS plugins, the Python bridge surface                                                          | [05-s5-gui.md](../../audit-parity-wave19-2026-12-08/05-s5-gui.md)               |
| S6    | `GameScript` link tables + BCS compiler/engine, `ScriptEngine`, all 147 `GUIScripts`                                                                                     | [06-s6-scripts.md](../../audit-parity-wave19-2026-12-08/06-s6-scripts.md)       |

## 3. Gate baseline (coordinator, rule 22 guard, at `56df0800`, clean tree)

```
npm test
  Tests: 8459 passed, 0 failed, 211 skipped, 0 cancelled, 0 todo (133.75 s)
  mem-guard: test: peak tree RSS 1.93GiB (ceiling 4.00GiB)
```

The suite is green **on a tree that carries all 40 rows below**: none is reachable from the current pins,
which is the point — every P2 here is a limb no test exercises. Instruments re-baselined by the coordinator
(all read-only):

| Instrument                       | Result at `56df0800`                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `port-methods.mjs --audit`       | 1 259/1 259 methods, 0 missing — **across 20 `port/partial` TUs only** (see `CO-1`)                                                                          |
| `check-oracle-cites.mjs`         | 21 605 cites, 7 921 named, **0 off their definition** (acceptance caveat: `W19-S1-03`)                                                                       |
| `check-bare-cites.mjs --check`   | 6 815 bare spans, **28 suspects** (3 past EOF, 25 on a blank line; ceiling 29) — 7 of them are `W19-S6-06`                                                   |
| `check-spec-cites.mjs`           | 2 650 cites in 57 spec files, 0 unresolvable                                                                                                                 |
| `engine-purity.mjs`              | 0 errors, 0 host-vocabulary warnings in 506 files                                                                                                            |
| `port-depth.mjs --check`         | 0 drifted, 0 unmeasured                                                                                                                                      |
| `check-found-issues.mjs`         | 0 problems — live 170 rows, archive 424                                                                                                                      |
| `check-refusal-logs.mjs`         | 37 `return GEM_ERROR` sites, 0 unlogged                                                                                                                      |
| `report-unsupplied-services.mjs` | 17 names — 5 are comments, 12 are documented optional seams; **none** of this wave's six dead reads (`W19-S5-09`)                                            |
| file census (coordinator probe)  | core 132 cpp / 176 h, plugins 70 / 73, **0 missing cpp**, 7 loader headers folded, 1 plugin dir (`Tracy`), includes 41 headers → 36 modules, 6 folds located |
| vendored-table census            | unhardcoded 1 079/1 080 + override 11/11 **byte-identical**, 1 documented skip, 0 drift                                                                      |
| link census                      | actions 629 + 24 documented aliases + 5 documented extras, triggers 426, objects 139, ids 14 — 0 missing                                                     |

## 4. Findings

Every row is in [`found-issues.md`](../../found-issues.md) with its evidence; the slices carry the quotes.

### S1 — spine, boot, IO/media, platforms (2 P2, 7 P3) · [report](../../audit-parity-wave19-2026-12-08/01-s1-spine.md)

| Id        | Sev | Kind                   | Finding (short)                                                                                                                       | Oracle                      |
| --------- | --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| W19-S1-01 | P2  | DEAD + SILENT-FAILURE  | FX handlers hold a **snapshot** of `fxctx` taken before the fill-in loop; four names never arrive → `W18-S1-01` still open            | `FXOpcodes.cpp:7917–7923`   |
| W19-S1-02 | P2  | SILENT-FAILURE + GAP   | `Interface.saveConfig` truncates the INI then writes 0 bytes and returns `true`; movie-seen flags never persist                       | `Interface.cpp:2384–2425`   |
| W19-S1-03 | P3  | STALE                  | nine **range** cites start in the previous symbol and pass the gate (LRUCache ×4, CString, String, Stdio, BufferCache, MoviePlayer)   | `LRUCache.h:71–100` etc.    |
| W19-S1-04 | P3  | SILENT-FAILURE         | the CFG reader drops upstream's per-line `Log(WARNING, "Config", "Invalid line …")` and misreports a missing seam as "file not found" | `InterfaceConfig.cpp:58–62` |
| W19-S1-05 | P3  | PARITY                 | auto-detect returns the constant 1 where upstream is `Clamp(hw-1, 2, 8)` with a MESSAGE/WARNING                                       | `InterfaceConfig.cpp:28–36` |
| W19-S1-06 | P3  | PARITY                 | subtitle `upper_bound` is a linear `Map` scan → insertion order, not frame order                                                      | `Interface.cpp:2180–2187`   |
| W19-S1-07 | P3  | DEVIATION-UNDOCUMENTED | ACM `synthesize` exact only for `subblocks == 1`; the only fixture exercises the divergent domain                                     | `decoder.cpp:21–44`         |
| W19-S1-08 | P3  | DEAD + TEST-GAP        | `report-unsupplied-services` does not strip comments — 5 of its 17 baseline names are prose                                           | (instrument)                |
| W19-S1-09 | P3  | STALE                  | `ACMReader.js:369`'s cite is 7 lines late (value right, line wrong)                                                                   | `ACMReader.cpp:97`          |

### S2 — world, formats, pathfinding, persistence (1 P2, 4 P3) · [report](../../audit-parity-wave19-2026-12-08/02-s2-world.md)

| Id        | Sev | Kind   | Finding (short)                                                                                                           | Oracle                             |
| --------- | --- | ------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| W19-S2-01 | P2  | GAP    | `config.SavePath` never reaches `SaveGameIterator` (4 reads, 0 suppliers) → saves always under the bare relative `"save"` | `SaveGameIterator.cpp:267,323,553` |
| W19-S2-02 | P3  | GAP    | a classic BG GAM can be read but not written (`GAMVersion.BG` refused by writer and size)                                 | `GAMImporter.cpp:584–606`          |
| W19-S2-03 | P3  | STALE  | the ARE load-order comment misdescribes both upstream and the code (tiles mounted 2nd, upstream 12th)                     | `AREImporter.cpp:1529–1636`        |
| W19-S2-04 | P3  | PARITY | traversability-cache refresh gate uses `#incoming.size` where upstream uses the frame-number comparison                   | `PathFinderScheduler.cpp:449–452`  |
| W19-S2-05 | P3  | PARITY | `RequestPath` applies the old-request cancel eagerly; upstream defers it to the next `Sync`                               | `PathFinderScheduler.cpp:66–91`    |

### S3 — Scriptable, dialog/display, chargen, CRE/DLG importers (2 P2, 3 P3) · [report](../../audit-parity-wave19-2026-12-08/03-s3-scriptable.md)

| Id        | Sev | Kind           | Finding (short)                                                                                                         | Oracle                       |
| --------- | --- | -------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| W19-S3-01 | P2  | GAP            | `CREImporter::FindSpellType` absent; `?? 0` is a _valid_ answer → multi-book IWD2 spells land in the **bard** page      | `CREImporter.cpp:166–208`    |
| W19-S3-02 | P2  | SILENT-FAILURE | `DisplayMessage.enableRollFeedback` reads a `getDictionary` its only bag lacks → IWD2 Cleave's roll string never prints | `DisplayMessage.cpp:32–35`   |
| W19-S3-03 | P3  | BUG            | `Actor.dumpMaxValues` reads `this.maximum_values` (field is `maximumValues`); the `?.` swallows it                      | `Actor.cpp:4990–5003`        |
| W19-S3-04 | P3  | PARITY         | PST personalized strrefs are not wrapped to `ieStrRef` width                                                            | `DisplayMessage.cpp:107–109` |
| W19-S3-05 | P3  | STALE          | a `#if 0`'d upstream body carries the "verified, unit-tested" marker                                                    | `Actor.cpp:4990–5003`        |

### S4 — effects, opcodes, items/stores, spells, projectiles (4 P2, 1 P3) · [report](../../audit-parity-wave19-2026-12-08/04-s4-effects.md)

| Id        | Sev | Kind   | Finding (short)                                                                                                                        | Oracle                    |
| --------- | --- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| W19-S4-01 | P2  | DEAD   | **same finding as `W19-S1-01`** (independently found, probe-verified: 0 `SetTracker` calls under boot's order, 1 under IWD/PST's)      | `FXOpcodes.cpp:7917–7923` |
| W19-S4-02 | P2  | BUG    | `flags \|= 1` where upstream is `Animation::Flags::Once` = 8 → `PEF_POP`/`APF_PLAYONCE` children never stop at the last frame          | `Animation.h:30–35`       |
| W19-S4-03 | P2  | PARITY | `<RESOURCE>` is written to the GUI dictionary instead of the token dictionary → `Evaded1`/`ResResisted` print an unexpanded tag        | `EffectQueue.cpp:1056`    |
| W19-S4-04 | P2  | PARITY | wave 18's store fix is incomplete: 4 call sites still pass a bag with no `game`, and `anyProvider` treats `{game: null}` as a provider | `Store.cpp:59`            |
| W19-S4-05 | P3  | DEAD   | three of the four shopper fallbacks are unreachable; the doc block describes a caller that does not exist                              | `Store.cpp:59`            |

### S5 — GUI, animation, render, image plugins, Python bridge (3 P2, 6 P3) · [report](../../audit-parity-wave19-2026-12-08/05-s5-gui.md)

| Id        | Sev | Kind           | Finding (short)                                                                                                                     | Oracle                      |
| --------- | --- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| W19-S5-01 | P2  | PARITY         | click-to-cast masks `SpecialSpell` with literal `1` (`Identify`) where `AreaTarget` is 32 → knock-class spells take the ground path | `GameData.h:59`             |
| W19-S5-02 | P2  | SILENT-FAILURE | `services.checkVariable` on no GameControl bag → `undefined === 1` kills `ShouldTriggerWorldMap`; PST whitelist travel unreachable  | `GameControl.cpp:2212–2213` |
| W19-S5-03 | P2  | SILENT-FAILURE | `ChangeMap` reads unsupplied `endDialog` (dialogue never ends on travel) and `inCutSceneMode` (`!undefined` **inverts** the guard)  | `GameControl.cpp:2736,2747` |
| W19-S5-04 | P3  | DEAD           | "Always Run"/"Center" inert: ctor hard-codes `AlwaysRun = false`, `toggleAlwaysRun` writes through an unsupplied `setDictionary`    | `GameControl.cpp:103,108`   |
| W19-S5-05 | P3  | DEAD           | "Duplicate Floating Text" branch and `isDisabled` read unsupplied seams                                                             | `GameControl.cpp:1220–1223` |
| W19-S5-06 | P3  | PARITY         | `WillDraw` guards the scroll-cursor clear on the control's `isDisabled()` where upstream tests the **window's**                     | `GameControl.cpp:443`       |
| W19-S5-07 | P3  | PARITY         | `OnKeyRelease` branch order inverted → **CTRL+TAB** hides the overhead text it should not                                           | `GameControl.cpp:1155–1161` |
| W19-S5-08 | P3  | PARITY + STALE | PLT colour key folded into the decoder with an invented predicate; upstream decodes `Amask 0` and lets the blitter test the key     | `PLTImporter.cpp:44–70`     |
| W19-S5-09 | P3  | STALE          | the unsupplied-service gate still cannot see `this.services.<name>?.(` — the family has now survived four waves                     | (instrument)                |

### S6 — link tables, BCS engine, 147 GUIScripts (2 P2, 5 P3) · [report](../../audit-parity-wave19-2026-12-08/06-s6-scripts.md)

| Id        | Sev | Kind   | Finding (short)                                                                                                                     | Oracle                     |
| --------- | --- | ------ | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| W19-S6-01 | P2  | GAP    | r2202's four action-bar rows have **no setter**; `SpellPressed` lost the bard-song arm; `ModalFeatStat` has no writer → row `-4096` | `ActionsWindow.py:656–660` |
| W19-S6-02 | P2  | PARITY | the voice preview drops `0, 0, SND_SPEECH` from `PlaySound` (the same family wave 18 fixed once in `ActionsWindow`)                 | `GUIRECCommon.py:201`      |
| W19-S6-03 | P3  | PARITY | `moveBetweenAreasCore` drops upstream's unconditional entry log while claiming the whole range                                      | `GSUtils.cpp:1382–1417`    |
| W19-S6-04 | P3  | PARITY | the new modal-feat picker omits `GUICommon.SetButtonAnchor`                                                                         | `Spellbook.py:434`         |
| W19-S6-05 | P3  | PARITY | the spell row calls `SetSprites` on IWD2, where upstream skips it                                                                   | `Spellbook.py:330–334`     |
| W19-S6-06 | P3  | STALE  | 7 cites point 1–3 lines past their statement, onto blank lines (7 of the bare-cite gate's 28 suspects)                              | `ActionsWindow.py:299–301` |
| W19-S6-07 | P3  | STALE  | the r2037 ledger section is headed ``(`open`)`` for a row that was fixed                                                            | `Spellbook.py:32–73`       |

### Coordinator rows (2 P3)

| Id   | Sev | Kind  | Finding (short)                                                                                                                                                                                                                                                     |
| ---- | --- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CO-1 | P3  | STALE | six `seam/not-started` ledger rows whose target module **exists, is imported and is verified** (`Slider.js` ← `CHUImporter.js:30`, `GemMarkup.js` ← `TextArea.js:20`, `TTFFont.js`, `TTFFontManager.js`, `GUIFactory.js`, `ViewInterfaces.js`)                      |
| CO-2 | P3  | STALE | the task census the reports quote ("1 259/1 259 methods") covers `kind === "port"` only (`port-methods.mjs:130`) — 53 `seam` + 65 `parser` ledger entries (29 of them partial/not-started) are outside it, so the number must always be quoted with its denominator |

## 5. Failure families this wave isolates

1. **A seam filled after its consumer captured it** (P2, the wave's only class with a _proven dead_ fix):
   `buildFxOpcodes` snapshots the bag; the fill-in loop runs 15 lines later. The generic prevention is an
   **order assertion** — for every builder that copies its ctx, assert the copy carries every name the
   handler reads, not that the _source object_ does. Wave 18's own pin asserted the source.
2. **A control object whose bag lacks the names its bodies read** (P2 ×4): `GameControl` reads four names
   that exist on _other_ bags (`checkVariable`, `inCutSceneMode`, `endDialog`, `setDictionary`). The
   prevention is wave 18's context census, applied per-instance rather than per-file.
3. **A constant named right, masked wrong** (P2 ×2): `SpecialSpell.AreaTarget` (32 vs `1`),
   `Animation.Flags.Once` (8 vs `1`). Both files carry the correct constant **in the same tree**. A gate
   that resolves `X & <literal>` against the enum the comment names would have caught both.
4. **A law implemented twice, once wired** (P3): `changeMap` exists as `GameControl.changeMap`
   (`GameControl.js:573`) and as boot's helper (`boot.js:4750`); the class copy is the broken one.
5. **An instrument that cannot see its own class** (P3 ×3): comments in the unsupplied-service scan, a
   range-name acceptance in the cite gate, a `kind` filter in the method census. All three are one
   predicate each, and all three hid P2s.

## 6. Wave-18 disposition (spot-checked, content-verified, not re-derived from the ledger)

| Slice | Rows re-checked | Verdict                                                                                                                        |
| ----- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| S1    | 5/5             | **`W18-S1-01` NOT fixed** (see `W19-S1-01`); `W18-S1-02` fixed; the movie member, `writeGame` gate, `CachePath`, TLK memo hold |
| S2    | 5/5             | all five confirmed fixed                                                                                                       |
| S3    | 4/4 + `MV-1`    | all four confirmed fixed; **`MV-1` still open** (2 of 17 `MoveTag` traces)                                                     |
| S4    | 12/12           | all fixed, **but `W18-S4-02` only half landed** → `W19-S4-04`                                                                  |
| S5    | 9/9             | all confirmed fixed                                                                                                            |
| S6    | 8/8             | 7 fixed outright; **`W18-S6-03` half** → `W19-S6-01`                                                                           |

Two wave-18 statements are corrected by content this wave: `W18-S1-01`'s closure was **inert** (above),
and two of the wave's "0 missing / 0 extra" numbers are only true with their qualifiers (24 aliases +
5 documented extra actions; methods over `port/partial` only).

Two blind spots from wave 18 §9 are **closed clean**: `PathFinder.FindPath` + `BucketPriorityQueue` +
the scheduler/worker thread fold (S2) and `View`/`Window`/`WindowManager`'s draw + clip stack (S5);
`GameControl.js` is now read end-to-end (S5), as is `Actor.PerformAttack`'s `pcf_*` residue — and its
`levelChangePCFs` `!third` gate was **disproven** as a divergence (upstream has it too, S3).

## 7. What this wave did not do

- **No fix.** All 40 rows are `open`. Rule 20 is satisfied by this file existing first; the fix round is a
  separate, later round.
- **No data-shaped probes.** `W19-S3-01` needs an IWD2 multi-book CRE census; `W19-S5-02` needs a PST save
  with `AR0500_Visited`; `W19-S1-02` needs a real movie-viewed round-trip. Each is stated in its slice §6
  rather than guessed.
- **No test added** — same reasoning as wave 18: every P2 above is cheap to pin once fixed.
- **No manifest/pending change.** `CO-1`/`CO-2` and the `GAP` rows should enter the `pending` queue in the
  round that opens the fix work. Only the generated status page moved, because the ledger gained 42 open
  rows: [`port-status.md`](../../port-status.md) now reads **49 open rows (0 P0 · 0 P1 · 14 P2 · 31 P3)** — the
  seven pre-existing ones plus this wave's.

**Still unread after five waves** (the remaining risk, ranked by the auditors): `TextContainer.js`
(1 115 lines — now the single highest-value unread file), the MVE/BIK pixel decoders (~5 700 lines, no
decode vector), `Interface.js`'s ~2 500 `Init*`/`Load*` lines, ~330 FX + ~100 IWD + ~16 PST opcode bodies,
`GSUtils.js`'s `beginDialog` limbs, `EffectQueue.js`'s 1 800 lines past the contract surface, and
`AREFormat.js`'s section readers.

Probes parked under `grb-tmp/audit19/` (never committed, rule 16): `BRIEF.md`, `census.txt`,
`vendored-census.mjs`, `method-census.mjs`, `fxctx-snapshot.mjs`, `bagcensus.mjs`, `bagkeys.mjs`,
`readcensus.mjs`, `openrows.mjs`, plus each slice's own (`s4-fxctx*.mjs`, `s6-links.mjs`,
`s6-guiconsts.mjs`, `s2-census.mjs`, `s5/`).

## 8. Fix round (r2204) — 43 of 46 rows closed, three left open

Three fixer subagents (S1/S2, S3/S4, S5/S6) worked the ledger in parallel, each row re-derived from
the oracle rather than from this report, and the coordinator folded their work plus the facade,
GameControl, CREImporter and instrument fixes. Every closed row carries a pin that fails when the
patch is reverted; the rows moved verbatim to
[`found-issues-archive.md`](../../found-issues-archive.md#2026-12-08--r2204--wave-19-fix-round-43-of-46-rows-13-p2-30-p3),
newest first. What is still open:

| Id          | Why it stayed open                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `W19-S4-06` | `IWDOpcodes`' TurnUndead `<RESOURCE>` write still targets the GUI dictionary, and its pin (`r1590-iwdopcodes-turnundead.test.js:168`) asserts the wrong store — the row needs the _test_ rewritten first, which is its own round.                                                                                                                                                                                                        |
| `W19-S4-07` | The four `StoreSession` `Store.addItem` sites pass no shopper bag, so a trigger-carrying store logs a spurious warning on deposit. A behaviour-neutral fix needs the store's deposit path to know the selected PC, which is the same seam `W18-S4-02` opened — deliberately not rushed inside a 43-row round.                                                                                                                            |
| `CO-3`      | **Closed in r2206.** The backlog was mostly the gate's model: two thirds of the 324 came from name lists (`A/B`, `A, B`), multi-range blocks, `GemRB.X` binding cites, variable/`typedef` declarations, substring matches (`PC` vs `GetFirstSelectedPC(`) and the wrong one of a name's spans (`pst/PortraitWindow.py`). Six rules plus ~110 re-anchored cites took it to 0/0, and both ceilings are 0 — the strict rule is the default. |

Three of this report's own numbers were corrected while fixing, and the corrections live in the
archive rows: `W19-S1-07(a)` is **disproven** (`CSubbandDecoder::block_size` is `1 << lev_cnt`, not
ACM's block size), `W19-S1-09`'s bare `ACMReader.cpp:104` points seven lines into
`ReadSamplesIntoChannels` (the constant is at `:97`), and `W19-S4-07`'s warning census missed the four
`StoreSession` deposit sites wave 18 counted. Four deviations are kept and recorded in
[`decisions.md`](../../decisions.md): `saveConfig`'s `false`-on-failure, ACM `amplitude`'s domain refusal,
`subtitleAtFrame`'s logged end-of-table branch, and `applyNamedEffect`'s missing timing parameter.

**CO-3 (r2206)** closed the instrument backlog: `check-oracle-cites` now reads a declaration as a
declaration (a call shape, a member/variable, a `typedef struct`, or a `GemRB_X` binding), treats a
name list or a multi-range block as prose, matches names as whole words, and judges a cite against the
span nearest it. That plus ~110 re-anchored cites leaves 0 off-start / 0 early / 0 off-definition and
both ceilings at 0, so no new drift can pass. Every rule is pinned by a fixture that fails when the
rule is removed (`scripts/check-oracle-cites.test.js`, 17 cases).

Two engine additions came out of the gate itself, both logged and pinned: `Map`'s
`updateTraversabilityCache` answers "not updated" for a map with no tile grid yet (the scheduler now
walks every map, `PathFinderScheduler.cpp:477–481`), and `cheatEnabled` answers "off" when no boot
config is injected (`Interface.h:710–713`). The verified tier moved 969 → 968 because
`dumpMaxValues` sits inside `#if 0` upstream and can no longer claim a parity pin; the baseline was
lowered with the reason recorded.
