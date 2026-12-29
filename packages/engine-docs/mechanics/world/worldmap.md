# World map — WMP records, reveal state and the travel path

[Executable tests](../../test/world/worldmap.records.test.js) · [Chance and travel pin](../../test/world/worldmap.chance.test.js) · [Specification](../index.md) · [Exploration](exploration.md) · [Area lookup](area-lookup.md) · [Local travel](area-placement.md) · [Save files](../persistence/save-files.md)

This page owns the overland map: the WMP container, the area-entry and link records, the
priority/first-visit law, where the visited bits live, and how a travel action or the GUI turns
a click into an area change. Before this page existed the law was spread across [exploration](exploration.md),
[area activation](area-activation.md), [area placement](area-placement.md) and the GUI pages, and
none of them owned it (rule 25). Everything here is re-derived from `core/WorldMap.cpp`,
`plugins/WMPImporter/WMPImporter.cpp` and `core/WorldMap.h`, and the shipped counts are measured
on `_blobs_/Baldur's Gate II Enhanced Edition` and the classic demo, not quoted.

## Contract

- A game ships **one** `WORLDMAP.WMP` (PST ships two, see the two-header limb). Every area on
  the overland map is an **area entry**; every edge between them is a **link record** in one
  global table, and each area points into that table with a `(index, count)` pair **per compass
  direction** (`WMPImporter.cpp:160–163`).
- An area entry carries a **status dword** — visible / adjacent / accessible / visited — that is
  the party's progress, not a shipped property: the file's value is the _starting_ state
  (`WMPImporter.cpp:146–150`), and saving writes the live value back
  (`WMPImporter.cpp:276–277`, `GetAreaStatus(true)`).
- Travel is a graph walk over link records: each traversed link adds
  `DistanceScale × 4` to the accumulated distance and carries an encounter chance
  (`WorldMap.cpp:301–310`).
- The GUI reads the same records for position, icon frame and reachability; it decides nothing
  the engine does not expose.

## 1. The container and the map header (`WMPImporter.cpp:32–62`, `:81–137`)

```
0x00  8   "WMAPV1.0"
0x08  4   WorldMapsCount1    0x0C 4 WorldMapsOffset1
map record, 184 bytes, at WorldMapsOffset1 + index × 184:
  8  MapResRef (MOS)      4 Width      4 Height    4 MapNumber
  4  AreaName (strref)    4 unknown1   4 unknown2
  4  AreaEntriesCount     4 AreaEntriesOffset
  4  AreaLinksOffset      4 AreaLinksCount
  8  MapIconResRef        4 Flags      124 endGarbage (kept verbatim, written back)
```

