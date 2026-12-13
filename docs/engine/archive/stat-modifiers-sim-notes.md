# Stat modifiers: sim-era deviation list and RefreshEffects port notes

Archived verbatim from [`stat-modifiers.md`](../mechanics/characters/stat-modifiers.md)
on 2026-12-13 (AGENTS.md rule 25). These notes describe the retired `@grb/sim`
(`sim/spells.js`, `sim/combat.js`, `map.js`, `pcf.js`). The engine port of the same
law is `packages/engine/src/core/Scriptable/Actor.js`; the live page describes it.

## Deviations summary (this round)

1. Haste↔Slow mutual removal by **opcode**, not by the other spell's ResRef
   (the ResRef variant needs the spell-undo machinery, kept backlog).
2. No RULES_3ED main-stat exclusion, no `Parameter2==3` strength dice, no
   portrait icons, no PCF side effects, no spell-state immunities. (APR
   consumption landed in the round-51 recompute pass and reverse-to-hit in
   round 45 — both retired from this round-16 list.)
3. `maximum_values` ability override applies the hardcoded BG2 `MaximumAbility
= 25` (Interface.cpp:1581 default) instead of reading game.ini.
4. Signed comparisons on stat values are done with `x|0` (JS mirror of
   `(signed)GetStat()`), storage stays unsigned 32-bit.
5. op 54 absolute/percent branches compute on the THAC0-form base
   (`target.thac0`); upstream computes on the bonus-form base — the
   bonus↔threshold offset is unmodeled and no BG2 disc record uses op54
   p2=1/2. op 54's `EFFECT_SPECIAL_UNDO` (`FXOpcodes.cpp:760`) and
   `ToHitStats::HandleGenericBonus` (`CombatInfo.cpp:297+`) are not modeled.

Resistances round (ops 27–31/84–89 + `dmginfo.2da` reduction):

6. `HandleDamageTypeMods`'s "Unhandled damagetype" error is logged **once**
   per damage type instead of per hit (`Actor.cpp:7821` logs every hit).
7. `damageActor`'s heal path is uncapped; upstream caps >100 %-resistance
   heals at `hpMax` inside `Heal()` (`Actor.cpp:8166`), a function our sim
   does not have yet. HP may therefore exceed `hpMax` past the cap for now.
8. `ConvertDamageType` header types 6/7/8 flips consult
   `getSafeStat`-based resistances — but with no `dmgInfo` loaded (first
   frames before the async table load resolves) every read is 0 and no flip
   fires, exactly matching the upstream miss branch (`Actor.cpp:4731–4737`).
9. The buggy-data guard is reachable only via raw stat arrays; `SetStat`
   clamping (`:2524–2543`) prevents out-of-range live values, so the guard
   only matters for legacy save data — tests inject it via `prevStats`.
10. CRE seeding round: the saves/resists/luck block decodes **signed**,
    following GemRB's `ieByteSigned` reads (`CREImporter.cpp:1306–1331`)
    over IESDP's unsigned `0-100` column labels (`cre_v1.tables.txt`) —
    parity law: upstream code governs the format docs. `seedBase` exists
    because the import path bypasses `ClampStat` upstream; it is not a
    general "unclamped setBase".

Ability-bonus round (STR→THAC0 row, round 47):

11. The finesse DEX row is **not ported** — not a shortcut: it is unreachable
    on BG2 data (`IE_FEATS1..3` is IWD2-only, `CREImporter.cpp:1521–1524`),
    see the finesse note above. `dexmod.2da` is likewise not loaded yet; it
    feeds missile AC/reaction with ranged combat and the invisibility
    DEX-loss branch (`Actor.cpp:7272–7289`).
12. strmod column 3 (weight/encumbrance, `Actor.cpp:10370`) is materialized
    by `readAbilityTable` but still unread; column 1 (damage) landed with
    round 48's `WeaponDamageBonus`, column 2 (open doors) serves the thieving
    port. `WeaponDamageBonus`'s IWD2 `third` branch (150 % two-handed / 50 %
    off-hand, `Actor.cpp:7679–7684`) is not ported — unreachable on BG2.
