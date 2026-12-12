# 06 — UI windows, GUI script flows and controls (review round 20)

Slice: every authored window, every GUI script flow, every control — the stock BG2:EE CHU UI driven by
the ported GUIScripts. Repo `truthfulness-sweep` @ `6fd42a80` (r2207); oracle `_blobs_/gemrb-master/gemrb/`.

**Verdict (5 lines).**

1. The authored UI imports and _responds_: `chu:gallery` rendered **476/476 window records of 34 packs,
   0 errors**; `chu:interact` created **4449/4449 controls, 0 exceptions**; every diagnostic that
   survives triage is either an upstream-law confirmation or a defect below.
2. Every panel the user asked about opens on real data through its ported script and fills real values:
   HUD rail → 7 panels (right pack each), inventory, records, journal, mage, priest, map, options +
   3 sub-pages, store (172 STOs), item description, kit info, dual-class, level-up, load/save,
   dialogue Continue — all probed with the pixels and control state quoted below.
3. The behavioural law that looked most broken on the instrument (`MouseUp` unconsumed 2910/2910) is
   **faithful** (`WindowManager.cpp:409–417`); the instrument, not the port, needed reading.
4. Real defects found are wiring-of-seams, not dead panels: the global scrollbar template ignores the
   port's own per-game table (P2, non-BG2 games), the game window has no template (P3, log flood),
   `PORTWIN` is aliased twice per boot (P3), and two reach-paths are unpinned by tests (P3 ×2).
5. No P0/P1 in this slice; BG2:EE's authored windows work end-to-end on the evidence recorded here.

## Rows

```
Id:      R20-S6-01
UTC:     2026-12-08T18:20Z
Severity: P3 (cosmetic/record)
Kind:    DEVIATION-UNDOCUMENTED
Subsystem: UI/window-manager (SBGLOB default scrollbar template)
Port:    packages/engine/src/core/GUI/WindowManager.js:104–107 (gameWin), :212–215 (makeWindow default)
Oracle:  core/GUI/ScrollView.cpp:111–120; GUIScripts/Main.py:44–50
Finding: Upstream's ScrollView fetches the global SBGLOB scrollbar control by name every time
  (ScrollView.cpp:115 `GetControl<ScrollBar>("SBGLOB", 0)`), and Main.py:44–50 creates it once from
  `CreateScrollbarARGs()`. The port replaces the name lookup with an injected template, so anything
  constructed without one logs `ScrollView: Unable to add scrollbars: missing default scrollbar
  template.` — including **every** `WindowManager`'s `gameWin` (`WindowManager.js:107` passes no
  template). A player sees nothing (the game window never scrolls), but every boot writes an ERROR,
  and both CHU harnesses therefore stamp that ERROR on **476/476 window records**, which is exactly
  the noise rule 12 exists to prevent: a future genuinely missing template is invisible in the flood.
Evidence: `probe-scrollbar-template.mjs` (real install) — `peekScrollbarTemplate -> ScrollBar 16x0`,
  `GUISCRCW frames 16x22 ×6`, `new ScrollView(frame, t) -> bar 16`, `ScrollView diagnostics: 0`.
  `npm run chu:gallery` log: 476 × `ScrollView: Unable to add scrollbars…`; `npm run chu:interact`
  log: same. The count equals the number of `makeWindow()` calls (one manager per record), not the
  number of TextAreas.
Status:  open
```

