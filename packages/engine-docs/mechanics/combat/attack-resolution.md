# 3. Combat and survival

[Gameplay index](../index.md) · [Executable tests](../../test/combat/attack-resolution.test.js) · [Line of sight](../../test/combat/attack-resolution.los.test.js) · [Stock BG2:EE dice](../../test/combat/attack-resolution.bg2ee.test.js) · [Reach and THAC0 assembly](../../test/combat/attack-resolution.reach.test.js) · [Death side effects](../../test/combat/attack-resolution.die.test.js) · [Launch arguments](../../test/combat/attack-resolution.ranged.test.js) · [Footprint radii](../../test/combat/attack-resolution.footprint.test.js) · [Death flags and stance](../../test/combat/attack-resolution.stance.test.js) · [Large-creature targets](../../test/combat/attack-resolution.large.test.js) · [Pre-roll gates](../../test/combat/attack-resolution.gates.test.js) · [Hand sequence](../../test/combat/attack-resolution.hands.test.js) · [Die gates](../../test/combat/attack-resolution.die-gate.test.js)

## From attack order to swing

An Attack action resolves its target, walks to weapon reach when needed,
and resumes the attack when close enough. The ITM header's range
contributes `range + 1` feet, capped by the actor's visual range, and
door and container targets get ten more feet. The swing itself also
needs the same area, line of sight and sight of the target; otherwise
the actor walks to `Feet2Pixels(reach)` plus three times each circle's
footprint radius — the attacker's always, the target's only when it is an
actor (`GSUtils.cpp:1671–1676`) — so a stock size-1 circle adds 3 px each
and a size-5 circle adds 16 × 3 (`Selectable.cpp:18–25`). Attacking a new persistent target announces the
attack and screams a war cry once; re-issuing on the same target is
silent. Upstream counts a target as persistent only once it is reached, so a creature behind a fence announced the same attack with every try;
the port remembers whom it named last, as the original engine does (rule 25; ATTACKLOG-1). One persistent Attack action serves manual orders and authored
AI alike. Equipped weapon headers supply speed,
reach, THAC0 bonus, and damage dice. Empty hands are a real item, not a
hard-coded fallback: the fist slot holds `GameData::GetFist(cls, level)`
— `fistweap.2da`, or `monkfist.2da` under the EE creature tables, resref
`FIST` when the table is absent — so the dice are whatever that ITM says
(stock BG2:EE `FIST` is 1d2, the level-1 monk `MFIST1` is 1d6). A slot
with no hitting header makes `GetCombatDetails` fail and the attack
return; nothing substitutes 1d2. `core/GameScript/GSUtils.cpp:1598–1634,1671–1676`,
`core/Inventory.cpp:1453,1474,1529`, `core/Scriptable/Actor.cpp:7165–7172,7710–7713`,
`core/GameData.cpp:791–817`.
[Reach, THAC0 assembly and death](../../test/combat/attack-resolution.reach.test.js)
walks a 4-foot weapon through each of those gates: reach 30 when the
header says 40, a 70-pixel walk when the target is out of reach, the
door's 227-pixel walk (14 feet + 3), and one war cry for two swings.
[Line of sight](../../test/combat/attack-resolution.los.test.js) closes the
gate's last limb with the real ray instead of a stub: a `SIDEWALL` on the line
refuses the swing (and the padded walk above is the one it then takes), a
shut-but-transparent door (`PASSABLE|DOOR_IMPASSABLE`) is still seen through and
an opaque one is not — the `SearchMapFixupEntry` rewrite of
`PathFinder.h:164–177`, not the door bit — and the gate asks the **pixel**
overload with `Pos` (`GSUtils.cpp:1615`), which is why the two
`Map::IsVisibleLOS` overloads (`Map.cpp:2304–2313`) must stay distinct.
[Attack action and reach](../scripting/bcs-interpreter.md#12-weapon-reach-and-the-attackcore-walk-or-swing-round-65-landed)

APR is stored doubled. CRE import doubles the raw byte and subtracts
11 when the result exceeds 10. Each round flips a per-actor bit and
computes `(APR + bit) >> 1`, giving two swings in the first round and
one in the next for doubled APR 3. A true zero-APR actor gets zero
swings. Haste can alter the doubled value after normal stat modifiers.
The engine runs GemRB's own schedule: a round lasts
`ATTACK_ROUND` from the game's ini (`core/Core.js`, `ATTACK_ROUND` →
`DURATION`; BG2:EE ships **100** ticks, 6.7 s at 15 Hz), the first swing
waits for the initiative delay. It uses
`attack_round_size × speed factor / (attacksperround × 10)`, with the
unsigned product narrowed before division. Weapon speed plus its
bonus floors at zero before the luck-adjusted roll is added. The
resulting speed factor is clamped to 0–10.
Later swings add `round_size / attacksperround` — to that
initiative-derived time, so a nonzero speed factor _delays_ the first swing
rather than shortening the round.
[attack-resolution.test.js](../../test/combat/attack-resolution.test.js)
pins four speed-factor vectors (0, 7, the 10 clamp, the 0 floor) against
BG2:EE's own `gametime.2da` numbers, and the `(APR + bit) >> 1` alternation.
IWD2 dual wielding adds a single off-hand swing, assigned at the end
of the round (`Actor.cpp:6734–6747,7468–7478,7495–7526`).
Monk unarmed APR is
`GetMonkBonus(0, GetMonkLevel(), actor)` — monk class levels divided by
the `clswpbon` `UNARMED_DIVISOR` for the class row plus the kit row
(BG2:EE: `MONK` 3, every other row 0), capped at 6
(`core/GameData.js:1612–1648`; `GameData.cpp:820–856`).
`plugins/CREImporter/CREImporter.cpp:1306–1309`,
`core/Scriptable/Actor.cpp:2845–2860,6729–6752,6854–6889,7495–7526`.
[APR and Haste details](../characters/stat-modifiers.md#reversetohit-and-the-thac0apr-import-round-45)

### Before the roll

`PerformAttack` can return without drawing or swinging. The machine runs
**fifteen** such arms, in this order, before anything is drawn
(`Actor.cpp:7401–7517`); only two of them stamp `Timers.lastAttack` and the rest
return silently after a log line:

1. **Avatar removed.** `Modified[IE_AVATARREMOVAL]` non-zero returns at once — above
   every other arm, so nothing is stamped and no party flag is raised (`:7401`).
2. **Party attacker flag.** An `InParty` actor sets `game->PartyAttack` (`:7403–7408`).
   The port also records a `lastPartyAttack` snapshot for the host HUD — a port
   addition, not upstream.
3. **Round expiry.** A zero `roundStart`, or `gameTime - roundStart` beyond
   `attack_round_size`, runs `InitRound` first (`:7407–7410`), which resets
   `attackcount`, `attacksperround` and `nextAttack`.
4. **No attacks left.** `attackcount == 0` **stamps `lastAttack`** and returns
   (`:7413–7417`).
5. **Zero APR.** Logged as an error and returned, because the division below it
   would be by zero (`:7421–7424`).
6. **Too early, or the same tick.** `nextAttack > gameTime` or `gameTime == lastAttack`
   **stamps `lastAttack`** and returns (`:7428–7432`) — a second attack order processed
   in the same tick lands here.
7. **Eligibility.** `ShouldStopAttack()` true logs "Attack by dead actor!" and returns
   without stamping (`:7434–7438`).
8. **No target id.** A zero `objects.LastTarget` logs "Attack without valid target ID!"
   (`:7441–7444`).
9. **Unknown target.** `area->GetActorByGlobalID` finding nothing logs "Attack without
   valid target!" (`:7445–7449`).
10. **Target-side party flag.** A non-party attacker whose target `IsInExtendedParty()`
    sets the same flag (`:7451–7454`).
11. **Engagement bookkeeping.** `target->AttackedBy(this)`, then a berserk attacker
    writes `BaseStats[IE_CHECKFORBERSERK] = 3` (`:7456–7461`).
12. **Hand choice.** Under 3rd edition only the last attack is off-hand
    (`attackcount == 1 && IsDualWielding()`); otherwise it is the second attack of the
    round, and the fourth too under Improved Haste (OFFHAND-1 below; upstream alternates on
    `(attacksperround - attackcount) & 1`). An empty off-hand forces the main hand
    (`:7465–7483`).
    The decrement that drives the alternation is `attackcount--` at `:7524`, _before_
    the roll, and the next swing is paced by `nextAttack += round_size / attacksperround`
    (`:7525`): a 2e APR-2 dual-wielder therefore swings main at tick 1 and off-hand three
    ticks later at `round_size` 6, an odd APR 3 gives main/off/main, and a 3e dual-wielder
    holds the off hand for the **last** attack only.
    [The hand file](../../test/combat/attack-resolution.hands.test.js) drives those
    sequences through repeated `performAttack` calls and records the `WeaponInfo` each
    swing reads.
13. **Weapon details.** A false `GetCombatDetails` returns here (an empty slot, for one),
    before `RegisterFavourite` (`:7447–7449`), which then runs (`:7451–7453`).
14. **Initiative.** When `nextAttack` is still zero, `speed factor = header Speed + speed`
    (floored at 0) plus a `LuckyRoll(1, 6, −4, LR_NEGATIVE)` draw, clamped 0…10, sets
    `nextAttack = attack_round_size × sf / (attacksperround × 10) + gameTime`; a non-zero
    result **returns before the attack roll** (`:7495–7510`). This d6 is the first draw an
    ordinary swing makes — before the attack die.
15. **Out of reach.** The post-details re-check repeats the area and personal-range test
    and returns with the log line "Attack action didn't bring us close enough!"
    (`:7473–7477`).

[The gate file](../../test/combat/attack-resolution.gates.test.js) pins the arms a
swing cannot otherwise observe — the avatar gate's position above the party flag, both
silent-stamp rules (4 and 6), the two missing-target returns, the two `PartyAttack`
writes and the berserk stamp. The initiative formula is pinned by
[the launch file](../../test/combat/attack-resolution.ranged.test.js) and the boundary
vectors below.

The same-tick equality is pinned by [the launch file](../../test/combat/attack-resolution.ranged.test.js):
a second call at the tick already stamped on `lastAttack` records no `useItem`,
and the next tick from the same actor launches again.

## Hit roll and defense

**Boundary.** Start after the swing has been scheduled and a hitting header chosen. End at the call to ModifyWeaponDamage or an early miss return.

### What GetCombatDetails hands the comparator

A slot with no hitting header fails here and nothing is rolled. Otherwise the weapon bonus is `header THAC0Bonus + launcher THAC0Bonus`, negated when ReverseToHit; damage starts as `header DamageBonus + launcher DamageBonus`, gains the left/right dual-wield stat, `IE_DAMAGEBONUS`, the `wspecial` column-1 bonus for the proficiency stars and the ranger's favoured-enemy bonus; speed is `-IE_PHYSICALSPEED` plus `wspecial` column 2. The proficiency total is `GetNonProficiencyPenalty(stars)` plus `GetProficiencyBonus(...)`, negated under ReverseToHit, with the `clasthac` kit and class rows added **after** the inversion because those rows are stored negative. The attack value H itself is `GetToHit(wi.wflags, target)`, read after every bonus; only the PST critical-enhancement stat (`criticalBonus++`) follows it. `core/Scriptable/Actor.js:7102–7178`, `Actor.cpp:7025–7100`. [Reach, THAC0 assembly and death](../../test/combat/attack-resolution.reach.test.js) pins one literal slot: header +2 and launcher +1 write −3 under ReverseToHit, damage 5 + 2 + 0 + 3 + 2 + 4 = 16, speed −2 + 1 = −1, and proficiency 4 + 1 inverted to −5 with kit 1 + class 2 lands at −2. A successful comparison, a displayed hit and actual HP loss are three different observations. For input preparation see [THAC0 and APR](../characters/stat-modifiers.md#reversetohit-and-the-thac0apr-import-round-45) and [defense buckets](../characters/stat-modifiers.md#getdefense-decoded--invisibility-dexac-and-the-deflection-bucket-round-56).

### Fighting with two weapons

`stylbonu.2da` gives the change of the THAC0 for each hand: 4 and 8 without skill, 2 and 6 with one
star, 0 and 4 with two, 0 and 2 with three. Upstream adds these to the proficiency bonus, which it
negates for THAC0 games (`core/Scriptable/Actor.cpp:6986`, `:7076`), so the penalty became a bonus.
It also swaps the hands, because the order of its enum and of its column names differ
(`core/GameData.h:82–83`, `core/GameData.cpp:872`). Port deviation (owner directive, TWOWEAPON-1):
the port subtracts the change and reads each hand's own column. IESDP documents the table.

### Inputs and draw order

Use signed integers for adjusted hit, defense and bonuses. Interpret the critical-hit stat as signed before addition. S is the positive attack die size from ATTACK_ROLL_DICE_SIDES, normally 20. The third-edition feature controls the second draw. ReverseToHit independently controls the comparison. Never infer one flag from the other.

1. Draw R with LuckyRoll(1, S, 0, critical). Classic critical score = R + signed attacker critical-hit stat + prepared critical bonus. Use the bonus with its existing sign. Luck preserves natural extremes in this mode.
2. With third-edition rules, discard that score and draw a second critical-mode die. Threat minimum = weapon critical range − signed critical-hit stat. Score becomes 1 if this second roll is below the minimum or the **attacker** has SPECF_CRITIMMUNITY, otherwise S. The first R remains the comparison and fumble die.
3. Compute preliminary damage **before** testing success, even on a miss. Start at zero. If DiceThrown is below 256, use damage-luck mode. For a non-third-edition large target with nonzero AltDiceSides, use AltDiceThrown, AltDiceSides and prepared damage bonus − header DamageBonus + AltDamageBonus. Otherwise use normal dice and the prepared bonus. Floor the rolled result at one inside this branch only. A skipped branch leaves zero and consumes no damage roll.
4. Set critical = (score ≥ S). Obtain target defense D for the header damage type, weapon flags and attacker even for a critical. Let H be the effective attack value assembled before this comparison. With reverse scoring the modifier M is D and threshold T is H. Otherwise M is H and T is D.

GemRB `core/Scriptable/Actor.cpp:7395`, `Actor.cpp:7570–7605`. Draws here are calls to LuckyRoll. A multi-die call can consume multiple generator values. Record both call order and results when replaying.

### Ordered decision and side effects

Apply only the first matching comparison row, then process every subsequent gate in order. The comparison itself draws nothing and changes no actor state.

| First matching condition                | Provisional success              |
| --------------------------------------- | -------------------------------- |
| Critical                                | true                             |
| Defender is immobile or has STATE_SLEEP | true                             |
| R = 1                                   | false                            |
| Reverse mode (THAC0)                    | R + M equal to or greater than T |
| Otherwise                               | R + M strictly greater than T    |

1. **Eye of the Sword.** If the defender has EXTSTATE_EYE_SWORD, remove all matching eye effects, remove the corresponding Seven Eyes spell, clear the base bit, force failure and overwrite R with 2. This happens even on an already failed comparison.
2. **Feedback.** With to-hit feedback enabled outside dialogue, show the hand-specific string if available, the possibly rewritten roll, signed modifier, sum and provisional outcome. This happens before the fumble check.
3. **Fumble.** Begin at threshold 1. Find the attacker's CriticalMissModifier effect. If present and eligible for this weapon, add Parameter1 with signed 32-bit interpretation. Do not clamp to one. If R ≤ threshold, log a critical miss, emit the combat message and voice outside dialogue, then apply critical-failure effects. Ranged weapons still use the item with header −2 and MISS plus NOAURA. For a melee party member with breakable-weapons enabled and a breakable weapon, roll 1d10. Only a 1 breaks the slot and equips the best melee weapon. Reset state and return.
4. **Ordinary miss.** On remaining failure, perform the same ranged miss launch if ranged, reset state, log the miss and return. No weapon-break roll.
5. **Hit.** Pass damage and mutable critical status to ModifyWeaponDamage. Protection can still clear the critical. Under third-edition rules the invulnerable target flag then zeros damage. Continue to [damage resolution](#damage-ranged-attacks-and-recovery).

GemRB `Actor.cpp:7606–7690`, `Actor.cpp:9748–9765`. The [port](../../../engine/src/core/Scriptable/Actor.js) separates resolveNonCriticalAttack from performAttack. The former accepts an already chosen modifier. Testing that helper alone cannot establish draw order or final damage.

### Boundary vectors

Unless overridden, use classic rules with S = 20, zero critical bonuses, no Eye, no fumble modifier, a mobile awake target and an unbreakable melee weapon. Supply a normal one-die damage result of 4 for each row, consumed even on a miss. These are expected decision traces. The [comparison tests](../../../engine/test/r2210-attack-hit-law.test.js) pin the isolated comparator in the engine suite; every row below is pinned end to end by [attack-resolution.test.js](../../test/combat/attack-resolution.test.js), which drives `performAttack` with a scripted `LuckyRoll` and asserts the draw order, the branch taken, the payload arguments and that no HP is written. Change one row here and that file fails.

| Mode    |   H |   D |   R | Additional state                          | Provisional → final branch                    |
| ------- | --: | --: | --: | ----------------------------------------- | --------------------------------------------- |
| Reverse |  17 |   5 |  11 | none                                      | 16 < 17, miss → ordinary miss                 |
| Reverse |  17 |   5 |  12 | none                                      | exactly enough, hit → damage processing       |
| Reverse |  17 |   5 |  13 | none                                      | 18 > 17, hit → damage processing              |
| Normal  |   5 |  15 |  10 | none                                      | tie, miss → ordinary miss                     |
| Normal  |   5 |  15 |  11 | none                                      | 16 > 15, hit → damage processing              |
| Normal  |  50 |  15 |   1 | asleep                                    | hit → fumble, despite hit feedback            |
| Normal  |  50 |  15 |   1 | asleep, eligible modifier −1              | hit → damage processing                       |
| Reverse |  17 |   5 |  20 | Eye, eligible modifier +1                 | critical → Eye consumed, R becomes 2 → fumble |
| Normal  |   1 |  30 |   4 | third edition, minimum 19, second roll 19 | critical → damage processing                  |
| Normal  |   1 |  30 |   4 | same, attacker has critical immunity flag | 5 < 30, miss → ordinary miss                  |

### Evidence limits

Port deviation (rule 25; TIEHITS-1): with THAC0, a roll that exactly meets the number needed hits. The
manual that ships with BG2:EE says so ("Mastering Melee and Magic", pp. 15–16): the armour class is
subtracted from the THAC0, a roll "equal to or greater" succeeds, and its fighter with THAC0 18 hits armour
class 5 on a 13. GemRB asks for more (`Actor.cpp:7613`), which made every ordinary attack 5 points of a
hundred less likely to hit. Its own touch attack takes a tie as a hit (`Actor.cpp:11958`).

Port deviation (rule 25; TIEHITS-2, CRITCONFIRM-1): Icewind Dale II follows the third edition as its original engine does. A roll
that meets the armor class hits, and a 20 always does. A roll in the critical range of the weapon only threatens: a second roll has to hit the
same armor class, or the blow stays an ordinary hit. SPECF_CRITIMMUNITY protects its owner. Upstream promises this in a
comment (`Actor.cpp:7568`), but asks only whether the second roll is in the range. So a blow that missed by far could be critical,
and the flag took the critical hits away from the creature that has it.

Port deviation (rule 25; BOWTARGET-1): a melee blow at someone holding a ranged weapon gets +4, as the
game's own hint says (string 60850). Upstream looks for that weapon with the attacker's hand index
(`Actor.cpp:7153`), so a blow with the off hand missed it. The port looks in the target's main hand.

Port deviation (rule 25; OFFHAND-1): the off hand attacks once a round, twice under Improved Haste. Upstream
swings with it every second time (`Actor.cpp:7478`), so a fighter with ten attacks from Whirlwind Attack made five with the
weaker hand. The difference begins at four attacks a round. In a
[test with the original](https://forums.beamdog.com/discussion/comment/473555) no round had two off-hand attacks,
and the extra ones of the early Enhanced Edition were filed as a bug and fixed. The exception for Improved Haste is
what several players report there; which of its attacks is the second off-hand one is not known, so the port
keeps upstream's order for it.

## Damage, ranged attacks, and recovery

Reuse the preliminary damage roll from the comparison phase. Do not roll the weapon dice a second time. The
Strength damage column applies to eligible weapon flags. A valid
alternate dice header can replace the dice and weapon bonus against
`MC_LARGE_CREATURE`. Luck can modify individual damage dice.
The shared damage routine converts weapon damage type, applies the
`dmginfo.2da` resistance mapping, and writes HP. A resistance of
100% can absorb damage, and the supported over-100% rule can heal
from it — "supported" is the `HEAL_ON_100PLUS` feature, on for BG1/BG2/PST and
off for IWD, so the same subtraction heals in one profile and clamps to zero in
the other. The arithmetic (40% of 10 floors to 4, 100% absorbs, 120% heals 2)
is pinned by [attack-resolution.test.js](../../test/combat/attack-resolution.test.js). A lethal stunning hit can leave a living, sleeping target
at 1 HP. `core/Scriptable/Actor.cpp:4476–4492,7588–7598,7715–7729,9962`.
[Damage types and resistances](../characters/stat-modifiers.md#damage-type-resistances-ops-2731-8489--dmginfo2da) ·
[Stunning damage](../characters/stat-modifiers.md#sleep-on-fists-lethal-stunning-damage--statehelpless-39-round-54)

The damage bonus is **signed**: `GetCombatDetails`' out-parameter is `int&`
(`Actor.cpp:7025`), so `damageBonus = header + launcher` then the three
`+= GetStat(IE_DAMAGEBONUS…)` adds (`:7038–7059`) convert the stored `ieDword` to
an `int` and the total handed to `LuckyRoll`'s `int add` can be negative — a real
case, not a theoretical one: `BRAC11.ITM` (Bracers of Binding) carries the
equipping damage-bonus effect with `parameter1 = 0xFFFFFFFB`, i.e. −5 (the effect's
id and its seven shipped writers are named in the
[round's audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round9-combat-rounds-2026-12-16.md)). Adding the raw
bit pattern made one 1d6 swing of 4 deal 4294967295, which `Damage()` took as a
chunking blow and `Die()` applied (M-12, r2098). The port casts at the add with
`signedStat(…)` and narrows the returned value once, and pins it in
[r2098-damagebonus-signed.test.js](../../../engine/test/r2098-damagebonus-signed.test.js);
the general rule is the [integer law](../runtime/integer-law.md).

Resolve the weapon hit **before launch**. After ModifyWeaponDamage, a surviving
critical logs a critical hit, emits feedback and voice outside dialogue and
applies critical-hit effects. An ordinary success logs a hit. Call UseItem with
the computed damage, header −2 for ranged or −1 for melee, NOAURA and the
surviving critical flag. Reset the attack state (`Actor.cpp:7692–7708`).
A ranged **miss or fumble still launches**: `UseItem(slot, −2, target,
UI_MISS | UI_NOAURA)` with no damage payload, while a melee miss launches
nothing at all (`Actor.cpp:7650–7683`).
[Launch arguments](../../test/combat/attack-resolution.ranged.test.js)
pin both sides: one `useItem(3, −2, target, UI_MISS | UI_NOAURA)` call for a
ranged miss and for a fumble, no such call for a melee miss, and no HP
written by either.
The map carries a ranged projectile to impact. Do not repeat the attack
comparison when delivering its payload. Launcher/ammunition selection
and consumption follow the item's extended headers, ranged modifiers
are the ITM's own, and the travel law (speed, area of effect, traps,
dormant projectiles written into a save) is the one in
[Projectile behavior](../magic/projectiles.md).
[Combat tests](../../../engine/test/r1340-combat-ee.test.js)

Lethal ordinary damage runs `Actor::Die` in full, and the order is the
law: the `REALLYDIED` once-only guard (before anything, including the
runtime's `services.die` override), the deselect and the death-message
string, the `Verbal::Die` line, or without one the animation's death sound
([DEATHSOUND-1](../presentation/audio.md#creature-sounds-from-the-animations-files); upstream asks for the line, `:5624–5629`), five cure effects (poison, hold, casterhold with parameter 100,
stun, portrait icon 37), the search-map clear, `REALLYDIED|JUSTDIED` set
and `IDLE` cleared, the `DIE` stance unless the killing blow chunked
with gore enabled, `GENERAL = GEN_DEAD`, the `die` trigger and
`SendDiedTrigger`, the PST `namelessbitthedust` trigger when the corpse is
`PC(0)` (`:5673–5675`), then the killer's `LastKilled` — the killer is
recovered from `objects.LastHitter` when the call passed none (`:5715–5719`),
so a death with no explicit killer still credits `objects.LastHitter` — the `killed`
trigger and +3 additive morale **only when the killer actor is not already
`DEAD|PETRIFIED|FROZEN`** (`:5686–5689`), the party's
`partymemberdied`/`PartyMemberDied` and death autopause, reputation from
class 155/156 and evil alignment (only when `ProcessKillXP` granted XP, the
killer is `EA_CONTROLLABLE` and the game is not in a cutscene). Those three
indices — 0 for class 155, 3 for class 156, 7 for evil — are `reputati.2da`
_columns_, read at row `Reputation / 10 − 1` clamped to 0…19
(`GameData.cpp:672–686`), not rows (`:5699–5715`). `ReleaseCurrentAction` +
`ClearPath(true)` + `SetModal(None)` (`:5717–5719`), `PM_KILLED`, the
`EXTRACOUNT` decrement, the IWD2 plot-critical window and the trailing
`ImmediateEvent()` (`core/Scriptable/Actor.js:5158–5304`; `Actor.cpp:5651–5791`).
[Death side effects](../../test/combat/attack-resolution.die.test.js)
pins that order against a recording killer: the five cure names and
parameters, both internal flags, `GEN_DEAD`, the `DIE` stance, the
killer's trigger and morale, and a 100 → 140 reputation for an innocent
(class 155) with an evil alignment, plus `EXTRACOUNT` 2 → 1. The two limbs
that file leaves unasserted have their own chapter test: [death flags and
stance](../../test/combat/attack-resolution.stance.test.js) pins the search-map
clear that runs **before** `REALLYDIED|JUSTDIED` (`Actor.cpp:5691–5694`), and the
`Gore` + `DAMAGE_CHUNKING` branch that calls `ChunkActor` instead of writing the
`DIE` stance — the stance is written only when the actor is not already in it
(`:5703–5708`). The arms this summary adds beyond the die test — the Die sound,
the `LastHitter` fallback killer, the alive-killer gate, the three reputation
gates, the PST `namelessbitthedust` trigger and the
`ReleaseCurrentAction`/`ClearPath`/`SetModal(None)` trio — are
[the Die gates](../../test/combat/attack-resolution.die-gate.test.js), which also
asserts `ImmediateEvent()` is the last call. Chunky deaths, the fallen-party
overlay and the game-over path follow the same law.
Healing, poisons, regeneration, and their timings are covered under
[effects](../magic/spellcasting.md#effects-stats-and-duration). Inn rest is a separate
[recovery path](../items/commerce.md#rooms-and-rest).
`core/Scriptable/Actor.cpp:5651–5791`.
[Combat test](../../../engine/test/r1340-combat-ee.test.js) ·
[Weapon dice and bonuses](../items/equipment-effects.md#10-weapon-dice-and-bonuses--the-itm-extended-header)

### A weapon that does no damage (HARMLESS-1)

A weapon without dice and without a bonus of its own does none at all, whatever its bearer adds (IESDP, extended header of ITM V1).
GemRB adds the bonuses all the same. The swords of the tutorial's teachers are such weapons. A launcher with a bonus still counts.

## Morale

Morale runs from 0 to 20 and rests at 10. A creature whose morale is at or below its _morale break_ panics: it runs, stands or goes berserk, one in three
each (`pcf_morale`, `Actor.cpp:829–864`). A morale break of 0 never fails. Every _morale recovery time_ (60 ticks for nearly all, 4 seconds) morale moves one
point towards 10, and the panic ends when it is above the break again. Upstream does this only for player classes (`Actor.cpp:3070–3083`);
here the others get back what they lost too (MORALEBACK-1), or a commoner would run for ever.
A creature that goes berserk says so once, not at every check while it rages (RAGETEXT-1, port deviation).

| Cause                                            | Morale |
| ------------------------------------------------ | ------ |
| health falls below a half                        | −2     |
| health falls below a quarter                     | −2     |
| both with one blow                               | −4     |
| a companion or one of its own kind dies in sight | −1     |
| an enemy dies in sight                           | +2     |
| it kills somebody                                | +3     |

The first three rows are upstream's rule with its sum put right (WOUNDMORALE-1; `Actor.cpp:4541–4552`): it takes `chp + damage` for the health that is left, so
its thresholds are never crossed. A blow that kills changes nothing.

Of the 4,735 creatures of BG2:EE, 988 break from their own wounds alone. 522 of them are commoners (class 155). A hobgoblin (morale 10, break 5) stands until it has also seen
a comrade fall. The other causes are pinned in `actor-damage.test.js` and the chapter tests above.
