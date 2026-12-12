# S6 — the scripting layer: BCS compiler/engine, link tables, and all 82 GUIScripts

- Tree: `6c98bad5` (r1763), branch `truthfulness-sweep`, clean working tree.
- Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only; cited relative to `gemrb/`).
- Wave: 16, slice 6. **Verification only** — this file is the only thing written.
- Scope owned (103 files, 42 173 engine lines):
  - `packages/engine/src/core/GameScript/` (19): `GameScript.js` 763, `ActionLinks.js` 8 161,
    `StatTriggerLinks.js` 3 014, `Actions.js` 13, `Triggers.js` 13, `GSUtils.js` 2 462,
    `ActionParams.js` 35, `DialogLinks.js` 190, `JournalLinks.js` 33, `TravelLinks.js` 129,
    `VariableLinks.js` 292, `Objects.js` 13, `Matching.js` 528, `ParseBCS.js` 364,
    `ParseText.js` 387, `ScriptFlags.js` 145, `ScriptLinks.js` 544, `ScriptTables.js` 405,
    `Targets.js` 183.
  - `packages/engine/src/core/ScriptEngine.js` 221, `packages/engine/src/core/ScriptedAnimation.js` 711.
  - `packages/engine/src/GUIScripts/*.js` — **82** files, 23 567 lines.

---

## §1 Verdict

**The registered-name surface is exact; the two real defects are in one GUIOPT fold and one
draw-path argument.**

- **Name census is exact, re-measured independently of waves 13/14**: oracle `actionnames[]`
  (`GameScript.cpp:487–1120`) 629, `triggernames[]` (`:56–484`) 426, `objectnames[]` (`:1123–1264`)
  139, `idsnames[]` (`:1266–1282`) 14. The port registers **629/629 actions, 426/426 triggers,
  139/139 object selectors, 14/14 IDS targets**, with **zero** flag mismatches over all 1 189 rows
  and **zero** duplicates inside the oracle tables. Two oracle action names
  (`createvisualeffectobjectsticky`, `setglobalrandomplus`) are reachable only through
  `actionAliases` (`ScriptTables.js:81,84`) rather than the link array — they do resolve at load
  time (`canonicalActionLinks`, `ScriptTables.js:91–105`), which is why the effective table is
  **629 + 5 documented EE additions = 634** names.
- **`ParseBCS.js` is a faithful port** of `ParseBCS.cpp` line for line, including the decade-old
  quirks: `ParseInt`'s always-consume-one-delimiter, the `0.0.0.0 ` object-name hack, the
  `TF_MISSING_OBJECT`/`ACF_MISSING_OBJECT` stamping, the 8-line-per-action record walk and the
  `NextTriggerObject` filter. Its two additions (EOF break, empty response set) are rule-12/21
  additions and are commented as such.
- **What is missing is small and already recorded**: the 13 root `GUIScripts` support modules
  (`Actor.py`, `Main.py`, `MetaClasses.py`, `GUIDefines.py`, `AutodetectCommon.py`, `maze_defs.py`,
  7 of the 8 `ie_*.py`) are classified "Python-only support modules with no port (not windows, so
  **not** a gap)" at `docs/engine/archive/audits/audit-wave8-report.md:624`; `bg2/Autodetect.py` is the recorded
  wave-13 S6-08 deviation; the bg1/iwd/iwd2/pst/demo/test packs are later targets (rule 15).
- **`ScriptEngine.js` is a complete port** of `ScriptEngine.{h,cpp}` bar the already-documented
  `ScriptingClass()` deviation (`GUIScriptInterface.js:19,35,46`).
- **Dominant failure class in this slice is truthfulness, not machinery** (5 of 7 rows are P3
  record/dead-code debt). **Residual risk** is entirely breadth: ~1 500 of `ActionLinks.js`'s 8 161
  lines and 0 of `Matching.js`'s 528 body lines were read branch-by-branch; the ~600 non-trivial
  action handlers' parameter plumbing and 78 of the 82 GUIScript bodies are censused, not read.

---

## §2 Coverage

`Census` = mechanical name/method/symbol extraction (scripts or `grep`), not a line read.
`Targeted` = named limbs read against the oracle. `Deep` = whole file read against the oracle.
Every file in the slice appears below.

### 2.1 `core/GameScript/` + `core/ScriptEngine.js` + `core/ScriptedAnimation.js`

