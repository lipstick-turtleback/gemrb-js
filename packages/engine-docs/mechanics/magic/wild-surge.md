# Wild-magic surge check

[Specification](../index.md) · [Executable tests](../../test/magic/wild-surge.test.js) · [Forcesurge one-shot](../../test/magic/wild-surge.forcesurge.test.js) · [Retail vs override table](../../test/magic/wild-surge.bg2ee.test.js) · [Surge odds](../../test/magic/wild-surge.odds.test.js) · [Surge shaping](../../test/magic/wild-surge.shaping.test.js) · [Casting time](casting-time.md) · [Effects](effects.md)

Oracle: `core/Scriptable/Scriptable.cpp` (`CheckWildSurge` :1428–1496,
`HandleHardcodedSurge` :1498–1601, `CastSpell` :1304–1343), `core/GameData.cpp`
(`GetSurgeSpell` :772–789), `core/Spell.cpp` (`ContainsTamingOpcode` :373–383),
`core/EffectQueue.cpp` (`IsTamingOpcode` :2357–2361), `core/EffectQueue.h`
(`EFFECT_TAMING` :153, `IMM_LEVEL` :65), `includes/ie_stats.h`
(`IE_FORCESURGE` :419, `IE_SURGEMOD` :420, `IE_CHAOSSHIELD` :478),
`core/Scriptable/Actor.cpp` (`GetWildMod` :5287–5312, `GetCasterLevel` :5334),
`core/Scriptable/Scriptable.cpp` (`ModifyProjectile` :699–798,
`CreateProjectile` :800). Status: **the whole chain is ported** — core check
round 276, `HandleHardcodedSurge` + `wildSurgeMods` spell-shaping round 277,
random-known-spell ('7') round 304, the recursive-reroll ('3') case with the
saved `WMLevelMod`, and the chaos-shield counter decrement round 305. Every case
below is live; the only open item is data coverage, not code (see §"Port").

The level variation (`GetWildMod`) needs the wild mage kit. BG2:EE stores it as the flag 0x80000000, which the
port accepts beside upstream's 0x401E (KIT-1, [Kits](../characters/progression.md#kits)).

## The law (CheckWildSurge, Scriptable.cpp:1428–1496)

A wild-magic caster's spell may "surge" into a different spell from
`wildmag.2da`. The check runs **once per cast**, inside `CastSpell` after
`LastSpellTarget` is set and before `SpellCast` (:1332):

1. **Actor + cutscene gates** (:1431/:1431): only actors surge; cutscene mode
   suppresses.
2. **Roll** (:1440): `Roll(1, 100, 0)` → 1..100.
3. **Surge gate** (:1441): a surge is possible only when
   `(roll <= 5 && Modified[IE_SURGEMOD]) || Modified[IE_FORCESURGE]`.
   `IE_SURGEMOD` (154) and `IE_FORCESURGE` (153) are written by ops 281/280
   (round 271). Without either, no surge — the roll is wasted.
4. **Non-magic skip** (:1449): `SF_HLA` (0x4000) | `SF_TRIGGER` (0x8000) spells
   ignore surges (Spell.h:31–32).
5. **Taming skip** (:1452): `Spell::ContainsTamingOpcode` — any feature whose
   opcode carries `EFFECT_TAMING` (EffectQueue.h:153) disables surges for the
   whole spell.
6. **Check arithmetic** (:1456–1460): `check = roll + IE_SURGEMOD`; if
   `IE_FORCESURGE != 7`, `check += GetCasterLevel(spellType)` (the caster-level
   bonus is skipped inside an already-complicated surge, forcesurge==7).
7. **Chaos shield** (:1461–1466): `IE_CHAOSSHIELD` (189, ie_stats.h:478) averts
   the surge — `check = 0`, decrement the chaos-shield effect's Parameter1
   (`DecreaseParam1OfEffect`), display the ChaosShield string.
8. **Outcome** (:1469): `check >= 100` or `check <= 0` → normal cast. Otherwise
   `0 < check < 100` → look up `wildmag.2da` row `check - 1`
   (`GetSurgeSpell(check-1)`), display "Wild Surge: <message>", and:
   - if the surge spell **exists** → `SpellResRef = surgeSpell.spell` (:1487):
     the cast continues as the surge spell.
   - if it **does not exist** → `HandleHardcodedSurge` (:1479); if that fails,
     `CheckWildSurge` returns 1 → `CastSpell` returns -1 (the cast aborts).

`CheckWildSurge` returns 0 (continue, possibly with a replaced SpellResRef) or
1 (abort). The caller (`CastSpell` :1329) aborts on 1.

