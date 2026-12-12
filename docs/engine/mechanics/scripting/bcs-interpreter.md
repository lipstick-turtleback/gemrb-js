# Spec: the BCS script VM (slots, blocks, triggers, actions)

Ground truth: `core/GameScript/ParseBCS.cpp`, `core/GameScript/GameScript.cpp`,
`core/Scriptable/Scriptable.cpp` (GemRB master; all cited lines verified by
reading this checkout). Trigger/action _tables_ (ids→implementations) live in
`core/GameScript/Triggers.cpp` (~4900 lines) and `Actions.cpp`; opcodes are
numbers from `trigger.ids` / `action.ids`.

## 1. BCS file format — line records, not nested binary

Contrary to the "compiled binary" name, a `.BCS` file is a sequence of
short tagged lines (this makes the parser a ~100-line tokenizer):

```
SC V1                    ← file header ("SC" tag)
CR                       ← response block begins (IF/THEN pair)
  CO                     ← condition begins
    TR <id> p0 flags p1 p2 "s0" "s1" OB   ← one trigger + its object spec
      OB o0 o1 … "name" OB                ← object parameters (nested sets)
    TR …
  RS                     ← response set begins
    RE <weight>          ← one response (case)
      AC <id> "s0" "s1" p0 p1 p2 OB …     ← actions, each line an AC
    RE <weight>
  CO … (a response may carry its own condition) …
CR                       ← next block …
```

The structural [`ParseBCS`](../../../../packages/engine/src/core/GameScript/ParseBCS.js)
reader consumes a `DataStream` and returns `{ responseBlocks }` with GemRB's
condition, response-set, trigger and action fields. `GameScript::CacheScript`
reads the `SC` prefix, then reads blocks until a line lacks the `CR` prefix.
It consumes each closing `CR` separately (`GameScript.cpp:1830–1847`).
`ScriptRuntime` supplies the stream and owns the reference-counted cache.
The cache compares resrefs case-insensitively and shares entries between
BCS and BS requests. Slot 4 selects the BS type for a party AI request.
A missing or invalid resource leaves the slot inert and is retried on a
later load. Clearing a slot with an empty name or `NONE` releases its
reference. Library mode allows `NONE` as a resource name
(`GameScript.cpp:1804–1849`, `Scriptable.cpp:120–138`).

`Object` owns ten IDS fields, five filters, a rectangle and the unioned
name/variable/resref string (`GameScript.h:121–139`). `Trigger` and `Action`
start with zero numeric fields, a zero point, null object holders and empty
string unions; their `stringN`, `variableN` and `resrefN` names are aliases of
one value, not independent fields (`GameScript.h:141–208`). `MakeAction` is
the private constructor's factory (`GameScript.cpp:2377–2381`). Record dumps
preserve upstream field order and null-object formatting; the C++ canary and
action shared-pointer refcount have no JS lifetime analogue and are omitted
(`GameScript.cpp:2318–2402`). `ScriptRuntime.createScript` combines upstream's
constructor cache acquisition and destructor release: hits increment the
case-folded, type-independent cache key, and each successful slot releases
once on disposal (`GameScript.cpp:1804–1849`).

### Compiled selector layout

- `script.2da` supplies `ObjectIDSCount`, `ExtraParametersCount`,
  `MaxObjectNesting`, `HasAdditionalRect` and `HasTriggerPoint`. A selector
  starts with `ObjectIDSCount - ExtraParametersCount` IDS values and the
  configured filter count. A rectangle, when enabled and present, gives
  left, top, right and bottom. The reader subtracts the origin to get the
  width and height. The quoted name comes next, followed by trailing IDS
  values. BG2 has seven IDS values and five filters. IWD2 puts eight
  IDS values up front and two after the name
  (`GameScript.cpp:1670–1700`, `ParseBCS.cpp:48–101`).
- Object integers scan digits and minus signs up to 32 bytes, then consume
  one separator even if the token was empty. The IWD2 object name
  `"0.0.0.0 "` resets to empty. A selector is null if its name, first
  filter and all primary IDS fields are empty. Its rectangle, subsequent
  filters and trailing IDS fields do not affect that check
  (`ParseBCS.cpp:16–46, 76–100`, `GameScript.cpp:2342–2355`).

### Trigger and action records

- Trigger fields are ID, int0, flags, int1 and int2, then an optional
  `[x,y]` for PST and two quoted strings. Mask the ID with `0x3fff`
  and discard IDs at or above 300. Trigger metadata marks a null selector
  as `TF_MISSING_OBJECT` when an object is expected. All compiled triggers
  carry `TF_PRECOMPILED` (`ParseBCS.cpp:103–140`).
- `NextTriggerObject` uses the first matching definition in the override
  table. The shared table starts with `0x40e0`, or 224 after masking.
  `0x406b` is `NumInPartyGT`. A pending selector applies to the next
  trigger before that trigger's ID is checked, so consecutive override
  opcodes behave differently from two independent overrides. Replacing
  the selector leaves the recipient's decoded flags intact
  (`GameScript.cpp:1590–1606`, `ParseBCS.cpp:150–174`, shared
  `gemtrig.ids:3`).
- Response weights and action IDs parse as saturated unsigned decimal
  values of 8 and 16 bits respectively. Actions follow only when `AC`
  immediately follows the weight. Three selectors precede int0, x, y,
  int1 and int2. Invalid action IDs at or above 500 become zero.
  `AF_SCRIPTLEVEL` marks int0 as -1 until execution. `AF_HAS_OBJECT` marks
  `ACF_MISSING_OBJECT` when the first two slots are empty. All compiled
  actions carry `ACF_PRECOMPILED` (`ParseBCS.cpp:210–272`).
- Trigger and action strings are lowercased. An empty first quoted string
  makes the C scanset stop, leaving the second string empty. The JS reader
  bounds fixed-width string writes, checks layout counts and stops reading
  actions at EOF if a response is truncated. Invalid trigger IDs are
  discarded without indexing the flags table
  (`ParseBCS.cpp:115–138, 241–267`, `GameScript.h:89`).

## 2. Script slots

`Scriptable.h:32-41`, `scrlev.ids`: `SCR_OVERRIDE 0, SCR_AREA 1,
SCR_SPECIFICS 2, SCR_RESERVED 3, SCR_CLASS 4, SCR_RACE 5, SCR_GENERAL 6,
SCR_DEFAULT 7, MAX_SCRIPTS 8`. Areas run slot 0 (override→AREA per ARE
`scripts[]`), actors run all 8. Slot order is fixed; a slot that queues an
action or ends without `Continue()` stops the loop (`done`),
`ACF_OVERRIDE` (creature override flag) pre-empts slots 2-7, dialogs and
cutscenes suppress non-cutscene slots. `IF_NOINT` (set by
`SetInterrupt(FALSE)`) blocks **new** blocks from starting, never cancels
the running action except via `Stop()`.

## 3. Per-tick evaluation

Each active `GameScript::Update` with a loaded script draws
`RandomNumValue` once. Trigger handlers share it across the blocks evaluated
by that invocation. A fresh block can replace a busy queue only when
the sender is interruptible and the block differs from the last one selected.
Otherwise the update sets `done` and returns false. A continued block leaves
the queue and the recorded block index alone. The continue value can carry
into the next script slot (`GameScript.cpp:1859–1927`).

`SetGlobalRandom` and its `SetGlobalRandomPlus` alias share one handler. With
nonzero int2 it rolls int0 dice of int1 sides plus int2; otherwise it uses
`RandomNumValue % (int1 - int0 + 1) + int0`, or zero for an invalid range.
It writes through `SetVariable` with the resref context
(`Actions.cpp:113–125`, `GameScript.cpp:962`). `SetGlobalTint` sets the window
manager's fade color to the three byte-sized operands and opaque alpha
(`Actions.cpp:5714–5718`, `RGBAColor.h:14–25`).

`Trigger::Evaluate` returns an integer. Negation converts it to a boolean.
The first encounter with an unimplemented trigger warns, returns zero and
installs the false handler. A subsequent negated call can therefore return
true. A result greater than one starts an OR group of that many operands.
BG2 evaluates all operands even after a success. IWD2 skips the remaining
evaluations under `EFFICIENT_OR`. A second OR opener while one is pending
warns and fails if the earlier group has no match. At the end of an
unfinished group, warn and return its accumulated result
(`GameScript.cpp:2020–2093`).

### Responses and cutscenes

A set with a single response executes it regardless of its weight. A set
with several responses draws from the sum of their weights unless the sender
has a nonzero `weightsAsCases` value. That value selects the first exact weight
match and is reset on either a match or a miss, with no random fallback
(`GameScript.cpp:2095–2135`).

Actions marked immediate execute during the response. Normal actions enter
the sender's queue. `Continue()` affects flow when it is the final action.
When it ends an IWD2 response, script-instant actions run directly even if
the queue is busy (`GameScript.cpp:2142–2173`).

Default cutscene evaluation skips conditions, takes the first response in
each block and resolves its runner from the first action's second object.
GemRB inserts `SetInterrupt(FALSE)` and `SetInterrupt(TRUE)` into the shared
response when the runner is a non-actor. It executes the response on the
runner and then releases its current action. The PST and EE conditional mode
evaluates blocks and uses ordinary response selection on the original sender
(`GameScript.cpp:1936–1992`).

## 4. Action dispatch and queue

- Dispatch handles slot-zero `ActionOverride` before the sender's sleep
  check. A dead override target is looked up again with `GA_NO_DEAD` for
  non-instant actions. The sender releases its current action even if the
  target is missing. The override copy clears slot zero, copies the remaining
  operands, and starts with only `ACF_OVERRIDE` set. BG2 clears the target's
  earlier actions with skip flag 1. IWD2 releases its current action only
  if interruptible. A queued non-instant override marks the target
  uninterruptible (`GameScript.cpp:2180–2269`, `GSUtils.cpp:1737–1751`).
- Direct dispatch skips sleeping actors unless the opcode allows sleep.
  Actor dispatch activates the sender before testing `AF_ALIVE` against
  `IF_STOPATTACK`. Unknown actions warn, install a no-op and release the
  current action. Immediate actions leave the current action alone.
  Blocking actions release themselves
  (`GameScript.cpp:2271–2316`).
- Adding an action activates the sender, fills its script-level operand
  when required and may execute a script or dialog instant if there is an
  area and the queue permits it. IWD2 can bypass a queued override. Adding
  at the front activates and queues directly. When `ClearActions` reaches
  a protected queue entry, GemRB keeps rechecking the front, which
  preserves the suffix beginning there. A protected current action skips
  the wait and target resets. PST's self-clearing action releases itself and
  preserves the queue (`Scriptable.cpp:377–487`).
- Each `ProcessActions` call decrements a nonzero wait by one. It continues
  in the same tick when the wait reaches zero. A newly popped action begins
  at tick zero. An action that stayed current gets its tick count incremented
  before its next execution. Processing stops on a new wait, a still-current
  action, a fade or movement. Empty queues clear state with skip flag 4,
  preserving the attack projectile (`Scriptable.cpp:506–554`).

