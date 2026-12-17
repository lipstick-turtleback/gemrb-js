# Script timers and deadline tests

[Executable tests](../../../tests/scripting/script-timers.test.js) · [Units, rolls and the profile split](../../../tests/scripting/script-timers.boundaries.test.js) · [Profile table](../../../tests/scripting/script-timers.profiles.test.js)

[Variable stores](variables.md) · [Clock advancement](../runtime/clocks.md) · [BCS dispatch](bcs-interpreter.md) · [Random draws](../runtime/random-draws.md)

A script can ask whether a numeric timer belonging to its sender expired or whether a variable holds a past timestamp. They disagree on the exact deadline. Only the numeric test consumes the result. A third mechanism, the game’s single pending timed callback, counts eligible script passes and has no script timer ID.

## Numeric timers

GemRB `core/Scriptable/Scriptable.h:248`, `core/Scriptable/Scriptable.cpp:1654–1687`, `core/GameScript/Actions.cpp:127–136`, `core/GameScript/Triggers.cpp:4064–4078`.

Maintain one map per Scriptable with unsigned 32-bit keys and values. StartTimer(id, seconds) sets the entry to unsigned32(GameTime + 15 × seconds). Replacing a timer discards even an expired but unread result. Equal IDs on distinct senders remain independent. Destruction loses the map. No GemRB importer or exporter references scriptTimers. IESDP `_data/actions/61.yml` also describes a local timer lost on save and reload. Do not copy this rule to a LOCALS variable.

Both triggers read the clock through `Scriptable::GetGameTime`'s service seam. A Scriptable built
without a game or a script runtime has no clock, and a silent 0 there makes `TimerActive` true forever
and `TimerExpired` never fire, so the port answers 0 **and** logs one diagnostic per process
(`GT48-2`, rule 12); the live boot always supplies the seam (`boot.js`, `AREImporter.js`).

| Entry before evaluation | TimerActive | TimerExpired | Entry after TimerExpired |
| ----------------------- | ----------- | ------------ | ------------------------ |
| Missing                 | false       | false        | Missing                  |
| Greater than GameTime   | true        | false        | Unchanged                |
| Equal to GameTime       | false       | true         | Removed                  |
| Less than GameTime      | false       | true         | Removed                  |

TimerActive never removes anything. When TimerExpired is evaluated, erase a due entry immediately, even if a later condition makes the whole block fail. A second test sees an absent timer. An unevaluated trigger leaves the entry alone. IESDP `scripting/triggers/bgeetriggers.htm:236–239` warns against using TimerExpired in dialogue. Keep dialogue compatibility separate from direct calls on a live sender.

**Random duration.** StartRandomTimer(id, a, b) — `core/GameScript/Actions.cpp:132–136` — calls Roll(1, b − a, b − 1) before StartTimer. For b > a, this gives [b, 2b − a − 1]. For b ≤ a it gives b − 1 with no draw. Use inputs with representable signed intermediates. At (2,5) the three results are 5, 6, 7. At (5,5) the result is 4. GemRB `core/Interface.cpp:2250–2264` and the [port handler](../../../../packages/engine/src/core/GameScript/ActionLinks.js) agree on the call. IESDP `_data/actions/369-bgee.yml` instead suggests a minimum to maximum interval. Preserve this conflict until an original execution trace settles the retail behavior.

## Variables that store deadlines

GemRB `core/GameScript/Actions.cpp:138–182`, `core/GameScript/Triggers.cpp:779–846`, `core/GameScript/GSUtils.cpp:1862–1888`. Use the usual variable scope resolution. SetGlobalTimer uses GameTime, RealSetGlobalTimer uses RealTime. Both write unsigned32(clock + seconds × 15). IESDP `appendices/timers.htm` describes the same two clocks. The variable contains no clock tag. Reading it with the other family compares the same bits against a different clock. After a rest this can change the answer by hours. No deadline reader clears a variable.

For valid scope, let D be the value read, including zero on a missing name. G and R are the two clocks. Invalid scope fails the six comparisons.

| Test       | Game-time condition                      | Real-time condition |
| ---------- | ---------------------------------------- | ------------------- |
| Exact      | D = G                                    | D ≠ 0 and D = R     |
| Expired    | D < G and (D ≠ 0 or ZERO_TIMER_IS_VALID) | D ≠ 0 and D < R     |
| NotExpired | D ≠ 0 and D > G                          | D ≠ 0 and D > R     |

**Profile split.** Three profiles set `ZeroTimerIsValid`: iwd (`unhardcoded/iwd/gemrb.ini:160`), how (`unhardcoded/how/gemrb.ini:160`) and iwd2 (`unhardcoded/iwd2/gemrb.ini:160`). Row 71 of the [feature matrix](../runtime/game-features.md) records the iwd and how columns only — that table has no iwd2 column (bg1, bg2, iwd, how, bgee, bg2ee, iwdee) — so IWD2's `1` rests on its ini alone. It is clear for bg1 (`unhardcoded/bg1/gemrb.ini:159`), bg2 (`unhardcoded/bg2/gemrb.ini:160`), bgee (`unhardcoded/bgee/gemrb.ini:160`), bg2ee (`unhardcoded/bg2ee/gemrb.ini:160`), pst (`unhardcoded/pst/gemrb.ini:157`) and the port’s iwdee profile. The enum comment (`includes/globals.h:110`, “how, not bg2, other unknown”) marks `how` as set and calls every other profile unknown, iwd included; the shipped ini table is the authority. The [profile test](../../../tests/scripting/script-timers.profiles.test.js) reads all eight rows and the comment. At G = 1 an absent GLOBAL name therefore satisfies GlobalTimerExpired in the three IWD profiles. At G = 0 the strict less-than test still fails. IESDP `scripting/triggers/totltriggers.htm:208–215` describes unset expiry and `bg1triggers.htm:204–211`, `bg2triggers.htm:209–216` and `bgeetriggers.htm:443–460` require a timer that has run. The tick-zero boundary comes from GemRB.

