# Parity verification wave 14 — the port vs the GemRB oracle (2026-12-05)

Owner request: a second full 1:1 port-parity verification run by six independent auditors, with a
detailed report of **missed files / methods / functionality** and of **other bugs and issues**.
This file is the consolidated record; the six per-slice reports hold the evidence
([`audit-parity-wave14-2026-12-05/`](../../audit-parity-wave14-2026-12-05)), and the per-row ledger
entries are in [`found-issues.md`](../../found-issues.md).

Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304`.
Branch `truthfulness-sweep`, tree `12a4416d` (r1747), clean. **No engine, test, ledger or doc file
was modified by this wave** — it is a verification wave; the fix order is scoped in
[§10](#10-recommended-fix-order). All 61 rows are `open` in the ledger.

## 1. Verdict

**The machinery is complete; the wiring of a handful of laws, and the record of several wave-13
fixes, are not.**

- **Missed files: none at `core` level.** 132/132 `core/**/*.cpp` have a same-named JS module. The
  only core headers without a same-named module are the seven abstract `*Mgr.h` plugin interfaces
  (`ActorMgr`, `AnimationMgr`, `EffectMgr`, `SpellMgr`, `StoreMgr`, `TableMgr`, `WorldMapMgr`),
  whose contracts live in the importer plugin that implements each one (CRE, BAM/Animation, EFF,
  SPL, STO, 2DA, WMP) — a name substitution, not a gap. 46 of 47 plugin
  directories exist (`Tracy`, a profiler, is the only absentee). What is _not_ covered is the
  `GUIScripts` tail (82 of 208 `.py` files) — 50 files / 44 basenames, of which 22 are `iwd2/`,
  4 `pst/`, 3 `bg1/`, 2 `iwd/`, 3 `demo/`, 1 `test/`, 1 `bg2/Autodetect.py` and 14 are shared/root
  modules (§7.1).
- **Missed methods: 43 core names** (98.2 % of 2377 definitions once the three link-table files are
  excluded) — all resolved to a fold, a threading limb or a host-seam stub by the `port:methods`
  audit or the owning slice, with no unexplained behaviour left behind them. Wave 13 closed 5 of
  them; **none regressed**. The plugin-level gaps are separate and real:
  `AREImporter::AdjustPSTFlags` (S3-11) and the CRE version arms (S4-03).
- **Missed functionality** is concentrated and small: the ARE V9.1 writer limbs and `AdjustPSTFlags`
  (S3-02…S3-04, S3-11), `MoviePlayerControls` (S2-02), the `CustomFonts` search source (S2-06), the
  dead `initAudio*` wrappers (S2-07), the dead avatar-table chain behind `updateAnimationID`
  (S1-01), the PST `spwi102` soak (S1-08), and **67 of the 278 Python-facing `GemRB` names**
  (S5-02/S6-02).
- **61 findings: 0 P0 · 0 P1 · 9 P2 · 52 P3.** Kinds: `BUG` 20 (2 dual-tagged) · `STALE` 18 ·
  `TEST-GAP` 6 · `DEVIATION-UNDOCUMENTED` 6 · `MISSING-FEATURE` 5 · `SILENT-FAILURE` 3 ·
  `LOOP-OOM` 3 · `GAP` 1 · `HOST-LEAK` 1.
- **The dominant defect family has changed since wave 13.** Wave 13's biggest class was
  documentation drift (47 % of rows). This wave's biggest class is **wiring**: a law ported
  correctly and then handed to a service key, instance field or wrapper that nothing ever supplies
  (S1-01, S1-02, S1-03, S1-05, S5-01, S5-07, S6-03, plus the dead `initAudio*` wrappers) — eight
  rows that all pass their tests because the pin either stubs the method it verifies or builds the
  actor with `{}` services.
- **Two independent slices found the same 67-name hole from opposite directions** (S5 from the
  `PY_BINDINGS` table, S6 from the test's filter): the claimed "278/278 Python surface" is 211,
  and the "oracle-gated" test skips exactly the families where the 67 are missing.
- **No P0 and no P1.** Nothing found here breaks boot or produces a wrong common BG2:EE combat,
  quest or UI result. The gate is green (5991 tests) and the oracle-cite and purity gates are clean.
- **Residual risk is unchanged and now precisely bounded**: `Actor.performAttack` (345 lines), the
  `Actor` sound bank / item-use / hide-in-shadows / `applyClab*` bodies, the movie decoders'
  bitstreams, `ACMReader`'s tables, `SDL20Video`'s pixel loops, ~60 of the 82 `GUIScripts` bodies,
  and the ~600 non-trivial BCS handler parameter plumbings stay censused-not-read (§9).

## 2. Method

Six auditors ran in parallel on disjoint, directory-level scopes, each following one shared brief
(`grb-tmp/audit/wave14/BRIEF.md`) and the project's own recheck method
([`parity-recheck-plan.md`](../../parity-recheck-plan.md) §2–§4). Wave 14 was scoped **against wave 13's
own stated blind spots**: each slice had to (a) re-verify its wave-13 fixes in code _and_ in their
pinning tests, (b) deep-read every file wave 13 marked `mechanical only`/`censused`, (c) sweep the
siblings of each wave-13 fix, and (d) cover the remainder no report had named.

| Slice | Scope                                                                                                                                                                           | Report                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| S1    | **`Actor` deep read** (11 227 lines — wave 13's named residual risk) + `Scriptable`, `CombatInfo`, `PCStatStruct`, `Selectable`, `OverHeadText`, `CombatDetails`                | [01-actor-combat-stats.md](../../audit-parity-wave14-2026-12-05/01-actor-combat-stats.md)             |
| S2    | engine spine: `Interface`, `Core`, `boot.js`, timers, resources/streams/strings/logging, video + audio seam, media/archive plugins, `packages/{platform-node,platform-web,sdl}` | [02-spine-platform.md](../../audit-parity-wave14-2026-12-05/02-spine-platform.md)                     |
| S3    | `Game`, `Map`, world map, persistence, pathfinder stack, area/map formats (ARE/WED/TIS/WMP/GAM/SAV/PVRZ), world entities                                                        | [03-map-campaign-persistence.md](../../audit-parity-wave14-2026-12-05/03-map-campaign-persistence.md) |
| S4    | effects & opcodes (handler depth), rules/tables, items/inventory/stores, spellbooks, projectiles, chargen, importers                                                            | [04-rules-effects-items.md](../../audit-parity-wave14-2026-12-05/04-rules-effects-items.md)           |
| S5    | GUI engine, fonts/text, draw order, animation, image plugins, `GUIScript` bridge                                                                                                | [05-gui-render-animation.md](../../audit-parity-wave14-2026-12-05/05-gui-render-animation.md)         |
| S6    | BCS links + `ScriptEngine`, dialog/journal/display, all 82 `GUIScripts`, the Python binding surface                                                                             | [06-script-layer-guiscripts.md](../../audit-parity-wave14-2026-12-05/06-script-layer-guiscripts.md)   |

Depth is stated honestly in each report and summarised in §9. Headline depths: **S1** censused
100 % of `Actor::` (294/294 names, 51/51 PCF indices, 256/256 `maximum_values` values diffed) and
read ~35 % of its lines; **S2** deep-read 18 files and swept the rest; **S3** deep-read the whole
pathfinder stack plus every ARE/WED put/parse limb; **S4** branch-diffed 35 opcode handlers and ran
a 462-pair field-use census; **S5** deep-read `GameControl`, `CharAnimations`, `Font`,
`WindowManager`/`Window`/`View`; **S6** read ~600 lines of `GUISTORE`, all of `GUIJRNL`/`Game`/
`GUICG22` and re-derived all 1189 BCS registration rows.

## 3. Gate baseline and whole-engine mechanical evidence

Run by the coordinator on the audit tree:

| Gate                                                           | Wave 13                                         | **Wave 14**                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `npm test` (BG2:EE real data, 4 GiB tree guard, concurrency 4) | 5828 passed / 0 failed / 211 skipped            | **5991 passed / 0 failed / 211 skipped / 0 cancelled** · 165 s · peak tree RSS **2.09 GiB** (ceiling 4.00) |
| `scripts/check-oracle-cites.mjs`                               | 16 303 cites, no stale ranges                   | **17 309 cites, no stale ranges**                                                                          |
| `scripts/engine-purity.mjs`                                    | 0 errors, 0 host-vocabulary warnings, 437 files | **0 / 0, 436 files**                                                                                       |
| `scripts/port-methods.mjs --audit`                             | 1015/1015 over 21 class-based partial files     | **1305/1305 over 22**                                                                                      |
| core `.cpp` with a same-named JS module                        | 132/132                                         | **132/132**                                                                                                |
| plugin directories vs upstream                                 | 46 / 47 (`Tracy` absent)                        | **46 / 47**                                                                                                |
| method-name coverage, link tables excluded                     | 2329/2377 = 98.0 % (48 absent)                  | **2334/2377 = 98.2 % (43 absent)**                                                                         |
| exports without a rule-1 cite                                  | 508/2386 = 21 %                                 | **515/2565 = 20.1 %**                                                                                      |
| empty `catch {}`                                               | 0                                               | **0**                                                                                                      |
| `while(true)`/`for(;;)`                                        | —                                               | **17 in 13 files**, each triaged by its owning slice                                                       |
| engine test files                                              | —                                               | **900** (+ `scripts/`, `apps/`)                                                                            |
| engine modules never imported by a test                        | —                                               | **94 / 436** (signal, not 94 gaps — §7.3)                                                                  |

The memory probe (rule 22) flagged two real-data cases at 750 M / 764 M RSS
(`save-pipeline-real`, `save-filesystem`); neither breached the 1 GB heap cap and neither is a
retained-module leak. **Wave 13's five closed method gaps are exactly its own fixes**
(`AddGlyph`, `CreateGlyphIndex`, `DumpToScreen`, `GlyphForChr`, `CombatInfo::dump`) and **no name
regressed** into absence.

## 4. Wave-13's 97 rows, re-checked: 91 verified, 5 wrong, 6 tests too weak

Every slice re-verified the wave-13 rows inside its scope **in code and in the pinning test**, not
by trusting the archive row.

| Slice                | Rows checked | Fix correct | Fix present but **wrong / overstated** | Pin inadequate                                                               |
| -------------------- | ------------ | ----------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| S1 (wave-13 S3 rows) | 9            | 9           | 0                                      | 1 — cite test pins a closed list of 26                                       |
| S2 (wave-13 S1 rows) | 21           | 21          | 0                                      | 2 — memo bound test only covers `tables`; `GemRB.log` test drives fake sinks |
| S3 (wave-13 S2 rows) | 18           | 17          | 0 (1 correctly `disproven`)            | 1 — writer's version branches unpinned                                       |
| S4 (wave-13 S4 rows) | 15           | 15          | 0                                      | 1 — `bonusSpells` guard unpinned                                             |
| S5 (wave-13 S5 rows) | 19           | 14          | **4** — S5-01, S5-02, S5-03, S5-06     | 2 (S5-17/S5-01 cluster)                                                      |
| S6 (wave-13 S6 rows) | 9            | 8           | **1** — `w13/S6-05`                    | 2 (the `hasinnateability` pin, the binding census)                           |
| **total**            | **91 / 97**  | **84**      | **5**                                  | **9**                                                                        |

The five wrong/overstated rows are one defect and two claims plus two code slips:

1. **The Python surface** — `w13/S5-01`, `w13/S5-02` and `w13/S5-03` all assert 278/278; the real
   figure is 211/278, and the "oracle-gated" test filters out exactly the missing families
   (S5-02, S5-03, S6-02, S6-07).
2. **`w13/S5-06` (glyph atlas)** — code correct, recorded justification false: `Font.cpp` blits and
   maps the same rows for both signs of `pos.y`; the port's own `blitGlyphToCanvas` drops
   upstream's `+ glyph.pos` (S5-05).
3. **`w13/S6-05` (spontaneous cast)** — present but passes the book-type **mask** where the
   binding shifts again, so the feature still does not work (S6-01).

Nine rows' pins could not fail: closed cite lists (S1-06), a stub of the method under test (S1-01),
fake sinks for an unexported writer (S2-01/S2-03), a writer test that always builds V1.0 (S3-09), a
happy-path-only `bonusSpells` fixture (S4-02), and two oracle-gated tests that filter their own
subject (S5-03, S6-07).

## 5. Findings — all 61

Severity: **P0** unplayable · **P1** wrong BG2:EE gameplay result · **P2** rare path or
record-level falsehood · **P3** future-game / cosmetic / housekeeping.

| #     | Sev    | Kind                    | Port                                                                       | Oracle                                                                   | Finding                                                                                                                                                                                                                                                                 | Conf   |
| ----- | ------ | ----------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| S1-01 | **P2** | BUG                     | `core/Scriptable/Actor.js:10128–10150`                                     | `Actor.cpp:252–259,2251–2270,11515–11545`                                | `updateAnimationID` reads `avBase`/`avPrefix`/`avStance` as instance fields that nothing assigns (upstream file-statics); `newAnimID` is always 0 so it returns 1 — sex-change avatar bump dead, `FillPlayerInfo`'s −1/−2/−3 arms unreachable; its pin stubs the method | high   |
| S1-02 | P3     | BUG                     | `Actor.js:1782–1785`                                                       | `Actor.cpp:10391–10395,72–73,2168–2190`                                  | `getSkillStat` reads `this.skillstats`, never assigned → always −1 → the IWD2 skill-penalty loop breaks at i = 0                                                                                                                                                        | high   |
| S1-03 | P3     | BUG                     | `Actor.js:10814–10826`                                                     | `Actor.cpp:1196–1207`                                                    | `pcf_stat` asks `svc().hasEffectWithParam`, a key no provider has → `MinimumBaseStats` immunity ignored when `DEATH_ON_ZERO_STAT` fires (IWD2/PST)                                                                                                                      | high   |
| S1-04 | P3     | DEVIATION-UNDOC         | `Actor.js:2953`                                                            | `Actor.cpp:2808–2810,11742–11749`                                        | `svc()`'s `hasPlayerClass: () => false` is the only gate default that does not delegate to the actor; `{}`-services actors silently skip `RefreshPCStats`/`RefreshHP` in the harness                                                                                    | high   |
| S1-05 | P3     | BUG                     | `Actor.js:2166`                                                            | `Actor.cpp:6694–6698`                                                    | `setBaseAPRandAB` service has no provider → IWD2 `third` APR is the bonus alone                                                                                                                                                                                         | high   |
| S1-06 | P3     | STALE                   | `Actor.js:2186,2210,6251–6252,6874,8725`                                   | `Actor.cpp:2365–2391,2394–2406,11751–11763,10397–10419,3031–3156`        | five wrong `Actor.cpp` cites plus a duplicate "verified" doc comment on `getArmorCode` survive r1719 (the S3-04 family)                                                                                                                                                 | high   |
| S1-07 | P3     | STALE                   | `PCStatStruct.js:165,253,288,302,317,326,340`                              | `PCStatStruct.cpp:33–39,131–168,172–182,225–236,238–248,250–262,264–272` | seven `PCStatStruct.cpp` cites are shifted 4–8 lines early (whole block from a stale listing)                                                                                                                                                                           | high   |
| S1-08 | P3     | MISSING-FEATURE         | `Actor.js:3941–3948,3945–4027`                                             | `Actor.cpp:7748–7758`                                                    | PST `spwi102` `ACVsDamageTypeModifier` soak dropped; the scope note wrongly claims the IWD2 ironskin arm is unmodelled (it is ported at `:3979–3986`)                                                                                                                   | high   |
| S1-09 | P3     | BUG                     | `Actor.js:1942,2086,2111,2203,2235,2318,2390,2429`                         | `Actor.cpp:10442–10452` vs `:10423–10439`                                | eight boolean feat gates call `getFeat()` where upstream calls `HasFeat()` (`-1` truthy, feat-stat `0` falsy)                                                                                                                                                           | medium |
| S2-01 | **P2** | LOOP-OOM                | `boot.js:1963–1972`, `Logging/Logger.js:125–132`                           | `Logging.cpp:98–118`, `Logger.cpp:48–60`                                 | the `GemRB.log` sink keeps the whole session in one string and truncate-rewrites the file on every message: O(n²) sync I/O, unbounded retention; the writer is unexported so its pin sees fake sinks                                                                    | high   |
| S2-02 | **P2** | MISSING-FEATURE         | `MoviePlayer.js:176–219`                                                   | `MoviePlayer.cpp:41–94,128–141`                                          | `MoviePlayerControls` is never installed: no key or click skips a movie, `s` never toggles subtitles                                                                                                                                                                    | high   |
| S2-03 | P3     | LOOP-OOM                | `boot.js:1592,5047`                                                        | rule 21                                                                  | `wrapped` and `guiFamilyProbeCache` grow unbounded, and `wrapped` defeats the new 256-table cap by retaining the parsed table                                                                                                                                           | high   |
| S2-04 | P3     | BUG                     | `Interface.js:2085–2089`                                                   | `Interface.cpp:2466–2474`                                                | `gsUpdate` reports "clock advanced" when no timer seam exists → `updateScripts` runs on a frozen clock                                                                                                                                                                  | high   |
| S2-05 | P3     | BUG                     | `boot.js:6093–6106,6115–6129`                                              | `Interface.cpp:1052,1060`                                                | `lastGameUpdate` is re-sampled after the frame instead of Main's own `time`; the in-frame write is dead, so a tick can slide a frame                                                                                                                                    | high   |
| S2-06 | P3     | MISSING-FEATURE         | `InterfaceConfig.js:57,185`                                                | `Interface.cpp:425`                                                      | `CustomFontPath` is parsed but the `CustomFonts` search source is never added                                                                                                                                                                                           | high   |
| S2-07 | P3     | MISSING-FEATURE         | `Interface.js:912,932,947`                                                 | `Interface.cpp:1095–1148`                                                | three of the five `initAudio*` laws split out by r1736 have no caller (behaviour lives inline in boot)                                                                                                                                                                  | high   |
| S2-08 | P3     | STALE                   | `NullSound.js:5` + ledger + `port-files.md:519`                            | `NullSound.cpp/.h`                                                       | a real 1:1 port is still labelled `replaced`                                                                                                                                                                                                                            | high   |
| S2-09 | P3     | DEVIATION-UNDOC         | `WAVReader.js:172–198`                                                     | `WAVReader.cpp:81–110`, `OpenALAudio.cpp:617–625`                        | the 8-bit channel-split path converts instead of copying raw bytes (upstream copies garbage); undocumented                                                                                                                                                              | high   |
| S2-10 | P3     | BUG                     | `MoviePlayer.js:198`                                                       | `MoviePlayer.cpp:91`, `Video.cpp:121–140`                                | `swapBuffers()` loses upstream's `0` (refresh cap → 30) and an absent seam counts as success, so a never-ending codec spins                                                                                                                                             | high   |
| S2-11 | P3     | STALE                   | `SlicedStream.js:88–97` + decisions                                        | `SlicedStream.cpp:82–99`                                                 | the fix's comment says a short-read tail "stays zeroed"; upstream is uninitialized                                                                                                                                                                                      | high   |
| S2-12 | P3     | BUG                     | `Audio/Playback.js:250–254`                                                | `Audio/Playback.cpp:211–220`                                             | `housekeeping` copies the whole live-source set on every play instead of erasing in place                                                                                                                                                                               | high   |
| S3-01 | **P2** | LOOP-OOM                | `Rest.js:48–54`                                                            | `Game.cpp:2065–2076`                                                     | the `Rest\|HealAll` arm loops while injured and the caster still has the spell with no progress argument; a `splspec.2da` row with heal estimate 0 hangs the rest (upstream-faithful, rule 21 forbids it)                                                               | medium |
| S3-02 | P3     | BUG                     | `AREFormat.js:927,950–1032`; `AREImporter.js:862`                          | `AREImporter.cpp:1688,1805–1832,2272–2281,1893–1896`                     | the writer emits an `AREAV9.1` signature over a V1.0 body (no `origAreaDiff` block, no V9.1 actor stub, no `FixIWD2DoorFlags`) — it cannot read back its own output                                                                                                     | high   |
| S3-03 | P3     | BUG                     | `AREFormat.js:1027–1032`                                                   | `AREImporter.cpp:1869–1874`                                              | the `AUTOMAP_INI` `0xffffffff` dword (and 52-byte fill) is never written, so a PST area cannot round-trip                                                                                                                                                               | high   |
| S3-04 | P3     | BUG                     | `AREFormat.js:1010–1032`                                                   | `AREImporter.cpp:1730–1746,1861–1868`                                    | `InfoPointsOffset`/`VerticesOffset`/`RestHeader` written as 0 for empty sections and no rest block when `restHeader` is null, where `PutHeader` always writes live offsets                                                                                              | high   |
| S3-05 | P3     | DEVIATION-UNDOC         | `AREImporter.js:287–294,333–338`                                           | `AREImporter.cpp:755–775,887–910`, `Polygon.cpp:16–32`                   | ARE door/container outlines with <3 vertices or a zero-extent bbox are dropped; r1741 gave the WED sibling the `{rasterize:false}` shape and did not sweep here                                                                                                         | high   |
| S3-06 | P3     | BUG                     | `AREImporter.js:656–658`                                                   | `AREImporter.cpp:1955–1974`                                              | door-sound sanitising blanks a sound equal to _any_ `defsound.2da` row instead of the four `DEF_*` slots                                                                                                                                                                | medium |
| S3-07 | P3     | STALE                   | `PathFinder.js:332,365`                                                    | `PathFinder.cpp:100–131`                                                 | the `TODO(unverified)` block and JSDoc still claim "request-local search arrays" while the code uses the module-scope stamped `searchState`                                                                                                                             | high   |
| S3-08 | P3     | STALE                   | `AREFormat.js:880–889`                                                     | `AREImporter.cpp:2558–2614`                                              | the writer's header still claims "V1.0 only" and "tile objects emitted as zeros" though it emits tiles, note ids and a V9.1 signature                                                                                                                                   | high   |
| S3-09 | P3     | TEST-GAP                | `test/are-write.test.js`                                                   | `AREImporter.cpp:1805–1832,1869–1874,2272–2281`                          | no pin exercises the V9.1 branch, the `AUTOMAP_INI` dword or the empty-section offset pairs (every case is V1.0)                                                                                                                                                        | high   |
| S3-10 | P3     | BUG                     | `AREFormat.js:1248–1262`                                                   | `AREImporter.cpp:2493–2506` vs `:1406–1430`                              | the writer drops the open/closed tile _indices_ the reader consumes; upstream has the same asymmetry but the port's own writer→reader loop loses the tile list silently (no log)                                                                                        | medium |
| S3-11 | P3     | MISSING-FEATURE         | `AREFormat.js` (absent), `AreaAnimation.js:38`                             | `AREImporter.cpp:1637–1676,1215–1222`                                    | `AdjustPSTFlags` has no JS counterpart: a PST area's animation flags are read raw instead of being cleared/remapped                                                                                                                                                     | high   |
| S4-01 | P3     | STALE                   | `Spellbook.js:26,27,28,34,106,115` (+ uncited `:43–59`)                    | `Spellbook.h:27,30,33–38,40–46,74–78,80–84,49–72`                        | every header-constant cite in `Spellbook.js` is 7–15 lines early and the whole spell-type block is uncited (unfixed sibling of w13/S4-05)                                                                                                                               | high   |
| S4-02 | P3     | TEST-GAP                | `Spellbook.js:670–682`                                                     | `Spellbook.cpp:666`                                                      | w13/S4-14's short-row guard has no pin (only a 3-column happy path); the assert→log normalisation has no decision entry                                                                                                                                                 | high   |
| S4-03 | P3     | STALE                   | `CREImporter.js:6,1014–1018` + ledger                                      | `CREImporter.cpp:453–471,480–541`                                        | the header and ledger say "100 % verified" while `parseCre` accepts one of upstream's five CRE signatures                                                                                                                                                               | high   |
| S4-04 | P3     | SILENT-FAILURE          | `plugins/FXOpcodes/handlers.js:284–292`                                    | `FXOpcodes.cpp:983–989`                                                  | `fxAcVsDamageTypePerType` optional-chains the two inventory reads upstream always makes                                                                                                                                                                                 | high   |
| S4-05 | P3     | SILENT-FAILURE          | `handlers.js:791–792,1060–1061`                                            | `FXOpcodes.cpp:3078–3083,3159–3174`                                      | disease/blind timing default `gameTime ?? 0` and `defaultTicksPerSec ?? 15`; a missing game makes `0 % n === 0` damage every cycle, with no log                                                                                                                         | medium |
| S4-06 | P3     | STALE                   | `handlers.js:4,10,23–27`; `IWDOpcodes.js:4,12–16`; `PSTOpcodes.js:5,12–16` | the three registration tables                                            | all three module headers still describe a partial first slice at 99/99/80 % while 375/113/25 names are bound with bodies                                                                                                                                                | high   |
| S4-07 | P3     | TEST-GAP                | `test/fxopcodes.test.js` + tree                                            | the 498 registered names                                                 | 65 registered opcode names are never named in any test, including BG2-path `Cure:Nondetection`, `Item:CreateMagic`, `Reveal:Tracks`                                                                                                                                     | high   |
| S4-08 | P3     | DEVIATION-UNDOC         | `EffectQueueFactory.js:1–26`                                               | (no oracle counterpart)                                                  | the invented module-cycle seam is on `Spell::GetEffectBlock`'s path with no `decisions.md` entry                                                                                                                                                                        | medium |
| S5-01 | **P2** | BUG                     | `GUI/GameControl.js:2778`                                                  | `GameControl.cpp:431–435`                                                | key-scroll cancellation reads `services.isReceivingEvents`, a key no provider supplies (the inherited `View.isReceivingEvents` is the real law), so held arrow keys keep panning under an open window                                                                   | high   |
| S5-02 | **P2** | STALE + MISSING-FEATURE | `plugins/GUIScript/GUIScript.js:2538`                                      | `GUIScript.cpp:12811–13136`                                              | `PY_BINDINGS` holds **211 of 278** upstream `GemRB` names while the code comment, `decisions.md:746` and `port-files.md:510` claim 278/278                                                                                                                              | high   |
| S5-03 | **P2** | TEST-GAP                | `test/r1720-python-bindings-gui.test.js:380–421`                           | `GUIScript.cpp:12811–13136`                                              | the "oracle-gated" name test `continue`s over every name outside the `Button_/Control_/View_/Table_/Window_` families — exactly where the 67 are missing                                                                                                                | high   |
| S5-04 | P3     | STALE                   | `port-manifest.done.json` GUIScript row                                    | —                                                                        | the row still says `functions: 13` while the w13/S5-03 archive row claims 291                                                                                                                                                                                           | high   |
| S5-05 | P3     | STALE                   | `GUI/TextSystem/Font.js:53–78,134–139`                                     | `Font.cpp:20–61,104,107`                                                 | the r1745 "rectification" note asserts a `Font.cpp` bug that does not exist (blit and mapped rows agree for both signs); the port's blit drops `+ glyph.pos`                                                                                                            | high   |
| S5-06 | P3     | BUG                     | `plugins/BAMImporter/BAMImporter.js:227`                                   | `BAMImporter.cpp:280–289`                                                | `getPalette()` passes `hasColorKey=true` + `compressedColorIndex` where `Paletted8Bit(palette)` uses the defaults (false, 0)                                                                                                                                            | high   |
| S5-07 | P3     | BUG                     | `GUI/GameControl.js:2765`                                                  | `GameControl.cpp:419`                                                    | `updateCursor()` is gated on `pointerOverWorld`, a flag whose only writer sets it `true`; upstream calls it unconditionally                                                                                                                                             | high   |
| S5-08 | P3     | STALE                   | `GUI/GameControl.js:225,1620`                                              | `GameControl.cpp:1683`                                                   | the ctor comment claims `core->config.EdgeScrollOffset` but boot never supplies it, so the value is 0 (config default 5)                                                                                                                                                | high   |
| S5-09 | P3     | DEVIATION-UNDOC         | `GUI/GameControl.js:2255–2259`                                             | `GameControl.cpp:2355` + `Map.cpp:1922`                                  | `performSelectedAction` invents a third `getActorAt` argument (the main selected actor as checker); upstream passes none                                                                                                                                                | high   |
| S5-10 | P3     | STALE                   | `GUI/WindowManager.js:484`                                                 | `WindowManager.cpp:499–529`                                              | the corrected `DrawCursor` cite window still ends two lines early                                                                                                                                                                                                       | high   |
| S5-11 | P3     | GAP                     | `Video/AreaView.js:28,346`                                                 | `TileOverlay.cpp:75,81`                                                  | the overlay bake hard-codes alpha 0.5 and always uses the WED secondary index, where upstream gates both on `LAYERED_WATER_TILES` (false for BG1)                                                                                                                       | high   |
| S5-12 | P3     | BUG                     | `GUI/TextSystem/Font.js:338`                                               | `Font.cpp:551–555`                                                       | `stringSizeWidth` drops the `ieWord` wrap on `chrW -= kerning` that `stringSize` in the same file keeps                                                                                                                                                                 | medium |
| S5-13 | P3     | HOST-LEAK               | `core/Video/AreaView.js` (540 loc)                                         | `TileOverlay.cpp` + `Map.cpp` `DrawMap`                                  | a host-side raster bake lives in engine core, duplicates the ported `Map.drawMap` order, has 27 test consumers and no decision entry for its continued existence                                                                                                        | medium |
| S6-01 | **P2** | BUG                     | `GUIScripts/ActionsWindow.js:825,1122–1127` + `GUIScript.js:2138–2142`     | `GUIScript.cpp:11148–11172`, `ActionsWindow.py:1102–1125`                | the shift-cast path passes the book-type **mask** (`1 << bookType`) where the binding shifts again (`1 << type`), so it rebuilds the wrong spellbook, logs "did not resolve" and casts the original spell                                                               | high   |
| S6-02 | **P2** | STALE                   | `GUIScript.js:2355–2361,2538`, `decisions.md:746`, `port-files.md:510`     | `GUIScript.cpp:12810–13101`                                              | the 278/278 claim is false by 67 names; those names are reachable only under the port's camelCase facade spelling                                                                                                                                                       | high   |
| S6-03 | P3     | SILENT-FAILURE          | `GameScript/GameScript.js:263–290`, `GSUtils.js:2020–2037`                 | `GSUtils.cpp:2529–2548`                                                  | 43 `runtime.*` seams are still boot-patched with no declared member; `addXPCore` reads three behind `?.`, so an unbooted runtime silently drops the XP line and its sound                                                                                               | high   |
| S6-04 | P3     | DEVIATION-UNDOC         | `GUIScripts/GUIJRNL.js:288–385` + `GUIScript.js:2024`                      | `GUIJRNL.py:124–142,220–222`                                             | the journal note edit/delete implement the two behaviours upstream deferred, plus a port-only `updateJournalNote` binding, with no decision entry                                                                                                                       | high   |
| S6-05 | P3     | BUG                     | `GUIScripts/GUISTORE.js:159`                                               | `GUISTORE.py:1576–1580`                                                  | an empty store button is hidden where upstream deletes control 9; a hidden control stays event-eligible                                                                                                                                                                 | high   |
| S6-06 | P3     | TEST-GAP                | `test/stat-trigger-links.test.js:1448–1457`                                | `Triggers.cpp:1260–1291`                                                 | the `hasinnateability` pin never supplies a differing object, so a regression to `HasInnateAbility`'s resolving body still passes                                                                                                                                       | medium |
| S6-07 | P3     | TEST-GAP                | `test/r1720-python-bindings-gui.test.js:376–424`                           | `GUIScript.cpp:12811–13136`                                              | the binding census filters to five control/table families before asserting, leaving 213 public bindings ungated                                                                                                                                                         | high   |
| S6-08 | P3     | STALE                   | `GameScript/{Objects,Actions,Triggers}.js:1–8`                             | `Objects.cpp`, `Actions.cpp`, `Triggers.cpp`                             | three 8-line placeholder headers claim the upstream file while the behaviour lives in `ScriptLinks`/`ActionLinks`/`StatTriggerLinks` (contradicts "one canonical home")                                                                                                 | high   |

### 5.1 Cross-slice themes

1. **A law wired to nothing** (the wave's signature defect): `updateAnimationID`'s statics (S1-01),
   `getSkillStat` (S1-02), `hasEffectWithParam` (S1-03), `setBaseAPRandAB` (S1-05),
   `isReceivingEvents` (S5-01), `pointerOverWorld` (S5-07), the 43 `runtime.*` seams (S6-03) and the
   three dead `initAudio*` wrappers (S2-07). Each is correct code reachable only through a provider
   that does not exist.
2. **Truthfulness debt survives the sweep**: 18 `STALE` + 6 `DEVIATION-UNDOCUMENTED` = **39 %** of
   rows, and 6 of them are claims _created by wave-13's own fixes_ (S5-02/S5-03/S6-02, S5-05, S5-04,
   S2-08, S2-11, S3-08).
3. **Tests that cannot fail on the thing they gate**: closed cite lists (S1-06), a stub of the
   method under test (S1-01), an unexported writer tested through fakes (S2-01/S2-03), a writer test
   that always builds V1.0 (S3-09), a happy-path-only fixture (S4-02), a filtered oracle census
   (S5-03, S6-07), a pin without a differing object (S6-06), 65 unpinned opcode names (S4-07).
4. **Rule-21 residue**: one upstream-faithful unbounded rest loop (S3-01), one unbounded log sink
   (S2-01), two memo maps the r1739 bound missed (S2-03). All 17 `while(true)` sites were triaged;
   the rest carry provable progress arguments (pathfinder retreat cap, `TextContainer`'s two,
   `ParseBCS`, `ScriptedAnimation`'s phase increment, `PVRZ`/`OGG` decoders).
5. **The Python surface is one defect seen from two sides** (S5-02 vs S6-02): neither the table nor
   its test is a truthful record, and the behaviour is _not_ missing — all 67 names resolve to live
   implementations under other spellings.

## 6. What wave 14 verified clean (do not re-audit blindly)

- **S1** — the stat/get/set/clamp family (`stat_t` unsigned wrap, `IE_SANCTUARY` no-clamp quirk),
  `NewStat`/`NewBase`'s ten modifier arms, `Damage` in full (30-odd limbs incl. Eye of the Mage,
  Mirror Image, the hitter-keyed difficulty mod, chunky marking, morale thresholds), `ModifyDamage`/
  `HandleDamageTypeMods` (the `100.0` double divide), `GetDefense`, `GetToHit`,
  `GetProficiencyBonus`, `GetSavingThrow` (both arms), `LuckyRoll`, `InitRound`, `BAB2APR`,
  `AddExperience`, `GetActiveClass`, `Die`, `GetHit`, `UpdateActorState`, the 256-entry
  `maximum_values` table and all 51 live `post_change_functions` slots (value/index diffed);
  `Selectable`, `OverHeadText`, `CombatInfo`, `CombatDetails` read whole.
- **S2** — the closed loop `Main` → `GSUpdate` → `GlobalTimer::Update` → `Game::UpdateScripts`
  branch-for-branch (incl. the previous-frame timer sample), `Timer`, `GFFlags` (91 entries),
  `RNG` (`mt19937_64` constants, `TimeSeed`, the three `rand` quirks), `Cache`/`LRUCache`/
  `CircularBuffer`/`EnumIndex`/`MurmurHash`, `NullSound` member-for-member, `addGameOverrides`,
  `ResourceManager::AddSource/Exists/GetResource*`, `SanityCheck`, `initVideo`,
  `readSoundChannelsTable`, and rule 14 with 0 host-vocabulary hits.
- **S3** — the whole pathfinder stack (`findPath` limb for limb incl. the `uint8_t` timeout counter,
  the Theta*/A* parent commit, `buildPath`'s straightening and `PF_BACKAWAY` arm, `AdjustPosition*`,
  the fixup tables, all 244 lines of `BucketPriorityQueue`, `OccupancyBitmap`), the scheduler's
  60-frame expiry / immediate bypass / 0-worker pass, `Map::UpdateScripts`/`UpdateFog`/
  `UpdateEffects` order, the ARE V1.0 writer field for field, `WED` door indices, `TIS`, `WMP`
  (dual-stream quirk, 184-byte record), `GAM` BG2/ToB/PST layouts, `Tile`, `TileOverlay`, `Light`,
  `Calendar`, `Rest`, `Spawn`, `MapMgr`, `SaveGameMgr`, `PathFinderRequest`, `PathFinderWorker`.
- **S4** — 375/375 FX + 113/113 IWD + 25/25 PST registration names and flags; no handler ignores an
  argument over 462 paired entries; all 39 `ctx.*` seams supplied; 35 handler bodies branch-diffed
  (`fx_damage`, `fx_apply_effect`, `fx_generate_wish`'s bounded scan, `fx_set_diseased_state`'s RPD
  matrix, `fx_set_blind_state`'s kept `FX_APPLIED` oddity, `fx_movement_modifier`, …);
  `Projectile::DoStep`/`GetNextExplosionState` (wave 13's declared gap) and all 65 `Projectile::`
  methods; `StorePricing.getRealPrice` re-derived from `GUISTORE.py`; `StoreSession.buy`;
  `Inventory.addSlotItem`/`addSlotItemRes`; `Effect`'s field set; `LevelUp`/`DualClass` cites.
- **S5** — `GameControl`'s input law branch by branch (42 service seams diffed against `boot.js`),
  formation math, `CharAnimations::GetAnimation` (both stance tables, part loop, four storage
  strategies), the z-order tables element for element, the paperdoll colour law, `applyMod`,
  `Font`'s atlas draw + `RenderLine`/`RenderText`/`Print`, `WindowManager`'s draw order,
  `Orientation`, `Geometry`, `KeyMap`, `FontManager`, `CHUImporter`'s two contests, `BAMFontManager`.
- **S6** — 426 triggers / 629 actions / 139 selectors / 14 IDS targets with **zero** missing names,
  zero invented beyond the five recorded EE additions, and zero flag mismatches over all 1189 rows
  (re-derived independently of wave 13); `Dialog`, `DialogMgr`, `Journal`, `DisplayMessage`,
  `GUISTORE`'s store-button table and price chain, `Game.py`, `GUICG22`'s created controls,
  `GUILOAD`'s window 1; rule 14 across all 109 files.

## 7. Missed files / methods / functionality (the owner's first ask)

### 7.1 Files

| Level                                                | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| oracle `core/**/*.cpp`                               | **132 / 132** have a same-named JS module — 0 missed                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| oracle `core/**/*.h`                                 | **0** unexplained: the seven abstract `*Mgr.h` plugin interfaces have no same-named module because each contract lives in the importer plugin it names (CRE / BAM / EFF / SPL / STO / 2DA / WMP Importer)                                                                                                                                                                                                                                                                                                          |
| engine `core` modules with no same-named oracle file | **40**, all folds or host seams, each named in `grb-tmp/audit/wave14/coord-census.txt`: `Journal`→`Game.cpp`, `LevelUp`/`Rest`/`Spawn`/`Searchmap`/`VarFile`/`DualClass`/`CharGen`/`Table` have **no oracle file in this snapshot**, the eight BCS link tables, split-outs (`AreaView`, `RGBASurface`, `PathFinderWorker`, `BufferCache`, `PlaybackConfig`, `GameControlDefs`, `ViewInterfaces`), host seams (`base64`, `game-sources`, `memory-fs`, `resource-types`, `contracts`), and GemRB header-only classes |
| plugin directories                                   | **46 / 47**; only `Tracy` (profiler) absent, no port-only directory                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GUIScripts`                                         | **82 / 208** files by basename, i.e. 50 oracle files / 44 basenames without a JS module: 22 `iwd2/`, 4 `pst/`, 3 `bg1/`, 2 `iwd/`, 3 `demo/`, 1 `test/`, 1 `bg2/Autodetect.py`, and 14 shared/root files — `Main.py`, `MetaClasses.py`, `GUIDefines.py`, `AutodetectCommon.py`, `Actor.py`, `maze_defs.py`, and the eight `ie_*.py` enum modules (`ie_restype` already exists as `ieRestype.js`, so the census counts that basename on both sides)                                                                 |