13. `GetStrengthBonus`'s `RULES_3ED` branches (`Interface.cpp:3962`,
    `GetDexterityBonus` at `:3972–3983`) are the IWD2-style path; BG2 sets
    the flag off, so only the non-3ED branch is ported.

Alt damage dice round (round 50):

14. ~~`LuckyRoll` is **not** ported as a general dice helper~~ —
    **resolved round 55**: `sim/combat.js` `luckyRoll` is the full
    `Actor::LuckyRoll` (`:10866–10919`), hit d20 and both damage rolls
    ride it; `IE_DAMAGELUCK` (145) is declared and read under the flag
    (still op-only — nothing on the disc seeds it, so the golden combat
    tests stay inert at luck 0). See "LuckyRoll, decoded" above.
15. GemRB rolls the damage dice **before** the hit chain (`:7548–7558`
    precedes `:7561+`), consuming RNG on swings that then miss; we roll
    only on landed hits. An RNG-stream divergence, not an observable-behavior
    one — without upstream's shared stream it is invisible in game.
16. `IE_MC_FLAGS` bits other than `MC_LARGE_CREATURE` are seeded but
    unread; `MC_EXPORTABLE` (`ie_stats.h:188`, banter scan exclusion,
    `Game.cpp:2527`) still reads the CRE flag directly where used.
17. The fists-sleep limb reads `target.hp` for both the unsigned
    `BaseStats[IE_HITPOINTS]` guard and the `Modified[IE_HITPOINTS] − 1`
    clamp (HP is off the StatTable — no Base/Modified split); the sleep
    record is pushed onto the owner's queue inline rather than through
    `core->ApplyEffect`'s global next-tick queue (applies on the same next
    refresh pass).
18. op 39's FirstApply limb (sleep stance swap + `fx_animation_stance_ref`
    standUp on wake, FXOpcodes.cpp:2215–2222) and the PI_SLEEP portrait
    icon (:2238) are animation/presentation — unmodelled; the sim wakes
    purely by duration expiry, and `InterruptCasting` (:2240) has no
    cast-in-progress to interrupt.
19. Upstream effect `Duration` is in seconds for op-39 create/extend
    (:4445/:4449); the sim's `duration` field is ticks — both sites
    multiply by `ticksPerSec` (and the create also by `roundSec`).

GetDefense round (round 56):

20. The weapon-style AC block (`Actor.cpp:7247–7263`) **is ported and live**
    (`Scriptable/Actor.js:4749–4760`): with a single melee weapon and no
    dual-wield, single-weapon style adds `WSB::ACBase` for the
    `IE_PROFICIENCYSINGLEWEAPON` stars, and sword-and-shield adds
    `ACMissile` against missile damage. Measured on the retail BG2:EE disc:
    `stylbonu.2da` answers 0 / 1 / 1 for 0 / 1 / 2 stars. The r2208 review
    row that called this "dead" mistook **no shipped creature carrying the
    pips** (0 of 4 735 CREs) for nothing writing the stat: BG2 trains
    proficiency stats 111–114 at level-up, so a player's CHARNAME does get
    the bonus. `WEAPON_BYPASS` (`:4762–4773`), the attacker-invisibility DEX
    strip (`:4781–4790`) and the self-invisible +4 are ported in the same
    function. The `pstflags` tail (`:7301+`) is PST-only, and the `third`
    (RULES_3ED) limbs in GetDefense/IsInvisibleTo are dead on BG2.
21. `IsInvisibleTo`'s underground-ankheg limb (`:11496–11498`, WALK stance +
    two-piece body sprite) is ported (`Actor.js:7865–7870`), reading the
    animation stance and `getAnimType()` — the port does model stance, so
    the old "the sim has no stance" note no longer applies.
22. The DEX→AC bucket lives in the flat AC slot (round-42 "AC is flat"),
    refreshed once per `refreshActorEffects` pass rather than in an
    ArmorClass term vector; the per-pass reset+fold ≡ the bucket overwrite.
    Upstream also refreshes it in the `GetDexterityAC` stat handler
    (`Actor.cpp:5432–5436`) — no caller of `GetStat(IE_AC)` in the sim.
