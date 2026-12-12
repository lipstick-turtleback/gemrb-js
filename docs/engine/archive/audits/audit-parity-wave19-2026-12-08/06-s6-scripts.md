# S6 — the scripting layer: `GameScript` link tables + BCS engine, `ScriptEngine`, and all 148 GUIScripts

- Tree: branch `truthfulness-sweep`, `git rev-parse --short HEAD` = **`56df0800`** (r2202), working tree
  clean (`git status --porcelain` empty at start and at write time; nothing in the read set was dirty).
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209b9b668ffb3ff888dc64080214044cc304` (read-only; every cite
  below is relative to `gemrb/`).
- Wave 19, slice 6. **Verification only** — this file is the only thing written; probes live under
  `grb-tmp/audit19/` and none was applied.
- Scope owned (169 files, ≈63 960 engine lines):
  - `packages/engine/src/core/GameScript/**` — 21 files, 17 975 lines: `ActionLinks.js` 8 144,
    `StatTriggerLinks.js` 3 024, `GSUtils.js` 2 469, `GameScript.js` 766, `ScriptLinks.js` 544,
    `Matching.js` 540, `ScriptTables.js` 447, `ParseText.js` 387, `ParseBCS.js` 365, `VariableLinks.js` 286,
    `DialogLinks.js` 190, `Targets.js` 184, `ScriptFlags.js` 145, `TravelLinks.js` 129, `ActionParams.js` 35,
    `JournalLinks.js` 33, `ScriptDebugLog.js` 27, `Actions.js`/`Triggers.js`/`Objects.js` 13 each.
  - `packages/engine/src/core/ScriptEngine.js` 221.
  - `packages/engine/src/GUIScripts/**` — **148** files, 45 986 lines (85 root + 42 `iwd2/` + 21 `pst/`).
- Out of scope (other slices): `plugins/GUIScript/**` (S5), `core/Scriptable/**` (S3), `boot.js` (S1),
  `core/StoreSession.js`/`core/Spellbook.js`/`core/GameData.js` (S4). I own **what the scripts read out of
  boot's facade**, not the facade itself.

---

## §1 Verdict

**The scripting machinery is a faithful port and this wave found no P0 and no P1.** Measured, not
inherited: the link tables match the oracle on **names _and_ flags** (426/426 triggers, 629/629 actions,
139/139 objects, 14/14 ids — 0 flag mismatches), and the per-action **parameter reads** match on every one
of the 624 comparable handlers. `ParseBCS`/`ScriptTables` are behaviourally identical to
`ParseBCS.cpp`/`GameScript.cpp`, and of the nine wave-18 rows in this slice the eight I re-checked
hold — seven fixed outright, `W18-S6-03` only half (§5.7).

- **What is wrong is concentrated in the r2202 action-bar fix and in cite anchoring.**
  r2202 replaced wave-18's single refusal (`W18-S6-03`) with four real row implementations — and the rows
  are correct as far as they go, but **not one of the four has its setter**, and the row a press reaches
  (`SpellPressed`) is missing the bard-song arm, so the IWD2/IWD1 song row would _cast a spell_ rather
  than select a song. The Expertise/Power-Attack picker additionally reads a dictionary variable whose only
  writer (`HandleModalFeatButton`) is unported, so it can never resolve a row.
- **Second class: dropped seam arguments, one live instance.** `GUIRECCommon.js:313` plays the voice
  preview with `(ref, channel)` and drops upstream's `0, 0, SND_SPEECH` — the same shape wave 18 fixed in
  `ActionsWindow` (`W18-S6-04`), so the family is not closed.
- **Third: cite anchoring one line past the statement, 7 sites** — the same class wave 18's r2199
  re-anchoring introduced elsewhere. All 7 are exactly one to three lines off and land on blank lines; the
  ratchet gate already flags them but nothing else can see them.
- **Residual risk is depth, and it is unchanged in shape**: `GSUtils.js` is now ~60 % read (all five
  shared cores plus the display/variable/DiffCore/CanSee families are verified), while `ActionLinks.js`
  (~7 000 lines) and ~130 GUIScript bodies remain census-only. Nothing I read hid a BG2:EE-default-path
  divergence.

Counts: **0 P0 · 0 P1 · 2 P2 · 5 P3**; kinds `PARITY` 4 · `GAP` 1 · `STALE` 2.

---

## §2 Coverage

Depth vocabulary: **deep** = the whole file (or the named limb plus every branch) read against the oracle
line by line; **targeted** = named limbs read against the oracle, the rest censused; **mechanical** =
symbol/name/constant extraction only.

### 2.1 `core/GameScript/**` and `core/ScriptEngine.js`

| Engine file                                                                                                                                      | Oracle                                              | Census / instrument                                                                                                                                                                                                                                                                                                                                                                                                                                            | Depth                                                                                                                        | Result                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `ScriptLinks.js` (544)                                                                                                                           | `Objects.cpp`, `Actions.cpp`, `Triggers.cpp` tables | `actionLinks` 8, `triggerLinks` 13, `objectLinks` 139, `idsLinks` 14                                                                                                                                                                                                                                                                                                                                                                                           | **deep** on the tables + flags (`s6-links.mjs`)                                                                              | clean — 139/139, 14/14, 0 flag drift          |
| `ActionLinks.js` (8 144)                                                                                                                         | `Actions.cpp` 7 954                                 | 550 inline + 31 helper batches; flags + per-handler parameter reads censused (`s6-actionparams.mjs`)                                                                                                                                                                                                                                                                                                                                                           | **targeted** — the 40 handlers with parameter-read divergence candidates, the EE-stub block, the stat-change/`.map()` family | no new row (§5)                               |
| `StatTriggerLinks.js` (3 024)                                                                                                                    | `Triggers.cpp` 4 907                                | 426 names + flags                                                                                                                                                                                                                                                                                                                                                                                                                                              | **mechanical** (names/flags only; bodies not re-read)                                                                        | 426/426, 0 flag drift                         |
| `GSUtils.js` (2 469)                                                                                                                             | `GSUtils.cpp` 2 725                                 | ~60 exports; **read deep**: 60–270 (movement/area/`MIC`/`MNT`/store/has-item), 375–540 (`getNearest*`/`diffCore`/`canSee`/`seeCore`), 880–1001 (`displayStringCore`/`VC`), 1245–1324 (`createCreatureCore`), 1454–1600 (`attackCore`/`moveNearerTo*`), 1608–1748 (`setupWishCore`/`ambientActivate`/`interruptSpellcasting`), 1749–1906 (`spellCore`), 2110–2245 (`moveGlobalObjectCore`/`ScriptVariables`), 2280–2330 (`OverrideStatsIDS`/`beginDialog` head) | **deep on the five shared cores** + targeted elsewhere                                                                       | **1 P3** (W19-S6-03)                          |
| `ScriptTables.js` (447)                                                                                                                          | `GameScript.cpp:1284–1801`                          | `findLink`, `printFunction`, 24 aliases, `canonicalActionLinks`, `createOpcodeTable`, `applyOverrides`, `applyFlags`, `readObjectLayouts`, `initializeIEScript`                                                                                                                                                                                                                                                                                                | **deep** (whole file)                                                                                                        | clean; W18-S6-05 fix verified                 |
| `ParseBCS.js` (365)                                                                                                                              | `ParseBCS.cpp` 274 + `GameScript.cpp:1816–1848`     | 10 limbs                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **mechanical** (wave-18 deep read carried; 0 changed lines)                                                                  | clean                                         |
| `GameScript.js` (766)                                                                                                                            | `GameScript.cpp:1804–2404`                          | runtime limbs                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **mechanical** (0 changed lines since c2a0dbe5)                                                                              | no new row                                    |
| `ParseText.js` (387)                                                                                                                             | `ParseText.cpp` 546                                 | `#idsValue`, `#object`, token scan                                                                                                                                                                                                                                                                                                                                                                                                                             | **mechanical** (wave-18 deep read carried)                                                                                   | clean                                         |
| `Matching.js` (540) / `Targets.js` (184)                                                                                                         | `Matching.cpp` 772 / `Targets.cpp` 140              | exported names                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **mechanical**                                                                                                               | clean                                         |
| `VariableLinks.js` (286)                                                                                                                         | `Actions.cpp:103–182,3403–3447,5714–5718`           | read `writeTimer`/`setGlobal`/`incrementOnce`/`setglobalrandom`/`setglobaltimer*`/`sg`/`starttimer`/`startrandomtimer`                                                                                                                                                                                                                                                                                                                                         | **targeted** — the whole timer/global family read against `Actions.cpp:95–200`                                               | clean                                         |
| `DialogLinks.js` (190), `JournalLinks.js` (33), `TravelLinks.js` (129), `ScriptFlags.js` (145), `ActionParams.js` (35), `ScriptDebugLog.js` (27) | as wave 17                                          | names only                                                                                                                                                                                                                                                                                                                                                                                                                                                     | **mechanical**                                                                                                               | no finding                                    |
| `Actions.js`/`Triggers.js`/`Objects.js` (13 each)                                                                                                | —                                                   | redirect stubs                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **deep** (13 lines)                                                                                                          | W15-29 **confirmed still open**, not re-filed |
| `core/ScriptEngine.js` (221)                                                                                                                     | `ScriptEngine.cpp` 42, `.h` 220                     | 16/16 members                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **mechanical**                                                                                                               | no finding (§6.7)                             |

### 2.2 `GUIScripts/**` — 148 files

**Mechanical instruments re-run over all 148:** file census (208 oracle `.py` → 148 `.js`, **18 oracle
basenames have no same-named module**, every one accounted for in §5.6; 2 port-only modules: `FixRaceTable.js`
— the new `Main.py` home — and `ieRestype.js`, the capital-R rename of `ie_restype.py`); the registry
census (`GUI_SCRIPT_MODULES` 63 keys + `GAME_SCRIPT_MODULES` iwd2 38 / pst 20; **all 23 module names the
oracle engine dispatches to by name resolve**, incl. `Maze` in the pst overlay at `boot.js:777`).

| Engine file(s)                                                                                                                                                                                                                                                                                                                                                                                                                                    | Oracle                                              | Depth                                                                                                                                                                                                                                            | Result                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `ActionsWindow.js` (1 790)                                                                                                                                                                                                                                                                                                                                                                                                                        | `ActionsWindow.py` (1 665) + `Spellbook.py:192–460` | **deep** on the whole r2201/r2202 diff (316 lines), the `handlers` map (43 keys) vs the oracle's 87 `def`s, `setupSpellIcons`, `setupModalFeats`, `setupBookSelection`, `spellPressed`, `assignQuickSpell`, `setActionIcon`'s handler resolution | **2 P2** (W19-S6-01/02) + 2 P3 (W19-S6-04/05)                                                      |
| `GUIRECCommon.js` (582)                                                                                                                                                                                                                                                                                                                                                                                                                           | `GUIRECCommon.py` (691)                             | **targeted** — `PlaySoundPressed` in full (`:285–320`), the cite at `:86`                                                                                                                                                                        | **1 P2** (W19-S6-02) + cite (W19-S6-06)                                                            |
| `Spellbook.js` (774)                                                                                                                                                                                                                                                                                                                                                                                                                              | `Spellbook.py` (700)                                | **deep** on the r2202 refactor (`pythonSpellDict`, `getKnownSpells`, `getUsableMemorizedSpells`) + `SetupModalFeats`/`SelectModalFeat`/`HandleModalFeatButton` on the oracle side                                                                | feeds W19-S6-01/04; refactor is faithful                                                           |
| `FixRaceTable.js` (122, new)                                                                                                                                                                                                                                                                                                                                                                                                                      | `Main.py:52–94`                                     | **deep** (whole file vs the whole oracle function)                                                                                                                                                                                               | **clean**, W18-S6-08 confirmed fixed (§5.7)                                                        |
| `GUICommon.js` (781)                                                                                                                                                                                                                                                                                                                                                                                                                              | `GUICommon.py` (818)                                | **targeted** — `ceildiv`'s three call sites, `setButtonAnchor`                                                                                                                                                                                   | clean; `ceildiv` folded inline (`:166`, `:388`)                                                    |
| `LUSpellSelection.js` (537), `LUHLASelection.js` (266), `LUProfsSelection.js` (450)                                                                                                                                                                                                                                                                                                                                                               | same-named `.py`                                    | **targeted** — `UpdateScrollBar` counts, `SkipProfs[-1]`, the `:420` cite                                                                                                                                                                        | 1 cite (W19-S6-06)                                                                                 |
| `GUISTORE.js` (2 304)                                                                                                                                                                                                                                                                                                                                                                                                                             | `GUISTORE.py` (2 011)                               | **targeted** — the r2202 amount-window fix (`:275–295`)                                                                                                                                                                                          | W18-S6-07 confirmed fixed                                                                          |
| `iwd2/GUIREC.js` (1 919)                                                                                                                                                                                                                                                                                                                                                                                                                          | `iwd2/GUIREC.py` (1 495)                            | **targeted** — `finishLevelUp`'s BAB/level write (`:680–710`), the `LEVELS[-1]` wrap (`:725–745`)                                                                                                                                                | W18-S6-06/‑09 confirmed fixed                                                                      |
| `DualClass.js` (853), `GUICommonWindows.js` (654)                                                                                                                                                                                                                                                                                                                                                                                                 | same-named `.py`                                    | **targeted** — the two cite sites                                                                                                                                                                                                                | 1 cite row (W19-S6-06)                                                                             |
| `GUIMG.js` (1 049), `GUIOPT.js` (619), `pst/GUIOPT.js` (695), `GUIOPTExtra.js` (712), `PortraitWindow.js` (703), `Container.js` (496), `PaperDoll.js` (448), `MenuWindow.js` (443), `GUIPR.js` (438), `CharGenCommon.js` (434), `GUIJRNL.js` (431), `LUCommon.js` (398), `GUIMA.js` (397), `GUILOAD.js` (393), `MessageWindow.js` (390), `TextScreen.js` (337), `GUISAVE.js` (336), `GUIClasses.js` (314), `Console.js` (280), `Clock.js` (95), … | same-named `.py`                                    | **targeted** on `GUIMG`'s sorcerer label (`:196` vs `:282–287`), `GUIOPT`'s `UpdateVolume` (`:234–238` vs `:443`), `TextScreen`'s `SND_SPEECH` (`:288`), `Container`'s ceil counts; the rest **mechanical** (constant/strref censuses carried)   | clean on the sampled sites                                                                         |
| `InventoryCommon.js` (1 667), `GUIREC.js` (783), `LevelUp.js` (478), `GUICG*` (24 files), `CharGen*` (10), `Import*` (2), `Start*` (4), `Autodetect*` (3), `PartyReform`, `GUISONGS`, `BGCommon`, `CommonTables`, `CommonWindow`, `ieRestype`, `GameCheck`, `DemoEnd`, `ExportFile`, `QuitGame`, `GUIWORLD`, `GUIMACommon`, `GUICG13`, …                                                                                                          | same-named `.py`                                    | **mechanical** only                                                                                                                                                                                                                              | **unknown, not clean** (§6.3)                                                                      |
| `iwd2/**` (42 files, 10 175 lines) and `pst/**` (21 files, 8 650 lines)                                                                                                                                                                                                                                                                                                                                                                           | same-named `.py`                                    | **mechanical**, except `iwd2/GUIREC.js` (targeted) and `pst/FloatMenuWindow.js`'s `GetUsableMemorizedSpells` import (`:78`, `:441`)                                                                                                              | unknown (§6.3) — `iwd2/Feats` 685, `iwd2/GUISPL` 662, `pst/GUIREC` 1 708, `pst/NewLife` 661 unread |

**Honest statement of what I did not read:** `GSUtils.js` 540–880, 1004–1180, 1187–1450, 2015–2115,
2253–2280, 2330–2469; `ActionLinks.js` beyond the ~40 handlers named in §2.1 (~7 000 lines); all of
`StatTriggerLinks.js` past the name/flag census; `GameScript.js`/`Matching.js`/`ParseText.js` bodies; 130
GUIScript bodies entirely (the largest are listed in §6.3).

---

## §3 Findings

| #         | Sev    | Kind   | Port (file:line)                                                                                                                                                                                | Oracle cite                                                                                                                                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Conf. |
| --------- | ------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W19-S6-01 | **P2** | GAP    | `GUIScripts/ActionsWindow.js:1634–1648`, `:843–884`, `:1166–1188`                                                                                                                               | `ActionsWindow.py:656–660`, `:666–675`, `:742–746`, `:767–777`, `:1013–1029`, `:1137–1140`, `:748–765`; `Spellbook.py:360–398`                                                        | r2202 implemented the four wave-18-refused action-bar rows (`QSHAPES`, `QSONGS`, `SKILLS`, `MODALFEATS`) but **not one of their setters**, so all four stay unreachable — and the handler a song press reaches (`SpellPressed`) lacks the song arm, so on IWD1/IWD2 pressing a song would fall into `SpellCast(pc, floor(encoded/1000), encoded%1000)` instead of `SelectBardSong`+`ActionBardSongPressed`. `setupModalFeats` additionally reads `ModalFeatStat`, whose **only writer** is the unported `HandleModalFeatButton`, so it resolves row `-4096` of `mdfeats.2da` and returns false on every press                                                                                         | port `handlers` map = 43 keys (`:311–430`) with no `Song/Shape/Skills/ModalFeat` entry; `grep -c 'startBarConfiguration\|ShapeChange\|SelectBardSong\|TypeSpell\|QSpec\|ClearPressed\|RestorePressed\|EmptiedButton' ActionsWindow.js` = **0**; the only writers of `ActionLevel` are the port's `setActionLevel` calls at `:288–413`, `:677–693`, `:816`, `:895`, `:1045–1053`, `:1160–1186` — none of the four values; `setActionIcon` resolves `findHandler("Pressed"/"RightPressed")` by name (`GUIScript.js:1551–1559`), so a missing key is a dead button | high  |
| W19-S6-02 | **P2** | PARITY | `GUIScripts/GUIRECCommon.js:313`                                                                                                                                                                | `GUIRECCommon.py:201`                                                                                                                                                                 | The voice preview drops three of upstream's five `PlaySound` arguments: `svc.playSound(ref, \`CHARACT${pc.InParty - 1}\`)`vs`GemRB.PlaySound(VoiceSet+SoundSeq[i], "CHARACT"+str(pc-1), 0, 0, SND_SPEECH)`. With `flags` defaulting to 0 the host skips the SND_SPEECH path (documented as _"use 4 for speeches or other sounds that should stop the previous sounds"_), so previews no longer cut the previous sample and lose the speech-type treatment                                                                                                                                                                                                                                             | port `:313`; facade signature `boot.js:6266` `playSound: (ref, channel = null, x = 0, y = 0, flags = 0)` and its `if (flags \|\| x \|\| y)` branch; the 5-arg shape is used correctly elsewhere (`TextScreen.js:288`, `ActionsWindow.js:277` after W18-S6-04); `ie_sounds.py:58` `SND_SPEECH = 4`                                                                                                                                                                                                                                                               | high  |
| W19-S6-03 | P3     | PARITY | `core/GameScript/GSUtils.js:155–196`                                                                                                                                                            | `GSUtils.cpp:1382–1417`                                                                                                                                                               | `moveBetweenAreasCore` drops upstream's unconditional entry log `Log(MESSAGE, "GameScript", "MoveBetweenAreas: {} to {} [{}.{}] face: {}", …)` (`:1384–1386`) while its own doc block claims the whole `:1382–1417` range. The function is otherwise faithful, including the map-load failure (which upstream does not handle and the port turns into a logged refusal + `return false`, a marked rule-12/21 addition)                                                                                                                                                                                                                                                                                | port has no `MoveBetweenAreas:` MESSAGE anywhere (`grep -rn 'MoveBetweenAreas' packages/engine/src` → only `TravelLinks.js:75`'s missing-actor warning and this file); oracle log at `GSUtils.cpp:1384–1386`                                                                                                                                                                                                                                                                                                                                                    | high  |
| W19-S6-04 | P3     | PARITY | `GUIScripts/ActionsWindow.js:860–881`                                                                                                                                                           | `Spellbook.py:434` (`GUICommon.SetButtonAnchor`)                                                                                                                                      | The new modal-feat picker omits `GUICommon.SetButtonAnchor(Button)`: upstream calls it for every level button right after `SetFlags(PICTURE\|ALIGN_BOTTOM\|ALIGN_RIGHT)`. The port's `setButtonAnchor` exists (`GUICommon.js:768`) and is used by other icon rows (`InventoryCommon.js:1421`), so the feat buttons are the only spell-icon buttons drawn without the ANCHOR flag and the per-game inset                                                                                                                                                                                                                                                                                               | port loop `:860–881` (setSpellIcon → setFlags → tooltip, no anchor call); oracle `:432–434`; `GUICommon.js:761–770`                                                                                                                                                                                                                                                                                                                                                                                                                                             | high  |
| W19-S6-05 | P3     | PARITY | `GUIScripts/ActionsWindow.js:1416–1417`                                                                                                                                                         | `Spellbook.py:330–334`                                                                                                                                                                | The spell-row icon sprites are set on every game: `setSprites(gs, btn, "guibtbut", 0,0,1,2,3)` runs unconditionally where upstream guards it with `if Spell['SpellResRef']:` and skips it entirely on IWD2 (`if not GameCheck.IsIWD2 ()`). On IWD2 the port overwrites the CHU's button frames for buttons that carry no sprites upstream                                                                                                                                                                                                                                                                                                                                                             | port `:1416`; oracle `:331–332`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | high  |
| W19-S6-06 | P3     | STALE  | 7 sites: `ActionsWindow.js:679`; `DualClass.js:404`, `:424`; `GUICommonWindows.js:420`, `:425`; `GUIRECCommon.js:86`; `LUSpellSelection.js:420`; `core/GameScript/ActionLinks.js:4096`, `:5658` | `ActionsWindow.py:299–301`; `DualClass.py:457`, `:464`; `GUICommonWindows.py:121–124`, `:248–250`; `GUIRECCommon.py:101`; `LUSpellSelection.py:335`; `Actions.cpp:4525`, `:5659–5665` | Seven oracle cites sit one to three lines past the statement they describe, all landing on **blank** lines or on the next function: `ActionsWindow.py:300–302`/`:302` (body is `:299–301`), `DualClass.py:461` (the `CLASSID` lookup is `:464`; `:461` is `global`), `GUICommonWindows.py:266`/`:268` inside a `SetTopWindow` doc block (blank — and `:266` belongs to `ToggleWindow`; the claims are `:121–124` and `:248–250`), `GUIRECCommon.py:102` (blank; the `SetState(IE_GUI_BUTTON_ENABLED)` is `:101`), `LUSpellSelection.py:333` (blank; the content is `:335`), `Actions.cpp:4524` (blank; `Distance(...)` is `:4525`), `Actions.cpp:5653` (blank; the range computation is `:5659–5665`) | `check-bare-cites --check` reports all seven as suspects (`28 suspect(s)` against the ceiling of 29, and 7 of the 28 are in this slice); each pair above was opened on both sides                                                                                                                                                                                                                                                                                                                                                                               | high  |
| W19-S6-07 | P3     | STALE  | `docs/engine/found-issues.md:536–542`                                                                                                                                                           | `GUIScripts/Spellbook.py:32–73`; `GUIScripts/ActionsWindow.js:63`                                                                                                                     | The r2037 ledger section is headed **`(`open`)`** and states that "`ActionsWindow.js` already had a private copy with its own keys and its own index walk; that copy is still what paints the BG2 action bar". The duplicate is gone — `ActionsWindow.js:63` imports the single `getUsableMemorizedSpells` from `Spellbook.js` (0 local copies in the tree) — and the section carries **no status row**, so `check-found-issues.mjs` cannot count or close it: it is permanent, unwitnessed documentation of a state that ended                                                                                                                                                                       | `grep -rn 'getUsableMemorizedSpells' packages/engine/src/GUIScripts` → Spellbook.js:721 (definition), ActionsWindow.js:63/807/1345, pst/FloatMenuWindow.js:78/441; `check-found-issues` reports 170 live rows / 7 open, none of them this one                                                                                                                                                                                                                                                                                                                   | high  |

Counts: **0 P0 · 0 P1 · 2 P2 · 5 P3**; kinds `PARITY` 4 · `GAP` 1 · `STALE` 2.

---

## §4 Detail

### W19-S6-01 — the four r2202 rows have no setter, and the song press has no arm

**Oracle — the setters.** Every one of the four levels is entered from a button handler the port does not
have:

```python
def ActionQShapeRightPressed (which):      # :656–660
	GemRB.SetVar ("QSpell", which); GemRB.SetVar ("TopIndex", 0)
	SetActionLevel (UAW_QSHAPES); UpdateActionsWindow ()
def ActionShapeChangePressed ():           # :742–746
	SetActionLevel (UAW_QSHAPES); GemRB.SetVar ("TopIndex", 0); UpdateActionsWindow ()
def ActionQSongRightPressed (which):       # :666–675
	if GemRB.GetVar ("ActionLevel") != UAW_QSONGS: StartBarConfiguration (); return
	GemRB.SetVar ("QSpell", which); …; SetActionLevel (UAW_QSONGS); UpdateActionsWindow ()
def ActionBardSongRightPressed ():         # :767–777
	if GemRB.GetVar ("SettingButtons") and len(Spellbook.GetKnownSpells (pc, IE_IWD2_SPELL_SONG)) > 1:
		SetActionLevel (UAW_QSONGS); GemRB.SetVar ("TopIndex", 0); UpdateActionsWindow ()
	else: StartBarConfiguration ()
def ActionSkillsPressed (): … SetActionLevel (UAW_SKILLS) …          # :1013–1021
def ActionSkillsRightPressed (): … SetActionLevel (UAW_SKILLS) …     # :1023–1029
```

and `UAW_MODALFEATS`' only entry point is the innates decoration
`HandleModalFeatButton` (`Spellbook.py:360–398`), which at `:365` builds
`featStat = modalFeat | EXTRASETTINGS` and at `:396–398` does
`GemRB.SetVar("ModalFeatStat", featStat); Button.OnPress(onPress2)`.

**Port** (`GUIScripts/ActionsWindow.js:1634–1648`) draws the rows:

```js
} else if (actionLevel === UAW.QSHAPES || actionLevel === UAW.QSONGS) { … row = setupSpellIcons(…) }
} else if (actionLevel === UAW.SKILLS) { setupSkillSelection(pc);
} else if (actionLevel === UAW.MODALFEATS) { setupModalFeats(pc);
```

None of `ActionQShapeRightPressed`, `ActionShapeChangePressed`, `ActionQSongRightPressed`,
`ActionBardSongRightPressed`, `ActionSkillsPressed`, `ActionSkillsRightPressed` or
`HandleModalFeatButton` exists in `packages/**` (`grep` for `startBarConfiguration`, `ShapeChange`,
`SelectBardSong`, `TypeSpell`, `QSpec`, `ClearPressed`, `RestorePressed`, `EmptiedButton` in
`ActionsWindow.js` → 0 hits each), and the `handlers` map (`:336–423` + `savedActionByHandler` `:424–433`, 43 keys) has no `Song*`, `Shape*`,
`Skills*` or `ModalFeat*` entry. `setActionIcon` resolves handlers **by name**
(`plugins/GUIScript/GUIScript.js:1551–1559`), so a missing key is a dead button, not a fallback.

**The press path is also wrong for songs.** Upstream's `SpellPressed` opens with the song arm
(`ActionsWindow.py:1137–1140`):

```python
	if Type == 1 << IE_IWD2_SPELL_SONG or (Type == 1 << IE_SPELL_TYPE_SONG and not GameCheck.IsIWD2()):
		SelectBardSong (Spell); ActionBardSongPressed(); return
```

`SelectBardSong` (`:748–765`) computes `idx = which % ((1 << songType) * 100)` and applies
`GemRB.ApplyEffect(pc, 'ChangeBardSong', 0, idx, qsong, "", "", "", 1)`. The port's `spellPressed`
(`ActionsWindow.js:1166–1188`) has **no** song branch: it decodes `type = floor(encoded/1000)` and calls
`svc.spellCast(pc, type, index)`. For a song button drawn from book 9 that is
`SpellCast(pc, 512, i)` — not a spell at all.

**Consequence.** All four r2202 rows are unreachable (nothing in the tree writes those four `ActionLevel`
values), and if one were reached: the QSONGS row casts garbage, and `setupModalFeats` reads
`vars.get("ModalFeatStat") ?? 0` → `tableGetValue(table, 0 - 0x1000, 0, GTV.STR)` = a negative row index,
so it logs _"has no spell"_ and returns false. The row this wave's fix round was built to close is still
inert on every game, and on IWD1/IWD2 it is now inert in a _harmful_ place (the press handler).

### W19-S6-02 — the voice preview drops `SND_SPEECH`

**Oracle** (`GUIRECCommon.py:195–202`):

```python
	GemRB.PlaySound (VoiceSet + SoundSeq[SoundIndex], "CHARACT" + str(pc - 1), 0, 0, SND_SPEECH)
```

**Port** (`GUIRECCommon.js:307–315`):

```js
			const ref = voiceSet + seqUsed[soundIndex];
			nextSound(seqUsed);
			if (svc.hasResource?.(ref, SClassID.IE_WAV_CLASS_ID)) {
				if (svc.playSound) svc.playSound(ref, `CHARACT${pc.InParty - 1}`);
```

The facade is `playSound: (ref, channel = null, x = 0, y = 0, flags = 0)` (`boot.js:6266`), and its flags
branch (`:6272`) is what carries the "stop the previous sound / speech" behaviour the oracle's own doc
string describes (`GUIScript.cpp:3732`: _"type - defaults to 1, use 4 for speeches or other sounds that
should stop the previous sounds"_). With `flags = 0` and `x = y = 0`, the call takes `seam(ref, channel)`
and `SND_SPEECH` is lost. The channel argument itself is right (`pc.InParty` is the 1-based party slot —
`core/Scriptable/Actor.js:1621` `this.InParty = partyslot & 0xff` — so `InParty - 1` is upstream's
`pc - 1`). This is the same family as wave 18's `W18-S6-04` (fixed at `ActionsWindow.js:283`), which
is why it is worth a row: the family is _not_ swept.

---

## §5 Verified clean (wave 20 need not re-read these)

**5.1 The link tables, names _and_ flags** (`grb-tmp/audit19/s6-links.mjs`). Parsed the oracle's
`triggernames[]` (`GameScript.cpp:56–484`), `actionnames[]` (`:487–1120`), `objectnames[]` (`:1123–1264`)
and `idsnames[]` (`:1266–1282`) — including the `NULL`-handler rows — evaluated every `AF_*` flag
expression against `GameScript.h:300–313`, then diffed against the port's assembled arrays
(`ScriptLinks.actionLinks/triggerLinks/objectLinks/idsLinks` + `ActionLinks.actionLinks/actionLinksBatch` +
the variable/dialog/journal/travel batches):

- triggers **426/426**, objects **139/139**, ids **14/14** — 0 missing, 0 extra.
- actions **629/629** present. **Five** names are port-only: the four documented EE stubs
  (`continuegame`, `disableai`, `waitforvoicechannel`, `playsoundthroughvoice` —
  `ActionLinks.js:805–828`, the r1744 S6-02 decision) and the `playdeadinterruptible` spelling pair.
  Two _oracle_ names (`createvisualeffectobjectSticky`, `setglobalrandomplus`) are absent from the
  port's arrays but registered by `actionAliases` (`ScriptTables.js:76–105`, `:92`), and both are
  bound to the **same** handler the oracle's table binds (`GameScript.cpp:961–962` → one
  `GameScript::SetGlobalRandom`; `:599` and `:1065` → one `CreateVisualEffectObjectSticky`) —
  traced, not assumed.
- **flags: 0 mismatches in all four tables.** Every `AF_INVALID`/`AF_INSTANT`/`AF_BLOCKING`/`AF_ALIVE`/
  `AF_MERGESTRINGS`/`AF_HAS_OBJECT` row agrees.

**5.2 Action-handler parameter reads** (`grb-tmp/audit19/s6-actionparams.mjs`). For each of the 624
oracle action handlers I extracted the `parameters->…Parameter` fields its body reads and compared with
the port handler's `action.…Parameter` reads. Nine handlers looked divergent; all nine are folds:
`addhp`/`changestat`/`changestatglobal`/`sethppercent`/`setteambit` read `objects[1]` through
`statTarget()` (`ActionLinks.js:281–284`), and
`setglobaltimer`/`realsetglobaltimer`/`setglobaltimerrandom` read `string0Parameter` through
`writeTimer()` (`VariableLinks.js:61–68`). `movetopoint` (`:586–589`) delegates to `moveToPoint(sender,
action, int0, true)`, whose own body reads `pointParameter`. No handler reads a field the oracle does not,
and no oracle handler's field set is unrepresented.

**5.3 The five shared cores, deep.** Each read against its full oracle body:

- `attackCore` (`GSUtils.js:1454–1553`) vs `GSUtils.cpp:1512–1604` — `Immobile` + `roundStart = 0`;
  `PUPPETMASTERTYPE < 3` debug log; self-attack warning; the composite
  invisible/dead/`IF_ACTIVE|IF_VISIBLE`/`AVATARREMOVAL` gate with `trigger_targetunreachable`; weapon
  header → `EquipBestWeapon(EQUIP_MELEE)` + `trigger_unusable`; `range += 10` for door/container; the
  `AC_NO_SOUND`/`CurrentActionTicks`/`InDialog` message arm with `ActionAttack` + `PlayWarCry(5)`; the
  angle + area/range/LOS/`CanSee` gate; the bash-lock arm; `LastTarget`/`LastTargetPersistent`;
  `PerformAttack(GameTime)`. Limb order identical.
- `spellCore` (`:1749–1906`) vs `:2236–2404` — marked-spell arm, `SC_SETLEVEL` decode
  (`resref0 ? int0 : int1`), `SC_NO_DEAD`/`GA_NO_DEAD` + `0x7fffffff`, `getStoredActorFromObject`,
  the no-target limb (`int2 = 0`, `releaseCurrentAction`, `SetStance(READY)`), the target-unreachable limb
  (trigger + `NoSeeNoCast` + `AUTOPAUSE::NOTARGET` + `FreeSpell`), the range/LOS/`InMove` limbs with
  `MNT::FinalDistance`, `SetOrientation`, `SetModal(None)`, the aura check, `CurrentActionInterruptible`,
  `duration = CurrentActionState--` / `CastSpell(...)`, `ST_DOOR → 0`, the `-1` and `> 0` limbs,
  `InterruptSpellcasting`, and the `LastSpellTarget`/`LastTargetPos`/error tail.
- `createCreatureCore` (`:1251–1324`) vs `:849–931` — including upstream's reassignment of `Sender` in
  the `CC_OBJECT` case, which the port models as `origin` so the later map/`LastMarked`/trap-launch reads
  follow the same object.
- `moveGlobalObjectCore` (`:2115–2139`) vs `:2681–2707` — offscreen dest, `persistent() ||
!CreateMovementEffect` gate, `MoveFamiliars` for `GetPC(0)`.
- `moveBetweenAreasCore` (`:155–196`) vs `:1382–1417` — except the log (W19-S6-03); in particular the
  `!area.IsEmpty() && (!map1 || area != map1->GetScriptRef())` test, party world-map
  `WMP_ENTRY_VISITED|VISIBLE`, `SetPosition(adjust)`, `SetStance(READY)`, `face != -1`, and the
  `CenterOnActor` flag — the port's `game.services.centerOnActor` is exactly
  `setScreenFlags(CenterOnActor, OR)` (`boot.js:4700–4703`), so it is a faithful seam, not a host stand-in.

**5.4 `displayStringCore` / `DisplayStringCoreVC`** (`:883–1001`) vs `GSUtils.cpp:434–557`: the
`INVALID && !soundpath` early out, the subtitle gate (`!(DS_HEAD) || area.IsVisible(Pos)`), the
`ONSCREEN_TEXT || (ST_ACTOR && !subtitles)` console strip, the string-block `Sound` fallback, the
console limb (`DisplayString` vs `DisplayStringName` with `MSGPARTY`/`MSG`), the head/area limb
(`setText(text, true, APPEND)` + `fixPos`), the channel choice (`CHAR0 + InParty - 1`, `MONSTER` at
`EA_EVILCUTOFF`, else `DIALOG`) and the spatial gate (`!InParty && !InCutScene && !InDialog`), plus
`counter = trunc(ticksPerSec * length / 1000)`, `SetAnimatedTalking(length)`, `SetWait(counter)`.

**5.5 Variables, comparisons, perception** — `ScriptVariables` (`:2151–2244`) vs `GSUtils.cpp:1753–1888`:
the `{:.6}` scope split with the `:` skip, `VarContext = ResRef` = the port's `RESREF_SIZE` slice
(`GSUtils.h:21` — the port is right and a 6-wide slice would be wrong), `MYAREA`/`LOCALS`/`KAPUTZ`/
`GLOBAL`/`FindMap(scope)` arm order, `CheckPointVariable` packing, `VariableExists`' five-step order;
`diffCore` (`:438–471`) vs `:1890–1917` all twelve arms with `LESS_OR_EQUALS` as the default;
`BAD_STATS_3ED` (`:2284–2306`) vs `:2711–2723` — **20/20 pairs identical**; `setupWishCore`
(`:1614–1662`) vs `:2070–2127` including `picks == 1 → 5`, the `wishpower{:02d}` 99-sweep, the
`column > cols → (column-1)/6` fold and `== 4 → RAND(0,3)`, and the collision retry; `interruptSpellcasting`
(`:1703–1748`) vs `:2191–2233` including the `ieDword`-unsigned `(state & ~(...)) != state` comparison;
`getNearestEnemyOf` (`:386–414`) keeps upstream's **unswapped** `CanSee(ac, origin)` in _both_ whoseeswho
arms, documented as a quirk.

**5.6 The 18 oracle-only GUIScript modules — every one has a home, and the risky folds were value-checked**
(the coordinator's lead):

| Oracle module                        | Engine home                                                                                                                                      | Verdict                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ie_feats.py` (75 rows)              | `includes/ie_feats.js:98` `FEAT`                                                                                                                 | **values identical**: 75/75 names, 0 value diffs (the port keeps the `FEAT_` prefix)                                                                                                                                                                                                                                                                                               |
| `ie_stats.py` (290 `IE_*`)           | `includes/ie_stats.js` (491 defines)                                                                                                             | **287/290 names, 0 value diffs**. The 3 "missing" are explained: `IE_PROFICIENCYSCIMITARWAKISASHININJATO` / `IE_PROFICIENCYFLAILMORNINGSTAR` are Python's long aliases of `ie_stats.h:345/350` `IE_PROFICIENCYSCIMITAR`/`FLAIL` (the port follows the `.h`), and `IE_ATTACKNUMBERDOUBLE` (py:298) exists in no `.h` and is used by no GUI script                                   |
| `ie_restype.py` (46)                 | `GUIScripts/ieRestype.js`                                                                                                                        | **46/46, 0 value diffs** (capital-R rename, documented in the file header)                                                                                                                                                                                                                                                                                                         |
| `ie_action.py` (46)                  | `core/Scriptable/PCStatStruct.js:27` `ACT`                                                                                                       | **all 46 values match**, incl. the deliberate `QSLOT4 = 10` / `QSLOT5 = 31` holes and `IWDQ* = 50/60/70/80`                                                                                                                                                                                                                                                                        |
| `ie_slots.py`                        | `core/Inventory.js:27` `SLOT`                                                                                                                    | **16/16 slot bits + `ANY 32767` / `ALL 65535` match**; `TYPE_OFFHAND 6` is inlined with a cite at `InventoryCommon.js:479`                                                                                                                                                                                                                                                         |
| `ie_spells.py`                       | `core/Spellbook.js:28–46` + `core/GameData.js:92` `SpecialSpell`                                                                                 | **`LS_*` 5/5, `LSR_*` 7/7, `SP_*` 8/8 match**                                                                                                                                                                                                                                                                                                                                      |
| `ie_sounds.py`                       | `core/Audio/AudioSettings.js:64–90` (`CHAN_*` name→enum) + `DEF_*` inlined (`AREImporter.js:370–374`, `:728–729`)                                | `CHAN_*` strings match verbatim; `DEF_HOPEN 2`/`DEF_HCLOSE 3`/`DEF_OPEN 0`/`DEF_CLOSE 1` match; `GEM_SND_VOL_MUSIC 1`/`AMBIENTS 2` are used positionally and correct (`GUIOPT.js:428–429` → `updateVolume`, `boot.js:6292–6294` tests bit 1/2). **`SND_SPEECH` has no shared constant** — `TextScreen.js:47` declares its own `= 4`, which is how W19-S6-02 could drop it silently |
| `ie_modal.py`                        | `core/Scriptable/Actor.js:875` `Modal`                                                                                                           | **0–5 match** (`None/BattleSong/DetectTraps/Stealth/TurnUndead/ShamanDance`, = `Actor.h:50–59`)                                                                                                                                                                                                                                                                                    |
| `GUIDefines.py`                      | `core/GUI/{Button,Window,TextEdit,TextArea,Label,ScrollBar}.js`, `includes/ie_action.js`, `includes/ie_stats.js` `GA`, `core/GUI/GameControl.js` | spot-verified families: `ButtonFlags` (`Button.js:35–50`, PICTURE 2/DISABLED 3/LOCKED 4 and the ALIGN/NO_TOOLTIP bits), `GA` (`ie_stats.js:1067–1087`, SELECT 16 → ONLY_BUMPABLE 32768), `UAW` 18 values (`ie_action.js`), `SLOT`, `Modal`. The constant _names_ are renamed per family, so a name-based diff finds nothing (see §6.4)                                             |
| `Main.py`                            | `boot.js:1972`/`GUIClasses.js` (`Init`) + **`GUIScripts/FixRaceTable.js`**                                                                       | **fold + now a real port** (W18-S6-08, see §5.7)                                                                                                                                                                                                                                                                                                                                   |
| `MetaClasses.py`                     | none needed (the port's controls _are_ the implementation)                                                                                       | **folded** — the metaclass only wires Python objects to `GemRB.*`                                                                                                                                                                                                                                                                                                                  |
| `Actor.py` (208)                     | `core/Scriptable/Actor.js` + `GUICommon.js`'s `getActorClassTitle`/`getKitIndex`/`getActorClassNames`                                            | **folded** — its only consumer is `LevelUp.py:82`, ported at `LevelUp.js:36` (which imports `getActorClassTitle`/`getKitIndex` rather than a wrapper class). The 13 method bodies were not all re-derived (§6.6)                                                                                                                                                                   |
| `maze_defs.py`                       | `pst/Maze.js:24–47` (+ `core/Game.js:116–117`)                                                                                                   | **folded**, two homes as upstream itself keeps them                                                                                                                                                                                                                                                                                                                                |
| `bg1/CharGenGui.py`, `bg1/GUIMP.py`  | —                                                                                                                                                | **documented gap** (decision `decisions-2026-11-25-to-27.md:3215–3216`: the port runs BG2 branches and logs refusals for BG1 continuations)                                                                                                                                                                                                                                        |
| `demo/SetupGame.py`, `demo/Tests.py` | —                                                                                                                                                | **dev-only** (the oracle's own test harness and demo setup; no engine path loads them)                                                                                                                                                                                                                                                                                             |
| `iwd/PartyFormation.py`              | —                                                                                                                                                | **documented gap** — reached only by `GUILOAD.py:146` under `IsIWD1()` (`GUILOAD.js` refuses IWD1 by the same policy)                                                                                                                                                                                                                                                              |

**5.7 Wave-18 S6 rows re-checked — 8 of 9, all fixed and holding:**

| Row                                       | Verdict             | Evidence                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W18-S6-01 (`ALLMAGE` memorized/`Type=-1`) | **confirmed fixed** | `ActionsWindow.js:1319–1338`: `bookType === -1` → `getKnownSpells(pc, IE_SPELL_TYPE_WIZARD, svc)` with `encoded: SpellIndex + i` and `vars.set("Type", 3)`, exactly `Spellbook.py:221–223,236–239,306–309`; the `SP_SURGE && ALLMAGE` disable arm is back at `:1398–1404` |
| W18-S6-02 (IWD2 book masks)               | **confirmed fixed** | `:1568–1612`: `(1 << IE_IWD2_SPELL_INNATE) - 1` = 255, `(1<<8)\|(1<<10)` = 1280, `255 + 1280` = 1535, and 255 for `UAW_2DASPELLS` — the three values `ActionsWindow.py:470–471,477–478,509–511,530–532` use                                                               |
| W18-S6-03 (four refused rows)             | **partially fixed** | rows implemented (see W19-S6-01) but none reachable: no setters, no song arm, `ModalFeatStat` never written                                                                                                                                                               |
| W18-S6-04 (stealth channel)               | **confirmed fixed** | `:274–283` passes `channel`; `CHAN_HITS = "HITS"` at `:84–87`; `StealthPressed: () => modal(Modal.Stealth, "act_07", CHAN_HITS)` (`:337`)                                                                                                                                 |
| W18-S6-05 (retry-pass message)            | **confirmed fixed** | `ScriptTables.js:171–178` prints the **link table's** name for the shared handler (`CheckSynonym`, `GameScript.cpp:1373–1381`) and `:179–183` prints the **unmasked** `value` in "Couldn't assign function to …"                                                          |
| W18-S6-06 (`LEVELS[-1]` wrap)             | **confirmed fixed** | `iwd2/GUIREC.js:742–743` expresses Python's negative index explicitly (`((lucls-1) % len + len) % len`), with the reason in the comment                                                                                                                                   |
| W18-S6-07 (TextEdit Done = Enter)         | **confirmed fixed** | `GUISTORE.js:290–296` binds `CustomAction` to a logged no-op and cites `TextEdit.cpp:52–56`; the Done button (`:297`) is the only confirm                                                                                                                                 |
| W18-S6-08 (`FixRaceTable` absent)         | **confirmed fixed** | `GUIScripts/FixRaceTable.js` (122 lines) ported limb-for-limb from `Main.py:61–94`, wired at `boot.js:2630–2635` under `isBg2Game`, and the vendored `UNHARDCODED_BG2["racetext.2da"]` is **byte-identical** to `unhardcoded/bg2/racetext.2da` (16/16 lines diffed)       |
| W18-S6-09 (class write nested in BAB)     | **confirmed fixed** | `iwd2/GUIREC.js:686–703`: the BAB block is the `else`, `svc.SetPlayerStat(pc, levelStat, newLevel)` runs after it, and the comment names the upstream `AttributeError`                                                                                                    |

**5.8 Instruments at `56df0800` (all read-only, all clean):** `port-methods --audit` **1 259/1 259
methods** (0 missing across 20 class-based partial files); `check-oracle-cites` **21 605 cites / 7 921
named / 0 off their definition / 0 stale**; `check-bare-cites --check` 6 815 spans in 506 files → **28
suspects** (ceiling 29), 7 of them mine (W19-S6-06); `engine-purity` 0 errors / 0 host-vocabulary warnings
in 506 files; `port-depth --check` 0 drifted / 0 unmeasured / 0 unresolved rows; `check-catch-logs` 148
catch bodies 0 silent; `check-refusal-logs` 37 `GEM_ERROR` sites 0 unlogged; `check-loop-bounds` 20
unbounded-looking loops 0 without a `bound:` line; `check-found-issues` 170 live rows (7 open, **none in
this slice**) + 424 archived.

**5.9 Confirmed still open, not re-filed:** **W15-29** — `Actions.js`/`Triggers.js`/`Objects.js` (13 lines
each) still name `ScriptLinks.js` as the redirect target while the action table lives in `ActionLinks.js`
and the trigger table in `StatTriggerLinks.js`.

---

## §6 Blind spots (the next wave's work list, in the order I would spend it)

1. **`GSUtils.js` — ~1 000 of 2 469 lines still unread**: `:540–880` (`createItemCore`,
   `handleBitMod`, `storeCountItems`, `getEntryPoint`, `numItemsCore`, `getTalkPositionFromScriptable`,
   `getPositionFromScriptable`, `objectCopy`, `paramCopy`, `getVVCEffect`, `createVisualEffectCore*`,
   `storeGetItemCore`, `getItemContainer`), `:1004–1180` (`clickCore`, `playSequenceCore`,
   `transformItemCore`, `moveItemCore`), `:1187–1450` (`inspectEdges`, `findOffScreenPoint`,
   `changeAnimationCore`, `nearEdge`, `escapeAreaCore`, `moveToObjectCore`), `:2015–2115` (`addXPCore`,
   `runAwayFromCore`), `:2253–2280` (polygon cache), `:2330–2469` (`beginDialog`'s four limbs, the
   `getReaction`/`getHPPercent` tails). `beginDialog` in particular is dialog-class (P1-shaped if wrong).
2. **`ActionLinks.js` ~7 000 unread lines** (all of `:1800–8000` except the ~40 handlers sampled) and
   **`StatTriggerLinks.js` 3 024** (names/flags only). A handler that reads the right parameter and then
   applies the wrong opcode/IDS/guard is still invisible to every instrument.
3. **~130 GUIScript bodies, no body read at all**: `GUISTORE.js` (2 304; ~600 read),
   `InventoryCommon.js` (1 667), `GUIMG.js` (1 049), `pst/GUIREC.js` (1 708), `iwd2/GUIREC.js` (1 919;
   ~300 read), `DualClass.js` (853), `PortraitWindow.js` (703), `GUIOPTExtra.js` (712), `iwd2/Feats.js`
   (685), `iwd2/GUISPL.js` (662), `pst/NewLife.js` (661), `pst/FloatMenuWindow.js` (736),
   `iwd2/Skills.js` (465), `iwd2/CharOverview.js` (440), `GUIRECCommon.js` past `:320`, `LevelUp.js` (478).
4. **The `GUIDefines.py` fold cannot be checked by name.** The port renames every constant into a family
   object (`ButtonFlags.PICTURE`, `GA.SELECT`, `UAW.SPELLS`, `SLOT.HELM`, …), so a name-based diff finds
   nothing and a _value_ diff needs a hand-built 400-row mapping table. I verified `ButtonFlags`, `GA`,
   `UAW`, `SLOT`, `Modal` and the colours by hand; `WF_*`, `WINDOW_*`, `A_ANI_*`, `GS_*`, `SF_*`,
   `TARGET_MODE_*`, `MODAL_SHADOW_*`, `CHR_*`, `SELECT_*`, `SHOP_*`, `SV_*`, `GE_*`, `GTV_*`, `ITM_F_*`,
   `GEM_MOD_*`, `IE_ITEM_*`, `IE_INV_ITEM_*`, `TA_COLOR_*`, `IE_FONT_*`, `LOG_*` are **unverified**.
   (`grb-tmp/audit19/s6-guiconsts.mjs` is the probe; it needs the rename map to be useful.)
5. **ActionsWindow's remaining 44 oracle `def`s** — I censused all 87 and traced the 28 with no textual
   counterpart to "IWD2/PST-only or `StartBarConfiguration` (which is `IsIWD2()`-gated at
   `ActionsWindow.py:911–913`), except the ones in W19-S6-01". The _bodies_ of the ported ones
   (`ActionQItemPressed`'s charge text, `QSPELL1/2/3` arms, `TypeSpell*`, `ActionClear/Restore`) were not
   re-read.
6. **`Actor.py`'s 13 method bodies** — `ClassTitle`'s three-branch kit/clastext resolution,
   `IsDualSwap`, `LevelDiffs`, `NextLevelExp`, `NextLevels`, `NumClasses`, `RaceName`. The port folds
   them into `GUICommon.js`/`LevelUp.js`; the fold was not re-derived line by line.
7. **`core/ScriptEngine.js` bodies** — still only census-verified since wave 16
   (`RegisterScriptingRef`/`GetScriptingGroup`/`ScriptingClass()` absences are recorded deviations).
8. **`iwd2/GUIREC.js:1000–1600`** — the record sheet's per-class rows (`displayGeneral`), the largest
   unread block in that file; the level-up core is read, the sheet is not.
9. **Data-dependent questions.** (a) Whether any install actually puts `ACT_IWDQSPEC`/`ACT_IWDQSHAPE`
   buttons on a non-IWD2 bar decides whether `ActionQSpecRightPressed`'s non-IWD2 `UAW_INNATES` arm is
   reachable (I did not claim it). (b) `getECL`/`getFavoredClass` read `races.2da`/`clastext.2da` columns
   I cannot open. (c) The `mxspl*` `*`-cell question carried from waves 17–18 is still unsettled.
10. **Live behaviour of W19-S6-01** — argued from the mask arithmetic, the handler-name resolution and
    the missing dictionary writer, not from a booted IWD2 sheet. A four-line harness (an `svc` stub with
    one song in book 9, `SettingButtons = 1`) would turn "pressing a song casts `SpellCast(pc, 512, i)`"
    into a pinned fact.
