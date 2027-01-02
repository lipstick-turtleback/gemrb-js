# Ground containers (ARE CONTAINER blocks)

[Executable tests](../../test/world/containers.test.js) · [Wiring and polygons](../../test/world/containers.wiring.test.js) · [AR0602 census](../../test/world/containers.are0602.test.js) · [Locks, flags and traps](../../test/world/containers.locks.test.js) · [Doors](doors.md) · [ARE entities](../resources/are-entities.md) · [Thieving](../characters/thieving.md) · [Specification](../index.md)

Law source: `_refs_/gemrb-master/gemrb/` — `core/TileMap.cpp`, `core/Map.cpp`,
`plugins/AREImporter/AREImporter.cpp`, `core/Interface.cpp`, `core/GameScript/Actions.cpp`,
`core/Scriptable/Container.{h,cpp}` and `core/Scriptable/Highlightable.{h,cpp}`.
Implementation: `packages/engine/src/core/Scriptable/Container.js` and its live
`Highlightable.js` base, mounted by the engine ARE importer and map registry.

## 1. Containers are map entities, not items

ARE **ITEM blocks** (20 B each) are never "items on the ground" on their own — they are
**container contents**: `AREImporter.cpp:781` does `c->AddItem(core->ReadItem(str))` for the
`itemIndex..+itemCount` slice of every CONTAINER block. Ground items are CONTAINER blocks of
type `IE_CONTAINER_PILE` (`TileMap.h:16`, value 4). A pile's ARE block normally carries no
outline: `vertCount == 0` takes the outline-less branch, and **when the authored bbox has a
non-positive side** (`Size::IsInvalid`, `Region.h:137`) the loader synthesizes one around the
position — `AREImporter.cpp:751–755` uses `pos-7,-5, 16×12` (the engine's
`plugins/AREImporter/AREFormat.js` applies the same fallback). The test is the _bbox_, not the
container type: a `vertCount == 0` record with a valid authored box keeps it, which is exactly
the question upstream's own comment leaves open at `:757–759`.

`Map::AddContainer` (`Map.cpp:3255–3268`) builds the `Container`, sets its script name,
`containerType` and outline, points it at the map (`SetMap(this)`), copies `outline->BBox` when an
outline exists, and only then appends it to the tile map; ownership/`globalId` bookkeeping is
GemRB-internal.

## 2. Picking a container — `TileMap::GetContainer` (`core/TileMap.cpp:175–197`)

Scan in **insertion order** (first hit wins); for each container:

1. `type != -1 && type != containerType` → skip (door/container/pile filtering).
2. Test `bbox.PointInside(pos)` first; then:
   - pile (`containerType == 4`): if `type == -1 && !inventory.GetSlotCount()` → **skip empty
     piles**; otherwise a bbox hit is a hit (no outline exists).
   - any other container: `outline && outline->PointIn(pos)` — a container **without** an
     outline can never win a point query, and for the others the polygon decides, not the bbox.
3. First surviving container wins (insertion order, never depth).

[`containers.test.js`](../../test/world/containers.test.js) pins this pick
law with the real `TileMap`/`Container`/`GemPolygon` classes: the pile bbox and
the empty-pile skip (only for `type == -1`), the type filter running before the
bbox test, a chest with `outline === null` never winning a point query, the
half-open rect edges, the polygon deciding inside the bbox, insertion order on
overlapping piles, and the raster's never-covered last row.

`gd::Rect::PointInside` is **half-open** (`x >= x0 && x < x0+w`; the `Size` law is
`Region.h:139`) — ported as `Region.pointInside` in `core/Region.js`. The polygon test is not a
query-time raycast: `Gem_Polygon::PointIn` (`Polygon.cpp:119–134`) looks the row up in a raster
built from the polygon's trapezoids (`Polygon.cpp:33–91`) and answers whether `x` falls in the
first span that begins at or before it. Two consequences are law, not accidents: the raster holds
`BBox.h - 1` rows (`Polygon.cpp:33`), so the bbox's last row is never inside a polygon, and the
test is relative to `BBox.origin` (`:121`), so the authored box must be right.

## 3. Flags (`core/Scriptable/Container.h:19–24`, held in `Container.Flags`)

