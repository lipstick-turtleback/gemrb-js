# BCS script execution

[Executable tests](../../test/scripting/bcs-interpreter.test.js) · [Record laws](../../test/scripting/bcs-interpreter.records.test.js) · [Evaluation laws](../../test/scripting/bcs-interpreter.blocks.test.js) · [Target resolution](../../test/scripting/bcs-interpreter.targets.test.js) · [Dispatch laws](../../test/scripting/bcs-interpreter.dispatch.test.js) · [Range units](../../test/scripting/bcs-interpreter.ranges.test.js)

[Specification](../index.md) · [Registrations](registrations.md) · [Action queue](action-queue.md) · [Events](events.md) · [Timers](script-timers.md) · [Object selectors](object-selectors.md)

The parser builds response blocks shared by script instances. The sender owns the current action and pending work. Numeric instructions only have meaning after linking the selected profile’s symbols.

## 1. BCS file format

A compiled BCS stream consists of tagged lines. SC encloses the script. Each CR contains a CO condition followed by an RS response set. Each RE supplies a weight and its own actions. Several responses can share the same condition. This synthetic BG2 example has one True trigger (0x4023), one weight-100 response and SmallWait(2).

```text
SC
CR
CO
TR
16419 0 0 0 0 "" "" OB
0 0 0 0 0 0 0 0 0 0 0 0 ""OB
TR
CO
RS
RE
100AC
83OB
0 0 0 0 0 0 0 0 0 0 0 0 ""OB
OB
0 0 0 0 0 0 0 0 0 0 0 0 ""OB
OB
0 0 0 0 0 0 0 0 0 0 0 0 ""OB
2 0 0 0 0"" "" AC
RE
RS
CR
SC
```

Preserve line boundaries. The opening AC touches the weight, the opening OB touches the action ID, and the first action string touches the fifth integer. The three null objects are the override recipient and the two action operands. The final numeric sequence represents int0, x, y, int1 and int2. The first number supplies the wait. Decode the trigger as index 35 and the action as index 83. See GemRB `core/GameScript/ParseBCS.cpp:103–195,198–278`, NearInfinity `src/org/infinity/resource/bcs/BcsAction.java:55–100` and WeiDU `src/bcs.ml:416–476,492–505`. The latter also shows the additional classic IWD rectangle.

The structural [`ParseBCS`](../../../engine/src/core/GameScript/ParseBCS.js)
reader consumes a `DataStream` and returns `{ responseBlocks }` with GemRB's
condition, response-set, trigger and action fields. `GameScript::CacheScript`
reads the `SC` prefix, then reads blocks until a line lacks the `CR` prefix.
It consumes each closing `CR` separately (`GameScript.cpp:1841–1855`).
`ScriptRuntime` supplies the stream and owns the reference-counted cache.
The cache compares resrefs case-insensitively and shares entries between
BCS and BS requests. Slot 4 selects the BS type for a party AI request.
A saved member therefore has to be read with their party slot (`GAMImporter.cpp:460–467`,
`CREImporter.cpp:736`). The port read them without it, so after each load `FIGHTER1` was missing and
`CLERIC1` was the shorter BCS of that name (SAVEAI-1, fixed r2209). The shared cache hides this in an
engine that built the party itself, so the test loads the save in a second one.
A missing or invalid resource leaves the slot inert and is retried on a
later load. Clearing a slot with an empty name or `NONE` releases its
reference. Library mode allows `NONE` as a resource name
(`GameScript.cpp:1804–1857`, `core/Scriptable/Scriptable.cpp:120–138`).

`Object` owns ten IDS fields, five filters, a rectangle and the unioned
name/variable/resref string (`GameScript.h:121–139`). `Trigger` and `Action`
start with zero numeric fields, a zero point, null object holders and empty
string unions; their `stringN`, `variableN` and `resrefN` names are aliases of
one value, not independent fields (`GameScript.h:141–212`). `MakeAction` is
the private constructor's factory (`GameScript.cpp:2410–2414`). Record dumps
preserve upstream field order and null-object formatting; the C++ canary and
action shared-pointer refcount have no JS lifetime analogue and are omitted
(`GameScript.cpp:2351–2435`). `ScriptRuntime.createScript` combines upstream's
constructor cache acquisition and destructor release: hits increment the
case-folded, type-independent cache key, and each successful slot releases
once on disposal (`GameScript.cpp:1804–1857`).

### Compiled selector layout

- `script.2da` supplies `ObjectIDSCount`, `ExtraParametersCount`,
  `MaxObjectNesting`, `HasAdditionalRect` and `HasTriggerPoint`. A selector
  starts with `ObjectIDSCount - ExtraParametersCount` IDS values and the
  configured filter count. A rectangle, when enabled and present, gives
  left, top, right and bottom. The reader subtracts the origin to get the
  width and height. The quoted name comes next, followed by trailing IDS
  values. BG2 has seven IDS values and five filters. IWD2 puts eight
  IDS values up front and two after the name
  (`GameScript.cpp:1670–1696`, `ParseBCS.cpp:48–101`).
- Object integers scan digits and minus signs up to 32 bytes, then consume
  one separator even if the token was empty. The IWD2 object name
  `"0.0.0.0 "` resets to empty. A selector is null if its name, first
  filter and all primary IDS fields are empty. Its rectangle, subsequent
  filters and trailing IDS fields do not affect that check
  (`ParseBCS.cpp:16–46, 76–100`, `GameScript.cpp:2375–2388`).

### Trigger and action records

- Trigger fields are ID, int0, flags, int1 and int2, then an optional
  `[x,y]` for PST and two quoted strings. Mask the ID with `0x3fff`
  and discard IDs at or above 300. Trigger metadata marks a null selector
  as `TF_MISSING_OBJECT` when an object is expected. All compiled triggers
  carry `TF_PRECOMPILED` (`ParseBCS.cpp:103–141`).
- `NextTriggerObject` uses the first matching definition in the override
  table. The shared table starts with `0x40e0`, or 224 after masking.
  `0x406b` is `NumInPartyGT`. A pending selector applies to the next
  trigger before that trigger's ID is checked, so consecutive override
  opcodes behave differently from two independent overrides. Replacing
  the selector leaves the recipient's decoded flags intact
  (`GameScript.cpp:1594–1606`, `ParseBCS.cpp:151–164`, shared
  `gemtrig.ids:3`).
- **Port deviation (owner directive, rule 25): the Enhanced Editions.** BG:EE and BG2:EE declare
  `NextTriggerObject` in their own `trigger.ids` (`0x40e0`), and upstream's `gemtrig.ids` for them is
  empty. Upstream therefore never recognises it, and 119 conditions of BG2:EE never hold, among
  them the companions' combat scripts. The port takes the ID from `trigger.ids` there. The next
  trigger is then evaluated as that object and keeps its own selector, because the scripts write
  `NextTriggerObject(FarthestEnemyOf) Range(NearestAllyOf(Myself),15)`. When the object is not
  found, the trigger is false, negated or not. IESDP (`bgeetriggers`) and WeiDU's `TriggerOverride`
  describe it the same way. Classic games and IWD2 keep upstream's rule.
- Response weights and action IDs parse as saturated unsigned decimal
  values of 8 and 16 bits respectively. Actions follow only when `AC`
  immediately follows the weight. Each action's parameter line is followed by
  one more line that the reader consumes without validating: a bare `AC` line
  between actions, and the `RE` that ends the response after the last one
  (`ParseBCS.cpp:273–275`). That is why the example above has no `AC` line of
  its own — its single action is followed by `RE` directly — and why a
  multi-action response written without the separators misparses every action
  after the first. Three selectors precede int0, x, y,
  int1 and int2. Invalid action IDs at or above 500 become zero.
  `AF_SCRIPTLEVEL` marks int0 as -1 until execution. `AF_HAS_OBJECT` marks
  `ACF_MISSING_OBJECT` when the first two slots are empty. All compiled
  actions carry `ACF_PRECOMPILED` (`ParseBCS.cpp:217–278`).
- Trigger and action strings are lowercased. An empty first quoted string
  makes the C scanset stop, leaving the second string empty. The JS reader
  bounds fixed-width string writes, checks layout counts and stops reading
  actions at EOF if a response is truncated. Upstream stamps
  `TF_MISSING_OBJECT` from `triggerflags[triggerID]` **before** it discards an
  ID at 300 or above (`ParseBCS.cpp:138` then `:140`), and `triggerflags` is a
  300-entry `std::array` (`GSUtils.h:38`), so a corrupt ID is an out-of-bounds
  read; the port tests the ID first (`ParseBCS.js:234`), and the [records
  test](../../test/scripting/bcs-interpreter.records.test.js) pins that order
  with a flags table that throws when indexed out of range
  (`ParseBCS.cpp:115–139, 248–273`, `GameScript.h:89`).

## 2. Script slots

