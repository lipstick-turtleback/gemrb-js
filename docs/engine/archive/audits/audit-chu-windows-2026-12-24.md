# Audit: every CHU window, its labels, buttons and geometry — 2026-12-24

Owner request: look at every window and every label and button in it; check look, margins, padding and the
arithmetic of each position. Written before any fix (AGENTS.md rule 20).

## Method

- **All authored windows.** `npm run chu:gallery` drew the 476 windows of the stock BG2:EE packs; `chu:interact`
  pressed 4,449 controls; `chu:layouts` and `chu:outcomes` ran in full. No draw error, no exception, no missing control.
- **Windows with their scripts.** `npm run chu:live -- --extended` opened every page the scripts can open, at 1366x768,
  23 of them new for this audit: each step of character creation, level-up, dual-class and the high-level abilities.
  Every control was clicked, and each page was drawn before and after and looked at.
- **Measured.** A new step (`tools/chu-measure.mjs`) checks for each visible control: inside its window, no overlap
  with a neighbour that also answers, picture as large as the frame, text inside the frame, centre answers a click.
- **Real letters.** The pages use the game's own TrueType faces, so widths and heights are those of the game.

## Findings

| ID           | Window                                                                                    | What is wrong                                                                                                                                                                                                                   | Upstream                             |
| ------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| CGPOS-1      | Character creation: abilities, colours, colour picker, portrait, export                   | The page floats up to 81 pixels too high: a second row of Back/Done above the first, and a seam. The file places every page flush with the bottom of its frame (y = 768 − height, all 26 windows).                              | same; asks for the classic game only |
| CGSPELL-1    | Character creation: mage spells                                                           | The Back button (GUICG 7:42) has no text and does nothing, and Escape does not go back.                                                                                                                                         | same; looks for the classic id 29    |
| GRIDBAR-1    | High-level abilities, new spells                                                          | With more than 25 abilities the scroll bar stands across the third column of icons. The spell pages scroll with a bar at the far side of the description, or (character creation) with none, so later spells cannot be reached. | same; classic coordinates            |
| SHAMAN-1     | Character creation: class                                                                 | "Shaman" is in small letters, all other classes in capitals.                                                                                                                                                                    | same                                 |
| SKILLNUM-1   | Character creation, dual-class: skills                                                    | "You have been given extra percentage points": the number is missing.                                                                                                                                                           | same; the token is never set         |
| SPELLTITLE-2 | Priest spell description                                                                  | The title stands left of the middle. The mage's page was corrected as SPELLTITLE-1, the priest's was missed.                                                                                                                    | same                                 |
| EDITMID-1    | All one-line text fields (save name, character name, export name, split amount, map note) | Text and caret stand at the top edge of the field.                                                                                                                                                                              | same; asks for the middle, ignored   |
| REFORMSLOT-1 | Reform party                                                                              | Only the first empty place is hidden, so stray empty frames remain. A bare "0" stands in the window when nobody has to leave.                                                                                                   | same (`break`)                       |
| PORTTITLE-1  | Custom portrait                                                                           | The page is titled "gender" in character creation and has no title in the game.                                                                                                                                                 | same                                 |
| HIDDENOPT-4  | Hidden options                                                                            | The lower tip of every gem is cut off.                                                                                                                                                                                          | own page                             |
| OPTBTN-1     | Options                                                                                   | "GEMRB OPTIONS" has three spaces.                                                                                                                                                                                               | same                                 |
| LISTTOP-1    | Spells, high-level abilities, kits, racial enemies                                        | The lists open at their last row, and one empty row follows it.                                                                                                                                                                 | same                                 |
| LASTPICK-1   | Character creation: gender, race, class, multiclass, alignment, racial enemy              | The last entry is lit before anything is chosen. Scrolling the racial enemies or multiclasses replaces the choice.                                                                                                              | same                                 |
| THAC0-ABS-1  | Record sheet                                                                              | With an effect that sets THAC0 to -20 the sheet reads 25769803591.                                                                                                                                                              | port only                            |

LISTTOP-1, LASTPICK-1 and THAC0-ABS-1 were found while the first corrections were checked and were added then.
All findings were fixed the same day.

## Looked wrong, is right

- "Scimitar / Wakizashi / Ninjat": the letter ō was missing in the audit tool's letters, not in the game. The tool is corrected.
- The GemRB button and two menu buttons do not overlap: the button lies inside the logo, and the first measurement
  took its position for one in the window.
- A click on the middle of a text area or text field reaches the text inside it, which is what the control wants.
- Authored so: slider frames that overlap by 10 to 12 pixels, 32-pixel gems in 44-pixel frames, 61x91 portraits in
  64x90 frames, the arrows in the corners of the world map, two black squares at the end of the colour picker, the three
  empty wells under the skills, the crosshatched strip beside "Customize", small capitals beside plain capitals, and the
  lower-case look of a capital I in the title letters.
- "lbs" in the store is one glyph of the font. A half line at the end of a scrolling text shows that there is more.
- "Customize" is grey for companions, and only the hero has Biography: rules of the game.

## Not covered

Multiplayer windows and packs no script of BG2:EE opens were seen as authored pictures only.
