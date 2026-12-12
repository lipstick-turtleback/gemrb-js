# S3 — Scriptable/*, dialog/journal/display, chargen & progression, DLG + CRE importers (wave 19)

Date: 2026-12-08 · Branch `truthfulness-sweep` · Tree **`56df0800` (r2202), working tree clean**
(`git rev-parse --short HEAD` + `git status --short` both checked before the first read; the only
untracked path at audit time was this report directory) · Auditor: slice S3.
Oracle: `_blobs_/gemrb-master/gemrb/` @ `cf82209` (read-only, never edited). All oracle cites are
relative to that `gemrb/` directory; all port cites are relative to `packages/engine/src/`.

**Scope owned by this slice** (files I audited; nothing else):

| #   | Engine file                                                        | Oracle twin(s)                                                                      |
| --- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 1   | `core/Scriptable/Scriptable.js` (1 997)                            | `core/Scriptable/Scriptable.cpp` 1 687 + `.h` 420                                   |
| 2   | `core/Scriptable/Actor.js` (11 471)                                | `core/Scriptable/Actor.cpp` 11 904 + `.h` 1 115                                     |
| 3   | `core/Scriptable/Movable.js` (864)                                 | `core/Scriptable/Movable.cpp` 993 + `.h` 202                                        |
| 4   | `core/Scriptable/InfoPoint.js` (287)                               | `core/Scriptable/InfoPoint.cpp` 260 + `.h` 49                                       |
| 5   | `core/Scriptable/OverHeadText.js` (269)                            | `core/Scriptable/OverHeadText.cpp` 199 + `.h` 49                                    |
| 6   | `core/Dialog.js` (51)                                              | `core/Dialog.cpp` 55 + `.h` 70                                                      |
| 7   | `core/DialogHandler.js` (516)                                      | `core/DialogHandler.cpp` 519 + `.h` 61                                              |
| 8   | `core/DialogMgr.js` (31)                                           | `core/DialogMgr.h` 22                                                               |
| 9   | `core/DisplayMessage.js` (440)                                     | `core/DisplayMessage.cpp` 402 + `.h` 141                                            |
| 10  | `core/Journal.js` (146)                                            | fold of `core/Game.cpp:1008–1129` (no `Journal.cpp`)                                |
| 11  | `core/CharGen.js` (1 059)                                          | folds of `GUIScripts/{LUCommon,bg1/GUICG*,bg2/CharGen*}.py` + `Actor.cpp:1654–2305` |
| 12  | `core/LevelUp.js` (500)                                            | fold of `GUIScripts/{LevelUp,LUProfsSelection,LUHLASelection}.py`                   |
| 13  | `core/DualClass.js` (215)                                          | fold of `GUIScripts/DualClass.py`                                                   |
| 14  | `core/Paperdoll.js` (88)                                           | `core/CharAnimations.cpp:2930–2986`, `core/Interface.h:643–662,400`                 |
| 15  | `core/StringMgr.js` (78)                                           | `core/StringMgr.h` 70 (header-only, all pure virtual)                               |
| 16  | `core/Logging/{Logger,Logging,MainLogger}.js` + `Loggers/Stdio.js` | `core/Logging/{Logger,Logging}.cpp/.h` + `Loggers/Stdio.*`                          |
| 17  | `plugins/DLGImporter/DLGImporter.js` (416)                         | `plugins/DLGImporter/DLGImporter.cpp` 362 + `.h` 46                                 |
| 18  | `plugins/CREImporter/CREImporter.js` (1 426)                       | `plugins/CREImporter/CREImporter.cpp` 2 793 + `.h` 103                              |

**Scope items that resolve to nothing on either side** (measured, not assumed): `core/Scriptable/ActorMgr.js`
has **no** oracle `core/Scriptable/ActorMgr.*` — the upstream `ActorMgr` is the abstract plugin
interface `core/ActorMgr.h` (24 lines, 4 pure virtuals), which the port models as
`core/ResourceMgr.js:86–104` (`class ActorMgr`), exactly the way `StringMgr`/`EffectMgr` are modelled;
`plugins/CHRImporter/` exists in **neither** tree — the CHR reader/writer is
`CREImporter::{ReadChrHeader,WriteChrHeader}` (`plugins/CREImporter/CREImporter.cpp:503–700`), which I
audited inside row 18. `core/Message*.js` does not exist in the port (no such oracle twin either).

Out of scope by instruction and **not** audited here: `core/GUI/GameControl.js` (S5),
`core/{Item,Inventory}.js` (S4), `ScriptedAnimation` (S5), the `Projectile` body (S4 — only the
`Actor`-owned call sites were read), `CheckOnDeath`'s loot tail (wave 18, deep).

Read-only instruments re-baselined on this tree, all with `node --max-old-space-size=1024`:
`port-methods.mjs --audit` → **1 259/1 259 methods present, 0 missing**; `check-oracle-cites.mjs` →
**21 605 cites, 7 921 named, 0 off their definition (171 inside a branch — accepted), no stale cites**;
`report-unsupplied-services.mjs` → 17 names, **does not list `getDictionary`** (see W19-S3-02 — the
instrument is tree-wide, not per-bag). **No test suite and no soak script was run** (rule 22); no
`grb-tmp/audit19/` probe was needed — every claim below comes from reading both sides, and the two
numeric comparisons (the 256-entry `maximum_values` table, the DLG/CRE strides) were done with
one-line read-only `node -e` scripts that wrote nothing.

---

## §1 Verdict

This slice is still a **faithful port of the game's dialog, display and progression core**. Every file
has a same-named oracle twin except the four documented folds (`Journal`, `CharGen`, `LevelUp`,
`DualClass`) and the two header-only abstract bases (`StringMgr`, `ActorMgr`). All 51
`post_change_functions` slots, the 256-entry `maximum_values` clamp table (verified element by element,
0 mismatches), the `maximum_values`/`GetStat`/`SetStat`/`GetBase`/`SetBase`/`SetBaseBit` mask family,
`Scriptable::{Update,TickScripting,ProcessActions,ClearActions,AddAction}`,
`DialogHandler::{InitDialog,EndDialog,DialogChoose,DialogChooseTransition,GetDialogOptions}`,
`Dialog::{GetState,FindFirstState,FindRandomState}`, the DLG importer's three strides (16/32/8) and
`GetStrings`' two-pass splitter, the 264-byte EFF-V2 record and the 48-byte V1 record, the CRE writer's
APR fold + `PutVariables` 264-byte local record, the CHR header's 0x64 byte layout, `Journal`'s
`AddJournalEntry` dedupe/`DeleteJournalGroup` law and `InfoPoint`'s seven predicates are all faithful.

