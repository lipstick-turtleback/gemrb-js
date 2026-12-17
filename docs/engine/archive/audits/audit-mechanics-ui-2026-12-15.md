# Audit — gameplay mechanics and the UI: six more sweeps for integer defects (2026-12-15)

Scope: after the [integer law](../audits/audit-integer-law-2026-12-15.md) landed,
the owner asked for the same treatment applied more widely — "find similar
gameplay mechanics and UI problems", six read-only readers. Areas were chosen so
that no row of the two earlier audits is revisited, and each reader had to quote
both lines (port and oracle) plus the input where the two laws disagree:

| area                                                            | verdict                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| character sheet, level-up, dual class, char-gen, 2DA lookups    | **1 P2**, 1 P3, 1 P4                                                            |
| inventory, containers, stores, gold, item numbers               | 4 P4, all latent (no shipped path)                                              |
| combat, effects, projectiles, initiative                        | **1 P2**, 1 latent inconsistency disproved as unobservable                      |
| scripts, triggers, actions, dialog, journal, BCS literal widths | 2 P4, both unreachable on shipped data                                          |
| world clock, rest, fatigue, travel, movement, traps, spawns     | 1 candidate P2 (the fatigue phase) **disproven below**, the rest verified clean |
| UI layout, hit-testing, scaling, text metrics, CHU records      | 1 P4 (a signed/unsigned division), everything else clean                        |