### 7.2 Methods

- **core:** 2377 definitions outside the three link tables, **2334 present (98.2 %), 43 absent**
  (wave 13: 48). The 43 are listed with their file in
  `grb-tmp/audit/wave14/coord-census.txt`; the slices classify them as: documented folds
  (`Interface::Main`→`bootEngine`, `InitItemTypes`→boot, `TranslateStat`→`GameData`,
  `GetGUIScriptEngine`→`boot`), threading limbs (`PathFinderScheduler` ×5), stream stubs
  (`MappedFileMemoryStream` ×4, `DataStream::WritePoint`), save-slot accessors
  (`SaveGameIterator` ×5), `Palette::cbegin/cend`, `TraversabilityCache`'s two `std::vector` calls,
  `Logger::StartProcessingThread`, `TextArea::InsertText/KeyEvent`, `Window::PerformAction/
SupportsAction`, `Interface`'s stat-bonus helpers and table readers, `EffectQueue::
ResolveEffectRefImp`, `DialogHandler::GetLocalActorByGlobalID`,
  `CharAnimations::AvatarTableLoader`.
- **plugins:** per-slice censuses — `BIKPlayer`/`MVEPlayer`/`VLCPlayer` **0 absent of 64**;
  `AREImporter` 42/48 with `AdjustPSTFlags` the one **real gap** (S3-11); `GameScript` tables exact;
  `GUIScripts` function census 185 of 857 oracle `def`s unseen, all per-button closures or renames.
- **`GUIScript` bindings:** **211 of 278** upstream names — the largest single symbolic gap (S5-02,
  S6-02), with no behaviour missing behind it.

### 7.3 Functionality with no anchor at all

`AdjustPSTFlags` (PST animation flags, S3-11) · the ARE V9.1 writer limbs (S3-02) · the
`AUTOMAP_INI` dword (S3-03) · the unconditional header offsets/rest block (S3-04) ·
`MoviePlayerControls` (S2-02) · the `CustomFonts` search source (S2-06) · the avatar-table chain
behind `updateAnimationID` (S1-01) · the PST `spwi102` soak (S1-08) · 67 Python-facing names
(S5-02) · and the 94 engine modules that no test imports directly (a signal for the test-gap
census, not 94 gaps).

## 8. Other bugs and issues, by kind

**BUG (20).** Dead-wiring (S1-01, S1-02, S1-03, S1-05, S5-01, S5-07) · writer/reader divergences
(S3-02, S3-03, S3-04, S3-06, S3-10) · timing gates (S2-04, S2-05) · movie swap/controls (S2-10,
with S2-02) · a per-play allocation (S2-12) · format flag drift (S5-06) · kerning underflow
(S5-12) · a metric/feat-gate mismatch (S1-09) · a mask-vs-index argument (S6-01) · a hide where
upstream deletes (S6-05).

**SILENT-FAILURE (3).** Optional chaining on calls upstream always makes (S4-04) · defaulted engine
globals that turn a modulus into "always" (S4-05) · boot-patched seams that drop the XP line
(S6-03). All three violate rule 12 (no silent failures).

**LOOP-OOM (3).** The rest-heal loop (S3-01) · the `GemRB.log` sink's O(n²) rewrite plus unbounded
session string (S2-01) · two memo maps that defeat the 503/256 bounds (S2-03).

**STALE (18) + DEVIATION-UNDOCUMENTED (6) + GAP (1) + HOST-LEAK (1).** See §5. The deviation
register is missing entries for `EffectQueueFactory` (S4-08), the GUIJRNL additions (S6-04), the
ARE outline guard (S3-05), the WAV 8-bit split (S2-09), `getActorAt`'s third argument (S5-09) and
`Actor.svc()`'s `hasPlayerClass` default (S1-04); `AreaView` is an undeclared host seam in engine
core (S5-13).

**TEST-GAP (6).** The six pins named in §4 plus the 65 unpinned opcode names (S4-07) and the
94 modules no test imports.

## 9. Residual risk — what is still censused, not read

Union of the six slices' "could not verify" lists, in risk order:

1. **`Actor.performAttack`** (`Actor.js:7840–8185`, 345 lines vs `Actor.cpp:7340–7560`): the hit
   chain, off-hand arm, projectile reset and critical/stance exchanges. Wave 13 and wave 14 both
   stopped here — the largest single blind spot in the engine.
2. **`Actor`'s** sound bank, `useItem*`/`chargeItem`/`reinitQuickSlots`, `tryToHide*`, `applyClab*`/
   `applyKit`, `setAnimationID`/`drawActorSprite`, the memorisation accessors, `checkOnDeath`/
   `reactToDeath`, and `Actor.h`'s saved-CRE field block.
3. **The movie decoders' bodies** (BIK 2254 lines + IDCT/bitstream, MVE's two decoders, VLC):
   differential-tested per the archive but not re-derived.
4. **`plugins/ACMReader`'s tables and synthesis** (wave 13's caveat, unchanged), and
   `SDL20Video`'s 1121-line blit/stencil pixel loops.
5. **~60 of the 82 `GUIScripts`** — census only; worst spots `Start2`, `PaperDoll`, the `LU*`
   family, `GUIREC`/`GUIRECCommon`, `InventoryCommon`, `GUIOPT*`.
6. **The ~600 non-trivial BCS actions/triggers'** per-handler parameter plumbing (a table test is
   the right tool), and the 208 inline `GUIScript` binding bodies' `PyArg_ParseTuple` arity.
7. **`EffectQueue.js`'s ~2000 non-targeted lines**, `core/GameData.js` (1820, mechanical only),
   `PROImporter`'s layout, `Serializer`/ARE V9.1 paths (the S3-02 gap itself).
8. **`packages/sdl/**`** (wave-13 numbers carried; not re-audited).

**Depth per slice, stated plainly:** S1 read ~35 % of `Actor.js` and deep-read its whole stat/
damage core; S2 deep 18 / sweep the rest; S3 deep the pathfinder and format writers; S4 deep 35
handlers + full field census; S5 deep 20 files, mechanical on ~20; S6 deep ~8 files, census on 60.

## 10. Recommended fix order

Verification wave — nothing landed. Suggested batching, cheapest-law / highest-truthfulness first:

| Batch                                         | Rows                                                                                                                  | Why first                                                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **B1 — dead wiring**                          | S1-01, S1-02, S1-03, S1-05, S5-01, S5-07, S6-03 (+ S2-04, S2-07 wrappers)                                             | one-line defaults/delegations that turn dead laws live; each needs a real pin (not a stub)                                 |
| **B2 — the Python surface**                   | S5-02, S6-02, S5-03, S6-07 (+ S5-04)                                                                                  | one defect, four rows: either add the 67 aliases or restate the contract; drop the test filter so the claim is enforceable |
| **B3 — the two P2s with a real blast radius** | S6-01 (shift-cast), S2-02 (movie controls)                                                                            | user-visible on BG2:EE                                                                                                     |
| **B4 — rule-21/12**                           | S3-01, S2-01, S2-03, S4-04, S4-05                                                                                     | hangs, O(n²) I/O, unbounded maps, silent drops                                                                             |
| **B5 — writer/format**                        | S3-02, S3-03, S3-04, S3-05, S3-06, S3-10, S3-11 (+ S3-09 pin)                                                         | future-game (PST/IWD2) round-trip correctness                                                                              |
| **B6 — record drain**                         | S1-06, S1-07, S2-08, S2-11, S3-07, S3-08, S4-01, S4-03, S4-06, S4-08, S5-05, S5-08, S5-09, S5-10, S5-13, S6-04, S6-08 | cite/deviation truthfulness (rule 1/13)                                                                                    |
| **B7 — test-gap pins**                        | S3-09, S4-02, S4-07, S6-06 (+ extend the cite and binding tests)                                                      | makes B2 and B6 stay fixed                                                                                                 |
| **B8 — small bugs**                           | S1-04, S1-08, S1-09, S2-05, S2-09, S2-10, S2-12, S5-06, S5-11, S5-12, S6-05                                           | cosmetic/latent/future-game                                                                                                |

## 11. Artifacts

- **Consolidated report:** this file.
- **Slice reports:** `docs/engine/archive/audits/audit-parity-wave14-2026-12-05/{01…06}-*.md` (2 125 lines total).
- **Ledger rows:** [`found-issues.md`](../../found-issues.md) — the same 61 rows, `open`.
- **Mechanical evidence + censuses (not committed):** `grb-tmp/audit/wave14/` —
  `BRIEF.md`, `mechanical-evidence.md`, `coord-census.mjs`, `coord-census.txt`, and one scratch
  directory per slice.
- **Gate at audit time:** `npm test` 5991 passed / 0 failed / 211 skipped, 17 309 cites clean,
  purity 0/0, `port-methods --audit` 1305/1305.
