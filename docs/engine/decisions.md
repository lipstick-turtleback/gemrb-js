# Design decision log

The living log holds the most recent entries, oldest first; every older entry
is preserved verbatim in the [decision-log archive](archive/README.md#decision-logs).
The latest archive, [2026-12-30](archive/decisions/2026-12-30.md) (the slot-mask
filter through the zone-script check), ends just before the first entry below.

Append new decisions at the end of this file. Record the reason and authority
for each decision. Put behavioral detail in the [mechanics pages](../../packages/engine-docs/mechanics/index.md)
and use [port status](port-status.md) for progress. When this log grows past
~500–700 lines, move the older entries verbatim into `archive/decisions/` and
list them in the archive index (AGENTS.md rule 7, owner directive round 864).
Never edit or delete past entries, and never rewrite this file wholesale: the
r2217–r2243 entries were lost that way and had to be
[restored from git](archive/decisions/rounds-2217-2243.md).

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](../../packages/engine-docs/reference-sources.md)
- **Keep the engine portable and self-contained.** Plain JavaScript ES
  modules; `@grb/engine` mirrors GemRB's `core/` and `plugins/` and reaches
  the outside world only through injected platform services and the
  `@grb/sdl` proxy. The legacy sim and `@grb/core` are retired.
  [Platform interface](platform-interface.md) ·
  [SDL compatibility](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md)
