# How the upscalers work

## xBR

Where the pixels around a corner form a slope, the corner takes the color from across it, more or less by how steep the slope is (Hyllian, 2011).
Transparency counts as a color, so the outline follows the same rules. Between colors that are alike there is no edge to follow, only shading
to continue. It runs on the processor and gives the same result everywhere.

## Anime4K

`Anime4K_Upscale_CNN_x2_UL` is the largest network of its family: seven layers of twelve values, and a last one that looks back at five of
them. Its results match the original program's to 1 of 255.

- It works on a canvas of its own, one layer at a time. `pixels` of the network is what one drawn picture may take; a window of 1000×600 pixels is spread over eight.
- Preparing the shaders held a page for up to 1.2 seconds the first time. They are now handed over at once, and pictures stand in line until the
  graphics driver is done. No step takes longer than 6 ms.
- What shows through is enlarged as a second, gray picture. The colors get the rim carried outwards first, or the shader would mix in the black
  behind clear pixels.

## Real-ESRGAN

`general-x4v3` has 34 layers of 64 values.

- One small shader does a layer at a time: 16 layers of a texture array, four of them written at once. On a picture of harsh noise it differs
  from onnxruntime by 0.4 of 255 on average and 3.3 at most.
- **Small pictures go together.** Alone, one of 64×64 took 41 ms, most of it getting ready. Side by side on a sheet of about 100,000 pixels
  it takes 10 ms. Each looks no further than its own edges, so it comes out the same as alone.
- The numbers are half floats, read by hand because `Float16Array` is too new for some browsers.

## Smooth edges

A picture with a palette is there or not at each pixel. The networks take the steps of that for a part of the drawing and keep them. So the shape does
not go through a network:

1. The shape is blurred over one pixel, and its edge is where the blurred shape has half its height. On a slanted line that strays 0.22 of a pixel from the true one, where the steps stray over half a pixel.
2. A thin line is low as a whole once blurred, so its edge is lower too, by a table for its width; a thin gap the same the other way round. Without this, strings vanish and rings close.
3. Where that still loses a pixel that was drawn, such as fingers with gaps of one pixel, the edge comes from a blur half as wide.

Colors come from the network. Beyond the old steps they are those of the rim, carried outwards. The network then works once for each picture, not twice. The edge
of an icon of 64×64 takes about 1 ms, or 4 ms at four times the size.

## Measured

All on an Apple M4, 2026-12-24 and 25. Each picture was halved, enlarged again and compared with the original. Closeness is better when higher, an edge
error when lower. Closeness favors networks that invent nothing.

Four windows of a game, painted leather and stone:

| Network                      | Closeness (dB) | Edge error | Verdict                                                 |
| ---------------------------- | -------------- | ---------- | ------------------------------------------------------- |
| plain smoothing              | 27.51          | 11.89      |                                                         |
| ESRGAN medium (photos)       | 28.01          | 11.70      | soft, and runs out of graphics memory on a whole window |
| Anime4K GAN M                | 28.06          | 13.46      | sharp, but adds colored specks                          |
| Anime4K 3D (the live filter) | 28.67          | 11.29      | good                                                    |
| Anime4K CNN M                | 29.05          | 11.15      | good                                                    |
| Anime4K CNN L                | 29.25          | 10.79      | smooth curves, the grain of the stone stays             |
| **Anime4K CNN UL**           | **29.44**      | **10.48**  | the same look, a little closer                          |

25 item and 10 spell icons:

| Network            | Closeness (dB) | Edge error | Detail kept |
| ------------------ | -------------- | ---------- | ----------- |
| plain smoothing    | 25.79          | 16.29      | 55%         |
| ESRGAN medium      | 26.30          | 16.29      | 66%         |
| ESRGAN thick       | 26.69          | 15.40      | 65%         |
| Anime4K GAN M      | 26.91          | 16.83      | 104%        |
| Anime4K CNN L      | 27.68          | 15.06      | 83%         |
| **Anime4K CNN UL** | **28.15**      | **13.91**  | 84%         |

15 pictures of windows and icons, against slower networks. The last column is the time for 8,900 pictures, 86 million pixels, most of them twice for their opacity:

| Network                         | License      | File    | Closeness (dB) | A tile of 256×256 | Everything |
| ------------------------------- | ------------ | ------- | -------------- | ----------------- | ---------- |
| **Anime4K CNN UL**              | MIT          | in code | **24.96**      | not measured      | 1.5 min    |
| Real-ESRGAN `general-x4v3`      | BSD-3-Clause | 4.9 MB  | 22.35          | 0.15 s            | 6 min      |
| `2xAoMR_mosr`, of game textures | CC-BY-4.0    | 17 MB   | 22.90          | 0.66 s            | 26 min     |
| Real-ESRGAN `x4plus`            | BSD-3-Clause | 67 MB   | 22.15          | 2.2 s             | 87 min     |

- On **windows** Anime4K is the best by eye too. Both Real-ESRGAN networks take leather and stone for noise and smooth them away; `2xAoMR_mosr` covers them with grain.
- On **icons** `general-x4v3` draws straighter edges and clearer shapes, with a little more contrast than the original. `x4plus` is no better than it.
- The common runtime for such networks, onnxruntime-web, adds 28 MB. `general-x4v3` is plain convolutions, so it runs without it.
- [WebSR](https://github.com/sb2702/websr) (MIT) was looked at, not run. Its `realesrgan/x4v3` is this same network, and its `gan-s` and `gan-m` are
  taught by it. Its `cnn-l` has the design of today's network with five times the numbers (364 KB).
