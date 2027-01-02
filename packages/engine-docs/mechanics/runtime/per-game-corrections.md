# Corrections for one game

[Executable tests](../../test/runtime/per-game-corrections.test.js) · [Against the games' files](../../test/runtime/per-game-corrections.install.test.js) · [Gate](../../../../scripts/check-games.mjs) · [Which game is running](game-profiles.md) · [Audit](../../../../docs/engine/archive/audits/audit-bgee-windows-2026-12-27.md)

**Question.** A window of BG1:EE needs another correction than the same window of BG2:EE. Where does it go, and how does
the shared code learn of it?

The Enhanced Editions share the scripts of their windows, and nearly all numbers of the controls in them. Their art, the
places in the window files and the numbers of the texts differ. Everything this port corrects there used to hang on
upstream's own check `isBG2EE`, in some 25 modules, so BG1:EE got none of it.

## Three kinds of difference

| Kind                                | Example                                             | Where it lives                                     |
| ----------------------------------- | --------------------------------------------------- | -------------------------------------------------- |
| Upstream tells the games apart      | `GameCheck.IsBGEE ()` picks another control         | in the script, as upstream has it, with its cite   |
| A game's own table                  | `gender.2da`, the messages in `strings.2da`         | `engine/src/data/unhardcoded/` (vendored, by game) |
| This port corrects what looks wrong | a scroll bar on the frame, a caption without a text | the profile of the game, `game-profiles/src/`      |

A correction that holds for every game belongs to none of them: it is written into the shared code.

## A profile is data

`games/index.js` picks the profile by the type of the running game. Games without a profile keep the upstream layout.

| File       | Content                                                                                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ee.js`    | what follows from the controls of a page and so holds for every Enhanced Edition, and helpers for the others                                                                                                                  |
| `bg2ee.js` | the measured places of BG2:EE                                                                                                                                                                                                 |
| `bgee.js`  | the measured places of BG1:EE, and its numbers of texts                                                                                                                                                                       |
| `iwdee.js` | independent portraits, book grids, dialog insets, options and string numbers for IWD:EE                                                                                                                                       |
| `iwd2.js`  | the script heading, missing scroll bar images, the smooth letters of its picture fonts, the margin of its texts, its action bar, the narrow panel, the labels of its shops, sleepers who wake when hurt, and casts in the log |
| `pstee.js` | the fonts and rule corrections that Planescape: Torment EE shares; its windows are PST's own                                                                                                                                  |

The [IWD2 review](../../../../docs/engine/archive/audits/audit-iwd2-window-content-2026-12-27.md) identified two exceptions.
CHUImporter.cpp:305–309 uses the supplied font. Only GUIREC 11 control 0x0fffffff substitutes NORMAL for GBTNSTD.
CHUImporter.cpp:347–350 drops a bar if the animation is missing. For absent GUIWSBR or GUISTSCR, use the whole
default frame set (GUIClasses.py:15–39, Main.py:44–50). A supplied resource still wins.

The shared code never asks for the game. It asks for the correction by its id, or for a number:

- `corrects(svc, "GRIDBAR-1")`: does this game take it? The id is that of the [ledger](../../../../docs/engine/found-issues-archive.md).
- `placePage(window, svc, "inventory")` moves the controls that the profile lists for that page. All places count from the corner of the window, also that of a scroll bar inside a text.
- `bars` of the profile: the place of a scroll bar that the window file puts on the frame. The loader of the windows asks for it (`barPlace`), so the text beside the bar adapts and no page needs a call. This is the way for a bar; `placePage` is for pages whose texts move too.
- `planks` of the profile: the middle of the plank that the art paints behind a title or a name. The label moves until its letters stand
  there (`placeOnPlank`, PLANK-1). The middle of the letters is asked of the font: halfway between that of a capital and that of a small letter.
  `tools/chu-planks.mjs` measures the art of IWD:EE and writes the list.
- `plainFonts`: the font a label gets in place of the one its file names (PLAINLABEL-1).
- `plainIcons`: the sets of small pictures that are a part of the panel in this game (ICONRULE-1). The finer pictures draw no dark line around them;
  the [table](../../../finer-pictures/docs/how-it-works.md#outlines-and-glow) has every kind and game.
- `pageFont`: the font of a large box of text, and how large such a box is (PAGETEXT-1).
- `labelShifts`: how far a label moves to the middle of its plate (LABELPLATE-1), and `itemPlate`: where the name of an item goes (ITEMNAME-1).
- `skillRoom`: the frames that the art paints around the skills on the level-up page. A class without skills gets the text on its weapons there,
  over a plain piece of the same art (`coverArt`, SKILLROOM-1).
- `textRef(svc, 34586)`: the scripts name texts by BG2's numbers; this gives the game's own (BGEE-TEXT-1). Only for numbers in the code. One from a file of the game is right already.
- `gameProfile(svc).levelUpShift` and its like: a measured number. The [typedef](../../../game-profiles/src/index.js) explains each.

## To add a game

A game has three places of its own. The shared engine gets no line for it, and `npm run check:games` holds that.

| Place                                                                | What goes there                                                                                                                                          |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`data/installations.js`](../../../engine/src/data/installations.js) | its type, its tables and overrides, the folder of its scripts, its number in `engine.lua`                                                                |
| `GUIScripts/<game>/`                                                 | the scripts it has in place of the shared ones, listed in `modules.js` there and in [`GUIScripts/modules.js`](../../../engine/src/GUIScripts/modules.js) |
| `game-profiles/src/<game>.js`                                        | everything measured or corrected for it, as data, listed in the [index](../../../game-profiles/src/index.js)                                             |

A game that shares another's windows names that game's folder in `scripts` of its installation and needs no scripts of its own:
IWD:EE does so with BG2's, and PST:EE with PST's. [`ScriptModules.js`](../../../engine/src/plugins/GUIScript/ScriptModules.js) looks a
window up in the game's folder first and in the shared scripts second, as GUIScript.cpp:13241–13254 sets its path.

Then find out what differs:

1. `npm run chu:live -- --extended --root <game>` draws every page. Look at them beside those of BG2:EE.
2. `npm run games:texts` lists the numbers in the scripts that are another text; `-- --find <words>` finds the right one.
3. Write what differs into the profile, not into the script. A new kind of correction gets an id and a row in the ledger.
4. Add the game to the test against the files: each number must be the same text, each moved control must exist and stay inside its window.

`npm run check:games` refuses a further `isBG2EE`, `isBGEE` or `isIWDEE` in the shared scripts, a further check for a family of games
(`isAnyEE`, `isPST` …) outside them, an import of one game's profile, scripts or tables from shared code, and an id that is asked for but in no profile, or the other way round.

## Icewind Dale Enhanced Edition

The dependency-free [profile package](../../../game-profiles/src/index.js) owns the registry and data. The engine adapter
passes only the game type. Missing types get an empty profile. Shared scripts consume the fields and keep upstream game
checks separate. A new game opts into each correction independently.

[The installed-file review](../../../../docs/engine/archive/audits/audit-game-profiles-2026-12-30.md)
separates edition identity from window layout. The profile selects the spell and ability
control numbers, portrait columns, item placement, load artwork, action count font,
day parts and record captions. The party window layout does not select a departure
dialogue (`PartyReform.py:78–87`). BG:EE and BG2:EE request the post-dialogue file.
Icewind Dale dismisses the member directly.

**IWDDIAL-1.** The GUIW panel gives control 9 a 74 × 74 CGEAR with a complete face.
The 73 × 55 CDIAL drawn beneath it (`Clock.py:17–26,48–51`, `Button.cpp:152–196`)
leaves its gold corners visible. Port deviation requested by the owner: only the IWD:EE
profile omits that picture. The animation, pause click and hourly tooltip remain active.
IWD2 uses its own control 10 and keeps its hour picture.

The level-up and resistance rows resolve the script's string numbers via the profile
(`LevelUp.py:310–431`, `GUIREC.py:578–621`). IWD:EE uses 34688 for spell levels,
15581 for magic and 34670 for level drain. BG:EE uses 24588–24603 for the results,
24445–24453 for resistances and 24415 for the stock biography.

IWDPLACE-1 follows the installed GUIMG and GUIPR grids. GUIMG.py:106–138 and GUIPR.py:52–75 move twelve slots to
one strip. Here both pages have eighteen prepared slots in three rows. The mage has 32 known spells on two pages
while the priest and sorcerer have 24. After a reload, CREImporter.cpp:883–888 asks for S.
If this small portrait is missing, IWDPORT-1 fits the actor's larger portrait in the party bar
(PortraitWindow.py:374–375). The original actor references stay intact. The same correction fills
the saves: IWD:EE ships only `_L` (420 × 660) and `_M` portraits, never the `_S` that
`Actor::CopyPortrait(1)` names (`Actor.cpp:6518–6525`), so `DoSaveGame`'s `PORTRT<i>.bmp` came out
missing and the load window's six frames stayed empty. Where the profile takes IWDPORT-1 the save
writer falls back to the large portrait, written at its true size as upstream asks
(`SaveGameIterator.cpp:437–440`); every other game keeps upstream's result byte for byte. GUIREC 18 and GUICG 11 share a 210 × 330 opening. Both custom portrait pages
put the lists below the pictures. Journal tab captions use the local string numbers (GUIJRNL.py:48–74).
See [options](../interface/options-window.md) for IWDOPT-1.

IWD:EE takes two corrections made for BG1:EE: its record sheet names all seven skills of a thief, the base THAC0 and the bonus of a
weapon style (RECORDROWS-1), and the die of the first level counts in full (FIRSTHP-1). The spells of a book page are sorted by name in
every Enhanced Edition (SPELLSORT-1); upstream names BG2 and BG1:EE only (`GUIMG.py:203`, `GUIPR.py:133`).

## What BG1:EE needed

- **Campaign chooser (STARTVER-2).** The profile sets the version frame to 280 × 30 around the same horizontal centre. The 241 px REALMS line outgrew even the widened 200 px label (Start.py:81–82).

- **Texts (BGEE-TEXT-1).** Its interface texts are at 24130–24682 and 32192–32297. The numbers of BG2 are empty there or a line from a dialogue.
- **Tables (BGEE-GENDER-1, BGEE-SPLKN-1, BGEE-STRINGS-1).** Pronouns, the spells of a new mage and the messages of the engine.
- **Hints of the load screen (LOADHINT-1).** Upstream takes a row of `loadhint` (`bg2/LoadScreen.py:20–26`). The table of BG1:EE still has the numbers of BG2, which are lines of speech or empty here. The game has nine fitting hints at 24605–24614, and the profile lists them (`hints`). The table of IWD:EE is empty, so that game tells none.
- **Pages (BG2PAGES-1).** Its window files are laid out like BG2's, but upstream's `IsBG2OrEE` leaves it out: level buttons of the books from 61, the record sheet with three more skills (RECORDROWS-1).
- **The first level (FIRSTHP-1).** The die of the first level counts in full, as in the old edition.
- **Leaving the party (LEAVEDLG-1).** The parting dialogue is set as in BG2, or a companion cannot be asked back.
- **Tables with their own order or answers (XPROW-1, ITEMDIAL-1).** The rows of `xpbonus.2da` stand in another order, and `itemdial.2da` answers `-1` where the others say `*`. Both are read so that it does not matter, for every game.
- **Lasting actions (BGEE-MODAL-1).** Their messages are numbers of this game.
- **Places.** The option pages, character creation, the custom portrait, the books, the frames of portraits and the margins of 40 texts, measured in its own art.

## Scroll bars

Every bar of both games was measured at both ends, also those that show only with a long text. Where one touched the
frame, it moved:

| Page                                                                                                           | What was wrong                                                                                | Now                                                                       | Id           |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------ |
| level-up, list of proficiencies                                                                                | the bar stood on the frame                                                                    | 23 to 26 px to the left, with the names and the buttons                   | POINTBAR-1   |
| second class, list of proficiencies                                                                            | the bar stood on the post between the panels                                                  | inside the list, 30 and 33 px to the left, with the names and the buttons | DUALBAR-1    |
| shop: buy and sell, steal, bag                                                                                 | both bars on the frame beside the lists, their lower ends on it below                         | inside the lists, 6 px from the frame; the names end before them          | STOREBAR-1   |
| shop: identify, heal, drinks in BG1:EE                                                                         | the bar beside the middle of its strip                                                        | inside the list, as in a shop                                             | STOREBAR-1   |
| inventory, record: boxes of numbers                                                                            | right side or lower end on the frame                                                          | inside, and the text ends at the bar                                      | TEXTBAR-1    |
| journal                                                                                                        | the lower end on the frame                                                                    | 5 px shorter in BG2:EE, 4 in BG1:EE                                       | TEXTBAR-1    |
| sound options                                                                                                  | the bar of the description outside its box                                                    | at the right edge of the box                                              | TEXTBAR-1    |
| save: the Cancel button                                                                                        | 4 px above the middle of its painted frame in BG2:EE                                          | in the middle, as on the page for loading                                 | SAVECANCEL-1 |
| load and save                                                                                                  | the upper end across the frame in BG2:EE, on it in BG1:EE; 8 and 2 px apart on the two pages  | below it, at one place on both pages                                      | BARPLACE-1   |
| note on the map, messages, new priest spells, portrait of one's own in BG2:EE; level-up and creation in BG1:EE | an end or a side on the frame, some only with a long text                                     | up to 10 px shorter, some 5 or 6 px to the left                           | BARPLACE-1   |
| contingency, dual class in BG1:EE                                                                              | rod and knob drawn with the picture of the upper arrow, since the file leaves the numbers out | the pictures that all other bars have                                     | BARFRAMES-1  |
