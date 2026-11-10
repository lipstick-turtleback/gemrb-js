# Door open/close law

**Status: ported (round 70)** — `packages/sim/src/doors.js` (`Door` model) +
`packages/sim/src/searchmap.js` (`paintDoor`) + `packages/sim/src/thieving.js`
(`tryPickDoorLock`) + `packages/sim/src/script-actions.js` (`OpenDoor` /
`CloseDoor`), booted by `packages/sim/src/area-boot.js`; tests
`packages/sim/test/doors.test.js` + `packages/sim/test/pathfinder.test.js`.
All cited lines are GemRB master (oracle `_blobs_/gemrb-master/gemrb/`).
The ARE record layout and the `TryBashLock`/`BashDoor` law live in
`specs/are-entities.md` §3.10 and `specs/bcs-interpreter.md` §13; this file
covers the **state machine**: opening, closing, searchmap repaint, InfoPoint
linking, unlocking, picking, and the two BCS actions.

## 1. `Door::SetDoorOpen` — the entry point (`Door.cpp:231–272`, `Door.h:98`)

```
SetDoorOpen(Open, playsound, openerID, addTrigger = true)
```

Execution order matters; every limb below is verbatim upstream order:

1. **BlockedOpen/JumpActors limb** (`:233–242`): a door flagged
   `IE_DONOTJUMP_2` (BlockedOpen) refuses, or jumps actors out via
   `JumpActors`. **Unmodeled deviation** — neither the ARE BlockedOpen flag
   mapping nor `JumpActors` is ported; the limb is skipped.
2. **Trigger leg, before any state change** (`:241–246` open / `:260–266`
   close): `if (addTrigger) AddTrigger(trapped ? trigger_opened(0x52) :
   trigger_harmlessopened(0x9d), openerID)` — and symmetric
   `trigger_closed(0x53)` / `trigger_harmlessclosed(0x9e)` for close. The
   harmless ids are `Scriptable.h:173–174`; trapped pair `:154–155`.
   `param1` = the opener's **global ID**.
3. **Auto-unlock on open only** (`:255–257`):
   `if (!REVERSE_DOOR && !RULES_3ED && Ticks > 0) SetDoorLocked(false, playsound)`
   — BG2 flips neither flag ⇒ **any opening of a locked door unlocks it, but
   only when `Ticks > 0`**, which is exactly why the ARE load pass (below)
   keeps locked doors locked. Note the nesting: it sits **inside the open
   branch but outside the `addTrigger` guard** — the BCS `OpenDoor` (which
   passes `addTrigger = false`) still auto-unlocks.
4. `ToggleTiles(Open, playsound)` (`:118` — see §3), then `UpdateDoor()`
   (`:122` — see §2), then `SetEventFlag(EF_TARGETMODE)` (`:271`), which
   makes the mouse cursor forget a door cursor it may be showing. Our seam:
   `setDoorOpen` returns `{ events }` including
   `{ kind: "ui", action: "reset-target-mode" }`; the caller hosts it via
   `world.onResetTargetMode?.()` (the boot pass drops the event — boot
   happens before any cursor state exists).

`Door::SetDoorLocked` (`:144–160`) only flips the `DOOR_LOCKED` flag (and
plays `DS_KEYOPEN` on unlock with `playsound`; sound unported) and is
idempotent per state.

## 2. `Door::UpdateDoor` — position, paint, InfoPoint (`Door.cpp:65–101`)

Called on every state change and by the map tick (`Map.cpp:574–576`; our
`Door` inherits `Scriptable::update` so `Ticks++` happens —
`Scriptable.cpp:155–163`).

- **Position** (`:70–75`): the door's `Pos` = center of the **current state's
  polygon outline** bbox, with **integer halves** (`ieWord` arithmetic):
  `pos = bbox.xy + ((bbox.w / 2) | 0, (bbox.h / 2) | 0)` — a 37 px wide door
  centers at +18, not +18.5. Only computed `if (outline)`; doors whose state
  polygon pool is empty keep the last position (our ctor seeds from
  `closedBBox` — the WED polygon stand-in from round 69).
