# The options window (GUIOPT / GUIOPTControls)

[Executable tests](../../test/interface/options-window.test.js) · [Control drawing](control-drawing.md) · [Interaction](interaction.md)

The three pages a player reaches from the main menu — **Video** (`GUIOPT:6`), **Audio** (`GUIOPT:7`)
and **Gameplay** (`GUIOPT:8`) — plus the character-sounds (`:12`), feedback (`:9`), hotkeys (`:10`),
quit-confirmation (`:5`) and the GemRB-extras hidden-options page. The oracle is
`GUIScripts/GUIOPT.py`, `GUIOPTControls.py` and `GUIOPTExtra.py`; the port is
`GUIScripts/GUIOPT.js`, `GUIOPTControls.js` and `GUIOPTExtra.js` (PST has its own `pst/GUIOPT.js` for a
different page set).

## Icewind Dale Enhanced Edition

IWDOPT-1 uses the [game profile](../runtime/per-game-corrections.md) for the extra switches (GUIOPT.py:144–168,315–323,365).
Zoom, hit points, maximum hit points, sneak attacks and extra difficulty damage use the same dictionary as Hidden options.
Bonus experience follows the damage setting (Actor.cpp:1598–1608 for difficulty, Actor.js handles the linked reward).
The separate XP and cosmetic attack switches are disabled.

**Room for the last row (OPTIONROWS-1).** IWD:EE's gameplay page has a fourth row of gems, whose captions take two lines and touched the Feedback and
Auto-Pause buttons. Its sliders and rows stand a little closer together and higher (`gameplay` in `game-profiles/src/iwdee.js`).

**Heart of Fury Mode (FURYSWITCH-1)** is the game's own name for upstream's Nightmare Mode, on the gameplay page. It ends Story Mode, as its help
says, and locks the difficulty. Turned off, it gives back the difficulty from before. Upstream keeps the mode in the running game
(`Actor.cpp:1595–1599`), so the switch ends it there too. Creatures that are already in the area keep their strength. In the other games the switch
is under Hidden options.

The gem, its caption and the help target share a row on both versions of GUIOPT 10. In all three Enhanced Editions a caption also
toggles its editable gem. Cancel restores the opening GUIEnhancements mask and Done saves it (ENHCANCEL-1,
a deviation from GUIOPTExtra.py:88–90,348–349). The snap switch is unavailable at widths up to 800 pixels
(GUICommonWindows.py:275–286). Hidden options omit keys already bound by the profile.
The hidden settings header uses at least one full font line around its original midline
(EXTRATITLE-1, GUIOPTExtra.py:99–101).
Unrecognized keys stay visible but read-only in these editions, with no writes on Cancel.

## One value, one store

Every gameplay setting the pages touch lives in the GUI dictionary (`core->GetDictionary()`). Three
writers must agree on that:

