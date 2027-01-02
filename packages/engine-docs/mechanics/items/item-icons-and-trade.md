# Inventory, item icons & the trade view

[Executable tests](../../test/items/item-icons-and-trade.test.js) · [The fixed-width string trim](../../test/items/item-icons-and-trade.trim.test.js) · [Inventory](inventory.md) · [Containers](../world/containers.md)

Canonical implementation: `packages/formats/src/plugins/ITMImporter/ITMImporter.js`,
`packages/formats/src/core/Item.js` and `packages/engine/src/core/Inventory.js`;
the active host is `apps/game`. Tests live under `packages/engine/test/`.
Cites are GemRB master (`_refs_/gemrb-master/gemrb/`). Container
_blocking/trap/lock_ law lives in [containers.md](../world/containers.md) and thieving
verbs in [thieving.md](../characters/thieving.md); this file covers item data, stacks, icons,
and the view. The retired sim and Preact host notes are
[archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/item-sim-and-host-views.md); progress status lives in [port-status.md](../../../../docs/engine/port-status.md).

## ITM V1 header layout (what the parser reads)

`plugins/ITMImporter/ITMImporter.cpp:130–186` (verified against IESDP):

| offset  | field                    | note                                  |
| ------- | ------------------------ | ------------------------------------- |
| 0x08    | longName strref          | un-identified name                    |
| 0x0c    | identifiedName strref    | identified name                       |
| 0x10    | replacementItem resref   | used when a breakable item expires    |
| 0x18    | flags dword              | —                                     |
| 0x1c    | itemType word            | proficiency fallback row              |
| 0x22    | AnimationType            | two-byte `AnimRef`, not a number      |
| 0x31    | WeaProf byte             | 0 falls back to `proftype.2da`        |
| 0x34    | price dword              | —                                     |
| 0x38    | stackAmount word         | raw 1 maps to 0 = not stackable       |
| 0x3a    | **inventoryIcon resref** | the 8-char BAM drawn in any paperdoll |
| 0x42    | LoreToID word            | 0 auto-identifies                     |
| 0x44    | groundIcon resref        | —                                     |
| 0x4c    | weight dword             | —                                     |
| 0x58    | descriptionIcon resref   | BAM artwork in the item details       |
| 0x64/68 | ext-header offset/count  | 56 bytes per extended header          |

An older ITM decoder (the retired `packages/core`) misread
flags/weight/price from the `ReplacementItem` region (the offsets the
summary of the V2 layout lists first); the corrected V1 offsets above are
locked by `itm-real-disc.test.js` (SW1H20: icon `ISW1H20`, weight 4, price
55, stackAmount 1 — real BG2 disc). Fixed-width strings stop at the first NUL,
then right-trim space, tab, carriage return and newline: `ReadResRef` (`DataStream.h:36`) calls
`ReadRTrimString` (`:149–153`), whose `RTrim` (`String.h:89–98`) drops the `WHITESPACE_STRING`
set `"\n\t\r "` (`String.h:21–22`). Case is preserved.

### Table-backed item fields

`GameData::GetItem` assigns `newItem->Name = resname` **before** calling
`ItemMgr::GetItem` (`GameData.cpp:166–168`). The importer therefore looks up
`itemexcl.2da` by that name and stores column 0 as `ItemExcl`
(`ITMImporter.cpp:217–222`); looking up before assigning `Name` silently loses
every exclusion mask. An item that `itemdial.2da` does not list has no dialogue. The table then answers `*` in BG2:EE and
IWD:EE but `-1` in BG1:EE, and upstream takes that for a dialogue: each item page had a button without a word (**port deviation**,
rule 25, ITEMDIAL-1). `ItemMgr` owns the `tooltip`, `itemexcl` and `itemdial`
tables (`ItemMgr.cpp:13–15`), and boot injects that canonical manager into the
item loader.

An explicit nonzero `WeaProf` byte wins. Otherwise `GetProficiency(itemType)`
lazily loads `proftype.2da`, reads signed column 0 at the item-type row, and
narrows the integer result to the `ieByte` member (`ITMImporter.cpp:63–73,
158–163`). Missing tables/rows leave 0 and log. `AnimationType` remains the
upstream fixed string consumed by armor classification as `AnimationType[0]`.

Pinned by `packages/formats/test/itm-decode.test.js`, the production-loader
contract in `packages/engine/test/boot.test.js`, and real-byte/table comparisons
in `packages/engine/test/itm-real-disc.test.js`.

