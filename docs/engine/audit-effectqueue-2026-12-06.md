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

## 6. r1820 — item 1.6 closed: 0 flags, and the file's depth ceiling measured

`port-depth core/EffectQueue.cpp` was **52.8 % / 17 flags / 1 folded** before this slice and reads
**58.3 % / 0 flags / 0 unresolved / 1 folded** after it. Nothing was loosened: two census defects were
fixed, one cite was corrected against the oracle, and the remaining 17 flags all turned out to be
pairing or presentation artifacts — the audit below names the evidence for each.

### 6.1 The depth number is capped by the file's own layout

`depthPercent` weights each function by `min(1, jsBranches / upBranches) × upLoc` and divides by the
_file_ LOC. `EffectQueue.cpp` is 2521 lines but only **1522** of them are function-body LOC; the rest
are the `EffectDesc`-era comment blocks, includes, the `fx_*` tables and the `MATCH_*` macro
definitions. So the best any port of this file can score is `1522 / 2521 = 60.4 %`, and the measured
58.3 % is **96.6 % of the reachable depth**. The residual 3.4 % is the six rows in §6.4. Every later
file audit should report this ceiling next to the percentage — a 58 % file is not 42 % missing.

### 6.2 Two census defects, both fixed with tests

1. **The cite search could not reach a relocated module.** `planResolutions`' pass 2 (pair a renamed
   overload by the port's own cite) searched only the ledger _target_ modules. `EffectQueue.cpp`'s
   target is `OpcodeRegistry.js` (the opcode registry half of the file), while the queue laws live in
   `EffectQueue.js`, reached by relocation — so the rescue could never fire there.
   `RemoveAllEffects(const ResRef&)` (`:1421–1470`) reported UNCITED/SHALLOW against
   `removeAllEffects` (the opcode form, `:1321–1329`), and `AddEffect(fx, self, pretarget, dest)`
   (`:458–650`, 158 LOC) reported OVERLOAD against the 12-LOC `addEffect` insert helper.
   Fix: `planResolutions` remembers the modules `fallbackScans` discovered and offers them to
   `bestCiteMatch` (`citeScans` option). Rows now pair to `removeAllEffectsBySource`,
   `removeAllEffectsByResource` and `addEffectToTarget`, and depth rose 52.8 → 58.3 on that change
   alone. Pinned by `port-depth.test.js` "a renamed overload twin in a relocated module pairs by its
   cite (r1820)".
2. **A cite-proven merge was still called an overload artifact.** The OVERLOAD flag exists for a
   name-only pairing whose arity differs (`GetWeaponSlot(int)` → the zero-arg sibling). When the port
   merges two C++ overloads on purpose (`weaponImmunity(a, b, c)` serving the 3-arg and the 2-arg
   `WeaponImmunity`) and its doc block names _both_ spans, the arity differs for the right reason.
   `flagsFor` now treats a cite inside the row's span (`citesInside > 0`) as that proof, like
   `byCite`. Pinned by "flagsFor: a cite inside the span clears the overload pairing artifact".

### 6.3 The cite correction (truthfulness)

`countEffects` cited `EffectQueue.cpp:2211–2234`; the opcode form ends at **2227** (`GetEffectOrder`
starts at 2229), so the old span silently covered a different function. It now reads
`(EffectQueue.cpp:326–335,2211–2227)` — both halves of the family, with the body's real end — and the
remaining missing doc cites were filled with the twin spans they mirror (`isLive`, `triggeredEffect`,
`hasOpcode`, `hasEffect`, `hasEffectWithParam`, `bonusForParam2`, `bonusAgainstCreature`, `maxParam1`,
`createEffectCopy`, and `OpcodeRegistry.resolveEffect`). Note the `extractCites` syntax requirement:
a second range is only read as a continuation when it follows the number directly
(`:1963–1977,1979–1986`), not as `:1963–1977 / :1979–1986` or `at :1979`.