## How often a surge actually happens

The engine's own comment — "Anyone with some wildness has 5% chance of getting
a wild surge when casting" (Scriptable.cpp:1419–1424) — is about the **gate**,
not the surge rate. The roll is uniform on 1..100 (:1440) and the gate only lets
five of those rolls through (:1441), but the check that decides the outcome
(:1459–1472) then adds a modifier and the caster level, so the rate for one cast
at level `L` with `M = IE_SURGEMOD` and `F = IE_FORCESURGE` is the size of

    { r in 1..100 : ((r <= 5 && M != 0) || F != 0) && 0 < r + M + (F == 7 ? 0 : L) < 100 }

Three consequences a reader who builds on "5 %" gets wrong:

- **No modifier, no surge — even on a natural 1** (:1441). A caster with
  `SURGEMOD == 0` and no forcesurge never surges, whatever their level.
- **The gate is five rolls wide, and it is the gate that decides.** Roll 6 with
  `M = 1, L = 0` computes a perfectly legal check (`6 + 1 = 7`, a row lookup) and
  is still discarded before the arithmetic; conversely a large enough modifier
  (`M = 100`) passes the gate and then fails the check on every roll.
- **The caster-level bonus can swallow the whole table.** The check grows with
  level, so at `M = 5, L = 95` every gated check is at least 101 and that caster
  surges _never_; at `M = 5, L = 93` only roll 1 survives (`1 + 5 + 93 = 99`). A
  high-level wild mage therefore surges less often than a low-level one, which
  is the opposite of the folklore. A negative modifier has the same effect from
  the other end (`0 < check` fails).

Forcesurge (op 280) is what makes the gate irrelevant: with `F != 0` every roll
reaches the arithmetic, so `F = 1, M = 0, L = 3` surges on 96 of 100 rolls, and
`F = 7` skips the level bonus altogether (:1460), so `M = 1, F = 7` surges on 98.

Chaos Shield is not a percentile dodge either: it sets `check = 0` outright
(:1464–1469), so every cast is averted for as long as its counter lasts.

The formula, and each of the cases above, is pinned by
[`wild-surge.odds.test.js`](../../test/magic/wild-surge.odds.test.js) — it
sweeps all 100 rolls per vector through the real `checkWildSurge` and compares
the resulting set of surging rolls with the closed form computed in the test,
so a one-roll change to the gate or the range fails on the vector that owns it.

## The one-shot forcesurge (op 280)

