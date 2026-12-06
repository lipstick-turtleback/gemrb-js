# Audit — `core/EffectQueue.cpp` (plan §4 item 1.6, first slice)

Round r1776. Census: `OpcodeRegistry.js`/`EffectQueue.js` **52.7 %** depth (was 50.7 %), 102 functions,
**0 unresolved**, 1 folded (`npm run port:depth -- core/EffectQueue.cpp`). Oracle:
`_blobs_/gemrb-master/gemrb/core/EffectQueue.cpp` (2521 LOC).

## 1. The census was measuring shims — fixed (D-4)

Four rows were paired with one-line wrappers that keep upstream's name while the real body sits in the
same file under another name:

| upstream                                                  | was measured against                            | real body                          |
| --------------------------------------------------------- | ----------------------------------------------- | ---------------------------------- |
| `match_ids` (`:180–240`, 53 LOC)                          | `match_ids` shim, 1 LOC (`EffectQueue.js:2222`) | module `matchIds`, 42 LOC (`:276`) |
| `GetStartOffset` (`Projectile`)                           | `getStartOffset` shim                           | `getStartOffsetFor`                |
| `FindNPC` (`Game`)                                        | `findNPC` shim                                  | `findRosterActor`                  |
| `GetWorldMap`/`GetTextFont`/… (`Interface`, `PathFinder`) | same shape (8 more rows)                        | the shared implementation          |

`planResolutions` now follows a bare `return otherName(...)` body to the definition it calls: bounded
to 4 hops (rule 21), never onto a definition another row owns by name (so a shared helper is not
double-counted), and member calls (`return this.foo()`) are not followed at all. Fourteen rows across
the census move to their real bodies; the three files whose depth changes are `EffectQueue` 50.7 →
52.7, `Projectile` 62.5 → 64.6, `Game` 51.7 → 51.9. Pins: two new tests in `port-depth.test.js`
(the follow itself, and the reserved-body refusal), mutation-checked.

## 2. `DecreaseEffect` is a closure, not a gap

`DecreaseEffect` (`:764–771`) is the immunity-decrement helper called six times in `TIMESTOP`'s
immunity chain. The port implements it inline as the `dec` closure inside `resolveEffect`
(`EffectQueue.js:1948`, cited) and the whole chain is ported: spell-level, school, secondary-type,
spell dec, spilltrap absorption. Recorded as a `FOLDED` entry with the closure's location; the file's
unresolved count is now 0.

## 3. What the remaining 28 flags are

- **`AddEffect` `:458–650` (158 LOC, 40 branches) — verified ported, mis-paired.** The port splits
  upstream's overload family: `addEffect(fx, insert)` is the queue insert (`:407–414`) and
  `addEffectToTarget(fx, self, pretarget, dest)` (`EffectQueue.js:1604`) is the whole target-type
  dispatch — every `FX_TARGET_*` case, the OWN_SIDE/OTHER_SIDE → PARTY rewrite, the caster-level
  fallback, the reverse fan-out order (r1648's RNG-stream fix) and the unknown-target log. The census
  pairs both overload rows to `addEffect` because the JS name matches; the dispatch body cites its
  lines as `(:522–529, 576–583)`, a **bare** span form the census's cite extractor does not read
  (see D-4 in the ledger — the fix was prototyped and measured, then held back).
- **`RemoveAllEffects` overloads (`:1421–1470`, `:1473–1500`) — verified ported, same collision.**
  The spell-source variant is `removeAllEffectsBySource` (`EffectQueue.js:904`) and it carries the
  full `EFFECT_SPECIAL_UNDO` reverse-effect chain (`0xffffffff - Parameter1`, `applyEffect`, the
  multi-ext-header warning, the marker-only early return). The timing variant is
  `removeAllEffectsByResource` (`:950`).
- **The UNCITED cluster** (`DecreaseParam1/3OfEffect`, `HasOpcode*`, `CountEffects`, `ModifyEffectPoint`,
  `CreateEffectCopy`, `Bonus*`, `MaxParam1`, `WeaponImmunity`, `CheckProbability`, `TriggeredEffect`,
  `IsLive`, `RemoveAll*`, `GetNextEffect`, `ResolveEffect`) — 15 of the 19 are **richer** in JS than
  upstream (e.g. `DecreaseParam3OfEffect` 16 LOC/6 branches vs 18/2, `BonusAgainstCreature` 23/15 vs
  5/1, `RemoveAllDetrimentalEffects` 25/12 vs 2/0): the wrappers were expanded inline rather than
  delegating to the `MATCH_*` macros. UNCITED is a cite-placement artifact for most of them.
- **`WeaponImmunity` (`:2011–2018`, OVERLOAD)** — the port merges both overloads by arity
  (`EffectQueue.js`, documented at the method).

## 4. D-4 — the bare-cite question (open, with measurements)

The port writes long spans as `(EffectQueue.cpp:522–529, 576–583, 600–611)`: the first is a full cite,
the rest are bare `:NNN` continuations. `extractCites` only matches `File.cpp:NNN`, so:

- a well-cited body reads `UNCITED` (24 rows in this file alone), and
- the cite-based pairing cannot see those span halves, which is why `AddEffect`'s dispatch row cannot
  find `addEffectToTarget`.

Extending `extractCites` to continue the last named file was prototyped and measured: it is correct
semantics, but combined with the cite-priority rule it moved eight files in **both** directions
(`TTFFont` 22.4 → 36.2, `EffectQueue` 52.7 → 58.3, but `Map` 56.3 → 55.7, `Scriptable` 60 → 59.1,
`SDL20Video` 42.6 → 41.7), and each decrease is a cite landing inside a span by coincidence. Held
back rather than shipped unverified; recorded in the ledger as D-4 with those numbers so the next
round can decide per row instead of in bulk.

## 5. What remains for item 1.6

The opcode-handler half of the file (`CheckSaves`, `ResistCheck`, `ApplyEffect`'s damage chain) was not
re-read this slice; §5 of the plan covers the opcode plugins themselves. Next slice: the `MATCH_*`
macro family and `check_type`, plus D-4's per-row resolution.

Pins: `port-depth.test.js` (40 — two new for the forwarder rule); the engine-side laws were already
pinned by `effectqueue.test.js`.