| flag            | value   | meaning                                                                                         |
| --------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `CONT_LOCKED`   | 1       | needs key/lockpicking/bash to open                                                              |
| `CONT_RESET`    | 8       | scripts may close/reset the container                                                           |
| `CONT_DISABLED` | 32\|128 | broken apart — not pickable; BG2 and PST use different bits, non-overlapping (`Container.h:24`) |

The engine's `Container` (`core/Scriptable/Container.js`, a `Highlightable`) holds these flags and the ARE fields in upstream's names (`LockDifficulty`, `Flags`, `BBox`, …), set by `AREImporter.js`.

**Trap ownership.** Detection, the trap cursor and disarming are the shared `Highlightable` law,
owned by [doors.md](doors.md) §12–13. A container contributes only its own predicate:
`Container::CanDetectTrap` (`Container.cpp:175–178`) is `Trapped && (RULES_3ED ||
TrapDetectionDiff != 0)`, where the door variant is `(Flags & DOOR_DETECTABLE) && Trapped`
(`Door.cpp:137–142`) — a container needs no extra flag, a door does.

[`containers.locks.test.js`](../../test/world/containers.locks.test.js) pins that table's
values, `SetContainerLocked`'s idempotent bit-0 ownership, the predicate's truth table and the key
law (`TryUnlock` never consumes the key, and opening an already-unlocked container needs none).

## 4. Random treasure at mount time

Container contents may name **random treasure tables** (ITM resrefs like `RNDTRE01`). GemRB
resolves them inside `ReadItem` (`Interface.cpp:3231` → `ResolveRandomItem :3405`) at load — the engine does the same in `core/Interface.js` `readItem` and `GameData.resolveRandomItem`. A null resolution is dropped.

- `ReadRandomItems` (`Interface.cpp:3188–3221`) reads `difflev = vars.Get("Nightmare Mode", 0)`
  (0 outside dreams) **first** (`:3191`), clears the row map (`:3192`) and only then loads
  `randitem` **once** (`:3194–3197`); a `difflev` at or past the column count is replaced by
  `GetColumnCount() - 1` (`:3198–3200`); `GoldResRef = QueryField(0, 0)`, and a `*` there fails
  the whole load (`:3203–3206`); `i = atoi(QueryField(1, difflev))` picks the shape:
  `i < 1` → that cell **is** a table name, `ReadItemTable(cell, "")` (`:3208–3212`);
  `i > 5` → `i = 5` (`:3213–3215`); then `i` families from `QueryField(2 + i, difflev)`, with the
  **row name** `GetRowName(2 + i)` as the prefix (`:3216–3219`). BG2's second column holds `5`,
  so five `RNDTRExx`-style tables load.
- `ReadItemTable` (`Interface.cpp:3160–3186`): one `ItemList` per row, keyed by
  `prefix + pad2((j + 1) % 100)` — a `ResRef`, so at most 8 characters and case-insensitive when
  looked up — or by the row name when the prefix is empty; the value is the **whole row**, and
  `label = atoi(ColumnName(0))` (`Interface.cpp:3178`).
- `ItemList` ctor (`Interface.h:134–142`): `WeightOdds = (refs.size() & 1) && label == 2`.
- `ResolveRandomItem` (`Interface.cpp:3405`), 10 attempts:
  - non-key entry → `GetItem(resref, true)` (must exist);
  - pick from row: `WeightOdds ? Roll(2,(N+1)/2,-2) : Roll(1,N,-1)`;
  - `"UP"` (IWD) on a key ending `_` → `UpgradeRandomItem` (`Interface.cpp:3355–3395`), which
    advances the last character along `lmrvvvvv` from the tier the key ends in; the resolve fails
    only when the upgrade hands back the same resref (`:3435–3440`). `*`-split → stack,
    `Usages[0] = 1+Roll(die)-1` (`:3467`);
  - all-digit single part → **gold** into `GoldResRef` (`QueryField(0,0)` of the row, i.e.
    `MISC07`) `Usages[0] = amount`; `no_drop` row → fail (BG2 has no `UP` rows).
- `ReadItem` (`Interface.cpp:3231–3254`): resref8, **expired word**, 3×word usages, flags dword
  (20 B) — matches
  the ARE ITEM block decode in `AREFormat.js`.

