# Ledger baseline — the method census vs the hand percentages (r1927)

Phase 0's exit criteria (§3.4) say the ledger must stop mis-describing the port. This round
ran the two measured tools that exist for that and compared them with the hand
`portPercent` values the report's "12,291 LOC remaining" is built from.

Commands (both guarded, output under `grb-tmp/`):

```sh
npm run mem:guard -- --limit 4G --label methods -- node scripts/port-methods.mjs
npm run port:depth --check      # part of npm run check
```

## 1. Every upstream method name resolves

```
TOTAL: 1259/1259 methods present, 0 missing across 20 class-based partial files
```

That is the whole class-based partial set — the 20 `.cpp` files whose methods the census can
resolve. Not one upstream method name is absent from the engine. The per-file lines are
unanimous: `100%` present, `missing=0`, next to hand `portPercent` values from 68 % to 99 %:

| upstream file                            | methods present | hand `portPercent` |
| ---------------------------------------- | --------------- | ------------------ |
| `core/Inventory.cpp`                     | 87/87 (100 %)   | **68 %**           |
| `core/GameData.cpp`                      | 49/49 (100 %)   | 70 %               |
| `plugins/TTFImporter/TTFFont.cpp`        | 4/4 (100 %)     | 75 %               |
| `core/Game.cpp`                          | 97/97 (100 %)   | 81 %               |
| `core/Scriptable/Container.cpp`          | 13/13 (100 %)   | 82 %               |
| `core/Scriptable/Door.cpp`               | 23/23 (100 %)   | 80 %               |
| `core/Scriptable/Highlightable.cpp`      | 12/12 (100 %)   | 87 %               |
| … (the remaining 13 files are 100 % too) |                 | 90–99 %            |

## 2. What that does and does not prove

**Proves:** no upstream method of those files is missing from the port — the "remaining
structural work" is therefore not absent code, it is the hand assessor's judgement that a
present body is thinner than its upstream counterpart.

**Does not prove:** body fidelity. `scripts/port-methods.mjs` matches _names_ (target file, a
relocated sibling module, or a folded port); a name that resolves says nothing about the body.
The verified/`reviewed` marker populations (966 / 1 of 967) are the fidelity measure, and they
are unchanged by this round.

## 3. The depth census agrees that percentages are assessments, not measurements

`port:depth --check` reports 0 drifted / 0 unmeasured, but its own table shows why depth must
not be read as parity: `core/GameScript/GameScript.cpp` measures **18.2 %** depth while the
ledger says 91 %. The port replaces that file's branch-heavy bodies with tables
(`ActionLinks`, `StatTriggerLinks` — 74 and 124 verified markers) and delegations, which the
census's branch/LOC ratio cannot see. Conversely `core/Inventory.cpp` measures 65.5 % depth
against a hand 68 % — the two _happen_ to agree there, and its ledger notes record every
slice as ported or verified through r1607.

So the three sources disagree file by file, and none of them is a substitute for reading the
file. The report's 91.4 % "realistic done" is an upper-bound-of-work estimate, not a
measurement.

## 4. Finding — LB-1

The hand `portPercent` of the class-based partial files lags the evidence recorded **in the
same ledger notes**. `core/Inventory.cpp` is the clearest case: its notes list slot statics,
the weight law, queries, add/remove/merge/destroy, store purchases, deplete/recharge, expiry,
`CopyFrom`, the equip/weapon slice (verified r1588/r1589), `CacheAllWeaponInfo` (r1589),
`TryEquipAll` (r1607) — every upstream function — while the record still says 68 %.

Recorded as **LB-1** in [`found-issues.md`](../../found-issues.md), `open`. The fix is a per-file
re-baseline: for each of the 20 files, read the ledger notes and the named tests, and raise
`portPercent`/`status` only where the note trail covers every function. That is deliberately
_not_ done wholesale here — a percentage raised without that reading would be a status claim
this round cannot support.

## 5. Product

- §9.2's remaining items verified (see the plan): `Actor::CheckOnDeath`/`DestroySelf` are
  ported and pinned (`r1553-actor-checkondeath.test.js`), and the "VVC rotated/sequenced"
  name has no upstream counterpart — the VEF/VVC phase machine (`P_ONSET/P_HOLD/P_RELEASE`,
  `SetPhase`, `UpdatePhase`) is ported in `ScriptedAnimation.js:53,301,506`.
- LB-1 recorded, with the per-file table above as its evidence.
