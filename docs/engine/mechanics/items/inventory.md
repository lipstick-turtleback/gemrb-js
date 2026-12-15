# 5. Inventory, equipment, and loot

[Gameplay index](../index.md) · [Executable tests](../../../tests/items/inventory.test.js)

## Item definitions and owned items

An ITM resource defines category, flags, usability, price, stack cap,
lore requirement, usage headers, and equipping effects. CRE and ARE
item records carry owned instances: resref, usage counters, flags,
and expiry. The meaning of a usage counter depends on whether the
item stacks or has charges. The browser shows the identified or
unidentified description from the item and TLK data as available.
`plugins/ITMImporter/ITMImporter.cpp:267–329`,
`core/Interface.cpp:3229–3354`.
[ITM fields and icons](item-icons-and-trade.md#itm-v1-header-layout-what-the-parser-reads) ·
[CRE item records](../resources/cre-v1.md#4-section-entries)

For an explicit slot, reject an incompatible placement before changing ownership.
An empty slot acquires the item and runs equip processing. An occupied slot
delegates to the merge operation. For automatic placement scan slots in order,
skip the magic slot and disabled melee slots, restrict the scan to the requested
equipment or backpack range and slot mask, and retain a partial result while
trying the remainder. A heap with a negative slot accepts directly.
`core/Inventory.cpp:603–654`. [Inventory](../../../../packages/engine/src/core/Inventory.js) ·
[Slot tests](../../../../packages/engine/test/inventory.test.js)

Two slots can point at the same saved item record. The CRE
importer makes one owned instance per occupied slot. Check
both the resref and the slot/instance when tracing a transfer or
charge write. `usages[0]` can be zero on a real quest item.
Taking it still transfers the item, even if a message formats
the usage field as a zero stack count.
`plugins/CREImporter/CREImporter.cpp:1088–1135`.
[Creature inventories](item-icons-and-trade.md#creature-inventories-at-area-boot) ·
[Opening route observations](../../archive/audits/feature-audit.md#integrated-dungeon-encounter)

## Equipment slots and effects

`SLOTTYPE.2DA` gives actual slot IDs and behavior bands; BG2:EE ships no such table in its
KEY, so GemRB supplies `unhardcoded/bg2ee/slottype.2da` and `Interface.cpp:2730–2734`
refuses to boot without it.
`ITEMTYPE.2DA` gives the category-to-slot compatibility bits.
For classic BG2 the common worn slots occupy 0–9, with 9 serving
as off hand. Then come fist 10, quiver 11–14, quick item 15–17,
pack 18–33, magic 34, and quick weapon 35–38. The [chapter
test](../../../tests/items/inventory.test.js) pins those ids against GemRB's own
`slottype.2da`. A slot's flags can
affect stealing. They are independent of whether the slot exists.
Equipping enforces the slot mask, two-handed and off-hand
restrictions, and the class, race, kit and ability usability bits against
`itemuse.2da` (`core/Scriptable/Actor.cpp:10265–10327`); weapon proficiencies
are deliberately not part of the equip check (`Actor.cpp:10324–10325`). `core/Interface.cpp:2740–2780`,
`core/Inventory.cpp:611–652,2002–2062,2108`.
[Slot and auto-equip rules](item-icons-and-trade.md#the-equipment-slot-domain--slottype-rows-are-the-slots-round-77)

The held weapon's eligible ITM header sets reach, damage dice,
speed, and hit bonus. Equipping-effect blocks attach effects
associated with the slot. Unequipping expires them and the next
stat refresh rebuilds effective values. Armor modifiers and
regeneration use this same pipeline. The browser projects worn
items on the paperdoll and packed items in the backpack.
`core/Inventory.cpp:611–652,1483–1534`, `core/Item.cpp:119–138`.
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
`core/TileMap.cpp:175–197`, `core/Interface.cpp:3229–3254,3427`,
`core/GameScript/Actions.cpp:4151–4160,4207–4259,5820–5862`.
[Containers and treasure](../world/containers.md) ·
[Scripted inventory transfer rules](../scripting/bcs-interpreter.md#19-the-takegive-family-and-the-shared-moveitemcore-rounds-9799-1238)

## Consuming an item

Resolve the chosen ITM ability and its target before consuming the item.
The selected header controls charges, projectile and effect dispatch. A self-use
shortcut cannot describe all headers. Follow `core/Scriptable/Actor.cpp:9827–10031`
and [item casting tests](../../../../packages/engine/test/boot-items-cast.test.js).

## The item-cache reference law

`GameData::GetItem` hands out a **reference-counted** `Item*` (`core/Cache.h:38`,
`core/GameData.cpp`) and every holder must release it with `FreeItem(itm, resref, false)`;
that release is what lets the cache evict the entry. The law is therefore _every path_,
not just the successful one: `Interface::EquipItem` runs `FreeItem` before each of its five
refusals (`core/Inventory.cpp:956` fist, `:981` melee broken save, `:995` already equipped,
`:1012` missile broken save, `:1017` no launcher) and on its normal exit (`:1062`), and
`CacheWeaponInfo` does the same on the headerless-weapon path (`:1467`, the `ar2808`
moonblade). An early `return` between `GetItem` and `FreeItem` pins the resource for the whole
session — reachable in normal play by equipping ammo whose projectile type has no equipped
launcher. The port now mirrors all six sites (`found-issues` INV-1…4, fixed r2093, pinned by
`r2093-inventory-refs.test.js`).

Two slot-index notes. `Inventory::Init` leaves every slot static at `-1`
(`core/Inventory.cpp:76–81`), so an engine without a slot table reads sentinels such as
`SLOT_FIST`; upstream's `GetSlotItem(ieDword)` then aborts through `InvalidSlot` (`:46–49`),
which is why the port cannot make its own negative-index guard fatal before the slot table is
guaranteed (`found-issues` INV-6, open). And a ground pile is _looked up_, never created, by
`GemRB.ChangeContainerItem` — `map->TMap->GetContainer(actor->Pos, IE_CONTAINER_PILE)`
(`plugins/GUIScript/GUIScript.cpp:6929`, refusal at `:6937–6939`); `Map::GetPile` is the
creating form and belongs only where a pile is _meant_ to appear (`core/Map.cpp:3237–3254`).