`randitem.2da` is **GemRB's**, not a game table: neither the BG2:EE nor the demo `chitin.key`
names it (0 hits in either), so the engine constant every game shares is
`unhardcoded/bg2/randitem.2da` (vendored at `data/unhardcoded/bg2.js`: columns `RESREF` and
`FURY_MODE`, rows `GOLD MISC07 *`, `RND 5 5`, `RNDEQU RNDEQUIP RNDEQUIP`, `RNDMAG RNDMAGIC
RNDMAGIC`, `RNDSCR RNDSCROL RNDSCROL`, `RNDTRE RNDTREAS RNDTREAS`). The second column is the
difficulty index, which is why `RND` is `5` twice — five `RNDTRExx` tables load. The tables it
names are game data (`rndtreas.2da` _is_ in the BG2:EE key); `RNDTREAS` col0 = `"1"` →
`WeightOdds` false. AR0602's "42 containers, 0 piles" is re-measured on the demo install
(`_blobs_/bg2-demo/game`): 42 container records, none carrying the pile bit, none shipped
`CONT_DISABLED` — pinned by
[`containers.are0602.test.js`](../../test/world/containers.are0602.test.js).
The whole pipeline above is pinned on synthetic 2DAs in the engine suite
(`gamedata-cores.test.js`: the row key and `WeightOdds` gate, the gold resref and the
`i < 1` / count branches, gold, `no_drop`, `*N` stacks and the `UP` tier walk), so no
second docs test restates it here.

## Showing what can be opened

Holding Alt, or Tab in the Enhanced Editions, outlines doors and containers
(`GameControl.cpp:587–590`, `Map.cpp:710–753`): cyan for a container with something in it, pale grey for an
empty one, magenta for a door. A container behind a closed door is left out.

Port addition: the magnifier in the lower right corner of Baldur's Gate II: Enhanced Edition keeps the outlines
on until it is clicked again, and stays lit while they are. GemRB leaves that button without an action. The button above
it ("Selection") is for touch screens, where a drag scrolls the map. It has no action yet and is hidden.

## 5. Port status

The engine ports the container as a Scriptable with its own inventory. `OpenContainer`
opens the GUI script's `Container.js` window (`core/Interface.js`). Lock picking
(`Highlightable.tryPickLock`), trap detection and disarming, `MergePiles` and
`AddItemToLocation` (`core/Map.js`), `SanitizeItem` / `ResolveExpiry` and ground-icon
drawing (`MAX_GROUND_ICON_DRAWN`, `Container.js`) are all ported.

Two writer-side laws that a pile exercises (round 49), and one premise that did not survive.
`PutContainers` (`AREImporter.cpp:2060`) writes **`GetOriginalName()` alone** into the 32-byte name
field — it is the editor's name, not a script name — so a pile that `Map::GetPile` created at runtime
saves zeros instead of a heap-composed `heap_77.79` (`GP48-1`). And `Map::MergePiles`'
`assert(slot != -1)` (`Map.cpp:3164`) exists because `Container::CountItems` counts by resref while
`FindItem(resref, 0, skip)` also skips `IE_INV_ITEM_UNDROPPABLE`: an undroppable duplicate exhausts
the search. The port logs the unreconciled count and gives the item its own slot instead of
dereferencing `undefined` (`GP48-2`, rule 12 — upstream aborts).

**`GP48-3` was disproven while pinning it.** The round-48 lane read the port's entity-level
`serializeAre` re-emitting a decoded `firstIndex` and a lower-case item resref where `PutContainers`
keeps a running `VertIndex` (`:2052–2097`) and `PutItems` writes `WriteResRefUC` (`:2039`). But
upstream's `VertIndex` is computed inside the same function that writes it, while the port splits the
two: `exportArea` builds the vertex pool and passes the recomputed index (`at(slice)`), exactly as
`PutVertices` runs before `PutContainers`. So the raw encoder's `firstIndex`/`resref` are **inputs**,
and its only production caller supplies the recomputed, upper-cased values — 49/49 save sections are
byte-identical on shipped areas. The apparent drift needs a decode→encode of the _decoded_ entity
records, a shape no production path builds (and one upstream could not produce either, since its
writer would rename and re-index it).

## 6. Lock bashing — `TryBashLock` (round 69, landed)

