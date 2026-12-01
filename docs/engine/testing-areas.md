# Live-test area map (owner directive, 2026-11-25)

**The catalogue moved to [`test-zones.md`](test-zones.md)** — that file is the
authoritative list of which zone to boot for which kind of test (dialogue, trading,
highlighting interactive objects, doors/traps, combat density, day/night, cutscenes), with
the measured door/chest/trap/actor census behind each row and the boot parameters.

This page stays as the entry point for older links; keep new rows in `test-zones.md` only.

## The three zones the UI work leans on

| Area     | Use for                                                                                                         | Why                                                                                                                                                                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AR0706` | **Dialogue, trading, highlighting of interactive objects** (owner directive)                                    | Shop interior: 5 stocked chests, 2 merchant CREs with dialog resrefs (`SHOP05`, `SHOP02`), 1 info point, no doors, not a cutscene.                                                                                                                                                                                                           |
| `AR0601` | **Inventory, Journal, Records, spells, character/window pages, hotkeys, party AI, action bar**                  | No opening dialogue. `DialogHandler::BeginDialog` disables the `NOT_DLG` views (DialogHandler.cpp:112,166; Interface.cpp:1849–1853), so in a dialogue area the left menu buttons are disabled and their hotkeys die (`Button::HandleHotKey` needs `IsReceivingEvents` — Button.cpp:713–722, View.cpp:153–159). Pages only open cleanly here. |
| `AR0604` | **Dialogue** — message pane, reply/continue button, greying of side columns during a conversation, `MsgWin` law | The area starts with the authored opening conversation; dialogue state is exactly what is under test. UI pages are expected to be blocked here — that is the law, not a bug.                                                                                                                                                                 |
| `AR0602` | **Cutscene scripting** only                                                                                     | Cutscene/cut-mode behaviour (`setCutSceneMode`, HIDE_CUT views); nothing else should be checked here since the cutscene suppresses the normal HUD.                                                                                                                                                                                           |

Rule of thumb: if a live probe presses page hotkeys (`i`, `j`, `m`, `r`) or clicks menu
controls and nothing happens, the probe is running in a dialogue area — move it to
`AR0601` before suspecting the hotkey chain.
