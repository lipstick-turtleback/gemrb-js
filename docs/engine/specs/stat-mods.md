# Stat mods, states and Haste/Slow — the stat-modification law

Port of GemRB's per-actor stat tables and the effect handlers that modify them.
Cites are against `_blobs_/gemrb-master/gemrb/` (the oracle checkout; local
upstream differs from public GemRB in places — e.g. **this checkout has no
`ModifyStat`, no `ModType` enum and no `0xAE/0xB2` handlers**; stat mods are
`Actor::NewStat/NewBase` + `STAT_MOD/BASE_MOD` macros).

## Stat storage

- `MAX_STATS = 256` (`Actor.h:41`); stats are `ieDword` (unsigned 32)
  (`stat_t`, `Actor.h:448`). Every Actor owns `BaseStats[256]` +
  `Modified[256]` + `PrevStats` pointer (`Actor.h:453`).
- `GetStat(i)` returns `Modified[i]`; out of range → log error, 0
  (`Actor.cpp:441–448`). `GetSafeStat(i)` returns `PrevStats ? PrevStats[i] :
  Modified[i]` — "always a final stat value, not a partially calculated one"
  (`Actor.cpp:451–460`).
- `ClampStat` (`Actor.cpp:2505–2522`): out-of-range index passes through;
  `IE_SANCTUARY` (63) is never clamped ("it's a bit field"); clamp only when
  `maximum_values[i] > 0 && (signed)value > 0 && value > max`. **There is no
  lower clamp** — subtraction underflow into huge `ieDword` is upstream
  behavior we mirror (Uint32 semantics).
- `SetStat(stat, v, pcf)` (`:2524–2543`): clamp → write `Modified` → if
  `GetSafeStat()` (pre-write) differs and `pcf` is set, dispatch
  `post_change_functions[stat]` (PCF table at `:1527+`; e.g. HP changes feed
  death checks). We expose the PCF dispatch as an optional hook and do **not**
  wire the PCF side effects (no death-on-hp, no icon updates) — combat will
  own those when it lands.
- `GetBase` = `BaseStats[i]`, out-of-range → 0xffff (`:2545–2551`);
  `SetBase` (`:2555–2570`) carries the current bonus over:
  `diff = Modified - Base; Base = Clamp(v); SetStat(stat, v + diff, initialized)`;
  `SetBaseBit(stat, bit, setreset)` (`:2587`) ORs/clears a bit in `BaseStats`
  and refreshes `Modified` the same way.

## The stacking law (there is no "undo")

Timed stat mods are **never undone** — they are _recomputed_ every map tick:

`Map::UpdateEffects` (`Map.cpp:1602–1609`) → `Actor::RefreshEffects()`
(`Actor.cpp:2890–2894`) → `ResetStats` (`:2669–2699`): clears per-tick
accumulators, sets `PrevStats` to a snapshot of the pre-reset values and then
**`Modified = BaseStats`** — then the inner `RefreshEffects(first, prev)`
(`:2740+`) re-runs `fxqueue.ApplyAllEffects(this)` (`:2767`), i.e. every live
queued effect re-applies its contribution onto the clean base, and
`PrevStats = nullptr` at the tail (`:2775`).

Consequences (the whole design falls out of this):

1. `Modified = BaseStats + Σ(live effects' contributions)` — re-evaluated each
   tick. Handlers must be idempotent per pass (they re-run at full strength
   every tick; `STAT_ADD`-style macros must read `Modified` fresh, which the
   reset guarantees is "base + earlier-pass effects").
2. Expiry needs no bookkeeping: a JUST_EXPIRED effect simply stops being
   re-applied, and the next tick restores the pre-effect value.
3. `Actor::AddEffects(EffectQueue&&)` (`:2703–2721`) is the save/load path:
   ResetStats → AddAllEffects → RefreshEffects. Our save/loads (backlog) just
   have to serialize the queue, never the modified stats.
