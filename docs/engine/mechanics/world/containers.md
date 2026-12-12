# Ground containers (ARE CONTAINER blocks)

Law source: `_blobs_/gemrb-master/gemrb/` — `core/TileMap.cpp`, `core/Map.cpp`,
`plugins/AREImporter/AREImporter.cpp`, `core/Interface.cpp`, `core/GameScript/Actions.cpp`,
`core/Scriptable/Container.{h,cpp}` and `core/Scriptable/Highlightable.{h,cpp}`.
Implementation: `packages/engine/src/core/Scriptable/Container.js` and its live
`Highlightable.js` base, mounted by the engine ARE importer and map registry. The
`packages/sim` paths mentioned below are archived historical references, not the live engine.

## 1. Containers are map entities, not items

ARE **ITEM blocks** (20 B each) are never "items on the ground" on their own — they are
**container contents**: `AREImporter.cpp:790` does `c->AddItem(core->ReadItem(str))` for the
`itemIndex..+itemCount` slice of every CONTAINER block. Ground items are CONTAINER blocks of
type `IE_CONTAINER_PILE` (`TileMap.h:16`, value 4). A pile's ARE block carries no outline: its
bounding box is synthesized around the position — `AREImporter.cpp:755–766` uses
`pos-7,-5, 16×12` (`core/are.js` applies the same fallback when `w<=0||h<=0`).

`Map::AddContainer` (`Map.cpp:3262–3275`) just appends; ownership/`globalId` bookkeeping is
GemRB-internal.

## 2. Picking a container — `TileMap::GetContainer` (`core/TileMap.cpp:175–197`)

Scan in **insertion order** (first hit wins); for each container:

1. `type != -1 && type != containerType` → skip (door/container/pile filtering).
2. Test `bbox.PointInside(pos)` first; then:
   - pile (`containerType == 4`): if `type == -1 && !inventory.GetSlotCount()` → **skip empty
     piles**; otherwise a bbox hit is a hit (no outline exists).
   - outlined container: hit requires `outline->PointIn(pos)` (polygon, not bbox).
3. First surviving container wins.

`gd::Rect::PointInside` is **half-open** (`x >= x0 && x < x0+w` — vendored GDALib header, not
in the GemRB checkout; documented inline in `containers.js` `inBBox`). The polygon test is
even-odd raycast with strict `<` on the crossing (`pointInPolygon`).

## 3. Flags (`core/Scriptable/Container.h:19–24`, held in `block.flags`)

| flag            | value   | meaning                                                                                         |
| --------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `CONT_LOCKED`   | 1       | needs key/lockpicking/bash to open                                                              |
| `CONT_RESET`    | 8       | scripts may close/reset the container                                                           |
| `CONT_DISABLED` | 32\|128 | broken apart — not pickable; BG2 and PST use different bits, non-overlapping (`Container.h:24`) |

`GroundContainer` (our wrapper) adds only `opened` (state we own; GemRB tracks it inside the
`Container` Scriptable) and copies the ARE fields the interaction layer needs (`lockDifficulty`,
`trapped`, `trapDetected`, `trapDetection/RemovalDifficulty`, `keyResRef`, `openFailureText`,
`launchPos`, `script`, `name`, `bbox`, `polygon`).

## 4. Random treasure at mount time

Container contents may name **random treasure tables** (ITM resrefs like `RNDTRE01`). GemRB
resolves them inside `ReadItem` (`Interface.cpp:3229` → `ResolveRandomItem :3407`) at load —
we resolve at ARE mount (area-boot), same moment, same semantics. A null resolution is dropped.

- `randitem.2da` row for the resref: `cl = atoi(ColumnName(0))`. `cl < 1` → the resref **is** a
  table name: `ReadItemTable(ref, "")` keyed by row name. `cl >= 1` (BG2: 5) → up to 5 treasure
  families from rows `tab[2+i][difflev]`, each `ReadItemTable(name, rowName(2+i))`
  (`Interface.cpp:3190` `ReadRandomItems`). `difflev` = "Nightmare Mode" var (0 outside dreams).
- `ReadItemTable` (`Interface.cpp:3158`): key = `prefix + pad2((j+1) % 100)` (uppercase; no
  prefix → row name), value = the **whole row**; `label = atoi(ColumnName(0))`.
- `ItemList` ctor (`Interface.h:132–138`): `WeightOdds = (refs.size() & 1) && label == 2`.
- `ResolveRandomItem` (`Interface.cpp:3407`), 10 attempts:
  - non-key entry → `GetItem(resref, true)` (must exist → our `hasItem` probe on the scheduler);
  - pick from row: `WeightOdds ? Roll(2,(N+1)/2,-2) : Roll(1,N,-1)`;
  - `"UP"` (IWD) + key ending `_` → fail; `*`-split → stack, `Usages[0] = 1+Roll(die)-1`;
  - all-digit single part → **gold** into `GoldResRef` (`QueryField(0,0)` of the row, i.e.
    `MISC07`) `Usages[0] = amount`; `no_drop` row → fail (BG2 has no `UP` rows).
- `ReadItem` (`Interface.cpp:3229`): resref8, expired byte, 3×word usages, flags dword — matches
  the ARE ITEM block decode in `core/are.js`.

BG2 census: `randitem.2da` GOLD→`MISC07`; RND→`5`; RNDTRE→`RNDTREAS` etc. `RNDTREAS` col0 =
`"1"` → WeightOdds false. AR0602: 42 containers, 0 piles (disc census).

## 5. Deviations

- `GroundContainer.opened` is ours; GemRB keeps open state in the `Container` Scriptable and
  `OpenContainer` (`GameControl.cpp:2040`) also needs the inventory/trade window (unported).
