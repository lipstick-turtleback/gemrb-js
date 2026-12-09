- **r2244: `core->`/`gamedata` reads go to the Interface stores, not invented service names.**
  Game.addNPC and GSUtils' travel guard read `services.saveAsOriginal`; Actor read
  `services.getDictionary`, `getStringReference` and `gamePath`; Scriptable read
  `services.setCircleSize`; Map passed `services.getPalette` to its area animations. None were
  ever set. They now use `getConfig()`, `getDictionary()`, `getDisplayMessage()`,
  `this.setCircleSize()` and the map's `gameData.getPalette`, as upstream reads
  `core->config`, `core->GetDictionary()`, `DisplayMessage`, the actor itself and `gamedata`
  (CHU-97/98). The sound-only `getStringBlock`/`getResDataINI` seams stay open (deferred sound).

- **2026-12-09 · r2245: complete the movement collision traces (MV-1/2).**
  Keep the clamped collision lookahead beside the blocked-actor branch so the
  trace uses the probe limit that actually ran. The debug flag also gates the
  wall radius sample and the post-backoff bump checks. The new pins cover
  the requested-range boundary, action retention on near-goal abandon,
  action release at a wall and the absence of radius probes with tracing off
  (`Movable.cpp:421–527`, `PathFinder.h:33–39`).
  Bump-back now reports abandonment only when it clears the path, with a
  regression pin on both sides of the destination cutoff (`Movable.cpp:297–306`).
- **2026-12-09 · r2245: repair the classic demo verification gate (CDG-1–3).**
  The demo round trip looks up each area's cache file using the configured
  CachePath. The shop test confirms the edited quantity through Done, matching
  `GUISTORE.py:1329–1334,1361–1364`. Classic and Enhanced Edition run the shared
  two-boot save scenario in separate workers so the existing per-process RSS
  ceiling applies to each edition.
