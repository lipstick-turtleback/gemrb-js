# Audit — `core/GUI/GameControl.cpp` (plan §4 item 1.7, first slice)

Round r1777. Census: `GameControl.js` **65.2 %** depth (was 65.1 %), 96 functions, **0 unresolved**,
1 folded (`npm run port:depth -- core/GUI/GameControl.cpp`). Oracle:
`_blobs_/gemrb-master/gemrb/core/GUI/GameControl.cpp` (2931 LOC).

## 1. `Formations` was engine law living in the host seam — moved

Upstream builds its formation offsets in `GameControl.cpp:43–77`: a `Formations` class that reads
`formatio.2da` into eight rows of ten `Point(x, y)` pairs, caches the singleton, and clamps the index
to the last row (`:73`). In the port that law sat in **`boot.js:3822–3841`** — a `formationsCache`
array plus a `getFormation` closure inside the composition root.

That is a rule-5/rule-13 inversion: `boot.js` may inject data (the loaded table), but a table→law
reader is engine work, and nothing outside boot could reuse or test it. Moved in this round:

- `GameControl.js` now exports `FORMATION_SIZE` (`GameControl.cpp:41`) and
  `getFormation(table, formation)` — the reader, the clamping and the missing-table fallback row.
  It caches **per table identity** (a `WeakMap`, plus one cache slot for the null table, since a
  `WeakMap` cannot hold `null`), so a game with its own `formatio.2da` and a test with a synthetic
  table never share rows — upstream's process-global singleton was safe only because there is exactly
  one game per process.
- `boot.js` keeps only the loader: `getFormation = (formation) => getFormationFromTable(gameData.loadTable("formatio", true), formation)`.
- `GameControl.getFormationOffset`/`getFormationPoint` read the injected service when a host provides
  one and otherwise fall back to the engine reader through `gameData`, so the law works without boot.

Pins: `r1777-formations-home.test.js` (4) — row shape, clamping, the all-zero fallback and the
per-table cache. The existing `r1597-formation-timing-tables.test.js` (5) still passes, which is the
regression check that the move did not change behaviour.

## 2. `DrawSelf` — a mis-pairing, not a dropped feature

The row reads `35 / 10` upstream against `4 / 3` JS with `FEATURE-DROP (ONSCREEN_TEXT)`, yet the port's
`drawSelf` (`GameControl.js:735`) is a full implementation: info-point/door/container outlines, the
fog-updating `area.drawMap`, tracking arrows, the hover arrow, the selection rect, the ONSCREEN_TEXT
countdown (`:762`) and the dialogue-window text.

The census resolved the row to **`mapDebugFlags` (`:710`)** — a marked port addition whose doc comment
cites `GameControl.cpp:587–590` (DrawSelf's `tmpflags` lines), which scores inside DrawSelf's span while
the real `drawSelf`'s own doc cites the _outer_ range `:560–606`. Same family as D-4b: a doc cite that
lands inside a span by coincidence. Recorded there, not "fixed" by loosening the rule.

## 3. The rest of the flags, read

| row                                                                                                                                                                                                                                | disposition                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OutlineDoors` `:487–527` (30/9 → 23/16), `DisplayHeadHPNames` `:653–683` (26/5 → 13/7), `DrawTargetReticles` `:625–649` (19/3 → 17/16), `DrawTrackingArrows` `:557–574` (14/4 → 24/18), `DrawArrowMarker` `:302–315` (8/1 → 18/9) | **richer or equal in JS**, all `UNCITED` only because the port cites the surrounding law (e.g. `Map::DrawHighlightables`) rather than a line inside the ported span.                               |
| `DrawTargetReticle` `:397–404` (OVERLOAD)                                                                                                                                                                                          | the second overload (`4 LOC`) shares the merged JS method (`:792`, 55 LOC/4 branches) — the arity default covers both, as documented at the method.                                                |
| `GetFormation` `:70–75`                                                                                                                                                                                                            | `Game.getFormation()` is the `Game.h` accessor (formation _index_), not the table reader; `UNCITED` is correct and the two laws are distinct (this is why `Formations` needed its own home above). |
| `GameControl` `:100–101` (ctor)                                                                                                                                                                                                    | the JS class constructor (`:181`, 39 LOC/2 branches) — the C++ span is only the member-initializer list.                                                                                           |
| `SetTargetMode`, `DrawFormation`, `ShouldRun`                                                                                                                                                                                      | 1–5 upstream LOC, compact accessors; `DrawFormation` also has a port-addition comment for the host's preset clearing.                                                                              |

## 4. What remains for item 1.7

The file's input side (`OnKeyPress`/`OnMouse*` dispatch tables, the keyboard map) was not re-read this
slice; wave 16 §9.3 lists this module among those "not read past its entry points", so the next slice
should walk the viewport/formation/header input families against
`GameControl.cpp:1040–1560`.

Pins: `r1777-formations-home.test.js`; existing `gamecontrol-*.test.js` suites.
