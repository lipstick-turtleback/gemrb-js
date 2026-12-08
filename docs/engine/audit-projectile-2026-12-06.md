# Audit — `Projectile.cpp` (plan §4 item 1.8) + the census class-pairing fix

Round r1778, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/Projectile.cpp` (2258 LOC).
Port: `packages/engine/src/core/Projectile.js`. Tool: `scripts/port-depth.mjs`.

## Verdict

**Item 1.8 is verified clean at census + branch granularity.** No missing body, no dropped
branch, no silent seam. The census now measures **64.8 %** (was 64.6 % — the small move is the
constructor pairing fix below, not new code) with **71 upstream functions, 0 unresolved, 2
flags**, both of them documented overload-merge artifacts rather than gaps.

The audit's one real product is a **tool defect**, found by this item and fixed here: the
census's JS index was keyed by bare method name, so _every_ class constructor in a
multi-class module but the first was invisible, and same-named methods in sibling classes
could only ever pair with the file's first definition (found-issues **D-1**).

## §1 D-1 fixed — class-aware pairing in the census

`scanJsFunctions` skipped a definition whose name was already known
(`if (… || definitions.has(name)) continue`), which also kept it out of the `all` candidate
map that `resolveJsName` scores. The name-keyed `definitions` map stays first-wins for the
callers that want one answer, but the scan now:

- records every candidate in `all`, and
- tags each definition with its **enclosing class** (`className`, innermost `class … {` span).

`resolveJsName` ranks candidates by `class match (1000) + cites inside the upstream span`, and
returns the **cite-only** count as the resolved score, so the pass-2 cite search still runs for
a class-matched twin that cites nothing yet (that is exactly how `Projectile::Draw(const
Region&)` finds its renamed body `drawView`, `Projectile.js:1737`).

Effect on the ledger — nine rows re-paired, **all constructors of multi-class modules** plus two
that were previously unresolved; every changed flag cleared, none appeared:

| upstream row                       | was paired with                          | now paired with               | flags before → after               |
| ---------------------------------- | ---------------------------------------- | ----------------------------- | ---------------------------------- |
| `Projectile::Projectile` 36–43     | `Projectile.js:285` ConeShape ctor (3/0) | `:419` Projectile ctor (70/6) | `UNCITED` → —                      |
| `Map::Map` 188–199                 | `Map.js:243` (13/6)                      | `:266` (78/159)               | `UNCITED` → —                      |
| `Scriptable::Scriptable` 39–63     | `Scriptable.js:220` (4/0)                | `:278` (54/5)                 | `SHALLOW,FEATURE-DROP,UNCITED` → — |
| `Door::Door` 52–55                 | `Door.js:53` (5/0)                       | `:82` (22/2)                  | `UNCITED` → —                      |
| `Spellbook::Spellbook` 28–40       | `Spellbook.js:110` (3/0)                 | `:161` (6/6)                  | `UNCITED` → —                      |
| `Video::Video` 17–24               | `Video.js:66` (1/0)                      | `:140` (15/0)                 | `UNCITED` → —                      |
| `GameScript::GameScript` 1804–1809 | `GameScript.js:399` (5/1)                | `:668` (9/0)                  | — → —                              |
| `Interface::ItemDragOp` 180–196    | unresolved                               | `Interface.js:3445` (10/8)    | — → —                              |
| `SDL20VideoDriver` 39–67           | unresolved                               | `SDL20Video.js:232` (42/0)    | — → —                              |

Depth moves (measured with the fix, stored figure first): `Projectile` 64.6 → **64.8**,
`Scriptable` 60.0 → **61.1**, `Spellbook` 63.1 → **63.9**, `Video` 43.7 → **44.5**,
`SDL20Video` 42.6 → **44.1**, `Interface` 45.8 → **46.0**. Nothing dropped — a mis-paired
constructor was previously measured against a 3-line sibling and, being capped at 1.0 per
function, its lost weight is exactly the gain here.

Pins (`scripts/port-depth.test.js`, 41 tests now):
`same-named methods in sibling classes are kept and paired by class (D-1)` — asserts `all`
holds both candidates with their `className`, and that `ContentContainer`/`Content` pair with
their own bodies; `a constructor pairs by its class name, not by file order (D-1)` — the
`ConeShape`/`Projectile` shape above.

## §2 `Projectile.cpp` — the eight census flags, read and closed

| row                        | span      | up   | js    | read result                                                                                                                                                                                                                                                                 |
| -------------------------- | --------- | ---- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Projectile` ctor          | 36–43     | 5/1  | 70/6  | **pairing artifact** (fixed §1). The port's ctor is the `.pro` field defaults + the injected server (`Projectile.js:422`); upstream's `server` singleton is the injected seam (`:38`), `travelData.anim`/`shadowAnim` resizing is the `TravelData` class's array. Faithful. |
| `SetTarget(const Point&)`  | 835–839   | 2/0  | 47/15 | **merged overload**, reported `OVERLOAD` by design: `setTarget` branches on `typeof tar === "object"` → `Target = 0; nextTarget(p)` (`Projectile.js:793–797`), exactly `:835–839`.                                                                                          |
| `SetTarget(ieDword, bool)` | 841–891   | 38/8 | 47/15 | same merged body; its 38 lines are inside `setTarget`'s 47 (fake target, missing-actor expire, `CONTINUE` re-aim, path replan). The doc cite now names both spans.                                                                                                          |
| `LineTarget(iterator)`     | 1034–1037 | 1/0  | 46/31 | **merged overload**: the iterator form is the optional `[beg, end)` path-subset argument (`Projectile.js:757–762`).                                                                                                                                                         |
| `UpdateChildren`           | 1443–1453 | 8/1  | 4/0   | faithful: upstream's erase-while-iterating loop is the `filter` that drops non-`isStillIntact` children (`Projectile.js:1514–1519`); the cite pointed at `Update`'s call site (`:1348`) and is corrected.                                                                   |
| `GetShadowPos`             | 1832–1838 | 4/1  | 1/1   | faithful one-liner: `shadowAnim[face] ? …getCurrentFrameIndex() : 0`; cite start corrected 1831 → 1832.                                                                                                                                                                     |
| `SetFrames`                | 1840–1848 | 6/2  | 2/2   | faithful: two guarded `setFrame` calls; cite start corrected 1838 → 1840.                                                                                                                                                                                                   |
| `StaticTint`               | 2079–2083 | 2/0  | 2/0   | faithful: `tint = newtint`, `PTF_TINT` cleared (`~PTF.TINT >>> 0` keeps the 32-bit mask); cite corrected 2078 → 2079.                                                                                                                                                       |

Five of the eight were therefore **cite-off-by-N**, not behavior: the doc range started on the
blank line/comment above the definition, and `extractCites` reads only the first number of a
`File.cpp:A–B` range, so the start line fell outside the upstream span. The ranges are fixed in
`Projectile.js` (`setTarget`, `updateChildren`, `getShadowPos`, `setFrames`, `staticTint`), and
the flags are gone.

## §3 Bodies read line-for-line this round (in addition to the earlier r1778 session reads)

- `SpawnChild` (`:1560–1673` → `Projectile.js:2223–2314`): `APF_BOTH` `RandomFlip` spread pick,
  `SPCCOLDL` `Aim = 5` and its four `OrientedOffset(face, 9·i)` followers, the cone offset
  `(Orientation·45 − ConeWidth)/2` with **C truncation toward zero**, the `sin`/`cos` point on
  the explosion circle in 32-bit `float_t` (`Math.fround` at each step), the inherited
  `Speed`/`ExtFlags`/`RGB`/`ColorSpeed` triple, `APF_FILL`'s speed jitter + `Delay ×
extensionExplosionCount` delay (+`RAND(0, delay−1)` under `BOTH`), the `childLocations`
  first-explosion/`idx` replay, `SCATTER` vs `Pos + offset`, the gradient, the forced
  `PTF_TRANS`, the `PEF_RANDOM` climb and the `APF_PLAYONCE` `Animation::Once` per orient. The
  only deviation is `childLocations[idx] ?? newdest`, where upstream would read out of bounds.
- `SecondaryTarget` (`:1189–1300` → `:2065–2167`): `APF_SPELLFAIL`/`PEF_DEFSPELL` fail flag,
  `SetupCone`, the `DiceCount` roll (`core->Roll` → `services.roll`), the `PEF_WALL` radius
  `/8` and `max(ExplosionRadius, TriggerRadius)`, `IGNORE_CENTER` (skipped for `PAF_INANIMATE`),
  `FailedIDS`, `InCone`, the wall `++extensionExplosionCount` / `PointIn` / `HasBeenHitRecently`
  / `lineTargets` stamp, the `ExplProjIdx` child with a `ProcessEffects(…, first)` payload copy,
  `successSpell`, `MoveTo`/`SetTarget(Pos)`, `AddProjectile(…, targetID, false)`, the
  `PAF_AFFECT_ONE` budget with `APF_COUNT_HD` (`GetXPLevel(true)`) and the final `ApplyDefault`.
  Deviations: the missing-child log (rule 12; upstream dereferences), and `EffectQueue` carries
  `services` (upstream's default ctor binds the core singleton) — both already documented in the
  method's doc block.

Everything else in the file was read against its span in earlier r1778 slices (`SetFrames`,
`UpdateChildren`, `GetShadowPos`, `StaticTint`, `Payload`, `GetNextExplosionState` — the `% 5`
scorcher throttle and the `PEX_WALL` typing), and the biggest rows (`DrawingRegion` 32→39,
`InitExplodingPhase1` 52→56, `SecondaryTarget` 70→72, `SpawnChild` 76→66, `LineTarget` 46→46)
all land at 85–115 % of upstream LOC with at least upstream's branch count — compact JS, not
missing law.

## §4 Ledger

`depthPercent` for `core/Projectile.cpp`: **64.6 → 64.8** (`npm run port:ledger`). The other
five files that moved (§1) are refreshed in the same run. Status stays `partial` (the file's
`portPercent` is 94 over the ledger's method census, unchanged).
