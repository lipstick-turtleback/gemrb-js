# Door open/close law

[Executable tests](../../../tests/world/doors.test.js) · [Door census](../../../tests/world/doors.census.test.js) · [Overlay swap and tile index](../../../tests/world/doors.overlay.test.js) · [Door bits and the searchmap fixup](../../../tests/world/doors.fixup.test.js) · [Containers](containers.md) · [ARE entities](../resources/are-entities.md) · [Thieving](../characters/thieving.md) · [Specification](../index.md)

**Implementation:** `packages/engine/src/core/Scriptable/Door.js`
(`Door.cpp`: `SetDoorOpen`, `UpdateDoor` with its searchmap repaint,
`TryPickLock`, `TryBashLock`) on the `Highlightable.js` base, with
`TileMap.updateDoors`; the `OpenDoor` / `CloseDoor` / `UseDoor` actions are in
`core/GameScript/ActionLinks.js`. Engine tests: `door-verify.test.js`,
`batch67-door.test.js`, `r1524-action-door-cluster.test.js`; the
specification-side [doors tests](../../../tests/world/doors.test.js) pin the two
load/action passes end to end. The first port
(round 70) lived in the retired `packages/sim`.
All cited lines are GemRB master (oracle `_refs_/gemrb-master/gemrb/`).
The ARE record layout and the `TryBashLock`/`BashDoor` law live in
`mechanics/resources/are-entities.md` §3.10 and `mechanics/scripting/bcs-interpreter.md` §13; this file
covers the **state machine**: opening, closing, searchmap repaint, InfoPoint
linking, unlocking, picking, and the two BCS actions.

## 1. `Door::SetDoorOpen` — the entry point (`Door.cpp:231–272`, `Door.h:98`)

```
SetDoorOpen(Open, playsound, openerID, addTrigger = true)
```

Execution order matters; every limb below is verbatim upstream order:

1. **BlockedOpen/JumpActors limb** (`:233–242`): when sound is requested,
   closing refuses if actors block the door and clears their jump marks.
   Opening proceeds and pushes marked actors aside.
2. **Trigger leg, before any state change** (`:245–251` open / `:260–266`
   close): `if (addTrigger) AddTrigger(trapped ? trigger_opened(0x52) :
trigger_harmlessopened(0x9d), openerID)` — and symmetric
   `trigger_closed(0x53)` / `trigger_harmlessclosed(0x9e)` for close. The
   harmless ids are `Scriptable.h:173–174`; trapped pair `:154–155`.
   `param1` = the opener's **global ID**.
3. **Auto-unlock on open only** (`:257–259`):
   `if (!REVERSE_DOOR && !RULES_3ED && Ticks > 0) SetDoorLocked(false, playsound)`
   — BG2 flips neither flag ⇒ **any opening of a locked door unlocks it, but
   only when `Ticks > 0`**, which is exactly why the ARE load pass (below)
   keeps locked doors locked. Note the nesting: it sits **inside the open
   branch but outside the `addTrigger` guard** — the BCS `OpenDoor` (which
   passes `addTrigger = false`) still auto-unlocks.
4. `ToggleTiles(Open, playsound)` (`:267` — see §3), then `UpdateDoor()`
   (`:269` — see §2), then `SetEventFlag(EF_TARGETMODE)` (`:271`), which
   makes the mouse cursor forget a door cursor it may be showing. In the port
   `setDoorOpen` calls the injected `setEventFlag(4096)` seam, which ORs the bit
   into `Interface`'s event word; the next `HandleEvents` slice clears it and
   calls `gameControl.updateTargetMode()` (`Interface.cpp:795–799`, port
   `core/Interface.js`), i.e. the same deferred path upstream takes.

`Door::SetDoorLocked` (`:144–161`) flips the `DOOR_LOCKED` flag (and, with `playsound`, plays the door's own `LockSound` / `UnLockSound` at `toOpen[0]` on the spatial preset and actions channel — the engine's `Door.playDoorSound`) and is
idempotent per state. One more limb, easy to miss: on a `REVERSE_DOOR` game (PST) **locking
also closes** the door — `if (REVERSE_DOOR) SetDoorOpen(false, playsound, 0)` (`:149–150`).
BG2 flips neither flag, so there locking never moves the door.

## 2. `Door::UpdateDoor` — position, paint, InfoPoint (`Door.cpp:65–101`)

Called on every state change and by the map tick (`Map.cpp:574–576`; our
`Door` inherits `Scriptable::update` so `Ticks++` happens —
`Scriptable.cpp:161–185`).

- **Position** (`:70–75`): the door's `Pos` = center of the **current state's
  polygon outline** bbox, with **integer halves** (C `int` division, `Region.h`
  `Size::w/h` are `int`): `pos = bbox.xy + (bbox.w / 2, bbox.h / 2)` — a 37 px
  wide door centers at +18, not +18.5. Only computed `if (outline)`: a door with
  no state polygon keeps whatever `Pos` it already had, which for a freshly
  built `Door` is `(0, 0)` (`Region.h:31`) — neither `Door`'s constructor nor
  `AREImporter::GetDoor` (`AREImporter.cpp:802–993`) writes one. A real door
  gets its position from this line at load, once the ARE's open/closed polygons
  (`AREImporter.cpp:887–909`) are bound to its `DoorTrigger`.
- **Paint flags** (`:77–85`): `pmdflags = TRANSPARENT ? DOOR_IMPASSABLE(32)
: DOOR_OPAQUE(16)|DOOR_IMPASSABLE(32) = 48` (`TileProps.h:33–34`, and
  `NOTDOOR = ACTOR|AREAMASK = 192|15 = 207` at `:40`).
- **Repaint** (`:86–91`): the **opposite state's** impede-blocks are cleared
  to `IMPASSABLE(0)` and the **current state's** are painted `pmdflags`, via
  `ImpedeBlocks` per cell. Open door ⇒ closed cells cleared, open cells
  painted; closed ⇒ the reverse. (Upstream `Door.cpp:57–63` `ImpedeBlocks`
  is `tmp = QuerySearchMap(p) & NOTDOOR(207); Paint(p, tmp | value)`, and the
  port is those two calls: `Door.impedeBlocks` (`core/Scriptable/Door.js:443–459`)
  masks NOTDOOR out through `tileProps.querySearchMap` and writes the result
  with `tileProps.paintSearchMap`. There is no separate searchmap `base[]` /
  `stamps` pair to keep in step — the tile props own the byte.)
