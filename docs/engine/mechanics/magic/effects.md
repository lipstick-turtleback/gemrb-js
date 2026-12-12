# Spec: effects, stats pipeline, magic item / spell application

Ground truth: `core/Effect.h`, `core/EffectQueue.cpp`, `core/Actor.cpp`
(`RefreshEffects`), `core/Spellbook.cpp`, `docs/en/Engine/Effects.txt`
(GemRB — IESDP mirror). Opcode _implementations_ (~200) live in the
FXOpcodes plugin: one table row per opcode with flags + a function pointer
(registered via `EffectQueue_RegisterOpcodes`, `core/EffectQueue.h:186`).
The original engine has a switch in the executable; the structure is the
same — a dispatch table keyed by opcode.

When applying an effect to targets, `EffectQueue::AddEffect` first copies the
explicit sender's global ID and position into the effect, or the queue owner's
when no sender was supplied. If the effect's caster level is zero, it resolves
the resulting ID through `Game::GetActorByGlobalID` and uses that actor's
`GetAnyActiveCasterLevel`; an unresolved ID leaves zero. A nonzero caster level
is kept without a lookup (`EffectQueue.cpp:458–486`, `EffectQueue.h:83`).

On a successful magic-resistance check, the queue displays the named
`HCStrings::MagicResisted` message in white and logs the resisted effect
(`EffectQueue.cpp:981–989`). Boot supplies the engine's `DisplayMessage`
service to effect queues so the message reaches the normal feedback path.

## 1. fx V2 record (the universal effect struct)

Fixed 88-byte record, identical in ITM spell features, SPL effects, CRE
effects, area `variables`?, projectile impact effects, and the 2da-defined
opcode table (`fx_opcode` EE / hard-coded pre-EE). Field order (V2,
`core/Effect.h:87` — full V1→V2 diff in `docs/en/Engine/Effects.txt`):

| Off     | Field                     | Meaning (port-relevant)                                                                               |
| ------- | ------------------------- | ----------------------------------------------------------------------------------------------------- |
| 0x00    | opcode                    | `fx.ids`/hard-coded id → dispatch                                                                     |
| 0x02    | target                    | 0 self, 1 preset, 2 party, 3–9 others (`FX_TARGET_*`)                                                 |
| 0x04    | power                     | spell power for saving throws                                                                         |
| 0x06/08 | param1/param2             | opcode args                                                                                           |
| 0x0a    | timing mode               | §2 below                                                                                              |
| 0x0c    | resistance flags          | `FX_NO_RESIST_NO_DISPEL 0`, `FX_CAN_DISPEL 1`, … dispellable/magic bits                               |
| 0x0e    | duration                  | **seconds** unless mode 10 (ticks) or `FX_DURATION_ABSOLUTE (0x1000)` set in mode → absolute GameTime |
| 0x10/12 | probability1/2            | 0–100 roll gate                                                                                       |
| 0x14…   | resource1..4              | resrefs / `variableName` (union)                                                                      |
| …       | dice/sides                | for damage/healing opcodes                                                                            |
| …       | saveType / saveBonus      | saving throw vs spell/breath/pellet/staff, modifier                                                   |
| …       | casterLevel, casterSource | dispel-check strength                                                                                 |
| …       | sourceID, sourceRef       | who/what applied it (feedback immunity)                                                               |
| …       | firstApply                | GameTime of application                                                                               |

## 2. Timing modes (`core/Effect.h:33-48`)

```
0  INSTANT_LIMITED               apply now, expire after `duration` (→11 at expiry)
1  INSTANT_PERMANENT             apply now, never expire
2  INSTANT_WHILE_EQUIPPED        apply/expire with equipped item
3  DELAY_LIMITED                 onset delay == duration; becomes 0 on fire
4  DELAY_PERMANENT               → becomes 1 on fire
5  DELAY_UNSAVED                 → becomes 8 on fire (skips save)
6  DELAY_LIMITED_PENDING         absolute onset GameTime; →0 on fire
7  AFTER_EXPIRES                 absolute onset too; →11 on fire
8  PERMANENT_UNSAVED             permanent, immune to dispel
9  INSTANT_PERMANENT_AFTER_BONUSES  special permanent (reapplies last)
10 INSTANT_LIMITED_TICKS         like 0 but duration unit = ticks; →11 on first pass
11 JUST_EXPIRED                  internal tombstone for removal
mode |= 0x1000 (FX_DURATION_ABSOLUTE): duration field is absolute GameTime
```

### The static timing tables (all in `core/EffectQueue.cpp`)

The whole state machine is driven by five compile-time tables — indexed with
three DIFFERENT masking rules, which is the subtlest part of the law:

| Table                      | Line     | Index rule                                                                                                 | Values                                                            |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `fx_relative`              | :259     | **full** mode word, out-of-range → `false` (`NeedPrepare` :263–267 — so `0x1000` ABSOLUTE is NOT relative) | `T F F T T T F F F F T F` (0,3,4,5,10 relative)                   |
| `fx_prepared` (TimingType) | :270–277 | `DelayType(mode & 0xff)` (:279–282)                                                                        | Duration: 0,10 · Delayed: 3–7 · Permanent: 1,2,8,9,11             |
| `fx_triggered`             | :290–294 | `TriggeredEffect()` takes an **ieByte** (:301–306) → the 0x1000 flag is silently dropped on transition     | `[11,1,2,0,1,8,0,11,8,9,11,11]` → 3→0, 4→1, 5→8, 6→0, 7→11, 10→11 |
| `fx_removable`             | :286–289 | full mode word, out-of-range → **true**                                                                    | governs dispel eligibility                                        |
| `fx_live`                  | :1300    | (IsLive, used by stat/opcode queries)                                                                      | live: 0,1,2,8,9,10                                                |

`Effect::PrepareDuration` (`core/Effect.cpp:181`): `Duration = (Duration ?
Duration*tps : 1) + GameTime` — the `+1`/`? :1` makes a 0-duration effect
live exactly one tick, i.e. apply exactly once (tps = `Interface.h:101`, 15).

### Whole-block immunity and reflection

Whole-block immunity uses the first queued effect and checks projectile
immunity before level, source, school, and secondary-type defenses. Source
immunity can still apply to a self-cast. An effect carrying secondary type
4 pierces the school and specified decrementing level gates. Explicit
bypass skips reflection and the specified level and Spell Trap gates.
Decrementing resource reflection tests the incoming effect's Resource
field, with a nonempty SourceRef as its gate
(`EffectQueue.cpp:774–949,2277–2303`).

A matching Spell Trap record adds the incoming power to its unsigned
absorbed-level field. The target's effect queue decrements each live
charge pool for that opcode. The next refresh tries to recharge one
depleted spell of the recorded level, clears the recorded level, then
checks whether the trap still has charges. Recharge uses the original
exact-level query. A miss can end the lookup because the spellbook query
is read-only and the level argument never changes
(`EffectQueue.cpp:862–875,1823–1848`, `FXOpcodes.cpp:7222–7237`,
`Actor.cpp:9290–9312`, `Spellbook.cpp:815–837`).

On reflection the target's active bounce overlay marks the bounce-hit
overlay. Projectiles redirect to the original caster or drop the payload
if the caster is missing. Direct effect application drops reflection
onto a non-actor caster (`EffectQueue.cpp:2297–2303`,
`Projectile.cpp:340–380`, `Interface.cpp:3701–3719`).

Spell and item self effects enter through the same whole-block check.
The three-argument call keeps the effect's own position through the
`(-1, -1)` sentinel (`Spell.cpp:273–287`, `Item.cpp:79–94`,
`Interface.cpp:3691–3719`).

### Dispel and scripted expiry

Opcode 58 checks the temporary magic weapon before the effect queue.
Its low mode selects unconditional dispel, the caster's level, or an
explicit level. Chance-based dispel skips the dispeller's own record
and rolls only on records marked dispellable. The signed level delta
adds 5 points per higher level or subtracts 10 per lower level from
the threshold of 50. The roll must be strictly below that threshold,
except that 1 always fails and 100 always succeeds
(`FXOpcodes.cpp:2645–2681`, `EffectQueue.cpp:1697–1729`).

Level-based removal uses unsigned power and type limits. School and
secondary-type variants can lock onto the first matching nonempty
source resref and continue through the rest of that spell's records.
Each record still has to pass the mode's filters. Scripted expiry
uses the game clock plus the unsigned duration, capped at the maximum
32-bit tick, and expires nonpermanent modes whose duration has elapsed
(`EffectQueue.cpp:1623–1695`, `Actions.cpp:5574–5594,6766–6775`).

Removing all effects from a source first expires its live records,
then uses the source spell's first header to reverse eligible permanent
modifiers. The actor queue releases the spell lookup after this step.
The port also releases headerless marker lookups so repeated removals
keep the cache reference count stable
(`EffectQueue.cpp:1421–1470`, `GameData.cpp:179–209`).

### `ApplyEffect` — the state machine (`EffectQueue.cpp:1127`)

Per effect, per pass (`firstApply=1` only at application; `RefreshEffects`
→ `ApplyAllEffects` re-runs every live effect with `firstApply=0`):