23. op 263's timing rewrite (`FXOpcodes.cpp:7266–7269`) and
    `EFFECT_SPECIAL_UNDO` are not modeled; the sim's recompute law lands
    stat stacks after all bonuses anyway. The bypass arm reads
    `target.deflectionBonus` recorded by the timed op-0 p2=16 branch —
    the armor/shield/natural buckets stay 0 (no setters outside
    `CombatInfo.cpp`), so `GetTotal() − deflection` ≡ our `acTotal −
target.deflectionBonus`.
24. The backstab gate reads `getStat(56) >>> 0` — GemRB's unsigned `ieDword`
    compare (`Actor.cpp:7290`); JS stats are `>>> 0`-wrapped already, so a
    seeded −2 (4294967294) passes `> 1` exactly like upstream.

## RefreshEffects tail limbs (dug round 286 — unported, ready to port)

`Actor::RefreshEffects` (Actor.cpp:2740–2888) runs after the stat recompute. Two
tail limbs remain unported (the haste APR block is already ported, combat.js):

### checkHP delayed-HP hack (Actor.cpp:2822–2836 — ported round 287)

After a max-HP modification, the current HP is re-asserted to the base HP on the
NEXT tick (the PCF fires one tick late):

- `pcf_maxhitpoint` (:1177–1183): on a max-HP change, if `!Timers.checkHP` set
  `checkHP = 1`, `checkHPTime = GameTime`.
- RefreshEffects tail: `if (first && checkHP == 2) checkHPTime = GameTime;`
  `else if (checkHP && checkHPTime != GameTime) { checkHP = 0; newHP =
BaseStats[IE_HITPOINTS]; if (RealTime < 1000) newHP += Timers.lastConBonus;
if (!(BaseStats[IE_STATE_ID] & STATE_DEAD)) pcf_hitpoint(this, 0, newHP); }`.
- Dependencies: the PCF dispatch for IE_MAXHITPOINTS / IE_HITPOINTS
  (`pcf_maxhitpoint` / `pcf_hitpoint`, the PCF table :1527+), `Timers.checkHP` /
  `checkHPTime` / `lastConBonus`, `RealTime`. The sim exposes PCF as an optional
  hook (stat-mods §Stat storage) but does not wire these side effects.

**Port (round 287):** op 18 `fxMaximumHpModifier` (spells.js) ports
FXOpcodes.cpp:1645 (modes 0/3 additive, 1/4 set, 2/5 percent, with/without the
current-HP bonus; the dead/petrified/frozen/acid/flame + base-HP>0 gates) and arms
`actor.timers.checkHP`/`checkHPTime` (pcf_maxhitpoint). The checkHP tail in
`refreshActorEffects` (map.js) re-asserts the current HP on the next tick: clamp to
the new max (the `if (maxhp && hp > maxhp)` ERWAN.CRE maxhp-0 survival quirk :1151),
die if it lands at 0. New STATE.FROZEN/PETRIFIED/FLAME/ACID constants. Deviations:
op 18 lands once (firstApply) — the sim models max HP as actor.hpMax (not a
recompute stat), so the timed-mode per-tick re-apply/expiry is a follow-up (the
base/permanent mode is exact); the chargen RealTime<1000 lastConBonus limb (:2830)
is unported; the sim reads actor.hp (the base-HP stand-in). 13 pins in
maxhp-modifier.test.js.

### Individual gameplay PCFs

- **pcf_gold** (Actor.cpp:1277–1287 — ported round 298, pcf.js): a party member
  auto-donates their carried gold (BASE IE_GOLD) to the party pool and zeroes it — a
  GemRB convenience, not the original engine; UseAsLibrary disables it. Game.addGold
  (game.js) clamps the pool at 0 (GotGold/LostGold via onDisplayString). Registers via
  `game.pcfRegistry.set(STAT.GOLD, pcfGold)`. 7 pins in pcf-gold.test.js.
