# Lessons learned — recurring error classes and how to prevent them

Distilled from the recent commit history (`git log`, rounds ~1090–1119). This file
is the **pre-flight checklist** for porting and UI work: read it before wiring a
new mechanism or debugging a live UI flow. It is refreshed on a cadence — every
10–20 commits, re-audit the commits since the last refresh and append any new
recurring error class as a generic rule (AGENTS.md rule 17). Generic rules only:
each entry names the error family, not the one-off detail; the per-round history
lives in [`decisions.md`](decisions.md).

## The meta-rule

Most bugs here are not logic bugs — they are **contract bugs**: an argument, a
default, a clock, a key, or a settle ordering diverged from upstream while the
logic stayed right. So the prevention pattern is always the same:

1. **Read the upstream call site, not just the function.** Arguments, order,
   flags, and defaults are part of the law (`File.cpp:NNNN` / `File.py:NNNN`).
2. **Mirror defaults verbatim** — struct fields, class members, and optional
   arguments included.
3. **Pin the full contract in a unit test** — assert the exact arguments that
   reach the platform seam, not just the visible outcome.
4. **Verify live with real events and settle the awaits**, dumping the live
   structures first instead of assuming their shape.
5. **Every refusal logs** (rule 12); a live "does nothing" is a missing log,
   not a mystery.

## Error classes

### 1. Dropped or defaulted arguments at a seam

_Symptom:_ a window script rewires the wrong window (HUD action bar mutated by
LevelUp, r1119); a background never blits and glyphs ghost (r1117).
_Root cause:_ wrapping an upstream binding with a host/engine seam that omits
"optional" arguments (`LoadWindow(3)` instead of `LoadWindow(3, "GUIREC")`,
`blitSprite(spr, dp, frame)` with no flags). Upstream's optional arguments
change behavior; they are part of the law.
_Prevention:_

- Diff every ported call against the upstream call site line by line: pack,
  position, flags, cycle/frame indices — none may be defaulted away.
- Seam wrappers default to the **upstream** value, never to `undefined`.
- Unit tests assert the whole argument tuple arriving at the platform adapter
  (`gui-view.test.js` background blit, `gui-item-description.test.js` pack arg).

### 2. Platform adapters treat `undefined` as "skip"

_Symptom:_ drawing silently no-ops; nothing logs (r1117, `blitAlpha(undefined)
<= 0`).
_Prevention:_ an adapter must treat a missing parameter exactly as upstream
would (opaque default), and must **never** early-return because a parameter is
absent unless upstream would. Flag math runs on defaults, not on `undefined`.

### 3. Two clocks

_Symptom:_ timers never fire (drag never lifted, r1109).
_Root cause:_ host clock (`performance.now`) and engine timer dates
(`Date.now`) disagree, so the MainLoop sweep always lagged the fire dates.
GemRB has **one** clock (`Timer.h:26–29`, sweep `Interface.cpp:1030–1039`).
_Prevention:_ one injected clock through the DI seam (`Interface.setTimerClock`);
anything that compares fire dates, tick counters or timeouts reads the same
clock. Pin it (`gui-dragop.test.js`).

### 4. Header/struct defaults diverge

_Symptom:_ "no selected PC" right after boot (r1108, `SelectedSingle`), empty
handlers with no error.
_Prevention:_ port default member values from the headers verbatim (`Game.h:246`
style). When a live flow yields _nothing selected / no target / no window_,
check the default value before suspecting the logic.

### 5. Window-id collisions across packs

_Symptom:_ script opens "window 3" and gets the HUD bar; labels land on the
wrong window (r1119).
_Root cause:_ scripting refs are keyed by **(pack, id)** (`GUIFactory.cpp:14–21`,
`GetWindow(id, group)`); bare-id lookups cross packs.
_Prevention:_ GUI scripts always pass the pack to `LoadWindow`; never resolve a
window by numeric id alone; a pack switch is part of load (`WindowManager.cpp:87–100`).

### 6. Asserting state before an async flow settles

_Symptom:_ "no modal after LEVEL UP" although the handler opened the window
(r1119 probe).
_Root cause:_ GUI script flows `await` (levelUp, dialogue, resource loads); a
synchronous probe read the pre-await state.
_Prevention:_ after invoking an async handler (live or direct), settle (await /
short wait) before asserting; assert through the engine's own state getters
(`manager.modalWindow()`), not through UI text timing.

### 7. Probes guessing live shapes

_Symptom:_ dumps returning `0`/`undefined` for `controls`, stale click coords,
`performAction(0)` firing nothing (packed action keys).
_Prevention:_ dump the live object's keys first (`controls` is a Map keyed by
controlId; `subViews` casing); map screen coords from the canvas that actually
receives host events (`#view`, engine-space × canvas scale); prefer **real mouse
events** over synthetic `performAction` guesses; consult
[`testing-areas.md`](testing-areas.md) (AR0601 UI, AR0604 dialogue, AR0602
cutscene) before any live probe.

### 8. "Looks wrong" may be authored geometry

_Symptom:_ black strip / oversized cell reported as a rendering bug (r1118).
_Prevention:_ before touching the renderer, dump the CHU window geometry and the
background MOS dimensions from the pack and compare with upstream caveats
(`View.cpp:216–221`). The renderer is innocent until a dump proves it guilty.
Look improvements belong at a documented seam later, not in a "fix".

### 9. Host gates intercepting engine event law