- **InfoPoint link** (`:93–100`): look up `map->GetInfoPoint(LinkedInfo)`
  **unconditionally** and set `INFO_DOOR` (2048, `Scriptable.h:59`) on it while
  **closed**, clear it while **open**. There is no "if the door has
  `LinkedInfo`" test in the C++ — an empty `ieVariable` equals any InfoPoint
  whose script name is blank, so a door without a `linkedInfo` field still
  marks such a region as a door (and `TileMap.cpp:277` then hides it from the
  point hit-test). The port had the `LinkedInfo &&` guard; it is gone
  (`D19-F1`, r2109).
  `TileMap::GetInfoPoint` (`TileMap.cpp:307–315`) is an **exact script-name
  match** (case-insensitive `ieVariable`, 32 B). `ieVariable` uses `strnicmp`
  (`ie_types.h:103`, `CString.h:184–189`), while preserving stored spelling.
  Names come from the ARE both
  ways through `MakeVariable` (`AREImporter.cpp:990` + the InfoPoint import)
  = strip whitespace, preserve spelling, cap 32 B; comparisons ignore case.
  `INFO_DOOR` is the flag that makes the linked InfoPoint's cursor appear
  only when the door is open (round 69 record row §3.10). The click path and
  `Door::GetCursor` landed later (§10).

The wall stencils the door swaps are a **kept deviation** (`D19-F4`, r2109). The oracle's
`WEDImporter` reads each door row's polygon offsets into its own members
(`WEDImporter.cpp:255–269`) and `ClosedDoorPolygons()`/`OpenDoorPolygons()` read them back
(`:205–217`), so after the door loop the members hold the **last** door's range and
`AREImporter.cpp:927–930` gives every door that same group — in a multi-door area all doors draw
the last door's stencil. The port keys the groups by door name
(`WEDImporter.js` `buildPolygonTable` → `Map.setWallGeometry`) and gives each door its own
polygons: what the data means, visual only, marked in code.

## 3. `Door::ToggleTiles` (`Door.cpp:103–124`)

Flips the `DOOR_OPEN` flag (`:123`:
`Flags = (Flags & ~DOOR_OPEN) | (State == !REVERSE_DOOR)` — BG2: open state
⇒ flag set) and plays the open/close sound **from `toOpen[0]`** (`:109–116`)
when `playsound` and the sound ResRef is non-empty. The WED door-tile
overlay + wall-stencil swap (`:118–120`, `Map::GetMap()->UpdateDoors`) is a
**tile store**: the loop writes each covered cell's `tileIndex = state`
(state = `State ? !closedIndex : closedIndex`, i.e. `open XOR closedIndex`),
which `Tile::GetAnimation()` then uses to pick
`anim[0]` (closed) vs `anim[1]` (open), so a renderer holding both tile
variants needs nothing beyond the door's live state — see §14. `!` is the
**logical** not, so the open index is 0 for any nonzero `closedIndex` and 1
only for 0, never a bitwise complement. `closedIndex` is a bool in disguise
anyway: `BaseClosed = DoorClosed != 0` (`WEDImporter.cpp:251`), flipped for
`REVERSE_DOOR` (`AREImporter.cpp:912–916`), stored as an `int` (`Door.h:65`).
`DoorTrigger::SetState` (`Door.cpp:27–40`) swaps the open/closed wall groups
and resets the map stencil viewport (`door-verify.test.js`). The engine plays the open/close sound at `toOpen[0]` through `Door.playDoorSound`.

## 4. Door-blocking semantics (`PathFinder.cpp`)

- **Movement**: `DOOR_IMPASSABLE` **does block A\*** — `PathFinder.cpp:245` treats
  `GetBlockedTile & (DOOR_IMPASSABLE|SIDEWALL)` as a wall; the goal / neighbour gates at
  `:753`/`:786` reject `DOOR_IMPASSABLE|ACTOR|SIDEWALL`, and `:844` rejects
  `SIDEWALL|DOOR_IMPASSABLE` (no `ACTOR` in that mask).
- **The fixup is a header table, not a code path**: `SearchMapFixupEntry`
  (`PathFinder.h:164–177`) is applied by `GetBlockedTile` (`PathFinder.cpp:703–706`), with three
  rules in this order — `TRAVEL ⇒ |PASSABLE`; `DOOR_IMPASSABLE|ACTOR ⇒ &~PASSABLE`; and
  `DOOR_OPAQUE` makes the value **become** `SIDEWALL`, discarding PASSABLE and both door bits.
  `RadiusFixupEntry` (`PathFinder.h:200–210`) composes the same rules a second time for a circle
  of ≤ 2. The port is those two 256-entry tables (`core/PathFinder.js:616–629`), pinned by
  [`doors.fixup.test.js`](../../../tests/world/doors.fixup.test.js) against a recomputation of
  the three rules, not against the port's own constants.
- **Line of sight**: only `SIDEWALL` stops a ray — and it stops it through the fixup above, not
  through the post-accumulation test. `PathFinder.cpp:756–758` (and its twin `:789–791`) reads
  `if (ret & DOOR_OPAQUE) ret = SIDEWALL`, which can never fire: every child status those
  accumulators OR in has already been through `GetBlockedTile`, so a `DOOR_OPAQUE` cell arrives
  as `SIDEWALL` and nothing else. An opaque closed door blocks sight, a TRANSPARENT one (all BG2
  outdoor doors, §record) does not — the same conclusion, by the table rather than by the dead
  test.

## 5. Load-time paint (`AREImporter.cpp:1628–1632`, `:423–429`)

