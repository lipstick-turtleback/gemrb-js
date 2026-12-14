# Scripting, dialog and journal — supporting report, universal-engine review 2026-12-14

## Scope and method

**Docs read first** (they claim the behaviour): `mechanics/scripting/bcs-interpreter.md`,
`action-queue.md`, `events.md`, `registrations.md`, `registrations/{actions,triggers,objects}.md`,
`object-selectors.md`, `variables.md`, `script-timers.md`, `cutscenes.md`, `banter.md`,
`dialog.md`, `journal.md`, `mechanics/interface/guiscript-bindings.md`, plus
`port-status.md` and the three `port-manifest*.json` ledgers.

**Code read** (sampled, deepest on the boot-critical paths):
`core/ScriptEngine.js`, `core/Scriptable/Scriptable.js` (tick / `executeScript` /
`processActions` / `clearActions` / `addAction` / `setScript` / timers),
`core/Scriptable/Actor.js` (`OverrideActions`, `CheckCharmOverride`,
`CheckConfusionOverride`, `IdleActions`, `GetPartyComment`), `core/Scriptable/Movable.js`
(`randomWalk`), `core/GameScript/*` (all of it at table level; `GameScript.js`,
`Matching.js`, `Targets.js`, `ScriptLinks.js`, `VariableLinks.js`, `ParseText.js`,
`ParseBCS.js`, `ScriptFlags.js` in detail), `core/Dialog.js`, `core/DialogMgr.js`,
`core/DialogHandler.js` (whole file), `core/Journal.js`, `plugins/DLGImporter/DLGImporter.js`
(version + flag handling), `plugins/IDSImporter/IDSImporter.js` (`findString`),
`packages/engine/src/GUIScripts/*` (module set, handler spot-checks), `boot.js` seam wiring.

**Oracle**: `gemrb/core/GameScript/{GameScript,Triggers,Actions,Objects,Matching,Targets,ParseBCS,ParseText,GSUtils}.cpp`,
`core/DialogHandler.cpp`, `core/Dialog.cpp`, `core/Game.cpp` (journal), `core/Scriptable/{Scriptable,Actor,Movable}.cpp`,
`core/Interface.cpp` (cutscene mode), `plugins/DLGImporter/DLGImporter.cpp`,
`plugins/IDSImporter/IDSImporter.cpp`, `GUIScripts/*.py` (+ `bg2/`, `pst/`).

**Mechanical diffs used as evidence** (cheap, reproducible):

1. Imported the live dispatch tables (`ScriptLinks.triggerLinks`, `StatTriggerLinks.statTriggerLinks`,
   `VariableLinks.*`, `DialogLinks.*`, `ActionLinks.actionLinksBatch`, `JournalLinks`,
   `TravelLinks`) and diffed the **names** against the oracle's `triggernames[]`
   (`GameScript.cpp:56–484`) and `actionnames[]` (`GameScript.cpp:487–1120`), including the
   `nullptr` rows and the `ScriptTables.js` synonym map.
2. Decoded every port flag word (`AF_*`/`TF_*` from `ScriptFlags.js`) and compared it with the
   oracle's flag column, token by token.
3. Scanned every registered handler body for "reads no parameter" / "empty body" and checked
   each hit against the oracle's own `NoAction`/empty bodies.
4. Diffed module/function coverage of the JS GUI scripts against `GUIScripts/*.py`, `bg2/`, `pst/`.
5. One small `node --test` run (`packages/engine/test/dialog-handler.test.js`, 8/8 pass) to
   validate that a `verified` ledger row's test really pins the law.

Read-only; no source, test or doc was modified; the only file written is this one. No heavy
suites were run.

## Findings