`SpellCast` spends the force-surge when a cast actually happens: after installing
the effect block it clears `WMLevelMod` and then, if `Modified[IE_FORCESURGE] == 1`,
calls `RemoveAllEffectsWithParam(fx_force_surge_modifier_ref, 1)`
(`Scriptable.cpp:1405–1410`; upstream's comment — "affects only the next spell
cast" — is the intent of that line). The matcher tests **Parameter2**, not
Parameter1 (`EffectQueue.cpp:1575–1588`; the Parameter1 twin is
`RemoveAllEffectsWithParam1`, `:1597–1601`), so what is spent is the record whose
`Parameter2` is exactly 1.

Op 280's own write explains why that is the interesting case:
`fx_force_surge_modifier` is `STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE)`
(`FXOpcodes.cpp:7622–7627`), i.e. `NewStat(stat, (MOD_ABSOLUTE), fx->Parameter2)`
(`EffectQueue.h:102`). The value written is therefore the constant **1**
(`MOD_ABSOLUTE` = 1, `Actor.h:63`), never `Parameter1`, while `Parameter2` is the
modifier _type_ (`MOD_ADDITIVE` 0 … `MOD_ABSOLUTE` 1 … `MOD_PERCENT` 2, `:62–64`).
Consequences worth knowing before reading a `wildmag` row:

- a `Parameter1 = 5` record and a `Parameter1 = 1` record are the same record — both
  set the stat to 1, both carry `Parameter2 == 1`, both are spent by one cast;
- `Parameter2 = 0` is `MOD_ADDITIVE`, not "unset": it adds the same constant 1, and
  such a record **survives** the cast, because the removal matches `Parameter2 == 1`;
- the gate is the stat being exactly 1 (`SpellCast` compares `== 1`), so a stat of 0
  or 7 — the case-'3' reroll sets 7 — spends nothing.

Port: `fxForceSurge` writes through the same macro
(`packages/engine/src/plugins/FXOpcodes/handlers.js:2289–2294`) and `spellCast`
performs the same removal (`core/Scriptable/Scriptable.js:1374–1379`). Pinned by
[`wild-surge.forcesurge.test.js`](../../test/magic/wild-surge.forcesurge.test.js):
the constant value, the additive and percent arms, the Parameter2-vs-Parameter1
matchers, and the cast-time spend with its `0` / `7` controls.

## wildmag.2da (GetSurgeSpell, GameData.cpp:772–789)

Columns: `SPELL` (col 0), `STRREF` (col 1, the surge message), `COMMENT`
(ignored). 100 rows. Row 1 = `SPWM101` … most rows are real surge spells
(`SPWM1xx`); some are **hardcoded cases** prefixed `+` (e.g. row 99
`+AT2XLVL` = "cast at double level") or bare IDs handled by
`HandleHardcodedSurge`.

**The messages (SURGETEXT-1, port deviation).** The numbers in `STRREF` are those of BG2:EE. In BG1:EE and IWD:EE they
are lines of dialogue, so upstream answers a surge with "Could you tell me about the Tempuran rituals?". Both games have
the 91 messages in a block of their own, and the port puts those numbers in the table
([`surge-texts.js`](../../../game-profiles/src/surge-texts.js)).

**Which copy wins is per game, and it is GemRB's own table for the EEs.** GemRB
ships the table twice: `unhardcoded/bg2/wildmag.2da` for classic BG2 (which has
none) and `override/bg2ee/wildmag.2da` + `override/bgee/wildmag.2da`, mounted
**above** the game files, whose own trailing comment explains why — "the ees
added the missing table, but didn't mark the special results, so we override
it". The
retail BG2:EE `WILDMAG.2DA` really does differ, and not only in one row: of its
100 surge rows, **21 are `*`** — exactly the rows GemRB turns into a hardcoded
case (`1.155`, `+HALVDUR`, `+AT2XLVL`, `7`, …: a `*` name fails `Exists`, so
`HandleHardcodedSurge("*")` takes its abort branch and the cast is lost), **14
name an ordinary `SPWI`/`SPPR` spell** instead of a surge (`SPWI523`, `SPPR211`,
`SPWI206`, …, all repeated), and 65 are `SPWMxxx`. Its row 1 is `SPWM102` and
row 99 is `*`, where GemRB's row 1 is `SPWM101` and row 99 is `+AT2XLVL`; the
override differs from retail on 23 rows in total — the 21 markers plus rows 1
and 95 (`SPWM199` → `SPWM117`) — and the retail file also carries a 101st junk
line (`9B * 322`) that the 2DA reader turns into a row. Pinned against the
install in
[`wild-surge.bg2ee.test.js`](../../test/magic/wild-surge.bg2ee.test.js). The port vendors both
sets as JS table bags — `packages/engine/src/data/unhardcoded/bg2.js` and
`data/override/bg2ee.js` / `data/override/bgee.js` (rule 2) — mounted in
upstream's order (`core/Resources/game-sources.js`), so a BG2:EE install reads
the marked table, exactly as GemRB does. The lookup is
`GameData.getSurgeSpell` (`GameData.cpp:772–789`), which logs an ERROR when no
table is found; `GetSurgeSpell` caches all rows on first use and asserts the
requested index (`:774–786`).

## EFFECT_TAMING opcodes (BG2 numbers via effects.ids, round-267 dig)

| Name                 | Opcode |
| -------------------- | ------ |
| Cure:Death           | 0x20   |
| FindFamiliar         | 0xc0   |
| CastFromList         | 0xd6   |
| CastSpellOnCondition | 0xe8   |
| CreateContingency    | 0xea   |
| Sequencer:Store      | 0x100  |
| Sequencer:Create     | 0x101  |

## Port

`packages/engine/src/core/Scriptable/Scriptable.js` ports the whole chain at
upstream's places: `checkWildSurge` (`Scriptable.cpp:1428–1496`, called by both
`castSpell` and `castSpellPoint`), `handleHardcodedSurge`
(`Scriptable.cpp:1498–1601`, every case including the case '3' rerolls with the
saved `WMLevelMod`) and `modifyProjectile` (`Scriptable.cpp:699–798`, which
applies `wildSurgeMods`). The caster level comes from `getCasterLevel`, the
Chaos Shield avert decrements opcode 299's Parameter1 through
`decreaseParam1OfEffect`, and the messages go through `DisplayMessage`.

The retired `@grb/sim` port (rounds 267–377) stood in `caster.level` for
`GetCasterLevel`, left case '3' unported and showed messages through a host
seam. None of those deviations apply to the engine.

## HandleHardcodedSurge law (dug round 276 — ported round 277)

