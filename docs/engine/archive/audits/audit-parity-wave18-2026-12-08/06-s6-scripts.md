# S6 — the scripting layer: `GameScript` link tables + BCS compiler/engine, `ScriptEngine`, and all 147 GUIScripts

- Tree: branch `truthfulness-sweep`, `git rev-parse --short HEAD` = **`c2a0dbe5`** (r2199), working tree clean
  (`git status --porcelain` empty at start and at write time). Nothing in this wave's read set was dirty.
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only; every cite
  below is relative to `gemrb/`).
- Wave 18, slice 6. **Verification only** — this file is the only thing written; probes live under
  `grb-tmp/audit18/` and none was applied.
- Scope owned (168 files, ≈63 600 engine lines):
  - `packages/engine/src/core/GameScript/**` (20 files, 17 748 lines): `ActionLinks.js` 8 144,
    `StatTriggerLinks.js` 3 024, `GSUtils.js` 2 469, `GameScript.js` 766, `ScriptLinks.js` 544,
    `Matching.js` 540, `ScriptTables.js` 441, `ParseText.js` 387, `ParseBCS.js` 365, `VariableLinks.js` 286,
    `DialogLinks.js` 190, `Targets.js` 184, `ScriptFlags.js` 145, `TravelLinks.js` 129, `ActionParams.js` 35,
    `JournalLinks.js` 33, `ScriptDebugLog.js` 27, `Actions.js`/`Triggers.js`/`Objects.js` 13 each.
  - `packages/engine/src/core/ScriptEngine.js` 221.
  - `packages/engine/src/GUIScripts/**` — **147** files, 45 619 lines (84 root + 42 `iwd2/` + 21 `pst/`).
- Out of scope (other slices): `plugins/GUIScript/**` (S5), `core/Scriptable/**` (S3), `boot.js` (S1). I own
  **what the scripts read out of boot's facade**, not the facade's own implementation.

---

## §1 Verdict

**The machinery is faithful; what this wave found is a cluster of gaps in one function — `UpdateActionsWindow`'s
row dispatch — plus a short tail of seam and truthfulness debts.** No P0 and no P1: nothing here breaks boot, the BG2:EE default
path, saves or the raster order.

- **The link tables are exact, and now measured rather than inherited.** I built the census wave 16 asked
  for and wave 17 deferred: the oracle's `triggernames[]` (426), `actionnames[]` (629), `objectnames[]`
  (139) and `idsnames[]` (14) parsed straight out of `GameScript.cpp:56–1283` and diffed against the port's
  assembled arrays after `canonicalActionLinks` — **0 missing in all four tables**. The only 5 extra action
  names are the documented EE stubs (`ActionLinks.js:807–830` + the r1744 decision) and the
  `playdeadinterruptible` spelling pair. I also checked the _ordering_ assumption the port's `findLink`
  makes: of the 79/261/230 prefix pairs in the three arrays, **0 place a longer name before its prefix**, so
  the port's exact-match-first scan resolves identically to upstream's first-prefix-in-array scan.
- **`ParseBCS.js` — unread since wave 16 — is faithful limb for limb** (§5), including the two `sscanf`
  subtleties that a "looks equivalent" port usually loses (a failed conversion leaves the remaining fields
  defaulted; the action id is scanned base 10, not 16) and wave 17's EOF `readLine` bound.
- **The dominant failure class has moved out of the dead-wiring family and into the action bar.** The
  147-file facade census still resolves 100 % (3 208 member reads, 0 unsupplied after manual tracing of the
  6 my extractor could not see). What broke is `UpdateActionsWindow`'s row dispatch: the port routes
  **four of upstream's eighteen action levels** into a logged refusal, and — worse — the four spell rows it
  _does_ draw build **BG2-shaped book masks on every game**. On IWD2 the wizard/sorcerer spell row therefore
  aggregates books 0–2 (bard/cleric/druid) and comes up empty; on BG2:EE the `UAW_ALLMAGE` row (Nahal's
  Reckless Dweomer) lists _memorized_ spells instead of _known_ ones.
- **Residual risk is still depth, and it is now concentrated in two files**: `GSUtils.js` (2 469 lines,
  ~2 300 unread by any wave) and the `pst`/`iwd2` bodies that wave 17 only censused. Everything I opened
  this wave is in §5 with cites; what I did not open is in §6 with line ranges.

Counts: **0 P0 · 0 P1 · 3 P2 · 6 P3**; kinds `PARITY` 5 · `GAP` 2 · `STALE` 1 · `DEVIATION-UNDOCUMENTED` 1.

---

## §2 Coverage

Depth vocabulary: **deep** = the whole file (or the named limb plus every branch of it) opened against the
oracle line by line; **targeted** = named limbs read against the oracle, the rest censused; **mechanical** =
symbol/name/import extraction only, no body read.

### 2.1 `core/GameScript/**` and `core/ScriptEngine.js`