- **The engine draws its own GUI.** World raster, CHU windows, BAM fonts,
  the cursor and tooltips come from the ported `WindowManager` through the
  video seam. Host chrome only projects engine state and is retired piece by
  piece as upstream mechanisms land. [Draw order](../../packages/engine-docs/mechanics/presentation/draw-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Every ported behavior gets a unit
  test; the guarded `npm test` (BG2:EE data by default), the `check` gates and
  the web build pass before every commit. Playwright is deferred until full
  code parity. [Repository rules](../../AGENTS.md)

## Entries

The entries that stood here — 2026-12-14, the second sweep through wave seventeen — are archived
verbatim: see [2026-12-14, waves two to seventeen](archive/decisions/2026-12-14-waves-two-to-seventeen.md).
Wave eighteen through wave thirty of that date now live in
[2026-12-14, waves eighteen to thirty](archive/decisions/2026-12-14-waves-eighteen-to-thirty.md), moved
verbatim when this log passed 500 lines (rule 7).

Waves thirty-one to thirty-eight of 2026-12-15 are in [their own archive](archive/decisions/2026-12-15-waves-thirty-one-to-thirty-eight.md).

The rest of 2026-12-14 through 2026-12-16 is in [its own archive](archive/decisions/2026-12-14-to-2026-12-16.md),
and what follows up to round 71 of 2026-12-18 in [another](archive/decisions/2026-12-16-to-2026-12-18.md). Rounds 72 to 99, of
2026-12-18 and 19, are in [the next one](archive/decisions/2026-12-18-to-2026-12-19.md). Rounds 100 to 134, of
2026-12-22 and 23, are in [one more](archive/decisions/2026-12-22-to-2026-12-23.md).

The entries of 2026-12-24 to 2026-12-27 (the edge scroll, the demo's last fixes, the films, the area
gate and the first CHU measure) are archived verbatim: see
[2026-12-24 to 2026-12-27](archive/decisions/2026-12-24-to-2026-12-27.md), moved out on 2026-12-31.

The entries of 2026-12-27 to 2026-12-29 (IWD2's display and windows, the independent profiles, the first
sessions in all three Enhanced Editions, the 0.9.6 rebase and the shops) are archived verbatim: see
[2026-12-27 to 2026-12-29](archive/decisions/2026-12-27-to-2026-12-29.md).

The entries of 2026-12-30 (the saves and load screens of IWD:EE, the load bar of BG2:EE and the dimmed replies) are archived verbatim: see
[2026-12-30, the second half](archive/decisions/2026-12-30-second-half.md), moved out on 2027-01-01.

The first entries of 2026-12-31 (the window measure, the end of an IWD:EE game, the look pass) are archived
verbatim: see [2026-12-31](archive/decisions/2026-12-31.md), moved out on 2027-01-02.

## 2026-12-31 · One installation registry

Keep the vendored packs and the indexes that select them together in engine data.
This lets boot and the search path use the same installation choices without
importing GUI scripts into core. The public indexes remain available at their
existing entry points. See [game profiles](../../packages/engine-docs/mechanics/runtime/game-profiles.md)
and the [dispatch review](archive/audits/audit-installation-dispatch-2026-12-31.md).

## 2026-12-31 · Direct saves use the start scripts

Retired the host's campaign mapping and the scenarios setter (HOSTGAME-1).
Both callers forward the map hint with the slot. The existing menu functions
own the selection before slot lookup. See [save files](../../packages/engine-docs/mechanics/persistence/save-files.md)
and the [review](archive/audits/audit-save-campaign-dispatch-2026-12-31.md).

The same review found that the host overrode game checks in both window
service objects. Removed those copies and restored the [journal](../../packages/engine-docs/mechanics/scripting/journal.md)
button's live campaign check (JRNLTOB-1).

## 2026-12-31 · The same class and ability rules on the page and in a recipe

The [three-install review](archive/audits/audit-ee-hero-selection-2026-12-31.md)
found an upstream spelling mismatch and a second unbounded roller. Use
per-table aliases from the profiles and keep the bounded arithmetic in
one place. [Character creation](../../packages/engine-docs/mechanics/characters/character-creation.md)
records the sources and the deviations (ORCRACE-1, ROLLBOUND-1).

## 2027-01-01 — A game is an entry, a folder and a profile

Owner directive: everything hard-coded for BG2:EE and BG1:EE moves to files of its own, the engine is universal,
IWD:EE comes first and later games (IWD2 next) must be easy to add.

- `boot.js` held the script lists of every game, their lookup, the calls into them and the detection: 580 lines. The
  lists are in `GUIScripts/modules.js`, `GUIScripts/iwd2/modules.js` and `GUIScripts/pst/modules.js` now, and the code in
  `plugins/GUIScript/ScriptModules.js`, which names no game.
- The fonts of the message log, the title size and the smooth letters of IWD2 were questions about the game in `boot.js`.
  They are data of the profiles (`extraFonts`, `faceSizes`, `smoothLetters`). The turning of paladins (PALTURN-1) and the
  open log of a new game (LOGOPEN-1) are corrections with their ids. PST:EE got a small profile, since it had all of these.
- `bg2TimeStruct` is `defaultTimeStruct` and reads the fallback of the installation registry.
- `npm run check:games` counts the checks for a family of games outside the scripts too, and refuses an import of the
  scripts or tables of one game. What remains in `boot.js` fills the facade that upstream's scripts read, and two checks of
  upstream's own (the race table of BG2, `CanLevelUp`).
- No behavior changed for any game. How to add one: [per-game corrections](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md#to-add-a-game).

## 2027-01-01 — Count what a game asks for, then close the gaps

An opcode without a handler says so only when a player meets it, and a handler that does nothing never does. `npm run
zones:coverage -- --game "<install>"` now reads every file of an install that can name an effect, an action, a trigger or
an object filter, and compares them with the engine. IWD:EE lacks nothing now, BG1:EE neither; BG2:EE lacks only
`DeathmatchPositionGlobal`, which belongs to multiplayer.

- `NextTriggerObject` follows `Condition::AddTrigger` for every game, in scripts and in dialogues. Our own rule for the
  Enhanced Editions is gone.
- Three effects of the Enhanced Editions that upstream leaves open or reads wrongly follow IESDP and the games' tables (rule
  25): Seven Eyes with `7EYES.2DA`, the sequencer at a place, and the unselectable creature.
- Kept effects of `IWDOpcodes` no longer write the base, as decided for `FXOpcodes` (DRAIN-SAVES-1).

## 2027-01-01 — IWD:EE speaks for itself

- **Every question "is this BG2?" was read again for IWD:EE**, with the game's own texts as the judge: where its
  dialog.tlk has the sentence, the rule that says it belongs to the game. That gave it the lock on armour in a fight, the
  answer for a full spell book, the words of the shaman's dance and the wild mage, and the stories of its classes.
- **The stories are a flag of the profile, not a rule for all.** CLASTEXT.2DA has the same column in BG2:EE, but its one
  number there is a line of dialogue. BG1:EE has good ones too; it keeps what it had until someone compares it with the game.

## 2027-01-01 — Pictures of the whole campaign of IWD:EE

- **Twenty-two more moments of IWD:EE are drawn by the release check**: the world map, eleven places up to the last chapter,
  Heart of Winter and Trials of the Luremaster, and ten spells as strips. The first run found a spell that stopped the
  drawing (IWDPRO-1), which no headless test had seen.
- **A game's own projectile wins over GemRB's stand-in in IWD:EE**, as decided for PST:EE (PSTEE-14) and for two rows of
  BG1:EE (PRORAYS-1). BG1:EE and BG2:EE keep upstream's scorcher, whose look is approved.
- Every text number of `strings.2da` and `wildmag.2da` was read in the three games (DMGTEXT-1, SURGETEXT-1).

**What IWD:EE still lacked of BG1:EE's corrections.** The two lists were compared. IWD:EE now takes RECORDROWS-1 and FIRSTHP-1, whose texts
and rules its files back up. It does not take IMPORT-SPARE-1: its import page has no spare button. The spells of a book page are sorted
in every Enhanced Edition (SPELLSORT-1), so the two book scripts no longer ask for BG1:EE. The numbers of the wild surges come from the
profile of whichever game has them; `data/installations.js` names no game for it.

**The creatures of IWD:EE (IWDCREATURE-1).** Two of the new pictures showed a talking beetle. `findAvatarRow` takes the nearest row
below a number, as upstream does, so a missing row is never an error, only another creature. The rows are now in the profile. The number and
the art are from the animation INI files of the game, the kind of the art and the size from GemRB's table of Heart of Winter, which has the
same bodies under other numbers. The corrections shared by the Enhanced Editions are one function, `correctArt`, and IWD:EE takes it too. The
rows are written down and not made at the start of the game, because the INI files do not tell the kind of the art.

**A pose without art (POSEART-1).** Upstream draws nothing. Its type 16 already uses the attack for spells, so the plain attack now stands
in for the other attacks, shots and spells of every type. Other poses without art are as before.

**Weapons in the hands of creatures (WEAPONART-1).** The art was in all three games, and upstream's `+` in the table was a plan that was never
carried out. The rule is from IESDP and NearInfinity. It asks the game for the picture, so no row needs the mark.

**No green first letter in the log (LOGCAP-1, owner request).** The Enhanced Editions draw their log without the window files, which still name one.

**Advice in the log of IWD:EE (LOADHINT-2, owner request).** The load screen already leaves its hint in the log, so the fix is the list of hints in the
profile, not a second writer. "Game loaded." stays for games and moments without a hint.

**One line for each hit of a spell (DMGTWICE-1).** The engine ignores a damage row of `efftext.2da` in every game: the message with the amount says it.

**IWD:EE begins with a party (PARTYSTART-1).** It is the first Enhanced Edition with a scripts folder of its own, `GUIScripts/iwdee/`,
over the shared scripts. Only the two windows that no other game has are in it. What the shared scripts need to know (the script after New Game,
the experience of the expansion, the variables) is in the profile. IWD2's `SPPartyFormation` was not reused: its windows, tables and order differ.

**Two variables of the executable (EXPDOOR-1)** are set on entering any game, not only a new one, because saves of the last two days lack them.
A value that a script has changed stays.

**One place for all questions (QUITBOX-1, owner request).** A list of window numbers would be long and wrong for the next game, so the shape
decides. It is asked where the window is built, because the host opens some windows without the scripts' service.

**An item that a script takes and nobody has is no warning.** The first script of IWD:EE takes 76 items from each of six heroes, in case they were imported.
The line is now at the debug level.

## 2027-01-01 — The windows of IWD:EE, one by one

**Titles in the middle of their planks (PLANK-1, owner request).** The places are data that a tool measures in the art
(`tools/chu-planks.mjs`), not rules for a font or a page: the file is wrong by another amount in each window. The measure of a letter is asked of
the font, because the middle of a line is not the middle of its letters. Small boxes without wood keep the place of the file.

**Creation pages under the title (CGPOS-2).** In both directions the middle is that of the room a page has. Above it is the title of the overview,
so the lower pages stand in the middle of what is left under it, and the others fill that.

**Plain art behind the weapon text (SKILLROOM-1).** The frames of the skills are painted into the background. They are covered with a piece of
the same picture, in a copy. A dark rectangle would have shown as a patch.

**Chapter 0 is the prologue (PROLOGUE-1)** in BG1:EE and IWD:EE, in the words of each game. BG2:EE begins with chapter 1.

**The corners in an empty slot of the priest scroll stay.** `SPELFRAM` is drawn that way in all three games.

**The first settings were read again for the three Enhanced Editions (owner request).** They stay one list for all games, since the browser keeps one
text of settings: Normal difficulty, four pauses, voices above all other sounds, no cheats and the six standard enhancements. The table of the option pages and
`defaults.ini` agree. One thing changed: Heart of Fury Mode is a switch on its own page in IWD:EE (FURYSWITCH-1).

**Hidden options have room between the gems (owner request).** Rows grew from 28 to 34 pixels, and three columns keep every list on one screen (HIDDENCOL-1).

**Every picture of the check says its game first (owner request):** `bg1-`, `bg2-` or `iwdee-`. The pictures of BG2:EE had bare names, such as `dungeon`, from
the time when there was only one game. A test holds the rule, so the next game brings its own prefix. BG2:EE's engine options got two pictures, 278 in all.

**The windows of BG1:EE and BG2:EE were looked at one by one (owner request).** Their titles stand in the middle of their panels already, so only IWD:EE needs
`planks`. BG1:EE mixed two kinds of capitals (CAPSMIX-1). Sixteen of its windows had no picture: creation, stores, level-up, maps, help. They have one now, 294 in all. The
text of the first chapter stood behind seven older ones and is closed first.

**The page of an item (owner request).** The drawing is centred by what is painted in it (ITEMART-1), and no text begins with a painted letter any more (PLAINSTART-1). In
a shop the page covers the shop, and IWD:EE writes the name of an item in the same letters in both places.

**All windows looked at again, for the eye (owner request).** Every page of the three Enhanced Editions was read as a player reads it. The rules that came of it
hold for all three, in `ee.js`, and only measured places are of one game:

- One font for labels: `NORMAL`, no small capitals (PLAINLABEL-1). One way to write titles (HEADCASE-1); this takes back CGTITLE-1 and CAPSMIX-1.
- One layout for all descriptions (DESCTEXT-1). The first design knew words such as "STATISTICS"; it was dropped, because the games come in many languages.
- No half lines (WHOLELINES-1), no labels beside their plates (LABELPLATE-1), no bars on frames (DUALBAR-1).
- The name of an item was tried over the text and over the drawing. The owner chose the middle of the second plank, without the small icon (ITEMNAME-1).

Seven more pictures: a magic item, a spell, Help and two pages of points at creation in IWD:EE, and the weapons of a second class in BG1:EE and IWD:EE, 303 in
all. The last three showed what no one had seen: in IWD:EE the title was dragged over the names and a second one drawn on it (POINTTITLE-1).
The pages of skills showed worse: Set Traps was out of reach for a new thief in BG1:EE and BG2:EE (SKILLBAR-1), and the last rows of IWD:EE did nothing
(SKILLROW7-1). The page of portraits could open with an empty head (PORTROLL-1).

**Icewind Dale is played by the test player (owner request).** From the start menu over Easthaven, the cave and the avalanche to Kuldahar and the Vale of Shadows, every script and talk works.
What was wrong is small: QUESTDONE-1, ENGINELINES-1, GOTITEM-1, JOURNALWIDE-1. Where upstream has no line for an event, the games' own `ENGINEST.2DA` is the source, not a table of ours.

**Every area of a game can be visited (owner request).** `npm run areas:tour` lets the party into each area, runs its scripts and keeps a picture and the log. It runs one game at a time and within
2 GB, by the owner's order: six at once took the whole machine. It found SPACENAME-1, TRUELIGHT-1 and ENDTWICE-1, all three in GemRB too, and our own ONESOUND-1 and ANIMNAME-1. A warning in the log now means that
something is wrong (QUIETLOG-1): what the games' own files lack is a note. With `--talk` the party, which cannot die then, also talks to everybody it
meets there, with an answer not given before each time.

**Every script and talk of the three games is read in a test (owner request).** `tests/integration/scripts-of-a-game.test.js` reads them as the engine does, without one complaint, and looks for a function for each
command they use. The tests with the files of IWD:EE run by default now where that game is, as those of BG2:EE do.

**GameOver is no alias of QuitGame (GAMEOVER-1).** The Enhanced Editions call it when nobody of the party lives, with the text to show or -1. Upstream leaves for the menu, so the window with Load and Quit is never seen there.

**Texts to read are larger and upright (owner request; PAGETEXT-1).** One rule for the three Enhanced Editions in place of a list of pages: a box of at least 270 by 160 pixels takes the letters of the labels. Small
boxes keep the small letters, because they hold more lines so. The bold italics of BG1:EE and BG2:EE are gone from all pages, as the small capitals were before (PLAINLABEL-1).

**Spells colour their target (rule 25; SPELLGLOW-1).** GemRB has effect 61 of the Enhanced Editions as a TODO. It is built from the parts of effect 50, whose fields it shares; IESDP says how they differ. The handler
keeps upstream's name and asks the profile of the game which of the two it is.

## 2027-01-02 · Trolls fall, rise and burn (UNIONCOPY-1, CREATESLOT-1, SLEEPDEATH-1)

Three faults stood in one chain, each hidden by the one before. A copy of an effect lost its resource when the effect also had a
"special" number. The item for a slot was made in slot 0. And a creature killed in its sleep stayed half dead until it would
have woken. The first is a difference of the languages (a union in C++), the other two are upstream's own. For the last one the
choice was to let the creature's script see its death, and not just to drop the order that held it back: many scripts set
variables of a quest in `Die()`. The whole chain is a test with the real files, since no part shows the fault alone.

## 2027-01-02 · Stoneskin wears away, and stone looks like stone (STONEDICE-1, STONECOLOR-1)

The Enhanced Editions roll dice for the number of skins. Upstream rolls them in the handler, which runs at every refresh, so the
number only grows. The port rolls when the effect is first applied, as other effects with dice do. The amount without the dice was
not an option: IESDP says that they are added. The colours of stone and ice follow upstream's present code in full, where the
animation keeps the gradients and the body and the equipment are locked apart from each other.

## 2027-01-02 · Icewind Dale II becomes playable: its pages (owner directive)

**The order of games.** The owner asked for Icewind Dale II now, in the same way as the three Enhanced Editions. It is no longer
deferred; PST:EE still is.

**Pages do not scroll (PAGESTILL-1).** The owner saw the whole inventory slide away from its picture. After every talk the message
window of this game had a content twice its height, since its two text areas swap windows before they swap sizes. Changing that one
script would leave the trap for the next. The bar of a window is for content that somebody fills, and a page of a game's file has
none, so such a window has no bar at all. Lists got the wheel in exchange (WHEELLIST-1), which helps every game.

**A game's own scripts for its pages (PAGEOWN-1).** The page's host repainted every inventory with the script of Baldur's Gate. In
Icewind Dale II that emptied the weight and drew the figure twice. The host now asks the engine for the script of the running game.

**No painted first letter at all (owner request, PLAINSTART-2).** Until now three games switched it off in their profiles.
It is off in the text area itself, and only a test turns it on.

## 2027-01-02 · The tutorial, played from the title page to its end (TUTORIAL-1, HARMLESS-1, SCRIPTCLICK-1)

The owner reported the tutorial as broken. It was played with real clicks in BG1:EE and BG2:EE, every lesson to the last words and
back to the main menu. IWD:EE names an area for a tutorial that it does not have, so the button now asks for the area's file, and
the game gets none.

**A weapon that does nothing (HARMLESS-1).** GemRB adds the bonuses of strength to a weapon of 0d2. The game's own practice fight
then kills the hero it should teach. The note in IESDP and the data agree, so the port leaves GemRB here (rule 25).

**Clicks of a script (SCRIPTCLICK-1).** Upstream passes a place on the map where one on the screen is expected. The port turns one
into the other in `GameControl`, which knows the view and its zoom.

## 2027-01-02 · Making a hero in Icewind Dale II (PRIESTPREP-1, NEXTPAGE-1, FRESHHERO-1, TURNCOUNT-1)

Heroes of six classes were made with a mouse, from the first page into the game. The pages existed, each with tests, and still
nobody could make a hero: two of them were missing from the list of scripts. A test now follows every name that a script passes on,
and another makes a cleric with real clicks.

**Priests choose their prayers.** The port had an older stopgap of GemRB, one healing prayer put in for everybody. Upstream has a page
for it today. The original has three titles and hints for the three kinds of spells, and the game's texts have them, so the port shows
those, where upstream uses one hint for all.

**Turning undead.** The class table gives three uses. Upstream adds those that Charisma grants without looking, and the order of its
steps makes five of them. The original sets the number to three plus the modifier, whatever was there. The port does so too.

**Facts from the original (`_refs_/iwd2r`).** Its license does not fit ours, so it is read for how the game behaved and no code comes
from it.

**Two margins for one cause (TEXTROOM-1).** The Enhanced Editions needed a measured margin for each text box. All boxes of Icewind
Dale II have the same 2 px, so its profile has one number for all of them.

## 2027-01-02 · One movement gives an item away (DROPACROSS-1), and the bar of a saved game (SAVEBAR-1)

**Dropping across windows.** Upstream gives the release of the mouse to the window of the press and to nobody else. The portraits are a
window of their own, so an item dragged there from the inventory stayed in the hand, without a word, until a second click. The original
gives it at once. The window manager now looks, after the window of the press has had its turn, for a control under the pointer that
takes items. This is so for all games: none of them has a use for the second click.

**The bar.** Icewind Dale II has twelve buttons of its own. Upstream sets them in the script of the title page (`iwd2/Start.py`), and a
game opened straight from a save never sees that page. The row is now in the profile and is set when the engine starts.

**The book of Icewind Dale II follows the original** where upstream's page is unfinished: the left arrow reaches the first book, a new
page begins at its top, and the name of a spell does what its picture does.

## 2027-01-02 · A smooth edge of the light (FOGTEETH-1), and names that can be read (NAMEDARK-1)

**The edge of the light.** With raw geometry each cell of the fog is a fan of four triangles around its middle. Upstream's comment says that
the middle must be halved, "as it would be too dark". Its mask of filled points starts with the middle already in it, so the branch that
halves is never reached (`FogRenderer.cpp:196–226`), and every cell of a straight edge has a dark peak. The port halves the middle along one
edge and keeps it dark at a corner, where it lies on the diagonal. Then the darkness is one even slope in both cases. All games.

**Names in the log.** The colour of a name comes from the clothes. Upstream lifts only what is nearly black, and only to a grey of 75. The
port gives every name a least brightness of 120 and keeps its tint.

**The first fights of Icewind Dale II are easy on purpose.** A whole warehouse of goblins took six hit points from the party, which looked
like a fault in the rolls. It is in the files: the goblins of Targos have bad luck, and luck lowers every die they throw.

## 2027-01-02 · Who sleeps in Icewind Dale II wakes when he is hurt (SLEEPWAKE-1)

Upstream wakes a hurt sleeper only where the effects of the Enhanced Editions are on. In all other games he sleeps on. The Sleep of
Icewind Dale II says "will awaken upon taking damage", and the original engine keeps somebody asleep only if the spell's second parameter
asks for it. The profile of that game now chooses by the parameter. The classic games keep upstream's rule.

**Casts in the log (CASTTEXT-1).** Upstream gave the casts a switch of their own, which the settings of the old games do not know, and sets
it when the page of message options is opened. For Icewind Dale II it is now set from the start, as its original tells of casts wherever it
tells of attacks.

## 2027-01-03 · The seventh script of the creatures of Icewind Dale II (AREASCRIPT-1)

An area of Icewind Dale II gives each creature seven scripts. Six stand where all games have them. The seventh, which runs as the area
script of the creature, stands behind the creature's file. The reader took it and nobody used it. Much hangs on it: hidden groups wait for
their call there. All seven are now set when an area is opened and written when it is saved, as upstream does. A save made before this fix
keeps creatures without these scripts in the areas already visited.

**The log stays while the inventory is open (INVLOG-1).** Upstream covers the log of Icewind Dale II with an empty text area at the first
change that happens with the inventory open. The port leaves the log and lets the refusals be written into it.

**Level-up of Icewind Dale II.** Its windows lie over the right part of the record page, where their picture belongs (LUPLACE-1). Seven
feats ask for what their own text says instead of what upstream's table says (FEATREQ-1). The
saving throws gain the difference between the new level and the old one; upstream subtracts the row before the old one, so the gains
were counted twice (SAVEROW-1). A hero raised before this fix keeps what was given too much. Skill points are
counted for each level on its own (SKILLPTS-1).

**Spells that name a number (STRIKELIMIT-1).** Sleep, Circle of Death, the four Hold and Halt spells, Power Word: Kill and Symbol of Death
of Icewind Dale II strike no more than their text says. The numbers stand in the profile of the game, by projectile, because one rule
serves all eight and GemRB's files have no room for three of the kinds.

**The yellow circle goes with the fear (PANICRING-1).** `pcf_state` colours the circle anew when panic or rage begins or ends. Upstream
never does it for an effect, and a hero kept the ring through a whole chapter.

**A talk shows who talks (TALKFACE-1, TALKHOVER-1).** The talk window of Icewind Dale II has the face of the hero who speaks, and nothing
on the map lights up under the pointer while a talk is open, in all games.

**The light fades (DAYLIGHT-1).** Dawn and dusk take an hour each and go through a cool blue and a soft rose, as in the original engine,
in all games. The values are facts of the original, read in `_refs_/iwd2r`; no code comes from there. Stealth keeps upstream's table.

**No cut scene waits for ever (SCENEWEDGE-1).** In a cut scene an actor walks past a creature that stands still and cannot be pushed, as
upstream lets it pass walls. Outside of scenes nothing changes.

**Wild shapes of feats survive a save (SHAPEBOOK-1).** They are learned in the book of shapes, where the original keeps them.

**A hint tells what is true now (TIPLIVE-1).** The text on screen follows the creature or control under a resting pointer.

**Each game says how a hit sounds (HITSOUND-1).** The Enhanced Editions have it in the SOUND column of `dmgtypes.2da`. Icewind Dale II has it in
its program, so the profile holds the names of its files, and a blow sounds by what it meets: cloth, leather, chain, plate, bone, or a body by its size.

**Archers keep their bows (EQUIPWEAPON-1).** `EquipWeapon()` of Icewind Dale II gives a weapon only to bare hands, a ranged one first. Upstream
takes the strongest one each time. This is a fact of the original, read in `_refs_/iwd2r`; the other games keep upstream's rule.

**A route that was found can be walked (WEDGE-1).** The route finder leads around a creature by whole tiles, and the step asks whether a pixel lies
in an ellipse around another centre. Two heroes stood beside the powder kegs of Shaengarne for ever, and upstream has the same gap. Now the
step takes the tiles of the route finder for whoever stands still and cannot be pushed, and lets a hero who is too close step away.

**Blows of the third edition (CRITCONFIRM-1, TIEHITS-2).** In Icewind Dale II a roll that meets the armor class hits, a 20 always hits, and a critical hit
needs a second roll that hits too. The original engine does it so (read in `_refs_/iwd2r`), and upstream's own comment describes it.

**Small things of the same round.** A fallen hero of Icewind Dale II, whose hit points the game stops at 1, has no grey portrait once raised (RAISEDGREY-2). A price stays together with its
coins in the lists of a shop (PRICEWRAP-1). The speed of fatigue was compared with the original engine and is the same: one point for every four hours without rest.

**Creatures in narrow places (NARROW-1).** A large creature whose own place is too narrow for upstream's rule is led as a small one. The harpies of Shaengarne Ford showed it: one of two
never moved. The original engine asks for more than the own tile only from a personal space of five on (read in `_refs_/iwd2r`). Upstream's sizes do not carry that number, so the rule
changes only for those who could not move at all.

**Fists that kill (FISTDEATH-1), and a quieter log (ATTACKLOG-1).** A blow with bare hands puts the living to sleep at 1 HP; undead and whoever cannot sleep die of it, as in the original
engine. And the message window names the target of an attacker once, not at every new attack command of its script.

**The weapon sets of a character file (CHRSETS-1).** `CHR V2.2` lists the four weapon sets in pairs, and the port now reads and writes them so. Upstream takes the eight words in a row. The
archer of the ready-made party showed it: her bow was in the second set of the inventory and in the third of the action bar.

## 2027-01-02 · The panel of Icewind Dale II without its ends (HUDENDS-1)

Owner request. The game ships its panel twice: `GUIW08` is 800 pixels wide, and `GUIW10` is the same with an ornament of 112 pixels at each end, for a
screen of 1024. On a wider screen the ornaments only hide the world, so the port takes `GUIW08` at every size. No picture is cut: the narrow windows are the game's own, with finished edges.

## 2027-01-02 · The main menu of Icewind Dale II (GAMEMODE-1, MENUTITLE-1)

Owner request. Game Mode always says Single Player and is out of use, like Join Game: the port has no network play, and the window of protocols only kept a
variable that nothing reads. That window is gone from the code. The name of the engine is gold with a dark outline, in `STONEBIG`. `REALMS2`, upstream's choice, was tried in
color too, but its small "s" looks like an 8.

## 2027-01-02 · Which icons have a dark line (ICONRULE-1)

Owner request. A thing that lies in a slot has a line: items, weapons, spells, abilities. A part of the panel has edges of its own and looks cut out with one. The owner looked at BG1:EE, BG2:EE and
IWD:EE and keeps the line on everything there. In Icewind Dale II six sets have none: signs of empty slots, formations, dots of feats, health bars, patches of color and the clock. The sets have one home,
`icon-outlines.js` of the game profiles; the table of kinds and games is in `finer-pictures/docs/how-it-works.md`.

## 2027-01-02 · Visiting every area of Icewind Dale II

Every area was entered with a party, its scripts ran, and what the log and the pictures said was looked into.

- A label that a window gives up is deleted, name and all (LABELGONE-1); pictures of windows and tables of kits that a game was never shipped with are notes in the log (QUIETLOG-8).
- The penalty of a low constitution is taken once, and never kills one who is alive when an area is loaded (CONHP-1). The original engine of Icewind Dale II leaves such a creature below zero and alive; here it keeps a hit point for each level, as upstream intends.
- A sound that Icewind Dale II has only as lettered takes is played as one of them (SOUNDTAKE-1).
- An order for somebody who is not there is told of once, with the name (QUIETLOG-9).
- A region that only tells something gets a line under the pointer, without a fill (REGIONLINE-1).

## 2027-01-02 · The sound of the films of Icewind Dale II (BIKNOISE-1, FILMGAP-1)

The owner heard noise in the opening films and allowed turning their sound off. It is decoded right now instead, compared with FFmpeg. What of a film's sound has no room in the ring yet
waits in line, where upstream's film waits with it: a page may not stop its thread.

## 2027-01-02 · The sound has a thread of its own (SOUNDTHREAD-1)

Owner decision, out of three: the whole mixer leaves the page's thread. Only playing on another thread, with more mixed ahead, would have covered short pauses and made every sound late. The thread is
an AudioWorklet and gets messages, not shared memory: that needs response headers which a page opened from a plain web host does not have. So the same `SDL_mixer.js` runs on both sides, and the
engine's driver hardly changed. The page is the one that decides who owns a channel; a report about a sound that no longer plays there is ignored. Chunks go over once and stay until the page
has dropped them, so sounds in use take memory twice.

## 2027-01-02 · The tour of the areas walks with a party

Owner question: why are areas checked without a party? `npm run areas:tour` went with the hero a new game opens with. In Durlag's Tower a basilisk turned that hero to stone, nobody was left, and
37 areas were "visited" by no one. Now the five of the prepared saves go along (`--alone` leaves them out), and a party that is lost ends that game, so the next area gets a new one. All 37 areas
were visited again and have no complaints. The tour also found steps in plate armor without a sound (PLATESTEP-1): the port asks the game how many it has, where upstream takes eight for granted.

## 2027-01-02 · The README, the web page and the gallery name both Icewind Dales (owner request)

- The README, the player's guide, the welcome screen and the manifest say that Icewind Dale: Enhanced Edition and Icewind Dale II can be played. The
  claims go no further than what was done: both were played by a machine and every area was visited, and no campaign was checked from start to end.
- The gallery has eight pictures of the first and seven of the second, with the settings of a first visit. Four of them are on the welcome screen.
- Icewind Dale II has prepared moments, `IWD2_RECIPES`. Its heroes follow other rules than the debug party, so they are the Lady's Lament, a party that
  the game has ready (`SPParty.py:116–124`). `captureSave` now chooses the folder of the saves, as the game's own window does (`GUISAVE.py:86`): a new
  campaign clears that choice, and the page then looked for the save in `mpsave` and found nothing.

## 2027-01-02 · The web page looks like a launcher, and the installed app updates on request (owner request)

- The welcome screen takes its colors from the picture in view, lets one choose a game by its name, and has one main button. The castle stays for the loading
  screen and for failures: behind the pictures it was only mud.
- Nothing plays by itself: a strip that moves would take the eye from the button, and it would need a way to stop it.
- An update could start only after all windows were closed. Now a button starts it, if no other window is open, since the new worker deletes the files of the old version. The bar
  may be the window's title bar, and a second start of the app goes to the window that is open.

## 2027-01-02 — The web page knows several games

**Owner request:** the page should work well for somebody who changes between several games, with saves and finer pictures
apart for each, and three pictures of each game on the welcome screen.

- **One name for everything of a game:** the fingerprint of its `chitin.key`, which the saves used already. The browser's
  record of a game, its copy, its saves and its finer pictures all hang on it
  ([how it works](../../apps/game/docs/how-it-works.md#several-games)).
- **The page kept only the folder picked last.** It now keeps a record for each game and lists them, the last one first. The
  old record is offered until its game is opened once.
- **Several games at the same time means several windows,** one game in each: the engine has one game to a page
  (`apps/game/boot/session.js`). `?play=` in the address keeps a window with its own game.
- **The store of finer pictures stays one.** Games share many equal pictures; a store for each would make and keep them
  twice. Each picture lists the games that used it instead, and deleting one game's pictures spares those of the others.
- **The saves are listed without an engine** from the manifest that `SaveFilesystem` writes. Deleting one takes the same lock
  as saving and changes the revision, so a window with the older list cannot write over it.

## 2027-01-02 — What belongs on a thread, measured

**Owner question:** is it worth moving more of the engine to threads, and what should be rebuilt for speed and upkeep?

- **The measurement found a defect first (SVCSETTLE-1).** Two getters among the services of all actors took more than half of
  every frame. With them gone, a frame in Trademeet (98 creatures) takes 6.7 ms instead of 24.2, and in Saradush 8.8 instead of 19.5.
- **What to do next, with the numbers:** [threads and structure](plans/threads-and-structure-plan.md).

## 2027-01-02 — What a tick costs is a test

**Owner request:** carry out the improvements of the [threads and structure plan](plans/threads-and-structure-plan.md), one by one.

`tests/integration/engine-speed.test.js` ticks two crowded places in Node.js and compares the quickest round with a fixed piece of work, so the
limit does not depend on the computer. The limits are about three times today's cost: a small loss passes, a lost shortcut does not.
`npm run probe -- parts` shows where the time of a picture goes. `-- slow` had found no pictures since the drawing function got a new name.

## 2027-01-02 — Ways are found on two threads

The port had GemRB's threads for this (`PathFinderScheduler.cpp:181–231`), and no page started them. It does now: `dist/path-worker.js`, twice.

- **Two, not up to eight** (`InterfaceConfig.cpp:28–36`). GemRB's threads share the map; each of ours has a copy of it, sent again when it changes.
- **An order starts a tick later,** as in GemRB: the way is asked for at the end of one tick and taken in the next. Until then a walker keeps to its old way.
- **Everything else finds ways at once, as before:** Node.js, the picture check, and a page whose threads do not start. The log says so then.
- One order to walk used to stop the page for 60 ms in Trademeet. Now none of it is on the page (`tests/integration/ways-on-threads.test.js`).

## 2027-01-02 — The browser unpacks ahead

The plan asked for a worker that reads and unpacks. The browser has one: `DecompressionStream` works away from the page's thread, and
`fetch` does as well. So `webCompression` only keeps what was unpacked ahead until the engine's own `inflateSync` asks for the same bytes, and nothing in
the engine changed. The bytes are compared whole, not by a checksum, and each result is given away once, because a reader may write into it.
Pictures of windows (`PVRZ`) are still unpacked on the page: 14 ms for the largest.

## 2027-01-02 — `bootEngine` comes apart, by subject

`boot.js` had 9,233 lines and was changed more often than any other file. 3,400 of them are now in 23 modules under `engine/src/boot/`.

- **Moved, not rewritten.** Each part is the old text inside a function `create…(boot)`. It takes by name what exists by then, and reads as `boot.x` what comes or
  changes later. Those are getters in `bootEngine`, so the order of the boot is the same.
- **A part that changes a variable gets a setter beside the getter** (`createLoading`: the running save). Two were missed at first, and 101 tests said so.
- **Everything exported from `boot.js` still is.** Tests that pin the text of the boot read all parts together (`packages/engine/test/boot-source.js`).
- There is no upstream file to mirror here: in GemRB this is the constructor of `Interface` and its globals.

## 2027-01-02 — The action bar by subject, and the members of `Interface` in one object

- **`bindActionsWindow`** had 1,893 lines and has 762. Its subjects are modules in `GUIScripts/actions/`, moved word for word like the parts of the boot.
  Upstream's `ActionsWindow.py` stays one file to compare with: each function keeps its name and its cite.
- **`core/Interface.js` kept 58 members of upstream's `Interface` as variables of the module,** and `destroyInterface` reset each by hand. Four were forgotten: the
  feedback level, the scroll speed of the mouse, the highest ability and the owner of the console's hotkey. They are fields of `core` now, and a new boot gets
  new ones, as a new `Interface` does in C++ (Interface.h).
- **The hotkey is taken off the host's `EventMgr` first.** That one may serve the next game too, and the old callback would have held the old game in memory.
- **`check-structure.mjs`** counts the variables at the top of modules (444) and the lines of the longest functions. Both may only fall.

## 2027-01-02 — What one game leaves for the next

- All variables at the top of the modules in `core/` and `plugins/` were read, and those of the window scripts left out. Eight kept something of a game's files for the next
  game (NEXTGAME-1). The others are counters, warnings given once, seams that each boot sets again, or tables of numbers that are the same in every game.
- **They register with `PluginMgr`,** as `PLUGIN_CLEANUP` does in C++, and not in a second list. `xpBonusIgnore` and its like keep upstream's law within one game.
- **The window scripts keep their variables:** each stands for a global of the Python module of the same name, which is set when its window opens. To gather them would
  move the port away from what it is compared with, and change nothing for the player.

## 2027-01-02 — One game after another, measured

- **Reading the variables was not enough.** The round before looked at each `let` and overlooked what a `const` holds. So the games themselves are compared now: four of them
  play 300 ticks of a prepared moment, twice in one process, and position, statistics, belongings and the log must be equal. It found the numbering of the
  characters (NEXTGAME-2).
- **The same test asks the collector for each closed game.** One list for reuse held Icewind Dale II (CLOSEDHELD-1). Lists that are kept to save memory are emptied after use,
  not before it.

## 2027-01-02 — The slowest places

- **All prepared moments were played for 900 ticks each, and the slowest profiled.** Dragonspear's castle took 11.9 ms a tick and takes 3.3 ms now. Two
  causes were ours: a sound file read at every step (SOUNDREAD-1), and lists of services that were compared or built anew (SVCLISTS-1).
- **The play is the same.** Fifteen moments in four games, 400 ticks each, were compared before and after: places, all statistics and the log are equal.
- **`resetStats` hands out the old `Modified` as the snapshot.** It was copied, value by value, and then dropped. C++ copies because its array stays in place
  (Actor.cpp:2688–2692); here the actor gets a new one in the same function.
- **No test looks into the player's own folder** (OWNFOLDER-1). The engine still does for a player, as upstream does.