`Scriptable::HandleHardcodedSurge` (Scriptable.cpp:1498–1601) handles the
wildmag.2da rows that are not real spells. The row string is `ID` / `ID.param1`
/ `+SPELLREF` (split on `.`, :1507). `lvl = spl->SpellLevel - 1`,
`level = GetCasterLevel(spl->SpellType)`, `types = spellbook.GetTypes()`. The
first character selects the case:

| Prefix | Meaning                                     | Effect                                                                                                                                 |
| ------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `+`    | cast normally, but also cast SPELLREF first | `ApplySpell(SubStr(surgeSpell,1), caster, caster, level)` (:1512)                                                                      |
| `0`    | cast spell param1 times                     | `wildSurgeMods.num_castings = param1` (:1516)                                                                                          |
| `1`    | change projectile id to param1              | `wildSurgeMods.projectile_id = param1` (:1520)                                                                                         |
| `2`    | also target target-type param1              | `target_type = param1`, `target_change_type = WSTC_ADDTYPE` (:1524–1525)                                                               |
| `3`    | roll param1 more times                      | save FORCESURGE + WMLevelMod, set FORCESURGE=7, loop param1 × CastSpell/CastSpellPoint (instant) + CastSpell*End, restore (:1527–1563) |
| `4`    | change target type to param1                | `target_type = param1`, `target_change_type = WSTC_SETTYPE` (:1566–1567)                                                               |
| `5`    | random target                               | `target_change_type = WSTC_RANDOMIZE` (:1570)                                                                                          |
| `6`    | saving throw +param1                        | `wildSurgeMods.saving_throw_mod = param1` (:1574)                                                                                      |
| `7`    | random spell of the same level              | pick a random known spell across types at lvl, `SpellResRef = ck->SpellResRef` (:1576–1588)                                            |
| `8`    | projectile speed param1 %                   | `wildSurgeMods.projectile_speed_mod = param1` (:1591)                                                                                  |
| other  | abort                                       | `SpellHeader = -1`, `SpellResRef.Reset()`, log, `SetStance(READY)`, return false (:1594–1598)                                          |

Returns true on success, false on the default (abort) case.

### WildSurgeSpellMods (Actor.h:228–236) + WSTC (Actor.h:225–227)

```
struct WildSurgeSpellMods {
  num_castings;          // times to cast
  num_wildrolls;         // times to roll
  projectile_id;         // new projectile id
  target_change_type;    // WSTC_SETTYPE=1 / WSTC_ADDTYPE=2 / WSTC_RANDOMIZE=3
  target_type;           // type when not RANDOMIZE
  projectile_speed_mod;  // percent factor
  saving_throw_mod;      // (signed)
};
```

The mods are consumed by `Scriptable::ModifyProjectile` (`:696–796`), which
`CreateProjectile` calls when it fetches the projectile (`:849`) — not by
`SpellCast`: target_change_type/target_type reshape `feature.Target` (:705–722),
saving_throw_mod adds to `feature.SavingThrowBonus` (:766–769), projectile_id
overrides `ext_headers[SpellHeader].ProjectileAnimation` (:774–775),
projectile_speed_mod scales `pro->Speed` (:790–791), num_castings sets the
projectile count (:813). The struct is zeroed after the cast by
`ResetCastingState` (:937). The two arms that need nothing but the spell copy —
the saving-throw delta and the speed percentage with its zero floor — are pinned
by [`wild-surge.shaping.test.js`](../../test/magic/wild-surge.shaping.test.js);
the refetch arms (target type, projectile id) go through `Spell::GetProjectile`
and stay unpinned here.

**Port.** `checkWildSurge` (`Scriptable.js`, `Scriptable.cpp:1428–1496`) runs
the gate/roll/arithmetic above and calls `handleHardcodedSurge` when the row is
not a real spell; `handleHardcodedSurge` fills `caster.wildSurgeMods` for cases
0/1/2/4/5/6/8, applies the `+` extra spell to the caster through the
`applySpell` seam, rerolls each case-'3' iteration through
`castSpell`/`castSpellPoint` +
`castSpellEnd`/`castSpellPointEnd`, and returns false on the default (abort)
case. The mods are consumed by `modifyProjectile` (called from
`createProjectile` on the spell **copy**, so the cached SPL is untouched — GemRB
does the same, `Spell spl(*splBase)`, :803): the three `target_change_type` arms
re-fetch the projectile, `saving_throw_mod` is added to every
`feature.SavingThrowBonus`, `projectile_id` replaces
`ext_headers[SpellHeader].ProjectileAnimation`, and `projectile_speed_mod`
scales `pro.Speed` with the `speed ? speed : 1` floor (:792–797).
`resetCastingState` zeroes the struct (:940), and `spellCast` clears
`WMLevelMod` (:1405).

