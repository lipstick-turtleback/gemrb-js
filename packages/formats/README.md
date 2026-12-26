# @gemrb-js/formats

Reads the files of the Infinity Engine games: Baldur's Gate, Icewind Dale, Planescape: Torment and their Enhanced Editions. It needs no
engine and no browser, so it serves editors, viewers and scripts as well as [the port of GemRB](../engine/README.md) it comes from.

```js
import { openGame } from "@gemrb-js/formats";
import { parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { nodeCompression as compression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";

const folder = new NodeFilesystem("/games/Baldur's Gate II Enhanced Edition");
const game = openGame(folder, { compression, language: "lang/en_US" });

game.list("itm"); // ["aegis.itm", …], loose files and archives together
game.text("startpos.2da"); // a table as text
const cursors = parseBamSync({ name: "cursors.bam", bytes: game.bytes("cursors.bam") });
```

`openGame` finds a file as the games do: loose ones in `override` and `data` first, then the archives of `chitin.key`. One game is open at a
time. The folder comes from [`platform-node`](../platform-node/README.md), [`platform-web`](../platform-web/README.md), or anything with the
[same few functions](src/core/Resources/contracts.js).

| Kind                 | Readers in `src/plugins/`                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| Archives and folders | `KEYImporter`, `BIFImporter`, `SAVImporter`, `DirectoryImporter`, `ZLibManager`                          |
| Pictures and fonts   | `BAMImporter`, `BMPImporter`, `MOSImporter`, `PNGImporter`, `PVRZImporter`, `PLTImporter`, `TTFImporter` |
| Areas and the world  | `TISImporter`, `WEDImporter`, `WMPImporter`                                                              |
| Sound and music      | `ACMReader`, `OGGReader`, `WAVReader`, `MUSImporter`                                                     |
| Texts and tables     | `TLKImporter`, `2DAImporter`, `IDSImporter`, `INIImporter`                                               |
| Rules and talk       | `ITMImporter`, `SPLImporter`, `EFFImporter`, `STOImporter`, `DLGImporter`                                |

`src/core/` has what they stand on: streams, strings, palettes, sprites, the log. Names and folders are GemRB's, file by file.

Not here: creatures, areas with their inhabitants, saved games, windows and projectiles. GemRB reads those straight into living objects of the
engine, so their readers are in [`@gemrb-js/engine`](../engine/README.md).

The [pages about resources](../engine-docs/mechanics/index.md) describe the formats, with tests. The files in
[`test/fixtures`](test/fixtures/gemrb-oracle/README.md) are GemRB's own and free to share.

GPL-2.0-or-later, as GemRB.
