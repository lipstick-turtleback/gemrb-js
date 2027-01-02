# Records and names — which of an actor's four names a surface shows

The record sheet (`GUIREC`), the inventory, the spellbook pages, the portrait bar and the store
windows all print a party member's name, and GemRB gives an actor **four** names. Almost every
wrong-name bug in this port has been a surface asking for the wrong one.

## The four names, and the one binding that chooses

`GemRB.GetPlayerName (pc, Which)` (`GUIScript.cpp:5470–5490`) is the law:

| `Which`             | accessor                              | what it is                                        |
| ------------------- | ------------------------------------- | ------------------------------------------------- |
| `0`                 | `Actor::GetShortName` (`Actor.h:677`) | the short name — what a CRE's name field holds    |
| `1`                 | `Actor::GetLongName` (`Actor.h:682`)  | the long name — an NPC's full title               |
| `2`                 | `Actor::GetScriptName`                | the scripting name (`none` for a protagonist)     |
| `-1`, anything else | `Actor::GetDefaultName`               | long name once the actor has talked, short before |

`Which` is initialised to `0` (`GUIScript.cpp:5474`), so a bare `GetPlayerName (pc)` is the
**short** name —
`ImportFile.py:49` and `LevelUp.py:84` rely on that.

**The trap:** `Scriptable::GetName` — the port's `actor.getName()` — is _not_ one of these four. For
`ST_ACTOR` it returns `GetLongName()` (`Scriptable.cpp:1603–1625`, `Scriptable.js:1117–1139`), so a
label written as `setText(actor.getName())` prints the long name even when the line above it says
`GetPlayerName (pc, 0)`.

## The surfaces

