# Viewport input audit — 2026-12-11

Compared the GameControl point conversion and the mouse equivalents of touch
and controller buttons with the GemRB event chain.

- **VIN-1.** At 100% zoom, GameControl delegates screen-to-view coordinates to
  View (`GameControl.cpp:2916–2927`, `View.cpp:348–356`). The port treats
  the screen point as already local. When the game window has an origin,
  movement, selection and targeting use a point offset by that origin.
  Edge scrolling also skips the unscaled View conversion
  (`GameControl.cpp:1682–1704`).
- **VIN-2.** View passes the original screen point through touch down, up
  and gesture, and through controller-to-mouse translation
  (`View.cpp:773–809,814–833,846–851,875–880`,
  `EventMgr.cpp:60–73,90–113`). The port rewrites the point to view space
  before GameControl sees it. Its one-finger mouse translation also drops
  the touch event's modifiers, so a Shift-tap queues a replacement move
  instead of adding a waypoint (`GameControl.cpp:2340–2346`).

Verified clean: window drag distance truncates the Euclidean result and
starts outside the 10-pixel radius (`Window.cpp:372–382`,
`EventMgr.h:250`, `Geometry.h:22–37`).