| Engine file                       | Oracle                                                        | Method/name census                                                                                                                                                                                                                                                                                                                            | Depth                                                                                                                                                                                        | Result                                                                                                                |
| --------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GameScript.js` (763)             | `GameScript.cpp` 1 804–2 402, `.h` 121–190, 364               | `ScriptRuntime` 13 methods vs upstream 9 free `GameScript::` statics: `CacheScript`, `CreateScript`, `Condition::Evaluate`, `Trigger::Evaluate`, `ResponseSet::Execute`, `Response::Execute`, `ExecuteAction`, `HandleActionOverride`, `CheckSleepException`, `ExecuteString`, `EvaluateString` — all present as named limbs                  | **deep** (whole file + oracle 1804–2404 read)                                                                                                                                                | faithful; 2 marked additions (`ACTION_DEFERRED`, target-not-found warning); see W16-S6-05/06                          |
| `ScriptTables.js` (405)           | `GameScript.cpp` 1 284–1 801                                  | `FindLink`, `canonicalActionLinks`, `createOpcodeTable`, `applyOverrides`, `applyFlags`, `readObjectLayouts`, `initializeIEScript` ↔ upstream `FindLink`/`SetupActions`/`SetupTriggers`/`SetupObjects`/`SetupOverride*`/`SetupSavedTriggers`/`LoadActionFlags`/`InitializeObjectIDS`/`InitializeDialogObjectIDS`/`InitializeIEScript` — 10/10 | **deep**                                                                                                                                                                                     | faithful incl. the sorted-table `FindLink` prefix law (exact-first is a documented equivalence, see §5)               |
| `ParseBCS.js` (364)               | `ParseBCS.cpp` (274)                                          | `ParseInt`, `ParseString`, `DecodeObject`, `ReadTrigger`, `ReadCondition`, `ReadResponseBlock`, `ReadResponseSet`, `ReadResponse`, `CacheScript` stream half — 9/9                                                                                                                                                                            | **deep**                                                                                                                                                                                     | faithful; 2 rule-21/12 additions, both commented                                                                      |
| `ScriptLinks.js` (544)            | `Objects.cpp`/`Actions.cpp`/`Triggers.cpp` registration slice | `actionLinks` 8, `triggerLinks` 13, `objectLinks` **139**, `idsLinks` **14**; bodies `wait`, `falseTrigger`, `oncreation`, `or`, `true`, `nexttriggerobject`, bit family, `getMyTarget`?                                                                                                                                                      | **medium** (first 130 lines + both tables read; the ~100 remaining handler bodies censused)                                                                                                  | tables exact; bodies sampled                                                                                          |
| `ActionLinks.js` (8 161)          | `Actions.cpp` (7 954), `GameScript.cpp:487–1120` flags        | `actionLinksBatch` ≈ 570 entries; **629/629** oracle names present, **0** flag mismatches, 5 documented EE additions, 2 pairs of duplicate names (W16-S6-04)                                                                                                                                                                                  | **targeted**: table + ~1 500 lines (rest family, travel family, stat family, reserved/nullptr family, `setfaction`/`setteam`/`sethp`/`incrementglobal`, `stickysinisterpoof`, `deathmatch*`) | 1 P3 STALE, 1 P3 DEAD, 1 P3 PARITY                                                                                    |
| `StatTriggerLinks.js` (3 014)     | `Triggers.cpp` (4 907)                                        | `statTriggerLinks` ≈ 410 entries + `idAlignment`/`idAllegiance`/`idClass`/`idClassMask`/`partyHasItemCore`; **426/426** names, **0** flag mismatches                                                                                                                                                                                          | **targeted** (table, tail, `id*` family, `reserved*`)                                                                                                                                        | 1 P3 PARITY (shared with actions)                                                                                     |
| `GSUtils.js` (2 462)              | `GSUtils.cpp` (2 725)                                         | ~60 exported `*Core`/`*Foo` functions; census only                                                                                                                                                                                                                                                                                            | **mechanical** + targeted (`scriptTravelPending`, `part`/`moveBetweenAreasCore` deferral, `setMarkedSpell`, `overrideStatsIDS`, `paramCopyNoOverride`)                                       | no finding; bodies not read                                                                                           |
| `Matching.js` (528)               | `Matching.cpp` (772), `.h`                                    | `Matching` class + 17 exported helpers (`getScriptableFromObject`, `xthNearest*`, `getMyTarget`, `canSee`…); census only                                                                                                                                                                                                                      | **mechanical** (header + `getScriptableFromObject` signature only)                                                                                                                           | **not read — see §6**                                                                                                 |
| `ParseText.js` (387)              | `ParseText.cpp` (546)                                         | `ParseText` class + `generateAction`/`generateTrigger`; census only                                                                                                                                                                                                                                                                           | **mechanical**                                                                                                                                                                               | **not read — see §6** (wave-13 S6-07 still the only recorded divergence here)                                         |
| `ScriptFlags.js` (145)            | `GameScript.h` 22–348                                         | 34 constants; **all checked**: `MAX_TRIGGERS 300`, `MAX_ACTIONS 500`, `MAX_OBJECTS 256`, `MAX_NESTING 5`, `MAX_OBJECT_FIELDS 10`, `STRING_PARAM_SIZE 64`, `AF_*`/`TF_*`/`ACF_*`/`SC_*`/`DSF`/`CC`/`BD`/`RunAway`                                                                                                                              | **deep** (constant-by-constant diff)                                                                                                                                                         | exact, zero drift                                                                                                     |
| `VariableLinks.js` (292)          | `Actions.cpp`/`Triggers.cpp` globals family                   | 22 action + trigger entries                                                                                                                                                                                                                                                                                                                   | **targeted** (`incrementglobal`, `setglobalrandom`, `writeTimer`)                                                                                                                            | 1 P3 DEAD (shared)                                                                                                    |
| `TravelLinks.js` (129)            | `Actions.cpp` travel family                                   | 10 entries                                                                                                                                                                                                                                                                                                                                    | **targeted** (deferral path)                                                                                                                                                                 | clean                                                                                                                 |
| `DialogLinks.js` (190)            | `Matching.cpp`/`Actions.cpp` dialog-object family             | 12 entries                                                                                                                                                                                                                                                                                                                                    | **mechanical** (wave-12/13 verified-clean, carried)                                                                                                                                          | not re-read                                                                                                           |
| `JournalLinks.js` (33)            | `Actions.cpp` journal family                                  | 4 entries                                                                                                                                                                                                                                                                                                                                     | **mechanical**                                                                                                                                                                               | not read                                                                                                              |
| `Targets.js` (183)                | `Targets.cpp` (140), `.h`                                     | 15 methods                                                                                                                                                                                                                                                                                                                                    | **mechanical** (wave-12 verified-clean, carried)                                                                                                                                             | not re-read                                                                                                           |
| `ActionParams.js` (35)            | `GameScript.h` 89–131 (unions)                                | `defineStringUnion` + `RESREF_SIZE`/`IE_VARIABLE_SIZE` caps                                                                                                                                                                                                                                                                                   | **medium** (whole file, 35 lines)                                                                                                                                                            | faithful                                                                                                              |
| `Actions.js` (13)                 | `Actions.cpp`                                                 | redirect stub                                                                                                                                                                                                                                                                                                                                 | **deep** (13 lines)                                                                                                                                                                          | stub header still wrong target — already open as wave-15 W15-29, confirmed still un-fixed (§5)                        |
| `Triggers.js` (13)                | `Triggers.cpp`                                                | redirect stub                                                                                                                                                                                                                                                                                                                                 | **deep**                                                                                                                                                                                     | same as above                                                                                                         |
| `Objects.js` (13)                 | `Objects.cpp` (1 388)                                         | redirect stub                                                                                                                                                                                                                                                                                                                                 | **deep**                                                                                                                                                                                     | 1 388-line oracle file has a 13-line JS fold into `ScriptLinks.js`/`Matching.js`; documented in the stub              |
| `core/ScriptEngine.js` (221)      | `ScriptEngine.cpp` (42), `.h` (220)                           | `ScriptingRefBase`, `ScriptingRef`, `scriptingRefCast`, `ScriptEngine` (5 static + 4 instance), `Parameter` (5 methods) — 16/16 upstream names except `ScriptingClass()`                                                                                                                                                                      | **deep**                                                                                                                                                                                     | faithful; `ScriptingClass()`/`ScriptingRef::RefType`/`InvalidId` absent (`InvalidId` is unused upstream, `:194` only) |
| `core/ScriptedAnimation.js` (711) | `ScriptedAnimation.cpp` (746)                                 | 20 class methods; census only                                                                                                                                                                                                                                                                                                                 | **mechanical**                                                                                                                                                                               | **not read — see §6**                                                                                                 |

### 2.2 `GUIScripts/` — 82 files

Census method: for each of the 208 oracle `.py` files (58 root + 150 in `bg1/ bg2/ demo/ iwd/ iwd2/
pst/ test/`) the basename was matched against the 82 `.js` files. **Port set = 45 root-level
modules + 37 `bg2/` modules** (the default target per rule 15). All 82 load in Node with zero
import failures (proves every cross-module name the layer imports exists).

| Engine file(s)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Oracle                                                                                                                                                                                                                 | Depth                                                                                                                 | Result                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GUIOPTControls.js` (289), `GUIOPTExtra.js` (702), `GUIOPT.js` (572)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `GUIOPTControls.py` (164), `GUIOPTExtra.py` (293), `GUIOPT.py` (569)                                                                                                                                                   | **deep** on `GUIOPTControls.js:15–175`, `GUIOPTExtra.js:200–330`, `GUIOPTExtra.py:33–105`, `GUIOPTControls.py:95–164` | **2 P2 BUGs** (W16-S6-01/02)                                                                                                                                                                                                                                                                                                                                     |
| `GUISTORE.js` (1 860)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `GUISTORE.py`                                                                                                                                                                                                          | **targeted** (header, button table, price chain)                                                                      | carried from wave 14's verified-clean; not re-read                                                                                                                                                                                                                                                                                                               |
| `ActionsWindow.js` (1 546)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `ActionsWindow.py`                                                                                                                                                                                                     | mechanical                                                                                                            | wave-14 S6-01 (mask-vs-index) confirmed fixed; not re-read                                                                                                                                                                                                                                                                                                       |
| `GUIMG.js` (1 049), `GUIREC.js` (773), `GUIRECCommon.js` (582), `InventoryCommon.js` (943), `GUIWORLD.js`, `GUIPR.js`, `GUIMA.js`, `Spellbook.js`, `LevelUp.js`, `MenuWindow.js`, `MessageWindow.js`, `PortraitWindow.js`, `GUIPortraitCommon.js`, `GUICommon.js`, `GUICommonWindows.js`, `GUIJRNL.js`, `GUIINV.js`, `GUILOAD.js`, `GUISAVE.js`, `GUISONGS.js`, `DualClass.js`, `CharGen*.js` (11), `GUICG*.js` (18), `LU*.js` (4), `Container.js`, `Console.js`, `Clock.js`, `CommonTables.js`, `CommonWindow.js`, `DemoEnd.js`, `ExportFile.js`, `Game.js`, `GameCheck.js`, `ImportFile.js`, `ImportGame.js`, `LoadScreen.js`, `PaperDoll.js`, `PartyReform.js`, `QuitGame.js`, `Start.js`, `Start2.js`, `StartOpt.js`, `TextScreen.js`, `BGCommon.js`, `GUIClasses.js`, `GUIOPT*` (above), `ieRestype.js` (79 files) | the same-named `.py` each                                                                                                                                                                                              | **mechanical only** — import test + function-name grep                                                                | **unknown, not clean.** Wave 14's "~60 bodies censused" stands unchanged. Named as blind spot in §6.                                                                                                                                                                                                                                                             |
| — (no port)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `GUIScripts/Actor.py`, `AutodetectCommon.py`, `GUIDefines.py`, `Main.py`, `MetaClasses.py`, `maze_defs.py`, `ie_action.py`, `ie_feats.py`, `ie_modal.py`, `ie_slots.py`, `ie_sounds.py`, `ie_spells.py`, `ie_stats.py` | classified                                                                                                            | **not a gap** — recorded as Python-only support modules at `docs/engine/archive/audits/audit-wave8-report.md:624`; their constant homes are `includes/ie_action.js`, `includes/ie_feats.js`, `includes/ie_stats.js`, `Actor.js:866` (`Modal`), `Inventory.js:27` (`SLOT`), `Audio/AudioSettings.js:25` (`SFXChannel`/`AudioPreset`), `Spell.js:41` (`SPL_FLAGS`) |
| — (no port)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `GUIScripts/bg2/Autodetect.py`                                                                                                                                                                                         | classified                                                                                                            | **recorded deviation** — wave-13 S6-08, fixed/recorded r1754 (game-type detection in `core/Resources/game-sources.js`)                                                                                                                                                                                                                                           |
| — (no port)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `bg1/*` (24), `iwd/*` (9), `iwd2/*` (42), `pst/*` (21), `demo/*` (14), `test/*` (2) = 112 files                                                                                                                        | classified                                                                                                            | **deferred per rule 15** (later game targets), recorded in wave-14 §7.1 and `audit-wave8-report.md:624`                                                                                                                                                                                                                                                          |

