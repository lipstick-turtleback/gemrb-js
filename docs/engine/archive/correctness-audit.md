# Constant-table correctness audit

Date: 2026-11-12 (round 230) · Method: compare each GemRB.js engine constant table
against the GemRB oracle headers (rule 1: GemRB wins for behavior) and IESDP. The
faithful full port surfaced one real inversion; the rest verified clean. This doc
records what was checked so later work cites it instead of re-reading upstream
(rule 10).

## Found & fixed

### FX_RESISTANCE was inverted (round 227) — REAL BUG

- GemRB.js had `NOT_RESISTABLE=1`, `CAN_RESIST_CAN_DISPEL=3`.
- GemRB `core/Effect.h:49–54` + IESDP `eff_v1` "Dispel/Resistance":
  `0=no resist/no dispel`, `1=CAN resist+dispel (rolls MR)`, `2=no resist/no dispel`,
  `3=no resist CAN dispel`, `4=EE bypass bounce`.
- Impact: the magic-resistance gate checked value 3 ("ignores resistance") instead
  of 1, so real BG2 damage effects (resistance=1) **never rolled MR**.
- Fix: table corrected to the GemRB/IESDP values; added `NO_RESIST_CAN_DISPEL` and
  `NO_RESIST_BYPASS_BOUNCE`; test fx-builder defaults that meant "not resistable"
  changed 1→0. All unit+data tests pass (demo targets have MR=0, so demo behavior is
  unchanged; real resistible effects now correctly roll MR).

## Verified correct (no change)

| Table                                    | GemRB.js     | Oracle                    | Result                          |
| ---------------------------------------- | ------------ | ------------------------- | ------------------------------- |
| `FX_TARGET` (0–9)                        | `spells.js`  | `Effect.h:21–30`          | ✅ exact match                  |
| `MOD_TYPE` (0–10)                        | `stats.js`   | `Actor.h:62–72`           | ✅ exact match (OR=9=MOD_BITOR) |
| `FX_DURATION` (0–11, 0x1000)             | `effects.js` | `Effect.h:33–46`          | ✅ exact match                  |
| `fx_equipped` (modes 2/5/8)              | `effects.js` | `EffectQueue.cpp:251`     | ✅ exact match                  |
| timing tables (relative/delay/triggered) | `effects.js` | `EffectQueue.cpp:253–300` | ✅ ported & cited               |

## Audit checklist for future tables

When porting or touching a constant table, diff it against the oracle header in the
same session and record the result here:

- opcode numbers → `unhardcoded/bg2/effects.ids` (hex) + `FXOpcodes.cpp` EffectDesc.
- action/trigger ids → `unhardcoded/bg2/action.ids` / `trigger.ids`.
- stat indices → `includes/ie_stats.h`.
- effect field offsets → IESDP `eff_v1/v2` + `EFFImporter.cpp`.
- any "mode"/"type" enum → the matching GemRB `#define` block (watch for inversions
  like the resistance table — the IESDP prose and the C `#define`s can disagree;
  GemRB's runtime `#define` is authoritative).
