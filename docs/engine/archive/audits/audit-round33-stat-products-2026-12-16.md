# Round 33 — a product before a division is the oracle's integer, not JS's float

**Date:** 2026-12-16 · **Scope:** every place the port multiplies an integer read (a stat, an EFF
parameter, an `IsVariable` word) and then divides, where GemRB's C++ multiplies two 32-bit integers
first. Read-only against the oracle ([`_refs_/gemrb-master/gemrb`](../../../../README.md), rule 11).

Rule 26's fourth bullet already says the law — "where C++ computes in `ieDword` (products before a
`/100`, sums that wrap), use `Math.imul(...) >>> 0` and say so" — and
[`integer-law.md`](../../mechanics/runtime/integer-law.md) states it. Two rounds have now fixed one
instance at a time (round 30's `AddExperience` product, row `C-F2` in
[`found-issues.md`](../../found-issues.md)). This round asks the mechanical question instead: **which
lines still write such a product in float, and can a gate see them?**

## Method

Three steps, all reproducible from [`grb-tmp/round33/stat-products/`](../../../../grb-tmp/round33/stat-products)
(gitignored, rule 16):

1. **Surface scan** — `p00a-surface.mjs`: every non-comment line under `packages/engine/src` whose
   text has `*` … `/ <digits>` (a product followed by a division) and no `imul`. **117 lines.**
   Read them all; most are geometry (`Region` scaling), audio (`MIX_MAX_VOLUME`), importer pixel
   weights (`PVRZ`/`PNG`) or `Math.PI` trigonometry, where float is the port's own law.
2. **Narrowed scan** — `p00b-narrowed.mjs`: the same shape whose expression also reads an
   integer-typed operand (`Parameter1`, `Parameter2`, `IsVariable`, `Modified[...]`,
   `getBase`/`getStat`/`getSafeStat`) and has no `>>> 0`/`imul` wrap. **8 lines, 2 files.**
3. **Behavioural probes** against the real code paths, not the expression:
   `p01-blur-offset.mjs` (128 points), `p02-maxhp-percent.mjs` (12 points),
   `p03-condition-and-buffet.mjs` (8 points).

Pre-fix totals: **148 assertion points, 80 matched, 68 mismatched** — every mismatch an unsigned or
`int` product that the port evaluated exactly. Post-fix: **148/148 matched.**

| probe                                                      | points | matched pre-fix | mismatched pre-fix | post-fix |
| ---------------------------------------------------------- | -----: | --------------: | -----------------: | -------: |
| p01 blur offsets (`Actor.updateDrawingRegion`)             |    128 |              67 |                 61 |  128/128 |
| p02 `MaximumHPModifier` type 2 (`FXOpcodes.cpp:1694–1698`) |     12 |               9 |                  3 |    12/12 |
| p03 `HPPercentLT` + `WingBuffet`                           |      8 |               4 |                  4 |      8/8 |

## Findings

| id     | sev | port location                                                                                                    | oracle cite                         | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | status        |
| ------ | --- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| SP33-1 | P4  | `plugins/FXOpcodes/handlers.js:5735` (`fxMaximumHpModifier`, type 2 non-permanent current-HP arm)                | `FXOpcodes.cpp:1702`                | `GetSafeStat(IE_HITPOINTS) * fx->Parameter1 / 100` is an **unsigned** product (`GetSafeStat` → `ieDword`, `Parameter1` → `ieDword`), so it wraps at 2^32 and divides unsigned. The port multiplies in float: measured `hp=100, Parameter1=0xFFFFFFFF` → port `4294967295`, oracle `42949671` (clamped to 32767 by `ClampStat`, `Actor.cpp:2505–2522`, reached through `SetBase` `:2563`); `hp=100, Parameter1=0x028F5C29` → port `42949673` → clamped 32767, oracle **0** (a "−100%" max-HP effect instead _adds_ HP); `Parameter1=0xFFFFFFCE` → port `4294967246`, oracle `42949622` → 32767. Three of the probe's twelve points diverge; the clamp is part of the reference, which is why only the _computed_ argument, not the stored value, is the defect. The sibling line above it (the `NewStat(MAXHITPOINTS)` arm) already wraps with `Math.imul`, which is why only one arm was wrong. This is row `C-F2`'s second half. | fixed (r2123) |
| SP33-2 | P4  | `core/Scriptable/Actor.js:6389–6390`, `:10604–10605` (blur sprites in `draw`, blur box in `updateDrawingRegion`) | `Actor.cpp:8644–8645`, `:8783–8784` | `(OrientdX[face] * (int) Modified[IE_MOVEMENTRATE]) / 20`: the oracle **casts the stat to `int`** and multiplies in `int`, so the product wraps and the division truncates toward zero. The port multiplied the unsigned stat in float. Measured 61/128 (faces × rates) diverge for any movement rate whose bit 31 is set or whose product overflows — e.g. `MOVEMENTRATE = 0xFFFFFFF6` at face 4 → oracle `-15`, port `0`; at face 12 → oracle `0`, port `-6442450929`: a drawing region **six billion pixels wide**, which the host then tries to composite.                                                                                                                                                                                                                                                                                                                                                                    | fixed (r2123) |
| SP33-3 | P4  | `plugins/FXOpcodes/handlers.js:4632` (`fxCastSpellOnCondition`, `COND_HP_PERCENT_LT`)                            | `FXOpcodes.cpp:6620–6622`           | `GetBase(IE_HITPOINTS) < (fx->IsVariable * GetStat(IE_MAXHITPOINTS)) / 100` — the threshold is an unsigned product, so it wraps. Port float: with `IsVariable = 0x028F5C29` and `maxhp = 100` the oracle's threshold is **0** (never satisfied) while the port's is 42949673 and the stored spell fires. Measured 1/4 vectors divergent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | fixed (r2123) |
| SP33-4 | P4  | `plugins/FXOpcodes/handlers.js:5549–5550` (`fxWingBuffet`)                                                       | `FXOpcodes.cpp:6810–6811`           | `coords[dir][i] * (signed) fx->Parameter1 * ticks / 16` (and `/12`): two nested `int` products, each wrapping. The port wrote floats and moved the actor by ±1e9 pixels: measured `Parameter1 = 0x40000000, ticks = 1, dir = fixed(4)` → oracle leaves the actor in place (`newpos == Pos`, so `FX_APPLIED` without a move), port teleports it to x = −1073740824. 3/4 vectors divergent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | fixed (r2123) |

