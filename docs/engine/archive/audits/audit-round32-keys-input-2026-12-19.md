# Round 32 audit — keyboard input (KEY30)

Read-only lane (no tracked file touched while it ran). Oracle `_refs_/gemrb-master/gemrb`; the port's
`@grb/sdl` event union and `EventMgr` were driven directly (there is no browser in a headless lane).
Written before the fixes landed (rule 20); the lane's probes are throwaway
(`grb-tmp/round32/keys-input/`, rule 16).

## Totals

| probe     | what it drives                                                                                     | assertion points |  matched | mismatched |
| --------- | -------------------------------------------------------------------------------------------------- | ---------------: | -------: | ---------: |
| P1        | key-event shape: 41 keys × 8 mod sets × down/up × text-input, the numlock retag, a 0x00–0xff sweep |             7488 |     7488 |          0 |
| P2        | the EventMgr hotkey table                                                                          |              331 |      329 |      **2** |
| P3        | `WindowManager`/`Window` key routing                                                               |               30 |       30 |          0 |
| P4        | text-entry routing                                                                                 |               85 |       85 |          0 |
| P5        | `GameControl` keys, `KeyMap`, GUI-control arrows                                                   |               71 |       71 |          0 |
| P6        | focus locking, `Button` hotkeys, the dialog digit monitor, Ctrl+Space                              |               41 |       37 |      **4** |
| P7        | dialog/cutscene keyboard blackout                                                                  |               14 |        6 |      **8** |
| P8        | the browser adapter's SDL key shape                                                                |              214 |      214 |          0 |
| **total** |                                                                                                    |         **8274** | **8260** |     **14** |

## Findings

| id      | pri    | port location                                          | oracle cite         | finding                                                                                                                                                                                                                                                                                                                | disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------- | ------ | ------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KEY30-1 | **P2** | `core/GUI/GameControl.js` (no `canLockFocus` override) | `GameControl.h:138` | `GameControl::CanLockFocus()` is `return true` **unconditionally**; the port inherited `View`'s `!(flags & (IgnoreEvents                                                                                                                                                                                               | Disabled))`, and entering a dialog or a cutscene *sets* `IgnoreEvents` (`GameControl.cpp:2706,2786`) — so the world view dropped the focus in exactly the moments it must keep it. With `keyView`null and no`gameWin` event proxy (`Interface.cpp:878–882`) `DispatchKey`reached neither`GameControl::OnKeyPress`nor the hotkeys: **Space stopped pausing,`=`/digits stopped selecting, and ESC fell through to `Window::OnKeyPress`'s arm that hides the game window** (`OrderBack refused … asked for 0` in the log). | **fixed** — one-line override; pinned |
| KEY30-2 | P3     | `core/GUI/TextArea.js` `SpanSelector`                  | `TextArea.h:111`    | `SpanSelector::CanLockFocus()` is `false`. Inheriting `ContentContainer`'s answer let a click on the dialog option **margin** move the focus to the selector, and the next typed character went nowhere (`edit.queryText()` stayed `""`): a TextInput is dispatched to `keyView`, and the selector has no text target. | **fixed** — override; pinned                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| KEY30-3 | P4     | `core/GUI/EventMgr.js` `repeatCount`                   | `EventMgr.cpp:190`  | `static unsigned char repeatCount` wraps at 255; the port grew it without bound, so a long-held key re-fired the hotkey chain in the oracle every 256 presses and never in the port (measured 1 vs 2 toggles over 257 presses of Ctrl+F).                                                                              | **fixed** — `(n + 1) & 0xff` on the increment; pinned                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Premises the lane had to disprove first

`Interface::KeyPressed`, `Interface::SetEventManager`, `WindowManager::OnSpecialKeyPress`,
`EventMgr::RegisterKeyPressCallback` and `GUIScript::RegisterEventHandler`/`UnregisterEventHandler` **do
not exist in this GemRB master**. The live laws are `RegisterHotKeyCallback`/`UnRegisterHotKeyCallback`,
`WindowManager::HotKey`, `Interface.cpp:665–671` and the `OnKeyPress` virtuals — all measured here.
Also disproven: `ScrollView`'s own `CanLockFocus` (it is the nested `ContentView`'s), and a `Button`
bound to Ctrl+F (upstream's `WindowManager` hotkey consumes it first, in both trees).

## Verified clean, measured rather than assumed

The whole `SDL_Event` key shape through `@grb/sdl` (41 keys × 8 mod sets × down/up × text-input, the
numlock retag, the 0x00–0xff sweep, 7 488 points); `Window::DispatchKey`/`WindowManager` routing and
focus movement (30); text-entry routing including the TextArea/TextEdit split (85); `GameControl`'s
`KeyMap`, pause and the GUI-control arrows (71); the browser adapter's key shape (214).

## What the lane could not measure

A live game in a browser (P7 is headless end-to-end — the live `GetFocusWindow` choice is argued, not
observed); `ContentView` directly (not exported); real key-repeat rates for KEY30-3; `TextContainer`'s
UP/DOWN caret movement (needs laid-out glyph regions); font-dependent selector geometry; IME and
dead-key behaviour.
