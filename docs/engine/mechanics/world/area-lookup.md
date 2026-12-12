# Game and area lookups

The structural `Game` and `AreaMap` are global and area scriptables. The
script runtime reuses the game's journal, and named area variables resolve
against loaded maps. Dialogue resolves participants in the game's current
area.

- Party slots index the stored actor array. `GetPC(slot, true)` still
  consumes dead actors' slots, so a dead slot returns null.
  `GetPartySize(true)` counts only living actors. PC and NPC name lookups
  compare script names case-insensitively and return the first match.
  Numeric lookups use the actor's `InParty` value
  (`Game.cpp:145–151,161–258,510–523,981–987`).
- Loaded maps are searched newest-to-oldest by case-insensitive resource
  reference. Master areas insert at the front and advance the current
  map index. Named `GetMap` may request a load, and only the change form
  updates the current area and last master area. The loader and area-entry
  side effects use injected services. The daylight check treats hours
  6 through 20 as day. Control status emits the control event for any
  accepted bit operation, including an operation that leaves the value
  unchanged (`Game.cpp:665–743,847–854,1405–1412,2241–2249`,
  `globals.h:228–249`).
- Game actor ID lookup scans maps in registry order, then the persistent
  PC and NPC rosters. Area scriptable lookup checks actors, info points,
  containers, doors and the map itself in that order
  (`Game.cpp:207–220,2413–2420`, `Map.cpp:1797–1870`).
- Area actor name matching scans backwards and applies target flags.
  The explicit script-name lookup scans forwards. Dialogue lookup scans
  actors forwards, then checks info points and doors if enabled.
  Save-filtered actor enumeration skips party members and actors with
  `IF_FROMGAME`. Adding an actor assigns its area name, avoids duplicate
  list membership and attaches its map and visited state only when
  requested (`Map.cpp:178–186,1742–1753,1969–1999,2084–2126,2184–2192`,
  `Actor.cpp:6332–6337`).

Area fog uses the direct [exploration masks](fog-of-war.md).
PST item dialogue remains injected on the area map.
The area loader reads cached ARE bytes through the resource search path.
The loaded-area registry owns live maps until DelMap can evict them.
[Area swap-out details](../persistence/save-files.md#5-area-swap-out-details-what-makes-are-save-nontrivial)