Two P2s, one P3, and eight P4s. The P2s are the point of this round: each is
reachable in ordinary play. One candidate P2 (the fatigue phase) did not survive
its own type check — see [disproven](#disproven-in-this-round-do-not-re-file) —
which is the point of making each reader quote the C++ declaration and not just
the expression.

## Findings

| id        | severity      | subsystem · port location                                                                                  | oracle cite                                                                                                                             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | status      |
| --------- | ------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| UI-INT-1  | P2            | engine · `core/Scriptable/Actor.js:6718` (`getCombatDetails`)                                              | `core/Scriptable/Actor.cpp:7020` — `speed = -(int) GetStat(IE_PHYSICALSPEED);`                                                          | The cast is written **before** the negation upstream; the port negated the unsigned pattern. A stored −2 (`0xFFFFFFFE`, a _slower_ opening attack) gave `+2` in C++ but `−4294967294` in the port, which the `if (spdfactor < 0) spdfactor = 0` clamp at `Actor.cpp:7460` folds to the fastest possible initiative — the penalty inverted into a bonus, worth ~2 ticks on the first attack. Shipped carriers of the only writer (opcode `0xBE` AttackSpeedModifier): `SPWM104`, `SPWM145`, `SPWM191`, and the wild-surge table in `data/Default.bif` names `SPWM145` (rows 44–45), so a Wild Mage surge reaches it in normal play. Existing pin `r1545` covered only the haste (positive) case. | fixed r2087 |
| UI-INT-2  | — (disproven) | engine · `core/Scriptable/Actor.js:411` (`fatiguePeriods`), `:10645` (the estimate)                        | `core/Scriptable/Actor.cpp:3185–3188` with `core/Game.h:124` (`ieDword GameTime`) and `core/Interface.h:109` (`unsigned int hour_size`) | **Not a defect.** The reader took `GameTime − (2·hour_size)·(2·FATIGUE+1)` for an `int` expression and concluded the store into `tick_t` (`unsigned long`, `Actor.h:319`) sign-extends. Both operands are unsigned 32-bit, so the estimate wraps in `unsigned` and **zero-extends**: the port's `>>> 0` store and its BigInt 64-bit division are exactly C++'s types, and the FAT-2 pin's 0-at-601 / 1-at-1081 is the oracle's own answer (probe `node -e` in this round prints the same two values from a type-derived model).                                                                                                                                                                 | disproven   |
| UI-INT-3  | P2            | GUI · `GUIScripts/pst/GUIREC.js:873–876` (level-up "current HP")                                           | `GUIScripts/pst/GUIREC.py:1117–1118` → `GUIScript.cpp:6132`                                                                             | `FinalCurHP = GetPlayerStat(pc, IE_HITPOINTS) + HPGained`; the port added `hpGained` to the **raw** `getStat` pattern, so a downed member's `0xFFFFFFF6` printed "Current HP 4294967292" where GemRB prints `-4`. `CanLevelUp` (`LUCommon.py:80`) has no alive test and `pcf_hitpoint` legitimately stores HP below zero (`Actor.cpp:4438`), so a dead companion with banked XP opens the page. ATTR-6 fixed the record sheet's helper one call earlier; this page did not use it.                                                                                                                                                                                                              | fixed r2087 |
| UI-INT-4  | P3            | GUI · `GUIScripts/pst/GUIREC.js:862`                                                                       | `GUIScripts/pst/GUIREC.py:1096` — `GemRB.GetPlayerStat (pc, IE_TOHIT, 1)`                                                               | `pc.getStat(IE_TOHIT, 1)` drops the base flag (the port's `getStat` takes one argument), so the multi-class branch compared the table THAC0 against the _total_ instead of the base — ATTR-7's exact shape on its one unfixed twin. No shipped divergence: the whole PST:EE `THAC0.2da` is ≥ 1 and `ReverseToHit` makes `Modified < Base` unreachable from normal bonuses, so `thac0Updated` is false in both. Fixed anyway, because the argument is the law.                                                                                                                                                                                                                                   | fixed r2087 |
| UI-INT-5  | P4            | GUI · `GUIScripts/GUIINV.js:233`; `iwd2/GUIINV.js:318, 320`; `pst/GUIINV.js:313, 315`; `pst/GUIREC.js:704` | `GUIScripts/{BG2 GUIINV.py:173, iwd2 GUIINV.py:197,207, pst GUIINV.py:173,183, pst GUIREC.py:962}`                                      | Six labels print the raw pattern where the oracle prints `GetPlayerStat`'s narrowed value (below-zero AC/max-HP would read `4294967290`). Unreachable on shipped data — AC and max HP are ≥ 0 on every path found — so fixed for the law, not for a symptom.                                                                                                                                                                                                                                                                                                                                                                                                                                    | fixed r2087 |
| UI-INT-6  | P4            | engine · `core/GameScript/GSUtils.js:871`                                                                  | `core/GameScript/GSUtils.cpp:234–251`; `core/Inventory.h:152` — `std::array<ieWord, …> Usages`                                          | `item.Usages[0] = count` had no `& 0xffff`, so a 70 000-item stack stored where C++ stores 4 464. The only in-tree caller passes 0/1; latent for a mod.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | fixed r2087 |
| UI-INT-7  | P4            | engine · `core/Inventory.js:522`                                                                           | `core/Inventory.cpp:152` + `core/Inventory.h:156` (`int Weight`) reading `core/Item.h:195`                                              | The `ieDword → int` narrowing of the cached slot weight is missing (every sibling has it), so a Weight ≥ 2³¹ passes the `Weight > 0` gate C++ skips. Heaviest shipped item is 1201.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | fixed r2087 |
| UI-INT-8  | P4            | GUI · `plugins/GUIScript/GUIScript.js:4023`                                                                | `plugins/GUIScript/GUIScript.cpp:7707` — `int price = item->Price * store->SellMarkup / 100;`                                           | The markup product is computed in doubles, so it does not wrap where C++'s `ieDword × ieDword` does. One shipped item (`GODBOW`, price 1e9) could overflow at markup 250 but no shipped store sells it; fixed with `Math.imul(...) >>> 0`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      | fixed r2087 |
| UI-INT-9  | P4            | engine · `core/GameScript/ActionLinks.js:1324, 1350, 1907`                                                 | `core/GameScript/Actions.cpp:2982, 3000` → `core/Game.cpp:1228` `Game::ShareXP(int xp, …)`                                              | Three XP paths hand an `ieDword` to a C++ `int`: a global of `0xFFFFFFF6` shares +4.29 e9 XP instead of −10, and `IE_XPVALUE` likewise. Unreachable on shipped data (no shipped script feeds a bit-31 value here), fixed as the `int` narrowing the oracle writes.                                                                                                                                                                                                                                                                                                                                                                                                                              | fixed r2087 |
| UI-INT-10 | P4            | GUI · `GUIScripts/GUICommon.js:176`                                                                        | `GUIScripts/GUICommon.py:256` — `GemRB.GetPlayerStat (actor, IE_RACE, 1)`                                                               | `actor.Base?.[IE_RACE]` is a dead property (the field is `BaseStats`), so the race row always fell through to the _modified_ race. No shipped writer: 0 of 4 515 BG2:EE ITM/SPL effects is opcode 0x48 with `Parameter2 = 2`, and BG2:EE ships no `.eff`. Fixed to `getBase`.                                                                                                                                                                                                                                                                                                                                                                                                                   | fixed r2087 |
| UI-INT-11 | P4            | engine · `core/Video/Video.js:594–595` (`spriteScaleDown`)                                                 | `core/Video/Video.cpp:236–237` — `int / unsigned int`                                                                                   | `Frame.x / ratio` is an unsigned division upstream, so a negative frame offset folds to a huge positive and the scaled picture is drawn off-screen; the port kept it signed. Unreachable on shipped data (portrait BMP origins are 0), and the port was the sane side — reproduced faithfully anyway (rule 11), with the consequence stated at the site.                                                                                                                                                                                                                                                                                                                                        | fixed r2087 |

## Disproven in this round (do not re-file)

- **UI-INT-2, the fatigue phase.** A reader modelled
  `Timers.lastRested = GameTime − (2·hour_size)·(2·FATIGUE+1)` as an `int`
  expression whose negative result sign-extends into the 64-bit `tick_t`, which
  would move every period boundary. `GameTime` is `ieDword` (`Game.h:124`) and
  `hour_size` is `unsigned int` (`Interface.h:109`), so the estimate wraps in
  `unsigned` and **zero-extends**; the port's `>>> 0` store plus its BigInt 64-bit
  division are exactly those types, and a type-derived model run in this round
  reproduces the FAT-2 pin's 0-at-601 / 1-at-1081. Nothing changed in `Actor.js`.

- **`handlers.js:5717`** is the third sibling of the ATTR-4 pair and still unwrapped,
  but 1 164 `(MAXHP, HP, Parameter1)` combinations through the ported handler and
  through a wrapped copy produce identical stored HP: the preceding
  `IE_MAXHITPOINTS` arm, `ClampStat`'s positive-only cap and `pcf_hitpoint`
  dominate. Latent inconsistency, not a defect.
- **`Projectile.js:2373`** `RAND(±x/2)` differs from `Projectile.cpp:1470` only for
  a negative `tileCoord`, and no shipped `.pro` (243 BG2:EE, 228 BG:EE, 375 IWD:EE,
  54 PST:EE) has a negative or zero `tileCoord` — SIGN-4's signed read cannot reach
  it.
- **`Parameters2 >> 16`** at six FXOpcodes sites shifts a possibly-bit-31 value
  signed where the oracle shifts an `ieDword`; zero shipped effects set bit 31 in
  `Parameter2` (0 of 4 515 files), and at `fxSetStat` the oracle's field is `ieWord`.
- **`Actor::CalculateSpeedFromRate`'s missing `int`**, `IE_NUMBEROFATTACKS`,
  `IE_MIRRORIMAGES`, `IE_TRACKING` (opcode 95 appears in **zero** shipped records):
  same shape, no shipped path.
- **`ScrollBar.cpp:182`'s `ieWord sliderPos`**, **`Control::SetValue`'s clamp
  direction for a negative value** (no caller passes one; the scripting seam folds
  with `>>> 0` first), **`WindowManager`'s x/y-less occlusion compare** (w/h
  equality implies x/y equality), **`ResizeSubviews`' `unsigned short arFlags`**
  (an unmatched flag only reaches `setFrame(unchanged)`), **`MapControl`'s
  `>>> 0` radius** (the x86 `(unsigned)float` cast) — all faithful.
- **`Actor::LaunchSpell`'s `int`**, the `ChooseCastingSlot`/`Range` clusters: already
  covered by the SIGN audit's clean list.

## Checked clean (do not re-audit)

- **Character numbers.** `getPlayerStat`/`getCreatureStat` against
  `GUIScript.cpp:201–221, 6122–6151` line for line (strict `>` at `0x80000000`, the
  hidden-HP arm _after_ it); the record sheets' saves row, AC row and its four
  `vs.` mods, class titles' XP/level floors, `LUCommon`'s THAC0/lore/save setup
  (including upstream's leaked loop variable, kept), `SetupHP`'s writes (modulo 2³²
  on both sides), `hpTableGain`'s clamps and the "at least 1 hp" floor, the
  `aligns.2da` hex read, IWD2's `getPlayerStat`-only sheet (44 reads) and the BAB
  write.
- **Items and stores.** ITM import field by field (the one signed word is
  `DamageBonus`); the 2 867-file corpus census (max weight 1201, price 1e9, stack
  999, and flag bits 15–23 unused, so `Flags << 8` never reaches bit 31); STO import
  and its three version quirk paths; `Store.cpp`'s flag algebra, `FindItem`'s `-1`
  sentinel, `AddItem`'s stack round-up; the whole pricing chain (markup ±5,
  depreciation with the jewelry floor, `chrmod`/`repmodst` column bounds,
  `MaxCharge` from the last ext header); `Inventory.cpp`'s weight sum,
  `DestroyItem`, `RemoveItem`'s two `& 0xffff`, `MergeItems`, `sanitizeCharges`;
  gold's `max(0, …)`; every `IE_ITEM` test as a bitmask.
- **Combat.** `CombatInfo.cpp`'s three `setBonusInternal` arms (the 3ed cancel-out
  and the `abs` tie-break), `GetTotalForAttackNum`, both `HandleFxBonus` (ATTR-1
  not regressed); `getCombatDetails`' concealment/critical/attack-count maths, the
  `<=`/`<` boundary on the to-hit test, `getSneakAttackDamage` (upstream's inverted
  `IE_DISABLEBACKSTAB` test reproduced verbatim), the damage/resistance/saving
  pipelines with `Math.imul` truncation, and the 40 shipped opcodes that carry a
  bit-31 `Parameter1` outside the fixed rows, each traced to its C++ parameter.
