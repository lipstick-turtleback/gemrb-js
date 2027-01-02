# Lessons learned — recurring error classes and how to prevent them

Distilled from the commit history (`git log`): the sixteen numbered error classes came
from rounds ~1106–1271, and the `Lesson N` and "Round refresh" entries after them were
appended by later refreshes. This file
is the **pre-flight checklist** for porting and UI work: read it before wiring a
new mechanism or debugging a live UI flow. It is refreshed on a cadence — every
10–20 commits, re-audit the commits since the last refresh and append any new
recurring error class as a generic rule (AGENTS.md rule 17). Generic rules only:
each entry names the error family, not the one-off detail; the per-round history
lives in [`decisions.md`](../decisions.md).

For changes involving dispatch, replacement or repeated work, start with
[Lesson 67](#lesson-67--choose-a-case-that-exposes-the-difference).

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
- Mode arguments (`BitOp`, flags) are never optional. A call such as
  `setInternalFlag(flag)` with the mode missing made `setBits` return `null` and
  wiped the whole flag word (r1271). Grep single-argument calls to mode-taking
  setters, and make the setter refuse an unknown mode loudly.
- A seam name must match the object the boot actually builds. A
  `services.getDictionary?.()` lookup on map services that only carry
  `getDictionaryValue` falls through to the default forever (Weather option,
  r1270). Before you rely on an optional seam, grep the boot's services literal
  for it.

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
GemRB has **one** clock (`Timer.h:26–29`, sweep `Interface.cpp:1031–1039`).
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
[`test-zones.md`](test-zones.md) (AR0601 UI, AR0604 dialogue, AR0602
cutscene) before any live probe.

### 8. "Looks wrong" may be authored geometry

_Symptom:_ black strip / oversized cell reported as a rendering bug (r1118).
_Prevention:_ before touching the renderer, dump the CHU window geometry and the
background MOS dimensions from the pack and compare with upstream caveats
(`View.cpp:216–218`). The renderer is innocent until a dump proves it guilty.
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
modal the only target (`WindowManager.cpp:363–397`). Host owns camera mouse only.

### 10. Erase/dirty law (ghost trails)

_Symptom:_ scrolled text leaves ghost rows (r1117); a fading trail of the last
few frames after a scroll or a dialog advance (GUI-ERASE-1, 2026-12-15).
_Root cause:_ the window background is what erases the previous frame, and it
**blends** rather than copies — `Video::BlitSprite` always ORs
`BlitFlags::BLENDED` (`Video.cpp:201`), so `View::DrawBackground`
(`View.cpp:204–235`) only fully erases when the art is opaque. EE panes are
32-bit MOS V2/PVRZ art with translucent interiors (the message pane's is alpha
202), so a 79 % erase leaves 21 %, 4 %, 1 % of the old frame; scrolling never
`MarkDirty` — animated views propagate dirty regions upward
(`View.cpp:168–176`).
_Prevention:_ any leftover-pixels report starts at the background/erase path and
the redraw condition (`dirty || IsAnimated()`), not at the text drawing — and
check the art's **alpha**, not just the flags: dump `Sprite2D.getPixel` over the
window's `background` before blaming the text. The port clears a window's drawing
target before the art (a layer rebuild, `Window.js` `drawBackground`); a "previous
frames" trail still means that clear is gone, or a buffer other than the pushed
one is being cleared.

### 11. Silent refusals

_Symptom:_ a live flow "does nothing" with zero console output.
_Prevention:_ rule 12 — every null/false early-return logs what failed and why
with context (window id, pack, strref, actor). When debugging a no-op, grep for
the missing refusal log first; if none exists, the refusal path itself is the bug.

### 12. 2DA numeric semantics

_Symptom:_ a table lookup refuses unexpectedly (alignment hex columns
`0x11…0x33` vs a 0 byte stat, dual-class gate).
_Root cause:_ GemRB parses table ints with base-0 `strtoll` (`globals.h:187–192`)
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

### 15. 2DA fixture alignment: row name ≠ column 0

- **Symptom:** a `.mov` subtitle fixture keys frames by the row name and the
  lookup returns strrefs as frames (or finds nothing); a `fonts.2da` fixture
  registers the font NAME under the wrong key.
- **Root cause:** upstream `QueryField(row, 0)` / `QueryFieldSigned(i, 0)` read
  the FIRST VALUE, which aligns under the header's first column; the row name is
  a separate namespace (`GetRowName`). Fixtures that put the frame number in the
  row name only and start values at the strref invert the table.
- **Prevention:** write fixture rows as `name value1 value2 …` with `value1`
  matching the header's first column (real EE tables duplicate it), then assert
  through the same accessors the port uses (`queryFieldSigned(i, 0)`,
  `getColumnName(0)` — remember the engine store uppercases headers,
  2DAImporter.js:97).

- **Also covers the reverse TDZ direction:** importing Interface.js FROM a module
  in the Scriptable class graph (OverHeadText, Highlightable …) breaks class
  initialization just like importing a graph module INTO Interface — the cycle
  resolves classes mid-evaluation (`Cannot access 'Scriptable' before
initialization`, mass failures across the suite). For engine-side globals
  (`core->GetGameControl()`, `displaymsg`, `GetTextFont`) read at runtime, inject
  them as services seams wired by boot, never as a static import from Interface.js
  inside the graph.

### 16. Stub seams must honour the real contract, and one-shot timers linger in the deque

- **Symptom:** a test stub font made `TextArea.trimHistory` silently delete
  nothing (layout produced lines with `end: NaN`); a fired one-shot timer still
  counted in `timerCount()` after its handler ran, so "timer retired" asserts
  failed.
- **Root cause:** `Font::StringSize(text, metrics)` mutates `metrics.numChars`
  (`GUI/TextSystem/Font.js`) and returns the size; a stub returning only `{w,h}`
  leaves `numChars` undefined and the layout produces garbage rows. `Interface::SetTimer`
  keeps timers in the deque; `updateTimers` prunes an invalidated timer only on
  the _next_ sweep, so a fired one-shot is still counted until then.
- **Prevention:** stubs must implement the full contract (mutate the metrics
  object), never a convenience subset; assert timer lifecycle through the
  timer's own `valid` flag plus a second `updateTimers` sweep, not a raw deque
  count immediately after firing.

## Lesson 17 — core-> globals have exactly one canonical home each; grep the export before wiring (r1186–r1187)

- **Error class:** a ported class reaches for `core->GetGame()` (or another
  upstream global) and imports a name that `Interface.js` does not export
  (`getGame`) — every test importing that module dies with a SyntaxError, and
  boot collapses. There is no engine-wide `Game` global; the game object is
  injected through DI seams (boot's `gameRef`, `services.game`).
- **Prevention:** before importing from `Interface.js`, grep its actual
  exports (`grep -n "export function <name>" core/Interface.js`). Upstream
  globals fall into three buckets: canonical store (import it), host-injected
  service seam (`services.x` — record the deviation), or not modelled at all.
  Class-level ports of `core->GetGame()` consumers take a `services` seam,
  never a fabricated global. Also: private fields are `this.#method()` — a
  plain `this.method()` call is a TypeError at the first real invocation, so
  every new class needs at least one test that exercises the happy path, not
  just the guards.

## Lesson 18 — port the upstream token walk literally, and pin the surprising cases (r1190)

- **Error class:** a parser ported from memory of the _intent_ instead of the
  literal character walk (`fillVar` advancing the pointer, `SKIP_BLANKS`, the
  token-skip before `PLEnd`) produced plausible but wrong fields (`PLLoop` vs
  `PLEnd`, `@` treated as a separator). Tests written from the same intent then
  "confirmed" the wrong law.
- **Prevention:** translate the pointer mutations line by line and cite them;
  when a test expectation disagrees with the trace, re-read the upstream lines
  before editing either side. Fixed-size slots (`MUSString`) truncate — assert
  the truncated value, not the input. Case-sensitive upstream branches
  (`BeginsWith("mx0000")`) are law: BG2 playlists use uppercase names and fall
  to the BG2 mangling branch; lowercase prefixes are the IWD branch.

## Lesson 19 — similar upstream functions are not interchangeable; cite the exact one (r1191)

- **Error class:** a seam wired to the "obvious" engine helper (`Game::isDay`,
  hours 6–20) where the call site actually uses `GameScript::TimeOfDay(0)`
  (Triggers.cpp:3975–3988: DAY = 7–21) — a one-hour-off law, invisible in most
  tests, wrong at dusk/dawn.
- **Prevention:** when a port cites `core->X(...)` at a call site, port _that_
  function's law into the seam, not a nearby helper that "means the same".
  Record which function the seam stands for in the comment.

## Lesson 20 — host stand-ins crash only in the browser; migrate whole seams, not methods (r1192)

- **Error class:** the interim host video adapter lacked `Video::BlitSpriteRegion`
  (`Video.h:155`), so engine `Font::DrawGlyph` threw at the first glyph blit —
  the unit suite stayed green because no test runs the browser path.
- **Prevention:** when an engine class gains a Video/audio/filesystem method
  contract, the live host must use the faithful platform driver (here:
  `canvas-video`'s engine `Video`) rather than patching the old adapter method
  by method. After the swap, delete the retired adapter from the host imports;
  its module may remain only while its own legacy tests pin it.

## Lesson 21 — pins must speak the ported API, not stub shapes (r1194–r1200)

- **Error class:** tests written from intent crashed on the real class surface:
  a stub view without `assignScriptingRef` (`View.cpp:937–946`), a stub
  `PlaybackHandle` lacking `getSourceHandle`, `Region` lacking `clone`, and
  `deepEqual` against a `Point` instance. Each failure was the test's fault,
  discovered after the engine port was already faithful.
- **Prevention:** when a port introduces an accessor/class contract, write its
  pin against real engine objects (or stubs that implement the full cited API),
  compare instance fields individually (`a.x`, `a.y`) rather than plain object
  shapes, and trace expected values through the cited law (e.g.
  `Region::Scale` re-centres the origin, Region.cpp:249–252).
- **Related class:** an `edit` anchored on a neighbouring comment or test header
  silently deleted that header. Anchor edits on a unique body fragment, and
  re-read the neighbouring header after inserting code between members.
- **Arity is part of the surface (2026-12-14):** a GUI test double took three
  parameters where the ported binding takes four, so the extended-strength path
  silently dropped `ex` and the pin stayed green (ledger row `R20-TEST-03`).
  `scripts/check-script-call-arity.mjs` now owns the production half: every
  `svc.<Name>(…)` call under `packages/engine/src/GUIScripts` is counted against the
  binding table in `plugins/GUIScript/GUIScript.js` (175 bindings, 1 269 call sites,
  the leading `gs` dropped, `...rest` unbounded). A _stub's_ parameter list is still
  unchecked — `check-test-pins` only proves a module loads — so when a double stands
  in for a binding, count its parameters by hand as well.

## Lesson 22 — C++ sentinels are not JS values; translate every one (r1208)

- **Error class:** upstream `String::npos` / `-1` flex sizes / `SHRT_MAX` read
  as ordinary JS numbers. `text.slice(numPrinted, -1)` dropped the last
  character where `substr(numPrinted, npos)` means "the whole remainder", and
  a wrap loop that kept `numPrinted` unchanged spun forever — the owner saw it
  as a Node memory leak. Same class as the `Size(-1,0)` flex frame law: `-1`
  is a sentinel meaning _take the remainder_, never an index.
- **Prevention:** at every port of a loop that consumes an upstream sentinel
  (`npos`, `-1`, `SHRT_MAX`, `INVALID_VALUE`), write the sentinel branch
  explicitly with its `File.cpp:NN` cite; guarantee the loop advances or has
  the upstream stop counter (here `emptyPrints`, TextContainer.cpp:204–207);
  run the scenario headlessly with an oversized glyph that fits zero chars.

## Lesson 23 — iterator arguments carry exact positions; a one-off strands state (r1208)

- **Error class:** `InsertContentAfter` was ported relaying from the _previous_
  content instead of the new one (TextContainer.cpp:351–366 passes `it`
  pointing at the inserted content), so appended spans never got a layout
  region: colored markup, TextArea dialog options and the GUISAVE wipe all
  silently kept stale text. Nothing threw; the state was just never updated.
- **Prevention:** when upstream passes an iterator/index argument into a
  relayout helper, pin in a comment what the iterator points at _after_ the
  mutation, and test the multi-piece case (append a second content, assert it
  received its own layout region). A single-piece test cannot catch this class.

## Lesson 24 — fixture fonts must implement the metrics seam or the engine logs (r1208)

- **Error class:** `TextSpan` layout calls `Font::StringSize`
  (TextContainer.cpp:83 assert). Fixture fonts (GUIMA/GUISAVE stubs) lacked
  `stringSize`/`stringSizeWidth`, so the engine threw (`stringSize is not a
function`) instead of refusing, and `DeleteContentsInRect` found no regions
  to delete — the slot text appended instead of wiping.
- **Prevention:** the engine treats an unusable font as a logged refusal
  (rule 12), never a TypeError; test stubs implement the cited font surface
  (`stringSize(text, metrics)` mutating `numChars`, `stringSizeWidth(string,
width, out)`, `print(rgn, string, …)` returning the chars that fit) so the
  wrap/print laws are exercised rather than bypassed.

## Lesson 25 — an upstream header constant or helper has one JS home; a local copy is a fork (r1286–r1289)

- **Error class:** a module needs a GemRB define (`SC_*`, `CC_*`, `EF_*`,
  `GAME_TOB`, `ITEM_AT_*`, the `EffectQueue.h` `STAT_*` macros) or a GSUtils
  helper (`MoveNearerTo`, `GetTalkPositionFromScriptable`) and redeclares it
  locally instead of importing the canonical port. The copies drift: the
  dialog copy of MoveNearerTo routed through a test-only seam, the canonical
  one had dropped upstream's logs, and RunAwayFromCore's flag handling
  differed. Port-status also under-counts the file that owns the copy.
- **Prevention:** before declaring a constant or helper, grep the engine for
  its name (`grep -rnE "(const|function) <Name>\b" packages/engine/src`) and
  for the upstream header that defines it. Import from the file mirroring
  that header. Exception: when the import would close a module cycle with a
  top-level `class … extends`, keep the local value and say why in a comment
  (Scriptable.js `EF_*`). Periodic census:
  `grep -rhoE "^(export )?const [A-Z][A-Z0-9_]{2,} = " packages/engine/src | sort | uniq -c | awk '$1>1'`.

## Lesson 26 — GameCheck probes are not methods; `false?.()` throws (r1298)

- **Error class:** a GUIScript reads a game check as `svc.isPST?.()`. Tests pass
  `isPST: () => false`, but the host's shared `windowServices` carries
  `isPST: false`. Optional chaining only short-circuits null/undefined, so the
  boolean is called and throws in the browser only (see Lesson 20).
- **Prevention:** in GUIScripts, ask GameCheck: `isPST(svc)`, `isIWD2(svc)`,
  `isBG2OrEE(svc)` over `svc.gameType`, exactly as upstream asks GemRB.GameType.
  Stubs pass `gameType`, not function-shaped probes. Census:
  `git grep -nE "svc\??\.is[A-Z]\w*\?\.\(\)" -- packages/engine/src/GUIScripts`
  must return nothing.

## Lesson 27 — resource-loader stubs must check the requested name (r1318)

- **Error class:** a GUI script loaded `"scrdesc"` while upstream loads
  `SCRPDESC` (`GUIRECCommon.py:63`). No install ships `SCRDESC`, so the live
  Script page listed bare script names with no titles. The unit test passed
  because its `loadTable` stub returned the fixture for any name.
- **Prevention:** stubs for `loadTable`, `loadWindow`, `getBytes` and similar
  loaders answer only the exact upstream resref (and pack). They also record
  the requested names, and the test asserts that list. Copy the resref
  string from the cited upstream line; never retype it from memory. When a
  real-data suite exists, confirm the name with `gameData.exists(ref, type)`.
- The same blind spot hid a wrong class-ID literal. `LoadFogSprites` passed
  `0x400` as `IE_BAM_CLASS_ID` (really `0x3E8`), so `fogowar` never loaded.
  Its stub returned frames for any arguments (r1321). Resource-type IDs come
  from `includes/SClassID.js`, never a typed hex literal, and stubs check
  the type argument too.

## Lesson 28 — C arithmetic semantics are part of the law (r1322–r1323)

- **Error class:** a faithful-looking expression diverges by one pixel or
  one tick. `Math.floor` was used for C integer division of a negative value
  (C truncates toward zero). Doubles were used where upstream declares
  `float_t` (32-bit). A float was left in a value C assigns back to an
  `int` field.
- **Prevention:** port the types, not just the operators. C `int / int` maps
  to `Math.trunc`, and `(int)x` to `Math.trunc(x) | 0`. A `float`/`float_t`
  variable rounds through `Math.fround` at every store and float-float
  operation. An `int&` or `Point&` out-parameter truncates on assignment.
  Pin one case where the semantics change the output, such as a negative
  odd division or a float-angle edge.

## Lesson 29 — a comment naming a constant does not make the number right (r1324–r1325)

- **Error class:** a ported literal carries the upstream name in a comment
  but the wrong value. This happens by misremembering, by copying a
  neighbouring flag, or by inventing a local numbering (the verbal `DS_*`
  bits). Readers and reviewers trust the label, so the bug survives. One audit
  found about 37 real cases: verbal display flags, VVC height, death
  counters, class IDs and button flags.
- **Prevention:** import the canonical constant (`DSF`, `SClassID`,
  `IE_INV_ITEM`, `IE_VVC`, `ButtonFlags`) instead of writing
  `NUMBER /* NAME */`. Where an import cycle forces a literal, cite the
  defining header line next to it. `npm run check` runs
  `scripts/check-annotated-literals.mjs` against the local GemRB checkout;
  add a reviewed exception to its allowlist only when the number is not the
  named constant itself.

## Lesson 30 — an optional service read is a silent default (r1326)

- **Error class:** a ported body reads `this.services.someConstant`, but boot
  never sets that field. With `?.`/`??` the code runs on `undefined`, so a
  check never matches (soundset voices) or an icon never clears (drunk). A
  wrong `??` fallback becomes the live value (swashbuckler `0x4009`).
- **Prevention:** upstream `static constexpr`/`#define` values are module
  constants in the port, not services. Services are only for real `core->`
  seams, and boot must supply them. Run `node
scripts/report-unsupplied-services.mjs` after adding a service read; a
  name it lists is either wired in boot or replaced by the upstream
  constant.

## Lesson 31 — audits must also migrate every producer of a renamed field, and stubs must implement the whole seam (r1331–r1332)

- **Error class:** a struct field rename (`delta` → `deltaX/deltaY`, r1330) is only half
  the change: `Window.dispatchEvent` was migrated but the host wheel dispatch in
  `apps/game/main.js` still sent `{ delta }`, so the field was silently ignored and CHU
  scrollbars scrolled by the motion delta under `?video=canvas`. Same family: a test
  stub for the Video seam implemented every method the happy path calls except
  `destroyBuffer`, so `Window.releaseBuffer` threw and two tests failed. And a bool→int
  C++ implicit conversion (`SelectActor(i, true)`) silently fell through a strict
  `=== 1` check in JS, rerouting hotkeys to the wrong branch.
- **Prevention:** when a field/type shape changes, grep every producer and consumer in
  the same round (tests included). Test stubs for a seam implement the seam's full
  contract, copied from the interface doc — here `Video.js` (`createBuffer` AND
  `destroyBuffer`, `Video.cpp:71–97`). Port C++ implicit conversions at the boundary:
  `type === true ? 1 : type === false ? 0 : type` at the entry of a function whose C++
  parameter is int but callers pass bool. When a review flips "mechanical port,
  unverified" markers, also check the call sites of the function, not just its body (the
  missing `DrawDebugOverlay` gate in `Map.drawMap` was found exactly this way).

## Lesson 32 — C++ numeric-type semantics recur: sweep the class, pin the boundary (r1339, r1348)

- **Error class:** a C++ type whose JS semantics differ bites repeatedly in new
  places: `size_t encounterArea = -1` wraps to SIZE_MAX upstream, so the JS port
  must compare unsigned (`>>> 0`) — a signed `-1` made `ClearEncounterArea`'s guard
  miss and crash (r1339, WorldMap.h:129). C++ int division truncates toward zero, so
  `Math.floor((bab - 1) / dec)` gave APR 0 where upstream gives 1 for BAB 0 (r1348,
  Actor.cpp:6840). Same family: signed 32-bit bitwise results vs `ieDword` unsigned,
  `float_t` vs double.
- **Prevention:** when one such bug is found, grep the whole engine for the same
  pattern class (sentinel comparisons, `Math.floor(.../...)`, `| 0` on dwords) in the
  same round — don't spot-fix one site. Pin the boundary value in a unit test (BAB 0,
  the -1 sentinel), not just the happy path.

## Lesson 33 — headless probes must drive real entry points with real object shapes (r1340–r1347)

- **Error class:** probes that synthesize plausible-but-wrong shapes fail silently:
  `Pos` as a plain `{x,y}` instead of a `Point` makes `angleFromPoints` return NaN
  (it requires `instanceof Point`) and every range check quietly fails; calling
  `performAttack` without `objects.LastTarget`/`Timers.nextAttack` set early-returns;
  area actors carry a min-HP clamp that absorbs killing blows; the dialog continue
  button is hidden while options are up; one TouchDown event registers one finger;
  save slots load from bytes, not the SaveGame object; `new URL().pathname` needs
  `decodeURIComponent` for paths with spaces.
- **Prevention:** drive the engine through its real entry points (`tryToTalk`,
  `chooseDialogOption`, `loadSavedGame({gam, sav})`, `EventMgr.dispatchEvent`) with
  real classes; when a probe stalls, instrument the guards (wrap `getCombatDetails`,
  `withinPersonalRange`) before concluding the engine is wrong. Record the harness
  gotcha in `decisions.md` the same session — the next probe will hit it too.

## Lesson 34 — platform shims follow the platform's error law, not just its return values (r1345)

- **Error class:** the SDL shim returned -1/NULL on bad input without setting the
  error string, so failures were invisible unless the caller checked
  `SDL_GetError` — SDL2 sets the thread error on invalid params
  (`SDL_InvalidParamError`), and rule 12 wants it logged regardless.
- **Prevention:** in an SDL-shaped adapter, every failure return goes through
  `SDL_SetError` (which also feeds the injectable log hook); pin both the return
  value and the logged message in a unit test. Success returns (0) are not failures —
  don't blanket-log them.

## Lesson 35 — store-law audits: quote from the law, diff the guards, grep with the port's shape in mind (r1350–r1358)

- **Error class (test-side):** asserting with values read AFTER the mutation (stock
  decremented, then `entry.AmountInStock - 1` computed from the already-decremented
  object) produces 5 !== 4 phantom failures; quoting a price from memory instead of
  `sess.price(...)` mispredicts the markup direction (buying from the store's
  perspective is the SELL markup, GUISTORE.py:1035–1040; a stack slot sells as its
  whole Usages[0] count, GUISTORE.py:1227).
- **Error class (audit-side):** name-based coverage greps false-positive on this
  port's shapes — GUIScript handlers are inline `setAction` lambdas with
  `// Name (file.py:NN)` cites (not named exports), and the SDL namespace functions
  are object properties (`\t\tSDL_X(...)`), not `export function`. SDL_WINDOWEVENT_*
  may appear only in comments where upstream handles resize automatically.
- **Error class (semantics):** upstream helpers used inside numeric laws do not do
  the obvious thing — `GemRB.FindStoreItem` counts the FIRST matching entry and
  returns 0 for infinite supply (GUIScript.cpp:7319–7347); `GetRealStockSize` counts
  stock ENTRIES, not copies (Store.cpp:65–69); ChangeStoreItem checks Capacity before
  selling (GUIScript.cpp:7581–7584); GetRealPrice shifts the markup ±5 for
  FEAT_MERCANTILE_BACKGROUND (GUISTORE.py:1763–1767).
- **Prevention:** snapshot gold/stock/slots BEFORE the action and derive quotes from
  the price law; probe in `_tmp_/` first when an assert fails unexpectedly (the engine
  is usually right); when auditing coverage, grep cite comments and property shapes,
  then verify with a runtime probe; after behavior is pinned on real data, do a
  line-level diff of the ported function against upstream for guard clauses and log
  lines the happy path never exercises, and pin boundary semantics (infinite,
  duplicates, empty, capacity-full) in unit tests. Rule-12 catch sweeps: distinguish
  deliberate probes (TLK layout fallback, audit tooling, safeStringify) from real
  gaps, and mark port additions where upstream is silent.

## Lesson 36 — C++ int-narrowing is trunc, and percent math bites only when the operand can be negative (r1360–r1365)

- **Error class:** `Math.floor(x / y)` is NOT the C++ `x / y` when x can be negative,
  and `Math.round` is not the C++ int cast of a positive-but-fractional value
  (r1362: `Size(baseSize*8, baseSize*6)` truncates; r1364: ShareXP `xp / PartySize`;
  r1365: AddExperience `(exp*(100+bonus))/100` — with bonus 0 the product is always
  divisible by 100, so the bug only shows with a non-zero bonus AND a sign that
  makes floor differ, i.e. negative xp scripts). Prevention: at every `Math.floor`/
  `Math.round` division site, ask "can the numerator be negative?" — if yes or
  unsure, use `Math.trunc` (C++ semantics) and pin the negative boundary value in a
  unit test. Sites with provably non-negative operands (orientation 0–15, monotonic
  time deltas, reputation in Python-`//` GUISTORE paths) can keep floor deliberately —
  record which class a site is in the cite comment.
- **Error class (coverage diffs):** method-name diffs against upstream .cpp false-positive
  on statics (`static isCriticalEffectEligible` — grep `static` too), private methods
  (`#restPartyInternal`), inline-with-cites dispatch switches (Window.dispatchEvent),
  enum values packed into keys (Control's ActionKey), and archived/replaced stubs
  (SDL12Video.js is a documented "replaced" seam — check the manifest Readiness line
  before declaring a gap). Prevention: before reporting a missing method, check the
  port's structural idioms and the manifest status; verify with a runtime probe.
- **Rule-14:** engine comments must say "the host's drawing surface", never "canvas";
  the engine's own `RgbaCanvas` framebuffer and GUI `Window` class are engine concepts
  and fine. Sweep `packages/engine/src` for browser identifiers in comments too, not
  just code.

## Lesson 37 — ieDword arithmetic wraps mod 2^32 on BOTH + and −; tick_t is the exception (r1367–r1375)

- **Error class:** once `>>> 0` was added to ieDword additions (r1371–r1373), the
  same law was still violated by ieDword SUBTRACTIONS: C++ `gameTime - x` on
  uint32 wraps to a huge positive where JS goes negative (r1374: Actor.cpp:4061,
  :7407, :7982, :7995 — `gameTime - 1` at gameTime==0 is 0xffffffff, which flips
  real comparisons at game start). Prevention: at every ieDword +/- site ask
  "wrap or not?" — if the field is ieDword/ieWord (check the .h), apply `>>> 0` to
  the result of BOTH additions and subtractions, and to `%` operands. ieVarsMap
  already does this centrally (ie_types.js) — prefer the central wrapper over
  sprinkling. Exception: `tick_t` is `unsigned long` (64-bit on LP64,
  globals.h:160). Keep ordinary `tick_t` arithmetic in the safe-integer
  range. If subtraction underflows or multiplication can exceed that range,
  divide or take the remainder on the exact value wrapped with
  `BigInt.asUintN(64, ...)`. Apply `>>> 0` at the separate ieDword boundary.
- **Error class (sweep tooling):** grep-shape artifacts — shim functions may be
  object properties (`SDL_X(...) {` inside a namespace object) not
  `export function`, so coverage diffs must match both shapes; likewise catch-scan
  regexes must include `logTo(`/`logger.`/lowercase `log(` or they false-positive
  on compliant code. When a "missing function" list looks long, spot-check three
  entries by hand before believing it.

## Lesson 38 — signed int vs ieDword narrowing (`| 0` vs `>>> 0`), percent-multiply wraps before division, rule-12 caller-coverage (r1376–r1380)

- **Error class:** not every integer field is ieDword. `CREItem.Weight` /
  `Inventory.Weight` are signed `int` ("LEAVE IT SIGNED", Inventory.h:157/:194)
  while `Item.Weight` is ieDword (Item.h:195): the CopySTOItem assignment narrows
  ieDword→int (`| 0`), and `Weight += slot->Weight * count` wraps as SIGNED int32
  (r1378). Rule: before choosing `>>> 0`, check the field's declaration in the
  upstream .h — ieDword/ieWord → `>>> 0`, plain `int` → `| 0`, ieByte/ieWord
  narrowing → `& 0xff`/`& 0xffff`. Same for percent math: `stat * percent / 100`
  wraps the PRODUCT mod 2^32 (or as int32 for int fields) BEFORE the unsigned / 100. Use `Math.imul` for the low product, then apply `>>> 0` for unsigned
  division (r1377:
  EffectQueue.h:94/:107, Actions.cpp:481/:4971). setStat's clampStat already
  narrows, which is why STAT_ADD/SUB needed nothing.
- **Error class (rule 12):** a silent `return GEM_ERROR` is fine ONLY if the
  upstream caller logs it (ResourceManager::AddSource logs "Invalid path given"
  for failed Open, ResourceManager.cpp:75–77 — mirrored with RM_SILENT). Where
  upstream itself is silent (ZLibManager guard/short-read/short-write,
  ZLibManager.cpp:19–126), add a marked port-addition log at the failure site
  (r1380). SDL shim failures funnel through SDL_SetError's log hook. When
  scanning, distinguish lookup predicates (return -1/npos) from failure
  returns.
- **Audit-negative results (keep sweeping, they do land):** SDL key switch is
  37/37 identical to SDLVideo.cpp modulo SDL1.2→SDL2 compat aliases
  (SDLVideo.h:25); shim SDLK_ values completed to SDL_keycode.h (r1360); wheel
  accumulator matches SDL_mouse.c 2.0.18+; all divisions in Actor/Movable/
  EffectQueue/Game/Projectile/Map/PathFinder go through Math.* or wrap ops;
  all parseInt calls carry a radix; color-channel math in CharAnimations/Pixels
  provably stays in uint8 range (TINT ≤ 255 by construction).

## Lesson 39 — signed-int products use Math.imul; the log-diff scanner finds dropped upstream logs (r1381–r1386)

- **Error class:** C++ `int * int` wraps as SIGNED int32, not unsigned — for
  signed fields the product needs `Math.imul(a, b)` (ToInt32 wrap), and the
  following `/ n` truncates toward zero (`Math.trunc`), NOT floor (r1386:
  Actor.cpp:4401 difficulty damage mod). So the wrap operator is chosen by the
  OPERAND types, not the field you store into: ieDword operands → `>>> 0`, plain
  `int` operands → `Math.imul`/`| 0`. Narrow fields wrap at their width on
  assignment: ieByte `& 0xff`, ieWord `& 0xffff`, ieDword `>>> 0`, int `| 0`
  (r1378 weight, r1382 charges/stock/slot counts). Before touching a numeric
  site, grep the upstream .h for the field/param types.
- **Error class (rule-12 methodology):** a `Log(ERROR/WARNING, "Owner", "msg")`
  message-diff of each cpp↔js pair (strip `{}` placeholders, compare message
  prefix) finds dropped upstream logs that catch-scans miss (r1384 Actor stat
  guards, r1385 stream/VEF/VVC/Spell/WorldMap/PCStatsStruct sites). Beware false
  positives: messages rephrased in template literals, throws caught by a logging
  caller (boot catches), Python-binding-only logs (GUIScript sender), and logs
  COMMENTED OUT upstream (VFS opendir) — verify each hit by grepping the JS for
  a distinctive fragment before editing. Where upstream is silent, add the log
  as a marked port addition (r1380 ZLibManager); where the upstream caller logs,
  the site may stay silent (ResourceManager::AddSource).
- **Audit-negative:** bare-division/modulo scans of GUI, Video, System, boot.js,
  SDLVideo plugins and packages/sdl/src find only float-by-design sites (color
  normalization, PCM /32768, FPS); SDL_RenderCopyEx clipping matches
  SDL_render.c (src ∩ texture, empty → 0, errors via SDL_SetError hook).

## Lesson 40 — warn-not-fail ports, sibling-function variants, debug-only asserts, and guard-identifying logs (r1388–r1396)

- **Error class (control flow):** a COMMENTED-OUT `return false` upstream means
  warn-and-continue, not throw (r1390: 2DAImporter.cpp:25–30 warns on any non-"2DA
  V1.0" signature and still parses — real BG2:EE V2.0 tables boot with exactly those
  warnings). Similarly an upstream `assert(...)` is debug-only: porting it as a JS
  `throw` changes control flow — upstream logs and continues (r1394:
  Scriptable::ProcessActions :517–521 logs "Last action: {}" and pops the next
  action). Rule: read the lines AROUND the guard before choosing throw vs log.
- **Error class (shared helpers):** sibling upstream functions often differ in small
  ways — Dead (Triggers.cpp:1823) applies the KAPUTZ "{}_DEAD" suffix AND checks
  ieVariable::Format's return, while NumDead* (:624–665) reads the raw name and
  ignores it. When the port shares one helper, verify EACH upstream caller's variant
  (r1393 — caught by the existing NumDead pin before commit). Same for
  FixedSizeString<32>::Format: failure past 32 chars is a real branch
  (CString.h:155–165) — emulate truncation + the log where upstream tests `valid`.
- **Error class (rule-12, log identity):** don't merge adjacent upstream log lines
  into one combined message — the distinct texts identify WHICH guard failed
  (r1396: DialogChoose's "Dialog aborted???" / "Speaker gone???" / "Target gone???").
  The log-diff scanner's false-positive classes now also include the
  `services.log(level, msg)` and `runtime.log(level, msg, owner)` seams (rephrased
  but present: CREImporter, DialogHandler, StatTriggerLinks) and statically-dead
  `core->IsAvailable(...)` guards where the plugin is compiled into the engine
  (r1390 CRE EFF guard — mirrored on a services seam defaulting to available;
  r1395 IniSpawn INI guard left as a noted dead branch).
- **Methodology:** the cpp↔js log-diff sweep stays the highest-yield rule-12 tool —
  this round it found and fixed r1390 (2DA/ARE/CRE), r1391 (six ActionLinks guards),
  r1392 (four AttackCore guards), r1393 (Dead/OpenState/IsLocked), r1395 (IniSpawn),
  r1396 (DialogChoose). Always verify a scanner hit by grepping the JS for a
  distinctive fragment first.

## Lesson 41 — base-ctor dispatch, comment-only logs, scanner fragments, and silent skips (r1398–r1410)

- **Error class (JS class semantics vs C++):** C++ virtual dispatch during a base
  constructor resolves to the BASE class; in JS, `super()` runs the SUBCLASS
  override with its private fields still uninitialized (r1407: Window's
  subviewAdded → `#trackControls` crashed when ScrollView's ctor called
  setVScroll during super). Rule: when a base ctor must run an overridable
  method, gate on `new.target === Base` and let the subclass re-run it after its
  own field init — and pass ctor args (like the SBGLOB template) THROUGH super so
  the base lookup happens once, not twice with a spurious failure log between.
- **Error class (rule-12, comment-only logs):** a `// upstream: Log(...)` comment
  is NOT a log — several ports had the guard with only the comment (r1408:
  Projectile payload caster fallback, Actor/Item "Unhandled damagetype"; r1410:
  fx_uncanny_dodge negative branch). Rule: grep for `// upstream` next to a log
  message and promote it to a real `Log` call. Also keep upstream quirks verbatim
  when they are identity, not typos to fix: the owner string "FXOPCodes"
  (FXOpcodes.cpp:8133) stays as-is for log parity (r1410).
- **Error class (scanner methodology):** a naive fragment grep misses template
  literals (`${x}` breaks the C++ `{}` fragment) and rephrased seam logs — match
  on the text BEFORE the first placeholder (r1408 audit script). And a scanner hit
  can be a silent `continue`/`return false` skip, not just a missing Log (r1409:
  AREImporter's unreadable actor); throw→boot-memo coverage does NOT excuse those.
- **Error class (switch defaults):** a JS `default:` must not absorb a case the
  upstream switch names explicitly — r1410 fx_bleeding_wounds lumped Parameter2
  0 (valid, silent) with unknown (ERROR-logged, IWDOpcodes.cpp:2412). Split the
  named case out of `default` whenever upstream lists it.
- **Error class (log context args):** upstream logs often name the stream/file
  (`str->filename`) — thread a name into the port (`IniFile.name`,
  `parseIni(text, name)`, r1409) instead of logging an empty `{}`.

## Lesson 42 — upstream's own test suite is an oracle; C++ value types ported as JS references break every save/mutate/restore (r1503–r1504)

- **Method:** `_refs_/gemrb-master/gemrb/tests/` had never been mined. `tests/core/SearchMapBuilder.h`
  draws an area as ASCII art (`#` wall, `.` floor, `D`/`O` doors, digit/letter actors), so its
  cases need **no game data** and replay verbatim on the port as pure `TileProps` → `PathFinder`
  queries; `Test_MurmurHash.cpp` gives literal expected values. Start a round here when no
  missing function is left to port: the oracle is independent, exact, and free. Cite the case
  (`Test_PathFinder.cpp:1435`), and prove each pin bites before trusting it.
- **Error class (value vs reference):** a C++ struct assigned into a container (`colors[i] = c`,
  `Palette.cpp:56–60`) is a COPY. Porting that as `this.colors[i] = c` makes the container share
  the caller's object, so any later caller mutation changes stored state **without** bumping the
  derived cache key (here the MurmurHash `version`). Rule: when porting a value type, audit its
  store methods (`set*`, `copy*`, `add*`) _and_ every `const Foo f = get…()` snapshot of it in the
  same round — the reference version of a snapshot usually "works" only because the aliasing store
  swapped the container's object, so making the store faithful silently breaks the restore
  (`Container::Draw` outline colour, `BlitSpriteClipped` colorkey → index 0 permanently black).
  Snapshot with `new Color(c.r, c.g, c.b, c.a)` (or the type's explicit copy idiom) and pin the
  save/restore pair.
- **Probe corollary:** a test probe that reads engine state inside a callback must snapshot values
  too — a live reference asserts the _post-restore_ state, not what the blit saw.

## Lesson 43 — a failing assertion can itself be the OOM: inspect engine graphs never, compare scalars (r1694)

- **Symptom:** one test file died at the 4 GB guard ceiling after ~60 s with a heap of _live_
  data (`Ineffective mark-compacts`) and no assertion message at all. Instrumenting every
  suspect loop (`dispatchKey`, `keyPress`, `performAction`, `setText`, `redrawControls`,
  `MemoryStream`, `loadCommonTables`) found none: the runaway was
  `assert.equal(manager.modalWindow(), null, …)` — node:test's failure path `util.inspect`s the
  _actual_ value, and the actual was a live `Window`, whose graph reaches the manager, the
  interface and every loaded table/font cache. >2 GiB and a minute inside the assertion.
- **Rule:** in engine-tree assertions compare **scalars or ids**, never object graphs:
  `assert.ok(x === null, "…")`, `assert.equal(win.windowId, 3)`, `assert.equal(typeof h, "function")`.
  When a suite hangs or OOMs with no message, suspect the assertion's inspect before the code.
- **Companion (hotkey slots):** `Button::SetHotKey` (Button.cpp:690–716) begins with
  `UnregisterHotKey()`, so a button holds **one** hotkey: a script that calls `MakeDefault()`
  then `MakeEscape()` (LevelUp.py:76–78) ends with ESC only, and ESC then runs the button
  _instead of_ `Window::OnKeyPress`'s `Close()` — grep every `MakeDefault`/`MakeEscape` pair and
  check which key survives, plus `Control::OnKeyPress`'s RETURN path (Control.cpp:328–335) for
  the focused control. Also: a fixture that returns a raw flag mask
  (`isValidStoreItem: () => 1`) can accidentally disable every row it feeds
  (`1 & F.Sell == 0`), so the pin then depends on a disabled control being pressable.

## Lesson 44 — C++ default arguments live on the base declaration; library statics outlive a JS boot (r1698)

- **Default arguments are bound by the static type of the call.** `MusicLoop` calls
  `audio->CreateStreamable(config)` with one argument. The `minQueueSize = STREAM_QUEUE_MIN_SIZE`
  default is declared on `AudioBackend` (AudioBackend.h:85–87), not on `SDLAudioBackend`. A JS
  override that leaves the default out gets `undefined`, and `new Uint8Array(NaN)` built a
  0-byte music ring without complaint. **Rule:** when porting an override, copy every default
  from the base declaration onto the JS method signature, and grep the callers for calls that
  rely on it.
- **Process-wide C++ statics are per-boot in JS.** `ChannelManager`'s `initialized` and channel
  map exist once per GemRB process. A JS process that boots the engine twice (tests, host
  reloads) inherits them, and the second boot's sounds went to the first SDL instance.
  **Rule:** every ported `static` that binds a library or device gets a teardown path, and boot
  runs the destructor chain `~Interface` would run before it installs a new driver.
- **A pin can encode the bug.** The `tm_isdst` pin was computed with the same inverted formula as
  the code, so it passed for months. **Rule:** derive expected values for time and locale fields
  from the C definition (`localtime`), not from the implementation under test.

## Lesson 45 — a host's partial config is not GemRB's populated CoreSettings (r1699)

- **Missing keys are not zero.** `bootEngine`'s `config` is an override object, while
  upstream's `config` is a fully defaulted `CoreSettings` (InterfaceConfig.h). Reading a
  field with `?? 0` therefore invents a value upstream cannot have, and the arithmetic that
  consumes it degenerates: a 0×0 screen size made the audio mute distance 0, so
  `Mix_SetPosition(distance 255)` scaled every spatial sound to silence while music and the
  non-spatial presets kept playing (r1699).
- **Resolve config fields through three sources, in order:** the host's config, then the
  platform seam that realizes the value (the display's `screenSize`, the mounted path, the
  clock), then the `CoreSettings` default. Never a bare `?? 0`.
- **Follow the value into its math.** Before trusting a new `config.X ??` read, grep the
  consumers: a zero there usually means "mute", "nothing found" or a divide-by-zero, not
  "unset" — and the failure is silent, which is why rule 12 logs never fired for it.

## Lesson 46 — an optional call to a misspelt or unsupplied name is a silently dead law (r1708)

- **`obj.name?.()` cannot fail, so it cannot tell you it is wrong.** r1708 found eight
  families of it, among them `anims.LockPalette?.()` (the method is `lockPalette`: no
  palette ever locked, despite a "verified" marker), `svc.displayLearnSpell?.()`,
  `svc.cantUseSpellbook?.()`, `stream.tell?.()` (the method is `getPos`) and
  `dictionary.Get?.()` on a `Map`. Each looked like a port and did nothing.
- **Seams must reach the consumer that reads them.** r1456 wired the IWD effect seams onto
  `fxServices`, but the handlers read a _copy_ of `fxctx` taken at registration. Before
  marking a seam fixed, follow the object the consumer actually holds, not the one with a
  similar name.
- **Prevention.** Call engine-owned objects directly (a missing method then throws in the
  unit test). Keep `?.()` for host-optional seams only, and log their absence (rule 12).
  Periodically run the "optional call to a name defined nowhere" scan from the r1708
  report: any hit is either a documented fallback or a bug.
- **Pass data, not names, where upstream passes data.** `setLockedPalette("fullstone")`
  handed a string to code that indexes seven gradients. When upstream passes a
  `static const` array, port the array, and check which file's constant it is:
  FXOpcodes' stone gradient is 14, Actor's is 93.

## Lesson 47 — a seam's failure signal is the law; a wrapper must never answer success for it (r1759b)

- **The wrapper invented the success, the host was right.** `GameFilesystem.writeFileSync` /
  `appendFileSync` answer `false` on a refusal, but `VFS.js` called them and returned `true`
  regardless. `openLogFileSink` therefore believed its `fopen("wb")` had succeeded on a read-only
  installation: upstream's CachePath fallback and the final
  `Could not create a log file, skipping!` became dead code, and a sink was kept for a file that
  never opened. Each flush then failed for real and the adapter's `appendFile refused` line was
  the only trace — one error per log message, behind a "working" log file.
- **A discarded return is a dead `else`.** Any seam that reports failure by return value must have
  that value relayed by every wrapper it passes through, or the caller's failure branch can never
  run. Grep the wrapper, not the caller: `PosixFile.openNew` tested the adapter correctly while
  the VFS wrapper it also used did not.
- **`!== false` is the relay shape, not a truthiness read.** Adapters that return nothing are not
  refusals (`undefined` = success), a `false` is, and a throw is logged and becomes `false`.
  Pin all three arms; a `Promise`-free seam makes this a one-line test.
- **Retry buffers need a ceiling even when they are correct** (rule 21): keeping a refused chunk
  for the next flush is right, keeping every chunk since boot is a session-sized leak. Cap it,
  drop the oldest deterministically, and name the loss once through a logger that does not
  re-enter the buffer being flushed.
- **Refusal levels carry meaning.** Outside a writable subtree a refusal is the read-only mount
  doing its job (warning); inside it, a refusal is a broken pipeline (error). Logging both at
  `error` trains readers to ignore the console, which is how a real save failure gets missed.

## Lesson 48 — a sprite the driver copied is a snapshot: mutate it only through the driver's invalidate path (r1762)

- **The renderer is a mirror, not a view.** The engine hands the SDL driver sprites; a _driver_
  sprite (`SDLTextureSprite2D`) re-uploads on `UnlockSprite`, but a bare engine `Sprite2D` is only
  _adopted_ — copied into a texture once, at first use. Every later write into its pixels is
  invisible. The glyph atlas did exactly that: `AddGlyph` grew `pageData` after the first draw and
  nothing told the driver, so lazily rasterized TTF glyphs drew as blank advances (missing letters
  in the message pane).
- **Port the driver-side half of the mechanism, not only the data structure.** Upstream's
  `Font.cpp` has three pieces that only make sense together: `Sheet =
VideoDriver->CreateSprite(...)` (:126), `Sheet->LockSprite()` before the copy (:88–91) and
  `Sheet->UnlockSprite()` after it (:110–112). Port the sheet-building without the lock/unlock
  (or build the sprite by hand) and the mechanism only works for fonts whose glyphs all exist
  before the first draw — i.e. never for TTF.
- **Prevention.** Whenever engine code writes into a sprite's pixels _after_ it may have been
  drawn, ask what upstream calls to publish the change (`Lock/UnlockSprite`, `Invalidate`,
  `UpdatePalette`, `SetPalette`) and route it through the driver seam. Pin it with a fake driver
  that counts the calls; a pixel comparison against a software backend cannot see this class at
  all, because both its surface and the texture share one buffer.
- **Same trap, other direction:** a headless-only divergence is a _harness_ fact, not a port law.
  Here the web was right (TTF for `fonts.2da FLAGS=0`) and Node was the fallback; verify font
  selection against `ResourceManager.cpp:194–213` before "fixing" the host that disagrees.

## An annotation pass merges into the doc block — it never prepends a second `/** */`

The r1609 verification sweep added its "verified, unit-tested" note by _prepending_ a fresh
`/** TryToDefend (GameControl.cpp:2063–2066) — verified … */` line above the existing one. In JS the
last comment block before a definition is its doc, so the old (correct) block was orphaned and the new
one — with a span guessed from a nearby body — became the function's documentation. The same pass did
it to `TryToPick`, `HandleDoor` and (differently) left the class doc stranded above `runGUIFunction`.
Two consequences to check for in any file an annotation pass touched: `grep -B1 '^\s*/\*\*.*\*/$'` for
a `/** */` line directly above another, and a doc whose span names a _different_ function.
**Prevention.** Annotations edit the existing block (or append a `*` line inside it); before adding a
span, confirm the span's owner is the function being annotated, and prefer the r1821 instrument
(`port-depth --cite-outside`) over trusting a copied line number. `check-oracle-cites` cannot see this
class: it proves the cited line exists, not that it belongs to the same body.

## Marker grammar: the suite name must sit on the `unit-tested` line (r1835)

`verify-status-core.countMarkers` reads `verified,\s+(?:[*/]+\s+)?unit-tested\s*\(([^)]*)\)` — the
parenthesised suite may follow on the same line or after the comment's `*` prefix, but a marker written as

```js
// … then log and fail. — verified, unit-tested
// (r1835-area-counter-triggers.test.js).
```

counts as **unpinned**, because the `//` between `unit-tested` and `(` is not part of the accepted
separator. Two rules follow: put `— verified, unit-tested (<file>).` on one line (wrapped prose goes
above it), and when a batch re-point reports fewer markers than expected, check that the edit did not
wrap the suite onto a new comment line before assuming the law is unpinned.

## Round refresh (r2083): a getter that answers an object is a live view — copy before you store

One live-play bug, one generic family: **the C++ getter returned by value and the JS getter
returns a reference**, so a snapshot became an alias and a later write-through hit the real
object.

`GlobalTimer` stored `gc->Viewport()` and `gc->Viewport().origin` as its pan/shake snapshots
(`GlobalTimer.cpp:46,88,99,105,268`). In JS those are the camera's own `Region`/`Point`, so
`goal` _was_ the camera: `DoStep`'s `goal.Invalidate()` wrote `(-1,-1)` into the viewport and
the world drew black until a portrait click re-centred it (a critical hit's shake reaches that
limb every time — `Projectile.cpp:413–416`).

- **Prevention.** When porting an assignment from an upstream getter, ask what C++ _returns_:
  a value type (copy it: `new Point(p.x, p.y)`, `new Region(r)`, the type's copy idiom) or a
  pointer/reference it genuinely owns (alias it). Grep the receiver afterwards for mutators —
  `invalidate()`, `+=`, `x =`, `scale()` — because the aliasing only bites on a write, and the
  read-only version looks correct for months.
- **Detection.** The failure shape is a _sentinel in the camera/state_: a coordinate of
  `(-1,-1)`, a sprite losing its colorkey to index 0, a store reverting to the caller's object.
  When a symptom looks like "state jumped to a value nothing assigns", search for the sentinel
  writers (`invalidate()`, `reset()`, `Invalidate()`) before hunting for the mover.
- **Verification.** Unit pins on the owner are necessary but not sufficient here: this bug was
  invisible to every existing `GlobalTimer` test and only appeared in the real host. Reproduce
  in the browser (`?game=/game&debug=1&area=…`, Playwright, wrap the camera setters) before
  claiming a viewport/visual fix, and re-run it afterwards.

## Round refresh (r2059–r2060): the seam-shape family — one flag, two shapes, every bag

r2059 was a gate lesson, r2060 a seam lesson. Both are worth a pre-flight check.

**1. A seam key with two shapes is worse than a missing key.** `core->config.UseAsLibrary` is a `bool`
member upstream, tested as a value at a dozen sites. The port delivered it as a **function** on
`fxServices` (`() => Boolean(config.UseAsLibrary)`), as **nothing** on `actorServices`, `mapServices` and
the game-data bag, and as a `false` default in each consumer's own `svc()`. A function object is truthy,
so the two `FXOpcodes` handlers that _test_ the key always took the library-mode arm (a same-resref
`Protection:Spell2` could never `FX_ABORT`) while the sites that needed library mode _on_ always saw
`false` (a resave rewrote charge counters). Both directions were silent.

- **Prevention.** Before trusting a boolean seam, grep every read of it and check the **shape** at each
  end: `rg 'useAsLibrary' -n` must show only value reads, and every bag a reader can see must carry the
  key from one boot expression. A call form (`ctx.flag()`) next to value reads (`ctx.flag`) is the
  smell; a `?? services.config?.…` fallback inside a consumer is the drift already happening. Pin it
  with a scan test (no call form under `packages/engine/src`) plus a boot-level shape assertion on each
  bag, not only a unit test of the law with a hand-passed value.

**2. The classic gate is part of a text/string round, not just a final-commit chore.** r2055's encoding
law was green on the EE-default suite and wrong on classic data (`ISO-8859-1` writer vs `windows-1252`
reader): `œ` came back as `S` and `—` as `\x14`. `npm run test:data` caught it only because it was run
at all. **Prevention:** a round that touches an encoding, a string table, a font or a text path runs
`npm run test:data` in that round; a load-sensitive fixture (a guard pin that reports `143` instead of
`137`) is a fixture bug — make the breach immediate instead of moving the bound.

## Round refresh (r2053–r2058): a law with two homes, and the joint doc block

Two families surfaced across six rounds, both worth a pre-flight check.

**1. A law with two homes.** The ported mechanism exists, is cited and is pinned — and a second,
convenient copy answers the same question somewhere else, usually shaped around BG2:EE because that
is the target in front of us. r2053: `Video.createDisplay` had no production caller (the host built
its own canvas), so `LoadGemRBINI`'s `WindowTitle` was inert. r2054: the vendored
`unhardcoded/<GameType>/gemrb.ini` was selected by a `bg2ee ? … : bg2` ternary, so IWD2/PST booted on
BG2's `[resources]`. r2055: `LoadEncoding` was ported, but boot froze a `bg2ee`-only encoding string
and the TLK cache guessed from the file path. r2056: boot answered six `GameCheck.py` questions
inline (`isAnyEE: gameType === "bg2ee"`), and `IsAnyEE` is bg2ee **or bgee or pstee**. r2057: the aux
talk table's `combined` format was keyed off the type name while the identical EE question two lines
below read `GFFlags.HAS_EE_EFFECTS`.

- **Prevention.** When a flag or a census note says FEATURE-DROP, ask "is this a _missing_ law or a
  _duplicated_ one?" — then `rg 'gameType\s*===\s*"|GameType\s*===\s*"'` and any literal family
  test is a suspect. The ported home is the answer: `GUIScripts/GameCheck.js` for families,
  `Interface::TLKEncoding` for text, each game's own `gemrb.ini` for setup, the engine's display seam
  for windows. A deviation that a platform boundary does not force (rule 11) is a second home too —
  state it at the seam or delete it.

**2. The joint doc block credits only the first body.** One `/** A / B (File.cpp:54–59 + 61–66) */`
above `a()` leaves `b()` with no doc of its own, and a range written with a `/` or a `+` and no file
name (`File.cpp:54–59 + NNN–NNN`) is unreadable to the cite parser. The census then reports UNCITED on a faithful
body, which reads like a missing port and is not one. r2058 found the three that survived the earlier
sweeps (`Window.focusGained`, `Window.unRegisterHotKeyCallback`, `ContentContainer.setMargin`).

- **Prevention.** One doc block per body, with the full `File.cpp:NNNN` written again for the second
  span; after any annotation pass, re-run `port-depth --all --seams --json` and require
  `UNCITED: 0` (the instrument credits a block only when it names this body's span).

## Round refresh (r1879–r1880): the store behind an accessor, and the view hierarchy a window hides

Two verification rounds produced one wrong-law class and one fixture class worth a generic rule each.

- **Lesson — the store behind a `GemRB.*` accessor is part of the port (r1880).** GemRB has two
  int-returning dictionaries with near-identical names: `GetVar`/`SetVar` are the GUI dictionary
  (`core->GetDictionary()`, GUIScript.cpp:4054–4066) and `GetGameVar`/`SetGlobal` are the game globals
  (`game->GetGlobal`, GUIScript.cpp:4176–4183). Both answer a number for a missing key, so a port that
  wires the wrong one has no failure signal at all — `UpdateAnimation` read `APPEARANCE` from the GUI
  dictionary while `InventoryCommon` wrote it with `SetGlobal`, and the PST disguise branch was dead for
  the whole life of the port. **Prevention:** before wiring a `GemRB.*` value seam, read the C++ the
  Python name resolves to and match the _store_; then grep the writers (`SetGlobal`, `SetVar`, `SetMapVar`)
  and confirm reader and writer agree. The GUIScripts' whole `GetGameVar` surface is three names
  (`CHAPTER`, `completed`, `APPEARANCE`), so this audit is minutes, not hours.
- **Lesson — a `Window` is a `ScrollView`: its children are the `ContentView`'s (r1879).** Upstream
  forwards `AddSubviewInFrontOfView`/`RemoveSubview`/`SubviewAt` into the content view
  (ScrollView.cpp:273–280), and the port's `ScrollView` does the same (`ScrollView.js:279–285`), so a
  window's own `subViews` holds only the content view and the bars. A fixture asserting
  `window.subViews.includes(child)` therefore fails against a _correct_ engine; use
  `containsView`/`getControl`, and remember `removeSubview` on a window is a content-view removal.
- **Lesson — an accessor may be a snapshot, not a live read (r1879).** `View.HasFocus` in GUIScript is a
  bool written into the Python wrapper on every `GetView` (`GUIScript.cpp:13550`), not a method call, so
  upstream's guard reads the focus state _at that GetView_. The port's live `hasFocus()` agrees only
  because it asks the manager at the same moment. When a Python script reads an attribute that C++ fills
  during object construction, check whether the port's equivalent is live or captured before "fixing" a
  difference.
- **Prevention for the pin-integrity class (r1875, r1879):** a fixture that builds its own scene can
  encode the same misunderstanding as the bug it is meant to catch. Assert the _effect_ upstream names
  (a window closes, a value reaches `setPlayerStat`, a pause call happens) and add the converse case
  where the law says "must not" — both r1880's disguise pins and r1879's `null`-window pin only became
  real evidence once the reverse case was asserted.
- **Lesson — a doc-tweak one-liner can truncate the file it reads (r1895).** The pattern
  `open(p, "w").write(open(p).read().replace(a, b))` opens the handle for writing **first**, which
  truncates the file, and only then reads it — so the "edit" silently blanks the file. It happened to
  `docs/engine/verification-baseline.json`, which then failed `npm run check` as an unparsable JSON
  document while every other gate line looked normal. **Prevention:** in a single-shot edit, read into
  a variable and reopen for writing (`s = open(p).read(); open(p, "w").write(s.replace(...))`), or use
  the edit tool; after any scripted rewrite of a tracked file, run `git diff --stat` — a diff that shows
  only deletions is a truncation, not an edit.
- **Lesson — a fake that authors the name under test cannot see the bug (r2086–r2088, the FA-22 family).**
  Every GUI-script defect this sweep found had the same hiding mechanism one layer down: the module's
  own test built an `svc` fake that supplied exactly the name the module read (`vars`, `getWindow`,
  `refresh`, `returnToStart`), so a name no script owner defines looked exercised. `FA-22` described the
  fake's _value_ half; the census sees only names with no seam _at all_, and a bound name with the wrong
  law is invisible to both.
  **Prevention:** when a facade name's provenance is in question, make the fake's member a **throwing
  getter** (`get vars() { throw ... }`) and let the positive assertion run through the real binding /
  registry. A fake that answers the call quietly will pass either way — the throw is what proves the
  production path never reads it.
- **Lesson — the host is the only thing that can make an invented name look correct (r2086–r2088).**
  `svc.returnToStart`, `svc.vars` and `svc.getWindow` all "worked" in the browser because `apps/game`
  supplied them (a page reload, `eng.dictionary`, `getScriptingView("WIN_INV", 0)`) — the same value the
  engine would have produced on its own, which is why nothing failed visibly. A host-side member that
  re-implements or merely mirrors an engine call is not harmless: it hides the engine path from ever
  running, so its bugs (the missing `UpdateActorConfig` in `SetVar`, the missing `WIN_INV` alias read)
  stay latent.
  **Prevention:** for every `svc.<name>` a script reads, ask which `.py` line it is; if upstream has a
  binding / `GetView` / module helper for it, the host must not supply a substitute. Grep the host for
  `name:` before trusting a green host test.

## Round refresh (r2102–r2111): the name is not the type, and one literal can play two roles

Ten rounds of one family — a _second home_ for an engine law — but the two shapes that hid it longest are
worth a pre-flight check on any seam or census round.

**1. A container's accessor name is not its type.** `Game::CurrentArea` is the area **resref**
(`Game.h:266`); the `Map` is `GetCurrentArea ()`. The port spells the field `game.currentArea` (a string)
and the accessor `game.getCurrentArea ()`, so ten bindings that read `gs.game?.currentArea` as if it were
the map compiled, ran, and silently refused — every `?.` guard answered "no map"/"no sender". r2103 had
already fixed one of them (`createMovement`) and left a comment saying exactly this; the other ten waited
four hundred rounds because nothing forced a re-read. **Prevention:** when a binding (or any caller) needs
a _behaviour_ from a value, check the upstream **field type** before choosing the port's member — `Game.h`'s
`ResRef CurrentArea` next to `Map* GetCurrentArea ()` is the answer; a JS property named `currentArea` is
not evidence of anything. **Detection:** a guard that is always taken (`if (!map)`, `?? ""`, `|| null`) on a
value that "is" an object is the smell; in a live boot it shows up as a refused action with no error.
**Test rule:** a fake must keep the field's real type (`currentArea: "AR0602"`) and add the accessor; a fake
that models the defect (`currentArea: map`) pins the bug and hides the fix (`r1720`, `r2089`).

**2. One object literal, two roles — a "duplicate" is only duplicate in one of them.** `hostWindowServices`
is spread _under_ the engine facade for the scripts (`{ ...eng.guiScriptSvc (), ...host }`) **and** published
raw as `guiHooks.windowServices`, the engine's hook bag. Its 32 name overlaps were real shadows in the first
role and the _only_ supplier in the second, so the r2109 census is the right instrument and "delete every
overlap" the wrong conclusion: `gs`/`game` had to stay, and a harness that bound the raw bag as a script bag
(`gui-dualclass`) failed the moment a forward it relied on left (FA-81). **Prevention:** before deleting a
member of any shared bag, list the roles the object plays (spread source? hook bag? test fixture?) and grep
for each; the facade's own `guiHooks.windowServices?.X` lookups are the tell that a member is an injection
point, not a duplicate. **Test rule:** a harness builds the bag production builds (`{ ...facade, ...host }`),
never the hook bag.

**3. A census parser must know the syntax it parses, and prove it is not vacuous.** The r2109 test extracts
member names out of three sources with a brace/quote scanner. It reported `game` missing after that member
became a getter (`get game ()`) — a false negative that failed the test loudly, which is the point; the fix
was a second regex for accessor forms. **Prevention:** every source-parsing census asserts a floor on what it
found (`facade.size > 80`, `pyBindings.size > 200` here) so "nothing matched" can never read as "nothing
wrong", and its member grammar covers `name:`, `name (…)`, `get/set name`, and `...spread` it can resolve.

## Round refresh (r2112–r2122): the instruments this port built can lie, and one of them was caught lying

Eleven rounds spent giving the hard rules an instrument (rule 2's headers, rule 8's test floor, rule 12's catch
census, rule 14's vocabulary, rule 18's ledger, rule 21's loops) plus three real fixes that those instruments
surfaced. The recurring families are all **meta**: they are about the measuring and the recording, not the emulated
law, and each one cost a round to learn.

**1. A probe that "repairs" what it cannot parse destroys the thing it measures.** The license census read a
600-byte window per file, so fourteen headers that merely straddled byte 600 looked truncated; the repair path then
rewrote those whole lines and clobbered the prose of 121 files before it was reverted. The defect count was real
(83 files had no identifier at all); the _repair_ count was the lie. **Prevention:** a census reads whole files —
a byte window is a display convenience, never a parse input — and a repair tool may only **insert** where nothing
exists. Rewriting an existing line requires an exact full-line match (prefix, value, suffix) and must skip
everything else silently-but-logged. **Detection:** a repair count far above the census' defect count means the
parser is inventing defects; stop and re-measure before writing anything.

**2. A test can pin the bug.** `store-session.test.js` asserted `identify(...).cost === 30` and titled its test
"identify and rooms/drinks/cures charge gold" — the divergence the ledger row called ST-21, encoded as a passing
assertion. Fixing the law turned that test red, which is the only reason the pin was found. **Prevention:** when a
row says "the port diverges at X", grep the tests for **X's diverged value** before writing the fix; the answer
tells you which pins must move with it. A green suite is evidence that the port matches _its tests_, never that it
matches the oracle. **Detection:** a fix commit that does not touch any test which mentions the old behavior is
either untested or pinned-to-the-bug.

**3. An instrument needs three parts, or it is decoration.** Every guard built this sweep needed the same shape, and
the two that lacked it lied: the test-floor guard's first version resolved specifiers against the wrong base and
reported **0 of 505** modules loaded — a vacuous pass that read as "everything is untested"; the ledger guard's
first parser split cells positionally and mis-read ~100 rows because findings quote `a || b`. So: (a) a
**non-vacuity floor** calibrated above the real count (`FLOORS = { modules: 500, tests: 1 100, reached: 440 }` in `scripts/check-test-pins.mjs`, measured 505 / 1 212 / 452 when this was written), which
fails before a broken walk can report success; (b) a **stated limit** in the header — loading is not asserting, a
`break` in an unreachable branch satisfies a loop scan, a read-out is not a proof; (c) a **mutation check** in the
round that builds it, recorded in the doc, because "I added a guard" and "the guard fails when the defect returns"
are different claims. **Detection:** a guard whose output is 0 problems on the first run is unproven, not clean. The same applies to a
pin, and the mutation must be the **revert**: r2123's first `containsView` test asserted `false` for a null view,
which the pre-fix code also answered — a vacuous pin that went green against the bug. Reverting the fix and watching
the new test go red is the only version of this check that means anything; a child double that throws when it is
descended into is how that one became real.

**4. A source assertion must match the statement, not the formatting.** Two pins read a call straight out of a
source file (the console pane's `setFlags`, the action bar's import) because the law sits behind a window factory
whose fake would prove the fake — the right call, stated in the test. One of them then failed in the gate: biome had
merged the new import into an existing one from the same module, and the regex demanded the line exactly. The gate
caught it (8 120 passed, 1 failed), but the round before the gate did not. **Prevention:** run `check:fix` **before**
the test run that certifies a source pin, and write source assertions on statement shape (`import \{[^}]*name[^}]*\}
from "…"`), never on whitespace, ordering or line position. A source pin should also carry the one-line reason it
exists — "this call is unreachable without the full control tree" — so the next reader can delete it the day the
behaviour becomes reachable.

## Round refresh (r2123–r2133): a reference is a claim about a _subject_, not just a range

Eleven commits of citation work (the GUI-5 tracker: 1 017 → 455 rows) turned up one recurring error family in a
shape this log had not named. Every case below was found by reading the cite against its body, never by a number
being out of bounds.

**1. A cite names a subject; the numbers only locate it.** The tracker started as a range check, which let a cite
drift onto a neighbouring function and still pass (wave-16: six EffectQueue, four Table, three STO). The stricter
version asks whether the _name_ appears in those lines — and immediately exposed a second family the range check
could never see: **names that exist nowhere near, or nowhere at all**, with numbers that look perfectly plausible.
`GetKnownSpell`/`GetMemorizedSpell` were cited at each other's lines (both valid line numbers, both wrong —
r2133); `GUIFactory::LoadWindowPack` is pure virtual and the read happens in `CHUImporter` (r2133);
`GameControlLocateActor` is a scripting binding, not a method on the class the cite named (r2133);
`Interface::RunFunction` pointed at a `LoadProgress(100)` error return. **Prevention:** before trusting a cite you
are re-reading anyway, ask _what is the thing, and which file actually does it?_ — `grep` the symbol name across
the oracle once rather than accepting the file the comment already names. **Detection:** a checker that only
compares ranges is decoration for this class; make it compare the **name** and report the nearest lines that do
contain it.

**2. A citation may name a type, an enumerator, a table row or a concept — each has its own truthful form.**
Only one of those has a "definition" to brace-match, so bulk re-anchoring fails loudly on the rest and tempts a
wrong fix. The forms that survived: a **type** is pinned at its declaration line (`struct CstrHash {`, `using
AudioBufferCache = …`); an **enumerator** at its entry inside the `enum` header, not past it (`SV_TOUCH`,
GUIScript.h:22; `InputAxis`, EventMgr.h:62); a **table row** is `{ "keyword", GameScript::Symbol, 0 }`, where the
CamelCase spelling of the row can never match the lowercase string — write `keyword → Symbol (File:NNN)`; a
**concept** (`SECONDS`, `TypeError`, `NUL`) must not sit in the name slot at all, or it reads as a claim that a
symbol of that name exists. Reword so the concept is prose and the file cite stands beside it. **Prevention:** when
the tool says "no definition or call line", do not nudge the number — classify the row first.

**3. A multi-variant tree needs the variant in the path.** Five GUIScripts ship a `GUIJRNL.py` (bg1/bg2/iwd/iwd2/pst)
and several ship a `LoadScreen.py`; an unqualified cite resolves to whichever the tool indexed first, so every
number is silently read against _another game's_ file. `GUIJRNL.js` (the pst journal) and `boot.js`'s
`LoadScreen.py` row were both "drift" that was really ambiguity — qualifying the path (`pst/GUIJRNL.py`,
`bg2/LoadScreen.py`) made the existing numbers line up (r2132, r2133). **Prevention:** in a tree with per-game
variants, the path is part of the reference; a bare basename is not shorter, it is a different file.
**Detection:** "the name is nowhere in this file" on a GUIScript almost always means the wrong variant, not a
renumber.

**4. A grouped cite hides omissions.** `A / B (File:1–2)` is checked as _B_ at 1–2: the first name is not checked
at all, and the pair reads as if one range covers both. Splitting every grouped pair into `A (File:x–y)` and
`B (File:z–w)` found the second name's number was often absent or belonged to a sibling (r2129's trigger titles,
r2133's `GetSpell / PlaySound`). **Prevention:** one name, one range, one row — the split costs a line and buys
the check.

**5. The tracker is code, and it drifts like code.** Two rounds changed the checker itself rather than the cites
(a range inside the named symbol's own definition is a _sub-line pointer_, not drift; Python scopes are
indentation-based, so span detection needs `def`/`class` dedent), and the honest backlog moved 1 017 → 829 → the
number reported today. **Prevention:** when a tracker's count looks like a backlog, verify the instrument on a
hand-checked sample before trusting it — an unverified count is a guess wearing a number. **Detection:** a fix
commit that is "N citations re-anchored" with no reading pass behind it; bulk renumbering without opening the
oracle file is how a wrong cite acquires a confident-looking line number.

**6. Verify a span end-to-end before writing it, and say so in the round.** Every C++ span written in these rounds
was read as three lines — signature, closing brace, blank line after — because brace matching on a file with
strings and preprocessor blocks can end early (r2133's `SpawnChildren` enclosure, where a sub-line pointer had to
be reworded rather than renumbered). A span whose end nobody looked at is the same class of error as a number
nobody checked.

## Lesson 49 — a cite's name slot is an identifier, and the identifier may live in another file (r2143–r2148)

The cite sweep that took the tracker from 1 017 to 185 rows produced five recurring shapes,
all of them cheap to prevent and all of them invisible to a range-only reading.

**1. Prose in the name slot.** `Identifier (File:range)` is checked by the identifier, so
whatever word sits before the parenthesis _is_ the citation's subject. Comments and test
titles naturally put prose there — "extra slot IDs" → `IDs`, upstream's own "global phase"
→ `Phase`, "30 FPS" → `FPS`, "switches to NONE" → `NONE`, "vs stat DC" → `DC`, "at/above
SLOTS" → `SLOTS`, "does not create CHAPTER" → `CHAPTER`, "InfoPoint NAME" → `NAME`. The
span can be perfectly right and the citation still wrong: it names something the file does
not define. **Prevention:** a name slot holds only an identifier the cited file actually
contains — put the prose before it (`IsTargeted (Game.cpp:2690–2703): PCs + controllable
NPCs`) or name the real constant (`EFX_PROFILE_REVERB_INVALID`).

**2. The identifier may not be in the cited file at all.** `ClearDialogStart` has no
`TextArea.cpp` body (header inline, `TextArea.h:183`); `BundleDirectory` is an enum in
`System/VFS.h`, while `VFS.cpp:143–155` is the `switch` that uses it; `RUN_BLOCK` is
`BIKPlayer.h:88` though the table it reads is `binkdata.h:108`; `ResolveCase` is
`System/VFS.cpp:358` and never appears in `FileCache.cpp`; `GetLighting` is `Map.cpp`,
not `AREImporter.cpp`. **Prevention:** before writing a cite, grep the _identifier_ in the
oracle tree — `File.cpp` may only be where the symbol is used.

**3. The identifier may not exist upstream at all.** `SyncVersion`, `PutInfoPoint`,
`SetVarAssoc`, `Interface::OpenStore`, `View_SetText`, `SetupSpellSlots`,
`UpdateQuickSlots`, `MoveBetweenAreasEffect`: each was a port-local or remembered name that
no oracle file defines, and each produced a cite that could never resolve. **Prevention:**
if the grep in (2) finds nothing, the name is wrong — find the law (the enclosing function,
the dispatch table, the renamed method) before writing a number.

**4. A grouped name/range pair checks only the neighbour.** `A / B (File:1–2)` checks `B` at
1–2; `A + B (File:1–2,3–4)` checks `B` at 1–2; `BumpAway + FindBumpSpot + IsOutOfTheWayOf
(Movable.cpp:251–273)` was exactly `BumpAway`'s body with two other names riding along, and
`GetActor and GetPCStats (GAMImporter.cpp:352–356,423–452,509–532)` had two ranges inside
`GetActor` and one in `GetPCStats`. A test title is worse because it maps names onto numbers
_positionally_: `SetTeamBit/ChangeStat/ChangeStatGlobal (Actions.cpp:517,371,394)` pairs the
checked name with the first number, which belongs to a different function. **Prevention:**
one name, one file, one range — in comments and in test titles alike.

**5. A span that starts on the line above, or ends in the next function.** The most common
drift in the whole sweep: the cite points at the comment line above the symbol
(`DC_START_BITS` 1009 → 1010, `CHARGE_COUNTERS` 134 → 135), at the declaration above the
body (`GetPitch` 103 → 99), or at a range whose tail runs into the following function
(`MBStringFromString` 138–148 stops inside `TLKStringFromString`). **Prevention:** write a
span the way it will be read — signature line, closing brace, blank line after — and say in
the round that the three lines were looked at.

## Lesson 50 — a guard is only as good as the mutation that proves it, and the proof is cheap (r2149–r2157)

The last nine rounds built three checkers (`check-catch-logs`, `check-refusal-logs`,
`check-loop-bounds`) and refreshed one (`check-found-issues`). Two of the three passed on the
first tree they were run against and were still **wrong**, in the same way: they were measuring
something adjacent to the rule. Writing the defect back — deleting the log line, deleting the
`bound:` line, reopening a fixed ledger row — took a minute each time and caught both.

**1. An exemption marker must not be satisfiable by prose that cites the rule.** The catch guard
first accepted `rule 12:` anywhere in the body. The fix for the very defect it existed for carried
the comment `// rule 12: the status bar is not the dev console`, so the body exempted itself and
the mutation came back green. The marker is `rule 12: exempt` now — the word is the contract.
**Prevention:** an exemption is a deliberate act with a word of its own; if the marker's prefix can
appear in ordinary discussion of the rule, the prefix is too weak.

**2. Match the guard's granularity to the defect's.** The refusal guard first asked that the
_function_ containing `return GEM_ERROR` log somewhere. `BIFImporter.openArchive` has six refusals
and one log, so deleting the `cannot open '{}'` line still passed. The rule is branch-level now (the
innermost block holding the return), and the tree still measures clean — granularity was free.
**Prevention:** before shipping a checker, ask what the _smallest_ unit is that can be wrong (the
branch, the loop, the line) and check that unit; then re-run the tree to see whether precision
costs anything.

**3. A window is a comment's neighbourhood, not its function.** The loop guard allowed the `bound:`
line within three lines above the loop; a function's own doc comment ended three lines above and
satisfied it, so the guard read the wrong comment. Two lines, and the doc comment cannot reach.
**Prevention:** when a rule is enforced by a nearby comment, the test suite gets a case where the
_wrong_ nearby comment is present and the guard must still fail.

**4. A gate that never fails is not a gate — mutation-check it the same round it lands.** Each of
the three guards ships with its own mutation in the commit message (`delete this line → fails at
this line; restore → green`), because the next reader cannot re-derive that the tool ever worked.
**Prevention:** the round that adds or changes a checker states the mutation and its result, in the
commit body and in the found-issues row.

**5. "Waits for data" is a claim about a name, and the name may be a binding.** ST-20 said its row
waited on an IWD identify-row sprite port that did not exist; grepping the _name the note used_
(`SetSprites`) across the whole tree found two live callers in a second — it was the
`Button_SetSprites` binding, already wired. **Prevention:** one grep, using the note's own name,
before believing any row that says it is blocked.

## Lesson 51 — the oracle's test suite is not our coverage; a neighbour's green proves nothing (r2175)

Recorded with the audit: [`gemrb-test-suite-audit.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/gemrb-test-suite-audit.md).

Upstream ships tests, but they are opt-in (`USE_TESTS`, default off), they date from 2023 onto a
2003 codebase, and they cover 20 files / 233 cases of pathfinding, strings, VFS, importers and an
audio buffer — nothing for `Actor`, combat, `FXOpcodes`, `GameScript`, `WindowManager` or fonts.
So the tempting shortcut — "upstream already tests this, the pin can wait" — is false twice over:
most of the engine has no upstream test, and where one exists, `Test_PathFinder` passing in C++
says nothing about `packages/engine/src/core/PathFinder.js`. The two implementations are different
code with different failure modes; a green upstream run is not evidence about ours.

What upstream's suite _is_ good for: **case design**. `SearchMapBuilder.h`'s ASCII search maps,
`Test_VFS`'s encoding fixtures and `Test_DataStream`'s encrypted-stream inputs are well-chosen
edge cases we would otherwise have to invent. Take the input that made them think, then write the
pin against our API (Lesson 21).

**Prevention:** before deferring a pin on the grounds that "the oracle tests this", name the
upstream test file and read its coverage; if it exists, borrow the case and write our own pin, and
if it does not, the pin is ours with nothing borrowed. Either way the module is pinned in this
repo before the round ends.

**Why it is urgent rather than tidy:** the ground truth behind every one of these questions is the
original binary on period hardware in front of someone who remembers the game — and that tier is
expiring faster than the C++. A question deferred is not waiting for a cheaper moment; it is
drifting towards unanswerable. See "The oracle is a depleting asset" in
[`reference-sources.md`](../../../packages/engine-docs/reference-sources.md), and capture the observed value, not just the
formula derived from it.

## Lesson 52 — an undefined constant is the quietest bug this port has (r2239–r2240)

Reading a member an enum object does not define gives `undefined`, and every common use of a
constant swallows it: `flags | undefined` keeps the other bits, `getStat(undefined)` answers 0,
`x === undefined` is just false, `?? 0` substitutes a wrong but valid id. Seven such reads
survived unit tests, lint, the CHU harness and the live BG2:EE runs, because each one only
disabled a branch — a PST thief's float-menu actions (CHU-83), the IWD2 overview's spell list
(CHU-84), the message window's WF_BORDERLESS (CHU-85), the casting-sound channel (CHU-86), an
IWD opcode's on-hit payload (CHU-87), two log levels and a rule-12 drop log (CHU-88/89).

Prevention:

- Name constants from the module that defines them; never default one with `??`. A wrong
  import name fails at load; a wrong member never fails.
- Upstream's flag families are separate enums (`WF_*` window flags vs `IE_GUI_VIEW_*` view
  flags); OR them from their own objects, even when the Python ORs them in one expression.
- The same silence one layer down: `gs.GetCombatDetails?.()` on an object that has no such
  member (CHU-90). Both the unit fake and the real-engine test _added_ the member to the object
  they stubbed, so the gap could not fail. Stub only a member the live object has; when in
  doubt, assert `live.member !== undefined` before replacing it.
- A C++ call's trailing flags are not script arguments: `RunFunction(mod, fn, false)` passes
  `report_error`, and `RunFunction(mod, fn, id, true)` packs `id` into the argument tuple.
  Porting the flag as an argument, or the id bare, silently changes what the script receives
  (CHU-94/95). Read the C++ signature before mapping its parameters.
- A `runtime.X?.()` or `services.X?.` read is only as good as the code that sets `X`.
  Probe the live object for the member (dump a booted runtime's keys) before trusting an
  injected-fake test: CHU-92 and CHU-96 were seven actions whose tests passed the member in
  by hand while boot never set it.
- `npm run check:enums` (`scripts/check-enum-members.mjs`, in `npm run check`) rejects any
  `X.member` read of an imported enum-like object that lacks the key. Its first run on the tree
  found the two boot.js reads the hand scan had missed — the proof Lesson 50 asks for.

## Lesson — a failing assertion on an engine object is a memory bomb

**Observed (2026-12-08, r2202):** one stale pin asserted identity between `undefined` and a
`TextArea`. `assert.equal` failed and then serialised the operand: the GUI graph (`Control` ↔ `View`
↔ `ScrollView` ↔ `ScrollBar`, action closures, timer objects) is cyclic, and a full-depth inspect of
one 20-line TextArea is **16 MB of text**. The diff/report built from it grew the process past
**1.26 GiB in <250 ms**; two unguarded runs reached **75 GB** and **120 GB**. Nothing in the engine
was leaking — the _failure message_ was.

**Why it is a class, not an accident:** every engine object is a large cyclic graph, so _any_ failed
`assert.*` that receives one as an operand can serialise it. The bigger the fixture (a booted
`Game`, a `Map`, an `Actor`), the bigger the bomb — and it goes off only when the test is already
failing, i.e. exactly when you least need a Gigabyte of diff.

**Prevention (all now enforced, not remembered):**

- Compare **scalars or identity of a named field** (`assert.equal(bar.superView, area.scrollview)`),
  never a whole engine object. A pin that needs "the same object" wants `===` on one field.
- `packages/test-kit/src/assert-bounds.js` (loaded by `npm test`) bounds such messages: a failure involving a
  class instance reports ≤ ~1.4 KB of strings, with the class name and the first level of fields, and
  never attaches the live operands.
- The same rule applies to **debug logging**: `Log(\`${view}\`)` on an engine object is the same bomb
  in the engine (rule 21's "giant strings built in a hot path"). Log ids, names, coordinates.
- Do not try to fix it with `util.inspect.defaultOptions`: node's assert passes its own options and
  ignores them (measured). The wrapper is the fix.

## Lesson 53 — pair each resource acquisition with its owner

Item and spell cache lookups increment their reference count.
Action loops may revisit the same resource on every tick while a
caster moves, waits on aura, or waits for a target. Look at early
exits and resumed passes as well as successful uses.

- Use the resource manager's existence check for a presence query.
- Give every lookup an owner and a release point. Releasing without
  eviction preserves the cached resource. Copy a mutable spell before
  giving the cache reference back. When a caller supplies a resource,
  its reference stays with that caller.
- Pin the reference count around one refused action, one successful
  action, and a repeated wait. Measure it before calling another
  handler that might borrow the same resource.

## Lesson 54 — exercise the default dispatch with real slot layouts

When GemRB selects a slot through a static inventory method or a
boolean index, preserve that access in the port. A missing instance
method or a boolean array key can silently resolve to an empty slot.
Similarly, a test-injected service can make a branch pass even when
the default engine call is missing.

- Use the real inventory class, distinct contents in the selected and
  competing slots, and a selected slot other than zero.
- Exercise the default path without optional service overrides. Pin
  the observable result and any cache references it borrows.

## Lesson 55 — verify what the importer returns for uncommon resource layouts

A parsed file can take a different route before it reaches gameplay. Check the
conversion and fallback at the consumer, including nonstandard but shipped
formats.

- Follow the upstream loader through its conversion and initialization steps.
  A truecolour map raster still has to go through the engine's indexed image
  conversion before lighting or elevation can read its pixels.
- Pin the value the consumer receives. A boot that completes can still give
  actors the wrong lighting or elevation. Use representative fixtures for the
  unusual layout and check the resulting value at the downstream read.

## Lesson 56 — append to a history file; never rewrite it whole

From r2237 to r2244 each round wrote `decisions.md` as a whole new file
holding only its own entry. The commit diffs looked small and every gate
stayed green, so the r2217–r2243 entries and the log's header were gone for
four days before the 2026-12-13 doc pass found them. They were
[restored from git](../archive/decisions/rounds-2217-2243.md).

- Add to `decisions.md` and this lessons file by inserting at the end. Never
  write the whole file from a draft. (`found-issues.md` rows change status in
  place, but rows are never deleted: the same rule holds.)
- Before committing a change to an append-only file, check that the diff has
  no deleted lines (`git diff --numstat` shows 0 removals), unless the change
  is an archive move that adds the same lines to a file under `archive/`.
- Keep entries in order, oldest first. New entries go at the end, never at the
  top.

## Lesson 57 — check a "not ported" note against the code before trusting it

The 2026-12-13 doc pass (`1b961618`–`640a18cf`) re-checked mechanics pages
written while the port lived in the retired `@grb/sim`. Most "unported",
"deferred" and "deviation" notes no longer held, because the engine had since
ported the limb faithfully. Examples: door sounds, the launcher enchantment max,
the regeneration clock, `JoinParty`'s kit and portrait limbs, spell states,
globe overlays. Some notes were wrong from the start: an upstream
`GetActorForTalk` that does not exist, a `DS_KEYOPEN` unlock sound that is
really the door's own `UnLockSound`, and a PlayDead body and cite that did not
match `Actions.cpp`. Twenty pages also cited test files that had been deleted
with the sim, as if they still ran.

- Before relying on a "not ported" or "deviation" note, grep the engine for the
  upstream function and read it. Notes go stale silently, because no gate
  checks prose against code.
- When a port lands, update the note in the same commit (rule 25), and remove
  every deviation the port closes.
- Cite tests by file names that exist. When a test is deleted, relabel or
  replace each citation of it. A scan of the pages' backticked `*.test.js`
  names against the test directories finds the dead ones.
- Quote upstream behaviour from the oracle, not from memory or an older note.
  Check each cited line range against the file.

## Lesson 58 — a cite that resolves can still name the wrong line, so pin the claim, not the span

The 2026-12-13 truthfulness sweep turned 24 `gap` chapters into executable
checks. The gates were green the whole time: `check-spec-cites` proved every
span exists, `check-doc-links` proved every link resolves, and the bare-span
gate (added in the same pass) proved every `:NNNN` has a named owner. None of
them can tell you that the cited line says what the sentence says. What the
page rewrites found:

- `containers.md` described a `pointInPolygon` even-odd raycast the port has
  never had; the real law is a raster span lookup whose raster stores
  `BBox.h - 1` rows, so a bounding box's last row is never inside.
- `projectiles.md` called `.PRO` "0x300, all readable" (0x24C is) and stated
  "one unit per tick" as the travel law when it is the line-projectile case
  (`PLL_LINE ? Speed : 1`). That one would have produced working-looking,
  wrong code.
- `cre-v1.md` claimed 3154 records round-trip byte-identically; the KEY holds
  3155, 3152 are exact and three are padded. Its two AC bytes were reversed.
- `are-entities.md` said BG2:EE carries no InfoPoint dialog tail, so a reader
  would size the section 24 bytes short per record on 196-byte records.
- `worked-examples.md` described a merchant-price divergence from upstream
  that the port had already closed — a stale "known difference" is worse than
  no note, because it tells a reader not to look.
- `window-drawing.md` cited a `decisions.md` entry that does not exist for a
  conversion bug that is real. The bug became `WPC-1`.

- **A "not ported", "divergence" or "we do X where upstream does Y" sentence is
  a claim about code, and prose has no gate.** When you rewrite a page into a
  test, the test is what proves the sentence; when you cannot write one, mark
  the law unpinned in the report instead of leaving the sentence unqualified.
- **An attribution the reader cannot reconstruct is a lie waiting to happen.**
  A bare span inherits the file named near it; if two files are named in the
  same block, or a list sits between the name and the spans, say the file in
  the block. `check-spec-bare-cites` reports the ambiguous ones.
- **Measure before you restate.** Every resource page corrected this round was
  wrong in a way a 30-line script against the installed data settled in a
  minute (row count, stride, the one tile-only archive, 444 TSR rows matching
  both masks). A page that says "verified against real data" and does not say
  what was measured is a guess with a citation.
- **Prove a new test bites.** Mutate the law it pins (a stride, a strideless
  count, an opcode) and confirm only that test fails; a test that stays green
  under a wrong implementation is documentation with a checkmark.

## Lesson 59 — an instrument that lists its own inputs stops seeing new ones

**What happened.** Four gates in this tree were built to catch a defect class, and each of
them quietly ignored part of its own input:

- `check-found-issues` recognised three id schemes with a `{2,4}`-letter prefix. Wave 4 wrote
  `INDEX-1`, `ANCHOR-1`, `FLAKE-1`, `DONOTJUMP-1`, `CITE-AA-1`, `MAPREND-DOC-1` and
  `TSTOP-1`; **all seven were invisible**, and widening the rule exposed **472** archive rows
  that had never been checked either. Nothing was wrong with the rows — the guard had an
  allowlist where it needed a shape.
- `check-doc-links` resolved a link target but dropped its `#fragment`, so five renamed
  headings left five links pointing at sections that no longer existed.
- `check-spec-bare-cites` refused a cite that landed on a blank line — but only for a
  single-line span. A range whose _edge_ was blank — the closing brace's line, or the blank line
  after it — passed, and 24 such spans were real drift.
- `check-doc-commands` did not exist until a page named a deleted probe script.

**Why it is hard to notice.** A gate that ignores half its input still prints a clean number,
and a clean number is exactly what a reader wants to believe. The failure looks like the
absence of the defect.

**Rule.** When you build or extend an instrument, write down the _shape_ of what it recognises
and test that a new item of that shape is seen — not that the current items are. A closed list
(a fixed set of ids, an allowlist of files, a `{2,4}` prefix, "the three id schemes") is a
promise the input will stop growing, and it never is. Prefer a shape regex with a floor that
fails when the count collapses, and add a fixture for an item the instrument has not seen yet.

**Check.** Each of the four gates has a test that feeds it an item the old rule rejected:
`scripts/check-found-issues.test.js`, `scripts/check-doc-links.test.js`,
`scripts/check-spec-bare-cites.test.js`, `scripts/check-doc-commands.test.js`. Run the gate
itself for the population — `node --max-old-space-size=1024 scripts/check-found-issues.mjs`
prints its live/archive row counts, `check-doc-links` its anchor count — and read the number
there rather than here: a count copied into this lesson is the same rot the lesson is about.

## Lesson 60 — a documented fix is not a fix, and a canary that pins the wrong value is the reason

**What happened.** Two clock defects had a ledger row, a paragraph on their mechanics page, the
one-line patch spelled out, and a test. Both were still in the code:

- `CLK-3`: the page said `Ticks2Ms` must compute `ticks * 1000` as an `unsigned int`
  (`Interface.h:118`) and that the port "performs the product in Number and yields 286331200
  (**CLK-3**; the clock test pins both numbers, so the one-line `Math.imul` patch has to flip that
  assertion)". The test asserted **286331200** — the wrong value — so landing the patch would have
  turned the suite red, and the patch was never landed. `4294968` ticks answer **46** upstream.
- `CLK-2`: `game.realTime` is an `ieDword` (`Game.h:254`), incremented at `GlobalTimer.cpp:30,161,187`,
  so `0xFFFFFFFF + 1` is 0. The test asserted `0x100000000` and its own name said "not narrowed to
  32 bits", i.e. the test documented the deviation as if it were the law.

**Why it is hard to notice.** Every artifact agreed: the row, the page and the test all described the
same divergence, so each one looked like evidence for the others. The gate that reads ledger rows
(`check-found-issues`) checks shape and history, never whether an `open` row's subject still exists
in the code. A "canary" — a test that asserts today's behaviour with the oracle value in a comment —
is useful for measuring drift and poisonous as a pin: it converts "we know this is wrong" into "this
is what the suite requires".

**Rule.** When you write a row that names a fix, either land the fix or say why it cannot land yet —
and never let the test assert the value you just called wrong. A canary must be labelled in its own
test name (`… is not narrowed to 32 bits`) so a reader cannot mistake it for a pin, and the day the
patch lands that name and that assertion change together. Before closing a "documented divergence"
row, grep for the patch shape in the code (`Math.imul`, `>>> 0`, `Math.fround`).

**Check.** `packages/engine-docs/test/runtime/clocks.test.js` now pins 46 and 0; both fixes are mutant-proven (the
Number product fails only the `Ticks2Ms` case, `realTime++` at the freeze site only the `RealTime`
case). The remaining documented divergences (`PRST-2`, `PRST-4`, `PRST-6`, `CLK-4`) each say in the
row why they are deliberate, not pending.

## Lesson 61 — status prose is a claim like any other, and it rots in three shapes

**What happened.** A whole wave aimed at the status layer instead of at mechanics, and every page it
opened had at least one false sentence:

- **It contradicts the code.** `containers.md` called polygon interaction "still to be wired" over a
  wired importer, area tick and polygon hit test; `fonts.md` deferred the tooltip and movie fonts that
  `Interface.js:4256–4270` and `:4283` already build; `thieving.md` named `CanDisarmTrap` — a predicate
  that exists **nowhere**, upstream or here.
- **It contradicts itself, ten lines apart.** `doors.md` §10 called `SetNewOverlay`/`StatePolygon`
  backlog while §15 called them ported and pinned; `avatar-selection.md` said `walksnd.2da` is "not
  ported" eight lines above a section saying it is.
- **It restates progress that belongs to the generated report** (rule 7): twenty pages carried a
  number — "five engine suites and two chapter tests", `Readiness: 100%`, a dated "GemRB.js gaps" table
  with a Cost column, `(round 233, all landed + pinned)`, eleven "Ported round 660" markers, four
  pages quoting test counts.

Two smaller members of the same family are worth naming because they cost the most per word: a
**test file named as a pin that has never existed** (`tick-spine.test.js`), and an **invented
identifier** in prose (`ToHitStats::HandleGenericBonus`, `fxSetPanicState`) — the second is fatal
because it reads like the API a reader should call.

**Why it is hard to notice.** A status sentence is short, plausible, and located where no reader
looks twice: the second paragraph. The three gates that exist for prose (`check-spec-cites`,
`check-spec-bare-cites`, `check-doc-links`) prove a cite resolves, a span has an owner and a link
points at a file — none of them reads a sentence. And a page contradicting itself passes every
per-page check by construction.

**Rule.** Write a status sentence as a claim you could test, and prefer the test's name to an
adjective: "pinned by `fonts.tooltip.test.js`" beats "ported". Never carry a count, a percentage or
a round number on a mechanics page — that is `port-status.md`'s job, and a copy of a generated number
is the one number that cannot be regenerated. When a page describes the same mechanism twice, treat
the two paragraphs as a contradiction until proven otherwise; the cheap instrument is a grep for the
mechanism's own noun (the `walksnd` case was one search).

**Check.** Wave nine rewrote 25 pages and added eight chapter tests. The four closed rows
(`FONT-TOOLTIP-1`, `AVATAR-WALKSOND-1`, `INTERACT-EDGE-1`, `TOHIT-DOC-1`) each carry the page, the
code and the mutant. `packages/engine-docs/test/index.test.js` now walks every index row's scope words against the
page it links, through one curated thesaurus (`packages/engine-docs/test/index-aliases.js`); it floors the
population (at least 80 subsystem rows and 9 gameplay rows) instead of pinning an exact count, which
is the first gate that reads a _description_ rather than a link and cannot pass on an empty index.

## Lesson 62 — a sweep that cannot see its own subject reports "stale" for everything it cannot see

**What happened.** The accepted-log-line audit on `known-issues.md` was mechanical: pull every log
line out of the page's first column, cut it into three-word phrases, and require each line to have its
format string somewhere in `packages/**` or in the oracle. Thirteen lines came back with no emitter —
the exact shape of a "stale acceptance", the defect the page itself warns about. All thirteen were
false. The search roots were `_refs_/gemrb-master/core` and `…/plugins`, and the oracle keeps its
sources under `_refs_/gemrb-master/gemrb/core`; every oracle-side hit was invisible, so the sweep
could only ever confirm port-side emitters and had no way to notice it was half blind. The same pass
matched `Unable to fetch refresh rate.` (a `packages/` hit) and missed nothing there, which made the
output look plausible: a list of misses that is 100% port-side defects is indistinguishable, in
format, from a list of misses that is 50% blindness.

**Why it is hard to notice.** A miss is silent. `rg` returns exit 1 for "no match" and exit 2 for
"no such directory", but a sweep that walks a list of roots and takes the first hit throws that
distinction away, and the summary line — "13 misses of 54" — reads like a measurement. The failure
also concentrates on one side: everything that lives only in the oracle looks stale, so the sweep
produces a coherent, wrong story rather than noise.

**Rule.** Every negative-result sweep carries a **positive control**: one known-good specimen that
must be found by the same walk, in the same root list, in the same invocation. Pick the specimen from
the side you expect to be populated and assert its hit before trusting any miss (here: one log line
known to exist only in `gemrb/core`, e.g. `Invalid scripting action`, which is `ParseText.cpp:514`).
Where a tool distinguishes "not found" from "cannot look", propagate that difference instead of
collapsing both to `null`. And when a miss list comes back suspiciously one-sided, suspect the
instrument before the subjects.

**Check.** Re-run with `_refs_/gemrb-master/gemrb/{core,plugins,GUIScripts}`: 69 unique accepted log
lines, 54 matched a plain three-word phrase, the other 15 are templated and were confirmed against
their format string by hand, 0 stale acceptances — the `KEYImporter: Cannot find data/AREA<nn>.bif...`
row, one of the thirteen "misses", is `KEYImporter.cpp:74` inside `findBIF`'s cited span
(`:52–77`).

## Lesson 63 — a row you build by splicing strings loses the cell boundary it never wrote

**What happened.** Two ledger rows were moved from `found-issues.md` to
`found-issues-archive.md` by replacing the trailing `| open |` with the fixed text:
`row[:-len("| open   |")] + " " + fixed`. The slice ate the closing pipe, so the fixed
prose became part of the _finding_ cell instead of a status cell of its own. The rows
read correctly to a human and passed every gate — the ledger guard reported `0
problems` — but its disposition counter, which reads the last non-empty cell as the
status, classified both rows as `other` instead of `fixed`. The archive went from
1245 fixed to 1244 after adding one: a fix that made the count go down.

**Why it is hard to notice.** Nothing failed. The guard's job is contradictions
between the two files (the same id open and fixed, a fixed row still live), not
arithmetic on dispositions, so a row that lands in the `other` bucket is invisible
until someone reads a count and finds a negative delta. Markdown tables are also
forgiving: a merged cell renders as a wider column, not as an error.

**Rule.** When a row moves, replace the _status cell's contents_, never the row's
tail — the boundary is what the reader of the file is: `cells[last]` is the status by
convention, and any text that has to start with `fixed`/`disproven` must start a cell
(its own `|` on both sides). Check the move by counting: `fixed` in the archive must
rise by one, and the live file's row count must fall by one. A repairing edit here is
`l.replace(" fixed 2026-", " | fixed 2026-")`, and the pipe should always be written
explicitly rather than reconstructed from a suffix.

**Check.** Both rows repaired (`OVR-HOW-1`, `CRTABLE-1`); the guard now reports
**1246** archive rows fixed, up from 1244, with 20 live rows (11 open).

## Lesson 64 — the span that lands inside the right function and still ends wrong

**What happened.** The cite audit reached a tier nobody had ever read (255 first
spans, 331 counting `,N–M` continuations, on three pages). Semantic errors were rare
— 11, about 3 %, in line with wave 23's 0.4–1 % overall. What was not rare was the
**range boundary**: **49 spans (14.8 %) started or ended on a line that is not part of
the body they name** — a span that stops one line before the `return`, starts on the
function's doc comment, ends a paragraph early, runs into the next function, or points
at a blank line (`Map.cpp:295` is `face = -1` and the next line, `:296`, is empty; `AREImporter.cpp:1058`
for the discarded animation `Seek`, which is `:1071`). None of those is a wrong file.
Every one passes `check-spec-cites` (bounds) and `check-spec-bare-cites` (attribution),
because both ask _can this cite resolve_, not _does this span end where the code does_.

**Why it is hard to notice.** A truncated span still resolves, still points at the right
function, and usually still contains the line the sentence is about — so a reader
checking the sentence finds it and stops. The failure is at the edges, which is exactly
where a skimming read does not go. There is also an anti-pattern that hides it: trimming
a span to "the closing brace of the cited code" (a wave-21 fix) can cut a body short if
the body continues after a nested block.

**Rule.** Re-derive a span from both ends, not from the sentence: **start** = the first
line of the statement the sentence describes (never its comment — cite the comment
separately if the comment is the claim), **end** = the last line of that body, which for
a function is the closing brace of the outermost block. Both instruments are gates now, and the
wording exemption shipped with them: `check-span-edges` (chain step 17) fails a span whose **start
or end** is blank or comment-only, and fails a required definition that begins on the span's last
(or second-to-last) line whose brace- or indent-matched body closes past the span end. A sentence
that deliberately cites a comment is exempt by a cue word within a few characters of the cite, and
each exemption is counted and printed (6 cue-worded, 17 comment-block today). Its measured state is **0 suspects at ceiling 0** over the whole document set, plus 31 spans in
`decisions.md` under a ratchet because rule 7 forbids rewriting the quotations they are; the gate
prints its population (spans, cites, documents, each exemption class) on every run, so quote that
line rather than this page. The second instrument's
12-hits sample is what the gate's head rule now measures on every run.

**Check.** `grb-tmp/citecheck24.mjs` (mechanical: phantom files, past-EOF, blank edges)
reported **25 blank-edge spans before, 0 after** the tier was repaired; the four claim
errors that no cite gate could ever see (the `STATE_CANTMOVE` mask, "both entrances",
the `START:2DA` row that no install ships, the `- 10` sign) were caught only by reading
the data — three of them are now pinned by censuses over the installs.

## Lesson 65 — a ratio is a claim with an owner, and an ownerless one drifts

**What happened.** The wave-32 sweep of prose numbers found the ratio `51 of 112` ini keys in three
places (`decisions.md:230`, `:236` — the log — and `found-issues-archive.md:71`). Both operands were
true and the ratio was still wrong at the unit it claimed: **51 is the count of differing lines**, and
the count of differing **keys** is **49 of 112**. The unit was written down only in a test comment —
`packages/engine/test/iwd-profile.test.js:11`: "of the 112
keys in the two files, 49 differ (51 differing _lines_ — the extra two are a comment and a blank)" —
and `mechanics/runtime/game-profiles.md:145` had carried 49 all along. The same shape appears one step
over: of the prose `chain step N` claims that resolve, four name the wrong position (18 where
`check-manifest-test-refs` is 22, 20 where `check-decisions-log` is 21, and 24 where
`check-doc-test-names` is 25, twice). Each of those is an **ordered pair** (gate, position) whose owner
is the `check` value in `package.json`.

**Why it is hard to notice.** A ratio reads as arithmetic, so a reader checks the arithmetic (112
keys? yes) and stops: both operands are true, only the relation is false. Nothing on the page side
asserts "49" and "112" together, so no gate sees the drift, and the file that did assert both sat in
another subsystem. A census taken with a text diff counts lines; restated as a property of records it
counts keys — the two differ by exactly the comments and blank lines nobody counted.

**Rule.** A ratio names its **owner**: the test that asserts both numbers, or the input a reader can
re-measure with the command printed beside it. A ratio with neither is deleted, or turned into a dated
sentence plus a link. State the unit in the sentence ("49 of the 112 keys", never "49 of 112
different"), because the same census at another unit is a different claim. Where the owner is a test,
assert the pair in one object so it cannot drift half-way —
`assert.deepEqual(seen, { files: 3155, exact: 3152, padded: 3, creatureBif: 3154 })` in the
census test `packages/engine-docs/test/resources/cre-v1.test.js` — and a "0 of N" needs only its N
(`packages/engine-docs/test/resources/ids-symbols.max.test.js` asserts the 72 at `tables.length`).

**Check.** Measured 2026-12-14: 17 prose ratios on 15 lines of live non-plan pages (the log, the
archive and the ledger excluded). Six of those were opened and re-measured: four are arithmetic
examples owned by the formula beside them (`10 of 100` and `18 of 100` in `mechanics/combat/saving-throws.md:39`, `96 of 100`
in `mechanics/magic/wild-surge.md:81`, `2 of 3 charges` in `mechanics/verification/worked-examples.md:125`), two are dated
censuses owned by a test (above). Re-measured at wave 34 with the same rule (prose, not table cells or
fences, `index.md` excluded): **13 on 10 lines**, the same four arithmetic examples among them. Zero
wrong in either sample; the wrong sites were both history files
(the log and the archive), which rule 7 forbids rewriting — which is why the
step-claim scanner prints log drift as `history` and lets `check-decisions-log` archive it instead of
rewriting it. `docs/engine/archive/decisions/` (32 files, 54 849 newlines, 6 041 file-qualified cites,
4 175 of them ranges — counted with the gate's own `CITE` regex, re-measured at wave 34) stays
outside the cite and span gates for the same reason: every entry there is verbatim
history, and a gate that made it pass would be destroying the evidence it exists to keep.

## Lesson 66 — a parameter type is a cast, and it is the one place a sweep forgets to look

- **Symptom:** a value the port _reads_ is correct in its storage, correct in its
  arithmetic, and still produces the wrong branch. A pickpocket stat of `0xFFFFFFF9`
  beats every `1d100`; a trap-detection skill of `−1` detects every trap up to
  difficulty 100; a lock difficulty of `0x10000` needs a skill of 65 536. Nothing in
  the body looks wrong, because the body is a faithful transcription of the _body_.
- **Root cause:** the C++ **declaration** converted the value and the JS signature did
  not. `DetectTrap(int skill, …)` (`Highlightable.h:50`), `TryPickLock(…, ieWord
lockDifficulty, …)` (`:56–57`), `GetPlayerStat`'s local `int64_t → int32_t` narrowing
  (`GUIScript.cpp:6151–6154`) — each is a cast the oracle writes and the port skipped.
  Round 34c's three findings (THF34-1 P2, THF34-2, THF34-3) are one mistake in three
  spellings.
- **Prevention:** when porting or auditing a function, transcribe the **signature** as
  well as the body — every `int`, `ieWord`, `ieByte`, `ieDword`, `unsigned int` and
  binding-local narrowing becomes an explicit cast on the first line, with the header
  cite (`rule 26`: the cast is written where C++ writes it). In an audit, grep the
  headers for the family (`grep -n "ieWord\|(int " core/**/*.h`), then check each
  parameter against the port's entry, not only the arithmetic inside. The sweep is mechanical:
  extract every oracle declaration whose parameters name `ieWord`/`ieByte` (52 in this tree),
  match the port's definitions through the PascalCase→camelCase name (82), filter out the name
  collisions the port owns (`draw`, `print`, `getResource`…), and give every survivor a
  reachability verdict — round 35's run left 18 candidates and 0 reachable, which is a _result_
  (recorded, with the table, in `audits/audit-round35-parameter-casts-2026-12-16.md`), not a hole.
  A seam that
  hands engine code a "stat read" must hand it _the binding's_ read
  (`GetPlayerStat`), never a lookalike (`GetCreatureStat`) — the difference between
  them is exactly the narrowing.

## Lesson 67 — Choose a case that exposes the difference

A test can execute the changed lines and still pass with the bug intact.
Identify the starting state, the action and the result the next consumer
should observe. What would that consumer have seen before the fix?
Choose the relevant cases below.

- **Dispatch.** Make the alternatives disagree. Give a skill a nonzero bonus
  so its raw rank and the script binding yield different results. For an
  injected writer, capture the value at the instant it writes. A later read
  cannot detect a refresh that ran too late.
- **Replacement.** Start with a recognizable old value and force the next
  operation to fail. Derive the outcome from the upstream assignment and
  cleanup order. A failed game import can leave the old party playable,
  while a failed store lookup must clear the old store after saving it once.
  Exercise the next read, close or retry to catch stale references and
  duplicate cleanup.
- **Repetition.** Compare a fresh result with the same state reached after
  reuse. Repeat the operation again to distinguish setup cost from growth.
  Count effects or callbacks per owner, or compare the repainted region
  with a fresh render. Hold inputs constant and exclude genuine changes
  such as elapsed game time.

See the [weekly review](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-guidelines-2026-12-18.md)
for examples from the commit history.

## Lesson 68 — a harness that skips the engine's path tests the harness

Refresh of the commits since round 63 (`1785e299`…`f8b15ef9`). Every failure
that `chu:live --outcomes` reported in that stretch except CH63-2 (the
sorcerer book) was the harness, not the engine. Most came from a shortcut
around the path a real player's input takes.

- **Calling the action instead of releasing the mouse.** `performAction(Click)`
  skips Button::DoToggle (Button.cpp:501–505), so a bound `LeftIndex` was
  never written and the handler would read a stale index (round 70).
- **Repainting instead of stepping the loop.** A manual window refresh after a
  selection change skipped EF_SELECTION, and with it the top window's
  `SelectionChangeHandler` (CH70-1). The round-68 inventory hand-off passed
  only because it also called `updateInventoryWindow` by hand.
- **Calling the inner step instead of the entry point.** A direct
  `dialogChoose()` skipped `GUIWORLD.DialogStarted`, so no Continue window
  existed (CH71-1). A tick-deferred effect such as `DF_OPENCONTINUEWINDOW`
  needs the extra tick that `HandleGUIBehaviour` takes.
- **Fixture state that the skipped step would have set.** Without chargen,
  party reputation stayed 0 and every store quote read REPMODST's default
  column, ten times too high (CH69-1).
- **Misreading a correct refusal as a bug.** The CRE gives Jaheira a sword
  her class cannot use, and the template fighter already holds SW1H01. Both
  first looked like defects (round 68).

Prevention: enter where the player enters (mouse release, portrait click,
`BeginDialog`'s variables) and advance with `updateGameLoop()`, never by
calling the handler or a repaint directly. When a row fails, look for the
skipped step before you touch the engine. When it passes, check that the
assertion could have failed: an `x?.isVisible?.() !== false` on a missing
button is always true.

## Lesson 69 — compare one frame with the real game before trusting a green suite

Every defect of rounds 102 to 104 was visible in the first minute of play, and the suite was
green over all of them.

- **Meaning read from a name.** r1711 swapped red and blue in every MOS V1 page because the bytes
  pass through members called `r` and `b`. The format built next says otherwise
  (`red_mask`, `MOSImporter.cpp:169–172`). The pins were written from the same reading, so they
  agreed with it (MOS-1).
- **A mock that answers what the port expects.** New Life's test handed the actor to a binding that
  receives a slot, so Accept passed headlessly and crashed in the game (PSTEE-22). `ApplySpell`'s
  mock took the arguments in the right order while boot's service took them in another, so every
  scripted spell failed in play while the suite was green (APPLY-7).
- **Two owners of one window.** The engine laid out PST's HUD and the host moved it again
  (PSTEE-26). Each half had a test; nothing looked at both.
- **A lookup that exists on one of two bags.** `svc.getImage` worked and `svc.gs.getImage` was
  missing, so the background stayed blank with one log line (LSB-1).

Prevention: for a colour, take the channel from the `PixelFormat` mask, never from a member name,
and check one decoded picture against a screenshot of the original. For a script binding, test it
on the booted engine's own facade. For anything two layers touch, assert the state after both ran.

**Round 109 (r2200): a campaign played from its own files.** The Black Pits passed headlessly and
still failed in the browser, twice.

- **A headless run has no video.** Drawing in the middle of an area load, and the text of the death
  window, were wrong only where a window manager existed (FADE-LOAD-1, BP-DEFEAT-1).
- **"Upstream does the same" is not the end of a log line.** `known-issues.md` accepted an unhandled
  trigger for that reason. It switched off 119 conditions in the shipped scripts (NTO-1).
- **One round trip is not enough.** Creature variables survived the first store and were lost on the
  second (LOCALS-1).

Prevention: play a scene to its end from the shipped scripts, then once more in the browser. Count
what an accepted warning disables before accepting it. Test storage with at least two cycles and no
frames between them.

**2026-12-27: a walk that tested nothing and was green.** `soak-dialogs.mjs` reported "all dialogues, no exception" for BG2:EE while its partner
was an enemy, to whom nobody talks, and for BG1:EE while its answers came too early and were dropped. The claim went into an audit and a commit.

Prevention: a soak counts what it reached (answers given, steps taken, blows struck), prints it, and fails at zero. Look at that number, and
at one case in full, before writing "every".

**2026-12-27: a call that blocks upstream and only promises here.** A film was started, and the game went on under it (MOVIE-4). And **a list
filled up with entries of our own took a number that the game uses** (ACTIONID-1): the action ran something else and logged nothing.

Prevention: for each promise that stands for a blocking call, ask what else runs until it is kept. After merging tables, compare every number with
the game's own table.

**2026-12-30: two "defects" that were the eye, not the engine.** A save slot without portraits (SAVEPORT-1) and a
description that "ran past its column" (TEXTWRAP-1) were both read off a picture at a glance; only the first was
real. The second died when the control's laid-out regions were printed (416 px wide, inside a 440 px frame whose
margins come from `SetScrollbar`) and the picture's own pixels were scanned (text at 654..1063, column ends 1066).

Prevention: before a picture becomes a finding, get one number from the engine (a laid-out region, a control's
frame, a field of the record) or from the picture's pixels, and write that number into the row. If the number
agrees with the picture, the row is `disproven` — a wrong finding in the ledger costs a later round the same
digging as a wrong fix.

**2027-01-01: a lookup that always answers.** 43 kinds of creatures of IWD:EE were drawn as one beetle (IWDCREATURE-1). The table takes the
nearest row below a number, so nothing was missing and nothing was logged, and every earlier picture happened to show other creatures.

Prevention: when a table is lent to another game, compare it with that game's own files for every number in use, not for a sample. For a lookup
that falls back, count the numbers that fell.

**2027-01-02: a shortcut that switched itself off.** Two getters in a list that is read thousands of times a tick made its "nothing can have changed"
test always fail (SVCSETTLE-1). Everything stayed right and became ten times as dear, and 12,000 tests have no opinion on that.

Prevention: a shortcut with a condition says so when the condition cannot hold (`settleServices` throws). What a tick costs is a test of its own
(`tests/integration/engine-speed.test.js`), against a yardstick and not in milliseconds.