| id       | severity | subsystem - port location                                       | oracle cite                                                                                        | finding                                                                                                                                                                                                                                                                                                                                                                                                                    | evidence                                                                                                                                                        |
| -------- | -------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-SCR-1 | P3       | `core/Scriptable/Scriptable.js:629–636`                         | `Scriptable.cpp:348–357`                                                                           | Every `GameScript::Update` exception is caught and logged instead of aborting; the deviation is neither in `decisions.md` nor bounded, so a throwing action silently paralyses that script and spams one ERROR per script per tick                                                                                                                                                                                         | grep of all `decisions*.md` for the deviation: only its neighbour (r1707 `script.dead`) is recorded; the catch runs inside the per-script loop                  |
| UE-SCR-2 | P4       | `core/GameScript/ActionLinks.js:831,834,836`                    | `GameScript.cpp:487–1120` (`continuegame`/`disableai`/`waitforvoicechannel` are _absent_ upstream) | Three EE action names are bound to `() => {}` with no log at all; the oracle leaves them unbound, so a script using them gets "Couldn't assign function" there and total silence here (rule 12 inverted: the port is quieter than the oracle)                                                                                                                                                                              | `grep '"continuegame"\|"disableai"\|"waitforvoicechannel"' GameScript.cpp` → no rows; port bodies are 8-char arrows                                             |
| UE-SCR-3 | P4       | `core/GameScript/GameScript.js:753–760`                         | `GameScript.cpp:1960–1991`                                                                         | Default-routing cutscenes mutate the **shared, cached** response's action array (`unshift`/`push`) on every run, so each replay grows it by two actions forever and the next run's `objects[1]` is the inserted `SetInterrupt` (null object → sender). Faithful to the oracle, but a rule-21 unbounded retention with no marker and no bound                                                                               | `response.actions.unshift(...)` / `.push(...)` on the cached block; `cutscenes.md` §"Shared response edge case" describes the semantics but nothing bounds it   |
| UE-SCR-4 | P4       | `core/GameScript/ActionLinks.js:841,3400`; `ScriptTables.js:76` | `GameScript.cpp:487–1120`                                                                          | Two further action keys exist that the oracle never registers: `playsoundthroughvoice` (port-only behaviour: speech playback) and `playdeadinterruptible` (the port renamed the canonical handler and re-aliases the oracle spelling `playdeadinterruptable`). Harmless today, but the dispatch table is otherwise exactly the oracle's — an inventoried set that drifts is how a later round loses the ability to diff it | name diff: port 632 keys, oracle 628, `missing: 0`, `port-only: [continuegame, disableai, waitforvoicechannel, playsoundthroughvoice, playdeadinterruptible]`   |
| UE-SCR-5 | P4       | `packages/engine/src/GUIScripts/**` (87 files, 28.8k LOC)       | `GUIScripts/*.py` + `bg2/` + `pst/` (58 top-level + 38 + 20 modules)                               | The whole JS GUI-script layer has **no ledger row** in any of the three manifests, so `port-status.md` (declared single source of truth, "every GemRB core/plugin source file is accounted for") cannot say whether a GUI module is partial or verified; its only trace is the generated marker table (`port-status.md:163–215`), which is a different vocabulary and is not diffed against the oracle file list           | `Object.keys(files).filter(k => k.includes("GUIScripts/"))` → 0 rows in `port-manifest{,.unverified,.done}.json`; `ls packages/engine/src/GUIScripts/*.js` → 87 |

### UE-SCR-1 - a script-update exception is swallowed, unrecorded, and unbounded

**Upstream.** `Scriptable::ExecuteScript` (`Scriptable.cpp:348–357`) calls
`script->Update(&continuing, &done)` with no handler; an exception (a corrupted script, a bad
pointer) escapes the tick and stops the engine. `GameScript::Update`
(`GameScript.cpp:1859–1927`) has no `try` of its own.

**Port.** `Scriptable.executeScript` wraps the call:

```js
// Scriptable.js:628–636
try {
    changed = script.update(continuing, done) || changed;
} catch (error) {
    // Repository logging addition: upstream lets this exception escape.
    log(LogLevel.ERROR, "Scriptable", `Script ${…} failed: ${error.message}`);
}
```

This _is_ better than a dead host, but three things are wrong with how it landed:

