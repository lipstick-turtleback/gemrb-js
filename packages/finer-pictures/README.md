# @gemrb-js/finer-pictures

Makes an old game look finer without changing it: windows, icons and figures are drawn from enlarged pictures, icons get a dark line and a soft shadow, creatures an outline or a glow, and
circles are smooth. The engine still decides what is drawn, where and when.

```js
import { installFinerPictures } from "@gemrb-js/finer-pictures";

const finer = installFinerPictures(video, {
  detail: { art: true }, // read at every draw, so a switch works in the middle of a game
  edges: { outline: true, circles: false },
  Button,
  WindowManager,
  redraw: () => windowManager.markAllDirty(),
});
await finer.stats(); // what it keeps and how fast it is, as tables in the console
```

It works with [`@gemrb-js/engine`](../engine) and its SDL driver. Any program with those two can use it; it knows nothing about the page.

## What is where

| Folder           | What it does                                                                                                                 |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/drawing/`   | wraps a few methods of the driver and the engine, and draws the finer picture once it is there                               |
| `src/making/`    | a worker enlarges pictures by [`@gemrb-js/upscalers`](../upscalers/README.md), and the browser keeps them for the next visit |
| `src/preparing/` | `prepareGame` enlarges what is used often before a game begins                                                               |

Whoever bundles it does two things: build `@gemrb-js/finer-pictures/worker` as `scale-worker.js` beside the script that uses the package, and serve the numbers of the networks from `networks/`, one
folder up ([build-web.mjs](../../apps/game/build/build-page.mjs) shows both).

The names of the two stores in the browser and `PICTURE_VERSIONS` say which kept pictures are still good. Raise a version only when its pictures really change, or everybody makes theirs again.

[How it works](docs/how-it-works.md) has every rule and what was measured. `npm test` runs in two seconds, without a browser or a game.

## License

GPL-2.0-or-later: it builds on the engine, which is a port of GemRB. The parts that need no engine are packages of their own under the MIT license: [upscalers](../upscalers/README.md) and
[shadow finder](../shadow-finder/README.md).
