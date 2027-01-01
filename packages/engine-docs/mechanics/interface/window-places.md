# Where things stand in the windows of IWD:EE

[Executable tests](../../test/interface/window-places.test.js) · [Corrections for each game](../runtime/per-game-corrections.md) · [Window drawing](window-drawing.md)

A window file says where each control stands, and the picture behind it has planks, frames and parchment painted in. In IWD:EE the two do
not always agree. The profile of the game has the better places, all measured in its art.

- **Titles and names (PLANK-1).** The letters stand in the middle of the plank behind them. `placeOnPlank` in
  [`ChuMeasures.js`](../../../engine/src/GUIScripts/ChuMeasures.js) moves the label while the window is built. The middle of the letters is halfway
  between that of a capital and that of a small letter of the font, because a line has more room above its letters than below, or the other way around.
- **Creation pages (CGPOS-3).** A page stands in the middle of the room under the title of the overview, from left to right and from top to
  bottom. Most pages fill that room.
- **Gold and cost in the stores (STOREGOLD-1).** They end 10 pixels before the frame.
- **The text on a weapon at level up (SKILLROOM-1).** A class without skills gets it in the place of the skills, over a plain piece of the same
  art, because the frames around the skills are part of the picture.
- **The chapter in the journal (CHAPTERMID-1, PROLOGUE-1).** It is in the middle of its plank. IWD:EE has a text area there and the other games a
  label. Chapter 0 is called the prologue in BG1:EE and IWD:EE, and the arrows lead back to it.
- **The empty slots of the priest scroll** show two corners. That is the picture `SPELFRAM` of all three games, not a fault.

## The page of an item (ITEMART-1, PLAINSTART-1)

The large drawing (`InventoryCommon.py:444–452`, `GUISTORE.py:1547–1555`) has empty margins of any size in its file, and upstream centers the hotspots of
its parts (`Button.cpp:198–222`). In BG1:EE armor stood low and to the right. **Port deviation (owner request):** `centerDrawing` measures what is painted and
puts its middle in the middle of the control, in the inventory and in shops.

**No painted first letter.** `TextArea.cpp:478–510` begins a plain text with a letter of the capitals font, where the window file names one: BG1:EE's item page had a large
green P. The Enhanced Editions' other pages name none. `TextArea.capital` is off in all three, and the font stays for the signs in a record.

In a shop the page of IWD:EE and BG2:EE stood at the top of the screen, with the shop below showing. It now covers it (STORE-CENTRE-1).
