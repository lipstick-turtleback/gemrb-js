# CHU rendering and web session performance follow-up

December 2, 2026 · 11:08 UTC.

| Finding     | Evidence                                                                                                                                 | Impact                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PERF-CHU-01 | `apps/game/main.js` boot mouse, wheel and highlight listeners. `apps/game/lab.js` mounts listeners and appends option entries.           | Booting another installation left old listeners attached. On the non-SDL path, stale handlers could continue dispatching window events and retain the previous engine. Lab handlers and choices accumulated on every mount.                             |
| PERF-CHU-02 | `apps/game/main.js` drawWorld and teardown. `core/Video/Video.cpp:99–114`, `plugins/SDLVideo/SDL20Video.cpp:295–313`.                    | World raster and the scene containing its scaled copy were both in the presentation stack. Every frame submitted an extra world-sized composite. The driver also retained both scene buffers after a reboot because teardown released only GUI buffers. |
| PERF-CHU-03 | `apps/game/gui-window.js` loadHudWindows. `plugins/CHUImporter/CHUImporter.cpp:299–308`, `GUIScripts/MessageWindow.py:22–63`.            | A prefetch scans and reads labels before the synchronous importer reads those same strrefs. The await also allows overlapping calls from the same boot to bind the same HUD twice.                                                                      |
| PERF-CHU-04 | `core/GUI/Window.js` drawWithoutComposition. `core/GUI/View.cpp:237–254`, `core/GUI/Window.cpp:150–156`, `core/Video/Video.cpp:106–114`. | An invisible or clipped window can return before pushing a drawing buffer. The unconditional pop then removes somebody else's target. When an offscreen draw pushes the only target, the ordinary pop leaves it on the presentation stack.              |
| PERF-CHU-05 | `apps/game/main.js` sizeCanvas and viewport observer. See the fixed game mode in [decisions](../../decisions.md) r1102.                  | CSS viewport changes also reset the fixed-size drawing surface and replayed the CHU window placement. Browser canvas backing stores are reset when either intrinsic dimension is assigned, even if its value is unchanged.                              |

## Changes and verification

- Session-owned mouse, wheel, highlight, and Lab handlers now use the boot's abort signal. Lab replaces its option lists on mount and ignores an async action that completes after cancellation.
- The world buffer now works as scratch storage. The host composites it into the scene and submits only the scene, CHU windows, and HUD to the presenter. Teardown destroys both host-owned render buffers.
- HUD creation now resolves authored label strings through the importer's existing synchronous lookup. A concurrent call sees the initialized HUD on the same manager.
- A window only removes the target it pushed. Its private offscreen pass may empty the drawing stack while ordinary presentation still preserves its last target. A failed buffer allocation leaves the layer below and its clip intact.
- Viewport fitting updates CSS dimensions and keeps the 1024×768 mode for campaign menus and the game. It no longer resets the backing surface or replays CHU positioning on every observer callback.

The focused suite passed 85 tests at 332.47 MiB peak process-tree RSS. These tests cover the behavior of the draw stack, overlapping HUD initialization, Lab remount, and CSS letterboxing. Frame time and long-session memory were not measured in a browser.

The guarded default suite passed **5,688 tests**, with 214 skipped and a peak of **1.45 GiB**. The guarded web build passed at **446.42 MiB** peak.
