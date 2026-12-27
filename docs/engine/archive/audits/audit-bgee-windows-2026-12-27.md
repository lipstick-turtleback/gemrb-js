# Audit: Baldur's Gate: Enhanced Edition, its tables, texts and windows — 2026-12-27

Owner request: verify the support of BG1:EE, then put every visible element of its windows right. Written before any
fix (AGENTS.md rule 20).

## Method

- **Headless.** 26 test files that read the game: 144 passed, none failed. All 520 areas were loaded with a party of
  five and ran 300 ticks each: no exception. 15 areas without a tile map and 329 missing resource names are in the data.
- **In the browser.** New game, character creation, Candlekeep, a dialogue, record, inventory, journal, book, map, an
  automatic and a named save. Not played: loading a save, fights, travel, rest, shops, level-up, the Black Pits, the tutorial.
- **Texts.** Every string number in `GUIScripts/*.js` was looked up in the text files of BG1:EE and BG2:EE. BG1:EE has
  34,000 texts, and its own interface texts are at 24130–24682 and 32192–32297.
- **Windows.** The controls of all 475 windows were compared: 198 are the same as in BG2:EE. BG2:EE and IWD:EE share 231. The ids are nearly the same everywhere, most frames differ by 1 to 3 pixels.
- **Pictures.** `npm run chu:live -- --extended` drew every page of both games at 1366x768. All were looked at side by side.
- **Scroll bars.** Both ends of every bar of both games, about 80 in each, drawn beside the frame, also of bars that were hidden.
- Not covered: Siege of Dragonspear (`dlc/sod-dlc.zip` is not mounted, BGE-1). The shop pages came later, once `chu:live` knew shops of this game (BGEE-STORE-1).

## Tables

| ID             | Table                          | What is wrong                                                                                                                                                   |
| -------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BGEE-GENDER-1  | `gender.2da`                   | Holds the numbers of BG2:EE, so `<PRO_HESHE>` and its relatives put sentences of the journal into descriptions, spells and dialogues. BG1:EE's are 24553–24571. |
| BGEE-SPLKN-1   | `splwizkn.2da`, `splbrdkn.2da` | Those of BG2: a new mage picks 40 spells of levels 1 to 9. It is 2 of level 1, and none for a bard.                                                             |
| BGEE-STRINGS-1 | `strings.2da`                  | At least 24 of 200 messages name another text, such as "nothing to say", "cannot save in combat" and "trap found"; 28 lie past the end of the file.             |

## Texts of the windows

BGEE-TEXT-1: about 100 numbers in the scripts are right only in BG2:EE's file. On BG1:EE the caption is empty or a line
from a dialogue. Upstream has separate numbers for a few of them (record sheet, level-up) and none for the rest. Seen:

- **Blank:** start over, revert, clear, open container, release familiar, assign keys, kit description, base THAC0, none,
  pick for me, the three journal tabs and "add", the two choices of the import page, both captions of a bag.
- **Another text:** "No. Baeloth has tasked me…" as the title of the kits, "Mage Book" as the title of a contingency,
  "The wolf-men. They attack us…" for "Mage Spells", character lines for "by name" and "by date".
- **Number 8786:** "Lying scoundrel! …" on the button "Heal" of the temple.

## Windows

| ID             | Window                                        | What is wrong                                                                                                                                     |
| -------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| BGEE-CHECK-1   | all option pages                              | A box or gem never shows that it is chosen. On Hidden options none are drawn.                                                                     |
| BGEE-SLIDER-1  | gameplay, sound, feedback                     | The knobs hang below the bar, and full volume stands at 57% of it.                                                                                |
| BGEE-OPT-1     | options                                       | The version stands on the ring, "GemRB options" is blank, "Character sounds" stands inside the description, unused graphics settings look usable. |
| BGEE-BOOK-1    | mage and priest book                          | The level buttons are read from 61, but start at 56: another level is lit, one button is missing. Slots stand off the strip, labels off the line. |
| BGEE-CGPOS-1   | character creation                            | Abilities, voice, colours and export float about 80 pixels too high, over a second row of buttons.                                                |
| BGEE-PORT-1    | custom portrait, dual class                   | The help is squeezed into the right half, the title is that of another page. The small portrait of a dual class does not fill its frame.          |
| BGEE-MARGIN-1  | all long texts                                | The text touches its frame.                                                                                                                       |
| BGEE-ROWS-1    | level-up, skills, proficiencies               | Titles, names and points are not on one line.                                                                                                     |
| BGEE-EMPTY-1   | new spells, high-level abilities              | A second button without a text.                                                                                                                   |
| BGEE-SPELL-1   | description of a priest spell                 | Title and name are drawn over each other.                                                                                                         |
| BGEE-NOTE-1    | note of the journal                           | The date is dark on dark.                                                                                                                         |
| BGEE-VERSION-1 | start menus                                   | The version is right of the middle, and cut to "GemRI" on the first.                                                                              |
| BGEE-BAR-1     | contingency                                   | The trough of the scroll bar is drawn with the picture of its arrow.                                                                              |
| STOREBAR-1     | shop, both games                              | The scroll bars of the lists stand on the frame, their lower ends too.                                                                            |
| POINTBAR-1     | level-up, both games                          | The scroll bar of the proficiencies stands on the frame.                                                                                          |
| TEXTBAR-1      | inventory, record, journal, sound; both games | Scroll bars that show only with a long text touch the frame or lie outside their box.                                                             |
| IMPORT-SPARE-1 | import of a character                         | A third button that nothing uses or names.                                                                                                        |

## Other

| ID           | Where                             | What is wrong                                                                                           |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------- |
| BGEE-FILM-1  | `apps/game/boot/open-game.js`     | The language folder is unset, so no film in it is found, the introduction among them.                   |
| BGEE-STORE-1 | `GUISTORE.js` `releaseRightStore` | Closing a shop that did not open throws. Found because `chu:live` asks for a shop that only BG2:EE has. |
| STARTVER-1   | `Start.js` `runStartBG1EE`        | The title of the first page is cut to "GemRI".                                                          |
| BGEE-EQUIP-1 | `CharGenEnd.js`                   | `EquipWeapon()` is in no `action.ids`, so a new hero holds no weapon. The same in BG2:EE.               |

## Cause

One cause explains most rows. Upstream's checks tell `bg2ee` from `bgee`, and everything this port corrected for BG2:EE
hangs on the same check, `isBG2EE`, scattered over some 25 modules. A correction for one game is not visible as such, and
another game gets none of them. The next game would need the same search again. So the corrections move into one profile
for each game ([decisions](../../decisions.md), 2026-12-27).

## Looked wrong, is right

- The button of the world map has no plate: authored so.
- The sliders of the graphics page overlap by 8 to 12 pixels: authored so.
