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

| File                  | Plan                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `CharAnimations.js`   | **done r1859** — all 29 re-pinned (below)                                                                                    |
| `Actor.js` (55)       | sliced by cluster (identity/animation, state, palette, quick slots …) against `actor-*.test.js` and the round pins           |
| `GameControl.js` (31) | one read of `gamecontrol-*.test.js`; the six methods with **no** test (`TryToTalk`, `UpdateTargetMode`) are audit work first |
| `Projectile.js` (11)  | four have no test at all (`AddTrail`, `DrawExplosion`, `DrawLine`, `DrawPopping`) — audit then pin                           |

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
