# Round 11 audit — the inventory and container layer (2026-12-16, r2101)

Read-only sweep against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior wins,
rule 11). Probe scripts, dumps and the pre-fix report stay in
`grb-tmp/round11/inventory-items/` (rule 16); this page keeps the findings and the counts.

## 0. Scope and method

In scope: `Inventory.cpp` (all 2 236 lines) + `Inventory.h`, `Item.cpp`/`Item.h`,
`Map.cpp:3145–3300` (piles), `TileMap.cpp:160–235`, `Container.cpp`, `Cache.h`,
`GameData.cpp:150–177`, `Interface.cpp:181–215,3225–3356,3632–3645`, `Store.cpp:237–278`,
`STOImporter.cpp:100–171`, `GUIScript.cpp:6513–6589,6815–6895,9120–9203,9351–9615`,
`Triggers.cpp:2165–2268`, and the Python `GUIScripts/InventoryCommon.py`, `Container.py`,
`GUISTORE.py:1747–1801`.

Method: each oracle body read with its callers, the ported mirror read line by line, then the
mandated vectors driven numerically (empty-slot add vs full stack, one over the stack cap, a
partial-stack drop, a pickup onto a full inventory, an expired item, a charged item at 0 / 1 /
max, a swap), with expected values transcribed from the C++ text. **131 assertions: 126 match the
oracle, 5 are the leak proofs.**

## 1. Findings — one law, seven sites

`GameData::GetItem` hands out a reference-counted `Item*` (`Cache.h:38`) and **every** path owes it
a `FreeItem(itm, ref, false)` (`GameData.cpp:174–177`); the law and its first fixes (INV-1…4,
r2093) are on [the inventory page](../../mechanics/items/inventory.md#the-item-cache-reference-law).
The port keeps it inside `Inventory.js` (all 13 cache-touching methods balance) and broke it at the
item/container seams: the cache can no longer evict what a leaked reference pins, so `ItemCache`
grows for the session and `BreakItemSlot`'s `FreeItem(…, true)` eviction (`Inventory.cpp:1721`)
never fires.

| id         | pri | port location                                                                                                                                                                | oracle cite                                                                | finding                                                                                                                                                                                                                                                    | state                                                                                                                                                         |
| ---------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **INV-30** | P2  | `plugins/GUIScript/GUIScript.js` `dropDraggedItem`                                                                                                                           | `GUIScript.cpp:9514` acquire; `:9525,:9534,:9544,:9552,:9563` release      | Every drop leaked one reference (7 exits, 0 releases). The fix also restores the drop sound the port never played (`:9560` `OverrideSound` → the tail `Play`, `:9609–9611`): the message on a full inventory no longer returns early, exactly as upstream. | **fixed r2101**                                                                                                                                               |
| **INV-31** | P2  | `core/Interface.js` `ItemDragOp` ctor                                                                                                                                        | `Interface.cpp:183` acquire, `:190` release                                | A drag start pinned the ITM for the session; the release sits after the two icon lookups, where C++ puts it.                                                                                                                                               | **fixed r2101**                                                                                                                                               |
| INV-32     | P3  | `plugins/GUIScript/GUIScript.js` `setItemIcon`                                                                                                                               | `GUIScript.cpp:6522`→`:6586`; item2 `:6558`→`:6570`                        | Neither the item nor the stacked `item2` was released; one release per call at the end plus item2's own, neither used by any caller.                                                                                                                       | **fixed r2101**                                                                                                                                               |
| INV-33     | P3  | `plugins/GUIScript/GUIScript.js` `getContainerItem`                                                                                                                          | `GUIScript.cpp:6850`→`:6860`                                               | The dict builder returned without releasing.                                                                                                                                                                                                               | **fixed r2101**                                                                                                                                               |
| INV-34     | P3  | `plugins/GUIScript/GUIScript.js` `overrideSound`                                                                                                                             | `GUIScript.cpp:6866`→`:6879`                                               | Both `ChangeContainerItem` arms leaked the sound lookup's reference.                                                                                                                                                                                       | **fixed r2101**                                                                                                                                               |
| INV-35     | P3  | `core/Store.js` `rechargeItem`/`identifyItem`, `core/StoreSession.js`'s junk-row test                                                                                        | `Store.cpp:239`→`:260`, `:269`→`:277`; `STOImporter.cpp:111–121`           | A shop load pinned one reference per row, a sale two. The `StoreSession` check now releases before its `continue`.                                                                                                                                         | **fixed r2101**                                                                                                                                               |
| **INV-36** | P2  | 16 direct `gameData.getItem` reads under `GUIScripts/` (`InventoryCommon.js` ×8, `ActionsWindow.js` ×2, `pst/GUIINV.js`, `PaperDoll.js:484`, `GUISTORE.js`, `GUIREC.js:139`) | `GUIScript.cpp:9120`→`:9203` (`GemRB.GetItem` builds a **dict** and frees) | The port's `GemRB.GetItem` seam hands the live `Item` object to the scripts (`boot.js`'s `getItem: (ref) => gameData.getItem(ref, true)`), so the scripts hold references nobody can release.                                                              | **open** — the faithful fix is the dict projection at the seam plus a releasing reader for the 16 sites; recorded with that plan rather than a per-site patch |
| INV-37     | P4  | `GUIScript.js` swap arm                                                                                                                                                      | `GUIScript.cpp:9600`                                                       | **Disproven**: the `ranged` divergence is unreachable (the pre-check refuses that case first).                                                                                                                                                             | disproven                                                                                                                                                     |
| INV-38     | P4  | `core/Inventory.js` `dropItemAtLocation` (resref overload)                                                                                                                   | `Inventory.cpp:842–870`                                                    | **Disproven as a divergence**: the port reproduces upstream's erase-while-looping quirk exactly.                                                                                                                                                           | disproven                                                                                                                                                     |

## 2. Clean, with counts

| area                                                                                                                                                                                                   | assertions | mismatches |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ---------- |
| Stacking and quantities (`AddSlotItem`, `MergeItems`, `RemoveItem`, `FindCandidateSlot`, `AddStoreItem`, `ItemsAreCompatible`'s `STACKED` law)                                                         | 41         | 0          |
| Charges (`UseCharge`, `ChargeAllItems`, `SanitizeCharges`, the ITM `StackAmount` word at 0x38)                                                                                                         | 30         | 0          |
| Expiry (`ResolveExpiry`, `CheckExpiry`, `BreakItemSlot`, the container-vs-actor call graph)                                                                                                            | 12         | 0          |
| Drops, piles, swaps (`DropItemAtLocation` both overloads, `Map::GetPile`, `TileMap::GetContainer`, `Container::AddItem/RemoveItem`, the chest-capacity "always fits" law, `MAX_GROUND_ICON_DRAWN` = 3) | all match  | 0          |
| Slot arithmetic and equip bookkeeping (`Init` sentinels, the six setters, `GetShieldSlot`'s IWD2 form, `SetEquippedSlot`, `EquipItem`'s nine slot effects and six release paths, `WhyCantEquip`)       | all match  | 0          |

## 3. Oracle names the brief guessed wrong

`SwapItems`, `AddItemToPile`, `RemovePileItem`, `Item::RechargeItem`, `IE_WEIGHT` (the weight stat
is `IE_ENCUMBRANCE` 71), and `stackable.2da` (the cap is the ITM's `StackAmount` word at 0x38,
`1 → 0`) do not exist. There is **no pile capacity law** — a container always has room
(`Container.cpp:105`); the only limit is the three ground icons drawn.