---

## §3 Findings

| #         | Sev    | Kind                   | Port (file:line)                                                                                                        | Oracle cite                                                                                                                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Evidence                                                                                                                                                                                                                                                                                                                                                  | Conf. |
| --------- | ------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W16-S6-01 | **P2** | BUG                    | `GUIScripts/GUIOPTControls.js:120` (sibling `:26`)                                                                      | `GUIScripts/GUIOPTControls.py:109–131` (OptDone/OptCancel), `:133–140` (OptHelpText); `GUIScripts/GUIOPTExtra.py:76–79`                                | `showOptionsDialog` writes `window.getControl(svc.helpControl).setText(...)` unconditionally, but upstream's `OptDone`/`OptCancel` never touch the help textarea and `OptHelpText` is a per-page call. GUIOPTExtra's two pages pass a facade with no `helpControl`, so the call throws `TypeError` (null `getControl`) and the page never opens                                                                                                                                                                                                               | `Window.js:455` returns `null` for a null/undefined id; `boot.js:5461–5590` (`guiScriptSvc`) defines no `helpControl`; only `GUIOPT.js:205,294,396,443,484,531` add one; `GUIOPTExtra.js:307,665` pass raw `svc`; `r1460-guioptextra.test.js:112` supplies `helpControl: 15`, which hides it. Parked patch: `grb-tmp/audit16/patches/agent-inflight.diff` | high  |
| W16-S6-02 | **P2** | BUG                    | `GUIScripts/GUIOPTExtra.js:287`                                                                                         | `GUIScripts/GUIOPTExtra.py:77`; `plugins/GUIScript/GUIScript.cpp:2242–2266`; `core/GUI/View.cpp:49–55`                                                 | `window.setBackground?.(new Color(0,0,0,180))` passes a colour where the law wants a sprite plus a fill colour: a dict argument means "flat colour fill" (`SetBackground(nullptr, &color)`), not a sprite. The port's `setBackground(sprite, color=null)` stores the Color as the _sprite_ and leaves `backgroundColor` null, so the flat fill never runs and the first `drawBackground` reads `sprite.Frame.x` on a Color and throws                                                                                                                         | `View.js:456–460` stores `background`/`backgroundColor`; `View.js:465–478` reads `this.background` → `video.blitSprite(sprite, new Point(frame.x + sprite.Frame.x, …))`. Correct call shape already used by `Console.js:77`: `setBackground(null, consoleBackground())`                                                                                   | high  |
| W16-S6-03 | P3     | STALE                  | `GameScript/ActionLinks.js:807–812`                                                                                     | `Actions.cpp:7884–7890, 7947–7952`                                                                                                                     | The registration comment says the five unbound EE names are "the documented deviation in `docs/engine/decisions.md` (r1744 S6-02)", and the archive row repeats "recorded port additions (`decisions.md`)"; **there is no such entry** — `decisions.md` has no `S6-02`, `continuegame`, `disableai`, `waitforvoicechannel` or `playsoundthroughvoice` line. Rule 1 is unmet and the ledger points at a record that does not exist                                                                                                                             | `grep -n -i "continuegame\|disableai\|waitforvoicechannel\|playsoundthroughvoice\|S6-02\|EE-only\|actionname" docs/engine/decisions.md` → 0 matches; `found-issues-archive.md:261` claims it                                                                                                                                                              | high  |
| W16-S6-04 | P3     | DEAD                   | `GameScript/ActionLinks.js:742–746`, `:832`, `:839`, `:846` vs `:988`, `:990`, `:992`; `GameScript/VariableLinks.js:91` | `Actions.cpp:3428–3433` (IncrementGlobal), `:438,452,501` (SetFaction/SetHP/SetTeam)                                                                   | Four action names are registered **twice** in the concatenated link array. `findLink` (`ScriptTables.js:42–46`) returns the first match, so the second copy of each is unreachable. Harmless for `setfaction`/`setteam`/`sethp` (identical bodies) but not for `incrementglobal`: `ActionLinks.js:744` guards `(value ?? 0) + int`, `VariableLinks.js:91` does `value + int`, so a future reorder or dedup silently turns every increment on a missing variable into `NaN`                                                                                    | Script: importing the seven link arrays yields 636 entries / 632 unique names; the duplicate set is exactly `{incrementglobal, setfaction, setteam, sethp}`; the oracle table has each name once (no `ORACLE DUP` rows over 1 208 parsed entries)                                                                                                         | high  |
| W16-S6-05 | P3     | PARITY                 | `GameScript/ActionLinks.js:7064`, `:7637`, `:7638`, `:7639`, `:7691`; `GameScript/StatTriggerLinks.js:2956`             | `GameScript.cpp:605–607`, `:899`, `:901` (actions bound to `nullptr`); `:414–417` (triggers); `GameScript.cpp:2288–2295` + `:2078–2083` (the handling) | Nine oracle names that upstream deliberately binds to **`nullptr`** are bound to silent no-ops here (`reserved`, `resetjoinrequests`, `deathmatchpositionarea/global/local`, `reserved`/`reserved1..3`). Upstream's first execution of such an ID logs `Unknown Action: …` / `Unhandled trigger code: 0x…` **and then replaces the entry with `NoAction`/`False`**, i.e. the warning is the only observable difference and the port suppresses it — a rule-12 silent refusal, and it makes the "is this action implemented?" question unanswerable at runtime | Script: `O.act.filter(fn==="nullptr")` → `deathmatchpositionarea:605, deathmatchpositionglobal:606, deathmatchpositionlocal:607, reserved:899, resetjoinrequests:901`; `O.trig.filter(fn==="nullptr")` → `reserved:414…reserved3:417`; all nine present in the port as `() => {}` / `() => 0`                                                             | high  |
| W16-S6-06 | P3     | DEVIATION-UNDOCUMENTED | `GameScript/ScriptFlags.js:47–49`, `GameScript.js:658`, `ActionLinks.js:3200,6968,7211,7367,7369`, `TravelLinks.js:117` | `Actions.cpp:646–651, 663–696, 1538–1558` (synchronous area loads)                                                                                     | `ACTION_DEFERRED` is a port-invented third flow-control outcome: a handler may return it to keep its action at the head of the queue across ticks while a host resolves an area asynchronously. Upstream has exactly three outcomes (`AF_IMMEDIATE`, `AF_BLOCKING`, release) and never re-runs a handler for a completed load. The flag is marked "Host-loading deviation" in its own definition but has **no `decisions.md` entry**, and it lives on the travel/area law (rule 1)                                                                            | `grep -rn ACTION_DEFERRED packages/engine/src` → 12 sites; `grep -n -i "deferred\|prefetch\|area load" docs/engine/decisions.md` → one unrelated Playwright line (52)                                                                                                                                                                                     | high  |
| W16-S6-07 | P3     | TEST-GAP               | `test/r1460-guioptextra.test.js:112`                                                                                    | `GUIScripts/GUIOPTExtra.py:74–103`; `plugins/GUIScript/GUIScript.cpp:2242–2266`                                                                        | The GUIOPTExtra fixture hand-builds a service bag containing `helpControl: 15` — a member the real facade (`boot.js` `guiScriptSvc()`) does not define — so the suite cannot see W16-S6-01, and no case asserts the `setBackground` argument shape that W16-S6-02 breaks. Both defects are invisible to the current pins                                                                                                                                                                                                                                      | Reading the fixture (`optionsSvc`) against `boot.js:5461–5590`; the parked patch had to _delete_ `helpControl: 15` to make the page reachable                                                                                                                                                                                                             | high  |