```
Id:      R20-S6-02
UTC:     2026-12-08T18:22Z
Severity: P2 (visible/real divergence — non-BG2 games only)
Kind:    MISMATCH
Subsystem: UI/controls (SBGLOB scrollbar art per game family)
Port:    packages/engine/src/GUIScripts/GUIClasses.js:37–43 (createScrollbarTemplate, used by
         packages/engine/src/boot.js:1970–1978 peekScrollbarTemplate)
Oracle:  GUIScripts/GUIClasses.py:14–39 (DefaultScrollbars + bamframes), GUIScripts/Main.py:44–50
Finding: There are two scrollbar-argument implementations in the port. The *correct* per-game one
  exists (`GUIClasses.js:160–176` `DefaultScrollbars` {bg1: GUIWSBR, iwd/how: GUISBR, iwd2: GBTNSCRL,
  pst: CGSCRL1, bg2/ee: GUISCRCW} and `createScrollbarArgs` with frames [0,1,2,3,6,7] for BG1) and is
  used by `GView.CreateScrollBar`. The *global template* — the one every Window/TextArea clones — is
  hardcoded to `GUISCRCW` and frames `[0,1,2,3,5,4]`, i.e. BG2/EE's row, for every game. On BG1, IWD,
  HoW, IWD2 or PST the default vertical bar is therefore built from the wrong BAM *and* the wrong six
  frames (up/down/trough/thumb land on the wrong images), which is visible on every scrollable pane
  (journal, store, console, records). BG2 and BG2:EE are unaffected — which is why the real-data
  suites, that only run BG2 data, pass.
Evidence: `probe-scrollbar-template.mjs` — `direct createScrollbarTemplate -> ok`,
  `frames 16x22 16x22 16x22 16x22 16x22 16x22` taken from GUISCRCW on the BG2:EE install; oracle
  table quoted above. Pin check: `chu-createwindow.test.js:431–437` and `ee-real-data.test.js:233–239`
  assert `template.frames == [0,1,2,3,5,4].map(GUISCRCW)`, i.e. they pin the BG2 row only; `grep`
  finds no test referencing GUIWSBR/GUISBR/GBTNSCRL/CGSCRL1 (the strings exist only in GUIClasses.js).
Status:  open
```

```
Id:      R20-S6-03
UTC:     2026-12-08T18:26Z
Severity: P3 (cosmetic/record — log noise, identity preserved)
Kind:    QUIRK
Subsystem: UI/HUD side panes (PORTWIN alias)
Port:    packages/engine/src/GUIScripts/MessageWindow.js:338 and
         packages/engine/src/GUIScripts/PortraitWindow.js:480 (both alias the same window)
Oracle:  GUIScripts/MessageWindow.py:57 (OpenPortraitWindow) + GUIScripts/PortraitWindow.py:262
         (the single AddAlias inside OpenPortraitWindow)
Finding: Upstream aliases PORTWIN exactly once, inside `OpenPortraitWindow`. The port's HUD boot has
  two binders — `bindMessageWindow` (MessageWindow.js:338) and `bindPortraitWindow`
  (PortraitWindow.js:480) — and both run on the same window during `openHudCanvas`, so the second
  `viewAddAlias` is refused and `GUI: Alias PORTWIN 0 refused: id already taken in that group` is
  logged on **every** boot. I checked the consequence rather than assuming one: the alias still
  resolves to that one pane and no second pane exists, so a player sees nothing — the cost is a
  permanent refusal line in the log (the same rule-12 masking problem as R20-S6-01).
Evidence: `probe-alias.mjs` — `PORTWIN alias -> win1 sameObjectAsWindow1=true | windows with id 1: 1`
  and the only alias diagnostic in the whole run is that refusal. `npm run chu:live` log shows the
  same single line in the real host path (`apps/game/gui-window.js:339` + `:711`).
Status:  open
```

```
Id:      R20-S6-04
UTC:     2026-12-08T18:30Z
Severity: P3 (record/test only)
Kind:    TEST-GAP
Subsystem: UI/inventory → item description
Port:    packages/engine/src/GUIScripts/InventoryCommon.js:574–577 (RightClick binding),
         :929–1010 (openItemInfoWindow)
Oracle:  GUIScripts/InventoryCommon.py:812–813 (`Button.OnRightPress(lambda: OpenItemInfoWindow(…))`)
Finding: The item-description window is pinned only by *calling the opener*:
  `test/r1887-item-info-window.test.js:207` does `withDebug(() => openItemInfoWindow(h.svc,
  { value: opts.slot ?? h.slot }, …))` with a hand-built svc and a fake button object. Nothing pins the
  reach — that an occupied inventory slot carries a RightClick action whose packed key is
  `controlActionKey(Click,0,GEM_MB.MENU,1)` and that pressing it opens GUIINV window 5. A regression
  in `bindItemSlotActions` (or in `GEM_MB.MENU`) would keep those tests green while the window became
  unreachable — exactly the dead-wiring class this round hunts.
Evidence: I ran the reach myself (`probe-iteminfo.mjs`): the occupied slot is control 30
  (`keys 0x3,0x4,0x8,0x6,0x1010000,0x1040000,0x1010100`), right-clicking its centre opened window 5
  with `268435455="Item"`, `268435456="Bastard Sword"`, `5=<description>` and a bound `4="DONE"`.
  GEM_MB must be read before writing such a pin: `GEM_MB = {ACTION:1, MIDDLE:2, MENU:4}`, so the
  right-click key is 0x01040000, not the 0x01020000 a MENU=2 assumption produces (my own first probe
  was wrong this way).
Status:  open
```

