# Pointer tracking audit — 2026-12-11

Compared the input path from `EventMgr` to `WindowManager` with GemRB.

- **PTR-1.** `EventMgr.cpp:279–282,308–323` updates the shared pointer position
  before dispatching to the manager, including during drags and on release.
  `WindowManager.cpp:230–235,478–496` reads that position when it refreshes hover
  after a reorder and when it draws the cursor. The port reads its own position
  instead. It updates that copy only after the early returns for captured motion
  and release, so the engine-drawn cursor can stick at the press point and a
  reorder can hit-test the old position.
- **PTR-2.** `WindowManager.cpp:430–436` dispatches a controller release to the
  visible, enabled tracking window before clearing `trackingWin`. The port
  clears it first. Release callbacks therefore observe different state from
  mouse releases, whose dispatch order already matches `WindowManager.cpp:408–417`.

Verified clean: screen targeting falls back to the game window when no CHU
window is hit, modal targeting is exclusive, and controller buttons hit-test
with the shared cursor position (`WindowManager.cpp:351–397`).
