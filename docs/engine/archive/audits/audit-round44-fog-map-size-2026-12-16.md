# Round 44 — the fog masks are sized from a guess, not from the WED (FOG21-F2)

**Verdict: confirmed, fixed.** `Map::FogMapSize` is derived from the tile map's cell counts
(`Map.cpp:711–717`), and those counts are the WED overlays' `max(w)`/`max(h)`
(`TileMap.cpp:125–132`) — but the port hands `AreaMap` an **empty** `TileMap` and only fills
it after the map is built (`changeMapTerrain`), so the constructor's fallback
(searchmap ÷ 32) decides the mask size. Measured on the retail install: **8 of 18 shipped
areas get one fog row too many** (and one column in none), which puts `exploreTile` out of
bounds where the oracle refuses it and makes the explored mask 155 cells (and 19 packed
bytes) larger than the oracle's on AR0602. Fixed by seeding the TileMap's cell counts from
the area's **day WED** before `AreaMap` is constructed — the order `AREImporter::GetMap`
uses (`AREImporter.cpp:1443`).

## Totals

| probe                                                                            | points | matched | mismatched |
| -------------------------------------------------------------------------------- | -----: | ------: | ---------: |
| `grb-tmp/round44/fog/probe.mjs` — 18 shipped areas (w, h) vs `WED cells × 2 + 1` |     36 |      28 |          8 |
| AR0602 `exploreTile(FogPoint(5, 113))`                                           |      1 |       0 |          1 |
| AR0602 explored-mask cell count                                                  |      1 |       0 |          1 |
| **before the fix**                                                               | **38** |  **28** |     **10** |
| after the fix (same probe)                                                       |     38 |      38 |          0 |

## The law (oracle)

- `Map::FogMapSize` (`core/Map.cpp:711–717`):

  ```cpp
  constexpr int CELL_RATIO = 2;
  const int largefog = gamedata->Visibility.Get()->LargeFog;
  return Size(TMap->XCellCount * CELL_RATIO + largefog,
              TMap->YCellCount * CELL_RATIO + largefog);
  ```

  `LargeFog` is on unless the game sets `GFFlags::SMALL_FOG`; BG2:EE does not, so both
  extents get the `+1`.

- The counts are the WED's (`core/TileMap.cpp:125–132`, `TileMap::AddOverlay`):
  `XCellCount = max(XCellCount, overlay->size.w)`, likewise for `h`. `AddRainOverlay`
  (`:134–139`) repeats it; `ClearOverlays` (`:25–29`) clears the arrays and **keeps** the
  counts, so they are a running max.

- The order is what matters: `AREImporter::GetMap` (`plugins/AREImporter/AREImporter.cpp:1443`)
  opens the **day** WED (`WEDResRef`, not the `N` variant) and builds the `TileMap` first,
  then `new Map(tm, MakeTileProps(...), sm)` (`:1461–1467`) — so the mask is right at
  construction time. `ChangeMap` (`:370–431`) only re-adds overlays afterwards.

## The measurement

`grb-tmp/round44/fog/probe.mjs` boots the retail install, walks 18 shipped areas, parses
each area's WED, computes `max(overlay.size.w/h) * 2 + 1` and compares it with the live
map's `exploredBitmap.size`.

| area                                                                           | WED cells | oracle mask | port mask (before) |                                                |
| ------------------------------------------------------------------------------ | --------- | ----------- | ------------------ | ---------------------------------------------- |
| AR0602                                                                         | 77×56     | 155×113     | 155×114            | drift                                          |
| AR0800                                                                         | 45×34     | 91×69       | 91×70              | drift                                          |
| AR1100                                                                         | 79×56     | 159×113     | 159×114            | drift                                          |
| AR1600                                                                         | 56×47     | 113×95      | 113×96             | drift                                          |
| AR2000                                                                         | 65×55     | 131×111     | 131×112            | drift                                          |
| AR2400                                                                         | 73×44     | 147×89      | 147×90             | drift                                          |
| AR2600                                                                         | 80×55     | 161×111     | 161×112            | drift                                          |
| AR4500                                                                         | 61×53     | 123×107     | 123×108            | drift                                          |
| AR0020, AR0041, AR0300, AR0400, AR0500, AR0700, AR0900, AR1000, AR1300, AR5500 | —         | —           | —                  | match (their searchmap guess happens to agree) |
| AR0051                                                                         | no WED    | —           | —                  | skipped                                        |

Never a width drift: the searchmap guess is `ceil(w * 64 / 32)` and the oracle's is
`XCellCount * 2 + 1`, which agree whenever the searchmap's own width is already cell-aligned;
the height guess loses the `+1`/rounding the same way only on some areas — which is why the
bug hides on most maps and shows on eight.

Consequence on AR0602: the mask is **17670 cells (2209 B packed)** where the oracle's is
**17515 cells (2190 B)**; `exploreTile(FogPoint(5, 113))` returns **true** (the row exists
and is writable) where the oracle's mask has no row 113 and `Bitmap::GetAt` reports out of
bounds as unexplored (`Map.cpp:718–725`, "out of bounds is always foggy"). The saved
`ExploredBitmap` therefore carries one extra row of fog, and the map believes the last row
of the world exists.

## The fix

`TileMap`'s counts are the max over the WED's overlays, so they are known from the WED
header alone — no TIS or tile work is needed to seed them:

- `plugins/WEDImporter/WEDImporter.js` gains `overlayCellCounts(wed)` (the
  `TileMap.cpp:125–132` max, one home for the law).
- `boot.js`'s `loadMapResource` reads the area's **day** WED (`record.header.wedResRef ||
name`, exactly `AREImporter.cpp:1441`) and constructs
  `new TileMap({ services, XCellCount, YCellCount })`, mirroring
  `tmm->GetTileMap(nullptr)` before `new Map(...)`. `preloadWed` keeps its own night-WED
  choice for the door table; the fog size must come from the day WED as upstream does.
- `changeMapTerrain` still does `clearOverlays()` + `getTileMap(...)`, which re-runs the same
  max on the same numbers (`TileMap.cpp:25–29` keeps the counts), so a day/night change
  cannot shrink the mask — as upstream.

No fog arithmetic is touched (the round-21 row's own instruction: "do not patch the fog
arithmetic").

## Pinned by

`packages/engine/test/r2138-round44-fog-map-size.test.js` — the synthetic law
(`overlayCellCounts` = max over overlays; `FogMapSize` = 2× cells + 1 with large fog and
2× cells without) plus an EE test that re-measures the 18 areas and asserts every live mask
equals `WED cells × 2 + 1`, that AR0602's mask is 155×113 with row 113 out of bounds, and
that a night WED cannot shrink the counts.

## Could not measure

Rendered fog pixels (the probe stops at `Bitmap` extents; no `Video`/`WindowManager` here).
The saved `ExploredBitmap` section length was not compared against a retail save — `_blobs_`
ships no `*.sav`, and the save a bare `eng.saveGame()` writes stores the mask it was given,
so the claim is "the mask is 155 cells wider than the oracle's", not "a retail save differs
by N bytes". IWD2/PST masks follow the same law but were not booted (no such data here); the
`SMALL_FOG` arm is pinned synthetically only.
