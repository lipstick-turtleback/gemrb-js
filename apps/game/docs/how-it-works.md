# How the page works

[`main.js`](../main.js) puts the parts together and then opens a game or waits on the welcome screen. [`@gemrb-js/host`](../../../packages/host/README.md) runs the game; the page adds what lies around it:

| Folder      | What is in it                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------- |
| `boot/`     | the choice of a game, its opening from the files to the first frame, and the way to a new page  |
| `chrome/`   | toolbar, status line, settings, zoom, volumes, filters, and the canvas with its finer pictures  |
| `saves/`    | saves in the browser's storage, and as files                                                    |
| `library/`  | the games of the player: what the browser remembers of each, and the list on the welcome screen |
| `pictures/` | the wizard that makes finer pictures ahead, and the viewer                                      |
| `warmup/`   | what is read before it is needed                                                                |
| `debug/`    | the debug tools: a drawer beside the picture, the counters over it, and the live log            |
| `styles/`   | the look of the page, a file for each part; `base.css` has the colors and controls all share    |
| `harness/`  | pages that show one thing each, for tests by eye                                                |
| `build/`    | bundles the page, for development and for a web host, and serves it on this computer            |

A page has one engine in its life (ONEENGINE-1): the end of a game, a loaded save and another game each go to a new page (`boot/session.js`).

# What the page does around the picture

The engine draws the game. The page reads some files before they are needed, and may lay a filter and grain over the finished picture. Nothing here is in GemRB.

## The welcome screen

Beside the words are three pictures of each game, of which the manifest gives eight to the browser’s install dialog (`apps/game/chrome/previews.js`), game by game. The browser scrolls the strip and snaps it to
a picture; the script adds the buttons, the count and the names of the games, which jump to their first picture. The picture in view also lies
blurred behind the whole screen and sets its colors (`#mood`). Nothing moves by itself. While a game opens, the castle of `dusk.svg` takes its place. The files in `apps/game/previews/` are small copies from the
[gallery](../../../gallery/README.md), 0.7 MB together, and a part of what works without a network connection. `manifest.webmanifest` names
the same ones as `screenshots`, for the browser's install dialog, and a test keeps the two lists the same. To choose others, change both lists
and run `npm run gallery:collage`.

## Several games

Everything the browser keeps of a game hangs on one name: the fingerprint (SHA-256) of its `chitin.key`, of which the page uses the first
16 digits. A folder and a copy of the same installation are therefore one game, wherever they lie.

| What           | Where                                            | How it belongs to a game                                                        |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------------------- |
| the game       | IndexedDB `grb-js`, one record a game            | `library/library.js`: its type, folder, copy or address, and when it was played |
| its copy       | `grb-cache/` in the browser's own file system    | the record names it; a copy no record names is offered as a game of its own     |
| its saves      | `grb-saves/<fingerprint>/` in that file system   | always apart; `save-shelf.js` lists, shows and deletes them without an engine   |
| finer pictures | IndexedDB `grb-twins-windows`, `grb-twins-icons` | games share equal pictures; each picture lists in `games` who has used it       |

- **One game runs in one window.** The address of a folder's game is `?play=<name>`, so a reload, a restart or a save in one window never
  opens the game of another. Two windows can run two games. Changing games replaces the page (`boot/session.js`).
- **The game is remembered before it starts** and its type is added once the engine knows it, so a game that fails is on the list too.
- **Deleting the pictures of one game** leaves those that another has used. Pictures from before 2027-01-02 belong to no game until one shows them.
- **Taking a game off the list** leaves its saves and pictures. Settings are the same for all games.

## The installed app

`apps/game/chrome/pwa.js`, `service-worker.js` and `manifest.webmanifest`.

- **Its bar.** Where the browser offers it (`window-controls-overlay`; in Chrome and Edge the player turns it on with the small arrow in the
  title bar), the page's bar is the title bar: it stands between the window's own buttons and moves the window.
- **One window.** Opening the app again brings its window to the front (`launch_handler`), so a game is not left behind in a second one.
- **Updates.** A new version is saved beside the old one and waits. **Update now** on the welcome screen starts it, but only if no other
  window or tab of the page is open: a game there would lose the files it still has to read. Otherwise it says so, and the update starts once
  all are closed.

## First opening

