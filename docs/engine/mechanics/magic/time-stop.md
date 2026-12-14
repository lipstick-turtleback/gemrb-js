# Time Stop and opcode 231

[Specification](../index.md) · [Executable tests](../../../tests/magic/time-stop.test.js) · [Map pass](../../../tests/magic/time-stop.map.test.js) · [Projectile gate](../../../tests/magic/time-stop.projectile.test.js) · [BG2:EE survey](../../../tests/magic/time-stop.bg2ee.test.js) · [Clock units](../runtime/clocks.md) · [Pause](../runtime/pause.md) · [Effect queue](effects.md) · [Projectile update](projectiles.md#1-ownership-and-the-update-loop)

Time Stop changes which actors and projectiles can update while the world clock continues. A pause blocks the world update itself. Track three answers separately. Is the deadline in the future? How much signed time remains? Does this actor have an exemption? These can disagree during expiration and across a 32-bit wrap.

## From spell bytes to a deadline

1. Resolve the numeric opcode through the active effects.ids and registered effect descriptors. GemRB `plugins/FXOpcodes/FXOpcodes.cpp:758,6439–6445` registers Timestop. Seven of the eight unhardcoded effects.ids tables — bg1, bg2, bgee, bg2ee, iwd, iwd2 and how — name 0xE7 TimeStop; `unhardcoded/pst/effects.ids` has no 0xE7 line and reaches the same two game fields through its own 0xcf (see the null-owner section). Table membership by itself cannot establish that the original game implemented it. The [IDS stream contract](../resources/ids-symbols.md) matters for tab-separated bindings.
2. Let G be current GameTime in ticks. For an ordinary first application of instant limited timing, save the original Duration in SecondaryDelay and switch to absolute timing. Prepare D = unsigned32(G + (seconds == 0 ? 1 : seconds × 15)). This example assumes no prior duration modifiers. A duration already in absolute ticks must not be multiplied again. Delayed and permanent modes have their own preparation rules. A due duration can be marked just expired without returning at that check. See `core/Effect.h:96`, `core/Effect.cpp:181–184`, `core/EffectQueue.cpp:1169–1224`.
3. At the handler boundary, D means the actual Duration field the handler sees. Ignore Parameter1 and Parameter2. Compute remaining = unsigned32(D − G). Halve by integer division, then set end = unsigned32(G + floor(remaining / 2)). Store the effect **target** as owner. The separate Owner argument is unused. Return FX_NOT_APPLIED. Persistence of the stop comes from the game fields.
4. A subsequent call overwrites both owner and end even if it shortens the previous stop. There is only one pair on Game. The previous owner gains no permanent exemption from having owned the earlier stop.

**Worked example.** For G = 100 and an unmodified limited effect of 36 seconds, the prepared deadline is 640. The stop ends at 370. The actual interval is 270 ticks or 18 logical seconds, three BG2 rounds. At D = 641 the odd tick is discarded and the end remains 370. For a limited duration of zero, preparation adds one tick and halving gives zero. Do not apply this seconds conversion to a record with timing mode 1.

## Which updates run

GemRB `core/Game.h:229–230`, `core/Game.cpp:2137–2153,2431–2440`, `core/Map.cpp:468–501,928–932,1056–1060,1602–1621`, `core/Scriptable/Actor.cpp:6662–6687`, `core/Projectile.cpp:1303–1326`, and the tick order that runs the three map steps before the clock and the script pass after it, `core/GlobalTimer.cpp:168–184` with `core/Interface.cpp:1892–1911`.

| Query or phase        | Decision                                                                                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IsTimestopActive      | Unsigned end > GameTime. Independent of owner.                                                                                                                                                                                                                                     |
| RemainingTimestop     | Convert end − GameTime to signed int, then return the positive part. The examples use 32-bit two's complement.                                                                                                                                                                     |
| TimeStoppedFor(actor) | False with no owner, for the identical actor or when IE_DISABLETIMESTOP is nonzero — that stat is what makes an actor **immune** to every stop, not just the current one. True otherwise. The owner is immune by identity rather than by stat. No deadline comparison occurs here. |
| Current area timer    | The ordinary clock still calls fog, effects and projectile updates. RefreshEffects traversal itself has no global stop guard. Individual effects can have their own rules.                                                                                                         |
| Map script pass       | After area processing and the dialogue freeze check, clear the stored owner when the deadline is inactive. In the reverse actor queue skip actors that changed maps or are stopped. This precedes effect cleanup and helpless checks.                                              |
| Movement              | Actor::Immobile checks caster hold, held, still states and the actor-specific stop predicate; Actor::DoStep returns before moving while it is set.                                                                                                                                 |
| Projectile            | Expired returns. New performs setup and returns. Thereafter an engine freeze always returns. With only a time stop, skip ordinary projectiles but allow PTF_TIMELESS (0x4000, GemRB extension).                                                                                    |
| Presentation          | The area can be grey during a stop or EE pause. Per-actor greying consults TimeStoppedFor. A grey background cannot establish that the actor is stopped.                                                                                                                           |

The two Game predicates, the immobile limb and the map pass are pinned by the chapter tests — [Game and the handler](../../../tests/magic/time-stop.test.js), [the map pass](../../../tests/magic/time-stop.map.test.js) — which drive a real area: a stopped actor is skipped before its effect cleanup, the queue runs from its end, and a frozen pass keeps the owner past its deadline. The projectile row has its own pin, [the projectile gate](../../../tests/magic/time-stop.projectile.test.js): a `NEW` projectile is set up and leaves `NEW` before either gate, a frozen world never steps, and with only a stop running an ordinary projectile holds while a `PTF_TIMELESS` one keeps flying. The **order** of the freeze and stop gates is source-level only — both return without a side effect, so no test can tell which came first; only the `PTF_TIMELESS` exemption is observable, and that is what the pin drives. The **Presentation** row is the one arm no headless test reaches: greying is one `BlitFlags::GREY` OR-ed into the actor's draw flags inside `Map::DrawMap` (`core/Map.cpp:1056–1060`, port `Map.js`), so it needs a renderer harness, and the row's own point — that a grey area does not prove a stopped actor — is a reading of that draw path rather than an engine decision.

**Expiry sequence.** Enter the timer at GameTime 369 with end 370. The projectile pass still sees an active stop. AdvanceTime then raises GameTime to 370 — `core/GlobalTimer.cpp:168–184` runs fog, effects and projectiles first and calls `AdvanceTime(1)` after them, and `Interface::GameLoop` (`core/Interface.cpp:1892–1911`) runs the script pass once the timer returns. At that map script pass the deadline is inactive and the owner is cleared before the actor queue. A previously blocked actor can therefore act before the next ordinary projectile step. If area processing freezes scripts before cleanup (`core/Map.cpp:472`), the owner can outlive the deadline until a later eligible pass.

**Null owner.** A null owner with a future end is possible at the API boundary. GemRB `plugins/PSTOpcodes/PSTOpcodes.cpp:1147–1149` uses null with zero or 0xFFFFFFFF. The global projectile guard can be true while no actor is stopped. A null target is a different question. The actor-specific test assumes a valid target when the owner exists and differs.

### Executable boundary checks

The example uses opaque object identity for actors and a numeric disable property for the stat. This models the post-preparation handler and the later owner cleanup separately.

```js
function installStop(game, target, deadline) {
  const delta = (deadline - game.time) >>> 0;
  game.end = (game.time + Math.trunc(delta / 2)) >>> 0;
  game.owner = target;
}
function queries(game, actor) {
  return {
    active: game.end > game.time,
    remaining: Math.max(0, (game.end - game.time) | 0),
    stopped: Boolean(game.owner && actor !== game.owner && !actor.disable),
  };
}
const a = {},
  b = {},
  immune = { disable: 1 };
const game = { time: 100 };
installStop(game, a, 641);
if (game.end !== 370 || !queries(game, b).stopped) throw Error("duration");
if (queries(game, a).stopped || queries(game, immune).stopped) throw Error("exemption");
game.time = 370;
if (queries(game, b).active || !queries(game, b).stopped) throw Error("expiry order");
if (game.end <= game.time) game.owner = null;
if (queries(game, b).stopped) throw Error("owner cleanup");
game.time = 0xfffffff0;
installStop(game, a, 14);
if (game.end !== 0xffffffff || queries(game, b).remaining !== 15) throw Error("wrap");
```

### Signedness

`FXOpcodes.cpp:6442` computes the deadline in `ieDword` arithmetic: `adjDuration = (Duration − GameTime)/2 + GameTime`. The subtraction wraps at 32 bits, the halving is an unsigned shift (so `0xFFFFFFFF` becomes `0x7FFFFFFF`, not −0.5), and the add wraps again — [Game.timeStop](../../../../packages/engine/src/core/Game.js) narrows the stored end the same way. A duration below the current game time therefore installs a stop roughly 2³¹ ticks long, which is what the original does; the [JS handler](../../../../packages/engine/src/plugins/FXOpcodes/handlers.js) runs the same three 32-bit operations, `>>> 0`, `>>> 1`, `>>> 0`, in that order (**CLK-1**, fixed; the table below is pinned literal-by-literal by [the chapter test](../../../tests/magic/time-stop.test.js) against a BigInt evaluation of the C++ expression).

|          G |   D |        end | Interpretation                                  |
| ---------: | --: | ---------: | ----------------------------------------------- |
|        100 | 641 |        370 | Odd positive delta loses its last tick          |
|        100 | 100 |        100 | Deadline already inactive                       |
|        100 |  99 | 2147483747 | `0xFFFFFFFF` halves to `0x7FFFFFFF`, then wraps |
| 4294967280 |  14 | 4294967295 | A 30-tick interval crosses the wrap             |
|     100000 |  36 | 2147533666 | A timing-mode-1 record hands the raw field over |

Timing mode 1 never reaches preparation, so such a record passes its raw `Duration` straight to the handler — the BG:EE timing-1 records carry exactly that raw 36, which is why the last row is not a curiosity. These are direct handler probes: they isolate the subtraction from queue preparation and do not prove every value occurs during play. The rows, the two disagreeing queries below and the preparation step are pinned by the [executable tests](../../../tests/magic/time-stop.test.js) through the real Game and the registered descriptor.

Separately, with G = 0 and end = 0xFFFFFFFF, the global comparison is true but the signed remaining query returns zero. With G = 0xFFFFFFFE and end = 2, the comparison is false while signed remaining is four. Do not replace one predicate with the other.

## Independent evidence and edition limits

IESDP `_opcodes/op231.html:1–35` corroborates halving and replacement for BG2 and EE. It describes automatic hits without setting STATE_HELPLESS, suppression of periodic effects while durations continue, and projectile exceptions. Those claims require separate checks in the combat, effect and projectile consumers. The stop handler alone cannot prove them. IESDP `_opcodes/op231-iwd1.html:1–14` marks the classic IWD opcode empty. NearInfinity `src/org/infinity/resource/effects/Opcode231.java:19–36` treats classic IWD as unused and gives no name for BG1, IWD2 and PST. A GemRB override table does not resolve that disagreement for retail games. No equivalent runtime duration calculation was established in WeiDU.

### Reproducing the spell survey

Walk each [installation's indexed archives](../resources/resource-archives.md#reproducible-installation-observations) for resource type 0x03EE. Require BIFF type agreement and exact eight-byte signature SPL V1 followed by two spaces. For each file:

1. Read the ability table address at byte 100 (dword), count at 104 (word), feature pool address at 106 (dword), casting start index at 110 and count at 112 (words). All are little-endian. Require space for 40 bytes per ability.
2. Union the casting index range with each ability's range, using word count at ability +30 and first index at +32. Count each physical index once even if multiple abilities reference it.
3. At pool + 48 × index, require 48 available bytes. Read the opcode word, timing byte at +12 and duration dword at +14. Count 231 and group by raw timing and duration. No external EFF traversal or effect execution is implied.

GemRB `plugins/SPLImporter/SPLImporter.cpp:124–129,154–162,202–215`, `plugins/EFFImporter/EFFImporter.cpp:82–96`, `core/Effect.h:33–34`, IESDP `file_formats/ie_formats/spl_v1.htm:18–32`, NearInfinity `src/org/infinity/resource/spl/SplResource.java:383–391` and `src/org/infinity/resource/spl/Ability.java:100–101` support the indexing.

| Installation | Indexed SPL | Exact V1 signature | Files with 231 | Timing 0 durations in seconds | Timing 1 raw duration fields |
| ------------ | ----------: | -----------------: | -------------: | ----------------------------- | ---------------------------- |
| BG2 demo     |         965 |                965 |              2 | 36                            | 36                           |
| BG:EE        |        1207 |               1206 |              3 | 14, 36                        | 36                           |
| BG2:EE       |        1648 |               1648 |              7 | 8, 14, 20, 28, 36, 72         | 0                            |
| IWD:EE       |        1226 |               1225 |              5 | 14, 20, 28, 36, 72            | none                         |

Every matching file had one distinct referenced opcode 231 record. The two excluded signatures were an ITM header under an SPL index entry in BG:EE and a 03 byte at offset 3 in IWD:EE. These counts exclude loose overrides. No claim follows about which spells are learnable or whether a particular campaign casts them.

The BG2:EE row is re-derived from the installed archives by the [survey test](../../../tests/magic/time-stop.bg2ee.test.js), cell by cell. Read the timing-1 cell as the value of the raw duration field: BG2:EE has one such record and its field is zero, while `none` (IWD:EE) is the absence of a timing-1 record, not a zero.