```
first_apply:
  FirstApply=1; SetPosition(target->Pos)
  ProbabilityRangeMin==100 → roll vs stat (:1149–1151, stat-gated)
  CheckResistances (:1155); SF_HOSTILE → AttackedBy (:1163)
  if NeedPrepare(full mode):                      # :1168–1194
    SecondaryDelay = Duration                     # onset kept for re-prepare
    # TWO INDEPENDENT if-chains — mode 0 → ABSOLUTE at :1173 still falls
    # through to PrepareDuration below. Get this structure wrong and
    # 0-duration effects never prepare (found in round-3 testing).
    if mode == 0: mode = ABSOLUTE                 # :1173–1174
    if mode == 10: mode = ABSOLUTE; inTicks = true  # :1180–1182
    inTicks ? Duration = (Duration?:1) + GameTime : PrepareDuration(GameTime)
# trigger/expire switch, DelayType(mode & 0xff)     # :1195–1223
Delayed:   if Duration > GameTime: return FX_NOT_APPLIED   # :1200–1202 no tombstone!
           if NeedPrepare: Duration = SecondaryDelay; PrepareDuration  # :1204–1209
           mode = TriggeredEffect(mode)                     # :1210
Duration:  if Duration <= GameTime: mode = JUST_EXPIRED     # :1212–1216
           # handler STILL runs this pass (comment there: "add a return here
           # if 0-duration effects shouldn't work")
Permanent: pass
res = globals.Opcodes[fx->Opcode](owner, target, fx)         # :1228–1233
switch res:                                                  # :1240–1283
  FX_ABORT(0) / FX_NOT_APPLIED(3) → mode = JUST_EXPIRED      # "instant, pending removal" — the fx_damage law, FXOpcodes.cpp:1412
  FX_INSERT(4)    → push at queue FRONT (all inserts are permanent)
  FX_PERMANENT(2) / INSERT with mode==1 → JUST_EXPIRED       # "don't stick around", :1264–1268
  FX_APPLIED(1)   → keep as-is
```

FX_RESULT codes (`EffectQueue.h:31–40`): ABORT 0, APPLIED 1, PERMANENT 2,
NOT_APPLIED 3, INSERT 4 — note NOT_APPLIED from the _Delayed_ pre-check
returns before the result switch, so a not-yet-due effect is NOT tombstoned.

**Round 234 realignment (pass-2 recheck):** the code had drifted from this
spec — a keep-alive deviation let ABORT/NOT_APPLIED on repeating modes stay
queued, mis-citing the Slow two-pass cancellation. Upstream (and this spec)
tombstone unconditionally; the Slow survival actually rides on `FX_PERMANENT`
(see stat-modifiers.md). Restored, plus the two `ApplyEffect` entry gates the port
lacked: a `JUST_EXPIRED` record returns `FX_NOT_APPLIED` before anything else
(`EffectQueue.cpp:1129–1131`), and `Opcode >= MAX_EFFECTS (512)` is tombstoned

- refused (`:1135–1138`, `EffectQueue.h:194`). `Map::UpdateEffects` also
  iterates actors in **reverse** (`while (i--)`, `Map.cpp:1602–1608`) — the order
  is load-bearing for the shared RNG stream. Pins:
  `packages/sim/test/effect-result-semantics.test.js`.

### Spell duration and periodic area effects

Duration preparation multiplies seconds by ticks per second modulo
2³² and then adds the clock modulo 2³². A zero duration contributes one
tick. Simplified spell duration uses the same width and reads
`ROUND_SECONDS` from the game time table. The legacy type-3 branch reads
the first live `SpellDurationModifier` with parameter 2 equal to 2 from
the caster's effect queue. The PST override
narrows the base plus the per-level product before applying its maximum.
The caster's stat modifier narrows the product before integer division
by 100 (`Effect.cpp:181–185`, `Interface.cpp:896–906`,
`Spell.cpp:137–161,220–258`, `EffectQueue.cpp:1784–1791`).

IWD AreaEffect converts its interval from seconds on first application,
using one second for a zero interval. It only pulses once the clock
strictly exceeds the stored deadline. Both interval conversion and
next-deadline addition use unsigned 32-bit values. The port releases each
borrowed spell reference after cloning the cached spell
(`IWDOpcodes.cpp:2424–2476`, `GameData.cpp:179–209`).

### `Cleanup` / persistence / per-tick passes

- `Cleanup` (`EffectQueue.cpp:446–453`) is **only** a tombstone sweep — it
  erases effects already marked `FX_DURATION_JUST_EXPIRED`. Nothing else.
- Persistence decision: `Interface::ApplyEffectQueue` (Interface.cpp:3659 +
  3701–3717) copies surviving (non-JUST_EXPIRED) effects onto the target's
  queue via `CreateEffectCopy`. Direct queue pushes set absolute times
  themselves, e.g. `Actor.cpp:4275` (insert-front, absolute Duration).
- Per-tick driver order: `Map::UpdateScripts` (Map.cpp:424) → per active
  actor `fxqueue.Cleanup()` (:501; dead/display-queue actors too, :570);
  `Map::UpdateEffects` (Map.cpp:1602–1609) → `Actor::RefreshEffects` →
  `fxqueue.ApplyAllEffects` re-applies every live effect. **Therefore every
  persistent handler must be idempotent** (GemRB stat bonuses work off a
  reset baseline for exactly this reason).