### Reachability

None of the four needs a shipped-install coincidence to _be wrong_, and none was reachable from the
data shipped in `_blobs_/` in the vectors measured:

- **SP33-1** needs `Parameter1` large enough that `hp × Parameter1 ≥ 2^32` (with `hp ≤ 32767`, that is
  a percentage above ~131 072) or a percentage whose `ieDword` sign bit is set. Shipped max-HP
  percentages are three-digit. Latent.
- **SP33-2** needs `MOVEMENTRATE`'s bit 31 set (a movement rate of `0xFFFFFFF6`, i.e. −10 — what a
  negative `MovementRateModifier` _could_ store) or a product past 2^31 (needs `MOVEMENTRATE ≥
214 748 365` on a `OrientdX` of ±10). Shipped rates are 1–30. Latent — but its failure mode is not:
  a wrapped rate produces a gigantic `drawingRegion`, which is a rule-21 retention hazard, not only a
  wrong offset.
- **SP33-3** same as SP33-1, on `IsVariable`.
- **SP33-4** needs `|Parameter1 × ticks|` past 2^31; a "_strength_" parameter is a percentage.

The point of the round is the class, not the four sites: **a C++ product narrows where C++ says it
narrows, and the port must write that narrowing**, whether or not today's data can reach it
(`TIM25-F1…F3`, `EXP30-2` are the same decision).

## The gate

The shape is mechanically visible (step 2 above finds exactly the eight lines), so it becomes the
third audit of [`scripts/check-ie-numbers.mjs`](../../../../scripts/check-ie-numbers.mjs) at a
**ratchet of zero**: a stat/parameter product followed by a division must carry `Math.imul` (a
wrapped product) or a `>>> 0` (an unsigned one), or the gate names the file and line.

Deliberately outside the gate, and why:

- **`Math.trunc(a / b)` vs `Math.floor`.** Only the _product_ is the law; the division's rounding is
  handled per site (the oracle's `int / int` truncates toward zero, both blur and buffet sites now say
  so in place).
- **Lines whose product is a geometry/audio computation** (the other 109 of the 117). They are not
  `ieDword` arithmetic; the narrowed operand list is what separates them, and widening the list is how
  a future round adds a class.
- **Products through a local** (`const hp = getBase(...); (hp * p) / 100`) — the gate reads one line of
  text, so it cannot follow a binding. Recorded as a known blind spot; the narrowed scan is the tool
  for re-auditing by hand.

## Not measured / limits

- No reachability census over the shipped EFF/ITM/SPL population: the install is BIF-packed and this
  round did not build a dataset walker, so "latent" above means _these parameters are absent from the
  percentage-shaped data the docs already measured_, not a counted zero.
- The blur probe drives `updateDrawingRegion` (real path) but `Actor.draw`'s blur sprites can only be
  reached with a drawing stub; both sites now share one expression, and the gate covers the file, so
  the second site is pinned by construction rather than by a rendered frame.
- Clamping (`clampStat`) is not part of this round; `p02` compares the post-clamp values and notes where
  the saturation, not the product, decides the answer (the `MAXHITPOINTS` arm saturates at 32767 on both
  sides).