Port addition, host only (`apps/game/warmup/window-warmup.js`). The engine loads a window's art when the window
opens, as upstream does, and keeps it. In the browser the first opening waited for about 25 blocks of the game's
files and their decoding. After a game has started, the host asks the same loaders for the art of the seven windows
behind the keys, for the slot pictures and for the icons of what the party carries: one piece per idle moment, only when
the browser promises 6 ms, 150 ms apart. The names come from the CHU files and the slot table. A window opened before its
turn loads as ever. Safari has no idle callbacks and keeps the old way.

The longest frame on the first press, in ms (Apple M4, 1366×768 at double density):

| Window    | Before | After |
| --------- | ------ | ----- |
| Inventory | 206    | 56    |
| Record    | 147    | 55    |
| Journal   | 70     | 24    |
| Map       | 50     | 17    |
| Mage book | 36     | 11    |

## First blows

Port addition, host only (`apps/game/warmup/creature-warmup.js`, FIRSTBLOW-1). The engine reads a movement of a creature when it is
first shown, as upstream does (`CharAnimations.cpp:1015`). At the first blow of a fight that is one file for each fighter, and one
file held a frame for up to 31 ms. The host now asks for these files in idle moments, while the browser promises 6 ms for each:

- the party and the enemies within 1500 pixels, looked for again every second. With enemies about, also those who stand between
  them: soldiers, guards and allies. 24 creatures at most;
- with the weapons, shields and helmets they carry. `CharAnimations` names the files itself, and nothing in a creature changes.

Who dies drops the armor, so for deaths the body without it is read as well.

With the movements come the effects and sounds the same fighters are likely to need (`apps/game/warmup/fight-files.js`, FIRSTSPELL-1):

- the swings of their weapons, what their shots show, the four kinds of blows on their armor and its clanking, their cries, and
  their steps on the ground they stand on;
- for each spell they can still cast, and each one their scripts force: the casting voice and glow, the projectile with its trail,
  explosion and sounds, and the pictures and sounds its effects name (PlaySound, VisualSpellHit, PlayVisualEffect). A picture made
  of several (`VEF`, `2DA`) brings all of them;
- what somebody nearby would say (the text of the conversation, not its voices) and the art of the conversation window.

The order is by urgency: conversations, then readiness, steps and attacks, blows, the spells of those who act by themselves,
wounds and deaths, the party's spells, and standing about. What a piece leads to is done right after it.

The engine names all of them by its own rules; a listener stands in for the player, so nothing is heard. Pictures go to the
engine's store. Of sounds only the bytes are read ahead: the engine keeps 40 sounds, and these would push out others.
No die of the game is rolled either (READDICE-1): where the engine throws for one of two files, as for a turn of the head, both are read.

**Before the clock starts (FIGHTHOLD-1).** Enemies that see the party at once leave no idle moments. After a save opens or the party
enters an area, and only if enemies are near, the clock stands still while the same work is done, for 0.7 seconds at most.

