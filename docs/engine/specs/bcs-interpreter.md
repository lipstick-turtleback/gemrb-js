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

Parser: `GameScript::CacheScript` reads the `SC` line then loops
`ReadResponseBlock` until a non-`CR` line (GameScript.cpp:1818-1850).
`ReadTrigger` sscanf's the fixed TR fields (`ParseBCS.cpp:103-138`),
`DecodeObject` parses the `OB` object spec — 8+1 int fields, optional
EE rectangle `[x1 y1 x2 y2]`, quoted object name, per-game extra ints
(`ObjectFieldsCount`/`ExtraParametersCount`/`HasAdditionalRect` game flags).
`triggerID &= 0x3fff` (14-bit ids). Triggers ≥ `MAX_TRIGGERS` are dropped.
Scripts are cached per resref (`BcsCache`) and shared between actors.

**Port note:** BCS parsing is a small pure module; we parse to
`{responseBlocks: [{condition, responseSet}]}` once and cache by resref.
The trigger/action _tables_ (`trig.ids`, `action.ids`, per-game ids like
`NextTriggerObjectID`) load from the game's IDS tables, matching
`GameScript::InitTables`.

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

## 3. Per-tick evaluation (`GameScript::Update`, GameScript.cpp:1859)

```
update(continuing, done):
  if not IF_ACTIVE: return
  if !continuing: skip this script unless it is the first slot  # Continue() chain
  RandomNumValue = rand()          # once per tick, per scriptable:
                                   # RandomNum/NLS/RandomState resolve stably
  for i, block in script.responseBlocks:        # file order, first TRUE wins
      if block.condition and !block.condition.Evaluate(MySelf): continue
      if MySelf.CurrentAction:                  # something already running
          if IF_NOINT or i == lastResponseBlock: return   # no interrupt
          MySelf.Stop()                                    # interrupt it
      lastResponseBlock = i
      continuing = block.responseSet.Execute(MySelf) != 0
      break                                     # one block per tick
```

Condition evaluation = all `TR` lines must be true (`OR(N)` is a trigger
that aggregates the next N). A fired trigger appends to the scriptable's
trigger list **and** wakes the actor (`TriggerCountdown=5`).
`NextTriggerObject` replaces the evaluation object of the following trigger
(`ParseBCS.cpp:155-166`).

### Response set (GameScript.cpp:2095)

- one response → execute directly;
- multiple: EE `Switch`-as-case mode, else **weighted random** over `RE`
  weights (`response->weight`);
- `Response::Execute` (GameScript.cpp:2142): per action, game table flags:
  `AF_IMMEDIATE` (and IWD2 `AF_SCR_INSTANT` when the response ends in
  `Continue`) → execute **now**; `AF_NONE` → `AddAction` (queued); the block
  ends in `Continue()` → returns 1 so the _next script slot_ may run blocks
  this same tick with `continuing=true`.

## 4. Action queue (`Scriptable::ProcessActions`, Scriptable.cpp:506)

One `CurrentAction` at a time:

```
processActions(ticks):
  while (not WaitCounter) and (CurrentAction == null) and queue not empty:
      CurrentAction = queue.shift(); CurrentActionTicks = 0
      target = resolve object spec → Scriptable|item (or action fails)
      run action implementation (Actions.cpp switch → ActionXXXX)
      # blocking actions (movement, cast, attack) stay CurrentAction and
      # self-release when their animation/state ends (ReleaseCurrentAction)
  if WaitCounter: WaitCounter -= ticks; return
  if CurrentAction: CurrentActionTicks += ticks
  # loop breaks on: fade start, InMove(), blocking action
```

`Wait(n)` sets `WaitCounter = n` ticks — the only _time_ primitive scripts
have (everything else is state: animation done, path arrived). Non-blocking
actions complete instantly (e.g. `SetGlobal`, `DisplayStringHead`, `DestroySelf`).
An unresolved object spec **at start** cancels the action (so scripts are
resilient to missing actors).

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
| ParseBCS.cpp             | `packages/sim/src/bcs/parse.js`                                 |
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
  (`Actions.cpp:5295` → `AttackCore` GSUtils.cpp:1512–1602: weaponRange =
  min(range, GetVisualRange) = **0 on BG2** since `IE_VISUALRANGE` is never
  seeded — Spell.cpp:352 — so every attack closes to personal contact).
  `See` (0x1c, pre-existing) resolves its operand through
  `GetTriggerObject`'s default-to-owner law (EE-layout selectors need it)
  and has **no distance or LOS limb**; `Near` is not ported.
