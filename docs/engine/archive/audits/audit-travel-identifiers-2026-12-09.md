# Travel identifier review · 2026-12-09

The audit followed cross-area approaches to `TileMap::GetTravelTo` and
the recorded exit name from `Actor::UseExit` to the `UsedExit` trigger.

| ID    | Port location                               | Finding                                                                                                                                                                                                                                                                                                                                                                     |
| ----- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRV-1 | `GameScript/StatTriggerLinks.js` `usedexit` | `Triggers.cpp:4276–4310` compares a typed `ResRef` and a typed `ieVariable`. Both use `strnicmp` over the stored names (`ie_types.h:103–104`, `CString.h:93–105,184–195`). The port compares exit names with case-sensitive equality and compares area names past the eight-character resource field. The old regression test expected the incorrect case-sensitive result. |
| TRV-2 | `TileMap.js` `getTravelTo`                  | `TileMap.cpp:325–334` compares typed destination `ResRef` values. The port folds case but compares beyond the resource field, so it can miss the exit when a raw destination lookup carries trailing characters beyond the engine's resource name.                                                                                                                          |

Verified against the oracle: a pending exit suppresses `UsedExit`; the
movement command clears the exit latch before transferring the actor
(`Triggers.cpp:4288–4294`, `Actor.cpp:10840–10859,11545–11551`). Exit selection
still filters on travel-region type and keeps the first matching region in
tile-map order (`TileMap.cpp:325–334`).

A standalone C++ probe using the upstream `ie_types.h` matched the test
fixtures. Mixed-case names and text beyond either field's stored width
compare equal. Two different portal names compare unequal.
