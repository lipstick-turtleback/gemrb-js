# GemRB.js

**An open-source JavaScript runtime for Infinity Engine games.** Open a local installation in your browser and run the game from its original maps, scripts, artwork and dialogue. The same engine runs under Node.js for testing and resource inspection.

[Run locally](#usage) · [Game compatibility](#game-compatibility) · [Engine reference](docs/engine/mechanics/index.md) · [Contribute](CONTRIBUTING.md) · [GPL-2.0-or-later](LICENSE)

**Developer preview.** Baldur’s Gate II: Enhanced Edition is the primary target. Expect gaps in gameplay and interface behavior. Keep independent backups of saves you care about. Commercial games are not included.

![Baldur’s Gate II: Enhanced Edition running in GemRB.js, with the party in combat and the message window open](docs/media/screenshots/bg2ee-combat-loot.webp)

_The browser host running an original BG2:EE installation. The engine draws the game world, interface and combat log._

## Usage

Use **Node.js 26** with npm and a desktop Chromium browser such as Chrome or Edge. Run these commands from the repository root in a POSIX shell. On Windows, use WSL for the commands and your desktop browser for the game.

```sh
npm ci
npm run dev
```

1. Open [the local launcher](http://127.0.0.1:8080/).
2. Click **Choose game folder** and select the installation directory containing `chitin.key`. Grant read access when prompted.
3. Follow the game’s own menus. In BG2, choose **Single Player** to begin or load a campaign.

Use **Settings** for zoom, shaders and sound. **Open folder** switches installations. **Load** opens the save list for the current game. See the [player guide](docs/playing.md) for saves, folder permissions and troubleshooting.

### Try it without a game

After `npm ci`, inspect the small GemRB demo fixture included with the tests.

```sh
npm run inspect -- packages/engine/test/fixtures/gemrb-demo
npm run test:public
```

Look for `Resource pipeline OK.` after the resource counts. Warnings about missing optional directories are expected for this fixture. It contains enough data to exercise the readers, not a playable campaign. The public tests cover the browser host, platform adapters, SDL layer and selected engine behavior without a commercial installation.

## Game compatibility

Work is on Baldur’s Gate II: Enhanced Edition alone until it is complete. The other Enhanced Editions wait for that.

| Installation                          | What to expect                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Baldur’s Gate II: Enhanced Edition    | Primary development target. Explore the opening dungeon, fight, cast spells, trade and test save and restore.                   |
| Baldur’s Gate: Enhanced Edition       | Experimental. See the [tested areas and expansion notes](docs/engine/verification/test-zones.md#baldurs-gate-enhanced-edition). |
| Icewind Dale: Enhanced Edition        | Experimental. See the [area and interface checks](docs/engine/verification/test-zones.md#icewind-dale-enhanced-edition).        |
| Planescape: Torment: Enhanced Edition | Experimental startup support. Review [open issues](docs/engine/found-issues.md) before testing.                                 |
| Classic editions                      | Selected releases and the classic BG2 demo serve as compatibility references. Coverage varies by game.                          |

A successful boot does not establish that a campaign can be finished. The [generated port report](docs/engine/port-status.md) tracks implementation coverage. The [issue ledger](docs/engine/found-issues.md) records known discrepancies.

## The real game, running

| Paused combat                                                                                                                                      | Inventory                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![A party facing an otyugh with the game paused](docs/media/screenshots/bg2ee-paused-melee.webp)](docs/media/screenshots/bg2ee-paused-melee.webp) | [![Imoen’s inventory with her equipment, quick items and combat statistics](docs/media/screenshots/bg2ee-inventory-imoen.webp)](docs/media/screenshots/bg2ee-inventory-imoen.webp) |
| [How an attack resolves](docs/engine/mechanics/combat/attack-resolution.md)                                                                        | [How characters progress](docs/engine/mechanics/characters/progression.md)                                                                                                         |

| A spell’s page                                                                                                                                                                        | An unidentified item                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![The page of the Chromatic Orb spell with its effect at every level](docs/media/screenshots/bg2ee-spell-chromatic-orb.webp)](docs/media/screenshots/bg2ee-spell-chromatic-orb.webp) | [![The description page of an unidentified long sword](docs/media/screenshots/bg2ee-item-long-sword.webp)](docs/media/screenshots/bg2ee-item-long-sword.webp) |
| [How spells are cast](docs/engine/mechanics/magic/spellcasting.md)                                                                                                                    | [The engine’s debug panel with every control framed](docs/media/screenshots/bg2ee-debug-panel-control-frames.webp)                                            |

**[Engine gallery](_engine_gallery_/README.md)**: places, battles and windows, each retaken with one command. · [Character record](docs/media/screenshots/bg2ee-record-sheet.webp) · [An identified item](docs/media/screenshots/bg2ee-item-description.webp) · [Explore the message window and action bar](docs/engine/mechanics/interface/message-window-and-action-bar.md)

## Why this exists — preservation

A game installation contains years of creative work in formats that can outlast the executable that reads them. GemRB.js aims to keep those files usable and to document how they work. A contributor can trace a rule from a resource on disk through a JavaScript implementation to a test that demonstrates the outcome.

For an example, follow the [resource archive reader](docs/engine/mechanics/resources/resource-archives.md), then see how the engine [resolves a spell](docs/engine/mechanics/magic/spellcasting.md). The [documentation guide](docs/README.md) connects the specification, worked examples and evidence behind individual rules.

## Development

The runtime uses plain ES modules. [The engine](packages/engine) owns game state and drawing. The [SDL layer](packages/sdl) and [browser](packages/platform-web) and [Node.js](packages/platform-node) adapters provide platform services. The [browser host](apps/game) and [CLI](apps/cli) use the same core.

- Run `npm run build:web` to bundle the browser host.
- Read [Contributing](CONTRIBUTING.md) for test requirements, reference setup and bug reports.
- Explore [diagnostic tools](docs/playing.md#developer-tools) or the [engineering guide](docs/engine/README.md).

## Test data locations

Keep game installations outside the checkout or under the ignored `_blobs_/` directory. Only the developer suites expect specific paths. See [test data and verification](CONTRIBUTING.md#test-data-and-verification) for the directory names and optional demo setup.

## Upstream GemRB — our oracle, and our thanks

GemRB.js is an independent JavaScript port of [GemRB](https://gemrb.org). Its contributors established the behavior this project follows. We also thank the [IESDP](https://gemrb.org/iesdp/) authors and the Near Infinity and WeiDU communities for documenting the formats. See [reference sources](docs/engine/reference-sources.md) for attribution and how we resolve differences.

The project is licensed under [GPL-2.0-or-later](LICENSE). The [bundled GemRB source snapshot](_refs_/gemrb-master.zip) is pinned to [cf82209](https://github.com/gemrb/gemrb/commit/cf82209b9b668ffb3ff888dc64080214044cc304). The archive includes upstream notices and licenses. GemRB configuration tables and demo fixtures come from that project. The optional post-processing shaders in `apps/game/shaders/` are vendored from [libretro glsl-shaders](https://github.com/libretro/glsl-shaders) with their own headers kept (MIT, BSD, public domain, GPL); the NNEDI3 passes are LGPL-3.0-or-later, so a build that includes them is distributed under GPL-3.0 terms. Game names, artwork and the content shown in gameplay screenshots belong to their respective owners.