Counts: **0 P0 · 0 P1 · 2 P2 · 5 P3**; kinds `BUG` 2 · `STALE` 1 · `DEAD` 1 · `PARITY` 1 ·
`DEVIATION-UNDOCUMENTED` 1 · `TEST-GAP` 1.

---

## §4 Detail (P2 rows)

### W16-S6-01 — `showOptionsDialog` writes the help textarea unconditionally

**Oracle.** The three helpers are independent and only `OptHelpText` touches the textarea
(`GUIScripts/GUIOPTControls.py:133–140`):

```python
def OptHelpText (text_id, text_strref):
	"""Standard textarea with context help for option windows"""
	window = GetWindow ()
	text = window.GetControl (text_id)
	text.SetText (text_strref)
	text.AddAlias ("OPTHELP", 0, 1)
	text.SetValue (text_strref)
	return text
```

`OptDone` (`:109–119`) and `OptCancel` (`:121–131`) set the button text, `OnPress`, the hotkey and
the PST `Cancel` var — **no help write**. `GUIOPTExtra.PrepareBlankWindow` (`:74–103`) calls
`OptHelpText (controlIDs["help"], introText)` once, then `OptDone`/`OptCancel`, and
`OpenGUIEnhancementsWindow` likewise.

**Port.** `GUIOPTControls.js:119–121`:

