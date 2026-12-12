# Scripted approach and escape review · 2026-12-09

This pass checked the fallback when an NPC escapes without an authored travel
region, and the final refusal of a scripted approach.

| ID    | Port location                                                            | Finding                                                                                                                                                                                                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESC-1 | `Region.js` `intercept`, called by `ActionLinks.js` `findEscapePosition` | `Region.cpp:179–212` computes the slope and intersection in `float_t`, then converts to integer. The port keeps binary64 intermediates. From (84,48) in a 640×480 viewport rooted at (0,0), GemRB's float calculation hits (24,0) and the port hits (25,0). This also changes the position of offscreen HUD arrows (`GameControl.cpp:302–316`). |
| ESC-2 | `GSUtils.js` `moveNearerToPoint`                                         | `GSUtils.cpp:1669–1679` reports ACTION ABANDON through the pathfinder debug channel immediately before releasing a stalled approach. The port releases it silently. Requests with `MNT.NoRelease` return before the diagnostic in both engines.                                                                                                 |

Verified against the oracle: nearest travel regions snap to their
`InfoPoint.Pos` (`TileMap.cpp:337–354`), and the viewport fallback only runs
for an actor inside the viewport when no such region is found
(`Actions.cpp:6214–6231`). The legacy escape notes in the interpreter spec
also predate the current queued action and NearEdge implementations.

The compiled oracle gives (24,0) for the escape example with or without
floating-point contraction. At (40,37), the side hit is (0,8) when multiply
and add round separately and (0,7) with the Mac ARM compiler's fused
instruction. The port pins separate float32 operations for a consistent
result across Node and other hosts.