The initial load ends with `door->SetDoorOpen(door->IsOpen(), false, 0)`
(`AREImporter.cpp:1628–1632`) and the day/night tileset swap
(`AREImporter::ChangeMap`, `AREImporter.cpp:370, 423–429`) repeats it as `oldOpen = door->IsOpen(); SetTiles(...);
SetDoorOpen(oldOpen, false, 0)` — i.e. **each door is toggled into its OWN
authored state**; a `DOOR_OPEN`-authored door boots open (demo census, re-measured 2026-12-14: 31 of
831 door records across 356 areas — pinned by
[`doors.census.test.js`](../../../tests/world/doors.census.test.js), which also pins the
`Door.h:18–34` bit words). `IsOpen()` inverts the raw `DOOR_OPEN` bit for PST's
`REVERSE_DOOR` (`Door.cpp:163–170`).
**addTrigger defaults true**, so every booted door queues
`trigger_harmlessclosed` (0x9e) / `trigger_harmlessopened` (0x9d) on
itself before the world ticks; `Ticks == 0` skips the auto-unlock limb, so
**a locked ARE door stays locked at boot**. Pinned on AR0700: 8 doors boot
closed (no authored `DOOR_OPEN` there), each with exactly one queued `0x9e`
(param1 0), `Door0708` still `isLocked()`, and each linked `Tran070N`
InfoPoint carries `INFO_DOOR`; pinned on AR2900: EYE01–EYE05 boot **open**
each with one queued `0x9d`. `docs/tests/world/doors.test.js` pins the same
pair of passes synthetically: `Ticks == 0` keeps the lock, one ordinary
tick after it the open unlocks.

Quirk on the second call site: `ChangeMap` runs on a **live** map, so its
doors have `Ticks > 0` and the auto-unlock limb of `SetDoorOpen` does fire
(`Door.cpp:257–259`). Swapping the day/night tileset therefore unlocks every
open locked door of an extended-night area; GemRB never clears `Ticks` before
the call. Kept verbatim in the port (`boot.js`'s `keepDoorState` branch).

## 6. `Door::TryUnlock` (`Door.cpp:274–281` + `Highlightable.cpp:81–131`)

Unlocked ⇒ `true` immediately (`:276`). Otherwise
`Highlightable::TryUnlock` (`:81–131`) scans the actor **and its party**
(`Actor::InParty`, `:84–90`) for an `ieVariable`-match of the door's
`keyResRef` (`HasItemCore`, case-insensitive `:82`). On success: if the
door flags `DOOR_KEY` (1024) the key is consumed (`:279` — BG2's
`REVERSE_DOOR` is off, so the flag decides; key-bag
`RemoveStoreItem` bookkeeping unmodeled). No key ⇒ `false` (`:130`). The
BCS actions call it with the sender's `party` (`world.party`).

Doors and containers now use the same key lookup in the live inventory
(`actor.inv.items`). A party member searches the supplied party in
order. A nonmember can use only its own key. Consumption removes the
matched inventory entry and bag stores remain outside this port.
The browser route takes the authored `MISC4C` from Shelf 2 in AR0602.
`Door0601` consumes it on open, allowing the player to walk into
`Tran0601`.

## 7. `Door::TryPickLock` (`Door.cpp:310–315`)

`Door::TryPickLock` itself is only the delegation:

```
if (Highlightable::TryPickLock(actor, LockDifficulty, LockedStrRef, HCStrings::DoorNotPickable)) return;
SetDoorLocked(false, true);
```

The difficulty-100 refusal that earlier drafts put in Door's body is
`Highlightable::TryPickLock` (`Highlightable.cpp:171–183`), and it prefers the
door's authored string:

```
if (lockDifficulty == 100) {
    if (int(customFailStr) && customFailStr != ieStrRef::INVALID) DisplayStringName(customFailStr, ...SOUND|SPEECH);
    else DisplayMsgAtLocation(failStr, /* = HCStrings::DoorNotPickable */);
    return false;
}
```

so a door whose ARE `openFailureText` is set says _that_ rather than the
generic "not pickable" line, and strref 0 or `0xffffffff` fall back to
`HCStrings::DoorNotPickable` (67, not the container string).

Ported as `thieving.js tryPickDoorLock(door, …)` wrapping the shared
`tryPickLock` core (`mechanics/characters/thieving.md`) with `notPickableStr =
HC.DoorNotPickable` (67, not the container string) and `onUnlock =
door.setDoorLocked(false)`. The core's custom-fail branch (`:361–378`) uses
the door's ARE `openFailureText` (`Door::LockedStrRef`,
`AREImporter.cpp:985–986`) when set — the INVALID sentinel is the unsigned
`0xffffffff`, so the C++ `!= (ieStrRef)-1` test must reject `0xffffffff`
(are.js stores the unsigned fixed point). Triggers (`TRIGGER_UNLOCKED 0x57`,
`TRIGGER_PICKLOCK_FAILED 0x60`) land on the door at the call site. The BCS
**PickLock** action (§8) and the GUI Pick target mode both reach this core: a
Pick-mode door click runs `GameControl::TryToPick`
(`GameControl.js:2907–2923`), which queues `PickLock([-1])` or
`RemoveTraps([-1])` (`:2875`).

## 8. BCS actions (`Actions.cpp:2572–2591` / `2593–2610` / `2520–2569` / `2612–2654`)

