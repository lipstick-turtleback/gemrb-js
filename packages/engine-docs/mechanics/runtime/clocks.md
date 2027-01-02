# Clock units, frame scheduling and replay

[Executable tests](../../test/runtime/clocks.test.js) · [Fade alpha](../../test/runtime/clocks.fade.test.js) · [Clock census](../../test/runtime/clocks.consumers.test.js) · [Specification](../index.md) · [Pause controls](pause.md) · [Script pass](tick-loop.md#4-script-pass-gameupdatescripts-gamecpp16031676) · [Time Stop](../magic/time-stop.md) · [Script timers](../scripting/script-timers.md) · [Random draws](random-draws.md)

A displayed frame, an accepted host update, an advance of GameTime and a script pass are separate events. In particular a late frame can move the camera several steps while advancing the world once. The first call can run scripts with zero elapsed game ticks.

## State and conversion boundaries

GemRB `includes/globals.h:160`, `core/Interface.h:101–119`, `core/Game.h:253–254`, `core/GlobalTimer.h:16–34`, `core/Scriptable/Scriptable.h:278–285` and `core/Scriptable/Scriptable.cpp:161–185`.

| State                  | Owner and initial value                       | Unit and use                                                                                                       |
| ---------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| time, lastGameUpdate   | Main loop, first sample and zero respectively | Host milliseconds, tick_t is unsigned long. Use the width of the reference platform.                               |
| startTime              | GlobalTimer, zero                             | Independent millisecond baseline. Zero also selects initialization.                                                |
| GameTime               | Game, initially zero                          | Atomic unsigned 32-bit simulation ticks. Fifteen per logical second. AdvanceTime adds modulo 2³².                  |
| RealTime               | Game, initially zero                          | Unsigned 32-bit count of eligible timer visits, including eligible paused visits. It is not a wall-clock duration. |
| Ticks, AdjustedTicks   | Each Scriptable, initially zero               | Unsigned 32-bit local counters. Update increments both before cooldowns, scripting and actions.                    |
| ScriptTicks, IdleTicks | Each Scriptable, initially zero               | Local scripting and idle accounting. They can diverge from GameTime.                                               |
| Frame timer list       | Interface                                     | Call running timers with the previous frame sample. Remove stopped timers during traversal.                        |
| Pending timed event    | Game                                          | One handler and one countdown evaluated after area scripts and path scheduler synchronization.                     |

### Ruleset time

Read gametime.2da column DURATION using the named rows in the table. Failure to load the table causes startup failure in GemRB: `ReadGameTimeTable` returns false (`Interface.cpp:899–901`) and `Interface::Init` throws on that false (`:619–623`). The [JS boot path](../../../engine/src/boot.js) lines 2998–3012 warns and substitutes the vendored BG2 time structure (**CLK-4**: a deliberate deviation, recorded in [`decisions.md`](../../../../docs/engine/decisions.md) on 2026-12-14 — upstream's message is `Failed to read game time table...`. A PST or IWD profile therefore runs BG2's numbers — PST's 5-second round is **75** ticks — and the substitution is logged as a warning; only a mounted `gametime.2da` makes the profile numbers right.). An existing malformed table with zero ROUND_SECONDS would reach division by zero in C++. The fallback for absence does not define malformed-table behavior.

| Profile source    | ROUND_SECONDS | TURN_SECONDS | Round ticks | Rounds per turn | ATTACK_ROUND | FADE_RESET | FADE_DEFAULT |
| ----------------- | ------------: | -----------: | ----------: | --------------: | -----------: | ---------: | -----------: |
| bg1               |             6 |           60 |          90 |              10 |          100 |         75 |           20 |
| bg2, bgee, bg2ee  |             6 |           60 |          90 |              10 |          100 |        150 |           20 |
| iwd, how          |             7 |           70 |         105 |              10 |          100 |         75 |           20 |
| iwdee in GemRB.js |             6 |           60 |          90 |              10 |          100 |        150 |           20 |
| iwd2              |             7 |           70 |         105 |              10 |          100 |         75 |           20 |
| pst               |             5 |           50 |          75 |              10 |           50 |         75 |           20 |

The sources are GemRB `unhardcoded/<type>/gametime.2da` and the [port's iwdee composition](../../../engine/src/data/unhardcoded/iwdee.js), where bg2ee replaces the overlapping file. These are inputs to the loader, subject to [mount priority](../resources/resource-search.md). No raw KEY in the four sampled installations listed a GAMETIME.2DA. ATTACK_ROUND is copied directly. Never derive it from round ticks. For instance an IWD combat calculation can use an attack-round value of 100 alongside a spell round of 105.

**Measured across the eight directories GemRB ships** (`unhardcoded/<type>/gametime.2da`, rows
ROUND_SECONDS/TURN_SECONDS/ATTACK_ROUND/FADE_RESET, FADE_DEFAULT 20 everywhere): `6/60/100/75`
for `bg1`, `6/60/100/150` for `bg2`, `bg2ee` and `bgee`, `7/70/100/75` for `how`, `iwd` and
`iwd2`, `5/50/50/75` for `pst`. `rounds_per_turn` is **ten in every one** — 60/6, 70/7 and
50/5 — so that field never separates the games; only `round_size` (90, 105, 75 ticks) and
`attack_round_size` (100, 100, 50) do. A reader who divides TURN_SECONDS by the round _size_
gets no usable number: the oracle divides TURN_SECONDS by ROUND_SECONDS (`Interface.cpp:906`).
The port vendors all eight upstream packs plus the `iwdee` composition (bg2ee's rows win, so
IWD:EE answers `6/60/100/150`); `how` joined them in UNHARDCODED-HOW-1, so a HoW install now reads
`7/70/100/75` — 105-tick rounds and a 75-tick fade — where it ran on the BG2 fallback above
before. Every upstream `unhardcoded/<type>` directory is keyed, so the CLK-4 substitution is
reachable only for a game id upstream does not ship. [The census
test](../../test/runtime/clocks.consumers.test.js) asserts the three configurations, the
hardcoded hour row, and that all nine maps carry the table — how's own, not iwd's.

GemRB derives round ticks by multiplying ROUND_SECONDS by 15 and rounds per turn by
unsigned integer division of TURN_SECONDS by ROUND_SECONDS (`core/Interface.cpp:896–917`,
`ReadGameTimeTable`); a table that cannot be loaded is a startup exception
(`Interface.cpp:619–623`). Independently, an hour is 300 logical seconds = 4500 ticks. A day is 24 hours = 7200 seconds = 108000 ticks. GetHour(t) = floor((floor(t / 15) mod 7200) / 300). The transition from 4499 to 4500 enters hour 1. The transition from 107999 to 108000 returns to hour 0.

Ticks2Ms(t) evaluates unsigned 32-bit t × 1000 **before** division by 15. For 1 tick it yields 66, for 15 ticks 1000. At t = 4294968 the product wraps to 704 and the quotient is 46. The [port](../../../engine/src/core/Core.js) carries the same width: the product is `Math.imul(ticks, 1000) >>> 0` and the quotient is truncated, so 4294968 answers 46 (**CLK-3**, fixed 2026-12-14; the [clock test](../../test/runtime/clocks.test.js) pins the six-row vector, and a Number product answers 286331200 and fails it). Do not construct long timestamps by summing individually truncated millisecond conversions.

### Who reads the clock

The five fields are not interchangeable, and two of them govern adjacent parts of one attack:

| Reader                               | Field                         | GemRB                                       | Port                    |
| ------------------------------------ | ----------------------------- | ------------------------------------------- | ----------------------- |
| Effect durations counted in rounds   | round_size                    | `Game.cpp:1996`                             | `Game.js:1061`          |
| Attack initiative, the first delta   | attack_round_size             | `Actor.cpp:7505`                            | `Actor.js:8748`         |
| The basic delta after each swing     | round_size / attacksperround  | `Actor.cpp:7525`                            | `Actor.js:8766–8768`    |
| Turn undead duration                 | turn_sec                      | `Actor.cpp:9735,9738`, `FXOpcodes.cpp:1986` | `Actor.js:8598,8608`    |
| Day/night hour for light and tint    | GetHour over hour_size        | `Game.cpp:2291,2327`                        | `Game.js:867,1519,1539` |
| Clock readout, day and hour counters | hour_size                     | `Game.cpp:2480`                             | `Game.js:709`           |
| Rest rewinds eight hours             | hour_size                     | `Game.cpp:1988`                             | `Game.js:1097`          |
| Party banter gate                    | GameTime % banttimg FREQUENCY | `Game.cpp:2597`                             | `Game.js:1948`          |
| Area comment gate                    | GameTime % 600                | `Game.cpp:2634`                             | `Game.js:1816`          |
| Boredom timeout                      | round_size                    | `Game.cpp:2555–2556,2576`                   | `Game.js:1840–1869`     |

Crossing an hour boundary is not silent. `Game::AdvanceTime` compares `GameTime / hour_size`
before and after the add and, on a change, re-rolls weather, refreshes the clock display,
runs `inventory.CheckExpiry(hours2)` for every actor on the current map and, when exactly one
side of the pair is daylight, changes the song (`Game.cpp:1437–1459`). A jump of at least an
hour then resets party comment timers, regenerates by Constitution, and — on a day/night area
— switches the tileset and may play the day/night transition movie (`:1462–1518`; port
`Game.js:1136–1143` for the hour-crossing effects and `:1168–1171` for the tileset
change). Anything that advances GameTime by an hour also advances those effects.

`IsDay` (`Game.js:866–869` ↔ `Game.cpp:2325–2333`) is hour 6..20 inclusive, and
upstream's `GetGlobalTint` (`Game.cpp:2281–2308`) bins `<2 || >22` as night and `>20 || <4` as dusk. The port keeps
those bins for hiding (`getStealthTint`) and lets the picture fade instead
([lighting](../presentation/lighting.md)). `GameControl.cpp` has **no** hour logic at all — its only clock
statement is the `t` debug key's `AdvanceTime(hour_size)` (`GameControl.cpp:1060`).

### Save and load

In the [GAM header](../persistence/save-files.md), offset 8 holds floor(GameTime / 15) as a little-endian dword. Loading multiplies by 15 with unsigned 32-bit narrowing. A save at 4501 reloads at 4500. An exact boundary such as 31500 survives. The non-PST path reads and writes RealTime at 0x74 directly. Do not apply the GameTime scale to it or to the independently serialized journal timestamp.

GemRB `plugins/GAMImporter/GAMImporter.cpp:83–85,126–144,558,685,776,833` and the [JS codec](../../../engine/src/plugins/GAMImporter/GAMImporter.js) agree on this conversion. IESDP `file_formats/ie_formats/gam_v1.1.htm:64–66` and `gam_v2.0.htm:64–66,249–251` give 300 saved units per hour. V2.0 labels the second clock in real seconds. NearInfinity `src/org/infinity/resource/gam/GamResource.java:60,93,269,352` labels it ticks. GemRB's increment and direct write support the tick interpretation for this runtime. WeiDU `src/tpaction.ml:650–673` distinguishes patching the archived game from saved games. It does not settle the clock units.

Read the raw BALDUR.GAM entries through [KEY and BIFF](../resources/resource-archives.md#reproducible-installation-observations). The BG2 demo V2.0 begins at saved second 0. BG:EE V1.1, BG2:EE V2.0 and IWD:EE V2.0 each begin at 2100, which loads as 31500 ticks or 07:00. All four have zero at 0x74. These are initial resources, not post-boot measurements or a rule to add seven hours on every load.

## Two time checks per frame

GemRB `core/Interface.cpp:476–479,1025–1081,1897–1918,2471–2479`, `core/GlobalTimer.cpp:17–36,108–192`.

1. Read Maximum Frame Rate from the dictionary, default 30. Calculate R = floor(value / 2) then I = floor(1000 / R) milliseconds. At 30 and 31, R = 15 and I = 66. At 60, I = 33. The logical conversion constant stays 15. CapFPS controls presentation separately. These formulas require R positive and I positive. Zero divisors have no portable result. The port logs a nonpositive rate.
2. On each host iteration sweep timers, drain pending quit and script change flags until clear or kill, then handle event flags and GUI behavior when a GameControl exists. Sample current milliseconds. Only when time − lastGameUpdate ≥ I, call GameLoop once, advance the global color cycle and assign lastGameUpdate = time. Draw windows every iteration. There is no loop to catch up missed world ticks. The JS [mainLoopFrame](../../../engine/src/core/Interface.js) returns this outer eligibility result. It also has a draw-only path while an asynchronous load is pending.
3. GameLoop enables updates only with a game control and the [freeze bit](pause.md) clear. GSUpdate calls GlobalTimer.Update when enabled. Otherwise call Freeze and return false. If game, control and selection exist, call ChangeMap on the first selected PC after the timer, even if the timer returned false. Run Game::UpdateScripts only for a live game and a true GSUpdate result.
4. The timer takes its own millisecond sample T. Update first handles startTime = 0 or absent control by setting startTime = T and returning true without viewport work or clock increments. With a control, initialize a zero lastFadeDuration from fade_default. Freeze goes straight to the viewport check, including at a zero baseline.
5. For viewport work, if T − startTime < I, stop with no changes to the baseline or world. Otherwise compute count = floor((T − startTime) / I), narrowed to a dword in GemRB. Run DoStep(count) then DoFadeStep(count). Only viewport and fade receive the elapsed count.
6. Apply the first matching outcome below. The table assumes T is nonzero. On the Update path, increments and AdvanceTime are guarded by T != 0. Freeze increments RealTime whenever the viewport check passed and a game exists.

| After viewport work                               | Map work before scripts                                                    | GameTime |   RealTime | Baseline in GemRB | GSUpdate |
| ------------------------------------------------- | -------------------------------------------------------------------------- | -------: | ---------: | ----------------- | -------- |
| Freeze                                            | None                                                                       |        0 | +1 if game | T                 | false    |
| Update without game or current map                | None                                                                       |        0 |          0 | T                 | true     |
| Still fading or shaking                           | Fog if fadeToCounter is zero. Projectiles only if shakeCounter is nonzero. |        0 |         +1 | T                 | false    |
| In dialogue with DF_FREEZE_SCRIPTS at inner check | None                                                                       |        0 |         +1 | T                 | true     |
| Ordinary update                                   | Current map fog, effects, projectiles in order                             |       +1 |         +1 | T                 | true     |

The dialogue row describes a direct Update call or a changed flag. A stable freeze bit at GameLoop entry takes the earlier Freeze path. Ordinary dialogue with the bit clear permits world updates. Likewise cutscene mode alone is insufficient to infer the flag. RealTime does not advance on every rendered frame.

**The timer reads the live struct, not a snapshot (CLK12-1, r2102).** `GlobalTimer::UpdateViewport`
divides by `core->Time.ticksPerSec` (`core/GlobalTimer.cpp:111`), the **same** member
`ApplyMaximumFrameRate` writes (`core/Interface.cpp:473–478`). The port's boot passed
`defaultTicksPerSec` — the constant 15 — into the timer while the frame gate in the same loop read
the live `TimeStruct`, so a "Maximum Frame Rate" above 30 released `GameLoop` faster than the clock
ticked: 60 gave 15 ticks/s instead of 30, 45 gave 15 instead of 22, and a 90-tick round took 6 s of
wall clock instead of 3 (an 8-hour rest 40 min instead of 20). The boot now hands the `TimeStruct`
itself, which is why every clock test that hard-codes `ticksPerSec: 15` never saw it. Pinned by
`r2102-round12-pins.test.js`.

**RealTime's width (CLK-2).** GemRB increments an `ieDword` (`Game.h:254`), so `0xFFFFFFFF + 1` wraps to zero. All three increment sites — `GlobalTimer.cpp:30,161,187`, the freeze path and the two frame paths — narrow with `(realTime + 1) >>> 0`, so a script sees upstream's value at the wrap (**CLK-2**, fixed 2026-12-14; the [clock test](../../test/runtime/clocks.test.js) drives `0xffffffff` through the freeze path and expects 0). Two readers matter for what the wrap does to the game: `VariableLinks` already masks the counter when it answers a real-time timer trigger (`core/GameScript/VariableLinks.js:41`), and the fresh-out-of-chargen Constitution window (`Actor.js:4207`, `RealTime < 1000`) re-opens after the wrap — as it does upstream, where the same comparison reads the same field.

**Order within an ordinary update.** Visit actors backwards for RefreshEffects. Visit projectiles forward, call Update and remove expired entries. Then advance GameTime by one. Try party banter, check area comments only if banter returned false, then check boredom. Increment RealTime. The later [script pass](tick-loop.md#4-script-pass-gameupdatescripts-gamecpp16031676) runs the Game object's Update, drains paths and iterates loaded maps. This distinction between the current map and resident maps follows `core/Map.cpp:1584–1603` and `core/Game.cpp:1603–1620`.

**Timed callbacks.** SetTimedEvent replaces the pending handler and counter unless the existing handler was marked to keep. Death windows use this protection. The engine clears the protection immediately before calling the handler. During the post-map event check, a zero counter invokes the handler and then clears it. Decrement the counter even on the firing pass. Thus count 2 needs three eligible visits, seeing 2, 1, 0. Paused frames do not count. A handler that installs another timed callback in its own invocation can have that replacement cleared on return. See `core/Game.cpp:1653–1659` (the countdown) and `:1678–1693` (`SetTimedEvent`) and
[rest entry points](../world/party-rest.md#entry-points).

## Viewport, fades and shake

GemRB `core/GlobalTimer.cpp:33–119,203–280`. Use the post-step counters to decide whether the world is blocked. A final step completing a fade allows a world tick on that same call.

- For a centered pan subtract half the viewport width and height from the destination. A repeated goal returns without changing speed. Zero speed moves immediately. Otherwise the step budget is count × speed. Snap when distance ≤ budget. Else interpolate each coordinate from current to goal by budget / distance using float arithmetic and truncate toward zero. A failed bounded move replaces the goal with the actual origin.
- Shake takes absolute x and y amplitudes and starts the counter at max(0, requested count + 1). If there is no goal, initialize it at the viewport origin with speed 1000. After the ordinary pan subtract count, flooring at zero. Only while still positive request [RandomPoint](random-draws.md#interval-and-dice-api) in the two inclusive symmetric intervals, x first. Apply the offset using the unlocked viewport move. Capture the resulting viewport.
- SetFadeToColor uses a nonzero duration as the remembered value and reuses the last value on zero. Set both remaining and maximum, reset the reverse fade, initialize fallback from FADE_RESET and store the divisor. SetFadeFromColor uses the same duration memory, clears fallback, starts the reverse counter at zero and stores its maximum and divisor.
- On a fade step, decrement a positive fallback once per call. Reaching zero clears alpha and ends this fade step. During an active fade-to, increment a still-positive fallback back by one. If count exceeds remaining, set remaining to zero and divisor to one. Otherwise subtract count. Equality therefore preserves the divisor. Alpha is 255 × (maximum − remaining) / maximum / divisor, truncated for an ordinary in-range channel.
- On a reverse fade, increase the counter by count while below its maximum. The source's overshoot check in this arm examines the **fade-to** counter. A reverse counter can therefore overshoot and still block the world. Above maximum, subtract count and clamp a crossing back to maximum with divisor one. Do not assume a portable alpha for an out-of-range conversion. IsFading tests nonzero fade-to remaining or unequal reverse counter and maximum. The fallback alone does not block scripts.

## Reproducible timer traces

Call GameLoop directly with a live game, current map, empty selection, 15 ticks per second and both clocks initially zero. Use the same sample for each callback within a row. This isolates the inner check. In a full host run the outer check can suppress calls such as 165 below.

| T in ms | Input                            | GSUpdate | GameTime | RealTime | startTime | Fade-to remaining |
| ------: | -------------------------------- | -------- | -------: | -------: | --------: | ----------------: |
|     100 | Fresh timer                      | true     |        0 |        0 |       100 |                 0 |
|     165 | Normal                           | false    |        0 |        0 |       100 |                 0 |
|     166 | Normal                           | true     |        1 |        1 |       166 |                 0 |
|     364 | Three intervals elapsed          | true     |        2 |        2 |       364 |                 0 |
|     430 | Freeze bit                       | false    |        2 |        3 |       430 |                 0 |
|     496 | Dialogue and freeze bit          | false    |        2 |        4 |       496 |                 0 |
|     562 | Dialogue only                    | true     |        3 |        5 |       562 |                 0 |
|     628 | SetFadeToColor(4, 1) before call | false    |        3 |        6 |       628 |                 3 |
|     694 | Still fading                     | false    |        3 |        7 |       694 |                 2 |
|     760 | Still fading                     | false    |        3 |        8 |       760 |                 1 |
|     826 | Fade completes                   | true     |        4 |        9 |       826 |                 0 |

Each step of the fade counts one tick (FADETIME-1, upstream `ab58a6bd9`). Until December 2026 a blocked call kept the old baseline, so every frame counted all ticks since the fade began again: 30 ticks, two seconds, were over in half a second. The [port timer](../../../engine/src/core/GlobalTimer.js) matched these rows. On completion, and while fading, the port deliberately keeps the subinterval remainder. From startTime 100 with T = 187 it stores 166, whereas GemRB stores 187. At 232 a direct port update can pass and GemRB's cannot. Through the outer loop, lastGameUpdate 187 still excludes 232. The JS RealTime increment narrows with `(realTime + 1) >>> 0`, so `0xFFFFFFFF` increments to 0 exactly as the C++ `ieDword` does (CLK-2, pinned by the clock test).

[`clocks.test.js`](../../test/runtime/clocks.test.js) drives the real `GlobalTimer`
with an injected millisecond sample, a live game and a current map, and asserts this
table row by row (`GSUpdate`, `GameTime`, `RealTime`, `startTime`, `fadeToCounter`); it
also pins the `GetHour` boundaries, `Ticks2Ms`'s 32-bit wrap (`Math.imul`), the gametime.2da
derivation read from GemRB's own vendored `bg2`/`pst` tables, and the outer
`mainLoopFrame` gate (one `>=` comparison per frame, no catch-up loop).

[`clocks.fade.test.js`](../../test/runtime/clocks.fade.test.js) pins the alpha those
steps hand to the drawing seam, with the step count passed in instead of sampled: the
`255 × (max − remaining) / max / factor` ramp truncated at every step (GlobalTimer.cpp:224
assigns the `double` to an `unsigned char`, RGBAColor.h:15), the divisor read as a
_target-opacity_ limit rather than a speed — a factor of 2 ends a 20-tick fade-to at 127
(`fadeToFactor` is a "divisor to limit maximum target opacity by", GlobalTimer.h:24) — the
`count == remaining` case that keeps the divisor while an overshoot resets it to 1
(:217–222), the `FADE_RESET` fallback that is incremented back for as long as the ramp runs
and clears alpha only after it ends (:196–206), and the reverse ramp, whose up-arm clamp
tests `fadeToCounter` and is therefore dead in the arm that always runs with it at zero
(:218–232).

What is left unpinned is the mapping above it: how many ticks one millisecond gap buys, and
hence the alpha at a given wall-clock instant, comes from the driver's sample
(`GlobalTimer.cpp:116` divides it by the tick interval into the `count` that `DoFadeStep`
receives). Out of range — a reverse ramp overshot by a multi-tick `count` — the port stores
the signed value in `fadeColor.a`, while upstream converts the `double` to an `unsigned
char`, a conversion C++ leaves undefined; the SDL seam's `a & 0xff`
(`packages/sdl/src/SDL_render.js:496`) is what turns −153 into 103, so there is no portable
law to pin there, only the port's own.

### Executable clock model

This model covers a live current area, nonzero increasing millisecond samples and a single fade-to with no fallback expiry or shake. It returns the script gate. Pass true for keepRemainder to exercise the port's normal completion. RealTime below uses GemRB's width.

```js
function visit(s, t, frozen, keepRemainder = false) {
  const interval = Math.trunc(1000 / s.rate);
  if (!frozen && s.start === 0) {
    s.start = t;
    return true;
  }
  const elapsed = t - s.start;
  if (elapsed < interval) return false;
  s.fade = Math.max(0, s.fade - Math.trunc(elapsed / interval));
  s.real = (s.real + 1) >>> 0;
  if (frozen) {
    s.start = t;
    return false;
  }
  s.start = keepRemainder ? t - (elapsed % interval) : t;
  if (s.fade) return false;
  s.world = (s.world + 1) >>> 0;
  return true;
}
const s = { start: 0, rate: 15, fade: 0, world: 0, real: 0 };
const gates = [100, 165, 166, 364, 430, 496, 562, 628, 694, 760, 826].map((t) => {
  if (t === 628) s.fade = 4;
  return Number(visit(s, t, t === 430 || t === 496));
});
if (gates.join("") !== "10110010001" || s.world !== 4 || s.real !== 9) throw Error("clock");
```

See [time and schedule tests](../../../engine/test/r1615-timestruct-schedule.test.js), [viewport snapshots](../../../engine/test/globaltimer-viewport-aliasing.test.js) and [timer wrap tests](../../../engine/test/r1373-iedword-timer-wrap.test.js).

## The `DayNight` action computes in `int`, and tileset flips belong to the importer (r2115)

`GameScript::DayNight` (`Actions.cpp:5533–5540`) reads

```text
int delta = int0Parameter * Time.hour_size - GameTime % day_size;
if (delta < 0) delta += day_size;
AdvanceTime(delta, false);
```

so the product is an `unsigned int`, the difference narrows to a signed `int` **before** the `< 0` test,
and `AdvanceTime(unsigned int)` converts that `int` straight back to the ieDword it adds
(`Game.cpp:1433`). Exact JS arithmetic agrees for every hour parameter `0..23` (216 measured cases) and
for `|param| ≤ 477 218`, then diverges: the first product above `2^31` is `477 219 * 4500`, and the port
booked 2 147 485 500 ticks where the oracle ends at 2 147 593 500 — one `day_size` apart (`CLK25-01`). The
port now writes `(Math.imul(int0Parameter, hourSize) - (GameTime % daySize)) | 0`.

`Map::ChangeMap` assigns `DayNight` **only** inside its night-failure fallback (`Map.cpp:3449–3457`); on
the success path the importer sets it (`AREImporter.cpp:404`). The port assigned it unconditionally, so a
failed **day** tileset load still flipped the flag — and the flag is exactly what the
`(DayNight == day_or_night) && GetTileMap()` early-out tests, so the next call would skip a load that never
happened (`CLK25-02`).

`SCHEDULE_MASK` (`includes/globals.h:158`) now has one home, `scheduleMask` in
`packages/engine/src/core/Core.js`; `AmbientMgr` used to inline the same expression (`CLK25-04`). The mask
carries the half-hour offset, so `GameTime 0` sits in **hour 4** (bit 16), not hour 0.

Two proprietary-looking quirks stay as they are, recorded so a later round does not "fix" them: the
journal's date divides game time by 4500 and calls the quotient hours (`GUIJRNL.py:108–111`) while the
clock dial divides by 300 seconds (`Clock.py:48`), and the rest-message suppressor stores a tick count in
a _seconds_ field, so `PrepareDuration` multiplies it again and the effect lives 90 s rather than 6 s
(`Game.cpp:1872–1884,1996`). Both are reproduced verbatim.
