# @gemrb-js/platform-node

What [`@gemrb-js/formats`](../formats/README.md) and [`@gemrb-js/engine`](../engine/README.md) need from Node.js:

| Import               | What it is                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `/filesystem`        | `NodeFilesystem`: a game folder on disk, found whatever the case of its names; saves go there too |
| `/compression`       | `nodeCompression`: unpacks archives and saves with zlib                                           |
| `/pathfinder-worker` | looks for long ways across an area in a thread of its own; it is given the module that does it    |

The [engine's page](../engine/README.md) shows them at work. In a browser, [`@gemrb-js/platform-web`](../platform-web/README.md) does the same.

GPL-2.0-or-later.
