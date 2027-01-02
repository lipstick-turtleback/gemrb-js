# Stat mods, states and Haste/Slow — the stat-modification law

[Executable tests](../../test/characters/stat-modifiers.test.js) · [Resistance and STR rows](../../test/characters/stat-modifiers.resist.test.js) · [Defense and styles](../../test/characters/stat-modifiers.defense.test.js) · [Invisibility bits](../../test/characters/stat-modifiers.invisible.test.js) · [Shield hand and touch attack](../../test/characters/stat-modifiers.wiring.test.js) · [ToHitStats and op 54](../../test/characters/stat-modifiers.tohit.test.js) · [Shipped dexmod/stylbonu/backstab/hpconbon tables](../../test/characters/stat-modifiers.bg2ee.test.js) · [Fatigue, luck and ResolveStatBonus](../../test/characters/stat-modifiers.luck.test.js) · [The fatigue clock](../../test/characters/stat-modifiers.fatigue.test.js)

Port of GemRB's per-actor stat tables and the effect handlers that modify them.
Cites are against `_refs_/gemrb-master/gemrb/` (the oracle checkout; local
upstream differs from public GemRB in places — e.g. **this checkout has no
`ModifyStat`, no `ModType` enum and no `0xAE/0xB2` handlers**; stat mods are
`Actor::NewStat/NewBase` + `STAT_MOD/BASE_MOD` macros).

## Stat storage

- `MAX_STATS = 256` (`Actor.h:41`); stats are `ieDword` (unsigned 32)
  (`stat_t`, `Actor.h:447`). Every Actor owns `BaseStats[256]` +
  `Modified[256]` + `PrevStats` pointer (`Actor.h:452`).
- `GetStat(i)` returns `Modified[i]`; out of range → log error, 0
  (`Actor.cpp:443–450`). `GetSafeStat(i)` returns `PrevStats ? PrevStats[i] :
Modified[i]` — "always a final stat value, not a partially calculated one"
  (`Actor.cpp:453–461`).
- `ClampStat` (`Actor.cpp:2508–2525`): out-of-range index passes through;
  `IE_SANCTUARY` (63) is never clamped ("it's a bit field"); clamp only when
  `maximum_values[i] > 0 && (signed)value > 0 && value > max`. **There is no
  lower clamp** — subtraction underflow into huge `ieDword` is upstream
  behavior we mirror (Uint32 semantics).
- `SetStat(stat, v, pcf)` (`:2527–2545`): clamp → write `Modified` → if
  `GetSafeStat()` (pre-write) differs and `pcf` is set, dispatch
  `post_change_functions[stat]` (PCF table at `:1530+`; e.g. HP changes feed
  death checks). We expose the PCF dispatch as an optional hook and do **not**
  wire the PCF side effects (no death-on-hp, no icon updates) — combat will
  own those when it lands.
- `GetBase` = `BaseStats[i]`, out-of-range → 0xffff (`:2548–2554`);
  `SetBase` (`:2558–2573`) carries the current bonus over:
  `diff = Modified - Base; Base = Clamp(v); SetStat(stat, v + diff, initialized)`;
  `SetBaseBit(stat, bit, setreset)` (`:2590`) ORs/clears a bit in `BaseStats`
  and refreshes `Modified` the same way.

## The stacking law (there is no "undo")

Timed stat mods are **never undone** — they are _recomputed_ every map tick:

`Map::UpdateEffects` (`Map.cpp:1584–1590`) → `Actor::RefreshEffects()`
(`Actor.cpp:2900–2904`) → `ResetStats` (`:2672–2702`): clears per-tick
accumulators, sets `PrevStats` to a snapshot of the pre-reset values and then
**`Modified = BaseStats`** — then the inner `RefreshEffects(first, prev)`
(`:2743+`) re-runs `fxqueue.ApplyAllEffects(this)` (`:2770`), i.e. every live
queued effect re-applies its contribution onto the clean base, and
`PrevStats = nullptr` at the tail (`:2778`).

Consequences (the whole design falls out of this):

1. `Modified = BaseStats + Σ(live effects' contributions)` — re-evaluated each
   tick. Handlers must be idempotent per pass (they re-run at full strength
   every tick; `STAT_ADD`-style macros must read `Modified` fresh, which the
   reset guarantees is "base + earlier-pass effects").
2. Expiry needs no bookkeeping: a JUST_EXPIRED effect simply stops being
   re-applied, and the next tick restores the pre-effect value.
3. `Actor::AddEffects(EffectQueue&&)` (`Actor.cpp:2705–2721`) is the load path:
   ResetStats → AddAllEffects → RefreshEffects. It is ported as
   `Actor.addEffects` (`Actor.js:5442–5461`). The save _writer_ is not in the
   port yet — `SaveGame.js` is the slot object only and `SaveGameMgr.js` holds
   no serializer — so when it lands it must serialize the queue, never the
   modified stats.
4. The **only** undo in the engine is for `FX_DURATION_INSTANT_PERMANENT`
   effects, which never enter the queue: `EffectQueue::RemoveAllEffects(resRef)`
   (`EffectQueue.cpp:1424–1473`) re-fetches the spell and, for each feature
   with `EFFECT_SPECIAL_UNDO`, applies an inverted copy
   (`Parameter1 = 0xffffffff - Parameter1`, overflow intentional,
   `:1459`). All `*Modifier` opcodes carry `EFFECT_SPECIAL_UNDO`
   (`FXOpcodes.cpp:405–570`). The engine implements this resref-based undo in
   `EffectQueue.removeAllEffectsBySource` (verified r1282); Haste/Slow still
   use the op-based removal described below.

`EffectQueue::RemoveAllEffects(ieDword opcode)` (`EffectQueue.cpp:1324–1331`)
marks matching live effects `FX_DURATION_JUST_EXPIRED` — this is the removal
mechanic Haste/Slow use on each other (via resRef there; we do it by opcode).

## MOD table (`Actor.h:62–72`)

`ADDITIVE 0, ABSOLUTE 1, PERCENT 2, MULTIPLICATIVE 3, DIVISIVE 4, MODULUS 5,
LOGAND 6, LOGOR 7, BITAND 8, BITOR 9, INVERSE 10` — these numeric values, not
the IESDP "ModType" names alone. `Actor::NewStat(stat, v, type)`
(`Actor.cpp:3414–3467`) switches over them; **every case writes with `SetStat(..., pcf=1)`**
and PERCENT is `Base * v / 100` (a _replacement_ computed off the base, not a
delta), MULTIPLICATIVE is `Base * v`. DIVISIVE/MODULUS with `v == 0` log an
error and leave `Modified` untouched. `NewStat` returns
`Modified[stat] - old` (the delta; `:3464–3466`). `NewBase` (`:3469+`)
mirrors the switch but routes through `SetBase`.

`maximum_values` (`Actor.cpp:1507–1528`) is the 256-entry clamp table; we
port it verbatim (`MAX_LEVEL = 128` `Actor.h:42`, `MAX_FEATV = 0xffffffff`
`Actor.cpp:54`). BG2 additionally overwrites STR/INT/DEX/CON/CHR/WIS with
`core->GetMaximumAbility()` (`Actor.cpp:1774–1777`), default **25**
(`Interface.cpp:1586`); our port applies that override at table construction.

The chapter test runs the real `newStat` against a bare stat table and pins all
eleven MOD types as literal vectors, the delta it returns, the two zero-divisor
refusals and the unknown-type refusal; it also pins `SetBase`'s bonus carry, the
one-sided clamp (a signed-negative `ieDword` passes through, `IE_SANCTUARY` never
clamps), the out-of-range reads (`0xffff` from the base, `0` from the modified
stat) and the `SetBaseBit` bit round trip.

## Handler law (FXOpcodes)

Main-ability `*Modifier` opcodes (this world's IESDP mirror
`_refs_/iesdp-master/opcodes/bg2tob.htm`: **STR 44, CHR 6, CON 10, DEX 15, INT 19,
WIS 49**) all share the shape of `fx_strength_modifier`
(`FXOpcodes.cpp:2352–2380`): if `TimingMode == FX_DURATION_INSTANT_PERMANENT`
then `BASE_MOD(stat)` else `STAT_MOD(stat)`, return `FX_PERMANENT`. The macros
(`EffectQueue.h:101/108`) are exactly `NewStat(stat, Parameter1, Parameter2)` /
`NewBase(stat, Parameter1, Parameter2)` — **Parameter2 is the ModifierType**.
`Parameter2 == 3` doubles as "roll a spellpower die" for strength (`GetSpellAbilityDie`, `:2345–2346`), ported in `handlers.js`; `HandleMainStatBonus` (`:892+`) is the RULES_3ED-only highest-bonus-wins rule, ported and inert for BG2 2ed; reverse-to-hit (`Actor::IsReverseToHit()`) is
**TRUE on BG2** (`unhardcoded/bg2/gemrb.ini:146` → `Actor.cpp:1676`): the
`HandleBonus` `:878–892` BASE_SUB/STAT_SUB arms and the
`ArmorClass`/`ToHitStats::HandleFxBonus` negations (`CombatInfo.cpp:154/278`)
are the BG2 path — bonus-form payloads (positive = beneficial) enter the
descending AC/save/THAC0 stats negated (round-308 contest, decisions.md; the
earlier "IWD2-only" note here was wrong).

