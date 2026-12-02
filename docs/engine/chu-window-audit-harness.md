# CHU window audit harness

Permanent tooling for verifying that every authored CHU window renders and
behaves as GemRB does. It answers two questions that unit tests alone cannot:
_what does the engine actually draw for this window record?_ and _what does each
control answer to input?_

- `tools/chu-harness.mjs` — shared bootstrap (boot the port against a real
  install, SDL display, game fonts, window instantiation, RGBA readback, PNG and
  contact-sheet encoding, engine-diagnostic capture).
- `tools/chu-gallery.mjs` — render every authored window record.
- `tools/chu-interact.mjs` — drive the input path over every control.

## Why it exists

The engine's GUI is ported from GemRB (`core/GUI/**`, `plugins/CHUImporter`), and
the shipped BG2:EE UI is the completeness target (AGENTS.md "What this project
is"). A window record can import perfectly and still be wrong: art at the wrong
frame, a control drawn at a stale offset, a label with the wrong font, a
scrollbar that never attaches, a button whose click does nothing. Reviewing that
needs the pixels and the input results, not a reading of the code.

Both tools therefore drive the port's own path — `parseChu` →
`createWindowFromChu` → `WindowManager::DrawWindows` → `SDL20VideoDriver` over
`@grb/sdl`'s CPU backend — and add nothing to it. They are a host shell, the same
role `apps/game` plays (rule 13: the engine owns the drawing; the host supplies
video/input/filesystem/time only).

## Usage

```sh
npm run chu:gallery                      # every pack into grb-tmp/chu-gallery
npm run chu:interact                     # input sweep into grb-tmp/chu-interact.json

# one pack, one window record, a custom output dir
npm run mem:guard -- --limit 4G --label chu-gallery -- \
  node --max-old-space-size=1024 tools/chu-gallery.mjs --pack GUIREC --window 2 --out grb-tmp/chu-gallery
```

Flags: `--pack NAME`, `--window ID`, `--limit N`, `--out DIR`, `--root GAME_DIR`,
`--size WxH` (display, default 1024×768), `--no-sheets`; the interaction sweep
takes `--pack`, `--root`, `--out`.

Both run inside the rule-22 memory guard and under the rule-19 heap cap.
BG2:EE has 35 installed packs, including the empty GUIBLANK pack. The full
gallery renders 476 windows from the other 34 packs. Use
`--size 2048x1537` to fit every authored frame in this installation. The
gallery hides the cursor through the window manager while capturing the
window art and discards each contact sheet's source buffers before starting
the next pack.

## Outputs (throwaway, `grb-tmp/`, rule 16)

| Path                                         | Content                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<out>/<PACK>/<PACK>-<windowId>-<index>.png` | one window record, cropped to the window                                                                                                                               |
| `<out>/<PACK>-sheet.png`                     | contact sheet of a pack, in manifest order, dark gutters                                                                                                               |
| `<out>/manifest.json`                        | per record: id, name, size, every imported control (id, type, x/y/w/h, image, text), and the engine's own `diagnostics` (FATAL/ERROR/WARNING) raised while building it |
| `grb-tmp/chu-interact.json`                  | per record and control: created?, `Control::actions` keys, whether MouseMove/MouseDown/MouseUp/MouseScroll were consumed, exceptions, per-window draw errors           |

`manifest.json`'s `diagnostics` are the point of routing the engine's logger into
the harness: `Log(ERROR, "CHUImporter", "…: missing BAM '…'")` names a control
whose art the installation does not have, which is exactly a look finding — and
rule 12 forbids dropping such lines.

## Reading the results

- Geometry: compare `manifest.json` against the authored CHU record
  (`plugins/CHUImporter/CHUImporter.js`, oracle `plugins/CHUImporter/CHUImporter.cpp`)
  and against `docs/engine/specs/gui-controls-draw.md` /
  `gui-draw-chain.md` / `gui-fonts.md`.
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
  `apps/game/hud-entergame.test.js` uses the production HUD and SDL driver for
  Record and Biography, merchant stock and item descriptions, journal entry
  editing and saving, and both map views. They run under `npm test`.
- Benign noise to expect: `ScrollView: Unable to add scrollbars: missing default
scrollbar template.` is the `WindowManager` constructor building the borderless
  game window without a template (`WindowManager.cpp:57–59`), i.e. one line per
  manager, and `ResourceManager: Invalid path given: …` is the install's folder
  layout, not a CHU fault.

## Where this fits

The audit it was built for is
[`audit-chu-windows-look-2026-12-02.md`](audit-chu-windows-look-2026-12-02.md);
the earlier structural census is
[`audit-chu-bg2ee-2026-12-02.md`](audit-chu-bg2ee-2026-12-02.md). Findings go to
[`found-issues.md`](found-issues.md) per rule 18, and per-window port coverage
belongs in the ledger (`port-manifest*.json`).