1. **It is not recorded.** Rule 1 requires a deviation to be "stated in the same comment" _and_
   `docs/engine/decisions.md`; the neighbouring deviation in the same function (`script.dead` →
   dispose, r1707) _is_ recorded (`archive/decisions/2026-12-03-to-2026-12-06.md:231`). A repo-wide
   grep for this one finds nothing.
2. **It is unbounded per tick** (rule 21): the catch is inside the `for (scriptLevel …)` loop, so a
   script that throws on every evaluation emits up to one ERROR line per slot per
   `TickScripting` pass (a 16-tick stagger × every actor) with no rate limit and no
   "logged once" set — the exact pattern `ScriptEngine.#missing` solves with a bounded `Set`.
3. **The failure is invisible in behaviour.** `changed` stays `false`, `done` stays `false`, and
   `script.dead` is not set, so the script is neither retried deliberately nor retired: the actor
   simply stops reacting while the log scrolls. A `disable-and-log-once` policy (mark the slot
   dead, log once per script name) keeps the safety and makes the state honest.

**Impact.** Not a boot blocker (it needs a JS exception first), but it converts "one broken action"
into "this monster never fights again", and it hides the _cause_ behind repeated messages.

**Suggested fix.** Keep the guard, but (a) log once per `(script name)` in a bounded `Set`, (b) mark
the slot dead (`script.dead = true`) after the first throw so a permanently broken script retires
like a self-cleared one, and (c) append the deviation to `decisions.md` with this date.

**Pinning test idea.** `script-throw-retires.test.js`: an owner with a `Scripts[0]` whose
`update()` throws must (i) produce exactly one ERROR, (ii) leave `Scripts[0] === null` and the
cached BCS released, (iii) not stop `Scripts[1]` from running on the same tick.

### UE-SCR-2 - three EE names bound as silent no-ops where the oracle logs a missing function

**Upstream.** `continuegame`, `disableai`, `waitforvoicechannel` do not appear in `actionnames[]`
at all (`grep` over `GameScript.cpp:487–1120` → no rows). `Actions.cpp:7884–7952` only carries
their comments/TODOs. GemRB's action-table builder therefore logs `Couldn't assign function` for
the IDS row and leaves the slot unbound.

**Port.** `ActionLinks.js:831/834/836` register `() => {}`. The deviation _is_ documented in code
(`ActionLinks.js:823–832`, citing decisions `r1744 S6-02`) and its reason (warning-free EE area
loading) is sound, but the handler logs nothing, so an author's `DisableAI(TRUE)` inside a cutscene
is silently a no-op — strictly _quieter_ than the oracle it is supposed to mirror, which is the
rule-12 failure shape.

**Impact.** Low (content that uses these is rare and the oracle does nothing either), but a
diagnostics regression: the only signal that a shipped cutscene asks for unimplemented behaviour
is gone.

**Suggested fix.** Replace each body with a one-shot `log(LogLevel.MESSAGE, "GameScript", "DisableAI
is a documented no-op (Actions.cpp:7888)")` guarded by a bounded `Set` (the `ScriptEngine.#missing`
pattern), and note the logging addition in the same comment.

**Pinning test idea.** `ee-noop-actions.test.js`: dispatch `DisableAI(TRUE)` and
`ContinueGame()` twice; expect one MESSAGE per name, no state change, and no second message.

### UE-SCR-3 - default-routing cutscenes grow the cached response without bound

**Upstream.** `GameScript::EvaluateAllBlocks(false)` (`GameScript.cpp:1960–1991`) inserts
`SetInterrupt(FALSE)` at the front and appends `SetInterrupt(TRUE)` **into the stored response**,
which lives in the reference-counted script cache shared by every owner of that resref. The port
mirrors this exactly (`GameScript.js:753–760`) and `cutscenes.md` documents the resulting
"shared response edge case".

**Port gap.** Three concerns are inherited rather than bounded:

- the array grows by two every replay of the same non-actor block (rule 21 retention);
- on the second run `action = response.actions[0]` is now the inserted `SetInterrupt(FALSE)`,
  whose `objects[1]` is null, so `GetScriptableFromObject` resolves the **sender** and the
  original named `CutSceneID` is no longer honoured — behaviour changes silently between run 1
  and run 2;
