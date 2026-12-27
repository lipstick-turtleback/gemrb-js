# @gemrb-js/shadow-finder

Finds the shadow that is painted into an icon, so that it can be taken out, or drawn anew with a soft edge. It is made for the item icons of old games, where the shadow is a
part of the picture. It runs in browsers and in Node.js, on the processor, about 17 ms for an icon.

```js
import { createShadowFinder, takeApart } from "@gemrb-js/shadow-finder";

const { data, width, height } = context.getImageData(0, 0, 64, 64);
const finder = createShadowFinder();
const mask = await finder.find(data, width, height); // 1 for each pixel of the shadow; null when there is none
if (mask) {
  const { clean, shade } = takeApart(data, mask); // the thing alone, and its shadow alone, four bytes a pixel
}
```

- **A small network** looks at icons of up to 72 pixels. It can tell a black cloak from its black shadow.
- **Rules** do larger pictures, and all of them when the network cannot run. They are there on their own too: `findShadow(rgba, w, h)`, which needs no loading.

The numbers of the network (412 KB) are in `networks/`. A program that is not bundled finds them by itself. Others say where they are:
`createShadowFinder({ load: () => fetch("/shadow-finder.bin").then((answer) => answer.arrayBuffer()) })`.

A program that must not wait uses `finder.start(rgba, w, h)`. It gives a function to ask with: `null` means not yet, `undefined` that the network cannot run. Give what it marks to `plausible`.

## Trying and changing it

`npm run demo` takes the shadow off a drawn shield, at <http://127.0.0.1:8102/demo/>, and off any icon you give it. `npm test` runs in under a second and needs no browser.

[How it works](docs/how-it-works.md) has the rules, the network, and how often each is right. `@gemrb-js/shadow-finder/network` has its parts, for the [training](../shadow-finder-training/README.md).

## License

[MIT](LICENSE), the numbers of the network too: they are our own. Its one dependency is [`@gemrb-js/upscalers`](../upscalers/README.md), for reading half floats.