`STAT_*` macros (`EffectQueue.h:87–98`): `STAT_ADD/SUB` read `Modified` and
`SetStat(..., pcf=0)`; `STAT_SET` likewise; `STAT_MUL(stat,50)` is
`Modified*50/100`; `STATE_SET/CURE/GET` are direct bit ops on
`Modified[IE_STAT...]` (`IE_STATE_ID = 206` `ie_stats.h:503`,
`IE_EXTSTATE_ID = 207` `:504`) with no clamping or PCF; `BASE_STATE_SET/CURE`
are `SetBaseBit(IE_STATE_ID, bit, true/false)` (`EffectQueue.h:113–114`).

## Haste (op 16, `//0x10`) / Slow (op 40, `//0x28`)

`STATE_HASTED = 0x8000`, `STATE_SLOWED = 0x10000` (`ie_stats.h:103/105`).
Opcodes confirmed against the IESDP mirror (Haste `#16`, Slow `#40` — the
declaration comments `//10`/`//28` on `FXOpcodes.cpp:63/87` are hex). GemRB
also aliases op 17 `State:Haste2` to the same handler (`:725–726`).

`fx_set_hasted_state` (`FXOpcodes.cpp:1554–1596`):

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
7. APR itself is **not** touched here: `RefreshEffects` applies the haste APR
   bonus at the pass tail, after ALL other modifiers re-applied
   (`Actor.cpp:2843–2861`, the two-arg overload starting :2743): guarded by
   `IE_STATE_ID & STATE_HASTED` (:2845) it reads the doubled
   `IE_NUMBEROFATTACKS` (:2846) and adjusts it by the signed `IE_IMPROVEDHASTE`
   rank — improved (1) `apr += apr`; normal (0) `apr += 2 - apr%2` (the "+1"
   in upstream's "// +1, round down" holds only for odd/x.5 APR — a whole APR
   gains +2); weak speed-only (−1) rounds an odd APR up; rank −2 default is a
   no-op — then writes `Modified[IE_NUMBEROFATTACKS]` **directly** (:2860),
   bypassing the max-table clamp, "possibly exceeding the limit of 5"
   (:2843). The engine's `Actor.applyHasteApr` runs at this point in `Actor.refreshEffects`, after `refreshPCStats`, and writes `Modified[IE_NUMBEROFATTACKS]` directly.

`fx_set_slowed_state` (`FXOpcodes.cpp:2259–2282`): IWD2 FreeAction/Aegis
spell-state immunities → `FX_NOT_APPLIED` (the engine's `fxSetSlowed` checks them with `hasSpellState`). If the target is HASTED: base-cure HASTED, remove haste fx +
icon, then **fall through to `return FX_PERMANENT`** (:2282) without applying
Slow — a timed Slow survives because a PERMANENT result only tombstones
`INSTANT_PERMANENT` records (`EffectQueue.cpp:1267–1277`), so it re-applies
next tick onto the now-unhasted target: the deliberate two-pass cancellation.
(Round 234 correction: this branch used to return `FX_NOT_APPLIED` under a
keep-alive deviation; upstream `FX_NOT_APPLIED` always tombstones,
`EffectQueue.cpp:1253–1257` — the survival rides on `FX_PERMANENT`, not on a
declining result staying queued.) Already SLOWED → `FX_NOT_APPLIED`
(tombstoned, never queued). Else `STATE_SET(SLOWED)` +
`STAT_MUL(IE_NUMBEROFATTACKS /*8*/, 50) + STAT_MUL(IE_MOVEMENTRATE, 50) +
STAT_SUB(IE_MENTALSPEED /*77*/, 2)`; return `FX_PERMANENT`.

## ToHitModifier (op 54, `//0x36`)

Registered as `EffectDesc("ToHitModifier", fx_to_hit_modifier,
EFFECT_SPECIAL_UNDO, -1)` (`FXOpcodes.cpp:760`). The handler (`:2563–2591`)
switches on `Parameter2` (= MOD_TYPE) and talks to `ToHitStats`
(`core/Scriptable/CombatInfo.cpp`): that object keeps a **base** — written
back to `BaseStats[IE_TOHIT /*7*/]` (`ie_stats.h:224`; `SetBase`
`:228–235`) — plus generic/fx/weapon/proficiency/ability bonus lines summed
in `GetTotal()` (`:202–205`, the sum itself at `:207–214`), and the hit check
adds the total to the d20 roll: `roll + rollMod > defense` (`Actor.cpp:7613`)
— **bonus form**, bigger is better. The port runs that same expression
(`resolveNonCriticalAttack`, `Actor.js:1485–1498`; called at `Actor.js:8924`), which under
`ReverseToHit` reduces to the classic `d20 + AC > THAC0` form because every
bonus in the total arrives **negated** — see "ReverseToHit and the
THAC0/APR import" below.

Branches (upstream `fx_to_hit_modifier`, `FXOpcodes.cpp:2563–2591` → port
`fxToHit`, `handlers.js:1538–1558`):

- `default:` + `case MOD_ADDITIVE` (`FXOpcodes.cpp:2569–2572`):
  `HandleFxBonus(p1, permanent)` (`CombatInfo.cpp:278–294`) — transient
  `SetFxBonus(±mod, 0)` stacks into the fx line; permanent
  `SetBase(base ± mod)` rewrites the base, the sign chosen by
  `Actor::IsReverseToHit` (`:279–286`). The port calls the real
  `target.ToHit.HandleFxBonus` (`CombatInfo.js:380–393`), same negation
  (`:372–377`).
- `MOD_ABSOLUTE` (`:2561–2568`): permanent `SetBase(p1)`; transient
  `SetFxBonus(p1 − GetBase(), ADDITIVE)` — upstream's own FIXME "two such
  effects probably should not stack, but they do for now" (`:2565`) falls
  out of the same math. Port identical (`handlers.js:1545–1548`).
- `MOD_PERCENT` (`:2569–2576`): `percentage = GetBase()*p1/100`. The product
  is `int * ieDword`, so it promotes to unsigned 32 bits and **wraps before
  the divide**; the port reproduces that with `((base * p1) >>> 0) / 100`
  (`handlers.js:1549–1555`). Then the same permanent/transient pair. The
  sibling test pins that wrap with a literal vector: base 17 times p1 = 2³¹
  gives 21 474 836, not the 365 072 220 a float multiply would.
- Always `return FX_PERMANENT` (`:2578`) — durations live in the queue, the
  handler only reports "stay".

**One state, not two.** There is no separate THAC0 field: the to-hit base
_is_ `BaseStats[IE_TOHIT /*7*/]`, which `SetBase` writes
(`CombatInfo.cpp:228–235`) and `RefreshTotal` mirrors the sum back into
`Modified[IE_TOHIT]` from (`:207–213`). The port keeps exactly that object —
`ToHitStats` (`CombatInfo.js:240–257`), `SetBase` (`:283–287`),
`RefreshTotal` (`:262–274`), the six bonus setters (`:294–314`),
`HandleFxBonus` (`:369–378`) — and the CRE importer seeds it with the
record's signed THAC0 byte (`ToHit.SetBase(parsed.thac0)`,
`CREImporter.js:684`). `Actor.getToHit` (`Actor.js:2642–2721`) ends with the
generic fold, negated under `ReverseToHit` exactly as `Actor::GetToHit`
(`Actor.cpp:7110`, fold at `Actor.cpp:7178–7180`). Neither the oracle nor the port has
a `HandleGenericBonus`: the generic line goes through the ordinary
`SetGenericBonus` (`CombatInfo.cpp:262–265`, `CombatInfo.js:314–316`).

## ReverseToHit and the THAC0/APR import (round 45)