- nothing in the code marks this as a known-fidelity item (only the mechanics page does).

**Impact.** A cutscene script re-run in one session (chapter loops, ambush scripts, area re-entry)
drifts from its authored target and its action list keeps growing. Nobody will see it in a short
session; a long one leaks.

**Suggested fix.** Do what upstream's _intent_ documents (GameScript.h:361): apply the wrapper to a
**copy** of the response for the duration of the run, or drop the inserted pair after
`response.Execute(target)` returns, and cite `GameScript.cpp:1960–1991` in the comment. Either is a
one-screen change; a decision entry is needed because it deviates from the oracle's literal code.

**Pinning test idea.** `cutscene-shared-response.test.js`: run the same non-actor cutscene block
twice; assert the cached block's `actions.length` is unchanged across runs and that both runs
resolve the authored `CutSceneID`, not the sender.

### UE-SCR-4 - two action keys the oracle never registers

Beyond the three documented EE stubs, the port's table carries two more names the oracle does not
have: `playsoundthroughvoice` (`ActionLinks.js:841`, a deliberate port _invention_ taking
PlaySound's speech limb because "GemRB leaves action 471 unbound") and `playdeadinterruptible`
(`ActionLinks.js:3400`), where the port made the misspelt `…ible` the canonical handler and
re-aliases the oracle's `playdeadinterruptable` through `ScriptTables.js:76`
(`ActionLinks.js:7087–7088`).

**Impact.** None behaviourally (no shipped IDS uses either spelling the oracle lacks). The cost is
auditability: the table is one of the few artefacts that can be diffed against the oracle in one
command, and today it needs three exceptions explained instead of zero.

**Suggested fix.** Either document all five port-only keys in one comment block on
`actionLinksBatch` (a `PORT-ONLY KEYS` list with the reason per key), or invert
`playdeadinterruptible` back to the oracle spelling. Cheap either way.

**Pinning test idea.** A `registration-parity.test.js` that parses the oracle's two tables and
asserts `missing === 0` and `extra === <the documented allowlist>`, so a new invention fails the
suite instead of drifting.

### UE-SCR-5 - the JS GUI-script layer has no ledger rows

`port-status.md` states "Every GemRB core/plugin source file is accounted for in the split
`port-manifest*.json` ledger". The 58 top-level `GUIScripts/*.py` modules (plus `bg2/` 38,
`pst/` 20, `iwd/`, `iwd2/`, `demo/`, `test/`) are neither core nor plugins, and the port has
**87** JS modules under `packages/engine/src/GUIScripts/` — but **no** `files` key in any manifest
matches `GUIScripts/`. Their only status trace is the generated marker table
(`port-status.md:163–215`, "per-file marker counts (64 files)"), which counts markers inside port
files and cannot be diffed against the oracle's module list.

**Impact.** Rule 7's "status lives in ONE place" has an exception nobody declared: a later round
auditing GUI work has to re-derive coverage from disk (as this review did) and cannot distinguish
`ported` from `verified` for 28.8k LOC of ported code.

**Suggested fix.** Add ledger rows for the GUI modules with `kind: "gui"` (or reuse `replaced`
with the reason), or state the exception explicitly in `port-status.md` next to the "accounted for"
sentence, plus a generated "GUI modules: 87/87 present" line so the coverage stays machine-checked.

**Pinning test idea.** A gate row in the existing ledger checks (`npm run check:ledger`) asserting
`ls packages/engine/src/GUIScripts/*.js` and the manifest's GUI rows agree in both directions —
the same shape the guiscript-bindings test already uses for the Python name set.

## Verified clean

Verified by direct oracle comparison in this review (each item was read line by line, not sampled
from a summary):