- **OpenDoor** (`GameScript.cpp:839`): resolve the object; **null door ⇒
  return with NO `ReleaseCurrentAction`** (`:2576–2578`) — the script retries
  forever upstream; a quirk we keep (the runner just doesn't release). For an
  **actor sender**: `SetModal(MODAL_NONE)` (unmodeled) then
  `if (!door->TryUnlock(actor)) return;` — again **no release** on refusal
  (`:2583–2589`). Then `gid = Sender->GetGlobalID()` and
  `SetDoorOpen(true, false, gid, false)` — `playsound = false`, and the one
  caller that passes **`addTrigger = false`** (no open trigger on BCS open);
  release.
- **CloseDoor** (`GameScript.cpp:575`): same null-door and TryUnlock quirk
  (`:2597–2599`, `:2604–2606`), then `SetDoorOpen(false, false, 0)` — openerID
  0 and `addTrigger` **default true**, so BCS close _does_ queue
  harmlessclosed/closed. Release.
- **ToggleDoor** (`GameScript.cpp:834` as `"nidspecial9"` + `AF_BLOCKING`;
  no ACTION.ids name — an internal hack, table index 772;
  `Actions.cpp:2612–2654`): the engine's door-**use** action, queued only by
  `GameControl::HandleDoor` (`GameControl.cpp:2036–2064`) when the player
  left-clicks a door in normal target mode (`door->AddTrigger
(trigger_clicked 0x70, actor)` then `GenerateAction("NIDSpecial9()")` with
  `int0Parameter = door->GetGlobalID()`; Attack modal → `BashDoor`, Pick
  modal → `TryToPick`, illusion → return, `Cast`+spell → spell — see
  bcs-interpreter §13). Laws kept verbatim, differences from OpenDoor:
  the door is looked up **by global ID** in the sender's area
  (`GetDoorByGlobalID :2621`), a **null door RELEASES** (`:2622–2625`, unlike
  OpenDoor's retry), out of range **walks** instead of giving up
  (`MoveNearerTo(Sender, *p, 40, MNT::None) :2649–2650` — keep running; 40 is
  `MAX_OPERATING_DISTANCE`, tripled to 120 under `AREA_OVERRIDE`,
  `GameScript.cpp:53`,`:1743–1745`;
  MNT::None walk-that-never-started releases per the GSUtils law), and the
  **unlock refusal RELEASES** after saying so (`:2642–2643`): custom
  `LockedStrRef` under `DOOR_LOCKEDINFOTEXT` 0x8000 (`Door.h:33`, iwd2,
  ungated, `SOUND|SPEECH`) else `HCStrings::DoorLocked` under `FT_MISC`
  (`:2631–2635`), plus `trigger_failedtoopen 0xaf` (`Scriptable.h:182`,
  `:2636`) on the **door** with the actor gid. Success:
  `SetDoorOpen(!IsOpen(), TRUE, actorGID)` (`:2647`) — playsound TRUE and
  `addTrigger` default TRUE, the opposite of OpenDoor's trigger-less pass —
  then `SetWait(1)` before release (`:2652–2653`). Our sim: `action.int0`
  lookup in `owner.map ?? world.currentMap`; the iwd2 custom-string leg reads
  `door.flags & DOOR_LOCKEDINFOTEXT` + `door.openFailureText`.
- **PickLock** (`GameScript.cpp:844` `"picklock"` `AF_BLOCKING`, real
  ACTION.ids name; `Actions.cpp:2520–2569`): queued by
  `GameControl::TryToPick` (`GameControl.cpp:1824–1835`) for
  ST_DOOR/ST_CONTAINER when `!(Trapped && TrapDetected)` (else RemoveTraps;
  ST_ACTOR → PickPockets). Non-Actor or unresolved target → release
  (`:2523–2531`); **ST_DOOR already open → release, no message**
  (`:2539–2545`), pos/distance via `GetClosestApproach` (`:2546`);
  **ST_CONTAINER**: pos = container `Pos`, distance plain
  `Distance(Pos, actor)` with **no radius term** — the `Point×Scriptable`
  overload (`Core.cpp:36–41`; port `distance` in `core/Core.js`;
  `:2548–2551`), in contrast to BashDoor's container limb which subtracts
  the sender's radius (`Core.cpp:44`, `Actions.cpp:6620`); any other type
  → release (`:2552–2554`). In range, `TryPickLock` runs **only when
  `IsLocked()`** (`:2558–2561`) — door/container dispatch per §7 with the
  mount's strings (container custom fail = ARE `openFailureText` (`AREFormat.js:626`), else
  `HC.ContNotpickable`); beyond 40 px: same `MoveNearerTo` walk branch as
  ToggleDoor (`:2564–2566`). `SetWait(1)` + release (`:2568–2569`).
- **RemoveTraps** (`GameScript.cpp:894`, `Actions.cpp:2439–2518`): **landed
  round 74** — the full law is §12; door + container limbs ported, the
  ST_PROXIMITY/InfoPoint trap subsystem remains backlog (§10).

## 9. Who can change a door's state — there is **no** `Door::Trigger` auto-close

Upstream `Door` **does not override `Trigger()`** (nor has any timer):
`Door.h`/`Door.cpp` declare no such method and `Map::UpdateScripts`
(`Map.cpp:573–576`) does nothing more for a door than the base
`Scriptable::Update` — `Ticks++` and run the door's script
(`Scriptable.cpp:161–185`). A door therefore changes state only through:

- ARE boot → `SetDoorOpen(false, …, addTrigger=true)` (`AREImporter.cpp:424–428`);
- BCS actions OpenDoor (`:2572–2592`), CloseDoor (`:2593–2610`), ToggleDoor (`:2612–2655`),
  **SetDoorFlag** (`:2403–2437` — the page used to call this `SetDoorOpenState`, which exists
  nowhere in the tree) and unlock via PickLock/BashDoor. `SetDoorFlag` splits the two special
  bits out of the requested flag word — `DOOR_LOCKED` goes to `SetDoorLocked`, `DOOR_OPEN` to
  `SetDoorOpen` (`:2414–2421`) — then ORs or clears the remainder (`:2428–2432`), rewrites iwd2's
  `DOOR_KEY` request to `DOOR_TRANSPARENT` under `RULES_3ED` (`:2424–2426`) and re-runs
  `UpdateDoor()` only when transparency changed (`:2433–2436`).
- the GUI click path → `GameControl::HandleDoor` → ToggleDoor/BashDoor (above);
- BG1-only `TileMap::AutoLockDoors` (`RANDOM_BANTER_DIALOGS` gate,
  `TileMap.cpp:112–122`) — document-only, BG2 never runs it.

Doors "reopen" only because a script reacts to `trigger_opened`. (The round-70
docs called an open→auto-close `Door::Trigger` timer backlog; that claim was
wrong — corrected here and in `decisions.md` 2026-11-10 round 71.)

## 10. Deviations & backlog

- `BlockedOpen` (`Door.cpp:201–229`) and the `JumpActors` limb of
  `SetDoorOpen` (`:233–242`) are ported and pinned (`door-verify.test.js`,
  r1319). Actor-stamped impeded cells flag free actors with `DNJ_JUMP`. A
  closing door over them refuses and settles them with `JumpActors(false)`.
  `DOOR_SLIDE` or ForceOpen never blocks.
- The WED door tile overlay and wall stencils (`ToggleTiles :118–120`,
  `TileMap::UpdateDoors` → `Door::SetNewOverlay`) follow the door state
  (§3, §14; wall groups r1198).
- Sounds are played by the engine, including ToggleDoor's refusal `DS_OPEN_FAIL`/`DS_CLOSE_FAIL` (`Actions.cpp:2642–2644`, engine `ActionLinks.js`) and the pick-success `DS_PICKLOCK` (`Highlightable.js`).
- The GUI door click path landed in round 73: `Door::HitTest` (§11),
  `TileMap::GetDoor(Point)` (`TileMap.cpp:75–81`) ≡ `TileMap.getDoor(point)`
  (`core/TileMap.js:145–150`; the exact-`toOpen` pick is the separate
  `GetDoorByPosition`, `:83–94`), hover through `GameControl.getHoverObject`
  (`core/GUI/GameControl.js:578`) and the click handler `mouseDown` (`:73`),
  which issues the real opcodes.
  `Door::GetCursor` (`:330–353`) is ported (r1223): concealed secret doors
  show the area cursor, and Pick mode shows the trap, lock or stealth cursor.
- `RemoveTraps` landed round 74 (§12) for doors + containers. The remaining
  gap is the InfoPoint proximity-trap **entry point**: the port has the class
  (`TileMap.addInfoPoint` → `InfoPoint.fromARE`, `core/TileMap.js:99–121`) and
  the object-matching leg that resolves a proximity by script name
  (`getActorObject`, `core/GameScript/Matching.js:57–61`), but no proximity entry point —
  upstream's is `InfoPoint::Entered` (`InfoPoint.cpp:151–211`; the page used to call it
  `TriggerSpot`, which exists nowhere): it tests the outline or the `TRAP_USEPOINT`/
  `TrapLaunch`/`TalkPos` distances, refuses while `IF_INTRAP` is set (`:191–193`), skips a trap
  the actor is already disarming (`:195–198`), and on the `TRAP_NPC` side match calls
  `TriggerTrap` (`:130–148`) before marking the object (`:200–209`).