`Container.tryBashLock(actor)` (`core/Scriptable/Container.js`) = `Container::TryBashLock` (`Container.cpp:140–146`) over
`Highlightable::TryBashLock` (`Highlightable.cpp:134–169`, BG2 branch):
STR bonus via `GetStrengthBonus(2, IE_STR, IE_STREXTRA)` (`mechanics/characters/stat-modifiers.md`),
`LuckyRoll(1, 10, bonus, 0)`, fail iff `roll < LockDifficulty ||
LockDifficulty == 100`; fail → `ContBashFail` display (FT_ANY, `GUIColors::XPCHANGE`, `Highlightable.cpp:160`),
nothing else; success → `TRIGGER.unlocked` (0x57, `core/Scriptable/Scriptable.js:193`) queued **on the container**
(unqualified `AddTrigger` lands on `this`, `:165`), `CONT_LOCKED` cleared
(`SetContainerLocked(false)`, `Container.cpp:83–90`), the `ContBashDone` display (`FT_ANY`, no
colour, `Container.cpp:144`),
`ResetTargetMode()` through the `resetTargetMode` service. The body shared with the door variant (`Door.tryBashLock`) is `Highlightable.tryBashLock` (`core/Scriptable/Highlightable.js`), pinned by `batch63-highlightable.test.js`.

### Engine boot container registry

The game loop opens and closes the container window through the GUI script
engine with no arguments (`Interface.cpp:1964–1972`). The bound Container
module obtains its services from its binding; it does not receive the dialogue
module's services. The same dispatch applies to the bound MessageWindow module.

BG2:EE Quick Loot uses action-bar control 63 (`ActionsWindow.py:1322–1325`).
`ConsolidateLoot` collects explored ground piles at the selected PC and issues
`UseContainer()` (`GUIScript.cpp:8007–8029`, `Map.cpp:3188–3247`).
Window 8 shows the current pile on the left and the selected PC's occupied
backpack slots on the right. Clicking either side transfers the pictured
entry and refreshes the counts. Done and Escape release the container through
the game loop and reveal the action and message panes (`Container.py:23–105,
107–272`). The stock HUD test exercises the authored GUIW10 controls, original
arrow data and the transfer in both directions. The port verifies that the
container and its window are available before hiding the two HUD panes, and
releases container access when the window fails to load.

The type sound and icon come from `containr.2da`, read with `noerror` off
(`Container.py:198`). Without the table `GemRB.LoadTable` raises "Can't find
resource" (`GUIScript.cpp:579–584`), so the rest of `OpenContainerWindow` never
runs: the Done button gets no action or Escape key and the scroll indices are
not reset. The port stops at the same point and logs an ERROR (B-F1, r2179;
unreachable on a retail install). On close the raise comes after the window
has closed and the panes are back (`Container.py:236`), so the port's logged
skip of the CLOSE sound changes nothing a player sees.

`AREImporter::GetContainer` (`AREImporter.cpp:694–791`) registers each
container on the map, attaches its position, lock/trap state and key, copies
its item records to the container's own inventory, and attaches its script.
`Map::AddContainer` (`Map.cpp:3255–3268`) assigns its script name and map.
`Inventory::AddItem` immediately recalculates weight, loading each uncached
item's ITM silently and releasing the item cache reference after reading its
weight; a failed lookup sets that slot's weight to zero
(`Inventory.cpp:128–168`). Container and ground-pile inventories therefore
need the same live `GameData` lookup and release services as actor inventories.
The active engine boot imports these fields and item instances and prefetches
container scripts and item resources. The temporary host's loot panel reads
the same inventory. The wiring is in place: the ARE importer mounts each
container with its outline polygon and script
(`plugins/AREImporter/AREImporter.js:423–448`), the area pass updates
containers beside doors (`Map.cpp:551–558` → `core/Map.js:944–945`), and the
cursor hit-tests them through the point form of `TileMap.getContainer`
(`core/TileMap.js:155–172`, called at `core/GUI/GameControl.js:3104`). The
pick law itself is §2's, pinned by
[`containers.test.js`](../../test/world/containers.test.js).

## 7. Engine verification sweep (2026-11-26)

`Container` and the shared `Highlightable` methods were rechecked against
`Container.{h,cpp}` and `Highlightable.{h,cpp}` and pinned in
`batch65-container.test.js` / `batch63-highlightable.test.js`.