**Files come in the background (READAHEAD-1).** Half of the work was waiting for bytes. The host now tells the engine which 48 files
it wants next, the engine finds where they lie, and the platform brings those bytes into its memory, several at once
([files](../../../docs/engine/platform-interface.md#filesystem-synchronous--gemrbs-read-path)). It is a hint alone: whatever has not come is read at first use, as before.

**Packed figures are unpacked in the background (UNPACKAHEAD-1).** Once the bytes of a `BAMC` file are here, a thread of the browser's own unpacks
them, and only then is the piece of work taken up. In Trademeet two pauses of 98 and 88 ms are gone.

Longest frame, and frames over 16 ms, in the first 6 seconds of play right after a save opens (one or two runs each; "again" is a second
visit, when the browser has its own copy of the archives):

| Place                 | Before           | Now               | Now, again  |
| --------------------- | ---------------- | ----------------- | ----------- |
| Saradush, 24 fighters | 64–94 ms, 13     | 26–39 ms, 6 to 10 | 23 ms, 1    |
| Red dragon, 4 seconds | 38–43 ms, 3 to 5 | 34 ms, 2          | 14 ms, none |

Not foreseen: potions, scrolls, summoned creatures, spells cast by effects, the voices of a conversation, the shops searched by scripts,
and the things a new game of Throne of Bhaal gives the party in its first moments.

## Film grain

A host switch, on at first (Settings › GUI tweaks; `?grain=0`; `apps/game/chrome/film-grain.js`; owner request 2026-12-24).
The browser lays a 256×256 tile of noise over the finished picture and moves it to another place thirty times a
second.

- Neither the engine nor the filters know of it, so it goes with every filter or none and takes no time from the
  frame loop. Blending it in the filter's last pass instead was tried (2026-12-25): 2 points less of the graphics
  card's time at 4K, which is within the measuring error, so it stays as it is.
- The blending is `overlay`: strongest in the middle tones, nothing on black and white. Letters stay clean and the
  picture keeps its brightness.
- One grain is one real pixel and shares some light with its neighbors. It strays from the middle gray by 9 of 255
  on average; 13 was a little too much (owner, 2026-12-24).

## Debug tools

A drawer with four tabs (`apps/game/debug/debug-drawer.js`; owner request 2026-12-26): **World** starts games, scenes and save files,
**Overlays** draws over the picture, **Lab** acts on the selected actor, a door or a store, and **Log** shows what the engine says.

- It stands beside the picture, which gets smaller, so portraits and the action bar stay in sight. Below 960 pixels of width it lies
  over the picture instead. A full screen shows one element alone, so the drawer moves into it and lies over the picture there too.
- **The log** (`log-view.js`) keeps the last 300 lines on the page and takes new ones five times a second at most. A closed one does nothing, and
  is written anew from the logger's own memory when it opens. Its level and search only sift;
  [which lines there are](../../../packages/engine-docs/mechanics/runtime/logging.md) is chosen below, under "What is logged".

Pinned by `apps/game/debug/log-view.test.js` and `apps/game/chrome/page-chrome.test.js`.

## Filters

GemRB has no post-processing. This is a layer of the page over the ported presentation (AGENTS.md rule 13): the engine composites its
frame through the SDL proxy exactly as upstream does, and a filter of
[`@gemrb-js/screen-filters`](../../../packages/screen-filters/README.md) then reads the canvas and draws over it. The engine never sees
it. Both SDL renderers keep `preserveDrawingBuffer: true`, or there would be nothing to read.
[How the filters work](../../../packages/screen-filters/docs/how-it-works.md) is in their package. The page adds:

- **A filter of its own**, CRT · Aperture (`apps/game/chrome/filters`). Its shader is under the GPL, so it cannot be in the package.
- **The game's pixels.** With one of the three finer switches on, each game pixel is a block of four. The page tells the filters
  (`density`), so those for pixel art work on 1366×768. A zoomed world has no such blocks and shows as before.
- **Which pictures are new** (`presented`): one that is shown already is not filtered again, which on a 120 Hz screen is every second one.
- **The choice.** The game starts with Snapdragon GSR. A saved choice, **Off** included, comes first, and `?shader=` in the address before
  that. Only a choice in the menu is stored; that of a filter that is no longer there falls back to GSR. The frame is rarely shown at a
  whole-number scale, and without a filter letters then get strokes of uneven width. Below the menu stands what the chosen one does (`about`).
- **Every screen.** The splash, intro, start menu, character generation and loading screens are filtered as well as the world. The world's loop
  also calls `render()` right after `SwapBuffers`.

Pinned by `apps/game/chrome/page-chrome.test.js`, `controls.test.js` beside it, and the tests of the package.

**Why not render the world at 2× or 4× and downsample.** The art is 1:1 bitmaps (TIS/BAM/MOS) composited on a fixed 1366×768 frame
(Video.cpp:54–69). Supersampling would repeat each source pixel, and downsampling gives back the same image, so there is nothing to gain.
Changing the frame size is engine presentation (rule 13). Text is the exception, because its letters are outlines: see the
[retina plan](../../../docs/engine/plans/retina-plan.md).

**Performance.** At 1024×768 the world frame is neither GPU- nor submission-bound: about 2.7 ms of
JS per frame, about 340 draws, and no GPU sync points. The SDL proxy's WebGL2 backend follows SDL's GLES2
renderer: one interleaved vertex upload per flush from an 8-buffer ring, GL state sent only when it
changes, and no per-copy allocations in `SDL_RenderCopyEx` (r2181). Fog cells, raw geometry, visibility
rays and palette copies no longer allocate per cell, vertex or sample (r2190), and a `Palette` is one
1024-byte r g b a block as upstream's `std::array<Color, 256>` is, so a palette copy is one block copy (r2186).
A drawing with another palette (`Video::BlitGameSpriteWithPalette`, `Video.cpp:204–215`) copies none: it borrows that palette for one blit (`Sprite2D.borrowPalette`, PALBORROW-1).
The blit path keeps upstream's stack values as reused driver-owned rects (r2187). A frozen world frame
allocates about 0.39 MB, down from 3.0 MB, and live churn fell from about 100 to 36 MB/s; the p95 frame time
did not change. Measurements are in the
[render performance audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-render-perf-2026-12-19.md).