- **Scripts.** The three-way signed/unsigned variable compare, all `Globals*`/
  `Locals*`/`GlobalTimer*` trigger pairs against a stored `0xFFFFFFFF`, timers
  (`startTimer`'s `Math.imul >>> 0`), `ResponseSet::Execute`'s weights, BCS/BAF
  literal widths (`%d`/`%hu`/`%hhu`, the `&= 0x3fff` trigger id, `strtounsigned`
  saturation), journal/quest counters and their `& 0xff` sections, `ShareXP`'s
  signed division (once the argument is narrowed).
- **World.** `TimeStruct` against the vendored `gametime.2da`; `GetHour`'s unsigned
  chain; `AdvanceTime`'s wrap and heal; `ParseGameDate`'s unsigned division
  (ATTR-8's fix verified against a wrapped `GameTime`); rest's `slept === 8` and
  `Math.imul` heal; `LastRested` itself (the subtraction is faithful — the defect
  was its storage width); trap/lock/bashing radii and the `100` sentinel on 1 095
  doors and 1 677 containers; geometry (`distance`, `personalDistance`,
  `feet2Pixels`); searchmap costs; world-map distances and the `-1` sentinel; spawn
  loops and frequencies (213 spawn points, 423 rest headers); `GlobalTimer`'s
  fades.
- **UI.** `Region.h/cpp`'s half-open `PointInside`, `Intersect`, `scale`; `View`'s
  hit-test and autoresize flags; `Window`'s positioning, buffers, scale buffer;
  `WindowManager`'s occlusion, frame margins, cursor, tooltip (the clamp order and
  the `halfW` lower bound); CHU record sizes and every control rect through
  `readPoint`+`readWord`; progressbar/slider/scrollbar/button pixel maths (the
  `short aftst` 16-bit wrap included); `Font`/`TextContainer` metrics and the
  word-rewind; `packages/sdl`'s logical-size letterbox and the web adapter's
  coordinate mapping (one `getBoundingClientRect`, trunc to backing pixels);
  `MOUSE_DRAG_RADIUS`/`CLICK_RADIUS`.

## Reproduce

```sh
npm run check:ie-numbers                    # both ratchets unchanged by this round
node --max-old-space-size=1024 --test packages/engine/test/r2087-mechanics-ui-ints.test.js
node --max-old-space-size=1024 --test packages/engine/test/r1567-actor-updatefatigue.test.js
# the two P2 probes (before/after):
#   node --max-old-space-size=1024 grb-tmp/sweep-initiative.mjs      # speed -4294967294 → +2
#   node --max-old-space-size=1024 grb-tmp/probe-fatigue-first-point.mjs  # 10681 → 9001
```

## Artifacts

| What                                                              | Where                                                                                                                      |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Engine pins (initiative, fatigue, item/store/gold/sprite numbers) | `packages/engine/test/r2087-mechanics-ui-ints.test.js`                                                                     |
| Fatigue timeline pin (rewritten: FAT-2 asserted the defect)       | `packages/engine/test/r1567-actor-updatefatigue.test.js`                                                                   |
| The law these rows belong to                                      | [`mechanics/runtime/integer-law.md`](../../mechanics/runtime/integer-law.md) — § "Where the value is wider than the field" |
| Ledger                                                            | [`found-issues.md`](../../found-issues.md) `2026-12-15T17:18Z`                                                             |