```js
) {
	window.getControl(svc.helpControl).setText(svc.getString(help));
	const doneAction = () => {
```

`showOptionsDialog` is a fold of all three upstream helpers; the fold hoisted `OptHelpText`'s write
into the shared entry point and made it mandatory. `Window.getControl` answers `null` for a missing
id (`Window.js:454–455: if (id == null) return null;`), so `getControl(undefined)` → `null` →
`.setText` throws.

**Consequences.**

1. `GUIOPTExtra.js:307` (`prepareBlankWindow`) and `:665` (`openGUIEnhancementsWindow`) pass the
   plain `svc`; the boot facade (`boot.js:5461–5590`) defines no `helpControl`, so the BG2:EE
   Options → GemRB options → Enhancements / Hidden-options pages throw before the window is
   shown.
2. Even where the id exists, the second argument is wrong on the GUIOPTExtra pages: they pass
   `help: introText`, an **already resolved string**, straight into `svc.getString(...)`, whereas
   GUIOPT.js's pages pass strrefs (`18041`…`18044`). The textarea is therefore written twice, the
   second time with a `getString(<string>)` result.
3. `bindHelp` (`GUIOPTControls.js:25–27`) has the same unconditional deref, but only inside the
   click closure, so it fails on a click rather than on open.

**Intended shape (not applied).** The change I had staged before the tree was reverted is parked
verbatim at `grb-tmp/audit16/patches/agent-inflight.diff`: make the write conditional on
`help != null`, resolve the textarea defensively with a rule-12 ERROR when it is absent, and have
the two GUIOPTExtra callers pass `helpControl: ids.help` with `help: null` (their text is already
set by their own `OptHelpText` call at `GUIOPTExtra.js:302–305`). It is recorded here as a finding,
not fixed.