The two "headers" are **two files**, not two words: `Open(stream1, stream2)` reads the same
`count`/`offset` pair from each (`WMPImporter.cpp:32–58`) and concatenates the map arrays
(`:64–78`). `Interface.h:373` holds the names — `WorldMapName[2] = { "WORLDMAP", "" }`, the
second filled in by the game (PST's second map); `WMPImporter.cpp:86–90` is where the importer
decides which of the two offsets a given stream's map index is measured from, and it is an
`index && str == str2` guard, so the second stream's map 0 is read at the _first_ stream's
offset. The port reproduces that (`WMPImporter.js:57–62`).

BG2:EE's `WORLDMAP.WMP` is **291,920 bytes, one map, 32 area entries, 1,315 link records**
(the header's two trailing words, `unknown1`/`unknown2` at `WorldMap.h:115–116`, are both 7
here; the header does not name them further, the importer only carries them through
(`WMPImporter.cpp:98–99`, written back at `:345`), and no oracle caller reads either word —
positive control: the neighbouring `MapNumber` _is_ read, at `:96`). The classic demo's is
**36,896 bytes, 26 area entries, 141 links**. Both measured 2026-12-14 and pinned.

## 2. The area entry — 240 bytes (`WMPImporter.cpp:139–167`)

```
0x00  8  AreaName (the ARE it points at)   0x08  8  AreaResRef (its own name)
0x10 32  ScriptName (variable)             0x30  4  status dword -> SetAreaStatus(SET)
0x34  4  IconSeq                           0x38  4  x        0x3C  4  y
0x40  4  LocCaptionName (strref)           0x44  4  LocTooltipName
0x48  8  LoadScreenResRef
0x50 4×8 the four direction pairs: NORTH 0, WEST 1, SOUTH 2, EAST 3
       (each `AreaLinksIndex` then `AreaLinksCount`, dwords)  -> 0x70
0x70 128 endGarbage                        -> 0xF0
```

**240 is the stride**, not 0x70 + "some" padding: the reader consumes 112 bytes of fields and
skips 128 (`WMPImporter.cpp:164`), and the writer's size calculation is
`map->GetEntryCount() * 240` (`WMPImporter.cpp:211`), matched by the port's
`WMPImporter.js:242`. The reader's own field walk agrees: 112 bytes of fields plus the 128-byte
tail is 240. A stride read as 280 would shift every entry after the first and corrupt a save.

The four direction slots are `WMPDirection` (`WorldMap.h:27–34`: NORTH 0, WEST 1, SOUTH 2,
EAST 3, NONE `0xff`). Which compass slot a link sits in is the _origin-side_ direction and is
not stored in the link; the link's own `DirectionFlags` is a different value — the arrival
direction on the destination map (`WorldMap.h:97`, "where will the player appear on dest.
area"), which the map window passes on as the travel dict's `Direction` (`GUIScript.cpp:2878`).

**Measured, BG2:EE:** `OH5100` carries **19 destinations in each of the four directions**
(76 links). The per-direction `(index, count)` pairs are **not** in compass order — NORTH 975,
WEST 1032, SOUTH 1013, EAST 994 — so each direction's segment must be read from its own pair;
they tile 975–1051 in the order NORTH, EAST, SOUTH, WEST. Destinations: `OH6200`, `OH6100`,
`OH6000` at `DistanceScale` 6, `OH5300` at 3, and fifteen `AR*` areas (`AR2000`, `AR1304`,
`AR1404`, `AR0020`, `AR1200`, `AR1300`, `AR1400`, `AR1100`, `AR1000`, `AR0900`, `AR0800`,
`AR0500`, `AR0300`, `AR0400`, `AR0700`) at 4.

**Encounters are shipped, and the chance has a second meaning.** 1,259 of the 1,315 links carry
`EncounterChance 0`; the other 56 belong to seven areas (`AR0020` 14, `AR2500` 16, `AR0400` 10,
`AR1404` 8, `AR0300` 3, `AR0800` 3, `AR0500` 2), with values 5, 10, 25, 50, 67 and the ≥100
group (100 ×4, 101 ×19, 102 ×8, 103 ×6, 104 ×4, 115 ×1). **A chance of 100 or more is not a
percentage.** The roll is `EncounterChance > RAND(0, 99)` on the route's links, first hop first,
and the first link that beats the roll is the ambush (`WorldMap.cpp:361–396`, roll at `:389`);
any stored value of 100 or more therefore wins every roll (100 > 99), so 100 and 101 both mean
"always ambush" while they last. The subtraction is not part of the roll: the map window applies
`if (wal->EncounterChance >= 100) wal->EncounterChance -= 100` _after_ a successful roll
(`GUIScript.cpp:2894–2896`, reached only for the link the roll returned, `:2872`), which spends
the forced encounter — 100 becomes 0 ("never again"), 101 becomes 1, 115 becomes 15 — and the
remainder is then an ordinary percentage, below the subtraction: a 101 link ambushes once and
then 1 % of the time, and nothing spends the remainder a second time (the branch needs
`>= 100`). The importer writes the mutated value back
(`WMPImporter.cpp:260`), so the spend survives a save. The port keeps that order:
`core/WorldMap.js`'s `getEncounterLink` rolls, `core/GUI/WorldMapControl.js:191` subtracts.
Pinned by [`worldmap.chance.test.js`](../../test/world/worldmap.chance.test.js).

**Leaving an ambush (REF096-3).** The temporary midpoint always has the original
onward link, including on one-way routes such as BG1 AR4800 to AR5400. A return link,
when available, goes first. Each copy keeps its own entrance, direction and encounter
array (WALK-1), halves its own distance scale with integer division and clears its
encounter chance. Each compass direction refers to the same one or two links.
Cleanup removes just that range (`WorldMap.cpp:431–460,462–478`).
[Travel test](../../test/world/worldmap.chance.test.js) · [Link copies](../../../engine/test/worldmap.test.js)

## 3. The link record — 216 bytes (`WMPImporter.cpp:169–182`)

```
0x00  4  AreaIndex      (index into the area-entry table, not a resref)
0x04 32  DestEntryPoint (the entrance the traveller arrives at)
0x24  4  DistanceScale  (hours of travel x 4, see §5)
0x28  4  DirectionFlags
0x2C 40  EncounterAreaResRef × 5
0x54  4  EncounterChance (percent)
0x58 128 padding
```

`216` is the writer's own stride, counted as `AreaLinksCount * 216` when the offsets are laid
out (`WMPImporter.cpp:359`, and `GetStoredFileSize`'s `GetLinkCount() * 216` at `:212`).

## 4. Status, reveal, first visit and the nearest entry (`WorldMap.h:36–47`, `WorldMap.cpp:78–85`)

| Bit   | Name                   | Meaning                                 |
| ----- | ---------------------- | --------------------------------------- |
| `0x1` | `WMP_ENTRY_VISIBLE`    | drawn on the map                        |
| `0x2` | `WMP_ENTRY_ADJACENT`   | drawn only while the party is next door |
| `0x4` | `WMP_ENTRY_ACCESSIBLE` | a travel target right now               |
| `0x8` | `WMP_ENTRY_VISITED`    | already visited                         |

`WALKABLE = VISIBLE | ACCESSIBLE` (0x5), `PASSABLE = VISIBLE | ACCESSIBLE | VISITED` (0xd).

- **First visit.** Entering an area whose entry is not `VISITED` sets
  `VISIBLE | VISITED` (`GSUtils.cpp:1434–1435`) — the party sees where it has been.
- **Scripts set it by bit.** The two actions OR and clear `VISIBLE | ADJACENT`
  (`Actions.cpp:5127,5138`), and the generic pair ORs/NANDs any authored dword
  (`:5147,5128`).
- **`KNOW_WORLD`.** `GetAreaStatus(saving)` ORs `VISITED` into the _reading_ when the game's
  `GFFlags` has `KNOW_WORLD` and the caller is not saving (`WorldMap.cpp:78–85`). BG2 sets that
  flag, so on BG2 every area reads as visited and the icon never shows the unvisited form;
  PST and IWD differ (`game-features.md`).
- **Icon frame.** `AreaStatus & (ACCESSIBLE | VISITED)` selects it
  (`WorldMap.cpp:49–62`): `ACCESSIBLE` → 0, `VISITED` → 4, both → 1, neither → 2; a cycle
  shorter than five frames is drawn as frame 0 (`:65–68`).
- **The nearest entry.** Not every area has an entry of its own — an interior or a city quarter
  is found through the entry of its district. `FindNearestEntry` (`WorldMap.cpp:228–244`) takes
  the resref's four-digit tail, formats `<two letters><number>`, and **decrements the number**
  until an entry matches, stopping when the value is a multiple of 1000 (the guard that bounds
  the loop). So `AR0700` resolves to `AR0600` if the map only has the latter.
- **Hit test and "priority".** The map control walks entries in file order, keeps the ones whose
  status is `WALKABLE` (`GUI/WorldMapControl.cpp:210–215`) whose icon-plus-caption rectangle
  contains the cursor (`:218–234`), and picks the **nearest by squared distance**
  (`:236–240`) — there is no priority field in the file; the tie-break is geometric. Drawing
  order is file order, `VISIBLE` only (`:85–108`), and the tint distinguishes
  not-`VISITED` (`color_notvisited`, `:104–105`) from visited (`:107`).

**Where the bits live.** In the area entry's status dword, so the whole reveal state is
`4 × areaCount` bytes inside the saved `WORLDMAP.WMP` — **128 bytes** for BG2:EE's 32 areas and
**104 bytes** for the demo's 26. There is no separate "visited" table: saving writes the live
dword back over the shipped one (`WMPImporter.cpp:276–277`, `GetAreaStatus(true)`; the port's
`putWorldMap`).

## 5. Distance, visibility and the travel path

- **Cost.** The route search accumulates `DistanceScale × 4` per traversed link
  (`WorldMap.cpp:301–310`, inside `CalculateDistances`, `:248–316`); `GetDistance` then just
  reads the precomputed `Distances[]` (`:480–487`). The port mirrors both
  (`core/WorldMap.js:368` for the accumulation, `:522–527` for `getDistance`).
- **Route search.** `WorldMap::CalculateDistances` (`WorldMap.h:148`) first refreshes
  reachability and visibility (`:250–252`), then returns early for direction `NONE` (`:253–255`),
  and relaxes every walkable neighbour; a link is followed only when the destination's status is
  `WALKABLE` (`:301`).
- **Who moves the party.** No script action travels: the move is the GUI's.
  `GUIMACommon.MoveToNewArea` (`GUIScripts/GUIMACommon.py:12–57`) takes the dict from
  `WorldMap_GetDestinationArea`, falls back to `FROMMAP` when the entrance is empty (`:31–34`),
  calls `CreateMovement` — `Map::MoveToNewArea` (`GUIScript.cpp:2790`) — and then advances the
  clock with `AdvanceTime(hours*300)` (`:40`), so the distance is in hours and the action takes
  seconds. `DestEntryPoint` reaches it as `dict["Entrance"]` and `DirectionFlags` as
  `dict["Direction"]` (`:2877–2878`). The two Actions.cpp users of the link table are encounter
  writers, not travel: `SetEncounterProbability` (`Actions.cpp:6465–6477`) and
  `ForceRandomEncounter` (`:7823–7837`, which may also rewrite `DestEntryPoint`). See
  [area placement](area-placement.md#live-area-transfer-and-return-trips).
- **The GUI's travel dict.** The map window resolves the clicked entry through
  `GetEncounterLink`, reports `DestEntryPoint` and `DirectionFlags` from the link, and the
  distance from `GetDistance` (`GUIScript.cpp:2872–2879`); the click on the party's own area
  reports distance `-1` (`:2865–2868`). The `TravelTime` tooltip prints the same number
  (`GUI/WorldMapControl.cpp:247–251`).
- **Arrival** writes the visited bit through the same `SetAreaStatus` path as §4.
- **The `CT_GO_CLOSER` block runs first.** `MoveToNewArea` writes `game->WorldMapArea` and performs the
  autosave (`Map.cpp:266–278`) **before** it looks at the roster (`:335–354`), so a travel that
  dispatches nothing still moved the party's world-map position and saved. The port's early "no
  eligible actors" refusal skipped both (r2146 WMT52-3); the report now happens at the end of the
  walk, where upstream leaves it.
- **`GetDistance` on an unsized table.** `Distances` is only resized for a non-`NONE` direction
  (`WorldMap.cpp:253–255`, `:265`), so upstream reads out of bounds and has no defined answer. The
  port answers the `-1` sentinel rather than a JS `undefined`, which `GUIMACommon` would then
  multiply into `AdvanceTime(NaN)` (r2146 WMT52-2).
- **The `TravelTime` tooltip is an `HCStrings` read, not a TLK one.** `core->GetString(HCStrings::TravelTime)`
  (`WorldMapControl.cpp:247`) resolves the enum **ordinal** through `strings.2da`
  (`DisplayMessage.cpp:113–125`); on BG2:EE row 184 is TLK 23084 = "Traveling Hours", while the raw
  TLK 184 is a dialogue line. The control takes the `getHCString` seam for it, the same one
  `GUI/GameControl.js` uses for `SetDisplayText` (r2146 WMT52-1).

## 6. The port's mapping

`packages/formats/src/core/WorldMap.js` — `WorldMap`, `WorldMapArray`, `WMP_ENTRY` and
`WMPDirection` with the constants above; `packages/formats/src/plugins/WMPImporter/WMPImporter.js`
— `parseWmp` (both headers, `WMP_V1 = "WMAPV1.0"`, variant2 for PST's second map),
`buildWorldMapArray` and `putWorldMap`; `ResourceMgr.js`'s `WorldMapMgr` is the cache seam.
Travel actions reach it through `ActionLinks.js`/`GSUtils.js` (`core/Scriptable/Scriptable`'s
`LastMarkedPos` aside). The port reads the same 184/240/216 strides and refuses a file whose
signature is not `WMAPV1.0` (`WMP_V1`). `core/GUI/WorldMapControl.js` carries the picker: the
travel dict (`:162–182`), the encounter branch (`:186–215`) and the `TravelTime` tooltip
(`:447`), all against the same `WorldMap`.

## 7. Deviations and honest gaps

- **The journey starts where the party is** (**port deviation**, rule 25, WMAPHERE-1). Upstream starts at `WorldMapArea`, the
  place that was last left on foot (`WorldMapControl.cpp:35`, `Map.cpp:270`). A script can carry the party away without
  noting it: after the ambush of Baldur's Gate the map set out from Candlekeep, where no way leads on. The port takes the
  present area when the map has it, and upstream's note otherwise, as in a house ([pins](../../../engine/test/gui-worldmap-control.test.js)).
- **BG1:EE has the maps of BG2** (WMAPNAMES-1): notes, the font of the names and all eight arrows. Upstream asks for BG2 only.
- **No deviations recorded** for the record layout: the port's strides, direction order and
  status bit ops match the importer.
- **The drawn map is not pinnable here**: pixel placement, the visited/unvisited tint and the
  hover highlight are `GUI/WorldMapControl.cpp`'s business (`:85–108`) and the port's
  `core/GUI/WorldMapControl.js` reproduces them; a chapter test would need the video seam plus a
  scripted window. The _data_ those rules read is pinned here; the picker's pure arithmetic (the
  travel dict, the entry point and direction it reports, and the encounter spend) is pinned by
  [`worldmap.chance.test.js`](../../test/world/worldmap.chance.test.js), which drives the
  real `WorldMapControl` over a real `WorldMap`.
- **The roll and the spend are pinned** (`worldmap.chance.test.js`): `getEncounterLink` rolls a
  scripted `rand(0, 99)` link by link — 0 loses at 0, 5 wins at 4 and loses at 5, 100 wins at
  99 — and leaves the stored chance alone; the map window's `≥ 100 → −100` step
  (`GUIScript.cpp:2894–2896`, `WorldMapControl.js:191`) runs only after a winning roll, so 100
  spends to 0 and 101 to 1. What is _not_ pinned is the shipped link graph itself: the test
  builds two entries by hand, while the records test measures the shipped counts only.
- **PST's two-header form** is parsed (variant 2) but no shipped PST map is measured here: the
  install is not in this checkout's `_blobs_`.

## The journey clock (`MoveToNewArea`, r2114)

`GUIMACommon.py:34` calls `GemRB.CreateMovement` and **ignores its answer** — the binding is
`Py_RETURN_NONE` (`GUIScript.cpp:2651–2683`) — then returns for `hours == 0` (`:36–37`) and
otherwise runs `GemRB.ExecuteString("AdvanceTime(%d)" % (hours*300), 1)` (`:40`) and prints the
`~The journey took <DURATION>.~` line (`:42–57`, PST its own log form). The port read the
movement seam's `false` as "do not travel" and skipped both, so a stale click on a link the engine
could not prepare arrived without advancing time (`TRAVEL24-F1`, fixed r2114). The route's
`Distance` is in hours; the action wants seconds, hence the ×300.

Round 24 re-derived the rest of the page against the oracle and found it exact: 2048/2048
distances, 2560/2560 link-status cells and 512/512 destination dictionaries from the real BG2:EE
`WORLDMAP` (32 entries, 1315 links), 46/46 placement cases and 10/10 end-to-end arrivals, and the
actor-field delta of an area change (`GSUtils.cpp:1412–1448` + `Map.cpp:1724/2581` +
`Actor.cpp:5118–5131`). The old area is _not_ dropped at the moment of the change: it takes one
final no-PC script pass and is `DelMap`'d once `GameControl::ChangeMap` retargets.
[Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round24-saveload-spellbook-travel-morale-2026-12-16.md) ·
[Pins](../../../engine/test/r2114-round24-pins.test.js)