- **pcf_reputation** (Actor.cpp:905–931 — ported round 300, pcf.js): a party member's
  reputation dropping to/below the fall cutoff (60 = 10×miscrule 6) makes a ranger/paladin
  fall — `removeRangerHood`/`removePaladinHood` (Actions.cpp:4076/4091): ApplyKit seam,
  MC_FALLEN_RANGER(0x400)/MC_FALLEN_PALADIN(0x200), permanent op-144 DisableButton (ranger
  stealth+cast, paladin turn+cast), fall feedback via onDisplayString; the fallen-table
  FALLEN==0 column exempts a kit (game.fallenTable). Then UpdateHappiness (r299).
  ranger/paladin level + kitName are seams. 8 pins in fallen.test.js.
- **pcf_morale** (Actor.cpp — ported round 301, pcf.js): the morale-break mechanic.
  ShouldModifyMorale is BG2-true; base morale clamps [0,20]; morale ≤ MORALEBREAK(46)
  (not already panicked / overridden by cutscene / state-override / first-run) → op-24
  INSTANT_PERMANENT panic (baseStateSet, flee from LastAttacker); a panicked actor whose
  morale rises above the break recovers (baseStateCure + releaseCurrentAction).
  ACF_OVERRIDE / random PanicMode simplified. 8 pins in morale-break.test.js.
- **pcf_xp** (Actor.cpp:1258–1275 — ported round 302, pcf.js): the level-up feedback —
  when a party member's XP changes and they can level up (game.canLevelUp seam) and have
  not had the feedback, display "Level Up" once (actor.gotLUFeedback). The actual
  advancement is game.checkLevelUp; the feedback rides onDisplayString. 5 pins in
  pcf-xp.test.js.

With pcf_gold / pcf_reputation / pcf_morale / pcf_xp, the gameplay-relevant PCFs are
ported; the remaining post_change_functions are presentation (portrait icons, VVC
overlays, circle size) and belong to the host view layer.

### PCF post-change loop (Actor.cpp:2858–2864 — ported round 296)

After ALL modifiers (effects + RefreshPCStats + checkHP), RefreshEffects walks every
stat: `if (first || Modified[i] != previous[i])` dispatch `post_change_functions[i]`
(the PCF table, :1527+). **Port:** `refreshActorEffects` (map.js) captures the
pre-recompute Modified snapshot (`stats.prevStats`) before `endPass()` clears it, then
walks `game.pcfRegistry` (a Map stat → `handler(actor, old, new, game)`) and fires each
handler whose stat changed. Only registered PCFs fire — the individual gameplay PCFs
(pcf_xp, pcf_reputation, pcf_sanctuary, …) land with their subsystems. Deviation: the
`first` all-PCF-fire on actor creation is unported (changed-stat only). 5 pins in
pcf-loop.test.js.

### Charm-break (Actor.cpp:2780–2801 — ported round 295)

After `fxqueue.ApplyAllEffects`, RefreshEffects walks the attackedby triggers: if the
charmer hurt us, snap out of a plain charm. `attacker = GetActorByGlobalID(LastAttacker)`;
`EA_CHARMED && attacker.EA ≤ GOODCUTOFF → revertToEA = ENEMY`; `EA_CHARMEDPC &&
attacker.EA ≥ EVILCUTOFF → revertToEA = PC`. If reverting, find the plain charm effect
(`HasEffectWithParam(charm, 1)`, else the no-message twin `1001`), `SetStat(IE_EA,
revertToEA)` and `RemoveEffect(charmfx)`.

**Port:** `refreshActorEffects` (map.js) reads `actor.lastAttacker` (the attacker
reference the `attackedBy` helper stores) instead of iterating the trigger list +
`GetActorByGlobalID` (deviation). `damageActor` (spells.js) calls `attackedBy` on the
damage path (Actor::AttackedBy :6633) so the combat hit chain records LastAttacker (the
spell path already did via the SF_HOSTILE limb). `game.getActorByGlobalId` ports
Game::GetActorByGlobalID. 6 pins in charm-break.test.js.

### Sanctuary overlay re-assert (Actor.cpp:2869–2870 — ported round 303)

