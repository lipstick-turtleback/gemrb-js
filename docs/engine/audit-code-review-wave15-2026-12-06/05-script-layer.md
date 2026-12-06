# Slice 5 — the script layer — wave-15 code review

Scope: `packages/engine/src/core/GameScript/**` (`ActionLinks.js`, `StatTriggerLinks.js`,
`ScriptLinks.js`, `GSUtils.js`, `GameScript.js`, `ScriptFlags.js`, `VariableLinks.js`,
`TravelLinks.js`, `DialogLinks.js`, `JournalLinks.js`, `ParseText.js`, `ParseBCS.js`,
`ScriptTables.js`, `Matching.js`, and the three redirect stubs), `core/Scriptable/Scriptable.js`
script dispatch, `core/DialogHandler.js`, `core/DialogMgr.js`, `core/Journal.js`.
Tree `85294108` (r1758b), branch `truthfulness-sweep`. Oracle `_blobs_/gemrb-master/gemrb/` @
`cf82209`, read-only, cited relative to `gemrb/`. **No engine, test or doc file was modified by
this review** — this report is the only artifact.

## Method

Worked from wave-14 §9 item 6 (the ~600 non-trivial BCS handlers' parameter plumbing was censused,
never read) and did not re-walk §6's verified-clean list except where a wave-14 fix landed in this
slice.

1. **Mechanical parameter diff, all 623 action names / 426 trigger names.** A throwaway probe
   (`grb-tmp/`, deleted) parsed `GameScript.cpp`'s `actionnames[]`/`triggernames[]` (name →
   `GameScript::Func`), extracted each cited C++ body from `Actions.cpp`/`Triggers.cpp`, collected
   every `parameters->{int0..2,point,string0/1,resref0/1,objects[n]}Parameter` read, then imported
   the port's **live** link arrays (`actionLinks`, `actionLinksBatch`, `variableActionLinks`,
   `travelActionLinks`, `dialogActionLinks`, `journalActionLinks`, `triggerLinks`,
   `statTriggerLinks`, `variableTriggerLinks`, `dialogTriggerLinks`) and diffed the same set from
   `handler.toString()`. Two normalisations killed the noise: a handler that passes the whole
   `action` to `getScriptableFromObject*`/`getStoredActorFromObject` reads `objects[1]`
   (`Matching.cpp:307,333,343`), and `string0/1Parameter`, `resref0/1Parameter` and
   `variable0/1Parameter` are one union field (`GameScript.h:155–166`,
   `ActionParams.js` `defineStringUnion`). 224 first-pass rows collapsed to **zero unexplained
   parameter-plumbing mismatches**: every remaining row was either an alias entry
   (`(s,a,r) => lookupActionHandler("canonical")?.(s,a,r)`, `ScriptTables.js:86–108`), a shared
   core (`spellCore`/`spellPointCore`/`moveToPoint`/`createCreatureCore`/`displayTarget`), or the
   union. The highest-traffic handlers were then read by hand against the oracle body:
   `MoveToPoint`/`MoveToPointNoInterrupt`/`MoveToPointNoRecticle`/`RunToPoint`/`TimedMoveToPoint`,
   `Attack`/`BackStab`/`AttackNoSound`/`RunningAttack`/`AttackReevaluate`/`ForceAttack`,
   `Spell`/`SpellPoint`/`SpellNoDec`/`SpellPointNoDec` + the whole Force/ReallyForce family,
   `CreateCreature`/`CreateItem`/`GiveItem`/`TakeItemList*`, `ChangeAnimation(NoEffect)`,
   `OpenDoor`/`CloseDoor`/`ToggleDoor`, `UseContainer`/`ForceUseContainer`,
   `SetAreaScript`/`SetDialogueRange`/`SetApparentName`/`SetArmourLevel`/`AmbientActivate`,
   `IncInternal`/`SetGlobal*`/`IncrementGlobal*`/`SetGlobalTimer*` (via `writeTimer`),
   `DisplayString`/`DisplayStringHead`/`DisplayStringWait`/`Shout`, `SetTokenGlobal`/`SetTokenObject`,
   and the triggers `See`/`Detect`/`LOS` (`seeCore`), `Range`, `StateCheck`, `HP`/`HPGT`/`HPLT`,
   `Dead`, `NumInParty`, `HasItem`/`HasItemType` (`hasItemCore`), `SpellCast*`, `RandomNum*`.