### 6.4 The residual rows, read branch by branch

- **`AddEffect(fx, self, pretarget, dest)` `:458–650` (158/40 vs 97/34, 0.85)** — the `FX_TARGET_*`
  dispatch. All ten arms of the C++ `switch` are present in `addEffectToTarget` in the same order with
  the same fan-out lists (`getActors(true)` for ORIGINAL/ALL, `getActors(false)` for OWN_SIDE/
  OTHER_SIDE/ALL_BUT_PARTY, `getParty()` for PARTY), the same reverse walk (r1648), the same
  container-target hack (`:467–469`), the same `CasterLevel` fallback (`:478–486`) and the same
  `OWN_SIDE/OTHER_SIDE → PARTY` rewrite (`:489–492`). The branch deficit is the eight `assert(...)`
  calls (assert is not a runtime branch in JS) plus the per-arm `applyEffect + TimingMode check +
addEffect` triplet that the port factors into one `applyAndKeep` helper — the duplication removed,
  not the law.
- **`Cleanup` `:446–455` (7/1 vs 1/0)** — upstream erases while iterating; the port filters. Same
  result, same order, no early exit.
- **`CheckProbability` `:737–744` (4/2 vs 1/1)** — `!(rv < min || rv > max)` is the upstream
  `if (… ) return false; return true;` folded; the negated `||` is counted as one branch, not two.
- **`RemoveBonusMemorizations` `:1346–1392` (37/9 vs 31/8)** — all three modes (param2 0 / 0x200 /
  mask) match line for line, including the `Math.min(Parameter1, levelCount)` clamp and the
  `level > count → return` guard. The port resolves the two EffectRefs per call instead of caching
  them in function statics (no observable difference).
- **One-line `...OfEffect`/`HasEffectWith*` ref wrappers (5 rows at 0.5)** — the LOC ratio is the pair
  of braces upstream uses for a two-line body; the delegation is identical.
- **`DecreaseEffect` `:764–771`** — the one folded row: the closure inside
  `EffectQueue.resolveEffect`'s immunity chain, already recorded in `FOLDED`. §1 above cites
  `EffectQueue.js:1948`, the line as it stood in r1776; the r1820 doc cites moved it to **`:1964`**,
  and the `FOLDED` entry was updated with it.

### 6.5 Behaviour re-checked this slice (no gap found)

`TriggeredEffect` / `IsLive` mask to `ieByte` exactly as the C++ parameter type does;
`HasOpcode`/`HasEffect`/`HasEffectWithParam` return the first live match and `null` on an
unresolvable ref; `BonusAgainstCreature` keeps the r1703 `default: break` fall-through (an ids > 9
effect still adds its bonus); `BonusForParam2` accumulates with the signed wrap of `int sum`;
`MaxParam1` starts at 0 and compares signed; `CreateEffectCopy` clones through the copy ctor port
(`Effect.clone`, `Effect.cpp:26–88`, `unknown2` skipped) and clears both the `0xffffffff` and the
unresolvable-ref cases; `ResolveEffect` returns the `-2` sentinel like upstream's
`ResolveEffectRefImp`. No found-issues row is warranted: the two defects in §6.2 were census
artifacts, not engine behaviour, and the behaviour itself verified clean.

### 6.6 Pins and ledger

New: `packages/engine/test/r1820-effectqueue-ref-overloads.test.js` (4 tests — the neutral value of
every EffectRef& twin, each with a positive control; mutation-checked by deleting the `op < 0` guards
in `hasEffect`, `countEffects`, `removeAllEffects` and `createEffectCopy`, each of which fails the
suite). `scripts/port-depth.test.js`: 46 → 48 tests, plus the pre-existing overload-artifact test
extended with the cite case. D-4 (bare-cite continuation) is closed for this file: the list-form cites
`extractCites` gained in r1817 are what the pairing and the flag table read today.