`if (Modified[IE_SANCTUARY] != BaseStats[IE_SANCTUARY]) pcf_sanctuary(this,
BaseStats[IE_SANCTUARY], Modified[IE_SANCTUARY]);` — `pcf_sanctuary` (:1367–1382)
walks the changed overlay bits (`newValue ^ oldValue`) and calls `handle_overlay`
(set) / `RemoveVVCells` (clear) per overlay (overlay.2da, OV_SANCTUARY etc.). This
is **presentation** (the VVC overlay cells): the sim models the IE_SANCTUARY stat
(op 153 fxSanctuary already ports the stat); the overlay re-assert belongs to the
host view layer (a sanctuary-change seam), not the sim model. The same pattern
covers pcf_shieldglobe (:1385) / pcf_minorglobe (:1397).

**Port (round 303):** `pcfSanctuary` (pcf.js) walks the changed bits over
OVERLAY_COUNT(32) and rides the `game.onOverlayChange({actor, overlay, active})` host
seam (handle_overlay → active:true, RemoveVVCells → active:false). The RefreshEffects
re-assert is wired into `refreshActorEffects` (map.js): modified IE_SANCTUARY ≠ base →
pcfSanctuary. OV_SANCTUARY=0 / OV_SHIELDGLOBE=3 / OV_MINORGLOBE=6 (overlays.h). 5 pins
in sanctuary-overlay.test.js.

## Port passages replaced on the live page

`sim/dmginfo.js` parses it (`parseDamageInfoTable`)
and loads it lazily once per game (`ensureDmgInfo` → `tableLoader.load
("dmginfo")`, mirroring the `gamedata->LoadTable` call site).

Full port landed round 55 (`sim/combat.js` `luckyRoll`, tests
`test/lucky-roll.test.js`), replacing the thieving port's argument-luck
stub (same tail law; `:4721–4723` and bash lock `:149` now get stat/model
luck for real, as upstream always read internally).

and our port defaults to `flags: 0`. Deviations:
`GetSafeStat` returns PrevStats when set (`Actor.cpp:451–459`) — the sim
reads `Modified` directly (it converges every tick); upstream's
`assert(this != opponent)` (`:10868`) is omitted; sim plain-object actor
models without a StatTable carry luck in `.thieving.luck` (`thievingOf`),
which `luckOf` accepts.

Implementation lives in `sim/ability-bonuses.js` — the single home of
`readAbilityTable`/`strengthBonus`, shared with the thieving open-doors
column (`thieving.js`, `Interface.cpp:3955` column 2); `ensureStrMods` loads
`strmod`/`strmodex` lazily beside `ensureDmgInfo` (miss/no-table yet → no
bonus), and — since round 95 (audit P11) — returns an **awaitable readiness
promise** that `bootArea` awaits, exactly like `ensureDexMods`, so a first
combat tick can no longer read a missing ability row; ignoring the promise
stays legal; `combat.js` reads column 0 through
`abilityRowBonus(..., WEAPON_USESTRENGTH_HIT_FLAGS, STR_TO_HIT)` and column 1
through `(..., WEAPON_USESTRENGTH_DMG_FLAGS, STR_DAMAGE)`.

Sim mapping (`spells.js damageActor` + `fxSetUnconsciousState`): `target.hp`
serves both the BaseStats guard and the Modified clamp (HP is off the
StatTable — single pool); the record is pushed onto the owner's queue inline
instead of `core->ApplyEffect` (next `refreshActorEffects` runs it — same
tick, documented deviation); STATE_SLEEP feeds the round-49 auto-hit limb
(immobileTarget), which the expiry test confirms releases when the record
tombstones and is swept.

The sim
folds it into the flat AC slot with `refreshDexterityAc` called once per
`refreshActorEffects` pass (`map.js`) — resetStats then re-fold per pass is
the bucket-overwrite stand-in (two bare calls in one pass stack; the single
caller in map.js is the law). The invisible-backstab limb reads the same
table (not the slot), so folded defense 7 − (−3) = 10 exactly reproduces
`GetTotal() − GetDexterityBonus()`.
