# Door art in the retired web host (round 73)

Moved verbatim from [doors](../mechanics/world/doors.md) §11 on 2026-12-13
(AGENTS.md rule 25). It describes how the old `apps/web` host composited door
art over a baked floor and drew colored debug outlines. The engine swaps the
tile's `tileIndex` in place, as upstream does (`Door.toggleTiles`).

**Port**: `composeAreaView` exposes `doorArt: [{ name, closed,
cells: [{x, y, secondary}] }]` (`packages/core/src/world/area.js`) — cells
are exactly the ToggleTiles loop's list (`readDoor` tiles → overlay-0
`readTileCell`), `secondary` rasterized from the floor TIS. Empirical art
layout on BG2 (pinned by the AR0602/DOOR01 tile pair, tile (54,19)): for
the common `DoorClosed = 1` doors the **anim[0] primary is the open
doorway** (what the baked floor shows) and the **anim[1] secondary is the
closed door** — ToggleTiles paints tileIndex 1 over the floor while the
door is closed, exactly mirroring GemRB, which bakes its area background
from the same anim[0] run and blits anim[tileIndex] frames on top. The web
host blits the secondary bitmap over a cell iff `isDoorOpen() !== closed`
(`drawDoors`, `apps/web/main.js`) — pixel-identical to GemRB's in-place
`tileIndex` swap. Deviation:
we composite over the baked primary instead of swapping tiles inside a live
tile store (no per-frame re-bake cost; same output). The door/chest color
law for the **debug outlines** (`#ents` + `#hl-doors`/`#hl-chests`): open =
green `#40ff80`, openable-closed = orange `#ffb000`, locked/unopenable =
red `#ff3030` (door `DOOR_LOCKED 2` `Door.h:19`; container `CONT_LOCKED`
bit 0 — see `mechanics/world/containers.md`). GemRB itself draws no colored door
outlines — its interactable feedback is the tooltip/cursor path
(§11/`interaction.js`) — so this is a stated host convenience, debug-gated
by rule 5.