- Pick XP events (`kind:"xp"`) wait for `Game::ShareXP`
  (`Game.cpp:1228–1248`, port `Game.shareXP`, `Game.js:1228`; the page used to call it
  `PartyGiveXP`, which exists nowhere); the engine dispatch drops them too
  (the `picklock` and `removetraps` actions, `ActionLinks.js:6473,8064`) — as
  does the host UI path.
- `SetNewOverlay` and `DoorTrigger::StatePolygon` are ported and pinned:
  `Door.setNewOverlay` re-applies `ToggleTiles` on the new overlay
  (`core/Scriptable/Door.js:471–474`, `Door.cpp:304–308`) and
  `DoorTrigger.setState`/`statePolygon` pick the open or closed wall group and
  polygon (`core/Scriptable/Door.js:67–86`, `Door.cpp:27–50`), pinned by
  `batch288-tilemap-finish.test.js` and `door-verify.test.js`. What stays
  host-side is the WED _art_: ARE open/closed trigger polygons are the faithful
  ones and WED walls are `SetDisabled` stencils only (`Door.cpp:30–35`, viewport
  reset `:37–39`), so the overlay store is carried, not rasterised (§14).
- `TryDetectSecret` landed round 75 (§13, together with `Door::CanDetectTrap`
  and the Ctrl+D cheat path; full law in `mechanics/characters/thieving.md`). The
  `FindTraps` modal (`Actions.cpp:6025–6031` → `Modal::DetectTraps`) is a
  GUI cursor state only — upstream has no per-tick detector behind it — and
  the modal subsystem is backlog.
- EF_TARGETMODE is a host seam (`GameControl.resetTargetMode`,
  `core/GUI/GameControl.js:2571`, raised as `EventFlags.TARGETMODE`,
  `core/Interface.js:4825`), not a sim concept (rule 5: sim is model).

## 11. `Door::HitTest` and the cursor's `GetDoor(Point)` (round 73)

`Door::HitTest` (`Scriptable/Door.cpp:172–188`) — is the world point inside the
door's clickable region **for its current state**:

1. `Flags & DOOR_HIDDEN` → `false` (`:173–175`) — hidden doors never pick.
2. The current state's trigger polygon (`DoorTrigger::StatePolygon :42–50`:
   closed state's polygon when closed, open state's when open) — if present it
   wins and is a point-in-polygon test. ARE door records **do** carry both
   polygons: `openVerticesCount`/`openFirstVertex` and
   `closedVerticesCount`/`closedFirstVertex` index the area's shared vertex pool
   (`AREImporter.cpp:887–909`, `mechanics/resources/are-entities.md` §"Door"),
   and the importer builds a `Gem_Polygon` per non-empty count. The polygon test
   is the raster span lookup `Gem_Polygon::PointIn` (`Polygon.cpp:119–134`), not
   a query-time raycast; its raster covers `BBox.h - 1` rows (`Polygon.cpp:33–37`).
   Deviation: our importer drops a polygon with fewer than three vertices or a
   non-positive bbox (`Polygon.cpp:15–28` asserts upstream, so the C++ aborts).
3. Else the current state's bbox: `Flags & DOOR_OPEN ? OpenBBox : ClosedBBox`
   (`:183–187`), tested with `Region::PointInside` (`Region.h:139`), which is
   **half-open** (`x >= X && x < X+W`) — `Region.pointInside` (`core/Region.js:293`)
   matches verbatim.

`TileMap::GetDoor(const Point&)` (`core/TileMap.cpp:75–81`) scans the map's
doors **in ARE record order** and returns the first `HitTest` winner (overlaps
are resolved by record order, not depth). Our mirror: `TileMap.getDoor(point)`
(`core/TileMap.js:145–150`), called from `GameControl.getHoverObject`.

Cursor law (`GameControl::UpdateCursor`, `GameControl.cpp:1360–1420`):
`overMe = area->TMap->GetDoor(pos)` runs **before** the InfoPoint/container
overrides (`GameControl.cpp:1382` vs `:1392–1418`) — a door beats travel spots
and piles under the same pixel; a door that fails `Visible()` sets `overMe =
nullptr` **without falling through** (`GameControl.cpp:1385–1390`) — a hidden
door _swallows_ whatever is beneath it. Click law: an actor under the click
wins before `overMe` at all (`GameControl.cpp:2353–2356`,
`PerformSelectedAction`), else `ST_DOOR → GameControl::HandleDoor`
(`GameControl.cpp:2375–2376`). The full hover/menu/default
surface lives in [`interaction.md`](../interface/interaction.md) §9.

