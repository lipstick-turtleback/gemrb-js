# 5. Inventory, equipment, and loot

[Gameplay index](../index.md) · [Executable tests](../../test/items/inventory.test.js)

## Item definitions and owned items

An ITM resource defines category, flags, usability, price, stack cap,
lore requirement, usage headers, and equipping effects. CRE and ARE
item records carry owned instances: resref, usage counters, flags,
and expiry. The meaning of a usage counter depends on whether the
item stacks or has charges. The browser shows the identified or
unidentified description from the item and TLK data as available.
`plugins/ITMImporter/ITMImporter.cpp:275–337`,
`core/Interface.cpp:3231–3352`.
[ITM fields and icons](item-icons-and-trade.md#itm-v1-header-layout-what-the-parser-reads) ·
[CRE item records](../resources/cre-v1.md#4-section-entries)

For an explicit slot, reject an incompatible placement before changing ownership.
An empty slot acquires the item and runs equip processing. An occupied slot
delegates to the merge operation. For automatic placement scan slots in order,
skip the magic slot and disabled melee slots, restrict the scan to the requested
equipment or backpack range and slot mask, and retain a partial result while
trying the remainder. A heap with a negative slot accepts directly.
`core/Inventory.cpp:608–659`. [Inventory](../../../engine/src/core/Inventory.js) ·
[Slot tests](../../../engine/test/inventory.test.js)

Two slots can point at the same saved item record. The CRE
importer makes one owned instance per occupied slot. Check
both the resref and the slot/instance when tracing a transfer or
charge write. `usages[0]` can be zero on a real quest item.
Taking it still transfers the item, even if a message formats
the usage field as a zero stack count.
`plugins/CREImporter/CREImporter.cpp:1092–1139`.
[Creature inventories](item-icons-and-trade.md#creature-inventories-at-area-boot) ·
[Opening route observations](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#integrated-dungeon-encounter)

## Equipment slots and effects

`SLOTTYPE.2DA` gives actual slot IDs and behavior bands; BG2:EE ships no such table in its
KEY, so GemRB supplies `unhardcoded/bg2ee/slottype.2da` and `Interface.cpp:2735–2739`
refuses to boot without it.
`ITEMTYPE.2DA` gives the category-to-slot compatibility bits.
For classic BG2 the common worn slots occupy 0–9, with 9 serving
as off hand. Then come fist 10, quiver 11–14, quick item 15–17,
pack 18–33, magic 34, and quick weapon 35–38. The [chapter
test](../../test/items/inventory.test.js) pins those ids against GemRB's own
`slottype.2da`. A slot's flags can
affect stealing. They are independent of whether the slot exists.
Equipping enforces the slot mask, two-handed and off-hand
restrictions, and the class, race, kit and ability usability bits against
`itemuse.2da` (`core/Scriptable/Actor.cpp:10339–10401`); weapon proficiencies
are deliberately not part of the equip check (`Actor.cpp:10398–10399`). `core/Interface.cpp:2745–2785`,
`core/Inventory.cpp:616–657,2018–2086,2132`.
Something dropped on the figure takes the first fitting slot by number (`Inventory.cpp:637–659`). The off hand comes
before the weapon slots there, so the port sends a weapon to an empty main hand first (MAINHAND-1).
[Slot and auto-equip rules](item-icons-and-trade.md#the-equipment-slot-domain--slottype-rows-are-the-slots-round-77)

The held weapon's eligible ITM header sets reach, damage dice,
speed, and hit bonus. Equipping-effect blocks attach effects
associated with the slot. Unequipping expires them and the next
stat refresh rebuilds effective values. Armor modifiers and
regeneration use this same pipeline. The browser projects worn
items on the paperdoll and packed items in the backpack.
`core/Inventory.cpp:616–657,1497–1548`, `core/Item.cpp:119–138`.
[Weapon headers](equipment-effects.md#10-weapon-dice-and-bonuses--the-itm-extended-header) ·
[Equipping and unequipping](equipment-effects.md)

## Loot, keys, and item transfers

Ground piles and fixed containers are area objects. Picking a
container checks the object's geometry. A fixed container can be
locked or trapped, and a key can be consumed where the authored
rule requests it. Loot moves a stack between container and actor
inventory. Random treasure resolves when inventories are mounted,
following resource and table indirection. Scripted transfers
cover item rewards, quest hand-ins, creation, and destruction.
`core/TileMap.cpp:175–197`, `core/Interface.cpp:3231–3256,3425`,
`core/GameScript/Actions.cpp:4165–4174,4221–4273,5848–5890`.
[Containers and treasure](../world/containers.md) ·
[Scripted inventory transfer rules](../scripting/bcs-interpreter.md#19-the-takegive-family-and-the-shared-moveitemcore-rounds-9799-1238)

## Dragging and dropping

A drop is `DropDraggedItem (pc, slot)` (`GUIScript.cpp:9462–9634`): `-1` any equippable
slot, `-2` the ground pile, `-3` the first free inventory slot, else the GUI slot
number. The slot's **type** is `int Slottype = core->QuerySlotType(Slot)`
(`:9504`, `:9518`) — an `int` local over an `ieDword` accessor
(`Interface.h:518`), so the shipped `slottype.2da`'s `-1` on every backpack row stays
`-1`. That one value decides three arms: the cursed-weapon refusal is skipped for it
(`:9530`), `Slottype == SLOT_ITEM` (the unidentified-item gate) cannot fire, and
`Interface::CanUseItemType` answers `SLOT_INVENTORY` for it (`Interface.cpp:2934–2936`).
Keeping the raw `0xFFFFFFFF` broke exactly those three and made backpack-to-backpack
drags of potions and misc items impossible (`DRAG22-F1`, r2112; the law is
[the integer law](../runtime/integer-law.md) §4b).

Nothing else gates a slide between two backpack slots: there is no encumbrance or
can't-carry refusal in any drop path, a full inventory answers `ASI_FAILED` with
`InventoryFull` and **keeps** the item on the cursor (`GUIScript.cpp:9618–9626`), dropping onto a
full stack swaps instead of merging, and `Escape` does not cancel a drag — closing
the inventory is the cancel (it force-drops into the pack, then onto the ground).

The split dialog (`InventoryCommon.py:671–751`) has two early exits with different
debts: a non-stackable item returns before anything was read (`:694–695`), while a
stackable item holding one unit still owes `UpdateSlot (pc, UsedSlot-1)` for the
emergency drop that just ran (`:701–703`). It paints only controls 0, 6, 4, 3, 2 and 1
— there is no description icon in it; that belongs to the item info window (`:1062`).
[Containers and treasure](../world/containers.md) · [Pins](../../../engine/test/r2112-round22-pins.test.js)

A slot the dragged item fits into is highlighted. `SetSprites ("STONSLOT",0,0,2,4,3)`
(`bg2/GUIINV.py:47,98`) asks for picture 4, but the `STONSLOT` of BG2:EE ends at 3, so the slot
vanished under the item. Port deviation (rule 25; SLOTHOVER-1): the golden frame, picture 2, is used
when there is no 4.

## Consuming an item

Resolve the chosen ITM ability and its target before consuming the item.
The selected header controls charges, projectile and effect dispatch. A self-use
shortcut cannot describe all headers. Follow `core/Scriptable/Actor.cpp:9901–10105`
and [item casting tests](../../../engine/test/boot-items-cast.test.js).

`GemRB.UseItem (pc, slot, header, force)` takes the **GUI** slot number and maps it
through `core->QuerySlot` (`GUIScript.cpp:11394`); `-1` reads the equipment list and
`-2` the quick slot. The mapping is not the identity wherever `slottype.2da` has an
alias row (BG2:EE GUI 21 is engine 17, PST:EE 15 is engine 12), which is why PST's
float-menu "use quick item" (`FloatMenuWindow.py:65`, `21 + selected`) needs it
(r2113 ITEM23-F1).

What happens to the item is decided by the ITM header's `ChargeDepletion` byte
(`core/Item.h:95–98`, `Item.cpp:179–206`): 0 keeps it, 1 destroys it with
`DS_ITEM_GONE`, 2 destroys it silently, 3 keeps it "for today". Nothing recharges on
use — a rest tops the `0x800`-flagged items back up (`ChargeAllItems`). A failed
usability check still spends the charge; an immobile or aura-polluted caster spends
none, and `UI_NOCHARGE` spends none yet still removes a 0-charge item. There is no
combat or dialog gate on either side of the port: cursed, undroppable, stolen,
unidentified and `IDReq` items are all consumed. `item_use.2da` is a different law —
the `USER/STRREF/FLAG` keep-table read by `ReadUsedItems` (`GUIScript.cpp:7776`),
which is what decides whether a used container item survives.
[Pins](../../../engine/test/r2113-round23-pins.test.js) · [Use-item round](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round23-items-quickslots-ai-scenes-2026-12-16.md)

### `itemuse.2da`: byte columns, and the one sentinel that matters (r2146)

The usability table is a positional vector (`GetItemUse`, `GameData.cpp:966–997`) whose four numeric
columns are **`ieByte` reads**, not 32-bit ones: `QueryFieldUnsigned<ieByte>` (`:986–988`) goes
through `strtounsigned<ieByte>` (`includes/globals.h:195–207`), which **clamps**. A `-1` cell is
therefore 255, and 255 is load-bearing — `ResolveTableValue`'s `if (mcol == 0xff) { row = stat }`
(`Actor.cpp:10201–10205`) is how PST's `FACTION`/`SPECIFIC` rows index the table by the stat value
itself. The STAT column is `static_cast<ieByte>(TranslateStat(...))` (`:983`), so a name that does not
resolve is stat **255** (a real, different stat) rather than `0xffffffff`, which `getStat` would log
and answer 0 for — a row that then passes for everyone. `which` is limited to 0/1 (`:991–993`).

On the use path, `Item::GetEffectBlock`'s first act is `EffectQueue::OverrideTarget` (`Item.cpp:76–78`
→ `EffectQueue.cpp:2335–2341`), which reads the **process-wide** opcode table, so every caller has it;
the port injects it as `opcodeFlags`, and all three paths (equipping, spell, item use) now pass it.

The combat round a use spends comes from `core->Time.attack_round_size` (`Actor.cpp:9587`, `:9599`,
`:9926`, `:9950`), which is a 2DA cell (`ATTACK_ROUND`/`DURATION`, `Interface.cpp:907`) with no
upstream default; the port's `6` is a marked fallback and a missing seam is reported once per actor.
[Pins](../../../engine/test/r2146-round53-itemuse-and-worldmap.test.js)

## The item-cache reference law

`GameData::GetItem` hands out a **reference-counted** `Item*` (`core/Cache.h:38`,
`core/GameData.cpp`) and every holder must release it with `FreeItem(itm, resref, false)`;
that release is what lets the cache evict the entry. The law is therefore _every path_,
not just the successful one: `Interface::EquipItem` runs `FreeItem` before each of its five
refusals (`core/Inventory.cpp:961` fist, `:986` melee broken save, `:1000` already equipped,
`:1017` missile broken save, `:1022` no launcher) and on its normal exit (`:1071`), and
`CacheWeaponInfo` does the same on the headerless-weapon path (`:1481`, the `ar2808`
moonblade). An early `return` between `GetItem` and `FreeItem` pins the resource for the whole
session — reachable in normal play by equipping ammo whose projectile type has no equipped
launcher. The port now mirrors all six sites (`found-issues` INV-1…4, fixed r2093, pinned by
`r2093-inventory-refs.test.js`).

**The law is wider than the inventory class** (r2101). A pinned reference is not merely a small
leak: `ItemCache` cannot evict an entry whose reference count is above zero, so the cache grows
for the session and `Inventory::BreakItemSlot`'s `FreeItem(itm, resref, true)` eviction
(`core/Inventory.cpp:1735`) never fires for that resource. `Inventory.js` balances all thirteen
of its cache-touching methods; the offenders were the seams around it, and each now releases on
every exit, where C++ does:

| seam                                                                                    | acquire → release                                                |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GUIScript.js` `dropDraggedItem` (drag-and-drop onto the ground, a container or a slot) | `GUIScript.cpp:9533` → `:9544,:9553,:9563,:9571,:9582`           |
| `core/Interface.js` `ItemDragOp` constructor (the drag's own item)                      | `Interface.cpp:183` → `:190` (after both icon lookups)           |
| `GUIScript.js` `setItemIcon` (item and the stacked `item2`)                             | `GUIScript.cpp:6540`→`:6605`; item2 `:6576`→`:6581`              |
| `GUIScript.js` `getContainerItem` (the dict builder)                                    | `GUIScript.cpp:6868`→`:6878`                                     |
| `GUIScript.js` `overrideSound` (both `ChangeContainerItem` arms)                        | `GUIScript.cpp:6884`→`:6897`                                     |
| `core/Store.js` `rechargeItem`/`identifyItem`, `core/StoreSession.js`'s junk-row test   | `Store.cpp:239`→`:260`, `:269`→`:277`; `STOImporter.cpp:111–121` |

The drop path also carries a behaviour upstream has and the port had lost: the drop **sound**.
`GUIScript.cpp:9579` fetches it with `OverrideSound(…, IE_ITEM_DROP)` before the reference is
freed, and the tail (`GUIScript.cpp:9628–9630`) plays it after the move — so a message ("Inventory is full")
does not return early and still plays over the text. Pinned by
`r2101-itemcache-releases.test.js` (5 cases; all 5 fail with the fix stashed).

**The GUIScripts read the dict** (`found-issues` INV-36). `GemRB.GetItem` is a _projection_, not a
hand-out: `GUIScript.cpp:9134`→`:9220` builds a dict of the fields scripts read and frees the
`Item*` before returning (`:9219`); `GemRB.CanUseItemType` frees its own load too (`:8986`).
`getItemDict` builds that dict (r2132), and since r2168 the inventory, container, paperdoll, record
sheet, chargen starting-item and action-bar item-ability scripts read it instead of the cached
`Item`, and resref-taking checks go through the `CanUseItemType` binding. Two behaviours changed
with it: a slot redraw or usability check no longer raises the item's cache count (measured on
BG2:EE: five checks left `SW1H01` at 6 references before, 1 after), and the bag branch of
`OnDragItem` takes the dict's `Function & ITM_F_CONTAINER`, which also needs the bag's `.sto`
(every retail BG2:EE bag ships one, so only a modded bag differs). The record sheet's favourite
weapon and spell keep the engine read, as `GetPCStats` does, and free it. Since r2169 GUISTORE reads
the dict too (`SetupItems`, the identify pane and InfoWindow), which closes INV-36; the store
session keeps its own engine-side `getItem` for pricing and stock, the C++ `StoreSession` work.
Pinned by `r2168-getitem-dict-callers.test.js`, `r1885-bag-deposit.test.js` and
`r1755-s6-05-store-info-window.test.js`.

Two slot-index notes. `Inventory::Init` leaves every slot static at `-1`
(`core/Inventory.cpp:75–80`), so an engine without a slot table reads sentinels such as
`SLOT_FIST`; upstream's `GetSlotItem(ieDword)` then aborts through `InvalidSlot` (`:45–48`),
which is why the port's `getSlotItem` and `removeItem` answer nothing for a negative slot, with a
warning. `setSlotItem` refuses one as upstream does, since the item would be lost (INV-6). And a ground pile is _looked up_, never created, by
`GemRB.ChangeContainerItem` — `map->TMap->GetContainer(actor->Pos, IE_CONTAINER_PILE)`
(`plugins/GUIScript/GUIScript.cpp:6947`, refusal at `:6955–6957`); `Map::GetPile` is the
creating form and belongs only where a pile is _meant_ to appear (`core/Map.cpp:3230–3247`).