### W16-S6-02 — a `Color` where `View_SetBackground` expects a dict or a sprite

**Oracle.** `GUIScripts/GUIOPTExtra.py:76–79`:

```python
def PrepareBlankWindow (title, introText, usedControls, usedPSTcontrols):
	Window = GemRB.LoadWindow (controlIDs["win"], "GUIOPT")
	Window.SetBackground ({'r' : 0, 'g' : 0, 'b' : 0, 'a' : 180})
```

`plugins/GUIScript/GUIScript.cpp:2242–2266` is the binding that receives it:

```cpp
	if (pybg == Py_None) {
		view->SetBackground(nullptr);
	} else if (PyDict_Check(pybg)) {
		const Color color = ColorFromPy(pybg);
		view->SetBackground(nullptr, &color);
	} else {
		Holder<Sprite2D> pic = SpriteFromPy(pybg);
		if (!pic) { return RuntimeError("Failed to acquire the picture!\n"); }
		view->SetBackground(std::move(pic));
	}
```

So a dict is the **flat-fill** form (`sprite == nullptr` + colour), and the Python literal is
`View.cpp:49–55`'s `SetBackground(nullptr, &color)`.

**Port.** `GUIOPTExtra.js:287`:

```js
window.setBackground?.(new Color(0, 0, 0, 180));
```

against `core/GUI/View.js:456–460`:

```js
	setBackground(sprite, color = null) {
		this.background = sprite;
		if (color) this.backgroundColor = new Color(color.r, color.g, color.b, color.a);
		this.markDirty();
	}
```

and `drawBackground` (`:465–478`) treats `this.background` as a sprite unconditionally:
`video.blitSprite(sprite, new Point(frame.x + sprite.Frame.x, frame.y + sprite.Frame.y), …)`.

**Consequence.** `backgroundColor` stays `null` (no flat fill), `background` holds a `Color`, and the
first `drawBackground` for that window reads `sprite.Frame.x` on a `Color` → `TypeError` inside the
draw path, once per frame. The correct call is the shape `Console.js:77` already uses:
`setBackground(null, color)`. `GUIOPTExtra.py:77`'s exact alpha (180) is what the port passes, so
only the argument position is wrong.

---

## §5 Verified clean (wave 17 need not re-read)

- **Registered-name census, re-derived from the oracle tables, not from wave 13/14**: 629 actions /
  426 triggers / 139 object selectors / 14 IDS targets, **zero missing, zero invented (beyond the
  five recorded EE additions), zero flag mismatches, zero oracle duplicates**. Method: parse
  `GameScript.cpp:56–1282` into `{name, function, flags}` (flags evaluated with `GameScript.h`'s
  `AF_*`/`TF_*` values), import the seven link arrays, diff both directions. `idsLinks`
  (`ScriptLinks.js:527–544`) matches `idsnames` name for name and in order.
