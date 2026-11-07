# Design decision log

Append-only, newest at top. Short entries: the decision, why, and the
authority (GemRB source or measured data). Deep behavioral detail belongs in
[`specs/`](specs/); this file records _why we chose_ a porting approach.

---

---

## 2026-11-07 — UI stack: Preact overlay windows; chrome is drag + resize by law

The web host's GUI layer is **Preact** (host-only — no component framework
in `packages/`), bundled by esbuild with automatic JSX
(`jsx: "automatic"`, `jsxImportSource: "preact"` on all three build paths:
`build:web`, `watch:web`, `scripts/dev-web.js`). Components live in
`apps/web/ui/`: `store.js` (tiny pub-sub stores; the host resolves TLK text
before pushing, so stores hold view-ready strings — the sim stays numeric),
`windows.jsx` (`WindowPanel`: title-bar pointer drag, eight resize handles,
viewport clamping, z-raise on focus, geometry persisted in
`localStorage["grb-win-<id>"]`), `overlays.jsx` (message window, journal
window, world-space bubbles).

- **Deviation (owner directive):** GemRB's `WindowManager` lays out fixed,
  per-GUIScript windows; here **every** UI window is mouse-draggable and
  mouse-resizable with per-window persisted geometry. Position memory keeps
  the behavioral intent (windows stay where the player put them) while the
  web build gains a convenience the original lacked.
- Preact 11's `hooks` bundle no longer ships `useSyncExternalStore`; we use
  a ~5-line `useStore` (`useState` + subscribe-in-`useEffect`) instead of
  pinning an older major for one hook.
- Message window = host-side twin of GemRB's chat window: sender name shown
  unless `DS_NONAME` (`DisplayMessage.cpp`). GemRB tints the name with
  palette16[4] from `colors.2da`; the CSS accent color is a documented
  stand-in until the palette is decoded.
- `#journal` keeps its e2e contract (id + BG2 section split) while moving
  onto `WindowPanel`; `#dlg`/`#status` stay vanilla DOM until migrated.

## 2026-11-07 — Node.js ≥ 26 (current LTS) is the supported runtime

`.nvmrc` pins 26; `engines.node` is `>=26`. Project owner directive ("use node
lts (26+ for now)"); development runs on v26.13.

## 2026-11-07 — Rendering split: pixels on canvas, all text/UI in DOM

World raster (background, sprites, spell FX, day/night tint) stays Canvas2D;
every window **and every world-space text popup** (overhead speech, damage
floats, trap/status/actionable-item labels, tooltips, debug controls) is DOM
above the canvas, windows being mouse-draggable + mouse-resizable with
persisted geometry. Rationale: GemRB itself splits `core/World` viewport
rasterization from `core/GUI`/`WindowManager` windows; DOM text gets crisp
fonts, hit-testing, a11y, and CSS animation for free, while the canvas stays
1:1 with the original's bitmap output. Popups remain **engine state**
(e.g. `Scriptable.overHead` ↔ `OverHeadText`) so headless parity holds — the
DOM never owns state.

## 2026-11-07 — Web UI framework: Preact, adopted incrementally

Owner picked Preact over Svelte. Reasons: esbuild compiles its JSX directly
(`jsx: automatic`, `jsxImportSource: preact`), so `apps/web` keeps its zero-
compiler-step build; ~3 KB runtime; React-like hooks for a small window/UI
layer. Scope rule for adoption: existing e2e-stable ids (`#status #dlg
#journal` …) stay vanilla until migrated; new windows (message log, world
popups) are Preact from day one. Window chrome is a reusable primitive so
future stats/inventory/spells/combat/quest windows reuse it.

## 2026-11-07 — Display subsystem ports master's normalized `DS_*` flags

`packages/sim` uses GemRB's `DisplayStringCore` flag model (`DS_WAIT`,
`DS_HEAD`, `DS_CONSOLE`, `DS_NONAME`, `DS_AREA`, `DS_SPEECH`, …;
`GameScript.h:30–43`), not legacy "message category" integers. Measured
ground truth: a scan of all 2 725 compiled `.bcs` in the BG2 demo shows
`DisplayString`/`DisplayStringHead`/`DisplayStringWait` store the strref in
`int0` and leave the object operand empty (→ GemRB falls back to `Sender`,
`Actions.cpp:1750–1764`); an older in-repo comment claiming `int1` was a
message category was fabricated and is removed. Host-side echo of the Subtitles
dictionary is skipped: BG2 ships Subtitles=ON and lacks the PST-only
`ONSCREEN_TEXT` feature flag, so the console/head routing in
`GSUtils.cpp:472–517` needs no dictionary gate for now.

## 2026-11-07 — Overhead text lives in the sim, fades in the view

`Scriptable.overHead` mirrors GemRB's per-scriptable `OverHeadText` slot
(`OverHeadText.cpp:21–28`: BG2 always replaces slot 0, empty hides it). The
engine records `{ strref, text, sinceTick }` only; expiry (6 000 ms) and the
alpha ramp follow the math of `OverHeadMsg::Draw` (`OverHeadText.cpp:134–159`)
but are computed **view-side** from the tick clock — GemRB's fade is likewise
computed at draw time, and keeping expiry out of the sim preserves
determinism and headless parity.

## 2026-10-31 — Sim is model, host is view; hosts inject display seams

`packages/sim` never touches DOM/canvas; dialog/journal/display events flow
through injected sinks (`game.onDisplayString`, `game.addJournalEntry`). The
strref stays numeric on the wire — only hosts holding `dialog.tlk` resolve
text. Decided while porting the dialog lifecycle; formalized here.

## 2026-10-25 — Quest journal: engine-side `Game.journal`, host-side layout

AddJournalEntry port lives in `packages/sim` (`Game.addJournalEntry`,
`GAMJournalEntry` per `Game.h:122–131`); section enum mapping BG2-style; the
browser overlay renders it in DOM. No journal _presentation_ logic in the sim.

## 2026-10 — GemRB parity law, behavioral port only

Every ported behavior cites upstream `File.cpp:NNNN`; deviations from the
original BG2 engine that GemRB itself makes (e.g. dialog auto-option quirks,
missing PST feature dictionaries) are reproduced only when BG2 data exercises
them, and are called out in code comments. Decided at project start;
reinforced whenever a spec was found to be wrong (e.g. the dialog
auto-option ordering, fixed by measured dialog.test.js traces).