`Scriptable.h:32-41`, `scrlev.ids`: `SCR_OVERRIDE 0, SCR_AREA 1,
SCR_SPECIFICS 2, SCR_RESERVED 3, SCR_CLASS 4, SCR_RACE 5, SCR_GENERAL 6,
SCR_DEFAULT 7, MAX_SCRIPTS 8`. The ordinary area script uses slot zero. Actors have up to eight slots. Follow the [script pass](../runtime/tick-loop.md#5-scriptable-update-and-scheduling) for dialogue, cutscene and party AI restrictions. A running override and a busy sender with IF_NOINT can suppress the whole loop. A queued action alone does not determine the done result. The script can still continue to another slot.

## 3. Per-tick evaluation

Each active `GameScript::Update` with a loaded script draws
[`RandomNumValue`](../runtime/random-draws.md#script-visible-randomness) once. Trigger handlers share it across the blocks evaluated
by that invocation. A fresh block can replace a busy queue only when
the sender is interruptible and the block differs from the last one selected —
it calls `Stop()` first (`GameScript.cpp:1921`), which clears the queue with
cancellation mode zero and drops the path. Otherwise the update sets `done` and returns false. A continued block leaves
the queue and the recorded block index alone. The continue value can carry
into the next script slot (`GameScript.cpp:1867–1935`).

For SetGlobalRandom and its Plus alias see [assignment and arithmetic](variables.md#assignment-and-arithmetic). `SetGlobalTint` sets the window
manager's fade color to the three byte-sized operands and opaque alpha
(`Actions.cpp:5742–5746`, `RGBAColor.h:14–25`).

`Trigger::Evaluate` returns an integer. Negation converts it to a boolean.
The first encounter with an unimplemented trigger warns, returns zero and
installs the false handler. A subsequent negated call can therefore return
true. A result greater than one starts an OR group of that many operands.
BG2 evaluates all operands even after a success. IWD2 skips the remaining
evaluations under `EFFICIENT_OR`. A second OR opener while one is pending
warns and fails if the earlier group has no match. At the end of an
unfinished group, warn and return its accumulated result
(`GameScript.cpp:2047–2126`).

### Responses and cutscenes

A set with a single response executes it regardless of its weight. A set
with several responses draws from the sum of their weights unless the sender
has a nonzero `weightsAsCases` value. That value selects the first exact weight
match and is reset on either a match or a miss, with no random fallback
(`GameScript.cpp:2128–2168`). Zero means "no case" upstream; the port also remembers that `Switch`
asked for it, because `OH4101.BCS` has a `RESPONSE #0`.

### The slots of an area script

`SetAreaScript` takes a number of `ASCRLEV.IDS`: 0 DEFAULT, 1 GENERAL, 2 RACE, 3 CLASS, 4 OVERRIDE.
DEFAULT is the area's own script and is asked last. OVERRIDE is asked first. Upstream uses the number
as a script level (`Actions.cpp:936–941`), and there level 0 is asked first and the area's own script
is level 7 (`AREImporter.cpp:1502`). Port deviation (owner directive, ASCRLEV-1): the number is
translated to levels 7, 6, 5, 4 and 0. The scripts of the Black Pits show the need. `ohb_506` replaces
the hub's script through DEFAULT and puts `ohbpost` in the same place when it is done.

Pass the selected actions to the [response dispatcher](action-queue.md#from-response-to-queue). It returns the Continue result to the block evaluator. A continued block can observe immediate writes before deferred work runs.

See [cutscene dispatch](cutscenes.md#script-dispatch) for the first-response path, conditional evaluation, runner lookup and non-actor wrappers.

## 4. Action dispatch and queue

Follow [action dispatch, waits and cancellation](action-queue.md) for all insertion paths, ActionOverride, direct execution, blocking state, sleep and death gates, cancellation and worked traces. A scriptable can process a pending action even on an update that skipped script evaluation.

The structural runner consumes decoded BCS records and receives the
opcode handlers, text generators and game-control services from the caller.
[Script scheduling](../runtime/tick-loop.md#5-scriptable-update-and-scheduling)
drives the runner from the outer tick. Headless tests drive decoded records
through slot evaluation and `Scriptable.processActions`.

### Opcode table initialization

Use the [linker](registrations.md#building-the-tables) to build the ordered symbol tables, bind handlers and apply overlays and metadata. The [event reader](events.md#lasttrigger-and-saved-trigger-metadata) describes how saved-trigger metadata updates LastTrigger.

`script.2da` configures the compiled and dialog object layouts independently.
Dialog names default to the compiled field names, and dialog field order
defaults to identity. Explicit order entries are one-based
(`GameScript.cpp:1666–1734`). The initialized parser, matcher and runtime
share the resulting dispatch metadata. The JS port treats out-of-range
action and object indices as invalid and lets per-game tables become
unreachable with their runtime.

### Text action and trigger compilation

**Numbers used twice (ACTIONID-1).** GemRB ships a short `gemact.ids` for the Enhanced Editions, and it stands whole for the shared one. The port
fills it up from the shared list, so that GemRB's own actions work there too. An entry stays out when the game's `action.ids` gives its number to another
action, `reserved()` aside: 394 is `SetTrackString` in the shared list and `MoveContainerContents` in the game.

`ParseText` compiles one statement into the same record shape as the
compiled BCS reader. Action lookup checks `gemact` before the main action
table. Trigger lookup uses the main trigger table and preserves a leading
negation. Lookup within each table scans backwards by the name through its
opening parenthesis (`ParseText.cpp:461–539`). The port's non-logging
`hasAction` capability lookup uses that same override-first name resolution.
`GameControl::CanRun` uses it for the cached `hasRun` probe
(`GameControl.cpp:287–293`), so an optional action absent from the game's table
is not reported as a scripting error; real compilation still logs invalid or
malformed actions.

- Integer parameters use the prototype's optional IDS suffix and accept a
  numeric token first. Point coordinates always parse as decimal.
  Values after the second integer overwrite the third integer slot
  (`ParseText.cpp:28–78,202–222,354–374`).
- Objects use script names, the dialog-specific IDS field order or
  innermost-first filters. A bracket nested under filters can leave
  `-1` as the first filter when the empty object token misses the IDS
  lookup. Matching skips negative filters. An omitted object at a closing
  parenthesis becomes Myself (`ParseText.cpp:80–146`,
  `Matching.cpp:73–76`).
- Actions normally use object slots one and two. ActionOverride transfers
  its recipient selector to slot zero of the inner action. Direct actions seed a
  global-ID selector and `GenerateActionDirect` fills the ID and invalidates
  the point (`ParseText.cpp:182–190,225–246,541–551`).
- Merged strings reserve six characters for scope and require the context
  immediately after a comma and quote. String parsing retains the original
  hash-delimiter rules. An action string stops at a comma, while a trigger
  string can include it (`ParseText.cpp:148–156,248–324,381–451`).

The engine binds text generation by default when initializing script
tables. The structural dialogue importer [splits dialogue text](dialog.md#2-runtime-objects) before compilation.
The JS compiler bounds text reads and rejects opcode IDs outside the
dispatch tables.

## 5. Instruction reference

Use the [action](registrations/actions.md), [trigger](registrations/triggers.md) and [object](registrations/objects.md) indexes to trace an instruction from its spelling to the function body and compare availability. For a numeric ID start with the actual game’s IDS. Resolve the winning registration and any overrides before assuming the behavior of another profile.

## 6. Port mapping

| Responsibility                     | GemRB.js source                                                                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stream and text decoding           | [ParseBCS](../../../engine/src/core/GameScript/ParseBCS.js), [ParseText](../../../engine/src/core/GameScript/ParseText.js)                                                                        |
| Table construction                 | [ScriptTables](../../../engine/src/core/GameScript/ScriptTables.js), [IDS reader](../../../formats/src/plugins/IDSImporter/IDSImporter.js)                                                        |
| Conditions, responses and dispatch | [GameScript](../../../engine/src/core/GameScript/GameScript.js)                                                                                                                                   |
| Per-sender scheduling and queue    | [Scriptable](../../../engine/src/core/Scriptable/Scriptable.js)                                                                                                                                   |
| Handlers and selectors             | [ScriptLinks](../../../engine/src/core/GameScript/ScriptLinks.js), [ActionLinks](../../../engine/src/core/GameScript/ActionLinks.js), [Matching](../../../engine/src/core/GameScript/Matching.js) |

## 7. Tests

- The record laws of section 1 are pinned case by case in the [records
  test](../../test/scripting/bcs-interpreter.records.test.js): ID masking and
  the 300 discard, the `NextTriggerObject` carry-over, weight and action-id
  saturation, and the metadata flags. The evaluation laws of section 3 — the OR
  group, the weighted/case response set and the two `Continue()` forms — are in
  the [blocks test](../../test/scripting/bcs-interpreter.blocks.test.js). The
  `GetScriptableFromObject` operand law of section 9 (empty → sender,
  named-unresolvable → null, no handler fallback) is in
  [the target-resolution test](../../test/scripting/bcs-interpreter.targets.test.js).
- Parse the synthetic block in section 1. Assert one condition, one weight-100 response, three null selectors, int0 = 2 and action ID 83. See the [stream tests](../../../engine/test/parse-bcs.test.js).
- Trace first-match and Continue across two slots. Compare busy cases with IF_NOINT, the same response block and a different block. Record done separately from changed and inspect [event clearing](events.md#evaluation-and-clearing).
- Verify the [wait trace](action-queue.md#blocking-waits), then replay a protected queue and check the retained suffix and target state. For weighted response tests record [random draws](../runtime/random-draws.md).
- Compare authored scripts with the profile’s linked slots. Count unbound and inline-only IDs separately before classifying a missing implementation.

## 8. Script engine law census (rounds 56–57, landed)

Sections 8–21 began as round notes written against the retired simulation. Their upstream law and `File.cpp:NNNN` cites still hold. Their port remarks were re-pointed at engine code on 2026-12-13 and again in wave 10, which still found five of the sim's module names in them (`movable.js`, `pathfinder.js`, `script-triggers.js`, `script-actions.js`, plus `thieving.js` for the disarm verb); the replaced sim remarks are [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/bcs-interpreter-sim-remarks.md). A passage that still says "the retired sim" is history, kept for context.

- [Wait operands](action-queue.md#blocking-waits) use int0. The earlier simulation read int1.
- **Same-cell stop law** (`Movable.cpp:768` `Movable::WalkTo`): when the
  destination shares the current searchmap cell with the actor (`:823–828`),
  upstream calls `ClearPath(true)` — clearing **both** the path _and_
  `Destination`, cancelling the pending search and, from a WALK/RUN stance,
  resetting to AWAKE (`Movable.cpp:934–960`) — turns the head to face the point
  and returns; `InMove()` stays false. The limb is
  `core/Scriptable/Movable.js:365–373` and it runs **before** any search is
  filed, which is what makes the opcode behave: `FindPath` answers an empty
  path for a same-pixel or same-tile request (`PathFinder.cpp:320,327`;
  `PathFinder.js:432`), and an empty path is _no movement_, not a stop with a
  head-turn (`Movable.js:515,525`). Pins: `r1449-walkto-guards.test.js:78` (the
  limb) and `find-path.test.js:234` (the empty route). The mover-side law has
  its home in [movement and pathfinding](../world/movement-and-pathfinding.md);
  this page only records why a `MoveToPoint` depends on it. The structural
  engine distinguishes [Stop from ClearPath](action-queue.md#cancellation-modes).
- [SetInterrupt](action-queue.md#script-facing-controls) changes IF_NOINT. A nonzero operand enables interruptions.
- **Dialogue family** (0x8 `Dialogue`, 0xC6 `StartDialogueNoSet`,
  `Actions.cpp:2048`/`:2320`): the engine resolves the speaker and target in `beginDialog` (`core/GameScript/GSUtils.js`). `TalkCount` rises in `DialogChooseInitial` under `DF_TALKCOUNT` (`DialogHandler.cpp:239–266`, engine `DialogHandler.js`), after the top-level condition is chosen, so `NumTimesTalkedTo` (trigger 0x39) counts openings, not completions.
- **`NumTimesTalkedTo` family** (`Triggers.cpp:1357/1371/1385`, disc ids
  0x39–0x3b): compares the operand's (default sender) `TalkCount` against
  int0 **unsigned** (`(ieDword) int0Parameter`) — a negative int0 wraps and
  only ever satisfies `LT`.
- **Contact distance is an action law, not a trigger law**:
  `PersonalDistance` (`max(0, hypot − c2r(a) − c2r(b))`, contact at 24px
  with circleSize 1; port `personalDistance` in `core/Core.js`) gates `Attack`'s walk-or-swing limb
  (`Actions.cpp:5323` → `AttackCore` GSUtils.cpp:1542–1632: walk while
  `!WithinPersonalRange(attacker, target, weaponRange)`, `weaponRange =
GetWeaponRange(equipped)`, **+10 for doors/containers**, `:1598–1601`,
  limb `:1614`); the engine's `AttackCore` (`core/GameScript/GSUtils.js`)
  reads `getWeaponRange` and adds the same +10. (The retired sim read no ITM
  range and walked to full contact.) `GetVisualRange`
  caps **spell** casting distance instead (`Spell::GetCastingDistance`
  `Spell.cpp:333/353`), riding the CRE-import-seeded 28 ft
  (`CREImporter.cpp:827`, see §10 — an earlier draft of this section
  wrongly applied the cap to `Attack` and claimed the stat was never
  seeded; corrected round 63).
  `See` (0x1c, pre-existing) resolves its operand through
  `GetTriggerObject`'s default-to-owner law (EE-layout selectors need it);
  its distance/LOS limb landed round 59 (§10); `Near` is not ported.

## 9. Timers, state and status batch (round 58, landed)

Full-disc census first (script probe over the demo KEY): **2725 `.bcs`
files, 0 parse failures**; 187 action opcodes in 30108 occurrences and 117
trigger opcodes in 27678 — the shipped usage that sized this batch. How many of
them the port binds today is a progress number, not a law: [port
status](../../../../docs/engine/port-status.md) measures it. The batch picked the
highest-usage opcodes whose models already exist: `SetGlobalTimer` (213),
`StartTimer` (20), `StartCombatCounter` (2) and triggers
`GlobalTimerExpired` (362), `StateCheck` (720), `HPPercentLT/GT/EQ`
(346/3/1), `AreaCheck` (309), `CombatCounter/GT/LT` (223/1/—), `Exists`
(141), `GlobalTimerNotExpired` (49), `TimerExpired` (15), `NotStateCheck`
(3). Deferred with reasons: `HaveSpell` (2393) needs the spellbook;
`Clicked` the host; `PartyHasItem` inventories (landed round 78, §15);
`Contains`/`Opened`/`OpenDoor`/`CloseDoor` the container & door-scriptable
model; `LeaveAreaLUA` the worldmap; `RealSetGlobalTimer` (29) +
`RealGlobalTimerExpired` (21) the GemRB `RealTime` clock (**resolved round 76 — §14**; the engine
reads `Game.realTime` in `VariableLinks.js` `compareTimer`); visual/cutscene
families the host.

- [Script timers](script-timers.md) specifies numeric timer consumption, variable comparisons, clock selection and action bindings. Test the equality case when two conditions share an expiry tick.
- `StartCombatCounter` (0x113) **ignores its parameter** and is really
  `PlayAreaSong(AreaSong::Battle, true, true)` (`Actions.cpp:1914–1919`);
  the engine binds it in `ActionLinks.js` as
  `area.playAreaSong(AreaSong.Battle, true, true)`.
- **`StateCheck` (0x37) is a bitmask over `IE_STATE_ID` (206)**
  (`Triggers.cpp:2576–2588`): `stat & int0` on the operand (default
  sender), non-actor/unresolvable → false. **`NotStateCheck` (0x38) is
  NOT its negation** (`:2606–2618`): it fires on `stat & ~int0` — the
  actor holds some state bit _outside_ the mask — so an actor with zero
  states fails both arms.
- **`HPPercent{EQ,GT,LT}` (0x2c–0x2e)** compare against
  `GetHPPercent` (`Triggers.cpp:2072/2085/2100`, `GSUtils.cpp:119–134`):
  non-actor → 0; `maxHP < 1` → 0; current HP `< 1` → 0; otherwise integer
  `hp×100/max`. GemRB's "current HP" is `GetBase(IE_HITPOINTS)` because
  its damage is an `AT_ADD_PERMANENT` effect on the _base_. The engine's
  `GSUtils.js` `getHPPercent` reads `getStat(IE_MAXHITPOINTS)` (modified max)
  and `getBase(IE_HITPOINTS)`, with the same signed int32 wrap as
  `GSUtils.cpp:134`. `int0Parameter` casts unsigned. On a match the
  `StatTriggerLinks.js` handlers call `setLastTrigger(TRIGGER.hpgt, …)` as
  upstream does.
- **`AreaCheck` (0x7e)** (`Triggers.cpp:2826–2833`): current area
  script-resref equals `str0`; BG2 ARE headers carry no script-ref, so
  GemRB's area resref **is** the area name and the disc scripts compare
  names — case-insensitive (ResRef equality). No current area → false.
- **`CombatCounter` (0x83), `CombatCounterLT` (0x84), `CombatCounterGT`
  (0x85)** (`Triggers.cpp:3302–3315`): unsigned (`(ieDword) int0`) compare
  against `Game->CombatCounter` — the engine's `Game.combatCounter`, reset to
  150 while the party attacks and decremented per update (`Game.js`); kept via `>>>0` like the `NumTimesTalkedTo`
  family.
- **`Exists` (0x0d)** (`Triggers.cpp:347–354`): true while the operand
  resolves (dead actors resolve until removal).
- **`GetScriptableFromObject` operand law, corrected round 58**: an
  _empty_ object operand defaults to the sender, but a **named object that
  fails to resolve is NULL and every O: trigger returns false on it**
  (`if (!scr) return 0` at all call sites). The previous
  `resolveObject(...) ?? owner` shape in `HPEQ/GT/LT` and
  `NumTimesTalkedTo/GT/LT` wrongly fell back to the sender in the second
  case. The engine encodes it in two places: `Matching.getScriptableFromObject`
  (`Matching.js:348–361`) never substitutes the sender for a name it could not
  resolve, and each handler answers `0` on the null
  (`StatTriggerLinks.js:1544–1557` for `HPPercent`). Pinned in
  [the target-resolution test](../../test/scripting/bcs-interpreter.targets.test.js):
  empty operand → sender, named-unresolvable → `null`, and `HPPercentLT 60` at
  10 % HP answers 0 for the missing name and 1 for the empty one.
  `See`/`Range`/`Entered` and other `GetTriggerObject` consumers keep their
  existing behavior for now.

## 10. Vision, time, identity and queue housekeeping (rounds 59–63, landed)

This batch was forced by a phantom boot-time dialog on the web host (an
AR0602 duergar block firing `StartDialogueNoSet` NPC↔NPC); digging the real
activation laws out of GemRB produced the map-level spec
[`area-activation.md`](../world/area-activation.md). Trigger-side additions:

- **`See`/`Detect` (0x14/0x15)** = `SeeCore` with flags `GA_NO_DEAD|GA_NO_HIDDEN`
  / `2` only (`Triggers.cpp:2391–2401`). `SeeCore` (`GSUtils.cpp:606–650`):
  null ⇒ 0; dead filtered unless `int0` nonzero (Detect); **different area
  ⇒ 0**; then `CanSee`→`WithinRange` with feet = `GetStat(IE_VISUALRANGE
= 147)`, seeded **28** by CRE import (`CREImporter.cpp:827` ←
  `VOODOO_VISUAL_RANGE`, `Scriptable.cpp:34`; `GetVisualRange`
  `Scriptable.cpp:1647–1655`); `WithinRange`
  (`Core.cpp:201–205` + `Feet2Pixels :175–181`) is an **ellipse**:
  `(dx/16)² + (dy/12)² ≤ feet²` in searchmap px. `CanSee`'s final limb
  `return map->IsVisibleLOS(target->SMPos, Sender->SMPos)`
  (`GSUtils.cpp:598`; SIDEWALL blocks, `Map.cpp:2305–2308`) landed in round
  93 (audit P08) via `Map::isVisibleLOS` (`movement-and-pathfinding.md` §7, the
  round-67 ray also gating `Attack`) — but only for **ACTOR senders**: a
  non-actor sender takes `los = HasFeature(RULES_3ED)` — false on BG2 — and
  `CanSee` returns 1 on the range check alone (`GSUtils.cpp:583–597`, the
  iwd2 ar6102 SeeDeadMandal comment). LastSeen/LastMarked/LastTrigger
  bookkeeping remains skipped (no objects bag).
- **`Range` (0x1b)** (`Triggers.cpp:1545–1590`): both ends convert to
  `SearchmapPoint` — `Pos/16` and `Pos/12`, truncated (`Region.h:96–100`) — and the
  **squared tile** distance is compared with `(int0+1)²`
  (`SquaredDistance` is plain dx²+dy², `Geometry.cpp:67–72`), DiffMode on **int1**
  (0 ≤ 1 == 2 < 3 > 4 ≥ 5 !=); null or cross-area ⇒ 0. So the unit is a 16×12 px
  tile, not a pixel: `Range(4)` reaches five tiles (80 px on x, 60 px on y) and
  `Range(0)` still accepts a target one tile out, because the bound is 1. Port:
  `core/GameScript/StatTriggerLinks.js:683–719`, [pinned here](../../test/scripting/bcs-interpreter.ranges.test.js).
  The retired sim used Manhattan px and always-≤; the law replaced both (this
  alone kills the phantom dialog's 90-ft trigger).
- **Clock family** (`Triggers.cpp:3272–3295`) rides `GemRB::Schedule(mask,
GameTime)` (`core/Interface.cpp:908–909`, fields at `Interface.h:109–110`): `hour_sec = 300`, `hour_size = 4500`,
  day = 7200 s; JS equivalent `1 << Math.floor(((t − 2250) >>> 0 / 15 % 7200) / 300)`
  — 2250 = the dawn hour offset GemRB folds into `GameTime`
  (`Interface.cpp:908–911`). **Upstream quirks verbatim**: hour 0 = the
  end-of-day alias of 24; `TimeGT(h)` valid 0..22, mask `bits h..23`;
  **`TimeLT(h)` valid 1..23, mask `bits 0..h−2 | (1 << 23)`** — the ORed
  end-of-day bit makes `TimeLT(1)` fire **only** in the hour-24 window
  (`0xFFFFFFu >> 24 == 0`); out-of-range h ⇒ 0.
- **Stat compare family — operand-slot law** (verified against every body):
  the text dump prints int0 first, but `CheckStat{,GT,LT}` (`Triggers.cpp:2158–2192`)
  read **int1Parameter = stat**, **int0Parameter = value**, operand defaults
  to sender; compares are **signed** (`(ie dword)`) — negative stats pass;
  **`CheckStat` refuses `IE_ENCUMBRANCE (71)` outright** (`:2181`, returns 0).
  `XPGT`/`XPLT` (`:2125/2129`) are the **unsigned** (`ieDword`) family over
  `IE_XP (44)`: `0x80000000` is a huge XP total. `LevelGT` (`:2335–2345`)
  averages the positive multiclass level slots (`(L1 + L2 + L3) / n`,
  n = positives, 0 ⇒ `GetLevel(false)`) vs `int0`.
- **`Alignment` (0xa2)** (`Objects.cpp:1204–1243`): two **independent nibble
  bands** — `(param & 0x0f) vs (value & 0x0f)` then `(param & 0xf0) vs
(value & 0xf0)`; a **zero** nibble in the operand is the wildcard, any
  other nibble is an exact compare (so `0x2f` matches only `0x2f`; the
  IESDP "group" reading is wrong).
- **`InParty` (0x67)** (`Triggers.cpp:316–325`): membership test against
  `Game->GetParty()` (operand resolves, else sender); **`InPartySlot`
  (0x68)** (`:337–352`): `party[int0] === target` identity (slot 0 is the
  first member).
- **`LeaderOf` (OBJECT.ids 2) = `objects.LastFollowed`**
  (`Objects.cpp:408–421`): subject = operand else sender; result =
  `area.GetActorByGlobalID(subject->objects.LastFollowed)`, empty list if
  unset. `LastFollowed` ("gemrb extension", `Scriptable.h:223`) is written
  **only** by `Follow` (`Actions.cpp:7184`), `RunFollow` (:7206),
  `ProtectObject` (:7243), `FollowObjectFormation` (:7277) and
  `MoveToObjectFollow`→`Actor::SetLeader` (`Actor.cpp:8199`, call at
  `Actions.cpp:1520`). **`Game::JoinParty` (`Game.cpp:436–`) does not set
  it**, and no GUIScript does — so town NPCs resolve `LeaderOf` to **null**,
  `See/Detect(null)` ⇒ 0, and the EE `AttackedBy(LeaderOf(GroupOf(Myself)))`
  greeting blocks **never fire** (`MatchActor` `Matching.cpp:393–456` →
  `DoObjectFiltering` `:54–93`: a filter yielding an empty list breaks the
  chain to `nullptr` ⇒ false). The engine's `LeaderOf` selector reads the stored `LastFollowed` (`ScriptLinks.js`), so it resolves to null the same way.
- **`AttackedBy` (0x2)** (`Triggers.cpp:3405–3411`): on match, records
  `objects.LastMarked` if target ≠ sender. The engine's `attackedBy` (`StatTriggerLinks.js`) matches the stored trigger with `matchTriggerWithObject` and sets `LastMarked` the same way.
- See [queue housekeeping](action-queue.md#cancellation-modes) for NoAction, ClearActions and ClearAllActions. [Journal entries](journal.md) are stored by the game.
- **Trigger-id binding law**: `TRIGGER.ids`/`ACTION.ids` on this disc are
  decimal except `0x2 AttackedBy`, `0x20 HitBy`, `0x2F Heard`; ids missing
  from the KEY fall back to the numeric-id handlers. The 0x4000 flag bit is never part of the opcode: the engine masks trigger ids with `& 0x3fff` (`ParseBCS.js`, `ScriptTables.js`). Handlers are looked up by the **split name** (before `(`).
  The bit is not thrown away: an IDS value that carries it marks that slot
  `TF_CONDITION` when the table is built, and again on the text path
  (`GameScript.cpp:1396–1427` then `:1600–1614`, `GameScript.h:257`).
  `MAX_TRIGGERS` is 300 (`GameScript.h:344`, the arrays at `GSUtils.h:33–38`), so a
  value that survives the mask at or above 300 is logged and dropped instead of bound.

Tests: `stat-trigger-links.test.js` carries the TimeLT/Alignment stat links and their
signed/unsigned split; [the registrations test](../../test/scripting/registrations.test.js)
pins the fourteen-bit mask and the `TF_CONDITION` upgrade (`16401 & 0x3fff = 17`).
The real-disc mephit retaliation and the `LeaderOf` refusal that the retired sim's
`combat-reactions-real-disc.test.js` covered have no current pin.

## 11. Typed IDS operands and the EQUIP family (round 64, landed)

**The typed-table law.** A `I:` operand whose prototype carries a `*name`
suffix resolves non-numeric text against the ids table of that name —
`ParseIntParam` (`ParseText.cpp:55–78`) → `GetIdsValue` (`ParseText.cpp:
30–53`): numeric literal wins; the `anyone` prefix is Nothing (0,
`ParseText.cpp:47–48`); otherwise `core->LoadSymbol(table)` **lazily** loads
the table by name. A missing table logs ERROR and returns **−1**
(`ParseText.cpp:43–44`); a loaded table with an unknown symbol also returns **−1**
(`IDSImporter.cpp:39–47`). `-1` is not a safe sentinel: `SetInterrupt` treats any
nonzero int0 as _enable_ (`Actions.cpp:6805`), so a missing `boolean.ids`
turns `SetInterrupt(FALSE)` into "enable interrupts" — the silent inversion
seen in the AR0603 console dump. The engine loads the table the same lazy,
synchronous way: `loadSymbol` in `core/Interface.js`
(`Interface.cpp:2042–2076`) logs an ERROR for a missing IDS resource, so the
−1 law is unchanged. (The retired sim compiled text asynchronously and needed
an eager per-table preload; AGENTS.md rule 11 cites that pattern as the thing
not to repeat.) The demo disc's real
prototypes reference `boolean`, `spell`, `slots`, `scroll`, `scrlev`,
`time`, `weather`, `gtimes`, `soundoff`, …; `boolean.ids` exists
(`0 FALSE 1 TRUE`).

**The EQUIP family is inert without inventories.** `EquipMostDamagingMelee`
(ids 149) and `EquipRanged` (174) wrap `Inventory::EquipBestWeapon`
(`Actions.cpp:6746–6762` → `Inventory.cpp:1798–1837`). Our placed CREs carry
no item-slot inventory: the melee scan (`:1814–1831`) finds nothing,
bestSlot stays `SLOT_FIST` (`:1800`), and `EquipItem(SLOT_FIST)` (`:1836`)
changes nothing for an unarmed actor; the ranged arm bails at
`CanEquipRanged` (`:1766–1793`) before any equip. Handlers therefore return
`"done"` with a DEBUG trace — a documented deviation pending NPC inventories

- `Item::GetDamagePotential`.

**Warning naming.** Binary records only carry numeric ids, so the
no-handler warning names the record from the linked ACTION.ids table:
`PrintAction` formats `Action: <id> <symbol>` (`GameScript.cpp:2208–2210`) and
the `Unknown ` warning prints it before installing the empty `NoAction` in that
dispatch slot (`:2316–2323`, `Actions.cpp:98–101`). The substitution is why an
unbound id warns **once**: the next dispatch finds `NoAction`, which does
nothing, and the ordinary non-blocking release still runs (`:2311–2315`;
[pinned here](../../test/scripting/bcs-interpreter.dispatch.test.js)).
The port's `executeAction` logs `Unknown Action: <id> <name>`
(`GameScript.js:654`) with the same two fields: `getActionName` is the linked
table's `symbolOf` (`ScriptTables.js:446`, `IDSImporter.js:66–68`), and an id
ACTION.ids does not carry leaves the name slot empty instead of printing
`undefined` (ledger BCS-WARN-1, fixed wave 14). **The arm is only reachable if nothing binds
the id.** Three names absent from the oracle's table — `continuegame`, `disableai` and
`waitforvoicechannel` — were bound as silent `() => {}` no-ops, which suppressed both the
warning and the `NoAction` install; they are unbound again and answer here (`PARTY-AI-ACTIONS-2`,
r2126). A binding is a decision to speak for the oracle, so a port extension for a name the oracle
lacks has to say so in code and in the ledger.

Tests: [the dispatch pin](../../test/scripting/bcs-interpreter.dispatch.test.js)
covers the name-from-the-linked-table limb, the once-per-id warning and the
installed `NoAction`. The typed-operand law itself is pinned by
`parse-text.test.js` (`SetInterrupt(FALSE)` → 0, `ANYONE` → 0, an unresolved
symbol → −1), which is where the `boolean.ids` table is exercised.

## 12. Weapon reach and the AttackCore walk-or-swing (round 65, landed)

**GetWeaponRange (Actor.cpp:7710–7712).** `min(weaponInfo[hand].range,
GetVisualRange())`, both in feet. `GetVisualRange`
(`Scriptable.cpp:1647–1655`) is the IE_VISUALRANGE (147) stat; CRE import
seeds 28 (`CREImporter.cpp:827` ← `Scriptable::VOODOO_VISUAL_RANGE`,
`Scriptable.cpp:34`). The other side, `weaponInfo[hand].range`, comes from
`Inventory::CacheWeaponInfo` (`Inventory.cpp:1433–1558`) reading the ITM
**extended-header Range column** (u16 @0x0e): melee ⇒ the striking header's
`Range + 1` (`:1529`), ranged ⇒ the launcher header's `Range + 1` (`:1497`
— "projectile has no effect on it"). The `+1` means the fists ITM (Range 0) reaches **1 ft**, and the bare-hand case is not a special limb because
`GetUsedWeapon` (`Inventory.cpp:1575–1613`) falls back to SLOT_FIST, which
`Actor::SetupFist` (`Actor.cpp:10172–10189`) always fills with a
`fists.2da` row (`GetFist(clamp(XP level | monk level, 1, MAX_LEVEL))`) —
a real ITM. So `GetWeapon` (`Actor.cpp:6428–6433`) never yields null for an
Actor and AttackCore's "Weapon unusable" limb is unreachable for an actor, though the engine ports it (`GSUtils.js` `attackCore`).

**The predicate geometry.** All distances are pixel-space vs. the
isometric ellipse: `Core::Feet2Pixels` (`Core.cpp:175–181`) =
`feet / sqrt((cos a / 16)² + (sin a / 12)²)` — 16 px/ft horizontally, 12
vertically, ~13.576 diagonally (same law the See trigger's ellipse uses).
`Core::WithinPersonalRange(a, b, feet)` (`Core.cpp:213–217`) =
`PersonalDistance(a, b) ≤ Feet2Pixels(feet, angle)`; `PersonalDistance`
(`Core.cpp:84–97`) is the px hypot minus **each** actor's
`CircleSize2Radius() × DistanceFactor` (4, `Core.cpp:43`), clamped to 0;
`Selectable::CircleSize2Radius` (`Selectable.cpp:18–25`) maps cs 1 → 3,
cs 2 → 4, else (n−1)×4.

**AttackCore (GSUtils.cpp:1565–1634), the walk-or-swing law.** After the
invisible/dead guard (:1576–1583, the trigger_targetunreachable limb) and the "Weapon unusable" limb
(:1585–1596: `StopAttack` + `EquipBestWeapon(EQUIP_MELEE)` + release +
`trigger_unusable` — ported, though unreachable for an actor, see above), it takes
`weaponRange = GetWeaponRange` (:1598; doors/containers +10 ft :1599–1601)
and then (:1612–1620): if the pair is in **different areas**, or **not**
`WithinPersonalRange(attacker, target, weaponRange)`, or fails
`IsVisibleLOS`/`CanSee` → `MoveNearerTo(attacker, target,
Feet2Pixels(weaponRange, angle))` and return; doors/containers that are in
reach bash the lock and release (:1620–1627); otherwise `FaceTarget`
(:1630), record `objects.LastTarget{,Persistent}` and `PerformAttack`.
`MoveNearerTo` (`GSUtils.cpp:1636–1676`) walks to the target's position
and, within one area, stops short by `Feet2Pixels(distance, angle)` **plus
3 × CircleSize2Radius for the mover, plus 3 × the target's when it is an
ST_ACTOR** — the lower DistanceFactor 3, so the walk ends still inside the
DF-4 PersonalDistance the swing predicate uses (no oscillation).
When the target is in another area the exit becomes the destination and the
stopping distance becomes zero before either radius can be added, even for
`FinalDistance` (`GSUtils.cpp:1657–1678`, `move-nearer.test.js`).
There is **no** post-walk recheck — the predicate simply re-runs on the
next action pass. Both `AttackOneRound` (`Actions.cpp:5242`) and
`AttackReevaluate` (`Actions.cpp:5404`) call AttackCore on **every** pass
of their hold windows, which is why the engine's `attackCore` (`core/GameScript/GSUtils.js`) is shared by every attack handler in `ActionLinks.js`; the swing itself is `Actor.performAttack`.

**Targets without a picture (HIDDENTARGET-1).** AttackCore lets go of a target that is dead, invisible to the
attacker, inactive or has its picture removed (`IE_AVATARREMOVAL`, `GSUtils.cpp:1569–1582`). Port deviation: for
`AttackReevaluate` the last of these does not count. SARGRD13.BCS orders the guards on the walls of Saradush to shoot
at `sarfakie`, a creature without a picture that stands for the besiegers and shoots back. IESDP says of opcode 271
that such a creature may still be targeted, and upstream's comment doubts the check for this action. The target takes
no damage (`Actor.cpp:4342`).

**InWeaponRange trigger (Triggers.cpp:3635–3660).** Resolve the object
(→ false when absent/not an Actor), then `range = 0`;
`if (GetWeapon(false)) range = GetWeaponRange(false)`;
`if (GetWeapon(true)) range = max(range, GetWeaponRange(true))` (the right-hand check itself is gated on `leftOrRight && IsDualWielding()` upstream; the engine's `StatTriggerLinks.js` handler ports both checks); return
`WithinPersonalRange(actor, tar, range)`.

**Port.** The engine's `attackCore` ports every leg above: the door/container
+10 ft and lock bash, the cross-area `MoveNearerTo` walk (`getTravelTo` +
`useExit`), the `IsVisibleLOS` and `CanSee` legs, the "Weapon unusable" limb and
the AC_NO_SOUND war cry (`playWarCry`). Tests:
`r1392-attackcore-rule12-logs.test.js`, `r1427-attackcore-guard-log.test.js`. The
round-65 sim deviation list and its disc pins are
[archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/bcs-interpreter-sim-remarks.md).

## 13. Doors: ARE record, Door model, BashDoor and the AttackCore lock-mount (rounds 69–71, landed)

**The `BashDoor` action (`Actions.cpp:6622–6667`; `AF_BLOCKING | AF_ALIVE`,
`GameScript.cpp:537`).** Guards first: sender must be an Actor and the operand
must resolve (`GetScriptableFromObject` null → release, `:6601–6611`). Then
the target-type fork picks both the goal point and the distance metric:

- `ST_DOOR`: `pos = door->GetClosestApproach(Sender, distance)`
  (`Door.cpp:352–361`) — the **nearer** of the two record `toOpen` waypoints
  by **plain hypot** (`Distance`, `Core.cpp` — no radius term anywhere).
- `ST_CONTAINER`: `pos = target->Pos`, `distance = PersonalDistance(*pos,
Sender)` — the **Point** overload (`Core.cpp:78–96`) subtracts only the
  **sender's** `CircleSize2Radius × 4`; the target's radius does not count.
- anything else → release (`Actions.cpp:6649–6651`).

If `distance > MAX_OPERATING_DISTANCE` (**40 px**, `GameScript.cpp:57`) it is
`MoveNearerTo(Sender, *pos, 40, MNT::None)` and return — and that is the
**Point overload** (`GSUtils.cpp:1684–1714`): a **raw `WalkTo(pos, 40)` with
no radius correction** (contrast the Scriptable overload `:1636–1679` that
adds 3 × mover radius, plus 3 × target radius for ST_ACTOR; §12). So a BashDoor
approach walks **onto** the waypoint/position; the walk keeps the action
queued while `InMove()`, releases the instant the walk refused to start
(`:1703–1713`). Otherwise `CureInvisibility` (`Actions.cpp:6660`) + `SetTargetMode
(Attack)` (presentation) + `TryBashLock(actor)` + `ReleaseCurrentAction()` —
**release on success and failure alike** (`Actions.cpp:6666`).

**`Highlightable::TryBashLock` (`Highlightable.cpp:134–167`, BG2 branch) —
shared by doors and containers** (engine: `Highlightable.tryBashLock`, `core/Scriptable/Highlightable.js`):
`bonus = GetStrengthBonus(2, IE_STR, IE_STREXTRA)` (the `strmod` col-2 row,
`mechanics/characters/stat-modifiers.md`; `LuckyRoll(1, 10, bonus, 0)`; **fail iff `roll <
LockDifficulty || LockDifficulty == 100`** (`:152` — 100 is bash-proof,
difficulty 0 is bash-friendly). Fail → `DisplayMsgAtLocation(failStr, FT_ANY,
XPCHANGE)` at the target, **nothing else** (the mount stays locked and
bashable). Success → `AddTrigger(trigger_unlocked, actor->GetGlobalID())` —
the **unqualified** call lands on `this`, i.e. on the **door/container**, not
the basher (`:165`), then `ImmediateEvent()` + `ResetTargetMode()`
(`:166–167`; the engine calls its `resetTargetMode` service). `Door::TryBashLock` (`Door.cpp:317–324`) is
the highlightable body with `DoorBashFail`/`DoorBashDone`, plus
`SetDoorLocked(false, true)` and `Flags |= DOOR_BROKEN` (16): the bash
**unlocks but never opens** the door, and because only `== 100` bails,
**bashing an unlocked door (difficulty 0) still succeeds** and leaves it
DOOR_BROKEN — upstream law kept verbatim. `Container::TryBashLock` (`Container.cpp:140–145`)
clears `CONT_LOCKED` (`SetContainerLocked(false)`, `:83–88`) +
`ContainerBashDone/Fail`, no BROKEN flag. The engine also ports `FaceTarget` (`:156`).

**AttackCore's lock-mount limb (`GSUtils.cpp:1599–1601, 1620–1627`) — now
implemented** (§12 cited it before the model existed): doors/containers take
`weaponRange += 10` ft, use the **Scriptable** MoveNearerTo walk limb (§12),
and once in range: `if (lockMount->IsLocked()) lockMount->TryBashLock
(attacker);` then `Sender->ReleaseCurrentAction()` — the release happens
**also for an unlocked mount** (`:1624`), so attacking an open door never
swings and never bashes: it just ends the action.

**`Door` model (retired `sim/doors.js`; the engine's is `core/Scriptable/Door.js`; record from `mechanics/resources/are-entities.md`).**
`scriptName` = ARE longName with whitespace stripped, 32 B truncated, **case
preserved** (`MakeVariable`, `ie_types.h:198–211`; `TileMap::GetDoor/
GetContainer` compare `ieVariable` case-insensitively `:96–102/:162–168`,
`ie_types.h:103`, `CString.h:184–189`); `Pos` = center of the current-state polygon's outline bbox (`Door.cpp:70–74`, engine `Door.updateDoor`); `isLocked()` tests the `DOOR_LOCKED` (2) flag,
`SetDoorLocked` flips it only when the state differs (`Door.cpp:144–160`).
Doors are ticked as upstream (`Map.cpp:424, 553`; engine `Map.js` calls `door.update()` for every door), and `AREImporter.js` installs the ARE `script` slot with `door.setScript`, so the `TRIGGER_UNLOCKED` (0x57) records queued on the door reach its script.

Tests: `door-verify.test.js`.

**Round 70 extension — OpenDoor / CloseDoor**: `OpenDoor`
(`Actions.cpp:2575–2594`, id 839 `GameScript.cpp:843`) resolves the object;
a **null door returns with NO release** (`:2576–2578` — quirk kept, the
action just never completes), an actor sender that `!TryUnlock` likewise
refuses to release (`:2583–2589`), then
`SetDoorOpen(true, false, Sender->GetGlobalID(), false)` — the only caller
with **`addTrigger = false`** (no `trigger_opened`/`trigger_harmlessopened`
on BCS open; the door's auto-unlock limb still runs, `Door.cpp:255–257`).
`CloseDoor` (`:2594–2611`, id 575) shares the null/unlock quirks but calls
`SetDoorOpen(false, false, 0)` with `addTrigger` default-true ⇒ BCS close
**does** queue `trigger_harmlessclosed` (0x9e) / `trigger_closed` (0x53).
Both release after a successful call. Full state machine (SetDoorOpen legs,
UpdateDoor paint + InfoPoint `INFO_DOOR`, ToggleTiles, TryUnlock party scan

- `DOOR_KEY` consumption, `tryPickDoorLock`, load-time paint):
  `mechanics/world/doors.md`.

**ToggleDoor + PickLock (round 71).** `ToggleDoor` (`Actions.cpp:2615–2657`,
registered `"nidspecial9"` + `AF_BLOCKING`, `GameScript.cpp:838` — an internal
hack with **no ACTION.ids entry**, table index 772) is the engine's door-**use**
action, queued only by `GameControl::HandleDoor` (`GameControl.cpp:2069–2097`)
after `door->AddTrigger(trigger_clicked 0x70, actor)` with
`int0Parameter = door->GetGlobalID()`. Law (full text `mechanics/world/doors.md` §8):
door looked up **by global ID** in the sender's area (`GetDoorByGlobalID
:2655`); **null door and unlock refusal both RELEASE** (unlike OpenDoor's
keep-running quirk); out of range **walks** (`MoveNearerTo` Point overload,
40 px `MAX_OPERATING_DISTANCE`, `MNT::None`); the refusal prints the iwd2
`DOOR_LOCKEDINFOTEXT` 0x8000 (`Door.h:33`) custom `LockedStrRef` ungated or
`HCStrings::DoorLocked` under `FT_MISC`, and queues `trigger_failedtoopen`
0xaf (`Scriptable.h:182`) on the **door** with the actor gid; success is
`SetDoorOpen(!IsOpen(), TRUE, actorGID)` — playsound TRUE and `addTrigger`
default TRUE, the **opposite** of OpenDoor's trigger-less pass — then
`SetWait(1)` before release. `PickLock` (`:2520–2569`, `"picklock"`,
`GameScript.cpp:848`) is the Pick-cursor action queued by `GameControl::
TryToPick` (`GameControl.cpp:1859–1865`; `Trapped && TrapDetected` →
RemoveTraps instead): ST_DOOR already-open → **silent release**, door pos via
`GetClosestApproach`, container pos = its `Pos` with the plain **no-radius**
`Distance` (`:2576–2579`), other types release; in range the pick runs **only
under `IsLocked()`** (`:2591–2594`, dispatch + XP law in §13 round-69 /
`mechanics/characters/thieving.md`), same walk branch, then `SetWait(1)` + release.
`RemoveTraps` (`:2472–2551`) **landed round 74** — the trapped-detected-door
verb runs the real BCS opcode; disarm is `Highlightable.tryDisarm`
(`core/Scriptable/Highlightable.js:367`, reached from the door verb at
`ActionLinks.js:8158`; a fail springs
the trap), ST_PROXIMITY unported (`mechanics/world/doors.md` §12). Correction (also
`decisions.md` 2026-11-10): the round-70
docs called an auto-close `Door::Trigger` timer backlog — **`Door` has no
`Trigger()` override**; doors only change state via scripts/GUI/boot/
BG1-`AutoLockDoors` (`mechanics/world/doors.md` §9).

## 14. The RealTime clock, AI-script swapping and the operating distance (round 76, landed)

**The trigger-id masking law.** BG2's `TRIGGER.ids` values carry the bit
`TF_CONDITION = 0x4000` (`GameScript.h:257`) — a **write-only dead flag**
(every trigger evaluation path ignores it; grepping the tree shows no
reader). `SetupTriggers` binds `i &= 0x3fff` and **ignores `i >=
MAX_TRIGGERS (300)`** (`GameScript.cpp:1398–1399`); `SetupActions` does **no
masking** — `ACTION.ids` values bind verbatim. Consequence on the demo:
`0x40B5/0x40B6/0x40B7` (RealGlobalTimerExact/Expired/NotExpired) bind at
masked **181/182/183**, and action 268/60/208 bind verbatim. Any ids-probe
must mask triggers and must not mask actions.

**Two clocks.** Use the [frame checks](../runtime/clocks.md#two-time-checks-per-frame) to update GameTime and RealTime. [Timer variables](script-timers.md#variables-that-store-deadlines) specify which clock each trigger reads. The round 76 simulation incremented realTime in worldTick. The engine now uses GlobalTimer.

The demo census recorded 29 RealSetGlobalTimer calls and 21 RealGlobalTimerExpired checks. Of the three real-time predicates only Expired occurred in the scanned scripts. The globaljaheiraromance scripts use 1, 10, 30, 3600 and 36000 seconds.

**`ChangeAIScript` (ACTION.ids 60, `Actions.cpp:897–904` +
`Scriptable::SetScript` `Scriptable.cpp:120–138`)**: `int0 >= MAX_SCRIPTS
(8)` → silent release; empty / `"NONE"` resref **clears the slot** (BG2
`UseAsLibrary = false`); otherwise the slot is swapped. The engine's `Scriptable.setScript` ports the running-script → `dead = true` lifecycle and the `AI_SCRIPT_LEVEL` flag.
Disc users swap `druidx` (slot 2), `wtarsgt` (slot 7) and clear slots 2/6/7
with empty resrefs.

**The 40 px operating distance.** `MoveToObjectNoInterrupt` (ACTION.ids 208,
`Actions.cpp:1484–1487`) is `MoveToObjectCore(..., IF_NOINT, false)`; both
it and plain `MoveToObject` (no users among the shipped demo scripts —
ported to complete the family) share the core (`GSUtils.cpp:1455–1503`): an unresolved
operand **releases with no interrupt** (the `R_ERROR` limb); then
`if (PersonalDistance(owner, target) < MAX_OPERATING_DISTANCE)` —
`MAX_OPERATING_DISTANCE = 40` px (`GameScript.cpp:57`) — `Interrupt()` (only
under `IF_NOINT`) and release; otherwise `WalkTo(dest + Int0/Int1 offset)`
**re-issued only if `!InMove || Destination != dest`**, and still-`!InMove`
after the call → release (+ `Interrupt()` under `IF_NOINT`). The distance is
**center-to-center after radii**: `PersonalDistance = hypot − 4·c2r(a) −
4·c2r(b)` (`Core.cpp:84–97`, `circleSize2Radius(1) = 3`), so a circle-size-1
pair releases below 40 + 24 = **64 px center gap**. `Interrupt()` clears
`IF_NOINT` (`Scriptable.cpp:595`). A cross-area target releases too (upstream's "avoid repeated expensive pathfinding" limb). The engine's `moveToObjectCore` (`core/GameScript/GSUtils.js`) ports the core without the sim's deviations: the operating-distance release no longer stops the walk. The demo's `tiana.bcs` passes empty operands, so the `R_ERROR` release limb runs without interrupting.

## 15. Inventory presence triggers (round 78)

- `PartyHasItem` (masked 66, `Triggers.cpp:1221–1233`) queries party
  inventories. `GetPartySize(true)` counts members without `STATE_DEAD`
  (`Game.cpp:145–150/513–525`), and so does `GetPC(i, true)`, so every living
  member is searched. Until upstream `b005405cc` a dead member hid the last living
  one ([LIVING-1](../world/party-rest.md#roster-indexing)).

- `HasItem` (97, `Triggers.cpp:1049–1085`) accepts actors and containers.
  Its empty resref selects the `HasItemType` ITM-flag branch, which is
  deferred. `Contains` (117, `Triggers.cpp:1024–1036`) accepts containers.
  Both follow the §9 sender default for an absent operand. A failed named
  lookup returns false. `Inventory::HasItem` compares case-insensitive
  resrefs and requires every bit in the optional `int0` CREItem flag mask
  (`Inventory.cpp:303–318`, `Inventory::HasItem`). An empty resref is a wildcard for `Contains`
  and `PartyHasItem`. The port covers direct items. GemRB also scans bag
  stores using the bag's resref as the store name (`GSUtils.cpp:372–396`),
  which is deferred with the store model.
- BG2's `script.2da` declares seven IDS fields and five object filters
  (`ParseBCS.cpp:48–58`). `DecodeObject` reads IDS fields first
  (`ParseBCS.cpp:53–58`). In the demo, a simple `Player1` or `Myself`
  filter occupies field 7 in either a trigger or an action. In a two-filter
  chain field 7 is the subject and field 8 the outer filter. The name field
  is independent of the numeric filters (`ParseBCS.cpp:72–80`). Named
  objects try a local actor first, then the local door or container
  (`Matching.cpp:151–160/280–302`). The engine's `Matching.js` then falls back to `Game.findPC` / `findNPC`, the global registry of `Matching.cpp:370–388`.

The demo census found 309 `PartyHasItem`, 198 `HasItem`, and 125 `Contains`
occurrences, all with named items and a zero flag mask. Of the `Contains`
calls, 91 use `Myself`. Container script scheduling remains deferred. Of
the `HasItem` calls, 34 use the unported `LastSeenBy(Myself)` selector
(OBJECT.ids 18). `PartyHasItemIdentified` has one user and calls the same
party scan with `IE_INV_ITEM_IDENTIFIED` (`Triggers.cpp:1236–1247`). Item
count triggers are also deferred. `NumItemsCore` counts actor or container
stacks and yields zero on a missing target (`GSUtils.cpp:2586–2604`), while
`NumItemsParty{,GT,LT}` sums the same living-party scan with bag lookups
enabled (`Triggers.cpp:894–931`). `Inventory::CountItems` sums charges
only for entries marked `IE_INV_ITEM_STACKED` (`Inventory.cpp:268–295`).

Tests: `inventory.test.js` covers the stack/charge counting this section relies on
(`CountItems`), `r1528-action-item-transfer-cluster.test.js` the transfer handlers,
and `r1707-gap-audit-pins.test.js` the deferred-trigger limbs. The compiled
DOOREXIT and AR1512 triggers against demo resources, the live transfer and the
dead-slot quirk that the retired sim's `script-inventory.test.js` covered have no
current pin. CRE item mounting is documented in [item-icons-and-trade.md](../items/item-icons-and-trade.md).

## 16. Compiled variable scopes

See [script variables](variables.md) for packing, store ownership, signed and unsigned comparisons, assignment, arithmetic and save records. [Script timers](script-timers.md) covers deadlines and presence tests.

The real-disc test loads AR0602, runs its authored `OnCreation` block
and checks `AR0602:NEWGAME` on tick one. A later pass sets
`AR0602:TAKEIMPORTITEMS` and `GLOBAL:CHAPTER`. This proves those quest
flag writes. GemRB stops at the first selected response unless it ends
with `Continue()` (`GameScript.cpp:1889–1934/2183–2204`). The opcode
body is empty (`Actions.cpp:1957–1959`). See [action dispatch](action-queue.md) for ordering across continued blocks.

AR0601's Air Mephit (`MEPAIR01`) also exercises the corrected variable
law. Slot 4 checks `LOCALS:AIRMEPHITCOMBAT` before `ReallyForceSpell`
3943 and sets the local to one. That value allows the close-range
`ForceSpell` 3942 block. The real-disc combat test loads those spells
and their projectile definitions before advancing the synchronous
headless clock, then verifies the actor targets and damages the PC.

## 17. Encounter allegiance and targeting

- `Enemy()` on an actor removes its `State:Charmed` effects and sets
  base `IE_EA` to `EA_ENEMY` (`Actions.cpp:872–883`). The BG2 charm
  effect is opcode 5 (`FXOpcodes.cpp:720`). The engine's handler (`ActionLinks.js`) removes every `State:Charmed` effect and calls `setBase(IE_EA, EA_ENEMY)`. Party members get `EA_PC` from `JoinParty` (`Actions.cpp:3116`).
  `Ally()` shares the removal step and protects familiars
  (`Actions.cpp:885–894`). The latter action is pending.
- `NearestEnemyOf` and the ranked variants classify the subject and
  candidates by `IE_EA`. Values at or below `EA_GOODCUTOFF` (30)
  oppose those at or above `EA_EVILCUTOFF` (200). Neutral subjects
  have no enemies (`Objects.cpp:855–903`, `GSUtils.cpp:1954–1962`,
  `Matching.cpp:721–769`, `ie_stats.h:20–40`). The engine applies schedule and creature-protection exclusions as
  described in [Script object matching](object-selectors.md). The
  player uses the standard 28-foot visual range (`CREImporter.cpp:827`).

### Deactivation

`Deactivate()` hides a resolved actor. A missing target goes to GemRB's
ambient-animation fallback (`Actions.cpp:2793–2818`). The browser
implements actor hiding. Ambient, container and region variants remain
pending. AR0601 can deactivate Malaaq after the opening transfers him
from AR0602. An explicit AR0601 preview has no actor to hide.

## 18. Compiled action overrides and the opening cell

The [override contract](action-queue.md#actionoverride) covers recipient selection, operand copying, action protection and sleep checks. In the demo Unlock can execute during insertion while OpenDoor queues. A prior queued action can delay both. Packed variable operands survive forwarding.

- `Unlock` clears the selected door or container lock
  (`Actions.cpp:2372–2388`, `Container.cpp:83–90`). The engine passes `playsound = true` for doors (`setDoorLocked(false, true)`) and none for containers, as upstream does. Opening the door and changing its impeded
  cells remain the work of `OpenDoor`.

### Cutscene runner

[Cutscenes and player control](cutscenes.md) owns mode changes, dispatch, failure behavior and cleanup. The [BG2:EE opening](cutscenes.md#opening-sequence-on-bg2ee) demonstrates both evaluation paths. For the demo, see [campaign actor loading](../world/area-activation.md#persistent-npcs-at-campaign-boot) and the [opening sequence tests](../../../engine/test/boot-scripts.test.js).

### Recruitment after the rescue

In the demo `IMOEN10`, the final transition from state 13 runs
`JoinParty()`. The original `PDIALOG.2DA` gives IMOEN the joined
dialogue `IMOENJ`. Choosing the first visible reply at each prompt
and accepting each continue follows states 0, 1, 2, 6, 9, 10, 18,
26, 14, 25, and 13. The first reply also runs
`EraseJournalEntry(465)`, which delegates to the existing journal
deletion law upstream (`GameScript.cpp:664`, `Actions.cpp:3869–3872`).
The action checks that its actor is in the current
area, sets `MC_BEENINPARTY` and `EA_PC`, and applies that dialogue
column before adding the actor to the party
(`Actions.cpp:3100–3142/3734–3742`). `Game::JoinParty` enables
exploration, emits the join trigger once, removes the actor from
the NPC store and appends the same instance to the party order
(`Game.cpp:436–477/494–508`). A normal scripted join leaves the
selection alone. The join trigger is stored on the game sender (`Scriptable.h:120`, `Triggers.cpp:3525–3528`). The engine ports both halves: `joinPartyCore` (`core/GameScript/ActionLinks.js`, shared by `JoinParty` and `JoinPartyOverride`) covers the area guard, `MC_BEENINPARTY`, `EA_PC`, the DPLAYER scripts and the `pdialog` join file (`25JOIN_DIALOG_FILE` under ToB). `Game.joinParty` (`core/Game.js`) covers kit refresh, quickslots, the join date, protagonist portrait replacement, the `JP_OVERRIDE` NPC removal and the party append. Tests: `join-party.test.js`.

The active engine opening test now verifies recruitment explicitly after
pressing the final End button. The earlier check only verified that the dialog
closed and the PC could walk; the boot bridge's direct-close callback had
discarded the final transition, including `JoinParty()`. End and Continue now
both select `DialogOption`, following `GUIScripts/GUIWORLD.py:69–105`.
`PDIALOG.2DA` and the creature's joined/post-party dialogue variants are prepared
before actor import so the synchronous action can set `IMOENJ` and later load
it. Party roster diagnostics observe actual joins and departures once per
change and emit nothing during idle ticks.

## 19. The Take*/Give* family and the shared MoveItemCore (rounds 97–99, 1238)

- `MoveItemCore` (`GSUtils.h:85`, body `GSUtils.cpp:655–739`) is the
  shared primitive under the Take* actions and steal/store paths. Its
  canonical home is `packages/engine/src/core/GameScript/ActionLinks.js`
  `moveItemCore`; carried-bag extraction uses `GSUtils.js`
  `getItemContainer`/`storeGetItemCore`. The **first** scriptable is the
  inventory drained, the second the one filled. `MIC` is the return enum
  (`Invalid −2 / Full −1 / NoItem 0 / GotItem 1`, `GSUtils.h:54–59`).
  Source and target must be `ST_ACTOR` or `ST_CONTAINER`; anything else
  returns `Invalid` (`:648–679`). `setflag` is ORed into the moved entry's
  flags (`:695`). Direct removal follows `Inventory::RemoveItem`'s resref
  overload (`Inventory.cpp:562–589`): reverse slot walk from the top,
  `flags ≠ 0` entries are skipped on an **exact** flag match against
  `flags ^ IE_INV_ITEM_UNDROPPABLE` (BG2 `NoDropCanMove = 0`,
  `bg2/gemrb.ini:135`, so `UNDROPPABLE` items are refused even with no
  `flags` argument), empty resref matches any item, and a `count` under
  a `STACKED` entry splits it (`:535–558`: source thins, the returned
  copy carries `count`).
- Two upstream quirks remain law: when the destination is **not**
  actor-or-container the item is already removed and destroyed, yet the
  function returns `GotItem` — "actually it was lost, not gained"
  (`:704–708`); and `MIC::Full` is reachable when `AddSlotItem` fails,
  dropping the item at the target's feet and playing the party
  `InventoryFull` feedback (`:710–729`).
- On a direct-inventory miss, `GetItemContainer` (`GSUtils.cpp:413–434`)
  scans inventory slots backward for a `SLOT_BAG` item, frees each item
  cache probe, and opens the store named by the bag's resref.
  `StoreGetItemCore` (`:232–259`) copies the stock entry, applies the
  requested stack count, decrements or removes finite stock, and persists
  the changed store. Only this fallback normalizes `count ≤ 0` to `1`
  (`GSUtils.cpp:663–669`). A missing game-data service or exhausted bag
  lookup returns `NoItem`; the port adds contextual warnings for those
  otherwise-silent failures (rule 12).
- `ResolveItemName` reads the item in the requested slot and checks
  whether its ITM exists. `UseItem` separately borrows the item for
  visibility and ability target checks and releases it on refusal or
  before the range and aura checks. `UseItemPoint` uses slot resolution
  and the distance lookup (`GSUtils.cpp:193–201`,
  `Actions.cpp:6895–6944,6980–6993`).
- `GetItemDistance` (`GSUtils.cpp:2082–2099`) releases its `GetItem`
  cache reference before either return path. Unsigned distances above
  `0xff000000` normalize to `0x7fffffff`; ordinary distances use
  `Feet2Pixels`. `CreateItemCore` (`:1515–1539`) casts all three explicit
  charge parameters and expiry to `ieWord` (unsigned 16-bit); `a = -1`
  still selects the item's default charges.
- The `InParty`-border messages fire **once per move**: `LostItem` when
  the source was a party member and no party member gained, `GotItem`
  when a party member gained and the source was not one
  (`:694–699`/`:735–738`). Both are `DisplayMsgCentered(…, DS_CONSOLE |
DS_NONAME)` under the `HasFeedback(FT_ANY)` gate
  (`DisplayMessage.cpp:391–400`) — ported through `displayStringCore`
  with `world.thieving.strings` as the HC→strref resolver; the demo has
  no `STRINGS.2DA`, so raw HC ordinals (`strrefs.h:42/43` — `GotItem`
  20, `LostItem` 21) pass through.
- `TakePartyGold` (demo ACTION.ids 117, `Actions.cpp:2911–2923`)
  clamps `gold = min(PartyGold, int0)` under an **unsigned** compare —
  `int0 = -1` wraps above any gold and takes everything — then calls
  `Game::AddGold(−gold)` (`Game.cpp:1418–1430`: `if (!add) return` is
  silent, gold clamps ≥ 0, and the delta is announced through
  `DisplayConstantStringValue(HC.LostGold/GotGold, GOLD, ±delta)`).
  `DisplayConstantStringValue` is just the `DisplayFormatValue` join
  `"[p][color=…]{}: {}[/color][/p]"` (`DisplayMessage.cpp:274–279`,
  `:26`); the engine's `DisplayMessage.js` `displayConstantStringValue`
  applies the same join through `formatValue` and shows the markup string. A **non-party** `ST_ACTOR` Sender receives the gold
  into its own inventory gold ("fixes PST limlim shop", `:2916–2919`);
  party senders are already the pool. The pool itself is the
  `Game::GoldTotal` analogue — the first party member's `inv.gold` —
  not a separate global (deviation).
- `TakeItemListPartyNum` (demo 226, `Actions.cpp:4854–4881`, a gemrb
  extension) is a table-driven steal. A missing table bails. `int0` is
  the **signed** item count, so `int0 = 0` harvests every listed resref.
  For each 2DA row 0, the party is walked `j = size−1 … 0`, and after a
  `GotItem` from member `j` the loop does `j++` to **re-consult the same
  member** until that inventory runs dry, decrementing `count`; `count`
  hitting zero stops everything. `IE_INV_ITEM_UNSTEALABLE` (2) is the
  `setflag` on every taken entry, so a taken item cannot be stolen
  again; `UNDROPPABLE` items are skipped by the removal law without
  spending `count`. The tail `if (count == 1) CreateItem(Sender,
QueryDefault())` grants the table's line-2 default only when
  `count` reached 1 — reachable **only** from `int0 = 2` with exactly
  one success, since each success decrements past 1 (`QueryDefault` ≡
  the parser's `defaultValue`, `2DAImporter.cpp`). The port grants a
  bare `makeStack` of the default resref, not a `CreateItem` ITM
  instantiation (deviation), and holds the action one tick while the
  table loads (awaitable-loader doctrine, P11; `ChangeAIScript`
  precedent).
- The sibling steal actions (round 98) close the family:
  - `TakeItemList` (`Actions.cpp:4820–4834`, `O:Target/S:ResRef`): resolve
    the operand and bail on null or `Type != ST_ACTOR` (`:4823–4825`)
    **before** loading the table; then per row
    `MoveItemCore(tar, Sender, row0, 0, IE_INV_ITEM_UNSTEALABLE)` with the
    resolved **actor as the source** — one named victim loses every listed
    resref to the Sender. No count, no default grant, return values ignored.
    The chitin `ACTION.ids` carries **no TakeItemList row** (219 is
    `ChangeAnimationNoEffect`, 278 `TakeItemReplace`; the 277/278 opcodes in
    earlier notes do not exist), so only text scripts/hosts can reach the
    name — the port registers it with a synthetic test binding id.
  - `TakeItemListParty` (`Actions.cpp:4837–4852`, `S:ResRef`, demo 220):
    per row `int j = GetPartySize(false); while (j--)` exactly one
    `MoveItemCore(GetPC(j,false), Sender, row0, 0, UNSTEALABLE)` — **no
    `j++` re-consult, no count**: each member is consulted once per row, so
    two separate stacks of one resref on one member lose only the
    reverse-scan first hit (STACKED entries go whole). No default grant.
  - Both share the PartyNum loader seam: uncached table → hold one tick,
    cached miss or a world without a peek/load loader → bail `"done"`.
- Round 99 ports the **give/destroy side of the same gold plumbing** on a
  shared `addGold(world, add)` funnel mirroring `Game::AddGold`
  (`Game.cpp:1418–1430`) verbatim: `if (!add) return` (silent zero);
  `pool = max(0, signed(pool) + add)`; and the announcement branches on the
  **post-clamp** comparison `old < PartyGold`, so a negative add on an
  already-empty pool still prints `LostGold` with `param = 0` — the
  else-branch fires on zero delta, not only on a loss (quirk kept;
  `DisplayConstantStringValue(HC.GotGold 16 / LostGold 17, GOLD, delta)`).
  - `GivePartyGold` (demo 118, `Actions.cpp:2887–2900`) is TakePartyGold's
    mirror: `gold = (ieDword)int0` (**unsigned** — `int0 = -1` clamps to the
    sender's whole purse), then **when the Sender is an Actor** — no InParty
    gate at all, unlike Take — clamp `gold` to the sender's own gold
    (`GetStat(IE_GOLD)`) and subtract it from their own gold ("will get saved, not
    adjusted" — a Base write, `:2892–2898`), then `AddGold(gold)`. A
    party[0] sender pays from the pool and immediately refills it — a
    self-transfer that nets zero, matching upstream where the first member
    _is_ the PartyGold store; a non-party party member pays from their own
    purse and the pool grows.
  - `GivePartyGoldGlobal` (demo 141, `Actions.cpp:2867–2880`) is the same
    body with `gold = CheckVariable(Sender, str0, str1)` — the engine's `variables.checkVariable` (unset key or invalid scope ≡ 0 → the silent `AddGold` limb).
  - `GiveGoldForce` (demo 171) dispatches to `CreatePartyGold`
    (`Actions.cpp:2882–2885`, "this is the same" — `GameScript.cpp:600/724`):
    `AddGold(int0)` **raw and signed**, no sender, no clamp, so a negative
    "give" drains the pool with a clamped `LostGold` delta; both names share
    one handler and `CreatePartyGold` itself has no chitin row (census).
  - `DestroyGold` (demo 260) is `DestroyPartyGold` (`Actions.cpp:2902–2909`):
    `int gold = PartyGold; if (gold > int0) gold = int0; AddGold(−gold);` —
    the compare is against the **signed** int0 (the asymmetry against
    TakePartyGold's unsigned cast is the point), so `DestroyGold(-1)` sets
    `gold = −1` and `AddGold(+1)` **mints one gold**, even from an empty
    pool (`0 > −1`). Quirk kept verbatim.

Tests: `r1626-wave6-pins.test.js` pins the signed `AddGold` wrap
(`Game.cpp:1418`), `r1528-action-item-transfer-cluster.test.js` the reverse party
scan, the take-all drain and `TakeItemReplace`'s slot reuse, and
`inventory.test.js` the STACKED split and the charge sum. The retired sim's
`script-actions-take.test.js` also pinned the limlim credit,
the `setflag` limb, every `MIC`
limb including the lost-not-gained quirk, the message matrix across the
`InParty` border with the `FT_ANY` mute, the `j++` re-consult, the
`count == 1` default grant, `int0 = 0`, the `UNDROPPABLE` skip, the
loader hold/bail, and the demo `ACTION.ids` binding under
`GRB_TEST_DATA=1`. Round 98 added the operand bail (missing resolver and
container operand), the full row drain with the no-grant law, the no-`j++`
one-call-per-member quirk, the shared hold/bail contract, and the disc block's
117/220/226 binding with the missing-`TakeItemList`-row assertion. Round 99
added the `addGold` funnel law (GotGold/GotItem route, silent zero, empty-pool
`lost 0` quirk with the actual delta), the GivePartyGold purse clamp with no
InParty gate and the party[0] self-transfer net-zero, its unsigned `int0 = -1`
"whole purse" cast, the Global twin's variable-fed amount (GLOBAL scope, unset
→ silent), the `GiveGoldForce ≡ CreatePartyGold` shared handler with the
signed negative give, and the signed-compare `DestroyGold(-1)` mint — the disc
block now binds 117/118/141/171/220/226/260 and also asserts chitin carries no
`CreatePartyGold` row.

## 20. The Waste Golem passage in AR0602

`RielevTable` holds `MISC4A`, the activation stone. With the stone in
the party, the original `IGOLEM1` conversation can go from state 0 to
1, 5 and 13. Leaving state 13 transfers the stone via `TakePartyItem`
and sets the area's `WasteGolem` variable to 1. `TakePartyItem` walks
party slots backwards and moves the first matching whole stack onto
the sender, using the undroppable bypass and marking it unstealable
(`Actions.cpp:4165–4174`). It uses the shared `MoveItemCore` path.

The compiled `IGOLEM01` script walks its authored points, opening
Door07 and unlocking and opening Door12, Door03 and Door06 along the
way. Phase 24 sets `DoorsOpen` to 1. The final recovery block matches
any phase strictly between 0 and 25 and jumps the golem back to its
return point after opening the three locks. That recovery block runs
only if no earlier response wins. At phase 24 it is the first match,
so a subsequent script pass advances the finished patrol to 25. The
previous every-match scheduler started it alongside the normal patrol
as soon as the stone was handed over. First-match ordering and the last
running response guard (§3) let the routine reach 24 through movement.

`DialogInterrupt(0)` sets `MC_NO_TALK`. A nonzero operand clears it
(`Actions.cpp:6733–6744`, `ie_stats.h:198`). The flag mutes the
target's greeting before a new conversation (`GSUtils.cpp:1344–1366`,
`Actor.cpp:4131–4151`). The greeting uses the hostile, repeat, or first
meeting CRE strref (`Actor.h:382/418–419`, `CREImporter.cpp:1342–1344`).
Audio follows the TLK sound reference through the host.

`AddExperienceParty(3000)` divides signed XP among living party members,
truncates each share, and emits one feedback event for the pool
(`Actions.cpp:2991–2995`, `Game.cpp:1232–1274`). The XP cue uses row 31
of `DEFSOUND` (`defsounds.h:43`, `Playback.cpp:124–152`). The demo
resolves that row to `*`. Each actor's share uses `WISXPBON` and the
active class's positive `XPCAP` (`Actor.cpp:1976–2007/8215–8250`,
`Interface.cpp:132–164/4030–4037`). The demo supplies `XPCAP` and
`CLASS.IDS`. With `CLASTEXT` absent, the cap is found by class symbol.
`WISXPBON` is absent and the bonus is zero. The engine's `Actor.addExperience` takes the cap index from `getActiveClass()`, which handles inactive dual classes as upstream does. The route
test verifies 1,500 XP per party member and retention in a GAM/SAV
round trip.

## 21. The web Game Log warning census (round 102, landed)

A browser session (AR0602 new game + early combat) logged ten
`[GameScript] no handler for action` WARNINGs; the disc-boot test then
exposed three more the browser cutscene had not reached (`MultiPlayerSync`
183, `ForceSpellPoint` 114, `ScreenShake` 254 — all fired by the CSJON#1096
opening cutscene). Every id from that census has a handler in the port's action table
(`multiplayersync` at `ActionLinks.js:7983`, `forcespellpoint` at `ActionLinks.js:5409`,
and `screenshake` at `ActionLinks.js:2037` for the three the browser had not reached). The AR0602
boot test reaches Imoen's `IMOEN10` dialog (`boot-scripts.test.js:440`) but filters only
`ResourceManager` warnings (`:865`), so nothing polices missing action handlers on that route
today. The laws, in citation order:

- **Operand slot law (EE compiled layout, `ParseBCS.cpp:248`
  `int0 x y int1 int2 str0 str1`)**: `Named: I:*` operands land in
  int0/int1/int2 in declaration order; **`P:*` operands land in x/y**.
  This is `EscapeArea(S:Area*,P:Destination*,I:Wait*)` → str0=area,
  **x/y=point, int2=wait**, `ForceSpellPoint(P:Target,I:Spell*Spell)` →
  x/y=point, int0=spell, and `FadeToColor(R:Color*,I:Time*)` → x=color,
  int0=time. Reading the named-I after a P: from int1 is the classic
  off-by-one; the census handlers document each slot in place.
- **ACTION.ids duplicate rows**: the chitin file has 324 rows over ~310
  symbols — `108` names both `EscapeArea` and `EscapeAreaMove`, `225`
  both `MoveBetweenAreas` and `MoveBetweenAreasEffect`, `277`
  `EscapeAreaObject` + `EscapeAreaObjectMove`, and `290` ships the typo
  `PlayDeadInterruptable` **before** the correct `PlayDeadInterruptible`.
  [Opcode table initialization](#opcode-table-initialization) keeps the first linked handler. In the port, [RestPartyEx](../world/party-rest.md#script-ids-and-differing-interpretations) has a specific collision exception at the binding stage.

- **PlayDead (`Actions.cpp:3307–3327`)**: on the first run int0 becomes a countdown in `CurrentActionState` (one per action pass, not seconds) and the stance goes to `IE_ANI_DIE`; when it reaches 0 the stance goes to `IE_ANI_GET_UP` and the action releases. `PlayDead` also sets `CurrentActionInterruptible = false`; `PlayDeadInterruptible` (`:3329–3347`) is the same body without that line. The engine's two handlers in `ActionLinks.js` match.
- **Escape family (`Actions.cpp:6242–6385` and `GSUtils.cpp:1028–1068`)**:
  `FindEscapePosition` fails if the actor has no map. Otherwise it snaps to
  the nearest travel region's `InfoPoint.Pos` (`TileMap.cpp:341–358`). Without
  a travel region, an actor inside the viewport aims for its edge using
  `Region::Intercept` (`Region.cpp:179–212`). An offscreen actor keeps its
  position. The intercept uses float32 arithmetic before truncating to
  integer pixels. The same calculation places offscreen HUD arrows
  (`GameControl.cpp:302–315`).
  Within the first 100 action ticks, a valid point past the operating
  distance triggers `MoveNearerTo`. When it reports ongoing movement and the
  actor's searchmap tile lacks TRAVEL, the escape remains non-interruptible.
  The branch also warns if the actor reports it is no longer in motion.
  Otherwise the core logs the follow-up action, applies any wait, releases
  the current action and queues `DestroySelf()` or
  `MoveBetweenAreas("ARxxxx",[x.y],0)` at the front. `EscapeArea` uses int2
  for the wait when a destination area is supplied and int0 otherwise
  (`Actions.cpp:6278–6282`).
- **Scripted approach (`GSUtils.cpp:1684–1716`)**: if the actor cannot move
  after `WalkTo`, `MNT.NoRelease` returns the flags to the caller. Otherwise
  the engine releases the action, with an ACTION ABANDON trace when the
  PATHFINDER channel is active. The trace reads the current action ID
  before release.
- **RandomWalk (`Movable.cpp:840–926`)**: one random point inside
  `int0` (radius, no radius ⇒ a `MAX_OPERATING_DISTANCE` circle),
  `walkTo`, release — the engine's `Movable.randomWalk` ports upstream's viewport check (an off-screen actor waits 1–40 s instead) and searchmap use, and `RandomWalkContinuous` re-adds `MoveToPoint` + itself in front of the queue, as upstream does.
- **Presentation actions**: `HideGUI`/`UnhideGUI` set or clear `CS_HIDEGUI 0x10` through `Game.setControlStatus` (`Game.h:73`). `FadeToColor`/`FadeFromColor`, `MoveViewPoint` and `ScreenShake` drive the engine's global timer (`setFadeToColor`, `setMoveViewPort`, `setScreenShake`). ScreenShake keeps the low byte of each point coordinate. A nonzero second integer selects the separate integer pair unchanged (`Actions.cpp:2004–2015`). `PlaySound` logs the resref and plays it through the engine's audio playback, as speech or spatially (`Actions.cpp:1935–1939`). `CreateVisualEffect` goes through `createVisualEffectCorePoint` (VEF, else VVC on the area) and `CreateVisualEffectObject` through `createVisualEffectCore` (a VVC on the target).
  `MultiPlayerSync` is `SetWait(2)` (`Actions.cpp:5231–5235` — the
  multiplayer sync stub, two ticks on disk singleplayer).
- **TriggerActivation (`Actions.cpp:535–559`)**: state 0 sets
  `TRIGGER_DISABLED`, state 1 clears it (both under the area's
  trigger-name map). The script lookup drops whitespace from the raw
  ARE name (`TileMap.cpp:249/311–319`, `Scriptable.cpp:83–87`), so
  `Rielevdeadtrigger` resolves `Rielev dead trigger`. A missing name gets
  the verbatim
  `Script error: No Trigger Named "{}"` WARNING (`:550`). `Reset`
  (`Triggers.cpp:4908–4915`) matches the sender's `trigger_reset` against the
  trap's global id; there is no `TRIGGER_RESET` constant in the oracle — the
  page said there was, and the line it cited was `InMyArea`.
- **DestroyAllEquipment (`Actions.cpp:2283–2295`)**: walks the equipped
  band, destroys each item (the `Map::update` destroys pass drains
  `owner.pendingDestroy`), then `HC.LostItem(21)` to the console via the
  `onDisplayString` seam with `DS_CONSOLE|DS_NONAME`.
- **MoveBetweenAreas (`GSUtils.cpp:699–739`)**: loaded destination map →
  full transfer; unloaded → retarget `areaName` + RemoveActor limb. The
  Effect twin passes face −1 (no face change, `:715`).
  `MoveGlobalsTo` (`Actions.cpp:4316–4344`) walks **all actors with global
  IDs**, retargets those already in the destination area to its scriptable
  (`:4335`), and destroys nothing.
- **ForceSpellPoint(Range) (`Actions.cpp:2734–2742` →
  `SpellPointCore` `GSUtils.cpp:2439–2552`)**: SC flags =
  NOINTERRUPT|SETLEVEL and NOINTERRUPT|RANGE_CHECK. The SETLEVEL limb
  reads the level operands **inverted** against `SpellCore`
  (`:2461–2467` vs `:2300–2304`): the number form takes the caster level
  from **int0 — the spell number itself**, the resref form from int1. Kept
  verbatim. Point casts run the payload chain off `LastTargetPos`
  (`Triggers.cpp:4241–4244`) so `SpellCastOnMe` never fires; projectiles
  deliver to the **caster** (`Projectile.cpp:411–441`), and the point path
  skips `CanCast`/`AuraCooldown` under NOINTERRUPT. Deviations: no AoE
  spread around the point (single impact), no LOS check.

**Opening actors.** Apply [override lookup](action-queue.md#actionoverride). AR0602's `Malaaq` and `DuegarClanChief` are the script names
stored in `IDJINNI.CRE` and `DUECLA01.CRE`. The ARE labels replace those
names only with `AF_NAME_OVERRIDE` (`AREImporter.cpp:1121–1127`).
`Shelf1` resolves to the container displayed as Shelf 1. The real-disc
test confirms all these overrides resolve. `MoveBetweenAreas` preserves
Malaaq and mounts him when AR0601 opens, including when its load follows
a save (`GSUtils.cpp:1408–1448`).

**RNDMAG03** — `SKELDED.CRE` in AR0602 points to the third random-magic row
from a valid inventory record. Both the demo and the tested BG2:EE install
ship two RNDMAGIC rows and lack the matching ITM. The engine leaves the slot
empty and logs the bad table entry (`Interface.cpp:3421–3426`); `RNDMAG03` is the area's
resource name, not a token the engine prints.
The archived sim substituted `RNDMAG02` for this placement. The live port
follows the original loot resolution, with one logging change. It reserves
the CRE index error for an out-of-range record, since `ReadItem` also returns
null for authored `no_drop` rolls (`CREImporter.cpp:1123–1138`,
`Interface.cpp:3462–3472`).

Op 215 `PlayVisualEffect` (`FXOpcodes.cpp:6150–6226`), once logged as
unported in this session, now has its engine handler (`fxPlayVisualEffect`
in `plugins/FXOpcodes/handlers.js`).

**SaveGame** (BG2 opcode 190) releases immediately after dispatching the
numbered request from `int0` (`Actions.cpp:6222–6240`,
`GameScript.cpp:933`). The opening reaches slot 0 after Imoen joins.
The browser captures the live campaign and stores slot 0 for resume.
See [scripted BG2 autosave](../persistence/save-files.md#8-scripted-bg2-autosave).

## 22. Saved facing, class, party and game-state triggers

- `IsFacingSavedRotation` resolves an actor and compares its current
  orientation to the modified `IE_SAVEDFACE` stat. A missing or non-actor
  operand fails (Triggers.cpp:3372–3385).
- `OriginalClass` resolves an actor and uses `WasClass`. The operand is an
  unsigned index into the 23-entry BG class-slot table. The class's former-class
  flag must equal the base `IE_MC_FLAGS & MC_WAS_ANY` value. Zero flags and
  indices outside the table fail. An inactive dual class still counts. The
  table's unmapped rows are internal class 0, i.e. the fighter flag — but the
  **last** row (BG class 22) maps to `ISCLASS13`, whose flag is zero, so it can
  never match a nonzero `MC_WAS_ANY` (Triggers.cpp:4595–4605,
  Actor.cpp:127–144/11712–11726, Actor.h:181–193).
- `IsInGuardianMantle` resolves an actor and tests the high bit of modified
  `IE_IMMUNITY` (`IMM_GUARDIAN = 0x80000000`). Other immunity bits do not
  satisfy the predicate (Triggers.cpp:4153–4164, EffectQueue.h:77).
- `StoryModeOn` reads `Story Mode` from the engine dictionary with default zero
  and succeeds for any nonzero value. `HasDLC` always succeeds
  (Triggers.cpp:3572–3579/4327–4332).
- `AreaRestDisabled` succeeds with no current map or when `AreaFlags & 2`
  is nonzero. Bit 2 is `AF_TUTORIAL`, which has the PST rest restriction
  meaning (Triggers.cpp:2975–2985, Map.h:55–63).
- `FallenPaladin` and `FallenRanger` test their respective bits in the sender
  actor's modified `IE_MC_FLAGS`. Other sender types fail
  (Triggers.cpp:3535–3553).
- `IsPlayerNumber` resolves an actor and retrieves the PC at the provided
  one-based roster index, including dead PCs. It succeeds when both exist
  and have the same `InParty` value (Triggers.cpp:3736–3750).

## 23. Spell, trap and interaction events

- `TargetUnreachable` matches any event of its type in the sender's queue
  (Triggers.cpp:2987–2990). `TrapTriggered` and `TurnedBy` match an event
  and its actor operand (Triggers.cpp:3317–3320/4277–4280).
  Trap activation records the triggering actor (Highlightable.cpp:76–76).
  Turning records the cleric on an undead target or on a paladin subject
  to evil turning, before the roll thresholds for the resulting effects
  (Actor.cpp:5450–5468).
- `TriggerClick` uses `Clicked` and `FailedToOpen` uses `OpenFailed`.
  Each alias reads the same queued event and actor as its canonical handler
  (GameScript.cpp:151/468, Triggers.cpp:1714–1717/1740–1743).
- `SpellCast`, `SpellCastPriest`, `SpellCastInnate` and `SpellCastOnMe`
  each match their own event type, the caster object, and the spell number
  in `param2`. The script integer is compared as an unsigned dword,
  with zero as a wildcard (Triggers.cpp:4226–4244, `core/Scriptable/Scriptable.cpp:675–685`).
- `SecretDoorDetected` resolves a door, checks that the sender's event
  contains that door's global ID, and compares the door's current open
  state to the script integer (Triggers.cpp:4850–4860). EE discovery queues
  the door ID with `trigger_secreddoordetected` on the door. Classic
  discovery queues the discoverer's actor ID with `trigger_detected`
  (Door.cpp:283–295).

## 24. Area, actor, and movement predicates

- `AreaCheck` and its PST alias `CreatureInArea` compare the sender's
  current area ref to the first string's eight-character ResRef view.
  `AreaCheckObject` instead resolves the target and compares its map ref to
  the full first string. `CurrentAreaIs` also resolves the target and formats
  the integer as `AR{:04d}` in a ResRef, including the sign in the width.
  Detached targets fail in the headless port (Triggers.cpp:2826–2868,
  GameScript.cpp:126, Map.h:435, CString.h:158–167).
- `InWatchersKeep` and
  `AmIInWatchersKeepPleaseIgnoreTheLackOfApostophe` both use `AreaStartsWith`.
  It compares the target's full area ref to the supplied ResRef or to
  `ar30` when the operand is empty. The underlying equality requires the
  lengths to match. An area named `ar3001` only satisfies the check when
  supplied as the explicit operand (Triggers.cpp:2872–2889,
  GameScript.cpp:66/245, CString.h:184–190).
- `AreaCheckAllegiance` scans the living on the sender's area roster (upstream counts
  corpses too; see [the Black Pits](../world/black-pits.md)), comparing
  modified `IE_EA` to the exact integer, including when the integer names
  an EA cutoff. `PCCanSeePoint` samples visibility for the supplied point in
  the game's current area (Triggers.cpp:4878–4889/3752–3759, Map.h:447).
- `CalledByName`, `IsScriptName`, and `Name` resolve an actor and compare
  its scripting name to the first string's 32-character variable view.
  ResRef and variable comparisons fold case
  (Triggers.cpp:3220–3232, GameScript.cpp:94/265/303, ie_types.h:103–104).
- `IsCreatureAreaFlag` tests whether any requested bit is set in the
  resolved actor's modified `IE_MC_FLAGS`. `CheckDoorFlags` applies the
  same mask test to the resolved door's `Flags`
  (Triggers.cpp:3776–3788/3885–3897).
- `ModalState` and `ModalStateObject` share a handler. Without an object
  operand it reads the sender. With an operand it reads the resolved actor.
  It compares the modal state to the integer cast to the 16-bit modal enum
  (Triggers.cpp:3920–3938, Actor.h:50, GameScript.cpp:296).
- `MovementRate`, `MovementRateGT`, and `MovementRateLT` compare the
  resolved actor's signed base `IE_MOVEMENTRATE`, substituting zero if
  the actor is immobile (Triggers.cpp:4349–4394).

## 25. Inventory aliases and actor state predicates

- `HasItemType` aliases `HasItem`. With an empty first ResRef the
  handler requires an actor, takes ITM flags from `int0`, and passes
  negate bit 1 for the CRE flag test. A nonzero `int1` selects
  `IE_INV_ITEM_DESTRUCTIBLE` for that inverted test
  (GameScript.cpp:200, Triggers.cpp:1049–1086).
- `CheckItemSlot` and `HasItemInSlot` both call `HasItemSlot`. An
  empty ResRef checks for any occupied item in the slot. A nonempty one
  compares the ResRef case-insensitively. The single-p BG2 spellings
  `HasItemEquiped` and `HasItemEquipedReal` use their respective
  canonical equipment checks. The real variant requires the equipped
  bit in the four weapon slots. Outside them the backpack and magic
  slot exclusions apply (GameScript.cpp:101/194–198,
  Triggers.cpp:1108–1123/1155–1216, Inventory.cpp:238–251/773–797).
- `HasItemCategory` first tests the equipped item-type bitset. It then
  scans backward through the inventory and compares the raw masked
  `IE_INV_ITEM_EQUIPPED` value against `int1` before loading the ITM
  and checking `ItemType` (Triggers.cpp:4709–4737,
  Inventory.cpp:171–205/258–264).
- `CanEquipRanged` calls the sender actor's inventory search with an
  initial damage of -1. The inventory checks both configured ranged
  and melee weapon ranges, rejects cursed entries, and uses the ranged
  header's damage potential (Triggers.cpp:4829–4839,
  Inventory.cpp:1768–1796). `CurrentAmmo` additionally needs the
  Interface slot table. Its body tests the equipped slot's exact missile
  effect, reverse-maps the slot with `FindSlot`, then tests the ResRef
  at the returned index. `FindSlot` returns zero when no row matches
  (Triggers.cpp:4686–4706, Interface.cpp:2808–2816/2850–2856).
- `Internal`, `InternalGT`, and `InternalLT` compare signed modified
  stats `IE_INTERNAL_0 + index`; the unsigned index is bounded at 15.
  `IsAnimationID` compares the low words of the modified animation
  stat and the provided integer (Triggers.cpp:3155–3198/3246–3258).
- `ButtonDisabled` returns the selected bit mask. Button 10 maps to
  bard song and button 14 always returns zero. The JS handler returns
  zero for indices outside the bit width, keeping JS shift wrapping
  out of the result (Triggers.cpp:4865–4876, PCStatStruct.h:50).
- `OwnsFloaterMessage` reads the resolved scriptable's overhead display
  flag and accepts non-actors (Triggers.cpp:3067–3074).

## 26. Class levels, timers, and enemy predicates

- `ClassLevel/GT/LT` read class from `int0` and level from `int1`.
  `LevelInClass/GT/LT` reverse those operands. Both resolve an actor,
  query `GetLevelInClass`, and compare unsigned levels. BG class IDs
  outside the slot table use entry 0 (fighter). IWD2 searches its
  class-ID map and returns zero for an unknown ID. The engine port
  supplies the static BG slot and IWD2 level-stat tables. It uses the
  existing actor services for the per-game BG `levelStats` and IWD2
  class-ID map (Triggers.cpp:2708–2797, Actor.cpp:127–146/10797–10854).
- `UnselectableVariable/GT/LT` resolve any scriptable and compare its
  unsigned `UnselectableTimer` against unsigned `int0`. Missing targets
  fail. `CombatCounter/GT/LT` compare the unsigned game combat counter
  to the same unsigned operand (Triggers.cpp:2799–2824/3302–3315,
  Scriptable.h:294).
- `AnyPCSeesEnemy` scans all loaded maps backwards and calls the map's
  visibility predicate. The map requires hostile EA, a visible position,
  and an active schedule at the game's current time
  (Triggers.cpp:4117–4128, Map.cpp:404–415).
- `CanTurn` requires an actor sender and an actor target. Eligible
  targets are undead, or paladins when the sender matches evil alignment.
  The signed difference between the sender's turn-undead level and the
  target's modified XP level must reach the script threshold
  (Triggers.cpp:4815–4827, Actor.h:1018).
- For the later ARE importer slice, `CheckAreaDiffLevel` compares the
  game's current `AreaDifficulty` by equality with the bit at
  `int0 - 1` and fails if there is no current map (Triggers.cpp:3582–3587).

The slot table needed by `CurrentAmmo` keeps both indices. Each valid
`slottype.2da` row stores its parsed slot number at the file-row index
for `FindSlot`. The first definition writes effects at the parsed slot
index. Repeated slot numbers write the other metadata at the file-row
index and leave the effects entry intact (Interface.cpp:2742–2765).

## 27. Creature counts, spellbook queries and help events

- The singular `NumCreature/GT/LT` names dispatch the plural
  handlers and compare the number of matching objects. The
  `NumCreaturesAt/GT/LTMyLevel` family compares against the sender
  actor's modified XP level. A zero mode counts matches. Any
  nonzero mode sums the modified XP levels of matched actors
  (GameScript.cpp:318–323, Triggers.cpp:2416–2489,
  Matching.cpp:494–516).
- `NumCreatureVsParty/GT/LT` subtract the living party size from the
  object count, then compare the signed difference to the script
  integer. The `PartyLevelVs/GT/LT` names share those handlers
  (GameScript.cpp:324–326/388–390, Triggers.cpp:2491–2510).
- `HaveKnownSpell` and `HaveKnownSpellRES` dispatch `KnowSpell` and
  inspect known spells. `HaveSpellRES` dispatches `HaveSpell` and
  checks usable memorization. A name is looked up first; only without one do the
  number and then `LastMarkedSpell` count. Numeric spells go through the
  spellbook's ID overload, which selects the book type and compares
  the numeric suffix. ResRef operands compare case-insensitively.
  `HaveAnySpells` counts the memorized spells of every book that are not yet cast
  (GameScript.cpp:205–209, Triggers.cpp:1264–1349, Spellbook.cpp:144–184/217–300).
  Before upstream `798691ec0` and `df8fd3bdd`, `HaveSpellRES` was true only for a
  creature with a marked spell and `HaveAnySpells` never (HAVESPELL-1). BG2:EE
  asks by name 156 times, in 30 scripts.
- `Myself` always finds the creature, invisible or not (upstream `6ec14ad38`).
  Before, `See(NearestEnemyOf(Myself))` failed for an invisible caster (MYSELF-1).
- `AssaltedBy` is the PST name for `AttackedBy` and shares its queued
  event filter and last-marked update. `Help` matches a queued help
  event and marks the resolved requester when the sender is an actor.
  `HelpEX` resolves an actor, reads its stored `LastHelp` ID in the
  sender's current area, and compares the stat selected by
  `helptype.ids`. Class uses effective class. A match marks the
  resolved actor. The help-shout producer sets both the event and
  the stored ID (GameScript.cpp:76/213–214,
  Triggers.cpp:3405–3413/3450–3517, Map.cpp:1605–1624).
- For the encounter slice, `IsForcedRandomEncounterActive` tests
  existence of the supplied area in the world map
  (Triggers.cpp:4841–4848).

## 28. Dialog participation, eligibility, and display names

- `NearbyDialog` and `NearbyDialogue` look up the first scriptable
  with the supplied dialog ResRef in the sender's area. The map
  checks actors in roster order with `GD_NORMAL`, and then
  infopoints and doors if the feature is enabled. The predicate
  applies range and LOS with dead, hidden, and unscheduled actor
  filters (Triggers.cpp:260–267, Map.cpp:2089–2117).
- The four `IsValidForPartyDialog` spellings fall back to the
  sender on a failed object lookup. The result requires a party
  actor, no active dialog participation, a nonempty `GD_CHECK`
  dialog, and LOS with the dead and unscheduled filters. The
  `GD_CHECK` call clears the dialog for hostiles or a protected
  actor with a current action. This sight check has no range
  limit (Triggers.cpp:270–299, Actor.cpp:6527–6544,
  GameScript.cpp:226–227/269–270).
- `NullDialog` and `NullDialogue` are true for a resolved actor
  outside the active dialog. `InteractingWith` requires an actor
  sender and both entities in that dialog. A headless runtime
  without a dialog handler has no active participants.
  `LastPersonTalkedTo` requires two actors and matches the sender's
  stored `LastTalker` against the original object selector
  (Triggers.cpp:3201–3215/3322–3356, GameScript.cpp:312–313).
- `NumberOfTimesTalkedTo` aliases the exact-count check, including
  the fallback to the sender and unsigned comparison
  (GameScript.cpp:314, Triggers.cpp:1357–1371).
- `CharName` compares the short display name exactly after
  converting the operand from TLK encoding. The engine decodes
  compiled BCS and DLG text operands from bytes with the runtime's
  encoding (Windows-1252 by default). The parsers retain their existing
  operand case folding. `InView` aliases `LOS`, which first
  checks perception and then calls `Range`
  (Triggers.cpp:3235–3244/2403–2414, StringConversion.cpp:70–80,
  ParseText.cpp:461–463, ParseBCS.cpp:125–126, GameScript.cpp:244).

## 29. Marked spells

See [variable operations](variables.md#boolean-mask-and-shift-operations) for BitOp, global mask actions and their trigger counterparts.

- `forcemarkedspell` → ForceMarkedSpell (Actions.cpp:5706–5713): actor-only,
  unconditional `objects.LastMarkedSpell = int0` stamp — unlike SetMarkedSpell
  (:5715–5731) it has no HaveSpell or already-set guard; `int0=0` clears.

- `setmarkedspell` trigger (Triggers.cpp:2353–2359): delegates to the action's
  SetMarkedSpell and **always returns true** (the upstream comment: "This
  trigger seems to always return true for actors…").
- `forcemarkedspell` trigger (Triggers.cpp:2361–2370): the unconditional stamp,
  true for actors, false otherwise.
- `ismarkedspell` (Triggers.cpp:2372–2380): `LastMarkedSpell == int0`, actor-only.

See `setMarkedSpell` in `GSUtils.js` and `packages/engine/test/action-links-bit-verify.test.js`.

## 30. The IDS symbol-table laws (round 1507, landed)

The [IDS symbol table contract](../resources/ids-symbols.md) defines parsing,
duplicates, prototype keys, ordered access and missing values. Use GetValue for a
first exact symbol or numeric match. FindString instead returns the last matching
prefix position. Check the [reader audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-table-readers-2026-12-13.md)
before assuming that a tab-separated registration is unavailable.

**Consequence for name comparisons.** A resref taken from a table is a
`ResRef` (`FixedSizeString<8, strnicmp>`, `ie_types.h:104`), i.e. its `==` is
case-insensitive over 8 characters — so a lower-case `projectl.ids` row still
matches an upper-case caller (`ProjectileServer::GetProjectileByName`,
`ProjectileServer.cpp:94–106` compares `resname == projectiles[idx].resname`
at `:101`, and `AddSymbols` fills that field from `GetStringIndex`
at `:220–223`). Never compare such a name with plain string equality; use
`resRefEquals`/`variableEquals` (`core/ie_types.js`).

Tests: `upstream-oracle-ids` block in `gemrb-oracle-ids.test.js` (lower-case
storage, `GetValue` case-insensitivity, backward prefix `FindString`,
`AddSymbol` spelling), `batch41-projectileserver.test.js`
(`GetProjectileByName` case-insensitivity), `r1448-scripttables-too-high.test.js`
and `script-tables.test.js` (rendered symbol strings).

## 21. `inparty` and `IN_PARTY_ALLOWS_DEAD` (round 2091)

`InParty` has three arguments upstream: the trigger handler forwards
`core->HasFeature(GFFlags::IN_PARTY_ALLOWS_DEAD)` and only `InPartyAllowDead` passes `true`
(`Triggers.cpp:332–344`):

```cpp
int GameScript::InParty(Scriptable* Sender, const Trigger* parameters) {
    return InParty(Sender, parameters, core->HasFeature(GFFlags::IN_PARTY_ALLOWS_DEAD));
}
```

The flag is documented "all except bg2" (`globals.h:109`, value 70 in `globals.js:96`) and is 1 for
`how`, `iwd`, `iwd2`, `pst`, `bg1` and `pstee` — i.e. six of the ten game types, two of them stated
targets. With `allowDead` true the whole guard is skipped, and it is **one** guard:

```cpp
//don't allow dead, don't allow maze and similar effects
if (!allowdead && (!act->ValidTarget(GA_NO_DEAD) || act->GetStat(IE_AVATARREMOVAL) != 0)) return 0;
```

so a dead PC _and_ an avatar-removed one stay party members on those games. The port had
`inParty(false)` hard-coded, which made `InParty(Myself)` false for a dead PC everywhere — the guard
that PST:EE's `0200ANNA`, `0202TRG1` and 32 more scripts gate their next block on (106 rows;

BG:EE 3 340 rows in 90 scripts; BG2:EE unaffected). The handler now passes the feature, and
`inpartyallowdead` keeps `true`. Pinned in `test/r2091-inparty-feature.test.js`, including the
object-arm (`objectParameter` names the target; otherwise the sender is tested, `:301–309`).

## Two numeric laws the trigger sweep re-derived (r2116)

**`Range`'s bound is an `int` product.** `Triggers.cpp:1586` writes
`(int0Parameter + 1) * (int0Parameter + 1)`, so it wraps: `int0 = 65535` gives a bound of **0**, not
4 294 836 224 (`R26-T1`). Unreachable in stock content — 4,751 `Range` instances with `int0` 1…75 —
and wrong anyway.

**`Difficulty` adds in `ieDword`.** `ieDword diff = …Get("Difficulty Level")` then `diff + 1`
(`:3591`, `:3602`, `:3609`); with the dictionary at `0xFFFFFFFF` the oracle compares 0 and the port
compared 4 294 967 296. The INI value is 0…5, so it needs a mod to matter (`R26-T2`).

The rest of the trigger surface measured clean over **4,221** assertions: 300 trigger slots / 263
`trigger.ids` rows bound identically on both sides (0 id mismatch, 0 flag drift, 0 `FindLink` ordering
divergence, 4 rows unbindable on _both_), 117/117 `object.ids` filters, 17 IDS-field enumeration
cases plus composed two-slot chains and 18 stored-object selectors, and 57 trigger bodies over 1,541
cases including the `TF_SAVED` `SetLastTrigger` gate (60 of 269 ids), `SeeCore`'s direct
`LastSeen/LastMarked/LastTrigger` write and the block re-entry law. In-lane triggers are 91,958 of
173,315 instances across 4,358 shipped BCS files.

One premise is worth keeping dead: `[NEAREST]` with no count is empty on both sides
(`Matching.cpp:202–206`), so a finding that the port resolves it differently had nothing to resolve.