## Item icons: BAM V1 carries its own palette

The engine has no `Item::GetIconBitmap`: `ItemDragOp` builds the drag cursor from
`gamedata->GetAnySprite(item->ItemIcon, -1, 1)` with a `GetBAMSprite(..., -1, 0)` fallback for the
frame-0 BAM (`Interface.cpp:183–189`), and `GemRB_Button_SetItemIcon` serves the same field
(`GUIScript.cpp:6489`); the ITM member is `Item::ItemIcon` (`Item.h:192`). Palette law, as dug:

- A V1 BAM embeds a 256×4-byte palette in the file itself: `BAMImporter::Import`
  (`plugins/BAMImporter/BAMImporter.cpp:20`) reads the V1 `PaletteOffset` dword at `:62–66` and seeks
  it at `:105–121` (`MakeHolder<Palette>`, `Palette::Colors`, `CopyColors`); the engine decodes it in
  `plugins/BAMImporter/BAMImporter.js` — `Palette.fromBGRA` of 1024 bytes at `paletteOffset`. V2
  points at the global palette instead (`:100–102`).
- The BG2 demo disc ships **zero `.pal` files** (find-verified), and the
  `extensions` map of `ResourceManager.cpp:19–62` has no "pal" entry — there is
  no engine path that could load a separate palette here. So `Bam.decodeFrame(0)`
  with no palette argument uses the embedded V1 palette, which is exactly
  what GemRB draws. **No colors.pal loader is needed**; a hypothetical V2
  icon would fall to the decodeFrame default (deviation noted in decisions —
  no BG2 item icon is V2).

## The equipment slot domain — SLOTTYPE rows **are** the slots (round 77)

