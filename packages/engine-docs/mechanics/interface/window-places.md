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
