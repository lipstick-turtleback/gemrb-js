# S3 — Scriptable family, dialog/display/journal, DLGImporter — parity audit (wave 13)

Date: 2026-12-05 · Branch `truthfulness-sweep` · Auditor: slice S3
Oracle: `_blobs_/gemrb-master/gemrb/` (pinned `cf82209b9b668ffb3ff888dc64080214044cc304`)
Method: `grb-tmp/audit/BRIEF.md` §1–§5, `docs/engine/parity-recheck-plan.md` §2–§4.

**Depth statement up front.** Twelve of the sixteen files in this scope were read
end-to-end against their oracle twin (branch-level). `Actor.js` (11 222 lines / 297 upstream
methods) could not be read line-by-line inside one wave: it got a **complete method-level
census** (all 297 `Actor::*` definitions measured against their JS counterparts, body-size
ratio computed — `grb-tmp/audit/s3/ratio-census.mjs`), a **complete cite check**
(`grb-tmp/audit/s3/cite-name-check.mjs`), and **branch-level deep reads** of the stat
system, `Damage`, `Heal`, `GetToHit`/`GetTHAbilityBonus`, `GetArmorSkillPenalty`, `SetMap`,
`ResetStats`, `Update`/`TickScripting`/`ExecuteScript`, `NewStat`/`NewBase` and the
constructor. Its remaining ~250 methods are marked `mechanical only` in the coverage table —
that is a real, stated gap, not a clean verdict.

---

## 1. Inventory

### 1.1 JS file ↔ oracle counterpart

| JS file (`packages/engine/src`)      | LOC   | Oracle counterpart                                                                            | Oracle LOC   | Manifest                                          | Depth                                     |
| ------------------------------------ | ----- | --------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------- | ----------------------------------------- |
| `core/Scriptable/Actor.js`           | 11222 | `core/Scriptable/Actor.cpp` + `.h`                                                            | 11904 / 1115 | done `verified` 100% **and** active `partial` 68% | census + partial deep read                |
| `core/Scriptable/Scriptable.js`      | 1897  | `core/Scriptable/Scriptable.cpp` + `.h`                                                       | 1687 / 420   | active `partial` 97–98%                           | deep (base contract, flags, action queue) |
| `core/Scriptable/Movable.js`         | 832   | `core/Scriptable/Movable.cpp` + `.h`                                                          | 993 / 202    | active `partial` 95%                              | deep                                      |
| `core/Scriptable/Door.js`            | 469   | `core/Scriptable/Door.cpp` + `.h`                                                             | 388 / 120    | active `partial` 75–80%                           | deep                                      |
| `core/Scriptable/Container.js`       | 211   | `core/Scriptable/Container.cpp` + `.h`                                                        | 180 / 65     | active `partial` 82–85%                           | deep                                      |
| `core/Scriptable/InfoPoint.js`       | 266   | `core/Scriptable/InfoPoint.cpp` + `.h`                                                        | 260 / 49     | active `partial` 90%                              | deep                                      |
| `core/Scriptable/Highlightable.js`   | 441   | `core/Scriptable/Highlightable.cpp` + `.h`                                                    | 319 / 63     | active `partial` 87–90%                           | deep                                      |
| `core/Scriptable/CombatInfo.js`      | 346   | `core/Scriptable/CombatInfo.cpp` + `.h`                                                       | 325 / 120    | done `verified` 100%                              | deep                                      |
| `core/Scriptable/PCStatStruct.js`    | 389   | `core/Scriptable/PCStatStruct.cpp` + `.h`                                                     | 274 / 167    | done `verified` 100%                              | deep                                      |
| `core/Scriptable/Selectable.js`      | 125   | `core/Scriptable/Selectable.cpp` + `.h`                                                       | 118 / 44     | done `verified` 100%                              | deep                                      |
| `core/Scriptable/OverHeadText.js`    | 269   | `core/Scriptable/OverHeadText.cpp` + `.h`                                                     | 199 / 49     | done `verified` 100%                              | deep                                      |
| `core/Scriptable/TileObject.js`      | 42    | `core/Scriptable/TileObject.cpp` + `.h`                                                       | 37 / 37      | done `verified` 100%                              | deep                                      |
| `core/DialogHandler.js`              | 516   | `core/DialogHandler.cpp` + `.h`                                                               | 519 / 61     | done `verified` 100%                              | deep                                      |
| `core/DisplayMessage.js`             | 430   | `core/DisplayMessage.cpp` + `.h`                                                              | 402 / 141    | done `verified` 100%                              | deep                                      |
| `core/Journal.js`                    | 145   | **no `Journal.cpp`** — the journal lives in `core/Game.cpp:1009–1127` + `core/Game.h:109–129` | —            | **no manifest entry**                             | deep                                      |
| `plugins/DLGImporter/DLGImporter.js` | 435   | `plugins/DLGImporter/DLGImporter.cpp` + `.h`                                                  | 249 / 40     | done `verified` 100%                              | deep                                      |

### 1.2 Files with no counterpart

- **Oracle file with no JS counterpart:** none. Every file listed in the task brief has a
  JS twin. `core/Scriptable/PCStatStruct.h` has no `.cpp` partner listed in the task but does
  exist (`PCStatStruct.cpp`, 274 lines) and _is_ ported — verified.
- **JS file with no oracle file:** `core/Journal.js`. Its behaviour is a legitimate fold of
  `Game::AddJournalEntry` / `DeleteJournalEntry` / `DeleteJournalGroup` / `GetJournalCount` /
  `FindJournalEntry` / `GetJournalEntry` (`Game.cpp:1009–1127`). The fold is stated in its
  header comment (`Journal.js:10`, "Journal state from GemRB core/Game.cpp:1009–1127"). It is
  **not** a host seam and not an invented module — but it has **no manifest entry at all**
  (finding S3-10).