_Symptom:_ hotkeys dead on second press, pages stuck open (r1106); modal buttons
render and hover but never receive a click (r1125).
_Root cause:_ host keyboard or pointer gates standing in for `EventMgr::DispatchEvent`
/ `WindowManager::NextEventWindow`. Cancelling `pointerdown` also suppresses the
compatibility mouse press before the engine canvas sees it.
_Prevention:_ never gate keys the EventMgr hotkey table handles; dialogue
greying is `ToggleViewsEnabled("NOT_DLG")` (`DialogHandler.cpp:112,166`) — a
dead menu hotkey during dialogue is upstream law, not a bug. Likewise, do not
cancel surface presses to imitate a modal: `NextEventWindow` already makes the
modal the only target (`WindowManager.cpp:362–397`). Host owns camera mouse only.

### 10. Erase/dirty law (ghost trails)

_Symptom:_ scrolled text leaves ghost rows (r1117).
_Root cause:_ the window background is what erases the previous frame, via
`BlitFlags::NONE` (`View.cpp:204–235`, `Video.h:150–157`); scrolling never
`MarkDirty` — animated views propagate dirty regions upward
(`View.cpp:166–176`).
_Prevention:_ any leftover-pixels report starts at the background/erase path and
the redraw condition (`dirty || IsAnimated()`), not at the text drawing.

### 11. Silent refusals

_Symptom:_ a live flow "does nothing" with zero console output.
_Prevention:_ rule 12 — every null/false early-return logs what failed and why
with context (window id, pack, strref, actor). When debugging a no-op, grep for
the missing refusal log first; if none exists, the refusal path itself is the bug.

### 12. 2DA numeric semantics

_Symptom:_ a table lookup refuses unexpectedly (alignment hex columns
`0x11…0x33` vs a 0 byte stat, dual-class gate).
_Root cause:_ GemRB parses table ints with base-0 `strtoll` (`globals.h:187–193`)
— hex cells parse as hex; JS `Number()` matches, but empty/garbage cells do not
match C behavior, and stat bytes may legitimately differ from table cells.
_Prevention:_ port the parse law with cites; when a table comparison fails, dump
both sides (raw cell string + stat value) before concluding either side is wrong.

### 13. Tests hard-coded on remembered constants

_Symptom:_ a level-up test fails because fighter XP thresholds doubled
(r1119 probe: level 3→4 grants no proficiency point).
_Prevention:_ derive expectations from the loaded tables in the test (XP
thresholds, prof RATE crossings, strref existence), never from memory of the
game's numbers; pick fixture levels that actually cross the relevant table step.

## Refresh cadence

Every 10–20 commits: read `git log` since the last refresh, find any error class
that recurred (or a new one), and append/edit a rule here. Keep entries generic
(the family + prevention), cite the exemplar rounds lightly, and never turn this
file into a round-by-round log — that is `decisions.md`'s job.

### 14. Numeric identity vs table row index

- **Symptom:** a fixture asks for "classId 6 = THIEF" and gets PALADIN; the skills
  window silently finds no thief rows.
- **Root cause:** stat ids and 2DA row indices are different namespaces.
  `IE_CLASS` is the `CLASSID` column of `clastext.2da` (GUICommon.GetClassRowName
  resolves it via `FindTableValue("CLASSID", …)`), not the `classes.2da` row index.
- **Prevention:** resolve any id through the upstream lookup helper/table
  (`getClassRowName`, `columnIndex`, `rowIndex`) — never through a remembered
  positional number; derive fixture ids from the table itself in tests. When a
  compatibility data set lacks a table the law needs (BG2 demo has no
  `THIEFSCL.2DA`/`THIEFSKL.2DA`), name the gap as a skip reason, not a failure.

- **Also covers helper seams:** script service bags (`getSpell`, `loadTable`,
  `setToken`) must be provided by every caller — a missing one makes a learn/save
  path silently learn nothing; test fixtures replicate the host's service bag.

- **Numeric ids collide across packs at runtime too:** live probes must select the
  pack instance (control count, modal, pack name), not `windows.find(id === N)` —
  the HUD action bar shares ids with CHU pages (GUIW10 window 3 vs GUIREC window 3).

- **Fixture actors must mirror real CRE data for gating laws:** eligibility
  tables read authentic bytes — CRE extended alignment (hex `aligns` col3) and
  prime-stat gates (`abdcdsrq` 17). A synthesized member with defaults refuses,
  exactly like upstream; pin the refusal _reason_, not just the button state.
- **Scrollbar topIndex breaks visible-index assumptions:** +/- button `i` acts on
  `rows[topIndex + i]` (the skip-adjusted start), so never pin an allocation by
  mapping button index to table row; pin the stars/points projection instead.
- **Canonical-home moves must not add class-graph import edges:** moving a
  function to its GemRB home file (e.g. Interface.cpp → `core/Interface.js`) is
  safe only when the _callers_ gain the import. A new edge from a class-heavy
  module (GameData, Scriptable graph) INTO Interface.js breaks ESM class
  initialization (`Cannot access 'Scriptable' before initialization`) because
  Interface.js pulls class definitions at load. After any home move, run the
  full suite — TDZ cycles surface as mass failures, not in the moved module's
  own tests.
- **Ported locals can collide with JS reserved words or another module's scope:**
  a C++ local named `var`/`class`/`new` breaks compilation, and a faithful body
  may reference a constant that lives in a different home module (colors, enums).
  Run the error-level lint immediately after adding a ported function — it names
  the undeclared identifier; fix by importing from the canonical home, never by
  redefining the constant locally. Rename reserved-word locals and say so in the
  comment (behavior unchanged).