The structural runner consumes decoded BCS records and receives the
opcode handlers, text generators and game-control services from the caller.
[Script scheduling](../runtime/tick-loop.md#5-scriptable-update-and-scheduling)
drives the runner from the outer tick. Headless tests drive decoded records
through slot evaluation and `Scriptable.processActions`.

### Opcode table initialization

`initializeIEScript` reads the required trigger, action and object IDS tables
and `script.2da`. The trigger scan masks IDs to 14 bits and stores the
condition flag from bit 14. Triggers and actions keep the first linked
handler for an ID, while object filters scan backwards. Unresolved names
are checked for synonyms after the scan. The name before the first
parenthesis is a case-insensitive prefix of the first matching link.
Identifier-field names require an exact case-insensitive match
(`GameScript.cpp:1284–1310,1383–1553`).

`gemact` and `gemtrig` replace handlers and flags. A successful override of
an empty slot appends its symbol to the main table. A replacement of an
existing slot keeps the original symbol. The first nonzero
`NextTriggerObject` override ID is recorded even when that name has no
handler. A prototype containing `o:` adds the matching object flag
(`GameScript.cpp:1555–1635`).

When `dlginst` exists, it and `scrinst` set separate instant flags.
Otherwise `instant` sets both flags. The optional `actsleep`, `chase` and
`svtriobj` tables add metadata only to linked opcodes. The runtime uses
the saved-trigger flag when updating `LastTrigger`
(`GameScript.cpp:1341–1370,1637–1664,1789–1801`,
`Scriptable.cpp:642–645`).

`script.2da` configures the compiled and dialog object layouts independently.
Dialog names default to the compiled field names, and dialog field order
defaults to identity. Explicit order entries are one-based
(`GameScript.cpp:1666–1734`). The initialized parser, matcher and runtime
share the resulting dispatch metadata. The JS port treats out-of-range
action and object indices as invalid and lets per-game tables become
unreachable with their runtime.

### Text action and trigger compilation

`ParseText` compiles one statement into the same record shape as the
compiled BCS reader. Action lookup checks `gemact` before the main action
table. Trigger lookup uses the main trigger table and preserves a leading
negation. Lookup within each table scans backwards by the name through its
opening parenthesis (`ParseText.cpp:464–532`). The port's non-logging
`hasAction` capability lookup uses that same override-first name resolution.
`GameControl::CanRun` uses it for the cached `hasRun` probe
(`GameControl.cpp:287–293`), so an optional action absent from the game's table
is not reported as a scripting error; real compilation still logs invalid or
malformed actions.

- Integer parameters use the prototype's optional IDS suffix and accept a
  numeric token first. Point coordinates always parse as decimal.
  Values after the second integer overwrite the third integer slot
  (`ParseText.cpp:28–79,185–205,357–377`).
- Objects use script names, the dialog-specific IDS field order or
  innermost-first filters. A bracket nested under filters can leave
  `-1` as the first filter when the empty object token misses the IDS
  lookup. Matching skips negative filters. An omitted object at a closing
  parenthesis becomes Myself (`ParseText.cpp:80–146`,
  `Matching.cpp:73–76`).
- Actions normally use object slots one and two. ActionOverride transfers
  its sender to slot zero of the inner action. Direct actions seed a
  global-ID selector and `GenerateActionDirect` fills the ID and invalidates
  the point (`ParseText.cpp:165–173,208–249,534–544`).
- Merged strings reserve six characters for scope and require the context
  immediately after a comma and quote. String parsing retains the original
  hash-delimiter rules. An action string stops at a comma, while a trigger
  string can include it (`ParseText.cpp:148–156,251–327,384–454`).

The engine binds text generation by default when initializing script
tables. The structural dialogue importer [splits dialogue text](dialog.md#2-runtime-objects) before compilation.
The JS compiler bounds text reads and rejects opcode IDs outside the
dispatch tables.

## 5. Trigger/action implementation surface (what to port first)

Implement a subset registry `{ id: {name, evaluate|perform} }` loaded from
the game's IDS so ids match data, and implement in this order (covers the
demo's scripts — verify against `scripts/*.bcs` in real data with the
`inspect` CLI as each lands):

- triggers: `RealGlobalTimerExpired`, `GlobalTimerExpired/NotExpired`,
  `InParty/InPartyAlive`, `Global/Local/SetGlobal`-related (`Global`,
  `Gender`, `Class`, `Race`, `Level`, `HP`, `Dead`, `See`, `CanBeSeenBy`,
  `Detected`, `Allegiance`, `Range`, `CombatCounter`, `InCombat`,
  `RandomNum`, `NumTimesTalkedTo`, `PartyRestSuggested`, `Heard`, `Help`,
  `OnCreation`, `StartPlayerDialog`, `Exists`, `Specifics`, `Name`).
- actions: `MoveToPoint`, `Walk`, `Run`, `MoveWhere`, `Attack`,
  `AttackReevaluate`, `CastSpell*`, `UseItem*`, `Speak`, `DisplayString*`,
  `DisplayHead`, `CreateCreature`, `LeaveAreaLUA`, `DoorOpen/Close/Lock`,
  `SetGlobal`, `SetInterrupt`, `Wait`, `RandomWalk`, `Face`, `Follow`,
  `EscapeArea`, `Die`, `DestroySelf`, `StartDialogue/Dialogue/Interact`,
  `GiveItem*`, `TakeItem*`, `EquipItem`, `SetStance`, `NoAction`,
  `MakeUnselectable`, `SetAllegiance`, `ChangeAIScript`, `CutSceneId`,
  `StartCutScene`, `EndCutSceneMode`, `ForceSave`, `RestParty`,
  `ExploreArea`, `RevealOnMap`.

Object specs: parse the full `OB` syntax (the `Object` struct: kit,
generalized-id, allegiance, gender, class, level, party, … + name +
optional rectangle) and implement `GetMatchingActor` via the existing
`GetActorAtObject` selection rules (the big `Scriptable::Search` table in
GemRB `GameScript/Scriptable.cpp` — same rules as our `GetObjectsForExpr`).

## 6. Port mapping

| GemRB                    | grb-js target                                                   |
| ------------------------ | --------------------------------------------------------------- |
| ParseBCS.cpp             | `packages/engine/src/core/GameScript/ParseBCS.js`               |
| GameScript.cpp           | `packages/sim/src/bcs/game-script.js`                           |
| Triggers.cpp/Actions.cpp | `packages/sim/src/bcs/triggers/*.js`, `actions/*.js` (registry) |
| IDS tables               | reuse `packages/core/src/formats/ids.js`                        |

## 7. Tests

- parse fixtures: hand-built line streams (write them as `.bcs` golden
  fixtures mirroring real BG2 blocks captured with the `inspect` CLI from
  real `scripts/`); assert block tree, weights, object specs.
- first-true-wins + `Continue()` chain across two slots (script A ends in
  Continue, B's block runs same tick).
- interrupt matrix: action running × {IF_NOINT, same block, different block}.
- `Wait` gating: queued actions don't start during countdown.
- weighted response selection with seeded RNG: 1000 rolls match weights ±.
- differential: real BG2 scripts (e.g. `AR0601.bcs`, `IENIGUS.bcs`) load,
  every trigger/action id resolves against the game's IDS — a CI check that
  our implementation registry covers all **referenced** ids.

## 8. Script engine law census (rounds 56–57, landed)

Action/trigger bodies ported since the §5 list was written — the exact laws,
the ones a reader must not "fix" from intuition:

- **`Wait` reads int0, not int1** (`Actions.cpp:1076–1090`): `Wait(int0×tps)`
  — `GameScript::Wait` passes `int0Parameter * defaultTicksPerSec`
  (`:1079`) to `Scriptable::SetWait`. `SmallWait` (`:1109–1122`) is the same
  call with raw ticks. The text-dump layout `%d %d %d %d %d"…" "…" AC`
  (`ParseBCS.cpp:241`) is int0, x, y, int1, int2 — so the visible first
  number in compiled dumps **is** the duration. Our early sim used int1 and
  was wrong; fixtures `script-runner.test.js`/`script-registry.test.js` pin
  int0 now.
- **Same-cell stop law** (`Movable.cpp:783` `Movable::WalkTo`): when the
  destination shares the current searchmap cell with the actor (`:838–843`),
  upstream calls `ClearPath(true)` — clearing **both** the path _and_
  `Destination` — turns the head to face the point, and returns; `InMove`
  stays false. Consequences ported verbatim into `movable.js` `walkTo`:
  a `MoveToPoint` whose target is within the same 16px cell releases the
  next scheduler tick; `findPath` on the same cell returns the single-node
  `[destPoint]` (`pathfinder.js:181`), which would otherwise livelock — the
  limb runs **before** the path search. An external `stop()` does **not**
  release a `MoveToPoint` (only pathless-on-arrival and the same-cell limb
  do).
- **`SetInterrupt` polarity** (`Actions.cpp:6777`, action 0x56):
  `int0 ? Interrupt() : NoInterrupt()` — nonzero int0 _enables_ interrupts.
  `Actor::Interrupt` also aborts casts/attacks upstream; our gate drops
  trigger dispatch while `IF_NOINT` holds, so a cast in flight finishes
  (deviation).
- **Dialogue family** (0x8 `Dialogue`, 0xC6 `StartDialogueNoSet`,
  `Actions.cpp:2045`/`:2317`): busy-target resolution simplified (we open on
  the owner's talk target without GemRB's full `GetActorForTalk` search);
  `talkCount++` runs before the async `openDialog`, so `NumTimesTalkedTo`
  (trigger 0x39) counts openings, not completions — matches upstream's
  increment at `StartDialogue`.
- **`NumTimesTalkedTo` family** (`Triggers.cpp:1347/1361/1375`, disc ids
  0x39–0x3b): compares the operand's (default sender) `TalkCount` against
  int0 **unsigned** (`(ieDword) int0Parameter`) — a negative int0 wraps and
  only ever satisfies `LT`.
- **Contact distance is an action law, not a trigger law**:
  `personalDistancePx` (spells.js, `max(0, hypot − c2r(a) − c2r(b))`,
  contact at 24px with circleSize 1) gates `Attack`'s walk-or-swing limb
  (`Actions.cpp:5295` → `AttackCore` GSUtils.cpp:1512–1602: walk while
  `!WithinPersonalRange(attacker, target, weaponRange)`, `weaponRange =
GetWeaponRange(equipped)`, **+10 for doors/containers**, `:1568–1571`,
  limb `:1584`); the sim reads no ITM range and walks to full personal
  contact (weaponRange ≡ 0 ft — documented deviation). `GetVisualRange`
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
files, 0 parse failures**; 187 action opcodes used / 30108 occurrences,
149 unimplemented / 8538 (28.4 %); 117 trigger opcodes / 27678
occurrences, 93 unimplemented / 8262 (29.9 %). The batch picked the
highest-usage opcodes whose models already exist: `SetGlobalTimer` (213),
`StartTimer` (20), `StartCombatCounter` (2) and triggers
`GlobalTimerExpired` (362), `StateCheck` (720), `HPPercentLT/GT/EQ`
(346/3/1), `AreaCheck` (309), `CombatCounter/GT/LT` (223/1/—), `Exists`
(141), `GlobalTimerNotExpired` (49), `TimerExpired` (15), `NotStateCheck`
(3). Deferred with reasons: `HaveSpell` (2393) needs the spellbook;
`Clicked` the host; `PartyHasItem` inventories (landed round 78, §15);
`Contains`/`Opened`/`OpenDoor`/`CloseDoor` the container & door-scriptable
model; `LeaveAreaLUA` the worldmap; `RealSetGlobalTimer` (29) +
`RealGlobalTimerExpired` (21) the GemRB `RealTime` clock (the sim has only
the paused game clock; **resolved round 76 — §14**); visual/cutscene
families the host.

- **A global timer is a scoped script variable** holding an absolute
  expiry tick: `SetGlobalTimer` stores `seconds × tps + GameTime` in the
  scope encoded in its name (`Actions.cpp:138–145` and §16). `GlobalTimerExpired`/`NotExpired`
  (`Triggers.cpp:818–839`) compare it to `GameTime` with **both arms
  strict** (`value < GameTime` / `value > GameTime`) and **zero or missing
  is never valid on either arm** (BG2 never sets `ZERO_TIMER_IS_VALID`, so
  the `value1 ||` short-circuit upstream always holds). At
  `expiry == GameTime` both triggers are false; both strict comparisons
  are verbatim, not a typo.
- **Per-scriptable timers** (`StartTimer` 0x3d →
  `Scriptable::StartTimer`, `Scriptable.cpp:1677–1687`) live in a
  `scriptTimers` map (ID → `GameTime + duration×tps`, re-arm overwrites).
  `TimerExpired` (`Scriptable.cpp:1663–1675`, trigger `Triggers.cpp:4064`)
  has two quirks vs the global family: expiry **`<=` GameTime** counts as
  expired, and the entry is **erased on the first true** ("expired timers
  become inactive after being checked" — one-shot consume). Missing ID is
  false.
- `StartCombatCounter` (0x113) **ignores its parameter** and is really
  `PlayAreaSong(AreaSong::Battle, true, true)` (`Actions.cpp:1914–1919`);
  logged no-op in the sim (no audio model).
- **`StateCheck` (0x37) is a bitmask over `IE_STATE_ID` (206)**
  (`Triggers.cpp:2566–2578`): `stat & int0` on the operand (default
  sender), non-actor/unresolvable → false. **`NotStateCheck` (0x38) is
  NOT its negation** (`:2596–2608`): it fires on `stat & ~int0` — the
  actor holds some state bit _outside_ the mask — so an actor with zero
  states fails both arms.
- **`HPPercent{EQ,GT,LT}` (0x2c–0x2e)** compare against
  `GetHPPercent` (`Triggers.cpp:2062/2075/2090`, `GSUtils.cpp:121–136`):
  non-actor → 0; `maxHP < 1` → 0; current HP `< 1` → 0; otherwise integer
  `hp×100/max`. GemRB's "current HP" is `GetBase(IE_HITPOINTS)` because
  its damage is an `AT_ADD_PERMANENT` effect on the _base_ — the sim's
  `actor.hp` mirrors that base; GemRB reads modified max HP, the sim reads
  boot-time `hpMax` (no max-HP modifiers ported yet — deviation).
  `int0Parameter` casts unsigned. Upstream's `SetLastTrigger(trigger_hpgt)`
  has no sim model (skipped, as for `Exists`/`StateCheck`).
- **`AreaCheck` (0x7e)** (`Triggers.cpp:2816–2823`): current area
  script-resref equals `str0`; BG2 ARE headers carry no script-ref, so
  GemRB's area resref **is** the area name and the disc scripts compare
  names — case-insensitive (ResRef equality). No current area → false.
- **`CombatCounter` (0x83), `CombatCounterLT` (0x84), `CombatCounterGT`
  (0x85)** (`Triggers.cpp:3292–3306`): unsigned (`(ieDword) int0`) compare
  against `Game->CombatCounter` — the sim's decaying
  `game.combatCounter`; kept via `>>>0` like the `NumTimesTalkedTo`
  family.
- **`Exists` (0x0d)** (`Triggers.cpp:343–350`): true while the operand
  resolves (dead actors resolve until removal).
- **`GetScriptableFromObject` operand law, corrected round 58**: an
  _empty_ object operand defaults to the sender, but a **named object that
  fails to resolve is NULL and every O: trigger returns false on it**
  (`if (!scr) return 0` at all call sites). The previous
  `resolveObject(...) ?? owner` shape in `HPEQ/GT/LT` and
  `NumTimesTalkedTo/GT/LT` wrongly fell back to the sender in the second
  case; `script-triggers.js` now shares one `resolveTarget` helper that
  encodes the distinction. `See`/`Range`/`Entered` and other
  `GetTriggerObject` consumers keep their existing behavior for now.

## 10. Vision, time, identity and queue housekeeping (rounds 59–63, landed)

This batch was forced by a phantom boot-time dialog on the web host (an
AR0602 duergar block firing `StartDialogueNoSet` NPC↔NPC); digging the real
activation laws out of GemRB produced the map-level spec
[`area-activation.md`](../world/area-activation.md). Trigger-side additions:

- **`See`/`Detect` (0x14/0x15)** = `SeeCore` with flags `GA_NO_DEAD|GA_NO_HIDDEN`
  / `2` only (`Triggers.cpp:2381–2391`). `SeeCore` (`GSUtils.cpp:604–641`):
  null ⇒ 0; dead filtered unless `int0` nonzero (Detect); **different area
  ⇒ 0**; then `CanSee`→`WithinRange` with feet = `GetStat(IE_VISUALRANGE
= 147)`, seeded **28** by CRE import (`CREImporter.cpp:827` ←
  `VOODOO_VISUAL_RANGE`, `Scriptable.cpp:34`; `GetVisualRange`
  `Scriptable.cpp:1644–1652`). `WithinRange`
  (`Core.cpp:201–204` + `Feet2Pixels :175–181`) is an **ellipse**:
  `(dx/16)² + (dy/12)² ≤ feet²` in searchmap px. `CanSee`'s final limb
  `return map->IsVisibleLOS(target->SMPos, Sender->SMPos)`
  (`GSUtils.cpp:596`; SIDEWALL blocks, `Map.cpp:2314–2317`) landed in round
  93 (audit P08) via `Map::isVisibleLOS` (`movement-and-pathfinding.md` §7, the
  round-67 ray also gating `Attack`) — but only for **ACTOR senders**: a
  non-actor sender takes `los = HasFeature(RULES_3ED)` — false on BG2 — and
  `CanSee` returns 1 on the range check alone (`GSUtils.cpp:581–595`, the
  iwd2 ar6102 SeeDeadMandal comment). LastSeen/LastMarked/LastTrigger
  bookkeeping remains skipped (no objects bag).
- **`Range` (0x1b)** (`Triggers.cpp:1535–1581`): raw squared px vs `(int0+1)²`
  (the `+1` is real — `Range(4)` accepts dist² 25), DiffMode on **int1**
  (0 ≤ 1 == 2 < 3 > 4 ≥ 5 !=); null or cross-area ⇒ 0. The old sim used
  Manhattan px and always-≤ — both replaced with the law (this alone kills the
  phantom dialog's 90-ft trigger).
- **Clock family** (`Triggers.cpp:3262–3288`) rides `GemRB::Schedule(mask,
GameTime)` (`core/Interface.cpp:908–909`, fields at `Interface.h:108–109`): `hour_sec = 300`, `hour_size = 4500`,
  day = 7200 s; sim equivalent `1 << Math.floor(((t − 2250) >>> 0 / 15 % 7200) / 300)`
  — 2250 = the dawn hour offset GemRB folds into `GameTime`
  (`Interface.cpp:908–911`). **Upstream quirks verbatim**: hour 0 = the
  end-of-day alias of 24; `TimeGT(h)` valid 0..22, mask `bits h..23`;
  **`TimeLT(h)` valid 1..23, mask `bits 0..h−2 | (1 << 23)`** — the ORed
  end-of-day bit makes `TimeLT(1)` fire **only** in the hour-24 window
  (`0xFFFFFFu >> 24 == 0`); out-of-range h ⇒ 0.
- **Stat compare family — operand-slot law** (verified against every body):
  the text dump prints int0 first, but `CheckStat{,GT,LT}` (`Triggers.cpp:2148–2176`)
  read **int1Parameter = stat**, **int0Parameter = value**, operand defaults
  to sender; compares are **signed** (`(ie dword)`) — negative stats pass;
  **`CheckStat` refuses `IE_ENCUMBRANCE (71)` outright** (`:2171`, returns 0).
  `XPGT`/`XPLT` (`:2115/2129`) are the **unsigned** (`ieDword`) family over
  `IE_XP (44)`: `0x80000000` is a huge XP total. `LevelGT` (`:2325–2335`)
  averages the positive multiclass level slots (`(L1 + L2 + L3) / n`,
  n = positives, 0 ⇒ `GetLevel(false)`) vs `int0`.
- **`Alignment` (0xa2)** (`Objects.cpp:1204–1220`): two **independent nibble
  bands** — `(param & 0x0f) vs (value & 0x0f)` then `(param & 0xf0) vs
(value & 0xf0)`; a **zero** nibble in the operand is the wildcard, any
  other nibble is an exact compare (so `0x2f` matches only `0x2f`; the
  IESDP "group" reading is wrong).
- **`InParty` (0x67)** (`Triggers.cpp:313–324`): membership test against
  `Game->GetParty()` (operand resolves, else sender); **`InPartySlot`
  (0x68)** (`:336–348`): `party[int0] === target` identity (slot 0 is the
  first member).
- **`LeaderOf` (OBJECT.ids 2) = `objects.LastFollowed`**
  (`Objects.cpp:408–421`): subject = operand else sender; result =
  `area.GetActorByGlobalID(subject->objects.LastFollowed)`, empty list if
  unset. `LastFollowed` ("gemrb extension", `Scriptable.h:223`) is written
  **only** by `Follow` (`Actions.cpp:7156`), `RunFollow` (:7178),
  `ProtectObject` (:7215), `FollowObjectFormation` (:7249) and
  `MoveToObjectFollow`→`Actor::SetLeader` (`Actor.cpp:8156`, call at
  `Actions.cpp:1520`). **`Game::JoinParty` (`Game.cpp:433–`) does not set
  it**, and no GUIScript does — so town NPCs resolve `LeaderOf` to **null**,
  `See/Detect(null)` ⇒ 0, and the EE `AttackedBy(LeaderOf(GroupOf(Myself)))`
  greeting blocks **never fire** (`MatchActor` `Matching.cpp:393–456` →
  `DoObjectFiltering` `:54–93`: a filter yielding an empty list breaks the
  chain to `nullptr` ⇒ false). Our sim now mirrors this exactly — the old
  "group leader" fallback in `resolveObject` case 2 was wrong and resurrected
  the phantom dialog (fixed round 61; see area-activation.md §5 for the
  full activation argument).
- **`AttackedBy` (0x2)** (`Triggers.cpp:3395–3401`): on match, records
  `objects.LastMarked` if target ≠ sender. Sim keeps
  `lastAttacker`/`attackers` (`script-triggers.js:198–206`) — equivalent for
  the disc's usages now that the LeaderOf chain resolves honestly.
- **Queue housekeeping actions**: `NoAction` (Actions.cpp :6155 — "done"
  release, no state), `ClearActions` (`:6160–6171` — operand defaults to
  sender, `Deactivate`-style stop; unresolvable operand logs
  "Couldn't find target!" and releases), `ClearAllActions` (`:6175+` — stops
  **every** non-dead actor in the sender's area _other than the sender_…
  upstream actually calls `Map::ClearAllActions()` which excludes the
  sender; sim mirrors via actor iteration skipping `owner`),
  `AddJournalEntry` (`:1738` → `Game::AddJournalEntry`, forwarded through
  the `world.addJournalEntry` seam — journal.md).
- **Trigger-id binding law**: `TRIGGER.ids`/`ACTION.ids` on this disc are
  decimal except `0x2 AttackedBy`, `0x20 HitBy`, `0x2F Heard`; ids missing
  from the KEY fall back to the numeric-id handlers (sim binds
  `value & 0x3fff` — the 0x4000 flag bit is never part of the opcode).
  Handlers must look ids up by the **split name** (before `(`), matching
  `bindTriggerIds`; a full-symbol-key lookup silently yields `undefined &
0x3fff = 0` = no handler (bit us in the pin tests).

Tests: `script-stats-identity.test.js` (13 pins incl. the TimeLT quirk, the
signed/unsigned split, the Alignment nibble math, the ellipse boundary),
`combat-reactions-real-disc.test.js` (real AR0601 scripts — mephit
retaliation with the honest LeaderOf), `script-registry.test.js` (id binds).

## 11. Typed IDS operands and the EQUIP family (round 64, landed)

**The typed-table law.** A `I:` operand whose prototype carries a `*name`
suffix resolves non-numeric text against the ids table of that name —
`ParseIntParam` (`ParseText.cpp:55–79`) → `GetIdsValue` (`ParseText.cpp:
30–53`): numeric literal wins; the `anyone` prefix is Nothing (0,
`ParseText.cpp:47–48`); otherwise `core->LoadSymbol(table)` **lazily** loads
the table by name. A missing table logs ERROR and returns **−1**
(`ParseText.cpp:43–45`); a loaded table with an unknown symbol also returns **−1**
(`IDSImporter.cpp:39–47`). `-1` is not a safe sentinel: `SetInterrupt` treats any
nonzero int0 as _enable_ (`Actions.cpp:6777`), so a missing `boolean.ids`
turns `SetInterrupt(FALSE)` into "enable interrupts" — the silent inversion
seen in the AR0603 console dump. Since our host compiles text lazily at
first run, the loader must be **eager per referenced table**:
`missingIdsTables(registry)` (sim) + host preload loop
(`apps/web/main.js`, `getText(UPPER(name), ids)`; tables the disc doesn't
ship stay unregistered so the −1 law is unchanged). The demo disc's real
prototypes reference `boolean`, `spell`, `slots`, `scroll`, `scrlev`,
`time`, `weather`, `gtimes`, `soundoff`, …; `boolean.ids` exists
(`0 FALSE 1 TRUE`).

**The EQUIP family is inert without inventories.** `EquipMostDamagingMelee`
(ids 149) and `EquipRanged` (174) wrap `Inventory::EquipBestWeapon`
(`Actions.cpp:6718–6734` → `Inventory.cpp:1784–1823`). Our placed CREs carry
no item-slot inventory: the melee scan (`:1800–1817`) finds nothing,
bestSlot stays `SLOT_FIST` (`:1786`), and `EquipItem(SLOT_FIST)` (`:1822`)
changes nothing for an unarmed actor; the ranged arm bails at
`CanEquipRanged` (`:1752–1779`) before any equip. Handlers therefore return
`"done"` with a DEBUG trace — a documented deviation pending NPC inventories

- `Item::GetDamagePotential`.

**Warning naming.** Binary records only carry numeric ids, so the
no-handler warning resolves the symbol through ACTION.ids
(`actionSymbolById`, ids entries scanned by `value === id`; unbound opcodes
included) → `EQUIPRANGED (#174)`.

Tests: `script-boolean-ids.test.js` (synthetic + GRB_TEST_DATA block).

## 12. Weapon reach and the AttackCore walk-or-swing (round 65, landed)

**GetWeaponRange (Actor.cpp:7670–7672).** `min(weaponInfo[hand].range,
GetVisualRange())`, both in feet. `GetVisualRange`
(`Scriptable.cpp:1644–1652`) is the IE_VISUALRANGE (147) stat; CRE import
seeds 28 (`CREImporter.cpp:827` ← `Scriptable::VOODOO_VISUAL_RANGE`,
`Scriptable.cpp:34`). The other side, `weaponInfo[hand].range`, comes from
`Inventory::GetWeaponInfo` (`Inventory.cpp:1420–1465`) reading the ITM
**extended-header Range column** (u16 @0x0e): melee ⇒ the striking header's
`Range + 1` (`:1515`), ranged ⇒ the launcher header's `Range + 1` (`:1483`
— "projectile has no effect on it"). The `+1` means the fists ITM (Range 0) reaches **1 ft**, and the bare-hand case is not a special limb because
`GetUsedWeapon` (`Inventory.cpp:1561–1600`) falls back to SLOT_FIST, which
`Actor::SetupFist` (`Actor.cpp:10098–10116`) always fills with a
`fists.2da` row (`GetFist(clamp(XP level | monk level, 1, MAX_LEVEL))`) —
a real ITM. So `GetWeapon` (`Actor.cpp:6388–6393`) never yields null for an
Actor and AttackCore's "Weapon unusable" limb is unreachable for us. Our
sim boots the **raw** header value onto `actor.weapon.range`
(`area-boot.js loadWeapon`) and `getWeaponRange` applies the +1 and the
min-clamp, modeling the fist with `weapon ?? { range: 0 }`.

**The predicate geometry.** All distances are pixel-space vs. the
isometric ellipse: `Core::Feet2Pixels` (`Core.cpp:175–181`) =
`feet / sqrt((cos a / 16)² + (sin a / 12)²)` — 16 px/ft horizontally, 12
vertically, ~13.576 diagonally (same law the See trigger's ellipse uses).
`Core::WithinPersonalRange(a, b, feet)` (`Core.cpp:213–217`) =
`PersonalDistance(a, b) ≤ Feet2Pixels(feet, angle)`; `PersonalDistance`
(`Core.cpp:84–98`) is the px hypot minus **each** actor's
`CircleSize2Radius() × DistanceFactor` (4, `Core.cpp:43`), clamped to 0;
`Selectable::CircleSize2Radius` (`Selectable.cpp:18–26`) maps cs 1 → 3,
cs 2 → 4, else (n−1)×4.

**AttackCore (GSUtils.cpp:1535–1604), the walk-or-swing law.** After the
invisible/dead guard (:1546–1553, our Attack handler's
trigger_targetunreachable limb) and the "Weapon unusable" limb
(:1555–1566: `StopAttack` + `EquipBestWeapon(EQUIP_MELEE)` + release +
`trigger_unusable` — unreachable in our sim, see above), it takes
`weaponRange = GetWeaponRange` (:1568; doors/containers +10 ft :1569–1571)
and then (:1582–1590): if the pair is in **different areas**, or **not**
`WithinPersonalRange(attacker, target, weaponRange)`, or fails
`IsVisibleLOS`/`CanSee` → `MoveNearerTo(attacker, target,
Feet2Pixels(weaponRange, angle))` and return; doors/containers that are in
reach bash the lock and release (:1590–1597); otherwise `FaceTarget`
(:1600), record `objects.LastTarget{,Persistent}` and `PerformAttack`.
`MoveNearerTo` (`GSUtils.cpp:1606–1643`) walks to the target's position
but stops short by `Feet2Pixels(distance, angle)` **plus
3 × CircleSize2Radius for the mover, plus 3 × the target's when it is an
ST_ACTOR** — the lower DistanceFactor 3, so the walk ends still inside the
DF-4 PersonalDistance the swing predicate uses (no oscillation).
There is **no** post-walk recheck — the predicate simply re-runs on the
next action pass. Both `AttackOneRound` (`Actions.cpp:5214`) and
`AttackReevaluate` (`Actions.cpp:5375`) call AttackCore on **every** pass
of their hold windows, which is why our `attackCore` is shared by the
`Attack`, `AttackOneRound` and `AttackReevaluate` handlers
(`script-actions.js`); the per-round swing gate stays in `beginAttack`
(`nextAttackTick`, mirroring `Actor::Attack`'s round check).

**InWeaponRange trigger (Triggers.cpp:3625–3650).** Resolve the object
(→ false when absent/not an Actor), then `range = 0`;
`if (GetWeapon(false)) range = GetWeaponRange(false)`;
`if (GetWeapon(true)) range = max(range, GetWeaponRange(true))` (the max
is moot for our single-hand sim — the right-hand check itself is gated on
`leftOrRight && IsDualWielding()` upstream); return
`WithinPersonalRange(actor, tar, range)`.

**Deviations** (decisions.md 2026-11-09 round 65): door/container legs
(+10 ft, lock-bash), the cross-area leg of the walk predicate (no
`UseExit`/`MoveNearerTo` cross-area walk yet), `CanSee`
(the `IsVisibleLOS` ray leg landed in round 67, `movement-and-pathfinding.md`
§7 — and since round 68 the walk itself is `PF_SIGHT`-gated at its goal test,
so a blind approach routes to the first cell that can see the target,
`movement-and-pathfinding.md` §4; `CanSee` needs the map LOS bitmap — same
deviation as the See trigger),
"Weapon unusable", the
dual-wield left-hand max, and AC_NO_SOUND war-cry de-duplication (:1571–
1579, no audio). Disc pins (`weapon-range-real-disc.test.js`): AR0702
SW1H01 Range 1 ⇒ 2 ft, STAF01 and SPER01 Range 2 ⇒ 3 ft, WYVERN1 natural
attack 1 ⇒ 2 ft. Synthetic law tests: `weapon-range.test.js`.

## 13. Doors: ARE record, Door model, BashDoor and the AttackCore lock-mount (rounds 69–71, landed)

**The `BashDoor` action (`Actions.cpp:6594–6641`; `AF_BLOCKING | AF_ALIVE`,
`GameScript.cpp:533`).** Guards first: sender must be an Actor and the operand
must resolve (`GetScriptableFromObject` null → release, `:6598–6612`). Then
the target-type fork picks both the goal point and the distance metric:

- `ST_DOOR`: `pos = door->GetClosestApproach(Sender, distance)`
  (`Door.cpp:352–361`) — the **nearer** of the two record `toOpen` waypoints
  by **plain hypot** (`Distance`, `Core.cpp` — no radius term anywhere).
- `ST_CONTAINER`: `pos = target->Pos`, `distance = PersonalDistance(*pos,
Sender)` — the **Point** overload (`Core.cpp:78–96`) subtracts only the
  **sender's** `CircleSize2Radius × 4`; the target's radius does not count.
- anything else → release (`:6628`).

If `distance > MAX_OPERATING_DISTANCE` (**40 px**, `GameScript.cpp:53`) it is
`MoveNearerTo(Sender, *pos, 40, MNT::None)` and return — and that is the
**Point overload** (`GSUtils.cpp:1650–1680`): a **raw `WalkTo(pos, 40)` with
no radius correction** (contrast the Scriptable overload `:1606–1645` that
adds 3 × mover radius, plus 3 × target radius for ST_ACTOR; §12). So a BashDoor
approach walks **onto** the waypoint/position; the walk keeps the action
queued while `InMove()`, releases the instant the walk refused to start
(`:1672–1679`). Otherwise `CureInvisibility` (`:6636`) + `SetTargetMode
(Attack)` (presentation) + `TryBashLock(actor)` + `ReleaseCurrentAction()` —
**release on success and failure alike** (`:6641`).

**`Highlightable::TryBashLock` (`Highlightable.cpp:134–167`, BG2 branch) —
shared by doors and containers** (`sim/thieving.js highlightableBash`):
`bonus = GetStrengthBonus(2, IE_STR, IE_STREXTRA)` (the `strmod` col-2 row,
`mechanics/characters/stat-modifiers.md`; `LuckyRoll(1, 10, bonus, 0)`; **fail iff `roll <
LockDifficulty || LockDifficulty == 100`** (`:152` — 100 is bash-proof,
difficulty 0 is bash-friendly). Fail → `DisplayMsgAtLocation(failStr, FT_ANY,
XPCHANGE)` at the target, **nothing else** (the mount stays locked and
bashable). Success → `AddTrigger(trigger_unlocked, actor->GetGlobalID())` —
the **unqualified** call lands on `this`, i.e. on the **door/container**, not
the basher (`:160`), then `ImmediateEvent()` + `ResetTargetMode()`
(`:161–162`; our host seam `{kind:"ui", action:"reset-target-mode"}` →
`world.onResetTargetMode?.()`). `Door::TryBashLock` (`Door.cpp:317–324`) is
the highlightable body with `DoorBashFail`/`DoorBashDone`, plus
`SetDoorLocked(false, true)` and `Flags |= DOOR_BROKEN` (16): the bash
**unlocks but never opens** the door, and because only `== 100` bails,
**bashing an unlocked door (difficulty 0) still succeeds** and leaves it
DOOR_BROKEN — upstream law kept verbatim. `Container::TryBashLock` (`Container.cpp:140–145`)
clears `CONT_LOCKED` (`SetContainerLocked(false)`, `:83–88`) +
`ContainerBashDone/Fail`, no BROKEN flag. `FaceTarget` (`:156`) is visual → skipped.

**AttackCore's lock-mount limb (`GSUtils.cpp:1569–1571, 1590–1597`) — now
implemented** (§12 cited it before the model existed): doors/containers take
`weaponRange += 10` ft, use the **Scriptable** MoveNearerTo walk limb (§12),
and once in range: `if (lockMount->IsLocked()) lockMount->TryBashLock
(attacker);` then `Sender->ReleaseCurrentAction()` — the release happens
**also for an unlocked mount** (`:1594`), so attacking an open door never
swings and never bashes: it just ends the action.

**`Door` model (`sim/doors.js`, record from `mechanics/resources/are-entities.md`).**
`scriptName` = ARE longName with whitespace stripped, 32 B truncated, **case
preserved** (`MakeVariable`, `ie_types.h:198–209`; `TileMap::GetDoor/
GetContainer` compare `ieVariable` case-insensitively `:96–102/:162–168`,
`ie_types.h:103`, `CString.h:184–189`); `Pos` = center of the
current-state polygon's outline bbox (`Door.cpp:70–74`; stand-in: ARE
`closedBBox` center); `isLocked()` tests the `DOOR_LOCKED` (2) flag,
`SetDoorLocked` flips it only when the state differs (`Door.cpp:144–160`).
Deviation: doors are upstream-ticked (`Map.cpp:424, 575`) but `Door.update()`
is a **no-op** here — the open/close/reset timer law is unported; the ARE
`script` slot is stored, not installed. `TRIGGER_UNLOCKED` (0x57) records
queue on the door itself (`addTrigger`) for that future script.

Tests: `doors.test.js` (fixture + synthetic + AR0700 census).

**Round 70 extension — OpenDoor / CloseDoor**: `OpenDoor`
(`Actions.cpp:2572–2592`, id 839 `GameScript.cpp:839`) resolves the object;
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

**ToggleDoor + PickLock (round 71).** `ToggleDoor` (`Actions.cpp:2612–2655`,
registered `"nidspecial9"` + `AF_BLOCKING`, `GameScript.cpp:834` — an internal
hack with **no ACTION.ids entry**, table index 772) is the engine's door-**use**
action, queued only by `GameControl::HandleDoor` (`GameControl.cpp:2036–2064`)
after `door->AddTrigger(trigger_clicked 0x70, actor)` with
`int0Parameter = door->GetGlobalID()`. Law (full text `mechanics/world/doors.md` §8):
door looked up **by global ID** in the sender's area (`GetDoorByGlobalID
:2622`); **null door and unlock refusal both RELEASE** (unlike OpenDoor's
keep-running quirk); out of range **walks** (`MoveNearerTo` Point overload,
40 px `MAX_OPERATING_DISTANCE`, `MNT::None`); the refusal prints the iwd2
`DOOR_LOCKEDINFOTEXT` 0x8000 (`Door.h:33`) custom `LockedStrRef` ungated or
`HCStrings::DoorLocked` under `FT_MISC`, and queues `trigger_failedtoopen`
0xaf (`Scriptable.h:182`) on the **door** with the actor gid; success is
`SetDoorOpen(!IsOpen(), TRUE, actorGID)` — playsound TRUE and `addTrigger`
default TRUE, the **opposite** of OpenDoor's trigger-less pass — then
`SetWait(1)` before release. `PickLock` (`:2520–2569`, `"picklock"`,
`GameScript.cpp:844`) is the Pick-cursor action queued by `GameControl::
TryToPick` (`GameControl.cpp:1826–1832`; `Trapped && TrapDetected` →
RemoveTraps instead): ST_DOOR already-open → **silent release**, door pos via
`GetClosestApproach`, container pos = its `Pos` with the plain **no-radius**
`Distance` (`:2543–2546`), other types release; in range the pick runs **only
under `IsLocked()`** (`:2558–2561`, dispatch + XP law in §13 round-69 /
`mechanics/characters/thieving.md`), same walk branch, then `SetWait(1)` + release.
`RemoveTraps` (`:2439–2518`) **landed round 74** — the trapped-detected-door
verb runs the real BCS opcode; disarm is `thieving.js tryDisarm` (a fail springs
the trap), ST_PROXIMITY unported (`mechanics/world/doors.md` §12). Correction (also
`decisions.md` 2026-11-10): the round-70
docs called an auto-close `Door::Trigger` timer backlog — **`Door` has no
`Trigger()` override**; doors only change state via scripts/GUI/boot/
BG1-`AutoLockDoors` (`mechanics/world/doors.md` §9).

## 14. The RealTime clock, AI-script swapping and the operating distance (round 76, landed)

**The trigger-id masking law.** BG2's `TRIGGER.ids` values carry the bit
`TF_CONDITION = 0x4000` (`GameScript.h:253`) — a **write-only dead flag**
(every trigger evaluation path ignores it; grepping the tree shows no
reader). `SetupTriggers` binds `i &= 0x3fff` and **ignores `i >=
MAX_TRIGGERS (300)`** (`GameScript.cpp:1394–1395`); `SetupActions` does **no
masking** — `ACTION.ids` values bind verbatim. Consequence on the demo:
`0x40B5/0x40B6/0x40B7` (RealGlobalTimerExact/Expired/NotExpired) bind at
masked **181/182/183**, and action 268/60/208 bind verbatim. Any ids-probe
must mask triggers and must not mask actions.

**Two clocks.** `Game::RealTime` (`Game.h:254`) increments once per real
10 Hz tick **regardless of `DF_FREEZE_SCRIPTS`** — the three increment sites
are `GlobalTimer.cpp:30/161/186` (fade/pause/dialog passes); `GameTime`
(our `world.time`) freezes while a dialog holds the script clock (§9's
`GlobalTimerExpired` world). Timers therefore come in two species: the §9
`SetGlobalTimer` family stamps expiry on `GameTime`, the `RealSetGlobalTimer`
family on `RealTime`.

- **`RealSetGlobalTimer` (ACTION.ids 268, `Actions.cpp:176–182`)**:
  `SetVariable(Sender, string0, int0 * defaultTicksPerSec + RealTime)` —
  the duration is seconds scaled by the config tick rate (15 on the demo),
  stamped as an **absolute `RealTime` deadline**. This releases the §9
  deferral (`RealSetGlobalTimer` 29 / `RealGlobalTimerExpired` 21 full-disc
  occurrences — only the Expired variant ships on the disc). The
  `globaljaheiraromance` scripts stamp 1/10/30/3600/36000 s.
- **`RealGlobalTimerExact`/`Expired`/`NotExpired` (masked 181/182/183,
  disc `0x40B5–7`, `Triggers.cpp:778–805`)**: all three first require the
  timer to have a valid scope and a nonzero value (`valid && value1 != 0`),
  as with the §9 expiry comparisons. Exact is `value1 == RealTime` (a **one-tick
  window** — the trigger can fire on exactly the deadline tick and never
  again), Expired is strict `value1 < RealTime` (equality is **not**
  expired), NotExpired is `value1 > RealTime`. The disc only uses
  `RealGlobalTimerExpired`.
- **Deviation**: our `game.realTime` increments once per `worldTick`
  (`game.js`), so it tracks `gameTime` 1:1 except while a **modeled**
  dialog freeze holds `gameTime` — upstream's unmodeled pauses/fades would
  diverge further. `advanceTime` bumps `gameTime` only (tests set
  `game.realTime` to model a live session).

**`ChangeAIScript` (ACTION.ids 60, `Actions.cpp:897–905` +
`Scriptable::SetScript` `Scriptable.cpp:120–139`)**: `int0 >= MAX_SCRIPTS
(8)` → silent release; empty / `"NONE"` resref **clears the slot** (BG2
`UseAsLibrary = false`); otherwise the slot is swapped. Deviations: the
running-script → `dead = true` lifecycle is not modeled — the swap is a
synchronous atomic `Scriptable.replaceScript(slot, compiled | null)`; the
`.bs` / `AI_SCRIPT_LEVEL` branch is out of scope (host AI level unmodeled).
Disc users swap `druidx` (slot 2), `wtarsgt` (slot 7) and clear slots 2/6/7
with empty resrefs. This landed the **script loader seam**
(`sim/script-loader.js`): `createScriptLoader(scheduler)` caches
resRef→`CompiledScript | null`; an action holding on `peek() === undefined`
kicks `load()` and re-applies on the next pass (the `applySpellWaitRef`
pattern); a scheduler miss is **cached as null** — a silent inert slot, and
crucially the hold releases on the next pass instead of hanging.
`area-boot.js` shares the same loader instance (`game.scriptLoader`).

**The 40 px operating distance.** `MoveToObjectNoInterrupt` (ACTION.ids 208,
`Actions.cpp:1484–1487`) is `MoveToObjectCore(..., IF_NOINT, false)`; both
it and plain `MoveToObject` (no users among the shipped demo scripts —
ported to complete the family) share the core (`GSUtils.cpp:1425–1475`): an unresolved
operand **releases with no interrupt** (the `R_ERROR` limb); then
`if (PersonalDistance(owner, target) < MAX_OPERATING_DISTANCE)` —
`MAX_OPERATING_DISTANCE = 40` px (`GameScript.cpp:53`) — `Interrupt()` (only
under `IF_NOINT`) and release; otherwise `WalkTo(dest + Int0/Int1 offset)`
**re-issued only if `!InMove || Destination != dest`**, and still-`!InMove`
after the call → release (+ `Interrupt()` under `IF_NOINT`). The distance is
**center-to-center after radii**: `PersonalDistance = hypot − 4·c2r(a) −
4·c2r(b)` (`Core.cpp:84–97`, `circleSize2Radius(1) = 3`), so a circle-size-1
pair releases below 40 + 24 = **64 px center gap**. `Interrupt()` clears
`IF_NOINT` (`Scriptable.cpp:592`). Deviations: the operating-distance release
**stops** the walk (upstream lets the blocked path stall; our collision
resolution cannot bump into the target, so a held `MoveToObject` would
retry-ping-pong forever); a cross-area target releases instead of
transitioning; the demo's `tiana.bcs` passes empty operands → the
`R_ERROR` release limb runs without interrupting. Tests:
`script-real-timers.test.js` +8 (clock, all three comparisons, the
dialog-freeze divergence, loader hold-and-release, miss caching, disc
binding of 268/60/208 + 0x40B5–7).

## 15. Inventory presence triggers (round 78)

- `PartyHasItem` (masked 66, `Triggers.cpp:1217–1229`) queries party
  inventories. `GetPartySize(true)` counts members without `STATE_DEAD`
  (`Game.cpp:145–150/510–522`). `GetPC(i, true)` decrements the index even
  for a dead member (`Game.cpp:222–236`). The scan therefore visits the
  first _living-count_ physical party slots and skips dead occupants.
  A dead member before the end of the scan can hide a later living member.
  The sim also checks `IF_REALLYDIED` because its death path uses that flag.
- `HasItem` (97, `Triggers.cpp:1045–1081`) accepts actors and containers.
  Its empty resref selects the `HasItemType` ITM-flag branch, which is
  deferred. `Contains` (117, `Triggers.cpp:1020–1032`) accepts containers.
  Both follow the §9 sender default for an absent operand. A failed named
  lookup returns false. `Inventory::HasItem` compares case-insensitive
  resrefs and requires every bit in the optional `int0` CREItem flag mask
  (`Inventory.cpp:298–313`). An empty resref is a wildcard for `Contains`
  and `PartyHasItem`. The port covers direct items. GemRB also scans bag
  stores using the bag's resref as the store name (`GSUtils.cpp:370–394`),
  which is deferred with the store model.
- BG2's `script.2da` declares seven IDS fields and five object filters
  (`GameScript.cpp:1687–1695`). `DecodeObject` reads IDS fields first
  (`ParseBCS.cpp:53–58`). In the demo, a simple `Player1` or `Myself`
  filter occupies field 7 in either a trigger or an action. In a two-filter
  chain field 7 is the subject and field 8 the outer filter. The sim keeps
  compact fields 0/1 for script-text and synthetic callers. The name field
  is independent of the numeric filters (`ParseBCS.cpp:72–80`). Named
  objects try a local actor first, then the local door or container
  (`Matching.cpp:151–160/280–295`). The sim uses a loaded-map actor scan in
  place of the global PC/NPC registry (`Matching.cpp:370–388`) and keeps
  case-insensitive names.

The demo census found 309 `PartyHasItem`, 198 `HasItem`, and 125 `Contains`
occurrences, all with named items and a zero flag mask. Of the `Contains`
calls, 91 use `Myself`. Container script scheduling remains deferred. Of
the `HasItem` calls, 34 use the unported `LastSeenBy(Myself)` selector
(OBJECT.ids 18). `PartyHasItemIdentified` has one user and calls the same
party scan with `IE_INV_ITEM_IDENTIFIED` (`Triggers.cpp:1232–1243`). Item
count triggers are also deferred. `NumItemsCore` counts actor or container
stacks and yields zero on a missing target (`GSUtils.cpp:2551–2569`), while
`NumItemsParty{,GT,LT}` sums the same living-party scan with bag lookups
enabled (`Triggers.cpp:890–927`). `Inventory::CountItems` sums charges
only for entries marked `IE_INV_ITEM_STACKED` (`Inventory.cpp:263–290`).

Tests in `script-inventory.test.js` cover a live transfer, required flags,
the dead-slot quirk, and the compiled DOOREXIT and AR1512 triggers against
demo resources. CRE item mounting is documented in [inventory.md](../items/item-icons-and-trade.md).

## 16. Compiled variable scopes

BCS records encode a scope and variable in one string such as
`ar0602newgame`, `globalchapter`, or `localspatrol`. GemRB splits an
implicit scope at character six and skips an optional colon
(`GSUtils.cpp:1753–1795/1803–1854`). GemRB also merges scoped parameters
when it compiles text (`GameScript.cpp:158/165/167`,
`ParseText.cpp:165/343`). The sim's DLG compiler emits the name and
scope separately. The action and trigger handlers resolve both forms to
the same case-insensitive address.

- `GLOBAL` belongs to the game. `LOCALS` belongs to the sender. For an
  area script, its locals are the map's variables. For the game script,
  its locals are the game globals.
- `MYAREA` belongs to the sender's current map. An explicit area scope
  resolves against loaded maps. The sim stores named area variables in
  the game under their map ID so they survive the browser's in-memory
  return trips.
- An unset variable in a valid scope reads as zero. `Global`,
  `GlobalLT`, and `GlobalGT` compare signed 32-bit values and fail for
  invalid scopes (`Triggers.cpp:672–710`). `SetGlobal` writes a 32-bit
  word and `IncrementGlobal` wraps at that width
  (`Actions.cpp:108–111/3428–3433`). Invalid writes are ignored.
- `SetGlobalTimer` and `RealSetGlobalTimer` store their deadline in
  the encoded scope. The timer readers compare unsigned values
  (`Actions.cpp:138–145/176–182`, `Triggers.cpp:779–839`).
  `GlobalTimerExact` permits zero equality in a valid scope
  (`Triggers.cpp:806–815`) and remains unbound in the sim.

The structural engine uses the game and scriptables' `ieVarsMap` stores.
Named scopes access only loaded maps via `FindMap` and indexed `GetMap`.
`KAPUTZ` uses its own store when enabled. With `NO_NEW_VARIABLES`, writes
update existing keys but leave missing keys absent. Variable names are
case-insensitive and limited to 32 bytes. The point helpers store x in
the low half and y in the high half of the unsigned word
(`GSUtils.cpp:1753–1860`, `Game.cpp:665–683`).
Variable map values are `ieDword`: assignment and increment wrap to 32 bits
(`ie_types.h:147–180`). Thus the GAM importer's missing `CHAPTER` value of
`-1` is `0xffffffff` and the first chapter increment wraps it to zero
(`GAMImporter.cpp:234–239`, `Game.cpp:1378–1388`).

`GlobalLTGlobal` and `GlobalGTGlobal` compare signed values in two packed
scopes. `Globals*` and `Locals*` compare unsigned values in a fixed scope.
`GlobalSetGlobal` copies the first variable into the second.
`IncrementGlobalOnce` sets the first variable to one and adds to the
second only when the first read yields zero
(`Triggers.cpp:713–777`, `Actions.cpp:3403–3407,3437–3447`).

`GlobalTimerStarted` tests existence using the literal name across the
current area, sender, enabled Kaputz store, globals and the named loaded
area. A stored zero counts as present. `ZERO_TIMER_IS_VALID` affects only
game-time expiry, while the real-time checks require a nonzero value.
`SetGlobalTimerOnce` writes when the current deadline reads zero.
`SetGlobalTimerRandom` uses the script's random value and an inclusive
interval, accepting either endpoint order. `Switch` stores the low byte
of its variable and returns false before trigger negation
(`GSUtils.cpp:1862–1888`, `Triggers.cpp:779–846,4881–4886`,
`Actions.cpp:138–182`).

The real-disc test loads AR0602, runs its authored `OnCreation` block
and checks `AR0602:NEWGAME` on tick one. A later pass sets
`AR0602:TAKEIMPORTITEMS` and `GLOBAL:CHAPTER`. This proves those quest
flag writes. GemRB stops at the first selected response unless it ends
with `Continue()` (`GameScript.cpp:1881–1926/2150–2171`). The opcode
body is empty (`Actions.cpp:1957–1959`). The sim treats it as response
flow control. It preserves the queue across continued blocks and slots
and tracks the running block per actor to avoid restarting it.
General immediate-action classification is still pending.

AR0601's Air Mephit (`MEPAIR01`) also exercises the corrected variable
law. Slot 4 checks `LOCALS:AIRMEPHITCOMBAT` before `ReallyForceSpell`
3943 and sets the local to one. That value allows the close-range
`ForceSpell` 3942 block. The real-disc combat test loads those spells
and their projectile definitions before advancing the synchronous
headless clock, then verifies the actor targets and damages the PC.

## 17. Encounter allegiance and targeting

- `Enemy()` on an actor removes its `State:Charmed` effects and sets
  base `IE_EA` to `EA_ENEMY` (`Actions.cpp:872–883`). The BG2 charm
  effect is opcode 5 (`FXOpcodes.cpp:720`). The sim writes the actor's
  existing allegiance field, read by `Allegiance()`, target selection,
  and the web action menu. The web PC starts at `EA_PC`, following the
  allegiance assignment in `JoinParty` (`Actions.cpp:3113`).
  `Ally()` shares the removal step and protects familiars
  (`Actions.cpp:885–894`). The latter action is pending.
- `NearestEnemyOf` and the ranked variants classify the subject and
  candidates by `IE_EA`. Values at or below `EA_GOODCUTOFF` (30)
  oppose those at or above `EA_EVILCUTOFF` (200). Neutral subjects
  have no enemies (`Objects.cpp:855–903`, `GSUtils.cpp:1920–1928`,
  `Matching.cpp:721–769`, `ie_stats.h:20–40`). The sim applies the
  same-area, living, visible and in-range checks, then ranks by pixel
  distance. Its LOS query uses the available pixel-ray map method.
  The direct port applies schedule and creature-protection exclusions as
  described in [Script object matching](object-selectors.md). The
  player uses the standard 28-foot visual range (`CREImporter.cpp:827`).

### Deactivation

`Deactivate()` hides a resolved actor. A missing target goes to GemRB's
ambient-animation fallback (`Actions.cpp:2790–2815`). The browser
implements actor hiding. Ambient, container and region variants remain
pending. AR0601 can deactivate Malaaq after the opening transfers him
from AR0602. An explicit AR0601 preview has no actor to hide.

## 18. Compiled action overrides and the opening cell

BCS action object slot zero belongs to the override recipient. Slots
one and two are the inner action's selectors
(`GameScript.cpp:2234–2264`, `Matching.cpp:338–346`). DLG text uses an
explicit `ownerOverride` field. Both paths now forward a copy to the
recipient, clear its override selector and release the sender.
Packed variable operands survive the copy.

- BG2's `HandleActionOverride` sets `ACF_OVERRIDE` and calls
  `ClearActions(1)` before adding the copy
  (`GameScript.cpp:2180–2203`). This preserves a running override
  and clears queued entries up to the first preserved override
  (`Scriptable.cpp:438–486`). A blocking override suppresses the
  recipient's own scripts while it is waiting at the front of the
  queue or running (`Scriptable.cpp:288–303`).
- In the demo, `INSTANT.ids` governs immediate execution when the
  recipient has an area and an empty action slot and queue
  (`GameScript.cpp:1790–1797`, `Scriptable.cpp:392–410`). It lists
  `Unlock` but leaves `OpenDoor` queued. The browser also loads
  `ACTSLEEP.ids` if present. Dead recipients refuse non-instant
  actions and sleepers refuse actions outside the sleep table
  (`GameScript.cpp:2209–2251`). The sim drops an ineligible match
  when its resolver has no alternative candidate.
- `Unlock` clears the selected door or container lock
  (`Actions.cpp:2369–2385`, `Container.cpp:83–90`). The sim skips
  the lock sound. Opening the door and changing its impeded
  cells remain the work of `OpenDoor`.

### Cutscene runner

`StartCutSceneMode` and `EndCutSceneMode` toggle the cutscene mode
(`Actions.cpp:840–848`). In BG2 it suppresses normal script evaluation
while previously queued actions still drain (`Scriptable.cpp:282–303`).
`StartCutScene` loads the named BCS and calls `EvaluateAllBlocks` with
`int0` (`Actions.cpp:851–855`). The BG2 zero branch skips conditions,
takes the first response from each block, and resolves the recipient
from object slot one of the response's first action. It executes the
response on that recipient and releases the current action afterward.
An unresolved recipient skips that block. Non-actor recipients wrap
the response with interrupt toggles. The nonzero branch evaluates
conditions and uses the ordinary response set
(`GameScript.cpp:1936–1991`).

The sim waits for the script loader on the source action. If the file
is absent or every runner is unresolved, it releases cutscene mode
so the browser remains interactive. Explicit browser area previews
skip cinematics since they start without the campaign roster. During a
scene the host keeps off-screen runners active while they have queued
actions and suppresses new gameplay orders (`GameControl.cpp:2695–2706`).
Starting a dialogue ends the mode (`GSUtils.cpp:1220`).

The demo starts at (3741, 2801) inside locked `Cell03`. AR0602 creates
CSJon and runs the original `NEWGAME.bcs`. Its first response has
Imoen approach Player1, unlock and open the cell through action
overrides, then start `IMOEN10`. The optional Player2–4 responses
skip their absent runners. The headless disc test checks the searchmap
door bits and walks into the corridor. The browser plays the original
scene, picks a real reply, closes the dialogue and orders the same walk.
[Campaign actor loading](../world/area-activation.md#persistent-npcs-at-campaign-boot)

`DestroySelf` marks an actor for removal and clears its collision stamp
(`Actions.cpp:1991–2001`, `Actor.cpp:5778–5792`). The area removes the
actor from its actor and party lists before the next script pass
(`Map.cpp:2447–2455/1773–1794`). This removes the opening's temporary
golem and CSJon. PST-specific cutscene cleanup and persistent-store
removal are outside this port. The opening runs with partial cinematic
presentation while camera cues, fades, VFX and sound actions are pending.

### Recruitment after the rescue

In the demo `IMOEN10`, the final transition from state 13 runs
`JoinParty()`. The original `PDIALOG.2DA` gives IMOEN the joined
dialogue `IMOENJ`. Choosing the first visible reply at each prompt
and accepting each continue follows states 0, 1, 2, 6, 9, 10, 18,
26, 14, 25, and 13. The first reply also runs
`EraseJournalEntry(465)`, which delegates to the existing journal
deletion law upstream (`GameScript.cpp:660`, `Actions.cpp:3866–3869`).
The action checks that its actor is in the current
area, sets `MC_BEENINPARTY` and `EA_PC`, and applies that dialogue
column before adding the actor to the party
(`Actions.cpp:3097–3139/3731–3739`). `Game::JoinParty` enables
exploration, emits the join trigger once, removes the actor from
the NPC store and appends the same instance to the party order
(`Game.cpp:433–474/491–505`). A normal scripted join leaves the
selection alone. The sim keeps the live actor in the area, restamps
its footprint as a PC, and stores the join trigger on the game sender
(`Scriptable.h:120`, `Triggers.cpp:3515–3518`). The campaign roster is
placement data, so it does not need a separate live NPC deletion.
The browser names the recruit in the Game Log. Kit refresh, portrait
replacement, quickslots, expansion dialogue and `JoinPartyOverride`
remain pending.

The active engine opening test now verifies recruitment explicitly after
pressing the final End button. The earlier check only verified that the dialog
closed and the PC could walk; the boot bridge's direct-close callback had
discarded the final transition, including `JoinParty()`. End and Continue now
both select `DialogOption`, following `GUIScripts/GUIWORLD.py:69–103`.
`PDIALOG.2DA` and the creature's joined/post-party dialogue variants are prepared
before actor import so the synchronous action can set `IMOENJ` and later load
it. Party roster diagnostics observe actual joins and departures once per
change and emit nothing during idle ticks.

## 19. The Take*/Give* family and the shared MoveItemCore (rounds 97–99, 1238)

- `MoveItemCore` (`GSUtils.h:86`, body `GSUtils.cpp:646–730`) is the
  shared primitive under the Take* actions and steal/store paths. Its
  canonical home is `packages/engine/src/core/GameScript/ActionLinks.js`
  `moveItemCore`; carried-bag extraction uses `GSUtils.js`
  `getItemContainer`/`storeGetItemCore`. The **first** scriptable is the
  inventory drained, the second the one filled. `MIC` is the return enum
  (`Invalid −2 / Full −1 / NoItem 0 / GotItem 1`, `GSUtils.h:55–60`).
  Source and target must be `ST_ACTOR` or `ST_CONTAINER`; anything else
  returns `Invalid` (`:648–679`). `setflag` is ORed into the moved entry's
  flags (`:695`). Direct removal follows `Inventory::RemoveItem`'s resref
  overload (`Inventory.cpp:557–584`): reverse slot walk from the top,
  `flags ≠ 0` entries are skipped on an **exact** flag match against
  `flags ^ IE_INV_ITEM_UNDROPPABLE` (BG2 `NoDropCanMove = 0`,
  `bg2/gemrb.ini:135`, so `UNDROPPABLE` items are refused even with no
  `flags` argument), empty resref matches any item, and a `count` under
  a `STACKED` entry splits it (`:530–553`: source thins, the returned
  copy carries `count`).
- Two upstream quirks remain law: when the destination is **not**
  actor-or-container the item is already removed and destroyed, yet the
  function returns `GotItem` — "actually it was lost, not gained"
  (`:699–703`); and `MIC::Full` is reachable when `AddSlotItem` fails,
  dropping the item at the target's feet and playing the party
  `InventoryFull` feedback (`:705–724`).
- On a direct-inventory miss, `GetItemContainer` (`GSUtils.cpp:411–433`)
  scans inventory slots backward for a `SLOT_BAG` item, frees each item
  cache probe, and opens the store named by the bag's resref.
  `StoreGetItemCore` (`:234–261`) copies the stock entry, applies the
  requested stack count, decrements or removes finite stock, and persists
  the changed store. Only this fallback normalizes `count ≤ 0` to `1`
  (`GSUtils.cpp:654–660`). A missing game-data service or exhausted bag
  lookup returns `NoItem`; the port adds contextual warnings for those
  otherwise-silent failures (rule 12).
- `ResolveItemName` reads the item in the requested slot and checks
  whether its ITM exists. `UseItem` separately borrows the item for
  visibility and ability target checks and releases it on refusal or
  before the range and aura checks. `UseItemPoint` uses slot resolution
  and the distance lookup (`GSUtils.cpp:195–203`,
  `Actions.cpp:6867–6916,6952–6965`).
- `GetItemDistance` (`GSUtils.cpp:2050–2067`) releases its `GetItem`
  cache reference before either return path. Unsigned distances above
  `0xff000000` normalize to `0x7fffffff`; ordinary distances use
  `Feet2Pixels`. `CreateItemCore` (`:1485–1509`) casts all three explicit
  charge parameters and expiry to `ieWord` (unsigned 16-bit); `a = -1`
  still selects the item's default charges.
- The `InParty`-border messages fire **once per move**: `LostItem` when
  the source was a party member and no party member gained, `GotItem`
  when a party member gained and the source was not one
  (`:685–690`/`:726–729`). Both are `DisplayMsgCentered(…, DS_CONSOLE |
DS_NONAME)` under the `HasFeedback(FT_ANY)` gate
  (`DisplayMessage.cpp:391–400`) — ported through `displayStringCore`
  with `world.thieving.strings` as the HC→strref resolver; the demo has
  no `STRINGS.2DA`, so raw HC ordinals (`strrefs.h:42/43` — `GotItem`
  20, `LostItem` 21) pass through.
- `TakePartyGold` (demo ACTION.ids 117, `Actions.cpp:2908–2922`)
  clamps `gold = min(PartyGold, int0)` under an **unsigned** compare —
  `int0 = -1` wraps above any gold and takes everything — then calls
  `Game::AddGold(−gold)` (`Game.cpp:1414–1426`: `if (!add) return` is
  silent, gold clamps ≥ 0, and the delta is announced through
  `DisplayConstantStringValue(HC.LostGold/GotGold, GOLD, ±delta)`).
  `DisplayConstantStringValue` is just the `DisplayFormatValue` join
  `"[p][color=…]{}: {}[/color][/p]"` (`DisplayMessage.cpp:274–280`,
  `:26`): the port puts the raw number on the `onDisplayString` payload
  as `param` and the host renders `"text: param"` (rule 5 — the sim
  never formats). A **non-party** `ST_ACTOR` Sender receives the gold
  into its own inventory gold ("fixes PST limlim shop", `:2918–2921`);
  party senders are already the pool. The pool itself is the
  `Game::GoldTotal` analogue — the first party member's `inv.gold` —
  not a separate global (deviation).
- `TakeItemListPartyNum` (demo 226, `Actions.cpp:4826–4854`, a gemrb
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
  - `TakeItemList` (`Actions.cpp:4792–4806`, `O:Target/S:ResRef`): resolve
    the operand and bail on null or `Type != ST_ACTOR` (`:4795–4797`)
    **before** loading the table; then per row
    `MoveItemCore(tar, Sender, row0, 0, IE_INV_ITEM_UNSTEALABLE)` with the
    resolved **actor as the source** — one named victim loses every listed
    resref to the Sender. No count, no default grant, return values ignored.
    The chitin `ACTION.ids` carries **no TakeItemList row** (219 is
    `ChangeAnimationNoEffect`, 278 `TakeItemReplace`; the 277/278 opcodes in
    earlier notes do not exist), so only text scripts/hosts can reach the
    name — the port registers it with a synthetic test binding id.
  - `TakeItemListParty` (`Actions.cpp:4808–4824`, `S:ResRef`, demo 220):
    per row `int j = GetPartySize(false); while (j--)` exactly one
    `MoveItemCore(GetPC(j,false), Sender, row0, 0, UNSTEALABLE)` — **no
    `j++` re-consult, no count**: each member is consulted once per row, so
    two separate stacks of one resref on one member lose only the
    reverse-scan first hit (STACKED entries go whole). No default grant.
  - Both share the PartyNum loader seam: uncached table → hold one tick,
    cached miss or a world without a peek/load loader → bail `"done"`.
- Round 99 ports the **give/destroy side of the same gold plumbing** on a
  shared `addGold(world, add)` funnel mirroring `Game::AddGold`
  (`Game.cpp:1414–1426`) verbatim: `if (!add) return` (silent zero);
  `pool = max(0, signed(pool) + add)`; and the announcement branches on the
  **post-clamp** comparison `old < PartyGold`, so a negative add on an
  already-empty pool still prints `LostGold` with `param = 0` — the
  else-branch fires on zero delta, not only on a loss (quirk kept;
  `DisplayConstantStringValue(HC.GotGold 16 / LostGold 17, GOLD, delta)`).
  - `GivePartyGold` (demo 118, `Actions.cpp:2884–2897`) is TakePartyGold's
    mirror: `gold = (ieDword)int0` (**unsigned** — `int0 = -1` clamps to the
    sender's whole purse), then **when the Sender is an Actor** — no InParty
    gate at all, unlike Take — clamp `gold` to the sender's own gold
    (`GetStat(IE_GOLD)`, Modified≡Base in our single-slot model, deviation
    noted in code) and subtract it from their own gold ("will get saved, not
    adjusted" — a Base write, `:2889–2895`), then `AddGold(gold)`. A
    party[0] sender pays from the pool and immediately refills it — a
    self-transfer that nets zero, matching upstream where the first member
    _is_ the PartyGold store; a non-party party member pays from their own
    purse and the pool grows.
  - `GivePartyGoldGlobal` (demo 141, `Actions.cpp:2864–2877`) is the same
    body with `gold = CheckVariable(Sender, str0, str1)` — our
    `readScriptVariable` twin (unset key or invalid scope ≡ 0 → the silent
    `AddGold` limb).
  - `GiveGoldForce` (demo 171) dispatches to `CreatePartyGold`
    (`Actions.cpp:2879–2882`, "this is the same" — `GameScript.cpp:596/720`):
    `AddGold(int0)` **raw and signed**, no sender, no clamp, so a negative
    "give" drains the pool with a clamped `LostGold` delta; both names share
    one handler and `CreatePartyGold` itself has no chitin row (census).
  - `DestroyGold` (demo 260) is `DestroyPartyGold` (`Actions.cpp:2899–2906`):
    `int gold = PartyGold; if (gold > int0) gold = int0; AddGold(−gold);` —
    the compare is against the **signed** int0 (the asymmetry against
    TakePartyGold's unsigned cast is the point), so `DestroyGold(-1)` sets
    `gold = −1` and `AddGold(+1)` **mints one gold**, even from an empty
    pool (`0 > −1`). Quirk kept verbatim.

Tests in `script-actions-take.test.js` pin the clamp, the silent
`AddGold(0)`, the unsigned take-all, the limlim credit, the reverse
scan's last-match rule, the STACKED split, `setflag`, every `MIC`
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
(`Actions.cpp:4151–4160`). It uses the shared `MoveItemCore` path.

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
(`Actions.cpp:6705–6716`, `ie_stats.h:198`). The flag mutes the
target's greeting before a new conversation (`GSUtils.cpp:1318–1340`,
`Actor.cpp:4093–4113`). The greeting uses the hostile, repeat, or first
meeting CRE strref (`Actor.h:383/419–420`, `CREImporter.cpp:1338–1340`).
Audio follows the TLK sound reference through the host.

`AddExperienceParty(3000)` divides signed XP among living party members,
truncates each share, and emits one feedback event for the pool
(`Actions.cpp:2988–2992`, `Game.cpp:1228–1270`). The XP cue uses row 31
of `DEFSOUND` (`defsounds.h:43`, `Playback.cpp:124–144`). The demo
resolves that row to `*`. Each actor's share uses `WISXPBON` and the
active class's positive `XPCAP` (`Actor.cpp:1973–2004/8172–8207`,
`Interface.cpp:132–164/4032–4039`). The demo supplies `XPCAP` and
`CLASS.IDS`. With `CLASTEXT` absent, the cap is found by class symbol.
`WISXPBON` is absent and the bonus is zero. The sim uses the actor's
current CRE class until inactive dual classes are modeled. The route
test verifies 1,500 XP per party member and retention in a GAM/SAV
round trip.

## 21. The web Game Log warning census (round 102, landed)

A browser session (AR0602 new game + early combat) logged ten
`[GameScript] no handler for action` WARNINGs; the disc-boot test then
exposed three more the browser cutscene had not reached (`MultiPlayerSync`
183, `ForceSpellPoint` 114, `ScreenShake` 254 — all fired by the CSJON#1096
opening cutscene). All 26 ids are now registered in `script-actions.js`;
the AR0602 boot test (`script-actions-census.test.js`) asserts **zero**
`no handler` lines through `IMOEN10`. The laws, in citation order:

- **Operand slot law (EE compiled layout, `ParseBCS.cpp:241`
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
  `bindActionIds` is last-row-wins (it reproduces `GameScript::Init`
  loading the ids table straight), and both names of every pair register
  the same handler.
- **PlayDead (`Actions.cpp:3721–3752`)**: int0 is a **raw tick** duration
  (`SetWait(int0)`, not seconds — no ×tps), stance flips `ANI.DIE(5)` →
  `ANI.GET_UP(17)` → `ANI.READY(7)`; the "interruptible" twin is the same
  body (upstream ignores the difference). GemRB additionally refuses while
  `GetStance()==ANI.DIE`; our stance field mirrors it, deviation: the
  GET_UP window is the action itself, so a re-entrant call just restarts
  the countdown.
- **Escape family (`Actions.cpp:6214–6357` and `GSUtils.cpp:1002–1042`)**:
  `FindEscapePosition` fails if the actor has no map. Otherwise it snaps to
  the nearest travel region's `InfoPoint.Pos` (`TileMap.cpp:337–354`). Without
  a travel region, an actor inside the viewport aims for its edge using
  `Region::Intercept` (`Region.cpp:179–212`). An offscreen actor keeps its
  position. The intercept uses float32 arithmetic before truncating to
  integer pixels. The same calculation places offscreen HUD arrows
  (`GameControl.cpp:302–316`).
  Within the first 100 action ticks, a valid point past the operating
  distance triggers `MoveNearerTo`. When it reports ongoing movement and the
  actor's searchmap tile lacks TRAVEL, the escape remains non-interruptible.
  The branch also warns if the actor reports it is no longer in motion.
  Otherwise the core logs the follow-up action, applies any wait, releases
  the current action and queues `DestroySelf()` or
  `MoveBetweenAreas("ARxxxx",[x.y],0)` at the front. `EscapeArea` uses int2
  for the wait when a destination area is supplied and int0 otherwise
  (`Actions.cpp:6249–6254`).
- **Scripted approach (`GSUtils.cpp:1650–1682`)**: if the actor cannot move
  after `WalkTo`, `MNT.NoRelease` returns the flags to the caller. Otherwise
  the engine releases the action, with an ACTION ABANDON trace when the
  PATHFINDER channel is active. The trace reads the current action ID
  before release.
- **RandomWalk (`Movable.cpp:855–935`)**: one random point inside
  `int0` (radius, no radius ⇒ a `MAX_OPERATING_DISTANCE` circle),
  `walkTo`, release — GemRB's version also consults the viewport for its
  "run away from the camera" bias and the searchmap for validity; we roll
  a plain disc (viewport-free deviation), and `RandomWalkContinuous`
  re-arms by returning `undefined` (hold) instead of re-adding the action.
- **Presentation no-ops (all WARNING-free)**: `HideGUI`/`UnhideGUI` set
  `game.controlStatus` `CS_HIDEGUI 0x10` (`Game.h:73`; the web host is the
  consumer — rule 5), `FadeToColor`/`FadeFromColor`/`FadeToAndFromColor`
  and `MoveViewPoint`/`ScreenShake` are dbg-logged no-ops (upstream calls
  `Screen->`/the viewport; no sim state), `PlaySound` rides the
  `world.onPlaySound` seam (`Actions.cpp:5087–5093`, resref + type),
  `CreateVisualEffectObject`/`CreateVisualEffect` resolve the target
  (silent miss on failure, `Actions.cpp:1970` — GemRB's `AddSpriteEffect`
  would log nothing either) and drop the sprite (no visual layer).
  `MultiPlayerSync` is `SetWait(2)` (`Actions.cpp:5203–5207` — the
  multiplayer sync stub, two ticks on disk singleplayer).
- **TriggerActivation (`Actions.cpp:535–559`)**: state 0 sets
  `TRIGGER_DISABLED`, state 1 clears it (both under the area's
  trigger-name map). The script lookup drops whitespace from the raw
  ARE name (`TileMap.cpp:245/307–315`, `Scriptable.cpp:83–87`), so
  `Rielevdeadtrigger` resolves `Rielev dead trigger`. A missing name gets
  the verbatim
  `Script error: No Trigger Named "{}"` WARNING (`:547`). The Reset
  trigger gate (`Triggers.cpp:2924`) reads `TRIGGER_RESET 0x2` — seeded by
  the `Reset` action when it lands.
- **DestroyAllEquipment (`Actions.cpp:2280–2292`)**: walks the equipped
  band, destroys each item (the `Map::update` destroys pass drains
  `owner.pendingDestroy`), then `HC.LostItem(21)` to the console via the
  `onDisplayString` seam with `DS_CONSOLE|DS_NONAME`.
- **MoveBetweenAreas (`GSUtils.cpp:689–730`)**: loaded destination map →
  full transfer; unloaded → retarget `areaName` + RemoveActor limb. The
  Effect twin passes face −1 (no face change, `:706`).
  `MoveGlobalsTo` (`Actions.cpp:4302–4330`) walks **all actors with global
  IDs**, retargets those already in the destination area to its scriptable
  (`:4321`), and destroys nothing.
- **ForceSpellPoint(Range) (`Actions.cpp:2731–2739` →
  `SpellPointCore` `GSUtils.cpp:2407–2520`)**: SC flags =
  NOINTERRUPT|SETLEVEL and NOINTERRUPT|RANGE_CHECK. The SETLEVEL limb
  reads the level operands **inverted** against `SpellCore`
  (`:2429–2435` vs `:2271–2275`): the number form takes the caster level
  from **int0 — the spell number itself**, the resref form from int1. Kept
  verbatim. Point casts run the payload chain off `LastTargetPos`
  (`Scriptable.cpp:1284`) so `SpellCastOnMe` never fires; projectiles
  deliver to the **caster** (`Projectile.cpp:411–441`), and the point path
  skips `CanCast`/`AuraCooldown` under NOINTERRUPT. Deviations: no AoE
  spread around the point (single impact), no LOS check.

**ActionOverride law (`GameScript.cpp:2243–2272`)** — Resolve the
recipient and release the sender's action before dispatch. Missing named
targets log an error. The Player1–6 filters fail silently when their slots
are empty. AR0602's `Malaaq` and `DuegarClanChief` are the script names
stored in `IDJINNI.CRE` and `DUECLA01.CRE`. The ARE labels replace those
names only with `AF_NAME_OVERRIDE` (`AREImporter.cpp:1130–1136`).
`Shelf1` resolves to the container displayed as Shelf 1. The real-disc
test confirms all these overrides resolve. `MoveBetweenAreas` preserves
Malaaq and mounts him when AR0601 opens, including when its load follows
a save (`GSUtils.cpp:1382–1418`).

**RNDMAG03** — `SKELDED.CRE` in AR0602 points to the third random-magic row
from a valid inventory record. Both the demo and the tested BG2:EE install
ship two RNDMAGIC rows and lack the matching ITM. The engine leaves the slot
empty and reports `RNDMAG03` from the resolver (`Interface.cpp:3423–3428`).
The archived sim substituted `RNDMAG02` for this placement. The live port
follows the original loot resolution, with one logging change. It reserves
the CRE index error for an out-of-range record, since `ReadItem` also returns
null for authored `no_drop` rolls (`CREImporter.cpp:1119–1134`,
`Interface.cpp:3464–3474`).

The remaining session
line, `[EffectQueue] opcode 215 unported`, is op 215 `PlayVisualEffect` —
upstream _has_ a handler (`FXOpcodes.cpp:6123–6200`), but it paints a
VEF/VVC cell: pure presentation with no model state (rule 5), so the skip
is routine and the sim logs it at **DEBUG** (`spells.js`,
`"opcode 215 PlayVisualEffect skipped (presentation-only)"`), while every
other unported opcode keeps its WARNING-once.

**SaveGame** (BG2 opcode 190) releases immediately after dispatching the
numbered request from `int0` (`Actions.cpp:6194–6212`,
`GameScript.cpp:929`). The opening reaches slot 0 after Imoen joins.
The browser captures the live campaign and stores slot 0 for resume.
See [scripted BG2 autosave](../persistence/save-files.md#8-scripted-bg2-autosave).

## 22. Saved facing, class, party and game-state triggers

- `IsFacingSavedRotation` resolves an actor and compares its current
  orientation to the modified `IE_SAVEDFACE` stat. A missing or non-actor
  operand fails (Triggers.cpp:3362–3375).
- `OriginalClass` resolves an actor and uses `WasClass`. The operand is an
  unsigned index into the 23-entry BG class-slot table. The class's former-class
  flag must equal the base `IE_MC_FLAGS & MC_WAS_ANY` value. Zero flags and
  indices outside the table fail. An inactive dual class still counts. The
  final class-slot entry is implicitly zero (fighter)
  (Triggers.cpp:4585–4595, Actor.cpp:127–144/11638–11652, Actor.h:181–193).
- `IsInGuardianMantle` resolves an actor and tests the high bit of modified
  `IE_IMMUNITY` (`IMM_GUARDIAN = 0x80000000`). Other immunity bits do not
  satisfy the predicate (Triggers.cpp:4143–4154, EffectQueue.h:77).
- `StoryModeOn` reads `Story Mode` from the engine dictionary with default zero
  and succeeds for any nonzero value. `HasDLC` always succeeds
  (Triggers.cpp:3562–3570/4317–4322).
- `AreaRestDisabled` succeeds with no current map or when `AreaFlags & 2`
  is nonzero. Bit 2 is `AF_TUTORIAL`, which has the PST rest restriction
  meaning (Triggers.cpp:2965–2975, Map.h:55–63).
- `FallenPaladin` and `FallenRanger` test their respective bits in the sender
  actor's modified `IE_MC_FLAGS`. Other sender types fail
  (Triggers.cpp:3525–3543).
- `IsPlayerNumber` resolves an actor and retrieves the PC at the provided
  one-based roster index, including dead PCs. It succeeds when both exist
  and have the same `InParty` value (Triggers.cpp:3726–3740).

## 23. Spell, trap and interaction events

- `TargetUnreachable` matches any event of its type in the sender's queue
  (Triggers.cpp:2977–2980). `TrapTriggered` and `TurnedBy` match an event
  and its actor operand (Triggers.cpp:3307–3310/4267–4270).
  Trap activation records the triggering actor (Highlightable.cpp:76–77).
  Turning records the cleric on an undead target or on a paladin subject
  to evil turning, before the roll thresholds for the resulting effects
  (Actor.cpp:5412–5431).
- `TriggerClick` uses `Clicked` and `FailedToOpen` uses `OpenFailed`.
  Each alias reads the same queued event and actor as its canonical handler
  (GameScript.cpp:147/464, Triggers.cpp:1704–1707/1730–1733).
- `SpellCast`, `SpellCastPriest`, `SpellCastInnate` and `SpellCastOnMe`
  each match their own event type, the caster object, and the spell number
  in `param2`. The script integer is compared as an unsigned dword,
  with zero as a wildcard (Triggers.cpp:4216–4234, Scriptable.cpp:672–682).
- `SecretDoorDetected` resolves a door, checks that the sender's event
  contains that door's global ID, and compares the door's current open
  state to the script integer (Triggers.cpp:4840–4850). EE discovery queues
  the door ID with `trigger_secreddoordetected` on the door. Classic
  discovery queues the discoverer's actor ID with `trigger_detected`
  (Door.cpp:283–295).

## 24. Area, actor, and movement predicates

- `AreaCheck` and its PST alias `CreatureInArea` compare the sender's
  current area ref to the first string's eight-character ResRef view.
  `AreaCheckObject` instead resolves the target and compares its map ref to
  the full first string. `CurrentAreaIs` also resolves the target and formats
  the integer as `AR{:04d}` in a ResRef, including the sign in the width.
  Detached targets fail in the headless port (Triggers.cpp:2816–2858,
  GameScript.cpp:122, Map.h:434, CString.h:158–167).
- `InWatchersKeep` and
  `AmIInWatchersKeepPleaseIgnoreTheLackOfApostophe` both use `AreaStartsWith`.
  It compares the target's full area ref to the supplied ResRef or to
  `ar30` when the operand is empty. The underlying equality requires the
  lengths to match. An area named `ar3001` only satisfies the check when
  supplied as the explicit operand (Triggers.cpp:2862–2879,
  GameScript.cpp:62/241, CString.h:184–190).
- `AreaCheckAllegiance` scans the sender's entire area roster, comparing
  modified `IE_EA` to the exact integer, including when the integer names
  an EA cutoff. `PCCanSeePoint` samples visibility for the supplied point in
  the game's current area (Triggers.cpp:4868–4879/3742–3749, Map.h:446).
- `CalledByName`, `IsScriptName`, and `Name` resolve an actor and compare
  its scripting name to the first string's 32-character variable view.
  ResRef and variable comparisons fold case
  (Triggers.cpp:3210–3222, GameScript.cpp:90/261/299, ie_types.h:103–104).
- `IsCreatureAreaFlag` tests whether any requested bit is set in the
  resolved actor's modified `IE_MC_FLAGS`. `CheckDoorFlags` applies the
  same mask test to the resolved door's `Flags`
  (Triggers.cpp:3766–3778/3875–3887).
- `ModalState` and `ModalStateObject` share a handler. Without an object
  operand it reads the sender. With an operand it reads the resolved actor.
  It compares the modal state to the integer cast to the 16-bit modal enum
  (Triggers.cpp:3910–3928, Actor.h:50, GameScript.cpp:292).
- `MovementRate`, `MovementRateGT`, and `MovementRateLT` compare the
  resolved actor's signed base `IE_MOVEMENTRATE`, substituting zero if
  the actor is immobile (Triggers.cpp:4339–4384).

## 25. Inventory aliases and actor state predicates

- `HasItemType` aliases `HasItem`. With an empty first ResRef the
  handler requires an actor, takes ITM flags from `int0`, and passes
  negate bit 1 for the CRE flag test. A nonzero `int1` selects
  `IE_INV_ITEM_DESTRUCTIBLE` for that inverted test
  (GameScript.cpp:196, Triggers.cpp:1045–1082).
- `CheckItemSlot` and `HasItemInSlot` both call `HasItemSlot`. An
  empty ResRef checks for any occupied item in the slot. A nonempty one
  compares the ResRef case-insensitively. The single-p BG2 spellings
  `HasItemEquiped` and `HasItemEquipedReal` use their respective
  canonical equipment checks. The real variant requires the equipped
  bit in the four weapon slots. Outside them the backpack and magic
  slot exclusions apply (GameScript.cpp:97/190–194,
  Triggers.cpp:1104–1119/1151–1215, Inventory.cpp:233–246/768–792).
- `HasItemCategory` first tests the equipped item-type bitset. It then
  scans backward through the inventory and compares the raw masked
  `IE_INV_ITEM_EQUIPPED` value against `int1` before loading the ITM
  and checking `ItemType` (Triggers.cpp:4699–4727,
  Inventory.cpp:173–200/253–261).
- `CanEquipRanged` calls the sender actor's inventory search with an
  initial damage of -1. The inventory checks both configured ranged
  and melee weapon ranges, rejects cursed entries, and uses the ranged
  header's damage potential (Triggers.cpp:4819–4829,
  Inventory.cpp:1754–1782). `CurrentAmmo` additionally needs the
  Interface slot table. Its body tests the equipped slot's exact missile
  effect, reverse-maps the slot with `FindSlot`, then tests the ResRef
  at the returned index. `FindSlot` returns zero when no row matches
  (Triggers.cpp:4676–4696, Interface.cpp:2803–2811/2845–2851).
- `Internal`, `InternalGT`, and `InternalLT` compare signed modified
  stats `IE_INTERNAL_0 + index`; the unsigned index is bounded at 15.
  `IsAnimationID` compares the low words of the modified animation
  stat and the provided integer (Triggers.cpp:3145–3188/3236–3248).
- `ButtonDisabled` returns the selected bit mask. Button 10 maps to
  bard song and button 14 always returns zero. The JS handler returns
  zero for indices outside the bit width, keeping JS shift wrapping
  out of the result (Triggers.cpp:4855–4866, PCStatStruct.h:50).
- `OwnsFloaterMessage` reads the resolved scriptable's overhead display
  flag and accepts non-actors (Triggers.cpp:3057–3064).

## 26. Class levels, timers, and enemy predicates

- `ClassLevel/GT/LT` read class from `int0` and level from `int1`.
  `LevelInClass/GT/LT` reverse those operands. Both resolve an actor,
  query `GetLevelInClass`, and compare unsigned levels. BG class IDs
  outside the slot table use entry 0 (fighter). IWD2 searches its
  class-ID map and returns zero for an unknown ID. The engine port
  supplies the static BG slot and IWD2 level-stat tables. It uses the
  existing actor services for the per-game BG `levelStats` and IWD2
  class-ID map (Triggers.cpp:2698–2787, Actor.cpp:127–146/10723–10780).
- `UnselectableVariable/GT/LT` resolve any scriptable and compare its
  unsigned `UnselectableTimer` against unsigned `int0`. Missing targets
  fail. `CombatCounter/GT/LT` compare the unsigned game combat counter
  to the same unsigned operand (Triggers.cpp:2789–2814/3292–3305,
  Scriptable.h:294).
- `AnyPCSeesEnemy` scans all loaded maps backwards and calls the map's
  visibility predicate. The map requires hostile EA, a visible position,
  and an active schedule at the game's current time
  (Triggers.cpp:4107–4118, Map.cpp:404–415).
- `CanTurn` requires an actor sender and an actor target. Eligible
  targets are undead, or paladins when the sender matches evil alignment.
  The signed difference between the sender's turn-undead level and the
  target's modified XP level must reach the script threshold
  (Triggers.cpp:4805–4817, Actor.h:1018).
- For the later ARE importer slice, `CheckAreaDiffLevel` compares the
  game's current `AreaDifficulty` by equality with the bit at
  `int0 - 1` and fails if there is no current map (Triggers.cpp:3572–3577).

The slot table needed by `CurrentAmmo` keeps both indices. Each valid
`slottype.2da` row stores its parsed slot number at the file-row index
for `FindSlot`. The first definition writes effects at the parsed slot
index. Repeated slot numbers write the other metadata at the file-row
index and leave the effects entry intact (Interface.cpp:2737–2760).

## 27. Creature counts, spellbook queries and help events

- The singular `NumCreature/GT/LT` names dispatch the plural
  handlers and compare the number of matching objects. The
  `NumCreaturesAt/GT/LTMyLevel` family compares against the sender
  actor's modified XP level. A zero mode counts matches. Any
  nonzero mode sums the modified XP levels of matched actors
  (GameScript.cpp:314–319, Triggers.cpp:2406–2479,
  Matching.cpp:494–516).
- `NumCreatureVsParty/GT/LT` subtract the living party size from the
  object count, then compare the signed difference to the script
  integer. The `PartyLevelVs/GT/LT` names share those handlers
  (GameScript.cpp:320–322/384–386, Triggers.cpp:2481–2500).
- `HaveKnownSpell` and `HaveKnownSpellRES` dispatch `KnowSpell` and
  inspect known spells. `HaveSpellRES` dispatches `HaveSpell` and
  checks usable memorization. The `int0 == 0 && LastMarkedSpell == 0`
  guard runs before the ResRef branch. Numeric spells go through the
  spellbook's ID overload, which selects the book type and compares
  the numeric suffix. ResRef operands compare case-insensitively.
  `HaveAnySpells` calls the empty ResRef overload, whose body still
  requires an exact ResRef match (GameScript.cpp:201–205,
  Triggers.cpp:1260–1340, Spellbook.cpp:144–185/217–301).
- `AssaltedBy` is the PST name for `AttackedBy` and shares its queued
  event filter and last-marked update. `Help` matches a queued help
  event and marks the resolved requester when the sender is an actor.
  `HelpEX` resolves an actor, reads its stored `LastHelp` ID in the
  sender's current area, and compares the stat selected by
  `helptype.ids`. Class uses effective class. A match marks the
  resolved actor. The help-shout producer sets both the event and
  the stored ID (GameScript.cpp:72/209–210,
  Triggers.cpp:3395–3403/3440–3507, Map.cpp:1623–1645).
- For the encounter slice, `IsForcedRandomEncounterActive` tests
  existence of the supplied area in the world map
  (Triggers.cpp:4831–4838).

## 28. Dialog participation, eligibility, and display names

- `NearbyDialog` and `NearbyDialogue` look up the first scriptable
  with the supplied dialog ResRef in the sender's area. The map
  checks actors in roster order with `GD_NORMAL`, and then
  infopoints and doors if the feature is enabled. The predicate
  applies range and LOS with dead, hidden, and unscheduled actor
  filters (Triggers.cpp:259–266, Map.cpp:2098–2126).
- The four `IsValidForPartyDialog` spellings fall back to the
  sender on a failed object lookup. The result requires a party
  actor, no active dialog participation, a nonempty `GD_CHECK`
  dialog, and LOS with the dead and unscheduled filters. The
  `GD_CHECK` call clears the dialog for hostiles or a protected
  actor with a current action. This sight check has no range
  limit (Triggers.cpp:269–298, Actor.cpp:6487–6504,
  GameScript.cpp:222–223/265–266).
- `NullDialog` and `NullDialogue` are true for a resolved actor
  outside the active dialog. `InteractingWith` requires an actor
  sender and both entities in that dialog. A headless runtime
  without a dialog handler has no active participants.
  `LastPersonTalkedTo` requires two actors and matches the sender's
  stored `LastTalker` against the original object selector
  (Triggers.cpp:3191–3205/3312–3346, GameScript.cpp:308–309).
- `NumberOfTimesTalkedTo` aliases the exact-count check, including
  the fallback to the sender and unsigned comparison
  (GameScript.cpp:310, Triggers.cpp:1347–1361).
- `CharName` compares the short display name exactly after
  converting the operand from TLK encoding. The engine decodes
  compiled BCS and DLG text operands from bytes with the runtime's
  encoding (Windows-1252 by default). The parsers retain their existing
  operand case folding. `InView` aliases `LOS`, which first
  checks perception and then calls `Range`
  (Triggers.cpp:3225–3234/2393–2404, StringConversion.cpp:70–80,
  ParseText.cpp:464–466, ParseBCS.cpp:125–126, GameScript.cpp:240).

## 29. BitOp and the global bit-ops family (round 1218, landed)

`BitOp` (globals.h:219–225) is `SET=0, AND=1, OR=2, XOR=3, NAND=4` (SET and
NAND are GemRB extensions; the enum is kept synchronized with GUIDefines.py).
`SetBits(flag, value, mode)` (globals.h:227–249) mutates `flag` and returns
false on an unknown mode — **the flag stays unchanged**; `HandleBitMod`
(GSUtils.cpp:139–142) is a void wrapper that ignores that result.

Action side (registered in GameScript.cpp's ActionLinks array):

- `globalband` → GlobalBAnd (Actions.cpp:3511–3517): `SetVariable(str0,
CheckVariable(str0) & int0)`.
- `bitglobal` → BitGlobal (Actions.cpp:3765–3770): local `value =
CheckVariable(str0)`, `HandleBitMod(value, int0, BitOp(int1))`, then
  `SetVariable(str0, value)` **unconditionally** — even an unknown BitOp
  rewrites the variable with its unchanged value.
- `globalbitglobal` → GlobalBitGlobal (Actions.cpp:3772–3778): same shape with
  str1's value as the operand and int1 as the BitOp.
- `forcemarkedspell` → ForceMarkedSpell (Actions.cpp:5678–5685): actor-only,
  unconditional `objects.LastMarkedSpell = int0` stamp — unlike SetMarkedSpell
  (:5687–5703) it has no HaveSpell or already-set guard; `int0=0` clears.

Trigger side (Triggers array, GameScript.cpp:80/151/161/162/163/256/424) is a
different law: it **never SetVariable-writes**; it bit-mods a local copy and
tests the result against zero:

- `bitglobal` trigger (Triggers.cpp:530–540): `HandleBitMod(value, int0,
BitOp(int1))` on the local value, true iff `value != 0`; an invalid scope
  (`CheckVariable` failure flag) returns false.
- `globalbandglobal` trigger (Triggers.cpp:567–577): true iff `(v1 & v2) != 0`.
- `globalbandglobalexact` (Triggers.cpp:579–589): true iff `(v1 & v2) == v2` —
  v2's bits are a subset of v1's (v2=0 matches trivially).
- `globalbitglobal` trigger (Triggers.cpp:591–604): true iff
  `BitOp(v1, v2)` result is nonzero; unknown op tests the original v1.
- `setmarkedspell` trigger (Triggers.cpp:2343–2349): delegates to the action's
  SetMarkedSpell and **always returns true** (the upstream comment: "This
  trigger seems to always return true for actors…").
- `forcemarkedspell` trigger (Triggers.cpp:2351–2360): the unconditional stamp,
  true for actors, false otherwise.
- `ismarkedspell` (Triggers.cpp:2362–2370): `LastMarkedSpell == int0`, actor-only.

JS homes: actions in `ActionLinks.js`, triggers in `ScriptLinks.js`'s
`triggerLinks`; `setBits`/`BitOp` in `core/globals.js`; `setMarkedSpell` in
`GSUtils.js`. Pinned by `packages/engine/test/action-links-bit-verify.test.js`.

## 24. The IDS symbol-table laws (round 1507, landed)

Every `*.ids` file the engine reads — `ACTION`, `TRIGGER`, `OBJECT`, `SPELL`,
`PROJECTL`, `SVtriobj`, `DLGINST`, the `gem*` overrides — is parsed by one
importer (`IDSImporter.cpp`), and its storage rules decide how the rest of the
engine may compare symbols. Five laws, all read off the importer:

1. **Symbols are stored lower-case.** `IDSImporter::Open` splits each line on
   the first space and calls `StringToLower(parts[1])` (`IDSImporter.cpp:32`)
   before `pairs.emplace_back`. A `GetValue(int)`/`GetStringIndex(i)` read
   therefore yields lower-case text: `GetStringIndex` on `ACTION.ids` gives
   `joinparty(o:object*)`, not `JoinParty(...)`. Anything the port renders from
   a table (the debug-action name, the no-handler warning, projectile resnames)
   is lower-case for that reason, not by our choice.
2. **`GetValue(text)` is case-insensitive** — a linear scan with `stricmp`
   (`:41–48`), first match wins (duplicate values are legal: the first row for
   a name wins, the last row for a value wins in the reverse scans). Callers may
   pass any case; the port indexes the table by upper-case key for the same
   effect.
3. **`FindString` is a backward, case-insensitive _prefix_ scan**, not equality
   (`strnicmp(pairs[i].second, str, str.length())`, `:63–72`); `FindValue` is
   the same loop over values. `FindString("fireb")` finds `fireball`.
4. **`AddSymbol` keeps the caller's spelling** (`:95–98` — no `StringToLower`),
   so a registered symbol can be mixed case while parsed ones are lower-case;
   the port indexes its prototype key by upper case to keep lookups uniform.
5. **Out-of-range indexing is upstream UB**: `GetValueIndex` asserts
   (`:79–83`) and `GetHighestValue` trusts the last row, while
   `GetStringIndex` bounds-checks and returns the empty string (`:55–61`).
   The port mirrors the empty string and the last-row assumption.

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
