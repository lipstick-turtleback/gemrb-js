# Spec: effects, stats pipeline, magic item / spell application

Ground truth: `core/Effect.h`, `core/EffectQueue.cpp`, `core/Actor.cpp`
(`RefreshEffects`), `core/Spellbook.cpp`, `docs/en/Engine/Effects.txt`
(GemRB — IESDP mirror). Opcode _implementations_ (~200) live in the
FXOpcodes plugin: one table row per opcode with flags + a function pointer
(registered via `EffectQueue_RegisterOpcodes`, `core/EffectQueue.h:186`).
The original engine has a switch in the executable; the structure is the
same — a dispatch table keyed by opcode.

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
0  INSTANT_LIMITED               apply now, expire after `duration`
1  INSTANT_PERMANENT             apply now, never expire
2  INSTANT_WHILE_EQUIPPED        apply/expire with equipped item
3  DELAY_LIMITED                 onset delay == duration; becomes 0 on fire
4  DELAY_PERMANENT               → becomes 9 on fire
5  DELAY_UNSAVED                 → becomes 8 on fire (skips save)
6  DELAY_LIMITED_PENDING         absolute onset GameTime + duration
7  AFTER_EXPIRES                 fires when a paired effect expires (→11)
8  PERMANENT_UNSAVED             permanent, immune to dispel
9  INSTANT_PERMANENT_AFTER_BONUSES  special permanent (reapplies last)
10 INSTANT_LIMITED_TICKS         like 0 but duration unit = ticks
11 JUST_EXPIRED                  internal tombstone for removal
mode |= 0x1000 (FX_DURATION_ABSOLUTE): duration field is absolute GameTime
```

### `Cleanup` (per actor, per tick — Map.cpp:424 calls it per actor)

```
for fx in effects:
  if fx.isDelayed(): if GameTime >= onset: apply (transition mode 3→0,4→9,5→8)
                     else continue
  else: continue
  if GameTime >= fx.expiry (or duration 0 semantics): remove via
      opcode's RemoveFunc (undo modifiers) + special opcode 11 (remove
      effects applied by the *same* source — feedback loops)
probability gate on add: roll d100 in [prob1, prob2]
```

Delayed effects are the spell "spinning orb then hits" path: the projectile
delays the effect (see §5), then Cleanup converts to instant on onset.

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

1. **ITM decoding** (not yet done — the `itm` format port): ITM V1 has
   `flags`, per-equipment `usage` features, and `enchantment` features
   (all "features" are fx records; ITM header lists `offsetToAbilities`
   with the same V1/V2 feature struct). Port after ARE entities; the
   struct is shared with the fx spec above (`docs/en/Engine/Effects.txt`).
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

| GemRB                       | grb-js                                                                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `fx V2` record              | `packages/core/src/formats/fx.js` (read/write, shared ITM/SPL/CRE)                                                                              |
| opcode table                | `packages/sim/src/effects/opcodes.js` object map `opcode → {apply, remove, flags}` (replaces the FXOpcodes plugin; plain JS, no plugin loading) |
| `EffectQueue`               | `packages/sim/src/effects/effect-queue.js`                                                                                                      |
| `RefreshEffects`            | `packages/sim/src/actor.js`                                                                                                                     |
| spellbook/cast              | `packages/sim/src/spellbook.js`                                                                                                                 |
| `Projectile::Update/Impact` | `packages/sim/src/projectile.js`                                                                                                                |

Pure-data `fx` decode lives in core (no state); application logic in sim
(needs world + RNG).

## 6. Tests

- fx V2 read/write round-trip on synthetic record; cross-check field
  offsets against `docs/en/Engine/Effects.txt` table.
- delayed-effect transitions 3→0/4→9/5→8 at onset GameTime.
- save-success transitions (power-based roll with seeded RNG).
- RefreshEffects golden: synthetic CRE + effect list → `stats[IE_*]`
  snapshot at tick 0/N (ordering test: swap two same-opcode effects,
  expect different result only when GemRB would too).
- dispel removes only `FX_CAN_DISPEL` effects; feedback-immunity pair (
  opcode-11 self-removal loop) terminates.
- differential: real BG2 SPLs (e.g. `SPWI218 Magic Missile`, `SPWI112`?) —
  assert decode-only for now; effect-application differential comes with
  a GemRB-log fixture in phase 3.
