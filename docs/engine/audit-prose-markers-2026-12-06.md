# The 128 invisible `verified rNNNN` claims (2026-12-06, r1858)

`npm run port:report` is the single source of truth for progress, and until this round its marker
grammar knew three spellings: `unverified, mechanically translated` (unchecked), `reviewed against
upstream` (reviewed) and `verified, unit-tested (<file>.test.js)` (verified). A **fourth** spelling had
grown up outside those three:

```js
/** AddLRSuffix (CharAnimations.cpp:2369–2436) — verified r1332. Returns {dest, cycle, equipData}. */
```

130 method doc-blocks carry it. It matched none of the three tiers, so the reported population read
**738 mechanical ports, 737 verified, unchecked 0** — a fully accounted-for picture — while a sixth of
the port's methods carried a verification claim no reader and no script could see. That is a reporting
defect of the same family as r1853's GS-2 (a marker claiming a test that never named it): the honest
number was not wrong, the population was.

## Where they are

| File                       | Claims                             |
| -------------------------- | ---------------------------------- |
| `core/Scriptable/Actor.js` | 55                                 |
| `core/GUI/GameControl.js`  | 31                                 |
| `core/CharAnimations.js`   | 31 (two re-pinned this round → 29) |
| `core/Projectile.js`       | 11                                 |
| **total**                  | **128**                            |

## What changed

1. `scripts/verify-status-core.mjs` counts the fourth spelling as its own `prose` bucket. It is **not**
   folded into `verified` (a round tag is not a test file, and r1693's rule is that only a named,
   existing test counts) and **not** into `reviewed` (the claim is stronger than code review). It is
   surfaced as a table row plus a paragraph in `port-status.md` and on the console summary line, so the
   backlog is visible where progress is read. Pinned by `scripts/verify-status-core.test.js`.
2. Two of the claims were re-pinned for real this round — `addLRSuffix2` and `addMMR2Suffix`, the only
   two of the 128 that no test named at all — read line by line against `CharAnimations.cpp:2246–2309`
   and `:2512–2583` and covered by `r1858-charanimations-suffix2.test.js` (12 tests).

## The remaining 126

A name scan (does any test file mention the symbol?) splits them 110 mentioned / 16 unmentioned. That
scan is a **pre-filter, not evidence**: the CharAnimations suffix family is exercised through helper
closures defined outside the `test()` blocks, so a name match cannot show that an assertion covers the
branch — exactly the mistake GS-2 recorded. Each file therefore gets its own read:

| File                 | Plan                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `CharAnimations.js`  | **done r1859** — all 29 re-pinned (below)                                                                          |
| `Actor.js` (55)      | sliced by cluster (identity/animation, state, palette, quick slots …) against `actor-*.test.js` and the round pins |
| `GameControl.js`     | **done r1860** — all 31 re-pinned (below)                                                                          |
| `Projectile.js` (11) | four have no test at all (`AddTrail`, `DrawExplosion`, `DrawLine`, `DrawPopping`) — audit then pin                 |

The two rules the conversions follow: a marker is re-pointed only after the named test's assertion is
read in the same session, and a claim that turns out to be false is re-worded to `reviewed against
upstream` (or dropped) and recorded in `docs/engine/found-issues.md` — never silently deleted.

## r1859 slice — CharAnimations, all 29 re-pinned

One read of `charanimations-lrsuffix.test.js` (361 lines) decided 24 of them: it calls each suffix
builder through `CharAnimations.prototype.<name>.call(...)` with a fake `this` and asserts the
`{dest, cycle, equipData}` triple, and covers `getAnimResRef`'s `ONE_FILE`/`BIRD`/`FRAGMENT` arms,
`getPartPalette`'s four palettes, `getShadowPalette`, the `Get*EquipmentRef` prefix rules and
`maybeUpdateMainPalette`'s copy-not-reference law.

