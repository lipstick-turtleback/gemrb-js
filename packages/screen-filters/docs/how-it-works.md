# How the filters work

## The chain

The picture of the source is read into a texture. Each step of the filter draws it once, from one texture into the next, and the last step
draws on a canvas that lies over the source.

- **GLSL ES 3.00 only.** `libretro.js` swaps each shader's desktop `#version` for `#version 300 es`. One that compiles only as ES 1.00 does
  not work: xBR-lv2 and CRT-Hyllian fail on global values that are not constant. WebGL1 is not supported.
- **Each step follows its libretro preset.** `filter` is the preset's `filter_linearN` (sharp-bilinear and both steps of FSR read smoothly;
  the tube screens and edge filters do that themselves). `scale` is its `scale_typeN`, `scale_xN` and `scale_yN`: `"source"` or `{x, y}` draws at a
  multiple of the step's input (`x: "viewport"` is the width of the display), and without it a step draws at the size of the display.
- **The result has the size shown, in real pixels**, read from `device-pixel-content-box` (otherwise CSS size × devicePixelRatio),
  and never less than the input of the filter. With pixel gathering this minimum is the logical frame.
  A 2732×1536 texture carrying 1366×768 art and 2× letters can therefore go directly to 1920×1080.
  Other filters keep the full source as their minimum. A fixed multiple cost about 7 million pixels a step and left the browser to shrink it, which turned the
  lines of a tube screen into moiré.
- **It follows the source.** A page that centres the source moves it when its parent changes size, while the source keeps its own. So the
  parent is watched as well.
- **It keeps time by itself**, on its own animation-frame tick. A program may call `render()` right after it has drawn; the tick then
  leaves that picture out. With `presented`, a picture that is shown already is not filtered again.

## Filters for pixel art

A program may draw its art with more pixels than the art has, for sharper letters say. Then each pixel of the art is a block, and a filter
that looks for edges finds only those blocks: FSR left the art as squares, a tube screen lost its lines, and a network took four times as
long. `gamePixels` marks filters that want the art's own pixels, and `density` says how many pixels a block has each way.

The blocks are averaged first (`GATHER`), and the filter works on the result. Where the pixels of a block differ there is finer detail.
How much, is found once for each block (`SPREAD`). With `gamePixels: "detail"` the last step lays the sharp picture back over the
filtered one there (`LAY_DETAIL`), one block wider than the detail, because a filter carries the color of a letter that far. So
letters and lines are never filtered: the last step lays them down itself (`filterMain` in `libretro.js`), and a pixel that is all detail
is not filtered at all. `"only"` leaves that out: a tube screen covers everything.

## CRT · Cathode

This independent MIT filter follows the [published description of Cathode](https://github.com/jeff-strutb/nativeshvc/tree/e83289edccebc9823e2afd727c2d7a30552e1dec#cathode). It uses no source from the AGPL engine.

The first pass spreads light over neighbouring game pixels. The second mixes that glow with the original picture, broadens the beam on bright rows and staggers the dark joins between RGB slots every three display pixels. The mask and beam fade out below 2.5× to avoid aliasing. At 2× the beam crest moves onto a pixel so the two samples have different brightness. Near black and white the modulation shrinks to preserve the average colour.

The input is one finished SDR picture. Layer-aware dithering, phosphor decay, picture swell, HDR and refresh-synchronised scanning are outside this approximation.

## Networks

The numbers of a network go below zero, so its steps draw into half floats (`float`, which needs `EXT_color_buffer_float`). A browser without
that shows the plain picture and tells why. The first step and the last read one texture, and a texture has one way of reading: all of
them ask for the smooth one.

## What they cost

One picture of 2732×1536 on an Apple M4, with the copy of the picture and a wait for the graphics card, measured in one run (2026-12-24).
These are the numbers of `cost`:

| Filter             |   Time | What it does                                                                                 |
| ------------------ | -----: | -------------------------------------------------------------------------------------------- |
| Sharp bilinear     | 2.3 ms | even pixels                                                                                  |
| Snapdragon GSR     | 3.5 ms | enlarges and sharpens in one step                                                            |
| CRT · Lottes       | 4.3 ms | flat; reworked in two passes, each game row spread sideways once instead of 42 reads a pixel |
| AMD FSR 1.0        | 4.9 ms | EASU and RCAS                                                                                |
| Neural 2× (3D art) | 5.6 ms | three small convolutions (`cnn-3d`), doubled, then to the display                            |
| 5xBRZ              | 6.0 ms | smooth pixel edges                                                                           |

For `crt-cathode`, a separate Chrome run on the M4 (2026-12-30) took 4.3 ms for 683×384 to 2732×1536, the median of 30 draws with a one-pixel readback after five warmups.

## How close they come to the truth

Seven pictures of a game with painted 3D backgrounds were halved, enlarged by each filter and compared with the originals
(brightness; more dB is closer):

| Filter            | Closeness | Wrong edges |
| ----------------- | --------: | ----------: |
| Neural 2×         |  29.20 dB |       11.29 |
| NNEDI3            |  28.95 dB |       11.23 |
| Snapdragon GSR    |  28.52 dB |       12.14 |
| Neural 2× with AA |  28.32 dB |       11.59 |
| 5xBRZ             |  28.26 dB |       11.94 |
| plain pixels      |  28.02 dB |       12.20 |
| FSR               |  26.44 dB |       14.19 |

FSR sharpens beyond the original, which costs it here and is what people like about it. The network was trained on 3D game graphics. It was
the closest in every one of the seven, and it takes about a third less time than NNEDI3, so it took NNEDI3's place.

## Tried and left out

- CRT-Guest: one tube screen with a glow is enough.
- Adaptive sharpen took 65 ms and left squares; FSR sharpens too.
- CRT-geom bends the picture, Jinc2 puts dark halos round text, and SABR gave no visible gain.
- Upscalers that look at several pictures (FSR 2 and later, DLSS, XeSS) need depth and motion from the program that draws.
