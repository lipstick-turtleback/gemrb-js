# Design decision log

The living log holds the most recent entries, oldest first; every older entry
is preserved verbatim in the [decision-log archive](archive/README.md#decision-logs).
The latest archives, [2026-12-13](archive/decisions/2026-12-13.md) and
[2026-12-14, waves two to seventeen](archive/decisions/2026-12-14-waves-two-to-seventeen.md),
end just before the first entry below (which is wave eighteen).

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
2026-12-18 and 19, are in [the next one](archive/decisions/2026-12-18-to-2026-12-19.md).

- **2026-12-22 · Round 100 · IWD2's CRE V2.2 is written as PutActorIWD2 writes it (r2189).** [CRE V2.2](../../packages/engine-docs/mechanics/resources/cre-v2-2.md)
  - Second half of PST-SAVE-2, now closed. `exportCreature` builds the fixed part and the 75 pages from the live actor (`CREImporter.cpp:2011–2236, 2393–2431, 2590–2622`); `serializeCre` lays out the page table and sections (`:2678–2786`). An unedited record round-trips byte for byte because the reader keeps the fixed part verbatim.
  - Port deviation: a `CHR V2.2` export stores `0x224` as its CRE offset. Upstream stores `0x21c` after writing `0x224` bytes, so its own reader refuses the file. IESDP agrees with the written size (CHR22-HDR-1).
  - Not verified against real IWD2 data: no install is available.
- **2026-12-22 · Round 101 · `GameType=auto` votes against the mounted game, and unset means auto (r2190).** [Game profiles](../../packages/engine-docs/mechanics/runtime/game-profiles.md)
  - UE-UA-2. The vote ran before anything was mounted, so it saw file names only; a stock install keeps the probe files in its BIFs. `createGameSources` now mounts everything with two `NullSource` placeholders, votes with a real `HasResource`, then swaps in the detected type's sets (`Interface.cpp:342–347, 395–400, 418–422`).
  - No host ever set a type, and an unset type skipped the vote: a classic BG1, IWD, HoW, IWD2 or PST folder booted as `bg2`. Unset is now `auto`, upstream's own default.
  - Port extension, reordered: an `engine.lua` now answers before the vote. All four EE installs carry BG2's five probe files and GemRB ships no EE detector, so the vote says `bg2` for each. This supersedes r2004's order, which was only safe while the vote could not see a BIF.
  - The hint globals are cleared per vote. Upstream's live for one process and one game; a host can boot a second game in the same realm, and IWD2's 100 outvoted the next game.
- **2026-12-22 · Round 102 · PST:EE plays from New Life into its first areas (r2191, r2192).** [Exploration](../../packages/engine-docs/mechanics/world/exploration.md) · [Avatars](../../packages/engine-docs/mechanics/presentation/avatar-selection.md)
  - Classic PST's map notes are ported as upstream has them. PST:EE is told apart by `HAS_EE_EFFECTS`: its records are BG2's. Upstream has no PST:EE, so every `pstee` choice here is a port extension, taken from that game's own files.
  - Bodies: `psteeAnimationRows` copies each classic row to 0xF000 + id. The Pillar and the Iron Golem move to 0xF100 and 0xF101, because the Abishai is 0xF000 there.
  - Colours: the slot count comes from the animation INI's `clown` and `color1`–`color7` keys, as NearInfinity's `MonsterPlanescapeDecoder` reads them.
  - Keys: `keymap.ini` is composed from the default keys in PST:EE's `BGEE.LUA`. Upstream ships such a file for its own EE games.
  - A keymap row runs the game's own script when it has one; the host's binding serves only the shared pages.
- **2026-12-22 · Round 103 · MOS V1 palettes are BGRA; r1711's S2-01 is withdrawn (r2193).** [Bitmap resources](../../packages/engine-docs/mechanics/resources/bitmap-resources.md)
  - The names of the struct members a byte passes through say nothing about its meaning; the `PixelFormat` masks do. The old pins asserted the wrong order, so they changed with the code.
  - The owner's reference screenshots (`_original_game_screenshots_/`, local only) are now a check for colour and layout. No test had compared a decoded page with the real game.
- **2026-12-22 · Round 104 · The host keeps a game's own HUD; archived movies play (r2194, r2195).** [Movies](../../packages/engine-docs/mechanics/presentation/movies.md)
  - `loadHudWindows` builds BG2's panes only when `Game.EnterGame` left none of its own. It asks for the four pane aliases, not the game type, so any game whose script builds the whole HUD is covered.
  - Upstream reads `.wbm` from folders only: `VLCPlayer` registers no type id, so a BIF entry is never matched. Reading `IE_WBM_CLASS_ID` from the archives is a port extension, because PST:EE has its movies nowhere else.
  - PST:EE's `N*M` coin cells stay unresolved (PSTEE-29): no reference gives their meaning.
- **2026-12-22 · Round 105 · Shops, temples and `GemRB.ApplySpell` (r2196).** [Commerce](../../packages/engine-docs/mechanics/items/commerce.md)
  - `gs.applySpell` is `core->ApplySpell`, in its order; only the binding speaks the script order. A test of a binding must run on the booted engine's service, not on a mock.
  - Port deviation: below 822 px the BG:EE and BG2:EE store page is top-aligned, so its bar stays on the screen. Upstream has the need and the formula, but only for IWD2. PST:EE keeps the centred rule, because its store windows are the classic 640×480 ones.
  - Port deviation: the EE backpack button is cut to its page, so no scrollbar appears.
  - The host's `getView` never answers for a window that is not registered. The r1037 stand-ins are gone.
- **2026-12-23 · Round 106 · Services the booted engine never supplied (r2197).** [Audio](../../packages/engine-docs/mechanics/presentation/audio.md) · [Pathfinding](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md)
  - Four rules had tests with hand-made services and did nothing in the game: footstep spacing, ambient comments, the 15 s path search limit and `Map::SetBackground`. The test for a service must run on objects the booted engine builds.
- **2026-12-23 · Screenshots of the original games are committed (owner decision).** They are the visual target for windows and the HUD, listed in [`_original_game_screenshots_/`](../../_original_game_screenshots_/README.md). This is an exception to rule 2 for those pictures only. GemRB still decides behavior.
- **2026-12-23 · Round 107 · The game frame, the message window and the Black Pits (r2198).** [Message window](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [Starting placement](../../packages/engine-docs/mechanics/world/area-placement.md)
  - Owner decision: the web host's video mode is 1366×768, not 1024×768. 768 is the lowest height the EE windows are authored for.
  - Port deviation (owner directive): `GUIW13` is chosen only when the install has no `GUIW10`. The original's message window is a little wider than the action bar, and `GUIW13`'s is 1170 px wide.
  - Port deviation (owner directive): the Enhanced Editions' message window follows the original's look. The style is one hook on `TextArea`, set by the message window alone. Its two fonts are loaded beside `fonts.2da`, because that table is GemRB's own file, vendored byte for byte.
  - Port deviation (owner directive): party reform and the death window are centred. Panels that belong to an edge keep it.
  - Port extension: the Black Pits button starts the campaign from the game's own tables. Saves stay in the common `save` folder, because the web save storage has no other.
  - The default scaler is `sharp-bilinear-simple`. The canvas is shown at a scale that is not a whole number, and nearest-pixel scaling gave letters strokes of uneven width.
  - The engine package names its movie players as modules with side effects. The build had warned that it dropped them; a build warning is a finding, not noise.
- **2026-12-23 · Round 108 · A bird needs both bits, and object stencils follow the view (r2199).** [Map rendering](../../packages/engine-docs/mechanics/presentation/map-rendering.md)
  - Owner report: the animals of Waukeen's Promenade stood over their cages. Upstream has both faults; the port differs from it here under rule 25, with IESDP and NearInfinity as the grounds.
  - The jump rules (`Map.cpp:2005`, `Actor.cpp:5146`) still test single bits: there, "don't jump" is what opcode 184 means.
- **2026-12-23 · Debug saves: 26 prepared moments, and a save at any moment (owner request; port addition, host tooling).** [Debug saves](verification/debug-saves.md)
  - The recipes are committed, not the saves: a save holds game data (rule 2). The engine's own writer and loader do the work, so the 26 moments are also a save round-trip test.
  - A recipe stops at the first thing that does not take. The first version of the effect step applied nothing, and before and after still matched.
  - Aerie has no portrait in the campaign's file; the circus quest gives her one. The debug party now has stock portraits.
- **2026-12-23 · Round 109 · The Black Pits can be won and lost (r2200).** [The Black Pits](../../packages/engine-docs/mechanics/world/black-pits.md) · [Creature variables](../../packages/engine-docs/mechanics/scripting/variables.md)
  - Upstream has none of the campaign's rules. The grounds for the port deviations are the shipped scripts, IESDP and WeiDU (rule 25, owner directive). The raise by a full heal is inferred, and marked so.
  - `inBlackPits` reads the game, not the start menu's variable, so the rules hold after a load.
  - Three defects reach every campaign: creature variables lost on the second store, `NextTriggerObject` ignored in the Enhanced Editions, and an area load under a fade that stopped the browser. The last was invisible without a video driver.
  - `known-issues.md` had accepted "Unhandled trigger code 0xe0" as upstream-identical. It was, and it disabled 119 conditions. An accepted log line needs its effect measured.
  - Edge scrolling is on, because the engine's frame now covers the canvas. The host states its 60 frame cap as `CapFPS`.
- **2026-12-23 · Round 110 · Escape skips a cutscene, and area scripts keep their order (r2201).** [Cutscenes](../../packages/engine-docs/mechanics/scripting/cutscenes.md) · [Area script slots](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md) · [Spells cast by an area](../../packages/engine-docs/mechanics/magic/projectiles.md) · [Creature sounds](../../packages/engine-docs/mechanics/presentation/audio.md)
  - Upstream has stubs or a different reading for all of these. The grounds are the shipped scripts and tables with IESDP (rule 25, owner directive).
  - A script number is a row of the game's IDS file, not of our own constants. `SetAreaScript` had taken `ASCRLEV.IDS` for script levels.
  - The five later arena fights showed three of the defects. A finished campaign does not lead to them yet (BP-POST-1).
  - The fix for spells cast by an area is limited to the Enhanced Editions, because no classic script was checked.
- **2026-12-23 · Round 111 · The inventory and record pages show how each value is made up (r2202).** [Statistics boxes](../../packages/engine-docs/mechanics/interface/records-and-names.md) · [Two weapons](../../packages/engine-docs/mechanics/combat/attack-resolution.md)
  - The game's own `UI.MENU` answers what the empty boxes hold, so no retail screenshot was needed (RECBOX-1). Window questions should look there first.
  - The filled boxes showed a rule error at once: an untrained fighter with two weapons had a bonus. The table's sign and the hands were both wrong upstream (TWOWEAPON-1).
  - The wording of the lines is ours, because the executable's is not recorded in any file.
- **2026-12-23 · Round 112 · A loaded save keeps its campaign (r2203).** [Saves](../../packages/engine-docs/mechanics/persistence/save-files.md)
  - The page loads a save by opening itself again, so it must also set what the start menu would have set. Every Shadows of Amn save entered that way was upgraded to Throne of Bhaal, and the change was permanent once saved again.
  - The save round-trip tests had missed it: they called the loader and never entered the game. A test of saves now goes through the entry the page uses.
- **2026-12-23 · Round 113 · Every CHU page of BG2:EE looked at once more, and settings that stay (r2204).** [Options](../../packages/engine-docs/mechanics/interface/options-window.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md) · [Sorcerer's page](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md) · [Two colours](../../packages/engine-docs/mechanics/interface/records-and-names.md)
  - The host stores the settings file as text and returns it at start, so the engine's own reader restores all of it. A list of names kept by the host had fallen behind the engine's.
  - Five of the nine defects are upstream's too. They are changed where the shipped data shows what was meant: the font has the dash, the CHU has the lit frame, and the mage's page has the layout (rule 25, owner directive).
  - A panel of the picture tool must open the way the game does. The sorcerer's page was opened past its own set-up and showed a fault the game did not have.
- **2026-12-23 · Round 114 · The store pages, bags, and the size of the titles (r2205).** [Stores](../../packages/engine-docs/mechanics/items/commerce.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
  - The picture tool draws the eight store pages now. The first picture of a bag showed that bags did not open from the inventory at all. The tests had bound the bag's page directly and never came from an open inventory.
  - Port deviation (owner directive): a store page and the bar under it are centred as one window.
  - The tool draws with the bitmap fonts and the browser with the game's TrueType faces, so a fault of the faces is visible only in the browser. The bitmaps are what the CHU pages are laid out around, and they give the right size: REALMS opens at 28 px, not at fonts.2da's 14 (rule 25).
  - The recorded deviation TRADE-STORES-4 is closed: the case it described cannot happen in BG2:EE.
- **2026-12-23 · Round 115 · Level-up, dual class, and the words that vanished (r2206).** [Progression](../../packages/engine-docs/mechanics/characters/progression.md) · [Spells and abilities](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md) · [Tokens](../../packages/engine-docs/mechanics/resources/talk-tables.md)
  - The pages were played with four classes, twice in one session. The wrong title appeared only the second time, so no single-page test or picture could show it.
  - A token nobody sets leaves no error, only a gap. All tokens of BG2:EE's dialog.tlk were listed and searched for in the engine. DOTS1 to DOTS5, DAYNIGHT, DAYNIGHTALL and PRO_CHARNAME had no source in either code base and are filled now (rule 25). The rest without one belong to multiplayer, downloads and an unused area line. The hours come from IESDP and the words from the game's own text.
  - The blank 25th ability slot and the blank button are authored in the CHU. They are hidden rather than named, because no file says what the button was for.
- **2026-12-23 · Round 116 · Played through: temple, confusion, tavern and inn (r2207).** [Interaction](../../packages/engine-docs/mechanics/interface/interaction.md) · [Conditions](../../packages/engine-docs/mechanics/characters/conditions.md) · [Audio](../../packages/engine-docs/mechanics/presentation/audio.md) · [Commerce](../../packages/engine-docs/mechanics/items/commerce.md)
  - Prepared saves were played as a player would. They found what page tests had not: confusion that did nothing, a tavern whose footsteps silenced everything else, and a room paid without a night.
  - Three deviations from upstream (rule 25). A refused rest returns the price. A click that armed talk or attack mode by itself drops it when nobody is hit. The end of a footstep is not cut to 32 bits, because the host's clock is calendar time.
  - Confusion wanders with `RandomWalk()` in every game: IESDP names it, and the EE run-away action had no target to run from.
  - A dead member in a prepared save now dies through `Actor.die`, so the save holds what the game itself would write.
- **2026-12-23 · Round 117 · Scrolls teach, letters keep their distance, last words stay (r2208).** [Spells and abilities](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
  - No mage could copy a scroll in the booted game. Every test of the copy passed, because each brought the effect lookup the boot had forgotten. The new test uses only what the boot itself wires.
  - Two deviations from upstream's text (rule 25). TrueType letters use the offset and advance their font gives, where GemRB sets them ink to ink and says so in a FIXME. A word is measured with the same kerning it is drawn with, which retires the 1:1 rule restored in r1708: that rule cost the last word of a line whenever a pair in the first word is spread apart.
- **2026-12-23 · Round 118 · Party AI after a load, the right difficulty, refused effects (r2209).** [Scripts](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md) · [Options](../../packages/engine-docs/mechanics/interface/options-window.md) · [Journal](../../packages/engine-docs/mechanics/scripting/journal.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
  - One lost fight gave the two main defects. Members read from a save had lost their AI scripts, and the default difficulty was Hard. Neither left an error on the screen.
  - The save tests missed the scripts because the engine that built the party still held them in its cache. A test of a loaded save now uses an engine that did not build it.
  - Core Rules is 2 everywhere (rule 25). GemRB's C++ counts from 0 and its scripts from 1. The game's own menu and its text for the slider decide it. The correction to the vendored table lives in the generator, so a regeneration keeps it. A stored 3 is left alone, because it may be a choice.
  - A VEF file with a blank version is accepted, because the only two files the game ships are like that and are laid out as documented. Other versions are still refused.
  - The Saradush party keeps its plain gear. Strong items were tried and taken out: the start of Throne of Bhaal hands out weapons and puts the last one in the hand, as upstream does.
- **2026-12-23 · Round 119 · Effects in the right place, masks given back, speakers in view (r2210).** [Projectiles](../../packages/engine-docs/mechanics/magic/projectiles.md) · [Map drawing](../../packages/engine-docs/mechanics/presentation/map-rendering.md) · [Dialog](../../packages/engine-docs/mechanics/scripting/dialog.md)
  - Round 118 closed the refused effects because their files loaded. Casting False Dawn showed that nothing was drawn. A repaired effect is finished when it has been seen.
  - Reading that path found the larger fault: upstream adds an emptied wrapper for every explosion with a centre animation, and the port had copied it. The port keeps the animation in the wrapper (rule 25).
  - The parts of a VEF file follow IESDP and the two shipped files, not GemRB's class, which could not have played them (rule 25). GemRB's own 2DA composites keep upstream's rule.
  - What a C++ destructor does has to be written out here. A driver object is released by its owner's teardown (`Map.releaseBuffers`), and not left to the garbage collector, because the driver's own list still holds it.
  - The second camera move of a dialog follows upstream's stated aim, to "center in the visible map space" (`GameControl.cpp:1743–1744`), with the window's real height (rule 25).
- **2026-12-23 · Round 120 · A trained party and full spell pages (r2211).** [Spells and abilities](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
  - The prepared party was one no player could have. Its members now get what the game's own tables give their level, and full books showed at once what empty ones had hidden.
  - Spell pages grow with the book (rule 25, owner directive). The CHU has fewer places than the shipped data can fill.
  - An effect icon past the sheet gets a character of its own and not a wider byte, because 189 and the level-up sign share one.
- **2026-12-23 · Round 121 · The question before a companion leaves (r2212).** [Interaction](../../packages/engine-docs/mechanics/interface/interaction.md)
  - The question is a modal window over the greyed reform page (rule 25). Two plain windows of the same kind, one on the other, read as one window with two "Remove" buttons.
- **2026-12-23 · Round 122 · A quick click or a tap on a creature (r2213).** [Interaction](../../packages/engine-docs/mechanics/interface/interaction.md)
  - A press looks under itself and picks the cursor anew (rule 25). Upstream leans on a frame drawn between the motion and the click, which a fast click, a tap or a slow frame does not give.
- **2026-12-23 · Round 123 · The Assign Keys page (r2214).** [Options](../../packages/engine-docs/mechanics/interface/options-window.md) · [Records](../../packages/engine-docs/mechanics/interface/records-and-names.md)
  - Built rather than left as upstream's TODO (rule 25): the game ships the page's picture and texts, so its layout is not our invention.
  - Changed keys live in the settings text, not in `keymap.ini`: a page may not write into the game folder, and the settings already survive on every host.
  - The page waits for a key through one hook in `EventMgr`, ahead of the hotkeys; otherwise pressing I would open the inventory instead of being bound.
  - The appearance page finds the portrait whatever its case.
- **2026-12-23 · Round 124 · Shops and Cancel (r2215).** [Commerce](../../packages/engine-docs/mechanics/items/commerce.md) · [Records](../../packages/engine-docs/mechanics/interface/records-and-names.md)
  - Steal takes the marked item. W17-S6-17 had reproduced upstream's row mix-up on purpose; it only ever harms the player, so rule 25 applies.
  - Cancel compares and restores only what changed, so an untouched character is not rewritten.
  - The amount after "Damage Taken" uses the form upstream already has for BG1 and for traps, and only where the string has no amount of its own.
- **2026-12-23 · The engine gallery (owner request).** [`_engine_gallery_/`](../../gallery/README.md)
  - Pictures of this engine are committed beside, and apart from, those of the original games. This is the second exception to rule 2, for these pictures only.
  - Every picture is a scene in `scenes.json`, retaken by `npm run gallery`. The game draws its own 1366×768; the browser window is 1440×900 and FSR sharpens the result.
  - The tool builds a scene's save in one browser and plays it in another, one scene at a time. The page's own reload holds two games in memory at once, and a private window keeps the saves in memory too; either passed the 4 GB guard.
  - A prepared party stands in a loose group and faces different ways, not in a block.
- **2026-12-23 · Retina rendering is planned, not started.** [Plan](plans/retina-plan.md)
  - Density belongs to `@grb/sdl`. The frame, the layout and the ported driver keep their units. Text comes first, because only its letters are outlines.
- **2026-12-23 · A slim top bar; testing starts in the Debug panel (owner request).**
  - The bar keeps what a player needs: open a folder, keep a copy, load, save, settings. The random hero, the test party and the area picker moved to Debug › World › Start a game.
  - Once a game runs, "Open folder" stops being the highlighted button, and the status line says the place, not the actor count.
  - `?debug=1` and the prepared saves place a party with the same `standApart`.
- **2026-12-23 · Round 125 · Sharp text, and text in its place (r2216).** [Records](../../packages/engine-docs/mechanics/interface/records-and-names.md) · [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md) · [SDL](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md) · [Plan](plans/retina-plan.md)
  - Letters are drawn at twice the size behind a setting that is off by default. The driver and the layout do not know: density lives in the SDL proxy.
  - Window files are followed for what a control is, and corrected in the window's script where its text visibly misses its frame (rule 25, owner directive). Each correction has an id and applies to the Enhanced Editions only.
  - Imoen's record was checked value by value against her file and the game's tables; only the halved portrait was wrong. An unexpected "-3, +3, +3" was not a stacked effect: equipping, swapping, changing weapon, travelling, rejoining and three saves and loads each left one copy, and one shipped buckler has those numbers.
- **2026-12-23 · One name and one version (owner decision).**
  - The project is GemRB.js, version 1.0.0, in the game's menus, the page title and every `package.json`. `VERSION` in `core/InterfaceConfig.js` is the one home; a test compares the packages with it.
  - `VERSION_GEMRB` stays `0.9.5-git`: it says which upstream checkout is mirrored. A second, older copy in `versions.js` was what the Options page showed.
  - The browser's storage keeps its old name, `grb-js`, because renaming it would lose the players' saves.
- **2026-12-23 · BG2:EE only, until it is right (owner directive).** The other Enhanced Editions are deferred; what works for them stays pinned.
- **2026-12-23 · The gallery is Full HD with sharp text (owner directive).** The window is 1920×1080, with FSR, and the page's top bar is hidden. This replaces the 1440×900 of the first gallery.
- **2026-12-23 · Round 126 · Combat numbers against the game's own manual (r2217).** [Attack](../../packages/engine-docs/mechanics/combat/attack-resolution.md) · [Defense](../../packages/engine-docs/mechanics/characters/stat-modifiers.md)
  - The manual PDFs in the game's folder are a source for rules, above GemRB where they are explicit (rule 25). They state the hit rule with an example, the weapon styles, specialisation, class penalties and the ability tables.
  - Three deviations: meeting the number needed hits, an invisible target is harder to hit and not easier, and the +4 against someone holding a bow counts for both hands.
  - How often the off hand swings stays as upstream has it, because no shipped file settles it.
- **2026-12-23 · Round 127 · The message log, conversations in colour, ten more scenes (r2218).** [Log](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md) · [Grey](../../packages/engine-docs/mechanics/presentation/rendering.md) · [Saves](verification/debug-saves.md)
  - A palette index is a `uint8_t` in one place, `paletteAt`, because colour stats pack four gradients into a dword. The name colour was the one caller that passed all four.
  - The log opens with a new game (owner request). Its lines are not animated, and a conversation is not greyed.
  - The test scenes are links that open in a new tab, listed under the headings of `SAVE_RECIPE_GROUPS`. The frame rate counter can be switched off (owner requests).
  - Paladins turn undead by the rule the game prints, not by the number in GemRB's table. The vendored table stays verbatim; the engine corrects the value when it loads (PALTURN-1).
  - The gallery retakes a scene once when its browser never drew a frame.
- **2026-12-23 · Round 128 · A front page for the public, and lighter scripts (r2219).** [README](../../README.md) · [Gallery](../../gallery/README.md)
  - The README leads with what the project is for: old games kept playable, from the player's own files. It claims only what was tried. Phones and tablets are named as untested.
  - Its collages are cut from the gallery's own pictures by `npm run gallery:collage`, so they follow the engine.
  - `?frame=1024x768` draws the game at another size, for the comparison with 4K. The usual frame stays 1366×768.
  - The frame rate counter is off until somebody switches it on (owner request).
  - All script records share one set of alias accessors. Each used to build its own closures: 268,000 pairs after 24 places, about 90 MB. The cache of decoded animations grows about 5 MB with each new place and is kept, as upstream keeps its `Factory`.
- **2026-12-23 · Round 129 · The loot button shows that it is on (r2220).** [Containers](../../packages/engine-docs/mechanics/world/containers.md)
  - The magnifier switched the outlines on and off already, but always looked the same. It now takes the selected frame its own artwork has, like the lantern below it.
  - The button above it (control 10, "Selection") did nothing. It belongs to touch screens and is hidden (owner request) until they are supported.
  - The game can be opened at [gemrb-js.vercel.app](https://gemrb-js.vercel.app/). `npm run build:site` makes that page: `SITE_FILES` plus one script, 2.2 MB compressed. No test pages, source maps or game data. Names in the script are kept, so a log line still names the function it came from.
- **2026-12-23 · The page around the game, for the release (owner request).** [Boot order](../../packages/engine-docs/mechanics/runtime/boot-order.md) · [Playing](../playing.md)
  - The page has five named phases and shows only what works in each. The chrome moved out of `main.js` into `apps/game/page-chrome.js`; `page-chrome.test.js` checks that scripts and markup agree. It stays plain HTML and CSS (rule 3).
  - A place without `chitin.key` is refused before the running game is closed, and is not remembered. Before, it closed the game and reported a missing font.
  - Chromium refuses `Program Files`, `/Applications` and `~/Library` to every page (`chrome_file_system_access_permission_context.cc`, `kBlockPaths`). The page cannot tell that from a cancelled picker, so the welcome screen explains it.
  - `dusk.svg` is a new drawing made for this project. The letterbox stays black.
- **2026-12-23 · The gallery also records videos (owner request).** [Gallery](../../gallery/README.md) · [Videos](../../gallery/videos/README.md)
  - Seven clips, 28 MB, are committed with the owner's approval (rule 2).
  - The recorder takes the filtered canvas and a copy of what goes to the speakers, so the page itself is unchanged. Chrome compresses on the graphics chip: 42 drawn frames a second in the Saradush fight, against about 8 with Chromium's own encoder on a busy machine.
- **2026-12-23 · Round 130 · The game no longer stops for 20 seconds after it opens (HTTPLOCK-1).** [Platform](platform-interface.md)
  - After loading, the page copies the archives into the browser in the background. Chromium lets one request at a time use a cache entry and makes the next wait up to 20 seconds. A synchronous read of the archive being copied blocked the page that the copy needed to finish. Seen in the beholder den, with the server's request log: 20.0 s without a request, then `SFXSound.bif`.
  - Asynchronous reads now use `cache: "no-store"`. Nothing is lost: the server sends no validators, so Chromium fetched the files anew each time anyway. A folder opened with the picker does not use HTTP and was not affected.
- **2026-12-23 · Round 131 · Soft edges and a glow for creatures; shadows let the ground through (SHADOW-1, CFGBAG-1).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - Both are switches of the page and off at first, like sharp text (owner request). The page wraps the one method that draws a creature, and the drawing layer does the rest in its shader, so the ported engine and driver stay as they are (rules 13 and 23).
  - The Enhanced Editions always draw half transparent shadows. They have no switch, and the screenshots of the original show it.
  - Options are read from `CFGCache`, as upstream does. A test must not supply a name that only the test knows.
- **2026-12-23 · Soft edges redone, a glow that fades, and a switch for the foot circles (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - A close comparison of one held frame showed that round 131's soft edges did little at one pixel per texel and made things worse with **Sharp text** on: the shadow turned blocky and slopes got their steps back, because the shader skipped the smoothing that mode has. The new one follows the outline instead of the texels.
  - Round 131's glow was the flat shape moved one pixel to four sides, a hard rim. A light has to reach past the creature's own picture, and the driver's scratch buffer is only cleared under that picture. So the glow is a sprite of its own, and walls hide it like any other.
  - The circles also say who is selected. With them off, the glow does: it is dimmer for members who are not.
- **2026-12-23 · Creatures at twice the size, made once and kept (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow) · [Plan](plans/retina-plan.md)
  - The owner asked for FSR or DLSS, then for the page's neural filter, since each frame is only made once. A web page cannot use DLSS.
  - xBR, FSR 1.0, NNEDI3 and 5xBRZ drew the same held moments, compared at 200% zoom. FSR put black specks on robes and made staffs glitter. 5xBRZ stayed blocky. NNEDI3 had the most natural shading, xBR the straightest outline. So NNEDI3 gives the colors and xBR the outline.
  - It is always used with **Soft edges** and **Sharp text**. A choice of methods was considered and dropped by the owner.
  - xBR is written anew from its published rules, since the usual xBRZ code is under the GPL 3 alone. NNEDI3 was already shipped by owner decision (2026-12-19).
- **2026-12-23 · Smooth circles and outlines, on the switch for sharp text (owner request).** [Fine circles and outlines](../../packages/finer-pictures/docs/how-it-works.md#fine-circles-and-outlines) · [Plan](plans/retina-plan.md)
  - One switch covers letters, circles, target marks and highlighted doors, chests and items. All of them need the denser picture and all get truly sharper, unlike the artwork. It is called **Sharp text and lines** now; the saved setting keeps its name.
  - The page replaces two driver calls on its own video object, so the port of the driver stays literal (AGENTS.md rules 13 and 23).
  - Rain, map debug lines and window frames are not changed.
- **2026-12-23 · A thin dark outline around creatures, as a switch (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - The owner asked for a line about 2 pixels wide, dark, antialiased and half transparent on both sides, to hide the border between the drawn frame and the world.
  - Two real pixels (one of the game's) was compared with twice that and with a softer line. Twice as wide looked like a cartoon and closed small gaps; the softer one was hard to see on dark ground.
  - It is off at first, since it changes the look of the original art.
- **2026-12-23 · The first visit, walked through on the built site before release (owner request: keep polishing).** [Saving](../../packages/engine-docs/mechanics/persistence/save-files.md) · [Movies](../../packages/engine-docs/mechanics/presentation/movies.md)
  - The exact files for the web host were served and given a real folder handle from the browser's own storage in place of the system dialog. Opening the folder, the menus, a new game, the first conversation, saving, overwriting, coming back, loading, copying to the browser and playing the copy were each done by hand.
  - Fixed: **Save** on the page opened over a conversation (SAVEBTN-1), a movie without permission for sound stayed black for 15 seconds (MOVMUTE-1), and short messages pushed the picture down.
  - A shared link shows a picture now. It is drawn from the page's own artwork and holds nothing of the game (AGENTS.md rule 2).
- **2026-12-23 · Round 132 · Kits are found by their row, not by bits (KIT-1, KIT-2, IDS-HIGH-1).** [Kits](../../packages/engine-docs/mechanics/characters/progression.md#kits)
  - Contest: `Actor.cpp:625–677` tests a kit value against usability flags; `kitlist.2da`, `kit.ids` and upstream's own `GUICommon.py:309` use 0x4000 plus a row. The data wins (AGENTS.md rule 25), since the C++ reading gave 31 of 41 kits the plain class's abilities.
  - `backstab.2da` has rows for the Shadowdancer and the Stalker, so they are read. The kit descriptions agree.
  - An IDS value with bit 31 keeps its bits, as the same number has in a compiled script. The clamp made two different flags equal.
  - Saves are not rewritten: abilities already granted cannot be told apart from ones a script gave.
- **2026-12-23 · Round 133 · Shop pages: text keeps to its panel, and a donation costs what was typed (STOREPACK-1, STOREPARCH-1, DONATE-ZERO-1, STEAL-GREY-1).** [Shops](../../packages/engine-docs/mechanics/items/commerce.md)
  - All pages of a shop, a temple and an inn were used in the browser with the gold compared. Two placements were wrong; both are corrected in the window's script for the Enhanced Editions (AGENTS.md rule 25).
  - The first digit typed before the donation field's lone "0" replaces it. Upstream's caret rule stays as it is for every other field.
  - Identified items show "0 GP" on the identify page, as upstream's script does. This is kept.

- **2026-12-23 · Smoother fights, and how the page starts (owner request: keep polishing; owner's settings as the first ones).** [Creature edges](../../packages/engine-docs/mechanics/presentation/rendering.md) · [Tick loop](../../packages/engine-docs/mechanics/runtime/tick-loop.md)
  - Measured in four scenes at density 2 with soft edges, glow and outline. In the Saradush fight the engine's tick went from about 21 ms to 8 and a usual drawn picture from 11–16 ms to about 8. At the docks the page rests 66% of the time, before 42%.
  - An actor's services are one list of about 230 entries. `svc()` compared all of it three times on every call (SVCSCAN-1). `bootEngine` now freezes the list when it is complete, and a frozen list is not compared again. Values that change while playing are getters, read only where they are used.
  - Enlarged creature frames are fetched from the graphics card when they are ready, and the next two of each animation are begun ahead (FRAMEWAIT-1).
  - A visitor who chose nothing starts with FSR, sharp text and lines, soft edges, glow and outline on, foot circles off, music at 50% and effects at 65%. Choices made earlier stay. The filter used to be stored at every start, so a stored `sharp-bilinear-simple` does not count as a choice.
  - Gallery scenes name every switch, so the committed pictures do not depend on how the page starts.
- **2026-12-23 · No light behind a creature, and "then and now" with the first settings (owner request and report).** [Creature edges](../../packages/engine-docs/mechanics/presentation/rendering.md)
  - The README's comparison now shows the plain look of 2000 on the left and the settings the page starts with on the right.
  - Taking it showed thin lines across the red dragon and a pale patch on its body (GLOWSEAM-1). The glow was painted behind the whole body and shone through wherever that is half transparent. It is hollow now, but for a rim of two pixels.
  - A dragon is drawn in pieces, and each faded at its border. `COPY_STYLE.PIECE` lets a piece go on past its border. It is used only where the frames of a creature meet and none overlap: a shield or a mace really ends at its border and looked cut off.
- **2026-12-23 · Housekeeping in the docs (owner request, before the public reveal).** [What was cleared](archive/README.md)
  - Removed: 311 audit reports, 20 notes on the retired simulation and web host, the first research draft and 8 pictures no page shows. The fixed findings keep 2026-12-22 and later. Git has the rest at `eb7337ec3`, and links to removed pages open that version.
  - Kept: every decision, all open findings, the plans that current pages use, and all mechanics pages.
  - The floors of `check-found-issues` and `check-archive-index` went down with the files they count. Rules 18 and 20 now say when old records may be cleared.
  - The README's IESDP link was dead and points to the current address.
- **2026-12-23 · Text over heads in the dialog window's font (owner request).** [Fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
  - BG2:EE draws it in Tahoma Bold (`FLOATTXT`), as its screenshots show. The owner prefers the lettering of the dialogs, which is the game's own `NORMAL`. The web host asks for it with `OverheadFont`; the engine's default stays upstream's.
- **2026-12-23 · Only a really tall first letter is a drop cap (CAPLINE-1).** [Bitmap fonts](../../packages/engine-docs/mechanics/resources/bitmap-resources.md)
  - Upstream treats a first letter as a drop cap when it is higher than the text line. With the Enhanced Editions' outline fonts a G is one pixel higher. The port asks for one and a half lines; the real initials are about three lines high.
- **2026-12-23 · Round 134 — an effect counts once (WORN-TWICE-1, DRAIN-SAVES-1, NESTED-ITEM-1, STARTWEAP-1).** [Kept effects](../../packages/engine-docs/mechanics/magic/effects.md#an-effect-that-stays-may-not-write-the-base-drain-saves-1) · [worn items](../../packages/engine-docs/mechanics/items/equipment-effects.md#gear-put-on-before-the-first-area-worn-twice-1)
  - Four rule-25 deviations from the same finding: upstream runs something again that has already taken effect. Its own comments name the intent (effects delayed until the first area, a drain that can be healed), so the port follows the intent.
  - Reading the code had stopped finding faults of this kind. Applying every spell and item to a hero and refreshing a few times found them in minutes, because a base value that moves without a cause is wrong whatever the opcode.
- **2026-12-23 · Round 135 — summoned creatures arrive, then choose whom to attack (SUMMON-HOLD-1, WEAPAI-1).** [Arrival](../../packages/engine-docs/mechanics/magic/effects.md#a-creature-arrives-then-acts-summon-hold-1) · [weapon triggers](../../packages/engine-docs/mechanics/scripting/object-selectors.md)
  - Upstream names the arrival effect "summon disable" and uses one that only hides. The opcode that does both exists, and IESDP describes it so (AGENTS.md rule 25).
  - The two EE triggers use the rules of a real blow rather than rules of their own, so a script and a fight cannot disagree. Stone skins are left out on purpose: waiting would never remove them.
- **2026-12-23 · Round 136 — spells that did nothing, or twice as much (BOLT-1, DRAIN-CAP-1, DICE-SPECIAL-1).** [Bolts](../../packages/engine-docs/mechanics/magic/projectiles.md#whom-a-passing-bolt-strikes-bolt-1) · [dice](../../packages/engine-docs/mechanics/combat/saving-throws.md#dice-and-level-gate) · [drains](../../packages/engine-docs/mechanics/magic/effects.md#a-draining-hit-drain-cap-1)
  - Three rule-25 deviations. In each, GemRB contradicts the game's own spell and item texts, the shipped data and IESDP, and those three agree with each other. Lightning Bolt missed the creature it was cast at in 69 of 133 throws, a level 10 Fireball rolled 20d6, and a drain did nothing in unhurt hands.
  - The field GemRB calls `IsVariable` is a yes/no in the older games and a set of flags in the Enhanced Editions. Upstream's whole-field test stays for the older games only.
  - Reading the code against upstream had passed all three, because the port was faithful. Casting every spell and asking of each silent one "what does its description promise?" found them.
- **2026-12-24 · The arrow keys scroll at a third of the speed (owner report, KEYSCROLL-1).** [Keyboard scroll speed](../../packages/engine-docs/mechanics/interface/options-window.md#keyboard-scroll-speed-keyscroll-1)
  - Upstream's default of 64 pixels a frame lies outside the range of its own options slider. The port takes 20, the slider step closest to the original's 36 pixels at 30 frames, and the slider still reaches 50.
  - The owner asked for a speed by real time that grows while the key is held. Upstream's vector stays; only the distance taken from it in a frame depends on the clock (KEYSCROLL-3). Edge scrolling and the world map keep upstream's steps.
  - The port had seeded 64 into the settings before any file was read, which overrode every stored choice. The seed is gone.
- **2026-12-24 · New first settings, and the glow on Tab (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - A visitor who chose nothing starts with FSR and the creature outline. Sharp text and lines, soft edges, glow and foot circles are off, music and effects are at 50%. This replaces the choice of 2026-12-23. Choices made earlier stay.
  - Holding Tab shows the glow with its switch off. The page reads the engine's own held state (`GameControl.tabReveal`), so the key, the outlines of doors and containers and the names over heads begin and end together.
- **2026-12-24 · More first settings, and hidden options one can read (owner request).** [First settings](../../packages/engine-docs/mechanics/interface/options-window.md#the-first-settings-of-the-page) · [hidden options](../../packages/engine-docs/mechanics/interface/options-window.md#hidden-options-hiddenopt-1)
  - The owner chose subtitles, auto-pause, idle remarks, quicker tooltips and wheel zoom for new visitors. They live in the page's own text, so the engine's defaults stay upstream's.
  - What does nothing in BG2:EE is still listed, in grey and at the end. Leaving it out would look like a lost setting to somebody who compares with the file.
- **2026-12-24 · The edge scrolls by one rule and by the clock (EDGESPEED-1, EDGESPEED-2, EDGESPEED-3).** [The sliders' actions](../../packages/engine-docs/mechanics/interface/options-window.md#the-sliders-actions)
  - This replaces "edge scrolling keeps upstream's steps" in the entry on the arrow keys. The startup rule wins over the slider's, because it is the one every player has seen until they touch the slider.
- **2026-12-24 · Escape belongs to the game in full screen (owner request, FSESC-1).** [Full screen](../../packages/engine-docs/mechanics/interface/window-drawing.md)
  - No page can forbid leaving the full screen, and it should not. The browser's own key lock gives the game the press and keeps the long press as the way out. Where it is missing, nothing changes.
- **2026-12-24 · A thinner bar, and small things in the menus (owner request, OPTTITLE-1, VERSPOT-1).** [Main menu options](../../packages/engine-docs/mechanics/interface/options-window.md#the-options-page-of-the-main-menu-opttitle-1)
  - The bar went from 46 to 36 pixels, and stays taller for fingers. Its groups are divided by lines, each menu opens under its button, and the status line names the place instead of its code. Soft edges moved to the other creature switches in the debug drawer.
- **2026-12-24 · The debug tools are out of sight until Settings turns them on (owner request).** [Player guide](../playing.md)
  - The switch hides the Debug button, its key and the drawer together, so the backtick is the game's again. Browsers that had the drawer open start with it hidden too: the old state says nothing about wanting it.
  - What was chosen in the drawer keeps working while it is hidden. The switch is about the tools' place on the page, not about the picture.
- **2026-12-24 · The switches for how creatures look are settings, not debug tools (owner request).** [Creature edges](../../packages/engine-docs/mechanics/presentation/rendering.md)
  - Glow, outline, soft edges and foot circles went to a closed section "GUI tweaks" in Settings. This replaces the place chosen for soft edges earlier the same day. The debug drawer keeps what is there for testing.
- **2026-12-24 · Every window looked at (owner request; CGSPELL-1, GRIDBAR-1, LASTPICK-1 and eleven more).** [Report](archive/audits/audit-chu-windows-2026-12-24.md) · [pickers](../../packages/engine-docs/mechanics/magic/spellbook-and-learning.md#the-icons-of-a-picker-scroll-gridbar-1) · [character creation](../../packages/engine-docs/mechanics/characters/character-creation.md#how-the-pages-open)
  - Nearly all findings are upstream's own: its scripts were written for the classic window files and place or look up controls that stand elsewhere in the Enhanced Edition. Where the window file shows what is meant, the port follows the file (rule 25). The classic game keeps upstream's positions.
  - SPB-4 and SPB-5 had put upstream's dead Back button and missing scroll bar back on purpose. This replaces both: a page without a way back and with spells out of reach is not worth keeping. The old fix had also taken the description's scroll bar for that of the icons.
  - The setters of armor class and THAC0 narrow their number themselves, as C++ does through their `int` parameters. A cast at each caller would be forgotten again (THAC0-ABS-1).
  - Reading the scripts had passed these pages before. Drawing them with the game's real letters and measuring each control found the faults, so the harness keeps both.
- **2026-12-24 · The game screen follows the original's screenshots (owner request; HUDPACK-1, ICONHALF-1, ACTDIS-1, PORTRAITFLAG-1).** [Report](archive/audits/audit-hud-states-2026-12-24.md) · [action bar](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md#a-disabled-action-button-actdis-1) · [icons](../../packages/engine-docs/mechanics/interface/control-drawing.md#pictures-larger-than-their-button-iconhalf-1) · [portraits](../../packages/engine-docs/mechanics/interface/interaction.md#what-stands-on-a-portrait-portraitflag-1)
  - Three of the four are upstream's own. Its tables and packs were chosen for the classic art, and the Enhanced Edition reused the same frame numbers for other pictures. The numbers used here were measured on the original's screenshots, not chosen by eye.
  - One pack for every size replaces the ladder: a larger screen shows more of the world, the bars stay as they are.
  - The scaler sits in `Button.setPicture`, where upstream divides, so portraits and save pictures gain too. Only item icons get the extra margin.
- **2026-12-24 · Filters work on the game's own pixels; letters and lines go over them (owner request; FILTERPIX-1).** [How](../../apps/game/docs/how-it-works.md#filters)
  - The other way round, shrinking sharp letters into the small picture, would throw their detail away. Which pixels are detail is read from the picture itself, so the engine need not say what it draws.
  - CRT-Guest went at the owner's wish, adaptive sharpen because FSR does the same better in a tenth of the time. NNEDI3 stayed, since a twelfth of the time makes it playable.
- **2026-12-24 · Sharp text and finer creatures are two switches, and both work at once (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow) · [density](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md#pixel-density)
  - Letters are always drawn at both sizes now. That costs a few megabytes with the switch off, and saves the restart.
- **2026-12-24 · A stored setting nobody chose may be put right once (ZOOMLOCK-1).** [First settings](../../packages/engine-docs/mechanics/interface/options-window.md#the-first-settings-of-the-page)
  - The stored text carries a version. A lock that was really wanted has to be set once more, which is the smaller harm.
- **2026-12-24 · Film grain is a layer of the page, not a filter pass (owner request).** [How](../../apps/game/docs/how-it-works.md#film-grain)
  - A pass would need a chain even with the filter off, and would redraw pictures that have not changed.
- **2026-12-24 · First settings: the CRT aperture grille, sharp text and film grain (owner).** They replace FSR, plain text and no grain. Whoever has chosen something keeps it; the volumes stay at 50%.
- **2026-12-24 · Two better filters from outside libretro (owner request).** [How, and the measurements](../../apps/game/docs/how-it-works.md#filters). Tried on the real picture: Snapdragon GSR 1 (BSD-3-Clause) and Anime4K's two smallest networks for 3D graphics (MIT). Read about and not tried: CuNNy (LGPL-3.0) and ArtCNN, both made for video.
  - GSR came in as the quickest filter with clean edges. The plain network came in as the closest to the truth in all seven pictures measured; its anti-aliasing variant is softer than the original and stayed out.
  - NNEDI3 left the menu, being slower and a little further from the truth. It still enlarges creature frames. Whoever had chosen it starts with the first filter again, and the log says so.
  - The measurement runs beside the game and did not see that the menu's own path dropped a pass's `float`. A test now holds every pass to its registry entry.
- **2026-12-24 · Portraits fill their frames (owner request; PORTFILL-1, CGPORTRAIT-1).** [How](../../packages/engine-docs/mechanics/interface/records-and-names.md).
  - The openings are constants measured in the art. The controls' own sizes could not serve: one is as large as the ornament around its frame.
  - One pixel stays dark between picture and frame (owner request): filled to the very edge, portraits looked as if they ran over their frames.
  - The picture is cut rather than stretched, so faces keep their proportions. This replaces the first way of RECPORTRAIT-1, which only chose the better of the two files.
- **2026-12-24 · Window art at twice its size, by a network, once (owner request).** [How, and what was compared](../../packages/finer-pictures/docs/how-it-works.md#window-art).
  - It has its own switch, on at first: it costs no time once a window is open, and the game can be played while it works.
  - The networks trained on photos lost to those trained on drawings, against expectation: they stay soft, and a whole window needs over a gigabyte of graphics memory.
  - Twins are found by their content, not by the sprite, because each opening of a window decodes its art again.
- **2026-12-24 · Creature frames use the window art's network; NNEDI3 is gone (owner's idea).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - On 180 real frames both are equally close to the truth and equally fast. Anime4K CNN L keeps more of the detail: skin, claws and hems are crisper. The outline still comes from xBR.
  - With NNEDI3 went its LGPL-3.0 passes, so a build is under GPL-2.0-or-later as a whole again, and 40 KB of numbers.
- **2026-12-24 · Explosions that bring their own pictures (EXPLCUSTOM-1).** [How](../../packages/engine-docs/mechanics/magic/projectiles.md#explosions-with-their-own-pictures).
  - The EE's fields are translated once, where the record is loaded, and GemRB's own explosions draw them. A second explosion system beside it would have been closer to IESDP's text, and a second thing to keep right.
  - The front keeps upstream's pace. IESDP describes the EE's as "speed" ticks for the whole way; the classic spells already look right here, and both kinds should move alike.
- **2026-12-24 · A black tile is black, not a hole (BLACKTILE-1).** [Where](../../packages/engine-docs/mechanics/presentation/map-rendering.md).
  - Clearing the world to an opaque black would have hidden the defect as well, but also every tileset whose page is really missing. The tile itself carries the meaning, so it is answered there.
- **2026-12-24 · Lower-case labels get their capitals where window files are read (LABELCASE-1).** [Rule](../../packages/engine-docs/mechanics/interface/records-and-names.md)
  - One rule instead of a patch per page. Texts with any capital stay as they are written, so sentences and the pages of other games do not change.
- **2026-12-24 · A save is labelled with its own chapter (SAVECHAPTER-1).** The label is read from the save's variables, once per save, when its row is first shown.
- **2026-12-24 · Music goes on after a film (FILMMUSIC-1).** The playlist starts from its first piece, as upstream means it to. Going on from the very second would need the sound card's position and a second way to start.
- **2026-12-24 · A release check of 99 set-up moments, with its pictures in git (owner request).** [Guide](../../tests/pictures/README.md)
  - The owner approved the pictures as a fourth exception to rule 2, in their own folder, each with the setup of its scene: they are the expected drawings, as in a unit test.
  - WebP at the gallery's quality takes a fifth of the space of PNG. New pictures go through the same encoder, so the loss does not show up as a difference.
  - New pictures go straight into that folder, so git shows each change before and after, and a commit approves it (owner request). A drawing that is the same but for a few pixels keeps the committed file.
- **2026-12-24 · Fire has no black edges (owner reports; STANDINBLEND-1, DMGTYPES-1).** [How](../../packages/engine-docs/mechanics/magic/projectiles.md#light-painted-on-black)
  - GemRB's records are vendored byte for byte, so the missing flags are added where a record is loaded, by name.
  - The game's own `dmgtypes.2da` goes before GemRB's `damage.2da`. Leaving out only the gradient would have repaired the color of fire, but cold would have burned orange.
- **2026-12-24 · Effects stand where their art is painted for (owner requests; BODYMIDDLE-1, SPELLHIT-1, SPARKTRAIL-1).** [How](../../packages/engine-docs/mechanics/magic/projectiles.md#the-height-of-an-effect)
  - GemRB and IESDP disagree with the pictures, so the pictures were measured, all 250 records of them, and they decide.
  - The middle of a creature is read from its standing picture. A table of heights would have been one more thing to keep.
  - The sparks of a projectile became a short shower in their own colors. Only correcting their place would have left rows of white dots.
  - The spell fights of the release check show twelve moments (owner request): six skipped most of the flight.
- **2026-12-24 · Margins, sliders and two pages of BG2:EE follow the art (owner requests; TEXTMARGIN-1, SLIDERSPAN-1, SOUNDPAGE-1, PORTTEXT-1).** [Where text sits](../../packages/engine-docs/mechanics/interface/records-and-names.md#where-the-text-sits-in-bg2ee-windows)
  - One table of measured margins, read where windows are loaded, instead of a call in each page's script.
  - The owner chose the wide page for one's own portraits. The narrow one stays for players who have portraits to list, because the list needs its place.
- **2026-12-24 · A mask forgets the transparency of the last sprite (MASKALPHA-1).** The scratch texture gets its alpha on every use. Resetting it afterwards would have left the same trap for the next caller.
- **2026-12-24 · Release pictures stay at WebP quality 86 (owner asked to compare).** All 99 pictures take 17.9 MB at 86 and 33.4 MB at 95. The colors differ by 3 to 4 steps of 255 on average, which is not to be seen at three times the size.
- **2026-12-24 · One page, one engine (owner request; ONEENGINE-1).** [In the browser](../../packages/engine-docs/mechanics/runtime/boot-order.md#in-the-browser-one-page-holds-one-engine-oneengine-1)
  - The alternative was to reset the cursor, the dialogs and the rest one by one. Every new listener or timer would have been a new way to forget one. The browser's own page change forgets nothing.
  - FA-47 is not undone: the engine's own exit runs first, and the page is replaced after it.
- **2026-12-24 · A tint keeps the soft edges of the art, and a blurred creature stays readable (TINTALPHA-1, BLURTRAIL-1).** Both were found in the strips of the spell fights. [Tinted sprites](../../packages/engine-docs/mechanics/presentation/rendering.md), [what one actor draws](../../packages/engine-docs/mechanics/presentation/draw-order.md)
- **2026-12-24 · Smoke is see-through and has the color of its record (SMOKEPUFF-1).** A step of its own instead of a parameter for `AddTrail`: the two differ in color, blending and purpose. [Smoke](../../packages/engine-docs/mechanics/magic/projectiles.md#smoke)
- **2026-12-24 · Effects turn like creatures do (VVCDIRECTION-1).** 14 records of BG2:EE have nine or five pictures for 16 directions. The fold is chosen by the record's own mirror bits, so files with a picture for each direction are not touched. [Effects with a direction](../../packages/engine-docs/mechanics/magic/projectiles.md#effects-with-a-direction)
- **2026-12-24 · Installable browser host.** [Offline boot](../../packages/engine-docs/mechanics/runtime/boot-order.md#in-the-browser-one-page-holds-one-engine-oneengine-1)
  - The production site and local preview share a build. A separate preview port keeps the installed app independent of live reload and the developer game mount. An update waits for the player to close the app so it cannot interrupt a game.
- **2026-12-24 · Snapdragon GSR is the initial filter (owner request).** The game and the preview use one [registry default](../../apps/game/docs/how-it-works.md#filters). Existing choices, including CRT Aperture and Off, stay in effect.
- **2026-12-24 · Preserve the expanded log on campaign entry (LOGOPEN-2).** Two host paths cleared the size after the engine chose it. Removing both leaves the [message window](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md#window-placement-and-sizing-messagewindowpy) in charge, including after a saved game loads.
- **2026-12-24 · The game names the art of its creatures (CREATUREART-1, HALFPALETTE-1).** The rows of `avatars.2da` which BG2:EE's animation INI files contradict are corrected in a file of the port, and upstream's table stays as vendored. A static list was chosen over reading 468 files at each start. IWD:EE keeps upstream's table. [Where the data lives](../../packages/engine-docs/mechanics/presentation/avatar-selection.md#where-the-data-lives)
- **2026-12-24 · One blender for each pair of travel bits (SQUAREDLIGHT-1).** GemRB's comment and its code disagree; the data decides for the comment, because BG2:EE has 85 records with bit 7 alone and 48 with bits 7 and 9. The glow bit of an area's pieces (bit 14) stays unread: a squared light would be darker, not brighter. [Travel blending](../../packages/engine-docs/mechanics/magic/projectiles.md#travel-blending--one-blender-for-each-pair-of-bits-squaredlight-1)
- **2026-12-25 · Icons get the largest Anime4K network, behind a switch of their own (owner request).** [Icons](../../packages/finer-pictures/docs/how-it-works.md#icons)
  - ESRGAN was tried in three sizes and dropped: even the one of 29 MB is further from the original than the network already in use.
  - A worker was considered and not needed: the network runs on the graphics card a layer at a time, and one icon is ready for the next drawn picture. What did stall was preparing the shaders, for both networks, so that now happens in the background.
  - Shrunk icons are made from their originals, with either switch. No network invents the detail that the slot had no room for.
- **2026-12-25 · Enlarged pictures stay in the browser (owner request).** [Kept between visits](../../packages/finer-pictures/docs/how-it-works.md#kept-between-visits). Three databases instead of one, so that creature frames, which are many, never push out windows and icons.
- **2026-12-25 · A queued action belongs to its creature (SHAREDACTION-1).** Upstream shares the record of the cached script. Copying at the queue mends all the actions that count in their parameters at once, where a flag on the caster would mend only spells. [From response to queue](../../packages/engine-docs/mechanics/scripting/action-queue.md#from-response-to-queue)
- **2026-12-25 · Wall masks blend once (WALLMASK-1).** Drawing directly where no wall stands is only allowed if it looks the same as the masked way, so the masked way was corrected first. Effects behind walls stay at half strength, although upstream's shader hides them: a half-visible creature with an invisible effect would look wrong. [Wall occlusion](../../packages/engine-docs/mechanics/presentation/map-rendering.md#4-wall-occlusion-stencil-buffer--dither-not-painter-redraw)
- **2026-12-25 · Window art is made ready in idle time.** The engine stays lazy, as upstream is; the host only asks its loaders earlier. Loading it all behind the loading screen was the alternative and would have made every start 0.4 s longer. [First opening](../../apps/game/docs/how-it-works.md#first-opening)
- **2026-12-25 · The off hand attacks once a round.** GemRB alternates hands. A test with the original and a fixed bug report of the Enhanced Edition say one attack, and players name Improved Haste as the exception with two. This is weaker evidence than a shipped file, but all of it points the same way and none supports alternation. [Attack resolution](../../packages/engine-docs/mechanics/combat/attack-resolution.md)
- **2026-12-25 · Attacks and hits are recorded for everyone.** GemRB leaves the party out of `LastAttacker`, keeps the first `LastHitter` and sends no attack style. The scripts of the game read all three in ways that cannot work so: DPLAYER and MINSC belong to party members and strike back at `LastAttackerOf(Myself)`. The data decides. [Who attacked last, and how](../../packages/engine-docs/mechanics/scripting/events.md#who-attacked-last-and-how)
- **2026-12-25 · A cast is a strip of moments.** One picture at a fixed time shows a spell only while the rest of the fight keeps its pace, and every fix of a rule changes that pace. [Release check](../../tests/pictures/README.md)
- **2026-12-25 · Reads are small, and reach ahead only in order.** A synchronous read stops the frame, so it takes what is needed: 128 KiB, more only when a file is read from front to back, as an operating system does. Nothing guesses which resources a script might touch (rule 11). [Platform](platform-interface.md)
- **2026-12-25 · Opened archives are kept.** The game's archives do not change while it runs, and their directories are small. [Archives](../../packages/engine-docs/mechanics/resources/resource-archives.md)
- **2026-12-25 · Colors are converted a word at a time (PIXELWORDS-1).** Only for the layouts with whole-byte channels and for palettes, which is what the game uses; the general way stays for the rest and is the measure in the test. [SDL](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md)
- **2026-12-25 · Guards may shoot at stand-ins (HIDDENTARGET-1).** Removing the check for all attacks was the alternative. The scripts of the siege, the only evidence at hand, need it for this action alone, and party members would otherwise go on attacking what the player cannot see. [Attack core](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md)
- **2026-12-25 · Call Lightning by its names (CALLLIGHT-1).** The chains are found by the names in `MISSILE.IDS`, not by numbers in the code, so a mod or another game with other numbers keeps its own. Who is struck next follows a reader of the original's code and players' tests, which agree; the spell's text, "any enemy", is less exact. One player remembers a bolt wasted on the caster when nobody is left; that is one uncertain memory, and is not done. [Projectiles](../../packages/engine-docs/mechanics/magic/projectiles.md#how-a-projectile-is-found)
- **2026-12-25 · Four kinds of hit get their picture (HITPUFF-1).** The original draws all of opcode 141 with projectiles. The port keeps upstream's pictures and uses the record only where nothing else has the colors, so nothing that already looks right changes. The caster of such a projectile is the creature that was hit, which is always there and gives the height. [Effects](../../packages/engine-docs/mechanics/magic/effects.md#dimension-door-visuals-and-playsound)
- **2026-12-25 · Creatures sound as their animation file says (ANIMSOUND-1, DEATHSOUND-1).** Correcting the rows of `anisndex.2da` would have given the silent ones a voice, but a table is shared by all colors of one art, and only the INI file tells a vampiric wolf from a dread wolf. `ANISND.IDS` names tables too, and IESDP says the Enhanced Edition does not use it. A slot that names only missing files falls back to the 2DA, because silence there would lose sounds that play today. The starting frames are not done. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md#creature-sounds-from-the-animations-files)
- **2026-12-25 · Creatures walk and step as their animation file says (WALKRATE-1, FOOTSTEP-1).** IESDP states that `extspeed.2da` "was used until the EEs moved to" these files, so the file wins over upstream's copy of that table. The party becomes a tenth slower, which is the 9 that IESDP calls the default of humanoids. That `sound_freq` counts ticks of 1/15 second is confirmed by the sounds: 9.8 seconds for 150, 4.1 for 60, 1.6 for 24. The eight channels kept from footsteps are our own number; upstream has no such rule. [Movement](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md), [audio](../../packages/engine-docs/mechanics/presentation/audio.md#footsteps)
- **2026-12-25 · Creatures look as their animation file says (ANIMLOOK-1).** The file is read once for sounds, steps and looks, in one module, so that no table of ours repeats the game's. How clear "translucent" is does not stand there; we take the half that NearInfinity shows. [Rendering](../../packages/engine-docs/mechanics/presentation/rendering.md#creature-looks-from-the-animations-file)
- **2026-12-25 · Circles and ground from the animation file (CIRCLE-1).** The two numbers of the file agree with upstream's sizes wherever those are right (pixels = 16 for each step, cells = 2n - 1), so they are the same measure. Distances in scripts follow the ground, as upstream's follow the size. [Rendering](../../packages/engine-docs/mechanics/presentation/rendering.md#creature-looks-from-the-animations-file)
- **2026-12-25 · Infravision is a switch that works, and starts off (INFRAOPT-1).** The help text of the game decides who counts: the selected. Its default does not stand in the data; forum posts and the wiki speak of enabling it, so we leave it off, which is also how the game has looked here so far. [Options](../../packages/engine-docs/mechanics/interface/options-window.md#infravision-infraopt-1)
- **2026-12-25 · What an explosion spreads lies on the ground (BLASTGROUND-1).** Upstream's comment and its code disagree, and the art decides for the comment. Pieces that belong higher are painted higher. [Explosions](../../packages/engine-docs/mechanics/magic/projectiles.md#explosions-with-their-own-pictures)
- **2026-12-25 · Areas echo in our own mixer (ECHO-1).** Upstream leaves it to OpenAL. A browser has a convolver, but its output there takes one finished stream, in which music and buttons can no longer be told from the sounds that echo; and any other host would have had no echo. So it is computed next to the driver. Upstream's table is used rather than the game's two, which know little beyond Throne of Bhaal. [Echo](../../packages/engine-docs/mechanics/presentation/audio.md#echo-of-the-place-echo-1)
- **2026-12-25 · Flames and clouds are drawn piece by piece among the creatures (PIECEORDER-1).** Everything else on the map is drawn from top to bottom by its own place, so a ring of fire that runs past a creature is behind it first and in front of it later. The wall mask stays one for the whole: one for each piece would cost a buffer for every flame. [Draw order](../../packages/engine-docs/mechanics/presentation/draw-order.md)
- **2026-12-25 · Bodies hit the ground with a sound, and sounds wait for their picture (FALLSOUND-1, SOUNDFRAME-1).** One waiting sound for each creature is enough: a new movement brings its own. Only deaths make it, since the files do not say whether a sleeper does too. [Creature sounds](../../packages/engine-docs/mechanics/presentation/audio.md#creature-sounds-from-the-animations-files)
- **2026-12-25 · Ghasts have their own color (GHAST-1).** The game's animation file, its table of creature sounds and the name of the palette all say `MGHL_GA` for 0x7702; upstream's row says `RE`, one line off. All 277 animations that creatures of BG2:EE use were compared with their files, and this was the last palette that differed. [Corrected rows](../../packages/engine-docs/mechanics/presentation/avatar-selection.md)
- **2026-12-25 · The party sees its own invisible members (INVISPULSE-1).** Found in the pictures of Fire Shield and Haste, where a circle stood without a mage. The pulse stays, at five eighths of upstream's strength; no source tells the original's numbers. [What one actor draws](../../packages/engine-docs/mechanics/presentation/draw-order.md)
- **2026-12-25 · The inventory shows the right figure, and a hood hides a helmet (DOLLART-1, HOOD-1).** The names follow one rule, so the port makes the rows by it, and a test compares all of them with the game's files. Halfling mages have no art and keep upstream's row. [Inventory paperdolls](../../packages/engine-docs/mechanics/resources/bitmap-resources.md#inventory-paperdolls)
- **2026-12-25 · A creature's picture borrows its palette (PALBORROW-1).** `blitGameSpriteWithPalette` puts the creature's colors in for one drawing and takes them out again, as upstream does; it no longer copies both palettes each time. [Rendering](../../packages/engine-docs/mechanics/presentation/rendering.md)
- **2026-12-25 · 48 sounds at once (CHANNELS-1).** Upstream's SDL driver stops at 24, its OpenAL driver nowhere. Fights with spells reached 24 and lost sounds, at times a spoken line. Footsteps still use at most 16. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md#footsteps)
- **2026-12-25 · Creatures sound when they look around, cast or dig (STANCESOUND-1).** The game's animation files name these sounds and upstream plays none. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md#creature-sounds-from-the-animations-files)
- **2026-12-25 · Fog as weather is not drawn (FOGWEATHER-1).** Eight areas have it, but no art, shader or picture shows its look, so nothing is invented.
- **2026-12-25 · Misnamed creature sounds are found (SOUNDNAME-1).** A variant letter too many or too few in the animation files is corrected when they are read, by what the game has. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md#creature-sounds-from-the-animations-files)
- **2026-12-25 · Idle creatures relax and look around (IDLECYCLE-1).** Upstream has both rules but they wait for the end of a movement that loops. The port counts a complete circle as an end, and keeps weapons up while the combat counter runs. [Animation stances](../../packages/engine-docs/mechanics/presentation/animation-stances.md#idle-creatures)
- **2026-12-25 · Elminster holds one staff (HIDEWEAPON-1).** `hide_weapons` in the animation's file says that the art has the weapon; NearInfinity skips weapon and shield for it (`CharacterOldDecoder.java:324`), and so does the port. `can_lie_down` was checked too: the figures without it have pictures of lying down, and they are used. [Avatar selection](../../packages/engine-docs/mechanics/presentation/avatar-selection.md)
- **2026-12-25 · Doom guards and living statues have a shadow (DOOMSHADOW-1).** Their files leave `shadow` empty, which means `CSHD` (IESDP, ini_anim); upstream's table has rows for the other old characters only. Two rows more in `bg2ee-creatures.js`. [Avatar selection](../../packages/engine-docs/mechanics/presentation/avatar-selection.md)
- **2026-12-25 · Taken back: doom guards have no shadow (DOOMSHADOW-1).** The entry above read their empty `shadow=` as the default. But the other files leave the line out, and the body pictures of `MDGU` are empty: these are suits of armor that nobody wears, and a shadow of a man under them is wrong. Upstream's table was right. [Avatar selection](../../packages/engine-docs/mechanics/presentation/avatar-selection.md)
- **2026-12-25 · Long sounds are decoded while they play (GRADUAL-1).** Decoding a chant or a spoken line at once made a frame late. Now the mixer asks for a tenth of a second at a time. The mixer proxy got one hook for it, `Mix_Chunk.fill`; the samples are the same. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md)
- **2026-12-25 · Music plays at its own speed, and sound at 44100 Hz (MUSICSPEED-1, MIXRATE-1, RESAMPLE-1).** Upstream takes all music for 22050 Hz; 86 pieces the Enhanced Edition added have twice that and played at half speed. The mixer now runs at 44100 Hz instead of 22050, and `@grb/sdl` has SDL's `SDL_AudioStream` with a sinc filter in place of straight lines. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md)
- **2026-12-25 · The Enhanced Edition's rivers, waterfalls and mist (AREAFILM-1).** Six areas keep them as WBM films, which GemRB does not draw, so river beds were dry. The host decodes, the engine draws. The way they are blended follows from the data (black ground, no transparency), not from a picture of the original. [Map rendering](../../packages/engine-docs/mechanics/presentation/map-rendering.md#films-areafilm-1)
- **2026-12-25 · Area sounds vary in pitch, and their volume by as much as they should (AMBIPITCH-1).** The variances are signed: `-1` stands in 14 areas and cannot mean 65535. Upstream reads them unsigned and has no pitch in its SDL audio. [Audio](../../packages/engine-docs/mechanics/presentation/audio.md)
- **2026-12-25 · Textures keep the byte order of their picture (TEXFORMAT-1).** `@grb/sdl` made each one `ARGB8888`, so every new picture of a film was turned around twice. SDL takes the order of the surface if it can. [SDL compatibility](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md)
- **2026-12-25 · The inventory figure has finer pictures and the dark line of creatures (owner request).** Both use the switches that were there, Finer icons and Creature outline. The halves of each part are joined before they are enlarged. [Rendering](../../packages/finer-pictures/docs/how-it-works.md#icons)
- **2026-12-25 · Item icons have no dark line (tried, owner request).** The slots are nearly black, so the line does not show there, and it takes width from thin things: the shaft of a halberd, the hilt of a sword. Replaced the same day, see the next entry.
- **2026-12-25 · Fewer switches, and new first settings (owner request).** [Creature edges](../../packages/finer-pictures/docs/how-it-works.md#outlines-and-glow)
  - **Outlines** is one switch for creatures, paperdolls and icons. The line of an icon now lies under it, so thin shafts keep their width. Spell icons, being smaller, have a thinner one.
  - **Finer windows and creatures** replaces two switches. Whoever had one of them off starts with the new one off. **Finer icons and paperdolls** and **Sharp text and lines** stay switches of their own. All three are on at first.
  - The switch for the glow is gone; Tab shows it. **Soft edges** is gone with its shader (`COPY_STYLE.SOFT`, `PIECE`): enlarged frames have a smooth rim of their own.
  - An icon shrunk to its slot has colors of its own and no palette. Copying such a sprite fails in the driver, here as upstream (`SDLSurfaceSprite2D.cpp:253–264` reads the missing palette). Nothing in the game copies one, so the driver stays as it is and the outline reads the pixels without a copy.
- **2026-12-25 · Pictures are enlarged in a worker (TWINWAIT-1).** [A thread of its own](../../packages/finer-pictures/docs/how-it-works.md#a-thread-of-its-own)
  - The note that nothing held up the game for more than 4 ms was wrong: it was measured on icons alone. With the finer pictures on for everyone, reading them back made the longest frames of fights and of windows opened for the first time.
- **2026-12-25 · One network enlarges everything.** Owner's question: why two? The largest of Anime4K is the closest for [windows](../../packages/finer-pictures/docs/how-it-works.md#window-art), icons and creatures alike.
  - It had been kept to icons for its cost, which the worker took off the game. Windows, icons and creatures share one copy of it on the graphics card. The smaller network is gone.
  - The two switches no longer overlap: icons follow theirs alone.
- **2026-12-25 · Big fights: names, outlines.** Added up over all slow frames of two fights, not only the worst ones.
  - Looking up one file name built a list of its whole folder, several times over. The browser hosts now answer from the map they already have ([search order](../../packages/engine-docs/mechanics/resources/resource-search.md)).
  - An outline takes half the time, bit for bit the same: distances come from a table, and `enlarge` passes over pixels no rule can change. Three times as many are kept.
  - WebAssembly was considered (owner's question) and left out: enlarging runs on the graphics card, and what is left waits for files.
- **2026-12-25: the gallery shows a first visit.** Owner request: the release pictures are the engine alone, pixel for pixel, while the gallery
  and the README show what a new player sees. `scenes.json` therefore starts from the page's own defaults (Snapdragon GSR, Anime4K windows,
  creatures and icons, outlines, grain, no foot circles); a scene names only what it compares. All 40 pictures were retaken. The README shows two
  switches close up (`gallery-switches.webp`).
- **2026-12-25: Snapdragon GSR stays the default, not FSR.** Both were compared on one frozen fight at 4K, on a laptop and at Full HD: with
  text, windows and creatures already doubled, the filter only touches the ground, and there FSR draws bright rims on the stones. GSR was also
  closer to the art (28.52 against 26.44 dB) and takes 3.5 ms instead of 4.9 ms.
- **2026-12-25: every option shown does something.** Owner request. Leftovers without a reader are gray and out of use, with the reason under them; what can spoil a
  game stays visible under "Better left alone". Where the game's own text says what a dead control should do, it was built (locator
  arrows, colored markers, confirmation). First settings: Normal, and a pause for enemy, trap, serious wound and death only. Whoever has stored
  settings keeps them.
- **2026-12-25: numbers explain themselves.** Owner request. The hints of armor class, hit points, THAC0 and damage show the sum and its
  meaning. The game's paper holds three lines, so a longer text gets a plain plate instead of a stretched scroll.
- **2026-12-25: status docs say where the port stands now.** Owner request. The report counted only how much of GemRB is here, which says nothing about
  what is better than GemRB. A generated page lists every difference that has a marker in the source, a closed ledger row and a test, and
  `npm run check` fails when it is stale. [Beyond GemRB](beyond-gemrb.md)
- **2026-12-25: four percentages were a counting mistake.** The opcode files stood at 51 to 57 because functions were counted by declaration, prototypes included,
  though every opcode has a body and the flagged ones had been read (r1810, r2050). They and `VFS.cpp` stand at 99 like the other files read in full. The creature
  importer goes from 40 to 60, since three of its five formats are read. Headers keep their hand estimates.
- **2026-12-25: finished plans are removed, not archived.** Owner request. Six plans and reviews went, and the plan for the remaining parts was cut from 3,000 lines to one page.
  Git keeps them; links point to that version. The decision archive stays, because comments cite it. [Archive index](archive/README.md)
- **2026-12-25: the badly wounded lose heart (WOUNDMORALE-1).** Upstream has the rule, minus 2 at a half and at a quarter of the health, but adds the damage where it
  should subtract it. Its own comment and IESDP both name wounds as a cause, so the sum is corrected. The dying are left out: they would flee and
  report it in the moment of their death. Morale also comes back to creatures without a player class, whose files ask for it
  (MORALEBACK-1). [Morale](../../packages/engine-docs/mechanics/combat/attack-resolution.md#morale)
- **2026-12-25: the pages for weapon and skill points are aligned (POINTROWS-1, LEVELROOM-1).** On request. Every row takes its place from its own buttons, so level-up, dual-class
  and character creation share one function. A class without skills reads about the weapons where the skills would be.
- **2026-12-25: a fight's animations are read before the first blow (FIRSTBLOW-1).** On request for speed. The host asks the engine's own
  loader in idle moments; the engine still loads on first use. Townspeople and spells are left out, to keep memory for what is shown.
- **2026-12-25 · A separate worker and store for outlines (OUTLINECPU-1).** On request. Tripling the RAM allowance still left most of the
  [measured work](archive/audits/audit-outlines-2026-12-25.md) on the drawing thread. Moved tracing
  off that thread. On request the seven caches now share 256 MB, with a 512 MB switch in Debug. The [debug overlay and console snapshot](../../packages/finer-pictures/docs/how-it-works.md#rendering-statistics) let us check cache pressure and outstanding jobs during play.
- **2026-12-25 · Fixes from GemRB's master.** On request. Upstream has [197 commits](archive/audits/audit-upstream-commits-2026-12-25.md) that our copy lacks. About 78 were read, and
  ten groups whose fault could be measured here were taken over: rest until healed, loops over the living, fade times, spell triggers, `Myself`, colors of gear, the drawn
  shield, hiding in the dark, sobering up, clicks on small creatures ([rows](found-issues-archive.md)). Those only read, not run, are left out.
  - The pinned copy of GemRB stays as it is. Newer upstream behavior is cited by commit hash.
  - Several of these faults had been ported on purpose and pinned by tests, because the oracle did the same (r1694, r1775, r2099). Those tests now hold the corrected rule.
  - Port addition: a rest until healed ends after a night that heals nobody. Upstream has no such end.
  - A bolt strikes each creature once in its whole flight. The bounce that allowed a second hit never turns the path back (BOLTWALL-1).
- **2026-12-25: dark lines are kept as opacity alone (OUTLINERAM-1).** On request for speed. An alpha texture reads as black, so the drawing stays the same and a line takes
  8 bytes for each pixel of the game, not 20. The disk store already held only the opacity, and its pictures stay valid.
- **2026-12-25: a fight's effects and sounds are read before they are needed (FIRSTSPELL-1).** On request for speed. The host asks the engine's own
  naming rules what the fighters nearby can cast, shoot, swing and shout, and reads those files in idle moments ([First blows](../../apps/game/docs/how-it-works.md#first-blows)).
  Sounds stay bytes, because the engine's store holds 40 of them.
- **2026-12-25: ready pictures share 512 MB by default.** Owner decision; it was 256 MB with 512 MB as a choice. The switch in Debug stays and now halves the limit.
- **2026-12-25: texts over heads make room for each other (OVERHEAD-1).** Found in the release pictures. The one that would cover another goes up, by 60 pixels at most.
- **2026-12-25: each piece of an explosion has its own wall test (PIECEWALL-1).** Found in the release picture of Cloudkill. Upstream masks all pieces for the walls before the center.
- **2026-12-25: Quick Save and Help on the left panel work (LEFTPANEL-1).** Owner request. GemRB leaves both buttons of the Enhanced Edition's panel unbound.
  What they are comes from the game: `GUIHELP.CHU` labels the book with the arrow "Quick Save", and its manual describes both. Quick Save leaves an open screen first, as Rest does.
- **2026-12-25: items and the paperdoll have soft shadows (SOFTSHADOW-1).** Owner's idea. The shadow is cut out of the picture first, so the network enlarges a clean one, and
  the blur is a picture of its own that can change without enlarging anything again. It comes with the switch for finer icons, not with one more.
- **2026-12-25: a pause no longer holds up the picture (SHADEDRAW-1, TWICESENT-1).** The grey of a pause is made by the shader, as in GemRB's GL build, and not by a second
  copy of every tile. The shade is a property of the texture in `@grb/sdl`, so the driver keeps its one path for all backends. The order stays as it was, shade before tint, so no
  approved picture changes. A new texture also counts as up to date: each picture went to the graphics card twice.
- **2026-12-25: an enlarged picture is kept once, on the graphics card (TWINCOPY-1).** The page kept its own copy only for the moment when the density changes, and no enlarged
  picture is drawn at density 1. The limit of 512 MB stays, and now it is what the pictures really take.
- **2026-12-25: fifteen small open findings settled.** Eleven were fixed or turned out to be fixed or wrong, and four stay as they are, for a reason now written down: a table that ends
  before its column names has none (TBLR-4), a 3rd edition save without an effect is against 10 (UE-CB-4), two script actions are the port's own (UE-SCR-4), and a player's own journal
  entry can be deleted (LANEA-F2), which is a TODO upstream.
- **2026-12-25: a fight's files come in the background, and the clock waits for the first of them (READAHEAD-1, FIGHTHOLD-1).** On request for speed. Enemies that attack as a save opens
  left no idle moment to read in. The clock now stands still for up to 0.7 seconds, only with enemies near, and the platform may be told which bytes come next. The engine still reads
  at first use (rule 11): the hint brings nothing into the engine, only into the platform's memory. Conversations are foreseen too ([First blows](../../apps/game/docs/how-it-works.md#first-blows)).
- **2026-12-25: archives are copied into the browser one at a time (COPYQUEUE-1).** All at once they took every connection the browser gives a server, and the game's own reads waited behind them.
- **2026-12-25: reading ahead rolls no dice (READDICE-1).** The release pictures showed it: the same scene fell out differently when more was read. What only looks may not change what happens, so these pictures
  were drawn again once.
- **2026-12-25: `grb-tmp/` holds output only.** Owner directive: anything there can be deleted at any moment, and a helper the checks used was. The run of all checks (`npm run check:all`), the mover of line cites
  (`npm run cites:shift`) and the probes of a playing game (`npm run probe`) are tracked now, and the release check draws two games at once and can go on after a stop (`--jobs`, `--since`).
- **2026-12-25: the pictures used most can be enlarged before the game begins.** Owner request, for slow computers. Windows, buttons and icons only: the owner left out paperdolls, armor and creatures, which have no
  full set. The kept pictures may take 512 MB in all now, the size the owner chose for them, and are packed 39% smaller ([Prepared before the game](../../packages/finer-pictures/docs/how-it-works.md#prepared-before-the-game)).
- **2026-12-25: finer windows belong to finer icons and paperdolls, and finer creatures are off at first.** Owner directive: windows, icons and paperdolls are good for everyone and cost little, and most players do not need the
  creatures. The switch for icons takes the windows in and keeps what the player chose for it (`grb.fineIcons`); the creatures have a new one (`grb.fineCreatures`), so nobody starts with them on.
- **2026-12-25: a reload shows the welcome screen.** Owner directive: the game starts when the player starts it. Only a page that the game itself sent into a moment, or a link that names one, goes there at once
  ([one page, one engine](../../packages/engine-docs/mechanics/runtime/boot-order.md#in-the-browser-one-page-holds-one-engine-oneengine-1)).
- **2026-12-25: an item's shadow is found by its shape.** Owner request, so that the soft shadow never lies over a rest of the old one. A shadow is the item moved to the right and down in one dark
  color, which also finds brown and gray ones, and 180 more than looking for black. When the result does not look like a shadow the picture stays whole: a nibbled item is worse than an old shadow.
- **2026-12-25: enlarged pictures are written by 16, and read one by one.** Owner's question. Measured in the browser: batches take 40% off the writing, packs no more than that, and packs make opening a bag four
  times slower. The preparation as a whole is no faster, about 80 seconds, because the network takes most of it.
- **2026-12-25: creatures are drawn from their original frames only.** Owner directive. The switch **Finer creatures**, its network path, its store and its look ahead are removed. There are far more of these
  frames than of all other art. The black line stays, because it hides the uneven edge at no such cost.
- **2026-12-25: the graphics card makes the outlines when they are first shown.** Owner request: fast, and without a large cache. The same rules as before in four small passes, at most 1 of 255 different; 0.08 ms a line in
  place of 0.5 ms in a worker. This replaces the worker, its queue and its database (OUTLINECPU-1), and the opacity textures (OUTLINERAM-1): there is no second copy to save any more.
- **2026-12-25: icons and paperdolls always have their line, and that of an icon follows its enlarged edge.** Owner directive. The switch **Outlines** is for the animated frames in the world. Four widths were compared on 16 real
  icons; the one chosen is dark for one pixel and fades over the next, which also covers what an old shadow left behind. It is made with the twin, so the browser stores nothing more and nothing has to be prepared again.
- **2026-12-25: a filter's last pass lays the letters down itself.** Owner request, to make the filter faster at 4K. One pass less and one place for the detail in place of five samples a pixel: Snapdragon GSR 2.9 to 2.3 ms a picture at
  3840×2160, FSR 4.4 to 3.7, 5xBRZ 7.0 to 6.4, CNN-3D 3.9 to 3.0 (Apple M4). At most 0.4% of the pixels differ by more than 8 of 255, all at the edges of letters.
- **2026-12-25: the page's own dialogs are made with Preact.** Owner's question. It was in the harness pages already, is small, and needs no build step but the esbuild there is. It draws only what lies around the
  game: first the preparation wizard and the viewer of kept pictures. The engine stays free of it (rule 14).
- **2026-12-25: weapons, shields and helmets on the figure are prepared, bodies are not.** Owner request, as a third batch. Only items that color all they show look the same on everyone, 380 of 819; the rest would need a picture
  for each choice of colors ([Prepared before the game](../../packages/finer-pictures/docs/how-it-works.md#prepared-before-the-game)).
- **2026-12-25: a picture with all colors has no shadow to cut out (INKSHADOW-1).** The viewer showed drawings of items as scraps of ink. Half transparent black is a shadow only where a palette makes it.
- **2026-12-25: today's network stays for windows; a stronger one could only serve icons.** Owner's question about a slower, better quality. Three were compared on the game's own art: all lose the texture of windows or add
  grain, and take 4 to 60 times as long. One of them, Real-ESRGAN `general-x4v3`, draws icons more clearly ([Stronger networks](../../packages/finer-pictures/docs/how-it-works.md#stronger-networks-compared)).
- **2026-12-25: Real-ESRGAN `general-x4v3` becomes the "Super" quality of icons and equipment, windows keep Anime4K.** The owner's choice from the comparison. It is only for pictures prepared before the game: a large icon would hold up play. Its
  numbers (BSD-3-Clause, 2.4 MB) are in the repository with their license, like the shaders of others, and run on a shader of our own, so no runtime of 28 MB is needed. Pictures stay at twice the size, because that is what
  the game draws; three times would take more than twice the storage. One quality is kept for each picture, so the choice costs no more room ([Super quality](../../packages/finer-pictures/docs/how-it-works.md#super-quality)).
- **2026-12-25: the edges of icons and equipment are drawn, not enlarged.** The owner saw stair steps in both networks. The shape is on or off at each pixel, and no network of the four compared smooths that. A blurred shape with
  the right height for its edge does, and saves half of the network's work ([Smooth edges](../../packages/finer-pictures/docs/how-it-works.md#smooth-edges)). Pictures kept before are deleted and made again.
- **2026-12-26: a small network of our own finds the shadows of icons.** The owner asked to leave them on, or to solve it. The rules damaged dark things (SHADOWCUT-1), and no ready network does this. The examples are made from the
  player's own game, so only the scripts and the numbers are in git, no art. TensorFlow.js trains it and is not a part of the project. Its answer is checked, and a doubtful one leaves the icon as it is ([The shadow finder](../../packages/finer-pictures/docs/how-it-works.md#the-shadow-finder)).
- **2026-12-26: the preparation counts cost and looks for shadows ahead.** Each kind had counted the same, so the wizard said 15 minutes for a job of three. Things are now weighed by measured time. The shadow finder had held up
  the worker that enlarges, one icon after the other: workers of its own took Fast from 132 to 82 seconds. That also showed that more than 256 waiting icons pushed each other out and were asked for without end (ASKLOOP-1, fixed).
- **2026-12-26: networks in training are kept in git, what trains them is not.** Owner request. A larger shadow finder lies in `tools/shadow-finder/`, numbers only, until it is better than the one in the game. After eight minutes
  it leaves less of the shadows (4.6% against 7.0%) but takes more of the things (2.1% against 1.3%). TensorFlow.js and all pictures made from the game's art are in `_shadow_training_/`, out of git.
- **2026-12-26: the larger shadow finder is in the game.** After about half an hour of training it leaves 3.2% of the shadows (the first one 7.0%) and takes 0.8% of the things (1.3%); an icon takes 16 ms, before 8. On all 1,931
  icons 13 that had been clean kept their shadow, since specks left in it were counted as pieces of the thing. They are now swept away first, and 5 icons are left that do. Kept pictures of icons are made again.
- **2026-12-26: the shadow finder learns from two games and from things drawn by a script.** Owner requests. Icewind Dale adds 368 new icons to learn from; copies and look-alike scrolls are left out, and the test stays the same.
  Two trainings of four minutes from the same network, with and without the drawn thin things: on ordinary items both leave about 2.9% of the shadows and take 0.8% of the things; on thin ones 28% and 4%, without them 44% and 10%.
  Among real icons a necklace and a rope are now whole. So they stay, one example in ten, and count in the score. An unrelated art pack is not needed for now: what is wrong is about thin dark things, not a lack of pictures.
- **2026-12-26: the shadow finder after a night of training.** The owner trained it on both games and the drawn thin things. It leaves 1.7% of the shadows and takes 0.4% of the things, half of what it did before; on thin things 7.6%
  and 2.0%, before 43% and 9%. Real icons agree: gems, beans and a black stone that had lost pieces are whole again. Kept pictures of icons are made again.
- **2026-12-26: more drawn examples for the shadow finder.** Owner request. Thirteen kinds of things in place of five, cut gems among them, in more colors; one example in five. Their shadows fall to all sides and may be gray or colored,
  but those of dark things stay at the lower right, since only the place tells two dark shapes apart. One shadow in fifteen of all falls to the left, as on three crystals. After a trial of five minutes ordinary items are as good as
  before (1.7% left, 0.4% lost), drawn ones have 13.7% of the shadow left and not 30.6%, and those to the left 8.3% and not 81%. The network in the game is not changed by this; that takes a longer training.
- **2026-12-26: the shadow finder keeps the average of its numbers.** The owner's next training was better at drawn things and at shadows to the left, but a little worse at ordinary items (2.2% left, before 1.7%). The average of the two
  networks had both strengths, so the trainer now scores and saves a running average. Seven minutes of that gave the network now in the game: as good as before on ordinary items, 6.5% of the shadow left on drawn ones (30.6%) and 5.1%
  on shadows to the left (81.3%). On real icons the three crystals, a gun and a bottle are clean; two lyres lose some strings. `npm run shadows:compare` shows such changes on every real icon. Kept pictures of icons are made again.
- **2026-12-26: a colored part that touches the thing is no shadow.** The network took the string of a bow for shadow. The artists painted each shadow in one color, so six or more touching pixels that are lighter and clearly more colorful than
  it go back to the thing (`plausible`). About 70 real icons get something back: the string, the middle of an axe's handle, chains of flails. The versions of kept pictures are now called `PICTURE_VERSIONS`; the owner could not tell what `RECIPES` was.
- **2026-12-26: the training is a project of its own, in `training/`.** Owner request: it is no part of the engine or the game. It has its own `package.json` and commands; `_shadow_training_/` is now `training/_data_/`. It stays inside this repository, since it reads the icons
  with the engine and measures with the game's code, and it is no workspace, so nobody gets TensorFlow.js with the game. The copy of the network in `tools/shadow-finder/` is gone: the game's is the best one, and older ones are in git.
- **2026-12-26: a larger shadow finder is possible, not chosen yet.** The owner asked for more size or other layers. Widening only the two deepest layers doubles the numbers for a third more time, and a network can grow without losing what it learned
  (`grow` in `training/train.mjs`). After seven minutes each, both score 0.9722 and leave 1.7 to 1.8% of the shadow on 2,000 examples, so the game keeps its network until a long training shows a difference.
- **2026-12-26: the training is built anew, in clear parts.** Owner request: its folders and names were a mess. `examples/` makes what is learned, `learning/` trains, `reports/` measures, `commands/` holds the four commands, and all they write is in `output/`, a folder for each network.
  The page that trains now uses the game's own code for what the network sees, in place of a copy. A network is one file, the same the game reads; the `.json` with exact numbers is gone. 12,000 examples and all marks are the same as before, bit for bit.
  It trains for eight hours unless told otherwise and may be stopped at any time. Since the steps would then stay large for hours, it goes in rounds of 20 minutes; whether that ends better than one long round is not measured yet.
- **2026-12-26: the project is split into packages.** Owner request: upscalers, filters, shadow finder, SDL stand-in and the readers of game files are to be libraries that anybody can use without this game, and a change to one must not run the tests
  of the engine. The [plan](plans/package-split-plan.md) has the borders, the order and the measurements behind them. One repository with many packages, since a finding changes code and docs together (rule 25).
- **2026-12-26: the packages are called `@gemrb-js/…`.** Owner decision; before, `@grb/…`. The browser's stores and settings keep their `grb` names, or players would lose saves. So do the retired `core` and `sim`, which never had the new name.
- **2026-12-26: a commit runs only the tests its changes can break.** Owner request. Which those are comes from the `package.json` files, through [`test:changed`](../../packages/test-kit/bin/test.js); a merge and a release still run everything.
  Tests get the fixed dice of `packages/engine/test/setup.js` only when they use the engine, so the test kit needs nothing of it. A gate ([`check-borders.mjs`](../../scripts/check-borders.mjs), rule 28) holds the arrows of the plan.
- **2026-12-26: code that is not from GemRB may have a license of its own.** Owner decision. MIT for the owner's own packages, the first of them [`screen-filters`](../../packages/screen-filters/README.md). The license gate reads each package's
  `package.json` and refuses a file under the GPL in such a package. So the filter CRT · Aperture, which is under the GPL, stays with the page. The published page as a whole remains GPL.
- **2026-12-26: the upscalers are a package.** [`@gemrb-js/upscalers`](../../packages/upscalers/README.md), MIT. `doubler.js` is now `upscaler.js`, and a network is an object that says its size and reach and how it starts, so another one needs no change
  elsewhere. Our xBR was written from the published rules, so nothing of the usual GPL code is in it. The site serves the numbers at the same addresses as before (`SITE_EXTRAS`).
- **2026-12-26: the shadow finder is a package.** [`@gemrb-js/shadow-finder`](../../packages/shadow-finder/README.md), MIT, with the network, its numbers, the rules and the check of its answer. Drawing the soft shadow stays with the finer pictures. The numbers were taught
  by the owner's own project and are MIT now as well. The training uses the package and nothing of the page.
- **2026-12-26: the finer pictures are a package.** [`@gemrb-js/finer-pictures`](../../packages/finer-pictures/README.md), GPL, since it wraps the engine. The page hands over its switches, the engine's classes and what unpacks files, in one call (`installFinerPictures`);
  before, it put eight parts together itself. Nothing in the package looks for an element of the page. Names of stores and `PICTURE_VERSIONS` are as they were, so kept pictures stay good.
  Pages about it, and about what the page adds, moved out of `mechanics/` to [the package](../../packages/finer-pictures/docs/how-it-works.md) and [the page](../../apps/game/docs/how-it-works.md): `mechanics/` is about the engine.
- **2026-12-26: SDL has its web side with it, and is under the zlib license.** [`@gemrb-js/sdl`](../../packages/sdl/README.md) had its canvas, sound, input and fonts in `platform-web`, and one file there did two things: open a canvas for SDL, and dress the engine's driver.
  Now `createCanvasSDL` does the first and knows no driver, and `createSDLVideo` does the second in a new package, [`@gemrb-js/host`](../../packages/host/README.md), where the engine meets the page. The plan had the page pass the driver's class into `sdl`; then `sdl` would still have
  known what an engine's driver looks like. `platform-web` keeps files, saves, compression, time and movies, and needs no SDL. Nothing in `sdl` is taken from GemRB: its cites say who calls it. The gray of a paused game is a formula with GemRB's numbers.
- **2026-12-26: The prepared moments are a package.** Parties, places, random fights and heroes lay in the page, and the command that writes them as saves lay in `tools/`, though tests, the release pictures and the gallery need them as much as the debug menu does. They are [`@gemrb-js/scenarios`](../../packages/scenarios/README.md) now,
  with a `/node` part that opens an installed game. Whole-game tests that belong to no single package are in `tests/integration`. `fight-files` stays with the page, against the plan: it reads files ahead for a running game and prepares no moment.
- **2026-12-26: The windows and the menu loop are in `host`.** `gui-window` and `chargen-screen` of the page are `windows.js` and `menus.js` of [`@gemrb-js/host`](../../packages/host/README.md): the CHU audit, the integration tests and soon the picture check need them without the page. Their tests went along; those that enter a real game are in `tests/integration`.
- **2026-12-26: The page is thin, and `host` runs the game.** `boot` in `main.js` was one function of 1,900 lines. Its running part is in small modules of [`@gemrb-js/host`](../../packages/host/README.md): clock, places, messages, world drawing, frame loop, actions of the bar, and `enterGame` that joins them.
  The page keeps what is its own, in [folders](../../apps/game/docs/how-it-works.md): `main.js` has about 110 lines. A whole game now runs in a test on SDL's software renderer, with no browser. Left out as dead: the host's own list of things to click and loot (the engine does both), `?perf=gpu`, `?stopAfter` and four console handles.
- **2026-12-26: The engine's tests need the engine alone.** Eighteen test files of the SDL drivers went to `tests/integration/sdl`; tests of our scripts, of the web files and of the page went to their owners. Before, any change of `sdl` or `platform-web` ran the 1,400 test files of the engine. What the page must leave to the engine is one list now,
  [`host-laws`](../../tests/integration/host-laws.test.js), over all sources of page and host, in place of pins on `main.js` in nine files. The script that repeated the gate for silent `catch` blocks is gone.
- **2026-12-26: The picture check is a project of the engine's, on a page of its own.** [`tests/pictures`](../../tests/pictures/README.md) draws the 156 moments with engine, SDL, files and `host` alone; the web page is no longer in it, so a fault in a menu of the page cannot fail the engine, and the check has its own settings text.
  All pictures equal those drawn on the web page before but one: `tab-names` had shown the light around people while Tab is held, which our finer pictures add, and now shows the engine alone. Thirteen of them are a short set of two minutes, which `check:changed` draws when the engine or anything under the pictures changed. The same scenes still run on the real page (`--url`).
  Helpers for browsers, and the measuring of windows, are in the test kit now, for the gallery and the CHU audit as well; the server's half of `HttpFilesystem` is beside it in `platform-web`. The gate for borders has no list of exceptions any more.
- **2026-12-26: The gallery is a project of its own.** [`gallery/`](../../gallery/README.md) holds the scene list, the pictures, films and collages, and the four small modules that retake them; before, they lay in three folders with underscores, `docs/media` and `tools/`. It uses the finished page by its address, through
  [`servePage`](../../apps/game/build/serve-page.mjs). The server says its address only after its first build now, on any free port. Vercel gets none of this: `.vercelignore` leaves out `gallery`, `tests`, `training` and `docs`, and the site was built in such a copy.
- **2026-12-26: Temporary files go to `_tmp_/`.** Owner decision; before, `grb-tmp/` (rule 16). Git and the gates skip both, since the old folder still lies on disk. Notes about earlier work keep the old name.
- **2026-12-26: The engine's rules are a package, the log of the port is not.** [`packages/engine-docs`](../../packages/engine-docs/README.md) holds `mechanics/`, the overview, the source policy, the reconstruction plan and the tests of each page (before: `docs/tests`). Decisions, findings, status and plans stay here: they are about the port.
  The engine's tests read no page any more, so a change of a page runs only the tests of the docs. The test that compares boot messages with [known issues](verification/known-issues.md) is in `tests/integration`. The gate for links now reads the pages of all projects, and each package has a page of its own.