## 12. RemoveTraps — the trap-removal opcode (round 74)

`GameScript::RemoveTraps` (`core/GameScript/Actions.cpp:2439–2518`, registered
`GameScript.cpp:894` `"removetraps"` `AF_BLOCKING`; the disc's ACTION.ids has
exactly `28 RemoveTraps(O:Trap*)`). It is the engine action the GUI's
"Remove traps" verb queues — `GameControl::TryToPick` takes the RemoveTraps
limb only where `Trapped && TrapDetected` (`GameControl.cpp:1833`,
`docs/engine/mechanics/interface/interaction.md` §9), which is also the menu gate, so the
verb never fires on the silent limb below in practice.

- Non-Actor sender (`Actions.cpp:2442–2446`) and unresolved operand
  (`:2447–2451`) → release.
- **ST_DOOR**: `IsOpen()` → silent release (`Actions.cpp:2464–2468`);
  waypoint/distance from `GetClosestApproach(Sender, distance)` (`:2470`, §5);
  gate `flags = Trapped && TrapDetected` (`:2471`).
- **ST_CONTAINER**: waypoint = `container->Pos`, `distance = Distance(*p, Sender)`
  — the plain `Point×Scriptable` overload, **no radius term** (`Actions.cpp:2475–2476`,
  `Core.cpp:36–41`; same law as the PickLock container limb, §8); same gate (`:2477`).
- **ST_PROXIMITY** (`Actions.cpp:2479–2487`) → the trigger's `Pos` and
  `Distance(tar, Sender)`, gated by `Trapped && TrapDetected &&
CanDetectTrap()`, plus the unconditional `SetDisarmingTrap(globalID)`
  (`ActionLinks.js` RemoveTraps); default type → release (`:2488–2490`).
- `SetOrientation` toward the waypoint (`Actions.cpp:2492`) — visual, unmodelled.
- In range (≤ 40 px): `TryDisarm` runs **only when the trap gate holds**
  (`Actions.cpp:2493–2504`, switch by type); else a SILENT "no trap here"
  (`:2509–2511`) — no message, no trigger. Both paths then `SetWait(1)` +
  release **unconditionally** (`:2516–2517`) — unlike PickLock, whose pick
  itself is gated on `IsLocked()` but which shares this tail.
- Out of range: `MoveNearerTo(*p, MAX_OPERATING_DISTANCE, MNT::None)` + return,
  action stays running (`Actions.cpp:2513–2514`); a walk that never started
  (`InMove` false) releases — the GSUtils law (§8).
- The roll/triggers/messages law is `Highlightable::TryDisarm` — already
  ported as `thieving.js tryDisarm` (`mechanics/characters/thieving.md`: strict `skill+roll >
TrapRemovalDifficulty` after BG2 halving; success → `TRIGGER_DISARMED` 0x56
  - `Trapped=0` + DisarmDone under `DS_CONSOLE|DS_AREA` + XP +
    reset-target-mode; failure → DisarmFail + `TRIGGER.disarmfailed` 0x5f (`core/Scriptable/Scriptable.js:191`,
    queued at `Highlightable.js:407`) and
    the trap **springs** via `TriggerTrap` (`Highlightable.cpp:314`), spending a
    non-reset trap (`Trapped=0`, `:68–69`) and appending entered 0x4c +
    traptriggered 0x87 in that order (`:76–77`, LastTrigger law)).

The round-74 deviations (decisions.md 2026-11-10) are resolved:

- ST_PROXIMITY regions are InfoPoint Scriptables with global IDs. RemoveTraps
  keeps upstream's self-flagged waypoint (`Actions.cpp:2481–2483`) and sets
  `DisarmingTrap`. `InfoPoint.entered` (`InfoPoint.cpp:151–211`) honours it:
  the `IF_INTRAP` re-entry guard, the disarming-actor exception (`:196`), the
  `TRAP_NPC ^ IsInExtendedParty()` gate, then `TriggerTrap` (`:131–149`).
- `Highlightable.tryDisarm` grants `XP_DISARM` through `Game::ShareXP` and
  plays `DS_DISARMED` itself. The host no longer injects thieving tables.

## 13. Trap detection on doors — `CanDetectTrap` + `TryDetectSecret` + Ctrl+D (round 75)

Door half of the law; the full trap-detection law (virtual table,
`DetectTrap` roll, cheat-key routing, `FindTraps` modal) lives in
`mechanics/characters/thieving.md` — do not re-dig `Highlightable.cpp` / `GameControl.cpp`
for it.

- The IWD2 workaround `AREImporter.cpp:918–925` is part of the door read: two `ar6051` doors act as
  switches, so `AR6051_Lava_Switch` and `AR6051_Acid_Switch` get `DOOR_DETECTABLE` forced on with
  `trapDetect = 30` and `trapDetected = 0`, because the original checks the bit and no script sets it
  while the records arrive marked detected (upstream's own comment: "it's just bonkers"). Without the
  three writes both trap doors are invisible to detection and can never be disarmed (`R15-01`, r2105;
  pinned by `r2105-round15-pins.test.js`).
- `Door::CanDetectTrap` (`Door.cpp:137–142`): `(Flags & DOOR_DETECTABLE)
&& Trapped` — the trap-detection difficulty word is irrelevant to the
  door override. Ported as `Door.canDetectTrap()`; `thieving.js
canDetectTrap` duck-types the virtual (calls `obj.canDetectTrap?.()`
  first, else the container body).
- `Door::TryDetectSecret(skill, actorID)` (`Door.cpp:283–296`):
  secret-only, visible-bail, strict `skill > (signed) DiscoveryDiff`
  (signed wrap quirk kept), `DOOR_FOUND`, BG2 branch queues
  `trigger_detected (0x54)` with the **actorID**. Ported as
  `Door.tryDetectSecret()` returning the found verdict; `DS_FOUNDSECRET` plays through `playFoundSecret` (`Highlightable.js`), and the `HAS_EE_EFFECTS` branch is ported but dead on BG2.
- Callers: the Ctrl+D cheat key only (`GameControl.cpp:945–952`, behind the
  Ctrl modifier gate `:1153–1157` and `CheatEnabled()` `:886–888`), and the
  cursor law (`:1382–1390`) nulls `overMe` for invisible doors, which makes
  the `TryDetectSecret` leg unreachable in real play (finding requires an
  _unfound_ door; an unfound secret door is invisible, so it never becomes
  the hovered door). Hosted as the web host's Ctrl+D (deviation: debug web
  host ≡ cheats on); the hover swallow itself was already ported in
  `interaction.js hoverTarget` (round 73, §11).

