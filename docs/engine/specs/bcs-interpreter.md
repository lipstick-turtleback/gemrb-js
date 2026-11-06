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
