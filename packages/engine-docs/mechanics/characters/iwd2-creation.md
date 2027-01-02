# Making a hero in Icewind Dale II

The pages are `GUIScripts/iwd2/*.js`, after GemRB's scripts of the same names. `CharOverview.js` draws the frame with the eight steps,
and each page lies over its middle (`positionCharGenWin`).

## The order of the pages

| Step       | Pages                                                        |
| ---------- | ------------------------------------------------------------ |
| Gender     | gender, portrait                                             |
| Race       | race; a race with subraces goes straight to their list       |
| Class      | class, and for clerics, paladins, monks and wizards the kind |
| Alignment  | only what the class and the deity allow can be pressed       |
| Abilities  | points                                                       |
| Skills     | favoured enemy (rangers), skills, feats, spells (casters)    |
| Appearance | colours, voice                                               |
| Name       | name; after it the biography can be changed                  |

A page is found by its name, so it has to be in `iwd2/modules.js` (NEXTPAGE-1). A page of choices opens with nothing taken, or with what was
taken before (LASTPICK-1). A new hero starts without the name, class and hated enemy of the one before (FRESHHERO-1).

## Spells

`openSpellsWindow` of `LUSpellSelection.js` serves all casters.

| Class           | Learns at level 1                                                          | Prepares                                                                |
| --------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Wizard          | 2, and 1 as a specialist, and those of `mxsplbon.2da` for the Intelligence | 1, with the same additions                                              |
| Sorcerer        | 2                                                                          | nothing: every known spell can be cast, as often as `mxsplsor.2da` says |
| Cleric          | knows all                                                                  | 1, and those of `mxsplbon.2da` for the Wisdom; then 1 of the domain     |
| Druid           | knows all                                                                  | 1, and those for the Wisdom                                             |
| Bard            | nothing before level 2                                                     | nothing                                                                 |
| Ranger, paladin | no spells at level 1                                                       | nothing                                                                 |

The page for prayers and the one for the domain follow upstream (`LUSpellSelection.py:197–210, 280–301`). Port deviations (PRIESTPREP-1): each has the
title and the hint of the original, never asks for more spells than there are, and makes the places that the high ability adds at
once, since the hero gets them only with the next refresh. A picked spell has a golden frame (PICKFRAME-1): the pressed
picture of the button is a thin red one, and a forbidden spell looks the same.

## Uses of turning undead

Three, plus the modifier of Charisma, at least one, plus the feat Extra Turning. The class table hands out three whatever the
Charisma, and upstream only adds, so the port takes the surplus away (TURNCOUNT-1, `IDLUCommon.js` `learnExtraFeats`).

## Colours and voice

The figure on the page of colours is the animation of the hero, not a flat picture (`PaperDoll.py:172–176`). The first colours belong to
the portrait and come from `pictures.2da`. GemRB's own copy of that table has the headings of skin and hair exchanged, which the
port corrects, and metal, leather and armour have the numbers of the original: 30, 23 and 30 (DOLLCOLOR-1). Each voice is a folder in
`sounds` (VOICEDIRS-1). In the file of a hero the name of the voice stands before its folder, where upstream reads them the other way
round (VOICECHR-1).

## Ready parties

`SPParty.js` lists the parties of `party.ini`. Done and Modify both lead to the page with the six heroes, where each can be looked at,
removed and replaced (PARTYMOD-1). Upstream leaves Modify without an effect.

## Pins

[`iwd2-creation.test.js`](../../test/characters/iwd2-creation.test.js) tests the rules of this page. `r1970` to `r2000` with `iwd2` in the name test each page. `tests/integration/iwd2-play.test.js` makes a cleric with real clicks and
enters the game with her.