- **Registration completeness - exact.** Triggers: the oracle's table (`GameScript.cpp:56–484`)
  holds **426** names; the port registers **426** — `missing: 0`, `extra: 0` (`nexttriggerobject`
  is deliberately `null`/inline, matching `GameScript.cpp:1592,1604`). Actions: oracle **628**
  names; the port registers **632**, of which **0** oracle names are missing (one, `setglobalrandomplus`,
  is served through the `CheckSynonym`-style map in `ScriptTables.js:92`, as upstream does).
  _Answer to "quantify": 0 missing triggers, 0 missing actions; 5 port-only action keys; 8 triggers
  and 12 actions are constants/no-ops and in every case the oracle's own body is the same constant._
- **Flag words - exact.** Decoding all 632 action entries and 426 trigger entries and diffing
  against the oracle's flag column yields **0 mismatches** (the two apparent ones, `addxpvar` and
  `setinterrupt`, are `AF_INSTANT` = `AF_DLG_INSTANT|AF_SCR_INSTANT`). That is the single most
  consequential table in the subsystem (blocking / instant / continue / mergestrings / saved) and it
  is right.
- **No stubs behind "ported" claims in the registration tables.** Every empty-bodied handler
  (`buystuff`, `layhands`, `setnowaitx`, `stopjoinrequests`, `nidspecial10/11/12`,
  `movecursorpoint`, `reserved`, `deathmatchposition*`, `resetjoinrequests`) is `NoAction` or an
  empty body in the oracle too; the constant triggers (`false`, `said`, `true`, `hasdlc`→1,
  `assign`→0, `eval`→0, `cutscenebroken`→error+0, `WeaponEffectiveVs`/`WeaponCanDamage`→error+0)
  are the oracle's own stubs, some of them explicitly labelled as such upstream.
- **BCS interpreter core.** `Condition::Evaluate` (`GameScript.cpp:2020–2064`, incl. the
  `EFFICIENT_OR` shortcut and both "Unfinished OR block" arms), `ResponseSet::Execute`
  (`:2095–2135`, incl. `weightsAsCases` consumed on a miss), `Response::Execute` (`:2142–2173`,
  the three `AF_MASK` limbs and the IWD2 `AF_SCR_INSTANT` limb), `GameScript::Update`
  (`:1859–1927`, the `lastResponseBlock`/`IF_NOINT` bail-outs and `Stop()` on queue replacement),
  `EvaluateAllBlocks` conditional vs default routing (`:1936–1992`) and `HandleActionOverride`
  (`:2180–2207`) are line-equivalent, with the port's deviations marked in place.
- **Script slots and the tick.** `Scriptable::Update`/`TickScripting` (`Scriptable.cpp:161–274`,
  16-tick stagger, `IF_REALLYDIED`, `IF_FORCEUPDATE`, viewport/explored forcing, the
  `!START_ACTIVE` neutral-actor inhibitor, charmed-idle, `TriggerCountdown`),
  `ExecuteScript` (`:276–369`, cutscene gate, `IF_NOINT`, `ACF_OVERRIDE`, CASTERHOLD,
  UnselectableTimer/Edwin, DF_POSTPONE_SCRIPTS, in-dialog pause, party-AI reduction,
  `OverrideActions`, level loop, `ClearTriggers`, `IdleActions`) and the tick chain
  (`Map.updateScripts` → `actor.update()`, `Map.js:830–870`) are present and equivalent —
  **actors really do run their BCS scripts every tick**.
- **Action queue.** `AddAction` (`Scriptable.cpp:377–411`, incl. `AF_SCRIPTLEVEL` → `int0`,
  the instant path and the IWD2 `third` ignore-queue quirk), `addActionInFront`,
  `PopNextAction`/`ReleaseCurrentAction`, `ClearActions` (`:439–487`, skipFlags 1/2/3/4, the
  `NIDSpecial1` dialog-target reset, `IF_NOINT` restoration, `skipFlags != 4` projectile reset) and
  `ProcessActions` (`:506–554`) match; the only addition is a documented `MAX_ACTIONS_PER_TICK`
  bound (rule 21, logged).