- `ApplyAllEffects` (:432) on game load re-applies ALL effects
  (`EFFECT_REINIT_ON_LOAD` → pretend `firstApply=1`) — relevant when saves land.
- Probability gate (`CheckProbability`, :739): `RandomValue` 0–99 must
  satisfy `ProbabilityRangeMin ≤ v ≤ ProbabilityRangeMax` else the effect
  is dropped on add. The roll stays in the spell layer (RNG-stream parity).

### Parameter-based effect queue operations

- `HasEffectWithParamPair` resolves the `EffectRef` in place and yields null
  when its opcode is unresolved. The lookup returns the first live record
  with the resolved opcode and exact `Parameter2`. A zero query `Parameter1`
  is a wildcard (`EffectQueue.cpp:125–136,1796–1820`).
- `RemoveAllEffectsWithParam1` resolves the reference and marks every live
  record with the matching opcode and exact `Parameter1` as `JUST_EXPIRED`.
  Zero matches zero. The tombstones stay in the queue until `Cleanup`
  (`EffectQueue.cpp:446–453,1572–1585,1594–1598`).
- `DecreaseParam3OfEffect` spends `Parameter3` across live records matching
  the opcode and exact `Parameter2`, in queue order. Each match absorbs up to
  its stored amount and loses the same amount from `Parameter3`. The result
  is the damage left after absorption, returned as a signed 32-bit `int`.
  Depletion leaves the record in the queue with `Parameter3` zero. The
  `EffectRef` overload skips absorption when resolution fails
  (`EffectQueue.cpp:1850–1883`, PST Cloak of Warding).

### Weapon immunity, damage reduction, taming

- `WeaponImmunity` has two overloads (`EffectQueue.cpp:1988–2018`). The
  three-arg form scans live effects of a given opcode; the two-arg form first
  resolves `fx_weapon_immunity_ref = "Protection:Weapons"` (`:178`) and returns
  false if unresolved. For each live match, `Parameter1` is read as a **signed**
  enchantment threshold: `0` blocks only non-enchanted weapons (`magic==0 &&
enchantment` skips), a positive value blocks while `enchantment <= magic`,
  and a negative value (e.g. `0xffffffff`) ignores enchantment entirely. The
  weapon-type gate is `(weapontype & Parameter3) == Parameter4`. The JS port
  merges the overloads by arity.
- `SumDamageReduction` resolves the reference and sums `Parameter1` over live
  matches (`EffectQueue.cpp:2043–2067`). Both accumulators narrow to signed
  32-bit integers. `total` accumulates every match;
  `remaining` only those whose `Parameter2` is `0` (ignores enchantment) or
  `> weaponEnchantment`. With no live match the return is `-1`. The upstream
  `int& total` out-param becomes a returned `{ remaining, total }` object; the
  caller is `Actor::GetDamageReduction` (`Actor.cpp:7694–7720`), which adds
  `remaining` to the signed stat resistance. A `remaining` value of `-1`
  leaves only the stat resistance, even when a live sum narrows to that value.
- `IsTamingOpcode` is static upstream and returns the bound descriptor's
  `EFFECT_TAMING` flag (`EffectQueue.cpp:2354–2358`, `EffectQueue.h:153` = 64).
  The port reads it through the injected `svc().opcodeFlags`. `Spell.js`
  `containsTamingOpcode` already accepts an `isTamingOpcode` service injection
  (legacy fallback: a hardcoded opcode set).

Ported round 653 (Batch 276), pinned headlessly by
`batch276-effectqueue-immunity.test.js` on a bound `OpcodeRegistry`.

### Reference resolution, target override, effect point

- `ResolveEffect` resolves the `EffectRef` in place and returns its opcode — a
  thin wrapper over the registry resolver (`EffectQueue.cpp:2265–2269`).
- `OverrideTarget` is a whole-block check on the first effect: true when its
  opcode carries `EFFECT_PRESET_TARGET` (=16, `EffectQueue.h:151`). The upstream
  comment advertises `1/0/-1` returns, but the body is a plain flag test
  (`EffectQueue.cpp:2332–2339`); a null effect yields false.
- `ModifyEffectPoint` (two overloads, `EffectQueue.cpp:340–347,2243–2252`) sets
  the **first** effect of the opcode to `Point(x,y)` and zeroes its
  `Parameter3`, then returns. It uses `MATCH_OPCODE` **only** — no live-effect
  filter, so an expired first match is still modified, and later matches are
  left untouched. The ref overload resolves first and bails on a negative
  opcode. The JS port merges the overloads by first-arg type.

Ported round 654 (Batch 277), pinned headlessly by
`batch277-effectqueue-resolve.test.js`.

### Detrimental-effect removal and iteration

