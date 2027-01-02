# Message-window HUD law (win12 / win3, CHU + GUI scripts)

[Executable tests](../../test/interface/message-window-and-action-bar.test.js) · [Message queue + action bar](../../test/interface/message-window-and-action-bar.queue.test.js) · [Stock window maps](../../test/interface/message-window-and-action-bar.bg2ee.test.js) · [IWD2 slot shift](../../test/interface/message-window-and-action-bar.iwd2.test.js) · [What a missing seam logs](../../test/interface/message-window-and-action-bar.seams.test.js) · [Display clipping law](../../test/interface/message-window-and-action-bar.display.test.js) · [Window drawing](window-drawing.md) · [Control drawing](control-drawing.md) · [Gap: a live dialogue resize](#gap-a-live-dialogue-resize)

The bottom message window (`GUIWxxx` win 12) and its action bar (win 3) are
authored CHU windows sized and repositioned by the ported GUI scripts. This
spec records the laws dug out of GemRB that govern their geometry, drawing,
scrollbar behaviour and background selection — the reason the AR0604 dialog
pane looked "broken" in the browser was a missing application of the display
resize law below, not the CHU/geometry code.

## Window placement and sizing (MessageWindow.py)

- `SetMWSize(size)` resolves `WinSizes[size]` first (asking MWinBG for the MOS
  height when the row is still 0), then moves the **contract button's frame up
  by `h + 6`** for every non-SMALL size (the expand button takes that frame),
  and only then resizes the window with `y += oldH − newH, h = WinSizes[size]` —
  which is what keeps the **bottom edge fixed** above the action bar
  (`MessageWindow.py:154–174`). It finally writes `size + GSFlags` into
  `Game.ControlStatus` with `OP_SET` (`GameSetScreenFlags`, `:174`), so the
  dialog-size bits are self-maintaining. The script never touches the text
  area: whatever re-clipping happens is the authored `ResizeAll`/`ResizeVertical`
  autoresize flags doing it (see below).
- Upstream starts at SMALL. In the port, `loadCampaignTemplate` calls `openLogOfNewGame`
  for the Enhanced Editions, raising SMALL to MEDIUM for five lines (LOGOPEN-1).
  Both character creation and the development party keep this choice (LOGOPEN-2).
  Saved games restore their own size, including SMALL. A dialogue expands
  to LARGE and the pre-dialogue size is restored afterwards (`MTARestoreSize` is
  set at `MessageWindow.py:238` and consumed at `:231–233`). **The restore needs
  the LARGE bits to survive the dialogue's end**: `GUIWORLD.OnDialogueChange`
  only clears `GS_DIALOG`, so the next `UpdateControlStatus` still sees
  `Expand == LARGE` and runs the restore branch. Writing SMALL into
  `ControlStatus` directly skips `MTARestoreSize` entirely.
- The script sets the expand button frame before the window frame, then sets
  the background and screen flags; it does not explicitly update or scroll
  either the window or text area during resizing (`MessageWindow.py:161–174`).
  TextArea autoscroll is applied when text is appended (`TextArea.cpp:509–519`),
  not as an extra script-level resize operation.
- **`UpdateControlStatus(init)`** (`MessageWindow.py:177–245`) is the size law.
  Every call re-arms both buttons (Expand: `SetDisabled(False)`, ResizeTop,
  global `GEM_PGUP` hotkey `:187–189`; Contract:
  `NAND(Invisible|Disabled)`, ResizeBottom, global `GEM_PGDOWN` hotkey
  `:191–194`) and then runs **exactly one** branch (`:218–243`):
  - **init** — `SetMWSize(Expand)`; when `GS_OPTIONPANE` minimize OPTWIN, else
    `ToggleActionbarClock(False)`; when `GS_PORTRAITPANE` minimize PORTWIN.
  - **Expand == LARGE** (non-init) — restore `MTARestoreSize` when it is set
    and no dialogue runs, otherwise `ExpandButton.SetDisabled(True)`.
  - **`GS_DIALOG`** — remember `Expand` in `MTARestoreSize`, `SetMWSize(LARGE)`.
  - **Expand == SMALL** — `ContractButton.SetFlags(Invisible|Disabled, OR)`.

  The `OnPress` handlers only call `SetMWSize` (`:203–213`); the
  disabled/hidden visuals arrive with the next EF_CONTROL round-trip, so init
  at SMALL leaves the collapse button armed until the first non-init call, and
  a contract click during a dialogue shrinks for one tick before the next call
  re-expands — the clicked size then becomes the restore target (upstream
  quirk, `:228–243`). `GEM_PGUP`/`GEM_PGDOWN` are global Button hotkeys
  (`Button.cpp:690–729`), so a press just runs the OnPress handler.

- `GameState.ControlStatus` defaults to 0 (`Game.h:262`) — no dialog flag at
  boot, before the campaign or save supplies its flags. `GUIWORLD.OnDialogueChange` sets
  `GS_DIALOG` (`GUIWORLD.py:52–53`); `MessageWindow.py:237` maps
  `(GSFlags & GS_DIALOG) != 0` to `GS_LARGEDIALOG` (6) and `SetMWSize` grows
  the window (BG2 demo: 1024×110 → 1024×237, text area 642×223). GS flag
  values: `SMALLDIALOG 0`, `MEDIUMDIALOG 2`, `LARGEDIALOG 6`, `DIALOGMASK 6`,
  `DIALOG 8` (`GUIDefines.py:175–181`).
- Autoresize is per-control and per-window with the upstream bit law
  (`View.h:47–54`, `View.cpp:567–632`): `ResizeTop 1<<0`,
  `ResizeBottom 1<<1`, `ResizeVertical 3`, `ResizeLeft 1<<3`,
  `ResizeRight 1<<4`, `ResizeHorizontal 0x18`, `ResizeAll 0x1B`. Children are
  **not** clamped to the parent — the authored flags alone keep the expand/
  contract buttons and scrollbar glued to the pane's right edge as it grows.

## CHU pack selection (GetWindowPack)

`GUICommon.GetWindowPack` resolves the GUI window name from the **video
driver dimensions** — in the browser that is the SDL window's size, which
`apps/game` states as a fixed 1366×768 video mode (`GAME_FRAME` in
`packages/host/src/windows.js`), not the CSS size of the stage —
and probes CHU existence (`GUICommon.py:21–71`). Upstream's EE ladder:
`h≥1500 && GUIW20 → GUIW20; h≥768 && w≥1920 && GUIW19 → GUIW19;
h≥768 && w>1200 && GUIW13 → GUIW13; else GUIW10`; classic games use
`GUIW08`/`GUIW`. The port answers the same ladder in one place,
`GUICommon.windowPack(svc)` (`GUIScripts/GUICommon.js`): it reads `SV_Width`/
`SV_Height` off the facade (InterfaceConfig's `640`/`480` initialisers behind
the video mode the host set) and probes with the facade's own `hasResource(ref,
IE_CHU_CLASS_ID, 1)`, so a demo disc lacking `GUIW13/19/20` lawfully falls to
`GUIW10` and PST:EE — which ships neither `GUIW10` nor `GUIW13/19/20` — falls to
its own `GUIWORLD` (`WP28-2`, r2118). Both engine facades and the host ask that
one function (`eng.getWindowPack()`, `mountEngine` in `packages/host/src/game.js`), so the CHU loader
and the GUIScripts cannot disagree.

**Port deviation (rule 25; HUDPACK-1).** Where `GUIW10` is installed, the port takes it at every size
of the screen; the rest of the ladder serves an install without it. The message window of `GUIW13` is 1170 px
wide, while the original game's is only a little wider than the action bar
(`tests/pictures/originals/bg2-ee`), which is `GUIW10`'s (owner directive 2026-12-23). `GUIW19` and `GUIW20`
were never finished by BG2:EE: the log stands away from its buttons, there are two clocks, and the Reform Party and
death windows have buttons at x = 968 to 1238 in a window 1024 wide, out of the player's reach.

**Port deviation (owner request, rule 25; HUDENDS-1).** Icewind Dale II takes `GUIW08` also from 768 pixels height on, where upstream takes
`GUIW10` (`GUICommon.py:62–63`). Its `GUIW10` holds the same windows, the log, the portraits, the dialogue, the containers and the death window, with an
ornament of 112 pixels at each end: 1024 pixels in place of 800, and every control 112 further right, within two pixels. An install
without `GUIW08` keeps `GUIW10`, and so does one with the widescreen mod, which changes that file.

## A disabled action button (ACTDIS-1)

**Port deviation (rule 25).** Upstream shows the "disabled" frame of `guibtact.2da` under a brown shade
(`ActionsWindow.py:423–424`, border 1, {50, 30, 10, alpha 120}). In the EE's `GUIBTACT` and `GUIBTBUT` those frames
are the yellow and green highlight frames, so Cast shone yellow and a blocked spell wore the green frame of an equipped
weapon. The original draws the normal picture at 60/255 of its brightness (0.234 to 0.239, measured on four buttons
in three screenshots). `ActionsWindow.shadeDisabledButton` does the same for the EE games, in the main row, the spell row,
the item row and the summoned creature's row: the normal picture under black at alpha 195. The classic game keeps
upstream's look. The green frame still marks the equipped weapon, which uses the state `FAKEDISABLED`.

## Message-window background (MWinBG)

`MessageWindow.MWinBG(size, pack)` (`MessageWindow.py:85–122`) picks a MOS:

| size   | `GUIW` (classic) | every other pack |
| ------ | ---------------- | ---------------- |
| small  | `guiwbtp2`       | `guwbtp2`        |
| medium | `guiwdmb`        | `guiwdmb`        |
| large  | `guiwbtp3`       | `guwbtp3`        |

The medium row is the odd one: upstream's non-`GUIW` dict repeats the `guiw…`
spelling (`MessageWindow.py:96`), so the resolution packs ask for `guiwdmb0` /
`guiwdmb8` / `guiwdmb9` — not `guwdmb*`.

The names, the suffix and the one-retry fallback below are pinned by
[the executable test](../../test/interface/message-window-and-action-bar.test.js)
against the literal probe sequence a fake `hasResource` records.

Suffix: `GUIW08 → "8"`, `GUIW10 → "0"`, EE (`IsAnyEE`) → `"9"`; any other
non-`GUIW` pack without the EE flag is `ValueError("Unexpected window pack")`
upstream (`MessageWindow.py:108–110`) — the interpreter-free port logs ERROR
and returns null (rule 12). It probes `HasResource(bg, RES_MOS)` (**MOS**, not
BAM) — the svc `hasResource` seam (`gameData.exists(name, IE_MOS_CLASS_ID)`).
A hit resets the process-wide `tries` counter; a miss increments it and, while
`tries <= 1`, recurses once into the `GUIW08` art (`IsBG2OrEE`) or `GUIW`
otherwise; a second miss is `RuntimeError` upstream (`:112–118`), an ERROR log
here. First use caches the _sprite height_ via `GetSprite(bg, -1, 0, 0, 1)["h"]`
into `WinSizes[size]` when that size was authored 0 (`MessageWindow.py:119–121`);
the port keeps `WinSizes` per binding (a host rebind follows a pack change).
`GetSprite` first tries the BAM path — `GetFactoryResourceAs<AnimationFactory>
(resref, IE_BAM_CLASS_ID)` then `AnimationFactory::GetFrame(frame, cycle)`
(`GUIScript.cpp:3520–3566`) — and falls back to `SpriteFromPy` for MOS/BMP;
with `size` requested it returns `{w, h}` only.

**BG2-demo data gap (not an engine bug):** the demo lacks the `GUIW10` MW
backgrounds `guwbtp20`, `guwbtp30`, `guiwdmb0` (verified live via
`gameData.exists`), so on a `GUIW10`-sized pane GemRB itself resolves the
large background to the 800-px `GUWBTP38` art and leaves a transparent right
gutter inside the 1024-px window. The port reaches the same outcome through
the upstream retry (`GUIW10` miss → `tries = 1` → `GUIW08` recompute), not a
hand-built candidate list. Reference shots of a full 1024-px stone frame come
from a full BG2EE install, which ships the `GUIW10` art.

**The binding needs the pack.** `bindMessageWindow` must be given `getWindowPack`. Without it the
Enhanced Editions took suffix `9`, the art of the wide packs, and the frame was cut at the right edge
(MWIN-ART-1). An unnamed pack is now logged as an error.

## The colour of a name (port deviation)

The name of a speaker has the colour of the clothes. Upstream makes only the darkest a grey of 75. Here every name has a brightness of
at least 120 of 255 and keeps its tint (NAMEDARK-1), in every game.

## The Enhanced Editions' log style (port deviation)

Owner directive 2026-12-23, measured on `tests/pictures/originals/bg2-ee` 01 and 07. GemRB prints `NORMAL` at
14 px against the frame and takes a speaker's name colour from the clothing palette, which is often
almost black (`DisplayMessage.cpp:23–28`). `styleMessageArea` (`GUIScripts/MessageWindow.js`) changes
the look only, never what is said:

- text and names are `NORMAL` at 20 px, the names followed by a colon (they were in the small capitals of `STONESML` before PLAINLABEL-1);
- lines are 22 px apart; the faces' own 19 px let capitals touch the line above;
- a name colour is raised until its strongest channel is 170, which keeps its hue;
- replies are `0xF0503C` and numbered `1.`, not `1. -`;
- the text keeps 8 px from the left edge, and its area starts 5 px lower, below the frame art, so the
  closed window shows one whole line and nothing of the line above;
- the line break goes between messages, so the closed window shows the last line, not an empty row;
- the empty line a dialogue ends with (`DialogHandler.cpp:277,308,450`) waits for the next message
  for the same reason (MSGLOG-GAP-1);
- a message that ends in `[p]` has taken its line to the end, so no break follows it: with one, every
  message had an empty row under it (LOGROWS-1);
- a plain line such as "Game loaded." starts with a letter like the others. The window files name a larger font and green for it, which
  the original does not draw (LOGCAP-1). Such a line is as large as those with a speaker;
- a new line appears at once. Upstream slides it in for half a second (`TextArea.cpp:513–515`), and in a
  fight the lines were cut in half most of the time (LOGSLIDE-1);
- a conversation starts at the speaker's line. Upstream leaves one line above it (`TextArea.cpp:349–350`),
  and the tails of the message before showed there (TALKTOP-1);
- a new game starts with the log open, five lines high (LOGOPEN-1, owner request). A save keeps the size it
  was saved with.

The two fonts are `EE_EXTRA_FONTS` in `game-profiles/src/ee.js`. Without a TrueType face, and in the classic games,
the window keeps upstream's look.

## A game opens on a line of its own (LOADNOTE-1)

The load screen leaves its hint in the log as it closes (`bg2/LoadScreen.py:61–72`), so a game opens on a useful line. The
table of BG1:EE names lines of speech and that of IWD:EE is empty, though both games have the hints among their texts: their profiles
list them (`hints`), for IWD:EE also the advice of its "How to play" pages. The profile of BG2:EE leaves out four hints on
things that are gone, as screens of 640 by 480 (`staleHints`; LOADHINT-1).

Where no hint is coming, upstream's pane stays empty and looks like a window that failed to fill. **Port deviation (owner directive
2026-12-31):** `noteGameStart` of `MessageWindow.js`, called by `runEnterGame` in `boot.js` (`Interface.cpp:859–882`), then writes `Game started.` or `Game loaded.`, and only
while the log is empty, so a campaign that opens with words of its own keeps them. Pinned by `packages/engine/test/loadnote.test.js` and
`gui-loadscreen.test.js`.

## The message log: append-only, 100 lines, trimmed late

An effect can have a message of its own, from `efftext.2da` (`EffectQueue.cpp:83–118`, `:1246`): poison, death, sleep. Damage is left out in every
game, since its message has the amount. BG2:EE and GemRB's tables switch that row off, BG1:EE and IWD:EE do not (DMGTWICE-1).

Every message reaches the pane through one call: `DisplayMessage::DisplayMarkupString`
(`core/DisplayMessage.cpp:139–144`) takes `core->GetMessageTextArea()` and calls
`TextArea::AppendText`; `DisplayString` (`:146–149`) is only the markup wrapper. Nothing in
that path replaces a line — there is no per-message slot, no overwrite rule, and no fade:
the pane is a growing log whose only removal is the trim below. (What fades is the floating
overhead-text layer, `OverHeadText.cpp`, not this pane.)

The log's limits live in `TextArea::AppendText` under the `ClearHistory` flag
(`core/GUI/TextArea.cpp:454–470`) — the flag MSGWIN control 1 sets:

- `heightLimit = LineHeight * 100` — a **100-line** cap (`:459`);
- it measures `ContentHeight()` _before_ appending and, when that is already over the cap,
  computes `lines = (currHeight − heightLimit) / LineHeight` (`:460–462`);
- the trim is **deferred 500 ms** through `core->SetTimer` (`:464–468`), so a burst costs
  one trim and the newest rows stay;
- `TrimHistory` (`:435–452`) scrolls by the band and deletes the top `lines` rows — and
  returns at once while `dialogBeginNode` is set (`:437–443`): **a dialogue's history is
  never trimmed**, so the whole conversation stays addressable while options are installed;
- a second append cancels the pending timer first (`ClearHistoryTimer`, `:456–457`).

`MessageWindow.py:31–36` authors the pane: `GetControl(1)` gets
`IE_GUI_TEXTAREA_AUTOSCROLL|IE_GUI_TEXTAREA_HISTORY` through `SetFlags` with **no second
argument** — a set, so any other authored text-area bit is dropped — then
`SetResizeFlags(RESIZE_ALL)` and the OPTIONS/HOVER colours (red/white). Autoscroll runs at
the end of every append (`core/GUI/TextArea.cpp:511–516`): `bottom = ContentHeight() − frame.h`, then
`ScrollToY(−bottom, 500)` when positive.

The port keeps the whole state machine (`core/GUI/TextArea.js:615–716`,
`GUIScripts/MessageWindow.js:277`). The timer half is pinned by
`packages/engine/test/gui-textarea-history.test.js`; the script's flag write and the first
trim are pinned by [the queue test](../../test/interface/message-window-and-action-bar.queue.test.js).

### Round-50 measurements on this page's two surfaces

A read-only audit drove both halves against transcriptions of `DisplayMessage.cpp`, `TextArea.cpp`,
`ActionsWindow.py` and `Button.cpp` on a real BG2:EE boot (1 596 155 points; [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round50-actionbar-messages-dialog-2026-12-16.md)).
Measured clean and now recorded rather than assumed: the pane's scroll offset (400/400 over the
authored `GUIW10` window 12, 790×120, `LineHeight` 13), its colour table (662/662), the
`RESOLVE_TAGS`/sound flag words, `SetFlags(OP_SET)`, the button table and the whole modal matrix
(79 513 points), `ReinitQuickSlots` and the slot table (42 018) and the button-id → action map
(6 974).

Four defects the same audit found are fixed (round 51, `r2144`). `QSLOT50-1`:
`ActionsWindow.py:1308–1314` writes a button's state **and then** its press gate, because
`Button::SetState` derives the flag from the state (`Button.cpp:321–322`) and BG1's disabled frames
are the saturated pressed ones — one helper (`applyActionButtonState`) now owns both halves, so a slot
drawn `IE_GUI_BUTTON_DISABLED` still takes its press (the whole common arm: Cast/Innate for
non-casters, Use, Bardsong, Turn Undead, thief skills). `QSLOT50-2`: `unshiftBookType` reads the
**lowest** set bit like Python's `bin(v)[::-1].index("1")`, so with `QuickSpellBookType[0]` defaulting
to `0xff` (`PCStatStruct.h:144`) a loaded party's first quick-spell slot is the priest book.
`MW50-1`: the history trim is armed with `Interface.h:746`'s repeating `-1`; the repeat is what
survives a dialogue, because `TrimHistory` returns _before_ `ClearHistoryTimer` while
`dialogBeginNode` is set. `MW50-2`/`MW50-3`: `HCStrings` is an `index_t` = `uint32_t`
(`TableMgr.h:35`), so `-1` is an out-of-range read answering `ieStrRef::INVALID`, and `GetString`'s
`ALTREF` branch no longer lets `-1 & ALTREF` route the sentinel to `dialogf.tlk`.

Still open from the same audit: `QSLOT50-3` (the `ActionButtonRow&` static), `QSLOT50-4` (`ieByte` book
type), `QSLOT50-5` (`modal.2da` loaded silent) and `MW50-5` (the colour fallback). `MW50-4` is a
**kept deviation**, not a defect: the host sink fires where upstream's if-chain writes nothing, which
is how a host shows early-boot narration before `MsgSys` exists — the round-50 finding was that the
comment called it an observation of the engine state, and it now says what it is.

**Port deviation (owner directive; INVLOG-1).** With the inventory of IWD2 open, upstream hides the log behind an empty text area for
refusals (`iwd2/MessageWindow.py:86–99`). The port keeps the log, and the refusals are written into it.

The disproven premise worth keeping: the log does **not** cap at 100 lines while it fills — every
append re-arms the 500 ms timer, so 400 messages 132 ms apart trim zero times and settle at exactly
1 300 px afterwards, in both engines.

## The action bar: twelve slots, and the controls around them

Win 3 is a twelve-slot action row: `GUIBT_COUNT = 12` (`GUIScripts/ActionsWindow.py:26`) and
the buttons are controls **0–11** (`EmptyControls` hides `range(GUIBT_COUNT)`, `:41–43`;
`SetupFormation` re-labels the same twelve, `:62–68`). IWD2 merges the portrait and action
windows, so every loop there starts at `ActionBarControlOffset = 6` (`ActionsWindow.py:22–24`) and the slots
are controls 6–17.

Around the row: control **62** is the clock (`OpenActionsWindowControls`,
`ActionsWindow.py:123–127`, into `Clock.CreateClockButton`), shown or hidden by
`ToggleActionbarClock` when the options pane opens (`MessageWindow.py:145–152`, behind
`if clock:` — a pack without a dial has no control 62); **60** toggles the options menu and
**61** minimizes the portrait pane (`MessageWindow.py:65–69`); BG2:EE's **63** is the loot
toggle (`ActionsWindow.py:1322–1325`).

Stock BG2:EE packs split the extras exactly that way, measured through the port's `parseChu`:
`GUIW10`/`GUIW13` window 3 is controls 0–11 plus **63**, while `GUIW08`/`GUIW19`/`GUIW20`
carry 0–11 plus **60, 61, 62**. The row is 770×58 px in `GUIW10`/`GUIW13`, 800×45 in
`GUIW08`, 1920×68 in `GUIW19` and 2048×116 in `GUIW20`; the pane sits directly above it,
`MessageWindow.SetPos(mFrame.x, mFrame.y − aFrame.h)` (`MessageWindow.py:47–49`). Window 12's
four controls are the same in every pack: **0** expand (`RESIZE_TOP`, `GEM_PGUP`), **1** the
text area, **2** its scrollbar, **3** contract (`RESIZE_BOTTOM`, `GEM_PGDOWN`)
(`MessageWindow.py:31–38,186–194`). Both maps are pinned against the installed data by
[the stock-map test](../../test/interface/message-window-and-action-bar.bg2ee.test.js).

**The port binds the same ids** (ledger row ABAR-IWD2-1, closed): `bindActionsWindow` computes
`barOffset = isIWD2(svc) ? ACTION_BAR_CONTROL_OFFSET : 0` and binds
`win.getControl(i + barOffset)` (`packages/engine/src/GUIScripts/actions/common.js:203–204`,
constant at `:99–101`), so an IWD2 pack reads its twelve slots at 6–17 and every other game at
0–11. The clock (62) and the loot button (63) are the two readings upstream leaves unshifted
(`ActionsWindow.py:124`, `:1323`) and the port keeps those ids raw. The id sets both arms ask
for, in order, are pinned by
[the action-bar id test](../../test/interface/message-window-and-action-bar.iwd2.test.js) — `0–11, 62, 63` on
BG2 and `6–17, 62, 63` on IWD2 — and the twelve-slot harnesses
(`packages/engine/test/wave18-s6-iwd2-book-masks.test.js`,
`wave18-s6-missing-rows.test.js`, `wave19-s6-01-actionbar-setters.test.js`) now model the merged
window: their IWD2 bars answer slot `i` at control `i + 6` and carry inert portrait controls at
0–5, so a binder that forgets the offset binds the portrait row and the suite goes red.

### The configure bar and the IWD2 quick-item row (r2113)

`ActionQItemPressed (action, idx)` (`ActionsWindow.py:928–938`) does two different
things: with `SettingButtons` set (the IWD2 configure row, `SetupButtonChoices`
`:370–376`) it calls `SaveActionButton (ACT_IWDQITEM + idx)` — `SetupQuickSlot (pc,
QuickSlotButton, action)` (`:376–379`) — and returns; otherwise it uses the item
through `GemRB.UseItem (pc, -2, action, -1)`. A bar that always used the item drank the
potion in configure mode and left `QSlots[QuickSlotButton]` untouched (`QSLOT23-F1`).

`SetQSlotBtn (btn, pc, tmp, action)` (`:1382–1403`) answers `IE_GUI_BUTTON_DISABLED`
for `action == ACT_IWDQITEM` twice: when the assignment is `0xffff` and when the
assigned inventory slot holds nothing (`:1399–1402`). Every other arm ends at
`IE_GUI_BUTTON_UNPRESSED`, and the BG2 `ACT_QSLOT1…5` rows have no DISABLED branch at
all — the port's `setQSlotBtn` now takes the row's action and returns both
(`QSLOT23-F2`). [Pins](../../../engine/test/r2113-round23-pins.test.js)

**Which presses the configure row captures is a per-handler fact, not a bar-wide mode** (r2126).
Most `Action*Pressed` handlers test `GetVar("SettingButtons")` and save the clicked action
(`:756`, `:811–830`, `:861–863`, `:1013–1016`), but `ActionDancePressed` (`:877–882`) and
`ActionQSpellPressed` (`:596–601`) do **not**: in the configure row a left click still dances and
still casts, and only a quick spell's _right_ press opens the configuration (`:603–611`). The port
wrapped all of them, so those four saved instead of performing (`LC-F3`). The set now lives in one
exported table (`CONFIGURABLE_ACTION_HANDLERS`) so the next handler is a decision, not a default.

**`CanUseActionButton` asks two different questions** (`:1405–1432`). IWD2 tests the _skills_ —
`IE_STEALTH + IE_HIDEINSHADOWS` for Stealth, `IE_LOCKPICKING + IE_PICKPOCKET` for Thieving, and
`1` for Search because everyone may try — while the other games test class **levels** so an
inactive dual class keeps its buttons. The port used levels for both, so an untrained IWD2 thief
showed a live Stealth button, a trained non-thief a dead one, and IWD2's Search was refused to
every character without thief or shaman levels (`LC-F4`, 6 of 9 measured cases).

**Every IWD2 skill read is `GemRB.GetPlayerStat`, so it is the skill, not the ranks.** In a
RULES_3ED game `GetCreatureStat` answers `Actor::GetSkill` for a skill id
(`plugins/GUIScript/GUIScript.cpp:186–216`), which adds the ability modifier and applies the
untrained rule; `GetPlayerStat` then narrows a bit-31 value to its signed form (`:6150–6154`).
That covers the Stealth and Thieving sums above, the Taming gate (`GetPlayerStat (pc, IE_ANIMALS)
<= 0`, `ActionsWindow.py:1522`) and the identify checks (`InventoryCommon.py:604,614,630,642`,
where `:615` notes the Int bonus is "already included in lore"). The port read the raw stat at all
seven sites, so IWD2 tested the trained ranks alone (`RV59-1`, fixed r2153; pinned by
`r2153-round59-review-pins.test.js`). The port's reads now go through the ported `getPlayerStat`
with the facade's `hasFeature`.

### Where the row comes from: `DefaultButtons` is a static, and `InitButtons` writes through it (r2145)

`Actor::InitButtons` (`core/Scriptable/Actor.cpp:10052–10073`) fills `PCStats->QSlots[0…GUIBT_COUNT)` from
one of three sources, in this order:

- `cls >= classcount` → the matching `OtherGUIButtons[i].buttons` row, if any;
- otherwise → `GUIBTDefaults[cls]` (the `guibtbut.2da` row; see the id sets above);
- and it returns early when `PCStats->QSlots[0] != 0xff` unless `forced` (`Actor.cpp:10057–10059`).

The line that matters is `ActionButtonRow& myrow = DefaultButtons;` (`Actor.cpp:10061`). It is a **reference**, so
the assignment below it (`myrow = …`, `Actor.cpp:10062–10071`) writes _through_ into the file static before
`SetActionButtonRow(myrow)` (`Actor.cpp:10072`) copies the row into the actor (`:9155–9160`). Two consequences the
port had to reproduce, and now pins:

- after any `InitButtons`, `DefaultButtons` itself holds the row that was just loaded;
- a later `InitButtons(cls)` whose class matches **nothing** leaves `myrow` pointing at the static, so the
  actor inherits the last row written — not a reset, not its compile-time value.

`SetActionButtonRow` copies, so the actor's `QSlots` is a snapshot: a later write to the static does not
move an actor that already has its row. [Pins](../../../engine/test/r2145-round52-static-row-and-colors.test.js)

The same round closed two silent paths on this page's other surface: an unknown `colors.2da` row (or no
colour seam at all) answers **`ColorRed`** (`GameData.cpp:564–571`), the failure colour, not black — and
`modal.2da` is read with `LoadTable`'s default `silent = false` (`Actor.cpp:1639`, `GameData.h:142`), so an
install without it logs and still gets six defaulted modal states.

**The row of IWD2 comes with the game (SAVEBAR-1).** Upstream sets its twelve buttons in the script of the title page, so a game opened
straight from a save kept those of Baldur's Gate. The port has the row in the profile (`defaultActions`) and sets it at the start.

## Drawing and clipping

- `View::Draw` clips to the view frame, draws `DrawBackground` + `DrawSelf` when the view
  needs a draw, then **always** draws subviews (`View.cpp:262–263`, whose walk is
  `View::DrawSubviews`, `:187–192`). `DrawBackground` blits the
  solid color and then the `background` sprite at its authored position
  (`View.cpp:204–235`) — there is no window-level `Draw` override that pads
  art beyond its width (gutter stays transparent, as above).
- **Display clipping law (the AR0604 bug's mechanism):** `Video::BlitSprite` intersects the
  destination with `screenClip` (`clippedDrawingRect`, `Video.cpp:54–69`) and draws nothing
  when the result is empty; `SetScreenClip(null)` resets the clip to the full `screenSize`
  (`Video.cpp:148–158`). Upstream has no resize path at all — `Interface::InitVideo` opens
  the driver once (`Interface.cpp:1084–1094`) and the video screen _is_ the whole window
  viewport. **The port has the same shape today:** one display at the video mode
  (`gameFrame` of `@gemrb-js/host`, 1366×768), the engine's `Video` seam exposes no
  `resize` member at all (`packages/engine/src/core/Video/Video.js`), and every pane is drawn
  into that one frame buffer by `WindowManager.drawWindows`. The per-pane canvas display that
  once made this a host responsibility — each pane its own `Video`, needing
  `video.resize(w, h)` whenever `SetMWSize` grew it or the pre-growth clip would drop every
  blit below (expand/contract buttons, bottom frame row, lower text rows) — was **retired with
  the canvas-2D driver in r2324**, and the shipped host video service has no `resize` either
  (`packages/host/src/sdl-video.js:40` sets `screenSize`; nothing resizes it). So a grown pane cannot
  re-clip anything today; what would reintroduce the AR0604 symptom is a second display with a
  fixed clip, and the law to apply then is `SetScreenClip(null)` after the size change — an
  engine call, not a host-supplied resize.
- `ScrollView` wraps its content in a `ContentView`; `addSubviewInFrontOfView`
  on the scroll view delegates to the content view, so controls live under
  `contentView`, not directly in the window's `subViews` — expected, not a
  bug.

## Scrollbar law (ScrollView.cpp)

- `ToggleScrollbar`: a hidden scrollbar keeps `IsVisible()=false` **and**
  frame width 0 (`ScrollView.cpp:154–172`) — a live `w:0` scrollbar is the
  correct hidden state, never overlap.
- `UpdateScrollbars`: show iff content height exceeds the content region
  height and the view accepts events (`ScrollView.cpp:180–201`).
- `SetVScroll`: a cloned scrollbar is repositioned to
  `x = frame.w - w, y = 0, h = frame.h` with `ResizeRight|ResizeTop|ResizeBottom`;
  the authored CHU scrollbar is **not** repositioned
  (`ScrollView.cpp:111–146`).
- `GetContentRegion` shrinks the content area by the visible scrollbar's
  width/height (`ScrollView.cpp:232–258`).
- `ScrollBar::DrawSelf` paints trough/knob from its BAMs (`ScrollBar.cpp:114+`).
- **Scrollbar proxies**: `CommonWindow.AddScrollbarProxy` (`CommonWindow.py`)
  creates a `IE_GUI_VIEW` spanning `leftctl.x … sbar.x` at the scrollbar's
  y/height, `AddSubview`s it in front of control 99 and `SetEventProxy`s the
  scrollbar onto it. The shop, steal, and temple cure lists use it
  (`GUISTORE.py:446–455,621–686,741–743`) so wheel events over the list reach
  its authored scrollbar. The temple redraw reads `TopIndex` from the
  scrollbar's bound variable (`GUISTORE.py:747–759`).

## Text area

The BG2 journal new-entry window uses the editable TextArea substituted
by GUIJRNL.py:144–177. Its discard confirmation uses GUIJRNL:8
(GUIJRNL.py:124–142). Closing the confirmation with Cancel restores
focus to the editable area (WindowManager.cpp:286–296).
The journal's chapter keys are window-local so they leave caret movement
to the focused editor (GUIJRNL.py:34–41, Window.cpp:466–486). Saving a
custom note files it under the viewed chapter (GUIJRNL.py:118–122).
In the User section, selecting a row opens the authored editor for that
note (GUIJRNL.py:220–222, TextArea.cpp:695–727). Revert reloads the
saved text. Delete passes the selected StrRef to the confirmation
(GUIJRNL.py:124–142).

- Dialogue options are numbered `"{n}. - "` (`TextArea.cpp:44`); option/text
  colors come from `SetColor` per `TA_COLOR_*` type
  (`TextArea.cpp:399–405`, `GUICommon.py` `COLOR_TYPE`). The selector handles
  character codes for digits 1–9 on key-down and selects clicked reply spans
  (`TextArea.cpp:61–68,102–115,188–210`).

## HIDE_CUT visibility law (alias groups + CS_HIDEGUI)

The HUD windows hide and show as **groups**, through scripting aliases and one
control-status bit — there is no per-window visibility API in play.

- **Alias groups** (`MessageWindow.py:22–79`, shared by all game scripts — BG2
  has no own copy): on `OnLoad` the windows alias themselves —
  message window `MSGWIN`+`HIDE_CUT:0` (`:28–29`), its text area `MsgSys:0`
  (`:34`), actions bar `HIDE_CUT:1`+`NOT_DLG:0` (`:44–45`), options window
  `OPTWIN:0`+`HIDE_CUT:2`+`NOT_DLG:1` (`:56–58`), portrait window
  `HIDE_CUT:3`+`NOT_DLG:2` (`:62–63`). `NOT_DLG` holds the side panes only —
  the dialog phase shows the message window while hiding the rest.
- **`View::AddAlias(group, id=0, overwrite=false)`**
  (`plugins/GUIScript/GUIScript.cpp:1085–1107`): overwrite evicts the incumbent
  by calling `RemoveScriptingRef` on **its owning object** (`GetObject()`), then
  `AssignScriptingRef`. Registry law: `ScriptEngine::GUIDict` group→id→ref
  (`core/ScriptEngine.cpp:11–35`, collision refused), `View::ReplaceScriptingRef`
  (`core/GUI/View.cpp:895–912`) re-creates via virtual `CreateScriptingRef`,
  `RemoveScriptingRef` tombstones the slot into group `__DEL__`
  (`core/GUI/View.cpp:914–918`). Ref classes: `ViewScriptingRef`/`WindowScriptingRef`/
  `ControlScriptingRef` (`GUIScriptInterface.h:14–120`); `GetWindow`
  (`GUIScriptInterface.cpp:39–43`) resolves **only** `WindowScriptingRef`s.
  Every CHU window gets a pack alias at creation:
  `GUIFactory::CreateWindow` → `RegisterScriptableWindow(win, winPack, winId)`
  (`core/GUI/GUIFactory.cpp:14–22`, `core/GUI/GUIScriptInterface.cpp:81–87`).
- **`ToggleViewsVisible(visible, group)`** (`core/Interface.cpp:1844–1852`): for
  `group=="HIDE_CUT"` it first mirrors the intent into `Game::ControlStatus` —
  `SetControlStatus(CS_HIDEGUI, visible ? NAND : OR)` (`CS_HIDEGUI` = 16,
  `core/Game.h:68–75`) — then sets `View::Invisible` on every aliased view
  (NAND on show, OR on hide; `SetGroupViewFlags`, `:1832–1837`).
  `ToggleViewsEnabled` (`:1849–1853`) is the `View::Disabled` sibling.
  **Every** caller is a path that must reach the bit — `SetCutSceneMode`
  (`Interface.cpp:2440–2453`) through `ToggleViewsVisible(!active, "HIDE_CUT")`
  included. The port's `setCutSceneMode` called it without its `game` seam, so the
  views hid while `CS_HIDEGUI` stayed clear and the next `EF_CONTROL` re-showed the
  group inside the cutscene (measured 0 vs 16; `SCENE23-F1`, r2113).
- **`Game::SetControlStatus`** raises `EF_CONTROL` (`core/Game.cpp:1409–1416`, the flag at `:1412`), and
  **`Interface::HandleEvents`** consumes it after `EF_ACTION`
  (`core/Interface.cpp:746–755`): toggle **before** clearing the flag ("handle
  this before clearing EF_CONTROL / otherwise we do this every frame"), clear,
  then `RunFunction("MessageWindow", "UpdateControlStatus")` and **return** — so
  a control-status change is applied once, synchronously, on the next tick.
- `RegisterScriptableControl` + `ModifiedCtrlIdForWin`
  (`core/GUI/GUIScriptInterface.cpp:9–17,58–79`), the high-bit remap that lets
  `GetControl` resolve aliased controls, are ported in
  `core/GUI/GUIScriptInterface.js`: the registry key becomes
  `MSB | windowId << 32 | controlId` while `ControlID` keeps the plain 32-bit id.
  The composite — including the "window 0 / control 0 is not control 0" case the
  MSB exists for — is pinned by
  [the executable test](../../test/interface/message-window-and-action-bar.test.js).
- **JS seams/deviations**: `ControlStatus`/`EventFlags` in `core/Interface.js`;
  `consumeControlFlag(game, {eventFlag}, runGUIScript)` mirrors the HandleEvents
  slice with boot.js's loop flag exposed through a getter/setter adapter. The
  **`Game` constructor services in `boot.js` must carry `setEventFlag`** feeding
  that same closure — without it `Game::SetControlStatus` updates
  `ControlStatus` but raises EF_CONTROL into the void, so HIDE_CUT never hides
  (the live HUD bug fixed in r1038). `MessageWindow.js` binds
  `updateControlStatus` and (port addition) re-applies the current `CS_HIDEGUI`
  truth once at bind time because the host binds mid-loop, and re-aliasing uses
  `overwrite=true` so host rebinds evict the previous binding while CHU pack
  aliases survive; `GetViews`-empty gets a DEBUG log (rule 12). `CommonWindow.js`
  owns the keymap rows (`ToggleGUIHidden` ← Hide Interface, `PortraitPanePress`
  ← Right Interface, `MessageWindow.ToggleMenuWindow` ← Left Interface) and
  `AddScrollbarProxy`. The host no longer guesses: `WindowManager.drawWindows` itself
  skips a pane whose `View::Invisible` (or invalid frame) is set
  (`WindowManager.js:408` ≡ `View.cpp:136–143`), and the pane appears on the HUD
  canvas only through that draw.

## Quick Save and Help on the left panel

Port addition (LEFTPANEL-1): the panel of the Enhanced Edition (`GUIW10`, `GUIW12` and `GUIW13`, window 0) has two
buttons that `MenuWindow.py` does not bind. The game itself says what they are.

- **Control 12, the book with an arrow, is Quick Save** (strref 74261; `GUIHELP.CHU` puts that label beside the same icon). It closes
  an open screen, as Rest does, and runs the keymap row `Quick_Save`. When the files are stored, the
  message window says "Quick save successful." (`reportSaved`); a save from the Save screen is confirmed the same way.
- **Control 13, the question mark, is Help** (strref 74270). It opens `GUIHELP.CHU` (`GUIHELP.js`) and pauses, like the options.
  Window 2 is the frame, with a button at each side to turn the page. The controls of windows 3 and 4 are laid into it: the
  buttons of both side panels, and the action bar as it is now, with the name of each button. Pressing the
  question mark again or Escape closes it.

## Host seams (platform)

- SV dimensions = the video mode the host states (1366×768 here, the
  `getWindowPack` input); the CSS stage may be any size.
- `getBackgroundSprite` = `cache.peekMosSprite`, `getAnimationFactory` =
  `cache.peekBamFactory` (MWinBG MOS probe + GetSprite BAM path).
- `hasResource` = `gameData.exists(name, IE_MOS_CLASS_ID, true)` — MWinBG's
  `HasResource(bg, RES_MOS)`; `isAnyEE` = `eng.isEE` (`GameCheck.IsAnyEE`).
- No pane-canvas seam: panes share the one `Video` display at the video mode (see the
  display clipping law); the host supplies the mode, not a per-pane surface.

Every seam above is optional on the facade, and an absent one is a **log line with a named
cause**, never a silent `undefined`:

| missing or failing         | the port's line (owner, level)                                                      | upstream behaviour it replaces                                                  |
| -------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `hasResource` absent       | `GUI` ERROR `MWinBG: the facade has no GemRB.HasResource; <name> is unprovable`     | `MessageWindow.py:108` calls `GemRB.HasResource`; a `None` return is not caught |
| both probes miss           | `GUI` ERROR `MWinBG: cannot find message window background for <pack>`              | `RuntimeError` (`:112–113`)                                                     |
| `getSprite` absent or null | `GUI` ERROR `MWinBG: <name> was found but did not decode`                           | `GetSprite(bg, -1, 0, 0, 1)["h"]` raises (:119–121)                             |
| pack outside the ladder    | `GUI` ERROR `MWinBG: unexpected window pack <pack>`                                 | `ValueError("Unexpected window pack")` (`:108–110`)                             |
| no sprite at `SetMWSize`   | `GUI` WARNING `SetMWSize <size>: no message-window background for <pack>`           | `SetBackground(None)`: the pane draws no art                                    |
| no window at load          | `MessageWindow` ERROR `OnLoad: no mounted MSGWIN and no way to load GUIW window 12` | `LoadWindow(25, 12)` returning nothing leaves the HUD without a pane            |

The `hasResource` line is the rule-13 one: a facade that forgets the seam cannot fall back to a
BAM of the same stem, because the probe is for `RES_MOS` (`MessageWindow.py:108`); the lookup
fails, the single retry fails, and the pane keeps its authored height instead of showing the
wrong art. All six lines, with their order and levels, are pinned verbatim in
[the seam test](../../test/interface/message-window-and-action-bar.seams.test.js).

## On-screen text, the two colour overloads, and the drop/level-up lines (r2102)

`DisplayMessage`'s entry points take a colour in **two** C++ types — a `GUIColors` ordinal and a
`const Color&` (`core/DisplayMessage.cpp:201–205` and `:262–265`; `DisplayMessage.h:121,123`) — and C++
resolves them by type. The port keeps one JS entry (`displayStringRef`) that branches on
`typeof color === "number"`, so the two arms are distinguishable only by convention: **an ordinal is
a number, a colour is a `Color` object.** `GUICommon.gain` (the chargen/level-up "you have gained a
special ability" line, `GUICommon.py:132–134`) passed the literal `0xffffffff` where upstream passes
`ColorWhite`; the number was read as an ordinal, `getColorName(4294967295)` answered `""`, and the
cache miss for `""` is `ColorRed` (`GameData.cpp:566–570`) — the announcement painted refusal-red
(**MWD-1**, fixed r2102). Anything that ports a Python call passing a `Color` constant must import
the constant, not spell its packed value.

Both on-screen-text limbs gate on `core->HasFeature(GFFlags::ONSCREEN_TEXT)`
(`DisplayMessage.cpp:378` for the floating object text, `:395` for the centred banner), and only PST
sets `OnScreenText = 1` (`unhardcoded/pst/gemrb.ini:136`). The production `DisplayMessage` bag in
`boot.js` carried `hasFeedback` but no `hasFeature`, so on PST every "lost an item", "inventory
full, item dropped" and "can't save here" reason went to the message log instead of the centred
`GameControl::SetDisplayText` banner, and "door locked"/"container locked"/pickpocket results never
floated over the object — while the `setDisplayText` seam and the banner renderer
(`core/GUI/GameControl.js` ≡ `GameControl.cpp:611–621`) both existed for the dead branch
(**MWD-3**, fixed r2102; the bag now passes `hasFeature`).

## Gap: a live dialogue resize

The test drives the ported script with a synthetic window and a fake
`getSprite`, so it pins the **size law** (bottom edge, button ride-along,
`ControlStatus` writes, the `MTARestoreSize` round trip) and the **MOS name
law**. What it cannot prove is the display side: that the CHU-authored
`ResizeAll`/`ResizeBottom` flags actually move the text area and scrollbar on
screen, and that a real dialogue in a live area reaches `UpdateControlStatus`
through `EF_CONTROL`. Those need a video driver and a running game loop. (The clip
arithmetic they rely on is pinned headlessly — `display clipping law` above and
[its test](../../test/interface/message-window-and-action-bar.display.test.js).)
