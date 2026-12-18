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

## Round 69 extension (store)

Five rows open ROGER's shop through the host's `openStore` and use the shopping window's own buttons. Selecting a stock row quotes its price on label `0x1000002b`. Buy (control 2) debits the party gold by that quote and puts one POTN04 in the backpack (GUISTORE.py:1066–1087). Selecting the purchase on the sale side quotes `saleQuote` on `0x1000002c`. Sell (control 3) credits that quote and removes the item (:1113–1133). Done on the service bar closes both windows and resumes the game. All 93 rows pass.

CH69-1. The first run bought POTN04 for 10500, ten times its marked-up price of 1050. The port's pricing was faithful; the fixture's party reputation was 0. Character generation normally sets it (BGCommon.py:25–27, bg2/Game.py:134). The harness skips chargen, and `JoinParty` copied the first member's `IE_REPUTATION` of 0 (Game.cpp:471). GUISTORE then reads REPMODST column `0 // 10 - 1 = -1`, which returns the table default of 1000%. The fixture now sets reputation 100 after the party forms. This is a tooling defect. With the fix, the sale pays 150: after the purchase the store holds two, so the buy-back markup is max(30 − 2 × 5, 20) = 20% of 750 (GUISTORE.py:1775–1785).

## Round 70 extension (container and records)

Two loot-window rows take a pile item into the pack and drop a pack item on the pile (Container.py:249–272). Each slot click writes `LeftIndex` or `RightIndex` through Button::DoToggle (Button.cpp:501–505) before the handler reads it. Calling the action directly would skip that write and read a stale index, so these rows release the mouse on the button.

Five GUIREC rows check the record sheet. A portrait click moves its name label and description to the newly selected PC, and selecting back restores them. Information, Kit info and Customize each open a window while the sheet stays open. Reform closes the sheet and opens the reform page (GUIREC.py:33–225).

CH70-1. The first selection row failed: the name stayed on Jaheira after MAGE was selected. The harness had called the HUD's `refresh()` instead of letting the game loop handle EF_SELECTION. Upstream runs the top window's `SelectionChangeHandler` from `GUICommonWindows.SelectionChanged` (GUICommonWindows.py:343–363). After `updateGameLoop()` the sheet follows, so the engine is correct. The round-68 inventory hand-off used the same shortcut plus a manual `updateInventoryWindow`. It now selects through the portrait and the loop as well. This is a tooling defect. All 100 rows pass.

## Round 71 extension (dialog)

One row starts a conversation the way `BeginDialog` does: `DialogChoose = -1`, then `InitDialog`. Everything after that goes through the game loop. `HandleGUIBehaviour` runs `GUIWORLD.DialogStarted` and the first `DialogChoose`, which prints the NPC's line into `MsgSys`. A textless transition opens the Continue or End button (Interface.cpp:1924–1955, GUIWORLD.py:81–105). Pressing it sets `DialogChoose`, and the next tick applies it. On AR0601 the only actor with a dialog is Jaheira. MAGE talks to her, her opening state ends on a final textless transition, and End closes the dialog. All 101 rows pass.

CH71-1. Three first attempts failed for harness reasons, recorded here so they are not re-dug. Calling `dialogChoose()` directly skipped `DialogStarted`, so no continue window existed. `HandleGUIBehaviour` reads the dialogue flags before `DialogChoose` sets `DF_OPENCONTINUEWINDOW` (Interface.cpp:1919), so the button opens one tick later. Button captions are uppercased, as the store's Done label already showed. The engine was correct each time.

## Round 72 extension (dialog replies)

A second dialog row covers numbered replies. AR0601 has no stranger whose opening lists replies, and Jaheira's other files (JAHEIRAP, JAHEIRAJ) open on Continue → End or refuse to start. The row therefore places the campaign template's recruitable NPCs beside the party one at a time, as fixture setup. It talks to the first whose opening state lists replies, which is MINSC7 (`MinscA`, 4 replies). Selecting reply 0 on the `MsgSys` text area runs DialogChoose through the Select action (DialogHandler.cpp:436–438). The reply is printed and the dialog moves to the next state. All 102 rows pass.
