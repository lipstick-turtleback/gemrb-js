# Pending CHU and performance fixes against GemRB

Source review of the working-tree changes based on `ea42cd49`. Upstream paths below are relative to the local GemRB checkout's `gemrb/` directory. The BG2:EE CHU census and the memory follow-up are covered in the [CHU audit](audit-chu-bg2ee-2026-12-02.md) and [performance audit](audit-chu-performance-follow-up-2026-12-02.md).

## Confirmed gameplay differences

| Area | JavaScript path | GemRB source and observed difference |
| --- | --- | --- |
| Slider initialization | `GUIScripts/GUIOPTControls.js`, `optSlider` | `GUIScripts/GUIOPTControls.py:31–49` delegates to `plugins/GUIScript/GUIScript.cpp:1854–1885`. The binding writes the quantized value back, e.g. 13 becomes 10 at factor 5. The helper restored 13 and additionally capped the knob at one step below the maximum accepted in `core/GUI/Slider.cpp:84–90`. |
| Live audio options | `GUIScripts/GUIOPT.js`, `openAudioOptions` | `GUIScripts/GUIOPT.py:208–238` applies the ambient/music changes to the active playback handles. The port updated the dictionary and help text while leaving active playback untouched. |
| Pregame motion | `apps/game/chargen-screen.js`, `mouse` | `core/GUI/EventMgr.cpp:387–402` sets the event's scalar deltas to previous position minus current position. Pregame used a nested object that normal GUI consumers such as `ScrollView` ignore. The earlier wheel change already uses scalar fields. |
| Movie repeat flag | `boot.js`, `playGameMovie` | `plugins/GUIScript/GUIScript.cpp:4208–4222` returns the dictionary's seen value when the caller passes zero or leaves the flag unspecified, and plays when forced. The new engine-backed facade replayed in both cases. |
| Movie seen state | `apps/game/main.js`, `saveGameplayConfig` | `core/Interface.cpp:2244–2248` sets the movie resref to 1 and saves it to configuration. The browser's options key stored an allowlist that excludes movie resrefs, so the information disappeared on reboot. |
| Voice preview | `boot.js`, GUI script sound seam | `GUIScripts/bg2/GUICG19.py:58–74` uses `CHARACT0`. The binding in `plugins/GUIScript/GUIScript.cpp:3738–3778` uses the screen-action preset and ordinary playback for a non-null resource at the origin. The pending fix sent it through the dialog preset and interrupting speech playback. |
| Movie formats and subtitles | `packages/platform-web/src/video.js`, `createWebMovieFactory` | `core/Interface.cpp:2107–2209` resolves a movie plugin and supplies timed text to the player. The browser adapter uses WebM and lacks the player's subtitle interface. |
| HUD initialization | `apps/game/gui-window.js`, `loadHudWindows` and `attachHudWindows` | Window creation order matches `GUIScripts/MessageWindow.py:26–63`. GemRB configures each pane during that call. The host splits some control binding across HUD construction and attachment. |
| Stance overrides | `core/Avatars.js`, `mergeStanceOverrides` | `core/CharAnimations.cpp:158–179` and `includes/globals.h:194–215` apply the same unsigned base-zero parse to all three fields. The unrelated pending fix repairs ordinary invalid IDs, but still decodes leading-zero values as decimal and rejects invalid stance columns that the native parser maps to zero. |
| Later-game option help | `GUIScripts/GUIOPTControls.js`, `bindHelp` | The PST/IWD2 option branches use mouse-enter/leave for help in `GUIScripts/GUIOPTControls.py:90–95,159–171`. This remains a later-game coverage gap. |

## Matching behavior

- BG2:EE start options remove control 15 through the script view API (`GUIScripts/bg2/StartOpt.py:33–61`). Video Done and Cancel both save the current values (`GUIScripts/GUIOPT.py:127–141)).
- The CHU factory creates windows through the manager and registers the pack/id (`core/GUI/GUIFactory.cpp:14–23`). Buttons remain scriptable when their art is missing, and TextEdit caret lookup keeps the same argument order (`plugins/CHUImporter/CHUImporter.cpp:41–44,84–93,242–251`).
- The HUD loads panes 12, 3, 0, and 1 in the authored order, with the message pane above the actions pane. Label lookup is synchronous during control construction (`GUIScripts/MessageWindow.py:26–63`, `plugins/CHUImporter/CHUImporter.cpp:299–308`).
- The concurrent shadow-palette fix copies the palette (`core/CharAnimations.cpp:1211`). The door changes match the spatial/Actions audio and remove a callback absent from upstream (`core/Scriptable/Door.cpp:65–101,108–118,144–161`). The IWD and PST opcode diffs each add a blank line.

## Intentional safeguards and platform adaptations

- CHU guards validate spans and record lengths that the C++ importer does not check (`plugins/CHUImporter/CHUImporter.cpp:376–438`). The documented 36-byte WORLD record exception remains specific to those resources. Script references are scoped to a manager so multiple host sessions can coexist, whereas GemRB holds a process-wide registry (`core/ScriptEngine.cpp:13–37`).
- Portrait navigation bounds the scan to one full cycle when no entry matches (`GUIScripts/GUIPortraitCommon.py:213–233`). Text-layout guards terminate repeated empty fragments outside the narrower native leading-empty case (`core/GUI/TextSystem/TextContainer.cpp:190–202`).
- Offscreen drawing pops only when this draw pushed a buffer, including the case where a lazily allocated offscreen buffer is the only one on the stack. The native draw method always calls PopDrawingBuffer, and the native video driver preserves the final target (`core/GUI/Window.cpp:150–156`, `core/GUI/View.cpp:237–254`, `core/Video/Video.cpp:106–114`).
- Browser teardown, asynchronous media, fixed-canvas letterboxing, and single-pass scaled world compositing adapt the host lifecycle. Bounded log snapshots, Node process-tree caps and watchdogs address JavaScript object retention and tooling resource limits.