- **Paint flags** (`:76–79`): `pmdflags = TRANSPARENT ? DOOR_IMPASSABLE(32)
  : DOOR_OPAQUE(16)|DOOR_IMPASSABLE(32) = 48` (`TileProps.h:34–35`).
- **Repaint** (`:80–90`): the **opposite state's** impede-blocks are cleared
  to `IMPASSABLE(0)` and the **current state's** are painted `pmdflags`, via
  `ImpedeBlocks` per cell. Open door ⇒ closed cells cleared, open cells
  painted; closed ⇒ the reverse. (Upstream `Door.cpp:57–63` `ImpedeBlocks`
  is `tmp = QuerySearchMap(p) & NOTDOOR(207); Paint(p, tmp | value)` — we
  keep the equivalent split: `searchmap.base[]` holds terrain ∪ door bits and
  `current[] = base | actor stamps`, so `paintDoor` masks the door mask
  `0x30` out of `base` and ORs the new value in, leaving terrain and stamps
  untouched.)
- **InfoPoint link** (`:91–98`): if the door has `LinkedInfo`, look up
  `map->GetInfoPoint(linkedInfo)` and set `INFO_DOOR` (2048,
  `Scriptable.h:59`) on it while **closed**, clear it while **open**.
  `TileMap::GetInfoPoint` (`TileMap.cpp:307–316`) is an **exact script-name
  match** (case-sensitive, `ieVariable` 32 B). Names come from the ARE both
  ways through `MakeVariable` (`AREImporter.cpp:988` + the InfoPoint import)
  = strip whitespace, keep case, cap 32 B ⇒ our compare applies
  `.replace(/\s/g, "").slice(0, 32)` to both sides and is faithful.
  `INFO_DOOR` is the flag that makes the linked InfoPoint's cursor appear
  only when the door is open (round 69 record row §3.10; cursor projection
  pending with the click path).

## 3. `Door::ToggleTiles` (`Door.cpp:103–124`)

Flips the `DOOR_OPEN` flag (`:123`:
`Flags = (Flags & ~DOOR_OPEN) | (State == !REVERSE_DOOR)` — BG2: open state
⇒ flag set) and plays the open/close sound **from `toOpen[0]`** (`:109–116`)
when `playsound` and the sound ResRef is non-empty. The WED door-tile
overlay + wall-stencil swap (`:118–120`, `Map::GetMap()->UpdateDoors`) is a
**deviation-deferred**: WED door indices are not ported, so tile art stays
static. We surface the sound as `{ kind: "sound", resRef, pos: toOpen[0] }`
for the host (audio unported).

## 4. Door-blocking semantics (`PathFinder.cpp`)

- **Movement**: `DOOR_IMPASSABLE` **does block A\*** — `:245` treats
  `GetBlockedTile & (DOOR_IMPASSABLE|SIDEWALL)` as a wall, and the goal /
  neighbor tests at `:753/:786/:844` reject `DOOR_IMPASSABLE|ACTOR|SIDEWALL`.
  SEARCH_MAP_FIXUP (`:846` area) is our `pathfinder.js:336–337`:
  door/actor bits clear PASSABLE, `DOOR_OPAQUE ⇒ SIDEWALL`.
- **Line of sight**: only `SIDEWALL` blocks rays after fixup
  (`:756/:789`) — that is **because** fixup rewrote `DOOR_OPAQUE` to
  SIDEWALL, i.e. an opaque closed door blocks sight, a TRANSPARENT closed
  door (all BG2 outdoor doors, §record) does not.

## 5. Load-time paint (`AREImporter.cpp:415, 424–428`)