- **Invented API (JS export with no upstream counterpart):** `Journal.addJournalEntry`'s sixth
  parameter `entryChapter` (**S3-16**). The three `svc()` service bags
  (`Scriptable.js:340`, `Movable.js:818`, `Actor.js:2884`) are the documented DI seam standing in
  for the `core->` globals and are not findings.

### 1.3 Method census (mechanical, whole scope)

Script: `grb-tmp/audit/s3/ratio-census.mjs` (brace-matched C++ definitions → JS method bodies,
plus an orphan list of JS methods with no upstream name). Summary of truly-unmatched upstream
methods after discounting renames and private helpers:

| Oracle file                                                                                                                     | upstream defs     | truly absent in JS                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Actor.cpp`                                                                                                                     | 297               | none truly absent. `RemoveRangerHood` / `RemovePaladinHood` are `GameScript::`, not `Actor::` (folded into `ActionLinks.js`, called from the JS `pcf_reputation` at `Actor.js:10995–10996`); `GetMagicSlot@9356` is a **false positive** — the census attributed `Inventory::GetMagicSlot()` (a call inside `Actor::GetQuickSlot`) to `Actor`; it lives at `core/Inventory.js:354`. `Actor::Actor` is the JS `constructor` |
| `Scriptable.cpp`                                                                                                                | 65                | `ExecuteAction` → JS `GameScript.executeAction` (`GameScript.js:457`), correct fold                                                                                                                                                                                                                                                                                                                                        |
| `Movable.cpp`                                                                                                                   | 31                | `CancelPath`, `IsOutOfTheWayOf`, `FindBumpSpot`, `AdvancePastReachedStep`, `TrimStaleLeadingSteps` → all present as `#private` helpers (`Movable.js:352,614,559,563`)                                                                                                                                                                                                                                                      |
| `Door.cpp` / `Container.cpp` / `InfoPoint.cpp` / `Highlightable.cpp` / `Selectable.cpp` / `OverHeadText.cpp` / `TileObject.cpp` | 26/13/12/12/9/6/3 | constructors only → JS `constructor`                                                                                                                                                                                                                                                                                                                                                                                       |
| `CombatInfo.cpp`                                                                                                                | 23                | `ArmorClass::dump`, `ToHitStats::dump` (**S3-11**)                                                                                                                                                                                                                                                                                                                                                                         |
| `DialogHandler.cpp`                                                                                                             | 14                | `DialogChooseInitial`/`DialogChooseTransition`/`UpdateJournalForTransition`/`GetLocalActorByGlobalID` → `#chooseInitial`/`#chooseTransition`/`#updateJournal`/`#getLocalActor`                                                                                                                                                                                                                                             |
| `DisplayMessage.cpp`                                                                                                            | 21                | constructor + the overload set → `constructor` + `displayString*`                                                                                                                                                                                                                                                                                                                                                          |
| `DLGImporter.cpp`                                                                                                               | 9                 | all present as free functions: `Import`→`parseDlg`, `GetDialog`+`GetDialogState`+`GetTransitions`→`importDialog`, `GetTransition`→inline in `parseDlg`, `GetCondition`→`getCondition`, `GetStateTrigger`/`GetTransitionTrigger`→`readTriggerText`, `GetAction`→inline                                                                                                                                                      |

Explicitly ignored as pure C++ plumbing (one statement, as the brief allows): destructors,
`operator=`, the handful of `GetRef`-style one-line accessors already covered by JS getters.

---

## 2. Findings

Kind vocabulary and severities per `BRIEF.md`. Every row was verified by reading the cited
oracle line(s) in this session; nothing is inferred from a JS comment.

### S3-01 · P0 · BUG — `DisplayMessage.displayStringRef` never resolves a `GUIColors` index, so `format()` calls `color.packed()` on a number

- **Port location:** `packages/engine/src/core/DisplayMessage.js:314–317` (`displayStringRef`),
  failing inside `displayString` at `:270` (`format(color, text)`) → `:79`
  (`hex = (color) => color.packed()…`).
- **Oracle:** `core/DisplayMessage.cpp:194–198`
  ```cpp
  void DisplayMessage::DisplayString(ieStrRef stridx, GUIColors color, STRING_FLAGS flags) const
  {
      if (stridx == ieStrRef::INVALID) return;
      DisplayString(core::GetString(stridx, flags), GetColor(color), nullptr);   // :197
  }
  ```
  The `GUIColors` → `Color` conversion at `:197` has no JS counterpart.
- **Finding.** `displayStringName` has the overload guard
  (`DisplayMessage.js:270 → :266`: `if (typeof color === "number") return this.displayStringName(text, this.getColor(color), speaker)`),
  but `displayStringRef` passes `color` straight into `displayString(text, color, null)`. When
  any MsgSys sink resolves (`getMessageLabel` visible, or `getMessageTextArea(1)`, or
  `getMessageTextArea(0)`), `displayString` evaluates `format(color, text)` →
  `hex(number)` → `(9).packed` is `undefined` → **`TypeError: color.packed is not a function`**.
- **Evidence of reachability (all pass a numeric `GUIColors`):**
  `core/GameScript/ActionLinks.js:354` (`GUIColors.WHITE`), `ActionLinks.js:468`
  (`GUIColors.LIGHTGREY`), `boot.js:5814` (`displayString: (ref, color) => displaymsg.displayStringRef(ref, color)`),
  `boot.js:5427` (`STRING_FLAGS.SOUND`).
- **Evidence of uncaughtness:** `GameScript.executeAction` (`GameScript.js:457`) has no
  try/catch, `Scriptable.processActions` (`Scriptable.js:876`) has none, `Map.updateScripts`
  (`Map.js:767`) has none — the throw unwinds the whole frame.
- **Evidence of reachability on the default BG2:EE path:** `boot.js:3280`
  `getMessageTextArea: (which = 0) => asControl("MsgSys", which, TextArea)` — with the stock
  CHU message window loaded, `getMessageTextArea(0)` is a real `TextArea`, so the third branch
  of `displayString` (`DisplayMessage.js:295–299`) is taken.
