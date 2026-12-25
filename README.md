<h1 align="center">GemRB.js</h1>

<p align="center"><strong>The golden age of RPGs, kept playable.</strong><br>
Play Baldur’s Gate II: Enhanced Edition online in your browser or offline as an installed web app, using the game files you already own.</p>

<p align="center">
<a href="https://gemrb-js.vercel.app/"><strong>Play in your browser</strong></a> ·
<a href="#install-for-offline-play"><strong>Install for offline play</strong></a> ·
<a href="_engine_gallery_/README.md">Gallery</a> ·
<a href="#what-works-today">What works today</a> ·
<a href="docs/engine/mechanics/index.md">How the games work</a> ·
<a href="CONTRIBUTING.md">Contribute</a>
</p>

![Five places from Baldur's Gate II: Enhanced Edition running in GemRB.js: a market by day, the docks at night, a red dragon, a siege and the Tree of Life](docs/media/gallery-places.webp)

Baldur's Gate II came out in 2000. Its world still holds up: painted maps, hundreds of voices, thousands of hand-written scripts. The programs that run it do not last as long as the files do. GemRB.js is a free, portable engine for those files, written in plain JavaScript and modelled on [GemRB](https://gemrb.org).

- **Nothing is converted.** Maps, art, sound, dialogue and scripts are read as they shipped.
- **Buy once, keep playing.** Moving from Windows to macOS or from an Intel processor to an ARM chip? Bring your game files to a computer with a supported browser. You can reuse the same copy without buying another edition or hunting down a native build for each operating system and processor.
- **You control folder access.** There’s no native installer to run. GemRB.js requests [read-only access](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker#mode) to the folder you choose. It leaves the original files untouched and keeps saves in your browser.
- **Better on today's screens.** Text at twice the detail, smooth outlines, AMD FSR 1.0 sharpening, and a picture that fills a 4K display.
- **Open to the bottom.** Rules are traced to their source, explained in [plain documents](docs/engine/mechanics/index.md) and pinned by tests.

> **Developer preview.** The target is Baldur's Gate II: Enhanced Edition. Expect gaps, and keep separate copies of saves you care about. The games are not included.

## The same files, then and now

![The same moments twice: the plain look of 2000 at 1024×768, and everything switched on at 4K](docs/media/gallery-then-and-now.webp)

_Left: the plain look of 2000, drawn at 1024×768 with foot circles and no filter, then enlarged to the same size. Right: drawn for a 4K screen with everything switched on: **Sharp text and lines**, **Finer creatures**, **Soft edges**, **Creature glow**, **Creature outline** and **FSR**. This engine draws both sides from the same files._

### Smooth lines and outlines, and a light around friend and foe

- **Sharp text and lines** draws four real pixels for each pixel of the game. Letters, foot circles, target marks and the outlines of doors, chests and items are drawn anew at that size, so they get truly sharper.
- **Soft edges** follows the outline of people and monsters between the pixels, so a staircase becomes a slope.
- **Finer windows** redraws the frames, buttons, icons and portraits of every window at twice the size with another small network: once, when a window is first opened. The original art shows until that is done, about a third of a second.
- **Finer creatures** redraws each of their frames at twice the size with the same network: once, when the frame is first shown, and then from memory. Faces, armour and robes get clean shapes, spears stay whole, and the dark fringe around figures goes away.
- **FSR** (AMD FSR 1.0) enlarges the artwork to your screen and sharpens it. Sharp letters and lines go on top, untouched by it. A small neural network trained on 3D graphics, Snapdragon GSR, 5xBRZ and two CRT screens are there too.
- **Creature glow** puts a soft light around the living: green for friends, grey for neutrals, red for enemies. It fades out over six pixels, and walls hide it. It is off at first and shows while you hold **Tab**, together with the outlines of doors and chests. The **Foot circles** are off at first too.
- **Creature outline** draws a thin dark line around each figure, soft on both sides, that hides the seam between the figure and the ground. The figure in the inventory has it too.
- **Film grain** lays fine moving noise over the picture.

On your first visit, GemRB.js uses **Snapdragon GSR** with **Sharp text and lines**, **Finer windows**, **Creature outline** and **Film grain** enabled. Change the filter under **Settings → Filter**. Changes take effect during play, and GemRB.js remembers your choice. Look under **GUI tweaks** for outlines, glow, soft edges, foot circles and film grain.

## Fights, talk and everything between

![A siege, a talk with a red dragon, a character record, an inventory, an area map and a journal](docs/media/gallery-windows.webp)

The [engine gallery](_engine_gallery_/README.md) shows GemRB.js running the original game. One command retakes these pictures as the engine improves. To see it move, with sound, open the [gameplay videos](_gameplay_videos_/README.md).

## Play it

### Play online in your browser

1. Open **[gemrb-js.vercel.app](https://gemrb-js.vercel.app/)** in desktop Chrome or Edge.
2. Click **Choose game folder** and select the installation directory containing `chitin.key`. Grant read access when prompted. If the browser refuses the folder, [copy the game elsewhere first](docs/playing.md#the-browser-refuses-the-folder).
3. Follow the game’s own menus. In BG2, choose **Single Player** to begin or load a campaign.

The site delivers the engine. Your computer runs the game locally, without an account or an upload.

### Install for offline play

1. While online, open [GemRB.js](https://gemrb-js.vercel.app/) in a regular desktop Chrome or Edge window and click **Install app**. Confirm the browser prompt or follow the instructions shown. Private browsing can block installation.
2. Wait for **Ready offline** on the welcome screen. The browser has now saved the engine and launcher.
3. Open **GemRB.js** from your apps, even without an internet connection. Choose your local game folder or select **Play the browser copy** if you made one. The browser copy leaves out movies and music.

![GemRB.js installed on macOS, showing Ready offline and buttons to continue Baldur’s Gate II or choose a game folder](docs/media/gemrb-installed-pwa.webp)

_The installed progressive web app (PWA) on macOS. Look for **Ready offline** next to **Settings**._

The app shares saves with the browser tab on the same site and browser profile. [Back up your saves](docs/playing.md#keep-a-save) before clearing site data or uninstalling.

Use **Settings** for zoom, filters and sound. **Game → Open another folder** switches installations. **Load** opens the save list for the current game. See the [player guide](docs/playing.md) for saves, folder permissions and troubleshooting.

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
npm run inspect -- packages/engine/test/fixtures/gemrb-demo
npm run test:public
```

Look for `Resource pipeline OK.` after the resource counts. Warnings about missing optional directories are expected for this fixture. It contains enough data to exercise the readers, not a playable campaign. The public tests cover the browser host, platform adapters, SDL layer and selected engine behavior without a commercial installation.

## What works today

Work is on Baldur’s Gate II: Enhanced Edition alone until it is complete. The other Enhanced Editions wait for that.

Play it in desktop Chrome or Edge. Phones and tablets are part of the goal but have not been tested.

| Installation                          | What to expect                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Baldur’s Gate II: Enhanced Edition    | Primary development target. Explore the opening dungeon, fight, cast spells, trade and test save and restore.                   |
| Baldur’s Gate: Enhanced Edition       | Experimental. See the [tested areas and expansion notes](docs/engine/verification/test-zones.md#baldurs-gate-enhanced-edition). |
| Icewind Dale: Enhanced Edition        | Experimental. See the [area and interface checks](docs/engine/verification/test-zones.md#icewind-dale-enhanced-edition).        |
| Planescape: Torment: Enhanced Edition | Experimental startup support. Review [open issues](docs/engine/found-issues.md) before testing.                                 |
| Classic editions                      | Selected releases and the classic BG2 demo serve as compatibility references. Coverage varies by game.                          |

A successful boot does not establish that a campaign can be finished. The [generated port report](docs/engine/port-status.md) tracks implementation coverage. The [issue ledger](docs/engine/found-issues.md) records known discrepancies.

## Why this exists — preservation

A game installation holds years of creative work in formats that outlast the executable that reads them. Operating systems change, stores close, and a game that will not start is a game that is lost. GemRB.js keeps those files usable and writes down how they work, so that the knowledge survives as well as the game.

You can follow any rule from a file on disk to the code and to a test that shows the outcome. Start with the [resource archives](docs/engine/mechanics/resources/resource-archives.md), then see how a [spell is resolved](docs/engine/mechanics/magic/spellcasting.md) or how an [attack hits](docs/engine/mechanics/combat/attack-resolution.md). The [documentation guide](docs/README.md) links the rest.

## Development

The runtime uses plain ES modules. [The engine](packages/engine) owns game state and drawing. The [SDL layer](packages/sdl) and [browser](packages/platform-web) and [Node.js](packages/platform-node) adapters provide platform services. The [browser host](apps/game) and [CLI](apps/cli) use the same core.

- Run `npm run build:web` to bundle the browser host.
- Read [Contributing](CONTRIBUTING.md) for test requirements, reference setup and bug reports.
- Explore [diagnostic tools](docs/playing.md#developer-tools) or the [engineering guide](docs/engine/README.md).

## Test data locations

Keep game installations outside the checkout or under the ignored `_blobs_/` directory. Only the developer suites expect specific paths. See [test data and verification](CONTRIBUTING.md#test-data-and-verification) for the directory names and optional demo setup.

## Upstream GemRB — our oracle, and our thanks

GemRB.js is an independent JavaScript port of [GemRB](https://gemrb.org). Its contributors established the behavior this project follows. We also thank the [IESDP](https://gibberlings3.github.io/iesdp/) authors and the Near Infinity and WeiDU communities for documenting the formats. See [reference sources](docs/engine/reference-sources.md) for attribution and how we resolve differences.

The project is licensed under [GPL-2.0-or-later](LICENSE). The [bundled GemRB source snapshot](_refs_/gemrb-master.zip) is pinned to [cf82209](https://github.com/gemrb/gemrb/commit/cf82209b9b668ffb3ff888dc64080214044cc304). The archive includes upstream notices and licenses. GemRB configuration tables and demo fixtures come from that project. The optional post-processing shaders in `apps/game/shaders/` are vendored from [libretro glsl-shaders](https://github.com/libretro/glsl-shaders) with their own headers kept (MIT, BSD, public domain, GPL). Two come from elsewhere: the networks from [Anime4K](https://github.com/bloc97/Anime4K) (MIT, bloc97) and [Snapdragon GSR](https://github.com/SnapdragonStudios/snapdragon-gsr) (BSD-3-Clause, Qualcomm Innovation Center). Game names, artwork and the content shown in gameplay screenshots belong to their respective owners.