- **Object selectors and matching.** `Targets.{GetFirst,GetNext,RemoveTargetAt,GetLast,GetTarget,
AddTarget,FilterObjectRect}` are a faithful translation of the iterator-with-erase semantics
  (`Targets.cpp:13–139`); `Matching` ports `DoObjectIDSCheck`, `DoObjectFiltering`,
  `DoObjectChecks` (invisibility → visual range / object rect → LOS → `Protection:Creature` stat
  loop), `EvaluateObject` (name → `[-1]`/global-ID → IDS scan, GLOBAL/ANY refusal),
  `GetAllObjects`/`GetAllActors` (ANYONE `Pop`), `XthNearestDoor/Of/MyGroupOfType`,
  `ClosestEnemySummoned`, `XthNearestEnemyOf(Type)` (strict vs inclusive EA cutoffs, `MC_SEENPARTY`
  clear, unsigned zero-distance ordering) and `MatchActor`. The object-link families
  (`Nearest`…`TenthNearest`, `..EnemyOf`, `..EnemyOfType`, `..MyGroupOfType`, the `EighthNearestEnemyOf`
  copy-paste quirk, `Player1–6`/`PlayerNFill`/`PartySlotN`, `StrongestOf[Male]`/`WeakestOf`/
  `BestAC`/`WorstAC`/`MostDamagedOf` party ranking with the sender-area restriction,
  `LastSeenBy`/`LastTrigger`/`LastMarkedObject`/`LastTargetedBy` stored-object selectors,
  `NearestEnemySummoned`) match `Objects.cpp:44–1141`. **Answer to Q3: PartySlot/PlayerN/Myself/
  Nearest/LastSeen/MustNotBeDead/area-container-door scoping are at parity in the code I read.**
- **Variables and scopes.** `SetVariable`/`CheckVariable`/`SetPointVariable`/`CheckPointVariable`/
  `VariableExists` (`GSUtils.cpp:1753–1889`) are equivalent, including the empty-context
  `"{:.6}"` scope split with the optional colon, `MYAREA`/`LOCALS`/`GLOBAL`/`KAPUTZ`/area-name
  dispatch, `NoCreate`, and the `checkVariable → null` (invalid scope) convention the mechanics
  docs declare. The backing map is **case-insensitive** (`ieVarsMap.fold`, `core/ie_types.js:86–143`),
  matching `FixedSizeString<32, strnicmp>` + `CstrHashCI` (`includes/ie_types.h:103–110`) — the
  classic silent divergence is not present.
- **Script timers.** `TimerActive`/`TimerExpired` (erase on expiry, "expired timers become inactive")
  /`StartTimer` (`Scriptable.cpp:1654–1687`) match, including the 32-bit wrap (`Math.imul`) and the
  `GlobalTimer*` family with `ZERO_TIMER_IS_VALID`, `SetGlobalTimerOnce`'s context-less
  `CheckVariable` (an oracle oddity the port reproduces) and `SetGlobalTimerRandom`'s
  min/max form (algebraically identical to `Actions.cpp:147–163`).
- **Dialog engine.** `Dialog.{getState,findFirstState,findRandomState}` (`Dialog.cpp:17–53`),
  `DialogHandler.{initDialog,endDialog,dialogChoose,setSpeaker,setTarget,inDialog}` against
  `DialogHandler.cpp:30–460`: the section map (`{UserBit,Unsolved,Solved,Main}` under
  `JOURNAL_HAS_SECTIONS`, all-`Main` otherwise, matching `sectionMap {}` value-init), journal write
  (`Flags >> 16` group), the descending option scan with the textless re-check and
  `DialogOption`/`DF_OPENENDWINDOW`/`DF_OPENCONTINEWINDOW` flags, the reversed install, the
  `SetInterrupt(FALSE)`/`BreakInstants`/`SetInterrupt(TRUE)` action envelope with
  `ACF_REALLOW_SCRIPTS` on the last action, `DF_POSTPONE_SCRIPTS` on a final transition, external
  link redirection (original target → area by dialog → `interdia` banter → PST item), `TalkCount`/
  `InteractCount` consumption and the `CS_DIALOG`/`DF_*` teardown all match. The file's own test
  suite passes (8/8) and its assertions really pin those laws. **DLG versions**: v1.0 vs `0x34`
  (v1.04) header detection, the `Flags` dword only in v1.04, the
  `FORCE_DIALOGPAUSE`-derived default otherwise, and the TEXT/JOURNAL flag masking are correct
  (`DLGImporter.cpp:13–115` / `DLGImporter.js:238–305`), and `IE_DLG_*` bit values equal
  `Dialog.h:17–27`.