Engine: the slot table is `Interface.slotTypes` (`core/Interface.js`,
`Interface.cpp:2742–2745`), read by `core/Inventory.js`. The law, dug in two
passes (the slot matrix landed with the first equip port, decisions.md
2026-11-08; round 77 fixed the row domain and killed "equipping any items
seems to not work at all"):

- **Row NAME = slot index.** `Interface::InitItemTypes` does `i = strtounsigned(rowname);
slotTypes[row].slot = i` (`Interface.cpp:2745–2749`) — the 2DA row name, not
  its file position, addresses `slotTypes[]`. BG2 demo truth (first dump-pinned by the
  retired sim's `equip-real-disc.test.js`): 0 amulet (mask 32), 1 armor (2), 2 belt (64),
  3 boots (128), 4 cloak (1024), 5 gauntlets (8), 6 helmet (1), 7/8 rings
  (16), 9 off-hand (260 = shield|weapon, **effect 6 LEFT**), 10 fist (mask 0,
  effect 2), 11–14 quiver (512, effect 5), 15–17 quick item (2048), **18–33
  personal item (mask −1 = all bits — the backpack band)**, 34 magic (mask 0,
  effect 3), 35–38 quick weapon (256, effect 4 → the melee band).
- **col5 FLAGS bit0 is stealability, not existence.** Its only GemRB consumer
  is `FindStealableItem`'s mask (`Inventory.cpp:2132`). Our first port read
  it as a slot-existence gate and refused every BG2 row with flags 0 — armor,
  belt, boots, cloak, helmet, shield, i.e. exactly the slots the user tried
  to use. A slot exists iff its **row** exists.
- **col4 EFFECT drives band dispatch** (`Interface.cpp:2766–2785`,
  `SLOT_EFFECT_*` in `Interface.h:222–229`: NONE 0, ITEM 1, FIST 2, MAGIC 3,
  MELEE 4, MISSILE 5, LEFT 6).
- **AUTOEQUIP walk** (`Inventory.cpp:637–659`, the tail of `AddSlotItem`): scans slot types in file
  order, skips MAGIC-effect rows (:641) **and inventory-band rows** — the
  mask −1 trap: BG2 rows 18–33 match every item, so without the skip an
  auto-equip lands in the backpack — the port's own exclusion is the band test
  `i < SLOT_INV || i > LAST_INV` (`core/Inventory.js:929`) plus `SLOT_MAGIC`
  (`:917`);
  then WhyCantEquip, then first mask match wins. Faithful walk consequences,
  disc-pinned: a 1H sword autoequips **slot 9** (off-hand) before the 35–38
  quick-weapon band; `POTN54` lands **row 15** because BG2's POTIONS ITEMTYPE
  row carries the Item bit — GemRB's own result, not our invention.
- **WhyCantEquip subset** (`Inventory.cpp:2041–2089`): two-handed items
  refuse the LEFT slot; `CanUseShieldSlot` (`:2018–2039`) blocks an occupied
  off-hand and an off-hand holding a two-handed item. The two-handed /
  not-offhand flags are read from the slot's `CREItem` flags
  (`IE_INV_ITEM_TWOHANDED` = 0x200, `Inventory.h:89`). `SanitizeItem` fills
  them by shifting the **ITM header dword** left by 8
  (`Interface.cpp:3334–3335`; `IE_ITEM_TWO_HANDED` `Item.h:30`,
  `IE_ITEM_NOT_OFFHAND` `Item.h:45`), and `core/Inventory.js` does the same.

The retired sim's inventory model, its trade and backpack views and its
`WhyCantEquip` gaps are [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/item-sim-and-host-views.md);
the engine ports `IsSlotBlocked`, `MagicSlotEquipped` and
`WhyCantEquip` in `core/Inventory.js`.

## Item-type slot rules and equipment queries (round 1241, verified)

`ItemTypeTable` owns the item-type half of `Interface::InitItemTypes`
(`core/Interface.cpp:2681–2733`). Each `itemtype.2da` column sets one slot bit;
the matrix is capped at 32 columns and every row also gets `SLOT_INVENTORY`.
Weapon rows default to critical range 20 and multiplier 2; other rows default
to zero. Optional `itemdata.2da` rows override failure, range, multiplier and
skill penalty after narrowing their type to 16 bits, with out-of-range types
ignored.

- `GetArmorFailure`, `GetShieldFailure`, `GetArmorPenalty` and
  `GetShieldPenalty` return the requested field only when the row carries the
  matching armor/shield bit; otherwise they return 0
  (`Interface.cpp:2875–2909`).
- `GetCriticalMultiplier` and `GetCriticalRange` likewise require `SLOT_WEAPON`,
  falling back to 2 and 20 for non-weapons and out-of-range types
  (`Interface.cpp:2911–2927`). `CheckItemType` is the direct matrix intersection
  and includes the forced inventory bit (`Interface.cpp:3024–3027`).
- `CanUseItemType` accepts `-1` as unrestricted inventory before validating the
  item type. A two-handed item drops the shield bit from a multi-slot request
  but is refused in a shield-only request. Actor `Disabled` custom strings and
  `Unusable` constants gate new equipment; already-equipped items bypass only
  the custom-string gate (`Interface.cpp:2931–2974`).
- A usable matrix match gains `SLOT_UMD` when the actor requires Use Magic
  Device. With feedback enabled, quiver/weapon/item matches also require a
  ranged weapon header, either weapon header, or equipment header 0
  respectively; otherwise they report `ItemUnusable` (`Interface.cpp:2976–3021`).

Pinned through the real `ItemTypeTable` in
`packages/engine/test/interface-itemtype.test.js`: matrix/default/override
construction, all six queries, direct slot checks, two-handed handling, actor
restrictions, UMD, and each feedback/header branch. Boot already registers this
canonical table for actor and inventory services; structural coverage is
unchanged.

## Launcher and ammunition lookups

`GetItemPointer` is private (`Inventory.h:365`). It sets the slot-item out
parameter from the runtime slot, then returns the loaded item or null when
the slot is empty, the resref is empty or the item load fails
(`Inventory.cpp:65–71`). The lookup callers use the slot item when a load
succeeds. The faithful JS helper returns a `{ creItem, item }` pair on success
and `null` for misses. Successful callers return the acquired cache
reference after inspecting the header.

- `FindRangedProjectile` scans the ranged slot interval in ascending order,
  including both ends. It inspects item header zero and takes the first
  `ProjectileQualifier` that intersects the requested mask. The return value
  is the relative equipped code `slot - SLOT_MELEE`, or `IW_NO_EQUIPPED`
  on a miss (`Inventory.cpp:1104–1122`).
- `FindTypedRangedWeapon` returns `SLOT_FIST` for type zero or a miss. It
  scans the melee slot interval in ascending order and picks the first ranged
  weapon header with an intersecting qualifier and either a bow attack type
  or a projectile attack type with zero charges. Its result is the absolute
  slot (`Inventory.cpp:1151–1173`).
- `FindSlotRangedWeapon` casts its slot to a signed integer for the comparison
  against `SLOT_MELEE`. A slot at or above that bound or an unavailable item
  returns `SLOT_FIST`. Otherwise it passes the ranged header's qualifier
  (zero for a missing header) to `FindTypedRangedWeapon`. `FindRangedWeapon`
  returns `SLOT_FIST` when `Equipped` is nonnegative and otherwise feeds
  `GetEquippedSlot()` to `FindSlotRangedWeapon` (`Inventory.cpp:1126–1147`).

Ammo quick-slot validation releases the item lookup after checking
the matching launcher and before resetting the slot to fists. Off-hand
classification releases its item after checking whether it fits a
weapon slot. Fist and magic slots skip classification
(`Actor.cpp:6142–6174,6403–6426`).

**Why ammo equipped codes are negative (BG2 slot numbering).** The slot
indices come from `slottype.2da`'s row names, dispatched by the EFFECT column
(`Interface.cpp:2774–2805`; `SLOT_EFFECT_FIST=2 / MAGIC=3 / MELEE=4 /
MISSILE=5`, `Interface.h:224–227`). In BG2 (`unhardcoded/bg2/slottype.2da`)
the quiver slots are rows **11–14** (EFFECT 5) while the melee weapon slots are
rows **35–38** (EFFECT 4); fist is row 10, magic row 34. Because the quivers
are numbered _below_ `SLOT_MELEE=35`, an ammo equipped code `slot − SLOT_MELEE`
(e.g. `11 − 35 = −24`) is **negative**, while a melee weapon code is `0..3`.
That sign is exactly what `FindRangedWeapon`'s `Equipped >= 0 → SLOT_FIST`
guard tests, and `GetEquippedSlot()` adds `SLOT_MELEE` back to recover the
quiver slot for a negative code.

Ported round 652 (Batch 275): all four finders live in `Inventory.js` on the
private `#getItemPointer` helper and are pinned headlessly by
`batch275-inventory-ranged.test.js` using the real BG2 numbering.
`FindRangedProjectile` is private upstream (`Inventory.h:361`) but kept visible
in the port until its `KillSlot`/`EquipItem` callers land. The generated public
`getItemPointer` duplicate was removed (the private helper is the counterpart).

## Used-weapon resolution (round 667, Batch 290)

Pinned by `batch290-inventory-usedweapon.test.js`:

- `GetUsedWeapon(leftorright)` (`Inventory.cpp:1575–1611`) returns the wielded
  weapon's `CREItem` as `{ item, slot }` (the upstream `int& slot` out-param).
  Priority: the **magic weapon slot** overrides everything (when it holds a
  non-empty resref); `leftorright` reads the **shield slot** and never falls back
  to the fist; otherwise the equipped slot — and if that slot is a quiver
  (`QuerySlotEffects & SLOT_EFFECT_MISSILE`), it resolves to the launcher via
  `FindRangedWeapon`; an empty slot falls back to the **fist**.
- `GetEquippedExtHeader(header)` (`Inventory.cpp:1401–1411`) returns the given
  extended header of the **main-hand** used weapon (`GetUsedWeapon(false)`),
  null when there is no weapon/item/header. Because `Equipped` holds the
  projectile rather than the launcher, this resolves a quiver to its bow.
- Added the `SLOT_EFFECT` enum (`Interface.h:222–230`: NONE/ITEM/FIST/MAGIC/
  MELEE/MISSILE/LEFT/HEAD/ALIAS) that `QuerySlotEffects` returns.

## Equipment-header enumeration (round 668, Batch 291)

`GetEquipmentInfo(headerList, startindex, count)` (`Inventory.cpp:1842–1906`,
pinned by `batch291-inventory-equipmentinfo.test.js`) fills `headerList` with the
**equipment-location** extended headers of every effect-bearing slot
(`QuerySlotEffects(idx) != 0`). Per header it gates on the ID requirement
(`IDReq`: 0 = no requirement, 1 = must be identified, 2 = must NOT be identified)
against the item's `IDENTIFIED` flag, then paginates: `startindex` skips that many
matches and `count` caps the entries; it returns **true** when more matches remain
than `count` allowed (a "has more" flag). Each entry copies the header and records
`itemName` (resref), `slot` and `headerindex`; `Charges` is `0xffff` when the header
has no charges, else the matching `Usages[ehc]` cell (falling back to `Usages[0]`
when `ehc` is past the Usages array). The upstream pre-sized `headerList[pos]`
becomes a push.

The Use Item action row pages through the equipment entries returned by
`GetEquipmentInfo`. It fills all twelve buttons when the list fits and
reserves two arrow positions on paged lists. Forward navigation checks
the equipment range because the spell-count clamp in `ActionsWindow.py:696–724`
can strand noncasters on the first page
(`GUIScript.cpp:10665–10742`, `Inventory.cpp:1842–1906`).

The action bar's right-click ability picker reads native quick-slot IDs
from the character and stores the selected header against that same
inventory slot. The quiver picker uses the mapped slot-table row when
calling the shared drag and drop actions. It uses the native slot to
read the item, tooltip and stack count. A slot table may map its rows to
different native slots (`ActionsWindow.py:130–263`,
`GUIScript.cpp:9012–9052,9239–9634`, `Interface.cpp:2808–2824`).

## Activating and charging an item

`Actor::UseItem` and `UseItemPoint` release the lookup before the
Use Magic Device check. The cached item stays available with the
non-evicting release. When `ChargeItem` obtains the item from the
slot itself, the port releases that acquisition too
(`Actor.cpp:9577–9588,9916–9927,9998–10045`).

Use Magic Device tests skill plus the lucky d20 against the device
level plus twenty. The selected ability's first effect supplies
the level. A nonzero Power takes precedence over Parameter1 and
the level is read as signed before the comparison or backlash roll
(`Actor.cpp:9515–9556`, `Effect.h:90–91`).

## Creature inventories at area boot

`CREImporter::ReadInventory` reads the saved item indices before the two
equipped-selector words (`CREImporter.cpp:1092–1118`). Each occupied slot
loads its own copy of the item record, including when two slots reference
the same item index. The importer skips `0xffff` and rejects indices
outside the item table (`:1122–1139`). `QuerySlot(i + 1)` translates each
saved slot to its runtime slot (`Interface.cpp:2745–2749/2818–2824`). The
fist slot has no saved record.

The live CRE and ARE importers pass item instances through `ReadItem`
for random treasure resolution and sanitization (`Interface.cpp:3231–3256`).
The sanitization clears saved stack and equipment flags, derives stack size
and metadata flags from the ITM, and identifies items with zero lore
requirement (`Interface.cpp:3300–3352`).

### Timed items

`Expired` is an unsigned 16-bit word. Zero means permanent, 1 through 255
represent days, and values above 255 already hold an absolute hour plus 255. `ResolveExpiry` converts a relative value to the current hour plus
24 times the number of days plus 255 (`Inventory.h:146–181`).
`Item:CreateDays` passes the remaining effect duration as a word to
`AddSlotItemRes` (`FXOpcodes.cpp:7173–7183`, `Inventory.cpp:1652–1668`,
`GSUtils.cpp:1515–1538`). CRE and ARE item writers store the word directly
(`CREImporter.cpp:1989`, `AREImporter.cpp:2035`). The [chapter
test](../../test/items/item-icons-and-trade.test.js) pins this arithmetic as literal
hours, the `FindSlot` reverse lookup and the alias-row rule of §"Structural engine slot
initialization".

`GAMImporter` resolves party and persistent NPC inventories after the saved
clock and roster are installed (`GAMImporter.cpp:198–200`, `Game.cpp:295–303`).
`ReadItem` resolves local actor and container inventory against the live
clock when their area loads (`Interface.cpp:3234–3239`). On an hour change,
`AdvanceTime` checks actor inventories in the active area. An item due at
the new hour goes through `BreakItemSlot`, including ITM replacement items
and the magic-slot removal rule (`Game.cpp:1433–1453`,
`Inventory.cpp:1720–1746,2247–2260`).

## Structural engine slot initialization and CurrentAmmo

The structural engine initializes the inventory indices at Game construction
when its GameData loader supplies `slottype.2da`. `SlotTable` reads that table
in file order, initializes the fist, magic, weapon, ranged, quick, inventory,
shield, head and armor indices, and serves the indexed slot queries
(Interface.h:81–89, Interface.cpp:2735–2873). Inventory's slot indices are
process-wide, as in GemRB. A resource-free Game can use the existing manual
inventory configuration. `CurrentAmmo` returns false without a slot table.

The table keeps both file-row and slot-number indices. `FindSlot` returns the
first file-row index carrying the supplied slot number, or zero on a miss.
The first definition writes metadata and effects at the numeric slot. An
alias writes metadata at its file-row position and leaves the effects entry
as it was. The 2DA parser keeps repeated rows for indexed queries, including
the first-match engine name lookup. Its public named map still yields the
last definition (2DAImporter.cpp:54–84/122–138, Interface.cpp:2745–2765/2808–2816).

`CurrentAmmo` resolves the scripted actor, gets its equipped inventory slot,
requires the exact missile slot effect, reverse-maps with `FindSlot`, and
tests the supplied ResRef at that row index. An empty ResRef tests occupancy.
The local GemRB BG2 and PST slot tables both map missile slot 11 to file row 14. PST has 55 rows including aliases (Triggers.cpp:4686–4706,
Inventory.cpp:238–251, unhardcoded/bg2/slottype.2da,
unhardcoded/pst/slottype.2da).

## Authored BG2 inventory

The HUD's Inventory button and **I** open window 2 of `GUIINV`. The top window
selects the active PC, pauses the world, and restores the previous pause state
on close. Portrait presses pick the single inventory owner. With an item on
the cursor, pressing the portrait instead tries to place it into that party
member's backpack. The owner stays selected so the distance check compares the
giver and recipient. Different areas and distances beyond
`MAX_DRAGGING_DISTANCE` refuse the exchange. (`GUIScripts/GUICommonWindows.py:112–252,295–329`,
`GUIScripts/InventoryCommon.py:161–171`, `plugins/GUIScript/GUIScript.cpp:9462–9632`.)

Click an item and then a destination, or drag between slots. Inventory buttons
map through `slottype.2da` and keep the dragged `CREItem` in the engine until
the transfer succeeds. A partial merge keeps the remainder on the cursor.
A swap leaves the displaced item on the cursor. Select the paperdoll to
auto-equip, or a ground slot to drop the item at the selected PC's feet.
Closing tries the backpack and then the ground. The same entry points
enforce equipment exclusion, class and item-type usability, cursed items,
item-specific restrictions from `item_use.2da`, and armor changes during
combat. (`GUIScripts/bg2/GUIINV.py:24–125`,
`GUIScripts/InventoryCommon.py:32–171,753–863`,
`plugins/GUIScript/GUIScript.cpp:9239–9634`.)

Right-click opens authored item details in window 5. Control 7 stacks
the first four available frames of the ITM description icon. Its alignment
follows the game variant, and Enter activates Done. Available lore can
identify carried items there. The Identify and Abilities dialogs open
over the details. Escape returns to the details, and spending Identify
refreshes the item name and text. Reopening Abilities reads the current
slot header, including any selection committed while the details stayed
open. The scroll result dialog accepts Enter.
(`GUIScripts/InventoryCommon.py:392–452,880–895,970–1071`,
`plugins/GUIScript/GUIScript.cpp:6551–6562`.)

For a stack, Shift-click opens the quantity
editor in window 4, with a default of half the stack. Confirming lifts the
specified count. Multi-ability items use window 6 and refresh the weapon
cache after changing the quick-slot header. The details window can
use a potion or open a store-backed bag. (`GUIScripts/InventoryCommon.py:173–212,369–552,571–652,671–750,872–877,953–958,1032–1071`,
`plugins/GUIScript/GUIScript.cpp:10918–10938`.)

Dropping onto an eligible bag deposits into its STO, subject to capacity,
item category, and self-containment checks. Open Container loads the authored
`GUISTORE` shopping window and its adjoining footer. Take items out and put
items in without changing gold, then use Done or Escape to return to
Inventory. Right-click opens item details and double-click edits how many
stock entries to take. Finite stock keeps the exact remainder after a partial
transfer. (`GUIScripts/InventoryCommon.py:118–137`,
`GUIScripts/GUISTORE.py:111–164,282–433,1051–1064,1098–1112,1301–1384`,
`plugins/GUIScript/GUIScript.cpp:7224–7307,7511–7621`,
`core/Store.cpp:270–324`.)

## Sanitization and KillSlot law (round 1220, verified)

**SanitizeItem (Interface.cpp:3300–3352)** — makes a CREItem slot valid on load:

Every span in the list below is `core/Interface.cpp`:

- Clears `IE_INV_ITEM_STACKED | IE_INV_ITEM_EQUIPPED` **first** (:3305, before
  any lookup — so a missing item still gets the reset).
- IWD→BG2 conversion: `UNDROPPABLE` → `MAGICAL` iff `GFFlags::MAGICBIT`
  (:3308–3311); `GFFlags::NO_UNDROPPABLE` games strip the bit outright (:3312–3314).
- `GetItem(resref, true)`; missing item → silent return (:3316–3317).
- Copies `NO_DISPEL`/`NOT_OFFHAND`/`ADAMANTINE` from the item (:3319–3321);
  `MaxStackAmount` copied; stacked items set `STACKED` and seed `Usages[0]=1`
  (:3323–3329), else `SanitizeCharges` (:3331).
- Item flags mirrored `<<8` into the slot; under MAGICBIT the `MAGICAL` bit is
  cleared **pre-shift** (:3335–3335). Note the ieDword wrap: `NO_DISPEL (0x1000000) << 8`
  wraps out of 32 bits and is mirrored nowhere — same truncation in C++.
- Non-`CRITICAL` items become `DESTRUCTIBLE` (:3337–3339).
- `STOLEN2 (0x40000)` → `STOLEN (4)` unless PST (`PST_STATE_FLAGS`: steel, not stolen,
  Inventory.h:74,98).
- `LoreToID == 0` auto-identifies (:3349–3351); `FreeItem` at the end (:3351).

**SanitizeCharges (Interface.cpp:3262–3294)** — per extended header:

- Library mode → skip entirely (:3264).
- Empty header or non-`ITEM_AT_MAGIC` header → `Usages[i] = 0` (:3270–3274;
  bg1 scrl2k/hamm03 law).
- Nonzero usage with `Charges == 0` → `Usages[i] = 1` (:3277–3279).
- `UseCharge(..., false)` returning `CHG_NONE`/`CHG_DAY` → keep (rechargeable
  depleted today, bg1 clck08, :3284–3287).
- Zero usage on non-rechargeable magic header → `max(1, Charges)` — the bg2
  0-charged-gem hack (:3289–3292).

**InvalidSlot (Inventory.cpp:44–48)** — `error()` noreturn; JS mirror logs
ERROR + throws.

**KillSlot (Inventory.cpp:334–479)** — the used-up item vanishes:

- HEAP inventory → plain erase (:336–339).
- Empty CREATURE slot → `CacheAllWeaponInfo` only (:341–344).
- Selected owner → `SetEventFlag(EF_ACTION)` (quickslot refresh, :347–349;
  `EF_ACTION = 8`, Interface.h:159).
- Slot nulled, weight recalculated (:348–349).
- `QuerySlotEffects(index)` falsy → cache + return (:351–355); else
  `RemoveSlotEffects(index)` (:356); `GetItem(resref, true)`; invalid item
  upstream `error()`s (:357–361) — JS logs + recaches (marked port addition).
- `ItemExcl &= ~itm->ItemExcl` (:362).
- Equipping an ITEM slot changes the drawn shield only if the item has an animation of its own. Rings, boots and amulets
  have none; until upstream `31bd34e3e` they took the shield away (SHIELDRING-1).
- Switch on effect: LEFT → `UpdateShieldAnimation(nullptr)` (:368–370);
  MISSILE with equipped quiver (`eqslot == index && Equipped < 0`) → weapon
  header (:375, null deref upstream — JS guard added), remove launcher-slot
  effects (:377), `FindRangedProjectile` → equip its weapon slot, else
  `EquipBestWeapon(EQUIP_MELEE)` (:378–383), refresh anim (:385).
  MAGIC/MELEE: equipped-slot removed → SLOT_MAGIC re-equips ALL styles
  (`EQUIP_MELEE|RANGED|FORCE`, :392–394) else `SetEquippedSlot(IW_NO_EQUIPPED, 0)`
  - anim (:397–398); not-equipped slot with Equipped ≥ 0 → anim only
    (:401–404); Equipped < 0 (bow killed): header null → anim (:407–412);
    `FindTypedRangedWeapon(type)` == fist → `EquipBestWeapon(EQUIP_MELEE)` + anim
    (:419–423); slot item missing/invalid → anim (:431–442); else equip projectile
    or best melee, **FreeItem(itm2)** (:450), anim (:455).
    HEAD → `SetUsedHelmet({})`, recache=false (:457–460); ITEM → armor type reset
    only when `AnimationType[0]-'1' == GetBase(IE_ARMOR_TYPE)` (:463–466);
    ALIAS → nothing (:468); unknown → FATAL log (:470–472).
- `recache` → `CacheAllWeaponInfo` (:474); tail **FreeItem(itm)** (:475).
  Round 1220 added the two missing `FreeItem` calls and `GetItem(..., true)`
  hard-mode lookups to killSlot.

Pinned in `packages/engine/test/inventory-verify.test.js`.

## Canonical store acquisition (round 1239, verified)

Normal store purchases and steals use `Inventory::AddStoreItem`, not a
session-local copy/rollback loop. Bag-to-bag transfers remain the separate
`SellBetweenStores` path.

- `SetPurchasedAmount` clamps the request to `AmountInStock` **only when
  `InfiniteSupply != -1`** and narrows it to `ieWord`
  (`plugins/GUIScript/GUIScript.cpp:7390–7395`); the `SELECTED` flag then
  follows the _clamped_ amount — set when it is nonzero, **cleared** when it is
  zero (`:7396–7400`). A zero request is therefore a deselect, not a no-op.
- `ChangeStoreItem` forces steals to one copy, then calls
  `Inventory::AddStoreItem` with `Steal` or `BuySell` (`GUIScript.cpp:7519–7533`);
  a leftover `PurchasedAmount` is the "no space" failure (`:7534–7537`). The
  pickpocket roll happens in the script first: `skill > Roll(1,100,
StealFailure)` succeeds and a tie **fails** (`GUIScripts/GUISTORE.py:1585–1601`,
  the roll at `:1593` against the STO steal-failure chance, the branch at
  `:1594`). `StoreSession.steal` keeps the strict comparison (`skill <=
difficulty` is caught); `packages/engine/test/store-session.test.js` pins a
  pass (skill 90 vs 30 + 20), a caught attempt, and that PST theft is not
  flagged `STOLEN`.
- `AddStoreItem` copies the STO item into a fresh `CREItem`, resets expiry,
  clears `SELECTED`, and marks the copy `STOLEN` only for theft outside
  `PST_STATE_FLAGS` (`core/Inventory.cpp:682–715`).
- Each successful insertion decrements finite stock and `PurchasedAmount`.
  Infinite supply (`InfiniteSupply == -1`) never decrements stock. Any result
  other than `ASI_SUCCESS` stops the loop; earlier copies and their stock
  decrements remain. There is no upstream rollback.
- A remaining `PurchasedAmount` makes `ChangeStoreItem` fail before clearing
  the store entry's selection or removing depleted stock. Only complete
  success clears `SELECTED` or removes the entry. `BuyPressed` deducts gold
  only after `ChangeStoreItem` succeeds (`GUISTORE.py:1067–1087`), so a partial
  transfer leaves acquired copies while charging nothing.

Pinned by `packages/engine/test/inventory.test.js` and
`packages/engine/test/store-session.test.js`: copy/expiry/selection law,
finite and infinite stock, partial insertion, caller action dispatch, no-gold
partial purchase, depleted-entry removal, and PST theft flags.

When selling from an open bag at a merchant, the quote uses the price
times the selected quantity. For an unidentified row, one gold replaces
that subtotal regardless of the quantity. The sale credits the same
subtotal shown in the shop (GUIScripts/GUISTORE.py:1114–1134,1216–1229).

**Not pinned: the pane's item rows.** What the shopping window _shows_ — the
row list built from `session.store.items` and the `TopIndex` scroll variable in
`bindStoreShoppingWindow` (`packages/engine/src/GUIScripts/GUISTORE.js:706+`,
upstream `GUISTORE.py:970–989`) — has no docs test, because it needs a window
fixture with a live `svc` (control tree, scrollbar, two stores). Every model
law it reads (stock, quote, eligibility, steal) is pinned in
`packages/engine-docs/test/items/commerce.test.js` and `packages/engine/test/store-session.test.js`;
the row projection itself is host-shaped and stays an honest gap.

The merchant's Identify service pages through occupied backpack slots
(`GUISTORE.py:520–531`, `GUIScript.cpp:9012–9052`). Selecting a row
and opening its details both use the visible row plus the scroll offset.
Applying the offset to details corrects the missing offset in
`GUISTORE.py:1489–1497`. Identify checks the total fee before charging.
If the party is short on gold, it keeps the selection and the items.
After payment, the result area shows each identified name and description
(`GUISTORE.py:1456–1486`).