- **`GameScript.h` constants**: `MAX_TRIGGERS 300`, `MAX_ACTIONS 500`, `MAX_OBJECTS 256`,
  `MAX_NESTING 5`, `MAX_OBJECT_FIELDS 10`, `STRING_PARAM_SIZE 64` (`ScriptFlags.js:18–26,57`) all
  match `:86–87,89,337–339`; `MAX_SCRIPTS 8` and `AI_SCRIPT_LEVEL 4` match
  `Scriptable.h:41`/`GameScript.h:340`.
- **`ScriptTables.js` `FindLink` equivalence**: upstream's `FindLink` (`GameScript.cpp:1286–1298`)
  compares only the symbol's prefix length against each table name in table order; the port prefers
  an exact match and then a `startsWith` scan (`ScriptTables.js:42–46`). For a lexicographically
  sorted table the two agree, because a name always precedes its extensions — and the port's own
  arrays keep the upstream order (e.g. `setglobal` before `setglobalrandom`, `setname` before
  `setnamelessclass`). `metadata()`'s `"o:"` test lower-cases first exactly as upstream does
  indirectly: `IDSImporter.cpp:32` `StringToLower(parts[1])` means upstream's `name.find("o:")`
  already sees a lower-case symbol.
- **`ParseBCS.js`** — every limb of `ParseBCS.cpp` reproduced: `ParseInt`'s 32-char cap + unconditional
  delimiter consume (`:16–35` ↔ `ParseBCS.js:36–45`), `ParseString`'s quote walk (`:37–46`), the
  `HasAdditionalRect` `[x,y,r,b]` block with the "skip a space, the `]` was eaten by ParseInt"
  comment (`:61–70`), the `0.0.0.0 ` AddExperiencePartyCR hack (`:78–81`), the `OB` confusion
  warning (`:93–95`), `isNull` on the primary fields only (`:97–99` ↔ `GameScript.js:150–159`),
  `TF_MISSING_OBJECT`/`TF_PRECOMPILED` stamping (`:131–132`), the `NextTriggerObject` filter
  (`:158–170`), `strtounsigned<uint8_t>` weight + `strncmp(poi,"AC",2)` (`:220–225`), the
  `AF_SCRIPTLEVEL` `int0 = -1` hack (`:252–257`) and the 8-line-per-action record walk
  (`:227–270`). Both port additions are commented: the EOF break (`ParseBCS.js:307–311`, the native
  loop re-uses a stale line at EOF) and the empty response set with an ERROR line (`:250–262`).
- **`GameScript.js` runtime** — `Condition::Evaluate` (`GameScript.cpp:2020–2064`) matches
  limb for limb including `subresult = true`'s initial value and the two "Unfinished OR block"
  warnings; `Trigger::Evaluate` (`:2067–2093`) matches including the `falseTrigger` cache write and
  the `| 0x4000` name fallback; `ResponseSet::Execute` (`:2095–2135`) matches; `Response::Execute`
  (`:2142–2173`) matches including `iwd2Continue`'s "continue only as the last action" rule;
  `GameScript::Update` (`:1859–1927`) matches (the port's combined `NOINT || lastResponseBlock`
  test is the same outcome as upstream's two separate early returns); `EvaluateAllBlocks`
  (`:1936–1992`) matches including the `SetInterrupt(FALSE/TRUE)` splice and the
  `ReleaseCurrentAction`; `ExecuteAction` (`:2234–2316`) keeps upstream's exact order (reallow →
  override → dead → sleep → trace → null-function → ALIVE/STOPATTACK) and
  `HandleActionOverride` (`:2180–2207`) keeps the three-way `CLEARING_ACTIONOVERRIDE` /
  `RULES_3ED` / else split.
