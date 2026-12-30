# CHU window audit harness

Permanent tooling for verifying that every authored CHU window renders and
behaves as GemRB does. It answers two questions that unit tests alone cannot:
_what does the engine actually draw for this window record?_ and _what does each
control answer to input?_

- `tools/chu-harness.mjs` — shared bootstrap (boot the port against a real
  install, SDL display, game fonts, window instantiation, RGBA readback, PNG and
  contact-sheet encoding, engine-diagnostic capture).
- `tools/chu-gallery.mjs` — render every authored window record (the authored
  state: art, geometry, fonts, z-order).
- `tools/chu-interact.mjs` — drive the input path over every control of every
  authored record (structural: does each control answer input at all).
- `tools/chu-panels.mjs`, `packages/test-kit/src/measure-windows.js`, `tools/chu-fonts.mjs` — the pages, the measuring and the letters
  of the pass below.
- `tools/chu-live.mjs` — the **real-data** pass: boot a party on the real
  install, run the ported GUI scripts (`openInventoryWindow`, `openRecordsWindow`,
  `openMageWindow`, …) through the host's own HUD facade, render the panel _after_
  its script filled it, then click every control and record what changed. This is
  the tool that catches "the window renders, but shows the wrong thing / a dead
  button" — `chu-gallery` cannot see either.

## Why it exists