| surface                                                       | oracle line                                                                  | name                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| record sheet, name label `0x1000000e`                         | `GUIREC.py:114–115`                                                          | short                                                |
| record sheet, information page `0x10000000`                   | `GUIREC.py:698`                                                              | long                                                 |
| inventory, name label `0x10000032` (BG2, and IWD2's own page) | `bg2/GUIINV.py:133–134`, `iwd2/GUIINV.py:178–179`                            | short                                                |
| mage book title `0x10000035`                                  | `GUIMG.py:158–160`                                                           | short                                                |
| priest book title `0x10000035`                                | `GUIPR.py:94–96`                                                             | short                                                |
| IWD2 spellbook title `0xfffffff`                              | `iwd2/GUISPL.py:157–158`                                                     | short                                                |
| store / rent / steal name labels (`STONAME`)                  | `GUISTORE.py:985`, called from `:1186`, `:1387`, `:1604`                     | short                                                |
| portrait tooltip                                              | `PortraitWindow.py:79`                                                       | long, plus `\nHP/MaxHP`                              |
| dual-class label                                              | `DualClass.py:107–109`                                                       | short                                                |
| level-up button label                                         | `LevelUp.py:84`                                                              | short (`GetPlayerName (pc)` — `Which` defaults to 0) |
| BG1/BG2/IWD chargen-import token `CHARNAME`                   | `bg2/ImportFile.py:49`, `bg1/ImportFile.py:51`, `iwd2/ImportFile.py:82`      | short                                                |
| party formation buttons                                       | `bg1/GUIMP.py:53`, `iwd/PartyFormation.py:63`, `iwd2/SPPartyFormation.py:59` | short                                                |
| chapter book's script lookup                                  | `bg2/Game.py:163`                                                            | scripting (`, 2`, lowercased)                        |

Round 55 repaired the eight lines that asked `getName()` where the table above says short
(`GUIREC.js`, `GUIINV.js`, `GUIMG.js`, `GUIPR.js`, `GUISTORE.js` twice, `iwd2/GUISPL.js`,
`iwd2/GUIINV.js`) — NAME55-1 in [`found-issues.md`](../../../../docs/engine/found-issues.md). They now call
`getPlayerName(actor, 0)` (`GUICommon.js`), the **actor arm of the binding above**: the GUI scripts
hold an `Actor`, not the party slot `GemRB.GetPlayerName` takes, so the four-way switch lives in one
place instead of eight call sites each choosing an accessor. The two portrait-tooltip sites are long
on purpose and stay.

## The biography page, and its two oddities

`OpenBiographyWindow` (`GUIRECCommon.py:402–417`) is not one law but two:

- **BG1 with `GetPlayerName (pc, 2) == 'none'`** — a BG1 protagonist authored no CRE biography, so
  the page prints `GetProtagonistBiography (pc)` (`:420–429`): the `bios.2da` row named by
  `GUICommon.GetClassRowName (pc)`, column `BIO` read as a strref (`GTV_REF`), then
  `"\n\n" + GetString (racestrings[race - 1])` for `race <= 6` with
  `racestrings = [15895, 15891, 15892, 15890, 15893, 15894]`. Two details are upstream's and are
  ported as such: the row is the `clastext` name (not the CRE's class), and `race = 0` indexes with
  Python's **negative** index — `racestrings[-1]`, i.e. 15894.
- **every other game** — `GetPlayerString (pc, BioStrRefSlot)`, the CRE verbal slot. `BioStrRefSlot`
  is 74 on BG2/BG2:EE/BG1 and **63** elsewhere (`:26–28`), used by both the read (`:410`) and the
  write in `DoneBiographyWindow` (`:398`).

  **Port deviation (rule 25, NAME55-3).** BG1:EE is neither `IsBG2OrEE()` nor `IsBG1()`
  (`GameCheck.py:30–40` lists `bg2`, `bg2ee`, `bg1` only), so upstream's `BioStrRefSlot` falls to 63
  for it. A shipped BG:EE character carries **-1** in slot 63 and its stock biography in slot 74
  (measured on the install: 24415, "Your history is nearly as unknown as your future…"), so upstream's
  page comes up empty where the data holds the text. The port keeps 74 for BG:EE and takes the
  oracle's 63 for the IWD family and PST. `r2328-records-labels.test.js` had already pinned the
  BG:EE slot-74 value; `records-and-names.test.js` pins the whole table.

**The first story of a hero (CLASSBIO-1, port deviation).** Upstream has one text for every game, BG2's. IWD:EE has one for
each class and kit in the column `BIOGRAPHY` of CLASTEXT.2DA, and its six ready heroes carry those numbers in slot 74. The
profile turns this on with `classBiographies`. BG2:EE must not: its column is -1 but for the shaman, where the number is a
line from a dialogue.

`ClearBiographyPress` and the Clear/Revert captions are a **recorded deviation** (CGR14-4, `r2141`):
BG:EE moved those strrefs, and the port maps them per install while the oracle hard-codes 33347 /
`34881|18622` / 2240 for every game. Do not "restore" the oracle's numbers — see
[the strref audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round47-biography-strrefs-2026-12-16.md).

## The four statistics boxes of the Inventory and Record windows

The BG2:EE window files hold four text boxes that upstream's scripts never fill: controls 77–80 of
the inventory and 53–56 of the record sheet, with a label each for the THAC0 and the damage. GemRB
shows them empty. The `INVENTORY` screen of the game's `UI.MENU` names their contents, in the order
armour class, hit points, THAC0, damage, with a value and its details. It also lays the picture
`INVSTATS` over that part of the inventory. Without it the window shows the table of the item
comparison, whose lines do not fit the boxes.

IWD:EE already paints the four emblems on GUIINV 2. Its profile supplies
those centres directly (IWDINV-1), so the page needs no INVSTATS lookup.
The store profile puts party gold beside the coins on GUISTORE 2 and
centres Done on GUISTORE 12 after the unused control is removed
(GUISTORE.py:1578–1580).

Port deviation (owner directive, RECBOX-1): `GUIScripts/StatDetails.js` adds the picture and fills
the boxes. The record sheet has the same boxes and labels; its order is inferred from the inventory.
The executable's own wording is not in any file. The lines are the parts that
`GemRB.GetCombatDetails` reports, under captions from the game's text file, without the zero parts.
With two weapons both hands are listed. A dead character shows only its hit points.

The armour class shown includes the weapon style. `GUICommon.py` reads that from a column `AC`, but
the game's `stylbonu.2da` calls it `AC_BASE`. Port deviation (owner directive, STYLEAC-1): the port
reads the column the table has.

GemRB keeps worn armour as a "deflection" from the natural 10 (`FXOpcodes.cpp:1019–1022`). The box adds
it to the "Armor" line, so chain mail reads "Armor: 5" and not "Armor: 10, Miscellaneous: -5"
(ARMORLINE-1).

Armour class counts down, so the lines add up with their signs as shown: a buckler that gives 1
says "Miscellaneous: -1, Missile: +1, Piercing: +1", because it does not help against those two
(`Actor.cpp:7259–7318`, `FXOpcodes.cpp:1029–1040`).

**Hints with the arithmetic** (port addition, owner request, STATWHY-1). Pointing at one of the four numbers
shows its parts, line by line up to the total, and what the number means: which roll hits Armor Class 5, for
instance, by the rule that a tie hits (TIEHITS-1). Parts that no report names stand together as
"Miscellaneous". Upstream sets hints on the first three labels, too, but a label lets the mouse through
(`Label.cpp:20`), so they never appear there.

## Where the text sits in BG2:EE windows

The window files give every control a place, and some of those places look wrong with the game's
own font and pictures. Port deviations (rule 25), all in the script of the window concerned:

- **The statistics boxes** start 7 px under their frame and 10 px from its side (RECBOX-2).
- **The numbers in the four emblems** stand in the middle of the painted holes, within a pixel on both pages, and
  the two hit points close together (EMBLEM-1). `StatDetails.js` keeps the measured middles.
- **Headings** on one line stand level: the class beside the name, the rows of the Information page,
  "Known" beside "Level 1" on the priest page (HEADLINE-1). The four slider captions of the Gameplay
  page end at one edge.
- **Hit points on a portrait** are centred inside the green frame, in the interface font, over a
  black shadow (HPTEXT-1).
- **Text areas** keep 10 px from their painted frame on the left and 8 px at the top. The files put them between 1 and 20 px
  from it. [The profile of each game](../runtime/per-game-corrections.md) holds the missing margins, measured in its art, and the window loader adds them
  (TEXTMARGIN-1, which replaces TEXTTOP-1). The chapter pages of IWD:EE paint a pale box exactly as large as their text area; their text keeps 14 pixels from its sides and 12 from its top and bottom.
- **The page for portraits of one's own**, in character creation and in the game: where there is no portrait to list, the
  explanations fill their boxes in the size of the message log. Beside a list they stay small (PORTTEXT-1). In the game the
  page shows the portrait in use until another is picked; upstream leaves its frames empty (PORTNOW-1).
- **A row of a store list** is centred on its icon; the file puts the text at the top (STOREROW-1, and STOREROW-2 for Icewind Dale II).
- **The two weights on a shop's backpack** are centred in its painted panel, which is smaller than the button (STOREPACK-1).
- **Item and cure descriptions in a shop** keep 10 px from the parchment's border at the sides and 12 px at the top (STOREPARCH-1).
- **A spell's title** is centred on the whole plate. The file has two labels there and only the left
  one is ever filled (SPELLTITLE-1 for the mage's page, SPELLTITLE-2 for the priest's).
- **The custom portrait page** is titled "appearance". Upstream writes "gender" in character creation and
  nothing in the game (PORTTITLE-1).
- **The big portraits** fill the frames painted for them, up to a dark line of one pixel on every side (PORTFILL-1, RECPORTRAIT-1, CGPORTRAIT-1). The game's own
  help on the custom portrait page says that pictures "larger or smaller will be resized to fit the frame". Upstream shows
  the picture at its own size and only halves one that is too wide (`Button.cpp:604–606`), which left a black border, wider on
  one side than on the other, or half a portrait.
  - `PortraitFrames.js` holds the opening of each of the nine frames, measured in the window art: character creation, its
    choice and custom pages, Record, Dual-class, Appearance and its custom page. The controls of the files are 2 to 9 pixels off.
    The uneven inner edges of the painted frames stay in view: nothing is drawn over them.
  - Of the two large pictures, `…M` (169×266) and `…L` (210×330), the smaller that covers the opening is taken, else the
    larger. What the character stores does not change.
  - `Video.spriteCover` resizes it with a Catmull-Rom filter until the opening is covered and cuts what is over, half on each
    side: 1 to 15 pixels.
- **The Dual-class page** has the name and the class on one line and in one font, as on the Record page (DUALNAMES-1).
- **Information and Level Up** have the name in the font of the class below it, as the Record page (NAMEFONT-1).
- **Labels written in lower case** ("information", "level up", "ambient volume") are drawn as the others, with
  capitals: some 90 labels of the text file have none, often beside others that do. The rule is one function,
  `labelCase` in `Label.js`, used where the window files are read. The first word, the last and all of four letters
  or more get a capital (LABELCASE-1, which replaces TITLECASE-1). The race, the alignment and the gender on the record page follow it too.
- **The first portrait (PORTROLL-1)** is any one of the chosen gender. Upstream counts a row too many for women, which showed an empty head, and never
  picks the first man (`GUIPortraitCommon.py:162–175`; its IWD2 branch is right).
- **Titles and headings in capitals (HEADCASE-1).** BG2:EE's text file has "SKILLS", "RACE" and "PROFICIENCY SLOTS" beside "Level Up" and
  "Appearance". In the three Enhanced Editions all of them are written as "Level Up" is, and so are the names of stores, which upstream puts in
  capitals (`GUISTORE.py:970–989`). The function is `titleCase` in `ChuMeasures.js`. Abbreviations such as THAC0 stay, and so do the captions of
  buttons. This replaces CGTITLE-1 and CAPSMIX-1.

## Two colours of BG2:EE pages

- **Colour swatches (SWATCH-1).** A creature file stores a colour as its byte four times. `SetBAM`
  takes the low byte (`GUIScript.cpp:3558`); the port had looked the whole number up, so the four
  swatches of Record → Customize → Colour stayed grey. From gradient 128 up the number is negative
  upstream and the swatch is not coloured (`:3551`); a stat is unsigned here, so it is.
- **The date over a journal note (NOTEDATE-1).** `GUIJRNL` window 9 prints it in the parchment's
  near-black ink on the dark top bar. **Port deviation:** light grey.

## IWD2's party-share rows

IWD2's miscellaneous record page (`iwd2/GUIREC.py:861–907`) prints each PC's share of the party's
kill XP and kill count. Both shares are guarded on the party's kill XP, `TotalPartyExp`
(`:894`, `:901`), so a party whose kills gave no XP shows 0% for the kill share even when the
counts differ. The port follows that guard (PST-SAVE-7, r2177; it used to guard on the count and
show the real share). With kill XP but no counted kills the oracle divides by `TotalCount = 0` and
the Python raises, which aborts the page before the last row. The port prints 0% and logs a
warning instead (rule 12). Pinned by `r1980-iwd2-guirec-window.test.js` "PST-SAVE-7".

## Pins

`packages/engine/test/chu-text-placement.test.js` and `stat-details.test.js` pin the placements above.

[`packages/engine-docs/test/interface/records-and-names.test.js`](../../test/interface/records-and-names.test.js) —
`GetProtagonistBiography`'s two arms (including the race-0 negative index), the verbal-slot table
across all nine game types, `OpenBiographyWindow`'s BG1 gate against the CRE-slot arm, and a census
of the source tree: the eight repaired sites by exact expression, then no GUI script may print
`getName()` into a short-name label again. `packages/engine/test/r1720-python-bindings-gui.test.js`
already pins the four arms of `GemRB.GetPlayerName` itself; the real-data evidence for the label
(the short/long pair on window 2 of the shipped `GUIREC.chu`) is in
[the records audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round53-records-2026-12-16.md).

## The appearance page starts at the character's own portrait

`FindPortraitRow` (`GUIPortraitCommon.py:144–154`) strips a lowercase `m` or `s` from the portrait's
name to find its row. The games' creatures store capitals (`GENDWRFM`), so upstream finds nothing and
opens on the first picture. The port ignores case, and when the stripped run matches no row
(`NYOSHIMM`) it tries the name without its last letter (**port deviation**, rule 25, PORTRAIT-CASE-1).

## Cancel on the customise page undoes its sub-pages

Portrait, voice, colours, script and biography are written to the character when their own page is
confirmed. Upstream's Cancel then only closes the customise page and notes "this should revert changes
I assume" (`GUIRECCommon.py:111`). The port remembers all of them when the page opens and puts back
whatever differs (**port deviation**, rule 25, CUSTOMIZE-CANCEL-1).