| Marker                                                                                                                                                                                                                                       | Pinned by                                                 | Note                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AddFF2Suffix`, `AddFFSuffix`, `AddHLSuffix`, `AddLR3Suffix`, `AddLRSuffix`, `AddMHRSuffix`, `AddMMRSuffix`, `AddSixSuffix`, `AddTwoFileSuffix`, `AddTwoFiles5Suffix`, `AddTwoPieceSuffix`, `AddVHR2Suffix`, `AddVHR3Suffix`, `AddVHRSuffix` | `charanimations-lrsuffix.test.js`                         | one or more arms each                                                                                                                                                        |
| `AddLR2Suffix`                                                                                                                                                                                                                               | `charanimations-lrsuffix.test.js` + `r1859-…-lr2.test.js` | was a **single** ready-orient arm; r1859 added all five cycle blocks and the `g1e` gate (which reads the halved orient: `orient >= 8`, not 4)                                |
| `AddNFSuffix`                                                                                                                                                                                                                                | `r1674-wave10-lowbatch2.test.js`                          | two stance arms via the shared prefix table                                                                                                                                  |
| `AddPSTSuffix`                                                                                                                                                                                                                               | `r1455-parity-log-gaps.test.js`                           | the default arm's spliced `stc` prefix + the DEBUG log                                                                                                                       |
| `GetAnimResRef`, `GetAvatarStruct`, `GetAvatarsCount`, `GetEquipmentResRef`, `GetLREquipmentRef`, `GetMHREquipmentRef`, `GetPartPalette`, `GetShadowAnimation`, `GetShadowPalette`, `GetVHREquipmentRef`, `MaybeUpdateMainPalette`           | `charanimations-lrsuffix.test.js`                         | dispatch + table laws                                                                                                                                                        |
| `SetHelmetRef`, `SetWeaponRef`, `SetOffhandRef`                                                                                                                                                                                              | `r1859-charanimations-refs-and-lr2.test.js`               | **no test named them at all**; read against `CharAnimations.cpp:407–437` — store ref, `DropAnims()`, null exactly one palette slot on both arrays (the neighbours untouched) |

All 29 match the oracle; no code changed. `CharAnimations.js` now has **zero** prose claims.
Verified 737 → **768**, prose backlog 128 → **97** (Actor 55, GameControl 31, Projectile 11).

## r1860 slice — GameControl, all 31 re-pinned (five had no direct pin)

GameControl's claims were the hardest of the three files because its helpers are dispatched from
`onMouseUp`/`updateCursor`, so a test can exercise a method without ever naming it. The scan therefore
looked for **call sites** (`gc.<name>(`, `prototype.<name>(`), printed the enclosing `test()` title for
each, and five came back with nothing behind them:

| Method               | Oracle       | What was missing                                                                                                                                                                                                           | Pinned by                         |
| -------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `TryToTalk`          | `:1978–1991` | no test at all — including the two early returns (a `SEX_ILLUSION` speaker, a `puppetRef` param-3 effect) that keep an illusion from starting a dialogue                                                                   | `r1860-gamecontrol-prose.test.js` |
| `UpdateTargetMode`   | `:2667–2670` | no test at all (one line: re-apply the current mode)                                                                                                                                                                       | same                              |
| `GetFormationPoints` | `:231–239`   | reached only through `CommandSelectedMovement`; the **accumulating** vector (each point dodges the ones already placed) had no pin                                                                                         | same                              |
| `InitFormation`      | `:2139–2152` | reached only through `OnMouseDown/Up`; both guard halves, the angle source and the `IE_CURSOR_USE` write                                                                                                                   | same                              |
| `PerformActionOn`    | `:2552–2648` | reached only through `OnMouseUp`; the EA derivation (`EA_EVILCUTOFF`/`EA_GOODBUTRED`/`EA_CHARMED`), the five target-mode overrides, the single `ValidTarget` gate and the "don't reset for Cast with a spell pending" rule | same                              |
| `CreateMovement`     | `:259–286`   | named only in a header comment; the append/run/fallback ladder, the travel-distance hack (`MAX_TRAVELING_DISTANCE/10`) and `commandActor(action, !append)`                                                                 | same                              |
| `TooltipText`        | `:1193–1250` | the only `tooltipText` any test named was `Button`'s; the four skip arms, `MC_NO_TOOLTIPS`, the invisible non-party rule, the party `hp/maxhp` vs `?` rule and the PST name source                                         | same                              |

The remaining 24 had a titled test naming the law (`gamecontrol-thief`, `-selection`, `-handle`, `-cursor`,
`-casting`, `-movement`, `-region`, `-formation`, `-input`, `-draw`, `-actions`, `r1609-…-door-defend`,
`r1755-wave14-b6b`, `gui-cursor`, `r1332-verify`, `time`, `boot-scripts`) and were re-pointed to it.

One port-side detail worth recording: `hasFeature` takes a **feature id** (`GFFlags.ONSCREEN_TEXT` = 43,
`PST_STATE_FLAGS` = 53), not a bit — the first draft of the tooltip pin used `(features & f)` and passed by
accident because `43 & 53 ≠ 0`. The pin now asserts the two ids independently (`Minsc\n12/34`,
`PST-NASM\n12/34`, `PST-NASM: 12/34`).

All 31 match the oracle; no code changed. `GameControl.js` now has **zero** prose claims.
Verified 768 → **799**, prose backlog 97 → **66** (Actor 55, Projectile 11).

## r1861 slice — Projectile, all 11 re-pinned (five needed fresh pins)

`DrawTravel`, `DrawingRegion`, `createAnimations`, `createCompositeAnimation`,
`createOrientedAnimations` and `Draw` are genuinely pinned by `projectile-draw.test.js` /
`projectile-composite.test.js` / `final-laws.test.js` (assertions on the flag mapping, the clamp, the
mirror map and the `animArea` union). The five that were not:

| Method          | Oracle       | What was missing                                                                                                                                                                   | Pin                                                                                                             |
| --------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `AddTrail`      | `:650–680`   | no test at all: the VEF/single-object early returns, the `PEF_TINT` path (`Tint = palette32[PALSIZE/2]`, `Transparency                                                             | = COLOR_MOD`), the seven gradients at `4 + i*PALSIZE`, and the `GetSequenceDuration(defaultTicksPerSec)` return | `r1861-projectile-prose.test.js` |
| `DrawChildren`  | `:1455–1461` | only ever reached through `drawExplosion` — and the new explosion pin **stubs** it, which witnesses the caller, not the child loop                                                 | same                                                                                                            |
| `DrawExplosion` | `:1808–1821` | children-then-sparkle order, the `PAF_FRAGMENT` gate, the viewport-space point and the `(0, ExplColor, SPARKLE_EXPLOSION, pos, FragAnimID, ZPos)` argument order                   | same                                                                                                            |
| `DrawLine`      | `:1850–1870` | one blit **per path segment**, `pos - vp.origin - (0, ZPos)`, and the timestop rule (`LastFrame` + `GREY` unless `PTF_TIMELESS`)                                                   | same                                                                                                            |
| `DrawPopping`   | `:1902–1928` | the three-arm pop cycle: timestop blits and returns, the forward pass flips `playReversed`/rewinds/`PEF_UNPOP` at the end, the reversing pass draws the shadow and clears the flag | same                                                                                                            |

All five match the oracle. `Projectile.js` now has **zero** prose claims;
`811 mechanical ports / 810 verified`, backlog **55** — every one of them in `Actor.js`.

## r1862 slice — Actor, 41 of 55 re-pinned, 14 held back

`Actor.js` is the largest file in the sweep and the one where a name scan is least trustworthy: several
of its methods have same-named siblings in other classes (`addAnimation` exists on `Map`, `setGradient`
on `Projectile`, `tooltipText` on `Button`). The scan therefore required all of:

1. the test file **imports `Actor`** (so it can construct one),
2. a call site with an **actor-shaped receiver** — `Actor.prototype`, `actor`, `a`, `pc`, `npc`, `cre` … —
   which excludes `map.addAnimation(` and `projectile.setGradient(`,
3. an enclosing `test()` title that **names the method**.

That passed 41, and a spot-read of the suspicious ones (`ResetMC`'s V2_2/class-index arms, `SetupFist`'s
monk override, `SetColorMod`'s `0xff` global + the `00xx0yyy → 000xxyyy` remap and its invalid-bits
reject) confirmed the titles describe real, asserted laws rather than incidental calls.

**Held back (14)** — no actor-shaped titled call site, so they need a pin before their marker can count:

`AddAnimation`, `CreateDerivedStats`, `DisplayStringOrVerbalConstant`, `DropItem`, `Gemrb2IWD2Qslot`,
`GetActionButtonRow`, `GetArmorSound`, `GetItemSlotInfo`, `PlayCritDamageAnimation`, `ReinitQuickSlots`,
`SetMCFlag`, `TouchAttack`, `TryToHideIWD2`, `UnlockPalette`.

Verified 810 → **851**; backlog 55 → **14**, all in `Actor.js`.

## r1863 slice — seven of Actor's last fourteen

| Method                          | Oracle         | Law pinned                                                                                                                                                                                         |
| ------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DisplayStringOrVerbalConstant` | `:3613–3621`   | a resolvable strref prints with `DSF_CONSOLE                                                                                                                                                       | DSF_CIRCLE`; otherwise `VerbalConstant(vcStat, vcCount)`— and`vcCount` is forwarded, not defaulted |
| `Gemrb2IWD2Qslot`               | `:9099–9128`   | the whole gate (`qSlotTranslation && slotindex > 2`), the five 10-stride blocks, the `gemrb2iwd` table below 32, and 32+ returning unchanged while logging                                         |
| `GetArmorSound`                 | `:11765–11798` | the two silent arms, the BG `ARM_0<code><letter>` form with the **emulated empty suffix** at `idx == maxChar` (found by seeding until both arms appear), and the IWD `a_lthr/a_chain/a_plate` sets |
| `PlayCritDamageAnimation`       | `:2420–2430`   | `crits` column 1 lookups, `AA_PLAYONCE                                                                                                                                                             | AA_BLEND`, `-1` gradient, height 45, and the npos / missing-table no-ops                           |
| `SetMCFlag`                     | `:4093–4098`   | `SetBits` then `SetBase(IE_MC_FLAGS, …)` for OR and NAND                                                                                                                                           |
| `DropItem`                      | `:5937–5948`   | the merged resref/slot overloads and the re-init **only** on a successful drop                                                                                                                     |
| `UnlockPalette`                 | `:2313–2318`   | no anims → no-op; else `paletteLocked = false` and `SetColors(&Modified[IE_COLORS])`, seven entries                                                                                                |

All seven match the oracle. Verified 851 → **858**; 7 claims left (`AddAnimation`, `CreateDerivedStats`,
`GetActionButtonRow`, `GetItemSlotInfo`, `ReinitQuickSlots`, `TouchAttack`, `TryToHideIWD2`).

## r1864 slice — AddAnimation, GetActionButtonRow, GetItemSlotInfo (and a real finding)

Two were clean and are now pinned (`AddAnimation`'s independent `AA_PLAYONCE`/`AA_BLEND` flags with
`SetPalette(gradient, 4)` and the `-1` skip; `GetActionButtonRow`'s create-stats → init-buttons →
translate-every-slot sequence).

`GetItemSlotInfo` was **not** clean: `Actor.cpp:5981` and `:5987` both call
`gamedata->FreeItem(itm, slot->ItemResRef, false)` and the port called neither. See the A-2 row in
`found-issues.md`; both releases are now in place, with a pin that checks one release per call on each
exit and none when `GetItem` failed.

Verified 858 → **861** of 862; 4 claims left (`CreateDerivedStats`, `ReinitQuickSlots`, `TouchAttack`,
`TryToHideIWD2`).

## r1865 slice — TouchAttack and TryToHideIWD2

Both are single-purpose rolls and both match the oracle exactly; neither had a test naming it.

| Method          | Oracle         | Laws pinned                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TouchAttack`   | `:11853–11897` | the `PEF_TOUCH` and caster guards; the natural-1 failure; the crit-success window `roll >= sides - CRITICALHITBONUS` closed by `STATE_CRIT_PROT`; the attack type from `pro.form` (`MELEE` 1, even 2 = ranged, else 0 = fist); and both comparison directions (`fail = toHit + roll < defense`, reversed by `IsReverseToHit`)                                                                                          |
| `TryToHideIWD2` | `:11171–11243` | the `GA_NO_*` query with the EA side bit added (`EA_EVILCUTOFF` → `NO_ENEMY`, `EA_GOODCUTOFF` → `NO_ALLY`) at `GetVisualRange()/2`; the `STATE_CANTSEE` and observer-half-range skips; the seen arm (`hideFailed` reason 1 → ROLL8, skill/DC/roll); the stationary early return; the move-silently loop with the deaf/`CANTLISTEN` skips and the heard arm (reason 2 → ROLL7); the `ROLL2` success line in `LIGHTGREY` |

`hideFailed` is module-private, so both failure arms are observed through the 3rd-edition message it
prints (`ROLL8` / `ROLL7`) rather than through a stub — which is also why the pins set `third`.

Verified 861 → **863** of 864; two claims left (`CreateDerivedStats`, `ReinitQuickSlots`).

## r1866 slice — the last two, and the sweep is closed

| Method               | Oracle         | Laws pinned                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CreateDerivedStats` | `:10586–10647` | `ResetMC` first, then the 3rd-edition or BG derivation; the HoF gate (`!InParty && HOFMode && !(MC_HOF_UPGRADED \| MC_NO_NIGHTMARE_MODS)`); summons `2*hp+20` vs others `3*hp+80`; the BG block (APR +2 half-attacks, `ToHit.HandleFxBonus(5, true)`, `2*xp+1000`, gold +75, levels +12, every save −1) and the IWD2 block (+10 to the seven stats, +12 per class level, `SPECF_DRIVEN`); the zero-value guards |
| `ReinitQuickSlots`   | `:5993–6099`   | the `!PCStats` no-op; reverse iteration (`while (i--)`); ACT_WEAPON1-4 → `CheckWeaponQuickSlot` and no slot reset; ACT_QSLOT1-5 → `GetQuickSlot()+0..4`; the IWD2 60–64 block; empty → `0xffff/0xffff`, stale slot/header → `(slot, 0)`; the always-present checks 0 and 1, the `weapSlotCount` walk, and the ACT_WEAPON3/4 disable tail                                                                        |

Both match the oracle. One shared-id trap worth recording: `IE_CR` and `IE_XPVALUE` are **both stat 43**
(`Actor.h`), so a test that presets CHA/CR before the HoF xp block silently changes the xp it measures —
the first draft of the pin did exactly that (`1018` instead of `1200`).

**Sweep closed.** 130 invisible claims found (r1858), 130 converted, 18 methods given their first pin,
1 real divergence fixed (A-2). Final `verify-status`: **866 mechanical ports, 0 unchecked, 1 reviewed,
865 verified, 0 unsupported, 0 prose claims.**
