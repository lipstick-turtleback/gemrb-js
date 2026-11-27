# Live-test area map (owner directive, 2026-11-25)

Which SoA area to boot for a live `apps/game` check (`?game=/game&debug=1&area=<AREA>`).
Chosen because each area exercises exactly one UI/gameplay state without the others
getting in the way.

| Area     | Use for                                                                                                         | Why                                                                                                                                                                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AR0601` | **Inventory, Journal, Records, spells, character/window pages, hotkeys, party AI, action bar**                  | No opening dialogue. `DialogHandler::BeginDialog` disables the `NOT_DLG` views (DialogHandler.cpp:112,166; Interface.cpp:1849–1853), so in a dialogue area the left menu buttons are disabled and their hotkeys die (`Button::HandleHotKey` needs `IsReceivingEvents` — Button.cpp:713–722, View.cpp:153–159). Pages only open cleanly here. |
| `AR0604` | **Dialogue** — message pane, reply/continue button, greying of side columns during a conversation, `MsgWin` law | The area starts with the authored opening conversation; dialogue state is exactly what is under test. UI pages are expected to be blocked here — that is the law, not a bug.                                                                                                                                                                 |
| `AR0602` | **Cutscene scripting** only                                                                                     | Cutscene/cut-mode behaviour (`setCutSceneMode`, HIDE_CUT views); nothing else should be checked here since the cutscene suppresses the normal HUD.                                                                                                                                                                                           |

Rule of thumb: if a live probe presses page hotkeys (`i`, `j`, `m`, `r`) or clicks menu
controls and nothing happens, the probe is running in a dialogue area — move it to
`AR0601` before suspecting the hotkey chain.
