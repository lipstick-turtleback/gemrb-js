# 5. Inventory, equipment, and loot

[Gameplay index](index.md)

## Item definitions and owned items

An ITM resource defines category, flags, usability, price, stack cap,
lore requirement, usage headers, and equipping effects. CRE and ARE
item records carry owned instances: resref, usage counters, flags,
and expiry. The meaning of a usage counter depends on whether the
item stacks or has charges. The browser shows the identified or
unidentified description from the item and TLK data as available.
`plugins/ITMImporter/ITMImporter.cpp:267–330`,
`core/Interface.cpp:3229–3354`.
[ITM fields and icons](../specs/inventory.md#itm-v1-header-layout-what-the-parser-reads) ·
[CRE item records](../specs/cre-format.md#4-section-entries)

The sim's stack merge fills existing stacks of the same resref up
to a caller-supplied cap and appends the remainder as a new entry.
Without a cap it appends the entry as supplied. Store purchases
pass the cap. Native capacity, item expiry, and all of GemRB's
item sanitization rules need further work.
[Stack operations](../../../_archive_/sim/src/inventory.js) ·
[Stack tests](../../../_archive_/sim/test/inventory.test.js)

Two slots can point at the same saved item record. The CRE
importer makes one owned instance per occupied slot. Check
both the resref and the slot/instance when tracing a transfer or
charge write. `usages[0]` can be zero on a real quest item.
Taking it still transfers the item, even if a message formats
the usage field as a zero stack count.
`plugins/CREImporter/CREImporter.cpp:1088–1135`.
[Creature inventories](../specs/inventory.md#creature-inventories-at-area-boot) ·
[Opening route observations](../specs/feature-audit.md#integrated-dungeon-encounter)

## Equipment slots and effects

`SLOTTYPE.2DA` gives actual slot IDs and behavior bands.
`ITEMTYPE.2DA` gives the category-to-slot compatibility bits.
For classic BG2 the common worn slots occupy 0–9, with 9 serving
as off hand. Then come fist 10, quiver 11–14, quick item 15–17,
pack 18–33, magic 34, and quick weapon 35–38. A slot's flags can
affect stealing. They are independent of whether the slot exists.
Equipping enforces slot masks and a subset of two-handed and
off-hand restrictions. Class, race, proficiency, and special
usability rules are incomplete. `core/Interface.cpp:2740–2780`,
`core/Inventory.cpp:610–652,2002–2062,2108`.
[Slot and auto-equip rules](../specs/inventory.md#the-equipment-slot-domain--slottype-rows-are-the-slots-round-77)

The held weapon's eligible ITM header sets reach, damage dice,
speed, and hit bonus. Equipping-effect blocks attach effects
associated with the slot. Unequipping expires them and the next
stat refresh rebuilds effective values. Armor modifiers and
regeneration use this same pipeline. The browser projects worn
items on the paperdoll and packed items in the backpack.
`core/Inventory.cpp:610–652,1483–1534`, `core/Item.cpp:119–138`.
[Weapon headers](../specs/equipment-effects.md#10-weapon-dice-and-bonuses--the-itm-extended-header) ·
[Equipping and unequipping](../specs/equipment-effects.md)

## Loot, keys, and item transfers

Ground piles and fixed containers are area objects. Picking a
container checks the object's geometry. A fixed container can be
locked or trapped, and a key can be consumed where the authored
rule requests it. Loot moves a stack between container and actor
inventory. Random treasure resolves when inventories are mounted,
following resource and table indirection. Scripted transfers
cover item rewards, quest hand-ins, creation, and destruction.
`core/TileMap.cpp:175–197`, `core/Interface.cpp:3229–3254,3427`,
`core/GameScript/Actions.cpp:4151–4160,4207–4240,5820–5862`.
[Containers and treasure](../specs/containers.md) ·
[Scripted inventory transfer rules](../specs/bcs-interpreter.md#19-the-takegive-family-and-the-shared-moveitemcore-rounds-9799-landed)

## Consuming an item

The browser's Use action loads the ITM, applies the first usage
header to the protagonist via the spell-effect pipeline, and
consumes one use or removes the exhausted stack. The quick-item
dock exposes a shortcut to this path. Upstream item use also
selects an applicable header, respects target mode, and handles
charges, projectiles, and aura according to that header. The
current shortcut covers self-use and leaves those broader
item-use cases open. `core/Scriptable/Actor.cpp:9827–10028`.
[Browser item-use handler](../../../_archive_/web-ui/main.js#L985) ·
[Item effect entry point](../../../_archive_/sim/src/spells.js#L1548)
