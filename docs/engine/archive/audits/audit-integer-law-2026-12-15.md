# Audit — the integer law: six sweeps for signedness and counter overflow (2026-12-15)

Scope: the owner asked for a _comprehensive_ answer to signed/unsigned and
overflow defects, with one worked symptom ("a +4 stat bonus turned strength into
67"). Six read-only readers took disjoint areas of the port and diffed them
against `_refs_/gemrb-master/gemrb`, each required to quote both lines and to give
the input on which the two laws disagree:

| area                                                                                              | verdict                                                                              |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| importers + writers (DLG · BCS · IDS · 2DA · INI · TLK · KEY · BIF, and every save/export writer) | **no defect**; the writer folds (`ByteWriter`/`DataStream` mask per width) are exact |
| stat storage and every raw stat write                                                             | **4 defects**, all one shape (a negative stored value compared as `ieDword`)         |
| scripting (triggers, actions, targeting)                                                          | 1 `needs-check`, 2 unreachable width slips; ~18k port lines verified                 |
| combat/effect arithmetic                                                                          | **2 × P1** (`int mod` vs `ieDword`), 1 P3, 2 P4                                      |
| GUI number formatting                                                                             | **1 P3** (a stat helper that did not narrow) + 2 real argument-drop bugs             |
| persistence (GAM/CRE/ARE writers, save, export)                                                   | 1 P4 (unsigned division in `ParseGameDate`)                                          |

The outcome is not a list of patches but [`mechanics/runtime/integer-law.md`](../../mechanics/runtime/integer-law.md):
stats are stored as `ieDword` bit patterns (`Uint32Array`), importers name the C++
type and never hand-roll a compound field, a ported function with a signed C++
parameter casts at entry, and `scripts/check-ie-numbers.mjs` fails when a new raw
stat write or hand-rolled point/size pair appears. The five rows below are what
the law caught; every one is fixed and pinned in `r2086-integer-law.test.js`.

## Findings

| id     | severity | subsystem · port location                                         | oracle cite                                                          | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | status      |
| ------ | -------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| ATTR-1 | P1       | engine · `core/Scriptable/CombatInfo.js:199` (AC), `:370` (THAC0) | `core/Scriptable/CombatInfo.h:42, 95` — `HandleFxBonus(int mod, …)`  | Both `HandleFxBonus` ports took the effect's `Parameter1` as an `ieDword`. Shipped data writes penalties as bit-31 parameters (`BLUN20.ITM` −4 THAC0 = `0xFFFFFFFC`; 37/146 opcode-54 and 41/182 opcode-0 effects are negative), so with `ReverseToHit` the AC/THAC0 total became ±4.29 e9: the carrier of a "THAC0 −4" weapon could never miss, the carrier of an AC penalty could never be hit. Fixed with `signedStat(mod)` at entry; real-data probe now yields 14/14 instead of −4294967292/−4294967282. | fixed r2086 |
| ATTR-2 | P3       | engine · `plugins/FXOpcodes/handlers.js:214`                      | `plugins/FXOpcodes/FXOpcodes.cpp:900` — `int bonus`                  | `HandleMainStatBonus` kept `fx.Parameter1` unsigned, so a −1 IWD2 ability drain compared as 4294967295 and never matched the `bonus < 0` arm; stacked drains then added up instead of only the strongest applying.                                                                                                                                                                                                                                                                                            | fixed r2086 |
| ATTR-3 | P4       | engine · `plugins/FXOpcodes/handlers.js:2153`                     | `plugins/FXOpcodes/FXOpcodes.cpp:3617` — `int gold = fx->Parameter1` | On the classic-bg1 `FixedMoraleOpcode == 0` path a negative gold parameter reached `AddGold` as 4294967295, turning a cost into +4.29 e9 party gold.                                                                                                                                                                                                                                                                                                                                                          | fixed r2086 |
| ATTR-4 | P4       | engine · `plugins/FXOpcodes/handlers.js:5643, 5709`               | `FXOpcodes.cpp:1632, 1700` — `ieDword * ieDword / 100`               | The maximum-HP percent arms multiplied in doubles, so a mod's ≥2³¹ "percent" gave a different number than C++'s wrap (and `ClampStat` then caps both at 32767). Fixed with `Math.imul(...) >>> 0`.                                                                                                                                                                                                                                                                                                            | fixed r2086 |
| ATTR-5 | P4       | engine · `core/GameScript/ScriptLinks.js:393, 395`                | `core/GameScript/Objects.cpp:644, 759` — `int hp = …`                | `WeakestOf`/`MostDamagedOf` and their siblings read HP without the narrowing cast, so a member stored below zero ranked as the strongest/least damaged instead of the opposite.                                                                                                                                                                                                                                                                                                                               | fixed r2086 |
| ATTR-6 | P3       | GUI · `GUIScripts/pst/GUIREC.js:191`                              | `GUIScripts/pst/GUIREC.py:442` → `GUIScript.cpp:6132–6136`           | The PST record sheet's stat helper was documented as `GemRB.GetPlayerStat` but called the raw `getStat`, so any effect-modified stat below zero printed its wrap: "AC vs. Slashing" showed `-4294967294` where GemRB prints `+2`. Fixed by narrowing above `0x80000000` inside the helper.                                                                                                                                                                                                                    | fixed r2086 |
| ATTR-7 | P3       | GUI · `GUIScripts/pst/GUIREC.js:776, 920`                         | `GUIScripts/pst/GUIREC.py:1018, 1173`                                | `pc.getStat(IE_TOHIT, 1)` / `pc.getStat(IE_LORE, 1)` dropped the base flag (the port's `getStat` takes one argument), so the level-up compared the table THAC0 against the _total_ and added lore onto the _modified_ stat. Fixed to `getBase`.                                                                                                                                                                                                                                                               | fixed r2086 |
| ATTR-8 | P4       | engine · `core/SaveGameIterator.js:91`                            | `core/SaveGameIterator.cpp:74` + `core/Interface.h:108`              | `hour_sec` is `unsigned int`, so `(int) GameTime / hour_sec` is an unsigned division; the port divided signed, giving a negative hour and "0 Days" for a GAM whose clock is below 2100 (classic BG1) or has bit 31 set.                                                                                                                                                                                                                                                                                       | fixed r2086 |

## The reported symptom

"Any stat +4 turns strength 18 into 67" does **not** reproduce through the ported
effect path: opcode 6 with `p=+4` on STR 18 yields 22, `p=+49` clamps at the
ability maximum of 25, and the percentile sub-stat (`IE_STREXTRA`) is never folded
into `IE_STR` (probe `grb-tmp/probe-str.mjs`; the 18/xx roll block in
`fx_strength_modifier` is dead code upstream too, because `Parameter2` is rewritten
to `MOD_ADDITIVE` before the test). What _is_ reachable and matches "67" is the
percentile display: a character at 18/63 who receives a `StrengthBonus` (opcode
0x60, which adds to `IE_STREXTRA`) reads 18/67 — correct behaviour, not a wrap. The
one genuine "small stat becomes huge" family is ATTR-1/2 above (bit-31 parameters
reaching `int` parameters), now fixed; if the 67 shows up again, the label that
prints it decides which of the two it is, and both are covered by the law.

## Checked and clean (do not re-audit)

- **Writer law.** `ByteWriter.u8/u16/u32/i16/i32` and `DataStream.writeWord/Dword`
  are exact `mod 2^n` folds (probe: `i16(-6)` → `fa ff`, `u32(-220)` → `24 ff ff ff`),
  so a pass-through field is bit-identical by construction. GAM/CRE/ARE/WMP/STO
  writers were compared field by field; the only clamps
  (`Game.js:311` `Math.max(0, …)`, `Game.js:1081` `Clamp(…, 200)`) are exactly
  `Game.cpp:1420, 1393`. Downed HP, negative AC/THAC0/luck/saves/resists, XP above
  2³¹, gold `0xFFFFFFFF` and strref `0xFFFFFFFF` all round-trip bit-exactly.
- **Stat primitives.** `clampStat`/`setStat`/`setBase`/`setBaseNoPCF`/`setBaseBit`,
  the `Modified − BaseStats` diff fold, `newStat`/`newBase`'s percent and
  multiplicative arms (`Math.imul(...) >>> 0` before `/100`), `MOD_DIVISIVE`
  guards, `pcf_*` families, `GetPlayerStat`'s `> 0x80000000` narrowing.
- **The ~20 explicit signed casts in the oracle** (`saves`, `MINHITPOINTS`,
  `CRITICALHITBONUS`, `resist_stat`, `LUCK`/`DAMAGELUCK`, `MORALE`, `FATIGUE`,
  `chp`, the MAXHP ratios, `apr`) each carry `| 0`/`signedStat` in the port; the
  sites that are deliberately _not_ folded (where C++ is signed) are correct as-is.
- **Scripting.** Variable compares' three-way signed/unsigned split, 20+ stat
  triggers in both directions, `ieDword` action parameters, the target-distance
  negation, `Range`/`XthNearest` bounds, `ParseBCS`'s `strtounsigned` widths.
- **Importers.** Every signed read outside CRE is one of six oracle lines, all
  matching; DLG/IDS/2DA/INI/TLK/KEY/BIF were checked field by field.
- **GUI.** BG2/EE record-sheet rows already routed through `getPlayerStat`;
  encumbrance, gold, charges, clock/date, progressbar and slider percentages.

## Reproduce

```sh
npm run check:ie-numbers                     # the gate: 2 ratchets, 0 new sites (row 31 of the gate table)
node --max-old-space-size=1024 --test packages/engine/test/r2086-integer-law.test.js
node --max-old-space-size=1024 --test docs/tests/runtime/integer-law.test.js   # the chapter
node --max-old-space-size=1024 --test scripts/check-ie-numbers.test.js
# the ATTR-1 probe (before/after the cast):
#   node --max-old-space-size=1024 grb-tmp/probe-p1.mjs
#   THAC0 total: 14 modified: 14   AC total: 14 modified: 14
```

## Artifacts

| What                                                | Where                                                                                                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The law a reader meets first                        | [mechanics/runtime/integer-law.md](../../mechanics/runtime/integer-law.md) — linked from the [mechanics index](../../mechanics/index.md) and paired with its chapter |
| Engine pins (storage, boundary, display)            | `packages/engine/test/r2086-integer-law.test.js` (5 cases)                                                                                                           |
| Chapter (the three mechanisms + the gate's own law) | `docs/tests/runtime/integer-law.test.js` (4 cases), registered in `docs/tests/README.md`                                                                             |
| The gate and its pin                                | `scripts/check-ie-numbers.mjs`, `scripts/check-ie-numbers.test.js` (3 cases); gate-table row 31, the last data gate (`verify-status --strict` closes the chain)      |
| Ledger + decision                                   | [found-issues](../../found-issues.md) `2026-12-15T18:20Z` · the `decisions.md` entry of the same date                                                                |
