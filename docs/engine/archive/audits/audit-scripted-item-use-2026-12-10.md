# Scripted item-use review · 2026-12-10

| ID    | Port location                                | Oracle                                                   | Finding                                                                                                                                                                                                         |
| ----- | -------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ITU-1 | `core/GameScript/GSUtils.js` ResolveItemName | `GSUtils.cpp:195–203`, `Actions.cpp:6867–6873,6952–6958` | Both item actions load the slot's ITM to check existence, leaving an unreleased cache reference. The oracle checks the resource sources.                                                                        |
| ITU-2 | `core/GameScript/ActionLinks.js` UseItem     | `Actions.cpp:6872–6908`                                  | The targeted action borrows another ITM for visibility flags and the ability header. Its early exits and successful path all leave that reference open. The oracle returns it before moving or waiting on aura. |

The initial comparison agreed on the slot and header inputs, the
invisibility response, corpse and inactive-target gates, the distance
check order, and the per-round aura gate
(`Actions.cpp:6830–6920,6923–6973`).
