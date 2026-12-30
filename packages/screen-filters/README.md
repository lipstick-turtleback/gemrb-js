# @gemrb-js/screen-filters

Filters over a finished picture: sharper enlarging, a small neural network, smooth edges for pixel art, an old tube screen. They work
on any `<canvas>`, `<img>` or `<video>` of a web page and need WebGL2. The package has no dependencies and knows nothing about the
program that draws the picture.

```js
import { createFilterChain, loadFilter } from "@gemrb-js/screen-filters";

const chain = createFilterChain({
  source: document.querySelector("canvas"),
  filter: await loadFilter("fsr"),
});

chain.setFilter(await loadFilter("crt-lottes")); // another one
chain.setEnabled(false); // the plain picture
chain.dispose();
```

The result is drawn on a canvas of its own that lies exactly over the source, at the size and sharpness of the display. The source's
parent has to be a positioned element (`position: relative`). A source with a WebGL context needs `preserveDrawingBuffer: true`.

## The filters

| Name                    | What it does                                                 | From                                                                           | License       |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------- |
| `sharp-bilinear-simple` | Even pixels at any size                                      | [libretro](https://github.com/libretro/glsl-shaders)                           | public domain |
| `gsr`                   | Enlarges and sharpens in one step. A good one to begin with  | [Snapdragon GSR](https://github.com/SnapdragonStudios/snapdragon-gsr)          | BSD-3-Clause  |
| `crt-lottes`            | A flat tube screen with a glow                               | Timothy Lottes, by way of [libretro](https://github.com/libretro/glsl-shaders) | public domain |
| `crt-cathode`           | Slot-mask TV with brightness-dependent scanlines             | Inspired by [Cathode](https://github.com/jeff-strutb/nativeshvc#cathode)       | MIT           |
| `fsr`                   | AMD FSR 1.0: enlarges along edges, then sharpens             | [libretro](https://github.com/libretro/glsl-shaders)                           | MIT           |
| `cnn-3d`                | A small network for 3D game art. The closest to the original | [Anime4K](https://github.com/bloc97/Anime4K)                                   | MIT           |
| `5xbrz`                 | Smooth edges for pixel art                                   | Hyllian, by way of [libretro](https://github.com/libretro/glsl-shaders)        | MIT           |

The list is `filters`, cheapest first. Each has a `label` and an `about`, one sentence for a menu. To carry only one of them, import it alone: `@gemrb-js/screen-filters/filters/gsr`.

## Trying, changing and adding

`npm run demo` in this folder shows one picture through all of them, side by side, with their settings. You can give it a picture of your own, and
`?filter=<address of a .glsl file>` adds a shader from the web.

A filter is a plain object: a name, and the steps its picture goes through. Each step is a shader in the
[libretro layout](https://github.com/libretro/glsl-shaders). A new one is a file in `src/filters` and a name in `src/list.js`, or
an object in your own program:

```js
chain.setFilter({ passes: [{ source: myShader, filter: "linear" }] }, { STRENGTH: 0.4 });
```

`Pass` and `Filter` in [`src/list.js`](src/list.js) say what can be set. [How it works](docs/how-it-works.md) has the reasons, the
measured times, and how close each filter comes to the truth.

## Tests

`npm test` runs in under a second and needs no browser.

## License

[MIT](LICENSE). Each shader in `src/glsl` names its own authors and license.