2. **Execution law** — `Condition::Evaluate`, `Trigger::Evaluate`, `ResponseSet::Execute`,
   `Response::Execute`, `HandleActionOverride`, `CheckSleep/DeadException`, `ExecuteAction`,
   `GameScript::Update`, `EvaluateAllBlocks`, `CacheScript`/`createScript` (`GameScript.js`)
   branch-for-branch against `GameScript.cpp:1804–2402`; plus the consumers of every action/trigger
   metadata flag (`TF_MERGESTRINGS`/`AF_MERGESTRINGS`, `AF_DIRECT`, `AF_SCRIPTLEVEL`,
   `AF_SCR_INSTANT`/`AF_DLG_INSTANT`, `AF_IWD2_OVERRIDE`, `AF_CHUNK`-style masks,
   `TF_NEGATE`/`TF_SAVED`) in `ParseText.js`, `ParseBCS.js`, `Scriptable.js` and `ScriptTables.js`.
3. **The wave-14 hunks** (`git diff 7abb769a..HEAD -- packages/engine/src/core/GameScript`):
   `addXPCore`'s `displaymsg` branch, the new `fillCoreSeams`, the six newly-declared constructor
   seams, and the three redirect stubs (exports, importers, prose, manifest rows).
4. **Dialogue/journal**: `DialogHandler.js` against `DialogHandler.cpp:35–517` (init, choose,
   transitions, redirect search order, option ordering, end), `Journal.js` against
   `Game.cpp:1009–1127`, `DialogMgr.js` against `DialogMgr.h`, and the documented journal
   note edit/delete extension (`decisions.md:340–349`, `GUIScript.js:1976–2046`, `boot.js:6031`).
