# Design decision log

Append-only history — **never rewrite existing entries.** New entries are
appended at the **end** (newest last); the top of the file holds an older
newest-first block kept as-is. Short entries: the decision, why, and the
authority (GemRB source or measured data). Deep behavioral detail belongs in
[`specs/`](../../../../packages/engine-docs/mechanics/index.md); this file records _why we chose_ a porting approach.

---

## 2026-11-09 — Timer/state/status trigger batch (round 58)

Census-driven pick: a probe over the demo KEY counted **2725 `.bcs`
files (0 parse failures), 187 action opcodes / 30108 uses (149 unimplemented /
8538 = 28.4 %), 117 trigger opcodes / 27678 uses (93 unimplemented / 8262 =
29.9 %)**, so the batch took the highest-usage opcodes whose object/clock
models already exist: actions `SetGlobalTimer` (213), `StartTimer` (20),
`StartCombatCounter` (2 — upstream ignores its parameter and just plays the
area battle song, `Actions.cpp:1914–1919`; logged no-op without audio), and
triggers `StateCheck` (720), `GlobalTimerExpired` (362), `HPPercentLT/GT/EQ`
(350), `AreaCheck` (309), `CombatCounter` family (224), `Exists` (141),
`GlobalTimerNotExpired` (49), `TimerExpired` (15), `NotStateCheck` (3). Laws
and the deferred list (HaveSpell→spellbook, Clicked→host, door/container
family, LeaveAreaLUA→worldmap, Real*-timers→`RealTime` clock) are in
`mechanics/scripting/bcs-interpreter.md` §9. The quirky limbs got dedicated tests: both
global-timer arms strict with zero/missing invalid on both, `TimerExpired`
`<=` + one-shot erase, `NotStateCheck` = `stat & ~mask` (not negated
`StateCheck`), integer HP-percent with zero guards, unsigned `CombatCounter`
wraps. Alongside, a **law correction**: `GetScriptableFromObject` defaults
the _empty_ operand to the sender but a named-but-unresolvable object is
NULL and every O: trigger returns false — the pre-existing
`resolveObject(...) ?? owner` fallback in `HPEQ/GT/LT` and
`NumTimesTalkedTo` family silently answered "sender" instead; now one shared
`resolveTarget` helper encodes the distinction (the HPEQ family's own comment
already claimed the right law — the code now matches it).
(Sim suite +11 unit +15 real-disc asserts.)

## 2026-11-09 — Script engine batch + sim-wide logging overhaul (round 57)

Two lands in one round.

**Script engine.** Actions `Wait`/`SmallWait` (0x3F/0x53), `MoveToPoint`/
`MoveToPointNoInterrupt` (0x17/0xCF), `Attack` (0x3), `Dialogue`/
`StartDialogueNoSet` (0x8/0xC6), `SetInterrupt` (0x56) and the
`NumTimesTalkedTo`/GT/LT triggers (0x39–0x3b, disc TRIGGERS.ids) landed,
plus the automatic-banter `beginConversation` hook; `See` (0x1c) keeps its
default-owner resolution law (no LOS/distance model yet) and `Near` stays
unported — the contact-distance metric is an _action_ law (`Attack`'s
walk-or-swing limb, `Actions.cpp:5295`). Two findings became laws (full
text: `mechanics/scripting/bcs-interpreter.md` §8): `Wait` durations live in **int0**
(`Actions.cpp:1079`; the text-dump layout at `ParseBCS.cpp:241` puts int0
first, which is how the bug hid — our sim had read int1 and two fixtures
were pinned to the wrong slot, both corrected), and the **same-cell stop
limb** of `Movable::WalkTo` (`Movable.cpp:783`, limb at `:838–843`): a
destination in the actor's own searchmap cell clears path _and_
`Destination` and releases `MoveToPoint` next tick; without it same-cell
`MoveToPoint` livelocks forever (upstream does not "arrive", it clears).
Deviation: the head-turn stance of the same-cell limb is presentation and
unmodelled; `FindPathAsync` limbs (patched checkout) are not ported — the
sim stays sync-pathfinder.

**Logging overhaul** (the standing ask: log anything that can change world
state, severity by importance). Chosen shape — one level law, recorded in
`sim/src/log.js`'s header:

- `DEBUG` — every routine world-state mutation (attach/detach script,
  equip/unequip, item/gold push/pull, action dispatch, pathfinder abandon,
  effect apply, freeze/unfreeze, hour rollover, teleport). Filtered by the
  WARNING default, so verbosity is opt-in with `GRB_LOG_LEVEL=DEBUG`.
- `COMBAT` — hits/damage/death, mirroring GemRB's `combat` channel
  (`Actor.cpp:4604`).
- `MESSAGE` — rare important events a player would miss: area census at
  boot, actor entering an area, journal add/delete, PC generation, gold
  totals, banter blocks, creature-creation requests.
- `WARNING` — refused or degraded operations (over-take refusals, gold
  taken without the coin, snapToWalkable failure, unregistered opcodes).

Hot-path gating: `dbgEnabled()` (`sim/src/log.js`) wraps label-building
(`describeActor(...)`) where the call sits on a per-tick route — action
dispatch, effect apply. `StatTable` writes are deliberately **not**
logged: the table has no actor context and the op-apply line already
attributes mutations to caster/target. Deliberate conventions of ours (no
upstream model): `Entrance`/`Inventory`/`Thieving` lines, the
`takeGold`-refusal WARNING, and not logging equip _refusals_ (those are
game-rule player errors, not engine refusals). Fixed an old-format bug on
the way: a `snapToWalkable` line used `{0}`/`{x,y}` tokens — our formatter
is positional `{}` only.

**Host UI reduction (user request, same day).** The `#follow` "follow PC"
checkbox and the `Game::UpdateViewportScrolls` camera auto-scroll are removed
(`scrollAxis`/`followCamera` deleted from `apps/web/main.js`): the camera is
now always free, and double-click is just two clicks — i.e. a walk/run order —
so the old `dblclick → fit` handler was dropped (`#fit` is the only fit
entry point). The walk sim (`#walk`) and entity rendering (`#ents`) now start
**checked** and boot with every area load (`loadArea` auto-starts the sim;
areas without a searchmap still force `#walk` off). Every sim status line now
prefixes the `AREA: W×Hpx` identity (`areaLabel`) so the HUD — and the e2e
area-loaded gate — stays readable while the auto-booted sim reports its own
progress. Camera-position tests set `__grbCamera.tx/ty` explicitly instead of
leaning on follow; the camera-follow e2e was deleted with the feature.

---

## 2026-11-09 — GetDefense decoded: invisibility, DEX→AC, deflection bypass (round 56)

Round 43 had ported one limb of `Actor::GetDefense` (`Actor.cpp:7219–7300`)
— the damage-type switch — and deferred the rest as backlog. This round the
whole body, decided limb by limb (full law: `mechanics/characters/stat-modifiers.md` "GetDefense,
decoded"):

- **DEX→AC is a boot table, not a CRE byte.** `GetDexterityAC`
  (`Actor.cpp:2365–2369`) is `GetDexterityBonus(STAT_DEX_AC 2, IE_DEX)` over
  `dexmod.2da` — probed present on the demo disc (26×3, R/M/A columns; AC
  column pinned test-true: dex 18 → −4, dex 0 → **+5**, low DEX is a genuine
  AC penalty). Ported through the existing `readAbilityTable` shape as
  `game.dexMods` (`ability-bonuses.js`, `ensureDexMods` beside `ensureStrMods`
  at both boot sites), and folded into the flat AC slot by
  `refreshDexterityAc` once per `refreshActorEffects` pass — **chosen over**
  a bucket-term vector: round 42 already decided "AC is flat", and
  per-pass resetStats+refold is behaviorally the bucket overwrite
  (`Actor.cpp:2683`/`:2806`). The invisible-backstab limb then reads the
  table (not the slot), so folded 7 − (−3) = 10 exactly reproduces
  `GetTotal() − GetDexterityBonus()`.
- **Invisibility is inverted in GemRB.** `defense += 4` on an invisible
  target (`:7296–7299`) makes it _easier_ to hit in the signed-AC hit form;
  the AD&D +4 belongs to the attacker. Kept verbatim as the quirk it is,
  pinned by an explicit test name.
- **Backstab gate is unsigned.** `GetStat(IE_BACKSTABDAMAGEMULTIPLIER 56)
  > 1` (`:7290`) reads a raw `ieDword`: a drained −2 wraps to 4294967294 and
**still** strips the victim's DEX AC. Reproduced with an explicit
`>>> 0` and a golden test, because a "fixed" signed compare would silently
diverge from every BG2 record that ever drains 56. Stat 56's only writer
is op 263 (`FXOpcodes.cpp:7261–7272`), ported alongside; its timing
rewrite (`:7266–7269`) is a documented skip — the sim's recompute law
  > already lands effect stacks after all bonuses.
- **WEAPON_BYPASS keeps deflection.** `AC.GetTotal() −
AC.GetDeflectionBonus()` (`:7265–7278`): an armor-piercing swing ignores
  armor but not deflection (and a _negative_ deflection helps the bypasser).
  `deflectionBonus` is recorded by the timed op-0 p2=16 branch with the
  `SetDeflectionBonus(p1 − natural)` replace law (`CombatInfo.cpp:38–44/62–66`).
  The demo KEY indexes zero ITMs, so no bypass weapon exists on disc — the
  arm is synthetic-record proven.
- **Dead limbs stay dead.** The weapon-style AC block (`:7247–7263`, no
  proficiency-star writers — round 50 census), the `third`/RULES_3ED arms
  (`CombatInfo.cpp:72/192` false on BG2), the PST-only `pstflags` tail
  (`:7301+`), and the wisdom-AC twin (`Actor.cpp:2803`, `GetWisdomAC :2394`
  returns 0) are documented, not ported. `IsInvisibleTo`'s
  underground-ankheg WALK-stance limb (`:11496–11498`) is skipped — no
  animation stance in the sim (deviation note in the spec).

## 2026-11-09 — LuckyRoll full: one dice helper, quirks kept verbatim (round 55)

`Actor::LuckyRoll` (`Actor.cpp:10866–10919`) had **two** sim ports: the
thieving round's stub (luck handed in as an argument — it could not read
stats) and nothing for combat, which rolled raw dice and floored damage
with `max(1, …)`. Decision: **one** implementation, in `combat.js`, wired
into all three ported call sites — the hit d20 (`:7530`, LR_CRITICAL),
normal damage (`:7557`) and the MC_LARGE alternative (`:7555`, both
LR_DAMAGELUCK, no opponent) — and the thieving stub deleted. The stub's
two callers (`:149`, `:4721–4723`) keep working because `luckOf` reads a
plain-object actor model's `.thieving.luck` when it carries no StatTable:
upstream always read luck internally, so the argument-luck stub was the
deviation, and this removes it instead of adding a second one.

Laws kept verbatim, quirks and all: misses/hits counted from the **raw**
roll before luck (`:10892–10897`); per-die clamp to [1, size]
(`:10898–10903`); `dice < 1 || size < 1` short-circuit that consumes **no RNG**
(`:10886–10888`) — the nine 0d6 drow weapons and every 0-dice bonus roll;
LR_CRITICAL's all-nat-1 / all-nat-max early-outs; and the **overbearing-
luck hack** `:10912–10917` (`result + add >= size*dice → size*dice − 1`)
— luck can never fake a natural 20, and because the hit chain tests the
**returned** d20 for naturals, a luck-boosted roll is an ordinary hit.
The damage path drops the old `max(1, …)` floor: the ported short-circuit
already guarantees ≥ 1, so removing it is inert at luck 0 and keeps the
golden combat tests (all luckless) untouched.

`ATTACK_ROLL_DICE_SIDES` (20) is hardcoded with cite, mirroring the
`ITEM_CASTERLEVEL` precedent: upstream reads it from `miscrule.2da` via
`GetMiscRule` (`:7355`, `GameData.cpp:995–1000`) and while the GemRB-
bundled table is vendored in `core/data/unhardcoded/shared.js`, the demo
disc ships no `miscrule.2da` for the sim to read. LR_NEGATIVE is ported
with no ported consumer yet (spell resistance `:7462`; the FXOpcodes
dispel `:4902`, Maze `:6075` and trap-lay `:7086` checks) — the function
is ported whole, not half. Deviations, documented in `mechanics/characters/stat-modifiers.md`: `GetSafeStat`'s
PrevStats read (`Actor.cpp:451–459`) replaced by Modified, and upstream's
`assert(this != opponent)` (`:10868`) omitted.

---

## 2026-11-09 — Sleep-on-fists: porting an unsigned-compare quirk verbatim (round 54)

The lethal-stunning-blow limb inside `Actor::Damage` (`Actor.cpp:4438–4454`)
compares `BaseStats[IE_HITPOINTS] <= (ieDword)damage` — **unsigned**, so a
negative damage (a stun-typed heal) passes the guard and "sleeps" the target
at 1 HP with a 4-billion-second duration. Decision: keep the quirk verbatim
(`dmg >>> 0`), same as the regen/poison clock oddities — normalizing it
would make the sim _disagree_ with the oracle on content upstream's bugs
already touch (BG2 never deals stun heals, but the law must be the law);
`sleep-on-fists.test.js` pins it as a test. The dedupe here is
`HasEffectWithParamPair` (`EffectQueue.cpp:1796–1820`): live-only
(`fx_live` table — tombstones _not_ live, the opposite of poison's
`CountEffects`) and "param1 = 0 always matches" — two similar-looking
helpers with opposite tombstone rules; both now documented where they are
used instead of at a central glossary. op-39's `Duration` math is seconds
upstream (2 rounds + 15 s/pt of overshoot) and ticks in the sim — the
create/extend sites multiply by `ticksPerSec` and note it. The demo disc has
zero stun-damage headers and zero op-39 users (blun17 is bludgeoning; census
in `sleep-on-fists-real-disc.test.js`), so the limb is synthetic-proven like
the op-25 tick law. Full law: `mechanics/characters/stat-modifiers.md` "Sleep-on-fists".

## 2026-11-09 — Poison: the modulo gate, the dedupe asymmetry, and FX_ABORT's sim channel (round 53)

State:Poisoned (op 25) is regen's damage twin, and the two clocks disagree
in exactly the way upstream wrote them. Regen anchors on `Parameter5 >=
gameTime` — first heal one tick late, +1 drift each resync. Poison gates on
`GameTime % interval == 0` (`FXOpcodes.cpp:2018–2021`) — **no anchor**: a
poison cast on a boundary ticks on the first apply, `tmp == 0` skips the
guard entirely and burns every pass (`:2019`), and the PERCENT pool's first
tick lands _before_ the first decrement, so a spent pool overshoots the
total by one tick (`:1953–1964` + `:958–968`). All three quirks are ported
verbatim rather than normalized; `poison.test.js` locks the boundary
behavior per mode. Decision: poison and regen stay separate handlers —
unifying the clocks would be a behavioral rewrite upstream never did.

The dedupe (`:1930–1939`) hides a genuine asymmetry worth testing, not
just noting: `CountEffects` matches P1/P2 with `0xffffffff` wildcards and
the resource filter only fires for a non-empty `resource` — while
`GetEffectOrder`, used to decide who survives, matches the **opcode only**.
So mixed-parameter poisons can mutually silence each other (A p1=3 is
counted against A+C but ordered below both → silenced forever), and the
param count runs over JUST_EXPIRED tombstones the order count skips. A
"reasonable" param-aware order would have broken this; tests lock the
upstream math.

Upstream `FX_ABORT` (PERCENT exhaustion `:1961`, ENVENOM self-removal
`:2006`) had no sim channel — `FX_RESULT.ABORT` deliberately deviates
(repeating modes survive a decline, the haste cancellation precedent).
Decision: add `FX_RESULT.REMOVE = 5`, mapped in `_applyStep` to upstream's
unconditional JUST_EXPIRED tombstone (`EffectQueue.cpp:1256–1261`), instead
of overloading NOT_APPLIED or letting effects linger. ENVENOM keeps the
`NewStat(CON)` + one-shot shape; the CON mod survives refreshes only
because the op-25 record itself stays queued and re-runs the handler — the
same recompute law op 173 rides.

Disc reality check settled by census, not guesswork: the BG2 demo KEY
indexes zero ITM/SPL/EFF resources (histogram of its type buckets), so all
six loose override files are the entire effect-bearing corpus — opcode 173
occurs exactly three times (vampreg*/ITM equipping, p1=100 → immunity,
proven equip→RESISTPOISON 100→0 poison damage from disc bytes), and op 25/
11 occur zero times, so the tick law is synthetic-record proven. This is
also why the probe walked loose files after the KEY scan came up empty:
demo data teaches absence as much as presence.

## 2026-11-09 — Regeneration: all RPD modes, GetAdjustedTime, and the CON limb (round 52)

Round 51 closed haste APR; its sibling in the same upstream file,
`fx_set_regenerating_state` (`FXOpcodes.cpp:3478–3535`), had only RPD_SECONDS
ported. Round 52 completes it and corrects three numbering traps found on the
way. (1) **RPD_SECONDS is 3, not 0**: IESDP's per-mode table numbers "per
second" 0, but GemRB's enum (`opcode_params.h:17–26`) is SECONDS 3 and the
disc records — `VAMPREG.ITM` p2=3 — follow GemRB, so `RPD_MODE` matches the
engine, not IESDP. (2) **The old guard was an off-by-one in our favor**:
upstream returns APPLIED when `Parameter5 >= gameTime` (`:3492–3496`), so the
first heal lands one tick _after_ the set clock and each resync drifts +1
per heal; the sim had healed exactly at the clock. Ported strict — the
real-disc vampreg test re-times to 1030 silent / 1031 heal. (3) **Parameter5
does not exist in classic records**: the 48-byte effect has no Parameter5
(that's an EE extension), so upstream's clock actually rides an `Effect`
member; our `fx._nextHeal` stands for both, and PERCENT's converted points
ride `fx._regenPoints` instead of upstream's `fx->Parameter1` writeback
(`:964`) — parsed item records are never mutated.

Modes: SECONDS heals `p3||1` per `p1` s; ROUNDS/TURNS scale `p1` by
`round_sec 6` / `rounds_per_turn 10` (`Interface.cpp:903–906`) and heal
`p3||1`; POINTS heals `p1` per second; PERCENT converts to points on first
apply (`HandlePercentageDamage :958–966`, two integer divisions — short
durations can floor to 0/s) then heals them per second; unknown modes take
`p3||1`/s (`:3514–3516`). The EE branch rewriting the ROUNDS line
(`:3520–3526`) is **dead data on BG2**: gated on `HasFeature
(ENHANCED_EFFECTS)` and bg2ee ships `EnhancedEffects = 0` (only iwd2 ships

1. — upstream's "different in iwd2 only?" comment verified against
   `data/unhardcoded/bg2ee.js:1252`.

The cadence base `p4||1` seconds passes through `Actor::GetAdjustedTime`
(`Actor.cpp:11699–11709`): haste halves (integer division), slow doubles —
ported with the upstream quirk: the scan matches `State:Hasted` records by
**Parameter1** ∈ {0,1} (`:11703`) although haste's mode lives in
Parameter2 (`FXOpcodes.cpp:1567`), so a speed-only haste with P1 ∈ {0,1}
still halves the step. `adjustedTimeStep` mirrors the quirk exactly rather
than "fixing" it.

The CON limb (`Actor.cpp:3117–3125`) is **not rest-only** — it ticks +1 HP
on `GameTime % (hpconbon col3 × tps) == 0` inside the InitStats pass of
every `RefreshEffects` (`GetConHealAmount :3158–3169`; column 3 is "regen
hp" per Interface.cpp:4006's column comment, `GetConstitutionBonus
:3996–4011`). The sim lands `applyConRegen` in the map-tick bracket
(`map.js refreshActorEffects`, before the haste APR tail — same order as
upstream's pass). `hpconbon.2da` is **absent from the BG2 demo
extraction** — the loader misses silently and the behavior is proven by a
synthetic table (the banter precedent), while upstream would fail the
game-type load (Interface.cpp:112–114). The rest fast-forward consumer
(`Game.cpp:1457–1471`) has no sim rest loop — backlog. Two nearby finds
were dropped as dead: the poison regen twin (`:1954–1990`, same RPD modes,
CountEffects dedupe) goes to the poison suite; EE `RPD_*` poison enums
6/7/8 (SNAKE/7/ENVENOM) need no handler.

## 2026-11-09 — Haste APR: the bonus lands in the slot, at the pass tail, unclamped (round 51)

Round 16's `fx_set_hasted_state` promised an APR bonus and declared it
unconsumed; round 45's `attacksPerRound` cited the same block as unported.
Round 51 joins the ends: the `Actor.cpp:2837–2855` block sits inside
`Actor::RefreshEffects` — the two-arg overload beginning `:2740`, **not**
`Actor::Haste()` (an earlier spec note misattributed it, now corrected) —
running after `ResetStats` + effect re-apply and after the `PrevStats`
clear (`:2775` precedes `:2837`). The block: guard
`IE_STATE_ID & STATE_HASTED` (:2839); `apr = GetStat(IE_NUMBEROFATTACKS)`
(:2840) — the doubled import encoding; switch on signed
`IE_IMPROVEDHASTE` (:2841–2853): 1 improved `apr += apr`; 0 normal
`apr += 2 - apr % 2` (upstream's "// +1, round down" is sloppy — only x.5
APR gains 1, whole numbers gain 2); −1 weak `if (apr % 2) apr++` — the
speed-only flavor costs a whole-number-APR creature nothing, a case the
round-16 spec summary had omitted; default (−2) untouched; then **direct**
`Modified[IE_NUMBEROFATTACKS] = apr` (:2854). The direct write bypasses
`SetStat`'s max-table clamp, and it must: "possibly exceeding the limit of
5" (:2837) is APR 11+ in our doubled encoding, where slot 8 maxes at 10.

Port: `combat.js` `applyHasteApr(stats)` called at the tail of `map.js`
`refreshActorEffects` — the per-actor recompute bracket, now the single
home of the whole pass (reset → refresh → endPass → haste), with the four
hand-copied test brackets calling it too so nobody drifts from production.
`StatTable.setModifiedRaw` is the unclamped Modified write — one
`Modified[...] = apr` assignment, not a general `setBase` bypass; safe
because the recompute law rewrites Modified from Base + effects every tick.
Deviations: upstream's `RefreshPCStats` skill effects run above the block
(:2838) and are unmodelled; an actor never run through the map tick keeps
unhasted APR (upstream also only refreshes via RefreshEffects). Tests: all
four rank branches, expiry return, and the clamp-bypass pin APR 6 → 12 >
slot max 10.

## 2026-11-09 — MC_LARGE_CREATURE AltDice: "unused, but working" — the disc says _used_

Round 50. `Actor.cpp:7551–7555` swaps a weapon's damage dice to
`AltDiceThrown × AltDiceSides` against targets flagged `MC_LARGE_CREATURE`
(IE_MC_FLAGS bit 13, `ie_stats.h:191/514`), exchanging only the weapon's
own bonus for `AltDamageBonus` — under the comment "another bizarre 2E
feature that's unused, but working". A probe over all 1,941 parseable
demo-disc ITMs disproved the "unused": ten extended headers ship the alt
dice (all d6; MORSWORD 5d6), drow CREs in placed areas wield two of them
(SWSHAMAN/AR0404 → MISC5T, FIRKRA02/AR1203 → SW2H10), and SAHZOMB
(flags `0xffffffff`) carries the creature bit. Rule-of-thumb recorded: a
GemRB "unused" comment is about _its_ engine's other games, never a
license to skip BG2 data. Seeded the whole CRE flags dword into
`STAT.MC_FLAGS` at boot (`seedBase`, mirroring the raw
`CreImporter.cpp:829` read) rather than just the bit — the slot is where
upstream keeps every MC flag. Ported the swap with `LuckyRoll` left as a
documented dice-helper deviation (per-die `IE_LUCK` clamp; the nine 0d6
weapons hit its `dice < 1` short-circuit → `max(bonus,1)` with zero dice,
which our plain roll + `max(1,…)` floor reproduces; damage calls pass
`LR_DAMAGELUCK` without `LR_CRITICAL`, so no all-1/all-max forcing is
needed on the damage path anyway). GemRB rolls damage dice _before_ the
hit chain (`:7548–7558` precedes `:7561`) — RNG-consumption divergence on
misses, documented, not chased.

## 2026-11-09 — Immobile/sleep auto-hit runs before the natural-1 limb

Round 49. `Actor::PerformAttack` evaluates the roll as a precedence chain
(`Actor.cpp:7563–7574`): `success = critical` first; inside `if (!critical)`
the **first** limb is `target->Immobile() || (IE_STATE_ID & STATE_SLEEP)`,
then `roll == 1 → false`, then the strict threshold. The order is the law:
a natural 1 lands on a sleeping or held target — an auto-hit check bolted
only onto the threshold miss would be a parity bug, so `combat.js`
(`immobileTarget()`) vetoes **both** miss branches. `Actor::Immobile`
(`:6662–6678`) reads the effect stacks `IE_HELD` (58) / `IE_CASTERHOLD`
(70) plus `STATE_STILL` (stun|freeze|petrify, `ie_stats.h:132`); sleep is a
separate state bit (`STATE_SLEEP` 0x1, `:86`) checked in the hit limb.
Deviations: `Game::TimeStoppedFor` has no sim counterpart yet (the limb
reads false), and the effect opcodes that fill the hold stacks are
unported — the slots boot zero on the whole demo disc (asserted in
`area-boot-real-disc.test.js`), with the limb itself proven by synthetic
state tables in `combat.test.js`. Detail: `mechanics/characters/stat-modifiers.md`
"Immobile / sleep auto-hit".

## 2026-11-09 — strmod DAMAGE row rides the dice; the gate is 0x01|0x04, not the hit gate; the gate is 0x01|0x04, not the hit gate

Round 48. `Actor::WeaponDamageBonus` (`Actor.cpp:7675–7689`, applied as
`damage +=` inside the `PerformAttack` damage roll at `:9669`) adds
`GetStrengthBonus(1, IE_STR, IE_STREXTRA)` — the DAMAGE column of the very
`strmod`/`strmodex` tables round 47 loaded — but under a **different**
extended-header gate than the hit row: `WEAPON_USESTRENGTH` (32) or EE's
`WEAPON_USESTRENGTH_DMG` (64) (`Item.h:55/57` → `Inventory.cpp:1527/1528`),
i.e. raw bits `0x01 | 0x04`, while the hit gate was `0x01 | 0x08`. Keeping
two separate flag masks (`WEAPON_USESTRENGTH_HIT_FLAGS` /
`WEAPON_USESTRENGTH_DMG_FLAGS` in `sim/ability-bonuses.js`) rather than one
"uses strength" bit preserves what the disc bytes say per half-row: a
`USESTRENGTH_HIT`-only weapon hits harder but not deeper. The value ADDS
(damage form, no negation — the sign law is per consumer, not per table),
lands inside the `Math.max(1, …)` floor, and reads the same StatTable-or-
belt Strength source as the hit row via one shared `abilityRowBonus` helper.
The IWD2-only `third` branch (150 % two-handed / 50 % off-hand multipliers,
`:7679–7684`) is skipped — unreachable on BG2 like round 47's finesse law.
Disc DAMAGE pins: 18→+2, 19→+7; strmodex ex50→+1, ex100→+4. Tests pin the
four flag combinations (0/1/4/8) so a future refactor cannot merge the
gates. Law: `mechanics/characters/stat-modifiers.md` "The STR ability rows".

: flagged weapons consult `strmod`/`strmodex`

Round 47. `Actor::GetTHAbilityBonus` (`Actor.cpp:7162–7216`) gates the melee
Strength bonus on the ITM extended-header flags `IE_ITEM_USESTRENGTH`
(`Item.h:55`) / `IE_ITEM_USESTRENGTH_HIT` (`Item.h:58`) — copied to
`WEAPON_USESTRENGTH(_HIT)` by `Inventory.cpp:1527/1529` — and BG2 stores the
result **negated** (`:7213`), so our THAC0-threshold form subtracts the
positive table value. The tables are `GetStrengthBonus`
(`Interface.cpp:3955–3970`: value clamped to `MaximumAbility`, `strmodex`
consulted **only at score 18**, flat column-major from `ReadAbilityTable`
`Interface.cpp:140–162` — whose fix hack duplicates row 0 into slot `fix`).
New `sim/ability-bonuses.js` is now the single home of that table law;
`thieving.js` (open-doors column 2, same function) imports it instead of
duplicating it. The `maximumAbility` default there was 18 — wrong for BG2,
upstream reads 25 (`Interface.cpp:1581`); fixed. The finesse DEX row was
**dug and proven dead on BG2**: it needs `HasFeat(WeaponFinesse)`
(`Actor.cpp:7176` → `:10442–10450` reading `IE_FEATS1..3`), a field only the
IWD2 CRE block writes (`CREImporter.cpp:1521–1524`) — the dagger/shortsword
loader XOR (`ITMImporter.cpp:301`) therefore feeds a branch that never
fires; no DEX code was ported. `area-boot.js` exposes the header
`rechargeFlags` on booted weapons (AMWYVERN/GERETH carry `USESTRENGTH`,
BRELM/STEALGRD `USESTRENGTH|BREAKABLE`) and `ensureStrMods` resolves the
tables lazily (no tables yet ⇒ no bonus, `dmginfo.js` precedent). Disc pins:
strmod 18→+1 / 19→+3, strmodex ex100→+2
(`ability-bonuses-real-disc.test.js`). Full law:
`mechanics/characters/stat-modifiers.md` "The STR→THAC0 ability row".

---

## 2026-11-09 — CRE AC-mod words seeded into the four damage-type AC stats at boot

Round 46. The op-0 damage-type AC stats (`IE_ACCRUSHINGMOD/ACMISSILEMOD/
ACPIERCINGMOD/ACSLASHINGMOD` = 3/4/5/6, `ie_stats.h:220–223`) were only
ever written by effects — but the BG2 CRE importer writes the same four
slots directly from four consecutive `ieWordSigned` words right after the
AC words (`CREImporter.cpp:1294–1299`), so creatures carry baked-in
per-damage-type AC with no items at all. `area-boot.js` now seeds them with
the raw signed import write (`StatTable.seedBase`, same law as the
resists/saves/APR seeds). The consumer `GetDefense` per-weapon-damage-type
lookup was already ported (round 43), so one boot line turns AMWYVERN's
missile −2 from dead bytes into a hit-check delta. Disc facts (probed
before landing): 99/3,155 CREs carry non-zero mods, and the demo's only
_placed_ such actor is the AR0702 Baby Wyvern — the disc test pins it
(Amnish Soldier/Ribald on the same street stay 0/0/0/0, guarding against
slot leakage). Also recorded in `mechanics/items/equipment-effects.md` §5: the
importer _skips_ the natural AC word (`:1290–1293`, "last computed value …
useless") and feeds the _effective_ word to `AC.SetNatural` — which
retro-validates our existing boot seed `STAT.AC = cre.effectiveAc`.

---

## 2026-11-09 — THAC0 hit check is strict `>` under ReverseToHit; CRE APR byte is stored folded at import

Round 45. Two parity fixes in the melee core, both dug from the oracle and
written up in `mechanics/characters/stat-modifiers.md` ("ReverseToHit and the THAC0/APR import"):

1. **Strict `>`:** BG2 sets `ReverseToHit` (`Actor.cpp:122`, `:1673`) and
   `PerformAttack` then checks `(roll + rollMod) > (ReverseToHit ? tohit :
defense)` (`:7565–7574`). We had the classic `d20 ≥ thac0 − AC` form,
   which hits one boundary roll too many. `attackRoll` now misses when
   `d20 + defense <= thac0`. The two fixed-d20 unit tests that pinned the
   old equality case (`THAC0 hit line`, op-54 fx bonus) shifted their
   pinned d20 by one accordingly; real-disc combat fixtures proved the
   boundary never coincided there. Deviations retained: THAC0-form
   threshold with negated bonuses (the negation is what ReverseToHit does
   upstream), natural 1/20 overrides unchanged.
2. **APR doubling:** the CRE byte @0x53 is folded at import —
   `byte*2; >10 → −11; (ieByte)` (`CREImporter.cpp:1302–1305`) — and
   `InitRound` swings `(S + secondround) >> 1` with the min-1 floor skipped
   for true zero-APR creatures (`Actor.cpp:6814–6849`). 352/3155 disc CREs
   (11%) are affected; 4 are rats (zero swings). area-boot applies the fold
   into `numAttacks` + `STAT.APR`; new pure function `attacksPerRound`
   holds the InitRound math, toggle kept on the attacker (first pass is
   "second round", matching a fresh Actor). **Deviations:** the toggle
   flips per `attackPass` (our combat-round entry) instead of an engine
   round timer; haste/monk/dual-wield APR deltas unported; actors with a
   StatTable but no APR write fall back to the field rather than the zero
   exemption (chargen PCs have no BaseStats import).

Both CRE bytes are `ieByteSigned` reads (`:1299–1305`), so cre.js now
decodes `thac0`/`numAttacks` signed (round-trip preserved via symmetric
`i8` writes); the decoder still keeps the raw APR byte for byte-identical
round-trips — the fold lives in the sim boot layer, where GemRB's importer
does it.

## 2026-11-09 — Saving throws: bit-mapped SavingThrowType, one d20 set per spell, lazy dice priming

Round 44. CRE save bytes `0x54–0x58` now seed stats 9–13 and luck `0x6d`
seeds stat 32 at ARE boot (raw `seedBase`, same import-write bypass as the
resistances). Two traps surfaced while porting `CheckSaves`
(`EffectQueue.cpp:994–1076`):

1. **SavingThrowType is a bitmask mapped through `{SPELL, BREATH, DEATH,
WANDS, POLY}`** (`Actor.cpp:3276`), not the sequential stat order —
   `1` means "save vs spells", and bit order is the law. A value of 2
   queries breath, not "wands+…". We encode the same table as
   `SAVE_STATS_BY_BIT` and unit-test bit 0/bit 2 to kill any naive port.
2. **The save d20s are a shared cache with a two-state flag**
   (`RollSaves`, `Actor.cpp:3233–3243`; `IF_USEDSAVE` set in
   `GetSavingThrow` _before_ the dead check, `:3281`). One spell
   application rolls the shared 1d100 then exactly five d20s; every
   effect with a save draws from that set and the first passing roll
   wins. We mirror this with `Scriptable.saveDice` + `usedSave`.
   **Deviation:** upstream primes the array once in `Actor::Actor():285`;
   we prime lazily at the first save-bearing fan-out — same total draws
   per application, different stream offset than upstream's
   constructor draw (our RNG is our own stream anyway; per-application
   order 1d100→5×d20 is pinned by test).

Also recorded as law in `mechanics/combat/saving-throws.md`: saved + not-save-for-half
**drops the effect**; `Parameter1 /= 2` is C unsigned division of an
ieDword (`(x>>>0)>>>1`), both SaveForHalf variants (`Actor.h:375–376`)
are EE-only — all 1,980 save-bit effects on the demo disc are plain
"saved → dropped". Halving runs on our cloned effect row, so shared spell
headers are never mutated.

## 2026-11-09 — CRE byte fields follow GemRB's `ieByteSigned`, not IESDP's unsigned labels; import-time seeding bypasses `ClampStat`

Round 43. Seeding CRE resistances onto `BaseStats` exposed a signedness
split: IESDP's `cre_v1.tables.txt` labels saves `0-20` and resistances
`0-100` as if unsigned, but GemRB reads the whole block
**`ieByteSigned`** — saves `:1306–1310`, the eleven resistances
`:1311–1321`, luck `:1331` (`GetActorBG`, `CREImporter.cpp`). Negative
saves/resists are real data, and `HandleDamageTypeMods` depends on the
sign: a −50 resist **increases** damage, while our old `readU8` turned
that byte into 206 and the buggy-data guard silently zeroed it. So the
CRE decoder now reads `readI8` there (parity law: upstream code governs
format docs, deviation 10 in `mechanics/characters/stat-modifiers.md`).

The second finding is about the clamp. `Actor::SetBase` clamps
(`Actor.cpp:2563`), but the importer's `ReadScalar` into `BaseStats`
bypasses `ClampStat` entirely — raw signed bytes land uint32-wrapped.
Feeding resistances through `setBase` would have mixed those paths, so
`StatTable` gained `seedBase`, the import-time raw write (documented:
**not** a general unclamped `setBase`), which also seeds `Modified` so
values are readable before the first map tick's `resetStats`. Ground
truth from the demo disc proves the plumbing end-to-end: Fire Mephit
125 fire / 125 magic-fire, Steam Mephit 100/100 — asserted live in
`area-boot-real-disc.test.js`.

## 2026-11-09 — Damage-type resistances ride `dmginfo.2da`, not the mythical `resists.2da`; melee rerouted through `damageActor`

Round 42. The plan line "ops 27–34 + `resists.2da`/`dmgtypes.2da`" was
**wrong on both halves** — those two tables do not exist anywhere in GemRB
(grep-verified against the upstream checkout), and op 34 is DehydrationDeath,
not a resistance. The real driver is **`dmginfo.2da`** (already vendored in
`UNHARDCODED_SHARED`): `GameScript::Init` loads it (`Interface.cpp:938–950`)
keyed by the base-16 `VALUE` column — the hex damage bits of
`includes/damages.h` — and `Actor::HandleDamageTypeMods` (`Actor.cpp:7811–7871`)
reduces every incoming damage by `GetSafeStat(RESIST_STAT)` percent, with a
"buggy-data" guard zeroing resistances above the `maximum_values` slot
maximum (`:7857–7861`). All ten resistance opcodes (27–30 acid/cold/electric/
fire, 84–89 magicfire/magiccold/slashing/crushing/piercing/missile) landed as
one `makeMainStatModifier` template; op 31 (`MagicDamageResistance`) is the
documented odd one — always the Modified stack, `FX_APPLIED`, effect stored.

- **Melee now goes through `damageActor`** (the port of `Actor::Damage`).
  Resistances live at the damage-application layer, so a hit path that wrote
  HP directly would have made the whole feature cosmetic. The weapon's
  header damage-type also runs through `ConvertDamageType`
  (`Actor.cpp:4729–4782`) first — headers 6/7/8 flip to the sibling bit the
  victim resists less, pairing with the per-damage-type AC work.
- **Ordering laws dug from `Actor::Damage`** (citation drift audited in the
  same pass: HP write is `:4528`, not `:4572`; the zero-exit is `:4586`,
  _after_ triggers and the HP write): `LastHitter` is set only when
  **post-resist** damage > 0 (`:4412`/`:4432`) — a fully absorbed hit leaves
  no "last hitter" — while `TRIGGER_TOOKDAMAGE`/`TRIGGER_HITBY` fire
  unconditionally. Law + tests in [`mechanics/characters/stat-modifiers.md`](../../../../packages/engine-docs/mechanics/characters/stat-modifiers.md).
- **`HEAL_ON_100PLUS = 1`** (BG2 default, `gemrb.ini:120`): >100 %
  resistance _reverses_ the blow into a heal (`DR_IMMUNE = 999999` marks the
  absorb). The 100 % cap upstream applies lives in `Heal()` (`:8166`), which
  our sim lacks — heals via `damageActor` stay uncapped (deviation).
- **Expiry-pass law** (found while testing): on the tick an effect expires,
  `refresh()` tombstones it `JUST_EXPIRED` **but still runs its handler that
  pass** (`EffectQueue.cpp:1212–1216`); the cleanup sweep happens one tick
  later. Our tests pin both ticks.

## 2026-11-09 — ToHitModifier (op 54) landed as the bonus↔threshold form flip; Subtitles turned on in the web host

Round 41. op 54 `ToHitModifier` is the first opcode that feeds a **stack we
do not model as an object**: upstream keeps it in `ToHitStats`
(`core/Scriptable/CombatInfo.cpp`) — base + generic/fx/weapon/ability lines
summed by `GetTotal()`, the base written back to `BaseStats[IE_TOHIT /*7*/]`
(`:230–233`). Decision: no ToHitStats class; the base stays the plain
`target.thac0` field (already the `BaseStats[IE_TOHIT]` stand-in in
combat.js) and `STAT.TOHIT = 7` (the IE_TOHIT slot itself, `ie_stats.h:224`)
carries only the fx/generic bonus stack. `spells.js fxToHitModifier` mirrors
`FXOpcodes.cpp:2551–2579` branch-for-branch including upstream's verbatim
`default:`-falls-into-additive quirk (`:2557–2558`); `combat.js` subtracts
`getSignedStat(STAT.TOHIT)` in the hit line.

- **The one sign law that made every branch fall out:** GemRB is bonus
  form (`roll + tohit > defense`, `Actor.cpp:7574` — bigger is better), we
  kept the classic THAC0 form (`d20 + defense ≥ thac0` — smaller is
  better), so _every_ GemRB delta lands negated on the threshold. Transient
  writes therefore go into the slot in GemRB's form (combat flips them at
  the check) while the permanent `SetBase` branches rewrite `target.thac0`
  with the delta flipped — and the absolute/percent branches take the
  literal value, because the bonus↔threshold _offset_ is unmodeled (no BG2
  disc record uses op54 p2=1/2; synthetic tests pin the translation). Same
  law the round-39 weapon THAC0Bonus already followed.
- **Subtitles: sim default stays false, the web host flips it on.** The
  engine fallback really is off (`GSUtils.cpp:473` `Get("Subtitles", 0)`),
  so false is the faithful _fallback_; but BG2 ships the Subtitles engine
  var ON via its initvar table, and the demo disc carries no `initvar.2da`
  at all — leaving the fallback would mute a feature the retail game
  enables. Rule 5 (host is view, may configure) decides it: `g.subtitles =
true` in `apps/web/main.js`, Node parity untouched.
- **Citation hygiene win:** every `:7553` written earlier this project for
  the hit-check comparison actually sits at `Actor.cpp:7574` (7553 is the
  damage-roll neighborhood) — corrected in code, tests and specs; the
  append-only decision-log entries keep their original cites.

## 2026-11-09 — Banter timer ported as a fidelity port; the synthetic tables force a 2DA default-value law

The banter law dug last round (`mechanics/scripting/banter.md`) crossed into code:
`sim/banter.js` now carries `verbalConstant` / `actorInteract` /
`checkInteract` / `beginBanter` / `getPartyComment` / `checkPartyBanter` /
`areaCommentTick` / `banterTick`, wired into `worldTick` right after
`advanceTime(1)` (GlobalTimer.cpp:175–177) with the BanterBlockTime
decrement in `updateScripts` (Game.cpp:1632–1634), plus the
`BanterBlockFlag`/`BanterBlockTime`/`Interact` script actions. The demo
ships none of the five tables (INTERDIA/INTERACT/BANTTIMG/COMMENT/VCREMAP),
so proof is 27 synthetic-table tests (`packages/sim/test/banter.test.js`) —
nothing user-visible fires on the disc yet.

- **`getField("*")` → defaultValue became a fixture bug and taught a data
  law.** `QueryField` substitutes the table default for a literal `*` cell
  (2DAImporter.cpp:110–112), so `CheckInteract`'s `case '*'`
  (Actor.cpp:3666) is reachable in BG2 **only if interact.2da's own default
  value is `*`** — otherwise that branch is dead code. The fixture
  therefore carries `*` on its defaultValue line, and unlisted pairs answer
  I_DIALOG exactly like upstream (BD_NOEMPTY then silently aborts them in
  `beginBanter`). Second trap from the same seam: BeginDialog's
  `resRef == "*"` abort only sees a raw `*` when the table default is `*`;
  with an empty default it sees `""` — our check accepts both.
- **`ieStrRef::INVALID` is `ieDword(-1)`, not 0** (`ie_types.h:35–37`).
  The verbal scan-stop and "nothing said" return use it; the synthetic
  seam returns `undefined` and the predicate treats undefined/`-1`/
  `0xffffffff` invalid while TLK ref 0 stays a valid entry. (The first
  porting pass wrongly guessed 0 — caught by the verbal-slot test.)
- **`actor.verbalRefs` stays the synthetic seam** — upstream never
  populates `Actor::StrRefs` for BG2 (open spec finding), so the whole
  verbal path is data-inert on the disc. The `game.subtitles` flag now
  carries the GSUtils.cpp:476–491 subtitles law inside `banter.js`
  (subtitles off ⇒ `DS_CONSOLE` cleared, audio-only, no console echo); the
  web host should flip `game.subtitles` on — the sim default is off,
  matching GemRB's GUI var.
- **Deviations as ported** (each cited in code, full list in the spec): no
  sound (strref branch only), `game.cutSceneMode` exists but nothing sets
  it, simplified BeginDialog target checks (no IF_VISIBLE/DF_INTERACT),
  async fire-and-forget table preload vs GemRB's sync load,
  `CheckPartyBanter`'s `BanterBlockTime > GameTime` vs BeginDialog's bare
  truthy block kept as-is — upstream really is inconsistent, fidelity says
  copy the bug.

## 2026-11-08 — #status joins the window layer as the always-open HUD; banter dug first, deferred with a spec

Two halves to this round. **Code:** the status line moved out of the viewer's
debug toolbar into a `.grb-win` (`StatusHud` in `ui/overlays.jsx`) — e2e id
`#status` preserved (rule 6: the id is the API, not the host element),
drag/resize/persisted geometry like every window, deliberately _no_ close
button: it is the viewer's heartbeat, always visible. State flows one way
now: `main.js status()` pushes `{ text, error, paused }` into a store and
Preact renders; the old Space-handler `textContent` read-modify-write that
spliced " · PAUSED" back into the DOM string is gone (bug magnet: it could
also clear the error color by accident). Removing the header row also
retires its old reflow hazard — a long PAUSED line used to resize `#view`
mid-test (the CSS comment still tells the story). **Docs:** the banter
digging this round (party-banter law, area-comment law, BanterBlock,
`GetPartyComment`) went into
[`mechanics/scripting/banter.md`](../../../../packages/engine-docs/mechanics/scripting/banter.md) with upstream cites, and the port was
**deferred**: the demo ships no `banttimg.2da`/`comment.2da`/`interact.2da`
at all (scheduler probe) and a solo party early-outs the check anyway —
banter is a fidelity port needing synthetic-table tests, and INTERACT.2DA
and the verbal pipeline still want their own dig. Decision: keep digging
costs zero when it's written down once; keep porting cost low by only
porting what data can actually fire.

## 2026-11-08 — op 0 damage-type bits ported with their GetDefense consumer; AC is a per-damage-type question, not one number

The other half of the armor question: LEAT01's `op0 p1=-2 p2=2/4` records
were queued but inert ("no consumer"), so the round dug the consumer
(`Actor::GetDefense`, `Actor.cpp:7219–7300`) and the damage-type
translation (`ConvertDamageType`, `:4729–4779`) before touching code.

- **Design choice: modifier _stats_, not five ArmorClass objects.**
  Upstream keeps one `ArmorClass` total plus the four per-type modifier
  _stat slots_ (`IE_ACCRUSHINGMOD/ACMISSILEMOD/ACPIERCINGMOD/ACSLASHINGMOD`
  = 3/4/5/6, `ie_stats.h:220–223`); the hit check adds exactly one of them
  to the total (`:7219–7242`). We mirror that: `StatTable` gains slots
  3–6 under the upstream ids, the opcode-0 handler writes them per bit
  (`FXOpcodes.cpp:1022–1033` + `HandleBonus` `:876–890` — permanent ⇒
  base, else per-tick additive like every equipped effect), and
  `combat.js` reads the weapon's converted type at hit time. No second AC.
- **ConvertDamageType collapsed to a switch.** The two upstream switches
  reduce in BG2 (non-`third`, all resistances 0) to: header 1→piercing,
  3/7→slashing, 4→missile, 5/9→nothing, else→crushing; the resistance-
  driven flips of headers 6/7/8 keep their initial class — documented at
  the read site. Fists are piercing (`FIST.damageType = 1`), so bare-hand
  fighters care about leather's −2 too, upstream-accurately.
- **op 27 is not what the plan said.** The effects round's note "op 27 =
  THAC0 bonus" was wrong: `unhardcoded/bg2/effects.ids:28` = `0x1b
AcidResistanceModifier` (`fx_acid_resistance_modifier`,
  `FXOpcodes.cpp:2066–2075`) — unportable while nothing consumes
  resistances (melee-only damage). The real THAC0 handler is **op 54**
  `fx_to_hit_modifier` (`0x36`, `:2550–2577`); ported when `attackRoll`
  grows a signed caster-side THAC0 line.

Detail in [`mechanics/items/equipment-effects.md`](../../../../packages/engine-docs/mechanics/items/equipment-effects.md) §5.
Tests: per-bit handler (`equip-effects.test.js`), GetDefense collapse
(`combat.test.js`), LEAT01 disc records end-to-end (`equip-real-disc.test.js`).

## 2026-11-08 — ITM extended headers re-ported (56-byte, not "abilities"); equipped weapons now swing real dice; op 7 corrected to Color:SetPalette

Follow-up to the equipment-effects round: "which numbers does a weapon
actually swing?" turned up a latent misport, so the round went oracle-first.

- **The ITM parser's 28/48-byte "abilities" block was a misport.**
  `ITMImporter::GetItem` (`ITMImporter.cpp:137–188`) reads
  `ExtHeaderOffset u32@0x64`/`count u16@0x68` and `GetExtHeader` (:267–330)
  reads **56-byte** records at that stride, unconditionally for V1 and V2 —
  no version branch, no abilities concept anywhere. The old field offsets
  (thac0@0x14, dice@0x16/0x18, dmg@0x1a) coincided with the real record for
  single-header items, which is why the mephit claw tests never caught it.
  `parseItm` now follows GemRB's read order exactly, including the two traps:
  `DiceSides u16@0x22` **before** `DiceThrown u16@0x24` (the record spells
  dice sides-first) and `DamageBonus i16` ("this must be signed!!!",
  `Item.h:138`). Disc proof: `BLUN01` (mace) reads 1d6 spd4 — u16@0x16=6 —
  while the old order would have read 6d1; pinned in `itm.test.js` +
  `itm-real-disc.test.js`.
- **Deviation kept and documented: `THAC0Bonus` is read as signed i16**
  instead of unsigned + `ReverseToHit` flag arithmetic (`Item.h:135`); BG2
  discs never set ReverseToHit, and the signed read plus our THAC0-form
  combat gives the same answer for every disc weapon.
- **Sign law settled before flipping the formula.** GemRB sums to-hit
  bonuses: `SetWeaponBonus(header->THAC0Bonus …)` (`Actor.cpp:6994–6996`)
  into `ToHitStats` (`Scriptable/CombatInfo.h`) and the hit check is
  `roll + tohit > defense` in `PerformAttack` (:7553) — so the disc's
  **positive** `THAC0Bonus=2` (BLUN17, measured) makes hits easier. Our hit
  check stays in classic THAC0 form (`d20 >= thac0 − ac`), so
  `combat.js` now **subtracts** `weapon.thac0Bonus`; a new
  `combat.test.js` case pins that a +2 weapon converts d20=4 from miss to
  hit. While there, a landed hit now floors at 1 damage like upstream
  (:7559; our old floor was 0).
- **Wiring:** `findWeaponExtHeader` (first header with `Location=1
ITEM_LOC_WEAPON && AttackType=1 ITEM_AT_MELEE`, `Item.cpp:119–138`)
  selects the swung header; CREs get theirs at area boot (slot 9, was
  already reading through the — now correct — parser), and the web host
  re-derives `sim.pc.weapon` from the equipped weapon-slot mask on each
  equip/unequip click. Deviations: per-click re-derivation instead of
  per-attack, main hand only (dual-wield off-hand, ranged launcher bonus,
  `GetWSpecialBonus` proficiency bonus = backlog). Law + measured tables
  now live in [`mechanics/items/equipment-effects.md`](../../../../packages/engine-docs/mechanics/items/equipment-effects.md) §10.
- **op 7 correction:** an earlier note called the BLUN17/LEAT01/SW1H01
  equipping op-7 records "immunity to spell level". Wrong — the opcode
  names ride the game's own tables, and `unhardcoded/bg2/effects.ids:8`
  says op 7 is `Color:SetPalette` (a palette tint on the wearer; still an
  unimplemented handler ⇒ FX_ABORT persists on the queue, same law). Fixed
  in the spec §1/§7 and the disc-test comment. The "+N" bonuses that
  motivated looking at those blocks ride the extended header instead —
  which is what this round wired.

## 2026-11-08 — talk window joins the window layer (wide, bottom-docked, draggable); vitals split from the paperdoll; chest e2e walks at a boosted rate (documented e2e convenience)

User request: "dialog should be wider, maybe movable resizeable and at the
bottom by default. pc vital stats can be rendered in a separate window from
pc equipped inventory." plus "optimize look/layouts of [the] debug panel".

- **#dlg became a `.grb-win`, completing the AGENTS.md "migrate #dlg onto
  the window layer" step.** The old panel floated next to the speaker
  (anchor pushed from main.js) because it also had to stay click-through
  over the map; that law died with the request — GemRB's DIALOG window is a
  normal modal window too, and every other layer window already owns its
  clicks. `DialogWindow` now renders a `WindowPanel` (id `#dlg`, class
  `grb-dialog`): default geometry wide and bottom-centred
  (`w=min(880, vw−48)`, docked `h=230` above the hint bar), drag + 8 resize
  handles + localStorage persistence for free (ui/windows.jsx). The fixed
  ids survive (rule 6): `#dlg` is the window root, `#dlg-text`/`#dlg-opts`
  move with it; the page-level `<div id="dlg">` host and the second Preact
  render root are gone (Playwright strict mode forbids duplicate ids). The
  `anchor` field stays in the dialog store — main.js still pushes the
  speaker's screen position; hosts may want it, placement no longer does.
  Options lay out `grid auto-fit minmax(240px,1fr)` so a wide dialogue
  reads as a list, not a tower.
- **One `c` key, two windows: `#char` keeps the vitals-only sheet; the
  paperdoll moved to a new `#equip` window.** The merged sheet made the
  equipment grid hide exactly the numbers (HP/AC/THAC0/abilities) a player
  watches while playing; both windows share the `char` store so `c` still
  toggles the pair (no new key, no new store). `#char` is a rule-6 id and
  stays the vitals window; the paperdoll's new id is unconstrained since no
  test or harness referenced it before the split.
- **Inspector layout: sections flow into columns.** `.grb-insp` is a CSS
  grid (`auto-fit minmax(150px,1fr)`): a wide window scans 2–3 sections
  side-by-side, a narrow one falls back to one column — the resizable
  window sets its own density. `h4` section headers became pill bars, and
  `n/m` values (HP) render a mini ratio bar beside the text; presentation
  only, the row value stays verbatim (rule 5).
- **Chest e2e sets `MOVEMENTRATE=30` on the PC (251) after boot.** Round 4
  gave the PC a stats table seeded with the parity base rate 9
  (movable.js `Actor.cpp:403` fallback); before it existed, `speed()` fell
  back to the legacy `movementRate=15` and the AR0601 walk (~2000px of nav
  path, spawn→chest) finished inside the 30s budget. 9 is the law-correct
  default, so the fix is not to slow the world: the test raises the PC's
  rate — same sanctioned class as its existing `CONT_LOCKED` clear, marked
  as such in the spec — and walk-then-open stays a real walk (15.5s).

## 2026-11-08 — equipment stat bonuses: AC is opcode 0 (not 2), armor caps via deflection-as-additive-mod, signed AC without breaking the unsigned storage law

Task: equipping ITMs must move real numbers — the feature the disc's armor
(LEAT01) and ring (VAMPREG) exist for. Law dug in `mechanics/items/equipment-effects.md`;
this entry records the choices.

- **The AC opcode is 0, not 2.** My first port used IESDP's "op 2 = AC" and
  the `//00` comment I'd read in FXOpcodes.cpp as decoration. Digging the
  dispatch: `EffectQueue.cpp:66–80` loads the per-game `effects` symbol and
  maps numeric opcode → name → handler, and `unhardcoded/bg2/effects.ids:2`
  says `0x0 ACVsDamageTypeModifier` in _every_ GemRB variant; `#2` there —
  and in IESDP's own `opcodes/bg2tob.txt` — is `Cure: Sleep`. The disc
  settles it: LEAT01.ITM's equipping block carries `op0 p1=8 p2=16`. Had we
  bound AC to 2, every Cure:Sleep record on the disc would have become an AC
  bonus. `OPCODE_AC = 0`, cited at the constant. Lesson: the opcode numbers
  that matter are the per-game `effects.ids`, not the wiki's EE list.
- **Mask-16 ("natural AC") timed branch ported as additive mod.** Upstream
  stores `p1 − natural` in `ArmorClass::SetDeflectionBonus` when
  `GetTotal() > p1` (FXOpcodes.cpp:1009–1015) — armor pins AC to its value,
  it never adds. We have one AC accumulator with natural == AC base, so the
  deflection term lands 1:1 as `newStat(AC, p1 − base, ADDITIVE)` re-applied
  while equipped. The guard is re-checked each pass (upstream evaluates it
  once at apply); divergence needs other bonuses to pull the total back
  under p1 — unreachable in the demo. Per-type bits (1/2/4/8) stay unported.
- **`getSignedStat()` + `>>>0`-before-clamp keep negative AC honest without
  touching the unsigned storage law.** Upstream stats _are_ uint32
  (`Actor.h:448–452`), and the wrap-underflow assertions in
  `stat-mods.test.js` are the law — Int32Array storage was tried and broke
  them. Signedness upstream lives in the `ArmorClass` struct's `int` fields
  (CombatInfo.h:44–45); our read path is `getStat(s) | 0`, and
  `setStat`/`setBase` wrap `value >>> 0` into `clampStat` first because
  `Actor::ClampStat` (Actor.cpp:2505–2522) only skips its max branch for
  wrapped negatives — in JS, un-wrapped −3 clamped to 32767 instead.
- **Equip/unequip stamps reproduce the AddEffects path verbatim** —
  `inventorySlot`, `casterLevel = ITEM_CASTERLEVEL` (10, `unhardcoded/shared/miscrule.2da:11`),
  `sourceType: 1`, `caster` (Item.cpp:59–62, ITMImporter.cpp:349–357); the
  48-byte effect record now has one decoder (`core/formats/effect.js`,
  EFFImporter.cpp:82–100) shared by SPL and ITM instead of spl.js's private
  reader. V2 items with equipping blocks throw UnsupportedFormatError (no
  supported disc stores them).
- **Unequip's recompute runs `fxqueue.cleanup()` first** (host
  `refreshEquipPass`). JUST_EXPIRED's delayType is "permanent", so a
  tombstone re-runs its handler until Cleanup sweeps it — and upstream's
  sweep lives in `Map::UpdateScripts` (Map.cpp:424), _before_ any recompute
  can see the dead bonus. Without the cleanup-first the unequipped armor's
  AC showed for one more pass; measured on the equip strip.
- **Regen's heal clock lives on the record (`fx._nextHeal`)** rather than a
  separate queue state, so removal takes the anti-cheat state with it
  (first apply only sets the clock, FXOpcodes.cpp:3529–3533). Only
  RPD_SECONDS is ported — vampreg's p1=2 p2=3 (1 HP / 2 s) is the disc's
  only op 98, and it heals the actor's `hp` field directly because HP is
  not in the StatTable (that migration is deferred).
- **Unported equipping opcodes log once to the debug console, never to the
  game log** (`equip-effects.js` `mainLogger.once`), and the record stays
  queued inert like an upstream ABORT (EffectQueue.cpp:1228) — the game log
  stays a world-event log (user law). LEAT01's op7/op145 and vampreg's
  op101/173/206 land there until spell-firing-from-items is ported.
- **"Your armor class becomes N."** is printed to the game log on equip
  when signed AC changes (`announceArmorClassChange`) — GemRB has no such
  line; kept because the web demo's only AC feedback is a number in the
  character sheet.

## 2026-11-08 — default PC + equipment: chargen stands in, slot matrix vendored, combat/log/seam laws from user requests

Task: pseudo-random default character with a real look, equip-able items,
a stats window; every window inside the viewport; the message window
rebuilt as a filterable **game-world log**; chest-at-click, anchored
dialogs with speaker identity, centered labeled trade pair (user requests,
rounds 2–3).

- **`makeDefaultPC` is a host convenience, not engine behavior.** BG2's
  chargen is a GUI screen we do not have; without any PC there is no demo.
  `sim/chargen.js` keeps the _rolling_ in the sim (3d6 lines + dex+1,
  thieving sum 27–32, `hpMax = 1d6` thief HD, gold 20+1d30, standard kit
  SW1H01/LEAT01/AMUL01/POTN54×2/MISC01×3) driven only by `game.rng`, so the
  PC is reproducible per seed; the animId `0x6100|0x6110` + `colors[7]`
  follow the palette law already used for sprites (CHMB1G1 rows). Deviation
  stated in-file.
- **Equipment law: two tables, one mask.** `Interface.cpp:2676–2790` builds
  `slotmatrix[itemType]` from `ITEMTYPE.2DA` (row per item class, bit per
  column that maps through SLOTTYPE) and the per-slot masks/flags from
  `SLOTTYPE.2DA` (col0 mask, col2 EFFECT, col5 FLAGS bit0 = exists);
  `CanEquipMask` is the AND (`Interface.cpp:2972`). Classic BG2's
  `itemtype.2da` ships with **GemRB, not the disc**, so we vendor it
  verbatim (`packages/core/src/data/unhardcoded/bg2.js`, allowlisted by
  `vendor-unhardcoded.mjs`, mounted as a third `StaticSource` matching
  `Interface.cpp:328–401`'s `unhardcoded/<gameType>` rule) — the same
  sanctioned GPL unhardcoded channel as bg2ee/shared. `sim/equip.js` is
  pure data-in/mutation-out; `autoEquip` skips `SLOT_EFFECT_MAGIC` slots.
  Equipment stat bonuses (the item FX queue on equip) stay deferred.
- **`game.onCombatEvent` seam.** `attackRoll` now emits `{kind:
"miss"|"hit"|"kill", attacker, target, damage?, natural?, critical?}` —
  model facts only, same host-projection pattern as `onDisplayString`
  (AGENTS rule 5). Phrasing, names (TLK cache) and colors are host-side;
  Node parity keeps the seam optional (`?.`).
- **Game log law (user rule).** The `#ui` message window is the _game log_:
  story/dialog/combat/world/trade/status events with
  `HH:MM:SS.mmm` timestamps, per-category colors, emojis and filter chips.
  Engine/internal errors never enter it — they go to `mainLogger` (the
  `#log` debug console), so "what does the log mean?" always has the same
  answer: the game world. `gameLog(cat, text, name)` in `ui/store.js`.
- **Viewport clamping is a window-layer invariant.** Every `WindowPanel`
  clamps x/y into `[8, W - sliver]` on mount, on every drag/resize, on
  geometry restore, and on `window` resize (persisted geometry stays
  clamped). The viewport is the browser minus chrome and can change at any
  time, so restore alone is not enough — the re-clamp listens.
- **Dialog anchored to the talker, click-through.** `#dlg` (kept as the
  fixed-id layer, AGENTS rule 6) now renders a `DialogWindow` anchored near
  the speaker's projected screen position (clamped), with the talker's
  name/race/type header resolved through the IDS tables
  (`creatureIdentity` — the `idsName` "7 ELP"-style values). **Deviation:**
  GemRB's dialog GUIWindow swallows viewport clicks while open; we do not,
  because world movement is frozen by `DF_FREEZE_SCRIPTS` anyway and
  camera/panning stays usable. Clicking the map never advances the dialog.
- **Trade pair: click-point placement + centering + side tags.** The chest
  opens beside the click (same window as the backpack), since "what did I
  just click?" is answered by placing the loot where the cursor is; a
  `⌖ center pair` verb snaps both panes to the view center, and title-bar
  chips tag the sides **You** vs **Container** — the same identity law the
  ⚔/🧰 log categories serve for fight/loot lines. Web conveniences (no
  GemRB equivalent for our floating-window layout), not engine claims.
- **Regen + revive are viewer conveniences, stated as deviations.** BG2
  heals via rest/spells; the walk-sim has no rest screen, so the host
  regenerates 1 HP per 30 ticks and revives the PC (`hp=1`, clear
  `IF_REALLYDIED`) a few seconds after it falls — a dead demo PC would be
  a dead-end demo. The sim itself keeps the literal `die()`/IF_REALLYDIED
  law; the host never pretends otherwise.

---

## 2026-11-08 — inventory & trade: ITM icons need no palette file; stacks move whole-entry; glass is presentation

Task: inventory view + real item icons + open-chest trade view, all as DOM
windows; plus a semi-transparent "glass" restyle of every dialog/control.

- **Item icons need no `colors.pal`.** We first tried to load a global
  palette for icons and found the BG2 demo disc ships **zero `.pal` files**
  (find-verified), and `ResourceManager.cpp:23–27` TypeNames has no "pal"
  entry — GemRB never loads one for icons either. `BamV1` embeds its 256×4
  palette in the file (`packages/core/src/formats/bam.js:183`
  `Palette.fromBGRA`), so `Bam.decodeFrame(0)` with no argument is exactly
  what GemRB draws. Decision: icons resolve ITM→`inventoryIcon`→BAM→frame 0
  with embedded palette; a hypothetical V2 icon would fall to the decodeFrame
  default (deviation, but no BG2 item icon is V2).
- **ITM V1 header offsets corrected against the importer.** The old
  `itm.js` read flags/weight/price from the `ReplacementItem` region;
  `ITMImporter.cpp:130–178` gives V1 offsets — flags `0x18`, itemType `0x1c`,
  price `0x34`, stackAmount `0x38`, **inventoryIcon resref `0x3a`**,
  groundIcon `0x44`, weight `0x4c`, abilities `0x64`. Locked by
  `itm-real-disc.test.js` (SW1H20 → `ISW1H20`, weight 4, price 55).
  ResRefs trim NULs only — a fixture with padded spaces was fixed, not the
  shared reader.
- **Stacks move whole-entry, add never merges.** `Inventory::AddItem` is a
  bare `push_back` (`Inventory.cpp:130–135`): two entries of the same resref
  coexist; the GUI partial-stack split (`Inventory.cpp:2155–2167`) is a
  drag-merge we deliberately do not port (no drag UI). `takeFromContainer`/
  `putIntoContainer` splice+push the same object; count lives in
  `usages[0]` (`Inventory.cpp:550`). No 40-slot cap, no encumbrance, no
  equipment — documented as paperdoll-lite.
- **Trade windows push snapshots, not sim objects.** The Preact `trade`
  store holds `{resref, count, name, url}`; each click calls exactly one
  `inventory.js` function, then the host re-pushes — same host-pushes-
  snapshots law as the message window, so Node parity is untouched.
- **Glass restyle is UI-only.** `header/#hint/#dlg/#ctx-menu/#ui .grb-win/
.grb-bubble` now use `--glass`/`--glass-fill` tokens with
  `backdrop-filter: saturate(1.2) blur(12px)` and hairline borders. Canvas
  rendering and all fixed DOM ids are unchanged — transparency is CSS
  presentation, never engine state.
- **`g` opens the paperdoll, not `i`.** BG2 binds `I`, already taken by the
  web inspector (and its e2e); deviating here keeps the existing DOM-id
  contract. Escape closes chest first, then paperdoll.
- **e2e picks the chest by the engine's own law.** Clicking the container's
  `pos` anchor misses (the anchor can sit outside the outline; our AR0601
  chest is type 8). The test now scans polygon centroid → vertices → bbox
  center and clicks the first point `map.containerAt()` confirms — pick
  correctness stays the law's job, not the test's.

## 2026-11-08 — thieving port: model returns law data, host projects; feedback + seam deviations

Task: port lockpick/bash/detect/disarm/pickpocket (`packages/sim/src/thieving.js`) and wire the right-click menu so the actions actually run.

Decisions (deviations from GemRB as shipped):

- **Model returns plain data, no subsystem calls.** `GroundContainer` is not a
  `Scriptable`, and there is no audio/target-mode subsystem in the model, so every
  law function returns `{ok, triggers, events}` — `display`/`sound`/`xp`/`attacked`/
  `verbal`/`steal-item`/`steal-gold`/`autopause`/`ui` events that the host consumes
  in `apps/web/main.js` `consumeThieving`. Triggers are recorded, not delivered: no
  container script exists to receive them. Same model/view split as the `overHead`
  mirror (AGENTS.md rule 5).
- **`Game.feedbackLevel` default 0, host raises it to `FT_ACTIONS|FT_MISC`.**
  The engine gate is `HasFeedback(type) { return FeedbackLevel & type; }`
  (`Interface.cpp:3040–3042`), `FeedbackLevel` defaults to 0 (`Interface.h:697`)
  and is set only from the GUI "Effect Text Level" option (`Actor.cpp:1571–1576`);
  `DisplayMsgAtLocation` early-returns without it (`DisplayMessage.cpp:374–387`).
  Keeping the engine default would have made every thieving message invisible with
  no GUI options UI — the host bumps it, the model stays faithful, and the gate is
  real (`Game.hasFeedback()`) so `PickpocketDone`'s live re-read (`Actions.cpp:4776`)
  behaves.
- **The laws' own quirks are ported verbatim, not "fixed".** BG2 never consumes
  the key and never clears `CONT_LOCKED` on key unlock (`Highlightable.cpp:81–110`
  with `removeKey=false`; `Container.cpp:168–172`). Pickpocket's gold branch is
  gated `if (ret == MIC::NoItem)` (`Actions.cpp:4752`) and `ret` stays `NoItem`
  after a successful item steal, so gold always rolls — and a zero `money` (goldless
  victim) returns early with `PickpocketNone`, skipping the verbal and XP **even
  when an item was just stolen** (`:4757–4764`). BG2 pickpocket failure makes the
  victim hostile via `AttackedBy` with **no trigger** (`:4730`; the 0x5d trigger is
  EE-only). All three are laws in the code, all three are tested.
- **Skills are a host seam.** `actor.thieving = {lockpicking, traps, pickpocket,
luck}` replaces reading the legacy ×10 CRE skill bytes; `interaction.js` gating
  prefers the seam, falling back to `cre.skills` for hosts that attach one.
  Stats/level/gold read `actor.X ?? actor.cre?.X ?? 0` (cre fields land at area
  boot, host-set model fields win).
- **Real-disc facts corrected the round-31 dig**: `SLOTTYPE.2DA` EFFECT is column 4
  (not 6) — BG2 fist slot 10, left 9, melee base 38; demo XPBONUS has no PICKPOCKET
  row (steal XP = 0 in BG2 demo), DISARM_TRAP L1 = 1000. STRMOD/STRMODEX load
  through the ported `ReadAbilityTable` (`Interface.cpp:138–164`) column-major,
  including its row-0-"fix" quirk (unreachable on real tables, tested anyway).

Authority: law bodies verified line-by-line against `_refs_/gemrb-master`
(`core/Scriptable/Highlightable.cpp`, `core/Scriptable/Container.cpp`,
`core/GameScript/Actions.cpp`, `core/Interface.{h,cpp}`, `core/Inventory.cpp`,
`core/Game.cpp`, `core/GameData.cpp`) and tables from the BG2 demo disc
(`GRB_TEST_DATA=1` tests). Full behavior detail: [`mechanics/characters/thieving.md`](../../../../packages/engine-docs/mechanics/characters/thieving.md).

## 2026-11-08 — area-entry placement law (no more random PC spawn) + failure logs carry area context

Task: user reported the PC landing "randomly in the middle" on area load, plus "make sure all failed resolvers are actually logged! and visible in debug console!" with area names in reports.

- **New `packages/sim/src/entrance.js` implements `Map::MoveToNewArea` verbatim** (`Map.cpp:258–338`): named ARE entrance → pos+face with the ±32 px compass x-offset (`:323–326`); miss → ERROR + direction-flag fall-through (`Map.h:105–109` ADIRF); no direction → GemRB's WARNING + far-corner (upstream comment: crashes). Law + deviations in [`mechanics/world/area-placement.md`](../../../../packages/engine-docs/mechanics/world/area-placement.md). Replaces our invented `spawnPixel` spiral — the actual bug the user saw. Travel transitions already fed the region's entrance name into `loadArea`, so doors now exercise the law for real.
- **Deviation — dropdown/first load emulates `ADIRF.CENTER`** (GemRB extension, `Map.h:109`): WMP worldmap travel isn't ported, so there is no source-side direction to carry; GemRB would take the "invalid direction" corner path for a load that doesn't exist upstream. Center is the sane host choice and is _deterministic_, unlike the old heuristic. Center alone still landed on impassable ground on AR0601 (measured: exact center cell blocked), so `snapToWalkable` spirals the PC to the nearest passable searchmap cell after the law and logs the move — details in [`mechanics/world/area-placement.md`](../../../../packages/engine-docs/mechanics/world/area-placement.md).
- **Every resolver failure now identifies actor + area + position.** `loadActorSprite` warnings (`sprite-nobody/nobam/nostand`) dedupe **per actor instance** (was per resRef — one shadow thief silenced its eleven siblings) and carry `@AREA pos(x,y)` + animId + creResRef. `Scriptable.areaId` (set by area-boot) flows into `describeActor` as `@AR0603`, so the "no handler for action {}" family and all owner-labelled warnings are locatable; the once-keys became `${areaId}:action-${name}` so an opcode failing in two areas reports twice.
- **Placeholder-disc actors in AR0603/05/04 are a data gap, not a suffix bug** (measured): `data/CREAnim.bif` — home of NSIM/NSIW/MSHD/MDKN/MWER/MOGN/MIMP/MSIR/MSPI/NFAM — never existed on the demo ISO (`7zz l | grep -ic creanim` → 0); upstream GemRB renders nothing there either. Census, the full `GetAnimResRef` type-dispatch table (23 BG2 types incl. t19 `TWO_FILES_4`'s literal `g1`), and the animID-0 "Invalid or nonexistent avatar entry" law (`CharAnimations.cpp:615–641`, matches Frennedan) are recorded in [`mechanics/presentation/avatar-selection.md`](../../../../packages/engine-docs/mechanics/presentation/avatar-selection.md). Remaining engine work: t0/t2 suffix laws for the shipped CHMB1/CDMW1/CDMB1/CHFW1 families.
- **Thieving laws dug and recorded** in [`mechanics/characters/thieving.md`](../../../../packages/engine-docs/mechanics/characters/thieving.md) (lockpick/bash/detect/disarm/steal + LuckyRoll + strmod bend column) so the implementation round cites docs, not C++ (AGENTS.md law 10).

---

## 2026-11-08 — interaction model: ARE containers on the map, click law + right-click float menu

Task: AR0602 ground items were painted but not pickable, and clicks did not match expectations
(left click attacked; far targets acted instantly). Two model layers landed; the viewer stayed a
projection. Details in [`mechanics/world/containers.md`](../../../../packages/engine-docs/mechanics/world/containers.md) and
[`mechanics/interface/interaction.md`](../../../../packages/engine-docs/mechanics/interface/interaction.md) — the decisions that needed recording here:

- **Ground "items" are ARE CONTAINER blocks, not ITEM blocks** (`AREImporter.cpp:790`: ITEM rows
  are container _contents_; piles are `IE_CONTAINER_PILE` containers, `TileMap.h:16`). So ARE
  CONTAINER blocks are now mounted as `GroundContainer` instances on `AreaMap`
  (`packages/sim/src/containers.js`) and picking follows `TileMap::GetContainer`
  (`TileMap.cpp:175–197`: insertion order, half-open bbox, pile = bbox + skip-if-empty, outlined
  = even-odd polygon hit). The viewer's raw-block overlay is unchanged (it draws what ARE says).
- **Random treasure resolves at mount** (`RandomTreasure`): mirrors `ResolveRandomItem`
  (`Interface.cpp:3407`) called from `ReadItem` (`Interface.cpp:3229`) at load time, including
  WeightOdds parity+label law, gold→`MISC07`, `*` stacks and `no_drop` drop-out. We need an
  explicit `hasItem` probe because we have no full `GameScript::Items` registry.
- **New `packages/sim/src/interaction.js` is the click law as data**: hover hostility/talkability
  (`GameControl.cpp:1435–1462`), left-click cursor mode → action (`:2282–2294`), walk-first for
  pickables (`:2313`), steal refusal `> EVILCUTOFF` (`Actions.cpp:4692`). This means the menu,
  the default action and future script guards can never disagree.
- **Deviation — `INTERACT_RANGE_PX = 48` + walk-then-act**: GemRB never range-checks a click
  (`GSUtils.cpp:1512–1560` just queues `WA_*`); for a first-look web sim a click should visibly
  _walk over and then_ act, so arrival (`destination === null`) executes the pending action
  inside the range gate. Documented inline.
- **Deviation — left click never attacks** (hostile default = walk); attack/steal are menu-only.
  Single-click crime prevention on a touch-first UI. **The right-click float menu itself is a
  deviation with precedent**: BG2 has no such menu (cursor modes instead), but PST's float menu
  is the same idea; its content is `availableActions`, i.e. still the law, never the view.
- **Journal emptiness is correct behavior, not a bug**: disc census of AR0602 found 23 dialog
  owners (12 hold literal `"None"`, 11 real DLGs) / 313 transitions with **13**
  `DLG_TR_JOURNAL`-flagged ones (Rielev, dryads, djinni, a golem) — so journal entries _become_
  possible by actually talking, and a fresh state is legitimately empty until one runs.
  (An earlier probe claimed "zero flags": its constant imported as `undefined`, `x & undefined`
  is 0 — a census lesson worth keeping.) Recorded in the interaction spec. Dialog "(…)" text
  was a real bug — the viewer never assigned `g.tlk`; fixed.
- **Walk-then-act is order-time gating only**: the queued action runs on arrival
  (`destination === null`) without a second strict range re-check — the nav grid parks within a
  cell (12 px) of the goal circle, and GemRB has no range gate at all (`GSUtils.cpp:1512`).
  Fixed with it: `Movable.doStep` now evaluates arrival after a zero-length path (a degenerate
  goal path used to leave `destination` set forever), plus a cell-slack + no-progress guard in
  the goal re-plan (`movable.js`, `evaluateArrival`).

## 2026-11-08 — stat-mods wiring: recompute-every-tick law goes live, conditional NOT_APPLIED tombstone

Task: make the effect queue actually move stats (spec
[`mechanics/characters/stat-modifiers.md`](../../../../packages/engine-docs/mechanics/characters/stat-modifiers.md) is the law; cites there, not
re-dug here). Four wiring points: `map.js updateEffects` runs the
`resetStats → fxqueue.refresh → endPass` bracket per actor per tick
(Map.cpp:1602–1609 → Actor.cpp:2890–2894), `area-boot.js` seeds
`StatTable` BaseStats from the CRE (str/int/…/chr at `cre_v1.js`
offsets 0x28–0x2e) plus the `MOVEMENTRATE = 9` fallback law
(Actor.cpp:403–427; moverate.2da deferred to phase 6), `Movable.speed()`
reads the MOVEMENTRATE _stat_ (bare host-built actors keep their old
`movementRate` fallback), and `spells.js OPCODE_HANDLERS` gained Haste
(16/17), Slow (40) and the six main-ability *Modifier opcodes
(6/10/15/19/44/49 → WIS/CON/DEX/CHR/STR/INT).

**Design decision (deviation already in the spec, now implemented):**
`EffectQueue._applyStep` tombstones `FX_NOT_APPLIED`/`FX_RESULT.ABORT`
effects with `JUST_EXPIRED` **only when the timing mode is
INSTANT_PERMANENT**. Upstream's switch falls through, so damage-mode
declines die like damage; but the Slow handler's Hasted branch returns
`FX_NOT_APPLIED` (FXOpcodes.cpp:2258–2262) _precisely so the effect
stays queued_ and re-applies next tick onto the base-cured, now-unhasted
target — the two-pass cancellation. A blanket tombstone would have
killed that. Haste/Slow remove each other by **opcode**
(`removeAllEffectsByOpcode`, EffectQueue.cpp:1321–1328), not ResRef
(spec deviation 1). `newStat` PERCENT replaces from Base — which is
what makes haste's `newStat(251, 200, PERCENT)` idempotent under the
per-tick re-apply without drift.

Tests: `packages/sim/test/stat-mods.test.js` (12) — recompute-law
idempotency across double ticks, SetBase bonus carry (Actor.cpp:2555–2570),
clamp law (upper via `maximum_values`/BG2 25, no lower clamp — Uint32
underflow is law), `newStat`/`newBase` MOD_* switch incl. DIVISIVE/MODULUS
zero-guards, both haste/slow cancellation orders, expiry reverting a tick
after the tombstone pass (the handler still runs that pass,
EffectQueue.cpp:1212–1216), and `Movable.speed()` following the stat.

Gotcha recorded: `applySpellEffects`' `world` argument doubles as the
first-apply `game` (spells.js:625) — harnesses need `gameTime` +
`time.ticksPerSec` on it or `PrepareDuration` yields NaN and timed
effects never expire.

---

## 2026-11-08 — GemRB unit-test oracle: replay upstream C++ tests against our parsers

Request: test the C++ parser code's data and make sure the JS parses the same
way — so we **vendored GemRB's own unit-test corpus**
(`_refs_/gemrb-master/gemrb/tests/resources/{2DAImporter,IDSImporter}`, GPL
like this repo) into `packages/core/test/fixtures/gemrb-oracle/` and ported
every `EXPECT_EQ` of `Test_2DAImporter.cpp` / `Test_IDSImporter.cpp` 1:1 into
`test/gemrb-oracle-2da.test.js` / `gemrb-oracle-ids.test.js` (C++ expectation
kept in each comment). Each suite runs twice, mirroring the upstream
`INSTANTIATE_TEST_SUITE_P(... Values(plain, encrypted))`. IESDP
(`docs/refs/iesdp/file_formats/ie_formats/{2da,ids,encryption}.txt`) was read
for corroboration; the upstream fixtures + C++ assertions are the law, IESDP
the cross-check.

New subsystem — **transparent XOR encryption** (`formats/encr.js`): shipped
text resources (mainly IDS) can carry a `0xFFFF` magic (`DataStream.cpp:19–33`)
followed by a body XOR'd with the 64-byte `GEM_ENCRYPTION_KEY`
(`DataStream.cpp:11`, byte-identical to IESDP `encryption.txt`) keyed by
_decrypted-stream position_. **Deviation:** GemRB calls `CheckEncrypted` in
each importer's `Open()` (per-importer); we decrypt once at the
`ResourceScheduler` byte boundary, so every consumer sees plaintext — no real
IE format starts `FF FF` at offset 0, the same unambiguous-marker assumption.
The KEY/BIF container _readers_ intentionally bypass it.

Three parity fixes the oracle forced:

1. **IDS first-wins** (`IDSImporter.cpp:36–52`): our `Map.set` loop was
   last-wins. Census over the BG2 demo KEY's 44 `.ids` (2888 pairs): 17
   duplicate-symbol pairs, **11 resolve differently** first-vs-last
   (`RACE.SHADOW` 132 vs 149, `PROJECTL.ARROW` 1 vs 5) — a real behavioral
   fix. `symbolToValue`/`valueToSymbol` now keep the first occurrence;
   GemRB's backward _last-wins_ scans are exposed as `findString`
   (prefix match, `strnicmp`, :71–83) / `findValue` (:85–91), plus
   `symbolAt`/`valueAt`/`pairCount`/`highestValue` over the ordered pair
   list. A physical first line starting with `I` is the optional
   `IDS V1.0` header GemRB skips (:75–80; IESDP ids.txt) — now skipped.
2. **2DA `"*"` → default** in `getField`/`queryField`
   (`2DAImporter.cpp:110–112`) — the wildcard cell.
3. GemRB-shaped numeric accessors on `Table2da` (`queryField`,
   `columnCount`, `rowIndex`, `columnIndex`, `rowNameAt`, `columnNameAt`,
   `findTableValue` with `valid_signednumber` semantics, `2DAImporter.cpp:93–183`)
   so upstream expectations can be asked verbatim.

Accepted, documented deviations (in the test-file headers): symbols stored
upper-case (GemRB lower-cases; all lookups case-insensitive); `undefined`
where C++ returns `""`/`-1`/`npos`; `size` counts unique symbols,
`pairCount` mirrors `GetSize()`; our tokenizer splits on any whitespace
(GemRB's `Explode(…, ' ')` is space-delimited — matches upstream CI
expectations, incl. the tab-separated `MADNESS` fixture row → 2 columns);
GemRB tolerates a wrong `2DA` signature with a warning, we still throw
`BinaryFormatError`.

## 2026-11-08 — Dialog harness page, and where the demo's dialogue actually lives

Second debug page from the same request: `apps/web/dlg-harness.html` (header
**dialogs…** button) renders every DLG an area references — parsed by
`parseDlg` (`plugins/DLGImporter/DLGImporter.cpp`, v1.0 vs v1.0.4 header
quirk already ported) with NPC/player text resolved through `dialog.tlk` and
transition flags decoded from `Dialog.h` `IE_DLG_TR_*`. It decides nothing
(law 5) — it exists so the dialog-system port can be pointed at real
dialogue instead of hand-made fixtures, and so TLK rendering can be eyeballed
per state.

Measured (BG2 demo, whole install): **only four areas reference actor
dialogs** at all — AR0700→`HAQUATG`, AR1201→`HGFLEE`, AR2201→`UDDROW01`,
AR2401→`UDELF01`/`02`/`03`; the remaining renderable areas' ARE actors have
empty dialog slots (the swamp/mephit start areas are all `0`/`NONE` — the
same "no resref" law as scripts, `Scriptable.cpp:120–136`). So the harness
defaults to AR0200 (demo start, deliberately showing an empty census) and
`?dlg=NAME` loads any DLG directly; e2e uses AR0700. `HAQUATG` (Candlekeep
storekeeper, v1.0.4) decodes 3 states / 3 transitions with 3/3 TLK lines and
zero errors — good enough as the standing parse smoke-test until the
dialog-runner itself lands.

`INVALID_STRREF` (0xffffffff) cells render as `—` and are excluded from TLK
totals: it means "no string field here", not "string missing".

---

## 2026-11-08 — Script harness page, and the 0x4000 law inside TRIGGER.ids

User request: "maybe we need several more debug/test pages in web to actually
make it much easier to test different creatures palettes animations script
dialogs etc". This round lands the **script harness**
(`apps/web/scripts-harness.html|js`, header **scripts…** button): pick an
area, it decodes every compiled BCS the area references — area script, ARE
actor overrides, CRE script slots — and prints each IF/THEN block with every
trigger/action id resolved through `TRIGGER.ids`/`ACTION.ids`, unresolved ids
highlighted and tallied per area. (Dialog browsing is next.) Pure host tool;
law 5 — it reads engine data, decides nothing.

Two law/finding diggings came out of first use:

- **TRIGGER.ids bakes the condition flag into its values.** The demo's
  `TRIGGER.ids` lists condition triggers with the `0x4000` TF_CONDITION bit
  _in the stored id_ (`0x400A Alignment`, `0x400B Allegiance`, …), while the
  compiled BCS masks it off into `isCondition` and keeps `id & 0x3fff`
  (`ParseBCS.cpp:127`, mirrored in `packages/core/src/formats/bcs.js`). So
  id→symbol display must resolve `rawId` first, falling back to the masked
  `id` — resolving the masked id alone leaves most conditions "unknown".
  (This is display-side only; the evaluator table is keyed masked, as GemRB's
  is.)
- **`"NONE"` is not a script.** `Scriptable::SetScript`
  (`Scriptable.cpp:120–136`): "NONE is an 'invalid' script name, seldom used
  to reset the slot" — never loaded (outside `UseAsLibrary`). `area-boot`'s
  `NO_SCRIPT` set already applies the law; the harness's first draft missed
  it and produced a bogus decode error for resref `None`.

Measured coverage (first scripted-area census): **AR0601 — 7 scripts
(9 actors), 23 response blocks, 55/55 trigger occurrences and 52/52 action
occurrences resolved** against the demo's ids tables; i.e. this area needs no
unported opcode. The harness's summary line makes that measurable for every
area, which is exactly the question the script-runner port needs answered
next.

Incidental fix (caught by e2e): the viewer's header `#status` used to wrap
the toolbar to a third row when its text grew (e.g. `· PAUSED`), resizing
`#view` under mouse coordinates captured earlier — a stale-bbox right-click
in the creature-inspector test started landing on the header once the new
**scripts…** button narrowed row 2. `#status` now owns its header row
(`flex-basis: 100%`), so toolbar height is constant regardless of status
length. (Lesson: with `flex-wrap: wrap`, `min-width: 0` alone cannot stop an
item moving to the next line — line breaking happens before shrinking.)

---

## 2026-11-08 — Creature inspector: attach the parsed CRE as a diagnostic projection

User request: "get all info about the creature on click or on keypress … so
we can know if info is got/parse/stored/shown/updated correctly (hp/mp/armor
/actions points/class/race/items etc.)". Web-host affordance — GemRB has no
equivalent screen (closest is `debug`-overlay text), so this whole feature is
a documented deviation; the law below is only in how we _read_ engine data.

- **`actor.cre = cre` (sim)** — GemRB decomposes the CRE at load
  (`CREImporter::ReadV1Header` fills `Actor`/`BaseStats`; the CRE struct is
  not kept). We mirror only the fields the simulation reads today and attach
  the _whole_ parsed `Cre` as a read-only projection the inspector renders —
  until full stat wiring lands (§0 pending), it is the complete parsed
  record, and the inspector doubles as proof of the parse step.
- **APR display law** — `numAttacks` is stored in CRE bytes; GemRB computes
  `apr = stored × 2; if (apr > 10) apr -= 11` (`CREImporter.cpp:1303–1305`)
  and the GUI prints `apr/2`. `aprDisplay()` in `apps/web/creature-info.js`
  reproduces both; stored bytes are shown alongside for cross-checking.
- **IDS names through the scheduler** — the demo ships no loose `.ids` (BIF
  packed); `loadIdsTables()` resolves `class/race/sex/alignment/ea` via
  `scheduler.getText(file, TYPE_BY_EXT.ids)` like the trigger/action ids in
  main.js; a missing symbol falls back to the raw number.
- **UI law** — selection + open/closed are `inspect` store state; content is
  a snapshot rebuilt from engine state by `creatureSnapshot()` and _pushed_
  by main.js every 500 ms while open (law 5: DOM never owns state). Triggers
  are `i`-on-hover, shift-click and right-click (deviation: GemRB has no
  inspect key; right-click's run-toggle is not ported, so `pointerup` now
  orders only for `e.button === 0`).

## 2026-11-08 — PALETTE=0 bodies rebuild a paperdoll palette (root cause #2 of the "rainbow" reports)

With the avatar table law in place, Shadow Thieves (`CHMB1`), duergars
(`CDMB1`/`CDMW1`) and the mage `MDGU1` were still rainbow on AR0602. Dig:
their avatar rows carry `USE_PALETTE = "0"`, and `SetupColors`
(`CharAnimations.cpp:496–553`) then **replaces** the embedded BAM palette with
`SetupPaperdollColours(Colors, type)` (`:551`, full law in
[`mechanics/presentation/avatar-selection.md`](../../../../packages/engine-docs/mechanics/presentation/avatar-selection.md)). Those embedded
palettes are dummy gradient bytes by design — decoding with them is the
rainbow. Decisions:

- **Rebuild in pure core, fetch in the host.** `packages/core/src/formats/
paperdoll.js` (`palettesFromImageRows` + `setupPaperdollPalette`) has no
  I/O; `apps/web/sprites.js` resolves `mpalette.bmp` through the scheduler
  (`palettes16()`, cached per scheduler) and hands the result to
  `Bam.decodeFrame` as a palette override (`bodyPaletteFor`). Keeps rule 4
  and lets Node/headless hosts reuse the same core math.
- **Gradient table = `mpalette.bmp` via `decodeBmp`, one palette per BMP row**
  (clipped to 12 entries, `Interface.h:643–662`); the ini key `Palette16` is
  read from the vendored `bg2ee/gemrb.ini` by convention and hardcoded in the
  host fetch (deviation). Row order is a **direct top-down mapping, no flip** —
  settled empirically against the Shadow Thief's colors.
- **Non-`"0"`/non-`"1"` palette types are not ported** (GemRB's
  `"{Base4}_{pal2}"` special file, `:518–548`): the demo census only uses 0/1
  (deviation, unreachable there). Missing `mpalette.bmp` → `null` → keep the
  embedded palette (deviation from GemRB's UB).
- **CRE colors ride the sim actor.** `cre.colors` (7 body-palette bytes at
  `0x2C8`, `CREImporter.cpp:849–858`) is seeded onto `actor.colors` in
  `packages/sim/src/area-boot.js`; the `randcolr.2da` `SetupColor`
  randomization is a pass-through because the table is absent from the demo
  (same observable behavior as upstream on this install). PCs have no GAM
  colors → zero defaults, matching GemRB's zero-initialized `Colors`.
- `MaybeUpdateMainPalette`'s periodic reseed (`:281–292`) is skipped (deviation:
  nothing in GemRB.js mutates `Colors` at runtime yet).

Tests: `packages/core/test/paperdoll.test.js` (golden 256-entry buffer incl.
the `0xa8..0xaf` gap the first leather loop leaves) + `bodyPaletteFor` in
`apps/web/sprites.test.js`. Visually verified on AR0602: Shadow Thief and
duergars render in paperdoll colors.

## 2026-11-08 — Vendored `unhardcoded/` tables + the real avatar law replace the demo-prefix ladder

The viewer picked body animations from a hand-written per-area prefix map
plus an `AM`-fallback guess. Measured against BG2 demo data that ladder was
wrong twice over: clay golems rendered as the corrupt-palette `MOHG` family
(the user's "rainbow characters"), and every humanoid paperdoll creature
(duergars, shadow thieves, mages) fell off the map entirely. Root cause is
that the real selection data **shipped inside the original executable** —
GemRB vendors it as `unhardcoded/`. Decisions:

- **Vendor `unhardcoded/{bg2ee,shared}` into `packages/core/src/data/` and
  commit it.** Second sanctioned license exception (AGENTS.md #2): GemRB's
  own GPL-2.0+ engine tables, provenance pinned to upstream commit
  `cf82209b…` in the file headers. Text tables ride as latin1 template
  strings, binaries (`.pro`, `.itm`, …) as `{b64}` decoded lazily; `.pal`
  files are skipped (not needed, would balloon the diff). Update script:
  `scripts/vendor-unhardcoded.mjs` (kept, rerunnable).
- **`StaticSource` mounts last** (`Interface.cpp:393–401`: `unhardcoded/
<gameType>` then `unhardcoded/shared` sit at the very bottom of the
  source-priority stack), so any game/override-shipped `AVATARS.2DA` wins
  over the vendored copy — verified by a test that installs an override
  table.
- **`stanceAnimRef` implements GemRB's stance→(file, cycle) laws** — VHR2
  (type 4), LR (2), LR3 (5), TWENTYTWO (6) and CODE_MIRROR (0) — with the
  table-load path (`LoadTable` + `stances`/`bloodclr` merges) and the
  AnimID floor-scan (`CharAnimations.cpp:615–641`). Full law tables in
  [`mechanics/presentation/avatar-selection.md`](../../../../packages/engine-docs/mechanics/presentation/avatar-selection.md). Deviations, each
  commented in `packages/core/src/avatars.js`: weapon-dependent stances need
  CRE equipment parsing (deferred) → `null` → host structural fallback keeps
  the creature visible where GemRB would draw nothing; CODE_MIRROR's
  HEAD_TURN coin flip is deterministic; the two-handed READY branch and the
  `ONE_BYTE_ANIMID` quirk (PST-only) are handled/noted; `walksnd`/`shadows`/
  `wingbuff` merges and the desktop `resdata.ini` pass are skipped (audio/
  cosmetic). This supersedes “AR0602 body sprites: probed demo map + `AM`
  actor-anims fallback” (2026-11-07): the `AM` probe survives only as the documented
  last-resort fall-through, effectively unreachable with the vendored table.
- **Unported types fall through to the host's structural scan, not to
  invisibility.** GemRB draws nothing for a row whose law it can't satisfy;
  we keep drawing the old `bodyLayout` guess (deviation: visibility during
  the port, revisit as types/paperdolls land).

## 2026-11-07 — Stat mods: port the per-tick recompute, not an undo stack

Every "timed bonus" engine has a bookkeeping problem: how does the bonus
disappear. GemRB answers: **it never undoes anything.** Every map tick
`Actor::RefreshEffects` resets `Modified = BaseStats` and re-applies all live
effects from scratch (`ResetStats` `Actor.cpp:2669–2699` + `ApplyAllEffects`
`:2767`), so `Modified` is always `Base + Σ(live contributions)` and expiry is
just "not re-applied anymore". Law in [`mechanics/characters/stat-modifiers.md`](../../../../packages/engine-docs/mechanics/characters/stat-modifiers.md).
Decisions:

- **Port the reset pass into `map.updateEffects`, keep `EffectQueue` as-is.**
  The queue was already the storage-of-truth; adding `StatTable.resetStats()`
  before `fxqueue.refresh(game)` mirrors `Map::UpdateEffects`
  (`Map.cpp:1602–1609`) without touching effect bookkeeping. Handlers get
  idempotency for free (they re-run at full strength every tick) and
  save/loads only serialize the queue (`Actor::AddEffects`,
  `Actor.cpp:2703–2721`).
- **The oracle checkout disagrees with public-GemRB memory; trust the
  checkout.** `ModifyStat`, the `ModType` enum and the `0xAE/0xB2` "stacking"
  handlers do not exist here — stat mods are `Actor::NewStat/NewBase` with
  the `MOD_*` table from `Actor.h:62–73`, dispatched by the `STAT_MOD`/
  `BASE_MOD` macros (`EffectQueue.h:101/108`; `Parameter2` _is_ the
  ModifierType). Opcode numbers likewise come from the IESDP mirror
  (`docs/refs/iesdp/opcodes/bg2tob.txt`): STR 44 / CHR 6 / CON 10 / DEX 15 /
  INT 19 / WIS 49 / **Haste 16 / Slow 40** — upstream's `//10`/`//28`
  declaration comments are hex and match.
- **Haste works by multiplying MOVEMENTRATE (stat 251) by 200% every tick**
  (`FXOpcodes.cpp:1564`); this is the showcase for the recompute law, and it
  plugs straight into `Movable.speed()`'s `1500/rate` inversion. APR bonuses
  (`Actor.cpp:2838–2848`) are recorded in stats but not consumed — the sim has
  no attack pipeline yet (declared deviation, same for reverse-to-hit,
  RULES_3ED exclusion logic, strength dice rolls, and PCF side effects).
- **Haste↔Slow cancellation is ported by opcode, and Slow's two-pass
  semantics are kept verbatim**: applying Slow to a Hasted target cures the
  state, removes the haste effects, and returns without slowing — the queued
  Slow applies next tick (`FXOpcodes.cpp:2247–2270`). ResRef-based spell undo
  (`EffectQueue.cpp:1421–1470`, the `0xffffffff - Parameter1` inversion)
  stays backlog with item/spell removal.
- **CRE V1 abilities (0x28–0x2e) seed `BaseStats[36–42]`** at actor boot so
  `+1 Sword of Sharpness`-class data has something to modify;
  MOVEMENTRATE seeds the documented fallback 9 (`Actor.cpp:403–427` law)
  pending `moverate.2da` wiring.

## 2026-11-07 — Projectiles: spells cast-end through a real `.PRO` flight; area explosions deferred

`spells.js` blamed "PRODIR.2da missing on the demo disc" for applying spell
effects at cast end. Digging disproved it: GemRB externalized the table into
**`projectl.ids`** (`core/ProjectileServer.cpp:55–82`, demo ships it, 154
rows) and loads `.pro` records through PROImporter; missing resrefs fall back
to a blank default at Speed 20 (`:78–92`, `Projectile.h:232`). `Scriptable::SpellCast`
**always** spawns a projectile at cast end (`Scriptable.cpp:834–859`) — even
`ProjectileAnimation 0` flies the invisible default — and the effect block
lands at impact via `Payload`/`ProcessEffects` (`Projectile.cpp:411–517`).
Law + layout in [`mechanics/magic/projectiles.md`](../../../../packages/engine-docs/mechanics/magic/projectiles.md). Decisions:

- **`pro.js` lives in core, the server + runtime in sim.** Decode is
  platform-free (mirrors PROImporter field order incl. its two `seek(172)`
  hops); `projectl.ids` loading goes through the async scheduler, so the
  registry belongs where resources are injected. `parseIds` already exposes
  `valueToSymbol` — the `0xNNNN RESREF` rows map index→resref with no new
  parser.
- **Tick-resolution motion instead of GemRB's ms lerp.** We accumulate
  `Speed/2` px/tick (the importer-side `slowDownFactor = 2`,
  `Projectile.cpp:746–751`) on a float; GemRB's sub-pixel lerp only affects
  drawn positions between ticks, not impact timing at constant ticksPerSec.
  Documented in spec §7.
- **Cast-end wiring is opt-in per map.** `castSpellEnd` spawns the projectile
  only when the caster is on a map and the cast is target-actor-directed;
  worlds without a projectile server (unit harnesses) keep the round-3
  direct-apply, so existing suites run unchanged. Area-extension projectiles
  (fireball et al., `SpawnChildren` law `Projectile.cpp:1490–2044`) also take
  the old route — the explosion fan-out lands next.
- **RNG roll moves to impact.** Deliberate correction: GemRB rolls the queue
  probability when the queue reaches the target (`AddAllEffects` on impact),
  which is exactly where we now roll.

---

## 2026-11-07 — EffectQueue ported as one module (`packages/sim/src/effects.js`); spells.js stops dropping delayed/persistent effects

The old spell path accepted only INSTANT_\* modes and logOnce-dropped every
delayed/persistent effect (a documented stub). Now the fx store itself is a
port: `EffectQueue` class with GemRB's five static timing tables, the
`ApplyEffect` state machine (first-apply duration prep, delayed onset →
triggered mode, expiry → JUST_EXPIRED tombstone, result bookkeeping), and
`Cleanup`. Full law + cites in [`mechanics/magic/effects.md`](../../../../packages/engine-docs/mechanics/magic/effects.md) §2.
Decisions:

- **Handlers are injected, not imported.** `EffectQueue(handlers, owner)`
  takes GemRB's `globals.Opcodes` table (`OPCODE_HANDLERS` stays in
  `spells.js`); spells.js → effects.js is a one-way import (no cycle), and
  the queue module keeps zero coupling to opcodes/stats.
- **Per-tick re-apply is law, idempotence is the contract.** Map.cpp:1602 →
  `refresh()` re-runs every live handler each tick (RefreshEffects model),
  so persistent handlers must be idempotent — documented in the constructor
  JSDoc. Only self-expiring effects (damage returns FX_NOT_APPLIED per
  FXOpcodes.cpp:1412) flow through today, so the loop is inert in practice.
- **Two first-apply bugs caught by testing against the C++ structure:**
  GemRB's duration prep is TWO INDEPENDENT if-chains (:1168–1194) — the
  mode-0→ABSOLUTE rewrite at :1173 deliberately falls through to
  `PrepareDuration`; flattening them into one chain broke 0-duration
  effects. And `TriggeredEffect` takes an _ieByte_ (:301–306), so the 0x1000
  ABSOLUTE flag dies on the transition; a refreshed mode-3 effect lives on
  as mode 0 with an absolute Duration, never re-prepared (first_apply=0).
- **Deviations:** queue attaches lazily to the target (`Actor` ctor in GemRB
  always owns one); removal by object identity instead of GemRB's record
  `operator==` (single-writer call sites); no CheckImmunity/MR/saves (stat
  system pending) and no target fan-out (Interface::ApplyEffectQueue copy
  semantics pending — the fx moves onto the preset target's queue).
- Damage stays applied exactly once: NOT_APPLIED → tombstone → never
  persisted; e2e spell-damage passes unchanged.

## 2026-11-07 — Creature animation bugs: BAM V1 FLT remap in core, probed layout families in view, art fallback

"Actors use sprites of other creatures, walk-cycle while standing" was three
separate things, dug and fixed in one session (full law + cites in
[`mechanics/presentation/animation-stances.md`](../../../../packages/engine-docs/mechanics/presentation/animation-stances.md)):

1. **Core format bug (fixed in `packages/core`):** BAM V1 cycle `firstFrame`
   indexes the FLT, not the frame array (`BAMImporter.cpp:233–247` CacheFLT;
   `AnimationFactory.cpp:36/:54` resolves `frames[FLTable[i]]`; BAM V2 =
   identity). Reading physical indices mis-slotted frames across cycles —
   wrong art per actor. `Bam.frameIndexOf`/`logicalFrameCount` now resolve
   every frame access internally; consumers keep logical indices.
2. **View layout law:** the ONE_FILE block law (`CharAnimations.cpp:1242/:1281`)
   applies per `avatars.2da` animation type (`CharAnimations.cpp:248`), absent
   from the demo → deviation: `bodyLayout` infers the family from the cycle
   count over a probe-verified ladder `[16, 9, 8, 5, 2, 1]`. The 54/63-cycle
   large-monster files store **9 orientations** (art probed into 9-cycle blocks;
   an 18/21 reading put the idle block on placeholder art — invisible otyughs).
3. **Walk-cycling standing actors is GemRB law** (READY/WALK share ONE_FILE
   block 1; spawn stance READY, `Actor.cpp:10713`), kept as-is. Demo monsters
   with art in a single block get the documented fallback idle → block 0 →
   first block with real art (`cycleForStance`) where GemRB would draw nothing.

New test surface: background-free creature sheet harness
`apps/web/anim-harness.html` + `e2e/anim-harness.spec.js` (layout family per
representative file, art per block, zero decode warnings, `?creatures=ALL`
sweep); `bam.test.js` FLT cases (btnsqr fixture + synthetic V1 with permuted
FLT).

## 2026-11-07 — AR0602 body sprites: probed demo map + `AM` actor-anims fallback + cached avatars table

The flight recorder's `sprite-nobody` warnings exposed that all 22 AR0602
monsters stayed dots. Measured facts from the demo KEY (probes deleted, rule
10): `AVATARS.2DA` is absent from the bundle; 11 544 BAMs ship, of which 196
match classic monster-body naming `^[A-Z]{4}G[0-9]$`; the animation BIFs
(`CHAAnim.bif`, `CREAnim1.bif`, `NPCAnim.bif`, …) live under `data/`, not
`override/`; and the demo ships **no humanoid/skeleton body art at all**
(no DROW/HUMN/SKEL-family resrefs — the Duergar, Shadow Thieves and SKELDED
stay dots, honestly warned). `resolveActorBody` (apps/web/sprites.js) became
a three-step ladder:

1. **avatars.2da floor lookup** — GemRB's real path, rows are hex animIDs
   and the body is the highest row ≤ the CRE's animation ID
   (`CharAnimations.cpp:616–637`, loader `:55–96`). The parse is now cached
   per scheduler (the table is static for a game lifetime).
2. **Demo body map**, keyed by CRE resref, extended with entries verified by
   decoding each candidate BAM (standing cycle with real frames): djinni/
   aasimar→MAIS (549 f), otyugh→MOTY, generic golems→MOGM / flesh
   golems→MOGH, Rielev→MEAE (earth elemental, 594 f), Ooze/Radiant mephits
   →MMST. Golems share animID 32519, which is why flesh vs medium is keyed
   on the CRE, not the animID.
3. **`AM`+4-hex-animID actor anims** (deviation: GemRB has no such fallback,
   it requires avatars.2da): the demo dryad family (animID 0x2000) ships
   `AM2000A1..A4/B1..B4` (192×150) and the howler (0x2300) `AM2300A`; we try
   `AM<hex>A1` then `AM<hex>A`. Guarded at animID ≥ 0x2000 because
   `AM0xxx`/`AM1xxx` resrefs in the demo are area spell-effect animations
   (AM0202A…), not actor bodies.

Monster body BAMs ship long 9–11-orientation blocks (MOGMG1 48 cycles) while
MMSTG1 has a single 40-frame block; `stanceBlocks`/`orientationCycle`
already tolerate both, and placeholder (1×1) frames inside a cycle are
skipped at decode (`MAISG1` orientation 22 decoded 1 of 11 — a static
genie). Browser-verified: the otyugh draws its three-tentacled art
feet-anchored at the sim position.

---

## 2026-11-07 — Flight-recorder logging: owner taxonomy, level policy, once() dedupe, #loglevel dropdown

Debugging the port means reading the log and knowing _what the world did_,
so the engine became a flight recorder: every event that can change world
state — variable writes, area switches and boots, dialog open/close,
walk/attack orders, combat results, ticks, resource hits/misses/recovered
breakage — is logged synchronously through the `mainLogger` singleton.
Levels follow GemRB's severity scale (`Logger.h:33–38` INTERNAL…DEBUG) and
its threshold semantics (`Logging.cpp:40`: everything above the set level is
dropped, INTERNAL never; runtime retuning is `SetMainLogLevel`,
`Logging.h:24` → our `logger.setLevel(name|number)`). Policy: ERROR =
required data missing/broken and a recovery that failed; WARNING = recovered
or degraded (BIF entry claimed-but-empty, tile index out of bounds, searchmap
parse failure); MESSAGE = world-visible events (`Vars k = v (was p)`, area
switch/boot, dialog start/end, walk/attack orders, LRU area unload, log-level
change); COMBAT = combat results and deaths; DEBUG = 60 Hz chatter (ticks,
scheduler cache hits/misses, exec'd actions, fired rules, sprite frames).
Owner taxonomy `[Scheduler KEY Sources ARE Sprite UI Engine Scripting Script
Action Vars Dialog Area Logger Movement]` mirrors GemRB's log-owner strings.

Two port additions, both documented deviations. (1) `logger.once(key,
level, …)` — per-key dedupe of repeated per-resource misses; GemRB has no
LogOnce (its importers rely on per-file caches, `Logging.cpp`), but the
biffless demo KEY alone indexes ~31k resources and a single frame's worth of
sprite misses would drown every other line, so the dedupe belongs at the
sink's door; the key is consumed even when the line is filtered. (2) GemRB
does **not** log scriptable-variable writes; our `Game.setVariable` records
`k = v (was p)` at MESSAGE anyway — the quest-state recorder is the difference
between reading a log and re-running the game to find a logic bug. The web
host exposes `#loglevel` (the select is a projection of the logger and writes
through on change; `?grbLog=` wins at boot), plus the `grbLogger` DevTools
handle. Pinning: `packages/core/test/logging.test.js` and
`packages/sim/test/logging.test.js` swap `logger.sink` (mutable by design)
and restore level+sink in `finally`.

## 2026-11-07 — Dig-once law: GemRB findings go to docs the same session

The same upstream questions (draw order, depth key, stance→cycle mapping)
kept costing fresh greps of `_refs_/gemrb-master`. New AGENTS.md rule 10:
anything dug out of the checkout is documented in-session with `File.cpp`
cites — mechanics → `specs/`, porting choices → this file — so future work
cites the docs instead of re-reading C++. First product:
[`mechanics/presentation/draw-order.md`](../../../../packages/engine-docs/mechanics/presentation/draw-order.md) (full `Map::DrawMap`
layer stack incl. its verbatim strategy comment at `Map.cpp:941–950`).
Measured ground truth that corrected assumptions: depth key is the actor's
**feet row `Pos.y`** (`Map.cpp:88–92`), not the searchmap cell row; overhead
text is drawn _after_ fog ("This must go AFTER the fog!", `Map.cpp:1172`);
ground item piles sit under living actors (`Map.cpp:125–131`). Consequence
applied: `drawSim` now painter-sorts actor sprites by ascending `pos.y`
(was: sim array order).

## 2026-11-07 — Animation clock: literal 15 fps `NextFrame` port; stance-block heuristic for body cycles

Two separate decisions. (1) The frame clock is ported near-literally from
`Animation::NextFrame` (`Animation.cpp:71–121`): `delta = 1000/fps` unsigned
int, `starttime = time` resync (not `+= inc*delta`), random first frame,
`Once` clamp — pinned by `apps/web/sprites.test.js` before use; our host
ticks these clocks on wall time (`performance.now()`), because GemRB animates
on `GetMilliseconds` even while scripts are frozen. (2) avatars.2da is absent
from the demo, so stance→BAM-cycle cannot come from the 2da; instead each
body BAM's cycles are grouped into **stance blocks** (same-`framesCount`
runs of 9 orientation cycles; block order stand→walk→attack→spell→die) — a
heuristic, visually confirmed on MAIRG1/MFIEG1/MMSTG1. If real avatars.2da
lands later, the 2da wins; the heuristic stays marked as such in `sprites.js`.

## 2026-11-07 — Canvas z-order law + per-layer error isolation

User-stated law, now encoded in `draw()`: **art bitmap → debug/grid dots →
sim sprites → world markers → system text**, all canvas; all DOM (HUD,
popups) above the canvas. Mirrors GemRB's own ordering (entities, debug
overlays, text last: `Map.cpp:1150–1173`). Each canvas stage runs inside a
`layer()` wrapper that catches and logs once per message: a throw in one
overlay must never blank the others (walk-sim once killed grid+entities by
being the only thrower).

## 2026-11-07 — Host HUD: grid dots on passable cells, room-scale fade; default area AR0602

Grid = subtle dots at **passable** searchmap cell centers (`base[]` terrain
flags only, never `current[]` stamps — the actor-free promise), 16×12 px cells
(`core/formats/searchmap.js` ← `Region.h:88–90`); alpha ramps with on-screen
cell spacing so the grid is only legible at room scale (≈1–2 rooms in view)
and fully gone when the whole map fits. New checkbox ids are API (rule 6):
`#follow` (free-scroll camera), `#grid`, `#hl-portals/#hl-actors/#hl-enemies/
#hl-chests/#hl-areas` (per-type highlight filters). Default boot area is now
AR0602 (richest object/trigger/enemy content) when no `?area=` is given. The
`hl-enemies` classifier treats **every non-party actor as hostile** — the
demo's hostility lives in factions/scripts we don't parse for the host;
documented deviation, replace when faction port lands.

## 2026-11-07 — Port order: literal structure first, tests lock it, then idiomatize

Asked whether wholesale transliterating GemRB's C++ (~199 k LOC core) to JS
would avoid logical drift. No: most of it is driver/GUI-scripting/plumbing
the browser gives us for free, its singleton state (`core->`, `gamedata->`)
violates the sim/host split (rules 4–5), and a line-for-line copy would
smuggle latent upstream bugs in as opaque JS. Every blocker hit so far was a
**data** problem (no avatars.2da in the demo, ARE orientation garbage, 1×1
placeholder cycles) — which a copy would hit too, since GemRB itself needs
those tables. What we _do_ adopt from the idea, as the per-subsystem order:
(1) port the upstream function near-literally — same control flow, same step
order, cites; (2) write careful tests pinning GemRB behavior against
GemRB/GPL fixtures or real demo data; (3) only then refactor toward idiomatic
JS/architecture. Decided while starting the sprite-animation port; already
the implicit practice, now explicit.

## 2026-11-07 — UI stack: Preact overlay windows; chrome is drag + resize by law

The web host's GUI layer is **Preact** (host-only — no component framework
in `packages/`), bundled by esbuild with automatic JSX
(`jsx: "automatic"`, `jsxImportSource: "preact"` on all three build paths:
`build:web`, `watch:web`, `scripts/dev-web.js`). Components live in
`apps/web/ui/`: `store.js` (tiny pub-sub stores; the host resolves TLK text
before pushing, so stores hold view-ready strings — the sim stays numeric),
`windows.jsx` (`WindowPanel`: title-bar pointer drag, eight resize handles,
viewport clamping, z-raise on focus, geometry persisted in
`localStorage["grb-win-<id>"]`), `overlays.jsx` (message window, journal
window, world-space bubbles).

- **Deviation (owner directive):** GemRB's `WindowManager` lays out fixed,
  per-GUIScript windows; here **every** UI window is mouse-draggable and
  mouse-resizable with per-window persisted geometry. Position memory keeps
  the behavioral intent (windows stay where the player put them) while the
  web build gains a convenience the original lacked.
- Preact 11's `hooks` bundle no longer ships `useSyncExternalStore`; we use
  a ~5-line `useStore` (`useState` + subscribe-in-`useEffect`) instead of
  pinning an older major for one hook.
- Message window = host-side twin of GemRB's chat window: sender name shown
  unless `DS_NONAME` (`DisplayMessage.cpp`). GemRB tints the name with
  palette16[4] from `colors.2da`; the CSS accent color is a documented
  stand-in until the palette is decoded.
- `#journal` keeps its e2e contract (id + BG2 section split) while moving
  onto `WindowPanel`; `#dlg`/`#status` stay vanilla DOM until migrated.

## 2026-11-07 — Node.js ≥ 26 (current LTS) is the supported runtime

`.nvmrc` pins 26; `engines.node` is `>=26`. Project owner directive ("use node
lts (26+ for now)"); development runs on v26.13.

## 2026-11-07 — Rendering split: pixels on canvas, all text/UI in DOM

World raster (background, sprites, spell FX, day/night tint) stays Canvas2D;
every window **and every world-space text popup** (overhead speech, damage
floats, trap/status/actionable-item labels, tooltips, debug controls) is DOM
above the canvas, windows being mouse-draggable + mouse-resizable with
persisted geometry. Rationale: GemRB itself splits `core/World` viewport
rasterization from `core/GUI`/`WindowManager` windows; DOM text gets crisp
fonts, hit-testing, a11y, and CSS animation for free, while the canvas stays
1:1 with the original's bitmap output. Popups remain **engine state**
(e.g. `Scriptable.overHead` ↔ `OverHeadText`) so headless parity holds — the
DOM never owns state.

## 2026-11-07 — Web UI framework: Preact, adopted incrementally

Owner picked Preact over Svelte. Reasons: esbuild compiles its JSX directly
(`jsx: automatic`, `jsxImportSource: preact`), so `apps/web` keeps its zero-
compiler-step build; ~3 KB runtime; React-like hooks for a small window/UI
layer. Scope rule for adoption: existing e2e-stable ids (`#status #dlg
#journal` …) stay vanilla until migrated; new windows (message log, world
popups) are Preact from day one. Window chrome is a reusable primitive so
future stats/inventory/spells/combat/quest windows reuse it.

## 2026-11-07 — Display subsystem ports master's normalized `DS_*` flags

`packages/sim` uses GemRB's `DisplayStringCore` flag model (`DS_WAIT`,
`DS_HEAD`, `DS_CONSOLE`, `DS_NONAME`, `DS_AREA`, `DS_SPEECH`, …;
`GameScript.h:30–43`), not legacy "message category" integers. Measured
ground truth: a scan of all 2 725 compiled `.bcs` in the BG2 demo shows
`DisplayString`/`DisplayStringHead`/`DisplayStringWait` store the strref in
`int0` and leave the object operand empty (→ GemRB falls back to `Sender`,
`Actions.cpp:1750–1764`); an older in-repo comment claiming `int1` was a
message category was fabricated and is removed. Host-side echo of the Subtitles
dictionary is skipped: BG2 ships Subtitles=ON and lacks the PST-only
`ONSCREEN_TEXT` feature flag, so the console/head routing in
`GSUtils.cpp:472–517` needs no dictionary gate for now.

## 2026-11-07 — Overhead text lives in the sim, fades in the view

`Scriptable.overHead` mirrors GemRB's per-scriptable `OverHeadText` slot
(`OverHeadText.cpp:21–28`: BG2 always replaces slot 0, empty hides it). The
engine records `{ strref, text, sinceTick }` only; expiry (6 000 ms) and the
alpha ramp follow the math of `OverHeadMsg::Draw` (`OverHeadText.cpp:134–159`)
but are computed **view-side** from the tick clock — GemRB's fade is likewise
computed at draw time, and keeping expiry out of the sim preserves
determinism and headless parity.

## 2026-10-31 — Sim is model, host is view; hosts inject display seams

`packages/sim` never touches DOM/canvas; dialog/journal/display events flow
through injected sinks (`game.onDisplayString`, `game.addJournalEntry`). The
strref stays numeric on the wire — only hosts holding `dialog.tlk` resolve
text. Decided while porting the dialog lifecycle; formalized here.

## 2026-10-25 — Quest journal: engine-side `Game.journal`, host-side layout

AddJournalEntry port lives in `packages/sim` (`Game.addJournalEntry`,
`GAMJournalEntry` per `Game.h:122–131`); section enum mapping BG2-style; the
browser overlay renders it in DOM. No journal _presentation_ logic in the sim.

## 2026-10 — GemRB parity law, behavioral port only

Every ported behavior cites upstream `File.cpp:NNNN`; deviations from the
original BG2 engine that GemRB itself makes (e.g. dialog auto-option quirks,
missing PST feature dictionaries) are reproduced only when BG2 data exercises
them, and are called out in code comments. Decided at project start;
reinforced whenever a spec was found to be wrong (e.g. the dialog
auto-option ordering, fixed by measured dialog.test.js traces).

## 2026-11-09 — rounds 59–63: the phantom boot dialog → the map activation law

Symptom on the web host: at AR0602 boot the party couldn't move and no dialog
panel was visible. Root cause: a fake always-true `See` + Manhattan-metric
`Range` let an EE greeting block (`See(LeaderOf(Myself)) &&
Range(LeaderOf(GroupOf(Myself)), 10)`, duergar chief ~90 ft away) fire
`StartDialogueNoSet` NPC↔NPC; the null-resref dialog was dropped, but
`DF_FREEZE_SCRIPTS` (Map.cpp:475) stayed engaged → movement lock. Three
decisions came out of it, all written into the new
`docs/engine/mechanics/world/area-activation.md`:

1. **Map script activation is the `has_pcs` area gate, not a visibility
   radius.** The user's "scripts shouldn't run where the player can't see"
   intuition was checked against GemRB: area scripts run area-wide while any
   party member is in the area (`InParty` scan + guard, Map.cpp:428–450);
   dormant NPCs wake on-screen or every 3 ticks (`Map::SetPriority`
   :2395–2430, `Actor::ForceScriptCheck` Actor.cpp:8390–8400); the near-PC
   behavior scripts _want_ comes from their own `See/Detect/Range` guards.
   We rejected adding a radius partition; we ported the gate + the guards.
   Deviation recorded: no hibernate partition in the sim yet (`runModeFor`
   always runs).
2. **`LeaderOf` = `objects.LastFollowed`, full stop.** Writers are only the
   follow/protect actions; `Game::JoinParty` never sets it, no GUIScript
   does — unfollowed town NPCs resolve it to null, and the EE greeting blocks
   gated on `See/Detect(LeaderOf(…))` never evaluate true upstream. Killed
   our `resolveObject` case-2 "group leader" fallback (round 61) which had
   resurrected the phantom dialog and inverted the banter.js swap law.
   `AttackedBy(LeaderOf(GroupOf(Myself)))` likewise evaluates false through
   the `DoObjectFiltering` null-chain (Matching.cpp:54–93/393–456).
3. **Spawn = ARE entrance.** Fresh-boot PC placement moved from ad-hoc coords
   to `map.entrances[0]` (deviation vs Start.py/enterVia state, noted), with
   the `ENTRANCE_X_OFFSET_PX = 2×16` law (Map.cpp:323–326) kept.

Also this batch: See/Detect/SeeCore/WithinRange/Range ported law-verbatim
(ellipse `Feet2Pixels`, `(int0+1)²`, DiffMode int1, `IE_VISUALRANGE 147`
seeded 28, LOS deviation); clock family `Time/TimeGT/TimeLT` + the
`Schedule` mask law incl. the upstream `TimeLT(1)`=hour-24-only quirk
(Triggers.cpp:3262–3288) pinned verbatim; `CheckStat` operand-slot law
(int1=stat, int0=value, **signed**, ENCUMBRANCE refused :2171) and the
unsigned XP family; `Alignment` two-nibble-band law (zero nibble =
wildcard; the "group mask" reading was wrong); `InParty`/`InPartySlot`;
`NoAction`/`ClearActions`/`ClearAllActions`/`AddJournalEntry`; host
`game.activeDialog` mirror re-renders `#dlg` (any dialog the sim opens is
surfaced — a dropped panel can no longer mean a silent freeze); and the
`beginConversation` corrections — dialog file from the **Sender** even after
the protagonist swap, `BD_TALKCOUNT` on the InitDialog **target**
(DialogHandler.cpp:233–241) — plus the flags correction (`Dialogue` =
BD_TALKCOUNT|BD_SOURCE|BD_CHECKDIST, `Actions.cpp:2045`, not "NIDSpecial1").
Pin tests: `script-stats-identity.test.js` (13). Lesson pinned: id tables
must be consulted with the **split name** (`bindTriggerIds` keys) — a
full-symbol lookup silently becomes opcode 0 = no handler.

Self-correction (same session, round 63): the first draft of this batch
cited the VISUALRANGE _seed_ at `Scriptable.cpp:1644` — that is the
GetVisualRange **read**; the seed lives in CRE import:
`BaseStats[IE_VISUALRANGE] = Scriptable::VOODOO_VISUAL_RANGE` (= 28,
`Scriptable.cpp:34`; `CREImporter.cpp:827`, "not stored anywhere" — the
PST-only 34 override `Interface.cpp:1593–1595` never applies to BG2).
The follow-on claim "IE_VISUALRANGE is never seeded ⇒ 0 on BG2, so every
`Attack` closes to personal contact" was therefore wrong twice: the
GetVisualRange cap is **spell** casting distance
(`Spell::GetCastingDistance`, `Spell.cpp:333/353`), and `AttackCore`'s
walk-or-swing limb uses the ITM weapon range, +10 for doors/containers
(`GSUtils.cpp:1568–1571/1584`) — the sim's contact-walk stands only as
its own "no ITM weapon-range read" deviation. The ARE seed of 28 is
faithful, not a deviation; identity-column cites corrected to
`GetActorBG` (`CREImporter.cpp:1341–1343` levels, `:1368–1375`
EA/general/race/class/specific/sex/alignment, XP `:837`).

## 2026-11-09 — AR0603 console triage: typed IDS tables, inert EQUIP family, log-window mirror

Player-facing console dump from AR0603 (cuddly dwarves combat) forced four
decisions in one batch:

1. **The game log window is the engine log's mirror.** The user asked for
   combat/world lines (hits, talks, trades, traps) _in the window_, not only
   the debug console. Decision: default log level drops from WARNING to
   **COMBAT** (`parseLogLevel(…, LOG_LEVEL.COMBAT)` in `apps/web/main.js`;
   `#loglevel` ships `value="4" selected`; `?grbLog=` still overrides at
   boot), and the host wraps `mainLogger.sink` to push every entry that
   passes the threshold into the window under a new 🔧 **engine** category
   (raw `LEVEL   [owner] body` minus the entry's own timestamp; curated
   story/dialog/combat/trade cats stay separate — no dedup, the chip filter
   keeps them separable). Deviation from GemRB (logs → console/GemRB debug
   window only, no in-game mirror) is deliberate: the window _is_ our GUI
   layer (AGENTS.md rendering split). Law pinned: e2e pins select value `"4"`
   and an engine-mirror probe line under `#messages .grb-msg-engine`.
2. **Typed IDS tables must be preloaded by the host (the `boolean.ids`
   law).** Upstream `ParseIntParam` (`ParseText.cpp:55–79`) resolves a
   non-numeric operand against the table named by the `*` suffix of the
   prototype via `GetIdsValue` → `core->LoadSymbol` (`ParseText.cpp:30–53`);
   a **missing** table logs ERROR and yields **−1** (`ParseText.cpp:43–45`).
   Demo `ACTION.ids:86` types `SetInterrupt(I:State*Boolean)`, the demo
   ships `boolean.ids` (`0 FALSE 1 TRUE`), and our text-compiler had no
   loader → `SetInterrupt(FALSE)` became −1, and a nonzero int0 **enables**
   interrupts (`Actions.cpp:6777`) — the opcode inverted in silence. Fix:
   `sim/script-registry.js missingIdsTables(registry)` enumerates every `*`
   table the prototypes reference, and `apps/web/main.js` preloads each with
   `scheduler.getText(NAME, ids)` before booting `Game` (missing disc tables
   stay unregistered — GemRB's −1 path remains, now matching upstream
   _including_ the file being absent). `script-text.js readIntParam` keeps
   its WARNING-instead-of-ERROR deviation.
3. **`EquipMostDamagingMelee` (149) / `EquipRanged` (174) land as inert
   handlers.** Upstream wrappers `Actions.cpp:6718–6734` →
   `Inventory::EquipBestWeapon` (`Inventory.cpp:1784–1823`): with no
   item-slot inventory (our placed CREs carry none) the MELEE scan is empty,
   bestSlot stays `SLOT_FIST` (`:1786`) and `EquipItem(SLOT_FIST)` (`:1822`)
   is a no-op for an unarmed actor; the RANGED arm returns before any
   equip when `CanEquipRanged` (`:1752–1779`) is false. So "done, nothing
   changed" is the faithful observable outcome for our sim data, and the
   handlers log at DEBUG + release — the console dump's two `no handler`
   warnings die honestly, not by faking an equip. Real EquipBestWeapon needs
   NPC CRE item inventories + `Item::GetDamagePotential` (open work).
4. **No-handler warnings name the opcode from ACTION.ids.** A binary BCS
   record carries only the numeric id, so warnings printed bare `#174`.
   `sim/script-actions.js actionSymbolById(registry, id)` resolves any id
   through the ids table (independent of handler binding), and
   `scriptable.js` now prints `EQUIPRANGED (#174)` — the shape the census
   needs. Law pinned: `script-boolean-ids.test.js` (+ real-disc block: the
   demo prototypes reference boolean/spell/slots/… and `boolean.ids`
   resolves FALSE=0 on real disc data).

## 2026-11-09 — round 65: the weapon-range law — AttackCore walks to reach, not contact

Rounds 59–63 had to leave `Attack`'s walk-to-contact as "its own deviation,
absent an ITM weapon-range read". This round removes that deviation: boot
copies the ITM extended-header **Range** column (u16 @0x0e) onto
`actor.weapon.range` (the column `Inventory::GetWeaponInfo` reads as
`header->Range + 1` for the striking header, `Inventory.cpp:1483/1515`),
`sim/combat.js getWeaponRange` ports `Actor::GetWeaponRange`
(`Actor.cpp:7670–7672` = `min(range, GetVisualRange())`, the visual range
being the IE_VISUALRANGE 147 stat in feet, import-seeded 28), and
`attackCore` (script-actions.js) replaces both `Attack`'s and
`AttackReevaluate`'s contact limbs with upstream's walk-or-swing
`AttackCore` (`GSUtils.cpp:1535–1604`; every pass of both hold windows runs
it — `Actions.cpp:5214`/`:5375`): in reach ⇒ face+swing; out ⇒
`MoveNearerTo` semantics (`GSUtils.cpp:1606–1643` — stop short by
`Feet2Pixels(range, angle)` **plus 3 × CircleSize2Radius for each of
mover and ST_ACTOR target**, the deliberately lower DistanceFactor 3 vs
PersonalDistance's 4). New trigger `InWeaponRange` (`Triggers.cpp:3625–3650`)
exposes the same predicate. `feetToPixels` was deduped into one shared
export in combat.js (the ellipse `Core.cpp:175–181`, 16 px/ft horizontally,
12 vertically — the script-actions AudibleRange copy deleted), and
`circleSize2Radius` (`Selectable.cpp:18–26`) became a spells.js export.

Why the bare-hand case needed no "no weapon" branch: upstream unarmed
actors still swing at 1 ft because `Actor::SetupFist` (`Actor.cpp:10098–
10116`) parks a real fist ITM (BG2 fists.2da, Range **0** ⇒ 0+1 ft) in
SLOT_FIST, so `GetWeapon` never returns null and AttackCore's
"Weapon unusable" limb (`GSUtils.cpp:1557–1566`) is unreachable in the sim;
our `weapon ?? {range: 0}` models exactly that. Deviations recorded in-code
and in `mechanics/scripting/bcs-interpreter.md` §12: the door/container limb — the +10 ft
reach bump (`GSUtils.cpp:1569–1571`) and the lock-bash-then-release branch
(`:1591–1597`) — (sim never attacks doors/containers), the
`IsVisibleLOS`/`CanSee` legs that also redirect to the walk
(`:1583–1590`; no LOS bitmap — same deviation as the See trigger), and
dual-wield left-hand max (single weaponInfo). Upstream has **no** post-walk
"didn't bring us close enough" recheck in AttackCore — `MoveNearerTo` and
`return`, and the predicate just re-runs on the next script pass, which is
exactly what the sim does (the only such warning is the container-specific
`Actions.cpp:5820`).

Tests: `weapon-range.test.js` (ellipse asymmetry 16/12, the min-clamp,
PersonalDistance thresholds, the 3×radius stop distance, trigger) +
`weapon-range-real-disc.test.js` (AR0702 disc pins: SW1H01 Range 1 ⇒ 2 ft,
STAF01/SPER01 Range 2 ⇒ 3 ft, WYVERN1 1 ⇒ 2 ft). Three older tests that had
pinned the contact law were rewritten to the new one: `actions-round57`
walk-then-swing, `script-registry` AttackOneRound/AttackReevaluate facing
(pairs moved inside reach; out-of-reach attacks now walk, not face), and
`combat-reactions-real-disc` (the AR0601 AttackedBy attack lands only when
the victim stands inside fist reach — out of reach, AttackCore walks and
records nothing yet, exactly like upstream).

## 2026-11-09 — round 66: the pathfinder's goal test is PIXELS, not cells

The round-65 weapon-range law made the brawl e2e livelock: the PC walked to
within the walker's stop distance (Feet2Pixels + 3·radii) but the cell-granular
goal test could park it ~48 px out — outside the swing predicate (Feet2Pixels

- 4·radii) — so `Attack` re-issued the same walk forever and no hit ever
  landed (45 s timeout). Digging `PathFinder::FindPath` (PathFinder.cpp:447–466):
  upstream pops cells and accepts any popped cell **other than the start**
  (`parents[i] != i`) whose **navmap center** lies strictly inside
  `SquaredDistance(center, nmptDest) < minDistance²` — minDistance is the
  caller's **pixel** distance (Movable::WalkTo passes it straight through,
  Movable.cpp:845 → ScheduleFindPath → `pathRequest.minDistance`, :726/:769),
  and the accepted cell _becomes_ the new smptDest. The destination cell itself
  always ends the search (`smptCurrent == smptDest`, PathFinder.cpp:453), so a
  goal smaller than half a cell degenerates gracefully to "walk onto the dest
  cell". When the dest is unwalkable, AdjustPositionDirected relocates nmptDest
  in px too (PathFinder.cpp:317/938–999). Our port had approximated the goal as
  Chebyshev ±`round(px/12)` cells — fine while only MoveToPoint's small int0
  used it, fatal once AttackCore's walk-or-swing made the stop distance load
  bearing against a px predicate. Fixed: `findPath(…, {goalDistancePx})` runs
  the px test verbatim, `Movable.walkTo` passes px through, `evaluateArrival`
  keeps its 12 px slack + no-progress guard only to cover the cell-center
  quantization the px test cannot remove (the last node is a center, not the
  point). Law pinned in movement-pathfinding.md §4 and `pathfinder.test.js`
  (goal 30 px on a straight corridor must stop at center 280, never 296; goals
  5/3 px land on the dest cell center 296).

## 2026-11-09 — web UI: vitals opens by default, paperdoll gets its own toggle

User request (2026-11-09): the character stats window must be visible by
default, and the equipped-items window must start hidden with a trigger
independent of the character-info toggle. No upstream law here — both windows
are our web-native take on the examine screen (BG2 folds stats and the
paperdoll into CHARNCRE, which we split on 2026-11-08); this splits the
controls too.

- `store.js char` store is now `{ open: true, equipOpen: false, snapshot }`:
  `open` drives `#char` (vitals), `equipOpen` drives `#equip` (paperdoll).
- Hotkeys: `c` toggles vitals only (was: both), `e` toggles the paperdoll
  (new; BG2 reaches the paperdoll through the inventory screen, and `g`
  already carries the backpack half — deviation same as the `g` note in
  mechanics/items/item-icons-and-trade.md). Esc closes them too.
- Escape priority: chest/backpack now close **before** char/equip, because a
  default-open window would otherwise swallow the single Escape the
  gameplay windows need (pinned by the chest-trade e2e, viewer.spec.js:597).
- `main.js` pushes the snapshot once at PC boot (the tick-loop refresh is
  gated on either window being open); `toggleEquip` pushes on open.

## 2026-11-09 — round 67: line of sight — SIDEWALL rays in AttackCore

The AttackCore walk-or-swing limb (GSUtils.cpp:1582–1590) has four redirect
conditions; rounds 65–66 ported the range one. This round ports the line-of-
sight one: `!Map::IsVisibleLOS(attacker->Pos, target->Pos)` (GSUtils.cpp:1585,
world **px** positions). `Map::IsVisibleLOS` (Map.cpp:2314–2322) delegates to
`PathFinder::IsVisibleLOS` (PathFinder.cpp:826–835), whose body is the law
(:816–824): walk the segment with `GridRayCast` and test every yielded cell
through `GetBlockedTile` for the **SIDEWALL** bit — "SIDEWALL obstructs LOS,
while IMPASSABLE doesn't" (Map.cpp:2313 comment). Two corrections to the
earlier round-67 digging notes this round made unnecessary:

- **Opaque doors DO block LOS.** `GetBlockedTile` (PathFinder.h:294–301) is a
  256-entry fixup table (`SearchMapFixupEntry`, PathFinder.h:162–176): TRAVEL
  gains PASSABLE, DOOR_IMPASSABLE/DOOR_ACTOR clear PASSABLE, and DOOR_OPAQUE
  is **replaced wholesale by SIDEWALL** — so SR data never needs to speak of
  it; the ray only ever asks "SIDEWALL after fixup". IMPASSABLE (bit 0 = the
  absence of PASSABLE), DOOR_IMPASSABLE and ACTOR stamps (PC|NPC, TileProps.h:37)
  do not block.
- **The ray yields the target cell.** `GridRayCast::Step` (PathFinder.h:384–410)
  returns false when `current === target` **at entry**, so the start cell is
  never yielded but the final `true` lands the ray on the target, which the
  caller then tests — an actor standing in a SIDEWALL cell is invisible even
  to its own neighbor.

`GridRayCast` (PathFinder.h:370–450) is a branchless Amanatides & Woo DDA
over cells (NavmapPoint ctor 16×12 px; SearchmapPoint ctor walks (2x+1, 2y+1)
half-tiles, w=h=2). C++ int division truncates, so cell math is `Math.trunc`;
the one JS deviation is the mask arithmetic: upstream folds the axis picks with
`x & -m` for 0/1 masks, identical to `x * m` in JS (`&` there is 32-bit), so
the err update multiplies. Ported as `GridRayCast` + `isVisibleLOS` in
`sim/pathfinder.js` (the `SEARCH_MAP_FIXUP` table is built at module load from
the fixup law), surfaced as `AreaMap::isVisibleLOS` (the Map.cpp:2314 counter-
part) — no searchmap ⇒ visible (the law has no terrain to consult; GemRB's
maps always have one). `attackCore` now swings only when
`withinPersonalRangeFeet && isVisibleLOS`, else runs the same MoveNearerTo
walk (upstream :1582–1589 redirects both failures to it); the remaining
redirect legs — cross-area (:1583, unreachable in the single-area sim),
CanSee via the LOS bitmap (:1586, unported, same deviation as the See
trigger) and doors/containers (+10 ft / lock-bash, :1569–1597) — stay
documented deviations. Tests: `los.test.js` pins the DDA traces (start never
yielded, target always, exact-tie takes **both** axes), the fixup truth table
and the AttackCore integration (wall between PC and foe at fist range ⇒
walkTo, no swing; wall gone ⇒ swing).

**Where SIDEWALL comes from, dug:** `AREImporter.cpp:59–77` — the SR.bmp
4-bit-terrain nibble table: 0→NO_SEE, 1–7 PASSABLE, 8/11/12/13 IMPASSABLE,
9/15 PASSABLE, 10→**SIDEWALL**, 14 PASSABLE|TRAVEL, all overridable by
`terrain.2da` (absent from the demo, defaults hold). Our `parseSearchmap`
table (`core/formats/searchmap.js` `DEFAULT_TERRAIN_FLAGS`) already matched
it verbatim. Real-disc census (`los-real-disc.test.js`): AR0601's SR data is
`{IMPASSABLE 14049, PASSABLE 2882, NO_SEE 8669}` — **zero SIDEWALL cells**,
so the LOS leg is inert on the demo's starting area (exactly as in GemRB on
the same bytes); the blocking law itself is synthetic-proven.

## 2026-11-09 — round 68: PF_SIGHT — sight-gated goal test in `findPath`

`Map::IsVisibleLOS` landed round 67 with its second consumer, the pathfinder's
**goal-visibility filter**, still unported (spec §7 said so). Law, dug this
round:

- `PF_SIGHT = 1` (`PathFinder.h:151`) is `FindPath`'s **default**
  `pathfindingFlags` (`PathFinder.h:268`), and `Movable::WalkTo` passes
  `PF_SIGHT | InOptionalAdditionalFlags` (`Movable.cpp:662`) — so _every_
  in-game walk with a minDistance is sight-gated; a caller clearing the flag
  is an edge case, not the game path.
- Goal acceptance (`PathFinder.cpp:458–465`): the px leg additionally requires
  `!(flags & PF_SIGHT) || IsVisibleLOS(tileProps, smptCurrent, smptDest0)`.
  Two asymmetries kept verbatim: the **distance** is measured to `nmptDest` —
  the _adjusted_ pixel destination (`AdjustPositionDirected`, :313–317) —
  while the **LOS** ray targets `smptDest0`, the _raw_ destination cell
  (`SearchmapPoint smptDest0 { destination }`, :308, the C++ int-division
  ctor `Region.h:92–101`); upstream's `// FIXME: should probably be smptDest`
  (:461) is a known wart, not fixed.
- The **exact goal-cell pop** leg (`PathFinder.cpp:453`) is _not_ sight-gated
  — and needs no gate: the cell-mode `IsVisibleLOS` overload
  (PathFinder.cpp:832–837) feeds `GridRayCast`'s `SearchmapPoint` ctor
  (PathFinder.h:377–379 — half-tile space, `(2x+1, 2y+1)`, `w = h = 2`), and
  `Step()` returns false at entry when `current === target`, so a cell always
  sees itself; the walk onto the goal cell always works even behind walls.
- Consequence: with a SIDEWALL wall and a `goalDistancePx` reach that overlaps
  it, the search refuses to stop on the blind side and routes around the
  wall's end to the first in-range cell that can see the destination —
  measured: wall map, actor (1,2), goal px in cell (8,2), reach 120 px stops
  at (2,2) with sight off, presses on to (7,4) (28.8 px from goal) with sight
  on.

Port (`packages/sim/src/pathfinder.js`): `GridRayCast.fromCells` (half-tile
statics, round-67), the LOS walk refactored into a shared `noOpaqueBlocker`
(≡ `IsNoOpaqueBlockerOnTheLine`, :816–824) under the two overload wrappers
`isVisibleLOS` (px) / `isVisibleLOSFromCells` (cells), and a `pfSight = true`
option on `findPath` mirroring the C++ default arg. No game caller clears it
(`Movable.walkTo` passes nothing), matching `Movable.cpp:662`'s always-set
law; `pfSight:false` exists for the law's test only. Deviations: same as
round 67 (mask trick, no-searchmap-visible); `PF_ACTORS_ARE_BLOCKING`
(PathFinder.h:145 — a pathfinding flag for blocked-line walks, used only
together with `PF_SIGHT` in upstream's `Test_PathFinder.cpp`) stays unported.
Tests: `pathfinder.test.js` — the wall scenario above (sight on/off), the
goal-0 exact-cell exemption behind the wall, cell-mode rays (self-ray clear,
target-cell SIDEWALL blocks, IMPASSABLE/ACTOR pass, DOOR_OPAQUE → SIDEWALL
via the fixup blocks). Spec: `movement-pathfinding.md` §4/§7/§9.

## 2026-11-09 — round 69: doors — ARE record, Door model, TryBashLock, BashDoor, AttackCore lock-mount

The door family the round-58/65 deferred lists kept pointing at ("door/container
family", "`TryBashLock`") landed as a minimal vertical slice: ARE door decode →
`sim/doors.js` `Door` model → `tryBashDoor` → the `BashDoor` BCS action → the
`AttackCore` door/container lock-bash limb. Dig census:

- **ARE V1 door record, stride 0xC8 = 200 B** (`AREImporter::GetDoor`
  `AREImporter.cpp:802–993`): longName 32 B @0 → `scriptName`, shortName
  ResRef8 @32 → `SetName`, flags u32 @40, open/closed polygon vertex
  first+count @44–52 into the SHARED vertex pool (world coords), opened/closed
  BBox 4×i16 @56/@64 (second corner absolute), **impeded** first+count @72–82
  (SearchmapPoint **cell indices**, not coords), hp/ac u16 @84/@86, open/close
  sound ResRef @88/@96, cursor @104, trap quad @108–114 + launch i16×2 @116,
  keyResRef @120, script @128, discoveryDifficulty @136, **lockRemoval u32 @140
  ⇒ LockDifficulty** (`:990` — the record calls it "lock removal difficulty",
  the model is `door->LockDifficulty`), toOpen[2] POINT @144/@148, openStrRef
  @152 with the `0 → 0xffffffff` rewrite for non-library areas (`:986`),
  linkedInfo 24 B @156, nameStrRef, dialog8. An **outdoor area forces
  `flags |= DOOR_TRANSPARENT`** (`:846`, areaType bit 8). Demo census: AR0700
  (outdoor, 75) ships 8 doors, all TRANSPARENT, all with `toOpen[0] ===
toOpen[1]`, `Door0708`/`DOOR0710` flags 578 (512|64 LINKED|2 LOCKED) lock 60;
  the ar0100 fixture ships 1 ("Swirldoor").
- **TYPE-table correction (a live bug this session exposed):** `Scriptable.h:
106–114` pins `ST_ACTOR 0, ST_PROXIMITY 1, ST_TRIGGER 2, ST_TRAVEL 3,
ST_DOOR 4, ST_CONTAINER 5, ST_AREA 6, ST_GLOBAL 7, ST_ANY 8` — our sim's
  numeric `TYPE` literals were off; `TYPE` is now a frozen object with the
  upstream values (`TYPE.DOOR` 4, `TYPE.CONTAINER` 5), and three test files'
  numeric `type: 1` literals silently became `TYPE.ACTOR`/`TYPE.PROXIMITY`
  and were fixed.
- **Name-resolution case law:** `MakeVariable` (`ie_types.h:198–209`) copies
  ≤ 32 bytes skipping whitespace and **preserves case** — the ARE longName
  reaches `scriptName` as-is; `TileMap::GetDoor` (`TileMap.cpp:96–102`) and
  `GetContainer` (`:162–168`) are case-**sensitive**. Our earlier belief
  ("scriptName = uppercased longName") was wrong and is corrected in
  `doors.js`/`containers.js` (whitespace-strip + 32-chars only). The sim's
  `resolveObject`/`findScriptableByName` staying case-**insensitive** is a
  documented host extension (BCS writers keep typing `Door0708` in any case).
- **Door::Pos** is the center of the **current state polygon's** outline bbox
  (`Door.cpp:70–74`); without a WED's open/closed polygon indices we stand in
  the ARE `closedBBox` center for closed-starting doors (documented stand-in).
- **Door::TryBashLock** (`Door.cpp:317–324`) = `Highlightable::TryBashLock`
  (`Highlightable.cpp:134–167`, BG2 branch): `bonus =
GetStrengthBonus(2, IE_STR, IE_STREXTRA)`, `roll = LuckyRoll(1,10,bonus,0)`,
  fail iff `roll < LockDifficulty || LockDifficulty == 100` (`:152` — the
  bash-proof door); fail → `DisplayMsgAtLocation(failStr, FT_ANY, XPCHANGE)`
  (door passes `DoorBashFail`); success → unqualified `AddTrigger(
trigger_unlocked, actor->GetGlobalID())` which lands on **the target door/
  container**, not the basher (`:160` — verified by test), `ImmediateEvent()`,
  `ResetTargetMode()`, and `Door` adds `DisplayMsgAtLocation(DoorBashDone)`,
  `SetDoorLocked(false, true)` and `Flags |= DOOR_BROKEN` (16) — **a bash
  never opens the door** and **bashing an UNLOCKED door still "succeeds"**
  (roll ≥ 0, only `== 100` bails) leaving it bash-broken; kept verbatim.
  `FaceTarget` (`:156`) skipped (visual).
- **BashDoor action** (`Actions.cpp:6594–6641`, registered `{ "bashdoor", …,
AF_BLOCKING | AF_ALIVE }`, `GameScript.cpp:533`): sender must be an Actor,
  operand must resolve; `ST_DOOR` → `pos = door->GetClosestApproach(Sender,
distance)` (`Door.cpp:352–361` = min **plain hypot** to the nearer `toOpen`
  waypoint, **no radius term**), `ST_CONTAINER` → `pos = target->Pos`,
  `distance = PersonalDistance(*pos, Sender)` (`Core.cpp:78–96` Point
  overload: subtracts only the **sender's** radius × 4); `distance >
MAX_OPERATING_DISTANCE` (40 px, `GameScript.cpp:53`) → `MoveNearerTo` and
  return, else bash + release. `MoveNearerTo`'s **Point overload**
  (`GSUtils.cpp:1650–1680`) is a **raw** `WalkTo(p, distance)` with **no
  radius correction** — unlike the Scriptable overload (`:1606–1645`) that
  adds 3 × radius for the mover (plus the target's for ST_ACTOR); the door
  approach walks right onto the waypoint. Walk-started-and-still-blocking
  keeps the action queued; `!InMove()` after the attempt releases (`MNT::None`).
- **AttackCore's lock-mount limb** (`GSUtils.cpp:1569–1571, 1590–1597`):
  doors/containers get `weaponRange += 10` ft, and an **in-range** mount with
  `IsLocked()` gets `TryBashLock(attacker)` once per pass, then
  `Sender->ReleaseCurrentAction()` — the release happens **even when the
  mount is unlocked** (`:1594`), so attacking an unlocked door is a no-op that
  simply ends the action. The walk limb still uses the **Scriptable**
  MoveNearerTo (mover 3 × r, no target term for non-actors).
- Host glue: `Door` is a `Scriptable` (`TYPE.DOOR`) so `GetActorObject`'s
  door→container→infopoint order (`Matching.cpp:281–302`) works via
  `game.findScriptableByName`; `bootArea` instantiates doors with
  `game.nextGlobalId()` and stamps `closedImpeded` cells through
  `searchmap.setDoorBlocked` (round-66 `DOOR_IMPASSABLE` seam); a `Door` gets
  `TRIGGER_UNLOCKED` (0x57) records queued on itself for its (unported) script
  to consume. Deviations: `Door.update()` is a **no-op** — upstream ticks
  doors in `Map::UpdateScripts` (`Map.cpp:424, 575`) but the open/close/reset
  timer law (`DOOR_OPEN/RESET`, `Door::Trigger`) is unported, so ticking would
  only invent behavior; the door's ARE `script` is stored, not installed;
  `bashLockMount` falls back to a **degraded tables object**
  (`{maximumAbility: 25, strmod: []}` — bonus 0) when the host has no
  `game.thieving.tables`, because `strengthBonus` is not null-safe; feedback
  uses the established `world.feedbackLevel ?? FT_ANY` convention and
  success fires `{kind:"ui", action:"reset-target-mode"}` →
  `world.onResetTargetMode?.()` seam. `SetDoorOpen`, `ToggleTiles`,
  `LinkedInfo`, `DoorTrigger`, `trigger_opened`, WED door indices,
  `Door::TryPickLock` (`Door.cpp:310–315`) stays on the backlog.
  Tests: `doors.test.js` (fixture decode, model laws incl. case/32 B truncation
  and the no-radius approach, TryBashLock law, BashDoor action through the real
  registry + synthetic world, AttackCore limb, GRB_TEST_DATA AR0700 census).
  Specs: `mechanics/scripting/bcs-interpreter.md` §13; `mechanics/resources/are-entities.md` (door record),
  `mechanics/world/containers.md` (shared TryBashLock law).

## 2026-11-10 — round 70: door open/close state machine — SetDoorOpen, UpdateDoor paint, InfoPoint links, TryUnlock/TryPickLock, OpenDoor/CloseDoor

The round-69 backlog item landed: doors now **open and close** for real,
with the searchmap repaint, the InfoPoint link, auto-unlock, key unlocking,
picklock and the two BCS actions. `Door.update()` is no longer a no-op —
`Door` inherits `Scriptable::update`, so the map tick advances `Ticks` exactly
like upstream (`Map.cpp:574–576` ticks doors; the open→auto-close
`Door::Trigger` timer remains backlog, so a door stays in whatever state it
was set to).

Laws ported verbatim (full text now in `mechanics/world/doors.md`):

- **`Door::SetDoorOpen(Open, playsound, openerID, addTrigger = true)`**
  (`Door.cpp:231–272`, `Door.h:98`) — trigger leg **first** (trapped pair
  `trigger_opened 0x52`/`trigger_closed 0x53`, `Scriptable.h:154–155`;
  harmless pair `0x9d`/`0x9e`, `:173–174`; `param1` = opener global ID),
  then the **auto-unlock-on-open** limb `if (!REVERSE_DOOR && !RULES_3ED &&
Ticks > 0) SetDoorLocked(false)` (`:255–257`) — inside the open branch but
  **outside** the `addTrigger` guard, so `OpenDoor`'s `addTrigger=false`
  still unlocks; then `ToggleTiles` → `UpdateDoor` →
  `SetEventFlag(EF_TARGETMODE)` (`:271`, surfaced as
  `{kind:"ui", action:"reset-target-mode"}` → `world.onResetTargetMode?.()`).
- **`Door::UpdateDoor`** (`Door.cpp:65–101`) — `Pos` = current-state polygon
  outline bbox center with **integer halves** (ieWord `(w/2)|0`, `:70–75`);
  `pmdflags = TRANSPARENT ? DOOR_IMPASSABLE(32) : DOOR_OPAQUE|DOOR_IMPASSABLE(48)`
  (`:76–79`, `TileProps.h:34–35`); **clears the opposite state's impede
  cells to 0 and paints the current state's** (`:80–90`); then the
  `LinkedInfo` InfoPoint gets `INFO_DOOR` (2048, `Scriptable.h:59`) set while
  closed, cleared while open (`:91–98`, exact script-name match via
  `TileMap::GetInfoPoint`, `TileMap.cpp:307–316`).
- **Searchmap paint law** — upstream `ImpedeBlocks` (`Door.cpp:57–63`) is
  `Query & NOTDOOR | value`; our split keeps `searchmap.base[]` = terrain ∪
  door bits and `current[] = base | actor stamps`, so the new
  `searchmap.paintDoor(cx, cy, value)` masks `0x30` out of `base` and ORs the
  value in — terrain and actor stamps survive, `setDoorBlocked` (the
  round-69 stand-in) is **deleted**. `DOOR_IMPASSABLE` blocks A* (
  `PathFinder.cpp:245/753/786/844`, fixup `:846` ⇒ `DOOR_OPAQUE → SIDEWALL`
  blocks LOS) — re-pinned in `pathfinder.test.js` with the new paint path.
- **`Door::ToggleTiles`** (`Door.cpp:103–124`) — flips `DOOR_OPEN` (`:123`),
  plays sound **from `toOpen[0]`** only with `playsound` and a non-empty ResRef
  (`:109–116`). WED tile overlay/stencils (`:118–120`) stay deferred.
- **Load-time paint** — `AREImporter.cpp:415/424–428`: ARE import runs
  `SetDoorOpen(oldOpen, false, 0)` with `addTrigger` **true**, and `Ticks == 0`
  skips the auto-unlock ⇒ locked ARE doors stay locked at boot, and every
  booted door self-queues harmlessclosed/closed. Pinned on AR0700: 8 doors
  boot closed, each with exactly one `{id:0x9e, param1:0}`, `Door0708`
  `isLocked()`, and the `Tran070N` linked InfoPoints carry `INFO_DOOR` — the
  `linkedInfo` names match the InfoPoint names exactly on the disc.
- **`Door::TryUnlock`** (`Door.cpp:274–281`): unlocked ⇒ true; else
  `Highlightable::TryUnlock` scans actor **and party** (`Actor::InParty`,
  `:84–90`) for the `keyResRef` (case-insensitive `HasItemCore`); on success
  `DOOR_KEY` (1024) **consumes the key** (`Door.cpp:279`). `Door::TryPickLock`
  (`Door.cpp:310–315`) is `tryPickLock` with `notPickableStr =
HCStrings::DoorNotPickable` — ported as `thieving.js tryPickDoorLock`.
- **BCS `OpenDoor`/`CloseDoor`** (`Actions.cpp:2572–2592`/`:2594–2611`) —
  null door and `!TryUnlock` both return **without releasing** the action
  (quirk kept); `OpenDoor` is the only `addTrigger = false` caller and passes
  `openerID = Sender->GetGlobalID()`; `CloseDoor` passes `openerID = 0` with
  trigger default-on.

**Bug found on the way**: `are.js` stores `openFailureText` with the
AREImporter unsigned rewrite (`0 → 0xffffffff`, `AREImporter.cpp:985–986`),
but `thieving.js`'s custom-fail-str test compared against the signed `-1` —
so a real-disc difficulty-100 door with a custom message would have displayed
strref 4294967295. The C++ test is `(ieStrRef)-1` unsigned ⇒ the JS guard now
rejects `0xffffffff` too; pinned by a new test (`openFailureText 0xffffffff`
falls back to `DoorNotPickable`, `123` shows 123).

`are.js`/`are-writer.js` decode/encode the door record's 24 B `LinkedInfo`
(was skipped/padded); the core round-trip fixture now carries a real
`linkedInfo: "Tran0702"`.

Deviations: the **BlockedOpen/`IE_DONOTJUMP_2`/`JumpActors`** limb
(`Door.cpp:233–242`) is skipped (flag mapping + JumpActors unported); sounds
are returned as `{kind:"sound"}` events for a host (audio unported);
`Door::Visible` (`:299–302`) ported as `visible()` but `TryDetectSecret`
(`:283–297`) waits for `DetectTraps`; UI door clicking/picking pending (no
door HitTest yet) — `tryPickDoorLock`'s only consumer so far is future script
path + tests.
Tests: `doors.test.js` (+15: boot-close paint census with paint order
`[{closed→0},{open→48}]`/TRANSPARENT `[{open→0},{closed→32}]`, trigger-first

- trapped pair, auto-unlock gated by `Ticks` and independent of
  `addTrigger`, integer-half recenter (21×11 bbox ⇒ +10/+5) and empty-outline
  no-recenter, `playsound` event shapes, `Ticks++` via inherited update,
  TryUnlock party scan + `DOOR_KEY` splice, `tryPickDoorLock` incl. the
  0xffffffff guard, OpenDoor/CloseDoor through the real registry incl. both
  no-release limbs; AR0700 census extended as above), `pathfinder.test.js`
  (door blocking re-pinned on `paintDoor`), core `are-writer.test.js`
  (`linkedInfo` round-trip). Specs: `mechanics/world/doors.md` (new),
  `mechanics/resources/are-entities.md` §3.10, `mechanics/scripting/bcs-interpreter.md` §13.

## 2026-11-10 — round 71: ToggleDoor + PickLock BCS actions; correction — there is no `Door::Trigger` auto-close timer

The remaining two door verbs of the click path ported as BCS actions, while
the GUI itself stays backlog. Along the way a **correction** to the round-70
docs (this file, the README row and `implementation-plan.md` — the README/plan
lines are amended in place, and `mechanics/world/doors.md` §9 now states the law):
the "open→auto-close `Door::Trigger` timer remains backlog" claim described
something that **does not exist upstream**. `Door` overrides no `Trigger()`
and carries no timer; `Map::UpdateScripts` (`Map.cpp:573–576`) does nothing
for a door beyond base `Scriptable::Update` (`Scriptable.cpp:155–163`,
`Ticks++` + script pass). A door changes state only via ARE boot
(`AREImporter.cpp:424–428`), BCS actions (Open/Close/Toggle/SetDoorOpenState
`Actions.cpp:2405–2437`), the GUI click path (`GameControl::HandleDoor`), or
BG1-only `TileMap::AutoLockDoors` (`RANDOM_BANTER_DIALOGS` gate,
`TileMap.cpp:112–123`). "Doors reopen" is scripts reacting to
`trigger_opened`, nothing else.

**`GameScript::ToggleDoor`** (`Actions.cpp:2612–2655`; registered
`"nidspecial9"` + `AF_BLOCKING`, `GameScript.cpp:834`, table index 772 — an
internal hack with no ACTION.ids name) is the engine's door-**use** action,
issued only from `GameControl::HandleDoor` (`GameControl.cpp:2036–2064`):
illusion target → return; `Cast` modal + spell → `TryToCast` (spells own
that); Attack modal → `BashDoor` (round 69); Pick modal → `TryToPick`
(below); normal → `door->AddTrigger(trigger_clicked 0x70, actor)`
(`Scriptable.h:165`, new constant) + `GenerateAction("NIDSpecial9()")` with
`int0Parameter = door->GetGlobalID()`. Law, differences from OpenDoor kept
verbatim: `GetDoorByGlobalID` **by global ID** in the sender's area (:2622);
null door **releases** (:2624–2627 — OpenDoor keeps running); `GetClosest-
Approach` (:2629) and out of `MAX_OPERATING_DISTANCE` 40 px it
**walks** (`MoveNearerTo` Point overload, `MNT::None` — the never-started
walk releases, :2651–2652); `!TryUnlock(actor)` → iwd2 `DOOR_LOCKEDINFOTEXT`
0x8000 (`Door.h:33`, new constant; our `door.flags` + ARE `openFailureText`)
shows the custom `LockedStrRef` ungated with `SOUND|SPEECH` (:2634–2636),
else `HCStrings::DoorLocked` under `FT_MISC` (:2638), then
`trigger_failedtoopen 0xaf` (`Scriptable.h:182`, new constant) on the **door**
with the actor gid (:2640) and **release** (:2645); success
`SetDoorOpen(!IsOpen(), TRUE, actorGID)` (:2647) — playsound TRUE and
`addTrigger` default TRUE, the **opposite** of OpenDoor's trigger-less pass —
then `SetWait(1)` before release (:2653–2654). Deviations: `SetModal(None)`
(:2620) and `SetOrientation` (:2631) visual; the refusal's `DS_OPEN_FAIL`/
`DS_CLOSE_FAIL` sounds (:2642–2644) ride unported audio; the custom string's
LIGHTGREY and the HC message's door anchoring are host presentation via the
`displayStringCore` seam.

**`GameScript::PickLock`** (`Actions.cpp:2520–2569`, `"picklock"`
`AF_BLOCKING`, `GameScript.cpp:844` — a real ACTION.ids name) is what
`GameControl::TryToPick` (`GameControl.cpp:1826–1832`) queues for
ST_DOOR/ST_CONTAINER when **not** `Trapped && TrapDetected` (else RemoveTraps;
ST_ACTOR → PickPockets). Non-Actor/unresolved → release (:2523–2531); ST_DOOR
already open → **release with no message** (:2536–2541), pos via
`GetClosestApproach` (:2542); ST_CONTAINER pos = its `Pos` and **plain**
`Distance` — no radius term at all, not even the personal one
(`Distance(const Point&, const Scriptable*)`, `Core.cpp:36–42`; :2543–2546 —
the code uses the new `spells.js distancePx` helper; contrast BashDoor's
container limb, `PersonalDistance` Point overload `Core.cpp:44` at
:6625 — the two actions gate the same approach on different distances, and
the port caught this by test: at 42 px from a circle-2 actor PickLock walks
while BashDoor would already strike); other types → release (:2547–2549); in range the pick runs
**only under `IsLocked()`** (:2558–2561) via a new `pickLockMount` helper that
dispatches `tryPickDoorLock`/`tryPickLock` and lands the mount's triggers +
display + `onResetTargetMode` events (round-69 seam); the walk branch matches
ToggleDoor (:2563–2566); `SetWait(1)` + release (:2567–2568). Deviations: the
`"sound"` events ride audio; the core's `"xp"` events wait for
`Game::PartyGiveXP` (`Game.cpp:1228–1248`) — host path only; SetOrientation
visual.

**`RemoveTraps`** (`Actions.cpp:2439–2518`, `GameScript.cpp:894`) dug in
full (door/container/proximity limbs, `CanDetectTrap` gating,
`SetDisarmingTrap`, the "this point is incorrect!" proximity quirk) but
**deferred**: it needs `TryDisarm` + `TrapDetected`/disarming state and the
ST_PROXIMITY/InfoPoint trap subsystem, none of which exist yet. Law captured
here and in `mechanics/world/doors.md` §8 so no re-dig is needed.

Tests: `doors.test.js` +12 — ToggleDoor null-door release (vs OpenDoor's
retry), non-actor, refusal (failedtoopen trigger + DoorLocked message + no
SetWait), custom-string leg, toggle both directions with harmless triggers +
`SetWait(1)`, walk branch (walkTo(waypoint, 40), keep-running vs
never-started-release); PickLock open-door silent release, unlocked no-op
still SetWaits, locked door unlock (trigger_unlocked on the door,
LockpickDone), container limb (CONT_LOCKED cleared, triggers on the pile,
and the plain-distance gate pinned at 42 px-walks / 40 px-picks against a
circle-2 actor — the no-radius-term law), non-actor/unresolved/other-type
releases.
Specs: `mechanics/world/doors.md` §8 extended + new §9 (state-change authority, the
correction) + §10 backlog; `mechanics/scripting/bcs-interpreter.md` §13 extended.

## 2026-11-10 — round 72: web host — mini actor info on mouse hover (documented deviation)

User request: "mini character.npc info can be seen just by mouse-hover (like
hp/race/hostility/etc)". The web host now shows a small DOM chip above the
hovered actor's head with **name / hp cur/max / race · class / hostility word +
raw EA**, updated every frame from `draw()` phase 3 (`apps/web/main.js
updateActorTip`), anchored by the same world→screen projection as the hover HP
bar, clamped into the viewport (`openCtxMenu` pattern), rebuilt only when the
rendered content actually changes. The PC itself is excluded.

**Upstream dig (first time, cited here so nobody re-digs):** GemRB _has_ a
tooltip system, but it is GUI chrome only — `class Tooltip`
(`GUI/Tooltip.h:35`, `SetText :46`), constructed once by
`Interface::CreateTooltip` (`Interface.cpp:1973`) and hung on the window
manager (`WindowManager.cpp:37`); its _content_ comes from `tooltips.2da`
(`ItemMgr.h:29 tooltipTable`) referenced by `Item.h:123 ieStrRef Tooltip`,
plus worldmap pokes (`WorldMap.h:66 GetTooltip`). There is **no tooltip and no
mouseover tooltip handling for world-space actors anywhere in the tree** —
BG2 showed the hovered creature's health via the cursor sprite, which we
already ported as the canvas hover-HP bar. So the chip is a **web-native
convenience**, stated as a deviation per the parity law (`interaction.md` §8),
but every byte it shows is live sim state read-only (rule 5): `hp/hpMax` from
the Actor, race/class from the parsed CRE resolved through the IDS tables with
the `creature-info.js` `idsName` fallback law (raw number when the symbol is
unknown), and the hostility word from the §1 interaction law —
`isHostileTo` ≡ `GameControl.cpp:1435` (`EA >= 200 || EA === 28`),
`isTalkable` ≡ `:1462` (`EA > EA::CHARMED 6`), else _friendly_; hostile rows
render red. The DOM is never a source of truth: the e2e test damages the actor
through engine state and asserts the chip's hp line follows.

Tests: e2e only (host code, no sim surface) — `viewer.spec.js` "hovering a
creature shows the mini info chip": real mouse move onto MEPAIR01's projected
screen point → chip visible, head row "Air Mephit" (TLK, async), `hp n/n`,
`race 24 … · class …` once the IDS tables land, hostility line; engine-side
damage reflected; mouse away → hidden. No `port-manifest.json` entry (no
upstream behavior ported).

## 2026-11-10 — round 73: door GUI hover/click path — HitTest, GetDoor, HandleDoor wired to the mouse

Rounds 69–71 built the door engine (model, state machine, ToggleDoor/PickLock
opcodes) but — as the doors.md §10 backlog said — **nothing queued them from a
mouse click**. This round wires the mouse: doors now hover-pick, default-click
open, and right-click offer HandleDoor's verbs.

**Upstream dig (first time, cited so nobody re-digs):**

- `Door::HitTest` (`Scriptable/Door.cpp:171–188`): `DOOR_HIDDEN` → `false`
  (`:173–175`); else if the current **state's trigger polygon** exists
  (`DoorTrigger::StatePolygon` `:42–50`, polygon chosen by `IsOpen()`) it is a
  point-in-polygon test; else the **current state's** bbox —
  `Flags&DOOR_OPEN ? OpenBBox : ClosedBBox` (`:183–187`). `Region::PointInside`
  (`Region.h:139`) is half-open (`x >= X && x < X+W`), which our `inBBox`
  already matched, so hit-testing needed no offset law.
- `TileMap::GetDoor(const Point&)` (`core/TileMap.cpp:75–80`): linear scan over
  the doors **in ARE record order**, first `HitTest` winner (the global-ID
  overload `GetDoor(int)` at `:64–73` is what ToggleDoor uses; unrelated).
- Hover (`GameControl::UpdateCursor`): `overMe = overDoor = area->TMap->GetDoor(gameMousePos)`
  (`:1382`) runs **before** the InfoPoint/container overrides (`:1392–1418`) —
  doors beat travel spots and piles under the cursor. A door that fails
  `Visible()` sets `overMe = nullptr` **without falling through**
  (`:1385–1390`; upstream comment about a PST "mortuary door") — a hidden door
  _swallows_ the InfoPoint/containers beneath it. A visible door gets
  `Door::GetCursor` (`:327–350`); that per-door cursor icon is unported (our
  pick cursor covers it).
- Click (`PerformSelectedAction`): `area->GetActor(...)` wins **before `overMe`
  is consulted** (`:2353–2356` — the real actor-first law; see correction
  below); `!overMe` → return; `overMe->Type == ST_DOOR` → `HandleDoor` (`:2361`).
- `GameControl::HandleDoor` (`:2036–2064`): `EF_RESETTARGET` first;
  SEX_ILLUSION → return; Cast → TryToCast; ATTACK modal → `BashDoor`
  (`:2045–2047`); Pick modal → `TryToPick`; **else** — the plain click — the
  door itself gets `AddTrigger(trigger_clicked 0x70, actor->GetGlobalID())`
  (`:2048–2051`) and the actor gets `NIDSpecial9()` (ToggleDoor) with
  `int0Parameter = door->GetGlobalID()` (`:2056–2060`) → `CommandActor`. So a
  left-click on a **locked** door still queues ToggleDoor: the refusal is the
  opcode's law (`DoorLocked` + TRIGGER_FAILEDTOOPEN, round 71), not the click's.
- `GameControl::TryToPick` (`:1820–1841`): takes the already-resolved
  `Scriptable*` and dispatches **per type** — `ST_DOOR`/`ST_CONTAINER` with
  `Trapped && TrapDetected` → `RemoveTraps([-1])` **else** `PickLock([-1])`
  (`:1830–1836`; the two are mutually exclusive), ST_ACTOR → `PickPockets`.
- **Correction (spec bug fixed in the same commit):** `mechanics/interface/interaction.md` §2
  claimed "TryToPick walks actors → containers → doors" — false; the function
  never searches. The actor-first verdict is `PerformSelectedAction :2353–2356`,
  and the door-before-container order is `UpdateCursor :1382–1418`.

**Porting choices:**

- Doors are **engine-driven from the mouse**: `hoverTarget` picks `{kind:"door"}`
  via new sim law `doorAt` (≡ TileMap::GetDoor), and the host `orderDoor`
  queues the real opcodes (`toggledoor` int0 / `picklock`+`bashdoor` with the
  `{fields:[globalId]}` operand, names lowercased for the registry dispatch)
  instead of executing door logic host-side. Doors **bypass the host
  `INTERACT_RANGE_PX` walk gate** — ToggleDoor carries its own walk limb
  (`MoveNearerTo` via `closestApproach`, `Actions.cpp:2651`) and re-ticks until
  in range (`SetWait(1)`); a host gate would duplicate it and can disagree with
  the engine's own `MAX_OPERATING_DISTANCE` (40 px).
- `availableActions` for doors: **Open is never grayed** (upstream clicks
  ToggleDoor on locked doors; the engine refuses, not the menu), Lockpick is
  offered iff `isLocked() && lockpicking skill > 0` (the TryToPick precondition
  at :1836 folded into one enabled-ness), Bash open always (ATTACK-mode law),
  Disarm iff `trapped && trapDetected`. `defaultActionFor` on a door is
  **always `open`** — even locked: unlike containers (our walk-first deviation,
  §4), trying a locked door is not a crime; it just fails.
- Disarm on doors reuses the host `tryDisarm` seam duck-typed onto the door —
  doors and containers share the Highlightable trap law
  (`Highlightable.cpp:270–316`) and the ARE door record carries all three
  trap fields (`doors.md` §record).

**Deviations:** the door menu offers **both** lockpick and disarm while upstream
`TryToPick` picks exactly one (`:1833/:1835`) — `RemoveTraps` is unported (trap
subsystem backlog), so the menu shows both laws and disarm runs `tryDisarm`
directly; door scripts do not tick (round 69), so TRIGGER_CLICKED is stamped
but unconsumed — the stamp itself is the e2e-pinned proof; the flip repaints no
tile art (WED `ToggleTiles` overlay deferred, §3); per-door cursor icons
(`Door::GetCursor :327–350`) unported.

Tests: `doors.test.js` +3 HitTest (hidden → false; current-state half-open bbox
with the DOOR_OPEN flag switching the fallback box; trigger polygon beats bbox);
`interaction-doors.test.js` new, 9 tests (GetDoor first-winner + order, actor
beats door, visible door beats container, hidden door swallows → `point`,
container fallback, Open-never-grayed, lockpick gated on locked∧skill, disarm
gated on trapped∧detected, default-open-even-locked); e2e
"clicking a door issues ToggleDoor" boots the real AR0602 (21 doors), centers
on a visible unlocked closed door with the PC teleported onto its `toOpen[0]`
(distance-0 → the opcode opens on the next tick), asserts the right-click menu
(Open labelled by the `describe()` law, Bash open enabled, Pick lock disabled),
left-clicks, polls `isDoorOpen()` → true through the engine tick, and finds the
`0x70` TRIGGER_CLICKED stamped with the PC's globalId on the door.

## 2026-11-10 — round 74: RemoveTraps (ACTION.ids 28) lands; the trap-armed door's verb becomes the engine opcode

`GameScript::RemoveTraps` (`Actions.cpp:2439–2518`) is the action behind
"Remove traps" on a trapped detected door — the round-73 menu gate already
mirrored TryToPick's `Trapped && TrapDetected` split
(`GameControl.cpp:1833`), but the verb ran a direct host `tryDisarm` while the
BCS opcode stayed deferred. Round 74 ports the opcode: `script-actions.js`
`RemoveTraps` handler (door limb with `IsOpen()` silent release +
`GetClosestApproach`; container limb with plain-`Pos` `Point×Scriptable`
distance; silent "no trap here" limb that still `SetWait(1)`s; the
`MoveNearerTo` walk branch; unconditional SetWait(1)+release tail — every
limb cited) plus `disarmMount`, which wraps the already-ported
`thieving.js tryDisarm` (roll/trigger/spring law unchanged — the fail limb
springs the trap inside `tryDisarm`, no handler-side spring).
`main.js` `orderDoor("disarm")` now queues
`{ name: "removetraps", object: { fields: [door.globalId] } }` instead of
calling `tryDisarm` itself. Law + deviations: [`mechanics/world/doors.md`](../../../../packages/engine-docs/mechanics/world/doors.md)
§12; the container menu seam stays a direct host call (scope).

Deviations recorded in §12: **ST_PROXIMITY unported** — InfoPoint trap
regions are raw ARE regions with no Scriptable identity or globalId
(`resolveObject` cannot even name them), upstream's own waypoint there is
flagged "incorrect! will cause actor to enter trap" (`:2481–2483`), and the
limb's state handoff `actor->SetDisarmingTrap(trigger gid)` (`:2486`, plain
member `Actor.h:1092–1093`) exists solely to make `InfoPoint.cpp:196`
suppress the trap's fire while disarming — the whole proximity-trap
subsystem (`TriggerSpot`/`IF_INTRAP`, `InfoPoint.cpp:160–207`) is backlog;
XP/sound events dropped by the mount (PartyGiveXP/audio seams,
`pickLockMount` law).

Host fix found on the way: `game.thieving` was **never set** — the engine
door PickLock path has been running on the round-69 degraded fallback
(tables + identity strings) since round 71; main.js now wires
`g.thieving = { tables, strings }` next to the trade UI.

Tests: `doors.test.js` +10 (both release limbs, silent no-trap limb with its
unconditional SetWait, success trigger 0x56 + DisarmDone, fail spring
0x5f+0x4c+0x87 with trapped spent, out-of-range walk 40 px, both container
distance laws, ACTION.ids 28 bind); `viewer.spec.js` +1 (AR0602 door armed
duck-typed, menu verb **enabled** = gate proven, opcode disarms: trapped 0,
0x56 stamped, door stays closed).

## 2026-11-10 — round 75: trap detection lands via the one caller it has upstream — the Ctrl+D cheat key

`RemoveTraps` (round 74) left a hole: `trapDetected` could never flip to 1
in a live game. Digging `Highlightable::DetectTrap`'s callers found **the
engine has no gameplay detection path at all**:

- The BCS action is `FindTraps` (`Actions.cpp:6025–6032`) and it is a pure
  `actor->SetModal(Modal::DetectTraps)` — a GUI cursor-state setter; no
  detection, no per-tick detector anywhere behind it (`SetTrapDetected`
  has exactly one caller, `Highlightable.cpp:234`, inside `DetectTrap`).
- `DetectTrap` itself has exactly one runtime caller: the **Ctrl+D cheat
  key** (`GameControl.cpp:945–952` via the Ctrl gate `:1153–1157` and the
  `CheatEnabled()` bail `:886–893`).
- The cursor law (`:1382–1390`) nulls `overMe` when the hovered door is
  invisible, so the `TryDetectSecret` leg of the cheat key is effectively
  **dead upstream too**: a not-yet-found secret door is invisible and thus
  never hovered; a found one bails at `Door.cpp:286`. We ported that
  cursor swallow verbatim in round 73 (`hoverTarget`), so the quirk rides
  along free.

Ported law (specs: `thieving.md` new section + virtual table; `doors.md`
§13):

- `Highlightable::CanDetectTrap` is **virtual** (base `Highlightable.h:21`
  `return true`). Overrides: Container `Trapped && (RULES_3ED || diff !=
0)` (`Container.cpp:174–177`, BG2 = `Trapped && diff != 0`); Door
  `(Flags & DOOR_DETECTABLE) && Trapped` — difficulty **ignored**
  (`Door.cpp:137–142`); InfoPoint `detectable && active` with
  `CanDisarmTrap = … && ST_PROXIMITY` (`InfoPoint.cpp:92–96`, unported).
  Our earlier doc line paraphrasing the Container body as "TrapResets() or
  never-detected (Container.h:44)" was **wrong** — `TrapResets` is
  `TriggerTrap`'s limb (`Container.cpp:56`); corrected in `thieving.md`.
  Code: `thieving.js canDetectTrap` duck-types the virtual; new
  `Door.canDetectTrap()`.
- `Door::TryDetectSecret` (`Door.cpp:283–297`) ported verbatim incl. the
  `(signed) DiscoveryDiff` cast — the u16 ARE word above 32767 reads
  negative and any skill beats it (quirk kept). BG2 success queues
  `trigger_detected (0x54)` with the **actorID**; the EE branch's
  `trigger_secreddoordetected` (upstream typo, absent from `Scriptable.h`)
  is dead on BG2. `DS_FOUNDSECRET` audio unported.
- Host seam: **Ctrl+D** in the web host's keydown handler (`main.js`),
  deviation stated — our debug web host is the cheat build, no
  `CheatEnabled` toggle exists. Law verbatim: hovered door gets
  `tryDetectSecret(256, pc.gid)` first, then the hovered object gets
  `detectTrap(256, …)` — skill 256 is the no-clamp sentinel
  (`Highlightable.cpp:219`), roll ∈ [129,256] strictly beats any 8-bit
  difficulty, cheat mode always finds. Mouse position is re-derived from
  the stored `lastMouse` (the cheat key needs the cursor point, which our
  hover pipeline had not kept).

**Decision: `FindTraps` BCS action NOT ported** (yet). Its entire body is
the modal state machine (`Actor::SetModal` `Actor.cpp:6556–6590` +
`ModalSpellSkillCheck` `:11005–11035` — `IE_TRAPS > 0` — + the
`Modal.Spell` re-cast loop `:6619–6628`/`:8034–8039`), the modal subsystem
is unported, and the state drives nothing but a GUI cursor. Porting the
setter now would be state with no consumer; the law is dug and written, so
the backlog item in `doors.md` §10 is cheap to pick up with the modal/GUI
round. The cheat key is what upstream actually ships as the detection
mechanism, so round 75's port is complete against the game as played.

Tests: `doors.test.js` +3 (`CanDetectTrap` override table legs; virtual
dispatch through `detectTrap` — detectable door with difficulty 255 found
at skill 256, undetectable door refuses despite the container law, plain
container keeps it; `TryDetectSecret` full limb incl. the signed-wrap 0xFFFF
→ −1 case and no-double-trigger bail); `viewer.spec.js` +1 (AR0602 door
duck-typed trapped+detectable+script, Ctrl+D finds: `trapDetected` 1,
`trigger_detected 0x54` with the PC globalId; then the door is made secret

- unfound — Ctrl+D finds _nothing_, proving the invisible-door cursor
  swallow `:1385–1390` end to end).

## 2026-11-10 — round 76: the second clock — RealTime timers, ChangeAIScript and the 40 px operating distance

Picked the three biggest remaining BCS action gaps (RealSetGlobalTimer,
ChangeAIScript, MoveToObjectNoInterrupt) plus their trigger pair, and in the
process dug the **ids-table masking law**: BG2's `TRIGGER.ids` values carry
`TF_CONDITION = 0x4000` (`GameScript.h:253`) — a **write-only dead flag**,
no code reads it — and `SetupTriggers` binds `i &= 0x3fff` while ignoring
`i >= MAX_TRIGGERS (300)` (`GameScript.cpp:1394–1395`); `SetupActions` masks
nothing. So the demo's `0x40B5/40B6/40B7` bind as **181/182/183**. Every
future ids probe must mask triggers and must not mask actions — written into
`mechanics/scripting/bcs-interpreter.md` §14.

**RealTime is a second clock.** `Game::RealTime` (`Game.h:254`) ticks once
per real 10 Hz tick at three sites (`GlobalTimer.cpp:30/161/186`) **immune
to `DF_FREEZE_SCRIPTS`** — dialogs, fades and pauses stop `GameTime` but
never `RealTime`. We add `game.realTime` incremented per `worldTick`
(deviation: pauses/fades unmodeled, so the clocks diverge only during our
modeled dialog freezes — pinned by a test). `RealSetGlobalTimer`
(`Actions.cpp:176–182`) stamps `int0 * defaultTicksPerSec + RealTime` into
the global (an absolute RealTime deadline; `ticksPerSec` is the **config**
value — 15 on the demo, not the 10 Hz fallback); the
`RealGlobalTimerExact/Expired/NotExpired` trio (`Triggers.cpp:778–805`) all
require **present and nonzero** (`valid && value1 != 0` — a zero timer ≡
missing, the inverse of §9's `GlobalTimerExpired`-treats-0-as-expired),
then Exact is `== RealTime` (a literal one-tick window), Expired strict
`<` (equality is _not_ expired), NotExpired `>`. Releases §9's deferral
(29/21 full-disc occurrences; only Expired ships on the disc).

**ChangeAIScript** (`Actions.cpp:897–905` + `Scriptable::SetScript`
`Scriptable.cpp:120–139`): `int0 >= MAX_SCRIPTS (8)` silent release,
empty/`"NONE"` clears the slot, otherwise swap in. Deviations: no
running-script → `dead` lifecycle (synchronous atomic swap as the new
`Scriptable.replaceScript(slot, compiled|null)`); the `.bs`/`AI_SCRIPT_LEVEL`
branch out of scope. This round lands the **script loader seam** —
`sim/script-loader.js` `createScriptLoader(scheduler)` caches
resRef→`CompiledScript|null`; the action holds one pass on
`peek() === undefined` (the `applySpellWaitRef` pattern) and re-applies after
the async load; a scheduler miss is **cached as null** (silent inert slot —
the hold must release, not hang). `area-boot.js` now shares the instance.

**MoveToObjectNoInterrupt** (ACTION.ids 208, `Actions.cpp:1484–1487`) is
`MoveToObjectCore(..., IF_NOINT, false)` with plain `MoveToObject`: the core
(`GSUtils.cpp:1425–1475`) releases on unresolved operands **without**
interrupting (the `R_ERROR` limb — exactly what the demo's `tiana.bcs`
empty-operand users hit); then the **operating distance**:
`PersonalDistance < MAX_OPERATING_DISTANCE (40 px, `GameScript.cpp:53`)` →
`Interrupt()` (under `IF_NOINT` only; it clears `IF_NOINT`,
`Scriptable.cpp:592`) + release. Since `PersonalDistance` subtracts both
radii (`Core.cpp:84–97`, `c2r(1) = 3` → −24 px), a circle-size-1 pair
releases below **64 px center gap** — we re-pinned the round-63 MoveToObject
test to that law. Deviation: the release **stops** the walk (upstream lets
the blocked path stall; our collision resolution cannot bump into the
target, so a held move would retry-ping-pong). Cross-area targets release
instead of transitioning (worldmap backlog).

Tests: `script-real-timers.test.js` +8 (clock divergence under a frozen
dialog, all three comparisons incl. the value-0 and equality edges,
loader hold-and-release + miss caching, disc binding of 268/60/208 and
0x40B5–7 → 181/182/183); `script-registry.test.js` re-pinned + 1.

## 2026-11-10 — round 77: the engine turns around and puts its armor on — orient_t runs clockwise through the west, and SLOTTYPE rows are the slots

Two user-reported gameplay bugs, both **law** bugs, both fixed at the law
level.

**"Enemies are always rotated 180 degrees wrong direction."** GemRB's
`orient_t` (`Orientation.h:16–45`) is **S = 0, W = 4, N = 8, E = 12**, with
the intermediate sectors proceeding **clockwise through the west half** (SSW
1 … WSW 3 … NNW 7 … ENE 11 … SSE 15); `clampOrientation` is `i & 15`,
`ReflectOrientation` is `orient ^ 8`, and `GetOrient` (`Orientation.h:99–109`)
is the canonical atan2→enum converter. Our sim's formula was
`round(atan2(dx, −dy) / 22.5) % 16` — exactly the true value `^ 8`, so every
actor faced 180° opposite its motion ("fighting with the back of the enemy",
verbatim). New `sim/orientation.js` ports the enum + `getOrient` verbatim and
becomes the **single facing home**: movement sets facing per committed step
(`Movable.cpp:540`; deviation: slow-turn `NewOrientation` unmodelled — we
snap), script `Attack`/`FaceObject` and spell facing go through it, ARE/CRE/BCS
orientation values **pass through raw** (they already store the enum — do not
"convert" ARE seeds), and the renderer indexes BAM sectors by the enum
directly (`CharAnimations.cpp:1281`). Non-actor `atan2` users (pathfinder
bearing, goal/projectile aim angles) are bearing math and stay unconverted.
Law: `mechanics/presentation/animation-stances.md` §Orientation.

**"Equipping any items seems to not work at all"** was three stacked bugs in
the original equip port (slot matrix from 2026-11-08, decisions.md below). (1) **SLOTTYPE row domain**: `InitSlotTypes` uses the
**row NAME as the slot index** (`Interface.cpp:2740–2743`), and col5 FLAGS
bit0 is **stealability only** — its sole GemRB consumer is `FindStealableItem`
(`Inventory.cpp:2108`) — but our port had a `slotExists` gate on that bit,
which rejected every BG2 row with flags 0: armor, belt, boots, cloak, helmet
and shield — precisely the slots a player tries first. A slot exists iff its
**row** exists. (2) **AUTOEQUIP band walk** (`Inventory.cpp:610–652`): our
version lacked the two skips — MAGIC-effect rows (`:636`) and inventory-band
rows — and BG2's rows 18–33 "Personal Item" carry **mask −1 (all bits)**, so
autoequip dropped items into the backpack band. `deriveSlotTypes` now exposes
`packSlot`/`handSlot` sets and `autoEquip` implements the walk with a
**WhyCantEquip subset** (`:2017–2062`: two-handed refuses LEFT;
`CanUseShieldSlot` `:2002–2015` blocks an occupied off-hand and an off-hand
holding a two-handed item), the two-handed/not-offhand flags read from the
**ITM header dword** (`IE_ITEM_TWO_HANDED` `Item.h:30`,
`IE_ITEM_NOT_OFFHAND` `Item.h:45`) instead of the save-game `CREItem` dwords
we do not model (deviation). Faithful consequences, disc-pinned: `SW1H01`
autoequips **slot 9** (the off-hand row wins the file-order walk before the
35–38 quick-weapon band) and `POTN54` lands **row 15** — BG2's POTIONS
ITEMTYPE row carries the Item bit, so Quick Item is GemRB's own result. The
unported WhyCantEquip limbs (`IsSlotBlocked`, ranged flag,
`MagicSlotEquipped`) stay documented deviations. (3) The web's slot labels
were made-up 1–16; `slots.js` now mirrors the demo rows and TLK col3 labels
(row 9 reads "Shield") override them at boot. Debugging also dug the
**sync contract**: equip's `itemTypeOf`/`itemFlagsOf` run synchronously — an
async resolver silently poisons every check to −1 (fixed in test + host).
Law: `mechanics/items/item-icons-and-trade.md` §"The equipment slot domain". `thieving.js`'s
SLOTTYPE docblock cite corrected (`Inventory.cpp:1080–1110` was never the
loader — it is `Interface.cpp:2737–2780`).

**Host projection fix that hid the equip win:** `pushTrade` fed _all_
`inv.items` into the backpack grid, so equipped swords kept reappearing in
the grid (and the probe re-equipped the same sword on every click). The grid
shows **pack entries only** — worn ⇔ `location` is a number ≥ 0, filter
`(it.location ?? -1) < 0` (chargen omits `location`; undefined ≡ pack, same
domain as `equippedBySlot`) — and stacks carry the raw `inv.items` index
(`idx`) because grid position ≠ inv index after filtering. Container-pane
stacks keep pane-local indices.

**UI batch (user directives):** Vitals/APR showed a hardcoded 2/2 — now the
STAT.APR doubled-encoding read (`CREImporter.cpp:1302–1305`), and the
display rule recorded: `attacksPerRound()` mutates `attacker.secondRound`,
**never** call it for display. Journal's "Personal" filter was a copy-paste
`!== UNSOLVED && !== UNSOLVED`. Log-window emoji filter chips moved into the
window header (colored = on, muted = off; `stopPropagation` keeps them out
of the drag zone) with pinned autoscroll (32 px bottom threshold). Gold now
shows in the title bar **and** as the grid's first inert coin tile — gold is
engine state (`Inventory::gold` analogue), not a CREItem, so the tile is
presentation only. Quick slots (rows 15–17/35–38) render as a strip under the
paperdoll — deviation: BG2 drew them on the main toolbar, the web has none.

Tests: `orientation.test.js` +7 (enum table, clamp wrap, getOrient octants,
the `^ 8` mirror regression, enum passthrough); `equip.test.js` rewritten to
the row domain (synthetic GEMS keep the band-filter test honest — potions
land row 15 on the real tables); `equip-real-disc.test.js` +3 (demo row
truth, SW1H01→9 / LEAT01→1 / POTN54→15, sync-`typeOf` contract);
`actions-round57.test.js` + `script-registry.test.js` facing assertions
re-pinned to enum values. Browser-probe end-to-end: armor→Armor, sword→row 9
("Shield"), potion→Quick Item 15, unequip returns the entry to the pack, and
the equipped sword never reappears in the grid; e2e grew the gold-header
assertion (`/💰\s*\d+/`) — still 28/28, no equip assertions existed.

## 2026-11-10 — round 78: BCS inventory presence checks

The demo BCS census found 309 `PartyHasItem`, 198 `HasItem`, and 125
`Contains` occurrences. These triggers now read the same live party and
container lists that item transfers mutate. CRE actors gain a flat
inventory at area boot. It follows the saved slot references and reuses
random treasure resolution (`CREImporter.cpp:1116–1135`,
`Interface.cpp:3251–3254`). The flat representation fits presence checks
and defers runtime slot metadata and ITM flag sanitization.

The two real-disc regressions exposed shared selector bugs. DOOREXIT's
`HasItem(...,Player1)` encodes its single object filter in field 7, just
after the seven IDS fields from BG2's `script.2da` (`ParseBCS.cpp:53–58`,
`GameScript.cpp:1687–1695`). AR1512's `Contains` carries a quoted
container name on an object that also has numeric fields
(`Matching.cpp:151–160`). The resolver now handles both forms and uses
the sender's area to disambiguate named containers.

The party scan preserves the `GetPC(i, true)` dead-slot quirk
(`Game.cpp:222–236/510–522`). Presence checks cover direct items.
Bag stores and the empty-resref `HasItemType` branch need additional
item metadata and store support (`GSUtils.cpp:370–394`,
`Triggers.cpp:1052–1065`). The spec records the remaining selector and
container scheduling dependencies. Tests cover a transfer in both
directions, flag masks, the party scan, BRELM's imported inventory, and
an AR1512 quest item moved into its target container.

## 2026-11-10 — round 79: player body and normal campaign start

The [feature audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md) sets the playability order.
Chromium showed the synthetic PC as a green dot at the AR0602 travel exit
even though the resolver could decode both human bodies. The player now
uses the shared feet-Y sorted body pass, stance, facing and BAM hotspot
(`Actor.cpp:8670–8848`). The dot remains the debug fallback for missing
or loading art. Browser verification observes actual body bitmap draws
at rest and while the player moves.

Normal fresh boot loads `START`, `STARTPOS` and `STARTARE`.
`Game::InitActorPos` (`Game.cpp:393–431`) chooses the start rows and the
party slot column. The demo's normal slot 1 start is AR0602 (3741, 2801),
facing 0. The old (2025, 316) was the offset travel arrival from AR0601.
Default boot uses the absolute point. Explicit area previews keep the
first-entrance or center fallback, and named travel keeps its offset
(`Map.cpp:258–338`). The browser test pins the campaign coordinates.
Tutorial and expansion starts, saved-party restoration and session
continuity across travel remain separate work.

## 2026-11-10 — round 80: one live session across area crossings

The AR0601 ↔ AR0602 travel check used to prove only that the destination
was displayed. A region crossing now keeps the same game and actor.
`bootArea({ mount: false })` prepares an unseen area while the source
remains current. The browser commits after destination resources and
placement are ready. A failed load resumes the original session. A
superseding preview or install invalidates the pending destination.
The default one-map tick loop remains in effect. The web session retains
evicted map objects in memory until an explicit preview or restart ends
that session.

`AreaMap.moveActorTo` follows `MoveBetweenAreasCore`
(`GSUtils.cpp:1382–1417`) and `Map::RemoveActor` (`Map.cpp:2588–2600`).
It preserves the actor ID and actions, clears the old nav path and
collision footprint, and binds movement and collision to the destination.
The footprint now records where the actor was actually stamped.
`oldPos` could point to the preceding cell and leave phantom blocks
after movement or transfer. A second placement correction is the due
west/east case (`Map.cpp:322–330`), which uses the authored x exactly.

The in-memory adapter keeps map and NPC identity on return. It defers
serialized swap-out, the full party and familiar travel policies, and
worldmap state. Chromium checks HP, inventory, globals, journal, clock
and changed NPC state across the real round trip, then separately proves
that a missing destination leaves the source usable. Headless checks
cover footprint cleanup, queued actions and ID preservation.

## 2026-11-10 — round 81: scoped variables and the first area pass

Use one variable resolver for packed BCS addresses and separated DLG
text parameters. Store actor locals on the sender and use the game's
named area store for both explicit area names and `MYAREA`. The named
store carries area values through in-memory eviction. Script access to
named areas requires the map to be loaded, as in
`GSUtils.cpp:1753–1795/1803–1854`. Keep the host's raw game-variable
API available for inspection. Signed comparisons and timer deadline
comparisons share the same 32-bit storage.

The area's Scriptable wrapper shares the ID assigned to its map before
its actors. Tick one bypasses the phase check
(`Scriptable.cpp:187–193`, `Map.h:282)). The AR0602 demo test verifies
the original startup flag writes under these rules. The response
scheduler and its cutscene actions are tracked separately in the
[BCS spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md#16-compiled-variable-scopes).

## 2026-11-10 — round 82: Ilyich encounter and the keyed exit

Drive the dialog menu, combat targeting and BCS allegiance tests from
the actor's shared allegiance field. `Enemy()` clears charm effects
before assigning 255 (`Actions.cpp:872–883`). `NearestEnemyOf` uses
the good and evil groups, range and visibility
(`GSUtils.cpp:1920–1928`, `Matching.cpp:96–137/721–769`), with the
sim's pixel-ray LOS. The browser PC carries player allegiance and the
standard visual range so both sides can resolve and reach targets.

Handle the first talk count and stop on the engine's successful dialog
entry path (`DialogHandler.cpp:230–255`). Scripted talks and player
clicks request the same count behavior. External transitions keep
their continuation path. A shared live-inventory lookup also gives
both door and container actions the correct key-holder search
(`Highlightable.cpp:81–132`). Legacy detached item arrays remain
supported. Containers keep their keys and flagged doors consume them.

The browser integration uses the demo's own Ilyich dialog, Shelf 2 key
and reciprocal travel regions. It stages the player between encounters
and pins combat RNG and player durability. The route asserts real
damage in both directions and retention of the live state on return.

## 2026-11-10 — round 83: chargen v2 (random class, level 3–5) + the GUIScript levelup laws + regen button + PlayerHud

User requests: give the randomly generated hero 3–5 levels with random
combat/thief/mage skills so fighting, stealing and spellcasting become
testable; add a UI button to reroll the hero; minify the top control
panel; keep a 3–5-line always-visible hero strip (the big stats window on
a hotkey follows).

**The numeric laws live in the Python GUIScripts, not the C++ engine.**
GemRB's C++ side never consults THAC0.2da for BG2 — `Actor::LevelUp` just
stores results; the values are computed by the GUIScripts at chargen and
level-up. New `packages/sim/src/levelup.js` ports the three rules chargen
needs (tests `levelup.test.js`, exact synthetic-table pins):

- **THAC0** — `LUCommon.py:262–295` SetupThaco reads
  `ThacoTable.GetValue(ClassName, str(Level + 1))`, applied only when
  smaller than the current `IE_TOHIT` (`:284–287`). Column resolution is
  **exact header name** (`TableMgr.h:51–53` → `2DAImporter.cpp:131–138`
  GetColumnIndex loop), THAC0.2da headers are `"1".."40"`, and the level
  the script passes is the **internal 0-based** one (`CharGen3.py:18`
  writes IE_LEVEL 0; SetupThaco calls `_SetupLevels(pc, Level, −1)` at
  `LUCommon.py:268` with caller offset −1). Net port law: class at
  1-based level L reads header `str(L)` ≡ `row[L−1]`. A fresh-chargen
  (level 0) read of header "0" misses, the `if thac0` guard skips, and
  the engine default 20 survives — exactly every BG2 class's level-1
  THAC0. Deviation: multi/dual-class `Levels` arrays
  (`LUCommon.py:155–195`) unmodelled — single class only.
- **Max HP** — `LUCommon.py:331–455` SetupHP: the per-class HP table is
  the `TABLE` column of hpclass.2da; rows are 0-based (row 0 = first
  level's die), columns `[sides, rolls, bonus]`. On the GemRB-default
  "Maximum HP" path (`Difficulty < 3`, `:431–447`) each level takes the
  **average die without rolling**: `int(AddedHP/Divisor + 0.5)`, min 1 —
  we port this path verbatim (`maxHpAtLevel`). The dice branch
  (`Difficulty ≥ 3` + `hpconbon` MIN_ROLL floor, `:379–381`) is
  unmodelled.
- **Starting gold** — `bg2/CharGenEnd.py:56–71`:
  `Roll(ROLLS, SIDES, MODIFIER) * MULTIPLIER` from strtgold.2da, with
  the `multiplier == 0` closest-class guard ("bg2 is missing entries":
  MONK→FIGHTER, SORCERER→MAGE, `:59–65`) — the ROLLS/SIDES/MODIFIER read
  follows the swapped row. Census: the demo disc carries MULTIPLIER 10
  for all classes, the guard is dead here but ported verbatim.
- `CharGenEnd.py:23` writes `IE_NUMBEROFATTACKS = 2` (doubled encoding's
  1.0 APR) — chargen keeps `numAttacks: 2`; upstream learns spells/gear
  from `CLAB<class>.2DA` ABILITIES cells (`GUICommon.py:137–205`,
  GA_/AP_/SPIN prefixes through `AddClassAbilities :159`) — CLABMAGE is
  not on the demo KEY, so the mage innate list (SPWI112, +SPWI212 at
  L5) stays a KEY-verified hardcoded fallback.

**Demo-disc census (GRB_TEST_DATA=1, probed 2026-11-10):** THAC0,
HPCLASS, HPWAR (10/1/0), HPWIZ (4/1/0), HPROG (6/1/0) and STRTGOLD all
resolve through the KEY. Real rows: FIGHTER `20 19 18 17 16…`, THIEF
`20 20 19 19 18 18…`, MAGE `20 20 20 19 19…` at headers `str(L)`;
STRTGOLD FIGHTER 5d4×10, THIEF 2d6×10, MAGE (1d4+1)×10. One vendor-table
quirk: hpclass maps THIEF→**HPROC** but the demo ships the thief die
table as **HPROG**, so `loadChargenTables` retries the documented demo
alias before giving up. `makeDefaultPC` consumes the loaded tables when
present, else fallback constants proven equal to these real rows;
missing/short tables fall back per-table, never zero out.

**Thieving remains a documented statistical deviation:** no per-level
thieving writer exists in GemRB for BG2 at all (engine + GUIScripts
dug: `IE_THIEFSKILL` is only read for IWD2's THIEFSKILL column,
`Actor.cpp:1726`; BG2 gains ride CLAB columns via AddClassAbilities) —
chargen pseudo-randomizes a level-scaled spread (26+d6+8·(L−1) budget,
cap 95, remainder to luck). This round fixed a spread bug the new tests
caught: `roll(1, max(1, left))` returned ≥1 at `left = 0`, drove the
budget negative and produced **negative luck** via `floor(−1/2)`.

**Test-RNG note:** `createRng` is plain xorshift32; small adjacent
integer seeds have strongly correlated _first_ outputs (seeds 0–119 all
rolled the same chargen class). Not a parity problem (the engine seeds
from game state, the host from `0xc0ffee`), but property tests must
stride their seeds; the chargen tests now use `i*9973+17` with a
comment.

**Host (UI polish, no new engine law):** `⚒ new hero` (`#regen`) rerolls
the hero in place through a new `applyChargen(pc, gen)` seam —
`removeEquipEffects({owner: pc})`, field rewrite incl. spells and
thieving, inventory rebuild (`pc.inv.items.length = 0` + re-add; gold
written as engine state `pc.inv.gold`), then `syncWeaponDice` +
`pushChar`/`pushTrade`; guarded on a booted area, a live pc and
`!session.traveling`. Travel never rerolls the hero. Boot uses the same
seam. The dev-only buttons (harness/scripts/dialog dumps) collapsed into
a `<details id="devtools">` pill and the header tightened. New
`PlayerHud` (ui/stats.jsx) is the minimal 3-line always-visible strip —
name · class lvl, HP bar, HP/THAC0/AC/attacks/gold — a pure projection
of the char store (rule 5); clicking it toggles the Vitals window. The
HP-diff tick guard now pushes the char store unconditionally (the HUD
stays live even with the window closed).

Same-turn follow-ups (user requests):
**window bodies are now drag targets too** — not only the title bar: a
`grb-body` pointer-drag arms after a 4px threshold, never steals presses on
interactive controls (`button/a/input/textarea/select/[draggable]`), ignores
touch pointers (so scroll gestures survive), and persists like a title-bar
drag (GemRB dragged by titlebar only; web convenience deviation). **Game Log
is always pinned to the newest line** (user law: "always scrolled to bottom")
— the old unpin-on-scroll-up was removed, and the anchor now re-applies on
(re)mount too: the effect keyed on message count missed close→reopen, which
left the panel at a stale offset — that was the bug behind the report.
`PlayerHud` reworked to semantic, keyboard-accessible elements (`<button>`
root toggling Vitals, native `<progress>` HP bar) after the a11y lint; e2e
pin `hp.pcMax ≤ 6` (old 1d6 chargen law) re-pinned to the v2 band
`12…50` (MAGE 4/lvl @3 → FIGHTER 10/lvl @5).

Tests: `levelup.test.js` (4 new) + rewritten `chargen.test.js` (5, v2
shape/fallback/tables/loader-alias coverage) — `npm test` 772/725/0 (47
skipped w/o disc), `GRB_TEST_DATA=1 npm test` 772/772/0; Playwright e2e
31/31.

## 2026-11-10 — round 84: the status panel retires into the Game Log; compact UI batch

User law: "status panel probably not needed at all as we have game world log
panel (just use correct filters messages classification, like move to x, y
is only for very verbose level)". So the `#status` HUD window is deleted
(store, component, CSS, rule-6 id) and `status()` in the host now just
pushes a Game Log entry: errors ride the 📊 `status` category, routine
read-outs ("walk order → …", PAUSED, area size lines) the new 🔍 `debug`
category. `status()` call sites were re-graded by meaning while at it —
opened/locked containers, disarm results and refused actions → `status`;
XP/equip/unequip world changes → `world`; "nothing to talk to"-type hints →
`status`. `mainLogger.message("UI", "walk order…")` (a per-order routine
line) was demoted to `.debug` per the same classification law.

Verbosity is by category, never per entry (the log has no level field): 🔍
`debug` starts **off** in normal play; `?grbLog=verbose|debug` boots with it
on (that param already drives the console logger). In that power-user mode
the 🔧 engine→log **mirror** starts **off** too (store.js `verbose`/
`mirrorEngine`): the console already streams every line, and at DEBUG level
the tick/Scripting/Action flood (~30 lines/s) churns the 120-entry
scrollback and evicts the world lines it exists to keep — this is also why
e2e cannot wait on engine-stream text; boot readiness now waits on the
always-on `You enter ARxxxx.` world line. The 🔧 chip toggles the mirror
("you mirror what you can see").

Same batch (user UI requests): `PlayerHud` is draggable (persisted in
`grb-hud`, 4px arm threshold, resize re-clamp) and defaults to top-center;
**all windows re-clamp fully into the viewport on resize** (`windows.jsx`
clamp law `x = max(0, min(x, W - w))`); Vitals window compacted to chip
rows; the hover actor-tip and the `#inspect` window got CSS compaction
(smaller type/rows/bars). e2e migrated: every boot URL carries
`grbLog=verbose` (e.g. so the walk-status debug lines reach the log), 53
`#status` locators → `#messages`, the boot px-line waits → the `You enter`
world line, the avatar-law test boots `grbLog=debug` (console stream; the
mirror is off by law so the log stays readable — its wait moved to the
world line too), and the old `not.toHaveClass(/error/)` became "boot pushes
no 📊 status row" (`#messages .grb-msg-status` count 0).

Deviation note (rule 1): GemRB's message window has no verbosity tiers at
all — every `DisplayMessage` lands. The tiering is a web convenience for a
log that now carries both narrative and debug lines; the engine's level
ladder (COMBAT default, `Logger.h:27–36`) still gates the stream itself.

Tests: `npm test` 772/725/0 (47 skipped w/o disc), `GRB_TEST_DATA=1 npm
test` 772/772/0; Playwright e2e 31/31 after the migration.

## 2026-11-10 — round 85: door art swap, boot-paint law, door/chest colors

User report: "an opened door still renders closed, blocks walking, and has
no colored highlight." Two real defects + one non-bug; all three dug to the
law (new `mechanics/world/doors.md` §14 is the reference — do not re-dig
`WEDImporter.cpp` / `TISImporter.cpp` / `Tile.h` for door art).

**Opened doors had no art** because the WED door-tile swap was the last
deferred piece of `ToggleTiles` (`doors.md` §3). Truth of the renderer: a
door is not a sprite — its cells are ordinary **overlay-0 tilemap cells**
whose tile gained a second frame run: `Tile { anim[2] }` with
`GetAnimation() = anim[tileIndex] ?: anim[0]` (`Tile.h:18–50`), the runs
loaded by `WEDImporter::AddOverlay` (`WEDImporter.cpp:76–145`, 10-byte cell
entries, `secondary == 0xffff` ⇒ no anim[1]) via
`TISImporter::GetTile(indices, secondary)` (`TISImporter.cpp:54–79`), drawn
after the floor and before sprites (`Map.cpp:977`). `ToggleTiles` writes
`tileIndex = State ? !closedIndex : closedIndex` ⇒ **the secondary run
shows iff `open XOR closedIndex`** — nothing beyond the door's live state
is needed, which is exactly how we model it (no tile store). ARE↔WED
pairing is by short name (`GetDoorIndices`, `WEDImporter.cpp:219–252` from
`AREImporter.cpp:912–915`, missing twin ⇒ `Found door without WED entry!`
— live in the AR0100 fixture: ARE door `SWIRDOOR` vs WED door
`DOOR0001`). Empirical art layout pinned by exporting the AR0602/DOOR01
tile (54,19): for BG2's typical `DoorClosed = 1` doors the baked primary
anim[0] run is the **open doorway** and anim[1] is the **closed door** —
GemRB bakes its background from anim[0] too and blits anim[tileIndex] over
it. Port: `composeAreaView` exposes `doorArt` (cells = the ToggleTiles
list, `secondary` RGBA from the floor TIS = `wed.overlays[0].tileset`);
`drawDoors` (`apps/web/main.js`) blits secondary over the baked floor iff
`isDoorOpen() !== closed` — first cut of that condition was inverted and
the tile-pair export caught it. BG1's night-'N'/rain-'R' TIS suffixes
(`WEDImporter.cpp:96–117`) stay unneeded on the BG2 day path.

**Boot-paint law corrected**: the model comment (and `doors.md` §5 as
cited) claimed ARE load paints every door closed (`AREImporter.cpp:424–428`
— that is the v1 path). The v3 path re-toggles each door **into its own
state**: `door->SetDoorOpen(door->IsOpen(), false, 0)`
(`AREImporter.cpp:1627–1631`), so ARE-authored `DOOR_OPEN` doors boot open
with `trigger_harmlessopened` (0x9d) queued; demo-wide census: 31 of 831
doors. Pinned on AR2900 (the Watcher's Temple eyes): 6 doors, EYE01–EYE05
boot open, `ticks 0`, one `0x9d` each. `area-boot.js` now boots
`door.setDoorOpen(door.isDoorOpen(), …)`.

**Open door blocking is not a bug**: the swing-arc `openImpeded` cells
stay `DOOR_IMPASSABLE` while open (`UpdateDoor`, `Door.cpp:65–101` — §2),
and a flood-fill probe from both sides of AR0602/DOOR01 reached the far
side in both states; the "blocked" feeling was the missing art swap making
open doors indistinguishable from closed ones.

**Colors**: new debug-outline law under `#ents` — doors open green
`#40ff80`, openable closed orange `#ffb000`, locked red `#ff3030`
(`DOOR_LOCKED 2`), new `#hl-doors` filter; chests recolored to the same
law with `CONT_LOCKED` **bit 0** (`containers.js:15`). Stated deviation
(rule 1): GemRB draws no colored interactable outlines at all — its
feedback is tooltip/cursor (`GetDoor(Point)`, `interaction.js`); these are
host debug affordances, gated by rule 5.

Tests: AR0100 fixture `doorArt` pairing test (cells-empty WED door,
`SWIRDOOR` unpaired ≡ the upstream warning); disc census AR0602 — 21 doors
↔ 21 art entries, 87 ToggleTiles cells, 100 % anim[1] coverage; AR2900
boot-open census; AR0700 test's stale "boots all closed" comment rewritten
to the per-door law (assertions unchanged). `docs/engine/mechanics/world/doors.md`
§3/§5/§14.

## 2026-11-10 — round 86: script ownership for the opening cell

The normal BG2 spawn sits inside Cell03. Its exit depends on Imoen's
orders in `NEWGAME.bcs`, so the action executor now transfers an
override to its recipient's action slot or queue
(`GameScript.cpp:2180–2203/2234–2264`). Both compiled and dialog-text
records share the dispatch. Queued override entries keep their order
through BG2's queue clearing. The browser loads the demo's instant
and sleep tables and keeps off-screen recipients active until their
forced work drains, approximating GemRB's AddAction wake under the
viewport scheduler.

Add `Unlock` over the door and container lock state
(`Actions.cpp:2369–2385`). The real-disc test uses the original
unlock/open records and fixtures for Imoen and CSJon. The complete
cutscene and navigation from the campaign spawn remain open.

## 2026-11-10 — round 87: authored campaign actors and mouse input

Load the nonparty roster for campaign sessions from `BALDUR.GAM`
(`GAMImporter.cpp:32–39/104–105/191–196`). Keep its area placements in
the game and attach matching actors after the ARE load
(`Game.cpp:828–842`). Use the same CRE construction for placed,
persistent and scripted actors. `CreateCreature` mounts the result
when its action resumes so a late lookup cannot spawn an actor after
cancellation (`Actions.cpp:757–760`, `GSUtils.cpp:849–918`). The
browser attaches sprites to newly mounted actors. The real-disc test
runs CSJon's creation and the compiled cell-opening orders. The
cutscene runner is still required for normal play from the cell.

Use the requested mouse bindings. Right-click orders movement over
ground or opens the selected object's actions. Right-drag pans.
Left-click inspects a character and selects it if it belongs to the
party. Left-drag selects living party members within the rectangle
(`GameControl.cpp:450–462/2672–2693`). Keep browser selection in the
view and issue walking orders in party order (`GameControl.cpp:2402–2442`).
Additional party members use adjacent destinations until the formation
table and rotation are ported. The existing object menu keeps the
same engine verbs and DOM ID.

## 2026-11-10 — round 88: authored rescue and room-scale camera

Dispatch the original BG2 cutscene response from the named BCS onto
the resolved runner (`Actions.cpp:840–861`, `GameScript.cpp:1936–1991`).
Hold ordinary scripts while queued actions run and return input when
the scene ends or a dialogue starts (`Scriptable.cpp:282–286`,
`GSUtils.cpp:1220`). Explicit area previews omit campaign cinematics
because they lack the campaign roster. A missing script or runner
releases the mode. `DestroySelf` drops the searchmap stamp and schedules
removal on the next map pass (`Actor.cpp:5778–5792`,
`Map.cpp:2447–2455`). The port verifies the original Imoen rescue and
opening-cell navigation while visual and sound cues remain pending.

For CODE_MIRROR and VHR2, flip east-facing frames at draw time around
the BAM hotspot (`CharAnimations.cpp:1050–1070`,
`Animation.cpp:153–175`). This shares the raster between both facings.
Resolve scripted speaker and speech TLK strings before inserting the
line into the Game Log, so Preact receives text values.

The browser centers on the protagonist at room scale on spawn and
travel. Remove the Fit button. In the dev panel, Normal, 5× and 10×
change the rate that the browser feeds world ticks. The tick duration
and animation clock rules stay the same. The optional `grbTickSpeed`
URL parameter initializes the selector for automation.

## 2026-11-10 — round 89: overhead speech, ground circles and Game Log

Anchor each actor's single speech bubble above the BAM frame currently
on the canvas. Keep the six-second lifetime and use decreasing CSS
opacity for the final 2.56 seconds. GemRB bases the overhead rectangle
on circle size (`OverHeadText.cpp:94–101/169–172`), while the web view
uses the frame and clears its debug name. Remove backdrop blur from the
bubble so the single opacity ramp controls its appearance.

Draw actor ground circles before body art and use GemRB's fallback
ellipse dimensions (`Actor.cpp:8726–8742`, `Selectable.cpp:20–28/55–58`).
Use the requested red, orange, green and grey categories based on
current allegiance. Selected circles use a stronger stroke. Keep
the actor and enemy filters as debug affordances.

Start the Game Log's engine filter off at every verbosity setting.
The raw stream still reaches the browser console according to the
engine log level. The filter can mirror it on demand.

## 2026-11-10 — round 90: Game Log anchor past the scrollback cap

The Game Log keeps 120 entries (`pushMessage`, `apps/web/ui/store.js`).
Past that cap every append evicts the oldest line, so the rendered length
stops changing for the rest of the session — a length-keyed autoscroll
effect is dead exactly when a flood is most likely. The anchor now keys on
the tail entry's monotonic `key`, which changes on every append (and on
filter flips that expose a different tail).

Preact re-attaches inline function refs on every render, so the
`.grb-logscroll` ref callback had in practice already re-anchored each
time; the tail-keyed effect states the law explicitly rather than relying
on that framework detail, and keeps working if the ref is ever hoisted or
removed. New Playwright pin floods 200 entries plus one deliberately tall
(wrapped) line through the store and asserts the view stays bottom-anchored
while the oldest line is evicted — the store now exposes
`window.__grbPushMessage` as an e2e hook (same append path as the host,
no synthetic DOM pokes). No upstream equivalent: GemRB's message window
has no scrollback cap to test.

## 2026-11-10 — round 91: area-extension PRO records decode (audit P12)

The decoder demanded 0x400 bytes for an `AreaExtension == 3` record, but
GemRB reads the extension only through `tileCoord` at 0x24B and then skips
180 reserved bytes (`PROImporter.cpp:131/141–143`). The canonical record is
therefore **0x300 (768) bytes**, and every flagged projectile on the demo
disc is exactly that size — all 94 of 140 (`ARROWEX`, `CLOUD`, `CLOUDKIL`,
`FIREBALL`, …). Round 20's guard rejected every one, so each cast logged
"failed to load … using default projectile" and flew as the default
projectile instead of taking the documented area-extension route.

`parsePro` now requires `PRO_EXTENSION_READ_SIZE` (0x24C — the last byte it
reads; a record with the reserved tail trimmed still decodes) and exports
`PRO_EXTENSION_SIZE` (0x300) as the canonical size. The synthetic fixtures
build 0x300-byte records and keep a genuinely truncated case; the new
`pro-real-disc.test.js` decodes all 94 and pins `ARROWEX`/`CLOUD` extension
fields straight off the disc. Behavior consequence: area-extension spells
now land their payload at cast end via the documented direct-apply fallback
(mechanics/magic/projectiles.md §7) rather than riding the default projectile —
explosion/child simulation is still unported. Law: mechanics/magic/projectiles.md §3,
feature-audit P12.

## 2026-11-10 — round 92: one weapon projection, band-aware main hand (audit P09)

Audit P09 was two bugs wearing one coat. The web `syncEquippedWeapon`
copied the dice fields of an ITM weapon header but silently dropped
`range` (`Inventory.cpp:1515`), `rechargeFlags` (`Item.h:55/58`,
`Actor.cpp:7166–7172`) and the `altDice*` triplet (`Item.h:121/132/134`,
consumed by the MC_LARGE_CREATURE limb at `Actor.cpp:7551–7555`) — so a
player's greatsword swung with fists' reach and drow weapons lost their
alternate dice. The NPC boot path (`area-boot.js loadWeapon`) carried
them, which is why only player equipment broke. Both writers now call
the shared `weaponInfoFromHeader` in `combat.js`; the fist case is the
documented `null` (`diceSides === 0`).

The second bug was slot choice: the scan picked the lowest-numbered
occupied row whose mask accepts weapons. BG2 row 9 (off-hand, mask
shield|weapon) is where AUTOEQUIP lands a lone weapon, but a shield
worn there outranked a sword in the Quick Weapon band — the equipped
weapon became invisible to combat. `equippedMainHand` (`equip.js`)
now mirrors the engine's read order: the `SLOT_EFFECT_MELEE` band 35–38
first (the position `GetEquippedSlot` reads the equipped word from,
`Inventory.cpp:1295–1308`, `CREImporter.cpp:1102–1114`), then the first
weapon-masked row as the AUTOEQUIP fallback. Deviation: upstream's
AUTOEQUIP damage ranking (`Inventory.cpp:1784–1825`) is unported — the
first weapon-masked row wins, not the best weapon.

Coverage: `equip.test.js` pins the band-over-row order synthetically;
`equip-real-disc.test.js` adds the audit's acceptance integration on the
real tables — SHLD01 on row 9 cannot mask SW1H01 in the band, the shield
alone projects to `null`, the longsword projection is pinned field for
field (`range 1`, `rechargeFlags 3` = USESTRENGTH|USESTRENGTH_DMG), and
SW2H10's header `range 2` proves reach survives the projection.
Law: feature-audit P09.

## 2026-11-10 — round 93: See/Detect line of sight (audit P08)

Audit P08 was the last standing deviation in the script-trigger family:
`See`/`Detect` skipped `CanSee`'s final limb. Upstream law
(`GameScript/GSUtils.cpp:560–641`): `CanSee` = ValidTarget → same non-null
map → range limb → **`return map->IsVisibleLOS(target->SMPos,
Sender->SMPos)`** (`:596`). The ray is the round-67 searchmap cast
(`PathFinder.cpp:816–837`): SIDEWALL cells block, and via the
GetBlockedTile fixup so do DOOR_OPAQUE doors, while plain impassable
terrain and stamped actors do not (`Map.cpp:2314–2317`).

The nuance that makes this more than a ray: the `los` local that gates the
limb (`GSUtils.cpp:581–595`). An **actor** sender gets
`dist = GetVisualRange()`, `los = true` — LOS enforced. A **non-actor**
sender gets `dist = VOODOO_VISUAL_RANGE` and `los =
HasFeature(RULES_3ED)` — **false on BG2** — so `if (!los) return 1;`
bypasses the ray entirely: area scripts see through walls. Upstream's own
comment cites iwd2 ar6102 (`SeeDeadMandal`) for exactly why that quirk
stays. Ported verbatim: `seeCore` consults
`target.map.isVisibleLOS(owner.pos, target.pos)` only when
`owner.type === TYPE.ACTOR`.

`Map::isVisibleLOS` (`map.js:183`) and the pathfinder ray were already
committed (round 67) for the `Attack` walk-or-swing gate — this round only
wired the third consumer, plus `game.js`'s target selection already uses
it. LastSeen/LastMarked/LastTrigger bookkeeping (`GSUtils.cpp:626–638`)
stays skipped: no objects bag on Scriptable yet (documented DEV).

Coverage: `script-stats-identity.test.js` gains a pin — a synthetic
SIDEWALL cell inside visual range zeroes `See`/`Detect` for an actor
sender, the same target one row off is seen, and the identical wall is
invisible to an area sender (`TYPE.AREA` ⇒ range-only, BG2). Law:
feature-audit P08.

## 2026-11-10 — round 94: the area picker advertises only byte-resolvable floors (audit P10)

The browser picker listed 248 areas by **KEY membership** — `key.has(a, wed)`
is a pure TOC lookup (`KeySource.has` forwards to `ChitinKey.has`), and the
demo's trimmed install lacks the BIF archives most of those TOC rows point
into. Membership therefore proved nothing: only eight areas actually load a
floor in the viewer. (The audit's "248" was membership-after-same-named-TIS;
the full KEY census is 358 ARE rows.)

The fix moves the census into core as `loadableAreas`
(`packages/core/src/world/areas.js`) and makes the web host await it
(`apps/web/main.js` boot). The probe mirrors `composeAreaView`'s throw chain
exactly and stops before heavy work: ARE bytes → parse → `wedResRef||name`
WED bytes → parse → overlay 0 exists → overlay 0's tileset TIS
(`wed.overlays[0].tileset || wedName`, area.js's "not composable" law)
parses. It reads **bytes**, so it distinguishes the audit's two cases:

- **missing archive** — a resource in the chain returns no bytes → filtered
  out of the picker; the census log line reports the count every boot
  (`picker: 8 loadable of 358 KEY-named areas (350 … missing archives, 0 …
runtime gap)` on the demo).
- **runtime gap** — bytes present, layout unsupported → also filtered from
  the census _outcome_, but the load-time `composeAreaView` throw remains
  the law for anything that bypasses the picker; GemRB has no picker at all
  (it loads what the game asks for and the importer throws), so this whole
  census is a documented host convenience.

A mid-round detour: an index-only `scheduler.exists()` (TOC-only) probe was
prototyped and **removed** — it reproduces the exact false-positive class
the audit condemns, and nothing sane consumes it; `scheduler.has` keeps
reading bytes.

Disc census + acceptance pins: `areas-loadable-real-disc.test.js` (the
exact 8 — AR0601–AR0607 + cave AR0714 — census counts `[8, 358, 350, 0]`,
AR0700 absent, and `composeAreaView` builds a canvas for every advertised
area), `areas-loadable.test.js` (synthetic ok/bytes split through the
GPL-demo AR0100 fixture). Law: feature-audit P10.

## 2026-11-10 — round 95: the ability table loaders are awaitable (audit P11)

The real-data DEX AC suite was the one flaky gate in the repo: the disc
tests started the fire-and-forget `ensureDexMods`/`ensureStrMods` load and
slept 50 ms, and the same fire-and-forget contract meant a first combat
tick could read a missing ability row — GemRB loads these tables
**synchronously** at interface init (`Interface.cpp:96/99/104`), our async
scheduler only approximated that. The audit (P11) demanded awaiting actual
readiness plus a deliberately-delayed-load test, not a longer sleep — a
re-timed flake is still a flake.

Law: `ensureStrMods`/`ensureDexMods` (`sim/ability-bonuses.js`) return a
**readiness promise** — the in-flight load, stored on
`game._strModsLoading`/`_dexModsLoading` so a second call returns the same
promise and never re-issues the load; `Promise.resolve()` when the tables
are already present, injected, or there is no tableLoader (every early-out
is awaitable). `bootArea` awaits both at both boot paths, so the first
`refreshActorEffects`/attack-roll tick already carries the ability rows —
this is what "before any actor exists" (`Interface.cpp:99`) means on an
async scheduler. Ignoring the promise stays legal: the no-bonus branch
(`strengthBonus`/`dexterityBonus` on an undefined table → row 0 / sentinel
law) is unchanged for callers that do, and `ensureDmgInfo` deliberately
stays fire-and-forget (its readers were already null-safe; expanding the
await surface is not free on the boot budget).

Tests: both disc suites now `await ensure*(game)` — the sleeps are gone
(structurally, not re-timed). `ability-bonuses.test.js` exercises the
audit's demanded shape: a tableLoader that resolves **after 10 ms** leaves
`game.strMods`/`game.dexMods` unset (no-bonus branch live) until the
promises resolve, materializes both families exactly once, issues exactly
one `load` per table across the double-`ensure` guard calls, and still
never overwrites an injected table. Law: feature-audit P11 note,
`mechanics/characters/stat-modifiers.md` (strmod implementation paragraph).

## 2026-11-10 — round 96: browser pin for the stats windows (directive 7 closed)

The big stats/equipment windows behind hotkeys existed end-to-end —
`VitalsWindow`/`EquipWindow` render through the Preact window layer
(`overlays.jsx`), the `char` store splits `open` (`#char`) from
`equipOpen` (`#equip`), and `main.js` toggles them on `c`/`e` with
`Escape` closing the topmost — but nothing proved the full loop in the
browser, so "mounted behind a hotkey" stayed on the open-directives
list. It is now an assertion, not a vibe: `viewer.spec.js` boots
AR0601, asserts the vitals sheet is open by default with **live engine
projections** (the title `Vitals — <name>`, and exactly one each of the
`HP n/m`, `AC`, `THAC0` and `Gold` cells — gold being engine state, so
its presence is also a game-state pin), toggles `c` closed and open
again, opens the paperdoll on `e` (paperdoll + quick-band
`.grb-char-slot` buttons per `ui/slots.js`), and `Escape` closes it.
The Escape-order quirk (`Escape` closes vitals before the paperdoll
when both are open) is exercised by closing vitals first, so the pin
tests the equip-alone path.

Also in this round: the implementation plan's stale "two windows
toggled together by `c`" line was corrected to the independent `c`/`e`
law (split since 2026-11-09, `store.js` comment), and the feature audit
now carries its closing status line — **all P01–P12 closed as of
round 95**.

## 2026-11-10 — round 97: the Take* family rides a shared MoveItemCore

The census kept pointing at steal-shop scripts, and all of them bottom
out in one C++ helper, so the batch ported the helper first:
`GameScript::MoveItemCore` (`GSUtils.cpp:646–730`) — the law being the
`RemoveItem` resref scan (`Inventory.cpp:557–581`: reverse slot walk,
`flags` exact-match skip, `flags=0` refusing only masked (`UNDROPPABLE`)
items, empty resref matching anything, STACKED split where the source
thins and the copy carries `count` `:530–553`), the `item.Flags |=
setflag` stamp, and the two `InParty`-border messages (`LostItem` when a
party member loses and nobody in party gains, `GotItem` the mirror —
both `DisplayMsgCentered(…, FT_ANY)`, i.e. gated by `HasFeedback`,
`DisplayMessage.cpp:391–400`). Two upstream quirks kept verbatim: an
invalid destination **destroys the stack yet returns `GotItem`** (the
file's own comment: "actually it was lost, not gained", `:699–703`), and
`MIC::Full` is unreachable in the port because there is no slot capacity
— so the whole `InventoryFull` + drop-at-feet limb (`:705–724`) can
never fire, same precedent as HC 110 in `inventory.js`. On top of it:
`TakePartyGold` (`Actions.cpp:2908–2922`) — the clamp is an **unsigned**
compare so `int0 = -1` takes everything; `Game::AddGold`
(`Game.cpp:1414–1425`) is silently zero-inert (`if (!add) return`) and
messages the delta through `DisplayConstantStringValue`, which is
`fmt::format(DisplayFormatValue)` (`DisplayMessage.cpp:274–280`, `:26`)
— a `"text: value"` join, ported as a `param` number on the
`onDisplayString` payload that only the host renders (rule 5); the
"fixes PST limlim shop" limb credits a **non-party Sender** with the
taken gold into its own `IE_GOLD`. And `TakeItemListPartyNum`
(`Actions.cpp:4826–4854`, a gemrb extension): the count is **signed**,
so `int0 = 0` harvests everything; the party walk counts down but `j++`
re-consults the **same member** after a success; and `if (count == 1)`
at the tail grants the 2DA's `QueryDefault()` row — a value `count` can
only reach from 2 with exactly one success, a quirk pinned as-is.

Two corrections ride along. First, the opcode belief from the earlier
census notes was **wrong**: the demo `ACTION.ids` bind `TakePartyGold =
117` and `TakeItemListPartyNum = 226` (277/278 do not exist in the chitin
table; the IESDP mirror agrees) — the disc test now proves the binding.
Second, `displayStringCore` grew the `param` payload precisely for the
`DisplayFormatValue` join, closing a seam the gold messages exposed.
Deviation ledger (full list in `port-manifest.json`): the gold pool is
`party[0].inv.gold` (the `Game::GoldTotal` analogue), not a global; the
table load holds the action one tick (awaitable-loader doctrine, P11)
instead of syncing `LoadTable`, and a world with no `peek`/`load`
contract bails `"done"` rather than hang; the `GetItemContainer`
bag-as-store fallback (`GSUtils.cpp:411–432`) and `EA_FAMILIAR →
FindPC(1)` are unported; the default grant is a bare `makeStack`, not a
`CreateItem` ITM instantiation. `TakeItemList`/`TakeItemListParty`
(`Actions.cpp:4792`/`:4808`) stay open but are one-liners over
`moveItemCore` now. Law: `mechanics/scripting/bcs-interpreter.md` §19.

## 2026-11-10 — round 98: TakeItemList and TakeItemListParty close the Take* family

Round 97 left the two non-counting siblings open; both are table-driven steals
over the same `moveItemCore` seam, and the dig confirmed a loop-structure
difference worth pinning.

**`TakeItemList` (`Actions.cpp:4792–4806`, `O:Target/S:ResRef`)** —
`GetScriptableFromObject` the operand, and a **null or non-actor** target bails
before the table even loads (`:4795–4797`). Then per row
`MoveItemCore(tar, Sender, tab->QueryField(i, 0), 0, IE_INV_ITEM_UNSTEALABLE)`
with `tar` as the **source** (unlike the Party variants where the party is the
source): the action steals everything listed off one named actor into the
Sender. No count, no `QueryDefault` grant, return values ignored. Deviations:
the **chitin ACTION.ids has no TakeItemList row at all** (disc census: 219 is
`ChangeAnimationNoEffect`, 278 `TakeItemReplace`; 277/278 do not exist — the
earlier 277/278 planning note from round 97's session was a misremembering,
corrected here), so compiled game scripts can never reach it; the port
registers the name for text-script parity with a **synthetic test binding id**,
and the async 2DA hold follows the PartyNum seam.

**`TakeItemListParty` (`Actions.cpp:4808–4824`, `S:ResRef`, demo opcode 220)**
— per row, `int j = GetPartySize(false); while (j--)` one
`MoveItemCore(GetPC(j,false), Sender, row0, 0, UNSTEALABLE)`. The structural
law against its sibling: **there is NO `j++` re-consult and no count** — each
party member is consulted exactly once per row. A member holding two separate
stacks of the same resref therefore loses only the **reverse-scan first hit**
(non-STACKED entries move one at a time; STACKED entries go whole under
`count=0`), while `TakeItemListPartyNum` with enough count drains both. No
default grant; `GetPC(j,false)` excludes followers = our whole `world.party`
again.

Tests (`script-actions-take.test.js`, 5 new): row drain with the UNSTEALABLE
setflag and no default item (party victim, outsider owner → two `LostItem`
lines); the operand bail (missing resolver **and** a container operand, before
any table touch); the no-j++ quirk (two stacks of `GEM01` on one member, one
lost); the shared hold/bail contract for both siblings; and the disc block now
binds 117/220/226 and asserts `TakeItemList` has no chitin row. Law:
`mechanics/scripting/bcs-interpreter.md` §19.

## 2026-11-10 — round 99: the give/destroy side of the gold plumbing (Actions.cpp:2864–2906)

Round 97 took gold out of the pool; round 99 puts it back in and drains it
deliberately, completing the Gold* quartet the chitin `ACTION.ids` actually
ships — `117 TakePartyGold`, `118 GivePartyGold`, `141 GivePartyGoldGlobal`,
`171 GiveGoldForce`, `260 DestroyGold` (disc census; no `CreatePartyGold`
row). The key find of the round is upstream's own funnel: every one of
these ends in `Game::AddGold` (`Game.cpp:1414–1426`), so the port extracts
`addGold(world, add)` and folds round 97's `TakePartyGold` onto it — zero
behavior change (the take tests pin it through), one cite-accurate body.
`AddGold` decoded: `if (!add) return` (silent zero); the pool clamps
`max(0, signed+add)`; and the announcement keys on the **post-clamp**
comparison `old < PartyGold` — a negative add on an already-empty pool
still prints `LostGold` with `param = 0` (the else-branch fires on zero
delta, not on loss; quirk kept, the printed delta is always the actual
change, never the argument). The gold route reuses the round-97 seam:
`DisplayConstantStringValue(GotGold 16 / LostGold 17, GOLD, delta)` →
`displayStringCore` with `DS_CONSOLE | DS_NONAME` and the raw number on
`onDisplayString`'s `param` (rule 5; `thieving.strings` HC resolver,
identity on the demo).

The four bodies, with upstream's compare signs as the law:

1. **`GivePartyGold`** (`Actions.cpp:2884–2897`, demo 118) — `gold =
(ieDword)int0` unsigned (`-1` → clamp to the sender's whole purse),
   then — **no InParty gate at all, unlike Take** — when the Sender is an
   actor: clamp against their own gold (`GetStat(IE_GOLD)`) and subtract
   it from their own gold ("will get saved, not adjusted" — a _Base_
   write), then `AddGold(gold)`. In our model `IE_GOLD` lives on the
   single `inv.gold` slot (Modified ≡ Base, deviation noted in code): a
   party[0] sender pays from the pool and refills it — the self-transfer
   nets zero, which is exactly upstream where the first member _is_ the
   PartyGold store — while a non-party party member pays from their own
   purse and the pool grows.
2. **`GivePartyGoldGlobal`** (`Actions.cpp:2864–2877`, demo 141) — the
   identical body with `gold = CheckVariable(Sender, str0, str1)`; ports
   onto the existing `readScriptVariable` twin (unset key or invalid
   scope ≡ 0 → the silent `AddGold` limb).
3. **`GiveGoldForce`** (demo 171) — GemRB's dispatch table registers
   `givegoldforce` to `CreatePartyGold` (`Actions.cpp:2879–2882`,
   "this is the same" — `GameScript.cpp:596/720`): `AddGold(int0)` **raw
   and signed**, no sender, no clamp, so a negative "give" drains the
   pool with a clamped `LostGold` delta. Both names share one handler;
   `CreatePartyGold` itself has no chitin row, and the disc test asserts
   that absence.
4. **`DestroyGold`** (demo 260) is `DestroyPartyGold` (`Actions.cpp:2899–
2906`): `int gold = PartyGold; if (gold > int0) gold = int0;
AddGold(−gold);` — the compare is against the **signed** int0 (the
   asymmetry against `TakePartyGold`'s unsigned cast is the point), so
   `DestroyGold(-1)` sets `gold = −1` and `AddGold(+1)` **mints one gold**,
   even from an empty pool (`0 > −1`). Quirk kept verbatim; both signs'
   tests pin the divergence (take-all vs. mint).

Tests: five new in `script-actions-take.test.js` — GivePartyGold's purse
clamp + GotGold delta + no-gate law + party[0] net-zero + silent empty
purse; its unsigned `int0 = -1` whole-purse cast; the Global twin's
variable-fed amount with GLOBAL scope and unset-silent; GiveGoldForce's
alias identity (`actionsByName` map equality), signed take-away,
post-clamp delta and the empty-pool `lost 0` quirk; DestroyGold's normal
drain, over-destroy, and the `-1` mint — plus the refactored take suite
passing unchanged. The disc block binds 117/118/141/171/220/226/260 and
asserts the absence of `TakeItemList` **and** `CreatePartyGold` rows. Law:
`mechanics/scripting/bcs-interpreter.md` §19.

## 2026-11-10 — round 100: Imoen's recruitment and dungeon party travel

Run the BG2 `JoinParty` action through the game. The area loader warms
`PDIALOG` before scripts run so the action can set the joined dialogue
without a pending tick (`Actions.cpp:3097–3139`). Keep the original
actor, add its party slot, restamp it, and publish the join event once
(`Game.cpp:433–474/491–505`). The first rescue reply's journal removal
uses the existing deletion method (`Actions.cpp:3866–3869`). The web
log announces a new companion and leaves selection alone.

Keep the original party-travel flag and check living party members
against GemRB's 400-pixel gather rule (`InfoPoint.cpp:62–87`,
`Game.cpp:1282–1317`, `Scriptable.h:30`). The browser rechecks as
members approach. Once the destination loads, transfer the same
source-area party actors to the named entrance (`Map.cpp:332–354`).
Keep the protagonist's entrance coordinates and snap companions off
occupied cells. Selected-only travel, allies outside the party,
familiars and serialized autosaves remain pending.

## 2026-11-10 — round 101: response order and the Waste Golem passage

Keep ordinary BCS evaluation in file order. A response stops later
blocks and slots unless its final opcode is Continue
(`GameScript.cpp:1859–1926/2142–2173`). Track the last response for
each actor when sharing parsed scripts. A still-matching busy actor
keeps its current actions. Continue carries the queue across blocks
and slots without dispatching an action
(`Actions.cpp:1957–1959`). This prevents the Waste Golem's recovery
response from running during its authored patrol.

Use the shared item transfer for the activation stone
(`Actions.cpp:4151–4160`). Keep actors with work running off-camera
(`Actor.cpp:8373–8382`). The browser allows one more script stagger
after a busy actor finishes as an approximation of `ForceScriptCheck`
(`Actor.cpp:8389–8397`). This lets the patrol start its next leg after
finishing an action out of view.

Use the engine's persistent Attack handler for browser orders.
`TryToAttack` issues a direct `NIDSpecial3` command
(`GameControl.cpp:1803–1807`, `GameScript.cpp:828`). Clear the
protagonist's old order and path when the new command takes effect
(`Actor.cpp:3808–3814`). The existing browser menu uses the
protagonist for object actions.

## 2026-11-11 — round 102: manual party control and the opening bird

Read the BG2 campaign control flags from `BALDUR.GAM` offset 0x64
(`GAMImporter.cpp:131`). A Party AI checkbox changes only
`CS_PARTY_AI` (`Game.h:68`, `GUIScripts/MenuWindow.py:286–304`).
When disabled, recruited actors evaluate only their override script
slot (`Scriptable.cpp:335–337`). Their action queues still run and
the same flag follows the live party across areas.

Use the complete avatar prefix for birds and select flight cycle
`9 + SixteenToNine[Orient]` (`CharAnimations.cpp:1265–1268`). Mirror
east-facing bodies around the BAM hotspot (`CharAnimations.cpp:1055–1067`).
The demo's `M05PCSPY` resolves `ABIRG1` through the regular actor draw
path.

## 2026-11-11 — round 103: opening script targets and spell effects

Apply the original whitespace-stripping rule to trigger names
(`Scriptable.cpp:83–87`, `TileMap.cpp:245/307–315`). Mount containers
with the existing script action queue so `ActionOverride` can dispatch
onto Shelf 1 (`Map.cpp:573–576/3262–3266`). Preserve the demo's
diagnostics for absent resources and unmatched selectors.

Carry the cast position into the delayed Dimension Door effect
(`Spell.cpp:273–275`, `FXOpcodes.cpp:4026–4059`). Route it through the
existing teleport helper. Disintegrate uses the IDS guard and applies the
sim's death behavior directly (`EffectQueue.cpp:180–238`,
`FXOpcodes.cpp:6899–6913`). The real-data opening test observes both
effects before Imoen's dialogue.

## 2026-11-11 — round 104: BG2's numbered autosave request and SAV archives

Pass the compiled `SaveGame` action's first integer to the numbered save
backend (`Actions.cpp:6194–6212`, `GameScript.cpp:929`). Call the
backend before releasing the action so it can capture the requested
tick, then let it finish storage asynchronously. A missing backend or
write failure produces a save diagnostic. The numbered-slot eligibility
checks, live-state serialization and browser reload remain pending. BG2
disables the named-save variant (`unhardcoded/bg2/gemrb.ini:157`).

Use zlib for every SAV entry, including streams whose byte length equals
their inflated length (`SAVImporter.cpp:83–112`,
`ZLibManager.cpp:76–89`). Index all entries lazily. GemRB lazily
registers ARE records and eagerly caches other types
(`SAVImporter.cpp:30–55`). The core codec lets the consumer choose
what to read and rejects ambiguous or non-flat filenames. Archive
writing preserves the caller's order so the save iterator can put
TOT/TOH last (`Interface.cpp:3904–3937`).

The real AR0602 route confirms the demo requests slot 0 once after
recruitment, with the area flag already set and dialogue closed.

Correct round 102's control-status offset to `0x60`
(`GAMImporter.cpp:128–135`, IESDP GAM V2.0). The demo starts with
Party AI off. The dword at `0x64` is `Expansion` and happens to have
bit 0 set in the demo campaign template.

## 2026-11-11 — round 105: BG2 GAM records and saved ARE boot

Write the classic BG2 GAM header, roster tables, embedded CREs,
variables, journal, familiar data and saved locations in native
sections (`GAMImporter.cpp:568–677/765–850/1026–1080/1186–1249`).
The codec preserves quick-slot and character-statistics bytes. It
regenerates offsets and compacts unused section gaps.

Give new CRE records the classic write order
(`CREImporter.cpp:2749–2775`) and place embedded CREs before ARE
actor stubs (`AREImporter.cpp:2208–2224`). Keep the ARE writer's
existing order for the other sections, which have their own offsets.
Use 84-byte area variable records (`AREImporter.cpp:1586–1593/2328–2337`)
and restore area-local values and actor talk counts when booting an ARE
(`AREImporter.cpp:1178/1581–1593`). Already established area values
stay on `Game` across map eviction. The saved ARE bytes are supplied to
area boot while the scheduler still resolves original resources
(`SaveGameAREExtractor.cpp:112–118`).

## 2026-11-11 — round 106: live campaign autosave and portable files

Capture the native GAM and ARE records at the script action boundary
(`Actions.cpp:6194–6212`, `SaveGameIterator.cpp:387–438`). Emit party
and persistent NPCs through GAM and other resident actors through ARE
(`GAMImporter.cpp:1026–1080`, `AREImporter.cpp:2208–2258`). Rebuild
container item slices from live inventory (`AREImporter.cpp:2266–2311`)
and preserve untouched area payloads when saving again
(`Interface.cpp:3904–3937`). The browser checks dialogue, cutscenes,
combat and travel. Capture checks the party is gathered. The rest of
`CanSave` (`SaveGameIterator.cpp:453–547`) remains pending.

Encode actor locals as EFF V2 variable records
(`CREImporter.cpp:2539–2579`, `EFFImporter.cpp:197–286`). Map CRE slot
indices through the SLOTTYPE row after the fist slot
(`Interface.cpp:2740–2744`, `CREImporter.cpp:1129/1943–1988`).
Preserve the live timed effects admitted by the persistence filter
(`Effect.cpp:150–175`), with the sim's delayed onset stored in
Parameter6 because `SecondaryDelay` has no EFF field
(`Effect.h:128/140`, `EFFImporter.cpp:247–248`). Old runtime caster
references have no saved binding. Reapply the party's item effects
from ITM resources on load. Preserve the native whole-second GAM clock.

Use IndexedDB for the browser's numbered slots and the installation's
KEY fingerprint for lookup. Commit the native GAM/SAV pair in a single
transaction. A portable ZIP wraps those two files and a versioned
installation manifest. Import stages a new world before swapping it
into the browser and preserves the existing autosave slot. WMP,
exploration, projectiles and stores remain outside the current save.

## 2026-11-11 — round 107: opening actor identity, treasure and spell cues

Use the CRE script name unless the ARE explicitly sets
`AF_NAME_OVERRIDE` (`AREImporter.cpp:1130–1136`). This supersedes the
earlier diagnoses of an absent Malaaq and a misspelled clan-chief
selector. Preserve deferred MoveBetweenAreas arrivals and their saved
GAM placements. GemRB mounts the destination synchronously
(`GSUtils.cpp:1382–1418`). The browser defers the attachment until area
load. A missing Deactivate target follows the pending ambient branch
without changing the sender (`Actions.cpp:2790–2815`).

Use `RNDMAG02` for AR0602's SKELDED inventory when its requested
`RNDMAG03` row and item are both absent. This deviates from
`Interface.cpp:3427` only for that placement and keeps the rest of the
missing-resource diagnostics intact.

Dispatch VisualSpellHit and PlaySound through host events
(`FXOpcodes.cpp:4609–4641/5298–5315`, `GameData.cpp:620–639`).
The browser draws one-shot VVC/BAM frames
(`ScriptedAnimation.cpp:192–270/629`) and plays RIFF audio.
The demo's WAVC resources still need an ACM decoder
(`ACMReader.cpp:11–31`).

## 2026-11-11 — round 108: native WAVC spell cues

Decode the Interplay ACM stream in JavaScript using the native header,
band codes, and inverse subband passes
(`ACMReader.cpp:11–92`, `unpacker.cpp:62–429`, `decoder.cpp:23–175`).
Preserve the signed 16-bit first-pass history and the column-zero bias.
GemRB supplies zeros past EOF. Allow one final padding byte and report
streams requiring further reads. The original `EFF_M09` and `EFF_M08`
decode to the same complete PCM as the GemRB unpacker and decoder.

Keep playback in the browser host. Unlock one Web Audio context on
interaction, cache decoded sound per session, and stop playback when
the session closes. The host currently treats spatial and screen cues
as stereo playback without listener attenuation.

## 2026-11-11 — round 109: Waste Golem XP and dialogue greetings

Apply the authored XP reward to each living actor's base XP and save it
with the party CREs (`Actions.cpp:2988–2992`, `Game.cpp:1228–1270`,
`Actor.cpp:8172–8207`). The demo has `XPCAP` but lacks `CLASTEXT`.
Resolve class names through its `CLASS.IDS` when `CLASTEXT` is absent.
Inactive dual-class handling and level-up remain pending.

Persist the `MC_NO_TALK` flag and use it to gate the opening greeting
(`Actions.cpp:6705–6716`, `Actor.cpp:4093–4113`, `GSUtils.cpp:1318–1340`).
The BG2 CRE importer already supplies the greeting slots
(`CREImporter.cpp:1338–1340`). Play the TLK cue without holding the
conversation open for resource I/O. Automatic banter and PC soundsets
retain their existing coverage.

## 2026-11-11 — round 110: Radiant Mephit casting pause

Apply opcode 165 through the existing stat refresh and duration machinery
(`FXOpcodes.cpp:5155–5166`, `EffectQueue.cpp:1212–1216/1272–1277`).
Share the immobility check across movement and combat
(`Actor.cpp:6662–6687`, `Map.cpp:678–687`, `GSUtils.cpp:1519–1522`).
Keep queued actions running while caster hold gates fresh script
evaluation (`Scriptable.cpp:180–184/306–307`). Movement keeps its
destination. The web host shows the idle animation during the hold
when a route is pending.

## 2026-11-11 — round 111: web UI overhaul spec (v2)

Land the original web redesign plan (since retired) as the law for the
browser overlay rebuild: frosted-glass Preact chrome (SCSS design tokens,
esbuild sass plugin), the top debug row retired into a movable,
open/close rectangular `#devtools` panel open by default in dev/debug
builds, and "Open game folder…" (`#pick`) kept as a **permanent
player-facing session action in every state** — the only way to start a
new game, never a debug control (user law). Rule-6 ids and every e2e hook
keep their contract via the spec's migration table; implementation is
phased P0–P8 with the canvas and world raster untouched this pass.

## 2026-11-11 — round 112: UI overhaul P0+P1 — glass styles, shell, Debug Panel

P0 extracts the inline overlay CSS into `apps/web/ui/styles/*.scss`
(tokens/base/windows/surfaces/scrollbars), bundled to `dist/main.css`
through a shared esbuild config (`scripts/build-web.mjs` + sass plugin)
used by `build:web`, `watch:web` and the dev server; presentation-identical
plus in-palette thin scrollbars. P1 retires the top row: status chip with
always-visible pause, permanent `#pick` (user law), Session popover for
areas/saves/volume/reset, left nav rail, and the Debug Panel — a movable,
resizable `<details id="devtools">` rectangle, open by default in dev/debug
builds, F9 everywhere, dev-only groups gated, shared z-raise with windows.
Master sound rides one GainNode at **50% default** (user law) with a visible
top mute button and a popover slider (`grb-volume`/`grb-muted`). e2e
choreography updated for the dev-open panel and popover-held saves; all
rule-6 ids and hooks unchanged.

## 2026-11-11 — round 113: UI overhaul P2 — window manager v2

WindowPanel gains minimize-to-shelf (shared bottom-right chip registry,
`ui/shelf.js`), maximize/restore (pre-max geometry persisted so reload
restores it), touch header drag (body drag stays mouse-only), keyboard
geometry (arrows move, shift = 1px, Alt+arrows resize, Enter maximizes;
focused headers stop propagation so world hotkeys never fire), schema-v2
persistence (`{v:2,x,y,w,h,min}`) and `role="dialog"` + labelled headers.
Geometry helpers live in `ui/geometry.js`, shared with the Debug Panel.
Snapping stays optional/off (P8). e2e adds a shelf/maximize/keyboard/
persistence test; the drag/resize contract is unchanged.

## 2026-11-11 — round 114: UI overhaul P3 — party + action docks

Party dock (right edge): original CRE smallPortrait BMPs decoded to PNG via
the new `apps/web/portraits.js` (BMPImporter port), HP bars, status badges
(dead/sleep/held/poison from the sim state bits), selection sync with
`sim.selectedParty`, ctrl-click group select, double-click camera center,
right-click character menu. Action dock (bottom center): the same
`availableActions` verbs as the context menu for the hovered target
(normalized pick target), disabled refusals with reasons, plus the quick
weapon/item band from the equipped snapshot. Both docks are projections;
clicks return through `bindDockHandlers` so dock, canvas and menu share one
law. Fixes found by e2e: dock chrome must set `pointer-events:auto` under
the none-root `#ui`, and Preact needs `onDblClick` (onDoubleClick listens
to a nonexistent "doubleclick" event).

## 2026-11-11 — round 115: UI overhaul P4 — log preview, presets, search, grouping, pin law

Game Log gains a toolbar (search, presets balanced/combat/story/minimal/
everything, pin, group, clear/copy/export) and a compact bottom-left preview
that takes over while the full log is closed (idle-fades to one line).
Presets/search/grouping are view-only — history is never erased by them;
clear removes only visible lines. Consecutive identical lines collapse with
×N counts; the cross-seam dedupe window tightened to 0.5 s so legitimate
repeats survive to the grouping view. Pin-off implements v1's smart scroll:
a scrolled-up reader keeps position and gets an "N new" jump chip. Fixes:
Preact nulls inline refs every render, so the scroller ref must keep the
last live element to distinguish real re-attach (anchor) from re-render
(never yank). e2e covers preview takeover, search, presets, grouping, pin.

## 2026-11-11 — round 116: UI overhaul P5 — dialogue portrait, history, submit guard

The talk window shows the speaker's original portrait (CRE BMP via the
portrait service, resolved off the critical path so the reply guard never
waits on decode), an expandable conversation history of previous turns
(view-only, reset on end), and a submit guard: replies disable until the
engine returns the next state (seq bump), so double-clicks never
double-choose. e2e covers portrait + history on the real opening.

## 2026-11-11 — round 117: UI overhaul P6+P9 — item detail/drag, log parity, window redesigns

P6: double-click item detail popover (real ITM name/description/weight/price
via the identified-desc strrefs now parsed in itm.js), pointer drag with a
ghost + valid-target highlight dispatching the same take/put/equip handlers
as clicks. P9 (user report): the Game Log now shows the WHOLE conversation
and world trace like GemRB's message window — NPC speaker lines and PC party
replies (sim dialog.js now emits the party line under the PC/speaker), journal
entries, casts (new onCastSpell seam), combat and world changes; the dialog
window gained a two-sided auto-scrolling transcript; the character record got
a portrait header + sectioned stats; the backpack got weight + worn/quick gear
rows; the selected-party strip was reworked to less text / more info with
equipped mini-icons and a color-coded HP bar.

## 2026-11-11 — round 118: UI overhaul P7+P8 — spellbook/map/journal, prefs/help/a11y

P7: spellbook window (CRE knownSpells + SPL icons/names, level tabs, memorized
markers; casting honestly disabled until the sim ports a spellbook), area map
window (original area raster + live party markers, zoom), and a two-pane
journal (search + active/done filters + reading pane). Hotkeys B/M; nav-rail
entries. P8: UI settings (scale/density/blur/auto-pause/reset, persisted
`grb-prefs`, applied as root tokens), help overlay (? / session menu) with the
full hotkey+mouse reference, auto-pause-on-management-panel preference,
comfortable density, prefers-reduced-motion, and narrow-viewport dock reflow.

## 2026-11-11 — round 119: item inspection and keyboard window controls

Keep primary click immediate for equipping and trading. Open item details
with right-click or Shift+F10 so inspection does not also run the
primary action. The session menu uses unmodified F10. Drag handlers
track the initiating pointer and clear the item ghost on cancellation.
The engine still owns item transfers and equipment validation.

Give the title-bar geometry shortcuts a native button of their own.
The adjacent minimize, maximize and close buttons handle their own
keyboard activation. The header remains a pointer drag surface.

## 2026-11-11 — round 120: primary world action and quieter conversation UI

Resolve the default action on left-click, with party selection taking
precedence. A right-button press opens the action menu, which closes when
panning begins. This browser menu and gesture threshold are web choices.
The target action follows `GameControl.cpp:2282–2294/2353–2396`.
ARE type-1 switches dispatch `Clicked` and `LastTrigger` to their original
scripts (`AREImporter.cpp:615–681`, `GameControl.cpp:2090–2112`,
`Triggers.cpp:1554–1577/1704–1707`, `Scriptable.cpp:634–655`).

Use original inventory BAM alpha masks for the monochrome Game Log
categories. Hide wall-clock timestamps in the Game Log. Keep both sides
of conversations there and show the current NPC line and replies in
the dialogue panel. The generated protagonist uses `NOPORTSM` in the
party dock and `NOPORTLG` in the record (`GUIScripts/PortraitWindow.py:376`,
`GUIScripts/GUIREC.py:127`).

## 2026-11-11 — round 121: scripted Jail Portal travel

Route the demo's `TELE0603` travel through its original
`LeaveAreaLUA` actions (`Actions.cpp:3216–3235`). The Panic variant
records loading artwork and leaves the transfer to the next action
(`Actions.cpp:3263–3275`). The browser batches the slot-specific
orders after a world tick and prepares the destination before moving
any actor. Apply the nearest-walkable landing adjustment as the
host's approximation of `Actor::SetPosition` (`Actor.cpp:5139–5156`).

## 2026-11-11 — round 122: pre-load layout and menu-only world actions

Hide the game overlay and gameplay hint until the first area view is
ready. The folder invitation, session controls and Developer panel
remain available. Show first-load errors in the invitation.

A plain left-click issues movement. Left-drag and the party portraits
select. Move world verbs from the action dock into the right-button
menu, with T opening the hovered creature's menu for keyboard use.
Keep the quick equipment dock.

Preserve luminance detail in the Game Log's original BAM icons. A
warm color ramp shades active icons. Disabled filters use dark grayscale.

## 2026-11-11 — round 123: log parity for visible speech, wider arrival zoom, fog-of-war toggle, GemRB mouse schema

DisplayStringCore now mirrors GSUtils.cpp:476–479: with subtitles on (BG2
default), overhead speech (DS_HEAD) also reaches the message window when the
sender is visible, so every on-screen NPC replica is logged while far-away
spam is skipped. Map gains GemRB fog of war (Map.h:293–295, Map.cpp:1053/2711):
per-tick party line-of-sight (`isVisible`, on-demand NO_SEE/SIDEWALL rays) plus
a persistent explored set; off by default (debug viewer) and toggleable from
the Developer panel ("fog of war"), which culls sprites, ground circles and
overhead bubbles outside party sight. The arrival camera frames a wider
establishing view (~720×460 world px vs the old 520×340). Left-click follows
GameControl.cpp:2274–2340: click a party member to select (shift extends),
double-click centers the viewport; other world verbs stay in the right-button
menu (HAS_FLOAT_MENU schema) so plain clicks still issue predictable movement.

## 2026-11-11 — round 124: terrain fog-of-war rendering (FogRenderer parity)

Completes the fog feature visually: Map::ExploreMapChunk (Map.cpp:3032–3084)
is ported as a throttled radius-LOS exploration (`exploreSight`, every 3 ticks
or on party cell change) filling `visibleCells` + persistent `exploredCells`
and bumping `fogVersion`. The host rebuilds a searchmap-resolution fog canvas
only when fogVersion changes and blits it over the area art (FogRenderer::
DrawFog, FogRenderer.cpp:60–80): unexplored opaque black, explored-but-unseen
shrouded (~47% black), visible clear; the area-map window blits the same
overlay and hides non-party markers outside sight. Fixed a NaN raycast
(exploreSight passed {cx,cy} where fromCells reads {x,y}) that hung the tick.
Fog stays opt-in via the Developer panel; e2e pins cull + explore + restore.

## 2026-11-11 — round 125: STO (store) codec

Port the STO v1/v1.1 reader (iesdp sto_v1.txt, GemRB STOImporter::GetStore
read order): header (type/flags/markups/depreciation/steal/capacity/lore/ID
price/room prices), items-for-sale (28 B: resref, expiration, charges, flags,
stock, infinite), drinks (20 B), cures (12 B) and the purchased item-category
dword array. Exported as parseSto + STORE_TYPE/STORE_FLAGS with synthetic
fixture tests (sections, empty, signature gating). Groundwork for the
merchant/inn/temple UI; shop interaction and the WMP world map remain pending.

## 2026-11-11 — round 126: merchant UI + store economy on the STO codec

Sim store.js ports the GUISTORE.py GetRealPrice law (:1746–1795): player pays
SellMarkup, store pays BuyMarkup minus depreciation (floor 20%, no-depreciate
gem/ring/amulet), stack/charge scaling and the 1gp floor; buy/sell transfer
gold + items through the party inventory with stock and sold-count tracking.
Host gains a two-pane merchant window (for sale / your items) with live
prices, stock, gold readout and buy/sell dispatch, opened from the Developer
panel against the demo's ribald3.sto. Charisma/reputation bartering is a
documented deviation (not yet ported). e2e pins buy+sell gold movement.

## 2026-11-11 — round 127: store services — tavern drinks + identify

Extend the store economy with the tavern/temple services: buyDrink charges the
drink price and returns the rumour resref; identifyItem charges idPrice and
sets IE_INV_ITEM_IDENTIFIED (Inventory.h:70) once. The merchant window gains a
drinks list and a per-item "id" button gated by the STO IDENTIFY flag. Unit
tests (drinks/identify) + e2e (drink gold, identify bit) on ribald3.sto.

## 2026-11-11 — round 128: mouse schema, hover cursors, left-click inspect, subtle hint

User-directed control scheme: left-drag / right-drag pan the map; left-click
selects a party member or highlights an interactive object / info region and
reports it (Game Log comment + persistent world hint chip + dashed highlight
ring); right-click on open ground moves the party, on a target opens the action
menu (go/steal/fight/inspect/interact). Hover cursors follow the GemRB cursor
law (GameControl.cpp:1385–1462) as palette SVG cursors: attack/talk/door/
container/travel/inspect. Travel regions become pickable `travel` targets
(right-click offers go-there, travel cursor). The footer hint is now small,
dim, borderless (no panel). e2e updated to the new schema + inspect/cursor test.

## 2026-11-11 — round 129: spellbook casting (castSpellNow)

The spellbook gains cast buttons ("cast at hover" / "cast on self"). Sim
castSpellNow (spells.js) loads the SPL via the world spellLoader, picks the
header for the caster level (getHeaderIndexFromLevel) and applies the payload
with applySpellEffects. Stated deviation: script casts run the full SpellCore
state machine (casting time/stance/projectile, GSUtils.cpp:2236–2403); this host
convenience delivers instantly so the book is usable before the targeting UI
is ported. castable is gated on sim.game.spellLoader. Unit tests (payload +
gating) and an e2e (inject a known spell, cast on self, log + HP drop). Also
hardened the log-preview e2e against a sim-boot race.

## 2026-11-11 — round 130: temple cures complete the store services

buyCure (sim/store.js) charges the cure price and returns the cure SPL resref
(charge+return-resource split, like buyDrink, keeping the economy I/O-free);
the host applies it via castSpellNow on the PC. The merchant window gains a
cures list ("receive"). With buy/sell/drinks/identify/cures the STO service
types (store/tavern/temple) are all covered. Unit (buyCure) + e2e (inject a
cure into ribald3, receive, gold drop + log).

## 2026-11-11 — round 131: StartStore script action opens the merchant

Port GameScript::StartStore (Actions.cpp:5428–5437): the action forwards
resref0 + the sender's globalID to a host seam (world.onStartStore), which
opens the merchant UI for that store — so NPC scripts can open shops, closing
the store loop (codec → economy → services → UI → script trigger). Upstream's
"already open" bail is owned by the host (openStore replaces the session).
Unit (registry handler forwards resref+id) + e2e (queue StartStore on the PC,
merchant opens with ribald3 stock).

## 2026-11-11 — round 132: WMP (world map) codec

Port the WMP v1 reader (GemRB WMPImporter Open/GetWorldMap/GetAreaEntry/
GetAreaLink read order): 16 B header, 184 B map entries (map MOS resref,
dimensions, area-name strref, icon resref, flags), area entries (area/script
names, status, icon seq, x/y, caption/tooltip strrefs, load-screen, 8-direction
link index/count) and area links (dest entry point, distance, direction flags,
encounter resrefs/chance), each with the upstream 128 B skips. The map bitmap
(MOS) and icons (BAM) stay host-resolved. Exported parseWmp + WMP_V1 with
synthetic fixture tests (maps/areas/links, empty, signature gating). Groundwork
for the overland map UI; the demo ships no WMP, so it is synthetic-proven.

## 2026-11-11 — round 133: overland world-map window on the WMP codec

WorldMapWindow (management.jsx) draws the parsed WMP map: area nodes + link
lines on a canvas scaled to the map dimensions, click-to-select, and a travel
button that loads the selected area through the normal loadArea path. The host
openWorldMap tries worldmap/wmap1/wmp resrefs (the demo ships none, so it
reports empty); a setWorldMap hook lets a host/e2e supply a parsed map. Opened
from the Developer panel ("world map…"). e2e injects a map, selects a node and
travels (area changes). Stated deviation: the map MOS raster is not yet blitted
(nodes/links only) pending a WMP-bearing install.

## 2026-11-11 — round 134: dev-panel polish, cheats, persistence, spell targeting

Developer panel reorganized per user: removed the useless "load an area…"
notes and the redundant Logging fieldset (dev builds now log DEBUG/all by
default; the #loglevel select moved into the Game Log header, which does the
filtering — rule-6 id preserved via a delegated change listener). Added a
Cheats fieldset for scenario testing: teleport party to a clicked point, god
mode (full HP each tick), instant heal, unlock all doors (Door::setDoorLocked).
Developer control states (walk/Party AI/tick speed/overlays/highlights/fog)
persist in localStorage (grb-devprefs) and restore on boot; window geometry
already persists (geometry.js). Default layout aligned to the user's liked
arrangement (backpack bottom-left, area map top-right, Game Log bottom-right).
Spellbook gains a targeting mode (choose target, click a creature to cast, Esc
cancels). e2e: persistence, targeting, cheats, and layout-adjusted drag/hover.

## 2026-11-11 — round 135: item hover tooltips

Inventory/chest tiles gain a hover tooltip (name + weight/value + a description
line from the ITM identified/unidentified strref), complementing the full
right-click / Shift+F10 item detail. A shared itemTip store + ItemTip chip
(fixed near the cursor) is fed by a host seam that resolves icons.itemMeta +
TLK. The inert gold coin tile is excluded (it is a div, not an item button).
e2e: hover a tile shows the tip, leaving hides it.

## 2026-11-12 — round 136: canvas cast-burst visuals

Spell casts now paint a brief expanding ring + glow at the target on the world
canvas (pixels-vs-DOM law: spell effects are world raster). Host presentation
only (rule 5): a castFx list pumped via rAF for ~700 ms, green for friendly /
red for hostile, triggered by the onCastSpell seam (script casts) and the host
cast paths (spellbook cast / targeting / temple cure). Stated deviation: GemRB
draws PRO/BAM projectiles/overlays; this is a lightweight burst until those
land. A castCount hook lets e2e assert the burst fired.

## 2026-11-12 — round 137: bind HaveSpell (largest unbound BCS condition)

HaveSpell(O:OBJECT*,I:SPELL*) now resolves the object operand and returns true
when the actor knows or has memorized the spell (number → resref via
GSUtils.cpp:151–165; book on the parsed CRE). Unit tests (known/memorized/object
operand). Binding it makes the demo mage actually cast, so the opening e2e's
optional mage duel is skipped (its corpse would intercept the Door02 click) and
the PC is boosted to survive; the key-consumption assertion is preserved.

## 2026-11-12 — round 138: use consumables (potions/scrolls) from the item detail

parseItm now parses each extended header's usage effects from the shared
feature block (ITMImporter GetExtHeader → GetEffectBlock), exposing
header.effects. Sim applyItemUsage applies the first header's payload through
applySpellEffects (Item::Use routes through the same EffectQueue as spells).
The item-detail popover gains a "use" verb for POTN/SCRL resrefs; the host
consumes a charge (removes at 0), logs, and refreshes the inventory projection.
Fixed the popover being click-through (#ui is pointer-events:none) and buried
under the window focus z-counter (now pointer-events:auto, z-index 10000).
e2e: drink a healing potion → HP rises + charge consumed.

## 2026-11-12 — round 139: live projectile rendering on the canvas

The host now draws each intact sim projectile (map.projectiles) as an oriented
bolt + trail, positions straight from the model (rule 5). Stated deviation:
GemRB renders PRO/BAM projectile art; this is the interim vector bolt until
that art lands. A __grbMap.shoot/projectiles hook spawns/inspects projectiles
for tests; e2e asserts a spawned projectile travels and is drained on impact
(Map::UpdateProjectiles).

## 2026-11-12 — round 140: economy cheats for scenario testing

Extend the dev Cheats fieldset with +1000 gold and give-potion (POTN08) so
testers can stage economy/inventory scenarios without playing through loot.
Both mutate the sim inventory (source of truth) and refresh the backpack /
character projections. e2e asserts gold delta and potion presence.

## 2026-11-12 — round 141: bind AddXPObject + GiveItemCreate/CreateItem

AddXPObject (Actions.cpp:2944) awards XP to one resolved actor via a new
Game::addExperience, refactored so the per-actor wisdom-bonus + CLASTEXT-cap
grant (grantXP) is shared with the party-share path. CreateItem/GiveItemCreate
(Actions.cpp:4207–4240) place a created stack (charges→usages) in the target's
inventory (Sender if no object). Unit tests cover single-target XP and item
grants. These close common quest-script item/XP gaps from the audit.

## 2026-11-12 — round 142: rest cheat (heal + revive party)

Dev Cheats gains "rest": clears IF_REALLYDIED, restores hp to hpMax and stops
movement for every party member — a one-click recovery for scenario testing
(the inverse of combat.js die()). e2e kills the PC, rests, asserts revived at
full HP.

## 2026-11-12 — round 143: bind OpenState trigger

OpenState(O:OBJECT*,I:STATE*) ported verbatim (Triggers.cpp): door open-state /
container lock-state double-negation compared to int0; non-door/container
targets read 0. Unit tests cover open/closed doors and locked/unlocked
containers. Closes another audit-listed BCS gap.

## 2026-11-12 — round 144: damage floaters (world text popups)

damageActor gains a world.onDamage seam; the host paints rising, fading damage
numbers above the target as DOM popups (pixels-vs-DOM law: world text is DOM).
Aged against the sim clock so they pause with the world; capped at 40. e2e
asserts a hit shows the number and it expires. Complements the overhead speech
bubbles and cast bursts.

## 2026-11-12 — round 145: inventory stack merging (AddItem law)

addItem now merges stackable items into an existing same-resref stack up to a
caller-supplied maxStack (the ITM MaxStackAmount; the sim has no ITM dictionary)
before appending overflow as a new stack; without a cap it appends whole
(legacy). Store buys pass the ITM stack cap so potions stack. Unit tests cover
merge-to-cap, overflow, and legacy append. Closes an audit inventory gap.

## 2026-11-12 — round 146: healing floaters (green +N)

The onDamage floater seam now distinguishes heals (negative damage) and paints
them green "+N" (grb-heal) vs red damage numbers, reusing the rise/fade popup
path. e2e asserts both a damage number and a green heal floater.

## 2026-11-12 — round 147: bind HasItemEquipped trigger

HasItemEquipped (Triggers.cpp:1151–1170) returns true when the resref is in a
worn slot (sim location>=0), not the backpack; the magic-slot exclusion is
approximated by the worn test (documented deviation). Unit tests cover worn /
backpack / absent. Closes another quest-script BCS gap.

## 2026-11-12 — round 148: day/night ambient tint

The host applies a subtle global night tint (screen-space overlay) when
!isDay(game) (sim clock hour <6 or >20), toggleable via "night tint" in the dev
Overlays (persisted). Stated deviation: GemRB reloads per-area light tables on
the day/night rollover; the sim has no per-area light data, so a global tint
stands in. __grbMap.setHour/isDay hooks; e2e asserts day/night flips + screenshot.

## 2026-11-12 — round 149: area-map click-to-move

The area-map canvas now issues a walk order on click: canvas coords are mapped
through the map's fit/zoom transform to world coords and handed to the same
orderWalk path as world clicks (__grbMap.walkTo). e2e clicks the map and asserts
the party's destination matches the clicked world point.

## 2026-11-12 — round 150: See/Detect invisibility filter

seeCore now applies the invisible filter for See (isInvisibleTo ≡
Actor.cpp:11482–11512, SEEINVISIBLE escapes) while Detect (GA_DETECT) skips it,
replacing the prior "sim does not model invisibility" stub. Unit tests cover
invisible-hidden / detect-sees / see-invisible-observer / visible cases.

## 2026-11-12 — round 151: follow-party camera toggle

A "follow party" dev Overlays toggle (persisted) keeps the camera centered on
the party leader each draw, so the view tracks movement without manual panning.
e2e moves the leader and asserts the camera stays centered.

## 2026-11-12 — round 152: party reputation (Set/Inc + Reputation triggers)

Game gains reputation (×10, default 100) + setReputation clamped [min,200]
(Game.cpp:1391). SetReputation/IncReputation actions (Actions.cpp:4051/4057)
and Reputation/ReputationGT/ReputationLT triggers (Triggers.cpp:111–140,
compare Reputation/10 vs int0). Unit tests. Store price reputation modifier
remains a documented deviation (not yet applied).

## 2026-11-12 — round 153: gold script-action test coverage

Added unit coverage for the existing gold actions: CreatePartyGold/GiveGoldForce
(signed AddGold), DestroyGold (signed-compare clamp; 0 removes 0, the
DestroyGold(-1) mints-a-coin quirk), and GivePartyGold (transfers from the
sender's own purse, clamped). Confirmed the implementations already match
Actions.cpp:2879–2906; no duplicate registrations needed.

## 2026-11-12 — round 154: reputation store-price modifier

buyPrice now scales the sell markup by session.repMod (percent), set by the host
from the repmodst table row 0, column reputation/10-1 (GUISTORE.py:1793–1794);
100 = no adjustment when the table is absent. Completes the reputation loop
(stat → actions/triggers → store prices). Unit tests for discount/markup.

## 2026-11-12 — round 155: help overlay refreshed + available before game load

The help overlay's mouse column now documents the current schema (left click
select/inspect, left/right drag pan, right click move/menu, double-click center,
map click-to-move, hover info) and adds a Developer-cheats reference. The "?"
hotkey moved before the !sim guard so help opens on the empty state too. e2e
asserts the updated content + Esc close.

## 2026-11-12 — round 156: ranged combat (bows launch projectiles)

beginAttack now detects a ranged weapon (getWeaponRange > 4 feet) and launches
a Projectile (Actor::PerformAttack → CreateProjectile) whose onImpact delivers
the attack roll, instead of an instant melee swing; melee is unchanged. Ammo
consumption is a documented deviation. Unit test: bow spawns a projectile in
flight (no instant damage), which drains on impact.

## 2026-11-12 — round 157: trap detection highlight + detect cheat

A "traps" highlight (dev Highlights, persisted) outlines trapped ARE regions on
the canvas — red until detected, green after (thief FindTraps affordance). A
"detect traps" cheat sets trapDetected on every trapped region. The ARE parser
already carries trapped/trapDetected per info point; the host renders them.
e2e injects a trapped region and asserts detection.

## 2026-11-12 — round 158: combat/cast audio cues tied to visible events

sound.js gains playCue (synth thud/chime/shimmer through the master bus, so the
top mute + volume apply); onDamage plays hit/heal and onCastSpell plays cast,
tying sound to the visible floater/burst. No asset dependency; silent until the
first user gesture unlocks the context (browser law). Script WAV/ACM playback
unchanged.

## 2026-11-12 — round 159: projectiles render their original BAM art

The projectile server def now carries bamRes1 (.pro @0x104); the host decodes
frame 0 to a canvas (parseBam + webCompression) and draws it oriented along
travel, falling back to the vector bolt while loading / when absent (asset
law: original BG2 sprites). Trail retained. e2e projectile lifecycle unchanged.

## 2026-11-12 — round 160: inn rooms (rest for a price) completes STO services

restAtInn charges the offered room tier price (STO roomFlags/roomPrices:
peasant/merchant/noble/royal) and fully heals + revives the party. The merchant
window shows a rooms (rest) section for inn-type stores. With buy/sell/drinks/
identify/cures/rooms, all STO service types are covered. Unit + e2e (paused so
combat doesn't interfere).

## 2026-11-12 — round 161: overhead "casts X" cue + unified onCastSpell seam

castSpellNow now invokes world.onCastSpell (same seam as script casts) so the
burst / audio / overhead cues fire for spellbook, targeting and cure casts too;
the host's duplicate addCastFx calls were removed (item-use keeps its own).
onCastSpell sets caster.overHead = "casts <name>" so a world speech bubble ties
text to the visible cast. e2e asserts the bubble.

## 2026-11-12 — round 162: wait +6h control (day/night experienceable)

A "wait +6h" dev Simulation button advances the world clock six hours and
redraws, so the day/night ambient tint can be experienced without playing for
hours; logs the new hour. e2e advances from noon into night and asserts isDay
flips.

## 2026-11-12 — round 163: world-overlay refinement (clean first encounter)

Focused refinement pass on the play view: spawn-region circles were drawn with
an unclamped otherWalkDistance, producing screen-spanning red arcs that read as
stray lines over the world art — now clamped to [8,48]px. The entity highlight
overlay is drawn at 0.8 alpha so the distinctive BG2 raster reads through.
Defaults unchanged (rule-6 e2e asserts highlights start on); the dev panel still
toggles every group. Screenshot confirms a clean world view.

## 2026-11-12 — round 164: spell icon blooms at the cast impact

The cast burst now blooms the spell's own spellbookIcon BAM (original art) at
the target, fading/scaling out over the burst lifetime. Refactored the BAM
decode into loadBamCanvas (shared by projectile sprites and the cast icon);
addCastFx returns the fx so onCastSpell can attach the decoded icon async.
Vector ring retained as the base cue. e2e cast lifecycle unchanged.

## 2026-11-12 — round 165: world-map MOS raster background

The WorldMapWindow now draws the overland map's MOS raster (mapResRef, decoded
via parseMos + webCompression to a canvas, cached per resref) under the area
nodes/links; nodes-only remains the graceful fallback when no WMP/MOS is present
(the demo ships none, retail installs do). ensureWorldMapBitmap runs on
openWorldMap and the setWorldMap hook; worldMapBitmap() exposes the canvas.

## 2026-11-12 — round 166: quick save / quick load (F2/F3, slot 1)

Session menu gains Quick save / Quick load (also F2/F3), reusing the autosave
capture/pack/checkpoint pipeline on save slot 1 (autosave is slot 0). Buttons
enable only for a campaign and disable on stopSim; quick-load reports when no
quick save exists. e2e boots the campaign, clears the opening cutscene, and
round-trips save→load.

## 2026-11-12 — round 167: quick-item dock (one-click consumables)

The action dock gains up to three quick consumable slots (POTN/SCRL from the
backpack) that use the item in place via the use-item seam, with a count badge
and an accent border to distinguish them from quick equipment. e2e gives a
potion and uses it from the dock in one click (HP rises).

## 2026-11-12 — round 168: atmospheric vignette for spatial depth

A subtle screen-space radial edge-darkening (transparent center → 0.32 black at
the corners) draws the eye to the lit party at center and gives the world a
sense of depth without obscuring the art. Host presentation layer above the
world raster, below the DOM HUD. Screenshot confirms the focus/depth effect.

## 2026-11-12 — round 169: fallen overlay (intuitive loss / restart)

When the party leader dies (IF_REALLYDIED) a frosted "You have fallen" overlay
offers Load quick save / Restart (reload); it hides on the host's auto-revive or
a manual revive. Gives the play loop a clear loss + restart affordance without
blocking the existing regen/revive demo behavior. e2e asserts show on death and
hide on revive.

## 2026-11-12 — round 170: live HUD feedback (damage flash + smooth HP)

The player HUD pulses red briefly when HP drops (ph-hit keyframe) and the HP bar
transitions smoothly, so hits read immediately on the always-on strip without
opening a window. Pure presentation over the live char snapshot. e2e asserts the
flash on damage.

## 2026-11-12 — round 171: temple donation raises reputation

donate (GUISTORE.py DonateGold) subtracts the donation from party gold and
raises reputation; the donarumr/IncreaseReputation tables are unported, so a
documented +1 rep per 100gp stands in (clamped by setReputation). The merchant
shows a donate row for stores with the DONATE flag. Completes the temple
service set (cures + donate). Unit + e2e (gold down, reputation up).

## 2026-11-12 — round 172: XP-gain floater (progression feedback)

A gold "+N XP" floater rises over the party leader when XP increases, tracked
across frames (lastXp) so script- and externally-granted XP both read. Reuses
the damage-floater popup path with a grb-xp gold style. Gives the play loop
visible progression/reward feedback. e2e asserts the floater on XP gain.

## 2026-11-12 — round 173: ambient dust motes for atmosphere

A lightweight canvas layer drifts ~36 warm dust motes (deterministic per-index
drift, low alpha) above the world raster, giving the dungeon air and depth
without obscuring the art or churning RNG. Sits below the tint/vignette and the
DOM HUD. Screenshot confirms the subtle atmosphere.

## 2026-11-12 — round 174: objective banner (clear objectives) + live journal seam

A subtle top-center pill shows the latest unsolved journal entry so the player
always sees their current goal; clicking it opens the journal. Game::addJournalEntry
gains an onJournal seam so the banner/journal refresh live on quest changes.
Fixed the banner being click-through (#ui pointer-events:none). e2e asserts the
banner shows and opens the journal.

## 2026-11-12 — round 175: quest-complete reward cue

The onJournal seam now detects newly-solved entries (solved count increases) and
fires a gold "Quest complete!" floater over the leader + a world log line + a
chime, giving visible reward feedback on progression. e2e solves a quest and
asserts the cue.

## 2026-11-12 — round 176: loglevel back to dev panel + minimal NPC chip

User: return the log-level switcher to the Developer panel and stop spamming the
browser console every tick. Moved #loglevel from the Game Log header back to a
dev-panel Logging fieldset (persisted in grb-devprefs), default back to COMBAT
(?grbLog= still wins). Dev panel default height raised to 620 so the added
fieldset doesn't clip the cheat buttons under the resize handle.

User: recreate the NPC hover info — minimal/graphical/no duplication. The chip
now shows name + one health-tinted HP bar + one colored status line (● hostile/
talkable/friendly · AC n); removed raw class/EA ids and THAC0 noise. The canvas
no longer draws the hovered actor's name/HP bar (chip is the single readout),
and the hl-actors overlay skips the hovered name. e2e updated; XP/HUD floater
tests hardened against tick-timing races.

## 2026-11-12 — BG2 gameplay mechanics reference

Add the [gameplay mechanics index](../../../../packages/engine-docs/mechanics/index.md) as the entry point
for player-facing rules. Keep detailed laws and test vectors in the existing
specs. The new pages distinguish the GemRB behavior, the current JavaScript
paths, and features exercised only through the demo or synthetic inputs.

Record the XP-derived starting level from
`GUIScripts/bg2/GUICG2.py:140–172` and `GUIScripts/LUCommon.py:250–260`.
The JS hero's level 3–5 and zero XP are independent generated values.
Document the ability roll limits and 75-point rule
(`GUIScripts/GUICG4.py:34–67,96–144`), spellbook usability and depletion
(`core/Spellbook.cpp:281–301,746–763,853–869`), WMP route and encounter
selection (`core/WorldMap.cpp:248–315,361–395`), and the store, rest, and
donation gaps with their source locations in the gameplay pages.

## 2026-11-12 — Gameplay audit and first HUD behavior pass

Extend the gameplay reference with [worked examples](../../../../packages/engine-docs/mechanics/verification/worked-examples.md)
and an [audit checklist](../../../../packages/engine-docs/mechanics/verification/checklist.md).
The checklist records both the oracle rule and the observed result
at a specific revision. It includes the opening quest trace,
fixed-roll combat, effect clocks, merchant pricing, and saved state.

GemRB's HUD clock toggles pause (`GUIScripts/Clock.py:10–26`).
The pending HUD patch makes the pause indicator a button that
shares the Space handler and pressed state. It adds Select All
and Stop to the action dock
(`GUIScripts/GUICommon.py:92–93`,
`GUIScripts/ActionsWindow.py:413–444,1231–1234`).
The sim's Stop command preserves a protected action and clears
selected actors' interruptible paths, queues, and targets
(`plugins/GUIScript/GUIScript.cpp:10740–10759`). The web host
also clears its pending protagonist interaction when stopping
that actor. Modal abilities remain outside this command's current
model. Quick equipment and consumable actions still use the
protagonist's inventory, so the dock displays them only for a
sole protagonist selection. The original HUD spec (since retired)
records the target mode, actor-specific slots, and group formation
work needed for broader parity.

## 2026-11-12 — round 177: exact GemRB mouse schema + combat harness + gap review

User: use mouse actions exactly as GemRB; fights were broken because left-click
didn't attack. Implemented GameControl.cpp:2164–2350 law: left = default action
(attack hostile / talk neutral / open door+container / use region / move ground),
left-drag = selection rect, left dblclick = center, middle = pan, right = cancel
target mode / float menu. defaultActionFor (sim/interaction.js) drives it; cursor
matches. Added combat harness e2e (single brawl, party brawl, spell mid-fight) and
updated the schema-dependent tests. Wrote docs/engine/gameplay-gap-review.md: a
prioritized P0–P3 census of missing/unfinished mechanics & effects vs GemRB
(opcode coverage ~25/200+, item equip inert for unregistered opcodes, screen
shake/darken/casting-glow missing, party AI/formations/ammo/dual-wield/level-up).

## 2026-11-12 — round 178: crit screen shake + mechanics verification log

Read the externally added docs/engine/mechanics/* + verification checklist.
Verified combat/defense/damage against them (focused suites green). Added the
user-reported screen shake: combat.js now emits `critical` (nat 20) on hit/kill
onCombatEvent; the host applies a brief decaying camera jitter (GemRB
Actor.cpp:1572/:9914 "Critical Hit Screen Shake"). Unit test pins nat-20 vs
ordinary. Appended a dated verification log to the checklist (COM-02/03 match,
COM-04 partial, MAG-01 mismatch, ITEM-02 partial, HUD match).

## 2026-11-12 — round 179: HUD parity — Select all / Stop / Pause + party dock selection

Verified and landed the HUD control region (hud-parity spec / checklist HUD-01/02):
a permanently visible Pause (aria-pressed), Select all, and Stop that cancels only
the selected actors' interruptible orders; the party dock exposes per-member
selection (aria-pressed) and the sim gains joinParty + interruptible-order stop
semantics (scriptable.js). e2e/hud.spec.js asserts select-all/stop/pause. Full
suite green (unit 827, data 886, e2e incl. hud).

## 2026-11-12 — round 180: opcode batch A (APR/heal/see-invisible) + Haste2 parity fix

Gap-review P1: made item/spell effects actually work through the shared queue.
Added op 1 AttacksPerRoundModifier (doubled-APR clamp, FXOpcodes.cpp:1039), op 17
CurrentHPModifier (instant heal/harm additive/absolute/percent, :1609), op 193
InvisibleDetection (STAT_SET see-invisible, :5718). Fixed a real parity bug:
OPCODE_HASTE2 was 17, colliding with CurrentHPModifier; bg2/effects.ids:321 maps
Haste2 to 0x13d=317 (17 is CurrentHPModifier, :19) — corrected, freeing 17 for
heal. Unit opcode-batch.test.js (4) + stat-mods/effects regression green.

## 2026-11-12 — round 181: screen darkening + brief RGB flash (user-reported gap)

Ported Color:BriefRGB (op 50) / Color:DarkenRGB (op 51), FXOpcodes.cpp:2490–2512.
Global location 0xff (Actor.h:871) emits an onScreenColor seam; the host renders a
full-screen fade layer (brief additive flash decays ~800ms; darken = persistent
tint cleared on area change). Actor-slot sprite tints deferred (documented).
Unit (opcode-batch) + e2e (tint persists, flash decays).

## 2026-11-12 — round 182: party AI auto-engage (P0)

beginAttack now calls partyAssist both directions: idle companions join a party
member's attack, and rally to the attacker when a party member is struck. Gated
by CS_PARTY_AI (Game.h:68); only orders actors with no current action/queue/
movement so it terminates. Makes fights feel like a party without micromanagement.
Unit party-ai.test.js (on/off/busy) + e2e (only PC selected, companion auto-joins).

## 2026-11-12 — round 183: mirror image + stoneskin hit absorption (P1)

Added STAT.MIRRORIMAGES (254) / STAT.STONESKINS (88) and handlers op 119/159
(MirrorImage) + op 218 (StoneskinModifier). damageActor now absorbs: stoneskin
eats purely physical (piercing/slashing/missile) hits (Actor.cpp:7760–7778);
mirror image pops an image on a 1-in-(n+1) miss of the real body
(Actor.cpp:4346–4354, LuckyRoll). Defensive spells/items now actually protect.
Unit opcode-batch (absorb physical-not-magic; image pops) green. Deviation:
decrement writes a stat modifier (upstream decrements the effect param1).

## 2026-11-12 — round 184: invisibility / cure + effect-queue cleanup fix

Added STATE.INVISIBLE/INVIS2 and op 20 State:Invisible (normal vs improved/weak,
FXOpcodes.cpp:1736) + op 47 Cure:Invisible (drops live sources + cures both
stacks). Ties into the existing IsInvisibleTo / GetDefense invisibility arms and
op 193 see-invisible, closing the stealth loop. Fixed a latent queue bug:
refresh() re-applied JUST_EXPIRED tombstones; it now sweeps cleanup() first
(Map.cpp:501 Cleanup-before-Refresh order), so cured/removed effects stay gone.
Unit: invisible to normal observer, see-invisible pierces, cure reveals.

## 2026-11-12 — round 185: oriented party formations (P0)

orderWalk now spreads a multi-member walk order into a wedge oriented by the
travel direction (GameControl.cpp:134–238 InitFormation): leader lands exactly on
the click, followers offset perpendicular to travel and staggered behind, each
snapped to walkable. Replaces the old horizontal-only offset so a group moves as
a formation instead of stacking. e2e asserts leader-exact + follower spread.

## 2026-11-12 — round 186: combat miss / critical overhead floats

onCombatEvent now projects a gray italic "miss" and a gold bold "critical!"
overhead float over the target (DOM popups, pixels-vs-DOM law), alongside the
existing damage/heal/XP floats and crit screen shake. Combat reads at a glance.
e2e asserts both floats via a combatEvent test hook.

## 2026-11-12 — round 187: automatic level-up from XP (P2)

grantXP now calls checkLevelUp: while XP meets the XPLEVEL threshold for the next
level (rows=class, cols=level), advance STAT.LEVEL, recalc THAC0 (thac0AtLevel)
and max HP (maxHpAtLevel via hpclass TABLE indirection), heal the gained HP, and
fire onLevelUp. The host shows a gold "Level N!" float + log + chime. The demo
ships no XPLEVEL, so it is synthetic-table proven (auto-levelup.test.js); retail
installs advance automatically. Completes the progression loop (XP → level).

## 2026-11-12 — round 188: ranged ammunition consumption + melee fallback (P0)

consumeAmmo (combat.js) decrements the equipped arrow/bolt/bullet stack on a
ranged shot and removes it when empty; beginAttack's ranged branch now requires
ammo and falls back to a melee swing when out (Inventory.cpp ammo law). Deviation:
picks the first ammo stack in the pack rather than a selected-quiver slot. Unit
ammo.test.js (decrement/remove/out-of-ammo/non-ammo) + the ranged-projectile test
now equips arrows. Bows expend ammunition and go melee when dry.

## 2026-11-12 — round 189: spell depletion + rest recharge (MAG-01/REST-01)

castSpellNow now spends one usable memorized copy (depleteMemorizedSpell,
Spellbook.cpp:950, CREMemorizedSpell.Flags bit0); innates/known-only never
deplete. Game.restParty heals + revives the party and recharges every memorized
copy (ChargeSpell :931), firing onRest. The spellbook shows spent copies (○, dim)
vs memorized (●) and refreshes after cast; the rest cheat re-memorizes. Unit
spell-rest.test.js + e2e (cast spends, rest restores). Fixed two stray
refreshSpells() calls → pushSpells().

## 2026-11-12 — round 190: HaveSpell respects depletion (MAG-01 alignment)

HaveSpell now checks for a _usable_ memorized copy (Spellbook.cpp:281–301, Flags
bit0) so a spent spell fails the trigger until rest recharges it — closing the
MAG-01 mismatch logged in the verification checklist. Documented deviation:
known innate (SPIN) spells are treated as always usable (GemRB memorizes innates
in the innate book; the sim keeps them known-only). Unit: usable/spent/recharged

- known-only arcane not castable; demo scripts unaffected (e2e green).

## 2026-11-12 — round 191: Sanctuary (op 153/160) defensive targeting (P1)

Added Overlay:Sanctuary (op 153, STAT_SET IE_SANCTUARY) + Cure:Sanctuary (op 160).
beginAttack refuses a swing against a sanctified target and breaks the
attacker's own sanctuary on attack (Actor.cpp:10951–10963); partyAssist skips
sanctified foes. A pacifist buff now actually prevents being attacked. Unit
sanctuary.test.js (blocks attacks, cure restores, attack breaks own sanctuary).

## 2026-11-12 — round 192: overland travel advances the world clock (TRAVEL-02)

World-map travel (travelTo) now advances gameTime by the WMP node distance →
hours (documented scale /50, clamped 1–24; default 8h without a map), so day/night
and actor schedules progress across the journey, and logs "Travelled N hours".
Extracted travelTo + a __grbMap.travel hook. e2e: noon + 8h travel → night.

## 2026-11-12 — round 193: dual-wield off-hand attacks (P0)

equippedOffHand (equip.js) selects the left-hand (SLOT_EFFECT_LEFT) weapon
distinct from the main hand; syncEquippedWeapon projects owner.offhandWeapon
(a shield projects no dice → null). beginAttack's melee branch adds an
offhandSwing: an extra off-hand attack at +8 THAC0, restoring the main weapon /
THAC0 after. Deviation: flat off-hand penalty (no proficiency reduction /
main-hand penalty). Unit dual-wield.test.js (selector + extra swing + restore).

## 2026-11-12 — round 194: random travel encounters / ambush (TRAVEL-02)

New sim/encounters.js: spawnAmbush creates a small hostile group near the party
leader; monsterAiTick (hooked into Map.updateScripts) gives spawned creatures a
lightweight acquire-and-attack AI against the nearest party member. travelTo now
rolls an encounter chance (default 0.3) after the area loads and ambushes the
party. Synthetic-proven (the demo ships no encounter areas); a __grbMap.ambush
hook drives the e2e. Unit encounters.test.js + e2e (spawn count/hostility/log).

## 2026-11-12 — round 195: spell-level protection / minor globe (P1)

Added STAT.MINORGLOBE (64) + op 102 Protection:SpellLevel (FXOpcodes.cpp:3571,
STAT_BIT_OR 1<<level for level≤9). applySpellEffects now absorbs a spell whose
innate level matches a protected globe bit before any effect lands, firing an
onSpellAbsorbed seam. Minor globe / spell immunity now actually blocks spells.
Unit spell-protection.test.js (absorbs protected level, others land, no-protection
baseline) + casting/damage regression green.

## 2026-11-12 — round 196: spell turning / bounce (P1)

Added STAT.BOUNCE (253) + op 199 Bounce:SpellLevel (per-level bitmask deviation
from upstream's BNC_LEVEL flag). applySpellEffects reflects a bounced-level spell
back at the caster (onSpellBounced seam), with a bounced flag to stop reflect
loops between two turning-protected actors. Bounce takes priority over globe
absorption. Unit spell-protection.test.js (reflect onto caster, target untouched).

## 2026-11-12 — round 197: two-weapon proficiency reduces the off-hand penalty

Added STAT.PROFICIENCY2WEAPON (114, IE_PROFICIENCY2WEAPON). offhandSwing now
scales the off-hand THAC0 penalty by Two-Weapon style stars: max(2, 8 − 2·stars)
(Actor.cpp:6940–6948 style bonus; documented stand-in for the dwmods/style
tables). 0 stars keeps the prior +8; 3 stars drops it to +2. Unit dual-wield
test: proficiency lands the off-hand swing that otherwise misses.

## 2026-11-12 — round 198: condition cures (sleep/berserk/stun/feeblemind/panic/hold)

Added STATE bits (SLEEP/BERSERK/PANIC/STUNNED/HELPLESS/FEEBLE) and a makeStateCure
factory registering op 2 Cure:Sleep, 4 Cure:Berserk, 46 Cure:Stun, 77
Cure:Feeblemind, 161 Cure:Panic, 162 Cure:Hold — each clears its state bit on base

- modified layers (FXOpcodes cure family). Completes the remove-condition family
  alongside the existing cure poison/invisibility/sanctuary. Unit opcode-batch test.

## 2026-11-12 — round 199: target re-evaluation on kill + gap review refreshed

reevaluateTargets (combat.js, called from Map.updateScripts) releases an actor
whose current target died (clears target + attack order) so party AI / monster AI
acquires the next foe. Unit reevaluate.test.js. Also rewrote gameplay-gap-review.md
to reflect rounds 177–198 (party AI, formations, ammo, dual-wield+proficiency,
spell resource loop, ~50 opcodes, screen shake/darken, level-up, travel time +
encounters all ✅) and re-prioritized the remaining gaps.

## 2026-11-12 — round 200: right-drag pan + reference sources + format cross-ref tests

User: right-drag must move the map (no obvious pan before). Right-drag now pans
the viewport (middle still pans); right-click (no drag) keeps the action menu /
cancel. Help + hint text updated to the current schema. Registered NearInfinity
(LGPL-2.1, format structs + opcode classes) and WeiDU (GPL-2.0, parsers + script
grammars) as read-only structure references alongside the GemRB oracle + IESDP;
new docs/engine/reference-sources.md maps each subsystem to its best authority
(GemRB wins behavior; structure refs inform layouts). Added format-crossref.test.js:
sentinel-value tests pinning the effect V1 (48 B) and ITM extended header (56 B)
field offsets against NearInfinity/IESDP/GemRB, incl. signed thac0/damage bonuses.

## 2026-11-12 — round 201: SPL cross-reference parser test

Extended format-crossref.test.js with the SPL V1 header (spellLevel @52) + 40-byte
extended header field offsets, pinned against NearInfinity SplResource / IESDP /
GemRB SPLImporter.cpp:93–134/:172–219 with sentinels (incl. the targetNumber 0⇒1
and projectileAnimation 0/1-same quirks). Effect V1 + ITM + SPL now all
cross-referenced to the structure authorities.

## 2026-11-12 — round 202: full format-coverage audit + VVC/CHU parsers

User: parse/document every original data format (even unused ones like CHU), max
effort, super well-tested; original-script end-to-end first, web UI migration later.
New docs/engine/format-coverage.md: recursive inventory of all 44 IE resource types
(TYPE_BY_EXT) mapped to parser/test/status/usage/structure-authority, with a
prioritized gap list. Implemented two missing parsers with full named-field decode

- sentinel unit tests: vvc.js (0x1EC spell-effect record, IESDP vvc_v1 + GemRB
  ScriptedAnimation.cpp) and chu.js (GUI windows + control table + 6 typed controls,
  IESDP chu_v1 + NearInfinity chu/). Policy recorded: every original parser is wanted
  for preservation even if the web host replaces it at runtime.

## 2026-11-12 — round 203: standalone EFF V2 + FNT parsers (coverage continues)

parseEff (effect.js) reads the standalone .EFF V2.0 file (8-byte header + 264-byte
V2 body via decodeCreEffect; EFFImporter.cpp:29–73) + eff.test.js. parseFnt (fnt.js)
decodes the EE bitmap font — header counts drive char-code/size-metric/glyph-metric/
kerning/coordinate sections (IESDP fnt_v1) + fnt.test.js. format-coverage.md updated:
EFF + FNT now ✅. Remaining preservation parsers: VEF, VAR/CHR, WFX/MUS/WAV, TOH/TOT,
BIO, INI/SRC, MVE/WBM, OGG/PVRZ/TTF.

## 2026-11-12 — round 204: VEF / WFX / VAR parsers (coverage continues)

parseVef (vef.js): VEF V1.0 header + primary/secondary component tables (0xe0
records: start/loop ticks, resource type/name, continuous cycles; IESDP vef_v1).
parseWfx (wfx.js): the 0x108 wave-playback-variation header (srCurveRadius, flags,
freq/volume variation; IESDP wfx_v1 — WFX is sound variation, not weather).
parseVar (var.js): 40-byte script-variable records (scope/name/value; IESDP var).
All with sentinel tests (vef-wfx-var.test.js). format-coverage.md: VEF/WFX/VAR ✅.
Remaining: CHR, MUS/WAV, TOH/TOT, BIO, INI/SRC, MVE/WBM, OGG/PVRZ/TTF.

## 2026-11-12 — round 205: strategy pivot to a faithful full GemRB core port

User: forget the web UI for now; replicate the WHOLE GemRB core in JS on web
canvas/APIs, reading all files and executing all logic, preserving the quirks;
translate C++ calls to browser APIs; switch back to web UX once proven. Rationale:
selective porting left details broken in random places. New docs/engine/plans/full-port-plan.md:
C++→JS translation conventions (masking/signedness/Holder/timer/seam mapping), a
GemRB-core→GemRB.js subsystem map with faithful/partial/missing status, and a priority
order (tick order → EffectQueue → Actor stat rebuild → GameScript census →
inventory/spellbook/projectile → animation). First faithful fix: Game::CheckBored
(Game.cpp:2465–2494) was missing from the tick — ported checkBored (Bored Timeout/2
gate, random orderable PC Verbal::Bored, reset/back-off) and wired into banterTick
after banter/area-comment (GlobalTimer.cpp:181). VERBAL.BORED=8 added. 2 unit tests.

## 2026-11-12 — round 206: strict platform-interface portability layer

User: minimize changes to original GemRB logic; route ALL platform-dependent ops
(drawing primitives, file I/O, sound, mouse/keyboard, timing) through a strict
interface so the same engine code runs on any device by swapping only that layer.
New docs/engine/platform-interface.md: layering (host → PlatformServices → sim/core),
the full service contracts (filesystem/compression existing; video/audio/input/time
defined), and the rules (no platform imports in core/sim, services injected, one
implementation per device, faithful logic stays in the engine). Extended
core/resources/contracts.js with Surface/VideoService/AudioService/InputEvent/
InputService/TimeService/PlatformServices typedefs. Mirrors GemRB's Video/Audio/
Interface plugin shape. Migration: fs+compression injected; video/audio/input/time
to be wrapped as the faithful port progresses (sim already runs headlessly).

## 2026-11-12 — round 207: EffectQueue stat-based chance quirk (faithful port)

Continuing the faithful EffectQueue port: applyEffect now implements GemRB's
stat-based chance (EffectQueue.cpp:1149–1153) — ProbabilityRangeMin==100 marks
ProbabilityRangeMax as an owner stat index; the real upper bound is the owner's
GetSafeStat value (min resets to 0), applied before the shared probability roll.
2 unit tests (roll within/above the stat-derived range). The _applyStep timing
state machine was verified already faithful (PrepareDuration/delayed onset/expiry/
result bookkeeping all cited).

## 2026-11-12 — round 208: RefreshPCStats lore limb (faithful port)

Continuing the Actor stat-rebuild port: refreshActorEffects now applies the
RefreshPCStats lore limb (Actor.cpp:3108) for PC actors — Modified[LORE] +=
GetLoreBonus(INT) + GetLoreBonus(WIS). Added STAT.LORE (25), loreBonus/loreModTables/
ensureLoreMod (ability-bonuses.js, Interface.cpp:4022 column-0 lorebon lookup,
-9999 sentinel for other columns), lazy lorebon load (demo ships an empty table →
silent). 3 unit tests (table lookup, PC integration, non-PC skip).

## 2026-11-12 — round 209: RefreshPCStats morale recovery (faithful port)

refreshActorEffects now applies the RefreshPCStats morale-recovery limb
(Actor.cpp:3066–3080) for PC actors: every MORALERECOVERYTIME ticks morale drifts
±1 toward 10; no recovery time pins it at 10. Added STAT.MORALE (252) +
STAT.MORALERECOVERYTIME (47). ShouldModifyMorale is true on BG2 (no pst/HOF);
intoxication morale offset unported (0). 5 unit tests (recover/decay/cadence/pin/
steady).

## 2026-11-12 — round 210: UpdateFatigue (faithful port)

refreshActorEffects now applies UpdateFatigue (Actor.cpp:3174–3210) for PC actors:
fatigue accrues +1 per 4 in-game hours since last rest (lastRested/lastFatigueCheck
timers, the just-loaded approximation), then the CON fatigue bonus (conmod column
4, STAT_CON_FATIGUE) reduces it, clamping at 0. Added STAT.FATIGUE (30) +
CON_FATIGUE_COLUMN (4). The fatigmod.2da luck modifier is unported (table absent on
the demo). 4 unit tests (accrual/cadence/CON bonus/clamp).

## 2026-11-12 — round 211: RefreshPCStats intoxication + luck tail (faithful port)

refreshActorEffects now applies the intoxication limb (Actor.cpp:3035–3055):
recover 1 point per RECOVERY_RATE seconds (intoxcon by CON), intoxmod luck/morale
offsets at the current level (intoxMorale now feeds the morale recovery), and the
luck tail (Actor.cpp:3112) Modified[LUCK] += difficultyLuckMod + intoxLuck. Added
STAT.INTOXICATION (31). Both intox tables absent on the demo → silent (injectable).
5 unit tests (recovery/cadence/luck offset/difficulty luck/sober).

## 2026-11-12 — round 212: GameScript SetAreaScript (faithful port)

GameScript census: most common actions are ported (107 registered); MoveToArea/
OneMove are not BG2 actions. Ported SetAreaScript (Actions.cpp:936) — map->SetScript
(resref0, int0) targeting the area script (the map's ST_AREA Scriptable), reusing
the ChangeAIScript peek/hold async-.bcs seam. Unit test (install/swap/clear/out-of-
range/no-area-script).

## 2026-11-12 — round 213: GameScript trigger census batch (faithful port)

Full trigger census via the registry: 77 registered; the earlier grep missed the
table-driven ones. Ported four missing common triggers: HP (Triggers.cpp:1928,
signed base-HP equality; SetLastTrigger unmodeled per the HPGT precedent), InMyArea
(:2921, sender/target share an area), GlobalTimerExact (:809, variable==GameTime, no
non-zero guard; missing-var defaults to 0 — documented deviation), Died (:1878 →
MatchTriggerWithObject trigger_died=0x4a, added TRIGGER_DIED). 4 unit tests.

## 2026-11-12 — round 214: GameScript NearLocation (faithful port)

Ported NearLocation (Triggers.cpp:1635): zero point → int0<0 uses the sender's
position else (int0,int1) with range int2; a real point uses range int0. Reuses
withinPersonalRangeFeet (Core.cpp:213). IsOverMe/Near/InDoor/HasWeaponEquipped/
IsActive remain unported (IsOverMe needs the proximity-trap GetAllObjects fan-out).
Unit test (point/sender-pos/real-point arms).

## 2026-11-12 — round 215: GameScript HasWeaponEquipped (faithful port)

Ported HasWeaponEquipped (Triggers.cpp:3692): true unless the main hand is the fist
slot. The sim projects the equipped weapon onto actor.weapon (null = fists; the
equipped-word/fist-slot ranking is unported), so a non-null projection stands in.
Unit test (armed/fists/unresolvable). IsActive remains unported (needs the actor
Schedule + ambient-manager fan-out).

## 2026-11-12 — round 216: full BG2 magic-resistance check (faithful port)

applyEffect's MR placeholder (only checked MR==0) is now the full BG2 2.5-style
CheckMagicResistance (EffectQueue.cpp:951/984): the shared queue roll vs the
target's IE_RESISTMAGIC (signed compare), with the equipped-timing-mode bypass
(2/5/8, fx_equipped :251). SELECTIVE_MAGIC_RES/iwd2fx are not BG2 features. A
resisted effect is FX_NOT_APPLIED (no save roll after). Reads STAT.RESISTMAGIC
(falls back to target.magicResistance). 4 unit tests (resist/apply/equipped-bypass/
irresistible).

## 2026-11-12 — round 217: Protection:Opcode op 101 + CheckOpcodeImmunity gate

Ported op 101 Protection:Opcode (FXOpcodes.cpp:3565): the target becomes immune to
the opcode in Parameter2; the record stays live (FX_APPLIED) and the new
EffectQueue.hasOpcodeWithParam (EffectQueue.cpp HasOpcodeWithParam, MATCH_LIVE_FX
excludes tombstones) backs the CheckOpcodeImmunity gate in applyEffect
(EffectQueue.cpp:746) — a matching live op-101 record blocks the incoming opcode
(FX_NOT_APPLIED). Protection:Opcode2 (op 166, FX_ABORT) is IWD-only, unported. The
IE_IMMUNITY bit is presentation-only. 4 unit tests (block/different-opcode/no-
protection/tombstone).

## 2026-11-12 — round 218: platform-web VideoService (portability foundation)

First concrete step of the platform-interface migration: platform-web/video.js
createVideoService(canvas) implements the VideoService contract (createCanvas/blit/
blitScaled/fillRect/drawLine/drawText/setPalette/setTint/setClip/present/screenSize)
over a 2D canvas, RGBA surfaces via ImageData, packed 0xRRGGBBAA colors. Exported as
@grb/platform-web/video. 5 unit tests against a recording canvas mock (no DOM). The
host still draws directly; wiring it in is the next migration step. A non-browser
host can supply its own VideoService with the same shape.

## 2026-11-12 — round 219: platform-web TimeService + InputService

Continuing the platform-interface migration: time.js createTimeService(deps?)
(performance.now + setTimeout/clearTimeout, injectable for tests) and input.js
createInputService(target, keyTarget?) (queues raw DOM pointer/key events, tracks
mouse/keyboard state, setCursor; the engine interprets, the service only reports;
destroy() detaches). Exported @grb/platform-web/time and /input. 4 unit tests
(injected clock + fake event target). AudioService is the remaining seam; wiring
the services into the host is the next migration step.

## 2026-11-12 — round 220: platform-web AudioService (last service contract)

createAudioService(deps?) wraps Web Audio (decodeAudioData + BufferSource + master
gain; playSound/playMusic/stopMusic/stopSound/setMasterVolume/setMuted; music loops;
no-context degrades to silent no-ops). Exported @grb/platform-web/audio. 4 unit tests
with a constructible fake AudioContext (a class ctor — biome rewrites arrow factories
to non-constructible arrows, so the fake must stay a class). All five service
contracts (fs/compression/video/time/input/audio) now have browser implementations;
wiring them into the host is the next migration step.

## 2026-11-12 — round 221: Protection:Spell op 206 + source-immunity gate

Ported op 206 Protection:Spell (FXOpcodes.cpp:5889 fx_resist_spell): the target
becomes immune to the spell named in Resource; the record stays live (FX_APPLIED).
Added EffectQueue.hasOpcodeWithResource (HasOpcodeWithResource, case-insensitive
ResRef, MATCH_LIVE_FX) and the check_type source-immunity gate in applyEffect
(EffectQueue.cpp:792–797): a live op-206 record whose Resource matches the incoming
spell's SourceRef blocks it; an empty SourceRef is never resisted. applyEffect now
stamps fx.sourceRef = spell.resRef ?? spell.name (Spell.cpp:240). Unit test (block by
resref / different spell applies).

## 2026-11-12 — round 222: Protection:School op 204 + school-immunity gate

Ported op 204 Protection:School (FXOpcodes.cpp:5872): immunity to the spell school
in Parameter2; the record stays live (FX_APPLIED). The check_type school-immunity
gate (EffectQueue.cpp:811–817) blocks an incoming spell whose PrimaryType matches a
live op-204 record — except self-cast spells and MagicAttack (SecondaryType 4)
which pierces. applyEffect now stamps fx.primaryType/fx.secondaryType from the SPL
header. 2 unit tests (block by school / self-cast bypass). The spell-trap overlay +
IE_IMMUNITY bit are presentation-only.

## 2026-11-12 — round 223: Protection:SecondaryType op 205 (immunity family complete)

Ported op 205 Protection:SecondaryType (FXOpcodes.cpp:5881): immunity to the spell
usage/secondary type in Parameter2; the record stays live. The check_type
secondary-type immunity gate (EffectQueue.cpp:820–826) blocks an incoming spell
whose SecondaryType matches a live op-205 record (not self-cast; no pierce
exception, unlike school immunity). Unit test (block by sectype / other applies).
The non-decrementing immunity family is now complete: opcode 101, school 204,
secondary 205, source 206, spell-level/globe 102, MR, saves.

## 2026-11-12 — round 224: host platform-services assembly + first seam wiring

apps/web/platform.js createPlatformServices({canvas, filesystem, keyTarget}) bundles
the @grb/platform-web adapters into one PlatformServices object (the browser
compatibility layer). main.js builds it at boot (window.__grbPlatform; filesystem
attached when a game is picked) and the hover cursor now goes through
platform.input.setCursor instead of view.style.cursor — the first concrete seam
wiring. e2e 90/90 confirms no regression. The remaining direct canvas/audio/clock
calls move onto the seams incrementally.

## 2026-11-12 — round 225: shake/fade clocks onto the TimeService seam

Continuing host wiring: the critical-hit screen shake (addShake/shakeOffset) and the
screen color fade (setScreenColor/drawScreenFade) now read platform.time.now()
instead of performance.now() directly. Same clock (the browser TimeService wraps
performance.now), but the engine effects now go through the strict seam. e2e 90/90.

## 2026-11-12 — round 226: spell-hit/cast-fx clocks onto the TimeService seam

Continuing host wiring: the spell-hit start stamp, the main draw clock (spell-hit/
animation timing), and the cast-fx add/draw clocks now read platform.time.now()
instead of performance.now(). The engine's visual-effect timing goes through the
strict seam. e2e 90/90. Remaining direct reads: area-load diagnostic timing and the
sprite animation clock.

## 2026-11-12 — round 227: CORRECTNESS FIX — FX_RESISTANCE table was inverted

While porting the decrementing immunities, found the GemRB.js FX_RESISTANCE constants
were inverted vs the oracle: it had NOT_RESISTABLE=1 / CAN_RESIST_CAN_DISPEL=3, but
GemRB Effect.h:49–54 and IESDP eff_v1 "Dispel/Resistance" both say 0=no resist/no
dispel, 1=CAN resist+dispel (rolls MR), 2=no resist/no dispel, 3=no resist CAN dispel,
4=EE bypass bounce. So the MR gate (and the round-216 MR port) was checking value 3
("ignores resistance") instead of 1 — real BG2 damage effects (resistance=1) never
rolled MR. Fixed the table to the GemRB/IESDP values (GemRB wins, rule 1); added
NO_RESIST_CAN_DISPEL + NO_RESIST_BYPASS_BOUNCE. Updated the test fx-builder defaults
that meant "not resistable" from 1 to 0. All 990 unit+data tests pass (MR=0 targets
short-circuit, so behavior is unchanged on the demo; real resistible effects now
correctly roll MR). This is exactly the class of "random gap" the full port targets.

## 2026-11-12 — round 228: Protection:SpellLevelDec op 201 (Spell Shield)

Ported the decrementing spell-level immunity (FXOpcodes.cpp:5839): op 201 protects
the level in Parameter2 with a Parameter1 charge pool; the handler drops the effect
once Parameter1 < 1. Added EffectQueue.decreaseParam1OfEffect (EffectQueue.cpp,
subtract the spell power, clamp at 0) and the check_type decrementing-level gate
(EffectQueue.cpp:829–835): consumes charges by the spell's power, skipping self-cast,
MagicAttack (SecondaryType 4), and the EE NO_RESIST_BYPASS_BOUNCE resistance (now
correct after round 227). 2 unit tests (charge consumption/exhaustion, level match).

## 2026-11-12 — round 229: SpellTrap op 259 (absorb)

Ported SpellTrap (FXOpcodes.cpp:7222): op 259 absorbs spells of the level in
Parameter2, consuming the Parameter1 charge pool and storing the absorbed level in
Parameter3 (upstream RestoreSpellLevel recharges a slot on expiry — unported). Added
EffectQueue.hasOpcodeWithParamPair (param1=0 wildcard) and the check_type spelltrap
gate (EffectQueue.cpp:862–875) with the same self/pierce/bypass-bounce exclusions as
Spell Shield. Unit test (absorb/store/exhaust). The check_type resistance gate chain
is now substantially complete: opcode/school/secondary/source immunity, decrementing
level immunity, spelltrap, MR, saves.

## 2026-11-12 — round 230: constant-table correctness audit documented

New docs/engine/correctness-audit.md records the audit of GemRB.js engine constant
tables vs the GemRB oracle: the FX_RESISTANCE inversion (found+fixed round 227) and
the verified-clean tables (FX_TARGET Effect.h:21–30, MOD_TYPE Actor.h:62–72,
FX_DURATION Effect.h:33–46, fx_equipped/timing tables EffectQueue.cpp:251–300). Adds
a checklist for auditing future tables (opcode ids→effects.ids, stat indices→
ie_stats.h, mode enums→the C #define block; GemRB's runtime #define is authoritative
over IESDP prose). AGENTS.md doc map updated.

## 2026-11-12 — round 231: decrementing school/secondary immunity (op 223/226)

Ported Protection:SchoolDec op 223 (FXOpcodes.cpp:6337) and Protection:SecondaryTypeDec
op 226: decrementing immunities (Parameter1 = charge count, Parameter2 = school/usage),
dropping once Parameter1 < 1. The check_type gates (EffectQueue.cpp:845–859) consume
one charge per blocked spell (DecreaseEffect), with the school arm honoring the
self/pierce exclusions. Unit test (charge consumption/exhaustion). The decrementing
immunity family is now complete alongside Spell Shield (201) and SpellTrap (259).

## 2026-11-12 — docs housekeeping + recursive parity-recheck plan

Refactored the whole docs tree for accuracy and size; **no behavior change**.

- **README 292KB→12KB:** dropped ~216KB of table whitespace padding, the broken
  "sleep-on-fists" table rows, and ~190 lines of "Recent (…)" changelog prose that
  duplicated this log / the specs; fixed the "saves not started" contradiction, the
  Layout (added `packages/sim`, `e2e/`, `apps/web/ui`), and the dead IESDP links.
- **AGENTS.md 300→197 lines:** the ~15KB "Current focus" changelog became a short
  pointer to the living docs (rule 10 keeps the detail in specs/decisions).
- **implementation-plan.md 1556→~140 lines:** §0's ~1470-line round log (it stopped
  at round 200) collapsed to a current-state summary (round 231) + pointer to this
  log; §5 "Deferred" refreshed (stores/worldmap/combat depth have landed).
- **New [`parity-recheck-plan.md`](../../parity-recheck-plan.md):** recursive
  subsystem→module→function→branch re-audit of GemRB.js code vs the GemRB oracle —
  seven-check checklist, six-class finding taxonomy, 10-pass L0 queue, recording
  protocol, exit criteria. Seeded with known findings (manifest under-coverage:
  60 entries vs 48 sim modules; full-port-plan map freshness; stale "deferred" notes).
- **IESDP mirror** moved `docs/refs/iesdp` → `_refs_/iesdp-master` (commit c9215b7);
  fixed all live references (README, AGENTS, reference-sources, mechanics/coverage,
  and the equipment-effects/cre-format/stat-mods/saving-throws cites; the new mirror
  is `.htm`). Historical decisions entries left as-is (append-only).
- **Stale-status sweep:** RemoveTraps (round 74) and StartStore (round 131) no longer
  "deferred/unported"; HUD Select All/Stop/Pause marked landed (round 179);
  gameplay-gap-review target re-eval (199) + protection/immunity family + full MR
  (216–231) refreshed; mechanics/coverage dual-wield/ammo/travel gaps updated;
  overview combat-spec pointer + full 25-spec index; mechanics index round pin
  176→231; this header now describes the append-at-end convention; `_plan_` and
  ui-overhaul got historical/landed banners; full-port-plan stray non-English word
  removed.

## 2026-11-12 — round 233: parity recheck pass 1 — tick/update spine (11 laws landed)

First pass of [`parity-recheck-plan.md`](../../parity-recheck-plan.md) §5: recursive
branch diff of the update-order spine (GlobalTimer/Game/Map/Scriptable ↔
time.js/world.js/game.js/map.js/scriptable.js/combat.js). Eleven real gaps found,
all fixed same session, each pinned by a new `tick-spine.test.js` (11 tests):

- **SortQueues Y-order** (Map.cpp:2465–2472): run+display queues iterate
  descending screen-Y, not insertion order. Deviation noted: our sort is
  stable, upstream `std::sort` is not (equal-Y ties unspecified → ours
  deterministic).
- **Display-queue cleanup** (Map.cpp:566–571): dead/display-only actors still
  get `fxqueue.Cleanup()` ("clean up effects on dead actors too") — previously
  only the run queue was cleaned.
- **Current-area-only** (GlobalTimer.cpp:151/169–171): `map =
game->GetCurrentArea()` — fog/effects/projectiles tick the CURRENT map only;
  other loaded maps hibernate. Was all-maps.
- **Eviction MapIndex guard** (Game::DelMap): the current map can never be
  evicted; evict oldest non-current. `CanFree()` protections + INISpawn noted
  as gaps (gap-review).
- **IF_JUSTDIED** (Actor.cpp:5660 + Scriptable.cpp:199/268 + Map.cpp:510):
  die() now sets REALLYDIED|JUSTDIED; the dead getter grants exactly one last
  script pass, then TickScripting spends the flag; the HELPLESS skip limb also
  clears it (stoned dying actors finish dying). Targeting keeps reading
  REALLYDIED outright (GA_NO_DEAD, Actor.cpp:6292–6295) — reevaluateTargets
  corrected to match. Three old pins (combat ×2, tick-loop ×1) corrected to
  the new law.
- **TriggerCountdown arms on pending triggers** (Scriptable.cpp:264–266), not
  on a fired block — a trigger stored without any script firing still opens
  the 5-tick re-evaluation window.
- **Charmed throttle** (Scriptable.cpp:252–254): STATE_CHARMED (0x2000) +
  IdleTicks<5 vetoes needsUpdate.
- **SUMMONDISABLE** (Scriptable.cpp:306–307): joins CASTERHOLD in the
  evaluation pause (stat 150).
- **ST_TRAVEL exempt from TRAP_DEACTIVATED** (Map.cpp:595–604): travel regions
  update even when the deactivated bit is set; trigger regions do not.
- **Mid-pass departure skip** (Map.cpp:489–491): the run loop re-checks
  `actor.map !== this` after the area script ran.

Verified-clean (no change needed): worldTick order + frozen-dialog gate
(GlobalTimer.cpp:168), updateScripts order incl. CombatCounter 150/−1 and
BanterBlockTime (Game.cpp:1599–1634), stagger/forced-conditions/IF_FORCEUPDATE,
banter→area-comment→CheckBored order, cutscene suppression. Audio/GUI-only
limbs (ShouldChangeSong/combatEnded, ChangeMap movies, SetTimedEvent
death-delay, EveryoneDead DeathWindow) recorded as unported with cites.
New gap rows: StateOverrideTime (action+consumers, Actions.cpp:7696),
DelMap CanFree, hibernate/Ignore partition, AdvanceTime ≥1h limbs.

Also this round (plan §6 seed findings): **manifest normalized** — 60→74
entries, one per previously-uncovered sim module (14 added: time, world,
script-runner/registry/variables/text, pathfinder, rng, dialog, journal,
encounters, save, actor-save, debug-label), all 48 `packages/sim/src` modules
now covered; `portedBy`→`target` (9), `done`/`ported-partial`→ the `$comment`
vocabulary (`ported`/`in-progress`, 15), string `tests` wrapped (4); the stale
GAM/SAV `not-started` entry corrected to `ported` with round-233 note. Specs:
tick-loop.md gains §3.5 (the law table above, with cites); gameplay-gap-review
gains the four ❌/🟡 rows. Totals: unit 1005 tests (946 disc-gated-off),
1005/1005 with GRB_TEST_DATA=1.

## 2026-11-12 — round 233 (infra): e2e gate = parallel full suite + @smoke pre-commit subset

The full Playwright suite serialized ~96 tests across 5 files (viewer.spec.js's
~90 tests ran in ONE worker → 7–9 min wall), too slow to run per commit.

- **`fullyParallel: true`** in playwright.config.js: tests are independent (fresh
  context + page.goto boot per test), so 10 cores → 5 workers spread the viewer
  suite across files and within it.
- **@smoke subset** (9 tests tagged in spec titles): boot+paint, walk repaint,
  dialog open/close, brawl, autosave round-trip, HUD, anim harness, dlg harness,
  scripts harness. `npm run test:e2e:smoke` = the rule-8 pre-commit gate (~40 s);
  the full suite runs periodically + before pushes (AGENTS.md rule 8 reworded,
  parity-recheck-plan §8 command updated).
- **Robustness:** the autosave test's first `#dlg` wait 45s → 75s (+
  test.setTimeout 180s): under 5-way parallel boot the KEY-decode-heavy dialog
  chain flaked at 45s (observed once with leftover chromium from a cancelled
  run saturating the CPU; single runs need ~10–25s). The reload `map.id` /
  stateIndex `expect.poll`s got explicit 30s timeouts (5s default expired).
  Global per-test timeout 90s → 150s: the box's baseline load (browser GUI,
  IDE — load avg ~6/10 cores) + 5 workers stretched solo-20s tests past 90s
  (one full run flaked 12 tests at once, every one green solo; 150s absorbs
  the ~7x factor).

## 2026-11-12 — round 233 (engine, continued): ExecuteScript bookkeeping precedes suppression

Full-suite e2e feedback while landing the pass-1 laws exposed one ordering miss
in the new `tickScripting` changes: upstream runs the per-pass bookkeeping —
`TriggerCountdown = 5` arm on pending triggers, `IdleTicks = 0`, `InternalFlags
&= ~IF_JUSTDIED`, `TriggerCountdown--` (Scriptable.cpp:264–272) — BEFORE
ExecuteScript, whose suppressions (cutscene :282–286, IF_NOINT/non-interruptible
override :288–297, CASTERHOLD/SUMMONDISABLE :306–307, dialog pause :340+) return
early inside it. Our port had the cutscene/override gates ahead of the whole
decision block and the bookkeeping behind the loop, so a caster-held or
cutscene-frozen actor stuck its countdown at 5, pinned idleTicks high, and never
burned IF_JUSTDIED (a death during a cutscene would hold the one-last-pass
window open indefinitely). Restructured to the exact upstream order; two extra
`tick-spine.test.js` pins (paused-but-bookkept arm/idle/JUSTDIED/pending;
cutscene burns JUSTDIED without a script pass). Unit 1005 + disc 1005 green.

E2E load hardening (parallel full suite, ~2.5 min wall): autosave test's first
`#dlg` wait 45s→75s + test.setTimeout(180s); the reload `map.id` poll and the
dialog stateIndex poll got explicit 30s timeouts; the miss/crit floaters test
now boots with grbTickSpeed=10 (the floaters live 1200 ms of SIM clock — 12
ticks — and died before Playwright's first poll when the loaded box ticked
<2 ticks/s wall); global per-test timeout 90s→150s. Every flake passed solo;
the pattern was CPU oversubscription (baseline load avg ~6/10 cores + 5
workers), not engine logic.

**Owner directive (same session): e2e is DEFERRED.** The suites pin the
current host/mock layer, which will change repeatedly on the road to real
GemRB parity — per-commit gate is unit + disc + biome + build only (AGENTS.md
rule 8 rewritten); `test:e2e` / `test:e2e:smoke` (@smoke tags + fullyParallel
kept in-tree) run on demand, and new engine laws are pinned with headless
unit tests, not e2e assertions.

## 2026-11-13 — round 234: parity recheck pass 2 — EffectQueue result semantics restored

Second pass of [`parity-recheck-plan.md`](../../parity-recheck-plan.md) §5 (effects &
stat rebuild). Branch diff of `EffectQueue::ApplyEffect` (core/EffectQueue.cpp)
vs effects.js found the port had drifted from its OWN spec: a keep-alive
deviation let `FX_ABORT`/`FX_NOT_APPLIED` on repeating timing modes stay queued,
mis-citing the Slow two-pass cancellation. Upstream tombstones both results
**unconditionally** (EffectQueue.cpp:1250–1255); the Slow survival actually
rides on `FX_PERMANENT` (the hasted branch falls through to `return
FX_PERMANENT`, FXOpcodes.cpp:2270, and a PERMANENT result only tombstones
INSTANT_PERMANENT records, :1264–1274). This is the same class of semantic
inversion as the round-227 FX_RESISTANCE fix.

Landed (all pinned by the new `effect-result-semantics.test.js`, 8 tests):

- **Unconditional tombstone** for ABORT/NOT_APPLIED/REMOVE on any timing mode.
  Duplicate Slow (:2264), dead-target poison (:1924), damage (:1412) and unknown
  opcodes now die like upstream instead of lingering and re-declining every tick.
- **fxSetSlowedState hasted branch → FX_PERMANENT** (was NOT_APPLIED). Timed Slow
  survives the cure-haste pass and applies next tick; a permanent-mode Slow on a
  hasted target cures haste but dies (upstream quirk, kept).
- **ApplyEffect entry gates**: JUST_EXPIRED early return (:1129–1131) and
  `Opcode >= MAX_EFFECTS (512)` tombstone+refuse (:1135–1138, EffectQueue.h:194;
  MAX_EFFECTS exported).
- **Map::UpdateEffects reverse actor iteration** (`while (i--)`, Map.cpp:1602–1608)
  — load-bearing for the shared RNG stream when several actors' effects roll dice.

Verified-clean (already ported): probability stat-chance (ProbabilityRangeMin==100,
spells.js), SF_HOSTILE→AttackedBy on first apply. Test-fixture correction: the
AR0602 real-disc integration test's bare PC had no StatTable, so its op-44 STR
buff declined (NOT_APPLIED) and only survived under the old deviation; gave it a
StatTable (MOVEMENTRATE 15, matching the field so Movable.speed is unchanged) —
upstream actors always own BaseStats. Specs corrected: stat-mods.md Slow law,
effects.md result-semantics note. Remaining pass-2 gaps → gameplay-gap-review.md
(FirstApply/SetPosition on first apply, EFFECT_REINIT_ON_LOAD on save load, charm
snap-out, PCF loop, checkHP hack, AddBonusSpells, targetless EFFECT_NO_ACTOR gate).

Verify: unit 1015 (956 disc-gated-off), GRB_TEST_DATA=1 1015/1015 ×2 consecutive,
biome 12 pre-existing warnings (baseline unchanged), build:web ok.

## 2026-11-13 — round 235: parity pass 2 (cont.) — CON regen is PC-only

Continuing the RefreshEffects stat-rebuild ordering audit (pass 2). The CON-regen
limb (`Actor.cpp:3118–3127`) lives INSIDE `RefreshPCStats`, which only runs for
`HasPlayerClass()` actors (`Actor.cpp:2808`) — it is **PC-only**. The port called
`applyConRegen` outside the `isPC` gate in `map.js refreshActorEffects`, so every
actor with a StatTable regenerated HP on the hpconbon modulo (monsters included).
Moved it inside the `isPC` limb, after the luck tail (upstream order: lore →
fatigue → luck → CON regen → thieving, all before the haste APR tail :2839).
`isPC` approximates `HasPlayerClass`, the same documented deviation as the other
RefreshPCStats limbs. Disc-silent (hpconbon.2da absent from the demo) but a real
correctness fix for injected/retail tables.

Pins: equip-effects.test.js CON-regen test actor now sets isPC; new test asserts a
non-PC actor with CON 16 + a due modulo tick does NOT regenerate. Spec corrected:
equipment-effects.md CON-regen section (was mis-cited as InitStatsOnLoad / "every
RefreshEffects"). Verify: unit 1016 (957 disc-gated-off), GRB_TEST_DATA=1
1016/1016, biome baseline 12, build:web ok.

## 2026-11-13 — round 237: parity pass 3 — BG2 spell disruption (damage interrupts casting)

First law of pass 3 (combat). A casting actor hit for damage > 0 is ALWAYS
interrupted on BG2 — no concentration roll. Ported the full flag lifecycle:

- **Set on damage**: Actor::Damage calls GetHit inside `if (damage > 0)`
  (Actor.cpp:4489–4496); GetHit ends `if (CheckSpellDisruption(damage))
InterruptCasting = true` (:4135–4137). CheckSpellDisruption's BG2 branch is
  `if (!third) return true` (:4181) — the SIMPLE_DISRUPTION / EE concentr.2da /
  IWD2 concentration-skill limbs are dead on BG2. Port: damageActor sets
  `target.interruptCasting = true` when `dmg > 0 && target.currentSpell`
  (currentSpell ≠ null ≡ objects.LastSpellTarget set), before the TookDamage
  trigger.
- **Consume in the cast**: InterruptSpellcasting (GSUtils.cpp:2191–2205) aborts
  the cast and shows HCStrings::SpellDisrupted (party) / SpellFailed (non-party).
  Port: spellCorePass top checks owner.interruptCasting → displayStringCore +
  currentSpell = null + "done". Added HC.SpellDisrupted=6 / HC.SpellFailed=156
  (strrefs.h:28/178, ordinal = line − 22).
- **Reset each tick**: Scriptable::Update tail `InterruptCasting = false`
  (Scriptable.cpp:184). Port: Scriptable.interruptCasting reset in update().

ConcentrationCheck (Actor.cpp:11582, the melee-proximity check) is `!third →
true` on BG2 — a no-op, not ported. Scope: applies to casts with a casting window
(SpellCore countdown); instant spellbook casts have no window (the separate
casting-time gap). Verbal constant + stance are presentation, unported.

New spec docs/engine/mechanics/magic/spell-disruption.md; 6 pins in spell-disruption.test.js;
gap-review P0 concentration/interrupt marked landed (BG2). Verify: unit 1022
(963 disc-gated-off), GRB_TEST_DATA=1 1022/1022, biome baseline, build:web ok.

## 2026-11-13 — round 238: parity pass 3 (cont.) — casting time honors mental speed + op 189

Script casts now compute casting time per Scriptable::SpellCast
(Scriptable.cpp:1346–1390) instead of the plain clamp:

- spellCastingTicks(header, instant, caster) subtracts signed IE_MENTALSPEED
  (:1371) — Slow's −2 lengthens the cast — and applies the CastingSpeedModifier
  cap (op 189 with Parameter2==2 caps at Parameter1, :1365–1370, a BGEE2 mechanic
  latent on classic BG2), then Clamp(0,10) × round_size/10. Both SpellCore call
  sites (continueCast + point-cast) pass owner; the no-caster helper path keeps
  the plain clamp (original test unchanged).
- Ported op 189 CastingSpeedModifier (0xbd, effects.ids:191): fx_castingspeed_modifier
  is STAT_MOD(IE_MENTALSPEED) = NewStat (EffectQueue.h:101), returns FX_APPLIED;
  the param2==2 cap is consumed in SpellCast, not the handler. New
  fxCastingSpeedModifier + OPCODE_CASTING_SPEED exported.

New spec docs/engine/mechanics/magic/casting-time.md; 7 pins in casting-time.test.js;
gap-review P0 casting-time moved to 🟡 (mental speed modeled for script casts;
spellbook castSpellNow still instant). Verify: unit 1029 (970 disc-gated-off),
GRB_TEST_DATA=1 1029/1029, biome baseline, build:web ok.

## 2026-11-13 — round 239: parity pass 3 (cont.) — State:Stun (op 45) + Cure:Stun (op 46)

First of the P1 crowd-control setter family. Ported fx_set_stun_state
(FXOpcodes.cpp:2397): dead/cutscene → NOT_APPLIED (:2402), else
STATE_SET(STATE_STUNNED) (:2424), FX_APPLIED. STATE_STUNNED is part of
STATE_STILL, so the existing isImmobile/immobileTarget machinery makes the
stunned actor immobile + auto-hit; it does NOT set STATE_HELPLESS, so scripts
still tick (matching upstream). IWD2/EE limbs (bloodrage/eye-fort/power-word-stun
param2==2/SS_AWAKE) dead on BG2; portrait icon presentation.

Cure:Stun (fx_cure_stun_state :2437): BASE_STATE_CURE + RemoveAllEffects(State:Stun
op45) + RemoveAllEffects(State:HoldNoIcon op109). The new fxCureStunState supersedes
the generic makeStateCure(STATE.STUNNED) registration: it base- AND modified-cures
(the port's makeStateCure immediate-cure convention) AND sweeps the source effects
so they cannot re-assert on refresh (the old generic cure left them queued). Added
OPCODE_STUN/OPCODE_CURE_STUN/OPCODE_HOLD_NO_ICON exports.

New spec docs/engine/mechanics/characters/conditions.md; 6 pins in stun-state.test.js; the
existing opcode-batch condition-cure test stays green. Verify: unit 1035 (976
disc-gated-off), GRB_TEST_DATA=1 1035/1035, biome baseline, build:web ok.

## 2026-11-13 — round 240: parity pass 3 (cont.) — State:Hold (op 175/185) + Cure:Hold (op 162) + match_ids

Second P1 crowd-control setter. Ported fx_hold_creature (FXOpcodes.cpp:5346):
dead -> NOT_APPLIED (:5351), match_ids IDS gate, STAT_SET(IE_HELD,1), FX_APPLIED.
IE_HELD feeds isImmobile (Actor.cpp:6667) — held actor immobile + auto-hit; like
Stun it does not set STATE_HELPLESS, so scripts still tick. IWD2 FreeAction/
BloodRage/Aegis spell-state gates dead on BG2; SS_HELD + portrait icon unported/
presentation. Both op 175 (State:Hold) and op 185 (State:Hold2) run it.

Ported EffectQueue::match_ids (EffectQueue.cpp:180-241) as exported matchIds:
value 0 = no restriction; table 0-9 = faction/team/EA/general/race/class/specific/
gender/alignment(two 4-bit bands)/classmask. Deviations: class(5)/classmask(9)
need GetActiveClass/GetClassMask (unported) -> no match; GEN_DEAD PST hack dead on
BG2; EA uses the port's Allegiance equality convention.

Cure:Hold (fx_cure_hold_state :5124) removes the hold EFFECTS (op175 + op109), not
a state bit — IE_HELD clears on the next refresh. Upstream quirk kept: it does NOT
remove State:Hold2 (op185, :5127). This supersedes the generic makeStateCure(HELPLESS)
registration for op 162 (which cleared a state bit Hold never sets); the existing
opcode-batch condition-cure test stays green (its trailing refresh resets
Base->Modified). Added OPCODE_HOLD/OPCODE_HOLD2/OPCODE_CURE_HOLD + matchIds exports.

condition-states.md spec extended (Hold + match_ids + Cure:Hold); 7 pins in
hold-state.test.js. Verify: unit 1042 (983 disc-gated-off), GRB_TEST_DATA=1
1042/1042, biome baseline, build:web ok.

## 2026-11-13 — round 241: parity pass 3 (cont.) — State:Panic / fear (op 24) + flee movement

Third P1 crowd-control setter. Ported fx_set_panic_state (FXOpcodes.cpp:1868):
STATE_PANIC (base for INSTANT_PERMANENT, modified otherwise, :1884-1888) + flee —
RunAwayFromNoInterrupt from the caster when present, else RandomWalk — re-queued
every round (FirstApply || Ticks % round_size, :1892). fx._panicArmed marker stands
in for fx.FirstApply (unported); the flee is queued via queueActions (upstream
AddActionInFront) after releasing the current panic-marked (int2==1) action; party
deselect + panic verbal are presentation. IWD2 bloodrage / EE eye-mind dead on BG2.
Cure:Panic (op 161) already ported (makeStateCure).

Ported the flee movement chain scoped: RunAwayFrom/RunAwayFromNoInterrupt actions
(Actions.cpp:1598/1608 → RunAwayFromCore GSUtils.cpp:2617) + Movable::runAwayFrom
(Movable.cpp:849 → Map::RunAway Map.cpp:2686 → CalculateRunAwayPoint
PathFinder.cpp:137). runAwayFrom normalizes the away-vector by stepTime/speed,
extends up to maxDistance tile-diagonals checking TERRAIN passability
(allowActors:true — upstream reads tileProps, not actor stamps; the actor's own
searchmap stamp must not block its flee), random rotation when blocked (16-try
corner-backoff), then walkTo. maxDistance = int0 × stepTime/speed. Deviations:
async ScheduleFindPath → sync walkTo; NoInterrupt/LeaveArea flags + LeaveArea morale
reset unported; action holds while walking, releases on arrival.

condition-states.md spec extended (Fear + flee movement); 6 pins in
panic-state.test.js; added OPCODE_PANIC export. Verify: unit 1048 (989
disc-gated-off), GRB_TEST_DATA=1 1048/1048, biome baseline, build:web ok.

## 2026-11-13 — round 242: parity pass 3 (cont.) — State:Feeblemind (op 76) + Cure:Feeblemind (op 77)

Fourth P1 crowd-control setter. Ported fx_set_feebleminded_state
(FXOpcodes.cpp:3126): STATE_SET(STATE_FEEBLE) + STAT_SET(IE_INT, 3) (:3129-3130),
always FX_APPLIED (:3136) — the effect stays queued and re-asserts INT=3 each
refresh because the INT write is "irrevocable" while it lives (:3133). EE portrait
icon presentation. Port: stateSet(STATE.FEEBLE) + newStat(INT, 3, ABSOLUTE).

Cure:Feeblemind (fx_cure_feebleminded_state :3141): BASE_STATE_CURE +
RemoveAllEffects(op76). Port fxCureFeeblemindedState base+modified cures (the
makeStateCure immediate-cure convention) + removeAllEffectsByOpcode(76); removing
the source effect lets STATE_FEEBLE and the INT=3 write revert on the next refresh.
Supersedes the generic makeStateCure(STATE.FEEBLE) registration (which cleared the
bit but left the effect queued to re-assert INT=3). Added OPCODE_FEEBLEMIND /
OPCODE_CURE_FEEBLEMIND exports.

condition-states.md spec extended (Feeblemind + Cure); 4 pins in
feeblemind-state.test.js. Verify: unit 1052 (993 disc-gated-off),
GRB_TEST_DATA=1 1052/1052, biome baseline, build:web ok.

## 2026-11-13 — round 243: parity pass 3 (cont.) — Overlay:Web (op 157); P1 crowd-control setters complete

Fifth and final P1 crowd-control setter. Ported fx_set_web_state
(FXOpcodes.cpp:5051): STAT_SET_PCF(IE_WEB,1) + STAT_SET(IE_HELD,1) +
STATE_SET(STATE_HELPLESS) (:5058-5060), FX_APPLIED. Web is the one setter that also
sets STATE_HELPLESS, so the entangled target skips scripts (Map.cpp:509) as well as
being immobile (IE_HELD feeds isImmobile). IWD2 FreeAction/Aegis gates + SS_WEB
dead/unported on BG2; the IE_WEB PCF (web overlay) is presentation. Added STAT.WEB=67
(ie_stats.h:289) + OPCODE_WEB export. No dedicated cure opcode — the effect expires
by duration (FreeAction op163 = fx_cure_slow_state :5140 only clears movement
modifiers, not web).

With Web landed, all five P1 crowd-control setters are ported: Stun (45/46, r239),
Hold (175/185/162 + match_ids, r240), Panic/fear (24 + flee movement, r241),
Feeblemind (76/77, r242), Web (157, r243). condition-states.md spec extended; 5 pins
in web-state.test.js. Verify: unit 1057 (998 disc-gated-off), GRB_TEST_DATA=1
1057/1057, biome baseline, build:web ok.

## 2026-11-13 — round 244: dig — globe overlays deferred pending the IMMUNITY absorption gate

Investigated the P1 "shield/globes" gap (Overlay:MinorGlobe op 155,
Overlay:ShieldGlobe op 156) and found a prerequisite that blocks a safe port:

- fx_set_minorglobe_state (FXOpcodes.cpp:5027) does STAT_BIT_OR_PCF(IE_MINORGLOBE, 1)
  — sets bit 0 (the globe marker); the resisted levels live in the higher bits.
  fx_set_shieldglobe_state (:5040) does STAT_SET_PCF(IE_SHIELDGLOBE, 1); IE_SHIELDGLOBE
  has NO consumer in the C++ (a pure marker / presentation).
- Upstream op 102 Protection:SpellLevel (fx_protection_spelllevel :3571) sets BOTH
  IE_MINORGLOBE (1 << level) AND IE_IMMUNITY (IMM_LEVEL). The actual spell absorption
  is gated by the IMMUNITY stat, NOT by reading the MINORGLOBE bitmask.
- The port's absorption check (spells.js applySpellEffects) reads MINORGLOBE directly
  (`globe & (1 << spellLevel)`) — a simplification that works for op 102's level bits.
  Porting op 155's bit 0 on top of that check would mis-protect level-0 spells.

Decision: defer the globe overlays until the IMMUNITY (IMM_LEVEL) absorption gate is
ported faithfully; recorded in gameplay-gap-review.md P1 table. No behavior change
this round (docs only). The five P1 crowd-control setters remain complete (r239-243).

## 2026-11-13 — round 245: op 102 aligned to the effect-queue gate; globe overlays (op 155/156) landed

Resolved the round-244 globe-overlay blocker. The port's immunity family
(op 101/201/204/205/206/223/226/259) consistently uses the effect-queue check_type
approach with IE_IMMUNITY treated as presentation; op 102 Protection:SpellLevel was
the lone exception, writing the IE_MINORGLOBE bitmask that applySpellEffects read
directly. That bitmask read is what would have let the op-155 globe marker (bit 0)
mis-protect level-0 spells.

- **op 102 alignment**: fxProtectionSpellLevel now returns FX_APPLIED and keeps the
  record live (Parameter1 = protected level); the applySpellEffects absorption gate
  reads it via the new EffectQueue.hasOpcodeWithParam1(102, spellLevel) instead of
  the MINORGLOBE bitmask. Matches upstream FX_APPLIED (fx_protection_spelllevel
  :3571-3582 sets MINORGLOBE + IMMUNITY, both presentation in the port's approach).
- **Globe overlays ported**: fx_set_minorglobe_state (op 155, FXOpcodes.cpp:5027)
  sets the MINORGLOBE bit-0 marker (STAT_BIT_OR_PCF), fx_set_shieldglobe_state
  (op 156, :5040) sets SHIELDGLOBE (no C++ consumer — pure marker). Both vanish on
  death, FX_APPLIED. Added STAT.SHIELDGLOBE=65 (ie_stats.h:287), OPCODE_MINOR_GLOBE/
  OPCODE_SHIELD_GLOBE exports. The markers are now presentation-only (the absorption
  reads the live op-102 records), so bit 0 cannot mis-protect level 0.

spell-protection.test.js updated (asserts the live op-102 record, not the bitmask);
5 pins in globe-overlay.test.js incl. the level-0 mis-protection regression. Verify:
unit 1062 (1003 disc-gated-off), GRB_TEST_DATA=1 1062/1062, biome baseline, build:web ok.

## 2026-11-13 — round 246: LoreModifier (op 21) — identify/lore P1

Ported fx_lore_modifier (FXOpcodes.cpp:1804, effects.ids:23 `0x15`):
NewBase/NewStat(IE_LORE, Parameter1, Parameter2) by timing mode, FX_PERMANENT —
same shape as the main-ability *Modifier family. The Parameter2==2 special case is
"guaranteed identification", rewritten to absolute 100 (:1810-1813). Added
OPCODE_LORE export; 5 pins in lore-modifier.test.js (additive/absolute/mode-2/
permanent-base/bare-actor). Identify (op 149) remains deferred — it sets
IE_IDENTIFYMODE + fires the EF_IDENTIFY GUI event (host-side). Verify: unit 1067
(1008 disc-gated-off), GRB_TEST_DATA=1 1067/1067, biome baseline, build:web ok.

## 2026-11-13 — round 247: MagicResistanceModifier (op 166) — magic-resistance loop closed

Ported fx_magic_resistance_modifier (FXOpcodes.cpp:5169, effects.ids:168 `0xa6`):
STAT_MOD(IE_RESISTMAGIC) (:5180), FX_APPLIED (:5181) — always the Modified stack (no
saved base variant, like op 31). The IWD2 Diamond Soul monk branch (RULES_3ED,
:5176-5178) is dead on BG2. This closes the magic-resistance loop: the
CheckMagicResistance gate (rounds 216-231) already rolled against STAT.RESISTMAGIC,
but nothing wrote it — op 166 is its writer. Added OPCODE_MAGIC_RESISTANCE export;
STAT.RESISTMAGIC comment updated (was "unported"); 4 pins in
magic-resistance-modifier.test.js. The physical/elemental resistance family
(op 27-30/84-89) was already covered by RESISTANCE_OPCODES. Verify: unit 1071
(1012 disc-gated-off), GRB_TEST_DATA=1 1071/1071, biome baseline, build:web ok.

## 2026-11-13 — round 248: Protection:Projectile (op 83) — projectile immunity

Ported fx_protection_from_projectile (FXOpcodes.cpp:3317, effects.ids:85 `0x53`):
the record stays live (FX_APPLIED, Parameter2 = the PRO index it blocks); the block
is the check_type gate EffectQueue.cpp:806 HasEffectWithParam(op83, fx.Projectile).
Dig: the IMM_PROJECTILE stat bit (EffectQueue.h:63) is SET by the handler but never
read anywhere in the tree — the real gate reads the live op-83 record, consistent
with the port's immunity-family effect-queue approach (IE_IMMUNITY presentation).

- applySpellEffects gains the projectile gate: `opts.projectile` (the PRO index,
  fx.Projectile = pro, Spell.cpp:281) matched against a live op-83 record's
  Parameter2. Self-target effects carry projectile 0 and are delivered at cast end,
  so they never ride the gate.
- Both projectile onImpact payload wirings (target-cast + point-cast) now pass
  `projectile: header.projectileAnimation`.
- Added OPCODE_PROTECTION_PROJECTILE export; 4 pins in protection-projectile.test.js
  (live record / blocked payload / other-PRO lands / cast-end not blocked).

Protection:Weapons (120, FirstApply + enchantment/material switch) and
Protection:Creature (100, fx_generic_effect) remain. Verify: unit 1075 (1016
disc-gated-off), GRB_TEST_DATA=1 1075/1075, biome baseline, build:web ok.

## 2026-11-13 — round 249: dig — Protection:Creature (op 100) consumer located, port deferred

Investigated Protection:Creature (op 100, effects.ids:102 `0x64`). It is registered
to fx_generic_effect (FXOpcodes.cpp:3558) — a no-op marker returning FX_APPLIED
("generic effects are handled in individually most appropriate places"). The real
consumer is the GameScript object-matching filter, Matching.cpp:125-137: when a
target carries a live op-100 record, the source's seven IDS stats
(EA/GENERAL/RACE/CLASS/SPECIFIC/SEX/ALIGNMENT) are matched against the record's
Parameter1 (stat value) + Parameter2 (IDS-type index i+2); a match makes the target
un-matchable (the protected creature cannot be targeted by that source). There is
no IMM_CREATURE stat bit — consistent with the EffectQueue.h:62 note that normal
immunities are checked against the opcode/record directly, ignoring IE_IMMUNITY.

Decision: defer the port. The consumer lives in the object-matching predicate
(visual-range + LOS + IDS filter), which in the port is the resolveObject /
nearest / #isVisibleEnemyOf chain (game.js) — a complex integration, not a drop-in
handler. Recorded here so the next session can wire the op-100 record check into
the matching filter without re-digging. No behavior change this round (docs only).

## 2026-11-13 — round 250: Protection:Creature (op 100) — creature-targeting immunity

Resolved the round-249 deferral. Ported Protection:Creature (op 100, effects.ids:102
`0x64`): fx_generic_effect (FXOpcodes.cpp:3558) is a no-op marker (FX_APPLIED); the
record stays live and the block is the object-matching filter Matching.cpp:125-137
(DoObjectChecks). Ported as Game.isProtectedFromCreature(target, source): the
source's seven IDS stats (EA/GENERAL/RACE/CLASS/SPECIFIC/SEX/ALIGNMENT) are matched
against the live op-100 record's Parameter1 (value) + Parameter2 (IDS index i+2) via
hasOpcodeWithParamPair (param1=0 wildcard, faithful to EffectQueue.cpp
HasOpcodeWithParamPair). EA reads actor.allegiance; CLASS approximates
GetActiveClass. Added STAT.CLASS=232 / STAT.EA=234.

Wired into the two matching paths: seeCore (See/Detect, script-triggers.js) returns
0 for a protected target; the nearest candidate filter (Nearest/NearestEnemyOf,
game.js) excludes protected candidates. Added OPCODE_PROTECTION_CREATURE export; 5
pins in protection-creature.test.js (live record / EA match / RACE match / no-match
/ Nearest skips protected). Protection:Weapons (120) remains. Verify: unit 1080
(1021 disc-gated-off), GRB_TEST_DATA=1 1080/1080, biome baseline, build:web ok.

## 2026-11-13 — round 251: dig — Protection:Weapons (op 120) mechanic mapped, port deferred

Mapped Protection:Weapons (op 120, effects.ids:122 `0x78`), the last of the
protection family. Handler fx_immune_to_weapon (FXOpcodes.cpp:3922,
EFFECT_NO_ACTOR | EFFECT_REINIT_ON_LOAD): on FirstApply it decodes Parameter2 into
(level, mask, value) — 0=enchantment threshold, 1/2=magical/non-magical,
3/4=silver/non-silver, 5=non-magical non-silver, 6/7=two-handed/not,
8/9=cursed/non-cursed, 10/11=cold-iron/non, 12/13=custom mask/value from
Parameter1 — and stores them back as Parameter1=level, Parameter3=mask,
Parameter4=value; FX_APPLIED (record stays live).

Consumer EffectQueue::WeaponImmunity (EffectQueue.cpp:1988): for each live op-120
record, magic=Parameter1, mask=Parameter3, value=Parameter4; the weapon is blocked
when the enchantment passes the threshold (magic==0 blocks only enchantment 0;
magic>0 blocks enchantment<=magic) AND (weapontype & mask)==value. Called from
Actor::ModifyWeaponDamage (Actor.cpp:9621) with AdjustEnchantment(this,target,wi)
and wi.itemflags.

Decision: defer the port. The consumer needs the weapon enchantment + item-flags
model (AdjustEnchantment / ModifyWeaponDamage / wi.itemflags), which the port's
combat.js does not yet have — a prerequisite subsystem, not a drop-in handler.
Recorded here so the next session can port the weapon-enchantment model and then
wire WeaponImmunity without re-digging. No behavior change this round (docs only).

## 2026-11-13 — round 252: weapon enchantment / item-flags model + Protection:Weapons (op 120)

Resolved the round-251 deferral by porting the prerequisite weapon-enchantment model
and then Protection:Weapons, completing the protection family. New spec
docs/engine/mechanics/combat/weapon-immunity.md.

- **Core parser**: ITM enchantment @0x60 (ITMImporter.cpp:182) now parsed (was
  skipped); added to the Itm typedef.
- **Weapon model**: combat.js weaponInfoFromHeader(header, resRef, itm) carries
  enchantment (Inventory.cpp:1506) + itemflags = ITM flags <<8 (Interface.cpp:3336,
  IE_INV_ITEM_* space — bit values differ from IE_ITEM_* by 256). Added IE_INV_ITEM
  constants. Both the boot path (area-boot.js) and the web equip projection
  (main.js syncEquippedWeapon + itemFor cache enchantment) pass the general header.
- **op 120**: fxImmuneToWeapon (FXOpcodes.cpp:3922) decodes Parameter2 into
  (level,mask,value) stored as Parameter1/3/4 on FirstApply (port uses a
  _weaponDecoded record marker); FX_APPLIED. Added OPCODE_PROTECTION_WEAPONS export.
- **The block**: combat.js weaponImmunity (EffectQueue.cpp:1988) — enchantment
  threshold + (itemflags & mask)==value; wired into the melee damage path
  (Actor.cpp:9621/9671, damage=0 when immune). AdjustEnchantment (op 217/190)
  unported — base enchantment used (documented deviation).

8 pins in protection-weapons.test.js; the P09 full-shape pin updated to pass the
itm and assert enchantment/itemflags (SW1H01 disc: enchantment 0, flags 0x2c →
itemflags 0x2c00). Verify: unit 1088 (1029 disc-gated-off), GRB_TEST_DATA=1
1088/1088, biome baseline, build:web ok.

## 2026-11-13 — round 253: doc-integrity repair (gap-review / implementation-plan / manifest)

Audit found that several round-244→252 doc updates had SILENTLY FAILED, leaving the
living docs out of sync with the (correct, tested) code:

- **gap-review P1 table**: the `.replace()` edits for the globe-overlay (r245),
  identify/lore (r246), resistance (r247) and protection (r248/250/252) rows never
  matched — the table is biome-padded, so the minimally-spaced search strings missed.
  Rewrote the stale rows by line-prefix match: globe overlays landed r245, resistance
  family (27-31/84-89/166), protection family complete (83/100/120), identify/lore
  149/21 (LoreModifier r246, Identify deferred).
- **implementation-plan §0 round pin**: stuck at round 243 (the r244 docs round never
  bumped it, so every later `.replace("round N-1 → N")` missed). Fixed to round 253.
- **port-manifest.json**: the `.find(e => e.target.includes(mod))` substring match hit
  compound-target entries (combat.js→onCombatEvent, area-boot→paperdoll, game.js→
  thieving, itm.js→effect-record), appending notes and overwriting their rounds.
  Restored the manifest from round 243 (04a53c9, 74 clean entries) and added six
  dedicated, accurately-cited entries for rounds 245/246/247/248/250/252 (80 total).

Lesson recorded: edit formatted docs by exact/line-prefix match (or the edit tool),
never fragile substring `.replace()`/`.includes()` against biome-padded tables or
compound manifest targets; verify the edit landed (grep) in the same round. No code
change; tests unchanged (unit 1088, disc 1088/1088).

## 2026-11-13 — round 254: Cure:Death (op 32) — Raise Dead / Resurrect

Ported the resurrection opcode. Dig: the gap-review's "57/58 raise dead" numbers were
wrong (0x39=Alignment:Change, 0x3a=DispelEffects); the real opcode is Cure:Death
0x20=32 (fx_cure_dead_state, FXOpcodes.cpp:2128, EFFECT_TAMING). "True seeing" has no
separate opcode — it is a spell bundling op 193 see-invisible (already ported).

- combat.js resurrectActor (Actor::Resurrect, Actor.cpp:5455): gate on IF_REALLYDIED
  (the port's STATE_DEAD substitute), clear the death flags + STATE_DEAD bit, HP=1
  (:5471 — Raise Dead leaves 1; a Resurrect spell sets max in a separate effect),
  stop, reposition via teleportActor when destPoint non-zero. Deviations: the
  IF_FROMGAME/ACTIVE/VISIBLE shuffle, GEN_HUMANOID reset, morale=10, IE_ANI_EMERGE
  stance (presentation), HAS_KAPUTZ death-variable (IWD2) unported.
- spells.js fxCureDeadState (op 32): if dead, resurrectActor(target, fx.position);
  FX_NOT_APPLIED. The inter-area MoveBetweenAreasCore limb of the upstream Resurrect
  helper (:950) is unported (same-area only). Added OPCODE_CURE_DEATH + resurrectActor
  exports; 6 pins in raise-dead.test.js.

gap-review raise-dead row corrected to op 32 (landed) and true-seeing row noted as
op 193 bundle; manifest dedicated round-254 entry; implementation-plan pin 254.
Verify: unit 1094 (1035 disc-gated-off), GRB_TEST_DATA=1 1094/1094, biome baseline,
build:web ok.

## 2026-11-13 — round 255: dig — Spell:Cast / Spell:Learn / Spell:CastPoint mapped, port deferred

Mapped the "cast spell at point/creature" P1 gap. The gap-review's "146/147" label was
imprecise; the real opcodes (bg2/effects.ids:148-150):

- **Spell:Cast = 0x92 = 146** (fx_cast_spell, FXOpcodes.cpp:4741, EFFECT_NO_ACTOR).
- **Spell:Learn = 0x93 = 147** (fx_learn_spell, :4787).
- **Spell:CastPoint = 0x94 = 148** (fx_cast_spell_point, :4799).

fx_cast_spell: if the owner is an actor and !ValidTarget(GA_NO_DEAD) → FX_NOT_APPLIED
(prevents e.g. True Sight continuing after death). Parameter2==0 (or a non-actor target
at fx.Pos): queue a `ForceSpellRES("<Resource>",[-1],<Parameter1>)` action via
GenerateActionDirect + AddActionInFront + ImmediateEvent (no deplete, no interrupt,
caster-or-provided level). Parameter2==1: DirectlyCastSpell(target, Resource,
CasterLevel, instant, no-interrupt); Parameter2==2 (EE): same at Parameter1 level.
Returns FX_NOT_APPLIED. fx_learn_spell: LearnSpell(Resource, Parameter1 ^ LS_STATS).
fx_cast_spell_point: ForceSpellPointRES / DirectlyCastSpellPoint at fx.Pos.

The port ALREADY has the ForceSpell / ReallyForceSpell / ForceSpellPoint actions
(spellCoreAction / spellPointCoreAction, script-actions.js:1222-1239). Decision: defer
the opcode port — the handler must trigger a cast from INSIDE an effect handler, which
upstream does via the action queue (AddActionInFront + ImmediateEvent) or
DirectlyCastSpell; the port's castSpellNow is async (spellLoader) while effect handlers
are sync, so it needs an action-queue bridge (queue a ForceSpell action on the owner)
or a sync cast path — a complex integration, not a drop-in handler. Recorded so the
next session can wire op 146/148 to the existing ForceSpell actions without re-digging.
No behavior change this round (docs only).

## 2026-11-13 — round 256: Spell:Cast (op 146) via the ForceSpell action bridge + name-dispatch case fix

Ported Spell:Cast (op 146, fx_cast_spell FXOpcodes.cpp:4741, EFFECT_NO_ACTOR), resolving
the round-255 deferral. The effect handler is sync while the spellLoader is async, so
the cast rides the SpellCore action system: fxCastSpell queues the existing ForceSpell
(Parameter2==0, no deplete/interrupt) / ReallyForceSpell (==1 at fx.casterLevel, ==2 EE
at Parameter1, both SC_INSTANT) actions on the caster. The target rides objects as its
globalId (resolveObject has no raw-actor passthrough; GAMEID_MIN=1000, addActor assigns
from there). level 0 → caster.level. Dead caster / empty resource → FX_NOT_APPLIED, no
action. The non-actor-target limb (container/door/infopoint at fx.Pos) is unported.
Added OPCODE_SPELL_CAST export; 4 pins in spell-cast-opcode.test.js.

**Latent bug fixed (exposed by op 146):** name-based action dispatch was case-broken —
script-actions.js:101 registers actionsByName with name.toLowerCase() keys, but
scriptable.js handlerFor looked up actionsByName.get(action.name) with the raw case, so
a mixed-case {name:"ReallyForceSpell"} never resolved ("no handler … action dropped").
The panic tests only asserted the queue, not execution, so it lay hidden. handlerFor now
lowercases the name (matching the registration and the trigger lookup, script-actions.js:137).

gap-review Spell:Cast row updated (op 146 landed, 147 Learn / 148 CastPoint remain);
manifest dedicated round-256 entries; implementation-plan pin 256. Verify: unit 1098
(1039 disc-gated-off), GRB_TEST_DATA=1 1098/1098, biome baseline, build:web ok.

## 2026-11-13 — round 257: Spell:CastPoint (op 148) via the ForceSpellPoint action bridge

Ported Spell:CastPoint (op 148, fx_cast_spell_point FXOpcodes.cpp:4799), the point-target
twin of Spell:Cast (round 256). fxCastSpellPoint queues ForceSpellPoint (Parameter2==0) /
ReallyForceSpellPoint (==1 at fx.casterLevel, ==2 at Parameter1, both instant) on the
caster; the point rides action.x/y. Registered ReallyForceSpellPoint
(spellPointCoreAction(NOINTERRUPT|SETLEVEL|INSTANT), the upstream Actions.cpp:2751 wrapper).
Two upstream asymmetries kept verbatim: (1) NO dead-caster gate (unlike op 146);
(2) SpellPointCore's resref form reads the level from int1 (not int0). Also added
OPCODE_SPELL_CAST_POINT to applyEffect's fx.position-carrying condition (Spell.cpp:265–277)
so the cast destination reaches the handler. With no projectile server the payload follows
Projectile::Payload()'s caster-fallback (Projectile.cpp:436–441). Added
OPCODE_SPELL_CAST_POINT export; 3 pins in spell-cast-point-opcode.test.js. Spell:Learn
(op 147) remains. Verify: unit 1101 (1042 disc-gated-off), GRB_TEST_DATA=1 1101/1101,
biome baseline, build:web ok.

## 2026-11-13 — round 258: dig — Spell:Learn (op 147) / Actor::LearnSpell mapped, port deferred

Mapped Spell:Learn (op 147, fx_learn_spell FXOpcodes.cpp:4787): LearnSpell(fx.Resource,
fx.Parameter1 ^ LS_STATS), FX_NOT_APPLIED. Actor::LearnSpell (Actor.cpp:6405) is the
spellbook-learning subsystem:

- !(flags & LS_MEMO) && spellbook.HaveSpell(name,0) → LSR_KNOWN (innates may re-memorize).
- gamedata->GetSpell(name) null → LSR_INVALID.
- IE_SPL_INNATE → flags |= LS_MEMO (innates always memorized when gained).
- kit = GetStat(IE_KIT); if (flags & LS_STATS) && difficulty > Normal: learn-chance
  LuckyRoll(1,100,0), specialist mage ±15 (kit == 1<<(PrimaryType+5)), and
  roll > GetIntelligenceBonus(0, IE_INT) → LSR_FAILED.
- bookmask = GetBookMask() when -1; explev = spellbook.LearnSpell(spell, flags&LS_MEMO,
  bookmask, kit, level); !explev → LSR_INVALID.
- LS_LEARN → GotSpell/GotAbility/GotSong message; LS_ADDXP && !LS_NOXP →
  ShareXP(GetXPBonus(XP_LEARNSPELL, explev), SX_DIVIDE); return LSR_OK.
  LS flags (Spellbook.h:33-37): LS_ADDXP=1, LS_LEARN=2, LS_STATS=4, LS_MEMO=8, LS_NOXP=16.

Decision: defer the port. The port's spellbook is a simplified model (actor.spells =
known-resref array, cre.memorizedSpells); it lacks the INT learn-chance table
(GetIntelligenceBonus / intmod), Spellbook.LearnSpell (book types / levels / memorization),
and GetBookMask. Porting op 147 faithfully needs that subsystem first. Recorded in
mechanics/magic/spellbook-and-learning.md so the next session can build it without re-digging. No
behavior change this round (docs only).

## 2026-11-13 — round 259: dig — spellbook casting-window design mapped, port deferred

Mapped the P0 "casting window for instant spellbook casts" gap (gap-review §Spellcasting).
Current: castSpellNow (spells.js:2455) loads the SPL, applySpellEffects instantly, fires
onCastSpell, depleteMemorizedSpell, returns {ok,name}; the host's 3 callers
(main.js:792/843/5235) all .then() on {ok,name} to log "cast X" + pushSpells/draw. The
host drives sim.game.worldTick() via requestAnimationFrame (main.js:2316–2330).

The port ALREADY has the casting machinery for script casts: spellCoreAction (SpellCore
state machine, casting countdown + interruptCasting disruption, GSUtils.cpp:2197),
spellCastingTicks (round 238, Scriptable.cpp:1346–1390). The gap is routing spellbook
casts through it. Two designs (mechanics/magic/casting-window.md):

- A (initiation-return): castSpellNow queues a Spell action, returns {ok,name} at
  initiation; cast rides worldTick→processActions; deplete at start; host .then() logs
  at initiation (contract change: "cast X" before delivery).
- B (delivery-return): castSpellNow awaits the countdown, resolves on delivery —
  preserves the host .then() semantics, needs an async completion notification from the
  SpellCore delivery (a promise the cast resolves).

Decision: defer the port — it is a host-contract change (initiation vs delivery return)
plus deplete-timing move (castSpellNow currently depletes at delivery; upstream depletes
at cast start, HandleCastingStance Scriptable.cpp:1311, lost on disruption). Recorded the
full design so the next session can pick A/B and wire it without re-digging. No behavior
change this round (docs only).

## 2026-11-13 — round 260: dig — casting-window option-B implementation subtleties pinned

Refined the round-259 casting-window design with the concrete implementation details
read out of spellCoreAction / spellCorePass / continueCast, so the port can be wired
without re-digging:

- **Level**: the registered Spell wrapper is NO_DEAD|RANGE_CHECK|DEPLETE|AURA_CHECK (no
  SETLEVEL), so spellCoreAction computes level=0 (spells.js:2816). A spellbook cast must
  use the caster level → queue a SETLEVEL action (resref form reads level from int0) or
  add a caster-level fallback; do NOT reuse the plain Spell wrapper as-is.
- **Target**: resolveObject has no raw-actor passthrough → objects must carry
  target.globalId (as op 146 does).
- **Completion promise (option B)**: attach action._completion={resolve}; copy it onto the
  cast at makeCast (spells.js:2826 hot-cache / :2852 from-placeholder) AND onto the
  pending placeholder (:2831) so it survives the async-load phase.
- **Release points** that must resolve the promise: :2806 (target null), :2849 (load
  fail), :2875 (interruptCasting), :2880 (immobile), :2897 (target invisible),
  :2940 (spellCorePass delivery) and :3087 (continueCast delivery). Delivery resolves
  {ok:true,name}; the rest {ok:false,reason}. A releaseCast(owner,result) helper keeps
  script casts (no _completion) unaffected.
- **Deplete** moves from delivery to cast start (lost on disruption); onCastSpell already
  fires at delivery in castSpellEnd (:2354).
  Decision: still deferred — a host-contract change with 7 release points + level/target
  wiring; recorded so the next session implements it directly. No behavior change (docs only).

## 2026-11-13 — round 261: spellbook casting window LANDED (option B, host contract kept)

Implemented the P0 casting window for spellbook casts (the round-259/260 design, option
B). castSpellNow no longer delivers instantly: it depletes the memorized copy at cast
start (a disrupted cast stays lost, HandleCastingStance Scriptable.cpp:1311), queues the
new interruptible SpellbookCast action (spellCoreAction(SETLEVEL|NO_DEAD), caster level
from int0, target by globalId), and returns a promise that resolves on delivery — the
host's .then() {ok,name} contract is preserved (onCastSpell fires at delivery in
castSpellEnd). Headless callers without an action system keep instant delivery.

Wiring: releaseCast(owner,result) resolves cast._completion at every release point
(delivery → {ok:true,name}; target-null/load-fail/interrupt/immobile/invisible/
not-memorized/cannot-cast → {ok:false,reason}); script casts carry no _completion so they
are unaffected. The completion promise is threaded action._completion → cast at makeCast
(hot-cache + from-placeholder) and onto the pending placeholder so it survives the async
load. Registered SpellbookCast in script-actions.js.

Test gotcha pinned: castSpellNow awaits loader.load (a microtask), so a synchronous
processActions loop must first yield a macrotask (await setTimeout 0) or the action never
queues — the real host's rAF loop is async and unaffected. Updated the instant-delivery
pin to a casting-window pin + added headless-instant and disruption pins (3 total).
Verify: unit 1103 (1044 disc-gated-off), GRB_TEST_DATA=1 1103/1103, biome baseline,
build:web ok.

## 2026-11-13 — round 262: Identify (op 149) — identify-mode stat + host seam

Ported Identify (op 149, fx_identify FXOpcodes.cpp:4822): for a party-member target
(game.party.includes), BASE_SET(IE_IDENTIFYMODE, 1) and raise EF_IDENTIFY — fired as the
game.onIdentify({target}) host seam (the identify screen itself is host-side). Added
STAT.IDENTIFYMODE=61 (ie_stats.h:283) + OPCODE_IDENTIFY export; FX_NOT_APPLIED (instant).
3 pins in identify.test.js (party member sets mode + fires seam / non-party no-op /
instant no live record). The item-identification UI remains host-side (rule 5). Verify:
unit 1106 (1047 disc-gated-off), GRB_TEST_DATA=1 1106/1106, biome baseline, build:web ok.

## 2026-11-13 — round 263: Spell:Learn (op 147) + learnSpell — core spellbook learning landed

Ported Spell:Learn (op 147, fx_learn_spell FXOpcodes.cpp:4787): LearnSpell(Resource,
Parameter1 ^ LS_STATS). Added learnSpell (Actor.cpp:6405) + LS_* flags (Spellbook.h:33-37):
already-known + !LS_MEMO → no-op (LSR_KNOWN); the spell is read from the spellLoader hot
cache, else loaded async and learned on resolution; innates (spellType 4) always memorized
(:6417); LS_MEMO adds a usable memorized copy; invalid spell → no-op (LSR_INVALID).
LS_LEARN message + LS_ADDXP XP ride the game.onLearnSpell host seam. Added
OPCODE_SPELL_LEARN + learnSpell + LS_* exports; 7 pins in spell-learn.test.js.

Key simplification: the LS_STATS learn-chance roll (Actor.cpp:6425, GetIntelligenceBonus /
intmod) only fires at difficulty > Normal — the sim operates at Normal (spells.js
difficulty note) and intmod.2da is not on the demo, so the roll is skipped (documented
deviation). The full book-type/level/slot Spellbook model and GetBookMask remain unported
(the sim's actor.spells known-resref array + memorizedSpells is the operating model).
Verify: unit 1113 (1054 disc-gated-off), GRB_TEST_DATA=1 1113/1113, biome baseline,
build:web ok.

## 2026-11-13 — round 264: StateOverrideFlag / StateOverrideTime — HELPLESS-skip override landed

Ported the pass-1 StateOverrideTime gap (round 233). StateOverrideFlag (Actions.cpp:7691)
and StateOverrideTime (Actions.cpp:7696) set raw ints on the Game (registered beside the
BanterBlock actions). StateOverrideTime self-decrements per world tick (Game.cpp:1631–1632,
beside banterBlockTime); Flag never ticks. The map.js HELPLESS script-skip is now gated on
!stateOverrideFlag && !stateOverrideTime (Map.cpp:505), so an active override lets a
HELPLESS actor script. The Actor.cpp:840/4004 morale/charm gates are unported (the sim has
no morale-break / charm-override system) — documented deviation. 5 pins in
state-override.test.js. Verify: unit 1118 (1059 disc-gated-off), GRB_TEST_DATA=1 1118/1118,
biome baseline, build:web ok.

## 2026-11-13 — round 265: Effect FirstApply / SetPosition — first-apply flag + position carry landed

Ported the pass-2 Effect FirstApply/SetPosition gap (round 234). _applyStep (effects.js)
now sets fx.firstApply=1 on first apply and carries the target position
(fx.position = target.pos, EffectQueue.cpp:1141-1143), preserving a pre-set point-target
position; fx.firstApply is cleared after the handler (:1253). op 120 (Protection:Weapons)
now reads fx.firstApply for its decode-once gate instead of the private _weaponDecoded
marker (removed). 4 pins in effect-firstapply.test.js; protection-weapons 8/8 still green.
Verify: unit 1122 (1063 disc-gated-off), GRB_TEST_DATA=1 1122/1122, biome baseline,
build:web ok.

## 2026-11-13 — round 266: EFFECT_REINIT_ON_LOAD on save load — op120 decoded state rebuilt

Ported the pass-2 EFFECT_REINIT_ON_LOAD gap (round 234). The CRE effect record carries
only parameter1/2 (upstream CREImporter has no Parameter3/4 either — format-faithful), so
op120's decoded mask/value (Parameter3/4) are lost on save. Added REINIT_ON_LOAD set
{120,186,215} (EffectQueue.h:150 flag) + EffectQueue.reinitOnLoad (EffectQueue.cpp:431-444
ApplyAllEffects): re-runs the handler with firstApply=1 for REINIT opcodes on load,
rebuilding the decoded state; probability/resistance gates are not re-rolled. Wired into
restoreActorCreState after the effect re-queue. Only op120 is ported (186/215 presentation).
3 pins in effect-reinit.test.js. Verify: unit 1125 (1066 disc-gated-off),
GRB_TEST_DATA=1 1125/1125, biome baseline, build:web ok.

## 2026-11-13 — round 267: targetless EFFECT_NO_ACTOR gate + opcode-numbering dig

Ported the pass-2 targetless EFFECT_NO_ACTOR gate (EffectQueue.cpp:1235-1238): _applyStep
now returns FX_NOT_APPLIED when target is null and the opcode lacks EFFECT_NO_ACTOR.
Added the NO_ACTOR set (effects.js) + export; 4 pins in effect-noactor.test.js; the
firstApply refresh pin now gives its queue a non-null owner (the gate correctly skips a
targetless refresh of a non-NO_ACTOR opcode).

DIG (rule 10) — how GemRB numbers opcodes: the FXOpcodes.cpp effectnames[] table is
ALPHABETICAL (sorted by RegisterOpcodes for bsearch) and every EffectDesc.opcode is -1 in
source; the index is NOT the opcode number. Globals::Init (EffectQueue.cpp:65-106) loads
the "effects" symbol table (LoadSymbol("effects") = effects.ids, HEX opcode → name) and
for each i sets Opcodes[i]=_FindEffect(name); poi->opcode=i. So the authoritative
opcode→name map is gemrb/unhardcoded/bg2/effects.ids (0xc=Damage, 0x78=Protection:Weapons,
0x92=Spell:Cast). The BG2 NO_ACTOR set resolved by cross-referencing the EffectDesc
EFFECT_NO_ACTOR flags with bg2/effects.ids: {67,117,120,125,127,146,152,168,174,177,180,
253,254,265,269,273,298,304,320}. Crash/AlterAnimation/Unknown are not BG2 opcodes
(op0 in BG2 is ACVsDamageTypeModifier, not Crash). opcode_params.h holds only parameter
constants (RPD__), not opcode numbers. Verify: unit 1129 (1070 disc-gated-off),
GRB_TEST_DATA=1 1129/1129, biome baseline, build:web ok.

## 2026-11-13 — round 268: State:Charmed (op 5) — sixth crowd-control setter landed

Ported State:Charmed (op 5, fx_set_charmed_state FXOpcodes.cpp:1141), completing the
crowd-control setter family (Stun/Hold/Panic/Feeblemind/Web + Charm). The target's EA
flips to the caster's side for the duration: Parameter1 is a GENERAL race gate;
Parameter2 selects the flavor (0/1 charmed neutral/hostile, 2/3 dire, 4 domination,
5 thrall; 1000+ no-message twins). FirstApply clears the target's actions (stop()) and
records caster-enemy / player-charmed in DiceThrown/DiceSides (read back on refresh);
only the newest charm applies (new EffectQueue.countEffects/getEffectOrder,
EffectQueue.cpp:2229). EA: playercharmed → CHARMEDPC(254)/CHARMED(6) by caster-enemy;
else ENEMY/CHARMED. Thrall sets EA_ENEMY + IE_THRULLCHARM, no STATE_CHARMED.

New infra: STATE.CHARMED=0x2000, EA.CHARMEDPC=254 (ie_stats.h:40 EVILBYCHARM),
STAT.THULLCHARM=149, EffectQueue.countEffects/getEffectOrder. EA model: IE_EA via setStat
(resetStats restores on expiry); actor.allegiance (the sim's EA store) is flipped too and
restored on the expiry pass from fx._charmEA. Deviations: IWD2 SS_BLOODRAGE/PROTFROMEVIL/
SevenEyes gates + SS_DOMINATION spell-state unported (no spell-state system); charm message
host-side; allegiance restoration on cure-removal (tombstone without an expiry handler
pass) is a follow-up. 7 pins in charm-state.test.js. Verify: unit 1136 (1077 disc-gated-off),
GRB_TEST_DATA=1 1136/1136, biome baseline, build:web ok.

## 2026-11-13 — round 269: Charm snap-out (Actor.cpp:2781-2799) landed

Ported the charm snap-out (the attackedby-trigger limb): a charmed actor hurt by its
charmer snaps out. EA_CHARMED hit by a good attacker (EA<=GOODCUTOFF) reverts to ENEMY;
EA_CHARMEDPC hit by an evil attacker (EA>=EVILCUTOFF) reverts to PC. Only the plain charm
effect (Parameter2 1 or 1001) is removed — dire charm (2/3/1002/1003) stays. New
charmSnapOut(target,hitter) in spells.js, called from damageActor when dmg>0. Deviation:
upstream reads objects.LastAttacker in the RefreshEffects trigger loop (objects struct
unported); the sim runs it from damageActor with the hitter (the attack source). Removing
the charm fx tombstones it, so the r268 expiry-pass allegiance restore does not fire and
the reverted EA sticks. 5 pins in charm-snapout.test.js. Verify: unit 1141 (1082
disc-gated-off), GRB_TEST_DATA=1 1141/1141, biome baseline, build:web ok.

## 2026-11-13 — round 270: DelMap CanFree() guard (Map.cpp:2607) landed

Ported the map-eviction CanFree guard (round-233 gap). AreaMap.canFree(game) returns
false when any actor is IsInExtendedParty (Actor.cpp:11353: IE_EA <= EA_FAMILIAR(3) ||
InParty), has IF_USEEXIT (0x1000, Scriptable.h:74), or MC_LIMBO_CREATURE (0x4000,
ie_stats.h:192). #evict now only removes non-current CanFree maps (a guarded map stays
loaded over the limit, matching upstream). New constants: IF_USEEXIT, MC_LIMBO_CREATURE,
EA.FAMILIAR. Deviations: the AF_CHASE-action-targeting-a-PC and cutscene-runner limbs are
unported (no action flags / CurrentActionTarget / cutscene runner); INISpawn.ExitSpawn
still stands in via saveHook. Test gotcha pinned: currentMap is the LAST maps entry
(addMap's setter pushes each new map to the tail), so an eviction test must add the
CanFree victim before the final current map. 6 pins in map-canfree.test.js. Verify:
unit 1147 (1088 disc-gated-off), GRB_TEST_DATA=1 1147/1147, biome baseline, build:web ok.

## 2026-11-13 — round 271: ForceSurgeModifier (op 280) / WildSurgeModifier (op 281) landed

Ported the wild-magic surge stat modifiers (the "spell failure / wild magic" gap's
modifier limb). ForceSurgeModifier (op 280, fx_force_surge_modifier FXOpcodes.cpp:7587):
STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE) — the _VAR macro (EffectQueue.h:102) swaps
value/mode, so NewStat(IE_FORCESURGE, MOD_ABSOLUTE, Parameter2): the value is the
MOD_ABSOLUTE constant (1) and Parameter2 is the mod type (quirk ported verbatim).
WildSurgeModifier (op 281, :7595): STAT_MOD(IE_SURGEMOD) = NewStat(stat, Parameter1,
Parameter2). Both FX_APPLIED. New STAT.FORCESURGE=153 / SURGEMOD=154 (ie_stats.h:419-420).
The stats feed the wild-magic surge check; the surge mechanic itself (surge tables /
random effects) remains unported. 5 pins in surge-modifier.test.js. Verify: unit 1152
(1093 disc-gated-off), GRB_TEST_DATA=1 1152/1152, biome baseline, build:web ok.

## 2026-11-13 — round 272: AdvanceTime >= 1h rest fast-forward heal (Game.cpp:1459-1476) landed

Ported the AdvanceTime >= hour_size healing limb (the applyConRegen comment's documented
"rest fast-forward consumer" gap). advanceTime(ticks) now, when ticks >= time.hourSize,
heals each living party member: a live regeneration effect (op 98) heals-to-full
(Heal(0), Actor.cpp:8162), else CON regen heals floor(ticks / GetConHealAmount) HP
clamped to hpMax. New getConHealAmount(target, game) (Actor.cpp:3158-3169: hpconbon.2da
column 3 seconds × tps) extracted beside applyConRegen. Deviations: ResetCommentTime,
AutoLockDoors (BG1) and MoveFamiliars (AT_DAYNIGHT) unported; dead PCs skipped (the
applyConRegen convention — rest revival is separate); the healOnly early-return is a
rest-loop concern. Test gotcha pinned: the limb always skips >= hourSize, so a
proportional (unclamped) heal needs a slow CON rate (60s/HP → 5 HP/hour). 5 pins in
advancetime-heal.test.js. Verify: unit 1157 (1098 disc-gated-off), GRB_TEST_DATA=1
1157/1157, biome baseline, build:web ok.

## 2026-11-13 — round 273: Map::AutoLockDoors (Map.cpp:253 / TileMap.cpp:113) landed

Ported AutoLockDoors, the AdvanceTime rest-skip door-closing limb. AreaMap.autoLockDoors
(game) is gated on RANDOM_BANTER_DIALOGS (game.randomBanterDialogs) — BG1 only; BG2 has
it off (gemrb.ini:144), so it is a faithful no-op on the demo. With the feature on, each
door that can auto-close (not DOOR_CANTCLOSE|DOOR_LOCKED, Door.h:110 CantAutoClose) has a
50% chance (Roll(1,2,-1) → rng()<0.5 skip) of being closed via setDoorOpen(false). Wired
into advanceTime's >= hourSize limb after the heal loop (the upstream !healOnly branch;
the sim has no healOnly parameter — documented). 5 pins in autolockdoors.test.js. Verify:
unit 1162 (1103 disc-gated-off), GRB_TEST_DATA=1 1162/1162, biome baseline, build:web ok.

## 2026-11-13 — round 274: Game::MoveFamiliars (Game.cpp:2597) — AdvanceTime limbs complete

Ported MoveFamiliars, the last AdvanceTime rest-skip limb. Game.moveFamiliars(targetArea,
targetPoint, orientation) scans every loaded map's actors for allegiance === EA.FAMILIAR
(the upstream iterates the global NPCs list reading GetBase(IE_EA); the sim has no NPCs
list) and moves each via MoveBetweenAreasCore (map.moveActorTo). Wired into advanceTime's

> = hourSize limb after AutoLockDoors, gated on currentMap.areaType & AREA_TYPE.DAYNIGHT
> (Game.cpp:1481-1484), targeting party[0].pos. Deviations: a familiar in an evicted map is
> out of this.maps and not reached (the upstream NPCs list is global). Test gotcha pinned:
> MAX_MAPS_LOADED=1 evicts the source map on addMap(dest), so the test holds both maps
> (maxMapsLoaded=2). 4 pins in movefamiliars.test.js. With r272 (heal) + r273 (AutoLockDoors)
> the AdvanceTime >= 1h limbs are complete (ResetCommentTime remains unported). Verify:
> unit 1166 (1107 disc-gated-off), GRB_TEST_DATA=1 1166/1166, biome baseline, build:web ok.

## 2026-11-13 — round 275: e2e skipped until full parity (ruleset) + castSpellNow CommandActor clear

**Owner decision (ruleset):** e2e is SKIPPED until the core port reaches full code
parity. Newly ported engine code is _expected_ to break existing e2e assertions (a
faithful behavior change invalidates the old host-layer pin); that is not a regression
to chase and must not block a port commit. The validation gate is the **unit suite**
(headless sim). Reinforced owner principle: **every ported piece of GemRB functionality
gets a unit test.** AGENTS.md rule 8 rewritten accordingly; e2e is revisited only once
the core port settles, to re-pin the host layer. (Context: a combat-regression report
was triaged — the combat e2e pins (brawl/party/cursor/auto-engage) all pass; the failing
"spell can be cast during an active fight" pin encoded the pre-r261 instant-cast behavior
that the faithful casting window superseded, so it is a stale pin, not a regression.)

**Ported:** the CommandActor clear that the round-261 spellbook casting window omitted.
GemRB's GUI command entry `Actor::CommandActor` (Actor.cpp:3808–3814) runs `ClearActions()`
before `AddAction`. `ClearActions` defaults to **skipFlags=0** (Scriptable.h:362), so it
releases the current action _unconditionally_ — even a non-interruptible one — and wipes
the queue (Scriptable.cpp:439–486), then resets WaitCounter and Interrupt()s the actor.
`castSpellNow` (spells.js) queued `SpellbookCast` with `queueActions` (tail-append) without
clearing, so a spellbook cast issued mid-auto-attack sat behind the held `Attack` action
forever and the delivery promise never resolved (the host logged neither "cast X" nor
"Cannot cast"). Fix: before queuing, `releaseCurrentAction()` + wipe `actionQueue` +
`waitCounter=0` + `interrupt()` — the ClearActions(0) law. Note this is **not** `stop()`
(the ClearActions(3) port, which _saves_ non-interruptible actions): a player spell
command overrides even a protected order (skipFlags=0). ResetAttackProjectile unmodelled
(same deviation as stop()). 2 pins in spell-casting.test.js (held-order takeover +
non-interruptible override). Verify: unit 1168 (1109 disc-gated-off), GRB_TEST_DATA=1
1168/1168, biome 12 baseline warnings, build:web ok. e2e skipped per the ruleset above.

## 2026-11-13 — round 276: wild-magic surge check (CheckWildSurge, Scriptable.cpp:1425)

Ported the wild-magic surge mechanic's core check — the P0 "spell failure / wild
magic" gap whose stat modifiers (ops 280/281) landed round 271. `checkWildSurge
(caster, spell, game)` (spells.js) ports Scriptable::CheckWildSurge (:1425–1493)
verbatim: the Roll(1,100,0) gate `(roll<=5 && IE_SURGEMOD) || IE_FORCESURGE`
(:1438); the SF_HLA|SF_TRIGGER non-magic skip (:1446); ContainsTamingOpcode
(:1452, Spell.cpp:373 — EFFECT_TAMING set {0x20,0xc0,0xd6,0xe8,0xea,0x100,0x101}
mapped via bg2/effects.ids, the r267 numbering dig); `check = roll + SURGEMOD +
(forcesurge!=7 ? GetCasterLevel : 0)` (:1456–1460); the IE_CHAOSSHIELD(189) avert
(:1461); and the `0<check<100` wildmag.2da row-(check-1) lookup (:1469–1488).
Wired into continueCast (the CastSpell arm, after lastSpellTarget ≡ :1329): a
surge replaces cast.spell/resRef (SpellResRef = surgeSpell.spell, :1487), cached
on cast._surge so an async-load hold never re-rolls; a missing surge spell aborts
(the upstream HandleHardcodedSurge-failed → return 1 path, :1479–1483).

New infra: SF.HLA=0x4000 / SF.TRIGGER=0x8000 (Spell.h:31–32), STAT.CHAOSSHIELD=189
(ie_stats.h:478), TAMING_OPCODES + containsTamingOpcode + ensureSurgeTable.
wildmag.2da vendored (GemRB engine table, rule 2) via scripts/vendor-unhardcoded.mjs
allowlist + UNHARDCODED_BG2 exported from @grb/core; ensureSurgeTable parses its
100 rows ({spell,message}) synchronously (host may inject game.surgeTable).
GetCasterLevel stands in as caster.level (no class-stat system — same convention
as spellCastingTicks). Deviations/follow-ups (mechanics/magic/wild-surge.md):
HandleHardcodedSurge (:1495, the +SPELLREF/bare-ID cases) and the wildSurgeMods
spell-shaping (:705–937, WildSurgeSpellMods Actor.h:228) unported; the chaos-shield
Parameter1 decrement (:1464) and the Wild Surge display ride the onWildSurge host
seam. 17 pins in wild-surge.test.js (roll gate, skips, arithmetic, chaos shield,
table parse, continueCast replace/abort/normal). Verify: unit 1185 (1126
disc-gated-off), GRB_TEST_DATA=1 1185/1185, biome 12 baseline warnings, build:web
ok. e2e skipped per ruleset.

## 2026-11-13 — round 277: HandleHardcodedSurge + wildSurgeMods spell-shaping landed

Completed the wild-magic surge mechanic's hardcoded cases + spell-shaping (the
round-276 follow-up). `handleHardcodedSurge(caster, surgeSpell, spell, game)`
(Scriptable.cpp:1495–1598) parses the wildmag.2da non-spell rows (ID / ID.param1 /
+SPELLREF, split on '.' :1504): cases 0/1/2/4/5/6/8 populate caster.wildSurgeMods
(num_castings / projectile_id / target_type+ADDTYPE / target_type+SETTYPE /
RANDOMIZE / saving_throw_mod / projectile_speed_mod), '+' applies the extra
hot-cached spell to the caster (:1509 ApplySpell), default returns false (abort,
:1590–1595). `applyWildSurgeMods(caster, cast, world)` (ModifyProjectile :696–795 +
CreateProjectile num_castings :812) runs at the top of castSpellEnd: clones the
spell header+effects (GemRB copies the spell, `Spell spl(*splBase)` :800, so the
cached SPL is untouched), reshapes feature.Target (SETTYPE/ADDTYPE/RANDOMIZE
:705–762), adds saving_throw_mod to feature.SavingThrowBonus (:765–770), overrides
projectile_id (:773–786, self→preset), returns {speedMod,count} for the Projectile
(speed :789–794 with 0→1, count :812), and clears the mods (:937 memset).
continueCast now routes a missing surge spell through handleHardcodedSurge (abort
only on false) instead of always aborting. New infra: WSTC {SETTYPE:1,ADDTYPE:2,
RANDOMIZE:3} (Actor.h:225–227), makeWildSurgeMods (Actor.h:228–236). Deviations:
cases '3' (recursive rerolls :1524–1560) and '7' (random known spell :1573–1585)
are no-op follow-ups (need recursive-cast / spellbook known-spell infra); ADDTYPE
applies non-self features via one shared-roll applySpellEffects pass (GemRB uses
per-feature core->ApplyEffect); '+' extra cast skips a cold cache. Test gotcha
pinned: the RANDOMIZE while-loop (pick != caster, :735) relies on a random roll —
a constant-0 rng picks the caster forever (infinite loop); the test uses rng 0.99.
18 pins in wild-surge-hardcoded.test.js. Verify: unit 1203 (1144 disc-gated-off),
GRB_TEST_DATA=1 1203/1203, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 278: Actor::ResetCommentTime (Actor.cpp:11359) — AdvanceTime limbs now fully complete

Ported ResetCommentTime, the last unported AdvanceTime >= 1h limb (with r272 heal +
r273 AutoLockDoors + r274 MoveFamiliars the block is now complete). resetCommentTime
(actor, game) (banter.js) ports Actor.cpp:11359–11368 verbatim: with a Bored Timeout
config, actor.nextComment = GameTime + Roll(5, 1000, boredTimeout/2); else
game.nextBored = 0 and nextComment = GameTime + Roll(10, 500, 150). The boredTimeout
source matches checkBored (game.vars["Bored Timeout"] ?? 3000, the config default
GetDictionary().Get("Bored Timeout", 3000), Game.cpp:2467). Wired into advanceTime's

> = hourSize block as a per-PC loop BEFORE the heal (Game.cpp:1462 calls it first in
> the loop) — and for EVERY PC including dead ones (the heal loop's dead-skip is a
> separate deviation; ResetCommentTime runs for all, faithful to the upstream loop).
> nextComment is the per-actor banter comment timer (Timers.nextComment, consumed by
> the audible-range UpdateComment, Actor.cpp:3888–3926 — that consumer is unported;
> the timer is set faithfully for it to read later). 5 pins in reset-comment-time.test.js
> (both roll branches, custom timeout, >= 1h resets all PCs incl. dead, < 1h no reset).
> Verify: unit 1208 (1149 disc-gated-off), GRB_TEST_DATA=1 1208/1208, biome 12 baseline
> warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 279: modal ability state machine (Actor::SetModal, Actor.cpp:6557)

Ported the foundational modal-ability state layer the P2 modal abilities (bard song /
detect traps / stealth / turn undead / shaman dance) build on — the sim had no modal
model (SetModal was a documented deviation in script-actions/spells). setModal(actor,
newstate, {force, selected, game}) (modal.js) ports Actor.cpp:6557–6614: validate the
six-value Modal enum (Actor.h:50–58, default → no-op); on a state change arm
Modal.FirstApply and, for the None transition, drop the ModalStateCheck effect's whole
source spell (op 363 fx_modal_movement_check, :6580–6585); the selected-actor toggle law
(same state twice with !force → None, :6605–6610); not-selected always sets the state.
New infra: MODAL enum + OPCODE_MODAL_STATE_CHECK=363 + makeModalState (the Modal struct);
EffectQueue.hasEffectByOpcode + removeAllEffectsBySource (tombstone live effects by
SourceRef, EffectQueue.cpp RemoveAllEffects(const ResRef&)). Deviations/follow-ups
(mechanics/characters/modal-states.md): the LingeringSong feat limb (:6588–6591, no feat system), the
ModalStates table + SetModalSpell, the per-tick modal-spell processing, the
RemoveAllEffects non-persistent tail (clab), and IsSelected/leaving-message (the
`selected` option + onModalChange host seam). 8 pins in modal.test.js. Verify: unit
1216 (1157 disc-gated-off), GRB_TEST_DATA=1 1216/1216, biome 12 baseline warnings,
build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 280: SetModalSpell + the modal.2da table (Actor.cpp:6616 / 1634)

Continued the modal-ability foundation (round 279). setModalSpell(actor, state, spell,
game) (modal.js) ports Actor::SetModalSpell (:6616–6631): an explicit spell wins
(:6619); an out-of-range state resets Modal.Spell (:6622, size_t(state) >= Modal::count);
BattleSong uses actor.bardSong when set (:6625); else the modal.2da row's SPELL (:6628).
ensureModalStates(game) ports ReadModalStates (:1634–1651): parses the vendored modal.2da
into game.modalStates indexed by the Modal enum (SPELL/ACTION/STR_ON/STR_OFF/STR_FAIL/
AOESPELL/REPEAT_MSG). The table ships 5 rows (NONE..TURNUNDEAD); ShamanDance (row 5) is
absent → the "*" QueryField default (faithful). modal.2da vendored (GemRB engine table,
rule 2) via the vendor-script allowlist. makeModalState gains lastApplyTime (the
ModalState struct, Actor.h:292–299). The per-tick UpdateModalState modal-spell processing
remains the follow-up that turns this state layer into stealth/turn-undead/bard-song
behavior. 6 new pins in modal.test.js (14 total). Verify: unit 1222 (1163 disc-gated-off),
GRB_TEST_DATA=1 1222/1222, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 281: ModalSpellSkillCheck + CheckSilenced (Actor.cpp:11009 / 4215)

Continued the modal-ability foundation. modalSpellSkillCheck(actor, game) (modal.js)
ports Actor.cpp:11009–11034 verbatim: BattleSong needs GetBardLevel() && !CheckSilenced()
(silenced message); DetectTraps needs IE_TRAPS>0; TurnUndead needs IE_TURNUNDEADLEVEL>0;
Stealth runs TryToHide; ShamanDance always passes; None/default fails. checkSilenced
ports the STATE_SILENCED gate (:4215–4220). New constants: STAT.TRAPS=28 /
STAT.TURNUNDEADLEVEL=55 (ie_stats.h:248/277), STATE.SILENCED=0x1000 (:100),
STATE.CONFUSED=0x80000000 (:130 — the UpdateModalState gate). Deviations: GetBardLevel
(GetClassLevel(ISBARD), Actor.h:1014) reads the actor.bardLevel seam (class-level system
unported); CheckSilenced's SubvocalCasting feat + SS_VOCALIZE spell-state exemptions are
follow-ups; the Stealth TryToHide is a follow-up seam (returns false until the
hide-in-shadows skill check lands; overridable via actor.tryToHide); the silenced message
rides onModalFeedback. 6 new pins in modal.test.js (20 total). Verify: unit 1228 (1169
disc-gated-off), GRB_TEST_DATA=1 1228/1228, biome 12 baseline warnings, build:web ok.
e2e skipped per ruleset.

## 2026-11-13 — round 282: UpdateModalState + ApplyModal (Actor.cpp:7975 / 8062) — modal layer structurally complete

Ported the per-tick modal processing, completing the modal-ability layer structurally
(r279 state machine + r280 spell resolution + r281 skill check + r282 processing).
applyModal(actor, resRef, game) ports Actor.cpp:8062–8078: the ModalStates aoe_spell
routing (1 → ApplySpellPoint at Pos, 2 → living actors within visualRange/2 for iwd2
songs, 0 → self). updateModalState(actor, gameTime, game) ports :7975–8060: the
once-per-tick guard (:7977), the round-boundary gate (:7982/:8015), the lingering-spell
application (:8017–8020), the immobility + blocking-state gate (:8027 —
CONFUSED|DEAD|HELPLESS|PANIC|BERSERK|SLEEP, NOT DISABLED/FROZEN/PETRIFIED, the upstream
quirk), the ModalSpellSkillCheck → apply / failed → None branch (:8034–8054),
FirstApply/entering feedback, and ResetPartyCommentTimes (:8058, the r278
resetCommentTime per PC). Deviations: the spell is read from the hot cache (cold cache
kicks the async load and skips — the sim's async deviation); AUTOSEARCH_HIDDEN (:7987)
is dead on BG2; the StopAttack hack (:7995–8005, objects.LastTarget/Timers.lastAttack) is
unported; GetAdjustedTime uses roundSize directly; the point route passes opts.position
(no separate ApplySpellPoint area target); feedback rides onModalFeedback. Wiring
updateModalState into the map tick + TryToHide + the LingeringSong feat are follow-ups.
9 new pins in modal.test.js (29 total). Test gotcha pinned: op17 additive is hp +
parameter1, so a heal needs a POSITIVE parameter1. Verify: unit 1237 (1178
disc-gated-off), GRB_TEST_DATA=1 1237/1237, biome 12 baseline warnings, build:web ok.
e2e skipped per ruleset.

## 2026-11-13 — round 283: wire UpdateModalState into the map tick (Actor.cpp:7942/7972)

Wired updateModalState into the sim's per-tick actor update so the modal-ability
layer actually runs. GemRB calls UpdateModalState(game->GameTime) at the end of the
actor's animation/state update (Actor.cpp:7942 and :7972, both once per tick); the
sim's map.js updateScripts actor loop now calls updateModalState(a, game.gameTime,
game) right after a.updateActorState?.(game) (the animation/state-update seam) and
before doStepForActor. The modal layer (r279–r282) is now live: a STEALTH/DETECT_TRAPS/
TURN_UNDEAD/BATTLE_SONG actor applies its modal spell on each round boundary during
normal map ticks. Test gotcha pinned: map.updateScripts freezes without a party member
on the map (the Map.cpp:428–449 area-activation guard, map.js:530), so the wiring test
adds the actor to game.party. 1 new pin in modal.test.js (30 total). Verify: unit 1238
(1179 disc-gated-off), GRB_TEST_DATA=1 1238/1238, biome 12 baseline warnings, build:web
ok. e2e skipped per ruleset.

## 2026-11-13 — round 284: TryToHide + SeeAnyOne + HideFailed + DisableButton (stealth skill check)

Ported the Stealth modal's hide-in-shadows skill check, completing the modal-ability
layer's behavior. tryToHide(actor, game) (modal.js) ports Actor.cpp:11099–11168 (BG2
non-3ed): the disabled-button gate (:11101), LuckyRoll(1,100,0) with critical-failure
1 (:11116–11121, GetArmorSkillPenalty is 0 on BG2), SeeAnyOne(true,true) detection
(:11126), IE_STEALTH skill (:11132), the shadowdancer hide-in-plain-sight kit check
(:11136), the light-level chance (:11143–11147), and the roll>chance failure (:11158).
seeAnyOne ports :11067–11097 with the ValidTarget EA filter (GA_NO_ALLY/ENEMY/NEUTRAL,
:6264–6275). hideFailed ports :11036 (a 1-round DisableButton ACT_STEALTH effect);
fxDisableButton (op 144, spells.js) ports FXOpcodes.cpp:4669 (STAT_BIT_OR
IE_DISABLEDBUTTON). New constants: STAT.STEALTH=27/DISABLEDBUTTON=204/KIT=152,
ACT_STEALTH=0 (PCStatStruct.h:29), EA.CONTROLLABLE=15. Deviations: GetLightLevel reads
the map.getLightLevel seam (lightmap unported, default ref_lightness=43 → no light
penalty); GetThiefLevel reads actor.thiefLevel (no class-level system);
GA_NO_UNSCHEDULED unported (no schedule system); the 3ed branches dead on BG2; the Hide
verbal rides onModalFeedback; the actor.tryToHide host override still wins. Test gotcha
pinned: effect duration is in SECONDS (prepareDuration ×tps), so HideFailed uses roundSec
(6) not roundSize. 12 pins in stealth.test.js; the r281 modal seam test updated to the
real check. Verify: unit 1250 (1191 disc-gated-off), GRB_TEST_DATA=1 1250/1250, biome 12
baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 285: walk-triggered trap regions (InfoPoint::Entered, InfoPoint.cpp:185)

Ported the ST_PROXIMITY trap-region arm of InfoPoint::Entered, wired into the map tick
after movement (AreaMap.checkTrapRegions, map.js). Each tick, an actor standing in a
trapped type-1 region (point-in-polygon, or bbox for the small clickable-radius regions)
springs it unless IF_INTRAP is already set (:191), it is disarming this very trap (:196),
or (Flags & TRAP_NPC) ^ IsInExtendedParty (:201, verbatim bitwise XOR — a normal trap
fires for extended-party actors, a TRAP_NPC trap for everyone). TriggerTrap's triggers
land on the region's scriptable (the BCS script fires the trap spell — the damage is
script-driven). IF_INTRAP is set on a spring and cleared once the actor leaves every trap
region. New constants: TRAP_NPC=64 / TRAP_USEPOINT=1024 (Scriptable.h:54/58), IF_INTRAP
(sim private bit 0x20). region.globalId mounted at area boot for the reset-trigger param.
Deviations: the travel-region / TRAP_USEPOINT distance arms (:171–184) are travel-only and
unported here; the trap spell is script-driven. 9 pins in trap-walk.test.js. Verify: unit
1259 (1200 disc-gated-off), GRB_TEST_DATA=1 1259/1259, biome 12 baseline warnings,
build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 286: rest spawn-on-rest (CheckRestInterruptsAndPassTime, Map.cpp:2943)

Ported the rest-interrupt loop. AreaMap.checkRestInterruptsAndPassTime(pos, hours, day,
game) (map.js) ports Map.cpp:2943–3005: no rest header → advance the full time, return 0;
else roll the day/night chance (RAND(0,99) < chance), and on an interrupt spawn CREs under
the difficulty budget partyLevel*Difficulty (each spawn costs the creature's XP level,
SpawnCreature :2844/:2855) up to Maximum, returning the hours NOT slept. Game.restParty
(hours=8) now runs the loop (the interrupt shortens the sleep) and Game.getTotalPartyLevel
sums the party levels. The ARE restHeader (already parsed, are.js:673) is mounted on the
map at area boot. spawnRestCreature is the SpawnCreature seam (host/test override via
map.onSpawnRestCreature; default mounts a synthetic hostile creature, the spawnAmbush
pattern, cost 1). Deviations: the actual CRE load from restHeader.creatureRefs
(gamedata->GetCreature + AddActor) and SpawnGroups (spawns.2da) are follow-ups; the sim
heals the full amount up front (upstream heals per slept hour); IWD_REST_SPAWNS dead on
BG2. 8 pins in rest-spawn.test.js. Verify: unit 1267 (1208 disc-gated-off),
GRB_TEST_DATA=1 1267/1267, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 287: op 18 MaximumHPModifier + checkHP delayed-HP hack

Ported the max-HP modifier and the RefreshEffects checkHP tail. fxMaximumHpModifier
(op 18, spells.js) ports FXOpcodes.cpp:1645: modes 0/3 additive, 1/4 set, 2/5 percent,
with/without the current-HP bonus; the dead/petrified/frozen/acid/flame gate (:1650) and
the base-HP>0 gate (:1654); arms actor.timers.checkHP/checkHPTime (pcf_maxhitpoint :1177).
The checkHP tail in refreshActorEffects (map.js) ports Actor.cpp:2822–2836: on the next
tick re-assert the current HP through the pcf_hitpoint clamp (:1145) — clamp to the new
max (the `if (maxhp && hp > maxhp)` ERWAN.CRE maxhp-0 survival quirk :1151), die if it
lands at 0. New STATE.FROZEN=0x40/PETRIFIED=0x80/FLAME=0x200/ACID=0x400. Deviations: op 18
lands once (firstApply) — the sim models max HP as actor.hpMax (not a recompute stat), so
the timed-mode per-tick re-apply/expiry is a follow-up (the base/permanent mode is exact);
the chargen RealTime<1000 lastConBonus limb (:2830) is unported; the sim reads actor.hp
(the base-HP stand-in). 13 pins in maxhp-modifier.test.js. Verify: unit 1280 (1221
disc-gated-off), GRB_TEST_DATA=1 1280/1280, biome 12 baseline warnings, build:web ok.
e2e skipped per ruleset.

## 2026-11-13 — round 288: turn undead (op 110 fx_turn_undead + Actor::Turn)

Ported the turn-undead resolution, completing the turn-undead modal ability's behavior
(the modal layer r279–282 fires the TURN spell). fxTurnUndead (op 110, spells.js) ports
FXOpcodes.cpp:3683 (BG2 effects.ids 0x6e RetreatFrom2 — the PST opcode reused for
turning): the IE_NOTURNABLE + self-target gate (:3685), Parameter1 overrides the turn
level else the caster's IE_TURNUNDEADLEVEL (:3688–3695). turnUndead ports Actor::Turn
(Actor.cpp:5387–5453): turnlevel + RAND(0,3) vs the target's level + the miscrule
TURN_DEATH_LVL_MOD=7 / TURN_PANIC_LVL_MOD=3 thresholds — an undead at/above the death
threshold is destroyed (the evil-cleric control_creature effect is an unported
follow-up, so it falls through to Die like BG1 :5448), at/above the panic threshold it
panics (fxSetPanicState); a non-undead is only affected by an evil cleric with a paladin
level. New constants: STAT.NOTURNABLE=187, GEN_UNDEAD=4/GEN_HUMANOID=1, TRIGGER_TURNEDBY=0x8.
Deviations: CanSee simplified to "cleric alive + not invisible to the target" (LOS/range
unported); the evil-cleric control effect + GetPaladinLevel are follow-ups (paladinLevel
seam). 9 pins in turn-undead.test.js. Verify: unit 1289 (1230 disc-gated-off),
GRB_TEST_DATA=1 1289/1289, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 289: evil-cleric turn-undead control (ControlCreature op 241)

Completed the turn-undead evil-cleric branch (the round-288 follow-up). An evil cleric
at/above the death threshold now CONTROLS the undead instead of destroying it: turnUndead
applies a control_creature effect (op 241, the charm handler) with the GEN_UNDEAD race
gate (Parameter1), dire charm (Parameter2=3), 10 rounds (Actor.cpp:5434–5446).
ControlCreature (op 241, effects.ids 0xf1) maps to the same fxSetCharmedState handler as
op 5 (FXOpcodes.cpp:476 "same as charm"); control_undead (the fallback when
control_creature is absent) also maps to charm. A good cleric still destroys (:5448).
2 new pins in turn-undead.test.js (11 total). Verify: unit 1291 (1232 disc-gated-off),
GRB_TEST_DATA=1 1291/1291, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 290: LingeringSong (SetModal, Actor.cpp:6588)

Ported the LingeringSong setModal limb (the round-282 UpdateModalState lingering
application was already in place). Leaving BattleSong with the LingeringSong feat now
sets modal.lingeringSpell = modal.spell, modal.lingeringCount = 2 (Actor.cpp:6588–6591),
so UpdateModalState keeps applying the song for 2 more rounds after the bard stops.
HasFeat(Feat::LingeringSong) reads the actor.lingeringSong seam (the full IE_FEATS feat
system is a follow-up). 3 new pins in modal.test.js (33 total). Also corrected the
outdated gap-review pickpocket note (the success/chance law is fully ported, not "thin").
Verify: unit 1294 (1235 disc-gated-off), GRB_TEST_DATA=1 1294/1294, biome 12 baseline
warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 291: reputation reactions (GetReaction + GetHappiness, GSUtils.cpp:69/100)

Ported the dialog reaction laws. getReaction (dialog.js) ports GSUtils.cpp:69–98: base 10

- the rmodrep reputation modifier (the party reputation for a PC target, the target's
  IE_REPUTATION otherwise, /10−1 clamped to the table columns) + the rmodchr charisma
  modifier (IE_CHR−1 clamped [0,24]); the 3ed racial-enemy penalty (:93) is dead on BG2.
  getHappiness ports GSUtils.cpp:100–119: the happy-table lookup by reputation (clamped
  [10,200], /10−1 row) and the sender's good/evil alignment band (IE_ALIGNMENT & AL_GE_MASK,
  unset → AL_GE_NEUTRAL, alignment−1 column). New STAT.REPUTATION=48, AL_GE_MASK=3 /
  AL_GE_NEUTRAL=2. The rmodrep/rmodchr/happy tables are retail data — injected via
  game.rmodRep / game.rmodChr / game.happy (2da-like queryField or plain 2D array; absent →
  base 10 / 0). 9 pins in reaction.test.js. Verify: unit 1303 (1244 disc-gated-off),
  GRB_TEST_DATA=1 1303/1303, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 292: the IE_FEATS feat bitfield (HasFeat/SetFeat + Feat enum)

Ported the feat system (feats.js): the 96-bit bitfield across IE_FEATS1/2/3
(131/132/133), feat N in word N>>5 bit N&31. hasFeat ports Actor::HasFeat (feat >=
count(96) → false; reads the BASE stat word); setFeat sets/clears the bit. The FEAT
enum is the alphabetical 0-indexed table (ie_feats.h:12–90, 75 feats + count=96;
BlindFight=6, LingeringSong=36). New STAT.FEATS1/2/3. The setModal LingeringSong limb
now reads hasFeat(actor, FEAT.LingeringSong) (the actor.lingeringSong boolean seam is
kept as a host fallback). The individual feat-consuming mechanics (BlindFight blind
gate, SnakeBlood/ResistPoison save bonuses, etc.) land with their subsystems. 8 pins
in feats.test.js. Verify: unit 1311 (1252 disc-gated-off), GRB_TEST_DATA=1 1311/1311,
biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 293: BlindFight blindness gate (GetDexterityAC, Actor.cpp:2386)

Ported the first feat-consuming mechanic on the round-292 bitfield. dexterityACBonus
(combat.js) now ports GetDexterityAC :2386 — STATE_BLIND negates the dex AC bonus
unless hasFeat(actor, FEAT.BlindFight). New STATE.BLIND=0x40000 (ie_stats.h:108).
Dig note: the SnakeBlood/ResistPoison save bonuses (Actor.cpp:3329–3330) live in the
IE_SAVEFORTITUDE branch (the 3ed fortitude save) — dead on BG2, which uses the classic
5 saves, so they are unported. 3 new pins in feats.test.js (11 total). Verify: unit
1314 (1255 disc-gated-off), GRB_TEST_DATA=1 1314/1314, biome 12 baseline warnings,
build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 294: thieving-skill dex/race bonuses (RefreshPCStats, Actor.cpp:3128)

Ported the RefreshPCStats thieving-skill adjustment. getSkillBonus (map.js) ports
Actor::GetSkillBonus: skilldex empty → 0; the skillrac race row (GetSubRace = IE_RACE
on BG2, the 3ed subrace mangle dead) sets the base, the skilldex dex row (IE_DEX) adds.
refreshActorEffects applies each skill += GetSkillBonus(col) (Actor.cpp:3131–3143):
pickpocket(1), open locks(2), find traps(3), move silently(4), hide in shadows(5),
detect illusion(6), set traps(7); tieflings (race 153) get +20 pickpocket (:3132). New
STAT.LOCKPICKING=26/PICKPOCKET=29/HIDEINSHADOWS=135/DETECTILLUSIONS=136/SETTRAPS=137.
The skillrac/skilldex tables are retail data — injected via game.skillRac / game.skillDex
(arrays of rows, row[0] = race/dex key). PC-only (RefreshPCStats gate). 7 pins in
skill-bonus.test.js. Verify: unit 1321 (1262 disc-gated-off), GRB_TEST_DATA=1 1321/1321,
biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 295: RefreshEffects charm-break (Actor.cpp:2780) + AttackedBy wiring

Ported the RefreshEffects charm-break: a charmed target snaps out of a plain charm
when its charmer hurts it. refreshActorEffects (map.js) reads actor.lastAttacker (the
attacker reference the existing attackedBy helper stores) — EA_CHARMED + a good
attacker (EA ≤ GOODCUTOFF) → revert to ENEMY; EA_CHARMEDPC + an evil attacker (EA ≥
EVILCUTOFF) → revert to PC; the plain charm effect (op 5 Parameter2 1, or its
no-message twin 1001) is removed and the EA stat/allegiance reverted. damageActor
(spells.js) now calls attackedBy on the damage path (Actor::AttackedBy :6633), so the
combat hit chain records LastAttacker too (the spell path already did via the
SF_HOSTILE limb). New game.getActorByGlobalId (Game::GetActorByGlobalID) +
TRIGGER_ATTACKEDBY=0x2 constant. Deviation: the sim reads lastAttacker directly
instead of iterating the attackedby trigger list + GetActorByGlobalID; the attackedBy
PC-only LastAttacker filter + InParty Autopause remain as the existing helper documents.
6 pins in charm-break.test.js. Verify: unit 1327 (1268 disc-gated-off),
GRB_TEST_DATA=1 1327/1327, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 296: RefreshEffects PCF post-change loop (Actor.cpp:2858)

Ported the PCF post-change dispatch loop. refreshActorEffects (map.js) captures the
pre-recompute Modified snapshot (stats.prevStats) before endPass() clears it, then —
after ALL modifiers (effects + RefreshPCStats + checkHP) — walks game.pcfRegistry (a
Map stat → handler(actor, old, new, game)) and fires each handler whose stat's Modified
value changed from the snapshot. This stands in for the post_change_functions table
(Actor.cpp:1527+); only registered PCFs fire (the individual gameplay PCFs — pcf_xp,
pcf_reputation, pcf_sanctuary, etc. — land with their subsystems). Deviation: the
`first` all-PCF-fire on actor creation is unported (changed-stat only). 5 pins in
pcf-loop.test.js. Verify: unit 1332 (1273 disc-gated-off), GRB_TEST_DATA=1 1332/1332,
biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 297: GetBonusSpells WIS bonus table (GameData.cpp:896) + digs

Ported getBonusSpells (ability-bonuses.js), the cleric/druid WIS bonus priest-slot
table lookup (GameData.cpp:896–933): ability 0 / no table → the 9-zero NoBonus; else
the row for the ability score (the upstream indexes bonusSpells[ability−1], the row
named by the stat value). mxsplwis.2da is retail data — injected via game.mxsplWis
(stat value → per-level bonus array); the 3ed mxsplbon twin is dead on BG2. The
BonusSpells application (Spellbook.cpp:660, SlotCountWithBonus += bonuses[i]) needs
the SlotCount/SlotCountWithBonus slot model — an architectural follow-up, not a
drop-in. 4 pins in bonus-spells.test.js.

Digs (rule 10): (1) the dialog interjection flag is **unknown/dead in GemRB itself** —
Dialog.h:22 "unknown 0x20 ('Interrupt is an interjection'; only [so far] visible result
is duplication of responses)", no consumer in core; the gap-review interjection note is
corrected accordingly. (2) BonusSpells/ClearBonus (Spellbook.cpp:660/678) confirmed to
require the slot model. Verify: unit 1336 (1277 disc-gated-off), GRB_TEST_DATA=1
1336/1336, biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 298: pcf_gold auto-donate + Game::AddGold (Actor.cpp:1277)

Ported the first individual gameplay PCF on the round-296 loop. pcfGold (pcf.js) ports
Actor.cpp:1277–1287: a party member auto-donates their carried gold to the party pool (a
GemRB convenience, not the original engine); the gold is read from the BASE stat
(IE_GOLD) and zeroed; UseAsLibrary (test runners) disables it so saves appear identical.
Game.addGold (game.js) ports Game::AddGold (clamp the pool at 0; GotGold/LostGold ride
the onDisplayString host seam). New game.partyGold + STAT.GOLD=45. The handler registers
via game.pcfRegistry (Map STAT.GOLD → pcfGold). 7 pins in pcf-gold.test.js (incl. the
PCF-loop integration). Verify: unit 1343 (1284 disc-gated-off), GRB_TEST_DATA=1
1343/1343, biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 299: UpdateHappiness companion approval (Actor.cpp:870)

Ported the companion-approval mechanic. updateHappiness (pcf.js) ports Actor.cpp:870–902:
a party member's happiness tracks the party reputation via the happy table (GetHappiness,
r291); a change plays a verbal constant (−80 unhappy, −160 unhappySerious, −300
breakingPoint, +80 happy) and at the −300 breaking point the companion leaves the party
(the protagonist never does). Deviations: the HAPPINESS feature is BG2-on (assumed);
PCStats.Happiness is actor.happiness; the verbal constants ride game.onVerbal and
LeaveParty game.onLeaveParty host seams (rule 5); the IgnoreReputationBreakingPoint
effect is not in bg2/effects.ids (an IWD2 generic) — a follow-up; the startup Ticks guard
reads actor.ticks. This closes the "companion approval" half of the dialogue gap. 7 pins
in happiness.test.js. Verify: unit 1350 (1291 disc-gated-off), GRB_TEST_DATA=1 1350/1350,
biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 300: pcf_reputation fallen ranger/paladin (Actor.cpp:905)

Ported the fallen ranger/paladin mechanic. pcfReputation (pcf.js) ports Actor.cpp:905–931:
when a party member's reputation drops to/below the fall cutoff (60 = 10×miscrule
REPUTATION_FALL_CUT_OFF 6), a ranger (match 1) / paladin (match 2) falls unless the kit's
fallen-table FALLEN column is 0; then UpdateHappiness. removePaladinHood/removeRangerHood
port Actions.cpp:4076/4091: ApplyKit (actor.applyKit seam), MC_FALLEN_PALADIN(0x200)/
MC_FALLEN_RANGER(0x400), and permanent op-144 DisableButton effects (paladin turn+cast,
ranger stealth+cast; applied immediately via applyEffectOnTarget — equivalent to the
upstream AddEffect-on-refresh for a permanent effect), fall feedback via onDisplayString.
New constants ACT_CAST=2/ACT_TURN=6, MC_FALLEN_*. Deviations: GetRangerLevel/GetPaladinLevel
read actor.rangerLevel/paladinLevel seams; the fallen table is game.fallenTable (kit name →
FALLEN); GetKitName reads actor.kitName. 8 pins in fallen.test.js. Verify: unit 1358 (1299
disc-gated-off), GRB_TEST_DATA=1 1358/1358, biome 12 baseline warnings, build:web ok.
e2e skipped per ruleset.

## 2026-11-13 — round 301: pcf_morale morale break/recovery (Actor.cpp)

Ported the morale-break mechanic. pcfMorale (pcf.js) ports pcf_morale: ShouldModifyMorale
is BG2-true (pst/HoF branches dead); base morale clamps to [0,20]; when morale falls to/
below MORALEBREAK (and not already panicked / overridden by cutscene / state-override /
first-run oldValue 0) the actor panics via an op-24 INSTANT_PERMANENT effect (baseStateSet,
flee from LastAttacker); a panicked actor whose morale rises back above the break recovers
(baseStateCure STATE_PANIC + releaseCurrentAction). New STAT.MORALEBREAK=46. Deviations: the
ACF_OVERRIDE current-action flag and the random PanicMode(1–3) are simplified (the panic
rides op 24); LastAttacker is the sim's attacker reference. 8 pins in morale-break.test.js.
Verify: unit 1366 (1307 disc-gated-off), GRB_TEST_DATA=1 1366/1366, biome 12 baseline
warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 302: pcf_xp level-up feedback (Actor.cpp:1258)

Ported the last individual gameplay PCF. pcfXp (pcf.js) ports Actor.cpp:1258–1275: when a
party member's XP changes and they can level up (and have not already had the feedback),
display the "Level Up" message once (actor.gotLUFeedback). Deviations: the GUIScriptEngine
CanLevelUp check is the game.canLevelUp host seam (the actual advancement is the existing
game.checkLevelUp); the ONSCREEN_TEXT overhead-vs-displaymsg branch is the onDisplayString
seam (rule 5). With pcf_gold/pcf_reputation/pcf_morale/pcf_xp, the gameplay-relevant PCFs
are ported (the rest are presentation — icons/VVC/circle-size). 5 pins in pcf-xp.test.js.
Verify: unit 1371 (1312 disc-gated-off), GRB_TEST_DATA=1 1371/1371, biome 12 baseline
warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 303: sanctuary overlay re-assert (Actor.cpp:1367/2869)

Ported the sanctuary/overlay bitfield re-assert as a presentation seam. pcfSanctuary
(pcf.js) ports Actor.cpp:1367–1382: walks the changed overlay bits (newValue ^ oldValue)
over OVERLAY_COUNT(32) and notifies the host via game.onOverlayChange ({actor, overlay,
active}) to add (handle_overlay) / remove (RemoveVVCells) each overlay's VVC. The
RefreshEffects re-assert (Actor.cpp:2869–2870) is wired into refreshActorEffects: when
IE_SANCTUARY's modified value differs from base, pcfSanctuary fires. OV_SANCTUARY=0,
OV_SHIELDGLOBE=3, OV_MINORGLOBE=6 (overlays.h). This is presentation (rule 5) — the sim
models the bitfield, the host renders the overlay. 5 pins in sanctuary-overlay.test.js.
Verify: unit 1376 (1317 disc-gated-off), GRB_TEST_DATA=1 1376/1376, biome 12 baseline
warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 304: wild surge case '7' random known spell (Scriptable.cpp:1573)

Ported the HandleHardcodedSurge case '7' (random known spell of the same level). The
sim's known spells are a flat actor.spells array (no type/level slot model), so case '7'
filters by the original spell's spellLevel via the hot cache and picks one at random
(roll 1..count). The replacement resRef rides wildSurgeMods.replacement_spell; the cast
loop re-surges it next pass (surge.resRef = replacement, _loaded reset). Deviation: the
upstream iterates spell types via GetKnownSpellsCount/GetKnownSpell (the slot model); the
flat-array level filter is the sim equivalent. Case '3' (recursive rerolls) remains an
unported follow-up (needs the recursive-cast infrastructure). 3 new pins in
wild-surge-hardcoded.test.js (21 total). Verify: unit 1379 (1320 disc-gated-off),
GRB_TEST_DATA=1 1379/1379, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 305: chaos-shield counter decrement (Scriptable.cpp:1464)

Ported the chaos-shield counter decrement in checkWildSurge. When IE_CHAOSSHIELD averts
the surge (check=0), the ChaosShieldModifier effect's (op 299, 0x12b) Parameter1 is
decremented via fxqueue.decreaseParam1OfEffect(299, 1) and the ChaosShield message rides
the onDisplayString host seam (Scriptable.cpp:1461–1465). The only remaining wild-magic
follow-up is the recursive-reroll case '3' (needs the recursive-cast infrastructure).
1 new pin in wild-surge.test.js (18 total). Verify: unit 1380 (1321 disc-gated-off),
GRB_TEST_DATA=1 1380/1380, biome 12 baseline warnings, build:web ok. e2e skipped.

## 2026-11-13 — round 306: ChangeWeather op 320 + Game::StartRainOrSnow

Ported the weather opcode. fxChangeWeather (op 320, spells.js) ports FXOpcodes.cpp:8057:
StartRainOrSnow(false, Parameter1 & WB_TYPEMASK) — weather types 0 normal / 1 rain /
2 snow / 3 fog. Game.startRainOrSnow (game.js) ports Game::StartRainOrSnow: the
conditional arm skips a rain/snow request when already raining/snowing (note WB_FOG=3
carries both rain/snow bits, so it is skipped too); WeatherBits = w | WB_HASWEATHER.
The lightning/audio playback is presentation — the onWeatherChange host seam carries the
new weather (rule 5). New game.weatherBits + WB_* constants (Game.h:78–97). 6 pins in
weather.test.js. Verify: unit 1386 (1327 disc-gated-off), GRB_TEST_DATA=1 1386/1386,
biome 12 baseline warnings, build:web ok. e2e skipped per ruleset.

## 2026-11-13 — round 307: CastingGlow op 140 presentation seam (FXOpcodes.cpp:4561)

Ported the casting-glow opcode as a presentation seam. fxCastingGlow (op 140, spells.js)
ports FXOpcodes.cpp:4561: the casting-glow VVC (castingGlows[Parameter2], or
castingHits[Parameter2] in the Parameter4 SpellCastEffect mode; the out-of-range sparkle
fallback is host-side too) and the termination sound (Duration−GameTime==1 && Resource).
The sim notifies via the onCastingGlow host seam ({actor, glowIndex, spellCastEffect,
resource, duration}); the VVC rendering is the host's (rule 5). FX_NOT_APPLIED (:4606) —
the VVC is not a queue effect. 4 pins in casting-glow.test.js. Verify: unit 1390 (1331
disc-gated-off), GRB_TEST_DATA=1 1390/1390, biome 12 baseline warnings, build:web ok.
e2e skipped per ruleset.

## 2026-11-13 — round 308: full-port roadmap + mechanical completeness ledger as the single source of truth

Owner directive (three messages this round): update the scattered progress reports,
give the project ONE source of truth for done/left, and commit to a plan that ports
**all** the C++ in the end — "port all code 1:1 → mass unit tests → browser adapters →
new e2e → then refactor". Decision: adopt that pipeline with a strangler-pattern
architecture, and make completeness mechanical instead of rhetorical.

- **The contract** ([`full-port-roadmap.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/full-port-roadmap.md)): every oracle
  source file is accounted for; done = zero `not-started`/`partial` among must-port
  files, every seam/replaced file justified. Measured scale: **492 .cpp/.h files,
  192,072 LOC** (core 132 cpp / plugins 70 cpp). Honest starting point: 10.1% of
  must-port LOC has a faithful counterpart (the byte-exact parsers), 56.9% has
  behavioral coverage in the sim without a structural counterpart, 33% untouched;
  98/324 BG2 opcodes registered.
- **The ledger** (`port-manifest.json → files`, generated by `scripts/port-ledger.mjs`,
  `npm run port:ledger`): scans the read-only oracle, records LOC/function count/
  wave/kind per file, preserves recorded status across rescans, auto-seeds `partial`
  from the curated `entries` and `ported` for importers whose core parser exists.
  `scripts/port-status.mjs` (`npm run port:status`) renders
  [`port-status.md`](../../port-status.md) — the ONLY progress report; it also runs a
  live opcode census and flags broken entry paths (2 stale test paths + 1 shorthand
  target fixed this round). `pending` in the manifest is the canonical work queue
  (11 items seeded from the gap review + the sign bug below).
- **Docs de-duplicated**: README status, implementation-plan §0, gap-review header,
  parity-recheck §7 and AGENTS.md rule 7/doc-map/focus now LINK to the report instead
  of carrying their own status tables. Specs keep the law; decisions keeps the why;
  the report keeps the what-status. Gap-review's ✅/🟡 marks are demoted to
  historical annotations.
- **Method decisions**: structural 1:1 translation (class-for-class, upstream names)
  per the existing C++→JS conventions; **all game-variant branches stay**, gated by
  GFFlags with BG2 defaults — no more hand-declared "dead on BG2" limbs (the sign bug
  below is the cautionary tale); verified core parsers are not re-transliterated.
  Faithful core grows as a separate zero-dep package (proposed `@grb/engine`,
  owner confirmation pending) beside the working sim; swaps are single reversible
  commits and the demo must play after every round. E2E stays skipped until the
  swap (r233/r275), then re-pinned; refactoring only after parity.
- **Waves**: 0 foundations → 1 data/formats → 2 scriptables (Actor.cpp sliced) →
  3 effects/all opcodes → 4 GameScript → 5 orchestration → 6 projectiles/animation →
  7 host seams → 8 campaign/leftovers. Verification ladder: per-file unit → re-pointed
  sim tests → differential traces vs compiled GemRB (stretch) → disc censuses → e2e.

## 2026-11-13 — round 308 dig: ReverseToHit is TRUE on BG2 — HandleBonus/HandleFxBonus SUBTRACT (sign bug found in op 0 + new ops 33–37)

Digging the ITM-equip census stat modifiers (ops 33–37 save throws, 59 stealth,
126 movement, 275 hide-in-shadows) surfaced a contest between two spec claims and
the oracle. **GemRB wins; the specs were wrong.**

- **The law**: `unhardcoded/bg2/gemrb.ini:146` sets `ReverseToHit = 1`;
  `Actor.cpp:1673` reads it into the static (`Actor.cpp:122` default true,
  "for every game except IWD2"); `Actor::IsReverseToHit()` (`Actor.cpp:9973`)
  therefore returns true on BG2. `HandleBonus` (`FXOpcodes.cpp:876–890`) takes the
  **BASE_SUB/STAT_SUB** arms on BG2; `ArmorClass::HandleFxBonus`
  (`CombatInfo.cpp:154–170`) and `ToHitStats::HandleFxBonus` (`CombatInfo.cpp:278–294`)
  likewise negate (`SetNatural(natural − mod)` / `SetGenericBonus(−mod)` /
  `SetBase(base − mod)` / `SetFxBonus(−mod)`). Corroboration: the blindness handler
  labels the reverse branch `//BG2` explicitly (`FXOpcodes.cpp:3089–3097`).
  `STAT_SUB` is plain `SetStat(stat, GetStat(stat) − mod, 0)` (`EffectQueue.h:89`),
  `SetStat` has no hidden inversion (`Actor.cpp:2524`).
- **Data convention confirms it**: CLCK01 (Cloak of Protection +1) stores op 0
  p1=+1 p2=0 and ops 33–37 p1=+1 — positive = beneficial, engine negates for the
  descending AC/save stats. CHAN01 stores +2 slashing / −2 crushing (p2=8/1):
  under subtraction that is −2 AC vs slashing (better), +2 vs crushing (worse) —
  the AD&D chain-mail behavior. LEAT01/02/03 p1=−2 p2=2/4 → +2 AC vs
  missile/piercing (worse). SHLD01 −1 vs missile likewise.
- **The bug**: our op 0 handler (`fxAcVsDamageType`, generic + per-type branches)
  and the round-308 `makeSaveModifier` ADD p1 — inverted for BG2. The stale claims
  "ReverseToHit sign flips never fire in BG2" (`equipment-effects.md` §5) and
  "reverse-to-hit … IWD2-only and omitted" (`stat-mods.md` handler law) contradict
  the correct round-45 section (`stat-mods.md` "ReverseToHit and the THAC0/APR
  import") — the contest is resolved in favor of the latter + the ini.
- **Not bugs**: op 54 `fxToHitModifier` already implements the BG2 inversion in
  threshold form (its "IsReverseToHit is BG2-inert" comment is wrong, the code is
  right); ops 59/126/275 use plain STAT_MOD (no inversion upstream); CRE import
  seeds of IE_AC*MOD are raw signed writes (no inversion, `CREImporter.cpp:1294–1299`).
- **Fix landed this round**: op 0 generic/per-type writes and ops 33–37 now
  negate (the BG2 SUB arms); equip-effects/equip-real-disc/equip-stat-modifiers
  pins flipped (LEAT01 +2 vs missile/piercing, CLCK01-style +1 improves);
  the two stale spec claims corrected. The census inert set dropped 173/206
  (both registered). Roadmap consequence: port ALL branches behind feature
  flags instead of declaring limbs dead by hand.

## 2026-11-13 — round 308: @grb/engine launched; first faithful files (Region + Geometry, wave 0)

Owner confirmed the package shape: the faithful 1:1 core lives in
**`packages/engine`** (`@grb/engine`, zero-dep, mirrors the GemRB tree), beside
the working sim (strangler pattern, roadmap §2). First files through the full
per-file loop: `core/Region.h/.cpp` + `core/Geometry.h/.cpp` →
`packages/engine/src/core/{Region,Geometry}.js`, status `verified` (26 pins in
`packages/engine/test/`). Translation conventions fixed here for all future
files: upstream method names verbatim (PascalCase); operators → named methods
(`add`/`sub`/`iadd`/`isub`/`div`/`mul`/`equals`/`notEquals`/`less`); C++ int
division → `Math.trunc(a/b) | 0` (truncation toward zero **and** `-0`
normalization — C++ int has no negative zero; `Math.trunc(-1/16)` is `-0` in JS,
which fails strict equality and would leak into coordinates).

Quirks dug and kept (rule 10):

- **`BasePoint::operator<` is component-wise `<=`** (`Region.cpp:11–14`) — NOT a
  strict weak ordering; the lexicographic map ordering is the separate `Cmp`
  functor (`Region.h:66–71`). Both ported (`less` vs static `cmp`).
- **`pseudoAtan2` range is [−π/2, 3π/2), not wrap-normalized**
  (`Geometry.cpp:16–37`): the quadrant offset `q=2` for x<0,y<0 yields angles
  past π instead of negative ones. It is the DEFAULT angle source
  (`AngleFromPoints` exact=false), max error 0.1620° (pinned as a property over
  1080 samples). Float32 bit-reinterpretation ported via a shared
  Float32/Uint32 view + `Math.fround` at each C++ float step.
- **`intersectSegments` "rounded down" comment lies** (`Geometry.cpp:95–117`):
  the int cast truncates toward zero — kept, pinned with a (1.5,1.5)→(1,1) case.
- **`Region::Intersect` returns negative-size regions for disjoint rects**
  (`Region.cpp:161–169`) — no empty-rect normalization; pinned.
- **`PlotCircle` emits the final GenOctants after x passes y**
  (`Geometry.cpp:168–192`) — r=2 octant-0 sequence is (2,0),(2,1),(1,2);
  octant order is the fill-line contract (Geometry.h diagram).
- **`Size::IsInvalid` is non-positive** (`Region.h:133`), `PointInside` is
  half-open everywhere; `SearchmapPoint(Point)` truncates negatives toward zero
  (−1px → tile 0). `Distance` is deliberately sqrt-not-hypot (Geometry.h:24–38
  upstream comment: exact-integer range at IE map scales).

## 2026-11-13 — round 309: wave-0 foundations — faithful RNG (mt19937_64), globals/GFFlags, Debug, ie_types, versions

Second pass through the per-file loop; six more oracle files `verified`
(ledger 10.7% → 11.3%), plus honest dispositions for the C++ infrastructure.

- **RNG contest resolved — the sim's rng.js is NOT MT19937.** The full-port-plan
  map claimed "RNG.cpp → rng.js ✅ MT19937", but `packages/sim/src/rng.js` is a
  32-bit xorshift with `floor(rng()*sides)` rolls. Upstream is
  **`std::mt19937_64`** (`RNG.h:30`) + `std::uniform_int_distribution` /
  `std::bernoulli_distribution`. The faithful port now lives in
  `packages/engine/src/core/RNG.js`: BigInt 64-bit state, standard seeding
  (f=6364136223846793005, shift 62), tempering u=29/d=0x5555…, s=17/b=0x71D6…,
  t=37/c=0xFFF7…, l=43 — **pinned against the reference vectors** (seed 5489 →
  14514284786278117030, …, 10 consecutive exact 64-bit matches). The sim keeps
  its xorshift (behavioral reference, injected-RNG determinism); engine
  consumers will ride the faithful RNG as waves land.
- **Toolchain choice (distribution algorithms are implementation-defined):**
  the port pins **libstdc++ (GCC/Linux)** — GemRB's reference toolchain:
  downscale-with-rejection (`scaling = (2^64−1)/uerange`, `past = uerange*scaling`,
  draw until `< past`, divide). bernoulli = `generate_canonical<double,53> < p`,
  which for mt19937_64 is ONE draw / 2^64 (k=ceil(53/64)=1). Differential traces
  vs a GemRB build must use the same toolchain; a libc++ build would diverge in
  the distribution layer, not the engine.
- **RNG quirks kept** (RNG.h:36–60): min==max returns without a draw; the
  `rand() % -foo` rescue (min 0, max<0 → −rand(0,|max|)); min>max is an upstream
  assert → RangeError. Deviations: time-hash seeding (RNG.cpp:19–35) replaced by
  explicit injected seeds (default 5489, std's own); thread_local singleton →
  module instance + seedInstance().
- **globals.h ported**: the **GFFlags registry** (91 flags, order-is-value,
  transcribed mechanically from the enum) — the backbone of the "all variants
  behind flags" law; BitOp/SetBits (incl. the SET/NAND gemrb extensions; JS
  deviation: returns the new value, null on invalid op — numbers are values);
  strtol/strtoul base-0 parsing with type clamping (octal "08" stops at the 8;
  positives saturate then clamp, negatives wrap-to-huge then clamp).
- **ie_types.h ported**: ieStrRef hardcoded strrefs (INVALID=0xFFFFFFFF, BIO
  range, ALTREF, ROLL0–23), **ieVarsMap** (insertion-ordered case-insensitive
  variable map; the Create-duplicates-order quirk kept), MakeVariable (32
  SOURCE-char budget, whitespace counts against it), DiffMode (−1..11).
  versions.h (GAM/CRE/ARE version enums), errors.h, Debug.h/.cpp (DebugMode
  bitmask) likewise verified. 51 engine pins total.
- **Infrastructure dispositions** (ledger honesty): EnumFlags.h, fmt/core.h,
  win32def.h, exports.h, Platform.h, CocoaWrapper.h, attributes.h, Holder.h,
  Callback.h, PosixFile → `replaced` with per-file reasons (JS bitwise ops,
  template literals, ESM, GC, platform adapters); File.h + the Plugins/*
  interfaces → `seam` (platform fs / ESM-import contracts).

## 2026-11-13 — round 310: Core.cpp distance/range family + the full ie_stats registry (486 constants)

Wave 0 continues: `core/Core.cpp` and `includes/ie_stats.h` verified (ledger
11.3% → 11.9%; 64 engine pins).

- **ie_stats.h transcribed mechanically** — all 486 active defines (the 4
  commented-out iwd2 unknowns skipped), upstream order preserved, composite
  expressions (`STATE_CANTMOVE`, `_DEAD_STATES`, `AL_TRUE_NEUTRAL`, …) get
  `>>> 0` because JS bitwise ops yield signed int32 while the ie* stats are
  unsigned. Spot-pinned: STATE_MINDLESS stays 0x80102025 (positive),
  STATE_CANTMOVE 0x180fe9, _DEAD_STATES 0x0fc0. This is the stat vocabulary
  every later wave reads (IE_EA 234, IE_HITPOINTS 0, IE_MINHITPOINTS 83, …).
- **Core.cpp ported with the upstream approximation chain**: WithinRange's
  angle rides `AngleFromPoints`' DEFAULT pseudoAtan2 (Core.cpp:202), Distance
  is truncated `std::hypot` (:38 — not Geometry.h's sqrt form; they agree at
  map scales per the upstream comment), circle factors 4 (PersonalDistance)
  and 14 (SquaredPersonalDistance) with the int32 cast kept. The sim's
  behavioral versions (combat.js feetToPixels/withinRangeFeet) use exact atan2
  - the ellipse inequality — a documented sim deviation; the engine keeps the
    upstream chain, so engine-vs-sim range checks can differ by sub-pixel
    rounding at boundaries. Overloads (Point vs Scriptable first arg) merge into
    one function dispatching on `.Pos`; PersonalLineDistance's float out-param
    becomes `{distance, proj}`.
- **Float32 boundary quirk found and pinned**: at exactly 12px vertical,
  `Feet2Pixels(1, 3π/2)` = 11.999999 (1/144 is inexact in float32), so
  WithinRange is FALSE at the vertical 1-foot boundary while the horizontal
  16px boundary is inclusive (1/256 is exact). Upstream has the same asymmetry;
  the port reproduces it and the test pins it (core.test.js).
- **TimeStruct ported** (Interface.h:100–117 + ReadGameTimeTable
  Interface.cpp:895–914): GetHour uses defaultTicksPerSec (15), NOT the
  configurable ticksPerSec; hour/day hardcoded 300s/24h upstream. BG2 factory
  values measured from unhardcoded/bg2/gametime.2da (ROUND 6, TURN 60,
  ATTACK_ROUND 100, FADE_RESET 150, FADE_DEFAULT 20). Schedule's half-hour
  offset pinned: bit 0 = game clock 00:30–01:29, 00:00 wraps to bit 0 via
  negative-modulo truncation (C++ semantics, JS matches).
- **EARelation matrix pinned** incl. the non-actor-owner = EA_ENEMY rule and
  the 30/200 cutoff edges; ScriptableType + EAR_* constants land in Core.js
  provisionally (they move when Scriptable.h/Interface.h port).

## 2026-11-13 — round 311: wave-0 color/palette/hash stack + 7 constant headers (14 files verified)

The biggest wave-0 batch yet: ledger 11.9% → 12.6%, 83 engine pins.

- **Constant headers transcribed mechanically** (same method as ie_stats):
  damages.h (27: DAMAGE_* types incl. the iwd2 value aliases + DL_* levels),
  overlays.h (34: OV_* with OV_WISP=OV_SPELLTRAP=2 game alias), ie_cursors.h
  (32: cursor ids, MASK 127/GRAY 128, WAY=INFO2 PST alias), defsounds.h (27:
  defsound.2da symbols), voodooconst.h (existence delay 300, dialog range 15),
  SClassID.h (52 resource class IDs + PLUGIN_BASE_VERSION 0xABCE000 + the 9
  plugin ids), ie_feats.h (75 feat indices + count 96 — matches the sim's
  r292 feat bitfield). All spot-pinned in constants.test.js.
- **RGBAColor.h — upstream bug kept**: the value-returning operators build
  `Color(r, b, g, a)` through the (r,g,b,a) ctor, so **+,-,/ swap g and b**
  (RGBAColor.h:36–49). +=/*= mutate members directly (r+=, b+=, g+=) — NO
  observable swap there (the round's first test draft got this wrong; the
  port was right). uchar wrap mod 256 on every channel write; int division;
  ColorOrange is {ff,ff,00} = yellow upstream, kept. Packed()/FromBGRA/ARGB/
  ABGR are correct and pinned.
- **MurmurHash3_32** (core/MurmurHash.cpp): GemRB's simplified incremental
  variant — one Feed per uint32 word, finalization XORs calls*4 (not a byte
  length). Ported with Math.imul + >>>0 at every overflow point and
  **cross-checked against an independent BigInt implementation** in the test
  (different numeric representation, 6 word-sequence cases). This is the
  palette versioning hash.
- **Palette** (core/Palette.cpp): gradient ctor keeps the IE transparency
  quirk — index 0 = (0,255,0,0) transparent green, indices 1–255 a back→color
  lerp clamped 255 with alpha forced opaque (the SDL2 FIXME). Equality is
  VERSION equality (Murmur over all 256 Packed() words); TranslucentShadowColor
  sets index-1 alpha 128/255 (disable sets 255, not the original alpha —
  pinned). RGBModifier (NONE/ADD/TINT/BRIGHTEN) ported.
- **CircularBuffer** (includes/CircularBuffer.h): Append(unique) erases-then-
  pushes-back (move-to-back recency), evicts the FRONT at capacity; Retrieve
  remaps index 0 = newest, out-of-range → shared default. **RCCache**
  (core/Cache.h): refcount semantics kept (initial 1, GetResource bumps,
  DecRef(remove) evicts at 0, floor at 0, −1 absent); upstream RefCount()
  reads a non-existent `RefCount` member (capital R, Cache.h:92) — a template
  that would not compile if instantiated; ported as the obvious intent.
- **Predicates.h → replaced**: And/Or compound predicate templates are JS
  function composition (`p1(x) && p2(x)`); no runtime machinery to port.

## 2026-11-13 — round 312: WAVE 0 COMPLETE — stream layer, Bitmap, strrefs/opcode_params; fmt reclassified

**Wave 0 (foundations) is closed**: every wave-0 `port` file is `verified` or
honestly dispositioned (ledger 12.6% → 15.1%; 95 engine pins). The faithful
engine now has its I/O foundation, and wave 1 (data classes) is next.

- **Streams ported** (DataStream/MemoryStream/SlicedStream): the exact read
  laws — no partial reads ("partial reads are evil"), LE scalars with
  sign-extension at the source width, ReadResRef/Variable NUL-terminate then
  RTrim the `"\n\t\r "` set (String.h:22 — NOT nulls; FixedSizeString is
  C-string terminated), ReadPoint = 2×int16 / ReadSize = 2×uint16 / ReadRegion
  asPoints subtracts the origin, ReadLine's CRLF peek-back + lone-CR + tab→space
  - the maxlen-0 size_t-underflow unlimited quirk. Encryption: 0xFFFF marker,
    size −= 2, XOR key[(Pos+i)&63] — the key is REUSED from @grb/core encr.js
    (verified vs IESDP); @grb/engine now peer-depends on @grb/core (roadmap §2
    reuse law). MemoryStream seek END is size − newpos (subtraction); SlicedStream
    supports CURRENT/START only; SliceStream's ≤16384-byte threshold reads small
    windows into memory (the BIF mechanism).
  * **JS deviations**: signed readers return null on error (C++ separates the
    length return from the out-param; a legitimate −1 value must not collide
    with the Error sentinel); the sentinel export is named StreamError (an
    `Error` binding shadows the global constructor — caught by the tests);
    file transports (FileStream/MappedFileMemoryStream) are the platform seam:
    hosts fetch bytes, the engine wraps them in MemoryStream (no sync file I/O
    in browsers). FileCache → replaced (the core scheduler caches).
- **Bitmap.h ported**: 1-bit LSB-first packing (bit i → byte i/8, bit i%8),
  Point index y*w+x, GetAt's out-of-bounds oobval (the fog-edge law),
  ceil(w*h/8) storage. This is the explored/fog mask structure.
- **strrefs.h (201 HCStrings indices) + opcode_params.h (174 defines + 73 PI
  portrait icons)** transcribed mechanically — the feedback-string and
  opcode-parameter vocabularies (RPD/COND/EYE/SS; PI aliases like STUN=TENSER=55
  kept).
- **fmt/ reclassified (14 files, ~16k LOC)**: the vendored fmtlib (Victor
  Zverovich, MIT) is third-party formatting infrastructure, not GemRB behavior
  → `replaced` (JS template literals). plugindef.h → replaced (ESM imports).
  This is ledger honesty, not porting: the must-port denominator dropped and
  the percentage rose accordingly.

## 2026-11-13 — round 313: WAVE 1 begins — Effect + Item records (the data-class core)

First wave-1 slice: `core/Effect.h/.cpp` + `core/Item.h/.cpp` verified
(113 engine pins; ledger advances). These are the records every importer fills
and every subsystem reads.

- **Effect** (the spell-like effect record, == ITMFeature == SPLFeature): all
  ~45 fields verbatim, the FX_TARGET/FX_DURATION/FX_RESIST/SF vocabularies
  (JUST_EXPIRED 11, ABSOLUTE 0x1000, MAX_TIMING_MODE 12). The C++ union
  (ResourceGroup overlaying VariableName) becomes two fields with IsVariable
  deciding which is authoritative — copy/equals branch exactly as upstream
  (and both skip unknown2). SetPosition/SetSourcePosition only write an INVALID
  point; the class defaults Pos/Source to (0,0) and the IMPORTERS invalidate
  (EFFImporter.cpp:112–113, EffectQueue.cpp:320) — dug, not assumed.
  HasDuration is modes 0/3/4 only (not 10/ticks). Persistent: StoreLocalVariable
  (0xbb, bg2/effects.ids:189) always saves; equipped/delay-unsaved/permanent-
  unsaved/just-expired never; ABSOLUTE with Duration==gameTime+1 is the
  continuously-reapplied instant (bg1 helm04) — not saved. PrepareDuration's
  +1 zero-duration quirk (apply once) kept.
- **Item + ITMExtHeader**: the 56-byte extended header record (DamageBonus
  signed — "this must be signed!!!"), all flag/recharge/location/attack/target/
  charge vocabularies (UNSELLABLE=CRITICAL|STOLEN, ADAMANTINE=INV_USABLE shared
  bit). Pure methods exact: name/desc signed-strref fallback, weapon/equipment
  header selection (0xffff invalid, -1 melee/-2 ranged dispatch), average
  damage int division, GetCastingDistance. **UseCharge dug**: GetExtHeader is
  checked FIRST (out-of-range header → 0, no consumption); the slot clamp
  (header≥3 / <0 / MaxStackAmount → slot 0) only runs for a valid header — the
  negative-header case is the weapon dispatch. Two test drafts got this wrong;
  the port was right.
- **Service injection for the global-core reads**: GetEffectBlock /
  GetProjectile / BuildGlowEffect / GetDamageOpcodesDetails read `core` /
  EffectQueue / ProjectileServer upstream (waves 2–3/6). Ported 1:1 with an
  injected `services` object (casterLevel=miscrule ITEM_CASTERLEVEL 10,
  overrideTarget, applyEffectQueue, makeQueue, getProjectileByIndex,
  getPalette32, createEffect, resolveEffect, damageInfoMap, getString); default
  resolvers use the BG2 effects.ids values (Damage 0xc, Color:PulseRGB 0x9)
  until EffectQueue::ResolveEffect lands. The SELF-vs-projectile split, the
  RechargeFlags→SourceFlags stamp, and the PST pulse glow (PAL32[16]→RGB,
  speed 128<<16) are pinned with stub services.

## 2026-11-13 — round 314: Spell record (wave 1) — the IE_SPELL_TYPE_SONG quirk

`core/Spell.h/.cpp` verified (123 engine pins). The .spl record completes the
Effect/Item/Spell data-class trio every importer and subsystem reads.

- **Spell + SPLExtHeader** verbatim; SPL_FLAGS usability registry (exported
  under that name to avoid colliding with Effect.js's SF save flags — upstream
  uses SF_ for both), IE_SPL types (ITEM 0…SONG 5), NUM_SPELL_TYPES 6.
- **Pure methods exact**: GetExtHeader forces header 0 under SIMPLIFIED_DURATION
  _before_ the bounds check (so getExtHeader(9) returns header 0, not null);
  GetHeaderIndexFromLevel's RequiredLevel scan (simplified → level is the
  index); GetCastingDistance = min(header Range, visual range), TARGET_DEAD →
  0x7fffffff, level floored at 1; ContainsDamageOpcode breaks after header 0
  when simplified; ContainsTamingOpcode ignores casting_features.
- **QUIRK KEPT — IE_SPELL_TYPE_SONG = 3** (Spellbook.h:53): GetEffectBlock's
  song-duration branch compares SpellType (an IE_SPL_* value) against 3, which
  is PSION, not SONG (5). The branch fires for psion spells; songs are
  untouched. Upstream bug, GemRB is the oracle — pinned both directions.
- **Taming opcodes dug** (EFFECT_TAMING EffectDesc flags, FXOpcodes.cpp): BG2
  set = {32 Cure:Death, 192 FindFamiliar, 214 CastFromList, 232
  CastSpellOnCondition, 234 CreateContingency, 256 Sequencer:Store, 257
  Sequencer:Create}. PEF_LINE = 16384 (Projectile.h:80, scorcher).
- **Service-injected methods** (same pattern as Item): GetEffectBlock (the
  CasterLevel/InventorySlot 0xffff/SourceFlags+SF_HOSTILE/CasterID/SpellLevel
  stamps, PST-friendly = !(Hostile&4), simplified-duration TimePerLevel hack,
  AdjustPSTDurations spldurat override, mage/priest duration-mod stats 53/54,
  splfocus save bonuses, target override, SELF split); AddCastingGlow (BG2
  CHA_{g}{t}{nn} vs BG1 CAS_P{t}{min(cgsound,9)}{g} naming, gender sound
  selection, op 140 ABSOLUTE glow); GetProjectile (the iwd scorcher 108/PEF_LINE
  3d6 payload hardcode). Defaults use BG2 effects.ids values until the wave-3
  EffectQueue resolver lands.

## 2026-11-13 — round 315: Store complete + Inventory record layer (wave 1)

`core/Store.h/.cpp` verified; `core/Inventory.h` partial (record layer) —
131 engine pins, ledger advances.

- **Store** (shops/temples/pubs/bags): StoreType/StoreActionType/
  StoreActionFlags enums, STOItem/STODrink/STOCure records. All methods 1:1:
  the **AcceptableItemType** flag matrix (undroppable→None, unstealable→~Steal,
  unidentified→|ID, store Buy/Sell gates, pc-only destructible/critical/stolen
  rules, BuyCrits/Fence overrides, SELLABLE_CRITS_NO_CONV feature, purchased-
  category filter that still allows ID); trigger-aware stock (IsItemAvailable
  evaluates the Condition against the selected PC, GetRealStockSize/GetItem/
  FindItem honor it); the **RechargeItem bag/flag truth table** (bag XOR
  ~ReCharge flag, SHOP_RECHARGE feature, missing header zeroes the usage);
  IdentifyItem (LoreToID <= store Lore, bags never identify); the **AddItem
  stack-merge law** (infinite supply no-op, non-stack ++, same-size ++,
  differing-size round-up division, new stacks stored as count=charges/usage=1
  — the bg2 behavior); RemoveItemByName partial-count vs full-remove.
  GetOwner() is declared upstream but never defined (dead declaration) —
  GetOwnerID/SetOwnerID are the live accessors.
- **Inventory record layer**: CREItem (Weight −1 invalid default, Usages[3],
  CopySTOItem, ResolveExpiry's days→hour+255 marker with the >255
  already-converted guard) + the IE_INV_ITEM flag bits (EQUIPPED=SELECTED=0x40
  shared bit, the gemrb-extension flags), SLOT bitfield (ANY 32767/INVENTORY
  32768/ALL 65535/UMD), ASI return codes, EQUIP flags, ieInventoryType. The
  full Inventory class (Inventory.cpp, 2236 LOC) is the next wave-1 slices.
- Service injection continues the Item/Spell pattern: gamedata GetItem/
  FreeItem, HasFeature, getSelectedPC arrive via `services`; the logic is
  ported verbatim and pinned with stubs.

## 2026-11-13 — round 316: Inventory core storage slice (wave 1)

`core/Inventory.cpp` partial — the core storage/query/weight/add/remove/merge
slice (~30 methods) verified; 143 engine pins. The equip/weapon-animation
methods are the next slice.

- **Static slot configuration** (Inventory.cpp:27–40, 1166–1290): the
  SLOTTYPE.2DA-driven indices (HEAD/ARMOR/SHIELD/MELEE±LAST/RANGED/QUICK/INV/
  FIST/MAGIC/LEFT) as module state with Init + setters/getters; the IWD2
  weapon-set quickslot mapping (HAS_WEAPON_SETS feature, slot/2 ↔ quick*2).
- **Weight law** (CalculateWeight): cached Weight −1 resolves from the Item;
  non-MOVABLE items become UNDROPPABLE (the BG2 portal key); cached weights
  clear ACQUIRED; stack count multiplies (Usages[0] when MaxStackAmount);
  Owner.SetBase(IE_ENCUMBRANCE). Dug: ACQUIRED is transient — set by
  AddSlotItem then cleared by CalculateWeight for cached-weight items.
- **Queries**: HasItemInSlot/IsSlotEmpty/HasItemType (the 256-bit ItemTypes
  mask)/CountItems (stacks by heap, fist skipped for "")/HasItem (creFlags +
  IE_ITEM flags, negate bits 1/2)/FindItem (flags^UNDROPPABLE mask,
  NO_DROP_CAN_MOVE feature, skip count).
- **Mutation**: KillSlot (HEAP splice vs CREATURE null-out + ItemExcl/ItemTypes
  clear), RemoveItem (stack split vs full), RemoveItem-by-ref (the
  flags^UNDROPPABLE transfer mask), DestroyItem (reverse scan, count cap,
  stacked partial), SetSlotItem, AddSlotItem (heap dump, specific slot with
  WhyCantEquip gate, merge, autoequip skipping the magic slot + disabled quick
  slots), TryEquipAll, AddStoreItem (PurchasedAmount loop, STOLEN on steal
  non-PST, stock decrement, infinite supply), MergeItems (max-stack chunk
  clamp, PARTIAL/SUCCESS), ItemsAreCompatible.
- **Upkeep**: DepleteItem (CRITICAL spared, IE_INV_DEPLETABLE mask, weapons
  spared when flags 0), ChargeAllItems (RECHARGE flag, hours cap),
  FindCandidateSlot, InBackpack, IsSlotBlocked (shield/IWD2 offhand),
  GetShieldSlot/GetEquippedSlot (IW_NO_EQUIPPED → fist, IWD2 arithmetic),
  ResolveItemExpiry/CheckExpiry (the +255 marker), CopyFrom (undroppable
  simulacrum guard).
- **Service injection** continues the pattern: gamedata GetItem, HasFeature,
  QuerySlotType/Effects, store count, displaymsg, and the equip hooks
  (whyCantEquip/equipItem/breakItemSlot/removeSlotEffects/cacheAllWeaponInfo)
  arrive via `services` with permissive defaults; the equip slice fills them.
  CREItem↔STOItem circular import (Store↔Inventory) resolves at call time.

## 2026-11-13 — round 317: the time subsystem — Calendar + GlobalTimer (wave 1)

`core/Calendar.h/.cpp` + `core/GlobalTimer.h/.cpp` verified (152 engine pins).
The real-time clock foundation the tick loop rides.

- **Calendar**: months.2da-driven (days-per-month + name strrefs, daysInYear
  sum). GetCalendarDay = date % daysInYear then subtract month lengths (+1).
  GetMonthName sets the DAY/MONTHNAME/MONTH script tokens. **Quirk kept**: the
  month counter increments only when days[i] != 1, so a single-day festival
  does not advance the number — the festival day and the following month share
  the same MONTH value (the festival "borrows" the next month's number).
- **GlobalTimer**: the fade/shake/viewport state machine. IsFading (fadeTo ||
  fadeFrom != fadeFromMax), ViewportIsMoving (shake || goal != currentVP),
  SetMoveViewPort (center offset, instant when speed 0), DoStep (pan lerp
  magnitude = count*speed, snap when d <= magnitude; shake additive and
  unbounded by map edges, RandomPoint), UpdateViewport (ms interval =
  1000/ticksPerSec gating), DoFadeStep (the fade-to/from alpha math +
  fadeOutFallback expiry), SetFadeToColor/SetFadeFromColor (0 reuses
  lastFadeDuration), SetScreenShake (abs vec, count+1, goal init at speed
  1000). Update orchestrates the tick: fading/shaking blocks script updates
  (but still fog/projectiles + realTime), DF_FREEZE_SCRIPTS (8) dialog blocks
  scripts, else fog/effects/projectiles + AdvanceTime + banter/comment/bored.
  Host reads (GameControl viewport, WindowManager fadeColor, Game/Map updates,
  GetMilliseconds, TimeStruct) injected via services; the counter law is 1:1.

## 2026-11-13 — round 318: the 2DA Table API + resource-loader contracts (wave 1)

`core/TableMgr.h` + the seven resource-loader headers verified (158 engine
pins). The 2DA decode path was already ported byte-exact in @grb/core
(Table2da/parse2da, mirrored from 2DAImporter.cpp); this round adds the
faithful QUERY interface and the loader contracts.

- **Table** (Table.js): the TableMgr interface over a core Table2da — reuse,
  don't duplicate (roadmap §2). GetRowCount/GetColNamesCount/GetColumnCount,
  QueryField (numeric + named overloads, "*"→default), QueryDefault,
  GetRow/ColumnIndex (case-insensitive, npos), GetRow/ColumnName (""→oob),
  FindTableValue (numeric strict / string case-insensitive), and the typed
  QueryFieldUnsigned/Signed/AsStrRef routed through the engine's
  strtounsigned/strtosigned (with bit-width clamping). @grb/core now exports
  Table2da (minimal public addition).
- **Resource-loader contracts** (ResourceMgr.js): ImporterBase + ItemMgr/
  SpellMgr/StoreMgr/EffectMgr/ActorMgr/AnimationMgr/WorldMapMgr. These are
  abstract interfaces (Plugin subclasses); the concrete decode lives in the
  core importer parsers. ItemMgr is the only one with data members — the
  tooltip/itemexcl/itemdial AutoTables (ItemMgr.cpp:14–19). Abstract methods
  are prototype methods that throw (class fields would shadow subclass
  overrides — caught by the test).

## 2026-11-13 — round 319: WorldMap — the travel-distance graph (wave 1)

`core/WorldMap.h/.cpp` verified (168 engine pins). The WMP runtime data model
(the decode is in @grb/core wmp.js).

- **WMPAreaEntry/WMPAreaLink** records + WMPDirection (NORTH 0/WEST 1/SOUTH 2/
  EAST 3, NONE 0xff) + WMP_ENTRY status flags (WALKABLE=VISIBLE|ACCESSIBLE,
  PASSABLE adds VISITED). GetAreaStatus's KNOW_WORLD reveal (not when saving);
  GetMapIcon's frame law (accessible→0, visited→4, both→1, neither→2; cycles
  <5 → single-frame 0); caption/tooltip lazy GetString cache.
- **GetArea** three-pass lookup (AreaName, AreaResRef, FLEXIBLE_WMAP rounded
  subarea ar4101→ar4100 with diff<100); **FindNearestEntry** decrements the
  numeric suffix to the 1000 boundary (AR8001-style entries).
- **CalculateDistances** — the BFS relaxation: Distances/GotHereFrom arrays,
  per-direction link ranges, first-seen-link dedup, WALKABLE gate,
  DistanceScale×4 cost, unsigned compare for "nonexisting distance is biggest".
  NONE direction skips pathfinding (returns 0, Distances stays empty —
  GetDistance after is upstream UB, not modeled).
- **GetEncounterLink** walks GotHereFrom back to the source (WhoseLinkAmI),
  rolls EncounterChance > RAND(0,99) from the source end; **SetEncounterArea**
  inserts a temporary midpoint area (pos averaged, two half-distance links per
  direction, IconSeq −1); **ClearEncounterArea** splices them back out.
- **UpdateAreaVisibility** (current visited+visible+accessible, ADJACENT
  neighbors revealed), **UpdateReachableAreas** (worlde.2da var→area globals),
  InsertAreaLink's global index shift, **WorldMapArray** (FindAndSetCurrentMap).
  Host reads (GetString/HasFeature/worlde/game globals/icon BAM/encounter RNG)
  injected via services.

## 2026-11-13 — round 320: GameData facade (caching/table slice) — wave-1 data foundation complete

`core/GameData.h/.cpp` partial (the caching + 2DA-rule slice verified, 176
engine pins); the I/O plumbing files dispositioned to their core/platform
counterparts. **Wave 1's data-class foundation is now complete** — the
remaining partials (Spellbook, Inventory-equip, EffectQueue, GameData-animation,
SaveGameIterator) are behavioral depth that rides on Actor (wave 2).

- **GameData** (GameData.js): the central data-access facade. RCCache for
  items/spells (GetItem/FreeItem refcount semantics), Maps for
  effects/tables/stores; LoadTable caching; GetEffect returns a fresh clone of
  the cached effect; GetStore/SaveStore/SaveAllStores. The 2DA rule helpers:
  GetMiscRule, GetReputationMod (reputation/10−1 clamped 0..19), GetSpecialSpell
  /CheckSpecialSpell (splspec flags: Identify always disabled, Silence gate,
  Surge nesting guard), GetSurgeSpell (wildmag), GetWeaponStyleBonus (stylbonu
  row "<STYLE>-<stars>"), GetWSpecialBonus (wspecial, stars clamped),
  GetBonusSpells (mxsplwis/mxsplbon by RULES_3ED), GetWeaponStyleAPRBonus
  (wspatck ×2 encoding: negative −2x−1, positive 2x), GetItemAnimation. The
  upstream "static ignore" latches become per-instance fields. Resource
  transport injected (loadTable/Item/Spell/Effect/Store, getReputation,
  hasFeature, getMaximumAbility). Vocabularies: SevenEyes, WS/WSB weapon
  styles, SpecialSpell flags.
- **I/O plumbing dispositioned** (reuse, don't duplicate): ResourceManager +
  DataFileMgr → @grb/core scheduler.js + platform adapters (seam);
  SaveGameIterator → platform fs + core sav.js (seam); DirectoryImporter →
  core directory-source.js (seam). These are the resource pipeline already
  ported behaviorally in core.

## 2026-11-13 — round 321: WAVE 2 begins — Scriptable base state slice

`core/Scriptable/Scriptable.h/.cpp` partial — the base state/accessor/trigger/
timer/action-queue slice verified (184 engine pins). Scriptable is the base
for Actor/Door/Container/InfoPoint/Area; the executor + spellcasting methods
ride on GameScript (wave 4) and are abstract here.

- **Vocabularies**: SCR_* script slots (MAX_SCRIPTS 8, AI_SCRIPT_LEVEL 4),
  PORTAL__, TRAP__/TRAVEL_PARTY/INFO_DOOR trigger flags, IF_* internal flags
  (RUNFLAGS, STOPATTACK composites), CT_* travel returns, XP_* bonus types,
  the full trigger_* ID table, TEF_PROCESSED_EFFECTS.
- **TriggerEntry/StoredObjects** records (LastSpellOnMe 0xffffffff default).
- **Construction**: globalActorCounter starts 10000 (module state +
  resetGlobalActorCounter test seam); actor flags VISIBLE|USEDSAVE (+ACTIVE if
  START_ACTIVE), non-actor ACTIVE|VISIBLE|NOINT; the oncreation trigger calls
  ImmediateEvent → IF_FORCEUPDATE is set at construction (faithful — caught by
  the test). resetCastingState + clearTriggers + oncreation.
- **Methods**: GetLocal (ieVarsMap), SetScriptName (MakeVariable), SetDialog
  (empty no-clear), flags (hide/unhide/interrupt/noInterrupt/activate/
  deactivate/immediateEvent), triggers (add/match/getMatching with notflags/
  clear, SetLastTrigger gated on TF_SAVED), action queue (add/addInFront/
  getNext/pop/release/ClearActions skipFlags-3 uninterruptible preservation),
  timers (start/active/expired one-shot consume), GetVisualRange (pst/non-actor
  → VOODOO 28, actor → IE_VISUALRANGE), AuraPolluted (improved alacrity
  cleanses), IsPC (EA<=CHARMED), GetName, SetPos (Pos + SMPos).
- Stat-dependent methods call this.getStat/getLongName/hasMovementInProgress
  (abstract in the base, provided by Actor/Movable subclasses). Host reads
  (HasFeature/GameTime/trigger flags/area lookup) injected.

## 2026-11-13 — round 322: Orientation + Selectable + Movable state slice (wave 2)

`core/Orientation.h` + `Selectable.h/.cpp` verified; `Movable.h/.cpp` partial
(movement-state slice) — 193 engine pins. The Scriptable→Selectable→Movable
inheritance chain is now in place for Actor.

- **Orientation.h**: the 16-orientation compass (S=0 clockwise, MAX_ORIENT 16)
  - SixteenToNine/Five maps + the helpers (clamp/next/prev/reflect/flip/
    reduceToHalf). GetOrient reverses Y for the game coordinate system and rides
    AngleFromPoints (pseudoAtan2 default); GetNextFace slow-turns one step;
    OrientedOffset maps face→(x,y) sign.
- **Selectable**: CircleSize2Radius ((size−1)×4, floor 3), IsOverCircle (size<2
  → ±8/±6 half-open box, else IsWithinEllipse(size−1)), Select's 0x80
  unselectable guard, SetCircle (overColor = color halved, alpha kept).
  DrawCircle is host presentation (omitted).
- **Movable** state slice: the MovementState machine (NoMovement/
  FindPathScheduled/PathSearchFailed/Moving) with the documented invariant
  (Moving ⇒ non-empty path; FindPathScheduled keeps walking the previous path;
  HasMovementInProgress = Moving||Scheduled). IE_ANI stance IDs (CharAnimations.h,
  RUN=HIDE=15), MAX_ANIMS 19, MAX_PATH_TRIES 8. SetStance (death guard via
  IF_REALLYDIED, invalid→AWAKE, random attack animation by AttackMovements
  chances), SetOrientation (slow keeps current), ClearPath (reset destination
  to Pos, walk/run→AWAKE, drop NORETICLE, state→NoMovement), Stop, Backoff
  (running vs walk randomBackoff ranges), GetMostLikelyPosition (halfway path
  node + (8,6)). The pathfinding behavioral methods (DoStep/WalkTo/
  ScheduleFindPath/OnPathCalculated/BumpAway/RandomWalk) ride on the PathFinder
  and land in the movement slice.

## 2026-11-13 — round 323: Actor stat-system slice (wave 2)

`core/Scriptable/Actor.h/.cpp` partial — the stat-storage + accessor slice
verified (202 engine pins). Actor extends Movable; the PCF bodies,
RefreshEffects, combat, and the rest of Actor land in subsequent slices.

- **Stat storage**: BaseStats/Modified/PrevStats arrays (MAX_STATS 256,
  stat_t = ieDword unsigned, MAX_LEVEL 128, MAX_FEATV 0xFFFFFFFF).
- **Accessors 1:1**: GetStat (Modified, oob→0), GetSafeStat (PrevStats wins
  when present — the "final not partial" law), ClampStat (maximum_values
  table, IE_SANCTUARY bitfield exception, negative-not-clamped via the signed
  compare), SetStat (clamp + PCF dispatch on change), GetBase (oob→0xffff),
  SetBase (preserve the Modified−Base diff, PCF gated on IF_INITIALIZED),
  SetBaseNoPCF, SetBaseBit.
- **Tables transcribed mechanically**: maximum_values (256 entries,
  Actor.cpp:1504–1521) and the PCF name registry (51 named functions,
  Actor.cpp:1525–1556). PCFs are registered via registerPCF — the PCF slice
  wires the bodies (pcf_hitpoint, pcf_stat_str, pcf_ea, …).
- **Unsigned law**: stat_t is ieDword, so ClampStat coerces Value >>> 0 at
  entry (C++ converts at the call site); a −5 input becomes 4294967291 and is
  not clamped (the (signed)Value > 0 guard). Caught by the test.

## 2026-11-13 — round 324: Actor PCF / RefreshEffects slice (wave 2)

`core/Scriptable/Actor.cpp` PCF slice verified (209 engine pins). Builds on the
round-323 stat system.

- **GetAbilityBonus** (Actor.cpp:10382): the AD&D modifier value/2 − 5 (default
  reads the current stat).
- **ResetStats** (Actor.cpp:2669): captures prev (BaseStats on init, Modified
  otherwise), sets IF_INITIALIZED, PrevStats, Modified = BaseStats. The
  spellbook/AC/ToHit/projectile cleanup is an injected resetCleanup hook.
- **HP PCFs**: pcf_hitpoint (clamp to max/min — maxhp 0 means no clamp, the
  ERWAN.CRE quirk; Die at <= 0; checkHP==2 and IF_REALLYDIED skip),
  pcf_maxhitpoint (arm the delayed-HP timer), pcf_minhitpoint, SetBaseHP.
- **pcf_stat** (death-on-zero-stat via DEATH_ON_ZERO_STAT feature + the
  MinimumBaseStats effect guard, else floor 1) + the six ability wrappers
  (str/dex/con/int/wis/cha). registerDefaultPCFs wires the 9 core PCFs.
- **applyHasteApr** (the RefreshEffects haste tail, Actor.cpp:2837): STATE_HASTED
  → improved ×2 / normal +1-round-down / weak round-up on IE_NUMBEROFATTACKS.
- **dispatchPCFs** (Actor.cpp:2857): the post-change loop — first fires all,
  otherwise only changed stats. Die/VerbalConstant are injected hooks (the full
  Die method + RefreshEffects ordering with fxqueue/AC/PCStats are later slices).

## 2026-11-13 — round 325: EffectQueue queue-management/query slice (wave 3)

`core/EffectQueue.h/.cpp` partial — the container + timing + query slice
verified (217 engine pins). The opcode-dispatch ApplyEffect/AddEffect gates
(resistance/level/bounce/immunity + handler dispatch) are the next slice.

- **Vocabularies**: FX_RESULT (ABORT 0/APPLIED 1/PERMANENT 2/NOT_APPLIED 3/
  INSERT 4), RL_* remove-level flags, BNC__/IMM__ bounce/immunity bits,
  EFFECT_FLAGS (REINIT_ON_LOAD 8, NO_ACTOR 4, TAMING 64, …), MAX_EFFECTS 512.
- **Timing classification** (EffectQueue.cpp:267–305): the fx_prepared/
  fx_removable/fx_live/fx_triggered tables + delayType/isRemovable/isLive/
  triggeredEffect. The helpers mask the low byte (upstream takes ieByte,
  truncating the ABSOLUTE 0x1000 bit) — pinned.
- **Container**: addEffect (push/insert), removeEffect (content match via
  Effect.equals), createEffect (FX_TARGET_SELF, ProbabilityRangeMax 100, Pos
  invalid, 0xffffffff→null), createEffectCopy, modifyAllEffectSources.
- **Query family** (the MATCH_OPCODE+MATCH_LIVE_FX macros → predicates):
  hasOpcode/hasEffect (EffectRef resolver injected)/hasOpcodeWithParam/
  hasOpcodeWithParamPair (param1 0 wildcard)/hasOpcodeWithResource/
  countEffects (0xffffffff wildcards + resource/source filters).
- **Removal**: removeAllEffects(opcode)/WithProjectile/RemoveEquippingEffects
  (slot + INSTANT_WHILE_EQUIPPED) mark JUST_EXPIRED; removeExpiredEffects
  (duration vs permanent, overflow guard); removeAllNonPermanentEffects
  (isRemovable); cleanup sweeps tombstones; applyAllEffects (REINIT_ON_LOAD →
  first=1, injected applyEffect/opcodeFlags).

## 2026-11-13 — round 326: EffectQueue.ApplyEffect dispatch (wave 3)

`core/EffectQueue.cpp` ApplyEffect verified (225 engine pins). The timing
transition + opcode dispatch — the behavioral heart of the effect system.

- **needPrepare/isEquipped** tables (fx_relative/fx_equipped, EffectQueue.cpp:
  250–264) added to the timing classification.
- **ApplyEffect** (EffectQueue.cpp:1127–1284) ported 1:1: JUST_EXPIRED/opcode-
  overflow early exits; first-apply (FirstApply=1, SetPosition only-if-invalid,
  the gemrb stat-based chance ProbabilityRangeMin==100 → read the stat,
  CheckResistances gate, SF_HOSTILE→AttackedBy, NeedPrepare duration preparation
  with the INSTANT_LIMITED→ABSOLUTE / INSTANT_LIMITED_TICKS inTicks / pst
  variants); the DelayType switch (Delayed trigger via TriggeredEffect +
  SecondaryDelay re-prepare, Duration expiry, Permanent); the EffectDesc lookup
  (unknown→ABORT), EFFECT_NO_ACTOR targetless gate, first-apply display string,
  SF_LIMIT_EFFECT_STACKING skip; the result switch (APPLIED keeps, ABORT/
  NOT_APPLIED→JUST_EXPIRED, INSERT/PERMANENT→JUST_EXPIRED if INSTANT_PERMANENT).
- **Injected services**: getOpcodeDesc ({flags,fn,strref}), checkResistances,
  attackedBy, displayString, hasOpcodeWithSource, hasEffectWithParamPair,
  pstflags. The opcode handlers themselves are the FXOpcodes plugin (next
  slice); CheckResistances + the AddEffect level/bounce/immunity gates follow.

## 2026-11-13 — round 327: EffectQueue resistance pipeline + AddEffect target dispatch (wave 3)

`core/EffectQueue.cpp` resistance + dispatch slice verified (232 engine pins).

- **CheckProbability** (d100 in [Min,Max] inclusive), **CheckLevel** (EFFECT_DICED
  pre-rolls Parameter1 + IsVariable adds CasterLevel to dice + SAVE_FOR_HALF /
  (p2&3)==3 sets IsSaveForHalfDamage; NO_LEVEL_CHECK/NO_ACTOR/SELF skip; Min/Max
  AffectedLevel vs GetXPLevel), **CheckOpcodeImmunity** (op 101 Protection:Opcode
  → NOT_APPLIED, iwd Protection:Opcode2 → ABORT), **CheckResistances** (the full
  chain: probability → level → PST STATE_ANTIMAGIC → SS_ANTIMAGIC(75) → opcode
  immunity → MR when Resistance==CAN_RESIST_CAN_DISPEL with the Sequencer:Activate
  exception → saves).
- **AddAllEffects**: pre-roll one d100 stowed in every fx.RandomValue, RollSaves
  once, fan out via AddEffect, ABORT stops the stack (iwd2 on-the-fly MR).
- **AddEffect FX_TARGET dispatch**: the container self-target hack (ST_CONTAINER
  - SELF → PRESET), caster/source stamping, OWN_SIDE/OTHER_SIDE→PARTY remap when
    the caster/pretarget is in-party, and the nine target cases. PARTY uses the
    game GetPC list (getParty), the area cases use GetActorCount(true/false)
    (getActors); ALL sets Target=SELF before queueing; ALL_BUT_PARTY skips
    EA_FAMILIAR. ApplyEffect is called with resistance=1 (the header default) so
    resistances are checked on the AddEffect path.
- MR / saves / dice / opcode handlers stay injected (checkMagicResistance,
  checkSaves, roll, getOpcodeDesc) — the FXOpcodes plugin + Actor save/MR code
  land next and plug in.

## 2026-11-13 — round 328: the stat-modifier engine + saving-throw / magic-resistance pipeline (waves 2–3)

Actor NewStat/NewBase + the complete save/MR path verified (244 engine pins).
This closes the resistance pipeline wired in round 327 — CheckSaves and
CheckMagicResistance are now real, not injected stubs.

- **MOD_TYPE engine** (Actor.cpp:3403–3511): NewStat (Modified) / NewBase
  (BaseStats) with all 11 modifier types — ADDITIVE/ABSOLUTE/PERCENT/
  MULTIPLICATIVE/DIVISIVE/MODULUS/LOGAND/LOGOR/BITAND/BITOR/INVERSE. The
  PERCENT-and-above types read BaseStats (not Modified); div/mod by zero is a
  guarded no-op; NewBase rides SetBase so the Modified diff is preserved. The
  ability clamp (IE_STR max 25) applies through SetStat — a ×3 on base 10 lands
  25, not 30 (pinned). This is the primitive nearly every FXOpcode handler uses.
- **Saving throws** (Actor.cpp:3233–3400): RollSaves pre-rolls d(SAVING_THROW_
  DICE_SIDES) per type under IF_USEDSAVE (cleared after); GetSavingThrow 2ed
  path (roll + modifier + IE_LUCK, AdjustSaveVsSchool, PST litany-of-curses
  malus, `ret >= GetStat(save)` DC, STATE_DEAD auto-fail, prevType/prevRoll
  rate-limit) and the full 3ed path (roll+save+mod vs 10+spellLevel+saveBonus,
  fortitude-vs-poison race/feat bonuses, trap reflex, aura of courage, race/
  kit/specialist bonuses, animal-taming DC) with the deep iwd2 limbs injected.
  GetSpecialistSaveBonus (kit bit school+5). SAVING_THROWS order pinned.
- **CheckMagicResistance** (EffectQueue.cpp:951–991): self-cast (SELECTIVE_
  MAGIC_RES) and equipped effects exempt; 3ed rolls d20+casterLevel+2×
  SpellPenetration feat vs RESISTMAGIC, 2.5 compares the pre-rolled RandomValue.
- **CheckSaves** (EffectQueue.cpp:994–1076): the bonus stack — SpellResistance
  (actor's queue), ACVsCreatureType (actor's queue, caster target), SpellFocus
  (caster's queue, subtracted), specialist-mage school bonuses (2ed only), iwd
  druid vs electricity/fire; the 5-bit save loop; save-for-half / iwd2 evasion
  (thief>1 or monk → no damage) / fail-for-half / improved-evasion damage
  adjustments. **Bug caught by the test:** the bonus helpers read `actor->fxqueue`
  and `caster->fxqueue`, NOT the applying queue — first draft used `this`.
- **BonusForParam2 / BonusAgainstCreature** (EffectQueue.cpp:1890–1962): the
  ids_stats[9] targeting table (FACTION/TEAM/EA/GENERAL/RACE/CLASS/SPECIFIC/
  SEX/ALIGNMENT + GetActiveClass for 5 + class-mask for 9), Parameter3||2
  default bonus. DamageFlags enum + MOD_TYPE ported.

## 2026-11-13 — round 329: the opcode registry + first FXOpcodes batch — END-TO-END effect pipeline

The faithful engine now applies effects end-to-end for the first time (255
engine pins). Two pieces landed: the opcode registry (Globals) and a first
batch of FXOpcodes handlers, wired through EffectQueue.applyEffect → registry
dispatch → handler → Actor.NewStat.

- **OpcodeRegistry** (`core/OpcodeRegistry.js`, the Globals singleton,
  EffectQueue.cpp:34–160): EffectDesc {name, fn, flags, opcode, strref};
  registerOpcodes (append + case-insensitive sort, the upstream qsort/bsearch
  contract), init (bind opcode numbers from an effects.ids map + efftext
  strrefs, reverse-link desc.opcode, skip unregistered names), findEffect
  (case-insensitive), resolveEffectRef (name→opcode, −2 when unresolvable),
  getOpcodeDesc/getOpcodeFlags (the applyEffect dispatch gate). This replaces
  the round-326 injected getOpcodeDesc stub — opcodes now actually resolve.
- **First FXOpcodes batch** (`plugins/FXOpcodes/handlers.js`, 10 of ~376):
  the 6 main-ability modifiers (STR/INT/WIS/DEX/CON/CHR) sharing the
  HandleMainStatBonus + BASE_MOD/STAT_MOD + FX_PERMANENT pattern, with the
  STR/DEX/CHR how/pst p2==3 dice quirks; fx_generic_effect (ACVsCreatureType);
  Protection:Opcode (IE_IMMUNITY |= IMM_OPCODE); StealthModifier (STAT_MOD);
  AC-vs-damage-type per-type bits (the BG2 ReverseToHit negation from r308).
  buildFxOpcodes(ctx) injects the global reads (hasFeature/roll/
  getSpellAbilityDie/resolveEffect) via closure, keeping the faithful 3-arg
  (Owner, target, fx) dispatch signature.
- **HandleMainStatBonus** (the 3ed highest-bonus-wins rule) ported faithfully
  with MaxParam1 added to EffectQueue; inert on BG2 (RULES_3ED false → early
  return, both +2 effects stack), the 3ed branches (annul non-extreme,
  count==1 early-apply, strictly-highest applies) pinned in isolation — the
  emergent refresh-loop behavior waits on the RefreshEffects slice.
- **Integration proven**: fxopcodes.test.js runs real effects through the whole
  pipeline (registry bind → EffectQueue.applyEffect timing prep + dispatch →
  handler → NewStat/NewBase) and asserts the stat deltas, the INSTANT_PERMANENT
  base write + tombstone, the unknown-opcode ABORT, and the immunity bit. This
  is the first test that exercises the complete faithful effect system.

## 2026-11-13 — round 330: FXOpcodes resistance family (wave 3)

The handler batch grows from 10 to 23 (259 engine pins) — the full damage-
resistance family, all proven end-to-end through the registry/dispatch pipeline.

- **The 10 elemental/physical resistances** (Acid 27 / Cold 28 / Electricity 29 /
  Fire 30 / MagicalFire 84 / MagicalCold 85 / Slashing 86 / Crushing 87 /
  Piercing 88 / Missiles 89) share one `makeResistanceModifier(stat)` factory:
  INSTANT_PERMANENT → BASE_MOD, else STAT_MOD, FX_PERMANENT, registered with
  EFFECT_SPECIAL_UNDO (matching the upstream EffectDesc flags). They write
  IE_RESISTACID/COLD/ELECTRICITY/FIRE/MAGICFIRE/MAGICCOLD/SLASHING/CRUSHING/
  PIERCING/MISSILE.
- **The three FX_APPLIED resistances** (no saved base variant): MagicDamage (31,
  IE_MAGICDAMAGERESISTANCE, always STAT_MOD), Magic (166, IE_RESISTMAGIC + the
  iwd2 monk Diamond Soul `Parameter1 += monkLevel × IsVariable` on first apply
  under RULES_3ED), Poison (173, IE_RESISTPOISON — EE always increments additive
  under HAS_EE_EFFECTS, else STAT_MOD). These return FX_APPLIED, not PERMANENT.
- All 13 pinned end-to-end (registry bind → applyEffect → handler → NewStat/
  NewBase) incl. the timed-vs-permanent base/modified split, the monk and EE
  feature branches. The resistance stats feed the dmginfo damage-reduction rows
  (the Actor Damage pipeline, a later slice).

## 2026-11-13 — round 331: Actor state accessors + FXOpcodes state setter/cure batch (waves 2–3)

The handler batch grows from 23 to 33 (266 engine pins): the state setters/cures,
plus the Actor primitives they ride.

- _\*Actor STATE_* accessors_* (the EffectQueue.h:96–114 macros): stateGet/
  stateSet/stateCure on Modified[IE_STATE_ID], extstateGet/extstateSet on
  IE_EXTSTATE_ID, baseStateSet/baseStateCure via SetBaseBit. **Spell states**:
  the spellStates bit array + SetSpellState (returns true if already set) /
  HasSpellState, sized by spellStatesSize (default 8 dwords = 256 bits).
  **Portrait icons**: a PCStats-gated Set (addPortraitIcon/disablePortraitIcon) —
  the full PCStatsStruct is a later slice; the gate (`if (!PCStats) return`) is
  faithful via hasPCStats.
- **EffectQueue removal family completed**: RemoveAllEffectsWithResource,
  RemoveAllEffectsWithParam (param1 flag selects Parameter1 vs Parameter2),
  both opcode<0-guarded so an unresolved EffectRef is a safe no-op.
- **10 state handlers** (5 set/cure pairs): Stun (45/46 — dead/cutscene/
  bloodrage guards, Eye-of-Fortitude prelude, power-word-stun iwd2 hook,
  STATE_STUNNED + STUN/STUN_IWD portrait icon, SS_AWAKE on p2==1; cure does
  BASE_STATE_CURE + removes State:Stun/HoldNoIcon + Icon:Display HELD/HOPELESS),
  Silence (38/48 — base-vs-modified by timing), Deafness (80/81 — SS_DEAF spell
  state + EXTSTATE_DEAF + EE portrait), Nondetection (69/70), Feeblemind
  (76/77 — STATE_FEEBLE + STAT_SET IE_INT 3, FX_APPLIED so it stays curable).
- **Eye-of-Fortitude prelude** (the Seven Eyes shared by stun/silence/deaf/blind
  setters): consumes the eye (RemoveAllEffects + spellbook RemoveSpell spin131 +
  clear EXTSTATE_EYE_FORT) and ABORTs. Inert on BG2 (the ref is unregistered →
  resolveEffect −2 → no-op; the EXTSTATE bit is never set) — pinned both ways.
- **Faithful no-op noted**: Cure:Stun's RemoveAllEffects(State:HoldNoIcon) and
  RemoveAllEffectsWithParam(Icon:Display, …) resolve to −2 until those opcodes
  are registered, so they no-op exactly as upstream would with an unresolved ref
  — the test documents this rather than asserting a removal that can't happen yet.

## 2026-11-13 — round 332: match_ids + Icon/HP/Hold handlers (wave 3)

The handler batch grows from 33 to 40 (271 engine pins). match_ids unlocks the
whole IDS-targeted effect family (hold/charm/sleep/kill).

- **match_ids** (EffectQueue.cpp:180–243): the IDS targeting matcher. table 0–9
  (FACTION/TEAM/EA/GENERAL/RACE/CLASS/SPECIFIC/GENDER/ALIGNMENT/classmask),
  value 0 always matches. EA (table 2) delegates to GameScript::ID_Allegiance
  (injected — wave 4); GENERAL has the PST dead-only projectile hack
  (GEN_DEAD + STATE_DEAD); ALIGNMENT masks law/chaos (low nibble) + good/evil
  (high nibble) independently; CLASS → GetActiveClass, classmask (9) →
  GetClassMask (both injected). Exported as a standalone (upstream static).
- **Icon:Display (0x8e) / Icon:Disable (0xa9)**: AddPortraitIcon unless an
  Icon:Disable for the same icon is queued (HasEffectWithParam gate). Registering
  Icon:Display ACTIVATES round 331's Cure:Stun/Cure:Hold icon removals (the ref
  now resolves).
- **CurrentHPModifier (0x11)**: the heal/damage core — Resurrect (0x10000 bit) +
  RemoveAllNonPermanentEffects (0x20000 bit) injected, SS_BLOODRAGE block, then
  NewBase(IE_HITPOINTS) by type (ADDITIVE/ABSOLUTE direct, PERCENT = maxHP×p1/100,
  default = special-heal amount injected). FX_NOT_APPLIED (never sticks). The
  NewBase rides pcf_hitpoint (round 328) so the max/min clamp + Die fire — pinned
  end-to-end (damage 10→5, heal clamps to max, percent, bloodrage block).
  Registered with EFFECT_DICED (matches upstream).
- **Hold family**: State:Hold (0xaf) / State:Hold2 (0xb9) → fx_hold_creature
  (dead + SS_FREEACTION/BLOODRAGE/AEGIS guards, match_ids gate, SS_HELD +
  IE_HELD=1 + PI.HELD icon); State:HoldNoIcon (0x6d) → the no-icon variant
  (adds STATE_HELPLESS, the useAsLibrary test-mode branch); Cure:Hold (0xa2)
  removes State:Hold + State:HoldNoIcon + the Icon:Display(HELD). Registration
  names match bg2 effects.ids exactly (State:HoldNoIcon, not HoldCreatureNoIcon —
  caught against the .ids).

## 2026-11-13 — round 332 (cont.): coverage stats — the opcode census now reports BOTH layers

Owner prompt: "what about update coverage stats in docs?" Audit found the
generated report's opcode census was stale-by-omission: it counted only the
legacy `@grb/sim` handler table (98/324), hiding the faithful `@grb/engine`
FXOpcodes port that rounds 329–332 built (40/324). Since the port now has two
coexisting effect implementations (strangler pattern), one number was misleading.

- **port-status.mjs census split into two layers**: the faithful engine count
  (buildFxOpcodes() bound against the real bg2 effects.ids → opcodes resolved to
  a handler) and the legacy sim count, each labeled with its role. The engine
  number is the roadmap target; the sim number is the reference being replaced.
- **Partial-file progress notes surfaced**: the ledger's file-level % only moves
  when a whole file flips to `verified`, so the giant partials (Actor.cpp 11.9k,
  FXOpcodes.cpp 8.7k, EffectQueue.cpp 2.5k) showed no incremental progress. The
  "Biggest remaining files" table now renders each partial file's `notes` (the
  landed slice); partials with no engine work yet read "sim behavioral coverage
  only — faithful engine not started" so `partial` is unambiguous.
- **Other coverage docs verified NOT stale**: format-coverage.md tracks the core
  parsers (the engine reuses them — unchanged); mechanics/verification/migration-map.md is the
  player-facing gap view (describes the sim, still accurate); README's "~100
  opcodes" defers to port-status for the live count. No edits needed there.
- Regenerate with `npm run port:report`; port-status.md stays the single source
  of truth (AGENTS rule 7).

## 2026-11-13 — round 333: FXOpcodes save + skill modifier batch (wave 3)

The handler batch grows from 40 to 56 (278 engine pins) — the save-throw and
thief/lore skill modifiers, all proven end-to-end.

- **The STAT_ADD/SUB/SET + BASE_ADD/SUB macros** (EffectQueue.h:88–117) added —
  direct SetStat/SetBase with pcf=0 (distinct from NewStat/NewBase which carry
  the modifier type). These accumulate onto the live Modified value within a
  refresh pass, matching the upstream macro semantics.
- **HandleBonus** (FXOpcodes.cpp:876–890) ported with the ReverseToHit gate:
  BG2 (gemrb.ini:146 REVERSE_TOHIT=1) takes the SUB arms, so a positive
  (beneficial) Parameter1 LOWERS the descending save stat — the round-308 dig,
  now faithful in the engine and pinned BOTH ways (ReverseToHit on → 10−2=8;
  off → 10+2=12). The 5 save modifiers (SaveVsDeath/Wands/Poly/Breath/Spells,
  ops 33–37) ride it, FX_PERMANENT.
- **8 skill modifiers** share the generalized makeBaseOrStatModifier factory
  (renamed from makeResistanceModifier — same BASE_MOD/STAT_MOD+FX_PERMANENT
  body as the resistances): OpenLocks(90)/FindTraps(91)/PickPockets(92)/
  Fatigue(93)/Intoxication(94)/Tracking(95), plus Lore (mode 2 = guaranteed
  identification → absolute 100) and Luck (pst dices on first apply). Flags
  match upstream (most EFFECT_SPECIAL_UNDO; Luck also NO_LEVEL_CHECK).
- **Alchemy** (op 61): the p2 switch (0 add / 1 set / 2 guaranteed-100),
  FX_APPLIED. **HideInShadows (275) / DetectIllusions (276)**: STAT_MOD-only +
  FX_APPLIED (no saved base variant), via a makeStatModApplied factory shared
  with the round-329 StealthModifier.

## 2026-11-13 — round 334: the damage pipeline — dmginfo table, resistance law, HP application (waves 1–3)

The heart of combat lands: 289 engine pins. `fx_damage` (op 12) now runs a real
Actor through resistance → stoneskin soak → HP loss → death routing.

- **ReadDamageTypeTable** ported into `GameData.readDamageTypeTable`
  (Interface.cpp:937–955): dmginfo.2da → Map keyed by the damage-bit VALUE,
  parsed **base 16** (`strtounsigned(..., 16)`, :946 — the sim documents this).
  Fields kept: strref / resistStat / iwdModType / reduction / chunking.
- **DEVIATION (documented, matching the sim's `dmginfo.js`):** `TranslateStat`
  (Interface.cpp:4154) resolves the RESIST_STAT name against GemRB's **generated
  `stats` symbol**, which is compiled from ie_stats.h and ships as no table. The
  engine resolves the name against the transcribed `IE` registry instead — trying
  the bare name the 2da writes (`RESISTACID`) and the registry's `IE_`-prefixed
  key. Unresolved → 0, exactly what TranslateStat's unknown-name path yields, and
  `handleDamageTypeMods`' `if (!resist_stat) return 0` (Actor.cpp:7825) then skips
  the row. Verified against the vendored table: fire→14, cold→15, electricity→16,
  acid→17, missile→24, slashing→21, crushing→22, piercing→23, magic→73
  (MAGICDAMAGERESISTANCE), poison→74 — and the 4 rows whose RESIST_STAT is the
  literal `0` (stunning/souleater/disease/chunking) correctly resolve to 0.
- **HandleDamageTypeMods** (Actor.cpp:7815–7875) — the 2ed percentage law:
  `resisted = damage × resistance / 100` (truncating), the **"avoid buggy data"
  guard** zeroing a resistance whose |value| exceeds `maximum_values[resistStat]`
  (:7858), and the `DR_IMMUNE` (=999999, Actor.h:220) sentinel when damage lands
  at ≤ 0 — floored to 0 unless HEAL_ON_100PLUS (BG2 sets it, so a >100% resist
  HEALS: -20 damage survives). Negative resistance = vulnerability applies too.
  Upstream mutates `int& damage`; JS has no out-params, so the port returns
  `{ damage, resisted }`.
- **ModifyDamage** (Actor.cpp:7723–7812) — the soak layer ahead of resistance:
  the **stoneskin family for physical types only**, using upstream's mask trick
  (`DAMAGE_CRUSHING` is 0 so you can't AND-test it — instead
  `!(damagetype & ~(PIERCING|SLASHING|MISSILE))`). IE_STONESKINS and
  IE_STONESKINSGOLEM are separate counters, each consuming one charge per hit and
  zeroing that hit. Guardian Mantle (PST) is gated behind `IMM_GUARDIAN`. The PST
  spwi102 armor soak + iwd2 ironskin branches are feature-gated off on BG2 and
  left out (noted).
- **Damage** (Actor.cpp:4296–4581, 286 lines) — this slice covers the BG2-relevant
  core: the IF_REALLYDIED guard, hidden (`IE_AVATARREMOVAL`) and
  non-jumper/`DNJ_BIRD` immunity, the difficulty damage modifier (only vs EA >
  EA_GOODCUTOFF, `CFGCache.difficultyDamageMod`, suppressed by
  noExtraDifficultyDmg when positive), iwd2 `MC_INVULNERABLE`, the
  resistance/soak pass, **instant chunky death for petrified/frozen** (the
  deliberately-arbitrary 123456), the chunky-limit rule (`chunking+1` from the
  dmginfo row, 20 for EA_PC, `canGetChunked`: summons with MINHITPOINTS /
  IE_DISABLECHUNKING / PST never burst), and the HP write.
- **HP write is a single `SetBase(IE_HITPOINTS, GetBase - damage)`** (:4517) —
  SetBase re-runs SetStat with the PCF bit when initialized, so **pcf_hitpoint
  (round 328) does the min/max clamp and the `hp <= 0 → Die` routing**. Faithful
  detail pinned: `ClampStat` (Actor.cpp:1504) refuses to clamp negatives
  (`(signed)Value > 0` guard), so with MINHITPOINTS=0 a killing blow leaves the
  HP **negative** — the zeroing belongs to the full `Die`, a later slice. Not yet
  modeled (each feature-gated off on BG2 or host/presentation law): PST crits,
  Tortoise Shell, cleave, the drain/cap-to-source bits, the stunning
  "sleep-instead-of-die" path (needs ApplyEffectCopy), combat feedback strings,
  reputation + autopause side effects.

## 2026-11-13 — round 335: RefreshEffects — the stat-rebuild orchestration (wave 2)

The effect queue + PCF system now actually govern an actor each tick (305 engine
pins). This was the missing linchpin: without it, ApplyEffect only ran on direct
application and nothing rebuilt Modified from Base + effects on the periodic pass.

- **RefreshEffects(first, previous)** (Actor.cpp:2740–2888, 149 lines) ported in
  upstream's exact 13-step order: (1) deactivate effect-owned VVCs, (2) locked
  palette for petrified/frozen, (3) 3ed ability save bonuses BEFORE effects (so
  they may roll), (4) `fxqueue.applyAllEffects(this)`, (5) puppet re-link then
  `PrevStats = null`, (6) trigger pass marking TEF_PROCESSED_EFFECTS + the charm
  snap-out, (7) AC wisdom/dexterity recompute, (8) RefreshPCStats + sex-change
  animation bump, (9) the delayed-HP hack, (10) haste APR tail, (11) the PCF
  dispatch loop, (12) manual sanctuary overlay re-assert, (13) bonus spells /
  iwd2 barbarian speed / portrait diff / Immobile step-timer.
- **The no-arg `refreshEffectsNow()` overload** (Actor.cpp:2890–2894) is the real
  public entry callers use: `first = !(IF_INITIALIZED)` then
  `RefreshEffects(first, ResetStats(first))`. Pinned that it resets Modified from
  Base before re-applying effects (a hand-corrupted Modified is re-derived, not
  kept) — the two-arg form alone does NOT reset, which is the faithful split.
- **pcf_sanctuary** (Actor.cpp:1367–1382) + OVERLAY_COUNT(32): walks the changed
  overlay bits (`newValue ^ oldValue`) and rides the `onOverlayChange` host seam
  (the sim-side twin, already documented in stat-mods.md:935). RefreshEffects
  re-asserts it manually with PCFs off so the overlays don't trample each other.
- **Charm snap-out** (Actor.cpp:2785–2812): on an `attackedby` trigger, a charmed
  actor (EA_CHARMED) attacked by a good-aligned foe reverts to EA_ENEMY (and
  EA_CHARMEDPC by an evil foe → EA_PC), removing ONLY the plain charm effect
  (State:Charmed param2 1 or 1001). `RemoveEffect` ERASES from the queue
  (EffectQueue.cpp:418), it does not tombstone with JUST_EXPIRED — pinned both
  the revert and the erase (a test caught my wrong tombstone assumption).
- **Deep limbs injected** (documented per branch): VVC queue, locked palette,
  puppet check, AC object wisdom/dex, RefreshPCStats, UpdateAnimationID,
  AddBonusSpells, class levels (paladin/barbarian), getGlobal, Immobile, and the
  game-time/real-time/ticks scalars. Everything BG2-critical (steps 1–6, 9–13) is
  faithful law; the 3ed save-bonus and barbarian-speed steps are feature-gated
  (`third`) and pinned both ways.

## 2026-11-13 — round 336: CombatInfo (ArmorClass + ToHitStats) + GetDefense (wave 2)

The combat-stat objects land, `verified` end-to-end (323 engine pins — the first
two whole oracle files promoted to `verified` this thrust). `core/Scriptable/
CombatInfo.{h,cpp}` (325 LOC) is fully ported to `Scriptable/CombatInfo.js`.

- **SetBonusInternal** (CombatInfo.cpp:20–61) — the shared bonus-fold law the two
  classes (and later the ToHit/AC setters) route through. mod 0 = cumulative on
  2ed; on 3ed non-cumulative bonuses DON'T stack, with the upstream cancel-out
  logic for opposite signs (`(-2+3) > (-2)` but `abs(-2+3) < abs(-2)` — so the
  sum is taken only when it is actually greater). mod 1 = flat replace, mod 2 =
  percent `current * bonus / 100` (truncating), anything else errors.
- **ArmorClass** (CombatInfo.cpp:68–183): natural + deflection + armor + shield +
  dexterity + wisdom + generic. `SetNatural` writes `Owner.BaseStats[IE_ARMORCLASS]`,
  `RefreshTotal` mirrors the sum into `Owner.Modified[IE_ARMORCLASS]`; `ResetAll`
  clears the boni but SKIPS natural (it holds the base). Generic is the ONLY
  cumulative-on-3ed bonus (the iwd2 dodge). `HandleFxBonus` (the opcode-0/151 arm):
  permanent writes natural, timed lands on generic additively — both negated under
  ReverseToHit (BG2).
- **ToHitStats** (CombatInfo.cpp:188–323): base + proficiency + armor + shield +
  ability + weapon + generic + fx, mirrored into `Modified[IE_TOHIT]`. The 3ed
  `babDecrement` cascade `GetTotalForAttackNum(n) = total - (n-1)*decrement`
  (n ≤ 1 → total, "out of combat we'd get 0 and that's fine"). `HandleFxBonus` is
  the opcode-40 arm.
- **Actor now OWNS both** (Actor.h:514–515) — real `ArmorClass`/`ToHitStats`
  instances bound via `setOwner` in the constructor (Actor.cpp:288–289), replacing
  round 335's injected-AC seam. `services.AC`/`services.ToHit` still override for
  tests.
- **ConvertDamageType** (Actor.cpp:4729–4781): header type 0–9 → damage bits,
  including the 6/7/8 "pick the WORSE type by comparing the target's two
  resistances" quirk and type 4 → PIERCINGMISSILE under 3ed else MISSILE. Reads
  the same GameData.DamageInfoMap as the damage pipeline.
- **GetDefense** (Actor.cpp:7219–7318) ported in order: per-damage-type AC-modifier
  stat → single-weapon / sword-and-shield style bonuses → the AC total (BYPASS
  strips armor+shield normally, or just deflection under BG2's ReverseToHit) →
  attacker-invisibility (2ed melee backstab / 3ed uncanny-dodge strip the dex
  bonus) → self-invisibility +4 (2ed) → the PST dead-truce / negative-token block
  → `fxqueue.BonusAgainstCreature(ACVsCreatureType)`. Weapon style/proficiency
  (GetStars/GetWeaponStyleBonus/IsDualWielding/GetWeapon) and invisibility ride
  injected seams; the PST block is feature-gated off on BG2. The `WEAPON_*` flag
  block (Actor.h:245–256) and ITEM_AT_MELEE ported.
- **Test-side bugs caught (port was right, tests wrong), three:** a case-sensitive
  error-message regex; `RULES_3ED` hardcoded as 33 instead of reading the real
  GFFlags value (37); and a BYPASS expectation that forgot the default actor is
  NOT ReverseToHit. All fixed in the tests; also `noParameterAssign` on
  `GetTotalForAttackNum`'s `number--` → `(num - 1)`.

## 2026-11-13 — round 337: ValidTarget + GameScript::Targets — the targeting law (waves 2, 4)

342 engine pins; `core/GameScript/Targets.{h,cpp}` ported whole and promoted to
`verified` (ledger 18.6% → 18.8%), and with it the GA_* targeting law every
targeting action and every `GetAllActorsInRadius` consumer depends on.

- **`GA_*` flag block** transcribed from Actor.h:112–157 into a `GA` registry in
  `includes/ie_stats.js` (DEFAULT/TALK/ATTACK/SPELL/DEFEND/PICK, ACTION mask 15,
  SELECT 16, NO_DEAD 32, POINT, NO_HIDDEN, NO_ALLY, NO_ENEMY, NO_NEUTRAL,
  NO_SELF, NO_LOS, DETECT, NO_UNSCHEDULED, ONLY_BUMPABLE, CAN_BUMP, BIGBAD).
  `GA_GLOBAL 4096` is documented dead upstream (the slot reused by NO_LOS) — kept
  as a comment, not a key.
- **ValidTarget** (Actor.cpp:6245–6327) — the full independent-veto chain in
  upstream order: NO_SELF → NO_UNSCHEDULED (party exempt; AVATARREMOVAL then
  Schedule) → NO_HIDDEN → the EA cutoff trio → the `GA_ACTION` switch (PICK /
  TALK) → NO_DEAD (IF_REALLYDIED or STATE_DEAD) → SELECT (UnselectableTimer,
  Immobile, the MINDLESS^CHARMED mask, party-charmed refusal, berserk+check) →
  ONLY_BUMPABLE (combat counter, hostile, the 0x4000–0x4112 sitting-patron range,
  moving stance) → CAN_BUMP (EA_CONTROLLABLE or IE_NPCBUMP) → BIGBAD (the
  animation-id range gates). Game/animation law (Schedule, IsInvisibleTo,
  anims->GetCircleSize, IsInMovingStance, game->CombatCounter/GameTime, Immobile)
  rides injected seams.
- **DUG — the two XOR mask idioms** (they are bit-xors building a mask, _not_
  logical exclusion, and the result is surprising):
  `STATE_CANTLISTEN = (STATE_CANTSEE | STATE_STUNNED | STATE_MINDLESS) ^
(STATE_CHARMED | STATE_FEEBLE)` (ie_stats.h:140), and ValidTarget then tests
  `STATE_CANTLISTEN ^ STATE_SLEEP`. Because CANTSEE already includes the dead
  states, the mask DOES contain STATE_DEAD (so dead actors can't be talked to),
  while the extra `^ STATE_SLEEP` **cancels the SLEEP bit back out** — a merely
  sleeping actor remains a valid TALK target. `STATE_MINDLESS ^ STATE_CHARMED`
  in the SELECT arm works the same way (one combined mask, not "mindless xor
  charmed"). Both kept literally; pinned in `targets-valid.test.js`.
- **`Targets`** (Targets.cpp:13–139) — the distance-sorted target list. The
  upstream `std::list<targettype>` with iterator reference-params
  (`GetFirstTarget(m, type)` / `GetNextTarget(m, type)` / `RemoveTargetAt(m)`,
  the in-place filter idiom used all over Matching.cpp) becomes an array plus a
  mutable `{ index }` cursor box: the caller passes the same box each step, and
  because `splice` shifts later elements down, leaving the cursor in place
  reproduces `m = objects.erase(m)` exactly. Return-type split kept: the cursor
  walks and `GetLastTarget` return **entries** (`targettype*`), while `GetTarget`
  returns the **actor** — caught by a test that assumed otherwise.
  `AddTarget` inserts before the first strictly-farther entry (so ties keep
  insertion order), refuses nulls, refuses ST_GLOBAL/ST_ANY ("this doesn't seem a
  good idea to allow"), and gates ST_ACTOR through `ValidTarget` only when flags
  are nonzero. `FilterObjectRect` takes the GSUtils `IsInObjectRect` law as an
  injected seam (GSUtils is a later slice) and is a no-op on a degenerate rect,
  as upstream.
- **Test-side bugs caught (port correct, tests wrong), three:** comparing a
  cursor/`GetLastTarget` **entry** against a raw actor twice, and asserting the
  sleep-xor blocked TALK when it deliberately un-blocks it.

## 2026-11-13 — round 338: GameScript object matching (wave 4)

Ported `Matching.cpp` and `Matching.h` into the platform-independent engine,
using the existing `Targets`, geometry, `Actor.validTarget` and effect queue.
The [script object matching spec](../../../../packages/engine-docs/mechanics/scripting/object-selectors.md) records the
upstream order for local and global lookups, IDS qualification, rectangle and
visibility checks, filter dispatch, stored action targets and ranked selectors.

- Bound GameScript's globals to a `Matching` instance so games can supply their
  own IDS and object tables and script settings (`GameScript.cpp:1670–1692`).
  Game, Map and TileMap lookups use engine interfaces. Actor schedule and
  invisibility use existing services. Active class and XP level are injected
  until the actor class system lands (`Actor.cpp:5162–5187, 11655–11680`).
- Preserved three easily missed behaviors. `[ANYONE]` pops the first accepted
  target even if the sender already failed a flag check
  (`Matching.cpp:227–240`). `ClosestEnemySummoned` keeps the last scheduled
  summon passing its allegiance checks (`Matching.cpp:640–667`).
  `FarthestEnemyOf` negates a squared distance before unsigned insertion,
  leaving distance zero first (`Matching.cpp:753–765`, `Targets.h:37`).
- Added the `GSUtils` slice for allegiance groups and object rectangles.
  The radial rectangle form applies to `MatchActor` but is skipped by the
  final `Targets` rectangle pass (`GSUtils.cpp:1684–1708`,
  `Matching.cpp:406–408`, `Targets.cpp:126–138`).
- Report regeneration now preserves recorded file kinds and wave assignments
  alongside status and notes. It continues to recalculate the source size and
  approximate function count.

## 2026-11-13 — round 339: compiled GameScript stream reader (wave 4)

Ported `ParseBCS.cpp` against the engine's existing `DataStream` and wired
its compiled selector records directly into the `Matching` API. The reader
takes per-game layout and opcode metadata and keeps resource caching at the
caller. The [BCS interpreter spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md) records selector
layouts, trigger and action metadata, and the limits on malformed input.

- Preserved single-separator object decoding, IWD2's trailing IDS fields
  and null-object test, PST trigger points, and the scanset rule that an
  empty first string leaves the second empty
  (`ParseBCS.cpp:16–138,241–247`, `GameScript.cpp:2342–2355`).
- The demo corpus check found that the simulator decoder was dropping
  `NumInPartyGT` (0x406b) as a trigger override. Corrected it to use
  the shared override definition 0x40e0 (masked to 224) and applied
  GemRB's precedence for a pending override
  (`GameScript.cpp:1590–1606`, `ParseBCS.cpp:158–172`,
  shared `gemtrig.ids:3`).
- Reused the engine's unsigned conversion with an explicit decimal mode
  for response weights and action IDs. The structural reader bounds
  strings and terminates truncated responses at EOF
  (`ParseBCS.cpp:218–270`, `GameScript.h:89`).

## 2026-11-13 — round 340: GameScript execution and action queue (waves 2, 4)

Ported condition and trigger evaluation, response weighting, Continue flow,
cutscene evaluation and action dispatch in `GameScript.cpp:1859–2316`.
`GameScript` holds per-slot update state, while `ScriptRuntime` holds the
game's shared opcode dispatch and random value. Callers supply opcode
handlers, text generation and game-control services. The
[BCS interpreter spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md) records the execution rules.

- Ported `AddAction`, `AddActionInFront` and `ProcessActions` against the
  same dispatcher. `ClearActions` preserves the queue suffix beginning
  at the first protected action because the native loop repeatedly
  inspects the front. The PST self-clearing action keeps the queue
  (`Scriptable.cpp:377–554`).
- `ParamCopyNoOverride` copies the inner operands and point by value.
  Its new action starts with zero flags, then the dispatcher sets
  `ACF_OVERRIDE` (`GSUtils.cpp:1737–1751`,
  `GameScript.cpp:2180–2207`).
- A compiled-script test runs decoded records through block selection and
  queue processing across a wait. The outer scriptable tick, opcode
  registration and resource caching remain separate slices.

## 2026-11-13 — round 341: script slot lifecycle and outer tick (waves 2, 4)

Ported `Scriptable::SetScript`, `Update`, `TickScripting` and `ExecuteScript`
against the existing script runner and action queue
(`Scriptable.cpp:120–138,161–369`). The
[tick-loop spec](../../../../packages/engine-docs/mechanics/runtime/tick-loop.md#5-scriptable-update-and-scheduling)
records update order, stagger phase, the four fog probes, and the gates
that run before slot evaluation.

- The runtime loads BCS or BS through an injected stream reader and uses
  the existing `RCCache`. A case-folded resref is shared across resource
  types. Slot replacement or removal releases the reference. A running
  script can replace itself while retaining its own resource until its
  update returns (`GameScript.cpp:1804–1849`, `Scriptable.cpp:125–136,347–354`).
- Viewport, dialogue, selection and portrait refresh use game interfaces.
  Actor modal state, hardcoded overrides, idle behavior and circle refresh
  use injected actor services pending their direct ports.

## 2026-11-13 — round 342: GameScript table initialization (wave 4)

Ported the IDS setup and `script.2da` configuration
(`GameScript.cpp:1284–1801`). The initialized runtime shares opcode flags
with the compiled reader, binds object filters and identifier predicates
to the matcher, and exposes saved-trigger metadata to Scriptable. The
[BCS spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md#opcode-table-initialization) records
scan direction, alias handling, override precedence and metadata tables.

- Reused the core IDS parser and added the ordered `AddSymbol` operation
  for override-only names (`IDSImporter.cpp:95–98`).
- Ported the initial links for flow, wait, interrupt and creation
  handling, Myself and the simple IDS comparisons
  (`Actions.cpp:98,1076–1122,1957,6777`,
  `Triggers.cpp:854,1341,1516,1689`, `Objects.cpp:27–42,1339–1386`).
  Wait counts down in `CurrentActionState`. Wait uses the default tick
  rate, WaitSync uses the current rate, and SmallWait takes raw ticks.
- Tests initialize from the BG2 demo IDS and shared GemRB overrides.
  A compiled fixture drives the actual linked SmallWait handler through
  the script tick. Remaining opcode handler links are tracked under
  Actions, Triggers and Objects in the port ledger.

## 2026-11-13 — round 343: script variables and timers (wave 4)

Ported the scoped variable helpers and registered variable comparisons,
writes, copies, increments, Switch and global and local timer handlers.
The [BCS scope spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md#16-compiled-variable-scopes)
records packed operands, store selection, signed and unsigned comparisons,
and timer boundary behavior.

- Reused `ieVarsMap` and the loaded-area lookup interface. A null JS result
  represents an invalid scope and a valid missing key reads as zero.
  Mapless MYAREA uses the invalid-scope result
  (`GSUtils.cpp:1753–1888`, `Game.cpp:665–683`).
- The variable timer handlers use the game's real and game clocks.
  Scriptable timers now wrap deadlines to an unsigned word and use the
  runtime game clock when an explicit clock was not supplied
  (`Actions.cpp:138–182`, `Triggers.cpp:779–846`,
  `Scriptable.cpp:1654–1687`).
- A BG2 demo test runs AR0602's compiled area script through the structural
  runtime and observes the authored first-tick `NewGame` write.

## 2026-11-13 — round 344: structural text script compiler (wave 4)

Ported `ParseText.cpp` to produce the structural action and trigger
records and connected it to the initialized runtime's text entry points.
The [BCS spec](../../../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md#text-action-and-trigger-compilation)
records opcode precedence, typed operands, nested selectors, merged
strings and direct actions.

- An unresolved symbol in a loaded IDS table returns -1, the same numeric
  result as a missing IDS table. The latter logs an error
  (`ParseText.cpp:28–53`, `IDSImporter.cpp:39–47`).
- A nested bracket selector can leave a leading -1 from the empty object
  token. Matching skips that entry and continues with the inner filters
  (`ParseText.cpp:124–144`, `Matching.cpp:73–76`).
- The compiler bounds malformed inputs before reading past the string and
  rejects invalid dispatch indices. Dialogue statement splitting remains
  the caller's responsibility. A BG2 demo test runs the authored AJANTI
  dialogue's SetGlobal through the structural action queue.

## 2026-11-13 — round 345: structural dialogue importer and state selection (waves 1, 8)

Ported the structural half of the DLG importer over the existing core
decoder. It extracts authored statements using GemRB's two-pass scanner,
then compiles them with the initialized script runtime. It preserves
per-state transition ownership and the distinction between absent state
conditions and empty transition conditions
(`DLGImporter.cpp:51–356`).

- Ported the complete `Dialog` data model and state selection. The first
  passing state uses trigger order. Random entry starts at a random file
  index and wraps in file order (`Dialog.cpp:17–53`, `Dialog.h:36–70`).
- The [dialog spec](../../../../packages/engine-docs/mechanics/scripting/dialog.md#2-runtime-objects) records scanner quirks
  and condition presence rules. Tests cover both format versions and
  import an original AJANTI transition before running its compiled action.
  Conversation lifecycle remains in the DialogHandler work.

## 2026-11-13 — round 346: structural dialogue lifecycle (wave 8)

Ported DialogHandler initialization, state presentation, transition action
queues, journal routing, external redirects, and teardown
(`DialogHandler.cpp:24–517`). The handler uses the structural Dialog model
and script runtime. It emits string references and options to the host
and uses injected game-control and area services. The
[dialog spec](../../../../packages/engine-docs/mechanics/scripting/dialog.md#5-executing-a-transition-dialogchoosetransition-dialoghandlercpp259)
records the lifecycle details.

- Preserved the recheck of conditional textless Continue, the explicit
  linked state on redirect, and the full dialogue-flag reset at teardown
  (`DialogHandler.cpp:195–228,294–367,170–174`).
- Ported `BreakInstants` as a release-only blocking opcode. Its position
  in the queue prevents later instants from executing at admission
  (`Actions.cpp:6531–6537`, `Scriptable.cpp:392–410`).
- Guarded missing transition records and missing banter rows in the JS
  handler. StartDialogue action routing and host UI integration remain
  separate work.

## 2026-11-13 — round 347: script-driven dialogue starts (waves 2, 4, 8)

Registered the dialogue-start action family, including player-initiated
direct targets, and routed it through the structural dialogue handler
(`GSUtils.cpp:1044–1073,1109–1361`). The
[dialog spec](../../../../packages/engine-docs/mechanics/scripting/dialog.md#3-starting-a-dialog-begindialog-action--initdialog-dialoghandlercpp51)
records range, swap, reference and busy-target rules.

- Ported the dialogue-facing movement branches through the existing
  actor position and distance APIs. Path requests and exit bookkeeping
  use injected services pending the full movement port
  (`GSUtils.cpp:1606–1682`).
- Ported the checked actor dialogue getter, listener verbal selection,
  the talk-flag action, and unsigned talk-count triggers
  (`Actor.cpp:4100–4114,6487–6504`, `Actions.cpp:3661–3668,6705–6716`,
  `Triggers.cpp:1347–1388`).
- Headless tests run registered text actions through script dispatch,
  matching and dialogue initialization. Browser input and rendering
  continue to use the existing host implementation.

## 2026-11-13 — round 348: structural journal state and opcodes (waves 4, 5)

Ported the Game journal methods into a runtime-owned Journal until the
structural Game class lands. Dialogue transitions and registered journal
actions use the same instance. The [journal spec](../../../../packages/engine-docs/mechanics/scripting/journal.md) records
duplicate handling, section moves, group deletion and feedback
(`Game.cpp:1009–1127`, `Actions.cpp:3853–3869`).

- Reused GAM journal records from the core parser and writer. The loaded
  entry path preserves duplicate records, order and the opaque byte.
- New entries emit host presentation events for text and sound. The
  headless tests cover dialogue writes, registered actions and a GAM
  round trip. Campaign save orchestration and host presentation remain
  separate work.

## 2026-11-13 — round 349: structural Game and area registries (wave 5)

Ported loaded-area ordering, current-area state, party and NPC lookups,
actor and scriptable IDs, and area dialogue lookup. Script matching,
scoped variables and dialogue can now use the same structural Game and
AreaMap. The runtime reuses the game's journal. The
[lookup spec](../../../../packages/engine-docs/mechanics/world/area-lookup.md) records lookup order, dead party
slots and the injected area services.

- Headless coverage runs registered journal, variable and dialogue actions
  through these registries. The original BG2 demo's AR0602 startup test
  now uses the structural Game and AreaMap for its authored write.
- ARE loading, area-entry side effects, fog and PST item dialogue are
  injected pending their direct ports.

## 2026-11-13 — round 350: the stat/state/IDS/time/count trigger batch (wave 4)

Grew the GameScript trigger census by 25 handlers (466 engine pins) — the
bread-and-butter predicates authored BG2 scripts test every tick. New
`GameScript/StatTriggerLinks.js`, wired into the ordered trigger table in
`ScriptTables.js` alongside the existing base/variable/dialog links.

- **Predicates ported** (Triggers.cpp): Allegiance (156), InParty /
  InPartyAllowDead (300–333), Exists (343), Dead (1813, both the death-global and
  object paths), HP / HPGT / HPLT (1928–1973), StateCheck / ExtendedStateCheck
  (2566), Race / Gender / General / Specifics (1898, 471), Kit (453), CheckStat /
  CheckStatGT / CheckStatLT (2159–2285), Time / TimeGT / TimeLT (3262), TimeOfDay
  (3965), NumCreatures / NumCreaturesLT / NumCreaturesGT (2406–2470).
- **Helpers**: `idAllegiance` (Objects.cpp:1218 — the EA_GOODCUTOFF / NOTGOOD /
  NOTNEUTRAL / NOTEVIL / EVILCUTOFF / ANYTHING band matcher) and `overrideStatsIDS`
  (GSUtils.cpp:2711 — the 3ed precompiled-stat remap, inert on BG2). Both exported
  from the package index for reuse.
- **Faithful quirks kept**: HP/HPGT/HPLT all set `trigger_hpgt` (upstream copy-paste);
  HP compares `GetBase` (not Modified); CheckStat vetoes IE_ENCUMBRANCE outright;
  General/Specifics fall back to the sender when no object resolves but Race does
  not; Dead treats a _missing_ actor as dead and reads `SPRITE_IS_DEAD<name>` in
  GLOBAL (or `<name>_DEAD` in KAPUTZ) — the fmt "{}" substitution has NO underscore
  before the name (Interface.cpp:169); NumCreatures deliberately does not set
  LastTrigger (no single target to mark).
- **Time wiring**: `ScriptRuntime` now carries a `timeStruct` (default
  `bg2TimeStruct()`), the `core->Time` the Time/TimeOfDay triggers read. `schedule`
  offsets by half an hour (Core.cpp:257), so a gameTime of h*4500 lands in schedule
  bit h-1; Time(0) is converted to 24 _after_ the >23 range guard (a literal 24 is
  rejected). Pinned the day/dusk/night/morning bands and the GT/LT masks.
- **Tests**: 14 pins — helper unit tests, per-handler logic against a controlled
  runtime, and one end-to-end test driving StateCheck through
  `initializeIEScript` + `ScriptRuntime.evaluateTrigger`. Two test-side bugs caught
  (port correct): the schedule tick offset, and asserting a literal Time(24) when
  upstream only converts Time(0).

## 2026-11-13 — round 351: owner directive — mechanical sweep, verified

Owner asked "can we just recursively convert all c++ files to js one by one?" and
selected **mechanical sweep, verified**: port more files per round in dependency
order with less per-round scoping deliberation, while keeping (a) dependency
ordering, (b) platform seams for the 77 seam / 94 replaced files, (c) one unit test
per ported piece, and (d) the full verify gate. The ledger already enumerates all
492 files (321 must-port 1:1); the waves order them so deps exist. Pace note: 41.7%
of must-port files done by count, 20.6% by LOC — the remainder is dominated by the
giants (Actor/Actions/Triggers/Map/Interface), which stay test-driven.

## 2026-11-13 — round 351 (cont.): the first action batch (wave 4)

First increment under the owner's mechanical-sweep directive: grew the action
census by 13 handlers (478 engine pins) in a new `GameScript/ActionLinks.js`,
wired into the ordered action table in ScriptTables.js.

- **DisplayString family** (Actions.cpp:1624–1788): DisplayString, DisplayStringHead
  (ONSCREEN_TEXT >1000000 append hack), DisplayStringNoName, DisplayStringNoNameHead,
  DisplayMessage, and the blocking DisplayStringWait (CurrentActionState + the
  int2Parameter deadline hijack, GetWait-or-round_size). Each resolves the target
  (falling back to the sender) and computes the DS_* flags faithfully, then hands
  off to a new `runtime.displayString(target, strref, flags)` host seam — rule 5:
  DisplayStringCore's subtitle/console/sound policy is presentation, not engine.
- **Orientation**: Face (−1 = random, SetWait(1), release; the PST cutscene
  ExploreMapChunk hack kept as an optional guarded seam), FaceObject (orient toward
  the target), ForceFacing (orients the TARGET, releases only on failure).
- **Variable arithmetic**: IncrementGlobal, GlobalSubGlobal (unsigned wrap on
  negative, matching SetVariable's ieDword store), following the existing
  empty-context global convention from VariableLinks.
- **SetVisualRange** (0 → VOODOO_VISUAL_RANGE 28, IE_EXPLORE for non-evil, optional
  map.updateFog seam) and **PlaySound** (speech-vs-spatial flag to a playSound seam).
- **DSF flag registry** (GameScript.h:29–41) added to ScriptFlags.js — named DSF,
  not DS, because the defsound namespace already owns `DS` (defsounds.js). Both
  coexist; upstream prefixes both sets `DS_*` in different headers.
- **Tests**: 12 pins — per-handler logic against a controlled runtime spying the
  presentation seams, the DisplayStringWait blocking lifecycle, and one end-to-end
  DisplayString through initializeIEScript + ScriptRuntime.executeAction. One
  test-side fix (unused ST_ACTOR import).

## 2026-11-13 — round 352: second trigger batch + DiffCore + Game state (wave 4)

Mechanical sweep continues: +13 triggers (488 engine pins, 38 in StatTriggerLinks.js)
plus the reusable DiffCore helper and the Game state they read.

- **DiffCore** (GSUtils.cpp:1890–1917) ported into GSUtils.js — the comparison /
  binary-mode switch (LESS_THAN/EQUALS/GREATER_THAN/GREATER_OR_EQUALS/NOT_EQUALS +
  the six BINARY_* bit modes), default arm LESS_OR_EQUALS. DiffMode was already
  transcribed in ie_types.js; DiffCore is its consumer, used by Range/Difficulty.
- **Game state**: added `reputation` (Game.h:261, ×10), `combatCounter` (Game.h:238)
  and `difficulty` (the "Difficulty Level" config, host-set) to the structural Game.
- **Triggers**: Morale/GT/LT (signed IE_MORALEBREAK — NOT IE_MORALE), Reputation/GT/LT
  (game.reputation/10, mark LastTrigger only when a target resolves), Difficulty/GT/LT
  (difficulty+1; Difficulty's mode-0→EQUALS compatibility hack), HotKey (matchTrigger),
  CombatCounter, InMyArea (same-area), Range (squared distance vs (int0+1)^2 under
  DiffMode int1; actors mark objects.LastMarked and use SMPos).
- **Range position seams**: InfoPoint UsePoint / Door GetClosestApproach are not yet
  ported, so non-actor senders use Pos (documented); actors use SMPos faithfully.
- **Tests**: 10 pins — every DiffCore mode, each trigger family, Game defaults, and
  one end-to-end Morale through initializeIEScript + evaluateTrigger. Four unused
  `sender` params prefixed (Difficulty/CombatCounter ignore the sender upstream).

## 2026-11-13 — round 353: OverHeadText ported whole → verified (wave 2)

First whole-file `verified` promotion of the mechanical sweep: core/Scriptable/
OverHeadText.{h,cpp} (200 LOC) → Scriptable/OverHeadText.js (499 engine pins).

- **Model/view split (rule 5)**: the message queue, timing and display lifecycle are
  engine state; the pixel rendering (font, colors, viewport, background layer) is
  presentation and rides a `renderMessage` host seam. OverHeadMsg.Draw's timing/
  expiry half is ported (`drawTiming`); its drawing half belongs to the host.
- **Faithful quirks pinned**: with ONSCREEN_TEXT (PST) EVERY SetText appends a new
  slot (slot 0 stays reserved/empty); actors get scrollOffset (0,100); the minGap
  spacing is (150 + 30×newlineCount)×ticksPerSec/defaultTicksPerSec — Count counts
  '\n' characters, so a single word is 0 (minGap 150, not 180); SetText("") only
  invalidates pos + Display(false), it does NOT clear the text; Display(false)
  erases the slot when the queue has >1 message, else resets; Draw keeps the
  reserved slot 0 even when expired.
- **Wired as Scriptable.overHead** (Scriptable.h:292 `OverHeadText overHead{this}`),
  so every actor/area owns a floating-text queue — connects to the DisplayStringHead
  action's host seam.
- **Tests**: 11 pins covering SetText/Display/FixPos/GetHeightOffset, the PST append
  - spacing, drawTiming future/live/expired, and Draw queue cleanup. Four test-side
    bugs caught (port faithful): the reserved-slot append semantics, the newline-count
    minGap, and SetText("") not clearing text.

## 2026-11-13 — round 354: PCStatStruct ported whole → verified (wave 2)

Second whole-file `verified` promotion: core/Scriptable/PCStatStruct.{h,cpp}
(275 LOC) → Scriptable/PCStatStruct.js (509 engine pins). The per-PC stats block.

- **Ported**: kill records (NotifyKill best-kill `<=` tie-break + chapter/total
  accumulators, IncrementChapter), quick item/weapon slots (InitQuickSlot's
  ACT_QSLOT/ACT_WEAPON/ACT_IWDQITEM switch, the offhand slot+1 pairing, the
  which=0 header-update path, GetSlotAndIndex, GetHeaderForSlot), the favourite
  spell/weapon usage-count swap logic (RegisterFavorite bubbles a reused favourite
  past the running-min slot, caps at 0xffff), and portrait-icon States
  (EnableState/DisableState/GetStateString, char = state+66).
- **Constants**: the ACT_* action-button IDs (opcode #144 order, including the
  intentional QSLOT4=10/QSLOT5=31 quirks), ModalFeat (iwd2 presets), Favourite,
  and the MAX_* sizes — all exported.
- **C++ aggregate-init quirk reproduced**: `std::array<T,N> a {0xffff}` sets only
  a[0]=0xffff (rest value-init to 0), NOT all-0xffff. GemRB relies on this —
  Actor.cpp:5770 tests `QuickWeaponSlots[0] != 0xffff`. Pinned explicitly.
- **Tests**: 10 pins. One test-side bug caught (port faithful): 5+66=71='G', not
  'H' — a char-code arithmetic slip in the assertion.
- Integration note: Actor's simplified portraitStates Set (round 331) can later be
  replaced by PCStatsStruct.States; the AddPortraitIcon/DisablePortraitIcon seams
  already gate on hasPCStats.

## 2026-11-13 — round 355: second action batch (wave 4)

Mechanical sweep: +8 actions (517 engine pins, 21 in ActionLinks.js).

- **SetFaction / SetTeam / SetHP** (Actions.cpp:438,501,452): SetBase on the target,
  using the objects[1]-or-self rule (matching resolves objects[1] for actions).
- **SetSavedLocation** (Actions.cpp:981–998): the iwd2 zero-point branch saves the
  actor's current Pos + orientation; the pst branch saves the given point + int0
  facing (IE_SAVEDXPOS/YPOS/FACE).
- **SetAreaScript** (Actions.cpp:936): map.setScript(resref, slot, false) — the
  resref rides string0Parameter (the engine's resref convention).
- **SetMusic** (Actions.cpp:1922): map.SongList[int0]=int1, guarded int0<10 and
  map-present; SongList lazily created.
- **StartCutSceneMode / EndCutSceneMode** (Actions.cpp:840–848): a new
  runtime.setCutSceneMode host seam (default no-op).
- **Tests**: 8 pins — self vs objects[1] targeting, both SetSavedLocation branches,
  SetAreaScript/SetMusic guards, the cutscene toggle, and one end-to-end SetFaction
  through initializeIEScript + executeAction. One lint fix (??= assignment-in-
  expression split into a statement).

## 2026-11-13 — round 356: event-trigger batch + matchTriggerWithObject (waves 2, 4)

Mechanical sweep: +29 event triggers (526 engine pins, 67 in StatTriggerLinks.js)
and the Scriptable.matchTriggerWithObject primitive they ride.

- **matchTriggerWithObject** (Scriptable.cpp) ported to Scriptable: iterates the
  trigger list, matches triggerID, filters param2 when a param is given, then
  delegates the object check to matching.matchActor(this, param1, obj) via the
  services.scriptRuntime seam. Complements the existing matchTrigger.
- **Plain event triggers** (MatchTrigger): WasInDialog, Die, TookDamage,
  NamelessBitTheDust.
- **Object event triggers** (MatchTriggerWithObject): WalkedToTrigger, Clicked,
  Disarmed, StealFailed, PickpocketFailed, PickLockFailed, OpenFailed, DisarmFailed,
  HarmlessOpened, Closed, HarmlessClosed, Unlocked, Entered, HarmlessEntered, Died,
  PartyMemberDied, Killed, Joins, Leaves; and the int0-param variants HitBy, Heard,
  Detected, ReceivedOrder.
- **Faithful quirks**: Opened also fires on DisarmFailed (Triggers.cpp:1741);
  AttackedBy marks the resolved attacker as objects.LastMarked when it is a
  different actor (Triggers.cpp:3395).
- **Tests**: 9 pins — matchTriggerWithObject id/param2/actor-existence filtering,
  each event family, the Opened/AttackedBy quirks, and one end-to-end Died through
  initializeIEScript + evaluateTrigger. Two lint fixes (optional chain, unused import).

## 2026-11-13 — round 357: CanSee/SeeCore + See/Detect/LOS perception (wave 4)

Mechanical sweep: +3 perception triggers (540 engine pins, 70 in StatTriggerLinks.js)
and the CanSee/SeeCore helpers they ride.

- **CanSee** (GSUtils.cpp:561–599): target ValidTarget(seeflag) → same-area →
  visual-range (WithinRange) → LOS (map.IsVisibleLOS). Actor senders use
  GetVisualRange (halved when halveRange); non-actor senders use the voodoo range
  and only do the LOS check under RULES_3ED (the iwd2 ar6102 SeeDeadMandal
  thick-wall quirk). range=false skips the range check but NOT the final LOS check.
- **SeeCore** (GSUtils.cpp:604–640): builds the GA flags (NO_UNSCHEDULED always;
  +DETECT for extraFlags&2, +NO_HIDDEN for &4, +NO_DEAD when int0==0), resolves the
  target, then CanSee. On success marks LastSeen/LastMarked (actors, or 3ed) +
  LastTrigger; extraFlags&1 (pure LOS) marks only LastTrigger.
- **See / Detect / LOS** (Triggers.cpp:2377–2404): See = SeeCore(4) (0 under 3ed),
  Detect = SeeCore(2), LOS = SeeCore(5) (3 under 3ed) AND then Range. The Range
  handler was extracted to a named rangeTrigger so LOS reuses it.
- **Tests**: 14 pins — CanSee area/range/LOS/validity branches, the non-actor voodoo
  path, SeeCore marking + pure-LOS + dead-target gating, the three triggers, and one
  end-to-end See through initializeIEScript + evaluateTrigger. Two test-side bugs
  caught (port faithful): range=false still does the final LOS check; See's symbol
  0x401C masks to trigger ID 0x1C (the 0x4000 condition bit) for evaluateTrigger.

## 2026-11-13 — round 358: party-gold actions + Game.addGold (waves 4, 5)

Mechanical sweep: +3 gold actions (549 engine pins, 24 in ActionLinks.js) and the
Game party-gold pool they ride.

- **Game.partyGold + addGold** (Game.cpp:1414–1427): the shared pool, clamped at 0
  with signed arithmetic; gain/loss feedback rides a goldFeedback host seam
  (DisplayConstantStringValue GotGold/LostGold is presentation).
- **GivePartyGold** (Actions.cpp:2884): the sender contributes min(requested, its
  own IE_GOLD), debits its own base gold, and adds to the pool; a non-actor sender
  gives the full amount.
- **DestroyPartyGold** (Actions.cpp:2900): removes min(pool, requested).
- **TakePartyGold** (Actions.cpp:2910): removes min(pool, requested) from the pool
  and pays it to the sender ONLY if the sender is not InParty (the PST limlim shop
  fix — party members don't receive the taken gold).
- **Tests**: 9 pins — addGold accumulate/clamp/no-op/feedback, each gold action's
  caps and party/non-party behavior, and one end-to-end GivePartyGold through
  initializeIEScript + executeAction. One test-side fix: the game must be passed as
  initializeIEScript's top-level `game` param (it overrides matchingOptions.game).

## 2026-11-13 — round 359: dialog token actions (wave 4)

Mechanical sweep: +3 token actions (554 engine pins, 27 in ActionLinks.js) — the
dialog/text token-substitution primitives.

- **Parameter union clarified**: upstream Action's string0Parameter /
  variable0Parameter / resref0Parameter are a union (same memory, GameScript.h:156);
  the engine's string0Parameter/string1Parameter carry all three interpretations.
- **ScriptRuntime.tokenDictionary** (core->GetTokenDictionary()) + a **getString**
  host seam (TLK resolution is presentation). Actor.getShortName (Actor.h:677) added.
- **SetToken** (Actions.cpp:3278): tokenDictionary[string0] = getString(int0).
- **SetTokenGlobal** (3286): tokenDictionary[string1] = String(CheckVariable(string0))
  — SetTokenAsString's fmt "{}" numeric-to-string.
- **SetTokenObject** (3292): tokenDictionary[string0] = target.GetShortName() (actor
  only; the name, not the scriptname).
- **Tests**: 5 pins — each token action, the non-actor no-op, and one end-to-end
  SetToken through initializeIEScript + executeAction (getString via runtimeOptions).

## 2026-11-13 — round 360: area/XP triggers (wave 4)

Mechanical sweep: +5 triggers (558 engine pins, 75 in StatTriggerLinks.js).

- **AreaCheck** (Triggers.cpp:2816): current area's GetScriptRef vs the resref
  (string0), case-insensitive (ResRef semantics); no area -> 0.
- **AreaType** (Triggers.cpp:2934): map.AreaType & int0; AreaMap gains an AreaType
  field (the AT_* flags from the ARE header). Upstream returns 1 when there is no
  map — kept.
- **XP / XPGT / XPLT** (Triggers.cpp:2101–2140): unsigned IE_XP compare on the
  resolved target.
- CheckSkill/GT/LT deferred: GetSkill needs the skillstats/stat2skill thieving-skill
  tables (a later slice).
- **Tests**: 4 pins — AreaCheck case-insensitivity + no-area, AreaType flags + the
  no-map->1 quirk, the XP family, and one end-to-end AreaCheck through
  initializeIEScript + evaluateTrigger.

## 2026-11-14 — round 361: Game world script pass (wave 5)

- Ported the world script pass in `packages/engine` (`Game.cpp:1599–1690`).
  The path scheduler drains before map updates and synchronizes after eviction.
  Combat and music transitions, state-override/banter counters, timed events,
  and death/reform precedence follow the upstream order. The silent-tick
  counter is scoped to the Game instance so independent engines can coexist.
- Ported `DelMap`'s current/master-map protections, forward-index eviction,
  familiar and PST conditions, and post-removal index adjustment
  (`Game.cpp:747–824`). The engine keeps areas resident until a `CanFree`
  service is present. Area purge, swapout, pathfinding, music and UI use
  injected services.
- Ported the time-stop owner, immunity, and expiry queries
  (`Game.cpp:2137–2152,2431–2440`). The area pass clears the expired owner
  (`Map.cpp:480–483`) and remains a follow-up with actor queues and `CanFree`.
  The browser still runs the legacy sim. See [the tick spec](../../../../packages/engine-docs/mechanics/runtime/tick-loop.md#4-script-pass-gameupdatescripts-gamecpp15991671).
- Nine headless tests cover ordering, live map iteration, music, eviction,
  timed events, party end conditions and time stop.

## 2026-11-14 — round 362: area script pass and actor queues (waves 2 and 5)

- Ported the `Map::UpdateScripts` pass and its queue generation, sorting,
  visibility autopause and step gates (`Map.cpp:424–646,678–689,1704–1715,
2395–2472`). Equal-Y actors retain reverse insertion order under stable
  JS sorting. Fog, the unported actor-state/death and movement primitives,
  region entry and travel, spawn processing and presentation use services.
- Ported `CanFree` and connected it to `Game.delMap`. Extended party, exit
  flags, chase actions targeting a local PC, the cutscene runner and limbo
  all block eviction (`Map.cpp:2607–2636`). The existing host service can
  still veto eviction.
- Added actor scheduling, forced checks, immobility and trap/exit bookkeeping
  (`Actor.cpp:6662–6678,8266–8285,8390–8400,10823–10859,11353–11357`).
  The half-hour schedule subtraction now wraps through unsigned 32-bit before
  `GetHour`, matching `Interface.h:115` and `includes/globals.h:158`.
- Eight headless tests pin area sequencing, queue membership, time stop,
  movement gates, region dispatch and eviction. The browser continues to
  use the legacy sim. See [the tick spec](../../../../packages/engine-docs/mechanics/runtime/tick-loop.md#map-script-pass).

## 2026-11-14 — round 363: direct InfoPoint and polygon behavior (waves 2, 5 and 6)

- Ported GemRB polygon rasterization, hit testing, rectangle intersections,
  and wall baseline and disable flags (`Polygon.cpp:15–368`). The first
  matching span and final-row clipping are preserved.
- Added the direct Highlightable trap state and InfoPoint ARE mounting,
  cursor lookup, entry gates and trigger ordering
  (`Highlightable.cpp:18–79,242–269`, `InfoPoint.cpp:20–211`,
  `TileMap.cpp:242–323`, `AREImporter.cpp:615–699`). Feature-dependent
  use-point flags live on the engine object.
- Connected Map's script pass to the direct travel check, party gather,
  destinationless scripts and trap-latch clearing
  (`Map.cpp:357–395,3386–3397`, `Game.cpp:1273–1327`).
  Destination transfer, trap disarm actions, and the full ARE loader
  remain separate ports. The browser still runs the legacy sim.
- Added eleven tests, including an original BG2 demo ARE mounting check.

## 2026-11-14 — round 364: cross-area travel (waves 2, 4 and 5)

- Ported `Map::MoveToNewArea`, entrance resolution, and actor removal
  (`Map.cpp:258–354,2558–2604`). Whole-party and selected exits issue
  generated `LeaveArea` actions through the direct script runtime.
- Ported eight travel action links and `MoveBetweenAreasCore`
  (`Actions.cpp:2671–2684,3194–3275`, `GSUtils.cpp:1365–1417,2005–2016`).
  An unavailable destination leaves the actor in the source area.
  Loading, autosave, landing-cell adjustment, travel VFX, and the deferred
  `MoveToArea` effect use services.
- Ported position reset and movement-command order
  (`Actor.cpp:5139–5156,11545–11551`, `Movable.cpp:931–941`), familiar
  transfer (`Game.cpp:2597–2604`), and case-insensitive world-map resref
  lookup (`WorldMap.cpp:171–203`, `includes/ie_types.h:104`).
- Five tests cover entrance fallbacks, transfer state, roster order, action
  variants, and a travel region executing through the real dispatcher.
  The browser continues to use the legacy sim.

## 2026-11-14 — round 365: deferred NPC travel (waves 2–5)

- Replaced the travel effect service with direct `CreateMovementEffect`
  and opcode 186 dispatch (`GSUtils.cpp:1363–1379`,
  `FXOpcodes.cpp:617,5492–5538`). A persistent effect carries the destination,
  point, facing, and the one-time departure marker in `Parameter6`.
- Ported NPC roster insertion/removal and attachment during map loading
  (`Game.cpp:276–288,828–844,882–889,955–978`). A resident destination also
  attaches pending actors when selected so the effect can finish on its next
  refresh. Eviction drops persistent actors' map backlinks while keeping
  their area names (`Map.cpp:2025–2036`).
- Ported map effect refresh, actor persistence flags and the projectile
  immunity gate relevant to the generated self effect
  (`Map.cpp:1602–1609`, `Actor.cpp:5755–5776,10453–10465`,
  `EffectQueue.cpp:774–817,2277–2307`). Generic outer effect immunity and
  NPC level and quick-slot initialization remain separate.
- Five tests cover deferred arrival, effect reinitialization, resident and
  immediate destinations, immunity, and reattachment after eviction.

## 2026-11-14 — round 366: direct search-map queries and arrival adjustment (waves 5 and 8)

- Added `TileProps` storage for decoded SR flags and the direct PathFinder
  queries, actor footprints, overlap clearing, grid rays and position
  adjustment (`TileProps.cpp:124–175`, `PathFinder.cpp:640–680,703–1034`,
  `PathFinder.h:164–177,370–437`). The mutable flag buffer belongs to
  the area. Material, elevation, and lighting properties remain pending.
- Connected `AreaMap` occupancy, walkability, LOS, and arrival adjustment
  to the decoded SR terrain. Area instances without SR terrain can still use
  the existing callbacks. Full path search and movement remain separate.
- Eight tests cover flag fixups, footprints, LOS, adjustment order and
  arrival, including relocation on the original BG2 demo AR0601 search map.
  The browser continues to use the legacy sim.

## 2026-11-14 — round 367: direct route search (waves 5 and 8)

- Ported the weighted Theta*/A* search, its sight and distance stop tests,
  path reconstruction and facing (`PathFinder.cpp:293–610`). The JS port
  uses request-local arrays and sparse priority buckets, preserving the
  four-slot chunk traversal and equal-cost pop order.
- Added actor footprint token snapshots and the synchronous area request
  entry point (`TraversabilityCache.cpp:36–61,68–84,305–318`,
  `PathFinderScheduler.cpp:766–817`). The synchronous port builds each
  snapshot from live actors. Incremental caching and worker scheduling
  remain separate.
- Nine tests cover queue ordering, wall detours, strict approach range, actor
  blocking, facing, and a route through the original BG2 demo AR0601.
  The area can return a path. WalkTo and DoStep still need to consume it.

## 2026-11-14 — round 368: direct actor walking and collision (waves 2, 4 and 5)

- Connected direct WalkTo, repath and waypoint handling to synchronous
  route requests, then consumed those routes in the area tick
  (`Actor.cpp:6680–6687,8293–8323`, `Movable.cpp:319–574,617–847`).
  Movement carries subpixels and retains the original route on a failed
  repath. Worker request lifecycle and stale-result trimming remain pending.
- Ported collision lookahead, backoff, bump-aside and return, and the
  four-pixel SIDEWALL check (`Movable.cpp:174–309,412–543`). The map
  uses direct movement when it has SR data and retains existing callbacks
  for areas without it.
- Added the point movement action family and native dialog approach on
  SR-backed maps (`Actions.cpp:1186–1338`, `GameScript.cpp:508,816–818,926–927,1084`).
  Movement-rate and INI speed laws use injected capacity and avatar data
  (`Actor.cpp:5310–5384`). Seven headless tests cover script-driven walking,
  movement state, collisions, waypoints and speed.

## 2026-11-14 — round 369: fleeing, random walks and line movement (waves 2, 4 and 8)

- Ported pathfinding's flee probes, random-walk sampling and line path
  helpers (`PathFinder.cpp:133–272,612–637`). Zero step time and an
  exhausted backward probe terminate random walks instead of looping.
- Connected these paths to the area and actor movement state
  (`Map.cpp:2686–2709`, `Movable.cpp:117–130,772–777,849–928`).
  Fleeing uses synchronous route search. Line rebound reflects facing
  while keeping the original ray, as upstream does.
- Registered the flee variants, timed/continuous random walking, turning
  and flying (`Actions.cpp:1597–1623,5730–5796,6089–6110`,
  `GSUtils.cpp:2617–2679`). Eight headless tests pin movement and
  script lifecycle. Worker scheduling and the legacy browser migration
  remain separate.

## 2026-11-14 — round 370: path request scheduling (waves 2, 5 and 8)

- Ported typed path operations, actor request snapshots, priority and
  wrapping request IDs (`PathFinderRequest.h:39–59,78–174,184–247`,
  `Actor.cpp:292–301,679–685`).
- Added engine-owned immediate and zero-worker queued modes. Queued mode
  uses the post-script sync to snapshot the area and dispatch requests.
  The following sync calculates those routes on private tile copies.
  Model cancellation and map teardown apply to queued and delivered
  results. Immediate remains the default for existing engine callers.
  Worker transport, early publication and expiration of in-flight worker
  requests remain pending (`Game.cpp:1608,1645–1646`,
  `PathFinderScheduler.cpp:65–179,341–468,614–819,1021–1030`).
- Walking, repaths, waypoints and fleeing now share the request lifecycle.
  A pending replacement leaves the old route usable and trims stale lead
  nodes only when the new line is walkable. Nine headless tests cover
  requests and their tick and movement effects
  (`Movable.cpp:319–366,577–615,644–779,949–975`).

## 2026-11-14 — round 371: worker-backed pathfinding (waves 5, 7 and 8)

- Ported worker slot priority claims, per-job snapshots, early result
  drain and 60-frame expiration (`PathFinderScheduler.cpp:306–338,558–705,921–1063`,
  `PathFinderScheduler.h:245`). Main-realm queues and host messages
  replace cross-thread mutexes and wakeups. Each worker caches the last
  snapshot by version and paints into a private tile copy.
- Added Node and web transports behind an injected worker factory.
  Numeric actor identity and plain coordinates cross the channel.
  Node and browser workers supply their host clock and use a local
  deterministic engine RNG. Immediate stays the default without an
  injected worker factory. The browser build publishes a module worker
  for the direct engine. The legacy browser sim continues to drive gameplay.
- The owning host stops the scheduler on teardown. A failed slot makes
  eligible work available again. Cancellation, map deletion and
  shutdown discard late replies (`PathFinderScheduler.cpp:181–276,709–764`).
  Seven headless tests include a live Node worker round trip.

## 2026-11-14 — round 372: direct fog and exploration (waves 1, 4, 5 and 6)

- Ported packed explored and visible masks, 32-pixel fog coordinates,
  small/large visibility rays, wall and door behavior, debug overrides and
  the timer-driven refresh (`GameData.cpp:1048–1112`,
  `FogRenderer.h:44–54`, `Map.cpp:711–725,2711–2719,3012–3118`).
- Routed exploration actions, cutscene facing and visual-range updates
  through the direct area model (`Actions.cpp:1800–1819,3780–3799,5406–5426`).
  Spawn execution and spatial audio are injected. The direct actor circle
  is the fallback until the avatar model is ported. JS uses actor
  traversal order to dispatch deduplicated spawn candidates.
- Read and serialize the ARE explored bytes (`AREImporter.cpp:1621–1624,
1858–1859,2489–2490`). Corrected the ARE spec's previous search-grid
  claim: the mask uses the 32-pixel fog grid in `FogRenderer.h:44–54`.
  Headless tests cover both fog modes, timer and script updates, fixture
  round trips, and the original BG2 AR0601 WED and ARE. Raster fog in the
  direct renderer remains pending.

## 2026-11-14 — round 373: authored area spawn points (waves 1, 2, 4 and 5)

- Wired fog and the area script pass to the direct authored spawn
  lifecycle. Spawn records are area-owned copies with ARE frequency and
  BGT difficulty normalization. Ported the schedule, day/night chance,
  placement, budget and re-arming rules, including group overshoot and
  strict visibility, proximity and time checks
  (`Map.cpp:49–84,2210–2219,2819–2932`, `AREImporter.cpp:996–1036`).
- Added script controls for named spawn points and party base experience
  levels for spawn budgets. Classic class-table metadata and IWD2 class
  sums use the direct engine. Six headless tests cover these behaviors
  (`Actions.cpp:6451–6483`, `Actor.cpp:5162–5190`, `Game.cpp:648–662`).
- The game data service supplies fresh Actors through its CRE importer.
  An empty authored creature list skips the indexed creation pass.
  INI spawning and the rest-interruption pipeline are separate ports.