| Engine file                                                                                                                                                                | Oracle                                                         | Census                                                                                                                                                                             | Depth                                                                                                                                                                                 | Result                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `ScriptTables.js` (441)                                                                                                                                                    | `GameScript.cpp:1284–1801`                                     | `findLink`, `printFunction`, `actionAliases` (24), `canonicalActionLinks`, `createOpcodeTable`, `applyOverrides`, `applyFlags`, `readObjectLayouts`, `initializeIEScript`          | **deep** (whole file vs oracle 1284–1560, 1700–1801)                                                                                                                                  | **1 P3** (W18-S6-05); the r2192 `printFunction` fix verified; `toReversed()` for the object table matches upstream's descending `while (j--)` |
| `ParseBCS.js` (365)                                                                                                                                                        | `ParseBCS.cpp` 274 + `GameScript.cpp:1816–1848`                | 9 limbs (`parseIntField`, `parseString`, `ParameterScanner`, `decodeObject`, `readTrigger`, `readCondition`, `readResponseBlock`, `readResponseSet`, `readResponse`, `readScript`) | **deep** (all 365 vs all 274 + CacheScript)                                                                                                                                           | **clean** (§5)                                                                                                                                |
| `ParseText.js` (387)                                                                                                                                                       | `ParseText.cpp` 546                                            | `ParseText` class + `getIdsValue`/`parseIdsTarget`/`parseObject`/…                                                                                                                 | **targeted** — `#idsValue` + `#object` + `IsMySymbol`'s fold read; the rest censused                                                                                                  | **clean**; `IsMySymbol` is folded into the regex at `:92` (coordinator item 2)                                                                |
| `ScriptLinks.js` (544)                                                                                                                                                     | `Actions.cpp`/`Triggers.cpp`/`Objects.cpp` registration slices | `actionLinks` 8, `triggerLinks` 13, `objectLinks` 139, `idsLinks` 14                                                                                                               | **deep** on `objectLinks`/`idsLinks` + the `marked` alias and the `.sort()`; the action/trigger heads censused                                                                        | **clean** — 139/139 object names, 14/14 ids names                                                                                             |
| `ActionLinks.js` (8 144)                                                                                                                                                   | `Actions.cpp` 7 961                                            | `actionLinksBatch` 550 inline + 31 helpers + the 4 documented EE stubs                                                                                                             | **targeted** — the EE-stub block (`:807–830`), the `RestParty*`/`setfaction` rows, `displaystringwait`; the rest not re-read this wave (wave 17's parameter-index instrument carried) | no new row                                                                                                                                    |
| `StatTriggerLinks.js` (3 024)                                                                                                                                              | `Triggers.cpp` 4 907                                           | `statTriggerLinks`                                                                                                                                                                 | **mechanical** (12 changed lines, all cites)                                                                                                                                          | 426/426 names                                                                                                                                 |
| `GSUtils.js` (2 469)                                                                                                                                                       | `GSUtils.cpp` 2 725                                            | ~60 `*Core` exports                                                                                                                                                                | **not read this wave** (§6.1)                                                                                                                                                         | unknown                                                                                                                                       |
| `GameScript.js` (766)                                                                                                                                                      | `GameScript.cpp:1804–2404`                                     | runtime limbs                                                                                                                                                                      | **mechanical** (6 changed lines, cites) — wave 17's deep read carried                                                                                                                 | no new row                                                                                                                                    |
| `Matching.js` (540) / `Targets.js` (184)                                                                                                                                   | `Matching.cpp` 772 / `Targets.cpp` 139                         | —                                                                                                                                                                                  | **mechanical** (8 / 0 changed lines) — wave 17's deep read carried                                                                                                                    | clean                                                                                                                                         |
| `VariableLinks.js` (286), `DialogLinks.js` (190), `JournalLinks.js` (33), `TravelLinks.js` (129), `ScriptFlags.js` (145), `ActionParams.js` (35), `ScriptDebugLog.js` (27) | as wave 17                                                     | names only                                                                                                                                                                         | **mechanical**                                                                                                                                                                        | no finding                                                                                                                                    |
| `Actions.js`/`Triggers.js`/`Objects.js` (13 each)                                                                                                                          | —                                                              | redirect stubs                                                                                                                                                                     | **deep** (13 lines)                                                                                                                                                                   | W15-29 **still open, not re-filed** (stub header names `ScriptLinks.js`)                                                                      |
| `core/ScriptEngine.js` (221)                                                                                                                                               | `ScriptEngine.cpp` 42, `.h` 220                                | 16/16 members plus `Parameter`                                                                                                                                                     | **mechanical** (4 changed lines: cites)                                                                                                                                               | no finding                                                                                                                                    |

### 2.2 `GUIScripts/**` — 147 files

**Mechanical instruments re-run over all 147:** (i) facade/bag member census — 3 208 `svc.*`/`gs.*`/`ctx.*`
reads, every one traced to a `guiScriptSvc()` key, a `PY_BINDINGS` name, a family flag, a `gs` member or a
host key (**0 unsupplied**; 6 names needed manual tracing, listed in §5); (ii) the Python-shaped `Table` API
sweep — 9 hits, **all prose** (0 real calls: W17-S6-01's family stays closed); (iii) the `"not ported"`
refusal inventory — **10 hits, all legitimate**: 8 bg1/chargen gaps, plus the two dynamic guards
(`LUProfsSelection.js:203` unknown display type, `GUISTORE.js:331` unknown store service). All 7 of wave 17's
false refusal _code paths_ and all 3 of its false _doc lines_ are gone; (iv) control-id and strref-literal diffs on the never-read bodies (see §6.4 for
why the control-id form is not yet trustworthy).

| Engine file(s)                                                                                                                                                                                                                                                                                                                                                          | Oracle                                                      | Depth                                                                                                                                                                                                                                                              | Result                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `ActionsWindow.js` (1 585)                                                                                                                                                                                                                                                                                                                                              | `ActionsWindow.py` (1 665) + `Spellbook.py:192–360,401–460` | **deep** on the whole `UpdateActionsWindow` dispatch (`:1380–1465`), `setupSpellIcons` (`:1165–1245`), the modal helper (`:261–273`) and the `ALLMAGE` arm                                                                                                         | **3 rows** (W18-S6-01/02/03) + 1 P3 (W18-S6-04)                                             |
| `Spellbook.js` (755)                                                                                                                                                                                                                                                                                                                                                    | `Spellbook.py` (700)                                        | **targeted** — the export list vs the oracle's `def` list, `getUsableMemorizedSpells` (`:684–730`), `setupSpellLevels`; `SetupModalFeats`/`SelectModalFeat` **absent**                                                                                             | feeds W18-S6-03                                                                             |
| `GUISTORE.js` (2 257)                                                                                                                                                                                                                                                                                                                                                   | `GUISTORE.py` (2 011)                                       | **targeted** — `openItemAmountWindow` in full (`:243–292`), the price/subtotal spine (`:729–760`), the bag-header block (`:700–720`), `donateGold`'s oracle side                                                                                                   | 1 P3 (W18-S6-07); the price law itself lives in `core/StoreSession.js` (out of slice, §6.2) |
| `iwd2/GUIREC.js` (1 932)                                                                                                                                                                                                                                                                                                                                                | `iwd2/GUIREC.py` (1 495)                                    | **deep** on `finishLevelUp` (`:633–703`), `handleSpecFlagExclusion` (`:717–760`), `lunetPress` (`:765–805`)                                                                                                                                                        | 2 P3 (W18-S6-06/‑09); W17-S6-02 and the `CASTING` guard confirmed fixed                     |
| `DualClass.js` (853)                                                                                                                                                                                                                                                                                                                                                    | `DualClass.py` (625)                                        | **deep** on `dcMainDonePressIn` (`:791–848`) vs `DualClass.py:148–241`                                                                                                                                                                                             | no row; the numeric switch is a documented fold into `core/DualClass.js` (§5)               |
| `LUCommon.js` (570), `LUProfsSelection.js` (503), `LUSkillsSelection.js` (538), `GUIPortraitCommon.js` (488)                                                                                                                                                                                                                                                            | same-named `.py`                                            | **targeted** — the wave-17 fix sites re-read                                                                                                                                                                                                                       | W17-S6-12/‑13/‑14 confirmed fixed                                                           |
| `pst/Maze.js` (584), `pst/FloatMenuWindow.js` (746), `pst/GUIINV.js` (418)                                                                                                                                                                                                                                                                                              | same-named `.py`                                            | **targeted** — the wave-17 fix sites re-read                                                                                                                                                                                                                       | W17-S6-01/‑11/‑20 confirmed fixed                                                           |
| `pst/GUIREC.js` (1 708), `iwd2/Feats.js` (684), `iwd2/GUISPL.js` (662), `pst/NewLife.js` (661), `pst/GUIOPT.js` (695), `pst/GUIJRNL.js` (551), `pst/GUISAVE.js` (507), `iwd2/Skills.js` (465), `iwd2/CharOverview.js` (440), `iwd2/IDLUCommon.js` (424), `InventoryCommon.js` (1 667), `GUIMG.js` (1 049), `GUIRECCommon.js` (582), `GUIPR.js` (438), `GUIREC.js` (783) | same-named `.py`                                            | **mechanical** — the strref/`GemRB.*` literal censuses + the four sweeps; two concrete leads chased to source and cleared (strref `39831` is only in the unported `SetupModalFeats`; `GUIRECCommon`'s 15890–15895/18622/62015 are reached through other spellings) | no row                                                                                      |
| The remaining **127** GUIScript bodies (`GUICG*`, `CharGen*`, `Import*`, `GUISAVE`, `MessageWindow`, `Console`, most `iwd2/`/`pst/` pages)                                                                                                                                                                                                                              | same-named `.py`                                            | **mechanical** only                                                                                                                                                                                                                                                | **unknown, not clean** (§6.3)                                                               |

**Honest statement of what I did not read:** ~2 300 lines of `GSUtils.js`, ~7 500 of `ActionLinks.js`,
~2 950 of `StatTriggerLinks.js`, ~1 950 of `GUISTORE.js`, ~1 500 of `InventoryCommon.js`, all of
`pst/GUIREC.js`/`GUIRECCommon.js`/`iwd2/Skills.js` past the censuses, `ParseText.js` past `#idsValue`/
`#object`, and 127 GUIScript bodies entirely.

---

## §3 Findings

| #         | Sev    | Kind                   | Port (file:line)                                                    | Oracle cite                                                                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                        | Conf.                              |
| --------- | ------ | ---------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| W18-S6-01 | **P2** | PARITY                 | `GUIScripts/ActionsWindow.js:1406–1411`, `:1165–1170`, `:1219–1222` | `GUIScripts/Spellbook.py:221–223`, `:236–239`, `:312–313`                                                            | The `UAW_ALLMAGE` row (Nahal's Reckless Dweomer) is built by the generic mask loop: `setupSpellIcons(pc, -1, …)` iterates `t = 0…15` and aggregates **memorized** spells of every book, where upstream's `BookType == -1` arm reads `GetKnownSpells(actor, IE_SPELL_TYPE_WIZARD)` (**known** spells, no `1<<t` walk). The port also leaves `Type = -1` (`vars.set("Type", -1)`) where upstream resets `SetVar("Type", 3)` "so we can choose the surge spell", and it drops the `(specialSpell & SP_SURGE) and actionLevel == UAW_ALLMAGE` disable arm. On BG2:EE a Wild Mage's surge-spell picker therefore lists the wrong set and the follow-up read gets `Type = -1`                                                                                                                                           | port `:1406–1411`; the mask loop `:1167–1170`; the `identify`-only disable `:1219–1222`; the producer that makes it live — `plugins/FXOpcodes/handlers.js:4466` sets `ActionLevel: 5` (sibling of `FXOpcodes.cpp:6093–6101`, which also sets `Type = -1` at `:6111–6115`, the reset this row is about); `-1` is the only negative mask in `packages/engine/src` | high                               |
| W18-S6-02 | **P2** | PARITY                 | `GUIScripts/ActionsWindow.js:1393–1416`                             | `GUIScripts/ActionsWindow.py:463–475`, `:476–482`, `:508–515`, `:529–536`                                            | Every action-bar spell row hardcodes the BG2 book masks (`(1 << IE_SPELL_TYPE_PRIEST) \| (1 << IE_SPELL_TYPE_WIZARD)`, `1 << IE_SPELL_TYPE_INNATE`) with **no IWD2 arm**, and `SetupBookSelection` (`ActionsWindow.py:266–300`, the IWD2 book-chooser that `UAW_SPELLS` must show first) is not ported at all. Upstream computes `(1 << IE_IWD2_SPELL_INNATE) - 1` = 255 for `UAW_SPELLS_DIRECT`/`UAW_2DASPELLS`, `1535` for `UAW_QSPELLS` and `1280` for `UAW_INNATES`; the port's masks are 3 (`UAW_SPELLS`), 4 (`UAW_INNATES`), 7 (`UAW_QSPELLS`) and 3 (`UAW_2DASPELLS`) — books 0–2, i.e. bard/cleric/druid (`IE_IWD2_SPELL_BARD`=0, `CLERIC`=1, `DRUID`=2), so an IWD2 wizard (book 6 = `IE_IWD2_SPELL_WIZARD`) or sorcerer (book 5) gets an empty row and `setupSpellIcons` bails back to the standard row | port branch heads `:1393`, `:1397`, `:1401`, `:1412`; `IE_IWD2_SPELL_*` exist and are unused by this file (`core/Spellbook.js:50–60`); `setupBookSelection`/`setupSkillSelection` absent from `packages/engine/src` (grep); oracle quotes in §4.2                                                                                                               | high                               |
| W18-S6-03 | **P2** | GAP                    | `GUIScripts/ActionsWindow.js:1429–1440` (the refusal)               | `GUIScripts/ActionsWindow.py:266`, `:360–372`, `:506–507`, `:516–525`, `:541–542`; `GUIScripts/Spellbook.py:401–460` | Four whole action-bar row families have no port: **`SetupBookSelection`** (:266), **`SetupSkillSelection`** (:360, the IWD2 skills row), the **shapes/songs rows** (:516–525 — plain `SetupSpellIcons` calls with `1 << IE_IWD2_SPELL_SHAPE` / `1 << IE_IWD2_SPELL_SONG`), and **`Spellbook.SetupModalFeats`/`SelectModalFeat`** (:401–460, the Expertise/Power-Attack level picker). The port logs one WARNING over all four and falls back to the standard row; nothing in the tree sets `UAW.SKILLS/QSHAPES/QSONGS/MODALFEATS`, so the refusal limb is the only trace of the feature. The engine half of the feat path _is_ ported (`boot.js:4057–4069` `featSpells` from `mdfeats.2da`, `Actor.js:5213` `ApplyExtraSettings`)                                                                                 | port `:1429–1440`; `grep -rn 'UAW\.\(SKILLS\|QSHAPES\|QSONGS\|MODALFEATS\)' packages/engine/src` → the refusal only; oracle quotes in §4.3                                                                                                                                                                                                                      | high                               |
| W18-S6-04 | P3     | PARITY                 | `GUIScripts/ActionsWindow.js:261–273` (helper), `:321` (stealth)    | `GUIScripts/ActionsWindow.py:825`                                                                                    | The stealth toggle plays `act_07` with **no channel**: `modal(state, sound)` calls `svc.playSound?.(sound)`, i.e. `channel = null`, so the facade falls through to the host's default preset. Upstream passes `CHAN_HITS` = `"HITS"` (`ie_sounds.py:47`), which the port's own `AudioSettings.js:83` resolves to `SFXChannel.HITS`. The other three modal sites are right: upstream passes no channel at `:792` (bard song, `act_01`) and `:840` (turn undead, `act_06`), and search/dance play nothing at all (`:797–804`, `:877–883`)                                                                                                                                                                                                                                                                           | port `:261–273` (`if (sound) svc.playSound?.(sound)`) and `:321`; oracle `:825`; facade signature `boot.js:6204` `playSound: (ref, channel = null, …)`; channel table `core/Audio/AudioSettings.js:83`                                                                                                                                                          | high                               |
| W18-S6-05 | P3     | STALE                  | `core/GameScript/ScriptTables.js:172–177`                           | `core/GameScript/GameScript.cpp:1373–1381`, `:1435–1448`, `:1483–1500`, `:1535–1552`                                 | The retry-pass comment claims the synonym line is `"{} is a synonym of " + printFunction(name, i)`. Upstream's `CheckSynonym` is a **plain two-string** `Log(MESSAGE, …)` whose second operand is the _link table's_ name for the shared handler (`names[i].Name`) — not `printFunction`, and not a number. The port prints `${symbol} is a synonym of ${printFunction(symbol, id)}` = `<symbol> is a synonym of <id> <symbol>`. The neighbouring "Couldn't assign function to …" limb has the same shape error in the other direction: upstream prints `table->GetValueIndex(j)` **unmasked** (so a condition trigger shows `16774`), the port prints the masked `id` (`value & 0x3fff`)                                                                                                                         | port `:172–177`; oracle `:1373–1381` (`Log(MESSAGE, "GameScript", "{} is a synonym of {}", idx, names[i].Name)`) and the three retry blocks; the masked id is `opcode(value)` at `:134`/`:153`                                                                                                                                                                  | high                               |
| W18-S6-06 | P3     | PARITY                 | `GUIScripts/iwd2/GUIREC.js:737`                                     | `GUIScripts/iwd2/GUIREC.py:1286`                                                                                     | `svc.getPlayerStat(pc, LEVELS[lucls - 1]) > 0`. In Python `Levels[-1]` **wraps** to the last entry — `IE_LEVEL2`, the wizard level (`iwd2/IDLUCommon.py:22–24`, port `IDLUCommon.js:219–231`); in JS `LEVELS[-1]` is `undefined`, so `getPlayerStat(pc, undefined)` answers `undefined` and the test is always false. Reachable whenever the handler's guard does not fire (`GUIREC.py:1269–1270` passes only if monk/paladin levels > 0 or `lucls ∈ {6,7}`), i.e. a monk/paladin multiclass levelling in the class at index 0: upstream then takes the "same class" branch whenever the wizard level is > 0 (and `return`s, keeping the order), the port always takes the "new class" branch and can set `SPECF_MONKOFF`/`SPECF_PALADINOFF`                                                                      | port `:737`; `LEVELS` = `GUIScripts/iwd2/IDLUCommon.js:219–231` (11 entries, `[10] = IE_LEVEL2`); oracle `:1286` + `IDLUCommon.py:22–24`; `getPlayerStat` → `getCreatureStat(actor, undefined, …)` (`plugins/GUIScript/GUIScript.js:267–273`)                                                                                                                   | high                               |
| W18-S6-07 | P3     | DEVIATION-UNDOCUMENTED | `GUIScripts/GUISTORE.js:284`                                        | `GUIScripts/GUISTORE.py:1329–1334`                                                                                   | The amount window binds the field's **Done** action to the purchase: `edit.setAction(ControlAction.CustomAction, confirm)` — and `ControlAction.CustomAction` _is_ the TextEdit's Done/Enter (`core/GUI/TextEdit.js:37`). Upstream binds nothing to control 6 beyond `SetText`/`SetFlags`/`Focus`; the only confirm path is the Done button (`:1361–1364`). So pressing Enter in the amount field confirms the transaction — a QoL addition with no deviation note (rule 1), unlike the neighbouring documented cases. The clamp itself is faithful (`ConfirmItemAmount`, `:1374–1380`, clamps the same way)                                                                                                                                                                                                      | port `:284` and the surrounding window `:243–292`; oracle `:1329–1334`, `:1361–1364`, `:1374–1381`; `TextEdit.js:37` `Done: ControlAction.CustomAction`                                                                                                                                                                                                         | high                               |
| W18-S6-08 | P3     | GAP                    | _absent_; consumer at `boot.js:4071–4080`                           | `GUIScripts/Main.py:56–94` (`FixRaceTable`), `:21–59` (`Init`)                                                       | `Main.py`'s `Init` is folded (SBGLOB at `boot.js:1972` + `GUIScripts/GUIClasses.js:36`, the stdio wrapper replaced by the port's logger), but **`FixRaceTable` has no port**: no symbol anywhere in `packages/`/`apps/`, and boot reads `racetext` straight from the mounted stores. Upstream exists for one reason, stated in its own comment (`Main.py:53–56`: "tobex invented racetext, but then the ees used it too and changed the layout"), so on a ToBEx-modded BG2 the port parses the tobex layout with EE column semantics — `ID`/`FAVORED_CLASS` (`boot.js:4074–4080`) and `GetRaceRowName` (`core/CharGen.js:655–660`) then answer from the wrong columns. Narrow (non-EE BG2 + ToBEx) and host-file-shaped, hence P3                                                                                 | `grep -rn 'FixRaceTable\|fixRaceTable' packages apps` → nothing; the racetext consumers above; oracle `:53–94`                                                                                                                                                                                                                                                  | high (absence) / med (consequence) |
| W18-S6-09 | P3     | PARITY                 | `GUIScripts/iwd2/GUIREC.js:686–697`                                 | `GUIScripts/iwd2/GUIREC.py:1475–1484`                                                                                | The class-level write is nested inside the BAB-table `else` arm: `if (!babTable) { log ERROR } else { …; svc.SetPlayerStat(pc, levelStat, newLevel0); }`, whereas upstream writes `GemRB.SetPlayerStat(pc, levelStat, newLevel)` at `:1484` **after** the BAB block, and its own failure mode for a missing table is an uncaught `AttributeError` at `:1477` (the whole level-up aborts _before_ the `LevelDiff`/`LUClass` reset at `:1487–1489`). So a missing/unreadable `TOHIT` table leaves the port with the class level unwritten **but the level-up state cleared** — the gained level is silently swallowed, where upstream leaves the chain pending                                                                                                                                                      | port `:686–697`, then `:700–703` (the reset); oracle `:1475–1484`, `:1487–1489`. Data-dependent: needs a `classes.2da` `TOHIT` cell that names no shipped table                                                                                                                                                                                                 | med                                |

Counts: **0 P0 · 0 P1 · 3 P2 · 6 P3**; kinds `PARITY` 5 · `GAP` 2 · `STALE` 1 ·
`DEVIATION-UNDOCUMENTED` 1.

---

## §4 Detail (the three P2)

### W18-S6-01 — the `ALLMAGE` row lists memorized spells, and leaves `Type` at −1

**Oracle** (`GUIScripts/Spellbook.py:215–240`):

```python
		# construct the spellbook of usable (not depleted) memorized spells
		# the getters expect the BookType as: 0 priest, 1 mage, 2 innate
		if BookType == -1:
			# Nahal's reckless dweomer can use any known spell
			allSpells = GetKnownSpells (actor, IE_SPELL_TYPE_WIZARD)
		else:
			allSpells = []
			for i in range(16):
				if BookType & (1<<i):
					allSpells += GetUsableMemorizedSpells (actor, i)
	…
	if BookType == -1:
		memorizedSpells = allSpells
		# reset Type, so we can choose the surge spell instead of just getting a redraw of the action bar
		GemRB.SetVar("Type", 3)
```

and `:312–313`:

```python
		specialSpell = (specialSpell & SP_IDENTIFY) or ((specialSpell & SP_SURGE) and actionLevel == UAW_ALLMAGE)
```

**Port** (`GUIScripts/ActionsWindow.js:1406–1411` and `:1165–1170`):

```js
			} else if (actionLevel === UAW.ALLMAGE) {
				// all known mage spells — only reachable through fx_select_spell
				// (FXOpcodes.cpp:6099–6102), mask -1 = every book
				spellBookType = -1;
				vars.set("Type", -1);
				row = setupSpellIcons(pc, -1, topIndex);
…
	function setupSpellIcons(pc, bookType, start) {
		const allSpells = [];
		for (let t = 0; t < 16; t++) {
			if (bookType & (1 << t)) {
				allSpells.push(...getUsableMemorizedSpells(gs, pc, t).map(toActionBarSpell));
```

`-1 & (1 << t)` is truthy for every `t`, so the loop runs 16 times over
`getUsableMemorizedSpells(gs, pc, t)` — memorized-only, per book — where upstream answers
`GetKnownSpells(WIZARD)`. The comment above the port's branch ("all known mage spells") states the
behaviour the code does not implement. The row is live, not theoretical: `fx_select_spell` stages it
(`plugins/FXOpcodes/handlers.js:4466` → `ActionLevel: 5`, matching `FXOpcodes.cpp:6093–6101`) and that same
effect sets `Type = -1` at `:6111–6115`, which is precisely the variable upstream's `SetupSpellIcons` resets
to 3 so the surge choice can read it. Consequences, all on the BG2:EE default target: (a) a spell the Wild
Mage _knows_ but has not memorized cannot be selected for Nahal's; (b) memorized priest/innate spells are
offered instead; (c) `Type` stays `-1`, so the surge-choice follow-up reads a book mask that no
`SpellPressed` arm understands; (d) `SP_SURGE` no longer disables the surge spell itself.

### W18-S6-02 — the spell rows build BG2 book masks on IWD2

**Oracle** (`GUIScripts/ActionsWindow.py:463–482`, `:508–536`):

```python
	elif level == UAW_SPELLS or level == UAW_SPELLS_DIRECT: # spells
		if GameCheck.IsIWD2():
			if level == UAW_SPELLS:
				# set up book selection if appropriate
				SetupBookSelection ()
				return
			# otherwise just throw everything in a single list
			# everything but innates, songs and shapes
			spelltype = (1 << IE_IWD2_SPELL_INNATE) - 1
		else:
			spelltype = (1 << IE_SPELL_TYPE_PRIEST) + (1 << IE_SPELL_TYPE_WIZARD)
	…
	elif level == UAW_INNATES: # innates
		if GameCheck.IsIWD2():
			spelltype = (1 << IE_IWD2_SPELL_INNATE) + (1 << IE_IWD2_SPELL_SHAPE)
	…
	elif level == UAW_QSPELLS: # quickspells, but with innates too
		if GameCheck.IsIWD2():
			spelltype = (1 << IE_IWD2_SPELL_INNATE) - 1
			spelltype += (1 << IE_IWD2_SPELL_INNATE) + (1 << IE_IWD2_SPELL_SHAPE)
```

**Port** (`GUIScripts/ActionsWindow.js:1393–1416`):

```js
			if (actionLevel === UAW.SPELLS || actionLevel === UAW.SPELLS_DIRECT) {
				spellBookType = (1 << IE_SPELL_TYPE_PRIEST) | (1 << IE_SPELL_TYPE_WIZARD);
				vars.set("Type", spellBookType);
				row = setupSpellIcons(pc, spellBookType, topIndex);
			} else if (actionLevel === UAW.INNATES) {
				spellBookType = 1 << IE_SPELL_TYPE_INNATE;
```

There is no `isIWD2(svc)` anywhere in the dispatch, and `SetupBookSelection`/`SetupSkillSelection` do not
exist in the tree. `IE_SPELL_TYPE_PRIEST/WIZARD/INNATE` are 0/1/2 (`core/Spellbook.js:44–47`) while IWD2's
own book types are 0–10 (`core/Spellbook.js:50–60`, matching `Spellbook.h:58–70`), so the masks select
books 0–2 (bard/cleric/druid). An IWD2 wizard's memorized spells live in book 6 and a sorcerer's in book 5,
so `setupSpellIcons` finds nothing, logs DEBOG "no usable spells for book mask 7" and bails to the standard
row (`:1173–1184`). The three IWD2 mask values upstream uses are 255, 1280 and 1535; the port never
produces any of them.

### W18-S6-03 — four action-bar rows are refused, and one of the missing functions is a whole picker

**Oracle**: `UAW_SKILLS` → `SetupSkillSelection()` (`ActionsWindow.py:360–372`, `:506–507`);
`UAW_QSHAPES`/`UAW_QSONGS` → `Spellbook.SetupSpellIcons` with `1 << IE_IWD2_SPELL_SHAPE` /
`1 << IE_IWD2_SPELL_SONG` (`:516–525`) — the very function the port already calls for four other rows;
`UAW_MODALFEATS` → `Spellbook.SetupModalFeats` (`:541–542`), whose body (`Spellbook.py:401–443`) reads
`mdfeats.2da`, `GetCombatDetails(...)["ToHitStats"]["Base"]`, builds twelve buttons with
`SetTooltip(GetString(SpellName) + GetString(39831 + i))` and binds `SelectModalFeat` (`:445–460`).

**Port** (`GUIScripts/ActionsWindow.js:1429–1440`):

```js
			} else if (
				actionLevel === UAW.QSHAPES ||
				actionLevel === UAW.QSONGS ||
				actionLevel === UAW.SKILLS ||
				actionLevel === UAW.MODALFEATS
			) {
				// IWD2/PST-only rows (:443, :519–530): SetupSkillSelection/ModalFeats
				// and the song/shape books need the IWD2 spell tables. Named refusal
				// instead of silently drawing the standard row (rule 12).
				Log(LogLevel.WARNING, "GUI", "Action bar: action level {} has no port consumer", actionLevel);
				row = false;
```

The refusal is honest and logged (rule 12), so this is not a silent-failure row — it is a **missing
feature** row: two of the four are one-line `SetupSpellIcons` calls with a constant that exists, and one is
a fully-specified picker whose engine side is already ported (`boot.js:4057–4069` reads `mdfeats.2da` into
`actorServices.featSpells`, `Actor.js:5213` applies it). Nothing in the tree sets those four levels
(`grep -rn 'UAW\.\(SKILLS\|QSHAPES\|QSONGS\|MODALFEATS\)' packages/engine/src` returns the refusal lines
only), so the IWD2 skills row, the shapes/songs rows and the Expertise/Power-Attack picker do not exist in
any form and the refusal limb is unreachable as well.

---

## §5 Verified clean (wave 19 need not re-read these)

**The link tables, by census rather than by trust.** `grep`-parsed `triggernames[]` (426 rows,
`GameScript.cpp:56–485`), `actionnames[]` (629, `:487–1121`), `objectnames[]` (139, `:1123–1264`) and
`idsnames[]` (14, `:1266–1282`), then imported the port's modules and ran the same assembly
`initializeIEScript` performs (`ScriptTables.js:333–357`), including `canonicalActionLinks`' 24 aliases:

- triggers **426/426**, objects **139/139**, ids **14/14** — zero missing, zero extra.
- actions **629/629 present** after the alias pass; 5 port-only names, all deliberate and documented:
  `continuegame`, `disableai`, `waitforvoicechannel`, `playsoundthroughvoice` (the EE-stub block at
  `ActionLinks.js:807–830`, decision archive `decisions-2026-12-03-to-2026-12-06.md` r1744 S6-02) and
  `playdeadinterruptible` (the `actionAliases` pair `["playdeadinterruptable", "playdeadinterruptible"]`,
  `ScriptTables.js:76`). All 24 aliases resolve; none is dead.
- **Ordering is safe.** For the 79 (objects) / 261 (actions) / 230 (triggers) prefix pairs, no array places a
  longer name before its prefix — so the port's "exact match first, then first prefix in array order"
  (`findLink`, `ScriptTables.js:49–53`) resolves the same name upstream's `FindLink` (`GameScript.cpp:1285–1299`)
  does. The oracle's `actionnames[]` is _not_ globally sorted (row 18: `addsuperkit` before `addstoreitem`);
  that does not affect prefix resolution, and the port does not depend on sortedness except for
  `objectLinks`' own `.sort()` (`ScriptLinks.js:522`), which is order-preserving for prefixes.

**`ParseBCS.js` is faithful** (365 port lines vs 274 oracle + `CacheScript`). Checked limb by limb:
`ParseInt`'s 32-char cap and the `if (*src) src++` single-delimiter consume (`ParseBCS.cpp:16–35` ↔
`ParseBCS.js:37–49`), `ParseString`'s run-to-quote and the `STRING_PARAM_SIZE` cap (`:37–46` ↔ `:51–60`),
`DecodeObject`'s rect/quote/extra-parameter dance including the `"0.0.0.0 "` iwd2 hack and the
`ExtraParametersCount && *cursor` skip (`:48–101` ↔ `:163–215`), `ReadTrigger`'s `triggerID &= 0x3fff`
before the `TF_HAS_OBJECT` lookup and the `MAX_TRIGGERS` check placed _after_ the discarded closing line
(`:103–140` ↔ `:217–252`), `ReadCondition`'s NextTriggerObject splice (`:142–175` ↔ `:254–264`),
`ReadResponseSet`/`ReadResponse` (`:191–272` ↔ `:281–357`) and `CacheScript`'s `"SC"` header + trailing
`ReadLine(line, 10)` (`GameScript.cpp:1830–1847` ↔ `:360–364`). The two easy-to-lose details are right:
the action id is scanned **base 10** (not hex — `readResponse` passes `(…, 16, 10)` = 16 bits, base 10), and
`StringToLower` on both string parameters is folded into `ParameterScanner.quoted()`. The EOF/trailing-line
bounds are marked rule-21 additions.

**`ParseText.js`'s IDS limb is the oracle's, and `IsMySymbol` is folded, not lost** (coordinator item 2):
`ParseText.cpp:17–26` returns false for `] [ ) ( . ,` and true for everything else; the port's token scan is
`/^[^\]\[().,]{0,63}/` (`ParseText.js:92`) — the same six characters excluded, the same 63-character cap,
the same `substr(0,6) == "anyone"` short-circuit before the table lookup (`:95`). The one nuance I found is
inert: upstream's loop keeps advancing `symbol` over the terminating NUL until the 63-cap, the port leaves
the cursor put at end-of-string; both then look up the empty string.

**`ScriptTables.js`'s setup pass** — beyond W18-S6-05, faithful: the object table iterates the symbol list
**descending** (`entries.toReversed()`, `:128`) as upstream's `while (j--)` does (`GameScript.cpp:1507`);
`metadata` reproduces `poi->Flags | TF_CONDITION (0x4000) | TF_HAS_OBJECT (name contains "o:")`
(`GameScript.cpp:1419–1426` ↔ `ScriptTables.js:124–127`); objects get no flags entry (`:164`) as upstream writes only `objects[i]`;
`applyOverrides`' `nexttriggerobject(o:object*)` capture into `nextTriggerObjectID` (`:193–199`, `GameScript.cpp:1592–1605`), its trigger-flag comparison reproducing upstream's `triggerflags[i] != tf` asymmetry (`:218–221` ↔ `GameScript.cpp:1614–1615`);
the r2192 `printFunction` fix is correct — `AppendFormat("{} {:*^{}}", value, str, len)` with `len` equal to
the paren index pads but never truncates, so `printFunction` printing the symbol whole
(`ScriptTables.js:61–63`) matches `GameScript.cpp:1323–1331`, and the debug-mode synonym limb
(`:158–161`) matches `:1407–1411`/`:1467–1471`/`:1524–1528`.

**Facade dead-wiring stays closed.** 3 208 member reads across the 147 files, 0 unsupplied. Six names my
extractor could not see were traced by hand: `getSlotItem` is a facade **method** (`boot.js:5803`, declared
so `this` binds), `setFeature` sits at `boot.js:6285` inside the facade literal, `GEMRB_VERSION` is
published on the booted facade (`r2084-gemrb-version.test.js:58`), `itemTypes`/`resolveEffect` come through
`gs` (`boot.js:6043`, `:2983`), `StoreName` is the store object's own field (`GUISTORE.js:483`), and
`setColor`/`pressButton` are the caller's `ctx`/a local object (wave 17's findings, still true).
`svc.playSound` on the GUI bag is `(ref, channel, x, y, flags)` (`boot.js:6204`) — the _other_ three
`playSound` shapes in boot (`:3029`, `:3309`, `:3650`) belong to actor/opcode bags, so the GUIScripts'
positional channel argument is right (which is exactly why W18-S6-04's missing argument is a divergence).

**`GUIScripts` constant folds (coordinator item 1).** The 13 oracle root modules with no same-named engine
file are accounted for:

| Oracle module    | JS home                                                                                                                                                                                     | Verdict                                                                                                                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Main.py`        | `Init`: SBGLOB creation at `boot.js:1972` + `GUIScripts/GUIClasses.js:36` (`createScrollbarARGs`, `GUIClasses.py:15–41`); the `stdioWrapper` is the port's logger (rule 14). `FixRaceTable` | **folded / GAP** — the fold for `Init`, **W18-S6-08** for `FixRaceTable`                                                                                                                                                                                              |
| `MetaClasses.py` | none needed: the `metaIDWrapper` metaclass binds Python objects to `GemRB.*`; the port's controls/tables _are_ the implementation (`core/GUI/Control.js`, `core/Table.js`)                  | **folded** (a Python-shape layer with no JS analogue)                                                                                                                                                                                                                 |
| `Actor.py`       | `core/Scriptable/Actor.js` — the pages hold real actor objects (`pc.getStat`, `pc.inventory`) instead of a re-exported Python wrapper                                                       | **folded**                                                                                                                                                                                                                                                            |
| `GUIDefines.py`  | `core/GUI/{Button,Window,TextEdit,TextArea,Label,ScrollBar}.js` + `includes/ie_action.js` (UAW)                                                                                             | **folded, values checked**: `IE_GUI_BUTTON_PICTURE` 2 / `DISABLED` 3 / `LOCKED` 4 (`GUIDefines.py:29,119,121` ↔ `Button.js:37,67,82`); all 18 `UAW_*` (`GUIDefines.py:351–368` ↔ `ie_action.js:7–25`)                                                                 |
| `ie_stats.py`    | `includes/ie_stats.js` (pure constants, no `def`)                                                                                                                                           | **folded**                                                                                                                                                                                                                                                            |
| `ie_restype.py`  | `GUIScripts/ieRestype.js` (capital R — a rename, not a gap)                                                                                                                                 | **folded**                                                                                                                                                                                                                                                            |
| `ie_action.py`   | `core/Scriptable/PCStatStruct.js:27` (`ACT`)                                                                                                                                                | **folded**                                                                                                                                                                                                                                                            |
| `ie_feats.py`    | `includes/ie_feats.js:98` (`FEAT`)                                                                                                                                                          | **folded**                                                                                                                                                                                                                                                            |
| `ie_slots.py`    | `core/Inventory.js:27` (`SLOT`); `TYPE_*` inlined with a cite at `InventoryCommon.js:479` (`6 /* TYPE_OFFHAND, ie_slots.py:34 */`) — no second home to drift from, so acceptable            | **folded**                                                                                                                                                                                                                                                            |
| `ie_modal.py`    | `core/Scriptable/Actor.js:875` (`Modal`, 0–5 = `ie_modal.py`)                                                                                                                               | **folded**                                                                                                                                                                                                                                                            |
| `ie_sounds.py`   | `DEF_*` are `defsound.2da` row numbers inlined with cites (`AREImporter.js:370–373`); `CHAN_*` names resolve through `core/Audio/AudioSettings.js:83`                                       | **folded**                                                                                                                                                                                                                                                            |
| `ie_spells.py`   | `core/Spellbook.js:29–46` (`LS_*`/`LSR_*`) + `SpecialSpell` (`core/GameData.js`)                                                                                                            | **folded**                                                                                                                                                                                                                                                            |
| `maze_defs.py`   | the `MH_*`/`ME_*`/`WALL_*` indices are copied into `pst/Maze.js:25–47`; `MAZE_MAX_DIM`/`MAZE_ENTRY_COUNT` have a second home in `core/Game.js:116–117`                                      | **acceptable, not a finding** — upstream itself keeps two homes (`maze_defs.py:4` "Keep these synchronized with maze definitions in Game.h") and `Maze.py` imports the Python one rather than reading `Game.h`; the port reproduces both, and the values agree (64/8) |

**`bg1/` is a documented gap, not a new one.** The oracle has `GUIScripts/bg1/` (24 modules) and the engine
has none; `decisions-2026-11-25-to-27.md:3215–3216` records the policy ("the port runs the BG2 branches and
logs refusals for the BG1/IWD1 continuations"), and the 8 remaining bg1 refusals
(`GUICG13.js:39,54`, `GUICG4.js:245,340`, `GUIPortraitCommon.js:186,296`, `LUSpellSelection.js:81,86`) all
name it.

**`DualClass.dcMainDonePressIn`** (`DualClass.js:791–848`) is a faithful split: the numeric class switch is
the documented `core/DualClass.js` fold (`DualClass.js:779–791`, r1689 W10-ITEM-7) whose `removeOldClassCasting`
(`core/DualClass.js:112–141`) really does carry `RemoveKnownSpells(PRIEST,1,7,1)` +
`SetMemorizableSpellsCount(0,WIZARD,0..8)`; the GUI order (profs → skills → switch → priest spell grant →
dump unusable → record refresh → close) matches `DualClass.py:148–241` except that `SkillsSave` moved ahead
of the switch (§6.5).

**Wave-17 S6 rows re-checked (6 of 19, per the brief's 4–8):**

| Row                                          | Verdict             | Evidence                                                                                                                                                                                                                                               |
| -------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W17-S6-01 (`pst/Maze` Python table API)      | **confirmed fixed** | `pst/Maze.js:134–150` now uses `queryFieldSigned(-1,-1)`/`getRowCount()`/`getRowName()`/`queryFieldSigned(area, …)` and documents the `TableMgr::QueryField(npos,npos)` → DEFAULT-cell law; the whole-`GUIScripts` sweep finds 0 real Python-API calls |
| W17-S6-02 (`iwd2` Enemy window)              | **confirmed fixed** | `iwd2/GUIREC.js:805` calls `openEnemyWindow(svc, 0)` (imported at `:40`), and the stale "not ported" text wave 17 named at `:769` is gone — `grep -n 'not ported' iwd2/GUIREC.js` is empty                                                             |
| W17-S6-09 (`printFunction` + synonym limb)   | **confirmed fixed** | `ScriptTables.js:61–63` prints the symbol whole; `:158–161` restores the debug synonym line. The fix left the _retry-pass_ message misdescribed — that is W18-S6-05                                                                                    |
| W17-S6-11 (`pst` records press)              | **confirmed fixed** | `pst/FloatMenuWindow.js:179` `if (i === 3) return openRecordsWindow(svc)`; the import at `:84` is now used                                                                                                                                             |
| W17-S6-12 (`LUCommon` IWD2 levels)           | **confirmed fixed** | `LUCommon.js:137–141` reads `IWD2_LEVELS` when `isIWD2(svc)`, with the fold documented in the doc block above                                                                                                                                          |
| W17-S6-13 (`profsColumnOf`)                  | **confirmed fixed** | `LUProfsSelection.js:143–150` gates on `isIWD1(svc) \|\| isBG1(svc)` and answers `classWeapons.getRowIndex(className)` — the game-family gate and the row ordinal, exactly `LUProfsSelection.py:167–173,231–232`                                       |
| W17-S6-20 (`createTopWinLoader` not invoked) | **confirmed fixed** | `pst/GUIINV.js:398,410`, `pst/GUIJRNL.js:128,139`, `pst/GUIMA.js:186` all invoke the returned closure (`)(button)`)                                                                                                                                    |

**Instrument results (whole slice, this tree):** `check-oracle-cites` → 21 326 cites, 7 875 named,
**0 stale**; `check-bare-cites --check` → 6 752 spans, **29 suspects, this slice owns none**
(W17-S6-06/‑07's two overruns are gone); `engine-purity` → 0 errors, 0 host-vocabulary warnings in 505 files;
`port-depth --check` → 0 drifted, 0 unmeasured; `port-methods --audit` → **1 259/1 259**;
`check-found-issues` → live 170 rows (7 open, **none in this slice**), archive 390 (348 fixed, all 52
wave-17 rows closed).

**Confirmed still open, not re-filed:** W15-29 — `Actions.js`/`Triggers.js`/`Objects.js` (13 lines each)
still name `ScriptLinks.js` as the redirect target while the action table lives in `ActionLinks.js` and the
trigger table in `StatTriggerLinks.js`.

---

## §6 Blind spots

Not claims — the places this slice has **not** earned an opinion about, in the order I would spend next
wave's budget.

1. **`GSUtils.js` — ~2 300 of 2 469 lines, unread by any wave.** `MoveBetweenAreasCore`, `SpellCore`,
   `AttackCore`, `CreateCreatureCore`, `SetupWishCore`, `TransformItemCore`, `PolymorphCopyCore`,
   `OverrideStatsIDS` and `displayStringCore`'s four flag limbs are the densest untested logic in the
   slice. Wave 17 read only `isInObjectRect` (265–270), the `setWait` site (972) and `getGroup`/`getReaction`.
   Suggested order: `:100–600` (the movement/area family), then `:900–1400` (the display family).
2. **`GUISTORE.js` :300–700 and :1000–2100** — I read the amount window and the subtotal spine; the
   bag/identify/heal/rumour constructors and the donate path were read only on the oracle side. The price
   arithmetic now lives in `core/StoreSession.js` (`purchasePrice`/`salePrice`, out of this slice), so
   verifying `GetRealPrice` end to end needs S4/S2's owner or a joint read.
3. **127 GUIScript bodies with no body read at all** — in particular `pst/GUIREC.js` (1 708),
   `InventoryCommon.js` (1 667 past §2's targeted 300), `iwd2/Feats.js` (684), `iwd2/GUISPL.js` (662),
   `pst/NewLife.js` (661), `pst/GUIOPT.js` (695), `GUIRECCommon.js` (582), `pst/GUIJRNL.js` (551),
   `iwd2/Skills.js` (465), `iwd2/CharOverview.js` (440). The strref-literal diff found nothing missing in
   them, but that instrument only sees 4–8 digit literals, not branch order or flags.
4. **The control-id census is not yet trustworthy.** `getControl(N)` vs `GetControl(N)` set-diffs produce
   false positives in every file that binds IDs through `press(win, N, …)`, loops or aliases
   (`GUISTORE`, `GUIREC`, `GUIRECCommon`, `pst/GUIREC`). Making it real needs per-window scoping (the port's
   `loadWindow`/`windowPack` pair as the scope key). Probe kept at `grb-tmp/audit18/control-ids.mjs`.
5. **`DualClass.js`: `SkillsSave` runs before the class switch, upstream after the priest-spell grant**
   (`DualClass.py:184–185` vs `DualClass.js:810`). Whether the port's `core/DualClass.js` seam rewrites
   thief-skill stats is the missing fact; if it does, the skills are saved then clobbered. One read of
   `core/DualClass.js` settles it — it is S3's file, so it was left alone.
6. **`iwd2/GUIREC.js` `displayGeneral` (:1 000–1 600)** — the largest unread block in that file; the
   level-up core is read, the sheet's per-class rows are not.
7. **`ActionLinks.js` ~7 500 lines and `StatTriggerLinks.js` ~2 950 lines** — wave 17's parameter-index
   instrument grades _which_ parameter a handler reads, not what it does with it; a handler that reads
   `int0` correctly and then applies the wrong opcode, IDS or guard is still invisible.
8. **Data-dependent questions I could not settle without game data.** (a) `iwd2/GUIREC.js:239`'s explicit
   `GTV.INT` for the `mxspl*` cell where upstream uses `GetValue`'s default: with the default a `*` cell
   comes back truthy and upstream keeps scanning, while `GTV.INT` yields 0 and `:240` breaks — whether any
   shipped `mxspl*` has a `*` before the last level decides whether that is observable at all (carried from
   wave 17 §6.9(a), still unsettled).
   (b) `getECL`/`getFavoredClass` read `races.2da`/`clastext.2da` columns I cannot open.
9. **Live behaviour of W18-S6-01/‑02/‑03.** All three are argued from the mask arithmetic and the dispatch,
   not from a booted BG2:EE Wild Mage or an IWD2 wizard. A four-line harness (a `svc` stub answering
   `isIWD2`, a spellbook with one spell in book 6) would turn the "empty row" consequence into a pinned test.
10. **`ScriptEngine.js`** — only re-read at the diff level (4 cite lines). `RegisterScriptingRef`/
    `GetScriptingGroup` and the `ScriptingClass()`/`InvalidId` absences are recorded deviations; nobody has
    re-read the bodies since wave 16.