- `RemoveAllDetrimentalEffects` (two overloads, `EffectQueue.cpp:1535–1566`)
  expires live effects of the opcode whose `Parameter1` is a penalty, judged by
  `Parameter2` (the stat-modifier mode), comparing as **signed** ints:
  mode `0/3` → detrimental when `Parameter1 < 0`; mode `1/4` → when
  `Parameter1 < current`; mode `2/5` → when `Parameter1 < 100`; any other mode →
  always detrimental. Matches are marked `JUST_EXPIRED` (swept by `Cleanup`).
  The ref overload resolves first. Used by restoration / remove-curse family
  effects to strip only the harmful portion of a stat-modifier block.
- `GetNextEffect` (`EffectQueue.cpp:2199–2208`) is the upstream iterator
  accessor `return &(*f++)`. The port renders it as an index-based step
  returning `{ effect, next }` (null at end), matching `getNextSavedEffect`;
  JS `for…of` covers most upstream call sites.

Ported round 655 (Batch 278), pinned headlessly by
`batch278-effectqueue-detrimental.test.js`.

### Saving throws (EffectQueue.cpp, around ApplyEffect:1127)

If `saveType != 19`: save vs spell/breath/pellet/staff with `-saveBonus`
modifier and the caster level; on success the mode transitions
(4→9, 5→8) or damage halved depending on game flags. `FX_CAN_DISPEL`
marks it removable by dispel magic (opcode 108/100 family).

### `Actor::RefreshEffects` (Actor.cpp:2740 — read verbatim, the real

pipeline)

Runs every tick for every actor, regardless of scripts. Single ordered
pipeline over one stats array (`BaseStats` holds the CRE-derived base,
`Modified` the result; hooks read both):

```
RefreshEffects(first, previous):
  # previous = snapshot of Modified[]; ResetStats(first) rebuilds
  # BaseStats from the CRE when first, else keeps current Base
  deactivation: 'effect_owned' visual effects (VVC) switched off
  petrified/frozen palettes from STATE bits
  fxqueue.ApplyAllEffects(this)          # THE effect pass: for each active
                                         # effect in queue order, call the
                                         # opcode's ApplyFunc which does
                                         # SetStat(IE_X, bonus, MOD) etc.
  re-check puppet/charmed (attackedby trigger snaps charm back to EA_ENEMY/PC)
  AC.SetWisdomBonus / SetDexterityBonus  # armor class recompute inputs
  if HasPlayerClass: RefreshPCStats()    # class abilities, THAC0, APR…
  appearance/sex animation fixups
  delayed HP adjust hack (checkHP timers)
  HASTE: IE_NUMBEROFATTACKS boost (normal/improved/weak variants)
  for stat in MAX_STATS:                 # post-change hooks (pcf_*)
      if Modified[stat] != previous[stat]: post_change_functions[stat](...)
  sanctuary overlay sync
  AddBonusSpells()                       # spellcasting-boost effects
  iwd2 barbarian speed; portrait-icon state diff
```

`stats_t` = `std::array<ieDword, MAX_STATS>` (`core/Scriptable/Actor.h`);
`MAX_STATS ≈ 288`, ids from `includes/ie_stats.h` (IE_HITPOINTS 0,
IE_STATE_ID 206). `post_change_functions[]` are the original engine's
`pcf_*` callbacks (HP clamping, morale, color pulses) — port as a small
dispatch table.
`IE_STATE_ID` (206) holds `STATE_*` bits (sleep, helplessness, stun, …) —
states are themselves effects (opcodes 3/18/…), which is how
`STATE_HELPLESS` halts scripts (§ tick-loop spec).

## 4. Magic item / spell → effect application (what we must port)

1. **ITM decoding** — DONE: `packages/core/src/formats/itm.js` (V1/V2
   features: `flags`, per-equipment `usage` and `enchantment` features are
   the shared fx record). What is missing is the _application_ side: equipped
   items pushing their enchantment fx onto the actor queue (opcodes 20/320
   style "apply while equipped", mode 2).
2. **SPL → cast:** `Spellbook::CastSpell` → target resolution → if a
   projectile field is set: `Map::CreateProjectile`, else immediate
   `ApplyAllEffects(spell.fxlist, caster, target)`.
3. **Projectile impact:** `Projectile::Update` → on hit: `Impact()`
   (`core/Projectile.cpp`): read `areapower` → per-target loop (radius
   from areapower.2da + `Spell::GetEffectRadius`), for each target
   `Spell::ApplyAllEffects` with the projectile's embedded SPL or the
   caster's stored effects. **Area spells** = the same loop once per
   area-power cell.
4. **Casting animations:** `IE Casting` = sequence + `spell.ids`-based
   timing; the actual effect fire tick = `SpellHeader.castTime` from
   `spstate`, `spell`, `casting` 2da tables.
5. **Powers (spell-like abilities, `item_power`):** CRE abilities are
   fx records with resource=SPL resref; `UsePower` queues the same cast.

