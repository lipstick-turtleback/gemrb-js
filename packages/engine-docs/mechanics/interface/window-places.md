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
its parts (`Button.cpp:199–222`). In BG1:EE armor stood low and to the right. **Port deviation (owner request):** `centerDrawing` measures what is painted and
puts its middle in the middle of the control, in the inventory and in shops.

**No painted first letter.** `TextArea.cpp:478–509` begins a plain text with a letter of the capitals font, where the window file names one: BG1:EE's item page had a large
green P. The Enhanced Editions' other pages name none, Icewind Dale II's chapters have a golden one. `TextArea.capital` is off in every game (owner request), and the font stays for the signs in a record.

**The name (ITEMNAME-1).** It stands alone in the middle of the second plank, in the large letters of the question boxes if it fits and in those of the text
if not. In BG1:EE and BG2:EE the small icon beside it is gone, since the large drawing shows the same item; an item without a drawing has its icon in
that place. IWD:EE's art has a frame for the icon, so it stays. The page of a spell has the same letters (SPELLNAME-1).

**The side buttons** keep the capitals of their file (ITEMCAPS-1): upstream sets one flag in place of all others (`InventoryCommon.py:432`).

In a shop the page of IWD:EE and BG2:EE stood at the top of the screen, with the shop below showing. It now covers it (STORE-CENTRE-1).

## Descriptions and hints (DESCTEXT-1, ITEMTEXT-1)

The texts of the games have the same facts in several forms: with dashes or without, "Requires:" with one row below it or five. `Descriptions.js` reads
the signs of a text (an empty line, a dash, a colon at the end, a number) and never its words, so it works in every language. Then it lays it out one way:

- a heading, its list one step to the right, and details of an entry one step further;
- a second line begins under the first letter of its entry, not under the dash;
- a list of one entry goes on the line of its heading: "Requires: 12 Strength";
- one empty line between parts. No word is left out or changed.

Items, spells, abilities and the hints of the creation and level-up pages use it. Hints stand a few pixels further from their frame (`showHint`). The text
on the pages of items and spells of IWD:EE is narrower than its file says, clear of the frame on both sides (ITEMTEXT-1).

## Labels on the plates of the art (LABELPLATE-1)

Headings of the inventory and the shops of BG1:EE and BG2:EE, and the numbers in the medallions, stood up to 27 pixels beside the middle of the plates painted behind
them. `labelShifts` of the profile says how far each moves.

## Help, maps and the points to spend

- **Help.** The gears that pause the game have the border that the clock lays over them (`Clock.py:23–26`, HELPGEARS-1). Each name stands beside its
  button, in the letters of the other labels (HELPNAMES-1).
- **World map.** BG1:EE and BG2:EE began it under the compass and left a sixth of the page empty. It goes up to the heading now, behind the buttons
  (WMAPROOM-1), and its names have a dark edge (WMAPEDGE-1).
- **Weapons of a second class (DUALBAR-1).** The scroll bar stood on the post between the panels. It is inside the list, and the buttons and names moved left
  to make room.
- **Skills of a thief (SKILLBAR-1, SKILLROW7-1).** `LUSkillsSelection.py:129–131` takes control 26 for the scroll bar of the creation page; in the
  Enhanced Editions that is a button and the bar is 32, so the seventh skill, Set Traps, was out of reach. IWD:EE shows all seven at once, with control
  numbers in no order, which its profile lists (`skillRows`).
- **Titles (POINTTITLE-1).** IWD:EE has one title over the page of weapons where the other games have a heading over the names. It stays in the middle.
