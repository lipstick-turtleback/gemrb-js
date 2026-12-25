# Script events, pending triggers and LastTrigger

[Executable tests](../../../tests/scripting/events.test.js) · [Broadcast geometry](../../../tests/scripting/events.geometry.test.js) · [Specification](../index.md) · [Runtime IDs](../world/area-lookup.md#runtime-identity) · [Tick loop](../runtime/tick-loop.md) · [BCS execution](bcs-interpreter.md) · [Object selectors](object-selectors.md)

A trigger in a BCS condition is an instruction. A TriggerEntry is a record of something that happened to one recipient. Several instructions can inspect the same record. A third piece of state, LastTrigger, can outlive every record in the list. Keeping these three things separate explains why a script can see a hit twice, ignore it during a later effect refresh, then still address its source.

## Record and delivery

GemRB `core/Scriptable/Scriptable.h:116–207,249–255`, `core/Scriptable/Scriptable.cpp:60–62,150–153,629–657`. Use an ordered list per Scriptable. This is a runtime value layout. No file padding or pointer layout is implied.

| Field     | Width        | Default  | Interpretation                                                       |
| --------- | ------------ | -------- | -------------------------------------------------------------------- |
| triggerID | unsigned 16  | required | Internal trigger constant                                            |
| param1    | unsigned 32  | 0        | Originator ID for object events or a scalar such as a script message |
| param2    | unsigned 32  | 0        | Secondary value such as a spell number                               |
| flags     | unsigned int | 0        | Bit 0 records an effects pass since delivery                         |

Bit 0 is the effect-visibility rule, not deletion: once an effects pass has seen a record, `GetMatchingTrigger` with `excluded = 1` no longer returns it to that pass, while a predicate that ignores the flag still matches it. Which is why a consumed record still answers `HitBy` and still carries its `LastTrigger` id.

Append a **copy** to the recipient, set IF_FORCEUPDATE, then call SetLastTrigger with the internal ID and param1. Preserve duplicates and arrival order. The producer’s later writes and another recipient’s flags cannot change this record. ClearTriggers empties the list only. It leaves the force bit, countdown and stored object IDs alone.

| Producer               | Entry                                          | Matching instruction                          |
| ---------------------- | ---------------------------------------------- | --------------------------------------------- |
| Base construction      | 0x36, 0, 0                                     | OnCreation()                                  |
| SendTrigger(target, n) | 0x24, n, 0                                     | Trigger(n)                                    |
| AttackedBy event       | 0x02, attacker ID, style                       | AttackedBy(object, style)                     |
| HitBy event            | 0x20, LastHitter, damage type                  | HitBy(object, value)                          |
| Spell broadcast        | 0x91, 0xA6 or 0xA7 with caster ID and spell ID | SpellCast, SpellCastPriest or SpellCastInnate |

SendTrigger resolves one target using GA_NO_DEAD. A miss returns without delivery. The sender ID is absent from the message. Trigger(0) accepts any pending message of kind 0x24. The saved table in the installations below does not include that kind. This agrees with IESDP `scripting/triggers/bgeetriggers.htm:248–251` on LastTrigger. See GemRB `core/GameScript/Actions.cpp:5131–5138`, `core/GameScript/Triggers.cpp:854–857,1694–1697,3395–3413,4216–4219` and `core/Scriptable/Scriptable.cpp:1000–1007,1077–1084`. For [numeric timers](script-timers.md) the script handler queries a map directly despite the low trigger number.

**Payload boundaries.** In `core/Scriptable/Actor.cpp:6633–6642`, Actor::AttackedBy supplies no style argument; the port does ([below](#who-attacked-last-and-how)). LastAttacker updates separately. At `core/Scriptable/Actor.cpp:4488–4501`, positive damage writes LastDamage and enqueues TookDamage with the amount before HitBy with LastHitter and the damage type. The latter uses exact parameter equality for a nonzero filter. A scalar damage amount is not an actor ID. Do not infer the caster from a missing LastHitter.

### Who attacked last, and how

Port deviation (rule 25; LASTATTACKER-1): every attack records its attacker for `LastAttackerOf`. Upstream records it only
when neither side is a party member (`Actor.cpp:6636`). So nobody struck back at the party member who hit them, and a
charm did not break when the party attacked (`Actor.cpp:2780–2801` reads the same record). 162 of the 4358 scripts of
BG2:EE act on `LastAttackerOf`, 117 of them after `AttackedBy`. They include WTASIGHT, BEAR, SKELETON and VVVAMP for
creatures, DPLAYER for player characters, and the scripts of party members such as MINSC and KORGANX. None of them could
work as written.

Port deviation (rule 25; ATTACKSTYLE-1): the event says how the attack was made, as ASTYLES.IDS counts: 1 melee, 2 ranged.
Upstream sends 0, which matches only `DEFAULT`. The scripts AMLICH02 and OHHKORK raise a mantle after
`AttackedBy([GOODCUTOFF],MELEE)`. A spell sends no style.

Port deviation (rule 25; LASTHITTER-1): each damage with a source writes `LastHitter`, before `HitBy` is sent with it.
Upstream writes it only while it is empty (`Actor.cpp:4433`) and nothing empties it, so the first creature that ever did damage
was named for every later blow. `HitBy` stands in 236 scripts, and contingencies aim at `LastHitter`.

### Broadcast geometry

SendTriggerToAll uses the sender’s current area and position. Process these groups in order. There is no blanket sender exclusion. GemRB `core/Scriptable/Scriptable.cpp:914–928`, `core/Map.cpp:1899–1920,1948–1967`, `core/Core.cpp:170–181,201–205` and `core/Region.cpp:152–167,239–245`.

1. In map order, test actors using WithinRange at 15 feet. For the angle θ from actor to origin, the pixel threshold is 15 / √((cos θ / 16)² + (sin θ / 12)²). Compare Distance ≤ threshold. Apply ValidTarget with GA_NO_DEAD, GA_NO_UNSCHEDULED and caller flags. Require line of sight from actor to origin unless GA_NO_LOS is set. Deliver to the resulting list.
2. Build a zero-sized rectangle at the origin. Expand all sides by Feet2Pixels(15,0) = 240. Add 60 to y and subtract 120 from height. The result has top left (x − 240, y − 180) and size 480 × 360. Test bounding boxes in door, container, info point order. Edge-only contact fails. No actor validity or sight test runs here.
3. Finally deliver to the area itself. The Game receives no automatic copy through this function.

A 2 × 2 door box starting at relative (239,179) overlaps the rectangle. A box starting at (240,0) misses. An actor centered at (239,179) exceeds the directional radius. Substituting one shared radius query changes delivery near the corners.

## Three readers

GemRB `core/Scriptable/Scriptable.cpp:659–693`, `core/GameScript/Matching.cpp:393–462`, `core/Scriptable/Actor.cpp:2767–2783` and `plugins/FXOpcodes/FXOpcodes.cpp:6529,6558,6576,6581,6603,6613`.

| Reader                               | First qualifying entry                                                  | Result on miss |
| ------------------------------------ | ----------------------------------------------------------------------- | -------------- |
| MatchTrigger(k, n)                   | kind k and (n = 0 or param1 = n)                                        | false          |
| MatchTriggerWithObject(k, object, n) | kind k and (n = 0 or param2 = n) and MatchActor(sender, param1, object) | false          |
| GetMatchingTrigger(k, excluded)      | kind k and (flags AND excluded) = 0                                     | null           |

The first two return booleans. The third returns the first matching record. None removes a record. Passing zero cannot select just a zero payload. In object matching, resolve param1 in the sender’s area before treating a null object as a wildcard. A missing actor fails. For a populated selector, require the rectangle test, use name or IDS qualification, then check membership in the [filter result](object-selectors.md). A filter can replace its input set. Inspect the complete actor output for the original ID.

AttackedBy additionally resolves the instruction’s target. On a match, if that target exists, differs from the sender and the sender is an actor, write the resolved target ID to LastMarked. Keep this side effect separate from LastTrigger. HitBy delegates directly to the object reader.

**Effects.** After ApplyAllEffects and the intervening puppet check, Actor marks every then-pending event with TEF_PROCESSED_EFFECTS = 1. Conditional effects requesting excluded = 1 skip those entries next time. Ordinary script matches ignore this bit. Two qualifying effect checks before the marking loop can inspect the same record. A later unmarked entry of the same kind becomes the first eligible match when all earlier ones are marked.

## LastTrigger and saved trigger metadata

GemRB `core/GameScript/GameScript.h:80,254,337`, `core/GameScript/GameScript.cpp:1637–1664`, `core/Scriptable/Scriptable.cpp:641–657`, `core/GameScript/Objects.cpp:156–168`, `core/GameScript/Triggers.cpp:1771,1802–1806,1913–1926`.

1. After linking triggers, load SVTRIOBJ.IDS. A missing symbol index logs a warning. A successful index whose table cannot be retrieved is fatal in GemRB. The [port loader](../../../../packages/engine/src/core/GameScript/ScriptTables.js) has one null case. Walk rows in reverse. Mask each number with 0x3FFF. At 300 or above log an error and skip. If no trigger handler is linked, warn and skip. Otherwise OR TF_SAVED = 2 into that opcode’s metadata. This bit belongs to the handler table. The event flags and compiled negation bit are independent.
2. SetLastTrigger requires an internal ID below 300. For flagged IDs write param1 even when zero or unresolved. Map lookup for a diagnostic name does not gate the write. Unflagged events leave the previous ID untouched. GemRB asserts the bound. The [port](../../../../packages/engine/src/core/Scriptable/Scriptable.js) logs and refuses the invalid assignment after the append.
3. To evaluate LastTrigger as an object, take the first input target of any type, then clear the input list. Use that target’s stored ID if there was a target, otherwise use the sender’s. Look for an **actor in the sender’s area** and add it at distance zero under the caller’s selection flags. A target with a stale ID does not fall back to the sender. A door ID can be stored but cannot yield a door through this selector.
4. Some predicates update the field directly. IsOverMe assigns the first qualifying actor’s ID on success even without saved metadata. Gender calls SetLastTrigger on success using the internal trigger_gender constant. In this GemRB checkout both trigger_gender and trigger_entered are 0x4C (`core/Scriptable/Scriptable.h:150–154`). The installed Gender opcode 0x404D masks to 0x4D. A synthetic saved table containing only Gender would therefore miss this write. The surveyed tables include both slots, hiding the distinction.

## Evaluation and clearing

Follow `core/Scriptable/Scriptable.cpp:187–274,276–369`, `core/GameScript/GameScript.cpp:1859–1927,2067–2093` and `core/GameScript/Actions.cpp:6553–6575`.

| Boundary                                                              | Effect on pending events                                                                                                                                                                     |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waiting for the stagger phase or rejected by the early death gate     | No scan and no force-bit consumption here.                                                                                                                                                   |
| Eligible phase                                                        | A force request sets needsUpdate and clears the force bit. Offscreen inhibition or charm can still prevent evaluation.                                                                       |
| Entering the script pass (`TickScripting` arms, `ExecuteScript` runs) | A nonempty list sets TriggerCountdown to 5. Reset IdleTicks, clear JUSTDIED and decrement a positive countdown. The slot loop sees 4 when newly armed (`:264–271`, then the call at `:273`). |
| Script gate rejects the pass                                          | Keep the entries unless a specific path clears them. The countdown can already have changed.                                                                                                 |
| Actor OverrideActions succeeds                                        | Clear all entries and return before the slot loop.                                                                                                                                           |
| Ordinary slot loop                                                    | Accumulate changed by OR over script Update return values. Stop on done. Clear the entire list only when changed is true.                                                                    |
| SetNoOneOnTrigger                                                     | Explicitly empty the named or sending region’s list and reset nearby actors’ trap state under that action’s filters.                                                                         |

Done and changed are separate. A noninterruptible busy sender or a busy sender matching its running block can set done while returning false. If no previous slot reported change, events survive. A normal completed response returns true. Continue can carry execution into later blocks and slots. A clear at loop exit also discards events appended to this same list by immediate actions before the clear. A queued action that generates an event afterwards leaves it for a later pass.

**Countdown trace.** At local Ticks 5 a door with ID 10005 enters with OnCreation, no script and no current action. It leaves with countdown 4 and the record intact. At tick 21 the same record can rearm it to 4. If cleared between those passes, the second result is 3. Five rendered frames have no fixed relationship to this counter.

### Negated event predicates

GemRB evaluates the handler once and applies boolean negation to its return. OnCreation tests membership. IESDP `scripting/triggers/index.htm:26–34` describes an alternative for low-numbered events where a negated test succeeds if a pending event fails the positive test. IESDP `bg1triggers.htm:173–174`, `bg2triggers.htm:178–179`, `totltriggers.htm:177–178` and `bgeetriggers.htm:368–371` describe the usual creation use. The following predictions separate the two interpretations.

| Pending list       | GemRB OnCreation | GemRB !OnCreation | IESDP event interpretation of !OnCreation |
| ------------------ | ---------------- | ----------------- | ----------------------------------------- |
| Creation only      | true             | false             | false                                     |
| Creation and HitBy | true             | false             | true                                      |
| Empty              | false            | true              | false                                     |
| HitBy only         | false            | true              | true                                      |

NearInfinity `src/org/infinity/resource/bcs/BcsTrigger.java:21–28,121,365` and WeiDU `src/bcs.ml:443,453,1145` support encoding the negation flag. Neither establishes retail runtime evaluation. The [JavaScript evaluator](../../../../packages/engine/src/core/GameScript/GameScript.js) agrees with GemRB on all four rows. A retail check must control which events are pending at evaluation time and whether a previous response cleared them. Leave the retail result open.

## Installation checks

Read indexed ACTION, OBJECT, TRIGGER and SVTRIOBJ resources through [KEY and BIFF](../resources/resource-archives.md) and [IDS line parsing](../resources/ids-symbols.md). Use physical line boundaries when recognizing a number followed by a symbol. A whitespace pattern allowed to span lines can pair the standalone 50 with the first opcode, losing AttackedBy. Count distinct masked IDs before discarding unlinked handlers.

The BG2 demo, BG:EE, BG2:EE and IWD:EE each gave **60 distinct masked saved IDs**, with the same decoded SHA-256 prefix `1bd0a4c327`. The leading 50 is not a row limit. `SendTrigger` and `LastTrigger` bind in other
tables: `SendTrigger` is **ACTION.IDS 62** and `LastTrigger` is **OBJECT.IDS 17** in
all four installs, and **neither name occurs in `svtriobj.ids` at all** — its row 62
is `ReactionLT` and its row 17 is `HPGT`, which is why the two tables must not be
conflated. All four have the following raw trigger numbers.

| Present in SVTRIOBJ                             | Absent from SVTRIOBJ                                            |
| ----------------------------------------------- | --------------------------------------------------------------- |
| AttackedBy 0x0002, HitBy 0x0020, Heard 0x002F   | Trigger 0x0024, OnCreation 0x0036                               |
| Entered 0x004C, Gender 0x404D, SpellCast 0x0091 | IsOverMe 0x407D, SpellCastPriest 0x00A6, SpellCastInnate 0x00A7 |

IESDP `files/ids/bg1/svtriobj.htm`, `bg2/svtriobj.htm`, `iwd/svtriobj.htm` and `bgee/svtriobj.htm` describe memory of the triggering object. The narrower region example in `files/ids/bgee/object.htm:99–102` does not exhaust GemRB’s uses. These observations concern base resources. Recompute the table after mods or loose overrides.

## Executable trace

The actor set stands for local lookup with an unrestricted object. Only HitBy has saved metadata in this fixture. The effect mask is applied between two deliveries.

```js
const pending = [],
  local = new Set([10004]);
let last = 0;
function deliver(kind, first = 0, second = 0) {
  pending.push({ kind, first, second, flags: 0 });
  if (kind === 0x20) last = first;
}
const scalar = (k, n = 0) => pending.some((e) => e.kind === k && (!n || n === e.first));
const hit = (n) =>
  pending.some((e) => e.kind === 0x20 && (!n || n === e.second) && local.has(e.first));
const fresh = () => pending.find((e) => e.kind === 0x20 && !(e.flags & 1));
deliver(0x36);
deliver(0x20, 10004, 7);
if (!scalar(0x36) || !hit(7) || hit(9)) throw Error("match");
for (const e of pending) e.flags |= 1;
if (fresh() || !hit(0)) throw Error("effect visibility");
deliver(0x20, 10004, 9);
deliver(0x24, 42);
if (fresh().second !== 9 || !scalar(0x24) || last !== 10004) throw Error("order");
local.delete(10004);
if (hit(7) || !scalar(0x20, 10004)) throw Error("detachment");
pending.length = 0;
if (last !== 10004 || scalar(0x36)) throw Error("clear");
```

[`events.test.js`](../../../tests/scripting/events.test.js) drives the same objects the
engine does: `Scriptable`'s list (a record is a **copy**, duplicates survive,
`ClearTriggers` leaves `LastTrigger` and the force bit, `SetLastTrigger` refuses the
`MAX_TRIGGERS` bound), the three readers with their exact predicates, the four
`OnCreation`/`!OnCreation` rows above through `ScriptRuntime.evaluateTrigger`, the
`SendTriggerToAll` order (actors → scriptables → the area, sender included);
[`events.geometry.test.js`](../../../tests/scripting/events.geometry.test.js) pins the two
broadcast shapes (`(239,179)` overlaps the 480×360 box, `(240,0)` misses, an actor at
`(239,179)` is outside the 15-foot radius). An unhandled opcode returns `0` from the
early branch **before** the negation is applied, so `!` cannot rescue an unlinkable code.
`SendTrigger`'s own record is pinned by
[the action sweep](../../../../packages/engine/test/actionlinks-sweep.test.js).

See [event predicate tests](../../../../packages/engine/test/event-triggers.test.js), [saved trigger flags](../../../../packages/engine/test/trigger-flags-parity.test.js) and the [verification record](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-script-events-2026-12-13.md).
