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
2026-12-18 and 19, are in [the next one](archive/decisions/2026-12-18-to-2026-12-19.md). Rounds 100 to 134, of
2026-12-22 and 23, are in [one more](archive/decisions/2026-12-22-to-2026-12-23.md).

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
- **2026-12-26: the readers of game files are a package, `@gemrb-js/formats`.** Step 11 of the [plan](plans/package-split-plan.md). [The package](../../packages/formats/README.md) has 114 modules of the port in GemRB's folders: 29 readers, and the streams, strings, pictures and log below them. It imports nothing of ours.
  - Rule 4 forbade a second package beside the engine because `@grb/core` had been a second copy of it. This is no copy: each file of GemRB has its module in one of the two, and `scripts/port-roots.test.js` proves it. The engine's index offers all names it had.
  - `openGame` is new and has no counterpart upstream: it opens a folder, lists it and reads a file by name, without the tables, saves and profile that the engine mounts. The whole of BG2:EE, 62,667 files, is open in 0.07 s.
  - Readers of creatures, areas, saves, windows and projectiles stay in the engine, since GemRB reads them into living objects.
  - `platform-node` stands on `formats` alone. `pathFinderWorkerFactory` replaces its `createPathFinderWorker`: it is given the module to run.
  - The gates follow imports by package name now. Four knew only relative paths and would have measured less without a word. `cites:shift` also moves lists such as `Map.js:12,40`.

- **2026-12-26 · Folders at the top (step 12 of the [split](plans/package-split-plan.md); owner request).** The screenshots of the original
  games are in [`tests/pictures/originals`](../../tests/pictures/originals/README.md), beside the engine's approved pictures, whose target
  they are. The three `port-manifest` files are in `docs/engine/ledger`; only `scripts/manifest-io.mjs` knows their address, where five
  scripts and tests had it before. `_blobs_`, `_refs_` and `_tmp_` keep their names, against the first plan: the owner chose `_tmp_`,
  `_input_` and `_output_` for what is not part of the code, so an underscore now means local files that git ignores.