## 14. Door tile art — where the pixels come from (round 85)

The engine never paints a door from a "door image"; doors are **overlay-0
cells of the WED tilemap** whose tile gains a second animation run:

- `WEDImporter::AddOverlay` (`WEDImporter.cpp:76–145`) builds each overlay's
  `TileMap` from the overlay's `TilesetResRef` TIS — for overlay 0 (the one
  that carries doors) this is the **same TIS as the floor**. Per cell
  (10 bytes at `TilemapOffset+(y·size.w+x)·10`): `startindex`, `count`,
  `secondary`, `overlaymask`, `animspeed`. `secondary == 0xffff` ⇒ the tile
  is just `GetTile(indices)`; otherwise `GetTile(indices, &secondary)`
  (`TISImporter.cpp:54–79`) loads a **parallel single-tile index per cell**
  as the second run, so `secondary` is one tile index, not a list.
- **The WED door record is 26 bytes (`0x1A`), one per door.** `GetDoorIndices` seeks
  `DoorsOffset + i·0x1A` and reads, in order: short name 8 B, `DoorClosed` 2 B,
  `DoorTileStart` 2 B, `DoorTileCount` 2 B, `OpenPolyCount` 2 B, `ClosedPolyCount` 2 B,
  `OpenPolyOffset` 4 B, `ClosedPolyOffset` 4 B (`WEDImporter.cpp:227–244`). The tile cells
  are a separate table, reached at `DoorTilesOffset + DoorTileStart·2` and `DoorTileCount`
  entries long (`:247–249`), so a door's art is a **range of 16-bit tile indices**, not an
  image — which is why §14's painting is an overlay-cell edit.
- The tile object is `Tile { anim[2] }` and `GetAnimation() = anim[tileIndex]
?: anim[0]` (`Tile.h:18–50`). `Door::ToggleTiles` (`Door.cpp:103–124`)
  writes `tileIndex = State ? !closedIndex : closedIndex` (logical not ⇒ 0/1) on the door's
  cells ⇒ the open variant shows iff `open XOR closedIndex`, where
  `closedIndex` is the WED door record's `DoorClosed != 0`
  (`WEDImporter.cpp:238,251`; flipped for `REVERSE_DOOR` at
  `AREImporter.cpp:912–916`; stored as an `int` at `Door.h:65`).
- `TileOverlay::Draw` (`TileOverlay.cpp:21–59`) blits
  `tile.GetAnimation()->NextFrame()`, and `Map::DrawMap` draws overlays
  **after the floor and before sprites** (`Map.cpp:977`) — door art paints
  over the baked floor, under actors.
- ARE↔WED pairing is by **short name** (`GetDoorIndices`,
  `WEDImporter.cpp:219–252`, called from `AREImporter.cpp:912–915`); a door
  with no WED twin logs `Found door without WED entry!` and gets no tile
  loop. The demo fixture shows it live: AR0100's ARE door `SWIRDOOR` has no
  WED twin (its WED door `DOOR0001` carries `DoorTileCount 0`).
- BG1-only suffix law: `AddOverlay` appends `'N'` to the TIS resref under
  ExtendedNight (len==6) and `'R'` for rain, rolling back when the TIS is
  missing (`WEDImporter.cpp:96–117`). BG2 day areas never hit it — our
  `wed.overlays[0].tileset` is used verbatim.

**Port:** `Door.toggleTiles` (`core/Scriptable/Door.js`, `Door.cpp:103–124`)
sets each door tile's `tileIndex` in place, and the map draw reads
`anim[tileIndex]` the next frame; the drawing law is in
[map rendering](../presentation/map-rendering.md). The first port's
composite-over-baked-floor approach and its colored debug outlines are
[archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/doors-web-host-art.md).

## 15. Door accessors (round 662, Batch 285)

Pinned by `batch285-door-accessors.test.js`:

- `SetName(name)` (`Door.cpp:127–130`) sets the door's `ID` (its script name).
- `SetTiles(tiles)` (`Door.cpp:132–135`) replaces the door's tile-index array.
- `GetClosestApproach(src)` (`Door.cpp:352–363`) returns the nearer of the two
  `toOpen` approach points to `src`, as `{ point, distance }` (the upstream
  `unsigned int& distance` out-param becomes the returned object). A tie keeps
  the first point (`dist1 > dist2` is the only swap condition); distance is the
  truncated Euclidean `Distance` (`Core.js distance`).

`OpenTriggerArea`/`ClosedTriggerArea` return `DoorTrigger::StatePolygon(true/false)`.
`ImpedeBlocks`/`BlockedOpen` paint the searchmap and flag jumping actors, and
`SetNewOverlay` re-applies `ToggleTiles` on the new overlay. All are ported
and pinned (r1223, r1319).

## Active engine door import and browser interaction

The active engine now mounts ARE doors with authored flags, names, bounds,
impeded search cells, lock/trap data, scripts and dialogue
(`AREImporter.cpp:802–993`). It reapplies each authored open state at load
(`:424–428`) so `Door::UpdateDoor` paints the corresponding collision cells
(`Door.cpp:57–99`). The browser projects the engine door state for its art and
queues `NIDSpecial9` for a selected party member instead of changing a
host-owned door flag (`GameControl.cpp:2036–2064`, `Actions.cpp:2612–2654`).
Door tile art remains a host raster projection.

The importer reads impeded coordinates directly as search-map cells
(`AREImporter.cpp:935–947`). `Door::BlockedOpen` converts each cell into a
world rectangle at its tile origin and checks the search-map actor bits
(`Door.cpp:201–229`). The map includes eligible actors whose position falls
within the rectangle or whose circle covers its origin (`Map.cpp:2194–2208`).
It marks actors without an existing `IE_DONOTJUMP` value for the door's
subsequent `JumpActors` call.