**ReverseToHit.** BG2 sets `ReverseToHit` true (member init `Actor.cpp:122`,
re-read from the game-options GFF `REVERSE_TOHIT` at `:1676`). Under it the
hit check in `PerformAttack` becomes
`success = (roll + rollMod) > (ReverseToHit ? tohit : defense)`
(`:7605–7614`) with `rollMod` = the defender's effective AC (the
`GetDefense` damage-type-modified total, `:7259+`) and `tohit` = the
ToHitStats total. The port accepts the tie, as the game's manual does (TIEHITS-1): a d20 landing exactly
on `threshold − defense` hits. See [attack resolution](../combat/attack-resolution.md#boundary-vectors)
for the tie, one above it and the checks that can override the ordinary comparison.

The threshold's bonus signs: `GetCombatDetails` negates the summed weapon
THAC0 bonus first (`if (ReverseToHit) THAC0Bonus = -THAC0Bonus;` then
`SetWeaponBonus(THAC0Bonus)`, `:7025–7035`), the BG2 `GetToHit` negates the
generic line (`ToHit.SetGenericBonus(-generic); return ToHit.GetTotal()`,
`Actor.cpp:7178–7180`), and `ToHitStats::HandleFxBonus` under ReverseToHit stores
`SetBase(base − mod)` / `SetFxBonus(−mod)` (`CombatInfo.cpp:279–293`) — i.e.
every bonus enters the summed total **negated** over the raw base.
`ToHitStats::RefreshTotal` sums `base + proficiency + armor + shield +
ability + weapon + generic + fx` (`:207–213`). The base itself is the CRE
byte verbatim — `ToHit.SetBase(BaseStats[IE_TOHIT])` (`Actor.cpp:6779`),
imported `ieByteSigned` (`CREImporter.cpp:1303–1305`). Conclusion: **the CRE
ToHit byte is the THAC0 threshold**; the port's `ToHitStats` base plus its
negated-bonus subtractions reproduce the total exactly, and this is what
validates the op-54 port direction above.

**APR doubling.** The CRE attacks-per-round byte @0x53 is not APR: the BG2
importer folds it — `tmpWord = tmpByte * 2; if (tmpWord > 10) tmpWord -= 11;
act->BaseStats[IE_NUMBEROFATTACKS] = (ieByte) tmpWord;`
(`CREImporter.cpp:1306–1309`, signed read, `(ieByte)` truncation: raw 0xFF →
−1 → 254). This doubled encoding is what IE_NUMBEROFATTACKS holds, and
`Actor::InitRound` (`Actor.cpp:6854–6890`) turns it into swings per combat round:

- toggle the per-Actor `secondround` flag (`:6856`);
- `attackcount = GetNumberOfAttacks(); if (secondround) attackcount++;
attackcount >>= 1;` (`:6866–6871`) — odd values alternate (S+1)/2 /
  S/2→1 (byte 7 → 3 → 2/1/2/1…), even values swing steadily (byte 3 → 6 →
  3,3,3…), bytes 1–5 are fixed points of the fold (always their own value);
- `if (attackcount < 1 && BaseStats[IE_NUMBEROFATTACKS] != 0) attackcount =
1;` (`:6875–6877`) — the minimum-of-1 floor skips true zero-APR
  creatures, per the upstream comment about the Candlekeep rats. On this
  disc: exactly 4 such CREs (RAT2, MONK, MONKD2, MONKDE), and 352/3155
  (11%) carry bytes >5 where the fold changes behavior; byte 6 never
  occurs.

`GetNumberOfAttacks` returns the doubled value as an unsigned dword.
Classic rules read `IE_NUMBEROFATTACKS` and add a monk bonus when
fists are equipped. Haste modifies the stat during effect refresh
(`Actor.cpp:2845–2860,6729–6754`).

IWD2 starts from base attack progression and compares it with the
signed modified APR. Dual wielding adds two, which is one swing.
Slow disease and contagion each subtract two, and Haste adds two
(`Actor.cpp:6734–6747`).

The first swing multiplies the configured attack-round length by
the initiative factor and narrows the unsigned product before
dividing by ten times the round's attack count. After that, each
swing adds the ordinary round length divided by that attack count
(`Actor.cpp:7495–7526`, `Interface.h:106–108`).

## Damage-type resistances (ops 27–31, 84–89) + `dmginfo.2da`

**Handler shape.** Ops 27/28/29/30/84–89 (`FXOpcodes.cpp:2117–2126`, all
registered with `makeBaseOrStatModifier` in the engine's `plugins/FXOpcodes/handlers.js`) are one template:
`if (TimingMode == INSTANT_PERMANENT) BASE_MOD(stat) else STAT_MOD(stat);
return FX_PERMANENT;`. Resistances are **bonus-form percentages consumed
directly** — no sign flip anywhere (unlike the THAC0 stack). `FX_PERMANENT`
from a _timed_ effect does not prevent storing: the effect rides the queue,
is re-applied every `refresh()`, and expires by its duration (idempotency
via the `newStat` reset law). Op 31 `MagicDamageResistance` is the odd one
(`FXOpcodes.cpp:2130–2137`): it **always** writes the Modified stack
(never BaseStats) and returns `FX_APPLIED`.

**Expiry-pass law.** On the tick an effect's prepared `duration <=
gameTime`, `refresh()` marks it `JUST_EXPIRED` **and the handler still runs
that pass** (`EffectQueue.cpp:1215–1219` comment: "add a return here if
0-duration shouldn't work"); the tombstone is swept by `cleanup()` on the
_next_ tick. Tests encode both ticks separately.

**The table is `dmginfo.2da` — not `resists.2da`/`dmgtypes.2da`.** Those two
do not exist in GemRB (verified against the upstream checkout; the earlier
plan note was wrong). `Interface::ReadDamageTypeTable` loads `dmginfo`
(`Interface.cpp:938–953`) into a dict keyed by column 2 parsed base-16 (the hex
damage bits of `includes/damages.h`); column 1 is the resistance stat's name,
translated with `TranslateStat` (`:945`), and columns 3–5 are the IWD2 modifier
type, the damage-reduction flag and the chunking flag. Rows whose stat column is
empty — STUNNING, SOULEATER, DISEASE, CHUNKING — translate to 0 and provide no
resistance. The table is already vendored in
`UNHARDCODED_SHARED`; the engine's `GameData.readDamageTypeTable` builds the map and `boot.js` hands it to the actor damage services.

**`ConvertDamageType` (`Actor.cpp:4767–4820`)** collapses an extended-header
damage-type field to a damage bit before anything consumes it: 0/2/default→
CRUSHING, 1→PIERCING, 3→SLASHING, 4→MISSILE (→PIERCINGMISSILE under the
3rd-edition flag, `:4787–4793`), 5→STUNNING, 9→CRUSHINGMISSILE (`:4809–4811`); 6/7/8
are mixed bits that **flip to the other bit when the target resists the
primary better** (6: crushing→piercing if resistPIERCING < resistCRUSHING?
no — flip to PIERCING when `resistCRUSH > resistPIERC`; 7: SLASHING flips to
PIERCING when resistSLASH > resistPIERC; 8: CRUSHING flips to SLASHING when
resistCRUSH > resistSLASH). A `dmgInfo` miss reads resistance 0, so misses
never flip. The caller passes the **extended-header index**, not a damage bit —
`GetDefense` folds it before adding the per-type AC modifier (`Actor.js`'s
`getDefense`), and the weapon damage effect stores the folded bit
(`Actor.js`'s `useItem`-side `convertDamageType`, `:10824`).

**`Actor::HandleDamageTypeMods` (`Actor.cpp:7856–7914`) inside `damageActor`:**

1. row lookup by damage bit; miss → no reduction (GemRB logs
   "Unhandled damagetype" **per hit** `:7861` — we log once, deviation);
2. `!row.resistStat` → return damage unchanged (`:7865–7866`);
3. `resistance = GetSafeStat(row.resistStat)`;
4. **buggy-data guard**: `if (abs(resistance) > maximum_values[resistStat])
resistance = 0` (`:7897–7901`) — defends against out-of-range values in
   old saves; live `SetStat` clamps make it normally unreachable, so tests
   seed it through the raw `prevStats` array;
5. `resisted = damage * resistance / 100` (integer truncation `:7902`),
   `damage -= resisted`; when the result `<= 0`, `resisted = DR_IMMUNE
(999999)` (`:7908`) — and with `HEAL_ON_100PLUS = 1` (`gemrb.ini:120`)
   the negative damage **heals** the target; the 100 % cap lives in
   `Heal()` (`Actor.cpp:8209`), so heals arriving via `damageActor` are
   uncapped there too (`Actor.damage`'s plain HP add, `Actor.js:4501+`, never `Heal()`).
6. The COMBAT log prints the **original** damage value (`:7877`, as `damage + resisted`).

**Ordering laws inside `Actor::Damage` (verified line by line, ported in
`spells.js damageActor`):** the modType switch runs first, then
`if (damage) ModifyDamage` + combat feedback, then everything gated
`if (damage > 0)`: **`LastHitter` is set only inside that gate
(`:4412`/`:4432`)** — a fully resisted hit leaves `LastHitter` untouched
([every other one writes it](../scripting/events.md#who-attacked-last-and-how), LASTHITTER-1) —
while `TRIGGER_TOOKDAMAGE`/`TRIGGER_HITBY` fire **unconditionally** below it
(`:4433–4441`). The HP write is inside that gate (`Actor.cpp:4527–4533`); the zero-exit
`if (damage == 0 && resisted == 0) return` (`Actor.cpp:4624`) sits **after** the
triggers and the HP write. Melee (`combat.js`) no longer writes HP directly:
`damageActor` is the single HP-write path on the damage path, which is what
makes resistances real instead of cosmetic.

### IWD2 physical resistance

The damage soak pass reads base enchantment from the attacking actor's
last-used hand. Enchantment of at least five bypasses Iron Skins, and for
effect-based physical reduction each effect supplies its own threshold.
The signed flat resistance stat still applies after a breach. A negative
stat increases the incoming damage (`Actor.cpp:7734–7760,7793–7796,7829–7842,7880–7894`).

The sibling chapter test pins this half as literal vectors: the fold table
(including 9 → CRUSHINGMISSILE and the mixed-type flips), the truncating
resistance pass with its `DR_IMMUNE` and `HEAL_ON_100PLUS` limbs, the
`maximum_values` guard, `GetDefense`'s armor/bypass/invisibility arithmetic in
both `ReverseToHit` forms, and the `strmod`/`strmodex`/`dexmod` rows through
`GetStrengthBonus`/`GetDexterityBonus`.

## CRE → stat seeding

CRE V1 stores effective AC/THAC0/APR directly (already ported, `cre_v1.txt`
0x46/0x52/0x53), so ARE actors need no derived combat stats, but the raw
abilities live at 0x28–0x2e: `STR, STREXTRA, INT, WIS, DEX, CON, CHR` →
`IE_STR 36, IE_STREXTRA 37, IE_INT 38, IE_WIS 39, IE_DEX 40, IE_CON 41,
IE_CHR 42` (`ie_stats.h`), seeded into `BaseStats` at actor boot.
`IE_MOVEMENTRATE` is not in the CRE (it comes from `moverate.2da` keyed by
animation id with a walk-frame-count fallback, `Actor.cpp:405–429`); until
2da wiring (phase 6) we seed the documented fallback 9, matching
`Movable.speed()`'s existing `?? 9` law.

The eleven **resistance bytes** (actor block `0x59–0x63`, right after the
five save bytes at `0x54–0x58`) seed `RESISTFIRE 14 … RESISTMISSILE 24`
(`ie_stats.h:234–244`) in the GetActorBG order fire, cold, electric, acid,
magic, magicfire, magiccold, slashing, crushing, piercing, missile
(`CREImporter.cpp:1315–1325`), so `damageActor`'s `HandleDamageTypeMods`
sees real creature numbers. **The whole saves+resists+luck block is read
`ieByteSigned` upstream** (`:1310–1335`) — negative values are real (a
0xCE byte is −50), and the import writes straight into `BaseStats`
**bypassing `ClampStat`**: raw negative bytes stay signed (uint32 wrap +
the `| 0` read law, deviation 1), where a `SetBase` runtime write would
pass through `ClampStat` (`Actor.cpp:2566`; its signed bypass `:2520`
keeps negatives from being maximized either way). Seeding therefore uses
the import-time raw write (`CREImporter.js:1091–1102`, a `signedByte` per stat, no `ClampStat`), which also mirrors
upstream's `Modified` sync (normally done by the first `resetStats` pass,
`Actor.cpp:2900+` — we seed both arrays so combat before the first tick
already sees the values). Ground truth on the BG2 demo disc (AR0601):
Fire Mephit carries fire 125 + magic-fire 125, Steam Mephit 100/100,
Air/Mist/Smoke all zero — asserted in the retired sim's `area-boot-real-disc.test.js`.

## The STR ability rows (GetTHAbilityBonus + WeaponDamageBonus, rounds 47–48)

`Actor::GetTHAbilityBonus` (`Actor.cpp:7202–7256`) adds the wielder's ability
bonus to the melee hit roll, gated by the weapon's header flags: only if the
extended-header `RechargeFlags` carry `IE_ITEM_USESTRENGTH` (`Item.h:55`, →
`WEAPON_USESTRENGTH` 32 at `Inventory.cpp:1541`) or `IE_ITEM_USESTRENGTH_HIT`
(`Item.h:58`, EE, → `WEAPON_USESTRENGTH_HIT` 128 at `Inventory.cpp:1543`)
does it call `core->GetStrengthBonus(0 /* TO_HIT */, IE_STR, IE_STREXTRA)`
(`Actor.cpp:7208–7212`). Fists and flag-less weapons take the default branch
and get nothing (`:7241–7244`). Upstream stores the result **negated** for
BG2 (`ToHit.SetAbilityBonus(-(dexbonus + strbonus))`, `:7255`) because the
bonus-form ToHit is _added_ to the roll; in our THAC0-threshold form the
positive table value is **subtracted from the threshold** (`combat.js`).

**Round 48: the DAMAGE row.** `Actor::WeaponDamageBonus` (`Actor.cpp:
7675–7689`, called `damage += WeaponDamageBonus(wi)` at `:9743` inside the
`PerformAttack` damage roll) consults the _same_ table one column over —
`GetStrengthBonus(1 /* DAMAGE */, IE_STR, IE_STREXTRA)` (`:7726`) — under a
**different** header gate: `WEAPON_USESTRENGTH` (32, raw
`IE_ITEM_USESTRENGTH` `Item.h:55`, → `Inventory.cpp:1541`) or EE's
`WEAPON_USESTRENGTH_DMG` (64, raw `IE_ITEM_USESTRENGTH_DMG` `Item.h:57`, →
`Inventory.cpp:1542`) — bits `0x01 | 0x04`, not the hit gate's `0x01 | 0x08`.
So a `USESTRENGTH_HIT`-only weapon hits harder but not deeper, and the raw
flag decides which half of the strength row the disc bought. The result
**adds** to the dice (damage form — no negation like the THAC0 row); the
IWD2-only `third` branch's 150 %-two-handed / 50 %-off-hand multipliers
(`:7719–7724`) are unreachable on BG2. Disc DAMAGE rows: 18→+2, 19→+7,
20→+8; strmodex DAMAGE ex50→+1, ex100→+4 (18/50 → +3, 18/100 → +6).

`GetStrengthBonus` (`Interface.cpp:3953–3969`): `value = Clamp(value, 0,
MaximumAbility)` (`:3959`); if `value == 18 && !RULES_3ED` it adds
`strmodex[column*101 + Clamp(ex,0,100)]` (`:3963–3966`); the return is
`strmod[column*(MaximumAbility+1) + value] + bonus` (`:3968`); column outside
0..3 (to-hit, damage, open doors, weight — `:3956–3957`) returns the −9999
sentinel. Columns per disc: `TO_HIT, DAMAGE, BEND_BARS_LIFT_GATES,
WEIGHT_ALLOWANCE`.

`ReadAbilityTable` (`Interface.cpp:140–162`) flattens each table to one
column-major **flat array**, `out[rows*column + row]`, values
`QueryFieldSigned<ieWordSigned>` (signed — negative bonuses are real). The
fix hack at `:148–152`: if the first row name's first char is not `'0'`, it
is parsed as a header count `fix`, the first `fix` slots of every column get
**row 0's field**, and the main loop maps **file row `i` → slot `i + fix`**
(`:157–160`) — so file row 0 lands _twice_ (slot 0..fix−1 copy and slot
`fix`). Never fires on BG2: all four ability tables start at row `"0"`
(strmod 26 rows, strmodex 101, dexmod 26, xpbonus named rows).

`MaximumAbility` is `ini["resources"]/MaximumAbility`, default **25**
(`Interface.cpp:1586`) — `MAXIMUM_VALUES` (`Actor.js:1106`, filled by `setMaximumAbility`, `:650–657`) already uses it;
`prepareThievingTables`'s old 18 default was wrong for BG2 and now defaults
to 25 too (its tests pass 18 explicitly where the shape is checked).

**Finesse is provably dead on BG2 discs** (worth knowing before anyone ports
the DEX row): the loader XORs `IE_ITEM_USEDEXTERITY` into dagger/shortsword
header flags (`ITMImporter.cpp:309`, item types 0x10/0x13) which feeds
`WEAPON_FINESSE` (`Inventory.cpp:1545`), and the melee branch at
`Actor.cpp:7215–7229` would add `GetDexterityBonus(AC…)` under it — but the
branch requires `HasFeat(Feat::WeaponFinesse)` (`:7216`), and `HasFeat`
(`:10516–10524`) reads `BaseStats[IE_FEATS1 + idx>>5]` (`IE_FEATS1` 131,
`ie_stats.h:394`), which only the **IWD2** CRE block ever writes
(`CREImporter.cpp:1525–1528`). BG2 CREs never carry feats → the DEX row
never fires. (Raw flag bit 16 never appears in disc bytes — only as the
loader XOR; dagger/shortsword headers carry flags {1×30, 3×14, 0×8, 2048×2,
2×1}, 51 items.)

The engine reads the ability tables once in `GameData.getAbilityTables`, logging upstream's error for a missing table (`Interface.cpp:88–136`); `GameData.getStrengthBonus` ports `Interface.cpp:3953–3969`. Disc ground truth:
strmod TO_HIT 18→+1, 19/20→+3; strmodex TO_HIT ex50→+0, ex100→+2; strmod
DAMAGE 18→+2, 19→+7; strmodex DAMAGE ex50→+1, ex100→+4; booted AR0702 carries
AMWYVERN/GERETH weapon flags=1 (`IE_ITEM_USESTRENGTH` — even the wyvern's
natural-attack header) and BRELM/STEALGRD flags=3 (`USESTRENGTH|BREAKABLE`
`Item.h:56` — only bit 1 qualifies) — measured by the retired sim's `ability-bonuses-real-disc.test.js`.

## Immobile / sleep auto-hit (round 49)

`Actor::PerformAttack` starts with the critical result. For a
non-critical roll, an immobile or sleeping defender satisfies
the hit check even on a natural one. For a mobile, awake defender,
one fails and other rolls are compared with the number needed. Later,
the critical-miss threshold can still stop a successful preliminary
hit. An eligible `CriticalMissModifier` contributes its dword to the
signed threshold, which starts at one
(`Actor.cpp:7602–7615,7644–7650`).

**`Actor::Immobile()`** (`Actor.cpp:6702–6719`): true when `IE_CASTERHOLD` (slot 70,
`ie_stats.h:294`) or `IE_HELD` (slot 58, `:280`) is nonzero, or
`IE_STATE_ID & STATE_STILL`, or `game->TimeStoppedFor(this)`. `STATE_STILL`
is the shorthand `STUNNED|FROZEN|PETRIFIED` (`ie_stats.h:132` =
0x8|0x40|0x80 = 0xc8). `STATE_SLEEP` (0x1, `:86`) is checked separately in
the hit limb — stunned/frozen/petrified targets arrive via `Immobile()`,
sleepers via the state bit; HELD/CASTERHOLD are effect stacks, not states.
All three STAT slots read via `getStat`/`stateGet` (Modified values).

The concealment check runs before the attack roll and adds the
attacker's unsigned etherealness shifted right by eight to the
defender's stat masked with `0x64`. Blind Fight can reroll the
concealment miss. The critical-hit bonus is signed. It contributes
to the classic roll total and is subtracted from the IWD2 threat
range. IWD2 rolls separately against that range and checks its
critical immunity flag. Eye of the Sword can force a miss after
the preliminary hit check and resets the roll to two before
fumble handling (`Actor.cpp:7552–7582,7617–7623`).

## MC_LARGE_CREATURE alternative damage dice (round 50)

**Where.** `performAttack`'s dice block (`Actor.js:8808–8819`); the CRE importer
writes the flags dword into `BaseStats[IE_MC_FLAGS]` (slot 215, `ie_stats.h:514`)
raw (`CREImporter.js:620`), mirroring `str->ReadDword(act->BaseStats[IE_MC_FLAGS])`
(`plugins/CREImporter/CREImporter.cpp:829`). The weapon header carries the
alt triplet (`altDiceSides`/`altDiceThrown`/`altDamageBonus`, Item.h, read
in `ITMImporter.cpp`) through the ext header (`ITMImporter.js:33,38`).

**The law** (`Actor.cpp:7588–7598`): inside the `DiceThrown < 256` weapon
roll, `if (!third && hittingheader->AltDiceSides && target->GetStat(IE_MC_FLAGS) & MC_LARGE_CREATURE)`
the damage dice become `LuckyRoll(AltDiceThrown, AltDiceSides, dmgBon, LR_DAMAGELUCK)`
where `dmgBon = DamageBonus − hittingheader->DamageBonus + hittingheader->AltDamageBonus`
(`:7593`) — **only the weapon's own bonus is exchanged**; everything else
accumulated by `GetCombatDetails` (`:7038–7088`: launcher, enchantment
`IE_DAMAGEBONUS`, prof bonus, favored enemy, power attack) rides along
("make sure not to discard other damage bonuses from above"). `MC_LARGE_CREATURE`
is bit 13 (0x2000, `ie_stats.h:191`, overlapping `MC_PLOT_CRITICAL`).

**Not unused.** Upstream's comment says "unused, but working" — the disc
says otherwise (probe over all 1,941 parseable ITMs): ten extended headers
ship `AltDiceSides=6` (drow blades SW1H33/SW1H33C/SW1H51/SW2H10, MISC5T/97/9O/9Q,
TBAG01, MORSWORD; MORSWORD alone has `AltDiceThrown=5`), `AltDamageBonus`
is 0 everywhere, and CREs **wield** them — SWSHAMAN (placed AR0404) carries
MISC5T, FIRKRA02 (placed AR1203) carries SW2H10. Exactly one CRE on the
disc carries the flag: SAHZOMB, flags dword `0xffffffff` — spawned via
sets, never an ARE instance, so no booted demo area exercises the swap
end-to-end; tests pin the data and drive the mechanics synthetically.

`Interface::Roll(dice, size, add)` returns `add` without a draw when dice or
size is below one. Above 100 dice it returns `add + trunc(dice * size / 2)`
without draws; otherwise it sums `dice` inclusive `RAND(1, size)` rolls
(`Interface.cpp:2255–2270`). This is distinct from `LuckyRoll` below.

**LuckyRoll, decoded** (`Actor.cpp:10940–10993`, decl `Actor.h:1035` — bare calls
get the declaration default `LR_CRITICAL`;
flags `Actor.h:44–47` LR_CRITICAL 1 / LR_DAMAGELUCK 2 / LR_NEGATIVE 4):
`luck = (signed)IE_LUCK`, `+= (signed)IE_DAMAGELUCK` under LR_DAMAGELUCK,
`−= opponent IE_LUCK` when an opponent pointer is passed (the damage calls
pass none; sneak attack `:9712`/`:9743` does), negated under LR_NEGATIVE;
`dice < 1 || size < 1` short-circuits to `add + luck > 1 ? add + luck : 1`
**without consuming any RNG** (`:10960–10962`); per die: `raw = RAND(1,size)`
(inclusive), misses++ if `raw == 1`, hits++ if `raw == size` — both counted
**before** luck (`:10892–10897`) — then `roll = clamp(raw + luck, 1, size)`
(clamped **per die**, `:10898–10903`) and `result += roll`; LR_CRITICAL early-outs
(`:10983–10984`) then fire: `dice == misses → 1`, `dice == hits → size*dice` (the
natural extremes beat any luck), and the **overbearing-luck hack**
`:10912–10917`: `if (critical && result + add >= size*dice) return
size*dice − 1` — luck can never fake a natural 20 (raw 15 + luck 10 scores
19, not 20). Both damage calls pass `LR_DAMAGELUCK` **only**, so damage
dice never get the critical forcing. Saving throws do **not** use
LuckyRoll: they roll a raw d20 and add `GetStat(IE_LUCK)` afterwards
(`:3238`/`:3288`, `mechanics/combat/saving-throws.md`).

The engine ports it as `Actor.luckyRoll` (`core/Scriptable/Actor.js`, from
`Actor.cpp:10940–10993`), reading luck through `getSafeStat`. Unless another file is named,
the spans below are that same `Actor.cpp`. Ported call sites:
the hit d20 `LuckyRoll(1, ATTACK_ROLL_DICE_SIDES, 0, LR_CRITICAL)`
(`:7570`) — `ATTACK_ROLL_DICE_SIDES` = 20 comes from
`gamedata->GetMiscRule` (`:7395`; `GameData.cpp:999–1004` reads
`miscrule.2da` col VALUE, the GemRB-bundled table's line 9), hardcoded
with cite mirroring the `ITEM_CASTERLEVEL` precedent — and since the hit
chain tests the returned value for natural 20/1, the overbearing hack
makes a luck-boosted 20 an ordinary hit; both damage rolls — normal
`:7557` and the MC_LARGE alternative `:7555` — are
`LuckyRoll(dice, sides, bonus, LR_DAMAGELUCK)` with **no opponent**
(replacing `roll()` + `max(1,…)` floor: the short-circuit already
guarantees ≥ 1, so the floor never fired and its removal is inert at
luck 0; the nine 0d6 drow weapons land in the dice<1 branch, zero RNG
consumed). LR_NEGATIVE's consumers — the attack initiative roll (`:7462`), the
dispel (`FXOpcodes.cpp:4929`), Maze duration (`FXOpcodes.cpp:6102`) and trap-lay counter-luck
(`FXOpcodes.cpp:7120`) checks — have engine callers in `Actor.js` and `plugins/FXOpcodes/handlers.js`. Bare `LuckyRoll(...)` calls take the declaration-default
LR_CRITICAL: mirror-image (`:4349`), concealment (`:7514`) and the
trap-fail spell roll (`FXOpcodes.cpp:7134`); explicit flags-0: the bash
lock (`Highlightable.cpp:149`) and dstable skill (`FXOpcodes.cpp:4891`),
and the engine keeps the declaration default. Deviation: upstream's `assert(this != opponent)` (`:10868`) is omitted. Upstream still rolls damage before the hit check
(`Actor.cpp:7588–7598` precedes `:7602+`) — deviation 15 below applies.

**Where luck comes from — `ResolveStatBonus` and `fatigmod.2da`.** `IE_LUCK`
is not only an opcode destination: every `RefreshPCStats` pass adds
`ResolveStatBonus(this, "luck")` to it (`Actor.cpp:3219`). That routine
(`Interface.cpp:4175–4210`) reads a _master_ table whose row names are
sub-table names and whose three columns are the stat to read (column 0), the
sub-table's check column (column 1) and the column to read back (column 2). A
check column of −1 matches the sub-table by **row name** against the actor's
safe stat (`:4199–4201`); any other value goes through `FindTableValue`
(`:4202–4204`); `flags & 1` keeps the caller's value instead of re-reading the
actor (`:4192–4194`); a missing master table answers 0, a missing sub-table is
skipped per row. The same routine reads `dstable` for the trap-fail skill roll
(`FXOpcodes.cpp:4891`).
A negative result is fatigue: it adds the `FATIGUE` portrait icon and, when the
pass is the `updated` one, staggers a complaint with
`Roll(3, round_size, 0) * 5` (`Actor.cpp:3221–3226`); a non-negative one clears
the icon unless a `DisplayPortraitIcon(FATIGUE)` effect holds it, and resets the
delay to 0 (`:3227–3233`). The delay then ticks down once per pass and speaks
`Verbal::Tired` when it reaches zero (`:3235–3240`). The constitution term just
above it is a subtract-then-floor at zero, not a clamp
(`:3206–3217`).
[The luck file](../../test/characters/stat-modifiers.luck.test.js) pins the
table protocol itself with a `fatigmod`-shaped fixture: the two-row sum, the
row-name versus check-column match, the `flags & 1` bypass and the two missing
table cases.

Disc ground truth: no demo CRE boots with a nonzero HELD/CASTERHOLD or any
STATE_STILL/SLEEP bit (the retired sim's `area-boot-real-disc.test.js` — actors boot mobile
and awake), so auto-hits are proven by synthetic state tables in
the retired sim's `combat.test.js`: a nat-1 swing (threshold also failing) lands on
STATE_SLEEP, STATE_FROZEN (STILL subset), HELD and CASTERHOLD targets, and
still misses an awake one.

## Sleep-on-fists: lethal stunning damage → State:Helpless #39 (round 54)

Inside `Actor::Damage` (Actor.cpp:4334), right after the LastHitter write and
before the damage caps, a chunk of code turns a _killing_ stunning blow into
sleep (:4476–4492): if `BaseStats[IE_HITPOINTS] <= (ieDword)damage`
(**unsigned** — any negative damage, i.e. a heal, passes the guard too) and
`Modified[IE_MINHITPOINTS] <= 0` (`IE_MINHITPOINTS` = 83, `ie_stats.h:307`)
and `damagetype & DAMAGE_STUNNING` (0x800, `damages.h:26` — the melee path
already lands there: `convertDamageType` maps weapon header damageType 5 →
0x800), then with `below1hp = damage − HP + 1`:

- If the queue already holds a live `State:Helpless` record
  (`fx_sleep_ref` = op 39, Actor.cpp:221), its `Duration += below1hp × 15` —
  **seconds** upstream, and the engine adds the same value;
- otherwise `CreateEffect(op 39, p1=0, p2=0, FX_DURATION_INSTANT_LIMITED)`
  with `Duration = 2 × roundSec + below1hp × 15` seconds and
  `core->ApplyEffect` (the global next-tick queue);
- finally `damage = Modified[IE_HITPOINTS] − 1` — the blow is clamped so the
  target survives at exactly 1 HP.

**Port deviation (rule 25; FISTDEATH-1).** Undead die of the blow, and so do elves under the third edition and all who are immune to
opcode 39. Upstream leaves them awake at 1 HP, and no fist could ever kill them. The original engine of Icewind Dale II has these
exceptions in its damage effect.

The dedupe is `HasEffectWithParamPair` → `HasOpcodeWithParamPair`
(EffectQueue.cpp:1799–1823): MATCH_OPCODE + **MATCH_LIVE_FX** (the
`fx_live[MAX_TIMING_MODE]` table, :1302–1307 — `JUST_EXPIRED` tombstones are
_not_ live, unlike poison's `CountEffects` which counts them) + exact
MATCH_PARAM2 + **"0 is always accepted as the first parameter"** — so
`(39, 0, 0)` matches any stored p1 whose p2 is 0 among live records.

The opcode itself, `State:Helpless` 0x27 (`unhardcoded/bg2/effects.ids:41`),
is `fx_set_unconscious_state` (FXOpcodes.cpp:2215–2254): sets
STATE_SLEEP (0x1, `ie_stats.h:86`) | STATE_HELPLESS (0x20, :92) every pass —
INSTANT_PERMANENT records write it to **Base** (:2225), everything else to
Modified (:2227) — and returns FX_PERMANENT, so the re-assertion law lifts
the bits when the duration expires. On BG2 the handler also always adds
SS_NOAWAKE + EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE (:2228–2230, because
`HAS_EE_EFFECTS` is false) and the engine's `fxSetUnconscious` (`plugins/FXOpcodes/handlers.js`) sets both, together with the sleep stance swap, the stand-up effect and the PI_SLEEP portrait icon. The IWD2 `RULES_3ED` elven/dwarven sleep immunity (`:2211–2215`) is dead on
BG2; the SS_PRONE limb (`:2232–2234`) fires only when the effect's `Special`
field (upstream `IsVariable`) is non-zero, and the SS_BLOODRAGE early-out
(`:2207–2209`) is unconditional upstream, so the port keeps it.

The engine ports the limb in `Actor.damage` (`core/Scriptable/Actor.js`, upstream `Actor.cpp:4499–4514`) on `BaseStats` and `Modified`, and applies a new record through `services.applyEffect` (`core->ApplyEffect`).

Disc ground truth: the demo disc ships **no** stun-damage weapon header and
**no** op-39 record anywhere in its loose content (`blun17`, the only loose
weapon, has damageType 2 — bludgeoning; the vampreg rings carry no headers;
the KEY indexes no ITM/SPL/EFF, round 53 census), so the limb is proven
synthetically in the retired sim's `sleep-on-fists.test.js` (incl. the unsigned-heal quirk: a
negative _stunning_ damage value passes the guard and lands the target at 1
HP asleep) and the negative census by the retired sim's `sleep-on-fists-real-disc.test.js`.

## Fatigue — the clock, the CON term and the complaint

`IE_FATIGUE` (30, `ie_stats.h:250`) is written by four things only: effect records
(`FXOpcodes.cpp:3439–3441`), the CRE importer, the script `Rest`/`RestNoSpells`
pair (`GameScript/Actions.cpp:5571–5580`, `:5583–5591` — `RemoveAllEffects(fx_fatigue_ref)`
then `SetBase(IE_FATIGUE, 0)`) and `Actor::UpdateFatigue`
(`Actor.cpp:3184–3240`), which `RefreshPCStats` calls for every party member at
`Actor.cpp:3122` — just before the difficulty and intoxication luck terms land
(`:3124–3125`). A plain `RestParty` does **not** zero the stat; the `Rest()`
action is what does.
**There is no fatigue-level table and no forced-rest threshold in GemRB**: the
level is an ordinary additive stat, and everything IESDP says about "fatigued at
level N" is enforced — where it is enforced at all — by scripts, not by the
engine. In file order:

1. **Gates** (`:3188–3190`) — `!InParty`, `!GameTime`, a missing `GameControl`,
   `GameControl->InDialog()` or `core->InCutSceneMode()` return before any
   timer is stamped, so a conversation or a cutscene freezes fatigue accrual.
2. **The rest estimate** (`:3193–3196`) — the first pass after a load has no
   `Timers.lastRested`, so it is approximated from the current level:
   `lastRested = GameTime − 2·hour_size·(2·GetBase(IE_FATIGUE) + 1)`, an
   unsigned subtraction (a low clock wraps), and the pass is marked `updated`.
   With BG2's `hour_size` 300 a fresh character (fatigue 0) is treated as two
   hours rested; each fatigue level adds four more hours of assumed travel.
3. **The four-hour tick** (`:3197–3202`) — only when `lastRested` _and_
   `lastFatigueCheck` are both set: `FatigueDiff = (now − lastRested)/(4·hour_size)
− (lastFatigueCheck − lastRested)/(4·hour_size)`, integer division in
   `tick_t` before the low 32 bits are kept, applied with
   `NewBase(IE_FATIGUE, diff, MOD_ADDITIVE)` only when non-zero. Three hours
   therefore accrue nothing and eight accrue two; a second pass over the same
   span adds nothing because both quotients moved together.
4. **The check stamp** (`:3204`) — `lastFatigueCheck = GameTime` unconditionally
   after the gates, whether or not anything accrued.
5. **The Constitution term** (`:3206–3217`) — skipped entirely on
   `AREA_OVERRIDE` (pst stores TNO's regeneration there):
   `bonus = GetConstitutionBonus(STAT_CON_FATIGUE, Modified[IE_CON])` with
   `STAT_CON_FATIGUE` = 4 (`Interface.h:210`), then
   `Modified[IE_FATIGUE] = (fatigue >= bonus) ? fatigue − bonus : 0`. It is a
   **subtract-then-floor**, not a clamp to the bonus: a fatigue of 1 with a
   bonus of 2 reads 0, and a bonus of 0 leaves the level untouched. The column
   is the fifth column of `hpconbon.2da` (`Interface.cpp:83, 112`; the columns
   are `OTHER, WARRIOR, MIN_ROLL, REGENERATION_RATE, FATIGUE_BONUS`, `:4002`),
   so the bonus is a **shipped row, not a formula**: on BG2:EE a CON of 1
   reads −3, 6 reads −1, 7–14 read 0, 15/16 read +1, 17/18 +2, 19/20 +3 — and
   CON 25 reads **0**, because the table's last row is blank, so the best
   Constitution in the game gets no fatigue help at all. A _negative_ bonus is
   not a floor: it is subtracted too, so a CON-1 character gains a fatigue
   level every four hours of the same travel that costs a CON-18 one nothing.
   IWD2 has no such table: `GetConstitutionBonus` answers `CON/2 − 5` for every
   column except `STAT_CON_HP_REGEN` (= 3, always 0) under `RULES_3ED`
   (`Interface.cpp:3996–4001`), and the port dispatches the same way
   (`GameData.js` `getConstitutionBonus`).
6. **Luck** (`:3209–3223`) — `ResolveStatBonus(this, "luck")` is added to
   `IE_LUCK`. Upstream's `Modified` holds `stat_t` (unsigned), so a negative
   _fatigmod_ row lands as a wrapped dword — 4294967293 for −3 — while the port
   keeps the JS negative and every reader compares it signed, the same value in
   every comparison. A negative result adds the `FATIGUE` portrait icon and, on
   an `updated` pass
   only, re-staggers the complaint to `Roll(3, round_size, 0) · 5` seconds; a
   non-negative one clears the icon unless a `DisplayPortraitIcon(FATIGUE)`
   effect holds it, and zeroes the delay.
7. **The complaint** (`Actor.cpp:3235–3240`) — the delay ticks down once per pass and
   `VerbalConstant(Tired, GetVBData("SPECIAL_COUNT"))` speaks on the pass it
   reaches zero. Because the stagger and the countdown run in the same pass, a
   5-second delay is 4 by the time the call returns.

A scripted clock jump is free: the `DayNight` action calls
`AdvanceTime(delta, false)` (`GameScript/Actions.cpp:5533–5540`), and
`Game::AdvanceTime` then shifts both `lastRested` and `lastFatigueCheck` by the
same amount "so they think no time has passed" (`Game.cpp:1492–1498`). Rested
time therefore never manufactures fatigue, and a harness can move the clock
under a test without touching the level.

The port is `Actor.updateFatigue` (`core/Scriptable/Actor.js`) and matches arm
for arm; [the fatigue file](../../test/characters/stat-modifiers.fatigue.test.js)
pins the gates, the estimate (`95 800` at clock 100 000, fatigue 3), the
four-hour quotient with its no-double-count property, the subtract-then-floor,
and the `Roll(3, 90) · 5` → 14 countdown, each against a literal vector. The
shipped table is pinned by the `hpconbon` case in
[the real-data file](../../test/characters/stat-modifiers.bg2ee.test.js):
the twelve CON vectors above, the `-9999` column sentinel and the IWD2
formula's four values.

## GetDefense, decoded — invisibility, DEX→AC and the deflection bucket (round 56)

`Actor::GetDefense(headerDamageType, wflags, attacker)` (`Actor.cpp:7259–7358`)
is the defense term of the hit check (`d20 + defense > thac0`, round-45
ReverseToHit form). Round 43 ported only the damage-type switch; this round
the whole body, in file order:

1. **Damage-type mod** (`:7263–7283`) — `ConvertDamageType(headerDamageType)`
   (`Actor.cpp:4767–4820`) first, then that type's `IE_AC…MOD` is added to a
   signed `int`, so a stored negative lowers the defense (the stat itself is a
   `stat_t`/ieDword, which `SetStat` keeps unsigned). The argument is the
   extended-header index, not a damage bit, and the fold is not the identity:
   0, 2 and everything unlisted are crushing; 1 piercing; 3 slashing; 4 missile
   (piercing-missile under `RULES_3ED`); 5 stunning, which has **no** AC stat at
   all; 6 piercing only when crushing resistance exceeds piercing; 7 slashing
   unless slashing resistance exceeds piercing; 8 slashing only when crushing
   resistance exceeds slashing; 9 crushing-missile, whose missile stat is read
   only under `RULES_3ED` (`:7276–7279`) — so on BG2 a 9 adds nothing and a 5
   adds nothing.
2. **Weapon-style AC block** (`:7286–7303`) — ported in `Actor.getDefense` and
   live on BG2:EE, behind three gates: not dual-wielding (`:7287`), a melee main
   weapon (`:7288–7290`) and the state of the shield hand. An empty shield hand
   adds the `WS::SingleWeapon` row's `WSB::ACBase` column for
   `GetStars(IE_PROFICIENCYSINGLEWEAPON)` stars (`:7293–7296`; single-weapon
   style applies to **all** AC); a shield in hand plus a missile
   damage type reads the `WS::SwordAndShield`/`WSB::ACMissile` columns instead
   (`:7297–7300`) — missiles only, and only for the _converted_ `DAMAGE_MISSILE`,
   which neither 3rd-ed missile bit converts to. "In hand" is
   `Inventory::GetUsedWeapon(true)` (`Inventory.cpp:1575–1613`), not the slot:
   a magic-slot item is returned before the shield slot (`:1579–1584`), the fist
   is never returned for that hand (`:1594–1595`), and dual-wielding is the
   shield item's _type_, not the slot being filled — the magic/fist slot
   short-circuits to "not dual" first (`Actor.cpp:6403–6426`), then
   `CheckItemType(itm, SLOT_WEAPON)` decides (`:6422`). `GetStars` masks
   `PROFS_MASK 0x07` and caps at `STYLE_STAR_MAX 3` (`Actor.cpp:6892–6897`,
   `Actor.h:177,222`); the rows come from `stylbonu.2da` (`GameData.cpp:858–875`,
   row `"<STYLE>-<stars>"`, columns `AC_BASE`/`AC_MISSILE`), which BG2:EE ships
   with 13 rows: `SINGLEWEAPON-1/-2` AC_BASE **−1/−2**, `SWORDANDSHIELD-1/-2`
   AC_MISSILE **−2/−4**, and no `-3` row at all — so a capped 3-star reads the
   2DA default 0. A style "bonus" is a negative delta here (AD&D convention:
   lower AC is better), i.e. a smaller reverse-form defense. Players train the
   stars at level-up (the round-50 "dead" verdict only found that no shipped CRE
   carries them). The table read is a service seam whose default is
   `GameData::GetWeaponStyleBonus` through the actor's own `gameData`, so a
   harness that builds an actor without the key still reads the shipped cells
   (ACSEAM-1, fixed 2026-12-14) — the four sibling seams it replaced already
   fell back to the actor's own law. See
   [equipment effects](../items/equipment-effects.md).
3. **ArmorClass total** (`:7265–7278`), gated on the `ReverseToHit` game flag
   which is **true on BG2** (`Actor.cpp:1676`), so this is the live branch:
   a plain swing adds `AC.GetTotal()`; a `WEAPON_BYPASS` swing
   (`wflags & 0x10000`) adds `AC.GetTotal() − AC.GetDeflectionBonus()` — under
   this arm the bypass **drops the deflection bucket** and keeps armor and
   shield, which BG2 leaves at 0 (only the IWD opcodes set them,
   `IWDOpcodes.cpp:387/393`), so a +X deflection still makes a +X "bypass" hit
   harder (and a negative deflection _helps_ it). "Ignore armor and shields but
   not deflection" is the _other_ arm, the non-`ReverseToHit` one at
   `:7269–7271`. The wflags bit is copied verbatim from the ITM extended
   header's `RechargeFlags` (`Inventory.cpp:1548`, `IE_ITEM_BYPASS` = 0x10000,
   `Item.h:62`); the demo KEY indexes zero ITM files, so no bypass weapon exists
   on disc and the arm is synthetic-record proven. The engine keeps upstream's
   `ArmorClass` buckets (`core/Scriptable/CombatInfo.js`); the deflection bonus
   is recorded by opcode 0 with `Parameter2 == 16` (`FXOpcodes.cpp:1012–1025`):
   a timed record takes `SetDeflectionBonus(p1 − GetNatural())` at `:1021` when
   `GetTotal() > p1` (`:1018`), **replace** semantics (`CombatInfo.cpp:51–53`),
   while the permanent arm caps the natural AC (`:1006–1009`).
4. **No attacker → return** (`:7280`) — `TouchAttack` (`:11853–11897`) passes
   its caster (`GetDefense(0, WEAPON_BYPASS, caster)` at `:11888`), so the early
   return is only reached by callers with no attacker to test. That check is
   the spell-form to-hit roll: it needs `PEF_TOUCH` (`Projectile.h:91`) and a
   resolvable caster (`:11855–11862`), rolls `ATTACK_ROLL_DICE_SIDES`
   (`:11864–11865`), a 1 fails outright (`:11866–11868`), the top
   `IE_CRITICALHITBONUS`-widened band is a critical success unless the target
   carries `STATE_CRIT_PROT` (`:11870–11874`), the projectile's `form` picks the
   to-hit class — melee, even forms ranged, everything else fist
   (`:11876–11884`) — and the comparison then uses the **bypass** defense, so
   deflection still counts while armor and shield do not (`:11888–11894`).
5. **Invisible attacker** (`:7282–7294`): if `attacker->IsInvisibleTo(this, 3)`
   then the BG2 limb (`!third`) subtracts `AC.GetDexterityBonus()` from the
   defense — the victim loses its Dexterity AC — **only** when
   `wflags & WEAPON_MELEE` and
   `attacker->GetStat(IE_BACKSTABDAMAGEMULTIPLIER 56) > 1` (the whole condition
   is `:7290`; the subtraction is `:7291`). The read is raw **unsigned**: a
   drained −2 is stored as 4294967294 by `Actor::SetStat` and passes — quirk
   kept. The multiplier is normally seeded by `CreateDerivedStatsBG`
   (`Actor.cpp:10542–10605`): a thief's level indexes row 0 of `backstab.2da`
   (`QueryFieldUnsigned(0, min(level, GetColumnCount()))` at `:10584–10585`,
   cap at `:10589`, `(level + 7) / 4` fallback at `:10587`), a swashbuckler is
   pinned to 1 (`:10575`) and the result lands in `BaseStats` at `:10605`.
   [progression](progression.md#xp-awards-and-level-up) owns that seeding law
   and pins it; here only the consumer matters. BG2:EE ships that table (5 rows; `THIEF` = 1,2,2,2,2,3,…), so a
   2nd-level thief already has 2 and the invisible-attacker limb is live rather
   than synthetic. Op 263 BackstabModifier is the dedicated effect
   (`FXOpcodes.cpp:7295–7306`: `STAT_MOD(IE_BACKSTABDAMAGEMULTIPLIER)` →
   `NewStat(56, p1, p2)`, `EffectQueue.h:101`, returns FX_APPLIED); upstream
   rewrites its timing INSTANT_PERMANENT → INSTANT_PERMANENT_AFTER_BONUSES
   ("this is how it is done in the original engine, i don't know why",
   `:7265–7266`) — the engine's `fxBackstab` ports the rewrite, and the demo
   disc's loose content carries no op-263 record, so only the handler proves it.
6. **Invisible target** (`:7296–7299`): `!third` → `defense += 4`. A lower
   armour class is the better one, so upstream makes the invisible _easier_ to
   hit. Port deviation (rule 25; INVISAC-1): the port takes 4 off, because the
   game's own text says attacks on them "suffer a -4 penalty" (strings 4736 and
   32428). The `third` limbs (the `IE_UNCANNY_DODGE & 0x100` gate at
   `:7284–7288`, and the `!third` guard here) are dead on BG2 because
   `RULES_3ED` is off. The `pstflags` tail (`:7301–7317`) is PST-only.

`stat-modifiers.defense.test.js` pins this list — the four-gate style row
against the shipped `stylbonu` cells, every header-index fold, both bypass arms
on a real `ArmorClass` and the unsigned backstab gate — and
`stat-modifiers.invisible.test.js` pins the three `IsInvisibleTo` bits, while
`stat-modifiers.wiring.test.js` runs the shield-hand gate through a real
`Inventory` (empty hand, shield, a weapon in the shield hand, and the magic-slot
override) and drives `TouchAttack` end to end with a literal roll.

`Actor::IsInvisibleTo(checker, flags)` (`Actor.cpp:11556–11586`):
`IE_SEEINVISIBLE 81` on an **actor** checker sees through it (`:11574–11579`;
the `Scriptable::As<Actor>` cast at `:11576` means a non-actor checker is
ignored); `flags & 1` → `IE_STATE_ID & STATE_INVISIBLE 0x10` (`:11581`; BG2's
CFGCache is the plain bit, `Actor.cpp:1673`), `flags & 2` →
`STATE_INVIS2 0x00400000` (`:11582`, `ie_stats.h:116`), `flags & 4` →
`SS_SANCTUARY` (`:11509`, `opcode_params.h:97`). Both GetDefense callers pass
flags=3, so sanctuary alone never answers them, and the engine's
`Actor.isInvisibleTo` keeps all three bits. The underground-ankheg WALK-stance
two-piece-body limb (`:11495–11498`) is ported too.

**DEX→AC**: `Actor::GetDexterityAC()` (`Actor.cpp:2368–2372`) is the BG2
one-liner `core->GetDexterityBonus(STAT_DEX_AC 2, GetStat(IE_DEX))`
(`Interface.h:215`). `Interface::GetDexterityBonus` (`Interface.cpp:3980–3991`)
short-circuits to `value / 2 − 5` under `RULES_3ED`, returns `−9999` for a
column outside 0–2, and otherwise reads `dexmod[column*(max+1)+value]` with
**no** clamp on `value` — the index is bounded only because a stored DEX is
capped upward at `maximum_values[IE_DEX]` when it is written. `dexmod.2da` is
read at interface init (`Interface.cpp:123`, three columns); BG2:EE ships it as
26 rows `"0".."25"` × `"REACTION","MISSILE","AC"`. The AC column (col 2) is
`5,5,4,3,2,1` (dex 0–5), `0` (6–14), then `−1,−2,−3,−4,−4,−4,−5,−5,−5,−6,−6`
(dex 15–25) — so low DEX is a genuine AC _penalty_ (helps the attacker) and
high DEX a bonus; `stat-modifiers.bg2ee.test.js` pins those cells against the
shipped file (the demo disc and `gemrb/tests/minimal` carry only a two-line
`RESREF` stub, so the retired sim's `dexmod-real-disc.test.js` was reading
BG2:EE's numbers under a demo-disc label). Upstream stores the row in
`ArmorClass::dexterityBonus` (`Actor.cpp:2809`, the wisdom twin at `:2806` is
dead — `GetWisdomAC` `:2397` returns 0 off-third-ed), a term of the total
(`CombatInfo.cpp:89`), refreshed every pass after the effect stack (the reset at
`:2683` clears it). The engine stores it the same way: `Actor.refreshEffects`
calls `AC.SetDexterityBonus(getDexterityAC())`.

## Weapon damage and sneak-attack inputs

`ModifyWeaponDamage` reads the stored backstab multiplier and experience level
as signed integers. IWD2 requires a multiplier above zero, and classic rules
require a multiplier above one. The EE-style fallback rolls `trunc(level / 4) + 1`
d6. The unsigned defense check above still follows its own stat read
(`Actor.cpp:7329–7332,9691–9733`).

IWD2 sneak attacks use a leading star to suppress the special strike branch.
Resetting a used payload leaves an empty reference, which allows the branch
on the next eligible attack. There is no payload spell to load in that case,
and Crippling Strike still applies if the attacker has the feat
(`Actor.cpp:9810–9839`, `ie_types.h:192–196`, `Interface.cpp:3646–3651`,
`GameData.cpp:181–183`).

A backstab spell of `*`, the default (`Actor.h:520`), also means none. Upstream (`Actor.cpp:9722`) tests only
for an empty name, so it would look the star up as a spell; the port tests for both (BACKSTAB-STAR-1).

## RefreshEffects tail limbs

`Actor::RefreshEffects` (`Actor.cpp:2743–2898`) runs these limbs after the effect
queue has rebuilt `Modified`. The engine ports them in order in `Actor.refreshEffects`
(`core/Scriptable/Actor.js`):

- **Charm-break** (`Actor.cpp:2783–2804`): for each `attackedby` trigger, the attacker
  is looked up by global ID. A plain charm (`EA_CHARMED` hurt by an attacker at or
  below `GOODCUTOFF`, or `EA_CHARMEDPC` hurt at or above `EVILCUTOFF`) reverts the EA
  and removes the charm effect with parameter 1, else its no-message twin 1001.
- **Wisdom and Dexterity AC** (`Actor.cpp:2806–2809`) through the actor's own
  `getWisdomAC` / `getDexterityAC`.
- **checkHP delayed-HP hack** (`Actor.cpp:2825–2841`): `pcf_maxhitpoint`
  (`Actor.cpp:1179–1185`) arms `Timers.checkHP`. On a later tick the current HP is
  re-asserted to the base HP through `pcf_hitpoint`, plus `Timers.lastConBonus` while
  `RealTime < 1000` (fresh out of character generation), unless the actor is dead.
- **Haste APR** after every other modifier, then the **post-change functions**
  (`Actor.cpp:2863–2869`): `dispatchPCFs` fires every registered PCF on the first
  refresh and afterwards only for stats whose value changed. The PCF table lives in
  `Actor.js` (`pcf_maxhitpoint`, `pcf_xp`, `pcf_gold`, `pcf_reputation`, `pcf_morale`,
  `pcf_morale_break`, …).
- **Morale is an `ieDword` on both sides of every comparison** (`Actor.cpp:829–870`). `pcf_morale`
  panics when the modified morale is at or below `IE_MORALEBREAK`, recovers only when
  `Modified[IE_MORALE] - diff` — an unsigned subtraction — is still `<=` the break value, and clamps
  the base above 20; `pcf_morale_break` funnels its own change through the same function as
  `pcf_morale(actor, 0, newValue - oldValue)`. Written as a JS number the recovery test goes negative
  for a rise from below zero and "recovers" a panic upstream keeps (`MOR30-1`), and the per-frame
  recovery reads the stored base **signed** (`int morale = (signed) BaseStats[IE_MORALE]`,
  `Actor.cpp:3074`), so a stored −1 takes the low arm and gains `1 + intoxMorale` (`MOR30-2`).
  `MoraleSet`'s PST hook is the same law one level up: `GetBase(IE_MORALE) - oldMorale` is two
  `ieDword`s, so the delta wraps and reaches `Game.CheckKarachUpgrade` as an `unsigned long`
  (`Actions.cpp:3043`, `ScriptEngine.h:139–148`; PST only, `MOR30-3`). Pins:
  `r2125-round33c-morale-pins.test.js`.
- **Sanctuary overlays** (`Actor.cpp:2879–2880`): when modified `IE_SANCTUARY` differs
  from the base, `pcf_sanctuary` (`Actor.cpp:1369–1384`) toggles the changed overlay
  bits.
- **Portrait-icon diff** (`Actor.cpp:2893–2897`) raises the portrait event flag.

Tests: `actor-refresh.test.js`, `actor-pcfs.test.js`, `r1566-actor-refreshhp.test.js`
and `batch215-morale.test.js`. The sim-era deviation list and per-round port notes
for these limbs are [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/stat-modifiers-sim-notes.md).

## Second-edition combat checks for the BG2:EE draft

The [chapter review](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/bg2ee/README.md) includes worked examples. These distinctions affect how a fixture should be constructed.

- At Strength 18, add the exceptional adjustment to the ordinary row. Other scores skip the extension (`core/Interface.cpp:3953–3969`).
- Weapon specialization contributes damage and speed through columns 1 and 2 of WSPECIAL (`core/Scriptable/Actor.cpp:7058–7063`). With both headers available, the second-edition hand index is the parity of attacks per round minus attacks remaining. The last-swing-only offhand branch belongs to third edition (`core/Scriptable/Actor.cpp:7468–7478`).
- For eligible hostile sources, add the signed difficulty adjustment truncated toward zero (`core/Scriptable/Actor.cpp:4395–4403`). For ordinary percentage resistance, subtract the truncated resisted amount (`core/Scriptable/Actor.cpp:7896–7904`). Starting at 5, a −25% difficulty adjustment alone leaves 4 and 50% resistance alone leaves 3.

## Hit points of a low constitution

`initStatsOnLoad` adds the bonus for each level to the hit points of the file (`Actor.cpp:6239`), and `refreshHP` to the maximum at every
refresh (`:2991`). Port deviations (rule 25; CONHP-1):

- Upstream adds the bonus once more at the first tick of the game's clock (`:2835`), for heroes fresh from their creation. The port does so for
  heroes alone: whoever the first area has was given it when it was loaded, and a penalty counted twice can kill.
- The guard that leaves a hit point for each level (`:6208`) compares without a sign upstream, and so misses who falls below zero. It spares them in
  the port, if they were alive. `41PRISO1` to `41PRISO6`, the prisoners of the ice temple, have one hit point and eight levels at −1.
- `refreshHP` takes the bonus without that guard, or the hit points that a wounded weakling has left would change it at every refresh.
- Loading and saving (`CREImporter.cpp:2040`) take the bonus for all levels, while the maximum stops at the last level with a roll and counts both classes of a
  dual class. The port asks one function for all three (`conHitPoints`), so Nalia, whose file has 40 of 40, comes with all her hit points.
