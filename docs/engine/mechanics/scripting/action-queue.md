# Action dispatch, waits and cancellation

[Executable tests](../../../tests/scripting/action-queue.test.js) · [Visit walk and wait units](../../../tests/scripting/action-queue.visits.test.js)

[Specification](../index.md) · [BCS records](bcs-interpreter.md) · [Action index](registrations/actions.md) · [Script events](events.md) · [Clocks](../runtime/clocks.md)

A response can finish selecting actions while its sender is still busy for many updates. Track the selected response, the waiting list and the current action separately. An action can execute during response selection, on insertion or in a later processing pass. These paths differ when a script tests a variable immediately after setting it.

## State per scriptable

GemRB `core/Scriptable/Scriptable.h:247–272,337–363`, `core/Scriptable/Scriptable.cpp:377–436,494–574,592–600`. The Scriptable owns an ordered deque of action holders. A queued reference can alias a record in a shared script. Preserve object identity for the mode 3 comparison below.

| State                      | Initial value                                                            | Meaning                                                                  |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| CurrentAction              | null                                                                     | Holder currently owned by the execution loop                             |
| CurrentActionState         | signed int, 0                                                            | Handler-specific progress, including the remaining Wait count            |
| CurrentActionTarget        | unsigned 32, 0                                                           | Target cache for the running action                                      |
| CurrentActionTicks         | unsigned 32, 0                                                           | Number of resumed processing iterations for this action                  |
| CurrentActionInterruptible | true                                                                     | Per-action protection, also set when a non-instant override is queued    |
| WaitCounter                | tick_t, 0                                                                | Delay before the next queue iteration, independent of the current action |
| IF_NOINT                   | From [construction](../world/area-lookup.md#construction-and-scheduling) | Scriptable flag 0x20, independent of CurrentActionInterruptible          |

**ReleaseCurrentAction** drops the holder, zeros state, target and ticks, and sets interruptible true. Do this even if the holder was already empty. It leaves the queue, WaitCounter, stored object fields and path alone. The handler may release its own action. Retain the action argument long enough to finish dispatch safely.

## Opcode and instance flags

GemRB `core/GameScript/GameScript.h:69–77,292–313`. Decode [linked metadata](registrations.md#building-the-tables) independently of flags on a particular record. All numbers in this table are hexadecimal.

| AF bits                            | Meaning at the relevant boundary                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| 0001 IMMEDIATE, 0002 CONTINUE      | Low two bits choose response flow. Continue carries both.                                         |
| 0004 BLOCKING                      | Handler owns release. A handler that immediately releases can still allow more work in this pass. |
| 0008 MERGESTRINGS                  | Pack the scope and variable operand when compiling text.                                          |
| 0010 RESTRICTED, 0020 DIALOG       | Reserved restriction marker and dialogue classification. Neither alone blocks ExecuteAction.      |
| 0040 SCRIPTLEVEL                   | Compiled int0 starts at −1. AddAction writes the actual slot.                                     |
| 0080 INVALID, 0100 DIRECT          | Compiler metadata including the ActionOverride wrapper and direct target seeding.                 |
| 0200 ALIVE                         | Reject actor dispatch with IF_STOPATTACK.                                                         |
| 0400 CHASE, 0800 SLEEP             | CHASE table metadata and permission to execute on a sleeping actor.                               |
| 1000 DLG_INSTANT, 2000 SCR_INSTANT | Insertion eligibility in dialogue and ordinary scripts. INSTANT = 3000.                           |
| 4000 IWD2_OVERRIDE                 | Protected by clear mode 2.                                                                        |
| 8000 HAS_OBJECT                    | Derived from the prototype. Enables missing-object tagging at decode.                             |

Record flags use a separate namespace. ACF_OVERRIDE = 0x1 marks a forwarded copy. ACF_REALLOW_SCRIPTS = 0x1000 resumes postponed scripts at dispatch. ACF_MISSING_OBJECT = 0x2000, ACF_PRECOMPILED = 0x4000 and ACF_FOLLOW_DONE = 0x10000000 carry record state. For example, PRECOMPILED on a record gives no protection in mode 2.

## From response to queue

GemRB `core/GameScript/GameScript.cpp:2095–2173`, `core/Scriptable/Scriptable.cpp:377–436` and `core/GameScript/ParseBCS.cpp:241–262`.

1. Select the [weighted or case response](bcs-interpreter.md#responses-and-cutscenes). Begin with continue result zero. If EFFICIENT_OR is enabled and the last action has CONTINUE, set the special script-instant path for this response.
2. Visit actions in order. When (flags AND 3) equals 1, or the special path applies to a SCR_INSTANT action, activate the sender, clear IF_IDLE if START_ACTIVE, execute directly and set result zero. This bypasses normal insertion and does not first install a current holder.
3. Otherwise low bits zero call AddAction and set result zero. Low bits three set result one without queuing Continue. Low bits two alone have no branch in this loop. Return the final result. A normal action following Continue can reset the result.
4. AddAction rejects a null argument with a warning. Set IF_ACTIVE, clear IF_IDLE when START_ACTIVE and substitute the slot number for SCRIPTLEVEL. Peek at the queue front. Allow instant insertion only if there is an area, no current action and either no queued action or RULES_3ED with an override selector in the first queued record’s object slot zero.
5. Under those conditions, select DLG_INSTANT when in dialogue and SCR_INSTANT otherwise. If selected, install the action as current, execute immediately and return. Otherwise append it. WaitCounter is absent from this test. AddActionInFront instead warns on null, sets IF_ACTIVE and prepends directly. It skips instant dispatch, idle clearing and slot substitution.

**Each creature gets its own action (SHAREDACTION-1).** Port deviation (rule 25). Upstream queues the
action of the cached script itself (`GameScript.cpp:2156–2165`), so every creature with that script,
and every later run, holds the same record. Actions keep their progress in it: a cast its start in
the third number (`GSUtils.cpp:2266`, `:2295`), `RandomTurn` its count (`Actions.cpp:6097`), the walk to
a container its tries (`Actions.cpp:5819–5833`). Two orc priests with one script therefore lost a spell
whenever one began while the other waited for its aura ("lost target somewhere"), and a count that had
run out stayed at its end. The port queues a copy (`ownAction`) from scripts and from dialog replies.

**There is no queue maximum.** `AddAction` ends in `actionQueue.push_back` (`Scriptable.cpp:410`)
and `AddActionInFront` in `push_front` (`:420`); neither tests a length, and no other member
grows or trims the deque, so a script can enqueue without bound and the only limit on how
much _runs_ is the per-visit loop below. The port mirrors this — its `addAction` has no size
check either; the rule-21 bound is on dispatch (`MAX_ACTIONS_PER_TICK`), not on growth.
[The chapter test](../../../tests/scripting/action-queue.test.js) pins both: 5 000 appended
records survive intact and a front insertion still prepends.

**Ordering example.** With an area, empty queue and the surveyed BG2 flags, SetGlobal then Continue can update a variable before a later block tests it. Put SmallWait(2) before SetGlobal and the variable write queues behind it. The continued block still sees the old value. An insertion-instant action does not jump over ordinary queued work in these profiles.

## Direct dispatch

GemRB `core/GameScript/GameScript.cpp:2209–2316`. Use the flags of the **inner opcode**.

1. Clear DF_POSTPONE_SCRIPTS if the record requests REALLOW_SCRIPTS. This comes even before resolving a missing override target. If object slot zero is populated take the [override branch](#actionoverride) and return.
2. If the sender is an actor with STATE_SLEEP and the opcode lacks SLEEP, release and return. An unknown handler installs NoAction in that slot, warns, releases and returns. A later execution sees the substituted handler.
3. Activate an actor sender. For ALIVE reject IF_STOPATTACK, the union of JUSTDIED, REALLYDIED, CLEANUP and IDLE (`core/Scriptable/Scriptable.h:62–87`). Release and return on rejection. This test and the dead-recipient retry below have different predicates.
4. Invoke the handler. IMMEDIATE returns without automatic release. Otherwise release unless BLOCKING. A blocking handler that wants to finish must release explicitly. The [port dispatcher](../../../../packages/engine/src/core/GameScript/GameScript.js) also keeps the holder for ACTION_DEFERRED during asynchronous resource work.

## ActionOverride

The compiler puts the recipient selector in object slot zero of the inner instruction. Slots one and two remain available to that instruction. NearInfinity `src/org/infinity/resource/bcs/BcsAction.java:24–31,267` and `Compiler.java:471–490` recognize this layout and the compiler rejects nested overrides. WeiDU `src/bcs.ml:33–41,464–476,1064–1073` writes and reconstructs the same wrapper. IESDP `_data/actions/1.yml` describes its scripting use. These sources establish the operand convention. The cancellation policy below follows GemRB `core/GameScript/GameScript.cpp:2180–2316` and `core/GameScript/GSUtils.cpp:1737–1751`.

1. Resolve slot zero with the sender as context. If the chosen actor has STATE_DEAD and neither instant bit is set, repeat the lookup with GA_NO_DEAD. This can select another actor. Release the sender’s current action even when resolution fails. A missing target logs an error except when the first object filter is in the numeric range 21 through 26.
2. Reject a sleeping target unless SLEEP is set. Otherwise allocate a new action. Copy the opcode, three integers, point, two string unions and deep copies of objects one and two. Leave slot zero empty. Set the copy’s flags to ACF_OVERRIDE only. This prevents recursive forwarding and avoids carrying PRECOMPILED or REALLOW_SCRIPTS into the recipient.
3. Prepare the recipient using the first applicable row below. Then call its ordinary AddAction. An instant may finish immediately. If neither instant bit is present, GemRB asserts that a queued entry exists and sets CurrentActionInterruptible false. The check uses either instant bit even when the current context prevented instant execution.
4. Before subsequent script slots, IF_NOINT plus any work suppresses evaluation. A false interruptible flag also suppresses it and is an invariant failure if no work exists. A running ACF_OVERRIDE action independently suppresses script slots. See `core/Scriptable/Scriptable.cpp:288–303`. A waiting override behind another action is not itself a permanent lock.

| First applicable condition | Recipient preparation                                         | Profiles                         |
| -------------------------- | ------------------------------------------------------------- | -------------------------------- |
| CLEARING_ACTIONOVERRIDE    | ClearActions(1)                                               | bg2, bgee, bg2ee, GemRB.js iwdee |
| RULES_3ED                  | Release only if CurrentActionInterruptible                    | IWD2 branch                      |
| Otherwise                  | ReleaseCurrentAction, preserving pending work and WaitCounter | bg1, iwd, how                    |

See [feature rows 37, 66, 78 and 80](../runtime/game-features.md#feature-matrix). In particular BG:EE and IWD:EE do not inherit their classic predecessors’ queue policy. A self-override releases the sender before the recipient policy, even though they are the same instance.

## Processing one visit

GemRB `core/Scriptable/Scriptable.cpp:161–185,506–574`. The ordinary Update runs scripting before ProcessActions. Dialogue can call ProcessActions again directly. Count visits, not display frames or successful script evaluations.

1. Decrement a positive WaitCounter. Return only if it is still positive.
2. Set CurrentActionInterruptible true. With a current action increment CurrentActionTicks modulo 2³². Otherwise require zero action ticks and state and pop the front holder. GemRB logs and asserts on stale fields. A new holder starts at tick zero.
3. If empty, call ClearActions(4) and finish. Otherwise dispatch. Stop immediately on a new nonzero WaitCounter, a still-current action, a fade, or movement, in that order. InMove includes an actor awaiting a path result even with no path nodes. Without a stop condition repeat step 2 in this same visit.
4. The [port loop](../../../../packages/engine/src/core/Scriptable/Scriptable.js) stops with a diagnostic before iteration 1001. GemRB has no corresponding bound. The limit also postpones the final empty-queue cleanup if the thousandth dispatch consumed the last entry.

### Blocking waits

GemRB `core/GameScript/Actions.cpp:1054–1141,6531–6537`, `core/GameScript/GameScript.cpp:1019–1020,1112–1115`. For a zero CurrentActionState initialize it from the table. On later visits decrement by one. Release at zero. For valid nonnegative, representable inputs, duration N therefore takes N + 1 handler invocations, including initialization. A zero wait releases immediately. No Wait opcode in this table calls SetWait.

| Action               | First state                         | Random request                                                   |
| -------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| Wait(a)              | a × defaultTicksPerSec              | None                                                             |
| WaitSync(a)          | a × ticksPerSec                     | None                                                             |
| SmallWait(a)         | a                                   | None                                                             |
| WaitRandom(a,b)      | chosen seconds × defaultTicksPerSec | If b − a < 2 choose a directly. Otherwise a + RAND(0,b − a − 1). |
| SmallWaitRandom(a,b) | chosen ticks                        | a + RAND(0,max(1,b − a) − 1), including a singleton request      |

The default scale is 15 (`core/Interface.h:101`); `ticksPerSec` is set from half the maximum frame rate (`core/Interface.cpp:478`). With a configured tick rate of 30, Wait(1) starts at 15 and WaitSync(1) at 30. The port reads that scale from the global Time struct (`core->Time.ticksPerSec`), exactly as the oracle does, and keeps a host-supplied `ticksPerSec` in the service bag as a harness override before falling back to 15 (WSYNC-1: the handler used to read only the bag, which carries `defaultTicksPerSec`, so `WaitSync` was indistinguishable from `Wait` in a live boot; fixed 2026-12-14 in [ScriptLinks.js](../../../../packages/engine/src/core/GameScript/ScriptLinks.js)). IESDP `_data/actions/63.yml`, `83.yml` and `469-bgee.yml` distinguish seconds, updates and speed adjustment. IESDP `219-pst.yml` and `231-iwd1.yml` both list WaitRandom for classic IWD. Use the actual IDS at load. The EE description in `368-bgee.yml` bounds the duration without specifying the generator. GemRB excludes b for ascending distinct bounds. With a = 2 and b = 5, seconds are 2, 3 or 4. With a = 6 and b = 2 both random handlers choose 6 in their own units. They differ in whether they request a draw. See [RNG semantics](../runtime/random-draws.md).

Negative state violates the C++ assertion. A negative signed countdown decrements away from zero and eventual signed overflow has no portable semantics. The [fixed wait handlers](../../../../packages/engine/src/core/GameScript/ScriptLinks.js) log the first negative state and leave the action blocking. Do not model a negative duration as an immediate release.

| Visit | SmallWait(2) then marker                               | SetWait(2) with marker already queued |
| ----- | ------------------------------------------------------ | ------------------------------------- |
| 1     | State 2, ticks 0                                       | Counter 1, no dispatch                |
| 2     | State 1, ticks 1                                       | Counter 0, marker runs                |
| 3     | State reaches 0, release resets ticks, marker runs now | Queue already drained                 |

BreakInstants is blocking but releases on the first dispatch. Inserting it before dialogue actions can stop them executing at insertion. A subsequent ProcessActions can run BreakInstants and the following action in the same visit. See [transition ordering](dialog.md#5-executing-a-transition-dialogchoosetransition-dialoghandlercpp259).

## Cancellation modes

GemRB `core/Scriptable/Scriptable.cpp:439–504,592–600`, `core/Scriptable/Scriptable.h:362–363`, `core/Scriptable/Movable.cpp:943–976`. Skip modes are equality tests. Combining values as independent bits changes behavior.

| Mode       | Preserve current state when                            | Keep queue suffix starting at                                |
| ---------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| 0, default | Never                                                  | None                                                         |
| 1          | Current record has ACF_OVERRIDE                        | First record with ACF_OVERRIDE                               |
| 2          | Current opcode has AF_IWD2_OVERRIDE                    | First opcode with AF_IWD2_OVERRIDE                           |
| 3          | CurrentActionInterruptible is false or IF_NOINT is set | First holder identical to the protected current holder       |
| 4          | Never                                                  | None. Preserve the pending attack projectile during cleanup. |

- Clear the dialogue target first for current opcode 70. Under PST_STATE_FLAGS with current opcode 133, release it and skip queue removal. The remaining cleanup still applies.
- Otherwise decide whether to save current state. Mode 3 can guard cleanup even with a null current holder. Release if unprotected. Inspect the front repeatedly, removing only the prefix before the first protected entry. GemRB rechecks the same protected front through the remaining iterations. Breaking there has the same effect. Equal opcodes in different holders do not satisfy mode 3.
- If the current state was saved, return after the queue scan. Otherwise zero WaitCounter, LastTarget and LastSpellTarget, invalidate LastTargetPos and retain LastTargetPersistent. Actors clear IF_NOINT and reset the pending attack projectile except in mode 4. Other types set IF_NOINT.
- Stop(mode) invokes this operation. Movable then clears the path even after a protected return. Reset destination to position, cancel outstanding path work, clear path and fractional steps, and enter NoMovement. ClearPath alone leaves the action holder in place. CommandActor calls ClearActions(0), optionally clears path, then adds the new order (`core/Scriptable/Actor.cpp:3808–3814`).

### Script-facing controls

- SetInterrupt(0) sets IF_NOINT. Any nonzero value clears it. Neither call directly releases a running cast. The next [script gate](../runtime/tick-loop.md#5-scriptable-update-and-scheduling) considers both the flag and pending work.
- ClearActions defaults to the sender unless object slot one is present. A failed explicit lookup warns and returns. On success call Stop(3) and clear actor modal state. ClearAllActions walks the sender area’s full actor array backwards, skipping the sender and requiring ValidTarget(GA_NO_DEAD). Stop(3) and clear modal state on each eligible actor. If the area is a master and the sender is not global, also Stop the Game with default mode. No equivalent call clears the area scriptable. The port returns early on a missing area. GemRB expects an area for the initial count.
- IWD2 dialogue initiation applies mode 2 to the party. This is separate from ActionOverride policy. Sources are `core/GameScript/Actions.cpp:3618–3659,6777–6784`, `core/Map.cpp:1987–1999,2084–2096` and `core/GameScript/GSUtils.cpp:1302–1310`. IESDP `_data/actions/86.yml`, `123.yml`, `133.yml` and `133-bg1.yml` describe the author-facing operations. The sender exclusion and master-area branch refine the general ClearAllActions description.

### Executable cancellation checks

This reduced fixture isolates holder identity and suffix preservation. The caller handles target, path and projectile cleanup as specified above.

```js
function clear(s, mode) {
  const special = (a) => (mode === 1 ? a?.override : mode === 2 && a?.spell);
  const keep = special(s.current) || (mode === 3 && (!s.interruptible || s.noInterrupt));
  if (!keep) {
    s.current = null;
    s.interruptible = true;
    s.wait = 0;
  }
  while (s.queue.length) {
    const first = s.queue[0];
    if (special(first) || (mode === 3 && keep && first === s.current)) break;
    s.queue.shift();
  }
}
const a = { override: true },
  b = {},
  c = { spell: true };
const s = { current: b, queue: [b, a, c], interruptible: true, wait: 7 };
clear(s, 1);
if (s.current || s.wait || s.queue.length !== 2 || s.queue[1] !== c) throw Error("suffix");
s.current = c;
s.interruptible = false;
s.wait = 7;
s.queue = [{ spell: true }, c, b];
clear(s, 3);
if (s.current !== c || s.wait !== 7 || s.queue[0] !== c) throw Error("identity");
clear(s, 2);
if (s.queue.length !== 2 || s.wait !== 7) throw Error("mode 2");
```

## Installed action metadata

Base tables before GEMACT. Hex words include static and prototype bits. See the [registration census](registrations.md#coverage-and-limitations) for the sampling method. In all four sets the single INSTANT file applied. The demo has 153 distinct instant IDs and no indexed ACTSLEEP. BG:EE and BG2:EE each have 206 distinct instant and 215 distinct sleep IDs. IWD:EE has 183 and 194. All four have 17 distinct CHASE IDs. These are counts of table keys before rejecting unlinked opcodes.

| Action and decimal ID                | BG2 demo | BG:EE, BG2:EE, IWD:EE |
| ------------------------------------ | -------- | --------------------- |
| SetGlobal 30                         | 3008     | 3808                  |
| Continue 36                          | 3003     | 3803                  |
| Wait 63, SmallWait 83                | 0004     | 0804                  |
| SetInterrupt 86, ClearAllActions 123 | 3000     | 3800                  |
| ClearActions 133, Unlock 196         | B000     | B800                  |
| OpenDoor 143                         | 8000     | 8000                  |
| BreakInstants 178                    | 0004     | 0004                  |
| WaitRandom 368                       | Absent   | 0204                  |
| WaitSync 469                         | Absent   | 0004                  |

For the classic profile compare IESDP `files/ids/bg1/instant.htm`, `bg2/instant.htm`, `iwd/instant.htm`, `bgee/instant.htm` and `bg2/actsleep.htm`. In particular the full BG2 reference includes a sleep table. Do not generalize the demo’s absence to all BG2 installations. See [clear-action tests](../../../../packages/engine/test/r1537-action-clear-actions-cluster.test.js) and the [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-action-queue-2026-12-13.md).