5. Rule 12/14/15/21 sweeps over every file above: guard/catch logging, browser vocabulary,
   game-identity branching (`isPST`/`isIWD2`/`gameType` — none in these files), and loop/cache
   bounds (`BcsCache`, `islandPolygonCaches` WeakMap, `mapLessSendersLogged` WeakSet, the 49
   `while` loops, `ProcessActions`' `MAX_ACTIONS_PER_TICK`).

Not verified: live game data was not booted, so no finding here is a real-data reproduction; and
the ISTREAM/`ACTION.IDS` row set was taken from wave-14's census rather than re-derived.

## Findings

| #    | Sev | Kind  | Port                                                                                                                                                                     | What (oracle cite)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Proposed pin                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | --- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5-01 | P3  | BUG   | `core/GameScript/ActionLinks.js:6819–6825` (`takeitemlistpartynum`, fallback arm)                                                                                        | Upstream's fallback grants the table's default item through a **blank** action: `Holder<Action> params = Action::MakeAction(); params->resref0Parameter = tab->QueryDefault(); CreateItem(Sender, std::move(params))` (`Actions.cpp:4850–4857`). The port clones the running action (`defineStringUnion({ ...action })`) and only overwrites the resref, so the record it hands `createitem` still carries the current `objects` array (same reference — `{...}` is a shallow copy), `int0..int2`, and `actionID`. `createitem` reads `action.objects[1]` to pick the recipient and passes `int0/int1/int2` as the item's charges (`ActionLinks.js:1990–2020` → `createItemCore` `GSUtils.js:560–577`, whose `a !== -1` arm writes `Usages[0..2]`). Consequence when a table carries a DEFAULT and exactly one item is missing: the granted item can go to the resolved `objects[1]` target instead of `Sender`, and its `Usages` are seeded from the leftover count/params where upstream writes 0. | The two bodies side by side: `Actions.cpp:4847–4856` vs `ActionLinks.js:6819–6825`. `createItem`'s target read: `ActionLinks.js:1993` (`if (action.objects[1])`); its charge read: `ActionLinks.js:2013–2017`. `createItemCore`'s write: `GSUtils.js:573–577`. Reachability is narrow (needs a `DEFAULT` column and `count == 1`), which is why this is P3 and not P2; the code path itself is unambiguous.                                                                                        | A unit test with a 2-row `takeiteml` fixture that has a `DEFAULT` cell: give the party both items minus one, call `TakeItemListPartyNum("tbl",2)`, assert the granted item landed in `Sender`'s inventory **and** `CREItem.Usages` is `[0,0,0]`; a second case with `objects[1]` set to a bystander asserts the bystander receives nothing.                                               |
| 5-02 | P3  | STALE | `core/GameScript/Actions.js:5–6`, `core/GameScript/Triggers.js:5–6`, `port-manifest.unverified.json` rows `core/GameScript/Actions.cpp` / `core/GameScript/Triggers.cpp` | The three redirect stubs' generated headers name `core/GameScript/ScriptLinks.js` as the module the behaviour moved to, and the manifest rows' `target` says the same — but the action table lives in `ActionLinks.js` (572 of the 636 link entries; the rest: `ScriptLinks.js` 8, `VariableLinks.js` 14, `TravelLinks.js` 8, `DialogLinks.js` 28, `JournalLinks.js` 6) and `Triggers.cpp`'s predicate table in `StatTriggerLinks.js` (366 of 426; `ScriptLinks.js` 13, `VariableLinks.js` 32, `DialogLinks.js` 15). Each stub therefore contradicts itself: line 10 of the same file names the real carrier (`Actions.js:10` → `ActionLinks.js`, `Triggers.js:10` → `StatTriggerLinks.js`). Only `Objects.js` is correct (`ScriptLinks.js` really does carry the `Objects.cpp` resolvers).                                                                                                                                                                                                          | `Actions.js:5,6,10,12`; `Triggers.js:5,6,10,12`; `port-manifest.unverified.json` `files["core/GameScript/Actions.cpp"].target` and `…Triggers.cpp"].target` both `packages/engine/src/core/GameScript/ScriptLinks.js`. Per-file entry counts measured from the live link arrays (`grb-tmp` probe, deleted). Uncertainty: the manifest's single `target` may be deliberately coarse; even so, the generated header repeats it in the file, where it contradicts the redirect comment 4 lines below. | Fix the two manifest `target` values (the header is generated from them), or make the generator emit the `ScriptLinks.js`-plus-split wording. Extend the S6-08 pin in `r1758-wave14-cite-pins.test.js:223–258` to assert the carrier it names actually exports a table containing the module's rows (e.g. `actionLinksBatch.length > 500` for `Actions.js`), so prose drift fails loudly. |
| 5-03 | P3  | STALE | `core/GameScript/GameScript.js:193`                                                                                                                                      | The wave-14 hunk inserted `fillCoreSeams`'s doc block **after** the pre-existing `/** The game-wide state and dispatch services used by GameScript.cpp:2020–2316. */`, orphaning it: line 193 now documents nothing (the engine attaches only the following block to `fillCoreSeams`), and the comment that was written for `ScriptRuntime` no longer sits above it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `git diff 7abb769a..HEAD -- packages/engine/src/core/GameScript/GameScript.js` shows the `+/**…Fill the core-> seams…` insertion directly below the unchanged class comment; `GameScript.js:193–201` are two adjacent block comments.                                                                                                                                                                                                                                                              | Move line 193 down to sit immediately above `export class ScriptRuntime` (line 233); a doc-only change — the wave-15 diff self-review can assert `readFileSync(...).includes("…2020–2316. */\nexport class ScriptRuntime")`.                                                                                                                                                              |
| 5-04 | P3  | GAP   | `core/GameScript/GameScript.js:442–457` (`evaluateTrigger`)                                                                                                              | `Trigger::Evaluate` emits upstream's per-trigger trace, `ScriptDebugLog(DebugMode::TRIGGERS, "Executing trigger code: {:#x} {} (Sender: {} / {})", triggerID, tmpstr, …)` (`GameScript.cpp:2088`), and looks the name up unconditionally for it (`StringView tmpstr = triggersTable->GetValue(triggerID); if (tmpstr.empty()) tmpstr = triggersTable->GetValue(triggerID \| 0x4000)`, `:2073–2076`). The port's `evaluateTrigger` has no `DebugMode.TRIGGERS` branch at all; the ACTIONS counterpart (`:2276–2281` → `GameScript.js:587–606`) _is_ ported with a documented deviation, so the asymmetry is not a deliberate record. `DebugMode.TRIGGERS` is wired: `MainLogger.js:304` maps the `script` log category onto `ACTIONS \| TRIGGERS \| CUTSCENE`, and `DebugMode.TRIGGERS` has exactly one consumer in the tree (`StatTriggerLinks.js:1536`). So a verbose `script` run shows every action and no trigger, where upstream shows both.                                                    | `grep -rn "Executing trigger code" packages/engine/src packages/engine/test` → nothing; `grep -rn "DebugMode.TRIGGERS" packages/engine/src` → `Debug.js:25`, `StatTriggerLinks.js:1536`, `MainLogger.js:304`.                                                                                                                                                                                                                                                                                      | Add the trace to `evaluateTrigger` behind `scriptDebugLog(DebugMode.TRIGGERS, …)` with the same shape as the ACTIONS trace, and pin it: enable `DebugMode.TRIGGERS`, evaluate one trigger, assert one `MESSAGE`-level line naming the trigger id and ids symbol (and that it is silent with the bit off).                                                                                 |

**Counts: P0 0 · P1 0 · P2 0 · P3 4.** Kinds: `BUG` 1 · `STALE` 2 · `GAP` 1.

Why no P1/P2: the two things a reviewer would expect to be broken here are not. The parameter
plumbing (wave-14 §9 item 6) is complete and correctly typed over all 636 action and 426 trigger
link entries; the execution law (flags, block iteration, override/dead/sleep exceptions, release
rules) matches `GameScript.cpp` limb for limb, including its quirks (`HP`/`HPGT`/`HPLT` all set
`trigger_hpgt` — `Triggers.cpp:1937,1952,1967` (and `2069,2082,2095` for HPPercent); `SetArmourLevel` resolves the object then writes
**Sender** — `Actions.cpp:5722–5729`; `setcutscenelite` really is `SetCursorState` —
`GameScript.cpp:944`; `moveToPoint`'s IWD2 home-location sentinel is skipped from the
orientation/interrupt arms exactly as `Actions.cpp:1313–1338` does).

## Verified clean (do not re-audit)

- `Condition::Evaluate` / `Trigger::Evaluate` / `ResponseSet::Execute` / `Response::Execute`
  (`GameScript.js:410–525`) — OR-block bookkeeping (`result >>> 0` then `| 0` for `ORcount`),
  `TF_NEGATE`, the `weightsAsCases` switch mode, `AF_CONTINUE`+`AF_SCR_INSTANT` and the
  `AF_IMMEDIATE/AF_NONE/AF_MASK` split all match `GameScript.cpp:2020–2208`; `evaluateAllBlocks`'
  in-place `SetInterrupt(FALSE/TRUE)` insertion is upstream's own behaviour (`:1970–1990`).
- `ExecuteAction` (`GameScript.js:526–641`) — `ACF_REALLOW_SCRIPTS`, ActionOverride with
  `CheckDeadException` re-resolution, the Player2–6 filter, `CheckSleepException`,
  `actions[id] = NoAction`, `AF_ALIVE`+`IF_STOPATTACK`, and the "release unless
  IMMEDIATE|BLOCKING" tail are one-for-one with `GameScript.cpp:2234–2310` (only log wording
  differs; the `Unknown Action:` line drops upstream's numeric id — noted, not worth a row).
- `ScriptRuntime` construction and `fillCoreSeams` (`GameScript.js:202–374`) — the wave-14 S6-03
  fix is sound: the six declared seams default to `null`, `Object.assign(extraOptions)` still wins,
  the fill reads the real `Game.services` bag (`boot.js:4375–4429` has `gameData`/`displaymsg`/
  `gameControl`), and every candidate key has a live consumer (`runtime.timer` → `boot.js:5901`).
  `addXPCore`'s new `else Log(WARNING, "no displaymsg seam")` is the right rule-12 shape.
- `CanonicalHome`/`ScriptTables` dispatch: `findLink`'s exact-then-prefix order, the
  `canonicalActionLinks` alias table (all 27 aliases re-verified against `GameScript.cpp:503–1108`
  — none invented), `metadata()`'s `TF_CONDITION`/`AF_HAS_OBJECT` scan, `applyOverrides`'
  `gemact`/`gemtrig` path, and the EE `RestPartyEx` supersede exception.
- Metadata-flag consumers: `TF_MERGESTRINGS`/`AF_MERGESTRINGS` merging (incl. the 34-byte
  truncation quirk, `ParseText.js:171–215`), `AF_DIRECT`'s `objects[objectCount++]` with
  `objectFields[0] = -1` (`ParseText.js:238–243` vs `ParseText.cpp:168–173`), `AF_SCRIPTLEVEL`
  (`Scriptable.js:772` vs `Scriptable.cpp:388`, plus the `-1` sentinel in `ParseBCS.js`),
  `AF_SCR_INSTANT`/`AF_DLG_INSTANT` (`Scriptable.js:774–782` vs `:393–410`),
  `AF_IWD2_OVERRIDE` in both `ClearActions` arms (`Scriptable.js:815–850` vs `:439–470`).
- `Scriptable` action queue: `addAction`/`addActionInFront`/`getNextAction`/`popNextAction`/
  `releaseCurrentAction`/`clearActions`/`stop`/`processActions` (`Scriptable.js:748–905`) —
  including the front()-based suffix-preservation loop and the rule-21 tick bound.
- `Actions.cpp` bodies read in full and matched: `MoveToPoint`/`NoInterrupt`/`NoRecticle`/
  `RunToPoint(+NoRecticle)`/`TimedMoveToPoint`/`AddWayPoint`; `Attack`/`BackStab`/`AttackNoSound`/
  `RunningAttack`/`AttackReevaluate`/`ForceAttack`/`GroupAttack` path; `Spell*`/`ForceSpell*`/
  `ReallyForceSpell*` flag tuples (`SC_*`, incl. `ForceSpellRange`'s `NOINTERRUPT|RANGE_CHECK` and
  the `AF_ALIVE`-less ReallyForceSpellDead); `CreateCreature`'s `CC_CHECK_IMPASSABLE|CHECK_OVERLAP|SCRIPTNAME`;
  `CreateItem` + the Player1 fallback; `GiveItem`; `TakeItemList`/`TakeItemListParty`;
  `ChangeAnimation(NoEffect)`; `OpenDoor`/`CloseDoor` (incl. `TryUnlock` and the `gid` argument);
  `UseContainer`'s 10-retry relaxation and `IE_CONTAINER_PILE` distance-0 arm; `ForceUseContainer`;
  `SetAreaScript`; `SetDialogueRange`; `SetApparentName`/`SetRegularName`; `SetTokenGlobal`/
  `SetTokenObject`; `AmbientActivate`; `IncInternal`; `SetGlobal`/`IncrementGlobal`/
  `IncrementGlobalOnce`/`GlobalSubGlobal`/`SetGlobalRandom(+Plus)`; `SetGlobalTimer*`/
  `RealSetGlobalTimer` through `writeTimer` (imul + `>>>0` at the store); `QuitGame` family;
  `DisplayString`/`DisplayStringHead` (incl. the `ONSCREEN_TEXT` +1 000 000 append rule)/
  `DisplayStringWait`/`Shout`.
- `Triggers.cpp` bodies matched: `SeeCore`/`See`/`Detect`/`LOS` flag derivation, `Range`'s
  per-Scriptable position dispatch and `DiffCore` bound, `StateCheck` (+ `ExtendedStateCheck`
  without `SetLastTrigger`), `HP`/`HPGT`/`HPLT`, `Dead`'s KAPUTZ/death-var arm incl. the
  `IE_VARIABLE_SIZE` ERROR, `NumInParty`, `HasItem`/`HasItemType` + `HasItemCore`'s bag recursion,
  `SpellCast*` → `MatchTriggerWithObject`, `RandomNum*`'s `<= 0` guards.
- `Matching.js` entry points used by the handlers: `objectOperand`'s slot-1 default and
  `ACF/TF_MISSING_OBJECT` handling, `getStoredActorFromObject`'s "invalid stored target → null"
  rule, `getScriptableFromObject2`'s slot 2 (`Matching.cpp:305–346`).
- `DialogHandler.js` — `initDialog`'s `initialState`/`si`/`originalTargetID` three-way rule,
  `dialogChoose`'s three distinct bail-outs, `dialogChooseTransition`'s action-queue insertion
  (`SetInterrupt`/`BreakInstants`/`ACF_REALLOW_SCRIPTS` on the last action) and the redirect
  search order (original → area dialog → `interdia` banter table → `AREA_OVERRIDE` item),
  `getDialogOptions`' descending scan + single `reverse()` (both the TextArea install and the emit
  see the reversed order), and `endDialog`'s full teardown incl. `SetEventFlag(EF_PORTRAIT)`
  (`DialogHandler.cpp:131–175,195–449`).
