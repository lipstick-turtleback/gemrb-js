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
   (`FXOpcodes.cpp:405–570`). The engine implements this resref-based undo in
   `EffectQueue.removeAllEffectsBySource` (verified r1282); Haste/Slow still
   use the op-based removal described below.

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
`_blobs_/iesdp-master/opcodes/bg2tob.htm`: **STR 44, CHR 6, CON 10, DEX 15, INT 19,
WIS 49**) all share the shape of `fx_strength_modifier`
(`FXOpcodes.cpp:2340–2368`): if `TimingMode == FX_DURATION_INSTANT_PERMANENT`
then `BASE_MOD(stat)` else `STAT_MOD(stat)`, return `FX_PERMANENT`. The macros
(`EffectQueue.h:101/108`) are exactly `NewStat(stat, Parameter1, Parameter2)` /
`NewBase(stat, Parameter1, Parameter2)` — **Parameter2 is the ModifierType**.
Deviations: `Parameter2 == 3` doubles as "roll a spellpower die" for strength
(`GetSpellAbilityDie`, `:2345–2346`) — not ported (BG2 data uses 0/1/2);
`HandleMainStatBonus` (`:892+`) is the RULES_3ED-only highest-bonus-wins rule,
inert for BG2 2ed so omitted; reverse-to-hit (`Actor::IsReverseToHit()`) is
**TRUE on BG2** (`unhardcoded/bg2/gemrb.ini:146` → `Actor.cpp:1673`): the
`HandleBonus` `:876–890` BASE_SUB/STAT_SUB arms and the
`ArmorClass`/`ToHitStats::HandleFxBonus` negations (`CombatInfo.cpp:154/278`)
are the BG2 path — bonus-form payloads (positive = beneficial) enter the
descending AC/save/THAC0 stats negated (round-308 contest, decisions.md; the
earlier "IWD2-only" note here was wrong).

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
7. APR itself is **not** touched here: `RefreshEffects` applies the haste APR
   bonus at the pass tail, after ALL other modifiers re-applied
   (`Actor.cpp:2837–2855`, the two-arg overload starting :2740): guarded by
   `IE_STATE_ID & STATE_HASTED` (:2839) it reads the doubled
   `IE_NUMBEROFATTACKS` (:2840) and adjusts it by the signed `IE_IMPROVEDHASTE`
   rank — improved (1) `apr += apr`; normal (0) `apr += 2 - apr%2` (the "+1"
   in upstream's "// +1, round down" holds only for odd/x.5 APR — a whole APR
   gains +2); weak speed-only (−1) rounds an odd APR up; rank −2 default is a
   no-op — then writes `Modified[IE_NUMBEROFATTACKS]` **directly** (:2854),
   bypassing the max-table clamp, "possibly exceeding the limit of 5"
   (:2837). Port: map.js `refreshActorEffects` calls combat.js
   `applyHasteApr` at its tail (round 51), with the unclamped
   `StatTable.setModifiedRaw` (the Modified-side twin of `seedBase`) for the
   write. Deviation: upstream's `RefreshPCStats` skill effects run above the
   block (:2838) and are unmodelled.

`fx_set_slowed_state` (`FXOpcodes.cpp:2247–2270`): IWD2 FreeAction/Aegis
spell-state immunities → `FX_NOT_APPLIED` (spellStates not ported; we treat
them as absent). If the target is HASTED: base-cure HASTED, remove haste fx +
icon, then **fall through to `return FX_PERMANENT`** (:2270) without applying
Slow — a timed Slow survives because a PERMANENT result only tombstones
`INSTANT_PERMANENT` records (`EffectQueue.cpp:1264–1274`), so it re-applies
next tick onto the now-unhasted target: the deliberate two-pass cancellation.
(Round 234 correction: this branch used to return `FX_NOT_APPLIED` under a
keep-alive deviation; upstream `FX_NOT_APPLIED` always tombstones,
`EffectQueue.cpp:1250–1255` — the survival rides on `FX_PERMANENT`, not on a
declining result staying queued.) Already SLOWED → `FX_NOT_APPLIED`
(tombstoned, never queued). Else `STATE_SET(SLOWED)` +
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
is better. Our hit check keeps the classic THAC0 form (`d20 + defense >
thac0` — strict, see "ReverseToHit and the THAC0/APR import" below), so
every bonus delta arrives **negated** — the same translation law as the
weapon THAC0Bonus.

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

## ReverseToHit and the THAC0/APR import (round 45)