```
Id:      R20-S6-05
UTC:     2026-12-08T18:34Z
Severity: P3 (record/test only)
Kind:    TEST-GAP
Subsystem: UI/dialogue (Continue / End-dialogue button)
Port:    packages/engine/src/GUIScripts/GUIWORLD.js:115–150
Oracle:  GUIScripts/GUIWORLD.py:81–105
Finding: `test/gui-dialog.test.js:105` pins the Continue button with `button.performAction(
  ControlAction.Click)` — it invokes the handler directly, so it never proves the button answers a
  *mouse*: not that the action sits on the ACTION_DEFAULT key the release path looks up, not that the
  window is hit-tested, not that `WindowManager::DispatchEvent` routes the release to the tracking
  window. All three are the parts that have silently broken before (found-issues 13 is quoted in
  Window.js as exactly this failure mode).
Evidence: `probe-flows.mjs` drives the real path — `DialogStarted(svc)` opens 846×58, the pane's
  control 0 reads `keys=[0x1010000] text="CONTINUE"`, `dict before click {DialogOption:2,
  DialogChoose:-3}`, `clicked 0 -> dict after {DialogOption:2, DialogChoose:2}`. So the law holds
  today; the pin just does not cover it.
Status:  open
```

## Verified clean (with the evidence that shows it)

- **verified clean: CHU import + draw of the whole authored set** — `npm run chu:gallery`: 476/476
  records rendered out of **35 installed packs, 34 with records** (`GUIBLANK` ships 0 window records
  and nothing in the ported scripts or the oracle GUIScripts loads it, so that is data, not a defect);
  `rows with error 0`; 4449 controls imported; PNGs under `grb-tmp/chu-gallery/`. Non-noise
  diagnostics are only R20-S6-01 and named missing art — `GUIWN … missing BAM 'GUIWDBN'` ×12,
  `missing BAM ''` ×24 (GUIWN) + ×3 (GUIW), `WORLD … ACTMAGE/ACTPRST/ACTFIGHT` ×4 each, 6 missing
  TLK strrefs, and 3 missing MOS (`GUWBTPN`, `GUIWRLPN`, `XXXXGRBG`) — every one of these is art the
  BG2:EE install does not contain, reported and retained by `CHUImporter` rather than dropped.
- **verified clean: control creation and input plumbing** — `npm run chu:interact`: 35 packs, 476
  windows, `windowsErrored 0`, `controlsMissing 0`, `exceptions 0`. The `MouseUp: false` on
  2910/2910 buttons is **upstream law**, not a defect: `WindowManager.cpp:409–417` deliberately
  returns false for the final release (it dispatches to `trackingWin` first), and
  `Control::OnMouseUp` returns true (`Control.cpp:284`) — confirmed by dispatching through
  `Window.dispatchEvent` directly (true) versus `EventMgr.dispatchEvent` (false) in
  `probe-mouseup.mjs`.
- **verified clean: the 208 unconsumed scrollbars** — every CHU-linked scrollbar carries
  `action 0x5 (ValueChange)` and consumed nothing because it is hidden at zero width by
  `ToggleScrollbar` when its text fits (`ScrollView.cpp:154–176`): `probe-linked-scrollbar.mjs` on
  GUIINV:2 prints `sb 81 frame=236,0,0x80 vis=false actions=[5] hit=-`; the four toolbar scrollbars
  with `actions=[]` consume MouseMove/Down/Scroll. The four buttons the sweep never dispatched are
  authored `0x0` frames (GUICG/18#398, GUISTORE/6#112, GUISTORE/8#143, SPECIAL/0#0).
- **verified clean: the HUD rail opens the right window** — `probe-hud-clicks.mjs` presses each
  OptionsWin button's centre with MouseDown+MouseUp: 1→`GUIMAP`, 2→`GUIJRNL`, 3→`GUIINV`,
  4→`GUIREC`, 5→`GUIMG`, 6→`GUIPR`, 7→`GUIOPT` (864×768), matching `MenuWindow.py:52–68`'s BG2
  OptionControl map. Buttons 12/13/0x10000009 are visible but unbound = upstream's own (not in
  OptionControl); 8 is disabled by `SetupMenuWindowControls` for bg1/bg2.
