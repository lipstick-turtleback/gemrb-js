<h1 align="center">GemRB.js</h1>

<p align="center"><strong>The golden age of RPGs, kept playable.</strong><br>
Play Baldur’s Gate, Baldur’s Gate II and both Icewind Dales online in your browser or offline as an installed web app, using the game files you already own.</p>

<p align="center">
<a href="https://gemrb-js.vercel.app/"><strong>Play in your browser</strong></a> ·
<a href="#install-for-offline-play"><strong>Install for offline play</strong></a> ·
<a href="gallery/README.md">Gallery</a> ·
<a href="#what-works-today">What works today</a> ·
<a href="packages/engine-docs/README.md">How the games work</a> ·
<a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center"><img src="gallery/installed-app/main-menu.webp" width="800" alt="GemRB.js on macOS with the main menu of Baldur's Gate II: Shadows of Amn, Throne of Bhaal and The Black Pits II"></p>

Baldur's Gate came out in 1998, and Icewind Dale and the sequels of both by 2002. Their worlds still hold up: painted maps, hundreds of voices, thousands of hand-written scripts. The programs that run them do not last as long as the files do. GemRB.js is a free, portable engine for those files, written in plain JavaScript and modelled on [GemRB](https://gemrb.org).

- **Nothing is converted.** Maps, art, sound, dialogue and scripts are read as they shipped.
- **Buy once, keep playing.** Moving from Windows to macOS or from an Intel processor to an ARM chip? Bring your game files to a computer with a supported browser. You can reuse the same copy without buying another edition or hunting down a native build for each operating system and processor.
- **You control folder access.** There’s no native installer to run. GemRB.js requests [read-only access](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker#mode) to the folder you choose. It leaves the original files untouched and keeps saves in your browser.
- **Better on today's screens.** Letters at twice the detail, art redrawn at twice the size by a neural network, dark outlines, and a picture that fills a 4K display.
- **Open to the bottom.** Rules are traced to their source, explained in [plain documents](packages/engine-docs/mechanics/index.md) and pinned by tests.

> **Developer preview.** Baldur's Gate II: Enhanced Edition is the furthest along. Baldur's Gate: Enhanced Edition with Siege of Dragonspear, Icewind Dale: Enhanced Edition and the original Icewind Dale II can be played too, and are newer. No campaign has been checked from start to end. Expect gaps, and keep separate copies of saves you care about. The games are not included.

## Better on today's screens

All of this is on when you first play, and every part has its own switch in **Settings**, some of them under **GUI tweaks**. Changes take effect at once, and GemRB.js remembers them. The coloured **Foot circles** of the original are there too, off at first.

- **Finer windows, icons and paperdolls** redraws windows, portraits, items, spells and the figure in the inventory at twice the size with [Anime4K](https://github.com/bloc97/Anime4K), a neural network made for drawn art. Each picture is made once on your graphics card and kept in the browser. The original shows until it is ready.
- **Prepare finer pictures first**, on the title page, makes the windows, buttons, icons and the weapons on your figure ahead in about a minute, so a slower computer has less to do while you play. Super quality draws icons and equipment with a larger network, [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN), in about three minutes.
- **Sharp text and lines** draws letters, circles and the outlines of doors and chests at twice the detail.
- **Outlines** puts a thin dark line around people and monsters, so that they stand out from the ground. Paperdolls and icons always have one.
- **Snapdragon GSR** fits the picture to your screen and sharpens it. AMD FSR 1.0, 5xBRZ, a small neural network and two CRT screens are there too, under **Filter**.
- **Film grain** lays fine moving noise over the picture.

Hold **Tab** for a soft light around the living: green for friends, grey for neutrals, red for enemies. Doors and chests show with it.

## Fights, talk and everything between

<table>
<tr>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/saradush-meteor-swarm.webp"><img src="gallery/pictures/bg2ee/saradush-meteor-swarm.webp" alt="A Meteor Swarm falls on the siege of Saradush"></a><br><sub>Meteors fall on Saradush</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/firkraag-the-red-dragon.webp"><img src="gallery/pictures/bg2ee/firkraag-the-red-dragon.webp" alt="The red dragon Firkraag greets the party, with three answers to choose from"></a><br><sub>A talk with a dragon</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/character-record.webp"><img src="gallery/pictures/bg2ee/character-record.webp" alt="The character record of the dwarf Brogan, a fighter"></a><br><sub>Character record</sub></td>
</tr>
<tr>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/inventory.webp"><img src="gallery/pictures/bg2ee/inventory.webp" alt="The inventory of a fighter, with a loaded pack"></a><br><sub>Inventory</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/area-map.webp"><img src="gallery/pictures/bg2ee/area-map.webp" alt="The area map of Waukeen's Promenade with its notes"></a><br><sub>Area map</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/bg2ee/journal.webp"><img src="gallery/pictures/bg2ee/journal.webp" alt="The journal with the quests of chapter 3"></a><br><sub>Journal</sub></td>
</tr>
<tr>
<td align="center" width="33%"><a href="gallery/pictures/iwdee/glacier.webp"><img src="gallery/pictures/iwdee/glacier.webp" alt="A remorhaz waits for the party in the blue caves of a glacier"></a><br><sub>Icewind Dale: inside the glacier</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/iwdee/crystal-tower.webp"><img src="gallery/pictures/iwdee/crystal-tower.webp" alt="The party under a tower of blue crystal"></a><br><sub>Icewind Dale: the crystal tower</sub></td>
<td align="center" width="33%"><a href="gallery/pictures/iwd2/white-dragons.webp"><img src="gallery/pictures/iwd2/white-dragons.webp" alt="The party walks into a cave of dragons"></a><br><sub>Icewind Dale II: a cave of dragons</sub></td>
</tr>
</table>

The [engine gallery](gallery/README.md) shows GemRB.js running the original games: both Baldur's Gates, [Siege of Dragonspear](gallery/README.md#siege-of-dragonspear), [Icewind Dale](gallery/README.md#icewind-dale) and [Icewind Dale II](gallery/README.md#icewind-dale-ii). The pictures use the settings of a first visit, except where one setting is compared, and one command retakes them as the engine improves. To see it move, with sound, open the [gameplay videos](gallery/videos/README.md).

### In the installed app

<table>
<tr>
<td align="center" width="33%"><a href="gallery/installed-app/main-menu.webp"><img src="gallery/installed-app/main-menu.webp" alt="The main menu of Baldur's Gate II: Shadows of Amn, Throne of Bhaal and The Black Pits II"></a><br><sub>The main menu</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/rolling-abilities.webp"><img src="gallery/installed-app/rolling-abilities.webp" alt="Character generation: six abilities with a total roll of 85"></a><br><sub>Rolling abilities</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/new-hero.webp"><img src="gallery/installed-app/new-hero.webp" alt="Character generation: the finished fighter Arissa with her portrait"></a><br><sub>A new hero</sub></td>
</tr>
<tr>
<td align="center" width="33%"><a href="gallery/installed-app/imoen-wakes-you.webp"><img src="gallery/installed-app/imoen-wakes-you.webp" alt="Imoen talks to the hero in the dungeon, with three answers to choose from"></a><br><sub>Imoen wakes you</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/trap-found.webp"><img src="gallery/installed-app/trap-found.webp" alt="The game paused in grey: a trap in red, doors and containers in colour"></a><br><sub>A trap is found</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/magic-dagger.webp"><img src="gallery/installed-app/magic-dagger.webp" alt="The description of a Dagger +1 on parchment"></a><br><sub>A magic dagger</sub></td>
</tr>
<tr>
<td align="center" width="33%"><a href="gallery/installed-app/minsc-in-his-cage.webp"><img src="gallery/installed-app/minsc-in-his-cage.webp" alt="Minsc asks for help from his cage"></a><br><sub>Minsc in his cage</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/inventory.webp"><img src="gallery/installed-app/inventory.webp" alt="The inventory of a party of four, with a note that explains the damage of a katana"></a><br><sub>Dressed for battle</sub></td>
<td align="center" width="33%"><a href="gallery/installed-app/mephit-fight.webp"><img src="gallery/installed-app/mephit-fight.webp" alt="The party fights mephits around a glowing machine"></a><br><sub>Mephits attack</sub></td>
</tr>
</table>

_The opening of Baldur's Gate II: Enhanced Edition, played in the [installed app](#install-for-offline-play) on macOS. Click a picture to see it in full size._

## Play it

### Play online in your browser

1. Open **[gemrb-js.vercel.app](https://gemrb-js.vercel.app/)** in desktop Chrome or Edge.
2. Click **Choose game folder** and select the installation directory containing `chitin.key`. Grant read access when prompted. If the browser refuses the folder, [copy the game elsewhere first](docs/playing.md#the-browser-refuses-the-folder).
3. Follow the game’s own menus to begin or load a campaign. With Siege of Dragonspear installed, the main menu of Baldur’s Gate has a button for it.

The site delivers the engine. Your computer runs the game locally, without an account or an upload.

### Install for offline play

1. While online, open [GemRB.js](https://gemrb-js.vercel.app/) in a regular desktop Chrome or Edge window and click **Install app**. Confirm the browser prompt or follow the instructions shown. Private browsing can block installation.
2. Wait for **Ready offline** on the welcome screen. The browser has now saved the engine and launcher.
3. Open **GemRB.js** from your apps, even without an internet connection. Choose your local game folder, or a game from your list. The browser copy leaves out movies and music.

<table>
<tr>
<td align="center" width="37%"><a href="apps/game/docs/installed.webp"><img src="apps/game/docs/installed.webp" alt="GemRB.js installed on macOS, showing Ready offline, a button to choose a game folder, a button to prepare finer pictures first, and a picture of a red dragon in an ice storm"></a><br><sub>The welcome screen</sub></td>
<td align="center" width="63%"><a href="apps/game/docs/preparing-pictures.webp"><img src="apps/game/docs/preparing-pictures.webp" alt="Finer pictures being prepared: a shield, half original and half finer, beside the progress of windows, icons and equipment"></a><br><sub>Prepare finer pictures first</sub></td>
</tr>
</table>

_The installed progressive web app (PWA) on macOS. Look for **Ready offline** at the top right, next to the button for **Settings**. On the right, **Prepare finer pictures first** at work: half of the shield is the original, half the finer picture._

The app shares saves with the browser tab on the same site and browser profile. [Back up your saves](docs/playing.md#keep-a-save) before clearing site data or uninstalling.

Use **Settings** for zoom, filters and sound. The welcome screen and the **Game** menu list the games you have opened, so you can change between them. **Load** opens the save list for the current game. See the [player guide](docs/playing.md) for saves, folder permissions and troubleshooting.

### Run it yourself

Use **Node.js 26** with npm. Run these commands from the repository root in a POSIX shell (on Windows, use WSL), then open [the local launcher](http://127.0.0.1:8080/).

```sh
npm ci
npm run dev
```

For the installable version, run `npm run preview` and open [the local app](http://127.0.0.1:4173/). The development server keeps live reload and skips offline caching.

`npm run build:site` produces the static site in `dist/site`. Serve that directory over HTTPS without rewriting the files. [`vercel.json`](vercel.json) includes the Vercel build settings.

### Try it without a game

After `npm ci`, inspect the small GemRB demo fixture included with the tests.

```sh
npm run inspect -- packages/formats/test/fixtures/gemrb-demo
npm run test:public
```

Look for `Resource pipeline OK.` after the resource counts. Warnings about missing optional directories are expected for this fixture. It contains enough data to exercise the readers, not a playable campaign. The public tests cover the browser host, platform adapters, SDL layer and selected engine behavior without a commercial installation.

## What works today

Four games can be played: both Baldur’s Gates and Icewind Dale in their Enhanced Editions, and the original Icewind Dale II. What is special to one game is kept [apart from the shared engine](packages/engine-docs/mechanics/runtime/per-game-corrections.md), so that one game does not break another.

Play it in desktop Chrome or Edge. Phones and tablets are part of the goal but have not been tested.

| Installation                          | State            | What to expect                                                                                                                                                                                                            |
| ------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baldur’s Gate II: Enhanced Edition    | Furthest along   | Shadows of Amn, Throne of Bhaal and the Black Pits II start from the menu. Explore, fight, cast, trade, talk, rest, save and load.                                                                                        |
| Baldur’s Gate: Enhanced Edition       | Playable, newer  | The same, with its own windows corrected. A machine has walked and fought in all 520 areas and gone through every dialogue. See the [tested areas](docs/engine/verification/test-zones.md#baldurs-gate-enhanced-edition). |
| Siege of Dragonspear                  | Playable, newer  | Read from the expansion’s own archive. Start it from the menu, or go on into it after the end of Baldur’s Gate.                                                                                                           |
| Icewind Dale: Enhanced Edition        | Playable, newer  | The campaign and Heart of Winter start from the menu, with a party of six. Its own windows are corrected. Played by a machine from Easthaven to the Vale of Shadows, and every area was visited.                          |
| Icewind Dale II                       | Playable, newest | The original game of 2002, with its own rules and windows. Make a party or take a ready one, and begin at the docks of Targos. A party has been in every area. One player only.                                           |
| Planescape: Torment: Enhanced Edition | Early            | Startup only. Review the [open issues](docs/engine/found-issues.md) before testing.                                                                                                                                       |
| Classic editions                      | For comparison   | Selected releases and the classic BG2 demo serve as compatibility references. Coverage varies by game.                                                                                                                    |

A successful boot does not establish that a campaign can be finished. The [generated port report](docs/engine/port-status.md) tracks implementation coverage. Where GemRB itself is wrong or stops short, the port follows the game: [more than 300 tested differences](docs/engine/beyond-gemrb.md) are listed. The [issue ledger](docs/engine/found-issues.md) records known discrepancies.

## Why this exists — preservation

A game installation holds years of creative work in formats that outlast the executable that reads them. Operating systems change, stores close, and a game that will not start is a game that is lost. GemRB.js keeps those files usable and writes down how they work, so that the knowledge survives as well as the game.

You can follow any rule from a file on disk to the code and to a test that shows the outcome. Start with the [resource archives](packages/engine-docs/mechanics/resources/resource-archives.md), then see how a [spell is resolved](packages/engine-docs/mechanics/magic/spellcasting.md) or how an [attack hits](packages/engine-docs/mechanics/combat/attack-resolution.md). The [documentation guide](docs/README.md) links the rest.

## Development

The runtime uses plain ES modules. [The engine](packages/engine/README.md) owns game state and drawing. [The readers of game files](packages/formats/README.md) work without it. The [SDL layer](packages/sdl) and [browser](packages/platform-web/README.md) and [Node.js](packages/platform-node/README.md) adapters provide platform services. The [browser host](apps/game) and [CLI](apps/cli) use the same core.

- Run `npm run build:web` to bundle the browser host.
- Read [Contributing](CONTRIBUTING.md) for test requirements, reference setup and bug reports.
- Explore [diagnostic tools](docs/playing.md#developer-tools) or the [engineering guide](docs/engine/README.md).

## Test data locations

Keep game installations outside the checkout or under the ignored `_blobs_/` directory. Only the developer suites expect specific paths. See [test data and verification](CONTRIBUTING.md#test-data-and-verification) for the directory names and optional demo setup.

## Upstream GemRB — our oracle, and our thanks

GemRB.js is an independent JavaScript port of [GemRB](https://gemrb.org). Its contributors established the behavior this project follows. We also thank the [IESDP](https://gibberlings3.github.io/iesdp/) authors and the Near Infinity and WeiDU communities for documenting the formats. See [reference sources](packages/engine-docs/reference-sources.md) for attribution and how we resolve differences.

The project is licensed under [GPL-2.0-or-later](LICENSE), except packages with a license of their own: [`screen-filters`](packages/screen-filters/README.md), [`upscalers`](packages/upscalers/README.md) and [`shadow-finder`](packages/shadow-finder/README.md) are under the MIT license, [`sdl`](packages/sdl/README.md) is under the zlib license. The [bundled GemRB source snapshot](_refs_/gemrb-master.zip) includes GemRB 0.9.6 (released 2026-12-27) and is pinned to the 2026-12-28 master commit [874bf8d](https://github.com/gemrb/gemrb/commit/874bf8de63c31a2ef9459548857f9b638f417774). The archive includes upstream notices and licenses. GemRB configuration tables and demo fixtures come from that project. The optional post-processing shaders in `packages/screen-filters/src/glsl` and `apps/game/filters` are vendored from [libretro glsl-shaders](https://github.com/libretro/glsl-shaders) with their own headers kept (MIT, BSD, public domain, GPL). Three things come from elsewhere: the network of [Anime4K](https://github.com/bloc97/Anime4K) (MIT, bloc97), the numbers of the network `realesr-general-x4v3` in `packages/upscalers/networks/` from [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause, Xintao Wang), and [Snapdragon GSR](https://github.com/SnapdragonStudios/snapdragon-gsr) (BSD-3-Clause, Qualcomm Innovation Center). Game names, artwork and the content shown in gameplay screenshots belong to their respective owners.
