# @gemrb-js/host

Runs a game of [`@gemrb-js/engine`](../engine) on a canvas, from the first menu to the end. The engine knows nothing about browsers, and [`@gemrb-js/sdl`](../sdl/README.md) nothing about the engine; here they meet. It brings no page of its own: buttons, settings and saves belong to whoever uses it.

```js
import { bootEngine } from "@gemrb-js/engine";
import {
  createGameClock,
  createSDLVideo,
  enterGame,
  gameConfig,
  gameFrame,
  mountEngine,
  runMenus,
} from "@gemrb-js/host";
import { webCompression as compression } from "@gemrb-js/platform-web/compression";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";

const frame = gameFrame(null); // 1366×768, the size the windows of the game are made for
const clock = createGameClock();
const { signal } = new AbortController();

const video = await createSDLVideo(canvas, { width: frame.w, height: frame.h });
const eng = await bootEngine({
  filesystem: new HttpFilesystem("/my-game"),
  compression,
  config: gameConfig({ frame }),
  video,
  getMilliseconds: clock.now,
});

const mounted = mountEngine(eng, video, { canvas, frame, compression, signal }); // keys, mouse, windows
const entry = await runMenus(mounted, { signal }); // null: the player has quit
const { pc: leader, saved } = entry;
const area = saved ? leader.AreaName || eng.game.currentArea : leader.AreaName;

const game = await enterGame(mounted, { clock, start: { area, leader, saved } });
await game.openWindows({ saves: null, saveOperation() {}, onLoadGame() {}, saveConfig() {} });
game.run();
```

What it runs and draws is the engine's business: `host` calls it once for each frame, as GemRB's `Interface::Main` does. What a page wants to know (a frame begins, the party has left, the game is over) it hears through `page` in `enterGame`; there it can also ask the game to wait.

| Part                      | What it does                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `createSDLVideo`          | the engine's own SDL driver on a canvas                             |
| `gameConfig`, `gameFrame` | what GemRB reads from its `.cfg`, and the size of the picture       |
| `createGameClock`         | a clock that stands still while files are read                      |
| `mountEngine`             | keys, mouse, the window stack, the messages, and places read ahead  |
| `runMenus`                | the start menu and the making of a character                        |
| `enterGame`               | the game: its loop, the drawing of the world, the windows around it |
| `prepareHudWindowManager` | the window stack alone, for tools that look at single windows       |

[A test](../../tests/integration/game-on-a-canvas.test.js) plays a real game through all of it in Node, without a browser.

GPL-2.0-or-later, as the engine.
