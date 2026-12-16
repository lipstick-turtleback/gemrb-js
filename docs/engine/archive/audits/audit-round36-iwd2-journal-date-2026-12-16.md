# Round 36 — the IWD2 journal's date arithmetic (the twin of JRN30-1)

**Date:** 2026-12-16 · **Method:** targeted check of the _second_ home of the journal date law,
found by sweeping the port for truncating divisions in the Python-sourced layer (`Math.trunc(x / y)`
under `packages/engine/src/GUIScripts/`), then comparing each hit with its oracle line.

## The finding

Round 33 fixed `JRN30-1` in the **bg2** copy (`GUIScripts/GUIJRNL.js`): Python's `//` floors and
`%` is non-negative for a positive divisor, while `int(a / b)` truncates — the port had used
`Math.trunc`/JS `%` throughout, so a `GameTime` whose signed projection is negative (the engine
hands the window an `int`, `GUIScript.cpp:5055–5057`) printed a negative HOUR and day-and-month.

`GUIScripts/iwd2/GUIJRNL.js` is the **same law in the IWD2 script** (`iwd2/GUIJRNL.py:27,66–69`)
and still had the defect:

| port line | port                                   | oracle (`iwd2/GUIJRNL.py`)                          | verdict                                                       |
| --------- | -------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------- |
| `:51`     | `Math.trunc(STARTTIME / 4500)`         | `:27` `Table.GetValue("STARTTIME","VALUE") // 4500` | **divergent** — `//` floors; `Math.trunc` truncates           |
| `:99`     | `Math.trunc(je.GameTime / 4500)`       | `:66` `je['GameTime'] // 4500`                      | **divergent** — the JRN30-1 shape                             |
| `:100`    | `Math.trunc(hours / 24)`               | `:67` `int(hours/24)`                               | correct — `int()` truncates                                   |
| `:101`    | `Math.trunc(days / 365)`               | `:68` `int(days/365)`                               | correct                                                       |
| `:102`    | `Math.trunc(startTime + (days % 365))` | `:69` `int(StartTime) + days % 365`                 | **divergent in the `%`** — Python's remainder is non-negative |
| `:103`    | `hours % 24`                           | `:71` `hours % 24`                                  | **divergent** — same                                          |

So IWD2 shows `HOUR -7` where the oracle prints `HOUR 17` for a tick count of `0xFFFFFF01`
(measured: see the pin), and a negative `DAYANDMONTH` where the oracle's is `364`.

**Reachability.** The same as JRN30-1's: it needs a `GameTime` past 2³¹ ticks (1 657 days of
unpaused play) or a hand-made GAM — weak in practice. Severity **P4**, and it is recorded rather
than dismissed because it is the _second_ copy of a law round 33 fixed in one home only: the
recurrence, not the arithmetic, is what makes it worth a row (rule 27's "retire the old law").

## Fix shape

Mirror the bg2 fix in the IWD2 module: `Math.floor` where the oracle writes `//` (the seed and
`hours`), a non-negative modulo for `HOUR`/`dayandmonth`, and keep `Math.trunc` where the oracle
writes `int(...)` (`days`, `year`). The date math moves into an exported `getGameTime` — the bg2
module's shape — so the law is pinned directly instead of through a window.

## Two more families checked in the same round (clean)

- **`(signed)`/`(int)` stat reads**: the oracle casts `GetStat`/`GetBase`/`GetSafeStat` at 9
  sites (`Actor.cpp:2842,3301,4467,7020,7531,7534,7700,10872,10876`) and `BaseStats[]`/
  `Modified[]` at 6 — every port counterpart already narrows (`| 0`, `signedStat`, `Math.imul`),
  read site by site: the Improved Haste switch, the saving throw, the min-HP clamp, the physical
  speed negation, both critical-hit-bonus reads, the resistance read and the two luck reads.
- **The slot matrix and the alias law**: `SlotTable` (`core/Interface.js:100–190`) against
  `Interface.cpp:2730–2800` line by line — the `slotEffects == 100` alias test, the `i = row`
  re-assignment (which writes an alias row's columns into _itself_, an upstream quirk the port
  keeps), the always-written `slot` field and the effects-driven `Inventory` registration all
  match. No divergence.

## Not measured

- A live IWD2 install: `_blobs_/` carries BG2:EE only, so the vectors below come from the oracle
  text with `years.2da`'s seeds supplied by the test, not from a boot. The real-data `gui-journal`
  tests cover the bg2 seeds.
- The bg2 copy was **not** re-audited: round 33's `JRN30-1` pin is the evidence for it, re-run here
  and green.
