# @gemrb-js/engine

The Infinity Engine in JavaScript: a port of [GemRB](https://gemrb.org), file by file, that plays the original game data. It knows nothing of
browsers or Node.js. Files, unpacking, pictures, sound, input and time come from outside, so the same code runs on a page, in a test
and on the command line.

```js
import { bootEngine } from "@gemrb-js/engine";
import { nodeCompression as compression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";

const engine = await bootEngine({
  filesystem: new NodeFilesystem("/games/Baldur's Gate II Enhanced Edition"),
  compression,
});
```

To see and play a game, use [`@gemrb-js/host`](../host/README.md), which adds a canvas, keys and windows.

| Folder            | What is in it                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/`       | GemRB's `core/`: actors, areas, scripts, saves, windows, under the same names                                                    |
| `src/plugins/`    | GemRB's `plugins/`: readers of game files, effects, the SDL driver                                                               |
| `src/GUIScripts/` | GemRB's Python scripts for the windows, in JavaScript                                                                            |
| `src/data/`       | GemRB's own tables and GUI graphics                                                                                              |
| `test/`           | tests without a screen; the [fixtures of GemRB's own tests](test/fixtures/gemrb-oracle/README.md) prove the readers against them |

- [How the engine works](../engine-docs/README.md): the rules, page by page.
- [What is done](../../docs/engine/port-status.md), and [where the port goes further than GemRB](../../docs/engine/beyond-gemrb.md).
- [What a platform has to bring](../../docs/engine/platform-interface.md).

GPL-2.0-or-later, as GemRB.
