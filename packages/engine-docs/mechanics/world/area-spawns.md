# Area spawn points

[Executable tests](../../test/world/area-spawns.test.js) · [Spawn census](../../test/world/area-spawns.census.test.js) · [Area placement](area-placement.md) · [Rest encounters](rest-encounters.md) · [Specification](../index.md)

The area owns runtime copies of authored ARE spawn points. The importer
normalizes zero frequency to one (upstream's own comment: it is "used in a
division, better make it nonzero now"), and divides BGT difficulty by 100 with
`ieWord` integer truncation (199 → 1). Spawn names are cut to the 32 bytes of
an `ieVariable` **first**, then stripped of whitespace — `MakeVariable` consumes
one source character per slot and keeps only the non-space ones
(`ie_types.h:198–211`) — and compare case-insensitively (`Map::GetSpawn`'s
`spawn->Name == Name` on `ieVariable`, `Map.cpp:3121–3129`). The next-spawn tick
starts at zero
(`AREImporter.cpp:996–1036`, `Map.cpp:2548–2557`,
`Map.h:50–53,164–179`, `ie_types.h:103,198–211`).

Fog refresh selects each exploring actor's first point less than 400
pixels away (`SPAWN_RANGE`, `Map.h:47`) and triggers each selected point once. Disabled points,
points with both NOSPAWN and WAIT, and points outside their hourly
schedule return before rolling. The roll is `RAND(0, 99)` and the test is
`roll > threshold` → fail, so a roll **at or below** the applicable day/night
chance succeeds (equality passes). A failed roll
sets WAIT and the next tick to game time plus frequency × 60 × default
ticks per second. After a successful roll, a point disables itself
when ONCE is set or NOSPAWN is clear. Otherwise it enters the same wait
state (`Map.cpp:2868–2913,3086–3118,3131–3139`).

The initial budget multiplies point difficulty by the total base
experience level of living party members. Ordinary actors use the
first level, dual-class actors with a second level and multiclass
actors average the applicable slots, rounding to nearest with halves
up. IWD2 CREs use the class-level sum. The count of player classes
comes from `clskills.2da`, and classic multiclass masks come from
`classes.2da` using `clastext.2da` class IDs
(`Game.cpp:648–662`, `Actor.cpp:1678–1683,1975–2014,5162–5190,10570–10581,10649–10662,11742–11748`).

A successful attempt chooses a random starting entry and cycles the
creature list until the budget becomes negative, the point maximum is
reached, or an entry produces no actor. The first creature or group
may exceed the budget. Creature power is its modified XP stat, with
zero treated as one. `spawngrp.2da` columns define groups with level
in row zero. The runtime removes trailing default cells, retains
interior defaults, and reads group members in reverse row order. An
accepted group is processed as a unit and its level is charged once
if any member loads. A group can take the total above the point maximum.
Each actor joins the area, gets an adjusted position and the authored
home and walk distance, is marked spawned, then refreshes its effects.
The portable GameData service resolves a CRE resref to a fresh engine
Actor (`GameData.cpp:49–58`).

**Port guard, not upstream law:** an empty creature list skips the indexed
creation pass. Upstream computes `size_t i = RAND(0, spawn->Creatures.size() - 1)`
on the list (`Map.cpp:2897`), which for an empty vector hands the RNG
`SIZE_MAX` — undefined. `core/Map.js` guards on an empty list and logs the
spawn point it refused (rule 12); the disable/wait branch below still runs.

The post-region area script pass re-arms an NOSPAWN+WAIT point only
after its deadline, when the point is invisible and no living, scheduled,
non-enemy, non-neutral actor is within `SPAWN_RANGE * 2` = 800 px
(`GA_NO_DEAD | GA_NO_ENEMY | GA_NO_NEUTRAL | GA_NO_UNSCHEDULED`). A living,
scheduled spawn anywhere in the area blocks re-arming (`SpawnsAlive`). The script actions
`SpawnPtActivate` and `SpawnPtDeactivate` set enablement.
`SpawnPtSpawn` enables and immediately calls the same gated trigger
(`Map.cpp:643–646,1935–1946,2210–2219,2915–2932`,
`Actions.cpp:6451–6483`, `GameScript.cpp:1022–1024`).

## The `spawn.ini` pipeline (`IniSpawn`)

Separate from the ARE spawn points above, `IniSpawn` drives the `spawn.ini`
creature groups (`IniSpawn.cpp`, pinned by
`r1470-inispawn-spawngroup.test.js`):

- **Interval gate** (`:787–799`): a group is skipped while
  `lastSpawndate + interval >= gameTime`, and only when both `interval` and
  `gameTime` are nonzero, so the opening spawn (`gameTime == 0`) always fires.
- **Hour mask** (`:802`, `Core.cpp:259–262` `Schedule`): the critter's
  `TimeOfDay` bits are tested against the **`lastSpawndate`**, not the current
  game time — the mask asks "did the previous spawn fall in an allowed hour?".
  Bit _n_ covers `n:30`–`n+1:29`
  (`1 << GetHour(time - hour_size/2)`).
- **Point selection** (`SelectSpawnPoint`, `:152–208`): `point_select = e`
  keeps the point stored in the variable and returns; `s` takes the first
  `spawn_point` entry; `r` rolls one; `i` uses `point_select_var % count`.
  `CF_SAFEST_POINT` first takes the **last** point whose parse succeeds and which
  the map reports invisible (`:164–176`) — all other points stay as the fallback;
  a chosen point of `(0,0)` counts as unchosen and falls through to the mode branch.
  `CF_HOLD_POINT` keeps one point for the whole `SpawnCount` group, otherwise
  every creature re-rolls. An unset orientation falls back to the authored
  second orientation, then to `Roll(1, 16, -1)`.
- **Bookkeeping** (`:807–814`): `lastSpawndate` is re-armed **inside** the
  critter loop, so each scheduled critter in a group stamps its own spawn time.

## What the chapter test pins

`packages/engine-docs/test/world/area-spawns.test.js` covers the record shape this page opens
with, which the runtime suite (`packages/engine/test/spawn.test.js`,
`r1774-spawngrp.test.js`) only reaches indirectly: the `SPF` values
(1/2/4/8), `frequency 0 → 1`, `BGT` truncation (199 → 1, 99 → 0, and 199
without the flag staying 199), the 32-source-character cut before the
whitespace strip, `NextSpawn` starting at 0 regardless of the record,
creatures copied rather than aliased, and the empty-list guard filing
nothing while still retiring the point.

## The fog pass triggers points in authored order, and a spawn has one name (r2115)

`Map::UpdateFog` collects the points a sighted actor is standing near into a
`std::set<Spawn*>` and then walks it (`Map.cpp:3095`, `:3116–3118`). A `std::set` of pointers iterates in
**pointer order**, which for sequentially allocated spawns is authored order and — the part that matters —
does **not** depend on which actor was scanned first. The port collected the same points in a JS `Set`,
whose order is insertion (actor-scan) order, so two points triggered in one fog pass consumed each other's
dice: `TriggerSpawn` rolls `RAND(0,99)` and then `RAND(0, size−1)` for the creature, so the roll decides
_which point spawns what_. The port now walks `map.spawns` and triggers the ones the pass selected
(`SPAWN-R25-F2`).

The name law is worth stating once because a lane filed it as a defect and the oracle disproves it:
`AREImporter::GetSpawnPoint` reads the 32-byte field with `ReadVariable` (right-trim only, `:1008`), but
`Map::AddSpawn` immediately normalises it with `MakeVariable` (`Map.cpp:2551`), and `MakeVariable`
(`ie_types.h:198–211`) drops **every** whitespace character — `"Spawn Point 1"` becomes `"SpawnPoint1"` on
both sides, and `PutSpawns` writes that already-normalised name back (`AREImporter.cpp:2171`). A script's
`SpawnPtActivate("Spawn Point 1")` therefore resolves on neither side; the authored name is not
addressable in either engine. What _was_ wrong is that `Map.addSpawn` also wrote an upstream-styled
`Name`/`Pos`/`Creatures` trio that nothing reads — two homes for one name, and the wrong one for any future
caller (`SPAWN-R25-F3`, now removed).

## What the round-25 audit measured clean

1,324 ARE resources with 607 spawn points (8,498 field comparisons, 0 mismatches), `spawngrp.2da`
(3 tables, 156 groups, 468 comparisons), `TriggerSpawn` + `SpawnCreature` **8,698** assertions over 2,916
synthetic combinations plus 1,821 real-point cases, the rest-interrupt path over 3,921 real rest headers,
`UpdateSpawns`/`SpawnsAlive` over 96 state combinations, and the dice (`RNG.js` ↔ `RNG.h`) over 2,502
assertions — 2,000 golden stream draws and 100/100 coverage of the draw range over 200,000 draws.
`restenemy.2da` and `spawn.2da` do not exist: rest encounters come from the ARE's embedded `RestHeader`
(`AREImporter.cpp:1525`) and groups only from `spawngrp.2da` (`Map.cpp:61`).