4. The **only** undo in the engine is for `FX_DURATION_INSTANT_PERMANENT`
   effects, which never enter the queue: `EffectQueue::RemoveAllEffects(resRef)`
   (`EffectQueue.cpp:1421–1470`) re-fetches the spell and, for each feature
   with `EFFECT_SPECIAL_UNDO`, applies an inverted copy
   (`Parameter1 = 0xffffffff - Parameter1`, overflow intentional,
   `:1456`). All `*Modifier` opcodes carry `EFFECT_SPECIAL_UNDO`
   (`FXOpcodes.cpp:405–570`). We implement the op-based removal used by
   Haste/Slow instead (deviation below); resref-based spell-undo stays
   backlog with item removal.

`EffectQueue::RemoveAllEffects(ieDword opcode)` (`EffectQueue.cpp:1321–1328`)
marks matching live effects `FX_DURATION_JUST_EXPIRED` — this is the removal
mechanic Haste/Slow use on each other (via resRef there; we do it by opcode).

## MOD table (`Actor.h:62–73`)

`ADDITIVE 0, ABSOLUTE 1, PERCENT 2, MULTIPLICATIVE 3, DIVISIVE 4, MODULUS 5,
LOGAND 6, LOGOR 7, BITAND 8, BITOR 9, INVERSE 10` — these numeric values, not
the IESDP "ModType" names alone. `Actor::NewStat(stat, v, type)`
(`Actor.cpp:3404–3457`) switches over them; **every case writes with `SetStat(..., pcf=1)`**
and PERCENT is `Base * v / 100` (a _replacement_ computed off the base, not a
delta), MULTIPLICATIVE is `Base * v`. DIVISIVE/MODULUS with `v == 0` log an
error and leave `Modified` untouched. `NewStat` returns
`Modified[stat] - old` (the delta; `:3454–3456`). `NewBase` (`:3459+`)
mirrors the switch but routes through `SetBase`.

`maximum_values` (`Actor.cpp:1504–1525`) is the 256-entry clamp table; we
port it verbatim (`MAX_LEVEL = 128` `Actor.h:42`, `MAX_FEATV = 0xffffffff`
`Actor.cpp:54`). BG2 additionally overwrites STR/INT/DEX/CON/CHR/WIS with
`core->GetMaximumAbility()` (`Actor.cpp:1771–1774`), default **25**
(`Interface.cpp:1581`); our port applies that override at table construction.

## Handler law (FXOpcodes)

Main-ability `*Modifier` opcodes (this world's IESDP mirror
`docs/refs/iesdp/opcodes/bg2tob.txt`: **STR 44, CHR 6, CON 10, DEX 15, INT 19,
WIS 49**) all share the shape of `fx_strength_modifier`
(`FXOpcodes.cpp:2340–2368`): if `TimingMode == FX_DURATION_INSTANT_PERMANENT`
then `BASE_MOD(stat)` else `STAT_MOD(stat)`, return `FX_PERMANENT`. The macros
(`EffectQueue.h:101/108`) are exactly `NewStat(stat, Parameter1, Parameter2)` /
`NewBase(stat, Parameter1, Parameter2)` — **Parameter2 is the ModifierType**.
Deviations: `Parameter2 == 3` doubles as "roll a spellpower die" for strength
(`GetSpellAbilityDie`, `:2345–2346`) — not ported (BG2 data uses 0/1/2);
`HandleMainStatBonus` (`:892+`) is the RULES_3ED-only highest-bonus-wins rule,
inert for BG2 2ed so omitted; reverse-to-hit (`Actor::IsReverseToHit()`, used
by `HandleBonus` `:875–890` to invert AC/THAC0 bonuses) is IWD2-only and omitted.

`STAT_*` macros (`EffectQueue.h:87–98`): `STAT_ADD/SUB` read `Modified` and
`SetStat(..., pcf=0)`; `STAT_SET` likewise; `STAT_MUL(stat,50)` is
`Modified*50/100`; `STATE_SET/CURE/GET` are direct bit ops on
`Modified[IE_STAT...]` (`IE_STATE_ID = 206` `ie_stats.h:503`,
`IE_EXTSTATE_ID = 207` `:504`) with no clamping or PCF; `BASE_STATE_SET/CURE`
are `SetBaseBit(IE_STATE_ID, bit, true/false)` (`EffectQueue.h:118–119`).