The opcode registry port starts small: the ~25 opcodes demo content needs
(1 stat-modify family incl. AC/damage rolls, 3 STATE, 18 STATE (helpless),
27 damage, 32 heal, 50/51 invisibility family, 67/68 hold, 100/108 dispel,
178/233 state immunities, 269/281 death flags) + a CI check that loads all
demo ITM/SPL effects and asserts every referenced opcode has an
implementation or is explicitly whitelisted-stubbed.

## 5. Port mapping

| GemRB                                        | grb-js (status)                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `fx V2` record                               | `core/Effect.js`; decoded by `plugins/SPLImporter` (SPL), `plugins/ITMImporter` (ITM), `plugins/CREImporter` (CRE)  |
| opcode table (`Opcodes[]` + `effectnames[]`) | `core/OpcodeRegistry.js`; handlers from `plugins/FXOpcodes/handlers.js`, `plugins/IWDOpcodes`, `plugins/PSTOpcodes` |
| `EffectQueue`                                | `core/EffectQueue.js` — tables, PrepareDuration, ApplyEffect state machine, Cleanup, per-tick refresh               |
| `Actor::RefreshEffects`                      | `refreshEffects()` in `core/Scriptable/Actor.js`, driving the stat array and the `pcf_*` hooks                      |
| spellbook / casting                          | `core/Spell.js` (GetEffectBlock, ability selection) + `core/Spellbook.js` (pages, memorisation, depletion)          |
| `Projectile` / `ProjectileServer`            | `core/Projectile.js` (`update`/`impact`) + `core/ProjectileServer.js` (data table, `getProjectileByIndex`)          |

### Opcode registration law — a handler is not ported until it is _named_

Upstream binds opcodes by name: `Globals::Init` walks the game's `effects.ids` and looks each
symbol up in the sorted `effectnames[]` table built from the `EffectDesc(name, fn, flags, -1)`
rows of the three opcode plugins (`core/EffectQueue.cpp:65–123`). A function that exists in C++ but
has no `EffectDesc` row is **unreachable**, and the port inherits that exactly: a JS handler that
`buildFxOpcodes`/`buildIwdOpcodes`/`buildPstOpcodes` never names can never be bound, so the effect
silently does nothing.

Reachability therefore has to be measured on the _registered name set_, not on the handler list:

- every `EffectDesc` name in `FXOpcodes.cpp` / `IWDOpcodes.cpp` / `PSTOpcodes.cpp` must appear in
  the matching builder, with the same `EFFECT_*` flags;
- names upstream _comments out_ are correct to omit — currently `Cure:ImprovedInvisible`
  (`FXOpcodes.cpp:496`) and `PreventAISlowDown` (`IWDOpcodes.cpp:260`);
