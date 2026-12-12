# World-map travel lookup review · 2026-12-10

The route picker and the area-transition handoff call different overloads of
GemRB's `WorldMap::GetArea`. In both overloads the last matching AreaName
wins before the original AreaResRef is considered (`WorldMap.cpp:171–221`).
Only the non-const overload can resolve a subarea through `FLEXIBLE_WMAP`.

| ID    | Port location                                   | Finding                                                                                                                                                                                                                                                                                                    |
| ----- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WMP-1 | `WorldMap.js` `calculateDistances`              | `WorldMap.cpp:248–269` calls the flexible overload. The port marks the containing area's visibility, then refuses to compute distances from the same subarea because it uses the exact lookup. Wave 4 noted this IWD2 issue. Wave 5 fixed the same mistake for the encounter walk only.                    |
| WMP-2 | `WorldMap.js` `findNearestEntry`                | The const search probes exact names at each decrement (`WorldMap.cpp:228–243`). The port's flexible lookup can pick a farther entry in reverse directory order before the sweep reaches the nearer exact one. It also zero-pads a negative input before its sign, while the oracle formats the sign first. |
| WMP-3 | `WorldMap.js` `getArea` and the indexed lookups | Both upstream overloads compare eight-character ResRefs. The port compares whole JS strings, duplicates the exact passes, then rescans entries to recover a flexible hit's index.                                                                                                                          |

`GetDistance` stays exact (`WorldMap.cpp:483–490`). The flexible search keeps
the first lower ID encountered in reverse storage order (`WorldMap.cpp:188–199`).
The numeric sweep makes at most 1,000 probes before it hits a multiple of
1,000, including when a signed input starts below zero.