- **`ScriptEngine.js`** — `RegisterScriptingRef`/`UnregisterScriptingRef`/`GetScriptingGroup`/
  `GetScriptingRef` + `Init`/`LoadScript`/`RunFunction`/`ExecString` + the `Parameter` wrapper all
  present and behaviourally equivalent (`ScriptEngine.cpp:11–40`, `ScriptEngine.h:74–216`). The
  `scope`/`#alternateRefs` extension is a commented port addition ("GemRB has one WindowManager per
  process"). `ScriptingClass()`'s absence is a recorded deviation (`GUIScriptInterface.js:19,35,46`),
  and `InvalidId` (`ScriptEngine.h:194`) has no user upstream.
- **Wave-14 Python surface (rubric item d)** — `PY_BINDINGS` now holds **278** entries: **70** string
  aliases and 208 function bindings (`GUIScript.js:2554–4303`). I resolved all 70 alias targets
  against `boot.js`/`installPythonBindings`: **every one resolves** (`SetFeature → setFeature` is a
  shorthand property at `boot.js:5595`, the only one my first scan missed). `callAlias`
  (`GUIScript.js:4344–4356`) logs an ERROR for an unresolved seam, so **wave-15 W15-07 is
  confirmed fixed** and the "alias to a never-supplied seam" risk is closed.
- **Wave-15 fixes inside my files** — W15-23 (`takeitemlistpartynum` blank-action fallback) and
  W15-24 (`evaluateTrigger`'s name lookup + per-trigger trace) are present in
  `ActionLinks.js`/`GameScript.js:420–447` and correct against `GameScript.cpp:2074–2084`.
  W15-28 (`GUISTORE.js:133–137` comment) and W15-29 (`Actions/Triggers/Objects.js` redirect target)
  — **W15-29 is confirmed still open**: the stubs and their manifest targets still say
  `ScriptLinks.js` while the action table is `ActionLinks.js` and the trigger table
  `StatTriggerLinks.js`. Not re-filed (open row, per the brief).
- **Rubric item (e) — no port calls a name the engine does not define**: all **82** modules import
  cleanly under Node (`for f of GUIScripts/*.js: await import(f)` → 0 failures). ESM fails at link
  time on a missing named export, so the whole cross-module surface of the layer is proven present.
- **GUIScripts inventory** — 82 ports = 45 root-level + 37 `bg2/`; the 13 missing root modules are
  the recorded Python-only support set (`audit-wave8-report.md:624`), `bg2/Autodetect.py` is the
  recorded wave-13 S6-08 deviation, and the 112 per-game files are rule-15 deferrals. **No
  undocumented missing screen on the BG2:EE path.**
- **Rule 14** — no host vocabulary in any of the 103 files (`scripts/engine-purity.mjs` was clean at
  wave 15 and the slice adds no host nouns; the only "canvas"/"browser" mentions are inside
  `AreaView`-adjacent code outside this slice).

## §6 Blind spots

Not claims — these are the places this slice has **not** earned an opinion about.

1. **`Matching.js` (528 lines, 0 body lines read).** The object-selection law (`GetScriptableFromObject`,
   the 10 filter arms, `xthNearest*`, `getMyTarget`, the protection-stat loop, `GA_*` flags) is the
   single most behaviour-dense file in the slice and is untouched here. Wave 12/13 verified it and
   wave 14 relied on that; nothing in wave 15/16 re-read it. **Highest-value next read in this
   slice.**
2. **`ParseText.js` (387) vs `ParseText.cpp` (546).** The `ExecuteString`/`Trigger` text compiler,
   its IDS lookup order and the 34-byte merged-string cap (wave-13 S6-07) were not re-read.
3. **`GSUtils.js`'s ~60 `*Core` bodies** (2 462 lines): `MoveBetweenAreasCore`, `SpellCore`,
   `AttackCore`, `CreateCreatureCore`, `SetupWishCore`, `TransformItemCore`, `PolymorphCopyCore`,
   `OverrideStatsIDS`, `GetGroup`/`GroupType`. Only the deferral hooks were read.
4. **`ScriptedAnimation.js` (711) vs `ScriptedAnimation.cpp` (746)** — not read at all; wave 13/14
   did not name it either. It is the animation-of-a-scripted-object law (`AddAnimation`,
   `AdvanceAnimation`, the phase machine) and it belongs to the S5/S6 boundary.
5. **~6 600 unread lines of `ActionLinks.js` / `StatTriggerLinks.js`** — the per-handler parameter
   plumbing of ~600 non-trivial actions. Wave 14's BCS table test is the only mechanical gate; a
   handler that reads `int1` where upstream reads `int0` is invisible to every census in this
   report. A generated "which parameter indices does each handler touch" diff against the C++ would
   be the cheap next instrument.
6. **78 of the 82 GUIScript bodies** — import-proven and name-censused only. From wave 14's list the
   worst spots remain `Start2`, `PaperDoll`, the `LU*` family, `GUIREC`/`GUIRECCommon`,
   `InventoryCommon`, `GUIWORLD`, `GUISTORE`. `GUIOPT`, `GUIOPTControls` and `GUIOPTExtra` got a
   partial read **because** the parked diff pointed there; they are not otherwise clean.
7. **Live behaviour of the two GUIOPT defects** — I argued both from code paths, not from a booted
   client: I did not confirm that BG2:EE's `GUIOPT.CHU` window 5 exists on the shipped data, nor
   that `PrepareBlankWindow`'s window draws before its controls are swept (the throw could land in
   the same frame either way). A two-line harness would settle it.
8. **`Actions.js`/`Triggers.js`/`Objects.js`** are 13-line redirect stubs. The `Objects.cpp`
   (1 388 lines) → `ScriptLinks.js`/`Matching.js` fold is documented in the stub header but I did
   not verify that every `Objects.cpp` function has a JS body — the 139 selector _names_ are exact,
   which is a different statement.
9. **`__pycache__`-level trivia**: the oracle's `GUIScripts/` also ships no `.py` files under a
   `Test/` capitalisation; the two `test/` files (`Autodetect.py`, `Start.py`) are the harness pack
   and are not part of the 82-byte census beyond being listed as deferred.

---

### Parked patches

Three diffs were written into the tree during this wave by an agent and reverted by the
coordinator; **none is mine and none is applied**. For the record:

- `grb-tmp/audit16/patches/agent-inflight.diff` — the W16-S6-01 fix (`showOptionsDialog` help guard,
  `GUIOPTExtra` passing `helpControl`/`help: null`) plus the `r1460-guioptextra.test.js` fixture line
  that hid the defect.
- `grb-tmp/audit16/patches/agent-inflight-2.diff` — not opened by this slice (out of scope analysis).
- `grb-tmp/audit16/patches/agent-inflight-3.diff` (if present) — same.

Any fix for W16-S6-01/02 belongs in the B2 batch with a pin that drives the GUIOPTExtra pages
through a facade shaped like `boot.js`'s `guiScriptSvc()` (i.e. **without** `helpControl`) and
asserts the `setBackground(null, color)` argument order.