- **Journal.** `deleteJournalEntry` (INVALID clears all), `deleteJournalGroup`,
  `addJournalEntry` (find-by-strref, same-section no-op, SOLVED+group deletes the group and then
  appends, chapter from the `CHAPTER` global gated on `NO_NEW_VARIABLES`, the
  `\n[color=bcefbc]…` feedback markup cut at the first newline, `ONSCREEN_TEXT` vs
  `DisplayMarkupString`, the base string's sound) and the loaded-entry overload match
  `Game.cpp:1009–1127`.
- **AI - the premise of Q5 does not hold for this oracle.** `_blobs_/gemrb-master/gemrb/core/AI`
  **does not exist**, and no `ScriptedAI`/`GameAI` class exists anywhere under `gemrb/core`. In
  GemRB an actor's "AI" _is_ (a) the BCS slots evaluated by `TickScripting`/`ExecuteScript`,
  (b) the hard-coded overrides `Actor::OverrideActions` → `CheckCharmOverride`/
  `CheckConfusionOverride`/berserk/feeblemind (`Actor.cpp:3938–4035`), (c) `Actor::IdleActions`
  (`:3842–3879`) and (d) the action queue. All four are ported (`Scriptable.js:509–654`,
  `Actor.js:3719–3812`, `Actor.js:7671`, `Movable.js:555`), including the charm `Parameter2`
  whitelist, the 1..3 confusion roll with `HAS_EE_EFFECTS`, the round-gated re-confusion via
  `lastOverrideCheck`, the `StateOverrideFlag`/`Time` suppression, idle `HEAD_TURN` and
  `PlayExistenceSounds`. There is therefore **no missing AI layer relative to the oracle**; whether
  a monster "fights reasonably" is decided by its CRE-assigned general/default scripts
  (`CREImporter.js:605–613`, five slots as `CREImporter.cpp:1008–1012`) plus combat/pathing content,
  which is outside this subsystem.
- **GUI scripts.** Full module coverage: every `GUIScripts/bg2/*.py` and `GUIScripts/pst/*.py` has
  a JS counterpart (0 missing), and the flattened top-level set matches. The only empty _function
  body_ in the 28.8k LOC is `SetLoadScreen` (`LoadScreen.js`), which is `pass` upstream
  (`bg2/LoadScreen.py:16–17`); the six empty _arrow_ callbacks are documented upstream no-ops
  (`GUIOPTExtra.js:318,680` — "Cancel never saves the config", `GUIOPTExtra.py:76–79`;
  `LUSkillsSelection.js:393–394` — the nothing-to-assign early return that skips `SkillsRedraw`
  upstream too, `LUSkillsSelection.py:163–168`) or default `write` parameters
  (`Console.js:188,238`). 388 `setAction` sites exist; the `null` handlers I sampled
  (`GUIMG`/`GUIPR`/`Container` book/slot buttons) are `None` handlers upstream too. Names may be
  camelCased because `resolveGUIScriptFunction` (`boot.js:1055–1066`) resolves direct → decapitalised
  → a case-folded index, so a C++-side `RunFunction("GUIWORLD","DialogEnded")` still lands.
  **Answer to Q7: the JS GUI scripts are real ports, not shells; the remaining "button does nothing"
  risk sits in the _C++-side_ binding seams** (`boot.js` facade), which log
  `the facade has no '…' seam` rather than failing silently, and in host window services.
- **Engine purity.** No `node:`/DOM reference in `core/GameScript/**`, `core/Dialog*.js`,
  `core/Journal.js`, `core/ScriptEngine.js`; all presentation crosses `emit`/`displayString*`
  seams. Loops in `ParseBCS.readScript`/`readResponseSet`/`readResponse` all consume at least one
  line or break at EOF (termination provable), and `statTriggerLinks`' `ini` scan breaks on
  `readLine() === null`.

## Unverified / needs data

- **`GameScript.cpp` "measured depth 17.9%" vs hand `portPercent` 99%** (`port-status.md:80–82`).
  My sampling found the file's real content faithful, so I believe the census cannot see the
  tables (moved to `ScriptLinks`/`ActionLinks`/`ScriptTables`) or the text compiler (moved to
  `ParseText.js`) — but I did not audit the census script. _Settling it:_ run
  `npm run port:depth -- core/GameScript/GameScript.cpp --audit` (or read
  `scripts/port-depth.mjs`'s name→file resolution) and confirm the 17.9% is a mapping artefact;
  if it is real, there is an unported slice of the interpreter I did not find.
- **`port-status.md` "969 (100.0%) are proven … 0 (0.0%) unverified" vs the ledger's
  `ported` (i.e. unverified) rows** for `core/GameScript/{Actions,GSUtils,Objects,Triggers}.cpp`
  and `core/Scriptable/Container.cpp` in `port-manifest.unverified.json`. The two statements use
  different vocabularies ("methods with a body + a named test" vs row status) and I could not
  prove they are consistent. _Settling it:_ read `scripts/port-status.mjs`'s "mechanical ports"
  source and check which marker set it counts.
- **Bag/container and store dialogs.** I verified `Container`/`Store` dialog _entry_ paths only
  (`GetItemByDialog`, `setCurrentStore`/`getCurrentStore` seams are wired, `DialogHandler` redirect
  reaches items under `AREA_OVERRIDE`). I did not exercise a live `Container`/`Store` session —
  _settling it:_ one BG2:EE run opening a store and a bag, plus a `GUISTORE`/`Container` unit test.
- **Cutscene replay (UE-SCR-3) live impact.** The width of the drift depends on whether shipped
  content re-runs a non-actor block in one session. _Settling it:_ instrument
  `evaluateAllBlocks` and play the BG2:EE opening + a chapter transition.
- **`disableai` real intent** (UE-SCR-2): IESDP describes a cutscene AI toggle; implementing it would
  be a port _addition_, so the finding stays logging-only. _Settling it:_ a decision on whether
  the port wants the IESDP behaviour (and then a `found-issues`/`decisions` entry).
- **`hasEffect("State:Charmed")`** resolves through the name path
  (`OpcodeRegistry.resolveEffect` string → `{name, opcode:-1}`), which I read but did not execute;
  a wrong resolution would only affect `CheckCharmOverride`. _Settling it:_ a one-line probe
  asserting `resolveEffect("State:Charmed") === 3`.
- **Side observations outside this scope** (not counted as findings, recorded so they are not
  lost): the dialog test run prints `error [state:Actor] ApplyFeats: no GUI script engine` and
  `error [state:Inventory] Invalid item equipped...` per actor in a headless test — character/
  inventory reviewers may want to know that these are ERROR-level on a normal headless path.

## Recommended fix order

1. **UE-SCR-1** (P3) - retire a throwing script and log once; add the `decisions.md` entry. Small,
   prevents "monster stops fighting" being undiagnosable, and closes a rule-1/rule-21 gap next to
   an already-recorded deviation.
2. **UE-SCR-3** (P4→P3 if content re-runs cutscenes) - copy or unwind the inserted `SetInterrupt`
   pair so the cached response is immutable; pin with a two-run test. This is the only finding here
   whose effect grows with play time.
3. **UE-SCR-2** (P4) - give the three EE no-ops a once-per-name log line so the port is never quieter
   than the oracle.
4. **UE-SCR-4** (P4) - one comment block listing the port-only action keys (or restore the oracle
   spelling) and a `registration-parity` test with a documented allowlist, so the table stays
   diffable in one command.
5. **UE-SCR-5** (P4) - ledger rows (or an explicit, generated exception line) for the 87 GUI-script
   modules, so rule 7's single source of truth really is single.
