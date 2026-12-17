# The options window (GUIOPT / GUIOPTControls)

[Executable tests](../../../tests/interface/options-window.test.js) · [Control drawing](control-drawing.md) · [Interaction](interaction.md)

The three pages a player reaches from the main menu — **Video** (`GUIOPT:6`), **Audio** (`GUIOPT:7`)
and **Gameplay** (`GUIOPT:8`) — plus the character-sounds (`:12`), feedback (`:9`), hotkeys (`:10`),
quit-confirmation (`:5`) and the GemRB-extras hidden-options page. The oracle is
`GUIScripts/GUIOPT.py`, `GUIOPTControls.py` and `GUIOPTExtra.py`; the port is
`GUIScripts/GUIOPT.js`, `GUIOPTControls.js` and `GUIOPTExtra.js` (PST has its own `pst/GUIOPT.js` for a
different page set).

## One value, one store

Every gameplay setting the pages touch lives in the GUI dictionary (`core->GetDictionary()`). Three
writers must agree on that:

- **a control writes the dictionary** and then runs the core's refresh — `Control::SetValue` writes
  the bound variable, `GUIOPTControls`' helpers call `GemRB.SetVar`/`SetOption`, and
  `GemRB_SetVar` ends with `UpdateActorConfig()` ("this is a hack to update the settings deeper in
  the core", `GUIScript.cpp:3971–3974`);
- **the core writes back the values it derived** — `Actor::UpdateActorConfig` sets `Difficulty Level`
  under Nightmare Mode (`Actor.cpp:1595`, `Difficulty::Hard`) and when Story Mode turns on (`:1605`,
  `Difficulty::Default`), both with the comment "also set it for GUIOPT";
- **`GemRB.SaveConfig` refreshes first, then dumps** (`GUIScript.cpp:4294–4298`), because a button's
  `OnMouseUp` may have written a bound variable that the core has not seen yet.

The port used to keep a second home for the difficulty — `Game.difficulty`, read back by the core's
own `getDictionaryValue` — and wrote only that, so the slider bound knob 0 of 6 under Nightmare Mode,
`SaveConfig` persisted 0, and `LUCommon.py:434–436`'s "roll HP on level-up" gate read 3 (Story Mode)
instead of the 0 the core had derived; a Story-Mode level-up therefore rolled where upstream
guarantees the maximum. r2147 writes both stores and refreshes in `SaveConfig`.
r2152 (RV58-2) moved the refresh into one engine function, `guiSaveConfig` in `boot.js`, which the
GUI-script facade and the engine's `saveConfig` seam both call: the browser host owns only the
_writer_ (browser storage) and hands it in, so `UpdateActorConfig` runs whichever writer persists.
r2147 had put it in the facade's no-host fallback only, which the live host never reached.

## A page: load, alias, flag

Each opener is a fixed three-step recipe:

```text
Window = GemRB.LoadWindow (<id>, "GUIOPT")
Window.AddAlias ("SUB_WIN", 0|1)
Window.SetFlags (WF_BORDERLESS, OP_OR)
```

`GUIOPT.py:134–136` (Video, 0), `:211–213` (Audio, 0), `:245–247` (sounds, 1), `:296–298`
(Gameplay, 0), `:345–347` (feedback, 1), `:382–384` (autopause/hotkeys, 1). IWD2's movie window is the
seventh: `LoadWindow(2, "GUIMOVIE")` + `SUB_WIN`/0 + the flag (`:425–427`). The alias is how
`GUIOPTControls.GetWindow` (`:166–168`) and `GUIOPTExtra.subWindow` find the live page; the borderless
flag is why the oracle's option pages draw no frame. The six `GUIOPT` pages were missing both in the
port (r2147); the movie page already had them.

The **quit dialog** is the one window that takes the flag and no alias: `LoadWindow(5, "GUIOPT")`,
`SetFlags(WF_BORDERLESS, OP_OR)` (`GUIOPT.py:486–487`). It is modal, never aliased `SUB_WIN`, and the
two statements are why it has no frame either.

## Controls: the buddy label, not a tooltip

`OptSlider` / `OptButton` / `OptRadio` (`GUIOPTControls.py:31–107`) pair a control with a **buddy
label** — a CHU-authored button turned into text by `SetFlags(IE_GUI_BUTTON_NO_IMAGE, OP_SET)` and
`SetState(IE_GUI_BUTTON_LOCKED)` (`OptBuddyLabel`, `:67–90`). PST alone gets `SetText(strRef)`
(`:87–88`), because its own CHU label has no text.

There is **no `SetTooltip` anywhere in `GUIOPT*.py`**: the option name is the authored label, and the
help line goes to the `OPTHELP` alias through `OnMouseEnter`/`OnMouseLeave` (`:44–46`) or the buddy
label's press. The port's four added `setTooltip` calls put a hover hint on 74 controls — a **kept
deviation** (`OPT53-5`, open), because four structural pins (`r1657`, `r1660` W10-GUISB-10) observe
_which_ row a per-game arm bound through that tooltip; removing it means re-pointing them at the
`OPTHELP` text in the same round.

`OptHelpText`/`OptBuddyLabel` also register the `OPTHELP` alias, which is why the pages read the help
area back through `GemRB.GetView("OPTHELP")` rather than through a control of their own window.

## The sliders' actions

A slider's `OnChange` is an action, and it is the only writer of anything live:

- `Tooltips` → `DisplayHelpTooltipDelay` (`GUIOPT.py:330–334`) → `GemRB.UpdateTooltipDelay` →
  `Interface::ApplyTooltipDelay` (`Interface.cpp:4259–4276`), so the delay changes without closing
  the window;
- `Mouse Scroll Speed` → `DisplayHelpMouseScrollingSpeed` (`:335–338`) →
  `GemRB.SetMouseScrollSpeed (GemRB.GetVar ("Mouse Scroll Speed"))` →
  `Interface::SetMouseScrollSpeed` (`Interface.cpp:3541–3544`, storing twice the value).
  `Interface::Main` derives the startup step once (`Interface.cpp:996–1013`); after that the store is
  the law, read by `GetMouseScrollSpeed` (`:3546–3549`). The port's row had no action at all and the
  effect came from a name-keyed branch in `setGameplayOption` writing a boot-private shadow (r2147).

## The difficulty clamp and the pages that read it

`Difficulty Level` is an index into `difficulty.2da` (0 = easiest). The gameplay page binds it to a
slider whose factor is 1, locks it under Nightmare Mode (`GUIOPT.py:310–313`), and the core maps it to
`CFGCache.gameDifficulty = value + 1` (`Actor.cpp:1609–1613`). Two places deliberately **write** it
back: Nightmare Mode (`:1595`) and Story Mode turning on (`:1605`). Because `LUCommon.py:434–436` gates
the level-up HP roll on `>= 3`, a wrong value there is a gameplay bug, not a cosmetic one.

## Feedback level, autopause and the option rows

The Gameplay page also owns the `Effect Text Level` bits (`FT_*`, `Interface.h:243–252`) and the
autopause rows, each one `1 << AUTOPAUSE` (`GameControl.h`); the feedback sub-page toggles the bits
inside the current level. Both are measured against the shipped CHU in `gui-options.test.js`.

## Persistence

`GemRB.SaveConfig` dumps the dictionary through `Interface::SaveConfig` (`Interface.cpp:2401–2418`),
which writes `vars.Get(key)` for every key it knows. The engine-resolved `defaults.ini` is byte
identical to the oracle's `unhardcoded/shared/defaults.ini` (155 keys); a key the control wrote and
the dump does not see is the classic symptom of a stale `CFGCache` (see "One value, one store").

## Deviations and known gaps

- **`OPT53-7`** (P5, open): the port aliases `GC` at boot, so the quit dialog's Save-DISABLED arm
  cannot fire; the oracle aliases it in the `QF_ENTERGAME` branch (`Interface.cpp:867`) and the dialog
  is only reachable with a game loaded, so no player state differs.
- **`OPT53-9`** (P5, open): `showOptionsDialog` focuses the Done button where `MakeDefault` only sets
  the RETURN hotkey.
- `ApplyDifficulty`, `GetOption`/`SetOption` as oracle bindings, and a "lookup key" for the option
  rows do not exist upstream; the port's fallback table is inert.

## Pins

[`docs/tests/interface/options-window.test.js`](../../../tests/interface/options-window.test.js) drives
the six openers through a recording facade — the `LoadWindow` id/pack, the `SUB_WIN` index and the
borderless flag per page — plus the quit dialog's flag-without-alias, both slider actions
(`Tooltips` → 50 × 25 = 1250 ms and 50 × 21 = 1050 ms on PST; `Mouse Scroll Speed` →
`SetMouseScrollSpeed(GetVar(...))`), the doubling store, and `UpdateActorConfig`'s two dictionary
writes. [`r2147-round54-options.test.js`](../../../../packages/engine/test/r2147-round54-options.test.js)
and [`gui-options.test.js`](../../../../packages/engine/test/gui-options.test.js) carry the same laws
against the shipped CHU. The oracle-side measurements are in
[the round-53 options audit](../../archive/audits/audit-round53-options-2026-12-16.md).