- **verified clean: HUD panes bound** — window 0: 13 controls with actions, window 1: 11, window 3:
  2, window 12: 4 (`probe-panels.mjs hud`); `MsgSys` resolves to the 790×30 text area and takes an
  appended line (`probe-fills.mjs`: `MsgSys after append: "R20 probe line"`); MSGWIN/OPTWIN/PORTWIN/
  WIN_TOP/WIN_INV all resolve (`probe-alias.mjs`).
- **verified clean: inventory fills + answers** — `probe-fills.mjs`: `268435506="Jaheira"`,
  `268435512="7"` (AC 7), `268435513/14="53"` (HP 53/53), `268435520="0"` (gold),
  `268435522="Fighter / Druid"`, encumbrance `"0:"/"120:"` — all equal to the actor's stats; 54 of 75
  controls carry actions; the single unbound button (67) is upstream's label container
  (`bg2/GUIINV.py:68–70`). `npm run chu:live` also picks up and drops the arrow stack through the
  real handlers (`groundPickupAndDrop: true`).
- **verified clean: records fills** — `probe-fills.mjs`: STR/DEX/CON/INT/WIS/CHA labels with
  17/17/10/14/15, `"Jaheira"`, `"half-elf"`, `"true neutral"`, `"female"`, `"Record"`, AC `"7"`,
  HP `"53"/"53"`, THAC0 `"15"`, class text area `"Multi-Class\nFighter: Level 6\nExperience:…"`.
- **verified clean: journal / mage / priest / map / options + sub-pages open and answer** —
  `npm run chu:live`: journal 13 controls/3 changed, mage 53/9, priest 51/7, map 6/2, options 6/1,
  with distinct non-blank renders (567846 / 576869 / 581669 / 244415 / 320652 lit bytes of 786432).
  `probe-panels.mjs`: gameplay (36 ctl, 25 bound, 0 dead), autopause (39/26/0), character sounds
  (31/18/0) — all bound; feedback has 4 unbound (38–41) and options page 2 has 1 (12, 400×499) —
  neither is referenced by the oracle script for that page either.
