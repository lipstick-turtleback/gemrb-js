# Fog and exploration

GemRB owns two packed bitmaps per area. The persistent explored mask and
the transient visible mask use one LSB-first bit per 32×32 world-pixel
cell. The tilemap gives twice the number of 64×64 background tiles per
axis, plus one cell in each axis unless `SMALL_FOG` is enabled. Fog
coordinates divide pixel coordinates by 32 with truncation toward zero.
A search cell uses its top-left pixel at (16x, 12y). Outside the mask,
queries return false unless their respective debug flag is set
(`TileMap.cpp:357–360`, `Map.cpp:188–195,711–725,2711–2719`,
`FogRenderer.h:44–54`, `Map.h:243–245`, `Bitmap.h:62–90`).

The origin of each ray is the actor's search-map cell. The ray table
expands the eight symmetries of a radius-30 circle into 176 endpoints.
The ith offset uses (endpoint × i + 15) / 30 with signed truncation.
Large fog adds (1,1) to each offset. Rays visit slots in reverse order,
sampling indices from 0 up to the range, capped at 30 samples. Without
LOS the action reveals every in-bounds sample. With LOS, NO_SEE marks
the current sample and stops the ray. A sidewall run and the first
sample leaving it are marked. Transparent impassable doors in outdoor,
non-city areas make all subsequent samples on that ray explored-only,
including the door sample. Exploring successfully means a sample reached
an in-bounds fog cell, including one already marked
(`GameData.cpp:1048–1112`, `GameData.h:104–106`,
`Map.cpp:3017–3084`).

The current-area timer drives fog updates. Each update clears visible bits
outside cutscenes. Actors with `IE_EXPLORE`, no `STATE_CANTSEE` bits and
a loaded avatar contribute their visual range plus the avatar circle size.
Blindness forces the visual range to two, also its normal floor. Each
eligible actor selects the first spawn within a strict 400-pixel radius.
The area updates spatial sound once if any sample reached a fog cell. It
then triggers each selected spawn once. JS uses actor traversal order for
spawn dispatch in place of C++ pointer order. Until the direct avatar
model is available, the area uses the actor circle or an injected avatar
circle lookup. The area executes [spawn points](area-spawns.md) directly.
Spatial sound uses a service hook
(`GlobalTimer.cpp:151–171`, `Map.h:47`, `Map.cpp:3086–3118,3131–3139`).

`Explore()` and `UndoExplore()` fill or clear the explored mask only.
`ExploreMapChunk()` reveals both using the second integer parameter for the
range and skips LOS checks. Visible bits last until the next ordinary
fog update. Facing during a cutscene reveals a ten-sample LOS chunk for
the PST Soego scene. `SetVisualRange()` refreshes fog immediately and
enables exploration for actors below `EA_EVILCUTOFF`
(`Actions.cpp:1800–1819,3780–3799,5406–5426`).

ARE files carry only the explored bytes. The importer copies up to the
calculated bitmap size into a zero-initialized mask. A zero-byte section
is valid, as in BG2 demo AR0601. The V1.0 writer accepts a decoded bitmap
or the current explored bytes from a map. Visible data is transient
(`AREImporter.cpp:1621–1624,1695–1697,1858–1859,2489–2490`).
