# World-map route and arrival review · 2026-12-10

The review followed the selected world-map location through route
reconstruction and the destination dictionary consumed by GUIMA.

| ID    | Port location                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WMP-4 | `GUI/WorldMapControl.js` `worldMap`                                                  | `WorldMapControl.cpp:32–51` and `GUIScript.cpp:2861–2871` read the current WMP through `core->GetWorldMap()`. That selects using the game's live CurrentArea (`Interface.cpp:1292–1296`). The port passes the control's cached route origin instead. During construction that value is empty, leaving the last selected WMP sticky, and afterward it can select the wrong map when the route origin differs from the active area. |
| WMP-5 | `WorldMap.js` `calculateDistances` and `GUI/WorldMapControl.js` `getDestinationArea` | Relaxation compares unsigned costs but stores them in a vector of signed ints (`WorldMap.cpp:265–268,289–306`). The port stores unsigned JS values. Ambush arithmetic also stores its result in a signed int (`GUIScript.cpp:2904,2920`); the port keeps the wider JS subtraction result.                                                                                                                                         |
| WMP-6 | `WorldMap.js` `getEncounterLink`                                                     | The current recovery can return a partial path or throw after pushing a missing link. A cyclic predecessor chain can run without a bound. GemRB walks the predecessor chain and signals an error when the link owner cannot be found (`WorldMap.cpp:369–383`). The JS port will refuse an invalid chain and limit path reconstruction to the number of registered areas. A valid route cannot revisit a predecessor.              |

Verified against the oracle: encounter rolls run from the start of the route
toward its destination, the first successful roll wins, and an unambushed
route returns its last link (`WorldMap.cpp:385–399`). The temporary encounter
entry and its paired links are removed together
(`WorldMap.cpp:401–481`).