## Haste (op 16, `//0x10`) / Slow (op 40, `//0x28`)

`STATE_HASTED = 0x8000`, `STATE_SLOWED = 0x10000` (`ie_stats.h:103/105`).
Opcodes confirmed against the IESDP mirror (Haste `#16`, Slow `#40` — the
declaration comments `//10`/`//28` on `FXOpcodes.cpp:63/87` are hex). GemRB
also aliases op 17 `State:Haste2` to the same handler (`:725–726`).

`fx_set_hasted_state` (`FXOpcodes.cpp:1547–1589`):

1. Remove all Slow effects (`RemoveAllEffects(slow resRef)` → we remove by
   opcode 40) and the Slow portrait icon.
2. `old_type = hasted ? (signed)GetStat(IE_IMPROVEDHASTE) : -2` — the three
   haste flavors stack-rank in stat 155 (`IE_IMPROVEDHASTE`,
   `ie_stats.h:421`; -2 none / -1 speed-only / 0 normal / 1 improved).
3. INSTANT_PERMANENT → `BASE_STATE_CURE(SLOWED); BASE_STATE_SET(HASTED)`,
   else the non-base `STATE_CURE/SET` macros.
4. `NewStat(IE_MOVEMENTRATE /*251*/, 200, MOD_PERCENT)` — movement rate ×2.
   This only works because of the recompute law: it replaces Modified with
   `Base*2` _every tick_, and vanishes with the effect.
5. `Parameter2` switch: 0 normal / 1 improved → `STAT_ADD(IE_PHYSICALSPEED /*78*/, 2)`
   (the "-2 initiative bonus") + `new_type = 0/1`; 2 → speed-only, `new_type = -1`.
6. `if (new_type > old_type) STAT_SET(IE_IMPROVEDHASTE, new_type)` — weakest
   never clobbers stronger. Return `FX_PERMANENT`.
7. APR itself is **not** touched here: `RefreshEffects` applies haste APR after
   all other modifiers (`Actor.cpp:2838–2848`: improved → `apr += apr`, normal →
   `apr += 2 - apr%2`; our sim has no APR/attack pipeline yet, so the stat is
   recorded but not consumed — declared deviation).

`fx_set_slowed_state` (`FXOpcodes.cpp:2247–2270`): IWD2 FreeAction/Aegis
spell-state immunities → `FX_NOT_APPLIED` (spellStates not ported; we treat
them as absent). If the target is HASTED: base-cure HASTED, remove haste fx +
icon, **return without applying Slow** — the still-queued Slow effect
re-applies next tick onto a non-hasted target, a deliberate two-pass
cancellation. Already SLOWED → `FX_NOT_APPLIED`. Else `STATE_SET(SLOWED)` +
`STAT_MUL(IE_NUMBEROFATTACKS /*8*/, 50) + STAT_MUL(IE_MOVEMENTRATE, 50) +
STAT_SUB(IE_MENTALSPEED /*77*/, 2)`; return `FX_PERMANENT`.

## ToHitModifier (op 54, `//0x36`)

Registered as `EffectDesc("ToHitModifier", fx_to_hit_modifier,
EFFECT_SPECIAL_UNDO, -1)` (`FXOpcodes.cpp:760`). The handler (`:2551–2579`)
switches on `Parameter2` (= MOD_TYPE) and talks to `ToHitStats`
(`core/Scriptable/CombatInfo.cpp`): that object keeps a **base** — written
back to `BaseStats[IE_TOHIT /*7*/]` (`ie_stats.h:224`; `SetBase`
`:230–233`) — plus generic/fx/weapon/proficiency/ability bonus lines summed
in `GetTotal()` (`:317–319`), and the hit check adds the total to the d20
roll: `roll + rollMod > defense` (`Actor.cpp:7574`) — **bonus form**, bigger
is better. Our hit check keeps the classic THAC0 form (`d20 + defense ≥
thac0`, combat.js), so every bonus delta arrives **negated** — the same
translation law as the weapon THAC0Bonus.