- **verified clean: the gameplay sliders write through** — `probe-fills.mjs`: sliders
  1/2/3/12 carry `keys=[0x5]` with values 10/5/5/1 (the dictionary's defaults), and moving slider 12
  turned `Difficulty Level 3 -> 2`.
- **verified clean: store pane opens with a real session** — `probe-flows.mjs` on the real install
  (172 STO resources): `openStoreSession("OHBCONCO")` bound a session whose store carries **39 items**
  (`session ref: OHBCONCO`), and `openStoreWindow` produced the authored 864×598 shopping pane plus
  the `win3 864×112` footer with `0="DONE"` bound and 10 shop buttons carrying actions. (The authored
  shopping pane has **no TextArea** — its rows are buttons/labels in the CHU — so a text-fill check
  does not apply; whether each item row gets its icon was not measured, see below.)
- **verified clean: item description** — see R20-S6-04's evidence (GUIINV:5 with real strings).
- **verified clean: dialogue Continue** — see R20-S6-05's evidence (dict write on a real click).
- **verified clean: kit-info and dual-class windows** — `probe-panels.mjs`: kitinfo window 24
  (5 ctl, 3 bound, 0 dead), dualclass window 5 (12 ctl, 7 bound; the one unbound button 6 is the
  portrait pane, not in `DualClass.py`'s bindings).
- **verified clean: level-up window opens and fills** — `probe-panels.mjs levelup` (after supplying
  the host's `prepareLevelUp`): window 3 1024×768, 98 controls, 26 bound; the 39 unbound buttons are
  the 35 `GUIPFC` proficiency stars (display-only in `LUProfsSelection.py:365`, only SetSprites) and
  120–123, which `LevelUp.py` never references.
- **verified clean: load/save windows** — `probe-panels.mjs`: both open 1024×768 with 48 controls and
  11 bound (Cancel/Delete/Load/Save); the 28 unbound slot buttons are correct with an empty save
  directory (`SaveGameIterator: Unable to open save game directory 'save'`).
- **verified clean: no double-open leak** — `probe-alias.mjs`: `openInventoryWindow` twice →
  second returns none, `stack grew 0`, GUIINV windows 1 (`openWindowOnce` + `createTopWinLoader`).
- **verified clean: the CHU audit harness's own claims** — `docs/engine/verification/chu-window-audit-harness.md`
  holds as written: every pack in chitin.key plus `override/*.chu` is walked, per-record diagnostics
  are drained and filtered to FATAL/ERROR/WARNING, one PNG per record (476) plus a contact sheet per
  pack. I also checked the instrument's weakest assumption, `chu-live`'s `topWindow()` comment that
  windows index 0 is the FRONT: that is correct — `windows.front()` is the front window
  (`WindowManager.cpp:134,187,204`), so the sweep reads the right window.
- **verified clean: `docs/engine/mechanics/interface/message-window-and-action-bar.md`** — the pack choice (`GUIW10` at
  1024×768: `h≥768 && w>1200` fails → GUIW10, spec §pack chain) and the `MSGWIN`/`MsgSys:0` aliases
  the spec names are what I measured (window 12 opened at 855×50 under GUIW10; `MsgSys` resolves).

## Probes written (all under `grb-tmp/review20/ui/`, run through `npm run mem:guard`)

| probe                          | question                                                       | result                                      |
| ------------------------------ | -------------------------------------------------------------- | ------------------------------------------- |
| `probe-scrollbar-template.mjs` | is the SBGLOB template real on BG2:EE, and from which BAM?     | yes, GUISCRCW 16×22 ×6                      |
| `probe-linked-scrollbar.mjs`   | why do 208 scrollbars consume nothing?                         | hidden at width 0, by law                   |
| `probe-mouseup.mjs`            | is the unconsumed MouseUp a port bug?                          | no — upstream returns false there           |
| `probe-panels.mjs`             | per-panel control census + dead-button hunt (14 panels + HUD)  | tables above                                |
| `probe-flows.mjs`              | continue button / item info / store on real data               | all three work                              |
| `probe-iteminfo.mjs`           | right-click reach → GUIINV:5                                   | works, strings filled                       |
| `probe-fills.mjs`              | do panels fill values, do sliders write, does MsgSys take text | yes / yes / yes                             |
| `probe-hud-clicks.mjs`         | does the HUD rail open the right pack?                         | 1→GUIMAP … 7→GUIOPT                         |
| `probe-alias.mjs`              | PORTWIN refusal + double-open leak                             | benign / no leak                            |
| `census.mjs`                   | static control-id reference census per pack                    | only GUISAVE unreferenced (empty save list) |

## Not verified / needs data

- **`SDLVideo: Texture was not created with this renderer`** — 477 occurrences in `chu:gallery`
  (≈1 per record), 1 per `drawWindows` in `probe-panels.mjs`, owner `SDLVideo`. It is
  `SDL_RenderCopyEx`'s refusal (`packages/sdl/src/SDL_render.js:621–623`, texture.renderer !==
  renderer) surfaced by the scaled/tinted blit at
  `packages/engine/src/plugins/SDLVideo/SDL20Video.js:545–577` reading `this.scratchBuffer`, which
  `SDLVideo.js:223–227` creates once in `createDriverDisplay`. I did not establish whether the browser
  host hits the same path (the pixels still draw: 300k–680k lit bytes per panel), so I report it
  unexplained rather than guessed.
- **`GUI: Window alias GUIINV 3 registered over an existing alias`** (seen once in `npm run chu:live`)
  — not reproduced by any script opener (`probe-alias.mjs` opens the inventory twice with no
  re-registration) and no ported script loads GUIINV:3, so I could not attribute it to a game path;
  it looks like the live harness's click sweep re-entering `initInventoryWindow`.
- **Container window (`GUICONT`/`GUICONN`)** — refused in every probe (`GUIScript: GetContainer: Actor
not found!` / `No current area!` when the container slot is empty). The panels render from CHU
  (`chu:gallery`) and their controls are created, but I did not drive an open with a real container,
  so "the container window fills its list" is unverified.
- **Store item rows** — the shopping pane opens and its buttons carry actions, but I did not verify
  that each of the 39 items gets its icon/price on the right row (the rows are buttons, not a text
  area), so a row-fill divergence would be invisible to this round's probes.
- **Rest / inn / temple / rumour panes** — the store session opens the shopping pane; the
  service-specific panes (`openStoreHealWindow`, `openStoreRentWindow`, `openStoreRumourWindow`,
  `openStoreDonateWindow`, `openStoreStealWindow`, `openStoreIdentifyWindow`) need a store whose
  `StoreButtons` selects them; not driven this round.
- **Native save-slot content** — the install has no `save/` directory, so the save/load list is empty
  by data, not by defect; populating slots from a real save was not done.
- **Keyboard flows** (keymap hotkeys on the HUD, `Escape` closing the top window, TAB tooltips) were
  read in code (WindowManager.js dispatch, EventMgr.js hotkeys) but only the mouse paths were driven
  with real events this round.
