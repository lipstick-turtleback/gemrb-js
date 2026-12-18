# CHU outcome checks, 2026-12-18

## Initial findings

The previous audit saw no local change for 688 keys. Portrait events can change the selected actor vector, the actor under the cursor or the party order without changing a caption. Scrollbars require a new value before the change event. Inventory amount actions reject a single item. Check each outcome against the actual game state and the window after dispatch.

CH63-1. The live audit uses type 2 for wizard spells and type 1 for priest spells. Spellbook.js defines wizard as 1 and priest as 0. Its mage list also puts second and third level spells on the first page. Correct the fixture and verify the actual book contents. This is a tooling defect.

CH63-2. GUIMG 8 buttons 27–29 add spent copies on every press. With three known spells and six casts, the total climbed from 18 to 21 while the label still showed 6/6. GUIMG.py line 216 binds the mage action even for a shared book. Spellbook.cpp lines 746–761 allow the insert so that charging the shared pool can populate all spells. Preserve that engine operation and keep preparation off the shared book page. Verify right-click spell inspection separately.

CH63-3. The live audit memorized SPWI109, which BG2:EE does not ship. The action bar then held only eleven usable spells, so button 11 was correctly empty. Use SPWI116 instead. This is a tooling defect.

## Outcome

`npm run chu:live -- --outcomes --pack GUIW10` passes all 81 rows: party selection, locate, reorder, pause, pane height, message log, AI, select-all, reveal, rest, twelve cast and inspect pairs, inventory close, loot release, reform protection and the death exit. CH63-2 is fixed in GUIMG.js and pinned in gui-spellbook-window.test.js. CH63-1 and CH63-3 are fixed in the tool.

## Round 68 extension (inventory)

Seven GUIINV rows drive the real handlers: right-click item information, pick-up, a refused helmet drop, the class refusal for a fighter/druid holding a long sword (GUIScript.cpp:9557–9566), a hand-off to a fighter by changing the selection with the sword on the cursor, the swap with an occupied weapon slot (:9589–9600) and the return into the owner's backpack. Drops use `IE_ACT_DRAG_DROP_DST` as InventoryCommon.py:790 binds them; empty slots have no press handler (:844). All 88 rows pass.

Two apparent failures were fixture errors, recorded so they are not re-dug. The fighter template already holds SW1H01 in slot 35, so a drop there swaps rather than duplicating the item. The CRE equips a sword Jaheira's class cannot use, so the GUI correctly refuses to re-equip it.