Each case-'3' iteration calls the port's own `castSpell`/`castSpellPoint`, and
those run `checkWildSurge` first (`Scriptable.cpp:1332`), so the chain really
does reroll per iteration. One caveat remains: the `+` arm reaches
`core->ApplySpell` through the `svc().applySpell` seam, whose bare default is a
no-op (`Scriptable.js:395`); boot installs the real one (`boot.js:3397`), so only
a `Scriptable` built without services skips that extra cast.

## Case '3' exact law (dug round 377)

`HandleHardcodedSurge` case '3' (Scriptable.cpp:1527–1563) — "roll param1 more
times". Dug verbatim so the port need not re-read upstream:

1. `count = strtosigned(parts[1])` (signed; ≤0 → no iterations).
2. Save `tmp = Modified[IE_FORCESURGE]` and `tmp3 = caster->WMLevelMod`; set
   `Modified[IE_FORCESURGE] = 7` (the surge gate passes and the caster-level
   bonus is skipped, :1460).
3. Resolve the reroll target once: `LastSpellTarget` → `area->GetActorByGlobalID`,
   else `core->GetGame()->GetActorByGlobalID` (actors only).
4. **targetpos quirk (kept):** `Point targetpos(-1,-1); if (LastTargetPos.IsInvalid())
targetpos = LastTargetPos; else if (target) targetpos = target->Pos;`
   (`IsInvalid()` = `x==-1 && y==-1`, Region.h:44). With no target, `targetpos`
   is therefore **always (-1,-1)** — a valid `LastTargetPos` is never used. The
   point branch always casts at the invalid point (likely an inverted-condition
   bug upstream; parity keeps it).
5. Loop `count` times. **The rerolls chain:** each iteration casts the current
   `SpellResRef`, which after the first iteration is the _previous_ reroll's
   post-surge spell, not the original:
   - target: `CastSpell(target, /*deplete*/false, /*instant*/true, /*noInterrupt*/false, level)`;
     point: `CastSpellPoint(targetpos, false, true, false, level)`.
   - `newSpell = SpellResRef` (capture the post-surge ref — CheckWildSurge ran
     inside CastSpell*).
   - `caster->WMLevelMod = tmp3` (restore the wild level mod before End so the
     bonus is not rerolled; Actor.cpp:5287–5312 GetWildMod caches it, CastSpellEnd
     :1404 zeroes it).
   - `CastSpellEnd(level, /*keepStance*/true)` / `CastSpellPointEnd(level, true)`
     (delivers; ResetCastingState :932 clears SpellResRef/LastTargetPos/
     LastSpellTarget and memsets wildSurgeMods).
   - `SpellResRef = newSpell` (restore for the next iteration / the outer cast).
     The CastSpell* return value is **ignored** (an aborting reroll still chains).
6. After the loop: `Modified[IE_FORCESURGE] = tmp` (restore). The outer cast then
   continues with the final `SpellResRef` (the last reroll's post-surge spell),
   so a "3.N" row yields N reroll deliveries **plus** the outer delivery.

**Signatures dug:** `CastSpell(Scriptable*, bool deplete, bool instant=false,
bool noInterrupt=false, int level=0)` (Scriptable.h:384); `CastSpellEnd(int
level, bool keepStance)` (:387). `SpellCast(instant=true)` only zeroes the
casting time (Scriptable.cpp:1383–1385) — delivery is still at End.

**CastSpellPoint surges too:** `CastSpellPoint` calls `CheckWildSurge()` at
Scriptable.cpp:1289, exactly like `CastSpell` (:1332); `noInterrupt` does not
gate it. The engine's `castSpellPoint` makes the same call, so case '3' rerolls
cast at the saved target position when there is no target actor.

## Tests

`packages/engine/test/batch83-wild-surge.test.js` (round 550) pins
`CheckWildSurge`, `HandleHardcodedSurge`, `CastSpell` / `CastSpellPoint` and
`DirectlyCastSpell*` against `Scriptable.cpp:1222–1601`.

[`wild-surge.test.js`](../../test/magic/wild-surge.test.js) pins this page's
arithmetic instead of the code paths: a literal matrix of
`(d100, surgemod, forcesurge, caster level)` → normal / `wildmag` row
`check − 1` / abort, the whole case-prefix table, and the seven
`EFFECT_TAMING` opcodes resolved through the real opcode registry, so a wrong
row index or a renumbered opcode fails without touching `wildmag.2da`.
[`wild-surge.shaping.test.js`](../../test/magic/wild-surge.shaping.test.js)
pins the consumption sites that need no projectile factory.