The failure class this wave isolates is **an abstract base counted as an implementation**: two real
behaviours are missing behind a stub that the method census, the `?.` call sites and the
unsupplied-services instrument all accept as present. `ActorMgr.findSpellType` exists only as a
`throw` in `core/ResourceMgr.js:90`, yet `port-methods` reports `ActorMgr 4/4`, and the only consumer
(`core/Spellbook.js:650`) reads it through `?.` with a `?? 0` fallback that is a _valid_ book type — so
every IWD2 multi-book spell learning silently files the spell in the **bard** book. The same shape in
`DisplayMessage.enableRollFeedback` (`core/DisplayMessage.js:403`): the seam is never on the
`DisplayMessage` bag, so `EnableRollFeedback()` is a constant 0 and the IWD2 Cleave feat's
forced-on roll line cannot print. Neither is reachable on the default BG2:EE path, which is why both
are P2 and not P1.

**0 P0 · 0 P1 · 2 P2 · 3 P3.** By kind: `GAP` 1, `SILENT-FAILURE` 1, `BUG` 1, `PARITY` 1, `STALE` 1.
Wave-18's four rows in this slice and the two open-ledger rows were re-checked: three of the four
wave-18 rows are **confirmed fixed** by content, `MV-1` is **confirmed still open** (2 of 17
`MoveTag` traces), and wave-18 §6 item 4 (`levelChangePCFs`' `!third` gate) is **disproven** — the
guard is upstream's own. Residual risk is concentrated in what no wave has read end-to-end:
`CharGen.initActorTables` (600 oracle lines), the V1.2/V2.2 CRE layouts (refused, so the writer cannot
be exercised on them), and `DualClass` (§6).

---

## §2 Coverage

Depth: `deep` = read against the oracle branch by branch **this wave**; `medium` = key limbs compared,
rest triaged; `mechanical` = census/cite/grep only — **not** declared clean.

| #   | Engine file         | Oracle                                           | Method census       | Depth this wave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Result                                      |
| --- | ------------------- | ------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | `Scriptable.js`     | `Scriptable.cpp`+`.h`                            | 64/64               | **deep** on `update` (`:465–485` vs `:161–185`), `tickScripting` (`:499–546` vs `:187–274`) incl. the 4-corner exploration probe and `startActive`, `executeScript` head (`:548–560`), `addAction*` (`:799–860` vs `:371–421`), `clearActions` (`:878–927` vs `:439–487`), `processActions` (`:941–978` vs `:506–554`), `inMove`, timers; **medium** the casting cluster (`:1063–1949`)                                                                                                                                                                                                                                                                                          | 1 finding (`-03` is in `Actor`) — none here |
| 2   | `Actor.js`          | `Actor.cpp`+`.h`                                 | 290/290             | **deep**: the whole `pcf_*` family against `Actor.cpp:827–1502` (all 22 bodies, incl. the seven previously-unread `pcf_ea/reputation/state/extstate/xp/bounce/color` + `overlayPCF`), `levelChangePCFs` (`:373–387` vs `:949–1044`), `maximumValues` (`:957–972` vs `:1504–1521`, 256/256 equal), `clampStat/setStat/setBase/setBaseNoPCF/setBaseBit` (`:2634–2700` vs `:2505–2607`), `getStat/getSafeStat` (`:1789–1812` vs `:441–460`), `getAbilityBonus` (`:2764–2767` vs `:10382–10389`), `learnSpell` (`:3443–3499` vs `:6405–6482`), `getBookMask` (`:6497–6506` vs `:11293–11303`), `dumpMaxValues` (`:10864–10871`); **medium** `initActorTables` head, `refreshEffects` | 2 findings (`-03`, `-04`)                   |
| 3   | `Movable.js`        | `Movable.cpp`+`.h`                               | 27/27               | **mechanical** (wave-18 deep read; unchanged) + `MoveTag` census                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | MV-1 **still open**                         |
| 4   | `InfoPoint.js`      | `InfoPoint.cpp`+`.h`                             | 12/12               | **deep** (all 287 lines vs `InfoPoint.cpp:24–256`): `TRAP_USEPOINT` re-derivation, `CheckTravel`'s three-way cursor, `GetCursor`, `TriggerTrap`, `Entered`, `dump`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | no finding                                  |
| 5   | `OverHeadText.js`   | `OverHeadText.cpp`+`.h`                          | 6/6                 | **medium**: `setText` (`:166–200` vs `:17–60`) — append/space-out, `messages.size()>2` gap arithmetic, `Color` default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | no finding (wave-18 §6 item 6 closed)       |
| 6   | `Dialog.js`         | `Dialog.cpp`+`.h`                                | 3/3                 | **deep** (all 51 lines vs `Dialog.cpp:17–53`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | no finding                                  |
| 7   | `DialogHandler.js`  | `DialogHandler.cpp`+`.h`                         | 14 defs / 0 missing | **deep** on the state machine: `initDialog` (`:114–159` vs `:51–128`), `endDialog` (`:161–201` vs `:131–175`), `#chooseInitial` (`:205–220` vs `:230–257`), `#updateJournal` (`:222–233` vs `:35–48`), `#chooseTransition` (`:249–330` vs `:259–367`), `#presentOptions` (`:332–392` vs `:195–228`), `dialogChoose` (`:394–469` vs `:369–449`), `setSpeaker/setTarget` (`:511–517` vs `:482–517`)                                                                                                                                                                                                                                                                                | no finding                                  |
| 8   | `DialogMgr.js`      | `DialogMgr.h`                                    | 2/2                 | mechanical (unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | no finding                                  |
| 9   | `DisplayMessage.js` | `DisplayMessage.cpp`+`.h`                        | 25/25               | **deep** (all 440 lines vs `:30–398`): `StrRefs::LoadTable/Get`, `GetSpeakerColor`, `DisplayString` routing, the eight `Display*` variants, `DisplayRollStringName`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 2 findings (`-02`, `-05`)                   |
| 10  | `Journal.js`        | `Game.cpp:1008–1129`                             | 7 vs 7              | **deep** (all 146 lines): `DeleteJournalEntry`/`DeleteJournalGroup`/`AddJournalEntry` incl. the `Solved && group` branch and the markup/feedback tail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | no finding                                  |
| 11  | `CharGen.js`        | the chargen/`LUCommon` folds                     | fold                | **medium**: `setupHP` (`:873–956`) limb for limb vs `LUCommon.py:370–457` incl. the roll gate and the `int(x+0.5)` rounding, `getKitRow` (`:837–856`) vs `GUICommon.py:305–326`, `setupThaco`/`setupLore`/`setupSavingThrows` names+columns; `initActorTables` **not** re-read                                                                                                                                                                                                                                                                                                                                                                                                   | no finding                                  |
| 12  | `LevelUp.js`        | `LevelUp.py`+`LUCommon.py`                       | fold                | **medium**: `reactivateBaseClass` (`:349–420` vs `LevelUp.py:524–610`) — the r2202 tri-state fix, the weapprof offset, THAC0 row/column; `prepareLevelUpActor` head (`:240–300`) vs `LUProfsSelection.py:184–218`                                                                                                                                                                                                                                                                                                                                                                                                                                                                | no finding                                  |
| 13  | `DualClass.js`      | `DualClass.py`                                   | fold                | **mechanical**: table-name census only (`dualclas`, `aligns`, `alignmnt`, `abdcscrq`, `abdcdsrq`, `classes`, `thac0`, the per-class `SAVE` table, `racedata`, `kitlist` — all present upstream)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | **not** declared clean (§6)                 |
| 14  | `Paperdoll.js`      | `CharAnimations.cpp:2930–2986`                   | 2 exports           | mechanical (wave-18 deep; unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | no finding                                  |
| 15  | `StringMgr.js`      | `StringMgr.h`                                    | 8/8                 | **spot**: the two wave-18 spans re-read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `-` (W18-S3-04 fixed)                       |
| 16  | `Logging/*`         | `Logging/{Logger,Logging}.*` + `Loggers/Stdio.*` | —                   | **mechanical**: `MainLogger.js` is a documented host adapter (`:7–17`), `Loggers/Stdio.js` ↔ `Loggers/Stdio.cpp`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | no finding                                  |
| 17  | `DLGImporter.js`    | `DLGImporter.cpp`+`.h`                           | 9 defs → 6 fns      | **deep** (all 416 lines): `parseDlg` header/`StatesOffset==0x34` detection, the three strides, the `Order` construction, `readTextTable`, `GetStrings`' two-pass splitter + `GetActionLength`, `getCondition`, `importDialog`                                                                                                                                                                                                                                                                                                                                                                                                                                                    | no finding                                  |
| 18  | `CREImporter.js`    | `CREImporter.cpp`+`.h`                           | 45 methods → 8 fns  | **deep** on the save path: `putEffectV1` (`:457–467` vs `:2516–2535`), `putVariable` (`:470–479` vs `:2541–2588`), `putEffectV2` call (`:733–737`) + `EFFImporter.encodeCreEffectV2` field order (264 B), `exportCreature` (`:490–748` vs `GetStoredFileSize :1817–1938` + `PutHeader :2011–2285` + `PutInventory :1941–2009` + `PutActorBG`), `serializeCre` (`:1286–1425`), `putCharacter`/CHR header (`:755–775` vs `:503–617`), `parseCre` (`:1070–1284`), **not** `importCreature`'s IWD2/spellbook limbs                                                                                                                                                                   | 1 finding (`-01`)                           |

**Census totals.** 14 same-named `.cpp`+`.h` ↔ one JS module pairs; 4 folds with no oracle module
(`Journal`, `CharGen`, `LevelUp`, `DualClass`); 2 header-only abstract bases (`StringMgr`, `ActorMgr`);
**0 missing modules, 0 invented upstream names**. What the census **cannot** see, and this wave found:
a class method whose only port definition is the abstract stub in a _different_ file (`findSpellType`),
which `port-methods` counts as present (W19-S3-01).

**What I did not read**: `CharGen.initActorTables` (the 600-line `Actor.cpp:1654–2305` fold) beyond
`:455–560`; `Actor.js`'s ~40 PCF _call sites_ and the whole casting cluster; `DualClass.js`'s bodies;
`CREImporter.importCreature`'s spellbook/IWD2 limbs (`:145–450`); `Machinima`-adjacent `Logging`
bodies. §6 orders these.

---

## §3 Findings

| #         | Sev | Kind           | Port (file:line)                                                                                                                                       | Oracle cite                                                                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Conf. |
| --------- | --- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| W19-S3-01 | P2  | GAP            | `plugins/CREImporter/CREImporter.js` (no `findSpellType`); `core/ResourceMgr.js:86–104` (abstract stub `:90–92`); consumer `core/Spellbook.js:646–652` | `plugins/CREImporter/CREImporter.cpp:166–208`; `core/ActorMgr.h:19`; `core/Spellbook.cpp:469–478`               | `CREImporter::FindSpellType` — the IWD2 spell-_book_ resolver — is **not ported**. `ActorMgr` exists only as a throwing abstract stub, and its only consumer reads it through `?.` with a `?? 0` fallback, so the miss is silent. `?? 0` is a _valid_ answer: `IE_IWD2_SPELL_BARD = 0` (`core/Spellbook.h:59`), so every IWD2 spell learned with a multi-bit bookmask is filed in the **bard** book instead of innate(8)/song(9)/shape(10)/domain(7)/wizard(6) — it then never appears in the caster's real spell page. The six supporting static tables (`innlist`/`snglist`/`shplist`/`splList`/`domList`/`magList`, `CREImporter.cpp:27–31,138–140` with `InitSpellbook`/`GetSpellTable`/`GetKitSpell` `:342–436`) are missing with it.                           | `grep -rn "findSpellType" packages apps` → 3 hits, all stubs/hooks: `ResourceMgr.js:90` (throw), `Spellbook.js:650` (`?.` + `?? 0`), no implementation. `port-methods --audit` prints `ActorMgr 4/4` because the stub counts. Oracle body read in full (`:166–208`), incl. the `log2(kit/0x8000)` domain index and the "Could not find spell" ERROR.                                                                                                                                                                                                                                                                                                                                                                    | high  |
| W19-S3-02 | P2  | SILENT-FAILURE | `core/DisplayMessage.js:402–404` (`enableRollFeedback`), bag `boot.js:4008–4036`; consumer `core/DisplayMessage.js:432–440`                            | `core/DisplayMessage.cpp:32–35`; `core/DisplayMessage.h:127–137`; `plugins/IWDOpcodes/IWDOpcodes.cpp:2954–2958` | `EnableRollFeedback()` reads `this.services.getDictionary?.("EnableRollFeedback", 0)`, but the `DisplayMessage` services bag (the **only** construction, `boot.js:4008`) carries no `getDictionary` at all — so the answer is a hard **0** and `displayRollStringName` returns before printing anything. Upstream reads the process-wide `core->GetDictionary()`, the same object `IWDOpcodes` sets to 1 around its forced `DisplayRollStringName(ROLL20, …)` (the IWD2 Cleave feat's extra attack), and the same one the hidden `EnableRollFeedback` ini setting fills. Consequence: Cleave's roll line never prints, and every other roll readout (attack/to-hit/backstab/hide-in-shadows/pickpocket/opcode roll strings) is silenced even when the setting is on. | port `:403` `return this.services.getDictionary?.("EnableRollFeedback", 0) ?? 0;`; `boot.js:4008–4036` bag keys = `loadTable, getColor, getString, displayMessage, getMessageLabel, getMessageTextArea, displayMarkup, getPalette16, hasFeedback` (no `getDictionary`); the only later patch is `boot.js:5459` (`hasFeedback`). Sibling bags prove both shapes exist in the tree — value form `boot.js:5596`, map form `boot.js:3662,4802` — and `report-unsupplied-services.mjs` does not flag it (tree-wide, not per-bag). Oracle: `:34` `core->GetDictionary().Get(...)`; `DisplayMessage.h:129` `if (EnableRollFeedback())`; `IWDOpcodes.cpp:2954–2957` the set/restore pair; `unhardcoded/shared/defaults.ini:10`. | high  |
| W19-S3-03 | P3  | BUG            | `core/Scriptable/Actor.js:10868`                                                                                                                       | `core/Scriptable/Actor.cpp:4990–5003`                                                                           | `dumpMaxValues` logs `this.maximum_values?.[i]`, a member nothing defines — the instance field is `maximumValues` (`:1343`, read at `:2637`). The `?.` swallows the miss, so the DEBUG trace prints `undefined` for every stat's cap. The surrounding doc block also calls the method "verified, unit-tested" and cites `Actor.cpp:4991–5000`, which is upstream's `#if 0` block — dead upstream, and now wrong here.                                                                                                                                                                                                                                                                                                                                                | port `:10868` `… sym.getValue?.(i), this.maximum_values?.[i]);` vs `:1343` `this.maximumValues = MAXIMUM_VALUES;` and `:2637` `const max = this.maximumValues[StatIndex];`; `grep -rn maximum_values packages/engine/src` → `:10868` is the only _member read_; every other hit is a comment or the `MAXIMUM_VALUES` constant. Oracle `:4990` `#if 0` … `:5003` `#endif`, body `maximum_values[i]`.                                                                                                                                                                                                                                                                                                                     | high  |
| W19-S3-04 | P3  | PARITY         | `core/DisplayMessage.js:145`                                                                                                                           | `core/DisplayMessage.cpp:107–109`                                                                               | The PST personalized-string arithmetic is not truncated to `ieStrRef` width: upstream computes `ieStrRef(int(table[idx]) + pcOffset)` (a 32-bit wrap) while the port returns the raw JS number. With a `strings.2da` row that is `-1`/`INVALID` and a PST flag set, upstream wraps to a small strref (e.g. `0xffffffff + 7 → 6`) and the port returns `4294967302`, so `getString` resolves a different (or no) line.                                                                                                                                                                                                                                                                                                                                                | port `:145` `return this.table[idx] + pcOffset;`; oracle `:107` `return ieStrRef(int(table[idx]) + pcOffset);`. Reachability: needs `flags[idx] != 0` (PST `strings.2da` col 1) **and** an INVALID table entry — hence P3, not P2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | high  |
| W19-S3-05 | P3  | STALE          | `core/Scriptable/Actor.js:10864–10866`                                                                                                                 | `core/Scriptable/Actor.cpp:4990–5003`                                                                           | The `dumpMaxValues` doc block marks the method "— verified, unit-tested (r1856-actor-unmentioned.test.js)" while itself noting the body is `#if 0`'d upstream: a never-compiled upstream function is being counted as verified port behaviour, and the tier marker says the law is trusted. (The reader's own defect is row `-03`; this row is only the false provenance claim.)                                                                                                                                                                                                                                                                                                                                                                                     | port `:10865` "(Actor.cpp:4991–5000, #if 0'd upstream)" + `:10866` "— verified, unit-tested"; oracle `:4990` `#if 0` … `:5003` `#endif`; `grep -rn dumpMaxValues core/ plugins/` on the oracle → one hit, `core/Scriptable/Actor.cpp:4991`, inside the `#if 0`; no caller anywhere.                                                                                                                                                                                                                                                                                                                                                                                                                                     | high  |

Counts: **0 P0 · 0 P1 · 2 P2 · 3 P3 = 5.** By kind: `GAP` 1 · `SILENT-FAILURE` 1 · `BUG` 1 · `PARITY` 1 ·
`STALE` 1.

---

## §4 Detail

### W19-S3-01 · the IWD2 spell-book resolver exists only as a throwing stub

Upstream (`plugins/CREImporter/CREImporter.cpp:166–208`, abridged):

```cpp
ieWord CREImporter::FindSpellType(const ResRef& name, unsigned short& level, unsigned int clsMask, unsigned int kit) const
{
    if (IsSong(name) >= 0) return IE_IWD2_SPELL_SONG;
    if (IsShape(name) >= 0) return IE_IWD2_SPELL_SHAPE;
    if (IsInnate(name) >= 0) return IE_IWD2_SPELL_INNATE;
    int kit2 = static_cast<int>(std::log2(kit / 0x8000));
    if (IsDomain(name, level, kit2) >= 0) return IE_IWD2_SPELL_DOMAIN;
    level = 0;
    for (const auto& spell : splList) { … for (ieWord type = IE_IWD2_SPELL_BARD; type < IE_IWD2_SPELL_DOMAIN; type++) {
        if (!(clsMask & (1 << type))) continue; … return type; } }
    Log(ERROR, "CREImporter", "Could not find spell ({}) booktype! {}, {}!", name, clsMask, kit);
    return IE_IWD2_SPELL_WIZARD;
}
```

The port has the _caller_ correct (`core/Spellbook.js:646–652` reproduces `CountBits(clsmsk) == 1`
as `clsmsk & (clsmsk-1) === 0`) but the callee is the abstract stub in another file:

```js
// core/ResourceMgr.js:90–92
findSpellType() {
    throw new Error("ActorMgr.findSpellType is abstract — a concrete importer must override it");
}
```

and the consumer's fallback is _silently valid_:

```js
// core/Spellbook.js:650
spl.Type = this.services.findSpellType?.(spell.Name, spl.Level, clsmsk, kit) ?? 0;
```

`IE_IWD2_SPELL_BARD = 0` (`core/Spellbook.h:59`), so nothing anywhere reports the miss. Reachability on
IWD2: `Actor::LearnSpell` computes `mask = bookmask === -1 ? this.getBookMask() : bookmask`
(`Actor.js:3471`, oracle `Actor.cpp:6443–6446`), and `GetBookMask` (`Actor.js:6497–6506`) sets one bit
per _book_ that has a level. A cleric/wizard, a bard/sorcerer or any kit-cleric with an innate-ish
mask therefore takes the multi-bit path; the oracle would answer `IE_IWD2_SPELL_CLERIC/WIZARD/…`, the
port answers `0` (bard). The spell is then filed on the wrong book: `addKnownSpell`
(`core/Spellbook.js:313–334`) indexes `this.spells[spl.Type][spl.Level]`, so the spell lands in the
**bard** page — unusable from the caster's real page — and `:335`'s innate/song book flag is never set
for a spell that really is innate or a song, so the "gained spell" feedback (`HCStrings.GotAbility`
vs `GotSpell`) picks the wrong arm too.

The two hard parts of the port (the `IsDomain` strict check and the 6-list init) are simply absent:
`grep -rn "innlist\|snglist\|shplist\|splList\|domList\|magList\|InitSpellbook\|GetSpellTable\|GetKitSpell"
packages/engine/src` → no hits. Those are file-scope `static`s and free functions upstream
(`:27–31,138–140,342–436`), i.e. outside `port-methods`' class census as well.

Suggested fix shape (not applied, rule 20): implement `findSpellType` in
`plugins/CREImporter/CREImporter.js` next to `getRandColors`/`setupColor`, port
`InitSpellbook`/`GetSpellTable`/`GetKitSpell` with it (they read `spell.2da`-family tables and
`*.2da` kit spell lists), wire it into the bag that already carries the other CREImporter seams, and
pin the cleric/wizard case. Until then the `?.` in `Spellbook.js` should at least log (rule 12).

### W19-S3-02 · the roll-feedback dictionary seam is on no `DisplayMessage` bag

Upstream:

```cpp
// core/DisplayMessage.cpp:32–35
bool DisplayMessage::EnableRollFeedback()
{
    return core->GetDictionary().Get("EnableRollFeedback", 0);
}
```

and the template that every roll readout goes through:

```cpp
// core/DisplayMessage.h:127–137
void DisplayRollStringName(ieStrRef stridx, GUIColors color, const Scriptable* speaker, ARGS&&... args) const
{
    if (EnableRollFeedback()) { … DisplayStringName(…); }
}
```

The port keeps the gate (`core/DisplayMessage.js:432–440`) but sources it from its own bag:

```js
// core/DisplayMessage.js:402–404
enableRollFeedback() {
    return this.services.getDictionary?.("EnableRollFeedback", 0) ?? 0;
}
```

`boot.js:4008–4036` is the **only** `new DisplayMessage({…})` in the tree, and its bag carries
`loadTable, getColor, getString, displayMessage, getMessageLabel, getMessageTextArea, displayMarkup,
getPalette16, hasFeedback` — no `getDictionary`; the only post-construction patch is
`boot.js:5459` (`displaymsg.services.hasFeedback = hasFeedback`). So the expression is
`undefined ?? 0` on every call, forever.

Why it matters even though the default is "off" (`unhardcoded/shared/defaults.ini:10`
`EnableRollFeedback = 0`): the engine turns it **on deliberately** for one opcode —

```cpp
// plugins/IWDOpcodes/IWDOpcodes.cpp:2954–2958
int oldFeedBack = core->GetDictionary().Get("EnableRollFeedback", 0);
core->GetDictionary().Set("EnableRollFeedback", 1);
displaymsg->DisplayRollStringName(ieStrRef::ROLL20, GUIColors::WHITE, target, target->ToHit.GetTotal());
core->GetDictionary().Set("EnableRollFeedback", oldFeedBack);
```

and the port reproduces that verbatim (`plugins/IWDOpcodes/IWDOpcodes.js:2458–2461`) — against a
dictionary the DisplayMessage copy cannot see, so the Cleave line is dropped. The same gate silences
the 11 `displayRollStringName` call sites in `Actor.js` (`:837,848,859,2199,2208,2213,3312,3324,5674`),
`EffectQueue.js:1029,1034,1405` and `ActionLinks.js:6608`, and it desynchronises the port from
`GUIScripts/InventoryCommon.py:612`, which reads the _same_ dictionary var through
`GemRB.GetVar("EnableRollFeedback")` and therefore can be true while the engine half is false.

Suggested fix shape: add `getDictionary: (name, def) => dictionary.get(name) ?? def` to the bag at
`boot.js:4008` (the same value-form shape `boot.js:5596` already uses for `Game`), or make
`enableRollFeedback` take the value from the `fxctx`/`Game` seam that the opcode already sets. A
per-bag census (not tree-wide) is what would have caught this class; see the note in §6.

---

## §5 Verified clean (wave 20 need not re-read these)

### Wave-18 rows in this slice — re-checked by content, not by range

- `W18-S3-01` (`checkOnDeath` doc block) — **confirmed fixed.** `Actor.js:5471–5477` now states the
  current law once and cites `Actor.cpp:5867–5876` + `CString.h:156–165`; it no longer calls the method
  divergent, no longer quotes the pre-r2190 body and no longer points at the closed row; `:5556` still
  goes through `deathVariable` (`:7599–7611`), so the guard+log+truncate is live.
- `W18-S3-02` (`isBG2OrEE` absent ⇒ silent BG1 arm) — **confirmed fixed.** `boot.js:8262` passes
  `isBG2OrEE: guiGameFamilyFlags().isBG2OrEE`; `LevelUp.js:355–356` now treats a non-boolean as
  _unknown_ (`null`), and `:366–375` logs an `ERROR` and refuses the limb instead of taking the BG1
  arm; `:376` then pins `rowCount = 0` so no row is written on a guess.
- `W18-S3-03` (dropped `uncommon APR` DEBUG log) — **confirmed fixed.** `CREImporter.js:552–558`
  logs `Detected creature '{}' with uncommon APR: {}` before the halving fold, exactly upstream's
  position (`CREImporter.cpp:2078–2086`), with `Math.trunc(apr/2)` as the argument.
- `W18-S3-04` (`StringMgr` header spans) — **confirmed fixed.** `StringMgr.js:18` cites
  `StringMgr.h:27–38` (the `struct StringBlock` line and its closing brace) and `:38` cites
  `StringMgr.h:56–66` (`class GEM_EXPORT StringMgr` … `};`); both re-read against the header.

### Open-ledger rows touching this slice

- **`MV-1` — confirmed still open.** `moveTag` exists (`Movable.js:59–62`, `[t=<Ticks>] <script name>`)
  and is called from exactly **two** sites (`:546`, `:557`); upstream has 17 (`Movable.cpp:265,301,370,
404,460,466,483,489,511,609,694,701,796,817,829,839,952` — ledger row lists all of them; `grep -c
MoveTag` on the oracle file is 20 incl. the helper and comments). The other 15 DEBUG traces are still
  missing; play is unaffected, so the `low` severity stands.
- `CIT-1` (369 doc cites outside their paired span) is a measurement task, not a claim about this slice;
  `check-oracle-cites` is green here and I sampled five cites by content (below).

### Wave-18 §9 blind spot #2 — the `pcf_*` residue: read in full this wave, **no divergence**

Every one of the 22 upstream `pcf_` bodies (`Actor.cpp:827–1502`) has a port twin whose stat id, mode
and arguments match, in index order against `PCF_NAMES` (`Actor.js:975–1027`) and `PCF_FUNCTIONS`
(`:11374–11396`):

- `pcf_reputation` (`:11227–11247` vs `:904–931`) — the `10 * GetMiscRule("REPUTATION_FALL_CUT_OFF")`
  product, the ranger/paladin `match` ladder, the `fallen` kit exception via
  `queryFieldSigned(getKitName(kit), "FALLEN")`, and `UpdateHappiness` on **both** paths (also when the
  party test fails) — plus `UpdateHappiness`'s own five-arm happiness switch, the `Ticks == 0`
  startup skip and the `IgnoreReputationBreakingPoint` guard around `LeaveParty`.
- `pcf_ea` (`:11255–11260` vs `:939–945`) — `Selected && newValue > EA_GOODCUTOFF` ⇒
  `selectActor(actor, false, SELECT_NORMAL)`, then `setCircleSize()` unconditionally.
- `pcf_state` (`:11268–11282` vs `:1103–1117`) — the `EF_PORTRAIT` event for party members, then
  petrified ⇒ `setLockedPalette(fullstone)`, frozen ⇒ `fullwhite` (both 7×`STONE_GRADIENT`/`ICE_GRADIENT`
  arrays, `:11187–11188`), else `Infravision()` + `unlockPalette()`.
- `pcf_extstate` (`:11284–11294` vs `:1121–1138`) — the `(old ^ State) & EXTSTATE_SEVEN_EYES` gate, the
  `eyeCount` walk from `NNW` with `prevOrientation`, and both `OV_SEVENEYES`/`OV_SEVENEYES2` overlays.
- `pcf_xp` (`:11299–11313` vs `:1258–1275`) — `InParty && !GotLUFeedback && canLevelUp`, the
  `ONSCREEN_TEXT` arm (`getStringReference(HCStrings.LevelUp, actor)` → `overHead.setText`) vs the
  `displayConstantStringName` + `EF_PORTRAIT` arm, and `GotLUFeedback = true`.
- `pcf_bounce` (`:11182` via `overlayPCF(OV_BOUNCE, true)`) — the `anyValue` variant: upstream's
  `pcf_bounce` tests the whole value, not bit 0 (`Actor.cpp:1434–1443`), and the port's `anyValue=true`
  reproduces it; the other five overlay PCFs keep the `& 1` form.
- `pcf_color` (`:11361–11363` vs `:1488–1494`) — `getAnims()?.setColors(Modified.slice(IE_COLORS,
IE_COLORS+7))`; the `.slice` copy is harmless (upstream passes the address of the first of 7).
- `pcf_intoxication` (`:11344–11358` vs `:1471–1486`) — the `intoxcon.2da` cap/rate, `min(diff, rate)`
  (negatives uncapped) and the `std::min<ieDword>` wrap, reproduced as `Math.min((old + diff) >>> 0, cap)`.
- `pcf_hitpoint`/`maxhitpoint`/`minhitpoint`/`stat*`/`level`/`class`/`morale*`/`entangle`/`sanctuary`/
  `avatarremoval`/`dbutton`/`alignment`/`armorlevel` — wave-18 deep read stands; unchanged since r2199.

**Wave-18 §9 blind spot #2's second half — `levelChangePCFs`' `!third` gate — DISPROVEN.** Upstream
guards **all eight** barbarian…sorcerer PCFs, not none of them:
`Actor.cpp:994, 1000, 1007, 1014, 1021, 1027, 1034, 1040` each open with `if (!third) return;`
(the three `pcf_level_fighter/mage/thief` at `:972–989` do not). The port's
`if (!actor.third && stat >= IE.IE_LEVELBARBARIAN) return;` (`Actor.js:378`) is exactly that split:
240–247 guarded, 34/68/69 not. The `casterLevelStats.has(stat)` set (mage+bard+cleric+druid+paladin+
ranger+sorcerer, `:363–372`) is the same seven stats upstream calls `ChangeSorcererType` for. No row.

### Wave-18 §9 blind spot #8 — `putEffectV1`/`putEffectV2` and the 264-byte record: **faithful**

Byte-counted both records field by field (`Effect.h:96–150`, `EFFImporter.cpp:197–284`,
`CREImporter.cpp:2516–2588`):

- `putEffectV1` (`CREImporter.js:457–467`) writes 48 bytes in upstream's order — `ieWord Opcode`,
  `ieByte Target/Power`, `dword P1/P2`, `ieByte TimingMode/Resistance`, `dword Duration`,
  `ieByte ProbMax/ProbMin`, `resref Resource`, 4×`dword`, `pad 4` — matching
  `WriteScalar<ieDword,ieWord>/<…,ieByte>` (`:2520–2534`) exactly, including the trailing
  `WriteFilling(4)` for the unused `IsVariable`.
- `putVariable` (`:470–479`) writes 264 bytes: `pad8, opcode187, pad8, value, pad4, 1(timing), pad32,
marker1, pad92, name32, pad72` = upstream's `WriteFilling(8)/…/WriteFilling(72)` (`:2541–2588`) with
  the `HoW` "timing must be nonzero" comment preserved; the name goes through `variableBytes(name, true)`
  = upstream's `WriteVariableUC`.
- `putEffectV2` → `EFFImporter.encodeCreEffectV2` (`:344–380`): the offsets land where
  `EFFImporter.cpp:197–284` puts them (signature 8 / 5 dwords / `TimingMode+unknown2` as two words /
  `Duration` / two words / 8 resref-or-fill / 4 dwords / `IsVariable+SaveForHalf` / 9 dwords /
  `Resource2+Resource3` / `Source+Pos+SourceType` / `SourceRef` / `SourceFlags+Projectile+InventorySlot`
  / 32 / `CasterLevel+FirstApply+SecondaryType` / `pad 60` = 264, asserted at `:378`), the
  `isVariable = IsVariable || Opcode == 187` fold is there (`:397` vs `:203–204`), `FixSaveFlags`'
  reverse is there (`:400–404`), and the three `UseAsLibrary` arms (un-expire `JUST_EXPIRED`, zero
  `Parameter5`, `FirstApply = Parameter5 ? 1 : 0`) match `:212–222, 241, 262–266`.
- The **count** that goes in the header is right too: `cre.effects` holds `GetNextSavedEffect` order
  then the locals, and `serializeCre` writes `cre.effects.length` = `EffectsCount + VariablesCount`
  (upstream `PutActor:2724–2725`), with the offset zeroed when the total is 0; `totSceff` is
  `V1_1 || VariablesCount || varEffects` (`:510–511` vs `GetStoredFileSize:1929–1937`).
- `GetSavedEffectsCount` ≡ the port's `saved.length` because `getNextSavedEffect(start)` (`EffectQueue.js:664–672`)
  tests the same `Persistent(gameTime)` and returns the post-increment index (upstream holds a
  `const_iterator&` past the returned effect, `EffectQueue.cpp:2186–2197`).
- `PutInventory`'s index law, the three-arm flag mask (third arm unreachable for V1_0/V1_1), the
  `0xffff`-filled slot table, `equipped`/`equippedHeader` (`:2694–2700`) and the `PutActorBG` field
  order — wave-18's read holds; I re-derived only the parts the effect writer touches.
- The **CHR** half: `putCharacter` (`:755–775`) emits a 0x64-byte header — 8 signature, 32 name
  (`TLKStringFromString` truncated), `hdrSize`, `CRESize`, 4+4 quick-weapon words, 3 quick-spell
  resrefs, 3+3 quick-item words = 100 — and `QWP/QSP/QIT = 4/3/3` is upstream's `default` arm of
  `SetupSlotCounts` (`:496–501`), the only one reachable for V1_0/V1_1; the `QSPCount == 9` book-type
  bytes and the V2_2/GemRB arms are unreachable, correctly absent.

### Other verified-clean items (this wave, with cites)

- `MAXIMUM_VALUES` vs `Actor.cpp:1504–1521`: **256/256 elements equal** (`MAX_LEVEL` = 128 per
  `Actor.h:42`, `MAX_FEATV` = 4294967295 per `Actor.cpp:54`), compared numerically.
- `clampStat` (`Actor.js:2634–2643` vs `:2505–2522`) — the `>= MAX_STATS` pass-through, the
  `IE_SANCTUARY` bitfield exemption and the `(signed)Value > 0` guard.
- `setStat`/`getBase`/`setBase`/`setBaseNoPCF`/`setBaseBit` (`:2646–2700` vs `:2524–2607`) — the
  `ClampStat` call in every setter, the `Modified - BaseStats` diff carried through `setBase`, the
  `IF_INITIALIZED` pcf gate, and the `| / & ~` bit forms.
- `getStat`/`getSafeStat` (`:1789–1812` vs `:441–460`) — the `MaxStats` bound + ERROR lines and the
  `PrevStats` preference.
- `getAbilityBonus` (`:2764–2767` vs `:10382–10389`) — `value === -1` ⇒ `GetStat(ability)/2 - 5`, with
  `Math.trunc` standing in for C's truncating division.
- `Actor.learnSpell` (`:3443–3499` vs `:6405–6482`) — the `LS_MEMO` `HaveSpell` short-circuit, the
  innate auto-`LS_MEMO`, the `LS_STATS` specialist-mage ±15 under `!third` and `kitIndex &&
PrimaryType`, the `LuckyRoll` vs `GetIntelligenceBonus(0, IE_INT)` comparison, `LS_LEARN`'s three
  `HCStrings`, and the `LS_ADDXP && !LS_NOXP` `GetXPBonus(XP_LEARNSPELL, explev)` → `ShareXP(xp,
SX_DIVIDE)` tail (present — a plausible thing to have dropped).
- `Scriptable.update` (`:465–485` vs `:161–185`) — `Ticks`/`AdjustedTicks`, the `AuraCooldown`
  decrement, the `UnselectableTimer` decrement-with-inner-gate (both inner blocks keyed on reaching 0,
  including `UnselectableType = 0`), then `tickScripting` → `processActions` → `InterruptCasting = false`.
- `Scriptable.tickScripting` (`:499–546` vs `:187–274`) — the `Ticks % 16 != globalID % 16` stagger with
  the `ST_AREA && Ticks <= 1` exemption, the `IF_REALLYDIED|IF_JUSTDIED` guard, `needsUpdate`'s three
  arms, the `IF_FORCEUPDATE` consume, the four-corner exploration probe (port `#isScriptRegionExplored`
  is corner-for-corner equal — and `Region::Maximum()` really is `Point(x + w, y + h)`, `Region.h:177`,
  so the port's `region.x + region.w` is exact, not off by one), the `START_ACTIVE` inhibit gate with
  `MC_IGNORE_INHIBIT_AI`/`IE_ENABLEOFFSCREENAI`, the charmed `IdleTicks < 5` suppression and the
  `TriggerCountdown` 5/-- pair.
- `Scriptable.clearActions` (`:878–927` vs `:439–487`) — the NIDSpecial1 reticle reset, the
  `pst_flags && actionID == ClearActionsID` arm that skips the queue loop, the three `skipFlags`
  preservation forms, the "first preserved entry stops the pop" loop shape, and the
  `Interrupt()`/`ResetAttackProjectile()` vs `NoInterrupt()` tail.
- `Scriptable.processActions` (`:941–978` vs `:506–554`) — the `WaitCounter` pre-decrement, the
  stale-state ERROR (upstream's `assert` is debug-only), the `CurrentActionTicks` wrap and the four
  break conditions; the only addition is the documented `MAX_ACTIONS_PER_TICK` rule-21 cap.
- `DialogHandler` state machine — `initDialog`'s five-branch `initialState` law
  (`:132–141` vs `:97–112`), `originalTargetID` first-set-only, `LastTalker` on both sides +
  `SetCircleSize`, the `DLG_MOVE_SPEED = 75` viewport pan, `DF_IN_DIALOG | (dlg.Flags & 7 ? 0 :
DF_FREEZE_SCRIPTS)`; `endDialog`'s order (TA reset → participants → `ds/dlg = null` →
  `ToggleViewsEnabled(true)` → `GUIWORLD.DialogEnded` → `CS_DIALOG` NAND → flags 0 → viewport restore →
  `EF_PORTRAIT`); `DialogChooseInitial`'s `DF_TALKCOUNT`/`DF_INTERACT` consumption and the
  `!RULES_3ED` `Stop()`; `GetDialogOptions`' descending `idx` count, the `DialogOption` dictionary
  write, the FINAL/CONTINUE arm split and the single `reverse`; `DialogChooseTransition`'s journal
  write, `SetInterrupt(FALSE)`/`BreakInstants()`/`ACF_REALLOW_SCRIPTS`/`SetInterrupt(TRUE)` ladder, the
  `DF_POSTPONE_SCRIPTS` arm, the external-link re-target order (original → area scriptable → `interdia`
  banter → `AREA_OVERRIDE` item) and the `SetVar`-based `DLG_SPEAKER`/`DLG_TARGET` bookkeeping.
- `Journal` (`:47–131` vs `Game.cpp:1008–1129`) — `DeleteJournalEntry`'s `INVALID ⇒ clear all`,
  `DeleteJournalGroup`'s `ieByte` truncation, `AddJournalEntry`'s five-step law (same-section ⇒ false,
  `Solved && group` ⇒ `DeleteJournalGroup` then append, else modify-in-place with
  `chapter`/`gameTime`), the `CHAPTER` local read gated on `!NO_NEW_VARIABLES`, `FindJournalEntry`
  returning the **first** match, and the feedback markup `"\n[color=bcefbc]…- ​[/color][p][color=ffd4a9]…"`
  with the first-`\n` cut and the unconditional sound probe.
- `DisplayMessage` (`:95–440` vs `:30–398`) — `StrRefs.LoadTable`'s per-index `queryFieldAsStrRef(i, 0)`,
  the PST `queryField(0,1) != queryDefault()` detection and the `':'`-split `extraRefs`, `Get`'s
  `flags === -1` TNO/Annah/anyone trio and the `spec2offset` table, `GetSpeakerColor`'s
  `ST_ACTOR`/`ST_TRIGGER|PROXIMITY|TRAVEL`/default arms with the `pal16[4]` too-dark fix-up on a
  **copy**, `DisplayString`'s four-way routing (label → inventory TA → message TA → overhead), and the
  eight `Display*` variants' `SOUND`/`SPEECH`/`RESOLVE_TAGS` flag sets and `stridx > HCStrings::count`
  guards.
- `DLGImporter` — the `StatesOffset == 0x34 ⇒ v104` detection (`:24–30`), `Flags` only for v104 with
  `!FORCE_DIALOGPAUSE` otherwise, the **16 / 32 / 8 / 8** strides, `textStrRef`/`journalStrRef`
  invalidation on a missing `IE_DLG_TR_TEXT/JOURNAL`, `condition`/`actions` only under their flags,
  `Order[TriggerIndex] = stateIndex` guarded by `< StatesCount`, `GetStateTrigger`'s `(signed)-1 ⇒ 0`
  special case _and_ the absence of it in `GetTransitionTrigger`, the zero-length ⇒ null rule, and
  `GetStrings`' two passes (count-then-extract, `quotes` starting "outside", `//` comments counting as
  true() but not terminating, the `.,`/`;\r\nSetGlobal` one-byte nudges, `isspace`-only stripping and
  the trailing empty statement on a quote/comment newline).
- `InfoPoint` (all 287 lines) — the `USEPOINT_400/200` three-valued flag, `CheckTravel`'s
  `TRAP_USEPOINT != _TRAVEL_NONPC` guard, `GetCursor`, `TriggerTrap`'s `harmlessentered`, `Entered`'s
  range comparisons and the `TRAP.NPC` XOR, and `dump`'s three headings.
- `OverHeadText.setText` (`:166–200` vs `:17–60`) — the empty-text early path, the append-only-for
  actor/area `ONSCREEN_TEXT` rule with `scrollOffset = (0, maxScrollOffset = 100)`, and the
  `spaceOut && size > 2` minimum-gap arithmetic.
- `CharGen.setupHP` (`:873–956` vs `LUCommon.py:370–457`) — the `hpconbon` `GetValue(CON-1, 2)`
  index/column, the `MaxLevel = rowCount-1` clamp on **both** bounds, the exclusive `range(Low, Hi)`,
  the four-branch roll gate (`Difficulty Level >= 3`, `!Maximum HP`, `!(IsBG1 && Low == 0)`,
  `MinRoll < sides`) with the `MinRoll > 1` floor, `int(x/Divisor + 0.5)` rounding, the "at least 1 hp"
  floor, and the asymmetric `setBase(MAXHITPOINTS, base + hp)` / `setBase(HITPOINTS, stat + hp)` pair.
  `getKitRow` (`:837–856`) matches `GUICommon.py:305–326` including `(Kit & 0xc000) == 0x4000` and the
  barbarian `FindValue("UNUSABLE", Kit)` fallback.
- `LevelUp.reactivateBaseClass` (`:349–420`) — the r2202 tri-state, the `setBaseNoPCF(IE_CLASS, 0)` /
  `setBase(IE_CLASS, id)` force-PCF pair (`LevelUp.py:524–527`), the weapprof `offset` and the
  `IE_PROFICIENCYBASTARDSWORD` bias for BG1.
- `Paperdoll.js`, `Logging/{Logger,Logging}.js`, `DialogMgr.js`, `Dialog.js` — unchanged, mechanical.
- Five port cites sampled **by content** (the family the range gate cannot see):
  `Actor.cpp:1504–1521` (the clamp table), `Actor.cpp:11293–11303` (`GetBookMask`),
  `DisplayMessage.cpp:107–109` (the personalized-strref return), `Game.cpp:1029–1098`
  (`AddJournalEntry`), `CREImporter.cpp:2516–2535` (the V1 effect record) — all five say what the port
  comment claims.

---

## §6 Blind spots (ordered for wave 20)

1. **`CharGen.initActorTables` — the 600-line `Actor.cpp:1654–2305` fold** (`CharGen.js:463–560` read — `initActorTables` is at `:463` — the rest inferred). Every derived table the whole engine consumes (`clskills`, `clswpbon`,
   `hpconbon`, `luckbon`, `skilldex`, `skillrac`, `dmgtype`/`damageGradients`, `hitbonuslist`,
   `GUIBTDefaults`, `class2kits`) is built here. Wave 17 read it medium, wave 18 and 19 only the head.
   The specific limbs I would read first: `:1768–1860` (skill tables + `skillstats`), `:1900–1975`
   (`class2kits`/`clab`), `:2100–2200` (`GUIBTDefaults`/`OtherGUIButtons`), `:2205–2305` (`damage`/
   `damageGradients`/`hitbonuslist`).
2. **`CREImporter.importCreature` (`:145–450`) and the IWD2/PST halves of the reader.** The
   `readSpellbook` helper is faithful, but `importCreature`'s own limbs (`GetActorBG`'s colour loop,
   `STATE_DEAD` derivation, the `shortStrRef == -1 → longStrRef` fallback, `SanitizeCharges`, the
   `ieDword` gold roll) were only landmark-read, and the V1.2/V2.2/V9.0 layouts are refused rather than
   ported — so the writer's V2.2 arms (`PutActorIWD2`, the IWD2 spellpage offsets) have no port to
   compare and are unreachable behind `exportCreature`'s version gate (P1-class the day IWD2 lands).
3. **`DualClass.js` bodies (`:20–215`)** — only the table names were compared this wave. The
   `dualclas`/`aligns`/`abdcscrq`→`abdcdsrq` stat gates, the `IsDualSwap` index bookkeeping and the
   THAC0/saves recomputation after a swap have not been read against `GUIScripts/DualClass.py:100–560`
   since wave 17, and that file is a fold with no `.cpp` twin to diff against.
4. **`Actor.js`'s PCF _call sites_ and the casting cluster** — the 22 `pcf_` bodies are now verified,
   but the ~120 `setStat(..., 1)` / `setBase` sites that _trigger_ them, and
   `castSpell`/`castSpellPoint`/`spellCast`/`modifyProjectile`/`createProjectile`
   (`:1063–1949`, ~890 lines against `Scriptable.cpp:696–1600`), remain wave-16-era reads.
5. **`CharGen`'s PST/IWD2-only arms** — `rollAbilities`/`abilityLimits` (`:411–470`),
   `loadWMLevelMods`, `getIWD2KitIndex`, `getClabForKitRow` and the `:900–1035` kit arms.
6. **`CREImporter.putCharacter`'s `PCStats` reads** (`:755–775`) are verified for shape, but the
   `SetupSlotCounts`/`QSPCount == 9` book-type arms and the `ExtraSettings`/`SoundFolder` tail
   (`CREImporter.cpp:580–617`) have no port because V2_2/GemRB are refused — dead until IWD2, but they
   are the only place a CHR's quick-spell _book_ survives.
7. **A per-bag seam census does not exist.** W19-S3-02 survived because
   `report-unsupplied-services.mjs` is tree-wide: `getDictionary` is supplied on _some_ bag
   (`boot.js:5596`) so the name passes, even though `DisplayMessage`'s own bag has neither shape. A
   `--per-bag` mode (bag object literal ↔ the `this.services.<name>` reads of the class that
   constructor feeds) would have caught W18-S5-01, W18-S1-01 and this row. Same hole for
   `services.<name>` reads inside _free functions_ that receive the bag indirectly (`W19-S3-01`).
8. **`Core/Logging` bodies** — `Logger.js` (138) and `Logging.js` (214) were censused only; the
   oracle `Logging.cpp:80` threshold direction is quoted in `MainLogger.js:15–17` but I did not
   re-derive it.