- **2026-12-26 · The page around the game has a new face (owner request).** Only the host changed; the engine draws what it drew.
  - **The debug drawer stands beside the picture** and no longer covers it: portraits and the action bar were hidden just when somebody tested them. It has four tabs, and
    Log now shows the log itself, live, not only its filter. [Debug tools](../../apps/game/docs/how-it-works.md#debug-tools).
  - **The wizard and the viewer of finer pictures are new.** Pictures lie on the brown of the game's inventory, the wizard compares a finer one with the game's own, and the viewer has
    one tile for each thing. The brown is that of the panel behind the figure: the slots themselves are nearly black and would hide dark metal.
    [Seeing the kept pictures](../../packages/finer-pictures/docs/how-it-works.md#seeing-the-kept-pictures).
  - **Each filter says what it does** (`about`), in the settings and for any page that uses the package.
  - `style.css` is six files in `styles/`; the harness pages share `base.css` with the page. The site and its offline copy hold all six.
  - Found on the way and fixed: the welcome screen was wider than a phone, and the harness page of icons asked for item files instead of their pictures and hid that it found none.

- **2026-12-27 · A better shadow finder is in the game (owner request).** It trained a night more, on things on threads and with openings too. Of ordinary items it leaves 1.3% of the shadow (1.6% before), of things on threads 1.6% (10.0%), of those with openings 3.8% (13.6%).
  - Real icons are mixed. A blue eye, helmets, a lamp and the cords of a bag got better. Two lyres lose more strings (IMISC3N, IMISC3O), three crystals keep a part of their shadow (OHDISMS1 to 3), and IAMUL02 and IFIRSEED keep all of it.
  - Kept pictures of icons are made again (`PICTURE_VERSIONS`, 9).
  - [The training's README](../../packages/shadow-finder-training/README.md) shows its marks and mistakes. Four of the 14 pictures that `measure` draws are in git, in `training/docs/measured`: the table and the three pages of things drawn by a script. All others hold the games' art (rule 2), also `1-made-items` and `1-made-left`, which are game icons with a new shadow.
- **2026-12-27 · The first picture of the training's README is drawn anew (owner request).** Eight things in place of four, in cards: the icon, the rules, the network. They are small models with light from the upper left (`training/reports/showcase-things.js`), as the games' icons were, and no part of the training or its test, so no mark changed. Wrong pixels are in color and counted; before, a fixed text said "whole, and no shadow". A test holds the network to at most one wrong pixel in a hundred on each.
- **2026-12-27 · The check of the shadow finder's answer no longer refuses right ones (owner request).** It threw away what the network had found when the thing fell into pieces, the shadow was not much darker, or it had several colors. All three are also true of real icons: flames are pieces, a purple tile has a purple shadow, a hammer's has five greens that are nearly black.
  Now an answer that has the shape of the thing, only moved, is taken all the same ([how it works](../../packages/shadow-finder/docs/how-it-works.md#its-answer-is-checked)). Of 2,748 different pictures four changed (IFIRSEED, IHAMM10, IMISC85, IMISC43), all for the better. Kept pictures of icons are made again (`PICTURE_VERSIONS`, 10).
- **2026-12-27 · The training learns from small models and from a few real icons with a known answer (owner request).** The rendered things of the README's first picture became a generator, `training/examples/draw-models.js`: 17 kinds, each time with other shapes, sizes, turns, colors and shadows, 15 examples in a hundred. The README's eight are the same models without chance, so `showcase-things.js` is gone, and "no part of the training" in the entry above holds only for the network of that day.
  16 real icons on which rules or network were wrong are given with how far their shadow was moved (`known-shadows.js`); the answer follows from that. They are never in the test, but the pages of real icons are no independent proof for them any more.
  Real icons are still only moved, mirrored and recolored, never turned freely or resized: at 32 to 64 pixels that blurs edges and breaks strings of one pixel. Models are turned and sized as shapes, before they become pixels. [All 48 kinds on one page](../../packages/shadow-finder-training/docs/all-kinds.png).
- **2026-12-27 · Painted shadows in the training have the colors of the games (owner request).** 70 of 100 were pure black; of 1,389 in Baldur's Gate II only 41% are, the others nearly black with a tint, or lighter. Only what is learned from changed, the test did not. Icons without a shadow are told by the rules alone, so the network was asked about 1,255 of them: three had a shadow after all and are left out
  ([the notes](../../packages/shadow-finder-training/docs/how-it-learns.md)).
- **2026-12-27 · The shadow finder has a guide (owner request).** [Six parts](../../packages/shadow-finder-training/docs/guide/README.md), the last with the [network in code](../../packages/shadow-finder-training/docs/guide/11-in-code.md): layers, training loop, file, running it, and which choices were measured and which are only usual. The number of layers was never compared, only their widths. The training's README is shorter and leads there.
- **2026-12-27 · The training's commands run without the memory guard (owner directive).** Rules 19 and 22 were made for the port of the engine. `extract`, `train`, `measure` and the others are plain `node commands/….js` now.
- **2026-12-27 · The training can use real or generated icons alone, and shows both (owner requests).** `train -- --only real` or `--only generated` starts from nothing in a folder of its own, is scored on its own kind, and the second needs no game. `generated` draws 1,000 icons with and without a shadow; [one set is in git](../../packages/shadow-finder-training/docs/generated-icons.md), as no game art is in it.
  `icons` draws every icon of all games in three lists: with a shadow, without, and in doubt, where network and rules disagree or a large answer was refused. The necklace IAMUL02 is of the last kind: its shadow is found but not all of it, and the check refuses the answer. The check stays as it is, since dark sides of bottles match better than this shadow does.
- **2026-12-27 · Gears, dials, slots and text cursors are no longer taught as signs (owner request).** They came with the files that the game draws finer (`SLOTS`); 32 of the 35 "signs" were such. 39 carved signs of all games take their place. The test of the training does not change, since these pictures are only learned from.
- **2026-12-27 · The training is a package without the engine (owner request).** [`packages/shadow-finder-training`](../../packages/shadow-finder-training/README.md), before that `training/`. It reads the icons with `formats` (`examples/game-pictures.js`) in the order of `chitin.key`, since the choice of the icons for the test depends on it. Compared with what the engine had given, all 7,799 pictures of the four games at hand are the same, in the same order.
  It uses nothing of `tools/` any more. It is no workspace (`!packages/shadow-finder-training`), so TensorFlow.js comes only with an `npm install` inside it. Icewind Dale II and Icewind Dale Complete were taken off this computer; their icons are still in `_input_/icons.bin`, which `extract` keeps.
- **2026-12-27 · The story of the shadow finder is told as a case for a workshop (owner request).** [From an idea to a network in the game](../../packages/shadow-finder-training/docs/workshop.md): stages, lessons, exercises without a game, questions.
- **2026-12-27 · The guide of the shadow finder is one story of about an hour (owner request).** [Ten chapters and an extra in code](../../packages/shadow-finder-training/docs/guide/README.md): games that stop, the engine, 800 × 600 on 4K, upscalers, then the shadows. The stages of the history went into it. [Why these tools and this network](../../packages/shadow-finder-training/docs/guide/8-our-choices.md) is a chapter that says for each choice whether it was measured.
  The [workshop](../../packages/shadow-finder-training/docs/workshop.md) keeps the lessons, questions and exercises. Its new picture `why-apart.png` is drawn with xBR of `upscalers`, so the training may use that package (`MAY_USE`).
- **2026-12-27 · Corrections for one game are data in a profile, apart from the shared code (owner requests).** BG1:EE is worked on now, and IWD:EE comes later, so "BG2:EE only" of AGENTS.md no longer holds for windows. Everything corrected for BG2:EE hung on upstream's check `isBG2EE` in some 25 modules, and BG1:EE got none of it.
  - **The split:** a check that upstream has stays in the script, with its cite. A table of a game is a vendored table. What this port corrects beyond upstream is data in `packages/engine/src/games/`, one file for each game, and the shared code asks for it by its id: `corrects(svc, "GRIDBAR-1")`, `placePage`, `textRef`. [How it works, and how to add a game](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md).
  - IWD:EE starts with the profile of BG2:EE, whose windows are nearly the same. A game without a profile takes no correction. `npm run check:games` keeps it so.
  - A correction moves controls by numbers measured in the art. Rules that could compute them were not used: the frames of the two games differ by a few pixels in most windows, and the picture does not say where its frame ends.
- **2026-12-27 · No scroll bar touches the frame, in both games (owner request).** The owner saw it on the level-up page and in the shops. About 80 bars of each game were then looked at, at both ends, also those that show only with a long text (POINTBAR-1, STOREBAR-1, TEXTBAR-1, BARPLACE-1, BARFRAMES-1). In the shops the names of the goods got shorter by as much. [What moved](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md#scroll-bars).
- **2026-12-27 · BG1:EE is played, and what was right for BG2:EE holds for it (owner request).** [Audit](archive/audits/audit-bgee-gameplay-2026-12-27.md).
  - **Rays are ported from the data, not from GemRB** (PRORAYS-1). Upstream reads the number of rays as the upper half of its flags and sends a bolt to everybody around. IESDP names the field. With it Lightning Bolt hits its target once, from each of eight sides.
  - **GemRB's own names for projectiles give way where the game has a file of that name.** The rows 205 and 206 are taken out for BG1:EE only: in BG2:EE no `LIGHTB` of the game stands against them.
  - **`EquipWeapon()` gets a number of its own** (BGEE-EQUIP-1), in `gemact.ids`, where GemRB says that such actions belong. Upstream's script calls it and no table names it.
  - **Creatures, figures, hits, step sounds and speeds are one correction for both games** (BGEE-ART-1, BGEE-RATE-1). The files of both were compared: 47 of the 53 rows are equal to the letter, five differ in a height that is not used, and one, the planetar, names the old art under a glow. The same art is taken as in BG2:EE.
- **2026-12-27 · Two games in folders of one name have separate copies (CACHENAME-1).** Copies in the browser are kept under the name of the folder, now checked with `chitin.key`: another game under a taken name gets a store with the hash of its key file. The plain name stays with the first, so no copy that a player has is moved or deleted. A copy is made again when the original has another size or a later date, as after a mod. Saves were apart already, and enlarged pictures are found by their content, so all games share one store of them.
- **2026-12-27 · Siege of Dragonspear is a campaign of the engine, read from its ZIP (ADDON-1, CAMPAIGN-1).** [Campaigns](../../packages/engine-docs/mechanics/world/campaigns.md) · [audit](archive/audits/audit-sod-2026-12-27.md)
  - **The ZIP is read as it is.** GemRB's players unpack it into the game. A browser cannot write into the player's folder, and should not.
  - **Tables stand in for tables.** The data name for each campaign which table replaces which, so one place in `loadTable` answers for all, and no code asks for a campaign by name.
  - **Windows stay the game's own**, though the expansion brings newer pictures: they fit menus that this engine does not have.
  - **One list of saves for both campaigns.** The original has a folder of its own. A save names its campaign, so nothing is mixed up.
  - **The film of ripples is left out** (WATERFILM-1, open) rather than drawn over the land.
- **2026-12-27 · A tool that finds nothing has to say that it looked.** `soak-dialogs.mjs` had walked "every dialogue" several times and seen one page of each, in BG2:EE none. It counts the answers now and fails without any.
- **2026-12-27 · BG1:EE is in the picture check.** Eleven moments of it and of Dragonspear are drawn next to the 156 of BG2:EE. The prepared moments for them are in a list of their own (`packages/scenarios/src/bg1-recipes.js`), so the menus that offer moments of BG2:EE do not change. The first picture of Candlekeep already showed a fault (LOADPAUSE-1).
- **2026-12-27 · The way from Baldur's Gate into Siege of Dragonspear is played (owner request).** [Audit](archive/audits/audit-sod-2026-12-27.md). Four faults stood in it.
  - **`MoveToCampaign` moves the party** (CAMPAIGN-2), to where a new party of that campaign would begin. No script does it, and IESDP counts the starting area among the things that the action sets again.
  - **Chests may take** (TAKEITEMS-1). Upstream refuses them, but the data ask for it 15 times.
  - **The game's own action numbers come before GemRB's shared ones** (ACTIONID-1). The merge of `gemact.ids` is the port's own, so the clash was too.
  - **A film stops the game** (MOVIE-4), for every film of every game, as it does upstream. Films asked for together are shown one after the other.
  - `bootOnSaves` reads expansions as the page does, so tests in Node.js can use them.
- **2026-12-27 · Page, README and guide name both Baldur's Gate games (owner request).** They said BG2:EE alone. The claims go no further than what was tried: BG1:EE and Siege of Dragonspear are "playable, newer", Icewind Dale: Enhanced Edition opens to its menu and stays "early", and no campaign is said to be checked to its end.
- **2026-12-27 · Lists of scenes are split by game (owner request).** `gallery/scenes/` has a file for each game, which names the game's folder; the picture check has `scenes-bg2ee.js` and `scenes-bg1ee.js` over shared steps. A new game is a new file. The approved pictures and their records did not change. The gallery's command finds each game by itself, so `GRB_DEV_GAME` no longer chooses one for it; `GRB_GAMES` names another folder of games.
- **2026-12-27 · Thirteen pictures of BG1:EE and Siege of Dragonspear are in the gallery (owner request), and seven pictures of all three stand on the welcome screen.** They are the first pictures of a game outside `gallery/` and `tests/pictures/` (rule 2). They do not move by themselves. The scenery behind them is darker, since they stand where its castle is. Icewind Dale is left out until its windows are right. The messages in some pictures say "unpaused": the scene stops and starts the game to push a wrong load hint out of the box (LOADHINT-1).
- **2026-12-27 · Two approved pictures are drawn anew: `sod-clearing` and `bg1-friendly-arm-night`.** Raindrops and the step of a breath differ, nothing else, and the clearing comes out the same three times over. The likely cause is MOVIE-4 and the other changes of `80da8f480`, after which only the short set was drawn. A change of films or scripts needs the whole set `bg1`.
- **2026-12-27 · BG1:EE tells its own load hints (LOADHINT-1, owner request).** Its table names BG2's numbers. The hints are not guessed: each is the text of a row of BG2:EE's table, found by its words among this game's interface texts. The list is in the profile and not in `textRef`, which is only for numbers in the code. A table of a file is right for every other game, so only a profile with `hints` skips it. A chance pick starts anew each second, as upstream's does, so pages that open together tell the same hint. Three approved pictures of BG1:EE are drawn anew for it: a hint in the message box of `sod-clearing`, the knob of the scroll bar in the other two.
- **2026-12-27 · BG1:EE is played by script from Candlekeep through the Nashkel mines (owner request).** [Audit](archive/audits/audit-bgee-campaign-2026-12-27.md). Fourteen faults are fixed; the story could not go on past the ambush before.
  - **The player is a tool of the repository** (`tests/integration/src/player.js`). It presses keys and points like a person and calls no action itself, so it meets what a person meets: pages left open, people in the doorway, a key that does nothing.
  - **Faults of upstream are corrected for every game** where they do not depend on one: ways out with blocked ground (EXITNEAR-1), members in another area (ELSEWHERE-1), the starting place on the world map (WMAPHERE-1), the main hand first (MAINHAND-1). Only the first level's full die is in the profile of BG1:EE (FIRSTHP-1).
  - **Tables are read by the names of their rows** when they have names (XPROW-1), and a table's answer for a missing row is no value (ITEMDIAL-1).
  - **A browser without a refresh rate is told as 60 Hz** (LETTERKEYS-1): in the layer that plays SDL, not in the driver (rule 23).
  - Wounds at the start (NEWHP-1) and the pointer at rest (HOVER-STILL-1) were in BG2:EE as well.

## 2026-12-27 · IWD2 at 1366×768 and Full HD

Keep the existing game frame and the 2× letter atlas. Use the gathered frame as the minimum output of a pixel-art filter
and composite the detail at display resolution. Restore window, icon and shape hooks when the session closes.
See [filter sizing](../../packages/screen-filters/docs/how-it-works.md), [fonts](../../packages/engine-docs/mechanics/interface/fonts.md)
and the [CHU review](archive/audits/audit-iwd2-display-2026-12-27.md). The interaction probe measures spare label space
and records missing controls separately from exceptions.

## 2026-12-27 · IWD2 window resources

Keep the two exceptions to CHUImporter.cpp:305–309 and :347–350 in the [game profile](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md).
The [resource audit](archive/audits/audit-iwd2-window-content-2026-12-27.md) found a title drawn with button pictures and two missing animations.
Use the game's other heading font and default scroll bar frames while retaining supplied replacements and the original control rectangles.

## 2026-12-28 · Independent profiles and IWD:EE windows

At the owner's request the corrections moved to a dependency-free workspace,
[game-profiles](../../packages/game-profiles/src/index.js). Only the engine adapter looks up a game.
IWD:EE no longer inherits future BG2:EE edits. The [window audit](archive/audits/audit-iwdee-windows-2026-12-28.md)
led to [separate measurements](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md)
and [settings bindings](../../packages/engine-docs/mechanics/interface/options-window.md).

## 2026-12-28 · Check the first session in all three Enhanced Editions

The [picture runner](../../tests/pictures/README.md) selects one installation with
`--game`. The Easthaven recipe exercises the same save and reload path as the
Baldur's Gate scenes. That exposed missing small portraits (IWDPORT-1).
Use the [profile fallback](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md)
only when needed. The three auto-pause pictures use the shared
[first-run settings](../../packages/engine-docs/mechanics/interface/options-window.md)
so combat timing overrides cannot hide enabled switches. The four triggers are a
host preference. BG2:EE's UI.menu supplies no corresponding fallback mask.

The measurements also caught an undersized heading and a clipped BG1:EE
version label. Keep the title on its midline and put the campaign chooser
frame in the BG1:EE profile. The IWD2 combat test confirmed that the first-run
preferences must be explicit. Generic host callers retain their engine settings.

## 2026-12-29 · Test populated shops and thief actions

The [trade audit](archive/audits/audit-ee-trade-2026-12-29.md) uses the same
saved-party and StartStore actions as the BG scenes. Require the intended
window and exercise the action bar for thief abilities. The stock game
determines availability, prices and results. The [inventory](../../packages/engine-docs/mechanics/interface/records-and-names.md)
and [search](../../packages/engine-docs/mechanics/characters/thieving.md) pages describe
the IWD:EE profile corrections. The IWD shops checked have no stealing tab.
Keep picking pockets and shop theft separate.

## 2026-12-29 · Refresh the GemRB source reference after 0.9.6

Pin the [source index](port-files.md) to the bundled archive’s master commit
`874bf8d` (2026-12-28), one day after the 0.9.6 release. Keep the original
revision on vendored tables and historical audits. Updating the reference
does not establish parity with new upstream behavior.

## 2026-12-29 · Rebase the port and verification on 0.9.6

Regenerated the table packs from `874bf8d` and moved the EE doom-guard correction into the profile layer. Historical audits retain their original revision. The [rest](../../packages/engine-docs/mechanics/world/party-rest.md), [drawing](../../packages/engine-docs/mechanics/presentation/draw-order.md) and [input](../../packages/engine-docs/mechanics/runtime/sdl-compatibility.md) pages describe the behavior and retained platform differences. The old movement loop still calls UpdatePosCounter, removed upstream. Its citation remains explicitly historical.

## 2026-12-29 · Selective 0.9.6 behavior updates

The [source review](archive/audits/audit-oracle-lines-2026-12-29.md) compared the release notes with our previous development snapshot and local corrections. Adopt the [next-pixel probe](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md), [backoff handling](../../packages/engine-docs/mechanics/world/area-activation.md), [ambush links](../../packages/engine-docs/mechanics/world/worldmap.md) and [ARGB lights](../../packages/engine-docs/mechanics/magic/projectiles.md). Preserve independent link arrays, the round-light fix and isolation from projectile palettes. Keep the public palette helper for compatibility with callers of older releases. Neither light caller needs it.

The [picture check](../../tests/pictures/README.md) includes two BG2:EE strips for contact and projectile lighting. The new movement timing also changes positions in `cast-fireball` and the attack sequence in `fight-7`. After inspecting the differences, use `--staged-pictures` for a fresh comparison before committing reviewed artwork. The default continues to compare against HEAD.

## 2026-12-29 · Use ground depth for projectile masks (FLIGHTWALL-1)

The [Docks probe](archive/audits/audit-oracle-lines-2026-12-29.md) confirmed that GemRB's projected depth clips a flying sprite against scenery behind it. Keep the port's [ground-depth correction](../../packages/engine-docs/mechanics/presentation/map-rendering.md) under rule 25. The same BG2:EE picture now tests the correction at the original flight height.

## 2026-12-30 · Offer a slot-mask TV filter

Keep the MIT package independent of nativeshvc’s AGPL code. [CRT · Cathode](../../packages/screen-filters/docs/how-it-works.md#crt--cathode) approximates its spatial effects using the existing two-pass interface. GSR remains the default.

## 2026-12-30 · Limit mouse-wheel zoom (WHEELZOOM-1)

Match the wheel to the zoom menu’s endpoints at the owner’s request. Keep the general scale setter unchanged for scripts and saved games. See [interaction](../../packages/engine-docs/mechanics/interface/interaction.md).

## 2026-12-30 · Compare the release tags

The [release review](archive/audits/audit-release-delta-2026-12-30.md) found four small changes to adopt in
[scripting](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md),
[party reform](../../packages/engine-docs/mechanics/runtime/tick-loop.md) and
[spatial audio](../../packages/engine-docs/mechanics/presentation/audio.md).
Keep the stricter portrait bound and refresh the Docks picture for FLIGHTWALL-1.

## 2026-12-30 · Separate game identity from shared window files

The [profile review](archive/audits/audit-game-profiles-2026-12-30.md) found shared art, table and campaign
names across different games. Keep [edition data](../../packages/engine-docs/mechanics/runtime/per-game-corrections.md)
in the profiles, and let [game detection](../../packages/engine-docs/mechanics/runtime/game-profiles.md)
select the campaign and mounted animation tables. Keep the existing BG spell sorting and IWD2 dial.

## 2026-12-30 · Prove every zone draws, and gate the shared core

The [IWD:EE zone, core and UI audit](archive/audits/audit-iwdee-zones-generic-ui-2026-12-30.md) answered three
questions that had only ever been answered by parsing.

**A zone is not verified until it has drawn.** The 173 areas of IWD:EE parsed cleanly for rounds while nothing
had composited one of their floors. `@gemrb-js/zone-check` now asks the host's own question of any install —
does the ARE load, does the tilemap, is the floor a whole RGBA picture with something painted on it, and does a
zone without night art keep its day floor — with no game named anywhere in it. The engine's IWD:EE test calls it
rather than repeating it, and the command line (`npm run zones:audit`) answers for any game. Zones of a game are
worth only what has been drawn, so no later round claims a zone works from a parse.

**The gate now sees the core.** `check-games` used to watch only `GUIScripts/`, which is why `core/` and
`plugins/` could carry per-game literals that no gate could name: a sweep found zero `isBG2EE` calls there and
zero uses of the profile seam, which meant no correction could reach the core at all. The gate now covers all of
`packages/engine/src` for the edition checks, and refuses a game named in the code of `core/` or `plugins/`
outright, with a short list of the places where the name is data (the game-type table, the GAM format's
`extended` field, a data pack naming its own subject) and a count that can only fall.

**A picture that is right can still be useless.** The chapter screen covered the game's message window on
entering Kuldahar, and the released picture showed an empty wooden plaque over the area — correct to the byte,
useless to look at. The scene now skips the chapter with the same three steps BG2:EE uses for the Underdark
(`arrive`), and `npm run pictures:probe` replays a scene step by step and reports the windows, their texts and the
engine's lines at each one, so the step that put something in the way is named instead of guessed. The chapter
screen's own blank caption and body is [CHAPTERBODY-1](found-issues.md).

## 2026-12-30 · Read the game's clock and identity, never assume BG2's

Two of the three P2 findings from the [audit](archive/audits/audit-iwdee-zones-generic-ui-2026-12-30.md)
were the same mistake: a default that quietly stood in for the running game.

The boot already read the game's own `gametime.2da` (Interface.cpp:896–917), but an area animation
kept the struct it was built with (AreaAnimation.cpp:46–49) and the ARE importer built it with
nothing, so every animation fell back to the vendored BG2 table. `mapServices.timeStruct` now
carries the booted clock; a booted IWD:EE animation shares `game.time` by identity, which is the
only evidence that the seam is live rather than copied.

Game-type detection has to keep booting when an install names no game, so the fallback to `bg2` or
`bg2ee` stays — but it now says whether it read the type or guessed it, and a guess mounts
`unhardcoded/shared` alone. Mounting `override/<type>` and `unhardcoded/<type>` on a guess put
another game's tables above the install's own files, which is exactly the kind of quiet
substitution rule 15 exists to stop. All three Enhanced Editions read their type, so nothing
changed for a real install.

The third, `avatars.2da`, was not a defect: the boot has always passed
`UNHARDCODED_BY_TYPE[gameType]`. Worth recording, because an audit that finds a BG2:EE constant is
not yet an audit that found a live path — the same lesson as the store pages.

## 2026-12-30 · Prove a zone's scripts compile, not only that its floor drew

A zone that draws says the art resolves. It says nothing about the code behind it, and GemRB reads a
script lazily on first use (`GameScript::CacheScript`, `GameScript.cpp:1816–1857`), so a missing or
unreadable `.BCS` is silent until the moment the player triggers it — possibly never, in a test.

`@gemrb-js/zone-check` now asks that question too (`src/scripts.js`, `npm run zones:scripts`): for
each zone, every script name the ARE and its actors mention — the area's own script, every door,
region, container and info point, each actor's six ARE stub slots and five CRE slots — goes through
the game's own `ScriptRuntime`, the same call that fills the cache at run time. Nothing is
re-implemented and no game is named, so the answer is available for every install.

IWD:EE: 173 zones, 963 different scripts, 10,319 response blocks, **0 without a file**, and 21
mentions of six-byte placeholders the game ships on purpose. The pinning test accepts an empty
script only when the file is eight bytes or less, so a real script that mis-parses to no block fails.
BG1:EE and BG2:EE name their own resref in the ARE header and ship no such `.BCS` for most areas;
that is game data, recorded as a non-finding rather than chased as a defect.

Two shapes a sweep must never call a defect, both recorded in the [ledger](found-issues.md):
`ACF_MISSING_OBJECT`/`TF_MISSING_OBJECT` mean `[ANYONE]` (`GameScript.h:71`, `:83`), which every
IWD:EE trap script carries; and an empty placeholder script is a designer's decision, not a lost
file.

## 2026-12-30 · Read a game's chapter tables the way the game wrote them

Kuldahar's chapter screen drew an empty wooden plaque over the message window, and the row's first
explanation — that the area script named the table — was half right: `AR2100.BCS` _does_ issue
`TextScreen("chptxt1",1)`, but it is the action, not an area-script variable, and the value only
reaches `startTextScreen` through `Game::TextScreen` / `GetGameString(STR_TEXTSCREEN)`. Logging the
action's sender named it in one run, after the script sweep had already proven action 199 appears in
none of the zone-reachable slots.

With the table named, IWD:EE's own data answers the rest: `chptxt1.2da` is a single `DEFAULT` row
whose two columns are the caption strref (`16203`, "Chapter One") and the narration (`14453`), and
`chptxt1` is the table for chapter one — the chapter picks the table, not a row. Upstream's
`Row = Chapter` (`TextScreen.py:126`) reads row 2 of a one-row table and draws nothing, and its
caption control (`0x10000000`) is BG2's label, where IWD:EE's pages carry the plaque as a button
(control 4, 690×70 at 174,29, its own text empty).

Both are port deviations under rule 25, cited in `TextScreen.js` and on
[window-drawing.md](../../packages/engine-docs/mechanics/interface/window-drawing.md#the-chapter-screens-own-layout-iwdee-2026-12-30):
the `DEFAULT` row when the table has one, and control 4 when the caption label is absent. A table
without a `DEFAULT` row, and BG2's windows, keep upstream's path exactly. Pinned by
`gui-textscreen.test.js` and drawn as `iwdee-chapter-one`.

What remains is placement, not content: the narration lands at the right edge of the window instead
of the CHU's left column, which the [ledger](found-issues.md) records until the original's own
1366×768 page settles whether that is the anchor or the table.

## 2026-12-30 · A save's empty preview is upstream's, and now it says so

`DoSaveGame` writes one `PORTRT<i>.bmp` per PC and one preview BMP. The portraits are guarded by
`if (portrait)` (`SaveGameIterator.cpp:426–435`), but the preview is **not**: `outfile.Create(...)`
runs and then `im->PutImage(&outfile, std::move(preview))` returns before the header when there is no
sprite (`:444–447`, `BMPWriter/BMPWriter.cpp:17`). A save with no screenshot therefore leaves a
zero-byte `<GameName>.bmp` — and `IsSaveGame` _requires_ that file before it will list the slot
(`SaveGameIterator.cpp:236`), so removing it would hide the save from the load screen. A first attempt
at "write no picture it does not have" did exactly that and turned `r2136`'s "the slot is listed"
red; the create stays.

What the port adds is the log rule 12 asks for: a null sprite now says
`no sprite for <file>: an empty preview is written, as upstream's null PutImage leaves it`, a failed
create or `putImage` names its reason, and `packages/engine/test/save-preview-write.test.js` pins the
empty file, the slot it keeps listed, and that a real sprite's bytes reach the disk. This is also why
`npm run saves -- build <id>` writes `BALDUR.bmp` at 0 bytes: the debug-save builder has no video
driver, so `Actor.copyPortrait(true)` and the driver screenshot both answer null (r2136). The one
question left is what a _harness_ save contains, kept in the [ledger](found-issues.md).

## 2026-12-30 · IWD:EE's saves carry portraits again (IWDPORT-1)

The save/load window of the IWD:EE picture set drew six empty frames where BG2:EE's show the
party. Measured cause, not a layout fault: `DoSaveGame` writes `CopyPortrait(true)`, i.e. the
**small** portrait (`Actor.cpp:6518–6525`, `SaveGameIterator.cpp:431`), and IWD:EE ships none —
its `chitin.key` holds `HMF_L` (420 × 660) and `HMF_M` (169 × 266) for every portrait, never
`HMF_S`. Upstream therefore writes no `PORTRT<i>.bmp` for that game and the load window has nothing
to draw. The party bar already solves exactly this with the profile correction `IWDPORT-1`
(`PortraitWindow.py:374–375`, `partyPortrait`), so the save writer takes the same correction
through a boot seam (`savePortraitFallback`): with the profile's `IWDPORT-1` the writer falls back
to the large portrait, saved at its **true size** as upstream asks of whatever it writes
(`:437–440`); without the seam the result is upstream's, byte for byte — which `r2136` keeps pinned
for BG2:EE. The engine core learns nothing about IWD:EE (rule 15): it asks for a fallback and the
profile, in `boot.js`, decides whether there is one.

The empty preview file is a separate, faithful result and is documented in the entry above. `_M`
would make the slot smaller (169 × 266 ≈ 135 KB against 830 KB) and stays open with IWE-7's owner
decision. Pinned by `packages/engine/test/iwdee-save-portraits.test.js`; drawn as
`iwdee-save-game` / `iwdee-load-game`.

## 2026-12-30 · IWD:EE's load screen is authored from its own art (IWDEE-LOAD-1, GTRBPCAP-1)

The loading screen of IWD:EE was drawn on that game's **save/load list** art. Measured, not
guessed: IWD:EE's `chitin.key` carries no `GUILS.CHU` at all (it has `GUILOAD.CHU`, the save/load
list, and the EE engine paints its loading screen from `LOADBAR`/`LOADCNTR`/`LOADHINT` in `.menu`
code), and `GUISRSVB` — the MOS the BG1:EE window uses as the loading backdrop, because in BG1:EE
it _is_ one — is, in IWD:EE, the four-row save/load list. So `IWDEE-LOAD-1`'s borrow of BG1:EE's
window put the wrong screen behind the bar and asked for `GTRBPCAP`, an end cap only BG1:EE ships
(`GTRBPCAP-1`). Upstream has nothing to borrow either: `unhardcoded/iwdee/` holds only
`gametime.2da`, so GemRB's `LoadScreen.py` finds no pack for the game and paints no loading screen.

The port now authors the window (`unhardcoded/iwdee.js` → `guils.chu`, rules 11 and 25: the port
addition is marked and its reason is here) from art IWD:EE does ship — a black 1024×768 field, the
game's own `GTRBPBAR` (341 × 22) as the filling bar at 341,600, the hint label in `STONEBIG` at
192,700, and an empty `GUICTRL` slot as the picture control (`CHUImporter.cpp:84–86`), which the
profile's `staticLoadArt` leaves alone because IWD:EE ships no `GTRSK` load picture. The control
ids stay 0/1/4, so `loadScreenControls` is unchanged. IWD:EE's own `LOADBAR`/`LOADCNTR` are not
used: upstream's animated progressbar blits every knob at the screen origin
(`Progressbar.cpp:62`), so a CHU cannot place those pieces, and the game's `.menu` code that can is
outside a CHU engine.

A cap-less linear bar is legal data here but upstream would dereference the null cap
(`Progressbar.cpp:49`), so `Progressbar::DrawSelf` keeps its rule-12 warning and fires it **once per
control** instead of once per frame — the diagnostic stays, a loading screen no longer floods the
log (rule 21's bound on repeated logging). Pinned by
`packages/engine/test/iwdee-load-screen.test.js` (the window's shape, its three resource names, the
profile's control ids) and `packages/engine/test/gui-progressbar.test.js` (one line for three
draws).