At a nonzero exact deadline neither Expired nor NotExpired succeeds. A jump across that tick can skip Exact entirely. Compare unsigned words directly. From G = 0xfffffff8, one second produces D = 7. The result is already past according to the numerical comparison. At G = 0 after wrap it becomes future again if the variable survived.

- GlobalTimerStarted checks literal name presence in current area, sender, enabled Kaputz store, game globals, then the named loaded area. A zero value counts. A name in another store can satisfy the test. The first lookup assumes a current area.
- SetGlobalTimerOnce writes only if the previous read returns zero. An expired nonzero value still prevents a write.
- SetGlobalTimerRandom sorts the two seconds arguments. For representable width w = high − low + 1, use low + (RandomNumValue modulo w). There is no new roll. With shared value 17 and arguments (5,2) this gives 3 seconds. Equal endpoints select that endpoint.

## The party-AI narrowing's game seam (r2113)

`Scriptable::ExecuteScript` narrows an in-party actor to the override script when
`!(game->ControlStatus & CS_PARTY_AI)` (`core/Scriptable/Scriptable.cpp:337`). The
port reaches that through an injected `game`, and with the seam missing it ran **all
eight** slots — measured 96 slot evaluations against the oracle's 12 — a fail-open
path no live boot takes (`boot.js` installs the game services). It now logs the skip
once per actor instead of staying silent (rule 12; `AI23-F2`), and the port keeps its
documented r1707 deviation of releasing a self-cleared (`dead`) script's slot, which
upstream re-evaluates on all twelve stride ticks of a 200-tick run (`AI23-F1`,
[decisions](../../decisions.md)). [Pins](../../../../packages/engine/test/r2113-round23-pins.test.js)

## Binding evidence

Read the indexed ACTION.IDS and TRIGGER.IDS through the [archive reader](../resources/resource-archives.md) and [IDS decoder](../resources/ids-symbols.md), before loose overrides. Match the names before the opening parenthesis, ignoring case. Action IDs below are decimal, triggers hexadecimal with the condition bit retained.

| Name in order                                  | BG2 demo         | BG:EE, BG2:EE and IWD:EE |
| ---------------------------------------------- | ---------------- | ------------------------ |
| StartTimer, SetGlobalTimer, RealSetGlobalTimer | 61, 115, 268     | 61, 115, 268             |
| StartRandomTimer, SetGlobalTimerRandom         | Absent           | 369, 377                 |
| TimerExpired                                   | 0022             | 0022                     |
| GlobalTimerExact, Expired, NotExpired          | 403F, 4040, 4041 | 403F, 4040, 4041         |
| RealGlobalTimerExact, Expired, NotExpired      | 40B5, 40B6, 40B7 | 40B5, 40B6, 40B7         |

IESDP `scripting/triggers/totltriggers.htm:479` assigns 0x40B5 to TotalItemCnt, where `bg2triggers.htm:563` and `bgeetriggers.htm:1189` use RealGlobalTimerExact. A trigger table cached under the wrong game can turn an inventory query into a clock check.

None of these four indexed pairs names TimerActive, GlobalTimerStarted or SetGlobalTimerOnce. IESDP `scripting/triggers/totltriggers.htm:405` lists TimerActive at 0x4097 and `_data/actions/232-iwd1.yml` lists StartRandomTimer at 232 for classic Icewind Dale. Load the profile’s symbols before deciding which registered handlers scripts can reach.

NearInfinity `src/org/infinity/resource/bcs/ScriptInfo.java:56,106,131` and WeiDU `src/bcs.ml:638–645` identify paired string arguments for actions 115, 268 and the BG2-style 377. These support the encoded variable convention. They provide no execution evidence about deadline equality or random distributions.

## Conformance checks

At G = 100 start both timer kinds for two seconds. At 129 both are pending. At 130 only the numeric expiry succeeds, once. At 131 the variable comparison succeeds repeatedly. This example accepts null for an invalid scope and zero for a missing name in a valid scope. The caller supplies unsigned words. The three result flags are Exact, Expired and NotExpired in order.

```js
function readDeadline(d, now, real, allowZero) {
  if (d === null) return [false, false, false];
  return [
    (!real || d !== 0) && d === now,
    (d !== 0 || (!real && allowZero)) && d < now,
    d !== 0 && d > now,
  ];
}
function consume(entries, id, now) {
  if (!entries.has(id) || entries.get(id) > now) return false;
  entries.delete(id);
  return true;
}
const entries = new Map([[7, 130]]);
const checks = [129, 130, 130, 131, 131].map((t) => {
  const values = [consume(entries, 7, t), ...readDeadline(130, t, false, false)];
  return values.map(Number).join("");
});
if (checks.join("/") !== "0001/1100/0100/0010/0010") throw Error("expiry");
```

For a reload check, reconstruct a fresh sender and restore a global deadline of 130. At 131 the numeric test must fail on the fresh sender. The global test succeeds if the restored GameTime is 131. For an actual [GAM round trip](../runtime/clocks.md#save-and-load), saving at 131 restores 120 instead. Re-evaluate the global condition at the restored time.
