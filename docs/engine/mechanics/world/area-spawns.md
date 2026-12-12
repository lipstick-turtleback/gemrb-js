# Area spawn points

The area owns runtime copies of authored ARE spawn points. The importer
normalizes zero frequency to one and divides BGT difficulty by 100
with integer truncation. Spawn names lose whitespace on registration
and compare case-insensitively. The next-spawn tick starts at zero
(`AREImporter.cpp:996–1036`, `Map.cpp:2548–2557,3121–3129`,
`Map.h:50–53,164–179`, `ie_types.h:103,198–211`).

Fog refresh selects each exploring actor's first point less than 400
pixels away and triggers each selected point once. Disabled points,
points with both NOSPAWN and WAIT, and points outside their hourly
schedule return before rolling. The chance roll is 0–99 and a roll
equal to the applicable day/night threshold succeeds. A failed roll
sets WAIT and the next tick to game time plus frequency × 60 × default
ticks per second. After a successful roll, a point disables itself
when ONCE is set or NOSPAWN is clear. Otherwise it enters the same wait
state (`Map.cpp:2868–2913,3086–3118,3131–3139`, `Map.h:47`).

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
Actor. Empty spawn lists skip the indexed creation pass
(`Map.cpp:49–84,2819–2913`, `GameData.cpp:49–58`).

The post-region area script pass re-arms an NOSPAWN+WAIT point only
after its deadline, when the point is invisible and no scheduled,
living friend is within personal distance 800. A living, scheduled
spawn anywhere in the area blocks re-arming. The script actions
`SpawnPtActivate` and `SpawnPtDeactivate` set enablement.
`SpawnPtSpawn` enables and immediately calls the same gated trigger
(`Map.cpp:643–646,1935–1946,2210–2219,2915–2932`,
`Actions.cpp:6451–6483`, `GameScript.cpp:1022–1024`).

## The `spawn.ini` pipeline (`IniSpawn`)

Separate from the ARE spawn points above, `IniSpawn` drives the `spawn.ini`
creature groups (`IniSpawn.cpp`, pinned by
`r1470-inispawn-spawngroup.test.js`):

- **Interval gate** (`:787–799`): a group is skipped while
  `lastSpawndate + interval >= gameTime`; `gameTime == 0` (the first area)
  never trips it, so the opening spawn always fires.
- **Hour mask** (`:802`, `Core.cpp:255–262` `Schedule`): the critter's
  `TimeOfDay` bits are tested against the **`lastSpawndate`**, not the current
  game time — the mask asks "did the previous spawn fall in an allowed hour?".
  Bit _n_ covers `n:30`–`n+1:29`
  (`1 << GetHour(time - hour_size/2)`).
- **Point selection** (`SelectSpawnPoint`, `:152–208`): `point_select = e`
  keeps the point stored in the variable and returns; `s` takes the first
  `spawn_point` entry; `r` rolls one; `i` uses `point_select_var % count`.
  `CF_HOLD_POINT` keeps one point for the whole `SpawnCount` group, otherwise
  every creature re-rolls. An unset orientation falls back to the authored
  second orientation, then to `Roll(1, 16, -1)`.
- **Bookkeeping** (`:807–814`): `lastSpawndate` is re-armed **inside** the
  critter loop, so each scheduled critter in a group stamps its own spawn time.
