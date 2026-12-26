# @gemrb-js/platform-web

What [`@gemrb-js/engine`](../engine/README.md) needs from a browser. Pictures, sound and input are not here but in [`@gemrb-js/sdl`](../sdl/README.md).

| Import               | What it is                                                                        |
| -------------------- | --------------------------------------------------------------------------------- |
| `/filesystem`        | `WebFilesystem`: a folder that the player has picked                              |
| `/http-filesystem`   | `HttpFilesystem`: a folder on a server, read in parts                             |
| `/game-files`        | the server's side of it, for Node.js: `serveGameFiles(folder)`                    |
| `/cache-filesystem`  | keeps what was read in the browser's storage, up to a whole game for offline play |
| `/save-filesystem`   | keeps saves in the browser's storage, over any of the others                      |
| `/block-cache`       | the parts of files that were read last                                            |
| `/compression`       | `webCompression`: unpacks archives and saves                                      |
| `/zip`               | packs and unpacks ZIP files, to carry saves about                                 |
| `/movies`            | plays the films of the games on a canvas                                          |
| `/area-film`         | plays the films that are part of an area                                          |
| `/time`              | the clock, and waiting                                                            |
| `/pathfinder-worker` | looks for long ways across an area in a worker                                    |

The page of [`@gemrb-js/host`](../host/README.md) shows a game that reads its files over HTTP.

GPL-2.0-or-later.
