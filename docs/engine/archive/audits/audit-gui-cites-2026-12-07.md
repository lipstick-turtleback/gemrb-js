# GUI cite drift — the ported GUI cites an older upstream (r1932)

The r1930/r1931 GUI reads found two cites 20 lines off (`EraseContent` pointing at
`RemoveContent`). That was not a slip in one place: the GUI ports were written against an
**older revision of their `.cpp`**, so their doc-block spans drift further the deeper into
the file they point. This round measured it across the 19 GUI seam pairs and fixed the part
that is provable.

## 1. How it was measured

A throwaway probe (`grb-tmp/cite-drift.mjs`) reads a port file and its oracle `.cpp`, scans
every `File.cpp:A–B` cite, takes the method name from the comment, and compares the cited
start with the span the census's own C++ scanner reports for that name. `grb-tmp/cite-fix.mjs`
then rewrites only cites that are **provably** the same body with shifted line numbers:
the name has exactly one candidate whose **length equals the cited length** and whose start
is within 80 lines. Anything else — a sub-line pointer (`View.cpp:626–627` for the
`std::max` clamp), a length that no longer matches (the body itself changed), or two
overloads — is left alone and reported.

## 2. What was found

182 cite/comment pairs disagree with the current oracle across the 18 GUI files that have
cites (`GUIFactory.js` and `ScrollBar.js` are clean). The drift is a **growing offset**, not
a constant:

| port file                     | offset seen | example                                               |
| ----------------------------- | ----------- | ----------------------------------------------------- |
| `TextSystem/TextContainer.js` | +12 … +52   | `DeleteContentsInRect` cited 588–610, body is 618–641 |
| `TextArea.js`                 | +7          | `OnMouseUp` cited 180–195, body is 187–202            |
| `Window.js`, `View.js`        | −3 … +2     | `DrawingFrame` cited 190–193, body is 194–197         |
| `Console.js`, `Slider.js`, …  | ±1 … +8     | mostly the constructor/overload pairs                 |

`TextContainer.cpp` gained the `ContentContainer` block above the `TextContainer` half at
some point, which is why its offset grows from +12 (the container methods) to +52 (the
cursor/edit family) while its first 200 lines still match.

## 3. What was fixed

**41 doc-block spans across 11 files**, each one provable by the equal-length rule above:

`TextContainer.js` 21 · `TextArea.js` 5 · `Console.js` 3 · `View.js` 3 · `Window.js` 2 ·
`Control.js` 2 · `EventMgr.js`, `GUIAnimation.js`, `GUIScriptInterface.js`, `Font.js`,
`WindowManager.js` 1 each.

Effect on the project's own detector: `check-oracle-cites --strict-names` (report-only, since
the named-cite heuristic is noisy) drops from **1018 → 994** "named cite(s) off their
function". That is now the tracker for the remainder.

## 4. What is not fixed (finding GUI-5, `open`)

141 remaining hits, and most are **not** drift:

- intentional sub-line pointers into a body (`View.cpp:626–627`, `TextContainer.cpp:592`
  inside a loop) — correct as written;
- overload pairs where the probe's name heuristic picks the sibling (`Slider` has two
  constructors);
- bodies that genuinely changed upstream since the cite: the length differs, so the cite must
  be re-read against the body rather than re-pointed.

They are settled **per body while re-reading the file** for §2.1 (plan §8 item 4), not by a
mass shift — a mechanically re-pointed cite that no one read is a new false record. Both probe
scripts stay in `grb-tmp/` (rule 16); the rule they enforce is written here so a later round
does not rebuild them.

## 5. Why the gate cannot see this

`check-oracle-cites` verifies that the cited **file** exists and that `1 ≤ start ≤ end ≤ lines`.
A cite pointing at a neighbouring function passes both tests, and its `--strict-names` tier
(which searches the slice for the method name) is report-only precisely because the population
is large. So the ports' own cites are checked for _existence_, and the drift class needs a
reader — which is what the depth census's `UNCITED` flag and this audit point at.
