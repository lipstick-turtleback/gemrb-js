# Round 9 audit — walking through the world: doors, area transitions and travel (2026-12-16, r2098)

Read-only sweep of the travel path against the oracle, then the two fixes below. Port:
`packages/engine/src`. Oracle: `_refs_/gemrb-master/gemrb`. Every claim is pinned to a symbol
that exists in the oracle tree — which the brief's own entry points were not (see §0).

## 0. The brief's symbol names versus the oracle (recorded so no later round re-dig it)

Twelve entry points were named in the brief; **six do not exist anywhere in the oracle** and one
names a file that does not exist. The real symbols: the point lookup is `TileMap::GetDoor`
(`TileMap.cpp:75–81`) and the id lookup `Map::GetDoorByGlobalID` (`Map.cpp:1823–1833`);
`Map::Azimuth` has zero hits in `core/`, `plugins/` or `GUIScripts/`; travel is
`Game::GetMap`/`Game::LoadMap` (`Game.cpp:685`, `:847`), `MoveBetweenAreasCore`
(`GameScript/GSUtils.cpp:1382–1399`) and `GameControl::ChangeMap` (`GUI/GameControl.cpp:2726–2762`);
the exit switch is `Map::UseExit(Actor*, InfoPoint*)` (`Map.cpp:357–395`); the arrival point is
`Map::GetEntrance` (there is no `Game::StartPoint`); door actions are `Highlightable::TryDisarm`
(`Highlightable.cpp:283–319`, not overridden by `Door`), `Door::TryPickLock` (`Door.cpp:310–315`),
`Door::SetDoorOpen` (`:231–272`) and `Door::TryDetectSecret` (`:283–296`); and there is no
`GUIScripts/GUIWMAP.py` — the world map lives in `GUIMA.py` + `GUIMACommon.py`, the control in
`GUI/WorldMapControl.cpp`, and `GUIWORLD.py` is unrelated. "Encumbrance" in travel, "expired
links" and "prison" have no oracle law at all.

## 1. Findings

| id     | pri | port                                            | oracle                          | finding                                                                                                                                                                                                                                                                                                                                                                                           | disposition                                                                                                                                                                         |
| ------ | --- | ----------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WALK-1 | P4  | `core/WorldMap.js` `setEncounterArea`           | `WorldMap.cpp:444–450`          | The two synthetic ambush links were built with `Object.assign(new WMPAreaLink(), backLink, …)`, which copies scalar fields but shares `EncounterAreaResRef` (a `std::array<Ref,5>` upstream, copied by value with `WMPAreaLink ldest = *link`). All three links ended up holding **one array**. Latent: the four write sites were swept and none mutates it in place, which is why the row is P4. | **fixed** — a spread copies the array per link; pinned by `worldmap.test.js` (three identity assertions plus a mutation probe, 3 failures against the old code)                     |
| WALK-2 | P4  | `core/Map.js` `moveBetweenAreasCore`/`noActors` | `Map.cpp:266–278` vs `:335–354` | A marked **port addition** returns at `noActors()` _before_ the `CT_GO_CLOSER` block, so it skips the oracle's two unconditional side effects there: `WorldMapArea = FindNearestEntry(...)` and the travel autosave. Disclosed in the code comment, but it had no `decisions.md` entry and no ledger row (rule 7).                                                                                | **open, recorded** — the deviation is now a ledger row and a `decisions.md` entry; making it faithful needs the autosave seam on the no-actor path, which no shipped script reaches |

No P1/P2/P3 finding. **Five candidates were disproven**, each with the reading that settled it:
`DOOR_USEUPKEY` (`Door.h:32`'s comment promises `DOOR_KEY` behaviour; no oracle code reads the
flag), `GetDistance` answering `undefined` → `AdvanceTime(NaN)` (unreachable: `Distances` and
`GotHereFrom` are only ever sized together, so the documented `Distance: -1` is what answers),
plus three naming/attribution errors corrected in §0.

## 2. Clean, with counts

Six probes, each comparing the port against a **transcription of the C++ body into the probe**
(never against the port's own constants): 261 comparisons, 1 mismatch (WALK-1).

| law                                                                                                                                | comparisons | mismatches                     |
| ---------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------ |
| arrival placement, `ADIRF_*`, entrance face offset (`Map.cpp:284–330`, `Map.h:105–109`)                                            | 73          | 0                              |
| `MoveToNewArea` roster dispatch + autosave/`WorldMapArea` (`Map.cpp:262–268,273–276,335–354`)                                      | 10          | 1 (WALK-2, a marked deviation) |
| world-map distances, visibility, encounter roll order, nearest entry, flexible `GetArea`, synthetic links (`WorldMap.cpp:171–541`) | 51          | 1 (WALK-1)                     |
| door law — `IsOpen`, `SetDoorLocked`, `Visible`, `CanDetectTrap`, `HitTest`, `TryUnlock`, `TryDetectSecret`, `TriggerTrap`         | 57          | 0                              |
| `GUIMACommon.MoveToNewArea` branch matrix + the real `WorldMap`→control→GUI chain                                                  | 42          | 0                              |
| `Map::UseExit` switch, rate limit, reset clear, dispatch (`Map.cpp:357–395`)                                                       | 28          | 0                              |

Nineteen further oracle bodies were read line by line with no numeric surface:
`MoveBetweenAreasCore`, `Actor::SetPosition` defaults, `MoveFamiliars`, the `LeaveArea*` family,
`GetEntryPoint`, `Game::GetMap`/`LoadMap`/`AddMap`/`DelMap`, `Map::AddActor`/`RemoveActor`, the
`UpdateScripts` travel leg, `CheckTravel` + `EveryoneNearPoint`, `InfoPoint::Entered`,
`GameControl::ChangeMap`, `TileMap::GetDoor`, `ToggleDoor`/`SetDoorFlag`, `FixIWD2DoorFlags`,
`AddNewArea`, `GetAreaAlias`, the `WorldMapControl` ctor and the Maze actions.

One structural clean claim worth keeping: **there is no formation on arrival in the oracle** —
`GetFormationOffset` has exactly two callers, both `FollowObject*` (`Actions.cpp:7252`, `:7280`);
travel lands every traveller on the same X/Y and lets `Actor::SetPosition(pos, adjust)` plus the
searchmap push resolve the stack, which the port reproduces.

Rows already open in this path were listed, not re-audited: `UE-WR-2` (still present — `Game.js`
re-runs `placePersistents` with `init=true` on a resident area where `Game.cpp:847–852` returns at
the `FindMap` cache hit), `UE-WR-3`, `WORLDTIME-REST-2`.
