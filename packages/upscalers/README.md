# @gemrb-js/upscalers

Enlarges pictures, and is made for small drawn art: icons, sprites, the windows of old games. Pixels go in and larger pixels come out. The
package has no dependencies and knows nothing about the program that shows them.

```js
import { createUpscaler } from "@gemrb-js/upscalers";

const { data, width, height } = context.getImageData(0, 0, 64, 64);
const upscaler = createUpscaler();
const large = await upscaler.upscale(data, width, height, { smooth: true }); // twice the size, four bytes a pixel
```

## Three ways

| Way                                                         | Size | Runs on                | Good for                                            |
| ----------------------------------------------------------- | ---- | ---------------------- | --------------------------------------------------- |
| `enlarge(rgba, w, h)`                                       | 2×   | processor, Node.js too | masks and flat shapes; the straightest outline      |
| `createUpscaler()`, with the largest network of Anime4K     | 2×   | graphics card, WebGL2  | everything; one icon is there with the next picture |
| `createUpscaler({ network: realEsrgan() })`, `general-x4v3` | 4×   | graphics card, WebGL2  | icons, when there is time; it smooths textures away |

- **Smooth edges.** Art with a palette is there or not at each pixel, and a network keeps the steps of that. With `smooth: true` the
  outline of such art is drawn anew as a smooth line. Art with soft edges of its own keeps them.
- **`shrink(rgba, w, h, W, H)`** makes a picture smaller, in linear light. Use it after enlarging to reach a size in between.
- Clear pixels have to be all zero for `enlarge`.

## Keeping the pace

The networks work a step at a time, so that a game goes on while they run. `upscale` does this by itself. A program with a loop of its own can
ask instead of waiting:

```js
const upscaler = createUpscaler({
  clock: {
    get picture() {
      return frames;
    },
  },
}); // a new number for each picture drawn
upscaler.prepare(); // compiles the shaders in the background
const ask = upscaler.start(rgba, w, h);
// in the loop
const large = ask(); // null: not yet; undefined: the network cannot run here, and `log` was told why
```

It works in a worker as well. `realEsrgan({ load })` takes a function that fetches the network's numbers (2.4 MB, `networks/` in this package). Without
it they come from beside the module, which is right for a program that is not bundled.

## Trying and changing it

`npm run demo` shows one picture enlarged in each way, at <http://127.0.0.1:8101/demo/>. You can give it a picture of your own. `npm test` runs in under a second and
needs no browser. [How it works](docs/how-it-works.md) has the reasons and the measurements.

A network is an object with `times`, `reach`, `pixels` and `create` ([`src/upscaler.js`](src/upscaler.js)), so another one can be
used without touching the rest. `npm run pack` turns the ONNX file of a "Compact" network of Real-ESRGAN into the numbers that `src/real-esrgan.js` reads.

## License

[MIT](LICENSE). The numbers of the networks are from [Anime4K](https://github.com/bloc97/Anime4K) (MIT) and
[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause). xBR is written anew from the rules that Hyllian published.