ARE import does `oldOpen = !!(Flags & DOOR_OPEN)` then
`door->SetDoorOpen(oldOpen, false, 0)` — **addTrigger defaults true**, so
every booted door queues `trigger_harmlessclosed`/`trigger_closed` (or the
opened pair) on itself before the world ticks; `Ticks == 0` skips the
auto-unlock limb, so **a locked ARE door stays locked at boot**. Pinned on
AR0700: 8 doors boot closed, each with exactly one queued `0x9e`
(harmlessclosed, param1 0), `Door0708` still `isLocked()`, and each linked
`Tran070N` InfoPoint carries `INFO_DOOR`.

## 6. `Door::TryUnlock` (`Door.cpp:274–281` + `Highlightable.cpp:81–131`)

Unlocked ⇒ `true` immediately (`:276`). Otherwise
`Highlightable::TryUnlock` (`:81–131`) scans the actor **and its party**
(`Actor::InParty`, `:84–90`) for an `ieVariable`-match of the door's
`keyResRef` (`HasItemCore`, case-insensitive `:82`). On success: if the
door flags `DOOR_KEY` (1024) the key is consumed (`:279` — BG2's
`REVERSE_DOOR` is off, so the flag decides; key-bag
`RemoveStoreItem` bookkeeping unmodeled). No key ⇒ `false` (`:130`). The
BCS actions call it with the sender's `party` (`world.party`).

## 7. `Door::TryPickLock` (`Door.cpp:310–315`)

```
if (LockDifficulty == 100) { DisplayMessage(HCStrings::DoorNotPickable); return false; }
if (Highlightable::TryPickLock(...)) SetDoorLocked(false, true);
```

Ported as `thieving.js tryPickDoorLock(door, …)` wrapping the shared
`tryPickLock` core (`specs/thieving.md`) with `notPickableStr =
HC.DoorNotPickable` (67, not the container string) and `onUnlock =
door.setDoorLocked(false)`. The core's custom-fail branch (`:361–378`) uses
the door's ARE `openFailureText` (`Door::LockedStrRef`,
`AREImporter.cpp:985–986`) when set — the INVALID sentinel is the unsigned
`0xffffffff`, so the C++ `!= (ieStrRef)-1` test must reject `0xffffffff`
(are.js stores the unsigned fixed point). Triggers (`TRIGGER_UNLOCKED 0x57`,
`TRIGGER_PICKLOCK_FAILED 0x6f`) land on the door at the call site; UI door
picking (a door click path) is pending — only the BCS action consumes it so
far.

## 8. BCS actions (`Actions.cpp:2572–2592` / `2594–2611`)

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
  (`:2598–2600`, `:2605–2606`), then `SetDoorOpen(false, false, 0)` — openerID
  0 and `addTrigger` **default true**, so BCS close _does_ queue
  harmlessclosed/closed. Release.

## 9. Deviations & backlog

- BlockedOpen / `IE_DONOTJUMP_2` / `JumpActors` limb skipped (`Door.cpp:233–242`).
- WED door tile overlay + wall stencils (`ToggleTiles :118–120`,
  `Map::UpdateDoors`) deferred — world art is not repainted on open/close.
- Sounds returned as events; audio host unported.
- `Door::Trigger` open→auto-close/reset timers, `SetNewOverlay`,
  `DoorTrigger::StatePolygon` WED overlay/stencil distinction
  (`Door.cpp:47–50` — ARE open/closed trigger polygons are the faithful
  ones; WED walls are `SetDisabled` stencils only): backlog.
- `TryDetectSecret` (`Door.cpp:283–297` — `DOOR_SECRET` gates, `skill >
  DiscoveryDiff` finds it, queues `trigger_detected` (0x51)): pending
  `DetectTraps`. `Door::Visible` (`:299–302`, the
  `!DOOR_SECRET || DOOR_FOUND` + `!DOOR_HIDDEN` gate) ported as `visible()`.
- EF_TARGETMODE is a host seam (`world.onResetTargetMode`), not a sim
  concept (rule 5: sim is model).