- `Container.h:52` declares `Point toOpen;` without an initializer. The `Point`
  default constructor is `(0,0)` (`Region.h:31`), not `(-1,-1)`; the port's
  sentinel default was corrected. The inventory's type is `ieInventoryType.HEAP`
  (`Container.cpp:26`, `Inventory.h:66`; port `Container.js:42`) and the three
  ground-icon slots start null (`Container.h:47–53`).
- `DrawingRegion` (`Container.cpp:29–43`) starts as a zero-size region at
  `Pos`. Each icon frame's **frame origin** is subtracted from `Pos`
  (`Pos.x - Frame.x`, `Pos.y - Frame.y`), then all resulting rectangles are
  unioned; it is not a simple sum of frame widths.
- `Draw` (`Container.cpp:45–61`) translates `Pos - viewport.origin`. An
  unhighlighted icon temporarily sets palette index 1 (the outline color) to
  transparent for the blit and restores it afterwards; a highlighted blit does
  not touch the palette.
- `dump` (`Container.cpp:148–166`) uses the upstream `Point` stream formatter,
  so the position line is `Position: (x, y)` (`Region.h:259–262`), never
  JavaScript's `[object Object]`.
- `GetCursor` (`Container.cpp:64–81`) checks a visible trap before the locked
  state in Pick mode. `TryUnlock` (`Container.cpp:168–173`) returns true when
  already unlocked and otherwise delegates with `removeKey=false`; opening a
  container never consumes its key.

## A slot index is unsigned (r2115)

`Inventory::GetSlotItem` takes an `ieDword` (`Inventory.cpp:899–905`), so a negative index is a huge
unsigned one and the answer is `[[noreturn]] InvalidSlot` (`:44–48`) — a fatal, logged error, not
`undefined`. `GemRB.GetContainerItem` guards the **upper** bound only (`GUIScript.cpp:6854`), so a negative
index reaches that fatal upstream.

The port cannot follow it all the way: `SLOT_FIST` and `SLOT_MAGIC` are `-1` on both sides
(`Inventory.cpp:30`), and the port's `equipItem` relies on `getSlotItem(-1)` answering `undefined` to mean
"nothing equipped". So the two arms stay a **documented deviation** and now name themselves on every call
(rule 12): `GetSlotItem: negative slot …` and `GetContainerItem: negative index …`. No shipped GUI script
can pass a negative index (all 12 oracle call sites pass `i + TopIndex`), so this is about not hiding a
caller's bug rather than about a live symptom (`C-R25-1`, `C-R25-4`).

Measured clean in the same round: the heap/container laws 37/37 on 817 real items,
`ChangeContainerItem` 16/16, the loot window 44/44 over 5 authored CHU packs (ground 3×2 controls 0–5,
backpack 2×2 controls 10–13, scrollbars 50–54, gold label `0x10000036`, both row formulas for
`ItemCount 0…40` and `LeftIndex 3…8`), `MoveContainerContents` 6/6 (it drains in reverse), the pile law
1,380 grid points twice, and save/reopen over 42 chests and 286 areas with 0 mismatches. Two premises are
worth retiring: containers have **no** slot count and **no** weight or size gate (the answer is always
`ASI_SUCCESS`), and there is **no** Take All control — quick loot is `GemRB.ConsolidateLoot` on action-bar
button 63.

## Chests that take (TAKEITEMS-1)

**Port deviation (rule 25).** `TakeCreatureItems` moves what a creature carries, by the kind of slot (`takeitm.ids`), to the one that runs the action.
Upstream returns when that is no actor (`Actions.cpp:4375`). In Siege of Dragonspear 15 scripts let a chest run it:
`ActionOverride("PlayerChest00",TakeCreatureItems(Player1,1))`. So a container may take as well. Three more points:

- upstream names the item (`:4399`), and `RemoveItem` takes the last of that name. Of two stacks one was moved and one lost. The port moves each slot;
- items that cannot be dropped stay, as `RemoveItem` has it (`Inventory.cpp:562–589`);
- a missing taker or creature is logged.

`MoveContainerContents`, action 394 of the Enhanced Editions, empties one container into another, also in another area. It did not run before
2026-12-27, because of [a number used twice](../scripting/bcs-interpreter.md#text-action-and-trigger-compilation).