- **a control writes the dictionary** and then runs the core's refresh — `Control::SetValue` writes
  the bound variable, `GUIOPTControls`' helpers call `GemRB.SetVar`/`SetOption`, and
  `GemRB_SetVar` ends with `UpdateActorConfig()` ("this is a hack to update the settings deeper in
  the core", `GUIScript.cpp:3972–3975`);
- **the core writes back the values it derived** — `Actor::UpdateActorConfig` sets `Difficulty Level`
  under Nightmare Mode (`Actor.cpp:1598`, `Difficulty::Hard`) and when Story Mode turns on (`:1608`,
  `Difficulty::Default`), both with the comment "also set it for GUIOPT";
- **`GemRB.SaveConfig` refreshes first, then dumps** (`GUIScript.cpp:4295–4299`), because a button's
  `OnMouseUp` may have written a bound variable that the core has not seen yet.

The port used to keep a second home for the difficulty — `Game.difficulty`, read back by the core's
own `getDictionaryValue` — and wrote only that, so the slider bound knob 0 of 6 under Nightmare Mode,
`SaveConfig` persisted 0, and `LUCommon.py:434–436`'s "roll HP on level-up" gate read 3 (Story Mode)
instead of the 0 the core had derived; a Story-Mode level-up therefore rolled where upstream
guarantees the maximum. r2147 writes both stores and refreshes in `SaveConfig`.
r2152 (RV58-2) moved the refresh into one engine function, `guiSaveConfig` in `boot.js`, which the
GUI-script facade and the engine's `saveConfig` seam both call: the browser host owns only the
_writer_ (browser storage) and hands it in, so `UpdateActorConfig` runs whichever writer persists.
r2147 had put it in the facade's no-host fallback only, which the live host never reached.

## A page: load, alias, flag

Each opener is a fixed three-step recipe:

```text
Window = GemRB.LoadWindow (<id>, "GUIOPT")
Window.AddAlias ("SUB_WIN", 0|1)
Window.SetFlags (WF_BORDERLESS, OP_OR)
```

`GUIOPT.py:134–136` (Video, 0), `:211–213` (Audio, 0), `:245–247` (sounds, 1), `:296–298`
(Gameplay, 0), `:345–347` (feedback, 1), `:382–384` (autopause/hotkeys, 1). IWD2's movie window is the
seventh: `LoadWindow(2, "GUIMOVIE")` + `SUB_WIN`/0 + the flag (`:425–427`). The alias is how
`GUIOPTControls.GetWindow` (`:166–168`) and `GUIOPTExtra.subWindow` find the live page; the borderless
flag is why the oracle's option pages draw no frame. The six `GUIOPT` pages were missing both in the
port (r2147); the movie page already had them.

The **quit dialog** is the one window that takes the flag and no alias: `LoadWindow(5, "GUIOPT")`,
`SetFlags(WF_BORDERLESS, OP_OR)` (`GUIOPT.py:486–487`). It is modal, never aliased `SUB_WIN`, and the
two statements are why it has no frame either.

## Option labels and context help

Each slider, checkbox and radio row uses the locked buddy button from
`GUIOPTControls.py:143–168`. PST loads GPERBU10 and writes the row title. The other
families keep their authored labels. The row name does not generate a tooltip.

The page registers its help area under `OPTHELP`. On PST and IWD2, entering a buddy
or slider shows its description and leaving restores the default. A checkbox without
a custom handler shows help on entry. Other families show help on a press.
The depth buddy uses 17205 for its explanation and 18038 for the default.
Extra options pass literal titles and descriptions directly to the control
(`GUIOPTExtra.py:209–223,351–357`). Only numeric references go through the string table.
The [hidden options](#hidden-options-hiddenopt-1) have rows of their own.

## The sliders' actions

A slider's `OnChange` is an action, and it is the only writer of anything live:

- `Tooltips` → `DisplayHelpTooltipDelay` (`GUIOPT.py:330–334`) → `GemRB.UpdateTooltipDelay` →
  `Interface::ApplyTooltipDelay` (`Interface.cpp:4257–4274`), so the delay changes without closing
  the window;
- `Mouse Scroll Speed` → `DisplayHelpMouseScrollingSpeed` (`:335–338`) →
  `GemRB.SetMouseScrollSpeed (GemRB.GetVar ("Mouse Scroll Speed"))` →
  `Interface::SetMouseScrollSpeed` (`Interface.cpp:3539–3542`, storing twice the value).
  `Interface::Main` derives the startup step once (`Interface.cpp:997–1014`); after that the store is
  the law, read by `GetMouseScrollSpeed` (`:3544–3547`). The port's row had no action at all and the
  effect came from a name-keyed branch in `setGameplayOption` writing a boot-private shadow (r2147).

**Port deviations (rule 25, EDGESPEED-1, EDGESPEED-2).** The startup step takes the frame rate into
account and the slider's does not, so touching the slider changed the speed for good: at 60 frames the
default 15 gave 14 pixels a frame, and 30 once the slider had been moved and put back. The port uses the
startup rule for both (`changeMouseScrollSpeed`). And at 0 the startup rule still left a step, so the
edge could not be switched off. Now 0 means no scrolling at the edge (`getEdgeScrollSpeed`), while the
wheel keeps its speed. The step also counts for a span of time rather than a drawn frame, see
[edge scrolling](interaction.md). Pinned by `mouse-scroll-speed.test.js`.

## The first settings of the page

The engine's defaults are upstream's `defaults.ini`. The browser page lays its own choice over them for a
visitor who has stored nothing yet (`FIRST_CONFIG`, `packages/host/src/config.js`, owner request, FIRSTSET-1):

- GemRB's standard six enhancement bits (63) keep the portrait pane in place. Tooltips show shortcuts.
  Critical hits leave the view steady. Story and Nightmare modes start off. Saved settings take priority.
- **A pause** when an enemy appears, a trap is found, a member is seriously wounded or dies. In 20 seconds of
  two fights "attacked" would have stopped the game 14 and 28 times, "hit" 13 and 14, "end of round" 4 and 10,
  "weapon unusable" 0 and 5 times; those stay off.
- **Difficulty Normal.** Enemies do a quarter less damage, nobody is lost for good, a new level gives the most
  hit points and a scroll is always learned. The engine's own start stays Core Rules.
- **Always Dither**, so that whoever stands behind a wall can be seen; **Cheats** off, since one ctrl and a
  letter would be enough to spoil a game.
- **Gore**, as the original game starts (owner request).
- Subtitles in movies and for spoken lines, an idle remark after 100 seconds, tooltips after half a second,
  zoom with the wheel. Music, effects and ambient sounds at 50%, movies at 70%, voices at 100%, so that nothing drowns
  speech and a movie is not twice as loud as the music before it.
- Looked at and left as they are: to-hit rolls (a line for every blow), Rest Until Healed (it can take days, and some
  quests do not wait), hit points over heads, group infravision, colored markers and foot circles.

Whoever has stored settings keeps them, but for what nobody chose. Until 2026-12-24 the page started with
`Zoom Lock` on, as `defaults.ini:69` has it, and stored that with everything else, so the wheel went on
moving the view for returning visitors. A text of that time is unlocked once (ZOOMLOCK-1); lock it again in
the options and it stays locked. Pinned by `stored-config.test.js`. Remarks about a place do not depend on `Bored Timeout`; only the
idle ones do.

## Hidden options (HIDDENOPT-1)

Upstream lists the rows of `inimeta.2da` and then every other key of the settings file under its bare
name, 40 and more in one column (`GUIOPTExtra.py:121–298`). **Port deviation (owner request):** the same
list stands in groups (`groupINIKeys`, `GUIOPTExtra.js`): Game rules, View, Text, Sound. A row has a
readable name, and pointing at it shows what it does. Keys with a page of their own are left out. A key
nobody described goes to "Other settings in the file", so none is lost. **Better left alone** comes last,
across both columns: what can spoil a game or make it hard to follow (game speed, cheats, the numbers of
texts, nightmare mode).

**No live switch without an effect (DEADOPT-1).** A setting with no meaning here stays in its place, gray and out of use, and
pressing its name tells what it is and why it is not used (owner request; `optUnused`, `greyOut`):

- _Graphics:_ Brightness (shown in the middle), Font Size, Hardware Cursor and Scale User Interface. Upstream answers none
  of them on BG2:EE.
- _Hidden options:_ the last group, **Not used here**: `3D Acceleration`, `Debug Mode`, `Always Run`, and in the Enhanced
  Editions the drawing and sound keys of the older games and `Translucent Shadows`, which every start turns on again.
- _Enhancements:_ "Stop scrolling on focus loss" is shown as on, since the port always stops. "New color for empty containers"
  works now: `Map.cpp:726` reads the command line's value, which no switch changes (EMPTYCOLOR-1).
- _Feedback:_ three controls that upstream leaves dead do what their help says, see [below](#feedback-level-autopause-and-the-option-rows).

A control is drawn gray by `View.greyWhenDisabled`; upstream has only a switch for all controls of a game
(`GREY_DISABLED_CONTROLS`, `Button.cpp:112–118`), which BG2 leaves off.

**Rows and columns (OPTROWS-1).** The file sets some rows and columns of these pages a few pixels apart. `placePage` puts them on one
line: the two groups of Character Sounds, which also move to the middle of the box; the right column of Auto-Pause; the sliders
of Gameplay and Feedback. The version text of the menu stands above the ring, not on the picture.

A test looks through the engine for a reader of every option that can be changed.

Rows are 34 pixels high, so that the gems of two rows stand clear of each other (HIDDENOPT-4; owner request, GEMTIP-1). The picture of a gem is 32
pixels high, with an empty edge, and so is its control, or the lower tip is cut off. Columns are as many as fit, up to three (HIDDENCOL-1): upstream
stops at two, and the longest list then ran off a screen of 768 lines with Done and Cancel.

Two more deviations (rule 25):

- **HIDDENOPT-2.** While a number field was empty, upstream stored 0, and a frame rate of 0 stops the game
  at the next start. An empty text, a word or a number below the smallest useful one now changes nothing.
- **HIDDENOPT-3.** Every click counts at once, as on the other pages, and upstream's Cancel only closes the
  window (`GUIOPTExtra.py:104`). Cancel now puts back the values the window opened with.
- **HIDDENBTN-1.** Done stands left of Cancel, as on every other page and as their pictures are drawn. Both
  took no click for a while: they stood at a fraction of a pixel (FRACFRAME-1, [window drawing](window-drawing.md)).

Pinned by `r1460-guioptextra.test.js`.

## The options page of the main menu (OPTTITLE-1)

`GUIOPT` window 13 holds two titles: 13, the campaign's, and 15, the game's. Upstream always drops 15 and
leaves the first picture of 13, "Shadows of Amn", in every campaign. It also puts the picture `STARTOLD`
behind the page (`bg2/StartOpt.py:14–15`). `bg2/Start2.py:13` leaves that out on BG2:EE, for a reason: there
the picture has both logos painted in, and the page's title landed on top of them. **Port deviation
(rule 25):** no `STARTOLD` on BG2:EE; title and emblem follow the campaign's menu behind the page, and
without one, from the campaign chooser, the game's title stays.

**Port deviation (owner request, VERSPOT-1).** The version text on BG2:EE's three start pages is written in
`NORMAL`, not in the letters of a window title, and is centred on the window. Upstream measures from the
screen, so on a wide one the text stood off to the right. Both are pinned by `gui-start.test.js`.

## The main menu of Icewind Dale II (GAMEMODE-1, MENUTITLE-1)

`GUICONN` window 0. Upstream's Game Mode opens window 1 with Single Player, IPX and TCP/IP and keeps the choice in `Last Protocol Used`
(`iwd2/Start.py:57`, `:106–158`). **Port deviation (owner request, rule 25):** nothing plays over a network, so the button always says Single Player and
is out of use, and a choice kept from before is set back.

Upstream prints the version in `REALMS2` without colors (`iwd2/Start.py:53–56`). That font has two layers, so it came out as black letters with a white fringe. **Port
deviation (owner request, rule 25):** it is gold, in `STONEBIG`, the font of the game's titles, over four dark copies one pixel away, since that font has no outline of its own.
Both are pinned by `r1969-iwd2-start.test.js`.

## The difficulty clamp and the pages that read it

`Difficulty Level` is an index into `difficulty.2da` (0 = easiest). The gameplay page binds it to a
slider whose factor is 1, locks it under Nightmare Mode (`GUIOPT.py:310–313`), and the core maps it to
`CFGCache.gameDifficulty = value + 1` (`Actor.cpp:1612–1616`). Two places deliberately **write** it
back: Nightmare Mode (`:1598`) and Story Mode turning on (`:1608`). `LUCommon.py:434–436` gates
the level-up HP roll on it, so a wrong value there is a gameplay bug, not a cosmetic one.

| Value | Level      | Enemy damage | HP rolls and learning from scrolls |
| ----- | ---------- | ------------ | ---------------------------------- |
| 0     | Easy       | half         | maximum, always learned            |
| 1     | Normal     | −25%         | maximum, always learned            |
| 2     | Core Rules | as rolled    | rolled                             |
| 3     | Hard       | +50%         | rolled                             |
| 4     | Insane     | double       | rolled                             |

**Port deviation (rule 25, DIFFSTART-2).** Upstream's own files count this value in two ways. The C++
code and the slider count from 0. `defaults.ini:42` (`Difficulty Level = 3`), `LUCommon.py:434` and
`Spellbook.py:741` count from 1 and mean Core Rules by 3. So a new game started on Hard, with enemies
doing half as much damage again, and Core Rules gave the easy hit points and the easy scroll limit. The
game settles the scale: its `UI.MENU` names 2 "Core Rules" (`getDifficulty`), and string 18020 lists
the effects in the table. The default is 2 and both gates use `CORE_RULES` (`core/CharGen.js`). The
vendored `defaults.ini` is corrected in `scripts/vendor-unhardcoded.mjs`. A browser that already stored
the old default keeps it: the stored 3 cannot be told from a choice.

## Keyboard scroll speed (KEYSCROLL-1)

Upstream's `GameControl::ApplyKeyScrolling` (`GameControl.cpp:2539–2556`) sets a vector of this many
pixels, and the view moves by it on every drawn frame. The options slider covers 0 to 50 in steps of 5.

**Port deviation (owner directive 2026-12-24, KEYSCROLL-3).** The view moves by real time instead. The
setting is the distance for 1/60 of a second, so 20 means 1200 pixels a second at any frame rate. A
pressed key starts at a quarter of that speed and reaches all of it after 0.8 seconds; letting go of
the arrow keys starts the ramp anew. Parts of a pixel are carried to the next frame, and a frame that
hung counts as 0.1 seconds at most (`GameControl.scrollStep`). Pinned by
[`r1613-gamecontrol-keyscroll.test.js`](../../../engine/test/r1613-gamecontrol-keyscroll.test.js).

**Port deviation (rule 25, KEYSCROLL-1).** Upstream's `defaults.ini:54` says 64. At 60 frames a second
that is 3840 pixels a second, while the edge of the screen scrolls at 840. It is also past the end of
the slider, so opening Gameplay Options stored 0 and the arrow keys stopped working. The default is
now 20, 1200 pixels a second. That is the slider step closest to the original's 36 pixels at 30 frames
(the comment at `Interface.cpp:1002`); GemRB's own demo ships 16 (`demo/gem-demo.ini:13`). The vendored
`defaults.ini` is corrected in `scripts/vendor-unhardcoded.mjs`. The world map moves by the same
setting once per key press, so its steps are shorter too.

The dictionary used to be created with 64 already in it, and `InitializeVarsWithINI` skips a key that
is there. So a stored choice was never read back. It starts empty now, as upstream's does. A browser
text stored before this fix holds a 64 or a 0 that nobody chose: `apps/game/boot/stored-config.js` drops
that line once, and marks the texts it writes from now on so that a chosen 0 stays.

## Infravision (INFRAOPT-1)

At night, outdoors, the bodies of the living are red for who sees warmth. The switch says for whom
(`Game.infravision` ≡ `Game.cpp:2240–2272`): off, everybody selected must have infravision; on, one of
them is enough. The races that have it are in `racedata.2da`, and agree with the game's own
`racefeat.2da`. The choice takes effect at once.

The switch did nothing before: the options were kept in a map that tells `Infravision` from
`infravision`. Upstream's ignores case, and so does ours now, for options and for tokens (`CaselessMap`).

**Port deviation (rule 25, INFRAOPT-1).** With the switch on, upstream asks everybody in the area,
selected or not. The game's help for it says "any of the selected characters", so we do that. Upstream's
default is on; ours is off, since the game calls it an option to enable. A browser that stored the 1
nobody chose gets a 0 once.

## Feedback level, autopause and the option rows

The Gameplay page also owns the `Effect Text Level` bits (`FT_*`, `Interface.h:245–254`) and the
autopause rows, each one `1 << AUTOPAUSE` (`GameControl.h`); the feedback sub-page toggles the bits
inside the current level. Both are measured against the shipped CHU in `gui-options.test.js`.

Three controls of BG2:EE's Feedback page have no reader upstream. **Port additions (rule 25):**

- **Locator Feedback (LOCATOR-1).** Arrows (`LOCATER.BAM`, eight directions) at the edge of the view point at party
  members who are out of it: never, for three seconds after damage, also while the member is picked, always
  (string 18025). The edge is that of the open view, beside the bars and above the messages, also while zoomed; the
  arrows of the Tracking ability (`GameControl.cpp:557–574`) use the same edge. The page draws the world
  before the windows, which began by clearing the layer of these arrows, so none was ever seen (HUDLOST-1).
- **Colored Markers (DEADOPT-1).** The foot circle of a party member takes the primary color of the clothes
  (string 77525), raised to full strength. Whoever is not selected has a dimmer one, as with green.
- **Enable Confirmation (DEADOPT-1).** On at first. Off, a memorized spell is removed and a room rented without a question
  (string 102477).

The foot circles have a switch of their own on the page, off at first. Moving "Marker Feedback" or turning on
"Colored Markers" turns it on, or the slider would seem dead (MARKERWISH-1). At the default level all party
members have a circle while the game runs, the selected ones a bright one (`Actor.cpp:8557–8581`).

Two pauses came at the wrong time. **Port deviations (rule 25):** "wounded" pauses once, at the hit that takes a
member below 30% (string 18033); upstream compared the points before the hit with a tenth, so it came one
hit late and again at every further hit (`Actor.cpp:4609–4616`, WOUNDPAUSE-1). "Target gone" is about a party
member's opponent (string 18037); two of the three places also paused for strangers (`Actions.cpp:6906`,
`GSUtils.cpp:2347`, TARGETPAUSE-1).

## Persistence

`GemRB.SaveConfig` dumps the dictionary through `Interface::SaveConfig` (`Interface.cpp:2406–2423`),
which writes `vars.Get(key)` for every key it knows. The engine-resolved `defaults.ini` is the
oracle's `unhardcoded/shared/defaults.ini` (155 keys) with three corrected values (DIFFSTART-2, KEYSCROLL-1, INFRAOPT-1) and two
keys of BG2:EE's Feedback page (DEADOPT-1); a key the control wrote and
the dump does not see is the classic symptom of a stale `CFGCache` (see "One value, one store").

Upstream reads that file back at the next start (`Interface.cpp:432–447`) and again when "Hidden
options" opens (`GUIOPTExtra.py:133–136`). A page may not write into the game folder, so the port
splits the two:

- `getConfigText()` gives the text `SaveConfig` would write. "Hidden options" lists it, so every
  setting is there with its live value (CONFLIST-1; before, the value fields were blank and only the
  `inimeta.2da` rows were listed).
- The browser keeps the same text in its storage (`apps/game/boot/stored-config.js`) and hands it to
  `bootEngine` as `config.iniText`, which `InitializeVarsWithINI` reads in place of the file
  (CONFSTORE-1). Before, about 30 settings were kept, and a change to Cheats, Maximum HP or HP Over
  Head was gone after a reload.
- The first `Game` is built before its difficulty service exists and held 0. Boot now sets it from
  the dictionary, where the default is 2, Core Rules (DIFFSTART-1, DIFFSTART-2). The old store could save that 0
  as if it had been chosen, so a stored 0 is dropped when the old settings are taken over.

## Deviations and known gaps

- **`OPT53-7`** (P5, fixed r2178): boot builds the GameControl but no longer stores it or aliases it
  as `GC`; `runEnterGame`'s `startGameControl` does both, as `Interface.cpp:867` does. Before a game
  is entered `GetView("GC")` is empty, so the quit dialog's Save arm is DISABLED and, the reachable
  half, GUILOAD's main-menu Load no longer asks the in-game "abandon" confirmation
  (`GUILOAD.py:133–141`). Pinned by `save-pipeline-expiry-ee.test.js`.
- **`OPT53-9`** (P5, fixed r2176): `showOptionsDialog` no longer focuses the Done button. `OptDone`'s
  `MakeDefault` only sets the RETURN hotkey (`GUIOPTControls.py:109–116`), so focus stays where
  `Window::SubviewAdded` put it (`Window.cpp:88–90`): control 8 on BG2:EE's Feedback window, not
  Done (26). Pinned in `gui-options.test.js` "BG2 EE Feedback window".
- `ApplyDifficulty`, `GetOption`/`SetOption` as oracle bindings, and a "lookup key" for the option
  rows do not exist upstream; the port's fallback table is inert.

## Pins

[`packages/engine-docs/test/interface/options-window.test.js`](../../test/interface/options-window.test.js) drives
the six openers through a recording facade — the `LoadWindow` id/pack, the `SUB_WIN` index and the
borderless flag per page — plus the quit dialog's flag-without-alias, both slider actions
(`Tooltips` → 50 × 25 = 1250 ms and 50 × 21 = 1050 ms on PST; `Mouse Scroll Speed` →
`SetMouseScrollSpeed(GetVar(...))`), the doubling store, and `UpdateActorConfig`'s two dictionary
writes. [`r2147-round54-options.test.js`](../../../engine/test/r2147-round54-options.test.js)
and [`gui-options.test.js`](../../../engine/test/gui-options.test.js) carry the same laws
against the shipped CHU. The oracle-side measurements are in
[the round-53 options audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round53-options-2026-12-16.md).

## Closing the quit prompt

GUIOPT.py lines 483–484 suppress duplicate live prompts. The JS object survives removal from the window manager. WindowAction.Closed releases that reference and resets AskAndExit, just as Cancel does. A subsequent request opens a fresh window (r2102-round12-pins.test.js).

## Questions and messages (QUITBOX-1)

Some 30 windows of each Enhanced Edition only ask or tell something: quit, save first, delete, remove a character. The
window files give them a text area for five lines in `NORMAL`, and upstream draws one small line in its top left corner.

**Port deviation (owner request, rule 25).** The text stands in the middle of its box, in letters of 20 px (`QUESTION` in the
profile's extra fonts). A text that is too long for them keeps the letters of the file, and one that is too long for the box
looks as the file says. [`QuestionBox.js`](../../../engine/src/GUIScripts/QuestionBox.js) knows such a window by its shape,
so it names none: up to 240 px high, one text up to 620 px wide, and one to four buttons below it. The CHU importer
calls it for every window as it is built (`dressWindow`), so scripts and the host's own windows get the same.

## The start of Icewind Dale: Enhanced Edition (PARTYSTART-1)

The game has two campaigns and a party of six from the beginning. Its scripts are in `GUIScripts/iwdee/`.

- `START` window 11 chooses Icewind Dale or Heart of Winter. Back in the main menu returns to it.
- New Game loads the campaign and opens `GUIPARTY`, filled from `IWDPARTY.2DA` or `HOWPARTY.2DA`. Those of Icewind Dale are of
  level 1 and get their starting gold by the dice; those of Heart of Winter bring levels and equipment.
- A portrait opens the story and the record of the hero. A name asks whether to remove the hero, an empty place opens character
  creation, which comes back to the party when it is done or cancelled.
- A hero created for Heart of Winter has the experience of `STARTARE.2DA`, row `START_MP_XP`.
- The party takes the reputation of its first member. Heart of Winter starts at chapter 1.

The executable also sets two variables for a game with the expansion, `EXPANSION_DOOR` and `9101_SPAWN_HOBART`. No script
sets them, and without them the way from Kuldahar to Lonelywood never opens (EXPDOOR-1). The port sets them whenever a game is entered,
so older saves get them too; the second only while Hobart has not come.

## Assign Keys

Upstream's `OpenHotkeyOptionsWindow` (`GUIOPT.py:528–531`) only prints a TODO, so the button did
nothing. The BG2:EE data still holds the page, and the port builds it from there (**port deviation**,
rule 25, ASSIGNKEYS-1; `GUIOPTKeys.js`):

- The picture is `GKEYMAP.MOS`: names on the left, keys on the right, six tab sockets, a help box. No
  CHU window uses it, so the page borrows GUIOPT window 10, as `GUIOPTExtra.py:92–119` does.
- The texts are strings 77522 and 80749–80751. The rows are those of `keymap.2da`, in four tabs.
- A click on a gem lights it and waits for a key. `EventMgr.keyCapture` hands that key to the page
  before the button it is bound to can take it. Escape gives up.
- A key belongs to one row. Taking it from another row leaves that row without one, and the help says so.
- Digits, `-` and `=` are refused, because the game view reads them before the keymap
  (`GameControl.cpp:766–804`); so are the keys `KeyMap.cpp:30` reserves.
- Done binds the keys at once and saves them in the `[Keys]` section of the settings, as character
  codes. Boot puts them over `keymap.ini`. Cancel changes nothing.

A game without the picture (classic BG2) logs that and opens nothing.

Icewind Dale II has its own page (KEYPAGE-1, `iwd2/GUIKEYS.js`), which upstream never wrote. Default takes each key back to the one in the
game's own file.

## The options file of the game (GAMEINI-1)

Until the player has saved options, those in the folder of the game count (`core/Interface.cpp:432–444`). `icewind2.ini` is such a file; the
Enhanced Editions have none there. Its switches for video cards of 2002 have nothing left to do and are hidden (DEADOPT-1).