- **Why no test caught it:** every test that touches the seam injects a _stub_ `displaymsg`
  (`packages/engine/test/rest-interrupt.test.js:65`:
  `displaymsg: { displayStringRef: (ref) => trace.push(...) }`), so the real
  `DisplayMessage.displayStringRef` is never exercised with a numeric colour (**S3-15**).
- **Reproduced mechanically** with the exact expressions from `DisplayMessage.js:79`/`:84`
  (`node --max-old-space-size=1024 -e '…format(13,"x")…'`):
  `THROWS: TypeError color.packed is not a function`.
- **Precondition, stated precisely.** The throw needs one MsgSys sink to resolve: a visible
  `Label` (`getMessageLabel`), a visible `getMessageTextArea(1)`, or a non-null
  `getMessageTextArea(0)`. `DisplayMessage.js:256–262` documents that the interim host may have
  none of them, in which case the call falls through to `target.overHead.setText(text)` (colour
  unused, so no crash — but the `services.displayMessage?.(text, color, target)` observation at
  `:301` then hands the host a **number where the seam's contract is a `Color`**). With the stock
  CHU `MsgSys` window loaded — the declared BG2:EE target and what `boot.js:3280` wires — the
  third branch is taken and the throw is unconditional.
- **Suggested fix:** mirror the `displayStringName` overload —
  `displayStringRef(stridx, color, flags = 0) { … this.displayString(text, typeof color === "number" ? this.getColor(color) : color, null); }` —
  and add a unit test that drives the real `DisplayMessage` with a `getMessageTextArea` stub
  and asserts the emitted markup carries `colors.2da`'s colour, not a throw.
- **Confidence:** high (the mechanism is proven; the _frequency_ depends on whether the running
  host mounts MsgSys — a coordinator can lower the severity to P1 if the interim host does not).

### S3-02 · P2 · MISSING-FEATURE — `Actor::SetMap`'s first-area block drops `ApplyFeats()` and `ApplyExtraSettings()`; the JS comment asserts a `third` gate that upstream does not have

- **Port location:** `packages/engine/src/core/Scriptable/Actor.js:3242–3256`
  (`setMap`, the `if (effinit)` block). Comment at `:3245`:
  `// ApplyFeats/ApplyExtraSettings are IWD2-only (this.third) — skipped on BG2.`
- **Oracle:** `core/Scriptable/Actor.cpp:5080–5136`, first-area block `:5101–5104`:
  ```cpp
  if (InternalFlags & IF_GOTAREA) return;
  InternalFlags |= IF_GOTAREA;
  ApplyFeats();          // :5105
  ApplyExtraSettings();  // :5107
  ```
  Neither `ApplyFeats` (`Actor.cpp:6213–6223`) nor `ApplyExtraSettings` (`Actor.cpp:6225–6235`)
  contains a `third` / `HasFeature` guard.
- **Finding.** The two calls are simply absent. Both JS methods exist and are wired
  (`Actor.js:5058 applyExtraSettings`, `:5071 applyFeats`), and both have other callers
  (`Actor.js:9365` from `setFeatValue`, `plugins/GUIScript/GUIScript.js:257`), so this is not
  an invented dead branch — it is a missing _call site_. BG2 impact is nil today
  (`GUIScripts/LUCommon.js:333 applyFeats` is a documented no-op; `mdfeats.2da` is IWD2-only,
  so `featSpells` is empty), which is why it survived; on IWD2:EE — the declared next target —
  `ApplyFeats` applies the scripted-feat innates on first area entry and would now never run.
- **Also stale:** the comment's claim that the calls are `this.third`-gated is wrong about the
  oracle (rule 1 violation: an uncited/incorrect behavioural claim). No log accompanies the
  omission (rule 12).
- **Suggested fix:** call `this.applyFeats(); this.applyExtraSettings();` in the effinit block
  after `InternalFlags |= IF.GOTAREA`, exactly as `Actor.cpp:5105–5107`; correct or delete the
  comment.
- **Confidence:** high.

### S3-03 · P2 · STALE — 27 cites in `Actor.js` (lines 1437–2541) point at the wrong `Actor.cpp` limbs

- **Port location:** `packages/engine/src/core/Scriptable/Actor.js`, doc comments at
  `:1437, :1531, :1652, :1753, :1762, :1772, :1782, :1788, :1870, :1884, :1890, :1919, :1929,
:2145, :2151, :2340, :2349, :2418, :2434, :2466, :2482, :2488, :2501, :2507, :2512, :2530,
:2541`.
- **Evidence:** `node --max-old-space-size=1024 grb-tmp/audit/s3/cite-name-check.mjs` — for each
  cite of the form `Name (Actor.cpp:N–M)` it checks whether the C++ definition named `Name`
  actually spans `N..M`. All 27 fail. Spot-verified by hand:
  - `Actor.js:1753` `GetHighestLevel (Actor.cpp:2469–2477)` — `Actor.cpp:2469` is inside
    `Actor::PlayDamageAnimation`'s `switch (type)` (`case 4/5/6 //fire`); the real
    `Actor::GetHighestLevel` is `Actor.cpp:10803–10813`.
  - `Actor.js:2541` `GetAnims (Actor.cpp:2740–2743)` — the real `Actor::GetAnims` is
    `Actor.cpp:435–438`.
  - `Actor.js:2418` `GetMaxEncumbrance (Actor.cpp:2609–2621)` — real `:10368–10379`.
  - `Actor.js:2349` `GetRacialEnemyBonus (Actor.cpp:2536–2560)` — real `:10984–11007`.
  - `Actor.js:1884` `GetCasterLevel (Actor.cpp:2558–2562)` — real `:5296–5300`.
- **Impact.** `check-oracle-cites.mjs` cannot catch this (the ranges are all in-bounds), so the
  project's own cite gate reports clean while 27 rule-1 cites are wrong. Anyone using these
  comments to re-derive a law lands in the wrong function.
- **Suggested fix:** regenerate the block from the current oracle line numbers (the
  `ratio-census.mjs` output prints `cpp:start-end` for every method and can be used to repair
  them mechanically).
- **Confidence:** high.

### S3-04 · P3 · STALE — `Actor.js` carries two consecutive doc comments for `forceScriptCheck`, the second stale and stamped "verified"

- **Port location:** `Actor.js:1436–1437`
  ```js
  /** ForceScriptCheck (Actor.cpp:8390–8400). Counts queue checks against the actor's ticks. */
  /** ForceScriptCheck (Actor.cpp:10626–10636) — verified, unit-tested (r1604-actor-scriptcheck-feedback.test.js). */
  ```
- **Oracle:** `Actor::ForceScriptCheck` is `Actor.cpp:8390–8400`. `Actor.cpp:10626` is inside
  `Actor::CreateDerivedStatsBG` (`:10586–10647`), specifically the `BaseStats[IE_LEVEL3] += 12`
  block.
- **Finding.** A duplicated comment where the _second_ one is both wrong and carries a
  "verified, unit-tested" claim. The first line is right; the pair is a hygiene defect that
  actively misleads (the stale one looks authoritative because it names a test).
- **Suggested fix:** delete `Actor.js:1437`.
- **Confidence:** high.

### S3-05 · P2 · STALE — all eight `DisplayMessage.cpp` cites in `DisplayMessage.js` are shifted by 4–14 lines

- **Port location:** `DisplayMessage.js:193, 198, 237, 319, 336, 348, 360, 391`.
- **Evidence (actual ranges from `cite-name-check.mjs`, hand-verified against the file):**

  | JS line | cite                                                           | actual                                                    |
  | ------- | -------------------------------------------------------------- | --------------------------------------------------------- |
  | 193     | `GetColorName at DisplayMessage.cpp:239–246`                   | `:248–255`                                                |
  | 198     | `GetColor at DisplayMessage.cpp:248–251`                       | `:257–260`                                                |
  | 237     | `DisplayMarkupString at DisplayMessage.cpp:133–138`            | `:139–144` (`:133` is `DisplayMessage::DisplayMessage()`) |
  | 319     | `DisplayConstantString at DisplayMessage.cpp:186–192`          | `:194–199`                                                |
  | 336     | `DisplayConstantStringName at DisplayMessage.cpp:292–299`      | `:302–309`                                                |
  | 348     | `DisplayConstantStringNameValue at DisplayMessage.cpp:305–312` | `:319–325`                                                |
  | 360     | `DisplayConstantStringAction at DisplayMessage.cpp:314–325`    | `:329–341`                                                |
  | 391     | `EnableRollFeedback at DisplayMessage.cpp:18–21`               | `:32–35`                                                  |

- **Suggested fix:** re-anchor the block (the same script regenerates them).
- **Confidence:** high.

### S3-06 · P3 · STALE — `OverHeadText.js` cites `FixPos`/`GetHeightOffset` twelve lines past their real positions

- **Port location:** `OverHeadText.js:235` (`FixPos (OverHeadText.cpp:101–104)`),
  `OverHeadText.js:240` (`GetHeightOffset (OverHeadText.cpp:106–114)`).
- **Oracle:** `void OverHeadText::FixPos(...)` is `OverHeadText.cpp:89–92`;
  `int OverHeadText::GetHeightOffset() const` is `:94–102`. `:101` is the `return offset;`
  line of `GetHeightOffset`; `:104` is `void OverHeadText::Draw()`.
- **Note.** The adjacent `Draw (OverHeadText.cpp:104–127)` cite at `:245` starts at the correct
  line, so the two neighbours are individually wrong — a hand-edit drift, not a whole-file shift.
- **Confidence:** high.

### S3-07 · P3 · STALE — `Scriptable.js:642` cites `LeftDialog` at `Scriptable.cpp:1338–1341`, the real position is `:577–580`

- **Port location:** `packages/engine/src/core/Scriptable/Scriptable.js:642`.
- **Oracle:** `Scriptable.cpp:577` is `void Scriptable::LeftDialog()`. `Scriptable.cpp:1338` is
  inside `Scriptable::CastSpell` (`:1301–1340`).
- **Confidence:** high.

### S3-08 · P3 · STALE — `DLGImporter.js` cites the signature check at line 92, it is line 18

- **Port location:** `packages/engine/src/plugins/DLGImporter/DLGImporter.js:79`
  (`// strnicmp comparison (DLGImporter.cpp:92).`)
- **Oracle:** `plugins/DLGImporter/DLGImporter.cpp:18`:
  `if (strnicmp(Signature, "DLG V1.0", 8) != 0) {`. Line 92 is inside `GetTransitions`.
- **Confidence:** high.

### S3-09 · P2 · STALE — the manifest claims `Actor.js` is simultaneously `partial 68%` (active) and `verified 100%` (done)

- **Port location:** `port-manifest.json` entry `target: packages/engine/src/core/Scriptable/Actor.js, kind: port, wave: 2, status: partial, round: 569, portPercent: 68`;
  `port-manifest.done.json` entry for the same target: `status: verified, round: 1604, functions: 295, portPercent: 100`
  (plus four further `done` rows for the same file: rounds 1284, 1477, 1481).
- **Finding.** The split ledger keeps two contradictory status rows for the largest file in the
  scope. `Actor.js`'s own generated header repeats the contradiction verbatim
  (`Actor.js:4`: `// Readiness: 100% (verified) / 68% (partial)`). Either the `partial` row is a
  leftovers entry that `scripts/manifest-io.mjs` should have merged away, or the file is not
  verified. As it stands, `docs/engine/port-status.md` (generated from these files) cannot be
  trusted for this file.
- **Suggested fix:** reconcile the two rows in the source ledger, then regenerate the report.
- **Confidence:** medium (I verified the two entries exist and contradict; I did not decide which
  is right — that is the coordinator's ledger call per rule 20).

### S3-10 · P2 · STALE — `core/Journal.js` has no manifest entry in any of the three ledger files

- **Port location:** `packages/engine/src/core/Journal.js` (145 lines, `new Journal(...)` at
  `core/Game.js:210` and `core/GameScript/GameScript.js:260`).
- **Evidence:** a walk of `port-manifest.json`, `port-manifest.unverified.json`,
  `port-manifest.done.json` for `target`/`source` values ending in `/Journal.js` returns nothing;
  every other file in this slice has at least one entry.
- **Finding.** A live, imported engine module with no ledger row — `port-status.md` under-counts
  the port. Rule 7 requires one entry per L1 module.
- **Suggested fix:** add a `kind: port`, `source: core/Game.cpp` (journal section, 1009–1127)
  entry, `target: packages/engine/src/core/Journal.js`.
- **Confidence:** high.

### S3-11 · P3 · MISSING-METHOD — `ArmorClass::dump` and `ToHitStats::dump` are not ported

- **Port location:** `packages/engine/src/core/Scriptable/CombatInfo.js` (class `ArmorClass`
  ends at `:210`, `ToHitStats` ends at `:346`; neither has `dump`).
- **Oracle:** `core/Scriptable/CombatInfo.cpp:172–182` (`ArmorClass::dump`, formats TOTAL /
  Natural / Generic / Deflection / Armor / Shield / Dexterity / Wisdom then `Log(DEBUG, …)`),
  `:312–322` (`ToHitStats::dump`).
- **Finding.** Both are debug-census helpers reached from `Actor::dump` chains upstream. No
  gameplay effect; the port's `Actor.dump()` therefore silently loses the AC/ToHit breakdown.
  Severity kept low (P3) because they are `Log(DEBUG)`-only.
- **Suggested fix:** port both (≈11 lines each) and append them to `Actor.dump()`.
- **Confidence:** high.

### S3-12 · P3 · SILENT-FAILURE — `PCStatsStruct.initQuickSlot`'s default arm dropped upstream's `Log(DEBUG)` and kept only a comment

- **Port location:** `packages/engine/src/core/Scriptable/PCStatStruct.js:180`
  (`default: break; // Log(DEBUG) upstream`).
- **Oracle:** `core/Scriptable/PCStatStruct.cpp:118–119`
  `default: Log(DEBUG, "PCSS", "InitQuickSlot: unknown which/slot {}/{}\", which, slot);`.
- **Finding.** Rule 12 requires a log for every refusal/unknown arm; a `// Log(… ) upstream`
  comment is not a log line, and the comment also has no `PCStatStruct.cpp:NN` cite (rule 1).
  `which` values above `ACT_QSLOT5`/outside the IWD2 block silently do nothing.
- **Suggested fix:** emit `Log(LogLevel.DEBUG, "PCSS", "InitQuickSlot: unknown which/slot {}/{}", which, slot)`
  and cite `PCStatStruct.cpp:118`.
- **Confidence:** high.

### S3-13 · P3 · DEVIATION-UNDOCUMENTED — `PCStatsStruct.getSlotAndIndex`'s invalid-slot arm logs and then returns `undefined` values where upstream is `[[noreturn]]`

- **Port location:** `packages/engine/src/core/Scriptable/PCStatStruct.js:236–245`
  (`error("Core", "Unknown Quickslot accessed '{}'.", which);` then falls through to
  `return { slot: this.QuickItemSlots[idx], headerindex: this.QuickItemHeaders[idx] };` with
  `idx` still `undefined`).
- **Oracle:** `PCStatStruct.cpp:151–152` — `default: error("Core", "Unknown Quickslot accessed '{}'.", which);`.
  `error()` is `[[noreturn]]` (see the JS's own note at `PCStatStruct.js:239–242` citing
  `Logging.h:39–43`), so the C++ never reaches `slot = QuickItemSlots[idx];`.
- **Finding.** The JS logs (good) but then indexes `QuickItemSlots[undefined]` → `undefined`
  for both out-values, and the caller stores `undefined` into an inventory slot number. The
  code comment explains _what upstream does_ but not _what the port does instead_ (rule 1/§3
  "every ⚠️ has its reason in the code comment"). A `return { slot: 0xffff, headerindex: 0xffff }`
  after the log would be the faithful non-exiting stand-in.
- **Confidence:** high.

### S3-15 · P3 · TEST-GAP — the message-window display path is never exercised against the real `DisplayMessage`

- **Port location:** `packages/engine/test/rest-interrupt.test.js:65`,
  `test/r1477-displayat.test.js`, `test/save-writing.test.js` — all inject a stub
  `displaymsg: { displayStringRef: (ref) => … }`.
- **Finding.** No unit test constructs a real `DisplayMessage` with a `getMessageTextArea`
  returning a truthy control and then calls `displayStringRef` / `displayString` /
  `displayNameRef`. That is exactly the hole S3-01 lives in. Per rule 8 ("every ported piece of
  GemRB functionality gets a unit test pinning its behavior") the `DisplayString(GUIColors)`
  overload is unpinned.
- **Suggested fix:** add `packages/engine/test/display-message-colors.test.js` that asserts
  `displayStringRef(ref, GUIColors.GOLD, 2)` emits `[p][color=<colors.2da row 13>]…[/color][/p]`.
- **Confidence:** high.

### S3-16 · P3 · DEVIATION-UNDOCUMENTED — `Journal.addJournalEntry` grew a sixth `entryChapter` parameter that upstream does not have

- **Port location:** `packages/engine/src/core/Journal.js:86`
  ```js
  addJournalEntry(strRef, section, group, feedback = ieStrRef.INVALID, entryChapter = null) {
  ```
  used at `:95–97`:
  `const chapter = this.hasFeature(GFFlags.NO_NEW_VARIABLES) ? 0 : (entryChapter ?? this.game.locals?.find("CHAPTER")?.value ?? 0) & 0xff;`
- **Oracle:** `core/Game.cpp:1029` —
  `bool Game::AddJournalEntry(ieStrRef strRef, JournalSection section, ieByte group, ieStrRef feedback)`.
  Four parameters. The chapter is always `GetGlobal("CHAPTER", 0)` (`:1051`, `:1060`).
- **Finding.** An extra parameter with no upstream counterpart and no explanatory comment
  (rule 1: an intentional override needs its reason in the same comment; §3 requires every
  DEVIATION to be registered). It is harmless when `null` (the default) because it falls through
  to the same `locals.CHAPTER` lookup, but it invents a second, unchecked chapter source that a
  future caller can set incorrectly and that no upstream behaviour sanctions.
- **Suggested fix:** delete the parameter, keep the `hasFeature(NO_NEW_VARIABLES) ? 0 : locals.CHAPTER`
  expression, or add a one-line comment naming the caller that needs the override and register
  the deviation in `docs/engine/decisions.md`.
- **Confidence:** high.

---

## 3. Coverage table

`deep` = every function read against the oracle at branch level; `census` = all upstream
definitions enumerated and matched, bodies measured, but not all read; `mechanical` = census +
cite check only.

| File                                 | Verdict                          | Deepest check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/Scriptable/PCStatStruct.js`    | 🟡 (S3-12, S3-13)                | **deep** — all 11 methods vs `PCStatStruct.cpp`/`.h`; the `std::array<T,N>{v}` first-element quirk, the `ieWordSigned` `GetHeaderForSlot` sign extension, the never-reassigned `mincnt` favourite quirk and the `0xffff` saturation all verified correct                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `core/Scriptable/Selectable.js`      | ✅ PARITY                        | **deep** — all 9 methods; `IsOverCircle` half-open `<=/-` bounds, `Select` 0x80 guard, `SetCircle` over-colour halving, `CircleSize2Radius` =3 floor all match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `core/Scriptable/TileObject.js`      | ✅ PARITY                        | **deep** — 3 methods; `tiles` arrays are `unsigned short*` upstream, GC replaces the `free()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `core/Scriptable/OverHeadText.js`    | 🟡 (S3-06)                       | **deep** — `SetText` (`spaceOut`, `maxScrollOffset`, minGap `ticksPerSec/defaultTicksPerSec`), `Display` (slot-0 reserve, splice), `Draw` (erase-and-step-back) all match; only the two cites are stale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `core/Scriptable/Highlightable.js`   | ✅ PARITY                        | **deep** — all 12 methods, incl. `TriggerTrap`'s `muck`/`RULES_3ED` branch, `TryUnlock`'s bag search, `TryPickLock`'s ×7/`*7` + `dexmod` roll, `TryDisarm`'s `/7+10` DC, `DetectTrap`'s `100`/`256` clamp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `core/Scriptable/CombatInfo.js`      | 🟡 (S3-11)                       | **deep** — `SetBonusInternal` 3ed cancel-out branch (incl. `(current<0) ^ (bonus<0)` → `(a<0) !== (b<0)` precedence), `RefreshTotal`, `HandleFxBonus`, `GetTotalForAttackNum` all match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `core/Scriptable/Container.js`       | ✅ PARITY                        | **deep** — 13 methods; `CONT_DISABLED = 32\|128`, `RemoveItem`/`AddItem` pile-refresh gates, `RefreshGroundIcons` clear-then-fill loop, `Draw`'s palette-entry-1 save/copy/restore all match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `core/Scriptable/Door.js`            | ✅ PARITY                        | **deep** — 26 methods; `DOOR_*` mask block, `IsOpen` REVERSE_DOOR inversion, `ToggleTiles` `State == !REVERSE_DOOR`, `UpdateDoor` `pmdflags`, `BlockedOpen` DNJ_JUMP stamping, `GetCursor` secret-door hiding all match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `core/Scriptable/InfoPoint.js`       | ✅ PARITY                        | **deep** — 12 methods; `Entered`'s 4-corner/`TrapLaunch`/`TalkPos`/`UsePoint` fallbacks, `(Flags & TRAP_NPC) ^ IsInExtendedParty`, `CheckTravel`'s 5 CT returns, `GetCursor` all match                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `core/Scriptable/Movable.js`         | ✅ PARITY                        | **deep** — `DoStep` (lookahead clamp on the last leg, near-goal abandon, wall probe on the real sub-pixel point, bump/backoff), `WalkTo` rate limit → PathSearchFailed one-shot, `OnPathCalculated` (samePath, AddWaypoint, RunAway), `#trimStaleLeadingSteps` dot-product, `bumpAway`/`#findBumpSpot`/`#isOutOfTheWayOf`, `bumpBack` `circleSize*32` limit, `clearPath`, `randomWalk`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `core/Scriptable/Scriptable.js`      | 🟡 (S3-07)                       | **deep** — `SF/TRAP/IF/CT/SCR` bit blocks diffed one-by-one against `Scriptable.h:42–106` (**exact**), `Update`, `TickScripting` (4-corner explored probe, hibernate gate), `ExecuteScript` head, `AddAction`/`AddActionInFront`/`ClearActions` (incl. the upstream `front()`-never-advances quirk, faithfully kept and documented), `ProcessActions` (+ the port's `MAX_ACTIONS_PER_TICK` bound, documented), `InMove`, `TimerActive`/`TimerExpired`                                                                                                                                                                                                                                                                                                                                                                                                             |
| `core/Scriptable/Actor.js`           | 🟡 (S3-02, S3-03, S3-04, S3-09)  | **census + targeted deep** — full 297-method census; deep: constructor/stat init, `getStat`/`getSafeStat`/`clampStat`/`setStat`/`getBase`/`setBase`/`setBaseNoPCF`/`setBaseBit` (incl. `setBaseNoPCF` correctly _lacking_ the `<0` guard the others have), `newStat`/`newBase` (`Math.imul`+`>>>0` wrap laws), `heal`, `damage` (every branch incl. `MOD_ABSOLUTE`/`PERCENT`, Eye of the Mage, Mirror Image, difficulty mod keyed on the **hitter**, Tortoise Shell, chunky/`123456`, stun-sleep, cap/drain block, morale 50/25 thresholds, `fx_sleep_ref` = `"State:Helpless"` ✓), `getToHit`, `getTHAbilityBonus`, `getArmorSkillPenalty(Parts)`, `setMap`, `resetStats`, `getAbilityBonus`, `getSubRace`, `getCGGender`, `getBaseCasterLevel`, `getHighestLevel`, `update`, `tickScripting`, `executeScript` head. **Remaining ~250 methods: mechanical only** |
| `core/DialogHandler.js`              | ✅ PARITY                        | **deep** — all 14 methods vs `DialogHandler.cpp`; `initDialog` initial-state rule (`originalTargetID == targetID` re-derivation), `GetDialogOptions` descending scan + single `reverse()`, `DialogChooseTransition` (`SetInterrupt(FALSE)`/`BreakInstants()`/`ACF_REALLOW_SCRIPTS` on the last action/`SetInterrupt(TRUE)`, `DF_POSTPONE_SCRIPTS` on final+actions), the four-step external-target redirect (original → area-by-dialog → `interdia` banter → `GetItemByDialog`), `SetVar` dictionary side effects, `DF_*` values diffed against `GameControlDefs.h:9–17` (**exact**)                                                                                                                                                                                                                                                                              |
| `core/DisplayMessage.js`             | 🔴 (S3-01) + 🟡 (S3-05)          | **deep** — `StrRefs::LoadTable`/`Get` (PST `spec2offset` table, flags −1/1/2 arms, Ignus fallback 6), every `DisplayConstantString*` family member, `GetSpeakerColor` (palette 4, the `<75` dark-horizon workaround), `DisplayString`'s 4-way sink routing, `DisplayMsgAtLocation`/`Centred`, `GetAllColors`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `core/Journal.js`                    | ✅ PARITY (S3-10 is ledger-only) | **deep** — `AddJournalEntry` (same-section early false; Solved+group → `DeleteJournalGroup` then append; otherwise mutate + return true; feedback string build incl. `\n[color=bcefbc]`/`ffd4a9`, first-`\n` cut, `FT_MISC`+`ONSCREEN_TEXT` split, base-string sound), `DeleteJournalEntry` (INVALID clears all), `DeleteJournalGroup`, `GetJournalCount`/`FindJournalEntry`/`GetJournalEntry` — all match `Game.cpp:1009–1127`                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `plugins/DLGImporter/DLGImporter.js` | 🟡 (S3-08)                       | **deep** — header/state(16 B)/transition(32 B)/text-table(8 B) layouts verified field-by-field against `DLGImporter.cpp:14–220`; `StatesOffset === 0x34` version quirk, `FORCE_DIALOGPAUSE` inversion for v100, `(signed)index == -1 → 0` for state triggers, `TR_TEXT`/`TR_JOURNAL` invalid-ation, `Order[TriggerIndex]` zero-fill + `< StatesCount` guard, `GetActionLength` (incl. the "quotes start balanced" polarity), `GetStrings` two-pass count/extract, `ReadRTrimString` NUL+rtrim semantics — **all match**. One cite stale                                                                                                                                                                                                                                                                                                                           |

---

## 4. Verified clean (checked this wave, do not re-derive blindly)

- `Scriptable.h:42–106` bit blocks (`SCR_*`, `PORTAL_*`, `TRAP_*`, `TRAVEL_PARTY`,
  `_TRAVEL_NONPC`, `_TRAP_USEPOINT`, `INFO_DOOR`, `IF_*`, `CT_*`) — `Scriptable.js:49–127`
  matches **bit for bit**. `DF_*` in `GameControlDefs.js:17–25` vs `GameControlDefs.h:9–17` —
  exact. `IE_DLG_*` in `DLGImporter.js:176–186` vs `Dialog.h:17–30` — exact.
  `IE_CURSOR_*` values used by `Door.js`/`Container.js`/`InfoPoint.js` — exact.
- `PCStatStruct` `std::array<T,N> a{v}` first-element-only initialisation quirk — reproduced
  (`PCStatStruct.js:117–123`) and load-bearing (`Actor.cpp:5770`).
- `RegisterFavorite`'s never-reassigned `mincnt` (so `minpos` is the _last_ slot under the bound)
  — reproduced with its own comment (`PCStatStruct.js:352–363`); `ieWordSigned` sign extension
  in `getHeaderForSlot` — reproduced.
- `Movable.doStep`'s float32 discipline (`Math.fround` on every step operand) and the
  `pos + stepFraction` sub-pixel aim — matches `Movable.cpp:365–405`; the shared step-time
  resolver (`Map.getStepTime` → `GameData.getStepTime`) is one source, as upstream
  (`GameData.h:225`), with a documented harness override.
- `Actor.damage` — the `Actor.cpp:4296–4581` body including the `fx_sleep_ref = "State:Helpless"`
  effect name (`Actor.cpp:221`), `fx_damage_vs_creature_ref`, `fx_mirrorimage_ref`,
  `fx_eye_mage_ref`, `fx_set_stun_state_ref` — every one matches the oracle string.
- `Actor.getStat`/`getBase` out-of-range sentinels (`0` / `0xffff`) and `ClampStat`'s
  `IE_SANCTUARY` no-clamp quirk + `(signed)Value > 0` half-open test — match
  `Actor.cpp:441–459`, `:2505–2522`, `:2545–2552`.
- `Highlightable.TryPickLock`'s `×7` (RULES_3ED) and `TryDisarm`'s `TrapRemovalDiff/7 + 10`
  "oddity from the original" — verbatim.
- `DialogHandler.sectionMap` default when `JOURNAL_HAS_SECTIONS` is absent — C++
  `std::array<JournalSection,4> sectionMap {}` value-initialises to all `Main`; JS
  `[Main, Main, Main, Main]` — correct.
- `DLGImporter` `GetStrings`/`GetActionLength` state machine (the `quotes`/`quoted` polarity is
  inverted but _complementary_, so both return on a newline **inside** a quoted string and treat
  `(`/`)` as grouping **outside** one) — verified char-by-char against `DLGImporter.cpp:222–356`.
- **Withdrawn finding (was S3-14).** `Highlightable.setTrapDetected`'s `===` compare against a
  JS number, where the oracle stores `ieWord` (`Highlightable.h:36`) and compares with `==`
  (`Highlightable.cpp:265–274`) — checked and **not** a divergence: for every reachable value the
  numeric `===` behaves exactly like the promoted `int ==`. Recorded here so the question is not
  re-derived.
- **Rule-14 host vocabulary:** a `\b(document|window|navigator|canvas|elementFromPoint|aria-|innerHTML|HTMLElement)\b`
  scan (comments excluded) returns **0 hits** in 15 of the 16 files; the single `Actor.js:2946`
  hit is the word "window" inside `// chargen CON-bonus window` (a time window, not the DOM).
- **Rule-21 loop/leak scan:** no unbounded loop in this scope. `Movable.doStep`'s
  `while (Pos.equals(path[currentStep].point))` is bounded by `#advancePastReachedStep` returning
  `false` (which always empties or shrinks the path); `Scriptable.processActions` carries the
  explicit `MAX_ACTIONS_PER_TICK` guard; `Container.refreshGroundIcons` and
  `PCStatsStruct.*` iterate fixed-size arrays; `OverHeadText.draw` splices and decrements.

---

## 5. Could not verify

- **`Actor.js`'s remaining ~250 methods** (everything outside the list in §3): `PerformAttack`,
  `Die`, `CheckOnDeath`, `RefreshEffects`, `RefreshPCStats`, `RefreshHP`, `CreateDerivedStats*`,
  `LearnSpell`, `ReinitQuickSlots`, `GetDefense`, `GetSavingThrow`, `LuckyRoll`, `Resurrect`,
  `Panic`, `TouchAttack`, `Unusable`, `CheckUsability`, `Draw`, `AdvanceAnimations`,
  `ShouldDrawCircle`, `SetAnimationID`, `UseItem`, `ModifyWeaponDamage`, `GetProficiencyBonus`,
  `ValidTarget`, `TryToHide(IWD2)`, `PlayHitSound`/`PlaySwingSound`/`PlayDamageAnimation`,
  the 60-odd `pcf_*` post-change functions, `ApplyKit`/`ApplyClab*`, the memorization
  accessors, and the whole saved-CRE field block. They were covered by the method census and the
  cite check only. Sizing hint for the next wave (from `ratio-census.mjs`, JS/C++ body ratio,
  lowest first): `GetArmorSkillPenalty` 0.06 (split into two methods — legitimately, see §3),
  `UpdateDrawingState` 0.16, `Unusable` 0.48, `LuckyRoll` 0.54, `Resurrect` 0.56, `SetMap` 0.56
  (→ S3-02), `TouchAttack` 0.53, `AdvanceAnimations` 0.67 — these are where a second S3 pass
  should start.
- **`Actor.h` field-block completeness** (the "saved-CRE field block"): I checked the fields the
  JS constructor sets (`Actor.js:1240–1426`) against `Actor.h:451–555` for the members it names,
  but I did not enumerate every `Actor.h` member and prove each has a JS home. Not verified.
- **`DisplayMessage.getSpeakerColor`'s `GetSpeakerColor` body** (`DisplayMessage.cpp:143–190`)
  was read only from `:185` onward; the `ST_ACTOR` arm's `getDefaultName`/`pal16[4]`/`<75`
  workaround matched, but I did not read `:143–184`. The `Default:` arm's `name = u""` matched.
- **`plugins/DLGImporter/DLGImporter.h`** (40 lines) — not read; the JS is a free-function module
  with no class, so the header only carries declarations already covered by the `.cpp`.
- **Real-data confirmation** of any finding was out of scope (no engine boots allowed this wave);
  every finding above is a source-level, oracle-backed statement.

---

## 6. Counts

| Severity  | Count  |
| --------- | ------ |
| P0        | 1      |
| P1        | 0      |
| P2        | 5      |
| P3        | 9      |
| **total** | **15** |

By kind: `BUG` 1 (S3-01), `MISSING-FEATURE` 1 (S3-02), `STALE` 8 (S3-03…S3-10),
`MISSING-METHOD` 1 (S3-11), `SILENT-FAILURE` 1 (S3-12), `DEVIATION-UNDOCUMENTED` 2
(S3-13, S3-16), `TEST-GAP` 1 (S3-15). No `LOOP-OOM` and no `HOST-LEAK` finding survived
verification: `ProcessActions` carries an explicit, cited iteration bound
(`Scriptable.js:870–884`, documented as a rule-21 port addition), `OverHeadText.messages` and
`Container.groundicons` are spliced/bounded, and no engine file in this scope references the
DOM. Ids in use: S3-01…S3-13 and S3-15…S3-16 (S3-14 was withdrawn after checking — see §4; the
number is left unused rather than recycled so earlier references stay stable).

### Timeline / scratch artifacts

- `grb-tmp/audit/s3/method-census.mjs` — pre-existing (prior run), reused.
- `grb-tmp/audit/s3/cite-claim-check.mjs` — pre-existing, reused as a first-pass triage; its
  enclosing-method heuristic is too coarse for `Actor.js` (static blocks) and is superseded by:
- `grb-tmp/audit/s3/ratio-census.mjs` — **new**: brace-matched C++ definition sizes vs JS method
  body sizes, plus an orphan list. Produced the priority list in §5.
- `grb-tmp/audit/s3/cite-name-check.mjs` — **new**: verifies `Name (File.cpp:N–M)` cites by
  looking up the definition actually named `Name`. Produced S3-03, S3-05, S3-06, S3-07, S3-08.

All were run with `node --max-old-space-size=1024`; no test, dev server, playwright, chu tool or
engine boot was executed (BRIEF hard constraints). No engine, test, manifest, decision, spec or
script file was modified — the only file written is this report (plus the two scratch scripts
under `grb-tmp/audit/s3/`).
