# Actor.js — the nine methods no test named (2026-12-06, r1856)

Phase 4 §7.2 item 3, first slice. `Actor.js` has 340 methods; 331 are named by a suite, nine are not:
`getDisarmingTrap`, `resetAttackProjectile`, `getShamanLevel`, `forceOverrideAction`,
`changeSorcererType`, `createDerivedStatsIWD2`, `initStatsOnLoad`, `setFeat`, `dumpMaxValues`. Each is
read here against `Actor.cpp`/`Actor.h` and pinned.

Ordering note (rule 20): the one divergence (A-1) was fixed in this round minutes before this file was
written; nothing else changed, and the row records the exact difference.

## Rows

| id  | Port                                    | Oracle                          | Verdict                                                                                                                                                                                                                                                                                                                              |
| --- | --------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A-1 | `forceOverrideAction`                   | `ForceOverrideAction`           | **fixed** — the null-action guard returned silently; upstream asserts (Actor.cpp:3932) and a release build would dereference. The port now logs a WARNING naming the action string (rule 12). The rest matches: `Stop()` then `AddAction()`, no separate queue clear (Stop owns that)                                                |
| A-2 | `setFeat`                               | `SetFeat`                       | clean — the `idx >= Feat.count` refusal, `IE_FEATS1 + (feat >> 5)` and `1 << (feat & 31)`, `SetBits` with the caller's op. Pinned at the word boundary (feat 32 in the next stat) and out of range                                                                                                                                   |
| A-3 | `createDerivedStatsIWD2`                | `CreateDerivedStatsIWD2`        | clean — the PC-class guard, `pcf_level`, `(thiefLevel + 1) / 2` (integer), the per-slot `classesiwd2` sweep with `GetClassLevel(i) + 1 - turnLevelOffset[cls]` summed only when positive, then the two BaseStats writes                                                                                                              |
| A-4 | `initStatsOnLoad`                       | `InitStatsOnLoad`               | clean — `SetAnimationID` first, then DEAD → TWITCH + deactivate + `IF_REALLYDIED`, else SLEEP → SLEEP, else `IE_ANI_TWO_PIECE` → EMERGE + `SetWait(15)`, else AWAKE; then `CreateDerivedStats`, the `IE_CON` refresh before `GetHpAdjustment`, `SetBaseHP(base + adjustment)`, `SetupFist`, `Modified = BaseStats`, `AddBonusSpells` |
| A-5 | `changeSorcererType`                    | `ChangeSorcererType`            | clean — bookTypes 2/3/5 → `1 << IE_SPELL_TYPE_WIZARD` (1) / `1 << IE_SPELL_TYPE_PRIEST` (0) / `1 << IE_IWD2_SPELL_SHAPE` (10), with the 3E `iwd2SPLTypes[classIdx]` substitution, out-of-range → 0, then `SetBookType`                                                                                                               |
| A-6 | `getShamanLevel`                        | `GetShamanLevel` (h:1021)       | clean — `ISSHAMAN` is 11 (Actor.h:192), the seam falls back to `getClassLevel(11)`                                                                                                                                                                                                                                                   |
| A-7 | `getDisarmingTrap` / `setDisarmingTrap` | h:1092–1093, cpp:11574–11578    | clean — an `ieDword` (`>>> 0`), so `-1` reads back as `0xffffffff`                                                                                                                                                                                                                                                                   |
| A-8 | `resetAttackProjectile`                 | `Actor.h:711`                   | clean — clears `attackProjectile`                                                                                                                                                                                                                                                                                                    |
| A-9 | `dumpMaxValues`                         | `Actor.cpp:4991–5000` (`#if 0`) | clean — logs through the `stats` symbol table (`getValue`), one DEBUG line per `MAX_STATS` entry, and is silent when the table is missing. Kept as a debug helper because the port keeps the `#if 0` bodies other rounds rely on for `dump` parity                                                                                   |

## Coverage added

`r1856-actor-unmentioned.test.js` (8 tests): the unsigned disarm id, the projectile reset and the class-11
shaman fallback plus its seam, `forceOverrideAction`'s two outcomes (with the new log), the full
`sorcerer` mask matrix including the 3E substitution and both refusals, the derived-stats guard and the
two computed values, all four `initStatsOnLoad` branches with the hp composition, the feat word boundary
and out-of-range refusal, and `dumpMaxValues` with and without a symbol table.

## Open

Nothing. Verified **720 → 729**, unsupported 0.
