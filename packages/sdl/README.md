# @gemrb-js/sdl

[SDL 2](https://www.libsdl.org) in JavaScript, as far as a 2D game needs it: windows, the renderer, events and the mixer. It lets a program that was written for SDL be translated line by line and run in a
browser: the calls have the names, the arguments and the quirks of SDL. It also runs in Node.js, where it draws by the processor.

```js
import { createCanvasSDL, createSDLInput } from "@gemrb-js/sdl/web";

const canvas = document.querySelector("canvas");
const SDL = await createCanvasSDL(canvas);
createSDLInput(SDL, canvas);

SDL.SDL_Init(SDL.SDL_INIT_VIDEO);
const window = SDL.SDL_CreateWindow("Hello", 0, 0, 640, 360, 0);
const renderer = SDL.SDL_CreateRenderer(window, -1, 0);
SDL.SDL_SetRenderDrawColor(renderer, 200, 60, 40, 255);
SDL.SDL_RenderFillRect(renderer, { x: 20, y: 20, w: 100, h: 60 });
SDL.SDL_RenderPresent(renderer);
```

## What there is

| From                             | What                                                                                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@gemrb-js/sdl`                  | `createSDL()`: one object with all of SDL. Without anything else it draws into memory and is silent, for tests and Node.js                                                        |
| `@gemrb-js/sdl/web`              | the page's side: `createCanvasSDL`, `createSDLInput` (keys, mouse, wheel, touch, clipboard), `createSDLAudio`, gamepads, full screen, fonts                                       |
| `@gemrb-js/sdl/web/sound-thread` | `registerMixer`, for a script of your own that `createSDLAudio({ thread })` loads: the mixer then runs on the browser's sound thread, and a busy page does not break the sound up |
| `…/webgl` `…/pixi`               | the renderers for a graphics card. WebGL 2 is the usual one, Pixi.js is there to compare with                                                                                     |

A call that is missing fails as SDL does: it returns an error, `SDL_GetError()` says why, and the reason is logged.

Two things go beyond SDL, for sharper letters and pictures: a window may have [more real pixels](src/SDL_surface.js) than it says (`density`), and a texture may be drawn gray or brown.

[Which parts of SDL are there and how each was checked](../engine-docs/mechanics/runtime/sdl-compatibility.md) is on a page of its own, written for its first user, a game engine.

## Trying and changing it

`npm run demo` opens a window at <http://127.0.0.1:8103/demo/>: move the square with the arrow keys or the mouse, and hear it bounce. `npm test` needs neither a browser nor a graphics card.

## License

[zlib](LICENSE), as SDL itself.