- the port must not invent names upstream never declares (verified: the port's name set is a
  strict subset of upstream's for all three plugins).

`test/r1514-iwdopcodes-registration.test.js` pins the FX/IWD side by binding through
`OpcodeRegistry.init` — the real path, which `error()`s on an unregistered name — so deleting a
registration fails the test. The last two PST names landed in r1516/r1517: `TintScreen` (0xc3,
`PSTOpcodes.cpp:447–597`) and `Overlay` (0xc9, `:745–1018`), pinned by
`test/r1516-pst-tint-screen.test.js` and `test/r1517-pst-overlay.test.js`.

**Name parity is therefore complete for all three plugins**: the only upstream `EffectDesc` rows the
port does not register are the two upstream itself comments out (`Cure:ImprovedInvisible`,
`FXOpcodes.cpp:496`; `PreventAISlowDown`, `IWDOpcodes.cpp:260`). What remains in the effect system is
behavioral — each handler's _depth_ against its C++ body — not reachability.

### Opening effects on the BG2 demo disc

Opcode 124, Dimension Door, uses the effect's position in mode 0.
Modes 1 and 3 move the caster to the target or exchange their positions.
Mode 2 reads `IE_SAVEDXPOS`, `IE_SAVEDYPOS` and `IE_SAVEDFACE`
(`FXOpcodes.cpp:4026–4059`, `Orientation.h:63–66`). Point casting
passes the destination through to the delayed effect (`Spell.cpp:273–275`).
The shared teleport path clears movement and updates the searchmap
stamp. Searchmap fitting and the action that writes the saved position
remain pending. The demo's `SPWI402` uses mode 0 with a two-second delay.
The opening sends Irenicus to (3036, 3443).

Opcode 238, Disintegrate, checks `IE_DISABLECHUNKING` and the IDS filter
(`FXOpcodes.cpp:6899–6913`, `EffectQueue.cpp:180–238`). The demo's
`SPWI056` uses value 0, which matches any creature. GemRB rewrites the
effect to Death with type `0x200` (`FXOpcodes.cpp:1474–1476`). The sim
applies its shared death handling immediately, records the disintegration
damage type and clears the creature's searchmap stamp. The full Death
opcode, visual effects and difficulty-dependent item destruction
(`Actor.cpp:5796–5811`) remain pending. The real-data opening test checks
that the spell kills `ISHADDUD`.

### Radiant Mephit casting pause

The route past the Waste Golem reaches the Radiant Mephit's `SPIN937`.
Its extended header applies opcode 165 to the caster (target 1),
with parameters 0/0, timing mode 0 and duration 2 seconds.
`PauseTarget` promotes a zero
modifier to 1, applies `STAT_MOD(IE_CASTERHOLD)` and returns
`FX_PERMANENT` (`FXOpcodes.cpp:5155–5166`). `Actor::Immobile` reads the
stat (`Actor.cpp:6662–6678`), and `Scriptable::ExecuteScript` skips
script evaluation while it is set (`Scriptable.cpp:306–307`).
The action queue still advances (`Scriptable.cpp:180–184`).
`Map::DoStepForActor` keeps a paused actor's path in place
(`Map.cpp:678–687`, `Actor.cpp:6682–6687`), and `AttackCore` resets
round timing and releases an attempted attack (`GSUtils.cpp:1519–1522`).
The sim reasserts the modifier through the expiry pass and clears it
on the next refresh (`EffectQueue.cpp:1212–1216/1272–1277`).
The browser selects the idle stance while a paused actor has a path.
GemRB also skips its auto-deselection test during the hold
(`Actor.cpp:7886–7890`). The sim has no automatic deselection pass.

## 6. Tests

- ✔ delayed-effect transitions 3→0/4→1/5→8 at onset GameTime, 0-duration
  once-only semantics, NOT_APPLIED tombstoning, Cleanup sweep —
  `packages/sim/test/effects.test.js` (round 19).
- fx V2 read/write round-trip on synthetic record; cross-check field
  offsets against `docs/en/Engine/Effects.txt` table.
- save-success transitions (power-based roll with seeded RNG).
- RefreshEffects golden: synthetic CRE + effect list → `stats[IE_*]`
  snapshot at tick 0/N (ordering test: swap two same-opcode effects,
  expect different result only when GemRB would too).
- dispel removes only `FX_CAN_DISPEL` effects; feedback-immunity pair (
  opcode-11 self-removal loop) terminates.
- differential: real BG2 SPLs (e.g. `SPWI218 Magic Missile`, `SPWI112`?) —
  assert decode-only for now; effect-application differential comes with
  a GemRB-log fixture in phase 3.

### PlayVisualEffect (opcode 215)

GemRB makes mode 0 a one-shot area cell at the target's position plus the
cell offset. The effect returns `FX_NOT_APPLIED` so the effect queue immediately
marks it for removal and later refreshes cannot spawn another copy
(`FXOpcodes.cpp:6123–6189`, `EffectQueue.cpp:1258–1265`). Mode 2 uses the
effect source when present and suppresses a duplicate at that source. Without
a source it uses the effect point (`Map.cpp:2503–2523`).

Mode 1 attaches a cell to the actor and marks it as effect owned. The actor
clears its active flag before reapplying effects. Opcode 215 reactivates an
existing cell, and the drawing-state update moves an inactive cell into its
release phase (`Actor.cpp:2742–2745,8568–8596`). The VVC hold duration uses
game ticks, and individual BAM frames advance on the animation clock.
The area removes the cell when its phases end
(`ScriptedAnimation.cpp:434–505`, `Map.cpp:1100–1106`). For blended VVCs the
canvas uses screen blending, which matches GemRB's source contribution scaled
by one minus the destination color (`SDL20Video.cpp:48–50`).

### Dimension Door visuals and PlaySound

Opcode 141 reads the first column of SHTABLE by row index and creates a
blended one-shot spell-hit cell 45 pixels above its position
(`FXOpcodes.cpp:4609–4641`, `GameData.cpp:620–639`). Parameter1 chooses
the target position when nonzero and the effect point otherwise.
SPWI402 emits two events for row 38, `SPDIMNDR`. The browser reads its VVC
frame rate, offsets and phase cycles (`ScriptedAnimation.cpp:192–270`).
Its canvas uses additive blending for these hits. Oriented VVC phases
and the palette variant for SHTABLE rows below 32 are pending.

Opcode 174 dispatches the original resource once and suppresses the
cue for dead targets (`FXOpcodes.cpp:5298–5315`). The browser plays
RIFF/WAV and Interplay ACM through Web Audio after a user gesture.
Positional playback is pending.

`decodeAcm` reads a bare ACM stream or skips the 28-byte WAVC wrapper
(`ACMReader.cpp:11–61`). The header's sample count includes all channels.
The decoder reads the least-significant bit first, unpacks each band's
linear, sparse or grouped coefficients into signed 16-bit amplitudes
(`unpacker.cpp:62–429`), then reconstructs PCM through the inverse
subband passes (`decoder.cpp:23–175`). The first pass keeps signed 16-bit
history and adds one to column zero. Later passes keep signed 32-bit
history. Output truncates to the declared sample count and shifts by
the level count (`ACMReader.cpp:64–92`).

GemRB supplies zero bytes past EOF (`unpacker.cpp:62–87`). The decoder
permits one final zero byte and rejects further truncation. Both
`EFF_M09` and `EFF_M08` require that padding. The real-data test compares
every PCM sample against hashes from GemRB's original unpacker and
subband decoder. Chromium verifies that Dimension Door starts a
stereo Web Audio source for the original cue.
The demo census decoded all 4,112 WAVC/ACM resources.

## ChangeWeather — op 320 (re-verified r1472)

`fxChangeWeather` (`plugins/FXOpcodes/handlers.js`) ports `fx_change_weather`
(FXOpcodes.cpp:8057, effects.ids 0x140): `Game::StartRainOrSnow(false, Parameter1 &
WB_TYPEMASK)`. Weather types (Game.h:78–82): 0 normal / 1 rain / 2 snow / 3 fog;
`WB_TYPEMASK = 3` is named beside the handler the way the EAM_* allegiance modes are,
because the rest of the word is not a type (rain/wind/lightning intensity lives in bits
2–8).

`Game.startRainOrSnow(conditional, w)` (`core/Game.js`) ports `Game::StartRainOrSnow`:

- the conditional arm skips a rain/snow request when `WeatherBits` already has
  rain/snow. Note `WB_FOG=3` carries both rain/snow bits, so a conditional fog
  request is skipped too (GemRB parity).
- `WeatherBits = w | WB_HASWEATHER(0x200)`.
- the lightning/snow/rain default sounds go through `getAudioPlayback()` (the audio
  contract), and the particle type/phase/colour go through `Particles`; there is no
  host seam for the weather itself — the engine owns both.

EFFECT_NO_ACTOR (no target needed); FX_NOT_APPLIED (:8063). Pinned by
`fxopcodes.test.js` (the handler's mask) and `game-weather.test.js` (the game side).

## CastingGlow — op 140 (re-verified r1472)

`fxCastingGlow` (`plugins/FXOpcodes/handlers.js`) ports `fx_casting_glow`
(FXOpcodes.cpp:4561, effects.ids 0x8c). The casting-glow VVC uses
`gamedata.castingGlows[Parameter2]` (or `castingHits[Parameter2]` in the Parameter4
SpellCastEffect mode); an out-of-table Parameter2 falls back to a Sparkle copy
(`ApplyEffectCopy(fx_sparkle_ref, …)`, :4590). The animation is offset by
`Projectile::GetStartOffset(target)` and its Z by `ProHeights` (dragon when the target is
`GA_BIGBAD`, `None` for PST), blended, given `Duration − GameTime` (or 10000), flagged
`IE_VVC_STATIC` and attached to the target. The termination sound plays when
`Duration − GameTime == 1 && Resource` (:4601). FX_NOT_APPLIED (:4606) — the VVC is not a
queue effect.

`gamedata.castingGlows/castingHits/castingSounds` come from
`GameData.initCastingGraphics()` (`core/GameData.js`), the port of the SPLImporter
`Initializer` (SPLImporter.cpp:16–40: cgtable.2da columns glow/sound/hit, `*` = empty).
Upstream runs it at plugin init only because the table manager is not alive earlier; the
port runs it on first use, which is the same table read. Pinned by `fxopcodes.test.js`.

## Effect ownership: AddEffect copies (round 1505)

`EffectQueue::AddEffect(std::unique_ptr<Effect> fx, bool insert)` takes a **unique_ptr** and
then copies the pointee into the deque (`EffectQueue.cpp:407–415`):

```cpp
if (insert) effects.push_front(*fx);
else        effects.push_back(*fx);
```

The unique_ptr is the part that matters: a caller cannot hand over an `Effect` it still holds,
so the queue is the only owner and the in-place mutations the queue performs on a queued effect
(`TimingMode` on every ApplyEffect branch, `Duration` in the absolute/secondary-delay arms,
`Parameter1..3` in the modifier and decrease-key opcodes) can never reach the resource the effect
came from.

The port stored the caller's object. That is invisible for effects built by `CreateEffect`, but
`Spell`/`Item` keep their decoded `effects` array on the cached resource
(`GameData` caches by resref), so a queued effect that pointed into it rewrote the spell or item
for **every later cast**: a second cast inherited the first cast's expired timing, decremented
parameters and rewritten points. `addEffect` now copies (`Effect#clone`, the port of
`Effect.cpp:26–88`) and keeps a non-`Effect` stand-in by reference with a logged WARNING (rule 12
— only an `Effect` knows how to copy itself, and a host/test seam value must not crash a cast).

Pinned in `packages/engine/test/r1505-addeffect-copies.test.js`. Consequence for tests: a pin
that drives a queued effect (expiry, parameter decrease, `ModifyEffectPoint`, say) must assert on
`queue.effects[i]`, never on the object it passed in — 19 older pins did the latter and were
updated in the same round.
