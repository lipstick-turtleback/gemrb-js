# @gemrb-js/scenarios

Prepared moments of a game: a party of a known level in a known place, with the weather, the hour and the foes that a test, a
picture or a look by hand needs. The recipes are here; the saves made from them hold game data, so they are built from your own
installation and never go into git.

```js
import { SAVE_RECIPES } from "@gemrb-js/scenarios";
import { bootOnSaves, loadDebugSave } from "@gemrb-js/scenarios/node";

const engine = await bootOnSaves(folder); // links to the game's files, with an empty `save` folder of its own
await loadDebugSave(engine, folder, SAVE_RECIPES[0].id);
```

| From here                 | What it is                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `SAVE_RECIPES`            | every moment with its `id` and what it is for; `fight-1` to `fight-99999` are made from a seed |
| `buildMoment(engine, …)`  | sets a moment up in a running engine                                                           |
| `captureSave(engine, id)` | writes it as a save of the game                                                                |
| `devEntryRecipe`          | the ways into a game without its menus: a save, a ready party, a random hero                   |
| `createRandomHero`        | makes a hero by the rules of the game's own character screens                                  |
| `…/node`                  | the same in Node.js, on an installed game                                                      |

On the command line: `npm run saves -- list`, `build [id…]` or `show <id>`. More about the moments:
[debug saves](../../docs/engine/verification/debug-saves.md).

License: GPL-2.0-or-later, as the engine.