Branches (upstream → port, `spells.js fxToHitModifier`):

- `default:` + `case MOD_ADDITIVE` (`:2557–2560`):
  `HandleFxBonus(p1, permanent)` (`CombatInfo.cpp:278–295`) — transient
  `SetFxBonus(mod, 0)` stacks into the fx line; permanent `SetBase(base +
  mod)` rewrites the base. Port: transient `newStat(STAT.TOHIT, +p1,
  ADDITIVE)`; permanent `target.thac0 = base − p1` (delta negated).
- `MOD_ABSOLUTE` (`:2561–2568`): permanent `SetBase(p1)`; transient
  `SetFxBonus(p1 − GetBase(), ADDITIVE)` — upstream's own FIXME "two such
  effects probably should not stack, but they do for now" (`:2565`) falls
  out of the same math. Port: permanent `target.thac0 = p1` (literal);
  transient slot `base − p1`, so the net threshold lands on p1.
- `MOD_PERCENT` (`:2569–2576`): `percentage = GetBase()*p1/100` (C++ int
  division, truncates toward zero) with the same two branches. Port:
  `Math.trunc` on the THAC0-form field; transient slot `base − percentage`.
- Always `return FX_PERMANENT` (`:2578`) — durations live in the queue, the
  handler only reports "stay".

Model split: our to-hit **base** stays the plain `target.thac0` field (the
`BaseStats[IE_TOHIT]` stand-in combat.js already reads), while `STAT.TOHIT =
7` (the IE_TOHIT slot) carries the fx/generic bonus stack; the hit line
subtracts `getSignedStat(STAT.TOHIT)`. `ToHitStats::HandleGenericBonus`
(`:297+`, the `IE_GENERIC_BONUS` line Actor.cpp:7139–7142 feeds) has no
writer yet — backlog.

## CRE → stat seeding

CRE V1 stores effective AC/THAC0/APR directly (already ported, `cre_v1.txt`
0x46/0x52/0x53), so ARE actors need no derived combat stats, but the raw
abilities live at 0x28–0x2e: `STR, STREXTRA, INT, WIS, DEX, CON, CHR` →
`IE_STR 36, IE_STREXTRA 37, IE_INT 38, IE_WIS 39, IE_DEX 40, IE_CON 41,
IE_CHR 42` (`ie_stats.h`), seeded into `BaseStats` at actor boot.
`IE_MOVEMENTRATE` is not in the CRE (it comes from `moverate.2da` keyed by
animation id with a walk-frame-count fallback, `Actor.cpp:403–427`); until
2da wiring (phase 6) we seed the documented fallback 9, matching
`Movable.speed()`'s existing `?? 9` law.

## Deviations summary (this round)

1. Haste↔Slow mutual removal by **opcode**, not by the other spell's ResRef
   (the ResRef variant needs the spell-undo machinery, kept backlog).
2. No APR consumption (no attack pipeline yet), no reverse-to-hit, no
   RULES_3ED main-stat exclusion, no `Parameter2==3` strength dice, no
   portrait icons, no PCF side effects, no spell-state immunities.
3. `maximum_values` ability override applies the hardcoded BG2 `MaximumAbility
   = 25` (Interface.cpp:1581 default) instead of reading game.ini.
4. Signed comparisons on stat values are done with `x|0` (JS mirror of
   `(signed)GetStat()`), storage stays unsigned 32-bit.
5. op 54 absolute/percent branches compute on the THAC0-form base
   (`target.thac0`); upstream computes on the bonus-form base — the
   bonus↔threshold offset is unmodeled and no BG2 disc record uses op54
   p2=1/2. op 54's `EFFECT_SPECIAL_UNDO` (`FXOpcodes.cpp:760`) and
   `ToHitStats::HandleGenericBonus` (`CombatInfo.cpp:297+`) are not modeled.
