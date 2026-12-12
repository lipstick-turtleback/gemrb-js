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

## 5. r1821 — item 1.7 closed: 0 flags, four stale spans, and one real seam

`port-depth core/GUI/GameControl.cpp` was **7 flagged / 0 unresolved** at the start of this slice. It now
reads **65.8 % / 0 flags / 0 unresolved / 1 folded**, against a file whose body LOC is 1950 of 2931 —
a **66.5 % ceiling**, i.e. **98.9 % of the reachable depth**. Only one row sits below full branch credit
(`OnMouseOver`, 15 vs 14 branches), and it is where the one real gap lived.

### 5.1 Why the flags were there: a stale-span family

Five of the seven flags were `UNCITED` rows whose doc cite pointed at a **different C++ body**:

| row (real span)                          | cited before | what that span actually is       |
| ---------------------------------------- | ------------ | -------------------------------- |
| `DrawFormation` `:241–247`               | `:155–170`   | inside `GetFormationPoint`       |
| `DrawTargetReticle` `:397–404` (Movable) | `:382–388`   | inside the 4-arg reticle helper  |
| `DrawTargetReticles` `:625–649`          | `:390–413`   | the reticle helpers + `WillDraw` |
| `DrawTrackingArrows` `:557–574`          | `:424–440`   | inside `WillDraw`                |
| `HandleDoor` `:2036–2065`                | `:2036–2067` | two lines past the closing brace |

The first four are one family (the draw path, sized from a revision or an approximation), and
`check-oracle-cites` cannot catch them: it proves a cited line _exists_, not that it names the same law.
Two more were **stacked doc comments** — `/** TryToDefend (…1810–1814) */` immediately followed by
`/** TryToDefend (…2030–2034) */` (and the same for `TryToPick`, `:1819–1841` vs `:1844–1870`), where an
annotation pass had prepended a second block instead of merging into the first; the _newer_ span was the
wrong one in all three cases, and a second `/** */` immediately above a function is the one readers and
tools take as its doc — the first is orphaned. The class doc
had the same shape: `GameControl (GameControl.h:44–100)` sat above `runGUIFunction` instead of the class,
so the module's helper carried the class's documentation. All fixed, and the recurring cause is now a
lesson (`lessons-learned.md`: an annotation pass merges, never prepends).

### 5.2 The instrument: `port-depth --cite-outside`

To find this class instead of stumbling on it, `port-depth` gained a report-only mode: for every resolved
row, list the doc cites that overlap **none** of the upstream spans that JS body is paired with (a merged
overload accepts both halves; a sub-rule cite still shows and is a question). It is report-only by design —
a cite outside the span can be legitimate (a seam borrowing a law, a single line inside a larger body) —
and it never edits. On this file it went **11 → 4**, and each of the four is explained:

- the constructor (`:100–101` is a scanner artifact: the C++ ctor's initializer list ends the scanned span
  before its body, so its own body lines `:105`, `:1142` read as outside);
- `PerformActionOn`/`PerformSelectedAction` cite `:1334–1336`, the `GA_NO_SELF` guard they implement.

Repo-wide it reports **369 cites in 26 files** (Interface 157, FXOpcodes 52, Actor 47, IWDOpcodes 30,
EffectQueue 23, Map 12, …) — recorded as an open ledger row so each file audit triages its own, rather
than a bulk switch.

### 5.3 The one real gap: `PulsateBorder` was an unwired host seam

`OnMouseOver` (`:1298–1347`) hover-highlights the actor under the mouse, and its local `PulsateBorder`
lambda (`:1308–1319`) toggles the party member's **portrait button** pulse and border through
`GetWindow(0, "PORTWIN")` + `GetControl<Button>(InParty - 1, win)`. The port called
`this.services.pulsateBorder?.(…)`, and boot wired that hook to `guiHooks.pulsateBorder`, which was
`null` — so the whole 12-branch law never ran (the same shape as w9-EFFECTS-2's unwired
`displayDispelFeedback`). It is engine law, not host work: the engine owns windows, controls and
`Button.enablePulsating` (`Button.cpp:151–158`).

Ported: `pulsatePortraitBorder(actor, enable, button)` is the lambda body (party check, the
`dynamic_cast<Button>` filter as a structural `enablePulsating`+`enableBorder` test — `instanceof`
is not importable here (the GameControl → Button → Control → Interface cycle leaves `Button` in its
temporal dead zone; only a Button carries both methods), `!IsSelected → EnableBorder(0, enable)`, then
`EnablePulsating`), and `GameControl.pulsateBorder(actor, enable, win = getWindow(0, "PORTWIN"))` is the
lookup (`GetControl` by scripting id, `GUIScriptInterface.cpp:38–42`). The `services.pulsateBorder` seam
and its two boot lines are **deleted**. Pinned by `r1821-gamecontrol-pulsate-border.test.js` (4 tests:
unselected toggles both, selected skips the border, non-party and non-Button are no-ops, and the method
needs a window), mutation-checked by deleting the `isSelected` guard and the structural Button filter — each
fails the suite.

### 5.4 What the whole-file read certified

With 0 flags and 98.9 % of reachable depth, every row was at branch parity except `OnMouseOver`; the
`4` remaining stray cites in §5.2 are the only documentation questions left in the file. The input side
§4 named (the `OnKeyPress`/`OnMouse*` dispatch) contributes rows at ratio 1.00 (`OnMouseUp`
`2233–2350`, `OnKeyPress` `1040–1120`, the keymap family, `UpdateCursor`) — it is measured, and only
`OnMouseOver` needed the read above.

**Item 1.7 closes**: 96 rows, 0 flags, 0 unresolved, 1 folded (`Formations` → the `getFormation` reader),
depth 65.8 % of a 66.5 % ceiling. `OnMouseOver` now measures 12/15 branches because its lambda body lives
in `pulsatePortraitBorder` (the census measures per function, not across a call) — the split is what makes
the law testable, and it is the only row below 0.98 on the file.