The engine's GUI is ported from GemRB (`core/GUI/**`, `plugins/CHUImporter`), and
the shipped BG2:EE UI is the completeness target (AGENTS.md "What this project
is"). A window record can import perfectly and still be wrong: art at the wrong
frame, a control drawn at a stale offset, a label with the wrong font, a
scrollbar that never attaches, a button whose click does nothing. Reviewing that
needs the pixels and the input results, not a reading of the code.

Both tools therefore drive the port's own path — `parseChu` →
`createWindowFromChu` → `WindowManager::DrawWindows` → `SDL20VideoDriver` over
`@gemrb-js/sdl`'s CPU backend — and add nothing to it. They are a host shell, the same
role `apps/game` plays (rule 13: the engine owns the drawing; the host supplies
video/input/filesystem/time only).

## Usage

```sh
npm run chu:gallery                      # every pack into _tmp_/chu-gallery
npm run chu:interact -- --size 2048x1537 # input sweep into _tmp_/chu-interact.json
npm run chu:live                         # real-data panels + click sweep
npm run chu:live -- --panel mage --crop 100,640,760,120   # one panel, one strip

# one pack, one window record, a custom output dir
npm run mem:guard -- --limit 4G --label chu-gallery -- \
  node --max-old-space-size=1024 tools/chu-gallery.mjs --pack GUIREC --window 2 --out _tmp_/chu-gallery
```

Flags: `--pack NAME`, `--window ID`, `--limit N`, `--out DIR`, `--root GAME_DIR`,
`--size WxH` (display, default 1024×768), `--no-sheets`; the interaction sweep
takes `--pack`, `--root`, `--out`.

Both run inside the rule-22 memory guard and under the rule-19 heap cap.
BG2:EE has 35 installed packs, including the empty GUIBLANK pack. The full
gallery renders 476 windows from the other 34 packs (re-measured 2026-12-14 with
`npm run chu:interact`: 34 packs, 476 windows, 4,449 controls, 208 of them carrying
`Control::actions`; the same sweep reports 0 draw errors). Use
`--size 2048x1537` to fit every authored frame in this installation. The
gallery hides the cursor through the window manager while capturing the
window art and discards each contact sheet's source buffers before starting
the next pack.

## Outputs (throwaway, `_tmp_/`, rule 16)

| Path                                         | Content                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<out>/<PACK>/<PACK>-<windowId>-<index>.png` | one window record, cropped to the window                                                                                                                               |
| `<out>/<PACK>-sheet.png`                     | contact sheet of a pack, in manifest order, dark gutters                                                                                                               |
| `<out>/manifest.json`                        | per record: id, name, size, every imported control (id, type, x/y/w/h, image, text), and the engine's own `diagnostics` (FATAL/ERROR/WARNING) raised while building it |
| `_tmp_/chu-interact.json`                    | per record and control: created?, `Control::actions` keys, whether MouseMove/MouseDown/MouseUp/MouseScroll were consumed, exceptions, per-window draw errors           |

`manifest.json`'s `diagnostics` are the point of routing the engine's logger into
the harness: `Log(ERROR, "CHUImporter", "Cannot Load Button Images, skipping control: … names BAM '…'")` names a control
whose art the installation does not have, which is exactly a look finding — and
rule 12 forbids dropping such lines.

## The real-data pass (`chu:live`)

`--size WxH` sets the frame, so `--size 1366x768` audits the shipped host's. The summary's
"off centre" lines name every window that is neither centred nor at a screen edge.

`chu-gallery` renders the authored CHU record: backdrop, control art, authored
geometry. It cannot tell you whether the panel shows the right _content_ or
whether a button works, because nothing has run. `chu:live` closes that gap:

1. boots the port on the install with the SDL video driver, the game fonts and
   an explored active area (`AR0601` by default, configurable through `--area`);
2. builds a real party — a fighter, a mage and a cleric with real `SPL` entries
   in their spellbooks, real `ITM` resources in real slots. **Use the real
   `CLASS.IDS` ids** (`1` mage, `2` fighter, `3` cleric — `5` is a BARD on BG2:EE):
   a wrong class silently fails the class-skill gate, `AdjustWindowVisibility`
   (`GUICommon.py:734–739`) disables the book window on purpose, and every click
   on it then does nothing at all — a bard, for instance, has no priest book on the
   shipped `clsskill.2da`. This cost the audit a wrong finding (LIVE-1), and the trap is
   pinned by `chu-classskill-gate.test.js`. It places the party in the active area
   through `Game::MovePCs` (`Game.cpp:2674–2679`) and seeds a stack of nine arrows;
3. attaches the HUD window stack with the host's own facade
   (`prepareHudWindowManager` + `openHudCanvas`, the same code `apps/game` runs),
   so `GemRB.LoadWindow` lands on the real manager and the ported scripts wire the
   real controls;
4. per panel: runs the ported open function, renders the whole stack, then sends
   centre clicks through EventMgr and WindowManager and records a **whole-window
   fingerprint** before/after — a click that repages or refills a window changes
   controls other than the one pressed, so the pressed control alone is a useless
   signal. A click that opens another window is recorded, the new window is closed and
   the sweep continues (CHU-20). A click that closes the panel itself reopens it
   through the same opener and the sweep resumes at the next control position
   (CHU-23); it stops only if a window refuses to close or the panel will not reopen. An exception in
   either the panel opener or a click makes the command fail;
5. before the general inventory sweep, clicks the first authored ground slot
   twice to verify that
   the full stack moves onto the cursor and back into the pile. The report
   records a successful round trip as `groundPickupAndDrop`;
6. writes `before`/`after` PNGs so the look can be judged with data in it.

`saveConfig`/`quitGame`/`exit`/`loadGame` are stubbed, so an audit click can never
write to the install or leave the process. `--crop x,y,w,h` renders one strip at
1:1, which is how the sub-pixel questions (frame fragments, stray glyphs) get
answered.

The tool sizes the game viewport to its screen, as a host must: an unsized one keeps boot's
32767×32767, and the Save page's preview draw then asks for two 4 GB buffers (CHU-LIVE-MEM-1).

**Letters.** `tools/chu-fonts.mjs` draws the EE's TrueType faces in a headless Chromium with the page's own code and
hands the glyphs to the tool, so words are as wide and high as in the game. Its list of letters is `CHARS`: a letter
that is missing in a picture may only be missing there (it once hid the ō of "Ninjatō").

**More pages.** `--extended` adds the pages of [tools/chu-panels.mjs](../../../tools/chu-panels.mjs): every step of
character creation, level-up, dual-class, high-level abilities, stores, options and book pages. A window that a click
opens is drawn too, as `<page>-opens-<control>.png`.

**Measuring.** `packages/test-kit/src/measure-windows.js` checks every visible control as it is drawn, and the summary lists what it finds:

- `text cut`: the font placed fewer letters than the text has;
- `text taller than its box`: the font's whole line is taller than the region it was given;
- `picture and frame differ`: the art is smaller or larger than the button;
- elements that leave the window, and buttons that cover each other, both by more than three pixels.

Every box it reports is on the **screen**: a view's `frame` is measured from its parent's origin
(`View::SetFrameOrigin`), so comparing raw frames invented overlaps between a subview and the control
that holds it — BG2:EE's GemRB options button is reparented inside the logo (`GUIOPTExtra.py:62–64`) —
and missed real ones when the parent sat away from the window's corner. Two controls may also overlap
by design: a text area holds its own scrollbar, and a control holds the views inside it, so those
pairs are skipped in either order (`MEASURE-1`, 2026-12-31; pinned by
`packages/test-kit/test/measure-windows.test.js`).

A line is a question, not a fault: many frames are authored larger than their art, sliders are given a
50-pixel rect on a 40-pixel pitch, and the world map's compass is crowded by four 49×50 buttons. The
ones the games' own CHU rects explain are listed with their numbers in
[`tests/pictures/src/known.js`](../../../tests/pictures/src/known.js) (`KNOWN_ART`, by control, and
`KNOWN_STOCK`, with the reason), so the release report's notes only name what nobody has judged yet.
The [audit of 2026-12-24](../archive/audits/audit-chu-windows-2026-12-24.md) lists what was judged and why.

## Reading the results

The interaction report includes the imported label text, its textStrRef and a font presence flag.
A difference from the resolved string fails the sweep. Look at diagnostics too, since an absent
string can resolve to the same empty text on both paths. The gallery records the label text
from the actual control. Controls without a positive frame remain in the report with an empty
consumption map. Only controls receiving all four events count toward controlsExercised.

- Geometry: compare `manifest.json` against the authored CHU record
  (`plugins/CHUImporter/CHUImporter.js`, oracle `plugins/CHUImporter/CHUImporter.cpp`)
  and against [control-drawing](../../../packages/engine-docs/mechanics/interface/control-drawing.md) /
  [window-drawing](../../../packages/engine-docs/mechanics/interface/window-drawing.md) /
  [fonts](../../../packages/engine-docs/mechanics/interface/fonts.md).
- Look: open the pack's contact sheet, then individual PNGs where a tile looks
  wrong. A window rendered at 1:1 with its authored backdrop, control art per
  state, authored font refs and authored z-order is the acceptance bar.
- The interaction sweep sends the imported controls' screen coordinates
  through EventMgr and WindowManager. It records consumption and exceptions
  for four mouse event types. MouseUp can reach the tracked view while returning
  unconsumed (WindowManager.cpp:413–417). The 208 controls with actions at
  import time cover CHU-defined behavior.
- Scripted checks open the game pages and assert how they respond to data and
  input. `gui-start.test.js` clicks the stock campaign and options buttons.
  `packages/host/test/hud-entergame.test.js` uses the production HUD and SDL driver for
  Record and Biography, merchant stock and item descriptions, journal entry
  editing, scrolling and saving, and both map views. They run under `npm test`.
- Benign noise to expect: `ScrollView: Unable to add scrollbars: missing default
scrollbar template.` is the `WindowManager` constructor building the borderless
  game window without a template (`WindowManager.cpp:57–59`), i.e. one line per
  manager, and `ResourceManager: Invalid path given: …` is the install's folder
  layout, not a CHU fault.

## Where this fits

The audit it was built for is
[`audit-chu-windows-look-2026-12-02.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-chu-windows-look-2026-12-02.md);
the earlier structural census is
[`audit-chu-bg2ee-2026-12-02.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-chu-bg2ee-2026-12-02.md). Findings go to
[`found-issues.md`](../found-issues.md) per rule 18, and per-window port coverage
belongs in the ledger (`docs/engine/ledger/`).