**ReverseToHit.** BG2 sets `ReverseToHit` true (member init `Actor.cpp:122`,
re-read from the game-options GFF `REVERSE_TOHIT` at `:1673`). Under it the
hit check in `PerformAttack` becomes
`success = (roll + rollMod) > (ReverseToHit ? tohit : defense)`
(`:7565–7574`) with `rollMod` = the defender's effective AC (the
`GetDefense` damage-type-modified total, `:7219+`) and `tohit` = the
ToHitStats total. So the comparison is **strict**: a d20 landing exactly on
`threshold − defense` misses. See [attack resolution](../combat/attack-resolution.md#boundary-vectors)
for the tie, one above it and the checks that can override the ordinary comparison.

The threshold's bonus signs: `GetCombatDetails` negates the summed weapon
THAC0 bonus first (`if (ReverseToHit) THAC0Bonus = -THAC0Bonus;` then
`SetWeaponBonus(THAC0Bonus)`, `:6985–6995`), the BG2 `GetToHit` negates the
generic line (`ToHit.SetGenericBonus(-generic); return ToHit.GetTotal()`,
`:7089–7091`), and `ToHitStats::HandleFxBonus` under ReverseToHit stores
`SetBase(base − mod)` / `SetFxBonus(−mod)` (`CombatInfo.cpp`) — i.e. every
bonus enters the summed total **negated** over the raw base.
`ToHitStats::RefreshTotal` sums `base + proficiency + armor + shield +
ability + weapon + generic + fx` (`:317–319`). The base itself is the CRE
byte verbatim — `ToHit.SetBase(BaseStats[IE_TOHIT])` (`Actor.cpp:6739`),
imported `ieByteSigned` (`CREImporter.cpp:1299–1301`). Conclusion: **the CRE
ToHit byte is the THAC0 threshold**; our `thac0` field + negated-bonus
subtractions reproduce the total exactly, and this is what validates the
op-54 port direction above.

**APR doubling.** The CRE attacks-per-round byte @0x53 is not APR: the BG2
importer folds it — `tmpWord = tmpByte * 2; if (tmpWord > 10) tmpWord -= 11;
act->BaseStats[IE_NUMBEROFATTACKS] = (ieByte) tmpWord;`
(`CREImporter.cpp:1302–1305`, signed read, `(ieByte)` truncation: raw 0xFF →
−1 → 254). This doubled encoding is what IE_NUMBEROFATTACKS holds, and
`Actor::InitRound` (`:6814–6849`) turns it into swings per combat round:

- toggle the per-Actor `secondround` flag (`:6817`);
- `attackcount = GetNumberOfAttacks(); if (secondround) attackcount++;
attackcount >>= 1;` (`:6826–6833`) — odd values alternate (S+1)/2 /
  S/2→1 (byte 7 → 3 → 2/1/2/1…), even values swing steadily (byte 3 → 6 →
  3,3,3…), bytes 1–5 are fixed points of the fold (always their own value);
- `if (attackcount < 1 && BaseStats[IE_NUMBEROFATTACKS] != 0) attackcount =
1;` (`:6835–6838`) — the minimum-of-1 floor skips true zero-APR
  creatures, per the upstream comment about the Candlekeep rats. On this
  disc: exactly 4 such CREs (RAT2, MONK, MONKD2, MONKDE), and 352/3155
  (11%) carry bytes >5 where the fold changes behavior; byte 6 never
  occurs.

`GetNumberOfAttacks` returns the doubled value as an unsigned dword.
Classic rules read `IE_NUMBEROFATTACKS` and add a monk bonus when
fists are equipped. Haste modifies the stat during effect refresh
(`Actor.cpp:2837–2855,6689–6714`).

IWD2 starts from base attack progression and compares it with the
signed modified APR. Dual wielding adds two, which is one swing.
Slow disease and contagion each subtract two, and Haste adds two
(`Actor.cpp:6694–6707`).

The first swing multiplies the configured attack-round length by
the initiative factor and narrows the unsigned product before
dividing by ten times the round's attack count. After that, each
swing adds the ordinary round length divided by that attack count
(`Actor.cpp:7455–7486`, `Interface.h:105–107`).

## Damage-type resistances (ops 27–31, 84–89) + `dmginfo.2da`

**Handler shape.** Ops 27/28/29/30/84–89 (`FXOpcodes.cpp:2105–2114`, all
mapped via `makeMainStatModifier` in `sim/spells.js`) are one template:
`if (TimingMode == INSTANT_PERMANENT) BASE_MOD(stat) else STAT_MOD(stat);
return FX_PERMANENT;`. Resistances are **bonus-form percentages consumed
directly** — no sign flip anywhere (unlike the THAC0 stack). `FX_PERMANENT`
from a _timed_ effect does not prevent storing: the effect rides the queue,
is re-applied every `refresh()`, and expires by its duration (idempotency
via the `newStat` reset law). Op 31 `MagicDamageResistance` is the odd one
(`FXOpcodes.cpp:2118–2125`): it **always** writes the Modified stack
(never BaseStats) and returns `FX_APPLIED`.

**Expiry-pass law.** On the tick an effect's prepared `duration <=
gameTime`, `refresh()` marks it `JUST_EXPIRED` **and the handler still runs
that pass** (`EffectQueue.cpp:1212–1216` comment: "add a return here if
0-duration shouldn't work"); the tombstone is swept by `cleanup()` on the
_next_ tick. Tests encode both ticks separately.

**The table is `dmginfo.2da` — not `resists.2da`/`dmgtypes.2da`.** Those two
do not exist in GemRB (verified against the upstream checkout; the earlier
plan note was wrong). `GameScript::Init` loads `dmginfo`
(`Interface.cpp:938–950`) into a dict keyed by the `VALUE` column parsed
base-16 (the hex damage bits of `includes/damages.h`); each row names the
`RESIST_STAT` column that provides the resistance (row name → stat name,
`Interface.cpp:944–946`). Rows with `RESIST_STAT = 0` (STUNNING, SOULEATER,
DISEASE, CHUNKING) provide no resistance. The table is already vendored in
`UNHARDCODED_SHARED`; `sim/dmginfo.js` parses it (`parseDamageInfoTable`)
and loads it lazily once per game (`ensureDmgInfo` → `tableLoader.load
("dmginfo")`, mirroring the `gamedata->LoadTable` call site).

**`ConvertDamageType` (`Actor.cpp:4729–4782`)** collapses an extended-header
damage-type field to a damage bit before anything consumes it: 0/2/default→
CRUSHING, 1→PIERCING, 3→SLASHING, 4→MISSILE, 5→STUNNING, 9→MAGICCOLD; 6/7/8
are mixed bits that **flip to the other bit when the target resists the
primary better** (6: crushing→piercing if resistPIERCING < resistCRUSHING?
no — flip to PIERCING when `resistCRUSH > resistPIERC`; 7: SLASHING flips to
PIERCING when resistSLASH > resistPIERC; 8: CRUSHING flips to SLASHING when
resistCRUSH > resistSLASH). A `dmgInfo` miss reads resistance 0, so misses
never flip. Melee now runs the header type through it before applying AC
modifiers and before damage (`combat.js`, pairing with per-damage-type AC).

**`Actor::HandleDamageTypeMods` (`Actor.cpp:7811–7871`) inside
`damageActor`:**

1. row lookup by damage bit; miss → no reduction (GemRB logs
   "Unhandled damagetype" **per hit** `:7821` — we log once, deviation);
2. `!row.resistStat` → return damage unchanged (`:7825–7826`);
3. `resistance = GetSafeStat(row.resistStat)`;
4. **buggy-data guard**: `if (abs(resistance) > maximum_values[resistStat])
resistance = 0` (`:7857–7861`) — defends against out-of-range values in
   old saves; live `SetStat` clamps make it normally unreachable, so tests
   seed it through the raw `prevStats` array;
5. `resisted = damage * resistance / 100` (integer truncation `:7862`),
   `damage -= resisted`; when the result `<= 0`, `resisted = DR_IMMUNE
(999999)` (`:7867`) — and with `HEAL_ON_100PLUS = 1` (`gemrb.ini:120`)
   the negative damage **heals** the target; the 100 % cap lives in
   `Heal()` (`Actor.cpp:8166`), so heals arriving via `damageActor` are
   uncapped there too (deviation noted in `spells.js`).
6. The COMBAT log prints the **original** damage value (`:7850–7855`).

**Ordering laws inside `Actor::Damage` (verified line by line, ported in
`spells.js damageActor`):** the modType switch runs first, then
`if (damage) ModifyDamage` + combat feedback, then everything gated
`if (damage > 0)`: **`LastHitter` is set only inside that gate
(`:4412`/`:4432`)** — a fully resisted hit leaves `LastHitter` untouched —
while `TRIGGER_TOOKDAMAGE`/`TRIGGER_HITBY` fire **unconditionally** below it
(`:4433–4441`). The HP write is `:4528` (not `:4572`); the zero-exit
`if (damage == 0 && resisted == 0) return` sits **after** triggers and the
HP write at `:4586`. Melee (`combat.js`) no longer writes HP directly:
`damageActor` is the single HP-write path on the damage path, which is what
makes resistances real instead of cosmetic.

### IWD2 physical resistance

The damage soak pass reads base enchantment from the attacking actor's
last-used hand. Enchantment of at least five bypasses Iron Skins, and for
effect-based physical reduction each effect supplies its own threshold.
The signed flat resistance stat still applies after a breach. A negative
stat increases the incoming damage (`Actor.cpp:7694–7720,7753–7756,7789–7802,7840–7854`).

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

The eleven **resistance bytes** (actor block `0x59–0x63`, right after the
five save bytes at `0x54–0x58`) seed `RESISTFIRE 14 … RESISTMISSILE 24`
(`ie_stats.h:234–244`) in the GetActorBG order fire, cold, electric, acid,
magic, magicfire, magiccold, slashing, crushing, piercing, missile
(`CREImporter.cpp:1311–1321`), so `damageActor`'s `HandleDamageTypeMods`
sees real creature numbers. **The whole saves+resists+luck block is read
`ieByteSigned` upstream** (`:1306–1331`) — negative values are real (a
0xCE byte is −50), and the import writes straight into `BaseStats`
**bypassing `ClampStat`**: raw negative bytes stay signed (uint32 wrap +
the `| 0` read law, deviation 1), where a `SetBase` runtime write would
pass through `ClampStat` (`Actor.cpp:2563`; its signed bypass `:2517`
keeps negatives from being maximized either way). Seeding therefore uses
`StatTable.seedBase`, the import-time raw write that also mirrors
upstream's `Modified` sync (normally done by the first `resetStats` pass,
`Actor.cpp:2890+` — we seed both arrays so combat before the first tick
already sees the values). Ground truth on the BG2 demo disc (AR0601):
Fire Mephit carries fire 125 + magic-fire 125, Steam Mephit 100/100,
Air/Mist/Smoke all zero — asserted in `area-boot-real-disc.test.js`.

## The STR ability rows (GetTHAbilityBonus + WeaponDamageBonus, rounds 47–48)

`Actor::GetTHAbilityBonus` (`Actor.cpp:7162–7216`) adds the wielder's ability
bonus to the melee hit roll, gated by the weapon's header flags: only if the
extended-header `RechargeFlags` carry `IE_ITEM_USESTRENGTH` (`Item.h:55`, →
`WEAPON_USESTRENGTH` 32 at `Inventory.cpp:1527`) or `IE_ITEM_USESTRENGTH_HIT`
(`Item.h:58`, EE, → `WEAPON_USESTRENGTH_HIT` 128 at `Inventory.cpp:1529`)
does it call `core->GetStrengthBonus(0 /* TO_HIT */, IE_STR, IE_STREXTRA)`
(`Actor.cpp:7168–7172`). Fists and flag-less weapons take the default branch
and get nothing (`:7203–7205`). Upstream stores the result **negated** for
BG2 (`ToHit.SetAbilityBonus(-(dexbonus + strbonus))`, `:7213`) because the
bonus-form ToHit is _added_ to the roll; in our THAC0-threshold form the
positive table value is **subtracted from the threshold** (`combat.js`).

**Round 48: the DAMAGE row.** `Actor::WeaponDamageBonus` (`Actor.cpp:
7675–7689`, called `damage += WeaponDamageBonus(wi)` at `:9669` inside the
`PerformAttack` damage roll) consults the _same_ table one column over —
`GetStrengthBonus(1 /* DAMAGE */, IE_STR, IE_STREXTRA)` (`:7686`) — under a
**different** header gate: `WEAPON_USESTRENGTH` (32, raw
`IE_ITEM_USESTRENGTH` `Item.h:55`, → `Inventory.cpp:1527`) or EE's
`WEAPON_USESTRENGTH_DMG` (64, raw `IE_ITEM_USESTRENGTH_DMG` `Item.h:57`, →
`Inventory.cpp:1528`) — bits `0x01 | 0x04`, not the hit gate's `0x01 | 0x08`.
So a `USESTRENGTH_HIT`-only weapon hits harder but not deeper, and the raw
flag decides which half of the strength row the disc bought. The result
**adds** to the dice (damage form — no negation like the THAC0 row); the
IWD2-only `third` branch's 150 %-two-handed / 50 %-off-hand multipliers
(`:7679–7684`) are unreachable on BG2. Disc DAMAGE rows: 18→+2, 19→+7,
20→+8; strmodex DAMAGE ex50→+1, ex100→+4 (18/50 → +3, 18/100 → +6).

`GetStrengthBonus` (`Interface.cpp:3955–3970`): `value = Clamp(value, 0,
MaximumAbility)` (`:3959`); if `value == 18 && !RULES_3ED` it adds
`strmodex[column*101 + Clamp(ex,0,100)]` (`:3962–3965`); the return is
`strmod[column*(MaximumAbility+1) + value] + bonus` (`:3967`); column outside
0..3 (to-hit, damage, open doors, weight — `:3958`) returns the −9999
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
(`Interface.cpp:1581`) — `stats.js`'s `buildMaximumValues` already uses it;
`prepareThievingTables`'s old 18 default was wrong for BG2 and now defaults
to 25 too (its tests pass 18 explicitly where the shape is checked).

**Finesse is provably dead on BG2 discs** (worth knowing before anyone ports
the DEX row): the loader XORs `IE_ITEM_USEDEXTERITY` into dagger/shortsword
header flags (`ITMImporter.cpp:301`, item types 0x10/0x13) which feeds
`WEAPON_FINESSE` (`Inventory.cpp:1531`), and the melee branch at
`Actor.cpp:7175–7189` would add `GetDexterityBonus(AC…)` under it — but the
branch requires `HasFeat(Feat::WeaponFinesse)` (`:7176`), and `HasFeat`
(`:10442–10450`) reads `BaseStats[IE_FEATS1 + idx>>5]` (`IE_FEATS1` 131,
`ie_stats.h:394`), which only the **IWD2** CRE block ever writes
(`CREImporter.cpp:1521–1524`). BG2 CREs never carry feats → the DEX row
never fires. (Raw flag bit 16 never appears in disc bytes — only as the
loader XOR; dagger/shortsword headers carry flags {1×30, 3×14, 0×8, 2048×2,
2×1}, 51 items.)

Implementation lives in `sim/ability-bonuses.js` — the single home of
`readAbilityTable`/`strengthBonus`, shared with the thieving open-doors
column (`thieving.js`, `Interface.cpp:3955` column 2); `ensureStrMods` loads
`strmod`/`strmodex` lazily beside `ensureDmgInfo` (miss/no-table yet → no
bonus), and — since round 95 (audit P11) — returns an **awaitable readiness
promise** that `bootArea` awaits, exactly like `ensureDexMods`, so a first
combat tick can no longer read a missing ability row; ignoring the promise
stays legal; `combat.js` reads column 0 through
`abilityRowBonus(..., WEAPON_USESTRENGTH_HIT_FLAGS, STR_TO_HIT)` and column 1
through `(..., WEAPON_USESTRENGTH_DMG_FLAGS, STR_DAMAGE)`. Disc ground truth:
strmod TO_HIT 18→+1, 19/20→+3; strmodex TO_HIT ex50→+0, ex100→+2; strmod
DAMAGE 18→+2, 19→+7; strmodex DAMAGE ex50→+1, ex100→+4; booted AR0702 carries
AMWYVERN/GERETH weapon flags=1 (`IE_ITEM_USESTRENGTH` — even the wyvern's
natural-attack header) and BRELM/STEALGRD flags=3 (`USESTRENGTH|BREAKABLE`
`Item.h:56` — only bit 1 qualifies) — all asserted in
`ability-bonuses-real-disc.test.js`.

## Immobile / sleep auto-hit (round 49)

`Actor::PerformAttack` starts with the critical result. For a
non-critical roll, an immobile or sleeping defender satisfies
the hit check even on a natural one. For a mobile, awake defender,
one fails and other rolls use the strict defense comparison. Later,
the critical-miss threshold can still stop a successful preliminary
hit. An eligible `CriticalMissModifier` contributes its dword to the
signed threshold, which starts at one
(`Actor.cpp:7561–7575,7604–7610`).

**`Actor::Immobile()`** (`:6662–6678`): true when `IE_CASTERHOLD` (slot 70,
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
fumble handling (`Actor.cpp:7512–7542,7577–7583`).

## MC_LARGE_CREATURE alternative damage dice (round 50)

**Where.** `combat.js` damage assembly in `attackRoll`; `area-boot.js`
seeds the CRE flags dword into `STAT.MC_FLAGS` (slot 215, `ie_stats.h:514`)
via `seedBase`, mirroring the raw import read `str->ReadDword(act->BaseStats[IE_MC_FLAGS])`
(`plugins/CREImporter/CREImporter.cpp:829`). The weapon header carries the
alt triplet (`altDiceSides`/`altDiceThrown`/`altDamageBonus`, Item.h, read
in `ITMImporter.cpp`) through `loadWeapon`.

**The law** (`Actor.cpp:7548–7558`): inside the `DiceThrown < 256` weapon
roll, `if (!third && hittingheader->AltDiceSides && target->GetStat(IE_MC_FLAGS) & MC_LARGE_CREATURE)`
the damage dice become `LuckyRoll(AltDiceThrown, AltDiceSides, dmgBon, LR_DAMAGELUCK)`
where `dmgBon = DamageBonus − hittingheader->DamageBonus + hittingheader->AltDamageBonus`
(`:7553`) — **only the weapon's own bonus is exchanged**; everything else
accumulated by `GetCombatDetails` (`:6998–7048`: launcher, enchantment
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
(`Interface.cpp:2250–2265`). This is distinct from `LuckyRoll` below.

**LuckyRoll, decoded** (`Actor.cpp:10866–10919`, decl `Actor.h:1035` — bare calls
get the declaration default `LR_CRITICAL`;
flags `Actor.h:44–47` LR_CRITICAL 1 / LR_DAMAGELUCK 2 / LR_NEGATIVE 4):
`luck = (signed)IE_LUCK`, `+= (signed)IE_DAMAGELUCK` under LR_DAMAGELUCK,
`−= opponent IE_LUCK` when an opponent pointer is passed (the damage calls
pass none; sneak attack `:9638`/`:9743` does), negated under LR_NEGATIVE;
`dice < 1 || size < 1` short-circuits to `add + luck > 1 ? add + luck : 1`
**without consuming any RNG** (`:10886–10888`); per die: `raw = RAND(1,size)`
(inclusive), misses++ if `raw == 1`, hits++ if `raw == size` — both counted
**before** luck (`:10892–10897`) — then `roll = clamp(raw + luck, 1, size)`
(clamped **per die**, `:10898–10903`) and `result += roll`; LR_CRITICAL early-outs
(`:10909–10910`) then fire: `dice == misses → 1`, `dice == hits → size*dice` (the
natural extremes beat any luck), and the **overbearing-luck hack**
`:10912–10917`: `if (critical && result + add >= size*dice) return
size*dice − 1` — luck can never fake a natural 20 (raw 15 + luck 10 scores
19, not 20). Both damage calls pass `LR_DAMAGELUCK` **only**, so damage
dice never get the critical forcing. Saving throws do **not** use
LuckyRoll: they roll a raw d20 and add `GetStat(IE_LUCK)` afterwards
(`:3238`/`:3288`, `mechanics/combat/saving-throws.md`).

Full port landed round 55 (`sim/combat.js` `luckyRoll`, tests
`test/lucky-roll.test.js`), replacing the thieving port's argument-luck
stub (same tail law; `:4721–4723` and bash lock `:149` now get stat/model
luck for real, as upstream always read internally). Ported call sites:
the hit d20 `LuckyRoll(1, ATTACK_ROLL_DICE_SIDES, 0, LR_CRITICAL)`
(`:7530`) — `ATTACK_ROLL_DICE_SIDES` = 20 comes from
`gamedata->GetMiscRule` (`:7355`; `GameData.cpp:995–1000` reads
`miscrule.2da` col VALUE, the GemRB-bundled table's line 9), hardcoded
with cite mirroring the `ITEM_CASTERLEVEL` precedent — and since the hit
chain tests the returned value for natural 20/1, the overbearing hack
makes a luck-boosted 20 an ordinary hit; both damage rolls — normal
`:7557` and the MC_LARGE alternative `:7555` — are
`LuckyRoll(dice, sides, bonus, LR_DAMAGELUCK)` with **no opponent**
(replacing `roll()` + `max(1,…)` floor: the short-circuit already
guarantees ≥ 1, so the floor never fired and its removal is inert at
luck 0; the nine 0d6 drow weapons land in the dice<1 branch, zero RNG
consumed). LR_NEGATIVE's consumers — spell resistance (`:7462`), the FXOpcodes
dispel (`:4902`), Maze duration (`:6075`) and trap-lay counter-luck
(`:7086`) checks — are unported, but the flag is ported since the law
decodes it. Bare `LuckyRoll(...)` calls take the declaration-default
LR_CRITICAL: mirror-image (`:4349`), concealment (`:7514`) and the
trap-fail spell roll (`FXOpcodes.cpp:7100`); explicit flags-0: the bash
lock (`Highlightable.cpp:149`) and dstable skill (`FXOpcodes.cpp:4864`),
and our port defaults to `flags: 0`. Deviations:
`GetSafeStat` returns PrevStats when set (`Actor.cpp:451–459`) — the sim
reads `Modified` directly (it converges every tick); upstream's
`assert(this != opponent)` (`:10868`) is omitted; sim plain-object actor
models without a StatTable carry luck in `.thieving.luck` (`thievingOf`),
which `luckOf` accepts. Upstream still rolls damage before the hit check
(`:7548–7558` precedes `:7561+`) — deviation 15 below applies.

Disc ground truth: no demo CRE boots with a nonzero HELD/CASTERHOLD or any
STATE_STILL/SLEEP bit (`area-boot-real-disc.test.js` — actors boot mobile
and awake), so auto-hits are proven by synthetic state tables in
`combat.test.js`: a nat-1 swing (threshold also failing) lands on
STATE_SLEEP, STATE_FROZEN (STILL subset), HELD and CASTERHOLD targets, and
still misses an awake one.

## Sleep-on-fists: lethal stunning damage → State:Helpless #39 (round 54)

Inside `Actor::Damage` (Actor.cpp:4296), right after the LastHitter write and
before the damage caps, a chunk of code turns a _killing_ stunning blow into
sleep (:4438–4454): if `BaseStats[IE_HITPOINTS] <= (ieDword)damage`
(**unsigned** — any negative damage, i.e. a heal, passes the guard too) and
`Modified[IE_MINHITPOINTS] <= 0` (`IE_MINHITPOINTS` = 83, `ie_stats.h:307`)
and `damagetype & DAMAGE_STUNNING` (0x800, `damages.h:26` — the melee path
already lands there: `convertDamageType` maps weapon header damageType 5 →
0x800), then with `below1hp = damage − HP + 1`:

- If the queue already holds a live `State:Helpless` record
  (`fx_sleep_ref` = op 39, Actor.cpp:221), its `Duration += below1hp × 15` —
  **seconds** upstream (the sim stores ticks, so × tps);
- otherwise `CreateEffect(op 39, p1=0, p2=0, FX_DURATION_INSTANT_LIMITED)`
  with `Duration = 2 × roundSec + below1hp × 15` seconds and
  `core->ApplyEffect` (the global next-tick queue);
- finally `damage = Modified[IE_HITPOINTS] − 1` — the blow is clamped so the
  target survives at exactly 1 HP.

The dedupe is `HasEffectWithParamPair` → `HasOpcodeWithParamPair`
(EffectQueue.cpp:1796–1820): MATCH_OPCODE + **MATCH_LIVE_FX** (the
`fx_live[MAX_TIMING_MODE]` table, :1300–1305 — `JUST_EXPIRED` tombstones are
_not_ live, unlike poison's `CountEffects` which counts them) + exact
MATCH_PARAM2 + **"0 is always accepted as the first parameter"** — so
`(39, 0, 0)` matches any stored p1 whose p2 is 0 among live records.

The opcode itself, `State:Helpless` 0x27 (`unhardcoded/bg2/effects.ids:41`),
is `fx_set_unconscious_state` (FXOpcodes.cpp:2203–2243): sets
STATE_SLEEP (0x1, `ie_stats.h:86`) | STATE_HELPLESS (0x20, :92) every pass —
INSTANT_PERMANENT records write it to **Base** (:2225), everything else to
Modified (:2227) — and returns FX_PERMANENT, so the re-assertion law lifts
the bits when the duration expires. On BG2 the handler also always adds
SS_NOAWAKE + EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE (:2228–2230, because
`HAS_EE_EFFECTS` is false) — but the sim has no wake-on-damage path to
suppress, so there is nothing to model. EE branches dead here on BG2: the
SS_BLOODRAGE early-out (:2205–2207), IWD2 `RULES_3ED` elven/dwarven sleep
immunity (:2210–2213), and the variable-duration SS_PRONE limb
(:2231–2233).

Sim mapping (`spells.js damageActor` + `fxSetUnconsciousState`): `target.hp`
serves both the BaseStats guard and the Modified clamp (HP is off the
StatTable — single pool); the record is pushed onto the owner's queue inline
instead of `core->ApplyEffect` (next `refreshActorEffects` runs it — same
tick, documented deviation); STATE_SLEEP feeds the round-49 auto-hit limb
(immobileTarget), which the expiry test confirms releases when the record
tombstones and is swept.

Disc ground truth: the demo disc ships **no** stun-damage weapon header and
**no** op-39 record anywhere in its loose content (`blun17`, the only loose
weapon, has damageType 2 — bludgeoning; the vampreg rings carry no headers;
the KEY indexes no ITM/SPL/EFF, round 53 census), so the limb is proven
synthetically in `sleep-on-fists.test.js` (incl. the unsigned-heal quirk: a
negative _stunning_ damage value passes the guard and lands the target at 1
HP asleep) and the negative census by `sleep-on-fists-real-disc.test.js`.

## GetDefense, decoded — invisibility, DEX→AC and the deflection bucket (round 56)

`Actor::GetDefense(headerDamageType, wflags, attacker)` (`Actor.cpp:7219–7300`)
is the defense term of the hit check (`d20 + defense > thac0`, round-45
ReverseToHit form). Round 43 ported only the damage-type switch; this round
the whole body, in file order:

1. **Damage-type mod** (`:7223–7243`) — the round-43 `defenseModVsDamageType`
   (op0 p2 bits → ACPIERCINGMOD etc.), unchanged.
2. **Weapon-style AC block** (`:7247–7263`) — **dead on BG2**: it reads
   `IE_PROFICIENCYBASTARDSWORD…`-style star stats that no code ever writes
   (dug dead in the round-50 re-census); the block is documented, not ported.
3. **ArmorClass total** (`:7265–7278`), gated on the `ReverseToHit` game flag
   which is **true on BG2** (`Actor.cpp:1673`), so this is the live branch:
   a plain swing adds `AC.GetTotal()`; a `WEAPON_BYPASS` swing
   (`wflags & 0x10000`) adds `AC.GetTotal() − AC.GetDeflectionBonus()` —
   armor-bypassing strikes ignore armor and shields but **not** deflection,
   the quirk that a +X deflection still shields a +X "bypass" hit (and,
   symmetrically, a negative deflection _helps_ the bypass swing). The wflags
   bit is copied verbatim from the ITM extended header's `RechargeFlags`
   (`Inventory.cpp:1534`, `IE_ITEM_BYPASS` = 0x10000, `Item.h:62`); the demo
   KEY indexes zero ITM files, so no bypass weapon exists on disc and the arm
   is synthetic-record proven. The sim's flat AC slot ≡ `GetTotal()`
   (round-42 deviation); `target.deflectionBonus` is recorded by the timed
   op-0 p2=16 branch (`CombatInfo.cpp:38–44/62–66`:
   `SetDeflectionBonus(p1 − GetNatural())`, **replace** semantics) in
   `spells.js`. The armor/shield/natural buckets are always 0 (their setters
   have no callers outside `CombatInfo.cpp`).
4. **No attacker → return** (`:7280`) — the spell-resist path's call
   (`:11888`, `GetDefense(0, WEAPON_BYPASS, caster)`) still passes one.
5. **Invisible attacker** (`:7282–7294`): if `attacker->IsInvisibleTo(this, 3)`
   then the BG2 limb (`!third`) subtracts `AC.GetDexterityBonus()` from the
   defense — the victim loses its Dexterity AC — **only** when
   `wflags & WEAPON_MELEE` (`:7291`) **and**
   `attacker->GetStat(IE_BACKSTABDAMAGEMULTIPLIER 56) > 1` (`:7290`, a raw
   **unsigned** read: a drained −2 wraps to 4294967294 and passes — quirk
   kept). Stat 56's only writer is op 263 BackstabModifier
   (`FXOpcodes.cpp:7261–7272`, `NewStat(56, p1, p2)`, returns FX_APPLIED);
   upstream rewrites its timing INSTANT_PERMANENT →
   INSTANT_PERMANENT_AFTER_BONUSES ("this is how it is done in the original
   engine, i don't know why", `:7266–7267`) — the sim's recompute law already
   lands effect stacks after all bonuses, so the rewrite is a documented skip.
   The disc seeds no stat-56 bytes and no op 263 record → synthetic law.
6. **Invisible target** (`:7296–7299`): `!third` → plain `defense += 4`.
   In the signed-AC form more defense = **easier** to hit, so this is the
   GemRB quirk that invisibility makes the target _easier_ to hit (the AD&D
   +4 belongs to the attacker, not the target) — ported verbatim.
   The `third` limbs (uncanny-dodge scaling) are dead (`RULES_3ED` false,
   `CombatInfo.cpp:72/192`). The `pstflags` tail (`:7301+`) is PST-only.

`Actor::IsInvisibleTo(checker, flags)` (`Actor.cpp:11482–11512`):
`IE_SEEINVISIBLE 81` on the checker sees through it (`:11500–11505`);
`flags & 1` → `IE_STATE_ID & STATE_INVISIBLE 0x10` (`:11507`; BG2's CFGCache
is the plain bit, `Actor.cpp:1670`), `flags & 2` additionally
`STATE_INVIS2 0x00400000` (`ie_stats.h:116`); both GetDefense callers pass
flags=3 so the sim tests the combined mask. The underground-ankheg WALK-stance
two-piece-body limb (`:11496–11498`) is a deviation skip — the sim models no
animation/stance state.

**DEX→AC**: `Actor::GetDexterityAC()` (`Actor.cpp:2365–2369`) is the BG2
one-liner `core->GetDexterityBonus(STAT_DEX_AC 2, GetStat(IE_DEX))`
(`Interface.h:213`; `Interface::GetDexterityBonus` `Interface.cpp:3982–3994`:
out-of-range column → `−9999`, value clamped `[0, MaximumAbility=25]`,
`dexmod[column*(max+1)+value]`). `dexmod.2da` is loaded at interface init
(`Interface.cpp:96`); on the demo disc it is present: 26 rows "0".."25" ×
3 columns "R","M","A" (reaction/missile/ac). The AC column (col 2), pinned
disc-true in `dexmod-real-disc.test.js`:
`5,5,4,3,2,1` (dex 0–5), `0` (6–14), then `−1,−2,−3,−4,−4,−4,−5,−5,−5,−6,−6`
(dex 15–25) — so low DEX is a genuine AC _penalty_ (helps the attacker) and
high DEX a bonus. Upstream stores the row in `ArmorClass::dexterityBonus`
(`Actor.cpp:2806`, the wisdom twin at `:2803` is dead — `GetWisdomAC` `:2394`
returns 0 off-third-ed), a term of the total (`CombatInfo.cpp:91`), refreshed
every pass after the effect stack (the reset at `:2683` clears it). The sim
folds it into the flat AC slot with `refreshDexterityAc` called once per
`refreshActorEffects` pass (`map.js`) — resetStats then re-fold per pass is
the bucket-overwrite stand-in (two bare calls in one pass stack; the single
caller in map.js is the law). The invisible-backstab limb reads the same
table (not the slot), so folded defense 7 − (−3) = 10 exactly reproduces
`GetTotal() − GetDexterityBonus()`.

## Weapon damage and sneak-attack inputs

`ModifyWeaponDamage` reads the stored backstab multiplier and experience level
as signed integers. IWD2 requires a multiplier above zero, and classic rules
require a multiplier above one. The EE-style fallback rolls `trunc(level / 4) + 1`
d6. The unsigned defense check above still follows its own stat read
(`Actor.cpp:7289–7292,9617–9659`).

IWD2 sneak attacks use a leading star to suppress the special strike branch.
Resetting a used payload leaves an empty reference, which allows the branch
on the next eligible attack. There is no payload spell to load in that case,
and Crippling Strike still applies if the attacker has the feat
(`Actor.cpp:9736–9765`, `ie_types.h:192–196`, `Interface.cpp:3648–3653`,
`GameData.cpp:181–184`).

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

## Second-edition combat checks for the BG2:EE draft

The [chapter review](../../archive/bg2ee/README.md) includes worked examples. These distinctions affect how a fixture should be constructed.

- At Strength 18, add the exceptional adjustment to the ordinary row. Other scores skip the extension (`core/Interface.cpp:3955–3971`).
- Weapon specialization contributes damage and speed through columns 1 and 2 of WSPECIAL (`core/Scriptable/Actor.cpp:7018–7023`). With both headers available, the second-edition hand index is the parity of attacks per round minus attacks remaining. The last-swing-only offhand branch belongs to third edition (`core/Scriptable/Actor.cpp:7424–7439`).
- For eligible hostile sources, add the signed difficulty adjustment truncated toward zero (`core/Scriptable/Actor.cpp:4357–4365`). For ordinary percentage resistance, subtract the truncated resisted amount (`core/Scriptable/Actor.cpp:7856–7864`). Starting at 5, a −25% difficulty adjustment alone leaves 4 and 50% resistance alone leaves 3.