The WED importer builds one shared polygon table containing the ordinary wall
polygons and every door polygon. Door open/closed polygon offsets identify
contiguous slices of that table, and wall spatial groups reference the same
objects by index (`WEDImporter.cpp:192–217,255–279,352–407`). ARE loading
matches the WED entry by short name and gives its open and closed polygon groups
to `DoorTrigger` alongside the ARE trigger outlines (`AREImporter.cpp:911–933`).
This identity matters: changing a door's state disables its inactive group, so
the wall stencil's spatial groups observe the very same polygon objects
(`Door.cpp:27–40`). The engine constructs the full table and binds its door
groups after importing the ARE entities; it then applies each already-loaded
door state to those groups. Day/night tile replacement leaves those initial
wall groups intact, matching `AREImporter.cpp:410–429`.

On-disk `WF_HOVER` stores two leading baseline points; the runtime polygon
uses `WF_BASELINE` instead, and PST sets `WF_COVERANIMS` for every wall
(`WEDImporter.cpp:305–347`). The importer passes the WED polygon header's
authored bounding rectangle to `WallPolygon`, rather than recalculating it from
the vertices (`WEDImporter.cpp:286–301,335–340`).

The demo-disc opening test checks that Imoen's `DOOR11` script operand resolves
ARE's `Door11`, opens it, unlocks and opens `Cell03`, clears its closed-door
search bits, and reaches the rescue dialogue. A selected reply closes the
conversation, the protagonist walks out of the cell, and the same engine door
can be closed with the player door-use action. Named object lookups
use case-insensitive `ieVariable` equality (`ie_types.h:103`,
`Strings/CString.h:184–189`); earlier claims in this spec that it was
case-sensitive were incorrect.

## Door state-machine law (round 1223, verified)

**DoorTrigger (Door.cpp:22–50)** — open wall group is disabled when the door is
**closed**, closed walls disabled when open (:30–35); `SetState` always forces
`map->ResetStencilViewport()` (:39) or the wall changes never reach the screen.
`StatePolygon(open)` picks open/closed trigger polygon (:42–50).

**ImpedeBlocks (Door.cpp:57–63)** — repaint = `QuerySearchMap(p) & NOTDOOR | value`
where `NOTDOOR = ACTOR | AREAMASK` (TileProps.h:32–40): terrain bits
(PASSABLE/TRAVEL/NO_SEE/SIDEWALL) and actor stamps **survive**; only the door
bits are stripped. Since `IMPASSABLE = 0`, painting IMPASSABLE over a PASSABLE
cell leaves PASSABLE set — the door law relies on the stencil/walls for the
blocked look, the searchmap only clears door bits (pinned r1223).

**UpdateDoor (Door.cpp:65–101)** — trigger state + outline; `Pos` = outline BBox
center (:68–73, SetPos keeps SMPos); paint split: transparent door paints
`DOOR_IMPASSABLE` only, opaque paints `DOOR_OPAQUE|DOOR_IMPASSABLE` (`:79–85`; the bits are `TileProps.h:33–38`);
open → closed cells IMPASSABLE / open cells pmdflags, closed → mirror (`:86–92`);
linked InfoPoint gets/clears `INFO_DOOR` (:95–99).

**SetDoorOpen (Door.cpp:231–272)** — with playsound: `BlockedOpen(Open,0)` on a
_close_ refuses (JumpActors(false), door stays open, :236–242); else
JumpActors(true). Trigger: Trapped → `opened/closed` (0x52/0x53), else
`harmlessopened/closed` (0x9d/0x9e). Auto-unlock on open only when `Ticks > 0`
and neither `REVERSE_DOOR` nor `RULES_3ED` (:257–261 — fresh loads and IWD2.9/PST
keep locks). ToggleTiles → UpdateDoor → `SetEventFlag(EF_TARGETMODE)`
(`Interface.h:166`, the flag itself 4096). No-area guard is a rule-12 port
addition (`Door.cpp:233` assumes a current area).

**SetDoorLocked (Door.cpp:144–161)** — idempotent both directions (:146/:156);
PST `REVERSE_DOOR` **closes** on lock (:150–151, Dead Nations commit 4a3e1cb4ef);
sounds (Lock/UnLock) only with playsound + non-empty resref (:152/:158).

**GetCursor (Door.cpp:327–350)** — invisible door: None mode → **area cursor**
(no secret-door giveaway; iwd AR0610 puzzle door is walkable+secret), other
modes → `lastCursor | IE_CURSOR_GRAY` (:330–337); Pick: trap → TRAP, locked →
LOCK, else STEALTH|GRAY (`Door.cpp:341–346`); otherwise the door's own
`Cursor` (`:349`).

**TryDetectSecret (Door.cpp:283–296)** — secret AND still invisible only;
`skill > (signed) DiscoveryDiff` **strictly**; sets DOOR_FOUND, plays
DS_FOUNDSECRET (Hits channel); EE games fire `secreddoordetected` (0x100) with
GetGlobalID, classic fires `detected` (0x54) with actorID (:290–293).

**TryBashLock (Door.cpp:317–324)** — HCStrings **strref indices**, not names
(DisplayMessage::StrRefs maps HCStrings→TLK via strings.2da, DisplayMessage.cpp:
112–118): fail path `DoorBashFail` (89); success `DisplayMsgAtLocation(
DoorBashDone=88, FT_ANY, actor, actor, XPCHANGE)` (:321), unlock-with-sound
(:322), `DOOR_BROKEN` (:323). Containers: `ContBashFail(91)`/`ContBashDone(90)`,
default color, **no** broken flag (Container.cpp:142–145). JS r1223 bug fix:
both files passed string names — real DisplayMessage path silently resolved
nothing (rule-12 class).

**dump (Door.cpp:365–385)** — DEBUG log: id/position `(x, y)`
(`Region.h:259–262`)/open/locked+difficulty/trapped+diff/permanent+detectable
(only when trapped)/secret+found/script(NONE)/key+removed/dialog.

Pinned in `packages/engine/test/door-verify.test.js`.