- `Journal.js` against `Game.cpp:1009–1127`: `AddJournalEntry`'s three-way existing-entry rule
  (`Solved`+group deletes the group then appends), `CHAPTER` global + `NO_NEW_VARIABLES` chapter,
  `DeleteJournalEntry`'s `INVALID` → clear-all (the constant is `0xffffffff`, so the `>>> 0`
  comparison is correct), the exact feedback markup and the base string's own sound,
  `appendLoadedEntry` order/duplicates.
- The documented journal note edit/delete extension: `decisions.md:340–349` records it as a GUI
  script-layer extension, `setJournalEntry` matches `GUIScript.cpp:5083–5122` (numeric ref,
  `section == -1` delete, `chapter == -1` → `GetGlobal("CHAPTER",-1)`, `(ieByte) chapter`,
  feedback), `updateJournalNote` is supplied by `boot.js:6035` so GUIJRNL's optional call is live,
  and the port adds only the rule-12 allocation-failure logs upstream lacks.
- `DialogMgr.js` matches `DialogMgr.h:14–18` (both contracts throw, with the concrete importer
  named).
- The three redirect stubs export nothing (`Object.keys(mod) === []`) and nothing in
  `packages/engine/src`, `packages/engine/test` or `apps` imports them; the S6-08 pin
  (`r1758-wave14-cite-pins.test.js:256–270`) covers all three. Their _prose_ target is row 5-02.
- Rule 14: zero browser/DOM vocabulary in the slice. Rule 15: no `isPST`/`isIWD2`/`gameType`
  branch in `core/GameScript/**`, `DialogHandler`, `Journal` — every per-game difference goes
  through `hasFeature(GFFlags.*)` exactly as upstream does in the same C++.
- Rule 21: the only module-level caches are a `WeakMap` (`GSUtils.js:2249`) and a `WeakSet`
  (`Matching.js:36`); `BcsCache` is keyed by resref with `createScript`'s paired `decRef`;
  `evaluateTrigger`'s `triggers[id] = falseTrigger` is bounded by `MAX_TRIGGERS`; the 49 `while`
  loops all decrement or are stream-bound; `processActions` carries the documented
  `MAX_ACTIONS_PER_TICK` bound.
- Rule 12: both `catch` blocks in `Scriptable.js` (608, 759) log with context; no `catch` in the
  slice swallows silently; the handler-level "target not found" reporting is centralised in
  `executeAction` (a marked port addition) and the remaining silent `if (!x) return;` guards are
  upstream's own refusals (`ReleaseCurrentAction` on a null actor/target), not gaps.