- Random resolution needs an `hasItem` existence probe (scheduler `.itm` lookup); GemRB has the
  full `GameScript::Items` registry.

## 6. Deferred edges

Trap rolls (`DetectTraps`/`RemoveTraps` — `slttrap.2da` DCs), `TryPickLock` (`Container::TryPickLock` `Container.cpp:133–138`, `Highlightable::TryPickLock` :171), `CONT_RESET` scripting, door item lists, `MergePiles`/`AddItemToLocation`,
item pickup sounds, `SanitizeCharges`/`SanitizeItem`, `ResolveExpiry`, container area-scripts,
ground-icon BAM drawing (cap 3 — `MAX_GROUND_ICON_DRAWN`, `Scriptable.h:27`; frame (0,0)
`Container.cpp:128 GetBAMSprite(itm->GroundIcon, 0, 0)`).

## 7. Lock bashing — `TryBashLock` (round 69, landed)

`tryBashLock(container, {actor, rng, tables, feedback, strings})`
(`sim/thieving.js`) = `Container::TryBashLock` (`Container.cpp:140–145`) over
`Highlightable::TryBashLock` (`Highlightable.cpp:134–167`, BG2 branch):
STR bonus via `GetStrengthBonus(2, IE_STR, IE_STREXTRA)` (`mechanics/characters/stat-modifiers.md`),
`LuckyRoll(1, 10, bonus, 0)`, fail iff `roll < LockDifficulty ||
LockDifficulty == 100`; fail → `ContBashFail` display (FT_ANY, XPCHANGE),
nothing else; success → `TRIGGER_UNLOCKED` (0x57) queued **on the container**
(unqualified `AddTrigger` lands on `this`, `:160`), `CONT_LOCKED` cleared
(`SetContainerLocked(false)`, `Container.cpp:83–88`), `ContBashDone` display,
`ResetTargetMode()` via `{kind:"ui", action:"reset-target-mode"}` host seam.
The shared body with the door variant (`tryBashDoor`,
`mechanics/scripting/bcs-interpreter.md` §13) is `highlightableBash`. The UI path is
unchanged: `interaction.js` still offers the bash menu entry, `apps/web`
routes the returned display events through `game.onDisplayString`.

### Engine boot container registry

The game loop opens and closes the container window through the GUI script
engine with no arguments (`Interface.cpp:1959–1967`). The bound Container
module obtains its services from its binding; it does not receive the dialogue
module's services. The same dispatch applies to the bound MessageWindow module.

BG2:EE Quick Loot uses action-bar control 63 (`ActionsWindow.py:1322–1325`).
`ConsolidateLoot` collects explored ground piles at the selected PC and issues
`UseContainer()` (`GUIScript.cpp:7989–8011`, `Map.cpp:3195–3240`).
Window 8 shows the current pile on the left and the selected PC's occupied
backpack slots on the right. Clicking either side transfers the pictured
entry and refreshes the counts. Done and Escape release the container through
the game loop and reveal the action and message panes (`Container.py:23–105,
107–272`). The stock HUD test exercises the authored GUIW10 controls, original
arrow data and the transfer in both directions. The port verifies that the
container and its window are available before hiding the two HUD panes, and
releases container access when the window fails to load.

`AREImporter::GetContainer` (`AREImporter.cpp:703–800`) registers each
container on the map, attaches its position, lock/trap state and key, copies
its item records to the container's own inventory, and attaches its script.
`Map::AddContainer` (`Map.cpp:3262–3275`) assigns its script name and map.
`Inventory::AddItem` immediately recalculates weight, loading each uncached
item's ITM silently and releasing the item cache reference after reading its
weight; a failed lookup sets that slot's weight to zero
(`Inventory.cpp:130–170`). Container and ground-pile inventories therefore
need the same live `GameData` lookup and release services as actor inventories.
The active engine boot imports these fields and item instances and prefetches
container scripts and item resources. The temporary host's loot panel reads
the same inventory. Polygon-based interaction, full script services, and the
remaining door and info-point import are still to be wired and checked.

## 8. Engine verification sweep (2026-11-26)

`Container` and the shared `Highlightable` methods were rechecked against
`Container.{h,cpp}` and `Highlightable.{h,cpp}` and pinned in
`batch65-container.test.js` / `batch63-highlightable.test.js`.

- `Container.h:52` declares `Point toOpen;` without an initializer. The `Point`
  default constructor is `(0,0)` (`Region.h:31`), not `(-1,-1)`; the port's
  sentinel default was corrected. The inventory is `IE_INV_ITEM_HEAP` and the
  three ground-icon slots start null (`Container.h:46–53`).
- `DrawingRegion` (`Container.cpp:29–43`) starts as a zero-size region at
  `Pos`. Each icon frame's **frame origin** is subtracted from `Pos`
  (`Pos.x - Frame.x`, `Pos.y - Frame.y`), then all resulting rectangles are
  unioned; it is not a simple sum of frame widths.
- `Draw` (`Container.cpp:45–62`) translates `Pos - viewport.origin`. An
  unhighlighted icon temporarily sets palette index 1 (the outline color) to
  transparent for the blit and restores it afterwards; a highlighted blit does
  not touch the palette.
- `dump` (`Container.cpp:148–166`) uses the upstream `Point` stream formatter,
  so the position line is `Position: (x, y)` (`Region.h:259–262`), never
  JavaScript's `[object Object]`.
- `GetCursor` (`Container.cpp:64–81`) checks a visible trap before the locked
  state in Pick mode. `TryUnlock` (`Container.cpp:168`) returns true when
  already unlocked and otherwise delegates with `removeKey=false`; opening a
  container never consumes its key.
